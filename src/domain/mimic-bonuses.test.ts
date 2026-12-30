import test from "node:test";
import assert from "node:assert/strict";
import { resolveCardLevelValue } from "../cards/core/growth-curves.ts";
import { deckPricing } from "./pack-pricing.js";
import { evaluateActiveBuffs, type WidgetEngineBookState } from "./widgets-engine.ts";

const NOW = 1_800_000_000_000;
const MIMIC_SCALE = 0.74;

function evaluate(cardId: string, withMimic = false) {
  const state: WidgetEngineBookState = {
    deck: withMimic ? [cardId, "035"] : [cardId],
    cardExp: withMimic ? { "035": 64 } : undefined,
    widgets: withMimic
      ? { "035": { cardId: "035", targetCardId: cardId } }
      : undefined,
  };
  return evaluateActiveBuffs(state, { now: NOW, basePages: 8 });
}

function lv7Value(cardId: string, fallback: number) {
  return resolveCardLevelValue(cardId, 7, fallback);
}

test("035 scales event, weight, luck and reward amounts once while physical cards keep their values", () => {
  const physical010 = evaluate("010");
  const mimic010 = evaluate("010", true);
  const expected010Weight = Number((1 + (lv7Value("010", 1.8) - 1) * MIMIC_SCALE).toFixed(2));
  assert.equal(mimic010.pipeline.byCardId.get("035")?.emissionScale, MIMIC_SCALE);
  assert.equal(mimic010.rareStoryWeightMult, Math.max(physical010.rareStoryWeightMult, expected010Weight));
  assert.equal(mimic010.eventPositiveBias, 0.261);

  const physical011 = evaluate("011");
  const mimic011 = evaluate("011", true);
  assert.equal(physical011.eventRewardMult, 1.15);
  assert.equal(
    mimic011.eventRewardMult,
    Number((physical011.eventRewardMult + Math.round(lv7Value("011", 15) * MIMIC_SCALE) / 100).toFixed(3)),
  );
  assert.equal(mimic011.eventPositiveBias, 0.435);

  const physical021 = evaluate("021");
  const mimic021 = evaluate("021", true);
  assert.equal(physical021.highRankWeightPct, 3);
  assert.equal(mimic021.highRankWeightPct, physical021.highRankWeightPct + Math.round(lv7Value("021", 3) * MIMIC_SCALE));

  const physical024 = evaluate("024");
  const mimic024 = evaluate("024", true);
  assert.equal(physical024.eventPositiveBias, 0.04);
  assert.equal(mimic024.eventPositiveBias, 0.04 + Math.round(lv7Value("024", 4) * MIMIC_SCALE) / 100);
  assert.equal(mimic024.ifTvRerolls, 2, "the copied fixed reroll count remains discrete");
  assert.equal(mimic024.ifTvFinalPositive, true, "the copied final-positive permission remains enabled");
});

test("035 scales max-valued currency and multiplier candidates before max", () => {
  const physical073 = evaluate("073");
  const mimic073 = evaluate("073", true);
  assert.equal(
    mimic073.darkJadeCoins,
    Math.max(physical073.darkJadeCoins, Math.round(lv7Value("073", 25) * MIMIC_SCALE)),
  );

  const physical075 = evaluate("075");
  const mimic075 = evaluate("075", true);
  const expected075 = Number((1 + (lv7Value("075", 1) - 1) * MIMIC_SCALE).toFixed(3));
  assert.equal(mimic075.alexandriteMult, Math.max(physical075.alexandriteMult, expected075));

  const physical084 = evaluate("084");
  const mimic084 = evaluate("084", true);
  assert.equal(mimic084.paladinLuckBonus, Math.max(physical084.paladinLuckBonus, Math.round(lv7Value("084", 3) * MIMIC_SCALE)));
  assert.equal(mimic084.hasPaladin, true, "paladin reflection stays a permission");

  const mimic085 = evaluate("085", true);
  assert.equal(mimic085.startShields, 5, "two physical shields plus three copied shields remain discrete");
  assert.equal(mimic085.immuneEventNegative, true, "copied immunity remains a permission");

  const mimic090 = evaluate("090", true);
  assert.equal(mimic090.revealCards, lv7Value("090", 2), "fixed reveal count is not fractionalized");
  assert.equal(mimic090.rememberOpponents, true, "copied memory permission remains enabled");
});

test("035 scales duel coins and journey percentage increments before max/addition", () => {
  const duelCards: Array<[string, number]> = [
    ["028", 10], ["034", 10], ["082", 10], ["083", 10],
    ["085", 20], ["088", 10], ["094", 15], ["598", 10],
    ["unnumbered-white-spear-of-glory", 10],
  ];
  for (const [cardId, fallback] of duelCards) {
    const physical = evaluate(cardId);
    const mimic = evaluate(cardId, true);
    const expected = Math.round(lv7Value(cardId, fallback) * MIMIC_SCALE);
    assert.equal(
      mimic.duelBonusCoins[cardId],
      Math.max(physical.duelBonusCoins[cardId] || 0, expected),
      `${cardId} scales the copied duel currency once before max`,
    );
  }

  for (const cardId of ["082", "083", "088", "094", "unnumbered-holy-golden-flag", "unnumbered-white-spear-of-glory"]) {
    const physical = evaluate(cardId);
    const mimic = evaluate(cardId, true);
    assert.equal(
      mimic.eventProgressMult,
      Number((physical.eventProgressMult + 0.1 * MIMIC_SCALE).toFixed(3)),
      `${cardId} scales the copied +10% journey increment`,
    );
  }

  const physicalFlag = evaluate("unnumbered-holy-golden-flag");
  const mimicFlag = evaluate("unnumbered-holy-golden-flag", true);
  const flagPct = Math.round(lv7Value("unnumbered-holy-golden-flag", 25) * MIMIC_SCALE);
  assert.equal(mimicFlag.duelCoinMult, Number((physicalFlag.duelCoinMult + flagPct / 100).toFixed(3)));

  const mimic094 = evaluate("094", true);
  assert.equal(mimic094.stealCount, 2, "the copied double-steal threshold remains discrete");
  assert.equal(mimic094.stealPriorityRare, true, "the copied rare-steal permission remains enabled");
});

test("V6 018 streak pricing applies 035's outgoing scale once and leaves physical 018 intact", () => {
  const physical = evaluate("018");
  const mimic = evaluate("018", true);
  const physicalPrice = deckPricing(
    { streakDiscount: { packId: "relic", streak: 5 } },
    physical,
  );
  const mimicPrice = deckPricing(
    { streakDiscount: { packId: "relic", streak: 5 } },
    mimic,
  );
  assert.equal(physicalPrice.streakDiscount?.pct, 20);
  assert.equal(mimicPrice.streakDiscount?.pct, 35);
  assert.equal(mimicPrice.streakDiscount?.deckRate, 0.352);
});

test("a maxed 035 copies 110 at its third tier and scales only the discount", () => {
  const b = evaluate("110", true);
  assert.equal(b.pipeline.byCardId.get("035")?.behaviorLevel, 3);
  assert.equal(b.hasRulerInvite, true);
  assert.equal(b.cardDiscountPct, 25.2, "12% and 15% discounts compound at the till");
});
