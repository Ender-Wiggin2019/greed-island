import test from "node:test";
import assert from "node:assert/strict";
import { hairGrowthBonus } from "../cards/slot/069-hair-tonic.ts";
import { computeEffectiveAltChance } from "../game-rules.js";
import { evaluateBookPipeline } from "./book-pipeline.ts";
import { journeyGaugeMax } from "./event-engine.ts";
import {
  anyChance, chanceLabel, productionSpeed, productionStrength, repeatedChance,
} from "./effect-scaling.ts";
import { quoteProduction } from "./production-preview.ts";
import {
  applyOfflineProduction, evaluateActiveBuffs, evaluateWidgetViews, interactWithWidget,
  type WidgetEngineBookState,
} from "./widgets-engine.ts";

const now = 1_800_000_000_000;
const minute = 60_000;
const ctx = { now, basePages: 8, random: () => 0.95 };

test("074 pays the printed amount per active card at every level and book size", () => {
  for (const n of [0, 1, 3, 4, 8, 11, 20, 21, 40, 60, 112]) {
    const deck = [...Array.from({ length: n }, (_, i) => `helper-${i}`), "074", "022"];
    for (const [xp, pct] of [[0, 1], [2, 1.2], [64, 2.2]]) {
      const book = evaluateBookPipeline({ deck, basePages: 114, cardExp: { "074": xp } });
      const bonus = Number((n * pct).toFixed(1));
      assert.equal(book.overCapacity, false);
      assert.equal(book.byCardId.get("022")?.effectiveMult, Number((1 + bonus / 100).toFixed(3)));
      const link = book.auraLinks.find(a => a.fromCardId === "074");
      assert.equal(link?.label, n ? `挚友共鸣 +${bonus}%` : undefined);
    }
  }
});

test("016 grants flat EXP only to immediate left/right neighbors, and 069 grows equally with each successful collection", () => {
  for (const [xp, bonus] of [[0, 1], [2, 2], [6, 3], [14, 4], [26, 5], [42, 6], [64, 7]]) {
    const buffs = evaluateActiveBuffs({ deck: ["helper-left", "016", "helper-right", "helper-far"], cardExp: { "016": xp } }, { ...ctx, basePages: 114 });
    assert.equal(buffs.growthExpMult, 1);
    assert.equal(buffs.growthExpBonusByCardId["helper-left"], bonus);
    assert.equal(buffs.growthExpBonusByCardId["helper-right"], bonus);
    assert.equal(buffs.growthExpBonusByCardId["helper-far"], undefined);
  }
  const awardState: WidgetEngineBookState = {
    deck: ["022", "016", "063"],
    cardExp: { "016": 0 },
    widgets: { "063": { cardId: "063", cooldownUntil: 0 } },
  };
  const award = interactWithWidget(
    awardState,
    { cardId: "063", action: "primary", choice: "growth", targetCardId: "022" },
    { ...ctx, ownedCardIds: new Set(["022", "016", "063"]) },
  );
  assert.equal(award.expAwards[0]?.amount, 3, "Lv.1 meal +2 plus the adjacent 016 +1");
  assert.equal(awardState.cardExp?.["022"], 3);
  for (const n of [1, 3, 4, 7, 12, 21, 40, 80, 114]) {
    assert.ok(Math.abs(hairGrowthBonus(n) - n * .001) < 1e-10);
  }
  assert.equal(hairGrowthBonus(1000), 1);
});

test("000 raises a target's primary level without promoting its secondary affix", () => {
  const v5Affixes = { "022": { unlocked: [{ id: "amplify" as const, rank: "A" as const }], equipped: ["amplify" as const] } };
  const withoutRuler = evaluateBookPipeline({
    deck: ["022"],
    basePages: 6,
    cardExp: { "022": 2 },
    v5Affixes,
  });
  const withRuler = evaluateBookPipeline({
    deck: ["000", "022"],
    basePages: 6,
    cardExp: { "022": 2 },
    v5Affixes,
  });
  const plain = withoutRuler.byCardId.get("022")!;
  const blessed = withRuler.byCardId.get("022")!;
  assert.equal(plain.effectiveLevel, 2);
  assert.equal(blessed.effectiveLevel, 3, "000 adds one primary-effect level at every target level");
  assert.equal(blessed.subMods.amplifyMult, 1.1, "000 must not upgrade an A secondary affix to S");
  assert.equal(blessed.subMods.equippedDescriptors[0]?.rank, "A");
  const badge = evaluateActiveBuffs({ deck: ["000", "022"] }, ctx).badges.find(b => b.cardId === "000");
  assert.equal(badge?.detail, "使出战中其他卡牌的主效果提升一级（无视上限）。");
});

test("069 counts a three-unit payout once and ignores views and empty claims", () => {
  const book: WidgetEngineBookState = {
    deck: ["069"],
    widgets: { "069": { cardId: "069", accrualAt: now - 15 * minute, custom: { hairStacks: 99 } } },
  };
  const stacks = () => book.widgets?.["069"]?.custom?.hairStacks;
  const claim = () => interactWithWidget(book, { cardId: "069", action: "primary" }, ctx);
  for (let i = 0; i < 2; i++) {
    assert.equal(evaluateWidgetViews(book, ctx).find(v => v.cardId === "069")?.previewCoins, 33);
    assert.equal(stacks(), 99);
  }
  assert.equal(claim().coinsDelta, 33);
  assert.equal(stacks(), 100);
  assert.throws(claim, { code: "NO_CHARGES" });
  assert.equal(stacks(), 100);
});

test("team haste adds the printed percentages even across 30 points", () => {
  const buffs = evaluateActiveBuffs({
    deck: ["047", "037", "026", "022"], widgets: { "037": { cardId: "037", hatched: true } },
    activeTempBuffs: [{ id: "meal", cardId: "063", kind: "speed_boost", value: .3, label: "", detail: "", accent: "sun" }],
  }, ctx);
  assert.equal(buffs.widgetSpeedMult, 1.51, "10 + 6 + 5 permanent points plus the full 30-point meal");
});

test("the opening is preserved, a deliberate six-card Lv.1 formation earns 65 per cycle or 196 for three", () => {
  for (const [deck, expected, stored] of [
    [["022"], 16, 48],
    [["001", "022"], 32, 96],
    [["001", "035", "022"], 40, 120],
    [["001", "035", "030", "048", "049", "022"], 65, 196],
  ] as Array<[string[], number, number]>) {
    const book: WidgetEngineBookState = {
      deck, cushionTargetId: "022",
      widgets: { "022": { cardId: "022", accrualAt: now - 15 * minute } },
    };
    const buffs = evaluateActiveBuffs(book, ctx);
    const before = structuredClone(book);
    const quote = quoteProduction(book, "022", buffs, new Set(deck), new Set());
    assert.deepEqual(book, before, "viewing the quote must not consume progress or randomness");
    assert.equal(quote?.coins, expected);
    assert.equal(quote?.intervalMs, 5 * minute);
    const view = evaluateWidgetViews(book, ctx).find(v => v.cardId === "022");
    assert.equal(view?.previewCoins, stored);
    const claim = interactWithWidget(book, { cardId: "022", action: "primary" }, ctx);
    assert.equal(claim.coinsDelta, stored);
  }
});

test("moving a producer never changes its share of a global bonus or its base output", () => {
  const p = evaluateBookPipeline({ deck: ["022", "013", "099", "009", "089", "006", "008", "060"], basePages: 8 });
  assert.deepEqual(p.slots.map(slot => slot.isTimedProducer), [true, false, false, true, false, true, true, true]);
  assert.equal(productionStrength(2, 1.5, true), 2.5);
  assert.equal(productionStrength(2, 1.5, false), 3);
  assert.equal(productionSpeed(2, 1.5, true), 2.5);
  assert.equal(productionSpeed(2, 1.5, false), 3);
  for (const timed of [true, false]) {
    const ordinary = productionStrength(2, 1.5, timed);
    assert.ok(Math.abs(productionStrength(2, 1.5 * .85, timed, .85) - ordinary * .85) < 1e-7);
  }
  const others = ["006", "008", "009", "046", "060", "069", "078", "093", "673"];
  for (let i = 0; i <= others.length; i++) {
    const deck = [...others];
    deck.splice(i, 0, "022");
    for (const withBuff of [false, true]) {
      const state = { deck: withBuff ? ["049", ...deck] : deck };
      const buffs = evaluateActiveBuffs(state, { ...ctx, basePages: 20 });
      assert.equal(quoteProduction(state, "022", buffs, new Set(), new Set())?.coins, withBuff ? 19 : 16);
    }
  }
});

test("luck is never advertised as guaranteed, explicit guarantees stay guaranteed", () => {
  assert.equal(repeatedChance(0.22, 1), 0.22);
  assert.equal(repeatedChance(1, 0.5), 1);
  assert.equal(repeatedChance(0, 20), 0);
  assert.equal(anyChance(0, 0.2, 1), 1);
  assert.ok(Math.abs(anyChance(0.1, 0.2) - 0.28) < 1e-12);
  const high = repeatedChance(0.9, 100);
  assert.ok(high < 1);
  assert.equal(chanceLabel(high), ">99.9%");
  assert.equal(chanceLabel(1), "100%");
  assert.equal(chanceLabel(0.00001), "<0.1%");
  const boosts = { altMult: 3, altBurstMult: 2 };
  assert.ok(Math.abs(computeEffectiveAltChance(.22, 0, boosts) - (1 - .78 ** 6)) < 1e-9);
  assert.equal(computeEffectiveAltChance(1, 0, boosts), 1);
});

test("a mimicked rainbow shares only half of the inherited insight, never half of the owner's own affix", () => {
  const pipeline = evaluateBookPipeline({
    deck: ["079", "022", "035", "009"],
    widgets: { "035": { cardId: "035", targetCardId: "079" } },
    v5Affixes: { "022": { unlocked: [{ id: "insight", rank: "SS" }], equipped: ["insight"] } },
    basePages: 5,
  });
  assert.equal(pipeline.byCardId.get("022")?.subMods.growthMult, 2);
  assert.equal(pipeline.byCardId.get("009")?.subMods.growthMult, 1.5);
});

test("only a real harvest target can set the ten-pull multiplier record", () => {
  const common = { basePages: 6, cardExp: { "001": 24, "035": 64, "074": 54 } };
  const fixed = evaluateBookPipeline({ ...common, deck: ["001", "035", "048", "074", "598"] });
  assert.ok(fixed.byCardId.get("598")!.effectiveMult > 1);
  assert.equal(fixed.maxActiveEffectiveMult, 1);
  const real = evaluateBookPipeline({ ...common, deck: ["001", "035", "048", "074", "022"] });
  assert.equal(real.maxActiveEffectiveMult, real.byCardId.get("022")?.effectiveMult);
  assert.equal(real.maxActiveEffectiveMult, 4.931, "(1 + .30 + .066) × (1 + 1.50 + 1.11)");
});

test("026 retains its level-specific offline bonus even in later production slots", () => {
  const state: WidgetEngineBookState = {
    deck: ["026", "022", "006"], cardExp: { "026": 54 },
    widgets: { "006": { cardId: "006", accrualAt: now - 100_000 } },
  };
  const buffs = evaluateActiveBuffs(state, ctx);
  assert.equal(buffs.offlineSpeedMult, 1.98);
  assert.equal(buffs.offlineExtraSpeed, .93);
  applyOfflineProduction(state, { offlineSince: now - 100_000, offlineUntil: now }, ctx);
  const extra = Math.round(100_000 * (1.98 / 1.05 - 1));
  assert.equal(state.widgets?.["006"].accrualAt, now - 100_000 - extra);
});

test("the second map improves the real gauge past the former 50% floor without allowing zero-cost journeys", () => {
  const lv = { "101": 48, "035": 64 };
  const map = evaluateActiveBuffs({ deck: ["101"], cardExp: lv }, ctx);
  const pair = evaluateActiveBuffs({ deck: ["101", "035"], cardExp: lv }, ctx);
  assert.equal(map.eventGaugeThresholdMult, .56);
  assert.ok(pair.eventGaugeThresholdMult > 0 && pair.eventGaugeThresholdMult < 0.5);
  assert.equal(journeyGaugeMax(10, pair.eventGaugeThresholdMult), 55);
  assert.equal(journeyGaugeMax(10, .001), 1);
});

test("a photograph needs an on-field source and can be printed once, never from its own print", () => {
  const book: WidgetEngineBookState = {
    deck: ["022"], widgets: { "022": { cardId: "022", charges: 3, accrualAt: now } },
  };
  interactWithWidget(book, { cardId: "022", action: "primary" }, ctx);
  assert.equal(book.stats?.lastBigCoinGain, undefined);
  book.deck!.push("056");
  const take = (id: string, minutes: number) => interactWithWidget(book, { cardId: id, action: "primary" }, { ...ctx, now: now + minutes * minute });
  assert.throws(() => take("056", 1), { code: "PHOTO_EMPTY" });
  take("022", 10);
  take("022", 15);
  assert.equal(book.stats?.lastBigCoinGain, 32);
  assert.equal(take("056", 15).coinsDelta, 16);
  assert.equal(book.widgets?.["056"].cooldownUntil, now + 27 * minute);
  assert.equal(book.stats?.lastBigCoinGain, 0);
  assert.throws(() => take("056", 27), { code: "PHOTO_EMPTY" });
  assert.equal(book.stats?.maxSingleHarvestCoins, 48);
});

test("Panda records the largest child, never the sum or an empty tip", () => {
  const book: WidgetEngineBookState = {
    deck: ["099", "056", "009", "022"],
    widgets: { "009": { cardId: "009", charges: 6, accrualAt: now }, "022": { cardId: "022", charges: 3, accrualAt: now } },
  };
  const take = () => interactWithWidget(book, { cardId: "099", action: "primary" }, ctx);
  const result = take();
  assert.deepEqual(result.freePacks, {});
  assert.equal(book.stats?.maxSingleHarvestCoins, 300);
  assert.equal(book.stats?.lastBigCoinGain, 300);
  assert.equal(result.coinsDelta, 300 + 48 + 12 + Math.round((300 + 48) * .05));
  assert.equal(evaluateWidgetViews(book, { ...ctx, now: now + minute * 4 }).find(v => v.cardId === "099")?.ready, false);
  assert.throws(() => interactWithWidget(book, { cardId: "099", action: "primary" }, { ...ctx, now: now + minute * 4 }), { code: "PANDA_EMPTY" });
});

test("all ten income positions quote the actual amount for one new cycle or the chosen parcel", () => {
  for (const id of ["006", "008", "009", "022", "046", "060", "069", "078", "093", "673"]) {
    const owned = new Set(["048", "049", id, "1217"]);
    const book: WidgetEngineBookState = {
      deck: ["049", "048", id],
      widgets: { [id]: { cardId: id, accrualAt: now, custom: id === "008" ? { fishCount: 2 } : {} } },
    };
    const context = { ...ctx, ownedCardIds: owned };
    const buffs = evaluateActiveBuffs(book, context);
    const quote = quoteProduction(book, id, buffs, owned, new Set())!;
    assert.ok(quote?.intervalMs > 0, id);
    const after = { ...context, now: now + quote.intervalMs };
    const view = evaluateWidgetViews(book, after).find(v => v.cardId === id);
    assert.equal(view?.previewCoins, quote.coins, id);
    const delivered = interactWithWidget(book, {
      cardId: id, action: id === "008" ? "pond_harvest" : "primary", choice: "coins",
    }, after);
    assert.equal(delivered.coinsDelta, quote.coins, id);
  }
});
