/**
 * Dynamic array simulator — the mechanism behind Java's ArrayList, Python's
 * list, C++'s vector and friends. Language differences are configuration
 * (initial capacity, growth factor), not code.
 */
import type { Cell, CellRow, Metric } from '../schema';
import { numberOption, stringOption, type Frame, type SimulatorConfig, type Transition } from './types';

/** The stage shows at most this many cells in a row. */
export const DYNAMIC_ARRAY_MAX_CAPACITY = 24;

export interface DynamicArrayState {
  label: string;
  growth: '1.5x' | '2x';
  initialCapacity: number;
  capacity: number;
  items: string[];
  /** Totals since the last reset: they make the amortised cost visible. */
  resizes: number;
  copied: number;
  shifted: number;
}

export function createDynamicArray(config?: SimulatorConfig): DynamicArrayState {
  const initialCapacity = Math.trunc(numberOption(config, 'initialCapacity', 4, 1, 16));
  return {
    label: stringOption(config, 'label', 'backing array'),
    growth: stringOption(config, 'growth', '1.5x') === '2x' ? '2x' : '1.5x',
    initialCapacity,
    capacity: initialCapacity,
    items: [],
    resizes: 0,
    copied: 0,
    shifted: 0,
  };
}

export function grownCapacity(capacity: number, growth: DynamicArrayState['growth']): number {
  // 1.5x mirrors java.util.ArrayList: old + max(1, old >> 1).
  return growth === '2x' ? Math.max(1, capacity * 2) : capacity + Math.max(1, capacity >> 1);
}

function metrics(s: DynamicArrayState, highlight?: 'size' | 'capacity'): Metric[] {
  return [
    { label: 'size', value: String(s.items.length), tone: highlight === 'size' ? 'green' : undefined },
    { label: 'capacity', value: String(s.capacity), tone: highlight === 'capacity' ? 'amber' : undefined },
    { label: 'resizes', value: String(s.resizes) },
    { label: 'elements copied', value: String(s.copied) },
    { label: 'elements shifted', value: String(s.shifted) },
  ];
}

function row(s: DynamicArrayState, cellState: (index: number) => Cell | undefined, label = s.label): CellRow {
  const cells: Cell[] = [];
  for (let i = 0; i < s.capacity; i += 1) {
    const custom = cellState(i);
    if (custom !== undefined) cells.push(custom);
    else if (i < s.items.length) cells.push({ v: s.items[i] ?? '', state: 'filled' });
    else cells.push({ v: '', state: 'empty' });
  }
  return { label, cells, pointers: [{ at: s.items.length, label: 'size' }] };
}

export function viewDynamicArray(s: DynamicArrayState, caption?: string): Frame {
  const text =
    caption ??
    (s.items.length === 0
      ? `An empty list. ${s.capacity} slots are allocated and none is in use.`
      : `${s.items.length} of ${s.capacity} slots in use.`);
  return { scene: { kind: 'cells', rows: [row(s, () => undefined)] }, caption: text, metrics: metrics(s) };
}

/** Grows the array if it is full. Returns the frames that show the resize. */
function ensureRoom(s: DynamicArrayState): Transition<DynamicArrayState> {
  if (s.items.length < s.capacity) return { state: s, frames: [] };
  const capacity = grownCapacity(s.capacity, s.growth);
  if (capacity > DYNAMIC_ARRAY_MAX_CAPACITY) return { state: s, frames: [] };

  const grown: DynamicArrayState = { ...s, capacity, resizes: s.resizes + 1, copied: s.copied + s.items.length };
  const oldRow = (dim: boolean): CellRow => ({
    label: 'old array',
    dim,
    cells: s.items.map((v) => ({ v, state: dim ? 'dim' : 'filled' })),
    caption: dim ? 'no longer referenced — eligible for garbage collection' : undefined,
  });
  const emptyNew: CellRow = { label: 'new array', cells: Array.from({ length: capacity }, () => ({ v: '', state: 'empty' as const })) };
  const copiedNew: CellRow = {
    label: 'new array',
    cells: Array.from({ length: capacity }, (_, i) => (i < s.items.length ? { v: s.items[i] ?? '', state: 'moved' as const } : { v: '', state: 'empty' as const })),
    pointers: [{ at: s.items.length, label: 'size' }],
  };
  const rule = s.growth === '2x' ? `${s.capacity} × 2` : `${s.capacity} + ${Math.max(1, s.capacity >> 1)}`;
  return {
    state: grown,
    frames: [
      {
        scene: { kind: 'cells', rows: [oldRow(false), emptyNew] },
        caption: `The array is full. Allocate a new one with capacity ${rule} = ${capacity}.`,
        metrics: metrics({ ...s, capacity }, 'capacity'),
      },
      {
        scene: { kind: 'cells', rows: [oldRow(true), copiedNew] },
        caption: `Copy all ${s.items.length} element${s.items.length === 1 ? '' : 's'} into the new array, in order.`,
        metrics: metrics(grown, 'capacity'),
      },
    ],
  };
}

const full = (s: DynamicArrayState): Transition<DynamicArrayState> => ({
  state: s,
  frames: [viewDynamicArray(s, `This playground stops at ${DYNAMIC_ARRAY_MAX_CAPACITY} slots. Remove something or reset.`)],
});

/** Appends at the end: one write, plus a resize when the array is full. */
export function addLast(s: DynamicArrayState, value: string): Transition<DynamicArrayState> {
  const grown = ensureRoom(s);
  if (grown.state.items.length >= grown.state.capacity) return full(s);
  const index = grown.state.items.length;
  const state: DynamicArrayState = { ...grown.state, items: [...grown.state.items, value] };
  return {
    state,
    frames: [
      ...grown.frames,
      {
        scene: { kind: 'cells', rows: [row(state, (i) => (i === index ? { v: value, state: 'new' } : undefined))] },
        caption: `Write "${value}" at index ${index}, then size becomes ${state.items.length}. No other element moved.`,
        metrics: metrics(state, 'size'),
      },
    ],
  };
}

/** Inserts at an index: everything from that index onward shifts right first. */
export function insertAt(s: DynamicArrayState, index: number, value: string): Transition<DynamicArrayState> {
  const at = Math.min(s.items.length, Math.max(0, Math.trunc(index)));
  if (at === s.items.length) return addLast(s, value);
  const grown = ensureRoom(s);
  if (grown.state.items.length >= grown.state.capacity) return full(s);
  const base = grown.state;
  const moved = base.items.length - at;
  const shiftedItems = [...base.items.slice(0, at), '', ...base.items.slice(at)];
  const afterShift: DynamicArrayState = { ...base, items: shiftedItems, shifted: base.shifted + moved };
  const state: DynamicArrayState = { ...afterShift, items: [...base.items.slice(0, at), value, ...base.items.slice(at)] };
  return {
    state,
    frames: [
      ...grown.frames,
      {
        scene: {
          kind: 'cells',
          rows: [row(afterShift, (i) => (i === at ? { v: '', state: 'active' } : i > at && i < shiftedItems.length ? { v: shiftedItems[i] ?? '', state: 'moved' } : undefined))],
        },
        caption: `Make room at index ${at}: shift ${moved} element${moved === 1 ? '' : 's'} one slot to the right.`,
        metrics: metrics(afterShift),
      },
      {
        scene: { kind: 'cells', rows: [row(state, (i) => (i === at ? { v: value, state: 'new' } : undefined))] },
        caption: `Write "${value}" into the gap at index ${at}. Size becomes ${state.items.length}.`,
        metrics: metrics(state, 'size'),
      },
    ],
  };
}

/** Removes at an index: everything after it shifts left to close the gap. */
export function removeAt(s: DynamicArrayState, index: number): Transition<DynamicArrayState> {
  if (s.items.length === 0) return { state: s, frames: [viewDynamicArray(s, 'The list is empty: there is nothing to remove.')] };
  const at = Math.min(s.items.length - 1, Math.max(0, Math.trunc(index)));
  const removed = s.items[at] ?? '';
  const moved = s.items.length - 1 - at;
  const state: DynamicArrayState = { ...s, items: s.items.filter((_, i) => i !== at), shifted: s.shifted + moved };
  return {
    state,
    frames: [
      {
        scene: { kind: 'cells', rows: [row(s, (i) => (i === at ? { v: removed, state: 'removed' } : undefined))] },
        caption: `Remove "${removed}" from index ${at}. A list cannot have a hole, so the gap must be closed.`,
        metrics: metrics(s),
      },
      {
        scene: { kind: 'cells', rows: [row(state, (i) => (i >= at && i < state.items.length ? { v: state.items[i] ?? '', state: 'moved' } : undefined))] },
        caption:
          moved === 0
            ? 'It was the last element, so nothing has to move. Size drops by one; capacity stays the same.'
            : `Shift ${moved} element${moved === 1 ? '' : 's'} one slot to the left. Size drops by one; capacity stays the same.`,
        metrics: metrics(state, 'size'),
      },
    ],
  };
}

/** Reads by index: a single step, whatever the size. */
export function getAt(s: DynamicArrayState, index: number): Transition<DynamicArrayState> {
  const at = Math.trunc(index);
  if (at < 0 || at >= s.items.length) {
    return {
      state: s,
      frames: [viewDynamicArray(s, `Index ${at} is outside 0…${s.items.length - 1}: this throws IndexOutOfBoundsException, even if the capacity is larger.`)],
    };
  }
  return {
    state: s,
    frames: [
      {
        scene: { kind: 'cells', rows: [row(s, (i) => (i === at ? { v: s.items[i] ?? '', state: 'found' } : undefined))] },
        caption: `get(${at}) jumps straight to slot ${at} and returns "${s.items[at]}". One step, however long the list is.`,
        metrics: metrics(s),
      },
    ],
  };
}
