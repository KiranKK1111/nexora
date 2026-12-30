import { CONTROL_DIR, WORKSPACE_DIR, shq } from '../adapter';
import type { RuntimeAdapter } from '../adapter';

/** Where the build goes. The workspace is the only place a program may be executed from. */
const APP = `${CONTROL_DIR}/app.exe`;

export const csharpAdapter: RuntimeAdapter = {
  id: 'csharp',
  name: 'C#',
  // Mono's compiler understands C# up to 7.x; newer language features need the .NET SDK,
  // which cannot build a program in one offline command.
  toolchain: 'Mono (mcs)',
  version: '6.12',
  image: 'mono:6.12',
  entryFile: 'Program.cs',
  template: 'using System;\n\nclass Program\n{\n    static void Main()\n    {\n        Console.WriteLine("Hello, World!");\n    }\n}\n',

  compile(ctx) {
    return ['mcs', `-out:${APP}`, ...[...new Set([ctx.entry, ...ctx.files.filter((f) => f.endsWith('.cs'))])].map(shq)].join(' ');
  },

  run() {
    return ['mono', APP].join(' ');
  },

  dependencies: 'none',
  io: 'stdio',
  limits: { compileTimeoutMs: 30_000, runTimeoutMs: 10_000, memoryMb: 384, cpus: 1, pids: 64, outputBytes: 128 * 1024, workspaceMb: 64 },
  network: 'none',
  filesystem: 'ephemeral-workspace',

  normalizeResult(raw) {
    // Messages name files by their absolute path in the container; learners know them by relative name.
    const strip = (text: string): string => text.split(`${WORKSPACE_DIR}/`).join('');
    return { ...raw, stderr: strip(raw.stderr), compile: raw.compile ? { stdout: raw.compile.stdout, stderr: strip(raw.compile.stderr) } : raw.compile };
  },

  // Run for real on 2026-12-29 through the Docker runner. Not yet run through the Kubernetes runner.
  verified: true,
};
