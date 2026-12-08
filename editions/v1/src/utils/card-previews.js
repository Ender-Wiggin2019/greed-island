import { decodeOpeningImage } from "./opening-assets.js";

// Book navigation can touch a few pages quickly, but warming the whole
// catalogue would retain decoded bitmaps for no useful reason. Keep the
// recent display/thumb requests bounded and let failed requests retry.
export const CARD_PREVIEW_CACHE_LIMIT = 32;
const previewCache = new Map();

function validURL(url) {
  return typeof url === "string" && url.length > 0;
}

function normalizePriority(priority) {
  return priority === "high" || priority === "low" ? priority : "auto";
}

function touch(url, entry) {
  previewCache.delete(url);
  previewCache.set(url, entry);
}

function trimCache() {
  // Prefer evicting decoded bitmaps, but keep the map itself hard-bounded
  // even when a burst of requests is still pending. An evicted pending
  // request may finish for its original caller; a later warm simply retries.
  while (previewCache.size > CARD_PREVIEW_CACHE_LIMIT) {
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
export function warmCardPreview(url, priority = "low") {
  if (!validURL(url)) {
    return Promise.reject(new TypeError("卡图预热需要有效的资源 URL。"));
  }

  const current = previewCache.get(url);
  if (current?.status === "ready") {
    touch(url, current);
    return Promise.resolve(current.image);
  }
  if (current?.status === "pending") return current.promise;

  const fetchPriority = normalizePriority(priority);
  const entry = { status: "pending", promise: null };
  const promise = decodeOpeningImage(url, { priority: fetchPriority }).then(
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

/** Test/navigation escape hatch; does not affect browser HTTP cache. */
export function clearCardPreviewCache() {
  previewCache.clear();
}

export function getCardPreviewCacheSize() {
  return previewCache.size;
}
