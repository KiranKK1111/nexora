import Link from 'next/link';
import type { Scene } from '@nexora/visualization-engine/schema';
import { ScrollPage } from '@/features/shell/Header';
import { getExplorerDomains } from '@/features/catalog/data';
import { monogram } from '@/features/catalog/hues';
import { DemoPlayground, DemoRunner, LoopStage, QuickCheck, type LoopFrame } from '@/features/landing/LandingDemos';
import { HeroDemo } from '@/features/landing/HeroDemo';
import { HeroWindow, type HeroFrame } from '@/features/landing/HeroWindow';
import { ModeSwitcher, type ModeDemo } from '@/features/landing/ModeSwitcher';
import { ScrollProgress, Tilt } from '@/features/landing/Motion';
import { ResumeLink } from '@/features/progress/ProgressWidgets';
import { ArrowRight, CodeIcon, EyeIcon, SlidersIcon, TargetIcon, TerminalIcon } from '@/features/shell/icons';
import { getActiveSubjects, getRoadmap, statsOf } from '@/lib/curriculum';
import { routes } from '@/lib/routes';

/** How any subject is organised, as five frames of one diagram. Nothing here belongs to a particular subject. */
const STRUCTURE = [
  { id: 'subject', label: 'Subject', sub: 'a whole field', tone: 'blue', caption: 'A subject is one whole field, from first principles to how it is used in production.' },
  { id: 'phase', label: 'Phase', sub: 'a stage of it', tone: 'violet', caption: 'It is split into phases, in the order that makes each one easier than it would be alone.' },
  { id: 'module', label: 'Module', sub: 'one topic', tone: 'cyan', caption: 'A phase is a handful of modules, each about one topic.' },
  { id: 'lesson', label: 'Lesson', sub: 'one concept', tone: 'amber', caption: 'A module is a few lessons. Each lesson teaches exactly one concept, four ways.' },
  { id: 'mastered', label: 'Mastered', sub: 'you can do it', tone: 'green', caption: 'A concept counts as mastered once you have stepped through it, solved its exercise and passed its checkpoint.' },
] as const;

const structureFrames: LoopFrame[] = STRUCTURE.map((current, at) => ({
  caption: current.caption,
  scene: {
    kind: 'flow',
    nodes: STRUCTURE.map((n, i) => ({ id: n.id, label: n.label, sub: n.sub, col: i, row: 0, tone: n.tone, state: i < at ? 'done' : i === at ? 'active' : 'idle' })),
    edges: STRUCTURE.slice(1).map((n, i) => ({ from: (STRUCTURE[i] as (typeof STRUCTURE)[number]).id, to: n.id, state: i + 1 < at ? 'done' : i + 1 === at ? 'flow' : 'idle' })),
  } satisfies Scene,
}));

/**
 * The landing page is the product, not a description of it, and it is about
 * the platform, not about any one subject: the opening is a lesson playing,
 * and under it are the four lesson modes, working. The lesson shown is simply
 * the first one in the curriculum that has every mode, so the page follows
 * the content instead of naming it.
 */
export default function LandingPage() {
  const roadmaps = getActiveSubjects().flatMap(({ subject }) => {
    const roadmap = getRoadmap(subject.id);
    return roadmap ? [roadmap] : [];
  });
  const lessons = roadmaps.flatMap((roadmap) => roadmap.concepts.map((concept) => ({ concept, roadmap })));
  const animated = roadmaps.reduce((n, r) => n + statsOf(r.concepts).interactive, 0);

  const runnable = (c: (typeof lessons)[number]['concept']) => c.examples?.find((e) => e.runnable);
  const pick =
    lessons.find(({ concept: c }) => c.walkthrough && c.playground && c.checkpoint?.length && runnable(c)) ??
    lessons.find(({ concept: c }) => c.walkthrough && c.playground) ??
    lessons.find(({ concept: c }) => c.walkthrough);
  const demo = pick?.concept;
  const language = pick?.roadmap.runtime ?? '';
  const demoHref = pick ? routes.concept(pick.roadmap.id, demo!.phaseId, demo!.id) : routes.explore();

  const codeLines = demo?.walkthrough?.code?.split('\n') ?? [];
  const heroFrames: HeroFrame[] = (demo?.walkthrough?.steps ?? []).slice(0, 7).flatMap((s) => {
    if (!s.scene) return [];
    const lineNo = s.lines?.[0];
    return [{ scene: s.scene, title: s.title, metrics: s.metrics, lineNo, line: lineNo ? codeLines[lineNo - 1]?.trim() : undefined }];
  });
  const check = demo?.checkpoint?.find((q) => q.type === 'predict') ?? demo?.checkpoint?.[0];
  const program = demo ? runnable(demo) : undefined;

  const modes: ModeDemo[] = [];
  if (demo?.walkthrough) modes.push({ id: 'watch', label: 'Watch', blurb: 'Step through the picture. One change per step.', hue: 'blue', icon: <EyeIcon size={20} />, content: <HeroDemo data={demo.walkthrough} language={language} title={demo.title} /> });
  if (demo?.playground) modes.push({ id: 'play', label: 'Play', blurb: 'Drive the same model yourself and try to break it.', hue: 'violet', icon: <SlidersIcon size={20} />, content: <DemoPlayground simulator={demo.playground.simulator} config={demo.playground.config} /> });
  if (program && pick) modes.push({ id: 'code', label: 'Code', blurb: 'Edit a real program and run it in the sandbox.', hue: 'green', icon: <CodeIcon size={20} />, content: <DemoRunner code={program.code} language={language} fileName={pick.roadmap.entryFile} /> });
  if (check) modes.push({ id: 'prove', label: 'Prove', blurb: 'Predict the output before you are told.', hue: 'amber', icon: <TargetIcon size={20} />, content: <QuickCheck question={check} language={language} /> });

  const domains = getExplorerDomains();
  const subjectCount = domains.reduce((n, d) => n + d.groups.reduce((k, g) => k + g.subjects.length, 0), 0);

  return (
    <ScrollPage>
      <ScrollProgress />

      {/* ── opening: a lesson, playing ── */}
      <section className="hero">
        <div className="container-nx grid items-center gap-x-14 gap-y-12 pb-[clamp(40px,5vw,76px)] pt-[clamp(36px,5.4vw,84px)] lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
          <div>
            <h1 className="hero-title">
              <span className="line-mask">
                <span>See it run.</span>
              </span>
              <span className="line-mask">
                <span>Then run it.</span>
              </span>
            </h1>
            <p className="rise rise-3 mt-[clamp(20px,2.4vw,32px)] max-w-[42ch] text-[clamp(18px,1.5vw,22px)] leading-snug text-ink-2">
              Nexora teaches engineering by showing what the machine does, one step at a time, then handing you the code to run yourself.
            </p>
            <div className="hero-cta rise rise-4 mt-8 flex flex-wrap gap-3">
              <ResumeLink fallbackHref={routes.explore()} fallbackLabel="Start learning" />
              <Link href={routes.lab()} className="btn">
                <TerminalIcon size={18} /> Open the coding lab
              </Link>
            </div>
            <ul className="rise rise-4 mt-9 flex flex-wrap gap-x-8 gap-y-3">
              <li className="hero-fact" data-hue="blue">
                <b>{subjectCount}</b> subjects
              </li>
              <li className="hero-fact" data-hue="violet">
                <b>{domains.length}</b> domains
              </li>
              <li className="hero-fact" data-hue="green">
                <b>{animated}</b> animated lessons so far
              </li>
            </ul>
          </div>
          {heroFrames.length > 1 && demo && (
            <div className="relative min-w-0">
              <Tilt className="pop-in min-w-0" >
                <HeroWindow title={demo.title} frames={heroFrames} />
              </Tilt>
            </div>
          )}
        </div>
      </section>

      {/* ── the four modes, working ── */}
      {modes.length > 1 && (
        <section className="band" aria-labelledby="modes-title">
          <div className="container-nx">
            <div className="reveal flex flex-wrap items-end justify-between gap-x-10 gap-y-5">
              <div>
                <h2 id="modes-title" className="lead-title !max-w-[20ch]">
                  One concept. Four ways in.
                </h2>
                <p className="lead-text">Every lesson, in every subject, has the same four modes. This is a real lesson running here, not a recording. Pick a mode and use it.</p>
              </div>
              <Link href={demoHref} className="btn">
                Open this lesson <ArrowRight size={17} />
              </Link>
            </div>
            <div className="reveal mt-9">
              <ModeSwitcher modes={modes} />
            </div>
          </div>
        </section>
      )}

      {/* ── every domain ── */}
      <section className="band band-alt" aria-labelledby="domains-title">
        <div className="container-nx">
          <div className="reveal flex flex-wrap items-end justify-between gap-x-10 gap-y-5">
            <div>
              <h2 id="domains-title" className="lead-title !max-w-[22ch]">
                {subjectCount} subjects across {domains.length} domains.
              </h2>
              <p className="lead-text">Every domain is taught the same way. The whole map is here so you can see where each subject sits and which ones have lessons today.</p>
            </div>
            <Link href={routes.explore()} className="btn btn-primary">
              Explore the subjects <ArrowRight size={17} />
            </Link>
          </div>
          <ul className="reveal reveal-group mt-9 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {domains.map((d, i) => {
              const subjects = d.groups.flatMap((g) => g.subjects);
              const open = subjects.filter((s) => s.active);
              return (
                <li key={d.id} style={{ ['--i' as string]: i }}>
                  <Link href={routes.explore()} className="domain-card h-full" data-hue={d.hue}>
                    <span className="domain-card-count" aria-hidden="true">
                      {subjects.length}
                    </span>
                    <span className="tile">{monogram(d.title)}</span>
                    <span className="mt-auto">
                      <span className="block font-display text-[19px] font-bold leading-tight tracking-[-0.02em]">{d.title}</span>
                      <span className="mt-2 block text-[13.5px] leading-snug text-muted">
                        {subjects
                          .slice(0, 4)
                          .map((s) => s.title)
                          .join(', ')}
                        {subjects.length > 4 ? ` and ${subjects.length - 4} more` : ''}
                      </span>
                    </span>
                    <span className="flex items-center gap-2">
                      {open.length > 0 ? (
                        <span className="tag" data-hue="green">
                          <span className="live-dot" /> {open.length} open now
                        </span>
                      ) : (
                        <span className="tag tag-quiet">Planned</span>
                      )}
                    </span>
                  </Link>
                </li>
              );
            })}
          </ul>
        </div>
      </section>

      {/* ── how any subject is organised ── */}
      <section className="band" aria-labelledby="structure-title">
        <div className="container-nx grid items-center gap-x-14 gap-y-9 lg:grid-cols-[minmax(0,0.8fr)_minmax(0,1.2fr)]">
          <div className="reveal">
            <h2 id="structure-title" className="lead-title">
              Every subject is a roadmap.
            </h2>
            <p className="lead-text">You never have to work out what to learn next. Each subject is laid out from its first idea to how it is used at work, and you always know where you are in it.</p>
            <ul className="mt-7 grid gap-3">
              {(
                [
                  ['blue', 'In order', 'Phases build on each other, so nothing assumes what you have not met yet.'],
                  ['amber', 'One concept at a time', 'A lesson is short and teaches exactly one thing.'],
                  ['green', 'Proved, not skimmed', 'Opening a page counts for nothing. Doing the exercise does.'],
                ] as const
              ).map(([hue, title, text]) => (
                <li key={title} className="flex gap-3.5" data-hue={hue}>
                  <span className="domain-dot mt-[9px]" />
                  <span>
                    <span className="block text-[17px] font-semibold">{title}</span>
                    <span className="block text-[15.5px] text-ink-2">{text}</span>
                  </span>
                </li>
              ))}
            </ul>
          </div>
          <div className="reveal frame min-w-0 p-3">
            <LoopStage frames={structureFrames} intervalMs={3000} />
          </div>
        </div>
      </section>

      {/* ── close ── */}
      <section className="container-nx band">
        <div className="finale reveal">
          <h2 className="hero-title mx-auto !text-[clamp(38px,6.4vw,92px)]">Learn it by running it.</h2>
          <p className="mx-auto mt-5 max-w-[46ch] text-[clamp(16px,1.3vw,19px)] text-ink-2">No account and nothing to install. Your progress stays in this browser.</p>
          <div className="hero-cta mt-8 flex flex-wrap justify-center gap-3">
            <ResumeLink fallbackHref={routes.explore()} fallbackLabel="Start learning" />
            <Link href={routes.explore()} className="btn">
              Browse {subjectCount} subjects
            </Link>
          </div>
        </div>
      </section>
    </ScrollPage>
  );
}
