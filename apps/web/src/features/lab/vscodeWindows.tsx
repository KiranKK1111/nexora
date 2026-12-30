'use client';

/**
 * VS Code windows, kept inside the app.
 *
 * VS Code's own "New Window" asks the browser for a new window. Here that
 * request is caught and becomes one more window in this list, so the lab stays
 * a single page: every window is a frame that keeps running, one is shown, and
 * the menu in the app header switches between them.
 */
import { Popover } from 'radix-ui';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ChevronDown, CloseIcon, PlusIcon } from '@/features/shell/icons';
import type { LabHandoff } from './handoff';

/** Same-origin path the workspace is proxied under. */
export const WORKSPACE_URL = (process.env.NEXT_PUBLIC_WORKSPACE_URL ?? '/workspace/').replace(/\/?$/, '/');
/** Where the exported lesson code lives inside the workspace container. */
const LESSONS_ROOT = '/home/workspace/lessons';
/** Each window is a whole VS Code with its own language servers, so the number is capped. */
export const WINDOW_LIMIT = 4;

export interface VsWindow {
  id: number;
  /** What the frame was first pointed at. Where it goes afterwards is its own business. */
  src: string;
  label: string;
}
export type Reach = 'checking' | 'up' | 'down';

/** A name for a window from the address it shows: the folder or workspace it has open. */
export function labelOf(search: string): string {
  const params = new URLSearchParams(search);
  const last = (path: string, back: number) => decodeURIComponent(path).split(/[\\/]/).filter(Boolean).at(-back);
  const workspace = params.get('workspace');
  // A workspace file is named after nothing useful ("lesson.code-workspace"); its folder is the lesson.
  if (workspace) return last(workspace, 2) ?? 'Workspace';
  const folder = params.get('folder');
  if (folder) return last(folder, 1) ?? 'Folder';
  return 'Empty window';
}

/** A lesson opens as a workspace whose programs are separate projects; otherwise the whole collection opens. */
function firstWindow(origin?: LabHandoff['origin']): string {
  const target = origin ? `workspace=${encodeURIComponent(`${LESSONS_ROOT}/${origin.phase}/${origin.concept}/lesson.code-workspace`)}` : `folder=${encodeURIComponent(LESSONS_ROOT)}`;
  return `${WORKSPACE_URL}?${target}`;
}

/**
 * The windows and which one is shown. Nothing is looked for or opened until
 * `enabled`: the workspace is a heavy thing to start for someone who never
 * leaves Quick run.
 */
export function useVsCodeWindows(enabled: boolean, origin?: LabHandoff['origin']) {
  const [reach, setReach] = useState<Reach>('checking');
  const [attempt, setAttempt] = useState(0);
  const [windows, setWindows] = useState<VsWindow[]>([]);
  const [active, setActive] = useState(0);
  const [notice, setNotice] = useState<string | null>(null);
  // The list as of now, not as of the last render: two windows asked for in one tick must both count.
  const list = useRef<VsWindow[]>([]);
  const nextId = useRef(1);

  useEffect(() => {
    if (!enabled) return;
    const controller = new AbortController();
    setReach('checking');
    // When the workspace is up its root answers 200; without it the proxy answers 502 and a static host 404.
    fetch(WORKSPACE_URL, { signal: controller.signal, cache: 'no-store' })
      .then((r) => setReach(r.ok ? 'up' : 'down'))
      .catch((err: Error) => err.name !== 'AbortError' && setReach('down'));
    return () => controller.abort();
  }, [enabled, attempt]);

  /** Opens a window on `url` (an empty one when omitted). False when the limit is reached. */
  const open = useCallback((url?: string): boolean => {
    if (list.current.length >= WINDOW_LIMIT) {
      setNotice(`${WINDOW_LIMIT} windows can be open at once. Close one to open another.`);
      return false;
    }
    const src = url ?? `${WORKSPACE_URL}?ew=true`;
    const id = nextId.current++;
    list.current = [...list.current, { id, src, label: labelOf(src.slice(src.indexOf('?'))) }];
    setWindows(list.current);
    setActive(id);
    setNotice(null);
    return true;
  }, []);

  const close = useCallback((id: number) => {
    if (list.current.length <= 1) return;
    const at = list.current.findIndex((w) => w.id === id);
    if (at < 0) return;
    list.current = list.current.filter((w) => w.id !== id);
    setWindows(list.current);
    setNotice(null);
    // Closing the window on show moves to its neighbour; closing another changes nothing on screen.
    setActive((current) => (current === id ? (list.current[Math.max(0, at - 1)] as VsWindow).id : current));
  }, []);

  /** A window went somewhere else (a folder was opened in it): rename it to match. */
  const relabel = useCallback((id: number, label: string) => {
    if (list.current.find((w) => w.id === id)?.label === label) return;
    list.current = list.current.map((w) => (w.id === id ? { ...w, label } : w));
    setWindows(list.current);
  }, []);

  // The first window, once the workspace is known to be there.
  useEffect(() => {
    if (enabled && reach === 'up' && list.current.length === 0) open(firstWindow(origin));
  }, [enabled, reach]); // eslint-disable-line react-hooks/exhaustive-deps

  const retry = useCallback(() => setAttempt((n) => n + 1), []);
  const clearNotice = useCallback(() => setNotice(null), []);
  return { reach, retry, windows, active, select: setActive, open, close, relabel, notice, clearNotice };
}
export type VsCodeWindows = ReturnType<typeof useVsCodeWindows>;

/** The header's list of open windows: switch, close, open another. */
export function WindowMenu({ vs }: { vs: VsCodeWindows }) {
  const [shown, setShown] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  // A new window that was refused opens the menu, so the reason is in front of the person who asked.
  // The lab keeps a second copy of this menu for phones; only the copy that is on screen opens.
  useEffect(() => {
    if (vs.notice && trigger.current?.offsetParent) setShown(true);
  }, [vs.notice]);
  const at = Math.max(
    0,
    vs.windows.findIndex((w) => w.id === vs.active),
  );
  const current = vs.windows[at];
  if (!current) return null;
  const full = vs.windows.length >= WINDOW_LIMIT;
  return (
    <Popover.Root
      open={shown}
      onOpenChange={(next) => {
        setShown(next);
        if (!next) vs.clearNotice();
      }}
    >
      <Popover.Trigger asChild>
        <button ref={trigger} type="button" className="btn btn-sm win-trigger" aria-label={`VS Code windows: window ${at + 1} of ${vs.windows.length}, ${current.label}`}>
          <span className="win-num" aria-hidden="true">
            {at + 1}
          </span>
          <span className="truncate">{current.label}</span>
          <ChevronDown size={15} className="flex-none text-muted" />
        </button>
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Content className="lang-picker win-menu" side="bottom" align="end" sideOffset={8} collisionPadding={10}>
          <div className="lang-picker-title">
            VS Code windows · {vs.windows.length} of {WINDOW_LIMIT}
          </div>
          <ul>
            {vs.windows.map((w, i) => (
              <li key={w.id} className="win-row" aria-current={w.id === vs.active || undefined}>
                <button
                  type="button"
                  className="win-pick"
                  onClick={() => {
                    vs.select(w.id);
                    setShown(false);
                  }}
                >
                  <span className="win-num" aria-hidden="true">
                    {i + 1}
                  </span>
                  <span className="truncate">{w.label}</span>
                </button>
                {vs.windows.length > 1 && (
                  <button type="button" className="win-close" onClick={() => vs.close(w.id)} aria-label={`Close window ${i + 1}: ${w.label}`} title="Close this window">
                    <CloseIcon size={14} />
                  </button>
                )}
              </li>
            ))}
          </ul>
          <button
            type="button"
            className="win-pick mt-1 w-full"
            disabled={full}
            onClick={() => {
              if (vs.open()) setShown(false);
            }}
          >
            <span className="win-num" aria-hidden="true">
              <PlusIcon size={14} />
            </span>
            New window
          </button>
          {(vs.notice || full) && (
            <p role="status" className="px-2 pb-1 pt-2 text-[12.5px] leading-snug text-muted">
              {vs.notice ?? `${WINDOW_LIMIT} windows can be open at once. Close one to open another.`}
            </p>
          )}
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}
