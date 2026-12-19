/* ============================================================================
 * GREED ISLAND · STANDALONE WEB / PWA PLATFORM HOST (@gi/platform-web)
 *
 * Preserves 100% of existing standalone web behavior (hxh.ender-wiggin.com,
 * self-host, PWA) behind the unified PlatformHost contract.
 * ============================================================================ */

import {
  createAssetResolver,
  createStandardPlatformExtensionInterpreter,
  type CapabilitiesSnapshot,
  type EntitlementService,
  type OfferDefinition,
  type OfferLiveState,
  type PlatformHost,
  type ViewportState,
} from "@gi/runtime-contract";

export interface CreateWebPlatformOptions {
  readonly id?: string;
  readonly offers?: readonly OfferDefinition[];
  readonly allowExternalLinks?: boolean;
  readonly allowServerModeSwitch?: boolean;
  readonly allowEditionSwitch?: boolean;
  readonly allowServiceWorker?: boolean;
  readonly allowCustomTelemetry?: boolean;
  readonly allowLocalePathRewrite?: boolean;
  readonly assetHashTable?: Record<string, string> | null;
  readonly assetMode?: "root-hashed" | "relative-hashed" | "plain-relative" | "passthrough";
}

function readWebViewport(): ViewportState {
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

function triggerBrowserDownload(blob: Blob | undefined, dataUrl: string, fileName: string): void {
  const safeName = fileName.endsWith(".png") ? fileName : `${fileName}.png`;
  const anchor = document.createElement("a");
  let objectUrl: string | null = null;
  if (blob && typeof URL?.createObjectURL === "function") {
    objectUrl = URL.createObjectURL(blob);
    anchor.href = objectUrl;
  } else {
    anchor.href = dataUrl;
  }
  anchor.download = safeName;
  anchor.rel = "noopener";
  anchor.style.display = "none";
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  if (objectUrl) {
    window.setTimeout(() => URL.revokeObjectURL(objectUrl), 60_000);
  }
}

async function copyTextBrowser(text: string): Promise<boolean> {
  const value = String(text || "");
  if (typeof navigator !== "undefined" && navigator.clipboard && typeof navigator.clipboard.writeText === "function") {
    try {
      await navigator.clipboard.writeText(value);
      return true;
    } catch {
      /* fallback below */
    }
  }
  if (typeof document === "undefined") return false;
  const ta = document.createElement("textarea");
  ta.value = value;
  ta.setAttribute("readonly", "");
  ta.style.position = "fixed";
  ta.style.top = "-9999px";
  ta.style.opacity = "0";
  document.body.appendChild(ta);
  ta.focus();
  ta.select();
  ta.setSelectionRange(0, value.length);
  let ok = false;
  try {
    ok = document.execCommand("copy");
  } finally {
    document.body.removeChild(ta);
  }
  return ok;
}

function createWebEntitlementService(offers: readonly OfferDefinition[]): EntitlementService {
  const activeOffers = offers.filter((o) => o.enabled !== false);
  const interpreter = createStandardPlatformExtensionInterpreter("web");
  const listeners = new Set<() => void>();
  let claimedMap: Record<string, { claimedAt: number }> = {};
  let vouchersMap: Record<string, number> = {};
  let states: OfferLiveState[] = [];

  function rebuild(): void {
    states = activeOffers.map((offer) => {
      const claim = claimedMap[offer.id];
      const isFree = offer.condition.kind === "free";
      const remainingVouchers: Record<string, number> = {};
      for (const reward of offer.rewards) {
        if (reward.type === "platform_voucher") {
          const left = vouchersMap[reward.packId] || 0;
          if (left > 0) remainingVouchers[reward.packId] = left;
        }
      }
      const status = claim ? "claimed" : isFree ? "eligible" : "locked";
      return {
        offer,
        status,
        claimedAt: claim?.claimedAt ?? null,
        canTriggerCta: !claim && !isFree && offer.ctaAction.type !== "none",
        canClaim: status === "eligible",
        ...(Object.keys(remainingVouchers).length > 0 ? { remainingVouchers } : {}),
      };
    });
  }

  function emit(): void {
    rebuild();
    for (const fn of listeners) {
      try {
        fn();
      } catch {
        /* ignore */
      }
    }
  }

  rebuild();

  return {
    offers: activeOffers,
    async prefetch() {
      emit();
    },
    syncFromExtensions(extensions) {
      const raw = extensions?.web ?? null;
      const decoded = interpreter.decode(raw);
      claimedMap = decoded.claimedOffers;
      vouchersMap = decoded.vouchers;
      emit();
    },
    getAllStates() {
      return states;
    },
    getState(offerId) {
      return states.find((s) => s.offer.id === offerId) ?? null;
    },
    isUnlocked(offerId) {
      const st = states.find((s) => s.offer.id === offerId);
      return Boolean(st && (st.status === "eligible" || st.status === "claimed"));
    },
    async triggerAction(offerId) {
      const offer = activeOffers.find((o) => o.id === offerId);
      if (!offer) return { launched: false, error: "Offer not found" };
      if (offer.ctaAction.type === "navigate" && offer.ctaAction.target.type === "url" && typeof window !== "undefined") {
        window.open(offer.ctaAction.target.url, "_blank", "noopener,noreferrer");
        return { launched: true };
      }
      return { launched: false };
    },
    async refresh() {
      emit();
    },
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
}

export function createWebPlatform(options: CreateWebPlatformOptions = {}): PlatformHost {
  const hasNativeShare =
    typeof navigator !== "undefined" &&
    typeof navigator.share === "function" &&
    typeof navigator.canShare === "function";

  const isStandalonePwa =
    typeof window !== "undefined" &&
    Boolean(window.matchMedia?.("(display-mode: standalone)").matches);

  const capabilities: CapabilitiesSnapshot = Object.freeze({
    runtimeEnv: isStandalonePwa ? "pwa" : "standalone-web",
    isAppContainer: false,
    containerSafeArea: false,
    containerModeControl: false,
    camera: false,
    microphone: false,
    saveImageToAlbum: false,
    saveVideoToAlbum: false,
    shareImage: hasNativeShare,
    shareLink: typeof navigator !== "undefined" && typeof navigator.share === "function",
    qrCode: false,
    cloudSync: false,
    sharedCloudSync: false,
    userProfile: false,
    userLevel: false,
    inputSafety: false,
    leaderboard: false,
    billing: false,
    creatorPerks: Boolean(options.offers?.some((o) => o.enabled !== false)),
    aiChat: false,
    inAppNavigate: false,
    allowFreeText: true,
    allowExternalLinks: options.allowExternalLinks ?? true,
    allowServerModeSwitch: options.allowServerModeSwitch ?? true,
    allowEditionSwitch: options.allowEditionSwitch ?? true,
    allowServiceWorker: options.allowServiceWorker ?? true,
    allowCustomTelemetry: options.allowCustomTelemetry ?? true,
    allowLocalePathRewrite: options.allowLocalePathRewrite ?? true,
  });

  const assets = createAssetResolver({
    mode: options.assetMode ?? (options.assetHashTable ? "root-hashed" : "passthrough"),
    hashTable: options.assetHashTable ?? null,
    preferCompactStereo: false,
    hasSourceMaster: true,
  });

  const hideListeners = new Set<() => void>();
  const showListeners = new Set<() => void>();
  let onVisChange: (() => void) | null = null;
  let onPageHide: (() => void) | null = null;

  return {
    id: options.id ?? "web",
    extensionNamespace: "web",
    capabilities,
    assets,
    extensionInterpreter: createStandardPlatformExtensionInterpreter("web"),
    async init() {
      if (typeof document !== "undefined" && !onVisChange) {
        onVisChange = () => {
          const list = document.visibilityState === "hidden" ? hideListeners : showListeners;
          for (const fn of list) {
            try {
              fn();
            } catch {
              /* ignore */
            }
          }
        };
        document.addEventListener("visibilitychange", onVisChange);
      }
      if (typeof window !== "undefined" && !onPageHide) {
        onPageHide = () => {
          for (const fn of hideListeners) {
            try {
              fn();
            } catch {
              /* ignore */
            }
          }
        };
        window.addEventListener("pagehide", onPageHide);
      }
    },
    dispose() {
      if (typeof document !== "undefined" && onVisChange) {
        document.removeEventListener("visibilitychange", onVisChange);
        onVisChange = null;
      }
      if (typeof window !== "undefined" && onPageHide) {
        window.removeEventListener("pagehide", onPageHide);
        onPageHide = null;
      }
    },
    viewport: {
      getState: readWebViewport,
      subscribe(listener) {
        if (typeof window === "undefined") return () => {};
        const handler = () => listener(readWebViewport());
        window.addEventListener("resize", handler);
        return () => window.removeEventListener("resize", handler);
      },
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
    },
    media: {
      async saveImage({ blob, dataUrl, fileName }) {
        triggerBrowserDownload(blob, dataUrl, fileName);
        return { method: "download" };
      },
      async shareImage({ blob, fileName = "greed-island.png", title = "贪婪之岛", text = "" }) {
        if (!blob || typeof navigator === "undefined" || typeof navigator.share !== "function") {
          throw new Error("Web Share API unavailable");
        }
        const file = new File([blob], fileName, { type: "image/png" });
        await navigator.share({ files: [file], title, text });
      },
      async shareLink({ title = "贪婪之岛", text = "" }) {
        if (typeof navigator !== "undefined" && typeof navigator.share === "function") {
          await navigator.share({ title, text, url: typeof window !== "undefined" ? window.location.href : undefined });
          return;
        }
        if (typeof window !== "undefined") {
          await copyTextBrowser(window.location.href);
        }
      },
      copyText: copyTextBrowser,
      async copyImage(blob) {
        if (typeof navigator === "undefined" || !navigator.clipboard?.write || typeof ClipboardItem === "undefined") {
          return false;
        }
        await navigator.clipboard.write([new ClipboardItem({ "image/png": blob })]);
        return true;
      },
    },
    entitlements: createWebEntitlementService(options.offers ?? []),
    telemetry: {
      track() {
        /* Standalone web uses its existing src/telemetry collector directly */
      },
      setBusy() {
        /* no-op */
      },
    },
    navigation: {
      async openTarget(target) {
        if (target.type === "url" && typeof window !== "undefined") {
          window.open(target.url, "_blank", "noopener,noreferrer");
        }
      },
    },
  };
}
