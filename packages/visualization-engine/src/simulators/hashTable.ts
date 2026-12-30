/**
 * Hash table simulator — separate chaining with power-of-two tables, as in
 * java.util.HashMap: hash → spread → index = hash & (capacity - 1), append on
 * collision, double and redistribute past the load factor.
 */
import type { Bucket, BucketEntry, Metric } from '../schema';
import { numberOption, type Frame, type SimulatorConfig, type Transition } from './types';

export const HASH_TABLE_MAX_CAPACITY = 32;
/** A chain longer than this cannot be drawn in one bucket row. */
export const HASH_TABLE_MAX_CHAIN = 8;

interface Entry {
  key: string;
  value: string;
  hash: number;
}

export interface HashTableState {
  capacity: number;
  loadFactor: number;
  buckets: Entry[][];
  size: number;
  resizes: number;
}

/** Java's String.hashCode: s[0]*31^(n-1) + … + s[n-1], in 32-bit signed arithmetic. */
export function javaStringHash(key: string): number {
  let h = 0;
  for (let i = 0; i < key.length; i += 1) h = (Math.imul(31, h) + key.charCodeAt(i)) | 0;
  return h;
}

/** HashMap's spreader: fold the high bits into the low ones, because only the low bits pick the bucket. */
export function spread(hash: number): number {
  return (hash ^ (hash >>> 16)) | 0;
}

export const bucketIndex = (hash: number, capacity: number) => hash & (capacity - 1);

function powerOfTwo(n: number): number {
  let p = 1;
  while (p < n) p *= 2;
  return p;
}

export function createHashTable(config?: SimulatorConfig): HashTableState {
  const capacity = powerOfTwo(Math.trunc(numberOption(config, 'capacity', 8, 2, 16)));
  return {
    capacity,
    loadFactor: numberOption(config, 'loadFactor', 0.75, 0.25, 1),
    buckets: Array.from({ length: capacity }, () => []),
    size: 0,
    resizes: 0,
  };
}

const threshold = (s: HashTableState) => Math.floor(s.capacity * s.loadFactor);

function metrics(s: HashTableState, tone?: 'size' | 'capacity'): Metric[] {
  const longest = Math.max(0, ...s.buckets.map((b) => b.length));
  return [
    { label: 'size', value: String(s.size), tone: tone === 'size' ? 'green' : undefined },
    { label: 'capacity', value: String(s.capacity), tone: tone === 'capacity' ? 'amber' : undefined },
    { label: 'resize above', value: String(threshold(s)) },
    { label: 'longest chain', value: String(longest), tone: longest > 2 ? 'amber' : undefined },
    { label: 'resizes', value: String(s.resizes) },
  ];
}

type Marks = Map<string, BucketEntry['state']>;

function scene(s: HashTableState, active: number | null, marks: Marks = new Map(), caption?: string) {
  const buckets: Bucket[] = s.buckets.map((chain, i) => ({
    state: active === null ? 'idle' : i === active ? 'active' : 'dim',
    entries: chain.map((e) => ({ k: e.key, v: e.value, state: marks.get(e.key) ?? 'filled' })),
  }));
  return { kind: 'buckets' as const, buckets, caption };
}

export function viewHashTable(s: HashTableState, caption?: string): Frame {
  return {
    scene: scene(s, null),
    caption: caption ?? (s.size === 0 ? `An empty table with ${s.capacity} buckets.` : `${s.size} entr${s.size === 1 ? 'y' : 'ies'} in ${s.capacity} buckets.`),
    metrics: metrics(s),
  };
}

function locate(s: HashTableState, key: string) {
  const raw = javaStringHash(key);
  const hash = spread(raw);
  const index = bucketIndex(hash, s.capacity);
  return { raw, hash, index, chain: s.buckets[index] ?? [] };
}

function hashFrame(s: HashTableState, key: string): Frame {
  const { raw, hash, index } = locate(s, key);
  return {
    scene: scene(s, index, new Map(), `index = hash & (capacity − 1) = ${hash} & ${s.capacity - 1} = ${index}`),
    caption: `"${key}".hashCode() is ${raw}. After spreading the high bits it is ${hash}; the low bits select bucket ${index}.`,
    metrics: metrics(s),
  };
}

function resize(s: HashTableState): Transition<HashTableState> {
  const capacity = s.capacity * 2;
  if (s.size <= threshold(s) || capacity > HASH_TABLE_MAX_CAPACITY) return { state: s, frames: [] };
  const buckets: Entry[][] = Array.from({ length: capacity }, () => []);
  // Walking old buckets in order keeps each chain's relative order, as HashMap's split does.
  for (const chain of s.buckets) for (const e of chain) buckets[bucketIndex(e.hash, capacity)]?.push(e);
  const state: HashTableState = { ...s, capacity, buckets, resizes: s.resizes + 1 };
  const moved: Marks = new Map();
  s.buckets.forEach((chain, i) => chain.forEach((e) => bucketIndex(e.hash, capacity) !== i && moved.set(e.key, 'moved')));
  return {
    state,
    frames: [
      {
        scene: scene(s, null, new Map(), `${s.size} entries > ${threshold(s)} (capacity ${s.capacity} × load factor ${s.loadFactor})`),
        caption: `The table is past its load factor. Chains would keep getting longer, so it doubles to ${capacity} buckets.`,
        metrics: metrics(s, 'capacity'),
      },
      {
        scene: scene(state, null, moved),
        caption: `Every entry is re-indexed with the new capacity. One more hash bit now counts, so each entry either stays put or moves exactly ${s.capacity} buckets along.`,
        metrics: metrics(state, 'capacity'),
      },
    ],
  };
}

export function put(s: HashTableState, key: string, value: string): Transition<HashTableState> {
  const { hash, index, chain } = locate(s, key);
  const frames: Frame[] = [hashFrame(s, key)];
  const existing = chain.findIndex((e) => e.key === key);

  if (chain.length > 0) {
    const compared: Marks = new Map(chain.slice(0, existing === -1 ? chain.length : existing + 1).map((e) => [e.key, 'compare']));
    frames.push({
      scene: scene(s, index, compared),
      caption:
        existing === -1
          ? `Bucket ${index} already holds ${chain.length} entr${chain.length === 1 ? 'y' : 'ies'}: a collision. Each one is compared with equals() — none matches.`
          : `Bucket ${index} is not empty. Walk the chain comparing keys with equals() until "${key}" is found.`,
      metrics: metrics(s),
    });
  }

  if (existing !== -1) {
    const buckets = s.buckets.map((c, i) => (i === index ? c.map((e) => (e.key === key ? { ...e, value } : e)) : c));
    const state: HashTableState = { ...s, buckets };
    frames.push({
      scene: scene(state, index, new Map([[key, 'found']])),
      caption: `The key already exists, so its value is replaced with "${value}". Size does not change.`,
      metrics: metrics(state),
    });
    return { state, frames };
  }

  if (chain.length >= HASH_TABLE_MAX_CHAIN) {
    return { state: s, frames: [...frames, viewHashTable(s, `Bucket ${index} is as long as this playground can draw. Remove an entry or reset.`)] };
  }

  const buckets = s.buckets.map((c, i) => (i === index ? [...c, { key, value, hash }] : c));
  const added: HashTableState = { ...s, buckets, size: s.size + 1 };
  frames.push({
    scene: scene(added, index, new Map([[key, 'new']])),
    caption: chain.length === 0 ? `Bucket ${index} was empty: the entry goes straight in.` : `The new entry is linked at the end of the chain in bucket ${index}.`,
    metrics: metrics(added, 'size'),
  });
  const grown = resize(added);
  return { state: grown.state, frames: [...frames, ...grown.frames] };
}

export function get(s: HashTableState, key: string): Transition<HashTableState> {
  const { index, chain } = locate(s, key);
  const frames: Frame[] = [hashFrame(s, key)];
  const at = chain.findIndex((e) => e.key === key);
  if (at === -1) {
    frames.push({
      scene: scene(s, index, new Map(chain.map((e) => [e.key, 'compare']))),
      caption: chain.length === 0 ? `Bucket ${index} is empty, so get returns null — without looking at any other bucket.` : `None of the ${chain.length} entr${chain.length === 1 ? 'y' : 'ies'} in bucket ${index} equals "${key}": get returns null.`,
      metrics: metrics(s),
    });
  } else {
    const marks: Marks = new Map(chain.slice(0, at).map((e) => [e.key, 'compare']));
    marks.set(key, 'found');
    frames.push({
      scene: scene(s, index, marks),
      caption: `Found after ${at + 1} comparison${at === 0 ? '' : 's'}: get returns "${chain[at]?.value}". Only this one bucket was searched.`,
      metrics: metrics(s),
    });
  }
  return { state: s, frames };
}

export function remove(s: HashTableState, key: string): Transition<HashTableState> {
  const { index, chain } = locate(s, key);
  const frames: Frame[] = [hashFrame(s, key)];
  if (!chain.some((e) => e.key === key)) {
    frames.push({ scene: scene(s, index), caption: `"${key}" is not in bucket ${index}, so there is nothing to remove.`, metrics: metrics(s) });
    return { state: s, frames };
  }
  frames.push({ scene: scene(s, index, new Map([[key, 'removed']])), caption: `Found in bucket ${index}. Unlink it from the chain.`, metrics: metrics(s) });
  const buckets = s.buckets.map((c, i) => (i === index ? c.filter((e) => e.key !== key) : c));
  const state: HashTableState = { ...s, buckets, size: s.size - 1 };
  frames.push({ scene: scene(state, index), caption: 'Removed. The table never shrinks: capacity stays the same.', metrics: metrics(state, 'size') });
  return { state, frames };
}
