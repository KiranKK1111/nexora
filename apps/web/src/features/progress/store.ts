'use client';

/**
 * Progress storage.
 *
 * `ProgressStore` is the boundary: today the only implementation keeps progress
 * in this browser's localStorage; a synced implementation can replace it later
 * without touching any component. Progress is keyed by subject and concept id
 * and is entirely separate from curriculum files, so republishing a lesson
 * never erases anyone's history.
 */
import { useCallback, useMemo, useSyncExternalStore } from 'react';
import { applyEvent, deriveStatus, type ConceptProgress, type ProgressEvent, type ProgressStatus, type Requirements } from './model';

export type SubjectProgress = Record<string, ConceptProgress>;
export interface ProgressSnapshot {
  version: 1;
  subjects: Record<string, SubjectProgress>;
  last?: { subject: string; phase: string; concept: string; title: string; at: number };
}

export interface ProgressStore {
  get(): ProgressSnapshot;
  subscribe(listener: () => void): () => void;
  record(subject: string, concept: string, event: ProgressEvent, req: Requirements): void;
  setLast(last: NonNullable<ProgressSnapshot['last']>): void;
  clear(): void;
}

const KEY = 'nexora:progress:v1';
const EMPTY: ProgressSnapshot = { version: 1, subjects: {} };

function createLocalStore(): ProgressStore {
  let snapshot: ProgressSnapshot = EMPTY;
  let loaded = false;
  const listeners = new Set<() => void>();

  const load = () => {
    if (loaded || typeof window === 'undefined') return;
    loaded = true;
    try {
      const raw = window.localStorage.getItem(KEY);
      const parsed = raw ? (JSON.parse(raw) as ProgressSnapshot) : null;
      if (parsed && parsed.version === 1 && typeof parsed.subjects === 'object') snapshot = parsed;
    } catch {
      // Unreadable or blocked storage: start empty rather than break the page.
    }
  };
  const commit = (next: ProgressSnapshot) => {
    snapshot = next;
    try {
      window.localStorage.setItem(KEY, JSON.stringify(next));
    } catch {
      // Storage full or disabled: progress still works for this visit.
    }
    for (const listener of [...listeners]) listener();
  };

  if (typeof window !== 'undefined') {
    // Keep several open tabs in step.
    window.addEventListener('storage', (e) => {
      if (e.key !== KEY) return;
      loaded = false;
      load();
      for (const listener of [...listeners]) listener();
    });
  }

  return {
    get() {
      load();
      return snapshot;
    },
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    record(subject, concept, event, req) {
      load();
      const current = snapshot.subjects[subject] ?? {};
      const next = applyEvent(current[concept], event, req, Date.now());
      commit({ ...snapshot, subjects: { ...snapshot.subjects, [subject]: { ...current, [concept]: next } } });
    },
    setLast(last) {
      load();
      commit({ ...snapshot, last });
    },
    clear() {
      commit({ version: 1, subjects: {} });
    },
  };
}

export const progressStore: ProgressStore = createLocalStore();

const serverSnapshot = () => EMPTY;

/** The whole snapshot. Renders empty on the server and hydrates on the client. */
export function useProgress(): ProgressSnapshot {
  return useSyncExternalStore(progressStore.subscribe, progressStore.get, serverSnapshot);
}

export function useConceptProgress(subject: string, concept: string, req: Requirements) {
  const snapshot = useProgress();
  const record = snapshot.subjects[subject]?.[concept];
  const status: ProgressStatus = useMemo(() => deriveStatus(record, req, Date.now()), [record, req]);
  const send = useCallback((event: ProgressEvent) => progressStore.record(subject, concept, event, req), [subject, concept, req]);
  return { record, status, send };
}
