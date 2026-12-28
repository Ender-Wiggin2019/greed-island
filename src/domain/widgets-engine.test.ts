import test from "node:test";
import assert from "node:assert/strict";
import {
  EGG_WIDGET_IDS,
  WIDGET_CARD_IDS,
  WIDGET_MANIFESTS,
  creditTaxGauntlet,
  evaluateActiveBuffs,
  ticketDiscount,
  evaluateSleepClockStatus,
  evaluateWidgetViews,
  interactWithWidget,
  onPackOpenedWidgetsHook,
  resolveGenieCardWishPlan,
  touchSleepClockAction,
  type WidgetEngineBookState,
} from "./widgets-engine.ts";
import { CARD_CATALOG } from "./cards-catalog.ts";
import { RESERVED_EVENT_CARD_IDS } from "../pack-ladder.js";
import { commitBookPresetDraft } from "./book-presets.ts";
import { applyRiskDiceRoll } from "../game-rules.js";
import { ECONOMY } from "./economy-config.ts";
import { applyPostEventPassives, normalizeEventGauge, VILLAGER_JOURNEY_COINS } from "./event-engine.ts";

test("photo payouts cap historical rewards and Blue Planet shares its treasury cap with mimicry", () => {
  const photo: WidgetEngineBookState = { deck: ["056"], stats: { lastBigCoinGain: 2_000_000 } };
  const photoResult = interactWithWidget(photo, { cardId: "056", action: "primary" }, { now: 2_000_000, random: () => 0 });
  assert.equal(photoResult.coinsDelta, 90);
  assert.equal(photo.stats?.lastBigCoinGain, 2_000_000);

  const buffs = evaluateActiveBuffs({
    deck: ["048", "081", "035", "076"],
    widgets: { "035": { cardId: "035", targetCardId: "081" } },
  }, { now: 2_000_000, basePages: 6, ownedCardIds: Array.from({ length: 140 }, (_, i) => String(i)) });
  assert.equal(buffs.treasuryCoinMult, 1.48);
  assert.ok((buffs.pipeline.byCardId.get("076")?.effectiveMult ?? 0) > 2, "gem aura still applies");
});

test("a full tree awards usable vouchers even with a stale pack list, and hidden E-H companions boost 008/046 silently", () => {
  const now = 2_000_000;
  const state: WidgetEngineBookState = {
    deck: ["009", "008", "046"],
    unlockedPacks: ["relic", "wilds"],
    widgets: {
      "009": { cardId: "009", charges: 6, accrualAt: now },
      "008": { cardId: "008", charges: 0, accrualAt: now, custom: { fishCount: 10 } },
      "046": { cardId: "046", charges: 2, accrualAt: now },
    },
  };

  assert.deepEqual(interactWithWidget(state, { cardId: "009", action: "primary" }, { now }).freePacks, { relic: 1 });

  // 008 pond + hidden 1217 加路加打 gives ×1.25 fish coins
  const basePondState: WidgetEngineBookState = {
    deck: ["008"],
    widgets: { "008": { cardId: "008", charges: 0, accrualAt: now, custom: { fishCount: 10 } } },
  };
  const basePond = interactWithWidget(basePondState, { cardId: "008", action: "pond_harvest" }, { now, ownedCardIds: new Set(["008"]) });
  const eggPond = interactWithWidget(state, { cardId: "008", action: "pond_harvest" }, { now, ownedCardIds: new Set(["008", "1217"]) });
  assert.ok(eggPond.coinsDelta > basePond.coinsDelta);
  assert.match(eggPond.statusText, /加路加打/);

  // 046 gold dust girl + hidden 406 guard gives ×1.2 coins
  const baseGirlState: WidgetEngineBookState = {
    deck: ["046"],
    widgets: { "046": { cardId: "046", charges: 2, accrualAt: now } },
  };
  const baseGirl = interactWithWidget(baseGirlState, { cardId: "046", action: "primary" }, { now, ownedCardIds: new Set(["046"]) });
  const eggGirl = interactWithWidget(state, { cardId: "046", action: "primary" }, { now, ownedCardIds: new Set(["046", "unnumbered-gold-dust-girl-guard"]) });
  assert.ok(eggGirl.coinsDelta > baseGirl.coinsDelta);
  assert.match(eggGirl.statusText, /护卫/);
});

test("simplified pocket creatures (049/050/051) have zero stance clutter and scale with 001 一坪的密林", () => {
  const now = 2_000_000;
  // 001 on the LEFT of 049/050/051 doubles all 3 creatures!
  const state: WidgetEngineBookState = {
    deck: ["001", "049", "050", "051", "096"],
    widgets: {
      "096": { cardId: "096", cooldownUntil: now + 120_000 },
    },
    cardExp: { "049": 0, "050": 0, "051": 0 },
  };

  const mods = evaluateActiveBuffs(state, { now, basePages: 6 });
  // Base 049 is +20% treasury gold; doubled by 001 -> +40% (treasuryCoinMult = 1.4)!
  assert.equal(mods.treasuryCoinMult, 1.4);
  // Base 050 is ×1.4 unowned weight (+0.4); doubled by 001 -> ×1.8!
  assert.equal(mods.unownedWeightMult, 1.8);

  // 051 掌上飞龙 single-button refreshes cooldowns without stances
  const fly = interactWithWidget(state, { cardId: "051", action: "primary", targetCardId: "096" }, { now, basePages: 6 });
  assert.equal(fly.ok, true);
  assert.equal(state.widgets!["096"].cooldownUntil, 0);
});

test("unified egg hatching (037–045) keeps secrets pre-hatch, reveals diff on crack, and 007 loops cleanly every 12h", () => {
  const now = 5_000_000;
  const state: WidgetEngineBookState = {
    deck: ["037", "007"],
    widgets: {
      "037": { cardId: "037", progress: 11, accrualAt: now },
      "007": { cardId: "007", accrualAt: now - 12 * 3_600_000, custom: { pausedElapsedMs: 0 } },
    },
    cardExp: { "037": 0 },
  };

  assert.equal(EGG_WIDGET_IDS.length, 10);
  assert.ok(WIDGET_CARD_IDS.length >= 40);

  // Pre-hatch 037 does NOT emit buff badge yet
  assert.equal(evaluateActiveBuffs(state, { now }).badges.some((b) => b.cardId === "037"), false);

  // Warm 037 to 12/12 -> immediately crackable without waiting for warm cooldown!
  const warmToFull = interactWithWidget(state, { cardId: "037", action: "primary" }, { now });
  assert.equal(state.widgets!["037"].progress, 12);
  assert.equal(state.widgets!["037"].cooldownUntil, 0);
  assert.ok(warmToFull.statusText.includes("+1"));
  const [readyView] = evaluateWidgetViews(state, { now: now + 1_000, cardIds: ["037"] });
  assert.equal(readyView.actionLabel, "破壳");
  assert.equal(readyView.ready, true);
  assert.equal(readyView.cooldownRemainingMs, 0);

  const crack = interactWithWidget(state, { cardId: "037", action: "primary" }, { now: now + 1_000 });
  assert.equal(crack.meta?.unifiedHatchAnimation, true);
  assert.equal(crack.meta?.hatchedKind, "master_egg");
  assert.equal(evaluateActiveBuffs(state, { now }).badges.some((b) => b.cardId === "037"), true);

  // Simple 12h cycle 007 Pregnancy Stone births random A/S slot card and resets to 0
  const birth = interactWithWidget(state, { cardId: "007", action: "primary" }, { now, random: () => 0.3, ownedCardIds: new Set(["022"]) });
  assert.equal(birth.meta?.unifiedHatchAnimation, true);
  assert.equal(birth.grantedCards.length, 1);
  // Immediately trying again fails because cycle reset!
  assert.throws(
    () => interactWithWidget(state, { cardId: "007", action: "primary" }, { now: now + 1000 }),
    /孕育蓄力中/,
  );
});

test("master egg takes 12 manual warms (+1 each, 3-min CD), never auto-hatches passively, and cracks immediately at 12/12", () => {
  const start = 20_000_000;
  const state: WidgetEngineBookState = {
    deck: ["038"],
    widgets: {
      "038": { cardId: "038", progress: 0, accrualAt: start, cooldownUntil: 0, hatched: false, custom: {} },
    },
    cardExp: { "038": 0 },
  };

  // Even after sitting idle for 2 hours, progress stays strictly 0/12 (pure manual warming)
  const [idleView] = evaluateWidgetViews(state, { now: start + 120 * 60_000 });
  assert.equal(idleView.progressLabel, "0/12");
  assert.equal(idleView.actionLabel, "温养");
  assert.equal(idleView.ready, true);

  // First warm advances by exactly 1 step (0 -> 1) and enters 3-minute warm cooldown
  const first = interactWithWidget(state, { cardId: "038", action: "primary" }, { now: start, random: () => 0.99 });
  assert.equal(state.widgets!["038"].progress, 1);
  assert.ok(first.statusText.includes("+1"));
  assert.equal(state.widgets!["038"].cooldownUntil, start + 3 * 60_000);

  // Warming again while < 12 and in cooldown is still blocked by WIDGET_ON_COOLDOWN
  assert.throws(
    () => interactWithWidget(state, { cardId: "038", action: "primary" }, { now: start + 10_000 }),
    (err: { code?: string }) => err?.code === "WIDGET_ON_COOLDOWN",
  );

  // Remaining 11 manual warms (every 3 minutes) reach 12/12 with zero passive increments
  let t = start;
  for (let step = 2; step <= 12; step += 1) {
    t += 3 * 60_000;
    interactWithWidget(state, { cardId: "038", action: "primary" }, { now: t, random: () => 0.99 });
    assert.equal(state.widgets!["038"].progress, step);
  }
  assert.equal(state.widgets!["038"].cooldownUntil, 0);
  const [readyView] = evaluateWidgetViews(state, { now: t + 1_000 });
  assert.equal(readyView.progressLabel, "12/12");
  assert.equal(readyView.actionLabel, "破壳");
  assert.equal(readyView.ready, true);

  const crackedAfter12 = interactWithWidget(state, { cardId: "038", action: "primary" }, { now: t + 1_000 });
  assert.equal(crackedAfter12.meta?.unifiedHatchAnimation, true);
  assert.equal(crackedAfter12.meta?.hatchedKind, "master_egg");
  assert.equal(state.widgets!["038"].hatched, true);
});

test("004 美肌温泉 accumulates alt-art meter and triggers player-chosen 10-min Alt-Art burst window", () => {
  const now = 10_000_000;
  const state: WidgetEngineBookState = {
    deck: ["004"],
    altMeter: { value: 100, max: 100, lastAccrualAt: now },
  };
  const open = interactWithWidget(state, { cardId: "004", action: "primary" }, { now });
  assert.equal(open.meta?.springAnimation, true);
  const buffs = evaluateActiveBuffs(state, { now: now + 60_000 });
  assert.ok(buffs.altBurstMult >= 1.8);
  // After 10 minutes, burst window expires cleanly
  const expired = evaluateActiveBuffs(state, { now: now + 11 * 60_000 });
  assert.equal(expired.altBurstMult, 1);
});

test("066 view blocks new grants at three active legacy slots and reopens after expiry", () => {
  const now = 11_000_000;
  const overlay = (id: string, expiresAt?: number) => ({
    id: `slim-${id}-${expiresAt ?? "permanent"}`,
    cardId: "066",
    kind: "slim_zero_page" as const,
    label: "瘦身",
    detail: "瘦身",
    accent: "leaf" as const,
    targetCardId: id,
    ...(expiresAt === undefined ? {} : { expiresAt }),
  });
  const state: WidgetEngineBookState = {
    deck: ["066"],
    consumables: { "066": { remaining: 5, max: 5, lockedByRepair: false } },
    activeOverlays: [overlay("049", now + 100), overlay("050", now + 100), overlay("051", now + 100)],
  };
  const ctx = {
    now,
    collection: { "066|normal": 1, "066|alt": 0 },
    ownedCardIds: new Set(["066"]),
  };
  const blocked = evaluateWidgetViews(state, ctx).find((view) => view.cardId === "066")!;
  assert.equal(blocked.ready, false);
  assert.match(blocked.statusLine, /旧版瘦身效果/);

  const reopened = evaluateWidgetViews(state, { ...ctx, now: now + 101 });
  assert.equal(reopened.find((view) => view.cardId === "066")?.ready, true);
});

test("020 心度计 deterministic clock test: midnight-to-7am zero actions awards sleep gold once per day, midnight action voids it", () => {
  // Day 1 at 23:30 UTC+8 (15:30 UTC)
  const day1Night = Date.UTC(2026, 11, 10, 15, 30, 0);
  // Day 2 at 08:00 UTC+8 (00:00 UTC — slept through UTC+8 00:00..07:00!)
  const day2Morning = Date.UTC(2026, 11, 11, 0, 0, 0);
  const state: WidgetEngineBookState = { deck: ["020"] };
  touchSleepClockAction(state, day1Night);

  const check = evaluateSleepClockStatus(state, day2Morning, 8);
  assert.equal(check.eligible, true);

  const claim = interactWithWidget(state, { cardId: "020", action: "primary" }, { now: day2Morning, localHour: 8 });
  assert.ok(claim.coinsDelta >= 60);

  // Claiming a second time on the same day is blocked
  assert.throws(
    () => interactWithWidget(state, { cardId: "020", action: "primary" }, { now: day2Morning + 60_000, localHour: 8 }),
    /今日安眠金已领/,
  );

  // Staying up at 02:30 UTC+8 (Dec 10 18:30 UTC) cancels next morning's reward!
  const stateNightOwl: WidgetEngineBookState = { deck: ["020"] };
  touchSleepClockAction(stateNightOwl, Date.UTC(2026, 11, 10, 18, 30, 0));
  assert.equal(evaluateSleepClockStatus(stateNightOwl, day2Morning, 8).eligible, false);
});

test("long-cycle sanctuaries (005, 012, 017, 029) work end-to-end and 012 protects indestructible 022", () => {
  const now = 100_000_000;
  const state: WidgetEngineBookState = {
    deck: ["005", "012", "017", "029"],
    widgets: {
      "005": { cardId: "005", accrualAt: now - 7 * 3_600_000, custom: { pausedElapsedMs: 0 } },
      "012": { cardId: "012", accrualAt: now - 9 * 3_600_000, custom: { pausedElapsedMs: 0 } },
      "017": { cardId: "017", accrualAt: now - 25 * 3_600_000, custom: { pausedElapsedMs: 0 } },
    },
    v5Affixes: {
      "049": { unlocked: [{ id: "amplify", rank: "A" }], equipped: ["amplify"] },
      "163": { unlocked: [{ id: "expand", rank: "SS" }], equipped: ["expand"] },
    },
  };
  const owned = new Set(["005", "012", "017", "029", "022", "049", "163"]);
  const collection = { "022|normal": 1, "163|normal": 1, "049|normal": 1 };

  // 005 神隐之洞 upgrades 049's A affix -> S!
  const cave = interactWithWidget(state, { cardId: "005", action: "primary", targetCardId: "049" }, { now, ownedCardIds: owned, basePages: 6 });
  assert.equal(cave.ok, true);
  assert.equal(state.v5Affixes!["049"].unlocked.find((a) => a.id === "amplify")?.rank, "S");

  // 012 黄金辞典 refuses to destroy indestructible 022!
  assert.throws(
    () => interactWithWidget(state, { cardId: "012", action: "primary", cardIds: ["022"], targetCardId: "049" }, { now, ownedCardIds: owned, collection, basePages: 6 }),
    /脱拉A梦/,
  );

  // 012 transfers 163's SS expand affix onto 049!
  const dict = interactWithWidget(state, { cardId: "012", action: "primary", cardIds: ["163"], targetCardId: "049", choice: "expand" }, { now, ownedCardIds: owned, collection, basePages: 6 });
  assert.equal(dict.ok, true);
  assert.equal(state.v5Affixes!["049"].unlocked.some((a) => a.id === "expand" && a.rank === "SS"), true);

  // 017 大天使的气息 turns 049 into Full-Art!
  const angel = interactWithWidget(state, { cardId: "017", action: "primary", targetCardId: "049" }, { now, ownedCardIds: owned, basePages: 6 });
  assert.equal(angel.grantedCards[0].id, "049");
  assert.equal(angel.grantedCards[0].variant, "alt");

  // 029 强制预约券 rejects S/SS cards and guarantees non-S/SS arrival!
  assert.throws(
    () => interactWithWidget(state, { cardId: "029", action: "primary", targetCardId: "001" }, { now, ownedCardIds: owned, basePages: 6 }),
    /非 S \/ SS/,
  );
  interactWithWidget(state, { cardId: "029", action: "primary", targetCardId: "263" }, { now, ownedCardIds: owned, basePages: 6 });
  const arriveAt = Number(state.widgets!["029"].custom!.arriveAt) + 1000;
  const claimed = interactWithWidget(state, { cardId: "029", action: "claim_reservation" }, { now: arriveAt, ownedCardIds: owned, basePages: 6 });
  assert.equal(claimed.grantedCards[0].id, "263");
});

test("078 孤独的蓝宝石 caps empty-page bonus, removes solo speed/double price, and raises solo storage", () => {
  const now = 50_000_000;
  const soloState: WidgetEngineBookState = {
    deck: ["078"],
    widgets: { "078": { cardId: "078", accrualAt: now - 10 * 60_000 } },
  };
  const views = evaluateWidgetViews(soloState, { now, basePages: 5 });
  assert.match(views[0].statusLine, /独自出战/);
  assert.equal(views[0].maxCharges, ECONOMY.sapphireSoloCharges);
  assert.equal(views[0].charges, 2, "solo sapphire keeps the normal 5-minute interval");
  const soloClaim = interactWithWidget(soloState, { cardId: "078", action: "primary" }, { now, basePages: 5 });
  assert.equal(soloClaim.coinsDelta, 72, "level 1: 2 charges × 22 × (1 + 4 empty pages × 16%)");

  // 014 sever cap scales by card level (Lv.3 -> 6 slots)
  const severState: WidgetEngineBookState = { deck: ["014"], cardExp: { "014": 3 } };
  assert.equal(evaluateActiveBuffs(severState, { now }).severCap, 6);

  // Pack open hook scales 004 altMeter, 054 powder, 027 stamps, and 089 tax by actual paid spend;
  // master eggs (037–045) only advance via manual warming clicks.
  const packState: WidgetEngineBookState = { deck: ["004", "054", "027", "089", "077", "037"] };
  const hook = onPackOpenedWidgetsHook(packState, {
    draws: [{ id: "049", variant: "alt" }],
    ownedBefore: new Set(["022"]),
    chargeCost: 40,
    isPaid: true,
    packWeight: 4,
    altMeterGain: 24,
    now,
  });
  assert.equal(packState.altMeter?.value, 24);
  assert.equal(packState.widgets!["054"].custom?.powder, 4);
  assert.equal(packState.widgets!["027"].custom?.stamps, 4);
  assert.equal(packState.widgets!["037"]?.progress ?? 0, 0);
  assert.equal(hook.bonusFreePacks.rare, 1);

  // Free vouchers do not farm 004 / 027 / 054 / egg progress
  onPackOpenedWidgetsHook(packState, {
    draws: [{ id: "049", variant: "normal" }],
    ownedBefore: new Set(["022"]),
    chargeCost: 0,
    isPaid: false,
    packWeight: 9,
    altMeterGain: 50,
    now,
  });
  assert.equal(packState.altMeter?.value, 24);
  assert.equal(packState.widgets!["027"].custom?.stamps, 4);
});

test("E treasury rules settle 008, 053, 076, 089 and 093 with raw amounts and feedback", () => {
  const now = 55_000_000;

  const pond: WidgetEngineBookState = { deck: ["008"], widgets: { "008": { cardId: "008" } } };
  const stocked = interactWithWidget(pond, { cardId: "008", action: "pond_stock" }, { now, basePages: 3 });
  assert.equal(stocked.eventProgressDelta, 0, "seeding a pond does not advance the journey");
  const immature = evaluateWidgetViews(pond, { now, basePages: 3, cardIds: ["008"] })[0];
  assert.equal(immature.ready, false);
  assert.match(immature.statusLine, /尚未繁殖/);
  assert.throws(
    () => interactWithWidget(pond, { cardId: "008", action: "pond_harvest" }, { now, basePages: 3 }),
    /尚未繁殖/,
  );
  const firstHarvest = interactWithWidget(
    pond,
    { cardId: "008", action: "pond_harvest" },
    { now: now + 4 * 60_000, basePages: 3 },
  );
  assert.equal(firstHarvest.coinsDelta, 14, "level 1 single pond sells only the two fish beyond the seed");
  assert.equal(firstHarvest.eventProgressDelta, 15);

  const catalogState: WidgetEngineBookState = {
    deck: ["093"],
    widgets: { "093": { cardId: "093", charges: 1, accrualAt: now } },
  };
  const catalogPay = interactWithWidget(
    catalogState,
    { cardId: "093", action: "primary" },
    { now, basePages: 3, ownedCardIds: new Set(Array.from({ length: 40 }, (_, i) => `owned-${i}`)) },
  );
  assert.equal(catalogPay.coinsDelta, 25, "12 + floor(30 × .40 + 10 × .15) at level 1");

  const beetle: WidgetEngineBookState = { deck: ["053", "049"] };
  const beetleOpts = {
    draws: [{ id: "022" }],
    ownedBefore: new Set<string>(),
    chargeCost: 239,
    isPaid: true,
    packWeight: 1,
    now,
  };
  const noBeetle = onPackOpenedWidgetsHook(beetle, beetleOpts);
  assert.equal(noBeetle.bonusCoins, 0);
  assert.equal(beetle.widgets!["053"].custom?.beetlePoints, 239);
  const beetlePay = onPackOpenedWidgetsHook(beetle, { ...beetleOpts, chargeCost: 1 });
  assert.equal(beetlePay.bonusCoins, ECONOMY.beetlePerCreature * 2, "053 and 049 are both active creatures");
  assert.equal(beetle.widgets!["053"].custom?.beetlePoints, 0);

  const ruby: WidgetEngineBookState = {
    deck: ["048", "076"],
    widgets: { "076": { cardId: "076", custom: { roamCoins: 100 } }, "048": { cardId: "048" } },
  };
  const rubyPay = interactWithWidget(ruby, { cardId: "076", action: "primary" }, { now, basePages: 6 });
  assert.equal(rubyPay.coinsDelta, 130, "ruby applies clean linear 1.30x multiplier from Lv.1 048");
  assert.equal(rubyPay.eventProgressDelta, 0, "claiming ruby never advances the journey");
  const rubyPreview = evaluateWidgetViews(
    {
      deck: ["048", "076"],
      economy: { availableCents: 5_000, rubySpend: 0, stamps: 0 },
      widgets: { "076": { cardId: "076", custom: { roamCoins: 100 } }, "048": { cardId: "048" } },
    },
    { now, basePages: 6 },
  )[0];
  assert.equal(rubyPreview.progressLabel, "+50", "ruby preview uses the shared return allowance");
  const rubyNoBudget = evaluateWidgetViews(
    {
      deck: ["076"],
      economy: { availableCents: 0, rubySpend: 0, stamps: 0 },
      widgets: { "076": { cardId: "076", custom: { roamCoins: 100 } } },
    },
    { now, basePages: 3 },
  )[0];
  assert.equal(rubyNoBudget.ready, false, "do not expose a zero-coin claim");
  assert.equal(rubyNoBudget.progressLabel, "待返奖");

  const tax: WidgetEngineBookState = {
    deck: ["048", "089"],
    widgets: { "048": { cardId: "048" }, "089": { cardId: "089", custom: { taxCoins: 10, taxPaid: 100 } } },
  };
  const taxPay = interactWithWidget(tax, { cardId: "089", action: "primary" }, { now, basePages: 6 });
  assert.equal(taxPay.coinsDelta, 32, "legacy tax survives alongside 16% + 14% progressive paid-spend tax");
  assert.equal(taxPay.eventProgressDelta, 0, "claiming tax never advances the journey");
  assert.equal(tax.widgets!["089"].custom?.taxCoins, 0);
  assert.equal(tax.widgets!["089"].custom?.taxPaid, 0);
  assert.ok(Number(tax.widgets!["089"].custom?.taxRemainder) > 0);
  const taxPreview = evaluateWidgetViews(
    {
      deck: ["048", "089"],
      economy: { availableCents: 500, rubySpend: 0, stamps: 0 },
      widgets: { "048": { cardId: "048" }, "089": { cardId: "089", custom: { taxCoins: 10, taxPaid: 100 } } },
    },
    { now, basePages: 6 },
  )[0];
  assert.equal(taxPreview.progressLabel, "5", "tax preview uses the shared return allowance");

  const fractionalTax: WidgetEngineBookState = {
    deck: ["089"],
    widgets: { "089": { cardId: "089", custom: { taxPaid: 1, taxRemainder: 0 } } },
  };
  const fractionalView = evaluateWidgetViews(fractionalTax, { now, basePages: 3 })[0];
  assert.equal(fractionalView.ready, false, "fractional-only tax must not expose a zero-coin claim CTA");
  assert.match(fractionalView.statusLine, /小数已保留/);
  assert.throws(
    () => interactWithWidget(fractionalTax, { cardId: "089", action: "primary" }, { now, basePages: 3 }),
    /整枚金币/,
  );
  assert.equal(fractionalTax.widgets!["089"].custom?.taxPaid, 1, "a zero-coin tax attempt keeps the ledger");
});

test("089 displays the effective level cap when presets or temporary level bonuses change", () => {
  const now = 55_000_000;
  const book: WidgetEngineBookState = {
    deck: ["089"], cardExp: { "089": 8 },
    economy: { availableCents: 48_000, rubySpend: 0, stamps: 0 },
    widgets: { "089": { cardId: "089", custom: { taxPaid: 2500 } } },
  };
  const check = (at: number, level: number, amount: number) => {
    const ctx = { now: at, basePages: 6, cardIds: ["089"] };
    const [view] = evaluateWidgetViews(book, ctx);
    assert.equal(view.level, level);
    assert.equal(view.previewCoins, amount);
    assert.equal(view.progressLabel, String(amount));
    assert.equal(view.progressRatio, 1);
    assert.match(view.manifest.effectLine, new RegExp(amount + " 金币"));
    const result = interactWithWidget(structuredClone(book), { cardId: "089", action: "primary" }, ctx);
    assert.equal(result.coinsDelta, amount);
  };
  book.deck = ["000", "089"];
  check(now, 5, 320);
  book.deck = ["089"];
  check(now, 4, 290);
  book.activeOverlays = [{
    id: "tall", cardId: "067", kind: "tall_plus_level", targetCardId: "089",
    label: "", detail: "", accent: "sun", expiresAt: now + 1000,
  }];
  check(now, 5, 320);
  check(now + 1000, 4, 290);
  book.cardExp!["089"] = 18;
  check(now, 6, 350);
  check(now + 1000, 5, 320);

  const legacy: WidgetEngineBookState = { deck: ["000", "089"], cardExp: { "089": 8 } };
  assert.equal(creditTaxGauntlet(legacy, 400, now), 320);
  legacy.deck = ["089"];
  assert.equal(creditTaxGauntlet(legacy, 1, now), 0);
  assert.equal(legacy.widgets!["089"].custom?.taxCoins, 320);
  const claim = () => interactWithWidget(legacy, { cardId: "089", action: "primary" }, { now });
  assert.equal(claim().coinsDelta, 290);
  assert.equal(claim().coinsDelta, 30);
  assert.throws(claim, { code: "NO_TAX" });
});

test("089 amplification raises the rate below the cap and fortune only changes the roll at claim time", () => {
  const state: WidgetEngineBookState = {
    deck: ["089"],
    economy: { availableCents: 48_000, rubySpend: 0, stamps: 0 },
    widgets: { "089": { cardId: "089", custom: { taxPaid: 100 } } },
  };
  const ctx = { now: 55_000_000, random: () => assert.fail("preview must not roll") };
  assert.equal(evaluateWidgetViews(state, ctx)[0].previewCoins, 16);
  state.v5Affixes = { "089": { unlocked: [{ id: "amplify", rank: "SS" }], equipped: ["amplify"] } };
  const [amplified] = evaluateWidgetViews(state, ctx);
  assert.equal(amplified.previewCoins, 19);
  assert.match(amplified.manifest.effectLine, /19.06%/);
  assert.equal(interactWithWidget(structuredClone(state), { cardId: "089", action: "primary" }, ctx).coinsDelta, 19);
  state.v5Affixes["089"] = { unlocked: [{ id: "fortune", rank: "SS" }], equipped: ["fortune"] };
  assert.equal(evaluateWidgetViews(state, ctx)[0].previewCoins, 16);
  const claim = (roll: number) => interactWithWidget(structuredClone(state),
    { cardId: "089", action: "primary" }, { ...ctx, random: () => roll });
  assert.equal(claim(0.25).coinsDelta, 16);
  const hit = claim(0.249);
  assert.equal(hit.coinsDelta, 23);
  assert.match(hit.statusText, /倍率翻倍/);
  state.deck = ["043", "058", "089"];
  state.cardExp = { "043": 12, "058": 18 };
  assert.equal(evaluateWidgetViews(state, ctx).find(v => v.cardId === "089")?.previewCoins, 23);
  assert.equal(claim(0.999).coinsDelta, 23);
});

test("guaranteed doubles match 076/089 previews, preserve locked returns and enable 099 at one whole coin", () => {
  const now = 55_000_000;
  const state: WidgetEngineBookState = {
    deck: ["099", "089", "076"],
    activeOverlays: [{ id: "vigor", cardId: "068", kind: "vigor_double_trigger",
      label: "", detail: "", accent: "coral", expiresAt: now + 1000 }],
    economy: { availableCents: 48_000, rubySpend: 0, stamps: 0 },
    widgets: {
      "089": { cardId: "089", custom: { taxPaid: 100, pendingReturn: 11 } },
      "076": { cardId: "076", custom: { roamCoins: 30, pendingReturn: 7 } },
    },
  };
  const ctx = { now, basePages: 6, random: () => 0.95 };
  for (const [cardId, payout] of [["089", 34], ["076", 67]] as const) {
    const [preview] = evaluateWidgetViews(state, { ...ctx, cardIds: [cardId] });
    assert.equal(preview.previewCoins, payout);
    assert.equal(interactWithWidget(structuredClone(state), { cardId, action: "primary" }, ctx).coinsDelta, payout);
  }
  state.widgets!["089"].custom = { taxPaid: 5 };
  const [panda, glove] = evaluateWidgetViews(state, ctx);
  assert.equal(glove.previewCoins, 1);
  assert.match(panda.statusLine, /可代领 1 项/);
  assert.equal(interactWithWidget(state, { cardId: "099", action: "primary" }, ctx).meta?.taxClaim, 1);
  assert.ok(Math.abs(Number(state.widgets!["089"].custom?.taxRemainder) - 0.15) < 1e-8);
});

test("025 Risky Dice chip parity (base 5 + capacity sub-affix) and 073 Dark Jade curse deflection", () => {
  const now = 60_000_000;
  const baseState: WidgetEngineBookState = { deck: ["025"] };
  assert.equal(evaluateActiveBuffs(baseState, { now, basePages: 5 }).riskDiceMaxCharges, 5);
  const baseViews = evaluateWidgetViews(baseState, { now, basePages: 5, dice: { charges: 5, maxCharges: 5 } });
  assert.equal(baseViews[0].progressLabel, "5/5");

  const capState: WidgetEngineBookState = {
    deck: ["025"],
    v5Affixes: { "025": { unlocked: [{ id: "capacity", rank: "S" }], equipped: ["capacity"] } },
  };
  assert.equal(evaluateActiveBuffs(capState, { now, basePages: 5 }).riskDiceMaxCharges, 7);
  const capViews = evaluateWidgetViews(capState, { now, basePages: 5, dice: { charges: 6, maxCharges: 7 } });
  assert.equal(capViews[0].progressLabel, "6/7");

  // 073 Dark Jade deflects Unlucky face 20 into +18 coins windfall without curse drop
  const deflected = applyRiskDiceRoll({ currentLuck: 50, ownsDice: true, hasDarkJade: true, random: () => 0.99 });
  assert.equal(deflected.face, 20);
  assert.equal(deflected.darkJadeDeflected, true);
  assert.equal(deflected.coinBonus, 18);
  assert.equal(deflected.luckDelta, 0);
  assert.equal(deflected.isLucky, false);
});

test("012 Golden Dictionary blocks self-transfer and purges depleted source from presets; 027/098 discounts & 004 accrual", () => {
  const now = 70_000_000;
  const state: WidgetEngineBookState = {
    deck: ["012", "001", "002"],
    presets: {
      preset_1: { id: "preset_1", name: "一", deck: ["012", "001", "002"] },
      preset_2: { id: "preset_2", name: "二", deck: ["001", "002"] },
      preset_3: { id: "preset_3", name: "三", deck: [] },
    },
    v5Affixes: {
      "012": { unlocked: [{ id: "insight", rank: "A" }], equipped: ["insight"] },
      "001": { unlocked: [{ id: "amplify", rank: "SS" }], equipped: ["amplify"] },
      "003": { unlocked: [{ id: "haste", rank: "S" }, { id: "wander", rank: "A" }], equipped: ["haste"] },
    },
    widgets: { "012": { cardId: "012", accrualAt: now - 8 * 3_600_000 } },
  };
  const collection = { "012|normal": 1, "001|normal": 1, "002|normal": 2, "003|normal": 2 };
  const owned = new Set(["012", "001", "002", "003"]);

  // Cannot transfer from 012 itself
  assert.throws(
    () =>
      interactWithWidget(
        state,
        { cardId: "012", action: "transfer_affix", cardIds: ["012"], targetCardId: "002", choice: "insight" },
        { now, basePages: 6, ownedCardIds: owned, collection },
      ),
    /不能销毁.*黄金辞典/,
  );

  // Transferring last copy of 001 purges 001 from deck and all presets
  const okRes = interactWithWidget(
    state,
    { cardId: "012", action: "transfer_affix", cardIds: ["001"], targetCardId: "002", choice: "amplify" },
    { now, basePages: 6, ownedCardIds: owned, collection },
  );
  assert.equal(okRes.ok, true);
  assert.equal((state.deck || []).includes("001"), false);
  assert.equal(state.presets!.preset_2.deck.includes("001"), false);
  assert.ok(state.v5Affixes!["002"].unlocked.some((a) => a.id === "amplify" && a.rank === "SS"));

  // Transferring the only equipped affix off 003 auto-equips its remaining unlocked affix
  state.widgets!["012"]!.accrualAt = now - 8 * 3_600_000;
  const okRes2 = interactWithWidget(
    state,
    { cardId: "012", action: "transfer_affix", cardIds: ["003"], targetCardId: "002", choice: "haste" },
    { now, basePages: 6, ownedCardIds: owned, collection },
  );
  assert.equal(okRes2.ok, true);
  assert.deepEqual(state.v5Affixes!["003"].equipped, ["wander"]);

  // 027 gives 6折 (40%), 098 gives 5折 (50%)
  const dState: WidgetEngineBookState = {
    deck: ["027", "098"],
    widgets: {
      "027": { cardId: "027", custom: { stamps: 16 } },
      "098": { cardId: "098", custom: { silver: 100 } },
    },
  };
  const r027 = interactWithWidget(dState, { cardId: "027", action: "primary" }, { now, basePages: 6 });
  assert.equal(r027.ok, true);
  assert.equal(dState.activeTempBuffs!.find((b) => b.cardId === "027")?.value, 40);
  const r098 = interactWithWidget(dState, { cardId: "098", action: "primary", choice: "half_price" }, { now, basePages: 6 });
  assert.equal(r098.ok, true);
  assert.equal(dState.activeTempBuffs!.find((b) => b.cardId === "098")?.value, 50);
  assert.equal(evaluateActiveBuffs(dState, { now, basePages: 6 }).shopDiscountPct, 50);

  // 004 banks passive accrual before adding pack altMeterGain
  const spaState: WidgetEngineBookState = {
    deck: ["004"],
    altMeter: { value: 10, max: 100, lastAccrualAt: now - 36 * 60_000 }, // 36m = +3 passive
  };
  onPackOpenedWidgetsHook(spaState, {
    draws: [{ id: "022", variant: "normal" }],
    ownedBefore: new Set(["022"]),
    chargeCost: 10,
    isPaid: true,
    packWeight: 1,
    altMeterGain: 15,
    now,
  });
  assert.ok((spaState.altMeter?.value || 0) >= 28, "passive accrual banked before pack gain");
});

test("book-presets banks idle widget charges on preset swap and 020 sleep clock latches morning eligibility", () => {
  const now = 80_000_000;
  // 022 generates 1 charge every 5 minutes; after 12 minutes, swapping 022 out banks 2 charges
  const state: any = {
    deck: ["022"],
    activePresetId: "preset_1",
    presets: {
      preset_1: { id: "preset_1", name: "一", deck: ["022"] },
      preset_2: { id: "preset_2", name: "二", deck: ["013"] },
      preset_3: { id: "preset_3", name: "三", deck: [] },
    },
    widgets: {
      "022": { cardId: "022", accrualAt: now - 12 * 60_000, charges: 0 },
    },
  };
  commitBookPresetDraft(state, { deck: ["013"], presetId: "preset_2", now });
  assert.equal(state.widgets["022"].charges, 2, "2 full charges banked on preset swap");
  assert.equal(state.widgets["022"].accrualAt, now);

  // 020 Sleep Clock: yesterday evening action + quiet night + 08:00 UTC+8 action latches eligibleDay through 09:00 UTC+8 action
  const sleepState: WidgetEngineBookState = { deck: ["020"] };
  const tYesterday = Date.UTC(2026, 5, 9, 13, 30, 0); // 21:30 UTC+8
  const tMorning1 = Date.UTC(2026, 5, 10, 0, 0, 0); // 08:00 UTC+8
  const tMorning2 = Date.UTC(2026, 5, 10, 1, 0, 0); // 09:00 UTC+8
  touchSleepClockAction(sleepState, tYesterday);
  touchSleepClockAction(sleepState, tMorning1);
  assert.equal(evaluateSleepClockStatus(sleepState, tMorning1).eligible, true);
  touchSleepClockAction(sleepState, tMorning2);
  assert.equal(evaluateSleepClockStatus(sleepState, tMorning2).eligible, true);
});

test("015 Genie follows slot -> non-slot -> missing full-art priority, respects permanent catalogUnlocked/catalogAltUnlocked, and never leaks unowned reserved cards", () => {
  const now = 90_000_000;
  const regularSlotIds = CARD_CATALOG.filter((c) => c.type === "slot" && !RESERVED_EVENT_CARD_IDS.has(c.id)).map((c) => c.id);
  const nonSlotIds = CARD_CATALOG.filter((c) => (c.type === "item" || c.type === "spell") && !RESERVED_EVENT_CARD_IDS.has(c.id)).map((c) => c.id);
  const allRegularIds = [...regularSlotIds, ...nonSlotIds];

  // Tier 1 (slot): player owns 83 regular slots in bag, depleted 064 (only in catalogUnlocked), and truly misses 091.
  const ownedWithout064And091 = new Set(regularSlotIds.filter((id) => id !== "064" && id !== "091"));
  ownedWithout064And091.add("015");
  const state1: WidgetEngineBookState = {
    deck: ["015"],
    catalogUnlocked: [...ownedWithout064And091, "064"],
  };
  const plan1 = resolveGenieCardWishPlan(state1, ownedWithout064And091, []);
  assert.equal(plan1.tier, "slot");
  assert.equal(plan1.missingSlotCount, 1);
  assert.equal(plan1.missingNonSlotCount, nonSlotIds.length);
  const wish1 = interactWithWidget(
    state1,
    { cardId: "015", action: "primary", choice: "card" },
    { now, ownedCardIds: ownedWithout064And091, basePages: 6, random: () => 0 },
  );
  assert.equal(wish1.grantedCards[0]?.id, "091", "depleted 064 in catalogUnlocked must NOT be treated as unrecorded");
  assert.equal(wish1.grantedCards[0]?.variant, "normal");
  assert.equal(wish1.meta?.genieWishTier, "slot");

  // Tier 2 (non_slot): all 85 regular slots recorded (064 via catalogUnlocked), only missing 1 item (263) + 1 spell (1040).
  const ownedAllSlotsMinusTwoNonSlots = new Set([
    ...regularSlotIds.filter((id) => id !== "064"),
    ...nonSlotIds.filter((id) => id !== "263" && id !== "1040"),
    "015",
  ]);
  const state2: WidgetEngineBookState = {
    deck: ["015"],
    catalogUnlocked: [...regularSlotIds, ...nonSlotIds.filter((id) => id !== "263" && id !== "1040"), "015"],
  };
  const plan2 = resolveGenieCardWishPlan(state2, ownedAllSlotsMinusTwoNonSlots, []);
  assert.equal(plan2.tier, "non_slot");
  assert.equal(plan2.missingSlotCount, 0);
  assert.equal(plan2.missingNonSlotCount, 2);
  const wish2 = interactWithWidget(
    state2,
    { cardId: "015", action: "primary", choice: "card" },
    { now, ownedCardIds: ownedAllSlotsMinusTwoNonSlots, basePages: 6, random: () => 0 },
  );
  assert.ok(wish2.grantedCards[0]?.id === "263" || wish2.grantedCards[0]?.id === "1040");
  assert.equal(wish2.grantedCards[0]?.variant, "normal");
  assert.equal(wish2.meta?.genieWishTier, "non_slot");
  assert.ok(!RESERVED_EVENT_CARD_IDS.has(wish2.grantedCards[0]?.id || ""), "must never grant unowned reserved event cards");

  // Tier 3 (alt): all 151 regular cards recorded (+ owned reserved 015), only missing full-art on 015 and 1001.
  // Reserved event cards' Full-Arts stay strictly exclusive to their Stage 2 landmark trials, so only 1001 is eligible!
  const recordedAllRegularPlus015 = [...allRegularIds, "015"];
  const unlockedAltsExceptTwo = recordedAllRegularPlus015.filter((id) => id !== "015" && id !== "1001");
  const state3: WidgetEngineBookState = {
    deck: ["015"],
    catalogUnlocked: recordedAllRegularPlus015,
    catalogAltUnlocked: unlockedAltsExceptTwo,
  };
  const plan3 = resolveGenieCardWishPlan(state3, recordedAllRegularPlus015, []);
  assert.equal(plan3.tier, "alt");
  assert.equal(plan3.missingSlotCount, 0);
  assert.equal(plan3.missingNonSlotCount, 0);
  assert.equal(plan3.missingAltCount, 1);
  assert.deepEqual(
    plan3.pool.map((c) => c.id).sort(),
    ["1001"],
    "alt fallback excludes reserved event cards (even owned 015) so their Full-Arts stay trial-exclusive",
  );
  const wish3 = interactWithWidget(
    state3,
    { cardId: "015", action: "primary", choice: "card" },
    { now, ownedCardIds: recordedAllRegularPlus015, altCardIds: [], basePages: 6, random: () => 0 },
  );
  assert.equal(wish3.grantedCards[0]?.variant, "alt");
  assert.equal(wish3.grantedCards[0]?.id, "1001");
  assert.equal(wish3.meta?.genieWishTier, "alt");
  assert.ok(state3.catalogAltUnlocked?.includes("1001"));

  // Tier 4 (exhausted): all 151 regular cards AND every recorded card's full-art are unlocked -> rejects cleanly without cooldown.
  const state4: WidgetEngineBookState = {
    deck: ["015"],
    catalogUnlocked: recordedAllRegularPlus015,
    catalogAltUnlocked: recordedAllRegularPlus015,
  };
  const plan4 = resolveGenieCardWishPlan(state4, recordedAllRegularPlus015, recordedAllRegularPlus015);
  assert.equal(plan4.tier, "exhausted");
  assert.equal(plan4.missingAltCount, 0);
  assert.throws(
    () =>
      interactWithWidget(
        state4,
        { cardId: "015", action: "primary", choice: "card" },
        { now, ownedCardIds: recordedAllRegularPlus015, altCardIds: recordedAllRegularPlus015, basePages: 6, random: () => 0 },
      ),
    (err: { code?: string }) => err.code === "GENIE_NO_UNOWNED_CARD",
  );
  assert.equal(state4.widgets?.["015"]?.cooldownUntil ?? 0, 0, "rejected card wish must not consume 015 cooldown");
});

test("003 Water Jar & 051 Dragon clearly document short-cycle scope and 003 skips long-cycle 012 Golden Dictionary", () => {
  assert.match(WIDGET_MANIFESTS["003"].effectLine, /短周期秘宝/u);
  assert.match(WIDGET_MANIFESTS["051"].effectLine, /短周期秘宝/u);

  const now = 95_000_000;
  const state: WidgetEngineBookState = {
    deck: ["003", "012"],
    widgets: {
      "003": { cardId: "003", accrualAt: now - 10 * 60_000 },
      "012": { cardId: "012", accrualAt: now, custom: { pausedElapsedMs: 0 } },
    },
  };
  const res = interactWithWidget(state, { cardId: "003", action: "primary" }, { now, ownedCardIds: new Set(["003", "012"]), basePages: 6 });
  assert.match(res.statusText, /长蓄力圣殿与奇蛋不受影响/u);
  const v012 = evaluateWidgetViews(state, { now, ownedCardIds: new Set(["003", "012"]), basePages: 6 }).find((v) => v.cardId === "012");
  assert.equal(v012?.cooldownRemainingMs, 8 * 3_600_000, "012 long sanctuary stays unaffected by 003");
});

test("035 变色龙猫 accepts passive targets like 002, rejects workbench widgets, and triggers passive hooks cleanly", () => {
  const now = 96_000_000;
  const state: WidgetEngineBookState = {
    deck: ["022", "002", "035", "053", "077", "263"],
  };
  const ctx = { now, ownedCardIds: new Set(state.deck), basePages: 6 };

  // Workbench card 022 is explicitly rejected with clear explanation
  assert.throws(
    () => interactWithWidget(state, { cardId: "035", action: "mimic", targetCardId: "022" }, ctx),
    (err: { code?: string; message?: string }) =>
      err.code === "INVALID_MIMIC_TARGET" && /工作台/u.test(String(err.message || "")),
  );

  // Passive card 002 一坪的海岸线 is accepted, adds +4 extra pages, and produces no duplicate buff-035 badge keys
  const pickShore = interactWithWidget(state, { cardId: "035", action: "mimic", targetCardId: "002" }, ctx);
  assert.equal(pickShore.ok, true);
  assert.equal(state.widgets?.["035"]?.targetCardId, "002");
  const shoreBuffs = evaluateActiveBuffs(state, ctx);
  assert.equal(shoreBuffs.pipeline.byCardId.get("035")?.mimicCardId, "002");
  assert.equal(shoreBuffs.pipeline.totalCapacity, 15); // 6 base + 4 (002) + 1 (035) + 4 (copied 002) = 15 (within 24 cap)
  const badgeIds = shoreBuffs.badges.map((b) => b.id);
  assert.equal(new Set(badgeIds).size, badgeIds.length, "active buff badge IDs must stay unique");

  // Mimicking 053 国王白大甲虫 doubles beetle spend payouts on paid pack opens
  interactWithWidget(state, { cardId: "035", action: "mimic", targetCardId: "053" }, ctx);
  const packOut = onPackOpenedWidgetsHook(state, {
    draws: [{ id: "022", variant: "normal" }],
    ownedBefore: new Set(state.deck),
    activeDeck: state.deck,
    chargeCost: ECONOMY.beetleSpend,
    isPaid: true,
    now,
    random: () => 0.1,
  });
  const creatures = 3; // 022, 035, 053
  const expectedSingle = Math.min(ECONOMY.beetleMax, Math.max(ECONOMY.beetleMin, creatures * ECONOMY.beetlePerCreature));
  assert.equal(packOut.bonusCoins, expectedSingle * 2);

  // Mimicking 077 召唤美的绿宝石 awards 2 rare vouchers on paid alt pull
  interactWithWidget(state, { cardId: "035", action: "mimic", targetCardId: "077" }, ctx);
  const altPackOut = onPackOpenedWidgetsHook(state, {
    draws: [{ id: "022", variant: "alt" }],
    ownedBefore: new Set(state.deck),
    activeDeck: state.deck,
    chargeCost: 100,
    isPaid: true,
    now,
  });
  assert.equal(altPackOut.bonusFreePacks.rare, 2);

  // Mimicking 263 健康的村民 doubles post-event villager coins
  interactWithWidget(state, { cardId: "035", action: "mimic", targetCardId: "263" }, ctx);
  const villagerBuffs = evaluateActiveBuffs(state, ctx);
  assert.equal(villagerBuffs.villagerCount, 2);
  const eventRes = {
    kind: "fortune" as const,
    title: "",
    narration: "",
    rewardText: "",
    coinsDelta: 0,
    luckDelta: 0,
    freePacks: {},
    grantedCards: [],
    gate: { allowed: true, tierBlocked: 0 as const, battleSpellCount: 0, reason: null },
    gauge: normalizeEventGauge(null),
  };
  applyPostEventPassives(state, eventRes, { activeDeck: state.deck, villagerCount: villagerBuffs.villagerCount }, ctx.ownedCardIds);
  assert.equal(eventRes.coinsDelta, VILLAGER_JOURNEY_COINS * 2);
});

test("056 photo studio honors vigor 2x past 90 cap, 015 coin wish scales fairly with preview, 060 can deliver travel spells, and 022 previews tapered payouts", () => {
  const now = 200_000_000;
  const vigorOverlay = {
    id: "vigor-test",
    cardId: "068",
    kind: "vigor_double_trigger" as const,
    label: "精力爆发",
    detail: "双倍触发",
    accent: "coral" as const,
    expiresAt: now + 600_000,
    value: 1,
  };

  // 056 with lastBigCoinGain=200 and vigor active doubles the 90 single-proc cap to 180
  const photoState: WidgetEngineBookState = {
    deck: ["056"],
    stats: { lastBigCoinGain: 200 },
    activeOverlays: [vigorOverlay],
  };
  const photoViews = evaluateWidgetViews(photoState, { now });
  assert.equal(photoViews[0]?.previewCoins, 180);
  assert.equal(photoViews[0]?.vigorDoubledPreview, true);
  const photoRes = interactWithWidget(photoState, { cardId: "056", action: "primary" }, { now, random: () => 0.5 });
  assert.equal(photoRes.coinsDelta, 180);
  assert.match(photoRes.statusText, /双倍触发/);

  // 015 coin wish pays >= 110 base and scales with auras, exposed in evaluateWidgetViews
  const genieState: WidgetEngineBookState = { deck: ["048", "015"] };
  const genieView = evaluateWidgetViews(genieState, { now }).find((v) => v.cardId === "015");
  assert.equal(genieView?.previewCoins, 143);
  const genieRes = interactWithWidget(genieState, { cardId: "015", action: "primary", choice: "coins" }, { now, random: () => 0.5 });
  assert.equal(genieRes.coinsDelta, genieView?.previewCoins);

  // 060 spell parcel can deliver travel spells (1039/1016/1009)
  const parcelState: WidgetEngineBookState = { deck: ["060"] };
  const parcelRes = interactWithWidget(parcelState, { cardId: "060", action: "primary", choice: "spell" }, { now, random: () => 0.01 });
  assert.ok(["1039", "1016", "1009"].includes(parcelRes.grantedCards[0]?.id ?? ""), `expected travel spell, got ${parcelRes.grantedCards[0]?.id}`);

  // 022 exposes full WYSIWYG live previewCoins with zero hidden production tapering
  const boostedTora: WidgetEngineBookState = {
    deck: ["081", "074", "022"],
    widgets: { "022": { cardId: "022", charges: 3, accrualAt: now } },
    economy: { availableCents: 2500, rubySpend: 0, stamps: 0 },
  };
  const toraView = evaluateWidgetViews(boostedTora, { now }).find((v) => v.cardId === "022");
  assert.equal(toraView?.throttled ?? false, false);
  assert.ok((toraView?.previewCoins ?? 0) > 0 && toraView?.previewCoins === toraView?.rawPreviewCoins);
  assert.doesNotMatch(toraView?.statusLine ?? "", /高额平滑|连续收获/);
});

test("099 Panda Maid focuses on one-click AFK claiming + egg warming without hidden eggAutoSpeedMult rollback bugs", () => {
  const now = 50_000_000;
  const state: WidgetEngineBookState = {
    deck: ["099", "022", "006", "037", "038"],
    widgets: {
      "022": { cardId: "022", charges: 2, accrualAt: now },
      // 006 at stage 3 (not full) must NOT be uncorked prematurely by Panda!
      "006": { cardId: "006", charges: 3, accrualAt: now },
      // 037 unhatched & ready to warm; 038 already 12/12 ready to crack (must wait for player hatch reveal!)
      "037": { cardId: "037", progress: 4, accrualAt: now, cooldownUntil: 0 },
      "038": { cardId: "038", progress: 12, accrualAt: now, cooldownUntil: 0 },
    },
    cardExp: { "037": 0, "038": 0 },
  };

  const buffs = evaluateActiveBuffs(state, { now, basePages: 6 });
  assert.equal(buffs.storageCapBonus, 2);
  assert.equal(buffs.eggAutoSpeedMult, 1, "099 no longer applies hidden eggAutoSpeedMult");

  const pandaBefore = evaluateWidgetViews(state, { now, basePages: 6 }).find((v) => v.cardId === "099");
  assert.equal(pandaBefore?.statusLine, "可代领 1 项产出 · 温养 1 枚奇蛋");

  const res = interactWithWidget(state, { cardId: "099", action: "primary" }, { now, basePages: 6, random: () => 0.99 });
  assert.deepEqual(res.meta?.claimedIds, ["022"]);
  assert.deepEqual(res.meta?.warmedIds, ["037"]);
  assert.equal(state.widgets!["022"].charges, 0);
  assert.equal(state.widgets!["006"].charges, 3, "partial Wine Spring stays aging");
  assert.equal(state.widgets!["037"].progress, 5, "Panda warmed ready Master Egg 037");
  assert.equal(state.widgets!["038"].hatched ?? false, false, "12/12 egg stays ready for manual hatch reveal");
  assert.match(res.statusText, /1 项产出，温养 1 枚奇蛋/);

  // Full 6/6 Wine Spring IS collected by Panda to avoid wasted AFK time
  const fullWineState: WidgetEngineBookState = {
    deck: ["099", "006"],
    widgets: { "006": { cardId: "006", charges: 6, accrualAt: now } },
  };
  const fullWineView = evaluateWidgetViews(fullWineState, { now, basePages: 6 }).find((v) => v.cardId === "099");
  assert.equal(fullWineView?.statusLine, "可代领 1 项产出");
  const fullWineRes = interactWithWidget(fullWineState, { cardId: "099", action: "primary" }, { now, basePages: 6, random: () => 0.99 });
  assert.deepEqual(fullWineRes.meta?.claimedIds, ["006"]);
  assert.equal(fullWineState.widgets!["006"].charges, 0);
});

test("Master Egg progresses purely via manual warm clicks and removing speed buffs never rolls progress back", () => {
  const start = 60_000_000;
  const after20m = start + 20 * 60_000;
  // Even with 047 (+35% speed) equipped and 20m elapsed, zero passive steps accrue automatically
  const state: WidgetEngineBookState = {
    deck: ["047", "037"],
    widgets: { "037": { cardId: "037", progress: 2, accrualAt: start, cooldownUntil: 0 } },
    cardExp: { "037": 0 },
  };
  interactWithWidget(state, { cardId: "037", action: "primary" }, { now: after20m, basePages: 6, random: () => 0.99 });
  // 2 base + 1 manual warm = 3 (no passive AFK step added), cooldown set by speed-scaled 3m interval
  assert.equal(state.widgets!["037"].progress, 3);
  assert.equal(state.widgets!["037"].custom?.pausedElapsedMs, 0);
  assert.ok((state.widgets!["037"].cooldownUntil || 0) > after20m);

  // Removing 047 right after must NOT roll 037's progress backwards!
  state.deck = ["037"];
  const [afterRemove] = evaluateWidgetViews(state, { now: after20m + 1000, basePages: 6, cardIds: ["037"] });
  assert.equal(afterRemove.progressLabel, "3/12");
});

test("076 Ruby honors shared return pool while 006 Wine Spring pays full WYSIWYG with zero smoothing", () => {
  const now = 70_000_000;
  // 076 Ruby with high multiplier but only 38 coins in shared return pool exposes raw vs capped clearly
  const rubyState: WidgetEngineBookState = {
    deck: ["048", "081", "074", "076"],
    economy: { availableCents: 3800, rubySpend: 0, stamps: 0 },
    widgets: { "076": { cardId: "076", custom: { roamCoins: 30 } } },
  };
  const rubyView = evaluateWidgetViews(rubyState, { now, basePages: 6 }).find((v) => v.cardId === "076")!;
  assert.equal(rubyView.previewCoins, 38);
  assert.ok((rubyView.rawPreviewCoins ?? 0) > 38);
  assert.equal(rubyView.throttled, true);
  assert.match(rubyView.statusLine, /返奖额度可领 38\/\d+ 金币，余款购包后补领/);

  // 006 Wine Spring at Lv.5 Stage 6 pays 100% of its raw yield with no smoothing text
  const wineState: WidgetEngineBookState = {
    deck: ["006"],
    cardExp: { "006": 20 },
    economy: { availableCents: 2500, rubySpend: 0, stamps: 0 },
    widgets: { "006": { cardId: "006", charges: 6, accrualAt: now } },
  };
  const fullWine = evaluateWidgetViews(wineState, { now, basePages: 6 }).find((v) => v.cardId === "006")!;
  assert.equal(fullWine.throttled ?? false, false);
  assert.equal(fullWine.previewCoins, fullWine.rawPreviewCoins);
  assert.equal(fullWine.previewCoins, 218);
  assert.equal(fullWine.statusLine, "陈酿满阶 · 可领 +218 金币");
});

test("004 美肌温泉 accrues smoothly by time alone once equipped, pauses on unequip, and reaches ready without opening packs", () => {
  const start = 90_000_000;
  // Equipping 004 via commitBookPresetDraft initializes altMeter.lastAccrualAt immediately
  const state: any = {
    deck: ["022"],
    activePresetId: "preset_1",
    presets: {
      preset_1: { id: "preset_1", name: "配置 1", deck: ["022"] },
      preset_2: { id: "preset_2", name: "配置 2", deck: [] },
      preset_3: { id: "preset_3", name: "配置 3", deck: [] },
    },
    altMeter: { value: 0, max: 100, lastAccrualAt: 0 },
    widgets: {},
  };
  commitBookPresetDraft(state, { presetId: "preset_1", deck: ["022", "004"], now: start });
  assert.equal(state.altMeter.lastAccrualAt, start, "equipping 004 anchors passive time accrual immediately");

  // 15 seconds later: smooth countdown decreases below 50 min
  const view15s = evaluateWidgetViews(state, { now: start + 15_000, basePages: 6 }).find((v) => v.cardId === "004")!;
  assert.ok((view15s.etaMs ?? 0) < 50 * 60_000 && (view15s.etaMs ?? 0) > 49 * 60_000, "etaMs ticks down smoothly every second");

  // 25 minutes later with ZERO packs opened -> 50/100 heat
  const t25m = start + 25 * 60_000;
  const view25m = evaluateWidgetViews(state, { now: t25m, basePages: 6 }).find((v) => v.cardId === "004")!;
  assert.equal(view25m.progressLabel, "50/100");
  assert.equal(view25m.ready, false);

  // Removing 004 banks the 50 heat and pauses passive accrual while unequipped
  commitBookPresetDraft(state, { presetId: "preset_1", deck: ["022"], now: t25m });
  assert.equal(state.altMeter.value, 50);
  assert.equal(state.altMeter.lastAccrualAt, 0);

  // Re-equipping 30 minutes later resumes from 50/100 (did not accrue while unequipped)
  const t55m = t25m + 30 * 60_000;
  commitBookPresetDraft(state, { presetId: "preset_1", deck: ["022", "004"], now: t55m });
  assert.equal(state.altMeter.value, 50);
  assert.equal(state.altMeter.lastAccrualAt, t55m);

  // 25 more minutes equipped with zero packs opened -> 100/100 ready and interactable!
  const t80m = t55m + 25 * 60_000;
  const viewReady = evaluateWidgetViews(state, { now: t80m, basePages: 6 }).find((v) => v.cardId === "004")!;
  assert.equal(viewReady.progressLabel, "100/100");
  assert.equal(viewReady.ready, true);
  const open = interactWithWidget(state, { cardId: "004", action: "primary" }, { now: t80m, basePages: 6 });
  assert.equal(open.meta?.springAnimation, true);
  assert.equal(state.altMeter.value, 0);
  assert.equal(state.altMeter.lastAccrualAt, t80m);
});

test("003 涌水之壶 halves remaining effective cooldown on 023 即兴书 and advances 0.5 effective cycle on producers even at >2x haste", () => {
  const now = 200_000_000;
  // Hatched 037 (+0.25) + 047 睡眠少女 (+0.35) => 1.6x global widgetSpeedMult;
  // SS haste on 023 & 022 gives 1.35x => 2.16x total speed.
  // 023 effective cooldown = round(480_000 / 2.16) = 222_222 ms (< raw 480_000 * 0.5 = 240_000 ms).
  const state: WidgetEngineBookState = {
    deck: ["037", "047", "003", "023", "022"],
    v5Affixes: {
      "023": { unlocked: [{ id: "haste", rank: "SS" }], equipped: ["haste"] },
      "022": { unlocked: [{ id: "haste", rank: "SS" }], equipped: ["haste"] },
    },
    widgets: {
      "037": { cardId: "037", hatched: true, progress: 12 },
      "003": { cardId: "003", accrualAt: now - 10 * 60_000 },
      "023": { cardId: "023", accrualAt: now },
      "022": { cardId: "022", charges: 0, accrualAt: now },
    },
  };
  const ctx = { now, ownedCardIds: new Set(state.deck), basePages: 8 };

  // Before pour: 023 is at 0% (etaMs = 222_222) and 022 has 0 charges
  const before023 = evaluateWidgetViews(state, ctx).find((v) => v.cardId === "023")!;
  assert.equal(before023.ready, false);
  assert.equal(before023.etaMs, 222_222);

  // Pour 003: 023 must drop to 50% remaining (~111_111 ms, 50% progress), NOT jump straight to 100% ready!
  interactWithWidget(state, { cardId: "003", action: "primary" }, ctx);
  const afterViews = evaluateWidgetViews(state, ctx);
  const after023 = afterViews.find((v) => v.cardId === "023")!;
  const after022 = afterViews.find((v) => v.cardId === "022")!;

  assert.equal(after023.ready, false, "023 must not become 100% ready from a single 003 pour at 2.16x haste");
  assert.equal(after023.progressLabel, "50%");
  assert.equal(after023.etaMs, 111_111);

  // Multi-charge producer 022 (effective interval 138_889 ms) advances by 0.5 effective cycle, NOT >1 full charge
  assert.equal(after022.charges, 0, "022 should advance by 0.5 effective cycle rather than overflowing into 1 full charge");

  // Pouring 003 a second time when 023 is at 50% halves remaining cooldown again (50% -> 75%, still not 100%)
  state.widgets!["003"].accrualAt = now - 10 * 60_000;
  interactWithWidget(state, { cardId: "003", action: "primary" }, ctx);
  const second023 = evaluateWidgetViews(state, ctx).find((v) => v.cardId === "023")!;
  assert.equal(second023.ready, false);
  assert.equal(second023.progressLabel, "75%");
  assert.equal(second023.etaMs, 55_555);
});

test("051 掌上飞龙 prioritizes cooling 003 涌水之壶 over earlier ready/producer cards, skips already-full 003, and advances 059", () => {
  const now = 210_000_000;
  // Earlier slots contain full 022 (3/3), partially charged 046 (1/3), ready 023 (100%), and cooling 003 (0L).
  // Without 001/074 boost, 051 refreshes 1 target — it must pick cooling 003, never full 022 or ready 023.
  const state: WidgetEngineBookState = {
    deck: ["022", "046", "023", "003", "051"],
    widgets: {
      "022": { cardId: "022", charges: 3, accrualAt: now - 20 * 60_000 },
      "046": { cardId: "046", charges: 1, accrualAt: now - 60_000 },
      "023": { cardId: "023", accrualAt: now - 20 * 60_000 },
      "003": { cardId: "003", accrualAt: now },
      "051": { cardId: "051", cooldownUntil: 0 },
    },
  };
  const ctx = { now, ownedCardIds: new Set(state.deck), basePages: 8 };

  const res = interactWithWidget(state, { cardId: "051", action: "primary" }, ctx);
  assert.match(res.statusText, /涌水之壶/u);
  const v003 = evaluateWidgetViews(state, ctx).find((v) => v.cardId === "003")!;
  assert.equal(v003.ready, true, "003 should immediately fill to 1440L after 051 dragon breath");
  assert.equal(v003.progressLabel, "1440L");

  // 003 must be strictly pourable right after 051 refresh (no off-by-1ms mismatch)
  const pour = interactWithWidget(state, { cardId: "003", action: "primary" }, ctx);
  assert.equal(pour.ok, true);

  // Now test skipping already-full 003: 003 is at 1440L in front, 023 & 056 are cooling behind it,
  // and 001 boosts 051 to refreshCount = 2 -> must skip 003 and refresh both 023 and 056.
  const skipState: WidgetEngineBookState = {
    deck: ["003", "023", "056", "001", "051"],
    widgets: {
      "003": { cardId: "003", accrualAt: now - 10 * 60_000 },
      "023": { cardId: "023", accrualAt: now },
      "056": { cardId: "056", cooldownUntil: now + 180_000 },
      "051": { cardId: "051", cooldownUntil: 0 },
    },
  };
  const skipCtx = { now, ownedCardIds: new Set(skipState.deck), basePages: 8 };
  const skipRes = interactWithWidget(skipState, { cardId: "051", action: "primary" }, skipCtx);
  assert.doesNotMatch(skipRes.statusText, /涌水之壶/u);
  assert.match(skipRes.statusText, /即兴书/u);
  assert.match(skipRes.statusText, /回忆照相馆/u);
  assert.equal(evaluateWidgetViews(skipState, skipCtx).find((v) => v.cardId === "023")!.ready, true);
  assert.equal(evaluateWidgetViews(skipState, skipCtx).find((v) => v.cardId === "056")!.ready, true);

  // 059 外语学校 has cooldownMs=0 in manifest but accrues 1 study min per 2 min -> 051 must grant +5 study minutes.
  const schoolState: WidgetEngineBookState = {
    deck: ["059", "051"],
    widgets: {
      "059": { cardId: "059", accrualAt: now, custom: { storedMin: 0 } },
      "051": { cardId: "051", cooldownUntil: 0 },
    },
  };
  const schoolCtx = { now, ownedCardIds: new Set(schoolState.deck), basePages: 6 };
  interactWithWidget(schoolState, { cardId: "051", action: "primary" }, schoolCtx);
  const v059 = evaluateWidgetViews(schoolState, schoolCtx).find((v) => v.cardId === "059")!;
  assert.equal(v059.ready, true, "059 should reach 5/20 study minutes and become ready after 051 refresh");
  assert.equal(v059.progressLabel, "5/20 分");
});

test("102 advances the last recorded 017 finish without charging for a lost copy again", () => {
  const state: WidgetEngineBookState = { deck: ["102"], catalogUnlocked: ["017", "102"] };
  const ctx = { now: 1_800_000_000_000, ownedCardIds: new Set(["102"]), collection: { "102|normal": 2, "102|alt": 1 } };
  const exchange = () => interactWithWidget(state, { cardId: "102", action: "primary" }, ctx);
  for (const stage of ["alt", "stereo"]) {
    state.deck = ["102"];
    assert.equal(evaluateWidgetViews(state, ctx)[0].progressLabel, "圣息共鸣");
    const result = exchange();
    assert.equal(result.grantedCards[0]?.variant, "alt");
    assert.equal(result.collectionDelta.filter(c => c.cardId === "102").reduce((sum, c) => sum + c.delta, 0), -3);
    assert.ok(state.catalogAltUnlocked?.includes("017"));
    assert.equal(Boolean(state.catalogStereoUnlocked?.includes("017")), stage === "stereo");
  }
  state.deck = ["102"];
  assert.throws(() => interactWithWidget(state, { cardId: "102", action: "primary" },
    { ...ctx, collection: { "102|normal": 1 } }), { code: "NEED_3_VOUCHERS" });
});

test("Transport Ticket uses the actual position multiplier, including 081 → 074, with no discount from overflow", () => {
  const check = (deck: string[], expected: number, basePages = 8) => {
    const buffs = evaluateActiveBuffs({ deck }, { basePages });
    assert.equal(buffs.shopDiscountPct, expected);
    const slot = buffs.pipeline.byCardId.get("266")!;
    assert.equal(ticketDiscount(slot)?.pct ?? 0, expected);
    const badge = buffs.badges.find(b => b.cardId === "266");
    if (expected) assert.ok(badge?.detail.includes(expected + "%"));
    else assert.equal(badge, undefined);
  };
  check(["266"], 6);
  check(["074", "266"], 6);
  check(["022", "074", "266"], 7);
  check(["022", "074", "049", "266"], 6);
  check(["081", "022", "074", "266"], 8);
  check(["013", "022", "074", "266"], 0, 3);
  const fullArt = evaluateActiveBuffs({ deck: ["266"] }, { altCardIds: new Set(["266"]) });
  assert.equal(fullArt.shopDiscountPct, Math.round(6 * fullArt.pipeline.slots[0].effectiveMult));
  assert.equal(evaluateActiveBuffs({ deck: ["022", "074", "027"] }).shopDiscountPct, 6);
  assert.equal(evaluateActiveBuffs({ deck: ["022", "074", "266"], activeTempBuffs: [
    { kind: "half_price_pack", id: "strong", value: 50, cardId: "098", chargesLeft: 1, label: "5 折", detail: "下 1 包 5 折", accent: "sun" },
  ] }).shopDiscountPct, 50);
});

test("016 counts a maxed right neighbor, and 081 uses permanent regular records without double-counting", () => {
  const ctx = { now: 1_800_000_000_000, basePages: 6 };
  const king = evaluateActiveBuffs({ deck: ["016", "022"], cardExp: { "022": 18 } }, ctx);
  assert.equal(king.growthExpMult, 1.45);
  const reversed = evaluateActiveBuffs({ deck: ["022", "016"], cardExp: { "022": 18 } }, ctx);
  assert.equal(reversed.growthExpMult, 1.25);
  const ids = CARD_CATALOG.filter(c => c.type !== "gm").slice(0, 20).map(c => c.id);
  const book = { deck: ["081"], catalogUnlocked: ids };
  assert.equal(evaluateActiveBuffs(book, { ...ctx, ownedCardIds: ids.slice(0, 4) }).treasuryCoinMult, 1.06);
  assert.equal(evaluateActiveBuffs({ ...book, catalogUnlocked: [...ids.slice(0, 19), "-001"] }, ctx).treasuryCoinMult, 1);
});

test("a global gold penalty cannot be bypassed by moving the mermaid after the cat", () => {
  const cat = "unnumbered-non-beckoning-cat";
  for (const deck of [[cat, "049"], ["049", cat]]) {
    assert.equal(evaluateActiveBuffs({ deck }).treasuryCoinMult, 1.02);
  }
});

test("identical redemptions keep both charges of the voucher or powder", () => {
  for (const [cardId, key, amount] of [["027", "stamps", 32], ["098", "silver", 200], ["054", "powder", 32]] as const) {
    const state: WidgetEngineBookState = { deck: [cardId], widgets: { [cardId]: { cardId, custom: { [key]: amount } } } };
    for (let i = 0; i < 2; i++) {
      interactWithWidget(state, { cardId, action: "primary" }, { now: 2_000_000 + i, basePages: 6, random: () => 0.99 });
    }
    assert.equal(state.activeTempBuffs?.length, 1);
    assert.equal(state.activeTempBuffs?.[0]?.chargesLeft, 2);
    assert.equal(state.widgets?.[cardId]?.custom?.[key], 0);
  }
});

test("scaled storage, journey threshold and pond speed match the active formation", () => {
  const ctx = { now: 2_000_000, basePages: 10 };
  assert.equal(evaluateActiveBuffs({ deck: ["048", "099"] }, ctx).storageCapBonus, 3);
  assert.equal(evaluateActiveBuffs({ deck: ["048", "101"] }, ctx).eventGaugeThresholdMult, 0.74);
  assert.equal(evaluateActiveBuffs({ deck: ["048", "7018"] }, ctx).kitonCount, 1.3);
});

test("022 shows its resolved bank capacity without leaking another deck's storage bonus", () => {
  for (const [deck, cap] of [[["022", "099"], 5], [["022"], 3]] as const) {
    const view = evaluateWidgetViews({ deck: [...deck] }, { now: 2_000_000, basePages: 6 }).find(v => v.cardId === "022");
    assert.equal(view?.maxCharges, cap);
    assert.equal(view?.manifest.effectLine, `四次元口袋定时攒金币，当前最多存 ${cap} 份`);
    assert.match(WIDGET_MANIFESTS["022"].effectLine, /基础容量 3 份/);
  }
});
