/* ============================================================================
 * BILIBILI TOY VIEWPORT & SAFE AREA ADAPTER
 *
 * Bridges SDK's `getContainerState` + `onContainerChange` + `setContainerMode`
 * into the platform-agnostic ViewportState (including CSS px safeArea insets
 * covering system status bar, top-right capsule button, and bottom bar).
 * ============================================================================ */

import type { ViewportState } from "@gi/runtime-contract";
import type { ToyContainerState, ToySdk } from "./sdk-types.ts";

/**
 * Status bar + capsule row, used only while the App has not reported its own
 * insets. The page is already full screen then, so a zero inset would put the
 * header under the follow / share / close buttons.
 */
export const APP_FALLBACK_SAFE_TOP = 92;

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

function readFallbackViewport(covered: boolean): ViewportState {
  const w = typeof window !== "undefined" ? window.innerWidth : 1280;
  const h = typeof window !== "undefined" ? window.innerHeight : 800;
  return {
    deviceType: w <= 600 ? "phone" : w <= 1024 ? "tablet" : "desktop",
    width: w,
    height: h,
    orientation: w > h ? "landscape" : "portrait",
    immersive: covered,
    safeArea: { top: covered ? APP_FALLBACK_SAFE_TOP : 0, right: 0, bottom: 0, left: 0 },
  };
}

export const DEFAULT_BILIBILI_VIEWPORT_TIMEOUT_MS = 750;
/** Rotation and the soft keyboard fire bursts of resize events. */
const RESIZE_SETTLE_MS = 160;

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
  /** Inside the Bilibili App, where the host draws buttons over the page. */
  inApp?: boolean;
  /** The App has told us everything it will: no insets then means none needed. */
  settled?: () => boolean;
  /** Default bound for direct adapter users; platform init may override it. */
  timeoutMs?: number;
}) {
  const { sdk, isSupported } = options;
  const defaultTimeoutMs = normalizeTimeoutMs(options.timeoutMs, DEFAULT_BILIBILI_VIEWPORT_TIMEOUT_MS);
  let known = false; // the App has reported a real state at least once
  const fallback = () => readFallbackViewport(
    Boolean(options.inApp && (!options.settled?.() || supports("getContainerState"))),
  );
  let current: ViewportState = fallback();
  const listeners = new Set<(state: ViewportState) => void>();
  let offSdk: (() => void) | null = null;
  let onResize: (() => void) | null = null;
  let resizeTimer: ReturnType<typeof setTimeout> | undefined;
  let initGeneration = 0;

  function supports(ability: string): boolean {
    try {
      return Boolean(isSupported(ability));
    } catch {
      return false;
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

  function accept(state: ToyContainerState): boolean {
    try {
      const next = mapContainerState(state);
      // An immersive phone always has a status bar and a capsule. Zero means
      // the App has not measured them yet, not that there is nothing there.
      const unmeasured = options.inApp && next.immersive && next.deviceType === "phone" &&
        next.orientation === "portrait" && next.safeArea.top === 0;
      known = true;
      emit(unmeasured ? { ...next, safeArea: { ...next.safeArea, top: APP_FALLBACK_SAFE_TOP } } : next);
      return true;
    } catch {
      return false;
    }
  }

  async function read(timeoutMs: number, generation: number): Promise<boolean> {
    if (!sdk || !supports("getContainerState")) return false;
    const state = await withTimeout(() => sdk.getContainerState(), timeoutMs);
    if (generation !== initGeneration || state === undefined) return false;
    return accept(state);
  }

  function attachResizeListener(): void {
    if (typeof window === "undefined" || onResize) return;
    const listener = () => {
      if (!known) emit(fallback());
      clearTimeout(resizeTimer);
      // onContainerChange can miss a rotation, so confirm the settled size.
      resizeTimer = setTimeout(() => { void read(defaultTimeoutMs, initGeneration); }, RESIZE_SETTLE_MS);
    };
    try {
      window.addEventListener("resize", listener);
      onResize = listener;
    } catch {
      // A partially torn-down webview may reject listener registration. The
      // already-created fallback snapshot remains usable without it.
      onResize = null;
    }
  }

  return {
    /** Safe to call again once more abilities are known. */
    async init(initOptions: { timeoutMs?: number } = {}): Promise<void> {
      const generation = ++initGeneration;
      const timeoutMs = normalizeTimeoutMs(initOptions.timeoutMs, defaultTimeoutMs);
      attachResizeListener();
      const reading = read(timeoutMs, generation);
      if (sdk && supports("onContainerChange") && !offSdk) {
        try {
          const off = sdk.onContainerChange((next) => { accept(next); });
          if (typeof off === "function") offSdk = off;
        } catch {
          // Some web/preview bridges report support but throw while attaching
          // the callback. The resize listener above remains available.
        }
      }
      if (!(await reading) && generation === initGeneration && !known) emit(fallback());
    },
    dispose(): void {
      initGeneration += 1;
      try {
        offSdk?.();
      } catch {
        /* ignore a bridge unsubscribe failure */
      }
      offSdk = null;
      clearTimeout(resizeTimer);
      if (typeof window !== "undefined" && onResize) {
        try {
          window.removeEventListener("resize", onResize);
        } catch {
          /* ignore a host window teardown failure */
        }
      }
      onResize = null;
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
      // A resolved request is not proof of the switch; read what really applies.
      await read(defaultTimeoutMs, initGeneration);
    },
  };
}
