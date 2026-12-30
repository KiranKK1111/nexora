#!/usr/bin/env node
/**
 * Runs every runnable example and exercise starter in a roadmap through a real
 * sandbox and compares what the program prints with what the lesson claims.
 *
 *   npm run curriculum:verify-examples                    # gateway at http://localhost:8080/api/sandbox
 *   SANDBOX_URL=http://localhost:8787 npm run curriculum:verify-examples -- --phase 03
 *   npm run curriculum:verify-examples -- --concept linkedlist,treemap
 *
 * Needs a running sandbox gateway (see docs/deployment.md, "Running it locally").
 * Exits 1 if an example prints something other than its `output`, or if a
 * runnable example does not compile. Exercise starters that do not compile are
 * listed but allowed: "fix the broken program" exercises are written that way.
 */
import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parse } from 'yaml';

const args = process.argv.slice(2);
const flag = (name, fallback) => (args.includes(name) ? args[args.indexOf(name) + 1] : fallback);
const base = (process.env.SANDBOX_URL ?? 'http://localhost:8080/api/sandbox').replace(/\/+$/, '');
const roadmapPath = flag('--roadmap', 'programming-languages/java');
const onlyPhase = flag('--phase', null)?.padStart(2, '0');
/** Comma-separated concept ids: check just these lessons. */
const onlyConcepts = flag('--concept', null)?.split(',').map((c) => c.trim());
const root = resolve(dirname(fileURLToPath(import.meta.url)), '..', 'curricula', roadmapPath);
const roadmap = parse(readFileSync(join(root, 'roadmap.yaml'), 'utf8'));

const norm = (s) => (s ?? '').replace(/\r\n/g, '\n').split('\n').map((l) => l.trimEnd()).join('\n').trimEnd();
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// One request at a time per slot, spaced to stay under the gateway's per-client rate limit.
let nextSlot = 0;
async function pace() {
  const now = Date.now();
  const at = Math.max(now, nextSlot);
  nextSlot = at + 1250;
  if (at > now) await sleep(at - now);
}

async function execute(code) {
  for (let attempt = 0; attempt < 6; attempt += 1) {
    await pace();
    try {
      const response = await fetch(`${base}/v1/executions`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ language: roadmap.runtime, files: [{ path: roadmap.entryFile, content: code }] }),
      });
      if (response.status === 429 || response.status === 503) {
        await sleep(5000 + attempt * 5000);
        continue;
      }
      if (!response.ok) return { status: `http_${response.status}`, stdout: '', stderr: (await response.text()).slice(0, 300) };
      return await response.json();
    } catch (error) {
      if (attempt === 5) return { status: 'unreachable', stdout: '', stderr: String(error.cause?.code ?? error.message) };
      await sleep(3000);
    }
  }
  return { status: 'gave_up', stdout: '', stderr: '' };
}

const jobs = [];
for (const phase of roadmap.phases) {
  if (onlyPhase && !phase.startsWith(`${onlyPhase}-`)) continue;
  const dir = join(root, 'phases', phase, 'concepts');
  for (const file of readdirSync(dir).filter((f) => f.endsWith('.yaml')).sort()) {
    const concept = parse(readFileSync(join(dir, file), 'utf8'));
    if (concept.status === 'outline') continue;
    if (onlyConcepts && !onlyConcepts.includes(concept.id)) continue;
    (concept.examples ?? []).forEach((ex, i) => {
      if (ex.runnable) jobs.push({ where: `${phase.slice(0, 2)} ${concept.id} · example ${i + 1}`, code: ex.code, expected: ex.output, kind: 'example' });
    });
    if (concept.exercise) jobs.push({ where: `${phase.slice(0, 2)} ${concept.id} · exercise starter`, code: concept.exercise.starter, kind: 'starter' });
  }
}

console.log(`${jobs.length} programs → ${base}`);
const tally = { match: 0, ran: 0, 'starter-compiles': 0, 'starter-broken': 0, MISMATCH: 0, 'COMPILE-FAIL': 0, UNAVAILABLE: 0 };
const notes = [];
const failures = [];
let done = 0;

async function worker() {
  for (let job = jobs.shift(); job; job = jobs.shift()) {
    const r = await execute(job.code);
    done += 1;
    if (done % 50 === 0) console.log(`  ${done} done`);
    const detail = (r.stderr || r.compile?.stderr || '').trim().split('\n')[0] ?? '';
    if (['unreachable', 'gave_up'].includes(r.status) || r.status.startsWith('http_')) {
      tally.UNAVAILABLE += 1;
      failures.push(`${job.where}: sandbox ${r.status} ${detail}`);
    } else if (job.kind === 'starter') {
      if (r.status === 'compile_error') {
        tally['starter-broken'] += 1;
        notes.push(`${job.where}: does not compile (${detail})`);
      } else tally['starter-compiles'] += 1;
    } else if (r.status === 'compile_error') {
      tally['COMPILE-FAIL'] += 1;
      failures.push(`${job.where}: does not compile — ${detail}`);
    } else if (job.expected === undefined) {
      tally.ran += 1;
    } else if (norm(r.stdout) === norm(job.expected)) {
      tally.match += 1;
      if (r.status !== 'success') notes.push(`${job.where}: output matches, program then ended with ${r.status} (${detail})`);
    } else {
      tally.MISMATCH += 1;
      failures.push(`${job.where}: output differs\n    expected: ${JSON.stringify(norm(job.expected)).slice(0, 200)}\n    actual:   ${JSON.stringify(norm(r.stdout)).slice(0, 200)}`);
    }
  }
}
await Promise.all([worker(), worker()]);

console.log('\n' + Object.entries(tally).filter(([, n]) => n > 0).map(([k, n]) => `${k}: ${n}`).join('   '));
if (notes.length) console.log('\nWorth a look (allowed):\n' + notes.sort().map((n) => `  ${n}`).join('\n'));
if (failures.length) console.log('\nFailures:\n' + failures.sort().map((f) => `  ${f}`).join('\n'));
process.exit(failures.length ? 1 : 0);
