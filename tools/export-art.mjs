import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { mkdir, readdir, stat, rename } from "node:fs/promises";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
const run = promisify(execFile);
const root = fileURLToPath(new URL("../public/art/", import.meta.url));
const originals = join(root, "island"),
  previews = join(root, "island-thumbs"),
  displays = join(root, "island-display");
await mkdir(previews, { recursive: true });
await mkdir(displays, { recursive: true });
const pending = (await readdir(originals)).filter((n) => n.endsWith(".webp"));
let exported = 0;
async function convert() {
  while (pending.length) {
    const name = pending.pop(),
      src = join(originals, name),
      dst = join(previews, name),
      display = join(displays, name);
    const sourceInfo = await stat(src);
    const dims = await run("webpinfo", ["-summary", src]);
    const w = Number(dims.stdout.match(/Width:\s*(\d+)/)?.[1]);
    const h = Number(dims.stdout.match(/Height:\s*(\d+)/)?.[1]);
    if (!w || !h) throw new Error("Invalid WebP: " + name);
    const full = name.endsWith("-full.webp");
    const aspect = full ? 2048 / 2947 : 4 / 3;
    const changeSize = full
      ? w !== 2048 || h !== 2947
      : Math.abs(w / h - aspect) > 0.001;
    const thumbnailFresh = !changeSize && (await stat(dst).catch(() => null))?.mtimeMs >= sourceInfo.mtimeMs;
    if (changeSize) {
      const cw = Math.min(w, Math.round(h * aspect)),
        ch = Math.min(h, Math.round(w / aspect));
      const crop = [
        Math.floor((w - cw) / 2),
        Math.floor((h - ch) / 2),
        cw,
        ch,
      ].map(String);
      await run("cwebp", [
        "-quiet",
        "-q",
        "92",
        "-sharp_yuv",
        "-crop",
        ...crop,
        ...(full ? ["-resize", "2048", "2947"] : []),
        src,
        "-o",
        src + ".tmp",
      ]);
      await rename(src + ".tmp", src);
    }
    if (!thumbnailFresh) {
      await run("cwebp", [
        "-quiet",
        "-q",
        "79",
        "-sharp_yuv",
        "-resize",
        "352",
        "0",
        src,
        "-o",
        dst + ".tmp",
      ]);
      await rename(dst + ".tmp", dst);
    }

    // 704 px is a practical 2x raster for the largest mobile/detail card
    // layouts. It is intentionally separate from the 352 px catalogue thumb
    // and from the source masters used for future exports.
    if (!changeSize && (await stat(display).catch(() => null))?.mtimeMs >= sourceInfo.mtimeMs)
      continue;
    await run("cwebp", [
      "-quiet",
      "-q",
      "82",
      "-m",
      "6",
      "-sharp_yuv",
      "-resize",
      "704",
      "0",
      src,
      "-o",
      display + ".tmp",
    ]);
    await rename(display + ".tmp", display);
    exported++;
  }
}
await Promise.all(Array.from({ length: 4 }, convert));
console.log(exported + " catalogue image derivative sets exported.");
