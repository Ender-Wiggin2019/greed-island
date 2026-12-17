import { readFileSync } from "node:fs";
import assert from "node:assert/strict";
import test from "node:test";
import { PACK_ART_IDS, STARTER_PACK, MILESTONE_PACKS, TEN_DRAW_PACK } from "../src/game-rules.js";
import { PACK_LADDER } from "../src/pack-ladder.js";
import { ISLAND_PRINTS, islandPrint } from "./pack-print/island-print.mjs";
import { getPackFoilUrl, getPackImageUrl } from "../src/utils/opening-assets.js";

function checkSheet(url, width, height = width * 1.5) {
  const bytes = readFileSync(new URL("../public" + url, import.meta.url));
  // Preserve the transparent silhouette of the mark and the crimped seals.
  assert.equal(bytes.toString("ascii", 8, 16), "WEBPVP8X", url);
  assert.equal(bytes.readUInt32LE(4) + 8, bytes.length, url);
  assert.ok(bytes[20] & 0x10, url);
  assert.equal(bytes.readUIntLE(24, 3) + 1, width, url);
  assert.equal(bytes.readUIntLE(27, 3) + 1, height, url);
}

test("v2 wordmark keeps the 4:1 header aspect ratio at each source size", () => {
  for (const width of [256, 512, 768]) {
    checkSheet(`/art/brand/greed-island-${width}.webp`, width, width / 4);
  }
});

test("the illustrated wrappers cover every v2 opening, including old saves", () => {
  assert.deepEqual(Object.keys(ISLAND_PRINTS).sort(), [...PACK_ART_IDS].sort());
});

const catalog = [STARTER_PACK, TEN_DRAW_PACK, ...MILESTONE_PACKS, ...PACK_LADDER];
const shortTitles = { starter: "登岛初遇", "milestone-passbook": "十包礼", "milestone-dice": "二十包礼", adventure: "冒险包" };
for (const id of PACK_ART_IDS) {
  test(`v2 illustrated pack ${id} has matching wrapper and spot-foil sheets`, () => {
    for (const width of [128, 384, 640, 1024]) checkSheet(getPackImageUrl(id, width), width);
    checkSheet(getPackFoilUrl(id), 640);
    const data = { id, wrapper: "die", illustration: "painting" };
    const pack = catalog.find(item => item.id === id);
    const title = shortTitles[id] ?? pack.name;
    const count = pack?.cardsPerPack ?? 3;
    const print = islandPrint(data);
    const foil = islandPrint({ ...data, foil: true });
    for (const sheet of [print, foil]) {
      assert.ok(sheet.includes('href="painting"'));
      assert.ok(sheet.includes('aria-label="GREED ISLAND"'));
      assert.ok(!sheet.includes("undefined"));
    }
    assert.ok(print.includes(`aria-label="${title}"`));
    assert.ok(foil.includes(`aria-label="${title}"`));
    assert.ok(print.includes(pack?.cost === 0 ? `非卖品 · ${count} 张` : `每包 ${count} 张`));
    assert.ok(print.includes(ISLAND_PRINTS[id].ribbon));
    assert.ok(foil.includes(ISLAND_PRINTS[id].ribbon));
    assert.deepEqual(foil.match(/<text .*?<\/text>/g), print.match(/<text .*?<\/text>/g));
    assert.ok(foil.includes(ISLAND_PRINTS[id].spot));
  });
}
