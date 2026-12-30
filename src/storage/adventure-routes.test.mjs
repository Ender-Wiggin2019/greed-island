import test from "node:test";
import assert from "node:assert/strict";
import { createLocalGameApi } from "./local-game-api.js";
import { createMemorySnapshotStore } from "./index.js";
import { GameApiError, errorForResponse } from "./errors.js";
import { decodeMemoryCode } from "./memory-code.js";
import { createEmptyEventGauge, MAIN_STORY_EVENTS } from "../domain/event-engine.ts";
import { CARD_CATALOG } from "../domain/cards-catalog.ts";
import { tradeDay } from "../domain/trade-shelf.ts";
import { RESERVED_EVENT_CARD_IDS } from "../pack-ladder.js";

// v4 adventure routes on the browser backend (contract §8): every route reads
// the profile, runs applyAdventureAction() and writes coins / luck / copies /
// bookState back in one transaction. Uses the bundled catalog.

const NOW = 1_800_000_000_000;
const MIN = 60_000;

function seeded(seed = 1) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function hunter({ coins = 0, luck = 0, collection = {}, book = {}, extra = {}, random = seeded(11) } = {}) {
  const store = createMemorySnapshotStore({
    version: 2,
    activeProfileId: "hunter",
    revision: 1,
    profiles: {
      hunter: {
        id: "hunter",
        kind: "guest",
        username: null,
        usernameNorm: null,
        passwordHash: null,
        coins,
        luck,
        coinAccrualAt: NOW,
        starterClaimed: true,
        starterWelcomeGranted: true,
        collection: { "022|normal": 1, ...collection },
        bookState: {
          bookVersion: 2,
          rulesVersion: 4,
          deck: [],
          cardAffixes: {},
          unlockedPacks: ["relic", "adventure"],
          freePacks: {},
          tutorial: { step: "done" },
          ...book,
        },
        openings: [],
        idempotency: {},
        createdAt: NOW,
        updatedAt: NOW,
        ...extra,
      },
    },
  });
  let clock = NOW;
  const api = createLocalGameApi({ store, now: () => clock, random });
  return { api, store, tick: (ms) => { clock += ms; } };
}

async function copies(api, cardId, variant = "normal") {
  const entry = (await api("collection")).cards.find((c) => c.cardId === cardId && c.variant === variant);
  return entry ? entry.copies : 0;
}

const post = (body = {}) => ({ method: "POST", body });

test("card adjustment eligibility snapshots actual ownership and acknowledgement survives reload", async () => {
  const { api } = hunter({
    coins: 500_000,
    collection: { "056|alt": 1, "084|normal": 1, "163|normal": 1 },
    book: { deck: ["056"], catalogUnlocked: ["076"], stats: { lastBigCoinGain: 500_000 } },
  });
  const initial = await api("auth/me");
  const [releaseId, eligibility] = Object.entries(initial.bookState.cardAdjustmentNotices).find(([, entry]) => entry.cardIds.length);
  assert.deepEqual(eligibility.cardIds, ["056"]);
  assert.equal(eligibility.seen, false);
  assert.equal(initial.coins, 500_000);
  assert.equal(initial.adventure.stats.lastBigCoinGain, 500_000);

  const heal = await api("easter-egg/trigger", post({ eggId: "heal_villager", cureId: "084" }));
  assert.deepEqual(heal.session.bookState.cardAdjustmentNotices[releaseId].cardIds, ["056"]);
  assert.equal(await copies(api, "263"), 1);
  assert.equal(heal.coinDelta, 25);

  const photo = await api("widgets/interact", post({ cardId: "056" }));
  // The old exposure is honored once. Its source already earned its own bonuses.
  assert.equal(photo.coinDelta, 250_000);
  assert.equal(photo.session.adventure.stats.lastBigCoinGain || 0, 0);

  await api("adventure/ack", post({ kind: "card-adjustments", releaseIds: [releaseId], expectedUserId: "hunter" }));
  const reloaded = await api("auth/me");
  assert.equal(reloaded.bookState.cardAdjustmentNotices[releaseId].seen, true);
  assert.equal(reloaded.coins, 500_000 + 25 + 250_000);
  const other = hunter({ book: { catalogUnlocked: ["056", "076", "263"] } });
  const otherSession = await other.api("auth/me");
  assert.ok(Object.values(otherSession.bookState.cardAdjustmentNotices).every((entry) => entry.cardIds.length === 0));
});

test("late journey preserves old ready charges and ruby cash cannot refill the trip that earned it", async () => {
  const { api } = hunter({
    coins: 100,
    collection: { "076|normal": 1, "101|normal": 1, "263|normal": 1 },
    book: {
      deck: ["076", "101", "263"],
      stats: { eventsDone: 24 },
      eventGauge: {
        ...createEmptyEventGauge(),
        current: 80,
        max: 80,
        overflowStored: 1,
        ready: true,
        completedMainStoryIds: MAIN_STORY_EVENTS.map((story) => story.id),
      },
    },
  });
  const before = await api("auth/me");
  assert.equal(before.adventure.eventGauge.max, 104);
  assert.equal(before.adventure.eventGauge.current, 104);
  assert.equal(before.adventure.eventGauge.overflowStored, 1);

  const trip = await api("events/trigger", post());
  assert.match(trip.journey.rewardText, /村民感恩 \+8 金币/u);
  assert.equal(trip.eventGauge.max, 136);
  assert.equal(trip.eventGauge.current, 136);
  assert.equal(trip.eventGauge.overflowStored, 0);

  const cash = await api("widgets/interact", post({ cardId: "076" }));
  assert.equal(cash.coinDelta + trip.coinDelta, 25, "the trip and the ruby draw on the same initial allowance across API requests");
  assert.equal(cash.widget.coinsDelta, cash.coinDelta);
  assert.equal(cash.widget.rewards.find(reward => reward.kind === "coins")?.amount, cash.coinDelta);
  assert.equal(cash.widget.eventProgressDelta, 0);
  assert.deepEqual(cash.session.adventure.eventGauge, trip.eventGauge);
});

test("Book! persists 48+ cards up to 114 within the page budget and rejects excess pages", async () => {
  const collection = Object.fromEntries(
    Array.from({ length: 65 }, (_, i) => [`${String(i + 1).padStart(3, "0")}|normal`, 1]),
  );
  const deck = Array.from({ length: 48 }, (_, i) => String(i + 1).padStart(3, "0"));
  const v5Affixes = Object.fromEntries(deck.slice(0, 38).map((id) => [
    id,
    { unlocked: [{ id: "expand", rank: "S" }], equipped: ["expand"] },
  ]));
  const { api } = hunter({ collection, book: { schemaVersion: 6, v5Affixes } });

  await api("book/deck", post({ deck }));
  const session = await api("auth/me");
  assert.deepEqual(session.book.deck, deck);
  assert.equal(session.book.maxCards, 114);
  assert.equal(session.book.maxCapacity, 11);
  assert.equal(session.book.usedSlots, 10);
  assert.equal(session.book.overCapacity, false);

  // Adding a 49th card now fits smoothly (11/11 pages, no 48-card cap!)
  await api("book/deck", post({ deck: [...deck, "049"] }));
  assert.equal((await api("auth/me")).book.deck.length, 49);
  const mappedCardCap = errorForResponse(
    { error: { code: "BOOK_OVER_CAPACITY", message: "出战页已达 114 张上限，请先取出其他卡牌", details: { cardCount: 115, maxCards: 114 } } },
    409,
  );
  assert.match(mappedCardCap.message, /114 张上限/u);
  await assert.rejects(
    () => api("book/deck", post({ deck: ["050", "051", "052", "053", "054", "055", "056"] })),
    (error) => error.code === "BOOK_OVER_CAPACITY" && error.details?.used === 7,
  );
  assert.equal((await api("auth/me")).book.deck.length, 49);
});

test("zero return allowance explains 0-coin journey & 263 villager settlement without clobbering duel copy", async () => {
  const { api } = hunter({
    collection: { "263|normal": 1, "1015|normal": 2, "1021|normal": 2, "1003|normal": 2 },
    book: {
      deck: ["263"],
      firstSpellPackOpened: true,
      firstSpellDuelCompleted: true,
      stats: { eventsDone: 12 },
      economy: { availableCents: 0, rubySpend: 0, stamps: 0, recentOutput: 0, lastOutputAt: 0 },
      eventGauge: {
        ...createEmptyEventGauge(),
        current: 220,
        max: 130,
        ready: true,
        overflowStored: 2,
        completedMainStoryIds: MAIN_STORY_EVENTS.map((m) => m.id),
      },
      islandMap: { unlocked: true, gateVersion: 2, unlockedSites: ["masadora_shop", "nen_arena"] },
    },
    random: () => 0.1,
  });

  // Fortune journey (random 0.1 -> fortune) with 0 availableCents and active 263
  const fortune = await api("events/trigger", post());
  assert.equal(fortune.coinDelta, 0);
  assert.match(fortune.journey.rewardText, /返奖额度已用完/u);
  assert.match(fortune.journey.rewardText, /健康村民/u);
  assert.match(fortune.journey.rewardText, /付费买包后补充/u);

  // Duel journey with 0 availableCents and active 263 preserves duel guidance text
  const { api: duelApi } = hunter({
    collection: { "263|normal": 1, "1015|normal": 2, "1021|normal": 2, "1003|normal": 2 },
    book: {
      deck: ["263"],
      firstSpellPackOpened: true,
      firstSpellDuelCompleted: true,
      stats: { eventsDone: 12 },
      economy: { availableCents: 0, rubySpend: 0, stamps: 0, recentOutput: 0, lastOutputAt: 0 },
      eventGauge: {
        ...createEmptyEventGauge(),
        current: 220,
        max: 130,
        ready: true,
        completedMainStoryIds: MAIN_STORY_EVENTS.map((m) => m.id),
      },
      islandMap: { unlocked: true, gateVersion: 2, unlockedSites: ["masadora_shop", "nen_arena"] },
    },
    random: () => 0.85,
  });
  const duel = await duelApi("events/trigger", post());
  assert.equal(duel.journey.kind, "duel");
  assert.equal(duel.battle, null, "a journey meeting must not force a live battle");
  assert.equal(duel.coinDelta, 0);
  assert.match(duel.journey.rewardText, /约好改天去岩石荒地战斗场切磋/u);
  assert.match(duel.journey.rewardText, /返奖额度已用完/u);
  const invitation = duel.session.adventure.arenaDuels.find((entry) => entry.npcId === "rookie");
  assert.ok(invitation, "the peaceful meeting leaves an explicit Arena invitation");
  const accepted = await duelApi("arena/accept", post({ npcId: invitation.npcId }));
  assert.equal(accepted.battle?.npcId, invitation.npcId);
});

test("066 & 071 single-bottle potions stay in deck at 0/1, recover via 036 with power-scaled durations, and 066 enforces 3-use cap", async () => {
  const { api, store, tick } = hunter({
    collection: {
      "066|normal": 1, "071|normal": 1, "036|normal": 1,
      "006|normal": 1, "011|normal": 1, "014|normal": 1, "021|normal": 1,
    },
    book: { deck: ["066", "071", "036"], consumables: { "066": { remaining: 5, max: 8 } } },
  });

  // 066 uses 1/1 -> 0/1, writes native 【扩容 A】, recovers via 036 in 16h, up to Lv.1's 3-target quota
  for (const [idx, targetCardId] of ["006", "011", "014"].entries()) {
    await api("consumables/use", post({ cardId: "066", targetCardId }));
    assert.equal(await copies(api, "066", "normal"), 1, "066 card is never deleted on depletion");
    if (idx < 2) {
      await api("widgets/interact", post({ cardId: "036", action: "repair_start", targetCardId: "066" }));
      tick(16 * 60 * MIN + 1000);
      await api("widgets/interact", post({ cardId: "036", action: "repair_claim" }));
    }
  }
  await api("widgets/interact", post({ cardId: "036", action: "repair_start", targetCardId: "066" }));
  tick(16 * 60 * MIN + 1000);
  await api("widgets/interact", post({ cardId: "036", action: "repair_claim" }));
  await assert.rejects(
    () => api("consumables/use", post({ cardId: "066", targetCardId: "021" })),
    (error) => error.code === "SLIMMING_TARGET_LIMIT",
  );
  const { bookState } = (await store.get()).profiles.hunter;
  assert.deepEqual(bookState.slimmingAppliedIds, ["006", "011", "014"]);
  for (const cid of ["006", "011", "014"]) {
    assert.equal(bookState.v5Affixes[cid]?.unlocked?.find((a) => a.id === "expand")?.rank, "A");
  }

  // 071 uses 1/1 -> 0/1, keeps card intact, recovers via 036 in 24h
  await api("consumables/use", post({ cardId: "071" }));
  assert.equal(await copies(api, "071", "normal"), 1);
  await api("widgets/interact", post({ cardId: "036", action: "repair_start", targetCardId: "071" }));
  tick(24 * 60 * MIN + 1000);
  await api("widgets/interact", post({ cardId: "036", action: "repair_claim" }));
  await api("consumables/use", post({ cardId: "071" }));
  const after071 = (await store.get()).profiles.hunter.bookState;
  assert.equal(after071.activeOverlays.find((o) => o.kind === "pheromone_extra_draw")?.chargesLeft, 2);
});

test("vaults/claim harvests every ready vault, persists, and refuses with no vault in Book!", async () => {
  const { api, store } = hunter({
    coins: 5,
    book: {
      deck: ["022"],
      cardAffixes: { "022": { unlocked: [], equipped: [] } },
      vaults: { "022": { anchor: NOW - 10 * MIN, banked: 0, packs: 0, stored: 0 } },
    },
  });
  const me = await api("auth/me");
  assert.equal(me.adventure.harvestReady, true);
  assert.equal(me.adventure.vaults[0].amount, 20);

  const res = await api("vaults/claim", post());
  assert.equal(res.claimed, true);
  assert.equal(res.coinDelta, 20);
  assert.equal(res.coins, 25);
  assert.equal(res.harvest.totalCoins, 20);
  assert.deepEqual(res.harvest.vaults, [{ cardId: "022", name: "四次元腹袋", amount: 20 }]);
  assert.equal(typeof res.serverTime, "string");
  assert.equal(res.session.coins, 25);
  assert.equal(res.session.adventure.vaults[0].amount, 0);
  assert.equal(res.session.adventure.stats.harvests, 1);
  assert.equal((await api("auth/me")).coins, 25, "persisted");
  assert.equal((await store.get()).profiles.hunter.bookState.stats.harvestCoinsTotal, 20);

  const bare = hunter({ coins: 5 });
  await assert.rejects(
    () => bare.api("vaults/claim", post()),
    (err) => err instanceof GameApiError && err.code === "POCKET_LOCKED" && err.status === 409,
  );
});

test("pocket/claim (legacy alias) keeps the old fields on top of the harvest", async () => {
  const { api, tick } = hunter({
    coins: 0,
    book: { deck: ["022"], cardAffixes: { "022": { unlocked: [], equipped: [] } }, vaults: { "022": { anchor: NOW, banked: 0 } } },
  });
  const empty = await api("pocket/claim", post());
  assert.equal(empty.claimed, false);
  assert.equal(empty.claimedCharges, 0);
  assert.equal(empty.earnedCoins, 0);
  assert.equal(empty.coinDelta, 0);
  assert.equal(empty.pocket.unlocked, true);

  tick(11 * MIN);
  const res = await api("pocket/claim", post());
  assert.equal(res.claimed, true);
  assert.equal(res.claimedCharges, 2);
  assert.equal(res.earnedCoins, 20);
  assert.equal(res.coins, 20);
  assert.equal(res.pocket.charges, 0);
  assert.equal(res.pocket.activeInBook, true);
  assert.ok(res.pocket.nextInMs > 0 && res.pocket.nextInMs < 5 * MIN, "the partial charge is kept");
  assert.ok(res.harvest);
  assert.deepEqual(res.pocket, res.session.pocket);
});

test("book/sever needs 014 in Book! and persists the board", async () => {
  const collection = { "014|normal": 1, "003|normal": 1 };
  const off = hunter({ collection });
  await assert.rejects(
    () => off.api("book/sever", post({ cardId: "003", on: true })),
    (err) => err instanceof GameApiError && err.code === "SEVER_INVALID" && err.status === 409 && err.details?.reason === "inactive",
  );

  const { api } = hunter({ collection, book: { deck: ["014"] } });
  const res = await api("book/sever", post({ cardId: "003", on: true }));
  assert.deepEqual(res.severed, ["003"]);
  assert.equal(res.coinDelta, 0);
  assert.deepEqual(res.session.adventure.sever.cards, ["003"]);
  assert.deepEqual((await api("auth/me")).bookState.severed, ["003"]);
  const back = await api("book/sever", post({ cardId: "003", on: false }));
  assert.deepEqual(back.severed, []);
});

test("genie/wish spends one 015 wish per copy", async () => {
  const { api } = hunter({ coins: 10, collection: { "015|normal": 1 } });
  assert.equal((await api("auth/me")).adventure.genie.wishes, 1);
  const res = await api("genie/wish", post({ choice: "coins" }));
  assert.deepEqual(res.wish, { choice: "coins", coins: 260 });
  assert.equal(res.coinDelta, 260);
  assert.equal(res.coins, 270);
  assert.equal(res.session.adventure.genie.wishes, 0);
  assert.equal(await copies(api, "015"), 1, "the genie card stays in the binder");
  await assert.rejects(() => api("genie/wish", post({ choice: "coins" })), (err) => err.code === "GENIE_NO_WISH" && err.status === 409);
  assert.equal((await api("auth/me")).coins, 270);
});

test("spells/cast consumes a copy through spellsUsed only", async () => {
  const { api } = hunter({ collection: { "1032|normal": 1 } });
  const before = (await api("auth/me")).adventure.spells.find((s) => s.id === "1032");
  assert.equal(before.count, 1);
  const res = await api("spells/cast", post({ spellId: "1032" }));
  assert.equal(res.cast.spellId, "1032");
  assert.ok(res.cast.text.length > 0);
  assert.ok(res.coinDelta >= 0);
  assert.equal(res.session.adventure.spells.some((s) => s.id === "1032"), false);
  assert.equal(res.session.bookState.spellsUsed["1032"], 1);
  assert.equal(await copies(api, "1032"), 1, "the collection never regresses");
  await assert.rejects(() => api("spells/cast", post({ spellId: "1032" })), (err) => err.code === "SPELL_UNAVAILABLE");
  await assert.rejects(() => api("spells/cast", post({ spellId: "1014" })), (err) => err.code === "SPELL_WRONG_PHASE" && err.status === 400);
});

test("battle/action plays a duel to the end and settles the loot", async () => {
  const { api } = hunter({ coins: 0, collection: { "1005|normal": 1, "1014|normal": 1 } });
  const start = await api("spells/cast", post({ spellId: "1005" }));
  assert.ok(start.cast.battle);
  assert.ok(start.session.adventure.battle);
  const res = await api("battle/action", post({ kind: "spell", spellId: "1014" }));
  assert.equal(res.ended, true);
  assert.equal(res.outcome.result, "win");
  assert.equal(res.battle, null);
  assert.ok(Array.isArray(res.log) && res.log.length > 0);
  assert.ok(res.coins >= 0 && res.coinDelta >= 0);
  assert.equal(res.session.adventure.battle, null);
  assert.equal(res.session.adventure.stats.battlesWon, 1);
  await assert.rejects(() => api("battle/action", post({ kind: "flee" })), (err) => err.code === "NO_BATTLE" && err.status === 409);
});

test("battle/action flee keeps the wallet and the binder non-negative", async () => {
  const { api } = hunter({ coins: 3, collection: { "1005|normal": 1 } });
  await api("spells/cast", post({ spellId: "1005" }));
  let res = null;
  for (let turn = 0; turn < 20; turn += 1) {
    res = await api("battle/action", post({ kind: "flee" }));
    assert.ok(res.coins >= 0);
    if (res.ended) break;
  }
  assert.equal(res.ended, true);
  assert.equal((await api("auth/me")).adventure.battle, null);
  for (const entry of (await api("collection")).cards) assert.ok(entry.copies > 0);
});

test("event/choose walks an event to its end", async () => {
  const { api } = hunter({ coins: 200, collection: { "1039|normal": 1 } });
  const start = await api("spells/cast", post({ spellId: "1039" }));
  let view = start.cast.event;
  assert.ok(view && view.choices.length >= 2);
  let res = null;
  for (let step = 0; step < 5 && view; step += 1) {
    const choice = view.choices.find((c) => c.enabled);
    res = await api("event/choose", post({ choiceId: choice.id }));
    assert.ok(typeof res.outcome.text === "string");
    assert.ok(res.coins >= 0);
    view = res.event;
  }
  assert.equal(res.ended, true);
  assert.equal(res.session.adventure.event, null);
  assert.equal(res.session.adventure.stats.eventsDone, 1);
  await assert.rejects(() => api("event/choose", post({ choiceId: "x" })), (err) => err.code === "NO_EVENT" && err.status === 409);
});

test("relics/salvage turns duplicates into gold dust and always keeps one copy", async () => {
  const { api } = hunter({
    collection: { "003|normal": 3 },
    book: { adventure: { relics: [{ id: "gold_dust_bag", value: 0, since: NOW }], goldDust: 0 } },
  });
  const res = await api("relics/salvage", post({ cardId: "003", variant: "normal", count: 2 }));
  assert.ok(res.salvage.grams > 0);
  assert.equal(res.salvage.goldDust, res.salvage.grams);
  assert.equal(res.session.adventure.goldDust, res.salvage.grams);
  assert.equal(await copies(api, "003"), 1);
  await assert.rejects(
    () => api("relics/salvage", post({ cardId: "003", variant: "normal", count: 1 })),
    (err) => err.code === "SALVAGE_INVALID",
  );
  assert.equal(await copies(api, "003"), 1, "a refused salvage writes nothing");

  const noBag = hunter({ collection: { "003|normal": 3 } });
  await assert.rejects(() => noBag.api("relics/salvage", post({ cardId: "003", count: 1 })), (err) => err.code === "RELIC_REQUIRED");
});

test("retired vouchers convert once, even above the old cap, and cannot reopen wilds", async () => {
  const { api } = hunter({
    book: {
      unlockedPacks: ["relic", "wilds"], pendingUnlocks: ["wilds"],
      freePacks: { relic: 98, wilds: 3 },
    },
  });
  for (let load = 0; load < 2; load++) {
    const me = await api("auth/me");
    assert.deepEqual(me.adventure.pendingUnlocks, []);
    assert.deepEqual(me.adventure.freePacks, { relic: 104 });
    assert.deepEqual(me.bookState.unlockedPacks, ["relic"]);
    assert.ok(!me.adventure.packLadder.some(pack => pack.id === "wilds"));
  }
  await assert.rejects(() => api("packs/wilds/open", post()), err => err.code === "PACK_NOT_FOUND");
  const open = await api("packs/relic/open", post());
  assert.equal(open.freePackUsed, true);
  assert.deepEqual((await api("auth/me")).adventure.freePacks, { relic: 103 });
});

test("adventure/ack clears the unlock banner but keeps the pack and its gift", async () => {
  const { api } = hunter({
    book: { unlockedPacks: ["relic", "adventure", "spell"], pendingUnlocks: ["spell"], freePacks: { spell: 1 } },
  });
  assert.deepEqual((await api("auth/me")).adventure.pendingUnlocks, ["spell"]);
  const res = await api("adventure/ack", post({ kind: "unlock", packId: "spell" }));
  assert.equal(res.coinDelta, 0);
  assert.deepEqual(res.session.adventure.pendingUnlocks, []);
  const me = await api("auth/me");
  assert.deepEqual(me.adventure.pendingUnlocks, []);
  assert.equal(me.adventure.packLadder.find((p) => p.id === "spell").unlocked, true);
  assert.equal(me.adventure.freePacks.spell, 1);
  await assert.rejects(() => api("adventure/ack", post({ kind: "bogus" })), (err) => err.code === "ACK_INVALID" && err.status === 400);
});

test("loading a save gifts newly reachable packs once and persists it", async () => {
  // 20 slot cards + 3 widget actions + 10 journeys + 80 widget coins: spell, pure_slot (dorias still waits for 180 spend / 90 widget coins!).
  const col = Object.fromEntries(
    ["003", "004", "006", "009", "011", "012", "018", "020", "021", "024", "025", "026", "027", "028", "029", "030", "032", "033", "034", "035"]
      .map((id) => [`${id}|normal`, 1]),
  );
  const { api, store } = hunter({
    collection: col,
    book: { stats: { widgetActions: 3, widgetCoinsTotal: 80, eventsDone: 10 } },
  });
  const me = await api("auth/me");
  assert.deepEqual(me.adventure.pendingUnlocks, ["spell", "pure_slot"]);
  assert.equal(me.adventure.freePacks.spell, 1);
  assert.equal(me.adventure.packLadder.find((p) => p.id === "dorias").unlocked, false);
  assert.equal(me.adventure.packLadder.find((p) => p.id === "rare").unlocked, false);
  const saved = (await store.get()).profiles.hunter.bookState;
  assert.deepEqual(saved.pendingUnlocks, ["spell", "pure_slot"]);
  const again = await api("auth/me");
  assert.equal(again.adventure.freePacks.spell, 1, "no second gift");
});

test("shop packs: 叠张 extras are flagged, replays keep the v4 shape, vouchers open for free", async () => {
  const { api } = hunter({
    coins: 100,
    book: {
      unlockedPacks: ["relic", "spell"],
      effects: { signpost: null, nextPack: { extraCards: 2, unownedBoost: false }, clue: null },
      freePacks: { spell: 1 },
    },
  });
  const open = await api("packs/relic/open", { method: "POST", headers: { "Idempotency-Key": "extra-1" }, body: { count: 1 } });
  assert.equal(open.cards.length, 3);
  assert.equal(open.extraDraws, 2);
  assert.equal(open.pack.cardsPerPack, 1);
  assert.deepEqual(open.cards.map((c) => Boolean(c.extra)), [false, true, true]);
  assert.ok(open.cards.every((c) => Array.isArray(c.rolledAffixes) || c.type === "spell"));
  for (const key of ["bookTriggers", "instantEvents", "instantCoins", "freePacksGranted", "newlyUnlockedPacks", "relicEvents", "relicText", "coinDelta", "freePackUsed", "session"]) {
    assert.ok(key in open, `response carries ${key}`);
  }
  assert.equal("bookSettlement" in open, false);
  assert.equal(open.session.bookState.effects.nextPack.extraCards, 0, "the one-shot effect is spent");
  assert.equal((await api("collection")).totalCopies, 1 + 3);

  const replay = await api("packs/relic/open", { method: "POST", headers: { "Idempotency-Key": "extra-1" }, body: { count: 1 } });
  assert.equal(replay.replayed, true);
  assert.deepEqual(replay.cards.map((c) => [c.id, Boolean(c.extra)]), open.cards.map((c) => [c.id, Boolean(c.extra)]));
  assert.equal(replay.extraDraws, 2);
  assert.equal(replay.coinDelta, open.coinDelta);
  assert.equal(replay.coins, open.coins);
  await assert.rejects(
    () => api("packs/relic/open", { method: "POST", headers: { "Idempotency-Key": "extra-2" }, body: { count: 3 } }),
    (err) => err.code === "FIXED_PACK_SIZE",
  );

  const free = await api("packs/spell/open", { method: "POST", headers: { "Idempotency-Key": "voucher-1" } });
  assert.equal(free.freePackUsed, true);
  assert.equal(free.pack.cost, 0);
  assert.ok(free.coinDelta >= 0);
  assert.equal(free.session.adventure.freePacks.spell, undefined);
  const history = (await api("history")).openings;
  assert.equal(history.length, 2);
  assert.deepEqual(history.find((o) => o.pack.id === "relic").cards.map((c) => Boolean(c.extra)), [false, true, true]);
});

test("luck always accrues: risk dice and card eggs move luck without 013 in Book!", async () => {
  const { api } = hunter({ luck: 10, collection: { "025|normal": 1, "003|normal": 1 }, book: { deck: ["025"] } });
  const me = await api("auth/me");
  assert.equal(me.luckVisible, false);
  assert.equal(me.passbookActive, false);
  const roll = await api("luck/event", post({ event: "risk_dice" }));
  assert.equal(roll.luck, roll.nextLuck);
  assert.notEqual(roll.luck, 10);
  const egg = await api("luck/event", post({ event: "card_egg", cardId: "003" }));
  assert.equal(egg.luckDelta, 6);
  assert.equal((await api("auth/me")).luck, egg.luck);
});

test("025 rolls advance the journey without leveling the die, even across a full leveling curve", async () => {
  const { api, tick } = hunter({
    collection: { "025|normal": 1, "032|normal": 1 },
    book: { deck: ["025", "032"] },
    random: () => 0.5,
  });
  const start = await api("auth/me");
  for (let i = 0; i < 18; i += 1) {
    if (i >= start.dice.charges) tick(start.dice.intervalMs);
    const roll = await api("luck/event", post({ event: "risk_dice" }));
    if (i === 0) assert.equal(roll.eventGauge.current, 12);
  }
  const after = await api("auth/me");
  assert.equal(after.bookState.stats.widgetActions, 18);
  assert.deepEqual(after.bookState.cardExp, start.bookState.cardExp);
  assert.equal(await copies(api, "025"), 1);

  // Explicit growth rewards still work, and the next roll must keep them intact.
  await api("consumables/use", post({ cardId: "032", targetCardId: "025" }));
  assert.equal((await api("auth/me")).bookState.cardExp["025"], 1);
  tick(start.dice.intervalMs);
  await api("luck/event", post({ event: "risk_dice" }));
  assert.equal((await api("auth/me")).bookState.cardExp["025"], 1);
});

test("025 preserves spent charges and partial recovery when removed and re-equipped", async () => {
  const { api, tick } = hunter({ collection: { "025|normal": 1 }, book: { deck: ["025"] }, random: () => 0.99 });
  const roll = await api("luck/event", post({ event: "risk_dice" }));
  assert.equal(roll.isLucky, false);
  await api("book/deck", post({ deck: ["022"] }));
  tick(MIN);
  const back = await api("book/deck", post({ deck: ["025"] }));
  assert.equal(back.dice.charges, roll.dice.charges);
  assert.equal(back.dice.nextInMs, MIN);
  assert.equal(back.bookState.cardExp["025"] ?? 0, 0);
  tick(MIN);
  assert.equal((await api("auth/me")).dice.charges, roll.dice.maxCharges);
});

test("memory codes export the 022 vault's real charges", async () => {
  const { api } = hunter({
    book: { deck: ["022"], vaults: { "022": { anchor: NOW - 7 * MIN, banked: 0 } } },
    extra: { coinAccrualAt: NOW - 24 * 60 * MIN },
  });
  await api("auth/me");
  const { memoryCode } = await api.exportMemoryCard();
  assert.equal(decodeMemoryCode(memoryCode).progress.pocketCharges, 1);
});

test("v6 E2E (Local): simplified widgets, zero-CD preset rename/swap, peaceful first-spell meetings, and explicit Arena tutorial duel", async () => {
  const { api } = hunter({
    coins: 200,
    collection: { "022|normal": 1, "049|normal": 1, "051|normal": 1, "037|normal": 1, "032|normal": 1 },
    book: {
      deck: ["022", "049", "051"],
      unlockedPacks: ["relic", "adventure", "spell"],
      firstSpellPackOpened: false,
      firstSpellDuelCompleted: false,
    },
  });

  // 1. Simplified 051 掌上飞龙 single-button CD refresh + 049 passive gold buff
  const fly = await api("widgets/interact", post({ cardId: "051", action: "primary" }));
  assert.ok(fly.eventGauge.current >= 10);
  assert.ok(fly.session.adventure.activeBuffs.some((b) => b.cardId === "049"));

  // 2. Neutral presets support custom renaming & ZERO global 3-minute swap cooldown!
  const renamed = await api("presets/rename", post({ presetId: "preset_2", name: "我的速刷组" }));
  assert.equal(renamed.presets.preset_2.name, "我的速刷组");
  const saved = await api("book/deck", post({ deck: ["022", "049", "051"], presetId: "preset_2", enforceCooldown: true }));
  assert.equal(saved.book.activePresetId, "preset_2");
  const instantSwap = await api("book/deck", post({ deck: ["022", "037"], presetId: "preset_1", enforceCooldown: true }));
  assert.equal(instantSwap.book.activePresetId, "preset_1");

  // 3. Consumable 032 黄莺糖 feeds +1 copy growth to 049
  const candy = await api("consumables/use", post({ cardId: "032", targetCardId: "049" }));
  assert.equal(candy.widget.meta.remaining, 4);

  // 4. First Spell Pack deterministically opens 1015 念视 + 1021 强夺 + 1039 同行 and spotlights EventProgressBar
  const sp = await api("packs/spell/open", { method: "POST", headers: { "Idempotency-Key": "v6-first-spell" }, body: {} });
  assert.deepEqual(sp.cards.map((c) => c.id), ["1015", "1021", "1039"]);
  assert.equal(sp.session.adventure.firstSpellPackOpened, true);
  assert.equal(sp.session.adventure.eventGauge.ready, true);
  assert.equal(sp.session.adventure.eventGauge.spotlightActive, true);

  // 5. The mandatory Bisky intro is presented first, even for the first-pack
  // spotlight. It is free, peaceful, and leaves the spotlight untouched.
  const intro = await api("events/trigger", post({ interactive: true }));
  assert.equal(intro.event?.id, "story_bisky_trial");
  assert.equal(intro.journey?.storyId, "story_bisky_trial");
  assert.equal(intro.battle, null);
  assert.equal(intro.event?.choices.length, 3);
  const introChoice = intro.event.choices.find((choice) => choice.enabled !== false);
  assert.ok(introChoice, "Bisky intro must expose an enabled choice");
  const introDone = await api("event/choose", post({ choiceId: introChoice.id }));
  assert.equal(introDone.ended, true);
  assert.equal(introDone.battle, null);
  assert.equal(introDone.session.adventure.firstSpellDuelCompleted, false);
  assert.equal(introDone.session.adventure.eventGauge.current, sp.session.adventure.eventGauge.current);
  assert.equal(introDone.session.adventure.eventGauge.spotlightActive, true);
  assert.ok(introDone.session.bookState.islandMap.unlockedSites.includes("nen_arena"));

  // 6. The spotlight now becomes a peaceful collector meeting with choices;
  // it records an invitation instead of constructing a live battle.
  const trig = await api("events/trigger", post({ interactive: true }));
  assert.equal(trig.journey?.meetingId, "collector");
  assert.match(trig.event?.title || "", /集卡客/u);
  assert.equal(trig.battle, null);
  const collectorChoice = trig.event.choices.find((choice) => choice.enabled !== false);
  assert.ok(collectorChoice, "collector meeting must expose an enabled choice");
  const meetingDone = await api("event/choose", post({ choiceId: collectorChoice.id }));
  assert.equal(meetingDone.ended, true);
  assert.equal(meetingDone.battle, null);
  assert.equal(meetingDone.session.adventure.firstSpellDuelCompleted, true);
  assert.ok(meetingDone.session.adventure.nenArena.known.includes("collector"));
  const invitation = meetingDone.session.adventure.arenaDuels.find((entry) => entry.npcId === "arrogant_riverbank_collector");
  assert.ok(invitation, "collector invitation must persist after the peaceful meeting");
  assert.equal(invitation.tutorial, true);

  // 7. Only explicit arena/accept starts the original tutorial duel carrying
  // the unowned A-rank creature.
  const accepted = await api("arena/accept", post({ npcId: invitation.npcId }));
  assert.equal(accepted.battle?.name, "河滩上的傲慢集卡客");
  assert.equal(accepted.battle?.pouch.cards.length, 3);
  assert.equal(accepted.battle?.tutorial, true);

  // 8. Play scripted 1015 念视 -> 1021 强夺 (target index 0) -> 1039 同行 guaranteed escape keeping 050!
  const peek = await api("battle/action", post({ kind: "spell", spellId: "1015" }));
  assert.equal(peek.ended, false);
  assert.equal(peek.battle.pouch.cards[0].id, "050");
  assert.ok(peek.battle.pouch.cards[0].v5SubAffix?.id, "revealed A-rank prize card exposes its pre-rolled sub-affix");
  const expectedAffix = peek.battle.pouch.cards[0].v5SubAffix;
  const rob = await api("battle/action", post({ kind: "spell", spellId: "1021", targetPouchIndex: 0 }));
  assert.equal(rob.ended, false);
  assert.equal(rob.battle.loot.cards[0].v5SubAffix?.id, expectedAffix.id);
  const esc = await api("battle/action", post({ kind: "spell", spellId: "1039" }));
  assert.equal(esc.ended, true);
  assert.equal(esc.outcome.result, "escaped");
  assert.ok(esc.outcome.cards.some((c) => c.id === "050"), "stole & escaped with unowned A-rank partner 050!");
  assert.equal(esc.outcome.newCards.length, 1, "outcome.newCards highlights the brand-new stolen card");
  assert.equal(esc.outcome.newCards[0].id, "050");
  assert.equal(esc.outcome.newCards[0].v5SubAffix?.id, expectedAffix.id);
  assert.equal(esc.outcome.newCards[0].v5SubAffix?.rank, expectedAffix.rank);
  assert.ok(
    esc.session.bookState.v5Affixes["050"]?.unlocked?.some(
      (a) => a.id === expectedAffix.id && a.rank === expectedAffix.rank,
    ),
    "stolen card's pre-rolled sub-affix persists into bookState.v5Affixes",
  );
  assert.ok(esc.session.bookState.catalogUnlocked.includes("050"), "stolen card unlocks permanent catalog entry");
  assert.ok(esc.eventGauge.current >= 50, "1039 同行 escape advances EventGauge +50!");
});

test("v6 regressions: 025 dice parity across session & roll, 50% coupon consumes 1 per paid pack, and safe import timestamps", async () => {
  const { api } = hunter({
    coins: 500,
    collection: { "025|normal": 1, "027|normal": 1, "098|normal": 1 },
    book: {
      deck: ["025", "027", "098"],
      v5Affixes: { "025": { unlocked: [{ id: "capacity", rank: "S" }], equipped: ["capacity"] } },
      unlockedPacks: ["relic", "rare"],
      activeTempBuffs: [
        { id: "tb_027", cardId: "027", kind: "half_price_pack", label: "6 折购包券", detail: "下 1 包 6 折", accent: "sun", value: 40, chargesLeft: 1 },
        { id: "tb_098", cardId: "098", kind: "half_price_pack", label: "5 折购包券", detail: "下 1 包 5 折", accent: "sun", value: 50, chargesLeft: 1 },
      ],
    },
    extra: { diceAccrualAt: null },
  });

  // 025 dice parity: session.dice.maxCharges === book.riskDiceMaxCharges === 7
  const me = await api("session");
  assert.equal(me.dice.maxCharges, 7);
  assert.equal(me.book.riskDiceMaxCharges, 7);
  assert.equal(me.dice.charges, 7);

  const rolled = await api("luck/event", post({ event: "risk_dice" }));
  assert.equal(rolled.dice.maxCharges, 7);
  assert.equal(rolled.dice.charges, 6);

  // Paid pack honors 50% discount (exceeding legacy 30% cap) and consumes AT MOST ONE discount coupon per paid pack!
  const beforeCoins = (await api("session")).coins;
  const open = await api("packs/rare/open", { method: "POST", headers: { "Idempotency-Key": "disc-single-1" }, body: {} });
  assert.equal(open.pack.cost, 45, "rare pack 90 * (1 - 0.5) = 45");
  assert.ok(beforeCoins - open.coins <= 45, "wallet spent discounted 45 (or less with instant coin triggers)");
  const remainingCoupons = open.session.book.activeTempBuffs.filter((b) => b.kind === "half_price_pack");
  assert.equal(remainingCoupons.length, 1, "only the best single discount coupon was consumed");
  assert.equal(remainingCoupons[0].cardId, "027", "the second coupon remains intact for the next pack");
});

test("interactive hidden easter eggs: E2E trigger, persistence, and anti-abuse idempotency across all 6 eggs", async () => {
  const { api } = hunter({
    coins: 50,
    collection: {
      "163|normal": 1,
      "084|normal": 1,
      "14170|normal": 1,
      "091|normal": 1,
      "100|normal": 1,
      "1217|normal": 1,
      "008|normal": 1,
      "unnumbered-gold-dust-girl-guard|normal": 1,
      "046|normal": 1,
      "21449|normal": 1,
      "1008|normal": 1,
    },
    book: {
      blankMapProgress: 8,
      unlockedPacks: ["relic", "pure_slot"],
    },
  });

  // 1. 163 生病的村民 healed via 084 圣骑士的首饰 -> 263 + 25 coins, non-repeatable
  const heal = await api("easter-egg/trigger", post({ eggId: "heal_villager", cureId: "084" }));
  assert.equal(heal.coinDelta, 25);
  assert.equal(heal.egg.grantedCardId, "263");
  assert.equal(heal.session.bookState.villagerHealed, true);
  assert.ok((await api("collection")).cards.some((c) => c.cardId === "263"));
  await assert.rejects(
    () => api("easter-egg/trigger", post({ eggId: "heal_villager", cureId: "084" })),
    (err) => err.code === "EASTER_EGG_ALREADY_TRIGGERED" && err.status === 409,
  );

  // 2. 14170 汽油 fuels 091 模型王 -> consumes 1 copy (keeps catalogUnlocked!), advances eventGauge +200
  const fuel = await api("easter-egg/trigger", post({ eggId: "fuel_model_king" }));
  assert.equal(fuel.egg.eventProgressDelta, 200);
  assert.equal(fuel.eventGauge.ready, true);
  assert.ok(fuel.session.bookState.catalogUnlocked.includes("14170"), "14170 remains unlocked in dex");
  assert.equal((await api("collection")).cards.some((c) => c.cardId === "14170"), false, "1 copy consumed");
  await assert.rejects(
    () => api("easter-egg/trigger", post({ eggId: "fuel_model_king" })),
    (err) => err.code === "EASTER_EGG_REQUIREMENT" && err.status === 409,
  );

  // 3. 100 空白岛屿地图 at 8/8 -> grants 101 + pure_slot voucher, non-repeatable
  const map = await api("easter-egg/trigger", post({ eggId: "complete_blank_map" }));
  assert.equal(map.egg.grantedCardId, "101");
  assert.equal(map.session.bookState.blankMapCompleted, true);
  assert.equal(map.session.adventure.freePacks.pure_slot, 1);
  assert.ok((await api("collection")).cards.some((c) => c.cardId === "101"));
  await assert.rejects(
    () => api("easter-egg/trigger", post({ eggId: "complete_blank_map" })),
    (err) => err.code === "EASTER_EGG_ALREADY_TRIGGERED" && err.status === 409,
  );

  // 4. 1217 加路加打 x 008 不可思议之池 -> +15 coins first time, 0 on repeat
  const pond1 = await api("easter-egg/trigger", post({ eggId: "pond_companion" }));
  assert.equal(pond1.coinDelta, 15);
  assert.equal(pond1.egg.firstDiscovery, true);
  const pond2 = await api("easter-egg/trigger", post({ eggId: "pond_companion" }));
  assert.equal(pond2.coinDelta, 0);
  assert.equal(pond2.egg.firstDiscovery, false);

  // 5. 406 金粉少女护卫 x 046 金粉少女 -> +15 coins first time, 0 on repeat
  const guard1 = await api("easter-egg/trigger", post({ eggId: "guard_duty" }));
  assert.equal(guard1.coinDelta, 15);
  const guard2 = await api("easter-egg/trigger", post({ eggId: "guard_duty" }));
  assert.equal(guard2.coinDelta, 0);

  // 6. 21449 石头 x 1008 交换 -> +10 coins first time, 0 on repeat
  const stone1 = await api("easter-egg/trigger", post({ eggId: "stone_decoy" }));
  assert.equal(stone1.coinDelta, 10);
  const stone2 = await api("easter-egg/trigger", post({ eggId: "stone_decoy" }));
  assert.equal(stone2.coinDelta, 0);

  // 7. 163 healed via 1034 consumes 1 spell charge and blocks repeat via 1034
  const { api: apiSpell } = hunter({
    coins: 20,
    collection: { "163|normal": 1, "1034|normal": 1 },
  });
  const cureSpell = await apiSpell("easter-egg/trigger", post({ eggId: "heal_villager", cureId: "1034" }));
  assert.equal(cureSpell.coinDelta, 25);
  assert.equal(cureSpell.session.bookState.spellsUsed["1034"], 1);
  assert.equal(cureSpell.session.bookState.villagerHealed, true);

  // 8. Missing prerequisite fails cleanly without mutating state
  const { api: apiMissing } = hunter({ coins: 20, collection: { "163|normal": 1 } });
  await assert.rejects(
    () => apiMissing("easter-egg/trigger", post({ eggId: "heal_villager" })),
    (err) => err.code === "EASTER_EGG_REQUIREMENT" && err.status === 409,
  );
});

test("after 45 journeys a single 022 can reach and retrigger an event every 15 minutes without spending", async () => {
  const { api, tick } = hunter({
    book: {
      schemaVersion: 6, growthVersion: 2, deck: ["022"], stats: { eventsDone: 45 },
      widgets: { "022": { cardId: "022", charges: 0, accrualAt: NOW } },
      eventGauge: { ...createEmptyEventGauge(), max: 220, waitingSince: NOW,
        completedMainStoryIds: MAIN_STORY_EVENTS.map(s => s.id) },
    },
  });
  for (let i = 1; i <= 6; i++) {
    tick(5 * MIN);
    const harvest = await api("widgets/interact", post({ cardId: "022", action: "primary" }));
    assert.equal(harvest.eventGauge.ready, i % 3 === 0);
    assert.equal(harvest.widget.eventProgressDelta, i % 3 === 0 ? 190 : 15);
    const saved = await api("auth/me");
    assert.equal(saved.adventure.eventGauge.ready, i % 3 === 0);
    if (i % 3) continue;
    const trip = await api("events/trigger", post());
    assert.ok(trip.journey?.kind && trip.journey.kind !== "tv_preview");
    assert.equal(trip.eventGauge.ready, false);
    assert.equal(trip.eventGauge.waitingSince, NOW + i * 5 * MIN);
    await assert.rejects(api("events/trigger", post()), { code: "EVENT_GAUGE_NOT_READY" });
  }
});

test("saving after chapter 6 can reach chapter 7 without buying any packs", async () => {
  const { api, tick } = hunter({
    book: {
      schemaVersion: 6, growthVersion: 2, deck: ["022"], stats: { eventsDone: 45 },
      widgets: { "022": { cardId: "022", charges: 0, accrualAt: NOW } },
      eventGauge: { ...createEmptyEventGauge(), max: 220, waitingSince: NOW,
        completedMainStoryIds: [
          "story_02_wilds_forest",
          "story_03_spell_shop",
          "story_bisky_trial",
          "story_04_dorias_dice",
          "story_05_binder_page_4",
          "story_antokiba_rps",
          "story_06_specified_vault",
          "story_07_rare_auction",
        ] },
    },
  });
  for (let i = 1; i <= 7; i++) {
    tick(15 * MIN);
    const harvest = await api("widgets/interact", post({ cardId: "022", action: "primary" }));
    assert.equal(harvest.eventGauge.ready, true);
    const trip = await api("events/trigger", post());
    if (i <= 6) {
      assert.notEqual(trip.journey.kind, "main_story");
      assert.equal(trip.eventGauge.chapter7Journeys, i);
      assert.equal(trip.eventGauge.nextMainStoryId, i === 6 ? "story_09_specified_trio" : null);
    } else {
      assert.equal(trip.journey.storyId, "story_09_specified_trio");
      assert.equal(trip.journey.unlockPages, 5);
      assert.equal(trip.eventGauge.chapter7Journeys, undefined);
    }
  }
});

test("015 Genie route grants non-slot card once regular slots are complete, then grants missing full-art once all regular cards are collected", async () => {
  const regularSlots = CARD_CATALOG.filter((c) => c.type === "slot" && !RESERVED_EVENT_CARD_IDS.has(c.id)).map((c) => c.id);
  const nonSlots = CARD_CATALOG.filter((c) => (c.type === "item" || c.type === "spell") && !RESERVED_EVENT_CARD_IDS.has(c.id)).map((c) => c.id);
  const lastNonSlot = nonSlots[nonSlots.length - 1];
  const baseIds = [...regularSlots, ...nonSlots.slice(0, -1), "015"];
  const collection = Object.fromEntries(baseIds.map((id) => [`${id}|normal`, 1]));

  const { api, tick } = hunter({
    collection,
    book: {
      schemaVersion: 6,
      growthVersion: 2,
      deck: ["015"],
      catalogUnlocked: [...baseIds],
      catalogAltUnlocked: [...baseIds.filter((id) => id !== "022")],
    },
  });

  // First wish: regular slots are all collected, only 1 non-slot card remains -> grants lastNonSlot (normal).
  const first = await api("widgets/interact", post({ cardId: "015", action: "primary", choice: "card" }));
  assert.equal(first.widget.grantedCards[0]?.id, lastNonSlot);
  assert.equal(first.widget.grantedCards[0]?.variant, "normal");
  assert.equal(first.widget.meta?.genieWishTier, "non_slot");
  assert.ok(first.session.bookState.catalogUnlocked.includes(lastNonSlot));
  assert.equal(await copies(api, lastNonSlot, "normal"), 1);

  // Second wish (after cooldown): all 151 regular cards collected -> grants missing full-art (022 or lastNonSlot) as variant "alt".
  tick(15 * MIN);
  const second = await api("widgets/interact", post({ cardId: "015", action: "primary", choice: "card" }));
  const altGrant = second.widget.grantedCards[0];
  assert.equal(altGrant?.variant, "alt");
  assert.ok(altGrant?.id === "022" || altGrant?.id === lastNonSlot);
  assert.equal(second.widget.meta?.genieWishTier, "alt");
  assert.ok(second.session.bookState.catalogAltUnlocked.includes(altGrant.id));
  assert.equal(await copies(api, altGrant.id, "alt"), 1);
});

const tradeMap = { unlocked: true, gateVersion: 2, unlockedSites: ["masadora_shop", "antokiba_trade"] };
const tradeRequest = ({ day, revision }, params) => post({ day, revision, ...params });

test("Antokiba freezes quotes and sold flags, then rejects yesterday's shelf", async () => {
  await assert.rejects(hunter().api("trade/visit", post()), { code: "TRADE_LOCKED" });
  const mapWithoutTrade = { unlocked: true, gateVersion: 2, unlockedSites: ["masadora_shop", "antokiba_rps"] };
  await assert.rejects(
    hunter({ coins: 5000, book: { islandMap: mapWithoutTrade } }).api("trade/visit", post()),
    { code: "TRADE_LOCKED" },
  );
  const { api, tick } = hunter({ coins: 5000, book: { islandMap: tradeMap }, random: () => 0.25 });
  const first = (await api("trade/visit", post())).session.bookState.tradeShop;
  assert.equal(first.offers.length, 3);
  assert.deepEqual((await api("trade/visit", post())).session.bookState.tradeShop, first);
  const { cardId, variant, price } = first.offers.find(o => o.variant === "alt");
  const pick = { cardId, variant, expectedCost: price };
  await assert.rejects(api("trade/buy", tradeRequest(first, { ...pick, expectedCost: 1 })), { code: "TRADE_STALE" });
  await assert.rejects(api("trade/buy", tradeRequest(first, { ...pick, cardId: "S01" })), { code: "TRADE_UNAVAILABLE" });
  const bought = await api("trade/buy", tradeRequest(first, pick));
  const saved = bought.session.bookState.tradeShop;
  assert.equal(bought.coinDelta, -price);
  assert.equal(bought.session.coins, 5000 - price);
  assert.equal(await copies(api, cardId, variant), 1);
  assert.ok(bought.session.bookState.catalogAltUnlocked.includes(cardId));
  assert.ok(bought.session.bookState.catalogUnlocked.includes(cardId));
  assert.deepEqual(saved.offers, first.offers.map(o => ({ ...o, sold: o.cardId === cardId })));
  await assert.rejects(api("trade/buy", tradeRequest(first, pick)), { code: "TRADE_STALE" });
  await assert.rejects(api("trade/buy", tradeRequest(saved, pick)), { code: "TRADE_UNAVAILABLE" });
  assert.deepEqual((await api("auth/me")).bookState.tradeShop, saved);
  tick(24 * 60 * MIN);
  await assert.rejects(api("trade/buy", tradeRequest(saved, pick)), { code: "TRADE_STALE" });
  const next = (await api("trade/visit", post())).session.bookState.tradeShop;
  assert.notEqual(next.day, saved.day);
  assert.equal(next.offers.length, 3);
  assert.ok(next.offers.every(o => !o.sold && o.cardId !== cardId));
});

test("Antokiba sells gear directly outside the catalog and rejects the retired bag", async () => {
  const { api } = hunter({ coins: 4000, book: { islandMap: tradeMap }, random: () => 0 });
  const first = (await api("trade/visit", post())).session.bookState.tradeShop;
  const gearOrder = { itemId: "S01", expectedCost: 1680 };
  await assert.rejects(api("trade/buy", tradeRequest(first, { itemId: "bag", expectedCost: 120 })), { code: "TRADE_UNAVAILABLE" });
  const untouched = await api("auth/me");
  assert.equal(untouched.coins, 4000);
  assert.deepEqual(untouched.bookState.tradeShop, first);
  const gear = await api("trade/buy", tradeRequest(first, gearOrder));
  assert.equal(gear.coinDelta, -1680);
  assert.equal(gear.itemId, "S01");
  assert.equal(gear.cards.length, 0);
  assert.equal(gear.session.bookState.tradeShop.heavenEquipped, false);
  const equipped = await api("trade/use", tradeRequest(gear.session.bookState.tradeShop, { itemId: "S01" }));
  const shop = equipped.session.bookState.tradeShop;
  assert.equal(shop.heavenEquipped, true);
  await assert.rejects(api("trade/buy", tradeRequest(shop, { itemId: "S01", expectedCost: 1680 })), { code: "TRADE_UNAVAILABLE" });
  const ticket = await api("trade/buy", tradeRequest(shop, { itemId: "S02", expectedCost: 680 }));
  assert.equal(ticket.itemId, "S02");
  const removed = await api("trade/use", tradeRequest(ticket.session.bookState.tradeShop, { itemId: "S01" }));
  const after = removed.session.bookState;
  assert.equal(after.tradeShop.heavenEquipped, false);
  assert.deepEqual(after.tradeShop.stock, { S01: 1, S02: 1 });
  assert.equal(removed.session.coins, 1640);
  assert.ok(!after.catalogUnlocked.some(id => id.startsWith("S")));
  assert.equal(await copies(api, "S01"), 0);
  const poor = hunter({ book: { islandMap: tradeMap } }).api;
  const empty = (await poor("trade/visit", post())).session.bookState.tradeShop;
  await assert.rejects(poor("trade/buy", tradeRequest(empty, gearOrder)), { code: "INSUFFICIENT_COINS" });
  assert.deepEqual((await poor("auth/me")).bookState.tradeShop, empty);
});

test("S02 permanently enables paid ten-draw packs and rejects stale prices or repeat unlocks", async () => {
  const { api } = hunter({ coins: 5000, book: { islandMap: tradeMap }, random: () => 0.5 });
  const first = (await api("trade/visit", post())).session.bookState.tradeShop;
  await assert.rejects(api("trade/buy", tradeRequest(first, { itemId: "S02", expectedCost: 100 })), { code: "TRADE_STALE" });
  const purchase = await api("trade/buy", tradeRequest(first, { itemId: "S02", expectedCost: 680 }));
  assert.equal(purchase.coinDelta, -680);
  assert.equal(purchase.session.coins, 4320);
  assert.equal(purchase.itemId, "S02");
  const saved = purchase.session.bookState.tradeShop;
  assert.deepEqual(saved.stock, { S02: 1 });
  for (const id of ["S02", "S04", "S05", "bag"]) {
    await assert.rejects(api("trade/buy", tradeRequest(saved, { itemId: id, expectedCost: 100 })), { code: "TRADE_UNAVAILABLE" });
    await assert.rejects(api("trade/use", tradeRequest(saved, { itemId: id })), { code: "TRADE_INVALID_ITEM" });
  }
  await assert.rejects(api("trade/buy", tradeRequest(saved, { itemId: "S03", expectedCost: 100 })), { code: "TRADE_STALE" });
  const mirrorBuy = await api("trade/buy", tradeRequest(saved, { itemId: "S03", expectedCost: 220 }));
  assert.equal(mirrorBuy.coinDelta, -220);
  assert.equal(mirrorBuy.itemId, "S03");
  const afterMirror = mirrorBuy.session.bookState.tradeShop;
  assert.deepEqual(afterMirror.stock, { S02: 1, S03: 1 });
  await assert.rejects(api("trade/buy", tradeRequest(afterMirror, { itemId: "S03", expectedCost: 220 })), { code: "TRADE_UNAVAILABLE" });
  await assert.rejects(api("trade/use", tradeRequest(afterMirror, { itemId: "S03" })), { code: "TRADE_INVALID_ITEM" });
  await assert.rejects(api("packs/trade_ten/open", {
    ...post({ expectedCost: 100 }), headers: { "Idempotency-Key": "old-ten-price" },
  }), { code: "PACK_PRICE_CHANGED" });
  assert.equal((await api("auth/me")).coins, 4100);
  for (const n of [1, 2]) {
    const draw = await api("packs/trade_ten/open", {
      ...post({ expectedCost: 200 }), headers: { "Idempotency-Key": "paid-ten-" + n },
    });
    assert.equal(draw.cards.length, 10);
    assert.equal(draw.pack.cost, 200);
    assert.deepEqual(draw.session.bookState.tradeShop, afterMirror);
  }
  assert.deepEqual((await api("auth/me")).bookState.tradeShop.stock, { S02: 1, S03: 1 });
});

test("an older S02 stack grants the pass and keeps S03 while retired pocket items are discarded", async () => {
  const { api } = hunter({ book: {
    islandMap: tradeMap, tradeShop: { stock: { S01: 1, S02: 4, S03: 2, S04: 1, S05: 3 }, heavenEquipped: true },
  } });
  const shop = (await api("auth/me")).bookState.tradeShop;
  assert.deepEqual(shop.stock, { S01: 1, S02: 1, S03: 1 });
  assert.equal(shop.heavenEquipped, true);
});

test("an old quote upgrades in place exactly once, preserving the day and receipt", async () => {
  const old = {
    day: tradeDay(NOW), revision: 4, stock: { S02: 2 },
    offers: [
      { cardId: "003", variant: "normal", price: 493, sold: true },
      { cardId: "047", variant: "alt", price: 1309, sold: false },
      { cardId: "010", variant: "normal", price: 493, sold: false },
    ],
  };
  const { api } = hunter({ coins: 7000, book: { islandMap: tradeMap, tradeShop: old } });
  const request = tradeRequest(old, { cardId: "010", variant: "normal", expectedCost: 493 });
  await assert.rejects(api("trade/buy", request), { code: "TRADE_STALE" });
  const updated = (await api("trade/visit", post())).session.bookState.tradeShop;
  assert.equal(updated.revision, old.revision + 1);
  assert.deepEqual(updated.offers, [old.offers[0], { ...old.offers[1], price: 4300 }, { ...old.offers[2], price: 1400 }]);
  assert.deepEqual((await api("trade/visit", post())).session.bookState.tradeShop, updated);
  assert.deepEqual(updated.stock, { S02: 1 });
  await assert.rejects(api("trade/buy", request), { code: "TRADE_STALE" });
});

test("map cooldown survives reload across both RPS routes, with free continuation and one paid rematch", async () => {
  const siteId = "antokiba_rps";
  const { api, store, tick } = hunter({
    coins: 150, book: { islandMap: { unlocked: true, gateVersion: 2, unlockedSites: [siteId] } }, random: () => 0.05,
  });
  await api("map/rps-start", post());
  const draw = await api("map/rps-play", post({ hand: "rock" }));
  assert.equal(draw.match.drawsInRound, 1);
  const resumed = await api("map/minigame-start", post({ siteId }));
  assert.deepEqual(resumed.match, draw.match);
  assert.equal(resumed.coinDelta, 0);
  const loss = await api("map/rps-play", post({ hand: "scissors" }));
  assert.equal(loss.match.status, "eliminated");
  const reloaded = createLocalGameApi({ store, now: () => NOW });
  await assert.rejects(reloaded("map/minigame-play", post({ siteId, choice: "rock" })), { code: "MAP_MATCH_INACTIVE" });
  await assert.rejects(reloaded("map/minigame-start", post({ siteId })), { code: "MAP_COOLDOWN" });
  const retry = { siteId, retryFinishedAt: loss.match.finishedAt, expectedCost: 50 };
  const paid = await reloaded("map/minigame-start", post(retry));
  assert.equal(paid.coinDelta, -50);
  await assert.rejects(api("map/rps-start", post(retry)), { code: "MAP_RETRY_STALE" });
  assert.equal((await api("auth/me")).coins, 100);
  tick(2000);
  await api("map/rps-play", post({ hand: "scissors" }));
  await assert.rejects(api("map/rps-start", post(retry)), { code: "MAP_RETRY_STALE" });
  tick(10 * MIN - 1);
  await assert.rejects(api("map/rps-start", post()), { code: "MAP_COOLDOWN" });
  tick(1);
  const free = await api("map/rps-start", post());
  assert.equal(free.coinDelta, 0);
  assert.equal(free.match.round, 1);
  assert.equal(free.session.bookState.islandMap.rps.matchesPlayed, 3);
});

test("an already discovered landmark cannot return through a saved journey or an explicit event ID", async () => {
  const unlockedSites = ["masadora_shop", "antokiba_rps", "soufrabi_dodgeball", "dorias_casino", "nen_arena"];
  const { api } = hunter({
    random: () => 0.1,
    collection: Object.fromEntries(Array.from({ length: 30 }, (_, i) => [String(i + 1).padStart(3, "0") + "|normal", 1])),
    book: {
      islandMap: { unlocked: true, gateVersion: 2, unlockedSites: [...unlockedSites, "limeiro_quiz"] },
      adventure: { event: { engine: "journey", id: "dorias_triple_dice", nature: "fortune", node: "roll1" } },
      eventGauge: {
        ...createEmptyEventGauge(), current: 100, ready: true, nextMainStoryId: "story_antokiba_rps",
        completedMainStoryIds: [
          ...MAIN_STORY_EVENTS.filter(story => !story.unlockMapSiteId).map(story => story.id),
          "story_bisky_trial",
        ],
      },
    },
  });
  const before = await api("auth/me");
  assert.equal(before.bookState.adventure.event, null);
  assert.equal(before.adventure.eventGauge.nextMainStoryId, null);
  const next = await api("events/trigger", post({ interactive: true, eventId: "dorias_triple_dice" }));
  assert.ok(next.event?.id);
  assert.notEqual(next.event.id, "dorias_triple_dice");
  assert.equal(next.event.nature, "fortune");
  assert.deepEqual(next.session.bookState.islandMap.unlockedSites, unlockedSites);
  const resumed = await api("events/trigger", post({ interactive: true }));
  assert.equal(resumed.event.id, next.event.id);
});

test("battle/preset decouples duel page from active Book! page and preserves idle timers after duel ends", async () => {
  const col = {
    "022|normal": 1,
    "004|normal": 1,
    "084|normal": 1,
    "095|normal": 1,
    "1005|normal": 2,
    "1015|normal": 2,
    "1039|normal": 2,
  };
  const { api, tick } = hunter({
    collection: col,
    book: {
      firstSpellPackOpened: true,
      deck: ["022", "004"],
      activePresetId: "preset_1",
      presets: {
        preset_1: { id: "preset_1", name: "挂机开包", deck: ["022", "004"] },
        preset_2: { id: "preset_2", name: "对决武装", deck: ["084", "095"] },
        preset_3: { id: "preset_3", name: "配置 3", deck: [] },
      },
      widgets: { "022": { cardId: "022", charges: 0, accrualAt: NOW } },
      altMeter: { value: 10, max: 100, lastAccrualAt: NOW },
    },
  });

  tick(3 * MIN);
  // Start a duel via 1005 磁力
  const started = await api("spells/cast", post({ spellId: "1005" }));
  assert.ok(started.cast?.battle, "1005 starts a duel");
  assert.equal(started.cast.battle.duelPresetId, "preset_1");
  assert.equal(started.cast.battle.hasCloak, false);
  assert.equal(started.cast.battle.canSwitchPreset, true);

  // Switch THIS duel to preset_2 (对决武装 with 084 + 095) without touching active preset_1!
  const switched = await api("battle/preset", post({ presetId: "preset_2" }));
  assert.equal(switched.duelPresetId, "preset_2");
  assert.equal(switched.battle.duelPresetId, "preset_2");
  assert.equal(switched.battle.duelPresetName, "对决武装");
  assert.equal(switched.battle.hasCloak, true);
  assert.ok(switched.battle.activeArmory.some(a => a.id === "084"));
  assert.ok(switched.battle.activeArmory.some(a => a.id === "095"));

  // Active Book! page and its idle anchors MUST remain 100% untouched
  assert.equal(switched.session.bookState.activePresetId, "preset_1");
  assert.deepEqual(switched.session.bookState.deck, ["022", "004"]);
  assert.equal(switched.session.bookState.widgets["022"].accrualAt, NOW);
  assert.equal(switched.session.bookState.altMeter.lastAccrualAt, NOW);

  // Cast a spell -> preset switching locks once Turn 1 action begins
  const peeked = await api("battle/action", post({ kind: "spell", spellId: "1015" }));
  if (!peeked.ended) {
    assert.equal(peeked.battle.canSwitchPreset, false);
    await assert.rejects(api("battle/preset", post({ presetId: "preset_1" })), { code: "DUEL_PRESET_LOCKED" });
    // Escape with 095 cloak (100% flee)
    const fled = await api("battle/action", post({ kind: "flee" }));
    assert.equal(fled.ended, true);
  }

  // After duel ends, active page is STILL preset_1 with untouched idle anchors, and next duel remembers preset_2!
  const after = await api("auth/me");
  assert.equal(after.bookState.activePresetId, "preset_1");
  assert.deepEqual(after.bookState.deck, ["022", "004"]);
  assert.equal(after.bookState.duelPresetId, "preset_2");
  assert.equal(after.bookState.widgets["022"].accrualAt, NOW);
  assert.equal(after.bookState.altMeter.lastAccrualAt, NOW);

  const nextDuel = await api("spells/cast", post({ spellId: "1005" }));
  assert.equal(nextDuel.cast.battle.duelPresetId, "preset_2");
  assert.equal(nextDuel.cast.battle.hasCloak, true);
});

test("Aquamarine amplifies the adjoining Transport Ticket and the paid price agrees with Book!", async () => {
  for (const [deck, pct, expectedCost] of [
    [["074", "266", "022"], 6, 85],
    [["022", "673", "074", "266"], 6.12, 84],
    [["074", "022", "266"], 6, 85],
  ]) {
    const { api } = hunter({
      coins: 500, collection: { "074|normal": 1, "266|normal": 1, "673|normal": 1 },
      book: { deck, schemaVersion: 6, unlockedPacks: ["relic", "rare"] },
    });
    const initial = await api("session");
    assert.equal(initial.book.discountPct, pct);
    assert.equal(initial.book.discountRate, pct / 100);
    const paid = await api("packs/rare/open", post({ expectedCost }));
    assert.equal(paid.pack.cost, expectedCost, "the server charged the same amount Book! displayed");
    assert.equal(paid.session.coins, paid.coins, "the persisted wallet matches the opening response");
  }
});

test("074 scales shop passes at their whole-point thresholds and charges the displayed price", async () => {
  // One Lv.1 helper gives +1% of the discount. Three helpers, including two
  // zero-page cards, give +6.6% at Lv.7 and move all three passes up one point.
  for (const [id, xp, pct, cost] of [
    ["102", 0, 8, 83], ["110", 0, 12, 79], ["027", 0, 10, 81],
    ["102", 27, 9, 82], ["110", 27, 13, 78], ["027", 27, 11, 80],
  ]) {
    const deck = xp ? ["022", "030", "673", "074", id] : ["022", "074", id];
    const { api } = hunter({
      coins: 500, collection: { "074|normal": 1, "030|normal": 1, "673|normal": 1, [id + "|normal"]: 1 },
      book: { deck, cardExp: { "074": xp }, schemaVersion: 6, growthVersion: 3, unlockedPacks: ["relic", "rare"] },
    });
    const session = await api("session");
    assert.equal(session.book.auraLinks.find(link => link.fromCardId === "074")?.label,
      xp ? "挚友共鸣 +6.6%" : "挚友共鸣 +1%");
    assert.equal(session.book.discountPct, pct);
    const paid = await api("packs/rare/open", post({ expectedCost: cost }));
    assert.equal(paid.pack.cost, cost, "the server charged the same amount as the displayed pass");
    assert.equal(paid.session.coins, paid.coins);
  }
});

test("only the strongest valid matching coupon that actually reduced the price is spent", async () => {
  const coupon = (id, value, more = {}) => ({ kind: "reserved_discount", id, packId: "rare", value, chargesLeft: 1, ...more });
  const { api } = hunter({
    coins: 500, collection: { "110|normal": 1 },
    book: { deck: ["110"], schemaVersion: 6, unlockedPacks: ["relic", "rare"],
      activeTempBuffs: [coupon("weak", 10), coupon("expired", 75, { expiresAt: NOW - 1 }), coupon("best", 50),
        coupon("other", 70, { packId: "full_art" }), coupon("empty", 65, { chargesLeft: 0 })] },
  });
  const first = await api("packs/rare/open", post({ expectedCost: 45 }));
  assert.equal(first.pack.cost, 45);
  assert.deepEqual(first.session.book.activeTempBuffs.map(b => b.id), ["weak", "other"]);
  const second = await api("packs/rare/open", post({ expectedCost: 79 }));
  assert.equal(second.pack.cost, 79);
  assert.deepEqual(second.session.book.activeTempBuffs.map(b => b.id), ["weak", "other"]);
});

test("offline production settles once across reloads, with no retroactive capacity or coin grants", async () => {
  const { api, tick } = hunter({
    coins: 500, collection: { "047|normal": 1 },
    book: { deck: ["047", "022"], widgets: { "022": { cardId: "022", accrualAt: NOW - 60 * 60_000 } } },
  });
  assert.equal((await api("book/offline", post({ phase: "visible" }))).changed, false);
  assert.equal((await api("book/offline", post({ phase: "hidden" }))).changed, true);
  tick(1_000);
  assert.equal((await api("book/offline", post({ phase: "hidden" }))).changed, false);
  const resumed = await api("book/offline", post({ phase: "visible" }));
  assert.equal(resumed.session.book.widgets["022"].charges, 3, "preexisting online time only fills the ordinary bank");
  await api("book/offline", post({ phase: "hidden" }));
  tick(60 * 60_000);
  await api("auth/me");
  const full = await api("book/offline", post({ phase: "visible" }));
  assert.equal(full.session.book.widgets["022"].charges, 6);
  assert.equal(full.session.coins, 500);
  assert.equal((await api("book/offline", post({ phase: "visible" }))).changed, false);
  const claim = await api("widgets/interact", post({ cardId: "022" }));
  assert.match(claim.widget.statusText, /6 份/);
  assert.equal((await api("auth/me")).book.widgets["022"].charges, 0);
});

test("026 replaces the online 15% with 50% offline, and a reload cannot replay it", async () => {
  const { api, tick } = hunter({
    collection: { "026|normal": 1 }, book: { deck: ["026", "022"], widgets: { "022": { cardId: "022", accrualAt: NOW } } },
  });
  await api("book/offline", post({ phase: "hidden" }));
  tick(200_000);
  const { session } = await api("book/offline", post({ phase: "visible" }));
  assert.equal(session.book.widgets["022"].charges, 1);
  assert.equal(session.book.widgets["022"].accrualAt, NOW + 200_000);
  assert.equal((await api("auth/me")).book.widgets["022"].charges, 1);
});
