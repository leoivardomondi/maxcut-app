import { readFileSync, writeFileSync } from 'node:fs';
import { runOptimization as updated } from '../src/core/guillotineOptimizer';
import type { OptimizedSheet, PlacedPart, PanelItem, SheetMaterial, EdgingMaterial, OptimizationSettings } from '../src/core/types';
const { runOptimization: previous } = await import('../artifacts/layout-audit/previous-optimizer.mjs');
const job = JSON.parse(readFileSync('src/core/__tests__/fixtures/smart-class-375.json', 'utf8')) as {
  panels: PanelItem[]; materials: SheetMaterial[]; edgingMaterials: EdgingMaterial[]; settings: OptimizationSettings;
};
const mm = (n: number) => Math.round(n * 25.4 * 1000) / 1000;
const geometry = (sheet: OptimizedSheet) => JSON.stringify([
  mm(sheet.sheetLength), mm(sheet.sheetWidth),
  sheet.parts.map(p => [mm(p.x),mm(p.y),mm(p.width),mm(p.height)].join(',')).sort(),
]);
const machining = (p: PlacedPart) => [p.edging, p.grooving, p.holes, p.groovesList, p.holesList];
const unlabelled = (sheet: OptimizedSheet) => JSON.stringify([
  geometry(sheet), sheet.parts.map(p => JSON.stringify([mm(p.x),mm(p.y),mm(p.width),mm(p.height),machining(p)])).sort(),
]);
const results: any = {};
for (const [version, run] of [['previous',previous],['updated',updated],['updated_grain_matched',updated]] as const) {
  const sourceMaterials = job.materials.map(m => version === 'updated_grain_matched'
    ? {...m, hasGrain: !m.name.startsWith('Dark Grey'), thickness:m.name.startsWith('Backer') ? 3/25.4 : m.thickness} : m);
  const panels = job.panels.map(p => version === 'updated_grain_matched' && sourceMaterials.find(m=>m.id===p.materialId)?.hasGrain
    ? {...p, grain:'length' as const} : p);
  const result = run(panels, sourceMaterials, job.edgingMaterials, job.settings);
  const materials = sourceMaterials.map(material => {
    const sheets: OptimizedSheet[] = result.sheets.filter((s: OptimizedSheet) => s.materialId === material.id);
    const groups = new Map<string, number[]>();
    sheets.forEach((s,i) => groups.set(geometry(s),[...(groups.get(geometry(s))??[]),i+1]));
    return { name: material.name, hasGrain: material.hasGrain, thicknessMm: mm(material.thickness),
      sheets: sheets.reduce((n,s) => n+s.repeatCount,0), reportedLayouts:sheets.length,
      geometryLayouts: groups.size, unlabelledLayouts: new Set(sheets.map(unlabelled)).size,
      rotatedPanels: sheets.reduce((n,s) => n+s.parts.filter(p=>p.rotated).length*s.repeatCount,0),
      duplicateGeometryGroups: [...groups.values()].filter(g=>g.length>1),
      repeats: sheets.map(s=>s.repeatCount),
      layouts: sheets.map((s,i)=>({...s, materialLayout:i+1})),
    };
  });
  results[version] = { sheets:result.totalPhysicalSheets, reportedLayouts: result.sheets.length,
    waste:100-result.overallYieldPercent, materials };
  console.log(version, JSON.stringify(materials.map(({layouts,...summary})=>summary), null, 2));
}
writeFileSync('artifacts/layout-audit/app-layouts.json',JSON.stringify(results,null,2));
