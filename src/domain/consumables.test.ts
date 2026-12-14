import test from "node:test";
import assert from "node:assert/strict";
import {
  CONSUMABLE_CARD_IDS,
  ensureConsumableStock,
  isLockedByRepairShop,
  maxConsumableCharges,
  onConsumableCardDrawn,
  useConsumableCard,
} from "./consumables.ts";
import {
  BOOK_MAX_CARDS,
  BOOK_MAX_PAGES,
  canSlimCard,
  legacySlimmingTargets,
  MAX_SLIMMING_USES,
  normalizeSlimmingOverlays,
  permanentSlimmingTargets,
  SLIMMING_POTION_ID,
  slimmingTargets,
} from "./book-limits.ts";
import { interactWithWidget } from "./widgets-engine.ts";
import type { WidgetEngineBookState } from "./widgets-engine.ts";

test("all 11 consumable cards initialize stock, decrement on use, vanish cleanly at 0 while keeping dex forever", () => {
  assert.equal(CONSUMABLE_CARD_IDS.length, 11);
  const now = 10_000_000;
  const bookState: WidgetEngineBookState = {
    deck: ["022", "032", "049"],
    activePresetId: "preset_1",
    presets: {
      preset_1: { id: "preset_1", name: "配置 1", deck: ["022", "032", "049"] },
      preset_2: { id: "preset_2", name: "配置 2", deck: ["032"] },
      preset_3: { id: "preset_3", name: "配置 3", deck: ["022"] },
    },
    cardExp: { "049": 0 },
    consumables: {},
  };

  // Initial stock = 5 candies for 032 黄莺糖
  const stock = ensureConsumableStock(bookState, "032", { hasAltArt: true })!;
  assert.equal(stock.remaining, 5);
  assert.equal(stock.max, 5);

  const collection: Record<string, number> = { "032|normal": 1, "032|alt": 1, "049|normal": 1, "022|normal": 1 };
  const owned = new Set(["022", "032", "049"]);
  const alts = new Set(["032"]);

  // Use 4 times -> 1 remaining, 049 gains +4 copies (Lv.1 -> Lv.3!)
  for (let i = 0; i < 4; i += 1) {
    const res = useConsumableCard(bookState, { cardId: "032", targetCardId: "049" }, { now, ownedCardIds: owned, altCardIds: alts, collection });
    assert.equal(res.depleted, false);
    assert.equal(res.remaining, 4 - i);
  }
  assert.equal(bookState.cardExp!["049"], 4);

  // Use 5th (last) candy -> depleted! Removed from deck & ALL 3 presets, collectionDelta removes copies, dex kept forever!
  const lastRes = useConsumableCard(bookState, { cardId: "032", targetCardId: "049" }, { now, ownedCardIds: owned, altCardIds: alts, collection });
  assert.equal(lastRes.depleted, true);
  assert.equal(lastRes.remaining, 0);
  assert.equal(bookState.deck!.includes("032"), false);
  assert.equal(bookState.presets!.preset_1.deck.includes("032"), false);
  assert.equal(bookState.presets!.preset_2.deck.includes("032"), false);
  assert.ok(bookState.catalogUnlocked!.includes("032"));
  assert.ok(bookState.catalogAltUnlocked!.includes("032"));
  assert.equal(lastRes.collectionDelta.length, 2);

  // Re-drawing 032 refills stock back to 5/5!
  const refilled = onConsumableCardDrawn(bookState, "032")!;
  assert.equal(refilled.remaining, 5);
});

test("036 回收屋 locks damaged consumable against external use/destruction, penalizes peeking, and restores full max on completion", () => {
  const now = 20_000_000;
  const bookState: WidgetEngineBookState = {
    deck: ["022", "036", "033"],
    consumables: { "033": { remaining: 2, max: 10, lockedByRepair: false } },
    widgets: {},
  };
  const owned = new Set(["022", "036", "033"]);

  // Lock 033 into 036 Repair Shop
  const start = interactWithWidget(bookState, { cardId: "036", action: "primary", targetCardId: "033" }, { now, ownedCardIds: owned });
  assert.equal(start.ok, true);
  assert.equal(isLockedByRepairShop(bookState, "033"), true);

  // Attempting to use 033 while locked in 036 throws CONSUMABLE_LOCKED_REPAIR!
  assert.throws(
    () => useConsumableCard(bookState, { cardId: "033", targetCardId: "022" }, { now: now + 60_000, ownedCardIds: owned }),
    /回收屋修复中/,
  );

  // Peeking early ruins repair & unlocks card at original remaining = 2
  const peek = interactWithWidget(bookState, { cardId: "036", action: "repair_peek" }, { now: now + 60_000, ownedCardIds: owned });
  assert.match(peek.statusText, /偷看/);
  assert.equal(isLockedByRepairShop(bookState, "033"), false);
  assert.equal(bookState.consumables!["033"].remaining, 2);

  // Re-lock and wait full duration -> claim restores 10/10!
  interactWithWidget(bookState, { cardId: "036", action: "primary", targetCardId: "033" }, { now, ownedCardIds: owned });
  const doneTime = Number(bookState.widgets!["036"].custom!.repairUntil) + 1000;
  const claim = interactWithWidget(bookState, { cardId: "036", action: "repair_claim" }, { now: doneTime, ownedCardIds: owned });
  assert.match(claim.statusText, /10\/10/);
  assert.equal(bookState.consumables!["033"].remaining, 10);
  assert.equal(isLockedByRepairShop(bookState, "033"), false);
});

test("14170 汽油 fueling 091 模型王 triggers hidden canon Easter Egg (+200 journey progress & consumes 1 copy while keeping dex)", () => {
  const now = 30_000_000;
  const bookState: WidgetEngineBookState = {
    deck: ["091"],
  };
  assert.throws(
    () => interactWithWidget(bookState, { cardId: "091", action: "primary" }, { now, ownedCardIds: new Set(["091"]), collection: {} }),
    /缺少合适燃料/,
  );

  const res = interactWithWidget(
    bookState,
    { cardId: "091", action: "primary" },
    { now, ownedCardIds: new Set(["091", "14170"]), collection: { "14170|normal": 2 } },
  );
  assert.equal(res.eventProgressDelta, 200);
  assert.deepEqual(res.collectionDelta, [{ cardId: "14170", variant: "normal", delta: -1 }]);
  assert.ok(bookState.catalogUnlocked?.includes("14170"));
});

test("growth/affix consumables (032/033/066/067) reject E-H plain cards", () => {
  const now = 40_000_000;
  const bookState: WidgetEngineBookState = { deck: ["032", "033", "066", "067"] };
  const owned = new Set(["032", "033", "066", "067", "163", "21449"]);
  for (const cid of ["032", "033", "066", "067"]) {
    assert.throws(
      () => useConsumableCard(bookState, { cardId: cid, targetCardId: "163" }, { now, ownedCardIds: owned }),
      (err: { code?: string }) => err.code === "INVALID_TARGET",
    );
  }
});

test("066 瘦身药 uses one bottle copy per unique permanent target, normal before alt, and preserves extras", () => {
  assert.equal(BOOK_MAX_CARDS, 24);
  assert.equal(BOOK_MAX_PAGES, 14);
  assert.equal(SLIMMING_POTION_ID, "066");
  assert.equal(MAX_SLIMMING_USES, 3);
  assert.equal(maxConsumableCharges("066", 99), 1);

  const now = 50_000_000;
  const bookState: WidgetEngineBookState = {
    deck: ["066", "049", "050", "051"],
    consumables: { "066": { remaining: 0, max: 5, lockedByRepair: true } },
    activeOverlays: [],
  };
  const owned = new Set(["066", "049", "050", "051"]);
  const alts = new Set(["066"]);
  const collection: Record<string, number> = {
    "066|normal": 2,
    "066|alt": 2,
    "049|normal": 1,
    "050|normal": 1,
    "051|normal": 1,
  };
  const applyDelta = (result: ReturnType<typeof useConsumableCard>) => {
    for (const change of result.collectionDelta) {
      const key = `${change.cardId}|${change.variant}`;
      collection[key] = (collection[key] || 0) + change.delta;
    }
  };

  const initialStock = ensureConsumableStock(bookState, "066", { capacityBonus: 99 });
  assert.equal(initialStock?.max, 5, "imported 066 capacity is preserved");
  assert.equal(initialStock?.remaining, 0, "imported 066 balance is preserved");
  assert.equal(initialStock?.lockedByRepair, false);

  const first = useConsumableCard(
    bookState,
    { cardId: "066", targetCardId: "049" },
    { now, ownedCardIds: owned, altCardIds: alts, collection },
  );
  assert.deepEqual(first.collectionDelta, [{ cardId: "066", variant: "normal", delta: -1 }]);
  assert.equal(first.remaining, 0, "new 066 grants do not rewrite the imported charge balance");
  assert.equal(first.depleted, false);
  assert.equal(bookState.activeOverlays?.[0].expiresAt, undefined);
  applyDelta(first);

  // A fresh request consumes the next physical copy while retaining the
  // imported generic balance.
  const second = useConsumableCard(
    bookState,
    { cardId: "066", targetCardId: "050" },
    { now, ownedCardIds: owned, altCardIds: alts, collection },
  );
  assert.deepEqual(second.collectionDelta, [{ cardId: "066", variant: "normal", delta: -1 }]);
  assert.equal(second.remaining, 0);
  assert.equal(second.depleted, false);
  applyDelta(second);

  const third = useConsumableCard(
    bookState,
    { cardId: "066", targetCardId: "051" },
    { now, ownedCardIds: owned, altCardIds: alts, collection },
  );
  assert.deepEqual(third.collectionDelta, [{ cardId: "066", variant: "alt", delta: -1 }]);
  assert.equal(third.remaining, 0, "the imported charge balance stays untouched");
  assert.equal(third.depleted, false);
  applyDelta(third);
  assert.equal(collection["066|normal"], 0);
  assert.equal(collection["066|alt"], 1);
  assert.ok(bookState.deck?.includes("066"), "the extra alt bottle remains usable inventory");
  assert.deepEqual(slimmingTargets(bookState.activeOverlays, now), ["049", "050", "051"]);
  assert.ok(bookState.catalogUnlocked?.includes("066"));

  // A fourth target and a duplicate target both fail without consuming the extra bottle.
  assert.throws(
    () => useConsumableCard(bookState, { cardId: "066", targetCardId: "052" }, {
      now,
      ownedCardIds: new Set([...owned, "052"]),
      altCardIds: alts,
      collection,
    }),
    (error: { code?: string }) => error.code === "SLIMMING_TARGET_LIMIT",
  );
  assert.throws(
    () => useConsumableCard(bookState, { cardId: "066", targetCardId: "049" }, { now, ownedCardIds: owned, altCardIds: alts, collection }),
    (error: { code?: string }) => error.code === "SLIMMING_TARGET_DUPLICATE",
  );

  const lastBottleState: WidgetEngineBookState = {
    deck: ["066", "049"],
    consumables: { "066": { remaining: 1, max: 1, lockedByRepair: false } },
    activeOverlays: [],
  };
  const last = useConsumableCard(lastBottleState, { cardId: "066", targetCardId: "049" }, {
    now,
    ownedCardIds: new Set(["066", "049"]),
    collection: { "066|normal": 1, "049|normal": 1 },
  });
  assert.equal(last.depleted, true);
  assert.deepEqual(last.collectionDelta, [{ cardId: "066", variant: "normal", delta: -1 }]);
  assert.equal(lastBottleState.deck?.includes("066"), false);
});

test("066 normalization preserves legacy timed overlays and imported permanent grants", () => {
  const now = 60_000_000;
  const slimmingOverlay = (targetCardId: string, expiresAt?: number) => ({
    id: `slim-${targetCardId}-${expiresAt ?? "permanent"}`,
    cardId: "066",
    kind: "slim_zero_page" as const,
    label: `瘦身 -1 页 · ${targetCardId}`,
    detail: "永久少占 1 页",
    accent: "leaf" as const,
    targetCardId,
    ...(expiresAt === undefined ? {} : { expiresAt }),
  });
  const overlays = [
    slimmingOverlay("049", now + 100),
    slimmingOverlay("050", now - 1),
    slimmingOverlay("051"),
    slimmingOverlay("052", now + 100),
    slimmingOverlay("053", now + 100),
    slimmingOverlay("054", now + 100),
    slimmingOverlay("051", now + 100),
    {
      id: "cookie-049",
      cardId: "033",
      kind: "cookie_max_affix" as const,
      label: "饼干满阶",
      detail: "非瘦身 overlay 原样保留",
      accent: "pink" as const,
      targetCardId: "049",
      expiresAt: now - 1,
    },
  ];

  const normalized = normalizeSlimmingOverlays(overlays, now);
  assert.deepEqual(legacySlimmingTargets(normalized, now), ["049", "052", "053", "054", "051"]);
  assert.deepEqual(permanentSlimmingTargets(normalized), ["051"]);
  assert.deepEqual(slimmingTargets(normalized, now), ["049", "052", "053", "054", "051"]);
  assert.equal(normalized.filter((overlay) => overlay.kind === "slim_zero_page").length, 7);
  assert.equal(normalized.find((overlay) => overlay.id === `slim-049-${now + 100}`)?.expiresAt, now + 100);
  assert.equal(normalized.find((overlay) => overlay.id === `slim-050-${now - 1}`)?.expiresAt, now - 1);
  assert.ok(normalized.some((overlay) => overlay.kind === "cookie_max_affix"));
  assert.deepEqual(slimmingTargets(overlays, now), ["049", "052", "053", "054", "051"]);
});

test("066 legacy active slots block new grants only while active, and expiry does not burn the permanent quota", () => {
  const now = 70_000_000;
  const timed = (id: string, expiresAt: number) => ({
    id: `legacy-slim-${id}`,
    cardId: "066",
    kind: "slim_zero_page" as const,
    label: `瘦身 0 页 · ${id}`,
    detail: "旧版限时零页",
    accent: "leaf" as const,
    targetCardId: id,
    expiresAt,
  });
  const state: WidgetEngineBookState = {
    deck: ["066", "049", "050", "051", "052"],
    consumables: { "066": { remaining: 2, max: 5, lockedByRepair: true } },
    activeOverlays: [timed("049", now + 100), timed("050", now + 100), timed("051", now + 100)],
  };
  const collection: Record<string, number> = { "066|normal": 2, "066|alt": 0 };
  const owned = new Set(["066", "049", "050", "051", "052"]);

  assert.throws(
    () => useConsumableCard(state, { cardId: "066", targetCardId: "052" }, { now, ownedCardIds: owned, collection }),
    (error: { code?: string }) => error.code === "SLIMMING_TARGET_LIMIT",
  );
  assert.equal(state.consumables?.["066"]?.remaining, 2);

  const grant = useConsumableCard(state, { cardId: "066", targetCardId: "052" }, {
    now: now + 101,
    ownedCardIds: owned,
    collection,
  });
  assert.deepEqual(grant.collectionDelta, [{ cardId: "066", variant: "normal", delta: -1 }]);
  assert.equal(permanentSlimmingTargets(state.activeOverlays).length, 1);
  assert.deepEqual(legacySlimmingTargets(state.activeOverlays, now + 101), []);
  assert.equal(state.activeOverlays?.find((overlay) => overlay.targetCardId === "049")?.expiresAt, now + 100);
  assert.equal(state.consumables?.["066"]?.remaining, 2);
  assert.equal(state.consumables?.["066"]?.lockedByRepair, false);
});
