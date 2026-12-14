import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { PARALLAX_CARD_ASSETS } from "./parallax-cards.ts";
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
  for (const plane of ["far", "mid", "near"]) {
    checkWebp(`/art/shop-v3/stereo_art-${plane}.webp`, 528, 440, plane !== "far");
  }
});

test("small screens, data saver and slow connections choose the compact tier", () => {
  assert.equal(preferCompactPlanes({ matchMedia: () => ({ matches: true }) }), true);
  assert.equal(preferCompactPlanes(null, { saveData: true }), true);
  assert.equal(preferCompactPlanes(null, { effectiveType: "slow-2g" }), true);
  assert.equal(preferCompactPlanes(null, { effectiveType: "4g" }), false);
});
