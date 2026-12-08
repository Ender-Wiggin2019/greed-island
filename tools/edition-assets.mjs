/* Which public bytes each edition ships.
 *
 *   v2 (Book!, /v2/)  the repository's public/ as it is now.
 *   v1 (first, /)     frozen: editions/v1/asset-lock.json pins the sha256 of
 *                     every public file the first edition was released with.
 *                     A file is taken from public/ only while its bytes still
 *                     match the lock, otherwise from editions/v1/asset-overrides/.
 *                     Anything missing fails the build: Book! art changes can
 *                     never leak into the first edition.
 *
 * Refresh the overrides after replacing art in public/:
 *   node tools/freeze-v1-assets.mjs
 */

import { existsSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { hashedUrl, scanPublicDir, sha256Hex, shortHash } from "../shared/pwa/assets-node.mjs";

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
export const PUBLIC_DIR = path.join(ROOT, "public");
export const V1_DIR = path.join(ROOT, "editions", "v1");
export const V1_LOCK = path.join(V1_DIR, "asset-lock.json");
export const V1_OVERRIDES = path.join(V1_DIR, "asset-overrides");

export function readV1Lock() {
  if (!existsSync(V1_LOCK)) throw new Error(`Missing ${path.relative(ROOT, V1_LOCK)}; run node tools/freeze-v1-assets.mjs --init`);
  return JSON.parse(readFileSync(V1_LOCK, "utf8"));
}

/** Resolve the first edition's frozen asset set. Throws when a locked file has no matching bytes. */
export function v1Assets({ strict = true } = {}) {
  const lock = readV1Lock();
  const current = scanPublicDir(PUBLIC_DIR);
  const assets = new Map();
  const missing = [];
  for (const [rel, sha256] of Object.entries(lock.files)) {
    const fromPublic = current.get(rel);
    let abs = null;
    if (fromPublic && fromPublic.sha256 === sha256) {
      abs = fromPublic.abs;
    } else {
      const candidate = path.join(V1_OVERRIDES, rel);
      if (existsSync(candidate) && sha256Hex(readFileSync(candidate)) === sha256) abs = candidate;
    }
    if (!abs) {
      missing.push(rel);
      continue;
    }
    const hash = shortHash(sha256);
    assets.set(rel, { abs, sha256, hash, bytes: statSync(abs).size, url: hashedUrl(rel, hash) });
  }
  if (missing.length && strict) {
    throw new Error(
      `First-edition assets changed or missing (${missing.length}): ${missing.slice(0, 8).join(", ")}${missing.length > 8 ? ", ..." : ""}\n` +
        "Run: node tools/freeze-v1-assets.mjs   (restores the released bytes into editions/v1/asset-overrides/)",
    );
  }
  return assets;
}

export function v2Assets() {
  return scanPublicDir(PUBLIC_DIR);
}

export function editionAssets(edition) {
  return edition === "v1" ? v1Assets() : v2Assets();
}
