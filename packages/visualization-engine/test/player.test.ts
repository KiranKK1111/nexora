import { describe, expect, it } from 'vitest';
import { createPlayer } from '../src/player';

/** A manual clock so autoplay can be tested without waiting. */
function fakeTimers() {
  let next = 1;
  const pending = new Map<number, { fn: () => void; ms: number }>();
  return {
    setTimeout: (fn: () => void, ms: number) => {
      pending.set(next, { fn, ms });
      return next++;
    },
    clearTimeout: (handle: unknown) => void pending.delete(handle as number),
    pending,
    fire() {
      const [id, entry] = [...pending][0] ?? [];
      if (id === undefined || !entry) return false;
      pending.delete(id);
      entry.fn();
      return true;
    },
  };
}

describe('player', () => {
  it('steps forward and back and clamps at both ends', () => {
    const p = createPlayer(3);
    p.prev();
    expect(p.getState().index).toBe(0);
    p.next();
    p.next();
    p.next();
    expect(p.getState().index).toBe(2);
    p.goTo(99);
    expect(p.getState().index).toBe(2);
    p.goTo(-4);
    expect(p.getState().index).toBe(0);
  });

  it('autoplays to the last step and then stops', () => {
    const t = fakeTimers();
    const p = createPlayer(3, t);
    p.play();
    expect(p.getState().playing).toBe(true);
    t.fire();
    expect(p.getState()).toMatchObject({ index: 1, playing: true });
    t.fire();
    expect(p.getState()).toMatchObject({ index: 2, playing: false });
    expect(t.pending.size).toBe(0);
  });

  it('pauses when the learner navigates by hand', () => {
    const t = fakeTimers();
    const p = createPlayer(5, t);
    p.play();
    p.next();
    expect(p.getState()).toMatchObject({ index: 1, playing: false });
    expect(t.pending.size).toBe(0);
  });

  it('restarts from the beginning when play is pressed on the last step', () => {
    const t = fakeTimers();
    const p = createPlayer(3, t);
    p.goTo(2);
    p.play();
    expect(p.getState()).toMatchObject({ index: 0, playing: true });
  });

  it('divides the dwell time by the speed', () => {
    const t = fakeTimers();
    const p = createPlayer(3, { ...t, dwell: () => 3000 });
    p.setSpeed(2);
    p.play();
    expect([...t.pending.values()][0]?.ms).toBe(1500);
  });

  it('notifies subscribers only on real changes and stops after destroy', () => {
    const t = fakeTimers();
    const p = createPlayer(3, t);
    let calls = 0;
    p.subscribe(() => (calls += 1));
    p.goTo(0);
    expect(calls).toBe(0);
    p.next();
    expect(calls).toBe(1);
    p.play();
    p.destroy();
    expect(t.pending.size).toBe(0);
    p.next();
    expect(calls).toBe(2);
    expect(p.getState().index).toBe(1);
  });
});
