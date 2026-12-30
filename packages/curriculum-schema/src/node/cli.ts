/**
 * Curriculum CLI.
 *
 *   tsx cli.ts validate [--phase 03] [--strict]   check every active roadmap
 *   tsx cli.ts report                             also write docs/curriculum-coverage*.md
 *
 * `--phase NN` limits the printed issues to one phase (cross-references are
 * still resolved against the whole roadmap). `--strict` makes warnings fail.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadCatalog, loadRoadmap, type Issue } from './load';
import { renderCoverageReport } from './report';
import { validateRoadmap } from './validate';

const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), '../../../..');
const curriculaRoot = join(repoRoot, 'curricula');

const args = process.argv.slice(2);
const command = args[0] ?? 'validate';
const strict = args.includes('--strict');
const phaseArg = args.includes('--phase') ? args[args.indexOf('--phase') + 1] : undefined;
const quietWarnings = args.includes('--errors-only');

function print(issues: Issue[]): void {
  const byFile = new Map<string, Issue[]>();
  for (const issue of issues) {
    const list = byFile.get(issue.file) ?? [];
    list.push(issue);
    byFile.set(issue.file, list);
  }
  for (const [file, list] of [...byFile].sort(([a], [b]) => a.localeCompare(b))) {
    console.log(`\n${file}`);
    for (const issue of list) console.log(`  ${issue.severity === 'error' ? 'error  ' : 'warning'}  ${issue.message}`);
  }
}

const catalog = loadCatalog(curriculaRoot);
let issues: Issue[] = [...catalog.issues];
const summaries: string[] = [];

if (catalog.value) {
  const seen = new Set<string>();
  for (const domain of catalog.value.domains) {
    for (const group of domain.groups) {
      for (const subject of group.subjects) {
        if (seen.has(subject.id)) issues.push({ severity: 'error', file: 'catalog.yaml', message: `duplicate subject id "${subject.id}"` });
        seen.add(subject.id);
        if (subject.status !== 'active') continue;
        if (!subject.roadmap) {
          issues.push({ severity: 'error', file: 'catalog.yaml', message: `active subject "${subject.id}" needs a roadmap path` });
          continue;
        }
        const loaded = loadRoadmap(curriculaRoot, subject.roadmap);
        issues.push(...loaded.issues);
        if (!loaded.value) continue;
        const roadmap = loaded.value;
        if (roadmap.id !== subject.id) {
          issues.push({ severity: 'error', file: `${subject.roadmap}/roadmap.yaml`, message: `roadmap id "${roadmap.id}" must equal the catalog subject id "${subject.id}"` });
        }
        const result = validateRoadmap(roadmap);
        issues.push(...result.issues);

        const n = (s: string) => roadmap.concepts.filter((c) => c.status === s).length;
        summaries.push(
          `${roadmap.title}: ${roadmap.phases.length} phases, ${roadmap.concepts.length} concepts ` +
            `(${n('interactive')} interactive, ${n('guide')} guide, ${n('outline')} outline)`,
        );
        for (const cov of result.coverage) summaries.push(`  ${cov.covered}/${cov.total} topics mapped — ${cov.source}`);

        if (command === 'report') {
          const target = join(repoRoot, 'docs', `curriculum-coverage-${roadmap.id}.md`);
          mkdirSync(dirname(target), { recursive: true });
          writeFileSync(target, renderCoverageReport(roadmap, result.coverage, new Date().toISOString().slice(0, 10)));
          summaries.push(`  wrote docs/curriculum-coverage-${roadmap.id}.md`);
        }
      }
    }
  }
}

if (phaseArg) {
  const marker = `/phases/${phaseArg.padStart(2, '0')}-`;
  issues = issues.filter((i) => i.file.includes(marker));
}
const errors = issues.filter((i) => i.severity === 'error');
const warnings = issues.filter((i) => i.severity === 'warning');
print(quietWarnings ? errors : issues);

console.log('');
for (const line of summaries) console.log(line);
console.log(`${errors.length} error(s), ${warnings.length} warning(s)${phaseArg ? ` in phase ${phaseArg}` : ''}`);
process.exit(errors.length > 0 || (strict && warnings.length > 0) ? 1 : 0);
