import { describe, expect, it } from 'vitest';
import { tokenize } from '../src/code/tokenize';
import { layoutFlow } from '../src/layout/flow';
import { toIsometric } from '../src/layout/iso';
import { checkScene, sceneSchema } from '../src/schema';

describe('flow layout', () => {
  const scene = {
    kind: 'flow' as const,
    nodes: [
      { id: 'a', label: 'A', col: 0, row: 0 },
      { id: 'b', label: 'B', col: 1, row: 0 },
      { id: 'c', label: 'C', col: 1, row: 1 },
    ],
    edges: [
      { from: 'a', to: 'b' },
      { from: 'b', to: 'c' },
    ],
    groups: [{ label: 'G', nodes: ['b', 'c'] }],
  };

  it('places nodes on an inclined floor without overlap and inside the canvas', () => {
    const l = layoutFlow(scene);
    const [a, b, c] = l.nodes;
    // One step along a row goes right and down; one step along a column goes left and down.
    expect(b!.x).toBeGreaterThan(a!.x + a!.w);
    expect(b!.y).toBeGreaterThan(a!.y);
    expect(c!.x).toBeLessThan(b!.x);
    expect(c!.y).toBeGreaterThan(b!.y);
    const apart = (p: (typeof l.nodes)[number], q: (typeof l.nodes)[number]) => p.x + p.w <= q.x || q.x + q.w <= p.x || p.y + p.h <= q.y || q.y + q.h <= p.y;
    for (const p of l.nodes) for (const q of l.nodes) if (p !== q) expect(apart(p, q)).toBe(true);
    for (const n of l.nodes) {
      expect(n.x).toBeGreaterThanOrEqual(0);
      expect(n.y).toBeGreaterThanOrEqual(0);
      expect(n.x + n.w).toBeLessThanOrEqual(l.width);
      expect(n.y + n.h).toBeLessThanOrEqual(l.height);
    }
  });

  it('draws a straight inclined wire between neighbours in a row and lays a tile under a group', () => {
    const l = layoutFlow(scene);
    const [, x1, y1, x2, y2] = /^M([\d.]+) ([\d.]+)L([\d.]+) ([\d.]+)$/.exec(l.edges[0]!.d)!.map(Number);
    expect((y2! - y1!) / (x2! - x1!)).toBeCloseTo(0.5, 1);
    const g = l.groups[0]!;
    expect(g.points).toHaveLength(4);
    for (const id of ['b', 'c']) {
      const n = l.nodes.find((x) => x.id === id)!;
      expect(n.x).toBeGreaterThan(g.x);
      expect(n.y + n.h).toBeLessThan(g.y + g.h);
    }
  });

  it('gives the same result for the same scene', () => {
    expect(layoutFlow(scene)).toEqual(layoutFlow(scene));
  });
});

describe('memory layout', () => {
  const scene = {
    kind: 'memory' as const,
    stack: [
      { frame: 'main()', vars: [{ name: 'p', ref: 'o1' }, { name: 'n', value: '3' }] },
      { frame: 'helper()', vars: [{ name: 'q', ref: 'o1' }] },
    ],
    heap: [
      { id: 'o1', type: 'Person', fields: [{ name: 'name', ref: 's1' }] },
      { id: 's1', type: 'String', value: '"Asha"', region: 'pool' as const },
    ],
  };

  it('becomes an isometric scene: a tile per variable, a solid per object, a wire per reference', () => {
    const flow = toIsometric(scene);
    expect(flow.nodes.filter((n) => n.shape === 'tile')).toHaveLength(3);
    expect(flow.nodes.filter((n) => n.shape === 'store').map((n) => n.label)).toEqual(['Person', 'String']);
    expect(flow.edges).toHaveLength(3);
    expect(flow.edges!.filter((e) => e.to === 'o:o1')).toHaveLength(2);
    expect(flow.groups!.map((g) => g.label)).toEqual(['stack: main()', 'stack: helper()', 'heap', 'string pool']);
  });

  it('lays out like any other scene, with nothing on top of anything else', () => {
    const l = layoutFlow(toIsometric(scene));
    const shapes = l.nodes.map((n) => ({ x: n.x + (n.w - 112) / 2, y: n.y, w: 112, h: n.h }));
    shapes.forEach((a, i) => shapes.forEach((b, j) => i < j && expect(a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h).toBe(false)));
  });

  it('turns every other kind into the same scene', () => {
    const cells = toIsometric({ kind: 'cells', rows: [{ label: 'data', indices: true, cells: ['a', { v: 'b', state: 'new' }, ''], pointers: [{ at: 2, label: 'size' }] }] });
    expect(cells.nodes.map((n) => [n.face, n.label, n.state])).toEqual([['a', '0', 'idle'], ['b', '1', 'active'], ['', '2 ▲ size', 'dim']]);
    const buckets = toIsometric({ kind: 'buckets', buckets: [{ entries: [{ k: 'x', v: '1' }, { k: 'y' }] }, { entries: [] }] });
    expect(buckets.nodes).toHaveLength(4);
    expect(buckets.edges).toHaveLength(2);
    const lanes = toIsometric({ kind: 'lanes', lanes: [{ id: 't1', label: 'T1', state: 'running' }, { id: 't2', label: 'T2', state: 'blocked' }], lock: { label: 'lock', owner: 't1', waiting: ['t2'] } });
    expect(lanes.edges!.map((e) => e.label)).toEqual(['holds', 'waits']);
  });
});

describe('scene checks', () => {
  it('reports references that do not resolve', () => {
    const scene = sceneSchema.parse({ kind: 'memory', stack: [{ frame: 'main()', vars: [{ name: 'p', ref: 'missing' }] }] });
    expect(checkScene(scene)).toEqual(['main() › p points at unknown heap object "missing"']);
    const flow = sceneSchema.parse({ kind: 'flow', nodes: [{ id: 'a', label: 'A', col: 0, row: 0 }], edges: [{ from: 'a', to: 'zz' }] });
    expect(checkScene(flow)).toEqual(['edge to unknown node "zz"']);
  });

  it('rejects unknown fields so typos in lessons are caught', () => {
    expect(sceneSchema.safeParse({ kind: 'cells', rows: [{ cells: ['a'], colour: 'red' }] }).success).toBe(false);
  });
});

describe('tokenizer', () => {
  it('classifies Java tokens and keeps the text intact', () => {
    const code = 'int x = 42; // answer\nString s = "hi";\n';
    const lines = tokenize(code, 'java');
    expect(lines).toHaveLength(2);
    expect(lines.map((l) => l.map((t) => t.text).join('')).join('\n') + '\n').toBe(code);
    const kinds = Object.fromEntries(lines.flat().map((t) => [t.text, t.kind]));
    expect(kinds.int).toBe('keyword');
    expect(kinds['42']).toBe('number');
    expect(kinds['// answer']).toBe('comment');
    expect(kinds.String).toBe('type');
    expect(kinds['"hi"']).toBe('string');
  });

  it('splits a block comment across lines', () => {
    const lines = tokenize('/* a\n b */ x', 'java');
    expect(lines[0]![0]).toEqual({ kind: 'comment', text: '/* a' });
    expect(lines[1]![0]).toEqual({ kind: 'comment', text: ' b */' });
  });
});

describe('flow layout: crowded diagrams', () => {
  // A dense picture with half-step positions, long names and labelled wires in every direction.
  const ids = Array.from({ length: 14 }, (_, i) => `n${i}`);
  const scene = {
    kind: 'flow' as const,
    nodes: ids.map((id, i) => ({ id, label: i % 3 === 0 ? `A fairly long name ${i}` : `Node ${i}`, sub: 'a second line of text', col: (i % 5) * 0.5 + Math.floor(i / 5), row: Math.floor(i / 5) + (i % 2) * 0.5 })),
    edges: ids.slice(1).map((id, i) => ({ from: ids[i] as string, to: id, label: i % 2 === 0 ? 'carries this' : undefined })),
  };
  const hit = (a: { x: number; y: number; w: number; h: number }, b: { x: number; y: number; w: number; h: number }) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;

  it('keeps shapes apart, and puts every name and wire label where nothing else is', () => {
    const l = layoutFlow(scene);
    const shapes = l.nodes.map((n) => ({ x: n.x + (n.w - 112) / 2, y: n.y, w: 112, h: n.h }));
    const plates = l.nodes.map((n) => n.plate);
    const pills = l.edges.filter((e) => e.label).map((e) => ({ x: e.labelX - e.labelW / 2, y: e.labelY - 12.5, w: e.labelW, h: 25 }));
    shapes.forEach((s, i) => shapes.forEach((t, j) => i < j && expect(hit(s, t)).toBe(false)));
    plates.forEach((p, i) => {
      shapes.forEach((s, j) => i !== j && expect(hit(p, s)).toBe(false));
      plates.forEach((q, j) => i < j && expect(hit(p, q)).toBe(false));
    });
    pills.forEach((p) => {
      shapes.forEach((s) => expect(hit(p, s)).toBe(false));
      plates.forEach((q) => expect(hit(p, q)).toBe(false));
    });
    for (const r of [...shapes, ...plates, ...pills]) {
      expect(r.x).toBeGreaterThanOrEqual(0);
      expect(r.y).toBeGreaterThanOrEqual(0);
      expect(r.x + r.w).toBeLessThanOrEqual(l.width);
      expect(r.y + r.h).toBeLessThanOrEqual(l.height);
    }
  });
});
