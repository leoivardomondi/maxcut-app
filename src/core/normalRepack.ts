import type { OptimizedSheet, PlacedPart } from './types';

const EPS = 1e-7;
const EMPTY: Shape[] = [];
type Shape = { w: number; h: number } & (
  { group: number } | { first: Shape; second: Shape; horizontal: boolean }
);

// Enumerate slicing trees for two donor sheets. A digit in a mixed-radix
// index counts copies of one oriented size, so identical pieces never
// generate permutations. Each rectangle includes one trailing kerf.
export function repackTwo(stock: OptimizedSheet, groups: PlacedPart[][], budget: { nodes: number }) {
  const numGroups = groups.length;
  let totalParts = 0;
  for (let i = 0; i < numGroups; i++) totalParts += groups[i].length;
  if (totalParts > 64 || budget.nodes <= 0) return;
  const k = stock.kerf;
  const width = stock.sheetLength - stock.trimLeft - stock.trimRight + k;
  const height = stock.sheetWidth - stock.trimTop - stock.trimBottom + k;
  const maxArea = width * height + EPS;
  const maxW = width + EPS;
  const maxH = height + EPS;

  const units = new Int32Array(numGroups);
  const groupLens = new Int32Array(numGroups);
  const groupW = new Float64Array(numGroups);
  const groupH = new Float64Array(numGroups);
  let states = 1;
  let totalArea = 0;
  for (let i = 0; i < numGroups; i++) {
    const group = groups[i];
    const len = group.length;
    if (!len) return;
    const w = group[0].width + k, h = group[0].height + k;
    if (w > maxW || h > maxH) return;
    totalArea += len * w * h;
    units[i] = states;
    groupLens[i] = len;
    groupW[i] = w;
    groupH[i] = h;
    states *= len + 1;
    if (states > 131072) return;
  }
  if (totalArea > 2 * width * height + EPS) return;

  const areas = new Float64Array(states);
  const memo: (Shape[] | undefined)[] = new Array(states);
  memo[0] = EMPTY;
  for (let i = 0; i < numGroups; i++) {
    const w = groupW[i], h = groupH[i], area = w * h;
    const step = units[i];
    memo[step] = [{ w, h, group: i }];
    const end = step * (groupLens[i] + 1);
    for (let j = step; j < end; j++) areas[j] = areas[j - step] + area;
  }

  function shapes(id: number): Shape[] {
    const cached = memo[id];
    if (cached !== undefined) return cached;
    if (areas[id] > maxArea) {
      memo[id] = EMPTY;
      return EMPTY;
    }
    const result: Shape[] = [];
    memo[id] = result;
    // The same inventory in a smaller bounding box fits anywhere
    // the larger box could fit.
    function add(w: number, h: number, first: Shape, second: Shape, horizontal: boolean) {
      if (w > maxW || h > maxH) return;
      const wEps = w + EPS, hEps = h + EPS;
      for (let idx = 0; idx < result.length; idx++) {
        const r = result[idx];
        if (r.w <= wEps && r.h <= hEps) return;
      }
      const wMin = w - EPS, hMin = h - EPS;
      for (let idx = result.length - 1; idx >= 0; idx--) {
        const r = result[idx];
        if (r.w >= wMin && r.h >= hMin) {
          result[idx] = result[result.length - 1];
          result.pop();
        }
      }
      result.push({ w, h, first, second, horizontal });
    }
    const activeStep: number[] = [];
    const activeCount: number[] = [];
    for (let i = 0; i < numGroups; i++) {
      const step = units[i];
      const n = Math.floor(id / step) % (groupLens[i] + 1);
      if (n > 0) {
        activeStep.push(step);
        activeCount.push(n);
      }
    }
    const activeLen = activeStep.length;
    const halfId = id >> 1;
    function split(i: number, left: number) {
      if (left > halfId || budget.nodes <= 0) return;
      if (i < activeLen) {
        const step = activeStep[i];
        const copies = activeCount[i];
        for (let n = 0; n <= copies; n++) {
          const next = left + n * step;
          if (next > halfId) break;
          split(i + 1, next);
          if (budget.nodes <= 0) return;
        }
      } else if (left > 0) {
        const right = id - left;
        if (areas[left] > maxArea || areas[right] > maxArea) return;
        budget.nodes--;
        const aList = shapes(left);
        if (!aList.length) return;
        const bList = shapes(right);
        if (!bList.length) return;
        for (let ai = 0; ai < aList.length; ai++) {
          const a = aList[ai];
          const aw = a.w, ah = a.h;
          for (let bi = 0; bi < bList.length; bi++) {
            const b = bList[bi];
            const bw = b.w, bh = b.h;
            const sw = aw + bw;
            if (sw <= maxW) {
              const mh = ah > bh ? ah : bh;
              if (mh <= maxH) add(sw, mh, a, b, false);
            }
            const sh = ah + bh;
            if (sh <= maxH) {
              const mw = aw > bw ? aw : bw;
              if (mw <= maxW) add(mw, sh, a, b, true);
            }
          }
        }
      }
    }
    split(0, 0);
    return result;
  }

  const used = new Int32Array(numGroups);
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
  // In large searches, keep long runs of identical pieces together.
  // Orient each partition by its long rip, then minimize the pieces
  // separated from the two most frequent families on opposite sheets.
  const rip = groups.findIndex(g => g.length === 1 && g[0].width > width * 0.85);
  const rankRuns = states > 65536 && rip >= 0 && groups[1]?.length > 1;
  const count = (id: number, i: number) => Math.floor(id / units[i]) % (groupLens[i] + 1);
  const partitions: number[][] = [];
  const halfStates = states / 2;
  for (let id = 1; id < halfStates; id++) {
    const other = states - 1 - id;
    if (areas[id] > maxArea || areas[other] > maxArea) continue;
    const i = rankRuns && !count(id, rip) ? other : id;
    const rank = rankRuns ? groupLens[0] - count(i, 0) + count(i, 1) : 0;
    (partitions[rank] ??= []).push(i);
  }
  for (const bucket of partitions) for (const i of bucket ?? []) {
    if (budget.nodes <= 0) return;
    const rest = states - 1 - i;
    const a = shapes(i)[0];
    if (!a || budget.nodes <= 0) continue;
    const b = shapes(rest)[0];
    if (!b || budget.nodes <= 0) continue;
    return [a, b].map(shape => {
      const parts: PlacedPart[] = [];
      place(shape, stock.trimLeft, stock.trimTop, parts);
      return parts;
    });
  }
}
