import { CONTROL_DIR, WORKSPACE_DIR, shq } from '../adapter';
import type { RuntimeAdapter } from '../adapter';

/** The compiled program. The workspace is the only place a program may be executed from. */
const APP = `${CONTROL_DIR}/app`;

export const rustAdapter: RuntimeAdapter = {
  id: 'rust',
  name: 'Rust',
  toolchain: 'rustc',
  version: '1.100',
  image: 'rust:1.100-alpine',
  entryFile: 'main.rs',
  template: 'fn main() {\n    println!("Hello, World!");\n}\n',

  compile(ctx) {
    return ['rustc', '--edition', '2021', '-o', APP, shq(ctx.entry)].join(' ');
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
