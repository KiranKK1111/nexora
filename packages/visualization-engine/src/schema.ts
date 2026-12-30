/**
 * Scene model — the declarative description of one frame of a visualization.
 *
 * Lessons never draw anything themselves. A lesson step carries a `scene`
 * object; the stage renders it and animates the difference from the previous
 * scene. Everything here is plain data so that it can live in curriculum
 * files, be validated at build time and be reused by any subject.
 */
import { z } from 'zod';

export const toneSchema = z.enum(['neutral', 'blue', 'cyan', 'green', 'amber', 'rose', 'violet']);
export type Tone = z.infer<typeof toneSchema>;

const id = z.string().regex(/^[a-zA-Z][\w-]*$/, 'ids start with a letter and use letters, digits, _ or -');
const text = z.string().min(1);

/* ───────────────────────── flow: boxes and arrows ───────────────────────── */

export const flowNodeSchema = z.strictObject({
  id,
  /** The name under the shape. May be empty for a tile that only shows a value. */
  label: z.string(),
  sub: z.string().optional(),
  /** Grid position. Columns run left→right, rows top→bottom; halves are allowed. */
  col: z.number().min(0).max(12),
  row: z.number().min(0).max(12),
  tone: toneSchema.optional(),
  state: z.enum(['idle', 'active', 'done', 'dim', 'error']).optional(),
  /** What the node is drawn as: a block (the default), a store (a cylinder) or a tile (a low block that holds a value). Guessed from the label when absent. */
  shape: z.enum(['block', 'store', 'file', 'tile']).optional(),
  /** A few characters written on top of the shape in place of its icon: a value held in a tile. */
  face: z.string().optional(),
  /** The icon on the shape. Guessed from the label when absent. */
  icon: z.enum(['box', 'file', 'gear', 'chip', 'database', 'globe', 'terminal', 'shield', 'book', 'play']).optional(),
});
export type FlowNode = z.infer<typeof flowNodeSchema>;

export const flowEdgeSchema = z.strictObject({
  from: id,
  to: id,
  label: z.string().optional(),
  /** `flow` draws moving dashes along the edge: "something is travelling here now". */
  state: z.enum(['idle', 'active', 'flow', 'done', 'error']).optional(),
  dashed: z.boolean().optional(),
});
export type FlowEdge = z.infer<typeof flowEdgeSchema>;

export const flowGroupSchema = z.strictObject({
  label: text,
  nodes: z.array(id).min(1),
  tone: toneSchema.optional(),
});
export type FlowGroup = z.infer<typeof flowGroupSchema>;

export const flowSceneSchema = z.strictObject({
  kind: z.literal('flow'),
  nodes: z.array(flowNodeSchema).min(1).max(24),
  edges: z.array(flowEdgeSchema).max(40).optional(),
  groups: z.array(flowGroupSchema).max(6).optional(),
  /** How closely nodes stand, from 0.75 (packed) to 1 (the default). For rows of value tiles. */
  pitch: z.number().min(0.75).max(1).optional(),
});
export type FlowScene = z.infer<typeof flowSceneSchema>;

/* ───────────────────────── memory: stack and heap ───────────────────────── */

const slotState = z.enum(['idle', 'new', 'changed', 'active', 'dim']);

export const memorySlotSchema = z.strictObject({
  name: text,
  type: z.string().optional(),
  /** A literal value. Use `ref` instead when the slot holds a reference. */
  value: z.string().optional(),
  /** Id of the heap object this slot points at. */
  ref: id.optional(),
  state: slotState.optional(),
});
export type MemorySlot = z.infer<typeof memorySlotSchema>;

export const stackFrameSchema = z.strictObject({
  /** Frame title, usually the method: `main()`. */
  frame: text,
  vars: z.array(memorySlotSchema).max(8),
  state: z.enum(['idle', 'active', 'new', 'dim']).optional(),
});
export type StackFrame = z.infer<typeof stackFrameSchema>;

export const heapCellSchema = z.union([
  z.string(),
  z.strictObject({ v: z.string(), ref: id.optional(), state: slotState.optional() }),
]);
export type HeapCell = z.infer<typeof heapCellSchema>;

export const heapObjectSchema = z.strictObject({
  id,
  /** Type label shown in the header: `String`, `int[]`, `Student`. */
  type: text,
  /** For value-like objects (a String, an Integer): the single value shown. */
  value: z.string().optional(),
  fields: z.array(memorySlotSchema).max(8).optional(),
  /** For arrays: the element cells. */
  cells: z.array(heapCellSchema).max(12).optional(),
  /** Where the object lives. `pool` is the string constant pool, `static` is class-level storage. */
  region: z.enum(['heap', 'pool', 'static']).optional(),
  state: z.enum(['idle', 'new', 'changed', 'active', 'garbage', 'dim']).optional(),
  note: z.string().optional(),
});
export type HeapObject = z.infer<typeof heapObjectSchema>;

export const memorySceneSchema = z.strictObject({
  kind: z.literal('memory'),
  /** Bottom of the stack first: `main()` is index 0, the current method is last. */
  stack: z.array(stackFrameSchema).max(5),
  heap: z.array(heapObjectSchema).max(8).optional(),
});
export type MemoryScene = z.infer<typeof memorySceneSchema>;

/* ───────────────────────── cells: arrays and lists ───────────────────────── */

export const cellStateSchema = z.enum([
  'empty',
  'filled',
  'active',
  'new',
  'moved',
  'removed',
  'compare',
  'found',
  'dim',
]);
export type CellState = z.infer<typeof cellStateSchema>;

export const cellSchema = z.union([
  z.string(),
  z.strictObject({ v: z.string(), state: cellStateSchema.optional(), sub: z.string().optional() }),
]);
export type Cell = z.infer<typeof cellSchema>;

export const cellRowSchema = z.strictObject({
  label: z.string().optional(),
  cells: z.array(cellSchema).max(24),
  /** Show 0-based indices under the cells. Defaults to true. */
  indices: z.boolean().optional(),
  /** Draw arrows between neighbouring cells (linked structures). */
  linked: z.boolean().optional(),
  pointers: z
    .array(z.strictObject({ at: z.number().int().min(0), label: text, tone: toneSchema.optional() }))
    .max(4)
    .optional(),
  caption: z.string().optional(),
  dim: z.boolean().optional(),
});
export type CellRow = z.infer<typeof cellRowSchema>;

export const cellsSceneSchema = z.strictObject({
  kind: z.literal('cells'),
  rows: z.array(cellRowSchema).min(1).max(4),
});
export type CellsScene = z.infer<typeof cellsSceneSchema>;

/* ───────────────────────── buckets: hash tables ───────────────────────── */

export const bucketEntrySchema = z.strictObject({
  k: text,
  v: z.string().optional(),
  state: cellStateSchema.optional(),
});
export type BucketEntry = z.infer<typeof bucketEntrySchema>;

export const bucketSchema = z.strictObject({
  entries: z.array(bucketEntrySchema).max(8),
  state: z.enum(['idle', 'active', 'dim']).optional(),
});
export type Bucket = z.infer<typeof bucketSchema>;

export const bucketsSceneSchema = z.strictObject({
  kind: z.literal('buckets'),
  buckets: z.array(bucketSchema).min(1).max(32),
  caption: z.string().optional(),
});
export type BucketsScene = z.infer<typeof bucketsSceneSchema>;

/* ───────────────────────── lanes: threads ───────────────────────── */

export const laneStateSchema = z.enum([
  'new',
  'runnable',
  'running',
  'blocked',
  'waiting',
  'timed-waiting',
  'terminated',
]);
export type LaneState = z.infer<typeof laneStateSchema>;

export const laneSchema = z.strictObject({
  id,
  label: text,
  state: laneStateSchema,
  /** What this thread is doing right now, in a few words. */
  note: z.string().optional(),
  locals: z.array(memorySlotSchema).max(4).optional(),
});
export type Lane = z.infer<typeof laneSchema>;

export const lanesSceneSchema = z.strictObject({
  kind: z.literal('lanes'),
  lanes: z.array(laneSchema).min(1).max(6),
  /** Memory every thread can see. */
  shared: z.array(memorySlotSchema).max(4).optional(),
  lock: z
    .strictObject({ label: text, owner: id.optional(), waiting: z.array(id).optional() })
    .optional(),
});
export type LanesScene = z.infer<typeof lanesSceneSchema>;

/* ───────────────────────── union ───────────────────────── */

export const sceneSchema = z.discriminatedUnion('kind', [
  flowSceneSchema,
  memorySceneSchema,
  cellsSceneSchema,
  bucketsSceneSchema,
  lanesSceneSchema,
]);
export type Scene = z.infer<typeof sceneSchema>;
export type SceneKind = Scene['kind'];

export const metricSchema = z.strictObject({
  label: text,
  value: z.string(),
  tone: toneSchema.optional(),
});
export type Metric = z.infer<typeof metricSchema>;

/** Names of the interactive simulators the engine ships. */
export const simulatorIdSchema = z.enum(['dynamic-array', 'hash-table', 'thread-race']);
export type SimulatorId = z.infer<typeof simulatorIdSchema>;

/**
 * Checks that go beyond shape: references inside one scene must resolve.
 * Returns human-readable problems; an empty list means the scene is sound.
 */
export function checkScene(scene: Scene): string[] {
  const problems: string[] = [];
  if (scene.kind === 'flow') {
    const ids = new Set<string>();
    for (const n of scene.nodes) {
      if (ids.has(n.id)) problems.push(`duplicate node id "${n.id}"`);
      ids.add(n.id);
    }
    for (const e of scene.edges ?? []) {
      if (!ids.has(e.from)) problems.push(`edge from unknown node "${e.from}"`);
      if (!ids.has(e.to)) problems.push(`edge to unknown node "${e.to}"`);
    }
    for (const g of scene.groups ?? []) {
      for (const n of g.nodes) if (!ids.has(n)) problems.push(`group "${g.label}" lists unknown node "${n}"`);
    }
  } else if (scene.kind === 'memory') {
    const ids = new Set<string>();
    for (const o of scene.heap ?? []) {
      if (ids.has(o.id)) problems.push(`duplicate heap object id "${o.id}"`);
      ids.add(o.id);
    }
    const check = (ref: string | undefined, where: string) => {
      if (ref && !ids.has(ref)) problems.push(`${where} points at unknown heap object "${ref}"`);
    };
    for (const f of scene.stack) {
      for (const v of f.vars) {
        check(v.ref, `${f.frame} › ${v.name}`);
        if (v.ref && v.value) problems.push(`${f.frame} › ${v.name} has both value and ref`);
      }
    }
    for (const o of scene.heap ?? []) {
      for (const v of o.fields ?? []) check(v.ref, `${o.id}.${v.name}`);
      for (const c of o.cells ?? []) if (typeof c !== 'string') check(c.ref, `${o.id}[…]`);
    }
  } else if (scene.kind === 'cells') {
    for (const r of scene.rows) {
      for (const p of r.pointers ?? []) {
        if (p.at > r.cells.length) problems.push(`pointer "${p.label}" is past the end of its row`);
      }
    }
  } else if (scene.kind === 'lanes') {
    const ids = new Set(scene.lanes.map((l) => l.id));
    if (ids.size !== scene.lanes.length) problems.push('duplicate lane id');
    if (scene.lock?.owner && !ids.has(scene.lock.owner)) {
      problems.push(`lock owner "${scene.lock.owner}" is not a lane`);
    }
    for (const w of scene.lock?.waiting ?? []) {
      if (!ids.has(w)) problems.push(`lock waiter "${w}" is not a lane`);
    }
  }
  return problems;
}
