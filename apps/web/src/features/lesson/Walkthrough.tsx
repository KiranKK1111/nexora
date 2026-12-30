'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import type { Walkthrough as WalkthroughData } from '@nexora/curriculum-schema';
import type { Scene } from '@nexora/visualization-engine/schema';
import { PLAYER_SPEEDS } from '@nexora/visualization-engine';
import { prefersReducedMotion, Stage, usePlayer, usePlayerKeys } from '@nexora/visualization-engine/react';
import { ArrowLeft, ArrowRight, BulbIcon, FrameIcon, PauseIcon, PlayIcon, ReplayIcon } from '@/features/shell/icons';
import { RichText } from '@/lib/RichText';
import { StepTimeline } from './StepTimeline';
import { WalkthroughCode } from './WalkthroughCode';

const CALLOUT_TONE = { insight: 'var(--nx-violet)', tip: 'var(--nx-green)', warn: 'var(--nx-amber)' } as const;
const CALLOUT_LABEL = { insight: 'Key idea', tip: 'Tip', warn: 'Watch out' } as const;

/** What the colours on the stage mean. One legend, because every picture is drawn the same way. */
const LEGEND: [hue: string, label: string][] = [
  ['green', 'new'],
  ['amber', 'changed or moving'],
  ['blue', 'active'],
  ['rose', 'failed'],
];

/**
 * A flow diagram is revealed as its story is told: a node appears at the first
 * step that makes it active (or sends something along one of its wires) and
 * stays from then on. Before anything has been reached the list is empty, and
 * the stage shows only the floor it will be built on.
 */
function revealsOf(scenes: (Scene | undefined)[]): (string[] | undefined)[] {
  const reached = new Set<string>();
  return scenes.map((scene) => {
    if (scene?.kind !== 'flow') return undefined;
    for (const n of scene.nodes) if (n.state === 'active' || n.state === 'done' || n.state === 'error') reached.add(n.id);
    for (const e of scene.edges ?? []) {
      if (e.state && e.state !== 'idle') {
        reached.add(e.from);
        reached.add(e.to);
        reached.add(`${e.from}->${e.to}`);
      }
    }
    return [...reached];
  });
}

/**
 * What is different at a step, worked out from the lesson's own data: the
 * values on the stage that moved, and the lines the program has now printed.
 * Nothing is written by hand, so every walkthrough gets it.
 */
function changesAt(steps: WalkthroughData['steps'], index: number): string[] {
  const step = steps[index];
  if (!step || index === 0) return [];
  const earlier = steps.slice(0, index).reverse();
  const out: string[] = [];

  const before = new Map((earlier.find((s) => s.metrics)?.metrics ?? []).map((m) => [m.label, m.value]));
  for (const m of step.metrics ?? []) {
    const was = before.get(m.label);
    // A value may itself be written as a change ("4 → 6"); what it ended as is what it was.
    const ended = was?.split('→').pop()?.trim();
    if (ended === undefined || m.value.includes('→')) {
      if (was !== m.value) out.push(`${m.label}: ${m.value}`);
    } else if (ended !== m.value) out.push(`${m.label}: ${ended} → ${m.value}`);
  }

  if (step.output !== undefined) {
    const printed = (text?: string) => (text ?? '').split('\n').filter((line) => line !== '');
    const had = printed(earlier.find((s) => s.output !== undefined)?.output).length;
    const fresh = printed(step.output).slice(had);
    for (const line of fresh.slice(0, 2)) out.push(`printed: ${line}`);
    if (fresh.length > 2) out.push(`and ${fresh.length - 2} more line${fresh.length === 3 ? '' : 's'} printed`);
  }
  return out;
}

export interface WalkthroughProps {
  data: WalkthroughData;
  language: string;
  /** Shown in the window bar. Defaults to the walkthrough's own title. */
  title?: string;
  /** Called with the number of steps seen so far whenever the learner advances. */
  onProgress?: (stepsSeen: number, total: number) => void;
  /** Start playing as soon as the walkthrough scrolls into view (never under reduced motion). */
  autoPlay?: boolean;
  /**
   * Fill the parent pane instead of growing with the content: picture and output on the left,
   * explanation and code on the right, transport pinned at the bottom. Used by the lesson workspace.
   */
  fill?: boolean;
}

/**
 * The step-through visualization, presented as one window: the stage leads,
 * the code it explains sits under it, the narration for the current step sits
 * beside it and the transport runs along the bottom. The learner moves with
 * the buttons, the track or the arrow keys.
 */
export function Walkthrough({ data, language, title, onProgress, autoPlay, fill }: WalkthroughProps) {
  const steps = data.steps;
  // A step without a scene keeps showing the last one that had a scene.
  const scenes = useMemo(() => {
    let current: Scene | undefined;
    return steps.map((s) => (current = s.scene ?? current));
  }, [steps]);

  // For a diagram that tells its story node by node, what has been reached by each step.
  const reveals = useMemo(() => revealsOf(scenes), [scenes]);

  // Longer explanations stay on screen longer during autoplay.
  const dwell = (i: number) => 2600 + (steps[i]?.body.length ?? 0) * 34;
  const [state, player] = usePlayer(steps.length, { dwell });
  const ref = useRef<HTMLDivElement>(null);
  const lastIndex = useRef(0);
  const seenIndex = useRef(0);
  const travel = useRef(1);
  usePlayerKeys(ref, player);
  // On a large picture the camera follows the action; this shows all of it instead.
  const [whole, setWhole] = useState(false);

  useEffect(() => {
    const el = ref.current;
    if (!autoPlay || !el || prefersReducedMotion() || !('IntersectionObserver' in window)) return;
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (!entry?.isIntersecting) return;
        player.play();
        observer.disconnect();
      },
      { threshold: 0.4 },
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, [autoPlay, player]);

  const onProgressRef = useRef(onProgress);
  onProgressRef.current = onProgress;
  useEffect(() => {
    onProgressRef.current?.(state.index + 1, steps.length);
  }, [state.index, steps.length]);

  const step = steps[state.index] ?? steps[0]!;
  const scene = scenes[state.index];
  const hasCode = Boolean(data.code);
  const showOutput = steps.some((s) => s.output !== undefined);
  const heading = title ?? data.title ?? 'Step by step';

  // The explanation slides in from the side you are travelling towards.
  // Remembered across renders, so the slide keeps its direction for the whole animation.
  if (seenIndex.current !== state.index) {
    travel.current = state.index > seenIndex.current ? 1 : -1;
    seenIndex.current = state.index;
  }
  const direction = travel.current;
  // The step being left stays for a moment, sliding out the way you came, before the new one arrives.
  const [leaving, setLeaving] = useState<{ index: number; direction: number } | null>(null);
  useEffect(() => {
    if (lastIndex.current !== state.index && !prefersReducedMotion()) setLeaving({ index: lastIndex.current, direction: state.index > lastIndex.current ? 1 : -1 });
    lastIndex.current = state.index;
  }, [state.index]);

  const changes = useMemo(() => changesAt(steps, state.index), [steps, state.index]);
  /** The words for one step: title, text and its callout. Used for the current step and for the one sliding out. */
  const explain = (index: number) => {
    const s = steps[index];
    if (!s) return null;
    return (
      <>
        <h3 className="wt-step-title">{s.title}</h3>
        <RichText text={s.body} className="mt-3" />
        {s.callout && (
          <div className="wt-callout" style={{ ['--hue' as string]: CALLOUT_TONE[s.callout.kind] }}>
            <span className="tile">
              <BulbIcon size={19} />
            </span>
            <div className="min-w-0">
              <div className="wt-callout-label">{CALLOUT_LABEL[s.callout.kind]}</div>
              <RichText text={s.callout.text} className="mt-1 !text-[15px]" />
            </div>
          </div>
        )}
      </>
    );
  };

  const atEnd = state.index >= steps.length - 1;
  const nextTitle = steps[state.index + 1]?.title;
  // "failed" is only explained when something on the stage has failed.
  const failing = scene?.kind === 'flow' && [...scene.nodes, ...(scene.edges ?? [])].some((x) => x.state === 'error');
  const legend = scene ? LEGEND.filter(([hue]) => hue !== 'rose' || failing) : undefined;
  const cycleSpeed = () => player.setSpeed(PLAYER_SPEEDS[(PLAYER_SPEEDS.indexOf(state.speed as (typeof PLAYER_SPEEDS)[number]) + 1) % PLAYER_SPEEDS.length] ?? 1);

  return (
    <div ref={ref} tabIndex={0} className={`wt${fill ? ' wt-fill' : ''}${hasCode ? '' : ' no-code'}`} aria-label={`${heading}. Use the arrow keys to move between steps.`}>
      <div className="wt-main">
        {/* The picture, with the controls that play it. */}
        <section className="wt-stage-card" aria-label="Animation">
          <header className="wt-stage-bar">
            <strong className="truncate">{heading}</strong>
            <div className="wt-tools">
              <button type="button" className="btn btn-sm" onClick={player.replay} disabled={state.index === 0 && !state.playing}>
                <ReplayIcon size={15} /> <span className="hidden sm:inline">Replay</span>
              </button>
              <button type="button" className="btn btn-sm" onClick={() => player.toggle()} aria-label={state.playing ? 'Pause' : 'Play'}>
                {state.playing ? <PauseIcon size={15} /> : <PlayIcon size={14} />} <span className="hidden sm:inline">{state.playing ? 'Pause' : 'Play'}</span>
              </button>
              {fill && (
                <button type="button" className="btn btn-sm" aria-pressed={whole} onClick={() => setWhole((w) => !w)} title={whole ? 'Follow the action again' : 'Show the whole picture'}>
                  <FrameIcon size={15} /> <span className="hidden xl:inline">{whole ? 'Following off' : 'Whole picture'}</span>
                </button>
              )}
              <button type="button" className="btn btn-sm btn-quiet font-mono" onClick={cycleSpeed} aria-label={`Playback speed ${state.speed}×. Change speed`} title="Playback speed">
                {state.speed}×
              </button>
            </div>
          </header>
          <div className="wt-stage">{scene && <Stage scene={scene} metrics={step.metrics} camera={fill} whole={whole} reveal={reveals[state.index]} />}</div>
          {/* Under the picture: what just changed in it, and what its colours mean. */}
          {(changes.length > 0 || legend) && (
            <footer className="wt-stage-foot">
              <ul key={state.index} className="wt-changes" aria-label="What changed at this step">
                {changes.map((change) => (
                  <li key={change}>{change}</li>
                ))}
              </ul>
              {fill && <span className="wt-hint">Scroll to zoom, drag to move</span>}
              {legend && (
                <ul className="wt-legend" aria-label="What the colours mean">
                  {legend.map(([hue, label]) => (
                    <li key={label} data-hue={hue}>
                      <span className="domain-dot" />
                      {label}
                    </li>
                  ))}
                </ul>
              )}
            </footer>
          )}
        </section>
        <StepTimeline state={state} player={player} labels={steps.map((s) => s.title)} dwellMs={dwell(state.index) / state.speed} />
      </div>

      <aside className="wt-aside" aria-label="Explanation">
        {/* What this step means, and the way to the next one. */}
        <section className="wt-guide">
          <header className="wt-guide-head">
            <span>
              Step {state.index + 1} <span className="text-muted">of {steps.length}</span>
            </span>
            {step.callout && (
              <span className="tag" style={{ ['--hue' as string]: CALLOUT_TONE[step.callout.kind] }}>
                {CALLOUT_LABEL[step.callout.kind]}
              </span>
            )}
          </header>
          <div className="wt-guide-scroll">
            {leaving && (
              <div key={`out-${leaving.index}`} className="wt-ghost" aria-hidden="true" style={{ ['--slide' as string]: `${-leaving.direction * 22}px` }} onAnimationEnd={() => setLeaving(null)}>
                {explain(leaving.index)}
              </div>
            )}
            <div key={state.index} className="wt-slide" style={{ ['--slide' as string]: `${direction * 22}px` }}>
              {explain(state.index)}
            </div>
          </div>
          <footer className="wt-guide-foot">
            <div className="flex gap-2">
              <button type="button" className="btn" onClick={player.prev} disabled={state.index === 0} aria-label="Previous step">
                <ArrowLeft size={17} /> Back
              </button>
              <button type="button" className="btn btn-primary min-w-0 flex-1 !justify-between" onClick={atEnd ? player.replay : player.next} aria-label={atEnd ? 'Replay from the start' : 'Next step'}>
                <span className="truncate">{atEnd ? 'Watch it again' : `Next: ${nextTitle}`}</span>
                {atEnd ? <ReplayIcon size={17} /> : <ArrowRight size={17} />}
              </button>
            </div>
            <p className="wt-keys">
              <kbd className="kbd">←</kbd>
              <kbd className="kbd">→</kbd> step <kbd className="kbd">Space</kbd> play <kbd className="kbd">Home</kbd> restart
            </p>
          </footer>
        </section>
        {hasCode && <WalkthroughCode code={data.code as string} language={language} highlight={step.lines} step={state.index} stepOutput={step.output} tracksOutput={showOutput} canRun={data.runnable !== false} />}
      </aside>
    </div>
  );
}
