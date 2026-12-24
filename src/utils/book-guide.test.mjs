import test from "node:test";
import assert from "node:assert/strict";
import catalog from "../../data/cards.json" with { type: "json" };
import {
  updateBookDiscoveries,
  isBookPage,
  markBookCardRead,
  findNewlyAddedBookCards,
  mergeNewBookGuideIds,
  pruneBookGuideIds,
  resolveBookGuideCardId,
} from "./book-guide.js";

const byId = new Map(catalog.map((c) => [String(c.id), c]));

test("First discoveries include plain items and spells but skip duplicate, equipped, unknown and hidden cards", () => {
  const prevOwnedIds = new Set(["022"]);
  const nextOwnedIds = new Set(["022", "049", "163", "607", "21449", "1015", "009", "-001", "missing"]);
  const added = findNewlyAddedBookCards({
    prevOwnedIds,
    nextOwnedIds,
    deckIds: ["022", "009"],
    byId,
  });
  assert.deepEqual(added, ["049", "163", "607", "21449", "1015"]);
});

test("mergeNewBookGuideIds deduplicates newest-first and pruneBookGuideIds removes placed or unowned cards", () => {
  const merged = mergeNewBookGuideIds(["009", "049"], ["013", "049"]);
  assert.deepEqual(merged, ["013", "049", "009"]);

  const pruned = pruneBookGuideIds(["013", "049", "009", "163", "099"], {
    ownedCardIds: new Set(["013", "049", "009", "163"]),
    deckIds: ["049"],
    byId,
  });
  assert.deepEqual(pruned, ["013", "009", "163"]);
});

test("resolveBookGuideCardId never focuses queued reminders without an explicit request", () => {
  const entryById = new Map([
    ["013", { id: "013", owned: true, deckCard: true }],
    ["049", { id: "049", owned: true, deckCard: true }],
    ["163", { id: "163", owned: true, deckCard: false }],
  ]);

  assert.equal(
    resolveBookGuideCardId({ focusCardId: "049", guideNewCardIds: ["013"], deckIds: ["022"], entryById }),
    "049",
  );
  // Once the explicit target is equipped the next unread card stays passive.
  assert.equal(
    resolveBookGuideCardId({ focusCardId: "049", guideNewCardIds: ["013"], deckIds: ["022", "049"], entryById }),
    null,
  );
  assert.equal(resolveBookGuideCardId({ guideNewCardIds: ["013"], entryById }), null);
  // Non-deckable E-H card is never guided
  assert.equal(
    resolveBookGuideCardId({ focusCardId: "163", guideNewCardIds: ["163"], deckIds: ["022"], entryById }),
    null,
  );
});

test("Reading one Book! card does not clear other cards, equip anything or drop earlier unread cards", () => {
  const ids = Array.from({ length: 16 }, (_, i) => String(i + 1).padStart(3, "0"));
  const pending = mergeNewBookGuideIds(ids.slice(3), ids.slice(0, 3));
  assert.deepEqual(pending, ids);
  const remaining = markBookCardRead(pending, "009");
  assert.equal(remaining.length, 15);
  assert.ok(!remaining.includes("009"));
  assert.equal(markBookCardRead(remaining, "009"), remaining);
  assert.deepEqual(pending, ids);
});

function sync(previous, page, ids, userId = "player", deckIds = []) {
  return updateBookDiscoveries(previous, { userId, page, ownedCardIds: new Set(ids), deckIds, byId });
}

for (const route of ["album", "book"]) {
  test(`Opening #${route} acknowledges the whole batch without inspecting each card`, () => {
    const old = ["022", "049"];
    const next = [...old, "013", "1015"];
    let state = sync(null, "shop", old);
    assert.deepEqual(state.ids, []);
    state = sync(state, "shop", next);
    assert.deepEqual(state.ids, ["013", "1015"]);
    assert.equal(state.visiting, false);
    state = sync(state, route, next);
    assert.ok(isBookPage(route) && state.visiting);
    assert.deepEqual(state.ids, ["013", "1015"], "one visit may highlight the discoveries");
    state = sync(state, route === "album" ? "book" : "album", next);
    state = sync(state, "shop", next);
    assert.equal(state.visiting, false);
    assert.deepEqual(state.ids, []);
    assert.deepEqual(sync(state, "shop", [...next, "032"]).ids, ["032"]);
  });
}

test("A reload, a temporarily incomplete snapshot or a different profile cannot resurrect read cards", () => {
  const owned = ["022", "049", "013"];
  let state = sync(null, "shop", owned);
  assert.deepEqual(state.ids, []);
  state = sync(state, "shop", ["022"]);
  state = sync(state, "shop", owned);
  assert.deepEqual(state.ids, []);
  state = sync(state, "shop", [...owned, "1015"]);
  assert.deepEqual(state.ids, ["1015"]);
  assert.deepEqual(sync(state, "shop", ["032"], "other").ids, []);
  assert.deepEqual(sync(null, "shop", [...owned, "1015"]).ids, []);
});

test("Empty slots, unequipping a card and returning from Book! do not trigger a reminder", () => {
  let state = sync(null, "shop", ["022"]);
  state = sync(state, "shop", ["022", "013"], "player", ["022", "013"]);
  assert.deepEqual(state.ids, []);
  state = sync(state, "book", ["022", "013", "049"]);
  assert.deepEqual(state.ids, ["049"]);
  state = sync(state, "shop", ["022", "013", "049"]);
  assert.deepEqual(state.ids, []);
  assert.equal(sync(state, "shop", ["022", "013", "049"]), state);
});
