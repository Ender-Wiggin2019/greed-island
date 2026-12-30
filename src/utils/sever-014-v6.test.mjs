import test from "node:test";
import assert from "node:assert/strict";
import bundledCards from "../../data/cards.json" with { type: "json" };
import {
  createEmptyBookState,
  evaluateBookDeck,
} from "../book-engine.js";
import {
  applyAdventureAction,
  prepareBookState,
} from "../adventure-actions.js";

const CATALOG = bundledCards.map((card) => ({ ...card, id: String(card.id) }));
const CATALOG_BY_ID = new Map(CATALOG.map((card) => [card.id, card]));
const TARGETS = ["003", "004", "006", "007", "009", "010", "011", "012", "013"];
const NOW = 1_800_000_000_000;

function owns(...ids) {
  return Object.fromEntries(ids.map((id) => [`${id}|normal`, 1]));
}

function v6Book(exp = 24, severed = []) {
  return {
    ...createEmptyBookState(),
    schemaVersion: 6,
    growthVersion: 3,
    deck: ["014"],
    cardExp: { "014": exp },
    severed: [...severed],
  };
}

test("014 v6 uses the 2..8 growth ladder and keeps all severed records within the cap", () => {
  const owned = new Set(["014", ...TARGETS]);
  const expected = [2, 3, 4, 5, 6, 7, 8];
  for (const [index, exp] of [0, 1, 3, 6, 10, 16, 24].entries()) {
    const state = v6Book(exp, TARGETS.slice(0, 8));
    const view = evaluateBookDeck({
      bookState: state,
      ownedCardIds: owned,
      catalogById: CATALOG_BY_ID,
      now: NOW,
    }).sever;
    assert.equal(view.level, index + 1);
    assert.equal(view.slots, expected[index]);
    assert.deepEqual(view.cards, TARGETS.slice(0, Math.min(expected[index], 8)));
  }
});

test("014 book/sever routes v6 capacity instead of the legacy one-slot fallback", () => {
  const collection = owns("014", ...TARGETS);
  const prepared = prepareBookState(
    {
      ...v6Book(),
      cardAffixes: {},
      unlockedPacks: ["relic"],
      freePacks: {},
      tutorial: { step: "done" },
    },
    { collection, catalogById: CATALOG_BY_ID, now: NOW },
  );
  const bookState = prepared.bookState;
  const ctx = { bookState, collection, catalogById: CATALOG_BY_ID, coins: 0, luck: 0, now: NOW, random: () => 0.5 };

  for (const id of TARGETS.slice(0, 8)) {
    const result = applyAdventureAction("book/sever", { cardId: id, on: true }, ctx);
    assert.equal(result.response.severed.length, TARGETS.indexOf(id) + 1);
  }
  assert.throws(
    () => applyAdventureAction("book/sever", { cardId: TARGETS[8], on: true }, ctx),
    (error) => error?.details?.reason === "full",
  );
  assert.deepEqual(bookState.severed, TARGETS.slice(0, 8));
});

test("014 legacy saves retain their old five-level shape", () => {
  const state = { ...createEmptyBookState(), deck: ["014"], cardExp: { "014": 24 } };
  const view = evaluateBookDeck({
    bookState: state,
    ownedCardIds: new Set(["014"]),
    catalogById: CATALOG_BY_ID,
    now: NOW,
  }).sever;
  assert.equal(view.level, 3);
  assert.equal(view.slots, 3);
});
