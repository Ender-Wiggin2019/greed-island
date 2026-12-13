import test from "node:test";
import assert from "node:assert/strict";
import {
  CONSUMABLE_CARD_IDS,
  ensureConsumableStock,
  isLockedByRepairShop,
  onConsumableCardDrawn,
  useConsumableCard,
} from "./consumables.ts";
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
