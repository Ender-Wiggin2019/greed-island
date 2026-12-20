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
 *   - 5-board leaderboards, user profile, input safety, navigate & llmChat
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
  createBilibiliAiAdapter,
  createBilibiliIdentityAdapter,
  createBilibiliNavigationAdapter,
} from "./identity.ts";
import { createBilibiliLeaderboardAdapter } from "./leaderboard.ts";
import { createBilibiliMediaAdapter } from "./media.ts";
import { getGlobalToySdk, type ToySdk } from "./sdk-types.ts";
import { createBilibiliViewportAdapter } from "./viewport.ts";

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
  "llmChat",
  "getChargeUnlock",
  "openChargePanel",
] as const;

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
  readonly now?: () => number;
}

export function createBilibiliPlatform(options: CreateBilibiliPlatformOptions = {}): PlatformHost {
  const sdk = options.sdk !== undefined ? options.sdk : getGlobalToySdk();
  const mayRequestProfile = options.profileEnabled !== false && typeof sdk?.getUserProfile === "function";
  const supportMap = new Map<string, boolean>();
  const isSupported = (ability: string): boolean => Boolean(supportMap.get(ability));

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
      aiChat: isSupported("llmChat"),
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
  const ai = createBilibiliAiAdapter({ sdk, isSupported });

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
      if (sdk) {
        await Promise.all(
          PROBE_ABILITIES.map(async (ability) => {
            if (!mayRequestProfile && (ability === "getUserProfile" || ability === "getUserProfile.level")) return;
            try {
              supportMap.set(ability, Boolean(await sdk.isSupport(ability)));
            } catch {
              supportMap.set(ability, false);
            }
          }),
        );
      }
      capabilities = buildCapabilities();

      await viewport.init();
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
        offPageClose = sdk.onPageClose(() => {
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
      viewport.dispose();
      entitlements.dispose();
      offPageClose?.();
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
    ai,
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
