/* First edition (served at "/"). Frozen game code in editions/v1/src plus
 * the shared save / PWA modules; art comes from the asset lock, never from
 * whatever public/ holds today. */
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { defineConfig } from "vite";
import { giPwa } from "../../shared/pwa/vite-plugin.mjs";
import { v1Assets } from "../../tools/edition-assets.mjs";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, "../..");
const MANIFEST = JSON.parse(readFileSync(path.join(HERE, "manifest.json"), "utf8"));

export default defineConfig(({ command }) => {
  const isBuild = command === "build";
  return {
    root: HERE,
    base: "/",
    // Build: assets are copied by tools/build-release.mjs from the lock.
    // Dev: serve the working public/ (close enough for local testing).
    publicDir: isBuild ? false : path.join(ROOT, "public"),
    envDir: ROOT,
    plugins: [
      giPwa({
        edition: "v1",
        assets: isBuild ? v1Assets() : null,
        manifest: MANIFEST,
      }),
    ],
    build: {
      outDir: path.join(ROOT, "dist/client"),
      emptyOutDir: true,
      rollupOptions: {
        output: {
          manualChunks: {
            "card-text": [path.join(HERE, "data/card-locales.json"), path.join(HERE, "src/utils/story-collections.js")],
          },
        },
      },
    },
    server: {
      host: "127.0.0.1",
      port: 5174,
      fs: { allow: [ROOT] },
      watch: {
        ignored: ["**/public/art/island/**", "**/public/art/island-thumbs/**", "**/*.sqlite*"],
      },
      proxy: { "/api": { target: "http://127.0.0.1:4317", changeOrigin: false } },
    },
  };
});
