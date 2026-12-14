import { assetUrl } from "../../shared/pwa/assets.js";

// Pick a single tier for the page. A rotation between a receipt and its
// reveal must not start a second set of downloads or invalidate warm refs.
export function preferCompactPlanes(view, connection) {
  return Boolean(view?.matchMedia?.("(max-width: 760px)")?.matches ||
    connection?.saveData || /(^|-)2g$/.test(connection?.effectiveType || ""));
}

const compactPage = preferCompactPlanes(globalThis.window, globalThis.navigator?.connection);

export function stereoImageUrls(asset, compact = compactPage) {
  // Support embedded review artwork as well as the site's hashed URLs.
  const url = (plane) => {
    const src = asset.layers[plane];
    return assetUrl(compact && src.startsWith("/")
      ? `/art/parallax/compact/${asset.cardId}-${plane}.webp` : src);
  };
  return { far: url("far"), mid: url("mid"), near: url("near") };
}
