import path from "node:path";
import { fileURLToPath } from "node:url";
import { defineConfig } from "vite";
import { giPwa } from "../shared/pwa/vite-plugin.mjs";
import { v2Assets } from "../tools/edition-assets.mjs";

const root = path.dirname(fileURLToPath(import.meta.url));
export default defineConfig({
  root,
  base: "/debug/",
  publicDir: false,
  define: {
    __GI_APP_VERSION__: JSON.stringify((process.env.GITHUB_SHA || process.env.CF_PAGES_COMMIT_SHA || "local").slice(0, 8)),
  },
  // Same V2 art table, independent entry. Normal installs never download
  // this page's scripts or register an additional service worker.
  plugins: [giPwa({
    edition: "v2", assets: v2Assets(), assetsOnly: true,
    hashedOutDir: path.resolve(root, "../dist/client"),
  })],
  build: {
    target: ["chrome79", "firefox78", "safari13.1"],
    outDir: path.resolve(root, "../dist/client/debug"),
    emptyOutDir: true,
  },
});
