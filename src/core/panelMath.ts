import {
  ComputedPanelDimensions,
  EdgingMaterial,
  PanelItem,
} from './types';

/**
 * Computes both Finished Size and Cut Size (Size On Sheet) for a panel item, accounting for
 * MaxCut's "Subtract Edging Thickness from Panel Cut Size" setting as well as
 * Long Expansion and Short Expansion.
 */
export function computePanelDimensions(
  panel: Pick<
    PanelItem,
    'length' | 'width' | 'edging' | 'longExpansion' | 'shortExpansion' | 'includeEdgingThicknessOverride'
  >,
  edgingMap: Record<string, EdgingMaterial>,
  subtractEdgingFromCutSize: boolean
): ComputedPanelDimensions {
  const effectiveSubtract =
    panel.includeEdgingThicknessOverride === 'include'
      ? true
      : panel.includeEdgingThicknessOverride === 'exclude'
        ? false
        : subtractEdgingFromCutSize;

  const tL1 = panel.edging.length1 ? edgingMap[panel.edging.length1]?.thickness ?? 0 : 0;
  const tL2 = panel.edging.length2 ? edgingMap[panel.edging.length2]?.thickness ?? 0 : 0;
  const tW1 = panel.edging.width1 ? edgingMap[panel.edging.width1]?.thickness ?? 0 : 0;
  const tW2 = panel.edging.width2 ? edgingMap[panel.edging.width2]?.thickness ?? 0 : 0;

  const longExp = panel.longExpansion ?? 0;
  const shortExp = panel.shortExpansion ?? 0;

  // Width1 & Width2 are on the ends of the Length dimension
  const deductLength = tW1 + tW2;
  // Length1 & Length2 are on the sides of the Width dimension
  const deductWidth = tL1 + tL2;

  if (effectiveSubtract) {
    // User inputs FINISHED dimensions; saw cuts smaller by edging thickness, plus any expansion
    const finishedLength = panel.length;
    const finishedWidth = panel.width;
    const cutLength = Math.max(0, finishedLength - deductLength + longExp);
    const cutWidth = Math.max(0, finishedWidth - deductWidth + shortExp);
    return {
      finishedLength,
      finishedWidth,
      cutLength,
      cutWidth,
      deductLength,
      deductWidth,
    };
  } else {
    // User inputs CUT dimensions; finished size grows by edging thickness (rough expansion does not change finished size)
    const cutLength = Math.max(0, panel.length + longExp);
    const cutWidth = Math.max(0, panel.width + shortExp);
    const finishedLength = Math.max(0, panel.length + deductLength);
    const finishedWidth = Math.max(0, panel.width + deductWidth);
    return {
      finishedLength,
      finishedWidth,
      cutLength,
      cutWidth,
      deductLength,
      deductWidth,
    };
  }
}

/**
 * Calculates total linear feet of edging required per EdgingMaterial ID across all enabled panels.
 */
export function calculateEdgingTotals(
  panels: PanelItem[],
  edgingMaterials: EdgingMaterial[],
  subtractEdgingFromCutSize: boolean
): Record<
  string,
  {
    edgingId: string;
    name: string;
    rawFeet: number;
    withWastageFeet: number;
    totalCost: number;
  }
> {
  const edgingMap: Record<string, EdgingMaterial> = {};
  for (const e of edgingMaterials) {
    edgingMap[e.id] = e;
  }

  const rawInchesByEdging: Record<string, number> = {};

  for (const panel of panels) {
    if (!panel.enabled || panel.quantity <= 0) continue;
    const dims = computePanelDimensions(panel, edgingMap, subtractEdgingFromCutSize);
    const edgeLen = Math.max(0, dims.cutLength - (panel.longExpansion ?? 0));
    const edgeWid = Math.max(0, dims.cutWidth - (panel.shortExpansion ?? 0));

    const addEdge = (edgingId: string | undefined, inchesPerPiece: number) => {
      if (!edgingId || !edgingMap[edgingId]) return;
      rawInchesByEdging[edgingId] =
        (rawInchesByEdging[edgingId] ?? 0) + inchesPerPiece * panel.quantity;
    };

    addEdge(panel.edging.length1, edgeLen);
    addEdge(panel.edging.length2, edgeLen);
    addEdge(panel.edging.width1, edgeWid);
    addEdge(panel.edging.width2, edgeWid);
  }

  const result: Record<
    string,
    {
      edgingId: string;
      name: string;
      rawFeet: number;
      withWastageFeet: number;
      totalCost: number;
    }
  > = {};

  for (const [edgingId, totalInches] of Object.entries(rawInchesByEdging)) {
    const mat = edgingMap[edgingId];
    if (!mat) continue;
    const rawFeet = totalInches / 12;
    const withWastageFeet = rawFeet * (1 + (mat.wastagePercent || 0) / 100);
    const totalCost = withWastageFeet * mat.costPerFoot;
    result[edgingId] = {
      edgingId,
      name: mat.name,
      rawFeet,
      withWastageFeet,
      totalCost,
    };
  }

  return result;
}
