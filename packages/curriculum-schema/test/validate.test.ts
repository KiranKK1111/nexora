import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { stringify } from 'yaml';
import { loadCatalog, loadRoadmap, validateRoadmap, renderCoverageReport } from '../src/node';

const roots: string[] = [];
afterAll(() => roots.forEach((r) => rmSync(r, { recursive: true, force: true })));

type Files = Record<string, unknown>;

/** Writes a miniature curriculum to a temp directory and returns its root. */
function fixture(overrides: Files = {}, remove: string[] = []): string {
  const root = mkdtempSync(join(tmpdir(), 'nexora-curriculum-'));
  roots.push(root);
  const outline = (id: string, extra: object = {}) => ({
    id,
    title: id,
    summary: 'A summary.',
    classification: 'core',
    difficulty: 'beginner',
    minutes: 10,
    status: 'outline',
    objectives: ['Explain it.'],
    prerequisites: [],
    covers: [],
    ...extra,
  });
  const files: Files = {
    'catalog.yaml': { version: 1, domains: [{ id: 'd', title: 'D', summary: 'S', groups: [{ id: 'g', title: 'G', subjects: [{ id: 'java', title: 'Java', status: 'active', roadmap: 'lang/java' }] }] }] },
    'lang/java/roadmap.yaml': { version: 1, id: 'java', title: 'Java', tagline: 'T', summary: 'S', level: 'L', runtime: 'java', entryFile: 'Main.java', outcomes: ['O'], prerequisites: [], phases: ['01-first', '02-second'] },
    'lang/java/references/roadmap-topics.yaml': { source: 'Baseline', chapters: [{ id: 'r01', title: 'One', topics: [{ id: 'r01.alpha', topic: 'Alpha' }, { id: 'r01.beta', topic: 'Beta' }] }] },
    'lang/java/phases/01-first/phase.yaml': { id: '01-first', number: 1, title: 'First', summary: 'S', outcomes: ['O'], modules: [{ id: 'm', title: 'M', summary: 'S', concepts: ['alpha', 'beta'] }] },
    'lang/java/phases/01-first/concepts/alpha.yaml': outline('alpha', { covers: ['r01.alpha'] }),
    'lang/java/phases/01-first/concepts/beta.yaml': outline('beta', { prerequisites: ['alpha'], covers: ['r01.beta'] }),
    'lang/java/phases/02-second/phase.yaml': { id: '02-second', number: 2, title: 'Second', summary: 'S', outcomes: ['O'], modules: [{ id: 'm', title: 'M', summary: 'S', concepts: ['gamma'] }] },
    'lang/java/phases/02-second/concepts/gamma.yaml': outline('gamma', { prerequisites: ['beta'] }),
    ...overrides,
  };
  for (const [path, value] of Object.entries(files)) {
    if (remove.includes(path)) continue;
    const file = join(root, path);
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, typeof value === 'string' ? value : stringify(value));
  }
  return root;
}

function check(root: string) {
  const loaded = loadRoadmap(root, 'lang/java');
  const validated = loaded.value ? validateRoadmap(loaded.value) : { issues: [], coverage: [] };
  const issues = [...loaded.issues, ...validated.issues];
  return { roadmap: loaded.value, coverage: validated.coverage, errors: issues.filter((i) => i.severity === 'error').map((i) => i.message), warnings: issues.filter((i) => i.severity === 'warning').map((i) => i.message) };
}

const guide = (id: string, extra: object = {}) => ({
  id,
  title: id,
  summary: 'A summary.',
  classification: 'core',
  difficulty: 'beginner',
  minutes: 10,
  status: 'guide',
  objectives: ['Explain it.'],
  prerequisites: [],
  covers: ['r01.alpha'],
  why: 'Because.',
  explain: { beginner: 'B', intermediate: 'I', advanced: 'A' },
  examples: [{ title: 'E', runnable: true, code: 'public class Main {\n}\n', notes: [{ lines: '1-2', text: 'n' }] }],
  mistakes: [{ title: 'M', detail: 'D' }],
  bestPractices: ['P'],
  interview: [{ q: 'Q', a: 'A' }],
  exercise: { title: 'X', prompt: 'P', starter: 'public class Main {}' },
  checkpoint: [{ type: 'mcq', prompt: 'P', options: ['a', 'b'], answer: 1, explain: 'E' }],
  ...extra,
});
const ALPHA = 'lang/java/phases/01-first/concepts/alpha.yaml';

describe('curriculum validation', () => {
  it('accepts a sound curriculum and reports full coverage', () => {
    const root = fixture();
    expect(loadCatalog(root).issues).toEqual([]);
    const r = check(root);
    expect(r.errors).toEqual([]);
    expect(r.warnings).toEqual([]);
    expect(r.roadmap?.concepts.map((c) => c.id)).toEqual(['alpha', 'beta', 'gamma']);
    expect(r.coverage[0]).toMatchObject({ covered: 2, total: 2 });
    expect(renderCoverageReport(r.roadmap!, r.coverage, '2026-01-01')).toContain('2 of 2 topics mapped (100%)');
  });

  it('accepts a complete written lesson', () => {
    expect(check(fixture({ [ALPHA]: guide('alpha') })).errors).toEqual([]);
  });

  it('reports a listed concept with no file, and a file no module lists', () => {
    expect(check(fixture({}, [ALPHA])).errors.join('\n')).toMatch(/lists this concept but the file does not exist/);
    const orphan = check(fixture({ 'lang/java/phases/01-first/concepts/stray.yaml': { id: 'stray' } }));
    expect(orphan.errors.join('\n')).toMatch(/no module in phase.yaml lists this concept/);
  });

  it('rejects duplicate ids across phases', () => {
    const r = check(fixture({ 'lang/java/phases/02-second/phase.yaml': { id: '02-second', number: 2, title: 'Second', summary: 'S', outcomes: ['O'], modules: [{ id: 'm', title: 'M', summary: 'S', concepts: ['alpha'] }] }, 'lang/java/phases/02-second/concepts/alpha.yaml': { id: 'alpha', title: 'a', summary: 's', classification: 'core', difficulty: 'beginner', minutes: 5, status: 'outline', objectives: ['o'], prerequisites: [], covers: [] } }, ['lang/java/phases/02-second/concepts/gamma.yaml']));
    expect(r.errors.join('\n')).toMatch(/already used in 01-first/);
  });

  it('rejects unknown, self and forward prerequisites', () => {
    const forward = check(fixture({ [ALPHA]: { id: 'alpha', title: 'a', summary: 's', classification: 'core', difficulty: 'beginner', minutes: 5, status: 'outline', objectives: ['o'], prerequisites: ['gamma', 'nope', 'alpha'], covers: ['r01.alpha'] } }));
    const text = forward.errors.join('\n');
    expect(text).toMatch(/prerequisite "gamma" comes later/);
    expect(text).toMatch(/prerequisite "nope" does not exist/);
    expect(text).toMatch(/own prerequisite/);
  });

  it('warns about reference topics nothing covers and rejects unknown topic ids', () => {
    const r = check(fixture({ [ALPHA]: { id: 'alpha', title: 'a', summary: 's', classification: 'core', difficulty: 'beginner', minutes: 5, status: 'outline', objectives: ['o'], prerequisites: [], covers: ['r01.missing'] } }));
    expect(r.errors.join('\n')).toMatch(/covers unknown reference topic "r01.missing"/);
    expect(r.warnings.join('\n')).toMatch(/r01.alpha .* is not covered/);
  });

  it('requires every lesson section once a concept claims to be written', () => {
    const { why: _why, exercise: _exercise, ...incomplete } = guide('alpha');
    const text = check(fixture({ [ALPHA]: incomplete })).errors.join('\n');
    expect(text).toMatch(/requires "why"/);
    expect(text).toMatch(/requires "exercise"/);
  });

  it('requires a walkthrough or playground for interactive lessons, with a scene in the first step', () => {
    expect(check(fixture({ [ALPHA]: guide('alpha', { status: 'interactive' }) })).errors.join('\n')).toMatch(/requires a walkthrough or a playground/);
    const steps = [{ title: 'a', body: 'b' }, { title: 'a', body: 'b' }, { title: 'a', body: 'b', scene: { kind: 'cells', rows: [{ cells: ['x'] }] } }];
    expect(check(fixture({ [ALPHA]: guide('alpha', { status: 'interactive', walkthrough: { steps } }) })).errors.join('\n')).toMatch(/first walkthrough step must set a scene/);
  });

  it('checks scenes, highlighted lines, note ranges, answers and table shape', () => {
    const scene = { kind: 'memory', stack: [{ frame: 'main()', vars: [{ name: 'p', ref: 'ghost' }] }] };
    const steps = [{ title: 'a', body: 'b', scene, lines: [9] }, { title: 'a', body: 'b' }, { title: 'a', body: 'b' }];
    const broken = guide('alpha', {
      status: 'interactive',
      walkthrough: { code: 'int a;\n', steps },
      examples: [{ title: 'E', runnable: true, code: 'class Other {}\n', notes: [{ lines: '4', text: 'n' }] }],
      checkpoint: [{ type: 'predict', prompt: 'P', options: ['a', 'a'], answer: 5, explain: 'E' }],
      comparison: { title: 'T', columns: ['A', 'B'], rows: [['1', '2'], ['1', '2', '3']] },
    });
    const text = check(fixture({ [ALPHA]: broken })).errors.join('\n');
    expect(text).toMatch(/unknown heap object "ghost"/);
    expect(text).toMatch(/highlights line 9 but the code has 1 lines/);
    expect(text).toMatch(/note refers to line 4/);
    expect(text).toMatch(/must declare "class Main"/);
    expect(text).toMatch(/answer index 5 is out of range/);
    expect(text).toMatch(/options repeat/);
    expect(text).toMatch(/"predict" question needs code/);
    expect(text).toMatch(/comparison row 2 has 3 cells/);
  });

  it('rejects unknown fields and malformed YAML with a readable message', () => {
    expect(check(fixture({ [ALPHA]: { id: 'alpha', title: 'a', summary: 's', classification: 'core', difficulty: 'beginner', minutes: 5, status: 'outline', objectives: ['o'], prerequisites: [], covers: [], colour: 'red' } })).errors.join('\n')).toMatch(/colour|Unrecognized/i);
    expect(check(fixture({ [ALPHA]: 'id: [unclosed' })).errors.join('\n')).toMatch(/cannot read or parse/);
  });

  it('keeps phase numbers tied to directory names', () => {
    const r = check(fixture({ 'lang/java/phases/02-second/phase.yaml': { id: '02-second', number: 5, title: 'Second', summary: 'S', outcomes: ['O'], modules: [{ id: 'm', title: 'M', summary: 'S', concepts: ['gamma'] }] } }));
    expect(r.errors.join('\n')).toMatch(/number is 5 but the directory name says 2/);
  });
});
