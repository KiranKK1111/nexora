'use client';

/**
 * Progress, shown where the learning is: on a subject's roadmap and on each of
 * its phases. There is no separate progress screen. Everything here reads the
 * progress store and the shape of the roadmap it is given, nothing else.
 */
import Link from 'next/link';
import { useMemo } from 'react';
import { StatusBadge } from '@/features/lesson/LessonClient';
import { ArrowRight, BookmarkIcon } from '@/features/shell/icons';
import { routes } from '@/lib/routes';
import { deriveStatus, tally, type ProgressStatus, type Requirements } from './model';
import { notesStore } from './notesStore';
import { progressStore, useProgress } from './store';

export interface ProgressConcept {
  id: string;
  title: string;
  req: Requirements;
}
export interface ProgressPhase {
  id: string;
  number: number;
  title: string;
  concepts: ProgressConcept[];
}

function useStatuses(subject: string, concepts: ProgressConcept[]): ProgressStatus[] {
  const records = useProgress().subjects[subject];
  return useMemo(() => {
    const now = Date.now();
    return concepts.map((c) => deriveStatus(records?.[c.id], c.req, now));
  }, [records, concepts]);
}

/** What each stage looks like, and what it is called. In the order a concept moves through them. */
const STATUS_LOOK: Record<ProgressStatus, { hue: string; label: string }> = {
  'not-started': { hue: 'none', label: 'Not started' },
  started: { hue: 'cyan', label: 'Opened' },
  'in-progress': { hue: 'blue', label: 'In progress' },
  practiced: { hue: 'violet', label: 'Practised' },
  assessed: { hue: 'amber', label: 'Checked' },
  mastered: { hue: 'green', label: 'Mastered' },
  'needs-revision': { hue: 'rose', label: 'Due for revision' },
};
const STAGES: ProgressStatus[] = ['started', 'in-progress', 'practiced', 'assessed', 'mastered', 'needs-revision'];
/** Round the ring from the top: what is furthest along first. */
const RING_ORDER: ProgressStatus[] = ['mastered', 'needs-revision', 'assessed', 'practiced', 'in-progress', 'started'];

/** The stages and their colours, with how many concepts are at each when counts are given. */
export function Legend({ counts }: { counts?: Partial<Record<ProgressStatus, number>> }) {
  return (
    <ul className={counts ? 'ring-legend' : 'flex flex-wrap gap-x-5 gap-y-2 text-[13px] text-ink-2'}>
      {STAGES.map((s) => (
        <li key={s} className="flex items-center gap-2" data-none={counts && !counts[s] ? '' : undefined}>
          <span className="map-cell" data-s={STATUS_LOOK[s].hue} />
          <span className="min-w-0 flex-1 truncate">{STATUS_LOOK[s].label}</span>
          {counts && <span className="font-mono tabular-nums">{counts[s] ?? 0}</span>}
        </li>
      ))}
    </ul>
  );
}

/**
 * The big ring: one arc per stage, in that stage's colour, each as long as its
 * share of the concepts. The number in the middle is the share mastered.
 */
export function ProgressRing({ subject, concepts, of = 'concepts', compact = false }: { subject: string; concepts: ProgressConcept[]; of?: string; compact?: boolean }) {
  const statuses = useStatuses(subject, concepts);
  const { counts, arcs, totals } = useMemo(() => {
    const counts: Partial<Record<ProgressStatus, number>> = {};
    for (const s of statuses) counts[s] = (counts[s] ?? 0) + 1;
    const total = statuses.length || 1;
    // A stage with one concept in five hundred must still be seen, so every arc has a least length.
    const raw = RING_ORDER.map((s) => ({ s, len: counts[s] ? Math.max(((counts[s] as number) / total) * 100, 1.4) : 0 })).filter((a) => a.len > 0);
    const sum = raw.reduce((n, a) => n + a.len, 0);
    const scale = sum > 100 ? 100 / sum : 1;
    let at = 0;
    const arcs = raw.map((a) => {
      const len = a.len * scale;
      const arc = { s: a.s, at, len };
      at += len;
      return arc;
    });
    return { counts, arcs, totals: tally(statuses) };
  }, [statuses]);

  const share = totals.total === 0 ? 0 : (totals.mastered / totals.total) * 100;
  const shown = share > 0 && share < 1 ? '<1' : String(Math.round(share));
  // A hair of track between neighbouring arcs, so two stages never read as one.
  const gap = arcs.length > 1 ? 0.8 : 0;
  return (
    <div className="ring-card" data-compact={compact || undefined}>
      <span className="big-ring" role="img" aria-label={`${shown}% of ${totals.total} ${of} mastered, ${totals.touched} opened`}>
        <svg viewBox="0 0 120 120" aria-hidden="true">
          <circle cx="60" cy="60" r="50" className="ring-track" />
          {arcs.map((a, i) => (
            <circle key={a.s} cx="60" cy="60" r="50" pathLength={100} className="ring-arc" data-s={STATUS_LOOK[a.s].hue} style={{ strokeDasharray: `${Math.max(a.len - gap, 0.6)} 100`, strokeDashoffset: -a.at, animationDelay: `${i * 90}ms` }} />
          ))}
        </svg>
        <span className="ring-value">
          <span>
            {shown}
            <small>%</small>
          </span>
          <em>mastered</em>
        </span>
      </span>
      <div className="min-w-0">
        <p className="text-[15px] font-semibold leading-snug">
          {totals.mastered} of {totals.total} {of} mastered
        </p>
        <p className="mt-0.5 text-[13.5px] text-muted">{totals.touched === 0 ? 'Open a lesson and the ring starts to fill.' : `${totals.touched} opened so far`}</p>
        <div className="mt-3">
          <Legend counts={counts} />
        </div>
      </div>
    </div>
  );
}

/** One square per concept of a phase, in the colour of its stage. */
export function PhaseMap({ subject, concepts }: { subject: string; concepts: ProgressConcept[] }) {
  const statuses = useStatuses(subject, concepts);
  return (
    <span className="map-cells" aria-hidden="true">
      {concepts.map((c, i) => {
        const look = STATUS_LOOK[statuses[i] ?? 'not-started'];
        return <span key={c.id} className="map-cell" data-s={look.hue} title={`${c.title}: ${look.label}`} />;
      })}
    </span>
  );
}

/** "3/25": how many of a phase's concepts are mastered. */
export function PhaseCount({ subject, concepts, label }: { subject: string; concepts: ProgressConcept[]; label: string }) {
  const t = tally(useStatuses(subject, concepts));
  return (
    <span className="font-mono text-[13px] tabular-nums text-muted" aria-label={`${label}: ${t.mastered} of ${t.total} mastered`}>
      <span className={t.mastered > 0 ? 'text-tone-green' : ''}>{t.mastered}</span>/{t.total}
    </span>
  );
}

export function ConceptStatus({ subject, concept }: { subject: string; concept: ProgressConcept }) {
  const [status] = useStatuses(subject, useMemo(() => [concept], [concept]));
  if (!status || status === 'not-started') return null;
  return <StatusBadge status={status} />;
}

/** "Continue where you left off" — shown only when there is somewhere to go back to. */
export function ResumeLink({ subject, fallbackHref, fallbackLabel }: { subject?: string; fallbackHref: string; fallbackLabel: string }) {
  const last = useProgress().last;
  const usable = last && (!subject || last.subject === subject);
  return (
    <Link href={usable ? routes.concept(last.subject, last.phase, last.concept) : fallbackHref} className="btn btn-primary max-w-full">
      <span className="truncate">{usable ? `Continue: ${last.title}` : fallbackLabel}</span>
      <ArrowRight size={18} className="flex-none" />
    </Link>
  );
}

/**
 * The two lists worth keeping beside a roadmap: what is due for another look,
 * and what was bookmarked. Each appears only when it has something in it.
 */
export function ProgressLists({ subject, phases }: { subject: string; phases: ProgressPhase[] }) {
  const records = useProgress().subjects[subject];
  const { due, bookmarks } = useMemo(() => {
    const now = Date.now();
    const cells = phases.flatMap((p) => p.concepts.map((c) => ({ ...c, phase: p.id, record: records?.[c.id], status: deriveStatus(records?.[c.id], c.req, now) })));
    return { due: cells.filter((c) => c.status === 'needs-revision'), bookmarks: cells.filter((c) => c.record?.bookmarked) };
  }, [records, phases]);
  if (due.length === 0 && bookmarks.length === 0) return null;
  return (
    <>
      {due.length > 0 && (
        <div>
          <h2 className="text-[15px] font-semibold text-muted">Due for revision</h2>
          <ul className="mt-2 grid gap-0.5">
            {due.map((c) => (
              <li key={c.id}>
                <Link href={`${routes.concept(subject, c.phase, c.id)}#checkpoint`} className="list-row" data-hue="rose">
                  <span className="map-cell" data-s="rose" />
                  <span className="min-w-0 flex-1 truncate">{c.title}</span>
                  <ArrowRight size={15} className="flex-none text-muted" />
                </Link>
              </li>
            ))}
          </ul>
        </div>
      )}
      {bookmarks.length > 0 && (
        <div>
          <h2 className="text-[15px] font-semibold text-muted">Bookmarks</h2>
          <ul className="mt-2 grid gap-0.5">
            {bookmarks.map((c) => (
              <li key={c.id}>
                <Link href={routes.concept(subject, c.phase, c.id)} className="list-row" data-hue="amber">
                  <BookmarkIcon filled size={15} className="flex-none text-hue" />
                  <span className="min-w-0 flex-1 truncate">{c.title}</span>
                </Link>
              </li>
            ))}
          </ul>
        </div>
      )}
    </>
  );
}

/** Where progress is kept, and the way to start again. */
export function EraseProgress() {
  return (
    <div className="flex flex-wrap items-center justify-between gap-x-8 gap-y-3">
      <p className="max-w-[70ch] text-[14px] text-muted">Progress, bookmarks and notes are stored in this browser only. They are not sent anywhere, and they will not follow you to another device until accounts are available.</p>
      <button
        type="button"
        className="btn btn-sm"
        onClick={() => {
          if (window.confirm('Erase all learning progress, bookmarks and notes stored in this browser, for every subject? This cannot be undone.')) {
            progressStore.clear();
            notesStore.clear();
          }
        }}
      >
        Erase my progress
      </button>
    </div>
  );
}
