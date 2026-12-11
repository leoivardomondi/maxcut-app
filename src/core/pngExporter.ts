import { OptimizedSheet, OptimizationSettings, UnitSystem } from './types';
import { formatDimension } from './units';

/**
 * Renders an OptimizedSheet to a crisp, high-resolution PNG Blob via HTML5 Canvas.
 */
export async function renderSheetToPngBlob(
  sheet: OptimizedSheet,
  unit: UnitSystem,
  settings?: OptimizationSettings
): Promise<Blob> {
  const widthPx = 1800;
  const aspect = sheet.sheetWidth / Math.max(1, sheet.sheetLength);
  const marginPx = 110;
  const drawW = widthPx - marginPx * 2;
  const drawH = Math.round(drawW * aspect);
  const heightPx = drawH + marginPx * 2 + 60;

  const canvas = document.createElement('canvas');
  canvas.width = widthPx;
  canvas.height = heightPx;
  const ctx = canvas.getContext('2d')!;

  const lf = settings?.lineFillSettings;
  const scale = drawW / Math.max(1, sheet.sheetLength);

  // White background
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, widthPx, heightPx);

  // Header
  ctx.fillStyle = '#111111';
  ctx.font = 'bold 26px "Segoe UI", sans-serif';
  ctx.fillText(
    `${sheet.materialName} (${formatDimension(sheet.sheetLength, unit, true)} × ${formatDimension(sheet.sheetWidth, unit, true)}) · ×${sheet.repeatCount}`,
    marginPx,
    46
  );
  ctx.font = '18px "Segoe UI", sans-serif';
  ctx.fillStyle = '#444444';
  ctx.fillText(
    `Yield: ${sheet.yieldPercent.toFixed(1)}% · Waste: ${sheet.wastePercent.toFixed(1)}% · Parts: ${sheet.parts.length} · Cuts: ${sheet.cuts.length}`,
    marginPx,
    76
  );

  const ox = marginPx;
  const oy = marginPx;

  // Sheet rectangle
  ctx.fillStyle = lf?.screenSheetFillColor || '#ffc000';
  ctx.fillRect(ox, oy, drawW, drawH);
  ctx.strokeStyle = lf?.screenSheetLineColor || '#000000';
  ctx.lineWidth = 3;
  ctx.strokeRect(ox, oy, drawW, drawH);

  // Panels
  sheet.parts.forEach((p, idx) => {
    const px = ox + p.x * scale;
    const py = oy + p.y * scale;
    const pw = p.width * scale;
    const ph = p.height * scale;

    ctx.fillStyle = lf?.screenPanelFillColor || '#d2691e';
    ctx.fillRect(px, py, pw, ph);
    ctx.strokeStyle = lf?.screenPanelLineColor || '#000000';
    ctx.lineWidth = 2;
    ctx.strokeRect(px, py, pw, ph);

    // Grooves
    if (lf?.screenDisplayGrooveLines !== false && p.groovesList) {
      ctx.fillStyle = lf?.screenGrooveLineColor || '#16a34a';
      for (const g of p.groovesList) {
        const isHoriz = g.edge === 'length1' || g.edge === 'length2';
        if (isHoriz) {
          const gy =
            g.edge === 'length1' ? py + g.edgeOffset * scale : py + ph - (g.edgeOffset + g.width) * scale;
          ctx.fillRect(px, gy, pw, Math.max(3, g.width * scale));
        } else {
          const gx =
            g.edge === 'width1' ? px + g.edgeOffset * scale : px + pw - (g.edgeOffset + g.width) * scale;
          ctx.fillRect(gx, py, Math.max(3, g.width * scale), ph);
        }
      }
    }

    // Holes
    if (lf?.screenDisplayHoles !== false && p.holesList) {
      ctx.strokeStyle = lf?.screenHoleLineColor || '#7c3aed';
      ctx.lineWidth = 2;
      for (const h of p.holesList) {
        const hx =
          h.edge === 'width1' ? px + h.yPos * scale : h.edge === 'width2' ? px + pw - h.yPos * scale : px + h.xPos * scale;
        const hy =
          h.edge === 'length1' ? py + h.yPos * scale : h.edge === 'length2' ? py + ph - h.yPos * scale : py + h.xPos * scale;
        ctx.beginPath();
        ctx.arc(hx, hy, Math.max(4, (h.diameter / 2) * scale), 0, Math.PI * 2);
        ctx.stroke();
      }
    }

    // Label
    ctx.fillStyle = '#000000';
    ctx.font = 'bold 18px "Segoe UI", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const lbl = `#${idx + 1} ${p.name}`;
    if (pw > 65 && ph > 35) {
      ctx.fillText(lbl.slice(0, 24), px + pw / 2, py + ph / 2 - 10);
      ctx.font = '14px "Segoe UI", sans-serif';
      ctx.fillText(
        `${formatDimension(p.cutLength, unit)} × ${formatDimension(p.cutWidth, unit)}`,
        px + pw / 2,
        py + ph / 2 + 12
      );
    }
  });

  // Cut lines
  if (lf?.screenDisplayCutLines !== false) {
    ctx.strokeStyle = lf?.screenCutLineColor || '#0284c7';
    ctx.lineWidth = 2;
    ctx.setLineDash([10, 6]);
    for (const c of sheet.cuts) {
      ctx.beginPath();
      ctx.moveTo(ox + c.x1 * scale, oy + c.y1 * scale);
      ctx.lineTo(ox + c.x2 * scale, oy + c.y2 * scale);
      ctx.stroke();
    }
    ctx.setLineDash([]);
  }

  return new Promise<Blob>((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (blob) resolve(blob);
      else reject(new Error('Failed to render PNG canvas'));
    }, 'image/png');
  });
}
