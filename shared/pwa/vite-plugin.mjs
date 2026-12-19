/* Vite plugin shared by both editions: content-addressed assets, service
 * worker, web app manifest.
 *
 * Build:
 *   - rewrites every literal public asset path in the emitted JS / CSS / HTML
 *     to its /h/<hash>/ URL (runtime-built paths go through shared/pwa/assets.js,
 *     which reads the same table via `__GI_ASSET_HASHES__`)
 *   - copies the hashed files to <hashedOutDir>/h/<hash>/<name>
 *   - emits sw.js (shared/pwa/sw-template.js + this edition's config),
 *     manifest.webmanifest and gi-prefetch.json
 * Dev: assets keep their plain paths, no service worker.
 */

import { copyFileSync, existsSync, mkdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createHash } from "node:crypto";
import { HASHED_PREFIX, rewriteAssetLiterals } from "./assets-node.mjs";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const SW_TEMPLATE = path.join(HERE, "sw-template.js");
const PREFETCH_MAX_BYTES = 700 * 1024;

export function giPwa({
  edition,
  assets = null, // Map rel -> { abs, hash, bytes, url } (build only)
  manifest,
  noindex = false,
  assetsOnly = false, // Reuse art rewriting without a PWA shell on utility pages.
  hashedOutDir = null, // where /h/ lives on disk; default <outDir>
}) {
  let config;
  let isBuild = false;
  const referenced = new Set();
  const hashTable = assets ? Object.fromEntries([...assets].map(([rel, a]) => [rel, a.hash])) : null;

  return {
    name: "gi-pwa",
    enforce: "post",

    config(_, env) {
      isBuild = env.command === "build";
      return {
        define: {
          __GI_ASSET_HASHES__: isBuild && hashTable ? JSON.stringify(hashTable) : "null",
          __GI_EDITION__: JSON.stringify(edition),
        },
      };
    },

    configResolved(resolved) {
      config = resolved;
    },

    transformIndexHtml(html) {
      const base = config?.base ?? "/";
      let out = html.replace(/href="\/manifest\.webmanifest"/g, `href="${base}manifest.webmanifest"`);
      if (noindex && !out.includes('name="robots"')) {
        out = out.replace("<head>", '<head>\n    <meta name="robots" content="noindex, nofollow" />');
      }
      return out;
    },

    generateBundle(_, bundle) {
      if (!isBuild || !assets) return;
      const base = config.base;
      for (const item of Object.values(bundle)) {
        if (item.type === "chunk") {
          const { code, hits } = rewriteAssetLiterals(item.code, assets);
          item.code = code;
          hits.forEach((h) => referenced.add(h));
        } else if (/\.(css|html|js)$/.test(item.fileName)) {
          const { code, hits } = rewriteAssetLiterals(String(item.source), assets);
          item.source = code;
          hits.forEach((h) => referenced.add(h));
        }
      }

      if (assetsOnly) return;
      const shell = [`${base}index.html`, `${base}manifest.webmanifest`];
      for (const item of Object.values(bundle)) {
        if (/\.(js|css)$/.test(item.fileName)) shell.push(`${base}${item.fileName}`);
      }
      const art = Object.fromEntries([...assets].map(([rel, a]) => [rel, a.url]));
      const buildId = createHash("sha256")
        .update(JSON.stringify({ shell, art, edition }))
        .update(readFileSync(SW_TEMPLATE))
        .digest("hex")
        .slice(0, 12);
      const swConfig = { edition, base, buildId, shell, art };
      this.emitFile({
        type: "asset",
        fileName: "sw.js",
        source: `const GI = ${JSON.stringify(swConfig)};\n${readFileSync(SW_TEMPLATE, "utf8")}`,
      });

      const icon = (rel) => assets.get(rel)?.url ?? `/${rel}`;
      this.emitFile({
        type: "asset",
        fileName: "manifest.webmanifest",
        source: JSON.stringify(
          {
            ...manifest,
            // An installed app is identified by id (default: start_url); keep
            // whatever the edition already shipped so home-screen installs survive.
            start_url: manifest.start_url ?? `${base}#shop`,
            scope: manifest.scope ?? base,
            icons: (manifest.icons ?? []).map((i) => ({ ...i, src: icon(i.src.replace(/^\//, "")) })),
          },
          null,
          2,
        ),
      });

      // Background prefetch list: assets this build references literally
      // (shop, packs, frames, icons...), small ones first.
      const prefetch = [...referenced]
        .map((rel) => assets.get(rel))
        .filter((a) => a && a.bytes <= PREFETCH_MAX_BYTES)
        .sort((a, b) => a.bytes - b.bytes)
        .map((a) => [a.url, a.bytes]);
      this.emitFile({
        type: "asset",
        fileName: "gi-prefetch.json",
        source: JSON.stringify({ buildId, assets: prefetch }),
      });
    },

    writeBundle() {
      if (!isBuild || !assets) return;
      const root = hashedOutDir ?? config.build.outDir;
      for (const asset of assets.values()) {
        const target = path.join(root, HASHED_PREFIX, asset.hash, path.basename(asset.abs));
        if (existsSync(target)) continue;
        mkdirSync(path.dirname(target), { recursive: true });
        copyFileSync(asset.abs, target);
      }
    },
  };
}
