import type { PlacedPart } from './types';

type Region = { x: number; y: number; width: number; height: number };
type Split = { axis: 'x' | 'y'; at: number; count: number; ordered: PlacedPart[] };

const EPS = 1e-5;
const equal = (a: number, b: number) => Math.abs(a - b) <= EPS;

// Select among legal guillotine cuts of a completed drawing. These
// preferences are empirical. They never change the panel coordinates.
// X separates columns along the length, Y separates parallel rips.
export function stripSplit<T extends Split>(
  stock: Region, rect: Region, parts: PlacedPart[], options: T[], best: T, kerf: number, narrow: number,
  drawing: PlacedPart[],
): T {
  if (options.length <= 1) return best;
  const { x, y, width, height } = rect;
  const n = parts.length;
  const dx = x + width - Math.max(...parts.map(p => p.x + p.width));
  const dy = y + height - Math.max(...parts.map(p => p.y + p.height));
  const endX = options.find(s => s.axis === 'x' && s.count === n);
  const endY = options.find(s => s.axis === 'y' && s.count === n);
  const column = options.find(s => s.axis === 'x' && s.count > 0 && s.count < n);
  const band = options.find(s => s.axis === 'y' && s.count > 0 && s.count < n);
  const first = band?.ordered[0] ?? column?.ordered[0] ?? parts[0];
  const row = parts.every(p => equal(p.y, y) && equal(p.height, first.height));
  const stack = parts.every(p => equal(p.x, x));
  const sameWidth = parts.every(p => equal(p.width, first.width));
  const sameHeight = parts.every(p => equal(p.height, first.height));

  // Finish a tall panel against a blade-width sliver in the same pass.
  if (n === 1 && first.height > first.width && endX && dx < kerf - EPS) return endX;

  if (row && endX && endY) {
    // Separate families in a nearly full mixed strip.
    if (column && !sameWidth && dy < kerf - EPS && dx <= 2 * kerf + EPS) {
      const leading = column.ordered[0].width;
      const boundary = options.find(s => s.axis === 'x' && s.count > 0 && s.count < n &&
        s.ordered.every((p, i) => equal(p.width, leading) === (i < s.count)));
      if (boundary) return boundary;
    }
    // Split a narrow pair individually. Longer runs can share the rip.
    if (column && n === 2 && sameWidth && first.height <= narrow && dx <= narrow &&
      width < stock.width - EPS) return column;
    // Compare the area released by either outer cut. For thin strips
    // use the nominal gap even when the blade absorbs all of it.
    if (best.count === n) {
      const blade = first.height <= narrow ? 0 : kerf;
      return (dx - blade) * height > (dy - blade) * width + EPS ? endX : endY;
    }
  }

  // Release a full-width band before splitting a stepped return.
  if (!band && column && endX && endY && dx <= kerf + EPS && dy > kerf + EPS &&
    equal(width, stock.width)) return endY;

  // Keep the first complete stack as a column when a larger block
  // contains several stacks and a partial column beside them.
  if (column && column.count > 2 && best.axis === 'x' && best.count < n && best.count >= 2 * column.count &&
    column.ordered.slice(0, column.count).every(p => equal(p.x, x) && equal(p.width, column.at - x))) return column;

  if (!band) return best;
  if (endX && endY && dx > kerf + EPS && dy <= 2 * kerf + EPS) {
    // On a close-fitting return, trim to the leading width. Repeated
    // wide pieces ahead of a shorter one can be released individually.
    if (!column && equal(height, stock.height) && x > stock.x + EPS && band.count > 1) return endX;
    if (stack && !sameWidth && equal(first.width, width - dx)) {
      return equal(band.ordered[band.count].width, first.width) ? band : endX;
    }
  }
  if (stack && sameWidth && endX && endY && (x > stock.x + EPS || y > stock.y + EPS)) {
    if (dx <= kerf + EPS && sameHeight) return endX;
    // A uniform end stack following a regular run can be squared in
    // one pass. Keep the planner's shared crosscut in that case.
    if (sameHeight && best.axis === 'x' && best.count === n && equal(y, stock.y)) {
      const leading = drawing.filter(p => p.x < x - EPS && equal(p.y, y));
      if (leading.length && leading.every(p => equal(p.width, leading[0].width) &&
        equal(p.height, leading[0].height))) return endX;
    }
    const thin = first.height < narrow;
    // Split different depths independently. Long thin rips and thin
    // pieces with a large end gap also favor separate crosscuts.
    if (!sameHeight || (thin && (first.width >= stock.width * 0.95 || dx > first.width * 0.2)) ||
      (!thin && dy < kerf - EPS && dx > kerf + EPS)) return band;
  }
  if (!endX && endY && best.axis === 'y' && best.count === n) {
    const tail = options.find(s => s.axis === 'y' && s.count > 0 && n - s.count > 1 &&
      s.ordered.slice(0, s.count).every(p => equal(p.width, width)) &&
      s.ordered.slice(s.count).every(p => equal(p.y, s.at + kerf) && p.height <= narrow));
    if (tail) return tail;
  }
  if (equal(width, stock.width) && equal(height, stock.height) && band.count >= 2 && band.at - y <= narrow &&
    band.ordered.slice(0, band.count).every(p => equal(p.y, y) && equal(p.height, band.at - y)) &&
    band.ordered.slice(band.count).some(p => p.width > 0.85 * width)) return band;
  return best;
}
