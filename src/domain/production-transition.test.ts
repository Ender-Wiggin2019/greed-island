import test from "node:test";
import assert from "node:assert/strict";
import catalog from "../../data/cards.json" with { type: "json" };
import { prepareBookState, settleOpenedPack } from "../adventure-actions.js";
import {
  evaluateWidgetViews,
  interactWithWidget,
  type WidgetEngineBookState,
} from "./widgets-engine.ts";
import { readChargeAccrualLedger } from "./accrual-ledger.ts";
import { getCardGrowthSpec } from "../cards/core/growth-curves.ts";

const catalogById = new Map(catalog.map((card) => [String(card.id), card]));
const T0 = 1_760_000_000_000;

function makeBook(
  deck: string[],
  extra: Record<string, unknown> = {},
): WidgetEngineBookState {
  const collection = Object.fromEntries(deck.map((id) => [`${id}|normal`, 1]));
  return (prepareBookState as unknown as (
    raw: unknown,
    options: Record<string, unknown>,
  ) => { bookState: WidgetEngineBookState })(
    {
      schemaVersion: 6,
      deck,
      widgets: {},
      cardExp: {},
      catalogUnlocked: [...deck],
      stats: {},
      ...extra,
    },
    { collection, catalog, catalogById, now: T0 },
  ).bookState;
}

function view(book: WidgetEngineBookState, cardId: string, now: number) {
  return evaluateWidgetViews(book, {
    now,
    cardIds: [cardId],
    ownedCardIds: book.deck || [],
    basePages: 6,
  })[0];
}

function settle(
  bookState: WidgetEngineBookState,
  draws: Array<{ id: string; variant?: string }>,
  collection: Record<string, number>,
  now: number,
  random: () => number = () => 0.99,
) {
  return (settleOpenedPack as unknown as (input: Record<string, unknown>) => unknown)({
    bookState,
    pack: { id: "relic", cost: 10, cardsPerPack: 1 },
    draws,
    collection,
    catalog,
    catalogById,
    now,
    random,
  });
}

test("032, 063 and 098 preserve an active producer's old level price", () => {
  const cases = [
    {
      source: "032",
      deck: ["022", "032"],
      extra: { consumables: { "032": { remaining: 5, max: 5, lockedByRepair: false } } },
      input: { cardId: "032", action: "primary", targetCardId: "022" },
    },
    {
      source: "063",
      deck: ["022", "063"],
      extra: {},
      input: { cardId: "063", action: "primary", choice: "growth", targetCardId: "022" },
    },
    {
      source: "098",
      deck: ["022", "098"],
      extra: {
        widgets: { "098": { cardId: "098", custom: { silver: 100 }, accrualAt: T0 } },
      },
      input: { cardId: "098", action: "primary", choice: "growth_bottle", targetCardId: "022" },
    },
  ] as const;

  for (const item of cases) {
    const extra = item.extra as Record<string, unknown>;
    const deck = [...item.deck];
    const book = makeBook(deck, {
      ...extra,
      widgets: {
        "022": { cardId: "022", charges: 0, accrualAt: T0 },
        ...((extra.widgets as Record<string, unknown> | undefined) || {}),
      },
    });
    const now = T0 + 300_000;
    interactWithWidget(book, item.input, {
      now,
      ownedCardIds: deck,
      basePages: 6,
      random: () => 0.99,
    });
    assert.deepEqual(readChargeAccrualLedger(book.widgets?.["022"]), {
      version: 1,
      units: 1,
      coins: 16,
    }, item.source);
    assert.equal(view(book, "022", now)?.previewCoins, 16, item.source);
  }
});

test("a v4 near-max 022 seed rebinds production at the old price before candy EXP caps", () => {
  const deck = ["022", "032"];
  const book = makeBook(deck, {
    growthVersion: 4,
    cardExp: { "022": 52 },
    widgets: {
      "022": { cardId: "022", charges: 0, accrualAt: T0 },
    },
    consumables: { "032": { remaining: 5, max: 5, lockedByRepair: false } },
  });
  const now = T0 + 300_000;
  const oldPreview = view(book, "022", now)?.previewCoins;
  assert.equal(typeof oldPreview, "number");

  interactWithWidget(book, { cardId: "032", action: "primary", targetCardId: "022" }, {
    now,
    ownedCardIds: deck,
    basePages: 6,
    random: () => 0.99,
  });

  assert.equal(book.cardExp?.["022"], getCardGrowthSpec("022")?.maxExp);
  assert.deepEqual(readChargeAccrualLedger(book.widgets?.["022"]), {
    version: 1,
    units: 1,
    coins: oldPreview,
  });
  assert.equal(view(book, "022", now)?.previewCoins, oldPreview);
  assert.equal(book.consumables?.["032"]?.remaining, 4);
});

test("a rejected growth action does not checkpoint a producer", () => {
  const book = makeBook(["022", "032"], {
    widgets: { "022": { cardId: "022", charges: 0, accrualAt: T0 } },
    consumables: { "032": { remaining: 5, max: 5, lockedByRepair: false } },
  });
  const before = structuredClone(book.widgets?.["022"]);
  assert.throws(
    () => interactWithWidget(book, { cardId: "032", action: "primary", targetCardId: "999" }, {
      now: T0 + 300_000,
      ownedCardIds: ["022", "032"],
      basePages: 6,
    }),
    (error: { code?: string }) => error.code === "INVALID_TARGET",
  );
  assert.deepEqual(book.widgets?.["022"], before);
  assert.equal(readChargeAccrualLedger(book.widgets?.["022"]), null);
});

test("staged 006/008 keep the old stage value across an experience change", () => {
  const cases = [
    {
      id: "006",
      widget: { cardId: "006", charges: 2, accrualAt: T0, custom: {} },
      expected: 20,
    },
    {
      id: "008",
      widget: { cardId: "008", charges: 0, accrualAt: T0, custom: { fishCount: 24 } },
      expected: 154,
    },
  ] as const;
  for (const item of cases) {
    const deck = [item.id, "032"];
    const book = makeBook(deck, {
      widgets: {
        [item.id]: item.widget,
      },
      consumables: { "032": { remaining: 5, max: 5, lockedByRepair: false } },
    });
    const now = T0;
    interactWithWidget(book, { cardId: "032", action: "primary", targetCardId: item.id }, {
      now,
      ownedCardIds: deck,
      basePages: 6,
      random: () => 0.99,
    });
    const stagedValue = book.widgets?.[item.id]?.custom?.stagedValue as { coins?: number } | undefined;
    assert.equal(stagedValue?.coins, item.expected, item.id);
    assert.equal(view(book, item.id, now)?.previewCoins, item.expected, item.id);
  }
});

test("033/067 natural expiry checkpoints at the expiry boundary once", () => {
  const cases = [
    {
      id: "033",
      extra: {
        v5Affixes: { "022": { unlocked: [{ id: "amplify", rank: "A" }], equipped: ["amplify"] } },
        consumables: { "033": { remaining: 5, max: 5, lockedByRepair: false } },
      },
    },
    {
      id: "067",
      extra: { consumables: { "067": { remaining: 5, max: 5, lockedByRepair: false } } },
    },
  ] as const;
  for (const item of cases) {
    const deck = ["022", item.id];
    const book = makeBook(deck, {
      widgets: {
        "022": { cardId: "022", charges: 0, accrualAt: T0 },
        [item.id]: { cardId: item.id, accrualAt: T0 },
      },
      ...item.extra,
    });
    const activeAt = T0 + 300_000;
    interactWithWidget(book, { cardId: item.id, action: "primary", targetCardId: "022" }, {
      now: activeAt,
      ownedCardIds: deck,
      basePages: 6,
      random: () => 0.99,
    });
    const oldLedger = readChargeAccrualLedger(book.widgets?.["022"]);
    assert.ok(oldLedger);
    const expiresAt = Number(book.activeOverlays?.find((overlay) => overlay.targetCardId === "022")?.expiresAt);
    const beforePreview = structuredClone(book);
    const expiryView = view(book, "022", expiresAt + 1);
    assert.deepEqual(book, beforePreview, `${item.id} preview must not persist expiry settlement`);
    const previewCoins = expiryView?.previewCoins;
    assert.ok(previewCoins != null);
    assert.ok(previewCoins > Math.round(oldLedger.coins), item.id);
    const stable = readChargeAccrualLedger(book.widgets?.["022"]);
    assert.deepEqual(stable, oldLedger, item.id);
    view(book, "022", expiresAt + 1);
    assert.deepEqual(readChargeAccrualLedger(book.widgets?.["022"]), stable, item.id);
  }
});

test("067 expiry claims old production once, then resumes the base rate", () => {
  const deck = ["022", "067"];
  const makeExpiryBook = () => makeBook(deck, {
    widgets: {
      "022": { cardId: "022", charges: 0, accrualAt: T0 },
      "067": { cardId: "067", accrualAt: T0 },
    },
    consumables: { "067": { remaining: 5, max: 5, lockedByRepair: false } },
  });
  const context = (now: number) => ({
    now,
    ownedCardIds: deck,
    basePages: 6,
    random: () => 0.99,
  });
  const activeAt = T0 + 5 * 60_000;
  const expiresAt = T0 + 15 * 60_000;

  const book = makeExpiryBook();
  const first = interactWithWidget(book, { cardId: "022", action: "primary" }, context(activeAt));
  assert.equal(first.coinsDelta, 16);
  interactWithWidget(book, { cardId: "067", action: "primary", targetCardId: "022" }, context(activeAt));
  const overlay = book.activeOverlays?.find((item) => item.targetCardId === "022");
  assert.ok(overlay);
  overlay.expiresAt = expiresAt;

  const during = interactWithWidget(book, { cardId: "022", action: "primary" }, context(T0 + 10 * 60_000));
  assert.equal(during.coinsDelta, 17);
  const atExpiry = interactWithWidget(book, { cardId: "022", action: "primary" }, context(expiresAt));
  assert.equal(first.coinsDelta + during.coinsDelta + atExpiry.coinsDelta, 50);
  assert.equal(book.activeOverlays?.some((item) => item.targetCardId === "022"), false);
  const afterExpiry = structuredClone(book);
  assert.throws(
    () => interactWithWidget(book, { cardId: "022", action: "primary" }, context(expiresAt)),
    (error: { code?: string }) => error.code === "NO_CHARGES",
  );
  assert.deepEqual(book, afterExpiry, "a repeated claim at the same timestamp is a no-op");
  const afterFiveMinutes = interactWithWidget(book, { cardId: "022", action: "primary" }, context(expiresAt + 5 * 60_000));
  assert.equal(afterFiveMinutes.coinsDelta, 16);

  const rejected = makeExpiryBook();
  interactWithWidget(rejected, { cardId: "067", action: "primary", targetCardId: "022" }, context(activeAt));
  const rejectedOverlay = rejected.activeOverlays?.find((item) => item.targetCardId === "022");
  assert.ok(rejectedOverlay);
  rejectedOverlay.expiresAt = expiresAt;
  const rejectedBefore = structuredClone(rejected);
  assert.throws(
    () => interactWithWidget(rejected, { cardId: "067", action: "primary", targetCardId: "999" }, context(expiresAt)),
    (error: { code?: string }) => error.code === "INVALID_TARGET",
  );
  assert.deepEqual(rejected, rejectedBefore, "a rejected action must not persist expiry settlement");

  const packFirst = makeExpiryBook();
  assert.equal(interactWithWidget(packFirst, { cardId: "022", action: "primary" }, context(activeAt)).coinsDelta, 16);
  interactWithWidget(packFirst, { cardId: "067", action: "primary", targetCardId: "022" }, context(activeAt));
  const packOverlay = packFirst.activeOverlays?.find((item) => item.targetCardId === "022");
  assert.ok(packOverlay);
  packOverlay.expiresAt = expiresAt;
  assert.equal(
    interactWithWidget(packFirst, { cardId: "022", action: "primary" }, context(T0 + 10 * 60_000)).coinsDelta,
    17,
  );
  settle(
    packFirst,
    [{ id: "046", variant: "normal" }],
    { "022|normal": 1, "067|normal": 1, "046|normal": 1 },
    expiresAt,
  );
  assert.equal(packFirst.activeOverlays?.some((item) => item.targetCardId === "022"), false);
  const packClaim = interactWithWidget(packFirst, { cardId: "022", action: "primary" }, context(expiresAt));
  assert.equal(packClaim.coinsDelta, 17, "opening a pack across expiry must settle the old overlay first");
  assert.equal(
    interactWithWidget(packFirst, { cardId: "022", action: "primary" }, context(expiresAt + 5 * 60_000)).coinsDelta,
    16,
  );
});

test("duplicate EXP preserves old price and auto-equipped value affix does too", () => {
  const levelBook = makeBook(["022"], {
    widgets: { "022": { cardId: "022", charges: 0, accrualAt: T0 } },
  });
  settle(levelBook, [{ id: "022", variant: "normal" }], { "022|normal": 1 }, T0 + 300_000);
  // GI2 v4 stores a normal duplicate as +2 experience units.
  assert.equal(levelBook.cardExp?.["022"], 2);
  assert.deepEqual(readChargeAccrualLedger(levelBook.widgets?.["022"]), {
    version: 1,
    units: 1,
    coins: 16,
  });

  const affixBook = makeBook(["022"], {
    widgets: { "022": { cardId: "022", charges: 0, accrualAt: T0 } },
    cardExp: { "022": 1 },
    v5Affixes: {},
  });
  let index = 0;
  const rolls = [0, 0.15, 0];
  settle(
    affixBook,
    [{ id: "022", variant: "normal" }],
    { "022|normal": 1 },
    T0 + 300_000,
    () => rolls[index++] ?? 0.99,
  );
  assert.deepEqual(affixBook.v5Affixes?.["022"]?.equipped, ["amplify"]);
  assert.deepEqual(readChargeAccrualLedger(affixBook.widgets?.["022"]), {
    version: 1,
    units: 1,
    coins: 17,
  });
});

test("a new catalogue card with no producer-value effect leaves an ordinary timer alone", () => {
  const book = makeBook(["022"], {
    widgets: { "022": { cardId: "022", charges: 0, accrualAt: T0 } },
  });
  settle(book, [{ id: "046", variant: "normal" }], { "022|normal": 1 }, T0 + 150_000);
  assert.equal(book.widgets?.["022"]?.accrualAt, T0);
  assert.equal(readChargeAccrualLedger(book.widgets?.["022"]), null);
});

test("new hidden companions use the new catalogue only for future production", () => {
  const pond = makeBook(["008"], {
    widgets: { "008": { cardId: "008", charges: 0, accrualAt: T0, custom: { fishCount: 24 } } },
  });
  settle(pond, [{ id: "1217", variant: "normal" }], { "008|normal": 1 }, T0);
  const stagedPondValue = pond.widgets?.["008"]?.custom?.stagedValue as { coins?: number } | undefined;
  assert.equal(stagedPondValue?.coins, 154);

  const girl = makeBook(["046"], {
    widgets: { "046": { cardId: "046", charges: 0, accrualAt: T0 } },
  });
  settle(girl, [{ id: "unnumbered-gold-dust-girl-guard", variant: "normal" }], { "046|normal": 1 }, T0 + 360_000);
  assert.deepEqual(readChargeAccrualLedger(girl.widgets?.["046"]), {
    version: 1,
    units: 1,
    coins: 24,
  });
});
