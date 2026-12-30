/**
 * Step player — the playback state machine behind every walkthrough.
 *
 * Framework-free: it owns the current step, autoplay and speed, and notifies
 * subscribers. The React bindings wrap it with useSyncExternalStore; nothing
 * here touches the DOM, so it is trivially testable and safe to tear down.
 */

export interface PlayerState {
  /** Current step, 0-based. */
  index: number;
  count: number;
  playing: boolean;
  /** Playback speed multiplier: 0.5, 1, 1.5, 2. */
  speed: number;
}

export interface PlayerOptions {
  initialIndex?: number;
  /** How long step `index` should stay on screen at speed 1, in ms. */
  dwell?: (index: number) => number;
  /** Injected for tests. */
  setTimeout?: (fn: () => void, ms: number) => unknown;
  clearTimeout?: (handle: unknown) => void;
}

export interface Player {
  getState(): PlayerState;
  subscribe(listener: () => void): () => void;
  next(): void;
  prev(): void;
  goTo(index: number): void;
  play(): void;
  pause(): void;
  toggle(): void;
  /** Back to the first step, paused. */
  replay(): void;
  setSpeed(speed: number): void;
  /** Stops timers and drops listeners. The player must not be used afterwards. */
  destroy(): void;
}

export const PLAYER_SPEEDS = [0.5, 1, 1.5, 2] as const;
const DEFAULT_DWELL_MS = 3600;

export function createPlayer(count: number, options: PlayerOptions = {}): Player {
  const setTimer = options.setTimeout ?? ((fn, ms) => globalThis.setTimeout(fn, ms));
  const clearTimer = options.clearTimeout ?? ((h) => globalThis.clearTimeout(h as ReturnType<typeof setTimeout>));
  const dwell = options.dwell ?? (() => DEFAULT_DWELL_MS);
  const last = Math.max(0, count - 1);
  const clamp = (i: number) => Math.min(last, Math.max(0, Math.trunc(i)));

  let state: PlayerState = { index: clamp(options.initialIndex ?? 0), count, playing: false, speed: 1 };
  let timer: unknown = null;
  let destroyed = false;
  const listeners = new Set<() => void>();

  const stopTimer = () => {
    if (timer !== null) {
      clearTimer(timer);
      timer = null;
    }
  };

  const schedule = () => {
    stopTimer();
    if (!state.playing || destroyed) return;
    timer = setTimer(() => {
      timer = null;
      if (state.index >= last) set({ playing: false });
      else set({ index: state.index + 1, playing: state.index + 1 < last });
    }, dwell(state.index) / state.speed);
  };

  const set = (patch: Partial<PlayerState>) => {
    if (destroyed) return;
    const next = { ...state, ...patch };
    if (next.index === state.index && next.playing === state.playing && next.speed === state.speed) return;
    state = next;
    schedule();
    for (const listener of [...listeners]) listener();
  };

  return {
    getState: () => state,
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    // Manual navigation always pauses: the learner has taken control.
    next: () => set({ index: clamp(state.index + 1), playing: false }),
    prev: () => set({ index: clamp(state.index - 1), playing: false }),
    goTo: (index) => set({ index: clamp(index), playing: false }),
    play: () => {
      // Pressing play on the last step starts over rather than doing nothing.
      if (state.index >= last) set({ index: 0, playing: last > 0 });
      else set({ playing: true });
    },
    pause: () => set({ playing: false }),
    toggle() {
      if (state.playing) this.pause();
      else this.play();
    },
    replay: () => set({ index: 0, playing: false }),
    setSpeed: (speed) => set({ speed }),
    destroy() {
      destroyed = true;
      stopTimer();
      listeners.clear();
    },
  };
}
