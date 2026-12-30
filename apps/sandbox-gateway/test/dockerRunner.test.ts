import type { ChildProcess, SpawnOptions } from 'node:child_process';
import { EventEmitter } from 'node:events';
import { PassThrough } from 'node:stream';
import { javaAdapter } from '@nexora/runtime-contracts';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { buildDockerArgs, createDockerRunner } from '../src/runners/dockerRunner';
import { ExecutionAbortedError, RunnerError } from '../src/runners/runner';
import { prepareJob } from '../src/sandbox/prepare';
import { interpretExecution } from '../src/sandbox/report';
import { makeJob } from './helpers/fixtures';
import { report } from './helpers/report';

const javaJob = () =>
  makeJob({
    id: 'a1b2c3d4e5f6a7b8c9d0',
    adapter: javaAdapter,
    files: [{ path: 'Main.java', content: 'class Main {}' }],
    entry: 'Main.java',
  });

describe('buildDockerArgs', () => {
  const prepared = prepareJob(javaJob(), { source: { kind: 'stdin' }, encoding: 'raw' });
  const args = buildDockerArgs(prepared, { imagePullPolicy: 'IfNotPresent' });

  it('produces exactly the expected isolation flags, in order', () => {
    expect(args).toEqual([
      'run',
      '--rm',
      '-i',
      '--pull', 'missing',
      '--network', 'none',
      '--read-only',
      '--cap-drop', 'ALL',
      '--security-opt', 'no-new-privileges',
      '--pids-limit', '128',
      '--memory', '512m',
      '--memory-swap', '512m',
      '--cpus', '1',
      '--user', '65534:65534',
      '--tmpfs', '/workspace:rw,exec,nosuid,nodev,size=64m,uid=65534,gid=65534',
      '--tmpfs', '/tmp:rw,noexec,nosuid,size=16m',
      '--workdir', '/workspace',
      '--env', 'HOME=/tmp',
      '--name', 'nx-a1b2c3d4e5f6a7b8c9d0',
      '--entrypoint', 'sh',
      'eclipse-temurin:25-jdk-alpine',
      '-c', prepared.script,
    ]);
  });

  it('never grants anything dangerous', () => {
    const flags = args.slice(0, -1); // everything except the script itself
    for (const forbidden of [
      '--privileged',
      '--cap-add',
      '--volume',
      '-v',
      '--mount',
      '--device',
      '--pid',
      '--ipc',
      '--uts',
      '--userns',
      '--volumes-from',
      '--add-host',
      '--publish',
      '-p',
      '-P',
    ]) {
      expect(flags.some((flag) => flag === forbidden || flag.startsWith(`${forbidden}=`))).toBe(false);
    }
    const joined = flags.join(' ');
    for (const fragment of ['docker.sock', 'seccomp=unconfined', 'apparmor=unconfined', 'host', 'bridge']) {
      expect(joined).not.toContain(fragment);
    }
    expect(flags[flags.indexOf('--network') + 1]).toBe('none');
  });

  it('passes the script as ONE argv element after -c (no host shell ever parses it)', () => {
    expect(args.at(-2)).toBe('-c');
    expect(args.at(-1)).toBe(prepared.script);
    expect(args.filter((arg) => arg.includes('\n'))).toHaveLength(1);
  });

  it('maps the image pull policy and fractional CPUs', () => {
    expect(buildDockerArgs(prepared, { imagePullPolicy: 'Never' })).toContain('never');
    expect(buildDockerArgs(prepared, { imagePullPolicy: 'Always' })).toContain('always');
    const python = prepareJob(makeJob(), { source: { kind: 'stdin' }, encoding: 'raw' });
    const pythonArgs = buildDockerArgs(python, { imagePullPolicy: 'IfNotPresent' });
    expect(pythonArgs[pythonArgs.indexOf('--cpus') + 1]).toBe('0.5');
    expect(pythonArgs[pythonArgs.indexOf('--memory') + 1]).toBe(pythonArgs[pythonArgs.indexOf('--memory-swap') + 1]);
  });
});

// --- a scripted stand-in for the docker CLI process --------------------------

class FakeChild extends EventEmitter {
  readonly stdin = new PassThrough();
  readonly stdout = new PassThrough();
  readonly stderr = new PassThrough();
  readonly received: Buffer[] = [];
  killedWith: Array<string | number | undefined> = [];

  constructor() {
    super();
    this.stdin.on('data', (chunk: Buffer) => this.received.push(chunk));
  }

  kill(signal?: string | number): boolean {
    this.killedWith.push(signal);
    return true;
  }

  /** Emit output and exit, like a finished `docker run`. */
  finish(code: number | null, stdout: Uint8Array | string = '', stderr = ''): void {
    if (stderr !== '') this.stderr.write(stderr);
    this.stdout.end(stdout);
    this.stderr.end();
    setImmediate(() => this.emit('close', code));
  }
}

interface SpawnCall {
  command: string;
  args: readonly string[];
  options: SpawnOptions;
  child: FakeChild;
}

function fakeDocker(onRun: (child: FakeChild, call: SpawnCall) => void = () => undefined) {
  const calls: SpawnCall[] = [];
  const spawn = (command: string, args: readonly string[], options: SpawnOptions): ChildProcess => {
    const child = new FakeChild();
    const call = { command, args, options, child };
    calls.push(call);
    if (args[0] === 'run') onRun(child, call);
    else setImmediate(() => child.emit('close', 0));
    return child as unknown as ChildProcess;
  };
  return { spawn, calls, runs: () => calls.filter((call) => call.args[0] === 'run') };
}

const runnerWith = (docker: ReturnType<typeof fakeDocker>, startTimeoutMs = 1_000) =>
  createDockerRunner({ imagePullPolicy: 'IfNotPresent', startTimeoutMs, spawn: docker.spawn });

describe('docker runner flow (docker CLI mocked)', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it('spawns docker with an argv array, pipes the archive to stdin and returns the report', async () => {
    const expected = report({ run: { code: 0, out: 'Hello\n' } });
    const docker = fakeDocker((child) => {
      child.stdin.on('end', () => child.finish(0, expected));
    });
    const job = javaJob();
    const raw = await runnerWith(docker).execute(job);

    const [run] = docker.runs();
    expect(run?.command).toBe('docker');
    expect(run?.options.shell).toBe(false);
    const prepared = prepareJob(job, { source: { kind: 'stdin' }, encoding: 'raw' });
    expect(run?.args).toEqual(buildDockerArgs(prepared, { imagePullPolicy: 'IfNotPresent' }));
    expect(Buffer.concat(run?.child.received ?? []).equals(prepared.archive)).toBe(true);

    expect(raw).toMatchObject({ reportOverflow: false, oomKilled: false, deadlineExceeded: false });
    expect(Buffer.from(raw.report).equals(expected)).toBe(true);
    expect(interpretExecution(raw)).toMatchObject({ status: 'success', stdout: 'Hello\n' });
    expect(docker.calls.some((call) => call.args[0] === 'kill')).toBe(false);
  });

  it('kills the container by name when the outer deadline passes → timeout', async () => {
    vi.useFakeTimers();
    const docker = fakeDocker(); // never exits on its own
    const job = javaJob();
    const prepared = prepareJob(job, { source: { kind: 'stdin' }, encoding: 'raw' });
    const pending = runnerWith(docker, 2_000).execute(job);

    await vi.advanceTimersByTimeAsync(prepared.deadlineMs + 2_000 - 1);
    expect(docker.calls.some((call) => call.args[0] === 'kill')).toBe(false);
    await vi.advanceTimersByTimeAsync(1);
    const kill = docker.calls.find((call) => call.args[0] === 'kill');
    expect(kill?.args).toEqual(['kill', 'nx-a1b2c3d4e5f6a7b8c9d0']);

    // If the CLI still has not exited, the client process itself is killed.
    await vi.advanceTimersByTimeAsync(3_000);
    const run = docker.runs()[0];
    expect(run?.child.killedWith).toEqual(['SIGKILL']);

    run?.child.finish(137);
    await vi.runAllTimersAsync();
    const raw = await pending;
    expect(raw).toMatchObject({ deadlineExceeded: true, oomKilled: false });
    expect(interpretExecution(raw).status).toBe('timeout');
  });

  it('stops reading and kills the container when the report exceeds its cap → internal_error', async () => {
    const job = javaJob();
    const prepared = prepareJob(job, { source: { kind: 'stdin' }, encoding: 'raw' });
    const docker = fakeDocker((child, call) => {
      child.stdout.write(Buffer.alloc(prepared.maxReportBytes + 1, 0x41));
      // The container exits once `docker kill` has been issued.
      const poll = setInterval(() => {
        if (docker.calls.some((other) => other.args[0] === 'kill' && other !== call)) {
          clearInterval(poll);
          child.finish(137);
        }
      }, 5);
    });
    const raw = await runnerWith(docker).execute(job);
    expect(raw.reportOverflow).toBe(true);
    expect(raw.report.byteLength).toBe(0);
    expect(raw.oomKilled).toBe(false);
    expect(interpretExecution(raw).status).toBe('internal_error');
  });

  it('treats an unexplained SIGKILL of the container as an OOM kill → memory_limit', async () => {
    const docker = fakeDocker((child) => child.finish(137));
    const raw = await runnerWith(docker).execute(javaJob());
    expect(raw.oomKilled).toBe(true);
    expect(interpretExecution(raw).status).toBe('memory_limit');
  });

  it.each([125, 126, 127])('maps docker exit code %i to runtime_unavailable', async (code) => {
    const docker = fakeDocker((child) => child.finish(code, '', 'docker: Error response from daemon'));
    await expect(runnerWith(docker).execute(javaJob())).rejects.toMatchObject({
      name: 'RunnerError',
      code: 'runtime_unavailable',
    });
  });

  it('maps a missing docker binary to runtime_unavailable', async () => {
    const docker = fakeDocker((child) => {
      setImmediate(() => child.emit('error', Object.assign(new Error('spawn docker ENOENT'), { code: 'ENOENT' })));
    });
    const error = await runnerWith(docker).execute(javaJob()).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(RunnerError);
    expect((error as RunnerError).code).toBe('runtime_unavailable');
  });

  it('tears the container down when the client aborts', async () => {
    const controller = new AbortController();
    const docker = fakeDocker((child, call) => {
      const poll = setInterval(() => {
        if (docker.calls.some((other) => other.args[0] === 'kill' && other !== call)) {
          clearInterval(poll);
          child.finish(137);
        }
      }, 5);
    });
    const pending = runnerWith(docker).execute({ ...javaJob(), signal: controller.signal });
    setTimeout(() => controller.abort(), 20);
    await expect(pending).rejects.toBeInstanceOf(ExecutionAbortedError);
    expect(docker.calls.find((call) => call.args[0] === 'kill')?.args[1]).toBe('nx-a1b2c3d4e5f6a7b8c9d0');
  });

  it('does not start a container for an already-aborted request', async () => {
    const docker = fakeDocker();
    await expect(
      runnerWith(docker).execute({ ...javaJob(), signal: AbortSignal.abort() }),
    ).rejects.toBeInstanceOf(ExecutionAbortedError);
    expect(docker.calls).toHaveLength(0);
  });

  it('survives the container closing stdin early (EPIPE)', async () => {
    const docker = fakeDocker((child) => {
      child.stdin.destroy(Object.assign(new Error('write EPIPE'), { code: 'EPIPE' }));
      child.finish(0, report({ run: { code: 0 } }));
    });
    await expect(runnerWith(docker).execute(javaJob())).resolves.toMatchObject({ deadlineExceeded: false });
  });

  it('ready() reflects `docker version` and is cached', async () => {
    const docker = fakeDocker();
    const runner = runnerWith(docker);
    expect(await runner.ready()).toBe(true);
    expect(await runner.ready()).toBe(true);
    const versionCalls = docker.calls.filter((call) => call.args[0] === 'version');
    expect(versionCalls).toHaveLength(1);

    const broken = createDockerRunner({
      imagePullPolicy: 'IfNotPresent',
      startTimeoutMs: 1_000,
      spawn: () => {
        throw new Error('spawn docker ENOENT');
      },
    });
    expect(await broken.ready()).toBe(false);
  });
});
