import test from "node:test";
import assert from "node:assert/strict";
import { CARD_CATALOG, REGULAR_DEX_CARDS, GM_CARD_IDS } from "./cards-catalog.ts";
import {
  BOOK_CARD_IMPLEMENTATION_MAP,
  EGG_WIDGET_IDS,
  HIDDEN_EASTER_EGG_CARD_IDS,
  PASSIVE_PRIMARY_EFFECTS,
  SPECIAL_MONEY_LOW_RANK_IDS,
  WIDGET_MANIFESTS,
  evaluateActiveBuffs,
  evaluateWidgetViews,
  getPrimaryAffixView,
} from "./widgets-engine.ts";
import { SUB_AFFIX_IDS, describeSubAffix } from "./sub-affixes.ts";
import { PASSIVE_DECK_CARD_IDS, isChameleonMimicableCard } from "./card-tags.ts";
import { isGameDeckCard } from "../book-engine.js";
import { getSpecialCardEffect } from "../game-rules.js";
import { SPELLS } from "../spell-engine.js";

test("Layer-1 Integrity Gate: ALL 114 SS-D deckable cards have affixes and ALL 12 E-H cards have ZERO Book! affixes", () => {
  const regular = CARD_CATALOG.filter((c) => c.type === "slot" || c.type === "item");
  assert.equal(regular.length, 126);

  const deckable = regular.filter((c) => isGameDeckCard(c));
  const lowRankPlain = regular.filter((c) => !isGameDeckCard(c));
  assert.equal(deckable.length, 114);
  assert.equal(lowRankPlain.length, 12);

  const unimplemented: string[] = [];
  for (const card of deckable) {
    const impl = BOOK_CARD_IMPLEMENTATION_MAP[card.id];
    if (!impl || impl === "UNIMPLEMENTED") {
      unimplemented.push(`${card.id} ${card.name}`);
    }
    const view = getPrimaryAffixView(card, { exp: 0, hasAltArt: false });
    assert.ok(view && view.name === card.name, `primary affix name must match card name for ${card.id}`);
    assert.ok(view.effectLine.length > 0, `missing effectLine for ${card.id}`);
  }
  assert.deepEqual(unimplemented, [], `Found unimplemented cards: ${unimplemented.join(", ")}`);

  for (const card of lowRankPlain) {
    assert.ok(["E", "F", "G", "H"].includes(card.rank), `Unexpected non-deck card rank ${card.id}: ${card.rank}`);
    assert.equal(getPrimaryAffixView(card, { exp: 0, hasAltArt: false }), null, `E-H card ${card.id} must not expose Book! primary affix`);
    const impl = BOOK_CARD_IMPLEMENTATION_MAP[card.id];
    assert.ok(
      impl === "plain_collectible" || impl === "hidden_easter_egg" || impl === "special_instant_money",
      `E-H card ${card.id} has unexpected classification: ${impl}`,
    );
    if (SPECIAL_MONEY_LOW_RANK_IDS.has(card.id)) {
      assert.ok(getSpecialCardEffect(card.id), `Special money card ${card.id} must expose card-face money effect`);
    } else {
      assert.equal(getSpecialCardEffect(card.id), null, `Plain/easter-egg E-H card ${card.id} must not expose special effect plaque`);
    }
  }
  assert.ok(HIDDEN_EASTER_EGG_CARD_IDS.has("163"));
  assert.ok(HIDDEN_EASTER_EGG_CARD_IDS.has("100"));
  assert.ok(HIDDEN_EASTER_EGG_CARD_IDS.has("14170"));
  assert.ok(HIDDEN_EASTER_EGG_CARD_IDS.has("1217"));
  assert.ok(HIDDEN_EASTER_EGG_CARD_IDS.has("unnumbered-gold-dust-girl-guard"));
  assert.ok(HIDDEN_EASTER_EGG_CARD_IDS.has("21449"));

  // Verify 21449 hidden duel decoy activates from ownership without needing a Book! slot
  assert.equal(evaluateActiveBuffs({ deck: [] }, { ownedCardIds: new Set(["21449"]) }).hasStoneDecoy, true);
  assert.equal(evaluateActiveBuffs({ deck: [] }, { ownedCardIds: new Set() }).hasStoneDecoy, false);
});

test("Layer-1 Hidden Easter Egg Zero-Spoiler Gate: secret triggers are NEVER spoiled in descriptions or pre-trigger copy", () => {
  const villager = CARD_CATALOG.find((c) => c.id === "163")!;
  assert.doesNotMatch(villager.description, /净化|圣骑士|大天使|263|健康的村民|驱散病气|谢礼/);
  assert.doesNotMatch(SPELLS["1034"].text, /生病的村民|163|263/);

  const paladin = PASSIVE_PRIMARY_EFFECTS["084"] || "";
  assert.doesNotMatch(paladin, /163|生病的村民|263/);

  const modelKing = WIDGET_MANIFESTS["091"]!;
  assert.doesNotMatch(modelKing.effectLine, /汽油|14170|200/);
  const [viewWithoutGas] = evaluateWidgetViews({ deck: ["091"] }, { now: 1_000_000, ownedCardIds: new Set(["091"]) });
  assert.doesNotMatch(viewWithoutGas.statusLine, /汽油|14170|彩蛋/);
  assert.equal(viewWithoutGas.ready, false);

  const blankMap = CARD_CATALOG.find((c) => c.id === "100")!;
  assert.doesNotMatch(blankMap.description, /8 次|旅途|详细岛屿地图|101/);

  const pond = WIDGET_MANIFESTS["008"]!;
  assert.doesNotMatch(pond.effectLine, /加路加打|1217/);

  const goldGirl = WIDGET_MANIFESTS["046"]!;
  assert.doesNotMatch(goldGirl.effectLine, /护卫|406/);
});

test("Layer-1 Copy Gate: ZERO banned legacy or stiff terms across all v6 specs", () => {
  const banned = /晶脆|开库底金|开库倍率|开库|戒尼|3\s*分钟换组|当日猎人关键词|在岗|产宝|零递归|掉包券|吃倍率|重播|锁足|首拍/;
  for (const [id, text] of Object.entries(PASSIVE_PRIMARY_EFFECTS)) {
    assert.doesNotMatch(text, banned, `Banned term found in PASSIVE_PRIMARY_EFFECTS[${id}]: ${text}`);
  }
  for (const [id, m] of Object.entries(WIDGET_MANIFESTS)) {
    assert.doesNotMatch(m.effectLine, banned, `Banned term found in WIDGET_MANIFESTS[${id}]: ${m.effectLine}`);
  }
  for (const id of SUB_AFFIX_IDS) {
    for (const rank of ["A", "S", "SS"] as const) {
      const desc = describeSubAffix({ id, rank })!;
      assert.doesNotMatch(desc.text, banned);
      assert.doesNotMatch(desc.detail, banned);
    }
  }
});

test("Layer-1 Mystery & GM Gate: Master Eggs never spoil buffs before hatch; regular dex is 166 hiding 4 GM cards", () => {
  assert.equal(REGULAR_DEX_CARDS.length, 166);
  assert.equal(GM_CARD_IDS.length, 4);
  assert.equal(REGULAR_DEX_CARDS.some((c) => c.type === "gm"), false);

  for (const eggId of EGG_WIDGET_IDS) {
    if (eggId === "007") continue;
    const card = CARD_CATALOG.find((c) => c.id === eggId)!;
    const before = getPrimaryAffixView(card, { exp: 0, hatched: false })!;
    assert.doesNotMatch(before.effectLine, /冷却|异画|容量|右邻|旅途|成长|概率|多开|9 折/, `Egg ${eggId} spoiled its buff before hatching: ${before.effectLine}`);
    const after = getPrimaryAffixView(card, { exp: 12, hatched: true })!;
    assert.match(after.effectLine, /破壳觉醒/, `Egg ${eggId} must reveal awakened buff after hatching`);
  }
});

test("Layer-1 Chameleon Mimic Gate: PASSIVE_DECK_CARD_IDS matches PASSIVE_PRIMARY_EFFECTS 1:1 and excludes all workbench cards", () => {
  const passiveKeys = Object.keys(PASSIVE_PRIMARY_EFFECTS).sort();
  const taggedPassiveKeys = Array.from(PASSIVE_DECK_CARD_IDS).sort();
  assert.deepEqual(taggedPassiveKeys, passiveKeys);

  for (const id of passiveKeys) {
    assert.equal(isChameleonMimicableCard(id), true, `Passive card ${id} must be mimicable by 035`);
    assert.equal(WIDGET_MANIFESTS[id], undefined, `Passive card ${id} must not overlap with WIDGET_MANIFESTS`);
  }
  for (const id of Object.keys(WIDGET_MANIFESTS)) {
    assert.equal(isChameleonMimicableCard(id), false, `Workbench card ${id} must NOT be mimicable by 035`);
  }
});
