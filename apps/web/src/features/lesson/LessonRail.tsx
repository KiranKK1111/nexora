'use client';

/**
 * The lesson workspace frame: a rail listing the current phase's lessons with
 * the learner's status on each, and the lesson itself beside it. The rail
 * collapses on wide screens (remembered) and becomes a drawer on narrow ones.
 */
import Link from 'next/link';
import { createContext, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { deriveStatus, tally, type ProgressStatus, type Requirements } from '@/features/progress/model';
import { useProgress } from '@/features/progress/store';
import { CheckIcon, ChevronLeft, ChevronRight, CloseIcon, SidebarIcon } from '@/features/shell/icons';

export interface RailConcept {
  id: string;
  title: string;
  href: string;
  written: boolean;
  req: Requirements;
}
export interface RailModule {
  id: string;
  title: string;
  concepts: RailConcept[];
}
export interface RailProps {
  subject: string;
  roadmapTitle: string;
  roadmapHref: string;
  phase: { number: number; total: number; title: string };
  prevPhaseHref?: string;
  nextPhaseHref?: string;
  modules: RailModule[];
  currentConcept: string;
}

const RailContext = createContext<{ toggle: () => void; open: boolean } | null>(null);
const STORAGE_KEY = 'nexora:layout:rail';

/** The button that shows or hides the rail. Placed by the lesson header. */
export function RailToggle() {
  const rail = useContext(RailContext);
  if (!rail) return null;
  return (
    <button type="button" className="btn btn-sm btn-quiet btn-icon flex-none" onClick={rail.toggle} aria-expanded={rail.open} aria-label={rail.open ? 'Hide the lesson list' : 'Show the lesson list'} title="Lessons">
      <SidebarIcon size={18} />
    </button>
  );
}

function StatusMark({ status, written }: { status: ProgressStatus; written: boolean }) {
  if (status === 'mastered') {
    return (
      <span className="grid size-4 flex-none place-items-center rounded-full bg-tone-green text-bg" title="Mastered">
        <CheckIcon size={10} strokeWidth={3.4} />
      </span>
    );
  }
  const ring = !written
    ? 'border-dashed border-line-strong'
    : status === 'needs-revision'
      ? 'border-tone-rose'
      : status === 'not-started'
        ? 'border-line-strong'
        : status === 'started'
          ? 'border-accent'
          : 'border-accent bg-[color-mix(in_oklab,var(--nx-accent)_38%,transparent)]';
  return <span className={`size-4 flex-none rounded-full border-[1.5px] ${ring}`} title={written ? status.replace('-', ' ') : 'Not written yet'} />;
}

function RailBody({ rail }: { rail: RailProps }) {
  const records = useProgress().subjects[rail.subject];
  const currentRef = useRef<HTMLAnchorElement>(null);
  const statuses = useMemo(() => {
    const now = Date.now();
    return new Map(rail.modules.flatMap((m) => m.concepts.map((c) => [c.id, deriveStatus(records?.[c.id], c.req, now)] as const)));
  }, [records, rail.modules]);
  const totals = tally([...statuses.values()]);

  useEffect(() => {
    currentRef.current?.scrollIntoView({ block: 'center' });
  }, []);

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="flex-none border-b border-line p-3">
        <Link href={rail.roadmapHref} className="text-[13px] font-medium text-muted hover:text-ink">
          {rail.roadmapTitle} roadmap
        </Link>
        <div className="mt-1.5 flex items-center gap-1">
          <div className="min-w-0 flex-1">
            <div className="font-mono text-[11.5px] text-muted">
              Phase {rail.phase.number} of {rail.phase.total}
            </div>
            <div className="truncate text-[15.5px] font-semibold leading-snug" title={rail.phase.title}>
              {rail.phase.title}
            </div>
          </div>
          {rail.prevPhaseHref ? (
            <Link href={rail.prevPhaseHref} className="btn btn-sm btn-quiet btn-icon" aria-label="Previous phase">
              <ChevronLeft size={18} />
            </Link>
          ) : (
            <span className="w-[34px]" />
          )}
          {rail.nextPhaseHref ? (
            <Link href={rail.nextPhaseHref} className="btn btn-sm btn-quiet btn-icon" aria-label="Next phase">
              <ChevronRight size={18} />
            </Link>
          ) : (
            <span className="w-[34px]" />
          )}
        </div>
        <div className="mt-2.5 h-1 overflow-hidden rounded-full bg-line-strong" role="progressbar" aria-label="Phase progress" aria-valuemin={0} aria-valuemax={totals.total} aria-valuenow={totals.mastered}>
          <div className="h-full rounded-full bg-tone-green transition-[width] duration-500" style={{ width: `${totals.total ? (totals.mastered / totals.total) * 100 : 0}%` }} />
        </div>
        <div className="mt-1.5 text-[12.5px] text-muted">
          {totals.mastered} of {totals.total} mastered
        </div>
      </div>

      <nav aria-label="Lessons in this phase" className="pane-scroll flex-1 px-2 py-3">
        {rail.modules.map((mod) => (
          <div key={mod.id} className="mb-4 last:mb-0">
            <div className="px-2.5 pb-1.5 text-[12.5px] font-semibold text-muted">{mod.title}</div>
            <ul>
              {mod.concepts.map((c) => {
                const current = c.id === rail.currentConcept;
                return (
                  <li key={c.id}>
                    <Link ref={current ? currentRef : undefined} href={c.href} aria-current={current ? 'page' : undefined} data-unwritten={!c.written || undefined} className="rail-item">
                      <StatusMark status={statuses.get(c.id) ?? 'not-started'} written={c.written} />
                      <span className="min-w-0 flex-1">{c.title}</span>
                    </Link>
                  </li>
                );
              })}
            </ul>
          </div>
        ))}
      </nav>
    </div>
  );
}

export function LessonWorkspace({ rail, children }: { rail: RailProps; children: ReactNode }) {
  // `open` drives the wide-screen column; `drawer` the narrow-screen overlay.
  const [open, setOpen] = useState(true);
  const [drawer, setDrawer] = useState(false);

  useEffect(() => {
    try {
      if (localStorage.getItem(STORAGE_KEY) === 'closed') setOpen(false);
    } catch {
      /* default stays */
    }
  }, []);
  useEffect(() => setDrawer(false), [rail.currentConcept]);

  const context = useMemo(
    () => ({
      open,
      toggle: () => {
        if (window.matchMedia('(min-width: 1024px)').matches) {
          setOpen((v) => {
            try {
              localStorage.setItem(STORAGE_KEY, v ? 'closed' : 'open');
            } catch {
              /* not persisted */
            }
            return !v;
          });
        } else setDrawer((v) => !v);
      },
    }),
    [open],
  );

  return (
    <RailContext.Provider value={context}>
      <div className="flex h-full min-h-0">
        {open && (
          <aside className="rail hidden h-full flex-none lg:block">
            <RailBody rail={rail} />
          </aside>
        )}
        <div className="h-full min-w-0 flex-1">{children}</div>
      </div>

      {drawer && (
        <div className="fixed inset-0 z-50 lg:hidden" role="dialog" aria-modal="true" aria-label="Lessons">
          <button type="button" className="absolute inset-0 bg-black/60" aria-label="Close the lesson list" onClick={() => setDrawer(false)} />
          <div className="rise absolute inset-y-0 left-0 flex w-[min(320px,88vw)] flex-col border-r border-line bg-bg" style={{ animationDuration: '0.22s' }}>
            <button type="button" className="btn btn-sm btn-quiet btn-icon absolute right-2 top-2 z-10" onClick={() => setDrawer(false)} aria-label="Close">
              <CloseIcon />
            </button>
            <RailBody rail={rail} />
          </div>
        </div>
      )}
    </RailContext.Provider>
  );
}
