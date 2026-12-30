'use client';

/**
 * The lab's files and settings: what is open, what it contains, where it came
 * from. Persisted in the browser, replaced by a lesson handoff when one is
 * waiting. No rendering and no network here.
 */
import { useCallback, useEffect, useState } from 'react';
import { takeHandoff, type LabFile, type LabHandoff } from './handoff';

export interface LabWorkspaceState {
  language: string;
  files: LabFile[];
  active: string;
  stdin: string;
  origin?: LabHandoff['origin'];
  expectedOutput?: string;
  prompt?: string;
}

const STORAGE_KEY = 'nexora:lab:workspace:v1';
export const MAX_FILES = 20;
const SAFE_PATH = /^[A-Za-z0-9._-]+(?:\/[A-Za-z0-9._-]+)*$/;

export const JAVA_TEMPLATE = `public class Main {
    public static void main(String[] args) {
        System.out.println("Hello from the Coding Lab!");
    }
}
`;
const DEFAULT: LabWorkspaceState = { language: 'java', files: [{ path: 'Main.java', content: JAVA_TEMPLATE }], active: 'Main.java', stdin: '' };

/** Why a file name cannot be used, or null if it can. */
export function fileNameProblem(path: string, existing: readonly { path: string }[]): string | null {
  if (!path) return 'Type a file name.';
  if (!SAFE_PATH.test(path) || path.includes('..')) return 'Use letters, digits, dots, hyphens and / only.';
  if (existing.some((f) => f.path === path)) return 'A file with that name already exists.';
  if (existing.length >= MAX_FILES) return `A workspace holds at most ${MAX_FILES} files.`;
  return null;
}

function loadSaved(): LabWorkspaceState | null {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    const parsed = raw ? (JSON.parse(raw) as LabWorkspaceState) : null;
    return parsed && Array.isArray(parsed.files) && parsed.files.length > 0 ? parsed : null;
  } catch {
    return null;
  }
}

export function useLabWorkspace() {
  const [ws, setWs] = useState<LabWorkspaceState>(DEFAULT);
  /** False until the saved workspace or a handoff has been read, so the editor mounts once with the right text. */
  const [ready, setReady] = useState(false);

  // A lesson handoff wins over the saved workspace; the saved workspace wins over the template.
  useEffect(() => {
    const handoff = takeHandoff();
    if (handoff) setWs({ language: handoff.language, files: handoff.files, active: handoff.files[0]?.path ?? 'Main.java', stdin: '', origin: handoff.origin, expectedOutput: handoff.expectedOutput, prompt: handoff.prompt });
    else {
      const saved = loadSaved();
      if (saved) setWs(saved);
    }
    setReady(true);
  }, []);

  // Save shortly after the learner stops typing rather than on every keystroke.
  useEffect(() => {
    if (!ready) return;
    const id = setTimeout(() => {
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(ws));
      } catch {
        /* the workspace still works for this visit */
      }
    }, 400);
    return () => clearTimeout(id);
  }, [ws, ready]);

  const select = useCallback((path: string) => setWs((w) => ({ ...w, active: path })), []);
  const edit = useCallback((content: string) => setWs((w) => ({ ...w, files: w.files.map((f) => (f.path === w.active ? { ...f, content } : f)) })), []);
  const setStdin = useCallback((stdin: string) => setWs((w) => ({ ...w, stdin })), []);
  const addFile = useCallback((path: string, content = '') => setWs((w) => (fileNameProblem(path, w.files) ? w : { ...w, files: [...w.files, { path, content }], active: path })), []);
  /** Rename a file. `content`, when given, replaces its contents in the same update (a renamed class, for example). */
  const renameFile = useCallback(
    (from: string, to: string, content?: string) =>
      setWs((w) => {
        if (from === to || fileNameProblem(to, w.files.filter((f) => f.path !== from))) return w;
        return { ...w, files: w.files.map((f) => (f.path === from ? { path: to, content: content ?? f.content } : f)), active: w.active === from ? to : w.active };
      }),
    [],
  );
  const removeFile = useCallback(
    (path: string) =>
      setWs((w) => {
        if (w.files.length <= 1) return w;
        const files = w.files.filter((f) => f.path !== path);
        return { ...w, files, active: w.active === path ? (files[0]?.path ?? '') : w.active };
      }),
    [],
  );
  /** Starts over with one file. Drops the lesson link: this is a fresh workspace. */
  const replace = useCallback((language: string, entryFile: string, template: string) => setWs({ language, files: [{ path: entryFile, content: template }], active: entryFile, stdin: '' }), []);

  const activeFile = ws.files.find((f) => f.path === ws.active) ?? ws.files[0];
  return { ws, ready, activeFile, select, edit, setStdin, addFile, renameFile, removeFile, replace };
}
