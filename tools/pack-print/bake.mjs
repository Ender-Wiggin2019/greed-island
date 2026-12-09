#!/usr/bin/env node
/* Bake the pack wrappers and the brand wordmark into flat images.
 *
 *   node tools/pack-print/bake.mjs                 # all packs + logo
 *   node tools/pack-print/bake.mjs --only relic    # one pack
 *   node tools/pack-print/bake.mjs --preview       # PNGs to /tmp only
 *
 * Inputs : ../美术原稿/shop-v3/卡池选览版/SVG/<id>.svg (illustration + pool data)
 * Outputs: public/art/shop-v3/<id>{,-1024,-640,-384,-128}.webp (rendered at 2x)
 *          public/art/shop-v3/<id>-foil.webp   (alpha mask of foil-stamped areas)
 *          public/art/brand/greed-island-{256,512,768}.webp
 *          ../美术原稿/shop-v3/卡池选览版-字体重制/<id>.png (print masters)
 * Needs  : playwright-core + a Chromium (PW_CORE / PW_CHROME env to override),
 *          cwebp, python3 with Pillow + numpy. Fonts are embedded from ./fonts.
 */
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { mkdir, readFile, writeFile, copyFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { ACCENT, FIT_SCRIPT, TITLE_PALETTES, inlineLogo, packFooter, packLogo, packTitle } from "./typeset.mjs";
import { PACK_LADDER } from "../../src/pack-ladder.js";

const run = promisify(execFile);
const repo = fileURLToPath(new URL("../../", import.meta.url));
const artSrc = join(repo, "../美术原稿/shop-v3/卡池选览版/SVG");
const masters = join(repo, "../美术原稿/shop-v3/卡池选览版-字体重制");
const shopOut = join(repo, "public/art/shop-v3");
const brandOut = join(repo, "public/art/brand");
const args = process.argv.slice(2);
const preview = args.includes("--preview");
const only = args.includes("--only") ? args[args.indexOf("--only") + 1] : null;
const tmp = "/tmp/gi-pack-print";

/* Shop ladder order (docs/gameplay-v4-plan.md §二), then the gift packs.
 * Titles come from each source SVG's pack-name; pure_slot / slot_trio /
 * full_art illustrations are re-paletted from relic / adventure / rare by
 * derive-art.py. `luxe` adds title sparkles and foil-stamps the hero art. */
export const PACKS = [
  { id: "relic", palette: "gold", subtitle: "BASIC BOOSTER" },
  { id: "adventure", palette: "turquoise", subtitle: "GRAND ADVENTURE" },
  { id: "wilds", palette: "lime", subtitle: "WILD BEASTS" },
  { id: "dorias", palette: "ember", subtitle: "DORIAS FORTUNE" },
  { id: "spell", palette: "violet", subtitle: "SPELL CARDS" },
  { id: "pure_slot", palette: "azure", subtitle: "DESIGNATED POCKET" },
  { id: "rare", palette: "rose", subtitle: "RARE COLLECTION" },
  { id: "slot_trio", palette: "royal", subtitle: "DESIGNATED TRIO" },
  { id: "full_art", palette: "prism", subtitle: "FULL ART PREMIUM", luxe: true },
  { id: "starter", palette: "sunset", subtitle: "FIRST ENCOUNTER", promo: true },
  { id: "milestone-passbook", palette: "candy", subtitle: "10 PACK MILESTONE", promo: true },
  { id: "milestone-dice", palette: "blood", subtitle: "20 PACK MILESTONE", promo: true },
];

const fontDir = join(repo, "tools/pack-print/fonts");
const b64 = async (f) => (await readFile(join(fontDir, f))).toString("base64");
const FONT_CSS = `
@font-face{font-family:'GI Shout';src:url(data:font/ttf;base64,${await b64("LuckiestGuy-Regular.ttf")}) format('truetype')}
@font-face{font-family:'GI Numeral';src:url(data:font/ttf;base64,${await b64("LilitaOne-Regular.ttf")}) format('truetype')}
@font-face{font-family:'GI Title';src:url(data:font/woff2;base64,${await b64("NotoSansSC-Black.woff2")}) format('woff2')}`;

/* Wrappers render at 2x and are downsampled, so type edges stay clean. */
const SCALE = 2;

const { chromium } = await import(process.env.PW_CORE || "playwright-core");
const chrome = process.env.PW_CHROME ||
  `${process.env.HOME}/Library/Caches/ms-playwright/chromium-1208/chrome-mac-arm64/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing`;

/* Only the bare illustration, the title and the card count are taken from the
 * source SVG; its card-pool preview is deliberately ignored — a wrapper never
 * spoils its contents. Ladder packs take the count from src/pack-ladder.js. */
function parseSource(svg, id) {
  const href = (s) => s.match(/(?:xlink:)?href="([^"]+)"/)[1];
  const illustration = href(svg.match(/<image id="illustration"[^>]*>/)[0]);
  const title = svg.match(/id="pack-name" aria-label="([^"]+)"/)[1];
  const ladder = PACK_LADDER.find((p) => p.id === id);
  const count = ladder ? String(ladder.cardsPerPack) : svg.match(/内含\s*(\d+)\s*张/)?.[1] || "1";
  return { illustration, title, count };
}

function page({ body, w, h, foil = false }) {
  return `<!doctype html><html><head><meta charset="utf-8">
<style>${FONT_CSS}
  html,body{margin:0;background:transparent}
  svg{display:block}
  ${foil ? `#sheet *{visibility:hidden}
  #sheet [data-foil],#sheet [data-foil] *{visibility:visible}
  #sheet [data-foil]{filter:none}
  [data-foil] text{fill:#fff !important;stroke:none !important}` : ""}
</style></head><body>
<svg id="sheet" xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">${body}</svg>
<script>${FIT_SCRIPT}</script></body></html>`;
}

async function render(browser, html, w, h, out) {
  const p = await browser.newPage({ viewport: { width: w, height: h }, deviceScaleFactor: SCALE });
  await p.setContent(html, { waitUntil: "networkidle" });
  await p.waitForFunction(() => document.body.dataset.ready === "1");
  await p.waitForTimeout(150);
  await (await p.$("#sheet")).screenshot({ path: out, omitBackground: true });
  await p.close();
}

async function webp(src, dst, w, h, q = 90) {
  await run("cwebp", ["-quiet", "-q", String(q), "-alpha_q", "100", "-m", "6", ...(w ? ["-resize", String(w), String(h)] : []), src, "-o", dst]);
}

/* Foil mask = stamped type (logo + title) ∪ silver areas detected in the art.
 * With `heroPng` (the bare illustration), the bright, saturated hero art
 * between logo and title is stamped too wherever no typesetting covers it
 * (premium packs: the prism gem shimmers in game). */
async function foilMask(printPng, typePng, out, heroPng = "", hero = 0.7) {
  const py = `
import sys
from PIL import Image
import numpy as np
art=np.asarray(Image.open(sys.argv[1]).convert("RGBA")).astype(np.float32)
typ=np.asarray(Image.open(sys.argv[2]).convert("RGBA")).astype(np.float32)[...,3]/255
rgb=art[...,:3]; a=art[...,3]/255
mx=rgb.max(2); mn=rgb.min(2); sat=(mx-mn)/(mx+1e-3)
H,W=a.shape
yy,xx=np.mgrid[0:H,0:W]
# crimps (top/bottom seals) and the folded side edges only — never the illustration
zone=((yy<H*0.135)|(yy>H*0.885)|(xx<W*0.125)|(xx>W*0.875)).astype(np.float32)
silver=np.clip((0.26-sat)/0.14,0,1)*np.clip((mx-95)/70,0,1)*a*zone
m=np.maximum(silver*0.9, typ*0.6)
if len(sys.argv)>4 and sys.argv[4]:
  bare=np.asarray(Image.open(sys.argv[4]).convert("RGBA").resize((W,H))).astype(np.float32)
  brgb=bare[...,:3]; bmx=brgb.max(2); bsat=(bmx-brgb.min(2))/(bmx+1e-3)
  # skip anything the typesetting paints over (logo ribbon, pill, title)
  clear=1-np.clip((np.abs(rgb-brgb).max(2)-12)/24,0,1)
  band=np.clip((yy-H*0.26)/(H*0.03),0,1)*np.clip((H*0.68-yy)/(H*0.04),0,1)*(1-zone)
  gem=np.clip((bsat-0.28)/0.2,0,1)*np.clip((bmx-150)/60,0,1)*a*band*clear
  m=np.maximum(m, gem*float(sys.argv[5]))
m=(np.clip(m,0,1)*255).astype(np.uint8)
o=np.zeros(art.shape,np.uint8); o[...,:3]=255; o[...,3]=m
Image.fromarray(o).resize((384,576),Image.LANCZOS).save(sys.argv[3])
`;
  await run("python3", ["-c", py, printPng, typePng, out, heroPng, String(hero)]);
}

await mkdir(tmp, { recursive: true });
if (!preview) await mkdir(masters, { recursive: true });
const browser = await chromium.launch({ executablePath: chrome, headless: true });
const metrics = await (async () => {
  const p = await browser.newPage();
  await p.setContent(`<!doctype html><style>${FONT_CSS}</style><body>x</body>`);
  const m = await p.evaluate(async () => {
    await document.fonts.load("100px 'GI Shout'");
    const c = document.createElement("canvas").getContext("2d");
    c.font = "1000px 'GI Shout'";
    const out = {};
    for (const ch of "ABCDEFGHIJKLMNOPQRSTUVWXYZ ") out[ch] = c.measureText(ch).width / 1000;
    return out;
  });
  await p.close();
  return m;
})();
for (const pack of PACKS) {
  if (only && only !== pack.id && only !== "logo") continue;
  if (only === "logo") break;
  const svgPath = join(artSrc, `${pack.id}.svg`);
  if (!existsSync(svgPath)) { console.warn("missing", svgPath); continue; }
  const src = parseSource(await readFile(svgPath, "utf8"), pack.id);
  const W = 1024, H = 1536;
  const body = `
    <image class="art" href="${src.illustration}" x="0" y="0" width="${W}" height="${H}"/>
    <defs><linearGradient id="legend" x1="0" x2="0" y1="0" y2="1">
      <stop offset="0" stop-color="#16132e" stop-opacity="0"/><stop offset=".45" stop-color="#16132e" stop-opacity=".5"/>
      <stop offset="1" stop-color="#16132e" stop-opacity=".8"/></linearGradient></defs>
    <path data-legend d="M118 1010H906V1372H118Z" fill="url(#legend)"/>
    ${packLogo({ cx: W / 2, top: 186, width: 660, metrics })}
    ${packTitle({ text: src.title, subtitle: pack.subtitle, cx: W / 2, cy: 1206, maxWidth: 780, size: [...src.title].length > 4 ? 128 : 168, palette: TITLE_PALETTES[pack.palette], paletteName: pack.palette, flourish: !!pack.luxe })}
    ${packFooter({ count: src.count, cx: W / 2, cy: 1306, accent: ACCENT[pack.palette], promo: !!pack.promo, palette: TITLE_PALETTES[pack.palette] })}`;
  const printPng = join(tmp, `${pack.id}.png`);
  const typePng = join(tmp, `${pack.id}-type.png`);
  await render(browser, page({ body, w: W, h: H }), W, H, printPng);
  await render(browser, page({ body, w: W, h: H, foil: true }), W, H, typePng);
  console.log("rendered", pack.id);
  if (preview) continue;
  await copyFile(printPng, join(masters, `${pack.id}.png`));
  await webp(printPng, join(shopOut, `${pack.id}.webp`), W, H);
  await webp(printPng, join(shopOut, `${pack.id}-1024.webp`), W, H);
  await webp(printPng, join(shopOut, `${pack.id}-640.webp`), 640, 960);
  await webp(printPng, join(shopOut, `${pack.id}-384.webp`), 384, 576, 88);
  await webp(printPng, join(shopOut, `${pack.id}-128.webp`), 128, 192, 86);
  const maskPng = join(tmp, `${pack.id}-foil.png`);
  let heroPng = "";
  if (pack.luxe) {
    heroPng = join(tmp, `${pack.id}-art.png`);
    await writeFile(heroPng, Buffer.from(src.illustration.slice(src.illustration.indexOf(",") + 1), "base64"));
  }
  await foilMask(printPng, typePng, maskPng, heroPng);
  await webp(maskPng, join(shopOut, `${pack.id}-foil.webp`), 0, 0, 80);
}

if (!only || only === "logo") {
  const w = 800, h = 200;
  const html = page({ body: "", w, h }).replace(/<svg id="sheet"[\s\S]*?<\/svg>/, inlineLogo({ metrics, width: w, height: h }).replace("<svg ", '<svg id="sheet" '));
  const png = join(tmp, "greed-island-logo.png");
  await render(browser, html, w, h, png);
  console.log("rendered logo");
  if (!preview) {
    await copyFile(png, join(masters, "greed-island-logo.png"));
    for (const size of [256, 512, 768]) await webp(png, join(brandOut, `greed-island-${size}.webp`), size, Math.round((size * h) / w));
  }
}
await browser.close();
