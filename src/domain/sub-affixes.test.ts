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
  DUPLICATE_ALT_COPIES,
  DUPLICATE_NORMAL_COPIES,
  CARD_GROWTH_VERSION,
  FULL_ART_PRIMARY_BOOST,
  REGULAR_DEX_CARDS,
  GM_CARD_IDS,
  buildPrimaryAffixSummary,
  computeCardLevelFromExp,
  duplicateExpForVariant,
  getCatalogCard,
  migrateLegacyExpToCopies,
  migrateV6CopiesToCurrent,
} from "./cards-catalog.ts";

test("exactly 7 scarce A/S/SS sub-affixes exist with finalized v6 values", () => {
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
  // Verify exact user-requested numbers: amplify 10/25/50, insight +50%/+75%/x2, fortune 5/10/25%
  assert.equal(evaluateCardSubAffixMods({ unlocked: [{ id: "amplify", rank: "A" }], equipped: ["amplify"] }).amplifyMult, 1.1);
  assert.equal(evaluateCardSubAffixMods({ unlocked: [{ id: "amplify", rank: "S" }], equipped: ["amplify"] }).amplifyMult, 1.25);
  assert.equal(evaluateCardSubAffixMods({ unlocked: [{ id: "amplify", rank: "SS" }], equipped: ["amplify"] }).amplifyMult, 1.5);

  assert.equal(evaluateCardSubAffixMods({ unlocked: [{ id: "insight", rank: "A" }], equipped: ["insight"] }).growthMult, 1.5);
  assert.equal(evaluateCardSubAffixMods({ unlocked: [{ id: "insight", rank: "S" }], equipped: ["insight"] }).growthMult, 1.75);
  assert.equal(evaluateCardSubAffixMods({ unlocked: [{ id: "insight", rank: "SS" }], equipped: ["insight"] }).growthMult, 2);

  assert.equal(evaluateCardSubAffixMods({ unlocked: [{ id: "fortune", rank: "A" }], equipped: ["fortune"] }).fortuneChance, 0.05);
  assert.equal(evaluateCardSubAffixMods({ unlocked: [{ id: "fortune", rank: "S" }], equipped: ["fortune"] }).fortuneChance, 0.1);
  assert.equal(evaluateCardSubAffixMods({ unlocked: [{ id: "fortune", rank: "SS" }], equipped: ["fortune"] }).fortuneChance, 0.25);
  assert.equal(evaluateCardSubAffixMods({ unlocked: [{ id: "fortune", rank: "SS" }], equipped: ["fortune"] }).fortuneLuck, 0);

  // 033 荷尔蒙饼干 forceMaxRank temporarily upgrades A affix to SS
  const cookieBoosted = evaluateCardSubAffixMods(
    { unlocked: [{ id: "amplify", rank: "A" }], equipped: ["amplify"] },
    false,
    { forceMaxRank: true },
  );
  assert.equal(cookieBoosted.amplifyMult, 1.5);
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

test("copy-based growth (1/2/5/10, full-art = 3 copies) & lossless XP migrations", () => {
  assert.equal(maxSubAffixSlots(false), 1);
  assert.equal(maxSubAffixSlots(true), 2);
  assert.equal(duplicateExpForVariant("normal"), DUPLICATE_NORMAL_COPIES);
  assert.equal(duplicateExpForVariant("alt"), DUPLICATE_ALT_COPIES);
  assert.equal(DUPLICATE_NORMAL_COPIES, 1);
  assert.equal(DUPLICATE_ALT_COPIES, 3);
  assert.equal(CARD_GROWTH_VERSION, 2);
  assert.equal(FULL_ART_PRIMARY_BOOST, 0.2);

  // Regular dex has 166 cards; 4 GM cards hidden separately
  assert.equal(REGULAR_DEX_CARDS.length, 166);
  assert.equal(GM_CARD_IDS.length, 4);

  // 5-tier thresholds: 0 (Lv1) -> 1 (Lv2, +1) -> 3 (Lv3, +2) -> 8 (Lv4, +5) -> 18 (Lv5, +10)
  assert.equal(computeCardLevelFromExp(0, 5).level, 1);
  assert.equal(computeCardLevelFromExp(0, 5).stepNeed, 1);
  assert.equal(computeCardLevelFromExp(1, 5).level, 2);
  assert.equal(computeCardLevelFromExp(1, 5).stepNeed, 2);
  assert.equal(computeCardLevelFromExp(3, 5).level, 3);
  assert.equal(computeCardLevelFromExp(3, 5).stepNeed, 5);
  assert.equal(computeCardLevelFromExp(8, 5).level, 4);
  assert.equal(computeCardLevelFromExp(8, 5).stepNeed, 10);
  assert.equal(computeCardLevelFromExp(18, 5).level, 5);
  assert.equal(computeCardLevelFromExp(18, 5).maxed, true);
  assert.equal(computeCardLevelFromExp(1, 3).level, 2);
  assert.equal(computeCardLevelFromExp(4, 3).level, 3);
  assert.equal(computeCardLevelFromExp(12, 2, true).level, 2);

  // Schema-6 progress keeps its level and never loses its within-level ratio.
  const before = computeCardLevelFromExp(10, 5);
  const migrated = computeCardLevelFromExp(migrateV6CopiesToCurrent(10, 5), 5);
  assert.equal(before.level, migrated.level);
  assert.ok(migrated.progress >= before.progress);
  assert.equal(migrateV6CopiesToCurrent(7, 5), 8, "Lv.4 start moves to the new Lv.4 start");
  assert.equal(migrateV6CopiesToCurrent(15, 5), 18, "Lv.5 remains maxed");

  // Legacy migration never loses a card's level!
  assert.equal(computeCardLevelFromExp(migrateLegacyExpToCopies(6, 5), 5).level, 2);
  assert.equal(computeCardLevelFromExp(migrateLegacyExpToCopies(16, 5), 5).level, 3);
  assert.equal(computeCardLevelFromExp(migrateLegacyExpToCopies(32, 5), 5).level, 4);
  assert.equal(computeCardLevelFromExp(migrateLegacyExpToCopies(56, 5), 5).level, 5);
  assert.equal(migrateLegacyExpToCopies(32, 5), 8, "pre-v6 Lv.4 converts directly to current scale");

  const card = getCatalogCard("049");
  assert.ok(card);
  const primary = buildPrimaryAffixSummary(card, { level: 3, hasAltArt: true });
  assert.equal(primary.name, card.name);
  assert.equal(primary.altBoostMultiplier, 1.2);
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
