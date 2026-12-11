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

describe.each(['legacy', 'new_beta', 'packing_solver'] as const)('%s grain rules', (engine) => {
  const options = { ...settings, engine };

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
