import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { LessonView } from '@/features/lesson/LessonView';
import { getActiveSubjects, getConcept, getPhase, getRoadmap } from '@/lib/curriculum';

type Params = { subject: string; phase: string; concept: string };

export const dynamicParams = false;

export function generateStaticParams(): Params[] {
  return getActiveSubjects().flatMap(({ subject }) => {
    const roadmap = getRoadmap(subject.id);
    return (roadmap?.concepts ?? []).map((c) => ({ subject: subject.id, phase: c.phaseId, concept: c.id }));
  });
}

export async function generateMetadata({ params }: { params: Promise<Params> }): Promise<Metadata> {
  const { subject, phase, concept } = await params;
  const roadmap = getRoadmap(subject);
  const found = roadmap && getConcept(roadmap, phase, concept);
  if (!roadmap || !found) return {};
  return { title: `${found.title} — ${roadmap.title}`, description: found.summary };
}

export default async function ConceptPage({ params }: { params: Promise<Params> }) {
  const { subject, phase: phaseId, concept: conceptId } = await params;
  const roadmap = getRoadmap(subject);
  const phase = roadmap && getPhase(roadmap, phaseId);
  const concept = roadmap && getConcept(roadmap, phaseId, conceptId);
  if (!roadmap || !phase || !concept) notFound();
  return <LessonView roadmap={roadmap} phase={phase} concept={concept} />;
}
