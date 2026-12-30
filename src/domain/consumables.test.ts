import test from "node:test";
import assert from "node:assert/strict";
import {
  CONSUMABLE_CARD_IDS,
  computeRepairDurationMs,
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
  isCopyBackedConsumable,
  legacySlimmingTargets,
  MAX_SLIMMING_USES,
  normalizeSlimmingOverlays,
  permanentSlimmingTargets,
  PHEROMONE_CARD_ID,
  PHEROMONE_PACKS_PER_BOTTLE,
  SLIMMING_POTION_ID,
  slimmingTargets,
} from "./book-limits.ts";
import { interactWithWidget } from "./widgets-engine.ts";
import type { WidgetEngineBookState } from "./widgets-engine.ts";

test("legacy egg cardExp remains usable by 065 and 092, with 092 reporting its rounded cell push", () => {
  const now = 30_000_000;
  const owned = new Set(["065", "092", "037"]);
  const collection = { "065|normal": 1, "092|normal": 1, "037|normal": 1 };
  const state065: WidgetEngineBookState = {
    deck: ["065", "037"],
    cardExp: { "037": 5 },
    widgets: {
      "037": { cardId: "037", progress: 0, hatched: false, accrualAt: now, cooldownUntil: 0 },
    },
    consumables: { "065": { remaining: 3, max: 3 } },
  };

  const spring = useConsumableCard(
    state065,
    { cardId: "065" },
    { now, ownedCardIds: owned, activeCardIds: new Set(["065", "037"]), collection, effectiveLevel: 2 },
  );
  assert.equal(state065.widgets!["037"].progress, 5.96);
  assert.equal(spring.remaining, 2);

  const state092: WidgetEngineBookState = {
    deck: ["092", "037"],
    cardExp: { "037": 5 },
    widgets: {
      "037": { cardId: "037", progress: 0, hatched: false, accrualAt: now, cooldownUntil: 0 },
    },
    consumables: { "092": { remaining: 10, max: 10 } },
  };
  const ticket = useConsumableCard(
    state092,
    { cardId: "092", targetCardId: "037" },
    { now, ownedCardIds: owned, activeCardIds: new Set(["092", "037"]), collection, effectiveLevel: 1 },
  );
  assert.equal(state092.widgets!["037"].progress, 12);
  assert.equal(ticket.remaining, 9);
  assert.match(ticket.statusText, /奇蛋孵化进度快进 \+7\/24 格/);
  state092.widgets!["037"].progress = 23.52;
  const last = useConsumableCard(
    state092,
    { cardId: "092", targetCardId: "037" },
    { now, ownedCardIds: owned, activeCardIds: new Set(["092", "037"]), collection, effectiveLevel: 1 },
  );
  assert.equal(state092.widgets!["037"].progress, 24);
  assert.equal(state092.widgets!["037"].hatched, false);
  assert.match(last.statusText, /奇蛋孵化进度快进 \+0\.48\/24 格/);
});

test("all 11 consumable cards decrement on use, keep the card at 0/max for 036 recovery, and refill on duplicate draw", () => {
  assert.equal(CONSUMABLE_CARD_IDS.length, 11);
  const now = 10_000_000;
  const bookState: WidgetEngineBookState = {
    deck: ["022", "032", "036", "049"],
    activePresetId: "preset_1",
    presets: {
      preset_1: { id: "preset_1", name: "配置 1", deck: ["022", "032", "036", "049"] },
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

  const collection: Record<string, number> = { "032|normal": 1, "032|alt": 1, "036|normal": 1, "049|normal": 1, "022|normal": 1 };
  const owned = new Set(["022", "032", "036", "049"]);
  const alts = new Set(["032"]);

  // Use 4 times -> 1 remaining, 049 gains +4 copies (Lv.1 -> Lv.3!)
  for (let i = 0; i < 4; i += 1) {
    const res = useConsumableCard(bookState, { cardId: "032", targetCardId: "049" }, { now, ownedCardIds: owned, altCardIds: alts, collection });
    assert.equal(res.depleted, false);
    assert.equal(res.remaining, 4 - i);
  }
  assert.equal(bookState.cardExp!["049"], 8);

  // Use 5th (last) candy -> empty (0/5), card stays in collection & deck (never vanishes!) so 036 can recover it
  const lastRes = useConsumableCard(bookState, { cardId: "032", targetCardId: "049" }, { now, ownedCardIds: owned, altCardIds: alts, collection });
  assert.equal(lastRes.depleted, true);
  assert.equal(lastRes.remaining, 0);
  assert.equal(bookState.deck!.includes("032"), true);
  assert.equal(bookState.presets!.preset_1.deck.includes("032"), true);
  assert.equal(bookState.presets!.preset_2.deck.includes("032"), true);
  assert.ok(bookState.catalogUnlocked!.includes("032"));
  assert.ok(bookState.catalogAltUnlocked!.includes("032"));
  assert.deepEqual(lastRes.collectionDelta, []);

  // Empty 0/5 consumable cannot be used until recovered, and CAN be locked into 036 Repair Shop!
  assert.throws(
    () => useConsumableCard(bookState, { cardId: "032", targetCardId: "049" }, { now, ownedCardIds: owned, altCardIds: alts, collection }),
    (err: { code?: string }) => err.code === "CONSUMABLE_DEPLETED",
  );
  const repair = interactWithWidget(bookState, { cardId: "036", action: "primary", targetCardId: "032" }, { now, ownedCardIds: owned });
  assert.equal(repair.ok, true);
  assert.equal(bookState.widgets!["036"].custom!.repairDurationMs, 5 * 3_600_000);
  const claimed = interactWithWidget(
    bookState,
    { cardId: "036", action: "repair_claim" },
    { now: Number(bookState.widgets!["036"].custom!.repairUntil) + 1000, ownedCardIds: owned },
  );
  assert.equal(claimed.ok, true);
  assert.equal(bookState.consumables!["032"].remaining, 5);

  // Re-drawing 032 when depleted also refills stock back to 5/5 immediately
  bookState.consumables!["032"].remaining = 0;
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

test("066 瘦身药 writes native 【扩容】 sub-affix (A->S->SS), scales quota 3..9 & bottle 1..3, and recovers in 036", () => {
  assert.equal(BOOK_MAX_CARDS, 114);
  assert.equal(BOOK_MAX_PAGES, 114);
  assert.equal(SLIMMING_POTION_ID, "066");
  assert.equal(MAX_SLIMMING_USES, 3);
  assert.equal(maxConsumableCharges("066", 99, 1), 1);
  assert.equal(maxConsumableCharges("066", 99, 5), 2);
  assert.equal(maxConsumableCharges("066", 99, 7), 3);

  const now = 50_000_000;
  const bookState: WidgetEngineBookState = {
    deck: ["066", "036", "049", "050", "051"],
    consumables: { "066": { remaining: 5, max: 5, lockedByRepair: false } },
    activeOverlays: [],
  };
  const owned = new Set(["066", "036", "049", "050", "051"]);
  const alts = new Set(["066"]);
  const collection: Record<string, number> = {
    "066|normal": 1,
    "036|normal": 1,
    "049|normal": 1,
    "050|normal": 1,
    "051|normal": 1,
  };

  // Legacy 5/5 stock normalizes cleanly to 1/1 bottle at Lv.1
  const initialStock = ensureConsumableStock(bookState, "066", { capacityBonus: 99, level: 1 });
  assert.equal(initialStock?.max, 1);
  assert.equal(initialStock?.remaining, 1);

  // Use 1st bottle -> writes native 【扩容 A】 onto 049 (zero overlay, zero card deletion!)
  const first = useConsumableCard(
    bookState,
    { cardId: "066", targetCardId: "049" },
    { now, ownedCardIds: owned, altCardIds: alts, collection },
  );
  assert.deepEqual(first.collectionDelta, []);
  assert.equal(first.remaining, 0);
  assert.equal(first.depleted, true);
  assert.equal(bookState.deck?.includes("066"), true);
  assert.equal(bookState.v5Affixes?.["049"]?.unlocked.find((a) => a.id === "expand")?.rank, "A");
  assert.ok(bookState.v5Affixes?.["049"]?.equipped.includes("expand"));

  // Cannot use empty bottle before recovering in 036 or redrawing
  assert.throws(
    () => useConsumableCard(bookState, { cardId: "066", targetCardId: "050" }, { now, ownedCardIds: owned, altCardIds: alts, collection }),
    (error: { code?: string }) => error.code === "CONSUMABLE_DEPLETED",
  );

  // Recover empty 066 in 036 Repair Shop -> takes 16h!
  const startRepair = interactWithWidget(bookState, { cardId: "036", action: "primary", targetCardId: "066" }, { now, ownedCardIds: owned });
  assert.equal(startRepair.ok, true);
  assert.equal(bookState.widgets?.["036"]?.custom?.repairDurationMs, 16 * 3_600_000);
  const doneAt = Number(bookState.widgets!["036"].custom!.repairUntil) + 1000;
  interactWithWidget(bookState, { cardId: "036", action: "repair_claim" }, { now: doneAt, ownedCardIds: owned });
  assert.equal(bookState.consumables?.["066"]?.remaining, 1);

  // Use 2nd bottle, refill via duplicate pull, use 3rd bottle -> hits Lv.1 3/3 quota
  const second = useConsumableCard(bookState, { cardId: "066", targetCardId: "050" }, { now: doneAt, ownedCardIds: owned, altCardIds: alts, collection });
  assert.equal(second.remaining, 0);
  onConsumableCardDrawn(bookState, "066");
  assert.equal(bookState.consumables?.["066"]?.remaining, 1);

  const third = useConsumableCard(bookState, { cardId: "066", targetCardId: "051" }, { now: doneAt, ownedCardIds: owned, altCardIds: alts, collection });
  assert.equal(third.remaining, 0);
  assert.deepEqual(bookState.slimmingAppliedIds, ["049", "050", "051"]);
  assert.ok(bookState.catalogUnlocked?.includes("066"));

  // At Lv.1 quota 3/3, 4th new target is blocked until 066 levels up; already-A target is also blocked at Lv.1
  onConsumableCardDrawn(bookState, "066");
  assert.throws(
    () => useConsumableCard(bookState, { cardId: "066", targetCardId: "052" }, {
      now: doneAt,
      ownedCardIds: new Set([...owned, "052"]),
      altCardIds: alts,
      collection,
    }),
    (error: { code?: string }) => error.code === "SLIMMING_TARGET_LIMIT",
  );
  assert.throws(
    () => useConsumableCard(bookState, { cardId: "066", targetCardId: "049" }, { now: doneAt, ownedCardIds: owned, altCardIds: alts, collection }),
    (error: { code?: string }) => error.code === "SLIMMING_TARGET_DUPLICATE",
  );

  // Leveling 066 to Lv.7 (exp=24) unlocks upgrading 049 from A -> S -> SS AND lifts quota to 9 targets!
  bookState.cardExp = { "066": 24 };
  onConsumableCardDrawn(bookState, "066", { level: 7 });
  assert.equal(bookState.consumables?.["066"]?.max, 3);
  useConsumableCard(bookState, { cardId: "066", targetCardId: "049" }, { now: doneAt, ownedCardIds: owned, altCardIds: alts, collection });
  assert.equal(bookState.v5Affixes?.["049"]?.unlocked.find((a) => a.id === "expand")?.rank, "S");
  useConsumableCard(bookState, { cardId: "066", targetCardId: "049" }, { now: doneAt, ownedCardIds: owned, altCardIds: alts, collection });
  assert.equal(bookState.v5Affixes?.["049"]?.unlocked.find((a) => a.id === "expand")?.rank, "SS");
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

test("066 native quota counts legacy permanent grants and allows slot-full replacement without losing unlocked affixes", () => {
  const now = 70_000_000;
  const perm = (id: string) => ({
    id: `legacy-slim-${id}`,
    cardId: "066",
    kind: "slim_zero_page" as const,
    label: `瘦身 -1 页 · ${id}`,
    detail: "永久少占 1 页",
    accent: "leaf" as const,
    targetCardId: id,
  });
  const state: WidgetEngineBookState = {
    deck: ["066", "049", "050", "051", "052"],
    consumables: { "066": { remaining: 1, max: 1, lockedByRepair: false } },
    activeOverlays: [perm("049"), perm("050"), perm("051")],
  };
  const collection: Record<string, number> = { "066|normal": 1, "066|alt": 0 };
  const owned = new Set(["066", "049", "050", "051", "052"]);

  // 3 legacy permanent grants fill Lv.1's 3-target quota
  assert.throws(
    () => useConsumableCard(state, { cardId: "066", targetCardId: "052" }, { now, ownedCardIds: owned, collection }),
    (error: { code?: string }) => error.code === "SLIMMING_TARGET_LIMIT",
  );
  assert.equal(state.consumables?.["066"]?.remaining, 1);

  // Leveling 066 to Lv.2 (quota = 4) lets 052 receive native 【扩容 A】 even with a full affix slot (replaces chosen slot while preserving unlocked list!)
  state.cardExp = { "066": 2 };
  state.v5Affixes = {
    "052": { unlocked: [{ id: "haste", rank: "S" }], equipped: ["haste"] },
  };
  const grant = useConsumableCard(state, { cardId: "066", targetCardId: "052", replaceSlotIndex: 0 }, {
    now,
    ownedCardIds: owned,
    collection,
  });
  assert.deepEqual(grant.collectionDelta, []);
  assert.deepEqual(state.v5Affixes["052"].equipped, ["expand"]);
  assert.ok(state.v5Affixes["052"].unlocked.some((a) => a.id === "haste" && a.rank === "S"));
  assert.ok(state.v5Affixes["052"].unlocked.some((a) => a.id === "expand" && a.rank === "A"));
  assert.equal(state.consumables?.["066"]?.remaining, 0);
});

test("071 费洛蒙剂 is a recoverable 1-bottle potion (24h in 036) and 036 repair durations scale strictly by ability power", () => {
  assert.equal(PHEROMONE_CARD_ID, "071");
  assert.equal(PHEROMONE_PACKS_PER_BOTTLE, 1);
  assert.equal(isCopyBackedConsumable("071"), true);
  assert.equal(maxConsumableCharges("071", 99), 1);

  // Power-tiered recovery duration ordering (at 0/max empty bottle, speed 1x):
  // 071 (24h) > 066 (16h) > 092 (14h) > 065 (12h) > 033 (10h) > 068 (8h) > 064 (7h) > 070 (6h) > 032 (5h)
  const d071 = computeRepairDurationMs("071", 0, 1, 1);
  const d066 = computeRepairDurationMs("066", 0, 1, 1);
  const d092 = computeRepairDurationMs("092", 0, 10, 1);
  const d065 = computeRepairDurationMs("065", 0, 3, 1);
  const d033 = computeRepairDurationMs("033", 0, 10, 1);
  const d068 = computeRepairDurationMs("068", 0, 5, 1);
  const d064 = computeRepairDurationMs("064", 0, 5, 1);
  const d070 = computeRepairDurationMs("070", 0, 5, 1);
  const d032 = computeRepairDurationMs("032", 0, 5, 1);
  assert.equal(d071, 24 * 3_600_000);
  assert.equal(d066, 16 * 3_600_000);
  assert.ok(d071 > d066 && d066 > d092 && d092 > d065 && d065 > d033 && d033 > d068 && d068 > d064 && d064 > d070 && d070 > d032);
  // Partial missing is shorter than empty, while still respecting a non-trivial floor (>= 2h)
  const d032Partial = computeRepairDurationMs("032", 4, 5, 1);
  assert.ok(d032Partial >= 2 * 3_600_000 && d032Partial < d032);

  const now = 70_000_000;
  const bookState: WidgetEngineBookState = {
    deck: ["071", "036"],
    consumables: { "071": { remaining: 1, max: 1, lockedByRepair: false } },
    widgets: {},
    activeOverlays: [],
  };
  const collection: Record<string, number> = { "071|normal": 1, "036|normal": 1 };
  const owned = new Set(["071", "036"]);

  // Spray 1 bottle -> grants +1 pack charge, drops to 0/1 empty bottle, card stays in deck & collection!
  const used = useConsumableCard(bookState, { cardId: "071" }, { now, ownedCardIds: owned, collection });
  assert.deepEqual(used.collectionDelta, []);
  assert.equal(used.remaining, 0);
  assert.equal(used.depleted, true);
  assert.equal(bookState.deck?.includes("071"), true);
  assert.equal(bookState.activeOverlays?.find((o) => o.kind === "pheromone_extra_draw")?.chargesLeft, 1);

  // Empty 071 can be sent to 036 Repair Shop for a 24h recovery, locked during repair, and restored to 1/1!
  const started = interactWithWidget(bookState, { cardId: "036", action: "primary", targetCardId: "071" }, { now, ownedCardIds: owned });
  assert.equal(started.ok, true);
  assert.equal(isLockedByRepairShop(bookState, "071"), true);
  assert.equal(bookState.widgets!["036"].custom!.repairDurationMs, 24 * 3_600_000);
  assert.throws(
    () => useConsumableCard(bookState, { cardId: "071" }, { now: now + 60_000, ownedCardIds: owned, collection }),
    (err: { code?: string }) => err.code === "CONSUMABLE_LOCKED_REPAIR",
  );
  const claim = interactWithWidget(
    bookState,
    { cardId: "036", action: "repair_claim" },
    { now: now + 24 * 3_600_000 + 1000, ownedCardIds: owned },
  );
  assert.equal(claim.ok, true);
  assert.equal(bookState.consumables!["071"].remaining, 1);
  assert.equal(isLockedByRepairShop(bookState, "071"), false);
});

test("033 荷尔蒙饼干 rejects a target with no equipped sub-affix before consuming stock", () => {
  const now = 80_000_000;
  const state: WidgetEngineBookState = {
    deck: ["033", "022"],
    consumables: { "033": { remaining: 1, max: 10, lockedByRepair: false } },
    widgets: {},
    activeOverlays: [],
    v5Affixes: { "022": { unlocked: [], equipped: [] } },
  };
  const owned = new Set(["033", "022"]);

  assert.throws(
    () => useConsumableCard(state, { cardId: "033", targetCardId: "022" }, { now, ownedCardIds: owned }),
    (error: { code?: string }) => error.code === "INVALID_AFFIX_TARGET",
  );
  assert.equal(state.consumables!["033"].remaining, 1);
  assert.deepEqual(state.activeOverlays, []);

  state.v5Affixes!["022"] = { unlocked: [{ id: "amplify", rank: "A" }], equipped: ["amplify"] };
  const used = useConsumableCard(state, { cardId: "033", targetCardId: "022" }, { now, ownedCardIds: owned });
  assert.equal(used.remaining, 0);
  const cookieOverlay = state.activeOverlays?.[0] as { targetCardId?: string; kind?: string } | undefined;
  assert.equal(cookieOverlay?.targetCardId, "022");
  assert.equal(cookieOverlay?.kind, "cookie_max_affix");

  const allSs = structuredClone(state);
  allSs.consumables!["033"].remaining = 1;
  allSs.activeOverlays = [];
  allSs.v5Affixes!["022"] = { unlocked: [{ id: "amplify", rank: "SS" }], equipped: ["amplify"] };
  assert.throws(
    () => useConsumableCard(allSs, { cardId: "033", targetCardId: "022" }, { now, ownedCardIds: owned }),
    (error: { code?: string }) => error.code === "INVALID_AFFIX_TARGET",
  );
  assert.equal(allSs.consumables!["033"].remaining, 1);
});
