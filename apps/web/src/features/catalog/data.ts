import type { ExplorerDomain } from './CatalogExplorer';
import { hueAt } from './hues';
import { getCatalog, getRoadmap, statsOf } from '@/lib/curriculum';
import { routes } from '@/lib/routes';

/** The catalog shaped for the explorer, with the real scope of every active roadmap. */
export function getExplorerDomains(): ExplorerDomain[] {
  // A domain takes the next colour in order unless the catalog gives it one; those that are given
  // one do not use up a place, so inserting such a domain does not recolour the ones after it.
  let next = 0;
  return getCatalog().domains.map((domain) => ({
    id: domain.id,
    title: domain.title,
    summary: domain.summary,
    hue: domain.hue ?? hueAt(next++),
    groups: domain.groups.map((group) => ({
      id: group.id,
      title: group.title,
      subjects: group.subjects.map((subject) => {
        const roadmap = subject.status === 'active' ? getRoadmap(subject.id) : null;
        const stats = roadmap ? statsOf(roadmap.concepts) : null;
        return {
          id: subject.id,
          title: subject.title,
          tagline: subject.tagline,
          active: Boolean(roadmap),
          featured: Boolean(roadmap && subject.featured),
          href: roadmap ? routes.roadmap(subject.id) : undefined,
          level: roadmap?.level,
          scope: roadmap && stats ? { phases: roadmap.phases.length, concepts: stats.concepts, lessons: stats.written, animated: stats.interactive } : undefined,
          // How much of each phase is written, in order: the featured card draws it as a track.
          track: roadmap?.phases.map((phase) => {
            const concepts = roadmap.concepts.filter((c) => c.phaseId === phase.id);
            return concepts.length ? concepts.filter((c) => c.status !== 'outline').length / concepts.length : 0;
          }),
        };
      }),
    })),
  }));
}
