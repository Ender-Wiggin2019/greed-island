import { decodeOpeningImage } from "./opening-assets.js";

// Book navigation can touch a few pages quickly, but warming the whole
// catalogue would retain decoded bitmaps for no useful reason. Keep the
// recent display/thumb requests bounded and let failed requests retry.
export const CARD_PREVIEW_CACHE_LIMIT = 32;
export const CARD_PREVIEW_BATCH_LIMIT = 8;
export const CARD_PREVIEW_BATCH_CONCURRENCY = 2;
const previewCache = new Map();

function validURL(url) {
  return typeof url === "string" && url.length > 0;
}

function normalizePriority(priority) {
  return priority === "high" || priority === "low" ? priority : "auto";
}

function abortError() {
  const error = new Error("卡图预热已取消。");
  error.name = "AbortError";
  return error;
}

function touch(url, entry) {
  previewCache.delete(url);
  previewCache.set(url, entry);
}

function trimCache(limit = CARD_PREVIEW_CACHE_LIMIT) {
  const maxEntries = Math.max(0, Number.isFinite(Number(limit)) ? Number(limit) : CARD_PREVIEW_CACHE_LIMIT);
  // Prefer evicting decoded bitmaps, but keep the map itself hard-bounded
  // even when a burst of requests is still pending. An evicted pending
  // request may finish for its original caller; a later warm simply retries.
  while (previewCache.size > maxEntries) {
    const ready = [...previewCache].find(([, entry]) => entry.status === "ready");
    const url = ready?.[0] ?? previewCache.keys().next().value;
    previewCache.delete(url);
  }
}

/** Whether a thumb/display URL has already been decoded or observed loaded. */
export function hasWarmCardPreview(url) {
  return validURL(url) && previewCache.get(url)?.status === "ready";
}

/**
 * Record a normal <img> load without starting a second request. CardImage
 * calls this for catalogue thumbs and display images rendered directly.
 */
export function markCardPreviewReady(url, image = null) {
  if (!validURL(url)) return;
  const current = previewCache.get(url);
  if (current?.status === "pending") return;
  touch(url, { status: "ready", image });
  trimCache();
}

/**
 * Warm one explicit card image and wait for decode. Calls for the same URL
 * share one promise; a failed promise is removed so the next call retries.
 */
export function warmCardPreview(url, priority = "low", { signal } = {}) {
  if (!validURL(url)) {
    return Promise.reject(new TypeError("卡图预热需要有效的资源 URL。"));
  }
  if (signal?.aborted) return Promise.reject(abortError());

  const current = previewCache.get(url);
  if (current?.status === "ready") {
    touch(url, current);
    return Promise.resolve(current.image);
  }
  if (current?.status === "pending") return current.promise;

  const fetchPriority = normalizePriority(priority);
  const entry = { status: "pending", promise: null };
  const promise = decodeOpeningImage(url, { priority: fetchPriority, signal }).then(
    (image) => {
      if (previewCache.get(url) === entry) {
        touch(url, { status: "ready", image });
        trimCache();
      }
      return image;
    },
    (error) => {
      // A transient network/decode failure must not poison future intent
      // warms; the next call starts a fresh Image request.
      if (previewCache.get(url) === entry) previewCache.delete(url);
      throw error;
    },
  );
  entry.promise = promise;
  previewCache.set(url, entry);
  trimCache();
  return promise;
}

/**
 * Warm a bounded batch of card previews in the background.
 *
 * The URL-level cache still shares this work with visible CardImage requests,
 * while the batch keeps low-priority decode/network work from flooding a
 * mobile page turn. Failed URLs are represented by null and can be retried by
 * a later call; cancellation rejects the batch but never poisons the cache.
 */
export function warmCardPreviews(urls, {
  priority = "low",
  limit = CARD_PREVIEW_BATCH_LIMIT,
  concurrency = CARD_PREVIEW_BATCH_CONCURRENCY,
  retainLimit = null,
  signal,
} = {}) {
  const maxItems = Math.max(0, Number.isFinite(Number(limit)) ? Number(limit) : CARD_PREVIEW_BATCH_LIMIT);
  const maxConcurrent = Math.max(
    1,
    Number.isFinite(Number(concurrency)) ? Math.floor(Number(concurrency)) : CARD_PREVIEW_BATCH_CONCURRENCY,
  );
  const maxRetained = retainLimit == null
    ? null
    : Math.max(0, Number.isFinite(Number(retainLimit)) ? Number(retainLimit) : CARD_PREVIEW_CACHE_LIMIT);
  const unique = [...new Set(Array.isArray(urls) ? urls.filter(validURL) : [])].slice(0, maxItems);
  if (!unique.length) return Promise.resolve([]);
  if (signal?.aborted) return Promise.reject(abortError());

  return new Promise((resolve, reject) => {
    const results = Array(unique.length);
    let cursor = 0;
    let active = 0;
    let settled = false;

    const cleanup = () => signal?.removeEventListener?.("abort", onAbort);
    const finish = (callback, value) => {
      if (settled) return;
      settled = true;
      cleanup();
      callback(value);
    };
    const onAbort = () => finish(reject, abortError());
    const pump = () => {
      if (settled) return;
      if (signal?.aborted) {
        onAbort();
        return;
      }
      while (!settled && active < maxConcurrent && cursor < unique.length) {
        const index = cursor;
        const url = unique[cursor++];
        active += 1;
        // Once issued, let the shared request finish. A visible high-priority
        // CardImage may have joined this promise; aborting it on a page turn
        // would cancel the visible request as well. The signal only prevents
        // queued work from being issued after navigation.
        warmCardPreview(url, priority).then(
          (image) => { results[index] = image; },
          () => { results[index] = null; },
        ).finally(() => {
          active -= 1;
          if (maxRetained != null) trimCache(maxRetained);
          if (cursor >= unique.length && active === 0) finish(resolve, results);
          else pump();
        });
      }
    };

    signal?.addEventListener?.("abort", onAbort, { once: true });
    pump();
  });
}

/** Test/navigation escape hatch; does not affect browser HTTP cache. */
export function clearCardPreviewCache() {
  previewCache.clear();
}

export function getCardPreviewCacheSize() {
  return previewCache.size;
}
