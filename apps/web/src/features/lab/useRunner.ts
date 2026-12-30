'use client';

/**
 * Running code in the sandbox, as a hook. One implementation serves the lab,
 * the in-lesson runner and the landing page: it owns the request lifecycle,
 * cancels a run that is superseded or unmounted, and never throws into the UI.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import type { ExecutionRequest, ExecutionResult } from '@nexora/runtime-contracts';
import { execute, LabError } from './client';

export type RunState = { phase: 'idle' } | { phase: 'running' } | { phase: 'done'; result: ExecutionResult } | { phase: 'failed'; error: LabError };

export interface Runner {
  state: RunState;
  /** Starts a run, cancelling any run still in flight. Resolves with the result, or null if it did not finish. */
  start: (request: ExecutionRequest) => Promise<ExecutionResult | null>;
  reset: () => void;
}

export function useRunner(): Runner {
  const [state, setState] = useState<RunState>({ phase: 'idle' });
  const controller = useRef<AbortController | null>(null);
  useEffect(() => () => controller.current?.abort(), []);

  const start = useCallback(async (request: ExecutionRequest) => {
    controller.current?.abort();
    const mine = new AbortController();
    controller.current = mine;
    setState({ phase: 'running' });
    try {
      const result = await execute(request, mine.signal);
      if (mine.signal.aborted) return null;
      setState({ phase: 'done', result });
      return result;
    } catch (err) {
      if ((err as Error).name === 'AbortError' || mine.signal.aborted) return null;
      setState({ phase: 'failed', error: err instanceof LabError ? err : new LabError('bad_response', (err as Error).message) });
      return null;
    }
  }, []);

  const reset = useCallback(() => {
    controller.current?.abort();
    setState({ phase: 'idle' });
  }, []);

  return { state, start, reset };
}

/** The text a learner should read when a run did not compile or crashed. */
export function problemsOf(result: ExecutionResult): string {
  return (result.status === 'compile_error' ? result.compile?.stderr || result.compile?.stdout || '' : result.stderr).replace(/\n+$/, '');
}
