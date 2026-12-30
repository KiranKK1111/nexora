'use client';

import { useCallback, useEffect, useState } from 'react';
import type { RuntimeInfo } from '@nexora/runtime-contracts';
import { fetchRuntimes } from './client';

export type RuntimeState = { phase: 'checking' } | { phase: 'ready'; runtimes: RuntimeInfo[] } | { phase: 'offline'; reason: string };

/** Asks the gateway which runtimes exist. `recheck` lets the learner retry after an outage. */
export function useRuntimes(): { state: RuntimeState; recheck: () => void } {
  const [state, setState] = useState<RuntimeState>({ phase: 'checking' });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    setState({ phase: 'checking' });
    fetchRuntimes(controller.signal).then(
      (runtimes) => setState({ phase: 'ready', runtimes }),
      (err: Error) => err.name !== 'AbortError' && setState({ phase: 'offline', reason: err.message }),
    );
    return () => controller.abort();
  }, [attempt]);

  return { state, recheck: useCallback(() => setAttempt((n) => n + 1), []) };
}
