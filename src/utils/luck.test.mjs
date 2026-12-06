import test from "node:test";
import assert from "node:assert/strict";
import cards from "../../data/cards.json" with { type: "json" };
import {
  MAX_LUCK,
  PACK_CONFIG,
  RISK_DICE_CHARGE,
  applyRiskDiceRoll,
  computeDiceConsume,
  computeDiceState,
  computeEffectiveAltChance,
  computeNextLuck,
  drawPack,
  summarizePackOdds,
} from "../game-rules.js";

test("higher luck visibly increases SS/S/A odds and full-art chance", () => {
  const adventure = PACK_CONFIG.find((p) => p.id === "adventure");
  const odds0 = summarizePackOdds(cards, adventure, 0);
  const odds100 = summarizePackOdds(cards, adventure, 100);

  const ss0 = odds0.find((t) => t.id === "mythic").prob;
  const ss100 = odds100.find((t) => t.id === "mythic").prob;
  const matte0 = odds0.find((t) => t.id === "matte").prob;
  const matte100 = odds100.find((t) => t.id === "matte").prob;

  assert.ok(ss100 > ss0 * 3, `expected SS odds to grow >3x at 100 luck (${ss0} -> ${ss100})`);
  assert.ok(matte100 < matte0 * 0.65, `expected matte odds to shrink significantly (${matte0} -> ${matte100})`);
  assert.equal(Number(computeEffectiveAltChance(0.04, 0).toFixed(2)), 0.04);
  assert.equal(Number(computeEffectiveAltChance(0.04, 100).toFixed(2)), 0.18);
});

test("max luck (100/100) guarantees at least one A/S/SS card or Full-Art pull", () => {
  const relic = PACK_CONFIG.find((p) => p.id === "relic");
  const byId = new Map(cards.map((c) => [c.id, c]));
  const draws = drawPack(cards, relic, () => 0.99, 0.04, { luck: MAX_LUCK });
  assert.equal(draws.length, 1);
  const drawnCard = byId.get(draws[0].id);
  const isGreat = draws[0].variant === "alt" || ["SS", "S", "A"].includes(drawnCard.rank);
  assert.equal(isGreat, true);
});

test("computeNextLuck accumulates faster on low ranks, duplicates, and 013 passbook, and resets on S/SS/alt", () => {
  const byId = new Map(cards.map((c) => [c.id, c]));
  const lowCard = cards.find((c) => ["E", "F", "G", "H"].includes(c.rank));
  const ssCard = cards.find((c) => c.type === "slot" && c.rank === "SS");

  const r1 = computeNextLuck({
    currentLuck: 0,
    draws: [{ id: lowCard.id, variant: "normal" }],
    catalogById: byId,
    ownedCardIdsBefore: new Set(),
    hasPassbook: false,
  });
  assert.equal(r1.nextLuck, 16);
  assert.equal(r1.hitJackpot, false);

  const rDupPassbook = computeNextLuck({
    currentLuck: 0,
    draws: [{ id: lowCard.id, variant: "normal" }],
    catalogById: byId,
    ownedCardIdsBefore: new Set([lowCard.id]),
    hasPassbook: true,
  });
  assert.ok(rDupPassbook.nextLuck > r1.nextLuck);

  const rJackpot = computeNextLuck({
    currentLuck: 60,
    draws: [{ id: ssCard.id, variant: "normal" }],
    catalogById: byId,
    ownedCardIdsBefore: new Set(),
    hasPassbook: false,
  });
  assert.equal(rJackpot.nextLuck, 0);
  assert.equal(rJackpot.hitJackpot, true);
});

test("025 Risk Dice yields 19/20 Lucky luck boost, 1/20 Unlucky drop, and 084 Paladin curse deflection", () => {
  const lucky = applyRiskDiceRoll({ currentLuck: 20, ownsDice: true, ownsPaladin: false, random: () => 0.5 });
  assert.equal(lucky.isLucky, true);
  assert.equal(lucky.nextLuck, 38);
  assert.equal(lucky.coinBonus, 3);

  const unlucky = applyRiskDiceRoll({ currentLuck: 50, ownsDice: true, ownsPaladin: false, random: () => 0.99 });
  assert.equal(unlucky.isLucky, false);
  assert.equal(unlucky.shieldedByPaladin, false);
  assert.equal(unlucky.nextLuck, 20);

  const shielded = applyRiskDiceRoll({ currentLuck: 50, ownsDice: true, ownsPaladin: true, random: () => 0.99 });
  assert.equal(shielded.isLucky, false);
  assert.equal(shielded.shieldedByPaladin, true);
  assert.equal(shielded.nextLuck, 60);
});

test("Risky Dice charge cooldown tracks 3/3 default, preserves partial recharge, and expands with 025", () => {
  const t0 = 1_000_000;
  const init = computeDiceState({ diceAccrualAt: null, now: t0, ownsDice: false });
  assert.equal(init.charges, 3);
  assert.equal(init.maxCharges, 3);
  assert.equal(init.isFull, true);

  // First throw from full starts timer cleanly
  const r1 = computeDiceConsume({ diceAccrualAt: null, now: t0, ownsDice: false });
  assert.equal(r1.allowed, true);
  assert.equal(r1.state.charges, 2);
  assert.equal(r1.state.nextInMs, RISK_DICE_CHARGE.intervalMs);

  // Wait 60s and throw again -> 1 charge left, remaining cooldown 120s (preserved!)
  const t1 = t0 + 60_000;
  const r2 = computeDiceConsume({ diceAccrualAt: r1.nextAccrualAt, now: t1, ownsDice: false });
  assert.equal(r2.allowed, true);
  assert.equal(r2.state.charges, 1);
  assert.equal(r2.state.nextInMs, RISK_DICE_CHARGE.intervalMs - 60_000);

  // Throw third time immediately -> 0 charges left
  const r3 = computeDiceConsume({ diceAccrualAt: r2.nextAccrualAt, now: t1, ownsDice: false });
  assert.equal(r3.allowed, true);
  assert.equal(r3.state.charges, 0);
  assert.equal(r3.state.nextInMs, RISK_DICE_CHARGE.intervalMs - 60_000);

  // Fourth immediate throw blocked
  const r4 = computeDiceConsume({ diceAccrualAt: r3.nextAccrualAt, now: t1, ownsDice: false });
  assert.equal(r4.allowed, false);
  assert.equal(r4.state.charges, 0);

  // Advance remaining 120s -> 1 charge restored
  const restored = computeDiceState({ diceAccrualAt: r3.nextAccrualAt, now: t1 + 120_000, ownsDice: false });
  assert.equal(restored.charges, 1);

  // Owning 025 expands capacity to 5 and shortens cooldown to 2 minutes
  const ownedInit = computeDiceState({ diceAccrualAt: null, now: t0, ownsDice: true });
  assert.equal(ownedInit.charges, 5);
  assert.equal(ownedInit.maxCharges, 5);
  assert.equal(ownedInit.intervalMs, RISK_DICE_CHARGE.ownedIntervalMs);
});
