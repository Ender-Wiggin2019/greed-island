#!/usr/bin/env node
/* Greed Island · Book! app icon — vector source and every raster derived from it.
 *
 *   node tools/app-icon/build.mjs            # write SVGs + PNGs into public/art/brand/
 *   node tools/app-icon/build.mjs --preview  # PNGs to /tmp/gi-app-icon only
 *
 * The mark is the closed card binder from Book! (BookArt.jsx): crimson board,
 * ring-binder spine, two cards being slipped in, and the island compass (the
 * same four-arrow ring as the old island-mark) on the cover. Island Pop style:
 * flat colour blocks, sunburst rays, four-point sparkles, hard ink shadows,
 * risograph grain on the ground.
 *
 * Outputs (public/art/brand/):
 *   app-icon.svg                 "any"      rounded tile, transparent corners
 *   app-icon-{192,512}.png
 *   app-icon-maskable.svg        "maskable" full bleed, art inside the 80% safe circle
 *   app-icon-maskable-{192,512}.png
 *   apple-touch-icon.png         180, full bleed & opaque (iOS rounds it itself)
 *   favicon.svg / favicon-32.png simplified, heavier strokes for tab size
 *
 * Needs a Chromium (the Playwright headless shell in ~/Library/Caches/ms-playwright
 * or PW_CHROME=/path/to/chrome) and python3 with Pillow.
 */
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readdirSync, writeFileSync, copyFileSync } from "node:fs";
import { homedir } from "node:os";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { C, f, spark, rays, compass } from "./mark.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const OUT = path.join(ROOT, "public/art/brand");
const TMP = "/tmp/gi-app-icon";
const preview = process.argv.includes("--preview");


/* ---------------------------------------------------------------------------
 * The binder, in its own space: board 0..420 x 0..520.
 * Bounding box incl. cards/rings/pages/shadow ≈ x -34..466, y -128..546.
 * ------------------------------------------------------------------------- */
export const BOOK_BOX = { x: -34, y: -128, w: 500, h: 674 };

function card({ x, y, rot, face, edge, accent, simple }) {
  const w = 176;
  const h = 246;
  const sw = simple ? 11 : 8;
  return `
    <g transform="translate(${x} ${y}) rotate(${rot})">
      <rect x="${-w / 2 + 8}" y="10" width="${w}" height="${h}" rx="16" fill="${C.ink}" opacity="0.55"/>
      <rect x="${-w / 2}" y="0" width="${w}" height="${h}" rx="16" fill="${edge}" stroke="${C.ink}" stroke-width="${sw}"/>
      <rect x="${-w / 2 + 16}" y="16" width="${w - 32}" height="${h - 32}" rx="8" fill="${face}"/>
      ${simple ? "" : `<path d="${rays(0, 86, 160, 16, -Math.PI / 2)}" fill="${accent}" opacity="0.45" clip-path="url(#cardclip)" transform="translate(0 0)"/>`}
      <path d="${spark(0, 82, simple ? 40 : 44, 0.24)}" fill="${C.cream}" stroke="${C.ink}" stroke-width="${simple ? 7 : 5}" stroke-linejoin="round"/>
      ${simple ? "" : `<path d="${spark(-42, 34, 12)}" fill="${C.cream}" opacity="0.9"/><path d="M${-w / 2 + 12} 60L${-w / 2 + 60} 12" stroke="#fff" stroke-width="10" stroke-linecap="round" opacity="0.35"/>`}
    </g>`;
}

function book({ id, simple = false }) {
  const sw = simple ? 14 : 10;
  const board = `M28 0H392A28 28 0 0 1 420 28V492A28 28 0 0 1 392 520H28A28 28 0 0 1 0 492V28A28 28 0 0 1 28 0Z`;
  const rings = [118, 260, 402]
    .map(
      (y) => `
      <g transform="translate(-34 ${y - 18})">
        <rect x="0" y="6" width="${simple ? 74 : 70}" height="36" rx="18" fill="${C.ink}"/>
        <rect x="0" y="0" width="${simple ? 74 : 70}" height="36" rx="18" fill="${C.sun}" stroke="${C.ink}" stroke-width="${simple ? 10 : 7}"/>
        ${simple ? "" : `<rect x="16" y="12" width="40" height="12" rx="6" fill="${C.night900}"/><path d="M12 9H30" stroke="${C.sunHi}" stroke-width="5" stroke-linecap="round"/>`}
      </g>`,
    )
    .join("");
  return `
    <defs>
      <clipPath id="${id}-board"><path d="${board}"/></clipPath>
      <clipPath id="cardclip"><rect x="-72" y="16" width="144" height="214" rx="8"/></clipPath>
      <linearGradient id="${id}-gloss" x1="0" y1="0" x2="1" y2="1">
        <stop offset="0" stop-color="#fff" stop-opacity="0.22"/>
        <stop offset="0.45" stop-color="#fff" stop-opacity="0"/>
      </linearGradient>
    </defs>
    <!-- cards being slipped into the binder -->
    ${card({ x: 150, y: -112, rot: -13, face: C.sea, edge: C.paper, accent: C.seaHi, simple })}
    ${card({ x: 292, y: -96, rot: 11, face: C.sun, edge: C.paper, accent: C.sunHi, simple })}
    <!-- hard drop shadow -->
    <path d="${board}" fill="${C.night950}" opacity="0.75" transform="translate(20 26)"/>
    <!-- page block -->
    <rect x="384" y="14" width="${simple ? 56 : 52}" height="492" rx="14" fill="${C.paper2}" stroke="${C.ink}" stroke-width="${sw}"/>
    ${simple ? "" : `<path d="M414 36V484M426 36V484" stroke="${C.paper3}" stroke-width="4"/>`}
    <!-- board -->
    <path d="${board}" fill="${C.coralDeep}"/>
    <g clip-path="url(#${id}-board)">
      ${simple ? "" : `<path d="${rays(250, 236, 620, 28, -Math.PI / 2)}" fill="${C.coral}" opacity="0.5"/>
      <circle cx="372" cy="470" r="34" fill="${C.coralHi}" opacity="0.35"/>
      <circle cx="330" cy="494" r="12" fill="${C.coralHi}" opacity="0.35"/>`}
      <!-- spine band -->
      <rect x="0" y="0" width="74" height="520" fill="${C.pinkDeep}"/>
      <path d="M74 0V520" stroke="${C.ink}" stroke-width="${sw * 0.8}"/>
      ${simple ? "" : `<path d="M86 0V520" stroke="${C.coralHi}" stroke-width="5" opacity="0.55"/>`}
      <!-- corner guards -->
      <path d="M332 0H420V88Z" fill="${C.sun}" stroke="${C.ink}" stroke-width="${sw}" stroke-linejoin="round"/>
      <path d="M332 520H420V432Z" fill="${C.sun}" stroke="${C.ink}" stroke-width="${sw}" stroke-linejoin="round"/>
      ${simple ? "" : `<path d="M350 6H414V68" fill="none" stroke="${C.sunHi}" stroke-width="6" stroke-linecap="round" stroke-linejoin="round"/>
      <circle cx="394" cy="26" r="7" fill="${C.ink}"/><circle cx="394" cy="494" r="7" fill="${C.ink}"/>`}
      <!-- gloss -->
      ${simple ? "" : `<path d="${board}" fill="url(#${id}-gloss)"/>
      <path d="M74 150L210 0H262L74 206Z" fill="#fff" opacity="0.1"/>`}
    </g>
    ${simple ? "" : `<!-- inner frame -->
    <rect x="104" y="34" width="284" height="452" rx="16" fill="none" stroke="${C.sun}" stroke-width="7"/>
    <rect x="118" y="48" width="256" height="424" rx="10" fill="none" stroke="${C.sun}" stroke-width="3" stroke-dasharray="6 10" opacity="0.8"/>`}
    <path d="${board}" fill="none" stroke="${C.ink}" stroke-width="${sw}" stroke-linejoin="round"/>
    <!-- binder rings through the spine -->
    ${rings}
    <!-- compass emblem -->
    <g transform="translate(246 ${simple ? 260 : 236}) scale(${simple ? 0.98 : 0.96})">${compass({ id, simple })}</g>
    ${simple ? "" : `<!-- title plate -->
    <g transform="translate(246 430)">
      <path d="M-104 -24H104L90 0L104 24H-104L-90 0Z" fill="${C.ink}" transform="translate(0 8)"/>
      <path d="M-104 -24H104L90 0L104 24H-104L-90 0Z" fill="${C.sun}" stroke="${C.ink}" stroke-width="7" stroke-linejoin="round"/>
      <path d="M-84 -12H84" stroke="${C.sunHi}" stroke-width="6" stroke-linecap="round"/>
      <path d="${spark(-46, 2, 13)}${spark(0, 2, 15)}${spark(46, 2, 13)}" fill="${C.coralDeep}" stroke="${C.ink}" stroke-width="3.5" stroke-linejoin="round"/>
    </g>`}
    <!-- clasp strap -->
    <g transform="translate(398 208)">
      <rect x="0" y="0" width="${simple ? 64 : 62}" height="64" rx="12" fill="${C.pinkDeep}" stroke="${C.ink}" stroke-width="${sw}"/>
      <circle cx="34" cy="32" r="15" fill="${C.sun}" stroke="${C.ink}" stroke-width="${simple ? 9 : 6}"/>
      ${simple ? "" : `<circle cx="29" cy="27" r="5" fill="${C.sunHi}"/>`}
    </g>`;
}

/* ---------------------------------------------------------------------------
 * Ground: violet night, sunburst, glow, sparkles, bubbles, risograph grain.
 * ------------------------------------------------------------------------- */
function ground({ id, simple = false }) {
  return `
    <defs>
      <radialGradient id="${id}-sky" cx="512" cy="440" r="760" gradientUnits="userSpaceOnUse">
        <stop offset="0" stop-color="${C.night400}"/>
        <stop offset="0.42" stop-color="${C.night600}"/>
        <stop offset="1" stop-color="${C.night950}"/>
      </radialGradient>
      <radialGradient id="${id}-glow" cx="512" cy="470" r="380" gradientUnits="userSpaceOnUse">
        <stop offset="0" stop-color="${C.sunHi}" stop-opacity="0.45"/>
        <stop offset="0.55" stop-color="${C.sun}" stop-opacity="0.12"/>
        <stop offset="1" stop-color="${C.sun}" stop-opacity="0"/>
      </radialGradient>
      ${simple ? "" : `<filter id="${id}-grain" x="0" y="0" width="100%" height="100%">
        <feTurbulence type="fractalNoise" baseFrequency="0.72" numOctaves="2" seed="7" stitchTiles="stitch"/>
        <feColorMatrix type="matrix" values="0 0 0 0 1  0 0 0 0 1  0 0 0 0 1  2.4 0 0 0 -1.35"/>
      </filter>
      <filter id="${id}-grain-dark" x="0" y="0" width="100%" height="100%">
        <feTurbulence type="fractalNoise" baseFrequency="0.6" numOctaves="2" seed="19" stitchTiles="stitch"/>
        <feColorMatrix type="matrix" values="0 0 0 0 0.07  0 0 0 0 0.05  0 0 0 0 0.2  2.4 0 0 0 -1.35"/>
      </filter>`}
    </defs>
    <rect width="1024" height="1024" fill="url(#${id}-sky)"/>
    <path d="${rays(512, 470, 1000, 32, -Math.PI / 2)}" fill="${C.night400}" opacity="${simple ? 0.3 : 0.32}"/>
    <circle cx="512" cy="470" r="380" fill="url(#${id}-glow)"/>
    ${simple ? "" : `
    <circle cx="150" cy="842" r="58" fill="${C.night500}" opacity="0.7"/>
    <circle cx="232" cy="914" r="22" fill="${C.night500}" opacity="0.7"/>
    <circle cx="92" cy="726" r="14" fill="${C.night500}" opacity="0.7"/>
    <circle cx="890" cy="170" r="40" fill="${C.night500}" opacity="0.55"/>
    <circle cx="944" cy="250" r="14" fill="${C.night500}" opacity="0.55"/>
    <path d="${spark(180, 214, 46)}" fill="${C.sunHi}" stroke="${C.ink}" stroke-width="6" stroke-linejoin="round"/>
    <path d="${spark(258, 136, 16)}" fill="${C.cream}"/>
    <path d="${spark(870, 760, 38)}" fill="${C.seaHi}" stroke="${C.ink}" stroke-width="6" stroke-linejoin="round"/>
    <path d="${spark(810, 870, 13)}" fill="${C.cream}"/>
    <path d="${spark(886, 420, 11)}" fill="${C.cream}" opacity="0.8"/>
    <path d="${spark(120, 520, 10)}" fill="${C.cream}" opacity="0.8"/>`}`;
}

function grain(id) {
  return `
    <rect width="1024" height="1024" filter="url(#${id}-grain)" opacity="0.16"/>
    <rect width="1024" height="1024" filter="url(#${id}-grain-dark)" opacity="0.22"/>`;
}

/** Place the book box centred on (cx, cy) at `scale`. */
function placeBook({ id, cx, cy, scale, simple }) {
  const bx = BOOK_BOX.x + BOOK_BOX.w / 2;
  const by = BOOK_BOX.y + BOOK_BOX.h / 2;
  return `<g transform="translate(${f(cx - bx * scale)} ${f(cy - by * scale)}) scale(${scale})">${book({ id, simple })}</g>`;
}

const svg = (body, size = 1024) =>
  `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 1024 1024">${body}</svg>\n`;

/** Rounded tile for "any" icons (transparent corners), with a bevelled rim. */
function anyIcon() {
  const id = "gia";
  const tile = `M232 32H792A200 200 0 0 1 992 232V792A200 200 0 0 1 792 992H232A200 200 0 0 1 32 792V232A200 200 0 0 1 232 32Z`;
  return svg(`
  <title>贪婪之岛 Book!</title>
  <defs>
    <clipPath id="${id}-tile"><path d="${tile}"/></clipPath>
    <linearGradient id="${id}-rim" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#fff" stop-opacity="0.38"/>
      <stop offset="0.5" stop-color="#fff" stop-opacity="0.06"/>
      <stop offset="1" stop-color="#000" stop-opacity="0.25"/>
    </linearGradient>
  </defs>
  <g clip-path="url(#${id}-tile)">
    ${ground({ id })}
    ${placeBook({ id, cx: 516, cy: 530, scale: 1.04 })}
    ${grain(id)}
  </g>
  <path d="${tile}" fill="none" stroke="url(#${id}-rim)" stroke-width="10" transform="translate(0 0)"/>
  <path d="${tile}" fill="none" stroke="${C.ink}" stroke-opacity="0.5" stroke-width="3"/>`);
}

/** Full-bleed square; everything that matters sits inside the 40%-radius safe circle. */
function maskableIcon() {
  const id = "gim";
  return svg(`
  <title>贪婪之岛 Book!</title>
  ${ground({ id })}
  ${placeBook({ id, cx: 516, cy: 532, scale: 0.9 })}
  ${grain(id)}`);
}

/** iOS home screen: full bleed and opaque, the book a little larger than maskable. */
function appleIcon() {
  const id = "gip";
  return svg(`
  ${ground({ id })}
  ${placeBook({ id, cx: 516, cy: 532, scale: 1.0 })}
  ${grain(id)}`);
}

/** Browser tab: no grain or hairlines, chunkier keylines. */
function favicon() {
  const id = "gif";
  const tile = `M180 0H844A180 180 0 0 1 1024 180V844A180 180 0 0 1 844 1024H180A180 180 0 0 1 0 844V180A180 180 0 0 1 180 0Z`;
  return svg(`
  <title>贪婪之岛 Book!</title>
  <defs><clipPath id="${id}-tile"><path d="${tile}"/></clipPath></defs>
  <g clip-path="url(#${id}-tile)">
    ${ground({ id, simple: true })}
    ${placeBook({ id, cx: 506, cy: 530, scale: 1.32, simple: true })}
  </g>`);
}

/* ---------------------------------------------------------------------------
 * Rasterise
 * ------------------------------------------------------------------------- */
function findChrome() {
  if (process.env.PW_CHROME) return process.env.PW_CHROME;
  const cache = path.join(homedir(), "Library/Caches/ms-playwright");
  if (existsSync(cache)) {
    const shells = readdirSync(cache).filter((d) => d.startsWith("chromium_headless_shell-")).sort().reverse();
    for (const d of shells) {
      for (const sub of readdirSync(path.join(cache, d))) {
        const bin = path.join(cache, d, sub, "chrome-headless-shell");
        if (existsSync(bin)) return bin;
      }
    }
  }
  throw new Error("No Chromium found: set PW_CHROME=/path/to/chrome-headless-shell");
}

function rasterise(chrome, svgFile, size, out) {
  const html = path.join(TMP, `${path.basename(out)}.html`);
  writeFileSync(
    html,
    `<!doctype html><html><head><style>html,body{margin:0;background:transparent;overflow:hidden}img{display:block;width:${size}px;height:${size}px}</style></head><body><img src="${pathToFileURL(svgFile).href}"></body></html>`,
  );
  execFileSync(chrome, [
    "--headless",
    "--disable-gpu",
    "--hide-scrollbars",
    "--force-device-scale-factor=1",
    "--default-background-color=00000000",
    `--window-size=${size},${size}`,
    `--screenshot=${out}`,
    pathToFileURL(html).href,
  ], { stdio: "pipe" });
}

mkdirSync(TMP, { recursive: true });
const svgs = {
  "app-icon.svg": anyIcon(),
  "app-icon-maskable.svg": maskableIcon(),
  "apple-touch-icon.svg": appleIcon(),
  "favicon.svg": favicon(),
};
for (const [name, text] of Object.entries(svgs)) writeFileSync(path.join(TMP, name), text);

const chrome = findChrome();
const rasters = [
  ["app-icon.svg", 192, "app-icon-192.png"],
  ["app-icon.svg", 512, "app-icon-512.png"],
  ["app-icon-maskable.svg", 192, "app-icon-maskable-192.png"],
  ["app-icon-maskable.svg", 512, "app-icon-maskable-512.png"],
  ["apple-touch-icon.svg", 180, "apple-touch-icon.png"],
  ["favicon.svg", 32, "favicon-32.png"],
];
for (const [src, size, name] of rasters) {
  rasterise(chrome, path.join(TMP, src), size, path.join(TMP, name));
  console.log("rendered", name);
}
// The grain makes truecolour PNGs ~400 KB; a dithered 256-colour palette is
// visually identical at icon size and ~6x smaller.
execFileSync("python3", ["-c", `
import sys
from PIL import Image
for p in sys.argv[1:]:
    Image.open(p).convert("RGBA").quantize(colors=256, method=Image.Quantize.FASTOCTREE, dither=Image.Dither.FLOYDSTEINBERG).save(p, optimize=True)
`, ...rasters.map((r) => path.join(TMP, r[2]))]);

if (!preview) {
  // apple-touch-icon.svg is only a raster source; the rest ship as-is.
  for (const name of ["app-icon.svg", "app-icon-maskable.svg", "favicon.svg", ...rasters.map((r) => r[2])]) {
    copyFileSync(path.join(TMP, name), path.join(OUT, name));
  }
  console.log("wrote", path.relative(ROOT, OUT));
}
