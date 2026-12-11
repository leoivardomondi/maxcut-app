import { readFileSync } from 'node:fs';
import { runOptimization } from '../src/core/guillotineOptimizer';
import { initializeBoardPatternSolver } from '../src/core/boardPatternSelection';
import type { PanelItem, SheetMaterial, EdgingMaterial, OptimizationSettings } from '../src/core/types';

const projectArgument = process.argv.find(arg => arg.startsWith('--project='));
await initializeBoardPatternSolver();
const job = JSON.parse(readFileSync(projectArgument?.slice('--project='.length) ||
  'src/core/__tests__/fixtures/smart-class-375.json', 'utf8')) as {
  panels: PanelItem[]; materials: SheetMaterial[]; edgingMaterials: EdgingMaterial[];
  settings: OptimizationSettings;
};
for (const engine of (process.argv.includes('--legacy-only') ? ['legacy'] : ['legacy', 'new_beta', 'packing_solver']) as ('legacy' | 'new_beta' | 'packing_solver')[]) {
  const start = performance.now();
  const result = runOptimization(job.panels, job.materials, job.edgingMaterials, { ...job.settings, engine });
  if (process.argv.includes('--layouts')) {
    console.log(result.sheets.filter(s => s.materialName.startsWith('Summer')).map(s => ({
      repeat: s.repeatCount, yield: s.yieldPercent.toFixed(1),
      parts: s.parts.map(p => `${Math.round(p.width * 25.4)}x${Math.round(p.height * 25.4)}`).join(', '),
    })));
  }
  console.log(JSON.stringify({ engine, ms: Math.round(performance.now() - start),
    sheets: result.totalPhysicalSheets, layouts: result.sheets.length, panels: result.totalPartsPlaced,
    waste: 100 - result.overallYieldPercent, unplaced: result.unplacedParts,
    materials: job.materials.map(m => ({name: m.name,
      sheets: result.sheets.filter(s => s.materialId === m.id).reduce((n,s) => n + s.repeatCount, 0),
      layouts: result.sheets.filter(s => s.materialId === m.id).length,
    })),
  }, null, 2));
}
