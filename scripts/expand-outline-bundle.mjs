#!/usr/bin/env node
/**
 * Expands an "outline bundle" into curriculum files.
 *
 * Mapping a whole phase means writing dozens of tiny concept files. A bundle
 * lets an author describe the phase in one YAML document instead:
 *
 *   roadmap: programming-languages/java
 *   phase: { id, number, title, summary, outcomes, modules: [{ id, title, summary, concepts: [ids] }] }
 *   concepts: [{ id, title, summary, classification, difficulty, minutes, status, objectives, prerequisites, covers }]
 *
 *   node scripts/expand-outline-bundle.mjs path/to/bundle.yaml [--overwrite]
 *
 * Existing concept files are left untouched unless --overwrite is passed, so a
 * bundle can be re-run safely after some of its concepts became full lessons.
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parse, stringify } from 'yaml';

const [bundlePath, ...flags] = process.argv.slice(2);
if (!bundlePath) {
  console.error('usage: node scripts/expand-outline-bundle.mjs <bundle.yaml> [--overwrite]');
  process.exit(2);
}
const overwrite = flags.includes('--overwrite');
const root = resolve(dirname(fileURLToPath(import.meta.url)), '..', 'curricula');
const bundle = parse(readFileSync(bundlePath, 'utf8'));
if (!bundle?.roadmap || !bundle?.phase?.id || !Array.isArray(bundle?.concepts)) {
  console.error('bundle needs: roadmap, phase { id, … }, concepts [ … ]');
  process.exit(2);
}

const phaseDir = join(root, bundle.roadmap, 'phases', bundle.phase.id);
const conceptsDir = join(phaseDir, 'concepts');
mkdirSync(conceptsDir, { recursive: true });

const options = { lineWidth: 0, defaultStringType: 'QUOTE_DOUBLE', defaultKeyType: 'PLAIN' };
writeFileSync(join(phaseDir, 'phase.yaml'), stringify(bundle.phase, options));

const listed = new Set(bundle.phase.modules.flatMap((m) => m.concepts));
let written = 0;
let kept = 0;
for (const concept of bundle.concepts) {
  if (!listed.has(concept.id)) console.warn(`warning: concept "${concept.id}" is not listed in any module`);
  const file = join(conceptsDir, `${concept.id}.yaml`);
  if (existsSync(file) && !overwrite) {
    kept += 1;
    continue;
  }
  writeFileSync(file, stringify(concept, options));
  written += 1;
}
const defined = new Set(bundle.concepts.map((c) => c.id));
for (const id of listed) {
  if (!defined.has(id) && !existsSync(join(conceptsDir, `${id}.yaml`))) {
    console.warn(`warning: module lists "${id}" but the bundle does not define it and no file exists`);
  }
}
console.log(`${bundle.phase.id}: wrote phase.yaml and ${written} concept file(s); kept ${kept} existing`);
