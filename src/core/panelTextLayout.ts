interface PanelText {
  text: string;
  x: number;
  y: number;
  fontSize: number;
  rotated: boolean;
}

type TextBox = PanelText & { halfWidth: number; halfHeight: number };

export const PANEL_TEXT_FONT = 'Arial, sans-serif';

let measurementContext: CanvasRenderingContext2D | null | undefined;
const measuredWidths = new Map<string, number>();

function textWidth(text: string, fontSize: number) {
  let width = measuredWidths.get(text);
  if (width === undefined) {
    if (measurementContext === undefined && typeof document !== 'undefined') {
      measurementContext = document.createElement('canvas').getContext('2d');
      if (measurementContext) measurementContext.font = `100px ${PANEL_TEXT_FONT}`;
    }
    width = measurementContext ? measurementContext.measureText(text).width / 100 : [...text].length * 0.65;
    if (measuredWidths.size >= 1024) measuredWidths.clear();
    measuredWidths.set(text, width);
  }
  return width * fontSize;
}

export function placePanelText({
  x, y, width, height, label, horizontal, vertical, labelSize, dimensionSize, inset, rotateLabel, hideDimensions = true,
}: {
  x: number; y: number; width: number; height: number;
  label: string; horizontal: string; vertical: string;
  labelSize: number; dimensionSize: number; inset: number;
  rotateLabel: boolean; hideDimensions?: boolean;
}): PanelText[] {
  const box = (text: string, x: number, y: number, fontSize: number, rotated: boolean): TextBox => {
    const textExtent = textWidth(text, fontSize) / 2;
    const lineExtent = fontSize * 0.58;
    return { text, x, y, fontSize, rotated,
      halfWidth: rotated ? lineExtent : textExtent, halfHeight: rotated ? textExtent : lineExtent };
  };
  const fits = (t: TextBox) => t.x - t.halfWidth >= x + inset && t.x + t.halfWidth <= x + width - inset &&
    t.y - t.halfHeight >= y + inset && t.y + t.halfHeight <= y + height - inset;
  const overlaps = (a: TextBox, b: TextBox) =>
    Math.abs(a.x - b.x) < a.halfWidth + b.halfWidth + inset / 2 &&
    Math.abs(a.y - b.y) < a.halfHeight + b.halfHeight + inset / 2;
  const cx = x + width / 2;
  const cy = y + height / 2;
  const horizontalText = box(horizontal, cx, y + inset + dimensionSize * 0.62, dimensionSize, false);
  const verticalText = box(vertical, x + inset + dimensionSize * 0.62, cy, dimensionSize, true);
  const dimensions = [horizontalText, verticalText].filter(t => !hideDimensions || fits(t));
  const preferredRotation = rotateLabel && height > width;
  const orientations = rotateLabel ? [preferredRotation, !preferredRotation] : [false];
  const offsets = [[0, 0], [width / 6, 0], [0, height / 6], [width / 6, height / 6]];
  let best: TextBox[] | undefined;
  if (label) {
    for (const size of [labelSize, labelSize * 0.8]) {
      for (const rotated of orientations) {
        for (const [dx, dy] of offsets) {
          const main = box(label, cx + dx, cy + dy, size, rotated);
          if (!fits(main)) continue;
          const visible = [main];
          for (const dim of dimensions) {
            if (visible.every(t => !overlaps(t, dim))) visible.push(dim);
          }
          if (!best || visible.length > best.length) best = visible;
          if (visible.length === dimensions.length + 1) return visible;
        }
      }
      // Preserve a readable label at the configured size before trying a smaller one.
      if (best && hideDimensions) return best;
    }
  }
  if (!hideDimensions) return [...(best?.slice(0, 1) ?? []), ...dimensions];
  return best ?? dimensions.filter((dim, index) => !index || !overlaps(dimensions[0], dim));
}
