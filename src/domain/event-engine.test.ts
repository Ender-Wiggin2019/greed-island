import test from "node:test";
import assert from "node:assert/strict";
import {
  EVENT_GAUGE_MAX,
  MAIN_STORY_EVENTS,
  advanceEventProgress,
  applyPostEventPassives,
  createEmptyEventGauge,
  findNextMainStory,
  incrementStoryPackCounter,
  journeyGaugeForPhase,
  primeEventSpotlight,
  shouldGuaranteeAntokibaTrade,
  triggerJourneyEvent,
} from "./event-engine.ts";

const BISKY_STORY = "story_bisky_trial";

test("advanceEventProgress accumulates packs/widgets/level-ups/hatches/move_spells with up to 2 overflow layers and supports 101 Detailed Map", () => {
  const state = { eventGauge: createEmptyEventGauge() };

  advanceEventProgress(state, "pack_open", { cardsCount: 3 });
  assert.equal(state.eventGauge.current, 20);
  assert.equal(state.eventGauge.ready, false);

  advanceEventProgress(state, "widget_interact");
  advanceEventProgress(state, "card_level_up");
  advanceEventProgress(state, "egg_hatch");
  assert.equal(state.eventGauge.current, 75);

  // 101 详细岛屿地图 lowers gauge threshold by 20% (80 -> already ready!)
  const mapState = { eventGauge: createEmptyEventGauge() };
  advanceEventProgress(mapState, "custom", { amount: 80 }, { eventGaugeThresholdMult: 0.8 });
  assert.equal(mapState.eventGauge.max, 80);
  assert.equal(mapState.eventGauge.ready, true);

  advanceEventProgress(state, "move_spell");
  assert.equal(state.eventGauge.current, EVENT_GAUGE_MAX);
  assert.equal(state.eventGauge.ready, true);

  advanceEventProgress(state, "custom", { amount: 250 });
  assert.equal(state.eventGauge.overflowStored, 2);
  assert.equal(state.eventGauge.current, 100);
});

test("journey thresholds grow with completed trips and keep banked departures", () => {
  const gauge = createEmptyEventGauge();
  const phases = [0, 9, 10, 24, 25, 44, 45, 100];
  assert.deepEqual(phases.map((count) => journeyGaugeForPhase(gauge, count).max), [100, 100, 130, 130, 170, 170, 220, 220]);
  const old = { ...gauge, current: 100, overflowStored: 1, ready: true };
  const upgraded = journeyGaugeForPhase(old, 45, 0.8);
  assert.equal(upgraded.max, 176);
  assert.equal(upgraded.current, 176);
  assert.equal(upgraded.overflowStored, 1);
  assert.equal(upgraded.ready, true);

  const partial = { ...gauge, current: 80 };
  assert.equal(journeyGaugeForPhase(partial, 0, 0.8).ready, true);
  const state = { eventGauge: partial, stats: { eventsDone: 45 } };
  const { delta } = advanceEventProgress(state, "bonus_journey", {}, { eventGaugeThresholdMult: 0.8, eventProgressMult: 1.4 });
  assert.equal(delta, 176);
  assert.equal(state.eventGauge.overflowStored, 1);
  assert.equal(state.eventGauge.current, 80);
});

test("12 Main Story milestones fire in progression order (including the free Bisky intro, early-mid RPS, endgame Dodgeball & Limeiro Quiz) with ZERO stray luck & weighted Ch.7 counter", () => {
  assert.equal(MAIN_STORY_EVENTS.length, 12);
  const state = {
    eventGauge: { ...createEmptyEventGauge(), current: 100, ready: true },
    unlockedPacks: ["relic"],
    firstSpellPackOpened: false,
    firstSpellDuelCompleted: false,
    storyPackCounter: 0,
  };

  // Chapter 1: 7 non-spell cards AND 1 widget action award +25 coins without re-unlocking a pack
  const ch1 = triggerJourneyEvent(state, {
    facts: { uniqueOwned: 7, paidPacksCount: 5, widgetActions: 1 },
    collection: {},
    spellsUsed: {},
    random: () => 0.5,
  });
  assert.equal(ch1.kind, "main_story");
  assert.equal(ch1.storyId, "story_02_wilds_forest");
  assert.equal(ch1.luckDelta, 0);
  assert.deepEqual(ch1.freePacks, {});
  assert.equal(ch1.coinsDelta, 25);
  assert.equal(ch1.unlockedPackId, null);
  assert.deepEqual(state.unlockedPacks, ["relic"]);

  // Deduplication guard: if pack ladder already unlocked & gifted spell, Ch.2 rewards coins instead of a 2nd free pack!
  state.unlockedPacks.push("spell");
  state.eventGauge.current = 100;
  state.eventGauge.ready = true;
  const ch2 = triggerJourneyEvent(state, {
    facts: { uniqueOwned: 10, paidPacksCount: 8, widgetActions: 2, eventsDone: 1 },
    collection: {},
    spellsUsed: {},
    random: () => 0.5,
  });
  assert.equal(ch2.kind, "main_story");
  assert.equal(ch2.storyId, "story_03_spell_shop");
  assert.deepEqual(ch2.freePacks, {});
  assert.equal(ch2.coinsDelta, 30);

  // The new Bisky milestone is the next story after the spell-shop chapter.
  // Interactive presentation must not consume the departure or force a fight;
  // the story is marked complete only after the UI choice is resolved.
  state.eventGauge.current = 100;
  state.eventGauge.ready = true;
  const intro = triggerJourneyEvent(state, {
    facts: { uniqueOwned: 10, paidPacksCount: 8, widgetActions: 2, eventsDone: 1 },
    collection: {},
    spellsUsed: {},
    interactive: true,
    random: () => 0.5,
  });
  assert.equal(intro.kind, "main_story");
  assert.equal(intro.storyId, BISKY_STORY);
  assert.equal(intro.interactiveStory, true);
  assert.equal(intro.coinsDelta, 0);
  assert.equal(intro.battle, undefined);
  assert.equal(state.eventGauge.completedMainStoryIds.includes(BISKY_STORY), false);
  state.eventGauge.completedMainStoryIds.push(BISKY_STORY);

  // Before Chapter 6 completes, opening packs NEVER prematurely increments Ch.7 counter
  incrementStoryPackCounter(state, 4);
  assert.equal(state.storyPackCounter, 0);

  // Once Chapters 1..6 + early-mid Antokiba RPS are done, Ch.7 requires 30 weighted pack points AFTER Ch.6 (e.g., 3x rare weight 9 + 3)!
  state.eventGauge.completedMainStoryIds = [
    "story_02_wilds_forest",
    "story_03_spell_shop",
    BISKY_STORY,
    "story_04_dorias_dice",
    "story_05_binder_page_4",
    "story_antokiba_rps",
    "story_06_specified_vault",
    "story_07_rare_auction",
  ];
  state.eventGauge.current = 100;
  state.eventGauge.ready = true;
  for (let i = 0; i < 3; i += 1) incrementStoryPackCounter(state, 9);
  assert.equal(state.storyPackCounter, 27);
  const notYet = triggerJourneyEvent(state, {
    facts: { uniqueOwned: 50, paidPacksCount: 99, storyPackCounter: state.storyPackCounter },
    collection: {},
    spellsUsed: {},
    random: () => 0.1,
  });
  assert.notEqual(notYet.storyId, "story_09_specified_trio");

  incrementStoryPackCounter(state, 4);
  assert.equal(state.storyPackCounter, 30);
  state.eventGauge.current = 100;
  state.eventGauge.ready = true;
  const ch7 = triggerJourneyEvent(state, {
    facts: { uniqueOwned: 50, paidPacksCount: 100, storyPackCounter: state.storyPackCounter },
    collection: {},
    spellsUsed: {},
    random: () => 0.1,
  });
  assert.equal(ch7.kind, "main_story");
  assert.equal(ch7.storyId, "story_09_specified_trio");
  assert.equal(ch7.unlockPages, 5);
});

test("024 如果电视 previews event nature (fortune/negative/duel) and allows 1 free channel reroll; 011 黄金天秤 boosts rewards", () => {
  const state = {
    deck: ["024", "011"],
    eventGauge: {
      ...createEmptyEventGauge(),
      current: 100,
      ready: true,
      completedMainStoryIds: MAIN_STORY_EVENTS.map((m) => m.id),
    },
    pendingEventPreview: null,
    firstSpellPackOpened: true,
    firstSpellDuelCompleted: true,
  };

  // Triggering with 024 returns tv_preview first
  const prev = triggerJourneyEvent(state, {
    facts: { uniqueOwned: 40, paidPacksCount: 30 },
    collection: { "1015|normal": 1 },
    spellsUsed: {},
    mods: { hasIfTvPreview: true, eventRewardMult: 1.5 },
    random: () => 0.9,
  });
  assert.equal(prev.kind, "tv_preview");
  assert.ok(prev.preview && prev.preview.rerolled === false);

  // Reroll once (does NOT consume extra gauge!)
  const rerolled = triggerJourneyEvent(state, {
    facts: { uniqueOwned: 40, paidPacksCount: 30 },
    collection: { "1015|normal": 1 },
    spellsUsed: {},
    mods: { hasIfTvPreview: true, eventRewardMult: 1.5 },
    tvAction: "reroll",
    random: () => 0.1,
  });
  assert.equal(rerolled.kind, "tv_preview");
  assert.equal(rerolled.preview?.rerolled, true);
  assert.equal(rerolled.preview?.kind, "fortune");

  // Second reroll rejected!
  assert.throws(
    () =>
      triggerJourneyEvent(state, {
        facts: { uniqueOwned: 40, paidPacksCount: 30 },
        tvAction: "reroll",
      }),
    /换台/,
  );

  // Confirm executes the previewed fortune with 011天秤 reward multiplier!
  const confirmed = triggerJourneyEvent(state, {
    facts: { uniqueOwned: 40, paidPacksCount: 30 },
    mods: { hasIfTvPreview: true, eventRewardMult: 1.5 },
    tvAction: "confirm",
    random: () => 0.0,
  });
  assert.equal(confirmed.kind, "fortune");
  assert.equal(confirmed.luckDelta, 0);
  assert.ok(confirmed.coinsDelta >= 40);
});

test("fortune cellar reward grants the existing wine card and a usable barrier spell", () => {
  const state = {
    eventGauge: {
      ...createEmptyEventGauge(),
      current: 100,
      ready: true,
      completedMainStoryIds: MAIN_STORY_EVENTS.map((m) => m.id),
    },
    firstSpellPackOpened: true,
    firstSpellDuelCompleted: true,
    unlockedPacks: ["relic"],
  };
  let roll = 0;
  const res = triggerJourneyEvent(state, {
    facts: { uniqueOwned: 40, paidPacksCount: 30, eventsDone: 40 },
    collection: { "1015|normal": 1 },
    spellsUsed: {},
    random: () => (roll++ === 0 ? 0 : 0.8),
  });
  assert.equal(res.kind, "fortune");
  assert.ok(res.grantedCards.some((card) => card.id === "006"));
  assert.ok(res.grantedCards.some((card) => card.id === "1003"));
});

test("Antokiba exchange-shop pity predicate stays available without hijacking non-interactive journey resolution", () => {
  const state = {
    eventGauge: {
      ...createEmptyEventGauge(),
      current: 100,
      ready: true,
      completedMainStoryIds: MAIN_STORY_EVENTS.map((m) => m.id),
    },
    firstSpellPackOpened: true,
    firstSpellDuelCompleted: true,
    unlockedPacks: ["relic", "pure_slot"],
    stats: { eventsDone: 12 },
    islandMap: { unlocked: true, unlockedSites: ["antokiba_rps"] },
  };
  assert.equal(shouldGuaranteeAntokibaTrade(state, { uniqueOwned: 36, eventsDone: 12 }), true);
  const res = triggerJourneyEvent(state, {
    facts: { uniqueOwned: 36, paidPacksCount: 20, eventsDone: 12 },
    collection: { "1015|normal": 1 },
    spellsUsed: {},
    random: () => 0.999,
  });
  assert.notEqual(res.kind, "interactive_event");
  assert.notEqual(res.nature, "fortune");
});

test("first spell pack spotlight queues a peaceful collector meeting after Bisky; 0-spell tier 2 still converts duel rolls into spell supply", () => {
  const state1 = {
    eventGauge: createEmptyEventGauge(),
    firstSpellPackOpened: true,
    firstSpellDuelCompleted: false,
    unlockedPacks: ["relic", "spell"],
  };
  primeEventSpotlight(state1);
  assert.equal(state1.eventGauge.spotlightActive, true);

  const intro = triggerJourneyEvent(state1, {
    facts: { uniqueOwned: 7, paidPacksCount: 4, ownedCardIds: new Set(["022"]) },
    collection: { "1015|normal": 1, "1021|normal": 1, "1003|normal": 1 },
    spellsUsed: {},
    interactive: true,
  });
  assert.equal(intro.kind, "main_story");
  assert.equal(intro.storyId, BISKY_STORY);
  assert.equal(intro.interactiveStory, true);
  assert.equal(intro.battle, undefined);
  assert.equal(state1.firstSpellDuelCompleted, false);
  assert.equal(state1.eventGauge.spotlightActive, true, "the free intro leaves first-pack spotlight progress untouched");

  state1.eventGauge.completedMainStoryIds = [BISKY_STORY];
  const meeting = triggerJourneyEvent(state1, {
    facts: { uniqueOwned: 7, paidPacksCount: 4, ownedCardIds: new Set(["022"]) },
    collection: { "1015|normal": 1, "1021|normal": 1, "1003|normal": 1 },
    spellsUsed: {},
    interactive: true,
  });
  assert.equal(meeting.kind, "interactive_event");
  assert.equal(meeting.meetingId, "collector");
  assert.equal(meeting.battle, undefined, "the collector encounter is story-only until arena/accept");
  assert.equal(state1.firstSpellDuelCompleted, false, "the collector remains unresolved until its choices are answered");
  assert.equal(state1.eventGauge.spotlightActive, false);

  // Tier 2 0-spell hard gate: roll >= 0.80 lands in duel slot and automatically converts into spell_supply!
  const state2 = {
    eventGauge: {
      ...createEmptyEventGauge(),
      current: 100,
      ready: true,
      completedMainStoryIds: MAIN_STORY_EVENTS.map((m) => m.id),
    },
    firstSpellPackOpened: true,
    firstSpellDuelCompleted: true,
  };
  const supply = triggerJourneyEvent(state2, {
    facts: { uniqueOwned: 30, paidPacksCount: 20 },
    collection: { "1015|normal": 1 },
    spellsUsed: { "1015": 1 },
    random: () => 0.95,
  });
  assert.equal(supply.kind, "spell_supply");
  assert.equal(supply.battle, undefined);
  assert.ok(supply.grantedCards.length >= 2);
});

test("hidden E-H journey easter eggs: 163 sick villager cures with 084/017 in deck, and 100 blank map completes in 8 journeys", () => {
  // 163 生病的村民 + 084 圣骑士的首饰 in Book! -> secretly transforms into 263 健康的村民 + 25 coins
  const villagerState = {
    deck: ["084"],
    eventGauge: {
      ...createEmptyEventGauge(),
      current: 100,
      ready: true,
      completedMainStoryIds: MAIN_STORY_EVENTS.map((m) => m.id),
    },
    firstSpellPackOpened: true,
    firstSpellDuelCompleted: true,
  };
  const cured = triggerJourneyEvent(villagerState, {
    facts: { uniqueOwned: 20, paidPacksCount: 15, ownedCardIds: new Set(["084", "163"]) },
    collection: {},
    spellsUsed: {},
    random: () => 0.1,
  });
  assert.ok(cured.grantedCards.some((g) => g.id === "263"), "163 should cure into 263 when 084 is in deck");
  assert.equal((villagerState as { villagerHealed?: boolean }).villagerHealed, true);

  // 100 空白岛屿地图 owned (not in deck!) silently advances 1..8 -> grants 101 详细岛屿地图 + usable voucher
  const mapState = {
    deck: ["022"],
    unlockedPacks: ["relic", "pure_slot"],
    blankMapProgress: 7,
    eventGauge: {
      ...createEmptyEventGauge(),
      current: 100,
      ready: true,
      completedMainStoryIds: MAIN_STORY_EVENTS.map((m) => m.id),
    },
    firstSpellPackOpened: true,
    firstSpellDuelCompleted: true,
  };
  const mapped = triggerJourneyEvent(mapState, {
    facts: { uniqueOwned: 20, paidPacksCount: 15, ownedCardIds: new Set(["022", "100"]) },
    collection: {},
    spellsUsed: {},
    random: () => 0.1,
  });
  assert.ok(mapped.grantedCards.some((g) => g.id === "101"), "100 should transform into 101 at 8 journeys");
  assert.equal(mapped.freePacks.pure_slot, 1);
  assert.equal((mapState as { blankMapCompleted?: boolean }).blankMapCompleted, true);
});

test("an overflow card cannot create a false Ruby move", () => {
  const state = {
    deck: ["048", "076"], widgets: { "076": { cardId: "076", custom: { lastEventSlotIdx: 0, roamCoins: 0 } } },
    eventGauge: { ...createEmptyEventGauge(), current: 100, ready: true,
      completedMainStoryIds: MAIN_STORY_EVENTS.map(e => e.id) },
    firstSpellDuelCompleted: true,
  };
  const result = triggerJourneyEvent(state, {
    facts: { uniqueOwned: 60, paidPacksCount: 100 }, activeDeck: ["076"], random: () => .1,
  });
  assert.ok(!result.rubyMoved);
  assert.equal(state.widgets["076"].custom.roamCoins, 18);
});

test("076 snapshots the level-scaled move payout and preserves original-position fairness", () => {
  const state: any = {
    deck: ["076"],
    widgets: { "076": { cardId: "076", custom: { lastEventSlotIdx: -1, roamCoins: 0 } } },
  };
  const result = (): any => ({
    kind: "fortune" as const,
    title: "",
    narration: "",
    rewardText: "",
    coinsDelta: 0,
    luckDelta: 0,
    freePacks: {},
    grantedCards: [],
    gate: { allowed: true, tierBlocked: 0, battleSpellCount: 0, reason: null },
    gauge: createEmptyEventGauge(),
  });
  applyPostEventPassives(state, result(), {
    activeDeck: ["076"],
    hasWanderingRuby: true,
    wanderingRubyMovedCoins: 54,
    wanderingRubyStayedCoins: 18,
  });
  assert.equal(state.widgets["076"].custom.roamCoins, 54);
  assert.equal(state.widgets["076"].custom.roamCoinsFrozen, true);

  applyPostEventPassives(state, result(), {
    activeDeck: ["076"],
    hasWanderingRuby: true,
    wanderingRubyMovedCoins: 54,
    wanderingRubyStayedCoins: 18,
  });
  assert.equal(state.widgets["076"].custom.roamCoins, 72);
  applyPostEventPassives(state, result(), {
    activeDeck: ["076"],
    hasWanderingRuby: true,
    wanderingRubyMovedCoins: 54,
    wanderingRubyStayedCoins: 18,
  });
  applyPostEventPassives(state, result(), {
    activeDeck: ["076"],
    hasWanderingRuby: true,
    wanderingRubyMovedCoins: 54,
    wanderingRubyStayedCoins: 18,
  });
  assert.equal(state.widgets["076"].custom.roamCoins, 90, "the third original-position event still pays");
  applyPostEventPassives(state, result(), {
    activeDeck: ["076"],
    hasWanderingRuby: true,
    wanderingRubyMovedCoins: 54,
    wanderingRubyStayedCoins: 18,
  });
  assert.equal(state.widgets["076"].custom.roamCoins, 90, "the fourth original-position event stops paying");
});

test("076 keeps a 035 mimic on the same first-move/original-position schedule", () => {
  const state: any = {
    deck: ["035"],
    widgets: { "076": { cardId: "076", custom: { lastEventSlotIdx: -1, roamCoins: 0 } } },
  };
  const result: any = {
    kind: "fortune" as const,
    title: "",
    narration: "",
    rewardText: "",
    coinsDelta: 0,
    luckDelta: 0,
    freePacks: {},
    grantedCards: [],
    gate: { allowed: true, tierBlocked: 0, battleSpellCount: 0, reason: null },
    gauge: createEmptyEventGauge(),
  };
  applyPostEventPassives(state, result, {
    activeDeck: ["035"],
    hasWanderingRuby: true,
    wanderingRubySlotIdx: 0,
    wanderingRubyMovedCoins: 54,
    wanderingRubyStayedCoins: 18,
  });
  assert.equal(state.widgets["076"].custom.roamCoins, 54);
  applyPostEventPassives(state, result, {
    activeDeck: ["035"],
    hasWanderingRuby: true,
    wanderingRubySlotIdx: 0,
    wanderingRubyMovedCoins: 54,
    wanderingRubyStayedCoins: 18,
  });
  assert.equal(state.widgets["076"].custom.roamCoins, 72);
});

test("late journey catch-up only tops up the next real action and never banks offline departures", () => {
  const minute = 60_000;
  const state = { eventGauge: { ...createEmptyEventGauge(), max: 220, waitingSince: 0 }, stats: { eventsDone: 45 } };
  const step = (m: number, amount = 15) => advanceEventProgress(state, "widget_interact", { now: m * minute, amount });
  assert.equal(step(5).gauge.current, 15);
  assert.equal(step(14).gauge.current, 30);
  assert.equal(step(15, 0).gauge.ready, false);
  assert.equal(step(15).delta, 190);
  assert.equal(state.eventGauge.ready, true);
  assert.equal(state.eventGauge.overflowStored, 0);
  assert.equal(step(1440).delta, 15);
  assert.equal(state.eventGauge.overflowStored, 1);
  assert.equal(state.eventGauge.current, 15);

  const early = { eventGauge: { ...createEmptyEventGauge(), waitingSince: 0 }, stats: { eventsDone: 24 } };
  assert.equal(advanceEventProgress(early, "pack_open", { now: 30 * minute, amount: 15 }).delta, 15);
  const oldSave = { eventGauge: createEmptyEventGauge(), stats: { eventsDone: 50 } };
  assert.equal(advanceEventProgress(oldSave, "pack_open", { now: 100 * minute, amount: 15 }).delta, 15);
  assert.equal(advanceEventProgress(oldSave, "pack_open", { now: 115 * minute, amount: 15 }).gauge.ready, true);
});

test("a long break cannot erase normal overflow or stack several catch-ups", () => {
  const state = { eventGauge: { ...createEmptyEventGauge(), current: 210, max: 220, waitingSince: 0 }, stats: { eventsDone: 200 } };
  const { gauge } = advanceEventProgress(state, "pack_open", { now: 86_400_000, amount: 15 });
  assert.equal(gauge.overflowStored, 1);
  assert.equal(gauge.current, 5);
});

test("024 previews and rerolls cannot advance chapter 7 or grant a catch-up during a pending preview", () => {
  const state = {
    deck: ["024"], stats: { eventsDone: 45 }, pendingEventPreview: null,
    eventGauge: { ...createEmptyEventGauge(), waitingSince: 0, max: 220, current: 220, ready: true,
      completedMainStoryIds: [
        "story_02_wilds_forest",
        "story_03_spell_shop",
        BISKY_STORY,
        "story_04_dorias_dice",
        "story_05_binder_page_4",
        "story_antokiba_rps",
        "story_06_specified_vault",
        "story_07_rare_auction",
      ], chapter7Journeys: 5 },
  };
  const options = { facts: { eventsDone: 45, uniqueOwned: 40, paidPacksCount: 30 }, random: () => 0.1 };
  assert.equal(triggerJourneyEvent(state, options).kind, "tv_preview");
  assert.equal(triggerJourneyEvent(state, { ...options, tvAction: "reroll" }).gauge.chapter7Journeys, 5);
  assert.equal(advanceEventProgress(state, "widget_interact", { amount: 15, now: 900_000 }).delta, 15);
  const confirmed = triggerJourneyEvent(state, { ...options, tvAction: "confirm" });
  assert.equal(confirmed.gauge.chapter7Journeys, 6);
  assert.equal(confirmed.gauge.nextMainStoryId, "story_09_specified_trio");
});

test("Veteran save compatibility: the Bisky intro is already backfilled, then key early-mid RPS and endgame milestones trigger", () => {
  const OLD_8_CHAPTERS = [
    "story_02_wilds_forest",
    "story_03_spell_shop",
    "story_04_dorias_dice",
    "story_05_binder_page_4",
    "story_06_specified_vault",
    "story_07_rare_auction",
    "story_09_specified_trio",
    "story_10_full_art_sanctuary",
  ];

  // 1. Mid-game veteran (completed old Ch.1..5, uniqueOwned=30): gets RPS immediately, NOT endgame Dodgeball yet
  const midSave = {
    eventGauge: {
      ...createEmptyEventGauge(),
      current: 100,
      ready: true,
      completedMainStoryIds: [...OLD_8_CHAPTERS.slice(0, 5), BISKY_STORY],
    },
    unlockedPacks: ["relic", "spell", "dorias", "pure_slot"],
  };
  const midRes = triggerJourneyEvent(midSave, {
    facts: { uniqueOwned: 30, paidPacksCount: 25, eventsDone: 12 },
    collection: {},
    spellsUsed: {},
    interactive: true,
    random: () => 0.2,
  });
  assert.equal(midRes.kind, "main_story");
  assert.equal(midRes.storyId, "story_antokiba_rps");
  assert.equal(midRes.interactiveStory, true);
  assert.equal(midRes.gauge.nextMainStoryId, null, "endgame Dodgeball stays gated until late game");

  // 2. Late-game veteran (completed all old 8 chapters, uniqueOwned=82): triggers RPS then Dodgeball, while Limeiro Quiz waits for true endgame (90+)!
  const vetSave = {
    eventGauge: {
      ...createEmptyEventGauge(),
      current: 100,
      ready: true,
      completedMainStoryIds: [...OLD_8_CHAPTERS, BISKY_STORY],
    },
    unlockedPacks: ["relic", "spell", "dorias", "pure_slot", "rare", "slot_trio", "full_art", "stereo_art"],
    islandMap: undefined as unknown,
  };
  const trip1 = triggerJourneyEvent(vetSave, {
    facts: { uniqueOwned: 82, altOwned: 15, paidPacksCount: 180, eventsDone: 50 },
    collection: {},
    spellsUsed: {},
    random: () => 0.2,
  });
  assert.equal(trip1.kind, "main_story");
  assert.equal(trip1.storyId, "story_antokiba_rps");
  assert.equal((vetSave.islandMap as { unlockedSites?: string[] })?.unlockedSites?.includes("antokiba_rps"), true);
  assert.equal(trip1.gauge.nextMainStoryId, "story_soufrabi_dodgeball");

  vetSave.eventGauge.current = vetSave.eventGauge.max;
  vetSave.eventGauge.ready = true;
  const trip2 = triggerJourneyEvent(vetSave, {
    facts: { uniqueOwned: 82, altOwned: 15, paidPacksCount: 180, eventsDone: 51 },
    collection: {},
    spellsUsed: {},
    random: () => 0.2,
  });
  assert.equal(trip2.kind, "main_story");
  assert.equal(trip2.storyId, "story_soufrabi_dodgeball");
  assert.equal((vetSave.islandMap as { unlockedSites?: string[] })?.unlockedSites?.includes("soufrabi_dodgeball"), true);
  assert.equal(trip2.gauge.nextMainStoryId, null, "Limeiro Quiz never queues behind the Journey gauge");

  // 3. Even at uniqueOwned=92 (without 99/100 designated slots), Journey never unlocks Limeiro Quiz!
  vetSave.eventGauge.current = vetSave.eventGauge.max;
  vetSave.eventGauge.ready = true;
  const trip3 = triggerJourneyEvent(vetSave, {
    facts: { uniqueOwned: 92, altOwned: 18, paidPacksCount: 220, eventsDone: 55 },
    collection: {},
    spellsUsed: {},
    random: () => 0.2,
  });
  assert.notEqual(trip3.storyId, "story_limeiro_quiz");
  assert.equal((vetSave.islandMap as { unlockedSites?: string[] })?.unlockedSites?.includes("limeiro_quiz"), false);
  assert.equal(trip3.gauge.nextMainStoryId, null, "all 11 journey main stories complete; no old chapters replay");
  assert.equal(vetSave.eventGauge.completedMainStoryIds.length, 11);
});

test("already-unlocked map sites reconcile queued main-story milestones without blocking later stories", () => {
  const gauge = {
    ...createEmptyEventGauge(),
    current: 100,
    ready: true,
    completedMainStoryIds: [
      "story_02_wilds_forest",
      "story_03_spell_shop",
      "story_04_dorias_dice",
      "story_05_binder_page_4",
      BISKY_STORY,
    ],
  };
  const facts = {
    uniqueOwned: 30,
    slotOwned: 20,
    paidPacksCount: 40,
    eventsDone: 12,
    unlockedMapSiteIds: ["antokiba_rps"],
  };

  // The old queue omitted story_antokiba_rps even though its map site was
  // already unlocked. Matching treats that chapter as consumed and proceeds
  // to the unrelated specified-vault chapter.
  assert.equal(findNextMainStory(gauge, facts)?.id, "story_06_specified_vault");

  const state = {
    eventGauge: gauge,
    islandMap: { unlocked: true, unlockedSites: ["masadora_shop", "antokiba_rps"] },
    unlockedPacks: ["relic", "spell", "dorias"],
  };
  const result = triggerJourneyEvent(state, {
    facts,
    collection: {},
    spellsUsed: {},
    interactive: true,
    random: () => 0.2,
  });
  assert.equal(result.storyId, "story_06_specified_vault");
  assert.equal(state.eventGauge.completedMainStoryIds.includes("story_antokiba_rps"), true);
});

test("110 Ruler Invite never spawns a premature Limeiro encounter on the Journey bar", () => {
  const state = {
    eventGauge: {
      ...createEmptyEventGauge(),
      current: 100,
      ready: true,
      completedMainStoryIds: MAIN_STORY_EVENTS.filter((m) => !m.autoTriggeredOnMap).map((m) => m.id),
    },
    islandMap: { unlocked: true, unlockedSites: ["masadora_shop", "antokiba_rps"] },
    firstSpellPackOpened: true,
    firstSpellDuelCompleted: true,
  };
  const result = triggerJourneyEvent(state, {
    facts: { uniqueOwned: 92, paidPacksCount: 220 },
    mods: { hasRulerInvite: true },
    collection: {},
    spellsUsed: {},
    random: () => 0,
  });
  assert.notEqual(result.title, "利梅罗城堡 · 支配者问答盛典");
  assert.notEqual(result.title, "利梅罗城堡 · 支配者问答大会");
  assert.notEqual(result.freePacks.rare, 1);
  assert.equal(state.islandMap.unlockedSites.includes("limeiro_quiz"), false);
});
