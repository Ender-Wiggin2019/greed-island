import type { RuntimeBundle } from "./index.ts";

let globalRuntime: RuntimeBundle | null = null;
const runtimeListeners = new Set<() => void>();

export function setActiveRuntime(runtime: RuntimeBundle | null): void {
  globalRuntime = runtime;
  for (const fn of runtimeListeners) {
    try {
      fn();
    } catch {
      /* ignore */
    }
  }
}

export function getActiveRuntime(): RuntimeBundle | null {
  return globalRuntime;
}

export function subscribeActiveRuntime(listener: () => void): () => void {
  runtimeListeners.add(listener);
  return () => runtimeListeners.delete(listener);
}
