import type { PlacedPart } from './types';

// Sheet coordinates: length runs along X before a clockwise quarter turn.
export function layoutEdges(part: PlacedPart) {
  const { x, y, width, height, rotated, edging } = part;
  const right = x + width;
  const bottom = y + height;
  return [
    { id: rotated ? edging.length2 : edging.width1, x1: x, y1: y, x2: x, y2: bottom },
    { id: rotated ? edging.width1 : edging.length1, x1: x, y1: y, x2: right, y2: y },
    { id: rotated ? edging.length1 : edging.width2, x1: right, y1: y, x2: right, y2: bottom },
    { id: rotated ? edging.width2 : edging.length2, x1: x, y1: bottom, x2: right, y2: bottom },
  ];
}

const edgingPatterns = [[4, 3], [1, 3], [6, 2, 1, 2, 1, 2], [9, 3, 3, 3]];

export function edgingPattern(index: number, scale = 1): string {
  return edgingPatterns[index % edgingPatterns.length].map(length => length * scale).join(' ');
}
