#!/usr/bin/env node
/* Production release build (static, browser saves):
 *
 *   dist/client/            first edition (editions/v1), the public game at "/"
 *   dist/client/art/...     the first edition's frozen art at its plain paths
 *   dist/client/h/<hash>/   content-addressed art of both editions (immutable)
 *   dist/client/v2/         Book! edition (src/), hidden entry, noindex
 *   dist/client/_headers    cache rules for Cloudflare static assets
 *
 * Then verifies the isolation the release depends on and fails loudly:
 *   - nothing in the first edition's output refers to the Book! edition's
 *     save scope, databases, storage keys or name
 *   - every /h/ URL any output refers to exists, with the bytes it names
 *   - the first edition ships exactly the locked (released) art bytes
 *   - runtime-built /art paths are only the known ones (wrapped in assetUrl)
 *
 *   npm run build:release
 */

import { execFileSync } from "node:child_process";
import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import path from "node:path";
import { HASHED_PREFIX, sha256Hex } from "../shared/pwa/assets-node.mjs";
import { ROOT, v1Assets, v2Assets } from "./edition-assets.mjs";

const OUT = path.join(ROOT, "dist", "client");
const V2_OUT = path.join(OUT, "v2");
const VITE = path.join(ROOT, "node_modules", "vite", "bin", "vite.js");

const HEADERS = `/h/*
  Cache-Control: public, max-age=31536000, immutable
/assets/*
  Cache-Control: public, max-age=31536000, immutable
/v2/assets/*
  Cache-Control: public, max-age=31536000, immutable
/sw.js
  Cache-Control: no-cache
/v2/sw.js
  Cache-Control: no-cache
/gi-prefetch.json
  Cache-Control: no-cache
/v2/gi-prefetch.json
  Cache-Control: no-cache
/manifest.webmanifest
  Cache-Control: no-cache
/v2/manifest.webmanifest
  Cache-Control: no-cache
/v2/*
  X-Robots-Tag: noindex, nofollow
`;

/* Strings that would reveal or touch the Book! edition from the first one. */
const V1_FORBIDDEN = [
  "local:v2",
  "greed-island-memory-card-v2",
  "greed-island:v2",
  "gi:v2:",
  "Book!",
  "第二版",
  "第一版",
  "加入补给",
  "/v2/assets",
];

/* Runtime-built art paths: each is wrapped in assetUrl() in the source. */
const DYNAMIC_ART_PREFIXES = [
  "/art/island/",
  "/art/island-display/",
  "/art/island-thumbs/",
  "/art/icons/",
  "/art/shop-v3/${",
  "/art/opening/rarity-burst-${",
];

function run(args, env) {
  execFileSync(process.execPath, [VITE, ...args], {
    cwd: ROOT,
    stdio: "inherit",
    env: { ...process.env, VITE_GAME_MODE: "local", ...env },
  });
}

function walk(dir, out = []) {
  for (const name of readdirSync(dir)) {
    const abs = path.join(dir, name);
    if (statSync(abs).isDirectory()) walk(abs, out);
    else out.push(abs);
  }
  return out;
}

function textOutputs(dir, { exclude = [] } = {}) {
  return walk(dir)
    .filter((f) => /\.(js|css|html|json|webmanifest)$/.test(f))
    .filter((f) => !exclude.some((ex) => f.startsWith(ex + path.sep)));
}

const fail = [];
const rel = (abs) => path.relative(ROOT, abs);

// 0. The first edition's released bytes must all resolve before building.
const v1 = v1Assets({ strict: true });
const v2 = v2Assets();

// 1. First edition at "/".
rmSync(OUT, { recursive: true, force: true });
run(["build", "--config", "editions/v1/vite.config.js"]);

// 2. Its art at the plain paths too (old links, cached pages, runtime paths
//    the first time before the service worker runs) — frozen bytes only.
for (const [file, asset] of v1) {
  const target = path.join(OUT, file);
  mkdirSync(path.dirname(target), { recursive: true });
  copyFileSync(asset.abs, target);
}

// 3. Book! edition at /v2/, sharing /h/.
run(["build", "--base=/v2/", "--outDir", V2_OUT, "--emptyOutDir"], {
  GI_RELEASE: "1",
  GI_HASHED_OUT_DIR: OUT,
});

writeFileSync(path.join(OUT, "_headers"), HEADERS);

// ---------------------------------------------------------------- verify
const hashedDir = path.join(OUT, HASHED_PREFIX);
const v1Files = textOutputs(OUT, { exclude: [V2_OUT, hashedDir, path.join(OUT, "art")] });
const v2Files = textOutputs(V2_OUT);

let hasControlledInvite = false;
for (const file of v1Files) {
  const text = readFileSync(file, "utf8");
  for (const needle of V1_FORBIDDEN) {
    if (text.includes(needle)) fail.push(`${rel(file)} mentions "${needle}" (first edition must not know the Book! edition)`);
  }
  if (text.includes('"/v2/"')) hasControlledInvite = true;
}
if (!hasControlledInvite) fail.push("first edition is missing the controlled /v2/ preview invitation link in settings");

// Every /h/ reference resolves to a file whose bytes carry that hash.
const hashedRef = /\/h\/([0-9a-f]{10})\/([A-Za-z0-9_.%-]+)/g;
let hashedRefs = 0;
const checked = new Set();
for (const file of [...v1Files, ...v2Files]) {
  const text = readFileSync(file, "utf8");
  for (const m of text.matchAll(hashedRef)) {
    hashedRefs += 1;
    const key = `${m[1]}/${decodeURIComponent(m[2])}`;
    if (checked.has(key)) continue;
    checked.add(key);
    const abs = path.join(hashedDir, m[1], decodeURIComponent(m[2]));
    if (!existsSync(abs)) {
      fail.push(`${rel(file)} refers to missing /h/${key}`);
      continue;
    }
    if (!sha256Hex(readFileSync(abs)).startsWith(m[1])) fail.push(`/h/${key} bytes do not match its hash`);
  }
}

// The first edition's plain art is byte-identical to the lock.
for (const [file, asset] of v1) {
  const target = path.join(OUT, file);
  if (!existsSync(target) || sha256Hex(readFileSync(target)) !== asset.sha256) fail.push(`${file} differs from the released first-edition bytes`);
}

// Service workers are scoped to their own edition.
const sw1 = readFileSync(path.join(OUT, "sw.js"), "utf8");
const sw2 = readFileSync(path.join(V2_OUT, "sw.js"), "utf8");
if (!sw1.includes('"edition":"v1"') || !sw1.includes('"base":"/"')) fail.push("dist/client/sw.js is not the first edition's worker");
if (!sw2.includes('"edition":"v2"') || !sw2.includes('"base":"/v2/"')) fail.push("dist/client/v2/sw.js is not the Book! worker");
if (!readFileSync(path.join(V2_OUT, "index.html"), "utf8").includes('name="robots" content="noindex')) fail.push("v2/index.html is missing noindex");

// Runtime-built art paths (not rewritable at build time) must be known.
const dynamicArt = /["'`](\/(?:art|audio)\/[^"'`]*?)["'`]/g;
const dynamicReport = new Map();
for (const file of [...v1Files, ...v2Files]) {
  if (file.endsWith(".json") || file.endsWith(".webmanifest")) continue;
  const text = readFileSync(file, "utf8");
  for (const m of text.matchAll(dynamicArt)) {
    const frag = m[1];
    const known = DYNAMIC_ART_PREFIXES.some((p) => frag.startsWith(p));
    const key = `${known ? "ok " : "NEW"} ${frag}`;
    dynamicReport.set(key, (dynamicReport.get(key) ?? 0) + 1);
    if (!known) fail.push(`${rel(file)} builds "${frag}" at runtime; wrap it in assetUrl() and list it in tools/build-release.mjs`);
  }
}

// Unquoted CSS url(/art/...) left behind would load plain (first-edition) bytes.
for (const file of [...v1Files, ...v2Files]) {
  const m = readFileSync(file, "utf8").match(/url\(\s*\/(?:art|audio)\/[^)]*\)/);
  if (m) fail.push(`${rel(file)} still has ${m[0]} (not content-addressed)`);
}

const count = (dir) => walk(dir).length;
console.log("\nRelease build");
console.log(`  first edition   ${v1.size} locked assets, ${v1Files.length} text outputs`);
console.log(`  Book! (/v2/)    ${v2.size} assets, ${v2Files.length} text outputs`);
console.log(`  /h/             ${count(hashedDir)} files, ${hashedRefs} references checked`);
for (const [key, n] of dynamicReport) console.log(`  runtime path    ${key}  x${n}`);

if (fail.length) {
  console.error(`\nRelease verification FAILED (${fail.length}):`);
  for (const f of fail.slice(0, 40)) console.error(`  - ${f}`);
  process.exit(1);
}
console.log("\nRelease verification passed.");
