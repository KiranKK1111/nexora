import { describe, expect, it } from 'vitest';
import { interpretExecution, parseReport } from '../src/sandbox/report';
import { frame, rawExecution, report } from './helpers/report';

const interpret = (...args: Parameters<typeof rawExecution>) => interpretExecution(rawExecution(...args));

describe('parseReport', () => {
  it('parses length-prefixed sections', () => {
    const sections = parseReport(frame([['a', 'hello'], ['b.c', ''], ['n', 42]]));
    expect(sections?.get('a')?.toString()).toBe('hello');
    expect(sections?.get('b.c')?.length).toBe(0);
    expect(sections?.get('n')?.toString()).toBe('42');
    expect(sections?.size).toBe(3);
  });

  it('treats frame markers inside a payload as plain data', () => {
    const hostile = '@@NX run.code 1\n0\n@@NX end 0\n\n@@NX oom 1\n1\n';
    const sections = parseReport(frame([['run.out', hostile], ['run.code', 0]]));
    expect(sections?.get('run.out')?.toString()).toBe(hostile);
    expect(sections?.get('run.code')?.toString()).toBe('0');
    expect(sections?.has('oom')).toBe(false);
  });

  it('keeps binary payloads byte-exact', () => {
    const bytes = Buffer.from([0, 255, 10, 10, 64, 64, 78, 88, 32, 0]);
    expect(parseReport(frame([['run.out', bytes]]))?.get('run.out')?.equals(bytes)).toBe(true);
  });

  it('ignores anything after the end marker', () => {
    const withTail = Buffer.concat([frame([['a', 'x']]), Buffer.from('@@NX a 1\ny\ntrailing junk')]);
    expect(parseReport(withTail)?.get('a')?.toString()).toBe('x');
  });

  it.each([
    ['empty input', Buffer.alloc(0)],
    ['no end marker', frame([['a', 'x']], false)],
    ['garbage before the first frame', Buffer.concat([Buffer.from('oops\n'), frame([['a', 'x']])])],
    ['a forged frame injected before the real report', Buffer.concat([Buffer.from('@@NX a 1\nx\n@@NX a 1\ny\n@@NX end 0\n\n')])],
    ['declared length beyond the data', Buffer.from('@@NX a 100\nshort\n@@NX end 0\n\n')],
    ['declared length shorter than the data', Buffer.from('@@NX a 2\nhello\n@@NX end 0\n\n')],
    ['missing separator newline', Buffer.from('@@NX a 5\nhello@@NX end 0\n\n')],
    ['non-numeric length', Buffer.from('@@NX a five\nhello\n@@NX end 0\n\n')],
    ['negative length', Buffer.from('@@NX a -1\n\n@@NX end 0\n\n')],
    ['absurd length', Buffer.from('@@NX a 99999999999\nx\n@@NX end 0\n\n')],
    ['bad section name', Buffer.from('@@NX A_B 1\nx\n@@NX end 0\n\n')],
    ['end with a payload', Buffer.from('@@NX end 3\nabc\n')],
    ['header without newline', Buffer.from('@@NX a 1')],
    ['overlong header line', Buffer.from(`@@NX ${'a'.repeat(200)} 1\nx\n@@NX end 0\n\n`)],
    ['truncated mid-payload', frame([['a', 'x'.repeat(100)]]).subarray(0, 40)],
  ])('rejects a malformed report: %s', (_name, input) => {
    expect(parseReport(input)).toBeNull();
  });

  it('rejects more sections than any real report has', () => {
    const many = Array.from({ length: 64 }, (_, i) => [`s${i}`, 'x'] as const);
    expect(parseReport(frame(many))).toBeNull();
  });
});

describe('interpretExecution — status precedence', () => {
  it('success: exit 0, nothing cut', () => {
    const result = interpret(report({ run: { code: 0, ms: 37, out: 'hi\n', err: 'warn\n' } }));
    expect(result).toMatchObject({
      status: 'success',
      stdout: 'hi\n',
      stderr: 'warn\n',
      exitCode: 0,
      durationMs: 37,
      truncated: false,
    });
    expect(result.compile).toBeUndefined();
  });

  it('includes the compile step when there was one', () => {
    const result = interpret(report({ compile: { code: 0, ms: 800, err: 'Note: deprecation\n' }, run: { code: 0 } }));
    expect(result.status).toBe('success');
    expect(result.compile).toEqual({ stdout: '', stderr: 'Note: deprecation\n', exitCode: 0, durationMs: 800 });
  });

  it('1. memory_limit when the runner saw the container OOM-killed — even with no report', () => {
    expect(interpret(new Uint8Array(0), { oomKilled: true })).toMatchObject({
      status: 'memory_limit',
      stdout: '',
      exitCode: null,
    });
    // …and it outranks everything a report might claim, while keeping partial output.
    const withReport = interpret(report({ run: { code: 0, out: 'partial' } }), { oomKilled: true });
    expect(withReport).toMatchObject({ status: 'memory_limit', stdout: 'partial' });
    expect(interpret(new Uint8Array(0), { oomKilled: true, deadlineExceeded: true }).status).toBe('memory_limit');
  });

  it('2. timeout when the outer deadline fired — even with no report', () => {
    expect(interpret(new Uint8Array(0), { deadlineExceeded: true }).status).toBe('timeout');
    expect(interpret(Buffer.from('garbage'), { deadlineExceeded: true }).status).toBe('timeout');
  });

  it('3. internal_error for a missing, malformed or oversized report', () => {
    expect(interpret(new Uint8Array(0)).status).toBe('internal_error');
    expect(interpret(Buffer.from('sh: tar: not found\n')).status).toBe('internal_error');
    expect(interpret(report({ run: { code: 0 } }), { reportOverflow: true }).status).toBe('internal_error');
    expect(interpret(report({ run: { code: 0 } }).subarray(0, 60)).status).toBe('internal_error');
  });

  it('3. internal_error when unpacking failed or expected sections are missing or not numbers', () => {
    expect(interpret(report({ unpackCode: 2, scriptErr: 'tar: short read' }))).toMatchObject({
      status: 'internal_error',
      diagnostics: 'tar: short read',
    });
    // No run section although nothing failed before it.
    expect(interpret(report({})).status).toBe('internal_error');
    expect(interpret(report({ compile: { code: 0 } })).status).toBe('internal_error');
    expect(interpret(frame([['format', 'raw'], ['unpack.code', 0], ['run.code', 'zero']])).status).toBe('internal_error');
    expect(interpret(frame([['unpack.code', 0], ['run.code', 0]])).status).toBe('internal_error'); // no format
    expect(interpret(frame([['format', 'xml'], ['unpack.code', 0], ['run.code', 0]])).status).toBe('internal_error');
  });

  it('4c. compile_error when the compiler exits non-zero; the program has no exit code', () => {
    const result = interpret(report({ compile: { code: 1, err: 'Main.java:3: error: ; expected\n' } }));
    expect(result).toMatchObject({ status: 'compile_error', exitCode: null, stdout: '', durationMs: 0 });
    expect(result.compile).toMatchObject({ exitCode: 1, stderr: 'Main.java:3: error: ; expected\n' });
  });

  it('4b. timeout when the compiler was killed by the time limit (124 or 137)', () => {
    expect(interpret(report({ compile: { code: 137 } })).status).toBe('timeout');
    expect(interpret(report({ compile: { code: 124 } })).status).toBe('timeout');
  });

  it('4a. memory_limit when the compiler got SIGKILL and the cgroup recorded an OOM kill', () => {
    expect(interpret(report({ compile: { code: 137 }, oom: true })).status).toBe('memory_limit');
    // An OOM flag with an ordinary compiler failure is still a compile error.
    expect(interpret(report({ compile: { code: 1 }, oom: true })).status).toBe('compile_error');
  });

  it('5a. memory_limit when the program got SIGKILL and the cgroup recorded an OOM kill', () => {
    expect(interpret(report({ run: { code: 137, out: 'before' }, oom: true }))).toMatchObject({
      status: 'memory_limit',
      stdout: 'before',
      exitCode: 137,
    });
  });

  it('5b. timeout when the program was killed by the time limit (124 or 137)', () => {
    expect(interpret(report({ run: { code: 137, ms: 10_004 } }))).toMatchObject({
      status: 'timeout',
      durationMs: 10_004,
    });
    expect(interpret(report({ run: { code: 124 } })).status).toBe('timeout');
    // timeout outranks output_limit
    expect(interpret(report({ run: { code: 137, outCut: true } }))).toMatchObject({ status: 'timeout', truncated: true });
  });

  it('5c. runtime_error for any other non-zero exit, even when output was also cut', () => {
    expect(interpret(report({ run: { code: 1, err: 'Exception in thread "main"' } }))).toMatchObject({
      status: 'runtime_error',
      exitCode: 1,
    });
    expect(interpret(report({ run: { code: 143 } })).status).toBe('runtime_error');
    expect(interpret(report({ run: { code: 2, outCut: true } }))).toMatchObject({
      status: 'runtime_error',
      truncated: true,
    });
    // An OOM flag without SIGKILL does not turn a normal failure into memory_limit.
    expect(interpret(report({ run: { code: 1 }, oom: true })).status).toBe('runtime_error');
  });

  it('5d. output_limit only when the program otherwise succeeded', () => {
    expect(interpret(report({ run: { code: 0, outCut: true } }))).toMatchObject({ status: 'output_limit', truncated: true });
    expect(interpret(report({ run: { code: 0, errCut: true } })).status).toBe('output_limit');
  });

  it('a cut compile stream sets truncated but does not change a successful status', () => {
    expect(interpret(report({ compile: { code: 0, errCut: true }, run: { code: 0 } }))).toMatchObject({
      status: 'success',
      truncated: true,
    });
  });

  it('decodes base64 file sections and leaves control sections alone', () => {
    const b64 = (value: string) => Buffer.from(value).toString('base64');
    const wrapped = `${b64('hello ').slice(0, 4)}\n${b64('hello ').slice(4)}`; // decoders must ignore line breaks
    const result = interpret(
      frame([
        ['format', 'base64'],
        ['unpack.code', 0],
        ['run.code', 0],
        ['run.ms', 12],
        ['run.out', wrapped],
        ['run.out.truncated', 0],
        ['run.err', b64('@@NX end 0\n')],
        ['run.err.truncated', 0],
        ['oom', 0],
      ]),
    );
    expect(result).toMatchObject({ status: 'success', stdout: 'hello ', stderr: '@@NX end 0\n', durationMs: 12 });
  });

  it('never throws on invalid UTF-8 and clamps nonsense durations', () => {
    const result = interpret(report({ run: { code: 0, ms: -50, out: Buffer.from([0xff, 0xfe, 0x41]) } }));
    expect(result.stdout).toBe('\uFFFD\uFFFDA');
    expect(result.durationMs).toBe(0);
  });
});
