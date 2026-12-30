import { CONTROL_DIR, WORKSPACE_DIR, shq } from '../adapter';
import type { RuntimeAdapter } from '../adapter';

/** Where the build goes. The workspace is the only place a program may be executed from. */
const APP = `${CONTROL_DIR}/app`;

export const swiftAdapter: RuntimeAdapter = {
  id: 'swift',
  name: 'Swift',
  toolchain: 'swiftc',
  version: '6.0',
  image: 'swift:6.0',
  entryFile: 'main.swift',
  template: 'print("Hello, World!")\n',

  compile(ctx) {
    return ['swiftc', '-module-cache-path', `${CONTROL_DIR}/cache`, '-o', APP, ...[...new Set([ctx.entry, ...ctx.files.filter((f) => f.endsWith('.swift'))])].map(shq)].join(' ');
  },

  run() {
    return `./${APP}`;
  },

  dependencies: 'none',
  // The compiler's scratch files do not fit in the 16 MB /tmp.
  env: { TMPDIR: `${WORKSPACE_DIR}/${CONTROL_DIR}` },
  io: 'stdio',
  limits: { compileTimeoutMs: 60_000, runTimeoutMs: 10_000, memoryMb: 1024, cpus: 2, pids: 128, outputBytes: 128 * 1024, workspaceMb: 128 },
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
