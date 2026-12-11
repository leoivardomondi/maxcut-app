import solver from 'javascript-lp-solver';
import loadHighs, { type Highs } from 'highs';

let highs: Highs | undefined;
export const hasBoardPatternSolver = () => Boolean(highs);
export async function initializeBoardPatternSolver(runtimeUrl?: string) {
  highs = await loadHighs(runtimeUrl ? { locateFile: () => runtimeUrl } : undefined);
}

export interface BoardPattern<T> {
  counts: ReadonlyMap<string, number>;
  board: T;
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
