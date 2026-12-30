import { CONTROL_DIR, WORKSPACE_DIR, shq } from '../adapter';
import type { RuntimeAdapter } from '../adapter';

/** Where the build goes. The workspace is the only place a program may be executed from. */
const APP = `${CONTROL_DIR}/app`;

export const goAdapter: RuntimeAdapter = {
  id: 'go',
  name: 'Go',
  toolchain: 'Go toolchain',
  version: '1.24',
  // Built from infrastructure/docker/runtimes/go.Dockerfile: the official image plus the standard library,
  // already compiled. With the stock image every run recompiled it (about nine seconds).
  image: 'nexora/runtime-go:1.24',
  entryFile: 'main.go',
  template: 'package main\n\nimport "fmt"\n\nfunc main() {\n\tfmt.Println("Hello, World!")\n}\n',

  compile(ctx) {
    return ['go', 'build', '-o', APP, shq(ctx.entry)].join(' ');
  },

  run() {
    return `./${APP}`;
  },

  dependencies: 'none',
  // GOCACHE is the image's ready-made cache: read, never written (the image is read-only here), so a
  // run compiles only the learner's file and links. GOFLAGS and CGO_ENABLED are part of the cache key
  // and must match the Dockerfile. Scratch files go to the workspace: /tmp is 16 MB and not executable.
  env: { GOCACHE: '/opt/gocache', GOTMPDIR: `${WORKSPACE_DIR}/${CONTROL_DIR}`, GOFLAGS: '-buildvcs=false', CGO_ENABLED: '0' },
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
