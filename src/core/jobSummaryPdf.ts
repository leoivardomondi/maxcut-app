/**
 * Pure TypeScript A4 PDF 1.4 generator for the MaxCut Job Summary.
 * Produces a crisp, multi-page A4 PDF (base64) with zero external dependencies
 * so Send to Odoo can attach a real Job Summary PDF alongside the text note.
 */

export interface JobSummaryPdfSheetRow {
  materialName: string;
  sheetSizeLabel: string;
  sheets: number;
  wastePercent: number;
}

export interface JobSummaryPdfEdgingRow {
  name: string;
  requiredMeters: number;
  roundedMeters: number;
}

export interface JobSummaryPdfInput {
  jobName: string;
  jobReference?: string;
  customerName?: string;
  orderName?: string;
  dateLabel?: string;
  totalPanels: number;
  totalSheets: number;
  uniqueLayouts: number;
  overallWastePercent: number;
  sheets: JobSummaryPdfSheetRow[];
  edging: JobSummaryPdfEdgingRow[];
  totalGrooveMeters?: number;
  totalGrooveCount?: number;
  totalHoleCount?: number;
}

const PAGE_W = 595.28; // A4 width in pt (210mm)
const PAGE_H = 841.89; // A4 height in pt (297mm)
const MARGIN_X = 36;
const MARGIN_TOP = 38;
const MARGIN_BOTTOM = 42;
const CONTENT_W = PAGE_W - MARGIN_X * 2;

function sanitizeAscii(text: string): string {
  return String(text || '')
    .replace(/[\u2013\u2014]/g, '-')
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/\u00D7/g, 'x')
    .replace(/\u00B7/g, '|')
    .replace(/[^\x20-\x7E]/g, ' ');
}

function pdfEscape(text: string): string {
  return sanitizeAscii(text)
    .replace(/\\/g, '\\\\')
    .replace(/\(/g, '\\(')
    .replace(/\)/g, '\\)');
}

function truncateToWidth(text: string, maxChars: number): string {
  const clean = sanitizeAscii(text).trim();
  if (clean.length <= maxChars) return clean;
  return `${clean.slice(0, Math.max(1, maxChars - 3))}...`;
}

function toBase64(binary: string): string {
  if (typeof btoa === 'function') return btoa(binary);
  // Node.js / Vitest fallback
  const g = globalThis as unknown as { Buffer?: { from: (s: string, enc: string) => { toString: (enc: string) => string } } };
  if (g.Buffer) return g.Buffer.from(binary, 'latin1').toString('base64');
  throw new Error('Base64 encoding is unavailable in this environment.');
}

export function buildJobSummaryPdfBase64(input: JobSummaryPdfInput): string {
  const pages: string[][] = [];
  let ops: string[] = [];
  let y = PAGE_H - MARGIN_TOP;

  const startPage = () => {
    ops = [];
    pages.push(ops);
    y = PAGE_H - MARGIN_TOP;
  };

  const ensureSpace = (neededPt: number) => {
    if (y - neededPt < MARGIN_BOTTOM) {
      startPage();
    }
  };

  const drawText = (
    text: string,
    x: number,
    yPos: number,
    size: number,
    bold = false,
    gray = 0.08
  ) => {
    const font = bold ? '/F2' : '/F1';
    ops.push(
      `BT ${font} ${size.toFixed(1)} Tf ${gray.toFixed(2)} g 1 0 0 1 ${x.toFixed(2)} ${yPos.toFixed(2)} Tm (${pdfEscape(text)}) Tj ET`
    );
  };

  const drawRightText = (
    text: string,
    rightX: number,
    yPos: number,
    size: number,
    bold = false,
    gray = 0.08
  ) => {
    const clean = sanitizeAscii(text);
    // Approximate average character width for Helvetica (~0.52 * fontSize)
    const approxWidth = clean.length * size * (bold ? 0.55 : 0.51);
    drawText(clean, Math.max(MARGIN_X, rightX - approxWidth), yPos, size, bold, gray);
  };

  const fillRect = (x: number, yBottom: number, w: number, h: number, gray: number) => {
    ops.push(`${gray.toFixed(2)} g ${x.toFixed(2)} ${yBottom.toFixed(2)} ${w.toFixed(2)} ${h.toFixed(2)} re f`);
  };

  const strokeRect = (x: number, yBottom: number, w: number, h: number, gray = 0.65, lineWidth = 0.6) => {
    ops.push(
      `${lineWidth.toFixed(2)} w ${gray.toFixed(2)} G ${x.toFixed(2)} ${yBottom.toFixed(2)} ${w.toFixed(2)} ${h.toFixed(2)} re S`
    );
  };

  const drawHLine = (x1: number, x2: number, yPos: number, gray = 0.78, lineWidth = 0.5) => {
    ops.push(
      `${lineWidth.toFixed(2)} w ${gray.toFixed(2)} G ${x1.toFixed(2)} ${yPos.toFixed(2)} m ${x2.toFixed(2)} ${yPos.toFixed(2)} l S`
    );
  };

  startPage();

  // Header Banner
  fillRect(MARGIN_X, y - 28, CONTENT_W, 28, 0.92);
  strokeRect(MARGIN_X, y - 28, CONTENT_W, 28, 0.72, 0.7);
  drawText('MaxCut Job Summary', MARGIN_X + 10, y - 19, 15, true, 0.08);
  const dateText = input.dateLabel || new Date().toLocaleDateString('en-GB');
  drawRightText(dateText, MARGIN_X + CONTENT_W - 10, y - 18, 9.5, false, 0.3);
  y -= 42;

  // Job Metadata Block
  const metaRows: Array<[string, string]> = [
    ['Job:', input.jobName || 'MaxCut Job'],
    ...(input.customerName ? [['Customer:', input.customerName] as [string, string]] : []),
    ...(input.orderName ? [['Odoo Order:', input.orderName] as [string, string]] : []),
    ...(input.jobReference ? [['Reference:', input.jobReference] as [string, string]] : []),
  ];
  const metaHeight = metaRows.length * 15 + 12;
  strokeRect(MARGIN_X, y - metaHeight, CONTENT_W, metaHeight, 0.78, 0.5);
  let metaY = y - 16;
  for (const [label, value] of metaRows) {
    drawText(label, MARGIN_X + 10, metaY, 9.5, true, 0.25);
    drawText(truncateToWidth(value, 76), MARGIN_X + 86, metaY, 9.5, false, 0.08);
    metaY -= 15;
  }
  y -= metaHeight + 14;

  // Overview KPI Strip
  const kpiHeight = 36;
  fillRect(MARGIN_X, y - kpiHeight, CONTENT_W, kpiHeight, 0.96);
  strokeRect(MARGIN_X, y - kpiHeight, CONTENT_W, kpiHeight, 0.78, 0.5);
  const kpis: Array<[string, string]> = [
    ['Optimised Panels', String(input.totalPanels)],
    ['Total Sheets', String(input.totalSheets)],
    ['Unique Layouts', String(input.uniqueLayouts)],
    ['Overall Waste', `${input.overallWastePercent.toFixed(2)}%`],
  ];
  const colW = CONTENT_W / kpis.length;
  kpis.forEach(([label, val], idx) => {
    const cx = MARGIN_X + idx * colW + 10;
    drawText(label, cx, y - 13, 8, false, 0.35);
    drawText(val, cx, y - 28, 12, true, 0.05);
  });
  y -= kpiHeight + 18;

  // Section 1: Sheet Materials
  if (input.sheets.length > 0) {
    ensureSpace(50);
    drawText('BOARDS / SHEET MATERIALS', MARGIN_X, y, 10.5, true, 0.1);
    y -= 6;
    fillRect(MARGIN_X, y - 18, CONTENT_W, 18, 0.9);
    strokeRect(MARGIN_X, y - 18, CONTENT_W, 18, 0.72, 0.5);
    drawText('Material', MARGIN_X + 8, y - 12.5, 9, true, 0.15);
    drawText('Sheet Size', MARGIN_X + 270, y - 12.5, 9, true, 0.15);
    drawRightText('Sheets', MARGIN_X + 430, y - 12.5, 9, true, 0.15);
    drawRightText('Waste %', MARGIN_X + CONTENT_W - 8, y - 12.5, 9, true, 0.15);
    y -= 18;

    for (const row of input.sheets) {
      ensureSpace(20);
      const rowH = 18;
      drawText(truncateToWidth(row.materialName, 44), MARGIN_X + 8, y - 12.5, 9, false, 0.08);
      drawText(truncateToWidth(row.sheetSizeLabel, 22), MARGIN_X + 270, y - 12.5, 9, false, 0.25);
      drawRightText(String(row.sheets), MARGIN_X + 430, y - 12.5, 9, true, 0.08);
      drawRightText(`${row.wastePercent.toFixed(2)}%`, MARGIN_X + CONTENT_W - 8, y - 12.5, 9, false, 0.2);
      drawHLine(MARGIN_X, MARGIN_X + CONTENT_W, y - rowH, 0.86, 0.4);
      y -= rowH;
    }
    y -= 14;
  }

  // Section 2: Edging Materials
  if (input.edging.length > 0) {
    ensureSpace(50);
    drawText('EDGING MATERIALS', MARGIN_X, y, 10.5, true, 0.1);
    y -= 6;
    fillRect(MARGIN_X, y - 18, CONTENT_W, 18, 0.9);
    strokeRect(MARGIN_X, y - 18, CONTENT_W, 18, 0.72, 0.5);
    drawText('Edging Material', MARGIN_X + 8, y - 12.5, 9, true, 0.15);
    drawRightText('Required (m)', MARGIN_X + 410, y - 12.5, 9, true, 0.15);
    drawRightText('Order Qty (m)', MARGIN_X + CONTENT_W - 8, y - 12.5, 9, true, 0.15);
    y -= 18;

    for (const row of input.edging) {
      ensureSpace(20);
      const rowH = 18;
      drawText(truncateToWidth(row.name, 52), MARGIN_X + 8, y - 12.5, 9, false, 0.08);
      drawRightText(`${row.requiredMeters.toFixed(3)} m`, MARGIN_X + 410, y - 12.5, 9, false, 0.25);
      drawRightText(`${row.roundedMeters} m`, MARGIN_X + CONTENT_W - 8, y - 12.5, 9, true, 0.08);
      drawHLine(MARGIN_X, MARGIN_X + CONTENT_W, y - rowH, 0.86, 0.4);
      y -= rowH;
    }
    y -= 14;
  }

  // Section 3: Machining (Grooving & Holes)
  const hasGrooving = (input.totalGrooveMeters ?? 0) > 0;
  const hasHoles = (input.totalHoleCount ?? 0) > 0;
  if (hasGrooving || hasHoles) {
    ensureSpace(48);
    drawText('MACHINING SUMMARY', MARGIN_X, y, 10.5, true, 0.1);
    y -= 6;
    const rows: Array<[string, string]> = [];
    if (hasGrooving) {
      const m = input.totalGrooveMeters ?? 0;
      const cnt = input.totalGrooveCount ?? 0;
      rows.push([
        'Total Grooving',
        `${m.toFixed(2)} m (Order: ${Math.ceil(Number(m.toFixed(4)))} m${cnt ? ` | ${cnt} groove${cnt === 1 ? '' : 's'}` : ''})`,
      ]);
    }
    if (hasHoles) {
      rows.push(['Total Holes', String(input.totalHoleCount)]);
    }
    const boxH = rows.length * 18 + 8;
    strokeRect(MARGIN_X, y - boxH, CONTENT_W, boxH, 0.78, 0.5);
    let my = y - 15;
    for (const [label, val] of rows) {
      drawText(label, MARGIN_X + 10, my, 9, true, 0.2);
      drawText(val, MARGIN_X + 140, my, 9, false, 0.08);
      my -= 18;
    }
    y -= boxH + 10;
  }

  // Footers on every page
  const totalPages = pages.length;
  pages.forEach((pageOps, idx) => {
    const fy = 22;
    pageOps.push(
      `0.50 w 0.80 G ${MARGIN_X.toFixed(2)} ${(fy + 10).toFixed(2)} m ${(MARGIN_X + CONTENT_W).toFixed(2)} ${(fy + 10).toFixed(2)} l S`
    );
    pageOps.push(
      `BT /F1 8.0 Tf 0.40 g 1 0 0 1 ${MARGIN_X.toFixed(2)} ${fy.toFixed(2)} Tm (${pdfEscape('Generated by MaxCut')}) Tj ET`
    );
    const pageLabel = `Page ${idx + 1} of ${totalPages}`;
    const labelX = PAGE_W - MARGIN_X - pageLabel.length * 4.2;
    pageOps.push(
      `BT /F1 8.0 Tf 0.40 g 1 0 0 1 ${labelX.toFixed(2)} ${fy.toFixed(2)} Tm (${pdfEscape(pageLabel)}) Tj ET`
    );
  });

  // Assemble PDF 1.4 objects
  // 1: Catalog, 2: Pages, 3: Helvetica, 4: Helvetica-Bold, then per-page [PageObj, ContentObj]
  const objects: string[] = [];
  const pageObjNums: number[] = [];
  for (let i = 0; i < totalPages; i++) {
    pageObjNums.push(5 + i * 2);
  }

  objects.push('<< /Type /Catalog /Pages 2 0 R >>');
  objects.push(`<< /Type /Pages /Kids [${pageObjNums.map((n) => `${n} 0 R`).join(' ')}] /Count ${totalPages} >>`);
  objects.push('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>');
  objects.push('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold >>');

  pages.forEach((pageOps, idx) => {
    const contentObjNum = 6 + idx * 2;
    const stream = pageOps.join('\n');
    objects.push(
      `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${PAGE_W.toFixed(2)} ${PAGE_H.toFixed(2)}] /Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Contents ${contentObjNum} 0 R >>`
    );
    objects.push(`<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`);
  });

  let pdf = '%PDF-1.4\n';
  const offsets: number[] = [0];
  objects.forEach((obj, i) => {
    offsets.push(pdf.length);
    pdf += `${i + 1} 0 obj\n${obj}\nendobj\n`;
  });

  const xrefOffset = pdf.length;
  pdf += `xref\n0 ${objects.length + 1}\n`;
  pdf += '0000000000 65535 f \n';
  for (let i = 1; i <= objects.length; i++) {
    pdf += `${String(offsets[i]).padStart(10, '0')} 00000 n \n`;
  }
  pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF\n`;

  return toBase64(pdf);
}
