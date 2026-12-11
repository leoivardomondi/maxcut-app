import type { ParsedMc3Result } from './maxcutProjectFile';
import type { EdgingMaterial, SheetMaterial } from './types';

export interface ImportedMaterialReference {
  id: string;
  name: string;
  kind: 'sheet' | 'edging';
}
export type ImportedProjectData = NonNullable<ParsedMc3Result['data']>;
export const materialReferenceKey = (ref: ImportedMaterialReference) => `${ref.kind}:${ref.id}`;
const normalized = (s?: string) => (s || '').trim().replace(/\s+/g, ' ').toLocaleLowerCase();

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
    else (ref.kind === 'sheet' ? sheetMap : edgeMap).set(ref.id, matched.id);
  }
  return {
    missing,
    data: {
      ...data,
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
