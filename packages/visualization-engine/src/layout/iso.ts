/**
 * Every kind of picture is drawn as one isometric scene. A flow scene already
 * is one; this turns the others — rows of cells, the stack and heap, hash
 * buckets, thread lanes — into the same nodes, wires and floor tiles, so one
 * renderer draws them all and a new node drops in at the step that adds it.
 *
 * Pure data in, pure data out: nothing here knows about any subject.
 */
import type { BucketsScene, Cell, CellsScene, FlowEdge, FlowGroup, FlowNode, FlowScene, LanesScene, MemoryScene, MemorySlot, Scene } from '../schema';

type Tone = NonNullable<FlowNode['tone']>;
type Look = Pick<FlowNode, 'tone' | 'state'>;
const short = (text: string, max: number) => (text.length > max ? `${text.slice(0, max - 1)}…` : text);

/** How a cell's state is shown: its colour, and whether it is lit, quiet or struck out. */
const CELL_LOOK: Record<string, Look> = {
  empty: { tone: 'neutral', state: 'dim' },
  filled: { tone: 'cyan', state: 'idle' },
  active: { tone: 'blue', state: 'active' },
  new: { tone: 'green', state: 'active' },
  found: { tone: 'green', state: 'active' },
  moved: { tone: 'amber', state: 'active' },
  compare: { tone: 'amber', state: 'active' },
  removed: { tone: 'rose', state: 'error' },
  dim: { tone: 'neutral', state: 'dim' },
};
const SLOT_LOOK: Record<string, Look> = {
  idle: { tone: 'cyan', state: 'idle' },
  new: { tone: 'green', state: 'active' },
  changed: { tone: 'amber', state: 'active' },
  active: { tone: 'blue', state: 'active' },
  dim: { tone: 'neutral', state: 'dim' },
};

function cells(scene: CellsScene): FlowScene {
  const nodes: FlowNode[] = [];
  const edges: FlowEdge[] = [];
  const groups: FlowGroup[] = [];
  scene.rows.forEach((row, r) => {
    const ids: string[] = [];
    row.cells.forEach((raw: Cell, i) => {
      const cell = typeof raw === 'string' ? { v: raw, state: raw === '' ? 'empty' : 'filled', sub: undefined } : { ...raw, state: raw.state ?? (raw.v === '' ? 'empty' : 'filled') };
      const pointer = row.pointers?.find((p) => p.at === i);
      const look = row.dim ? CELL_LOOK.dim : CELL_LOOK[cell.state];
      const id = `r${r}c${i}`;
      ids.push(id);
      nodes.push({
        id,
        // Under each cell: its index, and the name of anything pointing at it.
        label: [row.indices ? String(i) : '', pointer ? `▲ ${pointer.label}` : ''].filter(Boolean).join(' ') || (cell.sub ? short(cell.sub, 16) : ''),
        sub: row.indices || pointer ? cell.sub : undefined,
        face: short(cell.v, 7),
        shape: 'tile',
        col: i,
        row: r * 2,
        ...look,
      });
      if (row.linked && i > 0 && cell.state !== 'empty') edges.push({ from: `r${r}c${i - 1}`, to: id, state: 'done' });
    });
    const title = [row.label, row.caption].filter(Boolean).join(' — ');
    if (title && ids.length > 0) groups.push({ label: short(title, 70), nodes: ids, tone: row.dim ? 'neutral' : 'blue' });
  });
  return { kind: 'flow', nodes, edges, groups, pitch: 0.8 };
}

function memory(scene: MemoryScene): FlowScene {
  const nodes: FlowNode[] = [];
  const edges: FlowEdge[] = [];
  const groups: FlowGroup[] = [];
  const heap = scene.heap ?? [];
  const known = new Set(heap.map((o) => o.id));
  const widest = Math.max(1, ...scene.stack.map((f) => f.vars.length));
  const point = (from: string, slot: { ref?: string; state?: string }) => {
    if (slot.ref && known.has(slot.ref)) edges.push({ from, to: `o:${slot.ref}`, state: slot.state === 'new' || slot.state === 'changed' ? 'flow' : 'done' });
  };

  scene.stack.forEach((frame, f) => {
    const ids: string[] = [];
    frame.vars.forEach((v: MemorySlot, i) => {
      const id = `f${f}v${i}`;
      ids.push(id);
      const look = frame.state === 'dim' ? SLOT_LOOK.dim : SLOT_LOOK[v.state ?? 'idle'];
      nodes.push({ id, label: short(v.name, 16), sub: v.type, face: v.ref ? '●' : short(v.value ?? '', 7), shape: 'tile', col: i, row: f * 2, ...look });
      point(id, v);
    });
    if (ids.length > 0) groups.push({ label: `stack: ${frame.frame}`, nodes: ids, tone: frame.state === 'new' ? 'green' : 'blue' });
  });

  heap.forEach((o, i) => {
    const id = `o:${o.id}`;
    const inside = [o.value, ...(o.fields ?? []).map((s) => `${s.name}=${s.ref ? '→' : (s.value ?? '')}`), o.cells ? `[${o.cells.map((c) => (typeof c === 'string' ? c : c.v)).join(', ')}]` : undefined].filter(Boolean).join(' ');
    const garbage = o.state === 'garbage';
    const look: Look = garbage ? { tone: 'rose', state: 'dim' } : o.state === 'new' ? { tone: 'green', state: 'active' } : o.state === 'changed' ? { tone: 'amber', state: 'active' } : o.state === 'active' ? { tone: 'blue', state: 'active' } : o.state === 'dim' ? { tone: 'neutral', state: 'dim' } : { tone: 'violet', state: 'idle' };
    nodes.push({ id, label: short(o.type, 16), sub: short(garbage ? 'unreachable' : inside || (o.note ?? ''), 24) || undefined, shape: 'store', icon: 'database', col: widest + 1 + (i % 2), row: i * 1.5, ...look });
    for (const s of o.fields ?? []) point(id, s);
    for (const c of o.cells ?? []) if (typeof c !== 'string') point(id, c);
  });
  const region = (name: 'heap' | 'pool' | 'static', label: string, tone: Tone) => {
    const members = heap.filter((o) => (o.region ?? 'heap') === name).map((o) => `o:${o.id}`);
    if (members.length > 0) groups.push({ label, nodes: members, tone });
  };
  region('heap', 'heap', 'violet');
  region('pool', 'string pool', 'cyan');
  region('static', 'static area', 'amber');
  return { kind: 'flow', nodes, edges, groups };
}

function buckets(scene: BucketsScene): FlowScene {
  const nodes: FlowNode[] = [];
  const edges: FlowEdge[] = [];
  // A long table is folded into two blocks side by side, so it stays roughly square instead of one long diagonal.
  const perBlock = scene.buckets.length > 8 ? Math.ceil(scene.buckets.length / 2) : scene.buckets.length;
  const longest = Math.max(0, ...scene.buckets.map((b) => b.entries.length));
  scene.buckets.forEach((bucket, b) => {
    const head = `b${b}`;
    const col = Math.floor(b / perBlock) * (longest + 2);
    const row = b % perBlock;
    nodes.push({ id: head, label: '', face: String(b), shape: 'tile', col, row, tone: 'blue', state: bucket.state === 'active' ? 'active' : bucket.state === 'dim' ? 'dim' : bucket.entries.length > 0 ? 'idle' : 'dim' });
    bucket.entries.forEach((entry, e) => {
      const id = `b${b}e${e}`;
      nodes.push({ id, label: entry.v !== undefined ? short(entry.v, 16) : '', face: short(entry.k, 7), shape: 'tile', col: col + e + 1, row, ...CELL_LOOK[entry.state ?? 'filled'] });
      edges.push({ from: e === 0 ? head : `b${b}e${e - 1}`, to: id, state: 'done' });
    });
  });
  return { kind: 'flow', nodes, edges, groups: [{ label: short(scene.caption ?? 'buckets', 70), nodes: scene.buckets.map((_, b) => `b${b}`), tone: 'blue' }], pitch: 0.8 };
}

const LANE_LOOK: Record<string, Look & { says: string }> = {
  new: { tone: 'neutral', state: 'idle', says: 'new' },
  runnable: { tone: 'blue', state: 'idle', says: 'runnable' },
  running: { tone: 'green', state: 'active', says: 'running' },
  blocked: { tone: 'rose', state: 'error', says: 'blocked' },
  waiting: { tone: 'amber', state: 'idle', says: 'waiting' },
  'timed-waiting': { tone: 'amber', state: 'idle', says: 'timed waiting' },
  terminated: { tone: 'neutral', state: 'dim', says: 'terminated' },
};

function lanes(scene: LanesScene): FlowScene {
  const nodes: FlowNode[] = [];
  const edges: FlowEdge[] = [];
  const groups: FlowGroup[] = [];
  const widest = Math.max(1, ...scene.lanes.map((l) => l.locals?.length ?? 0));
  const slot = (id: string, s: MemorySlot, col: number, row: number) => nodes.push({ id, label: short(s.name, 16), sub: s.type, face: short(s.value ?? '', 7), shape: 'tile', col, row, ...SLOT_LOOK[s.state ?? 'idle'] });

  scene.lanes.forEach((lane, l) => {
    const { says, ...look } = LANE_LOOK[lane.state] as Look & { says: string };
    const id = `t:${lane.id}`;
    nodes.push({ id, label: short(lane.label, 16), sub: short(lane.note ? `${says}: ${lane.note}` : says, 24), icon: 'chip', col: 0, row: l * 2, ...look });
    const ids = [id];
    (lane.locals ?? []).forEach((s, i) => {
      slot(`t:${lane.id}v${i}`, s, i + 1, l * 2);
      ids.push(`t:${lane.id}v${i}`);
    });
    groups.push({ label: `thread ${lane.label}`, nodes: ids, tone: look.tone });
  });

  const shared = scene.shared ?? [];
  shared.forEach((s, i) => slot(`s${i}`, s, widest + 2, i * 1.5));
  if (shared.length > 0) groups.push({ label: 'shared memory', nodes: shared.map((_, i) => `s${i}`), tone: 'violet' });

  if (scene.lock) {
    const owner = scene.lanes.find((l) => l.id === scene.lock?.owner);
    nodes.push({ id: 'lock', label: short(scene.lock.label, 16), sub: owner ? `held by ${owner.label}` : 'free', icon: 'shield', col: widest + 2, row: shared.length * 1.5 + 1, tone: owner ? 'amber' : 'neutral', state: owner ? 'active' : 'idle' });
    if (owner) edges.push({ from: `t:${owner.id}`, to: 'lock', state: 'done', label: 'holds' });
    for (const waiting of scene.lock.waiting ?? []) if (scene.lanes.some((l) => l.id === waiting)) edges.push({ from: `t:${waiting}`, to: 'lock', state: 'error', dashed: true, label: 'waits' });
  }
  return { kind: 'flow', nodes, edges, groups };
}

/** Any scene, as the isometric scene that is drawn. */
export function toIsometric(scene: Scene): FlowScene {
  switch (scene.kind) {
    case 'flow':
      return scene;
    case 'cells':
      return cells(scene);
    case 'memory':
      return memory(scene);
    case 'buckets':
      return buckets(scene);
    case 'lanes':
      return lanes(scene);
  }
}
