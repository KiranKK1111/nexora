/**
 * The learner's own notes, any number per lesson, kept in this browser.
 *
 * Separate from learning progress on purpose: a note is something written, not
 * something measured, and it has a title and a body of its own. Like progress,
 * it stays on this device until accounts exist.
 */
import { useSyncExternalStore } from 'react';

export interface UserNote {
  id: string;
  title: string;
  body: string;
  /** Milliseconds since the epoch, for ordering and for the date on the card. */
  updatedAt: number;
}

export const NOTE_LIMITS = { title: 80, body: 8000, perLesson: 30 } as const;

const KEY = 'nexora:lesson-notes:v1';
type All = Record<string, UserNote[]>;
const NONE: UserNote[] = [];
let cache: All | null = null;
const listeners = new Set<() => void>();

function read(): All {
  if (cache) return cache;
  try {
    const parsed: unknown = JSON.parse(window.localStorage.getItem(KEY) ?? '{}');
    cache = parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? (parsed as All) : {};
  } catch {
    cache = {};
  }
  return cache;
}

function write(next: All) {
  cache = next;
  try {
    window.localStorage.setItem(KEY, JSON.stringify(next));
  } catch {
    /* kept for this visit only */
  }
  for (const listener of listeners) listener();
}

/** A title for a note saved without one: its first line. */
const titleFrom = (body: string) => body.trim().split('\n')[0]?.trim().slice(0, 60) || 'Untitled note';

export const notesStore = {
  /** A lesson's notes, oldest first. The same array until one of them changes. */
  list: (lesson: string): UserNote[] => read()[lesson] ?? NONE,

  /** Adds a note, or replaces the one with this id. Null when there is nothing to save or the lesson is full. */
  save(lesson: string, note: { id?: string; title: string; body: string }): UserNote | null {
    const body = note.body.slice(0, NOTE_LIMITS.body);
    const title = (note.title.trim() || titleFrom(body)).slice(0, NOTE_LIMITS.title);
    if (!body.trim() && !note.title.trim()) return null;
    const all = read();
    const existing = all[lesson] ?? NONE;
    const at = note.id ? existing.findIndex((n) => n.id === note.id) : -1;
    if (at < 0 && existing.length >= NOTE_LIMITS.perLesson) return null;
    const saved: UserNote = { id: at >= 0 ? (existing[at] as UserNote).id : (globalThis.crypto?.randomUUID?.() ?? `${Date.now().toString(36)}${Math.random().toString(36).slice(2)}`), title, body, updatedAt: Date.now() };
    write({ ...all, [lesson]: at >= 0 ? existing.map((n, i) => (i === at ? saved : n)) : [...existing, saved] });
    return saved;
  },

  remove(lesson: string, id: string) {
    const all = read();
    const left = (all[lesson] ?? NONE).filter((n) => n.id !== id);
    const next = { ...all };
    if (left.length) next[lesson] = left;
    else delete next[lesson];
    write(next);
  },

  /** Every note in every lesson. Used by "Erase my progress". */
  clear() {
    write({});
  },

  subscribe(listener: () => void) {
    listeners.add(listener);
    // Another tab changed the notes: read them again.
    const onStorage = (event: StorageEvent) => {
      if (event.key !== KEY && event.key !== null) return;
      cache = null;
      listener();
    };
    window.addEventListener('storage', onStorage);
    return () => {
      listeners.delete(listener);
      window.removeEventListener('storage', onStorage);
    };
  },
};

export function useLessonNotes(lesson: string): UserNote[] {
  return useSyncExternalStore(
    notesStore.subscribe,
    () => notesStore.list(lesson),
    () => NONE,
  );
}
