// One portable offline document. No runtime requests, dynamic imports or storage bridge.
import { build } from "esbuild";
import { readFile, mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../", import.meta.url));
const dir = path.join(root, "experiments/nen-flow");
const dest = path.resolve(process.argv[2] || path.join(root, "dist/nen-flow.html"));
const { outputFiles } = await build({
  entryPoints: [path.join(dir, "main.jsx")],
  bundle: true,
  write: false,
  platform: "browser",
  target: ["safari15", "chrome99", "firefox100"],
  loader: { ".webp": "dataurl", ".woff2": "dataurl", ".png": "dataurl" },
  define: { "process.env.NODE_ENV": '"production"' },
  jsx: "automatic",
  outdir: path.dirname(dest),
  minify: true,
  charset: "utf8",
  legalComments: "inline",
});
const template = await readFile(path.join(dir, "index.html"), "utf8");
const part = (ext) => outputFiles.find((f) => f.path.endsWith(ext)).text;
const html = template
  .replace("<!-- STYLE -->", () => "<style>" + part(".css") + "</style>")
  .replace(
    '<script type="module" src="./main.jsx"></script>',
    () => "<script>" + part(".js").replace(/<\/script/gi, "<\\/script") + "</script>",
  );
await mkdir(path.dirname(dest), { recursive: true });
await writeFile(dest, html);
console.log("Offline HTML: " + dest + " (" + (Buffer.byteLength(html) / 1048576).toFixed(2) + " MiB)");
