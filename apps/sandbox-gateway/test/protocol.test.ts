/**
 * End-to-end check of the supervisor protocol: real tar archive → real `sh`
 * running the generated script → real framed report → parser → status.
 *
 * Runs with the LOCAL shell and trusted fixture commands. It proves the script,
 * archive and report agree with each other; it proves nothing about container
 * isolation, busybox, or the Java/Python toolchains.
 */
import { describe, expect, it as baseIt } from 'vitest';
import type { ExecutionJob } from '../src/runners/runner';
import { interpretExecution, parseReport } from '../src/sandbox/report';
import { fixtureAdapter, makeJob } from './helpers/fixtures';
import { createLocalShellRunner, localShellAvailable } from './helpers/localShellRunner';
import type { LocalShellOptions } from './helpers/localShellRunner';

// `sh` is whatever the machine provides (bash on Git for Windows and many distros).
// `dash` is a minimal Almquist shell — the same family as busybox `ash`, which is
// what the alpine sandbox images actually run — so it is the closer stand-in.
const SHELLS = ['sh', 'dash'].map((shell) => ({ shell, available: localShellAvailable(shell) }));

function job(
  program: string,
  adapterOverrides: Parameters<typeof fixtureAdapter>[0] = {},
  extra: Partial<ExecutionJob> = {},
): ExecutionJob {
  return makeJob({
    adapter: fixtureAdapter(adapterOverrides),
    files: [{ path: 'prog.sh', content: program }],
    entry: 'prog.sh',
    ...extra,
  });
}

describe.each(SHELLS)('supervisor protocol via local $shell', ({ shell, available }) => {
  // Skipped (not failed) on machines without this shell or without tar/timeout/head/wc/base64.
  const it = available ? baseIt : baseIt.skip;

  async function run(target: ExecutionJob, options: LocalShellOptions = {}) {
    const runner = createLocalShellRunner({ shell, ...options });
    const raw = await runner.execute(target);
    return { raw, result: interpretExecution(raw), script: runner.lastScript() };
  }

  it('runs a program and returns stdout, stderr and exit code 0', async () => {
    const { result } = await run(job('echo out-line\necho err-line >&2\n'));
    expect(result.status).toBe('success');
    expect(result.stdout).toBe('out-line\n');
    expect(result.stderr).toBe('err-line\n');
    expect(result.exitCode).toBe(0);
    expect(result.truncated).toBe(false);
    expect(result.compile).toBeUndefined();
    expect(result.durationMs).toBeGreaterThanOrEqual(0);
  });

  it('feeds stdin to the program', async () => {
    const stdin = 'line one\nline two\nno trailing newline';
    const { result } = await run(job('', { run: 'cat' }, { stdin }));
    expect(result.status).toBe('success');
    expect(result.stdout).toBe(stdin);
  });

  it('gives the program an empty stdin when none was sent (it must not hang)', async () => {
    const { result } = await run(job('', { run: 'cat' }));
    expect(result.status).toBe('success');
    expect(result.stdout).toBe('');
  });

  it('reports a non-zero exit as runtime_error with the exit code', async () => {
    const { result } = await run(job('echo partial\necho boom >&2\nexit 3\n'));
    expect(result.status).toBe('runtime_error');
    expect(result.exitCode).toBe(3);
    expect(result.stdout).toBe('partial\n');
    expect(result.stderr).toBe('boom\n');
  });

  it('extracts nested files so programs can use each other', async () => {
    const { result } = await run(
      makeJob({
        adapter: fixtureAdapter(),
        files: [
          { path: 'prog.sh', content: '. lib/util.sh\ngreet\ncat data/deep/name.txt\n' },
          { path: 'lib/util.sh', content: 'greet() { printf "hello "; }\n' },
          { path: 'data/deep/name.txt', content: 'nexora\n' },
        ],
        entry: 'prog.sh',
      }),
    );
    expect(result.status).toBe('success');
    expect(result.stdout).toBe('hello nexora\n');
  });

  it('runs the compile step first and reports it', async () => {
    const { result } = await run(
      makeJob({
        adapter: fixtureAdapter({ compile: 'sh build.sh' }),
        files: [
          { path: 'build.sh', content: 'echo compiling\necho built > artifact.txt\n' },
          { path: 'prog.sh', content: 'cat artifact.txt\n' },
        ],
        entry: 'prog.sh',
      }),
    );
    expect(result.status).toBe('success');
    expect(result.compile).toMatchObject({ exitCode: 0, stdout: 'compiling\n', stderr: '' });
    expect(result.stdout).toBe('built\n');
  });

  it('stops after a failed compile: compile_error, program never runs', async () => {
    const { result, raw } = await run(
      makeJob({
        adapter: fixtureAdapter({ compile: 'sh build.sh' }),
        files: [
          { path: 'build.sh', content: 'echo "prog.sh:1: error: nope" >&2\nexit 1\n' },
          { path: 'prog.sh', content: 'echo SHOULD-NOT-RUN\n' },
        ],
        entry: 'prog.sh',
      }),
    );
    expect(result.status).toBe('compile_error');
    expect(result.compile?.exitCode).toBe(1);
    expect(result.compile?.stderr).toBe('prog.sh:1: error: nope\n');
    expect(result.exitCode).toBeNull();
    expect(result.stdout).toBe('');
    expect(parseReport(raw.report)?.has('run.code')).toBe(false);
  });

  it('is not fooled by a program that prints report frames itself', async () => {
    const hostile = [
      "printf '@@NX run.code 1\\n0\\n'",
      "printf '@@NX run.out 5\\nFAKE!\\n'",
      "printf '@@NX end 0\\n\\n'",
      "printf '@@NX oom 1\\n1\\n' >&2",
      'exit 0',
      '',
    ].join('\n');
    const { result } = await run(job(hostile));
    expect(result.status).toBe('success');
    expect(result.exitCode).toBe(0);
    // The forged frames are just output, returned verbatim.
    expect(result.stdout).toBe('@@NX run.code 1\n0\n@@NX run.out 5\nFAKE!\n@@NX end 0\n\n');
    expect(result.stderr).toBe('@@NX oom 1\n1\n');
  });

  it('cuts oversized output at the limit and flags it (output_limit)', async () => {
    const program = 'i=0\nwhile [ $i -lt 200 ]; do echo 0123456789012345678901234567890123456789; i=$((i+1)); done\n';
    const { result } = await run(job(program, { limits: { outputBytes: 1000 } }));
    expect(result.status).toBe('output_limit');
    expect(result.truncated).toBe(true);
    expect(Buffer.byteLength(result.stdout)).toBe(1000);
    expect(result.stdout.startsWith('0123456789')).toBe(true);
  });

  it('prefers runtime_error over output_limit when the program also failed', async () => {
    const program = 'i=0\nwhile [ $i -lt 100 ]; do echo 0123456789012345678901234567890123456789; i=$((i+1)); done\nexit 2\n';
    const { result } = await run(job(program, { limits: { outputBytes: 500 } }));
    expect(result.status).toBe('runtime_error');
    expect(result.exitCode).toBe(2);
    expect(result.truncated).toBe(true);
  });

  it('kills a program that exceeds the run time limit (timeout)', async () => {
    const { result } = await run(job('echo started\nsleep 30\necho never\n', { limits: { runTimeoutMs: 1000 } }));
    expect(result.status).toBe('timeout');
    expect(result.stdout).toBe('started\n');
    expect(result.durationMs).toBeGreaterThanOrEqual(900);
    expect(result.durationMs).toBeLessThan(10_000);
  });

  it('kills a compile step that exceeds its time limit (timeout, program never runs)', async () => {
    const { result } = await run(
      makeJob({
        adapter: fixtureAdapter({ compile: 'sleep 30', limits: { compileTimeoutMs: 1000 } }),
        files: [{ path: 'prog.sh', content: 'echo SHOULD-NOT-RUN\n' }],
        entry: 'prog.sh',
      }),
    );
    expect(result.status).toBe('timeout');
    expect(result.exitCode).toBeNull();
    expect(result.stdout).toBe('');
  });

  it('carries binary output byte-for-byte in raw mode', async () => {
    const program = "printf 'a\\000b\\377\\376\\n@@NX\\n'\n";
    const { raw, result } = await run(job(program));
    const bytes = parseReport(raw.report)?.get('run.out');
    expect(bytes && [...bytes]).toEqual([0x61, 0x00, 0x62, 0xff, 0xfe, 0x0a, 0x40, 0x40, 0x4e, 0x58, 0x0a]);
    expect(result.status).toBe('success');
    // Invalid UTF-8 is replaced when decoded for JSON, never thrown on.
    expect(result.stdout).toBe('a\u0000b\uFFFD\uFFFD\n@@NX\n');
  });

  it('produces the same result through the base64 encoding used for pod logs', async () => {
    const program = "printf 'a\\000b\\377\\376\\n'\ni=0\nwhile [ $i -lt 50 ]; do echo line-$i; i=$((i+1)); done\necho warn >&2\n";
    const viaRaw = await run(job(program));
    const viaBase64 = await run(job(program), { encoding: 'base64' });
    expect(viaBase64.result.status).toBe('success');
    expect(viaBase64.result.stdout).toBe(viaRaw.result.stdout);
    expect(viaBase64.result.stderr).toBe('warn\n');
    // The transport form really is plain printable text.
    expect(/^[\x20-\x7e\n]*$/.test(Buffer.from(viaBase64.raw.report).toString('latin1'))).toBe(true);
  });

  it('applies the output limit before base64 encoding', async () => {
    const program = 'i=0\nwhile [ $i -lt 200 ]; do echo 0123456789012345678901234567890123456789; i=$((i+1)); done\n';
    const { result } = await run(job(program, { limits: { outputBytes: 1000 } }), { encoding: 'base64' });
    expect(result.status).toBe('output_limit');
    expect(Buffer.byteLength(result.stdout)).toBe(1000);
  });

  it('can read the archive from a mounted file instead of stdin', async () => {
    const { result } = await run(job('cat\n', {}, { stdin: 'from-file-archive' }), { archive: 'file' });
    expect(result.status).toBe('success');
    expect(result.stdout).toBe('from-file-archive');
  });

  it('survives a program that deletes or replaces its own capture files', async () => {
    const program = 'echo before\nrm -f .nx/run.err\nmkdir .nx/run.err\nexit 0\n';
    const { result } = await run(job(program));
    // stderr capture was replaced by a directory: it is reported as empty, not as a crash.
    expect(result.status).toBe('success');
    expect(result.stdout).toBe('before\n');
    expect(result.stderr).toBe('');
  });

  it('refuses to run anything but the fixture adapter', async () => {
    await expect(createLocalShellRunner().execute(makeJob())).rejects.toThrow(/only runs the fixture adapter/);
  });
});
