'use client';

/**
 * The scene renderer. Every picture, whatever its kind, reaches it as an
 * isometric scene (see layout/iso.ts) and is drawn here: rounded solids on an
 * inclined floor, wires along it, names and labels on pills.
 *
 * Animation model: elements are keyed by their id, so React keeps the same DOM
 * node from one step to the next and CSS transitions animate the change in
 * position, colour and opacity. New elements play a short enter animation.
 * There are no per-lesson animations and no animation timers to clean up.
 */
import { useEffect, useId, useMemo, useRef, useState, type PointerEvent, type WheelEvent } from 'react';
import { layoutFlow, SHAPE, type FlowLayout } from '../layout/flow';
import { prefersReducedMotion } from './controls';
import type { FlowScene } from '../schema';

const cx = (...parts: (string | false | null | undefined)[]) => parts.filter(Boolean).join(' ');


interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}
const viewBoxOf = (b: Box) => `${Math.round(b.x * 10) / 10} ${Math.round(b.y * 10) / 10} ${Math.round(b.w * 10) / 10} ${Math.round(b.h * 10) / 10}`;

/**
 * What the camera frames. On a small diagram, everything. On a large one, the
 * part the step is about — the active nodes, both ends of every wire that is
 * carrying something, their names and labels — never closer than a view a few
 * shapes across, so shapes stay large and readable while the view glides from
 * one step's action to the next. `whole` frames everything regardless.
 */
function focusOf(layout: FlowLayout, whole: boolean, fresh: ReadonlySet<string>): Box {
  const everything = { x: 0, y: 0, w: layout.width, h: layout.height };
  if (layout.nodes.length === 0) return everything;
  const around = (boxes: Box[], minW: number, minH: number, maxW = layout.width, maxH = layout.height): Box => {
    const x1 = Math.min(...boxes.map((b) => b.x));
    const y1 = Math.min(...boxes.map((b) => b.y));
    const x2 = Math.max(...boxes.map((b) => b.x + b.w));
    const y2 = Math.max(...boxes.map((b) => b.y + b.h));
    const pad = 56;
    const w = Math.min(layout.width, maxW, Math.max(x2 - x1 + pad * 2, minW));
    const h = Math.min(layout.height, maxH, Math.max(y2 - y1 + pad * 2, minH));
    return { x: Math.min(Math.max(0, (x1 + x2) / 2 - w / 2), layout.width - w), y: Math.min(Math.max(0, (y1 + y2) / 2 - h / 2), layout.height - h), w, h };
  };
  const shown: Box[] = [...layout.nodes, ...layout.nodes.map((n) => n.plate), ...layout.groups];
  if (whole) return around(shown, layout.width * 0.7, layout.height * 0.7);

  const hot = new Set<string>();
  for (const n of layout.nodes) if (n.state === 'active' || n.state === 'error') hot.add(n.id);
  const busy = layout.edges.filter((e) => e.state === 'flow' || e.state === 'active' || e.state === 'error');
  for (const e of busy) {
    hot.add(e.from);
    hot.add(e.to);
  }
  const acting = layout.nodes.filter((n) => hot.has(n.id));
  const withNames = (nodes: typeof acting): Box[] => [...nodes, ...nodes.map((n) => n.plate)];
  const labels: Box[] = busy.filter((e) => e.label).map((e) => ({ x: e.labelX - e.labelW / 2, y: e.labelY - 13, w: e.labelW, h: 26 }));
  // Nothing singled out: the picture so far, but never from further away than the widest view.
  if (acting.length === 0) return around(shown, CLOSEST.w, CLOSEST.h, WIDEST.w, WIDEST.h);

  const all = around([...withNames(acting), ...labels], CLOSEST.w, CLOSEST.h);
  if (all.w <= WIDEST.w && all.h <= WIDEST.h) return all;
  // The step lights up more than fits at a readable size. Frame what it has just changed,
  // as much of it as fits; the rest is one drag, one scroll or "Whole picture" away.
  const changed = acting.filter((n) => fresh.has(n.id));
  return around(withNames(changed.length > 0 ? changed : acting), CLOSEST.w, CLOSEST.h, WIDEST.w, WIDEST.h);
}
/** The closest the camera comes, in diagram units: about four shapes across. A diagram smaller than this is always shown whole. */
const CLOSEST = { w: 700, h: 460 };
/** The furthest it pulls back by itself, so a shape is never drawn too small to read. Anything larger is cropped to this. */
const WIDEST = { w: 1060, h: 700 };

type ShapeKind = 'block' | 'store' | 'file' | 'tile';
/** A node says what it is, or it is guessed: a place things are kept is a store; everything else is a block. */
function shapeOf(node: { label: string; sub?: string; shape?: ShapeKind }): 'block' | 'store' | 'tile' {
  if (node.shape) return node.shape === 'store' ? 'store' : node.shape === 'tile' ? 'tile' : 'block';
  return /\b(heap|stack|pool|memory|cache|store|storage|database|table|registry|repository|queue|buffer|disk)\b/i.test(`${node.label} ${node.sub ?? ''}`) ? 'store' : 'block';
}

type Point = readonly [number, number];
const fix = (n: number) => Math.round(n * 100) / 100;
/** A polygon whose corners are rounded with a curve through each vertex: the way every solid here gets its soft edges. */
function rounded(points: readonly Point[], radius: number, close = true): string {
  const count = points.length;
  const cut = (from: Point, to: Point): Point => {
    const dx = to[0] - from[0];
    const dy = to[1] - from[1];
    const length = Math.hypot(dx, dy) || 1;
    const k = Math.min(radius, length / 2) / length;
    return [from[0] + dx * k, from[1] + dy * k];
  };
  let d = '';
  points.forEach((v, i) => {
    const ends = !close && (i === 0 || i === count - 1);
    if (ends) {
      d += `${i === 0 ? 'M' : 'L'}${fix(v[0])} ${fix(v[1])}`;
      return;
    }
    const a = cut(v, points[(i - 1 + count) % count] as Point);
    const b = cut(v, points[(i + 1) % count] as Point);
    d += `${i === 0 ? 'M' : 'L'}${fix(a[0])} ${fix(a[1])}Q${fix(v[0])} ${fix(v[1])} ${fix(b[0])} ${fix(b[1])}`;
  });
  return close ? `${d}Z` : d;
}

/**
 * The solid body of a node, drawn in a 2:1 isometric view with rounded corners:
 * a silhouette in the side colour, a shaded right face, a lighter top face with
 * a soft highlight, the edge where the top meets the front, one clean outline
 * and a soft shadow on the ground. Nothing on it pulses or glows.
 */
function NodeShape({ kind, cx, icon, face }: { kind: 'block' | 'store' | 'tile'; cx: number; icon: IconName; face?: string }) {
  const half = SHAPE.w / 2;
  const h = SHAPE.h;
  const shadow = <ellipse cx={cx} cy={h + 3} rx={half * 0.86} ry={half * 0.3} className="nxv-shape-shadow" />;
  if (kind === 'store') {
    const rx = half * 0.82;
    const ry = rx / 2;
    const body = `M${fix(cx - rx)} ${fix(ry)}V${fix(h - ry)}A${fix(rx)} ${fix(ry)} 0 0 0 ${fix(cx + rx)} ${fix(h - ry)}V${fix(ry)}`;
    return (
      <>
        {shadow}
        <path d={`${body}Z`} className="nxv-face-side" />
        <path d={`M${fix(cx)} ${fix(ry)}V${fix(h)}A${fix(rx)} ${fix(ry)} 0 0 0 ${fix(cx + rx)} ${fix(h - ry)}V${fix(ry)}Z`} className="nxv-face-shade" />
        <ellipse cx={cx} cy={ry} rx={rx} ry={ry} className="nxv-face-top" />
        <ellipse cx={cx} cy={ry - 1.5} rx={rx * 0.78} ry={ry * 0.7} className="nxv-face-glint" />
        <path d={`M${fix(cx - rx + 3)} ${fix(ry + 2.5)}A${fix(rx - 3)} ${fix(ry - 2)} 0 0 0 ${fix(cx + rx - 3)} ${fix(ry + 2.5)}`} className="nxv-shape-edge" />
        <path d={body} className="nxv-shape-line" />
        <ellipse cx={cx} cy={ry} rx={rx} ry={ry} className="nxv-shape-line" />
        <path d={ICONS[icon]} className="nxv-shape-icon" transform={`translate(${fix(cx - 12)} ${fix(h * 0.62 - 12)})`} />
      </>
    );
  }
  const t = half / 2; // the top face is twice as wide as it is deep
  // A tile is the same solid, cut low: it stands on the same spot and its top is nearer the floor.
  const y0 = kind === 'tile' ? h - (t * 2 + 20) : 0;
  const top: Point = [cx, y0];
  const upperRight: Point = [cx + half, y0 + t];
  const lowerRight: Point = [cx + half, h - t];
  const bottom: Point = [cx, h];
  const lowerLeft: Point = [cx - half, h - t];
  const upperLeft: Point = [cx - half, y0 + t];
  const front: Point = [cx, y0 + t * 2];
  const r = 11;
  return (
    <>
      {shadow}
      <path d={rounded([top, upperRight, lowerRight, bottom, lowerLeft, upperLeft], r)} className="nxv-face-side" />
      <path d={rounded([front, upperRight, lowerRight, bottom], r)} className="nxv-face-shade" />
      <path d={rounded([top, upperRight, front, upperLeft], r)} className="nxv-face-top" />
      <path d={rounded([[cx, y0 + 4], [cx + half - 4, y0 + t - 3], [cx, y0 + t * 2 - 10], [cx - half + 4, y0 + t - 3]], r)} className="nxv-face-glint" />
      <path d={rounded([[cx - half + 6, y0 + t + 3], front, [cx + half - 6, y0 + t + 3]], r, false)} className="nxv-shape-edge" />
      <path d={rounded([top, upperRight, lowerRight, bottom, lowerLeft, upperLeft], r)} className="nxv-shape-line" />
      {face !== undefined ? (
        <text x={cx} y={y0 + t + 6.5} textAnchor="middle" className="nxv-shape-face">
          {face}
        </text>
      ) : (
        <path d={ICONS[icon]} className="nxv-shape-icon" transform={`translate(${fix(cx - 13.2)} ${fix(t - 13.2)}) scale(1.1)`} />
      )}
    </>
  );
}

type IconName = 'box' | 'file' | 'gear' | 'chip' | 'database' | 'globe' | 'terminal' | 'shield' | 'book' | 'play';
/** Line icons on a 24-unit grid, drawn flat on the top of a shape. */
const ICONS: Record<IconName, string> = {
  box: 'M12 3l8 4.5v9L12 21l-8-4.5v-9zM4 7.5l8 4.5 8-4.5M12 12v9',
  file: 'M14 3H7.5A2.5 2.5 0 0 0 5 5.5v13A2.5 2.5 0 0 0 7.5 21h9a2.5 2.5 0 0 0 2.5-2.5V8zM14 3v5h5M9 13h6M9 17h4',
  gear: 'M12 8.5a3.5 3.5 0 1 0 0 7 3.5 3.5 0 0 0 0-7zM12 2.5v3M12 18.5v3M2.5 12h3M18.5 12h3M5.300 5.300l2.100 2.100M16.600 16.600l2.100 2.100M5.300 18.700l2.100-2.100M16.600 7.400l2.100-2.100',
  chip: 'M8 6h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2zM10 10h4v4h-4zM9.500 2.500V6M14.500 2.500V6M9.500 18v3.500M14.500 18v3.500M2.500 9.500H6M2.500 14.500H6M18 9.500h3.500M18 14.500h3.500',
  database: 'M5 6.500C5 4.800 8.100 3.500 12 3.500s7 1.300 7 3-3.100 3-7 3-7-1.300-7-3zM5 6.500v11c0 1.700 3.100 3 7 3s7-1.300 7-3v-11M5 12c0 1.700 3.100 3 7 3s7-1.300 7-3',
  globe: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM3 12h18M12 3c2.500 2.500 3.800 5.500 3.800 9s-1.300 6.500-3.800 9M12 3c-2.500 2.500-3.800 5.500-3.800 9s1.300 6.500 3.800 9',
  terminal: 'M5.500 4h13A2.500 2.500 0 0 1 21 6.500v11a2.500 2.500 0 0 1-2.500 2.500h-13A2.500 2.500 0 0 1 3 17.500v-11A2.500 2.500 0 0 1 5.500 4zM7 9.500l3 2.500-3 2.500M12.500 14.500H17',
  shield: 'M12 3l7 3v5c0 4.500-3 8.200-7 10-4-1.800-7-5.500-7-10V6zM9 12l2.200 2.200L15.200 10',
  book: 'M5 5.500A2.500 2.500 0 0 1 7.500 3H19v15H7.500A2.500 2.500 0 0 0 5 20.500zM5 20.500A2.500 2.500 0 0 0 7.500 23H19v-5M9 8h6',
  play: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM10 8.500v7l5.500-3.500z',
};
/** What a node is, read from its words. General computing vocabulary, no subject's names; a lesson can always say `icon`. */
const ICON_WORDS: [IconName, RegExp][] = [
  ['database', /\b(heap|stack|pool|memory|cache|store|storage|database|table|registry|repository|queue|buffer|disk)\b/i],
  ['shield', /\b(verif\w*|secur\w*|valid\w*|check\w*|guard\w*|auth\w*|permission\w*)\b/i],
  ['book', /\b(librar\w*|docs?|documentation|api|manual|javadoc)\b/i],
  ['terminal', /\b(launcher|command|shell|cli|terminal|console|prompt|script)\b/i],
  ['gear', /\b(compil\w*|engine|interpret\w*|jit|build\w*|tool\w*|loader|linker|packager|pars\w*|optimi\w*|scheduler|garbage|collector)\b/i],
  ['chip', /\b(jvm|vm|processor|machine|cpu|runtime|thread\w*|kernel|os|core|hardware)\b/i],
  ['globe', /\b(server|network|http\w*|web|dns|request|client|browser|internet|remote)\b/i],
  ['play', /\b(run\w*|start\w*|execut\w*|process|program|main)\b/i],
];
function iconOf(node: { label: string; sub?: string; icon?: IconName }): IconName {
  if (node.icon) return node.icon;
  if (/\.[a-z][a-z0-9]{0,5}$/i.test(node.label.trim()) || /\b(files?|source|bytecode|jar|archive|document)\b/i.test(`${node.label} ${node.sub ?? ''}`)) return 'file';
  const words = `${node.label} ${node.sub ?? ''}`;
  return ICON_WORDS.find(([, pattern]) => pattern.test(words))?.[0] ?? 'box';
}

export function FlowView({ scene, camera = false, whole = false, reveal }: { scene: FlowScene; camera?: boolean; whole?: boolean; reveal?: readonly string[] }) {
  const full = useMemo(() => layoutFlow(scene), [scene]);
  // Only what the story has reached so far is drawn; the rest of the diagram appears step by step.
  const layout = useMemo(() => {
    if (!reveal) return full;
    const shown = new Set(reveal);
    const nodes = full.nodes.filter((n) => shown.has(n.id));
    // Before anything has been reached, a diagram with groups shows its empty floor tiles; one without shows where it starts.
    const groups = nodes.length === 0 ? full.groups : full.groups.filter((g) => g.nodes.some((id) => shown.has(id)));
    if (nodes.length === 0 && groups.length === 0) return { ...full, nodes: full.nodes.slice(0, 1), edges: [], groups: [] };
    return { ...full, nodes, edges: full.edges.filter((e) => shown.has(`${e.from}->${e.to}`) && shown.has(e.from) && shown.has(e.to)), groups };
  }, [full, reveal]);
  // The learner's own view of the stage: wheel to zoom, drag to move. It is forgotten at the next step,
  // when the camera takes over again.
  const [nav, setNav] = useState({ zoom: 1, dx: 0, dy: 0 });
  const byHand = useRef(false);
  useEffect(() => setNav({ zoom: 1, dx: 0, dy: 0 }), [layout, whole]);
  // Which nodes this step has just made active: what the camera prefers when not everything fits.
  const before = useRef(new Map<string, string | undefined>());
  const fresh = useMemo(() => new Set(layout.nodes.filter((n) => (n.state === 'active' || n.state === 'error') && before.current.get(n.id) !== n.state).map((n) => n.id)), [layout]);
  useEffect(() => {
    before.current = new Map(layout.nodes.map((n) => [n.id, n.state]));
  }, [layout]);
  const target = useMemo(() => {
    const frame = camera ? focusOf(layout, whole, fresh) : { x: 0, y: 0, w: layout.width, h: layout.height };
    if (nav.zoom === 1 && nav.dx === 0 && nav.dy === 0) return frame;
    const w = frame.w / nav.zoom;
    const h = frame.h / nav.zoom;
    return { x: frame.x + (frame.w - w) / 2 + nav.dx, y: frame.y + (frame.h - h) / 2 + nav.dy, w, h };
  }, [camera, whole, layout, fresh, nav]);
  // Where the camera is now. It eases to the target on every step; React and the animation both write the same value.
  const view = useRef(target);
  const uid = useId().replace(/[^a-zA-Z0-9]/g, '');
  const marker = (state: string | undefined) =>
    `url(#${uid}-${state === 'error' ? 'error' : state === 'idle' || !state ? 'idle' : 'on'})`;
  const summary = `Diagram: ${scene.nodes.map((n) => n.label).join(', ')}.`;
  const svg = useRef<SVGSVGElement>(null);

  // A diagram wider than its stage scrolls sideways. Keep whatever is active in view,
  // by moving the stage's own scroll position only.
  useEffect(() => {
    const el = svg.current;
    const scroller = el?.parentElement;
    if (!el || !scroller || scroller.scrollWidth <= scroller.clientWidth) return;
    const active = layout.nodes.filter((n) => n.state === 'active');
    const focus = active.length ? active : layout.nodes.filter((n) => n.state !== 'dim');
    if (focus.length === 0) return;
    const scale = el.getBoundingClientRect().width / layout.width;
    const left = Math.min(...focus.map((n) => n.x)) * scale;
    const right = Math.max(...focus.map((n) => n.x + n.w)) * scale;
    const target = (left + right) / 2 - scroller.clientWidth / 2;
    scroller.scrollTo({ left: Math.max(0, target), behavior: 'smooth' });
  }, [layout]);

  useEffect(() => {
    const el = svg.current;
    const from = view.current;
    if (!el || (from.x === target.x && from.y === target.y && from.w === target.w && from.h === target.h)) return;
    // A move made by hand is followed at once; only the camera's own moves glide.
    if (prefersReducedMotion() || byHand.current) {
      byHand.current = false;
      view.current = target;
      el.setAttribute('viewBox', viewBoxOf(target));
      return;
    }
    const start = performance.now();
    let frame = 0;
    const tick = (now: number) => {
      const t = Math.min(1, (now - start) / 620);
      const k = t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2;
      view.current = { x: from.x + (target.x - from.x) * k, y: from.y + (target.y - from.y) * k, w: from.w + (target.w - from.w) * k, h: from.h + (target.h - from.h) * k };
      el.setAttribute('viewBox', viewBoxOf(view.current));
      if (t < 1) frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [target]);

  // Diagram units per screen pixel, for turning a drag into a move.
  const unitsPerPixel = () => {
    const el = svg.current;
    return el && el.clientWidth > 0 ? Math.max(view.current.w / el.clientWidth, view.current.h / Math.max(1, el.clientHeight)) : 1;
  };
  const onWheel = (e: WheelEvent<SVGSVGElement>) => {
    byHand.current = true;
    setNav((n) => ({ ...n, zoom: Math.min(4, Math.max(0.6, n.zoom * Math.exp(-e.deltaY * 0.0016))) }));
  };
  const onDrag = (e: PointerEvent<SVGSVGElement>) => {
    if (e.buttons !== 1) return;
    const k = unitsPerPixel();
    byHand.current = true;
    setNav((n) => ({ ...n, dx: n.dx - e.movementX * k, dy: n.dy - e.movementY * k }));
  };
  const hand = camera ? { onWheel, onPointerMove: onDrag, onPointerDown: (e: PointerEvent<SVGSVGElement>) => e.currentTarget.setPointerCapture(e.pointerId), 'data-movable': true } : {};

  return (
    <svg
      ref={svg}
      {...hand}
      className="nxv-svg nxv-flow"
      viewBox={viewBoxOf(view.current)}
      style={{ maxWidth: layout.width, minWidth: Math.min(layout.width, 540), ['--nxv-w' as string]: `${layout.width}px` }}
      role="img"
      aria-label={summary}
    >
      <defs>
        {(['idle', 'on', 'error'] as const).map((k) => (
          <marker key={k} id={`${uid}-${k}`} viewBox="0 0 12 12" refX="10" refY="6" markerWidth="11" markerHeight="11" markerUnits="userSpaceOnUse" orient="auto-start-reverse">
            <path d="M1.5 1.6Q1 6 1.5 10.400L10.800 6.700Q11.600 6 10.800 5.300Z" className={`nxv-arrowhead is-${k}`} />
          </marker>
        ))}
      </defs>

      {layout.groups.map((g) => (
        <g key={g.key} className={cx('nxv-group', `nxv-tone-${g.tone ?? 'neutral'}`)}>
          {/* A group is a tile on the floor that its nodes stand on. */}
          <path d={rounded(g.points, 20)} />
          <text x={(g.points[0] as [number, number])[0]} y={(g.points[0] as [number, number])[1] - 8} textAnchor="middle">
            {g.label}
          </text>
        </g>
      ))}

      {layout.edges.map((e) => (
        <g key={e.key} className={cx('nxv-edge', `is-${e.state ?? 'idle'}`, e.dashed && 'is-dashed')}>
          {/* pathLength=1 lets one CSS rule draw any wire from end to end, whatever its real length. */}
          <path d={e.d} className="nxv-edge-line" markerEnd={marker(e.state)} pathLength={e.dashed ? undefined : 1} />
          {(e.state === 'flow' || e.state === 'active') && <Packets d={e.d} count={e.state === 'flow' ? 3 : 1} />}
        </g>
      ))}

      {layout.nodes.map((n) => {
        const mid = n.w / 2;
        // The layout has already found a free place for the name pill; here it is only drawn, relative to the node.
        const plate = { x: n.plate.x - n.x, y: n.plate.y - n.y, w: n.plate.w, h: n.plate.h };
        const centre = plate.x + plate.w / 2;
        return (
          <g key={n.id} className={cx('nxv-node', `nxv-tone-${n.tone ?? 'neutral'}`, `is-${n.state ?? 'idle'}`)} style={{ transform: `translate(${n.x}px, ${n.y}px)` }}>
            <title>{n.sub ? `${n.label} — ${n.sub}` : n.label}</title>
            {/* The inner group is what arrives and what lifts, so the node's position stays a plain translate. */}
            <g className="nxv-node-body">
              <NodeShape kind={shapeOf(n)} cx={mid} icon={iconOf(n)} face={n.face} />
            </g>
            {plate.w > 0 && (
            <g className="nxv-node-plate">
              <rect x={plate.x} y={plate.y + 2.5} width={plate.w} height={plate.h} rx={13} className="nxv-pill-drop" />
              <rect x={plate.x} y={plate.y} width={plate.w} height={plate.h} rx={13} />
              <text x={centre} y={plate.y + 19.5} textAnchor="middle" className="nxv-node-label">
                {n.name || n.note}
              </text>
              {n.name && n.note && (
                <text x={centre} y={plate.y + 36} textAnchor="middle" className="nxv-node-sub">
                  {n.note}
                </text>
              )}
            </g>
            )}
          </g>
        );
      })}

      {/* Wire labels are drawn last, as pills, so a node never hides what a wire carries. */}
      {layout.edges
        .filter((e) => e.label)
        .map((e) => {
          const label = e.label as string;
          const w = e.labelW;
          return (
            <g key={`l-${e.key}`} className={cx('nxv-edge-pill', `is-${e.state ?? 'idle'}`)} transform={`translate(${e.labelX} ${e.labelY})`}>
              <rect x={-w / 2} y={-10} width={w} height={25} rx={12.5} className="nxv-pill-drop" />
              <rect x={-w / 2} y={-12.5} width={w} height={25} rx={12.5} />
              {/* The arrow on the pill says the label belongs to a wire, not to a shape. */}
              <path d={`M${-w / 2 + 11} 0h9m-3.500-3.500 3.500 3.500-3.500 3.500`} className="nxv-pill-arrow" />
              <text textAnchor="middle" x={9} y={4.2}>
                {label}
              </text>
            </g>
          );
        })}
    </svg>
  );
}

/**
 * Dots that travel along a wire. Declarative SVG motion: no timers, no layout,
 * and the browser pauses it when the tab is hidden. Hidden under reduced motion.
 */
function Packets({ d, count, once = false, tone }: { d: string; count: number; once?: boolean; tone?: 'ref' }) {
  const dur = once ? 0.7 : 1.5;
  return (
    <g className={cx('nxv-packets', tone && `is-${tone}`)} aria-hidden="true">
      {Array.from({ length: count }, (_, i) => (
        <circle key={i} r={4.2} className="nxv-packet">
          <animateMotion dur={`${dur}s`} begin={`${((dur / count) * i).toFixed(2)}s`} repeatCount={once ? 1 : 'indefinite'} fill="freeze" path={d} calcMode="spline" keyTimes="0;1" keySplines="0.4 0 0.2 1" />
          <animate attributeName="opacity" dur={`${dur}s`} begin={`${((dur / count) * i).toFixed(2)}s`} repeatCount={once ? 1 : 'indefinite'} fill="freeze" values="0;1;1;0" keyTimes="0;0.12;0.85;1" />
        </circle>
      ))}
    </g>
  );
}
