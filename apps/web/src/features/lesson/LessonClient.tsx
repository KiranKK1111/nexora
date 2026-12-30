'use client';

/**
 * The interactive parts of a lesson page. Everything else on the page is
 * static HTML rendered at build time; only these islands ship JavaScript.
 */
import { useRouter } from 'next/navigation';
import { createContext, useCallback, useContext, useEffect, useId, useMemo, useState, type ReactNode } from 'react';
import type { CheckpointQuestion, Playground as PlaygroundData, Walkthrough as WalkthroughData } from '@nexora/curriculum-schema';
import { CodePanel, Playground } from '@nexora/visualization-engine/react';
import { stashHandoff, type LabHandoff } from '@/features/lab/handoff';
import { STATUS_LABEL, type ConceptProgress, type ProgressEvent, type ProgressStatus, type Requirements } from '@/features/progress/model';
import { progressStore, useConceptProgress } from '@/features/progress/store';
import { BookmarkIcon, CheckIcon, TerminalIcon } from '@/features/shell/icons';
import { Inline, RichText } from '@/lib/RichText';
import { routes } from '@/lib/routes';
import { Walkthrough } from './Walkthrough';

interface LessonIdentity {
  subject: string;
  phase: string;
  concept: string;
  title: string;
  language: string;
  entryFile: string;
  req: Requirements;
}

interface LessonContextValue extends LessonIdentity {
  status: ProgressStatus;
  record: ConceptProgress | undefined;
  bookmarked: boolean;
  note: string;
  send: (event: ProgressEvent) => void;
}

const LessonContext = createContext<LessonContextValue | null>(null);
export const useLesson = () => {
  const value = useContext(LessonContext);
  if (!value) throw new Error('Lesson components must be rendered inside <LessonProvider>');
  return value;
};

/** Records the visit, remembers where to resume, and shares progress with the islands below. */
export function LessonProvider({ identity, children }: { identity: LessonIdentity; children: ReactNode }) {
  const { subject, phase, concept, title } = identity;
  const req = useMemo(() => identity.req, [identity.req.walkthrough, identity.req.exercise, identity.req.checkpoint]); // eslint-disable-line react-hooks/exhaustive-deps
  const { record, status, send } = useConceptProgress(subject, concept, req);

  useEffect(() => {
    progressStore.record(subject, concept, { type: 'visit' }, req);
    progressStore.setLast({ subject, phase, concept, title, at: Date.now() });
  }, [subject, phase, concept, title, req]);

  const value = useMemo<LessonContextValue>(
    () => ({ ...identity, req, status, record, bookmarked: Boolean(record?.bookmarked), note: record?.note ?? '', send }),
    [identity, req, status, record, send],
  );
  return <LessonContext.Provider value={value}>{children}</LessonContext.Provider>;
}

/* ── walkthrough + playground ── */

export function LessonWalkthrough({ data }: { data: WalkthroughData }) {
  const { language, send } = useLesson();
  const onProgress = useCallback((stepsSeen: number, total: number) => send({ type: 'step', stepsSeen, total }), [send]);
  return <Walkthrough data={data} language={language} onProgress={onProgress} fill />;
}

export function LessonPlayground({ data }: { data: PlaygroundData }) {
  return (
    <div className="frame p-3 sm:p-4">
      <Playground simulator={data.simulator} config={data.config} />
    </div>
  );
}

/* ── depth switch ── */

const DEPTHS = [
  { id: 'beginner', label: 'Beginner', hint: 'Plain words' },
  { id: 'intermediate', label: 'Intermediate', hint: 'How it works' },
  { id: 'advanced', label: 'Advanced', hint: 'Internals and edge cases' },
] as const;
type Depth = (typeof DEPTHS)[number]['id'];
const DEPTH_KEY = 'nexora:depth';

/** Three explanations of the same concept. The choice is remembered across lessons. */
export function DepthTabs({ beginner, intermediate, advanced }: Record<Depth, ReactNode>) {
  const [depth, setDepth] = useState<Depth>('beginner');
  const id = useId();
  useEffect(() => {
    try {
      const saved = localStorage.getItem(DEPTH_KEY) as Depth | null;
      if (saved && DEPTHS.some((d) => d.id === saved)) setDepth(saved);
    } catch {
      /* default stays */
    }
  }, []);
  const choose = (next: Depth) => {
    setDepth(next);
    try {
      localStorage.setItem(DEPTH_KEY, next);
    } catch {
      /* not persisted */
    }
  };
  const panels = { beginner, intermediate, advanced };

  return (
    <div>
      <div role="tablist" aria-label="Explanation depth" className="mx-auto grid w-full max-w-[540px] grid-cols-3 gap-1 rounded-xl border border-line bg-surface-2 p-1">
        {DEPTHS.map((d) => (
          <button
            key={d.id}
            role="tab"
            type="button"
            id={`${id}-tab-${d.id}`}
            aria-selected={depth === d.id}
            aria-controls={`${id}-panel-${d.id}`}
            tabIndex={depth === d.id ? 0 : -1}
            onClick={() => choose(d.id)}
            onKeyDown={(e) => {
              const i = DEPTHS.findIndex((x) => x.id === depth);
              const next = e.key === 'ArrowRight' ? DEPTHS[(i + 1) % 3] : e.key === 'ArrowLeft' ? DEPTHS[(i + 2) % 3] : null;
              if (next) {
                choose(next.id);
                document.getElementById(`${id}-tab-${next.id}`)?.focus();
              }
            }}
            className="min-w-0 rounded-lg px-2 py-2 text-center transition-colors aria-selected:bg-surface aria-selected:shadow-sm"
          >
            <span className={`block text-[14px] font-semibold ${depth === d.id ? 'text-ink' : 'text-ink-2'}`}>{d.label}</span>
            <span className="hidden text-[11.5px] text-muted sm:block">{d.hint}</span>
          </button>
        ))}
      </div>
      {DEPTHS.map((d) => (
        <div key={d.id} role="tabpanel" id={`${id}-panel-${d.id}`} aria-labelledby={`${id}-tab-${d.id}`} hidden={depth !== d.id} className={depth === d.id ? 'rise mt-4' : ''} style={{ animationDuration: '0.3s' }}>
          {panels[d.id]}
        </div>
      ))}
    </div>
  );
}

/* ── open in lab ── */

export function OpenInLab({ code, kind, expectedOutput, prompt, label }: { code: string; kind: 'example' | 'exercise'; expectedOutput?: string; prompt?: string; label?: string }) {
  const router = useRouter();
  const { subject, phase, concept, title, language, entryFile, req } = useLesson();
  const open = () => {
    const handoff: LabHandoff = {
      origin: { subject, phase, concept, title, kind, req },
      language,
      files: [{ path: entryFile, content: code }],
      expectedOutput,
      prompt,
    };
    stashHandoff(handoff);
    router.push(routes.lab());
  };
  return (
    <button type="button" onClick={open} className="btn btn-sm !min-h-8">
      <TerminalIcon size={16} />
      {label ?? 'Open in Coding Lab'}
    </button>
  );
}

/* ── checkpoint ── */

export function Checkpoint({ questions }: { questions: CheckpointQuestion[] }) {
  const { send, language } = useLesson();
  const [answers, setAnswers] = useState<(number | null)[]>(() => questions.map(() => null));
  const [attempt, setAttempt] = useState(0);
  const answered = answers.filter((a) => a !== null).length;
  const correct = answers.filter((a, i) => a === questions[i]?.answer).length;
  const done = answered === questions.length;

  useEffect(() => {
    if (done) send({ type: 'checkpoint', correct, total: questions.length });
    // Only when the last answer lands; `send` and `correct` are stable for that moment.
  }, [done]); // eslint-disable-line react-hooks/exhaustive-deps

  const passed = done && correct / questions.length >= 0.8;

  return (
    <div className="grid grid-cols-1 gap-4">
      {questions.map((q, qi) => {
        const chosen = answers[qi];
        const revealed = chosen !== null && chosen !== undefined;
        return (
          <fieldset key={`${attempt}:${qi}`} className="card min-w-0 p-4 sm:p-5">
            <legend className="float-left mb-3 w-full">
              <span className="text-[13px] font-semibold text-muted">
                Question {qi + 1} · {q.type === 'predict' ? 'predict the result' : 'check the idea'}
              </span>
              <span className="mt-1.5 block text-[16.5px] font-semibold leading-snug text-ink">
                <Inline text={q.prompt} />
              </span>
            </legend>
            {q.code && (
              <div className="clear-both mb-3">
                <CodePanel code={q.code} language={language} />
              </div>
            )}
            <div className="clear-both grid gap-2">
              {q.options.map((option, oi) => {
                const isAnswer = oi === q.answer;
                const isChosen = chosen === oi;
                const tone = !revealed ? '' : isAnswer ? 'border-tone-green bg-[color-mix(in_oklab,var(--nx-green)_12%,transparent)]' : isChosen ? 'border-tone-rose bg-[color-mix(in_oklab,var(--nx-rose)_12%,transparent)]' : 'opacity-60';
                return (
                  <button
                    key={oi}
                    type="button"
                    disabled={revealed}
                    aria-pressed={isChosen}
                    onClick={() => setAnswers((prev) => prev.map((a, i) => (i === qi ? oi : a)))}
                    className={`flex items-start gap-3 rounded-xl border border-line-strong px-4 py-3 text-left text-[15px] transition-colors enabled:hover:border-accent enabled:hover:bg-surface-2 disabled:cursor-default ${tone}`}
                  >
                    <span className="mt-0.5 grid size-5 flex-none place-items-center rounded-md border border-line-strong font-mono text-[11px] text-muted">{String.fromCharCode(65 + oi)}</span>
                    <span className="min-w-0 flex-1 text-ink">
                      <Inline text={option} />
                    </span>
                    {revealed && isAnswer && <CheckIcon size={18} className="flex-none text-tone-green" />}
                  </button>
                );
              })}
            </div>
            {revealed && (
              <div className="rise mt-3 rounded-xl bg-surface-2 px-4 py-3" style={{ animationDuration: '0.3s' }} role="status">
                <div className={`text-[13px] font-semibold ${chosen === q.answer ? 'text-tone-green' : 'text-tone-rose'}`}>{chosen === q.answer ? 'Correct' : 'Not quite'}</div>
                <RichText text={q.explain} className="mt-1 !text-[15px]" />
              </div>
            )}
          </fieldset>
        );
      })}

      {done && (
        <div className="rise flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-line-strong bg-surface-2 px-5 py-4" role="status">
          <div>
            <div className="text-[17px] font-semibold">
              {correct} of {questions.length} correct{passed ? ' — checkpoint passed' : ''}
            </div>
            <div className="text-sm text-muted">{passed ? 'This counts towards mastering the concept.' : 'You need 80% to pass. Re-read the explanations above, then try again.'}</div>
          </div>
          <button
            type="button"
            className="btn btn-sm"
            onClick={() => {
              setAnswers(questions.map(() => null));
              setAttempt((n) => n + 1);
            }}
          >
            Try again
          </button>
        </div>
      )}
    </div>
  );
}

/* ── status, bookmark, notes ── */

const STATUS_TONE: Record<ProgressStatus, string> = {
  'not-started': 'var(--nx-neutral)',
  started: 'var(--nx-blue)',
  'in-progress': 'var(--nx-cyan)',
  practiced: 'var(--nx-violet)',
  assessed: 'var(--nx-amber)',
  mastered: 'var(--nx-green)',
  'needs-revision': 'var(--nx-rose)',
};

export function StatusBadge({ status }: { status: ProgressStatus }) {
  return (
    <span className="badge" style={{ ['--tone' as string]: STATUS_TONE[status] }}>
      <span className="size-1.5 rounded-full" style={{ background: STATUS_TONE[status] }} />
      {STATUS_LABEL[status]}
    </span>
  );
}

/** Status and bookmark, shown in the lesson header. */
export function LessonActions() {
  const { status, bookmarked, send } = useLesson();
  return (
    <span className="flex items-center gap-1">
      <StatusBadge status={status} />
      <button type="button" className="btn btn-sm btn-quiet btn-icon" aria-pressed={bookmarked} aria-label={bookmarked ? 'Remove bookmark' : 'Bookmark this lesson'} title={bookmarked ? 'Bookmarked' : 'Bookmark'} onClick={() => send({ type: 'bookmark', value: !bookmarked })}>
        <BookmarkIcon filled={bookmarked} className={bookmarked ? 'text-accent' : ''} />
      </button>
    </span>
  );
}
