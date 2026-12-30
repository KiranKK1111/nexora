/**
 * The search index, emitted as a static JSON file at build time.
 * Short keys keep it small: it is fetched only when someone opens search.
 */
import type { SearchEntry } from '@/features/shell/SearchPalette';
import { getActiveSubjects, getRoadmap } from '@/lib/curriculum';
import { routes } from '@/lib/routes';

export const dynamic = 'force-static';

export function GET() {
  const entries: SearchEntry[] = [];
  for (const { subject } of getActiveSubjects()) {
    const roadmap = getRoadmap(subject.id);
    if (!roadmap) continue;
    entries.push({ t: `${roadmap.title} roadmap`, s: roadmap.tagline, u: routes.roadmap(roadmap.id), p: 'Roadmap', k: 'subject' });
    for (const phase of roadmap.phases) {
      const label = `${roadmap.title} › Phase ${String(phase.number).padStart(2, '0')} ${phase.title}`;
      entries.push({ t: phase.title, s: phase.summary, u: routes.phase(roadmap.id, phase.id), p: `${roadmap.title} › Phase ${String(phase.number).padStart(2, '0')}`, k: 'phase' });
      for (const mod of phase.modules) {
        for (const c of mod.concepts) entries.push({ t: c.title, s: c.summary, u: routes.concept(roadmap.id, phase.id, c.id), p: label, k: c.status });
      }
    }
  }
  return Response.json(entries);
}
