import { describe, expect, it } from 'vitest';
import { computeTotalGrooveLengthMeters } from '../costingEngine';
import { PanelItem } from '../types';
import {
  classifyOdooProduct,
  decomposeBoardName,
  formatMaxCutBoardForOdoo,
  formatMaxCutEdgingForOdoo,
  formatOdooAutoSaveJobName,
  formatOrdinalDayMonth,
  matchBoardToOdooCuttingService,
  matchBoardToOdooPhysicalBoard,
  matchEdgingToOdooService,
  odooEdgingRollToMaxCutName,
  OdooProductLite,
} from '../odooProductClassifier';

describe('odooProductClassifier', () => {
  const sampleOdooProducts: OdooProductLite[] = [
    { id: 1, name: 'White MDF 18mm', categ_id: [10, 'Goods / Boards'] },
    { id: 2, name: 'White MDF 9mm', categ_id: [10, 'Goods / Boards'] },
    { id: 3, name: 'Cutting White MDF 18mm', categ_id: [20, 'Services / Cutting'] },
    { id: 4, name: 'Cutting White MDF 9mm', categ_id: [20, 'Services / Cutting'] },
    { id: 5, name: 'Cutting Dark Grey Particle 18mm', categ_id: [20, 'Services / Cutting'] },
    { id: 6, name: 'Cutting Cappuccino Waterproof 18mm', categ_id: [20, 'Services / Cutting'] },
    { id: 7, name: 'Cutting Cappuccino Gloss MDF 18mm', categ_id: [20, 'Services / Cutting'] },
    { id: 8, name: 'Edge Banding  Service Dark Grey', categ_id: [21, 'Services / Edging services'] },
    { id: 9, name: 'Edge Banding Service Light Grey ', categ_id: [21, 'Services / Edging services'] },
    { id: 10, name: 'Edge Band Service Royal Teak 36mm', categ_id: [21, 'Services / Edging services'] },
    { id: 11, name: 'Edge Banding Service Royal Teak', categ_id: [21, 'Services / Edging services'] },
    { id: 12, name: 'Edge Band Rolls 1mm (Dark grey)', categ_id: [11, 'Edge Band Rolls'] },
    { id: 13, name: 'Grooving 6mm', categ_id: [22, 'Services / Special'] },
    { id: 14, name: 'Optimised Panels', categ_id: [22, 'Services / Special'] },
  ];

  it('classifies Odoo product roles accurately and never classifies services as physical boards', () => {
    expect(classifyOdooProduct('White MDF 18mm', 'Goods / Boards')).toBe('physical_board');
    expect(classifyOdooProduct('Cutting White MDF 18mm')).toBe('cutting_service');
    expect(classifyOdooProduct('Edge Band Rolls 1mm (Dark grey)')).toBe('edging_roll');
    expect(classifyOdooProduct('Edge Banding  Service Dark Grey')).toBe('edging_service');
    expect(classifyOdooProduct('Grooving 6mm')).toBe('grooving_service');
    expect(classifyOdooProduct('Optimised Panels')).toBe('optimised_panels');
    expect(classifyOdooProduct('Hinge Drilling 35mm')).toBe('other');
  });

  it('enforces strict guardrails: never cross-matches thickness, substrate, or finish', () => {
    // Exact thickness match
    expect(matchBoardToOdooCuttingService('White MDF 18mm', sampleOdooProducts)?.id).toBe(3);
    expect(matchBoardToOdooCuttingService('White MDF 9mm', sampleOdooProducts)?.id).toBe(4);
    // Different thickness -> null
    expect(matchBoardToOdooCuttingService('White MDF 12mm', sampleOdooProducts)).toBeNull();
    // Different substrate (MDF vs Particle) -> null
    expect(matchBoardToOdooCuttingService('Dark Grey MDF 18mm', sampleOdooProducts)).toBeNull();
    expect(matchBoardToOdooCuttingService('Dark Grey Particle 18mm', sampleOdooProducts)?.id).toBe(5);
    // Different finish (Gloss vs standard) -> null
    expect(matchBoardToOdooCuttingService('Cappuccino MDF 18mm', sampleOdooProducts)).toBeNull();
    expect(matchBoardToOdooCuttingService('Cappuccino Gloss MDF 18mm', sampleOdooProducts)?.id).toBe(7);
  });

  it('handles double spaces, trailing spaces, casing drift, and width tokens for edging', () => {
    expect(matchEdgingToOdooService('Dark grey 1mm', sampleOdooProducts)?.id).toBe(8);
    expect(matchEdgingToOdooService('Light grey 1mm', sampleOdooProducts)?.id).toBe(9);
    // Preserves 36mm width token so it does not collapse into standard Royal Teak
    expect(matchEdgingToOdooService('Royal Teak 36mm 1mm', sampleOdooProducts)?.id).toBe(10);
    expect(matchEdgingToOdooService('Royal Teak 1mm', sampleOdooProducts)?.id).toBe(11);
  });

  it('converts between Odoo Edge Band Rolls and MaxCut Edging naming formats', () => {
    expect(odooEdgingRollToMaxCutName('Edge Band Rolls 1mm (Dark grey)')).toEqual({
      name: 'Dark Grey 1mm',
      thicknessMm: 1,
      widthMm: null,
    });
    expect(formatMaxCutEdgingForOdoo('Dark grey 1mm')).toMatchObject({
      rollName: 'Edge Band Rolls 1mm (Dark Grey)',
      serviceName: 'Edge Banding Service Dark Grey',
    });
    expect(formatMaxCutBoardForOdoo('White MDF 18mm')).toEqual({
      physicalBoardName: 'White MDF 18mm',
      cuttingServiceName: 'Cutting White MDF 18mm',
    });
  });

  it('decomposes color-only board names cleanly', () => {
    const d = decomposeBoardName('Congo 18mm');
    expect(d.thicknessMm).toBe(18);
    expect(d.substrate).toBe('unknown');
    expect(d.finish).toBe('standard');
    expect(d.colorFamily).toBe('congo');
  });

  it('formats ordinal dates and auto-save job names accurately', () => {
    expect(formatOrdinalDayMonth(new Date(2026, 7, 5))).toBe('5th August');
    expect(formatOrdinalDayMonth(new Date(2026, 0, 1))).toBe('1st January');
    expect(formatOrdinalDayMonth(new Date(2026, 4, 22))).toBe('22nd May');
    expect(
      formatOdooAutoSaveJobName('URBAN VIBE INTERIOR DESIGN LTD', new Date(2026, 7, 5), 'S00142')
    ).toBe('URBAN VIBE INTERIOR DESIGN LTD - 5th August - S00142');
  });

  it('computes total groove length in metres across enabled panels and group multipliers', () => {
    const panels: PanelItem[] = [
      {
        id: 'p1',
        name: 'Side',
        groupTag: '',
        materialId: 'm1',
        length: 1000 / 25.4, // 1.0 m
        width: 500 / 25.4, // 0.5 m
        quantity: 2,
        grain: 'length',
        edging: {},
        enabled: true,
        groovesList: [
          { id: 'g1', edge: 'length1', edgeOffset: 0.5, width: 0.2, depth: 0.25, startOffset: 0, endOffset: 0, autoLength: true }, // 1.0m * 2 = 2.0m
          { id: 'g2', edge: 'width1', edgeOffset: 0.5, width: 0.2, depth: 0.25, startOffset: 0, endOffset: 0, autoLength: true }, // 0.5m * 2 = 1.0m
        ],
      },
      {
        id: 'p2',
        name: 'Excluded Panel',
        groupTag: '',
        materialId: 'm1',
        length: 2000 / 25.4,
        width: 600 / 25.4,
        quantity: 5,
        grain: 'length',
        edging: {},
        enabled: false,
        groovesList: [
          { id: 'g3', edge: 'length1', edgeOffset: 0.5, width: 0.2, depth: 0.25, startOffset: 0, endOffset: 0, autoLength: true },
        ],
      },
    ];
    const res = computeTotalGrooveLengthMeters(panels, []);
    expect(res.totalGrooveMeters).toBeCloseTo(3.0, 3);
    expect(res.totalGrooveCount).toBe(4);
    expect(res.totalEnabledPanelCount).toBe(2);
  });

  it('matches physical Odoo boards strictly by color/name, substrate, thickness, and backer parity', () => {
    const odooBoards: OdooProductLite[] = [
      { id: 101, name: 'White Particle 18mm', categ_id: [1, 'Goods / Boards'], type: 'consu' },
      { id: 102, name: 'White MDF 18mm', categ_id: [1, 'Goods / Boards'], type: 'consu' },
      { id: 103, name: 'Backer Esperanza MDF 3mm', categ_id: [1, 'Goods / Boards'], type: 'consu' },
    ];

    expect(matchBoardToOdooPhysicalBoard('white  particle 18mm', 18, odooBoards)?.id).toBe(101);
    expect(matchBoardToOdooPhysicalBoard('White Particle 9mm', 9, odooBoards)).toBeNull();
    expect(matchBoardToOdooPhysicalBoard('White Waterproof 18mm', 18, odooBoards)).toBeNull();
    expect(matchBoardToOdooPhysicalBoard('Backer Esperanza mdf 3mm', 3, odooBoards)?.id).toBe(103);
    expect(matchBoardToOdooPhysicalBoard('Esperanza MDF 3mm', 3, odooBoards)).toBeNull();
  });

  it('computes GROOVE L / Groove W name-tag grooving (even when grooving is disabled) and total holes without double-counting', () => {
    const panels: PanelItem[] = [
      {
        id: 'gl',
        name: 'Cabinet Side GROOVE L',
        groupTag: '',
        materialId: 'm1',
        length: 2000 / 25.4, // 2.0m
        width: 500 / 25.4,
        quantity: 2, // 4.0m
        grain: 'length',
        edging: {},
        enabled: true,
        holes: { enabled: true, edge: 'length1', offsetFromEdge: 0.866, distanceFromEnds: 3.937, diameter: 1.378, depth: 0.472 }, // 2 * 2 = 4 holes
      },
      {
        id: 'gw',
        name: 'Base Groove W',
        groupTag: '',
        materialId: 'm1',
        length: 1200 / 25.4,
        width: 600 / 25.4, // 0.6m
        quantity: 3, // 1.8m
        grain: 'length',
        edging: {},
        enabled: true,
        holesList: [
          { id: 'h1', edge: 'length1', xPos: 1, yPos: 0.5, diameter: 0.2, depth: 0.5 },
          { id: 'h2', edge: 'length1', xPos: 2, yPos: 0.5, diameter: 0.2, depth: 0.5 },
        ], // 2 * 3 = 6 holes
      },
      {
        id: 'explicit',
        name: 'Top GROOVE L',
        groupTag: '',
        materialId: 'm1',
        length: 1000 / 25.4, // 1.0m
        width: 500 / 25.4,
        quantity: 1,
        grain: 'length',
        edging: {},
        enabled: true,
        grooving: { enabled: true, direction: 'length', offsetFromEdge: 0.5, width: 0.2, depth: 0.25 }, // 1.0m (no double count)
      },
    ];

    const withAddon = computeTotalGrooveLengthMeters(panels, [], { includeNameTagGrooves: true });
    expect(withAddon.totalGrooveMeters).toBeCloseTo(6.8, 3); // 4.0 + 1.8 + 1.0
    expect(withAddon.totalHoleCount).toBe(10); // 4 + 6

    const standardOnly = computeTotalGrooveLengthMeters(panels, [], { includeNameTagGrooves: false });
    expect(standardOnly.totalGrooveMeters).toBeCloseTo(1.0, 3); // only explicit grooving
    expect(standardOnly.totalHoleCount).toBe(10);
  });
});
