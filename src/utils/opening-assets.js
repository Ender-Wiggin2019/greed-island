import { artURL } from "../game.js";

export const UI_CARD_BACK_URL = "/art/brand/island-mark-180.png";
export const ILLUSTRATED_CARD_BACK_URL = "/art/book/card-back.webp";
const CARD_TEMPLATE_TYPES = new Set(["slot", "spell", "item", "gm"]);

const CARD_ART_ERROR = "OPENING_ASSET_PRELOAD_FAILED";
const CARD_ART_ABORTED = "OPENING_ASSET_PRELOAD_ABORTED";
const warmImageRefs = new Map();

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

/**
 * Build the exact image URLs that the opening stage can render.
 * Draws are de-duplicated by URL (repeated cards still remain in opening.cards).
 */
export function getOpeningAssetUrls(opening, { frame = "ui" } = {}) {
  const illustrated = frame === "illustrated";
  const urls = new Set([
    illustrated ? ILLUSTRATED_CARD_BACK_URL : UI_CARD_BACK_URL,
  ]);

  for (const draw of Array.isArray(opening?.cards) ? opening.cards : []) {
    if (draw?.id == null || String(draw.id) === "") continue;
    urls.add(artURL(String(draw.id), draw.variant === "alt" ? "alt" : "normal"));
    if (illustrated) {
      if (draw.variant === "alt") {
        urls.add("/art/templates/full.webp");
      } else {
        const type = CARD_TEMPLATE_TYPES.has(draw.type) ? draw.type : "item";
        urls.add(`/art/templates/${type}.webp`);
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
export function decodeOpeningImage(url, {
  imageFactory = defaultImageFactory,
  signal,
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
  if ("fetchPriority" in image) image.fetchPriority = "high";

  return new Promise((resolve, reject) => {
    let settled = false;

    const cleanup = () => {
      if (signal) signal.removeEventListener("abort", onAbort);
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
      // here would let the reveal mount before the browser finished decoding.
      if (!hasDecode) finish(resolve, image);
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
  const { frame = "ui", signal, imageFactory, onProgress } = options;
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

  const settled = await Promise.allSettled(
    urls.map((url) => decodeOpeningImage(url, { imageFactory, signal }).then(
      (image) => {
        report(url, "ready");
        return image;
      },
      (error) => {
        report(url, "error");
        throw error;
      },
    )),
  );
  // A close or newer purchase may abort while the final decode settles. Do
  // not repopulate the warm-reference cache for that stale run.
  assertNotAborted(signal);
  const failed = settled
    .map((entry, index) => ({ entry, url: urls[index] }))
    .filter(({ entry }) => entry.status === "rejected");

  const warmRefs = warmImageRefs.get(openingKey) || new Map();
  settled.forEach((entry, index) => {
    if (entry.status === "fulfilled") warmRefs.set(urls[index], entry.value);
  });
  warmImageRefs.set(openingKey, warmRefs);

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
