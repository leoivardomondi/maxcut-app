import type { OptimizedSheet, PlacedPart } from './types';
import { repackTwo } from './normalRepack';
import { boardPatternKey, selectBalancedPatterns, type BatchPattern } from './boardPatternSelection';

const EPS = 1e-7;
type Board = OptimizedSheet;
type Part = PlacedPart;
type Rebuild = (sheet: Board, parts: Part[], preferred?: { axis: 'x' | 'y'; at: number }[]) => Board | undefined;
const size = (p: Part) => [p.width, p.height, p.rotated].join('/');
const area = (p: Pick<Part, 'width' | 'height'>) => p.width * p.height;
const leftToRight = (a: Part, b: Part) => a.x - b.x;

export function horizontalBands(sheet: Board) {
  const bands: { top: number; bottom: number; parts: Part[] }[] = [];
  for (const part of [...sheet.parts].sort((a, b) => a.y - b.y || a.x - b.x)) {
    const last = bands.at(-1);
    if (!last || part.y >= last.bottom + sheet.kerf - EPS) {
      bands.push({ top: part.y, bottom: part.y + part.height, parts: [part] });
    } else {
      last.parts.push(part);
      last.bottom = Math.max(last.bottom, part.y + part.height);
    }
  }
  return bands;
}

// A band has full-width horizontal boundaries. Its pieces can move as a
// unit without changing the arrangement inside the band.
export function optimizeBatch(sheets: Board[], grids: Board[], rebuild: Rebuild) {
  if (sheets.length < 4) return sheets;
  const stock = sheets[0];
  const k = stock.kerf, depth = stock.sheetWidth - stock.trimTop - stock.trimBottom;
  const demand = new Map<string, number>();
  const patterns = new Map<string, BatchPattern<Part[]>>();
  const bands = new Map<string, { parts: Part[]; height: number }>();
  const inventory = (parts: Part[]) => {
    const counts = new Map<string, number>();
    for (const p of parts) counts.set(size(p), (counts.get(size(p)) ?? 0) + 1);
    return counts;
  };
  for (const s of sheets) {
    const counts = inventory(s.parts);
    for (const [type, n] of counts) demand.set(type, (demand.get(type) ?? 0) + n);
    const key = boardPatternKey(counts);
    const current = patterns.get(key);
    if (current) { current.copies++; continue; }
    const longPair = s.parts.length === 2 && s.parts[0].width !== s.parts[1].width &&
      s.parts.every(p => p.width >= stock.sheetLength * 0.85 && p.height >= depth * 0.4);
    const grid = s.parts.some(p => p.width >= stock.sheetLength / 3 &&
      s.parts.filter(q => q.width === p.width && q.height >= depth * 0.4).length === 4);
    patterns.set(key, { board: s.parts, copies: 1, counts, preferred: longPair || grid });
    const rows = horizontalBands(s);
    if (rows.length < 2) continue;
    for (const row of rows) {
      const parts = row.parts.map(p => ({ ...p, y: p.y - row.top }));
      const id = boardPatternKey(inventory(parts));
      const height = row.bottom - row.top;
      if (height < (bands.get(id)?.height ?? Infinity)) bands.set(id, { parts, height });
    }
  }
  if (![...patterns.values()].some(p => p.preferred &&
    [...p.counts].every(([type, n]) => demand.get(type)! >= (p.copies + 1) * n))) return sheets;
  // Add alternative grid inventories to the same solve. Incumbent
  // templates take precedence when the inventory is already represented.
  for (const grid of grids) {
    const counts = inventory(grid.parts);
    const key = boardPatternKey(counts);
    if (!patterns.has(key)) patterns.set(key, { board: grid.parts, copies: 0, counts, preferred: false });
  }
  const rows = [...bands.values()].sort((a, b) => b.height - a.height);
  const counts = new Map<string, number>();
  let budget = 60000;
  function combine(start: number, y: number, parts: Part[], used: number, level: number) {
    if (level >= 5) return;
    for (let i = start; i < rows.length; i++) {
      if (--budget < 0 || patterns.size >= 3000) return;
      const row = rows[i];
      if (y + row.height > depth + EPS) continue;
      let valid = true;
      for (const part of row.parts) {
        const type = size(part), n = (counts.get(type) ?? 0) + 1;
        counts.set(type, n);
        if (n > demand.get(type)!) valid = false;
      }
      if (valid) {
        const next = parts.concat(row.parts.map(p => ({ ...p, y: stock.trimTop + y + p.y })));
        const fill = used + row.parts.reduce((sum, p) => sum + area(p), 0);
        if (fill >= stock.totalSheetAreaSqIn * 0.9) {
          const key = boardPatternKey(counts);
          if (!patterns.has(key)) patterns.set(key, { board: next, copies: 0, counts: new Map(counts), preferred: false });
        }
        combine(i, y + row.height + k, next, fill, level + 1);
      }
      for (const part of row.parts) {
        const type = size(part), n = counts.get(type)! - 1;
        if (n) counts.set(type, n);
        else counts.delete(type);
      }
    }
  }
  combine(0, 0, [], 0, 0);
  const list = [...patterns.values()];
  const selected = selectBalancedPatterns(list, demand);
  if (!selected) return sheets;
  const needed = new Map([...patterns.keys()].map((key, i) => [key, selected[i]]));
  // Reserve unchanged copies first, including their machining and edging.
  const released = sheets.filter(s => {
    const id = boardPatternKey(inventory(s.parts));
    const n = needed.get(id)!;
    if (!n) return true;
    needed.set(id, n - 1);
    return false;
  });
  let available = released.flatMap(s => s.parts);
  const changes = new Map<Board, Board>();
  for (const [key, p] of patterns) {
    const n = needed.get(key)!;
    for (let j = 0; j < n; j++) {
      const match = takePattern(p.board, available);
      if (!match) return sheets;
      const original = released[changes.size];
      const packed = rebuild(original, match.placed);
      if (!packed) return sheets;
      changes.set(original, packed);
      available = match.rest;
    }
  }
  if (available.length || changes.size !== released.length) return sheets;
  const plan = sheets.map(s => changes.get(s) ?? s);
  const distinct = (boards: Board[]) => new Set(boards.map(s => s.signature)).size;
  const last = (boards: Board[]) => boards.reduce((a, b) => a.usedAreaSqIn < b.usedAreaSqIn ? a : b);
  return distinct(plan) <= distinct(sheets) && reusable(last(plan)) + EPS >= reusable(last(sheets)) ? plan : sheets;
}

// The stock solver needs only one column per inventory. Keep the alternative
// placements separately so selecting that column does not fix its cut order.
export class NormalVariants {
  private readonly groups = new Map<string, Map<string, Board>>();

  add(key: string, board: Board) {
    const geometry = board.parts.map(p => [size(p), p.x.toFixed(6), p.y.toFixed(6)].join('/')).sort().join('|');
    let variants = this.groups.get(key);
    if (!variants) this.groups.set(key, variants = new Map());
    if (!variants.has(geometry)) variants.set(geometry, board);
  }

  get(key: string) {
    return [...(this.groups.get(key)?.values() ?? [])];
  }
}

function families(parts: Part[]) {
  const groups = new Map<string, Part[]>();
  for (const p of parts) {
    const key = size(p);
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key)!.push(p);
  }
  return [...groups.values()].sort(([a], [b]) => area(b) - area(a));
}

// Two rows of equal-length pieces may have different depths. A shallow
// strip can span the grid or the entire sheet. Fill the end independently.
export function* gridCandidates(stock: Board, parts: Part[]) {
  const k = stock.kerf;
  const W = stock.sheetLength - stock.trimLeft - stock.trimRight;
  const H = stock.sheetWidth - stock.trimTop - stock.trimBottom;
  const fit = (span: number, d: number) => Math.floor((span + k + EPS) / (d + k));
  const groups = families(parts);
  for (const a of groups) {
    const w = a[0].width, cols = fit(W, w);
    if (cols < 2 || cols > a.length || a[0].height < H * 0.4) continue;
    const x = cols * (w + k);
    for (const b of groups) {
      const height = a[0].height + k + b[0].height;
      if (w !== b[0].width || a[0].height < b[0].height || height > H + EPS || height < H * 0.8) continue;
      for (let n = 1; n <= cols; n++) {
        const upper = a === b ? a.slice(0, cols) : [...a.slice(0, n), ...b.slice(0, cols - n)];
        const lower = b.slice(a === b ? cols : cols - n, a === b ? 2 * cols : 2 * cols - n);
        if (lower.length < cols) continue;
        const grid = upper.flatMap((p, i) => [p, lower[i]].map((q, j) => ({
          ...q, x: stock.trimLeft + i * (w + k), y: stock.trimTop + j * (p.height + k),
        })));
        const sides = groups.filter(g => g !== a && g !== b && g[0].width <= W - x + EPS);
        const caps = groups.filter(g => g !== a && g !== b && g[0].height + height + k <= H + EPS);
        const strips = caps.flatMap(cap => {
          const counts = new Set([W, x - k].map(span => Math.min(cap.length, fit(span, cap[0].width))));
          return [...counts].filter(count => count > 0).map(count => ({ cap, top: cap.slice(0, count) }));
        });
        for (const { cap, top } of [{ cap: undefined, top: [] as Part[] }, ...strips]) {
          const capped = top.length && top.length * (top[0].width + k) > x + EPS;
          const depth = capped ? height : H;
          const nested = a !== b && top.length === cols && top[0].width <= w;
          const base = grid.concat(top.map((p, i) => ({
            ...p, x: stock.trimLeft + i * ((nested ? w : p.width) + k),
            y: stock.trimTop + (nested ? upper[i].height + k + lower[i].height : height) + k,
          })));
          for (const first of sides) {
            if (first === cap) continue;
            const across = Math.min(first.length, fit(W - x, first[0].width));
            const rows = Math.min(Math.floor(first.length / across), fit(depth, first[0].height));
            for (let r = rows; r > 0; r--) {
              const gap = depth - r * (first[0].height + k);
              for (const second of [undefined, ...sides]) {
                if (second && (second === first || second === cap || second[0].height > gap + EPS ||
                  second[0].height > first[0].height)) continue;
                const wide = second ? Math.min(second.length, fit(W - x, second[0].width)) : 1;
                const count = second ? Math.min(Math.floor(second.length / wide), fit(gap, second[0].height)) : 0;
                if (second && !count) continue;
                const one = Array.from({ length: r }, (_, i) => first.slice(i * across, (i + 1) * across));
                const two = Array.from({ length: count }, (_, i) => second!.slice(i * wide, (i + 1) * wide));
                const orders = [[...one, ...two]];
                if (two.length > 1) {
                  orders.push([two[0], ...one, ...two.slice(1)]);
                  if (one.length > 1) orders.push([one[0], two[0], ...one.slice(1), ...two.slice(1)]);
                }
                for (const order of orders) {
                  let y = stock.trimTop;
                  const side = order.flatMap(row => {
                    const placed = row.map((p, j) => ({ ...p, x: stock.trimLeft + x + j * (p.width + k), y }));
                    y += row[0].height + k;
                    return placed;
                  });
                  yield base.concat(side);
                }
              }
            }
          }
        }
        if (a === b) break;
      }
    }
  }
}

// Reuse a template with actual instances. Never carry a template's identity,
// edging or machining into a different copy.
export function takePattern(template: Part[], available: Part[]) {
  const rest = [...available];
  const placed: Part[] = [];
  for (const p of template) {
    const index = rest.findIndex(q => size(q) === size(p));
    if (index < 0) return;
    placed.push({ ...rest.splice(index, 1)[0], x: p.x, y: p.y });
  }
  return { placed, rest };
}

// Rank inventories before rebuilding saw cuts. Keep the different side
// strip orders together so they do not crowd out other panel combinations.
export function denseGrids(stock: Board, parts: Part[], key: (parts: Part[]) => string) {
  const candidates = new Map<string, { fill: number; orders: Part[][] }>();
  let remaining = 12000;
  for (const grid of gridCandidates(stock, parts)) {
    if (--remaining < 0) break;
    const fill = grid.reduce((sum, p) => sum + area(p), 0) / stock.totalSheetAreaSqIn;
    if (fill < 0.85) continue;
    const id = key(grid);
    const entry = candidates.get(id) ?? { fill, orders: [] };
    if (entry.orders.length < 6) entry.orders.push(grid);
    candidates.set(id, entry);
  }
  return [...candidates.values()].sort((a, b) => b.fill - a.fill).slice(0, 128).flatMap(c => c.orders);
}

const reusable = (s: Board) => s.offcuts.reduce((v, o) => o.isReusable ? Math.max(v, o.width * o.height) : v, 0);
const sawLength = (s: Board) => s.cuts.reduce((v, c) => v + Math.hypot(c.x2 - c.x1, c.y2 - c.y1), 0);

// Keep fill order during packing. In the report, defer simple rips when
// a mixed board is within one rip's kerf. For mixed boards within one
// crosscut's kerf, prefer the shorter cutting sequence.
export function orderNormalLayouts(grouped: Board[]) {
  for (let i = 1; i < grouped.length; i++) {
    const current = grouped[i];
    if (current.parts.length <= 2) continue;
    let j = i;
    while (j > 0) {
      const prev = grouped[j - 1];
      const simple = prev.parts.length <= 2;
      const span = simple ? prev.sheetLength - prev.trimLeft - prev.trimRight :
        prev.sheetWidth - prev.trimTop - prev.trimBottom;
      if (prev.usedAreaSqIn - current.usedAreaSqIn > prev.kerf * span + EPS) break;
      if (!simple && current.cuts.length >= prev.cuts.length) break;
      if (current.offcuts.some(o => prev.parts.some(p => p.width <= o.width + EPS && p.height <= o.height + EPS))) break;
      grouped[j--] = prev;
    }
    grouped[j] = current;
  }
}

// Equal end pieces on both sides of a stack let the operator use the
// same stop setting. Keep balanced columns when comparing cut costs.
function balancedColumns(s: Board) {
  const columns = new Map<number, Part[]>();
  for (const p of s.parts) {
    if (!columns.has(p.x)) columns.set(p.x, []);
    columns.get(p.x)!.push(p);
  }
  return [...columns.values()].filter(column => {
    column.sort((a, b) => a.y - b.y);
    return column.length > 2 && column.some(p => size(p) !== size(column[0])) &&
      column.every((p, i) => size(p) === size(column[column.length - 1 - i]));
  }).length;
}

// Optimize within the sheet count already found by the stock solver.
// Only exchange complete inventories, never partially used templates.
export function refinePatterns(sheets: Board[], variants: NormalVariants, grids: Board[],
  key: (parts: Part[]) => string, rebuild: Rebuild) {
  const counts = new Map<string, number>();
  for (const s of sheets) counts.set(s.signature, (counts.get(s.signature) ?? 0) + 1);
  const singles = sheets.filter(s => counts.get(s.signature) === 1);
  const changes = new Map<Board, Board>();
  const matches = (s: Board, p: Part[]) => {
    const options = variants.get(key(p));
    const boards: Board[] = [];
    for (const candidate of options) {
      const match = takePattern(candidate.parts, p);
      if (!match || match.rest.length) continue;
      const board = rebuild(s, match.placed);
      if (board) boards.push(board);
    }
    return boards;
  };
  const better = (a: Board, b: Board) => balancedColumns(a) >= balancedColumns(b) && reusable(a) + EPS >= reusable(b) &&
    a.cuts.length <= b.cuts.length && sawLength(a) < sawLength(b) - EPS;
  for (const s of singles) {
    let best = s;
    for (const candidate of matches(s, s.parts)) if (better(candidate, best)) best = candidate;
    if (best !== s) changes.set(s, best);
  }
  let budget = 15000;
  const unique = new Map(grids.map(g => [key(g.parts), g]));
  search: for (const g of unique.values()) {
    const anchor = g.parts[0];
    const donors = singles.filter(s => !changes.has(s) && s.parts.some(p => size(p) === size(anchor)));
    for (const [i, a] of donors.entries()) for (const b of donors.slice(i + 1)) {
      if (--budget < 0) break search;
      if (changes.has(a) || changes.has(b) || g.usedAreaSqIn <= Math.max(a.usedAreaSqIn, b.usedAreaSqIn) + EPS) continue;
      const split = takePattern(g.parts, [...a.parts, ...b.parts]);
      if (!split || !split.rest.length) continue;
      const others = matches(b, split.rest);
      if (!others.length) continue;
      let best: Board[] | undefined;
      let bestCost = sawLength(a) + sawLength(b);
      for (const first of matches(a, split.placed)) for (const second of others) {
        if (Math.max(reusable(first), reusable(second)) + EPS < Math.max(reusable(a), reusable(b))) continue;
        const cost = sawLength(first) + sawLength(second);
        if (cost < bestCost - EPS && first.cuts.length + second.cuts.length <= a.cuts.length + b.cuts.length) {
          best = [first, second];
          bestCost = cost;
        }
      }
      if (best) {
        changes.set(a, best[0]);
        changes.set(b, best[1]);
      }
    }
  }
  return sheets.map(s => changes.get(s) ?? s);
}

// When the exchange opens a gap on the fuller donor, fill it before
// comparing remnants. Keep the other donor's remaining positions intact.
function balanceDonors(a: Board, b: Board, rebuild: Rebuild): [Board, Board] {
  const [receiver, source] = a.usedAreaSqIn >= b.usedAreaSqIn ? [a, b] : [b, a];
  if (source.parts.length < 2) return [a, b];
  for (const o of receiver.offcuts) {
    const p = source.parts.filter(q => q.width <= o.width + EPS && q.height <= o.height + EPS)
      .sort((u, v) => area(v) - area(u))[0];
    if (!p) continue;
    const placed = rebuild(receiver, [...receiver.parts, { ...p, x: o.x, y: o.y }]);
    const remaining = rebuild(source, source.parts.filter(q => q !== p));
    if (placed && remaining) return a === receiver ? [placed, remaining] : [remaining, placed];
  }
  return [a, b];
}

// Complete a partially filled grid using two different donor sheets. A
// displaced piece must fit into a real opening on one of those donors.
export function completeGrid(sheets: Board[], grids: Board[], rebuild: Rebuild) {
  if (sheets.length < 3 || !grids.length) return sheets;
  const reusableArea = (s: Board) => s.offcuts.reduce((sum, o) => o.isReusable ? sum + area(o) : sum, 0);
  const counts = new Map<string, number>();
  for (const s of sheets) counts.set(s.signature, (counts.get(s.signature) ?? 0) + 1);
  const singles = sheets.filter(s => counts.get(s.signature) === 1);
  let best = sheets;
  let bestGain = 0, bestKept = 0, bestSpace = 0, bestCost = Infinity;
  const lastSpace = reusable(sheets.reduce((x, y) => x.usedAreaSqIn < y.usedAreaSqIn ? x : y));
  let budget = 256;
  for (const template of grids) {
    const anchor = size(template.parts[0]);
    const required = template.parts.filter(p => size(p) === anchor).length;
    if (required < 4) continue;
    for (const base of singles) {
      const gain = template.usedAreaSqIn - base.usedAreaSqIn;
      if (gain < bestGain - EPS || gain <= EPS || base.parts.filter(p => size(p) === anchor).length !== required) continue;
      const excess = [...base.parts];
      const missing = template.parts.filter(p => {
        const i = excess.findIndex(q => size(q) === size(p));
        if (i < 0) return true;
        excess.splice(i, 1);
        return false;
      });
      if (excess.length !== 1 || missing.length < 2) continue;
      const kept = template.parts.filter(p => base.parts.some(q => size(p) === size(q) &&
        Math.abs(p.x - q.x) <= EPS && Math.abs(p.y - q.y) <= EPS)).length;
      if (gain <= bestGain + EPS && kept < bestKept) continue;
      const needed = new Set(missing.map(size));
      const donors = singles.filter(s => s !== base && s.parts.some(p => needed.has(size(p))));
      for (const [i, a] of donors.entries()) for (const b of donors.slice(i + 1)) {
        if (--budget < 0) return best;
        const match = takePattern(missing, [...a.parts, ...b.parts]);
        if (!match) continue;
        const used = new Set(match.placed.map(p => p.instanceId));
        const keep = (s: Board) => s.parts.filter(p => !used.has(p.instanceId));
        const left = keep(a), right = keep(b);
        if (!left.length || !right.length || left.length === a.parts.length || right.length === b.parts.length) continue;
        const full = takePattern(template.parts, [...base.parts, ...match.placed]);
        if (!full || full.rest.length !== 1) continue;
        const grid = rebuild(base, full.placed);
        const first = rebuild(a, left), second = rebuild(b, right);
        if (!grid || !first || !second) continue;
        const [piece] = full.rest;
        for (const donor of [first, second]) for (const opening of donor.offcuts) {
          if (piece.width > opening.width + EPS || piece.height > opening.height + EPS) continue;
          const filled = rebuild(donor, [...donor.parts, { ...piece, x: opening.x, y: opening.y }]);
          if (!filled) continue;
          const [nextA, nextB] = balanceDonors(donor === first ? filled : first, donor === second ? filled : second, rebuild);
          // Protect the largest final remnant separately. Across the donors
          // credit every usable piece, including separate reusable strips.
          const space = reusableArea(nextA) + reusableArea(nextB) + reusableArea(grid) -
            reusableArea(base) - reusableArea(a) - reusableArea(b);
          const cost = sawLength(nextA) + sawLength(nextB) + sawLength(grid) - sawLength(base) - sawLength(a) - sawLength(b);
          if (space < -EPS || (gain <= bestGain + EPS && kept === bestKept && (space < bestSpace - EPS ||
            (Math.abs(space - bestSpace) <= EPS && cost >= bestCost - EPS)))) continue;
          const replacements = new Map([[base, grid], [a, nextA], [b, nextB]]);
          const plan = sheets.map(s => replacements.get(s) ?? s);
          const last = plan.reduce((x, y) => x.usedAreaSqIn < y.usedAreaSqIn ? x : y);
          if (reusable(last) + EPS < lastSpace) continue;
          if ([grid, nextA, nextB].some(s => s.offcuts.some(o => plan.some(t =>
            t.usedAreaSqIn < s.usedAreaSqIn - EPS && t.parts.some(p =>
              p.width <= o.width + EPS && p.height <= o.height + EPS))))) continue;
          best = plan;
          bestGain = gain;
          bestKept = kept;
          bestSpace = space;
          bestCost = cost;
        }
      }
    }
  }
  return best;
}

// Refill the donors of a mixed-depth grid. Try the exposed corners after
// each placement. One original panel may move again to join two openings.
function refill(donors: Board[], removed: Set<string>, displaced: Part[], rebuild: Rebuild,
  budget: { nodes: number }) {
  const rows = donors.map(s => s.parts.filter(p => !removed.has(p.instanceId)));
  const originals = new Set(rows.flat());
  const byArea = (a: Part, b: Part) => area(b) - area(a);
  function search(todo: Part[], canMove: boolean): Board[] | undefined {
    if (--budget.nodes < 0) return;
    if (!todo.length) {
      const plan: Board[] = [];
      for (const [i, s] of donors.entries()) {
        if (!rows[i].length) return;
        const packed = rebuild(s, rows[i]);
        if (!packed) return;
        plan.push(packed);
      }
      return plan;
    }
    const [p, ...rest] = todo;
    for (const move of canMove ? [false, true] : [false]) {
      for (const [i, s] of donors.entries()) {
        const parts = rows[i], k = s.kerf;
        const xs = new Set([s.trimLeft, ...parts.map(q => q.x + q.width + k)]);
        const ys = new Set([s.trimTop, ...parts.map(q => q.y + q.height + k)]);
        for (const x of xs) for (const y of ys) {
          if (x + p.width > s.sheetLength - s.trimRight + EPS || y + p.height > s.sheetWidth - s.trimBottom + EPS) continue;
          let blocked: Part | undefined, invalid = false;
          for (const q of parts) {
            if (x + p.width + k <= q.x + EPS || q.x + q.width + k <= x + EPS ||
              y + p.height + k <= q.y + EPS || q.y + q.height + k <= y + EPS) continue;
            if (!move || blocked || !originals.has(q) || area(q) > area(p)) { invalid = true; break; }
            blocked = q;
          }
          if (invalid || move !== !!blocked) continue;
          // Retain only bottom-left stable positions.
          const kept = blocked ? parts.filter(q => q !== blocked) : parts;
          if (x > s.trimLeft + EPS && !kept.some(q => Math.abs(q.x + q.width + k - x) <= EPS &&
            q.y < y + p.height + k - EPS && q.y + q.height + k > y + EPS)) continue;
          if (y > s.trimTop + EPS && !kept.some(q => Math.abs(q.y + q.height + k - y) <= EPS &&
            q.x < x + p.width + k - EPS && q.x + q.width + k > x + EPS)) continue;
          rows[i] = [...kept, { ...p, x, y }];
          const found = search(blocked ? [...rest, blocked].sort(byArea) : rest, canMove && !blocked);
          rows[i] = parts;
          if (found || budget.nodes < 0) return found;
        }
      }
    }
  }
  return search([...displaced].sort(byArea), true);
}

// First complete a three-panel grid from single sheets. After batch
// selection, try duplicating an existing grid from a two-panel row.
// A new repeat can offset the loss of one repeated donor drawing.
export function completeMixedGrid(sheets: Board[], grids: Board[], rebuild: Rebuild, mode: 'complete' | 'repeat' = 'complete') {
  const repeat = mode === 'repeat';
  const counts = new Map<string, number>();
  for (const s of sheets) counts.set(s.signature, (counts.get(s.signature) ?? 0) + 1);
  const candidates = repeat ? [...new Map(sheets.map(s => [s.signature, s])).values()]
    : sheets.filter(s => counts.get(s.signature) === 1);
  if (candidates.length < 3) return sheets;
  const stock = candidates[0];
  const large = (p: Part) => p.height >= stock.sheetWidth * 0.4 && p.width >= stock.sheetLength / 3;
  const donors = candidates.filter(s =>
    !(repeat && s.parts.length === 2 && s.parts.every(p => large(p) && p.width >= stock.sheetLength * 0.85)) &&
    !s.parts.some(p => large(p) && s.parts.filter(q => q.width === p.width && large(q)).length >= 4));
  const budget = { nodes: 5000 };
  const last = (boards: Board[]) => boards.reduce((a, b) => a.usedAreaSqIn < b.usedAreaSqIn ? a : b);
  const lastSpace = reusable(last(sheets));
  let best = sheets, bestFits = Infinity, bestSpace = -Infinity, bestCost = Infinity;
  for (const grid of repeat ? candidates : grids) {
    const main = grid.parts.filter(p => large(p) && p.width === grid.parts[0].width);
    if (main.length !== 4 || main.every(p => p.height === main[0].height)) continue;
    const side = grid.parts.filter(p => p.x > Math.max(...main.map(q => q.x)) + main[0].width - EPS);
    // When possible use a repeated two-piece strip beside the columns.
    if (!repeat && side.length === 4 && families(side).every(g => g.length === 2) &&
      (size(side[0]) !== size(side[2]) || size(side[1]) !== size(side[3]))) continue;
    for (const base of donors) {
      if (base.usedAreaSqIn >= grid.usedAreaSqIn - EPS ||
        base.parts.filter(p => p.width === main[0].width && large(p)).length !== (repeat ? 2 : 3)) continue;
      const excess = [...base.parts];
      const missing = grid.parts.filter(p => {
        const i = excess.findIndex(q => size(q) === size(p));
        if (i < 0) return true;
        excess.splice(i, 1);
        return false;
      });
      if ((!repeat && missing.length > grid.parts.length / 2) || !excess.length || excess.length > (repeat ? 2 : 6)) continue;
      const needs = families(missing);
      const supply = needs.map(group => donors.flatMap(sheet => {
        if (sheet === base) return [];
        const same = sheet.parts.filter(p => size(p) === size(group[0]));
        if (same.length < group.length) return [];
        // Free the full row for a displaced long rip. The spare piece
        // joins the refill queue alongside the other displaced parts.
        if (repeat && large(group[0]) && same.length === 2 && group.length === 1 &&
          Math.abs(same[0].y - same[1].y) < EPS) return [{ sheet, parts: same }];
        return same.slice(0, same.length - group.length + 1).map((_, i) => ({
          sheet, parts: same.slice(i, i + group.length),
        }));
      }));
      if (supply.some(list => !list.length)) continue;
      function choose(i: number, sources: Board[], picked: Part[]): Board[] | undefined {
        if (--budget.nodes < 0) return;
        if (i < supply.length) {
          for (const option of supply[i]) {
            const next = sources.includes(option.sheet) ? sources : [...sources, option.sheet];
            if (repeat && next.length > 3) continue;
            const plan = choose(i + 1, next, [...picked, ...option.parts]);
            if (plan || budget.nodes < 0) return plan;
          }
          return;
        }
        if (repeat && [base, ...sources].filter(s => counts.get(s.signature)! > 1).length > 1) return;
        const full = takePattern(grid.parts, [...base.parts, ...picked]);
        if (!full) return;
        const packed = rebuild(base, full.placed);
        if (!packed) return;
        const others = refill(sources, new Set(picked.map(p => p.instanceId)), full.rest, rebuild, budget);
        if (!others) return;
        const replacements = new Map(sources.map((s, j) => [s, others[j]]));
        replacements.set(base, packed);
        const plan = sheets.map(s => replacements.get(s) ?? s);
        if (reusable(last(plan)) + EPS < lastSpace) return;
        let fits = 0, space = 0, cost = 0;
        for (const s of plan) {
          cost += sawLength(s);
          for (const o of s.offcuts) {
            if (o.isReusable) space += area(o);
            if (plan.some(t => t.usedAreaSqIn < s.usedAreaSqIn - EPS &&
              t.parts.some(p => p.width <= o.width + EPS && p.height <= o.height + EPS))) fits++;
          }
        }
        if (fits < bestFits || (fits === bestFits && (space > bestSpace + EPS ||
          (Math.abs(space - bestSpace) <= EPS && cost < bestCost)))) {
          best = plan;
          bestFits = fits;
          bestSpace = space;
          bestCost = cost;
        }
        if (!fits) return plan;
      }
      const result = choose(0, [], []);
      if (result) return result;
      if (budget.nodes < 0) return best;
    }
  }
  return best;
}

function repackDonors(a: Board, b: Board, parts: Part[], rebuild: Rebuild, budget: { nodes: number }) {
  const groups = families(parts).sort((u, v) => v.length - u.length);
  const assignments = repackTwo(a, groups, budget);
  if (!assignments) return;
  const first = rebuild(a, assignments[0]), second = rebuild(b, assignments[1]);
  if (first && second) return new Map([[a, first], [b, second]]);
}

function isGrid(s: Board) {
  const depth = s.sheetWidth - s.trimTop - s.trimBottom;
  return s.parts.some(p => p.width >= s.sheetLength / 3 &&
    s.parts.filter(q => q.width === p.width && q.height >= depth * 0.4).length >= 4);
}

// Complete a second uniform grid from a half grid and two isolated
// panels. Move the displaced long rip above a stack of narrow rips,
// then search both donor sheets together for the remaining pieces.
export function repeatUniformGrid(sheets: Board[], rebuild: Rebuild) {
  const counts = new Map<string, number>();
  for (const s of sheets) counts.set(s.signature, (counts.get(s.signature) ?? 0) + 1);
  const singles = sheets.filter(s => counts.get(s.signature) === 1);
  if (singles.length < 5) return sheets;
  const stock = singles[0], k = stock.kerf;
  const depth = stock.sheetWidth - stock.trimTop - stock.trimBottom;
  const budget = { nodes: 1500000 };
  const last = (boards: Board[]) => boards.reduce((a, b) => a.usedAreaSqIn < b.usedAreaSqIn ? a : b);
  const donors = singles.filter(s => !isGrid(s));
  for (const grid of singles) {
    const main = families(grid.parts).find(g => g.length === 4 && g[0].width >= stock.sheetLength / 3 &&
      g[0].height >= depth * 0.4);
    if (!main) continue;
    const copies = (s: Board) => s.parts.filter(p => size(p) === size(main[0])).length;
    const isolated = donors.filter(s => copies(s) === 1);
    if (isolated.length < 2) continue;
    for (const base of donors.filter(s => copies(s) === 2)) {
      const rip = base.parts.find(p => p.width >= stock.sheetLength * 0.85);
      if (!rip) continue;
      for (const source of donors) {
        if (copies(source) || source.parts.length < 4) continue;
        const partial = grid.parts.filter(p => p !== main[0] && p !== main[1]);
        const match = takePattern(partial, [...base.parts, ...source.parts]);
        if (!match || !match.rest.includes(rip)) continue;
        const remaining = match.rest.filter(p => source.parts.includes(p));
        const stack = families(remaining).find(g => g.length > 1 && g[0].width > stock.sheetLength / 2);
        if (!stack) continue;
        const limit = depth - rip.height - k;
        const run = stack.length * (stack[0].height + k) - k;
        if (run > limit + EPS) continue;
        const kept = new Set(stack);
        const packed = stack.map((p, i) => ({ ...p, x: stock.trimLeft, y: stock.trimTop + i * (p.height + k) }));
        const x = stock.trimLeft + stack[0].width + k;
        let y = 0;
        for (const p of remaining.sort((a, b) => area(b) - area(a))) {
          if (x + p.width > stock.sheetLength - stock.trimRight + EPS || y + p.height > limit + EPS) continue;
          kept.add(p);
          packed.push({ ...p, x, y: stock.trimTop + y });
          y += p.height + k;
        }
        packed.push({ ...rip, x: stock.trimLeft, y: stock.trimTop + Math.max(run + k, y) });
        const strips = rebuild(source, packed);
        if (!strips) continue;
        for (const [i, a] of isolated.entries()) for (const b of isolated.slice(i + 1)) {
          if (budget.nodes <= 0) return sheets;
          const full = takePattern(grid.parts, [...base.parts, ...source.parts, ...a.parts, ...b.parts]);
          if (!full) continue;
          const rest = full.rest.filter(p => p !== rip && !kept.has(p));
          const changes = repackDonors(a, b, rest, rebuild, budget);
          if (!changes) continue;
          const copy = rebuild(base, full.placed);
          if (!copy) continue;
          changes.set(base, copy).set(source, strips);
          const plan = sheets.map(s => changes.get(s) ?? s);
          if (reusable(last(plan)) + EPS >= reusable(last(sheets))) return plan;
        }
      }
    }
  }
  return sheets;
}

// Check the end of a repeated row beside a long rip. Two smaller
// pieces with a crosspiece can fill the width more closely than a
// third large panel and a narrow filler.
export function improveRepeatedRow(sheets: Board[], rebuild: Rebuild) {
  const counts = new Map<string, number>();
  for (const s of sheets) counts.set(s.signature, (counts.get(s.signature) ?? 0) + 1);
  const last = (boards: Board[]) => boards.reduce((a, b) => a.usedAreaSqIn < b.usedAreaSqIn ? a : b);
  const donors = sheets.filter(s => counts.get(s.signature) === 1 && s.parts.length > 2 && !isGrid(s));
  const budget = { nodes: 1500000 };
  for (const base of sheets) {
    if (counts.get(base.signature)! < 2 || base.parts.length !== 5 || isGrid(base)) continue;
    const triple = families(base.parts).find(g => g.length === 3 && g.every(p => Math.abs(p.y - g[0].y) < EPS));
    const rip = base.parts.find(p => p.width >= base.sheetLength * 0.85);
    if (!triple || !rip) continue;
    const k = base.kerf, x = base.trimLeft, y = base.trimTop;
    const start = x + 2 * (triple[0].width + k);
    const width = base.sheetLength - base.trimRight - start;
    const end = Math.max(...base.parts.filter(p => p !== rip).map(p => p.x + p.width));
    const partners = donors.filter(s => s.parts.some(p => size(p) === size(rip)));
    for (const a of donors) {
      for (const group of families(a.parts)) {
        const [p, q] = group;
        if (!q || 2 * p.width + k > width + EPS || start + 2 * p.width + k <= end + EPS) continue;
        const cap = a.parts.filter(r => r !== p && r !== q && r.width > p.width && r.width <= width + EPS &&
          p.height + k + r.height <= triple[0].height + EPS).sort((u, v) => area(v) - area(u))[0];
        if (!cap) continue;
        const row = [
          { ...triple[0], x, y }, { ...triple[1], x: x + triple[0].width + k, y },
          { ...p, x: start, y }, { ...q, x: start + p.width + k, y },
          { ...cap, x: start, y: y + p.height + k }, { ...rip, x, y: y + triple[0].height + k },
        ];
        const packed = rebuild(base, row);
        if (!packed || packed.usedAreaSqIn <= base.usedAreaSqIn + EPS) continue;
        const used = new Set(row.map(r => r.instanceId));
        const copies = (s: Board) => s.parts.filter(r => size(r) === size(cap)).length;
        for (const b of partners.sort((u, v) => copies(v) - copies(u))) {
          if (a === b) continue;
          if (budget.nodes <= 0) return;
          const rest = [...base.parts, ...a.parts, ...b.parts].filter(r => !used.has(r.instanceId));
          const changes = repackDonors(a, b, rest, rebuild, budget);
          if (!changes) continue;
          changes.set(base, packed);
          const plan = sheets.map(s => changes.get(s) ?? s);
          if (reusable(last(plan)) + EPS >= reusable(last(sheets))) return { plan, template: packed };
        }
      }
    }
  }
}

// A newly filled row may repeat on another board with the same rip
// and large pair. Source its smaller pair and crosspiece independently.
export function repeatFilledRow(sheets: Board[], template: Board, rebuild: Rebuild) {
  const pairs = families(template.parts).filter(g => g.length === 2);
  const rip = template.parts.find(p => p.width >= template.sheetLength * 0.85);
  if (pairs.length !== 2 || !rip) return sheets;
  const [large, small] = pairs;
  const cap = template.parts.find(p => p !== rip && !large.includes(p) && !small.includes(p));
  if (!cap) return sheets;
  const counts = new Map<string, number>();
  for (const s of sheets) counts.set(s.signature, (counts.get(s.signature) ?? 0) + 1);
  const candidates = [...new Map(sheets.map(s => [s.signature, s])).values()]
    .filter(s => s.signature !== template.signature && s.parts.length > 2 && !isGrid(s));
  const repeated = (s: Board) => Number(counts.get(s.signature)! > 1);
  const copies = (s: Board, p: Part) => s.parts.filter(q => size(q) === size(p)).length;
  const bases = candidates.filter(s => copies(s, rip) && copies(s, large[0]) >= 2 &&
    s.usedAreaSqIn < template.usedAreaSqIn - EPS).sort((a, b) => repeated(a) - repeated(b));
  const sides = candidates.filter(s => copies(s, small[0]) >= 2);
  const caps = candidates.filter(s => copies(s, cap))
    .sort((a, b) => repeated(b) - repeated(a) || copies(b, cap) - copies(a, cap));
  const last = (boards: Board[]) => boards.reduce((a, b) => a.usedAreaSqIn < b.usedAreaSqIn ? a : b);
  const budget = { nodes: 1500000 };
  // Preserve a repeated base when possible. If it must be split,
  // prefer an exact pair so fewer different sizes need relocating.
  const orderedSides = (base: Board) => sides.sort((a, b) =>
    (repeated(base) ? 1 : -1) * (copies(a, small[0]) - copies(b, small[0])));
  for (const base of bases) for (const a of orderedSides(base)) for (const b of caps) {
    if (budget.nodes <= 0) return sheets;
    if (base === a || base === b || a === b || repeated(base) + repeated(a) + repeated(b) > 1) continue;
    const match = takePattern(template.parts, [...base.parts, ...a.parts, ...b.parts]);
    if (!match) continue;
    const changes = repackDonors(a, b, match.rest, rebuild, budget);
    if (!changes) continue;
    const packed = rebuild(base, match.placed);
    if (!packed) continue;
    changes.set(base, packed);
    const plan = sheets.map(s => changes.get(s) ?? s);
    if (reusable(last(plan)) + EPS >= reusable(last(sheets))) return plan;
  }
  return sheets;
}

// Trade a strip of equal-depth pieces for a single rip elsewhere. The
// resulting tail has fewer parts without consuming any more depth.
function simplifyTail(tail: Board, candidates: Board[], rebuild: Rebuild, split: number) {
  for (const p of tail.parts) {
    const row = tail.parts.filter(q => q.y === p.y && q.height === p.height).sort(leftToRight);
    if (row.length < 2 || p !== row[0]) continue;
    for (const sheet of candidates) {
      const rip = sheet.parts.find(q => q.height === p.height && q.width >= row.at(-1)!.x + row.at(-1)!.width - p.x - EPS);
      if (!rip) continue;
      const other = rebuild(sheet, sheet.parts.filter(q => q !== rip).concat(
        row.map(q => ({ ...q, x: rip.x + q.x - p.x, y: rip.y }))));
      const last = rebuild(tail, [...tail.parts.filter(q => !row.includes(q)), { ...rip, x: p.x, y: p.y }],
        [{ axis: 'y', at: split }]);
      if (last && other) return { sheet, other, last };
    }
  }
}

// Split a double rip between two copies of a complementary layout. Try
// packing their remaining parts as one mixed grid plus a row in a remnant.
export function repeatLongPairs(sheets: Board[], rebuild: Rebuild) {
  if (sheets.length < 4) return sheets;
  const groups = new Map<string, Board[]>();
  for (const s of sheets) {
    if (!groups.has(s.signature)) groups.set(s.signature, []);
    groups.get(s.signature)!.push(s);
  }
  const singles = [...groups.values()].filter(g => g.length === 1).flat();
  const tail = [...singles].sort((a, b) => a.usedAreaSqIn - b.usedAreaSqIn)[0];
  if (!tail) return sheets;
  const long = (p: Part) => p.width >= tail.sheetLength * 0.85 && p.height >= tail.sheetWidth * 0.4;
  const pairs = [...groups.values()].map(g => g[0]).filter(s => s !== tail && s.parts.length === 2 && s.parts.every(long) &&
    s.parts[0].width !== s.parts[1].width);
  let best = sheets;
  let bestRepeats = 0;
  let bestRemnant = 0;
  let bestLength = Infinity;
  let budget = 2048;
  for (const pair of pairs) for (const [a, b] of groups.values()) {
    if (!b || a.parts.filter(long).length !== 1) continue;
    for (const double of groups.values()) {
      const c = double[0];
      if (c === tail || c === pair || c.parts.filter(long).length !== 2 || c.parts.length <= 2) continue;
      const first = takePattern(pair.parts, [...a.parts, ...b.parts, ...c.parts]);
      const second = first && takePattern(pair.parts, first.rest);
      if (!first || !second) continue;
      const firstBoard = rebuild(a, first.placed), secondBoard = rebuild(b, second.placed);
      if (!firstBoard || !secondBoard || firstBoard.signature !== pair.signature || secondBoard.signature !== pair.signature) continue;
      for (const grid of gridCandidates(c, second.rest)) {
        if (--budget < 0) return best;
        const used = new Set(grid.map(p => p.instanceId));
        const left = second.rest.filter(p => !used.has(p.instanceId));
        if (left.some(p => size(p) !== size(left[0]))) continue;
        const packed = rebuild(c, grid);
        if (!packed) continue;
        const changes = new Map([[a, firstBoard], [b, secondBoard], [c, packed]]);
        if (left.length) {
          const opening = tail.offcuts.find(o => o.width + EPS >= (left[0].width + tail.kerf) * left.length - tail.kerf &&
            o.height + EPS >= left[0].height);
          if (!opening) continue;
          const split = opening.y - tail.kerf;
          const filled = rebuild(tail, tail.parts.concat(left.map((p, i) => ({
            ...p, x: opening.x + i * (p.width + tail.kerf), y: opening.y,
          }))), [{ axis: 'y', at: split }]);
          if (!filled || filled.usedAreaSqIn > packed.usedAreaSqIn) continue;
          const simpler = simplifyTail(filled, singles.filter(s => s !== tail && s !== c && s !== pair), rebuild, split);
          if (simpler) changes.set(simpler.sheet, simpler.other);
          changes.set(tail, simpler?.last ?? filled);
        }
        const plan = sheets.map(s => changes.get(s) ?? s);
        if (new Set(plan.map(s => s.signature)).size > groups.size) continue;
        const remnant = reusable(changes.get(tail) ?? tail);
        if (remnant + EPS < reusable(tail) / 2) continue;
        const repeats = plan.filter(s => s.signature === pair.signature).length;
        const length = plan.reduce((sum, s) => sum + sawLength(s), 0);
        if (repeats > bestRepeats || (repeats === bestRepeats &&
          (remnant > bestRemnant + EPS || (Math.abs(remnant - bestRemnant) <= EPS && length < bestLength - EPS)))) {
          best = plan;
          bestRepeats = repeats;
          bestRemnant = remnant;
          bestLength = length;
        }
      }
    }
  }
  return best;
}
