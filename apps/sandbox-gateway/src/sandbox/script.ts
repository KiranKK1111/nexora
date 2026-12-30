/**
 * Builds the supervisor script that runs INSIDE the sandbox container as PID 1.
 *
 * POSIX `sh` only — it must work on busybox (alpine images). The script:
 *   1. unpacks the request files into the empty workspace,
 *   2. compiles (if the adapter has a compile step) under `timeout`,
 *   3. runs the program under `timeout`, stdin from a file,
 *   4. prints a framed report on the container's stdout (see report.ts).
 *
 * Design rules, and why:
 *
 * - User output never touches the container's stdout. The program writes to files;
 *   the script then copies length-prefixed, size-capped slices of those files into
 *   the report. A program printing `@@NX …` lines therefore cannot forge a frame.
 *
 * - Files, not pipes. If the program leaves a background process holding its
 *   stdout open, a pipe reader would wait forever; a file does not care.
 *
 * - Exit codes and timings live in shell variables, never in files: the program
 *   may fill the workspace, and the report must still be written.
 *
 * - Before reporting, every other process in the container is killed, so nothing
 *   can modify the captured files while they are being measured and copied. This
 *   is guarded by `$$ -eq 1`: it only happens when the script really is PID 1 of
 *   its own PID namespace (true in Docker and Kubernetes, never on a developer
 *   machine running the protocol tests).
 *
 * Honest limitation: the program runs as the same unprivileged user as this
 * script, so it could find the script's stdout through /proc and write to it
 * directly. The worst outcome is a garbled or forged report for THAT execution —
 * the gateway treats an unparsable report as `internal_error` — and each execution
 * has its own container, so no other learner is affected.
 */
import { CONTROL_DIR, WORKSPACE_DIR, isSimpleCommand, shq } from '@nexora/runtime-contracts';
import type { RuntimeAdapter } from '@nexora/runtime-contracts';

/** Where the script reads the workspace archive from. */
export type ArchiveSource =
  /** Docker: the archive is piped to the container's stdin. */
  | { readonly kind: 'stdin' }
  /** Kubernetes: the archive is a read-only mounted file. */
  | { readonly kind: 'file'; readonly path: string };

/**
 * `raw` copies captured bytes verbatim (binary-safe transports such as a pipe).
 * `base64` wraps them in base64 text for transports that are only guaranteed to
 * carry text lines intact (the Kubernetes pod-log API).
 */
export type ReportEncoding = 'raw' | 'base64';

export interface ScriptOptions {
  readonly adapter: RuntimeAdapter;
  readonly entry: string;
  readonly files: readonly string[];
  readonly source: ArchiveSource;
  readonly encoding: ReportEncoding;
  /** Defaults to `/workspace`. Overridden only by the local protocol tests. */
  readonly workspaceDir?: string;
}

/** Bytes of the supervisor's own stderr included in the report for diagnostics. */
export const SCRIPT_ERR_LIMIT = 2048;
export const STDIN_FILE = `${CONTROL_DIR}/stdin`;

function timeoutSeconds(ms: number): number {
  // busybox `timeout` only reliably accepts whole seconds.
  return Math.max(1, Math.ceil(ms / 1000));
}

function checkedCommand(kind: string, command: string): string {
  // Second line of defence behind adapter review and the registry's start-up check:
  // the command is spliced into the script, so it must be exactly one simple command.
  if (!isSimpleCommand(command)) {
    throw new Error(`adapter ${kind} command is not a simple shell command`);
  }
  return command;
}

export function buildSandboxScript(options: ScriptOptions): string {
  const { adapter, source, encoding } = options;
  const ctx = { entry: options.entry, files: options.files };
  const workspace = options.workspaceDir ?? WORKSPACE_DIR;
  const limit = Math.floor(adapter.limits.outputBytes);

  const compileCommand = adapter.compile?.(ctx) ?? null;
  const compile = compileCommand === null ? null : checkedCommand('compile', compileCommand);
  const run = checkedCommand('run', adapter.run(ctx));

  const unpack =
    source.kind === 'stdin' ? 'tar -xf - || nx_unpack=$?' : `tar -xf ${shq(source.path)} || nx_unpack=$?`;

  const emitFile =
    encoding === 'raw'
      ? [
          `  printf '@@NX %s %s\\n' "$1" "$nx_n"`,
          `  if [ "$nx_n" -gt 0 ]; then head -c "$nx_n" "$2"; fi`,
          `  printf '\\n'`,
        ]
      : [
          // Command substitution drops the trailing newline; inner line breaks are
          // part of the counted payload and ignored by the decoder.
          `  nx_b=''`,
          `  if [ "$nx_n" -gt 0 ]; then nx_b=$(head -c "$nx_n" "$2" | base64); fi`,
          `  printf '@@NX %s %s\\n%s\\n' "$1" "\${#nx_b}" "$nx_b"`,
        ];

  const lines: string[] = [
    'set -u',
    `cd ${shq(workspace)} || exit 70`,
    `mkdir -p ${CONTROL_DIR} || exit 70`,
    // The script's own diagnostics must not reach the container's output streams
    // (the pod-log API interleaves stderr with stdout and would corrupt the report).
    `exec 2>${CONTROL_DIR}/script.err`,
    '',
    '# Milliseconds from the best clock available: GNU/busybox date with %N,',
    '# else /proc/uptime (centiseconds), else whole seconds.',
    'nx_now() {',
    '  nx_t=$(date +%s%N 2>/dev/null)',
    '  case "$nx_t" in',
    "    *[!0-9]*|'') ;;",
    '    ??????????????????*) echo "${nx_t%??????}"; return 0 ;;',
    '  esac',
    '  if read -r nx_t nx_rest 2>/dev/null </proc/uptime; then',
    '    echo "${nx_t%.*}${nx_t#*.}0"; return 0',
    '  fi',
    '  echo "$(date +%s)000"',
    '}',
    '',
    '# nx_val NAME VALUE — a small ASCII value as one framed section.',
    `nx_val() { printf '@@NX %s %s\\n%s\\n' "$1" "\${#2}" "$2"; }`,
    '',
    '# nx_file NAME FILE LIMIT — at most LIMIT bytes of FILE as one framed section,',
    '# plus NAME.truncated. Reads LIMIT+1 bytes at most, whatever the file claims to be.',
    'nx_file() {',
    '  nx_n=0',
    '  if [ -f "$2" ]; then nx_n=$(head -c "$(($3 + 1))" "$2" 2>/dev/null | wc -c); fi',
    '  nx_n=$((nx_n + 0)); nx_cut=0',
    '  if [ "$nx_n" -gt "$3" ]; then nx_n=$3; nx_cut=1; fi',
    ...emitFile,
    '  nx_val "$1.truncated" "$nx_cut"',
    '}',
    '',
    'nx_unpack=0',
    unpack,
    `[ -f ${STDIN_FILE} ] || : >${STDIN_FILE}`,
    '',
    'nx_cc=skip; nx_cms=0',
  ];

  if (compile !== null) {
    lines.push(
      'if [ "$nx_unpack" -eq 0 ]; then',
      '  nx_t0=$(nx_now)',
      // KILL rather than TERM: it cannot be caught, and both GNU and busybox
      // `timeout` then report the same exit status (137).
      `  timeout -s KILL ${timeoutSeconds(adapter.limits.compileTimeoutMs)} ${compile} </dev/null >${CONTROL_DIR}/compile.out 2>${CONTROL_DIR}/compile.err`,
      '  nx_cc=$?',
      '  nx_t1=$(nx_now); nx_cms=$((nx_t1 - nx_t0))',
      'fi',
    );
  }

  lines.push(
    '',
    'nx_rc=skip; nx_rms=0',
    'if [ "$nx_unpack" -eq 0 ] && { [ "$nx_cc" = skip ] || [ "$nx_cc" = 0 ]; }; then',
    '  nx_t0=$(nx_now)',
    `  timeout -s KILL ${timeoutSeconds(adapter.limits.runTimeoutMs)} ${run} <${STDIN_FILE} >${CONTROL_DIR}/run.out 2>${CONTROL_DIR}/run.err`,
    '  nx_rc=$?',
    '  nx_t1=$(nx_now); nx_rms=$((nx_t1 - nx_t0))',
    'fi',
    '',
    '# Stop anything the program left behind before touching the captured files.',
    '# Only when this shell is PID 1 of its own PID namespace (i.e. in a container).',
    'if [ "$$" -eq 1 ]; then kill -9 -1 2>/dev/null; fi',
    '',
    '# Did the kernel OOM-kill anything in this container? (cgroup v2, then v1)',
    'nx_oom=0',
    'for nx_f in /sys/fs/cgroup/memory.events /sys/fs/cgroup/memory/memory.oom_control; do',
    '  if [ -r "$nx_f" ]; then',
    '    while read -r nx_k nx_v; do',
    '      if [ "$nx_k" = oom_kill ] && [ "${nx_v:-0}" != 0 ]; then nx_oom=1; fi',
    '    done <"$nx_f"',
    '  fi',
    'done',
    '',
    `nx_val format ${encoding}`,
    'nx_val unpack.code "$nx_unpack"',
    'if [ "$nx_cc" != skip ]; then',
    '  nx_val compile.code "$nx_cc"',
    '  nx_val compile.ms "$nx_cms"',
    `  nx_file compile.out ${CONTROL_DIR}/compile.out ${limit}`,
    `  nx_file compile.err ${CONTROL_DIR}/compile.err ${limit}`,
    'fi',
    'if [ "$nx_rc" != skip ]; then',
    '  nx_val run.code "$nx_rc"',
    '  nx_val run.ms "$nx_rms"',
    `  nx_file run.out ${CONTROL_DIR}/run.out ${limit}`,
    `  nx_file run.err ${CONTROL_DIR}/run.err ${limit}`,
    'fi',
    'nx_val oom "$nx_oom"',
    `nx_file script.err ${CONTROL_DIR}/script.err ${SCRIPT_ERR_LIMIT}`,
    `printf '@@NX end 0\\n\\n'`,
    'exit 0',
    '',
  );

  return lines.join('\n');
}
