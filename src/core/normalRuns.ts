import { prepareRuns } from './normalReport';
import type { OptimizedSheet as Board, PlacedPart as Part } from './types';

const EPS = 1e-7;
type Item = { w: number; h: number; available: Part[] };
type Position = { x: number; y: number; item: Item };
type Block = { w: number; h: number; area: number; parts: Position[] };
type Piece = Item | Block;

const exhausted = Symbol('run search limit');
const fit = (span: number, step: number) => Math.floor((span + EPS) / step);
const fits = (p: Piece, w: number, h: number) => p.w <= w + EPS && p.h <= h + EPS;
const qty = (p: Item) => p.available.length;
function stockLimit(block: Block) {
  const counts = new Map<Item, number>();
  let limit = Infinity;
  for (const { item } of block.parts) {
    const n = (counts.get(item) ?? 0) + 1;
    counts.set(item, n);
    limit = Math.min(limit, Math.floor(qty(item) / n));
    if (!limit) return 0;
  }
  return limit;
}

function runs(sheets: Board[]) {
  const s = sheets[0], k = s.kerf;
  const W = s.sheetLength - s.trimLeft - s.trimRight + k;
  const H = s.sheetWidth - s.trimTop - s.trimBottom + k;
  if (sheets.some(t => t.materialId !== s.materialId || t.sheetLength !== s.sheetLength ||
    t.sheetWidth !== s.sheetWidth || t.kerf !== k || s.trimLeft !== t.trimLeft ||
    s.trimTop !== t.trimTop || s.trimRight !== t.trimRight || s.trimBottom !== t.trimBottom)) return;
  const groups = new Map<string, Item>();
  for (const p of sheets.flatMap(s => s.parts)) {
    const key = [p.width, p.height, p.rotated].join('/');
    if (!groups.has(key)) groups.set(key, { w: p.width + k, h: p.height + k, available: [] });
    groups.get(key)!.available.push(p);
  }
  const pool = [...groups.values()].sort((a, b) => b.w - a.w || b.h - a.h);
  // A trailing kerf on the stock cancels the last kerf of each
  // assembled row or column. Coordinates remain in the job's units.
  // Bound work across all candidate families, including rejected
  // candidates. Nothing is committed if the budget runs out.
  let budget = 500000;
  function spend(n: number) {
    budget -= n;
    if (budget < 0) throw exhausted;
  }
  function all() {
    spend(pool.length);
    return pool.filter(qty);
  }
  function join(across: boolean, items: Piece[]): Block {
    let w = 0, h = 0, area = 0;
    const parts: Position[] = [];
    for (const p of items) {
      const x = across ? w : 0, y = across ? 0 : h;
      if ('parts' in p) {
        for (const q of p.parts) parts.push({ x: x + q.x, y: y + q.y, item: q.item });
        area += p.area;
      } else {
        parts.push({ x, y, item: p });
        area += p.w * p.h;
      }
      w = Math.max(w, x + p.w);
      h = Math.max(h, y + p.h);
    }
    spend(1 + parts.length);
    return { w, h, area, parts };
  }
  const row = (...ps: Piece[]) => join(true, ps);
  const col = (...ps: Piece[]) => join(false, ps);
  function times(p: Piece, n: number) {
    if (n > 512) throw exhausted;
    return Array<Piece>(n).fill(p);
  }
  if (groups.size > 48) return;
  const out: Part[][] = [];
  const area = W * H;
  function take(layout: Block, copies = 1) {
    if (!fits(layout, W, H) || stockLimit(layout) < copies) return;
    for (let i = 0; i < copies; i++) {
      out.push(layout.parts.map(({ x, y, item }) => ({ ...item.available.shift()!, x: s.trimLeft + x, y: s.trimTop + y })));
    }
  }
  function best(candidates: Block[], copies = 1, score = (b: Block) => b.area) {
    let winner: Block | undefined, high = -Infinity;
    for (const b of candidates) {
      if (!fits(b, W, H) || stockLimit(b) < copies) continue;
      const value = score(b);
      if (value > high + EPS) { winner = b; high = value; }
    }
    if (winner) take(winner, copies);
    return Boolean(winner);
  }
  // Enumerate short stacks in descending dimension order.
  function stacks(across: boolean, pieces: Item[], w: number, h: number, max: number) {
    const choices: Block[] = [];
    function walk(start: number, rest: number, list: Item[]) {
      for (let i = start; i < pieces.length; i++) {
        const p = pieces[i], d = across ? p.w : p.h;
        if (d > rest + EPS || list.filter(q => q === p).length >= qty(p)) continue;
        const next = [...list, p];
        choices.push(join(across, next));
        if (next.length < max) walk(i, rest - d, next);
      }
    }
    const dim = (p: Item) => across ? p.w : p.h;
    pieces = pieces.filter(p => fits(p, w, h)).sort((a, b) => dim(b) - dim(a));
    walk(0, across ? w : h, []);
    return choices;
  }
  function levelRows(copies: number) {
    const rows: Block[] = [];
    for (const p of all()) {
      const n = Math.min(fit(W, p.w), Math.floor(qty(p) / copies));
      if (!n) continue;
      const run = row(...times(p, n));
      if (run.w > W * 0.85) rows.push(run);
      for (const q of all()) {
        if (q.w >= p.w || q.h !== p.h) continue;
        for (let m = 1; m <= n; m++) {
          const left = row(...times(p, m));
          const count = Math.min(Math.floor(qty(q) / copies), fit(W - left.w, q.w));
          if (count > 0 && left.w + count * q.w >= W * 0.9) rows.push(row(left, ...times(q, count)));
        }
      }
    }
    return rows;
  }
  function collectRips() {
    // Use full stacks of intermediate-length rips. Fill the narrow end
    // independently, then use a cross strip if it spans both columns.
    for (const length of new Set(all().map(p => p.w))) {
      if (length < W * 0.7 || length >= W * 0.85) continue;
      const pile = all().filter(p => p.w === length).flatMap(p => times(p, Math.min(qty(p), fit(H, p.h))));
      while (pile.length) {
        const items: Piece[] = [];
        let depth = H;
        while (pile.length && pile[0].h <= depth + EPS) {
          const p = pile.shift()!;
          depth -= p.h;
          items.push(p);
        }
        if (!items.length) break;
        const stack = col(...items);
        const sides = stacks(false, all(), W - length, H, 3).filter(b => b.w > (W - length) * 0.9 &&
          b.parts.every(q => q.item.w > (W - length) * 0.9));
        const choices: Block[] = [];
        for (const p of all()) {
          const across = Math.min(qty(p), fit(p.h < H * 0.1 ? length : W, p.w));
          if (across < 2 || p.h > depth + EPS) continue;
          const top = row(...times(p, across));
          for (const side of sides) {
            if (top.w <= length + EPS) choices.push(row(col(stack, top), side));
            else if (side.h <= stack.h + EPS) choices.push(col(row(stack, col(...side.parts.map(q => q.item).reverse())), top));
          }
        }
        best(choices.filter(b => b.area > area * 0.92));
      }
    }
    // Shallow, identical long rips with a common-depth return.
    for (const p of all()) {
      const n = fit(H, p.h);
      if (p.w < W * 0.85 || qty(p) < n || n < 3) continue;
      const strips = col(...times(p, n));
      const options = stacks(true, all(), W, H - strips.h, 4)
        .filter(b => b.w > W * 0.99 && b.parts.every(q => q.item.h === b.h));
      best(options.map(b => col(strips, b)), 1, b => b.area - b.parts.length * k * W);
    }
    // Reserve a clean tail under the deepest full-width rip.
    for (const p of all()) {
      if (p.w < W * 0.85 || p.h < H / 2 || qty(p) < 2) continue;
      const pairs = all().filter(q => fit(W, q.w) === 2 && q.h + p.h <= H + EPS && qty(q) >= 2);
      const thin = pairs.sort((a, b) => qty(b) - qty(a))[0];
      if (thin && thin.h < (H - p.h) / 3) {
        take(col(row(thin, thin), p));
        best(pairs.filter(q => q.w === thin.w && q.h > (H - p.h) * 0.9).map(q => col(p, row(q, q))));
      }
    }
  }

  function repeatBands() {
    // Build repeated sheets from runs in three zones. A short panel
    // may complete the end of the deep row. Keep the shallower rows level.
    const repeat = 2;
    const repeated: Block[] = [];
    const levels = levelRows(repeat);
    for (const run of levels) {
      if (run.h < H * 0.4 || run.parts.length < 3) continue;
      for (const end of all().filter(p => fits(p, W - run.w, run.h))) {
        for (const middle of levels) for (const thin of all()) {
          if (middle.h >= run.h || thin.w < W * 0.9 || thin.h >= middle.h) continue;
          const n = fit(H - run.h - middle.h, thin.h);
          if (n >= 2 && n * repeat <= qty(thin)) repeated.push(col(row(run, end), middle, ...times(thin, n)));
        }
      }
    }
    best(repeated, repeat);

    // A full band above repeated equal-length columns with a narrow end stack.
    const columns: Block[] = [];
    for (const top of levelRows(repeat)) {
      if (top.parts.length < 2) continue;
      for (const p of all()) for (const thin of all()) {
        if (p.w !== thin.w || p.h <= thin.h || p.h < H * 0.4) continue;
        const across = fit(W, p.w), n = fit(H - top.h - p.h, thin.h);
        if (across < 2 || n < 2 || qty(thin) < n * across * repeat) continue;
        const core = row(...times(col(p, ...times(thin, n)), across));
        const gap = W - core.w;
        const ends = stacks(false, all().filter(q => qty(q) >= repeat && q.w >= gap * 0.9), gap, H - top.h, 2);
        for (const end of ends) columns.push(col(top, row(core, end)));
      }
    }
    best(columns, repeat);
  }

  function fillGrids() {
    // Gang equal-depth runs, with the longest trim rip at the edge.
    const bands: Block[] = [];
    for (const a of levelRows(1)) {
      if (a.parts.length < 3 || a.parts.some(t => t.item !== a.parts[0].item)) continue;
      for (const b of all()) for (const c of all()) {
        if (b.w < W * 0.85 || b.h >= a.h || c.w < b.w || c.h >= b.h) continue;
        const n = fit(H - a.h - c.h, b.h);
        if (n >= 2 && n <= qty(b)) bands.push(col(a, ...times(b, n), c));
      }
    }
    best(bands);

    // Run a full-height narrow column alongside a capped grid. If
    // there is a tall end piece, allow the cap to extend under it.
    const towers = all().filter(t => fit(H, t.h) >= 3 && qty(t) >= fit(H, t.h) && fit(H, t.h) * t.h > H - k * 2);
    for (const tower of towers) {
      const n = fit(H, tower.h);
      const wall = col(...times(tower, n));
      while (qty(tower) >= n) {
        const layouts: Block[] = [];
        for (const p of all()) {
          if (qty(p) < 4 || p.h * 2 > H || p.h * 2 < H * 0.8) continue;
          const grid = col(row(p, p), row(p, p));
          for (const bottom of all()) {
            const count = fit(H - grid.h, bottom.h);
            if (count < 2 || count > qty(bottom) || bottom.w < grid.w * 0.8) continue;
            const cap = col(...times(bottom, count));
            for (const a of all()) {
              if (a.w > grid.w || a.h > H * 0.55 || a.h < H * 0.45) continue;
              const space = W - wall.w - a.w;
              if (Math.max(grid.w, cap.w) > space + EPS) continue;
              for (const end of all()) {
                if (end.h <= grid.h && end.h >= grid.h * 0.8 && grid.w + end.w <= space + EPS) {
                  const stack = col(...times(a, fit(H, a.h)));
                  layouts.push(row(stack, wall, col(row(grid, end), cap)));
                }
              }
              if (cap.w > grid.w + EPS) continue;
              for (const b of all()) {
                if (b.w > a.w || b.w < a.w * 0.9 || b.h >= a.h) continue;
                for (const c of all()) {
                  if (c.w !== b.w || c.h >= b.h) continue;
                  layouts.push(row(col(a, b, c), col(grid, cap), wall));
                }
              }
            }
          }
        }
        if (!best(layouts)) break;
      }
    }
  }

  function completeBands() {
    // Fill the open band beside a wide rip with a repeated row and
    // a column of common-length parts.
    const wide = all().filter(p => p.w > W * 0.85);
    const main = wide.sort((a, b) => qty(b) - qty(a))[0];
    if (main) {
      const options: Block[] = [];
      for (const thin of wide.filter(p => p.h < main.h / 2)) {
        const depth = H - main.h - thin.h;
        for (const side of all()) {
          const n = fit(depth, side.h);
          if (n !== 1 || qty(side) < 2) continue;
          const copies = Math.min(fit(W, side.w), qty(side));
          for (const end of all()) {
            if (end.w + 2 * side.w > W + EPS || end.h > depth) continue;
            for (const p of all()) {
              if (p.w !== end.w || p.h >= end.h) continue;
              const r = fit(depth - end.h, p.h);
              if (r < 2 || r > qty(p)) continue;
              const m = Math.min(copies, fit(W - end.w, side.w));
              options.push(col(thin, main, row(...times(side, m), col(end, ...times(p, r)))));
            }
          }
        }
      }
      best(options);
      // Repeat a level row, completing the last partial row with
      // a deeper leading piece and a level end.
      const returns: Block[] = [];
      for (const p of all()) {
        const n = fit(W, p.w);
        if (n < 2 || qty(p) <= n || p.w * n < W * 0.9 || main.h + p.h * 2 > H) continue;
        for (const first of all()) for (const end of all()) {
          if (first.h <= p.h || end.h !== p.h || end.w >= p.w) continue;
          const m = Math.min(fit(W - first.w - end.w, p.w), qty(p) - n);
          if (m > 0) returns.push(col(main, row(...times(p, n)), row(first, ...times(p, m), end)));
        }
      }
      best(returns);
      // Flank a tall row with two short stacks of equal width.
      const depth = H - main.h;
      const sides: Block[] = [];
      for (const p of all().filter(p => p.h > depth * 0.9 && p.h <= depth + EPS && qty(p) >= 2)) {
        for (const a of all()) for (const b of all()) {
          if (a.w !== b.w || a.h <= b.h || a.h >= p.h || a.w >= p.w) continue;
          const n = Math.min(qty(p), fit(W - a.w - b.w, p.w));
          if (n < 2) continue;
          for (const end of all()) {
            if (end.w <= a.w && end.h + a.h <= depth + EPS && qty(end) >= 2)
              sides.push(col(main, row(col(a, end), ...times(p, n), col(b, end))));
          }
        }
      }
      best(sides);
      // Cap the repeated shorter pieces together under a taller neighbour.
      const capped: Block[] = [];
      for (const p of all().filter(p => p.h > depth * 0.95 && p.h <= depth + EPS && p.w < W / 2)) {
        for (const q of all().filter(q => q.h < p.h && q.h > p.h / 2)) {
          const n = Math.min(qty(q), fit(W - p.w, q.w));
          if (n < 2) continue;
          for (const c of all()) {
            if (c.w > q.w && c.w <= n * q.w && c.h + q.h <= depth + EPS)
              capped.push(col(main, row(p, col(row(...times(q, n)), c))));
          }
        }
      }
      best(capped);
    }
  }

  function staggerStrips() {
    // For an abundant narrow strip try a staggered stack. Cut one row
    // before a broad rip, another between shoulders, then pack the
    // remaining strips between two equal end pieces.
    const stagger: Block[] = [];
    for (const t of all().filter(p => p.h < H / 8 && qty(p) >= 6)) {
      const across = fit(W, t.w);
      if (across < 2 || 2 * across > qty(t)) continue;
      const band = row(...times(t, across));
      for (const p of all().filter(p => p.w > W * 0.85 && p.h > H / 3)) {
        const depth = H - band.h - p.h;
        for (const a of all().filter(a => a.w + band.w <= W && a.h > depth * 0.8 && a.h <= depth)) {
          for (const b of all().filter(b => b.w === a.w && b.h < a.h && b.h + band.h <= depth && qty(b) >= 2)) {
            const n = fit(depth - band.h, t.h);
            if (n < 2 || n + 2 * across > qty(t)) continue;
            const inner = row(b, col(...times(t, n)), b);
            stagger.push(col(band, p, row(a, col(band, inner))));
          }
        }
      }
    }
    best(stagger);
    // A shallow rip leaves room for a central grid and two side
    // columns. Keep each side aligned, allowing a small step down.
    const inset: Block[] = [];
    for (const p of all().filter(p => p.w > W * 0.85 && p.h < H / 3)) {
      const depth = H - p.h;
      for (const g of all().filter(g => qty(g) >= 4 && g.h * 2 <= depth && g.h * 2 > depth * 0.9)) {
        const grid = row(col(g, g), col(g, g));
        const runs = stacks(false, all().filter(q => q.w < W - grid.w), W - grid.w, depth, 3)
          .filter(b => b.parts.every(t => t.item.w >= b.w * 0.9) && b.parts[0].item.w === b.w);
        for (const left of runs.filter(b => b.h >= depth * 0.95 && b.w > g.w)) {
          for (const right of runs.filter(b => b.parts.length <= 2 && b.w < g.w && b.w + left.w + grid.w <= W + EPS)) {
            inset.push(col(p, row(left, grid, right)));
          }
        }
      }
    }
    best(inset);
  }

  function fillLedges() {
    // Align the longest equal-depth row, extending a matching end
    // piece and filling the opposite ledge with a short stack.
    const ledges: Block[] = [];
    for (const p of all().filter(p => p.w > W * 0.85)) {
      for (const b of levelRows(1)) {
        const [left, ...rest] = b.parts.map(q => q.item);
        const depth = H - p.h - b.h, span = W - left.w;
        if (!rest.length || depth > H / 4 || depth <= 0 || b.w < W * 0.97) continue;
        for (const cap of all().filter(c => c.w === left.w && c.h <= depth)) {
          const stacksAtEnd = stacks(false, all(), span, depth, 3);
          for (const stack of stacksAtEnd) for (const middle of all()) {
            if (middle.h > depth || middle.w + stack.w > span + EPS || middle.w >= stack.w || stack.parts.length < 2) continue;
            ledges.push(col(p, row(col(cap, left), col(row(...rest), row(middle, stack)))));
          }
        }
      }
    }
    best(ledges);
  }

  function splitColumns() {
    // Fill a split sheet with parallel columns, keeping stacks of tall
    // identical pieces together and filling the base of each with shelves.
    const shelves = (w: number, h: number) => {
      const choices = stacks(true, all(), w, h, 2).filter(b => b.w > w * 0.85 &&
        b.parts.every(q => q.item.h >= b.h * 0.8));
      // Prefer a single piece to an equivalent two-piece shelf.
      const singles = choices.filter(b => b.parts.length === 1);
      return choices
        .filter(b => b.parts.length === 1 || !singles.some(other => other.h === b.h && other.w >= b.w - k))
        .map(b => row(...b.parts.map(q => q.item).sort((a, b) => b.h - a.h)));
    };
    function extend(anchor: Block, span: number, height: number) {
      const choices = [anchor];
      for (const b of shelves(span, height - anchor.h)) {
        choices.push(col(anchor, b));
        for (const c of shelves(span, height - anchor.h - b.h)) {
          if (c.h <= b.h) choices.push(col(anchor, b, c));
        }
      }
      return choices.filter(b => b.h > height * 0.97 && stockLimit(b));
    }
    const first = all()[0];
    if (first && first.w < W * 0.6) {
      const tallest = all().sort((a, b) => b.h - a.h)[0];
      const last = row(...times(tallest, qty(tallest)));
      const split: Block[] = [];
      if (last.w + first.w < W && last.h > H * 0.7) {
        const left = extend(row(first), first.w, H);
        const right = extend(last, last.w, H);
        const gap = W - first.w - last.w;
        for (const p of all().filter(p => p.w > gap * 0.92 && p.w <= gap + EPS)) {
          const n = Math.min(qty(p), fit(H, p.h));
          if (n < 2) continue;
          const center = extend(col(...times(p, n)), gap, H);
          for (const a of left) for (const b of center) for (const c of right)
            split.push(row(a, b, c));
        }
      }
      best(split);
    }
  }

  function finishGrid() {
    // Finish with a broad band and a grid. Nest smaller returns below
    // each column, with the shortest single panel at the leading edge.
    const tail = all();
    const left = tail[0];
    if (left && out.length === sheets.length - 1) {
      const remaining = tail.reduce((sum, p) => sum + qty(p), 0);
      const finish: Block[] = [];
      for (const run of levelRows(1).filter(b => b.parts.length > 2)) {
        const line = run.parts.map(q => q.item);
        if (line.at(-1) !== line[0]) line.splice(line.length - 2, 0, line.pop()!);
        const top = row(...line);
        for (const p of tail.filter(p => p.h > H / 3 && qty(p) >= 4)) {
          const n = fit(W - left.w, p.w), m = fit(H - top.h, p.h);
          if (n < 2 || m < 2 || n * m > qty(p)) continue;
          const grid = row(...times(col(...times(p, m)), n));
          for (const cap of tail.filter(q => fits(q, grid.w, H - grid.h - top.h))) {
            const fixed = col(top, row(left, col(grid, cap)));
            if (!stockLimit(fixed)) continue;
            const gap = H - left.h - top.h;
            const extras = tail.flatMap(q => times(q, qty(q) - fixed.parts.filter(t => t.item === q).length));
            const singles = extras.filter(q => q.h > gap * 0.8).sort((a, b) => a.w - b.w);
            const stack = extras.filter(q => !singles.includes(q)).sort((a, b) => b.h - a.h);
            const packed = col(top, row(col(left, row(...singles, col(...stack))), col(grid, cap)));
            if (packed.parts.length === remaining) finish.push(packed);
          }
        }
      }
      best(finish);
    }
  }

  collectRips();
  repeatBands();
  fillGrids();
  completeBands();
  staggerStrips();
  fillLedges();
  splitColumns();
  finishGrid();
  if (all().length) return;
  return out;
}

// Keep established repeats, four-panel grids, full single-size
// bands and balanced rips intact. Pool everything else by oriented
// cutting size, including physical copies of short runs.
export function consolidateRuns(sheets: Board[], rebuild: (s: Board, parts: Part[]) => Board | undefined) {
  const copies = new Map<string, number>();
  for (const s of sheets) copies.set(s.signature, (copies.get(s.signature) ?? 0) + 1);
  const open = sheets.filter(s => {
    if (copies.get(s.signature)! >= 3) return false;
    const depth = s.sheetWidth - s.trimTop - s.trimBottom;
    const length = s.sheetLength - s.trimLeft - s.trimRight;
    const large = s.parts.filter(p => p.width >= length / 3 && p.height >= depth * 0.4);
    if (large.some(p => large.filter(q => p.width === q.width).length >= 4)) return false;
    if (s.parts.filter(p => p.width > length * 0.7 && p.height > depth / 5).length >= 3) return false;
    const bands = new Map<number, Part[]>();
    for (const p of s.parts) {
      if (!bands.has(p.y)) bands.set(p.y, []);
      bands.get(p.y)!.push(p);
    }
    const rows = [...bands.values()];
    if (rows.filter(r => r.length > 1).length >= 2 && rows.every(r => r.every(p => p.width === r[0].width && p.height === r[0].height) &&
      r.length * r[0].width > length * 0.9)) return false;
    const balanced = rows.some(r => r.length >= 3 && r[0].width === r.at(-1)!.width &&
      r[0].height === r.at(-1)!.height && r.some(p => p.height > r[0].height));
    return !(balanced && s.parts.some(p => p.width > length * 0.85));
  });
  if (open.length < 2 || open.length > 64) return sheets;
  let blocks;
  try {
    blocks = runs(open);
  } catch (error) {
    if (error === exhausted) return sheets;
    throw error;
  }
  const layouts = blocks && prepareRuns(blocks, open[0]);
  if (!layouts || layouts.length !== open.length) return sheets;
  // Moving a different edging variant must never duplicate or drop an
  // instance, even if its rectangle is geometrically interchangeable.
  const remaining = new Set(open.flatMap(s => s.parts.map(p => p.instanceId)));
  const changes = new Map<Board, Board>();
  for (const [i, layout] of layouts.entries()) {
    if (!layout.length || layout.some(p => !remaining.delete(p.instanceId))) return sheets;
    const packed = rebuild(open[i], layout);
    if (!packed) return sheets;
    changes.set(open[i], packed);
  }
  if (remaining.size) return sheets;
  const plan = sheets.map(s => changes.get(s) ?? s);
  const distinct = new Set(plan.map(s => s.signature)).size;
  const remnant = (boards: Board[]) => boards.reduce((best, b) => b.offcuts.reduce((v, o) =>
    o.isReusable ? Math.max(v, o.width * o.height) : v, best), 0);
  return distinct <= copies.size && remnant(plan) + EPS >= remnant(sheets) ? plan : sheets;
}
