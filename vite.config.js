/* Book! edition (src/). Production release: built with --base=/v2/ into
 * dist/client/v2 by tools/build-release.mjs (hidden, noindex). The test
 * deploy (npm run build) still serves it at "/" with the API worker. */
import path from "node:path";
import { defineConfig } from "vite";
import { giPwa } from "./shared/pwa/vite-plugin.mjs";
import { v2Assets } from "./tools/edition-assets.mjs";

const MANIFEST = {
  name: "贪婪之岛 · Book!",
  short_name: "贪婪之岛",
  description: "造访玛莎多拉魔法商店，开启贪婪之岛卡包，收集指定口袋、咒语与全幅异画卡牌。",
  display: "standalone",
  background_color: "#1a1247",
  theme_color: "#1a1247",
  // Drawn by tools/app-icon/build.mjs (card binder + island compass).
  icons: [
    { src: "/art/brand/app-icon.svg", sizes: "any", type: "image/svg+xml", purpose: "any" },
    { src: "/art/brand/app-icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
    { src: "/art/brand/app-icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
    { src: "/art/brand/app-icon-maskable-192.png", sizes: "192x192", type: "image/png", purpose: "maskable" },
    { src: "/art/brand/app-icon-maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
  ],
};

export default defineConfig(({ command }) => {
  const isBuild = command === "build";
  // Production (Cloudflare Workers Builds sets WORKERS_CI) must ship the
  // two-edition release, never this edition alone at "/".
  if (isBuild && process.env.WORKERS_CI && process.env.GI_RELEASE !== "1") {
    throw new Error("Production builds must run `npm run build:release` (or `npm run build:static`), which builds the first edition at / and this edition at /v2/.");
  }
  // Set by tools/build-release.mjs: v2 lives in dist/client/v2 but shares /h/.
  const release = process.env.GI_RELEASE === "1";
  const hashedOutDir = process.env.GI_HASHED_OUT_DIR ? path.resolve(process.env.GI_HASHED_OUT_DIR) : null;
  const appVersion = (process.env.GITHUB_SHA || process.env.CF_PAGES_COMMIT_SHA || "local").slice(0, 8);
  return {
    define: {
      __GI_APP_VERSION__: JSON.stringify(appVersion),
    },
    // Release: art is served from /h/ (and plain /art/ is the first edition's),
    // so public/ is not copied into /v2/.
    publicDir: isBuild && release ? false : "public",
    plugins: [
      {
        name: "gi-debug-entry",
        apply: "serve",
        configureServer(server) {
          server.middlewares.use((req, res, next) => {
            if (req.url?.split("?")[0] !== "/debug") return next();
            res.writeHead(302, { Location: "/debug/" });
            res.end();
          });
        },
      },
      giPwa({
        edition: "v2",
        assets: isBuild ? v2Assets() : null,
        manifest: MANIFEST,
        noindex: release,
        hashedOutDir,
      }),
    ],
    build: {
      outDir: "dist/client",
      rollupOptions: {
        output: {
          manualChunks: { "card-text": ["./data/card-locales.json", "./src/utils/story-collections.js"] },
        },
      },
    },
    server: {
      host: "127.0.0.1",
      port: 5173,
      watch: {
        ignored: [
          "**/public/art/island/**",
          "**/public/art/island-thumbs/**",
          "**/*.sqlite*",
        ],
      },
      proxy: { "/api": { target: "http://127.0.0.1:4317", changeOrigin: false } },
    },
  };
});
