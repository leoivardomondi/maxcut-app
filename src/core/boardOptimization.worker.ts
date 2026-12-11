import runtimeUrl from 'highs/runtime?url';
import { initializeBoardPatternSolver } from './boardPatternSelection';
import { runOptimization } from './guillotineOptimizer';

self.onmessage = async (event: MessageEvent<Parameters<typeof runOptimization>>) => {
  try {
    const [panels, , , settings] = event.data;
    if (settings.mode === 'normal' && panels.reduce((sum, panel) => sum + (panel.enabled ? panel.quantity : 0), 0) >= 30 &&
      !Object.keys(settings.manualPlacementOverrides ?? {}).length && !settings.lockedSheetIds?.length) {
      // The basic optimizer remains available if the optional solver cannot load.
      await initializeBoardPatternSolver(runtimeUrl).catch(() => undefined);
    }
    self.postMessage(runOptimization(...event.data));
  } catch {
    self.postMessage(null);
  }
};
