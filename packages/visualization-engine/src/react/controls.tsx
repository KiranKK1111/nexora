'use client';

import { useEffect, useMemo, useRef, useSyncExternalStore, type RefObject, type ReactNode } from 'react';
import { tokenize } from '../code/tokenize';
import { createPlayer, PLAYER_SPEEDS, type Player, type PlayerOptions, type PlayerState } from '../player';

/** True when the learner has asked the system for less motion. */
export function prefersReducedMotion(): boolean {
  return typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

/**
 * Owns a player for the lifetime of the component and re-renders on change.
 * The player's autoplay timer is stopped on unmount.
 */
export function usePlayer(count: number, options?: PlayerOptions): [PlayerState, Player] {
  const optionsRef = useRef(options);
  optionsRef.current = options;
  const player = useMemo(
    () => createPlayer(count, { ...optionsRef.current, dwell: (i) => optionsRef.current?.dwell?.(i) ?? 3600 }),
    [count],
  );
  // Pause, not destroy: React may run an effect's cleanup and then the effect again on the
  // same instance (StrictMode does), and a destroyed player would stay dead. Pausing stops
  // the timer; useSyncExternalStore removes its own listener; nothing else is held.
  useEffect(() => () => player.pause(), [player]);
  const state = useSyncExternalStore(player.subscribe, player.getState, player.getState);
  return [state, player];
}

/** Arrow keys step, Space plays and pauses, Home restarts — while focus is inside `ref`. */
export function usePlayerKeys(ref: RefObject<HTMLElement | null>, player: Player): void {
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement;
      if (target.closest('input, textarea, select, [contenteditable="true"]')) return;
      if (e.key === 'ArrowRight') player.next();
      else if (e.key === 'ArrowLeft') player.prev();
      else if (e.key === 'Home') player.replay();
      else if (e.key === ' ' && !target.closest('button, a')) player.toggle();
      else return;
      e.preventDefault();
    };
    el.addEventListener('keydown', onKey);
    return () => el.removeEventListener('keydown', onKey);
  }, [ref, player]);
}

const Icon = ({ d }: { d: string }) => (
  <svg viewBox="0 0 20 20" width="16" height="16" aria-hidden="true" fill="currentColor">
    <path d={d} />
  </svg>
);
const ICONS = {
  prev: 'M12.7 4.3a1 1 0 0 1 0 1.4L8.4 10l4.3 4.3a1 1 0 0 1-1.4 1.4l-5-5a1 1 0 0 1 0-1.4l5-5a1 1 0 0 1 1.4 0z',
  next: 'M7.3 4.3a1 1 0 0 1 1.4 0l5 5a1 1 0 0 1 0 1.4l-5 5a1 1 0 0 1-1.4-1.4l4.3-4.3-4.3-4.3a1 1 0 0 1 0-1.4z',
  play: 'M6 4.5v11a.5.5 0 0 0 .77.42l8.5-5.5a.5.5 0 0 0 0-.84l-8.5-5.5A.5.5 0 0 0 6 4.5z',
  pause: 'M6 4h2.5v12H6zM11.5 4H14v12h-2.5z',
  replay: 'M10 4a6 6 0 1 1-5.66 4H2.2A8 8 0 1 0 10 2V0L6 3l4 3V4z',
};

export interface StepControlsProps {
  state: PlayerState;
  player: Player;
  /** Short labels for the timeline segments (tooltips and accessible names). */
  labels: string[];
  /** How long the current step stays on screen while playing, in ms. Drives the playhead. */
  dwellMs?: number;
}

/**
 * Transport controls and the step track. The track is one segment per step;
 * while playing, the current segment fills like a playhead so the learner can
 * see how long the step will stay.
 */
export function StepControls({ state, player, labels, dwellMs = 3600 }: StepControlsProps) {
  const { index, count, playing, speed } = state;
  const atEnd = index >= count - 1;
  return (
    <div className="nxv-controls">
      <div className="nxv-transport">
        <button type="button" className="nxv-btn is-icon" onClick={player.prev} disabled={index === 0} aria-label="Previous step">
          <Icon d={ICONS.prev} />
        </button>
        <button type="button" className="nxv-btn is-icon" onClick={() => player.toggle()} aria-label={playing ? 'Pause' : 'Play'}>
          <Icon d={playing ? ICONS.pause : ICONS.play} />
        </button>
        <button type="button" className="nxv-btn is-primary" onClick={atEnd ? player.replay : player.next} aria-label={atEnd ? 'Replay from the start' : 'Next step'}>
          {atEnd ? (
            <>
              <Icon d={ICONS.replay} /> Replay
            </>
          ) : (
            <>
              Next <Icon d={ICONS.next} />
            </>
          )}
        </button>
      </div>

      <ol className="nxv-track" aria-label="Steps" data-playing={playing || undefined} style={{ ['--nxv-dwell' as string]: `${Math.round(dwellMs)}ms` }}>
        {labels.map((label, i) => (
          <li key={i}>
            <button
              type="button"
              className={`nxv-seg${i === index ? ' is-current' : ''}${i < index ? ' is-done' : ''}`}
              onClick={() => player.goTo(i)}
              aria-label={`Step ${i + 1}: ${label}`}
              aria-current={i === index ? 'step' : undefined}
              title={label}
            >
              {/* Keyed by step and play state so the fill animation restarts cleanly. */}
              <span key={`${i === index}:${playing}`} className="nxv-seg-fill" />
            </button>
          </li>
        ))}
      </ol>

      <div className="nxv-meta">
        <span className="nxv-count" aria-live="polite">
          {index + 1} / {count}
        </span>
        <button
          type="button"
          className="nxv-btn is-ghost"
          onClick={() => player.setSpeed(PLAYER_SPEEDS[(PLAYER_SPEEDS.indexOf(speed as (typeof PLAYER_SPEEDS)[number]) + 1) % PLAYER_SPEEDS.length] ?? 1)}
          aria-label={`Playback speed ${speed}×. Change speed`}
          title="Playback speed"
        >
          {speed}×
        </button>
      </div>
    </div>
  );
}

export interface CodePanelProps {
  code: string;
  language?: string;
  /** 1-based line numbers to highlight. */
  highlight?: number[];
  title?: string;
  /** Controls shown at the right of the title bar, e.g. a Run button. */
  actions?: ReactNode;
}

/** Source code with line numbers and the lines the current step is about. */
export function CodePanel({ code, language = 'java', highlight, title, actions }: CodePanelProps) {
  const lines = useMemo(() => tokenize(code, language), [code, language]);
  const active = useMemo(() => new Set(highlight ?? []), [highlight]);
  const dimOthers = active.size > 0;
  const body = useRef<HTMLPreElement>(null);

  // When the panel is shorter than the code, follow the highlighted line — by moving this
  // panel's own scroll position only, never the page's.
  useEffect(() => {
    const pre = body.current;
    const line = pre?.querySelector<HTMLElement>('.nxv-line.is-active');
    if (!pre || !line || pre.scrollHeight <= pre.clientHeight) return;
    const top = line.offsetTop - pre.offsetTop;
    const margin = 44;
    if (top < pre.scrollTop + margin) pre.scrollTop = Math.max(0, top - margin);
    else if (top + line.offsetHeight > pre.scrollTop + pre.clientHeight - margin) pre.scrollTop = top + line.offsetHeight - pre.clientHeight + margin;
  }, [highlight]);

  return (
    <div className="nxv-code" data-dim={dimOthers || undefined}>
      {(title || actions) && (
        <div className="nxv-code-title">
          <span>{title}</span>
          {actions}
        </div>
      )}
      <pre ref={body} className="nxv-code-body" tabIndex={0} aria-label={title ?? 'Code'}>
        <code>
          {lines.map((tokens, i) => (
            <span key={i} className={`nxv-line${active.has(i + 1) ? ' is-active' : ''}`}>
              <span className="nxv-line-no" aria-hidden="true">
                {active.has(i + 1) ? '▸' : i + 1}
              </span>
              <span className="nxv-line-text">
                {tokens.length === 0
                  ? '\n'
                  : tokens.map((t, j) =>
                      t.kind === 'plain' ? (
                        t.text
                      ) : (
                        <span key={j} className={`nxv-tok-${t.kind}`}>
                          {t.text}
                        </span>
                      ),
                    )}
                {tokens.length > 0 && '\n'}
              </span>
            </span>
          ))}
        </code>
      </pre>
    </div>
  );
}

/** What the program has printed so far. */
export function OutputPanel({ output, label = 'Output' }: { output?: string; label?: string }) {
  const text = output?.replace(/\n+$/, '') ?? '';
  return (
    <div className="nxv-output">
      <div className="nxv-output-title">{label}</div>
      <pre className="nxv-output-body" aria-live="polite">
        {text === '' ? <span className="nxv-output-empty">nothing printed yet</span> : text}
      </pre>
    </div>
  );
}
