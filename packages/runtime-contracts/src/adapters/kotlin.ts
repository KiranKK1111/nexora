import { CONTROL_DIR, WORKSPACE_DIR, shq } from '../adapter';
import type { RuntimeAdapter } from '../adapter';

/** Where the build goes. The workspace is the only place a program may be executed from. */
const APP = `${CONTROL_DIR}/app.jar`;

export const kotlinAdapter: RuntimeAdapter = {
  id: 'kotlin',
  name: 'Kotlin',
  toolchain: 'kotlinc on OpenJDK 25',
  version: '2.5',
  // Built from infrastructure/docker/runtimes/kotlin.Dockerfile: there is no maintained official Kotlin image.
  // `nx-kotlinc` and `nx-kotlin` are that image's two small launchers (same folder).
  image: 'nexora/runtime-kotlin:2.5.0',
  entryFile: 'main.kt',
  template: 'fun main() {\n    println("Hello, World!")\n}\n',

  compile(ctx) {
    // nx-kotlinc is the compiler started with the image's start-up cache: about 0.8 s for a small
    // program, where the stock `kotlinc` launcher took 3.4 s. The standard library is not packed in.
    return ['nx-kotlinc', ...[...new Set([ctx.entry, ...ctx.files.filter((f) => f.endsWith('.kt'))])].map(shq), '-d', APP].join(' ');
  },

  run() {
    // Reads the main class from the jar and runs it with the image's own standard library.
    return ['nx-kotlin', APP].join(' ');
  },

  dependencies: 'none',
  io: 'stdio',
  limits: { compileTimeoutMs: 30_000, runTimeoutMs: 10_000, memoryMb: 1024, cpus: 2, pids: 128, outputBytes: 128 * 1024, workspaceMb: 64 },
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
