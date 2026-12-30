#!/usr/bin/env node
/**
 * Exports every written lesson's code as plain folders, for the VS Code
 * workspace image. This is the link between a lesson and the workspace: the
 * lab opens `lessons/<phase>/<concept>`, where the same programs the lesson
 * shows are waiting as real files.
 *
 *   npm run workspace:export            # → infrastructure/docker/workspace/lessons
 *
 * The output is generated; it is not committed.
 */
import { mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parse } from 'yaml';

const repo = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const roadmapPath = process.argv[2] ?? 'programming-languages/java';
const root = join(repo, 'curricula', roadmapPath);
const out = join(repo, 'infrastructure', 'docker', 'workspace', 'lessons');
const roadmap = parse(readFileSync(join(root, 'roadmap.yaml'), 'utf8'));

const slug = (s) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 48);
const write = (file, text) => {
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, text.endsWith('\n') ? text : `${text}\n`);
};

/** The file a lesson is opened with: one workspace whose folders are the lesson's programs. */
const WORKSPACE_FILE = 'lesson.code-workspace';
// Settings travel with the files, so every browser that opens them starts the same way.
const SETTINGS = { 'workbench.startupEditor': 'readme', 'workbench.secondarySideBar.defaultVisibility': 'hidden', 'chat.commandCenter.enabled': false, 'editor.minimap.enabled': false, 'files.autoSave': 'afterDelay' };

rmSync(out, { recursive: true, force: true });
let lessons = 0;
let programs = 0;
const index = [`# ${roadmap.title} lessons`, '', 'Each folder holds the code from one lesson. Open a program and run it from the terminal:', '', '```', `cd <folder>`, `java ${roadmap.entryFile}`, '```', ''];

for (const phaseDir of roadmap.phases) {
  const phase = parse(readFileSync(join(root, 'phases', phaseDir, 'phase.yaml'), 'utf8'));
  const conceptsDir = join(root, 'phases', phaseDir, 'concepts');
  const listed = [];
  for (const file of readdirSync(conceptsDir).filter((f) => f.endsWith('.yaml')).sort()) {
    const c = parse(readFileSync(join(conceptsDir, file), 'utf8'));
    const runnable = (c.examples ?? []).filter((e) => e.runnable);
    if (c.status === 'outline' || (runnable.length === 0 && !c.exercise)) continue;
    const dir = join(out, phaseDir, c.id);
    const readme = [`# ${c.title}`, '', c.summary, ''];
    const folders = [];
    runnable.forEach((ex, i) => {
      const folder = `example-${i + 1}-${slug(ex.title)}`;
      write(join(dir, folder, roadmap.entryFile), ex.code);
      folders.push(folder);
      readme.push(`## Example ${i + 1}: ${ex.title}`, '', `\`cd ${folder} && java ${roadmap.entryFile}\``, '');
      if (ex.output !== undefined) readme.push('It prints:', '', '```', ex.output.replace(/\n+$/, ''), '```', '');
      programs += 1;
    });
    if (c.exercise) {
      write(join(dir, 'exercise', roadmap.entryFile), c.exercise.starter);
      folders.push('exercise');
      readme.push(`## Exercise: ${c.exercise.title}`, '', c.exercise.prompt.trim(), '', `\`cd exercise && java ${roadmap.entryFile}\``, '');
      if (c.exercise.expectedOutput !== undefined) readme.push('It should print:', '', '```', c.exercise.expectedOutput.replace(/\n+$/, ''), '```', '');
      programs += 1;
    }
    write(join(dir, 'README.md'), readme.join('\n'));
    // Every program is its own project. Opened as one folder, the examples would be a single Java
    // project with several classes called Main, compiled to one Main.class: "Run" in any of them
    // would start whichever was compiled last. Opening this file instead gives each its own classpath.
    write(join(dir, WORKSPACE_FILE), JSON.stringify({ folders: folders.map((path) => ({ path })), settings: SETTINGS }, null, 2));
    listed.push(`- [${c.title}](${phaseDir}/${c.id}/README.md)`);
    lessons += 1;
  }
  if (listed.length) index.push(`## Phase ${phase.number}: ${phase.title}`, '', ...listed, '');
}
write(join(out, 'README.md'), index.join('\n'));
// Workspace settings travel with the folder, so every browser that opens it starts the same way:
// the lesson index on screen, and the side panels a learner does not need closed.
write(join(out, '.vscode', 'settings.json'), JSON.stringify(SETTINGS, null, 2));
console.log(`exported ${programs} programs from ${lessons} lessons → ${out}`);
