/**
 * Runs each job in a throw-away Docker container via the `docker` CLI.
 *
 * Intended for a developer machine or a single dedicated host. Whoever can talk to
 * the Docker daemon is root on that host, so do NOT mount the Docker socket into a
 * gateway pod on a shared cluster — use the Kubernetes runner there.
 */
import { spawn as nodeSpawn } from 'node:child_process';
import type { ChildProcess, SpawnOptions } from 'node:child_process';
import { WORKSPACE_DIR } from '@nexora/runtime-contracts';
import type { ImagePullPolicy } from '../config';
import { silentLogger } from '../log';
import type { Logger } from '../log';
import { prepareJob } from '../sandbox/prepare';
import type { PreparedJob } from '../sandbox/prepare';
import { cachedProbe } from './readyCache';
import { ExecutionAbortedError, RunnerError } from './runner';
import type { ExecutionJob, RawExecution, Runner } from './runner';

/** `nobody:nobody` — an account with no privileges and no home in any stock image. */
export const SANDBOX_UID = 65_534;
export const SANDBOX_GID = 65_534;
/** Size of the scratch tmpfs mounted at /tmp, in MiB. */
export const TMP_MB = 16;

const PULL_FLAG: Record<ImagePullPolicy, string> = {
  IfNotPresent: 'missing',
  Always: 'always',
  Never: 'never',
};

/** `docker run` could not create/start the container, or the image has no usable `sh`. */
const DOCKER_FAILURE_EXIT_CODES = new Set([125, 126, 127]);
/** 128 + SIGKILL: PID 1 of the container was killed. */
const SIGKILL_EXIT_CODE = 137;
const DIAGNOSTICS_LIMIT = 4096;
const READY_TTL_MS = 5_000;

export type SpawnFn = (command: string, args: readonly string[], options: SpawnOptions) => ChildProcess;

export interface DockerRunnerOptions {
  readonly imagePullPolicy: ImagePullPolicy;
  /** Allowance for creating and starting the container on top of the job's own deadline. */
  readonly startTimeoutMs: number;
  readonly dockerBin?: string;
  readonly logger?: Logger;
  /** Injectable for tests. */
  readonly spawn?: SpawnFn;
}

export function containerName(id: string): string {
  return `nx-${id}`;
}

/**
 * The complete `docker` argument vector for one job. Pure, so the exact isolation
 * flags are unit-tested. It is an argv array — nothing here is ever parsed by a
 * shell on the host; the only shell involved is the one inside the container.
 */
export function buildDockerArgs(
  prepared: PreparedJob,
  options: Pick<DockerRunnerOptions, 'imagePullPolicy'>,
): string[] {
  const { adapter } = prepared.job;
  const { limits } = adapter;
  const memory = `${Math.floor(limits.memoryMb)}m`;
  return [
    'run',
    '--rm',
    '-i', // keep stdin open: the workspace archive is piped in
    '--pull', PULL_FLAG[options.imagePullPolicy],
    '--network', 'none', // no interfaces except loopback: nothing to scan, nowhere to exfiltrate to
    '--read-only', // the image filesystem cannot be modified
    '--cap-drop', 'ALL',
    '--security-opt', 'no-new-privileges', // setuid binaries in the image gain nothing
    '--pids-limit', String(Math.floor(limits.pids)), // fork-bomb ceiling
    '--memory', memory,
    '--memory-swap', memory, // equal to --memory ⇒ no swap, so the limit is real
    '--cpus', String(limits.cpus),
    '--user', `${SANDBOX_UID}:${SANDBOX_GID}`,
    // The only writable, executable place. In memory, size-capped, gone with the container.
    '--tmpfs',
    `${WORKSPACE_DIR}:rw,exec,nosuid,nodev,size=${Math.floor(limits.workspaceMb)}m,uid=${SANDBOX_UID},gid=${SANDBOX_GID}`,
    // Runtimes expect a writable /tmp (the JVM writes perf data there); nothing may be executed from it.
    '--tmpfs', `/tmp:rw,noexec,nosuid,size=${TMP_MB}m`,
    '--workdir', WORKSPACE_DIR,
    '--env', 'HOME=/tmp',
    // The adapter's own fixed variables (checked when the registry is built; never from a request).
    ...Object.entries(adapter.env ?? {}).flatMap(([name, value]) => ['--env', `${name}=${value}`]),
    '--name', containerName(prepared.id),
    // Replace the image's entrypoint instead of passing `sh` as its argument: the
    // supervisor must be PID 1, and an image's entrypoint script must not get a
    // chance to run first. This also matches Kubernetes `command:` semantics.
    '--entrypoint', 'sh',
    adapter.image,
    '-c', prepared.script,
  ];
}

export function createDockerRunner(options: DockerRunnerOptions): Runner {
  const bin = options.dockerBin ?? 'docker';
  const spawn: SpawnFn = options.spawn ?? nodeSpawn;
  const logger = options.logger ?? silentLogger;

  const killContainer = (name: string): void => {
    try {
      const killer = spawn(bin, ['kill', name], { stdio: 'ignore', windowsHide: true });
      killer.on('error', () => undefined);
    } catch {
      // Nothing more we can do; `--rm` and the container's own timeouts remain.
    }
  };

  const probe = (): Promise<boolean> =>
    new Promise<boolean>((resolve) => {
      let child: ChildProcess;
      try {
        child = spawn(bin, ['version', '--format', '{{.Server.Version}}'], {
          stdio: 'ignore',
          windowsHide: true,
        });
      } catch {
        resolve(false);
        return;
      }
      const timer = setTimeout(() => {
        child.kill();
        resolve(false);
      }, 3_000);
      child.on('error', () => {
        clearTimeout(timer);
        resolve(false);
      });
      child.on('close', (code) => {
        clearTimeout(timer);
        resolve(code === 0);
      });
    });

  const execute = (job: ExecutionJob): Promise<RawExecution> => {
    const prepared = prepareJob(job, { source: { kind: 'stdin' }, encoding: 'raw' });
    if (job.signal?.aborted === true) return Promise.reject(new ExecutionAbortedError());
    const name = containerName(prepared.id);

    return new Promise<RawExecution>((resolve, reject) => {
      let child: ChildProcess;
      try {
        child = spawn(bin, buildDockerArgs(prepared, options), {
          stdio: ['pipe', 'pipe', 'pipe'],
          windowsHide: true,
          shell: false,
        });
      } catch (error) {
        reject(new RunnerError('runtime_unavailable', `cannot start docker: ${String(error)}`));
        return;
      }

      const chunks: Buffer[] = [];
      const diagnostics: Buffer[] = [];
      let reportBytes = 0;
      let diagnosticBytes = 0;
      let overflow = false;
      let deadlineExceeded = false;
      let aborted = false;
      let settled = false;
      let forceKill: NodeJS.Timeout | undefined;

      const stop = (): void => {
        killContainer(name);
        // If the CLI itself hangs (daemon unresponsive), do not wait for it forever.
        forceKill ??= setTimeout(() => child.kill('SIGKILL'), 3_000);
      };
      const deadline = setTimeout(() => {
        deadlineExceeded = true;
        stop();
      }, prepared.deadlineMs + options.startTimeoutMs);
      const onAbort = (): void => {
        aborted = true;
        stop();
      };
      job.signal?.addEventListener('abort', onAbort, { once: true });

      const settle = (finish: () => void): void => {
        if (settled) return;
        settled = true;
        clearTimeout(deadline);
        if (forceKill !== undefined) clearTimeout(forceKill);
        job.signal?.removeEventListener('abort', onAbort);
        finish();
      };

      child.stdout?.on('data', (chunk: Buffer) => {
        if (overflow) return;
        reportBytes += chunk.length;
        if (reportBytes > prepared.maxReportBytes) {
          // The supervisor caps every section, so this only happens if something
          // bypassed it. Stop reading and stop the container.
          overflow = true;
          chunks.length = 0;
          stop();
          return;
        }
        chunks.push(chunk);
      });
      child.stderr?.on('data', (chunk: Buffer) => {
        if (diagnosticBytes >= DIAGNOSTICS_LIMIT) return;
        const slice = chunk.subarray(0, DIAGNOSTICS_LIMIT - diagnosticBytes);
        diagnosticBytes += slice.length;
        diagnostics.push(slice);
      });

      // The container may exit before it has read the whole archive (EPIPE).
      child.stdin?.on('error', () => undefined);
      child.stdin?.end(prepared.archive);

      child.on('error', (error) => {
        settle(() => {
          reject(new RunnerError('runtime_unavailable', `cannot run docker: ${error.message}`));
        });
      });

      child.on('close', (code) => {
        settle(() => {
          if (aborted) {
            reject(new ExecutionAbortedError());
            return;
          }
          const killedByUs = deadlineExceeded || overflow;
          if (!killedByUs && code !== null && DOCKER_FAILURE_EXIT_CODES.has(code)) {
            // The container never ran the supervisor, so stderr here is the Docker
            // CLI's own message, not program output — safe to log.
            logger.error('docker could not run the sandbox', {
              executionId: prepared.id,
              exitCode: code,
              detail: Buffer.concat(diagnostics).toString('utf8'),
            });
            reject(new RunnerError('runtime_unavailable', 'the container runtime could not start the sandbox'));
            return;
          }
          resolve({
            report: Buffer.concat(chunks),
            reportOverflow: overflow,
            deadlineExceeded,
            // With `--rm` the container is gone before it could be inspected, so
            // "PID 1 died from SIGKILL and it was not us" is the available signal
            // for a container-level OOM kill. The supervisor additionally reports
            // the cgroup's own OOM counter inside the report.
            oomKilled: !killedByUs && code === SIGKILL_EXIT_CODE,
          });
        });
      });
    });
  };

  return { kind: 'docker', ready: cachedProbe(probe, READY_TTL_MS), execute };
}
