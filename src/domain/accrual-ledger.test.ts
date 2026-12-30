import test from "node:test";
import assert from "node:assert/strict";
import catalog from "../../data/cards.json" with { type: "json" };
import { applyAffixEquip, applyDeckSave, prepareBookState } from "../adventure-actions.js";
import {
  applyOfflineProduction,
  evaluateWidgetViews,
  interactWithWidget,
  type WidgetEngineBookState,
} from "./widgets-engine.ts";
import { readChargeAccrualLedger } from "./accrual-ledger.ts";

const catalogById = new Map(catalog.map((card) => [String(card.id), card]));
const T0 = 1_760_000_000_000;

function makeBook(deck: string[], widgets: Record<string, unknown> = {}): WidgetEngineBookState {
  const collection = Object.fromEntries(deck.map((id) => [`${id}|normal`, 1]));
  const raw = {
    schemaVersion: 6,
    deck,
    widgets,
    presets: {
      preset_1: { id: "preset_1", name: "配置 1", deck },
      preset_2: { id: "preset_2", name: "配置 2", deck: [] },
      preset_3: { id: "preset_3", name: "配置 3", deck: [] },
    },
    activePresetId: "preset_1",
  };
  return (prepareBookState as unknown as (value: unknown, options: Record<string, unknown>) => { bookState: WidgetEngineBookState })(raw, {
    collection,
    catalog,
    catalogById,
    now: T0,
  }).bookState;
}

function saveDeck(book: WidgetEngineBookState, nextDeck: string[], collectionIds: string[], now: number): void {
  const collection = Object.fromEntries(collectionIds.map((id) => [`${id}|normal`, 1]));
  (applyDeckSave as unknown as (state: WidgetEngineBookState, requested: unknown, options: Record<string, unknown>) => unknown)(
    book,
    { deck: nextDeck },
    { collection, catalog, catalogById, now },
  );
}

test("charge rebind keeps the old layout's partial value and starts future time at the swap", () => {
  const book = makeBook(["062", "022"], {
    "022": { cardId: "022", charges: 0, accrualAt: T0 },
  });
  // 062 doubles 022's production speed: 75 seconds is exactly half a 022 cycle.
  const swappedAt = T0 + 75_000;
  saveDeck(book, ["048", "022"], ["062", "022", "048"], swappedAt);
  const ledger = readChargeAccrualLedger(book.widgets?.["022"]);
  assert.ok(ledger);
  assert.equal(ledger?.units, 0.5);
  assert.equal(ledger?.coins, 8);
  assert.equal(book.widgets?.["022"]?.charges, 0);
  assert.equal(book.widgets?.["022"]?.accrualAt, swappedAt);

  const view = evaluateWidgetViews(book, {
    now: swappedAt,
    ownedCardIds: ["048", "022"],
  }).find((item) => item.cardId === "022");
  assert.equal(view?.previewCoins, undefined);
  assert.equal(view?.ready, false);
  assert.equal(view?.etaMs, 150_000);

  assert.throws(() => interactWithWidget(book, { cardId: "022", action: "primary" }, {
    now: swappedAt,
    ownedCardIds: ["048", "022"],
    random: () => 0.99,
  }), /产出仍在积蓄中/u);
  const cappedView = evaluateWidgetViews(book, {
    now: swappedAt + 10 * 300_000,
    ownedCardIds: ["048", "022"],
  }).find((item) => item.cardId === "022");
  assert.equal(cappedView?.charges, 3);
  assert.equal(cappedView?.maxCharges, 3);
  const claimAt = swappedAt + 150_000;
  const readyView = evaluateWidgetViews(book, {
    now: claimAt,
    ownedCardIds: ["048", "022"],
  }).find((item) => item.cardId === "022");
  assert.equal(readyView?.previewCoins, 18);
  assert.equal(readyView?.ready, true);
  const claim = interactWithWidget(book, { cardId: "022", action: "primary" }, {
    now: claimAt,
    ownedCardIds: ["048", "022"],
    random: () => 0.99,
  });
  assert.equal(claim.coinsDelta, 18);
  assert.equal(readChargeAccrualLedger(book.widgets?.["022"]), null);
  assert.equal(book.widgets?.["022"]?.accrualAt, claimAt);
});

test("full old storage keeps its old value, while a same-array save does not duplicate it", () => {
  const book = makeBook(["062", "022"], {
    "022": { cardId: "022", charges: 0, accrualAt: T0 },
  });
  const fullAt = T0 + 300_000;
  saveDeck(book, ["048", "022"], ["062", "022", "048"], fullAt);
  const first = readChargeAccrualLedger(book.widgets?.["022"]);
  assert.ok(first);
  assert.equal(first?.units, 2);
  assert.equal(first?.coins, 32);

  // Saving the exact same active array immediately rebinds zero live time and
  // must not append a second copy of the already checkpointed value.
  saveDeck(book, ["048", "022"], ["062", "022", "048"], fullAt);
  const second = readChargeAccrualLedger(book.widgets?.["022"]);
  assert.deepEqual(second, first);
  const view = evaluateWidgetViews(book, { now: fullAt, ownedCardIds: ["048", "022"] })
    .find((item) => item.cardId === "022");
  assert.equal(view?.previewCoins, 32);
});

test("removing a producer keeps its old-layout ledger until the card returns", () => {
  const book = makeBook(["062", "022"], {
    "022": { cardId: "022", charges: 0, accrualAt: T0 },
  });
  const swappedAt = T0 + 225_000;
  saveDeck(book, ["062"], ["062", "022"], swappedAt);
  assert.equal(book.widgets?.["022"]?.charges, 0);
  assert.deepEqual(readChargeAccrualLedger(book.widgets?.["022"]), {
    version: 1,
    units: 1.5,
    coins: 24,
  });

  // Re-adding the card must not reprice or discard the removed card's value.
  saveDeck(book, ["022", "062"], ["062", "022"], swappedAt);
  assert.deepEqual(readChargeAccrualLedger(book.widgets?.["022"]), {
    version: 1,
    units: 1.5,
    coins: 24,
  });
  const view = evaluateWidgetViews(book, {
    now: swappedAt,
    ownedCardIds: ["022", "062"],
  }).find((item) => item.cardId === "022");
  assert.equal(view?.previewCoins, 16);
  assert.equal(view?.ready, true);
});

test("a speed-only affix rebind respects fractional ledger capacity", () => {
  const book = makeBook(["022"], {
    "022": {
      cardId: "022",
      charges: 0,
      accrualAt: T0,
      accrualLedger: { version: 1, units: 2.5, coins: 40 },
    },
  });
  book.v5Affixes = {
    "022": {
      unlocked: [{ id: "haste", rank: "S" }],
      equipped: [],
    },
  };
  const rebindAt = T0 + 300_000;
  (applyAffixEquip as unknown as (state: WidgetEngineBookState, input: unknown, options: Record<string, unknown>) => unknown)(
    book,
    { cardId: "022", equipped: ["haste"] },
    { collection: { "022|normal": 1 }, catalog, catalogById, now: rebindAt },
  );
  assert.equal(book.widgets?.["022"]?.charges, 0);
  assert.equal(book.widgets?.["022"]?.accrualAt, rebindAt);
  assert.deepEqual(readChargeAccrualLedger(book.widgets?.["022"]), {
    version: 1,
    units: 3,
    coins: 48,
  });
});

test("offline 047 overflow combines with an old fractional ledger without losing capacity", () => {
  const book = makeBook(["047", "022"], {
    "022": {
      cardId: "022",
      charges: 0,
      accrualAt: T0,
      accrualLedger: { version: 1, units: 2.5, coins: 40 },
    },
  });
  const offlineUntil = T0 + 6 * 300_000;
  applyOfflineProduction(book, {
    offlineSince: T0,
    offlineUntil,
  }, {
    now: offlineUntil,
    ownedCardIds: ["047", "022"],
  });
  const entry = book.widgets?.["022"];
  assert.equal(entry?.charges, 3);
  assert.equal(entry?.custom?.offlineCharges, 3);
  assert.deepEqual(readChargeAccrualLedger(entry), {
    version: 1,
    units: 3,
    coins: 48,
  });
  const view = evaluateWidgetViews(book, {
    now: offlineUntil,
    ownedCardIds: ["047", "022"],
  }).find((item) => item.cardId === "022");
  assert.equal(view?.maxCharges, 6);
  assert.equal(view?.charges, 6);
  assert.equal(view?.ready, true);
});

test("all shared charge producers checkpoint a half-cycle under the old layout", () => {
  const cases = [
    ["022", 5 * 60_000],
    ["046", 6 * 60_000],
    ["009", 5 * 60_000],
    ["069", 5 * 60_000],
    ["078", 5 * 60_000],
    ["093", 6 * 60_000],
    ["673", 5 * 60_000],
  ] as const;
  for (const [cardId, baseInterval] of cases) {
    const book = makeBook(["062", cardId], {
      [cardId]: { cardId, charges: 0, accrualAt: T0, custom: {} },
    });
    const swappedAt = T0 + baseInterval / 4;
    saveDeck(book, [cardId], ["062", cardId], swappedAt);
    const ledger = readChargeAccrualLedger(book.widgets?.[cardId]);
    assert.ok(ledger, `${cardId} should retain old-layout value`);
    assert.equal(ledger?.units, 0.5, `${cardId} should retain half a unit`);
    const beforeFull = evaluateWidgetViews(book, {
      now: swappedAt,
      ownedCardIds: [cardId],
    }).find((item) => item.cardId === cardId);
    assert.equal(beforeFull?.ready, false, `${cardId} must not claim a half unit`);

    const claimAt = swappedAt + baseInterval / 2;
    const ready = evaluateWidgetViews(book, {
      now: claimAt,
      ownedCardIds: [cardId],
    }).find((item) => item.cardId === cardId);
    assert.equal(ready?.ready, true, `${cardId} should combine old and new halves`);
    const claim = interactWithWidget(book, { cardId, action: "primary" }, {
      now: claimAt,
      ownedCardIds: [cardId],
      random: () => 0.99,
    });
    assert.ok(claim.coinsDelta > 0, `${cardId} should settle a complete unit`);
    assert.equal(readChargeAccrualLedger(book.widgets?.[cardId]), null, `${cardId} ledger clears once`);
  }
});

test("persisted old-save ledger survives normalize/reload and Panda claims it once", () => {
  const oldSave = makeBook(["022"], {
    "022": {
      cardId: "022",
      charges: 0,
      accrualAt: T0 - 300_000,
      accrualLedger: { version: 1, units: 1, coins: 16 },
    },
  });
  const reloaded = (prepareBookState as unknown as (value: unknown, options: Record<string, unknown>) => { bookState: WidgetEngineBookState })(
    JSON.parse(JSON.stringify(oldSave)),
    {
      collection: { "022|normal": 1, "099|normal": 1 },
      catalog,
      catalogById,
      now: T0,
    },
  ).bookState;
  assert.deepEqual(readChargeAccrualLedger(reloaded.widgets?.["022"]), {
    version: 1,
    units: 1,
    coins: 16,
  });
  reloaded.deck = ["099", "022"];
  // Panda has its own ordinary rewards/claim bookkeeping.  Compare against an
  // identical no-ledger run so this test isolates the preserved old value.
  const control = makeBook(["099", "022"], {
    "022": { cardId: "022", charges: 0, accrualAt: T0 - 300_000 },
  });
  const controlPanda = interactWithWidget(control, { cardId: "099", action: "primary" }, {
    now: T0,
    ownedCardIds: ["099", "022"],
    random: () => 0.99,
  });
  const panda = interactWithWidget(reloaded, { cardId: "099", action: "primary" }, {
    now: T0,
    ownedCardIds: ["099", "022"],
    random: () => 0.99,
  });
  assert.ok((panda.meta?.claimedIds as string[] | undefined)?.includes("022"));
  const pandaBonusDelta =
    Number((panda.meta as { claimBonusCoins?: number } | undefined)?.claimBonusCoins || 0) -
    Number((controlPanda.meta as { claimBonusCoins?: number } | undefined)?.claimBonusCoins || 0);
  assert.equal(panda.coinsDelta - controlPanda.coinsDelta - pandaBonusDelta, 16);
  assert.equal(readChargeAccrualLedger(reloaded.widgets?.["022"]), null);
});


test("clearing a legacy affix checkpoints old production without accessing V5-only state", () => {
  const book = makeBook(["022"], { "022": { cardId: "022", accrualAt: T0, charges: 0 } });
  book.v5Affixes = {};
  (applyAffixEquip as unknown as (state: WidgetEngineBookState, value: unknown, options: Record<string, unknown>) => unknown)(
    book, { cardId: "022", equipped: [] },
    { collection: { "022|normal": 1 }, catalog, catalogById, now: T0 + 150_000 },
  );
  assert.deepEqual(readChargeAccrualLedger(book.widgets?.["022"]), { version: 1, units: 0.5, coins: 8 });
});

test("a partially filled pocket counts down to the next charge and keeps earlier overflow visible", () => {
  const book = makeBook(["022"], { "022": { cardId: "022", accrualAt: T0, charges: 1 } });
  const view = (ms: number) => evaluateWidgetViews(book, {
    now: T0 + ms, ownedCardIds: ["022"],
  }).find(v => v.cardId === "022")!;
  assert.equal(view(75_000).previewCoins, 16);
  assert.equal(view(75_000).etaMs, 225_000);
  assert.equal(view(300_000).etaMs, 300_000);
  assert.equal(view(600_000).etaMs, 0);
  book.widgets!["022"] = { cardId: "022", accrualAt: T0, accrualLedger: { version: 1, units: 6, coins: 96 } };
  assert.equal(view(0).progressLabel, "6/6");
  assert.equal(view(0).previewCoins, 96);
});

test("wine and fish cannot be repriced by adding an aura at harvest time", () => {
  for (const [id, expected] of [["006", 20], ["008", 154]] as const) {
    const book = makeBook([id], {
      [id]: { cardId: id, charges: id === "006" ? 2 : 0, custom: id === "008" ? { fishCount: 24 } : {}, accrualAt: T0 },
    });
    const ids = ["048", id];
    saveDeck(book, ids, ids, T0);
    saveDeck(book, ids, ids, T0);
    const reloaded = structuredClone(book);
    const ctx = { now: T0, ownedCardIds: ids, random: () => .99 };
    assert.equal(evaluateWidgetViews(reloaded, ctx).find(v => v.cardId === id)?.previewCoins, expected);
    const payload = { cardId: id, action: id === "006" ? "primary" : "pond_harvest" } as const;
    assert.equal(interactWithWidget(reloaded, payload, ctx).coinsDelta, expected);
    assert.throws(() => interactWithWidget(reloaded, payload, ctx), { code: id === "006" ? "WINE_NOT_READY" : "POND_EARLY" });
  }
});

test("an unfinished wine rung carries its own price and partial time across removal and a new speed", () => {
  const book = makeBook(["006"], { "006": { cardId: "006", accrualAt: T0 } });
  const ids = ["002", "048", "062", "006"];
  saveDeck(book, ["048"], ids, T0 + 360_000);
  const returned = T0 + 10_000_000;
  saveDeck(book, ids, ids, returned);
  const peek = (now: number) => evaluateWidgetViews(book, { now, ownedCardIds: ids })
    .find(v => v.cardId === "006")!;
  assert.equal(peek(returned).charges, 1);
  assert.equal(peek(returned).etaMs, 60_000);
  assert.equal(peek(returned).previewCoins, 9);
  // Stage 1 + half of the stage 2 premium at the old and new prices.
  const expected = Math.round(9 + 5.5 + 5.5 * 1.3);
  assert.equal(peek(returned + 60_000).previewCoins, expected);
  assert.equal(interactWithWidget(book, { cardId: "006", action: "primary" }, {
    now: returned + 60_000, ownedCardIds: ids, random: () => .99,
  }).coinsDelta, expected);
});

test("Panda harvests a stocked pond once, retains the fry, and never stocks an empty pond", () => {
  const book = makeBook(["099", "008"], {
    "008": { cardId: "008", custom: { fishCount: 24 }, accrualAt: T0 },
  });
  const ctx = { now: T0, ownedCardIds: ["099", "008"], random: () => .99 };
  assert.equal(evaluateWidgetViews(book, ctx).find(v => v.cardId === "099")?.ready, true);
  const result = interactWithWidget(book, { cardId: "099", action: "primary" }, ctx);
  assert.deepEqual(result.meta?.claimedIds, ["008"]);
  assert.equal(book.widgets!["008"].custom?.fishCount, 2);
  assert.equal(result.coinsDelta, 154 + Math.round(154 * .05) + 12);
  const empty = makeBook(["099", "008"], { "008": { cardId: "008", accrualAt: T0 } });
  assert.equal(evaluateWidgetViews(empty, ctx).find(v => v.cardId === "099")?.ready, false);
  assert.throws(() => interactWithWidget(empty, { cardId: "099", action: "primary" }, ctx), { code: "PANDA_EMPTY" });
  assert.ok(!empty.widgets!["008"].custom?.fishCount);
});
