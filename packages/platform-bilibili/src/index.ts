/* ============================================================================
 * BILIBILI TOY PLATFORM HOST (@gi/platform-bilibili)
 *
 * Full-featured PlatformHost wiring all Bilibili Toy SDK capabilities behind
 * the @gi/runtime-contract interface:
 *   - Bounded startup probing; a slow App upgrades the snapshot when it answers
 *   - Container safeArea & orientation sync
 *   - 5-Key chunked GI2 cloud save sync with 307044 backoff
 *   - Configurable OfferCatalog (One-Click Triple -> 3 pure_slot, Charge -> 1 stereo_art, etc.)
 *   - Native album save, <2MB image share, Toy share & QR code
 *   - 4 leaderboards, user profile, input safety & navigate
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
  readLocalCloudOwner,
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
 * It only limits how long the page waits: the probe itself keeps going.
 */
export const DEFAULT_BILIBILI_INIT_TIMEOUT_MS = 1_500;

/**
 * On a cold start the host script loads after our iframe and the SDK's own
 * handshake gives up after 10 s. It then reports a list without the App
 * abilities instead of an error, so an App answer without them is asked again.
 */
const RECONNECT_DELAYS_MS = [1_500, 5_000, 15_000] as const;
const CONTAINER_READ_TIMEOUT_MS = 4_000;

export function isBilibiliApp(userAgent = globalThis.navigator?.userAgent ?? ""): boolean {
  return /BiliApp|BiliHarmony/i.test(userAgent);
}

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
  /** Running inside the Bilibili App; defaults to the user agent. */
  readonly inApp?: boolean;
  /** Waits between probes while an App has not reported its container. */
  readonly reconnectDelaysMs?: readonly number[];
  readonly now?: () => number;
}

export function createBilibiliPlatform(options: CreateBilibiliPlatformOptions = {}): PlatformHost {
  const sdk = options.sdk !== undefined ? options.sdk : getGlobalToySdk();
  const mayRequestProfile = options.profileEnabled !== false && typeof sdk?.getUserProfile === "function";
  const inApp = options.inApp ?? isBilibiliApp();
  const reconnectDelays = options.reconnectDelaysMs ?? RECONNECT_DELAYS_MS;
  let supportMap = new Map<string, boolean>();
  const isSupported = (ability: string): boolean => Boolean(supportMap.get(ability));
  let initGeneration = 0;
  let answered = !sdk; // one complete probe has come back
  let settled = !sdk; // and no further probe is planned

  const assets = options.assets ?? createAssetResolver({
    mode: "relative-hashed",
    hashedPrefix: "./h",
    preferCompactStereo: true,
    hasSourceMaster: false,
  });

  const buildCapabilities = (): CapabilitiesSnapshot => {
    const isApp = inApp || isSupported("getContainerState") || isSupported("saveImageToAlbum");
    return Object.freeze({
      pending: !answered,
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
  const capabilityListeners = new Set<() => void>();

  const viewport = createBilibiliViewportAdapter({ sdk, isSupported, inApp, settled: () => settled });
  const media = createBilibiliMediaAdapter({ sdk, isSupported });
  const identity = createBilibiliIdentityAdapter({ sdk, isSupported, now: options.now });
  const navigation = createBilibiliNavigationAdapter({ sdk, isSupported });
  const leaderboard = createBilibiliLeaderboardAdapter({
    sdk, isSupported, boardMap: options.boardMap, now: options.now,
    getOwner: () => identity.getCachedProfile()?.openId ?? readLocalCloudOwner(),
  });

  // Built once and gated by the live snapshot: a late upgrade switches them on
  // without dropping a running sync, a claim or anyone's subscription.
  const saveSync = createBilibiliCloudSyncDriver({
    sdk,
    enabled: () => capabilities.cloudSync,
    deviceId: options.deviceId,
    hashString: options.hashString,
    minPushIntervalMs: options.cloudSync?.minPushIntervalMs,
    milestonePushIntervalMs: options.cloudSync?.milestonePushIntervalMs,
    now: options.now,
  });
  const buildSharedStorage = () => createBilibiliSharedStorageAdapter({
    sdk,
    storageId: options.sharedStorageId ?? "",
    isSupported,
  });
  const entitlements = createBilibiliEntitlementService({
    sdk,
    offers: options.offers ?? [],
    namespace: "bilibili",
    isSupported,
    navigate: navigation.openTarget,
    getCachedUserLevel: () => identity.getCachedProfile()?.level,
    now: options.now,
  });
  let sharedStorage = buildSharedStorage();

  const hideListeners = new Set<() => void>();
  const showListeners = new Set<() => void>();
  const closeListeners = new Set<() => void>();
  let offPageClose: (() => void) | null = null;
  let immersiveRequested = false;
  let onVisChange: (() => void) | null = null;

  function fire(set: Set<() => void>): void {
    for (const fn of set) {
      try {
        fn();
      } catch {
        /* one listener must not stop the others */
      }
    }
  }

  const sleep = (ms: number) => new Promise<void>((resolve) => { setTimeout(resolve, ms); });

  /** Ask for every ability. `map` fills in as answers arrive. */
  function probe(): { map: Map<string, boolean>; done: Promise<void> } {
    const map = new Map<string, boolean>();
    const done = Promise.all(PROBE_ABILITIES.map(async (ability) => {
      if (!mayRequestProfile && (ability === "getUserProfile" || ability === "getUserProfile.level")) return;
      try {
        map.set(ability, Boolean(await sdk!.isSupport(ability)));
      } catch {
        map.set(ability, false);
      }
    })).then(() => {});
    return { map, done };
  }

  /** Publish one consistent snapshot, then attach whatever it made possible. */
  async function apply(map: Map<string, boolean>, containerTimeoutMs = 0): Promise<void> {
    const before = JSON.stringify(capabilities);
    supportMap = new Map(map);
    capabilities = buildCapabilities();
    sharedStorage ??= buildSharedStorage();
    watchPageClose();
    if (JSON.stringify(capabilities) !== before) fire(capabilityListeners);
    await viewport.init({ timeoutMs: containerTimeoutMs });
    if (options.autoImmersive && !immersiveRequested && isSupported("setContainerMode")) {
      immersiveRequested = true;
      // After subscribing, so the first full state is never missed.
      viewport.setMode({ immersive: true }).catch(() => { immersiveRequested = false; });
    }
  }

  /** Resolves within the budget. Slower answers still land and upgrade the page. */
  async function connect(budgetMs: number, delays: readonly number[]): Promise<void> {
    const generation = ++initGeneration;
    const current = () => generation === initGeneration;
    let landed = false;
    const land = async (map: Map<string, boolean>, attempt: number) => {
      if (!current()) return;
      landed = answered = true;
      settled = !inApp || Boolean(map.get("getContainerState")) || attempt >= delays.length;
      await apply(map, CONTAINER_READ_TIMEOUT_MS);
      if (!settled) void retry(attempt).catch(() => {});
    };
    const retry = async (attempt: number) => {
      await sleep(delays[attempt]);
      if (!current()) return;
      const next = probe();
      await next.done;
      await land(next.map, attempt + 1);
    };

    const { map, done } = probe();
    await withTimeout(() => done.then(() => land(map, 0)), budgetMs);
    // Out of time: start with the answers so far, `land` completes them later.
    if (current() && !landed) await apply(map);
  }

  function watchPageClose(): void {
    // Only after the App answered: the SDK subscribes once, drops a failed
    // subscription silently and never retries it.
    if (!sdk || offPageClose || !isSupported("onPageClose")) return;
    try {
      const off = sdk.onPageClose(() => {
        fire(closeListeners);
        fire(hideListeners);
      });
      if (typeof off === "function") offPageClose = off;
    } catch {
      // A bridge can advertise the hook but reject registration in a
      // preview/web shell. Visibility handling remains available.
      offPageClose = null;
    }
  }

  const host: PlatformHost = {
    id: "bilibili-toy",
    extensionNamespace: "bilibili",
    get capabilities() {
      return capabilities;
    },
    subscribeCapabilities(listener) {
      capabilityListeners.add(listener);
      return () => capabilityListeners.delete(listener);
    },
    assets,
    extensionInterpreter: createStandardPlatformExtensionInterpreter("bilibili"),

    async init() {
      if (typeof document !== "undefined" && !onVisChange) {
        onVisChange = () => {
          const visible = document.visibilityState !== "hidden";
          fire(visible ? showListeners : hideListeners);
          // The bridge may have come up while the player was away.
          if (visible && inApp && sdk && settled && !isSupported("getContainerState")) void connect(0, []);
        };
        document.addEventListener("visibilitychange", onVisChange);
      }
      if (sdk) {
        await connect(normalizeTimeoutMs(options.initTimeoutMs, DEFAULT_BILIBILI_INIT_TIMEOUT_MS), reconnectDelays);
      } else {
        await viewport.init({ timeoutMs: 0 });
      }
    },

    dispose() {
      initGeneration += 1;
      capabilityListeners.clear();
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
    entitlements,
    saveSync,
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
