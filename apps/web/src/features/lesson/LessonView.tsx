/**
 * The lesson workspace. A server component: it decides which modes a lesson
 * has and hands each one its data. Nothing here scrolls the page — the rail,
 * the walkthrough and each mode panel manage their own scrolling.
 */
import Link from 'next/link';
import type { Concept, Phase, Roadmap } from '@nexora/curriculum-schema';
import { ChevronLeft, ChevronRight } from '@/features/shell/icons';
import { requirementsOf } from '@/lib/curriculum';
import { Inline } from '@/lib/RichText';
import { routes } from '@/lib/routes';
import { Checkpoint, LessonActions, LessonPlayground, LessonProvider, LessonWalkthrough } from './LessonClient';
import { LessonWorkspace, RailToggle, type RailModule } from './LessonRail';
import { NotesPanel, type LinkRef } from './NotesPanel';
import { CodeMode, Session, type ModeDef, type ModeId } from './Session';

const CLASSIFICATION: Record<Concept['classification'], string> = {
  core: 'Core',
  modern: 'Modern Java',
  advanced: 'Advanced',
  legacy: 'Legacy',
  specialized: 'Specialized',
};

export function buildRailModules(roadmap: Roadmap, phase: Phase): RailModule[] {
  return phase.modules.map((m) => ({
    id: m.id,
    title: m.title,
    concepts: m.concepts.map((c) => ({ id: c.id, title: c.title, href: routes.concept(roadmap.id, phase.id, c.id), written: c.status !== 'outline', req: requirementsOf(c) })),
  }));
}

export function LessonView({ roadmap, phase, concept }: { roadmap: Roadmap; phase: Phase; concept: Concept }) {
  const written = concept.status !== 'outline';
  const byId = new Map(roadmap.concepts.map((c) => [c.id, c]));
  const toLink = (id: string): LinkRef | null => {
    const c = byId.get(id);
    return c ? { title: c.title, href: routes.concept(roadmap.id, c.phaseId, c.id) } : null;
  };
  const hrefOf = (c: Concept) => routes.concept(roadmap.id, c.phaseId, c.id);
  const prev = roadmap.concepts[concept.order - 1];
  const next = roadmap.concepts[concept.order + 1];
  const phaseIndex = roadmap.phases.indexOf(phase);
  const prevPhase = roadmap.phases[phaseIndex - 1];
  const nextPhase = roadmap.phases[phaseIndex + 1];

  // A mode exists only if the lesson has something to put in it.
  const hasCode = (concept.examples?.length ?? 0) > 0 || Boolean(concept.exercise);
  const modes: ModeDef[] = written
    ? [
        ...(concept.walkthrough ? [{ id: 'watch' as const, label: 'Watch', hint: 'Step through what happens' }] : []),
        ...(concept.playground ? [{ id: 'play' as const, label: 'Play', hint: 'Drive it yourself' }] : []),
        ...(hasCode ? [{ id: 'code' as const, label: 'Code', hint: 'Edit and run real code' }] : []),
        ...(concept.checkpoint?.length ? [{ id: 'prove' as const, label: 'Prove', hint: 'Check you understood' }] : []),
        { id: 'notes' as const, label: 'Notes', hint: 'The theory, when you want it' },
      ]
    : [];

  const panels: Partial<Record<ModeId, React.ReactNode>> = {
    watch: concept.walkthrough ? <LessonWalkthrough data={concept.walkthrough} /> : undefined,
    play: concept.playground ? (
      <div className="grid gap-5">
        <p className="max-w-[70ch] text-[17px] leading-relaxed text-ink-2">
          <Inline text={concept.playground.intro} />
        </p>
        <LessonPlayground data={concept.playground} />
      </div>
    ) : undefined,
    code: hasCode ? <CodeMode examples={concept.examples ?? []} exercise={concept.exercise} /> : undefined,
    prove: concept.checkpoint?.length ? (
      <div className="mx-auto max-w-[860px]">
        <p className="mb-4 text-[16px] text-ink-2">Answer every question. Four out of five, or better, passes.</p>
        <Checkpoint questions={concept.checkpoint} />
      </div>
    ) : undefined,
    notes: <NotesPanel concept={concept} prerequisites={concept.prerequisites.map(toLink).filter((x) => x !== null)} related={(concept.related ?? []).map(toLink).filter((x) => x !== null)} />,
  };

  return (
    <LessonProvider identity={{ subject: roadmap.id, phase: phase.id, concept: concept.id, title: concept.title, language: roadmap.runtime, entryFile: roadmap.entryFile, req: requirementsOf(concept) }}>
      <LessonWorkspace
        rail={{
          subject: roadmap.id,
          roadmapTitle: roadmap.title,
          roadmapHref: routes.roadmap(roadmap.id),
          phase: { number: phase.number, total: roadmap.phases.length, title: phase.title },
          prevPhaseHref: prevPhase && routes.phase(roadmap.id, prevPhase.id),
          nextPhaseHref: nextPhase && routes.phase(roadmap.id, nextPhase.id),
          modules: buildRailModules(roadmap, phase),
          currentConcept: concept.id,
        }}
      >
        <div className="flex h-full min-h-0 flex-col">
          <header className="flex flex-none items-center gap-2 border-b border-line px-3 py-2.5 sm:px-5">
            <RailToggle />
            <div className="min-w-0 flex-1">
              <h1 className="truncate text-[clamp(18px,1.9vw,24px)] font-bold leading-tight" title={concept.title}>
                {concept.title}
              </h1>
              <p className="truncate text-[13.5px] text-muted" title={concept.summary}>
                <span className="capitalize">{concept.difficulty}</span> · {concept.minutes} min · {CLASSIFICATION[concept.classification]}
                <span className="hidden md:inline"> — {concept.summary}</span>
              </p>
            </div>
            <div className="flex flex-none items-center gap-0.5">
              <span className="hidden sm:block">
                <LessonActions />
              </span>
              {prev ? (
                <Link href={hrefOf(prev)} className="btn btn-sm btn-quiet btn-icon" aria-label={`Previous lesson: ${prev.title}`} title={prev.title}>
                  <ChevronLeft size={20} />
                </Link>
              ) : null}
              {next ? (
                <Link href={hrefOf(next)} className="btn btn-sm btn-quiet btn-icon" aria-label={`Next lesson: ${next.title}`} title={next.title}>
                  <ChevronRight size={20} />
                </Link>
              ) : null}
            </div>
          </header>

          <div className="min-h-0 flex-1">
            {written ? (
              <Session modes={modes} panels={panels} nextLesson={next && { href: hrefOf(next), title: next.title }} />
            ) : (
              <div className="pane-scroll">
                <div className="mx-auto max-w-[720px] p-6 sm:p-10">
                  <h2 className="text-[clamp(24px,3vw,34px)] font-bold">This lesson is not written yet.</h2>
                  <p className="mt-3 text-[17px] leading-relaxed text-ink-2">{concept.summary}</p>
                  <p className="mt-6 text-[15px] font-semibold text-muted">When it is written, you will be able to</p>
                  <ul className="rich mt-2">
                    {concept.objectives.map((o, i) => (
                      <li key={i}>
                        <Inline text={o} />
                      </li>
                    ))}
                  </ul>
                  {next && (
                    <Link href={hrefOf(next)} className="btn btn-primary mt-8">
                      Go to the next lesson
                    </Link>
                  )}
                </div>
              </div>
            )}
          </div>
        </div>
      </LessonWorkspace>
    </LessonProvider>
  );
}
