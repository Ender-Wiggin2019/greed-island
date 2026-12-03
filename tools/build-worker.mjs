import { build } from "esbuild";
import { mkdir, cp } from "node:fs/promises";
await build({
  entryPoints: ["server/worker.mjs"],
  outfile: "dist/server/index.js",
  bundle: true,
  platform: "browser",
  target: "es2022",
  format: "esm",
  loader: { ".sql": "text" },
  external: ["cloudflare:workers"],
});
await mkdir("dist/.openai", { recursive: true });
await cp(".openai/hosting.json", "dist/.openai/hosting.json");
