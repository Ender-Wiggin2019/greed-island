/* ============================================================================
 * BILIBILI TOY VITE CONFIG
 *
 * Key guarantees per Bilibili Toy Packaging Specification:
 *   1. `base: './'` (runs under /toy/<slug>/ subpath, zero leading `/` paths)
 *   2. Differentiated relative path rewriting:
 *        - JS / HTML -> `./h/<hash>/<file>`
 *        - assets/*.css -> `../h/<hash>/<file>` (fixes subfolder CSS url resolution!)
 *   3. Strips unused heavy assets via profile:
 *        - compact (default): drops art/island/ (53MB), art/parallax/full/ (21.6MB),
 *          v1 art/shop*, og/ -> ~1,320 files, ~39 MiB zip
 *        - cdn: also offloads island-display/thumbs/parallax to an approved CDN host
 *          -> ~200 files, ~19.8 MB zip
 *   4. Zero Service Worker, zero manifest.webmanifest, zero sourcemaps, zero Umami
 * ============================================================================ */

import { copyFileSync, existsSync, mkdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { defineConfig, loadEnv } from "vite";
import { packConfigs } from "../../src/game-rules.js";
import { HASHED_PREFIX, listPublicFiles, sha256Hex, shortHash } from "../../shared/pwa/assets-node.mjs";
import {
  sanitizeToyCardLocales,
  sanitizeToyCardsArray,
  sanitizeToySourceFile,
} from "./toy-copy-sanitize.mjs";

const APP_DIR = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(APP_DIR, "..", "..");
const PUBLIC_DIR = process.env.GI_TOY_OPTIMIZED_PUBLIC
  ? path.resolve(process.env.GI_TOY_OPTIMIZED_PUBLIC)
  : path.join(ROOT, "public");
const SERVE_PUBLIC_DIR = path.join(ROOT, "public");
const OUT_DIR = path.join(ROOT, "dist", "bilibili-toy", "site");

const PROFILE = process.env.GI_TOY_PROFILE === "cdn" ? "cdn" : "compact";
const CDN_URL = (process.env.GI_TOY_CDN_URL || "").replace(/\/+$/, "");
const CDN_PREFIXES = ["art/island-display/", "art/island-thumbs/", "art/parallax/"];

function isExcludedInToy(rel) {
  if (rel === "manifest.webmanifest") return true;
  if (rel.startsWith("og/")) return true;
  if (rel.startsWith("art/shop-v2/") || rel.startsWith("art/shop/")) return true;
  if (rel.startsWith("art/island/")) return true; // 52.85 MB source masters (fallback rerouted to island-display)
  // Drop desktop full parallax layers (21.63 MB); keep compact/ & previews/
  if (rel.startsWith("art/parallax/") && !rel.startsWith("art/parallax/compact/") && !rel.startsWith("art/parallax/previews/")) {
    return true;
  }
  return false;
}

function scanToyAssets() {
  const assets = new Map();
  for (const { rel, abs } of listPublicFiles(PUBLIC_DIR)) {
    if (isExcludedInToy(rel)) continue;
    const buffer = readFileSync(abs);
    const sha256 = sha256Hex(buffer);
    const hash = shortHash(sha256);
    const offloadedToCdn = PROFILE === "cdn" && Boolean(CDN_URL) && CDN_PREFIXES.some((p) => rel.startsWith(p));
    const fileName = encodeURIComponent(path.basename(abs));
    assets.set(rel, {
      rel,
      abs,
      sha256,
      hash,
      bytes: statSync(abs).size,
      offloadedToCdn,
      jsUrl: offloadedToCdn ? `${CDN_URL}/${HASHED_PREFIX}/${hash}/${fileName}` : `./${HASHED_PREFIX}/${hash}/${fileName}`,
      cssUrl: offloadedToCdn ? `${CDN_URL}/${HASHED_PREFIX}/${hash}/${fileName}` : `../${HASHED_PREFIX}/${hash}/${fileName}`,
    });
  }
  return assets;
}

function remapToyRel(rel) {
  if (rel.startsWith("art/island/")) {
    return `art/island-display/${rel.slice("art/island/".length)}`;
  }
  if (rel.startsWith("art/parallax/") && !rel.startsWith("art/parallax/compact/") && !rel.startsWith("art/parallax/previews/")) {
    return `art/parallax/compact/${rel.slice("art/parallax/".length)}`;
  }
  return rel;
}

const LITERAL_ASSET_RE = /(?<![\w./-])\/((?:art|audio)\/[A-Za-z0-9_\-./%]+?\.(?:webp|png|jpe?g|gif|svg|mp3|ogg|wav|m4a)|compass\.svg)(?![\w.-])/g;

function rewriteForTarget(code, assets, { isCss = false } = {}) {
  return String(code).replace(LITERAL_ASSET_RE, (match, rawRel) => {
    let key = rawRel;
    try {
      key = decodeURI(rawRel);
    } catch {
      /* keep raw */
    }
    const remapped = remapToyRel(key);
    const asset = assets.get(remapped);
    if (!asset) return match;
    return isCss ? asset.cssUrl : asset.jsUrl;
  });
}

function giToyAssetsPlugin() {
  let isBuild = false;
  let assets = null;

  return {
    name: "gi-bilibili-toy-assets",
    enforce: "post",

    config(_, env) {
      isBuild = env.command === "build";
      if (isBuild) {
        const config = JSON.parse(readFileSync(path.join(APP_DIR, "benefits.config.json"), "utf8"));
        const vars = loadEnv(env.mode, APP_DIR, "VITE_BILI_");
        const bvid = vars.VITE_BILI_PROMO_BVID?.trim() || config.triple.bvid.trim();
        const price = vars.VITE_BILI_CHARGE_MIN_PRICE_FEN?.trim() || String(config.charge.minPriceFen);
        if (config.triple.enabled && !bvid) {
          if (![config.triple.pendingLabel, config.triple.pendingStatus].every((s) => typeof s === "string" && s.trim())) {
            throw new Error("Provide pendingLabel and pendingStatus for the video announcement");
          }
          console.log("[build:toy] 三连福利仅展示预告。填入 benefits.config.json 的 triple.bvid 并重新打包后开放。");
        } else if (config.triple.enabled) {
          if (!/^BV1[1-9A-HJ-NP-Za-km-z]{9}$/.test(bvid) || bvid === "BV1xx411c7mD") {
            throw new Error("请输入有效的宣传视频 BV 号，或将 triple.bvid 留空以显示预告。");
          }
          console.log("[build:toy] 三连福利目标视频 " + bvid);
        }
        if (config.charge.enabled && (!/^\d+$/.test(price) || Number(price) < 100 || Number(price) > 1_000_000)) {
          throw new Error("VITE_BILI_CHARGE_MIN_PRICE_FEN must be an integer in fen or left unset");
        }
        if (!["once", "monthly"].includes(config.charge.repeatable) || !/^\d+$/.test(config.charge.authorMid)) {
          throw new Error("Check charge.repeatable and charge.authorMid in benefits.config.json");
        }
        const packIds = new Set(packConfigs().map((pack) => pack.id));
        for (const offer of [config.triple, config.charge]) {
          if (typeof offer.enabled !== "boolean") throw new Error("Offer enabled must be a boolean");
          if (!offer.enabled) continue;
          if (!Number.isSafeInteger(offer.count) || offer.count <= 0 || offer.count > 99 ||
              ![offer.title, offer.subtitle, offer.actionLabel, offer.packName].every((s) => typeof s === "string" && s.trim()) ||
              !/^\/art\/shop-v3\/[a-z0-9_-]+\.webp$/.test(offer.art) ||
              !existsSync(path.join(PUBLIC_DIR, offer.art)) || !packIds.has(offer.packId)) {
            throw new Error("Check banner text, count (1–99), packId and local art in benefits.config.json");
          }
        }
      }
      assets = isBuild ? scanToyAssets() : null;
      const hashTable = assets
        ? Object.fromEntries([...assets].map(([rel, a]) => [rel, a.hash]))
        : null;
      const assetMode = !isBuild
        ? "passthrough"
        : (PROFILE === "cdn" && CDN_URL ? "cdn-hybrid" : "relative-hashed");

      return {
        define: {
          __GI_CUSTOM_MOUNT__: "true",
          __GI_TOY_BUILD__: "true",
          __GI_ASSET_HASHES__: isBuild && hashTable ? JSON.stringify(hashTable) : "null",
          __GI_EDITION__: JSON.stringify("v2"),
          __GI_APP_VERSION__: JSON.stringify((process.env.GITHUB_SHA || "toy").slice(0, 8)),
          __GI_DISABLE_SW__: "true",
          __GI_DISABLE_EXTERNAL_LINKS__: "true",
          __GI_TOY_ASSET_MODE__: JSON.stringify(assetMode),
          __GI_TOY_CDN_URL__: JSON.stringify(CDN_URL),
          __GI_TOY_CDN_PREFIXES__: JSON.stringify(CDN_PREFIXES),
          "import.meta.env.VITE_GAME_MODE": JSON.stringify("local"),
        },
      };
    },

    transformIndexHtml(html) {
      if (isBuild) return html;
      // In local Vite dev (`npm run dev:toy`), strip the production Bilibili SDK script
      // so an orphaned `window.toy` never blocks `MockToySdk` + `ToyDevSimulator`.
      return html.replace(
        /\s*<script[^>]*toy-sdk\.js[^>]*><\/script>/i,
        "",
      );
    },

    generateBundle(_, bundle) {
      if (!isBuild || !assets) return;
      for (const item of Object.values(bundle)) {
        if (item.type === "chunk") {
          // SnapDOM contains optional Google Material Icons URLs. The game
          // draws its icons with SVG, so no remote font fallback is needed.
          item.code = rewriteForTarget(item.code, assets, { isCss: false })
            .replace(/https:\/\/fonts\.gstatic\.com\/s\/materialicons[\w/-]+\.woff2/g, "");
        } else if (item.fileName.endsWith(".css")) {
          // CSS files are emitted into `assets/*.css`, so relative paths to `h/` need `../h/`
          // SVG filter fragments such as url(%23n) are internal to the paper
          // grain SVG. Keep them separate from CSS file URLs in Toy scanners.
          const css = String(item.source).replace(
            /data:image\/svg\+xml;utf8,(<svg\b[^"]*?<\/svg>)/g,
            (url, svg) => svg.includes("url(%23")
              ? "data:image/svg+xml;base64," + Buffer.from(svg.replaceAll("%23", "#")).toString("base64")
              : url,
          );
          item.source = rewriteForTarget(css, assets, { isCss: true });
        } else if (/\.(html|js)$/.test(item.fileName)) {
          item.source = rewriteForTarget(String(item.source), assets, { isCss: false });
        }
      }
    },

    writeBundle() {
      if (!isBuild || !assets) return;
      for (const asset of assets.values()) {
        if (asset.offloadedToCdn) continue;
        const target = path.join(OUT_DIR, HASHED_PREFIX, asset.hash, path.basename(asset.abs));
        if (existsSync(target)) continue;
        mkdirSync(path.dirname(target), { recursive: true });
        copyFileSync(asset.abs, target);
      }
    },
  };
}

function toyContentSanitizePlugin() {
  const cardsJsonPath = path.resolve(ROOT, "data", "cards.json");
  const cardLocalesJsonPath = path.resolve(ROOT, "data", "card-locales.json");
  return {
    name: "gi-toy-content-sanitize",
    enforce: "pre",
    load(id) {
      const cleanId = path.resolve(id.split("?")[0]);
      if (cleanId === cardsJsonPath) {
        const cards = JSON.parse(readFileSync(cardsJsonPath, "utf8"));
        return JSON.stringify(sanitizeToyCardsArray(cards));
      }
      if (cleanId === cardLocalesJsonPath) {
        const locales = JSON.parse(readFileSync(cardLocalesJsonPath, "utf8"));
        return JSON.stringify(sanitizeToyCardLocales(locales));
      }
      return null;
    },
    transform(code, id) {
      const cleanId = path.resolve(id.split("?")[0]);
      if (!cleanId.startsWith(ROOT + path.sep)) return null;
      const rel = path.relative(ROOT, cleanId).split(path.sep).join("/");
      const sanitized = sanitizeToySourceFile(rel, code);
      if (sanitized === null) return null;
      return { code: sanitized, map: null };
    },
  };
}

function toyStubOverridesPlugin() {
  const i18nNoop = path.join(APP_DIR, "src/stubs/i18n-noop.js");
  const i18nDir = path.resolve(ROOT, "src/i18n");
  const map = new Map([
    [path.resolve(ROOT, "src/components/ArrivalRegistration.jsx"), path.resolve(ROOT, "src/components/ArrivalRegistration.toy.jsx")],
    [path.resolve(ROOT, "shared/ui/HelpPage.jsx"), path.join(APP_DIR, "src/ToyHelpPage.jsx")],
    [path.resolve(ROOT, "shared/pwa/client.js"), path.join(APP_DIR, "src/stubs/pwa-client-noop.js")],
    [path.resolve(ROOT, "src/telemetry/index.js"), path.join(APP_DIR, "src/stubs/telemetry-noop.js")],
    [path.resolve(ROOT, "src/i18n/community-links.js"), path.join(APP_DIR, "src/stubs/community-links-noop.js")],
  ]);
  return {
    name: "gi-toy-stub-overrides",
    enforce: "pre",
    async resolveId(source, importer, opts) {
      if (!importer) return null;
      const resolved = await this.resolve(source, importer, { ...opts, skipSelf: true });
      if (!resolved?.id) return null;
      const cleanId = path.resolve(resolved.id.split("?")[0]);
      if (cleanId.startsWith(i18nDir + path.sep)) {
        const base = path.basename(cleanId);
        if (base === "init.js" || base.startsWith("dict-") || base.startsWith("patterns-")) {
          return i18nNoop;
        }
      }
      const stub = map.get(cleanId);
      return stub ?? null;
    },
    generateBundle(_, bundle) {
      const standaloneRegistration = path.resolve(ROOT, "src/components/ArrivalRegistration.jsx");
      for (const item of Object.values(bundle)) {
        if (item.type === "chunk" && item.modules[standaloneRegistration]) {
          this.error("The standalone free-text registration module must be excluded from Toy.");
        }
      }
    },
  };
}

export default defineConfig(({ command }) => ({
  root: APP_DIR,
  base: "./",
  publicDir: command === "serve" ? SERVE_PUBLIC_DIR : false,
  plugins: [toyStubOverridesPlugin(), toyContentSanitizePlugin(), giToyAssetsPlugin()],
  resolve: {
    alias: [
      { find: "@gi/core/crypto", replacement: path.join(ROOT, "packages/core/src/crypto.js") },
      { find: "@gi/core/memory-code", replacement: path.join(ROOT, "packages/core/src/memory-code.js") },
      { find: "@gi/core/rules", replacement: path.join(ROOT, "packages/core/src/rules.js") },
      { find: "@gi/core", replacement: path.join(ROOT, "packages/core/src/index.js") },
      { find: "@gi/backend-local", replacement: path.join(ROOT, "packages/backend-local/src/index.js") },
      { find: "@gi/backend-server", replacement: path.join(ROOT, "packages/backend-server/src/index.js") },
      { find: "@gi/game-ui", replacement: path.join(ROOT, "packages/game-ui/src/index.js") },
      { find: "@gi/runtime-contract/assets", replacement: path.join(ROOT, "packages/runtime-contract/src/assets.ts") },
      { find: "@gi/runtime-contract/extensions", replacement: path.join(ROOT, "packages/runtime-contract/src/extensions.ts") },
      { find: "@gi/runtime-contract/state", replacement: path.join(ROOT, "packages/runtime-contract/src/state.ts") },
      { find: "@gi/runtime-contract/react", replacement: path.join(ROOT, "packages/runtime-contract/src/react.tsx") },
      { find: "@gi/runtime-contract", replacement: path.join(ROOT, "packages/runtime-contract/src/index.ts") },
      { find: "@gi/platform-web", replacement: path.join(ROOT, "packages/platform-web/src/index.ts") },
      { find: "@gi/platform-bilibili", replacement: path.join(ROOT, "packages/platform-bilibili/src/index.ts") },
      { find: "@gi/platform-mock", replacement: path.join(ROOT, "packages/platform-mock/src/index.ts") },
    ],
  },
  build: {
    outDir: OUT_DIR,
    emptyOutDir: true,
    sourcemap: false,
    assetsInlineLimit: 4096,
    rollupOptions: {
      input: path.join(APP_DIR, "index.html"),
      output: {
        manualChunks: {
          "card-text": [
            path.join(ROOT, "data/card-locales.json"),
            path.join(ROOT, "src/utils/story-collections.js"),
          ],
        },
      },
    },
  },
  server: {
    host: "127.0.0.1",
    port: 5179,
    fs: {
      allow: [ROOT],
    },
  },
}));
