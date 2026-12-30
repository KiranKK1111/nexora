/**
 * The runtime-adapter contract.
 *
 * An adapter describes ONE language runtime as plain data plus pure functions.
 * It performs no I/O and knows nothing about Docker or Kubernetes: the gateway
 * turns an adapter into a container invocation. Adding a language therefore means
 * adding one adapter file and one registry line (see `registry.ts`).
 */
import type { RuntimeInfo } from './execution';

/** Absolute path of the writable workspace inside every sandbox container. */
export const WORKSPACE_DIR = '/workspace';
/** Supervisor-owned directory inside the workspace (captured output, build output). */
export const CONTROL_DIR = '.nx';

/** What an adapter may look at when building its commands. */
export interface AdapterContext {
  /** Workspace-relative path of the file to run. Always one of `files`. */
  readonly entry: string;
  /** Workspace-relative paths of every submitted file, in request order. */
  readonly files: readonly string[];
}

export interface RuntimeLimits {
  /** Wall-clock limit of the compile step. Ignored when there is no compile step. */
  readonly compileTimeoutMs: number;
  /** Wall-clock limit of the run step. */
  readonly runTimeoutMs: number;
  /**
   * Container memory limit in MiB. The workspace is a tmpfs, so files written by
   * the program count against this limit as well — keep it comfortably above
   * `workspaceMb` plus what the runtime itself needs.
   */
  readonly memoryMb: number;
  /** CPU limit in cores (fractions allowed, e.g. 0.5). */
  readonly cpus: number;
  /** Maximum number of processes/threads (fork-bomb guard). */
  readonly pids: number;
  /** Maximum bytes returned per captured stream (stdout, stderr; compile and run). */
  readonly outputBytes: number;
  /** Size of the writable workspace in MiB. */
  readonly workspaceMb: number;
}

/** Program output as text, before it is returned to the client. */
export interface ProgramOutput {
  stdout: string;
  stderr: string;
  compile?: { stdout: string; stderr: string };
}

export interface RuntimeAdapter {
  /** Stable id used as `language` in requests. Must match `LANGUAGE_ID_PATTERN`. */
  readonly id: string;
  /** Display name, e.g. "Java". */
  readonly name: string;
  /** Compiler / interpreter name, e.g. "OpenJDK (Eclipse Temurin)". */
  readonly toolchain: string;
  /** Toolchain version shown to learners, e.g. "25". */
  readonly version: string;
  /** Container image reference with a pinned tag (never `latest`). Must provide a POSIX `sh`, `tar`, `timeout`, `head`, `wc` and `base64`. */
  readonly image: string;
  /** Default file name for new programs, e.g. `Main.java`. */
  readonly entryFile: string;
  /** Hello-world source for `entryFile`. */
  readonly template: string;
  /**
   * The path a source must be saved under to run as a program on its own, or `null`
   * when it is a fragment that cannot. Absent means: always `entryFile`.
   * A textual check, used to offer a Run button and to name the file correctly
   * (for Java: `Shop.java` for `public class Shop`, `com/acme/Main.java` inside a package).
   */
  readonly programFile?: (source: string) => string | null;
  /**
   * Compile command, or `null`/absent for interpreted languages.
   *
   * Commands run inside the workspace directory. They must be ONE simple command
   * (program + arguments): no pipes, `&&`, redirections, variables or substitutions.
   * The supervisor wraps the command with a timeout and output capture and refuses
   * anything `isSimpleCommand()` rejects. Quote every path with `shq()`.
   */
  readonly compile?: (ctx: AdapterContext) => string | null;
  /** Run command. Same rules as `compile`. Receives the program's stdin on fd 0. */
  readonly run: (ctx: AdapterContext) => string;
  /**
   * Optional request check, e.g. "the entry file must end in .java". Return a
   * message for the learner, or `null` when the request is fine. Runs before any
   * command is built.
   */
  readonly validate?: (ctx: AdapterContext) => string | null;
  /**
   * Dependency handling. Level-1 sandboxes never download anything, so the only
   * value today is `'none'`. Later capability levels (see
   * docs/architecture/sandbox-security.md) will add values such as a vetted,
   * pre-baked dependency set — widening this union is a deliberate contract change.
   */
  readonly dependencies: 'none';
  /**
   * Fixed environment variables the toolchain needs, for example to keep a build
   * cache inside the workspace (the only writable place with room). The values are
   * part of the adapter, never taken from a request, and are checked at start-up:
   * upper-case names, and values made of the same conservative characters as a
   * bare command word. `HOME` is set by the runner and may not be overridden.
   */
  readonly env?: Readonly<Record<string, string>>;
  /** How the program talks to the outside: stdin in, stdout/stderr out. */
  readonly io: 'stdio';
  readonly limits: RuntimeLimits;
  /** Sandboxes have no network. Not configurable per adapter at level 1. */
  readonly network: 'none';
  /** The workspace lives in memory and is destroyed with the container. */
  readonly filesystem: 'ephemeral-workspace';
  /** Optional tidy-up of program output (e.g. strip container paths). Must be pure. */
  readonly normalizeResult?: (raw: ProgramOutput) => ProgramOutput;
  /**
   * True only once this adapter has been exercised against a real container
   * runtime (image pulls, toolchain flags work, limits behave). The lab can use it
   * to label a runtime as experimental.
   */
  readonly verified: boolean;
}

/**
 * Quote a string for a POSIX shell: wrap in single quotes, and write each embedded
 * single quote as `'\''`. Inside single quotes the shell interprets nothing, so the
 * result is always exactly one literal word.
 */
export function shq(value: string): string {
  return `'${value.replace(/'/g, `'\\''`)}'`;
}

const BARE_WORD_CHAR = /^[A-Za-z0-9_@%+=:,./-]$/;

/**
 * True when `command` is a single simple shell command: bare words made of a
 * conservative charset and/or single-quoted strings, separated by single spaces.
 *
 * This is the supervisor's defence against a buggy adapter. Even if an adapter
 * forgot `shq()`, a command containing `;`, `|`, `&`, `$`, backticks, redirections,
 * globs, double quotes, backslashes or newlines outside single quotes is refused
 * instead of executed.
 */
export function isSimpleCommand(command: string): boolean {
  if (command.length === 0 || command.length > 16_384) return false;
  if (command.startsWith(' ') || command.endsWith(' ') || command.startsWith('-')) return false;
  let inQuote = false;
  let previousWasSpace = false;
  for (const char of command) {
    const code = char.charCodeAt(0);
    if (inQuote) {
      if (char === "'") inQuote = false;
      // Control characters never belong in a file name or flag.
      else if (code < 0x20 || code === 0x7f) return false;
      continue;
    }
    if (char === "'") {
      inQuote = true;
      previousWasSpace = false;
    } else if (char === ' ') {
      if (previousWasSpace) return false;
      previousWasSpace = true;
    } else if (BARE_WORD_CHAR.test(char)) {
      previousWasSpace = false;
    } else {
      return false;
    }
  }
  if (inQuote) return false;
  // `VAR=value prog` would make the wrapping `timeout` try to execute "VAR=value".
  const firstWord = command.split(' ', 1)[0] ?? '';
  return !firstWord.includes('=') && !firstWord.includes("'");
}

export type EntryResolution =
  | { readonly ok: true; readonly entry: string }
  | { readonly ok: false; readonly message: string };

/**
 * Decide which file to run: the explicit `entry`, else the adapter's default entry
 * file if it was submitted, else the only file. Pure, so the lab can use it too.
 */
export function resolveEntry(
  adapter: Pick<RuntimeAdapter, 'entryFile'>,
  files: readonly string[],
  entry?: string,
): EntryResolution {
  if (entry !== undefined) {
    return files.includes(entry)
      ? { ok: true, entry }
      : { ok: false, message: 'entry must be the path of one of the submitted files' };
  }
  if (files.includes(adapter.entryFile)) return { ok: true, entry: adapter.entryFile };
  const only = files.length === 1 ? files[0] : undefined;
  if (only !== undefined) return { ok: true, entry: only };
  return {
    ok: false,
    message: `entry is required when several files are submitted and none is named "${adapter.entryFile}"`,
  };
}

/** Project an adapter onto the public runtime catalogue entry. */
export function toRuntimeInfo(
  adapter: RuntimeAdapter,
  status: RuntimeInfo['status'],
): RuntimeInfo {
  return {
    id: adapter.id,
    name: adapter.name,
    version: adapter.version,
    entryFile: adapter.entryFile,
    status,
    template: adapter.template,
    verified: adapter.verified,
  };
}
