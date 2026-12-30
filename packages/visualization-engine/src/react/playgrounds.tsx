'use client';

/**
 * Playgrounds: a simulator plus the controls a learner uses to drive it.
 * The simulators are pure functions; these components only hold the current
 * state and play back the frames a transition returns.
 */
import { useCallback, useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import type { SimulatorId } from '../schema';
import { addLast, createDynamicArray, getAt, insertAt, removeAt, viewDynamicArray } from '../simulators/dynamicArray';
import { createHashTable, get, put, remove, viewHashTable } from '../simulators/hashTable';
import { createThreadRace, isBlocked, isDone, isFinished, nextOp, stepThread, viewThreadRace } from '../simulators/threadRace';
import type { Frame, SimulatorConfig } from '../simulators/types';
import { prefersReducedMotion } from './controls';
import { Stage } from './Stage';

const FRAME_MS = 1250;

/**
 * Plays a list of frames one after another. A new call interrupts the current
 * playback, so the learner is never locked out while an animation finishes.
 */
function useFramePlayback(initial: Frame) {
  const [frame, setFrame] = useState(initial);
  const timers = useRef<ReturnType<typeof setTimeout>[]>([]);
  const stop = useCallback(() => {
    timers.current.forEach(clearTimeout);
    timers.current = [];
  }, []);
  useEffect(() => stop, [stop]);

  const play = useCallback(
    (frames: Frame[]) => {
      stop();
      const last = frames[frames.length - 1];
      if (!last) return;
      if (prefersReducedMotion() || frames.length === 1) {
        setFrame(last);
        return;
      }
      setFrame(frames[0] as Frame);
      frames.slice(1).forEach((f, i) => {
        timers.current.push(setTimeout(() => setFrame(f), (i + 1) * FRAME_MS));
      });
    },
    [stop],
  );
  return { frame, play };
}

function Shell({ frame, children }: { frame: Frame; children: ReactNode }) {
  return (
    <div className="nxv-playground">
      <div className="nxv-playground-controls">{children}</div>
      <Stage
        scene={frame.scene}
        metrics={frame.metrics}
        footer={
          <p className="nxv-caption" aria-live="polite">
            {frame.caption}
          </p>
        }
      />
    </div>
  );
}

const SAMPLE_NAMES = ['Asha', 'Ben', 'Chen', 'Dev', 'Esi', 'Finn', 'Gia', 'Hugo', 'Ines', 'Jun', 'Kofi', 'Lena', 'Mira', 'Noor', 'Omar', 'Pia'];

function DynamicArrayPlayground({ config }: { config?: SimulatorConfig }) {
  const [state, setState] = useState(() => createDynamicArray(config));
  const { frame, play } = useFramePlayback(viewDynamicArray(state));
  const [value, setValue] = useState('');
  const [index, setIndex] = useState('0');
  const counter = useRef(0);

  const nextValue = () => {
    const typed = value.trim().slice(0, 8);
    if (typed) return typed;
    const name = SAMPLE_NAMES[counter.current % SAMPLE_NAMES.length] as string;
    counter.current += 1;
    return name;
  };
  const apply = (t: { state: typeof state; frames: Frame[] }) => {
    setState(t.state);
    play(t.frames);
    setValue('');
  };
  const at = Number.parseInt(index, 10) || 0;
  const onSubmit = (e: FormEvent) => {
    e.preventDefault();
    apply(addLast(state, nextValue()));
  };

  return (
    <Shell frame={frame}>
      <form className="nxv-form" onSubmit={onSubmit}>
        <label className="nxv-field">
          <span>Value</span>
          <input value={value} onChange={(e) => setValue(e.target.value)} placeholder="auto" maxLength={8} autoComplete="off" />
        </label>
        <button type="submit" className="nxv-btn is-primary">
          add(value)
        </button>
        <label className="nxv-field is-narrow">
          <span>Index</span>
          <input value={index} onChange={(e) => setIndex(e.target.value.replace(/\D/g, '').slice(0, 2))} inputMode="numeric" autoComplete="off" />
        </label>
        <button type="button" className="nxv-btn" onClick={() => apply(insertAt(state, at, nextValue()))}>
          add(index, value)
        </button>
        <button type="button" className="nxv-btn" onClick={() => apply(removeAt(state, at))}>
          remove(index)
        </button>
        <button type="button" className="nxv-btn" onClick={() => apply(getAt(state, at))}>
          get(index)
        </button>
        <button
          type="button"
          className="nxv-btn is-ghost"
          onClick={() => {
            counter.current = 0;
            const fresh = createDynamicArray(config);
            setState(fresh);
            play([viewDynamicArray(fresh)]);
          }}
        >
          Reset
        </button>
      </form>
    </Shell>
  );
}

const SAMPLE_KEYS = ['apple', 'melon', 'kiwi', 'grape', 'plum', 'fig', 'pear', 'lime', 'mango', 'peach', 'cherry', 'guava'];

function HashTablePlayground({ config }: { config?: SimulatorConfig }) {
  const [state, setState] = useState(() => createHashTable(config));
  const { frame, play } = useFramePlayback(viewHashTable(state));
  const [key, setKey] = useState('');
  const counter = useRef(0);

  const currentKey = (consume: boolean) => {
    const typed = key.trim().slice(0, 10);
    if (typed) return typed;
    const k = SAMPLE_KEYS[counter.current % SAMPLE_KEYS.length] as string;
    if (consume) counter.current += 1;
    return k;
  };
  const apply = (t: { state: typeof state; frames: Frame[] }) => {
    setState(t.state);
    play(t.frames);
  };

  return (
    <Shell frame={frame}>
      <form
        className="nxv-form"
        onSubmit={(e) => {
          e.preventDefault();
          const k = currentKey(true);
          apply(put(state, k, String(k.length)));
          setKey('');
        }}
      >
        <label className="nxv-field">
          <span>Key</span>
          <input value={key} onChange={(e) => setKey(e.target.value)} placeholder={SAMPLE_KEYS[counter.current % SAMPLE_KEYS.length]} maxLength={10} autoComplete="off" />
        </label>
        <button type="submit" className="nxv-btn is-primary">
          put(key, value)
        </button>
        <button type="button" className="nxv-btn" onClick={() => apply(get(state, currentKey(false)))}>
          get(key)
        </button>
        <button type="button" className="nxv-btn" onClick={() => apply(remove(state, currentKey(false)))}>
          remove(key)
        </button>
        <button
          type="button"
          className="nxv-btn is-ghost"
          onClick={() => {
            counter.current = 0;
            const fresh = createHashTable(config);
            setState(fresh);
            play([viewHashTable(fresh)]);
          }}
        >
          Reset
        </button>
      </form>
    </Shell>
  );
}

function ThreadRacePlayground() {
  const [state, setState] = useState(() => createThreadRace(false));
  const { frame, play } = useFramePlayback(viewThreadRace(state));
  const step = (t: 0 | 1) => {
    const next = stepThread(state, t);
    setState(next.state);
    play(next.frames);
  };
  const restart = (locked: boolean) => {
    const fresh = createThreadRace(locked);
    setState(fresh);
    play([viewThreadRace(fresh)]);
  };

  return (
    <Shell frame={frame}>
      <div className="nxv-form">
        {([0, 1] as const).map((t) => (
          <button key={t} type="button" className="nxv-btn is-primary" onClick={() => step(t)} disabled={isDone(state, t) || isBlocked(state, t)}>
            Thread-{t + 1}: {nextOp(state, t)}
          </button>
        ))}
        <label className="nxv-toggle">
          <input type="checkbox" checked={state.locked} onChange={(e) => restart(e.target.checked)} />
          <span>synchronized</span>
        </label>
        <button type="button" className="nxv-btn is-ghost" onClick={() => restart(state.locked)}>
          {isFinished(state) ? 'Run again' : 'Reset'}
        </button>
      </div>
    </Shell>
  );
}

/** Renders the simulator a lesson asked for. Unknown ids cannot reach here: the schema rejects them. */
export function Playground({ simulator, config }: { simulator: SimulatorId; config?: SimulatorConfig }) {
  switch (simulator) {
    case 'dynamic-array':
      return <DynamicArrayPlayground config={config} />;
    case 'hash-table':
      return <HashTablePlayground config={config} />;
    case 'thread-race':
      return <ThreadRacePlayground />;
  }
}
