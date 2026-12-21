import test from "node:test";
import assert from "node:assert/strict";
import cards from "../../data/cards.json" with { type: "json" };
import {
  drawPack,
  eligibleCards,
  packConfigs,
} from "../game-rules.js";
import {
  prepareBookState,
  resolvePackOpen,
} from "../adventure-actions.js";

const CATALOG = cards.map((card) => ({ ...card, id: String(card.id) }));
const CATALOG_BY_ID = new Map(CATALOG.map((card) => [card.id, card]));
const FULL_ART = packConfigs().find((pack) => pack.id === "full_art");
const NOW = 1_800_000_000_000;
const FULL_ART_POOL = eligibleCards(CATALOG, FULL_ART).map((card) => String(card.id));

function bookState(overrides = {}, collection = { "022|normal": 1 }) {
  return prepareBookState(
    {
      bookVersion: 2,
      rulesVersion: 4,
      deck: [],
      unlockedPacks: ["relic", "full_art"],
      freePacks: {},
      tutorial: { step: "done" },
      ...overrides,
    },
    { collection, catalogById: CATALOG_BY_ID, now: NOW },
  ).bookState;
}

function open(state, collection = { "022|normal": 1 }, options = {}) {
  return resolvePackOpen({
    bookState: state,
    pack: FULL_ART,
    catalog: CATALOG,
    catalogById: CATALOG_BY_ID,
    collection,
    coins: 500,
    luck: 0,
    random: () => 0.5,
    now: NOW,
    ...options,
  });
}

test("full-art draw allowlists preserve weighted picks while making main and extra cards unique", () => {
  const allow = new Set(FULL_ART_POOL.slice(0, 3));
  const draws = drawPack(CATALOG, FULL_ART, () => 0.5, 0.04, {
    allowedCardIds: allow,
    uniqueWithinPack: true,
    extraCards: 4,
  });
  assert.equal(draws.length, 3, "short pools return only the remaining unique cards");
  assert.equal(new Set(draws.map((draw) => String(draw.id))).size, 3);
  assert.ok(draws.every((draw) => draw.variant === "alt"));
  assert.equal(draws.filter((draw) => draw.extra).length, 2);
});

test("full-art openings preserve the 420 list price, existing discounts and voucher extras", () => {
  const remaining = FULL_ART_POOL.slice(0, 2);
  const state = bookState({
    catalogAltUnlocked: FULL_ART_POOL.slice(2),
    effects: { nextPack: { extraCards: 4, unownedBoost: false } },
  });
  const paid = open(state, { "022|normal": 1 }, { coins: 500, expectedCost: 420 });
  assert.equal(paid.chargeCost, 420);
  assert.equal(paid.freePackUsed, false);
  assert.ok(paid.draws.length <= remaining.length);
  assert.equal(new Set(paid.draws.map((draw) => String(draw.id))).size, paid.draws.length);
  assert.ok(paid.draws.every((draw) => remaining.includes(String(draw.id)) && draw.variant === "alt"));
  const discounted = bookState({
    catalogAltUnlocked: FULL_ART_POOL.slice(2),
    activeTempBuffs: [{ kind: "reserved_discount", packId: "full_art", value: 20, chargesLeft: 1 }],
  });
  const discountResult = open(discounted, { "022|normal": 1 }, { coins: 336, expectedCost: 336 });
  assert.equal(discountResult.chargeCost, 336);

  const voucherState = bookState({
    catalogAltUnlocked: FULL_ART_POOL.slice(2),
    freePacks: { full_art: 1 },
    effects: { nextPack: { extraCards: 4, unownedBoost: false }, signpost: { cardId: remaining[0], packsLeft: 1 } },
  });
  const voucher = open(voucherState, { "022|normal": 1 }, { coins: 0 });
  assert.equal(voucher.chargeCost, 0);
  assert.equal(voucher.freePackUsed, true);
  assert.equal(voucherState.freePacks.full_art, undefined);
  assert.equal(voucherState.effects.nextPack.extraCards, 0);
  assert.equal(voucherState.effects.signpost, null);
});

test("blocked full-art openings preserve vouchers and one-shot effects", () => {
  const exhausted = bookState({
    catalogAltUnlocked: FULL_ART_POOL,
    freePacks: { full_art: 1 },
    effects: { nextPack: { extraCards: 3, unownedBoost: true }, signpost: { cardId: FULL_ART_POOL[0], packsLeft: 1 } },
  });
  const exhaustedBefore = JSON.stringify(exhausted);
  assert.throws(
    () => open(exhausted, { "022|normal": 1 }, { coins: 0 }),
    (error) => error.code === "FULL_ART_EXHAUSTED" && error.status === 409,
  );
  assert.equal(JSON.stringify(exhausted), exhaustedBefore);

  const severedTarget = FULL_ART_POOL[0];
  const severed = bookState(
    {
      deck: ["014"],
      catalogAltUnlocked: FULL_ART_POOL.filter((id) => id !== severedTarget),
      severed: [severedTarget],
      freePacks: { full_art: 1 },
    },
    { "014|normal": 1, "022|normal": 1 },
  );
  assert.throws(
    () => open(severed, { "014|normal": 1, "022|normal": 1 }, { coins: 0 }),
    (error) => error.code === "FULL_ART_SEVERED" && error.status === 409,
  );
  assert.equal(severed.freePacks.full_art, 1);
});

test("all 150 regular Full Arts can be collected by category without duplicates or repeat charges", () => {
  const seen = new Set();
  let state = bookState();
  for (const [type, count] of [["item", 26], ["spell", 40], ["slot", 84]]) {
    const options = { fullArtType: type, expectedCost: FULL_ART.cost };
    for (let k = 0; k < count; k++) {
      const { draws } = open(state, undefined, options);
      assert.equal(draws.length, 1);
      const [draw] = draws;
      assert.equal(CATALOG_BY_ID.get(draw.id).type, type);
      assert.equal(draw.variant, "alt");
      assert.ok(!seen.has(draw.id), draw.id);
      seen.add(draw.id);
      // Permanent unlocks still count after every physical copy has been used.
      state = bookState(state);
      assert.ok(state.catalogAltUnlocked.includes(draw.id));
    }
    const before = structuredClone(state);
    assert.throws(() => open(state, undefined, options), { code: "FULL_ART_EXHAUSTED" });
    assert.deepEqual(state, before);
  }
  assert.deepEqual(seen, new Set(FULL_ART_POOL));
  assert.throws(() => open(state), { code: "FULL_ART_EXHAUSTED" });
});

test("the selected category cannot leak through extras, invalid inputs or 014", () => {
  const state = bookState({
    freePacks: { full_art: 1 },
    effects: { nextPack: { extraCards: 2 }, signpost: { cardId: "013", packsLeft: 1 } },
  });
  const before = structuredClone(state);
  for (const fullArtType of ["gm", "all", ["item"], ""]) {
    assert.throws(() => open(state, undefined, { fullArtType }), { code: "INVALID_FULL_ART_TYPE" });
    assert.deepEqual(state, before);
  }
  const { draws } = open(state, undefined, { fullArtType: "spell", coins: 0 });
  assert.equal(draws.length, 3);
  assert.equal(new Set(draws.map((draw) => draw.id)).size, 3);
  assert.ok(draws.every((draw) => CATALOG_BY_ID.get(draw.id).type === "spell" && draw.variant === "alt"));
  const slots = eligibleCards(CATALOG, { ...FULL_ART, cardType: "slot" });
  const collection = { "014|normal": 1 };
  const blocked = bookState({
    deck: ["014"], severed: [slots[0].id], catalogAltUnlocked: slots.slice(1).map((card) => card.id),
    freePacks: { full_art: 1 },
  }, collection);
  assert.throws(() => open(blocked, collection, { fullArtType: "slot" }), { code: "FULL_ART_SEVERED" });
  assert.equal(blocked.freePacks.full_art, 1);
});
