import { describe, expect, it } from 'vitest';
import { sceneSchema, checkScene } from '../src/schema';
import { addLast, createDynamicArray, getAt, grownCapacity, insertAt, removeAt, viewDynamicArray } from '../src/simulators/dynamicArray';
import { bucketIndex, createHashTable, get, javaStringHash, put, remove, spread } from '../src/simulators/hashTable';
import { createThreadRace, isBlocked, isFinished, stepThread } from '../src/simulators/threadRace';
import type { Frame } from '../src/simulators/types';

/** Every frame a simulator emits must be a scene the stage can draw. */
function expectValid(frames: Frame[]) {
  for (const frame of frames) {
    const parsed = sceneSchema.safeParse(frame.scene);
    expect(parsed.success, JSON.stringify(parsed.error?.issues)).toBe(true);
    expect(checkScene(frame.scene)).toEqual([]);
    expect(frame.caption.length).toBeGreaterThan(0);
  }
}

describe('dynamic array', () => {
  it('grows like java.util.ArrayList', () => {
    expect(grownCapacity(4, '1.5x')).toBe(6);
    expect(grownCapacity(10, '1.5x')).toBe(15);
    expect(grownCapacity(1, '1.5x')).toBe(2);
    expect(grownCapacity(4, '2x')).toBe(8);
  });

  it('appends without a resize while there is room', () => {
    let s = createDynamicArray({ initialCapacity: 4 });
    const t = addLast(s, 'a');
    s = t.state;
    expect(s.items).toEqual(['a']);
    expect(s.capacity).toBe(4);
    expect(t.frames).toHaveLength(1);
    expectValid(t.frames);
  });

  it('resizes, copies and then appends when full', () => {
    let s = createDynamicArray({ initialCapacity: 2 });
    s = addLast(s, 'a').state;
    s = addLast(s, 'b').state;
    const t = addLast(s, 'c');
    expect(t.state.capacity).toBe(3);
    expect(t.state.items).toEqual(['a', 'b', 'c']);
    expect(t.state.resizes).toBe(1);
    expect(t.state.copied).toBe(2);
    expect(t.frames).toHaveLength(3);
    expectValid(t.frames);
  });

  it('shifts right on insert and left on remove, counting the moves', () => {
    let s = createDynamicArray({ initialCapacity: 8 });
    for (const v of ['a', 'b', 'c', 'd']) s = addLast(s, v).state;
    const ins = insertAt(s, 1, 'x');
    expect(ins.state.items).toEqual(['a', 'x', 'b', 'c', 'd']);
    expect(ins.state.shifted).toBe(3);
    expectValid(ins.frames);
    const rem = removeAt(ins.state, 0);
    expect(rem.state.items).toEqual(['x', 'b', 'c', 'd']);
    expect(rem.state.shifted).toBe(7);
    expect(rem.state.capacity).toBe(8);
    expectValid(rem.frames);
  });

  it('never mutates the state it was given', () => {
    const s = addLast(createDynamicArray({ initialCapacity: 4 }), 'a').state;
    const snapshot = JSON.stringify(s);
    addLast(s, 'b');
    insertAt(s, 0, 'c');
    removeAt(s, 0);
    expect(JSON.stringify(s)).toBe(snapshot);
  });

  it('explains out-of-range reads and removal from an empty list', () => {
    const empty = createDynamicArray();
    expect(removeAt(empty, 0).state).toBe(empty);
    expect(getAt(empty, 3).frames[0]?.caption).toMatch(/IndexOutOfBounds/);
    expectValid([viewDynamicArray(empty)]);
  });

  it('stops at the drawable limit instead of growing forever', () => {
    let s = createDynamicArray({ initialCapacity: 16 });
    for (let i = 0; i < 40; i += 1) s = addLast(s, String(i)).state;
    expect(s.capacity).toBeLessThanOrEqual(24);
    expect(s.items.length).toBe(s.capacity);
  });
});

describe('hash table', () => {
  it('computes String.hashCode exactly as Java does', () => {
    expect(javaStringHash('')).toBe(0);
    expect(javaStringHash('a')).toBe(97);
    expect(javaStringHash('Aa')).toBe(2112);
    expect(javaStringHash('BB')).toBe(2112);
    expect(javaStringHash('hello')).toBe(99162322);
    // Overflows 32 bits and wraps negative, as in Java.
    expect(javaStringHash('polygenelubricants')).toBe(-2147483648);
  });

  it('spreads high bits into the index', () => {
    expect(spread(0x10000)).toBe(0x10001);
    expect(bucketIndex(spread(2112), 8)).toBe(2112 & 7);
  });

  it('chains colliding keys in insertion order and finds them again', () => {
    let s = createHashTable({ capacity: 8 });
    s = put(s, 'Aa', '1').state;
    const second = put(s, 'BB', '2');
    s = second.state;
    const chain = s.buckets[bucketIndex(spread(2112), 8)] ?? [];
    expect(chain.map((e) => e.key)).toEqual(['Aa', 'BB']);
    expect(second.frames.some((f) => /collision/.test(f.caption))).toBe(true);
    expectValid(second.frames);
    expect(get(s, 'BB').frames.at(-1)?.caption).toMatch(/2 comparisons/);
    expect(get(s, 'zz').frames.at(-1)?.caption).toMatch(/null/);
  });

  it('replaces the value of an existing key without changing size', () => {
    let s = put(createHashTable(), 'k', '1').state;
    s = put(s, 'k', '2').state;
    expect(s.size).toBe(1);
    expect(s.buckets.flat()[0]?.value).toBe('2');
  });

  it('doubles past the load factor and keeps every entry reachable', () => {
    let s = createHashTable({ capacity: 4, loadFactor: 0.75 });
    const keys = ['one', 'two', 'three', 'four', 'five'];
    let resized = false;
    for (const k of keys) {
      const t = put(s, k, k);
      resized ||= t.state.capacity > s.capacity;
      expectValid(t.frames);
      s = t.state;
    }
    expect(resized).toBe(true);
    expect(s.capacity).toBe(8);
    expect(s.size).toBe(5);
    for (const k of keys) {
      const index = bucketIndex(spread(javaStringHash(k)), s.capacity);
      expect(s.buckets[index]?.some((e) => e.key === k)).toBe(true);
    }
  });

  it('removes a key and leaves capacity alone', () => {
    let s = put(createHashTable(), 'k', '1').state;
    const t = remove(s, 'k');
    expect(t.state.size).toBe(0);
    expect(t.state.capacity).toBe(s.capacity);
    expectValid(t.frames);
    s = t.state;
    expect(remove(s, 'k').state).toBe(s);
  });
});

describe('thread race', () => {
  const run = (order: (0 | 1)[], locked = false) => {
    let s = createThreadRace(locked);
    for (const t of order) {
      const step = stepThread(s, t);
      expectValid(step.frames);
      s = step.state;
    }
    return s;
  };

  it('keeps both updates when the threads run one after the other', () => {
    const s = run([0, 0, 0, 1, 1, 1]);
    expect(isFinished(s)).toBe(true);
    expect(s.count).toBe(2);
  });

  it('loses an update when both threads read before either writes', () => {
    const s = run([0, 1, 0, 1, 0, 1]);
    expect(isFinished(s)).toBe(true);
    expect(s.count).toBe(1);
  });

  it('blocks the second thread while the lock is held, so no schedule loses an update', () => {
    let s = createThreadRace(true);
    s = stepThread(s, 0).state;
    expect(isBlocked(s, 1)).toBe(true);
    const blocked = stepThread(s, 1);
    expect(blocked.state).toBe(s);
    expect(blocked.frames[0]?.caption).toMatch(/blocked/);
    // Try the interleaving that broke the unlocked version.
    const done = run([0, 1, 0, 1, 0, 1, 0, 0, 1, 1, 1, 1, 1], true);
    expect(isFinished(done)).toBe(true);
    expect(done.count).toBe(2);
  });
});
