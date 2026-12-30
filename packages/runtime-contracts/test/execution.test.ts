import { describe, expect, it } from 'vitest';
import {
  MAX_FILES,
  MAX_PATH_LENGTH,
  MAX_STDIN_BYTES,
  MAX_TOTAL_SOURCE_BYTES,
  PAYLOAD_TOO_LARGE_ISSUE,
  apiErrorSchema,
  executionRequestSchema,
  executionResultSchema,
  runtimesResponseSchema,
  utf8ByteLength,
  validateSourcePath,
} from '../src/index';

const file = (path: string, content = 'x') => ({ path, content });
const request = (overrides: Record<string, unknown> = {}) => ({
  language: 'java',
  files: [file('Main.java', 'class Main {}')],
  ...overrides,
});

function messages(input: unknown): string[] {
  const parsed = executionRequestSchema.safeParse(input);
  return parsed.success ? [] : parsed.error.issues.map((issue) => issue.message);
}

describe('validateSourcePath', () => {
  it.each(['Main.java', 'com/acme/App.java', 'src/main/java/a_b/C-1.txt', '.gitignore', 'a.b.c'])(
    'accepts %s',
    (path) => {
      expect(validateSourcePath(path)).toBeNull();
    },
  );

  it.each([
    ['', 'empty'],
    ['/etc/passwd', 'relative'],
    ['../secret', '".."'],
    ['a/../b', '".."'],
    ['a/./b', '"."'],
    ['a\\b.java', 'backslash'],
    ['a\0b', 'NUL'],
    ['a//b', 'empty segments'],
    ['dir/', 'trailing'],
    ['has space.java', 'only contain'],
    ['semi;colon', 'only contain'],
    ['quote\'.java', 'only contain'],
    ['dollar$.java', 'only contain'],
    ['ünïcode.java', 'only contain'],
    ['-d', 'must not start with "-"'],
    ['src/-Xplugin.java', 'must not start with "-"'],
    ['.nx/stdin', 'reserved'],
    ['.nx/classes/Main.class', 'reserved'],
  ])('rejects %j (%s)', (path, reason) => {
    expect(validateSourcePath(path)).toContain(reason);
  });

  it('rejects paths longer than the limit and over-long segments', () => {
    const long = `${'a/'.repeat(100)}b`; // 201 characters
    expect(long.length).toBe(MAX_PATH_LENGTH + 1);
    expect(validateSourcePath(long)).toContain('at most 200');
    expect(validateSourcePath(`${'a'.repeat(101)}.java`)).toContain('segments must be at most');
    expect(validateSourcePath(`${'a/'.repeat(99)}bc`)).toBeNull(); // exactly 200
  });
});

describe('executionRequestSchema', () => {
  it('accepts a minimal request and a full one', () => {
    expect(executionRequestSchema.safeParse(request()).success).toBe(true);
    const full = request({
      files: [file('Main.java'), file('util/Text.java'), file('data/input.txt')],
      entry: 'Main.java',
      stdin: '1 2 3\n',
    });
    expect(executionRequestSchema.parse(full)).toEqual(full);
  });

  it('rejects unknown properties (strict objects)', () => {
    expect(executionRequestSchema.safeParse(request({ image: 'evil:latest' })).success).toBe(false);
    expect(
      executionRequestSchema.safeParse(request({ files: [{ path: 'a.py', content: '', mode: 511 }] })).success,
    ).toBe(false);
  });

  it.each(['../Main.java', '/abs/Main.java', 'dir\\Main.java', 'a/../../b', '.nx/stdin'])(
    'rejects the unsafe file path %j',
    (path) => {
      expect(executionRequestSchema.safeParse(request({ files: [file(path)] })).success).toBe(false);
    },
  );

  it('rejects malformed language ids', () => {
    for (const language of ['', 'Java', 'java;rm', '../x', 'a'.repeat(33)]) {
      expect(executionRequestSchema.safeParse(request({ language })).success).toBe(false);
    }
  });

  it('requires 1..MAX_FILES files', () => {
    expect(executionRequestSchema.safeParse(request({ files: [] })).success).toBe(false);
    const many = Array.from({ length: MAX_FILES + 1 }, (_, i) => file(`F${i}.java`));
    expect(messages(request({ files: many }))).toContain(`at most ${MAX_FILES} files are allowed`);
    expect(executionRequestSchema.safeParse(request({ files: many.slice(0, MAX_FILES) })).success).toBe(true);
  });

  it('rejects duplicate paths and file/folder conflicts', () => {
    expect(messages(request({ files: [file('A.java'), file('A.java')] }))).toContain(
      'duplicate file path "A.java"',
    );
    expect(messages(request({ files: [file('a'), file('a/b.txt')] })).join()).toContain('conflicts');
  });

  it('rejects an entry that is not one of the files', () => {
    expect(messages(request({ entry: 'Other.java' }))).toContain(
      'entry must be the path of one of the submitted files',
    );
    expect(executionRequestSchema.safeParse(request({ entry: '../Main.java' })).success).toBe(false);
  });

  it('caps total source size in UTF-8 bytes and tags the issue as payload_too_large', () => {
    const half = 'a'.repeat(MAX_TOTAL_SOURCE_BYTES / 2);
    expect(executionRequestSchema.safeParse(request({ files: [file('a.txt', half), file('b.txt', half)] })).success).toBe(
      true,
    );
    const over = executionRequestSchema.safeParse(
      request({ files: [file('a.txt', half), file('b.txt', `${half}!`)] }),
    );
    expect(over.success).toBe(false);
    const issue = over.error?.issues[0];
    expect(issue?.code).toBe('custom');
    expect(issue && 'params' in issue ? issue.params : undefined).toEqual({ apiCode: PAYLOAD_TOO_LARGE_ISSUE });

    // Multi-byte characters count by encoded size, not by string length.
    const euro = '€'.repeat(Math.floor(MAX_TOTAL_SOURCE_BYTES / 3) + 1);
    expect(euro.length).toBeLessThan(MAX_TOTAL_SOURCE_BYTES);
    expect(utf8ByteLength(euro)).toBeGreaterThan(MAX_TOTAL_SOURCE_BYTES);
    expect(executionRequestSchema.safeParse(request({ files: [file('a.txt', euro)] })).success).toBe(false);
  });

  it('caps stdin', () => {
    expect(executionRequestSchema.safeParse(request({ stdin: 'x'.repeat(MAX_STDIN_BYTES) })).success).toBe(true);
    expect(messages(request({ stdin: 'x'.repeat(MAX_STDIN_BYTES + 1) }))).toContain(
      `stdin must be at most ${MAX_STDIN_BYTES} bytes`,
    );
  });
});

describe('response schemas', () => {
  it('accepts a successful result and a compile error', () => {
    const base = {
      id: 'abc',
      language: 'java',
      runtime: { id: 'java', version: '25' },
      stdout: '',
      stderr: '',
      truncated: false,
    };
    expect(
      executionResultSchema.safeParse({ ...base, status: 'success', exitCode: 0, durationMs: 12 }).success,
    ).toBe(true);
    expect(
      executionResultSchema.safeParse({
        ...base,
        status: 'compile_error',
        exitCode: null,
        durationMs: 0,
        compile: { stdout: '', stderr: 'Main.java:1: error', exitCode: 1, durationMs: 900 },
      }).success,
    ).toBe(true);
    expect(
      executionResultSchema.safeParse({ ...base, status: 'exploded', exitCode: 0, durationMs: 1 }).success,
    ).toBe(false);
  });

  it('validates API errors', () => {
    expect(
      apiErrorSchema.safeParse({ error: { code: 'rate_limited', message: 'slow down', retryAfterSeconds: 3 } })
        .success,
    ).toBe(true);
    expect(apiErrorSchema.safeParse({ error: { code: 'nope', message: 'x' } }).success).toBe(false);
  });

  it('validates the runtime catalogue', () => {
    expect(
      runtimesResponseSchema.safeParse({
        runtimes: [
          {
            id: 'java',
            name: 'Java',
            version: '25',
            entryFile: 'Main.java',
            status: 'unavailable',
            template: 'class Main {}',
            verified: false,
          },
        ],
      }).success,
    ).toBe(true);
  });
});
