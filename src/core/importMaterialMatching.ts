import type { ParsedMc3Result } from './maxcutProjectFile';
import type { EdgingMaterial, SheetMaterial } from './types';

export interface ImportedMaterialReference {
  id: string;
  name: string;
  kind: 'sheet' | 'edging';
  thicknessFromName?: number;
}
export type ImportedProjectData = NonNullable<ParsedMc3Result['data']>;
export const materialReferenceKey = (ref: ImportedMaterialReference) => `${ref.kind}:${ref.id}`;
const normalized = (s?: string) => (s || '').trim().replace(/\s+/g, ' ').toLocaleLowerCase();
const cleanAlphaNum = (s?: string) =>
  (s || '')
    .toLocaleLowerCase()
    .replace(/[^a-z0-9.]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
const stripTrailingThickness = (s: string) =>
  s.replace(/(?:^|\s)\d+(?:\.\d+)?\s*mm$/i, '').trim();
const extractMmFromText = (s?: string): number | undefined => {
  const m = (s || '').match(/(?:^|\s)(\d+(?:\.\d+)?)\s*mm\b/i);
  if (!m) return undefined;
  const n = Number(m[1]);
  return Number.isFinite(n) && n > 0 ? n : undefined;
};

/**
 * Smart case-insensitive replacement suggester for the Unrecognized Materials dialog.
 * Matches e.g. "WHITE WATERPROOF" -> "White Waterproof 18mm",
 * "COIMBRA WATERPROOF" -> "Coimbra Waterproof 18mm",
 * "MARINE BOARD" -> "Marine Board 18mm".
 */
export function suggestMaterialReplacement<
  T extends { id: string; name: string; code?: string; importCode?: string; thickness?: number }
>(
  ref: Pick<ImportedMaterialReference, 'id' | 'name' | 'kind'>,
  library: T[]
): T | undefined {
  const refClean = cleanAlphaNum(ref.name);
  if (!refClean || library.length === 0) return undefined;

  const refNoMm = stripTrailingThickness(refClean);
  const refMm = extractMmFromText(ref.name);
  const refTokens = refNoMm.split(' ').filter(Boolean);
  if (refTokens.length === 0) return undefined;

  const preferredMm = refMm ?? (ref.kind === 'sheet' ? 18 : 1);

  let best: { item: T; score: number } | undefined;

  for (const item of library) {
    const aliases = [item.name, item.code, item.importCode].filter(Boolean) as string[];
    const itemMm =
      extractMmFromText(item.name) ??
      (typeof item.thickness === 'number' && item.thickness > 0
        ? Math.round(item.thickness * 25.4 * 10) / 10
        : undefined);

    // If the source explicitly requested a thickness (e.g. 9mm), penalize conflicting thickness heavily
    const thicknessBonus =
      refMm !== undefined
        ? itemMm !== undefined && Math.abs(itemMm - refMm) < 0.25
          ? 25
          : itemMm !== undefined
            ? -60
            : 0
        : itemMm !== undefined && Math.abs(itemMm - preferredMm) < 0.25
          ? 8
          : 0;

    let itemScore = -Infinity;

    for (const alias of aliases) {
      const candClean = cleanAlphaNum(alias);
      if (!candClean) continue;
      const candNoMm = stripTrailingThickness(candClean);
      const candTokens = candNoMm.split(' ').filter(Boolean);

      // Tier 1: Exact case-insensitive normalized match
      if (candClean === refClean) {
        itemScore = Math.max(itemScore, 1000 + thicknessBonus);
        continue;
      }

      // Tier 2: Exact case-insensitive match ignoring trailing thickness (e.g. "WHITE WATERPROOF" == "White Waterproof 18mm")
      if (refNoMm && candNoMm === refNoMm) {
        itemScore = Math.max(itemScore, 900 + thicknessBonus);
        continue;
      }

      // Tier 3: Prefix match (e.g. "WHITE WATERPROOF" -> "White Waterproof MDF 18mm")
      if (refNoMm && candNoMm.startsWith(`${refNoMm} `)) {
        const extraLenPenalty = Math.min(40, candNoMm.length - refNoMm.length);
        itemScore = Math.max(itemScore, 750 - extraLenPenalty + thicknessBonus);
        continue;
      }

      // Tier 4: All tokens of ref appear in candidate (order-independent, case-insensitive)
      if (candTokens.length > 0 && refTokens.every((t) => candTokens.includes(t))) {
        const ratio = refTokens.length / candTokens.length;
        if (ratio >= 0.5) {
          itemScore = Math.max(itemScore, 500 + Math.round(ratio * 150) + thicknessBonus);
        }
      }
    }

    if (itemScore > 0 && (!best || itemScore > best.score)) {
      best = { item, score: itemScore };
    }
  }

  return best?.item;
}

export function sheetThicknessFromName(name: string): number | undefined {
  // A trailing single measurement can be a stock thickness. Avoid taking
  // the width of a panel-size expression such as "2440 x 1220 mm".
  const match = name.match(/(?:^|\s)(\d+(?:\.\d+)?)\s*mm\s*$/i);
  if (!match || /[\d.]\s*[x×]\s*$/i.test(name.slice(0, match.index))) return;
  const thickness = Number(match[1]);
  if (Number.isFinite(thickness) && thickness > 0) return thickness / 25.4;
}

export function findExactMaterial<T extends { id: string; name: string; code?: string; importCode?: string }>(
  ref: Pick<ImportedMaterialReference, 'id' | 'name'>, library: T[]
): T | undefined {
  const byId = library.find(m => m.id === ref.id);
  if (byId) return byId;
  const name = normalized(ref.name);
  if (!name) return undefined;
  const candidates = library.filter(m => [m.name, m.code, m.importCode].some(value => normalized(value) === name));
  // Ambiguous names and partial names require a choice, never a guessed match.
  return candidates.length === 1 ? candidates[0] : undefined;
}

export function resolveImportMaterials(
  data: ImportedProjectData, sheets: SheetMaterial[], edges: EdgingMaterial[],
  replacements: Record<string, string> = {}
): { data: ImportedProjectData; missing: ImportedMaterialReference[] } {
  const sheetMap = new Map<string, string>();
  const edgeMap = new Map<string, string>();
  const missing: ImportedMaterialReference[] = [];
  const refs = new Map((data.materialReferences || []).map(ref => [materialReferenceKey(ref), ref]));
  const embeddedSheets = new Set((data.materials || []).map(m => m.id));
  const resolvedSheets = new Map((data.materials || []).map(material => [material.id, material]));
  const embeddedEdges = new Set((data.edgingMaterials || []).map(m => m.id));
  for (const panel of data.panels || []) {
    if (!embeddedSheets.has(panel.materialId) && !refs.has(`sheet:${panel.materialId}`)) {
      refs.set(`sheet:${panel.materialId}`, {kind:'sheet', id:panel.materialId, name:panel.materialId || '(No material)'});
    }
    for (const id of Object.values(panel.edging || {})) {
      if (id && !embeddedEdges.has(id) && !refs.has(`edging:${id}`)) refs.set(`edging:${id}`, {kind:'edging',id,name:id});
    }
  }
  for (const item of data.edgingItems || []) {
    const id = item.edgingMaterialId;
    if (!embeddedEdges.has(id) && !refs.has(`edging:${id}`)) refs.set(`edging:${id}`, {kind:'edging', id, name:id});
  }
  for (const ref of refs.values()) {
    const library: (SheetMaterial | EdgingMaterial)[] = ref.kind === 'sheet' ? sheets : edges;
    const selectedId = replacements[materialReferenceKey(ref)];
    const matched = selectedId ? library.find(m => m.id === selectedId) : findExactMaterial(ref, library);
    if (!matched) missing.push(ref);
    else if (ref.kind === 'sheet') {
      sheetMap.set(ref.id, matched.id);
      if (!selectedId && !resolvedSheets.has(matched.id) && normalized(ref.name) === normalized(matched.name)) {
        const material = matched as SheetMaterial;
        const thickness = ref.thicknessFromName;
        if (thickness !== undefined && thickness !== material.thickness) {
          resolvedSheets.set(material.id, { ...material, thickness });
        }
      }
    } else edgeMap.set(ref.id, matched.id);
  }
  return {
    missing,
    data: {
      ...data,
      materials: resolvedSheets.size ? [...resolvedSheets.values()] : data.materials,
      materialReferences: missing,
      panels: data.panels?.map(panel => ({
        ...panel, materialId: sheetMap.get(panel.materialId) || panel.materialId,
        edging: Object.fromEntries(Object.entries(panel.edging || {}).map(([side,id]) => [side,id ? edgeMap.get(id) || id : id])),
      })),
      edgingItems: data.edgingItems?.map(item => ({...item, edgingMaterialId:edgeMap.get(item.edgingMaterialId) || item.edgingMaterialId})),
    },
  };
}

export function mergeMaterialLibrary<T extends { id: string }>(library: T[], embedded: T[] = []): T[] {
  const byId = new Map(library.map(material => [material.id, material]));
  embedded.forEach(material => byId.set(material.id, material));
  return [...byId.values()];
}
