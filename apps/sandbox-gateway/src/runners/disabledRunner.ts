import { RunnerError } from './runner';
import type { Runner } from './runner';

/**
 * The default runner. It runs nothing.
 *
 * A gateway deployed without an explicit `RUNNER` must fail closed: it reports
 * itself not ready and answers every execution with `runtime_unavailable`. There
 * is no fallback that would run code some other, less isolated way.
 */
export function createDisabledRunner(): Runner {
  return {
    kind: 'disabled',
    ready: () => Promise.resolve(false),
    execute: () =>
      Promise.reject(
        new RunnerError('runtime_unavailable', 'code execution is not enabled on this deployment'),
      ),
  };
}
