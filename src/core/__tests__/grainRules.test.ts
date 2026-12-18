import { describe, expect, it } from 'vitest';
import { joinGridRows, runOptimization } from '../guillotineOptimizer';
import { completeGrid, completeMixedGrid, NormalVariants, orderNormalLayouts, takePattern } from '../normalPatterns';
import type { OptimizationSettings, PanelItem, SheetMaterial } from '../types';

const material: SheetMaterial = {
  id: 'board', name: 'Board', length: 10, width: 5, thickness: 0.75,
  hasGrain: true, kerf: 0.1, trimLeft: 0, trimRight: 0, trimTop: 0, trimBottom: 0,
  costPerSheet: 1, pricePerSheet: 1, color: '#ddd',
};
const panel: PanelItem = {
  id: 'part', name: 'Part', materialId: 'board', groupTag: '',
  length: 4, width: 8, quantity: 1, enabled: true, edging: {},
  grain: 'none', rotationMode: 'allow_when_no_grain',
};
const settings: OptimizationSettings = {
  mode: 'normal', subtractEdgingFromCutSize: false, costingMethod: 'full_sheets',
  costPerCut: 0, edgingChargePerFoot: 0, markupPercent: 0, taxPercent: 0,
  currencySymbol: '$', minReusableOffcutDimension: 1, projectTitle: '', customerName: '',
};

it('retains distinct placements of one inventory and assigns each actual instance once', () => {
  const [board] = runOptimization([{ ...panel, length: 4, width: 5, quantity: 2 }], [material], [], settings).sheets;
  const pool = new NormalVariants();
  pool.add('pair', board);
  pool.add('pair', { ...board, parts: [...board.parts].reverse() });
  const shifted = board.parts.map(p => ({ ...p, x: p.x + 1 }));
  pool.add('pair', { ...board, parts: shifted });
  expect(pool.get('pair')).toHaveLength(2);
  const copies = board.parts.map((p, i) => ({ ...p, instanceId: 'copy-' + i, notes: 'copy' }));
  const assignment = takePattern(shifted, copies)!;
  expect(assignment.rest).toEqual([]);
  expect(assignment.placed.map(p => p.x)).toEqual(shifted.map(p => p.x));
  expect(assignment.placed.map(p => p.instanceId)).toEqual(['copy-0', 'copy-1']);
  expect(assignment.placed.every(p => p.notes === 'copy')).toBe(true);
  expect(takePattern(shifted, copies.slice(1))).toBeUndefined();
});

it('breaks near ties without moving a usable opening ahead of a panel that fits', () => {
  const [base] = runOptimization([{ ...panel, length: 3, width: 5, quantity: 3 }], [material], [], settings).sheets;
  const rip = { ...base, parts: base.parts.slice(0, 1), usedAreaSqIn: 46 };
  const mixed = { ...base, offcuts: [], usedAreaSqIn: 45.1 };
  const order = [rip, mixed];
  orderNormalLayouts(order);
  expect(order[0]).toBe(mixed);
  const opening = { x: 0, y: 0, width: 3, height: 5, isReusable: true };
  const blocked = [rip, { ...mixed, offcuts: [opening] }];
  orderNormalLayouts(blocked);
  expect(blocked[0]).toBe(rip);
  const beyond = [rip, { ...mixed, usedAreaSqIn: 44.9 }];
  orderNormalLayouts(beyond);
  expect(beyond[0]).toBe(rip);
});

it('completes a grid from two donors only if the displaced piece has a verified opening', () => {
  const [stock] = runOptimization([{ ...panel, length: 10, width: 5 }], [material], [], settings).sheets;
  const part = (instanceId: string, x: number, y: number, width: number, height: number) =>
    ({ ...stock.parts[0], instanceId, x, y, width, height, cutLength: width, cutWidth: height });
  const board = (id: string, parts: typeof stock.parts) => ({
    ...stock, id, signature: id, parts, usedAreaSqIn: parts.reduce((sum, p) => sum + p.width * p.height, 0),
  });
  const core = [0, 1, 2, 3].map(i => part(String(i), (i % 2) * 3.1, Math.floor(i / 2) * 2.1, 3, 2));
  const first = part('first', 0, 0, 2, 3), second = part('second', 0, 0, 1, 3);
  const sheets = [
    board('base', [...core, part('strip', 6.2, 0, 2, 1)]),
    board('a', [first, part('a1', 2.1, 0, 6, 4)]),
    board('b', [second, part('b1', 1.1, 0, 6, 4)]),
  ];
  const grid = board('grid', [...core, { ...first, x: 6.2 }, { ...second, x: 8.3 }]);
  const rebuild = (width: number) => (s: typeof stock, parts: typeof stock.parts) => ({
    ...board(s.id, parts), offcuts: s.id === 'a' && parts.length === 1 ?
      [{ x: 0, y: 0, width, height: 3, isReusable: false }] : [],
  });
  expect(completeGrid(sheets, [grid], rebuild(1.99))).toBe(sheets);
  const result = completeGrid(sheets, [grid], rebuild(2));
  expect(result[0].parts).toEqual(grid.parts);
  expect(result[1].parts.map(p => p.instanceId)).toEqual(['a1', 'strip']);
  expect(result[2].parts.map(p => p.instanceId)).toEqual(['b1']);
});

it('relocates a blocking panel for a mixed grid and rejects an oversized replacement', () => {
  const [stock] = runOptimization([{ ...panel, length: 10, width: 5 }], [material], [], settings).sheets;
  const part = (instanceId: string, x: number, y: number, width: number, height: number) =>
    ({ ...stock.parts[0], instanceId, x, y, width, height, cutLength: width, cutWidth: height });
  const board = (id: string, parts: typeof stock.parts) => ({
    ...stock, id, signature: id, parts, usedAreaSqIn: parts.reduce((sum, p) => sum + p.width * p.height, 0),
  });
  const core = [part('a', 0, 0, 3.5, 2), part('b', 0, 2.1, 3.5, 2), part('c', 3.6, 0, 3.5, 2)];
  const deep = part('deep', 0, 0, 3.5, 2.4), side = part('side', 0, 0, 1, 3);
  const grid = board('grid', [...core, { ...deep, x: 3.6, y: 2.1 }, { ...side, x: 7.2 }]);
  const plan = (width: number) => [
    board('base', [...core, part('spare', 3.6, 2.1, width, 2.1)]),
    board('first', [deep, part('blocker', 3.6, 0, 0.5, 5), part('fixed', 4.2, 0, 5.8, 5)]),
    board('second', [side, part('wide', 1.1, 0, 8.9, 5)]),
  ];
  const rebuild = (s: typeof stock, parts: typeof stock.parts) => board(s.id, parts);
  const tooWide = plan(4.11);
  expect(completeMixedGrid(tooWide, [grid], rebuild)).toBe(tooWide);
  const before = plan(4.1);
  const after = completeMixedGrid(before, [grid], rebuild);
  expect(after[0].parts).toEqual(grid.parts);
  expect(after[1].parts.find(p => p.instanceId === 'spare')).toMatchObject({ x: 0, y: 0 });
  expect(after[2].parts.find(p => p.instanceId === 'blocker')).toMatchObject({ x: 0, y: 0 });
  const ids = (sheets: typeof before) => sheets.flatMap(s => s.parts.map(p => p.instanceId)).sort();
  expect(ids(after)).toEqual(ids(before));
});

it('joins two partial grids only when the displaced end panels fit with a saw gap', () => {
  const stock = { ...material, length: 100, width: 50, kerf: 1 };
  const [base] = runOptimization([{ ...panel, length: 100, width: 50 }], [stock], [], settings).sheets;
  function board(id: string, rectangles: number[][]) {
    const parts = rectangles.map(([x, y, width, height], i) => ({
      ...base.parts[0], x, y, width, height, instanceId: id + i, cutLength: width, cutWidth: height,
      finishedLength: width, finishedWidth: height,
    }));
    const usedAreaSqIn = parts.reduce((sum, p) => sum + p.width * p.height, 0);
    return { ...base, id, signature: id, parts, usedAreaSqIn, yieldPercent: usedAreaSqIn / 50 };
  }
  const row = [[0, 0, 37, 22], [38, 0, 37, 22], [76, 0, 21, 15], [76, 16, 21, 6]];
  const plan = (h: number) => [
    board('a', [...row, [0, 23, 100, 14]]), board('b', [...row, [0, 23, 100, 15]]),
    board('c', [[0, 0, 7, h], [8, 0, 7, h], [16, 0, 7, h], [24, 0, 76, 50]]),
  ];
  const short = plan(30);
  expect(joinGridRows(short, settings)).toBe(short);
  const before = plan(31);
  const after = joinGridRows(before, settings);
  expect(after[0].parts.filter(p => p.width === 37)).toHaveLength(4);
  expect(after[2].parts.filter(p => p.width === 21).map(p => p.y)).toEqual([0, 16]);
  const ids = (boards: typeof before) => boards.flatMap(s => s.parts.map(p => p.instanceId)).sort();
  expect(ids(after)).toEqual(ids(before));
  expect(after.every(s => s.cuts.length > 0)).toBe(true);
});

it('assigns identical input rows across repeated copies of each Normal layout position', () => {
  const inputs = ['z', 'a'].map(id => ({ ...panel, id, length: 4.9, width: 4.8, quantity: 2 }));
  const result = runOptimization(inputs, [material], [], { ...settings, engine: 'legacy', wastagePlacement: 'maximize' });
  expect(result.sheets).toHaveLength(1);
  const [sheet] = result.sheets;
  expect(sheet.repeatCount).toBe(2);
  expect([sheet.parts, ...sheet.repeatedParts!].map(parts => parts.map(p => p.instanceId)))
    .toEqual([['z-1', 'a-1'], ['z-2', 'a-2']]);
});

describe.each(['legacy', 'new_beta', 'packing_solver'] as const)('%s grain rules', (engine) => {
  const options = { ...settings, engine };

  it('keeps every instance and saw gap when combining long rips with short strips', () => {
    for (const seed of [1, 173, 4096, 98765]) {
      const stock = { ...material, kerf: 0.025 * (1 + seed % 4), trimTop: 0.05, trimRight: 0.1 };
      const sizes = [[9.25, 2.25], [9.1, 2.1], [9.25, 2.25], [4.1, 1.85], [2.5, 0.4], [2.5, 2.05], [2, 1]];
      const panels = sizes.map(([length, width], i): PanelItem => ({
        ...panel, id: String(i), length, width, quantity: 2 + (seed + i) % 5,
        grain: 'length', edging: i === 2 ? { length1: 'edge' } : {},
      }));
      const result = runOptimization(panels, [stock], [], { ...options, optimizationSeed: seed });
      const seen = new Set<string>();
      for (const sheet of result.sheets) {
        const copies = [sheet.parts, ...(sheet.repeatedParts ?? [])];
        expect(copies).toHaveLength(sheet.repeatCount);
        for (const parts of copies) for (const [i, p] of parts.entries()) {
          expect(seen.has(p.instanceId)).toBe(false);
          seen.add(p.instanceId);
          const input = panels[Number(p.panelId)];
          expect(p.edging).toEqual(input.edging);
          expect(p.rotated).toBe(false);
          expect(p.width).toBeCloseTo(input.length);
          expect(p.height).toBeCloseTo(input.width);
          expect(p.x).toBeGreaterThanOrEqual(stock.trimLeft - 1e-6);
          expect(p.y).toBeGreaterThanOrEqual(stock.trimTop - 1e-6);
          expect(p.x + p.width).toBeLessThanOrEqual(stock.length - stock.trimRight + 1e-6);
          expect(p.y + p.height).toBeLessThanOrEqual(stock.width - stock.trimBottom + 1e-6);
          for (const q of parts.slice(i + 1)) {
            expect(Math.max(p.x - q.x - q.width, q.x - p.x - p.width,
              p.y - q.y - q.height, q.y - p.y - p.height)).toBeGreaterThanOrEqual(stock.kerf - 1e-6);
          }
        }
      }
      expect(seen.size).toBe(panels.reduce((n, p) => n + p.quantity, 0));
    }
  }, 15000);

  it('uses current material grain even when an imported panel has grain:none', () => {
    const free = runOptimization([panel], [{ ...material, hasGrain: false }], [], options);
    expect(free.totalPartsPlaced).toBe(1);
    expect(free.sheets[0].parts[0].rotated).toBe(true);
    const constrained = runOptimization([panel], [material], [], options);
    expect(constrained.totalPartsPlaced).toBe(0);
    expect(constrained.unplacedParts[0].panelId).toBe(panel.id);
    const allowed = runOptimization([{ ...panel, rotationMode: 'always_allow' }], [material], [], options);
    expect(allowed.totalPartsPlaced).toBe(1);
  });

  it('does not let a saved manual rotation violate a new grain rule', () => {
    const result = runOptimization([
      { ...panel, length: 4, width: 2, grain: 'length', rotationMode: 'never_rotate' },
    ], [material], [], {
      ...options, manualPlacementOverrides: { 'part-1': { x: 0, y: 0, rotated: true } },
    });
    expect(result.sheets[0].parts[0]).toMatchObject({ rotated: false, width: 4, height: 2 });
  });

  it('changes strip direction without rotating the individual grain-matched panels', () => {
    const members: PanelItem[] = ['a', 'b'].map((id, i) => ({
      ...panel, id, length: 3, width: 2, grain: 'length', rotationMode: 'never_rotate',
      grainMatchGroup: 'Doors', grainMatchPosition: `1${i === 0 ? 'A' : 'B'}`,
    }));
    for (const stripOrientation of ['along_length', 'along_width'] as const) {
      const result = runOptimization(members, [material], [], options, [{ name: 'Doors', stripOrientation }]);
      expect(result.totalPartsPlaced).toBe(2);
      const a = result.sheets[0].parts.find((part) => part.panelId === 'a')!;
      const b = result.sheets[0].parts.find((part) => part.panelId === 'b')!;
      expect(a.rotated).toBe(false);
      expect(b.rotated).toBe(false);
      expect(b.x - a.x).toBeCloseTo(stripOrientation === 'along_length' ? 3.1 : 0);
      expect(b.y - a.y).toBeCloseTo(stripOrientation === 'along_width' ? 2.1 : 0);
    }
  });
});
