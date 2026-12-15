import assert from "node:assert/strict";
import test from "node:test";
import { includeOpeningInCollection } from "./collection.js";

test("confirmed pulls count each copy once and immediately unlock each drawn variant", () => {
  const normal = { id: "081", variant: "normal" };
  const alt = { ...normal, variant: "alt" };
  const inventory = [{ card: normal, variant: "normal", copies: 2 }];
  const receipt = { cards: [normal, normal, alt] };
  const merged = includeOpeningInCollection(inventory, receipt);
  assert.deepEqual(merged.map(({ variant, copies }) => [variant, copies]), [["normal", 4], ["alt", 1]]);
  assert.equal(inventory[0].copies, 2);
  assert.deepEqual(includeOpeningInCollection(merged, { ...receipt, replayed: true }), merged);
  const recovered = includeOpeningInCollection([], { ...receipt, replayed: true });
  assert.deepEqual(recovered.map(({ copies }) => copies), [2, 1]);
});

test("includeOpeningInCollection also adds seriesCompletionRewards full-art cards without double-counting replays", () => {
  const normal = { id: "079", variant: "normal" };
  const rewardAlt = { id: "073", variant: "alt", isAltArt: true };
  const receipt = {
    cards: [normal],
    seriesCompletionRewards: [
      { seriesId: "fateful-jewels", cardId: "073", variant: "alt", card: rewardAlt },
    ],
  };
  const merged = includeOpeningInCollection([], receipt);
  assert.deepEqual(
    merged.map(({ cardId, variant, copies }) => [cardId, variant, copies]),
    [
      ["079", "normal", 1],
      ["073", "alt", 1],
    ],
  );
  assert.deepEqual(includeOpeningInCollection(merged, { ...receipt, replayed: true }), merged);
});
