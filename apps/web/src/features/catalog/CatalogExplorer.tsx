'use client';

/**
 * The subject explorer. Every domain is a coloured section of subject cards;
 * a subject the catalog marks as featured also gets a large card at the top with its real
 * scope. The left pane filters and jumps, and follows the scroll position.
 *
 * Nothing here names a subject or a domain: colours come from catalog order
 * and icons from the title, so the screen grows with the catalog.
 */
import Link from 'next/link';
import { domAnimation, LazyMotion, MotionConfig } from 'motion/react';
import * as m from 'motion/react-m';
import { useEffect, useMemo, useRef, useState, type RefObject } from 'react';
import { ArrowRight, SearchIcon } from '@/features/shell/icons';
import { SlidingThumb } from '@/ui/SlidingThumb';
import { HUES, monogram, type Hue } from './hues';

export interface ExplorerSubject {
  id: string;
  title: string;
  tagline?: string;
  active: boolean;
  /** Also shown in the large card at the top. Every subject, featured or not, has its own card in its group. */
  featured?: boolean;
  href?: string;
  level?: string;
  scope?: { phases: number; concepts: number; lessons: number; animated: number };
  /** Share of each phase that is written, 0–1, in phase order. */
  track?: number[];
}
export interface ExplorerDomain {
  id: string;
  title: string;
  summary: string;
  hue: Hue;
  groups: { id: string; title: string; subjects: ExplorerSubject[] }[];
}

type Filter = 'all' | 'available' | 'planned';
const FILTERS: [Filter, string][] = [
  ['all', 'All'],
  ['available', 'Open now'],
  ['planned', 'Planned'],
];

const EASE = [0.2, 0.7, 0.2, 1] as const;
const group = { hidden: {}, show: { transition: { staggerChildren: 0.032, delayChildren: 0.04 } } };
const item = { hidden: { opacity: 0, y: 16, scale: 0.97 }, show: { opacity: 1, y: 0, scale: 1, transition: { duration: 0.46, ease: EASE } } };

function Controls({ query, onQuery, filter, onFilter }: { query: string; onQuery: (q: string) => void; filter: Filter; onFilter: (f: Filter) => void }) {
  return (
    <div className="grid gap-2.5">
      <label className="field">
        <SearchIcon size={16} className="flex-none" />
        <span className="sr-only">Find a subject</span>
        <input value={query} onChange={(e) => onQuery(e.target.value)} placeholder="Find a subject" autoComplete="off" spellCheck={false} />
      </label>
      <div role="group" aria-label="Availability" className="seg w-full">
        <SlidingThumb watch={filter} />
        {FILTERS.map(([id, label]) => (
          <button key={id} type="button" aria-pressed={filter === id} onClick={() => onFilter(id)} className="seg-item">
            {label}
          </button>
        ))}
      </div>
    </div>
  );
}

function SubjectCard({ subject, group: groupTitle }: { subject: ExplorerSubject; group: string }) {
  const body = (
    <>
      <span className="flex items-start justify-between gap-2">
        <span className="tile">{monogram(subject.title)}</span>
        {subject.active ? (
          <span className="tag" data-hue="green">
            <span className="live-dot" /> Open
          </span>
        ) : (
          <span className="tag tag-quiet">Planned</span>
        )}
      </span>
      <span className="mt-auto block">
        <span className={`block text-[16px] font-semibold leading-tight ${subject.active ? '' : 'text-ink-2'}`}>{subject.title}</span>
        <span className="mt-1 flex items-center justify-between gap-2 text-[13px] text-muted">
          <span className="truncate">{subject.scope ? `${subject.scope.lessons} of ${subject.scope.concepts} lessons` : groupTitle}</span>
          {subject.active && (
            <span className="subject-go">
              <ArrowRight size={15} />
            </span>
          )}
        </span>
      </span>
    </>
  );
  return (
    <m.li variants={item} className="flex">
      {subject.active && subject.href ? (
        <Link href={subject.href} className="subject-card w-full">
          {body}
        </Link>
      ) : (
        <div className="subject-card is-planned w-full" title="Planned: no lessons yet">
          {body}
        </div>
      )}
    </m.li>
  );
}

function Featured({ subject, hue }: { subject: ExplorerSubject; hue: Hue }) {
  const scope = subject.scope;
  return (
    <Link href={subject.href as string} className="featured" data-hue={hue}>
      <span className="min-w-0">
        <span className="flex flex-wrap items-center gap-3">
          <span className="tile !h-[52px] !w-[52px] !text-[16px]">{monogram(subject.title)}</span>
          <span className="tag" data-hue="green">
            <span className="live-dot" /> Open now
          </span>
          {subject.level && <span className="tag">{subject.level}</span>}
        </span>
        <span className="mt-4 block font-display text-[clamp(34px,4vw,54px)] font-bold leading-none tracking-[-0.04em]">{subject.title}</span>
        {subject.tagline && <span className="mt-3 block max-w-[48ch] text-[16.5px] leading-snug text-ink-2">{subject.tagline}</span>}
        {scope && (
          <span className="mt-6 flex flex-wrap gap-x-9 gap-y-4">
            {(
              [
                [scope.phases, 'phases'],
                [scope.concepts, 'concepts mapped'],
                [scope.lessons, 'lessons written'],
                [scope.animated, 'with animation'],
              ] as const
            ).map(([n, label]) => (
              <span key={label} className="featured-stat">
                <b>{n}</b>
                <span>{label}</span>
              </span>
            ))}
          </span>
        )}
      </span>
      <span className="grid gap-3">
        {subject.track && (
          <span className="track" role="img" aria-label="How much of each phase is written">
            {subject.track.map((v, i) => (
              <span key={i} className="track-bar" style={{ ['--v' as string]: Math.max(v, 0.04), ['--i' as string]: i, ['--bar' as string]: `var(--nx-${HUES[i % HUES.length]})` }}>
                <i />
              </span>
            ))}
          </span>
        )}
        <span className="flex items-center justify-between gap-3 text-[13.5px] text-muted">
          <span>Each bar is a phase; its height is how much is written.</span>
          <span className="btn btn-primary flex-none">
            Open the roadmap <ArrowRight size={17} />
          </span>
        </span>
      </span>
    </Link>
  );
}

function DomainSection({ domain, count, scroller }: { domain: ExplorerDomain; count: number; scroller: RefObject<HTMLDivElement | null> }) {
  return (
    <m.section id={`domain-${domain.id}`} data-hue={domain.hue} aria-labelledby={`domain-title-${domain.id}`} className="scroll-mt-5" variants={group} initial="hidden" whileInView="show" viewport={{ once: true, root: scroller, margin: '0px 0px -6% 0px' }}>
      <m.div variants={item} className="domain-head">
        <span className="tile">{monogram(domain.title)}</span>
        <span className="min-w-0">
          <h2 id={`domain-title-${domain.id}`} className="text-[clamp(19px,1.8vw,23px)] font-bold tracking-[-0.02em]">
            {domain.title}
          </h2>
          <p className="mt-1 text-[14.5px] leading-snug text-ink-2">{domain.summary}</p>
        </span>
        <span className="text-right">
          <span className="domain-count">{count}</span>
          <span className="block text-[12.5px] text-muted">subject{count === 1 ? '' : 's'}</span>
        </span>
      </m.div>
      {domain.groups.map((g) => (
        <div key={g.id} className="mt-5">
          <m.h3 variants={item} className="mb-2.5 flex items-center gap-2.5 text-[14px] font-semibold text-ink-2">
            <span className="domain-dot" />
            {g.title}
          </m.h3>
          <ul className="subject-grid">
            {g.subjects.map((s) => (
              <SubjectCard key={s.id} subject={s} group={g.title} />
            ))}
          </ul>
        </div>
      ))}
    </m.section>
  );
}

export function CatalogExplorer({ domains }: { domains: ExplorerDomain[] }) {
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<Filter>('all');
  const [current, setCurrent] = useState(domains[0]?.id ?? '');
  const scroller = useRef<HTMLDivElement>(null);

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase();
    return domains
      .map((domain) => ({
        ...domain,
        groups: domain.groups
          .map((g) => ({
            ...g,
            subjects: g.subjects.filter((s) => (filter === 'all' || (filter === 'available') === s.active) && (!q || s.title.toLowerCase().includes(q) || g.title.toLowerCase().includes(q) || domain.title.toLowerCase().includes(q))),
          }))
          .filter((g) => g.subjects.length > 0),
      }))
      .filter((domain) => domain.groups.length > 0);
  }, [domains, query, filter]);

  const featured = useMemo(() => domains.flatMap((d) => d.groups.flatMap((g) => g.subjects.filter((s) => s.featured && s.href).map((subject) => ({ subject, hue: d.hue })))), [domains]);
  const countOf = (d: ExplorerDomain) => d.groups.reduce((n, g) => n + g.subjects.length, 0);
  const total = visible.reduce((n, d) => n + countOf(d), 0);
  // Sections are keyed by the filter as well, so a change replays their entrance.
  const view = `${filter}|${query.trim().toLowerCase()}`;

  // The left pane highlights the domain you are reading: the last one whose heading has passed
  // the top of the right pane, or the last one of all once you reach the bottom (a short final
  // section can never reach the top). A click on the list wins until its scroll has settled.
  const pinned = useRef(0);
  useEffect(() => {
    const root = scroller.current;
    if (!root) return;
    const follow = () => {
      // While a click's own scroll is running, the clicked item stays chosen.
      if (Date.now() < pinned.current) return;
      const sections = Array.from(root.querySelectorAll<HTMLElement>('section[id^="domain-"]'));
      const line = root.getBoundingClientRect().top + 140;
      const atEnd = root.scrollTop + root.clientHeight >= root.scrollHeight - 8;
      const reading = atEnd ? sections.at(-1) : (sections.filter((el) => el.getBoundingClientRect().top <= line).at(-1) ?? sections[0]);
      if (reading) setCurrent(reading.id.replace('domain-', ''));
    };
    follow();
    root.addEventListener('scroll', follow, { passive: true });
    return () => root.removeEventListener('scroll', follow);
  }, [visible]);

  const jump = (id: string) => {
    const root = scroller.current;
    if (!root) return;
    setCurrent(id);
    // Hold the choice until the scroll it starts has finished, however long that takes.
    pinned.current = Date.now() + 3000;
    root.addEventListener('scrollend', () => (pinned.current = 0), { once: true });
    root.querySelector(`#domain-${id}`)?.scrollIntoView({ block: 'start' });
  };

  return (
    <LazyMotion features={domAnimation} strict>
      <MotionConfig reducedMotion="user">
        <div className="flex h-full min-h-0">
          <aside className="rail hidden h-full flex-none flex-col lg:flex" aria-label="Domains">
            <div className="flex-none border-b border-line p-3">
              <Controls query={query} onQuery={setQuery} filter={filter} onFilter={setFilter} />
            </div>
            <nav className="pane-scroll flex-1 p-2">
              {visible.map((d) => (
                <button key={d.id} type="button" onClick={() => jump(d.id)} data-hue={d.hue} aria-current={current === d.id ? 'page' : undefined} className="rail-item w-full text-left">
                  <span className="domain-dot" />
                  <span className="min-w-0 flex-1">{d.title}</span>
                  <span className="flex-none font-mono text-[12px] tabular-nums text-muted">{countOf(d)}</span>
                </button>
              ))}
              {visible.length === 0 && <p className="px-2.5 py-3 text-[14px] text-muted">Nothing matches.</p>}
            </nav>
            <div className="flex-none border-t border-line px-4 py-3 text-[13px] text-muted" aria-live="polite">
              {total} subject{total === 1 ? '' : 's'} shown
            </div>
          </aside>

          <div ref={scroller} className="pane-scroll min-w-0 flex-1">
            <div className="mx-auto max-w-[1180px] px-[var(--nx-gutter)] py-[clamp(22px,3vw,40px)]">
              <h1 className="rise font-display text-[clamp(32px,4.4vw,58px)] font-bold leading-[1.02] tracking-[-0.04em]">Pick what to learn</h1>
              <p className="rise rise-2 mt-3 max-w-[58ch] text-[clamp(16px,1.25vw,18.5px)] leading-relaxed text-ink-2">Every subject is a roadmap of phases, modules and lessons in the order that makes them easiest to learn. Open subjects have lessons today; planned ones are marked and have none yet.</p>

              <div className="mt-6 lg:hidden">
                <Controls query={query} onQuery={setQuery} filter={filter} onFilter={setFilter} />
              </div>

              {filter !== 'planned' && !query.trim() && featured.length > 0 && (
                <div className="rise rise-3 mt-7 grid gap-3">
                  {featured.map(({ subject, hue }) => (
                    <Featured key={subject.id} subject={subject} hue={hue} />
                  ))}
                </div>
              )}

              {visible.length === 0 && (
                <div className="mt-10 rounded-[18px] border border-dashed border-line-strong px-6 py-14 text-center">
                  <h2 className="text-[20px] font-semibold">No subject matches.</h2>
                  <p className="mt-2 text-ink-2">Try a shorter search, or switch the filter back to “All”.</p>
                </div>
              )}

              <div className="mt-9 grid gap-11">
                {visible.map((domain) => (
                  <DomainSection key={`${domain.id}|${view}`} domain={domain} count={countOf(domain)} scroller={scroller} />
                ))}
              </div>
            </div>
          </div>
        </div>
      </MotionConfig>
    </LazyMotion>
  );
}
