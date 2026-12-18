import path from "node:path";
import { fileURLToPath } from "node:url";
import { defineConfig } from "vite";

const OPS_DIR = path.dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = path.resolve(OPS_DIR, "..");

export default defineConfig({
  root: OPS_DIR,
  base: "/ops/",
  publicDir: false,
  build: {
    outDir: path.resolve(ROOT_DIR, "dist/client/ops"),
    emptyOutDir: true,
    sourcemap: false,
  },
  server: {
    host: "127.0.0.1",
    port: 5174,
    proxy: {
      "/api": { target: "http://127.0.0.1:4317", changeOrigin: false },
    },
  },
});
