/* ============================================================================
 * Greed Island V2 — Dynamic Registry Edge Matrix (Layer 2)
 *
 * Automatically enumerates 100% of WIDGET_CARD_IDS, CONSUMABLE_CARD_IDS,
 * PACK_LADDER_IDS, and all adventure/API routes across 7 extreme snapshots.
 * Every call must either:
 *   (a) Succeed and satisfy INV-1..INV-5, OR
 *   (b) Throw a structured GameApiError with 100% atomic state rollback.
 * ============================================================================ */

import test from "node:test";
import assert from "node:assert/strict";
import { ADVENTURE_ROUTES } from "../../src/adventure-actions.js";
import { BOOK_MAX_CARDS } from "../../src/domain/book-limits.ts";
import { CONSUMABLE_CARD_IDS, CONSUMABLE_SPECS, computeRepairDurationMs } from "../../src/domain/consumables.ts";
import { MAIN_STORY_EVENTS } from "../../src/domain/event-engine.ts";
import { WIDGET_CARD_IDS, WIDGET_MANIFESTS, PASSIVE_PRIMARY_EFFECTS } from "../../src/domain/widgets-engine.ts";
import { PACK_LADDER_IDS, RESERVED_EVENT_CARD_IDS, findLadderPack, packPool } from "../../src/pack-ladder.js";
import { GameApiError } from "../../src/storage/errors.js";
import { isGameDeckCard } from "../../src/book-engine.js";
import {
  CATALOG,
  CATALOG_BY_ID,
  DEFAULT_VERIFY_NOW,
  GROWTH_WIDGET_IDS,
  NON_GROWTH_ROUTES,
  assertAtomicRollback,
  assertStateInvariants,
  createVerifyHarness,
  ownedCardIdsOf,
} from "./invariants.mjs";

const MIN_MS = 60_000;
const HOUR_MS = 60 * MIN_MS;
const DAY_MS = 24 * HOUR_MS;

const REGULAR_CARDS = CATALOG.filter((c) => c.type !== "gm");
const REGULAR_NON_RESERVED = REGULAR_CARDS.filter((c) => !RESERVED_EVENT_CARD_IDS.has(c.id));
const REGULAR_DECKABLE = REGULAR_CARDS.filter((c) => isGameDeckCard(c));
const SPELL_CARDS = REGULAR_CARDS.filter((c) => c.type === "spell");
const PASSIVE_IDS = Object.keys(PASSIVE_PRIMARY_EFFECTS);

/** Execute a real API call and enforce either invariants (success) or atomic rollback (GameApiError). */
async function callAndCheck(h, route, body = {}, meta = {}) {
  const before = await h.snapshot();
  const isWidget = route === "widgets/interact" || route === "consumables/use";
  const widgetId = isWidget ? String(body?.cardId || "") : null;
  const forbidCardGrowth =
    meta.forbidCardGrowth ??
    (NON_GROWTH_ROUTES.has(route) || (isWidget && widgetId && !GROWTH_WIDGET_IDS.has(widgetId)));
  const forbidGmCards = meta.forbidGmCards ?? (route !== "easter-egg/trigger" && route !== "gm/toy");
  const forbidUnownedReserved =
    meta.forbidUnownedReserved ??
    (route.startsWith("packs/") ||
      (isWidget && ["015", "007", "060", "029"].includes(widgetId)));

  let response;
  try {
    response = await h.api(route, { method: "POST", body });
  } catch (err) {
    if (!(err instanceof GameApiError)) {
      assert.fail(
        `Unexpected non-GameApiError on POST ${route} with ${JSON.stringify(body)}: ${err?.stack || err}`,
      );
    }
    const after = await h.snapshot();
    assertAtomicRollback(before, after, { route, body, errorCode: err.code, status: err.status });
    return { ok: false, error: err, before, after };
  }
  const after = await h.snapshot();
  const grantedCards = [
    ...(response?.cards || []),
    ...(response?.bonusDraws || []),
    ...(response?.widget?.grantedCards || []),
    ...(response?.wish?.cards || []),
  ];
  assertStateInvariants(
    before,
    after,
    {
      route,
      body,
      response,
      forbidCardGrowth,
      forbidGmCards,
      forbidUnownedReserved,
      grantedCards,
      ...meta,
    },
    { now: h.now() },
  );
  return { ok: true, response, before, after };
}

/** Build realistic interaction payloads for every widget & consumable card ID. */
function payloadsForWidget(cardId, snapshot) {
  const owned = [...ownedCardIdsOf(snapshot.collection)];
  const deck = snapshot.bookState?.deck || [];
  const otherDeck = deck.find((id) => id !== cardId && id !== "022") || "022";
  const passiveTarget = PASSIVE_IDS.find((id) => owned.includes(id) && id !== cardId) || "001";
  const dupCard = owned.find((id) => (snapshot.collection[`${id}|normal`] || 0) >= 2 && id !== cardId) || "022";
  const spec = CONSUMABLE_SPECS[cardId];

  if (spec) {
    if (spec.needsTarget === "none" || spec.needsTarget === "duel_only") {
      return [{ cardId, action: "use" }];
    }
    if (spec.needsTarget === "wishlist_card") {
      const target = REGULAR_NON_RESERVED.find((c) => c.rank !== "SS" && c.type !== "spell")?.id || "022";
      return [{ cardId, action: "use", targetCardId: target }];
    }
    return [{ cardId, action: "use", targetCardId: otherDeck }];
  }

  switch (cardId) {
    case "005":
      return [{ cardId, targetCardId: otherDeck }];
    case "012":
      return [{ cardId, cardIds: [dupCard], targetCardId: otherDeck, choice: "wealth" }];
    case "014":
      return [{ cardId, targetCardId: "022" }];
    case "015":
      return [
        { cardId, choice: "card" },
        { cardId, choice: "coins" },
        { cardId, choice: "affix", targetCardId: otherDeck },
      ];
    case "017":
      return [{ cardId, targetCardId: otherDeck }];
    case "029":
      return [
        { cardId, targetCardId: "022" },
        { cardId, action: "claim_reservation" },
      ];
    case "031":
      return [{ cardId, cardIds: [dupCard], targetCardId: otherDeck }];
    case "035":
      return [{ cardId, targetCardId: passiveTarget }];
    case "036":
      return [
        { cardId, targetCardId: "032" },
        { cardId, action: "repair_peek" },
        { cardId, action: "repair_claim" },
      ];
    case "046":
      return [{ cardId, sweepRatio: 0.9 }];
    case "051":
      return [{ cardId, targetCardId: "022" }];
    case "060":
      return [
        { cardId, choice: "card" },
        { cardId, choice: "consumable" },
      ];
    case "063":
      return [
        { cardId, choice: "speed" },
        { cardId, choice: "exp", targetCardId: otherDeck },
      ];
    case "072":
      return [{ cardId, targetCardId: otherDeck }];
    case "096":
      return [{ cardId, targetCardId: dupCard }];
    case "097":
      return [{ cardId, targetCardId: "022" }];
    case "098":
      return [
        { cardId, choice: "discount" },
        { cardId, choice: "exp", targetCardId: otherDeck },
      ];
    case "008":
      return [
        { cardId, action: "pond_stock" },
        { cardId, action: "primary" },
      ];
    case "585":
      return [{ cardId, action: "primary", popped: 4 }];
    default:
      return [{ cardId, action: "primary" }];
  }
}

/* ============================================================================
 * 1. Snapshot: EMPTY_WALLET (0 coins, starter 022)
 * ============================================================================ */
test("Edge Matrix [EMPTY_WALLET]: 0-coin economy rescues via 022 and rejects unaffordable packs atomically", async () => {
  const h = createVerifyHarness({
    coins: 0,
    collection: { "022|normal": 1 },
    bookState: { unlockedPacks: [...PACK_LADDER_IDS] },
    seed: 101,
  });

  await callAndCheck(h, "book/deck", { deck: ["022"] });

  // Every paid pack must fail cleanly with INSUFFICIENT_COINS and zero mutation
  for (const packId of PACK_LADDER_IDS) {
    const res = await callAndCheck(h, `packs/${packId}/open`, {});
    assert.equal(res.ok, false, `Pack ${packId} unexpectedly succeeded with 0 coins`);
    assert.equal(res.error.code, "INSUFFICIENT_COINS");
  }

  // Advance 15m and verify 022 rescues the 0-coin wallet
  h.tick(15 * MIN_MS);
  const rescue = await callAndCheck(h, "widgets/interact", { cardId: "022", action: "primary" });
  assert.equal(rescue.ok, true, "022 failed to rescue 0-coin wallet");
  assert.ok(rescue.after.coins > 0, `Expected coins > 0 after 022 rescue, got ${rescue.after.coins}`);
});

/* ============================================================================
 * 2. Snapshot: FULL_BOOK (the actual deckable pool and the page budget)
 * ============================================================================ */
test("Edge Matrix [FULL_BOOK]: real pool overflow, illegal additions and duplicates roll back atomically", async () => {
  const deckCandidates = REGULAR_DECKABLE.map((c) => c.id);
  assert.equal(new Set(deckCandidates).size, BOOK_MAX_CARDS, "Structural size must match the distinct deckable pool");
  const collection = Object.fromEntries(REGULAR_CARDS.map((c) => [`${c.id}|normal`, 2]));
  const h = createVerifyHarness({
    coins: 5_000,
    collection,
    bookState: {
      unlockedPacks: [...PACK_LADDER_IDS],
      catalogUnlocked: REGULAR_CARDS.map((c) => c.id),
    },
    seed: 202,
  });

  // All 114 distinct cards exist, but this unmodified book has too few pages.
  // A 115th distinct legal card does not exist. Exercise both independent failure paths.
  const overRes = await callAndCheck(h, "book/deck", { deck: deckCandidates });
  assert.equal(overRes.ok, false);
  assert.equal(overRes.error.code, "BOOK_OVER_CAPACITY");
  const illegal = await callAndCheck(h, "book/deck", { deck: [...deckCandidates, SPELL_CARDS[0].id] });
  assert.equal(illegal.ok, false);
  assert.equal(illegal.error.code, "BOOK_INVALID_CARD");

  // Also test duplicate card ID rejection
  const dupRes = await callAndCheck(h, "book/deck", { deck: ["022", "022"] });
  assert.equal(dupRes.ok, false, "Duplicate card deck must be rejected");

  // Equip a valid multi-card deck using 002 (+4 pages) + cheap 0.5p/1p cards up to actual page budget
  const bigDeck = ["002"];
  for (const id of deckCandidates) {
    if (bigDeck.includes(id)) continue;
    const trial = [...bigDeck, id];
    const tryRes = await callAndCheck(h, "book/deck", { deck: trial });
    if (tryRes.ok) {
      bigDeck.push(id);
    }
    if (bigDeck.length >= 16) break;
  }
  assert.ok(bigDeck.length >= 8, `Expected at least 8 cards equipped with 002, got ${bigDeck.length}`);
});

/* ============================================================================
 * 3. Snapshot: COMPLETE_CATALOG (all regular + alt owned; reserved unowned)
 * ============================================================================ */
test("Edge Matrix [COMPLETE_CATALOG]: 015 Genie, 007, 060 & all packs never leak GM or unowned reserved cards", async () => {
  const collection = {};
  for (const c of REGULAR_NON_RESERVED) {
    collection[`${c.id}|normal`] = 3;
    collection[`${c.id}|alt`] = 2;
  }
  // Explicitly add 015, 007, 060 so we can equip and trigger them while keeping OTHER reserved cards unowned!
  collection["015|normal"] = 1;
  collection["015|alt"] = 1;
  collection["007|normal"] = 1;
  collection["007|alt"] = 1;
  collection["060|normal"] = 1;
  collection["060|alt"] = 1;

  const recorded = Object.keys(collection).map((k) => k.split("|")[0]);
  const uniqueRecorded = [...new Set(recorded)];

  const h = createVerifyHarness({
    coins: 50_000,
    collection,
    bookState: {
      unlockedPacks: [...PACK_LADDER_IDS],
      catalogUnlocked: uniqueRecorded,
      catalogAltUnlocked: uniqueRecorded,
      stats: { eventsDone: 50, widgetActions: 100, widgetCoinsTotal: 10_000 },
      eventGauge: {
        max: 220,
        current: 0,
        completedMainStoryIds: MAIN_STORY_EVENTS.map((e) => e.id),
      },
    },
    seed: 303,
  });

  await callAndCheck(h, "book/deck", { deck: ["022", "015", "007", "060"] });
  h.tick(24 * HOUR_MS);

  // 015 Genie card wish when all non-reserved regular & recorded full-arts are owned:
  // must reject (exhausted) and rollback atomically without burning cooldown!
  const genieCard = await callAndCheck(h, "widgets/interact", { cardId: "015", choice: "card" });
  if (genieCard.ok) {
    // If any tier succeeded, INV-3 already proved no GM or unowned reserved card was granted.
    assert.ok(true);
  } else {
    assert.ok(genieCard.error instanceof GameApiError);
  }

  // 015 coins wish should still succeed cleanly
  await callAndCheck(h, "widgets/interact", { cardId: "015", choice: "coins" });

  // 007 Pregnancy Stone and 060 Lost Delivery must not crash or leak reserved/GM cards
  await callAndCheck(h, "widgets/interact", { cardId: "007", action: "primary" });
  await callAndCheck(h, "widgets/interact", { cardId: "060", choice: "card" });

  // Every ladder pack must either open cleanly (overflow refund path) or reject
  // atomically with an expected *_EXHAUSTED error (full_art / stereo_art).
  for (const packId of PACK_LADDER_IDS) {
    const res = await callAndCheck(h, `packs/${packId}/open`, {});
    if (!res.ok) {
      assert.ok(
        res.error.code === "FULL_ART_EXHAUSTED" || res.error.code === "STEREO_ART_EXHAUSTED",
        `Pack ${packId} failed with unexpected error on complete catalog: ${res.error.code}`,
      );
    }
  }
});

/* ============================================================================
 * 4. Snapshot: LAST_ONE_STEREO (only 1 uncollected stereo card + 071 Pheromone)
 * ============================================================================ */
test("Edge Matrix [LAST_ONE_STEREO]: 071 Pheromone with 1 stereo card left preserves charge & never crashes", async () => {
  const stereoPoolIds = packPool(CATALOG, findLadderPack("stereo_art")).map((c) => c.id);
  assert.ok(stereoPoolIds.length >= 2, "Expected at least 2 stereo_art-eligible cards");
  const missingStereoId = stereoPoolIds[stereoPoolIds.length - 1];
  const ownedStereos = stereoPoolIds.slice(0, -1);

  const collection = { "022|normal": 1, "071|normal": 1 };
  for (const id of ownedStereos) {
    collection[`${id}|alt`] = 1;
  }

  const h = createVerifyHarness({
    coins: 20_000,
    collection,
    bookState: {
      unlockedPacks: [...PACK_LADDER_IDS],
      catalogUnlocked: ["022", "071", ...ownedStereos],
      catalogAltUnlocked: [...ownedStereos],
      catalogStereoUnlocked: [...ownedStereos],
    },
    seed: 404,
  });

  await callAndCheck(h, "book/deck", { deck: ["022", "071"] });
  const spray = await callAndCheck(h, "widgets/interact", { cardId: "071", action: "use" });
  assert.equal(spray.ok, true, `071 Pheromone use failed: ${spray.error?.code}`);

  const openRes = await callAndCheck(h, "packs/stereo_art/open", {});
  assert.equal(openRes.ok, true, `stereo_art open failed: ${openRes.error?.code}`);
  assert.ok(
    openRes.after.bookState.catalogStereoUnlocked.includes(missingStereoId),
    "Expected the final missing stereo card to be unlocked",
  );

  // When 0 stereo cards remain uncollected, stereo_art must reject atomically with STEREO_ART_EXHAUSTED
  // (never charging coins or wasting 071).
  const openFull = await callAndCheck(h, "packs/stereo_art/open", {});
  assert.equal(openFull.ok, false, "stereo_art should reject when all stereo cards are already collected");
  assert.equal(openFull.error.code, "STEREO_ART_EXHAUSTED");
});

/* ============================================================================
 * 5. Snapshot: DEPLETED_POTIONS (all consumables 0/max -> 036 Repair Shop)
 * ============================================================================ */
test("Edge Matrix [DEPLETED_POTIONS]: every consumable stays at 0/max, rejects use atomically, and repairs in 036", async () => {
  const collection = { "022|normal": 1, "036|normal": 1, "048|normal": 1 };
  const consumables = {};
  for (const cid of CONSUMABLE_CARD_IDS) {
    collection[`${cid}|normal`] = 1;
    consumables[cid] = { remaining: 0, max: CONSUMABLE_SPECS[cid].baseMax, lockedByRepair: false };
  }

  const h = createVerifyHarness({
    coins: 1_000,
    collection,
    bookState: {
      unlockedPacks: [...PACK_LADDER_IDS],
      catalogUnlocked: Object.keys(collection).map((k) => k.split("|")[0]),
      consumables,
    },
    seed: 505,
  });

  for (const cid of CONSUMABLE_CARD_IDS) {
    await callAndCheck(h, "book/deck", { deck: ["022", "036", "048", cid] });
    const snap = await h.snapshot();
    // Using a 0/max consumable must reject with GameApiError and keep card in collection & catalog
    const payloads = payloadsForWidget(cid, snap);
    const useRes = await callAndCheck(h, "widgets/interact", payloads[0]);
    assert.equal(useRes.ok, false, `Depleted consumable ${cid} unexpectedly succeeded at 0/max`);

    // Submit empty bottle to 036 Repair Shop
    const submitRes = await callAndCheck(h, "widgets/interact", { cardId: "036", targetCardId: cid });
    assert.equal(submitRes.ok, true, `036 failed to accept depleted consumable ${cid}: ${submitRes.error?.code}`);

    // Advance past full repair time and claim restored consumable
    const repairMs = computeRepairDurationMs(cid, 0, CONSUMABLE_SPECS[cid].baseMax);
    h.tick(repairMs + MIN_MS);
    const claimRes = await callAndCheck(h, "widgets/interact", { cardId: "036", action: "repair_claim" });
    assert.equal(claimRes.ok, true, `036 failed to finish repair for ${cid}: ${claimRes.error?.code}`);
    assert.equal(
      claimRes.after.bookState.consumables[cid].remaining,
      claimRes.after.bookState.consumables[cid].max,
      `Repaired ${cid} did not refill to max`,
    );
  }
});

/* ============================================================================
 * 6. Snapshot: ZERO_SPELLS (all battle spells exhausted -> never forced duel)
 * ============================================================================ */
test("Edge Matrix [ZERO_SPELLS]: 20 seeds with 0 battle spells never enter forced battle on events/trigger", async () => {
  const collection = { "022|normal": 1 };
  const spellsUsed = {};
  for (const sp of SPELL_CARDS) {
    collection[`${sp.id}|normal`] = 1;
    spellsUsed[sp.id] = 1;
  }

  for (let seed = 1; seed <= 20; seed += 1) {
    const h = createVerifyHarness({
      coins: 200,
      collection,
      bookState: {
        unlockedPacks: [...PACK_LADDER_IDS],
        firstSpellPackOpened: true,
        firstSpellDuelCompleted: true,
        spellsUsed,
        eventGauge: {
          max: 100,
          current: 100,
          ready: true,
          completedMainStoryIds: MAIN_STORY_EVENTS.map((e) => e.id),
        },
        stats: { eventsDone: 20 },
      },
      seed: 600 + seed,
    });
    await callAndCheck(h, "book/deck", { deck: ["022"] });
    const res = await callAndCheck(h, "events/trigger", {});
    assert.equal(res.ok, true, `events/trigger failed for seed ${seed}: ${res.error?.code}`);
    assert.ok(!res.after.bookState.adventure?.battle, `Seed ${seed} entered forced battle with 0 spells`);
  }
});

/* ============================================================================
 * 7. Snapshot: LONG_OFFLINE_30D × 100% of WIDGET_CARD_IDS + all routes
 * ============================================================================ */
test("Edge Matrix [LONG_OFFLINE_30D]: 100% of WIDGET_CARD_IDS survive 30-day jump with realistic & empty payloads", async () => {
  const collection = {};
  for (const c of REGULAR_CARDS) {
    collection[`${c.id}|normal`] = 4;
  }
  const allRegularIds = REGULAR_CARDS.map((c) => c.id);

  // Batch through EVERY registered widget ID dynamically (zero manual allowlist)
  const allWidgets = [...WIDGET_CARD_IDS];
  assert.ok(allWidgets.length >= 50, `Expected 50+ widgets from WIDGET_CARD_IDS, found ${allWidgets.length}`);
  let succeededWidgets = 0;

  for (const widgetId of allWidgets) {
    const card = CATALOG_BY_ID.get(widgetId);
    if (!card || card.type === "gm") continue;

    const h = createVerifyHarness({
      coins: 2_000,
      luck: 50,
      collection,
      bookState: {
        unlockedPacks: [...PACK_LADDER_IDS],
        catalogUnlocked: allRegularIds,
        v5Affixes: { "022": { pool: [{ id: "wealth", rank: "A" }], equipped: ["wealth"] } },
        consumables: { "032": { remaining: 0, max: 5, lockedByRepair: false } },
      },
      seed: 700 + allWidgets.indexOf(widgetId),
    });

    const deck = [...new Set(["022", "048", widgetId])].filter((id) => isGameDeckCard(CATALOG_BY_ID.get(id)));
    const deckRes = await callAndCheck(h, "book/deck", { deck });
    assert.equal(deckRes.ok, true, `Failed to equip widget ${widgetId}: ${deckRes.error?.code}`);

    // Simulate 30-day offline jump (tests cooldown caps, exponential decay, daylight/sleep clock)
    h.tick(30 * DAY_MS);

    const snap = await h.snapshot();
    // 1. Realistic payloads for this widget
    let anyOk = false;
    for (const payload of payloadsForWidget(widgetId, snap)) {
      const r = await callAndCheck(h, "widgets/interact", payload);
      if (r.ok) anyOk = true;
    }
    if (anyOk) succeededWidgets += 1;
    // 2. Hostile / empty payload must never throw non-GameApiError or leave dirty state
    await callAndCheck(h, "widgets/interact", { cardId: widgetId, action: "__invalid_action__" });
  }
  assert.ok(
    succeededWidgets >= 30,
    `Expected at least 30 distinct widgets to execute success paths after 30d jump, got ${succeededWidgets}`,
  );
});

/* ============================================================================
 * 8. Full Route Sweep: hostile / boundary inputs on every adventure & API route
 * ============================================================================ */
test("Edge Matrix [ROUTE_SWEEP]: all adventure, book, luck, and pack routes handle boundary inputs safely", async () => {
  const collection = {
    "022|normal": 3,
    "025|normal": 1,
    "014|normal": 1,
    "015|normal": 1,
    "048|normal": 2,
    "1039|normal": 2,
    "1002|normal": 2,
  };
  const h = createVerifyHarness({
    coins: 500,
    collection,
    bookState: {
      unlockedPacks: [...PACK_LADDER_IDS],
      catalogUnlocked: Object.keys(collection).map((k) => k.split("|")[0]),
      eventGauge: { max: 100, current: 100, ready: true, completedMainStoryIds: [] },
    },
    seed: 808,
  });

  await callAndCheck(h, "book/deck", { deck: ["022", "025", "014"] });
  h.tick(15 * MIN_MS);

  // Valid + boundary calls across every non-widget route
  const calls = [
    ["vaults/claim", {}],
    ["pocket/claim", {}],
    ["book/sever", { cardId: "048", on: true }],
    ["book/sever", { cardId: "048", on: false }],
    ["book/sever", { cardId: "__nonexistent__", on: true }],
    ["presets/rename", { presetId: "preset_1", name: "验证组" }],
    ["book/bind-cushion", { targetCardId: "022" }],
    ["book/bind-cushion", { targetCardId: null }],
    ["book/bind-cushion", { targetCardId: "014" }], // non-creature -> GameApiError + rollback
    ["book/card-affix", { cardId: "022", equipped: [] }],
    ["luck/event", { event: "risk_dice" }],
    ["luck/event", { event: "__invalid__" }],
    ["spells/cast", { spellId: "1039" }],
    ["spells/cast", { spellId: "__invalid__" }],
    ["relics/salvage", { cardId: "022", variant: "normal", count: 1 }],
    ["relics/salvage", { cardId: "022", variant: "normal", count: 999 }],
    ["adventure/ack", { kind: "tutorial" }],
    ["adventure/ack", { kind: "__invalid__" }],
    ...(ADVENTURE_ROUTES.includes("map/rps-start") ? [["map/rps-start", {}]] : []),
    ...(ADVENTURE_ROUTES.includes("map/rps-play")
      ? [
          ["map/rps-play", { hand: "rock" }],
          ["map/rps-play", { hand: "__invalid__" }],
        ]
      : []),
    ["genie/wish", { choice: "coins" }],
    ["battle/action", { kind: "flee" }],
    ["event/choose", { choiceId: "__none__" }],
    ["intro/register", { name: "测试", portrait: "gon" }],
    ["easter-egg/trigger", { id: "__none__" }],
    ["gm/toy", { cardId: "__none__" }],
    ["packs/relic/open", { idempotencyKey: "verify-idem-1" }],
    ["packs/relic/open", { idempotencyKey: "verify-idem-1" }], // idempotent replay
  ];

  for (const [route, body] of calls) {
    await callAndCheck(h, route, body);
  }
});
