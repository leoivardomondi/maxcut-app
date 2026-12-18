import { readFileSync } from 'node:fs';
import { beforeAll, describe, expect, it } from 'vitest';
import { verifyCuts } from './verifyCuts';
import { compactStripUpward, runOptimization } from '../guillotineOptimizer';
import { completeMixedGrid, denseGrids, optimizeBatch } from '../normalPatterns';
import { repackTwo } from '../normalRepack';
import { consolidateRuns } from '../normalRuns';
import { initializeBoardPatternSolver, selectBalancedPatterns, selectStripItems } from '../boardPatternSelection';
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

  describe('Normal mode with board pattern search', () => {
    let result: ReturnType<typeof runOptimization>;
    beforeAll(async () => {
      await initializeBoardPatternSolver();
      expect(job.settings.mode).toBe('normal');
      expect(job.settings.referenceLayouts).toBeUndefined();
      result = runOptimization(job.panels, job.materials, job.edgingMaterials, job.settings);
    }, 90000);

    it('repacks two sheets at the kerf boundary and rejects excess or unfinished work', () => {
      const stock = { ...result.sheets[0], sheetLength: 10, sheetWidth: 5, kerf: 0.2,
        trimLeft: 0.1, trimRight: 0.1, trimTop: 0.1, trimBottom: 0.1 };
      const parts = Array.from({ length: 8 }, (_, i) => ({ ...stock.parts[0],
        instanceId: String(i), width: 4.8, height: 2.3 }));
      const boards = repackTwo(stock, [parts], { nodes: 100 })!;
      expect(boards.flat().map(p => p.instanceId).sort()).toEqual(parts.map(p => p.instanceId));
      for (const board of boards) {
        expect(board.map(p => [p.x, p.y].map(n => n.toFixed(1)).join()).sort())
          .toEqual(['0.1,0.1', '0.1,2.6', '5.1,0.1', '5.1,2.6']);
      }
      expect(repackTwo({ ...stock, kerf: 0.201 }, [parts], { nodes: 100 })).toBeUndefined();
      expect(repackTwo(stock, [parts], { nodes: 1 })).toBeUndefined();
    });

    it('separates long runs of repeated panels across two sheets', () => {
      const stock = { ...result.sheets[0], sheetLength: 10, sheetWidth: 10, kerf: 0,
        trimLeft: 0, trimRight: 0, trimTop: 0, trimBottom: 0 };
      const run = (label: string, width: number, height: number, copies: number) =>
        Array.from({ length: copies }, (_, i) => ({ ...stock.parts[0], instanceId: label + i, width, height }));
      // One sheet fits a full rip and ten vertical pieces. The other
      // fits nine full-height pieces plus a column of short cuts.
      const groups = [run('a', 1, 9, 10), run('b', 1, 10, 9), run('rip', 10, 1, 1),
        ...Array.from({ length: 9 }, (_, i) => run('c' + i, 1, (i + 1) * 2 / 9, 1))];
      const boards = repackTwo(stock, groups, { nodes: 1500000 })!;
      expect(boards.map(s => s.length)).toEqual([11, 18]);
      expect(boards.flat().map(p => p.instanceId).sort()).toEqual(groups.flat().map(p => p.instanceId).sort());
    });

    it('consolidates mixed narrow rips on different stock and falls back on incomplete runs', () => {
      const stock = { ...result.sheets[0], sheetLength: 100, sheetWidth: 100, kerf: 1,
        trimLeft: 0, trimRight: 0, trimTop: 0, trimBottom: 0, cuts: [], offcuts: [] };
      const mixed = (id: string, first: number, second: number) => ({
        ...stock, id, signature: id,
        parts: [first, second, first, second, first, 49.5, 49.5].map((width, i) => ({
          ...stock.parts[0], width, height: i < 5 ? 17 : 10, x: i === 6 ? 50.5 : 0, y: Math.min(i, 5) * 18,
          cutLength: width, cutWidth: i < 5 ? 17 : 10, instanceId: id + i, rotated: false,
        })),
      });
      const plan = [mixed('a', 91, 89), mixed('b', 89, 91)];
      const rebuild = (s: typeof result.sheets[number], parts: typeof s.parts) => ({ ...s, parts });
      const after = consolidateRuns(plan, rebuild);
      expect(after).not.toBe(plan);
      for (const [i, board] of after.entries()) {
        expect(board.parts.filter(p => p.width === [91, 89][i]).map(p => p.y)).toEqual([0, 18, 36, 54, 72]);
        expect(board.parts.filter(p => p.y === 90).map(p => p.x)).toEqual([0, 50.5]);
      }
      expect(consolidateRuns(plan, () => undefined)).toBe(plan);
      const incomplete = [plan[0], { ...plan[1], parts: plan[1].parts.slice(0, -1) }];
      expect(consolidateRuns(incomplete, rebuild)).toBe(incomplete);
    });

    it('balances the whole batch without overproducing any panel size', () => {
      const pattern = (board: string, copies: number, preferred = false) => ({
        board, copies, preferred, counts: new Map([...board].map(id => [id, 1])),
      });
      const demand = new Map([['A', 3], ['B', 2], ['C', 2], ['D', 1]]);
      const start = [pattern('AB', 1, true), pattern('AC', 2), pattern('BD', 1)];
      // ACD would cover demand but produce an extra A.
      expect(selectBalancedPatterns([...start, pattern('ACD', 0)], demand)).toBeUndefined();
      expect(selectBalancedPatterns([...start, pattern('CD', 0)], demand)).toEqual([2, 1, 0, 1]);
      // Two preferred drawings (AB and CD) must never displace a protected BD.
      expect(selectBalancedPatterns([start[0], start[1], pattern('BD', 1, true),
        pattern('CD', 0, true)], demand)).toBeUndefined();
      expect(selectBalancedPatterns([...start, pattern('CD', 0)], new Map([...demand, ['E', 1]]))).toBeUndefined();
    });

    it('releases a single repeated copy and restores the incumbent if cuts cannot be rebuilt', () => {
      const stock = { ...result.sheets[0], sheetLength: 10, sheetWidth: 5, totalSheetAreaSqIn: 50,
        trimLeft: 0, trimRight: 0, trimTop: 0, trimBottom: 0, kerf: 0.1, offcuts: [], cuts: [] };
      const part = (instanceId: string, x: number, y: number, width: number) => ({
        ...stock.parts[0], instanceId, x, y, width, height: 2.4, rotated: false, cutLength: width, cutWidth: 2.4,
      });
      const sheet = (id: string, parts: typeof stock.parts) => ({
        ...stock, id, parts, usedAreaSqIn: parts.reduce((v, p) => v + p.width * p.height, 0),
        signature: parts.map(p => p.width).sort().join(),
      });
      const duplicate = (id: string) => sheet(id, [part(id + 'a', 0, 0, 9.9),
        part(id + 'c', 0, 2.5, 4.8), part(id + 'd', 4.9, 2.5, 4.8)]);
      const plan = [
        sheet('pair', [part('a', 0, 0, 9.9), part('b', 0, 2.5, 9.8)]),
        duplicate('one'), duplicate('two'),
        sheet('other', [part('b2', 0, 0, 9.8), part('e', 0, 2.5, 4.7), part('f', 4.8, 2.5, 4.7)]),
      ];
      expect(optimizeBatch(plan, [], () => undefined)).toBe(plan);
      const after = optimizeBatch(plan, [], (s, parts) => sheet(s.id, parts));
      expect(after.filter(s => s.signature === plan[0].signature)).toHaveLength(2);
      expect(after[1]).toBe(plan[1]);
      const ids = (boards: typeof result.sheets) => boards.flatMap(s => s.parts.map(p => p.instanceId)).sort();
      expect(ids(after)).toEqual(ids(plan));
    });

    it('clears a whole donor row to repeat a mixed grid and relocates the spare panel', () => {
      const sheet = (id: string, signature: string, rectangles: number[][]) => ({
        ...result.sheets[0], id, signature, sheetLength: 10, sheetWidth: 5, totalSheetAreaSqIn: 50,
        trimLeft: 0, trimRight: 0, trimTop: 0, trimBottom: 0, kerf: 0.1, offcuts: [], cuts: [],
        usedAreaSqIn: rectangles.reduce((a, [, , w, h]) => a + w * h, 0),
        parts: rectangles.map(([x, y, width, height], i) => ({ ...result.sheets[0].parts[0],
          instanceId: id + i, x, y, width, height, rotated: false, cutLength: width, cutWidth: height })),
      });
      const pair = [[0, 0, 4.6, 2.2], [4.7, 0, 4.6, 2.2]];
      const donor = [[0, 0, 4.6, 2.4], [4.7, 0, 4.6, 2.4], [0, 2.5, 9.4, 2.4]];
      const plan = [
        sheet('grid', 'grid', [...pair, [0, 2.3, 4.6, 2.4], [4.7, 2.3, 4.6, 2.2]]),
        sheet('base', 'base', [...pair, [0, 2.3, 9.2, 2.1]]),
        sheet('one', 'donor', donor), sheet('two', 'donor', donor),
        sheet('other', 'other', [[0, 0, 4.6, 2.2], [4.7, 0, 5, 2.4], [0, 2.5, 9.5, 2.4]]),
      ];
      expect(completeMixedGrid(plan, [], () => undefined, 'repeat')).toBe(plan);
      const after = completeMixedGrid(plan, [], (s, parts) => ({ ...s, parts }), 'repeat');
      expect(after[1].parts).toHaveLength(4);
      expect(after[2]).toBe(plan[2]);
      expect(after[3].parts.some(p => p.instanceId === 'base2')).toBe(true);
      expect(after[4].parts.some(p => p.instanceId.startsWith('two'))).toBe(true);
      const ids = (boards: typeof result.sheets) => boards.flatMap(s => s.parts.map(p => p.instanceId)).sort();
      expect(ids(after)).toEqual(ids(plan));
    });

    // MaxCut 2.9.6.8 Normal / Maximize trials. Coordinates inferred from the
    // displayed arrangement, 4 mm trims and 3.5 mm kerf. Cut totals read in MaxCut.
    const grid = (x: number) => [x, x + 917.5].flatMap(a => [4, 587.5].map(b => [a, b, 914, 580]));
    const single = [[4, 4, 196, 904], [203.5, 4, 196, 904], [403, 4, 196, 904],
      [4, 911.5, 580, 150], [4, 1065, 580, 150], ...grid(602.5)];
    const overflow = (n: number) => [[...grid(4), [1839, 4, n, 904], [1842.5 + n, 4, n, 904],
      ...(n === 196 ? [[2238, 4, n, 904]] : []), [1839, 911.5, 580, 150], [1839, 1065, 580, 150]],
      [[4, 4, n, 904]]];
    it.each([
      { trial: 'base', layouts: [single], cuts: [18372], waste: 5.06 },
      { trial: 'reverse', layouts: [single], cuts: [18372], waste: 5.06 },
      { trial: 'seed', layouts: [single], cuts: [18372], waste: 5.06 },
      { trial: 'plus1', layouts: overflow(197), cuts: [17208.5, 8713], waste: 52.49 },
      { trial: 'plus2', layouts: overflow(198), cuts: [17208.5, 8714], waste: 52.44 },
      { trial: 'quantity', layouts: overflow(196), cuts: [18112.5, 8712], waste: 49.56 },
      { trial: 'two', layouts: [single, [[4, 4, 558, 448], [4, 455.5, 558, 448],
        [4, 907, 500, 150], [4, 1060.5, 500, 150], ...grid(565.5)]], cuts: [18372, 16966.5], waste: 6 },
    ])('reproduces the observed grid and strip trial $trial', ({ trial, layouts, cuts, waste }) => {
      const mm = (v: number) => Math.round(v * 25400) / 1000;
      const stock = job.materials.find(m => m.name.startsWith('Summer Oak'))!;
      const rows = [[196, 904, trial === 'quantity' ? 4 : 3], [914, 580, 4], [580, 150, 2]];
      if (trial === 'two') {
        rows.unshift([500, 150, 2], [914, 580, 4]);
        rows.splice(3, 0, [558, 448, 2]);
      }
      const panels = rows.map(([l, w, quantity], i) => {
        const template = job.panels.find(p => p.materialId === stock.id && mm(p.length) === l && mm(p.width) === w)!;
        const extra = trial === 'plus1' ? 1 : trial === 'plus2' ? 2 : 0;
        return { ...template, id: String(i), length: (l === 196 ? l + extra : l) / 25.4, quantity };
      });
      if (trial === 'reverse') panels.reverse();
      const settings = {
        ...job.settings, optimizationSeed: trial === 'seed' ? 2072093338 : 2072093337,
      };
      const actual = runOptimization(panels, [stock], job.edgingMaterials, settings);
      expect(actual.usesReferenceLayouts).toBe(false);
      expect(actual.unplacedParts).toEqual([]);
      expect(actual.totalPhysicalSheets).toBe(layouts.length);
      expect(100 - actual.overallYieldPercent).toBeCloseTo(waste, 2);
      expect(actual.sheets.map(s => mm(s.cuts.reduce((sum, c) =>
        sum + Math.hypot(c.x2 - c.x1, c.y2 - c.y1), 0)))).toEqual(cuts);
      expect(actual.sheets.map(s => s.parts.map(p => [p.x, p.y, p.width, p.height].map(mm)).sort()))
        .toEqual(layouts.map(parts => [...parts].sort()));
      const alternate = runOptimization(panels, [stock], job.edgingMaterials, { ...settings, preferNormalStripCuts: true });
      expect(alternate.sheets).toEqual(actual.sheets);
    });

    it('generates full grid and nested strip placements before comparing with the reference', () => {
      const sheets = result.sheets.filter(s => s.materialName.startsWith('Summer Oak'));
      const parts = sheets.flatMap(s => [s.parts, ...(s.repeatedParts ?? [])].flat());
      const candidates = denseGrids(sheets[0], parts,
        ps => ps.map(p => [p.width, p.height, p.rotated].join()).sort().join('|'));
      const key = (positions: number[][]) => positions.map(p => p.join()).sort().join('|');
      const seen = new Set(candidates.map(grid => {
        expect(new Set(grid.map(p => p.instanceId)).size).toBe(grid.length);
        return key(grid.map(p => [...[p.x, p.y, p.width, p.height].map(v =>
          Math.round(v * 25400) / 1000), Number(p.rotated)]));
      }));
      const reference = JSON.parse(readFileSync(new URL('./fixtures/smart-class-normal.json', import.meta.url), 'utf8'));
      for (const page of [16, 19, 20, 23]) expect(seen.has(key(reference[page - 1].panels))).toBe(true);
    });

    it('matches the numbered report page by page, including symbols, copies and input IDs', () => {
      // Original numbered PDF, separate from optimizer inputs. Each tuple is
      // x, y, length, width (mm), rotation flag. Rows identify input items per copy.
      const original = JSON.parse(readFileSync(new URL('./fixtures/smart-class-normal.json', import.meta.url), 'utf8')) as
        { material: string; copies: number; panels: number[][]; rows: number[][] }[];
      expect(original).toHaveLength(42);
      expect(original.reduce((sum, s) => sum + s.copies, 0)).toBe(64);
      const rows = new Map(job.panels.map((panel, i) => [panel.id, i]));
      // Full page order is significant. The original has multiple cases
      // where a less full sheet precedes a fuller one.
      expect(result.sheets).toHaveLength(original.length);
      for (const [i, expected] of original.entries()) {
        const sheet = result.sheets[i];
        expect(sheet.materialName).toBe(expected.material);
        expect(sheet.repeatCount).toBe(expected.copies);
        const sizes = new Set<string>();
        const positions = expected.panels.map(([x, y, w, h, rotation]) => {
          const key = rotation ? [h, w].join() : [w, h].join();
          sizes.add(key);
          return [x, y, w, h, rotation, [...sizes].indexOf(key) + 1];
        });
        const wanted = expected.rows.map(ids => positions.map((p, j) => [...p, ids[j]]).sort());
        const actual = [sheet.parts, ...(sheet.repeatedParts ?? [])].map(parts => parts.map(p => [
          ...[p.x, p.y, p.width, p.height].map(v => Math.round(v * 25400) / 1000),
          Number(p.rotated), p.panelUniqueNumber, rows.get(p.panelId),
        ]).sort());
        expect(actual, 'Original page ' + (i + 1)).toEqual(wanted);
      }
    });

    it('matches all printed group lengths with strip cuts and protects larger offcuts by default', () => {
      const strips = runOptimization(job.panels, job.materials, job.edgingMaterials,
        { ...job.settings, preferNormalStripCuts: true });
      expect(strips.usesReferenceLayouts).toBe(false);
      expect(strips.unplacedParts).toEqual([]);
      const printed = JSON.parse(readFileSync(new URL('./fixtures/smart-class-travel-mm.json', import.meta.url), 'utf8')) as
        { copies: number; travelMm: number }[];
      expect(printed.reduce((total, row) => total + row.travelMm, 0)).toBe(1030078);
      expect(result.sheets.map(s => s.repeatCount)).toEqual(printed.map(row => row.copies));
      expect(strips.sheets).toHaveLength(printed.length);
      const travel = (sheet: typeof result.sheets[number]) => {
        const length = sheet.cuts.reduce((sum, c) => sum + Math.hypot(c.x2 - c.x1, c.y2 - c.y1), 0);
        return length * 25.4 * sheet.repeatCount;
      };
      const largest = (s: typeof result.sheets[number]) =>
        Math.max(0, ...s.offcuts.filter(o => o.isReusable).map(o => o.width * o.height));
      const protectedPages: number[] = [];
      for (const [i, strip] of strips.sheets.entries()) {
        const saved = result.sheets[i];
        expect(strip.parts).toEqual(saved.parts);
        expect(strip.repeatedParts).toEqual(saved.repeatedParts);
        expect(strip.repeatCount).toBe(saved.repeatCount);
        expect(travel(strip), 'Strip cuts on page ' + (i + 1)).toBeCloseTo(printed[i].travelMm, 5);
        if (Math.abs(travel(saved) - printed[i].travelMm) > tolerance) {
          expect(largest(saved)).toBeGreaterThan(largest(strip) + tolerance);
          protectedPages.push(i + 1);
        }
        verifyCuts(saved);
        verifyCuts(strip);
      }
      expect(protectedPages).toEqual([24, 38]);
    }, 90000);

    it('compacts a broken narrow strip and retains the opening at its end', () => {
      // A previous intermediate layout had this gap. Keep checking the
      // compactor independently now that the final batch reuses its panels.
      const stock = result.sheets.find(sheet => sheet.materialName.startsWith('Summer Oak'))!;
      const parts = [[921.5, 500], [1495, 352], [1930, 352]].map(([x, w], i) => ({
        ...stock.parts[0], instanceId: 'lane' + i, x: x / 25.4, y: 1063 / 25.4,
        width: w / 25.4, height: 150 / 25.4, cutLength: w / 25.4, cutWidth: 150 / 25.4,
      }));
      const compact = compactStripUpward({ ...stock, parts, offcuts: [] }, job.settings);
      for (let i = 1; i < compact.parts.length; i++) {
        const prior = compact.parts[i - 1];
        expect(compact.parts[i].y).toBeCloseTo(prior.y, 5);
        expect(compact.parts[i].x).toBeCloseTo(prior.x + prior.width + compact.kerf, 5);
      }
      expect(compact.offcuts.some(o => o.width * 25.4 >= 275.5 - tolerance &&
        o.height * 25.4 >= 150 - tolerance && o.x > compact.parts.at(-1)!.x)).toBe(true);
    });

    it('finds 64 boards from inputs alone and preserves cutting and edging constraints', () => {
      expect(result.unplacedParts).toEqual([]);
      expect(result.totalPhysicalSheets).toBe(64);
      expect(result.sheets).toHaveLength(42);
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
      // Keep the offcut quality check for fresh plans. The original final
      // layout has three pieces and a 2200 x 475 mm reusable offcut.
      expect(lastSummerOak.parts.length).toBeLessThanOrEqual(5);
      expect(lastSummerOak.parts.some(part => {
        const dimensions = [part.cutLength, part.cutWidth].map(value => Math.round(value * 25.4)).join('x');
        return dimensions === '764x50' || dimensions === '500x130';
      })).toBe(false);
      expect(lastSummerOak.offcuts.some(offcut => offcut.isReusable &&
        ((offcut.width * 25.4 >= 1430 - tolerance && offcut.height * 25.4 >= 493.5 - tolerance) ||
          (offcut.width * 25.4 >= 2200 - tolerance && offcut.height * 25.4 >= 475 - tolerance)))).toBe(true);
      const physicalSheets = result.sheets.flatMap(sheet =>
        [sheet.parts, ...(sheet.repeatedParts ?? [])].map(parts => ({ sheet, parts })));
      for (const [index, { sheet }] of physicalSheets.entries()) {
        const later = physicalSheets.slice(index + 1).filter(other => other.sheet.materialId === sheet.materialId);
        expect(sheet.offcuts.some(offcut => later.some(({ parts }) =>
          parts.some(part => part.width <= offcut.width + tolerance && part.height <= offcut.height + tolerance)))).toBe(false);
      }
      expect(job.materials.filter(m => m.hasGrain).map(m => m.name)).toEqual([
        'Summer Oak MDF 18mm', 'Moonlight 18mm', 'Backer Summer Oak 3mm',
      ]);

      const counts = new Map<string, number>();
      const instances = new Set<string>();
      const edges = Object.fromEntries(job.edgingMaterials.map(edge => [edge.id, edge]));
      for (const sheet of result.sheets) {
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
          expect(instances.has(part.instanceId)).toBe(false);
          instances.add(part.instanceId);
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
    });
  });
});
