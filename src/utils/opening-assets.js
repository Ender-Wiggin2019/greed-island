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

const PACK_ART_SIZES = new Set([128, 384, 640, 1024]);

// Flat starburst halos mounted behind a card as it flips (opening.css .hs-burst).
export const RARITY_BURST_URLS = Object.freeze(
  ["matte", "satin", "holo", "cosmos", "mythic"].map((tier) => assetUrl(`/art/opening/rarity-burst-${tier}.webp`)),
);

// Book! stage dressing (book-stage.css generated-art pass).
export const BOOK_STAGE_ART_URLS = Object.freeze([
  "/art/book/summon-sigil-768.webp",
  "/art/book/book-stage-desk.webp",
  "/art/book/page-clasp.webp",
  "/art/book/battle-watermark.webp",
]);

export function getPackImageUrl(artId, size = 640) {
  const safeId = packArtId(artId);
  const safeSize = PACK_ART_SIZES.has(Number(size)) ? Number(size) : 640;
  return assetUrl(`/art/shop-v3/${safeId}-${safeSize}.webp`);
}

/** Alpha mask of the foil-stamped areas (logo, title, crimps) — see tools/pack-print. */
export function getPackFoilUrl(artId) {
  return assetUrl(`/art/shop-v3/${packArtId(artId)}-foil.webp`);
}

export function getWarmPackUrl(artId) {
  const url = getPackImageUrl(artId);
  return sharedAssetRefs.has(url) ? url : null;
}

export function getWarmSharedImage(url) {
  return sharedAssetRefs.get(url) ?? null;
}

function warmSharedUrl(url, priority = "low") {
  if (!url || typeof Image === "undefined") return Promise.resolve(null);
  if (sharedAssetRefs.has(url)) return Promise.resolve(sharedAssetRefs.get(url));
  if (sharedAssetPromises.has(url)) return sharedAssetPromises.get(url);
  const p = decodeOpeningImage(url, { priority })
    .then((img) => {
      sharedAssetRefs.set(url, img);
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

/**
 * Warm a single booster pack image at high priority (e.g. hovered/selected pack).
 */
export function preloadPackArt(artId, priority = "high") {
  return warmSharedUrl(getPackImageUrl(artId), priority);
}

/**
 * Upfront warm of every formal booster wrapper, the opening counter backdrop,
 * coin sprite, card back, and illustrated card templates so opening a pack
 * never stalls on a late image request. Shop-only banner art is intentionally
 * left to its visible `<picture>` / `<img>` elements and is not preloaded here.
 */
export function preloadCoreOpeningAssets({ frame = "illustrated", includeStarter = false } = {}) {
  if (typeof window === "undefined" || typeof Image === "undefined") return;
  const isMobile = window.matchMedia?.("(max-width: 600px)").matches;
  const allPackIds = includeStarter
    ? PACK_ART_IDS
    : PACK_ART_IDS.filter((id) => id !== "starter");
  const highUrls = [
    getPackImageUrl("relic"),
    "/art/icons/coin.webp",
    isMobile ? "/art/shop-v3/counter-table-mobile.webp" : "/art/shop-v3/counter-table.webp",
    frame === "illustrated" ? ILLUSTRATED_CARD_BACK_URL : UI_CARD_BACK_URL,
  ];
  const lowUrls = [
    ...allPackIds.filter((id) => id !== "relic").map((id) => getPackImageUrl(id)),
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
    ...RARITY_BURST_URLS,
    // Book! summon plays in its first ~0.4 s; a cold sigil would miss it.
    ...BOOK_STAGE_ART_URLS,
  ];
  highUrls.forEach((url) => { void warmSharedUrl(url, "high"); });
  lowUrls.forEach((url) => { void warmSharedUrl(url, "low"); });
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
    // CardImage uses the same display URL for opening/detail cards. Keeping
    // this explicit avoids preloading a master that the reveal never mounts.
    urls.add(cardArtURL(String(draw.id), draw.variant === "alt" ? "alt" : "normal", "display"));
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
export const DECODE_GRACE_AFTER_LOAD_MS = 6000;
export const IMAGE_LOAD_TIMEOUT_MS = 30000;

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
    const loadTimer = loadTimeoutMs > 0
      ? setTimeout(() => finish(
          reject,
          new OpeningAssetPreloadError(`卡牌插画加载超时：${url}`, { failedUrls: [url] }),
        ), loadTimeoutMs)
      : null;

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
    const onAbort = () => {
      // Clearing src lets browser implementations stop an in-flight request;
      // stale completion is still guarded by `settled` and the caller's key.
      try { image.src = ""; } catch { /* best effort */ }
      finish(reject, abortError());
    };

    const hasDecode = typeof image.decode === "function";
    image.onload = () => {
      // When decode() exists, onload only tells us bytes arrived. Resolving
      // here would let the reveal mount before the browser finished decoding,
      // so wait for decode() — but only for a bounded grace period.
      if (!hasDecode) {
        finish(resolve, image);
        return;
      }
      if (decodeGraceMs > 0 && !graceTimer) {
        graceTimer = setTimeout(() => finish(resolve, image), decodeGraceMs);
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
          () => finish(resolve, image),
          (cause) => finish(
            reject,
            new OpeningAssetPreloadError(`卡牌插画解码失败：${url}`, {
              failedUrls: [url],
              cause,
            }),
          ),
        );
    }
  });
}

/**
 * Preload every asset needed by one purchased opening. A rejection carries
 * all failed URLs so the UI can explain and retry the same purchase safely.
 */
export async function preloadOpeningAssets(opening, options = {}) {
  const { frame = "illustrated", signal, imageFactory, onProgress } = options;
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
  const settled = await Promise.allSettled(urls.map(async (url) => {
    try {
      const prewarmed = !imageFactory ? sharedAssetRefs.get(url) : null;
      const image = retained?.get(url) ?? prewarmed ?? await decodeOpeningImage(url, { imageFactory, signal });
      report(url, "ready");
      return image;
    } catch (error) {
      report(url, "error");
      throw error;
    }
  }));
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
