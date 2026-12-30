import test from "node:test";
import assert from "node:assert/strict";
import {
  NORMAL_SUB_AFFIX_CHANCE,
  SUB_AFFIX_IDS,
  describeSubAffix,
  evaluateCardSubAffixMods,
  maxSubAffixSlots,
  mergeRolledSubAffixV5,
  normalizeCardAffixStateV5,
  rollSubAffixV5,
  toggleEquippedSubAffixV5,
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
  migrateV3CopiesToV4,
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
  // Verify restrained amplify 10/18/28, insight +50%/+75%/x2, fortune 5/10/25%
  assert.equal(evaluateCardSubAffixMods({ unlocked: [{ id: "amplify", rank: "A" }], equipped: ["amplify"] }).amplifyMult, 1.1);
  assert.equal(evaluateCardSubAffixMods({ unlocked: [{ id: "amplify", rank: "S" }], equipped: ["amplify"] }).amplifyMult, 1.18);
  assert.equal(evaluateCardSubAffixMods({ unlocked: [{ id: "amplify", rank: "SS" }], equipped: ["amplify"] }).amplifyMult, 1.28);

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
  assert.equal(cookieBoosted.amplifyMult, 1.28);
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

test("copy-based growth (Phase B Lv.7 / SS Lv.3, full-art = 3 copies) & lossless XP migrations", () => {
  assert.equal(maxSubAffixSlots(false), 1);
  assert.equal(maxSubAffixSlots(true), 2);
  assert.equal(duplicateExpForVariant("normal"), DUPLICATE_NORMAL_COPIES);
  assert.equal(duplicateExpForVariant("alt"), DUPLICATE_ALT_COPIES);
  assert.equal(DUPLICATE_NORMAL_COPIES, 2);
  assert.equal(DUPLICATE_ALT_COPIES, 6);
  assert.equal(CARD_GROWTH_VERSION, 4);
  assert.equal(FULL_ART_PRIMARY_BOOST, 0.15);

  // Regular dex has 166 cards; 4 GM cards hidden separately
  assert.equal(REGULAR_DEX_CARDS.length, 166);
  assert.equal(GM_CARD_IDS.length, 4);

  // Default 7-tier BCD thresholds: [0, 2, 6, 12, 20, 32, 48]
  assert.equal(computeCardLevelFromExp(0, 7).level, 1);
  assert.equal(computeCardLevelFromExp(0, 7).stepNeed, 2);
  assert.equal(computeCardLevelFromExp(2, 7).level, 2);
  assert.equal(computeCardLevelFromExp(2, 7).stepNeed, 4);
  assert.equal(computeCardLevelFromExp(6, 7).level, 3);
  assert.equal(computeCardLevelFromExp(6, 7).stepNeed, 6);
  assert.equal(computeCardLevelFromExp(12, 7).level, 4);
  assert.equal(computeCardLevelFromExp(48, 7).level, 7);
  assert.equal(computeCardLevelFromExp(48, 7).maxed, true);
  // SS 3-tier thresholds: [0, 8, 24]
  assert.equal(computeCardLevelFromExp(8, 3).level, 2);
  assert.equal(computeCardLevelFromExp(24, 3).level, 3);
  assert.equal(computeCardLevelFromExp(24, 3).maxed, true);
  assert.equal(computeCardLevelFromExp(24, 2, true).level, 2);

  // V2 -> V3 migration preserves Lv.4/Lv.5 levels cleanly without regression!
  assert.equal(computeCardLevelFromExp(migrateV3CopiesToV4(migrateV6CopiesToCurrent(7, 5, false, "022", 1), "022"), 7, false, "022").level, 4);
  assert.equal(computeCardLevelFromExp(migrateV3CopiesToV4(migrateV6CopiesToCurrent(15, 5, false, "022", 1), "022"), 7, false, "022").level, 5);
  assert.equal(computeCardLevelFromExp(migrateV3CopiesToV4(migrateV6CopiesToCurrent(18, 5, false, "002", 2), "002"), 3, false, "002").level, 3);

  // Legacy pre-v6 migration never loses a card's level!
  assert.equal(computeCardLevelFromExp(migrateV3CopiesToV4(migrateLegacyExpToCopies(6, 5, false, "022"), "022"), 7, false, "022").level, 2);
  assert.equal(computeCardLevelFromExp(migrateV3CopiesToV4(migrateLegacyExpToCopies(16, 5, false, "022"), "022"), 7, false, "022").level, 3);
  assert.equal(computeCardLevelFromExp(migrateV3CopiesToV4(migrateLegacyExpToCopies(32, 5, false, "022"), "022"), 7, false, "022").level, 4);
  assert.equal(computeCardLevelFromExp(migrateV3CopiesToV4(migrateLegacyExpToCopies(56, 5, false, "022"), "022"), 7, false, "022").level, 5);
  assert.equal(migrateLegacyExpToCopies(32, 5), 6, "pre-v6 Lv.4 converts to historical v3 7-tier scale before the outer 2x conversion");

  const card = getCatalogCard("049");
  assert.ok(card);
  const primary = buildPrimaryAffixSummary(card, { level: 3, hasAltArt: true });
  assert.equal(primary.name, card.name);
  assert.equal(primary.altBoostMultiplier, 1.15);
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

test("explicit empty equipped stays empty on unequip, omitted/stale equipped auto-fills, and 2-slot swaps preserve expand", () => {
  const twoUnlocked = [
    { id: "haste" as const, rank: "S" as const },
    { id: "wander" as const, rank: "A" as const },
  ];

  // Explicit empty equipped (player unequipped all affixes) must not snap back to full 2/2.
  const emptyExplicit = normalizeCardAffixStateV5({ unlocked: twoUnlocked, equipped: [] }, true);
  assert.deepEqual(emptyExplicit.equipped, []);

  // Omitted equipped or stale-only equipped still auto-fills up to slots.
  const omitted = normalizeCardAffixStateV5({ unlocked: twoUnlocked }, true);
  assert.deepEqual(omitted.equipped, ["haste", "wander"]);
  const staleOnly = normalizeCardAffixStateV5({ unlocked: twoUnlocked, equipped: ["legacy_removed" as never] }, true);
  assert.deepEqual(staleOnly.equipped, ["haste", "wander"]);

  // Unequipping down to 0 on a 2-slot alt card keeps [] after normalization.
  const afterDropFirst = toggleEquippedSubAffixV5({ unlocked: twoUnlocked, equipped: ["haste", "wander"] }, "haste", true);
  assert.deepEqual(afterDropFirst, ["wander"]);
  const afterDropLast = toggleEquippedSubAffixV5({ unlocked: twoUnlocked, equipped: afterDropFirst! }, "wander", true);
  assert.deepEqual(afterDropLast, []);
  assert.deepEqual(normalizeCardAffixStateV5({ unlocked: twoUnlocked, equipped: afterDropLast! }, true).equipped, []);

  // 2-slot card with expand at equipped[0]: clicking a 3rd affix swaps out the non-expand slot instead of dropping expand.
  const withExpand = {
    unlocked: [
      { id: "expand" as const, rank: "S" as const },
      { id: "haste" as const, rank: "S" as const },
      { id: "wander" as const, rank: "A" as const },
    ],
    equipped: ["expand" as const, "haste" as const],
  };
  assert.deepEqual(toggleEquippedSubAffixV5(withExpand, "wander", true), ["expand", "wander"]);
  // Explicitly clicking expand itself still unequips expand.
  assert.deepEqual(toggleEquippedSubAffixV5(withExpand, "expand", true), ["haste"]);
  // 1-slot card still replaces expand directly.
  assert.deepEqual(
    toggleEquippedSubAffixV5({ unlocked: withExpand.unlocked, equipped: ["expand"] }, "wander", false),
    ["wander"],
  );
});
