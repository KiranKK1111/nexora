/**
 * Parses the supervisor's framed report and maps it to an execution status.
 *
 * Wire format (produced by script.ts), repeated per section:
 *
 *     @@NX <name> <byteCount>\n
 *     <exactly byteCount bytes>\n
 *
 * terminated by a section named `end`. Sections are length-prefixed, so payload
 * bytes are never scanned for markers: program output containing `@@NX …` is just
 * data. The parser is strict — anything unexpected makes the whole report invalid
 * (→ `internal_error`) rather than being guessed at.
 */
import type { ExecutionStatus } from '@nexora/runtime-contracts';
import type { RawExecution } from '../runners/runner';

const MAGIC = Buffer.from('@@NX ', 'ascii');
const HEADER_PATTERN = /^@@NX ([a-z][a-z0-9.]{0,39}) (\d{1,9})$/;
const MAX_HEADER_BYTES = 64;
const MAX_SECTIONS = 32;
const NEWLINE = 0x0a;

/** Sections whose payload is file content (and base64 text when `format` says so). */
const FILE_SECTIONS = new Set(['compile.out', 'compile.err', 'run.out', 'run.err', 'script.err']);

/**
 * Exit statuses that mean "killed by the time limit": 124 is GNU `timeout`'s own
 * status, 137 is 128+SIGKILL, which is what both GNU and busybox report when the
 * limit is enforced with `-s KILL` (as the supervisor does).
 */
const TIMEOUT_EXIT_CODES = new Set([124, 137]);
const SIGKILL_EXIT_CODE = 137;

export type ReportSections = ReadonlyMap<string, Buffer>;

/** Returns the sections of a well-formed report, or `null` if it is malformed in any way. */
export function parseReport(report: Uint8Array): ReportSections | null {
  const buffer = Buffer.from(report.buffer, report.byteOffset, report.byteLength);
  const sections = new Map<string, Buffer>();
  let offset = 0;

  for (let count = 0; count <= MAX_SECTIONS; count += 1) {
    if (offset + MAGIC.length > buffer.length) return null;
    if (buffer.compare(MAGIC, 0, MAGIC.length, offset, offset + MAGIC.length) !== 0) return null;
    const lineEnd = buffer.indexOf(NEWLINE, offset);
    if (lineEnd === -1 || lineEnd - offset > MAX_HEADER_BYTES) return null;
    const match = HEADER_PATTERN.exec(buffer.toString('latin1', offset, lineEnd));
    if (match === null) return null;
    const name = match[1] ?? '';
    const length = Number(match[2]);

    if (name === 'end') return length === 0 ? sections : null;

    const start = lineEnd + 1;
    const end = start + length;
    // The payload must be followed by the separator newline; a short read (file
    // changed under us, transport truncated) fails here.
    if (end >= buffer.length || buffer[end] !== NEWLINE) return null;
    if (sections.has(name)) return null;
    sections.set(name, buffer.subarray(start, end));
    offset = end + 1;
  }
  return null;
}

export interface InterpretedExecution {
  status: ExecutionStatus;
  stdout: string;
  stderr: string;
  exitCode: number | null;
  durationMs: number;
  compile?: { stdout: string; stderr: string; exitCode: number | null; durationMs: number };
  truncated: boolean;
  /** Supervisor diagnostics. For operators only — never sent to the client. */
  diagnostics?: string;
}

const decoder = new TextDecoder('utf-8', { fatal: false });

function integer(sections: ReportSections, name: string): number | null {
  const section = sections.get(name);
  if (section === undefined) return null;
  const text = section.toString('latin1');
  return /^-?\d{1,15}$/.test(text) ? Number(text) : null;
}

function empty(status: ExecutionStatus, diagnostics?: string): InterpretedExecution {
  return { status, stdout: '', stderr: '', exitCode: null, durationMs: 0, truncated: false, diagnostics };
}

/**
 * Turn what the runner observed into a result.
 *
 * STATUS PRECEDENCE — the first rule that matches wins:
 *
 *  1. `memory_limit`   the runner saw the container itself OOM-killed.
 *  2. `timeout`        the runner's outer wall-clock deadline fired.
 *     (1 and 2 come from outside the sandbox, so they are trusted over anything
 *     the report says; partial output is still returned if the report parses.)
 *  3. `internal_error` no report, a malformed report, an oversized report, a
 *                      failed unpack, or a report without the expected sections.
 *  4. compile step ran and exited non-zero:
 *       a. `memory_limit`  exit 137 and the in-container OOM counter is set;
 *       b. `timeout`       exit 124 or 137;
 *       c. `compile_error` anything else.
 *     The program is not run, so `exitCode` is null.
 *  5. run step:
 *       a. `memory_limit`  exit 137 and the in-container OOM counter is set;
 *       b. `timeout`       exit 124 or 137;
 *       c. `runtime_error` any other non-zero exit — even if output was also cut:
 *                          the crash is the more useful thing to tell a learner;
 *       d. `output_limit`  exit 0 but stdout or stderr was cut at the limit;
 *       e. `success`       exit 0, nothing cut.
 *
 * `truncated` is reported independently of status: it is true whenever any
 * captured stream (compile or run) was cut.
 *
 * Known ambiguity: exit 137 without an OOM signal is reported as `timeout`, which
 * is wrong for a program that SIGKILLs itself. That is rare and harmless.
 */
export function interpretExecution(raw: RawExecution): InterpretedExecution {
  const sections = raw.reportOverflow ? null : parseReport(raw.report);
  const parsed = sections === null ? null : readSections(sections);

  if (raw.oomKilled) return { ...(parsed?.partial ?? empty('memory_limit')), status: 'memory_limit' };
  if (raw.deadlineExceeded) return { ...(parsed?.partial ?? empty('timeout')), status: 'timeout' };
  if (parsed === null) return empty('internal_error');
  if (!parsed.valid) return { ...parsed.partial, status: 'internal_error' };

  const { partial, oom, compileCode, runCode, runTruncated } = parsed;

  if (compileCode !== null && compileCode !== 0) {
    if (oom && compileCode === SIGKILL_EXIT_CODE) return { ...partial, status: 'memory_limit' };
    if (TIMEOUT_EXIT_CODES.has(compileCode)) return { ...partial, status: 'timeout' };
    return { ...partial, status: 'compile_error' };
  }

  // Unpack and compile were fine, so the supervisor must have run the program.
  if (runCode === null) return { ...partial, status: 'internal_error' };
  if (oom && runCode === SIGKILL_EXIT_CODE) return { ...partial, status: 'memory_limit' };
  if (TIMEOUT_EXIT_CODES.has(runCode)) return { ...partial, status: 'timeout' };
  if (runCode !== 0) return { ...partial, status: 'runtime_error' };
  if (runTruncated) return { ...partial, status: 'output_limit' };
  return { ...partial, status: 'success' };
}

interface SectionView {
  /** False when a required section is missing or not a number, or unpack failed. */
  valid: boolean;
  partial: InterpretedExecution;
  oom: boolean;
  compileCode: number | null;
  runCode: number | null;
  runTruncated: boolean;
}

function readSections(sections: ReportSections): SectionView {
  const format = sections.get('format')?.toString('latin1');
  const text = (name: string): string => {
    const section = sections.get(name);
    if (section === undefined) return '';
    if (format === 'base64' && FILE_SECTIONS.has(name)) {
      return decoder.decode(Buffer.from(section.toString('latin1'), 'base64'));
    }
    return decoder.decode(section);
  };
  const flag = (name: string): boolean => integer(sections, name) === 1;
  const duration = (name: string): number => Math.max(0, integer(sections, name) ?? 0);

  const unpackCode = integer(sections, 'unpack.code');
  const compileCode = integer(sections, 'compile.code');
  const runCode = integer(sections, 'run.code');
  const compileRan = sections.has('compile.code');
  const runRan = sections.has('run.code');

  const runTruncated = flag('run.out.truncated') || flag('run.err.truncated');
  const compileTruncated = flag('compile.out.truncated') || flag('compile.err.truncated');
  const diagnostics = text('script.err');

  const partial: InterpretedExecution = {
    status: 'internal_error',
    stdout: text('run.out'),
    stderr: text('run.err'),
    exitCode: runCode,
    durationMs: duration('run.ms'),
    truncated: runTruncated || compileTruncated,
    diagnostics: diagnostics === '' ? undefined : diagnostics,
  };
  if (compileRan) {
    partial.compile = {
      stdout: text('compile.out'),
      stderr: text('compile.err'),
      exitCode: compileCode,
      durationMs: duration('compile.ms'),
    };
  }

  const valid =
    (format === 'raw' || format === 'base64') &&
    unpackCode === 0 &&
    // A section that is present must hold a number.
    (!compileRan || compileCode !== null) &&
    (!runRan || runCode !== null);

  return { valid, partial, oom: flag('oom'), compileCode, runCode, runTruncated };
}
