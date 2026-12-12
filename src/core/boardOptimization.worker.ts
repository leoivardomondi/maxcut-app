import { runOptimization } from './guillotineOptimizer';
import { prepareBoardOptimization } from './prepareBoardOptimization';

self.onmessage = async (event: MessageEvent<Parameters<typeof runOptimization>>) => {
  try {
    const [panels, , , settings] = event.data;
    const ready = await prepareBoardOptimization(panels, settings);
    self.postMessage(ready ? runOptimization(...event.data) : null);
  } catch {
    self.postMessage(null);
  }
};
