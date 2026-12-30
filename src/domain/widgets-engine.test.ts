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
import { getCardGrowthSpec } from "../cards/core/growth-curves.ts";
import { applyPostEventPassives, normalizeEventGauge, VILLAGER_JOURNEY_COINS } from "./event-engine.ts";
import { SUB_AFFIX_IDS } from "./sub-affixes.ts";
import { presentTile } from "../widgets/widget-presentation.ts";
import { prepareBookState } from "../adventure-actions.js";

test("056 pays the old exposure once and 081 scales with permanent discoveries", () => {
  const photo: WidgetEngineBookState = { deck: ["056"], stats: { lastBigCoinGain: 2_000_000 } };
  const photoResult = interactWithWidget(photo, { cardId: "056", action: "primary" }, { now: 2_000_000, random: () => 0 });
  assert.equal(photoResult.coinsDelta, 1_000_000);
  assert.equal(photo.stats?.lastBigCoinGain, 0);
  assert.throws(() => interactWithWidget(photo, { cardId: "056", action: "primary" },
    { now: 2_720_000 }), { code: "PHOTO_EMPTY" });

  const buffs = evaluateActiveBuffs({
    deck: ["048", "081", "035", "076"],
    widgets: { "035": { cardId: "035", targetCardId: "081" } },
  }, { now: 2_000_000, basePages: 6, ownedCardIds: Array.from({ length: 140 }, (_, i) => String(i)) });
  // 7 blocks × 1% × (1.3 + 0.65) = 13.65% before rounding.
  assert.equal(buffs.treasuryCoinMult, 1.137); // 9.1% from 081 + 4.55% from its 035 copy
  assert.ok((buffs.pipeline.byCardId.get("076")?.effectiveMult ?? 0) > 2, "gem aura still applies");
});

test("023 event reward charge is consumed by the event path, not dropped by buff evaluation", () => {
  const buffs = evaluateActiveBuffs({
    deck: ["023"],
    activeTempBuffs: [{
      id: "impromptu-book-boost",
      cardId: "023",
      label: "即兴新章 · 奇遇奖励 +10%",
      detail: "本次岛屿奇遇奖励额外提升 +10%",
      accent: "violet",
      chargesLeft: 1,
      kind: "event_reward_boost",
      value: 0.1,
    }],
  });
  assert.equal(buffs.eventRewardMult, 1.1);
});

test("a full tree pays fruit only, and hidden E-H companions boost 008/046 silently", () => {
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

  assert.deepEqual(interactWithWidget(state, { cardId: "009", action: "primary" }, { now }).freePacks, {});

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
    // Compare the same production position, changing only companion ownership.
    deck: [...state.deck!],
    widgets: { "046": { cardId: "046", charges: 2, accrualAt: now } },
  };
  const baseGirl = interactWithWidget(baseGirlState, { cardId: "046", action: "primary" }, { now, ownedCardIds: new Set(["046"]) });
  const eggGirl = interactWithWidget(state, { cardId: "046", action: "primary" }, { now, ownedCardIds: new Set(["046", "unnumbered-gold-dust-girl-guard"]) });
  assert.ok(eggGirl.coinsDelta > baseGirl.coinsDelta);
  assert.match(eggGirl.statusText, /护卫/);
});

test("simplified pocket creatures (049/050/051) have zero stance clutter and scale with 001 一坪的密林", () => {
  const now = 2_000_000;
  // 001 helps all three creatures, with reduced transmission through team effects.
  const state: WidgetEngineBookState = {
    deck: ["001", "049", "050", "051", "096"],
    widgets: {
      "096": { cardId: "096", cooldownUntil: now + 120_000 },
    },
    cardExp: { "049": 0, "050": 0, "051": 0 },
  };

  const mods = evaluateActiveBuffs(state, { now, basePages: 6 });
  // 049 passes 25% of the family bonus through to the treasury.
  assert.equal(mods.treasuryCoinMult, 1.25);
  // 050 uses the same support rule: 1 + 0.4 × 1.25.
  assert.equal(mods.unownedWeightMult, 1.5);

  // 051 掌上飞龙 single-button refreshes cooldowns without stances
  const fly = interactWithWidget(state, { cardId: "051", action: "primary", targetCardId: "096" }, { now, basePages: 6 });
  assert.equal(fly.ok, true);
  assert.equal(state.widgets!["096"].cooldownUntil, 0);
});

test("unified egg hatching (037–045) keeps secrets pre-hatch, reveals diff on crack, and 007 loops cleanly every 6h", () => {
  const now = 5_000_000;
  const state: WidgetEngineBookState = {
    deck: ["037", "007"],
    widgets: {
      "037": { cardId: "037", progress: 22, accrualAt: now },
      "007": { cardId: "007", accrualAt: now - 6 * 3_600_000, custom: { pausedElapsedMs: 0 } },
    },
    cardExp: { "037": 0 },
  };

  assert.equal(EGG_WIDGET_IDS.length, 10);
  assert.ok(WIDGET_CARD_IDS.length >= 40);

  // Pre-hatch 037 does NOT emit buff badge yet
  assert.equal(evaluateActiveBuffs(state, { now }).badges.some((b) => b.cardId === "037"), false);

  // Warm 037 to 24/24 -> immediately crackable without waiting for warm cooldown!
  const warmToFull = interactWithWidget(state, { cardId: "037", action: "primary" }, { now });
  assert.equal(state.widgets!["037"].progress, 24);
  assert.equal(state.widgets!["037"].cooldownUntil, 0);
  assert.ok(warmToFull.statusText.includes("+2"));
  const [readyView] = evaluateWidgetViews(state, { now: now + 1_000, cardIds: ["037"] });
  assert.equal(readyView.actionLabel, "破壳");
  assert.equal(readyView.ready, true);
  assert.equal(readyView.cooldownRemainingMs, 0);

  const crack = interactWithWidget(state, { cardId: "037", action: "primary" }, { now: now + 1_000 });
  assert.equal(crack.meta?.unifiedHatchAnimation, true);
  assert.equal(crack.meta?.hatchedKind, "master_egg");
  assert.equal(evaluateActiveBuffs(state, { now }).badges.some((b) => b.cardId === "037"), true);

  // Simple 6h cycle 007 Pregnancy Stone births random A/S slot card and resets to 0
  const birth = interactWithWidget(state, { cardId: "007", action: "primary" }, { now, random: () => 0.3, ownedCardIds: new Set(["022"]) });
  assert.equal(birth.meta?.unifiedHatchAnimation, true);
  assert.equal(birth.grantedCards.length, 1);
  // Immediately trying again fails because cycle reset!
  assert.throws(
    () => interactWithWidget(state, { cardId: "007", action: "primary" }, { now: now + 1000 }),
    /孕育蓄力中/,
  );
});

test("master egg takes 12 manual warms (+2 each, 3-min CD), never auto-hatches passively, and cracks immediately at 24/24", () => {
  const start = 20_000_000;
  const state: WidgetEngineBookState = {
    deck: ["038"],
    widgets: {
      "038": { cardId: "038", progress: 0, accrualAt: start, cooldownUntil: 0, hatched: false, custom: {} },
    },
    cardExp: { "038": 0 },
  };

  // Even after sitting idle for 2 hours, progress stays strictly 0/24 (pure manual warming)
  const [idleView] = evaluateWidgetViews(state, { now: start + 120 * 60_000 });
  assert.equal(idleView.progressLabel, "0/24");
  assert.equal(idleView.actionLabel, "温养");
  assert.equal(idleView.ready, true);

  // First warm advances by exactly 1 step (0 -> 1) and enters 3-minute warm cooldown
  const first = interactWithWidget(state, { cardId: "038", action: "primary" }, { now: start, random: () => 0.99 });
  assert.equal(state.widgets!["038"].progress, 2);
  assert.ok(first.statusText.includes("+2"));
  assert.equal(state.widgets!["038"].cooldownUntil, start + 3 * 60_000);

  // Warming again while < 12 and in cooldown is still blocked by WIDGET_ON_COOLDOWN
  assert.throws(
    () => interactWithWidget(state, { cardId: "038", action: "primary" }, { now: start + 10_000 }),
    (err: { code?: string }) => err?.code === "WIDGET_ON_COOLDOWN",
  );

  // Remaining 11 manual warms (every 3 minutes) reach 24/24 with zero passive increments
  let t = start;
  for (let step = 2; step <= 12; step += 1) {
    t += 3 * 60_000;
    interactWithWidget(state, { cardId: "038", action: "primary" }, { now: t, random: () => 0.99 });
    assert.equal(state.widgets!["038"].progress, step * 2);
  }
  assert.equal(state.widgets!["038"].cooldownUntil, 0);
  const [readyView] = evaluateWidgetViews(state, { now: t + 1_000 });
  assert.equal(readyView.progressLabel, "24/24");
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

test("066 view reflects native quota and expands cleanly when leveled up", () => {
  const now = 11_000_000;
  const state: WidgetEngineBookState = {
    deck: ["066"],
    consumables: { "066": { remaining: 1, max: 1, lockedByRepair: false } },
    slimmingAppliedIds: ["049", "050", "051"],
  };
  const ctx = {
    now,
    collection: { "066|normal": 1, "066|alt": 0 },
    ownedCardIds: new Set(["066"]),
  };
  // At Lv.1, quota is 3/3 (already reached), while leveling to Lv.2 expands quota to 4!
  const lv1View = evaluateWidgetViews(state, ctx).find((view) => view.cardId === "066")!;
  assert.equal(lv1View.ready, false);
  state.cardExp = { "066": 2 };
  const lv2View = evaluateWidgetViews(state, ctx).find((view) => view.cardId === "066")!;
  assert.equal(lv2View.ready, true);
});

test("020 心度计 deterministic clock test: continuous 6h offline anytime awards sleep gold (no midnight clock gate)", () => {
  const start = Date.UTC(2026, 11, 10, 10, 0, 0); // 18:00 UTC+8 (daytime!)
  const after5h = start + 5 * 3_600_000;
  const after6h = start + 6 * 3_600_000;
  const state: WidgetEngineBookState = { deck: ["020"] };
  touchSleepClockAction(state, start);

  // 5h offline is not enough yet
  assert.equal(evaluateSleepClockStatus(state, after5h).eligible, false);
  // 6h continuous offline unlocks reward at ANY hour of day
  assert.equal(evaluateSleepClockStatus(state, after6h).eligible, true);

  const claim = interactWithWidget(state, { cardId: "020", action: "primary" }, { now: after6h });
  assert.ok(claim.coinsDelta >= 60);

  // Claiming again right after requires another 6h offline
  assert.throws(
    () => interactWithWidget(state, { cardId: "020", action: "primary" }, { now: after6h + 60_000 }),
    /再连续离线约 6 小时/,
  );
});

test("long-cycle sanctuaries (005, 012, 017, 029) work end-to-end and 012 keeps its source card", () => {
  const now = 100_000_000;
  const state: WidgetEngineBookState = {
    deck: ["005", "012", "017", "029"],
    widgets: {
      "005": { cardId: "005", accrualAt: now - 7 * 3_600_000, custom: { pausedElapsedMs: 0 } },
      "012": { cardId: "012", accrualAt: now - 9 * 3_600_000, custom: { pausedElapsedMs: 0 } },
      "017": { cardId: "017", accrualAt: now - 25 * 3_600_000, custom: { pausedElapsedMs: 0 } },
    },
    v5Affixes: {
      "022": { unlocked: [{ id: "expand", rank: "A" }], equipped: ["expand"] },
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

  // An SS target already owns the source's A affix. A rejected transfer
  // spends neither the affix nor the eight-hour charge.
  const transferFrom022 = { cardId: "012", action: "primary", cardIds: ["022"], choice: "expand" } as const;
  const chargeBefore = state.widgets!["012"]!.accrualAt;
  assert.throws(() => interactWithWidget(state, { ...transferFrom022, cardIds: ["022"], targetCardId: "163" },
    { now, ownedCardIds: owned, collection, basePages: 6 }), { code: "INVALID_TARGET" });
  state.v5Affixes!["005"] = { unlocked: [{ id: "expand", rank: "SS" }], equipped: ["expand"] };
  assert.throws(() => interactWithWidget(state, { ...transferFrom022, cardIds: ["022"], targetCardId: "005" },
    { now, ownedCardIds: owned, collection, basePages: 6 }), { code: "AFFIX_ALREADY_OWNED" });
  assert.equal(state.widgets!["012"]!.accrualAt, chargeBefore);
  assert.deepEqual(state.v5Affixes!["022"].unlocked, [{ id: "expand", rank: "A" }]);

  // 012 黄金辞典 accepts a retained 022 source and moves exactly one affix.
  state.v5Affixes!["022"].unlocked.push({ id: "haste", rank: "A" });
  state.widgets!["012"]!.accrualAt = now - 9 * 3_600_000;
  const dictFrom022 = interactWithWidget(state, { cardId: "012", action: "primary", cardIds: ["022"], targetCardId: "049", choice: "expand" }, { now, ownedCardIds: owned, collection, basePages: 6 });
  assert.equal(dictFrom022.ok, true);
  assert.deepEqual(dictFrom022.collectionDelta, []);
  assert.equal(state.v5Affixes!["022"].unlocked.some((a) => a.id === "expand"), false);
  assert.deepEqual(state.v5Affixes!["022"].unlocked, [{ id: "haste", rank: "A" }]);
  assert.deepEqual(state.v5Affixes!["022"].equipped, []);
  assert.equal(owned.has("022"), true);

  // 012 transfers 163's SS expand affix onto 049!
  state.widgets!["012"]!.accrualAt = now - 9 * 3_600_000;
  const dict = interactWithWidget(state, { cardId: "012", action: "primary", cardIds: ["163"], targetCardId: "049", choice: "expand" }, { now, ownedCardIds: owned, collection, basePages: 6 });
  assert.equal(dict.ok, true);
  assert.equal(state.v5Affixes!["049"].unlocked.some((a) => a.id === "expand" && a.rank === "SS"), true);

  // 017 大天使的气息 turns 049 into Full-Art!
  const angel = interactWithWidget(state, { cardId: "017", action: "primary", targetCardId: "049" }, { now, ownedCardIds: owned, basePages: 6 });
  assert.equal(angel.grantedCards[0].id, "049");
  assert.equal(angel.grantedCards[0].variant, "alt");

  // 029 强制预约券 rejects S/SS cards below Lv.7 and guarantees arrival!
  assert.throws(
    () => interactWithWidget(state, { cardId: "029", action: "primary", targetCardId: "001" }, { now, ownedCardIds: owned, basePages: 6 }),
    /S 级以下/,
  );
  interactWithWidget(state, { cardId: "029", action: "primary", targetCardId: "263" }, { now, ownedCardIds: owned, basePages: 6 });
  const arriveAt = Number(state.widgets!["029"].custom!.arriveAt) + 1000;
  const claimed = interactWithWidget(state, { cardId: "029", action: "claim_reservation" }, { now: arriveAt, ownedCardIds: owned, basePages: 6 });
  assert.equal(claimed.grantedCards[0].id, "263");
});

test("cutting an adjacent card includes 016 in the actual XP award", () => {
  const book: WidgetEngineBookState = { deck: ["014", "016", "022"], widgets: { "014": { cardId: "014", cooldownUntil: 1 } } };
  const result = interactWithWidget(book, { cardId: "014", action: "primary", targetCardId: "022" }, {
    now: 100_000_000, basePages: 6, ownedCardIds: new Set(book.deck), collection: { "014|normal": 1, "016|normal": 1, "022|normal": 2 },
  });
  assert.equal(result.expAwards[0].amount, 3);
  assert.equal(book.cardExp?.["022"], 3);
  assert.deepEqual(result.collectionDelta, [{ cardId: "022", variant: "normal", delta: -1 }]);
});

test("014 cuts one duplicate after 2h, awards that card up to 2 EXP, and blocks a second cut during cooldown", () => {
  const now = 110_000_000;
  const targetSpec = getCardGrowthSpec("049")!;
  const state: WidgetEngineBookState = {
    deck: ["014"],
    cardExp: { "049": 3 },
    widgets: { "014": { cardId: "014", cooldownUntil: now - 1 } },
  };
  const ctx = {
    now,
    ownedCardIds: new Set(["014", "049"]),
    collection: { "049|normal": 2 },
    basePages: 6,
  };

  const cut = interactWithWidget(state, { cardId: "014", action: "primary", targetCardId: "049" }, ctx);
  assert.deepEqual(state.severed, undefined);
  assert.deepEqual(cut.collectionDelta, [{ cardId: "049", variant: "normal", delta: -1 }]);
  assert.equal(cut.expAwards[0]?.amount, 2);
  assert.equal(state.cardExp?.["049"], 5);
  assert.equal(state.widgets?.["014"]?.cooldownUntil, now + 2 * 3_600_000);
  assert.match(cut.statusText, /049|经验 \+2/);

  assert.throws(
    () => interactWithWidget(state, { cardId: "014", action: "primary", targetCardId: "049" }, ctx),
    (err: { code?: string }) => err.code === "WIDGET_ON_COOLDOWN",
  );
  assert.equal(state.cardExp?.["049"], 5);

  const maxState: WidgetEngineBookState = {
    deck: ["014"],
    cardExp: { "049": targetSpec.maxExp },
    widgets: { "014": { cardId: "014", cooldownUntil: now - 1 } },
  };
  assert.throws(
    () => interactWithWidget(maxState, { cardId: "014", action: "primary", targetCardId: "049" }, ctx),
    (err: { code?: string }) => err.code === "INVALID_EXP_TARGET",
  );
  assert.equal(maxState.cardExp?.["049"], targetSpec.maxExp);
  assert.equal(maxState.widgets?.["014"]?.cooldownUntil, now - 1);

  // Experience-bearing Book! items are valid targets too (585 is an item,
  // not a designated slot card), as long as two physical copies remain.
  const itemState: WidgetEngineBookState = {
    deck: ["014"],
    widgets: { "014": { cardId: "014", cooldownUntil: now - 1 } },
  };
  const itemCut = interactWithWidget(
    itemState,
    { cardId: "014", action: "primary", targetCardId: "585" },
    { now, ownedCardIds: new Set(["014", "585"]), collection: { "585|normal": 2 }, basePages: 6 },
  );
  assert.deepEqual(itemCut.collectionDelta, [{ cardId: "585", variant: "normal", delta: -1 }]);
  assert.equal(itemCut.expAwards[0]?.cardId, "585");
});

test("014/015 first placement starts a two-hour charge, while an existing entry keeps its progress", () => {
  const now = 120_000_000;
  const catalogById = new Map(CARD_CATALOG.map((card) => [String(card.id), card]));
  const collection = {
    "014|normal": 1,
    "015|normal": 1,
    "049|normal": 2,
  };
  const loadContext = { collection, catalogById, now };
  const prepared = prepareBookState(
    { schemaVersion: 6, growthVersion: 3, deck: ["014", "015"] },
    loadContext,
  );
  const state = prepared.bookState as WidgetEngineBookState;
  const firstReadyAt = now + 2 * 60 * 60_000;
  assert.equal(state.widgets?.["014"]?.cooldownUntil, firstReadyAt);
  assert.equal(state.widgets?.["015"]?.cooldownUntil, firstReadyAt);
  assert.equal(evaluateWidgetViews(state, { now, cardIds: ["014", "015"] }).every((view) => !view.ready), true);
  assert.throws(
    () => interactWithWidget(state, { cardId: "014", action: "primary", targetCardId: "049" }, {
      now,
      ownedCardIds: new Set(["014", "015", "049"]),
      collection,
      basePages: 6,
    }),
    (error: { code?: string }) => error.code === "WIDGET_ON_COOLDOWN",
  );
  assert.equal(evaluateWidgetViews(state, { now: now + 2 * 60 * 60_000 - 1, cardIds: ["014", "015"] }).every((view) => !view.ready), true);
  assert.throws(
    () => interactWithWidget(state, { cardId: "014", action: "primary", targetCardId: "049" }, {
      now: now + 2 * 60 * 60_000 - 1,
      ownedCardIds: new Set(["014", "015", "049"]),
      collection,
      basePages: 6,
    }),
    (error: { code?: string }) => error.code === "WIDGET_ON_COOLDOWN",
  );
  const readyAt = now + 2 * 60 * 60_000;
  assert.equal(evaluateWidgetViews(state, { now: readyAt, cardIds: ["014", "015"] }).every((view) => view.ready), true);
  const cut = interactWithWidget(state, { cardId: "014", action: "primary", targetCardId: "049" }, {
    now: readyAt,
    ownedCardIds: new Set(["014", "015", "049"]),
    collection,
    basePages: 6,
  });
  assert.equal(cut.ok, true);
  const wish = interactWithWidget(state, { cardId: "015", action: "primary", choice: "coins" }, {
    now: readyAt,
    ownedCardIds: new Set(["014", "015", "049"]),
    collection,
    basePages: 6,
    random: () => 0,
  });
  assert.equal(wish.ok, true);

  const prior = {
    cardId: "014",
    progress: 0.75,
    accrualAt: now - 30 * 60_000,
    cooldownUntil: now + 17 * 60_000,
  };
  const preserved = prepareBookState(
    { schemaVersion: 6, growthVersion: 3, deck: ["014"], widgets: { "014": prior } },
    loadContext,
  ).bookState as WidgetEngineBookState;
  assert.equal(preserved.widgets?.["014"]?.progress, prior.progress);
  assert.equal(preserved.widgets?.["014"]?.accrualAt, prior.accrualAt);
  assert.equal(preserved.widgets?.["014"]?.cooldownUntil, prior.cooldownUntil);
});

test("078 孤独的蓝宝石 tapers empty-page bonuses, removes solo speed/double price, and raises solo storage", () => {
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
  assert.equal(soloClaim.coinsDelta, 31, "level 1: 2 charges × 14 × (1 + 4 empty pages × 3%)");

  // 014 has one fixed effect tier and a fixed two-card sever cap.
  const severState: WidgetEngineBookState = { deck: ["014"], cardExp: { "014": 3 } };
  assert.equal(evaluateActiveBuffs(severState, { now }).severCap, 2);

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
  assert.equal(catalogPay.coinsDelta, 10, "8 + floor(40 / 15) × 1 at level 1");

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

  // New journey deposits are snapshotted at event time, so a later deck
  // multiplier cannot re-price the stored 54-coin Lv.7 move.
  const frozenRuby: WidgetEngineBookState = {
    deck: ["048", "076"],
    widgets: { "048": { cardId: "048" }, "076": { cardId: "076", custom: { roamCoins: 54, roamCoinsFrozen: true } } },
  };
  const frozenRubyPay = interactWithWidget(frozenRuby, { cardId: "076", action: "primary" }, { now, basePages: 6 });
  assert.equal(frozenRubyPay.coinsDelta, 54, "event-time Ruby value is not amplified again at claim");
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
    deck: ["089"], cardExp: { "089": 16 },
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
  // 089 A-rank thresholds [0,1,3,6,11,18,27]; caps 240 + (lv-1)*30 => [240,270,300,330,360,390,420]
  book.deck = ["000", "089"];
  check(now, 5, 360);
  book.deck = ["089"];
  check(now, 4, 330);
  book.activeOverlays = [{
    id: "tall", cardId: "067", kind: "tall_plus_level", targetCardId: "089",
    label: "", detail: "", accent: "sun", expiresAt: now + 1000,
  }];
  check(now, 5, 360);
  check(now + 1000, 4, 330);
  book.cardExp!["089"] = 36;
  check(now, 7, 420);
  check(now + 1000, 6, 390);

  const legacy: WidgetEngineBookState = { deck: ["000", "089"], cardExp: { "089": 16 } };
  assert.equal(creditTaxGauntlet(legacy, 400, now), 360);
  legacy.deck = ["089"];
  assert.equal(creditTaxGauntlet(legacy, 1, now), 0);
  assert.equal(legacy.widgets!["089"].custom?.taxCoins, 360);
  const claim = () => interactWithWidget(legacy, { cardId: "089", action: "primary" }, { now });
  assert.equal(claim().coinsDelta, 330);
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
  // 043/058/fortune improve the odds; the outcome still requires a roll.
  assert.equal(evaluateWidgetViews(state, ctx).find(v => v.cardId === "089")?.previewCoins, 16);
  assert.equal(claim(0.999).coinsDelta, 16);
  assert.equal(claim(0.01).coinsDelta, 23);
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

test("012 Golden Dictionary blocks self-transfer and keeps the source in presets; 027/098 discounts & 004 accrual", () => {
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
    /不能选择.*黄金辞典/,
  );

  // Transferring the only copy of 001 keeps the source card in deck and presets.
  const okRes = interactWithWidget(
    state,
    { cardId: "012", action: "transfer_affix", cardIds: ["001"], targetCardId: "002", choice: "amplify" },
    { now, basePages: 6, ownedCardIds: owned, collection },
  );
  assert.equal(okRes.ok, true);
  assert.equal((state.deck || []).includes("001"), true);
  assert.equal(state.presets!.preset_2.deck.includes("001"), true);
  assert.deepEqual(okRes.collectionDelta, []);
  assert.ok(state.v5Affixes!["002"].unlocked.some((a) => a.id === "amplify" && a.rank === "SS"));

  // Transferring the only equipped affix leaves the remaining unlocked affix unequipped
  state.widgets!["012"]!.accrualAt = now - 8 * 3_600_000;
  const okRes2 = interactWithWidget(
    state,
    { cardId: "012", action: "transfer_affix", cardIds: ["003"], targetCardId: "002", choice: "haste" },
    { now, basePages: 6, ownedCardIds: owned, collection },
  );
  assert.equal(okRes2.ok, true);
  assert.deepEqual(state.v5Affixes!["003"].equipped, []);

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

test("015 Genie follows slot -> non-slot -> duplicate priority and never leaks unowned reserved cards", () => {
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

  // Tier 3 (duplicate): all ordinary cards are recorded, so missing Full-Arts do
  // not create a third tier; the wish immediately replays an eligible regular card.
  const recordedAllRegularPlus015 = [...allRegularIds, "015"];
  const unlockedAltsExceptTwo = recordedAllRegularPlus015.filter((id) => id !== "015" && id !== "1001");
  const state3: WidgetEngineBookState = {
    deck: ["015"],
    catalogUnlocked: recordedAllRegularPlus015,
    catalogAltUnlocked: unlockedAltsExceptTwo,
  };
  const plan3 = resolveGenieCardWishPlan(state3, recordedAllRegularPlus015, []);
  assert.equal(plan3.tier, "duplicate");
  assert.equal(plan3.missingSlotCount, 0);
  assert.equal(plan3.missingNonSlotCount, 0);
  assert.equal(plan3.missingAltCount, 1);
  assert.ok(plan3.pool.length > 0, "duplicate fallback has an eligible regular pool");
  const wish3 = interactWithWidget(
    state3,
    { cardId: "015", action: "primary", choice: "card" },
    { now, ownedCardIds: recordedAllRegularPlus015, altCardIds: [], basePages: 6, random: () => 0 },
  );
  assert.equal(wish3.grantedCards[0]?.variant, "normal");
  assert.equal(wish3.meta?.genieWishTier, "duplicate");
  assert.equal(wish3.meta?.duplicate, true);
  assert.ok(!RESERVED_EVENT_CARD_IDS.has(wish3.grantedCards[0]?.id || ""));

  // Exhausted only when there is no eligible owned regular card to replay.
  const state4: WidgetEngineBookState = {
    deck: ["015"],
    catalogUnlocked: recordedAllRegularPlus015,
    catalogAltUnlocked: recordedAllRegularPlus015,
  };
  const onlyGenieOwned = new Set(["015"]);
  const plan4 = resolveGenieCardWishPlan(state4, onlyGenieOwned, recordedAllRegularPlus015);
  assert.equal(plan4.tier, "exhausted");
  assert.equal(plan4.missingAltCount, 0);
  assert.throws(
    () =>
      interactWithWidget(
        state4,
        { cardId: "015", action: "primary", choice: "card" },
        { now, ownedCardIds: onlyGenieOwned, altCardIds: recordedAllRegularPlus015, basePages: 6, random: () => 0 },
      ),
    (err: { code?: string }) => err.code === "GENIE_NO_UNOWNED_CARD",
  );
  assert.equal(state4.widgets?.["015"]?.cooldownUntil ?? 0, 0, "rejected card wish must not consume 015 cooldown");
});

test("003 Water Jar & 051 Dragon clearly document timed-card scope and 003 skips long-cycle 012 Golden Dictionary", () => {
  assert.match(WIDGET_MANIFESTS["003"].effectLine, /定时卡牌/u);
  assert.match(WIDGET_MANIFESTS["051"].effectLine, /定时卡牌/u);

  const now = 95_000_000;
  const state: WidgetEngineBookState = {
    deck: ["003", "012"],
    widgets: {
      "003": { cardId: "003", accrualAt: now - 10 * 60_000 },
      "012": { cardId: "012", accrualAt: now, custom: { pausedElapsedMs: 0 } },
    },
  };
  const res = interactWithWidget(state, { cardId: "003", action: "primary" }, { now, ownedCardIds: new Set(["003", "012"]), basePages: 6 });
  assert.match(res.statusText, /长耗时卡牌不受影响/u);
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

test("056 photo studio honors vigor 2x past 90 cap, 015 card wish has no coin branch, 060 can deliver travel spells, and 022 previews tapered payouts", () => {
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

  // 056 with lastBigCoinGain=200 (uncapped 50% = 100) and vigor active doubles cleanly to 200
  const photoState: WidgetEngineBookState = {
    deck: ["056"],
    stats: { lastBigCoinGain: 200 },
    activeOverlays: [vigorOverlay],
  };
  const photoViews = evaluateWidgetViews(photoState, { now });
  assert.equal(photoViews[0]?.previewCoins, 200);
  assert.equal(photoViews[0]?.vigorDoubledPreview, true);
  const photoRes = interactWithWidget(photoState, { cardId: "056", action: "primary" }, { now, random: () => 0.5 });
  assert.equal(photoRes.coinsDelta, 200);
  assert.match(photoRes.statusText, /双倍触发/);

  // 015 exposes only its ready state; the wish always settles as a card result.
  const genieState: WidgetEngineBookState = { deck: ["048", "015"] };
  const genieView = evaluateWidgetViews(genieState, { now }).find((v) => v.cardId === "015");
  assert.equal(genieView?.previewCoins, undefined);
  assert.match(genieView?.statusLine || "", /左右摩擦后可以许愿/);
  const genieRes = interactWithWidget(genieState, { cardId: "015", action: "primary", choice: "coins" }, { now, random: () => 0.5 });
  assert.equal(genieRes.coinsDelta, 0);
  assert.equal(genieRes.grantedCards.length, 1);
  assert.equal(genieRes.grantedCards[0]?.variant, "normal");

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
      // 037 unhatched & ready to warm; 038 already 24/24 ready to crack (must wait for player hatch reveal!)
      "037": { cardId: "037", progress: 8, accrualAt: now, cooldownUntil: 0 },
      "038": { cardId: "038", progress: 24, accrualAt: now, cooldownUntil: 0 },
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
  assert.equal(state.widgets!["037"].progress, 10, "Panda warmed ready Master Egg 037");
  assert.equal(state.widgets!["038"].hatched ?? false, false, "24/24 egg stays ready for manual hatch reveal");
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
  // 2 base + 2 manual warmth = 4 (no passive AFK step added), cooldown set by speed-scaled 3m interval
  assert.equal(state.widgets!["037"].progress, 4);
  assert.equal(state.widgets!["037"].custom?.pausedElapsedMs, 0);
  assert.ok((state.widgets!["037"].cooldownUntil || 0) > after20m);

  // Removing 047 right after must NOT roll 037's progress backwards!
  state.deck = ["037"];
  const [afterRemove] = evaluateWidgetViews(state, { now: after20m + 1000, basePages: 6, cardIds: ["037"] });
  assert.equal(afterRemove.progressLabel, "4/24");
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

  // 006 Wine Spring at Lv.6 (exp=20 on A-curve, ×1.4) Stage 6 pays 100% of its raw yield (90 × 1.4 = 126)
  const wineState: WidgetEngineBookState = {
    deck: ["006"],
    cardExp: { "006": 40 },
    economy: { availableCents: 2500, rubySpend: 0, stamps: 0 },
    widgets: { "006": { cardId: "006", charges: 6, accrualAt: now } },
  };
  const fullWine = evaluateWidgetViews(wineState, { now, basePages: 6 }).find((v) => v.cardId === "006")!;
  assert.equal(fullWine.throttled ?? false, false);
  assert.equal(fullWine.previewCoins, fullWine.rawPreviewCoins);
  assert.equal(fullWine.previewCoins, 126);
  assert.equal(fullWine.statusLine, "陈酿满阶 · 可领 +126 金币");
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
  // 037 Lv.1 and 047 Lv.7 contribute 22% total global speed.
  // 023 with SS haste runs at 1.22 × 1.35 = 1.647× speed.
  const state: WidgetEngineBookState = {
    deck: ["037", "047", "003", "023", "022"],
    cardExp: { "047": 54 },
    v5Affixes: {
      "023": { unlocked: [{ id: "haste", rank: "SS" }], equipped: ["haste"] },
      "022": { unlocked: [{ id: "haste", rank: "SS" }], equipped: ["haste"] },
    },
    widgets: {
      "037": { cardId: "037", hatched: true, progress: 24 },
      "003": { cardId: "003", accrualAt: now - 10 * 60_000 },
      "023": { cardId: "023", accrualAt: now },
      "022": { cardId: "022", charges: 0, accrualAt: now },
    },
  };
  const ctx = { now, ownedCardIds: new Set(state.deck), basePages: 8 };

  // Before pour: 023 is at 0% (etaMs = 291_439) and 022 has 0 charges
  const before023 = evaluateWidgetViews(state, ctx).find((v) => v.cardId === "023")!;
  assert.equal(before023.ready, false);
  assert.equal(before023.etaMs, 291_439);

  // Pour 003: 023 drops by 50% (Lv.1 -> 145_719 ms remaining, 50% progress)
  interactWithWidget(state, { cardId: "003", action: "primary" }, ctx);
  const afterViews = evaluateWidgetViews(state, ctx);
  const after023 = afterViews.find((v) => v.cardId === "023")!;
  const after022 = afterViews.find((v) => v.cardId === "022")!;

  assert.equal(after023.ready, false, "023 must not become 100% ready from a single 003 pour");
  assert.equal(after023.progressLabel, "50%");
  assert.equal(after023.etaMs, 145_719);

  // Multi-charge producer 022 (effective interval 191_083 ms) advances by 0.5 effective cycle, NOT >1 full charge
  assert.equal(after022.etaMs, 95_541);
  assert.equal(after022.charges, 0, "022 should advance by 0.5 effective cycle rather than overflowing into 1 full charge");

  // Pouring 003 a second time when 023 is at 50% halves remaining cooldown again (50% -> 75%, still not 100%)
  state.widgets!["003"].accrualAt = now - 10 * 60_000;
  interactWithWidget(state, { cardId: "003", action: "primary" }, ctx);
  const second023 = evaluateWidgetViews(state, ctx).find((v) => v.cardId === "023")!;
  assert.equal(second023.ready, false);
  assert.equal(second023.progressLabel, "75%");
  assert.equal(second023.etaMs, 72_859);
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
    stats: { lastBigCoinGain: 100 },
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
  assert.equal(
    ticketDiscount({ cardId: "266", mimicCardId: null, active: true, effectiveLevel: 2, effectiveMult: 1 })?.pct,
    7.5,
    "266 keeps its half-percent growth value instead of rounding it away",
  );
  check(["074", "266"], 6);
  check(["022", "049", "074", "266"], 6.12);
  check(["022", "074", "049", "266"], 6);
  check(["081", "022", "074", "266"], 6.12);
  check(["013", "022", "074", "266"], 0, 3);
  const fullArt = evaluateActiveBuffs({ deck: ["266"] }, { altCardIds: new Set(["266"]) });
  assert.equal(fullArt.shopDiscountPct, ticketDiscount(fullArt.pipeline.slots[0])?.pct);
  assert.equal(evaluateActiveBuffs({ deck: ["022", "074", "027"] }).shopDiscountPct, 10);
  assert.equal(evaluateActiveBuffs({ deck: ["022", "074", "266"], activeTempBuffs: [
    { kind: "half_price_pack", id: "strong", value: 50, cardId: "098", chargesLeft: 1, label: "5 折", detail: "下 1 包 5 折", accent: "sun" },
  ] }).shopDiscountPct, 50);
});

test("016 grants flat XP to either immediate neighbor, and 081 uses permanent regular records without double-counting", () => {
  const ctx = { now: 1_800_000_000_000, basePages: 6 };
  // The flat bonus is directional in placement and equal on either side.
  const king = evaluateActiveBuffs({ deck: ["016", "022"], cardExp: { "022": 54 } }, ctx);
  assert.equal(king.growthExpBonusByCardId["022"], 1);
  const reversed = evaluateActiveBuffs({ deck: ["022", "016"], cardExp: { "022": 54 } }, ctx);
  assert.equal(reversed.growthExpBonusByCardId["022"], 1);
  const ids = CARD_CATALOG.filter(c => c.type !== "gm").slice(0, 20).map(c => c.id);
  const book = { deck: ["081"], catalogUnlocked: ids };
  assert.equal(evaluateActiveBuffs(book, { ...ctx, ownedCardIds: ids.slice(0, 4) }).treasuryCoinMult, 1.01);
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

test("fixed storage, scaled journey threshold and pond speed match the active formation", () => {
  const ctx = { now: 2_000_000, basePages: 10 };
  assert.equal(evaluateActiveBuffs({ deck: ["048", "099"] }, ctx).storageCapBonus, 2);
  assert.equal(evaluateActiveBuffs({ deck: ["048", "101"] }, ctx).eventGaugeThresholdMult, 0.755);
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

test("065 only advances active started master eggs and preserves fractional 12-cell progress", () => {
  const now = 2_100_000_000;
  const state: WidgetEngineBookState = {
    deck: ["065", "037"],
    cardExp: { "065": 2, "037": 0 },
    widgets: {
      "037": { cardId: "037", progress: 5, accrualAt: now, cooldownUntil: 0 },
      // This is a stale, un-equipped record and must not receive the potion.
      "038": { cardId: "038", progress: 7, accrualAt: now, cooldownUntil: 0 },
      "039": { cardId: "039", progress: 4, accrualAt: now, cooldownUntil: 0, hatched: true },
    },
  };
  const ctx = {
    now,
    basePages: 6,
    ownedCardIds: new Set(["065", "037"]),
    collection: { "065|normal": 1, "037|normal": 1 },
  };

  interactWithWidget(state, { cardId: "065", action: "primary" }, ctx);
  assert.equal(state.widgets?.["037"]?.progress, 5.96, "Lv.2 restores 4% of the 24-point meter");
  assert.equal(state.widgets?.["038"]?.progress, 7, "un-equipped stale eggs are untouched");
  assert.equal(state.widgets?.["039"]?.progress, 4, "hatched eggs are untouched");

  interactWithWidget(state, { cardId: "065", action: "primary" }, ctx);
  assert.equal(state.widgets?.["037"]?.progress, 6.92, "fractional progress survives the second use");
  assert.equal(state.widgets?.["037"]?.hatched ?? false, false);
  assert.equal(state.widgets?.["040"], undefined, "the potion does not create missing egg records");
});

test("017 rejects an owned low-rank plain card before consuming the ready sanctuary", () => {
  const now = 2_200_000_000;
  const state: WidgetEngineBookState = {
    deck: ["017"],
    widgets: {
      "017": { cardId: "017", accrualAt: now - 24 * 3_600_000, custom: { pausedElapsedMs: 0 } },
    },
  };

  assert.throws(
    () => interactWithWidget(
      state,
      { cardId: "017", action: "primary", targetCardId: "163" },
      { now, basePages: 6, ownedCardIds: new Set(["017", "163"]) },
    ),
    (err: { code?: string }) => err.code === "INVALID_TARGET",
  );
  assert.equal(state.widgets?.["017"]?.custom?.pausedElapsedMs, 0);
});

test("102 advances existing 017 charge once and clamps the final remainder", () => {
  const now = 2_300_000_000;
  const state: WidgetEngineBookState = {
    deck: ["102", "017"],
    catalogUnlocked: ["102", "017"],
    widgets: {
      "017": { cardId: "017", accrualAt: now - 20 * 3_600_000, custom: { pausedElapsedMs: 0 } },
    },
  };
  const ctx = {
    now,
    basePages: 6,
    ownedCardIds: new Set(["102", "017"]),
    collection: { "102|normal": 1, "017|normal": 1 },
  };

  const before = evaluateWidgetViews(state, ctx).find((view) => view.cardId === "102");
  assert.equal(before?.ready, true);
  assert.equal(before?.custom?.angelRemainingMs, 4 * 3_600_000);
  assert.match(before?.statusLine || "", /还差 4 小时/);

  const result = interactWithWidget(state, { cardId: "102", action: "primary" }, ctx);
  assert.equal(result.meta?.angelBoostMs, 4 * 3_600_000);
  assert.equal(result.meta?.angelBoostPct, 16.7);
  assert.equal(state.widgets?.["017"]?.custom?.pausedElapsedMs, 4 * 3_600_000);
  assert.deepEqual(result.collectionDelta, [{ cardId: "102", variant: "normal", delta: -1 }]);
  assert.match(result.statusText, /刚好填满/);
});

test("017 enters affix-blessing fallback once all owned regular full arts are collected, breaking the 017/102 deadlock", () => {
  const now = 2_400_000_000;
  const state: WidgetEngineBookState = {
    deck: ["017", "102"],
    catalogUnlocked: ["017", "022", "049", "102"],
    catalogAltUnlocked: ["017", "022", "049", "102"],
    catalogStereoUnlocked: ["017"],
    cardExp: { "017": 0 }, // The first charge already grants SS.
    widgets: {
      "017": { cardId: "017", accrualAt: now - 25 * 3_600_000, custom: { pausedElapsedMs: 0 } },
    },
  };
  const ctx = {
    now,
    basePages: 6,
    ownedCardIds: new Set(["017", "022", "049", "102"]),
    altCardIds: new Set(["017", "022", "049", "102"]),
    collection: { "017|alt": 1, "022|alt": 1, "049|alt": 1, "102|alt": 2 },
    random: () => 0,
  };

  // Before discharging 017: 017 enters affix fallback mode and 102 directs the player there.
  const beforeViews = evaluateWidgetViews(state, ctx);
  const view017 = beforeViews.find((v) => v.cardId === "017")!;
  const view102Before = beforeViews.find((v) => v.cardId === "102")!;
  assert.equal(view017.ready, true);
  assert.equal(view017.actionLabel, "赐福");
  assert.equal(view017.custom?.angelAffixFallback, true);
  assert.equal(view102Before.ready, false);
  assert.equal(view102Before.custom?.angelAffixFallback, true);
  assert.match(view102Before.statusLine, /赐福副词条/);

  // 017 discharges cleanly without minting duplicate full-art, grants an SS affix, and resets its timer.
  const blessRes = interactWithWidget(state, { cardId: "017", action: "primary", targetCardId: "049" }, ctx);
  assert.equal(blessRes.grantedCards.length, 0);
  assert.equal(blessRes.collectionDelta.length, 0);
  assert.equal(blessRes.meta?.affixOnlyFallback, true);
  assert.equal(state.v5Affixes?.["049"]?.unlocked.some((a) => a.rank === "SS"), true);
  assert.equal(state.widgets?.["017"]?.accrualAt, now);
  assert.equal(state.widgets?.["017"]?.custom?.pausedElapsedMs, 0);

  // Immediately after 017 resets, 102 becomes usable to accelerate 017 again.
  const view102After = evaluateWidgetViews(state, ctx).find((v) => v.cardId === "102")!;
  assert.equal(view102After.ready, true);
  assert.equal(view102After.custom?.angelCanAccelerate, true);
  const boostRes = interactWithWidget(state, { cardId: "102", action: "primary" }, ctx);
  assert.equal(boostRes.meta?.angelBoostPct, 50);
  assert.deepEqual(boostRes.collectionDelta, [{ cardId: "102", variant: "alt", delta: -1 }]);
});

test("017 still rejects already-alt target while another non-alt regular card exists, and still resets when target has all SS affixes in fallback mode", () => {
  const now = 2_500_000_000;
  const state: WidgetEngineBookState = {
    deck: ["017"],
    widgets: {
      "017": { cardId: "017", accrualAt: now - 24 * 3_600_000, custom: { pausedElapsedMs: 0 } },
    },
  };
  assert.throws(
    () =>
      interactWithWidget(
        state,
        { cardId: "017", action: "primary", targetCardId: "049" },
        { now, basePages: 6, ownedCardIds: new Set(["017", "022", "049"]), altCardIds: new Set(["049"]) },
      ),
    (err: { code?: string }) => err.code === "ALREADY_ALT",
  );

  // Once 022 is also full-art and 049 already owns every sub-affix at SS, 017 still discharges and resets cleanly.
  state.v5Affixes = {
    "049": {
      unlocked: SUB_AFFIX_IDS.map((id) => ({ id, rank: "SS" as const })),
      equipped: ["amplify", "haste"],
    },
  };
  const maxedRes = interactWithWidget(
    state,
    { cardId: "017", action: "primary", targetCardId: "049" },
    { now, basePages: 6, ownedCardIds: new Set(["017", "022", "049"]), altCardIds: new Set(["022", "049"]) },
  );
  assert.equal(maxedRes.grantedCards.length, 0);
  assert.equal(maxedRes.meta?.affixOnlyFallback, true);
  assert.equal(maxedRes.meta?.affixOutcome, "kept");
  assert.equal(state.widgets?.["017"]?.accrualAt, now);
});

test("102 marks initial 017 summon ready at 3 copies, prioritizes resonance over full 017, and respects paused 017", () => {
  const now = 2_600_000_000;
  // 1. First summon of 017 (3 copies, no 017 owned yet) must be ready in view.
  const summonState: WidgetEngineBookState = { deck: ["102"], catalogUnlocked: ["102"] };
  const summonView = evaluateWidgetViews(summonState, {
    now,
    basePages: 6,
    ownedCardIds: new Set(["102"]),
    collection: { "102|normal": 3 },
  }).find((v) => v.cardId === "102")!;
  assert.equal(summonView.ready, true);
  assert.equal(summonView.progressLabel, "圣息共鸣");
  assert.equal(summonView.custom?.angelCanResonate, true);
  assert.equal(summonView.custom?.angelResonateStage, "normal");
  assert.equal(summonView.custom?.angelCanAccelerate, false);

  // 2. With 3 copies and 017 normal already at 100% charge, resonance upgrade stays ready and overrides acceleration.
  const upgradeState: WidgetEngineBookState = {
    deck: ["102", "017"],
    catalogUnlocked: ["102", "017"],
    widgets: {
      "017": { cardId: "017", accrualAt: now - 30 * 3_600_000, custom: { pausedElapsedMs: 0 } },
    },
  };
  const upgradeCtx = {
    now,
    basePages: 6,
    ownedCardIds: new Set(["102", "017"]),
    collection: { "102|normal": 3, "017|normal": 1 },
  };
  const upgradeView = evaluateWidgetViews(upgradeState, upgradeCtx).find((v) => v.cardId === "102")!;
  assert.equal(upgradeView.ready, true);
  assert.equal(upgradeView.custom?.angelCanResonate, true);
  assert.equal(upgradeView.custom?.angelResonateStage, "alt");
  assert.equal(upgradeView.custom?.angelCanAccelerate, false);
  const upgradeRes = interactWithWidget(upgradeState, { cardId: "102", action: "primary" }, upgradeCtx);
  assert.equal(upgradeRes.grantedCards[0]?.id, "017");
  assert.equal(upgradeRes.grantedCards[0]?.variant, "alt");

  // 3. Paused / unequipped 017 must not accrue phantom 0.25x elapsed time while inspected by 102.
  const pausedState: WidgetEngineBookState = {
    deck: ["102"],
    catalogUnlocked: ["102", "017"],
    catalogAltUnlocked: ["017"],
    catalogStereoUnlocked: ["017"],
    widgets: {
      "017": { cardId: "017", accrualAt: now - 120 * 3_600_000, custom: { pausedElapsedMs: 0, isPaused: true } },
    },
  };
  const pausedCtx = {
    now,
    basePages: 6,
    ownedCardIds: new Set(["102", "017"]),
    altCardIds: new Set(["017"]),
    collection: { "102|normal": 1, "017|alt": 1 },
  };
  const pausedView = evaluateWidgetViews(pausedState, pausedCtx).find((v) => v.cardId === "102")!;
  assert.equal(pausedView.ready, true);
  assert.equal(pausedView.custom?.angelElapsedMs, 0);
  assert.equal(pausedView.custom?.angelRemainingMs, 24 * 3_600_000);
  assert.equal(presentTile(pausedView).value, 1, "102 ticket gauge shows actual voucher copies (1/3), not charge %");
  const pausedRes = interactWithWidget(pausedState, { cardId: "102", action: "primary" }, pausedCtx);
  assert.equal(pausedRes.meta?.angelBoostPct, 50);
  assert.equal(pausedState.widgets?.["017"]?.custom?.isPaused, true);
});

test("017 and 102 share the current charge length, including levels past the old third tier", () => {
  const hour = 3_600_000;
  const now = 2_900_000_000;
  for (const [exp, hours] of [[0, 24], [8, 22], [24, 20], [40, 18], [88, 12]]) {
    const state: WidgetEngineBookState = {
      deck: ["017", "102"], cardExp: { "017": exp },
      widgets: { "017": { cardId: "017", accrualAt: now - (hours - 1) * hour } },
    };
    const ctx = { now, basePages: 6, ownedCardIds: ["017", "022", "102"], collection: { "102|normal": 1 } };
    const views = evaluateWidgetViews(state, ctx);
    assert.equal(views.find(v => v.cardId === "017")?.cooldownRemainingMs, hour);
    assert.equal(views.find(v => v.cardId === "102")?.custom?.angelRemainingMs, hour);
    const boost = interactWithWidget(state, { cardId: "102", action: "primary" }, ctx);
    assert.equal(boost.meta?.angelBoostMs, hour);
    const bless = interactWithWidget(state, { cardId: "017", action: "primary", targetCardId: "022" }, ctx);
    assert.equal(bless.grantedCards[0].variant, "alt");
    assert.deepEqual(bless.collectionDelta, [{ cardId: "022", variant: "normal", delta: -1 }, { cardId: "022", variant: "alt", delta: 1 }]);
    assert.equal(state.v5Affixes?.["022"]?.unlocked.some(affix => affix.rank === "SS"), true);
  }
});
