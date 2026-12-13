import test from "node:test";
import assert from "node:assert/strict";
import {
  EGG_WIDGET_IDS,
  WIDGET_CARD_IDS,
  evaluateActiveBuffs,
  evaluateSleepClockStatus,
  evaluateWidgetViews,
  interactWithWidget,
  onPackOpenedWidgetsHook,
  touchSleepClockAction,
  type WidgetEngineBookState,
} from "./widgets-engine.ts";
import { commitBookPresetDraft } from "./book-presets.ts";
import { applyRiskDiceRoll } from "../game-rules.js";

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

test("master egg takes 12 base warms (+1 each), enforces warm CD below 12, and cracks immediately when passive timer hits 12/12 during warm CD", () => {
  const start = 20_000_000;
  const state: WidgetEngineBookState = {
    deck: ["038"],
    widgets: {
      "038": { cardId: "038", progress: 0, accrualAt: start, cooldownUntil: 0, hatched: false, custom: {} },
    },
    cardExp: { "038": 0 },
  };

  // First warm advances by exactly 1 step (0 -> 1) and enters 3-minute warm cooldown
  const first = interactWithWidget(state, { cardId: "038", action: "primary" }, { now: start, random: () => 0.99 });
  assert.equal(state.widgets!["038"].progress, 1);
  assert.ok(first.statusText.includes("+1"));
  assert.ok((state.widgets!["038"].cooldownUntil || 0) > start);

  // Warming again while < 12 and in cooldown is still blocked by WIDGET_ON_COOLDOWN
  assert.throws(
    () => interactWithWidget(state, { cardId: "038", action: "primary" }, { now: start + 10_000 }),
    (err: { code?: string }) => err?.code === "WIDGET_ON_COOLDOWN",
  );

  // Remaining 11 base warms (with passive anchor reset so only manual warms count) reach 12/12 in 12 total warms
  let t = start;
  for (let step = 2; step <= 12; step += 1) {
    t += 3 * 60_000;
    state.widgets!["038"].accrualAt = t;
    interactWithWidget(state, { cardId: "038", action: "primary" }, { now: t, random: () => 0.99 });
    assert.equal(state.widgets!["038"].progress, step);
  }
  assert.equal(state.widgets!["038"].cooldownUntil, 0);
  const crackedAfter12 = interactWithWidget(state, { cardId: "038", action: "primary" }, { now: t + 1_000 });
  assert.equal(crackedAfter12.meta?.unifiedHatchAnimation, true);
  assert.equal(state.widgets!["038"].hatched, true);

  // Warm 10 -> 11 right before a 20m passive tick, then passive timer pushes it to 12/12 during the 3m warm CD
  const passiveState: WidgetEngineBookState = {
    deck: ["039"],
    widgets: {
      "039": { cardId: "039", progress: 10, accrualAt: start - 19.5 * 60_000, cooldownUntil: 0, hatched: false, custom: {} },
    },
    cardExp: { "039": 0 },
  };
  interactWithWidget(passiveState, { cardId: "039", action: "primary" }, { now: start, random: () => 0.99 });
  assert.equal(passiveState.widgets!["039"].progress, 11);
  assert.ok((passiveState.widgets!["039"].cooldownUntil || 0) > start + 60_000);

  // 31 seconds later: 20m passive step ticks -> curProgress = 11 + 1 = 12/12 while warm CD still has ~149s left
  const tReady = start + 31_000;
  const [view] = evaluateWidgetViews(passiveState, { now: tReady });
  assert.equal(view.progressLabel, "12/12");
  assert.equal(view.actionLabel, "破壳");
  assert.equal(view.ready, true);
  assert.equal(view.cooldownRemainingMs, 0);

  // Clicking 破壳 right away succeeds instead of throwing WIDGET_ON_COOLDOWN
  const hatched = interactWithWidget(passiveState, { cardId: "039", action: "primary" }, { now: tReady });
  assert.equal(hatched.meta?.unifiedHatchAnimation, true);
  assert.equal(hatched.meta?.hatchedKind, "master_egg");
  assert.equal(passiveState.widgets!["039"].hatched, true);
  assert.equal(passiveState.widgets!["039"].cooldownUntil, 0);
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

test("020 心度计 deterministic clock test: midnight-to-7am zero actions awards sleep gold once per day, midnight action voids it", () => {
  // Day 1 at 23:30 local
  const day1Night = new Date(2026, 11, 10, 23, 30, 0).getTime();
  // Day 2 at 08:00 local (slept through 00:00..07:00!)
  const day2Morning = new Date(2026, 11, 11, 8, 0, 0).getTime();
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

  // Staying up at 02:30 cancels next morning's reward!
  const stateNightOwl: WidgetEngineBookState = { deck: ["020"] };
  touchSleepClockAction(stateNightOwl, new Date(2026, 11, 11, 2, 30, 0).getTime());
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

test("078 孤独的蓝宝石 solo ×3 speed & double gold, 022 fixed 3-cap, 014 sever cap 2/4/6/8/10, and pack hooks", () => {
  const now = 50_000_000;
  const soloState: WidgetEngineBookState = {
    deck: ["078"],
    widgets: { "078": { cardId: "078", accrualAt: now - 10 * 60_000 } },
  };
  const views = evaluateWidgetViews(soloState, { now, basePages: 5 });
  assert.match(views[0].statusLine, /绝对孤独/);
  const soloClaim = interactWithWidget(soloState, { cardId: "078", action: "primary" }, { now, basePages: 5 });
  assert.ok(soloClaim.coinsDelta >= 200);

  // 014 sever cap scales by card level (Lv.3 -> 6 slots)
  const severState: WidgetEngineBookState = { deck: ["014"], cardExp: { "014": 3 } };
  assert.equal(evaluateActiveBuffs(severState, { now }).severCap, 6);

  // Pack open hook scales 004 altMeter, 054 powder, 027 stamps, 037 egg, and 089 tax proportionally with packWeight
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
  assert.equal(packState.widgets!["037"].progress, 2);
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
    },
    widgets: { "012": { cardId: "012", accrualAt: now - 8 * 3_600_000 } },
  };
  const collection = { "012|normal": 1, "001|normal": 1, "002|normal": 2 };
  const owned = new Set(["012", "001", "002"]);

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

  // 020 Sleep Clock: yesterday evening action + quiet night + 08:00 action latches eligibleDay through 09:00 action
  const sleepState: WidgetEngineBookState = { deck: ["020"] };
  const tYesterday = new Date(2026, 5, 9, 21, 30, 0).getTime();
  const tMorning1 = new Date(2026, 5, 10, 8, 0, 0).getTime();
  const tMorning2 = new Date(2026, 5, 10, 9, 0, 0).getTime();
  touchSleepClockAction(sleepState, tYesterday);
  touchSleepClockAction(sleepState, tMorning1);
  assert.equal(evaluateSleepClockStatus(sleepState, tMorning1).eligible, true);
  touchSleepClockAction(sleepState, tMorning2);
  assert.equal(evaluateSleepClockStatus(sleepState, tMorning2).eligible, true);
});
