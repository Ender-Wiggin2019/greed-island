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

export function createBilibiliViewportAdapter(options: {
  sdk: ToySdk | null;
  isSupported: (ability: string) => boolean;
}) {
  const { sdk, isSupported } = options;
  let current: ViewportState = readFallbackViewport();
  const listeners = new Set<(state: ViewportState) => void>();
  let offSdk: (() => void) | null = null;
  let onResize: (() => void) | null = null;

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
    async init(): Promise<void> {
      if (sdk && isSupported("getContainerState")) {
        try {
          const state = await sdk.getContainerState();
          emit(mapContainerState(state));
        } catch {
          emit(readFallbackViewport());
        }
      }
      if (sdk && isSupported("onContainerChange") && !offSdk) {
        offSdk = sdk.onContainerChange((next) => emit(mapContainerState(next)));
      } else if (typeof window !== "undefined" && !onResize) {
        onResize = () => emit(readFallbackViewport());
        window.addEventListener("resize", onResize);
      }
    },
    dispose(): void {
      offSdk?.();
      offSdk = null;
      if (typeof window !== "undefined" && onResize) {
        window.removeEventListener("resize", onResize);
        onResize = null;
      }
    },
    getState(): ViewportState {
      return current;
    },
    subscribe(listener: (state: ViewportState) => void): () => void {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    async setMode(mode: { orientation?: "portrait" | "landscape" | "auto"; immersive?: boolean }): Promise<void> {
      if (!sdk || !isSupported("setContainerMode")) return;
      if (mode.orientation === undefined && mode.immersive === undefined) return;
      await sdk.setContainerMode(mode);
    },
  };
}
