import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { runOptimization } from '../guillotineOptimizer';
import { initializeBoardPatternSolver, selectStripItems } from '../boardPatternSelection';
import { computePanelDimensions } from '../panelMath';
import { edgingPattern, jobEdgingPatternMap, sheetEdgingIds } from '../layoutEdging';
import type { EdgingMaterial, OptimizationSettings, PanelItem, SheetMaterial } from '../types';

// Only cutting inputs are retained: no customer information or connection settings.
const job = JSON.parse(readFileSync(new URL('./fixtures/smart-class-375.json', import.meta.url), 'utf8')) as {
  panels: PanelItem[];
  materials: SheetMaterial[];
  edgingMaterials: EdgingMaterial[];
  settings: OptimizationSettings;
};
const tolerance = 1e-5;

describe('375-panel production benchmark', () => {
  it('keeps both distinct pieces when the later piece replaces a shorter strip score', () => {
    const first = { size: 20, value: 1 };
    const second = { size: 20, value: 2 };
    expect(selectStripItems([first, second], new Float64Array(41), item => item.value)).toEqual([second, first]);
  });

  it('repeats the same initial result with the same seed', () => {
    const run = () => runOptimization(job.panels, job.materials, job.edgingMaterials, job.settings);
    expect(run()).toEqual(run());
  }, 20000);

  it('finds 64 boards from inputs alone and preserves cutting and edging constraints', async () => {
    await initializeBoardPatternSolver();
    const result = runOptimization(job.panels, job.materials, job.edgingMaterials, job.settings);
    expect(result.unplacedParts).toEqual([]);
    expect(result.totalPhysicalSheets).toBe(64);
    expect(result.sheets.length).toBeLessThanOrEqual(42);
    expect(result.totalPartsPlaced).toBe(375);
    const patterns = jobEdgingPatternMap(result.sheets, job.edgingMaterials);
    expect(Object.fromEntries(job.edgingMaterials.map(material =>
      [material.name, edgingPattern(patterns.get(material.id)!)]))).toEqual({
      'Dark grey 1mm': '3 3',
      'Monument Oak 1mm': '5 2 1 2 1 2',
      'Zalzach 1mm': '1 1',
    });
    expect(result.sheets.filter(sheet => sheet.materialName.startsWith('Backer'))
      .every(sheet => sheetEdgingIds(sheet.parts).length === 0)).toBe(true);
    expect(result.usesReferenceLayouts).toBe(false);
    expect([...new Set(result.sheets.map(sheet => sheet.materialName))]).toEqual([
      'Backer Summer Oak 3mm', 'Dark Grey Particle 18mm', 'Moonlight 18mm', 'Summer Oak MDF 18mm',
    ]);
    expect(result.sheets.filter(sheet => sheet.materialName === 'Backer Summer Oak 3mm')
      .map(sheet => sheet.repeatCount)).toEqual([1, 1, 8, 1, 2, 1]);
    expect(result.sheets.filter(sheet => sheet.materialName.startsWith('Summer Oak'))
      .reduce((sum, sheet) => sum + sheet.repeatCount, 0)).toBe(43);
    const lastSummerOak = result.sheets.filter(sheet => sheet.materialName.startsWith('Summer Oak')).at(-1)!;
    expect(lastSummerOak.parts).toHaveLength(5);
    expect(lastSummerOak.parts.some(part => {
      const dimensions = [part.cutLength, part.cutWidth].map(value => Math.round(value * 25.4)).join('x');
      return dimensions === '764x50' || dimensions === '500x130';
    })).toBe(false);
    expect(lastSummerOak.offcuts.some(offcut => offcut.isReusable &&
      offcut.width * 25.4 >= 1430 - tolerance && offcut.height * 25.4 >= 493.5 - tolerance)).toBe(true);
    const physicalSheets = result.sheets.flatMap(sheet =>
      [sheet.parts, ...(sheet.repeatedParts ?? [])].map(parts => ({ sheet, parts })));
    for (const [index, { sheet }] of physicalSheets.entries()) {
      const later = physicalSheets.slice(index + 1).filter(other => other.sheet.materialId === sheet.materialId);
      expect(sheet.offcuts.some(offcut => later.some(({ parts }) =>
        parts.some(part => part.width <= offcut.width + tolerance && part.height <= offcut.height + tolerance)))).toBe(false);
    }
    const markedLayout = result.sheets.find(sheet => sheet.parts.length === 10 &&
      sheet.parts.filter(part => Math.abs(part.height * 25.4 - 150) < tolerance).length === 3);
    expect(markedLayout).toBeDefined();
    const narrowStrip = markedLayout!.parts.filter(part => Math.abs(part.height * 25.4 - 150) < tolerance)
      .sort((a, b) => a.x - b.x);
    for (const [index, part] of narrowStrip.slice(1).entries()) {
      const prior = narrowStrip[index];
      expect(part.y).toBeCloseTo(prior.y, 5);
      expect(part.x).toBeCloseTo(prior.x + prior.width + markedLayout!.kerf, 5);
    }
    expect(markedLayout!.offcuts.some(offcut => offcut.width * 25.4 >= 275.5 - tolerance &&
      offcut.height * 25.4 >= 150 - tolerance),
    JSON.stringify(markedLayout!.offcuts.map(offcut => [offcut.width * 25.4, offcut.height * 25.4]))).toBe(true);
    expect(job.materials.filter(m => m.hasGrain).map(m => m.name)).toEqual([
      'Summer Oak MDF 18mm', 'Moonlight 18mm', 'Backer Summer Oak 3mm',
    ]);

    const counts = new Map<string, number>();
    const previousYield = new Map<string, number>();
    const edges = Object.fromEntries(job.edgingMaterials.map(edge => [edge.id, edge]));
    for (const sheet of result.sheets) {
      expect(sheet.yieldPercent).toBeLessThanOrEqual((previousYield.get(sheet.materialId) ?? 100) + tolerance);
      previousYield.set(sheet.materialId, sheet.yieldPercent);
      const material = job.materials.find(m => m.id === sheet.materialId)!;
      expect(material.kerf * 25.4).toBeCloseTo(3.5);
      expect(material.trimLeft * 25.4).toBeCloseTo(4);
      const symbols = new Map<string, number>();
      for (const part of sheet.parts) {
        const key = `${part.cutLength.toFixed(6)}x${part.cutWidth.toFixed(6)}`;
        if (!symbols.has(key)) symbols.set(key, symbols.size + 1);
        expect(part.panelUniqueNumber).toBe(symbols.get(key));
      }
      const copies = [sheet.parts, ...(sheet.repeatedParts ?? [])];
      expect(copies).toHaveLength(sheet.repeatCount);
      for (const part of copies.flat()) {
        counts.set(part.panelId, (counts.get(part.panelId) ?? 0) + 1);
        const panel = job.panels.find(p => p.id === part.panelId)!;
        expect(part.edging).toEqual(panel.edging);
        if (material.hasGrain) expect(part.rotated).toBe(false);
        const dims = computePanelDimensions(panel, edges, job.settings.subtractEdgingFromCutSize);
        expect(panel.materialId).toBe(sheet.materialId);
        expect(part.width).toBeCloseTo(part.rotated ? dims.cutWidth : dims.cutLength, 6);
        expect(part.height).toBeCloseTo(part.rotated ? dims.cutLength : dims.cutWidth, 6);
        expect(part.x).toBeGreaterThanOrEqual(material.trimLeft - tolerance);
        expect(part.y).toBeGreaterThanOrEqual(material.trimTop - tolerance);
        expect(part.x + part.width).toBeLessThanOrEqual(sheet.sheetLength - material.trimRight + tolerance);
        expect(part.y + part.height).toBeLessThanOrEqual(sheet.sheetWidth - material.trimBottom + tolerance);
      }
      for (let i = 0; i < sheet.parts.length; i++) {
        const a = sheet.parts[i];
        for (const b of sheet.parts.slice(i + 1)) {
          expect(a.x + a.width + material.kerf <= b.x + tolerance ||
            b.x + b.width + material.kerf <= a.x + tolerance ||
            a.y + a.height + material.kerf <= b.y + tolerance ||
            b.y + b.height + material.kerf <= a.y + tolerance).toBe(true);
        }
      }
      // Every generated saw line must avoid the interior of every finished cut panel.
      for (const cut of sheet.cuts) {
        for (const part of sheet.parts) {
          const crosses = cut.orientation === 'vertical'
            ? cut.x1 > part.x + tolerance && cut.x1 < part.x + part.width - tolerance &&
              Math.max(cut.y1, cut.y2) > part.y + tolerance && Math.min(cut.y1, cut.y2) < part.y + part.height - tolerance
            : cut.y1 > part.y + tolerance && cut.y1 < part.y + part.height - tolerance &&
              Math.max(cut.x1, cut.x2) > part.x + tolerance && Math.min(cut.x1, cut.x2) < part.x + part.width - tolerance;
          expect(crosses).toBe(false);
        }
      }
    }
    expect(Object.fromEntries(counts)).toEqual(Object.fromEntries(job.panels.map(p => [p.id, p.quantity])));
    expect(Object.values(result.edgingTotalsByMaterial).map(e => Math.round(e.rawFeet * 12 * 25.4)).sort((a,b) => a-b))
      .toEqual([39304, 65574, 448896]);
  }, 90000);
});
