/* ============================================================================
 * BILIBILI TOY PLATFORM HOST (@gi/platform-bilibili)
 *
 * Full-featured PlatformHost wiring all Bilibili Toy SDK capabilities behind
 * the @gi/runtime-contract interface:
 *   - One-shot startup capability probing (sync capabilities snapshot)
 *   - Container safeArea & orientation sync
 *   - 5-Key chunked GI2 cloud save sync with 307044 backoff
 *   - Configurable OfferCatalog (One-Click Triple -> 3 pure_slot, Charge -> 1 stereo_art, etc.)
 *   - Native album save, <2MB image share, Toy share & QR code
 *   - 5-board leaderboards, user profile, input safety & navigate
 * ============================================================================ */

import {
  createAssetResolver,
  createStandardPlatformExtensionInterpreter,
  type AssetResolver,
  type CapabilitiesSnapshot,
  type LeaderboardMetricKey,
  type OfferDefinition,
  type PlatformHost,
} from "@gi/runtime-contract";
import {
  createBilibiliCloudSyncDriver,
  createBilibiliSharedStorageAdapter,
} from "./cloud-sync.ts";
import { createBilibiliEntitlementService } from "./entitlements.ts";
import {
  createBilibiliIdentityAdapter,
  createBilibiliNavigationAdapter,
} from "./identity.ts";
import { createBilibiliLeaderboardAdapter } from "./leaderboard.ts";
import { createBilibiliMediaAdapter } from "./media.ts";
import { getGlobalToySdk, type ToySdk } from "./sdk-types.ts";
import { createBilibiliViewportAdapter, normalizeTimeoutMs, withTimeout } from "./viewport.ts";

export * from "./sdk-types.ts";
export * from "./cloud-sync.ts";
export * from "./entitlements.ts";
export * from "./media.ts";
export * from "./viewport.ts";
export * from "./leaderboard.ts";
export * from "./identity.ts";

const PROBE_ABILITIES = [
  "navigate",
  "saveImageToAlbum",
  "saveMediaToAlbum",
  "share",
  "getQrCode",
  "sharePicture",
  "closeBrowser",
  "getUserProfile",
  "getUserProfile.level",
  "getIdentityToken",
  "getTribeeMembership",
  "getCloudStorage",
  "setCloudStorage",
  "getSharedStorage",
  "setSharedStorage",
  "getAuthorRelation",
  "getVideoUserActions",
  "submitScore",
  "getRankList",
  "getRankInfo",
  "getMyRank",
  "clearScore",
  "requestCamera",
  "requestMicrophone",
  "onContainerChange",
  "getContainerState",
  "setContainerMode",
  "onPageClose",
  "checkInputSafety",
  "getChargeUnlock",
  "openChargePanel",
] as const;

/**
 * Keep startup bounded even when the Toy bridge never answers a handshake.
 * The budget is shared by capability probing and the first container read;
 * callers can lower it in tests or for an explicitly constrained host.
 */
export const DEFAULT_BILIBILI_INIT_TIMEOUT_MS = 1_500;

export interface CreateBilibiliPlatformOptions {
  /** Explicit SDK injection (for tests or MockToySdk); defaults to global `window.toy` */
  readonly sdk?: ToySdk | null;
  readonly profileEnabled?: boolean;
  readonly assets?: AssetResolver;
  readonly offers?: readonly OfferDefinition[];
  readonly boardMap?: Partial<Record<LeaderboardMetricKey, number>>;
  readonly hashString?: (text: string) => string;
  readonly deviceId?: string;
  readonly cloudSync?: {
    readonly enabled?: boolean;
    readonly minPushIntervalMs?: number;
    readonly milestonePushIntervalMs?: number;
  };
  /** Optional cross-Toy shared storage ID (st_ + 16 lowercase alphanumerics) */
  readonly sharedStorageId?: string;
  readonly autoImmersive?: boolean;
  /** Overall startup budget shared by capability probing and viewport init. */
  readonly initTimeoutMs?: number;
  readonly now?: () => number;
}

export function createBilibiliPlatform(options: CreateBilibiliPlatformOptions = {}): PlatformHost {
  const sdk = options.sdk !== undefined ? options.sdk : getGlobalToySdk();
  const mayRequestProfile = options.profileEnabled !== false && typeof sdk?.getUserProfile === "function";
  const supportMap = new Map<string, boolean>();
  const isSupported = (ability: string): boolean => Boolean(supportMap.get(ability));
  let initGeneration = 0;

  const assets = options.assets ?? createAssetResolver({
    mode: "relative-hashed",
    hashedPrefix: "./h",
    preferCompactStereo: true,
    hasSourceMaster: false,
  });

  const buildCapabilities = (): CapabilitiesSnapshot => {
    const isApp = isSupported("getContainerState") || isSupported("saveImageToAlbum");
    return Object.freeze({
      runtimeEnv: isApp ? "bilibili-app" : "bilibili-web",
      isAppContainer: isApp,
      containerSafeArea: isSupported("getContainerState"),
      containerModeControl: isSupported("setContainerMode"),
      camera: isSupported("requestCamera"),
      microphone: isSupported("requestMicrophone"),
      saveImageToAlbum: isSupported("saveImageToAlbum"),
      saveVideoToAlbum: isSupported("saveMediaToAlbum"),
      shareImage: isSupported("sharePicture"),
      shareLink: isSupported("share"),
      qrCode: isSupported("getQrCode"),
      cloudSync: Boolean(options.cloudSync?.enabled !== false && isSupported("getCloudStorage") && isSupported("setCloudStorage")),
      sharedCloudSync: Boolean(options.sharedStorageId && isSupported("getSharedStorage") && isSupported("setSharedStorage")),
      userProfile: isSupported("getUserProfile"),
      userLevel: isSupported("getUserProfile.level"),
      inputSafety: isSupported("checkInputSafety"),
      leaderboard: isSupported("getRankList") && isSupported("submitScore"),
      billing: isSupported("getChargeUnlock") && isSupported("openChargePanel"),
      creatorPerks: Boolean((options.offers ?? []).some((o) => o.enabled !== false)),
      // The Bilibili Toy has no AI shopkeeper UI or runtime call. Keep the
      // optional cross-platform capability field false without probing SDK AI.
      aiChat: false,
      inAppNavigate: isSupported("navigate"),
      // Strict Bilibili Toy compliance flags
      allowFreeText: false,
      allowExternalLinks: false,
      allowServerModeSwitch: false,
      allowEditionSwitch: false,
      allowServiceWorker: false,
      allowCustomTelemetry: false,
      allowLocalePathRewrite: false,
    });
  };

  let capabilities: CapabilitiesSnapshot = buildCapabilities();

  const viewport = createBilibiliViewportAdapter({ sdk, isSupported });
  const media = createBilibiliMediaAdapter({ sdk, isSupported });
  const identity = createBilibiliIdentityAdapter({ sdk, isSupported, now: options.now });
  const navigation = createBilibiliNavigationAdapter({ sdk, isSupported });
  const leaderboard = createBilibiliLeaderboardAdapter({ sdk, isSupported, boardMap: options.boardMap });

  let saveSync = createBilibiliCloudSyncDriver({
    sdk,
    enabled: false,
    deviceId: options.deviceId,
    hashString: options.hashString,
    minPushIntervalMs: options.cloudSync?.minPushIntervalMs,
    milestonePushIntervalMs: options.cloudSync?.milestonePushIntervalMs,
    now: options.now,
  });
  let sharedStorage = createBilibiliSharedStorageAdapter({
    sdk,
    storageId: options.sharedStorageId ?? "",
    isSupported,
  });

  let entitlements = createBilibiliEntitlementService({
    sdk,
    offers: options.offers ?? [],
    namespace: "bilibili",
    isSupported,
    navigate: navigation.openTarget,
    getCachedUserLevel: () => identity.getCachedProfile()?.level,
    now: options.now,
  });

  const hideListeners = new Set<() => void>();
  const showListeners = new Set<() => void>();
  const closeListeners = new Set<() => void>();
  let offPageClose: (() => void) | null = null;
  let onVisChange: (() => void) | null = null;

  const host: PlatformHost = {
    id: "bilibili-toy",
    extensionNamespace: "bilibili",
    get capabilities() {
      return capabilities;
    },
    assets,
    extensionInterpreter: createStandardPlatformExtensionInterpreter("bilibili"),

    async init() {
      const generation = ++initGeneration;
      const initDeadline = Date.now() + normalizeTimeoutMs(options.initTimeoutMs, DEFAULT_BILIBILI_INIT_TIMEOUT_MS);

      if (sdk) {
        // Do not write supportMap from individual probe continuations. A late
        // bridge response must not mutate the capability snapshot after the
        // bounded startup probe has completed.
        const nextSupportMap = new Map<string, boolean>();
        for (const ability of PROBE_ABILITIES) nextSupportMap.set(ability, false);
        await Promise.all(PROBE_ABILITIES.map(async (ability) => {
          if (!mayRequestProfile && (ability === "getUserProfile" || ability === "getUserProfile.level")) return;
          const remainingMs = initDeadline - Date.now();
          if (remainingMs <= 0) return;
          const result = await withTimeout(() => sdk.isSupport(ability), remainingMs);
          if (result !== undefined) nextSupportMap.set(ability, Boolean(result));
        }));

        // A newer init owns the snapshot. This also prevents an older init's
        // late completion from replacing a newer, already-established state.
        if (generation !== initGeneration) return;
        supportMap.clear();
        for (const [ability, supported] of nextSupportMap) supportMap.set(ability, supported);
      }
      if (generation !== initGeneration) return;
      capabilities = buildCapabilities();

      await viewport.init({ timeoutMs: Math.max(0, initDeadline - Date.now()) });
      if (generation !== initGeneration) return;
      if (options.autoImmersive && isSupported("setContainerMode")) {
        viewport.setMode({ immersive: true }).catch(() => {});
      }

      // Rebuild cloud sync and entitlements now that real supportMap is populated
      saveSync = createBilibiliCloudSyncDriver({
        sdk,
        enabled: capabilities.cloudSync,
        deviceId: options.deviceId,
        hashString: options.hashString,
        minPushIntervalMs: options.cloudSync?.minPushIntervalMs,
        milestonePushIntervalMs: options.cloudSync?.milestonePushIntervalMs,
        now: options.now,
      });

      sharedStorage = createBilibiliSharedStorageAdapter({
        sdk,
        storageId: options.sharedStorageId ?? "",
        isSupported,
      });

      entitlements.dispose();
      entitlements = createBilibiliEntitlementService({
        sdk,
        offers: options.offers ?? [],
        namespace: "bilibili",
        isSupported,
        navigate: navigation.openTarget,
        getCachedUserLevel: () => identity.getCachedProfile()?.level,
        now: options.now,
      });

      if (sdk && isSupported("onPageClose") && !offPageClose) {
        try {
          const off = sdk.onPageClose(() => {
            for (const fn of closeListeners) {
              try {
                fn();
              } catch {
                /* ignore */
              }
            }
            for (const fn of hideListeners) {
              try {
                fn();
              } catch {
                /* ignore */
              }
            }
          });
          if (typeof off === "function") offPageClose = off;
        } catch {
          // A bridge can advertise the hook but reject registration in a
          // preview/web shell. Visibility handling below remains available.
          offPageClose = null;
        }
      }

      if (typeof document !== "undefined" && !onVisChange) {
        onVisChange = () => {
          const set = document.visibilityState === "hidden" ? hideListeners : showListeners;
          for (const fn of set) {
            try {
              fn();
            } catch {
              /* ignore */
            }
          }
        };
        document.addEventListener("visibilitychange", onVisChange);
      }
    },

    dispose() {
      initGeneration += 1;
      viewport.dispose();
      entitlements.dispose();
      try {
        offPageClose?.();
      } catch {
        /* ignore a bridge unsubscribe failure */
      }
      offPageClose = null;
      if (typeof document !== "undefined" && onVisChange) {
        document.removeEventListener("visibilitychange", onVisChange);
        onVisChange = null;
      }
    },

    viewport: {
      getState: () => viewport.getState(),
      subscribe: (fn) => viewport.subscribe(fn),
      setMode: (mode) => viewport.setMode(mode),
    },

    lifecycle: {
      onHide(listener) {
        hideListeners.add(listener);
        return () => hideListeners.delete(listener);
      },
      onShow(listener) {
        showListeners.add(listener);
        return () => showListeners.delete(listener);
      },
      onClose(listener) {
        closeListeners.add(listener);
        return () => closeListeners.delete(listener);
      },
      async closeApp() {
        if (sdk && isSupported("closeBrowser")) {
          await sdk.closeBrowser();
        }
      },
    },

    media,
    get entitlements() {
      return entitlements;
    },
    get saveSync() {
      return saveSync;
    },
    get sharedStorage() {
      return sharedStorage;
    },
    identity,
    leaderboard,
    navigation,
    telemetry: {
      track() {
        /* Strictly zero third-party telemetry on Bilibili Toy */
      },
      setBusy() {
        /* no-op */
      },
    },
  };

  return host;
}
