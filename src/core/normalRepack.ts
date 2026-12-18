import type { OptimizedSheet, PlacedPart } from './types';

const EPS = 1e-7;
type Shape = { w: number; h: number } & (
  { group: number } | { first: Shape; second: Shape; horizontal: boolean }
);

// Enumerate slicing trees for two donor sheets. A digit in a mixed-radix
// index counts copies of one oriented size, so identical pieces never
// generate permutations. Each rectangle includes one trailing kerf.
export function repackTwo(stock: OptimizedSheet, groups: PlacedPart[][], budget: { nodes: number }) {
  if (groups.reduce((n, g) => n + g.length, 0) > 64 || budget.nodes <= 0) return;
  const k = stock.kerf;
  const width = stock.sheetLength - stock.trimLeft - stock.trimRight + k;
  const height = stock.sheetWidth - stock.trimTop - stock.trimBottom + k;
  const units: number[] = [];
  let states = 1;
  for (const group of groups) {
    units.push(states);
    states *= group.length + 1;
    if (!group.length || states > 65536) return;
  }
  const areas = new Float64Array(states);
  const memo = new Map<number, Shape[]>();
  for (const [i, group] of groups.entries()) {
    const w = group[0].width + k, h = group[0].height + k;
    if (w > width + EPS || h > height + EPS) return;
    const step = units[i];
    memo.set(step, [{ w, h, group: i }]);
    for (let j = step; j < step * (group.length + 1); j++) areas[j] = areas[j - step] + w * h;
  }

  function shapes(id: number): Shape[] {
    const cached = memo.get(id);
    if (cached) return cached;
    const result: Shape[] = [];
    memo.set(id, result);
    // The same inventory in a smaller bounding box fits anywhere
    // the larger box could fit.
    function add(w: number, h: number, first: Shape, second: Shape, horizontal: boolean) {
      if (w > width + EPS || h > height + EPS) return;
      for (const r of result) if (r.w <= w + EPS && r.h <= h + EPS) return;
      for (let i = result.length - 1; i >= 0; i--) {
        if (result[i].w >= w - EPS && result[i].h >= h - EPS) result.splice(i, 1);
      }
      result.push({ w, h, first, second, horizontal });
    }
    function split(i: number, left: number) {
      if (left * 2 > id || budget.nodes <= 0) return;
      if (i < groups.length) {
        const step = units[i], count = Math.floor(id / step) % (groups[i].length + 1);
        for (let n = 0; n <= count; n++) split(i + 1, left + n * step);
      } else if (left) {
        budget.nodes--;
        for (const a of shapes(left)) for (const b of shapes(id - left)) {
          add(a.w + b.w, Math.max(a.h, b.h), a, b, false);
          add(Math.max(a.w, b.w), a.h + b.h, a, b, true);
        }
      }
    }
    split(0, 0);
    return result;
  }

  const used = groups.map(() => 0);
  function place(shape: Shape, x: number, y: number, parts: PlacedPart[]) {
    if ('group' in shape) {
      const i = shape.group;
      parts.push({ ...groups[i][used[i]++], x, y });
    } else {
      place(shape.first, x, y, parts);
      place(shape.second, x + (shape.horizontal ? 0 : shape.first.w),
        y + (shape.horizontal ? shape.first.h : 0), parts);
    }
  }
  for (let i = 1; i < states / 2 && budget.nodes > 0; i++) {
    const rest = states - 1 - i;
    if (Math.max(areas[i], areas[rest]) > width * height + EPS) continue;
    const a = shapes(i)[0], b = a && shapes(rest)[0];
    if (!b || budget.nodes <= 0) continue;
    return [a, b].map(shape => {
      const parts: PlacedPart[] = [];
      place(shape, stock.trimLeft, stock.trimTop, parts);
      return parts;
    });
  }
}
