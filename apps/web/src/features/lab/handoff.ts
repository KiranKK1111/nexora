/**
 * Lesson → Coding Lab handoff.
 *
 * "Open in Coding Lab" stores what the lab needs in sessionStorage and
 * navigates. Keeping it out of the URL means code of any size transfers
 * intact and nothing sensitive ends up in history or server logs.
 */

import type { Requirements } from '@/features/progress/model';

export interface LabFile {
  path: string;
  content: string;
}

export interface LabHandoff {
  /** Where the code came from, so the lab can link back and record practice. */
  origin: { subject: string; phase: string; concept: string; title: string; kind: 'example' | 'exercise'; req: Requirements };
  language: string;
  files: LabFile[];
  expectedOutput?: string;
  /** What the learner has to do, for exercises. */
  prompt?: string;
}

const KEY = 'nexora:lab:handoff';

export function stashHandoff(handoff: LabHandoff): void {
  try {
    sessionStorage.setItem(KEY, JSON.stringify(handoff));
  } catch {
    // Without storage the lab simply opens with its default workspace.
  }
}

/** Reads the pending handoff once and removes it. */
export function takeHandoff(): LabHandoff | null {
  try {
    const raw = sessionStorage.getItem(KEY);
    if (!raw) return null;
    sessionStorage.removeItem(KEY);
    const parsed = JSON.parse(raw) as LabHandoff;
    return Array.isArray(parsed.files) && parsed.files.length > 0 ? parsed : null;
  } catch {
    return null;
  }
}

/** Compares program output with the expected output, ignoring trailing whitespace on each line and at the end. */
export function outputMatches(actual: string, expected: string): boolean {
  const norm = (s: string) =>
    s
      .replace(/\r\n/g, '\n')
      .split('\n')
      .map((l) => l.trimEnd())
      .join('\n')
      .trimEnd();
  return norm(actual) === norm(expected);
}
