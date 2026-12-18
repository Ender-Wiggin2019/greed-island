/* Runtime asset URLs (both editions).
 *
 * Literal paths in the source ("/art/x.webp") are rewritten at build time.
 * Paths assembled at runtime ("/art/island-display/" + id + ".webp") go
 * through assetUrl(), which maps them to the same content-addressed URL.
 * In dev and in tests the table is absent and paths stay as they are.
 */
/* global __GI_ASSET_HASHES__ */

const TABLE = typeof __GI_ASSET_HASHES__ === "object" && __GI_ASSET_HASHES__ ? __GI_ASSET_HASHES__ : null;
let customResolver = null;

export function setAssetResolver(fn) {
  customResolver = typeof fn === "function" ? fn : null;
}

export function assetUrl(path) {
  if (customResolver && typeof path === "string") {
    return customResolver(path);
  }
  if (!TABLE || typeof path !== "string" || !path.startsWith("/")) return path;
  let rel = path.slice(1);
  let hash = TABLE[rel];
  if (!hash && rel.includes("%")) {
    try {
      rel = decodeURIComponent(rel);
      hash = TABLE[rel];
    } catch {
      /* malformed escape: keep the plain path */
    }
  }
  if (!hash) return path;
  return `/h/${hash}/${encodeURIComponent(rel.slice(rel.lastIndexOf("/") + 1))}`;
}

export function hasAssetTable() {
  return Boolean(TABLE || customResolver);
}
