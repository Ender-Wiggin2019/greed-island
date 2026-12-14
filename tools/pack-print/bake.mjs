#!/usr/bin/env node
/* Print all v2 wrappers plus the header mark, or --only <pack id>|logo.
 * --preview writes the masters, stamp sheets and lettered proofs to /tmp/gi-pack-print only.
 * Needs Chromium, playwright-core (PW_CHROME / PW_CORE) and cwebp.
 */
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { mkdir, readFile, copyFile, writeFile } from "node:fs/promises";
import { basename, join } from "node:path";
import { fileURLToPath } from "node:url";
import { PACK_ART_IDS } from "../../src/game-rules.js";
import { markArt } from "./lettering.mjs";
import { STEREO_PACK_PLANES } from "../../src/utils/stereo-pack.js";
import { stereoDepth } from "./stereo-depth.mjs";
import { islandPrint, stereoLettering } from "./island-print.mjs";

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

// The shop rail and opening ledger display a small <img> without PackArt.
// Capture the actual lettering pass at rest. Leave the large prints untouched
// so the live foil mask and moving flash are applied exactly once.
async function proofLettering(page, foil, file) {
  for (const sheet of ["tokens.css", "shop-art.css"]) {
    await page.addStyleTag({ path: join(repo, "src/styles", sheet) });
  }
  const mask = "data:image/png;base64," + await readFile(foil, "base64");
  await page.evaluate(async url => {
    const stamp = new Image();
    stamp.src = url;
    await stamp.decode();
    document.body.className = "pack-stage shop-art-v3";
    document.body.style.setProperty("--foil-mask", 'url("' + url + '")');
    const type = document.createElement("span");
    type.className = "packet-lettering";
    document.body.append(type);
    const style = getComputedStyle(type);
    if (style.maskImage === "none" || style.backgroundImage === "none") {
      throw new Error("Missing pack lettering mask or iridescent ink");
    }
    // Hold the animated white glint outside the lettering for an even proof.
    for (const animation of type.getAnimations({ subtree: true })) {
      animation.pause();
      animation.currentTime = 0;
    }
  }, mask);
  await page.screenshot({ path: file, omitBackground: true, timeout: 90000 });
}

async function packSheets(page, id, wrapper) {
  const data = { id, wrapper };
  if (id === "stereo_art") {
    const layers = stereoDepth({
      ocean: await image("originals/stereo-ocean.png"),
      title: stereoLettering(),
      whale: await image("originals/stereo-whale.png"),
    });
    for (const { name, width, height } of STEREO_PACK_PLANES) {
      const file = join(tmp, `stereo_art-${name}.png`);
      await render(page, svg(layers[name], 1024, 1536), file);
      if (!preview) await webp(file, join(out, `stereo_art-${name}.webp`),
        width, height, name === "far" ? 83 : 90);
    }
    data.stereoPlate = STEREO_PACK_PLANES.map(({ name }) => layers[name]).join("");
  } else {
    data.illustration = await image(`originals/${id}.png`);
  }
  const print = join(tmp, id + ".png");
  const foil = join(tmp, id + "-type.png");
  const proof = join(tmp, id + "-lettering.png");
  await render(page, svg(islandPrint({ ...data, foil: true }), 1024, 1536), foil);
  await render(page, svg(islandPrint(data), 1024, 1536), print);
  await proofLettering(page, foil, proof);
  if (!preview) {
    await copyFile(print, join(originals, "prints", id + ".png"));
    for (const [width, q] of [[1024, 90], [640, 90], [384, 88], [128, 86]]) {
      await webp(width === 128 ? proof : print, join(out, `${id}-${width}.webp`), width, width * 1.5, q);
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
