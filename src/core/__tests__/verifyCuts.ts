import { expect } from 'vitest';
import type { OptimizedSheet } from '../types';

// Replay each post-trim saw pass on a single currently available piece.
// Every finished panel must exist as a separate rectangle at the end.
export function verifyCuts(sheet: OptimizedSheet) {
  const eps = 1e-5;
  const equal = (a: number, b: number) => Math.abs(a - b) < eps;
  const stock = [[sheet.trimLeft, sheet.trimTop, sheet.sheetLength - sheet.trimRight, sheet.sheetWidth - sheet.trimBottom]];
  for (const cut of sheet.cuts) {
    if (!cut.stage) continue;
    const vertical = cut.orientation === 'vertical';
    const at = vertical ? cut.x1 : cut.y1;
    const index = stock.findIndex(([l, t, r, b]) => vertical
      ? equal(cut.x2, at) && equal(t, cut.y1) && equal(b, cut.y2) && at >= l - eps && at <= r + eps
      : equal(cut.y2, at) && equal(l, cut.x1) && equal(r, cut.x2) && at >= t - eps && at <= b + eps);
    expect(index, sheet.id + ' cut ' + cut.step).toBeGreaterThanOrEqual(0);
    const [[l, t, r, b]] = stock.splice(index, 1);
    const after = at + cut.kerf;
    if (vertical) {
      stock.push([l, t, at, b]);
      if (after < r) stock.push([after, t, r, b]);
    } else {
      stock.push([l, t, r, at]);
      if (after < b) stock.push([l, after, r, b]);
    }
  }
  for (const parts of [sheet.parts, ...(sheet.repeatedParts ?? [])]) {
    const cells = stock.slice();
    for (const p of parts) {
      const index = cells.findIndex(([l, t, r, b]) => equal(l, p.x) && equal(t, p.y) &&
        equal(r - l, p.width) && equal(b - t, p.height));
      expect(index, p.instanceId).toBeGreaterThanOrEqual(0);
      cells.splice(index, 1);
    }
  }
}
