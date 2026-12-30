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

test("014 v6 retires every old cut slot and retains historical EXP", () => {
  const owned = new Set(["014", ...TARGETS]);
  for (const [, exp] of [0, 1, 3, 6, 10, 16, 24].entries()) {
    const state = v6Book(exp, TARGETS.slice(0, 8));
    const view = evaluateBookDeck({
      bookState: state,
      ownedCardIds: owned,
      catalogById: CATALOG_BY_ID,
      now: NOW,
    }).sever;
    assert.equal(view.level, 1);
    assert.equal(view.active, false);
    assert.equal(view.slots, 0);
    assert.deepEqual(view.cards, []);
  }
});

test("014 book/sever is disabled for v6 so legacy clients cannot bypass the workbench charge", () => {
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

  assert.throws(
    () => applyAdventureAction("book/sever", { cardId: TARGETS[0], on: true }, ctx),
    (error) => error?.code === "LEGACY_WIDGET_ROUTE_DISABLED" && error?.details?.action === "widgets/interact",
  );
  assert.deepEqual(bookState.severed, []);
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
