import test from "node:test";
import assert from "node:assert/strict";
import bundledCards from "../../data/cards.json" with { type: "json" };
import { createLocalGameApi } from "../storage/local-game-api.js";
import { createMemorySnapshotStore } from "../storage/index.js";
import { prepareBookState, resolvePackOpen } from "../adventure-actions.js";
import { packProgressMeta } from "../pack-ladder.js";
import {
  PACK_CONFIG,
  TEN_DRAW_PACK,
  eligibleCards,
  isPaidOpeningPackId,
  packArtId,
  packConfigs,
} from "../game-rules.js";

const NOW = 1_800_000_000_000;
const CATALOG = bundledCards.map((card) => ({ ...card, id: String(card.id) }));
const CATALOG_BY_ID = new Map(CATALOG.map((card) => [card.id, card]));

function seededTradeBook({ tickets = 1, unlocked = true } = {}) {
  return prepareBookState(
    {
      bookVersion: 2,
      rulesVersion: 4,
      deck: [],
      unlockedPacks: ["relic"],
      freePacks: { relic: 3, trade_ten: 1 },
      islandMap: { unlocked, gateVersion: 2, unlockedSites: [] },
      tradeShop: { revision: 7, stock: tickets > 0 ? { S02: tickets } : {} },
      tutorial: { step: "done" },
    },
    { collection: {}, catalogById: CATALOG_BY_ID, now: NOW },
  ).bookState;
}

test("trade_ten is canonical but stays out of the ordinary pack ladder", () => {
  assert.deepEqual(
    {
      id: TEN_DRAW_PACK.id,
      name: TEN_DRAW_PACK.name,
      cardsPerPack: TEN_DRAW_PACK.cardsPerPack,
      filter: TEN_DRAW_PACK.filter,
      cost: TEN_DRAW_PACK.cost,
    },
    { id: "trade_ten", name: "十连抽卡包", cardsPerPack: 10, filter: "all", cost: 200 },
  );
  assert.equal(PACK_CONFIG.some((pack) => pack.id === TEN_DRAW_PACK.id), false);
  assert.equal(packConfigs().some((pack) => pack.id === TEN_DRAW_PACK.id), false);
  assert.equal(packArtId(TEN_DRAW_PACK.id), TEN_DRAW_PACK.id);
  assert.equal(isPaidOpeningPackId(TEN_DRAW_PACK.id), true);
});

test("trade_ten is a permanently unlocked paid all-pool pack", () => {
  const bookState = seededTradeBook({ tickets: 1 });
  const beforeFree = bookState.freePacks.relic;
  const beforeTradeFree = bookState.freePacks.trade_ten;
  const beforeRevision = bookState.tradeShop.revision;
  const paidBefore = 9;
  const result = resolvePackOpen({
    bookState,
    pack: TEN_DRAW_PACK,
    expectedCost: 200,
    catalog: CATALOG,
    catalogById: CATALOG_BY_ID,
    collection: {},
    coins: 1000,
    paidPacksCount: paidBefore,
    random: () => 0.999,
    now: NOW,
  });

  assert.equal(result.chargeCost, TEN_DRAW_PACK.cost);
  assert.equal(result.freePackUsed, false);
  assert.equal(result.tradeTicketUsed, undefined);
  assert.equal(result.draws.length, 10);
  const allPoolIds = new Set(eligibleCards(CATALOG, TEN_DRAW_PACK).map((card) => card.id));
  assert.ok(allPoolIds.has("1001"), "the all pool includes a spell card");
  assert.ok(result.draws.every((draw) => allPoolIds.has(draw.id)));
  assert.equal(bookState.tradeShop.stock.S02, 1);
  assert.equal(bookState.tradeShop.revision, beforeRevision);
  assert.equal(bookState.freePacks.relic, beforeFree);
  assert.equal(bookState.freePacks.trade_ten, beforeTradeFree);
  assert.equal(bookState.stats.packCoinsSpent, TEN_DRAW_PACK.cost);
  assert.equal(result.coinDelta, -TEN_DRAW_PACK.cost);

  const noKey = seededTradeBook({ tickets: 0 });
  assert.throws(
    () => resolvePackOpen({ bookState: noKey, pack: TEN_DRAW_PACK, catalog: CATALOG, catalogById: CATALOG_BY_ID, coins: 1000, now: NOW }),
    (error) => error.code === "TRADE_PACK_LOCKED" && error.status === 409,
  );
  const locked = seededTradeBook({ tickets: 1, unlocked: false });
  assert.throws(
    () => resolvePackOpen({ bookState: locked, pack: TEN_DRAW_PACK, catalog: CATALOG, catalogById: CATALOG_BY_ID, coins: 1000, now: NOW }),
    (error) => error.code === "PACK_LOCKED" && error.status === 409,
  );
});

test("local normal opening endpoint records, replays, and repeats paid trade_ten", async () => {
  const now = NOW;
  const store = createMemorySnapshotStore({
    version: 2,
    revision: 0,
    activeProfileId: "trade-local",
    profiles: {
      "trade-local": {
        id: "trade-local",
        kind: "guest",
        username: null,
        coins: 1000,
        luck: 0,
        coinAccrualAt: now,
        starterClaimed: false,
        starterWelcomeGranted: true,
        collection: {},
        bookState: seededTradeBook({ tickets: 1 }),
        openings: [],
        idempotency: {},
        createdAt: now,
        updatedAt: now,
      },
    },
  });
  const api = createLocalGameApi({ store, cards: CATALOG, now: () => now, random: () => 0.999 });

  const listed = await api("packs");
  assert.equal(listed.packs.some((pack) => pack.id === TEN_DRAW_PACK.id), false);
  const open = await api("packs/trade_ten/open", {
    method: "POST",
    headers: { "Idempotency-Key": "trade-local-1" },
    body: { expectedCost: 200, count: 10 },
  });
  assert.equal(open.pack.id, TEN_DRAW_PACK.id);
  assert.equal(open.pack.name, TEN_DRAW_PACK.name);
  assert.equal(open.cards.length, 10);
  assert.equal(open.coins, 800);
  assert.equal(open.tradeTicketUsed, undefined);
  assert.equal(open.freePackUsed, false);
  assert.equal(open.session.bookState.tradeShop.stock.S02, 1);
  assert.equal(open.session.bookState.tradeShop.revision, 7);
  assert.equal(open.paidPacksCount, 1);
  assert.deepEqual(open.freePacksGranted, {});

  const replay = await api("packs/trade_ten/open", {
    method: "POST",
    headers: { "Idempotency-Key": "trade-local-1" },
    body: { count: 10 },
  });
  assert.equal(replay.replayed, true);
  assert.deepEqual(replay.cards, open.cards);
  const second = await api("packs/trade_ten/open", {
    method: "POST",
    headers: { "Idempotency-Key": "trade-local-2" },
    body: { expectedCost: 200, count: 10 },
  });
  assert.equal(second.replayed, false);
  assert.ok(second.coins < open.coins);
  assert.equal(second.pack.cost, 200);
  const refunds = second.cards.reduce((sum, card) => sum + (card.overflowRefundCoins ?? 0), 0);
  assert.equal(second.coinDelta, -200 + refunds);
  assert.equal(second.paidPacksCount, 2);
  assert.equal(second.session.bookState.tradeShop.stock.S02, 1);
  const history = await api("history");
  assert.equal(history.openings.length, 2);
  assert.equal(history.openings[0].pack.name, TEN_DRAW_PACK.name);
  assert.equal(history.openings[0].cost, TEN_DRAW_PACK.cost);
  assert.equal(history.openings[0].tradeTicketUsed, undefined);
});

test("trade_ten progression coefficients scale with 10x basic journey gain and stay below 027/054 16-point self-loop", () => {
  const expectedMeta = {
    packWeight: 15,
    eventGaugeGain: 150,
    altMeterGain: 80,
    altChance: 0.015,
    luckScale: 0.35,
    dupExpMult: 1,
  };
  assert.deepEqual(packProgressMeta(TEN_DRAW_PACK), expectedMeta);
  assert.deepEqual(packProgressMeta("trade_ten"), expectedMeta);
  assert.equal(TEN_DRAW_PACK.eventGaugeGain, 150);
  assert.equal(TEN_DRAW_PACK.packWeight, 15);
  assert.equal(TEN_DRAW_PACK.altMeterGain, 80);

  // Mid-late phase (eventsDone=25 => max=170): +150 gauge, +15 stamps/powder (<16), +80 altMeter
  const owned = { "004|normal": 1, "027|normal": 1, "054|normal": 1 };
  const bookState = prepareBookState(
    {
      bookVersion: 2,
      rulesVersion: 4,
      deck: ["004", "027", "054"],
      unlockedPacks: ["relic"],
      islandMap: { unlocked: true, gateVersion: 2, unlockedSites: ["antokiba_trade"] },
      tradeShop: { revision: 7, stock: { S02: 1 } },
      stats: { eventsDone: 25 },
      eventGauge: { current: 0, max: 170, overflowStored: 0, maxOverflow: 2, ready: false },
      altMeter: { value: 0, max: 100, lastAccrualAt: NOW },
      tutorial: { step: "done" },
    },
    { collection: owned, catalogById: CATALOG_BY_ID, now: NOW },
  ).bookState;

  const opened = resolvePackOpen({
    bookState,
    pack: TEN_DRAW_PACK,
    expectedCost: 180, // Lv1 027 gives 10% passive shop discount (200 -> 180)
    catalog: CATALOG,
    catalogById: CATALOG_BY_ID,
    collection: owned,
    coins: 1000,
    paidPacksCount: 25,
    random: () => 0.999,
    now: NOW,
  });

  assert.equal(opened.chargeCost, 180);
  assert.equal(bookState.eventGauge.max, 170);
  assert.equal(bookState.eventGauge.current, 150);
  assert.equal(bookState.eventGauge.overflowStored, 0);
  assert.equal(bookState.eventGauge.ready, false);
  assert.equal(bookState.widgets["027"].custom.stamps, 15);
  assert.equal(bookState.widgets["054"].custom.powder, 15);
  assert.equal(bookState.altMeter.value, 80);

  // Mid phase (eventsDone=10 => max=130): +150 fills 1 trip with +20 carryover (no double-overflow)
  const midBook = prepareBookState(
    {
      bookVersion: 2,
      rulesVersion: 4,
      deck: [],
      unlockedPacks: ["relic"],
      islandMap: { unlocked: true, gateVersion: 2, unlockedSites: ["antokiba_trade"] },
      tradeShop: { revision: 7, stock: { S02: 1 } },
      stats: { eventsDone: 10 },
      eventGauge: { current: 0, max: 130, overflowStored: 0, maxOverflow: 2, ready: false },
      tutorial: { step: "done" },
    },
    { collection: {}, catalogById: CATALOG_BY_ID, now: NOW },
  ).bookState;

  resolvePackOpen({
    bookState: midBook,
    pack: TEN_DRAW_PACK,
    expectedCost: 200,
    catalog: CATALOG,
    catalogById: CATALOG_BY_ID,
    collection: {},
    coins: 1000,
    paidPacksCount: 15,
    random: () => 0.999,
    now: NOW,
  });

  assert.equal(midBook.eventGauge.max, 130);
  assert.equal(midBook.eventGauge.overflowStored, 1);
  assert.equal(midBook.eventGauge.current, 20);
  assert.equal(midBook.eventGauge.ready, true);
});
