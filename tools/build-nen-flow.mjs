// One portable offline document. No runtime requests, dynamic imports or storage bridge.
import { build } from "esbuild";
import { sheets, trialLoot, trialStock } from "../experiments/nen-flow/art.js";
import { readFile, mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../", import.meta.url));
const dir = path.join(root, "experiments/nen-flow");
const dest = path.resolve(process.argv[2] || path.join(root, "dist/nen-flow.html"));
const ids = new Set([...Object.keys(trialStock), ...trialLoot]);
const catalog = JSON.parse(await readFile(path.join(root, "data/cards.json"), "utf8"))
  .filter((c) => ids.has(c.id))
  .map(({ id, name, type, rank }) => ({ id, name, type, rank }));
if (catalog.length !== ids.size) throw new Error("Missing a trial spell or loot card in data/cards.json");
const artNames = [
  "brand/greed-island-512",
  "intro/gon",
  "intro/killua",
  "book/card-back",
  "icons/coin",
  ...Object.values(sheets).map((name) => "duel/" + name),
  ...Array.from(new Set([...ids, "1029"]), (id) => "island-thumbs/" + id + "-normal"),
];
const art = Object.fromEntries(
  await Promise.all(
    artNames.map(async (name) => [
      name,
      "data:image/webp;base64," +
        (await readFile(path.join(root, "public/art", name + ".webp"))).toString("base64"),
    ]),
  ),
);
const { outputFiles } = await build({
  entryPoints: [path.join(dir, "main.jsx")],
  bundle: true,
  write: false,
  platform: "browser",
  target: ["safari15", "chrome99", "firefox100"],
  loader: { ".webp": "dataurl", ".woff2": "dataurl", ".png": "dataurl" },
  define: { "process.env.NODE_ENV": '"production"', __NEN_ART__: JSON.stringify(art) },
  // Vite can read the regular JSON directly. Only embed the trial deck in the offline game.
  plugins: [
    {
      name: "trial-cards",
      setup(builder) {
        builder.onLoad({ filter: /[\\/]data[\\/]cards\.json$/ }, () => ({
          contents: JSON.stringify(catalog),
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
const template = await readFile(path.join(dir, "index.html"), "utf8");
const part = (ext) => outputFiles.find((f) => f.path.endsWith(ext)).text;
const html = template
  .replace("<!-- STYLE -->", () => "<style>" + part(".css") + "</style>")
  .replace(
    '<script type="module" src="./main.jsx"></script>',
    () =>
      "<script>" +
      part(".js")
        .replaceAll("/art/icons/coin.webp", art["icons/coin"])
        .replace(/<\/script/gi, "<\\/script") +
      "</script>",
  );
await mkdir(path.dirname(dest), { recursive: true });
await writeFile(dest, html);
console.log("Offline HTML: " + dest + " (" + (Buffer.byteLength(html) / 1048576).toFixed(2) + " MiB)");
