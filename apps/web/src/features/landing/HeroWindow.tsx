'use client';

import { useEffect, useRef, useState } from 'react';
import type { Metric, Scene } from '@nexora/visualization-engine/schema';
import { prefersReducedMotion, Stage } from '@nexora/visualization-engine/react';

export interface HeroFrame {
  scene: Scene;
  title: string;
  metrics?: Metric[];
  /** The source line this step runs, and its number. */
  line?: string;
  lineNo?: number;
}

/**
 * The opening figure: a real lesson playing by itself in a small window —
 * the picture, the line of code responsible, and where you are in the steps.
 * It plays only while visible, pauses under the pointer, and any step can be
 * clicked. Under reduced motion it rests on the last step.
 */
export function HeroWindow({ title, frames, intervalMs = 2800 }: { title: string; frames: HeroFrame[]; intervalMs?: number }) {
  const [index, setIndex] = useState(0);
  const [running, setRunning] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const hover = useRef(false);

  useEffect(() => {
    const el = ref.current;
    if (!el || frames.length < 2) return;
    if (prefersReducedMotion()) {
      setIndex(frames.length - 1);
      return;
    }
    let timer: ReturnType<typeof setInterval> | undefined;
    const observer = new IntersectionObserver(
      ([entry]) => {
        clearInterval(timer);
        const visible = Boolean(entry?.isIntersecting);
        setRunning(visible);
        if (visible) timer = setInterval(() => !hover.current && setIndex((i) => (i + 1) % frames.length), intervalMs);
      },
      { threshold: 0.3 },
    );
    observer.observe(el);
    return () => {
      clearInterval(timer);
      observer.disconnect();
    };
  }, [frames.length, intervalMs]);

  const frame = frames[index] ?? frames[0];
  if (!frame) return null;
  return (
    <div ref={ref} className="hero-window" onPointerEnter={() => (hover.current = true)} onPointerLeave={() => (hover.current = false)}>
      <div className="hero-window-bar">
        <span className="live-dot" data-hue="green" />
        <strong className="truncate">{title}</strong>
        <span className="ml-auto flex-none font-mono text-[12.5px] tabular-nums text-muted">
          step {index + 1} of {frames.length}
        </span>
      </div>
      <div className="p-3">
        <Stage scene={frame.scene} metrics={frame.metrics} />
        {frame.line && (
          <div key={`l${index}`} className="hero-line">
            <span className="hero-line-no">{frame.lineNo}</span>
            <code className="truncate">{frame.line}</code>
          </div>
        )}
        <p key={`t${index}`} className="hero-caption">
          {frame.title}
        </p>
        <div className="hero-steps" role="group" aria-label="Steps">
          {frames.map((f, i) => (
            <button key={i} type="button" onClick={() => setIndex(i)} aria-label={`Step ${i + 1}: ${f.title}`} aria-pressed={i === index} className={i < index ? 'is-done' : ''}>
              {i === index && <i key={`${index}-${running}`} style={{ animationDuration: `${intervalMs}ms`, animationPlayState: running ? 'running' : 'paused' }} />}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
