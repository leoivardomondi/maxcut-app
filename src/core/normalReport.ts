import type { OptimizedSheet as Board, PlacedPart as Part } from './types';

const size = (p: Part) => [p.width, p.height, p.rotated].join('/');
const area = (parts: Part[]) => parts.reduce((a, p) => a + p.width * p.height, 0);
const EPS = 1e-7;

function group<T>(values: T[], key: (v: T) => string) {
  const groups = new Map<string, T[]>();
  for (const value of values) {
    const k = key(value);
    if (!groups.has(k)) groups.set(k, []);
    groups.get(k)!.push(value);
  }
  return [...groups.values()];
}

// Normal uses the first occurrence of a size to assign its symbol.
// Scan across bands when there is a long rip, down columns otherwise.
// These tolerances are empirical, as are the report priorities below.
function readingOrder(parts: Part[], stock: Board) {
  const horizontal = parts.some(p => p.width >= stock.sheetLength * 0.85);
  const run = group(parts, size).some(g => g.length >= 6);
  const primary = horizontal ? (p: Part) => p.y : (p: Part) => p.x + (run ? 0 : p.width / 2);
  const second = horizontal ? (p: Part) => p.x : (p: Part) => p.y;
  const gap = run ? EPS : horizontal ? stock.sheetWidth / 8 : stock.sheetLength / 25;
  const sorted = [...parts].sort((a, b) => primary(a) - primary(b));
  const out: Part[] = [];
  while (sorted.length) {
    const end = sorted.findIndex(p => primary(p) > primary(sorted[0]) + gap);
    out.push(...sorted.splice(0, end < 0 ? sorted.length : end).sort((a, b) => second(a) - second(b)));
  }
  // With a long rip over a stepped return, read the columns of the
  // return first and the final thin trim strip last.
  if (horizontal && out[0].width >= stock.sheetLength * 0.85 &&
    out.some(p => p.height < stock.sheetWidth / 16)) {
    const [first, ...rest] = out;
    const trim = (p: Part) => Number(p.height < stock.sheetWidth / 16);
    return [first, ...rest.sort((a, b) => trim(a) - trim(b) || a.x - b.x || a.y - b.y)];
  }
  return out;
}

const edges = (p: Part) => Object.values(p.edging ?? {}).filter(Boolean).length;

// Keep like edges together within a run. When two edge variants share
// equal-capacity runs, taper the share of the more heavily edged variant
// from fuller sheets to emptier ones. Move entire instances with all
// their machining, never just an ID or an edge label.
export function prepareRuns(layouts: Part[][], stock: Board) {
  const ordered = layouts.map(parts => readingOrder(parts, stock));
  const slots = ordered.flatMap(parts => parts.map((part, index) => ({ part, parts, index })));
  for (const family of group(slots, s => size(s.part))) {
    const variants = group(family, s => JSON.stringify(s.part.edging));
    if (variants.length < 2) continue;
    const runs = new Map<Part[], typeof family>();
    for (const slot of family) {
      if (!runs.has(slot.parts)) runs.set(slot.parts, []);
      runs.get(slot.parts)!.push(slot);
    }
    const rows = [...runs.values()].sort((a, b) => area(b[0].parts) - area(a[0].parts));
    const capacity = rows[0].length;
    const [a, b] = variants.sort((a, b) => edges(b[0].part) - edges(a[0].part));
    const taper = variants.length === 2 && edges(a[0].part) > edges(b[0].part) &&
      rows.length > 1 && rows.every(row => row.length === capacity) && a.length === b.length;
    // Paired quotas must sum to capacity, including half-unit ties.
    const quota = (i: number) => Math.round(capacity * (rows.length - i) / (rows.length + 1));
    for (const [i, row] of rows.entries()) {
      let items;
      if (taper) {
        const n = i < rows.length / 2 ? quota(i) : capacity - quota(rows.length - i - 1);
        const first = a.splice(0, n), second = b.splice(0, capacity - n);
        items = first.length > second.length ? first.concat(second) : second.concat(first);
      } else {
        items = group(row, s => JSON.stringify(s.part.edging)).sort((a, b) => b.length - a.length).flat();
      }
      if (items.length !== row.length) return;
      row.forEach(({ parts, index, part }, j) => {
        parts[index] = { ...items[j].part, x: part.x, y: part.y };
      });
    }
  }
  return ordered;
}

// Calibrated scheduling hypothesis for a complete batch of runs. Very
// full sheets lead. Defer narrow stacks and broad rip returns until the
// mixed sheets are finished. Preserve strict fill order at the tail.
function priority(s: Board) {
  const w = s.sheetLength, h = s.sheetWidth;
  const fill = s.usedAreaSqIn / s.totalSheetAreaSqIn;
  const groups = group(s.parts, size);
  if (fill >= 0.95) return [0, -fill];
  if (fill < 0.9) return [6, -fill];
  if (groups.some(g => g.length >= 6)) return [3, -fill];
  const long = s.parts.filter(p => p.width >= w * 0.85);
  if (long.some(p => p.height > h * 0.45) &&
    s.parts.every(p => p.width > w * 0.2 && (p.width <= w / 2 || p.width >= w * 0.85))) {
    return s.parts.some(p => p.height > h * 0.49) ? [4, -fill] : [5, s.parts.length - fill];
  }
  // Charge a setup allowance for each size and each pair of
  // different sizes run in the same quantity. Favor gang cuts.
  const runs = group(groups.filter(g => g.length >= 3), g => String(g.length));
  const pairs = runs.reduce((sum, r) => sum + r.length * (r.length - 1) / 2, 0);
  const allowance = (0.6 * groups.length + 4 * pairs - (long.length >= 2 ? 3 : 0)) * s.kerf / h;
  return [fill >= 0.93 ? 1 : 2, allowance - fill];
}

export function orderRuns(sheets: Board[]) {
  const keys = new Map(sheets.map(s => [s, priority(s)]));
  sheets.sort((a, b) => {
    const x = keys.get(a)!, y = keys.get(b)!;
    return x[0] - y[0] || x[1] - y[1];
  });
}
