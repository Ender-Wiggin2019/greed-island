import test from "node:test";
import assert from "node:assert/strict";
import { bookEdgeScroll, countEmptyBookPockets } from "../components/book/pocket-layout.js";
import { evaluateBookPipeline } from "../domain/book-pipeline.ts";

test("Book! only renders whole-page empty pockets", () => {
  assert.equal(countEmptyBookPockets({ occupiedCount: 3, emptyPages: 0, maxPockets: 24 }), 0);
  assert.equal(countEmptyBookPockets({ occupiedCount: 3, emptyPages: 0.5, maxPockets: 24 }), 0);
  assert.equal(countEmptyBookPockets({ occupiedCount: 3, emptyPages: 1, maxPockets: 24 }), 1);
  assert.equal(countEmptyBookPockets({ occupiedCount: 23, emptyPages: 4, maxPockets: 24 }), 1);
  assert.equal(countEmptyBookPockets({ occupiedCount: 24, emptyPages: 4, maxPockets: 24 }), 0);
});

test("a visible empty pocket matches the pipeline's ordinary-card capacity", () => {
  const v5Affixes = {
    "062": { unlocked: [{ id: "expand", rank: "A" }], equipped: ["expand"] },
  };
  const current = evaluateBookPipeline({
    deck: ["003", "013", "062"],
    basePages: 3,
    v5Affixes,
  });
  assert.equal(current.emptyPages, 0.5);
  assert.equal(countEmptyBookPockets({ occupiedCount: current.slots.length, emptyPages: current.emptyPages, maxPockets: 24 }), 0);

  const ordinaryCandidate = evaluateBookPipeline({
    deck: ["003", "013", "062", "011"],
    basePages: 3,
    v5Affixes,
  });
  assert.equal(ordinaryCandidate.overCapacity, true);
});

test("page-free and capacity-expanding candidates remain placeable at a full page budget", () => {
  const full = ["003", "013", "011"];
  const freeCard = evaluateBookPipeline({ deck: [...full, "030"], basePages: 3 });
  assert.equal(freeCard.overCapacity, false);
  assert.equal(freeCard.byCardId.get("030")?.pageCost, 0);

  const expandingCard = evaluateBookPipeline({ deck: [...full, "035"], basePages: 3 });
  assert.equal(expandingCard.overCapacity, false);
  assert.equal(expandingCard.byCardId.get("035")?.pageCost, 0);
  assert.equal(expandingCard.totalCapacity, 4);
});

test("a special drop target requires an accepted candidate and respects both limits", () => {
  const layout = { occupiedCount: 3, emptyPages: 0, maxPockets: 24, offerDrop: true };
  assert.equal(countEmptyBookPockets(layout), 1);
  assert.equal(countEmptyBookPockets({ ...layout, occupiedCount: 24 }), 0);
  assert.equal(countEmptyBookPockets({ ...layout, overCapacity: true, emptyPages: 1 }), 0);
});

test("a two-page card can push another card out even when it fits in its own position", () => {
  const preview = evaluateBookPipeline({ deck: ["062", "003", "011"], basePages: 3 });
  assert.equal(preview.byCardId.get("062").active, true);
  assert.equal(preview.byCardId.get("011").active, false);
  assert.equal(preview.overCapacity, true);
});

test("a long press in the scroll band keeps the dock still until the user drags toward an edge", () => {
  const scroll = y => bookEdgeScroll({ source: "binder", startY: 735, y }, 140, 724);
  assert.equal(scroll(735), 0);
  assert.equal(scroll(742), 0);
  assert.equal(scroll(728), 0);
  assert.equal(scroll(520), 0);
  assert.ok(scroll(767) > 0);
  assert.ok(scroll(90) < 0);
});
