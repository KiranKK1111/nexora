import type { Metric, Scene } from '../schema';

/** One picture in a simulator's animation, with the sentence that explains it. */
export interface Frame {
  scene: Scene;
  caption: string;
  metrics?: Metric[];
}

/**
 * The result of one learner action: the new state, plus the frames that show
 * how the structure got there. The last frame always matches the new state.
 */
export interface Transition<S> {
  state: S;
  frames: Frame[];
}

export type SimulatorConfig = Record<string, string | number | boolean> | undefined;

export function numberOption(config: SimulatorConfig, key: string, fallback: number, min: number, max: number): number {
  const raw = config?.[key];
  const n = typeof raw === 'number' ? raw : typeof raw === 'string' ? Number(raw) : NaN;
  return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : fallback;
}

export function stringOption(config: SimulatorConfig, key: string, fallback: string): string {
  const raw = config?.[key];
  return typeof raw === 'string' && raw.trim() ? raw : fallback;
}
