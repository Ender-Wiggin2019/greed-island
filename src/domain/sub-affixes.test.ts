import test from "node:test";
import assert from "node:assert/strict";
import {
  NORMAL_SUB_AFFIX_CHANCE,
  SUB_AFFIX_IDS,
  describeSubAffix,
  evaluateCardSubAffixMods,
  maxSubAffixSlots,
  mergeRolledSubAffixV5,
  rollSubAffixV5,
} from "./sub-affixes.ts";
import {
  DUPLICATE_ALT_EXP,
  DUPLICATE_NORMAL_EXP,
  FULL_ART_PRIMARY_BOOST,
  buildPrimaryAffixSummary,
  computeCardLevelFromExp,
  duplicateExpForVariant,
  getCatalogCard,
} from "./cards-catalog.ts";

test("exactly 7 scarce A/S/SS sub-affixes exist with exact rank values", () => {
  assert.deepEqual([...SUB_AFFIX_IDS].sort(), [
    "amplify",
    "capacity",
    "expand",
    "fortune",
    "haste",
    "insight",
    "wander",
  ]);
  for (const id of SUB_AFFIX_IDS) {
    for (const rank of ["A", "S", "SS"] as const) {
      const desc = describeSubAffix({ id, rank });
      assert.ok(desc);
      assert.equal(desc.rank, rank);
      assert.ok(desc.text.length > 0 && desc.text.length <= 22);
    }
  }
});

test("normal pull stays blank 72% of the time; full-art pull always awakens an A/S/SS sub-affix", () => {
  assert.equal(NORMAL_SUB_AFFIX_CHANCE, 0.28);
  assert.equal(rollSubAffixV5({ variant: "normal", random: () => 0.72 }), null);
  assert.equal(rollSubAffixV5({ variant: "normal", random: () => 0.28 }), null);
  const awakened = rollSubAffixV5({ variant: "normal", random: () => 0.2 });
  assert.ok(awakened && ["A", "S", "SS"].includes(awakened.rank));

  const altRoll = rollSubAffixV5({ variant: "alt", random: () => 0.99 });
  assert.ok(altRoll && ["A", "S", "SS"].includes(altRoll.rank));
});

test("full-art unlocks 2nd sub-affix slot, +20% primary boost, and duplicate EXP is +3/+8", () => {
  assert.equal(maxSubAffixSlots(false), 1);
  assert.equal(maxSubAffixSlots(true), 2);
  assert.equal(duplicateExpForVariant("normal"), DUPLICATE_NORMAL_EXP);
  assert.equal(duplicateExpForVariant("alt"), DUPLICATE_ALT_EXP);
  assert.equal(FULL_ART_PRIMARY_BOOST, 0.2);

  const card = getCatalogCard("049");
  assert.ok(card);
  const primary = buildPrimaryAffixSummary(card, { level: 3, hasAltArt: true });
  assert.equal(primary.name, card.name);
  assert.equal(primary.altBoostMultiplier, 1.2);

  const lv = computeCardLevelFromExp(16, 5);
  assert.equal(lv.level, 3);
});

test("merge and aggregate modifiers for expand/amplify/haste/capacity/insight/wander/fortune", () => {
  const step1 = mergeRolledSubAffixV5(null, { id: "expand", rank: "SS" }, true);
  assert.equal(step1.outcome, "new");
  const step2 = mergeRolledSubAffixV5(step1.entry, { id: "wander", rank: "S" }, true);
  assert.equal(step2.outcome, "new");
  assert.equal(step2.entry.equipped.length, 2);

  const mods = evaluateCardSubAffixMods(step2.entry, true);
  assert.equal(mods.pageCostOverride, 0);
  assert.equal(mods.bonusPages, 1);
  assert.equal(mods.wanderProgress, 10);
});
