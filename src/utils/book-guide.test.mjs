import test from "node:test";
import assert from "node:assert/strict";
import catalog from "../../data/cards.json" with { type: "json" };
import {
  bookNoticeKind,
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

test("Book! dot shows for unread cards OR an available whole pocket, including page-free cards", () => {
  const full = { deck: ["022", "049"], usedSlots: 2, maxCapacity: 2 };
  assert.equal(bookNoticeKind(full, ["013"]), "unread");
  assert.equal(bookNoticeKind(full, []), null);
  assert.equal(bookNoticeKind({ ...full, usedSlots: 1 }, []), "space");
  assert.equal(bookNoticeKind({ ...full, usedSlots: 1.5 }, []), null);
  assert.equal(bookNoticeKind({ ...full, maxCapacity: 3, maxCards: 2 }, []), null);
  assert.equal(bookNoticeKind({ ...full, maxCapacity: 3, overCapacity: true }, []), null);
  assert.equal(bookNoticeKind(undefined, []), null);
});
