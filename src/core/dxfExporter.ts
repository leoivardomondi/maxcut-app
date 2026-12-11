import { OptimizedSheet, UnitSystem } from './types';

export interface DxfExportOptions {
  panelsPrefix?: string;
  generatePanels?: boolean;
  cutsPrefix?: string;
  generateCuts?: boolean;
  holesPrefix?: string;
  generateHoles?: boolean;
  groovingPrefix?: string;
  generateGrooving?: boolean;
  labelsPrefix?: string;
  generateLabels?: boolean;
  offcutsPrefix?: string;
  generateOffcuts?: boolean;
  legacyDxfLayers?: boolean;
  legacyDxf?: boolean; // alias for ExportLayoutsModal
  preset?: 'generic' | 'biesse';
}

function addLine(
  dxf: string[],
  layer: string,
  x1: number,
  y1: number,
  x2: number,
  y2: number
) {
  dxf.push(
    '0',
    'LINE',
    '8',
    layer,
    '10',
    x1.toFixed(3),
    '20',
    y1.toFixed(3),
    '30',
    '0.000',
    '11',
    x2.toFixed(3),
    '21',
    y2.toFixed(3),
    '31',
    '0.000'
  );
}

function addClosedRect(
  dxf: string[],
  layer: string,
  x: number,
  y: number,
  w: number,
  h: number
) {
  // Using 4 standard R12-compatible LINE entities guarantees universal acceptance by
  // AutoCAD, BiesseWorks, WoodWOP, Alphacam, Fusion 360, VCarve, and QCAD with zero handle/subclass errors!
  addLine(dxf, layer, x, y, x + w, y);
  addLine(dxf, layer, x + w, y, x + w, y + h);
  addLine(dxf, layer, x + w, y + h, x, y + h);
  addLine(dxf, layer, x, y + h, x, y);
}

function addCircle(dxf: string[], layer: string, cx: number, cy: number, radius: number) {
  dxf.push(
    '0',
    'CIRCLE',
    '8',
    layer,
    '10',
    cx.toFixed(3),
    '20',
    cy.toFixed(3),
    '30',
    '0.000',
    '40',
    radius.toFixed(3)
  );
}

function addText(
  dxf: string[],
  layer: string,
  x: number,
  y: number,
  height: number,
  text: string
) {
  dxf.push(
    '0',
    'TEXT',
    '8',
    layer,
    '10',
    x.toFixed(3),
    '20',
    y.toFixed(3),
    '30',
    '0.000',
    '40',
    height.toFixed(3),
    '1',
    text.replace(/[\r\n]+/g, ' '),
    '72',
    '1',
    '11',
    x.toFixed(3),
    '21',
    y.toFixed(3),
    '31',
    '0.000'
  );
}

/**
 * Generates an AutoCAD R12 (AC1009) universal CAD/CAM DXF file for an OptimizedSheet.
 * Supports Generic & Biesse layer conventions, Holes (CIRCLE), Grooves (depth-tagged rectangles),
 * Cut Lines (valid LINE with group codes 10/20/11/21), Labels on dedicated layer, and Offcuts.
 */
export function generateSheetDxf(
  sheet: OptimizedSheet,
  unit: UnitSystem | string,
  options: DxfExportOptions = {}
): string {
  const isBiesse = options.preset === 'biesse';
  const legacy = Boolean(options.legacyDxfLayers || options.legacyDxf);

  const sheetLayer = isBiesse ? 'PANEL_STOCK' : 'SHEET';
  const panelsPrefix = options.panelsPrefix || (isBiesse ? 'ROUT_PANEL' : 'PANELS');
  const cutsPrefix = options.cutsPrefix || (isBiesse ? 'SAW_CUT' : 'CUTS');
  const holesPrefix = options.holesPrefix || (isBiesse ? 'BORING' : 'HOLES');
  const groovingPrefix = options.groovingPrefix || (isBiesse ? 'GROOVE' : 'GROOVING');
  const labelsLayer = options.labelsPrefix || 'LABELS';
  const offcutsLayer = options.offcutsPrefix || 'OFFCUTS';

  const generatePanels = options.generatePanels !== false;
  const generateCuts = options.generateCuts !== false;
  const generateHoles = options.generateHoles !== false;
  const generateGrooving = options.generateGrooving !== false;
  const generateLabels = options.generateLabels !== false;
  const generateOffcuts = options.generateOffcuts !== false;

  // Conversion from canonical inches to target unit
  const isMetric = unit === 'mm' || unit === 'cm' || unit === 'm';
  const factor = unit === 'mm' ? 25.4 : unit === 'cm' ? 2.54 : unit === 'm' ? 0.0254 : 1.0;
  // AutoCAD $INSUNITS: 1 = Inches, 4 = Millimeters, 5 = Centimeters, 6 = Meters
  const insUnits = unit === 'mm' ? 4 : unit === 'cm' ? 5 : unit === 'm' ? 6 : 1;

  const sheetW = sheet.sheetLength * factor;
  const sheetH = sheet.sheetWidth * factor;
  // Scale text height properly to physical unit (~18 mm or ~0.7 in)
  const textHeight = unit === 'mm' ? 18 : unit === 'cm' ? 1.8 : unit === 'm' ? 0.018 : 0.7;

  const layers = [
    { name: sheetLayer, color: 7 },
    { name: panelsPrefix, color: 3 },
    { name: cutsPrefix, color: 5 },
    { name: holesPrefix, color: 6 },
    { name: groovingPrefix, color: 2 },
    { name: labelsLayer, color: 7 },
    { name: offcutsLayer, color: 8 },
  ];

  const dxf: string[] = [
    '0', 'SECTION', '2', 'HEADER',
    '9', '$ACADVER', '1', 'AC1009',
    '9', '$MEASUREMENT', '70', isMetric ? '1' : '0',
    '9', '$INSUNITS', '70', String(insUnits),
    '9', '$EXTMIN', '10', '0.000', '20', '0.000', '30', '0.000',
    '9', '$EXTMAX', '10', sheetW.toFixed(3), '20', sheetH.toFixed(3), '30', '0.000',
    '0', 'ENDSEC',
    '0', 'SECTION', '2', 'TABLES',
    '0', 'TABLE', '2', 'LAYER', '70', String(layers.length),
  ];

  for (const l of layers) {
    dxf.push(
      '0', 'LAYER',
      '2', l.name,
      '70', '0',
      '62', String(l.color),
      '6', 'CONTINUOUS'
    );
  }

  dxf.push('0', 'ENDTAB', '0', 'ENDSEC', '0', 'SECTION', '2', 'ENTITIES');

  // 1. Sheet Outer Boundary
  addClosedRect(dxf, sheetLayer, 0, 0, sheetW, sheetH);

  // 2. Placed Panels + Grooves + Holes + Labels
  for (const part of sheet.parts) {
    const px = part.x * factor;
    const py = part.y * factor;
    const pw = part.width * factor;
    const ph = part.height * factor;

    if (generatePanels) {
      addClosedRect(dxf, panelsPrefix, px, py, pw, ph);
    }

    if (generateLabels) {
      const lbl = `${part.name || 'Panel'} (${(part.cutLength * factor).toFixed(1)}x${(part.cutWidth * factor).toFixed(1)})`;
      addText(dxf, labelsLayer, px + pw / 2, py + ph / 2, textHeight, lbl);
    }

    // Grooves (both new groovesList and legacy grooving spec)
    if (generateGrooving) {
      const grooves = part.groovesList || [];
      for (const g of grooves) {
        const depthMm = Math.round(g.depth * 25.4);
        const widthMm = Math.round(g.width * 25.4);
        const gLayer = legacy ? groovingPrefix : `${groovingPrefix}_W${widthMm}_Z${depthMm}`;
        const isHoriz = g.edge === 'length1' || g.edge === 'length2';
        if (isHoriz) {
          const gx = px + (g.autoLength ? 0 : g.startOffset * factor);
          const gw = Math.max(0.1, pw - (g.autoLength ? 0 : (g.startOffset + g.endOffset) * factor));
          const gh = g.width * factor;
          const gy =
            g.edge === 'length1' ? py + g.edgeOffset * factor : py + ph - g.edgeOffset * factor - gh;
          addClosedRect(dxf, gLayer, gx, gy, gw, gh);
        } else {
          const gy = py + (g.autoLength ? 0 : g.startOffset * factor);
          const gh = Math.max(0.1, ph - (g.autoLength ? 0 : (g.startOffset + g.endOffset) * factor));
          const gw = g.width * factor;
          const gx =
            g.edge === 'width1' ? px + g.edgeOffset * factor : px + pw - g.edgeOffset * factor - gw;
          addClosedRect(dxf, gLayer, gx, gy, gw, gh);
        }
      }
      if (grooves.length === 0 && part.grooving?.enabled) {
        const g = part.grooving;
        const gLayer = legacy
          ? groovingPrefix
          : `${groovingPrefix}_W${Math.round(g.width * 25.4)}_Z${Math.round(g.depth * 25.4)}`;
        if (g.direction === 'length') {
          addClosedRect(dxf, gLayer, px, py + g.offsetFromEdge * factor, pw, g.width * factor);
        } else {
          addClosedRect(dxf, gLayer, px + g.offsetFromEdge * factor, py, g.width * factor, ph);
        }
      }
    }

    // Holes (both new holesList and legacy hinge pair spec)
    if (generateHoles) {
      const holes = part.holesList || [];
      for (const h of holes) {
        const diaMm = Math.round(h.diameter * 25.4);
        const depMm = Math.round(h.depth * 25.4);
        const hLayer = legacy ? holesPrefix : `${holesPrefix}_D${diaMm}_Z${depMm}`;
        const hx =
          h.edge === 'width1'
            ? px + h.yPos * factor
            : h.edge === 'width2'
              ? px + pw - h.yPos * factor
              : px + h.xPos * factor;
        const hy =
          h.edge === 'length1'
            ? py + h.yPos * factor
            : h.edge === 'length2'
              ? py + ph - h.yPos * factor
              : py + h.xPos * factor;
        addCircle(dxf, hLayer, hx, hy, (h.diameter * factor) / 2);
      }
      if (holes.length === 0 && part.holes?.enabled) {
        const h = part.holes;
        const hLayer = legacy
          ? holesPrefix
          : `${holesPrefix}_D${Math.round(h.diameter * 25.4)}_Z${Math.round(h.depth * 25.4)}`;
        const r = (h.diameter * factor) / 2;
        const off = h.offsetFromEdge * factor;
        const endD = h.distanceFromEnds * factor;
        addCircle(dxf, hLayer, px + endD, py + off, r);
        addCircle(dxf, hLayer, px + Math.max(endD, pw - endD), py + off, r);
      }
    }
  }

  // 3. Offcuts
  if (generateOffcuts) {
    for (const off of sheet.offcuts) {
      addClosedRect(
        dxf,
        offcutsLayer,
        off.x * factor,
        off.y * factor,
        off.width * factor,
        off.height * factor
      );
    }
  }

  // 4. Guillotine Cut Lines (fixed group code 21 for Y2!)
  if (generateCuts) {
    for (const cut of sheet.cuts) {
      addLine(
        dxf,
        cutsPrefix,
        cut.x1 * factor,
        cut.y1 * factor,
        cut.x2 * factor,
        cut.y2 * factor
      );
    }
  }

  dxf.push('0', 'ENDSEC', '0', 'EOF');
  return dxf.join('\r\n');
}
