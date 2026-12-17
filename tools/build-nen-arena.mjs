// Standalone preview only. The offline HTML and the small on-demand website
// share one asset allowlist, with no game store or server integration.
import { build } from "esbuild";
import { readFile, mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { sheets } from "../experiments/nen-flow/art.js";
import { PRIZES } from "../experiments/nen-arena/progress.js";
import { CARD_IDS } from "../experiments/nen-arena/trial.js";

const root = fileURLToPath(new URL("../", import.meta.url));
const dir = path.join(root, "experiments/nen-arena");
const site = process.argv[2] === "--site";
const dest = site
  ? path.resolve(process.argv[3] || path.join(root, "dist/nen-arena-site"), "index.html")
  : path.resolve(process.argv[2] || path.join(root, "dist/nen-arena.html"));
const output = path.dirname(dest);
const loader = site ? "file" : "dataurl";
const cards = JSON.parse(await readFile(path.join(root, "data/cards.json"), "utf8")).map(
  ({ id, name, rank, type }) => ({ id, name, rank, type }),
);
if (!CARD_IDS.every((id) => cards.some((c) => c.id === id))) throw new Error("Unknown card in trial deck");
const files = [
  "brand/greed-island-512",
  "book/card-back",
  ...Object.values(sheets).map((s) => "duel/" + s),
  ...cards.map(({ id }) => "island-thumbs/" + id + "-normal"),
  ...PRIZES.map((id) => "island/" + id + "-full"),
];
// Synthetic imports let esbuild emit content-hashed URLs for the web build
// and inline the same files in the offline HTML without separate copy logic.
const bundleArt =
  files.map((key, i) => "import art" + i + " from " + JSON.stringify("./" + key + ".webp") + ";").join("\n") +
  "\nexport const __ARENA_ART__={" +
  files.map((key, i) => JSON.stringify(key) + ":art" + i).join(",") +
  "};";
const { outputFiles } = await build({
  entryPoints: [path.join(dir, "main.jsx")],
  bundle: true,
  write: false,
  platform: "browser",
  target: ["safari15", "chrome99", "firefox100"],
  loader: { ".webp": loader, ".woff2": loader },
  entryNames: "[name]-[hash]",
  assetNames: "assets/[hash]",
  inject: ["arena-assets"],
  define: { "process.env.NODE_ENV": '"production"' },
  plugins: [
    {
      name: "arena-cards",
      setup(builder) {
        builder.onResolve({ filter: /^arena-assets$/ }, () => ({ path: "arena-assets", namespace: "arena" }));
        builder.onLoad({ filter: /.*/, namespace: "arena" }, () => ({
          contents: bundleArt,
          resolveDir: path.join(root, "public/art"),
          loader: "js",
        }));
        builder.onLoad({ filter: /[\\/]data[\\/]cards\.json$/ }, () => ({
          contents: JSON.stringify(cards),
          loader: "json",
        }));
      },
    },
  ],
  jsx: "automatic",
  outdir: output,
  minify: true,
  charset: "utf8",
  legalComments: "inline",
});
const part = (ext) => outputFiles.find((file) => file.path.endsWith(ext));
const url = (ext) => "./" + path.basename(part(ext).path);
const html = (await readFile(path.join(dir, "index.html"), "utf8"))
  .replace("<!-- STYLE -->", () =>
    site ? '<link rel="stylesheet" href="' + url(".css") + '">' : "<style>" + part(".css").text + "</style>",
  )
  .replace('<script type="module" src="./main.jsx"></script>', () =>
    site
      ? '<script defer src="' + url(".js") + '"></script>'
      : "<script>" + part(".js").text.replace(/<\/script/gi, "<\\/script") + "</script>",
  );
await mkdir(output, { recursive: true });
if (site) {
  await mkdir(path.join(output, "assets"), { recursive: true });
  await Promise.all(outputFiles.map((file) => writeFile(file.path, file.contents)));
}
await writeFile(dest, html);
const total = Buffer.byteLength(html) + (site ? outputFiles.reduce((n, f) => n + f.contents.length, 0) : 0);
console.log((site ? "Arena site" : "Arena offline") + " · " + (total / 1048576).toFixed(2) + " MiB · " + dest);
