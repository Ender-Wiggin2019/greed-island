import test from "node:test";
import assert from "node:assert/strict";
import cards from "../../data/cards.json" with { type: "json" };
import { drawPack, eligibleCards, packConfigs, summarizePackOdds } from "../game-rules.js";
import { applyCollectionDelta, prepareBookState, resolvePackOpen, settleOpenedPack } from "../adventure-actions.js";
import { RESERVED_EVENT_CARD_IDS, packUnlockProgress, refreshPackUnlocks } from "../pack-ladder.js";
import { PARALLAX_CARD_BY_ID } from "./parallax-cards.ts";

const catalog = cards.map(card => ({ ...card, id: String(card.id) }));
const catalogById = new Map(catalog.map(card => [card.id, card]));
const pack = packConfigs().find(p => p.id === "stereo_art");
const full = packConfigs().find(p => p.id === "full_art");
const now = 1_800_000_000_000;
const initial = { "022|normal": 1 };
const base = { catalog, catalogById, now, collection: initial, coins: 1480, luck: 0, random: () => 0.4 };
const stereoPackAssets = [...PARALLAX_CARD_BY_ID.values()].filter(asset => !asset.mapExclusive);
const stereoCatalogIds = new Set(stereoPackAssets.map(asset => asset.cardId));
const stereoCatalogCards = catalog.filter(card => stereoCatalogIds.has(card.id));
const reservedStereoIds = stereoCatalogCards
  .filter(card => RESERVED_EVENT_CARD_IDS.has(card.id))
  .map(card => card.id);
const allowedStereoTypes = new Set(["slot", "spell", "item"]);
const ids = eligibleCards(catalog, pack).map(c => c.id);

function prepare(overrides = {}, collection = initial) {
  return prepareBookState({
    schemaVersion: 6, growthVersion: 2, bookVersion: 2, rulesVersion: 4,
    deck: [], unlockedPacks: ["relic", "full_art", "stereo_art"],
    tutorial: { step: "done" }, ...overrides,
  }, { catalog, catalogById, now, collection }).bookState;
}

function open(bookState, options = {}) {
  return resolvePackOpen({ ...base, pack, bookState, ...options });
}

test("the stereo pack registry and pool cover every registered pack stereo card (S/SS + designated slots) while keeping map-exclusive stereo cards out of packs", () => {
  const packStereoIds = new Set(
    [...PARALLAX_CARD_BY_ID.values()].filter(asset => !asset.mapExclusive).map(asset => asset.cardId),
  );
  for (const card of catalog.filter(c => ["S", "SS"].includes(c.rank))) {
    assert.ok(packStereoIds.has(card.id), `every S/SS catalog card (${card.id}) must remain in stereo_art`);
  }
  const eligible = eligibleCards(catalog, pack, { recordedCardIds: [...reservedStereoIds, "025", "083"] });
  assert.deepEqual(new Set(eligible.map(card => card.id)), stereoCatalogIds);
  assert.equal(eligible.some(card => card.id === "083"), false, "map-exclusive 083 never appears in stereo_art pack");
  assert.equal(eligible.some(card => card.id === "025"), false, "map-exclusive 025 never appears in stereo_art pack");
  assert.ok(eligible.every(card => allowedStereoTypes.has(card.type)));
});

test("every reserved S/SS stereo card stays event-gated until its original is recorded", () => {
  const withoutOriginals = new Set(eligibleCards(catalog, pack).map(card => card.id));
  for (const id of reservedStereoIds) {
    assert.equal(withoutOriginals.has(id), false, `${id} must remain gated before event discovery`);
  }

  const withOriginals = new Set(
    eligibleCards(catalog, pack, { recordedCardIds: reservedStereoIds }).map(card => card.id),
  );
  for (const id of reservedStereoIds) {
    assert.equal(withOriginals.has(id), true, `${id} must join after event discovery`);
  }
});

test("the final shop tier requires both achievements and awards no voucher", () => {
  const facts = (count, widgetCoinsTotal) => ({
    catalogById, widgetCoinsTotal,
    ownedCardIds: catalog.filter(c => c.type === "slot").slice(0, count).map(c => c.id),
  });
  for (const [n, coins] of [[69, 2000], [70, 1999]]) {
    assert.equal(packUnlockProgress(pack.id, facts(n, coins)).unlocked, false);
  }
  const state = prepare({ unlockedPacks: ["relic"] });
  assert.throws(() => open(state), { code: "PACK_LOCKED" });
  assert.ok(refreshPackUnlocks(state, facts(70, 2000)).includes(pack.id));
  assert.equal(state.freePacks.stereo_art, undefined);
  assert.equal(pack.cost, 1480);
  assert.ok(pack.cost > full.cost);
});

test("only the dedicated pack grants a layered finish, even at 100% ordinary alt chance", () => {
  assert.ok(ids.includes("012"));
  assert.ok(!ids.includes("017"));
  const eligible = eligibleCards(catalog, pack, { recordedCardIds: ["017"] });
  assert.ok(eligible.some(c => c.id === "017"));
  assert.ok(eligible.every(c => PARALLAX_CARD_BY_ID.has(c.id) && (c.type === "slot" || ["S", "SS"].includes(c.rank))));
  assert.ok(eligible.every(c => allowedStereoTypes.has(c.type)));
  for (const type of allowedStereoTypes) {
    assert.equal(
      eligible.some(c => c.type === type),
      stereoCatalogCards.some(c => c.type === type && !RESERVED_EVENT_CARD_IDS.has(c.id)),
      `stereo pool type ${type} should follow the catalog`,
    );
  }
  const odds = summarizePackOdds(catalog, pack, 0, { recordedCardIds: ["017"] });
  assert.ok(odds.every(o => ["mythic", "cosmos", "holo", "satin", "matte"].includes(o.id)));
  assert.ok(Math.abs(odds.reduce((sum, o) => sum + o.prob, 0) - 1) < 1e-9);
  const ordinary = drawPack(catalog, full, () => 0, 1, { allowedCardIds: ["012"] });
  assert.equal(ordinary[0].variant, "alt");
  assert.equal(ordinary[0].stereo, undefined);
  const state = prepare({ catalogAltUnlocked: ids });
  assert.deepEqual(state.catalogStereoUnlocked, []);
  const result = settleOpenedPack({
    ...base, pack: full, bookState: state,
    draws: [{ ...ordinary[0], stereo: true }], chargeCost: full.cost, isPaid: true,
  });
  assert.equal(result.draws[0].stereo, undefined);
  assert.deepEqual(state.catalogStereoUnlocked, []);
});

test("the complete stereo pool opens each card once, then requires event discovery", () => {
  let collection = initial;
  let state = prepare({ catalogAltUnlocked: [...ids] });
  const seen = new Set();
  for (let k = 0; k < ids.length; k++) {
    const result = open(state, { collection, expectedCost: 1480 });
    assert.equal(result.chargeCost, 1480);
    assert.equal(result.draws.length, 1);
    const [draw] = result.draws;
    assert.equal(draw.stereo, true);
    assert.equal(draw.variant, "alt");
    assert.ok(!seen.has(draw.id));
    seen.add(draw.id);
    collection = applyCollectionDelta(collection, result.collectionDelta);
    state = prepare(state, collection);
    assert.deepEqual(new Set(state.catalogStereoUnlocked), seen);
  }
  assert.deepEqual(seen, new Set(ids));
  const before = structuredClone(state);
  assert.throws(() => open(state, { collection }), { code: "STEREO_ART_EXHAUSTED" });
  assert.deepEqual(state, before);

  state.catalogUnlocked.push(...reservedStereoIds);
  state = prepare(state, collection);
  const remainingEvents = new Set(reservedStereoIds);
  while (remainingEvents.size > 0) {
    const result = open(state, { collection });
    const [draw] = result.draws;
    assert.equal(draw.stereo, true);
    assert.equal(draw.variant, "alt");
    assert.ok(remainingEvents.has(draw.id), `unexpected or repeated event stereo card ${draw.id}`);
    remainingEvents.delete(draw.id);
    assert.ok(!seen.has(draw.id));
    seen.add(draw.id);
    collection = applyCollectionDelta(collection, result.collectionDelta);
    state = prepare(state, collection);
  }
  assert.deepEqual(seen, stereoCatalogIds);
  assert.throws(() => open(state, { collection }), { code: "STEREO_ART_EXHAUSTED" });
});

test("stereo respects 014 and wallet checks, leaving all effects intact on refusal", () => {
  const collection = { ...initial, "014|normal": 1 };
  const sealed = prepare({
    deck: ["014"], severed: ["012"], catalogAltUnlocked: ids,
    catalogStereoUnlocked: ids.filter(id => id !== "012"),
  }, collection);
  assert.throws(() => open(sealed, { collection }), { code: "STEREO_ART_SEVERED" });
  const state = prepare({ freePacks: { stereo_art: 1 } });
  assert.equal(state.freePacks.stereo_art, undefined);
  state.freePacks.stereo_art = 1;
  const before = structuredClone(state);
  assert.throws(() => open(state, { coins: 1479 }), { code: "INSUFFICIENT_COINS" });
  assert.throws(() => open(state, { expectedCost: 0 }), { code: "PACK_PRICE_CHANGED" });
  assert.deepEqual(state, before);
});

test("discounts work, echoes grant normal full-art, 071 pheromone draws an extra distinct stereo card, and other one-shot boosts wait", () => {
  const state = prepare({
    effects: { nextPack: { extraCards: 4, unownedBoost: true }, signpost: { cardId: "012", packsLeft: 1 } },
    activeOverlays: [
      { kind: "pheromone_extra_draw", chargesLeft: 1 },
      { kind: "love_potion_wishlist", targetCardId: "022", chargesLeft: 1 },
    ],
    activeTempBuffs: [
      { kind: "reserved_discount", packId: pack.id, value: 20, chargesLeft: 1 },
      { kind: "bubble_phantom", value: 100, chargesLeft: 1 },
    ],
  });
  const opened = open(state, { coins: 1184, expectedCost: 1184 });
  assert.equal(opened.chargeCost, 1184);
  assert.equal(opened.draws.length, 2);
  assert.equal(opened.extraDraws, 1);
  assert.notEqual(opened.draws[0].id, opened.draws[1].id);
  assert.equal(opened.draws[0].stereo, true);
  assert.equal(opened.draws[1].stereo, true);
  assert.equal(opened.draws[1].extra, true);
  assert.ok(opened.draws[1].extraSource);
  assert.equal(state.catalogStereoUnlocked.length, 2);
  assert.ok(state.catalogStereoUnlocked.includes(opened.draws[0].id));
  assert.ok(state.catalogStereoUnlocked.includes(opened.draws[1].id));
  assert.equal(opened.freePacksGranted.full_art, 1);
  assert.equal(state.freePacks.stereo_art, undefined);
  assert.equal(state.freePacks.full_art, 1);
  assert.equal(state.effects.nextPack.extraCards, 4);
  assert.equal(state.effects.signpost.packsLeft, 1);
  assert.deepEqual(state.activeOverlays.map(o => ({ kind: o.kind, chargesLeft: o.chargesLeft })), [
    { kind: "love_potion_wishlist", chargesLeft: 1 },
  ]);
  assert.equal(state.activeTempBuffs.length, 0);

  // When only 1 uncollected stereo card remains, pheromone does NOT duplicate or waste its charge.
  const lastOne = prepare({
    catalogAltUnlocked: ids,
    catalogStereoUnlocked: ids.filter(id => id !== "012"),
    activeOverlays: [{ kind: "pheromone_extra_draw", chargesLeft: 1 }],
  });
  const lastOpen = open(lastOne);
  assert.equal(lastOpen.draws.length, 1);
  assert.equal(lastOpen.draws[0].id, "012");
  assert.equal(lastOpen.extraDraws, 0);
  assert.equal(lastOne.activeOverlays[0]?.chargesLeft, 1);
});

test("the permanent register survives compact restores without a current copy and ignores unknown IDs", () => {
  const restored = prepareBookState({
    catalogStereoUnlocked: ["012", "012", "1001", "bogus"], catalogAltUnlocked: [],
  }, { catalog, collection: initial, now }).bookState;
  assert.deepEqual(restored.catalogStereoUnlocked, ["012"]);
  assert.ok(restored.catalogUnlocked.includes("012"));
  assert.ok(restored.catalogAltUnlocked.includes("012"));
});

test("a paid stereo pack grants one full late-game journey and preserves existing progress", () => {
  const state = prepare({ stats: { eventsDone: 50 }, eventGauge: { current: 31, max: 220 } });
  const before = structuredClone(state);
  assert.throws(() => open(state, { expectedCost: 1680 }), { code: "PACK_PRICE_CHANGED" });
  assert.deepEqual(state, before);
  const opened = open(state, { coins: 1480, expectedCost: 1480 });
  assert.equal(opened.chargeCost, 1480);
  assert.equal(state.eventGauge.ready, true);
  assert.equal(state.eventGauge.overflowStored, 1);
  assert.equal(state.eventGauge.current, 31);
});
