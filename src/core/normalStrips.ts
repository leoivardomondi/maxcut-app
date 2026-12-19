import type { OptimizedSheet as Sheet, PlacedPart as Part } from './types';

const EPS = 1e-5;
const equal = (a: number, b: number) => Math.abs(a - b) <= EPS;
const top = (p: Part, s: Sheet) => equal(p.y, s.trimTop);
const left = (p: Part, s: Sheet) => equal(p.x, s.trimLeft);

// A repeated stack can finish with a single row of shorter blanks.
// That row gets the first symbol when it fits inside the first column.
// A row spanning several columns belongs to the whole grid instead.
export function firstColumnRow(sheet: Sheet) {
  const { parts, kerf } = sheet;
  const head = parts.find(p => left(p, sheet) && top(p, sheet));
  if (!head) return;
  const column = parts.filter(p => p.x < head.x + head.width - EPS);
  const stack = column.filter(p => left(p, sheet) && equal(p.width, head.width) && equal(p.height, head.height));
  if (stack.length < 2) return;
  const y = head.y + stack.length * (head.height + kerf);
  const row = column.filter(p => equal(p.y, y));
  if (row.length < 2 || row.length + stack.length !== column.length || row[0].height >= head.height) return;
  if (row.every(p => equal(p.width, row[0].width) && equal(p.height, row[0].height) &&
    p.x + p.width <= head.x + head.width + EPS)) return row[0];
}

// Try every complete rectangular grid of the larger family with a single
// stack alongside. A partially filled row can otherwise break that stack
// into several shorter runs even when all the pieces fit in the same band.
export function* gridWithEndStack(sheet: Sheet) {
  const { parts, kerf, trimLeft, trimTop } = sheet;
  if (parts.length < 6) return;
  const largest = parts.reduce((a, b) => a.width * a.height >= b.width * b.height ? a : b);
  const same = (a: Part, b: Part) => a.width === b.width && a.height === b.height;
  const grid = parts.filter(p => same(p, largest));
  const tail = parts.filter(p => !same(p, largest));
  if (grid.length < 4 || tail.length < 2 || !tail.every(p => same(p, tail[0]))) return;
  const step = largest.width + kerf;
  const rise = largest.height + kerf;
  const depth = tail[0].height + kerf;
  for (let cols = 2; cols <= grid.length / 2; cols++) {
    if (grid.length % cols) continue;
    const rows = grid.length / cols;
    const end = trimLeft + cols * step;
    if (end + tail[0].width > sheet.sheetLength - sheet.trimRight + EPS ||
      trimTop + rows * rise - kerf > sheet.sheetWidth - sheet.trimBottom + EPS ||
      tail.length * depth > rows * rise + EPS) continue;
    yield [
      ...grid.map((p, i) => ({ ...p, x: trimLeft + (i % cols) * step, y: trimTop + Math.floor(i / cols) * rise })),
      ...tail.map((p, i) => ({ ...p, x: end, y: trimTop + i * depth })),
    ];
  }
}

// A uniform stack reads from top to bottom. In a stepped column the
// shorter panels finish first and get the earlier symbols.
function byColumn(parts: Part[]) {
  const columns = new Map<number, Part[]>();
  for (const p of parts) {
    if (!columns.has(p.x)) columns.set(p.x, []);
    columns.get(p.x)!.push(p);
  }
  return [...columns.entries()].sort(([a], [b]) => a - b).flatMap(([, column]) => {
    const uniform = column.every(p => equal(p.height, column[0].height));
    return column.sort((a, b) => (uniform ? 0 : a.width - b.width) || a.y - b.y);
  });
}

// After a wide crosscut, a family of narrow strips can run along the
// remaining length instead of breaking up the full width at every cut.
// Keep all other columns intact. Test the actual orientation permissions
// for every member, including instances from different input rows.
export function* endStrips(sheet: Sheet, canTurn: (part: Part) => boolean) {
  const { parts, kerf, trimTop, trimLeft } = sheet;
  const height = sheet.sheetWidth - trimTop - sheet.trimBottom;
  const head = parts.find(p => left(p, sheet) && top(p, sheet));
  if (!head || head.height < height * 0.9) return;
  const x = trimLeft + head.width + kerf;
  const room = sheet.sheetLength - sheet.trimRight - x;
  const tail = parts.filter(p => p !== head);
  if (tail.some(p => p.x < x - EPS)) return;
  const families = new Map<string, Part[]>();
  for (const p of tail) {
    const key = [p.width, p.height].join();
    if (!families.has(key)) families.set(key, []);
    families.get(key)!.push(p);
  }
  for (const run of families.values()) {
    const { width, height: length } = run[0];
    const span = run.length * (length + kerf) - kerf;
    if (run.length < 2 || length <= width || span < room * 0.9 || span > room + EPS || !run.every(canTurn)) continue;
    const rest = tail.filter(p => !run.includes(p));
    if (!rest.length) continue;
    const positions = new Map<number, number>();
    let cursor = x;
    for (const p of rest.sort((a, b) => a.x - b.x)) {
      if (!positions.has(p.x)) positions.set(p.x, cursor);
      cursor = Math.max(cursor, positions.get(p.x)! + p.width + kerf);
    }
    const moved = rest.map(p => ({ ...p, x: positions.get(p.x)!, y: p.y + width + kerf }));
    const rip = run.map((p, i) => ({ ...p, x: x + i * (length + kerf), y: trimTop,
      width: length, height: width, rotated: !p.rotated }));
    yield byColumn([head, ...rip, ...moved]);
  }
}

// Line up adjacent runs whose widths differ by only a saw pass or two.
// Put the matching panel first in the opening column and move the block
// behind the narrower run down by the difference to allow one long rip.
export function alignedRuns(sheet: Sheet) {
  const { parts, kerf, trimLeft, trimTop } = sheet;
  const leading = parts.filter(p => left(p, sheet)).sort((a, b) => a.y - b.y);
  if (leading.length < 2 || !top(leading[0], sheet)) return;
  const first = leading[0];
  const adjacent = parts.filter(p => top(p, sheet) && p !== first).sort((a, b) => a.x - b.x);
  if (adjacent.length < 2) return;
  const height = adjacent[0].height;
  let end = trimLeft + first.width;
  for (const p of adjacent) {
    if (!equal(p.height, height) || !equal(p.x, end + kerf)) return;
    end = p.x + p.width;
  }
  if (end - trimLeft < 0.9 * (sheet.sheetLength - trimLeft - sheet.trimRight)) return;
  const match = leading.find(p => p.height >= height - EPS && p.height <= height + 2 * kerf + EPS);
  if (!match || match === first) return;
  const prefix = leading.slice(0, leading.indexOf(match) + 1);
  for (const [i, p] of prefix.entries()) {
    if (!equal(p.width, first.width) || (i && !equal(p.y, prefix[i - 1].y + prefix[i - 1].height + kerf))) return;
  }
  const delta = match.height - height;
  return byColumn(parts.map(p => {
    if (p === match) return { ...p, y: trimTop };
    if (prefix.includes(p)) return { ...p, y: p.y + match.height + kerf };
    if (p.x >= trimLeft + first.width + kerf - EPS && !top(p, sheet)) return { ...p, y: p.y + delta };
    return p;
  }));
}

// With one dominant row per board, keep the extra piece in the offcut.
// On plain repeats, balance the short pieces around a single long one.
export function repeatRow(sheet: Sheet) {
  const { parts, kerf, trimTop, trimLeft } = sheet;
  const half = (sheet.sheetWidth - trimTop - sheet.trimBottom) / 2;
  const row = parts.filter(p => p.height > half).sort((a, b) => a.x - b.x);
  if (row.length < 3 || row.length < parts.length - 1 || row.some(p => !equal(p.height, row[0].height))) return;
  const longest = Math.max(...row.map(p => p.width));
  const short = row.filter(p => !equal(p.width, longest));
  if (short.length !== row.length - 1 || short.some(p => !equal(p.width, short[0].width))) return;
  const extra = parts.find(p => p.height <= half);
  const wide = row.find(p => equal(p.width, longest))!;
  short.splice(extra ? 0 : Math.floor(short.length / 2), 0, wide);
  let x = trimLeft;
  const placed = short.map(p => {
    const next = { ...p, x, y: trimTop };
    x += p.width + kerf;
    return next;
  });
  if (extra) placed.splice(1, 0, { ...extra, x: trimLeft, y: trimTop + wide.height + kerf });
  return placed;
}
