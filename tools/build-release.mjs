#!/usr/bin/env node
/* Production release build (static, browser saves):
 *
 *   dist/client/            unified launcher shell at "/" plus first-edition assets
 *   dist/client/art/...     the first edition's frozen art at its plain paths
 *   dist/client/h/<hash>/   content-addressed art of both editions (immutable)
 *   dist/client/assets/...  first-edition chunks and the hashed launcher
 *   dist/client/v2/         Book! chunks plus the legacy bookmark bridge
 *   dist/client/_headers    cache rules for Cloudflare static assets
 *
 * Then verifies the isolation the release depends on and fails loudly:
 *   - nothing in the first edition's output refers to the Book! edition's
 *     save scope, databases, storage keys or name
 *   - every /h/ URL any output refers to exists, with the bytes it names
 *   - Vite's Book! images are referenced and emitted only once
 *   - the first edition ships exactly the locked (released) art bytes
 *   - runtime-built /art paths are only the known ones (wrapped in assetUrl)
 *
 *   npm run build:release
 */

import { execFileSync } from "node:child_process";
import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import path from "node:path";
import { build } from "esbuild";
import { HASHED_PREFIX, shortHash, sha256Hex } from "../shared/pwa/assets-node.mjs";
import { ROOT, v1Assets, v2Assets } from "./edition-assets.mjs";
import { applyLocaleMetaToHtml } from "./og-meta.mjs";
import { buildTelemetryWorker } from "./build-telemetry-worker.mjs";

const OUT = path.join(ROOT, "dist", "client");
const V2_OUT = path.join(OUT, "v2");
const DEBUG_OUT = path.join(OUT, "debug");
const OPS_OUT = path.join(OUT, "ops");
const VITE = path.join(ROOT, "node_modules", "vite", "bin", "vite.js");
const BOOT = path.join(ROOT, "shared", "edition", "boot.js");
const SW_TEMPLATE = path.join(ROOT, "shared", "pwa", "sw-template.js");

const HEADERS = `/h/*
  Cache-Control: public, max-age=31536000, immutable
/og/*
  Cache-Control: public, max-age=86400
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
/debug
  X-Robots-Tag: noindex, nofollow
  Cache-Control: no-store
/debug/*
  X-Robots-Tag: noindex, nofollow
  Cache-Control: no-store
/ops/*
  X-Robots-Tag: noindex, nofollow
  Cache-Control: no-store
/ops/assets/*
  X-Robots-Tag: noindex, nofollow
  Cache-Control: public, max-age=31536000, immutable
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
  "/art/parallax/${",
  "/art/parallax/previews/${",
  "/art/parallax/compact/${",
  "/art/icons/",
  "/art/trade/",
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

function relPath(abs, root = OUT) {
  return path.relative(root, abs).split(path.sep).join("/");
}

function publicUrl(file, base = "/") {
  const prefix = base.endsWith("/") ? base : `${base}/`;
  return `${prefix}${file.replace(/^\/+/, "")}`;
}

function htmlAttribute(tag, name) {
  const match = tag.match(new RegExp(`${name}\\s*=\\s*["']([^"']+)["']`, "i"));
  return match?.[1] ?? null;
}

function editionDescriptor(indexFile, base) {
  const html = readFileSync(indexFile, "utf8");
  const tags = [...html.matchAll(/<[^>]+>/g)].map(([tag]) => tag);
  const hrefs = (rel) => tags
    .filter((tag) => new RegExp(`\\brel\\s*=\\s*["'][^"']*\\b${rel}\\b`, "i").test(tag))
    .map((tag) => htmlAttribute(tag, "href"))
    .filter((href) => href && href.startsWith(base));
  const entry = tags
    .filter((tag) => /<script\b/i.test(tag) && /\btype\s*=\s*["']module["']/i.test(tag))
    .map((tag) => htmlAttribute(tag, "src"))
    .find((src) => src && src.startsWith(`${base}assets/`));
  if (!entry) throw new Error(`Unable to find the ${base} edition entry script in ${path.relative(ROOT, indexFile)}`);
  return {
    entry,
    styles: [...new Set(hrefs("stylesheet"))],
    preloads: [...new Set(hrefs("modulepreload"))],
  };
}

function assetUrls(dir, base) {
  if (!existsSync(dir)) return [];
  return walk(dir)
    .filter((file) => /\.(js|css)$/.test(file))
    .map((file) => publicUrl(relPath(file, dir), base));
}

function cardProjectionPlugin() {
  const cardsFile = path.resolve(ROOT, "data", "cards.json");
  return {
    name: "gi-boot-card-projection",
    setup(build) {
      build.onLoad({ filter: /data[\\/]cards\.json$/ }, (args) => {
        if (path.resolve(args.path) !== cardsFile) return;
        const cards = JSON.parse(readFileSync(cardsFile, "utf8"));
        const projected = Array.isArray(cards)
          ? cards.map((card) => ({
              id: card?.id,
              type: card?.type,
              gameRank: card?.gameRank,
              rank: card?.rank,
            }))
          : cards;
        return { contents: JSON.stringify(projected), loader: "json" };
      });
    },
  };
}

async function buildLauncher(entries) {
  if (!existsSync(BOOT)) throw new Error(`Missing ${path.relative(ROOT, BOOT)}; the unified launcher must export start(entries)`);
  const source = `import { start } from ${JSON.stringify("./shared/edition/boot.js")};\n` +
    `const entries = ${JSON.stringify(entries)};\n` +
    `start(entries).catch((error) => console.error("Greed Island launcher failed", error));\n`;
  const result = await build({
    stdin: {
      contents: source,
      loader: "js",
      resolveDir: ROOT,
      sourcefile: "<gi-release-launcher>.js",
    },
    bundle: true,
    format: "esm",
    platform: "browser",
    target: "es2022",
    minify: true,
    legalComments: "none",
    write: false,
    plugins: [cardProjectionPlugin()],
  });
  const bytes = result.outputFiles[0].contents;
  const name = `gi-boot-${shortHash(sha256Hex(bytes))}.js`;
  const target = path.join(OUT, "assets", name);
  mkdirSync(path.dirname(target), { recursive: true });
  writeFileSync(target, bytes);
  return { name, url: publicUrl(`assets/${name}`), bytes };
}

function rootShellFrom(indexFile, launcherUrl) {
  let html = readFileSync(indexFile, "utf8");
  // Vite's edition entry and preloads are loaded by shared/edition/boot.js,
  // after save selection. Keeping either tag here would execute or style an
  // edition before the launcher has inspected local storage.
  html = html
    .replace(/\s*<link\b[^>]*\brel=["']modulepreload["'][^>]*>\s*/gi, "\n")
    .replace(/\s*<link\b[^>]*\brel=["']stylesheet["'][^>]*>\s*/gi, "\n")
    .replace(/\s*<script\b[^>]*\btype=["']module["'][^>]*>\s*<\/script>\s*/gi, "\n")
    .replace(/\s*<script\b(?![^>]*\bsrc\s*=)[^>]*>[\s\S]*?<\/script>\s*/gi, "\n");
  html = html.replace(/<div id=["']root["']><\/div>/i, '<div id="root" data-gi-launcher></div>');
  const launcherStyle = `<style data-gi-launcher-style>\n` +
    `body:has(> #root[data-gi-launcher]) { min-height: 100dvh; margin: 0; display: grid; place-items: center; background: #0d0928; color: #f7edda; text-align: center; }\n` +
    `#root[data-gi-launcher]:empty::before { content: "正在读取记忆卡…"; font: 500 16px/1.6 system-ui, sans-serif; }\n` +
    `</style>`;
  html = html.replace(/<\/head>/i, `${launcherStyle}\n  </head>`);
  const script = `    <script type="module" src="${launcherUrl}"></script>`;
  html = html.replace(/<\/body>/i, `${script}\n  </body>`);
  return html;
}

function legacyPreviewRedirect() {
  return `<!doctype html>\n<html lang="zh-CN">\n  <head>\n    <meta charset="utf-8" />\n    <meta name="robots" content="noindex, nofollow" />\n    <meta name="viewport" content="width=device-width, initial-scale=1" />\n    <title>贪婪之岛 · 统一入口</title>\n  </head>\n  <body>\n    <p>正在前往统一入口…</p>\n    <noscript><a href="/">进入统一入口</a></noscript>\n    <script>\n      try { sessionStorage.setItem("gi:from-preview", "1"); } catch {}\n      location.replace("/" + location.search + location.hash);\n    </script>\n  </body>\n</html>\n`;
}

function writeUnifiedWorker({ shell, art, artUrls }) {
  const configWithoutId = {
    edition: "unified",
    unified: true,
    base: "/",
    shell,
    art,
    artUrls,
    assetPrefixes: ["/assets/", "/v2/assets/"],
    pages: {
      "/": "/index.html",
      "/zh": "/zh/index.html",
      "/zh/": "/zh/index.html",
      "/ja": "/ja/index.html",
      "/ja/": "/ja/index.html",
      "/en": "/en/index.html",
      "/en/": "/en/index.html",
      "/v2/": "/v2/index.html",
    },
  };
  const buildId = shortHash(
    sha256Hex(JSON.stringify(configWithoutId) + readFileSync(SW_TEMPLATE)),
  );
  const config = { ...configWithoutId, buildId };
  writeFileSync(path.join(OUT, "sw.js"), `const GI = ${JSON.stringify(config)};\n${readFileSync(SW_TEMPLATE, "utf8")}`);
  return config;
}

const fail = [];
const rel = (abs) => path.relative(ROOT, abs);

// 0. The first edition's released bytes must all resolve before building.
const v1 = v1Assets({ strict: true });
const v2 = v2Assets();

// 1. First edition at "/".
rmSync(OUT, { recursive: true, force: true });
run(["build", "--config", "editions/v1/vite.config.js"]);

const v1Index = path.join(OUT, "index.html");
const v1Entry = editionDescriptor(v1Index, "/");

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

// 3b. Independent Ruler Ops admin console at /ops/ (noindex, excluded from SW).
run(["build", "--config", "ops/vite.config.js"]);

// Independent player diagnostics, excluded from both editions' install caches.
run(["build", "--config", "debug/vite.config.js"]);

// 3c. Production telemetry & ops Cloudflare Worker bundle.
await buildTelemetryWorker();

const v2Index = path.join(V2_OUT, "index.html");
const v2Entry = editionDescriptor(v2Index, "/v2/");
const entries = { v1: v1Entry, v2: v2Entry };
const launcher = await buildLauncher(entries);

// The public root is a save-selection shell. V1 and V2 HTML/CSS/JS remain
// under their own asset directories and are loaded only after boot.js picks a
// compatible save. The old /v2/ document is retained solely as a bookmark
// bridge; it never starts either edition itself.
const baseShellHtml = rootShellFrom(v1Index, launcher.url);
writeFileSync(v1Index, applyLocaleMetaToHtml(baseShellHtml, "zh", { isRoot: true }));
for (const localeKey of ["zh", "ja", "en"]) {
  const localeDir = path.join(OUT, localeKey);
  mkdirSync(localeDir, { recursive: true });
  writeFileSync(path.join(localeDir, "index.html"), applyLocaleMetaToHtml(baseShellHtml, localeKey, { isRoot: false }));
}
writeFileSync(v2Index, legacyPreviewRedirect());

// Copy static Open Graph social preview images to /og/ (stable URLs for social crawlers).
const ogSrcDir = path.join(ROOT, "public", "og");
if (existsSync(ogSrcDir)) {
  const ogOutDir = path.join(OUT, "og");
  mkdirSync(ogOutDir, { recursive: true });
  for (const file of readdirSync(ogSrcDir)) {
    if (/\.(jpg|jpeg|png|webp)$/i.test(file)) {
      copyFileSync(path.join(ogSrcDir, file), path.join(ogOutDir, file));
    }
  }
}

const rootShell = [
  "/index.html",
  "/manifest.webmanifest",
  "/gi-prefetch.json",
  "/v2/gi-prefetch.json",
  launcher.url,
  ...assetUrls(path.join(OUT, "assets"), "/assets/"),
  ...assetUrls(path.join(V2_OUT, "assets"), "/v2/assets/"),
].filter((url, index, all) => all.indexOf(url) === index);
if (!rootShell.some((url) => url.startsWith("/assets/"))) fail.push("root shell is missing first-edition /assets/ chunks");
if (!rootShell.some((url) => url.startsWith("/v2/assets/"))) fail.push("root shell is missing Book! /v2/assets/ chunks");
const rootArt = Object.fromEntries([...v1].map(([file, asset]) => [file, asset.url]));
const rootArtUrls = [...new Set([
  ...[...v2].map(([, asset]) => asset.url),
])];
writeUnifiedWorker({ shell: rootShell, art: rootArt, artUrls: rootArtUrls });

writeFileSync(path.join(OUT, "_headers"), HEADERS);

// ---------------------------------------------------------------- verify
const hashedDir = path.join(OUT, HASHED_PREFIX);
const v1Files = textOutputs(path.join(OUT, "assets")).filter((file) => path.basename(file) !== launcher.name);
const v2Files = textOutputs(path.join(V2_OUT, "assets"));
const debugFiles = textOutputs(path.join(DEBUG_OUT, "assets"));
const releaseFiles = [
  ...textOutputs(OUT, { exclude: [V2_OUT, OPS_OUT, hashedDir, path.join(OUT, "art")] }),
  ...textOutputs(V2_OUT),
];

for (const file of v1Files) {
  const text = readFileSync(file, "utf8");
  for (const needle of V1_FORBIDDEN) {
    if (text.includes(needle)) fail.push(`${rel(file)} mentions "${needle}" (first edition must not know the Book! edition)`);
  }
}

const rootHtml = readFileSync(v1Index, "utf8");
if (!rootHtml.includes(launcher.url)) fail.push("root shell is missing the hashed unified launcher");
const rootModuleScripts = [...rootHtml.matchAll(/<script\b[^>]*\btype=["']module["'][^>]*src=["']([^"']+)["']/gi)].map((m) => m[1]);
if (rootModuleScripts.some((src) => src !== launcher.url && /^\/(?:v2\/)?assets\//i.test(src))) {
  fail.push("root shell executes an edition entry before save selection");
}
if (/<link\b[^>]*\brel=["']stylesheet["'][^>]*href=["']\/(?:v2\/)?assets\//i.test(rootHtml)) {
  fail.push("root shell links an edition stylesheet before save selection");
}
if (!rootHtml.includes('href="/manifest.webmanifest"')) fail.push("root shell is missing the root manifest");

const redirect = readFileSync(v2Index, "utf8");
if (!redirect.includes('sessionStorage.setItem("gi:from-preview", "1")')) fail.push("/v2/ bookmark bridge does not preserve the preview source");
if (!redirect.includes('location.replace("/" + location.search + location.hash)')) fail.push("/v2/ bookmark bridge does not preserve query and hash");

// Only explicit inspection or a confirmed receipt may request a depth plane.
const backgroundArt = new Set(JSON.parse(readFileSync(path.join(V2_OUT, "gi-prefetch.json"), "utf8")).assets.map(([url]) => url));
for (const [file, asset] of v2) {
  if (!file.startsWith("art/parallax/") && !file.startsWith("art/shop-v3/stereo_art")) continue;
  if (backgroundArt.has(asset.url)) fail.push(`${file} is being prefetched on startup`);
}

// Imported images live in /v2/assets/. Unlike the shared /h/ catalogue,
// they have literal URLs in the emitted code and need no runtime lookup.
const imageRefs = new Set();
for (const file of v2Files) {
  for (const url of readFileSync(file, "utf8").match(/\/v2\/assets\/[\w.-]+\.(?:webp|png|jpe?g|avif)\b/g) ?? []) {
    imageRefs.add(url);
  }
}
const imageHashes = new Map();
for (const file of walk(path.join(V2_OUT, "assets"))) {
  if (!/\.(?:webp|png|jpe?g|avif)$/i.test(file)) continue;
  const url = publicUrl(relPath(file));
  if (!imageRefs.delete(url)) fail.push(`Unreferenced Book! image: ${url}`);
  const hash = sha256Hex(readFileSync(file));
  if (imageHashes.has(hash)) fail.push(`Duplicate Book! images: ${imageHashes.get(hash)} and ${url}`);
  imageHashes.set(hash, url);
}
for (const url of imageRefs) fail.push(`Missing Book! image: ${url}`);

// Every /h/ reference resolves to a file whose bytes carry that hash.
const hashedRef = /\/h\/([0-9a-f]{10})\/([A-Za-z0-9_.%-]+)/g;
let hashedRefs = 0;
const checked = new Set();
for (const file of releaseFiles) {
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

// The root worker owns both editions; the legacy preview worker remains at
// /v2/sw.js so an already-installed preview can upgrade cleanly.
const sw1 = readFileSync(path.join(OUT, "sw.js"), "utf8");
const sw2 = readFileSync(path.join(V2_OUT, "sw.js"), "utf8");
if (!sw1.includes('"edition":"unified"') || !sw1.includes('"base":"/"') || !sw1.includes('"unified":true')) {
  fail.push("dist/client/sw.js is not the unified root worker");
}
if (!sw1.includes('"/assets/"') || !sw1.includes('"/v2/assets/"')) fail.push("root worker does not cover both edition asset prefixes");
if (!sw2.includes('"edition":"v2"') || !sw2.includes('"base":"/v2/"')) fail.push("dist/client/v2/sw.js is not the Book! worker");
if (!readFileSync(path.join(V2_OUT, "index.html"), "utf8").includes('name="robots" content="noindex')) fail.push("v2/index.html is missing noindex");
if (!existsSync(path.join(OPS_OUT, "index.html"))) fail.push("dist/client/ops/index.html is missing");
else if (!readFileSync(path.join(OPS_OUT, "index.html"), "utf8").includes('name="robots" content="noindex')) fail.push("ops/index.html is missing noindex");
if (!existsSync(path.join(ROOT, "dist", "telemetry-worker", "index.js"))) fail.push("dist/telemetry-worker/index.js is missing");

const debugPage = readFileSync(path.join(DEBUG_OUT, "index.html"), "utf8");
const debugEntry = editionDescriptor(path.join(DEBUG_OUT, "index.html"), "/debug/");
if (!debugPage.includes('name="robots" content="noindex') || debugPage.includes(launcher.url) ||
    !existsSync(path.join(OUT, debugEntry.entry)) || rootShell.includes(debugEntry.entry)) {
  fail.push("Player diagnostics must boot independently at /debug/ without entering the game cache");
}

// Runtime-built art paths (not rewritable at build time) must be known.
const dynamicArt = /["'`](\/(?:art|audio)\/[^"'`]*?)["'`]/g;
const dynamicReport = new Map();
for (const file of [...v1Files, ...v2Files, ...debugFiles]) {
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
for (const file of [...v1Files, ...v2Files, ...debugFiles]) {
  const m = readFileSync(file, "utf8").match(/url\(\s*\/(?:art|audio)\/[^)]*\)/);
  if (m) fail.push(`${rel(file)} still has ${m[0]} (not content-addressed)`);
}

const count = (dir) => walk(dir).length;
console.log("\nRelease build");
console.log(`  first edition   ${v1.size} locked assets, ${v1Files.length} text outputs`);
console.log(`  Book!           ${v2.size} assets, ${v2Files.length} text outputs`);
console.log(`  /h/             ${count(hashedDir)} files, ${hashedRefs} references checked`);
for (const [key, n] of dynamicReport) console.log(`  runtime path    ${key}  x${n}`);

if (fail.length) {
  console.error(`\nRelease verification FAILED (${fail.length}):`);
  for (const f of fail.slice(0, 40)) console.error(`  - ${f}`);
  process.exit(1);
}
console.log("\nRelease verification passed.");
