import { build } from "esbuild";
import { mkdir } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

export async function buildTelemetryWorker() {
  await mkdir(path.join(ROOT, "dist", "telemetry-worker"), { recursive: true });
  await build({
    entryPoints: [path.join(ROOT, "server", "telemetry-worker.mjs")],
    outfile: path.join(ROOT, "dist", "telemetry-worker", "index.js"),
    bundle: true,
    platform: "browser",
    target: "es2022",
    format: "esm",
    minify: true,
    legalComments: "none",
    external: ["cloudflare:workers"],
  });
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  await buildTelemetryWorker();
}
