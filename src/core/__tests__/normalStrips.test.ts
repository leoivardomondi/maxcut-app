import { beforeAll, describe, expect, it } from 'vitest';
import { verifyCuts } from './verifyCuts';
import { initializeBoardPatternSolver } from '../boardPatternSelection';
import { runOptimization } from '../guillotineOptimizer';
import { layoutEdges } from '../layoutEdging';
import { gridWithEndStack } from '../normalStrips';
import type { OptimizationSettings, OptimizedSheet, PanelItem, PlacedPart, SheetMaterial } from '../types';

const mm = (v: number) => Math.round(v * 25400) / 1000;
const settings: OptimizationSettings = {
  mode: 'normal', engine: 'legacy', wastagePlacement: 'maximize', optimizationSeed: 972606432,
  subtractEdgingFromCutSize: true, costingMethod: 'full_sheets', minReusableOffcutDimension: 6,
  costPerCut: 0, edgingChargePerFoot: 0, markupPercent: 0, taxPercent: 0,
  projectTitle: '', customerName: '', currencySymbol: '$',
};

function stock(id: string, hasGrain: boolean, trim = 4): SheetMaterial {
  return {
    id, name: id, length: 2440 / 25.4, width: 1220 / 25.4, hasGrain, thickness: 18 / 25.4,
    kerf: 3.5 / 25.4, trimLeft: trim / 25.4, trimRight: trim / 25.4, trimTop: trim / 25.4,
    trimBottom: trim / 25.4, costPerSheet: 0, color: '#ddd',
  };
}
const materials = [stock('A', false), stock('B', true)];
const edges = ['A', 'B'].map(id => ({
  id, name: id, thickness: 1 / 25.4, color: '#ddd', costPerFoot: 0, wastagePercent: 0,
}));

type Row = [string, number, number, number, string?];
function inputs(rows: Row[]): PanelItem[] {
  return rows.map(([materialId, l, w, quantity, mask = '0000'], i) => ({
    id: String(i), name: 'Panel ' + i, groupTag: '', materialId, quantity, length: l / 25.4, width: w / 25.4,
    enabled: true, grain: 'none', rotationMode: 'allow_when_no_grain', includeEdgingThicknessOverride: 'exclude',
    edging: Object.fromEntries(['length1', 'length2', 'width1', 'width2'].map((side, j) =>
      [side, mask[j] === '1' ? materialId : undefined])),
  }));
}

// Anonymized input order, sizes, rotation permissions, edging and seed
// from a separate saved job. The report does not print the solver mode.
const panels = inputs([
  ['A', 1200, 600, 1, '1111'], ['A', 564, 232, 1, '0010'], ['A', 564, 232, 1, '0010'],
  ['B', 1164, 564, 1], ['B', 214, 564, 1], ['B', 579, 210, 1, '1111'], ['B', 579, 210, 1, '1111'],
  ['B', 400, 150, 4, '1000'], ['B', 512, 150, 4, '1000'], ['A', 900, 50, 2], ['A', 364, 50, 2],
  ['B', 1164, 214, 1], ['B', 548, 400, 2],
]);

// Compare the drawing in millimetres. Read the edging on the four
// physical sides in report order after applying the panel rotation.
function drawing(parts: PlacedPart[]) {
  return parts.map(p => {
    const sides = layoutEdges(p);
    const mask = [1, 3, 0, 2].map(i => Number(Boolean(sides[i].id))).join('');
    return [...[p.x, p.y, p.width, p.height].map(mm), p.panelUniqueNumber, Number(p.rotated), mask];
  });
}
function travel(s: OptimizedSheet) {
  return mm(s.cuts.reduce((sum, c) => sum + Math.hypot(c.x2 - c.x1, c.y2 - c.y1), 0) * s.repeatCount);
}

const expected = [
  [
    [4, 4, 600, 1200, 1, 1, '1111'], [607.5, 57.5, 232, 564, 2, 1, '1000'],
    [607.5, 625, 232, 564, 2, 1, '1000'], [607.5, 4, 900, 50, 3, 0, '0000'],
    [843, 57.5, 50, 364, 4, 1, '0000'], [843, 425, 50, 364, 4, 1, '0000'],
    [1511, 4, 900, 50, 3, 0, '0000'],
  ], [
    [4, 789, 548, 400, 1, 0, '0000'], [4, 4, 1164, 214, 2, 0, '0000'],
    [4, 221.5, 1164, 564, 3, 0, '0000'], [555.5, 789, 548, 400, 1, 0, '0000'],
    [1171.5, 221.5, 214, 564, 4, 0, '0000'], [1171.5, 4, 579, 210, 5, 0, '1111'],
    [1389, 221.5, 512, 150, 6, 0, '1000'], [1389, 375, 512, 150, 6, 0, '1000'],
    [1389, 528.5, 400, 150, 7, 0, '1000'], [1389, 682, 400, 150, 7, 0, '1000'],
    [1389, 835.5, 400, 150, 7, 0, '1000'], [1389, 989, 400, 150, 7, 0, '1000'],
    [1754, 4, 579, 210, 5, 0, '1111'], [1904.5, 221.5, 512, 150, 6, 0, '1000'],
    [1904.5, 375, 512, 150, 6, 0, '1000'],
  ],
];

describe('Normal on small stock runs', () => {
  beforeAll(async () => { await initializeBoardPatternSolver(); });

  it('matches both material drawings, symbols, edge positions and printed travel for 22 panels', () => {
    const result = runOptimization(panels, materials, edges, settings);
    expect(result.usesReferenceLayouts).toBe(false);
    expect(result.unplacedParts).toEqual([]);
    expect(result.totalPhysicalSheets).toBe(2);
    expect(result.sheets.map(s => s.materialId)).toEqual(['A', 'B']);
    expect(result.sheets.map(s => drawing(s.parts))).toEqual(expected);
    expect(result.sheets.map(travel)).toEqual([13925.5, 21367.5]);
    expect(runOptimization(panels, materials, edges, { ...settings, preferNormalStripCuts: true }).sheets)
      .toEqual(result.sheets);
    result.sheets.forEach(verifyCuts);
    expect(new Set(result.sheets.flatMap(s => s.parts.map(p => p.instanceId))).size).toBe(22);
    expect(100 - result.overallYieldPercent).toBeCloseTo(43.51, 2);
  });

  it('fits a side piece without ordering a fourth board and repeats the unobstructed row', () => {
    // Only the drawing survived for this case. Reconstruct demand from
    // the legend and repeat counts, using the default seed and no trim.
    const rows = inputs([['B', 1000, 800, 3, '1111'], ['B', 455, 78, 1, '1100'], ['B', 455, 800, 9, '1100']]);
    const result = runOptimization(rows, [stock('B', true, 0)], edges, { ...settings, optimizationSeed: undefined });
    expect(result.usesReferenceLayouts).toBe(false);
    expect(result.unplacedParts).toEqual([]);
    expect(result.totalPhysicalSheets).toBe(3);
    expect(result.sheets.map(s => s.repeatCount)).toEqual([1, 2]);
    const copies = result.sheets.flatMap(s => [s.parts, ...(s.repeatedParts ?? [])]);
    expect(drawing(copies[0])).toEqual([
      [0, 0, 1000, 800, 1, 0, '1111'], [0, 803.5, 455, 78, 2, 0, '1100'],
      [1003.5, 0, 455, 800, 3, 0, '1100'], [1462, 0, 455, 800, 3, 0, '1100'],
      [1920.5, 0, 455, 800, 3, 0, '1100'],
    ]);
    for (const parts of copies.slice(1)) expect(drawing(parts)).toEqual([
      [0, 0, 455, 800, 1, 0, '1100'], [458.5, 0, 1000, 800, 2, 0, '1111'],
      [1462, 0, 455, 800, 1, 0, '1100'], [1920.5, 0, 455, 800, 1, 0, '1100'],
    ]);
    expect(new Set(copies.flat().map(p => p.instanceId)).size).toBe(13);
    expect(result.sheets.map(travel)).toEqual([6511.5, 11280]);
    expect(runOptimization(rows, [stock('B', true, 0)], edges,
      { ...settings, optimizationSeed: undefined, preferNormalStripCuts: true }).sheets).toEqual(result.sheets);
    result.sheets.forEach(verifyCuts);
  });

  // Synthetic sensitivity checks. These variations have no original reports.
  it('keeps the layout after reversing the input order or changing just the seed', () => {
    for (const result of [
      runOptimization([...panels].reverse(), materials, edges, settings),
      runOptimization(panels, materials, edges, { ...settings, optimizationSeed: 1 }),
    ]) expect(result.sheets.map(s => drawing(s.parts))).toEqual(expected);
  });

  it('respects locked orientations and refits the run when dimensions or quantity change', () => {
    const vary = (change: Partial<PanelItem>) => runOptimization(
      panels.filter(p => p.materialId === 'A').map(p => p.id === '9' ? { ...p, ...change } : p),
      [materials[0]], edges, settings);
    const strips = (change: Partial<PanelItem>) => vary(change).sheets.flatMap(s => s.parts.filter(p => p.panelId === '9'));
    expect(strips({ rotationMode: 'force_rotated' }).map(p => p.rotated)).toEqual([true, true]);
    expect(strips({ length: 901 / 25.4 }).map(p => mm(p.x))).toEqual([607.5, 1512]);
    expect(strips({ quantity: 3 }).map(p => p.rotated)).toEqual([true, true, true]);
    expect(strips({ edging: { length1: 'A' } }).map(p => p.edging.length1)).toEqual(['A', 'A']);
  });
});

// Live comparisons in MaxCut Community Edition 2.9.6.8, Normal / Maximize.
// We recorded dimensions, symbols, edging and cut totals from the drawings.
// Positions follow from the displayed arrangement, 4 mm trims and 3.5 mm kerf.
// Compare positions independently of the order in which parts were emitted.
const fit: Row[] = [['B', 1100, 540, 2], ['B', 720, 450, 2], ['B', 480, 180, 4], ['B', 400, 90, 3]];
const leading = [[4, 4, 1100, 540, 2], [4, 547.5, 1100, 540, 2],
  [4, 1091, 400, 90, 1], [407.5, 1091, 400, 90, 1]];
const fitted = [...leading, [1107.5, 4, 720, 450, 3], [1107.5, 457.5, 720, 450, 3],
  [1107.5, 911, 480, 180, 4], [1107.5, 1094.5, 400, 90, 1],
  ...[4, 187.5, 371].map(y => [1831, y, 480, 180, 4])];
type Trial = {
  name: string; rows: Row[]; layouts: number[][][]; cuts: number[]; waste: number; seed?: number; edged?: boolean;
};
const base: Trial = { name: 'single sheet', rows: fit, layouts: [fitted], cuts: [18115], waste: 23.09 };
const trials: Trial[] = [
  base,
  { ...base, name: 'reversed input', rows: [...fit].reverse() },
  { ...base, name: 'alternate seed', seed: 1456705 },
  { ...base, name: 'one long edge', edged: true, rows: fit.map(([id, l, w, n]) => [id, l, w, n, '1000']) },
  {
    name: 'mixed grid and end stack',
    rows: [['B', 1970, 550, 2], ['B', 780, 380, 4], ['B', 410, 300, 4], ['B', 600, 120, 6], ['B', 330, 90, 2]],
    layouts: [
      [[4, 4, 1970, 550, 2], [4, 557.5, 1970, 550, 2], [4, 1111, 330, 90, 1], [337.5, 1111, 330, 90, 1],
        ...[4, 307.5, 611, 914.5].map(y => [1977.5, y, 410, 300, 3])],
      [...[4, 787.5].flatMap(x => [4, 387.5].map(y => [x, y, 780, 380, 1])),
        ...[4, 127.5, 251, 374.5, 498, 621.5].map(y => [1571, y, 600, 120, 2])],
    ],
    cuts: [16166.5, 17186.5], waste: 27.17,
  },
  {
    name: 'repeated runs',
    rows: [['B', 2300, 380, 3], ['B', 1060, 500, 4], ['B', 700, 125, 4]],
    layouts: [
      [4, 387.5, 771].map(y => [4, y, 2300, 380, 1]),
      [...[4, 1067.5].flatMap(x => [4, 507.5].map(y => [x, y, 1060, 500, 1])),
        ...[4, 707.5, 1411].map(x => [x, 1011, 700, 125, 2])],
      [[4, 4, 700, 125, 1]],
    ],
    cuts: [15416, 16261.5, 9861], waste: 42.98,
  },
  {
    name: 'one additional large panel',
    rows: [['B', 1100, 540, 3], ...fit.slice(1)],
    layouts: [
      [...leading, [1107.5, 4, 1100, 540, 2], [1107.5, 547.5, 720, 450, 3], [1107.5, 1001, 480, 180, 4],
        ...[547.5, 731, 914.5].map(y => [1831, y, 480, 180, 4]), [1831, 1098, 400, 90, 1]],
      [[4, 4, 720, 450, 1]],
    ],
    cuts: [18626.5, 9236], waste: 51.57,
  },
];

describe('Normal on grained stock in MaxCut 2.9.6.8', () => {
  beforeAll(async () => { await initializeBoardPatternSolver(); });

  it('allows an exact grid fit and rejects a 1 mm shortfall after both kerfs and trims', () => {
    // Synthetic boundary check. The grid needs 2 × 780 + 600 + 2 × 3.5 mm.
    const rows = inputs([['B', 780, 380, 4], ['B', 600, 120, 6]]);
    const [sheet] = runOptimization(rows, [materials[1]], edges, settings).sheets;
    const candidates = (length: number) => [...gridWithEndStack({ ...sheet, sheetLength: length / 25.4 })];
    const [fit] = candidates(2175);
    expect(fit.map(p => p.instanceId).sort()).toEqual(sheet.parts.map(p => p.instanceId).sort());
    expect(mm(Math.max(...fit.map(p => p.x + p.width)))).toBe(2171);
    expect(candidates(2174)).toEqual([]);
  });

  it.each(trials)('reproduces $name with both cut preferences', ({ rows, seed, layouts, cuts, waste, edged }) => {
    const demand = inputs(rows);
    const count = demand.reduce((n, p) => n + p.quantity, 0);
    for (const preferNormalStripCuts of [false, true]) {
      const result = runOptimization(demand, [materials[1]], edges, {
        ...settings, optimizationSeed: seed ?? 1456704, preferNormalStripCuts,
      });
      expect(result.usesReferenceLayouts).toBe(false);
      expect(result.unplacedParts).toEqual([]);
      expect(result.totalPhysicalSheets).toBe(layouts.length);
      expect(result.sheets.map(s => s.repeatCount)).toEqual(layouts.map(() => 1));
      expect(result.sheets.map(s => drawing(s.parts).sort())).toEqual(
        layouts.map(parts => parts.map(p => [...p, 0, edged ? '1000' : '0000']).sort()));
      expect(result.sheets.map(travel)).toEqual(cuts);
      expect(100 - result.overallYieldPercent).toBeCloseTo(waste, 2);
      expect(new Set(result.sheets.flatMap(s => s.parts.map(p => p.instanceId))).size).toBe(count);
      result.sheets.forEach(verifyCuts);
    }
  });
});
