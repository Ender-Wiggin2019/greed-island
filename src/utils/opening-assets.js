import { stereoImageUrls } from "./stereo-images.js";
import { getParallaxCardAsset } from "./parallax-cards.ts";
import { getOpeningArtSize, prefersLightRendering } from "./opening-render.js";
import { cardArtURL } from "../game.js";
import { assetUrl } from "../../shared/pwa/assets.js";
import { PACK_ART_IDS, packArtId } from "../game-rules.js";
import { ILLUSTRATED_CARD_BACK_URL, ILLUSTRATED_FULL_FRAME_URL, normalFrameURL } from "../card-frames.js";

export const UI_CARD_BACK_URL = "/art/brand/island-mark-180.png";

const CARD_ART_ERROR = "OPENING_ASSET_PRELOAD_FAILED";
const CARD_ART_ABORTED = "OPENING_ASSET_PRELOAD_ABORTED";
const warmImageRefs = new Map();
const sharedAssetRefs = new Map();
const sharedAssetPromises = new Map();
const MAX_WARM_OPENINGS = 2;
const MAX_WARM_IMAGES_PER_OPENING = 16;
export const MAX_SHARED_IMAGE_REFS = 16;

export const CONSTRAINED_DECODE_WORKERS = 2;
export const DEFAULT_DECODE_WORKERS = 4;
export const MAX_DECODE_WORKERS = 6;
export const CORE_LOW_WARM_WORKERS = 2;

const PACK_ART_SIZES = new Set([128, 384, 640, 1024]);

export function getPackImageUrl(artId, size = 640) {
  const safeId = packArtId(artId);
  const safeSize = PACK_ART_SIZES.has(Number(size)) ? Number(size) : 640;
  return assetUrl(`/art/shop-v3/${safeId}-${safeSize}.webp`);
}

/** Per-wrapper stamp mask for the foil seals, lettering and selected artwork. */
export function getPackFoilUrl(artId) {
  return assetUrl(`/art/shop-v3/${packArtId(artId)}-foil.webp`);
}

function hardwareConcurrency() {
  try {
    return Number(globalThis.navigator?.hardwareConcurrency) || 0;
  } catch {
    return 0;
  }
}

function constrainedOpeningDevice() {
  if (prefersLightRendering()) return true;
  try {
    const width = Number(globalThis.window?.innerWidth);
    return width > 0 && width <= 760;
  } catch {
    return false;
  }
}

/** Select a small, bounded decode pool without making tests depend on a DOM. */
export function getOpeningDecodeWorkers({
  constrained = constrainedOpeningDevice(),
  cores = hardwareConcurrency(),
} = {}) {
  if (constrained) return CONSTRAINED_DECODE_WORKERS;
  if (Number(cores) >= 12) return MAX_DECODE_WORKERS;
  if (Number(cores) >= 8) return 5;
  return DEFAULT_DECODE_WORKERS;
}

function rememberSharedImage(url, image) {
  if (!url || !image) return image;
  // Map insertion order is the LRU order. A decoded pack wrapper must not
  // keep every previously visited wrapper alive for the whole session.
  sharedAssetRefs.delete(url);
  sharedAssetRefs.set(url, image);
  while (sharedAssetRefs.size > MAX_SHARED_IMAGE_REFS) {
    sharedAssetRefs.delete(sharedAssetRefs.keys().next().value);
  }
  return image;
}

function getSharedImage(url) {
  const image = sharedAssetRefs.get(url);
  if (!image) return null;
  rememberSharedImage(url, image);
  return image;
}

export function getWarmPackUrl(artId) {
  const url = getPackImageUrl(artId);
  return getSharedImage(url) ? url : null;
}

export function getWarmSharedImage(url) {
  return getSharedImage(url);
}

function warmSharedUrl(url, priority = "low") {
  if (!url || typeof Image === "undefined") return Promise.resolve(null);
  const sharedImage = getSharedImage(url);
  if (sharedImage) return Promise.resolve(sharedImage);
  if (sharedAssetPromises.has(url)) return sharedAssetPromises.get(url);
  const p = decodeOpeningImage(url, { priority })
    .then((img) => {
      rememberSharedImage(url, img);
      sharedAssetPromises.delete(url);
      return img;
    })
    .catch(() => {
      sharedAssetPromises.delete(url);
      return null;
    });
  sharedAssetPromises.set(url, p);
  return p;
}

async function warmSharedUrlsBounded(urls, priority = "low", workerCount = CORE_LOW_WARM_WORKERS) {
  let nextIndex = 0;
  const worker = async () => {
    while (true) {
      const index = nextIndex++;
      if (index >= urls.length) return;
      await warmSharedUrl(urls[index], priority);
    }
  };
  await Promise.all(Array.from({ length: Math.min(workerCount, urls.length) }, worker));
}

/**
 * Warm a single booster pack image at high priority (e.g. hovered/selected pack).
 */
export function preloadPackArt(artId, priority = "high") {
  // Cosmetic layers are best effort. A missing mask must never block a draw.
  void warmSharedUrl(getPackFoilUrl(artId), "low");
  void warmSharedUrl("/art/shop-v3/foil-glitter.webp", "low");
  return warmSharedUrl(getPackImageUrl(artId), priority);
}

/**
 * Upfront warm of the common booster wrappers, the opening counter backdrop,
 * coin sprite, card back, and illustrated card templates so opening a pack
 * never stalls on a late image request. Shop-only banner art is intentionally
 * left to its visible `<picture>` / `<img>` elements and is not preloaded here.
 */
export function preloadCoreOpeningAssets({ frame = "illustrated", includeStarter = false } = {}) {
  if (typeof window === "undefined" || typeof Image === "undefined") return;
  const lightRendering = constrainedOpeningDevice();
  const allPackIds = includeStarter
    ? PACK_ART_IDS
    : PACK_ART_IDS.filter((id) => id !== "starter");
  if (includeStarter) void preloadPackArt("starter");
  const highUrls = [
    getPackImageUrl("relic"),
    "/art/icons/coin.webp",
    frame === "illustrated" ? ILLUSTRATED_CARD_BACK_URL : UI_CARD_BACK_URL,
  ];
  const lowUrls = [
    // Low-memory / reduced-motion devices should not decode every wrapper on
    // startup. The selected pack and visible opening still warm on demand.
    ...(lightRendering ? [] : allPackIds
      .filter((id) => id !== "relic" && id !== "stereo_art")
      .map((id) => getPackImageUrl(id))),
    ...(frame === "illustrated"
      ? [
          normalFrameURL("slot"),
          normalFrameURL("spell"),
          normalFrameURL("item"),
          ILLUSTRATED_FULL_FRAME_URL,
        ]
      : []),
    ...(includeStarter
      ? [
          cardArtURL("022", "normal", "display"),
          cardArtURL("022", "alt", "display"),
        ]
      : []),
  ];
  highUrls.forEach((url) => { void warmSharedUrl(url, "high"); });
  void warmSharedUrlsBounded(lowUrls, "low", lightRendering ? 1 : CORE_LOW_WARM_WORKERS);
}

function normalizeFetchPriority(priority) {
  return priority === "high" || priority === "low" ? priority : "auto";
}

export class OpeningAssetPreloadError extends Error {
  constructor(message, { failedUrls = [], cause = null, code = CARD_ART_ERROR } = {}) {
    super(message);
    this.name = "OpeningAssetPreloadError";
    this.code = code;
    this.failedUrls = failedUrls;
    this.cause = cause;
  }
}

function abortError() {
  return new OpeningAssetPreloadError("卡牌插画加载已取消。", {
    code: CARD_ART_ABORTED,
  });
}

function defaultImageFactory() {
  if (typeof Image === "undefined") {
    throw new OpeningAssetPreloadError("当前环境不支持图片预载。", {
      failedUrls: [],
    });
  }
  return new Image();
}

function assertNotAborted(signal) {
  if (signal?.aborted) throw abortError();
}

export function getOpeningAssetKey(opening) {
  if (opening?.openingId) return String(opening.openingId);
  if (opening?.idempotencyKey) return String(opening.idempotencyKey);
  const packId = opening?.pack?.id ?? "unknown-pack";
  const draws = Array.isArray(opening?.cards)
    ? opening.cards.map((draw) => `${draw?.id ?? ""}:${draw?.variant ?? "normal"}`).join(",")
    : "";
  return `${packId}:${draws}`;
}

/** Keep decoded Image objects strongly reachable until the opening is closed. */
export function releaseOpeningAssetRefs(openingOrKey) {
  const key = typeof openingOrKey === "string"
    ? openingOrKey
    : getOpeningAssetKey(openingOrKey);
  warmImageRefs.delete(key);
}

/** True when an opening has decoded this exact URL and retained it for reveal. */
export function isOpeningAssetWarm(url) {
  if (!url) return false;
  for (const refs of warmImageRefs.values()) {
    if (refs.has(url)) return true;
  }
  return false;
}

function rememberWarmRefs(openingKey, refs) {
  // Keep only the small, purchase-scoped set that the reveal can still mount.
  // This is deliberately bounded even if a caller forgets to release a stale
  // opening after navigation or a failed retry.
  while (refs.size > MAX_WARM_IMAGES_PER_OPENING) {
    refs.delete(refs.keys().next().value);
  }
  warmImageRefs.delete(openingKey);
  warmImageRefs.set(openingKey, refs);
  while (warmImageRefs.size > MAX_WARM_OPENINGS) {
    warmImageRefs.delete(warmImageRefs.keys().next().value);
  }
}

/**
 * Build the exact image URLs that the opening stage can render.
 * Draws are de-duplicated by URL (repeated cards still remain in opening.cards).
 */
export function getOpeningAssetUrls(opening, { frame = "illustrated" } = {}) {
  const illustrated = frame === "illustrated";
  const urls = new Set([
    illustrated ? ILLUSTRATED_CARD_BACK_URL : UI_CARD_BACK_URL,
  ]);

  if (opening?.pack?.id) {
    // PackArt mounts the same 640 px URL during the sealed / charging stage;
    // decode it with the opening assets so the first reveal has no late swap.
    urls.add(getPackImageUrl(packArtId(opening.pack.id)));
  }

  for (const draw of Array.isArray(opening?.cards) ? opening.cards : []) {
    if (draw?.id == null || String(draw.id) === "") continue;
    if (opening.pack?.id === "stereo_art" && draw.stereo === true) {
      const asset = getParallaxCardAsset(String(draw.id));
      if (asset) {
        for (const layer of Object.values(stereoImageUrls(asset))) urls.add(layer);
        // The stereo face supplies its own frame. Never fetch a second
        // flat full-art portrait or block the reveal waiting for it.
        continue;
      }
    }
    // Keep the preload and reveal on the same responsive resource. A small
    // phone may intentionally use the 480 px art; never warm the source
    // master just because the reveal also has a display fallback.
    urls.add(cardArtURL(
      String(draw.id),
      draw.variant === "alt" ? "alt" : "normal",
      getOpeningArtSize(opening),
    ));
    if (illustrated) {
      if (draw.variant === "alt") {
        urls.add(ILLUSTRATED_FULL_FRAME_URL);
      } else {
        urls.add(normalFrameURL(draw.type));
      }
    }
  }
  return [...urls];
}

/**
 * Decode one image before it is mounted by CardImage/CardBack.
 * The factory is injectable so slow/failing network behavior can be tested
 * without a browser DOM.
 */
// iOS Safari can leave img.decode() pending forever under memory pressure
// (large off-DOM images during a heavy reveal). Once the bytes have loaded the
// image is renderable, so stop waiting for decode() after a short grace; and
// never let one asset hang the opening: fail it as retryable instead.
export const DECODE_GRACE_AFTER_LOAD_MS = 1200;
export const IMAGE_LOAD_TIMEOUT_MS = 15000;

export function decodeOpeningImage(url, {
  imageFactory = defaultImageFactory,
  signal,
  priority = "high",
  decodeGraceMs = DECODE_GRACE_AFTER_LOAD_MS,
  loadTimeoutMs = IMAGE_LOAD_TIMEOUT_MS,
} = {}) {
  assertNotAborted(signal);

  let image;
  try {
    image = imageFactory();
  } catch (cause) {
    return Promise.reject(cause);
  }

  image.decoding = "async";
  image.loading = "eager";
  if ("fetchPriority" in image) image.fetchPriority = normalizeFetchPriority(priority);

  return new Promise((resolve, reject) => {
    let settled = false;
    let graceTimer = null;
    let loadTimer = null;
    let loaded = false;
    let decodeFailed = false;
    let decodeFailure = null;
    // Real HTMLImageElement instances expose completion/dimension state. A
    // minimal test double that only implements decode() has no later load
    // signal to wait for, so a rejected decode must fail it immediately.
    const hasLoadSignals = (
      "complete" in image ||
      "naturalWidth" in image ||
      typeof image.addEventListener === "function"
    );

    const cleanup = () => {
      if (signal) signal.removeEventListener("abort", onAbort);
      if (graceTimer) clearTimeout(graceTimer);
      if (loadTimer) clearTimeout(loadTimer);
      image.onload = null;
      image.onerror = null;
    };
    const finish = (callback, value) => {
      if (settled) return;
      settled = true;
      cleanup();
      callback(value);
    };
    const invalidLoadedImage = () => (
      typeof image.naturalWidth === "number" &&
      image.complete === true &&
      image.naturalWidth === 0
    );
    const finishLoaded = () => {
      if (invalidLoadedImage()) {
        finish(
          reject,
          new OpeningAssetPreloadError(`卡牌插画加载失败：${url}`, { failedUrls: [url] }),
        );
        return;
      }
      finish(resolve, image);
    };
    const finishDecodeFailure = () => finish(
      reject,
      new OpeningAssetPreloadError(`卡牌插画解码失败：${url}`, {
        failedUrls: [url],
        cause: decodeFailure,
      }),
    );
    const onAbort = () => {
      // Clearing src lets browser implementations stop an in-flight request;
      // stale completion is still guarded by `settled` and the caller's key.
      try { image.src = ""; } catch { /* best effort */ }
      finish(reject, abortError());
    };

    const hasDecode = typeof image.decode === "function";
    image.onload = () => {
      loaded = true;
      // A valid load event is enough to recover from browsers that reject
      // decode() before the bytes finish arriving. If decode is still pending,
      // give it a short grace period, then let the loaded image render.
      if (!hasDecode || decodeFailed) {
        finishLoaded();
        return;
      }
      if (decodeGraceMs > 0 && !graceTimer) {
        graceTimer = setTimeout(finishLoaded, decodeGraceMs);
      } else if (decodeGraceMs <= 0) {
        finishLoaded();
      }
    };
    image.onerror = (cause) => finish(
      reject,
      new OpeningAssetPreloadError(`卡牌插画加载失败：${url}`, {
        failedUrls: [url],
        cause,
      }),
    );
    if (signal) signal.addEventListener("abort", onAbort, { once: true });

    if (loadTimeoutMs > 0) {
      loadTimer = setTimeout(() => finish(
        reject,
        new OpeningAssetPreloadError(`卡牌插画加载超时：${url}`, { failedUrls: [url] }),
      ), loadTimeoutMs);
    }

    try {
      image.src = url;
    } catch (cause) {
      finish(
        reject,
        new OpeningAssetPreloadError(`卡牌插画加载失败：${url}`, {
          failedUrls: [url],
          cause,
        }),
      );
      return;
    }

    if (hasDecode) {
      Promise.resolve()
        .then(() => image.decode())
        .then(
          finishLoaded,
          (cause) => {
            decodeFailed = true;
            decodeFailure = cause;
            // Do not reject yet: Safari and some test doubles reject decode()
            // before a valid onload. A later onerror still rejects the image.
            if (loaded || (image.complete && image.naturalWidth > 0)) finishLoaded();
            else if ((image.complete === true && image.naturalWidth === 0) || !hasLoadSignals) {
              finishDecodeFailure();
            }
          },
        );
    }
  });
}

/**
 * Preload every asset needed by one purchased opening. A rejection carries
 * all failed URLs so the UI can explain and retry the same purchase safely.
 */
export async function preloadOpeningAssets(opening, options = {}) {
  const {
    frame = "illustrated",
    signal,
    imageFactory,
    onProgress,
    priority = "high",
  } = options;
  const urls = getOpeningAssetUrls(opening, { frame });
  const openingKey = getOpeningAssetKey(opening);
  assertNotAborted(signal);
  let completed = 0;
  const report = (url, status) => {
    completed += 1;
    try {
      onProgress?.({ completed, total: urls.length, url, status });
    } catch {
      // Progress reporting must never make a valid image decode fail.
    }
  };

  const retained = warmImageRefs.get(openingKey);
  const requestedWorkers = options.workerCount ?? getOpeningDecodeWorkers();
  const workerCount = Math.max(1, Math.min(MAX_DECODE_WORKERS, Number(requestedWorkers) || DEFAULT_DECODE_WORKERS));
  const settled = new Array(urls.length);
  let nextIndex = 0;

  const decodeWorker = async () => {
    while (true) {
      assertNotAborted(signal);
      const index = nextIndex++;
      if (index >= urls.length) return;
      const url = urls[index];
      try {
        const prewarmed = !imageFactory ? getSharedImage(url) : null;
        const image = retained?.get(url) ?? prewarmed ?? await decodeOpeningImage(url, {
          imageFactory,
          signal,
          priority,
        });
        report(url, "ready");
        settled[index] = { status: "fulfilled", value: image };
      } catch (error) {
        report(url, "error");
        settled[index] = { status: "rejected", reason: error };
      }
    }
  };

  const activeWorkers = Math.min(workerCount, urls.length);
  await Promise.all(Array.from({ length: activeWorkers }, () => decodeWorker()));
  // A close or newer purchase may abort while the final decode settles. Do
  // not repopulate the warm-reference cache for that stale run.
  assertNotAborted(signal);
  const failed = settled
    .map((entry, index) => ({ entry, url: urls[index] }))
    .filter(({ entry }) => entry.status === "rejected");

  const warmRefs = new Map();
  settled.forEach((entry, index) => {
    if (entry.status === "fulfilled") warmRefs.set(urls[index], entry.value);
  });
  rememberWarmRefs(openingKey, warmRefs);

  if (failed.length) {
    const aborted = failed.find(({ entry }) => entry.reason?.code === CARD_ART_ABORTED);
    if (aborted && failed.every(({ entry }) => entry.reason?.code === CARD_ART_ABORTED)) {
      throw aborted.entry.reason;
    }
    throw new OpeningAssetPreloadError(
      `有 ${failed.length} 项开包资源加载失败，请重试。`,
      {
        failedUrls: failed.map(({ url }) => url),
        cause: failed[0].entry.reason,
      },
    );
  }

  return { urls, images: [...warmRefs.values()] };
}

export const openingAssetErrorCode = CARD_ART_ERROR;
export const openingAssetAbortCode = CARD_ART_ABORTED;
