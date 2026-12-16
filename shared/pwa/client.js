/* Service worker registration, update notice and background prefetch
 * (shared by both editions; framework free).
 *
 * Prefetch downloads into Cache Storage WITHOUT decoding images, so it costs
 * no image memory (iOS kills tabs that hold too many decoded images). It runs
 * at low priority, two at a time, only while the page is visible, and is
 * paused by the game during pack openings.
 */
/* global __GI_EDITION__ */

const EDITION = typeof __GI_EDITION__ === "string" ? __GI_EDITION__ : "dev";
// Reuse the original root art cache after the upgrade. Entries are keyed
// by the content hash, including artwork that differs across editions.
export const ART_CACHE = typeof window !== "undefined" && window.giEditions ? "gi-v1-art" : `gi-${EDITION}-art`;
const SESSION_BUDGET_BYTES = 40 * 1024 * 1024;

function swSupported() {
  return (
    typeof navigator !== "undefined" &&
    "serviceWorker" in navigator &&
    typeof window !== "undefined" &&
    (window.location.protocol === "https:" || window.location.hostname === "localhost" || window.location.hostname === "127.0.0.1")
  );
}

/* "A newer deploy is ready" flag, readable with useSyncExternalStore. */
let updateReady = false;
const updateListeners = new Set();

export function isUpdateReady() {
  return updateReady;
}

export function subscribeUpdateReady(fn) {
  updateListeners.add(fn);
  return () => updateListeners.delete(fn);
}

function flagUpdateReady() {
  if (updateReady) return;
  updateReady = true;
  for (const fn of updateListeners) fn();
}

/**
 * Register this edition's worker (`${base}sw.js`, scope `base`).
 * `onUpdateReady` fires when a newer deploy has taken over while this page
 * keeps running the previous code: a refresh shows the new version.
 */
export function registerServiceWorker({ base = "/", enabled = true, onUpdateReady = null } = {}) {
  if (!enabled || !swSupported()) return () => {};
  // The Book! bundle is still compiled with BASE_URL=/v2/ so its internal
  // asset URLs stay isolated. In the unified release it is loaded by the
  // root launcher (at /, /zh/, /ja/, /en/), however, and must join the root
  // worker rather than installing a second scoped worker under /v2/.
  const requestedBase = String(base || "/");
  const isUnifiedRootPage = Boolean(
    window.giEditions ||
    window.location.pathname === "/" ||
    /^\/(?:zh|ja|en)\/?$/i.test(window.location.pathname),
  );
  const serviceBase = requestedBase === "/v2/" && isUnifiedRootPage ? "/" : requestedBase;
  let disposed = false;
  let registration = null;
  const hadController = Boolean(navigator.serviceWorker.controller);
  let lastCheck = Date.now();

  const onControllerChange = () => {
    if (!hadController || disposed) return;
    flagUpdateReady();
    onUpdateReady?.();
  };
  navigator.serviceWorker.addEventListener("controllerchange", onControllerChange);

  const checkForUpdate = () => {
    if (document.visibilityState !== "visible" || !registration) return;
    if (Date.now() - lastCheck < 20 * 60 * 1000) return;
    lastCheck = Date.now();
    registration.update().catch(() => {});
  };
  document.addEventListener("visibilitychange", checkForUpdate);

  navigator.serviceWorker
    .register(`${serviceBase}sw.js`, { scope: serviceBase, updateViaCache: "none" })
    .then((reg) => {
      registration = reg;
    })
    .catch(() => {
      /* the game works without it */
    });

  return () => {
    disposed = true;
    navigator.serviceWorker.removeEventListener("controllerchange", onControllerChange);
    document.removeEventListener("visibilitychange", checkForUpdate);
  };
}

/** Ask the browser not to evict this site's storage (saves + cached art). */
export async function requestPersistentStorageOnce() {
  try {
    if (navigator.storage?.persisted && (await navigator.storage.persisted())) return true;
    return Boolean(await navigator.storage?.persist?.());
  } catch {
    return false;
  }
}

export function isStandaloneApp() {
  try {
    return Boolean(window.matchMedia?.("(display-mode: standalone)").matches || window.navigator.standalone);
  } catch {
    return false;
  }
}

/**
 * Background prefetcher. `enqueue(urls)` adds URLs (deduplicated, in order);
 * `pause()` / `resume()` around pack openings; `stop()` on unmount.
 */
export function createPrefetcher({ concurrency = 2, budgetBytes = SESSION_BUDGET_BYTES } = {}) {
  const queue = [];
  const seen = new Set();
  let active = 0;
  let paused = true;
  let stopped = false;
  let spent = 0;
  let cachePromise = null;
  const controllers = new Set();

  const saveData = (() => {
    try {
      return Boolean(navigator.connection?.saveData) || /(^|-)2g$/.test(navigator.connection?.effectiveType ?? "");
    } catch {
      return false;
    }
  })();

  function openCache() {
    if (typeof caches === "undefined") return Promise.resolve(null);
    cachePromise ??= caches.open(ART_CACHE).catch(() => null);
    return cachePromise;
  }

  async function roomLeft() {
    try {
      const est = await navigator.storage?.estimate?.();
      if (est?.quota && est.usage / est.quota > 0.8) return false;
    } catch {
      /* unknown: carry on */
    }
    return true;
  }

  async function fetchOne(url) {
    const cache = await openCache();
    if (cache && (await cache.match(url))) return;
    const controller = new AbortController();
    controllers.add(controller);
    try {
      const response = await fetch(url, { priority: "low", credentials: "same-origin", signal: controller.signal });
      const type = String(response.headers.get("Content-Type") || "");
      if (!response.ok || type.includes("text/html")) return;
      spent += Number(response.headers.get("Content-Length")) || 0;
      if (cache) await cache.put(url, response);
      else await response.arrayBuffer(); // warms the HTTP cache (immutable)
    } catch {
      // Paused mid-download (pack opening): fetch it again on resume.
      // Offline or failed: try again another session.
      if (controller.signal.aborted && !stopped) queue.unshift(url);
    } finally {
      controllers.delete(controller);
    }
  }

  async function pump() {
    while (!paused && !stopped && active < concurrency && queue.length > 0) {
      if (document.visibilityState !== "visible") return;
      if (spent >= budgetBytes) {
        queue.length = 0;
        return;
      }
      const url = queue.shift();
      active += 1;
      fetchOne(url).finally(() => {
        active -= 1;
        setTimeout(pump, 60);
      });
    }
  }

  const onVisibility = () => {
    if (document.visibilityState === "visible") pump();
  };
  if (typeof document !== "undefined") document.addEventListener("visibilitychange", onVisibility);

  return {
    async enqueue(urls) {
      if (stopped || saveData) return;
      if (!(await roomLeft())) return;
      for (const url of urls) {
        if (!url || seen.has(url)) continue;
        seen.add(url);
        queue.push(url);
      }
      pump();
    },
    pause() {
      paused = true;
      for (const c of controllers) c.abort();
    },
    resume() {
      paused = false;
      pump();
    },
    stop() {
      stopped = true;
      queue.length = 0;
      for (const c of controllers) c.abort();
      document.removeEventListener("visibilitychange", onVisibility);
    },
  };
}

/* Android/desktop Chrome offer an install prompt; iOS never does (Share ->
 * Add to Home Screen). Captured early so the help page can offer a button. */
let deferredInstallPrompt = null;
const installListeners = new Set();
if (typeof window !== "undefined") {
  window.addEventListener("beforeinstallprompt", (event) => {
    event.preventDefault();
    deferredInstallPrompt = event;
    for (const fn of installListeners) fn(true);
  });
  window.addEventListener("appinstalled", () => {
    deferredInstallPrompt = null;
    for (const fn of installListeners) fn(false);
  });
}

export function canPromptInstall() {
  return Boolean(deferredInstallPrompt);
}

export function subscribeInstallPrompt(fn) {
  installListeners.add(fn);
  return () => installListeners.delete(fn);
}

export async function promptInstall() {
  const prompt = deferredInstallPrompt;
  if (!prompt) return false;
  deferredInstallPrompt = null;
  for (const fn of installListeners) fn(false);
  try {
    await prompt.prompt();
    const choice = await prompt.userChoice;
    return choice?.outcome === "accepted";
  } catch {
    return false;
  }
}

/** The build's list of literally referenced assets (shop, packs, frames...). */
export async function loadPrefetchList(base = "/") {
  try {
    const response = await fetch(`${base}gi-prefetch.json`, { cache: "no-cache" });
    if (!response.ok) return [];
    const data = await response.json();
    return Array.isArray(data.assets) ? data.assets.map(([url]) => url) : [];
  } catch {
    return [];
  }
}
