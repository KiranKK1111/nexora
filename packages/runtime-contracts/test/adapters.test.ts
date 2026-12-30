import { describe, expect, it } from 'vitest';
import {
  checkAdapter,
  createRegistry,
  defaultRegistry,
  isSimpleCommand,
  javaAdapter,
  javaMainClass,
  pythonAdapter,
  resolveEntry,
  runtimeInfoSchema,
  shq,
  toRuntimeInfo,
} from '../src/index';
import type { RuntimeAdapter } from '../src/index';

describe('shq', () => {
  it('wraps values in single quotes', () => {
    expect(shq('Main.java')).toBe("'Main.java'");
    expect(shq('')).toBe("''");
  });

  it('neutralises every shell metacharacter, including embedded quotes', () => {
    expect(shq("it's")).toBe("'it'\\''s'");
    expect(shq('$(rm -rf /); `id` && x | y > z')).toBe("'$(rm -rf /); `id` && x | y > z'");
    expect(isSimpleCommand(`cat ${shq('a; rm -rf / #')}`)).toBe(true);
  });

  it('is deliberately stricter than the shell about embedded quotes', () => {
    // `'a'\''b'` is valid shell, but isSimpleCommand refuses the backslash. That is
    // fine: request paths can never contain a quote, so a quote reaching a command
    // means something upstream is broken and refusing is the safe answer.
    expect(isSimpleCommand(`cat ${shq("a'b")}`)).toBe(false);
  });
});

describe('isSimpleCommand', () => {
  it.each([
    'true',
    "javac -encoding UTF-8 -d .nx/classes 'Main.java' 'com/acme/App.java'",
    "java -XX:+UseSerialGC -Xmx256m -cp .nx/classes 'com.acme.App'",
    "python3 -E -s -B 'main.py'",
    "echo 'a b  c; d | e'",
  ])('accepts %s', (command) => {
    expect(isSimpleCommand(command)).toBe(true);
  });

  it.each([
    '',
    ' leading',
    'trailing ',
    'double  space',
    'a; b',
    'a && b',
    'a | b',
    'a > out',
    'a < in',
    'echo $HOME',
    'echo `id`',
    'echo $(id)',
    'echo "quoted"',
    'echo a\\ b',
    'a\nb',
    'ls *.java',
    'a &',
    "echo 'unterminated",
    "echo 'line\nbreak'",
    'FOO=bar prog',
    '-rf x',
    "'quoted-program' arg",
    '(subshell)',
    'a #comment',
    '~/x',
  ])('rejects %j', (command) => {
    expect(isSimpleCommand(command)).toBe(false);
  });
});

describe('java adapter', () => {
  it('derives the main class from the entry path', () => {
    expect(javaMainClass('Main.java')).toBe('Main');
    expect(javaMainClass('com/acme/App.java')).toBe('com.acme.App');
    expect(javaMainClass('a/b/c/D_1.java')).toBe('a.b.c.D_1');
  });

  it('refuses entry paths that cannot be class names', () => {
    for (const entry of ['Main.py', 'Main', 'my-app/Main.java', '1st/Main.java', 'a.b/Main.java', 'Main.v2.java']) {
      expect(javaMainClass(entry)).toBeNull();
      expect(javaAdapter.validate?.({ entry, files: [entry] })).toMatch(/entry file/);
    }
    expect(javaAdapter.validate?.({ entry: 'Main.java', files: ['Main.java'] })).toBeNull();
  });

  it('compiles the entry file only, quoted, and lets javac find what it uses', () => {
    const command = javaAdapter.compile?.({ entry: 'Main.java', files: ['Main.java', 'Other.java', 'notes.txt'] });
    expect(command).toBe("javac -encoding UTF-8 -d .nx/classes -sourcepath . 'Main.java'");
    // An unrelated source in the workspace is not compiled, so it cannot fail this run.
    expect(command).not.toContain('Other.java');
  });

  it('runs the derived main class with a bounded JVM', () => {
    expect(javaAdapter.run({ entry: 'Main.java', files: ['Main.java'] })).toBe(
      "java -XX:+UseSerialGC -Xmx256m -Xss512k -XX:TieredStopAtLevel=1 -cp .nx/classes 'Main'",
    );
    expect(javaAdapter.run({ entry: 'com/acme/App.java', files: ['com/acme/App.java'] })).toMatch(
      / -cp \.nx\/classes 'com\.acme\.App'$/,
    );
    expect(() => javaAdapter.run({ entry: 'nope.txt', files: ['nope.txt'] })).toThrow(/does not name/);
  });

  it('keeps the heap below the container memory limit', () => {
    const heap = Number(/-Xmx(\d+)m/.exec(javaAdapter.run({ entry: 'Main.java', files: ['Main.java'] }))?.[1]);
    expect(heap).toBeGreaterThan(0);
    expect(heap).toBeLessThan(javaAdapter.limits.memoryMb);
  });
});

describe('python adapter', () => {
  it('has no compile step and runs the quoted entry file', () => {
    expect(pythonAdapter.compile).toBeUndefined();
    expect(pythonAdapter.run({ entry: 'pkg/main.py', files: ['pkg/main.py', 'pkg/helper.py'] })).toBe(
      "python3 -E -s -B 'pkg/main.py'",
    );
  });

  it('strips the workspace prefix from tracebacks', () => {
    const out = pythonAdapter.normalizeResult?.({
      stdout: '/workspace/kept',
      stderr: 'File "/workspace/main.py", line 1',
    });
    expect(out).toEqual({ stdout: '/workspace/kept', stderr: 'File "main.py", line 1' });
  });
});

describe('adapter contract (all registered adapters)', () => {
  it.each(defaultRegistry.list().map((adapter) => [adapter.id, adapter] as const))(
    '%s is level-1 and well-formed',
    (_id, adapter) => {
      expect(checkAdapter(adapter)).toEqual([]);
      expect(adapter.dependencies).toBe('none');
      expect(adapter.network).toBe('none');
      expect(adapter.io).toBe('stdio');
      expect(adapter.filesystem).toBe('ephemeral-workspace');
      // `verified` is a human claim ("this ran in a real container"), so the test
      // only requires that every adapter states it one way or the other.
      expect(typeof adapter.verified).toBe('boolean');
      expect(adapter.image).not.toMatch(/:latest$/);
      // The tmpfs workspace is charged to the memory limit.
      expect(adapter.limits.memoryMb).toBeGreaterThan(adapter.limits.workspaceMb);
      expect(runtimeInfoSchema.safeParse(toRuntimeInfo(adapter, 'available')).success).toBe(true);
    },
  );

  it('quotes user-controlled paths so the result is always a simple command', () => {
    for (const adapter of defaultRegistry.list()) {
      // Awkward but legal paths, in the adapter's own language.
      const ext = adapter.entryFile.slice(adapter.entryFile.lastIndexOf('.'));
      const files = [adapter.entryFile, `a.b/c-d/E_f${ext}`, `x/y/z${ext}`];
      const ctx = { entry: adapter.entryFile, files };
      const compile = adapter.compile?.(ctx) ?? null;
      if (compile !== null) {
        expect(isSimpleCommand(compile)).toBe(true);
        // The entry is always compiled; a language may leave its other files to be found by the compiler.
        expect(compile).toContain(`'${adapter.entryFile}'`);
        // Whatever paths the command names, it names quoted.
        for (const path of files) expect(compile.split(`'${path}'`).join('')).not.toContain(path);
      }
      const run = adapter.run(ctx);
      expect(isSimpleCommand(run)).toBe(true);
      expect(run.split(`'${adapter.entryFile}'`).join('')).not.toContain(adapter.entryFile);
    }
  });
});

describe('resolveEntry', () => {
  it('prefers the explicit entry, then the default entry file, then a lone file', () => {
    expect(resolveEntry(javaAdapter, ['A.java', 'Main.java'], 'A.java')).toEqual({ ok: true, entry: 'A.java' });
    expect(resolveEntry(javaAdapter, ['A.java', 'Main.java'])).toEqual({ ok: true, entry: 'Main.java' });
    expect(resolveEntry(javaAdapter, ['Solo.java'])).toEqual({ ok: true, entry: 'Solo.java' });
  });

  it('fails when the choice is ambiguous or the entry is unknown', () => {
    expect(resolveEntry(javaAdapter, ['A.java', 'B.java']).ok).toBe(false);
    expect(resolveEntry(javaAdapter, ['A.java'], 'Missing.java').ok).toBe(false);
  });
});

describe('adapter environment', () => {
  const base = defaultRegistry.get('python')!;
  it('accepts fixed, safe variables and rejects unsafe ones', () => {
    expect(checkAdapter({ ...base, env: { GOCACHE: '/workspace/.nx/cache' } })).toEqual([]);
    expect(checkAdapter({ ...base, env: { HOME: '/x' } }).length).toBe(1);
    expect(checkAdapter({ ...base, env: { lower: 'x' } }).length).toBe(1);
    expect(checkAdapter({ ...base, env: { A: '$(rm -rf /)' } }).length).toBe(1);
  });
});

describe('registry', () => {
  const custom: RuntimeAdapter = {
    ...pythonAdapter,
    id: 'ruby',
    name: 'Ruby',
    image: 'ruby:3.4-alpine',
    entryFile: 'main.rb',
    run: (ctx) => `ruby ${shq(ctx.entry)}`,
    normalizeResult: undefined,
  };

  it('ships every runtime', () => {
    expect(defaultRegistry.list().map((adapter) => adapter.id)).toEqual(['java', 'python', 'javascript', 'typescript', 'c', 'cpp', 'rust', 'ruby', 'php', 'bash', 'go', 'kotlin', 'csharp', 'swift', 'dart']);
    expect(defaultRegistry.get('java')).toBe(javaAdapter);
    expect(defaultRegistry.get('python')).toBe(pythonAdapter);
    expect(defaultRegistry.has('cobol')).toBe(false);
    expect(defaultRegistry.get('cobol')).toBeUndefined();
    // Lookups must not be fooled by Object.prototype keys.
    expect(defaultRegistry.get('constructor')).toBeUndefined();
    expect(defaultRegistry.get('__proto__')).toBeUndefined();
  });

  it('adding a language is one adapter object', () => {
    const registry = createRegistry([javaAdapter, custom]);
    expect(registry.get('ruby')?.run({ entry: 'main.rb', files: ['main.rb'] })).toBe("ruby 'main.rb'");
    expect(registry.list()).toHaveLength(2);
  });

  it('rejects duplicate ids', () => {
    expect(() => createRegistry([javaAdapter, javaAdapter])).toThrow(/duplicate adapter id "java"/);
  });

  it('rejects malformed adapters at construction', () => {
    expect(() => createRegistry([{ ...custom, id: 'Ruby!' }])).toThrow(/lowercase slug/);
    expect(() => createRegistry([{ ...custom, image: 'ruby:latest' }])).toThrow(/pinned tag/);
    expect(() => createRegistry([{ ...custom, image: 'ruby' }])).toThrow(/pinned tag/);
    expect(() => createRegistry([{ ...custom, image: 'registry.local:5000/ruby' }])).toThrow(/pinned tag/);
    expect(() => createRegistry([{ ...custom, run: (ctx) => `ruby ${ctx.entry}; id` }])).toThrow(
      /simple shell command/,
    );
    expect(() => createRegistry([{ ...custom, compile: () => 'make && make install' }])).toThrow(
      /simple shell command/,
    );
    expect(() =>
      createRegistry([{ ...custom, limits: { ...custom.limits, memoryMb: 0 } }]),
    ).toThrow(/memoryMb/);
    expect(() => createRegistry([{ ...custom, entryFile: '../main.rb' }])).toThrow(/entryFile/);
  });

  it('accepts digest-pinned images', () => {
    const digest = `ruby@sha256:${'a'.repeat(64)}`;
    expect(() => createRegistry([{ ...custom, image: digest }])).not.toThrow();
    expect(() => createRegistry([{ ...custom, image: 'registry.local:5000/team/ruby:3.4-alpine' }])).not.toThrow();
  });
});
