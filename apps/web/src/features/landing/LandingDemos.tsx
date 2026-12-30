'use client';

/** Small interactive pieces used only by the landing page. */
import { useEffect, useRef, useState } from 'react';
import type { CheckpointQuestion } from '@nexora/curriculum-schema';
import type { Metric, Scene, SimulatorId } from '@nexora/visualization-engine/schema';
import { CodePanel, Playground, prefersReducedMotion, Stage } from '@nexora/visualization-engine/react';
import { InlineRunner } from '@/features/lab/InlineRunner';
import { CheckIcon } from '@/features/shell/icons';
import { Inline, RichText } from '@/lib/RichText';

export interface LoopFrame {
  scene: Scene;
  caption: string;
  metrics?: Metric[];
}

/**
 * Plays a few frames of a real lesson on a loop, only while it is on screen.
 * Under reduced motion it shows the final frame and does not move.
 */
export function LoopStage({ frames, intervalMs = 2400 }: { frames: LoopFrame[]; intervalMs?: number }) {
  const [index, setIndex] = useState(0);
  const ref = useRef<HTMLDivElement>(null);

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
        if (entry?.isIntersecting) timer = setInterval(() => setIndex((i) => (i + 1) % frames.length), intervalMs);
      },
      { threshold: 0.35 },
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
    <div ref={ref}>
      <Stage
        scene={frame.scene}
        metrics={frame.metrics}
        footer={
          <p className="nxv-caption" aria-live="off">
            {frame.caption}
          </p>
        }
      />
    </div>
  );
}

export function DemoPlayground({ simulator, config }: { simulator: SimulatorId; config?: Record<string, string | number | boolean> }) {
  return (
    <div className="frame p-3 sm:p-4">
      <Playground simulator={simulator} config={config} />
    </div>
  );
}

export function DemoRunner({ code, language, fileName }: { code: string; language: string; fileName: string }) {
  return <InlineRunner code={code} language={language} fileName={fileName} height={300} />;
}

/** One real checkpoint question, answerable in place. */
export function QuickCheck({ question, language }: { question: CheckpointQuestion; language: string }) {
  const [chosen, setChosen] = useState<number | null>(null);
  const revealed = chosen !== null;
  return (
    <div className="frame">
      <div className="frame-bar">
        <strong>
          <Inline text={question.prompt} />
        </strong>
        {revealed && (
          <button type="button" className="btn btn-sm btn-quiet !min-h-8" onClick={() => setChosen(null)}>
            Try again
          </button>
        )}
      </div>
      <div className="grid gap-4 p-4 lg:grid-cols-2">
        {question.code && <CodePanel code={question.code} language={language} />}
        <div className="grid content-start gap-2">
          {question.options.map((option, i) => {
            const isAnswer = i === question.answer;
            const tone = !revealed ? '' : isAnswer ? 'border-tone-green bg-[color-mix(in_oklab,var(--nx-green)_12%,transparent)]' : chosen === i ? 'border-tone-rose bg-[color-mix(in_oklab,var(--nx-rose)_12%,transparent)]' : 'opacity-55';
            return (
              <button
                key={i}
                type="button"
                disabled={revealed}
                aria-pressed={chosen === i}
                onClick={() => setChosen(i)}
                className={`flex items-center justify-between gap-3 rounded-xl border border-line-strong px-4 py-3 text-left font-mono text-[14.5px] transition-colors enabled:hover:border-accent enabled:hover:bg-surface-2 disabled:cursor-default ${tone}`}
              >
                <span>
                  <Inline text={option} />
                </span>
                {revealed && isAnswer && <CheckIcon size={18} className="flex-none text-tone-green" />}
              </button>
            );
          })}
          {revealed && (
            <div className="rise mt-1 rounded-xl bg-surface-2 px-4 py-3" style={{ animationDuration: '0.3s' }} role="status">
              <div className={`text-[14px] font-semibold ${chosen === question.answer ? 'text-tone-green' : 'text-tone-rose'}`}>{chosen === question.answer ? 'Correct.' : 'Not quite.'}</div>
              <RichText text={question.explain} className="mt-1 !text-[15px]" />
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
