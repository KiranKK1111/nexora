import { WORKSPACE_DIR, shq } from '../adapter';
import type { RuntimeAdapter } from '../adapter';

export const typescriptAdapter: RuntimeAdapter = {
  id: 'typescript',
  name: 'TypeScript',
  toolchain: 'Node.js (type stripping)',
  version: '24',
  image: 'node:24-alpine',
  entryFile: 'main.ts',
  template: 'const who: string = "World";\nconsole.log(`Hello, ${who}!`);\n',

  // No compile step: `compile` is intentionally absent.

  run(ctx) {
    return ['node', '--disable-warning=ExperimentalWarning', shq(ctx.entry)].join(' ');
  },

  dependencies: 'none',
  io: 'stdio',
  limits: { compileTimeoutMs: 0, runTimeoutMs: 10_000, memoryMb: 256, cpus: 0.5, pids: 64, outputBytes: 128 * 1024, workspaceMb: 32 },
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
