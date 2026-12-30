#!/usr/bin/env node
/**
 * Post-processes a Next.js static export so that route-segment prefetch files
 * are reachable on a plain static file server.
 *
 * The router requests a segment as one dotted file name:
 *     /learn/java/__next.learn.$d$subject.__PAGE__.txt
 * but the export writes it as nested directories:
 *     /learn/java/__next.learn/$d$subject/__PAGE__.txt
 * A static host (nginx, a CDN bucket) cannot map one to the other, so every
 * prefetch would 404 and navigation would fall back to a slower full fetch.
 * This script moves each nested file to the dotted name the router asks for.
 * It is idempotent and does nothing if a future Next.js already writes them flat.
 *
 *   node scripts/flatten-segment-files.mjs apps/web/out
 */
import { existsSync, readdirSync, renameSync, rmSync, statSync } from 'node:fs';
import { join, relative, sep } from 'node:path';

const root = process.argv[2];
if (!root || !existsSync(root)) {
  console.error('usage: node scripts/flatten-segment-files.mjs <export directory>');
  process.exit(2);
}

let moved = 0;

function filesUnder(dir) {
  const out = [];
  for (const name of readdirSync(dir)) {
    const full = join(dir, name);
    if (statSync(full).isDirectory()) out.push(...filesUnder(full));
    else out.push(full);
  }
  return out;
}

function walk(dir) {
  for (const name of readdirSync(dir)) {
    const full = join(dir, name);
    if (!statSync(full).isDirectory()) continue;
    if (name.startsWith('__next.')) {
      for (const file of filesUnder(full)) {
        const flat = join(dir, `${name}.${relative(full, file).split(sep).join('.')}`);
        if (!existsSync(flat)) {
          renameSync(file, flat);
          moved += 1;
        }
      }
      rmSync(full, { recursive: true, force: true });
    } else if (name !== '_next') {
      walk(full);
    }
  }
}

walk(root);
console.log(`flatten-segment-files: moved ${moved} segment file(s) in ${root}`);
