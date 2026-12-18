import path from "node:path";
import { fileURLToPath } from "node:url";
import { defineConfig } from "vite";

const APP_DIR = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(APP_DIR, "..", "..");

export default defineConfig({
  root: APP_DIR,
  base: "/",
  publicDir: path.join(ROOT, "public"),
  define: {
    __GI_CUSTOM_MOUNT__: "true",
    __GI_EDITION__: JSON.stringify("v2"),
    __GI_APP_VERSION__: JSON.stringify("self-host"),
    __GI_ASSET_HASHES__: "null",
    __GI_DISABLE_SW__: "true",
    "import.meta.env.VITE_GAME_MODE": JSON.stringify("server"),
  },
  resolve: {
    alias: {
      "@gi/core/crypto": path.join(ROOT, "packages/core/src/crypto.js"),
      "@gi/core/memory-code": path.join(ROOT, "packages/core/src/memory-code.js"),
      "@gi/core/rules": path.join(ROOT, "packages/core/src/rules.js"),
      "@gi/core": path.join(ROOT, "packages/core/src/index.js"),
      "@gi/runtime-contract/assets": path.join(ROOT, "packages/runtime-contract/src/assets.ts"),
      "@gi/runtime-contract/extensions": path.join(ROOT, "packages/runtime-contract/src/extensions.ts"),
      "@gi/runtime-contract/state": path.join(ROOT, "packages/runtime-contract/src/state.ts"),
      "@gi/runtime-contract/react": path.join(ROOT, "packages/runtime-contract/src/react.tsx"),
      "@gi/runtime-contract": path.join(ROOT, "packages/runtime-contract/src/index.ts"),
      "@gi/backend-local": path.join(ROOT, "packages/backend-local/src/index.js"),
      "@gi/backend-server": path.join(ROOT, "packages/backend-server/src/index.js"),
      "@gi/platform-web": path.join(ROOT, "packages/platform-web/src/index.ts"),
      "@gi/game-ui": path.join(ROOT, "packages/game-ui/src/index.js"),
    },
  },
  build: {
    outDir: path.join(ROOT, "dist", "self-host"),
    emptyOutDir: true,
    sourcemap: false,
  },
  server: {
    host: "127.0.0.1",
    port: 5180,
    fs: { allow: [ROOT] },
    proxy: { "/api": { target: "http://127.0.0.1:4317", changeOrigin: false } },
  },
});
