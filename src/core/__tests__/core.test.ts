import { describe, expect, it } from 'vitest';
import {
  formatArea,
  formatDimension,
  formatLinearLength,
  parseDimension,
} from '../units';
import { calculateEdgingTotals, computePanelDimensions } from '../panelMath';
import { runOptimization } from '../guillotineOptimizer';
import { normalizeSheetTurns } from '../optimizationMethod';
import { computeJobCosting } from '../costingEngine';
import { generateSheetDxf } from '../dxfExporter';
import { exportProjectToMc3Xml, parseMc3File } from '../maxcutProjectFile';
import { resolveImportMaterials, sheetThicknessFromName } from '../importMaterialMatching';
import { placePanelText } from '../panelTextLayout';
import { DEFAULT_ODOO_ADDON_SETTINGS } from '../odooProfile';
import { generateCode39Svg, generateQrMatrixSvg } from '../barcodes';
import {
  EdgingMaterial,
  GroupItem,
  HardwareItem,
  JobDetails,
  LabourItem,
  OptimizationSettings,
  PanelItem,
  SheetMaterial,
} from '../types';

const mmToIn = (mm: number) => mm / 25.4;

describe('Sheet diagram text', () => {
  const options = {
    x: 0, y: 0, width: 80, height: 180, label: '10', horizontal: '384 mm', vertical: '2400 mm',
    labelSize: 11, dimensionSize: 9, inset: 4, rotateLabel: true,
  };

  it('keeps both measurements when there is room and orients the number to the panel', () => {
    const labels = placePanelText(options);
    expect(labels.map(({ text, rotated }) => [text, rotated]))
      .toEqual([['10', true], ['384 mm', false], ['2400 mm', true]]);
    expect(placePanelText({ ...options, width: 180, height: 80 })[0].rotated).toBe(false);
  });

  it('gives the panel number priority when a dimension would overlap it', () => {
    const narrow = placePanelText({ ...options, width: 23, height: 70 });
    const shallow = placePanelText({
      ...options, width: 70, height: 23, horizontal: options.vertical, vertical: options.horizontal,
    });
    expect(narrow.map(({ text }) => text)).toEqual(['10']);
    expect(shallow.map(({ text }) => text)).toEqual(['10']);
  });

  it('omits measurements that extend outside a small panel', () => {
    const labels = placePanelText({ ...options, width: 22, height: 22, label: '1' });
    expect(labels.map(({ text }) => text)).toEqual(['1']);
  });
});

const birchSheet: SheetMaterial = {
  id: 'mat-birch',
  name: '3/4" Birch Plywood (48" x 96")',
  length: 96,
  width: 48,
  thickness: 0.75,
  hasGrain: true,
  kerf: 0.125, // 1/8" blade kerf
  trimTop: 0.25,
  trimBottom: 0.25,
  trimLeft: 0.25,
  trimRight: 0.25,
  costPerSheet: 68,
  pricePerSheet: 100,
  color: '#d97706',
};

const baseSettings: OptimizationSettings = {
  mode: 'normal',
  subtractEdgingFromCutSize: true,
  costingMethod: 'full_sheets',
  costPerCut: 0.5,
  edgingChargePerFoot: 0.25,
  markupPercent: 25,
  taxPercent: 8,
  currencySymbol: '$',
  minReusableOffcutDimension: 6,
  projectTitle: 'Test Job',
  customerName: 'Test Workshop',
};

describe.each(['legacy', 'new_beta', 'packing_solver'] as const)('%s multistage layouts', engine => {
  const panel: PanelItem = {
    id: 'grid', name: 'Grid', materialId: birchSheet.id, groupTag: '',
    length: 30, width: 20, quantity: 6, grain: 'length', edging: {}, enabled: true,
  };
  it.each(['length_first', 'width_first'] as const)('%s finishes the strip with parallel cuts after one turn', mode => {
    const settings = { ...baseSettings, engine, mode, multiStageLevels: 1 };
    const result = runOptimization([panel], [birchSheet], [], settings);
    expect(result.totalPhysicalSheets).toBe(1);
    const sheet = result.sheets[0];
    const row = [[0.25, 0.25], [30.375, 0.25], [60.5, 0.25]];
    const grid = [...row, ...row.map(([x]) => [x, 20.375])];
    const order = mode === 'length_first' ? [0, 1, 2, 3, 4, 5] : [0, 3, 1, 4, 2, 5];
    expect(sheet.parts.map(p => [p.x, p.y])).toEqual(order.map(i => grid[i]));
    const cuts = sheet.cuts.filter(c => c.stage > 0);
    expect(cuts[0].orientation).toBe(mode === 'length_first' ? 'horizontal' : 'vertical');
    expect(Math.max(...cuts.map(c => c.stage))).toBe(2);
  });

  it.each(['length_first', 'width_first'] as const)('%s needs a second turn for a narrower piece', mode => {
    const wide = { ...panel, length: 55, width: 30, quantity: 1 };
    const small = { ...wide, id: 'small', length: 35, width: 15 };
    const panels = mode === 'length_first' ? [wide, { ...small, width: 20 }]
      : [wide, { ...small, length: 45 }];
    const run = (multiStageLevels: number) => runOptimization(panels, [birchSheet], [],
      { ...baseSettings, engine, mode, multiStageLevels });
    expect(run(1).totalPhysicalSheets).toBe(2);
    const two = run(2);
    expect(two.totalPhysicalSheets).toBe(1);
    expect(two.totalPartsPlaced).toBe(2);
    expect(Math.max(...two.sheets[0].cuts.map(c => c.stage))).toBe(3);
  });
});

it.each([
  { name: '12-panel sheet', sizes: [[558, 448, 8], [350, 300, 2], [852, 150, 2]], offcut: [869.5, 309] },
  { name: '24-panel mixed-direction sheet', sizes: [[914, 100, 11], [350, 300, 9], [196, 904, 4]], offcut: [454, 304.5] },
  { name: 'left-packed strip sheet', sizes: [[914, 558, 2], [556, 500, 1], [495, 427, 1], [414, 278, 1],
    [352, 150, 1], [500, 130, 1], [1164, 100, 2], [760, 50, 1]], offcut: [657, 427], stripsOnLeft: 2 },
  { name: 'equal-offcut strip ordering', sizes: [[2100, 558, 1], [2200, 100, 1]],
    offcut: [2432, 547], stripsOnLeft: 1 },
  { name: 'grouped-symbol sketch', sizes: [[852, 150, 3], [764, 328, 5], [558, 448, 1], [713, 608, 1], [352, 150, 2]],
    offcut: [180.5, 880.5], groupRepeated: true },
])('consolidates the reusable offcut for the $name', ({ sizes, offcut, stripsOnLeft, groupRepeated }) => {
  const sheet = {
    ...birchSheet,
    length: mmToIn(2440), width: mmToIn(1220), kerf: mmToIn(3.5),
    trimTop: mmToIn(4), trimBottom: mmToIn(4), trimLeft: mmToIn(4), trimRight: mmToIn(4),
  };
  const panels: PanelItem[] = sizes.map(([length, width, quantity]) => ({
    id: `${length}x${width}`, name: `${length}x${width}`, materialId: sheet.id, groupTag: '',
    length: mmToIn(length), width: mmToIn(width), quantity,
    enabled: true, grain: 'length', edging: {},
  }));
  const result = runOptimization(panels, [sheet], [], baseSettings);
  expect(result.totalPhysicalSheets).toBe(1);
  expect(result.unplacedParts).toEqual([]);
  expect(result.sheets[0].parts).toHaveLength(panels.reduce((sum, panel) => sum + panel.quantity, 0));
  expect(result.sheets[0].parts.every(part => !part.rotated)).toBe(true);
  expect(result.sheets[0].offcuts.some(piece => piece.isReusable &&
    piece.width >= mmToIn(offcut[0]) - 1e-5 && piece.height >= mmToIn(offcut[1]) - 1e-5),
  JSON.stringify(result.sheets[0].offcuts.map(piece => [piece.width * 25.4, piece.height * 25.4]))).toBe(true);
  if (stripsOnLeft) {
    const strips = result.sheets[0].parts.filter(part => Math.abs(part.height - mmToIn(100)) < 1e-5);
    const otherParts = result.sheets[0].parts.filter(part => !strips.includes(part));
    expect(strips).toHaveLength(stripsOnLeft);
    expect(Math.max(...strips.map(part => part.y + part.height))).toBeLessThan(Math.min(...otherParts.map(part => part.y)));
  }
  if (groupRepeated) {
    const family = result.sheets[0].parts.filter(part => part.panelId === '764x328');
    const columns = [...new Set(family.map(part => part.y))].sort((a, b) => a - b);
    expect(columns).toHaveLength(2);
    expect(columns[1] - columns[0]).toBeCloseTo(mmToIn(331.5), 5);
    expect(columns.map(column => family.filter(part => part.y === column).length).sort()).toEqual([2, 3]);
  }
});

const baseJobDetails: JobDetails = {
  jobName: 'Kitchen Remodel',
  jobCode: 'JOB-101',
  jobReference: 'PO-99',
  quoteNumber: 'Q-101',
  invoiceNumber: 'INV-101',
  dateRequired: '2026-12-20',
  customerName: 'Acme Builders',
  contactPerson: 'Jane Doe',
  taxRegistrationNo: 'VAT-12345',
  cell: '555-0101',
  phone: '555-0100',
  faxNo: '',
  email: 'jane@acme.example',
  address: '123 Mill Rd',
  deliveryAddress1: '123 Mill Rd',
  deliveryAddress2: '',
  province: '',
  country: '',
  areaName: '',
  gpsCoords: '',
  areaCode: '',
  deliveryCharge: 0,
  notes: 'Priority build',
  status: 'Draft',
};

describe('Units Engine (Fractional Inches, Decimal Inches, Metric incl. Meters)', () => {
  it('parses and formats fractional inches accurately', () => {
    expect(parseDimension('24 3/8', 'in_frac')).toBeCloseTo(24.375, 5);
    expect(parseDimension('24-3/8"', 'in_frac')).toBeCloseTo(24.375, 5);
    expect(parseDimension('3/4', 'in_frac')).toBeCloseTo(0.75, 5);
    expect(parseDimension("4' 6 1/2\"", 'in_frac')).toBeCloseTo(54.5, 5);

    expect(formatDimension(24.375, 'in_frac')).toBe('24 3/8');
    expect(formatDimension(0.75, 'in_frac', true)).toBe('3/4"');
    expect(formatDimension(48, 'in_frac', true)).toBe('48"');
  });

  it('converts between metric (mm/cm/m) and canonical inches, handles comma thousands, and never formats -0', () => {
    expect(parseDimension('609.6mm', 'in_frac')).toBeCloseTo(24, 4);
    expect(parseDimension('1,200 mm', 'mm')).toBeCloseTo(1200 / 25.4, 4);
    expect(parseDimension('2.44m', 'mm')).toBeCloseTo(2440 / 25.4, 4);
    expect(formatDimension(24, 'mm')).toBe('609.6');
    expect(formatDimension(10, 'cm')).toBe('25.4');
    expect(formatDimension(mmToIn(2440), 'm', true)).toBe('2.44 m');
    expect(formatDimension(-0.00001, 'mm')).toBe('0');
    expect(formatDimension(-0.00001, 'in_frac')).toBe('0');
    expect(formatDimension(12.125, 'in_dec', true)).toBe('12.125"');
    expect(formatArea(144, 'in_frac')).toBe('1.00 sq ft');
    expect(formatArea(mmToIn(1000) * mmToIn(1000), 'mm')).toBe('1.00 m²');
    expect(formatLinearLength(10, 'in_frac')).toBe('10.00 ft');
    expect(formatLinearLength(1 / 0.3048, 'mm')).toBe('1.00 m');
  });
});

describe('Edging Deduction, Expansion & Panel Math', () => {
  const edgingMap: Record<string, EdgingMaterial> = {
    'edge-2mm': {
      id: 'edge-2mm',
      name: '2mm PVC (approx 1/16")',
      thickness: 0.0625, // 1/16"
      costPerFoot: 0.45,
      wastagePercent: 10,
      color: '#f59e0b',
    },
  };

  it('subtracts edging thickness from cut size when subtractEdgingFromCutSize is enabled', () => {
    const dims = computePanelDimensions(
      {
        length: 30,
        width: 24,
        edging: {
          length1: 'edge-2mm',
          length2: 'edge-2mm',
          width1: 'edge-2mm',
        },
      },
      edgingMap,
      true
    );

    expect(dims.finishedLength).toBe(30);
    expect(dims.cutLength).toBeCloseTo(29.9375, 5);
    expect(dims.finishedWidth).toBe(24);
    expect(dims.cutWidth).toBeCloseTo(23.875, 5);
  });

  it('adds edging thickness to finished size when subtractEdgingFromCutSize is disabled and prevents expansion leak', () => {
    const dims = computePanelDimensions(
      {
        length: 30,
        width: 24,
        longExpansion: 0.5,
        shortExpansion: 0.25,
        edging: {
          length1: 'edge-2mm',
          width1: 'edge-2mm',
        },
      },
      edgingMap,
      false
    );

    expect(dims.cutLength).toBeCloseTo(30.5, 5);
    expect(dims.finishedLength).toBeCloseTo(30.0625, 5);
    expect(dims.cutWidth).toBeCloseTo(24.25, 5);
    expect(dims.finishedWidth).toBeCloseTo(24.0625, 5);
  });

  it('honors per-panel includeEdgingThicknessOverride and computes edging totals accurately', () => {
    const overridePanel: PanelItem = {
      id: 'p-ov',
      name: 'Override Panel',
      groupTag: '',
      materialId: 'mat-birch',
      length: 30,
      width: 24,
      quantity: 2,
      grain: 'length',
      edging: { length1: 'edge-2mm', width1: 'edge-2mm' },
      includeEdgingThicknessOverride: 'include',
      enabled: true,
    };

    const dims = computePanelDimensions(overridePanel, edgingMap, false);
    expect(dims.cutLength).toBeCloseTo(29.9375, 5);
    expect(dims.cutWidth).toBeCloseTo(23.9375, 5);

    const totals = calculateEdgingTotals([overridePanel], [edgingMap['edge-2mm']], false);
    // With includeEdgingThicknessOverride='include', cut dimensions are 29.9375" x 23.9375"
    const expectedRawFeet = ((29.9375 + 23.9375) * 2) / 12;
    expect(totals['edge-2mm'].rawFeet).toBeCloseTo(expectedRawFeet, 4);
    expect(totals['edge-2mm'].withWastageFeet).toBeCloseTo(expectedRawFeet * 1.1, 4);
  });
});

describe('2D Guillotine Sheet Layout Optimizer', () => {
  it('places parts within trimmed bounds without overlap and respects grain direction', () => {
    const panels: PanelItem[] = [
      {
        id: 'p1',
        name: 'Cabinet Side',
        groupTag: 'Base Cab 1',
        materialId: 'mat-birch',
        length: 30,
        width: 23.5,
        quantity: 4,
        grain: 'length',
        edging: {},
        enabled: true,
      },
      {
        id: 'p2',
        name: 'Shelf',
        groupTag: 'Base Cab 1',
        materialId: 'mat-birch',
        length: 28.5,
        width: 22,
        quantity: 2,
        grain: 'none',
        edging: {},
        enabled: true,
      },
    ];

    const res = runOptimization(panels, [birchSheet], [], baseSettings);
    expect(res.unplacedParts).toHaveLength(0);
    expect(res.totalPartsPlaced).toBe(6);
    expect(res.totalPhysicalSheets).toBe(1);

    const sheet = res.sheets[0];
    for (let i = 0; i < sheet.parts.length; i++) {
      const a = sheet.parts[i];
      expect(a.x).toBeGreaterThanOrEqual(birchSheet.trimLeft - 1e-4);
      expect(a.y).toBeGreaterThanOrEqual(birchSheet.trimTop - 1e-4);
      expect(a.x + a.width).toBeLessThanOrEqual(birchSheet.length - birchSheet.trimRight + 1e-4);
      expect(a.y + a.height).toBeLessThanOrEqual(birchSheet.width - birchSheet.trimBottom + 1e-4);

      if (a.panelId === 'p1') {
        expect(a.rotated).toBe(false);
        expect(a.width).toBeCloseTo(30, 4);
        expect(a.height).toBeCloseTo(23.5, 4);
      }

      for (let j = i + 1; j < sheet.parts.length; j++) {
        const b = sheet.parts[j];
        const overlapX = Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x);
        const overlapY = Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y);
        expect(overlapX > 1e-4 && overlapY > 1e-4).toBe(false);
      }
    }
  });

  it('verifies 1:1 optimization against authentic MaxCut 2.9.6.7 (African Wenge 8 panels)', () => {
    const wengeSheet: SheetMaterial = {
      id: 'mat-wenge',
      name: 'AFRICAN WENGE',
      length: mmToIn(2440),
      width: mmToIn(1220),
      thickness: mmToIn(18),
      hasGrain: true,
      kerf: mmToIn(3.5),
      trimTop: 0,
      trimBottom: 0,
      trimLeft: 0,
      trimRight: 0,
      costPerSheet: 50,
      color: '#935116',
    };

    const blackEdging: EdgingMaterial = {
      id: 'edge-black-1mm',
      name: 'Black 1mm',
      thickness: mmToIn(1),
      costPerFoot: 0.2,
      wastagePercent: 10,
      color: '#111111',
    };

    const panels: PanelItem[] = [
      {
        id: 'p1',
        name: 'Panel 1',
        groupTag: '',
        materialId: 'mat-wenge',
        length: mmToIn(1200),
        width: mmToIn(500),
        quantity: 8,
        grain: 'length',
        edging: {
          length1: 'edge-black-1mm',
          length2: 'edge-black-1mm',
          width1: 'edge-black-1mm',
          width2: 'edge-black-1mm',
        },
        enabled: true,
      },
    ];

    const res = runOptimization(panels, [wengeSheet], [blackEdging], {
      ...baseSettings,
      subtractEdgingFromCutSize: false,
    });

    expect(res.totalPartsPlaced).toBe(8);
    expect(res.sheets).toHaveLength(1);
    expect(res.sheets[0].repeatCount).toBe(2);
    expect(res.sheets[0].parts).toHaveLength(4);

    // Wastage matches MaxCut's 19.38%
    const wastage = 100 - res.overallYieldPercent;
    expect(wastage).toBeCloseTo(19.38, 1);

    // Edging length matches MaxCut's authentic 29920 mm (27200 mm + 10% wastage)
    const edgingTotal = res.edgingTotalsByMaterial['edge-black-1mm'];
    expect(edgingTotal).toBeDefined();
    const totalEdgingMm = edgingTotal.withWastageFeet * 12 * 25.4;
    expect(Math.round(totalEdgingMm)).toBe(29920);

    const sheetCuts = res.sheets[0].cuts;
    const totalCutMm = sheetCuts.reduce(
      (sum, c) => sum + Math.hypot(c.x2 - c.x1, c.y2 - c.y1) * 25.4,
      0
    );
    expect(Math.round(totalCutMm)).toBe(6880);
  });

  it('verifies 1:1 optimization against Real MaxCut 2.9.6.8 (COFFEE TABLE 22 panels, 2 materials)', () => {
    const glossBlack: SheetMaterial = {
      id: 'mat-gb',
      name: 'Gloss Black Mdf 18mm',
      length: mmToIn(2440),
      width: mmToIn(1220),
      thickness: mmToIn(18),
      hasGrain: false,
      kerf: mmToIn(3.5),
      trimTop: mmToIn(4),
      trimBottom: mmToIn(4),
      trimLeft: mmToIn(4),
      trimRight: mmToIn(4),
      costPerSheet: 0,
      color: '#1e1e1e',
    };
    const royalTeak: SheetMaterial = {
      id: 'mat-rt',
      name: 'Royal teak particle 18mm',
      length: mmToIn(2440),
      width: mmToIn(1220),
      thickness: mmToIn(18),
      hasGrain: true,
      kerf: mmToIn(3.5),
      trimTop: mmToIn(4),
      trimBottom: mmToIn(4),
      trimLeft: mmToIn(4),
      trimRight: mmToIn(4),
      costPerSheet: 0,
      color: '#b84a00',
    };
    const edgeGb: EdgingMaterial = {
      id: 'edge-gb',
      name: 'Gloss Black 1mm',
      thickness: mmToIn(1),
      costPerFoot: 0,
      wastagePercent: 0,
      color: '#111',
    };
    const edgeRt: EdgingMaterial = {
      id: 'edge-rt',
      name: 'Royal teak 1mm',
      thickness: mmToIn(1),
      costPerFoot: 0,
      wastagePercent: 0,
      color: '#a45',
    };

    const mk = (
      id: string,
      matId: string,
      lMm: number,
      wMm: number,
      qty: number,
      edges: { l1?: string; l2?: string; w1?: string; w2?: string } = {}
    ): PanelItem => ({
      id,
      name: id,
      groupTag: '',
      materialId: matId,
      length: mmToIn(lMm),
      width: mmToIn(wMm),
      quantity: qty,
      grain: matId === 'mat-rt' ? 'length' : 'none',
      rotationMode: 'allow_when_no_grain',
      edging: {
        length1: edges.l1,
        length2: edges.l2,
        width1: edges.w1,
        width2: edges.w2,
      },
      enabled: true,
    });

    const coffeePanels: PanelItem[] = [
      mk('C01', 'mat-gb', 1200, 600, 1, { l1: 'edge-gb', l2: 'edge-gb', w1: 'edge-gb', w2: 'edge-gb' }),
      mk('C02', 'mat-gb', 564, 232, 1, { w1: 'edge-gb' }),
      mk('C03', 'mat-gb', 564, 232, 1, { w1: 'edge-gb' }),
      mk('C04', 'mat-rt', 1164, 564, 1),
      mk('C05', 'mat-rt', 214, 564, 1),
      mk('C06', 'mat-rt', 579, 210, 1, { l1: 'edge-rt', l2: 'edge-rt', w1: 'edge-rt', w2: 'edge-rt' }),
      mk('C07', 'mat-rt', 579, 210, 1, { l1: 'edge-rt', l2: 'edge-rt', w1: 'edge-rt', w2: 'edge-rt' }),
      mk('C08', 'mat-rt', 400, 150, 4, { l1: 'edge-rt' }),
      mk('C09', 'mat-rt', 512, 150, 4, { l1: 'edge-rt' }),
      mk('C10', 'mat-gb', 900, 50, 2),
      mk('C11', 'mat-gb', 364, 50, 2),
      mk('C12', 'mat-rt', 1164, 214, 1),
      mk('C13', 'mat-rt', 548, 400, 2),
    ];

    const res = runOptimization(coffeePanels, [glossBlack, royalTeak], [edgeGb, edgeRt], {
      ...baseSettings,
      subtractEdgingFromCutSize: false,
      optimizationSeed: 972606432,
    });

    expect(res.totalPhysicalSheets).toBe(2);
    expect(res.totalPartsPlaced).toBe(22);
    expect(100 - res.overallYieldPercent).toBeCloseTo(43.51, 2);

    const gbSheet = res.sheets.find((s) => s.materialId === 'mat-gb');
    const rtSheet = res.sheets.find((s) => s.materialId === 'mat-rt');
    expect(gbSheet?.wastePercent).toBeCloseTo(62.78, 2);
    expect(rtSheet?.wastePercent).toBeCloseTo(24.25, 2);

    expect(Math.round((res.edgingTotalsByMaterial['edge-gb']?.withWastageFeet ?? 0) * 12 * 25.4)).toBe(4064);
    expect(Math.round((res.edgingTotalsByMaterial['edge-rt']?.withWastageFeet ?? 0) * 12 * 25.4)).toBe(6804);
  });

  it('supports Grain Match composite blocks, Material Sub-Sizes, Packing Solver determinism, machining propagation, and unplaced parts', () => {
    const subSizeSheet: SheetMaterial = {
      ...birchSheet,
      id: 'mat-sub',
      trimTop: 0,
      trimBottom: 0,
      trimLeft: 0,
      trimRight: 0,
      subSizeMethod: 'last_sheet_only',
      subSizes: [
        { id: 'sub-half', length: 48, width: 48, quantity: 2, label: 'Half Sheet' },
      ],
    };

    const panels: PanelItem[] = [
      {
        id: 'gm-1',
        name: 'Drawer Top',
        groupTag: 'Bank',
        materialId: 'mat-sub',
        length: 20,
        width: 10,
        quantity: 1,
        grain: 'length',
        grainMatchGroup: 'DrawerBank1',
        grainMatchPosition: '1A',
        edging: {},
        groovesList: [
          {
            id: 'g1',
            edge: 'length1',
            edgeOffset: 0.4,
            width: 0.25,
            depth: 0.3,
            startOffset: 0,
            endOffset: 0,
            autoLength: true,
          },
        ],
        holesList: [
          { id: 'h1', edge: 'length1', xPos: 4, yPos: 0.875, diameter: 1.375, depth: 0.5 },
        ],
        enabled: true,
      },
      {
        id: 'gm-2',
        name: 'Drawer Bottom',
        groupTag: 'Bank',
        materialId: 'mat-sub',
        length: 20,
        width: 10,
        quantity: 1,
        grain: 'length',
        grainMatchGroup: 'DrawerBank1',
        grainMatchPosition: '1B',
        edging: {},
        enabled: true,
      },
      {
        id: 'too-big',
        name: 'Oversized Slab',
        groupTag: '',
        materialId: 'mat-sub',
        length: 120,
        width: 60,
        quantity: 1,
        grain: 'length',
        edging: {},
        enabled: true,
      },
    ];

    const opts: OptimizationSettings = {
      ...baseSettings,
      engine: 'packing_solver',
      optimizationSeed: 42,
      mode: 'length_first',
      wastagePlacement: 'group_bottom',
    };

    const r1 = runOptimization(panels, [subSizeSheet], [], opts);
    const r2 = runOptimization(panels, [subSizeSheet], [], opts);

    // Oversized part reported cleanly in unplacedParts
    expect(r1.unplacedParts).toHaveLength(1);
    expect(r1.unplacedParts[0].name).toBe('Oversized Slab');

    // Both grain-matched panels packed on the 48x48 half-sheet sub-size!
    expect(r1.totalPartsPlaced).toBe(2);
    expect(r1.sheets[0].sheetLength).toBe(48);
    expect(r1.sheets[0].sheetWidth).toBe(48);

    // Deterministic seed yields identical placements
    expect(r1.sheets[0].parts.map((p) => [p.panelId, p.x, p.y])).toEqual(
      r2.sheets[0].parts.map((p) => [p.panelId, p.x, p.y])
    );

    // Machining metadata propagated to placed part
    const placedGm1 = r1.sheets[0].parts.find((p) => p.panelId === 'gm-1');
    expect(placedGm1?.groovesList).toHaveLength(1);
    expect(placedGm1?.holesList).toHaveLength(1);
    expect(placedGm1?.grainMatchGroup).toBe('DrawerBank1');
  });
});

describe('Business Edition Costing Engine', () => {
  it('computes sheets, cutting charges, edging, hardware, labour, delivery, customer discount, and compound dual-tax', () => {
    const mat: SheetMaterial = {
      ...birchSheet,
      costPerSheet: 60,
      pricePerSheet: 100,
      applyCuttingCharge: true,
      cuttingChargeMode: 'per_sheet',
      cuttingCost: 5,
      cuttingPrice: 10,
      taxApply1: true,
      taxApply2: true,
    };

    const edge: EdgingMaterial = {
      id: 'edge-1',
      name: '1mm White',
      thickness: mmToIn(1),
      costPerFoot: 0.3,
      pricePerFoot: 0.6,
      costPerMeter: 1,
      pricePerMeter: 2,
      sellMethod: 'linear',
      wastagePercent: 0,
      taxApply1: true,
      taxApply2: false,
      color: '#eee',
    };

    const groups: GroupItem[] = [
      { id: 'grp-1', name: 'Base Unit', quantity: 2, enabled: true },
    ];

    const panels: PanelItem[] = [
      {
        id: 'p1',
        name: 'Side',
        groupTag: 'Base Unit',
        groupId: 'grp-1',
        materialId: mat.id,
        length: 30,
        width: 23,
        quantity: 2, // x2 group = 4 panels -> fits cleanly on 1 trimmed 95.5"x47.5" sheet
        grain: 'length',
        edging: { length1: edge.id },
        enabled: true,
      },
    ];

    const hardware: HardwareItem[] = [
      {
        id: 'hw-1',
        name: 'Soft-Close Hinge',
        unitCost: 4,
        sellPrice: 8,
        quantity: 2,
        groupId: 'grp-1', // x2 group = 4 hinges -> cost $16, price $32
        enabled: true,
        taxApply1: true,
        taxApply2: false,
      },
    ];

    const labour: LabourItem[] = [
      {
        id: 'lab-1',
        name: 'Assembly',
        calcMode: 'per_hour',
        ratePerUnit: 25,
        sellRate: 50,
        quantity: 2, // cost $50, price $100
        enabled: true,
        taxApply1: true,
        taxApply2: false,
      },
    ];

    const settings: OptimizationSettings = {
      ...baseSettings,
      summaryDisplay: {
        showProfit: true,
        showPricingGraph: true,
        showSheetUtilizationGraph: true,
        customerDiscountPercent: 10,
        partialSheetThresholdPercent: 100,
      },
      taxSettings: {
        applyTax1: true,
        tax1Name: 'GST',
        tax1Percent: 10,
        applyTax2: true,
        tax2Name: 'PST',
        tax2Percent: 5,
        applyTax2ToTax1: true,
        taxInclusive: false,
      },
    };

    const job: JobDetails = {
      ...baseJobDetails,
      deliveryCharge: 20,
    };

    const optRes = runOptimization(
      panels.map((p) => ({ ...p, quantity: p.quantity * 2 })),
      [mat],
      [edge],
      settings
    );

    const summary = computeJobCosting({
      panels,
      edgingItems: [],
      hardware,
      labour,
      groups,
      materials: [mat],
      edgingMaterials: [edge],
      jobDetails: job,
      settings,
      optimizationResult: optRes,
    });

    expect(summary.categoryTotals.sheets.price).toBeCloseTo(100, 2);
    expect(summary.categoryTotals.cutting.price).toBeCloseTo(10, 2);
    expect(summary.categoryTotals.hardware.price).toBeCloseTo(32, 2);
    expect(summary.categoryTotals.labour.price).toBeCloseTo(100, 2);
    expect(summary.categoryTotals.delivery.price).toBeCloseTo(20, 2);
    expect(summary.discountPercent).toBe(10);
    expect(summary.discountAmount).toBeCloseTo(summary.subtotalBeforeDiscount * 0.1, 2);
    expect(summary.tax1Amount).toBeGreaterThan(0);
    expect(summary.tax2Amount).toBeGreaterThan(0);
    expect(summary.grandTotal).toBeCloseTo(
      summary.subtotalAfterDiscount + summary.tax1Amount + summary.tax2Amount,
      2
    );
    expect(summary.totalProfit).toBeGreaterThan(0);
  });
});

describe('CAD/CAM DXF Exporter, Lossless .mc3 Persistence & Barcodes', () => {
  it('resolves the thickness on a named legacy material without altering the source library entry', () => {
    const material = { ...birchSheet, name: 'Backer Summer Oak 3mm', thickness: mmToIn(18) };
    const project = { materialReferences: [{
      kind: 'sheet' as const, id: 'legacy-id', name: material.name,
      thicknessFromName: sheetThicknessFromName(material.name),
    }] };
    const result = resolveImportMaterials(project, [material], []);
    expect(result.missing).toEqual([]);
    expect(result.data.materials?.[0]?.thickness).toBeCloseTo(mmToIn(3));
    expect(material.thickness).toBeCloseTo(mmToIn(18));
    expect(sheetThicknessFromName('Panel 2440 x 1220 mm')).toBeUndefined();
  });

  it('generates valid AutoCAD R12 DXF with LINE group code 21, $INSUNITS, HOLES CIRCLE, GROOVING rect, and Biesse layers', () => {
    const panel: PanelItem = {
      id: 'p-cnc',
      name: 'Door 1',
      groupTag: '',
      materialId: birchSheet.id,
      length: mmToIn(720),
      width: mmToIn(450),
      quantity: 1,
      grain: 'length',
      edging: {},
      groovesList: [
        {
          id: 'grv-1',
          edge: 'length1',
          edgeOffset: mmToIn(10),
          width: mmToIn(4),
          depth: mmToIn(8),
          startOffset: 0,
          endOffset: 0,
          autoLength: true,
        },
      ],
      holesList: [
        {
          id: 'hol-1',
          edge: 'length1',
          xPos: mmToIn(100),
          yPos: mmToIn(22),
          diameter: mmToIn(35),
          depth: mmToIn(12),
        },
      ],
      enabled: true,
    };

    const opt = runOptimization([panel], [birchSheet], [], baseSettings);
    const sheet = opt.sheets[0];

    const genericDxf = generateSheetDxf(sheet, 'mm', {
      generatePanels: true,
      generateCuts: true,
      generateHoles: true,
      generateGrooving: true,
      generateLabels: true,
      preset: 'generic',
    });

    expect(genericDxf).toContain('AC1009');
    expect(genericDxf).toContain('$INSUNITS');
    expect(genericDxf).toContain('\r\n21\r\n'); // Valid Y2 group code!
    expect(genericDxf).toContain('CIRCLE');
    expect(genericDxf).toContain('HOLES');
    expect(genericDxf).toContain('GROOVING');

    const biesseDxf = generateSheetDxf(sheet, 'mm', {
      generatePanels: true,
      generateCuts: true,
      generateHoles: true,
      generateGrooving: true,
      preset: 'biesse',
    });
    expect(biesseDxf).toContain('ROUT_PANEL');
    expect(biesseDxf).toContain('BORING');
    expect(biesseDxf).toContain('GROOVE');
  });

  it('round-trips full Business Edition project through .mc3 XML without data loss', () => {
    const groups: GroupItem[] = [
      { id: 'g-upper', name: 'Upper Cabinet', quantity: 3, enabled: true },
    ];
    const panels: PanelItem[] = [
      {
        id: 'p-rt',
        name: 'Back Panel',
        groupTag: 'Upper Cabinet',
        groupId: 'g-upper',
        materialId: birchSheet.id,
        length: mmToIn(720.25),
        width: mmToIn(596.5),
        quantity: 2,
        grain: 'length',
        rotationMode: 'never_rotate',
        edging: {},
        holesList: [
          { id: 'h-rt', edge: 'length1', xPos: mmToIn(80), yPos: mmToIn(22), diameter: mmToIn(35), depth: mmToIn(12) },
        ],
        groovesList: [
          {
            id: 'g-rt',
            edge: 'length2',
            edgeOffset: mmToIn(12),
            width: mmToIn(5),
            depth: mmToIn(8),
            startOffset: 0,
            endOffset: 0,
            autoLength: true,
          },
        ],
        enabled: true,
        notes: 'Check hinge side',
      },
    ];
    const hardware: HardwareItem[] = [
      { id: 'hw-rt', name: 'Runner Pair', unitCost: 14.5, sellPrice: 24, quantity: 4, enabled: true },
    ];
    const labour: LabourItem[] = [
      { id: 'lab-rt', name: 'CNC Routing', calcMode: 'per_sheet', ratePerUnit: 12, sellRate: 25, quantity: 1, enabled: true },
    ];

    const xml = exportProjectToMc3Xml({
      unit: 'mm',
      materials: [birchSheet],
      edgingMaterials: [],
      panels,
      edgingItems: [],
      hardware,
      labour,
      groups,
      grainMatchGroups: [{ name: 'GM1', stripOrientation: 'along_length' }],
      jobDetails: { ...baseJobDetails, deliveryCharge: 45, odooLink: { orderId: 52, orderName: 'S00052' } },
      settings: {
        ...baseSettings,
        odooAddon: { ...DEFAULT_ODOO_ADDON_SETTINGS, serverUrl: 'https://workshop.odoo.com', apiKey: 'test-project-secret' },
        taxSettings: {
          applyTax1: true,
          tax1Name: 'VAT',
          tax1Percent: 15,
          applyTax2: true,
          tax2Name: 'Env Levy',
          tax2Percent: 2,
          applyTax2ToTax1: false,
          taxInclusive: false,
        },
      },
    });

    expect(xml).toContain('<?xml version="1.0"');
    expect(xml).toContain('<MaxCutBusinessPayload>');

    const parsed = parseMc3File(xml);
    expect(parsed.ok).toBe(true);
    expect(parsed.data?.groups).toHaveLength(1);
    expect(parsed.data?.groups?.[0].quantity).toBe(3);
    expect((parsed.data?.panels?.[0]?.length ?? 0) * 25.4).toBeCloseTo(720.25, 3);
    expect(parsed.data?.panels?.[0].holesList).toHaveLength(1);
    expect(parsed.data?.panels?.[0].groovesList).toHaveLength(1);
    expect(parsed.data?.hardware?.[0].sellPrice).toBe(24);
    expect(parsed.data?.labour?.[0].calcMode).toBe('per_sheet');
    expect(parsed.data?.jobDetails?.deliveryCharge).toBe(45);
    expect(parsed.data?.jobDetails?.odooLink?.orderId).toBe(52);
    expect(parsed.data?.settings?.odooAddon).toBeUndefined();
    expect(xml).not.toContain('test-project-secret');
    expect(parsed.data?.settings?.taxSettings?.tax1Percent).toBe(15);
  });

  it('generates valid SVG markup for Code 39 barcodes and 21x21 QR matrices', () => {
    const code39 = generateCode39Svg('JOB-2026');
    expect(code39).toContain('<svg');
    expect(code39).toContain('<rect');
    expect(code39).toContain('JOB-2026');

    const qr = generateQrMatrixSvg('Side Panel - Hinge Left');
    expect(qr).toContain('<svg');
    expect(qr).toContain('viewBox="0 0 23 23"'); // 21x21 QR matrix + 1-module quiet zone on each side
    expect(qr).toContain('<rect');
  });

  it('respects OptimizationMethod (normal, length_first, width_first), multiStageLevels, and engines', () => {
    expect(normalizeSheetTurns(9)).toBe(9);
    expect(normalizeSheetTurns(10)).toBe(10);
    const mat: SheetMaterial = {
      id: 'mat-std',
      name: 'Standard MDF 18mm',
      length: mmToIn(2440),
      width: mmToIn(1220),
      thickness: mmToIn(18),
      kerf: mmToIn(3.5),
      trimTop: mmToIn(4),
      trimBottom: mmToIn(4),
      trimLeft: mmToIn(4),
      trimRight: mmToIn(4),
      hasGrain: false,
      costPerSheet: 50,
      color: '#d97706',
    };
    const panels: PanelItem[] = [
      { id: 'p1', name: 'A', groupTag: '', materialId: 'mat-std', length: mmToIn(800), width: mmToIn(400), quantity: 2, grain: 'none', edging: {}, enabled: true },
      { id: 'p2', name: 'B', groupTag: '', materialId: 'mat-std', length: mmToIn(600), width: mmToIn(300), quantity: 3, grain: 'none', edging: {}, enabled: true },
      { id: 'p3', name: 'C', groupTag: '', materialId: 'mat-std', length: mmToIn(350), width: mmToIn(200), quantity: 4, grain: 'none', edging: {}, enabled: true },
    ];

    const resLen = runOptimization(panels, [mat], [], {
      ...baseSettings,
      mode: 'length_first',
      multiStageLevels: 2,
    });
    expect(resLen.totalPartsPlaced).toBe(9);
    const firstStage1CutLen = resLen.sheets[0].cuts.find((c) => c.stage === 1);
    expect(firstStage1CutLen?.orientation).toBe('horizontal');
    expect(resLen.sheets[0].cuts.every((c) => c.stage <= 3)).toBe(true);
    for (const sheet of resLen.sheets) {
      for (const cut of sheet.cuts.filter(c => c.stage > 0)) {
        expect(cut.stage).toBeLessThanOrEqual(3);
        expect(cut.orientation).toBe(cut.stage % 2 ? 'horizontal' : 'vertical');
      }
    }

    const resWid = runOptimization(panels, [mat], [], {
      ...baseSettings,
      mode: 'width_first',
      multiStageLevels: 2,
      wastagePlacement: 'group_bottom',
    });
    expect(resWid.totalPartsPlaced).toBe(9);
    const firstStage1CutWid = resWid.sheets[0].cuts.find((c) => c.stage === 1);
    expect(firstStage1CutWid?.orientation).toBe('vertical');
    for (const sheet of resWid.sheets) {
      for (const cut of sheet.cuts.filter(c => c.stage > 0)) {
        expect(cut.stage).toBeLessThanOrEqual(3);
        expect(cut.orientation).toBe(cut.stage % 2 ? 'vertical' : 'horizontal');
      }
    }

    const resNormalWithLowStage = runOptimization(panels, [mat], [], {
      ...baseSettings,
      mode: 'normal',
      multiStageLevels: 1,
    });
    expect(resNormalWithLowStage.totalPartsPlaced).toBe(9);

    for (const eng of ['legacy', 'new_beta', 'packing_solver'] as const) {
      const engRes = runOptimization(panels, [mat], [], { ...baseSettings, engine: eng });
      expect(engRes.totalPartsPlaced).toBe(9);
      expect(engRes.engineUsed).toBe(eng);
    }
  });
});
