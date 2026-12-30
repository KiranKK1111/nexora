/**
 * Server-side access to the curriculum. Runs at build time only: pages are
 * pre-rendered from these functions and nothing here reaches the browser.
 *
 * The app renders whatever loads. Whether the curriculum is *valid* is decided
 * by `npm run curriculum:validate`, which gates the build and CI.
 */
import { existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import type { Catalog, CatalogSubject, Concept, Phase, Roadmap } from '@nexora/curriculum-schema';
import { loadCatalog, loadRoadmap } from '@nexora/curriculum-schema/node';

/**
 * Memoises for the lifetime of the build process. React's `cache` would only
 * memoise per rendered page, and re-parsing several hundred YAML files for each
 * of several hundred pages is what exhausts a build worker's memory.
 */
function once<T>(load: () => T): () => T {
  let value: { v: T } | undefined;
  return () => (value ??= { v: load() }).v;
}

function findCurriculaRoot(): string {
  let dir = process.cwd();
  for (let i = 0; i < 6; i += 1) {
    const candidate = join(dir, 'curricula');
    if (existsSync(join(candidate, 'catalog.yaml'))) return candidate;
    dir = dirname(dir);
  }
  throw new Error('Could not find curricula/catalog.yaml above ' + process.cwd());
}

export const getCatalog = once((): Catalog => {
  const { value, issues } = loadCatalog(findCurriculaRoot());
  if (!value) throw new Error('catalog.yaml is invalid:\n' + issues.map((i) => `  ${i.message}`).join('\n'));
  return value;
});

export interface SubjectRef {
  subject: CatalogSubject;
  domainTitle: string;
  groupTitle: string;
}

export const getSubjects = once((): SubjectRef[] =>
  getCatalog().domains.flatMap((d) => d.groups.flatMap((g) => g.subjects.map((subject) => ({ subject, domainTitle: d.title, groupTitle: g.title })))),
);

export const getActiveSubjects = once((): SubjectRef[] => getSubjects().filter((s) => s.subject.status === 'active' && s.subject.roadmap));

const roadmaps = new Map<string, Roadmap | null>();

export function getRoadmap(subjectId: string): Roadmap | null {
  if (roadmaps.has(subjectId)) return roadmaps.get(subjectId) ?? null;
  const ref = getActiveSubjects().find((s) => s.subject.id === subjectId);
  const roadmap = ref?.subject.roadmap ? loadRoadmap(findCurriculaRoot(), ref.subject.roadmap).value : null;
  roadmaps.set(subjectId, roadmap);
  return roadmap;
}

export function getPhase(roadmap: Roadmap, phaseId: string): Phase | undefined {
  return roadmap.phases.find((p) => p.id === phaseId);
}

export function getConcept(roadmap: Roadmap, phaseId: string, conceptId: string): Concept | undefined {
  return roadmap.concepts.find((c) => c.id === conceptId && c.phaseId === phaseId);
}

export interface RoadmapStats {
  concepts: number;
  written: number;
  interactive: number;
  minutes: number;
}

export function statsOf(concepts: Concept[]): RoadmapStats {
  return {
    concepts: concepts.length,
    written: concepts.filter((c) => c.status !== 'outline').length,
    interactive: concepts.filter((c) => c.status === 'interactive').length,
    minutes: concepts.reduce((sum, c) => sum + c.minutes, 0),
  };
}

export const phaseConcepts = (phase: Phase): Concept[] => phase.modules.flatMap((m) => m.concepts);

/** What the lesson needs from the learner before it counts as mastered. */
export function requirementsOf(c: Concept) {
  return {
    walkthrough: Boolean(c.walkthrough),
    exercise: Boolean(c.exercise),
    checkpoint: (c.checkpoint?.length ?? 0) > 0,
  };
}
