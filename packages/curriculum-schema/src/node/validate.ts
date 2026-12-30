/**
 * Semantic validation: everything a schema cannot express.
 * Duplicates, broken references, prerequisite order, lesson completeness
 * and reference-topic coverage.
 */
import { checkScene } from '@nexora/visualization-engine/schema';
import { GUIDE_REQUIRED_FIELDS, type Concept, type Roadmap } from '../schema';
import type { Issue } from './load';

export interface CoverageRow {
  chapterId: string;
  chapterTitle: string;
  topicId: string;
  topic: string;
  concepts: string[];
}

export interface Coverage {
  source: string;
  rows: CoverageRow[];
  covered: number;
  total: number;
}

export function conceptFile(roadmap: Roadmap, c: Pick<Concept, 'phaseId' | 'id'>): string {
  return `${roadmap.path}/phases/${c.phaseId}/concepts/${c.id}.yaml`;
}

function lineCount(code: string | undefined): number {
  return code ? code.replace(/\n+$/, '').split('\n').length : 0;
}

function validateLesson(roadmap: Roadmap, c: Concept, issues: Issue[]): void {
  const file = conceptFile(roadmap, c);
  const error = (message: string) => issues.push({ severity: 'error', file, message });
  const warn = (message: string) => issues.push({ severity: 'warning', file, message });

  if (c.status === 'outline') {
    if (c.explain || c.walkthrough || c.examples?.length) {
      warn('status is "outline" but lesson content is present — set status to "guide" or "interactive"');
    }
    return;
  }

  for (const field of GUIDE_REQUIRED_FIELDS) {
    const value = c[field];
    if (value === undefined || (Array.isArray(value) && value.length === 0)) {
      error(`status "${c.status}" requires "${field}"`);
    }
  }
  if (c.status === 'interactive' && !c.walkthrough && !c.playground) {
    error('status "interactive" requires a walkthrough or a playground');
  }

  if (c.walkthrough) {
    const lines = lineCount(c.walkthrough.code);
    let hasScene = false;
    c.walkthrough.steps.forEach((step, i) => {
      if (step.scene) {
        hasScene = true;
        for (const problem of checkScene(step.scene)) error(`walkthrough step ${i + 1}: ${problem}`);
      }
      for (const n of step.lines ?? []) {
        if (n > lines) error(`walkthrough step ${i + 1} highlights line ${n} but the code has ${lines} lines`);
      }
    });
    if (!hasScene) error('walkthrough has no scene in any step');
    if (!c.walkthrough.steps[0]?.scene) error('the first walkthrough step must set a scene');
  }

  c.examples?.forEach((ex, i) => {
    const lines = lineCount(ex.code);
    for (const note of ex.notes ?? []) {
      const [from, to] = note.lines.split('-').map(Number) as [number, number | undefined];
      const last = to ?? from;
      if (last < from) error(`example ${i + 1}: note range "${note.lines}" is reversed`);
      if (last > lines) error(`example ${i + 1}: note refers to line ${last} but the code has ${lines} lines`);
    }
    if (ex.runnable && roadmap.runtime === 'java' && !/\bclass\s+Main\b/.test(ex.code)) {
      error(`example ${i + 1}: runnable Java examples must declare "class Main" (the lab saves them as ${roadmap.entryFile})`);
    }
  });

  if (c.exercise && roadmap.runtime === 'java' && !/\bclass\s+Main\b/.test(c.exercise.starter)) {
    error(`exercise starter must declare "class Main" (the lab saves it as ${roadmap.entryFile})`);
  }

  c.checkpoint?.forEach((q, i) => {
    if (q.answer >= q.options.length) error(`checkpoint question ${i + 1}: answer index ${q.answer} is out of range`);
    if (new Set(q.options).size !== q.options.length) error(`checkpoint question ${i + 1}: options repeat`);
    if (q.type === 'predict' && !q.code) error(`checkpoint question ${i + 1}: a "predict" question needs code`);
  });

  if (c.comparison) {
    const width = c.comparison.columns.length;
    c.comparison.rows.forEach((row, i) => {
      if (row.length !== width) error(`comparison row ${i + 1} has ${row.length} cells but there are ${width} columns`);
    });
  }
}

/** Runs every semantic check on a loaded roadmap. */
export function validateRoadmap(roadmap: Roadmap): { issues: Issue[]; coverage: Coverage[] } {
  const issues: Issue[] = [];
  const byId = new Map<string, Concept>();

  roadmap.phases.forEach((phase, index) => {
    const file = `${roadmap.path}/phases/${phase.id}/phase.yaml`;
    // The directory prefix is the source of truth for order, so a phase that is
    // still missing from disk does not shift the numbering of the ones after it.
    if (phase.number !== Number(phase.id.slice(0, 2))) {
      issues.push({ severity: 'error', file, message: `number is ${phase.number} but the directory name says ${Number(phase.id.slice(0, 2))}` });
    }
    const previous = roadmap.phases[index - 1];
    if (previous && previous.number >= phase.number) {
      issues.push({ severity: 'error', file, message: `phase ${phase.number} is listed after phase ${previous.number} in roadmap.yaml` });
    }
    const moduleIds = new Set<string>();
    for (const mod of phase.modules) {
      if (moduleIds.has(mod.id)) issues.push({ severity: 'error', file, message: `duplicate module id "${mod.id}"` });
      moduleIds.add(mod.id);
    }
  });

  for (const c of roadmap.concepts) {
    const existing = byId.get(c.id);
    if (existing) {
      issues.push({
        severity: 'error',
        file: conceptFile(roadmap, c),
        message: `concept id "${c.id}" is already used in ${existing.phaseId}; ids must be unique across the roadmap`,
      });
    } else {
      byId.set(c.id, c);
    }
  }

  const topics = new Map<string, CoverageRow>();
  const coverage: Coverage[] = roadmap.references.map((ref) => {
    const rows: CoverageRow[] = [];
    for (const chapter of ref.chapters) {
      for (const t of chapter.topics) {
        const row: CoverageRow = { chapterId: chapter.id, chapterTitle: chapter.title, topicId: t.id, topic: t.topic, concepts: [] };
        if (topics.has(t.id)) {
          issues.push({ severity: 'error', file: `${roadmap.path}/references`, message: `reference topic id "${t.id}" is defined twice` });
        }
        topics.set(t.id, row);
        rows.push(row);
      }
    }
    return { source: ref.source, rows, covered: 0, total: rows.length };
  });

  for (const c of roadmap.concepts) {
    const file = conceptFile(roadmap, c);
    const error = (message: string) => issues.push({ severity: 'error', file, message });

    for (const pre of c.prerequisites) {
      const target = byId.get(pre);
      if (!target) error(`prerequisite "${pre}" does not exist`);
      else if (target.id === c.id) error('a concept cannot be its own prerequisite');
      else if (target.order > c.order) error(`prerequisite "${pre}" comes later in the roadmap (${target.phaseId})`);
    }
    for (const rel of c.related ?? []) {
      if (!byId.has(rel)) error(`related concept "${rel}" does not exist`);
      else if (rel === c.id) error('a concept cannot list itself as related');
    }
    for (const topicId of c.covers) {
      const row = topics.get(topicId);
      if (!row) error(`covers unknown reference topic "${topicId}"`);
      else row.concepts.push(c.id);
    }
    validateLesson(roadmap, c, issues);
  }

  for (const cov of coverage) {
    cov.covered = cov.rows.filter((r) => r.concepts.length > 0).length;
    for (const row of cov.rows) {
      if (row.concepts.length === 0) {
        issues.push({
          severity: 'warning',
          file: `${roadmap.path}/references`,
          message: `reference topic ${row.topicId} ("${row.topic}") is not covered by any concept`,
        });
      }
    }
  }

  return { issues, coverage };
}
