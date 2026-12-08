/* Build-time helpers for content-addressed static assets (Node only).
 *
 * Every public asset (art, audio, icons) is published twice:
 *   /art/x.webp                 plain path, the first edition's bytes (old tabs,
 *                               links, anything not rewritten)
 *   /h/<hash>/x.webp            content-addressed copy, cached forever
 * Pages reference the /h/ form. A replaced image gets a new hash and therefore
 * a new URL, so it shows up on the next load; an unchanged image keeps its URL
 * and stays cached. Identical files in both editions share one /h/ URL.
 */

import { createHash } from "node:crypto";
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";

export const HASH_LENGTH = 10;
export const HASHED_PREFIX = "h";
export const HASHABLE_EXT = /\.(webp|png|jpe?g|gif|svg|mp3|ogg|wav|m4a)$/i;

export function sha256Hex(buffer) {
  return createHash("sha256").update(buffer).digest("hex");
}

export function shortHash(fullHex) {
  return String(fullHex).slice(0, HASH_LENGTH);
}

/** "art/shop/a.webp" + hash -> "/h/<hash>/a.webp" */
export function hashedUrl(rel, hash) {
  return `/${HASHED_PREFIX}/${hash}/${rel.slice(rel.lastIndexOf("/") + 1)}`;
}

/** Every hashable file below `dir`, keyed by its public path ("art/x.webp"). */
export function listPublicFiles(dir) {
  const out = [];
  const walk = (abs, rel) => {
    for (const entry of readdirSync(abs, { withFileTypes: true })) {
      if (entry.name.startsWith(".")) continue;
      const childAbs = path.join(abs, entry.name);
      const childRel = rel ? `${rel}/${entry.name}` : entry.name;
      if (entry.isDirectory()) walk(childAbs, childRel);
      else if (HASHABLE_EXT.test(entry.name)) out.push({ rel: childRel, abs: childAbs });
    }
  };
  if (existsSync(dir)) walk(dir, "");
  return out.sort((a, b) => a.rel.localeCompare(b.rel));
}

/** Map rel -> { abs, sha256, hash, bytes, url } for the files of a public dir. */
export function scanPublicDir(dir) {
  const assets = new Map();
  for (const { rel, abs } of listPublicFiles(dir)) {
    const buffer = readFileSync(abs);
    const sha256 = sha256Hex(buffer);
    const hash = shortHash(sha256);
    assets.set(rel, { abs, sha256, hash, bytes: statSync(abs).size, url: hashedUrl(rel, hash) });
  }
  return assets;
}

/**
 * Rewrite every literal public asset path ("/art/x.webp", "/audio/y.mp3",
 * "/compass.svg") found in built JS / CSS / HTML to its hashed URL.
 * Returns { code, hits } where hits are the rel paths that were rewritten.
 */
export function rewriteAssetLiterals(code, assets) {
  const hits = new Set();
  const out = String(code).replace(
    /(?<![\w./-])\/((?:art|audio)\/[A-Za-z0-9_\-./%]+?\.(?:webp|png|jpe?g|gif|svg|mp3|ogg|wav|m4a)|compass\.svg)(?![\w.-])/g,
    (match, rel) => {
      let key = rel;
      try { key = decodeURI(rel); } catch { /* keep raw */ }
      const asset = assets.get(key);
      if (!asset) return match;
      hits.add(key);
      return asset.url;
    },
  );
  return { code: out, hits };
}
