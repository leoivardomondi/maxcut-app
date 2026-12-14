/**
 * Pure TypeScript A4 PDF 1.4 generator matching the exact MaxCut Reports -> "Job Summary" format.
 * Produces a crisp, multi-page A4 PDF (base64) with zero external dependencies so both
 * "Create Draft Quotation & Link" and "Send Job Summary" attach the authentic Job Summary PDF.
 */

export interface JobSummaryPdfSheetRow {
  materialName: string;
  hasGrain?: boolean;
  thicknessLabel?: string;
  sheetLengthLabel?: string;
  sheetWidthLabel?: string;
  sheetSizeLabel?: string;
  panels?: number;
  sheets: number;
  cutLengthLabel?: string;
  wastePercent: number;
  areaSqM?: number;
}

export interface JobSummaryPdfEdgingRow {
  name: string;
  thicknessLabel?: string;
  lengthLabel?: string;
  rollLengthLabel?: string;
  requiredMeters: number;
  roundedMeters: number;
}

export interface JobSummaryPdfInput {
  jobName: string;
  jobReference?: string;
  customerName?: string;
  dateRequired?: string;
  phone?: string;
  faxNo?: string;
  cell?: string;
  orderName?: string;
  dateLabel?: string;
  totalPanels: number;
  totalSheets: number;
  uniqueLayouts: number;
  overallWastePercent: number;
  jobCutLengthLabel?: string;
  sheets: JobSummaryPdfSheetRow[];
  edging: JobSummaryPdfEdgingRow[];
  totalGrooveLabel?: string;
  totalGrooveMeters?: number;
  totalGrooveCount?: number;
  totalHoleCount?: number;
}

const PAGE_W = 595.28; // A4 width in pt (210mm)
const PAGE_H = 841.89; // A4 height in pt (297mm)
const MARGIN_X = 34;
const MARGIN_TOP = 34;
const MARGIN_BOTTOM = 40;
const CONTENT_W = PAGE_W - MARGIN_X * 2;

function sanitizeAscii(text: string): string {
  return String(text || '')
    .replace(/[\u2013\u2014]/g, '-')
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/\u00D7/g, 'x')
    .replace(/\u00B7/g, '|')
    .replace(/\u00B2/g, '2')
    .replace(/[^\x20-\x7E]/g, ' ');
}

function pdfEscape(text: string): string {
  return sanitizeAscii(text)
    .replace(/\\/g, '\\\\')
    .replace(/\(/g, '\\(')
    .replace(/\)/g, '\\)');
}

function toBase64(binary: string): string {
  if (typeof btoa === 'function') return btoa(binary);
  const g = globalThis as unknown as {
    Buffer?: { from: (s: string, enc: string) => { toString: (enc: string) => string } };
  };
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
    gray = 0.0
  ) => {
    const font = bold ? '/F2' : '/F1';
    ops.push(
      `BT ${font} ${size.toFixed(1)} Tf ${gray.toFixed(2)} g 1 0 0 1 ${x.toFixed(2)} ${yPos.toFixed(2)} Tm (${pdfEscape(text)}) Tj ET`
    );
  };

  const drawCenteredText = (text: string, centerX: number, yPos: number, size: number, bold = false) => {
    const clean = sanitizeAscii(text);
    const approxWidth = clean.length * size * (bold ? 0.54 : 0.50);
    drawText(clean, Math.max(MARGIN_X, centerX - approxWidth / 2), yPos, size, bold, 0.0);
  };

  const strokeRect = (x: number, yBottom: number, w: number, h: number, lineWidth = 0.75) => {
    ops.push(
      `${lineWidth.toFixed(2)} w 0.00 G ${x.toFixed(2)} ${yBottom.toFixed(2)} ${w.toFixed(2)} ${h.toFixed(2)} re S`
    );
  };

  const drawHLine = (x1: number, x2: number, yPos: number, lineWidth = 0.75) => {
    ops.push(
      `${lineWidth.toFixed(2)} w 0.00 G ${x1.toFixed(2)} ${yPos.toFixed(2)} m ${x2.toFixed(2)} ${yPos.toFixed(2)} l S`
    );
  };

  const drawSectionBanner = (title: string, firstItemHeightPt: number) => {
    const bannerH = 20;
    ensureSpace(bannerH + 6 + firstItemHeightPt);
    strokeRect(MARGIN_X, y - bannerH, CONTENT_W, bannerH, 0.75);
    drawText(title, MARGIN_X + 6, y - 13.5, 10.5, true);
    y -= bannerH + 8;
  };

  startPage();

  // =========================================================================
  // 1. Authentic MaxCut "Job Summary - <JobCode>" Bordered Header Box
  // =========================================================================
  const leftLines: string[] = [
    `Client Name : ${input.customerName || ''}`,
    `Job Reference : ${input.jobReference || ''}`,
    `Date Required : ${input.dateRequired || ''}`,
    `Phone Number : ${input.phone || ''}`,
    `Fax Number : ${input.faxNo || ''}`,
    `Cell No : ${input.cell || ''}`,
  ];

  const rightLines: string[] = [
    `Optimized Sheets : ${input.totalSheets}`,
    `Total Panels : ${input.totalPanels}`,
    `Job Wastage : ${input.overallWastePercent.toFixed(2)} %`,
    `Job Cut Length : ${input.jobCutLengthLabel || '-'}`,
    `Unique Layouts : ${input.uniqueLayouts}`,
    `Materials : ${input.sheets.length + input.edging.length}`,
  ];
  if ((input.totalGrooveMeters ?? 0) > 0) {
    const mm = Math.round((input.totalGrooveMeters ?? 0) * 1000);
    rightLines.push(
      input.totalGrooveLabel
        ? `Total Grooving : ${input.totalGrooveLabel}`
        : `Total Grooving : ${mm} mm`
    );
  }
  if ((input.totalHoleCount ?? 0) > 0) {
    rightLines.push(`Total Holes : ${input.totalHoleCount}`);
  }

  const titleH = 22;
  const lineH = 12.5;
  const bodyRows = Math.max(leftLines.length, rightLines.length);
  const bodyH = bodyRows * lineH + 10;
  const headerH = titleH + bodyH;

  strokeRect(MARGIN_X, y - headerH, CONTENT_W, headerH, 0.8);
  drawHLine(MARGIN_X, MARGIN_X + CONTENT_W, y - titleH, 0.8);
  drawCenteredText(`Job Summary - ${input.jobName || input.orderName || 'MaxCut Job'}`, PAGE_W / 2, y - 15, 12.5, true);

  const leftX = MARGIN_X + 12;
  const rightX = MARGIN_X + CONTENT_W / 2 + 6;
  let rowY = y - titleH - 13;
  for (let i = 0; i < bodyRows; i++) {
    if (leftLines[i]) drawText(leftLines[i], leftX, rowY, 9.0, false);
    if (rightLines[i]) drawText(rightLines[i], rightX, rowY, 9.0, false);
    rowY -= lineH;
  }
  y -= headerH + 10;

  // =========================================================================
  // 2. Sheet Materials Section (Exact MaxCut Reports Format)
  // =========================================================================
  const sheetBlockH = 10 * 11.5 + 8;
  drawSectionBanner('Sheet Materials', input.sheets.length > 0 ? sheetBlockH : 0);

  for (const row of input.sheets) {
    const details: string[] = [
      `Has Grain : ${row.hasGrain ? 'Yes' : 'No'}`,
      ...(row.thicknessLabel ? [`Thickness : ${row.thicknessLabel}`] : []),
      ...(row.sheetLengthLabel ? [`Sheet Length : ${row.sheetLengthLabel}`] : []),
      ...(row.sheetWidthLabel ? [`Sheet Width : ${row.sheetWidthLabel}`] : []),
      ...(!row.sheetLengthLabel && row.sheetSizeLabel ? [`Sheet Size : ${row.sheetSizeLabel}`] : []),
      ...(row.panels !== undefined ? [`Material Panels : ${row.panels}`] : []),
      `Sheets : ${row.sheets}`,
      ...(row.cutLengthLabel ? [`Material Cut Length : ${row.cutLengthLabel}`] : []),
      `Material Wastage : ${row.wastePercent.toFixed(2)} %`,
      ...(row.areaSqM !== undefined ? [`Area : ${row.areaSqM.toFixed(3)} m2`] : []),
    ];
    const blockH = (details.length + 1) * 11.5 + 8;
    ensureSpace(blockH);
    drawText(row.materialName, MARGIN_X + 12, y - 10, 9.2, true);
    let dy = y - 22;
    for (const line of details) {
      drawText(line, MARGIN_X + 22, dy, 8.8, false);
      dy -= 11.5;
    }
    y -= blockH;
  }

  // =========================================================================
  // 3. Edging Materials Section (Exact MaxCut Reports Format)
  // =========================================================================
  if (input.edging.length > 0) {
    const edgingBlockH = 4 * 11.5 + 8;
    drawSectionBanner('Edging Materials', edgingBlockH);
    for (const ed of input.edging) {
      const details: string[] = [
        ...(ed.thicknessLabel ? [`Thickness : ${ed.thicknessLabel}`] : []),
        `Length : ${ed.lengthLabel || `${Math.round(ed.requiredMeters * 1000)} mm`} (${ed.requiredMeters.toFixed(2)} m)`,
        ...(ed.rollLengthLabel ? [`Roll Length : ${ed.rollLengthLabel}`] : []),
      ];
      const blockH = (details.length + 1) * 11.5 + 8;
      ensureSpace(blockH);
      drawText(ed.name, MARGIN_X + 12, y - 10, 9.2, true);
      let dy = y - 22;
      for (const line of details) {
        drawText(line, MARGIN_X + 22, dy, 8.8, false);
        dy -= 11.5;
      }
      y -= blockH;
    }
  }

  // =========================================================================
  // 4. Page Footers (Page X of Y)
  // =========================================================================
  const totalPages = pages.length;
  pages.forEach((pageOps, idx) => {
    const fy = 20;
    const pageLabel = `Page ${idx + 1} of ${totalPages}`;
    const labelX = PAGE_W - MARGIN_X - pageLabel.length * 4.3;
    pageOps.push(
      `BT /F1 8.5 Tf 0.25 g 1 0 0 1 ${MARGIN_X.toFixed(2)} ${fy.toFixed(2)} Tm (${pdfEscape(input.dateLabel || new Date().toLocaleDateString('en-GB'))}) Tj ET`
    );
    pageOps.push(
      `BT /F1 8.5 Tf 0.25 g 1 0 0 1 ${labelX.toFixed(2)} ${fy.toFixed(2)} Tm (${pdfEscape(pageLabel)}) Tj ET`
    );
  });

  // Assemble PDF 1.4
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
