import test from "node:test";
import assert from "node:assert/strict";
import { carryExperience, creditCardExperience } from "./growth-credit.ts";
import { ensureConsumableStock } from "./consumables.ts";
import { interactWithWidget, type WidgetEngineBookState } from "./widgets-engine.ts";

const now = 1_800_000_000_000;
const ctx = { now, basePages: 8, random: () => .99, ownedCardIds: ["022", "032", "037", "042"] };

test("pack and candy fractions belong to the same target and do not leak to another card", () => {
  const b: WidgetEngineBookState = {
    deck: ["042", "022", "032"], widgets: { "042": { cardId: "042", hatched: true } },
  };
  ensureConsumableStock(b, "032");
  const feed = () => interactWithWidget(b, { cardId: "032", action: "primary", targetCardId: "022" }, ctx);
  assert.equal(feed().expAwards[0].amount, 3);
  assert.equal(b.counters?.["growth:022"], undefined);
  assert.equal(carryExperience(b, "037", 1, 1.25), 1);
  assert.equal(carryExperience(b, "022", 1, 1.5), 1);
  assert.equal(b.counters?.["growth:022"], 500);
  assert.equal(b.counters?.["growth:037"], 250);
  assert.equal(feed().expAwards[0].amount, 3);
  assert.equal(feed().expAwards[0].amount, 3);
  b.cardExp!["022"] = 54;
  const before = structuredClone(b);
  assert.throws(feed, { code: "INVALID_EXP_TARGET" });
  assert.deepEqual(b, before);
});

test("a duplicate card and a candy each advance a partially warmed egg, including the last cell", () => {
  const b: WidgetEngineBookState = {
    deck: ["037", "032"], cardExp: { "037": 1 },
    widgets: { "037": { cardId: "037", progress: 20.48, cooldownUntil: now + 1_000 } },
  };
  creditCardExperience(b, "037", 1);
  assert.equal(b.widgets!["037"].progress, 21.48);
  ensureConsumableStock(b, "032");
  for (const value of [23.48, 24]) {
    interactWithWidget(b, { cardId: "032", action: "primary", targetCardId: "037" }, ctx);
    assert.equal(b.widgets!["037"].progress, value);
  }
  assert.equal(b.widgets!["037"].cooldownUntil, 0);
  assert.equal(b.widgets!["037"].hatched, true);
  assert.equal(b.cardExp!["037"], 24);
});

test("a 50% bonus warms 1.5 cells, and cracking the shell does not double the earned warmth", () => {
  const b: WidgetEngineBookState = {
    deck: ["042", "037"], widgets: { "042": { cardId: "042", hatched: true } },
  };
  const warm = (step: number) => interactWithWidget(b, { cardId: "037", action: "primary" },
    { ...ctx, now: now + step * 180_000 });
  for (let i = 0; i < 8; i++) {
    warm(i);
    assert.equal(b.widgets!["037"].progress, 3 * (i + 1));
  }
  assert.equal(warm(8).meta?.hatchedKind, "master_egg");
  assert.equal(b.cardExp!["037"], 24);
  warm(9);
  assert.equal(b.cardExp!["037"], 24);
});
