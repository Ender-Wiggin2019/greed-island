import test from "node:test";
import assert from "node:assert/strict";
import bundledCards from "../../data/cards.json" with { type: "json" };
import { applyAdventureAction, prepareBookState } from "../adventure-actions.js";
import { createEmptyEventGauge } from "../domain/event-engine.ts";
import { createEmptyDesignatedTrialsState } from "../domain/designated-trials.ts";
import { RESERVED_EVENT_CARD_IDS } from "../pack-ladder.js";

const CATALOG = bundledCards.map((card) => ({ ...card, id: String(card.id) }));
const CATALOG_BY_ID = new Map(CATALOG.map((card) => [card.id, card]));
const NOW = 1_800_000_000_000;

function nonSpellCollection(count) {
  const collection = {};
  for (const card of CATALOG) {
    if (card.type === "gm" || card.type === "spell" || RESERVED_EVENT_CARD_IDS.has(card.id)) continue;
    collection[`${card.id}|normal`] = 1;
    if (Object.keys(collection).length >= count) break;
  }
  return collection;
}

function context(bookState, collection, overrides = {}) {
  return {
    bookState,
    collection,
    catalogById: CATALOG_BY_ID,
    coins: 100,
    luck: 0,
    paidPacksCount: 0,
    now: NOW,
    random: () => 0.5,
    ...overrides,
  };
}

test("designated +25% reward follows the phase threshold and stores one capped overflow", () => {
  const collection = nonSpellCollection(45);
  collection["101|normal"] = 1;
  const bookState = prepareBookState(
    { bookVersion: 2, rulesVersion: 4, deck: ["101"], cardAffixes: {}, unlockedPacks: ["relic"], freePacks: {}, tutorial: { step: "done" } },
    { collection, catalogById: CATALOG_BY_ID, now: NOW },
  ).bookState;
  bookState.deck = ["101"];
  bookState.stats = { ...(bookState.stats || {}), eventsDone: 25 };
  bookState.eventGauge = { ...createEmptyEventGauge(), current: 100, max: 100, ready: true };
  bookState.designatedTrials = {
    ...createEmptyDesignatedTrialsState(),
    discovered: ["trial_031_postcard_dead"],
  };

  const result = applyAdventureAction(
    "trials/resolve",
    { trialId: "trial_031_postcard_dead", outcome: "win", stage: 1 },
    context(bookState, collection),
  );

  assert.equal(result.coinDelta, 25);
  assert.equal(bookState.eventGauge.max, 136, "eventsDone 25 uses 170, then card 101 lowers the threshold to 136");
  assert.equal(bookState.eventGauge.current, 34, "rounded 25% of 136 is 34 and the excess starts a stored departure");
  assert.equal(bookState.eventGauge.overflowStored, 1, "overflow is stored once, not discarded or duplicated");
  assert.equal(bookState.eventGauge.ready, true);
});

test("battle result mirrors one-time relic and 089 coin extras without changing the wallet delta", () => {
  const deck = ["039", "050", "089"];
  const collection = Object.fromEntries([...deck, "1005", "1014"].map((id) => [`${id}|normal`, 1]));
  const bookState = prepareBookState(
    { bookVersion: 2, rulesVersion: 4, deck, cardAffixes: {}, unlockedPacks: ["relic"], freePacks: {}, tutorial: { step: "done" } },
    { collection, catalogById: CATALOG_BY_ID, now: NOW },
  ).bookState;

  applyAdventureAction("spells/cast", { spellId: "1005" }, context(bookState, collection));
  const result = applyAdventureAction("battle/action", { kind: "spell", spellId: "1014" }, context(bookState, collection));

  assert.equal(result.response.outcome.result, "win");
  assert.equal(result.response.outcome.coins, result.coinDelta, "the result panel receives the same total that was credited once");
  assert.match(result.response.outcome.text, /护手胜利奖励 \+20 金币/);
});
