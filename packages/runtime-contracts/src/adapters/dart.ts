import { WORKSPACE_DIR, shq } from '../adapter';
import type { RuntimeAdapter } from '../adapter';

export const dartAdapter: RuntimeAdapter = {
  id: 'dart',
  name: 'Dart',
  toolchain: 'Dart VM',
  version: '3.14',
  image: 'dart:3.14',
  entryFile: 'main.dart',
  template: "void main() {\n  print('Hello, World!');\n}\n",

  // No compile step: the VM runs the source directly.

  run(ctx) {
    return ['dart', shq(ctx.entry)].join(' ');
  },

  dependencies: 'none',
  io: 'stdio',
  limits: { compileTimeoutMs: 0, runTimeoutMs: 10_000, memoryMb: 512, cpus: 1, pids: 64, outputBytes: 128 * 1024, workspaceMb: 32 },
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
