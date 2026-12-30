import { CONTROL_DIR, WORKSPACE_DIR, shq } from '../adapter';
import type { RuntimeAdapter } from '../adapter';

/** The compiled program. The workspace is the only place a program may be executed from. */
const APP = `${CONTROL_DIR}/app`;

export const cppAdapter: RuntimeAdapter = {
  id: 'cpp',
  name: 'C++',
  toolchain: 'GCC (g++)',
  version: '14',
  image: 'gcc:14',
  entryFile: 'main.cpp',
  template: '#include <iostream>\n\nint main() {\n    std::cout << "Hello, World!" << std::endl;\n    return 0;\n}\n',

  compile(ctx) {
    return ['g++', '-std=c++20', '-Wall', '-O0', '-o', APP, ...[...new Set([ctx.entry, ...ctx.files.filter((f) => /\.(cpp|cc|cxx)$/.test(f))])].map(shq)].join(' ');
  },

  run(ctx) {
    return `./${APP}`;
  },

  dependencies: 'none',
  io: 'stdio',
  limits: { compileTimeoutMs: 30_000, runTimeoutMs: 10_000, memoryMb: 512, cpus: 1, pids: 64, outputBytes: 128 * 1024, workspaceMb: 64 },
  network: 'none',
  filesystem: 'ephemeral-workspace',

  normalizeResult(raw) {
    // Messages name files by their absolute path in the container; learners know them by relative name.
    const strip = (text: string): string => text.split(`${WORKSPACE_DIR}/`).join('');
    return { ...raw, stderr: strip(raw.stderr), compile: raw.compile ? { stdout: raw.compile.stdout, stderr: strip(raw.compile.stderr) } : raw.compile };
  },

  // Run for real on 2026-12-29 through the Docker runner (see docs/architecture/sandbox-security.md). Not yet run through the Kubernetes runner.
  verified: true,
};
