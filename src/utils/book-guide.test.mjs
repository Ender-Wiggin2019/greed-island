import test from "node:test";
import assert from "node:assert/strict";
import catalog from "../../data/cards.json" with { type: "json" };
import {
  findNewlyAddedBookCards,
  mergeNewBookGuideIds,
  pruneBookGuideIds,
  resolveBookGuideCardId,
} from "./book-guide.js";

const byId = new Map(catalog.map((c) => [String(c.id), c]));

test("findNewlyAddedBookCards detects newly acquired SS-D Book! cards while skipping E-H plain cards, spells, and equipped cards", () => {
  const prevOwnedIds = new Set(["022"]);
  const nextOwnedIds = new Set(["022", "049", "163", "607", "21449", "1015", "009"]);
  const added = findNewlyAddedBookCards({
    prevOwnedIds,
    nextOwnedIds,
    deckIds: ["022", "009"],
    byId,
  });
  assert.deepEqual(added, ["049"]);
});

test("mergeNewBookGuideIds deduplicates newest-first and pruneBookGuideIds removes placed or unowned cards", () => {
  const merged = mergeNewBookGuideIds(["009", "049"], ["013", "049"]);
  assert.deepEqual(merged, ["013", "049", "009"]);

  const pruned = pruneBookGuideIds(["013", "049", "009", "163", "099"], {
    ownedCardIds: new Set(["013", "049", "009", "163"]),
    deckIds: ["049"],
    byId,
  });
  assert.deepEqual(pruned, ["013", "009"]);
});

test("resolveBookGuideCardId prioritizes explicit focusCardId and falls back to queued new cards", () => {
  const entryById = new Map([
    ["013", { id: "013", owned: true, deckCard: true }],
    ["049", { id: "049", owned: true, deckCard: true }],
    ["163", { id: "163", owned: true, deckCard: false }],
  ]);

  assert.equal(
    resolveBookGuideCardId({ focusCardId: "049", guideNewCardIds: ["013"], deckIds: ["022"], entryById }),
    "049",
  );
  // Once 049 is dragged into the deck, guidance advances to the next unplaced card (013)
  assert.equal(
    resolveBookGuideCardId({ focusCardId: "049", guideNewCardIds: ["013"], deckIds: ["022", "049"], entryById }),
    "013",
  );
  // Non-deckable E-H card is never guided
  assert.equal(
    resolveBookGuideCardId({ focusCardId: "163", guideNewCardIds: ["163"], deckIds: ["022"], entryById }),
    null,
  );
});
