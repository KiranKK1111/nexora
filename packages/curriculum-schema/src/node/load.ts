/**
 * Reads curriculum files from disk and validates them.
 * Node-only: used by the build, the validator CLI and tests — never shipped to the browser.
 */
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join, relative } from 'node:path';
import { parse } from 'yaml';
import type { z } from 'zod';
import {
  catalogSchema,
  conceptFileSchema,
  phaseFileSchema,
  referenceFileSchema,
  roadmapFileSchema,
  type Catalog,
  type Concept,
  type Phase,
  type ReferenceFile,
  type Roadmap,
} from '../schema';

export interface Issue {
  severity: 'error' | 'warning';
  /** Path relative to the curricula root. */
  file: string;
  message: string;
}

export interface LoadResult<T> {
  value: T | null;
  issues: Issue[];
}

function formatZodPath(path: PropertyKey[]): string {
  return path.map((p) => (typeof p === 'number' ? `[${p}]` : String(p))).join('.').replace(/\.\[/g, '[');
}

/** Parses one YAML file against a schema, turning every failure into an Issue. */
export function readYaml<S extends z.ZodType>(
  root: string,
  file: string,
  schema: S,
  issues: Issue[],
): z.infer<S> | null {
  const rel = relative(root, file).replace(/\\/g, '/');
  let raw: unknown;
  try {
    raw = parse(readFileSync(file, 'utf8'), { prettyErrors: true });
  } catch (err) {
    issues.push({ severity: 'error', file: rel, message: `cannot read or parse: ${(err as Error).message.split('\n')[0]}` });
    return null;
  }
  const result = schema.safeParse(raw);
  if (!result.success) {
    for (const issue of result.error.issues) {
      const where = issue.path.length ? `${formatZodPath(issue.path)}: ` : '';
      issues.push({ severity: 'error', file: rel, message: `${where}${issue.message}` });
    }
    return null;
  }
  return result.data;
}

export function loadCatalog(root: string): LoadResult<Catalog> {
  const issues: Issue[] = [];
  const value = readYaml(root, join(root, 'catalog.yaml'), catalogSchema, issues);
  return { value, issues };
}

/**
 * Loads one roadmap directory: roadmap.yaml, every phase, every concept and the
 * reference-topic files. Structural problems (a module naming a concept with no
 * file, a file no module lists) are reported here; semantic checks live in validate.ts.
 */
export function loadRoadmap(root: string, roadmapPath: string): LoadResult<Roadmap> {
  const issues: Issue[] = [];
  const dir = join(root, roadmapPath);
  const file = readYaml(root, join(dir, 'roadmap.yaml'), roadmapFileSchema, issues);
  if (!file) return { value: null, issues };

  const phases: Phase[] = [];
  const concepts: Concept[] = [];

  for (const phaseDirName of file.phases) {
    const phaseDir = join(dir, 'phases', phaseDirName);
    const phaseRel = `${roadmapPath}/phases/${phaseDirName}`;
    if (!existsSync(join(phaseDir, 'phase.yaml'))) {
      issues.push({ severity: 'error', file: `${phaseRel}/phase.yaml`, message: 'phase listed in roadmap.yaml has no phase.yaml' });
      continue;
    }
    const phaseFile = readYaml(root, join(phaseDir, 'phase.yaml'), phaseFileSchema, issues);
    if (!phaseFile) continue;
    if (phaseFile.id !== phaseDirName) {
      issues.push({ severity: 'error', file: `${phaseRel}/phase.yaml`, message: `id "${phaseFile.id}" must equal the directory name "${phaseDirName}"` });
    }

    const conceptsDir = join(phaseDir, 'concepts');
    const onDisk = new Set(
      existsSync(conceptsDir)
        ? readdirSync(conceptsDir).filter((f) => f.endsWith('.yaml')).map((f) => f.slice(0, -5))
        : [],
    );
    const listed = new Set<string>();

    const phase: Phase = { ...phaseFile, modules: [] };
    for (const mod of phaseFile.modules) {
      const loaded: Concept[] = [];
      for (const conceptId of mod.concepts) {
        if (listed.has(conceptId)) {
          issues.push({ severity: 'error', file: `${phaseRel}/phase.yaml`, message: `concept "${conceptId}" is listed more than once` });
          continue;
        }
        listed.add(conceptId);
        const conceptRel = `${phaseRel}/concepts/${conceptId}.yaml`;
        if (!onDisk.has(conceptId)) {
          issues.push({ severity: 'error', file: conceptRel, message: `module "${mod.id}" lists this concept but the file does not exist` });
          continue;
        }
        const conceptFile = readYaml(root, join(conceptsDir, `${conceptId}.yaml`), conceptFileSchema, issues);
        if (!conceptFile) continue;
        if (conceptFile.id !== conceptId) {
          issues.push({ severity: 'error', file: conceptRel, message: `id "${conceptFile.id}" must equal the file name "${conceptId}"` });
        }
        const concept: Concept = { ...conceptFile, phaseId: phaseFile.id, moduleId: mod.id, order: concepts.length };
        concepts.push(concept);
        loaded.push(concept);
      }
      phase.modules.push({ ...mod, concepts: loaded });
    }
    for (const orphan of onDisk) {
      if (!listed.has(orphan)) {
        issues.push({ severity: 'error', file: `${phaseRel}/concepts/${orphan}.yaml`, message: 'no module in phase.yaml lists this concept' });
      }
    }
    phases.push(phase);
  }

  const references: ReferenceFile[] = [];
  const refDir = join(dir, 'references');
  if (existsSync(refDir)) {
    for (const name of readdirSync(refDir).filter((f) => f.endsWith('-topics.yaml')).sort()) {
      const ref = readYaml(root, join(refDir, name), referenceFileSchema, issues);
      if (ref) references.push(ref);
    }
  }

  const { phases: _phaseNames, ...meta } = file;
  return { value: { ...meta, path: roadmapPath, phases, concepts, references }, issues };
}
