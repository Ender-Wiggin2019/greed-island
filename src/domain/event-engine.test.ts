import test from "node:test";
import assert from "node:assert/strict";
import {
  EVENT_GAUGE_MAX,
  MAIN_STORY_EVENTS,
  advanceEventProgress,
  createEmptyEventGauge,
  primeEventSpotlight,
  triggerJourneyEvent,
} from "./event-engine.ts";

test("advanceEventProgress accumulates packs/widgets/level-ups/hatches/move_spells with up to 2 overflow layers", () => {
  const state = { eventGauge: createEmptyEventGauge() };

  // 3-card pack = +28
  advanceEventProgress(state, "pack_open", { cardsCount: 3 });
  assert.equal(state.eventGauge.current, 28);
  assert.equal(state.eventGauge.ready, false);

  // Widget interact = +10, card level up = +15, egg hatch = +30 -> total 83
  advanceEventProgress(state, "widget_interact");
  advanceEventProgress(state, "card_level_up");
  advanceEventProgress(state, "egg_hatch");
  assert.equal(state.eventGauge.current, 83);

  // Moving spell immediately fills current node to 100
  advanceEventProgress(state, "move_spell");
  assert.equal(state.eventGauge.current, EVENT_GAUGE_MAX);
  assert.equal(state.eventGauge.ready, true);

  // Overflow stores up to 2 extra full layers
  advanceEventProgress(state, "custom", { amount: 250 });
  assert.equal(state.eventGauge.overflowStored, 2);
  assert.equal(state.eventGauge.current, 100);
});

test("10 Main Story Causal Unlock Events exist and prioritize before daily random encounters", () => {
  assert.equal(MAIN_STORY_EVENTS.length, 10);
  const state = {
    eventGauge: { ...createEmptyEventGauge(), current: 100, ready: true },
    unlockedPacks: ["relic", "adventure"],
    firstSpellPackOpened: false,
    firstSpellDuelCompleted: false,
  };

  const res = triggerJourneyEvent(state, {
    facts: { uniqueOwned: 4, paidPacksCount: 2 },
    collection: {},
    spellsUsed: {},
    random: () => 0.5,
  });
  assert.equal(res.kind, "main_story");
  assert.equal(res.storyId, "story_01_masadora_gate");
  assert.ok(state.eventGauge.completedMainStoryIds.includes("story_01_masadora_gate"));
});

test("first spell pack spotlight triggers 《河滩上的傲慢集卡客》 tutorial duel; 0-spell tier 2 converts duel into spell supply", () => {
  // Scripted first tutorial duel
  const state1 = {
    eventGauge: createEmptyEventGauge(),
    firstSpellPackOpened: true,
    firstSpellDuelCompleted: false,
    unlockedPacks: ["relic", "adventure", "spell"],
  };
  primeEventSpotlight(state1);
  assert.equal(state1.eventGauge.spotlightActive, true);

  const tutorial = triggerJourneyEvent(state1, {
    facts: { uniqueOwned: 6, paidPacksCount: 4, ownedCardIds: new Set(["022"]) },
    collection: { "1015|normal": 1, "1021|normal": 1, "1003|normal": 1 },
    spellsUsed: {},
  });
  assert.equal(tutorial.kind, "tutorial_duel");
  assert.equal(tutorial.battle?.npcName, "河滩上的傲慢集卡客");
  assert.equal(state1.firstSpellDuelCompleted, true);
  assert.equal(state1.eventGauge.spotlightActive, false);

  // Tier 2 0-spell hard gate: even when TV locked "duel" and roll >= 0.88, 0 battle spells converts to spell_supply!
  const state2 = {
    eventGauge: {
      ...createEmptyEventGauge(),
      current: 100,
      ready: true,
      lockedNextType: "duel" as const,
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
