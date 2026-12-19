#!/usr/bin/env node
// Optional art tool. The Toy build copies the finished PNGs and never needs a browser.
import { copyFileSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const { chromium } = require(process.env.PW_CORE || "playwright-core");
const islandOnly = process.argv.includes("--island-only");
const badges = {
  summit: "icon-alt-summit-500x500.png",
  northstar: "icon-alt-northstar-500x500.png",
  breaker: "icon-alt-breaker-500x500.png",
};
const symbolIds = ["book-mark", "book-mark-small", ...Object.keys(badges)];
const brandSource = new URL("../../../assets/v2/brand/island-marks/", import.meta.url);
const brandKit = new URL("../../../dist/bilibili-toy/brand-kit/", import.meta.url);
const scenes = {
  glitter: "shop-v3/foil-glitter",
  book: "book/book-cover",
  groveFar: "parallax/001-far",
  groveNear: "parallax/001-near",
  reefFar: "parallax/002-far",
  reefNear: "parallax/002-near",
};
const promos = {
  sky: "parallax/025-far",
  elena: "intro/attendant",
  print: "shop-v3/full_art",
  foil: "shop-v3/full_art-foil",
};

// Keep the 2D renders independent of the WebGL pack's SwiftShader backend.
// Both CLI modes must produce exactly the same island PNGs.
const { icons, marks } = await renderBatch(scenes, true);
if (!islandOnly) Object.assign(icons, (await renderBatch(promos, false)).icons);
mkdirSync(brandKit, { recursive: true });
for (const id of symbolIds) {
  copyFileSync(new URL(id + ".svg", brandSource), new URL(id + ".svg", brandKit));
}
for (const [name, data] of Object.entries(marks)) {
  writeFileSync(new URL(name, brandKit), Buffer.from(data, "base64"));
}
// Canvas emits RGBA even on opaque backgrounds. Keep the approved pixels exactly
// while fitting the Toy CLI icon limit, including when regenerating alternates.
function encodeStoreIcon(png) {
  if (png.length <= 512 * 1024) return png;
  const convert = (input, args) => execFileSync("ffmpeg", [
    "-v", "error", "-i", "pipe:0", "-frames:v", "1", ...args, "pipe:1",
  ], { input, maxBuffer: 2 * 1024 * 1024 });
  const rgb = convert(png, ["-pix_fmt", "rgb24", "-pred", "mixed", "-compression_level", "9", "-c:v", "png", "-f", "image2pipe"]);
  const pixels = (value) => convert(value, ["-pix_fmt", "rgba", "-f", "rawvideo"]);
  if (rgb.length > 512 * 1024 || !pixels(rgb).equals(pixels(png))) {
    throw new Error("Cannot compress this icon losslessly to 512 KiB");
  }
  return rgb;
}
for (const [name, data] of Object.entries(icons)) {
  const png = encodeStoreIcon(Buffer.from(data, "base64"));
  writeFileSync(new URL(`../store-assets/${name}`, import.meta.url), png);
  console.log(`[store-assets] ${name} · 500×500 · ${png.length} bytes`);
}

async function renderBatch(art, islandPass) {
  const sources = Object.fromEntries(Object.entries(art).map(([id, file]) => {
    const url = new URL(`../../../public/art/${file}.webp`, import.meta.url);
    return [id, "data:image/webp;base64," + readFileSync(url).toString("base64")];
  }));

  if (islandPass) {
    for (const id of symbolIds) {
      const svg = readFileSync(new URL(id + ".svg", brandSource));
      sources[id] = "data:image/svg+xml;base64," + svg.toString("base64");
    }
  }
  const browser = await chromium.launch({
    args: islandPass ? [] : ["--use-angle=swiftshader", "--enable-unsafe-swiftshader"],
  });
  try {
    const page = await browser.newPage();
    const scripts = islandPass
      ? ["store-island-scenes.js", "store-island-mark.js", "store-book-materials.js"]
      : ["store-pack-gl.js"];
    for (const script of scripts) {
      await page.addScriptTag({ path: fileURLToPath(new URL(script, import.meta.url)) });
    }
    return await page.evaluate(renderIcons, { sources, islandPass, badges });
  } finally {
    await browser.close();
  }
}

async function renderIcons({ sources, islandPass, badges }) {
  const art = {};
  await Promise.all(Object.entries(sources).map(async ([id, src]) => {
    const image = new Image();
    image.src = src;
    await image.decode();
    art[id] = image;
  }));

  // All coordinates refer to the 500 px export. Composite at 4× for smooth ink edges.
  const size = 500, scale = 4;
  const ink = "#140e32", paper = "#fffadc", sun = "#ffda30";
  const icons = {}, marks = {};
  function square(width) {
    return Object.assign(document.createElement("canvas"), { width, height: width });
  }
  const canvas = square(size * scale);
  const ctx = canvas.getContext("2d", { alpha: false });
  ctx.scale(scale, scale);
  ctx.imageSmoothingQuality = "high";
  function save(name, { twoPass = false, paperGrain = false } = {}) {
    const out = square(size);
    const c = out.getContext("2d", { alpha: false });
    if (twoPass) {
      // Two 2:1 passes sample all sixteen subpixels, including on bilinear GPU backends.
      const half = square(size * 2);
      half.getContext("2d", { alpha: false }).drawImage(canvas, 0, 0, half.width, half.height);
      c.drawImage(half, 0, 0, size, size);
    } else {
      c.imageSmoothingQuality = "high";
      c.drawImage(canvas, 0, 0, size, size);
    }
    if (paperGrain) window.addPaperGrain(out);
    icons[name] = out.toDataURL("image/png").split(",")[1];
  }
  function pose(x, y, degrees, draw) {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(degrees * Math.PI / 180);
    draw();
    ctx.restore();
  }
  function place(image, x, y, width, degrees = 0, dx = 0, dy = 0) {
    const height = width * image.height / image.width;
    pose(x, y, degrees, () => {
      if (dx || dy) {
        ctx.shadowColor = "#190f39c4";
        ctx.shadowOffsetX = dx * scale;
        ctx.shadowOffsetY = dy * scale;
      }
      ctx.drawImage(image, -width / 2, -height / 2, width, height);
    });
  }
  function path(d, color, stroke = 0) {
    const shape = new Path2D(d);
    if (stroke) {
      ctx.lineJoin = "round";
      ctx.lineWidth = stroke;
      ctx.strokeStyle = ink;
      ctx.stroke(shape);
    }
    ctx.fillStyle = color;
    ctx.fill(shape);
  }
  function star(x, y, r, angle, color = paper, stroke = 0) {
    pose(x, y, angle, () => {
      ctx.scale(r, r * 1.14);
      path("M0 -1 Q.098 -.1 1 0 Q.098 .09 0 1 Q-.098 .09 -1 0 Q-.098 -.1 0 -1Z", color, stroke / r);
    });
  }
  function gradient(g, colors) {
    colors.forEach((color, i) => g.addColorStop(i / (colors.length - 1), color));
    return g;
  }
  function backdrop(warm = false) {
    // The pack variant borrows the blue radial print from card 025.
    if (!warm) place(art.sky, 250, 288, 563);
    const colors = warm ? ["#fff9c6", "#ffed54", "#ffbb1e", "#ff6243"]
                        : ["#fffde4", "#43fbff", "#066eef6a", "#301363e3"];
    ctx.fillStyle = gradient(ctx.createRadialGradient(246, 226, 0, 246, 226, 355), colors);
    ctx.fillRect(0, 0, size, size);
    const ray = warm ? 39 : 15;
    for (let i = 0; i < 16; i++) {
      pose(248, 250, 7 + i * 22.5, () => {
        path(`M0 0 L550 ${ray} V-${ray}Z`, warm ? "#fff9bf7d" : "#86ffff44");
      });
    }
    // Let the screen dots fade out towards the centre of the print.
    ctx.fillStyle = warm ? "#e641223d" : "#070d652a";
    ctx.beginPath();
    for (let row = 0; row < 60; row++) {
      for (let col = 0; col < 51; col++) {
        const x = col * 10 + (row % 2) * 5, y = row * 8.66;
        const r = Math.min(3.3, (Math.hypot(x - 250, y - 240) - 175) / 39);
        if (r <= 0) continue;
        ctx.moveTo(x + r, y);
        ctx.arc(x, y, r, 0, 2 * Math.PI);
      }
    }
    ctx.fill();
  }

  if (islandPass) {
    // Keep the symbol independent from the material printed behind it.
    for (const id of ["book-mark", ...Object.keys(badges)]) {
      for (const width of [32, 96, 180, 512, 1024]) {
        const mark = square(width);
        const brush = mark.getContext("2d");
        brush.imageSmoothingQuality = "high";
        const symbol = id === "book-mark" && width < 128 ? art["book-mark-small"] : art[id];
        brush.drawImage(symbol, 0, 0, width, width);
        marks[id + "-" + width + ".png"] = mark.toDataURL("image/png").split(",")[1];
      }
    }
    for (const [style, name] of [
      ["pop", "icon-500x500.png"],
      ["foil", "icon-alt-foil-500x500.png"],
      ["cloth", "icon-alt-cloth-500x500.png"],
    ]) {
      ctx.save();
      window.drawBookMaterial(ctx, style, art.glitter);
      ctx.drawImage(art["book-mark"], 0, 0, size, size);
      ctx.restore();
      save(name, { twoPass: true, paperGrain: true });
    }
    for (const [id, name] of Object.entries(badges)) {
      ctx.save();
      window.drawIslandBadge(ctx, art[id]);
      ctx.restore();
      save(name, { twoPass: true, paperGrain: true });
    }
    for (const [variant, name] of [
      ["album", "icon-alt-album-500x500.png"],
      ["grove", "icon-alt-grove-500x500.png"],
      ["reef", "icon-alt-reef-500x500.png"],
    ]) {
      ctx.save();
      window.drawIslandScene(ctx, art, variant);
      ctx.restore();
      save(name, { twoPass: true, paperGrain: true });
    }
    for (const [variant, name] of [
      ["island", "icon-alt-sky-500x500.png"],
      ["night", "icon-alt-night-500x500.png"],
      ["sunset", "icon-alt-sunset-500x500.png"],
    ]) {
      ctx.save();
      window.drawIslandMark(ctx, variant, pose, gradient);
      ctx.restore();
      save(name, { twoPass: true });
    }
    return { icons, marks };
  }

  backdrop(true);
  place(art.elena, 239, 391, 712, -2, 6, 10);
  star(439, 111, 29, 9, paper, 7);
  star(462, 157, 10, -10, paper, 3);
  star(72, 56, 16, -6, paper, 4);
  star(46, 87, 6, 5);
  save("icon-alt-elena-500x500.png");

  backdrop();
  const pack = window.createFoilPack(art.print, art.foil);
  place(pack(false), 250, 269, 402, -11, 6, 9);
  place(pack(true), 219, 243, 406, -8, 4, 6);
  pose(226, 91, -11, () => {
    path("M-186 0 Q-55 -17 185 -2 Q88 -1 -162 6Z", "#ffe343");
    path("M-165 -2 L167 -3 L-132 3Z", "#fffdeb");
    star(-121, -3, 29, 19);
    star(-98, -17, 7, 14);
    star(113, -2, 13, -4);
  });
  star(66, 170, 20, -8, paper, 4);
  star(43, 205, 7, 7);
  star(434, 301, 24, 8, paper, 6);
  star(453, 261, 9, 8, sun, 3);
  star(108, 382, 17, 3, sun, 4);
  star(413, 103, 13, 7, paper, 3);
  save("icon-alt-pack-500x500.png");
  return { icons, marks };
}
