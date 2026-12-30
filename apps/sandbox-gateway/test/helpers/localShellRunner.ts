/**
 * TEST-ONLY runner: executes the supervisor script with the local `sh`, in a
 * temporary directory, with NO isolation whatsoever.
 *
 * It exists solely to verify the script + tar + report protocol end to end on a
 * machine without Docker. It must only ever be given fixture adapters whose
 * commands are trusted test strings — never a real adapter, never user input.
 *
 * It lives under `test/` so that it cannot be bundled into the gateway: nothing in
 * `src/` imports it (a test asserts this), and `RUNNER` cannot select it.
 */
import { spawn, spawnSync } from 'node:child_process';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { ExecutionJob, RawExecution, Runner } from '../../src/runners/runner';
import { prepareJob } from '../../src/sandbox/prepare';
import type { ArchiveSource, ReportEncoding } from '../../src/sandbox/script';

const FIXTURE_ADAPTER_ID = 'fixture';

/** Does this machine have `shell` plus the POSIX tools the supervisor script needs? */
export function localShellAvailable(shell = 'sh'): boolean {
  try {
    const probe = spawnSync(
      shell,
      ['-c', 'command -v tar timeout head wc base64 date printf >/dev/null && echo nx-ok'],
      { encoding: 'utf8', timeout: 10_000, windowsHide: true },
    );
    return probe.status === 0 && probe.stdout.includes('nx-ok');
  } catch {
    return false;
  }
}

export interface LocalShellOptions {
  readonly encoding?: ReportEncoding;
  /** `file` writes the archive next to the workspace and reads it by relative path. */
  readonly archive?: 'stdin' | 'file';
  /** Shell binary to run the script with. `dash` is a stricter POSIX check than bash-as-sh. */
  readonly shell?: string;
}

export function createLocalShellRunner(options: LocalShellOptions = {}): Runner & { lastScript(): string } {
  let lastScript = '';

  const execute = async (job: ExecutionJob): Promise<RawExecution> => {
    if (job.adapter.id !== FIXTURE_ADAPTER_ID) {
      throw new Error('localShellRunner only runs the fixture adapter');
    }
    const root = await mkdtemp(join(tmpdir(), 'nx-proto-'));
    // Forward slashes so the path is valid for both Node and a POSIX shell on Windows.
    const workspace = root.replace(/\\/g, '/');
    const source: ArchiveSource =
      options.archive === 'file' ? { kind: 'file', path: '../nx-archive.tar' } : { kind: 'stdin' };
    const prepared = prepareJob(job, {
      source,
      encoding: options.encoding ?? 'raw',
      workspaceDir: `${workspace}/ws`,
    });
    lastScript = prepared.script;

    try {
      await mkdir(join(root, 'ws'));
      if (source.kind === 'file') await writeFile(join(root, 'nx-archive.tar'), prepared.archive);

      return await new Promise<RawExecution>((resolve, reject) => {
        const child = spawn(options.shell ?? 'sh', ['-c', prepared.script], {
          stdio: ['pipe', 'pipe', 'ignore'],
          windowsHide: true,
        });
        const chunks: Buffer[] = [];
        let deadlineExceeded = false;
        const deadline = setTimeout(() => {
          deadlineExceeded = true;
          child.kill('SIGKILL');
        }, prepared.deadlineMs);
        child.stdout.on('data', (chunk: Buffer) => chunks.push(chunk));
        child.stdin.on('error', () => undefined);
        child.stdin.end(source.kind === 'stdin' ? prepared.archive : undefined);
        child.on('error', (error) => {
          clearTimeout(deadline);
          reject(error);
        });
        child.on('close', () => {
          clearTimeout(deadline);
          resolve({
            report: Buffer.concat(chunks),
            reportOverflow: false,
            oomKilled: false,
            deadlineExceeded,
          });
        });
      });
    } finally {
      await rm(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }).catch(() => undefined);
    }
  };

  return { kind: 'local-shell-test', ready: () => Promise.resolve(true), execute, lastScript: () => lastScript };
}
