import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { EraseProgress, Legend, PhaseCount, PhaseMap, ProgressLists, ProgressRing, ResumeLink } from '@/features/progress/ProgressWidgets';
import { ScrollPage } from '@/features/shell/Header';
import { getActiveSubjects, getRoadmap, phaseConcepts, requirementsOf, statsOf } from '@/lib/curriculum';
import { formatMinutes, routes } from '@/lib/routes';

type Params = { subject: string };
export const dynamicParams = false;
export const generateStaticParams = (): Params[] => getActiveSubjects().map((s) => ({ subject: s.subject.id }));

export async function generateMetadata({ params }: { params: Promise<Params> }): Promise<Metadata> {
  const roadmap = getRoadmap((await params).subject);
  return roadmap ? { title: `${roadmap.title} roadmap`, description: roadmap.summary } : {};
}

/**
 * The roadmap: the subject and how far through it you are, then the phases as one
 * track down the page, each with a square for every one of its lessons.
 */
export default async function RoadmapPage({ params }: { params: Promise<Params> }) {
  const roadmap = getRoadmap((await params).subject);
  if (!roadmap) notFound();
  const stats = statsOf(roadmap.concepts);
  const first = roadmap.concepts[0];
  const firstHref = first ? routes.concept(roadmap.id, first.phaseId, first.id) : routes.explore();
  // What the progress pieces need to know about the roadmap: which concepts there are, and what each asks for.
  const phases = roadmap.phases.map((p) => ({ id: p.id, number: p.number, title: p.title, concepts: phaseConcepts(p).map((c) => ({ id: c.id, title: c.title, req: requirementsOf(c) })) }));
  const everything = phases.flatMap((p) => p.concepts);
  const facts = [
    [String(roadmap.phases.length), 'phases'],
    [String(stats.written), `of ${stats.concepts} lessons written`],
    [String(stats.interactive), 'animated walkthroughs'],
    [formatMinutes(stats.minutes), 'of study, mapped'],
  ];

  return (
    <ScrollPage>
      <div className="container-nx py-[clamp(28px,4vw,56px)]">
        <header className="grid items-center gap-x-10 gap-y-7 lg:grid-cols-[minmax(0,1fr)_auto]">
          <div className="min-w-0">
            <h1 className="rise text-[clamp(40px,6vw,84px)] font-bold leading-[0.98] tracking-[-0.04em]">{roadmap.title}</h1>
            <p className="rise rise-2 mt-4 max-w-[70ch] text-[clamp(16px,1.3vw,19px)] leading-relaxed text-ink-2">{roadmap.summary}</p>
            <div className="rise rise-3 mt-6 flex flex-wrap gap-3">
              <ResumeLink subject={roadmap.id} fallbackHref={firstHref} fallbackLabel="Start with the first lesson" />
              <Link href={routes.lab()} className="btn">
                Open the lab
              </Link>
            </div>
          </div>
          <div className="rise rise-2">
            <ProgressRing subject={roadmap.id} concepts={everything} />
          </div>
        </header>

        {/* One strip of facts across the full width. */}
        <dl className="rise rise-3 mt-[clamp(24px,3vw,40px)] grid grid-cols-2 overflow-hidden rounded-[18px] border border-line sm:grid-cols-4">
          {facts.map(([value, label]) => (
            <div key={label} className="border-line p-4 sm:p-5 [&:nth-child(-n+2)]:border-b sm:[&:nth-child(-n+2)]:border-b-0 [&:nth-child(odd)]:border-r sm:[&:not(:last-child)]:border-r">
              <dd className="text-[clamp(24px,2.4vw,34px)] font-bold leading-none tracking-tight tabular-nums">{value}</dd>
              <dt className="mt-1.5 text-[13.5px] text-muted">{label}</dt>
            </div>
          ))}
        </dl>

        <div className="mt-[clamp(24px,3vw,40px)] grid gap-10 lg:grid-cols-[minmax(0,1fr)_340px]">
          <section aria-labelledby="phases-title" className="min-w-0">
            <h2 id="phases-title" className="sr-only">
              Phases
            </h2>
            <ol className="overflow-hidden rounded-t-[20px] border border-line" data-hue="blue">
              {roadmap.phases.map((phase, index) => {
                const concepts = phaseConcepts(phase);
                const s = statsOf(concepts);
                const mapped = (phases[index] as (typeof phases)[number]).concepts;
                return (
                  <li key={phase.id} className="border-b border-line last:border-0">
                    <Link href={routes.phase(roadmap.id, phase.id)} className="group grid grid-cols-[auto_minmax(0,1fr)_auto] items-start gap-x-4 p-4 transition-colors hover:bg-surface sm:gap-x-5 sm:p-5">
                      <span className="phase-n">{phase.number}</span>
                      <span className="min-w-0">
                        <span className="block text-[18px] font-semibold leading-snug">{phase.title}</span>
                        <span className="mt-0.5 line-clamp-2 block text-[14.5px] text-ink-2">{phase.summary}</span>
                        <span className="mt-1.5 block text-[13px] text-muted">
                          {s.written === s.concepts ? `${s.concepts} lessons` : s.written === 0 ? `${s.concepts} concepts mapped, lessons not written yet` : `${s.written} of ${s.concepts} lessons written`} · {formatMinutes(s.minutes)}
                        </span>
                        {/* One square per lesson of the phase, in the colour of how far you have taken it. */}
                        <PhaseMap subject={roadmap.id} concepts={mapped} />
                      </span>
                      <PhaseCount subject={roadmap.id} concepts={mapped} label={phase.title} />
                    </Link>
                  </li>
                );
              })}
            </ol>
            <div className="rounded-b-[20px] border border-t-0 border-line p-4">
              <Legend />
            </div>
            <div className="mt-6">
              <EraseProgress />
            </div>
          </section>

          <aside className="grid content-start gap-8 lg:sticky lg:top-6 lg:h-fit">
            <ProgressLists subject={roadmap.id} phases={phases} />
            <div>
              <h2 className="text-[15px] font-semibold text-muted">By the end you can</h2>
              <ul className="rich mt-3 !text-[15.5px]">
                {roadmap.outcomes.map((o) => (
                  <li key={o}>{o}</li>
                ))}
              </ul>
            </div>
            <div>
              <h2 className="text-[15px] font-semibold text-muted">Before you start</h2>
              <ul className="rich mt-3 !text-[15.5px]">
                {roadmap.prerequisites.map((p) => (
                  <li key={p}>{p}</li>
                ))}
              </ul>
            </div>
          </aside>
        </div>
      </div>
    </ScrollPage>
  );
}
