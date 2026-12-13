#!/usr/bin/env node
/* Print all v2 wrappers plus the header mark, or --only <pack id>|logo.
 * --preview writes the 2x masters and stamp sheets to /tmp/gi-pack-print only.
 * Needs Chromium, playwright-core (PW_CHROME / PW_CORE) and cwebp.
 */
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { mkdir, readFile, copyFile, writeFile } from "node:fs/promises";
import { basename, join } from "node:path";
import { fileURLToPath } from "node:url";
import { PACK_ART_IDS } from "../../src/game-rules.js";
import { markArt } from "./lettering.mjs";
import { islandPrint } from "./island-print.mjs";

const run = promisify(execFile);
const repo = fileURLToPath(new URL("../../", import.meta.url));
const originals = join(repo, "assets/v2/packs");
const brand = join(repo, "assets/v2/brand");
const out = join(repo, "public/art/shop-v3");
const tmp = "/tmp/gi-pack-print";
const args = process.argv.slice(2);
const preview = args.includes("--preview");
const only = args.includes("--only") ? args[args.indexOf("--only") + 1] : null;
if (only !== null && only !== "logo" && !PACK_ART_IDS.includes(only)) {
  throw new Error("Expected a pack ID or logo after --only");
}

const { chromium } = await import(process.env.PW_CORE || "playwright-core");
const chrome = process.env.PW_CHROME ||
  `${process.env.HOME}/Library/Caches/ms-playwright/chromium-1208/chrome-mac-arm64/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing`;
const image = async file => "data:image/png;base64," + (await readFile(join(originals, file))).toString("base64");
const font = await readFile(new URL("fonts/SmileySans-Oblique.woff2", import.meta.url), "base64");

function svg(body, width, height) {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">${body}</svg>`;
}

async function render(page, artwork, file) {
  await page.setContent(`<!doctype html><meta charset="utf-8">
    <style>@font-face{font-family:'GI Display';src:url(data:font/woff2;base64,${font}) format('woff2')}
    html,body{margin:0;background:transparent}svg{display:block}</style>${artwork}`);
  await page.evaluate(async () => {
    await document.fonts.ready;
    await Promise.all(Array.from(document.querySelectorAll("image"), el => el.decode()));
  });
  await page.screenshot({ path: file, omitBackground: true, timeout: 90000 });
}

async function webp(src, dst, width, height, quality = 90) {
  const staging = join(tmp, basename(dst));
  await run("cwebp", ["-quiet", "-q", String(quality), "-alpha_q", "100", "-m", "6",
    "-resize", String(width), String(height), src, "-o", staging]);
  await copyFile(staging, dst);
}

async function packSheets(page, id, wrapper) {
  const data = { id, wrapper, illustration: await image(`originals/${id}.png`) };
  const print = join(tmp, id + ".png");
  const foil = join(tmp, id + "-type.png");
  await render(page, svg(islandPrint(data), 1024, 1536), print);
  await render(page, svg(islandPrint({ ...data, foil: true }), 1024, 1536), foil);
  if (!preview) {
    await copyFile(print, join(originals, "prints", id + ".png"));
    for (const [width, q] of [[1024, 90], [640, 90], [384, 88], [128, 86]]) {
      await webp(print, join(out, `${id}-${width}.webp`), width, width * 1.5, q);
    }
    await copyFile(join(out, id + "-1024.webp"), join(out, id + ".webp"));
    await webp(foil, join(out, id + "-foil.webp"), 640, 960, 80);
  }
  console.log("rendered", id);
}

async function header(page) {
  await page.setViewportSize({ width: 800, height: 200 });
  const art = svg(`<g transform="translate(400 100)">${markArt(775, true)}</g>`, 800, 200);
  const file = join(tmp, "greed-island-logo.png");
  await render(page, art, file);
  if (!preview) {
    await copyFile(file, join(brand, "island-lettering.png"));
    await writeFile(join(brand, "island-lettering.svg"), art + "\n");
    for (const width of [256, 512, 768]) {
      await webp(file, join(repo, `public/art/brand/greed-island-${width}.webp`), width, width / 4);
    }
  }
  console.log("rendered logo");
}

await mkdir(tmp, { recursive: true });
const browser = await chromium.launch({ executablePath: chrome, headless: true, timeout: 90000 });
try {
  const page = await browser.newPage({ viewport: { width: 1024, height: 1536 }, deviceScaleFactor: 2 });
  page.setDefaultTimeout(90000);
  if (only !== "logo") {
    if (!preview) await mkdir(join(originals, "prints"), { recursive: true });
    const wrapper = await image("wrapper.png");
    for (const id of only ? [only] : PACK_ART_IDS) await packSheets(page, id, wrapper);
  }
  if (!only || only === "logo") await header(page);
} finally {
  await browser.close();
}
