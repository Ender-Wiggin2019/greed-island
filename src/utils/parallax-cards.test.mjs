import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import {
  PARALLAX_CARD_ASSETS,
  PARALLAX_RARITY_SPECS,
  STEREO_FULL_ART_ACCESS_LABEL,
  STEREO_MAP_EXCLUSIVE_ACCESS_LABEL,
  STEREO_FULL_ART_PACK_ID,
  STEREO_FULL_ART_CATEGORY_ZH,
  getParallaxCardAsset,
  getParallaxRaritySpec,
} from "./parallax-cards.ts";
import { cardInPackPool, findLadderPack } from "../pack-ladder.js";

const REPO_ROOT = fileURLToPath(new URL("../../", import.meta.url));
const PUBLIC_ROOT = path.join(REPO_ROOT, "public");
const CARDS = JSON.parse(fs.readFileSync(path.join(REPO_ROOT, "data", "cards.json"), "utf8"));
const CARDS_BY_ID = new Map(CARDS.map((card) => [String(card.id), card]));
const STEREO_CATALOG_IDS = new Set(
  CARDS.filter((card) => ["S", "SS"].includes(card.rank)).map((card) => String(card.id)),
);

test("every parallax card asset maps to an authentic catalog card (36 S/SS pack cards + map-exclusive cards) and ships all 3 WebP layers", () => {
  const assetIds = PARALLAX_CARD_ASSETS.map((asset) => String(asset.cardId));
  const packAssetIds = PARALLAX_CARD_ASSETS.filter((asset) => !asset.mapExclusive).map((asset) => String(asset.cardId));
  const mapExclusiveAssets = PARALLAX_CARD_ASSETS.filter((asset) => asset.mapExclusive);
  const stereoPack = findLadderPack(STEREO_FULL_ART_PACK_ID);

  assert.equal(new Set(assetIds).size, assetIds.length, "parallax card IDs must be unique");
  assert.equal(
    packAssetIds.length,
    STEREO_CATALOG_IDS.size,
    "every S/SS catalog card needs exactly one pack parallax asset",
  );
  assert.deepEqual(
    new Set(packAssetIds),
    STEREO_CATALOG_IDS,
    "the pack parallax registry must cover exactly the catalog's S/SS cards",
  );
  assert.ok(mapExclusiveAssets.some((a) => a.cardId === "083"), "083 Sword of Truth is registered as a map-exclusive stereo card");

  for (const asset of PARALLAX_CARD_ASSETS) {
    const card = CARDS_BY_ID.get(String(asset.cardId));
    assert.ok(card, `missing catalog card for parallax asset ${asset.cardId}`);
    const spec = getParallaxRaritySpec(asset.rarity);
    assert.ok(spec && PARALLAX_RARITY_SPECS[asset.rarity], `invalid parallax rarity ${asset.rarity}`);
    assert.equal(
      card.rank,
      spec.baseRank,
      `card ${asset.cardId} rank ${card.rank} should match parallax tier baseRank ${spec.baseRank}`,
    );
    assert.equal(STEREO_FULL_ART_PACK_ID, "stereo_art");
    assert.equal(STEREO_FULL_ART_ACCESS_LABEL, "仅限立体全幅包");
    assert.equal(STEREO_FULL_ART_CATEGORY_ZH, "立体全幅");
    if (asset.mapExclusive) {
      assert.ok(spec.tierLine.includes(STEREO_MAP_EXCLUSIVE_ACCESS_LABEL), `${asset.cardId} tier should mark map-exclusive access`);
      assert.equal(
        cardInPackPool(card, stereoPack, { recordedCardIds: new Set([card.id]) }),
        false,
        `map-exclusive stereo card ${asset.cardId} must never drop from stereo_art pack`,
      );
    } else {
      assert.ok(spec.tierLine.includes(STEREO_FULL_ART_ACCESS_LABEL), `${asset.cardId} tier should name its dedicated pack`);
    }
    assert.ok(!spec.tierLine.includes("1/10"), `${asset.cardId} tier should not imply an upgrade roll`);
    assert.ok(spec.badgeText.includes("立体全幅"), `${asset.cardId} badge should include 立体全幅`);
    assert.ok(!spec.badgeText.includes("视差"), `${asset.cardId} badge should use player-facing copy`);
    assert.ok(!spec.titleZh.includes("视差"), `${asset.cardId} title should use player-facing copy`);
    assert.equal(getParallaxCardAsset(asset.cardId), asset);
    const thumbnail = path.join(PUBLIC_ROOT, "art", "parallax", "previews", asset.cardId + ".webp");
    assert.ok(fs.existsSync(thumbnail), `missing stereo thumbnail: ${asset.cardId}`);

    for (const plane of ["far", "mid", "near"]) {
      const rel = asset.layers[plane].replace(/^\//, "");
      const abs = path.join(PUBLIC_ROOT, rel);
      assert.ok(fs.existsSync(abs), `missing parallax layer asset: ${abs}`);
      const stat = fs.statSync(abs);
      assert.ok(stat.size > 4096, `parallax layer ${rel} looks unexpectedly tiny (${stat.size} bytes)`);
    }

    assert.ok(asset.tuning.far.scale >= 1.12, `${asset.cardId} z-far needs overscan >= 1.12`);
    assert.ok(asset.tuning.near.scale >= 1.08, `${asset.cardId} z-near needs overscan >= 1.08`);
    assert.ok(asset.tuning.far.shiftPx < 0, `${asset.cardId} z-far should recede (negative shiftPx)`);
    assert.ok(asset.tuning.near.shiftPx > asset.tuning.mid.shiftPx, `${asset.cardId} z-near should travel faster than z-mid`);
  }
});
