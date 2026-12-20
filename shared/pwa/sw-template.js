/* Greed Island service worker (one template, built once per edition).
 *
 * The build prepends `const GI = {...}` with:
 *   edition   "v1" | "v2"          cache namespace
 *   base      "/" | "/v2/"         this edition's scope
 *   buildId                        changes with every deploy
 *   shell     [urls]               index.html + this edition's JS/CSS chunks + manifest
 *   art       { "art/x.webp": "/h/<hash>/x.webp" }   this edition's content-addressed assets
 *
 * A release root worker can additionally provide:
 *   unified       true              allow both edition asset prefixes
 *   assetPrefixes ["/assets/", "/v2/assets/"]
 *   pages         { "/": "/index.html", "/v2/": "/v2/index.html" }
 *   artUrls       both editions’ hashed art URLs
 *
 * Strategy
 *   navigations           network first (fresh deploys show up on the next load),
 *                         cached shell when offline or the network stalls
 *   /h/*, <base>assets/*   content-addressed: cache first, kept indefinitely
 *   /art/* (plain)        served from this edition's hashed copy
 *   /api/*                never touched
 * The unified worker also serves the old preview bookmark bridge.
 *
 * Saves are NOT stored here; they live in IndexedDB / localStorage.
 */
/* global GI */

const PREFIX = `gi-${GI.edition}-`;
const SHELL_CACHE = `${PREFIX}shell-${GI.buildId}`;
const ASSET_CACHE = `${PREFIX}assets`;
const ART_CACHE = GI.unified ? "gi-v1-art" : `${PREFIX}art`;
const META_CACHE = `${PREFIX}meta`;
const META_KEY = `${GI.base}__gi-sw-meta.json`;
const NAV_TIMEOUT_MS = 4500;
const INDEX_URL = `${GI.base}index.html`;
const OTHER_EDITION_PREFIX = GI.unified ? null : GI.edition === "v1" ? "/v2/" : null;
const ASSET_PREFIXES = Array.isArray(GI.assetPrefixes) && GI.assetPrefixes.length
  ? GI.assetPrefixes
  : [`${GI.base}assets/`];
const SHELL_PAGES = new Map(Object.entries(GI.pages ?? {}));
const SHELL_PATHS = new Set([GI.base, INDEX_URL, ...SHELL_PAGES.keys()]);

const artUrls = new Set([
  ...Object.values(GI.art),
  ...(Array.isArray(GI.artUrls) ? GI.artUrls : []),
]);
const shellUrls = new Set(GI.shell);

/* Browsers refuse a redirected response for a navigation, and the host
 * redirects /index.html to / — store a clean, non-redirected copy. */
async function unredirected(response) {
  if (!response.redirected) return response;
  return new Response(await response.blob(), { status: response.status, statusText: response.statusText, headers: response.headers });
}

self.addEventListener("install", (event) => {
  event.waitUntil(
    (async () => {
      const cache = await caches.open(SHELL_CACHE);
      // The page itself must be cached for offline starts; chunks best effort.
      const page = await fetch(new Request(GI.base, { cache: "reload" }));
      if (!page.ok || !String(page.headers.get("Content-Type") || "").includes("text/html")) throw new Error("shell page unavailable");
      await cache.put(INDEX_URL, await unredirected(page));
      // Unified releases also cache the redirect document kept at the old
      // preview path. It is deliberately a separate shell entry so an
      // offline bookmark can still leave /v2/ for the root entry point.
      await Promise.allSettled(
        [...SHELL_PAGES.entries()]
          .filter(([pathname, source]) => pathname !== GI.base && source !== INDEX_URL)
          .map(async ([pathname, source]) => {
            const response = await fetch(new Request(pathname, { cache: "reload" }));
            if (response.ok && String(response.headers.get("Content-Type") || "").includes("text/html")) {
              await cache.put(source, await unredirected(response));
            }
          }),
      );
      await Promise.allSettled(
        GI.shell.filter((u) => u !== INDEX_URL).map((u) => cache.add(new Request(u, { cache: "reload" }))),
      );
      await self.skipWaiting();
    })(),
  );
});

async function readMeta() {
  try {
    const res = await (await caches.open(META_CACHE)).match(META_KEY);
    return res ? await res.json() : null;
  } catch {
    return null;
  }
}

async function pruneCache(name, keep) {
  const cache = await caches.open(name);
  for (const request of await cache.keys()) {
    if (!keep.has(new URL(request.url).pathname)) await cache.delete(request);
  }
}

self.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      for (const name of await caches.keys()) {
        if (name.startsWith(`${PREFIX}shell-`) && name !== SHELL_CACHE) await caches.delete(name);
      }
      // Keep this deploy's files and the previous deploy's (a tab still running
      // the previous version may need them); drop anything older, e.g. art
      // that was replaced two deploys ago.
      const previous = await readMeta();
      const keepAssets = new Set([...GI.shell, ...(previous?.shell ?? [])]);
      const keepArt = new Set([
        ...artUrls,
        ...(previous?.art ?? []),
      ]);
      await pruneCache(ASSET_CACHE, keepAssets);
      await pruneCache(ART_CACHE, keepArt);
      const meta = new Response(JSON.stringify({
        buildId: GI.buildId,
        shell: GI.shell,
        art: [...artUrls],
      }), {
        headers: { "Content-Type": "application/json" },
      });
      await (await caches.open(META_CACHE)).put(META_KEY, meta);
      await self.clients.claim();
    })(),
  );
});

function cacheable(response) {
  if (!response || !response.ok || response.type !== "basic") return false;
  // The host answers unknown paths with the app page (SPA fallback); never
  // store that page under an image or script URL.
  return !String(response.headers.get("Content-Type") || "").includes("text/html");
}

async function cacheFirst(cacheName, request) {
  const cache = await caches.open(cacheName);
  const hit = await cache.match(request, { ignoreSearch: true });
  if (hit) return hit;
  const response = await fetch(request);
  if (cacheable(response)) {
    try {
      await cache.put(request, response.clone());
    } catch {
      /* quota: serve without caching */
    }
  }
  return response;
}

function normalizeShellPath(pathname) {
  if (SHELL_PAGES.has(pathname)) return pathname;
  if (!pathname.endsWith("/") && SHELL_PAGES.has(`${pathname}/`)) return `${pathname}/`;
  return pathname;
}

function shellKeyFor(pathname) {
  return SHELL_PAGES.get(normalizeShellPath(pathname)) ?? INDEX_URL;
}

async function navigate(request) {
  const shell = await caches.open(SHELL_CACHE);
  const pathname = normalizeShellPath(new URL(request.url).pathname);
  const shellKey = shellKeyFor(pathname);
  const network = fetch(request).then(async (response) => {
    // Only this edition's own page becomes the offline shell: never a
    // redirect, another path's HTML, or anything under the other edition.
    const fresh =
      response.ok &&
      response.type === "basic" &&
      !response.redirected &&
      SHELL_PATHS.has(pathname) &&
      String(response.headers.get("Content-Type") || "").includes("text/html");
    if (fresh) await shell.put(shellKey, response.clone()).catch(() => {});
    else if (response.redirected) return unredirected(response);
    return response;
  });
  const timeout = new Promise((resolve) => setTimeout(() => resolve(null), NAV_TIMEOUT_MS));
  try {
    const first = await Promise.race([network, timeout]);
    if (first) return first;
    return (await shell.match(shellKey)) || (await shell.match(INDEX_URL)) || (await network);
  } catch {
    const cached = (await shell.match(shellKey)) || (await shell.match(INDEX_URL));
    if (cached) return cached;
    throw new Error("offline and no cached page");
  }
}

function fromOtherEdition(request, url) {
  if (!OTHER_EDITION_PREFIX) return false;
  if (url.pathname.startsWith(OTHER_EDITION_PREFIX) || url.pathname === OTHER_EDITION_PREFIX.slice(0, -1)) return true;
  try {
    return Boolean(request.referrer) && new URL(request.referrer).pathname.startsWith(OTHER_EDITION_PREFIX);
  } catch {
    return false;
  }
}

self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.method !== "GET") return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  if (url.pathname.startsWith("/api/") || url.pathname === "/ops" || url.pathname.startsWith("/ops/")) return;
  // Never return the cached game launcher for a diagnostic navigation.
  if (url.pathname === "/debug" || url.pathname.startsWith("/debug/")) return;
  if (fromOtherEdition(request, url)) return;

  if (request.mode === "navigate") {
    if (url.pathname.startsWith(GI.base)) event.respondWith(navigate(request));
    return;
  }
  if (url.pathname.startsWith("/h/")) {
    event.respondWith(cacheFirst(ART_CACHE, request));
    return;
  }
  if (shellUrls.has(url.pathname) || ASSET_PREFIXES.some((prefix) => url.pathname.startsWith(prefix))) {
    event.respondWith(
      caches.match(url.pathname, { cacheName: SHELL_CACHE }).then((hit) => hit || cacheFirst(ASSET_CACHE, request)),
    );
    return;
  }
  const hashed = GI.art[decodeURI(url.pathname.slice(1))];
  if (hashed) {
    event.respondWith(cacheFirst(ART_CACHE, new Request(hashed)));
  }
});

self.addEventListener("message", (event) => {
  if (event.data?.type === "GI_SW_VERSION") {
    event.source?.postMessage?.({ type: "GI_SW_VERSION", edition: GI.edition, buildId: GI.buildId });
  }
});
