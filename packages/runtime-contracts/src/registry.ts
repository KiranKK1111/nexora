/**
 * Runtime registry.
 *
 * ADDING A LANGUAGE takes exactly two steps:
 *   1. create `src/adapters/<id>.ts` exporting a `RuntimeAdapter`;
 *   2. add it to the `defaultRegistry` array at the bottom of this file.
 * Nothing in the gateway or the lab needs to change — both discover runtimes
 * through the registry (`GET /v1/runtimes` on the wire).
 */
import { isSimpleCommand } from './adapter';
import type { RuntimeAdapter } from './adapter';
import { LANGUAGE_ID_PATTERN, validateSourcePath } from './execution';
import { javaAdapter } from './adapters/java';
import { pythonAdapter } from './adapters/python';
import { javascriptAdapter } from './adapters/javascript';
import { typescriptAdapter } from './adapters/typescript';
import { cAdapter } from './adapters/c';
import { cppAdapter } from './adapters/cpp';
import { rustAdapter } from './adapters/rust';
import { rubyAdapter } from './adapters/ruby';
import { phpAdapter } from './adapters/php';
import { bashAdapter } from './adapters/bash';
import { goAdapter } from './adapters/go';
import { kotlinAdapter } from './adapters/kotlin';
import { csharpAdapter } from './adapters/csharp';
import { swiftAdapter } from './adapters/swift';
import { dartAdapter } from './adapters/dart';

export interface RuntimeRegistry {
  get(id: string): RuntimeAdapter | undefined;
  has(id: string): boolean;
  list(): readonly RuntimeAdapter[];
}

/**
 * Static checks every adapter must pass. Returns the list of problems (empty when
 * the adapter is well-formed). Run at registry construction so a broken adapter
 * stops the process at start-up instead of failing a learner's first request.
 */
export function checkAdapter(adapter: RuntimeAdapter): string[] {
  const problems: string[] = [];
  const say = (message: string): void => {
    problems.push(`adapter "${adapter.id}": ${message}`);
  };

  if (!LANGUAGE_ID_PATTERN.test(adapter.id)) say('id must be a lowercase slug');
  for (const field of ['name', 'toolchain', 'version', 'template'] as const) {
    if (adapter[field].length === 0) say(`${field} must not be empty`);
  }

  // "Pinned" means an explicit tag or digest that is not a moving alias.
  const reference = adapter.image.split('/').pop() ?? '';
  const pinned = adapter.image.includes('@sha256:') || /:[A-Za-z0-9._-]+$/.test(reference);
  if (!/^[a-z0-9][a-z0-9._/:@-]*$/.test(adapter.image) || !pinned || reference.endsWith(':latest')) {
    say('image must be a lowercase reference with a pinned tag or digest (not "latest")');
  }

  for (const [name, value] of Object.entries(adapter.env ?? {})) {
    if (!/^[A-Z][A-Z0-9_]*$/.test(name) || name === 'HOME' || name === 'PATH') say(`env name "${name}" must be upper case and may not be HOME or PATH`);
    if (!/^[A-Za-z0-9_@%+=:,./-]*$/.test(value)) say(`env value of "${name}" contains characters outside the safe set`);
  }

  const entryProblem = validateSourcePath(adapter.entryFile);
  if (entryProblem !== null) say(`entryFile is not a valid path: ${entryProblem}`);

  const { limits } = adapter;
  const positive: Array<[string, number]> = [
    ['runTimeoutMs', limits.runTimeoutMs],
    ['memoryMb', limits.memoryMb],
    ['cpus', limits.cpus],
    ['pids', limits.pids],
    ['outputBytes', limits.outputBytes],
    ['workspaceMb', limits.workspaceMb],
  ];
  for (const [name, value] of positive) {
    if (!Number.isFinite(value) || value <= 0) say(`limits.${name} must be a positive number`);
  }
  if (!Number.isFinite(limits.compileTimeoutMs) || limits.compileTimeoutMs < 0) {
    say('limits.compileTimeoutMs must not be negative');
  }

  // Build the commands for the adapter's own hello-world and make sure they are
  // simple commands. Skipped when the entry file itself is invalid.
  if (entryProblem === null) {
    const sample = { entry: adapter.entryFile, files: [adapter.entryFile] };
    try {
      const sampleProblem = adapter.validate?.(sample) ?? null;
      if (sampleProblem !== null) say(`rejects its own entry file: ${sampleProblem}`);
      const compile = adapter.compile?.(sample) ?? null;
      if (compile !== null) {
        if (!isSimpleCommand(compile)) say('compile() must return one simple shell command');
        if (limits.compileTimeoutMs <= 0) say('limits.compileTimeoutMs must be positive when compile() is defined');
      }
      if (!isSimpleCommand(adapter.run(sample))) say('run() must return one simple shell command');
    } catch (error) {
      say(`command builder threw: ${error instanceof Error ? error.message : String(error)}`);
    }
  }
  return problems;
}

export function createRegistry(adapters: readonly RuntimeAdapter[]): RuntimeRegistry {
  const byId = new Map<string, RuntimeAdapter>();
  const problems: string[] = [];
  for (const adapter of adapters) {
    if (byId.has(adapter.id)) problems.push(`duplicate adapter id "${adapter.id}"`);
    byId.set(adapter.id, adapter);
    problems.push(...checkAdapter(adapter));
  }
  if (problems.length > 0) {
    throw new Error(`Invalid runtime registry:\n- ${problems.join('\n- ')}`);
  }
  const ordered = Object.freeze([...byId.values()]);
  return {
    get: (id) => byId.get(id),
    has: (id) => byId.has(id),
    list: () => ordered,
  };
}

/** Every runtime the platform ships. Add new adapters here — one line each. */
export const defaultRegistry: RuntimeRegistry = createRegistry([
  javaAdapter,
  pythonAdapter,
  javascriptAdapter,
  typescriptAdapter,
  cAdapter,
  cppAdapter,
  rustAdapter,
  rubyAdapter,
  phpAdapter,
  bashAdapter,
  goAdapter,
  kotlinAdapter,
  csharpAdapter,
  swiftAdapter,
  dartAdapter,
]);
