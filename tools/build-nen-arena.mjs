// Build a single HTML file without the game store, network layer or external assets.
import { build } from "esbuild";
import { readFile, mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { sheets } from "../experiments/nen-flow/art.js";
import { CARD_IDS } from "../experiments/nen-arena/trial.js";

const root = fileURLToPath(new URL("../", import.meta.url));
const dir = path.join(root, "experiments/nen-arena");
const dest = path.resolve(process.argv[2] || path.join(root, "dist/nen-arena.html"));
const cards = JSON.parse(await readFile(path.join(root, "data/cards.json"), "utf8"))
  .filter((c) => CARD_IDS.includes(c.id))
  .map(({ id, name, rank }) => ({ id, name, rank }));
if (cards.length !== CARD_IDS.length) throw new Error("Unknown card in trial deck");
const files = [
  "brand/greed-island-512",
  "book/card-back",
  ...Object.values(sheets).map((s) => "duel/" + s),
  ...CARD_IDS.map((id) => "island-thumbs/" + id + "-normal"),
];
const art = Object.fromEntries(
  await Promise.all(
    files.map(async (key) => [
      key,
      "data:image/webp;base64," + (await readFile(path.join(root, "public/art", key + ".webp"), "base64")),
    ]),
  ),
);
const { outputFiles } = await build({
  entryPoints: [path.join(dir, "main.jsx")],
  bundle: true,
  write: false,
  platform: "browser",
  target: ["safari15", "chrome99", "firefox100"],
  loader: { ".webp": "dataurl", ".woff2": "dataurl" },
  define: { "process.env.NODE_ENV": '"production"', __ARENA_ART__: JSON.stringify(art) },
  plugins: [
    {
      name: "arena-cards",
      setup(builder) {
        builder.onLoad({ filter: /[\\/]data[\\/]cards\.json$/ }, () => ({
          contents: JSON.stringify(cards),
          loader: "json",
        }));
      },
    },
  ],
  jsx: "automatic",
  outdir: path.dirname(dest),
  minify: true,
  charset: "utf8",
  legalComments: "inline",
});
const part = (ext) => outputFiles.find((file) => file.path.endsWith(ext)).text;
const html = (await readFile(path.join(dir, "index.html"), "utf8"))
  .replace("<!-- STYLE -->", () => "<style>" + part(".css") + "</style>")
  .replace(
    '<script type="module" src="./main.jsx"></script>',
    () => "<script>" + part(".js").replace(/<\/script/gi, "<\\/script") + "</script>",
  );
await mkdir(path.dirname(dest), { recursive: true });
await writeFile(dest, html);
console.log("Arena · " + (Buffer.byteLength(html) / 1048576).toFixed(2) + " MiB · " + dest);
