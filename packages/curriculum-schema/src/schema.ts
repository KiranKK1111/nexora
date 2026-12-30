/**
 * Curriculum schema, version 1.
 *
 * Curriculum is data. Files under `curricula/` are validated against these
 * schemas at build time and rendered by the learning engine; no lesson text
 * lives in a UI component. Text fields accept a small Markdown subset:
 * paragraphs (blank line between), `- ` bullet lines, `inline code` and
 * **bold**.
 */
import { z } from 'zod';
import { metricSchema, sceneSchema, simulatorIdSchema } from '@nexora/visualization-engine/schema';

export const CURRICULUM_SCHEMA_VERSION = 1;

const slug = z
  .string()
  .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, 'use lowercase kebab-case: letters, digits and single hyphens');
const text = z.string().trim().min(1);
const referenceTopicId = z.string().regex(/^[rn]\d{2}\.[a-z0-9]+(?:-[a-z0-9]+)*$/, 'expected an id like r03.constructors or n05.constructors');

/* ───────────────────────── catalog ───────────────────────── */

export const subjectStatusSchema = z.enum(['active', 'planned']);

export const catalogSubjectSchema = z.strictObject({
  id: slug,
  title: text,
  tagline: z.string().optional(),
  /** `active` subjects have a roadmap; `planned` ones are honest placeholders in the catalog. */
  status: subjectStatusSchema,
  /** Path of the roadmap directory, relative to `curricula/`. Required when active. */
  roadmap: z.string().optional(),
  /**
   * Show this subject in the large card at the top of the explorer. For a subject with a substantial
   * roadmap. An open subject without it is still listed, and opened, from its own card in its group.
   */
  featured: z.boolean().optional(),
});
export type CatalogSubject = z.infer<typeof catalogSubjectSchema>;

export const catalogGroupSchema = z.strictObject({
  id: slug,
  title: text,
  summary: z.string().optional(),
  subjects: z.array(catalogSubjectSchema).min(1),
});
export type CatalogGroup = z.infer<typeof catalogGroupSchema>;

export const catalogDomainSchema = z.strictObject({
  id: slug,
  title: text,
  summary: text,
  /**
   * The domain's colour, when it should not simply take the next one in order. Lets a domain be
   * placed anywhere in the catalog (first, say) without changing the colour of every domain after it.
   */
  hue: z.enum(['blue', 'green', 'pink', 'amber', 'orange', 'cyan', 'violet', 'rose', 'lime', 'teal']).optional(),
  groups: z.array(catalogGroupSchema).min(1),
});
export type CatalogDomain = z.infer<typeof catalogDomainSchema>;

export const catalogSchema = z.strictObject({
  version: z.literal(CURRICULUM_SCHEMA_VERSION),
  domains: z.array(catalogDomainSchema).min(1),
});
export type Catalog = z.infer<typeof catalogSchema>;

/* ───────────────────────── roadmap and phases ───────────────────────── */

export const roadmapFileSchema = z.strictObject({
  version: z.literal(CURRICULUM_SCHEMA_VERSION),
  id: slug,
  title: text,
  tagline: text,
  summary: text,
  level: text,
  /** Lab runtime adapter used by this roadmap's code (`java`, `python`, …). */
  runtime: slug,
  /** File name the lab uses for single-file examples. */
  entryFile: text,
  outcomes: z.array(text).min(1),
  prerequisites: z.array(text),
  /** Phase directory names, in learning order. */
  phases: z.array(z.string().regex(/^\d{2}-[a-z0-9-]+$/)).min(1),
});
export type RoadmapFile = z.infer<typeof roadmapFileSchema>;

export const moduleSchema = z.strictObject({
  id: slug,
  title: text,
  summary: text,
  /** Concept ids in learning order. Each must have a file in the phase's `concepts/` directory. */
  concepts: z.array(slug).min(1),
});
export type Module = z.infer<typeof moduleSchema>;

export const phaseFileSchema = z.strictObject({
  id: z.string().regex(/^\d{2}-[a-z0-9-]+$/),
  number: z.number().int().min(1),
  title: text,
  summary: text,
  outcomes: z.array(text).min(1),
  modules: z.array(moduleSchema).min(1),
});
export type PhaseFile = z.infer<typeof phaseFileSchema>;

/* ───────────────────────── concept ───────────────────────── */

export const classificationSchema = z.enum(['core', 'modern', 'advanced', 'legacy', 'specialized']);
export type Classification = z.infer<typeof classificationSchema>;

export const difficultySchema = z.enum(['beginner', 'intermediate', 'advanced']);
export type Difficulty = z.infer<typeof difficultySchema>;

/**
 * How much of the lesson exists.
 *  - outline:     mapped in the roadmap with summary and objectives; lesson not written yet.
 *  - guide:       full written lesson with examples, exercise and checkpoint.
 *  - interactive: a guide plus a step-through visualization (and optionally a playground).
 */
export const conceptStatusSchema = z.enum(['outline', 'guide', 'interactive']);
export type ConceptStatus = z.infer<typeof conceptStatusSchema>;

export const calloutSchema = z.strictObject({
  kind: z.enum(['insight', 'tip', 'warn']),
  text,
});

export const stepSchema = z.strictObject({
  title: text,
  body: text,
  /** 1-based line numbers of `walkthrough.code` to highlight during this step. */
  lines: z.array(z.number().int().min(1)).max(12).optional(),
  /** Everything the program has printed up to and including this step. */
  output: z.string().optional(),
  callout: calloutSchema.optional(),
  metrics: z.array(metricSchema).max(5).optional(),
  /** Omit to keep showing the previous step's scene. */
  scene: sceneSchema.optional(),
});
export type Step = z.infer<typeof stepSchema>;

export const walkthroughSchema = z.strictObject({
  title: z.string().optional(),
  intro: z.string().optional(),
  code: z.string().optional(),
  /**
   * Set to false when `code` is a whole program that still cannot be run on its own here:
   * it needs command-line arguments, other files or a classpath. No Run button is offered.
   * Fragments need no flag; the language adapter recognises them.
   */
  runnable: z.boolean().optional(),
  steps: z.array(stepSchema).min(3).max(16),
});
export type Walkthrough = z.infer<typeof walkthroughSchema>;

export const playgroundSchema = z.strictObject({
  simulator: simulatorIdSchema,
  title: text,
  intro: text,
  /** Simulator-specific settings; each simulator validates its own. */
  config: z.record(z.string(), z.union([z.string(), z.number(), z.boolean()])).optional(),
});
export type Playground = z.infer<typeof playgroundSchema>;

export const lineNoteSchema = z.strictObject({
  /** A line or an inclusive range of the example: "4" or "6-8". */
  lines: z.string().regex(/^\d+(?:-\d+)?$/),
  text,
});

export const exampleSchema = z.strictObject({
  title: text,
  code: text,
  notes: z.array(lineNoteSchema).max(10).optional(),
  /** Exact standard output of the program. Omit for fragments that print nothing. */
  output: z.string().optional(),
  /**
   * True when `code` is a complete program for the roadmap's entry file
   * (for Java: one file, `public class Main` with a `main` method).
   * Fragments set this to false and cannot be opened in the lab.
   */
  runnable: z.boolean(),
});
export type Example = z.infer<typeof exampleSchema>;

export const mistakeSchema = z.strictObject({
  title: text,
  detail: text,
  fix: z.string().optional(),
});

export const comparisonSchema = z.strictObject({
  title: text,
  columns: z.array(text).min(2).max(5),
  rows: z.array(z.array(z.string()).min(2).max(5)).min(2).max(10),
});

/** For a lesson that weighs an approach or a combination: what it buys and what it charges. */
export const tradeoffsSchema = z.strictObject({
  gains: z.array(text).min(1).max(6),
  costs: z.array(text).min(1).max(6),
});

export const interviewSchema = z.strictObject({ q: text, a: text });

export const exerciseSchema = z.strictObject({
  title: text,
  prompt: text,
  /** Complete starter program for the entry file. */
  starter: text,
  expectedOutput: z.string().optional(),
  hints: z.array(text).max(4).optional(),
});
export type Exercise = z.infer<typeof exerciseSchema>;

export const checkpointQuestionSchema = z.strictObject({
  /** `mcq` asks about the idea; `predict` shows code and asks what it prints or does. */
  type: z.enum(['mcq', 'predict']),
  prompt: text,
  code: z.string().optional(),
  options: z.array(text).min(2).max(5),
  /** Index of the correct option, 0-based. */
  answer: z.number().int().min(0),
  explain: text,
});
export type CheckpointQuestion = z.infer<typeof checkpointQuestionSchema>;

export const referenceLinkSchema = z.strictObject({
  label: text,
  url: z.url().refine((u) => u.startsWith('https://'), 'references must be https links'),
});

export const conceptFileSchema = z.strictObject({
  id: slug,
  title: text,
  summary: text,
  classification: classificationSchema,
  difficulty: difficultySchema,
  /** Realistic study time in minutes, including the exercise. */
  minutes: z.number().int().min(3).max(120),
  status: conceptStatusSchema,
  objectives: z.array(text).min(1).max(6),
  /** Concept ids, anywhere in the same roadmap, that should be understood first. */
  prerequisites: z.array(slug).max(6),
  /** Reference topics this concept accounts for (roadmap `rNN.*`, notes `nNN.*`). */
  covers: z.array(referenceTopicId),

  why: z.string().optional(),
  analogy: z.string().optional(),
  explain: z
    .strictObject({ beginner: text, intermediate: text, advanced: text })
    .optional(),
  walkthrough: walkthroughSchema.optional(),
  playground: playgroundSchema.optional(),
  examples: z.array(exampleSchema).max(5).optional(),
  useCases: z.array(text).max(6).optional(),
  mistakes: z.array(mistakeSchema).max(6).optional(),
  bestPractices: z.array(text).max(8).optional(),
  performance: z.string().optional(),
  security: z.string().optional(),
  /** When the approach is the wrong choice. Shown beside `useCases` as "when to use it, and when not". */
  avoidWhen: z.array(text).max(6).optional(),
  tradeoffs: tradeoffsSchema.optional(),
  comparison: comparisonSchema.optional(),
  interview: z.array(interviewSchema).max(6).optional(),
  exercise: exerciseSchema.optional(),
  checkpoint: z.array(checkpointQuestionSchema).max(5).optional(),
  related: z.array(slug).max(6).optional(),
  references: z.array(referenceLinkSchema).max(6).optional(),
});
export type ConceptFile = z.infer<typeof conceptFileSchema>;

/* ───────────────────────── reference topics (traceability) ───────────────────────── */

export const referenceTopicSchema = z.strictObject({
  id: referenceTopicId,
  topic: text,
  details: z.string().optional(),
});
export type ReferenceTopic = z.infer<typeof referenceTopicSchema>;

export const referenceChapterSchema = z.strictObject({
  id: z.string().regex(/^[rn]\d{2}$/),
  title: text,
  file: z.string().optional(),
  note: z.string().optional(),
  topics: z.array(referenceTopicSchema),
});
export type ReferenceChapter = z.infer<typeof referenceChapterSchema>;

export const referenceFileSchema = z.strictObject({
  source: text,
  chapters: z.array(referenceChapterSchema),
});
export type ReferenceFile = z.infer<typeof referenceFileSchema>;

/* ───────────────────────── loaded model ───────────────────────── */

export interface Concept extends ConceptFile {
  phaseId: string;
  moduleId: string;
  /** Position in the roadmap's reading order, 0-based. */
  order: number;
}

export interface Phase extends Omit<PhaseFile, 'modules'> {
  modules: (Omit<Module, 'concepts'> & { concepts: Concept[] })[];
}

export interface Roadmap extends Omit<RoadmapFile, 'phases'> {
  /** Directory relative to `curricula/`. */
  path: string;
  phases: Phase[];
  /** Every concept in reading order. */
  concepts: Concept[];
  references: ReferenceFile[];
}

/** Sections a written lesson must have. Interactive lessons need a walkthrough as well. */
export const GUIDE_REQUIRED_FIELDS = [
  'why',
  'explain',
  'examples',
  'mistakes',
  'bestPractices',
  'interview',
  'exercise',
  'checkpoint',
] as const satisfies readonly (keyof ConceptFile)[];
