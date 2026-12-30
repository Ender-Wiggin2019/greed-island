import test from "node:test";
import assert from "node:assert/strict";
import cards from "../../data/cards.json" with { type: "json" };
import {
  ANGEL_BREATH_CARD_ID,
  BLUE_PLANET_CARD_ID,
  LUCK_PASSBOOK_CARD_ID,
  MAX_LUCK,
  MOOD_CLOCK_CARD_ID,
  PACK_CONFIG,
  PALADIN_CARD_ID,
  PASSBOOK_PITY_DRAWS,
  RAINBOW_DIAMOND_CARD_ID,
  RISK_DICE_CARD_ID,
  RISK_DICE_CHARGE,
  RISK_DICE_PITY_DRAWS,
  SILVER_HOUND_CARD_ID,
  applyRiskDiceRoll,
  computeDiceConsume,
  computeDiceState,
  computeEffectiveAltChance,
  computeLuckyFloor,
  computeNextLuck,
  drawPack,
  getSpecialCardEffect,
  passbookFloorForLevel,
  riskDiceMaxChargesForLevel,
  summarizePackOdds,
} from "../game-rules.js";

test("higher luck visibly increases SS/S/A odds while alt-art chance is cleanly decoupled via altMult & 004 hot-spring burst", () => {
  const pureSlot = PACK_CONFIG.find((p) => p.id === "pure_slot");
  const odds0 = summarizePackOdds(cards, pureSlot, 0);
  const odds100 = summarizePackOdds(cards, pureSlot, 100);

  const ss0 = odds0.find((t) => t.id === "mythic").prob;
  const ss100 = odds100.find((t) => t.id === "mythic").prob;
  const matte0 = odds0.find((t) => t.id === "matte").prob;
  const matte100 = odds100.find((t) => t.id === "matte").prob;

  assert.ok(ss100 > ss0 * 3, `expected SS odds to grow >3x at 100 luck (${ss0} -> ${ss100})`);
  assert.ok(matte100 < matte0 * 0.65, `expected matte odds to shrink significantly (${matte0} -> ${matte100})`);
  const relic = PACK_CONFIG.find((p) => p.id === "relic");
  const relic0 = summarizePackOdds(cards, relic, 0);
  const relic100 = summarizePackOdds(cards, relic, 100);
  assert.ok(relic100.find((t) => t.id === "mythic").prob > relic0.find((t) => t.id === "mythic").prob * 3);
  assert.ok(relic100.find((t) => t.id === "matte").prob < relic0.find((t) => t.id === "matte").prob * 0.72);
  // Dual-track: luck alone does NOT inflate alt-art chance; dedicated altMult & 004 burst window do!
  assert.equal(Number(computeEffectiveAltChance(0.04, 0).toFixed(2)), 0.04);
  assert.equal(Number(computeEffectiveAltChance(0.04, 100).toFixed(2)), 0.04);
  assert.equal(Number(computeEffectiveAltChance(0.04, 0, { altBurstMult: 2.5 }).toFixed(2)), 0.10);
  // 013 passbook floor scales cleanly 15..51 by card level; 025 dice stays fixed 5 charges (upgrades scale rewards)
  assert.equal(passbookFloorForLevel(1), 15);
  assert.equal(passbookFloorForLevel(7), 51);
  assert.equal(riskDiceMaxChargesForLevel(1), 5);
  assert.equal(riskDiceMaxChargesForLevel(7), 5);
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

test("luck always accrues in the background (013 no longer gates it) and resets to the relic floor", () => {
  const byId = new Map(cards.map((c) => [c.id, c]));
  const lowCard = cards.find((c) => ["E", "F", "G", "H"].includes(c.rank));
  const ssCard = cards.find((c) => c.type === "slot" && c.rank === "SS" && c.id !== ANGEL_BREATH_CARD_ID && c.id !== BLUE_PLANET_CARD_ID);

  // v4: without 013 luck still accrues (the meter is just hidden until 013 is in Book!)
  const hidden = computeNextLuck({
    currentLuck: 0,
    draws: [{ id: lowCard.id, variant: "normal" }],
    catalogById: byId,
    ownedCardIdsBefore: new Set(["022"]),
    hasPassbook: false,
  });
  assert.equal(hidden.luckUnlocked, true);
  assert.ok(hidden.nextLuck > 0);
  assert.equal(hidden.luckReset, false);

  // strictPassbook / hasPassbook are accepted but no longer gate gains
  const strictNoPassbook = computeNextLuck({
    currentLuck: 0,
    draws: [{ id: lowCard.id, variant: "normal" }],
    catalogById: byId,
    ownedCardIdsBefore: new Set(["022"]),
    hasPassbook: false,
    strictPassbook: true,
    customFloor: 0,
  });
  assert.equal(strictNoPassbook.luckUnlocked, true);
  assert.equal(strictNoPassbook.nextLuck, hidden.nextLuck);

  const r1 = computeNextLuck({
    currentLuck: 0,
    draws: [{ id: lowCard.id, variant: "normal" }],
    catalogById: byId,
    ownedCardIdsBefore: new Set([LUCK_PASSBOOK_CARD_ID]),
    hasPassbook: true,
  });
  assert.equal(r1.luckUnlocked, true);
  assert.equal(r1.nextLuck, hidden.nextLuck);
  assert.equal(r1.hitJackpot, false);

  const rDup = computeNextLuck({
    currentLuck: 0,
    draws: [{ id: lowCard.id, variant: "normal" }],
    catalogById: byId,
    ownedCardIdsBefore: new Set(["022", lowCard.id]),
  });
  assert.ok(rDup.nextLuck > hidden.nextLuck);

  // Without lucky floor relics, jackpot resets to 0
  const rJackpot = computeNextLuck({
    currentLuck: 60,
    draws: [{ id: ssCard.id, variant: "normal" }],
    catalogById: byId,
    ownedCardIdsBefore: new Set(["022"]),
  });
  assert.equal(rJackpot.nextLuck, 0);
  assert.equal(rJackpot.hitJackpot, true);
  assert.equal(rJackpot.luckReset, true);
  assert.deepEqual(rJackpot.floorContributors, []);

  // 013 itself refills 10% on reset (ownership fallback when no customFloor is passed)
  const rPassbook = computeNextLuck({
    currentLuck: 60,
    draws: [{ id: ssCard.id, variant: "normal" }],
    catalogById: byId,
    ownedCardIdsBefore: new Set([LUCK_PASSBOOK_CARD_ID]),
    hasPassbook: true,
  });
  assert.equal(rPassbook.nextLuck, 10);
  assert.deepEqual(rPassbook.floorContributors.map((c) => c.id), [LUCK_PASSBOOK_CARD_ID]);

  // Book!-aware callers pass customFloor, which wins over ownership
  const rCustom = computeNextLuck({
    currentLuck: 100,
    draws: [{ id: lowCard.id, variant: "normal" }],
    catalogById: byId,
    ownedCardIdsBefore: new Set([LUCK_PASSBOOK_CARD_ID]),
    strictPassbook: true,
    customFloor: 26,
    customFloorContributors: [{ id: PALADIN_CARD_ID, bonus: 16 }],
  });
  assert.equal(rCustom.consumedMaxLuck, true);
  assert.equal(rCustom.nextLuck, 26);
  assert.deepEqual(rCustom.floorContributors.map((c) => c.id), [PALADIN_CARD_ID]);

  // Consumable S-rank battle spell (e.g. 1021 强夺) does NOT reset accumulated Luck, while SS spell (1036 神眼) DOES!
  const rSpellS = computeNextLuck({
    currentLuck: 60,
    draws: [{ id: "1021", variant: "normal" }],
    catalogById: byId,
    ownedCardIdsBefore: new Set([LUCK_PASSBOOK_CARD_ID]),
    hasPassbook: true,
  });
  assert.equal(rSpellS.hitJackpot, false);
  assert.equal(rSpellS.luckReset, false);
  assert.ok(rSpellS.nextLuck >= 60);

  const rSpellSS = computeNextLuck({
    currentLuck: 60,
    draws: [{ id: "1036", variant: "normal" }],
    catalogById: byId,
    ownedCardIdsBefore: new Set([LUCK_PASSBOOK_CARD_ID]),
    hasPassbook: true,
  });
  assert.equal(rSpellSS.hitJackpot, true);
  assert.equal(rSpellSS.luckReset, true);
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

test("Risky Dice stays locked until owning 025, then unlocks 5/5 charges and preserves partial cooldown", () => {
  const t0 = 1_000_000;
  const lockedInit = computeDiceState({ diceAccrualAt: null, now: t0, ownsDice: false });
  assert.equal(lockedInit.unlocked, false);
  assert.equal(lockedInit.charges, 0);
  const lockedConsume = computeDiceConsume({ diceAccrualAt: null, now: t0, ownsDice: false });
  assert.equal(lockedConsume.allowed, false);
  assert.equal(lockedConsume.locked, true);

  // Once 025 is owned, unlocks immediately at full 5/5 charges with 2-minute cooldown
  const ownedInit = computeDiceState({ diceAccrualAt: null, now: t0, ownsDice: true });
  assert.equal(ownedInit.unlocked, true);
  assert.equal(ownedInit.charges, 5);
  assert.equal(ownedInit.maxCharges, 5);
  assert.equal(ownedInit.intervalMs, RISK_DICE_CHARGE.ownedIntervalMs);
  assert.equal(ownedInit.isFull, true);

  // First throw from full starts timer cleanly
  const r1 = computeDiceConsume({ diceAccrualAt: null, now: t0, ownsDice: true });
  assert.equal(r1.allowed, true);
  assert.equal(r1.state.charges, 4);
  assert.equal(r1.state.nextInMs, RISK_DICE_CHARGE.ownedIntervalMs);

  // Wait 60s and throw again -> 3 charges left, remaining cooldown 60s (preserved!)
  const t1 = t0 + 60_000;
  const r2 = computeDiceConsume({ diceAccrualAt: r1.nextAccrualAt, now: t1, ownsDice: true });
  assert.equal(r2.allowed, true);
  assert.equal(r2.state.charges, 3);
  assert.equal(r2.state.nextInMs, RISK_DICE_CHARGE.ownedIntervalMs - 60_000);

  // Spend remaining 3 charges -> 0 left
  let cur = r2;
  for (let i = 0; i < 3; i += 1) {
    cur = computeDiceConsume({ diceAccrualAt: cur.nextAccrualAt, now: t1, ownsDice: true });
    assert.equal(cur.allowed, true);
  }
  assert.equal(cur.state.charges, 0);

  // Next immediate throw blocked by cooldown
  const blocked = computeDiceConsume({ diceAccrualAt: cur.nextAccrualAt, now: t1, ownsDice: true });
  assert.equal(blocked.allowed, false);
  assert.equal(blocked.locked, false);
  assert.equal(blocked.state.charges, 0);

  // Advance remaining interval -> 1 charge restored
  const restored = computeDiceState({
    diceAccrualAt: cur.nextAccrualAt,
    now: t1 + (RISK_DICE_CHARGE.ownedIntervalMs - 60_000),
    ownsDice: true,
  });
  assert.equal(restored.charges, 1);
});

test("internal progression always drops 013 before 025, guaranteeing 013 within 10 draws and 025 within 20 draws", () => {
  const relic = PACK_CONFIG.find((p) => p.id === "relic");
  const pureSlot = PACK_CONFIG.find((p) => p.id === "pure_slot");
  const publicOdds = summarizePackOdds(cards, pureSlot, 0);
  const publicSatin = publicOdds.find((t) => t.id === "satin").prob;
  assert.ok(publicSatin > 0.5 && publicSatin < 0.7);

  // Worst-case RNG (always 0.999 -> never hits soft roll early):
  //  - 025 MUST NEVER appear before 013
  //  - 013 MUST appear by draw 10
  //  - 025 MUST appear by draw 20
  const ownedWorst = new Set(["022"]);
  let passbookAt = -1;
  let diceAt = -1;
  for (let i = 0; i < 20; i += 1) {
    const draws = drawPack(cards, relic, () => 0.999, 0.04, {
      luck: 0,
      ownedCardIds: ownedWorst,
      priorPaidDraws: i,
    });
    const id = draws[0].id;
    if (id === RISK_DICE_CARD_ID) {
      assert.ok(ownedWorst.has(LUCK_PASSBOOK_CARD_ID), "025 must NEVER be drawn before 013");
      if (diceAt < 0) diceAt = i + 1;
    }
    if (id === LUCK_PASSBOOK_CARD_ID && passbookAt < 0) {
      passbookAt = i + 1;
    }
    ownedWorst.add(id);
  }
  assert.equal(passbookAt, PASSBOOK_PITY_DRAWS, `expected 013 hard pity at draw 10, got ${passbookAt}`);
  assert.equal(diceAt, RISK_DICE_PITY_DRAWS, `expected 025 hard pity at draw 20, got ${diceAt}`);

  // Lucky RNG (0.01): 013 can drop on draw 1, and 025 can drop early (draw 2) right after 013!
  const ownedLucky = new Set(["022"]);
  const d1 = drawPack(cards, relic, () => 0.01, 0.04, { luck: 0, ownedCardIds: ownedLucky, priorPaidDraws: 0 });
  assert.equal(d1[0].id, LUCK_PASSBOOK_CARD_ID);
  ownedLucky.add(d1[0].id);
  const d2 = drawPack(cards, relic, () => 0.01, 0.04, { luck: 0, ownedCardIds: ownedLucky, priorPaidDraws: 1 });
  assert.equal(d2[0].id, RISK_DICE_CARD_ID);

  // Strict ordering check across a 3-card slot_trio pack even when probing all 100 uniform RNG quantiles without 013
  const trio = PACK_CONFIG.find((p) => p.id === "slot_trio");
  for (let q = 0; q < 100; q += 1) {
    let seq = 0;
    const rng = () => ((q + 0.5) / 100 + seq++ * 0.001) % 0.999;
    const ownedProbe = new Set(["022"]);
    const d = drawPack(cards, trio, rng, 0.04, { luck: 0, ownedCardIds: ownedProbe, priorPaidDraws: 0 });
    let seen013 = false;
    for (const item of d) {
      if (item.id === LUCK_PASSBOOK_CARD_ID) seen013 = true;
      if (item.id === RISK_DICE_CARD_ID) {
        assert.equal(seen013, true, "025 cannot appear earlier in a pack than 013");
      }
    }
  }

  // Multi-card packs count as 1 paid pack toward 013/025 pity (not 3 draws), and free vouchers skip pity
  const trioBeforePity = drawPack(cards, trio, () => 0.999, 0.04, {
    luck: 0,
    ownedCardIds: new Set(["022"]),
    priorPaidOpenings: PASSBOOK_PITY_DRAWS - 2, // 9th paid pack -> still below 10-pack hard pity even with 3 cards!
  });
  assert.ok(!trioBeforePity.some((d) => d.id === LUCK_PASSBOOK_CARD_ID), "3-card pack at paid pack #9 must not prematurely hit 10-pack pity");

  const trioFreeAtPity = drawPack(cards, trio, () => 0.999, 0.04, {
    luck: 0,
    ownedCardIds: new Set(["022"]),
    priorPaidOpenings: PASSBOOK_PITY_DRAWS - 1,
    isPaidPack: false,
  });
  assert.ok(!trioFreeAtPity.some((d) => d.id === LUCK_PASSBOOK_CARD_ID), "free voucher pack must not trigger paid pity");

  const trioPaidAtPity = drawPack(cards, trio, () => 0.999, 0.04, {
    luck: 0,
    ownedCardIds: new Set(["022"]),
    priorPaidOpenings: PASSBOOK_PITY_DRAWS - 1,
    isPaidPack: true,
  });
  assert.equal(trioPaidAtPity[0].id, LUCK_PASSBOOK_CARD_ID, "10th paid pack guarantees 013");
});

test("lucky floor relics (013/017/020/084) raise reset starting luck and list bounce contributors", () => {
  const byId = new Map(cards.map((c) => [c.id, c]));
  const ssCard = cards.find((c) => c.id === "000");
  const bCard = cards.find((c) => c.type === "slot" && c.rank === "B");

  // Single 5% floor relic (084) without 013
  const floor1 = computeLuckyFloor(new Set(["022", PALADIN_CARD_ID]));
  assert.equal(floor1.total, 5);
  assert.deepEqual(floor1.contributors.map((c) => c.id), [PALADIN_CARD_ID]);

  // 013 itself is a +10 floor relic in v4
  const floorPassbook = computeLuckyFloor(new Set([LUCK_PASSBOOK_CARD_ID, PALADIN_CARD_ID]));
  assert.equal(floorPassbook.total, 15);
  assert.deepEqual(floorPassbook.contributors.map((c) => c.id), [LUCK_PASSBOOK_CARD_ID, PALADIN_CARD_ID]);

  // Multiple relics accumulate cleanly (+10 +10 +5 +5 = 30%)
  const ownedMulti = new Set([LUCK_PASSBOOK_CARD_ID, PALADIN_CARD_ID, MOOD_CLOCK_CARD_ID, ANGEL_BREATH_CARD_ID]);
  const resetMulti = computeNextLuck({
    currentLuck: 80,
    draws: [{ id: ssCard.id, variant: "normal" }],
    catalogById: byId,
    ownedCardIdsBefore: ownedMulti,
    hasPassbook: true,
  });
  assert.equal(resetMulti.hitJackpot, true);
  assert.equal(resetMulti.luckReset, true);
  assert.equal(resetMulti.nextLuck, 30);
  assert.equal(resetMulti.floorTotal, 30);
  assert.deepEqual(
    resetMulti.floorContributors.map((c) => c.id),
    [LUCK_PASSBOOK_CARD_ID, ANGEL_BREATH_CARD_ID, MOOD_CLOCK_CARD_ID, PALADIN_CARD_ID],
  );

  // 079 / 098 / 081 no longer raise the floor in v4
  const allFloor = computeLuckyFloor(new Set([
    LUCK_PASSBOOK_CARD_ID,
    PALADIN_CARD_ID,
    MOOD_CLOCK_CARD_ID,
    RAINBOW_DIAMOND_CARD_ID,
    SILVER_HOUND_CARD_ID,
    BLUE_PLANET_CARD_ID,
    ANGEL_BREATH_CARD_ID,
  ]));
  assert.equal(allFloor.total, 30);
  assert.equal(allFloor.contributors.length, 4);
  assert.equal(computeLuckyFloor(new Set([RAINBOW_DIAMOND_CARD_ID, SILVER_HOUND_CARD_ID, BLUE_PLANET_CARD_ID])).total, 0);

  // 017 Angel's Breath + dedicated altMult / 004 burst window scale full-art independently of luck
  assert.equal(Number(computeEffectiveAltChance(0.04, 0, { hasAngelBreath: true }).toFixed(2)), 0.06);
  const withBurst = computeEffectiveAltChance(0.04, 100, { hasAngelBreath: true, altMult: 1.5, altBurstMult: 2 });
  assert.ok(Math.abs(withBurst - (1 - 0.94 ** 3)) < 1e-12);

  // 098 Silver Hound grants extra luck on duplicate draws once 013 is owned
  const dupBase = computeNextLuck({
    currentLuck: 0,
    draws: [{ id: bCard.id, variant: "normal" }],
    catalogById: byId,
    ownedCardIdsBefore: new Set([LUCK_PASSBOOK_CARD_ID, bCard.id]),
    hasPassbook: true,
    hasSilverHound: false,
  });
  const dupHound = computeNextLuck({
    currentLuck: 0,
    draws: [{ id: bCard.id, variant: "normal" }],
    catalogById: byId,
    ownedCardIdsBefore: new Set([LUCK_PASSBOOK_CARD_ID, bCard.id, SILVER_HOUND_CARD_ID]),
    hasPassbook: true,
    hasSilverHound: true,
  });
  assert.ok(dupHound.nextLuck > dupBase.nextLuck);
  assert.equal(dupHound.silverHoundBonus, true);

  // Special ability registry keeps every entry; only 013/017/020/084 still claim a floor
  for (const id of [
    LUCK_PASSBOOK_CARD_ID,
    PALADIN_CARD_ID,
    MOOD_CLOCK_CARD_ID,
    RAINBOW_DIAMOND_CARD_ID,
    SILVER_HOUND_CARD_ID,
    BLUE_PLANET_CARD_ID,
    ANGEL_BREATH_CARD_ID,
  ]) {
    const eff = getSpecialCardEffect(id);
    assert.equal(eff?.kind, "aura");
    assert.ok(eff?.summary.length > 10);
  }
  assert.equal(getSpecialCardEffect(LUCK_PASSBOOK_CARD_ID).floorBonus, 15);
  assert.match(getSpecialCardEffect(LUCK_PASSBOOK_CARD_ID).summary, /15 点/);
  for (const id of [RAINBOW_DIAMOND_CARD_ID, SILVER_HOUND_CARD_ID, BLUE_PLANET_CARD_ID]) {
    const eff = getSpecialCardEffect(id);
    assert.equal(eff.floorBonus, undefined);
    assert.doesNotMatch(eff.summary, /初始幸运|回涌/);
  }
  for (const id of [RISK_DICE_CARD_ID, "022"]) {
    const eff = getSpecialCardEffect(id);
    assert.equal(eff?.kind, "active");
    assert.ok(eff?.summary.length > 10);
  }
});
