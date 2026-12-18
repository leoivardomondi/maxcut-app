// Offline check for the numbered Normal report. Never imported by the optimizer.
// Enumerate full guillotine splits at the far edge of a finished panel, with
// the same trims and kerf as the job. Count distinct trees, ignoring the order
// in which independent branches would run on a saw.
import type { OptimizedSheet, OptimizationSettings } from '../src/core/types';

type Summary = { trees: number; largest: number };
type Node = {
  min: number;
  cuts: { first: Node; second: Node; length: number }[];
  totals: Map<number, Summary>;
};

export function auditTravel(sheet: OptimizedSheet, groupMm: number, settings: OptimizationSettings) {
  // This fixture has half-millimetre resolution, including the kerf.
  const mm = (inch: number) => Math.round(inch * 50.8) / 2;
  const trimTravel = sheet.cuts.filter(c => c.stage === 0).reduce((total, c) =>
    total + mm(Math.hypot(c.x1 - c.x2, c.y1 - c.y2)), 0);
  const target = groupMm / sheet.repeatCount - trimTravel;
  const kerf = mm(sheet.kerf);
  const minX = settings.minReusableOffcutDimension * 25.4;
  const minY = (settings.minReusableOffcutWidth ?? settings.minReusableOffcutDimension) * 25.4;
  const parts = sheet.parts.map(p => [p.x, p.y, p.x + p.width, p.y + p.height].map(mm));
  const nodes = new Map<string, Node>();

  function build(box: number[], inside: number[][]): Node {
    const key = box.join();
    const cached = nodes.get(key);
    if (cached) return cached;
    const w = box[2] - box[0], h = box[3] - box[1];
    const node: Node = { min: Infinity, cuts: [], totals: new Map() };
    if (!inside.length || (inside.length === 1 && inside[0].every((v, j) => v === box[j]))) {
      node.min = 0;
      node.totals.set(0, { trees: 1, largest: !inside.length && w >= minX && h >= minY ? w * h : 0 });
    } else {
      for (const axis of [0, 1]) {
        const end = axis + 2;
        for (const at of new Set(inside.map(p => p[end]))) {
          if (at >= box[end]) continue;
          const before = inside.filter(p => p[end] <= at);
          const after = inside.filter(p => p[axis] >= at + kerf);
          if (before.length + after.length !== inside.length) continue;
          const a = box.slice(), b = box.slice();
          a[end] = at;
          b[axis] = Math.min(box[end], at + kerf);
          const first = build(a, before), second = build(b, after);
          const length = axis === 0 ? h : w;
          node.min = Math.min(node.min, first.min + second.min + length);
          node.cuts.push({ first, second, length });
        }
      }
    }
    nodes.set(key, node);
    return node;
  }

  const root = build([sheet.trimLeft, sheet.trimTop, sheet.sheetLength - sheet.trimRight,
    sheet.sheetWidth - sheet.trimBottom].map(mm), parts);
  // Each subtree can spend at most the whole sheet's excess over its minimum.
  // Children were inserted before parents, so their totals are already known.
  const slack = target - root.min;
  for (const node of nodes.values()) {
    for (const { first, second, length } of node.cuts) {
      if (length + first.min + second.min > node.min + slack) continue;
      for (const [x, a] of first.totals) for (const [y, b] of second.totals) {
        const distance = x + y + length;
        if (distance > node.min + slack) continue;
        const old = node.totals.get(distance);
        const trees = (old?.trees ?? 0) + a.trees * b.trees;
        if (!Number.isSafeInteger(trees)) throw Error('Cut tree count exceeds integer precision');
        node.totals.set(distance, { trees, largest: Math.max(old?.largest ?? 0, a.largest, b.largest) });
      }
    }
  }
  return root.totals.get(target);
}
