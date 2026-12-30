/**
 * Turns an execution job into the three things every runner needs: the supervisor
 * script, the workspace archive, and the budgets to enforce from outside.
 */
import type { ExecutionJob } from '../runners/runner';
import { SCRIPT_ERR_LIMIT, STDIN_FILE, buildSandboxScript } from './script';
import type { ArchiveSource, ReportEncoding } from './script';
import { createTar } from './tar';

/** Time allowed on top of the compile and run limits for unpacking and reporting. */
export const SUPERVISOR_GRACE_MS = 5_000;

export interface PreparedJob {
  readonly id: string;
  readonly job: ExecutionJob;
  /** POSIX sh script to run as the container's PID 1. */
  readonly script: string;
  /** ustar archive of the submitted files plus the stdin file. */
  readonly archive: Buffer;
  /** Wall-clock budget from the moment the container starts running. */
  readonly deadlineMs: number;
  /** Upper bound on the report size; a container that writes more is killed. */
  readonly maxReportBytes: number;
}

export interface PrepareOptions {
  readonly source: ArchiveSource;
  readonly encoding: ReportEncoding;
  readonly workspaceDir?: string;
}

export function prepareJob(job: ExecutionJob, options: PrepareOptions): PreparedJob {
  const { adapter } = job;
  const paths = job.files.map((file) => file.path);

  const script = buildSandboxScript({
    adapter,
    entry: job.entry,
    files: paths,
    source: options.source,
    encoding: options.encoding,
    workspaceDir: options.workspaceDir,
  });

  const archive = createTar([
    ...job.files.map((file) => ({ path: file.path, data: Buffer.from(file.content, 'utf8') })),
    // The schema reserves `.nx/`, so this can never collide with a user file.
    { path: STDIN_FILE, data: Buffer.from(job.stdin, 'utf8') },
  ]);

  const hasCompile = (adapter.compile?.({ entry: job.entry, files: paths }) ?? null) !== null;
  const deadlineMs =
    (hasCompile ? adapter.limits.compileTimeoutMs : 0) + adapter.limits.runTimeoutMs + SUPERVISOR_GRACE_MS;

  // Four captured streams of at most `outputBytes` each, plus diagnostics and
  // framing. Base64 inflates by 4/3 and adds a line break every 76 characters.
  const payload = 4 * adapter.limits.outputBytes + SCRIPT_ERR_LIMIT;
  const maxReportBytes = Math.ceil(options.encoding === 'base64' ? payload * 1.4 : payload) + 4096;

  return { id: job.id, job, script, archive, deadlineMs, maxReportBytes };
}
