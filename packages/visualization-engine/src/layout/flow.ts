/**
 * Layout for `flow` scenes: grid positions → places on an isometric floor, the
 * wires between them, and where every name and label goes so that nothing
 * overlaps. Pure geometry, no DOM measurement, so a scene lays out identically
 * on the server, in tests and in the browser.
 */
import type { FlowEdge, FlowGroup, FlowNode, FlowScene } from '../schema';

/**
 * The scene lies on an isometric floor. One step along a row of the grid moves
 * right and down; one step along a column of rows moves left and down; both at
 * the 2:1 slope the shapes themselves are drawn in. So a chain of nodes runs
 * diagonally across the stage and wires follow the floor's two directions.
 */
export const FLOW = {
  stepX: 154,
  stepY: 77,
  nodeW: 150,
  pad: 40,
  /** How far a group's floor tile reaches past its outermost nodes, in grid steps. */
  groupPad: 0.6,
  groupLabel: 22,
  /** Above this many nodes a diagram is "crowded": only the active node keeps its second line. */
  crowded: 8,
} as const;

/** The solid shape of a node: this wide and this tall, centred in the node's box. */
export const SHAPE = { w: 112, h: 92 } as const;

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface PlacedNode extends FlowNode, Rect {
  /** The node's name and second line as they are drawn (shortened if long). */
  name: string;
  note?: string;
  /** Where its name pill goes: under the shape if there is room, otherwise wherever is free. */
  plate: Rect;
}

export interface PlacedEdge extends FlowEdge {
  key: string;
  /** SVG path data along the floor from one node to the other. */
  d: string;
  /** Centre and width of the label's pill. */
  labelX: number;
  labelY: number;
  labelW: number;
}

export interface PlacedGroup extends FlowGroup, Rect {
  key: string;
  /** The four corners of the group's tile on the floor: top, right, bottom, left. `x`, `y`, `w`, `h` are its bounding box. */
  points: [number, number][];
}

export interface FlowLayout {
  width: number;
  height: number;
  nodes: PlacedNode[];
  edges: PlacedEdge[];
  groups: PlacedGroup[];
}

type Point = [number, number];
const round = (n: number) => Math.round(n * 10) / 10;
const clip = (text: string, max: number) => (text.length > max ? `${text.slice(0, max - 1)}…` : text);
const overlaps = (a: Rect, b: Rect, gap: number) => a.x < b.x + b.w + gap && b.x < a.x + a.w + gap && a.y < b.y + b.h + gap && b.y < a.y + a.h + gap;
/** How far down a shape its base centre is: where the node stands on the floor. */
const FOOT = SHAPE.h - SHAPE.w / 4;
/** Grid position → place on the floor. `spread` stretches the floor for a diagram that needs more room. */
const project = (col: number, row: number, spread = 1): Point => [(col - row) * FLOW.stepX * spread, (col + row) * FLOW.stepY * spread];

/**
 * Lessons place nodes on a grid, sometimes at half steps. On an inclined floor
 * two nodes less than a full step apart would stand inside each other, so when
 * that happens each axis is re-spaced: its distinct positions, in order, become
 * whole steps. Diagrams that are already clear are left exactly as written.
 */
function spaced(nodes: readonly FlowNode[], pitch: number): Map<string, Point> {
  const at = new Map<string, Point>(nodes.map((n) => [n.id, [n.col, n.row]]));
  const crowded = nodes.some((a, i) =>
    nodes.slice(i + 1).some((b) => {
      const [ax, ay] = project(a.col, a.row, pitch);
      const [bx, by] = project(b.col, b.row, pitch);
      return Math.abs(ax - bx) < SHAPE.w + 6 && Math.abs(ay - by) < SHAPE.h + 6;
    }),
  );
  if (!crowded) return at;
  // First choice: stretch the whole grid just enough for the closest pair to stand apart.
  let stretch = 1;
  nodes.forEach((a, i) =>
    nodes.slice(i + 1).forEach((b) => {
      const [ax, ay] = project(a.col, a.row, pitch);
      const [bx, by] = project(b.col, b.row, pitch);
      const dx = Math.abs(ax - bx);
      const dy = Math.abs(ay - by);
      if (dx < SHAPE.w + 6 && dy < SHAPE.h + 6) stretch = Math.max(stretch, Math.min(dx > 1 ? (SHAPE.w + 6) / dx : Infinity, dy > 1 ? (SHAPE.h + 6) / dy : Infinity));
    }),
  );
  if (stretch <= 1.7) {
    for (const n of nodes) at.set(n.id, [n.col * stretch, n.row * stretch]);
    return at;
  }
  // Otherwise each axis's distinct positions, in order, become whole steps.
  const rank = (values: number[]) => new Map([...new Set(values)].sort((p, q) => p - q).map((v, i) => [v, i]));
  const cols = rank(nodes.map((n) => n.col));
  const rows = rank(nodes.map((n) => n.row));
  for (const n of nodes) at.set(n.id, [cols.get(n.col) ?? n.col, rows.get(n.row) ?? n.row]);
  return at;
}

/** A wire along the floor, as the points it passes through: one inclined stretch, or two with a bend. */
function route(a: Point, b: Point, dc: number, dr: number, spread: number): { d: string; stretches: [Point, Point][] } {
  const toward = (from: Point, to: Point, distance: number): Point => {
    const length = Math.hypot(to[0] - from[0], to[1] - from[1]) || 1;
    return [from[0] + ((to[0] - from[0]) / length) * distance, from[1] + ((to[1] - from[1]) / length) * distance];
  };
  const LEAVE = 40; // clear of the shape it leaves
  const ARRIVE = 50; // and of the one it reaches, with room for the arrowhead
  const p = (q: Point) => `${round(q[0])} ${round(q[1])}`;
  if (Math.abs(dc) < 0.01 || Math.abs(dr) < 0.01) {
    const start = toward(a, b, LEAVE);
    const end = toward(b, a, ARRIVE);
    return { d: `M${p(start)}L${p(end)}`, stretches: [[start, end]] };
  }
  // The bend: as far along the row as the target, still on the source's own line.
  const bend: Point = [a[0] + dc * FLOW.stepX * spread, a[1] + dc * FLOW.stepY * spread];
  const start = toward(a, bend, LEAVE);
  const end = toward(b, bend, ARRIVE);
  const into = toward(bend, a, 20);
  const out = toward(bend, b, 20);
  const stretches: [Point, Point][] = [
    [start, into],
    [out, end],
  ];
  const length = ([q, r]: [Point, Point]) => Math.hypot(r[0] - q[0], r[1] - q[1]);
  return { d: `M${p(start)}L${p(into)}Q${p(bend)} ${p(out)}L${p(end)}`, stretches: stretches.sort((s, t) => length(t) - length(s)) };
}

/**
 * Lay the scene out. If a crowded diagram leaves a name or a label with nowhere
 * free to go, the floor is stretched a little and it is laid out again, so the
 * result is a picture in which nothing overlaps, at the cost of being drawn smaller.
 */
export function layoutFlow(scene: FlowScene): FlowLayout {
  const pitch = scene.pitch ?? 1;
  let best = place(scene, pitch);
  for (const spread of [1.07, 1.14, 1.22, 1.32, 1.44, 1.58].map((k) => k * pitch)) {
    if (best.misses === 0) break;
    const next = place(scene, spread);
    if (next.misses < best.misses) best = next;
  }
  return best.layout;
}

function place(scene: FlowScene, spread: number): { layout: FlowLayout; misses: number } {
  let misses = 0;
  const grid = spaced(scene.nodes, scene.pitch ?? 1);
  const crowded = scene.nodes.length > FLOW.crowded;

  // 1. Shapes: where each node stands, before the picture is shifted into view.
  const stand = new Map<string, Point>(scene.nodes.map((n) => [n.id, project(...(grid.get(n.id) as Point), spread)]));
  const shapeOf = (id: string): Rect => {
    const [fx, fy] = stand.get(id) as Point;
    return { x: fx - SHAPE.w / 2, y: fy - FOOT, w: SHAPE.w, h: SHAPE.h };
  };
  const shapes = scene.nodes.map((n) => shapeOf(n.id));
  const taken: Rect[] = [];

  // 2. Name pills: under the shape when that is free, otherwise above it or beside it.
  const placed = scene.nodes.map((n, i) => {
    const name = clip(n.label, 18);
    const note = n.sub && (!crowded || n.state === 'active') ? clip(n.sub, 24) : undefined;
    const w = Math.min(FLOW.nodeW + 30, Math.max(name.length * 9.8, (note?.length ?? 0) * 7.3) + 26);
    const h = note ? 44 : 28;
    const shape = shapes[i] as Rect;
    const cx = shape.x + shape.w / 2;
    const under = shape.y + shape.h + 12;
    const over = shape.y - h - 10;
    const level = shape.y + FOOT - h / 2;
    // In order of preference: under the shape, then above it, then beside it, then nudged along each of those.
    const choices: Rect[] = (
      [
        [cx - w / 2, under],
        [cx - w / 2, over],
        [shape.x + shape.w + 8, level],
        [shape.x - w - 8, level],
        [cx - w / 2 + 44, under],
        [cx - w / 2 - 44, under],
        [cx - w / 2, under + 30],
        [cx - w / 2 + 44, over],
        [cx - w / 2 - 44, over],
        [shape.x + shape.w + 8, level - 40],
        [shape.x - w - 8, level - 40],
        [shape.x + shape.w + 8, level + 40],
        [shape.x - w - 8, level + 40],
        [cx - w / 2, under + 60],
        [cx - w / 2, over - 34],
      ] as Point[]
    ).map(([x, y]) => ({ x, y, w, h }));
    const free = (r: Rect) => shapes.every((s, j) => j === i || !overlaps(r, s, 5)) && taken.every((t) => !overlaps(r, t, 5));
    // A node without a name (a tile that only holds a value) has no pill at all.
    if (!name && !note) return { n, name, note, shape, plate: { x: cx, y: shape.y + shape.h, w: 0, h: 0 } };
    const found = choices.find(free);
    if (!found) misses++;
    const plate = found ?? (choices[0] as Rect);
    taken.push(plate);
    return { n, name, note, shape, plate };
  });

  // 3. Wires, and a label beside each one where nothing else is.
  const wires = (scene.edges ?? []).flatMap((e) => {
    const a = stand.get(e.from);
    const b = stand.get(e.to);
    if (!a || !b || e.from === e.to) return [];
    const [ac, ar] = grid.get(e.from) as Point;
    const [bc, br] = grid.get(e.to) as Point;
    const { d, stretches } = route(a, b, bc - ac, br - ar, spread);
    const labelW = e.label ? Math.round(e.label.length * 7.9 + 40) : 0;
    let at: Point = [((stretches[0] as [Point, Point])[0][0] + (stretches[0] as [Point, Point])[1][0]) / 2, ((stretches[0] as [Point, Point])[0][1] + (stretches[0] as [Point, Point])[1][1]) / 2 - 18];
    if (e.label) {
      const pill = (c: Point): Rect => ({ x: c[0] - labelW / 2, y: c[1] - 12.5, w: labelW, h: 25 });
      // Rings of places around the middle of each stretch, nearest first and above the wire before below it.
      const RINGS = [19, 32, 46, 60, 76, 94];
      const AROUND = [-90, -45, -135, 90, 45, 135, 0, 180].map((deg) => (deg * Math.PI) / 180);
      const spots: Point[] = RINGS.flatMap((r) => stretches.flatMap(([p, q]) => AROUND.map((a): Point => [(p[0] + q[0]) / 2 + Math.cos(a) * r * 1.5, (p[1] + q[1]) / 2 + Math.sin(a) * r])));
      const free = (c: Point) => shapes.every((s) => !overlaps(pill(c), s, 3)) && taken.every((t) => !overlaps(pill(c), t, 3));
      const spot = spots.find(free);
      if (!spot) misses++;
      at = spot ?? at;
      taken.push(pill(at));
    }
    return [{ e, d, at, labelW }];
  });

  // 4. Floor tiles under groups.
  const tiles = (scene.groups ?? []).flatMap((g) => {
    const members = g.nodes.map((id) => grid.get(id)).filter((p): p is Point => Boolean(p));
    if (members.length === 0) return [];
    const c1 = Math.min(...members.map((p) => p[0])) - FLOW.groupPad;
    const c2 = Math.max(...members.map((p) => p[0])) + FLOW.groupPad;
    const r1 = Math.min(...members.map((p) => p[1])) - FLOW.groupPad;
    const r2 = Math.max(...members.map((p) => p[1])) + FLOW.groupPad;
    return [{ g, points: [project(c1, r1, spread), project(c2, r1, spread), project(c2, r2, spread), project(c1, r2, spread)] }];
  });

  // 5. Shift everything so the picture starts at the padding.
  const everything: Rect[] = [...shapes, ...taken, ...tiles.map((t) => boundsOf(t.points, FLOW.groupLabel))];
  // Room for a group's label, which is centred on its top corner and may be long.
  for (const t of tiles) everything.push({ x: (t.points[0] as Point)[0] - t.g.label.length * 3.6, y: (t.points[0] as Point)[1] - FLOW.groupLabel, w: t.g.label.length * 7.2, h: FLOW.groupLabel });
  const dx = FLOW.pad - Math.min(...everything.map((r) => r.x));
  const dy = FLOW.pad - Math.min(...everything.map((r) => r.y));
  const move = (r: Rect): Rect => ({ x: round(r.x + dx), y: round(r.y + dy), w: round(r.w), h: round(r.h) });

  const nodes: PlacedNode[] = placed.map(({ n, name, note, shape, plate }) => ({
    ...n,
    ...move({ x: shape.x - (FLOW.nodeW - SHAPE.w) / 2, y: shape.y, w: FLOW.nodeW, h: SHAPE.h }),
    name,
    note,
    plate: move(plate),
  }));
  const byId = new Map(nodes.map((n) => [n.id, n]));
  const edges: PlacedEdge[] = wires.map(({ e, d, at, labelW }) => ({
    ...e,
    key: `${e.from}->${e.to}`,
    d: d.replace(/(-?[\d.]+) (-?[\d.]+)/g, (_, x: string, y: string) => `${round(Number(x) + dx)} ${round(Number(y) + dy)}`),
    labelX: round(at[0] + dx),
    labelY: round(at[1] + dy),
    labelW,
  }));
  const groups: PlacedGroup[] = tiles.map(({ g, points }) => {
    const corners = points.map((p): [number, number] => [round(p[0] + dx), round(p[1] + dy)]);
    const members = g.nodes.map((id) => byId.get(id)).filter((n): n is PlacedNode => Boolean(n));
    // The bounding box covers the tile and everything standing on it, name pills included.
    const boxes: Rect[] = [boundsOf(corners, FLOW.groupLabel), ...members, ...members.map((n) => n.plate)];
    const x = Math.min(...boxes.map((r) => r.x)) - 1;
    const y = Math.min(...boxes.map((r) => r.y)) - 1;
    return { ...g, key: `group:${g.label}`, points: corners, x, y, w: Math.max(...boxes.map((r) => r.x + r.w)) + 1 - x, h: Math.max(...boxes.map((r) => r.y + r.h)) + 1 - y };
  });

  const all = everything.map(move);
  return { layout: { width: Math.max(...all.map((r) => r.x + r.w)) + FLOW.pad, height: Math.max(...all.map((r) => r.y + r.h)) + FLOW.pad, nodes, edges, groups }, misses };
}

/** The box around a tile's corners, with room above its top corner for the label. */
function boundsOf(points: readonly (readonly [number, number])[], labelRoom: number): Rect {
  const x = Math.min(...points.map((p) => p[0]));
  const y = Math.min(...points.map((p) => p[1])) - labelRoom;
  return { x, y, w: Math.max(...points.map((p) => p[0])) - x, h: Math.max(...points.map((p) => p[1])) - y };
}
