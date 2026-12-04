import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { copyFile, mkdir, readdir, rename, stat } from "node:fs/promises";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const run = promisify(execFile);
const root = fileURLToPath(new URL("../public/art/", import.meta.url));
const originals = join(root, "island"),
  previews = join(root, "island-thumbs"),
  displays = join(root, "island-display");

export const THUMB_WIDTH = 600;
export const DISPLAY_WIDTH = 1024;
const force = process.argv.includes("--force");

await mkdir(previews, { recursive: true });
await mkdir(displays, { recursive: true });
const pending = (await readdir(originals)).filter((n) => n.endsWith(".webp"));
let exportedThumbs = 0;
let exportedDisplays = 0;

async function readWidth(filePath) {
  try {
    const dims = await run("webpinfo", ["-summary", filePath]);
    return Number(dims.stdout.match(/Width:\s*(\d+)/)?.[1]) || 0;
  } catch {
    return 0;
  }
}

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
        "94",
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

    const thumbStat = await stat(dst).catch(() => null);
    const thumbFresh =
      !force &&
      !changeSize &&
      thumbStat &&
      thumbStat.mtimeMs >= sourceInfo.mtimeMs &&
      (await readWidth(dst)) === THUMB_WIDTH;

    if (!thumbFresh) {
      await run("cwebp", [
        "-quiet",
        "-q",
        "90",
        "-m",
        "5",
        "-sharp_yuv",
        "-resize",
        String(THUMB_WIDTH),
        "0",
        src,
        "-o",
        dst + ".tmp",
      ]);
      await rename(dst + ".tmp", dst);
      exportedThumbs += 1;
    }

    // High-clarity 1024 px display derivative (copies 1024 px normal masters
    // directly with zero generation loss; crisp q=93 sharp_yuv for larger/full art).
    const displayStat = await stat(display).catch(() => null);
    const displayFresh =
      !force &&
      !changeSize &&
      displayStat &&
      displayStat.mtimeMs >= sourceInfo.mtimeMs &&
      (await readWidth(display)) === DISPLAY_WIDTH;

    if (!displayFresh) {
      if (!changeSize && !full && w === DISPLAY_WIDTH) {
        await copyFile(src, display + ".tmp");
      } else {
        await run("cwebp", [
          "-quiet",
          "-q",
          "93",
          "-m",
          "6",
          "-sharp_yuv",
          "-resize",
          String(DISPLAY_WIDTH),
          "0",
          src,
          "-o",
          display + ".tmp",
        ]);
      }
      await rename(display + ".tmp", display);
      exportedDisplays += 1;
    }
  }
}

await Promise.all(Array.from({ length: 8 }, convert));
console.log(
  `Exported ${exportedThumbs} high-clarity thumbnails (${THUMB_WIDTH}px) and ${exportedDisplays} display images (${DISPLAY_WIDTH}px).`,
);
