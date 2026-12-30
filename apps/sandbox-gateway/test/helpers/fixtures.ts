import { pythonAdapter } from '@nexora/runtime-contracts';
import type { RuntimeAdapter } from '@nexora/runtime-contracts';
import { loadConfig } from '../../src/config';
import type { GatewayConfig } from '../../src/config';
import type { ExecutionJob } from '../../src/runners/runner';

/**
 * A fixture adapter whose commands are fixed, trusted test strings (`true`, `cat`,
 * `sh prog.sh`). It exists to exercise the supervisor protocol, not to run real
 * toolchains.
 */
export function fixtureAdapter(overrides: {
  compile?: string | null;
  run?: string;
  limits?: Partial<RuntimeAdapter['limits']>;
} = {}): RuntimeAdapter {
  const compile = overrides.compile ?? null;
  return {
    id: 'fixture',
    name: 'Fixture',
    toolchain: 'sh',
    version: '1',
    image: 'fixture.invalid/sh:1',
    entryFile: 'prog.sh',
    template: 'echo hello\n',
    ...(compile === null ? {} : { compile: () => compile }),
    run: () => overrides.run ?? 'sh prog.sh',
    dependencies: 'none',
    io: 'stdio',
    limits: {
      compileTimeoutMs: 10_000,
      runTimeoutMs: 10_000,
      memoryMb: 128,
      cpus: 1,
      pids: 32,
      outputBytes: 64 * 1024,
      workspaceMb: 16,
      ...overrides.limits,
    },
    network: 'none',
    filesystem: 'ephemeral-workspace',
    verified: false,
  };
}

export function makeJob(overrides: Partial<ExecutionJob> = {}): ExecutionJob {
  return {
    id: 'abc123def456',
    adapter: pythonAdapter,
    files: [{ path: 'main.py', content: 'print("hi")\n' }],
    entry: 'main.py',
    stdin: '',
    ...overrides,
  };
}

export function testConfig(env: Record<string, string> = {}): GatewayConfig {
  return loadConfig({ LOG_LEVEL: 'silent', ...env });
}
