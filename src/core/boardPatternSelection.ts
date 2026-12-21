import solver from 'javascript-lp-solver';
import loadHighs, { type Highs } from 'highs';

let highs: Highs | undefined;
export const MIN_PATTERN_SEARCH_PARTS = 12;
export const hasBoardPatternSolver = () => Boolean(highs);
export async function initializeBoardPatternSolver(runtimeUrl?: string) {
  highs = await loadHighs(runtimeUrl ? { locateFile: () => runtimeUrl } : undefined);
}

export interface BoardPattern<T> {
  counts: ReadonlyMap<string, number>;
  board: T;
}

export interface BatchPattern<T> extends BoardPattern<T> {
  copies: number;
  preferred: boolean;
}

// Optimize the complete batch at fixed stock count. Unlike the initial
// covering solve, every demand constraint here is an equality. No surplus
// placements may be dropped from the returned drawings.
export function selectBalancedPatterns<T>(patterns: BatchPattern<T>[], demand: ReadonlyMap<string, number>) {
  if (!highs || !patterns.length || !demand.size) return;
  const total = patterns.reduce((sum, p) => sum + p.copies, 0);
  const preferred = patterns.reduce((sum, p) => sum + (p.preferred ? p.copies : 0), 0);
  if (!total || !preferred) return;
  const terms = new Map([...demand.keys()].map(type => [type, [] as string[]]));
  const names: string[] = [], bounds: string[] = [], objective: string[] = [], constraints: string[] = [];
  for (const [i, pattern] of patterns.entries()) {
    const x = 'x' + i;
    names.push(x);
    let limit = total;
    if (!pattern.counts.size) return;
    for (const [type, n] of pattern.counts) {
      if (!terms.has(type) || !Number.isSafeInteger(n) || n <= 0) return;
      terms.get(type)!.push(n + ' ' + x);
      limit = Math.min(limit, Math.floor(demand.get(type)! / n));
    }
    // Never exchange a completed grid or complementary pair for a
    // different preferred pattern just because the total score improves.
    bounds.push(' ' + (pattern.preferred ? pattern.copies : 0) + ' <= ' + x + ' <= ' + limit);
    // Favor complete grids and complementary rips. A retained single
    // drawing is worth slightly more than a spare copy of a drawing.
    if (pattern.preferred) objective.push('10 ' + x);
    if (pattern.copies) {
      const r = 'r' + i;
      bounds.push(' 0 <= ' + r + ' <= ' + pattern.copies);
      constraints.push(' keep' + i + ': ' + r + ' - ' + x + ' <= 0');
      objective.push((pattern.copies === 1 ? '1.25 ' : '1 ') + r);
    }
  }
  if ([...terms.values()].some(row => !row.length)) return;
  const model = [
    'Maximize', ' obj: ' + objective.join(' + '), 'Subject To',
    ' stock: ' + names.join(' + ') + ' = ' + total,
    ...[...terms].map(([type, row], i) => ' demand' + i + ': ' + row.join(' + ') + ' = ' + demand.get(type)),
    ...constraints, 'Bounds', ...bounds, 'Generals', ...names, 'End',
  ].join('\n');
  // A short wall clock cutoff can discard the entire batch on a busy
  // machine. Bound branch-and-bound work and allow time for slower CPUs.
  // Keep a time ceiling as presolve and the root relaxation can be costly.
  const result = highs.solve(model, { mip_max_nodes: 512, time_limit: 20, output_flag: false });
  if (result.Status !== 'Optimal') return;
  const remaining = new Map(demand);
  const selected: number[] = [];
  let count = 0, score = 0;
  for (const [i, pattern] of patterns.entries()) {
    const column = result.Columns[names[i]];
    if (!column || !('Primal' in column)) return;
    const n = Math.round(column.Primal);
    if (!Number.isSafeInteger(n) || n < 0 || Math.abs(n - column.Primal) > 1e-6 ||
      (pattern.preferred && n < pattern.copies)) return;
    for (const [type, amount] of pattern.counts) remaining.set(type, remaining.get(type)! - n * amount);
    count += n;
    if (pattern.preferred) score += n;
    selected.push(n);
  }
  if (count === total && score > preferred && [...remaining.values()].every(v => v === 0)) return selected;
}

export function boardPatternKey(counts: ReadonlyMap<string, number>): string {
  const entries = [...counts];
  entries.sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0));
  let out = '';
  for (let i = 0; i < entries.length; i++) {
    if (i > 0) out += ',';
    out += entries[i][0] + ':' + entries[i][1];
  }
  return out;
}

let stripDecisionsScratch = new Uint32Array(0);

export function selectStripItems<T extends { size: number }>(
  items: readonly T[], scores: Float64Array, valueOf: (item: T) => number,
): T[] {
  const capacity = scores.length - 1;
  const wordsPerItem = Math.ceil(scores.length / 32);
  const needed = items.length * wordsPerItem;
  if (stripDecisionsScratch.length < needed) {
    stripDecisionsScratch = new Uint32Array(needed);
  } else {
    stripDecisionsScratch.fill(0, 0, needed);
  }
  const decisions = stripDecisionsScratch;
  scores.fill(-1);
  scores[0] = 0;
  let maxReach = 0;
  for (const [index, item] of items.entries()) {
    const value = valueOf(item);
    maxReach = Math.min(capacity, maxReach + item.size);
    const row = index * wordsPerItem;
    for (let length = maxReach; length >= item.size; length--) {
      const previous = scores[length - item.size];
      if (previous < 0 || previous + value <= scores[length]) continue;
      scores[length] = previous + value;
      decisions[row + (length >>> 5)] |= 1 << (length & 31);
    }
  }

  let length = 0;
  for (let candidate = 1; candidate <= maxReach; candidate++) {
    if (scores[candidate] > scores[length]) length = candidate;
  }
  const selected: T[] = [];
  // Walk earlier item rows, since a later item can overwrite a shorter score.
  for (let index = items.length - 1; index >= 0 && length > 0; index--) {
    const word = decisions[index * wordsPerItem + (length >>> 5)];
    if (!(word & (1 << (length & 31)))) continue;
    selected.push(items[index]);
    length -= items[index].size;
  }
  return selected;
}

// Prices from the relaxed cutting-stock problem guide the next patterns
// toward pieces the current collection has trouble placing efficiently.
export function boardPatternPrices<T>(
  patterns: Iterable<BoardPattern<T>>, demand: ReadonlyMap<string, number>,
): Map<string, number> {
  const variables: Record<string, Record<string, number>> = {};
  for (const [type, quantity] of demand) variables[type] = { demand: quantity };
  const constraints: Record<string, { max: number }> = {};
  let index = 0;
  for (const pattern of patterns) {
    const id = `board${index++}`;
    constraints[id] = { max: 1 };
    for (const [type, quantity] of pattern.counts) variables[type][id] = quantity;
  }
  const result = solver.Solve({ optimize: 'demand', opType: 'max', constraints, variables });
  if (!result || typeof result !== 'object' || !('feasible' in result) || !result.feasible) return new Map();
  const values = result as Record<string, unknown>;
  return new Map([...demand.keys()].map(type => [type, Number(values[type] ?? 0)]));
}

// Cover all required pieces using fewer boards. Extra positions on a pattern
// are left as offcuts when the placements are assigned to the real job.
export function selectBoardPatterns<T>(
  patterns: BoardPattern<T>[], demand: ReadonlyMap<string, number>, boardLimit: number,
): T[] | undefined {
  if (!highs || boardLimit < 1 || !patterns.length) return;
  if (patterns.length > 350) {
    const fraction = solveWithHighs(patterns, demand, boardLimit, 6, false);
    if (fraction.infeasible) return;
    const committed = patterns.flatMap((pattern, index) => Array.from({
      length: Math.min(boardLimit, Math.max(0, Math.floor(Number(fraction[`pattern${index}`] ?? 0) + 1e-7))),
    }, () => pattern));
    if (committed.length && committed.length < boardLimit) {
      for (const release of [7, 0, 3, 12]) {
        const fixed = committed.slice(0, Math.max(0, committed.length - release));
        if (!fixed.length) break;
        const outstanding = new Map(demand);
        for (const pattern of fixed) for (const [type, count] of pattern.counts) {
          outstanding.set(type, Math.max(0, outstanding.get(type)! - count));
        }
        const feasible = patterns.filter(pattern => [...pattern.counts].every(([type, count]) =>
          count <= outstanding.get(type)!));
        if (!feasible.length || [...outstanding].some(([type, count]) =>
          count > 0 && !feasible.some(pattern => pattern.counts.has(type)))) continue;
        for (const [type, count] of outstanding) if (!count) outstanding.delete(type);
        const residual = selectFromPool(feasible, outstanding, boardLimit - fixed.length, 8);
        if (residual) return [...fixed.map(pattern => pattern.board), ...residual];
      }
    }
    const prices = boardPatternPrices(patterns, demand);
    if (prices.size) {
      const ranked = patterns.map(pattern => ({
        pattern, value: [...pattern.counts].reduce((sum, [type, count]) => sum + count * (prices.get(type) ?? 0), 0),
      })).sort((a, b) => b.value - a.value);
      const useful = new Set<BoardPattern<T>>();
      for (const cap of [28, 65]) {
        for (const type of demand.keys()) {
          let found = 0;
          for (const { pattern } of ranked) {
            if (!pattern.counts.has(type)) continue;
            useful.add(pattern);
            if (++found >= cap) break;
          }
        }
        const result = selectFromPool([...useful], demand, boardLimit, 4);
        if (result) return result;
      }
    }
  }
  return selectFromPool(patterns, demand, boardLimit, 12);
}

// The incumbent uses the exact inventory. Keep its sheet count and try to
// cover that inventory with fewer distinct patterns.
export function repeatBoardPatterns<T>(
  patterns: ReadonlyMap<string, BoardPattern<T>>, incumbent: ReadonlyMap<BoardPattern<T>, number>,
  buildRemainder?: (counts: ReadonlyMap<string, number>) => BoardPattern<T> | undefined,
): T[] | undefined {
  if (incumbent.size < 3) return;
  const quantities = new Map(incumbent);
  // Reuse an already-selected pattern when two sheets can be replaced by it
  // and one other feasible pattern with exactly the same combined inventory.
  const attempted = new Set<string>();
  let buildMissing = false;
  for (let progress = true; progress;) {
    progress = false;
    const current = [...quantities.keys()];
    pair: for (const [index, first] of current.entries()) {
      for (const second of current.slice(index + 1)) {
        if (quantities.get(first) !== 1 || quantities.get(second) !== 1) continue;
        const combined = new Map(first.counts);
        for (const [type, count] of second.counts) combined.set(type, (combined.get(type) ?? 0) + count);
        for (const repeat of current) {
          if (repeat === first || repeat === second ||
            [...repeat.counts].some(([type, count]) => count > (combined.get(type) ?? 0))) continue;
          const rest = new Map(combined);
          for (const [type, count] of repeat.counts) {
            const remaining = rest.get(type)! - count;
            if (remaining) rest.set(type, remaining);
            else rest.delete(type);
          }
          const key = boardPatternKey(rest);
          let other = patterns.get(key);
          // Bound the packing work spent on inventories absent from the pool.
          if (!other && buildMissing && buildRemainder && attempted.size < 160 && !attempted.has(key)) {
            attempted.add(key);
            other = buildRemainder(rest);
          }
          if (!other) continue;
          quantities.delete(first);
          quantities.delete(second);
          for (const pattern of [repeat, other]) quantities.set(pattern, (quantities.get(pattern) ?? 0) + 1);
          progress = true;
          break pair;
        }
      }
    }
    if (!progress && !buildMissing && buildRemainder) {
      buildMissing = true;
      progress = true;
    }
  }
  if (quantities.size < incumbent.size) {
    return [...quantities].flatMap(([pattern, count]) => Array.from({ length: count }, () => pattern.board));
  }
}

function selectFromPool<T>(
  patterns: BoardPattern<T>[], demand: ReadonlyMap<string, number>, boardLimit: number, seconds: number,
): T[] | undefined {
  const values = solveWithHighs(patterns, demand, boardLimit, seconds);
  if (!values.feasible) return;
  const selected: T[] = [];
  const used = new Map<string, number>();
  for (const [index, pattern] of patterns.entries()) {
    const copies = Number(values[`pattern${index}`] ?? 0);
    const count = Math.round(copies);
    if (!Number.isFinite(copies) || Math.abs(copies - count) > 1e-6 || count < 0 ||
        count + selected.length > boardLimit) return;
    for (const [type, quantity] of pattern.counts) used.set(type, (used.get(type) ?? 0) + count * quantity);
    for (let copy = 0; copy < count; copy++) selected.push(pattern.board);
  }
  if ([...demand].some(([type, quantity]) => (used.get(type) ?? 0) < quantity)) return;
  return selected;
}

function solveWithHighs<T>(patterns: BoardPattern<T>[], demand: ReadonlyMap<string, number>, boardLimit: number, seconds: number, integer = true) {
  const names = patterns.map((_, index) => `pattern${index}`);
  const terms = new Map([...demand.keys()].map(type => [type, [] as string[]]));
  for (const [index, pattern] of patterns.entries()) {
    for (const [type, quantity] of pattern.counts) terms.get(type)!.push(`${quantity} ${names[index]}`);
  }
  const sum = names.join(' + ');
  const model = [
    'Minimize', ` obj: ${sum}`, 'Subject To', ` boards: ${sum} <= ${boardLimit}`,
    ...[...demand].map(([type, quantity]) => ` ${type}: ${terms.get(type)!.join(' + ')} >= ${quantity}`),
    ...(integer ? ['Generals', ...names] : []), 'End',
  ].join('\n');
  const result = highs!.solve(model, { time_limit: seconds, output_flag: false,
    ...(integer ? { objective_target: boardLimit + 0.1 } : {}) });
  return { feasible: result.Status !== 'Infeasible' && Number.isFinite(result.ObjectiveValue),
    infeasible: result.Status === 'Infeasible', ...Object.fromEntries(Object.entries(result.Columns ?? {})
    .map(([name, column]) => [name, 'Primal' in column ? column.Primal : 0])) } as Record<string, number | boolean>;
}
