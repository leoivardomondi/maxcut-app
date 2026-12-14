/**
 * Pure TypeScript A4 PDF 1.4 vector generator for MaxCut "Job Layout" sheets.
 * Automatically attached to Odoo chatter alongside Job Summary whenever a job
 * contains >= 1 near-full single-panel board ("1 RECTANGLE" / "N RECTANGLES").
 */

import type { OptimizationResult } from './types';

export interface JobLayoutPdfInput {
  jobName: string;
  customerName?: string;
  orderName?: string;
  dateLabel?: string;
  sheets: OptimizationResult['sheets'];
}

const PAGE_W = 595.28; // A4 width in pt (210mm)
const PAGE_H = 841.89; // A4 height in pt (297mm)
const MARGIN_X = 34;
const MARGIN_TOP = 34;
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

function truncateText(text: string, maxChars: number): string {
  const clean = sanitizeAscii(text).trim();
  if (clean.length <= maxChars) return clean;
  return `${clean.slice(0, Math.max(1, maxChars - 2))}..`;
}

function toBase64(binary: string): string {
  if (typeof btoa === 'function') return btoa(binary);
  const g = globalThis as unknown as {
    Buffer?: { from: (s: string, enc: string) => { toString: (enc: string) => string } };
  };
  if (g.Buffer) return g.Buffer.from(binary, 'latin1').toString('base64');
  throw new Error('Base64 encoding is unavailable in this environment.');
}

function toMm(inches: number): number {
  return Math.round(inches * 25.4);
}

export function buildJobLayoutPdfBase64(input: JobLayoutPdfInput): string {
  const sheets = input.sheets;
  const totalPages = Math.max(1, sheets.length);
  const dateText = input.dateLabel || new Date().toLocaleDateString('en-GB');
  const pages: string[][] = [];

  for (let idx = 0; idx < totalPages; idx++) {
    const ops: string[] = [];
    pages.push(ops);
    const sheet = sheets[idx];

    const drawText = (text: string, x: number, yPos: number, size: number, bold = false, gray = 0.0) => {
      const font = bold ? '/F2' : '/F1';
      ops.push(
        `BT ${font} ${size.toFixed(1)} Tf ${gray.toFixed(2)} g 1 0 0 1 ${x.toFixed(2)} ${yPos.toFixed(2)} Tm (${pdfEscape(text)}) Tj ET`
      );
    };

    const drawCenteredText = (text: string, cx: number, yPos: number, size: number, bold = false, gray = 0.0) => {
      const clean = sanitizeAscii(text);
      const w = clean.length * size * (bold ? 0.54 : 0.50);
      drawText(clean, cx - w / 2, yPos, size, bold, gray);
    };

    const yTop = PAGE_H - MARGIN_TOP;

    // Header box
    const headerH = 44;
    ops.push(`0.80 w 0.00 G ${MARGIN_X.toFixed(2)} ${(yTop - headerH).toFixed(2)} ${CONTENT_W.toFixed(2)} ${headerH.toFixed(2)} re S`);
    ops.push(`0.60 w 0.00 G ${MARGIN_X.toFixed(2)} ${(yTop - 21).toFixed(2)} m ${(MARGIN_X + CONTENT_W).toFixed(2)} ${(yTop - 21).toFixed(2)} l S`);

    const title = `Job Layout - ${input.jobName || input.orderName || 'MaxCut Job'}`;
    drawCenteredText(truncateText(title, 76), PAGE_W / 2, yTop - 14.5, 11.5, true);

    if (!sheet) {
      drawCenteredText('No layouts available.', PAGE_W / 2, PAGE_H / 2, 11, false, 0.35);
    } else {
      const wastePct =
        sheet.totalSheetAreaSqIn > 0
          ? Math.max(0, 100 - (sheet.usedAreaSqIn / sheet.totalSheetAreaSqIn) * 100)
          : Math.max(0, 100 - (sheet.yieldPercent || 0));
      const sheetLenMm = toMm(sheet.sheetLength);
      const sheetWidMm = toMm(sheet.sheetWidth);
      const subLeft = `Layout ${idx + 1} of ${sheets.length} (x${sheet.repeatCount || 1}) - ${sheet.materialName} (${sheetLenMm} x ${sheetWidMm} mm)`;
      const subRight = `Panels: ${sheet.parts.length} | Wastage: ${wastePct.toFixed(2)}%`;

      drawText(truncateText(subLeft, 68), MARGIN_X + 8, yTop - 35.5, 8.8, true);
      const rightW = subRight.length * 8.8 * 0.51;
      drawText(subRight, MARGIN_X + CONTENT_W - 8 - rightW, yTop - 35.5, 8.8, false, 0.2);

      // Diagram viewport (portrait orientation: sheetWidth horizontal, sheetLength vertical — matching MaxCut printouts)
      const diagTop = yTop - headerH - 24;
      const diagBottom = 56;
      const availW = CONTENT_W - 36;
      const availH = diagTop - diagBottom - 20;
      const rawW = Math.max(1, sheet.sheetWidth);
      const rawH = Math.max(1, sheet.sheetLength);
      const scale = Math.min(availW / rawW, availH / rawH);
      const drawW = rawW * scale;
      const drawH = rawH * scale;
      const ox = MARGIN_X + (CONTENT_W - drawW) / 2;
      const oy = diagBottom + (availH - drawH) / 2;

      // Sheet background (soft warm yellow wastage fill + crisp black border)
      ops.push(`1.00 0.96 0.80 rg ${ox.toFixed(2)} ${oy.toFixed(2)} ${drawW.toFixed(2)} ${drawH.toFixed(2)} re f`);
      ops.push(`1.00 w 0.00 G ${ox.toFixed(2)} ${oy.toFixed(2)} ${drawW.toFixed(2)} ${drawH.toFixed(2)} re S`);

      // Sheet outer dimension labels
      drawCenteredText(`${sheetWidMm} mm`, ox + drawW / 2, oy + drawH + 6, 8.5, true, 0.15);
      drawText(`${sheetLenMm} mm`, Math.max(MARGIN_X, ox - 34), oy + drawH / 2, 8.0, true, 0.15);

      // Placed panels (mapped portrait: sheet.y -> horizontal, sheet.x -> vertical from top)
      for (const part of sheet.parts) {
        const px = ox + part.y * scale;
        const pw = part.height * scale;
        const ph = part.width * scale;
        const py = oy + drawH - (part.x + part.width) * scale;

        // White panel fill + black border
        ops.push(`1.00 1.00 1.00 rg ${px.toFixed(2)} ${py.toFixed(2)} ${pw.toFixed(2)} ${ph.toFixed(2)} re f`);
        ops.push(`0.85 w 0.00 G ${px.toFixed(2)} ${py.toFixed(2)} ${pw.toFixed(2)} ${ph.toFixed(2)} re S`);

        // Panel name & dimensions if large enough to read cleanly
        const dimLabel = `${toMm(part.width)} x ${toMm(part.height)}`;
        const cx = px + pw / 2;
        const cy = py + ph / 2;
        if (pw >= 42 && ph >= 24) {
          const maxChars = Math.max(6, Math.floor((pw - 6) / 4.4));
          const label = part.name?.trim() ? truncateText(part.name, maxChars) : `#${part.panelUniqueNumber || ''}`;
          drawCenteredText(label, cx, cy + 2, 7.5, true, 0.05);
          drawCenteredText(truncateText(dimLabel, maxChars), cx, cy - 8, 7.0, false, 0.25);
        } else if (pw >= 28 && ph >= 14) {
          drawCenteredText(truncateText(dimLabel, 12), cx, cy - 2.5, 6.2, false, 0.2);
        }
      }
    }

    // Footer
    const fy = 20;
    const pageLabel = `Page ${idx + 1} of ${totalPages}`;
    const labelX = PAGE_W - MARGIN_X - pageLabel.length * 4.3;
    drawText(dateText, MARGIN_X, fy, 8.5, false, 0.25);
    drawText(pageLabel, labelX, fy, 8.5, false, 0.25);
  }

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
