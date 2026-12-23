import React, { createContext, useContext, useLayoutEffect, useSyncExternalStore } from "react";
import type {
  CapabilitiesSnapshot,
  EntitlementService,
  GameBackend,
  OfferLiveState,
  PlatformHost,
  RuntimeBundle,
  SyncStatus,
  ViewportState,
} from "./index.ts";
import { getActiveRuntime, setActiveRuntime, subscribeActiveRuntime } from "./state.ts";

export { getActiveRuntime, setActiveRuntime, subscribeActiveRuntime };

const RuntimeContext = createContext<RuntimeBundle | null>(null);

const HOST_BAR_MIN_TOP = 72;

export function applyViewportCssVars(state: ViewportState): void {
  if (typeof document === "undefined") return;
  const root = document.documentElement;
  if (!root) return;
  const { safeArea, width, height, orientation, immersive } = state;
  root.style.setProperty("--gi-safe-top", `${Math.max(0, Math.round(safeArea.top))}px`);
  root.style.setProperty("--gi-safe-right", `${Math.max(0, Math.round(safeArea.right))}px`);
  root.style.setProperty("--gi-safe-bottom", `${Math.max(0, Math.round(safeArea.bottom))}px`);
  root.style.setProperty("--gi-safe-left", `${Math.max(0, Math.round(safeArea.left))}px`);
  if (width > 0) root.style.setProperty("--gi-viewport-w", `${Math.round(width)}px`);
  if (height > 0) root.style.setProperty("--gi-viewport-h", `${Math.round(height)}px`);
  root.dataset.giOrientation = orientation;
  root.dataset.giImmersive = immersive ? "1" : "0";
  // Taller than any status bar: the host also draws its own buttons up there.
  root.dataset.giHostBar = orientation === "portrait" && safeArea.top >= HOST_BAR_MIN_TOP ? "1" : "0";
}

export function RuntimeProvider({
  runtime,
  children,
}: {
  runtime: RuntimeBundle;
  children: React.ReactNode;
}) {
  // Before paint: a header drawn first and moved out from under the host's
  // buttons afterwards would jump on every start.
  useLayoutEffect(() => {
    setActiveRuntime(runtime);
    const { platform } = runtime;
    // Always subscribed: a slow host reports its insets after the first render.
    // Plain web pages keep the CSS env() defaults.
    const apply = (state: ViewportState) => {
      const { containerSafeArea, isAppContainer } = platform.capabilities;
      if (containerSafeArea || isAppContainer) applyViewportCssVars(state);
    };
    apply(platform.viewport.getState());
    return platform.viewport.subscribe(apply);
  }, [runtime]);

  return <RuntimeContext.Provider value={runtime}>{children}</RuntimeContext.Provider>;
}

export function useRuntime(): RuntimeBundle | null {
  const ctx = useContext(RuntimeContext);
  const fallback = useSyncExternalStore(
    subscribeActiveRuntime,
    getActiveRuntime,
    () => null,
  );
  return ctx ?? fallback;
}

export function usePlatform(): PlatformHost | null {
  return useRuntime()?.platform ?? null;
}

export function useBackend(): GameBackend | null {
  return useRuntime()?.backend ?? null;
}

const NOOP_SUBSCRIBE = () => () => {};

const DEFAULT_WEB_CAPABILITIES: CapabilitiesSnapshot = Object.freeze({
  runtimeEnv: "standalone-web",
  isAppContainer: false,
  containerSafeArea: false,
  containerModeControl: false,
  camera: false,
  microphone: false,
  saveImageToAlbum: false,
  saveVideoToAlbum: false,
  shareImage: false,
  shareLink: false,
  qrCode: false,
  cloudSync: false,
  sharedCloudSync: false,
  userProfile: false,
  userLevel: false,
  inputSafety: false,
  leaderboard: false,
  billing: false,
  creatorPerks: false,
  aiChat: false,
  inAppNavigate: false,
  allowFreeText: true,
  allowExternalLinks: true,
  allowServerModeSwitch: true,
  allowEditionSwitch: true,
  allowServiceWorker: true,
  allowCustomTelemetry: true,
  allowLocalePathRewrite: true,
});

export function useCapabilities(): CapabilitiesSnapshot {
  const platform = usePlatform();
  return useSyncExternalStore(
    platform?.subscribeCapabilities ?? NOOP_SUBSCRIBE,
    () => platform?.capabilities ?? DEFAULT_WEB_CAPABILITIES,
    () => DEFAULT_WEB_CAPABILITIES,
  );
}

const EMPTY_OFFERS: readonly OfferLiveState[] = Object.freeze([]);

export function useEntitlementStates(): readonly OfferLiveState[] {
  useCapabilities(); // a late upgrade swaps the service
  const ent: EntitlementService | undefined = usePlatform()?.entitlements;
  return useSyncExternalStore(
    ent ? (cb) => ent.subscribe(cb) : NOOP_SUBSCRIBE,
    () => (ent ? ent.getAllStates() : EMPTY_OFFERS),
    () => EMPTY_OFFERS,
  );
}

const DISABLED_SYNC_STATUS: SyncStatus = Object.freeze({
  state: "disabled",
  lastSyncedAt: null,
  lastSyncedRevision: -1,
  retryAfterMs: null,
  message: null,
  conflict: null,
});

export function useSaveSyncStatus(): SyncStatus {
  useCapabilities(); // a late upgrade swaps the driver
  const sync = usePlatform()?.saveSync;
  return useSyncExternalStore(
    sync ? (cb) => sync.subscribeStatus(cb) : NOOP_SUBSCRIBE,
    () => (sync ? sync.getStatus() : DISABLED_SYNC_STATUS),
    () => DISABLED_SYNC_STATUS,
  );
}
