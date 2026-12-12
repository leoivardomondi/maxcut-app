import type { EdgingMaterial, OptimizedSheet, PlacedPart } from './types';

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

const edgingPatterns = [[3, 3], [5, 2, 1, 2, 1, 2], [1, 1], [8, 3], [5, 2, 1, 2], [1, 4]];

export function edgingPattern(index: number, scale = 1): string {
  const slot = Math.max(0, index);
  const extraSpacing = Math.floor(slot / edgingPatterns.length) * 4;
  return edgingPatterns[slot % edgingPatterns.length]
    .map((length, i) => (length + (i % 2 ? extraSpacing : 0)) * scale).join(' ');
}

export function sheetEdgingIds(parts: PlacedPart[]): string[] {
  return [...new Set(parts.flatMap(part => Object.values(part.edging).filter((id): id is string => Boolean(id))))];
}

export function jobEdgingPatternMap(sheets: OptimizedSheet[], materials: EdgingMaterial[]) {
  const ids = new Set<string>();
  for (const sheet of sheets) {
    for (const parts of [sheet.parts, ...(sheet.repeatedParts ?? [])]) {
      for (const id of sheetEdgingIds(parts)) ids.add(id);
    }
  }
  const names = new Map(materials.map(material => [material.id, material.name]));
  const ordered = [...ids].sort((a, b) => (names.get(a) ?? a).localeCompare(names.get(b) ?? b) || a.localeCompare(b));
  return new Map(ordered.map((id, index) => [id, index]));
}
