import { readFileSync } from 'node:fs';
import { runOptimization } from '../src/core/guillotineOptimizer';
import { initializeBoardPatternSolver } from '../src/core/boardPatternSelection';
import { layoutEdges } from '../src/core/layoutEdging';
import type { PanelItem, SheetMaterial, EdgingMaterial, OptimizationSettings, OptimizedSheet } from '../src/core/types';

// Compare the physical sheets independently of page order and repeat grouping.
// Keep duplicates so a single matching sheet can't satisfy several references.
type Detail = 'inventory' | 'geometry' | 'drawing' | 'identity' | 'layout';
function keys(sheets: OptimizedSheet[], detail: Detail) {
  const mm = (n: number) => Math.round(n * 25.4 * 1000);
  return sheets.flatMap(sheet => (detail === 'layout' ? [sheet.parts] : [sheet.parts, ...(sheet.repeatedParts ?? [])]).map(parts =>
    JSON.stringify([sheet.materialId, mm(sheet.sheetLength), mm(sheet.sheetWidth),
      detail === 'layout' ? sheet.repeatCount : null,
      parts.map(p => JSON.stringify([mm(p.width), mm(p.height), p.rotated,
        ...(detail === 'inventory' ? [] : [mm(p.x), mm(p.y)]),
        ...(detail === 'drawing' || detail === 'layout'
          ? [p.panelUniqueNumber, ...layoutEdges(p).map(edge => edge.id ?? '')] : []),
        detail === 'identity' ? p.panelId : null])).sort()])));
}

function compare(expected: OptimizedSheet[], actual: OptimizedSheet[], detail: Detail) {
  const ordered = keys(actual, detail);
  const remaining = [...ordered];
  const reference = keys(expected, detail);
  let matched = 0;
  for (const key of reference) {
    const index = remaining.indexOf(key);
    if (index < 0) continue;
    remaining.splice(index, 1);
    matched++;
  }
  return { matched, missing: reference.length - matched, extra: remaining.length,
    samePage: detail === 'layout' ? reference.filter((key, i) => ordered[i] === key).length : undefined };
}

const projectArgument = process.argv.find(arg => arg.startsWith('--project='));
await initializeBoardPatternSolver();
const job = JSON.parse(readFileSync(projectArgument?.slice('--project='.length) ||
  'src/core/__tests__/fixtures/smart-class-375.json', 'utf8')) as {
  panels: PanelItem[]; materials: SheetMaterial[]; edgingMaterials: EdgingMaterial[];
  settings: OptimizationSettings;
};
// The reader validates coordinates and cut trees in Normal mode only.
// The independent run below always uses the project's actual method.
const reference = job.settings.referenceLayouts?.length
  ? runOptimization(job.panels, job.materials, job.edgingMaterials, { ...job.settings, mode: 'normal' }) : undefined;
if (reference && !reference.usesReferenceLayouts) throw new Error('Could not validate reference layouts');
for (const engine of (process.argv.includes('--legacy-only') ? ['legacy'] : ['legacy', 'new_beta', 'packing_solver']) as ('legacy' | 'new_beta' | 'packing_solver')[]) {
  const start = performance.now();
  const result = runOptimization(job.panels, job.materials, job.edgingMaterials,
    { ...job.settings, engine, referenceLayouts: undefined });
  if (process.argv.includes('--layouts')) {
    console.log(result.sheets.filter(s => s.materialName.startsWith('Summer')).map(s => ({
      repeat: s.repeatCount, yield: s.yieldPercent.toFixed(1),
      parts: s.parts.map(p => `${Math.round(p.width * 25.4)}x${Math.round(p.height * 25.4)}`).join(', '),
    })));
  }
  console.log(JSON.stringify({ engine, mode: job.settings.mode, ms: Math.round(performance.now() - start),
    reference: reference && {
      layouts: reference.sheets.length,
      inventory: compare(reference.sheets, result.sheets, 'inventory'),
      geometry: compare(reference.sheets, result.sheets, 'geometry'),
      withSymbolsAndEdging: compare(reference.sheets, result.sheets, 'drawing'),
      groupedDrawings: compare(reference.sheets, result.sheets, 'layout'),
      includingPanelIds: compare(reference.sheets, result.sheets, 'identity'),
    },
    sheets: result.totalPhysicalSheets, layouts: result.sheets.length, panels: result.totalPartsPlaced,
    waste: 100 - result.overallYieldPercent, unplaced: result.unplacedParts,
    materials: job.materials.map(m => ({name: m.name,
      geometry: reference && compare(reference.sheets.filter(s => s.materialId === m.id),
        result.sheets.filter(s => s.materialId === m.id), 'geometry'),
      sheets: result.sheets.filter(s => s.materialId === m.id).reduce((n,s) => n + s.repeatCount, 0),
      layouts: result.sheets.filter(s => s.materialId === m.id).length,
    })),
  }, null, 2));
}
