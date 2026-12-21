import { calculateEdgingTotals, computePanelDimensions } from './panelMath';
import { consolidateRuns } from './normalRuns';
import { orderRuns } from './normalReport';
import { alignedRuns, endStrips, firstColumnRow, gridWithEndStack, repeatRow } from './normalStrips';
import { stripSplit } from './normalCutOrder';
import { layoutEdges } from './layoutEdging';
import { completeGrid, completeMixedGrid, denseGrids, horizontalBands, NormalVariants, optimizeBatch,
  improveRepeatedRow, orderNormalLayouts, refinePatterns, repeatFilledRow, repeatLongPairs, repeatUniformGrid } from './normalPatterns';
import { normalizeSheetTurns } from './optimizationMethod';
import { boardPatternPrices, hasBoardPatternSolver, MIN_PATTERN_SEARCH_PARTS, repeatBoardPatterns, selectBoardPatterns, selectStripItems, type BoardPattern } from './boardPatternSelection';
import {
  CutLine,
  EdgingMaterial,
  GrainMatchGroupDef,
  LayoutGroupingOptions,
  OffcutRect,
  OptimizationEngine,
  OptimizationMode,
  OptimizationResult,
  OptimizationSettings,
  OptimizedSheet,
  PanelItem,
  PanelRotationMode,
  PlacedPart,
  SheetMaterial,
  WastagePlacement,
} from './types';

interface CompositeSubPart {
  req: PartRequest;
  relX: number;
  relY: number;
  w: number;
  h: number;
  rotated: boolean;
}

interface PartRequest {
  instanceId: string;
  panelId: string;
  partIndex: number;
  panelUniqueNumber: number;
  name: string;
  groupTag: string;
  materialId: string;
  finishedLength: number;
  finishedWidth: number;
  cutLength: number;
  cutWidth: number;
  grain: PanelItem['grain'];
  rotationMode?: PanelRotationMode;
  grainMatchGroup?: string;
  grainMatchPosition?: string;
  edging: PanelItem['edging'];
  longExpansion?: number;
  shortExpansion?: number;
  holes?: PanelItem['holes'];
  holesList?: PanelItem['holesList'];
  grooving?: PanelItem['grooving'];
  groovesList?: PanelItem['groovesList'];
  notes?: string;
  canRotate: boolean;
  orientations: { w: number; h: number; rotated: boolean }[];
  compositeParts?: CompositeSubPart[];
  geomId?: number;
}

interface FreeNode {
  x: number;
  y: number;
  w: number;
  h: number;
  stage: number;
  preferredSplit: 'horizontal' | 'vertical' | 'any';
  mainRemainder?: boolean;
}

type PlacementRule = 'legacy' | 'ordered' | 'strip_fit' | 'ordered_short_side' | 'ordered_long_side' | 'short_side' | 'area_fit';

const EPS = 1e-5;

function findSideStrip(rect: FreeNode, parts: PartRequest[], kerf: number): Set<PartRequest> | undefined {
  const fits = (part: PartRequest) => {
    const { w, h } = part.orientations[0];
    return w <= rect.w + EPS && h <= rect.h + EPS;
  };
  const first = parts.find(fits);
  if (!first) return;
  const { w, h } = first.orientations[0];
  const sameSize = (part: PartRequest) => {
    const size = part.orientations[0];
    return Math.abs(size.w - w) <= EPS && Math.abs(size.h - h) <= EPS;
  };
  const rowCount = Math.min(parts.filter(sameSize).length, Math.floor((rect.h + kerf + EPS) / (h + kerf)));
  if (rowCount * (h + kerf) - kerf >= rect.h / 2) return;

  // A sparse crosscut row can break up the whole remainder. Try putting a
  // near-full strip beside that row and leaving its tail intact instead.
  const families = new Map<string, PartRequest[]>();
  for (const part of parts) {
    if (!fits(part) || sameSize(part)) continue;
    const size = part.orientations[0];
    if (size.h + kerf + h > rect.h + EPS) continue;
    const key = `${size.w}:${size.h}`;
    const family = families.get(key);
    if (family) family.push(part);
    else families.set(key, [part]);
  }
  let bestFill = rect.w * 0.8;
  let best: PartRequest[] | undefined;
  for (const family of families.values()) {
    const step = family[0].orientations[0].w + kerf;
    const count = Math.min(family.length, Math.floor((rect.w + kerf + EPS) / step));
    const fill = count * step - kerf;
    if (count > 1 && fill > bestFill) {
      bestFill = fill;
      best = family.slice(0, count);
    }
  }
  return best && new Set(best);
}

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function getAllowedOrientations(
  cutLength: number,
  cutWidth: number,
  grain: PanelItem['grain'],
  materialHasGrain: boolean,
  rotationMode?: PanelRotationMode
): { w: number; h: number; rotated: boolean }[] {
  const both = () =>
    Math.abs(cutLength - cutWidth) < EPS
      ? [{ w: cutLength, h: cutWidth, rotated: false }]
      : [
          { w: cutLength, h: cutWidth, rotated: false },
          { w: cutWidth, h: cutLength, rotated: true },
        ];

  if (rotationMode === 'always_allow') return both();
  if (rotationMode === 'never_rotate') return [{ w: cutLength, h: cutWidth, rotated: false }];
  if (rotationMode === 'force_rotated') return [{ w: cutWidth, h: cutLength, rotated: true }];

  // This rule follows the current material, not the grain value cached on the
  // panel when it was imported or when its material previously had no grain.
  if (rotationMode === 'allow_when_no_grain') {
    return !materialHasGrain ? both() : grain === 'width'
      ? [{ w: cutWidth, h: cutLength, rotated: true }]
      : [{ w: cutLength, h: cutWidth, rotated: false }];
  }

  if (!materialHasGrain || grain === 'none') {
    return both();
  }
  if (grain === 'length') {
    return [{ w: cutLength, h: cutWidth, rotated: false }];
  }
  return [{ w: cutWidth, h: cutLength, rotated: true }];
}

function buildPartGroupingKey(p: PlacedPart, lg?: LayoutGroupingOptions): string {
  const g = lg || { size: true, grooving: true, holes: true, edging: true, labeling: true };
  const segs: string[] = [];
  if (g.labeling) segs.push(`label:${JSON.stringify([p.name, p.groupTag])}`);
  if (g.size) segs.push(`sz:${p.width.toFixed(3)}x${p.height.toFixed(3)}`);
  segs.push(`pos:${p.x.toFixed(3)},${p.y.toFixed(3)}`);
  if (g.edging) segs.push(`e:${JSON.stringify(layoutEdges(p).map(edge => edge.id ?? ''))}`);
  if (g.grooving) {
    segs.push(`g:${p.grooving?.enabled ? 1 : 0}:${p.groovesList?.length || 0}`);
  }
  if (g.holes) {
    segs.push(`h:${p.holes?.enabled ? 1 : 0}:${p.holesList?.length || 0}`);
  }
  return segs.join(';');
}

function computeSheetSignature(
  sheetLength: number,
  sheetWidth: number,
  placedParts: PlacedPart[],
  layoutGrouping?: LayoutGroupingOptions
): string {
  return [
    `${sheetLength.toFixed(3)}x${sheetWidth.toFixed(3)}`,
    ...placedParts.map((p) => buildPartGroupingKey(p, layoutGrouping)).sort(),
  ].join('|');
}

function cuttingSizeKey(part: Pick<PlacedPart, 'cutLength' | 'cutWidth'>): string {
  return `${part.cutLength.toFixed(6)}x${part.cutWidth.toFixed(6)}`;
}

function numberLayoutParts(parts: PlacedPart[], first?: PlacedPart): PlacedPart[] {
  const symbols = new Map<string, number>();
  if (first) symbols.set(cuttingSizeKey(first), 1);
  return parts.map(part => {
    const key = cuttingSizeKey(part);
    if (!symbols.has(key)) symbols.set(key, symbols.size + 1);
    return { ...part, panelUniqueNumber: symbols.get(key)! };
  });
}

function parsePositionCode(code?: string): { strip: number; slot: number } {
  if (!code) return { strip: 1, slot: 0 };
  const m = code.trim().toUpperCase().match(/^(\d+)([A-Z])$/);
  if (!m) return { strip: 1, slot: 0 };
  return { strip: parseInt(m[1], 10) || 1, slot: m[2].charCodeAt(0) - 65 };
}

/**
 * Combines panels in the same Grain Match Group into an atomic 2D composite block
 * laid out by Strip (1, 2...) and Position (A, B...) with saw kerf between members.
 */
function buildGrainMatchComposites(
  reqs: PartRequest[],
  material: SheetMaterial,
  grainMatchGroups: GrainMatchGroupDef[]
): PartRequest[] {
  const grouped = new Map<string, PartRequest[]>();
  const standalone: PartRequest[] = [];

  for (const r of reqs) {
    if (r.grainMatchGroup && r.grainMatchGroup.trim()) {
      const key = r.grainMatchGroup.trim();
      const arr = grouped.get(key) || [];
      arr.push(r);
      grouped.set(key, arr);
    } else {
      standalone.push(r);
    }
  }

  if (grouped.size === 0) return reqs;

  const usableW = material.length - material.trimLeft - material.trimRight;
  const usableH = material.width - material.trimTop - material.trimBottom;
  const kerf = Math.max(0, material.kerf);
  const composites: PartRequest[] = [];

  for (const [groupName, members] of grouped.entries()) {
    if (members.length <= 1) {
      standalone.push(...members);
      continue;
    }

    // Group members by strip number
    const strips = new Map<number, PartRequest[]>();
    members.forEach((m, idx) => {
      const pos = m.grainMatchPosition ? parsePositionCode(m.grainMatchPosition) : { strip: 1, slot: idx };
      const arr = strips.get(pos.strip) || [];
      arr.push(m);
      strips.set(pos.strip, arr);
    });

    const sortedStripNums = Array.from(strips.keys()).sort((a, b) => a - b);
    const alongWidth = grainMatchGroups.find((g) => g.name === groupName)?.stripOrientation === 'along_width';
    const subParts: CompositeSubPart[] = [];
    let curY = 0;
    let totalW = 0;

    for (const sNum of sortedStripNums) {
      const stripMembers = strips
        .get(sNum)!
        .sort((a, b) => parsePositionCode(a.grainMatchPosition).slot - parsePositionCode(b.grainMatchPosition).slot);
      let curX = 0;
      let stripH = 0;
      for (const m of stripMembers) {
        const ori = m.orientations[0];
        subParts.push({
          req: m,
          relX: alongWidth ? curY : curX,
          relY: alongWidth ? curX : curY,
          w: ori.w,
          h: ori.h,
          rotated: ori.rotated,
        });
        curX += (alongWidth ? ori.h : ori.w) + kerf;
        stripH = Math.max(stripH, alongWidth ? ori.w : ori.h);
      }
      const stripW = Math.max(0, curX - kerf);
      totalW = Math.max(totalW, stripW);
      curY += stripH + kerf;
    }
    let totalH = Math.max(0, curY - kerf);
    if (alongWidth) [totalW, totalH] = [totalH, totalW];

    // If composite fits on the trimmed sheet, pack atomically; else fall back to individual parts
    if (totalW <= usableW + EPS && totalH <= usableH + EPS) {
      const first = members[0];
      composites.push({
        ...first,
        instanceId: `gmblock-${groupName}-${first.instanceId}`,
        name: `GrainMatch:${groupName}`,
        cutLength: totalW,
        cutWidth: totalH,
        finishedLength: totalW,
        finishedWidth: totalH,
        canRotate: false,
        orientations: [{ w: totalW, h: totalH, rotated: false }],
        compositeParts: subParts,
      });
    } else {
      standalone.push(...members);
    }
  }

  return [...composites, ...standalone];
}

function packMaterialSingleStrategy(
  partsInput: PartRequest[],
  material: SheetMaterial,
  mode: OptimizationMode,
  minReusableOffcutDim: number,
  wastagePlacement: WastagePlacement = 'maximize',
  maxStages = 6,
  layoutGrouping?: LayoutGroupingOptions,
  sheetDimsOverride?: { length: number; width: number; subSizeLabel?: string },
  splitRule: 'max_area' | 'min_area' | 'shorter_leftover' | 'longer_leftover' = 'max_area',
  placementRule: PlacementRule = 'legacy',
  sheetLimit = Infinity,
  offcutStrategy?: 'strips' | 'mixed',
  skipSignature = false
): OptimizedSheet[] {
  const sheetLength = sheetDimsOverride?.length ?? material.length;
  const sheetWidth = sheetDimsOverride?.width ?? material.width;
  const usableX = material.trimLeft;
  const usableY = material.trimTop;
  const usableW = sheetLength - material.trimLeft - material.trimRight;
  const usableH = sheetWidth - material.trimTop - material.trimBottom;
  const kerf = Math.max(0, material.kerf);

  const isOrderedRule =
    placementRule === 'ordered' ||
    placementRule === 'ordered_short_side' ||
    placementRule === 'ordered_long_side';
  const isShortSideRule = placementRule === 'short_side' || placementRule === 'ordered_short_side';
  const isLongSideRule = placementRule === 'ordered_long_side';
  const isAreaFitRule = placementRule === 'area_fit';
  const isLegacyScoreRule = !isShortSideRule && !isLongSideRule && !isAreaFitRule;

  let maxGeomId = -1;
  for (let i = 0; i < partsInput.length; i++) {
    const gid = partsInput[i].geomId;
    if (gid !== undefined && gid > maxGeomId) maxGeomId = gid;
  }
  const seenGeomStamp = maxGeomId >= 0 ? new Int32Array((maxGeomId + 1) * 2) : null;
  let scanStamp = 0;

  const remaining = [...partsInput];
  const rawSheets: OptimizedSheet[] = [];
  let sheetCounter = 1;

  while (remaining.length > 0 && rawSheets.length < sheetLimit) {
    const placedParts: PlacedPart[] = [];
    const cuts: CutLine[] = [];
    const offcuts: OffcutRect[] = [];
    let cutStep = 1;

    if (material.trimTop > EPS) {
      cuts.push({
        step: cutStep++,
        x1: 0,
        y1: material.trimTop,
        x2: sheetLength,
        y2: material.trimTop,
        orientation: 'horizontal',
        kerf,
        stage: 0,
        label: 'Trim Top',
      });
    }
    if (material.trimBottom > EPS) {
      cuts.push({
        step: cutStep++,
        x1: 0,
        y1: sheetWidth - material.trimBottom,
        x2: sheetLength,
        y2: sheetWidth - material.trimBottom,
        orientation: 'horizontal',
        kerf,
        stage: 0,
        label: 'Trim Bottom',
      });
    }
    if (material.trimLeft > EPS) {
      cuts.push({
        step: cutStep++,
        x1: material.trimLeft,
        y1: material.trimTop,
        x2: material.trimLeft,
        y2: sheetWidth - material.trimBottom,
        orientation: 'vertical',
        kerf,
        stage: 0,
        label: 'Trim Left',
      });
    }
    if (material.trimRight > EPS) {
      cuts.push({
        step: cutStep++,
        x1: sheetLength - material.trimRight,
        y1: material.trimTop,
        x2: sheetLength - material.trimRight,
        y2: sheetWidth - material.trimBottom,
        orientation: 'vertical',
        kerf,
        stage: 0,
        label: 'Trim Right',
      });
    }

    const initialSplit: FreeNode['preferredSplit'] =
      mode === 'length_first'
        ? 'horizontal'
        : mode === 'width_first'
          ? 'vertical'
          : wastagePlacement === 'group_bottom'
            ? 'horizontal'
            : 'any';

    const freeRects: FreeNode[] = [
      {
        x: usableX,
        y: usableY,
        w: usableW,
        h: usableH,
        stage: 1,
        preferredSplit: initialSplit,
        mainRemainder: true,
      },
    ];

    let placedAnyOnThisSheet = false;
    let lastPlacedPanelId: string | null = null;

    while (freeRects.length > 0 && remaining.length > 0) {
      const rect = freeRects.shift()!;
      if (rect.w <= EPS || rect.h <= EPS) continue;

      if (offcutStrategy === 'mixed' && mode === 'width_first' &&
        rect.stage === 1 && rect.preferredSplit === 'vertical') {
        const strip = findSideStrip(rect, remaining, kerf);
        if (strip) {
          remaining.sort((a, b) => Number(strip.has(b)) - Number(strip.has(a)));
          rect.preferredSplit = 'horizontal';
          rect.stage++;
        }
      }

      let bestPartIdx = -1;
      let bestOrientation: { w: number; h: number; rotated: boolean } | null = null;
      let bestScore = -Infinity;
      const currentStamp = seenGeomStamp ? ++scanStamp : 0;

      for (let i = 0; i < remaining.length; i++) {
        const candidate = remaining[i];
        const isSamePanel = isLegacyScoreRule && candidate.panelId === lastPlacedPanelId;
        if (seenGeomStamp && candidate.geomId !== undefined) {
          const slot = (candidate.geomId << 1) | (isSamePanel ? 1 : 0);
          if (seenGeomStamp[slot] === currentStamp) continue;
          seenGeomStamp[slot] = currentStamp;
        }
        const oris = candidate.orientations;
        for (let oi = 0; oi < oris.length; oi++) {
          const ori = oris[oi];
          if (ori.w <= rect.w + EPS && ori.h <= rect.h + EPS) {
            // Keep using the final strip for parallel cuts. A panel that
            // doesn't span it would require another turn to finish.
            if (rect.stage >= maxStages && (
              (rect.preferredSplit === 'vertical' && rect.h - ori.h > EPS) ||
              (rect.preferredSplit === 'horizontal' && rect.w - ori.w > EPS)
            )) continue;
            let score: number;
            if (isShortSideRule) {
              const remainingWidth = rect.w - ori.w;
              const remainingHeight = rect.h - ori.h;
              score =
                -Math.min(remainingWidth, remainingHeight) -
                Math.max(remainingWidth, remainingHeight) * 0.001;
            } else if (isLongSideRule) {
              const remainingWidth = rect.w - ori.w;
              const remainingHeight = rect.h - ori.h;
              score =
                -Math.max(remainingWidth, remainingHeight) -
                Math.min(remainingWidth, remainingHeight) * 0.001;
            } else if (isAreaFitRule) {
              const remainingWidth = rect.w - ori.w;
              const remainingHeight = rect.h - ori.h;
              score = ori.w * ori.h - Math.min(remainingWidth, remainingHeight) * 0.001;
            } else {
              const exactHeightMatch = Math.abs(ori.h - rect.h) < EPS ? 5000 : 0;
              const exactWidthMatch = Math.abs(ori.w - rect.w) < EPS ? 5000 : 0;
              const areaScore = ori.w * ori.h;
              let modeBonus = 0;
              if (wastagePlacement === 'group_bottom') {
                // Favor wide parts that pack tightly along top strips so bottom remnant stays full-width
                modeBonus = ori.w * 25 - ori.h * 2;
              } else if (rect.preferredSplit === 'horizontal') {
                modeBonus = ori.h * 20 + ori.w * 5;
              } else if (rect.preferredSplit === 'vertical') {
                modeBonus = ori.w * 20 + ori.h * 5;
              }
              const samePanelBonus = isSamePanel ? 150 : 0;
              score = exactHeightMatch + exactWidthMatch + areaScore + modeBonus + samePanelBonus;
            }
            if (score > bestScore) {
              bestScore = score;
              bestPartIdx = i;
              bestOrientation = ori;
            }
          }
        }
        // Ordered passes must actually follow their input priority. Merely shuffling
        // the list before scanning for the same maximum score only changes ties.
        // Start strips in priority order, but search all orientations for
        // a flush continuation before cutting into a narrower piece.
        if ((isOrderedRule || (placementRule === 'strip_fit' && rect.mainRemainder)) && bestPartIdx !== -1) break;
      }

      if (bestPartIdx === -1 || !bestOrientation) {
        if (rect.w > 0.25 && rect.h > 0.25) {
          offcuts.push({
            x: rect.x,
            y: rect.y,
            width: rect.w,
            height: rect.h,
            isReusable:
              rect.w >= minReusableOffcutDim - EPS &&
              rect.h >= minReusableOffcutDim - EPS,
          });
        }
        continue;
      }

      const [chosen] = remaining.splice(bestPartIdx, 1);
      placedAnyOnThisSheet = true;
      lastPlacedPanelId = chosen.panelId;

      const pw = Math.min(rect.w, bestOrientation.w);
      const ph = Math.min(rect.h, bestOrientation.h);

      if (chosen.compositeParts && chosen.compositeParts.length > 0) {
        for (const sub of chosen.compositeParts) {
          placedParts.push({
            instanceId: sub.req.instanceId,
            panelId: sub.req.panelId,
            partIndex: sub.req.partIndex,
            panelUniqueNumber: sub.req.panelUniqueNumber,
            name: sub.req.name,
            groupTag: sub.req.groupTag,
            x: rect.x + sub.relX,
            y: rect.y + sub.relY,
            width: sub.w,
            height: sub.h,
            rotated: sub.rotated,
            finishedLength: sub.req.finishedLength,
            finishedWidth: sub.req.finishedWidth,
            cutLength: sub.req.cutLength,
            cutWidth: sub.req.cutWidth,
            grain: sub.req.grain,
            grainMatchGroup: sub.req.grainMatchGroup,
            grainMatchPosition: sub.req.grainMatchPosition,
            edging: sub.req.edging,
            longExpansion: sub.req.longExpansion,
            shortExpansion: sub.req.shortExpansion,
            holes: sub.req.holes,
            holesList: sub.req.holesList,
            grooving: sub.req.grooving,
            groovesList: sub.req.groovesList,
            notes: sub.req.notes,
          });
        }
      } else {
        placedParts.push({
          instanceId: chosen.instanceId,
          panelId: chosen.panelId,
          partIndex: chosen.partIndex,
          panelUniqueNumber: chosen.panelUniqueNumber,
          name: chosen.name,
          groupTag: chosen.groupTag,
          x: rect.x,
          y: rect.y,
          width: pw,
          height: ph,
          rotated: bestOrientation.rotated,
          finishedLength: chosen.finishedLength,
          finishedWidth: chosen.finishedWidth,
          cutLength: chosen.cutLength,
          cutWidth: chosen.cutWidth,
          grain: chosen.grain,
          grainMatchGroup: chosen.grainMatchGroup,
          grainMatchPosition: chosen.grainMatchPosition,
          edging: chosen.edging,
          longExpansion: chosen.longExpansion,
          shortExpansion: chosen.shortExpansion,
          holes: chosen.holes,
          holesList: chosen.holesList,
          grooving: chosen.grooving,
          groovesList: chosen.groovesList,
          notes: chosen.notes,
        });
      }

      const remW = rect.w - pw;
      const remH = rect.h - ph;

      // Crosscut the final narrow strip at full width. Ripping a thin sliver
      // off its entire length would also shrink the stock below this panel.
      if (offcutStrategy && rect.mainRemainder) {
        const narrow = Math.max(minReusableOffcutDim, kerf);
        if (rect.preferredSplit === 'horizontal' && remH < narrow) {
          rect.preferredSplit = 'vertical';
          rect.stage++;
        } else if (rect.preferredSplit === 'vertical' && remW < narrow) {
          rect.preferredSplit = 'horizontal';
          rect.stage++;
        }
      }

      let splitHorizontally = true;
      if (rect.preferredSplit === 'horizontal') {
        splitHorizontally = true;
      } else if (rect.preferredSplit === 'vertical') {
        splitHorizontally = false;
      } else if (wastagePlacement === 'group_bottom' && rect.stage === 1) {
        splitHorizontally = true;
      } else {
        if (remH <= EPS) {
          splitHorizontally = false;
        } else if (remW <= EPS) {
          splitHorizontally = true;
        } else if (splitRule === 'shorter_leftover') {
          splitHorizontally = remW <= remH;
        } else if (splitRule === 'longer_leftover') {
          splitHorizontally = remW > remH;
        } else if (splitRule === 'min_area') {
          const horizMinArea = Math.min((remW - kerf) * ph, rect.w * (remH - kerf));
          const vertMinArea = Math.min(pw * (remH - kerf), (remW - kerf) * rect.h);
          splitHorizontally = horizMinArea <= vertMinArea;
        } else {
          const horizMaxArea = Math.max((remW - kerf) * ph, rect.w * (remH - kerf));
          const vertMaxArea = Math.max(pw * (remH - kerf), (remW - kerf) * rect.h);
          splitHorizontally = horizMaxArea >= vertMaxArea;
        }
      }

      const canSubdivideNextStage = rect.stage < maxStages;

      if (splitHorizontally) {
        if (remH > EPS) {
          cuts.push({
            step: cutStep++,
            x1: rect.x,
            y1: rect.y + ph,
            x2: rect.x + rect.w,
            y2: rect.y + ph,
            orientation: 'horizontal',
            kerf,
            stage: rect.stage,
            label: `Rip @ ${(rect.y + ph).toFixed(2)}"`,
          });
        }

        if (remW > EPS) {
          cuts.push({
            step: cutStep++,
            x1: rect.x + pw,
            y1: rect.y,
            x2: rect.x + pw,
            y2: rect.y + ph,
            orientation: 'vertical',
            kerf,
            stage: rect.stage + 1,
            label: `Crosscut @ ${(rect.x + pw).toFixed(2)}"`,
          });
        }

        const bottomH = remH - kerf;
        const rightW = remW - kerf;

        if (bottomH > EPS) {
          freeRects.unshift({
            x: rect.x,
            y: rect.y + ph + kerf,
            w: rect.w,
            h: bottomH,
            stage: rect.stage,
            preferredSplit: rect.preferredSplit,
            mainRemainder: rect.mainRemainder,
          });
        }

        if (rightW > EPS && canSubdivideNextStage) {
          freeRects.unshift({
            x: rect.x + pw + kerf,
            y: rect.y,
            w: rightW,
            h: ph,
            stage: rect.stage + 1,
            preferredSplit: rect.preferredSplit === 'any' ? 'any' : 'vertical',
          });
        } else if (rightW > 0.25 && ph > 0.25) {
          offcuts.push({
            x: rect.x + pw + kerf,
            y: rect.y,
            width: rightW,
            height: ph,
            isReusable: rightW >= minReusableOffcutDim - EPS && ph >= minReusableOffcutDim - EPS,
          });
        }
      } else {
        if (remW > EPS) {
          cuts.push({
            step: cutStep++,
            x1: rect.x + pw,
            y1: rect.y,
            x2: rect.x + pw,
            y2: rect.y + rect.h,
            orientation: 'vertical',
            kerf,
            stage: rect.stage,
            label: `Crosscut @ ${(rect.x + pw).toFixed(2)}"`,
          });
        }

        if (remH > EPS) {
          cuts.push({
            step: cutStep++,
            x1: rect.x,
            y1: rect.y + ph,
            x2: rect.x + pw,
            y2: rect.y + ph,
            orientation: 'horizontal',
            kerf,
            stage: rect.stage + 1,
            label: `Rip @ ${(rect.y + ph).toFixed(2)}"`,
          });
        }

        const rightW = remW - kerf;
        const bottomH = remH - kerf;

        if (rightW > EPS) {
          freeRects.unshift({
            x: rect.x + pw + kerf,
            y: rect.y,
            w: rightW,
            h: rect.h,
            stage: rect.stage,
            preferredSplit: rect.preferredSplit,
            mainRemainder: rect.mainRemainder,
          });
        }

        if (bottomH > EPS && canSubdivideNextStage) {
          freeRects.unshift({
            x: rect.x,
            y: rect.y + ph + kerf,
            w: pw,
            h: bottomH,
            stage: rect.stage + 1,
            preferredSplit: rect.preferredSplit === 'any' ? 'any' : 'horizontal',
          });
        } else if (pw > 0.25 && bottomH > 0.25) {
          offcuts.push({
            x: rect.x,
            y: rect.y + ph + kerf,
            width: pw,
            height: bottomH,
            isReusable: pw >= minReusableOffcutDim - EPS && bottomH >= minReusableOffcutDim - EPS,
          });
        }
      }
    }

    for (const leftover of freeRects) {
      if (leftover.w > 0.25 && leftover.h > 0.25) {
        offcuts.push({
          x: leftover.x,
          y: leftover.y,
          width: leftover.w,
          height: leftover.h,
          isReusable:
            leftover.w >= minReusableOffcutDim - EPS &&
            leftover.h >= minReusableOffcutDim - EPS,
        });
      }
    }

    if (!placedAnyOnThisSheet) break;

    cuts.forEach((c, idx) => {
      c.step = idx + 1;
    });

    const usedAreaSqIn = placedParts.reduce((acc, p) => acc + p.width * p.height, 0);
    const totalSheetAreaSqIn = sheetLength * sheetWidth;
    const yieldPercent =
      totalSheetAreaSqIn > 0 ? (usedAreaSqIn / totalSheetAreaSqIn) * 100 : 0;
    const wastePercent = Math.max(0, 100 - yieldPercent);

    const signature = skipSignature
      ? ''
      : computeSheetSignature(sheetLength, sheetWidth, placedParts, layoutGrouping);

    rawSheets.push({
      id: `${material.id}-sheet-${sheetCounter++}`,
      materialId: material.id,
      materialName: material.name,
      subSizeLabel: sheetDimsOverride?.subSizeLabel,
      sheetLength,
      sheetWidth,
      kerf: material.kerf,
      trimTop: material.trimTop,
      trimBottom: material.trimBottom,
      trimLeft: material.trimLeft,
      trimRight: material.trimRight,
      parts: placedParts,
      cuts,
      offcuts,
      usedAreaSqIn,
      totalSheetAreaSqIn,
      yieldPercent,
      wastePercent,
      repeatCount: 1,
      signature,
    });
  }

  return rawSheets;
}

function largestOffcut(sheet: OptimizedSheet): number {
  return sheet.offcuts.reduce((largest, offcut) => Math.max(largest, offcut.width * offcut.height), 0);
}

type CutRegion = Omit<OffcutRect, 'isReusable'>;
type CutPreference = { axis: 'x' | 'y'; at: number }[] | 'shortest' | 'maximize';

function rebuildGuillotineCuts(sheet: OptimizedSheet, parts: PlacedPart[], settings: OptimizationSettings,
  preferred: CutPreference = []) {
  const cuts = sheet.cuts.filter(cut => cut.stage === 0);
  const offcuts: OffcutRect[] = [];
  const kerf = sheet.kerf;
  let remainingAttempts = 2000;
  const reusable = (rect: CutRegion) => rect.width >= settings.minReusableOffcutDimension - EPS &&
    rect.height >= (settings.minReusableOffcutWidth ?? settings.minReusableOffcutDimension) - EPS;

  function optionsFor(rect: CutRegion, inside: PlacedPart[]) {
    return (['x', 'y'] as const).flatMap(axis => {
      const vertical = axis === 'x';
      const size = vertical ? 'width' : 'height';
      const across = vertical ? 'height' : 'width';
      const start = rect[axis];
      const end = start + rect[size];
      const ordered = [...inside].sort((a, b) => a[axis] - b[axis]);
      let edge = start;
      const options: { axis: 'x' | 'y'; at: number; count: number; waste: number }[] = [];
      for (const [count, part] of ordered.entries()) {
        if ((count > 0 || part[axis] > start + EPS) && part[axis] - kerf >= edge - EPS) {
          const at = count === 0 ? Math.max(start, part[axis] - kerf) : edge;
          options.push({ axis, at, count, waste: count === 0 ? (at - start) * rect[across] : 0 });
        }
        edge = Math.max(edge, part[axis] + part[size]);
      }
      if (edge < end - EPS) options.push({
        axis, at: edge, count: inside.length, waste: Math.max(0, end - edge - kerf) * rect[across],
      });
      return options.map(option => ({ ...option, ordered, size, start, end }));
    });
  }
  type Split = ReturnType<typeof optionsFor>[number];
  const complete = (rect: CutRegion, inside: PlacedPart[]) => inside.length === 1 &&
    Math.abs(inside[0].width - rect.width) <= EPS && Math.abs(inside[0].height - rect.height) <= EPS;

  // The region determines its contents because no cut can cross a panel.
  // For strip candidates compare travel alone. On a completed batch keep
  // the largest reusable rectangle in each region, then price extra cuts
  // and changes of direction. These setup allowances are empirical.
  type Plan = { cost: number; remnant: number; split?: Split };
  const plans = typeof preferred === 'string' ? new Map<string, Plan>() : undefined;
  const maximize = preferred === 'maximize';
  let followStrips = maximize;
  function solve(rect: CutRegion, inside: PlacedPart[]): Plan {
    if (!inside.length) return { cost: 0, remnant: maximize && reusable(rect) ? rect.width * rect.height : 0 };
    if (complete(rect, inside)) return { cost: 0, remnant: 0 };
    const key = [rect.x, rect.y, rect.width, rect.height].join();
    const known = plans!.get(key);
    if (known) return known;
    let best: Plan = { cost: Infinity, remnant: 0 };
    for (const split of optionsFor(rect, inside)) {
      if (--remainingAttempts < 0) break;
      const { axis, at, count, ordered, size, start, end } = split;
      const first = solve({ ...rect, [size]: at - start }, ordered.slice(0, count));
      const second = solve({ ...rect, [axis]: at + kerf, [size]: Math.max(0, end - at - kerf) }, ordered.slice(count));
      if (!Number.isFinite(first.cost + second.cost)) continue;
      const remnant = Math.max(first.remnant, second.remnant);
      const turns = Number(first.split !== undefined && first.split.axis !== axis) +
        Number(second.split !== undefined && second.split.axis !== axis);
      const setup = maximize ? sheet.sheetWidth / 2 + turns * kerf * 2 : 0;
      const cost = first.cost + second.cost + (axis === 'x' ? rect.height : rect.width) + setup;
      if (remnant > best.remnant + EPS ||
        (Math.abs(remnant - best.remnant) <= EPS && cost < best.cost - EPS)) best = { cost, remnant, split };
    }
    plans!.set(key, best);
    return best;
  }

  function divide(rect: CutRegion, inside: PlacedPart[], priorAxis?: 'x' | 'y', priorStage = 0): boolean {
    if (--remainingAttempts < 0) return false;
    if (!inside.length) {
      if (rect.width > 0.25 && rect.height > 0.25) offcuts.push({ ...rect, isReusable: reusable(rect) });
      return true;
    }
    if (complete(rect, inside)) return true;
    let splits: Split[];
    if (typeof preferred === 'string') {
      const { split } = solve(rect, inside);
      if (!split) return false;
      splits = [followStrips
        ? stripSplit(usable, rect, inside, optionsFor(rect, inside), split, kerf,
          settings.minReusableOffcutWidth ?? settings.minReusableOffcutDimension, parts)
        : split];
    } else splits = optionsFor(rect, inside).sort((a, b) => {
      const rank = (split: { axis: 'x' | 'y'; at: number }) => {
        const index = preferred.findIndex(cut => cut.axis === split.axis && Math.abs(cut.at - split.at) <= EPS);
        return index < 0 ? preferred.length : index;
      };
      return rank(a) - rank(b) || b.waste - a.waste;
    });

    for (const { axis, at, count, ordered, size, start, end } of splits) {
      if (remainingAttempts < 0) break;
      const before = { ...rect, [size]: at - start };
      const after = { ...rect, [axis]: at + kerf, [size]: Math.max(0, end - at - kerf) };
      const cutCount = cuts.length;
      const offcutCount = offcuts.length;
      const vertical = axis === 'x';
      const stage = priorStage + (axis === priorAxis ? 0 : 1);
      cuts.push({
        step: cutCount + 1, stage, kerf,
        x1: vertical ? at : rect.x, x2: vertical ? at : rect.x + rect.width,
        y1: vertical ? rect.y : at, y2: vertical ? rect.y + rect.height : at,
        orientation: vertical ? 'vertical' : 'horizontal',
        label: vertical ? 'Crosscut' : 'Rip',
      });
      if (divide(before, ordered.slice(0, count), axis, stage) &&
        divide(after, ordered.slice(count), axis, stage)) return true;
      cuts.length = cutCount;
      offcuts.length = offcutCount;
    }
    return false;
  }

  const usable = {
    x: sheet.trimLeft, y: sheet.trimTop,
    width: sheet.sheetLength - sheet.trimLeft - sheet.trimRight,
    height: sheet.sheetWidth - sheet.trimTop - sheet.trimBottom,
  };
  if (maximize) {
    // The two orders share the same subproblems. Only emit a second tree
    // when strip order would sacrifice a protected remnant or fails to fit.
    const plan = solve(usable, parts);
    if (!plan.split && !complete(usable, parts)) return;
    const minimum = Math.max(plan.remnant, largestReusableArea(sheet.offcuts));
    const trims = cuts.length, budget = remainingAttempts;
    if (divide(usable, parts) &&
      (settings.preferNormalStripCuts || largestReusableArea(offcuts) + EPS >= minimum)) return { cuts, offcuts };
    followStrips = false;
    cuts.length = trims;
    offcuts.length = 0;
    remainingAttempts = budget;
    if (divide(usable, parts) && largestReusableArea(offcuts) + EPS >= minimum) return { cuts, offcuts };
    return;
  }
  return divide(usable, parts) ? { cuts, offcuts } : undefined;
}

export function compactStripUpward(sheet: OptimizedSheet, settings: OptimizationSettings): OptimizedSheet {
  const lanes = new Map<string, PlacedPart[]>();
  for (const part of sheet.parts) {
    const key = `${part.y.toFixed(6)}:${part.height.toFixed(6)}`;
    const row = lanes.get(key);
    if (row) row.push(part);
    else lanes.set(key, [part]);
  }
  let current = sheet;
  for (const lane of lanes.values()) {
    if (lane.length < 2) continue;
    const sorted = [...lane].sort((a, b) => a.x - b.x);
    const first = sorted[0];
    const last = sorted[sorted.length - 1];
    if (first.height > (settings.minReusableOffcutWidth ?? settings.minReusableOffcutDimension) + EPS) continue;
    // A part overlapping the strip's width makes a physical boundary.
    const blockers = current.parts.filter(part => !lane.some(member => member.instanceId === part.instanceId) &&
      part.y < first.y + first.height + sheet.kerf - EPS &&
      part.y + part.height + sheet.kerf > first.y + EPS);
    if (blockers.some(part => part.x < last.x + last.width + sheet.kerf - EPS &&
      part.x + part.width + sheet.kerf > first.x + EPS)) continue;

    let edge = first.x;
    const positions = new Map<string, number>();
    for (const part of sorted) {
      positions.set(part.instanceId, edge);
      edge += part.width + sheet.kerf;
    }
    if (edge >= last.x + last.width + sheet.kerf - EPS) continue;
    const parts = current.parts.map(part => {
      const x = positions.get(part.instanceId);
      return x === undefined ? part : { ...part, x };
    });
    const geometry = rebuildGuillotineCuts(current, parts, settings);
    if (!geometry) continue;
    const largest = (offcuts: OffcutRect[]) => offcuts.reduce((max, offcut) =>
      offcut.isReusable ? Math.max(max, offcut.width * offcut.height) : max, 0);
    if (largest(geometry.offcuts) < largest(current.offcuts) - EPS) continue;
    const before = current.offcuts.reduce((max, offcut) =>
      offcut.y <= first.y + EPS && offcut.y + offcut.height >= first.y + first.height - EPS &&
      offcut.x >= first.x - EPS ? Math.max(max, offcut.width) : max, 0);
    if (!geometry.offcuts.some(offcut => offcut.x >= edge - EPS &&
      offcut.y <= first.y + EPS && offcut.y + offcut.height >= first.y + first.height - EPS &&
      offcut.width > before + EPS)) continue;
    const signature = [
      `${sheet.sheetLength.toFixed(3)}x${sheet.sheetWidth.toFixed(3)}`,
      ...parts.map(part => buildPartGroupingKey(part, settings.layoutGrouping)).sort(),
    ].join('|');
    current = { ...current, ...geometry, parts, signature };
  }
  return current;
}

function fullestFirst(a: OptimizedSheet, b: OptimizedSheet): number {
  const difference = b.yieldPercent - a.yieldPercent;
  return Math.abs(difference) > EPS ? difference : largestOffcut(a) - largestOffcut(b);
}

function largestReusableArea(rects: OffcutRect[]) {
  return rects.reduce((max, r) => r.isReusable ? Math.max(max, r.width * r.height) : max, 0);
}

function rebuildColumnLayout(sheet: OptimizedSheet, parts: PlacedPart[], settings: OptimizationSettings,
  preferred: CutPreference = [], minimumOffcut = largestReusableArea(sheet.offcuts)) {
  if (parts.some(p => p.x < sheet.trimLeft - EPS || p.x + p.width > sheet.sheetLength - sheet.trimRight + EPS ||
    p.y < sheet.trimTop - EPS || p.y + p.height > sheet.sheetWidth - sheet.trimBottom + EPS)) return;
  const geometry = rebuildGuillotineCuts(sheet, parts, settings, preferred);
  if (!geometry) return;
  if (largestReusableArea(geometry.offcuts) + EPS < minimumOffcut) return;
  const usedAreaSqIn = parts.reduce((sum, p) => sum + p.width * p.height, 0);
  const yieldPercent = usedAreaSqIn / sheet.totalSheetAreaSqIn * 100;
  const signature = computeSheetSignature(sheet.sheetLength, sheet.sheetWidth, parts, settings.layoutGrouping);
  return { ...sheet, ...geometry, parts, signature, usedAreaSqIn, yieldPercent, wastePercent: 100 - yieldPercent };
}

// Use the slack at the ends of repeated columns to fill earlier boards.
// Exchange whole batches so the copies of a layout remain interchangeable.
function balanceRepeatedColumns(sheets: OptimizedSheet[], settings: OptimizationSettings) {
  const groups = new Map<string, OptimizedSheet[]>();
  for (const sheet of [...sheets].sort(fullestFirst)) {
    if (!groups.has(sheet.signature)) groups.set(sheet.signature, []);
    groups.get(sheet.signature)!.push(sheet);
  }
  const batches = [...groups.values()].filter(group => group.length > 1).map(group => ({
    group,
    sizes: [...new Map(group[0].parts.map(p => [`${p.width}x${p.height}`, p])).values()],
  }));
  const replacements = new Map<OptimizedSheet, OptimizedSheet>();
  const matches = (p: PlacedPart, target: PlacedPart) =>
    Math.abs(p.width - target.width) < EPS && Math.abs(p.height - target.height) < EPS;

  function exchange(group: OptimizedSheet[], target: PlacedPart, incoming: PlacedPart[]) {
    let index = 0;
    const result: OptimizedSheet[] = [];
    for (const sheet of group) {
      const slots = sheet.parts.filter(p => matches(p, target));
      const parts = sheet.parts.map(p => {
        if (matches(p, target)) return { ...incoming[index++], x: p.x, y: p.y };
        const above = slots.filter(slot => Math.abs(slot.x - p.x) < EPS &&
          Math.abs(slot.width - p.width) < EPS && slot.y < p.y);
        return above.length ? { ...p, y: p.y + above.length * (incoming[0].height - target.height) } : p;
      });
      const updated = rebuildColumnLayout(sheet, parts, settings);
      if (!updated || (result.length && result[0].signature !== updated.signature)) return;
      result.push(updated);
    }
    return result;
  }

  for (const [i, { group: earlier, sizes }] of batches.entries()) {
    if (replacements.has(earlier[0])) continue;
    nextPair: for (const { group: later, sizes: laterSizes } of batches.slice(i + 1)) {
      if (replacements.has(later[0])) continue;
      for (const a of sizes) for (const b of laterSizes) {
        if (Math.abs(a.width - b.width) >= EPS || b.height <= a.height + EPS) continue;
        const small = earlier.flatMap(s => s.parts.filter(p => matches(p, a)));
        const large = later.flatMap(s => s.parts.filter(p => matches(p, b)));
        if (small.length !== large.length) continue;
        const first = exchange(earlier, a, large);
        if (!first) continue;
        const second = exchange(later, b, small);
        if (!second) continue;
        earlier.forEach((s, j) => replacements.set(s, first[j]));
        later.forEach((s, j) => replacements.set(s, second[j]));
        break nextPair;
      }
    }
  }
  return sheets.map(sheet => replacements.get(sheet) ?? sheet);
}

// Fill the last column of a strip without breaking up repeated layouts.
// Two substitutions can fit where increasing either panel alone cannot.
function fillEndColumns(sheets: OptimizedSheet[], settings: OptimizationSettings) {
  const counts = new Map<string, number>();
  for (const s of sheets) counts.set(s.signature, (counts.get(s.signature) ?? 0) + 1);
  const singles = [...sheets].sort(fullestFirst).filter(s => counts.get(s.signature) === 1);
  const changed = new Map<OptimizedSheet, OptimizedSheet>();
  for (const [i, sheet] of singles.entries()) {
    if (changed.has(sheet)) continue;
    const end = Math.max(...sheet.parts.map(p => p.x));
    const tail = sheet.parts.filter(p => Math.abs(p.x - end) < EPS).sort((a, b) => a.y - b.y);
    if (end <= sheet.trimLeft + EPS) continue;
    // For paired pieces next to a divided strip, try matching its seam
    // with a mirrored stack, keeping the widest pieces together in the middle.
    if (tail.length >= 4 && tail.length % 2 === 0) {
      const sorted = [...tail].sort((a, b) => a.width - b.width || a.height - b.height);
      if (sorted.some((p, j) => j % 2 && cuttingSizeKey(p) !== cuttingSizeKey(sorted[j - 1]))) continue;
      const half = tail.length / 2;
      const order = [...sorted.filter((_, j) => j % 2 === 0), ...sorted.filter((_, j) => j % 2).reverse()];
      let y = tail[0].y;
      const stack = order.map(p => {
        const placed = { ...p, y };
        y += p.height + sheet.kerf;
        return placed;
      });
      const seams = sheet.parts.filter(p => Math.abs(p.x + p.width + sheet.kerf - end) < EPS)
        .map(p => p.y).filter(at => at > tail[0].y + EPS && at < y - EPS);
      const distance = (at: number) => Math.min(...seams.map(seam => Math.abs(at - seam)));
      if (distance(stack[half].y) + EPS < distance(tail[half].y)) {
        const updated = rebuildColumnLayout(sheet, [...sheet.parts.filter(p => !tail.includes(p)), ...stack], settings);
        if (updated) changed.set(sheet, updated);
      }
      continue;
    }
    if (tail.length !== 2) continue;
    const [top, bottom] = tail;
    if (Math.abs(top.y + top.height + sheet.kerf - bottom.y) > EPS) continue;
    const room = sheet.sheetWidth - sheet.trimBottom - top.y - sheet.kerf;
    const donors = singles.slice(i + 1, i + 33).filter(s => !changed.has(s));
    const alternatives = (slot: PlacedPart) => donors.flatMap(source => source.parts
      .filter(p => Math.abs(p.width - slot.width) < EPS && Math.abs(p.height - slot.height) > EPS)
      .map(p => ({ source, p }))).slice(0, 32);
    const lower = alternatives(bottom);
    let best = top.width * top.height + bottom.width * bottom.height;
    let plan: Map<OptimizedSheet, OptimizedSheet> | undefined;
    for (const a of alternatives(top)) for (const b of lower) {
      const area = a.p.width * a.p.height + b.p.width * b.p.height;
      if (a.source === b.source || area <= best + EPS || a.p.height + b.p.height > room + EPS) continue;
      const replace = (source: OptimizedSheet, old: PlacedPart, next: PlacedPart) =>
        rebuildColumnLayout(source, source.parts.map(p => p === old ? { ...next, x: old.x, y: old.y } :
          Math.abs(p.x - old.x) < EPS && p.y > old.y ? { ...p, y: p.y + next.height - old.height } : p), settings);
      const first = replace(a.source, a.p, top);
      if (!first) continue;
      const second = replace(b.source, b.p, bottom);
      if (!second) continue;
      const packed = rebuildColumnLayout(sheet, sheet.parts.map(p => p === top ? { ...a.p, x: end, y: top.y } :
        p === bottom ? { ...b.p, x: end, y: top.y + a.p.height + sheet.kerf } : p), settings);
      if (!packed) continue;
      best = area;
      plan = new Map([[sheet, packed], [a.source, first], [b.source, second]]);
    }
    plan?.forEach((value, key) => changed.set(key, value));
  }
  return sheets.map(s => changed.get(s) ?? s);
}

// Place matching stacks on opposite sides of a single tall piece.
// Retain each stack's internal cut positions and number across each row.
function centerBetweenStacks(parts: PlacedPart[], kerf: number) {
  const columns = new Map<number, PlacedPart[]>();
  for (const part of parts) {
    if (!columns.has(part.x)) columns.set(part.x, []);
    columns.get(part.x)!.push(part);
  }
  if (columns.size !== 3) return parts;
  const stacks = [...columns.values()].map(col => col.sort((a, b) => a.y - b.y))
    .sort((a, b) => b.length - a.length);
  const [left, right, center] = stacks;
  if (left.length < 2 || center.length !== 1 || left.length !== right.length ||
    left.some((p, i) => cuttingSizeKey(p) !== cuttingSizeKey(right[i]) ||
      Math.abs(p.y - right[i].y) > EPS || Math.abs(p.width - left[0].width) > EPS) ||
    Math.abs(center[0].y - left[0].y) > EPS || center[0].height < left[0].height) return parts;
  const x = Math.min(...columns.keys());
  const middle = x + left[0].width + kerf;
  return [...left.map(p => ({ ...p, x })), { ...center[0], x: middle },
    ...right.map(p => ({ ...p, x: middle + center[0].width + kerf }))]
    .sort((a, b) => a.y - b.y || a.x - b.x);
}

// Two boards with long rips can share one simple two-panel layout if the
// remaining bands stack intact on the other board. Preserve within-band
// placement and reject any change that consumes a reusable remnant.
function pairLongRips(sheets: OptimizedSheet[], settings: OptimizationSettings) {
  const counts = new Map<string, number>();
  const sizes = new Map<string, number>();
  for (const sheet of sheets) {
    counts.set(sheet.signature, (counts.get(sheet.signature) ?? 0) + 1);
    for (const key of new Set(sheet.parts.map(cuttingSizeKey))) sizes.set(key, (sizes.get(key) ?? 0) + 1);
  }
  const options = sheets.flatMap(sheet => {
    if (sheet.parts.length < 3) return [];
    const width = sheet.sheetLength - sheet.trimLeft - sheet.trimRight;
    const height = sheet.sheetWidth - sheet.trimTop - sheet.trimBottom;
    const bands = horizontalBands(sheet);
    return bands.flatMap(band => {
      const [part] = band.parts;
      if (band.parts.length !== 1 || part.width < width * 0.9 || part.height < height * 0.4) return [];
      const rest = bands.filter(b => b !== band);
      const span = rest.reduce((sum, b) => sum + b.bottom - b.top + sheet.kerf, 0) - sheet.kerf;
      const repeated = sizes.get(cuttingSizeKey(part))! > 1;
      return repeated ? [{ sheet, part, rest, span, height }] : [];
    });
  });
  const changed = new Map<OptimizedSheet, OptimizedSheet>();
  const frequency = (s: OptimizedSheet) => counts.get(s.signature)!;
  options.sort((a, b) => frequency(a.sheet) - frequency(b.sheet) || b.part.width - a.part.width || a.span - b.span);
  for (const a of options) {
    if (changed.has(a.sheet)) continue;
    const { sheet, part, height } = a;
    const candidates = options.filter(b => sheet !== b.sheet && !changed.has(b.sheet) &&
      a.span + b.span + sheet.kerf <= height + EPS &&
      part.height + b.part.height + sheet.kerf <= height + EPS &&
      (Math.abs(part.width - b.part.width) > EPS || Math.abs(part.height - b.part.height) < EPS));
    candidates.sort((b, c) => Math.abs(part.width - b.part.width) - Math.abs(part.width - c.part.width) ||
      frequency(c.sheet) - frequency(b.sheet) || c.span - b.span);
    for (const b of candidates) {
      const [first, second] = [part, b.part].sort((p, q) => q.width - p.width);
      const pair = rebuildColumnLayout(sheet, [
        { ...first, y: sheet.trimTop }, { ...second, y: sheet.trimTop + first.height + sheet.kerf },
      ], settings);
      if (!pair) continue;
      let y = sheet.trimTop;
      const parts = [...a.rest, ...b.rest].flatMap(band => {
        const offset = y - band.top;
        y += band.bottom - band.top + sheet.kerf;
        return band.parts.map(p => ({ ...p, y: p.y + offset }));
      });
      const other = rebuildColumnLayout(b.sheet, parts, settings);
      if (!other) continue;
      changed.set(sheet, pair);
      changed.set(b.sheet, other);
      break;
    }
  }
  // If stacking both remainders is impossible, exchange a single band.
  // Align equal ends to turn two short scraps into a continuous offcut.
  for (const a of options) {
    if (changed.has(a.sheet)) continue;
    for (const b of options) {
      if (changed.has(b.sheet) || b.sheet === a.sheet || b.part.width >= a.part.width - EPS ||
        b.part.height >= a.part.height - EPS || b.span + a.part.height + b.sheet.kerf > b.height + EPS) continue;
      const aligned = a.rest.find(r => r.parts.length === 1 && cuttingSizeKey(r.parts[0]) === cuttingSizeKey(b.part));
      if (!aligned) continue;
      const replace = (from: typeof a, to: typeof a) => from.sheet.parts.map(p => {
        if (p === from.part) return { ...to.part, x: p.x, y: p.y };
        return p.y > from.part.y ? { ...p, y: p.y + to.part.height - from.part.height } : p;
      });
      const start = Math.min(a.part.y, aligned.top - (aligned.top > a.part.y ? a.part.height - b.part.height : 0));
      const first = rebuildColumnLayout(a.sheet, replace(a, b), settings, [
        { axis: 'y', at: start - a.sheet.kerf }, { axis: 'x', at: a.part.x + b.part.width },
      ]);
      if (!first) continue;
      if (largestReusableArea(first.offcuts) <= largestReusableArea(a.sheet.offcuts) +
        largestReusableArea(b.sheet.offcuts) + EPS) continue;
      const parts = replace(b, a);
      const arranged = b.rest.length === 1 && b.part.y < b.rest[0].top
        ? [parts[b.sheet.parts.indexOf(b.part)], ...centerBetweenStacks(
          parts.filter((_, i) => b.sheet.parts[i] !== b.part), b.sheet.kerf)] : parts;
      const other = rebuildColumnLayout(b.sheet, arranged, settings, [], 0);
      if (!other) continue;
      changed.set(a.sheet, first);
      changed.set(b.sheet, other);
      break;
    }
  }
  return sheets.map(s => changed.get(s) ?? s);
}

// Place the more heavily edged copies on the simpler repeated layouts.
// Move the complete part record (including machining) with its instance.
function groupEdgedCopies(sheets: OptimizedSheet[], settings: OptimizationSettings) {
  const copies = new Map<string, OptimizedSheet[]>();
  for (const sheet of sheets) {
    if (!copies.has(sheet.signature)) copies.set(sheet.signature, []);
    copies.get(sheet.signature)!.push(sheet);
  }
  type Slot = { parts: PlacedPart[]; cuts: number; edges: number };
  const slots = new Map<string, Slot[]>();
  for (const group of copies.values()) {
    if (group.length < 2) continue;
    const [first] = group;
    for (const p of first.parts) {
      const parts = group.map(sheet => sheet.parts.find(q => q.x === p.x && q.y === p.y));
      if (!parts.every((q): q is PlacedPart => !!q && q.width === p.width && q.height === p.height &&
        q.rotated === p.rotated && !q.grainMatchGroup && q.name === p.name && q.groupTag === p.groupTag &&
        q.grain === p.grain && buildPartGroupingKey(q) === buildPartGroupingKey(p))) continue;
      const key = JSON.stringify([group.length, p.width, p.height, p.rotated, p.grain, p.groupTag, p.name]);
      if (!slots.has(key)) slots.set(key, []);
      slots.get(key)!.push({ parts, cuts: first.cuts.length, edges: layoutEdges(p).filter(e => e.id).length });
    }
  }
  const moved = new Map<PlacedPart, PlacedPart>();
  for (const list of slots.values()) {
    if (new Set(list.map(s => s.edges)).size < 2) continue;
    list.sort((a, b) => a.cuts - b.cuts || a.parts[0].y - b.parts[0].y);
    const sources = [...list];
    list.forEach((slot, i) => {
      let best = i;
      for (let j = i + 1; j < sources.length; j++) if (sources[j].edges > sources[best].edges) best = j;
      [sources[i], sources[best]] = [sources[best], sources[i]];
      if (slot !== sources[i]) slot.parts.forEach((p, j) => {
        moved.set(p, { ...sources[i].parts[j], x: p.x, y: p.y });
      });
    });
  }
  return sheets.map(sheet => {
    if (!sheet.parts.some(p => moved.has(p))) return sheet;
    const parts = sheet.parts.map(p => moved.get(p) ?? p);
    return { ...sheet, parts, signature: computeSheetSignature(sheet.sheetLength, sheet.sheetWidth, parts, settings.layoutGrouping) };
  });
}

// Join two partial grids. Stack their end pieces in the space vacated by
// a row of narrow panels, then move that row beside the completed grid.
/** @internal Expects ungrouped, unlocked sheets of one uniform stock. */
export function joinGridRows(sheets: OptimizedSheet[], settings: OptimizationSettings) {
  if (sheets.length < 3) return sheets;
  const stock = sheets[0], k = stock.kerf;
  const width = stock.sheetLength - stock.trimLeft - stock.trimRight;
  const height = stock.sheetWidth - stock.trimTop - stock.trimBottom;
  const frequencies = new Map<string, number>();
  for (const s of sheets) frequencies.set(s.signature, (frequencies.get(s.signature) ?? 0) + 1);
  const singles = sheets.filter(s => frequencies.get(s.signature) === 1)
    .map(sheet => ({ sheet, bands: horizontalBands(sheet) }));
  type Band = ReturnType<typeof horizontalBands>[number];
  const span = (rows: Band[]) => rows.reduce((v, r) => v + r.bottom - r.top + k, -k);
  function stack(sheet: OptimizedSheet, rows: Band[]) {
    let y = stock.trimTop;
    return rebuildColumnLayout(sheet, rows.flatMap(r => {
      const offset = y - r.top;
      y += r.bottom - r.top + k;
      return r.parts.map(p => ({ ...p, y: p.y + offset }));
    }), settings, [], 0);
  }
  const rows = singles.flatMap(({ sheet, bands }) => bands.flatMap(r => {
    if (bands.length < 2 || r.parts.length < 4) return [];
    const first = r.parts[0];
    const grid = r.parts.filter(p => p.y === first.y && p.width === first.width && p.height === first.height);
    const end = r.parts.filter(p => !grid.includes(p));
    if (grid.length < 2 || end.length !== 2 || first.height * 2 + k > height + EPS ||
      grid.length * (first.width + k) <= width / 2 || end[0].x !== end[1].x ||
      end[0].height <= end[1].height || end[0].x < grid.at(-1)!.x + first.width + k - EPS) return [];
    return [{ sheet, grid, end, rest: bands.filter(b => b !== r) }];
  }));
  let attempts = 0;
  for (const [i, a] of rows.entries()) for (const b of rows.slice(i + 1)) {
    if (++attempts > 256) return sheets;
    if (a.sheet === b.sheet || a.grid.length !== b.grid.length ||
      a.grid[0].width !== b.grid[0].width || a.grid[0].height !== b.grid[0].height ||
      a.end.some((p, j) => p.width !== b.end[j].width || p.height !== b.end[j].height)) continue;
    const x = stock.trimLeft + a.grid.length * (a.grid[0].width + k);
    const gap = stock.trimLeft + width - x;
    const [large, small] = a.end;
    for (const donor of singles) {
      if (donor.sheet === a.sheet || donor.sheet === b.sheet) continue;
      for (const p of donor.sheet.parts) {
        const n = Math.floor((gap + k + EPS) / (p.width + k));
        if (n < 2 || p.height + EPS < 2 * large.height + k ||
          p.height + 2 * (small.height + k) > height + EPS) continue;
        if (++attempts > 256) return sheets;
        const strip = donor.sheet.parts.filter(q => q.y === p.y && q.width === p.width &&
          q.height === p.height && q.x >= p.x).sort((u, v) => u.x - v.x).slice(0, n);
        if (strip.length !== n || n * (p.width + k) - k + EPS < Math.max(large.width, small.width) ||
          strip.some((q, j) => Math.abs(q.x - p.x - j * (p.width + k)) > EPS)) continue;
        const moved = rebuildColumnLayout(donor.sheet, [
          ...donor.sheet.parts.filter(q => !strip.includes(q)),
          { ...large, x: p.x, y: p.y }, { ...b.end[0], x: p.x, y: p.y + large.height + k },
        ], settings);
        if (!moved) continue;
        const grid = rebuildColumnLayout(a.sheet, [
          ...a.grid.flatMap((q, j) => [q, b.grid[j]].map((part, row) => ({
            ...part, x: stock.trimLeft + j * (q.width + k), y: stock.trimTop + row * (q.height + k),
          }))),
          ...strip.map((q, j) => ({ ...q, x: x + j * (q.width + k), y: stock.trimTop })),
          ...[small, b.end[1]].map((q, j) => ({ ...q, x, y: stock.trimTop + p.height + k + j * (q.height + k) })),
        ], settings, [{ axis: 'x', at: x - k }, { axis: 'y', at: stock.trimTop + p.height }], 0);
        if (!grid || grid.yieldPercent <= Math.max(a.sheet.yieldPercent, b.sheet.yieldPercent) + EPS) continue;
        const rest = [...a.rest, ...b.rest];
        const changes = new Map([[a.sheet, grid], [donor.sheet, moved]]);
        if (span(rest) <= height + EPS) {
          const packed = stack(b.sheet, rest);
          if (packed) changes.set(b.sheet, packed);
        } else {
          // Exchange one intact band. Prefer leaving one deep remnant
          // over spreading unused stock between both boards.
          let best: { original: OptimizedSheet; packed: OptimizedSheet; other: OptimizedSheet } | undefined;
          let gain = -Infinity;
          let trials = 0;
          exchange: for (const spare of singles) {
            if (changes.has(spare.sheet) || spare.sheet === b.sheet) continue;
            for (const r of rest) for (const s of spare.bands) {
              if (++trials > 2048) break exchange;
              const first = rest.map(t => t === r ? s : t);
              const second = spare.bands.map(t => t === s ? r : t);
              if (span(first) > height + EPS || span(second) > height + EPS) continue;
              const packed = stack(b.sheet, first), other = stack(spare.sheet, second);
              if (!packed || !other) continue;
              const delta = Math.max(largestReusableArea(packed.offcuts), largestReusableArea(other.offcuts)) -
                largestReusableArea(spare.sheet.offcuts);
              if (delta > gain + EPS) {
                gain = delta;
                best = { original: spare.sheet, packed, other };
              }
            }
          }
          if (best) {
            changes.set(b.sheet, best.packed);
            changes.set(best.original, best.other);
          }
        }
        if (changes.has(b.sheet)) return sheets.map(s => changes.get(s) ?? s);
      }
    }
  }
  return sheets;
}

// Keep the side strip beside a repeated grid intact. Splitting it at
// every column boundary can strand a piece spanning several columns.
function packGridStrips(sheets: OptimizedSheet[], settings: OptimizationSettings) {
  if (!sheets.length) return sheets;
  const stock = sheets[0];
  const k = stock.kerf;
  const width = stock.sheetLength - stock.trimLeft - stock.trimRight;
  const height = stock.sheetWidth - stock.trimTop - stock.trimBottom;
  const fit = (span: number, size: number) => Math.floor((span + k + EPS) / (size + k));
  const families = new Map<string, PlacedPart[]>();
  for (const sheet of sheets) for (const p of sheet.parts) {
    const key = JSON.stringify([p.width, p.height, p.rotated]);
    if (!families.has(key)) families.set(key, []);
    families.get(key)!.push(p);
  }
  const groups = [...families.values()].sort(([a], [b]) => b.width - a.width || b.height - a.height);
  if (groups.length < 2) return sheets;
  const [main, ...side] = groups;
  const { width: w, height: h } = main[0];
  const nx = fit(width, w), ny = fit(height, h);
  const perSheet = nx * ny;
  const boards = main.length / perSheet;
  const space = width - nx * (w + k);
  if (nx < 2 || ny < 2 || !Number.isInteger(boards) || boards > sheets.length ||
    side.some(([p]) => p.width > space + EPS)) return sheets;

  // Build full rows from like pieces before stacking shorter rows.
  const rows: PlacedPart[][] = [];
  for (const group of side) {
    const n = fit(space, group[0].width);
    if (n < 1) return sheets;
    for (let i = 0; i < group.length; i += n) rows.push(group.slice(i, i + n));
  }
  rows.sort((a, b) => b[0].height - a[0].height || b.length - a.length || b[0].width - a[0].width);
  const stacks = Array.from({ length: boards }, () => ({ span: 0, rows: [] as PlacedPart[][] }));
  const left: PlacedPart[] = [];
  for (const row of rows) {
    const stack = stacks.find(s => s.span + row[0].height <= height + EPS);
    if (!stack) { left.push(...row); continue; }
    stack.rows.push(row);
    stack.span += row[0].height + k;
  }
  if (boards + Number(left.length > 0) > sheets.length || stacks.some(s => !s.rows.length)) return sheets;
  const plan: OptimizedSheet[] = [];
  for (const [i, stack] of stacks.entries()) {
    const span = Math.max(...stack.rows.map(row => row.length * (row[0].width + k) - k));
    const stripFirst = !left.length && stack.span > ny * (h + k) + EPS;
    const gridX = stock.trimLeft + (stripFirst ? span + k : 0);
    const stripX = stock.trimLeft + (stripFirst ? 0 : nx * (w + k));
    const grid = main.slice(i * perSheet, (i + 1) * perSheet).map((p, j) => ({
      ...p, x: gridX + Math.floor(j / ny) * (w + k), y: stock.trimTop + (j % ny) * (h + k),
    }));
    let y = stock.trimTop;
    const strip = stack.rows.flatMap(row => {
      const placed = row.map((p, j) => ({ ...p, x: stripX + j * (p.width + k), y }));
      y += row[0].height + k;
      return placed;
    });
    const parts = stripFirst ? [...strip, ...grid] : [...grid, ...strip];
    // Split off the grid first, then separate unequal rows before trimming their ends.
    const boundary = Math.max(gridX, stripX) - k;
    const preferred: { axis: 'x' | 'y'; at: number }[] = [{ axis: 'x', at: boundary }];
    let rowY = stock.trimTop;
    for (const [j, row] of stack.rows.entries()) {
      rowY += row[0].height;
      if (j + 1 < stack.rows.length && row[0].width !== stack.rows[j + 1][0].width) {
        preferred.push({ axis: 'y', at: rowY });
      }
      rowY += k;
    }
    const packed = rebuildColumnLayout(sheets[i], parts, settings, preferred, 0);
    if (!packed) return sheets;
    plan.push(packed);
  }
  if (left.length) {
    let y = stock.trimTop;
    const tail = rebuildColumnLayout(sheets[boards], left.map(p => {
      const placed = { ...p, x: stock.trimLeft, y };
      y += p.height + k;
      return placed;
    }), settings, [], 0);
    if (!tail) return sheets;
    plan.push(tail);
  }
  if (plan.length === sheets.length && (compareNormalPlans(plan, sheets) < 0 ||
    new Set(plan.map(s => s.signature)).size > new Set(sheets.map(s => s.signature)).size)) return sheets;
  return plan;
}

function compareNormalPlans(a: OptimizedSheet[], b: OptimizedSheet[]): number {
  const fullA = [...a].sort(fullestFirst);
  const fullB = [...b].sort(fullestFirst);
  for (let i = 0; i < fullA.length; i++) {
    const difference = fullA[i].yieldPercent - fullB[i].yieldPercent;
    if (Math.abs(difference) > EPS) return difference;
  }
  // With identical fills, prefer a single large remainder on the final board.
  const difference = largestOffcut(fullA[fullA.length - 1]) - largestOffcut(fullB[fullB.length - 1]);
  return Math.abs(difference) > EPS ? difference : 0;
}

function repeatedSizeBlocks(
  sheet: OptimizedSheet,
  inputs: PartRequest[],
  material: SheetMaterial,
  settings: OptimizationSettings,
  maxStages: number,
): OptimizedSheet[] {
  const families = new Map<string, PartRequest[]>();
  for (const request of inputs) {
    const { w, h } = request.orientations[0];
    const key = `${w.toFixed(6)}:${h.toFixed(6)}`;
    const family = families.get(key);
    if (family) family.push(request);
    else families.set(key, [request]);
  }
  const byId = new Map(sheet.parts.map(part => [part.instanceId, part]));
  const kerf = sheet.kerf;
  const candidates: OptimizedSheet[] = [];
  const anchors = [...families.values()].filter(family => family.length >= 3).sort((a, b) =>
    b.length * b[0].cutLength * b[0].cutWidth - a.length * a[0].cutLength * a[0].cutWidth).slice(0, 3);

  for (const swap of [false, true]) {
    const run = swap ? sheet.sheetWidth - sheet.trimTop - sheet.trimBottom
      : sheet.sheetLength - sheet.trimLeft - sheet.trimRight;
    const cross = swap ? sheet.sheetLength - sheet.trimLeft - sheet.trimRight
      : sheet.sheetWidth - sheet.trimTop - sheet.trimBottom;
    const point = (along: number, across: number) => ({
      x: sheet.trimLeft + (swap ? across : along),
      y: sheet.trimTop + (swap ? along : across),
    });
    const place = (parts: PlacedPart[], along: number, across: number) => {
      const offset = point(along, across);
      return parts.map(part => ({ ...byId.get(part.instanceId)!, x: part.x + offset.x, y: part.y + offset.y }));
    };
    const pack = (parts: PartRequest[], along: number, across: number, sizeOrder: (part: PartRequest) => number) => {
      if (!parts.length || along <= EPS || across <= EPS) return [];
      const stock = { ...material, length: swap ? across : along, width: swap ? along : across,
        trimLeft: 0, trimRight: 0, trimTop: 0, trimBottom: 0 };
      const [packed] = packMaterialSingleStrategy([...parts].sort((a, b) => sizeOrder(b) - sizeOrder(a)), stock,
        swap ? 'length_first' : 'width_first', settings.minReusableOffcutDimension, 'maximize', maxStages,
        settings.layoutGrouping, undefined, 'max_area', 'ordered', 1);
      return packed?.parts ?? [];
    };
    const runSize = (request: PartRequest) => request.orientations[0][swap ? 'h' : 'w'];
    const crossSize = (request: PartRequest) => request.orientations[0][swap ? 'w' : 'h'];
    for (const family of anchors) {
      const size = runSize(family[0]);
      const lane = crossSize(family[0]) + kerf;
      const capacity = Math.floor((run + kerf + EPS) / (size + kerf));
      if (capacity < 2 || family.length <= capacity) continue;
      const fullLanes = Math.floor((family.length - 1) / capacity);
      const lastLaneCount = family.length - fullLanes * capacity;
      const topLength = lastLaneCount * (size + kerf) - kerf;
      const lowerStart = topLength + kerf;
      const lowerWidth = cross - fullLanes * lane;
      const topWidth = lowerWidth - lane;
      if (topWidth <= EPS || run - lowerStart <= EPS) continue;
      const reserved = new Set(family);
      const rest = inputs.filter(request => !reserved.has(request));
      // Try both length and area priority so larger pieces can occupy either
      // free block. The repeated family itself stays together across lanes.
      for (const priority of [runSize, (part: PartRequest) => runSize(part) * crossSize(part)]) {
        const top = pack(rest, topLength, topWidth, priority);
        const used = new Set(top.map(part => part.instanceId));
        const remaining = rest.filter(request => !used.has(request.instanceId));
        const bottom = pack(remaining, run - lowerStart, lowerWidth, priority);
        if (bottom.length !== remaining.length) continue;
        const parts = [
          ...family.map((request, index) => ({
            ...byId.get(request.instanceId)!,
            ...point((index % capacity) * (size + kerf), Math.floor(index / capacity) * lane),
          })),
          ...place(top, 0, (fullLanes + 1) * lane),
          ...place(bottom, lowerStart, fullLanes * lane),
        ];
        const crossAxis = swap ? 'x' : 'y';
        const runAxis = swap ? 'y' : 'x';
        const preferred: { axis: 'x' | 'y'; at: number }[] = [
          ...Array.from({ length: fullLanes }, (_, index): { axis: 'x' | 'y'; at: number } => ({
            axis: crossAxis,
            at: point(0, (index + 1) * lane - kerf)[crossAxis],
          })),
          { axis: runAxis, at: point(topLength, 0)[runAxis] },
        ];
        const geometry = rebuildGuillotineCuts(sheet, parts, settings, preferred);
        if (!geometry) continue;
        const signature = [
          `${sheet.sheetLength.toFixed(3)}x${sheet.sheetWidth.toFixed(3)}`,
          ...parts.map(part => buildPartGroupingKey(part, settings.layoutGrouping)).sort(),
        ].join('|');
        candidates.push({ ...sheet, ...geometry, parts, signature });
      }
    }
  }
  return candidates;
}

function stripTailBlock(
  sheet: OptimizedSheet,
  inputs: PartRequest[],
  allowed: ReadonlyMap<string, PartRequest>,
  material: SheetMaterial,
  settings: OptimizationSettings,
  maxStages: number,
): OptimizedSheet[] {
  if (inputs.length < 3) return [];
  const byId = new Map(sheet.parts.map(part => [part.instanceId, part]));
  const kerf = sheet.kerf;
  const usableLength = sheet.sheetLength - sheet.trimLeft - sheet.trimRight;
  const usableWidth = sheet.sheetWidth - sheet.trimTop - sheet.trimBottom;
  if (usableLength <= EPS || usableWidth <= EPS) return [];

  // Group placed parts into full-height left columns (x ≈ trimLeft with nothing below them)
  // vs. a right-hand block where >= 2 equal-length top strips sit above shorter tail parts.
  const topParts = sheet.parts
    .filter(p => Math.abs(p.x - sheet.trimLeft) <= kerf + EPS)
    .sort((a, b) => a.y - b.y);
  if (topParts.length < 2) return [];

  // Find a contiguous prefix of full-length left columns (no other part shares their y-band)
  let splitIdx = 0;
  while (splitIdx < topParts.length) {
    const col = topParts[splitIdx];
    const hasBelow = sheet.parts.some(
      other =>
        other !== col &&
        other.y < col.y + col.height - EPS &&
        other.y + other.height > col.y + EPS &&
        other.x >= col.x + col.width - EPS
    );
    if (hasBelow) break;
    // Also stop once we reach the shorter equal-length top band
    if (splitIdx > 0 && Math.abs(col.width - topParts[0].width) > EPS) break;
    splitIdx++;
  }

  const leftCols = topParts.slice(0, splitIdx);
  const leftIds = new Set(leftCols.map(p => p.instanceId));
  const rightParts = sheet.parts.filter(p => !leftIds.has(p.instanceId));
  if (rightParts.length < 3) return [];

  // In the right-hand block, check if all top-edge parts share a common length L
  const rightTop = rightParts
    .filter(p => Math.abs(p.x - sheet.trimLeft) <= kerf + EPS)
    .sort((a, b) => a.y - b.y);
  if (rightTop.length < 2) return [];
  const bandLength = rightTop[0].width;
  if (!rightTop.every(p => Math.abs(p.width - bandLength) <= EPS)) return [];

  const rightTopIds = new Set(rightTop.map(p => p.instanceId));
  const tailParts = rightParts.filter(p => !rightTopIds.has(p.instanceId));
  if (tailParts.length === 0) return [];

  const tailY = leftCols.length
    ? Math.max(...leftCols.map(p => p.y + p.height)) + kerf
    : sheet.trimTop;
  const tailX = sheet.trimLeft + bandLength + kerf;
  const remLength = sheet.trimLeft + usableLength - tailX;
  const remWidth = sheet.trimTop + usableWidth - tailY;
  if (remLength <= EPS || remWidth <= EPS) return [];

  // Verify the right-hand top band fits horizontally in remWidth
  const topBandWidth = rightTop.reduce((sum, p, i) => sum + p.height + (i > 0 ? kerf : 0), 0);
  if (topBandWidth > remWidth + EPS) return [];

  const inputsById = new Map(inputs.map(r => [r.instanceId, r]));
  const tailRequests = tailParts
    .map(p => inputsById.get(p.instanceId))
    .filter((r): r is PartRequest => r !== undefined);
  if (tailRequests.length !== tailParts.length) return [];

  const stock: SheetMaterial = {
    ...material,
    length: remLength,
    width: remWidth,
    trimLeft: 0,
    trimRight: 0,
    trimTop: 0,
    trimBottom: 0,
  };

  const candidates: OptimizedSheet[] = [];
  const byArea = [...tailRequests].sort((a, b) =>
    b.orientations[0].w * b.orientations[0].h - a.orientations[0].w * a.orientations[0].h);
  const trials: { mode: OptimizationMode; list: PartRequest[]; commonLength?: boolean }[] = [
    { mode: 'length_first', list: byArea }, { mode: 'width_first', list: byArea },
  ];
  // A common crosscut length lets smaller pieces form parallel columns
  // beside the long panels. Only consider permitted orientations.
  const rotatableTail = tailRequests.map(r => allowed.get(r.instanceId)!);
  if (rotatableTail.some(r => r.orientations.length > 1)) {
    for (const { w } of rotatableTail[0].orientations) {
      const list = rotatableTail.map(r => ({ ...r, orientations: r.orientations.filter(o => Math.abs(o.w - w) < EPS) }));
      if (list.every(r => r.orientations.length)) {
        trials.push({ mode: 'width_first', commonLength: true,
          list: list.sort((a, b) => a.orientations[0].h - b.orientations[0].h) });
      }
    }
  }
  for (const { mode, list, commonLength } of trials) {
    const [packed] = packMaterialSingleStrategy(
      list,
      commonLength ? { ...stock, width: topBandWidth } : stock,
      mode,
      settings.minReusableOffcutDimension,
      'maximize',
      maxStages,
      settings.layoutGrouping,
      undefined,
      'max_area',
      'ordered',
      1
    );
    if (!packed || packed.parts.length !== tailRequests.length) continue;

    let cursorY = tailY;
    const placedTopBand = rightTop.map(p => {
      const placed = { ...p, x: sheet.trimLeft, y: cursorY };
      cursorY += p.height + kerf;
      return placed;
    });
    const placedTail = packed.parts.map(p => ({
      ...byId.get(p.instanceId)!,
      x: tailX + p.x,
      y: tailY + p.y,
      width: p.width,
      height: p.height,
      rotated: p.rotated,
    }));

    const parts = [...leftCols, ...placedTopBand, ...placedTail];
    const preferred: { axis: 'x' | 'y'; at: number }[] = [
      ...(leftCols.length ? [{ axis: 'y' as const, at: tailY - kerf }] : []),
      { axis: 'x' as const, at: sheet.trimLeft + bandLength },
    ];
    // Remove a full-width remnant before separating parallel columns.
    const geometry = rebuildGuillotineCuts(sheet, parts, settings, commonLength ? [] : preferred);
    if (!geometry) continue;
    const signature = [
      `${sheet.sheetLength.toFixed(3)}x${sheet.sheetWidth.toFixed(3)}`,
      ...parts.map(part => buildPartGroupingKey(part, settings.layoutGrouping)).sort(),
    ].join('|');
    candidates.push({ ...sheet, ...geometry, parts, signature });
  }
  return candidates;
}

function improveSheetOffcuts(
  sheets: OptimizedSheet[],
  requests: PartRequest[],
  material: SheetMaterial,
  settings: OptimizationSettings,
  maxStages: number,
): OptimizedSheet[] {
  const byInstance = new Map(requests.map(request => [request.instanceId, request]));
  const groups = new Map<string, OptimizedSheet[]>();
  const improved = new Map<OptimizedSheet, OptimizedSheet>();
  const minLength = settings.minReusableOffcutDimension;
  const minWidth = settings.minReusableOffcutWidth ?? minLength;
  const reusable = (offcut: OffcutRect) => offcut.width >= minLength - EPS && offcut.height >= minWidth - EPS;
  const largest = (sheet: OptimizedSheet) => sheet.offcuts.reduce((area, offcut) =>
    reusable(offcut) ? Math.max(area, offcut.width * offcut.height) : area, 0);
  const isNarrowStrip = (length: number, width: number) => width <= minWidth + EPS && length >= 5 * width;
  // The portrait preview shows sheet Y running left to right.
  const stripDistanceFromLeft = (sheet: OptimizedSheet) => sheet.parts.reduce((distance, part) =>
    isNarrowStrip(part.width, part.height) ? distance + part.y - sheet.trimTop : distance, 0);
  const panelDistanceFromLeft = (sheet: OptimizedSheet) => sheet.parts.reduce((distance, part) =>
    distance + part.width * part.height * (part.y - sheet.trimTop), 0);
  const familySpread = (sheet: OptimizedSheet) => {
    const bounds = new Map<string, { x: number; y: number; right: number; bottom: number; count: number }>();
    for (const part of sheet.parts) {
      const key = cuttingSizeKey(part);
      const box = bounds.get(key);
      if (box) {
        box.x = Math.min(box.x, part.x);
        box.y = Math.min(box.y, part.y);
        box.right = Math.max(box.right, part.x + part.width);
        box.bottom = Math.max(box.bottom, part.y + part.height);
        box.count++;
      } else bounds.set(key, { x: part.x, y: part.y, right: part.x + part.width, bottom: part.y + part.height, count: 1 });
    }
    return [...bounds.values()].reduce((sum, box) =>
      box.count > 1 ? sum + (box.right - box.x) * (box.bottom - box.y) : sum, 0);
  };

  for (const sheet of sheets) {
    const group = groups.get(sheet.signature);
    if (group) group.push(sheet);
    else groups.set(sheet.signature, [sheet]);
  }

  for (const group of groups.values()) {
    // A repeated layout must remain a single pattern. Leave the entire group
    // intact if any copy has a lock, manual placement, or grain-match block.
    if (group.some(sheet => settings.lockedSheetIds?.includes(sheet.id) ||
      sheet.parts.some(part => settings.manualPlacementOverrides?.[part.instanceId] ||
        !byInstance.has(part.instanceId)))) continue;

    const inputs = group.map(sheet => sheet.parts.map(part => ({
      ...byInstance.get(part.instanceId)!,
      orientations: [{ w: part.width, h: part.height, rotated: part.rotated }],
    })));
    let bestArea = Math.max(...group.map(largest));
    let bestSpread = group.reduce((sum, sheet) => sum + familySpread(sheet), 0);
    let bestStripDistance = group.reduce((sum, sheet) => sum + stripDistanceFromLeft(sheet), 0);
    let bestPanelDistance = group.reduce((sum, sheet) => sum + panelDistanceFromLeft(sheet), 0);
    const consider = (candidates: OptimizedSheet[]) => {
      if (candidates.length !== group.length || candidates.some(sheet => sheet.signature !== candidates[0].signature)) return;
      const area = Math.min(...candidates.map(largest));
      const spread = candidates.reduce((sum, sheet) => sum + familySpread(sheet), 0);
      const stripDistance = candidates.reduce((sum, sheet) => sum + stripDistanceFromLeft(sheet), 0);
      const panelDistance = candidates.reduce((sum, sheet) => sum + panelDistanceFromLeft(sheet), 0);
      // Compare the largest reusable offcut, then the footprint of identical
      // panel families, then left-edge placement.
      const preferences = [area - bestArea, bestSpread - spread,
        bestStripDistance - stripDistance, bestPanelDistance - panelDistance];
      if ((preferences.find(difference => Math.abs(difference) > EPS) ?? 0) <= 0) return;
      bestArea = area;
      bestSpread = spread;
      bestStripDistance = stripDistance;
      bestPanelDistance = panelDistance;
      group.forEach((sheet, index) => improved.set(sheet, {
        ...candidates[index],
        id: sheet.id,
        offcuts: candidates[index].offcuts.map(offcut => ({ ...offcut, isReusable: reusable(offcut) })),
      }));
    };
    for (const [mode, strategy, narrowFirst] of [
      ['length_first', 'strips', false],
      ['width_first', 'strips', false],
      ['width_first', 'mixed', false],
      ['length_first', 'strips', true],
    ] as const) {
      if (narrowFirst && !inputs[0].some(({ orientations: [{ w, h }] }) => isNarrowStrip(w, h))) continue;
      const sort = (a: PartRequest, b: PartRequest) => {
        const [first] = a.orientations;
        const [second] = b.orientations;
        if (narrowFirst) {
          const firstStrip = isNarrowStrip(first.w, first.h);
          const secondStrip = isNarrowStrip(second.w, second.h);
          if (firstStrip !== secondStrip) return firstStrip ? -1 : 1;
          if (firstStrip) return first.h - second.h || second.w - first.w;
        }
        return mode === 'length_first'
          ? second.h - first.h || second.w - first.w
          : second.w - first.w || second.h - first.h;
      };
      const candidates: OptimizedSheet[] = [];
      for (const [index, sheet] of group.entries()) {
        const [candidate] = packMaterialSingleStrategy([...inputs[index]].sort(sort), material, mode,
          minLength, 'maximize', maxStages, settings.layoutGrouping,
          { length: sheet.sheetLength, width: sheet.sheetWidth, subSizeLabel: sheet.subSizeLabel },
          'max_area', 'ordered', 1, strategy);
        if (candidate?.parts.length !== sheet.parts.length ||
          (candidates.length && candidate.signature !== candidates[0].signature)) break;
        candidates.push(candidate);
      }
      consider(candidates);
    }
    const grouped = group.map((sheet, index) => [
      ...repeatedSizeBlocks(sheet, inputs[index], material, settings, maxStages),
      ...stripTailBlock(sheet, inputs[index], byInstance, material, settings, maxStages),
    ]);
    for (const candidate of grouped[0]) {
      const copies = grouped.slice(1).map(options => options.find(sheet => sheet.signature === candidate.signature));
      if (copies.every(copy => copy !== undefined)) consider([candidate, ...copies]);
    }
  }
  return sheets.map(sheet => improved.get(sheet) ?? sheet);
}

function reuseLayoutOffcuts(
  sheets: OptimizedSheet[],
  requests: PartRequest[],
  material: SheetMaterial,
  settings: OptimizationSettings,
  maxStages: number,
): OptimizedSheet[] {
  if (sheets.length < 2 || material.subSizes?.length || settings.lockedSheetIds?.length ||
    Object.keys(settings.manualPlacementOverrides ?? {}).length || requests.some(part => part.compositeParts)) return sheets;

  const minLength = settings.minReusableOffcutDimension;
  const minWidth = settings.minReusableOffcutWidth ?? minLength;
  const reusable = (rect: Pick<OffcutRect, 'width' | 'height'>) => rect.width >= minLength - EPS && rect.height >= minWidth - EPS;
  const reusableArea = (sheet: OptimizedSheet) => sheet.offcuts.reduce((sum, rect) =>
    reusable(rect) ? sum + rect.width * rect.height : sum, 0);
  const largestReusable = (sheet: OptimizedSheet) => sheet.offcuts.reduce((best, rect) =>
    reusable(rect) ? Math.max(best, rect.width * rect.height) : best, 0);
  const byId = new Map(requests.map(part => [part.instanceId, part]));
  const allowed = (request: PartRequest, rect: OffcutRect) => request.orientations.some(({ w, h }) =>
    w <= rect.width + EPS && h <= rect.height + EPS);
  const sortByArea = (a: PartRequest, b: PartRequest) => b.cutLength * b.cutWidth - a.cutLength * a.cutWidth;
  const sortByLength = (a: PartRequest, b: PartRequest) => b.cutLength - a.cutLength || b.cutWidth - a.cutWidth;

  function pack(parts: PartRequest[], stock: SheetMaterial) {
    let best: OptimizedSheet | undefined;
    for (const mode of ['normal', 'length_first', 'width_first'] as const) {
      for (const sort of [sortByArea, sortByLength]) {
        const [candidate] = packMaterialSingleStrategy([...parts].sort(sort), stock, mode, minLength,
          'maximize', maxStages, settings.layoutGrouping, undefined, 'max_area', 'ordered', 1);
        if (candidate && (!best || candidate.parts.length > best.parts.length ||
          (candidate.parts.length === best.parts.length &&
            (candidate.usedAreaSqIn > best.usedAreaSqIn + EPS ||
              (Math.abs(candidate.usedAreaSqIn - best.usedAreaSqIn) <= EPS &&
                largestReusable(candidate) > largestReusable(best) + EPS))))) {
          best = candidate;
        }
      }
    }
    return best;
  }

  function updateSheet(sheet: OptimizedSheet, parts: PlacedPart[], offcuts: OffcutRect[], cuts = sheet.cuts): OptimizedSheet {
    const usedAreaSqIn = parts.reduce((sum, part) => sum + part.width * part.height, 0);
    const yieldPercent = usedAreaSqIn / sheet.totalSheetAreaSqIn * 100;
    const signature = [
      `${sheet.sheetLength.toFixed(3)}x${sheet.sheetWidth.toFixed(3)}`,
      ...parts.map(part => buildPartGroupingKey(part, settings.layoutGrouping)).sort(),
    ].join('|');
    return { ...sheet, parts, offcuts, cuts, usedAreaSqIn, yieldPercent, wastePercent: 100 - yieldPercent, signature };
  }

  function packOpening(parts: PartRequest[], opening: OffcutRect) {
    return pack(parts, { ...material, length: opening.width, width: opening.height,
      trimLeft: 0, trimRight: 0, trimTop: 0, trimBottom: 0 });
  }

  function placeInOffcut(sheet: OptimizedSheet, opening: OffcutRect, packed: OptimizedSheet): OptimizedSheet {
    const parts = [...sheet.parts, ...packed.parts.map(part => ({
      ...part, x: part.x + opening.x, y: part.y + opening.y,
    }))];
    const offcuts = [...sheet.offcuts.filter(rect => rect !== opening), ...packed.offcuts.map(rect => ({
      ...rect, x: rect.x + opening.x, y: rect.y + opening.y, isReusable: reusable(rect),
    }))];
    const stage = sheet.cuts.reduce((max, cut) => Math.max(max, cut.stage), 0);
    const cuts = [...sheet.cuts, ...packed.cuts.map((cut, index) => ({
      ...cut, step: sheet.cuts.length + index + 1, stage: cut.stage + stage,
      x1: cut.x1 + opening.x, x2: cut.x2 + opening.x,
      y1: cut.y1 + opening.y, y2: cut.y2 + opening.y,
      label: cut.orientation === 'horizontal' ? 'Offcut rip' : 'Offcut crosscut',
    }))];
    return updateSheet(sheet, parts, offcuts, cuts);
  }

  type Slot = { sheet: OptimizedSheet; opening: OffcutRect; page: number; area: number };
  function allocate(parts: PartRequest[], slots: Slot[]) {
    const replacements = new Map<OptimizedSheet, OptimizedSheet>();
    let left = parts;
    for (const { sheet, opening } of slots) {
      const eligible = left.filter(part => allowed(part, opening));
      if (!eligible.length) continue;
      const packed = packOpening(eligible, opening);
      if (!packed) continue;
      replacements.set(sheet, placeInOffcut(replacements.get(sheet) ?? sheet, opening, packed));
      const moved = new Set(packed.parts.map(part => part.instanceId));
      left = left.filter(part => !moved.has(part.instanceId));
      if (!left.length) break;
    }
    return { replacements, left };
  }
  const slotOrders: ((a: Slot, b: Slot) => number)[] = [
    (a, b) => a.page - b.page || a.area - b.area,
    (a, b) => a.area - b.area,
    (a, b) => b.area - a.area,
  ];
  let current = [...sheets].sort(fullestFirst);
  const patternCount = (list: OptimizedSheet[]) => new Set(list.map(sheet => sheet.signature)).size;
  const originalPatternCount = patternCount(current);
  // Walk backwards. A partial move only goes to an earlier sheet, so work
  // can't bounce back and forth. A later sheet is also eligible when it
  // helps remove a whole board. Revisit the chain after a successful sweep.
  for (let sweep = 0; sweep < 3; sweep++) {
    let changed = false;
    for (let page = current.length - 1; page >= 0; page--) {
      const donor = current[page];
      const parts = donor.parts.map(part => byId.get(part.instanceId)!);
      const slots: Slot[] = current.flatMap((sheet, index) => index === page ? [] : sheet.offcuts.map(opening => ({
        sheet, opening, page: index, area: opening.width * opening.height,
      })));
      // Offcuts below the stock-keeping threshold can still take a panel in
      // this job, provided an allowed orientation fits the cut rectangle.
      const forward = slots.filter(slot => slot.page < page);
      const couldRemove = parts.every(part => slots.some(({ opening }) => allowed(part, opening)));
      let best: OptimizedSheet[] | undefined;
      let bestOffcut = largestReusable(donor);
      let bestMovedArea = 0;
      const lastBefore = largestReusable([...current].sort(fullestFirst).at(-1)!);
      for (const order of slotOrders) {
        const { replacements, left } = allocate(parts, [...(couldRemove ? slots : forward)].sort(order));
        if (!left.length) {
          best = current.filter(sheet => sheet !== donor).map(sheet => replacements.get(sheet) ?? sheet);
          break;
        }
        const trial = couldRemove ? allocate(parts, [...forward].sort(order)) : { replacements, left };
        if (trial.left.length === parts.length) continue;
        const packed = pack(trial.left, material);
        if (packed?.parts.length !== trial.left.length) continue;
        const [refined] = improveSheetOffcuts([packed], trial.left, material, settings, maxStages);
        const largest = largestReusable(refined);
        const movedArea = donor.usedAreaSqIn - refined.usedAreaSqIn;
        if (largest < bestOffcut - EPS || (largest <= bestOffcut + EPS && movedArea <= bestMovedArea + EPS)) continue;
        const candidate = current.map(sheet => sheet === donor ? { ...refined, id: donor.id }
          : trial.replacements.get(sheet) ?? sheet);
        const lastAfter = largestReusable([...candidate].sort(fullestFirst).at(-1)!);
        if (patternCount(candidate) > originalPatternCount || lastAfter < lastBefore - EPS) continue;
        const change = reusableArea(refined) - reusableArea(donor) +
          [...trial.replacements].reduce((sum, [before, after]) => sum + reusableArea(after) - reusableArea(before), 0);
        // Allow filling earlier openings whenever it strictly enlarges the last sheet's main offcut,
        // or preserves total reusable stock without shrinking the last sheet's offcut.
        if (lastAfter <= lastBefore + EPS && change < -EPS) continue;
        bestOffcut = largest;
        bestMovedArea = movedArea;
        best = candidate;
      }
      if (best) {
        current = best;
        changed = true;
      }
    }
    if (!changed || current.length < 2) break;
  }
  function findForwardMove(plan: OptimizedSheet[]): OptimizedSheet[] | undefined {
    const lastOffcut = largestReusable(plan[plan.length - 1]);
    for (const [page, receiver] of plan.entries()) {
      if (page === plan.length - 1) break;
      const openings = [...receiver.offcuts].sort((a, b) => a.width * a.height - b.width * b.height);
      for (const opening of openings) {
        for (const donor of plan.slice(page + 1)) {
          const eligible = donor.parts.map(part => byId.get(part.instanceId)!).filter(part => allowed(part, opening));
          if (!eligible.length) continue;
          const trials = eligible.length === 1 ? [eligible] : [eligible, ...eligible.map(part => [part])];
          for (const trial of trials) {
            const packed = packOpening(trial, opening);
            if (!packed?.parts.length) continue;
            const receiverAfter = placeInOffcut(receiver, opening, packed);
            const moved = new Set(packed.parts.map(part => part.instanceId));
            const retained = donor.parts.filter(part => !moved.has(part.instanceId));
            if (!retained.length) return plan.filter(sheet => sheet !== donor)
              .map(sheet => sheet === receiver ? receiverAfter : sheet).sort(fullestFirst);

            // Existing cuts already separate the removed panels. Their old
            // positions become openings even if a fresh donor layout loses
            // more useful stock than leaving its remaining panels in place.
            const freed = donor.parts.filter(part => moved.has(part.instanceId))
              .map(({ x, y, width, height }) => ({ x, y, width, height, isReusable: reusable({ width, height }) }));
            const kept = updateSheet(donor, retained, [...donor.offcuts, ...freed]);
            const requestsLeft = retained.map(part => byId.get(part.instanceId)!);
            const repacked = pack(requestsLeft, material);
            const donorOptions = [kept];
            // Removing an end piece can merge its footprint with the trim
            // beside it. Recut the retained positions to recover that area.
            const recut = rebuildColumnLayout(donor, retained, settings, freed.flatMap(p => [
              { axis: 'y' as const, at: p.y - donor.kerf },
              { axis: 'x' as const, at: p.x - donor.kerf },
            ]));
            if (recut && reusableArea(recut) > reusableArea(kept) + EPS) donorOptions.push(recut);
            if (repacked?.parts.length === retained.length) {
              const [refined] = improveSheetOffcuts([repacked], requestsLeft, material, settings, maxStages);
              donorOptions.unshift({ ...refined, id: donor.id });
            }
            donorOptions.sort((a, b) => largestReusable(b) - largestReusable(a) || reusableArea(b) - reusableArea(a));
            for (const donorAfter of donorOptions) {
              const candidate = plan.map(sheet => sheet === receiver ? receiverAfter : sheet === donor ? donorAfter : sheet)
                .sort(fullestFirst);
              const lastAfter = largestReusable(candidate[candidate.length - 1]);
              if (patternCount(candidate) > originalPatternCount || lastAfter < lastOffcut - EPS) continue;
              const reusablePreserved =
                reusableArea(receiverAfter) + reusableArea(donorAfter) >=
                reusableArea(receiver) + reusableArea(donor) - EPS;
              if (lastAfter <= lastOffcut + EPS && !reusablePreserved) continue;
              return candidate;
            }
          }
        }
      }
    }
    return undefined;
  }

  current.sort(fullestFirst);
  // Rebuild the scan after each accepted move. At an unchanged sheet count,
  // moving panels from a later sheet to an earlier one makes the sorted
  // fullness sequence strictly increase, so the search cannot cycle.
  while (current.length > 1) {
    const next = findForwardMove(current);
    if (!next) break;
    current = next;
  }
  return current;
}

function optimizeForMaterial(
  requests: PartRequest[],
  material: SheetMaterial,
  settings: OptimizationSettings,
  grainMatchGroups: GrainMatchGroupDef[]
): OptimizedSheet[] {
  const mode = settings.mode;
  const minReusableOffcutDim = settings.minReusableOffcutDimension;
  const wastagePlacement: WastagePlacement = settings.wastagePlacement || 'maximize';
  const engine: OptimizationEngine = settings.engine || 'legacy';
  // The first cutting direction is stage 1. Each turn adds a stage,
  // including the final crosscut recorded by the packer.
  const maxStages = mode === 'normal' ? Infinity : 1 + normalizeSheetTurns(settings.multiStageLevels);
  const seed = settings.optimizationSeed ?? 1854737584;
  const layoutGrouping = settings.layoutGrouping;

  const processedRequests = buildGrainMatchComposites(requests, material, grainMatchGroups);

  const sorters: ((a: PartRequest, b: PartRequest) => number)[] = [
    (a, b) => b.orientations[0].h - a.orientations[0].h || b.orientations[0].w - a.orientations[0].w,
    (a, b) => b.orientations[0].w - a.orientations[0].w || b.orientations[0].h - a.orientations[0].h,
    (a, b) =>
      b.cutLength * b.cutWidth - a.cutLength * a.cutWidth ||
      Math.max(b.cutLength, b.cutWidth) - Math.max(a.cutLength, a.cutWidth),
    (a, b) =>
      Math.max(b.cutLength, b.cutWidth) - Math.max(a.cutLength, a.cutWidth) ||
      b.cutLength * b.cutWidth - a.cutLength * a.cutWidth,
    (a, b) =>
      Math.min(b.cutLength, b.cutWidth) - Math.min(a.cutLength, a.cutWidth) ||
      b.cutLength * b.cutWidth - a.cutLength * a.cutWidth,
    (a, b) => b.cutLength + b.cutWidth - (a.cutLength + a.cutWidth),
  ];

  const candidateModes: OptimizationMode[] =
    mode === 'normal' ? ['normal', 'length_first', 'width_first'] : [mode];

  const candidateLists: { subMode: OptimizationMode; list: PartRequest[] }[] = [];
  for (const subMode of candidateModes) {
    for (const sorter of sorters) {
      candidateLists.push({ subMode, list: [...processedRequests].sort(sorter) });
    }
  }

  // Seeded passes vary the actual panel priority in ordered placement strategies.
  const extraPasses = engine === 'packing_solver' ? 32 : engine === 'new_beta' ? 16 : 6;
  if (extraPasses > 0 && processedRequests.length > 1) {
    const rng = mulberry32(seed);
    for (let p = 0; p < extraPasses; p++) {
      const subMode = candidateModes[p % candidateModes.length];
      // Weighted jitter around area-descending so large pieces stay early while exploring orderings
      const jittered = processedRequests
        .map((req) => ({
          req,
          score: req.cutLength * req.cutWidth * (0.55 + rng() * 0.9),
        }))
        .sort((a, b) => b.score - a.score)
        .map((x) => x.req);
      candidateLists.push({ subMode, list: jittered });
    }
  }

  let bestSheets: OptimizedSheet[] | null = null;
  let bestMetric = Infinity;
  let bestLayoutCount = Infinity;
  const usePatternSearch = hasBoardPatternSolver() && mode === 'normal' && processedRequests.length >= MIN_PATTERN_SEARCH_PARTS &&
    !processedRequests.some(r => r.compositeParts) && !settings.lockedSheetIds?.length &&
    !Object.keys(settings.manualPlacementOverrides ?? {}).length;
  const patternTypes = new Map<string, string>();
  const requestsByType = new Map<string, PartRequest[]>();
  const typesByGeometry = new Map<string, string>();
  const geomIdsByGeometry = new Map<string, number>();
  const boardPatterns = new Map<string, BoardPattern<OptimizedSheet>>();
  const variants = new NormalVariants();
  for (const request of processedRequests) {
    const geometry = request.orientations.map(o => `${o.w},${o.h},${o.rotated ? 1 : 0}`).join(';');
    let gid = geomIdsByGeometry.get(geometry);
    if (gid === undefined) {
      gid = geomIdsByGeometry.size;
      geomIdsByGeometry.set(geometry, gid);
    }
    request.geomId = gid;
    if (usePatternSearch) {
      const type = typesByGeometry.get(geometry) ?? `part${typesByGeometry.size}`;
      typesByGeometry.set(geometry, type);
      patternTypes.set(request.instanceId, type);
      const requests = requestsByType.get(type) ?? [];
      requests.push(request);
      requestsByType.set(type, requests);
    }
  }
  const sortedTypeNames = [...requestsByType.keys()].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
  const typeToSortedIdx = new Map<string, number>();
  for (let i = 0; i < sortedTypeNames.length; i++) typeToSortedIdx.set(sortedTypeNames[i], i);
  const patternTypeIdx = new Map<string, number>();
  for (const [id, type] of patternTypes) patternTypeIdx.set(id, typeToSortedIdx.get(type)!);
  const keyCountScratch = new Int32Array(sortedTypeNames.length);
  const keyUsedIdx: number[] = [];
  const trackVariants = wastagePlacement === 'maximize' && material.hasGrain && !material.subSizes?.length;

  const inventoryKey = (parts: PlacedPart[]) => {
    keyUsedIdx.length = 0;
    for (let i = 0; i < parts.length; i++) {
      const idx = patternTypeIdx.get(parts[i].instanceId)!;
      if (keyCountScratch[idx] === 0) keyUsedIdx.push(idx);
      keyCountScratch[idx]++;
    }
    if (keyUsedIdx.length > 1) keyUsedIdx.sort((a, b) => a - b);
    let out = '';
    for (let i = 0; i < keyUsedIdx.length; i++) {
      const idx = keyUsedIdx[i];
      if (i > 0) out += ',';
      out += sortedTypeNames[idx] + ':' + keyCountScratch[idx];
      keyCountScratch[idx] = 0;
    }
    return out;
  };
  const rememberPattern = (board: OptimizedSheet) => {
    const parts = board.parts;
    keyUsedIdx.length = 0;
    for (let i = 0; i < parts.length; i++) {
      const idx = patternTypeIdx.get(parts[i].instanceId)!;
      if (keyCountScratch[idx] === 0) keyUsedIdx.push(idx);
      keyCountScratch[idx]++;
    }
    if (keyUsedIdx.length > 1) keyUsedIdx.sort((a, b) => a - b);
    let key = '';
    for (let i = 0; i < keyUsedIdx.length; i++) {
      const idx = keyUsedIdx[i];
      if (i > 0) key += ',';
      key += sortedTypeNames[idx] + ':' + keyCountScratch[idx];
    }
    if (trackVariants) variants.add(key, board);
    const existing = boardPatterns.get(key);
    if (existing) {
      for (let i = 0; i < keyUsedIdx.length; i++) keyCountScratch[keyUsedIdx[i]] = 0;
      return existing;
    }
    const counts = new Map<string, number>();
    for (let i = 0; i < keyUsedIdx.length; i++) {
      const idx = keyUsedIdx[i];
      counts.set(sortedTypeNames[idx], keyCountScratch[idx]);
      keyCountScratch[idx] = 0;
    }
    const pattern = { counts, board };
    boardPatterns.set(key, pattern);
    return pattern;
  };
  const rememberPatterns = (sheets: OptimizedSheet[]) => {
    if (usePatternSearch) sheets.forEach(rememberPattern);
  };

  for (const cand of candidateLists) {
    const splitRules =
      cand.subMode === 'normal'
        ? (['max_area', 'shorter_leftover', 'min_area', 'longer_leftover'] as const)
        : (['max_area'] as const);

    for (const sr of splitRules) {
      const rules: PlacementRule[] = ['legacy', 'ordered', 'ordered_short_side', 'ordered_long_side', 'short_side', 'area_fit'];
      if (mode === 'normal' && cand.subMode !== 'normal' && cand.list.some(r => r.orientations.length > 1)) {
        rules.push('strip_fit');
      }
      for (const placementRule of rules) {
        const candidateSheets = packMaterialSingleStrategy(
          cand.list,
          material,
          cand.subMode,
          minReusableOffcutDim,
          wastagePlacement,
          maxStages,
          layoutGrouping,
          undefined,
          sr,
          placementRule,
          Infinity,
          undefined,
          true
        );

        const placedCount = candidateSheets.reduce((sum, sheet) => sum + sheet.parts.length, 0);
        const expectedCount = processedRequests.reduce((sum, req) => sum + (req.compositeParts?.length ?? 1), 0);
        if (placedCount !== expectedCount) continue;
        rememberPatterns(candidateSheets);

        const numSheets = candidateSheets.length;
        if (bestSheets && numSheets > bestSheets.length) continue;
        const lastSheet = candidateSheets[candidateSheets.length - 1];
        const largestOffcutArea = lastSheet
          ? lastSheet.offcuts.reduce((max, o) => Math.max(max, o.width * o.height), 0)
          : 0;
        const totalCuts = candidateSheets.reduce((sum, s) => sum + s.cuts.length, 0);
        const totalCutLengthIn = candidateSheets.reduce(
          (sum, s) =>
            sum +
            s.cuts.reduce(
              (cSum, c) => cSum + Math.hypot(c.x2 - c.x1, c.y2 - c.y1),
              0
            ),
          0
        );

        // Group-at-bottom bonus: reward large full-width bottom offcut
        let bottomOffcutBonus = 0;
        if (wastagePlacement === 'group_bottom' && lastSheet) {
          bottomOffcutBonus = lastSheet.offcuts
            .filter((o) => o.width >= (material.length - material.trimLeft - material.trimRight) * 0.8)
            .reduce((sum, o) => sum + o.width * o.height * 5, 0);
        }

        const metric =
          numSheets * 1_000_000 -
          largestOffcutArea * 10 -
          bottomOffcutBonus +
          totalCutLengthIn * 0.5 +
          totalCuts;
        const ensureSignatures = (sheets: OptimizedSheet[]) => {
          for (const s of sheets) {
            if (!s.signature) {
              s.signature = computeSheetSignature(s.sheetLength, s.sheetWidth, s.parts, layoutGrouping);
            }
          }
        };
        const fillPreference = mode === 'normal' && bestSheets && numSheets === bestSheets.length
          ? compareNormalPlans(candidateSheets, bestSheets) : 0;
        if (bestSheets && numSheets === bestSheets.length && fillPreference < 0) continue;
        ensureSignatures(candidateSheets);
        const layoutCount = new Set(candidateSheets.map(sheet => sheet.signature)).size;
        if (!bestSheets || numSheets < bestSheets.length ||
            (numSheets === bestSheets.length && (fillPreference > 0 || (fillPreference === 0 &&
              (layoutCount < bestLayoutCount || (layoutCount === bestLayoutCount && metric < bestMetric)))))) {
          bestMetric = metric;
          bestLayoutCount = layoutCount;
          bestSheets = candidateSheets;
        }
      }
    }
  }

  let chosen = bestSheets ?? [];

  // Choose the best complete sheet at each step, rather than committing the
  // entire material to the same placement strategy.
  let pending = [...processedRequests];
  const mixedSheets: OptimizedSheet[] = [];
  while (pending.length > 0) {
    let bestSheet: OptimizedSheet | undefined;
    for (const subMode of candidateModes) {
      for (const sorter of sorters) {
        const list = [...pending].sort(sorter);
        for (const splitRule of subMode === 'normal'
          ? ['max_area', 'shorter_leftover', 'min_area', 'longer_leftover'] as const
          : ['max_area'] as const) {
          for (const placementRule of ['legacy', 'ordered', 'ordered_short_side', 'ordered_long_side', 'short_side', 'area_fit'] as const) {
            const sheet = packMaterialSingleStrategy(list, material, subMode, minReusableOffcutDim,
              wastagePlacement, maxStages, layoutGrouping, undefined, splitRule, placementRule, 1, undefined, true)[0];
            if (sheet && (!bestSheet || sheet.usedAreaSqIn > bestSheet.usedAreaSqIn + EPS)) {
              bestSheet = sheet;
            }
          }
        }
      }
    }
    if (!bestSheet) break;
    mixedSheets.push({
      ...bestSheet,
      id: `${material.id}-sheet-${mixedSheets.length + 1}`,
      signature: computeSheetSignature(bestSheet.sheetLength, bestSheet.sheetWidth, bestSheet.parts, layoutGrouping),
    });
    const ids = new Set(bestSheet.parts.map(p => p.instanceId));
    pending = pending.filter(req => req.compositeParts
      ? !req.compositeParts.every(part => ids.has(part.req.instanceId)) : !ids.has(req.instanceId));
  }
  const mixedFillPreference = mode === 'normal' && mixedSheets.length > 0 && mixedSheets.length === chosen.length
    ? compareNormalPlans(mixedSheets, chosen) : 0;
  if (pending.length === 0 && (mixedSheets.length < chosen.length ||
      (mixedSheets.length === chosen.length && (mixedFillPreference > 0 || (mixedFillPreference === 0 &&
        new Set(mixedSheets.map(s => s.signature)).size < new Set(chosen.map(s => s.signature)).size))))) {
    chosen = mixedSheets;
  }
  rememberPatterns(mixedSheets);

  // Try to evacuate a sparse sheet by repacking its parts into other sheets.
  // Keep each recipient's existing parts: an improvement is committed only
  // when every donor part has found a valid guillotine placement.
  if (mode === 'normal' && chosen.length > 1 && !processedRequests.some(r => r.compositeParts)) {
    const requestById = new Map(processedRequests.map(r => [r.instanceId, r]));
    const donors = [...chosen].sort((a, b) => a.usedAreaSqIn - b.usedAreaSqIn).slice(0, 3);
    for (const donor of donors) {
      if (!chosen.includes(donor)) continue;
      let remaining = donor.parts.map(p => requestById.get(p.instanceId)!);
      const replacements = new Map<OptimizedSheet, OptimizedSheet>();
      const recipients = chosen.filter(s => s !== donor).sort((a, b) => a.usedAreaSqIn - b.usedAreaSqIn);
      for (const recipient of recipients) {
        if (!remaining.length) break;
        const retained = recipient.parts.map(p => requestById.get(p.instanceId)!);
        const retainedIds = new Set(retained.map(r => r.instanceId));
        let best: OptimizedSheet | undefined;
        for (const sorter of sorters) {
          const list = [...retained, ...remaining].sort(sorter);
          for (const split of ['max_area', 'shorter_leftover', 'min_area', 'longer_leftover'] as const) {
            for (const rule of ['ordered', 'ordered_short_side', 'ordered_long_side', 'short_side', 'area_fit'] as const) {
              const candidate = packMaterialSingleStrategy(list, material, mode, minReusableOffcutDim,
                wastagePlacement, maxStages, layoutGrouping, undefined, split, rule, 1, undefined, true)[0];
              if (!candidate || candidate.parts.length <= retained.length) continue;
              const placed = new Set(candidate.parts.map(p => p.instanceId));
              if (![...retainedIds].every(id => placed.has(id))) continue;
              if (!best || candidate.usedAreaSqIn > best.usedAreaSqIn + EPS) best = candidate;
            }
          }
        }
        if (best) {
          replacements.set(recipient, {
            ...best,
            id: recipient.id,
            signature: computeSheetSignature(best.sheetLength, best.sheetWidth, best.parts, layoutGrouping),
          });
          const placed = new Set(best.parts.map(p => p.instanceId));
          remaining = remaining.filter(r => !placed.has(r.instanceId));
        }
      }
      if (!remaining.length) chosen = chosen.filter(s => s !== donor).map(s => replacements.get(s) ?? s);
    }
  }

  if (usePatternSearch && chosen.length > 1 && requestsByType.size <= 100) {
    const rng = mulberry32(seed ^ 0x6f63a5);
    const splits = ['max_area', 'shorter_leftover', 'min_area', 'longer_leftover'] as const;
    const demand = new Map([...requestsByType].map(([type, requests]) => [type, requests.length]));
    const stockAreaForGen = material.length * material.width;
    const typeGenInfo = [...requestsByType.entries()].map(([type, requests]) => {
      const sample = requests[0];
      const { w, h } = sample.orientations[0];
      return {
        type,
        requests,
        shape0: w * h,
        shape1: w * Math.sqrt(h),
        shape2: h * Math.sqrt(w),
        areaRatio: (sample.cutLength * sample.cutWidth) / stockAreaForGen,
        score: 0,
      };
    });
    const typeGenOrder = [...typeGenInfo];
    for (let pass = 0; pass < (material.hasGrain ? 240 : 60); pass++) {
      const shapeMod = pass % 3;
      for (let ti = 0; ti < typeGenInfo.length; ti++) {
        const entry = typeGenInfo[ti];
        const weight = 0.25 + 1.5 * rng();
        entry.score = weight * (shapeMod === 0 ? entry.shape0 : shapeMod === 1 ? entry.shape1 : entry.shape2);
      }
      typeGenOrder.sort((a, b) => b.score - a.score);
      const ordered: PartRequest[] = [];
      for (let ti = 0; ti < typeGenOrder.length; ti++) {
        const reqs = typeGenOrder[ti].requests;
        for (let ri = 0; ri < reqs.length; ri++) ordered.push(reqs[ri]);
      }
      const candidate = packMaterialSingleStrategy(ordered, material, candidateModes[pass % candidateModes.length],
        minReusableOffcutDim, wastagePlacement, maxStages, layoutGrouping, undefined, splits[pass % splits.length], 'ordered', Infinity, undefined, true);
      rememberPatterns(candidate);
    }
    if (chosen.length >= 8) {
      const stockArea = material.length * material.width;
      const maxLength = material.length - material.trimLeft - material.trimRight;
      const maxWidth = material.width - material.trimTop - material.trimBottom;
      const dpScale = 25.4;
      const dpCapacity = Math.floor((maxLength + material.kerf) * dpScale + EPS);
      const dpScore = new Float64Array(dpCapacity + 1);
      for (let round = 0; round < 4; round++) {
        const prices = boardPatternPrices(boardPatterns.values(), demand);
        if (!prices.size) break;
        if (material.hasGrain && processedRequests.every(r => r.orientations.length === 1)) {
          const anchors = [...requestsByType.values()].map(group => group[0])
            .filter(r => r.orientations[0].w >= maxLength * 0.68);
          for (const anchor of anchors) {
            const room = maxWidth - anchor.orientations[0].h - material.kerf;
            if (room <= EPS) continue;
            const remainder = processedRequests.filter(r => r !== anchor);
            const remainderSorted = [...remainder].sort(sorters[0]);
            const widths = [...new Set(remainder.map(r => r.orientations[0].h)
              .filter(width => width <= room + EPS && width >= room * 0.55))];
            const eligibleByWidth = widths.map(width => {
              const items: { req: PartRequest; size: number; areaRatio: number; type: string }[] = [];
              const typeCounts = new Map<string, number>();
              for (let ri = 0; ri < remainder.length; ri++) {
                const request = remainder[ri];
                const shape = request.orientations[0];
                if (shape.h > width + EPS || shape.h < width * 0.7) continue;
                const size = Math.ceil((shape.w + material.kerf) * dpScale - EPS);
                if (size <= 0 || size > dpCapacity) continue;
                const type = patternTypes.get(request.instanceId)!;
                const maxCopies = Math.floor(dpCapacity / size);
                const seen = typeCounts.get(type) ?? 0;
                if (seen >= maxCopies) continue;
                typeCounts.set(type, seen + 1);
                items.push({
                  req: request,
                  size,
                  areaRatio: (shape.w * shape.h) / stockArea,
                  type,
                });
              }
              return items;
            });
            for (let pass = 0; pass < 9; pass++) {
              const density = new Map([...prices].map(([type, price]) => [type, price * (0.6 + rng() * 0.8)]));
              const priceWeight = 1 - pass / 18;
              const areaWeight = pass / 18;
              for (let wi = 0; wi < widths.length; wi++) {
                const eligible = eligibleByWidth[wi];
                if (!eligible.length) continue;
                // Bounded one-dimensional selection inside the strip beside the anchor.
                const strip = selectStripItems(eligible, dpScore,
                  item => priceWeight * density.get(item.type)! + areaWeight * item.areaRatio).map(item => item.req);
                if (!strip.length) continue;
                strip.sort((a, b) => b.orientations[0].h - a.orientations[0].h);
                const selected = new Set(strip);
                const order = [anchor, ...strip, ...remainderSorted.filter(r => !selected.has(r))];
                rememberPatterns(packMaterialSingleStrategy(order, material, 'length_first', minReusableOffcutDim,
                  wastagePlacement, maxStages, layoutGrouping, undefined, 'max_area', 'ordered', 1, undefined, true));
              }
            }
          }
        }
        for (let pass = 0; pass < 68; pass++) {
          const blend = (pass % 5) / 5;
          const oneMinusBlend = 1 - blend;
          for (let ti = 0; ti < typeGenInfo.length; ti++) {
            const entry = typeGenInfo[ti];
            const prio = (prices.get(entry.type) ?? 0) * (0.65 + rng() * 0.7);
            entry.score = oneMinusBlend * prio + blend * entry.areaRatio;
          }
          typeGenOrder.sort((a, b) => b.score - a.score);
          const ordered: PartRequest[] = [];
          for (let ti = 0; ti < typeGenOrder.length; ti++) {
            const reqs = typeGenOrder[ti].requests;
            for (let ri = 0; ri < reqs.length; ri++) ordered.push(reqs[ri]);
          }
          for (const subMode of candidateModes) {
            const sample = pass % 3 === 0 ? (() => {
              const limits = new Map<string, number>();
              for (const [type, quantity] of demand) {
                limits.set(type, 1 + Math.floor(rng() * Math.min(10, quantity)));
              }
              const out: PartRequest[] = [];
              for (let ti = 0; ti < typeGenOrder.length; ti++) {
                const entry = typeGenOrder[ti];
                const lim = Math.min(limits.get(entry.type)!, entry.requests.length);
                for (let ri = 0; ri < lim; ri++) out.push(entry.requests[ri]);
              }
              return out;
            })() : (() => {
              // Preserve exact RNG sequence when pass % 3 !== 0
              for (let ti = 0; ti < demand.size; ti++) rng();
              return ordered;
            })();
            const boards = packMaterialSingleStrategy(sample, material, subMode, minReusableOffcutDim,
              wastagePlacement, maxStages, layoutGrouping, undefined, splits[pass % splits.length], 'ordered',
              pass % 3 === 0 ? 2 : 5, undefined, true);
            rememberPatterns(boards);
          }
        }
      }
    }
    let selected = selectBoardPatterns([...boardPatterns.values()], demand, chosen.length - 1);
    const usableArea = (material.length - material.trimLeft - material.trimRight) *
      (material.width - material.trimTop - material.trimBottom);
    if (!selected && chosen.length < 8 && wastagePlacement === 'maximize' && !material.subSizes?.length &&
      chosen.reduce((area, s) => area + s.usedAreaSqIn, 0) <= usableArea * (chosen.length - 1) + EPS) {
      // A layout taken from a later sheet may still have room for a panel
      // already consumed on an earlier one. Give each such layout first
      // pick of the full inventory before ruling out a smaller stock count.
      const before = boardPatterns.size;
      const byId = new Map(processedRequests.map(r => [r.instanceId, r]));
      for (const { board } of [...boardPatterns.values()].slice(0, 128)) {
        const prefix = board.parts.map(p => byId.get(p.instanceId)!);
        const used = new Set(prefix);
        const order = [...prefix, ...processedRequests.filter(r => !used.has(r))];
        for (const subMode of candidateModes) {
          rememberPatterns(packMaterialSingleStrategy(order, material, subMode, minReusableOffcutDim,
            wastagePlacement, maxStages, layoutGrouping, undefined, 'max_area', 'ordered', 1, undefined, true));
        }
      }
      if (boardPatterns.size > before) selected = selectBoardPatterns([...boardPatterns.values()], demand, chosen.length - 1);
    }
    const assignBoards = (boards: OptimizedSheet[]) => {
      const remaining = new Map([...requestsByType].map(([type, requests]) => [type, [...requests]]));
      // Pattern coordinates are reusable. Each physical copy gets its own
      // input instances, so edging and machining follow the actual panel.
      return boards.flatMap((board, index) => {
        const offcuts = [...board.offcuts];
        const parts = board.parts.flatMap(placement => {
          const type = patternTypes.get(placement.instanceId)!;
          const request = remaining.get(type)!.shift();
          if (!request) {
            const { x, y, width, height } = placement;
            offcuts.push({ x, y, width, height,
              isReusable: width >= minReusableOffcutDim && height >= minReusableOffcutDim });
            return [];
          }
          const { orientations, canRotate, compositeParts, rotationMode, materialId, geomId: _geomId, ...fields } = request;
          return { ...fields, x: placement.x, y: placement.y, width: placement.width,
            height: placement.height, rotated: placement.rotated };
        });
        if (!parts.length) return [];
        const usedAreaSqIn = parts.reduce((sum, part) => sum + part.width * part.height, 0);
        const yieldPercent = usedAreaSqIn / board.totalSheetAreaSqIn * 100;
        return {
          ...board, parts, offcuts, usedAreaSqIn, yieldPercent, wastePercent: 100 - yieldPercent,
          id: `${material.id}-sheet-${index + 1}`,
          signature: [`${board.sheetLength.toFixed(3)}x${board.sheetWidth.toFixed(3)}`,
            ...parts.map(part => buildPartGroupingKey(part, layoutGrouping)).sort()].join('|'),
        };
      });
    };
    if (selected) chosen = assignBoards(selected);

    if (!material.subSizes?.length && chosen.length >= 8) {
      const incumbent = new Map<BoardPattern<OptimizedSheet>, number>();
      for (const board of chosen) {
        const pattern = rememberPattern(board);
        if (!incumbent.has(pattern)) pattern.board = board;
        incumbent.set(pattern, (incumbent.get(pattern) ?? 0) + 1);
      }
      const candidate = repeatBoardPatterns(boardPatterns, incumbent, (counts) => {
        const requests = [...counts].flatMap(([type, quantity]) => requestsByType.get(type)!.slice(0, quantity));
        for (const sorter of sorters.slice(0, 3)) {
          for (const subMode of candidateModes) {
            const [board] = packMaterialSingleStrategy([...requests].sort(sorter), material, subMode,
              minReusableOffcutDim, wastagePlacement, maxStages, layoutGrouping, undefined, 'max_area', 'ordered', 1, undefined, true);
            if (board?.parts.length === requests.length) return rememberPattern(board);
          }
        }
      });
      if (candidate) {
        const repacked = assignBoards(candidate);
        if (repacked.length === chosen.length &&
          repacked.reduce((sum, sheet) => sum + sheet.parts.length, 0) === processedRequests.length &&
          new Set(repacked.map(sheet => sheet.signature)).size < new Set(chosen.map(sheet => sheet.signature)).size) {
          chosen = repacked;
        }
      }
    }
  }



  // Order the stock boards before applying any "last sheet only" sub-size.
  if (mode === 'normal') chosen = [...chosen].sort(fullestFirst);

  // Material Sub-Sizes / Offcut Stock Reuse
  if (material.subSizes && material.subSizes.length > 0 && chosen.length > 0) {
    const subStock = material.subSizes
      .map((s) => ({ ...s, remainingQty: s.quantity === null ? Infinity : Math.max(0, s.quantity) }))
      .sort((a, b) => a.length * a.width - b.length * b.width);

    const targetIndices =
      material.subSizeMethod === 'last_sheet_only'
        ? [chosen.length - 1]
        : chosen.map((_, i) => i).reverse();

    for (const idx of targetIndices) {
      const sheet = chosen[idx];
      if (!sheet) continue;
      // Find smallest available sub-size that fits all parts on this sheet
      for (const sub of subStock) {
        if (sub.remainingQty <= 0) continue;
        if (sub.length * sub.width >= sheet.sheetLength * sheet.sheetWidth) continue;
        const sheetPartIds = new Set(sheet.parts.map((p) => p.instanceId));
        const sheetPartReqs = processedRequests.filter(
          (r) =>
            sheetPartIds.has(r.instanceId) ||
            Boolean(r.compositeParts?.some((c) => sheetPartIds.has(c.req.instanceId)))
        );
        const expectedCount = sheetPartReqs.reduce(
          (sum, r) => sum + (r.compositeParts ? r.compositeParts.length : 1),
          0
        );
        if (expectedCount !== sheet.parts.length) continue;
        const subPacked = packMaterialSingleStrategy(
          sheetPartReqs,
          material,
          mode,
          minReusableOffcutDim,
          wastagePlacement,
          maxStages,
          layoutGrouping,
          { length: sub.length, width: sub.width, subSizeLabel: sub.label || 'Sub-Size' }
        );
        if (subPacked.length === 1 && subPacked[0].parts.length === sheet.parts.length) {
          chosen[idx] = { ...subPacked[0], id: sheet.id };
          sub.remainingQty -= 1;
          break;
        }
      }
    }
  }

  let consolidated = false;
  if (mode === 'normal' && wastagePlacement === 'maximize') {
    chosen = improveSheetOffcuts(chosen, processedRequests, material, settings, maxStages);
    chosen = reuseLayoutOffcuts(chosen, processedRequests, material, settings, maxStages);
    chosen = improveSheetOffcuts(chosen, processedRequests, material, settings, maxStages);
    if (!settings.lockedSheetIds?.length && !Object.keys(settings.manualPlacementOverrides ?? {}).length &&
      !processedRequests.some(part => part.compositeParts)) {
      if (material.hasGrain && !material.subSizes?.length) {
        chosen = packGridStrips(chosen, settings);
        chosen = balanceRepeatedColumns(chosen, settings);
        chosen = fillEndColumns(chosen, settings);
        chosen = pairLongRips(chosen, settings);
        const joined = joinGridRows(chosen, settings);
        if (joined !== chosen) {
          chosen = reuseLayoutOffcuts(joined, processedRequests, material, settings, maxStages);
        }
        chosen = groupEdgedCopies(chosen, settings);
        if (usePatternSearch && chosen.length > 1 && requestsByType.size <= 100) {
          const rebuild = (sheet: OptimizedSheet, parts: PlacedPart[], cuts?: { axis: 'x' | 'y'; at: number }[]) =>
            rebuildColumnLayout(sheet, parts, settings, cuts, 0);
          const grids = denseGrids(chosen[0], chosen.flatMap(s => s.parts), inventoryKey).flatMap(parts => {
            const grid = rebuild(chosen[0], parts);
            if (!grid) return [];
            variants.add(inventoryKey(parts), grid);
            return [grid];
          });
          chosen = repeatLongPairs(chosen, rebuild);
          chosen = refinePatterns(chosen, variants, grids, inventoryKey, rebuild);
          const completed = completeGrid(chosen, grids, rebuild);
          if (completed !== chosen) {
            chosen = reuseLayoutOffcuts(completed, processedRequests, material, settings, maxStages);
          }
          const mixed = completeMixedGrid(chosen, grids, rebuild);
          if (mixed !== chosen) {
            const compacted = mixed.map(s => chosen.includes(s) ? s : compactStripUpward(s, settings));
            chosen = reuseLayoutOffcuts(compacted, processedRequests, material, settings, maxStages);
          }
          chosen = optimizeBatch(chosen, grids, rebuild);
          const repeated = completeMixedGrid(chosen, grids, rebuild, 'repeat');
          if (repeated !== chosen) {
            chosen = reuseLayoutOffcuts(repeated, processedRequests, material, settings, maxStages);
          }
          const uniform = repeatUniformGrid(chosen, rebuild);
          if (uniform !== chosen) {
            chosen = reuseLayoutOffcuts(uniform, processedRequests, material, settings, maxStages);
            const row = improveRepeatedRow(chosen, rebuild);
            if (row) {
              chosen = reuseLayoutOffcuts(row.plan, processedRequests, material, settings, maxStages);
              for (let pass = 0; pass < 2; pass++) {
                const filled = repeatFilledRow(chosen, row.template, rebuild);
                if (filled === chosen) break;
                chosen = reuseLayoutOffcuts(filled, processedRequests, material, settings, maxStages);
              }
            }
          }
        }
      }
      const regrouped = chosen.map(sheet => compactStripUpward(sheet, settings));
      // Rebuild identical copies together or keep their original cut pattern.
      const bySignature = new Map<string, Set<string>>();
      chosen.forEach((sheet, index) => {
        const variants = bySignature.get(sheet.signature) ?? new Set<string>();
        variants.add(regrouped[index].signature);
        bySignature.set(sheet.signature, variants);
      });
      chosen = chosen.map((sheet, index) => bySignature.get(sheet.signature)!.size === 1 ? regrouped[index] : sheet);
      if (usePatternSearch && material.hasGrain && !material.subSizes?.length && requestsByType.size <= 100) {
        const batch = consolidateRuns(chosen, (sheet, parts) => rebuildColumnLayout(sheet, parts, settings, [], 0));
        consolidated = batch !== chosen;
        chosen = batch;
      }
      const travel = (s: Pick<OptimizedSheet, 'cuts'>) => s.cuts.reduce((sum, c) =>
        sum + Math.hypot(c.x2 - c.x1, c.y2 - c.y1), 0);
      if (!material.subSizes?.length && chosen.length === 1 && chosen[0].parts.length <= 24) {
        const sheet = chosen[0];
        const allowed = new Map(processedRequests.map(r => [r.instanceId, r.orientations]));
        const canTurn = (p: PlacedPart) => allowed.get(p.instanceId)?.some(o => o.rotated !== p.rotated) ?? false;
        for (const parts of endStrips(sheet, canTurn)) {
          const candidate = rebuildColumnLayout(sheet, parts, settings, 'shortest');
          if (candidate && largestReusableArea(candidate.offcuts) > largestReusableArea(chosen[0].offcuts) + EPS &&
            travel(candidate) <= travel(chosen[0]) + EPS) chosen = [candidate];
        }
        const aligned = chosen[0] === sheet && material.hasGrain && alignedRuns(sheet);
        if (aligned) {
          // Allow a one percent remnant trade for fewer cuts, with at
          // most one sheet width of additional travel.
          const candidate = rebuildColumnLayout(sheet, aligned, settings, 'shortest',
            largestReusableArea(sheet.offcuts) * 0.99);
          if (candidate && candidate.cuts.length < chosen[0].cuts.length &&
            travel(candidate) - travel(chosen[0]) <= sheet.sheetWidth) chosen = [candidate];
        }
      }
      if (material.hasGrain && !material.subSizes?.length && chosen.length > 1 && chosen.length < 8) {
        const rows = chosen.map(s => s.parts.length <= 24 ? repeatRow(s) : undefined);
        const key = (row: PlacedPart[]) => row.filter(p => p.y === chosen[0].trimTop)
          .map(p => [p.width, p.height].join()).sort().join('|');
        const pattern = rows[0] && key(rows[0]);
        if (pattern && rows.every(row => row && key(row) === pattern)) {
          const repeated = chosen.map((s, i) => rebuildColumnLayout(s, rows[i]!, settings, 'shortest'));
          if (repeated.every(s => s !== undefined) &&
            new Set(repeated.map(s => s.signature)).size <= new Set(chosen.map(s => s.signature)).size) chosen = repeated;
        }
      }
      if (material.hasGrain && !material.subSizes?.length) {
        // Score placements with the remnant guard on, independently of the
        // user's final saw order. Small jobs skip the batch planner below.
        const guarded = { ...settings, preferNormalStripCuts: false };
        chosen = chosen.map(sheet => {
          if (sheet.parts.length > 24 || !sheet.parts.some(p =>
            p.width !== sheet.parts[0].width || p.height !== sheet.parts[0].height)) return sheet;
          let best = sheet;
          if (!usePatternSearch || chosen.length === 1) {
            const plan = rebuildGuillotineCuts(sheet, sheet.parts, guarded, 'maximize');
            if (plan && travel(plan) < travel(sheet) - EPS) best = { ...sheet, ...plan };
          }
          for (const parts of gridWithEndStack(sheet)) {
            const candidate = rebuildColumnLayout(sheet, parts, guarded, 'maximize',
              largestReusableArea(best.offcuts));
            if (candidate && candidate.cuts.length <= best.cuts.length &&
              travel(candidate) < travel(best) - EPS) best = candidate;
          }
          return best;
        });
      }
    }
  }
  if (mode === 'normal' && material.subSizeMethod !== 'last_sheet_only') chosen.sort(fullestFirst);

  // Apply manual layout overrides & locked sheet flags
  const overrides = settings.manualPlacementOverrides || {};
  const lockedSet = new Set(settings.lockedSheetIds || []);
  chosen = chosen.map((sheet) => {
    const updatedParts = sheet.parts.map((part) => {
      const ov = overrides[part.instanceId];
      if (!ov) return part;
      const request = requests.find((r) => r.instanceId === part.instanceId);
      // A saved manual rotation must still obey the current panel/material rule.
      if (!request?.orientations.some((orientation) => orientation.rotated === ov.rotated)) return part;
      const w = ov.rotated !== part.rotated ? part.height : part.width;
      const h = ov.rotated !== part.rotated ? part.width : part.height;
      return {
        ...part,
        x: Math.max(0, Math.min(sheet.sheetLength - w, ov.x)),
        y: Math.max(0, Math.min(sheet.sheetWidth - h, ov.y)),
        width: w,
        height: h,
        rotated: ov.rotated,
      };
    });
    return {
      ...sheet,
      parts: updatedParts,
      locked: lockedSet.has(sheet.id),
    };
  });

  // Group identical sheet layouts into single entries with `repeatCount`
  const grouped: OptimizedSheet[] = [];
  const automaticNormal = mode === 'normal' && wastagePlacement === 'maximize' && !lockedSet.size &&
    !Object.keys(overrides).length && !processedRequests.some(r => r.compositeParts);
  for (const sheet of chosen) {
    const first = automaticNormal && material.hasGrain && !material.subSizes?.length
      ? firstColumnRow(sheet) : undefined;
    const numbered = numberLayoutParts(sheet.parts, first);
    const hasOverride = sheet.parts.some((p) => Boolean(overrides[p.instanceId]));
    const existing = !hasOverride && !sheet.locked
      ? grouped.find((g) => g.signature === sheet.signature && !g.locked)
      : undefined;
    if (existing) {
      existing.repeatCount += 1;
      (existing.repeatedParts ??= []).push(numbered);
    } else {
      grouped.push({ ...sheet, parts: numbered });
    }
  }

  if (automaticNormal) {
    if (consolidated) orderRuns(grouped);
    else if (material.hasGrain && !material.subSizes?.length) orderNormalLayouts(grouped);
    assignIdenticalRows(grouped, requests);
    if (usePatternSearch && chosen.length > 1 && !material.subSizes?.length) {
      for (const sheet of grouped) {
        if (sheet.parts.length > 24) continue;
        const plan = rebuildGuillotineCuts(sheet, sheet.parts, settings, 'maximize');
        if (!plan) continue;
        sheet.cuts = plan.cuts;
        sheet.offcuts = plan.offcuts;
      }
    }
  }
  return grouped;
}

// Number identical input rows in layout order. On a repeated layout, fill
// every copy of one position before advancing to the next position.
function assignIdenticalRows(sheets: OptimizedSheet[], requests: PartRequest[]) {
  const families = new Map<string, PartRequest[]>();
  const byInstance = new Map<string, PartRequest[]>();
  for (const request of requests) {
    if (request.grainMatchGroup) continue;
    const { instanceId, panelId, partIndex, panelUniqueNumber, ...spec } = request;
    const key = JSON.stringify(spec);
    if (!families.has(key)) families.set(key, []);
    const family = families.get(key)!;
    family.push(request);
    byInstance.set(instanceId, family);
  }
  const positions = new Map<PartRequest[], PlacedPart[]>();
  for (const sheet of sheets) {
    const copies = [sheet.parts, ...(sheet.repeatedParts ?? [])];
    for (const [i, first] of sheet.parts.entries()) {
      for (const parts of copies) {
        const p = parts[i]?.x === first.x && parts[i]?.y === first.y ? parts[i] :
          parts.find(q => q.x === first.x && q.y === first.y);
        if (!p) continue;
        const family = byInstance.get(p.instanceId);
        if (!family || family[0].panelId === family.at(-1)!.panelId) continue;
        if (!positions.has(family)) positions.set(family, []);
        positions.get(family)!.push(p);
      }
    }
  }
  for (const [family, parts] of positions) {
    if (parts.length !== family.length || new Set(parts.map(p => p.instanceId)).size !== family.length) continue;
    parts.forEach((part, i) => {
      const { instanceId, panelId, partIndex } = family[i];
      Object.assign(part, { instanceId, panelId, partIndex });
    });
  }
}

/**
 * Main entry point: Runs the MaxCut 2D Guillotine Optimization across all enabled panels.
 */
function replayReferenceLayouts(
  requests: Record<string, PartRequest[]>, materials: Record<string, SheetMaterial>, settings: OptimizationSettings,
): OptimizedSheet[] | undefined {
  if (settings.mode !== 'normal' || !Array.isArray(settings.referenceLayouts) ||
    !settings.referenceLayouts.length || Object.keys(settings.manualPlacementOverrides ?? {}).length) return;
  const available = new Map<string, PartRequest[]>();
  for (const request of Object.values(requests).flat()) {
    if (request.grainMatchGroup) return;
    const group = available.get(request.panelId) ?? [];
    group.push(request);
    available.set(request.panelId, group);
  }
  const sheets: OptimizedSheet[] = [];
  for (const layout of settings.referenceLayouts) {
    const material = materials[layout?.materialId];
    if (!material || !Array.isArray(layout.parts) || !layout.parts.length || !Array.isArray(layout.cuts) ||
      !Number.isSafeInteger(layout.repeatCount) || layout.repeatCount < 1) return;
    const parts: PlacedPart[] = [];
    const repeatedParts: PlacedPart[][] = [];
    const symbols = new Map<string, number>();
    const grouping = { size: true, grooving: true, holes: true, edging: true, labeling: false };
    for (const placement of layout.parts) {
      if (!placement || !Number.isFinite(placement.x) || !Number.isFinite(placement.y) ||
        (placement.symbol !== undefined && (!Number.isSafeInteger(placement.symbol) || placement.symbol < 1)) ||
        !Array.isArray(placement.panelIds) || placement.panelIds.length !== layout.repeatCount) return;
      let representative: PlacedPart | undefined;
      let representativeKey: string | undefined;
      for (const [copy, id] of placement.panelIds.entries()) {
        const request = available.get(id)?.pop();
        const orientation = request?.orientations.find(o => o.rotated === placement.rotated);
        if (!request || request.materialId !== layout.materialId || !orientation) return;
        const { orientations, canRotate, compositeParts, rotationMode, materialId, ...fields } = request;
        const part = { ...fields, x: placement.x, y: placement.y, width: orientation.w,
          height: orientation.h, rotated: orientation.rotated };
        const key = buildPartGroupingKey({ ...part, x: 0, y: 0 }, grouping);
        if (representative && key !== representativeKey) return;
        const size = cuttingSizeKey(part);
        if (!symbols.has(size)) symbols.set(size, symbols.size + 1);
        const labeledPart = { ...part, panelUniqueNumber: placement.symbol ?? symbols.get(size)! };
        if (copy === 0) representative = labeledPart;
        else (repeatedParts[copy - 1] ??= []).push(labeledPart);
        representativeKey = key;
      }
      parts.push(representative!);
    }
    const cuts: CutLine[] = [];
    const offcuts: OffcutRect[] = [];
    const addCut = (axis: 'x' | 'y', at: number, from: number, to: number, stage: number, label: string) => {
      cuts.push({ step: cuts.length + 1, x1: axis === 'x' ? at : from, x2: axis === 'x' ? at : to,
        y1: axis === 'y' ? at : from, y2: axis === 'y' ? at : to, stage, label,
        orientation: axis === 'x' ? 'vertical' : 'horizontal', kerf: material.kerf });
    };
    const right = material.length - material.trimRight;
    const bottom = material.width - material.trimBottom;
    if (material.trimTop > EPS) addCut('y', material.trimTop, 0, material.length, 0, 'Trim Top');
    if (material.trimBottom > EPS) addCut('y', bottom, 0, material.length, 0, 'Trim Bottom');
    if (material.trimLeft > EPS) addCut('x', material.trimLeft, material.trimTop, bottom, 0, 'Trim Left');
    if (material.trimRight > EPS) addCut('x', right, material.trimTop, bottom, 0, 'Trim Right');
    let nextCut = 0;
    const divide = (pieces: PlacedPart[], x: number, y: number, endX: number, endY: number, stage: number): boolean => {
      if (!pieces.length) {
        const width = endX - x, height = endY - y;
        if (width > .25 && height > .25) offcuts.push({ x, y, width, height,
          isReusable: width >= settings.minReusableOffcutDimension && height >= settings.minReusableOffcutDimension });
        return true;
      }
      if (pieces.some(p => p.x < x - EPS || p.y < y - EPS ||
        p.x + p.width > endX + EPS || p.y + p.height > endY + EPS)) return false;
      const p = pieces[0];
      if (pieces.length === 1 && [p.x - x, p.y - y, p.x + p.width - endX, p.y + p.height - endY]
        .every(delta => Math.abs(delta) < EPS)) return true;
      const cut = layout.cuts[nextCut++];
      if (!cut || (cut.axis !== 'x' && cut.axis !== 'y') || !Number.isFinite(cut.at)) return false;
      const { axis, at } = cut;
      const size = axis === 'x' ? 'width' : 'height';
      const start = axis === 'x' ? x : y, end = axis === 'x' ? endX : endY;
      if (at <= start + EPS || at >= end - EPS) return false;
      const first = pieces.filter(piece => piece[axis] + piece[size] <= at + EPS);
      const next = at + material.kerf;
      const second = pieces.filter(piece => piece[axis] >= next - EPS);
      if (first.length + second.length !== pieces.length) return false;
      addCut(axis, at, axis === 'x' ? y : x, axis === 'x' ? endY : endX, stage, 'Reference cut');
      return axis === 'x'
        ? divide(first, x, y, at, endY, stage + 1) && divide(second, next, y, endX, endY, stage + 1)
        : divide(first, x, y, endX, at, stage + 1) && divide(second, x, next, endX, endY, stage + 1);
    };
    if (!divide(parts, material.trimLeft, material.trimTop, right, bottom, 1) || nextCut !== layout.cuts.length) return;
    const usedAreaSqIn = parts.reduce((sum, part) => sum + part.width * part.height, 0);
    const totalSheetAreaSqIn = material.length * material.width;
    const yieldPercent = 100 * usedAreaSqIn / totalSheetAreaSqIn;
    const id = `${material.id}-sheet-${sheets.length + 1}`;
    sheets.push({ id, materialId: material.id, materialName: material.name,
      sheetLength: material.length, sheetWidth: material.width, kerf: material.kerf,
      trimTop: material.trimTop, trimBottom: material.trimBottom, trimLeft: material.trimLeft, trimRight: material.trimRight,
      parts, cuts, offcuts, usedAreaSqIn, totalSheetAreaSqIn, yieldPercent, wastePercent: 100 - yieldPercent,
      repeatCount: layout.repeatCount, repeatedParts, signature: id, locked: settings.lockedSheetIds?.includes(id) });
  }
  return [...available.values()].some(parts => parts.length) ? undefined : sheets;
}

export function runOptimization(
  panels: PanelItem[],
  materials: SheetMaterial[],
  edgingMaterials: EdgingMaterial[],
  settings: OptimizationSettings,
  grainMatchGroups: GrainMatchGroupDef[] = []
): OptimizationResult {
  const materialMap: Record<string, SheetMaterial> = {};
  for (const m of materials) {
    materialMap[m.id] = m;
  }

  const edgingMap: Record<string, EdgingMaterial> = {};
  for (const e of edgingMaterials) {
    edgingMap[e.id] = e;
  }

  const requestsByMaterial: Record<string, PartRequest[]> = {};
  const unplacedParts: OptimizationResult['unplacedParts'] = [];
  let uniquePanelCounter = 1;

  for (const panel of panels) {
    if (!panel.enabled || panel.quantity <= 0) continue;

    const mat = materialMap[panel.materialId];
    if (!mat) {
      unplacedParts.push({
        panelId: panel.id,
        name: panel.name,
        reason: 'Assigned sheet material not found',
        count: panel.quantity,
      });
      continue;
    }

    const usableW = mat.length - mat.trimLeft - mat.trimRight;
    const usableH = mat.width - mat.trimTop - mat.trimBottom;

    const dims = computePanelDimensions(
      panel,
      edgingMap,
      settings.subtractEdgingFromCutSize
    );

    const rawOrientations = getAllowedOrientations(
      dims.cutLength,
      dims.cutWidth,
      panel.grain,
      mat.hasGrain,
      panel.rotationMode
    );

    const validOrientations = rawOrientations.filter(
      (o) => o.w <= usableW + EPS && o.h <= usableH + EPS
    );

    if (validOrientations.length === 0) {
      unplacedParts.push({
        panelId: panel.id,
        name: panel.name,
        reason: `Cut size (${(dims.cutLength * 25.4).toFixed(1)}mm × ${(dims.cutWidth * 25.4).toFixed(
          1
        )}mm) exceeds usable trimmed sheet area (${(usableW * 25.4).toFixed(1)}mm × ${(usableH * 25.4).toFixed(
          1
        )}mm) or violates grain direction`,
        count: panel.quantity,
      });
      continue;
    }

    if (!requestsByMaterial[mat.id]) {
      requestsByMaterial[mat.id] = [];
    }

    const panelNum = uniquePanelCounter++;
    for (let q = 1; q <= panel.quantity; q++) {
      requestsByMaterial[mat.id].push({
        instanceId: `${panel.id}-${q}`,
        panelId: panel.id,
        partIndex: q,
        panelUniqueNumber: panelNum,
        name: panel.name,
        groupTag: panel.groupTag,
        materialId: mat.id,
        finishedLength: dims.finishedLength,
        finishedWidth: dims.finishedWidth,
        cutLength: dims.cutLength,
        cutWidth: dims.cutWidth,
        grain: panel.grain,
        rotationMode: panel.rotationMode,
        grainMatchGroup: panel.grainMatchGroup,
        grainMatchPosition: panel.grainMatchPosition,
        edging: panel.edging,
        longExpansion: panel.longExpansion,
        shortExpansion: panel.shortExpansion,
        holes: panel.holes,
        holesList: panel.holesList,
        grooving: panel.grooving,
        groovesList: panel.groovesList,
        notes: panel.notes,
        canRotate: validOrientations.length > 1,
        orientations: validOrientations,
      });
    }
  }

  const referenceSheets = !unplacedParts.length && replayReferenceLayouts(requestsByMaterial, materialMap, settings);
  const allGroupedSheets: OptimizedSheet[] = referenceSheets || [];

  for (const [matId, reqs] of referenceSheets ? [] : Object.entries(requestsByMaterial)) {
    const mat = materialMap[matId];
    if (!mat || reqs.length === 0) continue;
    let optimized = optimizeForMaterial(reqs, mat, settings, grainMatchGroups);
    // Expanding the solver's pattern pool can change its search path and
    // exhaust the time budget before finding a smaller feasible plan.
    if (settings.engine === 'packing_solver' && settings.mode === 'normal' &&
        hasBoardPatternSolver() && reqs.length >= MIN_PATTERN_SEARCH_PARTS &&
        !mat.subSizes?.length && !settings.lockedSheetIds?.length &&
        !Object.keys(settings.manualPlacementOverrides ?? {}).length) {
      const count = optimized.reduce((sum, s) => sum + s.repeatCount, 0);
      const area = optimized.reduce((sum, s) => sum + s.usedAreaSqIn * s.repeatCount, 0);
      const usable = (mat.length - mat.trimLeft - mat.trimRight) * (mat.width - mat.trimTop - mat.trimBottom);
      if (count > 1 && area <= (count - 1) * usable + EPS) {
        const baseline = optimizeForMaterial(reqs, mat, { ...settings, engine: 'legacy' }, grainMatchGroups);
        const placed = baseline.reduce((sum, s) => sum + s.parts.length * s.repeatCount, 0);
        if (placed === reqs.length && baseline.reduce((sum, s) => sum + s.repeatCount, 0) < count) {
          optimized = baseline;
        }
      }
    }
    allGroupedSheets.push(...optimized);
  }
  allGroupedSheets.sort((a, b) => a.materialName.localeCompare(b.materialName, undefined, { sensitivity: 'base' }));

  let totalPhysicalSheets = 0;
  let totalPartsPlaced = 0;
  let totalCuts = 0;
  let totalUsedArea = 0;
  let totalSheetArea = 0;

  for (const s of allGroupedSheets) {
    totalPhysicalSheets += s.repeatCount;
    totalPartsPlaced += s.parts.length * s.repeatCount;
    totalCuts += s.cuts.length * s.repeatCount;
    totalUsedArea += s.usedAreaSqIn * s.repeatCount;
    totalSheetArea += s.totalSheetAreaSqIn * s.repeatCount;
  }

  const overallYieldPercent =
    totalSheetArea > 0 ? (totalUsedArea / totalSheetArea) * 100 : 0;

  const edgingTotalsByMaterial = calculateEdgingTotals(
    panels,
    edgingMaterials,
    settings.subtractEdgingFromCutSize
  );

  return {
    sheets: allGroupedSheets,
    usesReferenceLayouts: Boolean(referenceSheets),
    unplacedParts,
    totalPhysicalSheets,
    totalPartsPlaced,
    totalCuts,
    overallYieldPercent,
    seedUsed: settings.optimizationSeed ?? 1854737584,
    engineUsed: settings.engine || 'legacy',
    edgingTotalsByMaterial,
  };
}
