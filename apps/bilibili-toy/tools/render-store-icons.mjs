#!/usr/bin/env node
// Optional art tool. The Toy build copies the finished PNGs and never needs a browser.
import { readFileSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const { chromium } = require(process.env.PW_CORE || "playwright-core");
const art = {
  sky: "parallax/025-far",
  die: "parallax/025-mid",
  elena: "intro/attendant",
  print: "shop-v3/full_art",
  foil: "shop-v3/full_art-foil",
};
const sources = Object.fromEntries(Object.entries(art).map(([id, file]) => {
  const url = new URL(`../../../public/art/${file}.webp`, import.meta.url);
  return [id, "data:image/webp;base64," + readFileSync(url).toString("base64")];
}));

const browser = await chromium.launch({ args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader"] });
try {
  const page = await browser.newPage();
  await page.addScriptTag({ path: fileURLToPath(new URL("store-pack-gl.js", import.meta.url)) });
  const icons = await page.evaluate(renderIcons, sources);
  for (const [name, data] of Object.entries(icons)) {
    const png = Buffer.from(data, "base64");
    writeFileSync(new URL(`../store-assets/${name}`, import.meta.url), png);
    console.log(`[store-assets] ${name} · 500×500 · ${png.length} bytes`);
  }
} finally {
  await browser.close();
}

async function renderIcons(sources) {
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
  const icons = {};
  function square(width) {
    return Object.assign(document.createElement("canvas"), { width, height: width });
  }
  const canvas = square(size * scale);
  const ctx = canvas.getContext("2d", { alpha: false });
  ctx.scale(scale, scale);
  ctx.imageSmoothingQuality = "high";
  function save(name) {
    const out = square(size);
    const c = out.getContext("2d", { alpha: false });
    c.imageSmoothingQuality = "high";
    c.drawImage(canvas, 0, 0, size, size);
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
    // Use the background plate without the foreground type or the second die.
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

  // The same tilted ellipse on either side of the die keeps both joins tangent.
  function orbit(front) {
    pose(250, 250, -32, () => {
      const half = (outer, inner, color) => {
        const start = front ? 0 : Math.PI;
        ctx.beginPath();
        ctx.ellipse(0, 0, ...outer, 0, start, start + Math.PI);
        ctx.ellipse(0, 0, ...inner, 0, start + Math.PI, start, true);
        ctx.closePath();
        ctx.fillStyle = color;
        ctx.fill();
      };
      half([264, front ? 138 : 100], [244, front ? 98 : 80], ink);
      half([261, front ? 135 : 97], [247, front ? 101 : 83], "#eb601d");
      half([258, front ? 128 : 94], [247, front ? 101 : 83],
        gradient(ctx.createLinearGradient(-236, 0, 236, 0), ["#ffae19", "#ffe033", "#fff39c", "#ffc71b", "#ff9b16"]));
      half([252, front ? 115 : 89], [247, front ? 101 : 83], "#fffde5");
    });
  }

  function drawDie() {
    const layer = square(size * scale);
    const c = layer.getContext("2d");
    c.scale(scale, scale);
    c.imageSmoothingQuality = "high";
    c.translate(250, 230);
    c.rotate(-0.1);
    c.drawImage(art.die, -242, -305, 495, 712.5);
    c.globalCompositeOperation = "source-atop";
    const light = c.createLinearGradient(-168, -142, 154, 157);
    light.addColorStop(0, "#65edffaf");
    light.addColorStop(0.16, "#5daaff30");
    light.addColorStop(0.48, "#03103800");
    light.addColorStop(0.78, "#500b4104");
    light.addColorStop(1, "#cc468a5c");
    c.fillStyle = light;
    c.fillRect(-270, -270, 540, 540);
    place(layer, 250, 250, 500, 0, 5, 12);

    // Facet reflections traced along the actual vertices of the 025 mid plate.
    path("M57 233 L183 59 L144 197 L177 75Z",
      gradient(ctx.createLinearGradient(80, 218, 182, 61), ["#70fcff00", "#adffff7e", "#fffede"]));
    path("M183 59 L378 98 L258 78Z", "#ffeebc94");
    path("M147 197 L322 112 L255 151Z", "#ffffffa6");
    path("M326 112 L432 214 L359 150Z", "#7db3ff57");
    path("M144 197 L319 316 L255 277Z", "#868beb6b");
    path("M146 197 L127 377 L132 248Z", "#ffffff69");
    path("M145 310 L175 289 L183 252 L194 287 L183 292Z", "#ff8f668b");
    star(144, 197, 13, 6);
    star(183, 59, 8, 11);
  }

  backdrop();
  orbit(false);
  drawDie();
  orbit(true);
  star(81, 92, 29, -9, sun, 8);
  star(115, 55, 9, 8);
  star(435, 358, 23, 8, paper, 6);
  star(409, 391, 9, -4, sun, 3);
  star(72, 422, 15, 12);
  star(428, 93, 16, 7);
  star(451, 72, 5, 7);
  save("icon-500x500.png");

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
  return icons;
}
