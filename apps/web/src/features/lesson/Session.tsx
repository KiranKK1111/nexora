'use client';

/**
 * A lesson is a session with modes — Watch, Play, Code, Prove — plus Notes for
 * the theory. One mode is on screen at a time, so the page is a workspace to
 * act in, not an article to scroll.
 */
import Link from 'next/link';
import { useCallback, useEffect, useState, type ReactNode } from 'react';
import type { Example, Exercise } from '@nexora/curriculum-schema';
import { CodePanel, OutputPanel } from '@nexora/visualization-engine/react';
import { InlineRunner } from '@/features/lab/InlineRunner';
import { parseLines } from '@/features/lab/Editor';
import { ArrowRight, CheckIcon } from '@/features/shell/icons';
import { Inline, RichText } from '@/lib/RichText';
import { OpenInLab, useLesson } from './LessonClient';

/** Each mode has the same colour everywhere it appears: the landing page, the tabs, the lab. */
const MODE_HUE: Record<string, string> = { watch: 'blue', play: 'violet', code: 'green', prove: 'amber', notes: 'cyan' };

export type ModeId = 'watch' | 'play' | 'code' | 'prove' | 'notes';

export interface ModeDef {
  id: ModeId;
  label: string;
  hint: string;
}

/** Older links and other pages point at sections by these names. */
const HASH_ALIAS: Record<string, ModeId> = { walkthrough: 'watch', playground: 'play', examples: 'code', exercise: 'code', checkpoint: 'prove', explain: 'notes', why: 'notes' };

export interface SessionProps {
  modes: ModeDef[];
  /** One panel per mode id. A panel is mounted the first time its mode is opened. */
  panels: Partial<Record<ModeId, ReactNode>>;
  /** Where "next" goes after the last mode. */
  nextLesson?: { href: string; title: string };
}

export function Session({ modes, panels, nextLesson }: SessionProps) {
  const { record } = useLesson();
  const firstId = modes[0]?.id ?? 'notes';
  const [active, setActive] = useState<ModeId>(firstId);
  const [opened, setOpened] = useState<Set<ModeId>>(() => new Set([firstId]));

  const open = useCallback(
    (id: ModeId, updateHash = true) => {
      if (!modes.some((m) => m.id === id)) return;
      setActive(id);
      setOpened((prev) => (prev.has(id) ? prev : new Set(prev).add(id)));
      if (updateHash) history.replaceState(null, '', `#${id}`);
    },
    [modes],
  );

  useEffect(() => {
    const fromHash = () => {
      const raw = window.location.hash.slice(1);
      if (raw) open((HASH_ALIAS[raw] ?? raw) as ModeId, false);
    };
    fromHash();
    window.addEventListener('hashchange', fromHash);
    return () => window.removeEventListener('hashchange', fromHash);
  }, [open]);

  const done: Partial<Record<ModeId, boolean>> = {
    watch: Boolean(record?.walkthroughDone),
    code: Boolean(record?.practiced),
    prove: Boolean(record?.checkpoint?.passedAt),
  };
  const index = modes.findIndex((m) => m.id === active);
  // "Notes" is reference material, not a step on the path, so the path skips it.
  const next = modes.slice(index + 1).find((m) => m.id !== 'notes');

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="flex flex-none items-center gap-3 border-b border-line px-3 py-1.5 sm:px-5">
        <div className="session-tabs flex-1" role="tablist" aria-label="Lesson modes">
          {modes.map((m, i) => (
            <button
              key={m.id}
              type="button"
              role="tab"
              id={`mode-tab-${m.id}`}
              aria-selected={m.id === active}
              aria-controls={`mode-panel-${m.id}`}
              tabIndex={m.id === active ? 0 : -1}
              onClick={() => open(m.id)}
              onKeyDown={(e) => {
                const to = e.key === 'ArrowRight' ? modes[(i + 1) % modes.length] : e.key === 'ArrowLeft' ? modes[(i - 1 + modes.length) % modes.length] : undefined;
                if (to) {
                  open(to.id);
                  document.getElementById(`mode-tab-${to.id}`)?.focus();
                }
              }}
              className="session-tab"
              data-hue={MODE_HUE[m.id]}
              title={m.hint}
            >
              <span className="session-tab-mark" data-done={done[m.id] || undefined} aria-hidden="true">
                {done[m.id] ? <CheckIcon size={13} strokeWidth={3} /> : m.id === 'notes' ? '≡' : i + 1}
              </span>
              <span className="text-[15px] font-semibold">{m.label}</span>
              {done[m.id] && <span className="sr-only">(done)</span>}
            </button>
          ))}
        </div>
        {next ? (
          <button type="button" className="btn btn-sm btn-primary flex-none" onClick={() => open(next.id)}>
            <span className="hidden sm:inline">Next:</span> {next.label} <ArrowRight size={16} />
          </button>
        ) : (
          nextLesson && (
            <Link href={nextLesson.href} className="btn btn-sm btn-primary max-w-[46%] flex-none" title={nextLesson.title}>
              <span className="truncate">Next lesson</span> <ArrowRight size={16} className="flex-none" />
            </Link>
          )
        )}
      </div>

      <div className="min-h-0 flex-1">
        {modes.map((m) => (
          <div key={m.id} role="tabpanel" id={`mode-panel-${m.id}`} aria-labelledby={`mode-tab-${m.id}`} hidden={m.id !== active} className="h-full">
            {/* The walkthrough manages its own panes; every other mode is one scrolling column. */}
            {opened.has(m.id) &&
              (m.id === 'watch' ? (
                <div className="rise h-full overflow-y-auto p-3 sm:p-4 lg:overflow-hidden" style={{ animationDuration: '0.25s' }}>
                  {panels[m.id]}
                </div>
              ) : m.id === 'code' ? (
                <div className="rise h-full overflow-y-auto p-3 sm:p-4 lg:overflow-hidden" style={{ animationDuration: '0.25s' }}>
                  {panels[m.id]}
                </div>
              ) : (
                <div className="pane-scroll">
                  <div className="rise mx-auto max-w-[1180px] p-4 sm:p-6" style={{ animationDuration: '0.25s' }}>
                    {panels[m.id]}
                  </div>
                </div>
              ))}
          </div>
        ))}
      </div>
    </div>
  );
}

/* ───────────────────────── Code mode ───────────────────────── */

/**
 * The notes on an example. Each one names the lines it is about; choosing a
 * note marks those lines in the code beside it and scrolls them into view.
 * Choosing it again clears the mark.
 */
function LineNotes({ notes, active, onPick }: { notes: NonNullable<Example['notes']>; active: string | null; onPick: (lines: string | null) => void }) {
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex-none px-1 pb-3">
        <h3 className="text-[16px] font-semibold">Line by line</h3>
        <p className="mt-0.5 text-[13.5px] text-muted">Pick a note to light up its lines in the code.</p>
      </div>
      <ol className="line-notes">
        {notes.map((note, i) => {
          const on = active === note.lines;
          const [from, to] = note.lines.split('-');
          return (
            <li key={i}>
              <button type="button" className="line-note" aria-pressed={on} onClick={() => onPick(on ? null : note.lines)}>
                <span className="line-note-ref">{to ? `Lines ${from}–${to}` : `Line ${from}`}</span>
                <span className="line-note-text">
                  <Inline text={note.text} />
                </span>
              </button>
            </li>
          );
        })}
      </ol>
    </div>
  );
}

/**
 * Examples and the exercise as tabs. Every complete program can be edited and
 * run in place; the exercise checks the output and records the practice.
 */
export function CodeMode({ examples, exercise }: { examples: Example[]; exercise?: Exercise }) {
  const { language, entryFile, send } = useLesson();
  const tabs = [...examples.map((ex, i) => ({ key: `ex${i}`, label: ex.title, example: ex })), ...(exercise ? [{ key: 'exercise', label: `Exercise: ${exercise.title}`, example: undefined }] : [])];
  const [active, setActive] = useState(tabs[0]?.key ?? 'exercise');
  // The note whose lines are marked, remembered per tab so it clears when you switch example.
  const [picked, setPicked] = useState<{ tab: string; lines: string } | null>(null);

  // A link to #exercise opens the exercise tab directly.
  useEffect(() => {
    if (exercise && window.location.hash === '#exercise') setActive('exercise');
  }, [exercise]);

  const current = tabs.find((t) => t.key === active) ?? tabs[0];
  if (!current) return null;
  const ex = current.example;
  const lines = picked?.tab === current.key ? picked.lines : null;
  const pick = (value: string | null) => setPicked(value ? { tab: current.key, lines: value } : null);
  const marked = lines ? parseLines(lines) : null;

  return (
    <div className="code-mode">
      <div role="tablist" aria-label="Examples and exercise" className="code-tabs flex-none">
        {tabs.map((t) => (
          <button key={t.key} type="button" role="tab" aria-selected={t.key === current.key} onClick={() => setActive(t.key)} className="code-tab" data-exercise={t.key === 'exercise' || undefined}>
            {t.label}
          </button>
        ))}
      </div>

      {ex ? (
        ex.runnable ? (
          <div key={current.key} className={`code-split rise${ex.notes?.length ? ' with-notes' : ''}`} style={{ animationDuration: '0.25s' }}>
            <InlineRunner fill mark={marked} fileName={entryFile} language={language} code={ex.code} expectedOutput={ex.output} actions={<OpenInLab code={ex.code} kind="example" expectedOutput={ex.output} label="Open in the lab" />} height={Math.min(420, Math.max(220, ex.code.split('\n').length * 23 + 28))} />
            {ex.notes && ex.notes.length > 0 && (
              <aside className="code-aside flex flex-col" aria-label="Line by line">
                <LineNotes notes={ex.notes} active={lines} onPick={pick} />
              </aside>
            )}
          </div>
        ) : (
          <div key={current.key} className="code-split with-notes rise" style={{ animationDuration: '0.25s' }}>
            <div className="min-h-0 overflow-auto">
              <CodePanel code={ex.code} language={language} title="Fragment: not a complete program" highlight={marked ? Array.from({ length: marked.to - marked.from + 1 }, (_, k) => marked.from + k) : undefined} />
            </div>
            <aside className="code-aside flex flex-col" aria-label="Line by line">{ex.notes && ex.notes.length > 0 ? <LineNotes notes={ex.notes} active={lines} onPick={pick} /> : <p className="text-[15px] text-muted">This piece is shown to make a point. It cannot be run on its own.</p>}</aside>
          </div>
        )
      ) : (
        exercise && (
          <div key="exercise" className="code-split with-task rise" style={{ animationDuration: '0.25s' }}>
            <aside className="code-aside grid content-start gap-4" aria-label="The exercise">
              <div>
                <h3 className="mb-2 text-[14px] font-semibold text-muted">Your task</h3>
                <RichText text={exercise.prompt} className="!text-[15.5px]" />
              </div>
              {exercise.expectedOutput !== undefined && <OutputPanel output={exercise.expectedOutput} label="It should print" />}
              {exercise.hints && exercise.hints.length > 0 && (
                <details className="rounded-xl border border-line px-4 py-3">
                  <summary className="cursor-pointer text-[15px] font-semibold text-ink-2">Need a hint?</summary>
                  <ul className="rich mt-2 !text-[15px]">
                    {exercise.hints.map((h, i) => (
                      <li key={i}>
                        <Inline text={h} />
                      </li>
                    ))}
                  </ul>
                </details>
              )}
            </aside>
            <InlineRunner
              fill
              fileName={entryFile}
              language={language}
              code={exercise.starter}
              expectedOutput={exercise.expectedOutput}
              onMatch={() => send({ type: 'practice' })}
              actions={<OpenInLab code={exercise.starter} kind="exercise" expectedOutput={exercise.expectedOutput} prompt={exercise.prompt} label="Open in the lab" />}
              height={Math.min(440, Math.max(260, exercise.starter.split('\n').length * 23 + 28))}
            />
          </div>
        )
      )}
    </div>
  );
}
