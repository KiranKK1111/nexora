import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { ConceptStatus, ProgressRing } from '@/features/progress/ProgressWidgets';
import { ScrollPage } from '@/features/shell/Header';
import { ChevronLeft, ChevronRight } from '@/features/shell/icons';
import { getActiveSubjects, getPhase, getRoadmap, phaseConcepts, requirementsOf, statsOf } from '@/lib/curriculum';
import { formatMinutes, routes } from '@/lib/routes';

type Params = { subject: string; phase: string };
export const dynamicParams = false;

export function generateStaticParams(): Params[] {
  return getActiveSubjects().flatMap(({ subject }) => (getRoadmap(subject.id)?.phases ?? []).map((p) => ({ subject: subject.id, phase: p.id })));
}

export async function generateMetadata({ params }: { params: Promise<Params> }): Promise<Metadata> {
  const { subject, phase: phaseId } = await params;
  const roadmap = getRoadmap(subject);
  const phase = roadmap && getPhase(roadmap, phaseId);
  return roadmap && phase ? { title: `${phase.title} — ${roadmap.title}`, description: phase.summary } : {};
}

const KIND = { outline: 'Not written yet', guide: 'Lesson', interactive: 'Animated' } as const;

/** A phase: its modules as one aligned list of lessons, with the phase's outcomes beside it. */
export default async function PhasePage({ params }: { params: Promise<Params> }) {
  const { subject, phase: phaseId } = await params;
  const roadmap = getRoadmap(subject);
  const phase = roadmap && getPhase(roadmap, phaseId);
  if (!roadmap || !phase) notFound();

  const concepts = phaseConcepts(phase);
  const stats = statsOf(concepts);
  const index = roadmap.phases.indexOf(phase);
  const prev = roadmap.phases[index - 1];
  const next = roadmap.phases[index + 1];
  const start = concepts.find((c) => c.status !== 'outline') ?? concepts[0];

  return (
    <ScrollPage>
      <div className="container-nx py-[clamp(28px,4vw,56px)]">
        <nav aria-label="Breadcrumb" className="flex items-center gap-1 text-[14px] text-muted">
          <Link href={routes.roadmap(roadmap.id)} className="hover:text-ink">
            {roadmap.title} roadmap
          </Link>
          <span className="ml-auto flex items-center gap-0.5">
            {prev && (
              <Link href={routes.phase(roadmap.id, prev.id)} className="btn btn-sm btn-quiet btn-icon" aria-label={`Previous phase: ${prev.title}`} title={prev.title}>
                <ChevronLeft size={20} />
              </Link>
            )}
            <span className="font-mono text-[13px] tabular-nums">
              {phase.number} / {roadmap.phases.length}
            </span>
            {next && (
              <Link href={routes.phase(roadmap.id, next.id)} className="btn btn-sm btn-quiet btn-icon" aria-label={`Next phase: ${next.title}`} title={next.title}>
                <ChevronRight size={20} />
              </Link>
            )}
          </span>
        </nav>

        <header className="mt-3">
          <h1 className="rise text-[clamp(32px,4.6vw,60px)] font-bold leading-[1.02] tracking-[-0.035em]">{phase.title}</h1>
          <p className="rise rise-2 mt-3 max-w-[66ch] text-[clamp(16px,1.3vw,19px)] leading-relaxed text-ink-2">{phase.summary}</p>
        </header>

        <div className="mt-[clamp(28px,3.4vw,48px)] grid gap-10 lg:grid-cols-[minmax(0,1fr)_340px]">
          <div className="grid min-w-0 gap-8">
            {phase.modules.map((mod) => (
              <section key={mod.id} aria-labelledby={`module-${mod.id}`}>
                <div className="mb-3 flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1">
                  <h2 id={`module-${mod.id}`} className="text-[20px] font-semibold">
                    {mod.title}
                  </h2>
                  <p className="text-[14.5px] text-muted">{mod.summary}</p>
                </div>
                <ol className="overflow-hidden rounded-[18px] border border-line">
                  {mod.concepts.map((c) => (
                    <li key={c.id} className="border-b border-line last:border-0">
                      <Link href={routes.concept(roadmap.id, phase.id, c.id)} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-5 gap-y-1 px-4 py-3 transition-colors hover:bg-surface sm:grid-cols-[minmax(0,1fr)_auto_110px_64px]">
                        <span className="min-w-0">
                          <span className={`block truncate text-[16px] font-semibold ${c.status === 'outline' ? 'text-muted' : ''}`}>{c.title}</span>
                          <span className="block truncate text-[14px] text-muted">{c.summary}</span>
                        </span>
                        <span className="justify-self-end">
                          <ConceptStatus subject={roadmap.id} concept={{ id: c.id, title: c.title, req: requirementsOf(c) }} />
                        </span>
                        <span className={`hidden text-[13.5px] sm:block ${c.status === 'interactive' ? 'text-accent-2' : 'text-muted'}`}>{KIND[c.status]}</span>
                        <span className="hidden text-right font-mono text-[13px] tabular-nums text-muted sm:block">{c.minutes} min</span>
                      </Link>
                    </li>
                  ))}
                </ol>
              </section>
            ))}
          </div>

          <aside className="grid content-start gap-7 lg:sticky lg:top-6 lg:h-fit">
            {start && (
              <Link href={routes.concept(roadmap.id, phase.id, start.id)} className="btn btn-primary w-full">
                <span className="truncate">{start.status === 'outline' ? 'Browse the first concept' : `Start: ${start.title}`}</span>
              </Link>
            )}
            <div>
              <ProgressRing subject={roadmap.id} concepts={concepts.map((c) => ({ id: c.id, title: c.title, req: requirementsOf(c) }))} of="lessons" compact />
              <p className="mt-3 text-[14px] text-muted">
                {stats.written} of {stats.concepts} lessons written · {stats.interactive} animated · {formatMinutes(stats.minutes)}
              </p>
            </div>
            <div>
              <h2 className="text-[15px] font-semibold text-muted">After this phase you can</h2>
              <ul className="rich mt-3 !text-[15.5px]">
                {phase.outcomes.map((o) => (
                  <li key={o}>{o}</li>
                ))}
              </ul>
            </div>
          </aside>
        </div>
      </div>
    </ScrollPage>
  );
}
