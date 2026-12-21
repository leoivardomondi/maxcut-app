import { runOptimization } from './guillotineOptimizer';
import { prepareBoardOptimization, warmupBoardOptimization } from './prepareBoardOptimization';

type WorkerRequest =
  | { kind: 'warmup' }
  | { kind: 'run'; id: number; args: Parameters<typeof runOptimization> };

self.onmessage = async (event: MessageEvent<WorkerRequest | Parameters<typeof runOptimization>>) => {
  const payload = event.data;
  if (!Array.isArray(payload) && payload.kind === 'warmup') {
    await warmupBoardOptimization();
    return;
  }
  const id = Array.isArray(payload) ? 0 : payload.id;
  const args = Array.isArray(payload) ? payload : payload.args;
  try {
    const [panels, , , settings] = args;
    const ready = await prepareBoardOptimization(panels, settings);
    const result = ready ? runOptimization(...args) : null;
    self.postMessage(Array.isArray(payload) ? result : { id, result });
  } catch {
    self.postMessage(Array.isArray(payload) ? null : { id, result: null });
  }
};
