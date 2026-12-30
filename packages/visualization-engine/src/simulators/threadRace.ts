/**
 * Thread race simulator — two threads each run `count++` once.
 * The learner is the scheduler: they choose which thread takes the next step,
 * so they can produce the lost update themselves, then switch on a lock and
 * find that no schedule can break it.
 */
import type { Lane, LaneState, Metric } from '../schema';
import type { Frame, Transition } from './types';

type ThreadIndex = 0 | 1;

interface ThreadState {
  /** Program counter into the step list for the current mode. */
  pc: number;
  /** The thread's private copy of the value it read. */
  local: number | null;
}

export interface ThreadRaceState {
  count: number;
  locked: boolean;
  lockOwner: ThreadIndex | null;
  threads: [ThreadState, ThreadState];
  lastNote: [string, string];
}

type Op = 'acquire' | 'read' | 'add' | 'write' | 'release';
const PLAIN: Op[] = ['read', 'add', 'write'];
const LOCKED: Op[] = ['acquire', 'read', 'add', 'write', 'release'];
const ops = (s: ThreadRaceState) => (s.locked ? LOCKED : PLAIN);
const NAMES = ['Thread-1', 'Thread-2'] as const;
const IDS = ['t1', 't2'] as const;

export function createThreadRace(locked = false): ThreadRaceState {
  return {
    count: 0,
    locked,
    lockOwner: null,
    threads: [
      { pc: 0, local: null },
      { pc: 0, local: null },
    ],
    lastNote: ['ready to run count++', 'ready to run count++'],
  };
}

export const isDone = (s: ThreadRaceState, t: ThreadIndex) => s.threads[t].pc >= ops(s).length;
export const isFinished = (s: ThreadRaceState) => isDone(s, 0) && isDone(s, 1);

/** A thread that needs the lock while the other holds it cannot make progress. */
export function isBlocked(s: ThreadRaceState, t: ThreadIndex): boolean {
  return s.locked && !isDone(s, t) && ops(s)[s.threads[t].pc] === 'acquire' && s.lockOwner !== null && s.lockOwner !== t;
}

/** What pressing "step" for this thread would do next — shown on the button. */
export function nextOp(s: ThreadRaceState, t: ThreadIndex): string {
  if (isDone(s, t)) return 'finished';
  if (isBlocked(s, t)) return 'blocked';
  const op = ops(s)[s.threads[t].pc];
  const local = s.threads[t].local;
  switch (op) {
    case 'acquire':
      return 'acquire the lock';
    case 'read':
      return 'read count';
    case 'add':
      return `add 1 (${local} + 1)`;
    case 'write':
      return `write ${local} to count`;
    default:
      return 'release the lock';
  }
}

function laneState(s: ThreadRaceState, t: ThreadIndex, running: ThreadIndex | null): LaneState {
  if (isDone(s, t)) return 'terminated';
  if (isBlocked(s, t)) return 'blocked';
  return running === t ? 'running' : 'runnable';
}

function frame(s: ThreadRaceState, caption: string, running: ThreadIndex | null, countChanged = false): Frame {
  const lanes: Lane[] = ([0, 1] as const).map((t) => ({
    id: IDS[t],
    label: NAMES[t],
    state: laneState(s, t, running),
    note: s.lastNote[t],
    locals: [{ name: 'tmp', value: s.threads[t].local === null ? '—' : String(s.threads[t].local), state: running === t ? 'changed' : 'idle' }],
  }));
  const finished = isFinished(s);
  const metrics: Metric[] = [
    { label: 'count', value: String(s.count), tone: finished ? (s.count === 2 ? 'green' : 'rose') : undefined },
    { label: 'expected at the end', value: '2' },
    { label: 'lock', value: s.locked ? 'on' : 'off', tone: s.locked ? 'green' : undefined },
  ];
  return {
    scene: {
      kind: 'lanes',
      lanes,
      shared: [{ name: 'count', type: 'int', value: String(s.count), state: countChanged ? 'changed' : 'idle' }],
      lock: s.locked
        ? {
            label: 'lock on the counter',
            owner: s.lockOwner === null ? undefined : IDS[s.lockOwner],
            waiting: ([0, 1] as const).filter((t) => isBlocked(s, t)).map((t) => IDS[t]),
          }
        : undefined,
    },
    caption,
    metrics,
  };
}

export function viewThreadRace(s: ThreadRaceState): Frame {
  if (isFinished(s)) {
    return frame(
      s,
      s.count === 2
        ? 'Both increments were kept: count is 2.'
        : 'Both threads ran count++, yet count is 1. One update was overwritten — a lost update.',
      null,
    );
  }
  return frame(
    s,
    s.locked
      ? 'With the lock on, a thread must acquire it before touching count. Try to break it: you cannot.'
      : 'count++ is three steps: read, add, write. Step the threads in any order — try to lose an update.',
    null,
  );
}

/** Advances one thread by one step. A blocked or finished thread does not move. */
export function stepThread(s: ThreadRaceState, t: ThreadIndex): Transition<ThreadRaceState> {
  if (isDone(s, t)) return { state: s, frames: [frame(s, `${NAMES[t]} has already finished.`, null)] };
  if (isBlocked(s, t)) {
    const other = (1 - t) as ThreadIndex;
    return { state: s, frames: [frame(s, `${NAMES[t]} is blocked: ${NAMES[other]} holds the lock. It can only wait.`, null)] };
  }

  const op = ops(s)[s.threads[t].pc] as Op;
  const threads: [ThreadState, ThreadState] = [{ ...s.threads[0] }, { ...s.threads[1] }];
  const me = threads[t];
  const lastNote: [string, string] = [...s.lastNote];
  let { count, lockOwner } = s;
  let caption = '';
  let countChanged = false;

  if (op === 'acquire') {
    lockOwner = t;
    lastNote[t] = 'holds the lock';
    caption = `${NAMES[t]} acquires the lock. Until it is released, the other thread cannot enter.`;
  } else if (op === 'read') {
    me.local = count;
    lastNote[t] = `read count → ${count}`;
    caption = `${NAMES[t]} copies count (${count}) into its own working memory. The shared variable is untouched.`;
  } else if (op === 'add') {
    me.local = (me.local ?? 0) + 1;
    lastNote[t] = `computed ${me.local}`;
    caption = `${NAMES[t]} adds 1 to its private copy: ${me.local}. count itself is still ${count}.`;
  } else if (op === 'write') {
    const stale = (me.local ?? 0) <= count;
    count = me.local ?? 0;
    countChanged = true;
    lastNote[t] = `wrote ${count}`;
    caption = stale
      ? `${NAMES[t]} writes ${count} — computed from a value read before the other thread's write. That update is overwritten.`
      : `${NAMES[t]} writes ${count} back to the shared variable.`;
  } else {
    lockOwner = null;
    lastNote[t] = 'released the lock';
    caption = `${NAMES[t]} releases the lock. A waiting thread may now acquire it.`;
  }
  me.pc += 1;

  const state: ThreadRaceState = { ...s, count, lockOwner, threads, lastNote };
  if (isDone(state, t)) lastNote[t] = `${lastNote[t]} · done`;
  const frames = [frame(state, caption, t, countChanged)];
  if (isFinished(state)) frames.push(viewThreadRace(state));
  return { state, frames };
}
