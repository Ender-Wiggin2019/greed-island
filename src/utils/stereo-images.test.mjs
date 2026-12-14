import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { PARALLAX_CARD_ASSETS } from "./parallax-cards.ts";
import { PACK_FACE, STEREO_PACK_PLANES } from "./stereo-pack.js";
import { preferCompactPlanes, stereoImageUrls } from "./stereo-images.js";

function checkWebp(url, width, height, alpha = false) {
  const data = readFileSync(new URL("../../public" + url, import.meta.url));
  assert.equal(data.toString("ascii", 0, 4), "RIFF", url);
  assert.equal(data.readUInt32LE(4) + 8, data.length, url);
  assert.equal(data.toString("ascii", 8, 12), "WEBP", url);
  const format = data.toString("ascii", 12, 16);
  if (format === "VP8X") {
    assert.deepEqual([data.readUIntLE(24, 3) + 1, data.readUIntLE(27, 3) + 1], [width, height], url);
    if (alpha) assert.ok(data[20] & 0x10, url + " needs alpha");
  } else {
    assert.equal(format, "VP8 ", url);
    assert.ok(!alpha, url + " needs alpha");
    assert.deepEqual([data.readUInt16LE(26) & 0x3fff, data.readUInt16LE(28) & 0x3fff], [width, height], url);
  }
  return data.length;
}

test("stereo asset tiers use real WebP at the intended size and preserve cutout alpha", () => {
  for (const asset of PARALLAX_CARD_ASSETS) {
    const bytes = [false, true].map(compact => {
      const urls = stereoImageUrls(asset, compact);
      const [w, h] = compact ? [640, 921] : [1024, 1474];
      return Object.entries(urls).reduce((sum, [plane, url]) =>
        sum + checkWebp(url, w, h, plane !== "far"), 0);
    });
    assert.ok(bytes[1] < bytes[0], asset.cardId);
    assert.ok(bytes[0] < 512 * 1024 && bytes[1] < 220 * 1024, asset.cardId);
    assert.ok(checkWebp(`/art/parallax/previews/${asset.cardId}.webp`, 160, 230) < 32 * 1024);
  }
});

test("full-bleed pack keeps a moving title, transparent foreground and enough bleed at both tilt extremes", () => {
  assert.deepEqual(STEREO_PACK_PLANES.map(p => p.name), ["far", "mid", "title", "near"]);
  const [far, mid, title, near] = STEREO_PACK_PLANES;
  for (const axis of ["travelX", "travelY"]) {
    assert.ok(far[axis] < 0 && mid[axis] > 0 && mid[axis] < title[axis] && title[axis] < near[axis]);
  }
  let bytes = 0;
  for (const { name, width, height, travelX, travelY } of STEREO_PACK_PLANES) {
    bytes += checkWebp(`/art/shop-v3/stereo_art-${name}.webp`, width, height, name !== "far");
    assert.equal(width * 3, height * 2, name);
    for (const [x, y] of PACK_FACE) {
      assert.ok(Math.min(x, 1024 - x) > Math.abs(travelX), name + " side bleed");
      assert.ok(Math.min(y, 1536 - y) > Math.abs(travelY), name + " crimp bleed");
    }
  }
  assert.ok(bytes < 180 * 1024, "optional pack layers exceed 180 KiB");
});

test("small screens, data saver and slow connections choose the compact tier", () => {
  assert.equal(preferCompactPlanes({ matchMedia: () => ({ matches: true }) }), true);
  assert.equal(preferCompactPlanes(null, { saveData: true }), true);
  assert.equal(preferCompactPlanes(null, { effectiveType: "slow-2g" }), true);
  assert.equal(preferCompactPlanes(null, { effectiveType: "4g" }), false);
});
