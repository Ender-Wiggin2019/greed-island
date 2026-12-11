import test from "node:test";
import assert from "node:assert/strict";
import {
  EVENT_GAUGE_MAX,
  MAIN_STORY_EVENTS,
  advanceEventProgress,
  createEmptyEventGauge,
  incrementStoryPackCounter,
  primeEventSpotlight,
  triggerJourneyEvent,
} from "./event-engine.ts";

test("advanceEventProgress accumulates packs/widgets/level-ups/hatches/move_spells with up to 2 overflow layers and supports 101 Detailed Map", () => {
  const state = { eventGauge: createEmptyEventGauge() };

  advanceEventProgress(state, "pack_open", { cardsCount: 3 });
  assert.equal(state.eventGauge.current, 28);
  assert.equal(state.eventGauge.ready, false);

  advanceEventProgress(state, "widget_interact");
  advanceEventProgress(state, "card_level_up");
  advanceEventProgress(state, "egg_hatch");
  assert.equal(state.eventGauge.current, 83);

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

test("8 strictly sequential Main Story Chapters fire in exact order with ZERO stray luck rewards & independent Ch.7 15-pack counter", () => {
  assert.equal(MAIN_STORY_EVENTS.length, 8);
  const state = {
    eventGauge: { ...createEmptyEventGauge(), current: 100, ready: true },
    unlockedPacks: ["relic", "adventure"],
    firstSpellPackOpened: false,
    firstSpellDuelCompleted: false,
    storyPackCounter: 0,
  };

  // Chapter 1: 4 unique cards unlocks wilds (no redundant old Masadora Gate, 0 luck!)
  const ch1 = triggerJourneyEvent(state, {
    facts: { uniqueOwned: 4, paidPacksCount: 2 },
    collection: {},
    spellsUsed: {},
    random: () => 0.5,
  });
  assert.equal(ch1.kind, "main_story");
  assert.equal(ch1.storyId, "story_02_wilds_forest");
  assert.equal(ch1.luckDelta, 0);

  // Before Chapter 6 completes, opening packs NEVER prematurely increments Ch.7 counter
  incrementStoryPackCounter(state);
  assert.equal(state.storyPackCounter, 0);

  // Once Chapters 1..6 are done, Ch.7 requires 15 NEW packs AFTER Ch.6!
  state.eventGauge.completedMainStoryIds = MAIN_STORY_EVENTS.slice(0, 6).map((m) => m.id);
  state.eventGauge.current = 100;
  state.eventGauge.ready = true;
  for (let i = 0; i < 14; i += 1) incrementStoryPackCounter(state);
  assert.equal(state.storyPackCounter, 14);
  const notYet = triggerJourneyEvent(state, {
    facts: { uniqueOwned: 50, paidPacksCount: 99, storyPackCounter: state.storyPackCounter },
    collection: {},
    spellsUsed: {},
    random: () => 0.1,
  });
  assert.notEqual(notYet.storyId, "story_09_specified_trio");

  incrementStoryPackCounter(state);
  assert.equal(state.storyPackCounter, 15);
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

test("first spell pack spotlight triggers 《河滩上的傲慢集卡客》 tutorial duel; 0-spell tier 2 converts duel into spell supply", () => {
  const state1 = {
    eventGauge: createEmptyEventGauge(),
    firstSpellPackOpened: true,
    firstSpellDuelCompleted: false,
    unlockedPacks: ["relic", "adventure", "spell"],
  };
  primeEventSpotlight(state1);
  assert.equal(state1.eventGauge.spotlightActive, true);

  const tutorial = triggerJourneyEvent(state1, {
    facts: { uniqueOwned: 7, paidPacksCount: 4, ownedCardIds: new Set(["022"]) },
    collection: { "1015|normal": 1, "1021|normal": 1, "1003|normal": 1 },
    spellsUsed: {},
  });
  assert.equal(tutorial.kind, "tutorial_duel");
  assert.equal(tutorial.battle?.npcName, "河滩上的傲慢集卡客");
  assert.equal(state1.firstSpellDuelCompleted, true);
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
