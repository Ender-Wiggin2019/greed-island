/* ============================================================================
 * BILIBILI TOY VIEWPORT & SAFE AREA ADAPTER
 *
 * Bridges SDK's `getContainerState` + `onContainerChange` + `setContainerMode`
 * into the platform-agnostic ViewportState (including CSS px safeArea insets
 * covering system status bar, top-right capsule button, and bottom bar).
 * ============================================================================ */

import type { ViewportState } from "@gi/runtime-contract";
import type { ToyContainerState, ToySdk } from "./sdk-types.ts";

function mapContainerState(s: ToyContainerState): ViewportState {
  return {
    deviceType: s.deviceType ?? "unknown",
    width: Math.max(0, Number(s.viewport?.width) || 0),
    height: Math.max(0, Number(s.viewport?.height) || 0),
    orientation: s.orientation === "landscape" ? "landscape" : "portrait",
    immersive: Boolean(s.immersive),
    safeArea: {
      top: Math.max(0, Number(s.safeArea?.top) || 0),
      right: Math.max(0, Number(s.safeArea?.right) || 0),
      bottom: Math.max(0, Number(s.safeArea?.bottom) || 0),
      left: Math.max(0, Number(s.safeArea?.left) || 0),
    },
  };
}

function readFallbackViewport(): ViewportState {
  const w = typeof window !== "undefined" ? window.innerWidth : 1280;
  const h = typeof window !== "undefined" ? window.innerHeight : 800;
  return {
    deviceType: w <= 600 ? "phone" : w <= 1024 ? "tablet" : "desktop",
    width: w,
    height: h,
    orientation: w > h ? "landscape" : "portrait",
    immersive: false,
    safeArea: { top: 0, right: 0, bottom: 0, left: 0 },
  };
}

export const DEFAULT_BILIBILI_VIEWPORT_TIMEOUT_MS = 750;

export function normalizeTimeoutMs(value: number | undefined, fallback: number): number {
  const ms = Number(value);
  if (!Number.isFinite(ms)) return fallback;
  return Math.min(2_147_483_647, Math.max(0, ms));
}

export function withTimeout<T>(operation: () => PromiseLike<T> | T, timeoutMs: number): Promise<T | undefined> {
  if (timeoutMs <= 0) return Promise.resolve(undefined);
  return new Promise<T | undefined>((resolve) => {
    let settled = false;
    const timer = setTimeout(() => {
      if (settled) return;
      settled = true;
      resolve(undefined);
    }, timeoutMs);
    const finish = (value: T | undefined) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve(value);
    };
    try {
      Promise.resolve(operation()).then(finish, () => finish(undefined));
    } catch {
      finish(undefined);
    }
  });
}

export function createBilibiliViewportAdapter(options: {
  sdk: ToySdk | null;
  isSupported: (ability: string) => boolean;
  /** Default bound for direct adapter users; platform init may override it. */
  timeoutMs?: number;
}) {
  const { sdk, isSupported } = options;
  const defaultTimeoutMs = normalizeTimeoutMs(options.timeoutMs, DEFAULT_BILIBILI_VIEWPORT_TIMEOUT_MS);
  let current: ViewportState = readFallbackViewport();
  const listeners = new Set<(state: ViewportState) => void>();
  let offSdk: (() => void) | null = null;
  let onResize: (() => void) | null = null;
  let initGeneration = 0;

  function supports(ability: string): boolean {
    try {
      return Boolean(isSupported(ability));
    } catch {
      return false;
    }
  }

  function removeResizeListener(): void {
    if (typeof window !== "undefined" && onResize) {
      try {
        window.removeEventListener("resize", onResize);
      } catch {
        /* ignore a host window teardown failure */
      }
      onResize = null;
    }
  }

  function attachResizeListener(): void {
    if (typeof window === "undefined" || onResize) return;
    const listener = () => emit(readFallbackViewport());
    try {
      window.addEventListener("resize", listener);
      onResize = listener;
    } catch {
      // A partially torn-down webview may reject listener registration. The
      // already-created fallback snapshot remains usable without it.
      onResize = null;
    }
  }

  function emit(next: ViewportState): void {
    current = next;
    for (const fn of listeners) {
      try {
        fn(current);
      } catch {
        /* ignore */
      }
    }
  }

  return {
    async init(initOptions: { timeoutMs?: number } = {}): Promise<void> {
      const generation = ++initGeneration;
      const timeoutMs = normalizeTimeoutMs(initOptions.timeoutMs, defaultTimeoutMs);
      if (sdk && supports("getContainerState")) {
        const state = await withTimeout(() => sdk.getContainerState(), timeoutMs);
        if (generation !== initGeneration) return;
        if (state !== undefined) {
          try {
            emit(mapContainerState(state));
          } catch {
            emit(readFallbackViewport());
          }
        } else {
          emit(readFallbackViewport());
        }
      }
      if (generation !== initGeneration) return;
      if (sdk && supports("onContainerChange") && !offSdk) {
        try {
          const off = sdk.onContainerChange((next) => {
            try {
              emit(mapContainerState(next));
            } catch {
              emit(readFallbackViewport());
            }
          });
          if (typeof off === "function") {
            offSdk = off;
            removeResizeListener();
          } else {
            attachResizeListener();
          }
        } catch {
          // Some web/preview bridges report support but throw while attaching
          // the callback. Keep a browser resize fallback instead of rejecting
          // platform startup.
          attachResizeListener();
        }
      } else {
        attachResizeListener();
      }
    },
    dispose(): void {
      initGeneration += 1;
      try {
        offSdk?.();
      } catch {
        /* ignore a bridge unsubscribe failure */
      }
      offSdk = null;
      removeResizeListener();
    },
    getState(): ViewportState {
      return current;
    },
    subscribe(listener: (state: ViewportState) => void): () => void {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    async setMode(mode: { orientation?: "portrait" | "landscape" | "auto"; immersive?: boolean }): Promise<void> {
      if (!sdk || !supports("setContainerMode")) return;
      if (mode.orientation === undefined && mode.immersive === undefined) return;
      await sdk.setContainerMode(mode);
    },
  };
}
