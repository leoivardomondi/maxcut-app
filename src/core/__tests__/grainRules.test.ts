import { describe, expect, it } from 'vitest';
import { runOptimization } from '../guillotineOptimizer';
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
