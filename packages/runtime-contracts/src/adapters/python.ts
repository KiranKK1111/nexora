import { WORKSPACE_DIR, shq } from '../adapter';
import type { RuntimeAdapter } from '../adapter';

export const pythonAdapter: RuntimeAdapter = {
  id: 'python',
  name: 'Python',
  toolchain: 'CPython',
  version: '3.13',
  image: 'python:3.13-alpine',
  entryFile: 'main.py',
  template: 'print("Hello, World!")\n',

  // No compile step: `compile` is intentionally absent.

  run(ctx) {
    // -E  ignore PYTHON* environment variables
    // -s  no user site-packages
    // -B  do not write .pyc files into the workspace
    //
    // Deliberately NOT `-I` (isolated mode): it also removes the script's own
    // directory from sys.path, which breaks `import helper` between a learner's
    // files. Isolation here comes from the container, not from interpreter flags —
    // everything the interpreter can import is either the stock image or the
    // learner's own workspace.
    return ['python3', '-E', '-s', '-B', shq(ctx.entry)].join(' ');
  },

  dependencies: 'none',
  io: 'stdio',
  limits: {
    compileTimeoutMs: 0,
    runTimeoutMs: 10_000,
    memoryMb: 192,
    cpus: 0.5,
    pids: 32,
    outputBytes: 128 * 1024,
    workspaceMb: 32,
  },
  network: 'none',
  filesystem: 'ephemeral-workspace',

  normalizeResult(raw) {
    // Tracebacks print absolute paths (`File "/workspace/main.py"`); learners only
    // know their files by relative name.
    const strip = (text: string): string => text.split(`${WORKSPACE_DIR}/`).join('');
    return { ...raw, stderr: strip(raw.stderr) };
  },

  // Run for real on 2026-12-27 through the Docker runner (Docker 29, Linux
  // containers): Python 3.13 programs compiled, ran and were limited as designed.
  // Not yet run through the Kubernetes runner.
  verified: true,
};
