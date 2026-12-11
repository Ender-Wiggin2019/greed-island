import test from "node:test";
import assert from "node:assert/strict";
import { CARD_CATALOG, REGULAR_DEX_CARDS, GM_CARD_IDS } from "./cards-catalog.ts";
import {
  BOOK_CARD_IMPLEMENTATION_MAP,
  EGG_WIDGET_IDS,
  PASSIVE_PRIMARY_EFFECTS,
  WIDGET_MANIFESTS,
  getPrimaryAffixView,
} from "./widgets-engine.ts";
import { SUB_AFFIX_IDS, describeSubAffix } from "./sub-affixes.ts";

test("Layer-1 Integrity Gate: ALL 126 deckable cards (100 slot + 26 item) are implemented with ZERO orphans", () => {
  const deckable = CARD_CATALOG.filter((c) => c.type === "slot" || c.type === "item");
  assert.equal(deckable.length, 126);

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
});

test("Layer-1 Copy Gate: ZERO banned legacy terms (晶脆/开库底金/开库倍率/3分钟换组/戒尼) across all v6 specs", () => {
  const banned = /晶脆|开库底金|开库倍率|戒尼|3\s*分钟换组|当日猎人关键词/;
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
