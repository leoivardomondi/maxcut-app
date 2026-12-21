import runtimeUrl from 'highs/runtime?url';
import { hasBoardPatternSolver, initializeBoardPatternSolver, MIN_PATTERN_SEARCH_PARTS } from './boardPatternSelection';
import type { OptimizationSettings, PanelItem } from './types';

let loading: Promise<void> | undefined;

export async function warmupBoardOptimization() {
  if (hasBoardPatternSolver()) return true;
  loading ??= initializeBoardPatternSolver(runtimeUrl).finally(() => { loading = undefined; });
  try {
    await loading;
    return true;
  } catch (error) {
    console.warn('Could not load the board pattern solver in this context.', error);
    return false;
  }
}

export async function prepareBoardOptimization(panels: PanelItem[], settings: OptimizationSettings) {
  if (hasBoardPatternSolver() || settings.mode !== 'normal' ||
    settings.lockedSheetIds?.length || Object.keys(settings.manualPlacementOverrides ?? {}).length ||
    panels.reduce((sum, panel) => sum + (panel.enabled ? panel.quantity : 0), 0) < MIN_PATTERN_SEARCH_PARTS) return true;

  return warmupBoardOptimization();
}
