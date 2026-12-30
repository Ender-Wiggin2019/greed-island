import test from "node:test";
import assert from "node:assert/strict";
import bundledCards from "../../data/cards.json" with { type: "json" };
import {
  applyAdventureAction,
  applyAffixEquip,
  applyCollectionDelta,
  applyDeckSave,
  buildBookSession,
  isRuleError,
  prepareBookState,
  resolvePackOpen,
  settleOpenedPack,
} from "../adventure-actions.js";
import { toggleEquippedSubAffixV5 } from "../domain/sub-affixes.ts";
import { evaluateWidgetViews } from "../domain/widgets-engine.ts";
import { ECONOMY } from "../domain/economy-config.ts";
import { STARTER_PACK, findMilestonePack, packConfigs } from "../game-rules.js";

/* ---------- fixtures ---------- */

const CATALOG = bundledCards.map((card) => ({ ...card, id: String(card.id) }));
const catalogById = new Map(CATALOG.map((card) => [card.id, card]));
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

function owns(...ids) {
  return Object.fromEntries(ids.map((id) => [`${id}|normal`, 1]));
}

function v4State(overrides = {}) {
  return prepareBookState(
    { bookVersion: 2, rulesVersion: 4, deck: [], cardAffixes: {}, unlockedPacks: ["relic"], freePacks: {}, tutorial: { step: "done" }, ...overrides },
    { collection: overrides.collection || {}, catalogById, now: NOW },
  ).bookState;
}

function seedPreopenedArena(bookState) {
  bookState.eventGauge = {
    ...(bookState.eventGauge || {}),
    completedMainStoryIds: [...new Set([...(bookState.eventGauge?.completedMainStoryIds || []), "story_bisky_trial"])],
  };
  bookState.islandMap = {
    ...(bookState.islandMap || {}),
    unlocked: true,
    unlockedAt: bookState.islandMap?.unlockedAt ?? NOW,
    gateVersion: 2,
    unlockedSites: [...new Set([...(bookState.islandMap?.unlockedSites || []), "masadora_shop", "antokiba_rps", "nen_arena"])],
  };
  return bookState;
}

function ctxFor(bookState, collection, { coins = 0, luck = 0, now = NOW, random = seeded(7), paidPacksCount = 0 } = {}) {
  return { bookState, collection, catalogById, coins, luck, paidPacksCount, now, random };
}

/** Applies an action result the way the API layers do; returns the new wallet / collection. */
function commit(result, { coins, collection }) {
  const nextCoins = coins + result.coinDelta;
  assert.ok(nextCoins >= 0, `wallet went negative: ${coins} + ${result.coinDelta}`);
  const nextCollection = applyCollectionDelta(collection, result.collectionDelta);
  for (const [key, copies] of Object.entries(nextCollection)) assert.ok(copies > 0, `${key} has ${copies} copies`);
  return { coins: nextCoins, collection: nextCollection };
}

/* ---------- tutorial ---------- */

test("fresh profile tutorial: open → place → harvest → done, placing 022 primes +10 at once", () => {
  const { bookState, newlyUnlocked } = prepareBookState(null, { collection: {}, catalogById, legacy: { hasProgress: false }, now: NOW });
  assert.equal(bookState.rulesVersion, 4);
  assert.equal(bookState.tutorial.step, "open");
  assert.deepEqual(newlyUnlocked, []);
  assert.deepEqual(bookState.unlockedPacks, ["relic"]);

  // Starter (a gift): settles the pack, never places 022 and never moves luck.
  const settled = settleOpenedPack({
    bookState, pack: STARTER_PACK, draws: [{ id: "022", variant: "normal" }], collection: {}, catalogById,
    coins: 0, luck: 0, chargeCost: 0, isPaid: false, updateLuck: false, random: () => 0.5, now: NOW,
  });
  assert.equal(bookState.tutorial.step, "place");
  assert.deepEqual(bookState.deck, []);
  assert.deepEqual(settled.collectionDelta, [{ cardId: "022", variant: "normal", delta: 1 }]);
  assert.equal(settled.nextLuck, 0);
  assert.equal(settled.luckMeta, null);
  assert.equal(settled.draws[0].rolledAffixes.length, 0, "v5 never rolls legacy D/C/B/A universal affixes");
  assert.ok(
    settled.draws[0].v5SubAffix === null || ["A", "S", "SS"].includes(settled.draws[0].v5SubAffix?.rank),
    "v5 sub-affix is either clean blank or A/S/SS",
  );
  const collection = applyCollectionDelta({}, settled.collectionDelta);

  let session = buildBookSession({ bookState, collection, catalogById, coins: 100, now: NOW });
  assert.equal(session.pocket.unlocked, false);
  assert.equal(session.adventure.harvestReady, false);
  assert.equal(session.adventure.tutorial.step, "place");
  assert.throws(
    () => applyAdventureAction("vaults/claim", {}, ctxFor(bookState, collection, { coins: 100 })),
    (err) => isRuleError(err) && err.code === "POCKET_LOCKED" && err.status === 409,
  );

  // Step 2: place 022 → +10 ready immediately (neutral affixes for an exact total).
  bookState.cardAffixes["022"] = { unlocked: [], equipped: [] };
  const t1 = NOW + 1_000;
  assert.deepEqual(applyDeckSave(bookState, ["022"], { collection, catalogById, now: t1 }), { tutorialPrimed: true });
  assert.equal(bookState.tutorial.step, "harvest");
  session = buildBookSession({ bookState, collection, catalogById, coins: 100, now: t1 });
  assert.equal(session.pocket.unlocked, true);
  assert.equal(session.pocket.charges, 1);
  assert.equal(session.pocket.claimableCoins, 10);
  assert.equal(session.adventure.harvestReady, true);
  assert.equal(session.adventure.harvestPreview.expectedCoins, 10);
  const vault = session.adventure.vaults.find((v) => v.cardId === "022");
  assert.equal(vault.amount, 10);
  assert.equal(vault.nextAt, new Date(t1 + 5 * MIN).toISOString());

  // Step 3: harvest → done.
  const harvest = applyAdventureAction("vaults/claim", {}, ctxFor(bookState, collection, { coins: 100, now: t1 }));
  assert.equal(harvest.coinDelta, 10);
  assert.equal(harvest.response.claimed, true);
  assert.deepEqual(harvest.response.harvest.vaults, [{ cardId: "022", name: "四次元腹袋", amount: 10 }]);
  assert.equal(harvest.response.harvest.totalCoins, 10);
  assert.equal(harvest.response.claimedCharges, 1);
  assert.equal(bookState.tutorial.step, "done");
  assert.equal(bookState.stats.harvests, 1);
  assert.equal(bookState.stats.harvestCoinsTotal, 10);

  // Nothing left: a second claim is a no-op (no coins, no rev bump).
  const rev = bookState.rev;
  const empty = applyAdventureAction("vaults/claim", {}, ctxFor(bookState, collection, { coins: 110, now: t1 }));
  assert.equal(empty.coinDelta, 0);
  assert.equal(empty.response.claimed, false);
  assert.equal(empty.changed, false);
  assert.equal(bookState.rev, rev);

  // Replacing 022 later never re-primes the tutorial bonus.
  applyDeckSave(bookState, [], { collection, catalogById, now: t1 + 1_000 });
  assert.deepEqual(applyDeckSave(bookState, ["022"], { collection, catalogById, now: t1 + 2_000 }), { tutorialPrimed: false });
});

/* ---------- pack ladder ---------- */

test("ladder unlocks gift exactly once and queue the banner; adventure/ack clears it", () => {
  const collection = owns("022", "003", "004", "006", "009", "011", "012", "018", "020", "021"); // 10 non-spell kinds
  const first = prepareBookState(
    {
      bookVersion: 2,
      rulesVersion: 4,
      deck: [],
      unlockedPacks: ["relic"],
      freePacks: {},
      stats: { widgetActions: 2 },
      tutorial: { step: "done" },
    },
    { collection, catalogById, now: NOW },
  );
  assert.deepEqual(first.newlyUnlocked, ["spell"]);
  assert.ok(first.bookState.unlockedPacks.includes("spell"));
  assert.equal(first.bookState.freePacks.spell, 1);
  assert.deepEqual(first.bookState.pendingUnlocks, ["spell"]);

  // Reloading the saved state never gifts again.
  const again = prepareBookState(JSON.parse(JSON.stringify(first.bookState)), { collection, catalogById, now: NOW + MIN });
  assert.deepEqual(again.newlyUnlocked, []);
  assert.equal(again.bookState.freePacks.spell, 1);
  assert.deepEqual(again.bookState.pendingUnlocks, ["spell"]);

  const ack = applyAdventureAction("adventure/ack", { kind: "unlock", packId: "spell" }, ctxFor(again.bookState, collection));
  assert.equal(ack.coinDelta, 0);
  assert.deepEqual(ack.collectionDelta, []);
  assert.deepEqual(again.bookState.pendingUnlocks, []);
  assert.ok(again.bookState.unlockedPacks.includes("spell"));
  assert.equal(again.bookState.freePacks.spell, 1, "acknowledging the banner keeps the gift voucher");
  const ladder = buildBookSession({ bookState: again.bookState, collection, catalogById, now: NOW }).adventure.packLadder;
  assert.equal(ladder.find((p) => p.id === "spell").unlocked, true);
  assert.equal(ladder.find((p) => p.id === "rare").unlocked, false);

  assert.throws(
    () => applyAdventureAction("adventure/ack", { kind: "nope" }, ctxFor(again.bookState, collection)),
    (err) => err.code === "ACK_INVALID" && err.status === 400,
  );

  // Old saves that already had a pack unlocked keep it without back-pay.
  const old = prepareBookState(
    { bookVersion: 2, rulesVersion: 3, deck: [], unlockedPacks: ["relic", "spell"], freePacks: {} },
    { collection, catalogById, legacy: { hasProgress: true }, now: NOW },
  );
  assert.deepEqual(old.newlyUnlocked, []);
  assert.equal(old.bookState.freePacks.spell, undefined);
  assert.deepEqual(old.bookState.pendingUnlocks, []);
});

test("shop packs: lock / price checks throw before touching the state; the gift voucher is spent first", () => {
  const collection = owns("022");
  const bookState = v4State({ collection });
  const before = JSON.stringify(bookState);
  const pack = (id) => packConfigs().find((p) => p.id === id);
  const shop = (overrides) => resolvePackOpen({
    bookState, catalog: CATALOG, catalogById, collection, coins: 0, luck: 0, random: seeded(3), now: NOW, ...overrides,
  });
  assert.throws(() => shop({ pack: pack("rare"), coins: 999 }), (err) => err.code === "PACK_LOCKED" && err.details.packId === "rare");
  assert.throws(() => shop({ pack: pack("relic"), coins: 9 }), (err) => err.code === "INSUFFICIENT_COINS" && err.details.required === 10);
  assert.equal(JSON.stringify(bookState), before, "a refused open mutates nothing");

  bookState.freePacks.relic = 1;
  const free = shop({ pack: pack("relic"), coins: 0 });
  assert.equal(free.freePackUsed, true);
  assert.equal(free.chargeCost, 0);
  assert.equal(bookState.freePacks.relic, undefined);
  assert.ok(free.coinDelta >= 0);
  assert.equal(typeof free.nextLuck, "number", "shop packs always move the luck meter");
  assert.ok(free.luckMeta);
});

test("gift packs outside the ladder (milestones) never mint vouchers for unknown pack ids", () => {
  const collection = owns("022", "013");
  const bookState = v4State({ collection, deck: ["022"] });
  // A 连封 SS roll of 10 lands in the "same pack again" band (5–22%).
  bookState.cardAffixes["022"] = { unlocked: [{ id: "encore", rank: "SS" }], equipped: ["encore"] };
  const settled = settleOpenedPack({
    bookState, pack: findMilestonePack("milestone-passbook"), draws: [{ id: "013", variant: "normal" }],
    collection, catalogById, random: () => 0.1, now: NOW,
  });
  assert.ok(settled.instantEvents.some((e) => e.type === "free_pack" && e.cardId === "022"), "the encore proc fired");
  assert.equal(bookState.freePacks.relic, 1, "a gift pack's encore voucher is a basic pack");
  for (const id of Object.keys(bookState.freePacks)) {
    assert.ok(packConfigs().some((p) => p.id === id), `voucher for unknown pack ${id}`);
  }
});

test("a duplicate 025 still grants the last point toward max level 7", () => {
  const collection = owns("025");
  const bookState = v4State({ collection, deck: ["025"] });
  bookState.cardExp["025"] = 23;
  const opened = settleOpenedPack({
    bookState, collection, catalogById, pack: { id: "relic", cost: 10, cardsPerPack: 1 },
    draws: [{ id: "025", variant: "normal" }], isPaid: true, chargeCost: 10, now: NOW, random: () => 0.5,
  });
  assert.equal(opened.draws[0].dupExpGain, 1);
  assert.equal(opened.draws[0].newLevel, 7);
  assert.equal(bookState.cardExp["025"], 24);
});

test("pack-earned full-art growth is +3 on a first pull, duplicate, and bonus draw", () => {
  const pack = { id: "relic", cost: 10, cardsPerPack: 5 };
  const bookState = v4State();

  const first = settleOpenedPack({
    bookState,
    pack,
    draws: [{ id: "048", variant: "alt" }],
    collection: {},
    catalogById,
    chargeCost: 10,
    isPaid: true,
    now: NOW,
    random: () => 0.5,
  });
  assert.equal(first.draws[0].dupExpGain, 3);
  assert.equal(bookState.cardExp["048"], 3);

  const collection = applyCollectionDelta({}, first.collectionDelta);
  const duplicate = settleOpenedPack({
    bookState,
    pack,
    draws: [{ id: "048", variant: "alt" }],
    collection,
    catalogById,
    chargeCost: 10,
    isPaid: true,
    now: NOW + 1,
    random: () => 0.5,
  });
  assert.equal(duplicate.draws[0].dupExpGain, 3);
  assert.equal(bookState.cardExp["048"], 6);

  const bonus = settleOpenedPack({
    bookState,
    pack,
    draws: [{ id: "049", variant: "alt", extra: true }],
    collection,
    catalogById,
    chargeCost: 10,
    isPaid: true,
    now: NOW + 2,
    random: () => 0.5,
  });
  assert.equal(bonus.draws[0].dupExpGain, 3);
  assert.equal(bookState.cardExp["049"], 3);
});

test("multi-draw packs share one paid refund budget and free packs cannot chain 077 vouchers", () => {
  const collection = owns("022", "026", "077");
  const bookState = v4State({ collection, deck: ["077"] });
  // 026 is A-rank (maxExp = 27); 24 + 3 = 27 (maxed), then next 2 alt pulls overflow into paid refund budget
  bookState.cardExp["026"] = 24;
  const pack = packConfigs().find((entry) => entry.id === "relic");
  const draws = Array.from({ length: 3 }, () => ({ id: "026", variant: "alt" }));
  const settle = (isPaid) => settleOpenedPack({
    bookState, pack, draws, collection, catalogById, coins: 100,
    isPaid, isFreeVoucher: !isPaid, chargeCost: isPaid ? 8 : 0, random: () => 0.5, now: NOW,
  });
  const paid = settle(true);
  assert.equal(paid.coinDelta, -5);
  assert.equal(paid.freePacksGranted.rare, 1);
  const free = settle(false);
  assert.equal(free.coinDelta, 0);
  assert.equal(free.freePacksGranted.rare, undefined);
});

test("v6 harvests grant coins without converting the payout or triggers into card copies", () => {
  const deck = ["022", "045", "051"];
  const collection = owns(...deck);
  const bookState = v4State({ collection, deck });
  bookState.cardExp["051"] = 17;
  const claim = (now) => applyAdventureAction("vaults/claim", {}, ctxFor(bookState, collection, { now }));
  const first = claim(NOW + 15 * MIN);
  assert.ok(first.coinDelta >= 12);
  assert.deepEqual(first.response.harvest.expDelta, {});
  assert.deepEqual(bookState.cardExp, { "051": 17 });

  bookState.adventure.relics = [{ id: "bisky_notes", value: 0 }];
  claim(NOW + 20 * MIN);
  assert.deepEqual(bookState.cardExp, { "051": 18 }, "training notes still award their explicit +1");
});

test("v6 spell and duel outcomes keep win rewards separate from card growth", () => {
  const deck = ["039", "050", "089"];
  const collection = owns(...deck, "1005", "1014");
  const bookState = v4State({ collection, deck });
  const ctx = ctxFor(bookState, collection);
  applyAdventureAction("spells/cast", { spellId: "1005" }, ctx);
  const win = applyAdventureAction("battle/action", { kind: "spell", spellId: "1014" }, ctx);
  assert.equal(win.response.outcome.result, "win");
  assert.equal(bookState.stats.battlesWon, 1);
  assert.ok(win.coinDelta > 0);
  assert.deepEqual(bookState.cardExp, {});
  assert.deepEqual(win.bookTriggers, []);
});

test("V6 018 pricing reads 035's resolved mimic level on the real shop-open path", () => {
  const collection = owns("018", "035");
  const bookState = v4State({
    schemaVersion: 6,
    growthVersion: 3,
    collection,
    deck: ["018", "035"],
    cardExp: { "035": 32 },
    widgets: { "035": { cardId: "035", targetCardId: "018" } },
  });
  bookState.lastPack = { id: "relic", streak: 5 };

  const session = buildBookSession({ bookState, collection, catalogById, coins: 100, now: NOW });
  assert.equal(session.book.streakDiscount?.pct, 35, "Lv.1 physical 018 (20%) and Lv.7 035 mimic (18.5%, rounded) combine to 35%");
  assert.equal(session.book.streakDiscount?.deckRate, 0.352);

  const relic = packConfigs().find((entry) => entry.id === "relic");
  const opened = resolvePackOpen({
    bookState,
    pack: relic,
    catalog: CATALOG,
    catalogById,
    collection,
    coins: 100,
    luck: 0,
    random: () => 0.5,
    now: NOW,
  });
  assert.equal(opened.chargeCost, 6, "the same 35.2% V6 deck rate is consumed by the real open route");
  assert.equal(bookState.lastPack.streak, 6, "a paid open advances the same-pack streak after pricing");
});

test("V6 053 returns its minimum floor through the real shop-open path", () => {
  const collection = owns("053");
  const relic = packConfigs().find((entry) => entry.id === "relic");
  const open = (deck) => {
    const bookState = v4State({ schemaVersion: 6, growthVersion: 3, collection, deck });
    if (deck.includes("053")) {
      bookState.widgets["053"] = { cardId: "053", custom: { beetlePoints: ECONOMY.beetleSpend - 1 } };
    }
    const result = resolvePackOpen({
      bookState,
      pack: relic,
      catalog: CATALOG,
      catalogById,
      collection,
      coins: 100,
      luck: 0,
      random: () => 0.25,
      now: NOW,
    });
    return { result, bookState };
  };

  const baseline = open([]);
  const beetle = open(["053"]);
  assert.equal(beetle.result.coinDelta - baseline.result.coinDelta, ECONOMY.beetleMin);
  assert.equal(beetle.bookState.widgets["053"].custom.beetlePoints, 9, "the 240-coin ledger carries its remainder");
});

test("a full 24-card legacy vault combo cannot multiply its own previous payout", () => {
  const deck = [
    "022", "025", "084", "017", "031", "024", "051", "054", "068", "067", "035", "056",
    "002", "057", "039", "042", "043", "044", "064", "073", "076", "078", "079", "069",
  ];
  const collection = owns(...deck);
  const v5Affixes = Object.fromEntries(deck.map((id) => [
    id, { equipped: ["expand"], unlocked: [{ id: "expand", rank: "S" }] },
  ]));
  const cardExp = Object.fromEntries(deck.map((id) => [id, 56]));
  const bookState = v4State({ collection, schemaVersion: 6, v5Affixes, cardExp });
  applyDeckSave(bookState, deck, { collection, catalogById, now: NOW });
  // Exercise the legacy-only fallback. A real V6 widget has its own clock
  // and is intentionally tested against the workbench instead of this vault.
  delete bookState.widgets["022"];
  bookState.stats.lastHarvest = 1_000_000; // Existing wallet history predates the cap.

  for (const t of [NOW + 5 * MIN, NOW + 10 * MIN]) {
    const ctx = ctxFor(bookState, collection, { coins: 100, now: t, random: () => 0.5 });
    const { coinDelta, response } = applyAdventureAction("vaults/claim", {}, ctx);
    assert.equal(response.harvest.vaults[0].amount, 10);
    assert.equal(coinDelta, 40);
    assert.equal(bookState.stats.lastHarvest, 40);
    assert.ok(response.harvest.base < 200, "the previous payout never becomes the next principal");
  }
});

test("Book! accepts page-free and capacity-expanding cards at a full page budget", () => {
  const collection = owns("003", "011", "013", "014", "030", "035");
  const bookState = v4State({ collection });
  const full = ["003", "011", "013"];

  applyDeckSave(bookState, full, { collection, catalogById, now: NOW });
  assert.throws(
    () => applyDeckSave(bookState, [...full, "014"], { collection, catalogById, now: NOW }),
    (error) => error.code === "BOOK_OVER_CAPACITY",
  );

  applyDeckSave(bookState, [...full, "030"], { collection, catalogById, now: NOW });
  assert.deepEqual(bookState.deck, [...full, "030"]);

  applyDeckSave(bookState, [...full, "035"], { collection, catalogById, now: NOW });
  assert.deepEqual(bookState.deck, [...full, "035"]);
});

test("stereo pulls keep an independent permanent register and reject spoofed ordinary finishes", () => {
  const bookState = v4State({ catalogStereoUnlocked: [], catalogAltUnlocked: [] });
  const stereoPack = { id: "stereo_art", cost: 1480, cardsPerPack: 1 };
  const settled = settleOpenedPack({
    bookState,
    pack: stereoPack,
    draws: [{ id: "017", variant: "alt", stereo: true }],
    collection: {},
    catalogById,
    chargeCost: 1480,
    isPaid: true,
    now: NOW,
    random: () => 0.5,
  });
  assert.equal(settled.draws[0].stereo, true);
  assert.deepEqual(bookState.catalogStereoUnlocked, ["017"]);
  assert.ok(bookState.catalogUnlocked.includes("017"));
  assert.ok(bookState.catalogAltUnlocked.includes("017"));

  const ordinary = v4State({ catalogStereoUnlocked: [] });
  const ordinaryResult = settleOpenedPack({
    bookState: ordinary,
    pack: { id: "full_art", cost: 480, cardsPerPack: 1 },
    draws: [{ id: "017", variant: "alt", stereo: true }],
    collection: {},
    catalogById,
    chargeCost: 480,
    isPaid: true,
    now: NOW,
    random: () => 0.5,
  });
  assert.equal(ordinaryResult.draws[0].stereo, undefined);
  assert.deepEqual(ordinary.catalogStereoUnlocked, []);

  const unregistered = v4State({ catalogStereoUnlocked: [] });
  settleOpenedPack({
    bookState: unregistered,
    pack: stereoPack,
    draws: [{ id: "1001", variant: "alt", stereo: true }],
    collection: {},
    catalogById,
    chargeCost: 1480,
    isPaid: true,
    now: NOW,
    random: () => 0.5,
  });
  assert.deepEqual(unregistered.catalogStereoUnlocked, []);
});

test("stereo register restores base catalogue records and drops unknown IDs", () => {
  const { bookState } = prepareBookState(
    { catalogStereoUnlocked: ["017", "017", "bogus"], catalogUnlocked: [], catalogAltUnlocked: [] },
    { catalog: CATALOG, catalogById, collection: {}, now: NOW },
  );
  assert.deepEqual(bookState.catalogStereoUnlocked, ["017"]);
  assert.ok(bookState.catalogUnlocked.includes("017"));
  assert.ok(bookState.catalogAltUnlocked.includes("017"));
});

test("stereo shop opening charges normally and preserves queued ordinary-pack effects", () => {
  const bookState = v4State({
    unlockedPacks: ["relic", "stereo_art"],
    catalogUnlocked: ["017"],
    effects: { nextPack: { extraCards: 2, unownedBoost: true }, signpost: { cardId: "012", packsLeft: 1 } },
  });
  const result = resolvePackOpen({
    bookState,
    pack: { id: "stereo_art", name: "立体全幅包", cost: 1480, cardsPerPack: 1, filter: "stereo", forceAlt: true },
    expectedCost: 1480,
    catalog: CATALOG,
    catalogById,
    collection: {},
    coins: 1480,
    luck: 0,
    random: () => 0.4,
    now: NOW,
  });
  assert.equal(result.chargeCost, 1480);
  assert.equal(result.freePackUsed, false);
  assert.equal(result.draws.length, 1);
  assert.equal(result.draws[0].variant, "alt");
  assert.equal(result.draws[0].stereo, true);
  assert.ok(bookState.catalogStereoUnlocked.includes(result.draws[0].id));
  assert.equal(bookState.effects.nextPack.extraCards, 2);
  assert.equal(bookState.effects.signpost.packsLeft, 1);
  assert.equal(bookState.freePacks.stereo_art, undefined);
});

/* ---------- spells, battles, sever ---------- */

test("casting a spell consumes spellsUsed, never the collection copy", () => {
  let wallet = { coins: 0, collection: { ...owns("022"), "1032|normal": 1 } };
  const bookState = v4State({ collection: wallet.collection });
  const res = applyAdventureAction("spells/cast", { spellId: "1032" }, ctxFor(bookState, wallet.collection));
  assert.equal(res.response.cast.spellId, "1032");
  assert.equal(bookState.spellsUsed["1032"], 1);
  assert.equal(bookState.stats.spellsCast, 1);
  assert.ok(res.collectionDelta.every((c) => c.delta > 0), "a tool spell only ever adds cards");
  wallet = commit(res, wallet);
  assert.equal(wallet.collection["1032|normal"], 1, "the binder keeps the spell card");
  const spells = buildBookSession({ bookState, collection: wallet.collection, catalogById, now: NOW }).adventure.spells;
  assert.equal(spells.some((s) => s.id === "1032"), false, "no copies left to cast");
  assert.throws(
    () => applyAdventureAction("spells/cast", { spellId: "1032" }, ctxFor(bookState, wallet.collection)),
    (err) => err.code === "SPELL_UNAVAILABLE" && err.status === 409,
  );
});

test("first 1039 acquisition queues one persistent guide across reload, ack, spend, and re-obtain", () => {
  const initialCollection = {};
  const bookState = v4State();
  const first = settleOpenedPack({
    bookState,
    pack: { id: "spell", cost: 20, cardsPerPack: 1 },
    draws: [{ id: "1039", variant: "normal" }],
    collection: initialCollection,
    catalogById,
    now: NOW,
    random: () => 0.5,
  });
  const collected = applyCollectionDelta(initialCollection, first.collectionDelta);
  assert.equal(bookState.adventure.accompanyGuidePending, true);
  assert.ok(bookState.catalogUnlocked.includes("1039"));
  assert.equal(buildBookSession({ bookState, collection: collected, catalogById, now: NOW }).adventure.accompanyGuidePending, true);

  const inFlight = prepareBookState(JSON.parse(JSON.stringify(bookState)), { collection: collected, catalogById, now: NOW + 1 });
  assert.equal(inFlight.bookState.adventure.accompanyGuidePending, true, "an in-flight save keeps the guide pending");
  const ack = applyAdventureAction(
    "adventure/ack",
    { kind: "accompany-guide", expectedUserId: "player-1" },
    ctxFor(inFlight.bookState, collected),
  );
  assert.deepEqual(ack.response, {
    text: "",
    cards: [],
    packs: [],
    relicEvents: [],
    bookTriggers: [],
    newlyUnlockedPacks: [],
  });
  assert.equal(inFlight.bookState.adventure.accompanyGuidePending, undefined);
  const reloaded = prepareBookState(JSON.parse(JSON.stringify(inFlight.bookState)), { collection: collected, catalogById, now: NOW + 2 }).bookState;
  assert.equal(reloaded.adventure.accompanyGuidePending, undefined);

  const spent = applyAdventureAction(
    "spells/cast",
    { spellId: "1039", travelTarget: "random:event" },
    ctxFor(reloaded, collected, { random: () => 0.25 }),
  );
  assert.equal(reloaded.spellsUsed["1039"], 1, "using the spell spends its cast charge");
  assert.equal(spent.collectionDelta.length, 0, "spell use does not remove the binder copy");

  const afterReobtain = settleOpenedPack({
    bookState: reloaded,
    pack: { id: "spell", cost: 20, cardsPerPack: 1 },
    draws: [{ id: "1039", variant: "normal" }],
    collection: {},
    catalogById,
    now: NOW + 3,
    random: () => 0.5,
  });
  assert.ok(afterReobtain.collectionDelta.some((change) => change.cardId === "1039" && change.delta === 1));
  assert.equal(reloaded.adventure.accompanyGuidePending, undefined, "re-obtaining a spent card does not reopen the guide");

  const oldRecorded = v4State({ catalogUnlocked: ["1039"] });
  settleOpenedPack({
    bookState: oldRecorded,
    pack: { id: "spell", cost: 20, cardsPerPack: 1 },
    draws: [{ id: "1039", variant: "normal" }],
    collection: {},
    catalogById,
    now: NOW,
    random: () => 0.5,
  });
  assert.equal(oldRecorded.adventure.accompanyGuidePending, undefined, "old recorded saves do not prompt");
});

test("battles: fleeing or winning never drives coins or copies negative", () => {
  for (let seed = 1; seed <= 40; seed += 1) {
    const random = seeded(seed);
    let wallet = { coins: seed % 3 === 0 ? 0 : 7 * seed, collection: { ...owns("022"), "1005|normal": 1 } };
    const bookState = v4State({ collection: wallet.collection });
    const start = applyAdventureAction("spells/cast", { spellId: "1005" }, ctxFor(bookState, wallet.collection, { coins: wallet.coins, random }));
    assert.ok(start.response.cast.battle, "磁力 opens a duel");
    wallet = commit(start, wallet);
    let ended = false;
    for (let turn = 0; turn < 20 && !ended; turn += 1) {
      const res = applyAdventureAction("battle/action", { kind: "flee" }, ctxFor(bookState, wallet.collection, { coins: wallet.coins, random }));
      wallet = commit(res, wallet);
      ended = res.response.ended;
      if (ended) {
        assert.equal(res.response.battle, null);
        assert.ok(res.response.outcome);
      }
    }
    assert.equal(ended, true, `seed ${seed}: the duel ends within 8 turns`);
    assert.equal(bookState.adventure.battle, null);
  }

  // 1014 「离开」 wins outright; the win counts once.
  let wallet = { coins: 0, collection: { ...owns("022"), "1005|normal": 1, "1014|normal": 1 } };
  const bookState = v4State({ collection: wallet.collection });
  wallet = commit(applyAdventureAction("spells/cast", { spellId: "1005" }, ctxFor(bookState, wallet.collection)), wallet);
  const win = applyAdventureAction("battle/action", { kind: "spell", spellId: "1014" }, ctxFor(bookState, wallet.collection, { coins: wallet.coins }));
  assert.equal(win.response.ended, true);
  assert.equal(win.response.outcome.result, "win");
  assert.equal(bookState.stats.battlesWon, 1);
  assert.equal(bookState.spellsUsed["1014"], 1);
  wallet = commit(win, wallet);
  assert.equal(wallet.collection["1014|normal"], 1);
  assert.throws(
    () => applyAdventureAction("battle/action", { kind: "flee" }, ctxFor(bookState, wallet.collection)),
    (err) => err.code === "NO_BATTLE" && err.status === 409,
  );
});

test("v6 055 consumes only 3 grudge layers after the first real theft, and none after an empty theft", () => {
  const collection = owns("055", "1005", "1007", "1014");
  const bookState = v4State({
    schemaVersion: 6,
    growthVersion: 3,
    collection,
    deck: ["055"],
    widgets: { "055": { cardId: "055", custom: { grudge: 4 } } },
  });
  const ctx = ctxFor(bookState, collection, { coins: 100, random: () => 0.5 });
  applyAdventureAction("spells/cast", { spellId: "1005" }, ctx);
  bookState.adventure.battle.intent = { kind: "wall" };
  const stolen = applyAdventureAction("battle/action", { kind: "spell", spellId: "1007" }, ctx);
  if (!stolen.response.ended) applyAdventureAction("battle/action", { kind: "spell", spellId: "1014" }, ctx);
  assert.equal(bookState.widgets["055"].custom.grudge, 1, "4 layers leave 1 after one successful theft");

  const emptyBook = v4State({
    schemaVersion: 6,
    growthVersion: 3,
    collection,
    deck: ["055"],
    widgets: { "055": { cardId: "055", custom: { grudge: 3 } } },
  });
  const emptyCtx = ctxFor(emptyBook, collection, { coins: 100, random: () => 0.5 });
  applyAdventureAction("spells/cast", { spellId: "1005" }, emptyCtx);
  emptyBook.adventure.battle.pouch.cards = [];
  emptyBook.adventure.battle.intent = { kind: "wall" };
  applyAdventureAction("battle/action", { kind: "spell", spellId: "1007" }, emptyCtx);
  applyAdventureAction("battle/action", { kind: "spell", spellId: "1014" }, emptyCtx);
  assert.equal(emptyBook.widgets["055"].custom.grudge, 3, "an empty first theft leaves grudge untouched");
});

test("014 sever board only works while 断缘之剪 sits in Book!", () => {
  const collection = owns("014", "003", "011", "006");
  const bookState = v4State({ collection });
  assert.throws(
    () => applyAdventureAction("book/sever", { cardId: "003", on: true }, ctxFor(bookState, collection)),
    (err) => err.code === "SEVER_INVALID" && err.status === 409 && err.details.reason === "inactive",
  );
  assert.deepEqual(bookState.severed, []);

  applyDeckSave(bookState, ["014"], { collection, catalogById, now: NOW });
  const cut = applyAdventureAction("book/sever", { cardId: "003", on: true }, ctxFor(bookState, collection));
  assert.deepEqual(cut.response.severed, ["003"]);
  assert.deepEqual(buildBookSession({ bookState, collection, catalogById, now: NOW }).adventure.sever.cards, ["003"]);
  const second = applyAdventureAction("book/sever", { cardId: "011", on: true }, ctxFor(bookState, collection));
  assert.deepEqual(second.response.severed, ["003", "011"]);
  assert.throws(
    () => applyAdventureAction("book/sever", { cardId: "006", on: true }, ctxFor(bookState, collection)),
    (err) => err.details?.reason === "full",
  );
  assert.throws(
    () => applyAdventureAction("book/sever", { cardId: "000", on: true }, ctxFor(bookState, collection)),
    (err) => err.details?.reason === "not_regular",
  );
  const back = applyAdventureAction("book/sever", { cardId: "003", on: false }, ctxFor(bookState, collection));
  assert.deepEqual(back.response.severed, ["011"]);
  const backLast = applyAdventureAction("book/sever", { cardId: "011", on: false }, ctxFor(bookState, collection));
  assert.deepEqual(backLast.response.severed, []);
});

/* ---------- old saves ---------- */

test("an old v3 save with 022 in Book! keeps the pocket coins it accrued (coinAccrualAt 12 min ago)", () => {
  const collection = owns("022", "003", "046");
  const raw = {
    bookVersion: 2,
    rulesVersion: 3,
    deck: ["022", "003"],
    cardAffixes: { "022": { unlocked: [{ id: "gild", rank: "B" }], equipped: ["gild"] } },
    unlockedPacks: ["relic", "adventure", "wilds", "dorias", "rare", "spell"],
    freePacks: { adventure: 2, wilds: 2, relic: 1 },
    pendingUnlocks: ["wilds"],
    growth: { "003": 2 },
    diceStreak: 0,
    settledPacks: 40,
  };
  const { bookState, newlyUnlocked } = prepareBookState(raw, {
    collection, catalogById, paidPacksCount: 12, legacy: { coinAccrualAt: NOW - 12 * MIN, hasProgress: true }, now: NOW,
  });
  assert.equal(bookState.rulesVersion, 4);
  assert.equal(bookState.tutorial.step, "done");
  assert.deepEqual(bookState.deck, ["022", "003"]);
  assert.deepEqual(newlyUnlocked, []);
  // Old tickets retain their card counts, but neither pack can be unlocked again.
  assert.deepEqual(bookState.unlockedPacks, ["relic", "dorias", "rare", "spell"]);
  assert.deepEqual(bookState.pendingUnlocks, []);
  assert.equal(bookState.freePacks.wilds, undefined);
  assert.equal(bookState.freePacks.adventure, undefined);
  assert.equal(bookState.freePacks.relic, 11);
  assert.deepEqual(bookState.cardAffixes["022"].equipped, ["gilt"], "gild → gilt");
  assert.equal(Math.round(bookState.vaults["022"].banked * 10) / 10, 2.4);

  const session = buildBookSession({ bookState, collection, catalogById, coins: 50, paidPacksCount: 12, now: NOW });
  assert.equal(session.pocket.unlocked, true);
  assert.equal(session.pocket.charges, 2);
  assert.equal(session.pocket.claimableCoins, 20);
  assert.equal(Math.round(session.pocket.nextInMs / 1000), 180);

  // Normalizing the saved v4 state again is a no-op (no pointless writes, no double accrual).
  const reloaded = prepareBookState(JSON.parse(JSON.stringify(bookState)), {
    collection, catalogById, paidPacksCount: 12, legacy: { coinAccrualAt: NOW - 60 * MIN, hasProgress: true }, now: NOW,
  });
  assert.equal(JSON.stringify(reloaded.bookState), JSON.stringify(bookState));

  const claim = applyAdventureAction("pocket/claim", {}, ctxFor(bookState, collection, { coins: 50, paidPacksCount: 12 }));
  assert.equal(claim.response.claimed, true);
  assert.equal(claim.response.claimedCharges, 2);
  assert.deepEqual(claim.response.harvest.vaults, [{ cardId: "022", name: "四次元腹袋", amount: 20 }]);
  assert.ok(claim.coinDelta >= 20, `harvest pays at least the accrued 20, got ${claim.coinDelta}`);
  assert.equal(claim.coinDelta, claim.response.harvest.totalCoins);
});

test("an old save without 022 in Book! starts no vault from the legacy anchor", () => {
  const collection = owns("022", "003");
  const { bookState } = prepareBookState(
    { bookVersion: 2, rulesVersion: 3, deck: ["003"], cardAffixes: {}, unlockedPacks: ["relic", "adventure"] },
    { collection, catalogById, legacy: { coinAccrualAt: NOW - 60 * MIN, hasProgress: true }, now: NOW },
  );
  assert.equal(bookState.vaults["022"], undefined);
  const session = buildBookSession({ bookState, collection, catalogById, now: NOW });
  assert.equal(session.pocket.unlocked, false);
  assert.throws(() => applyAdventureAction("vaults/claim", {}, ctxFor(bookState, collection)), (err) => err.code === "POCKET_LOCKED");
});

test("heist overhaul integration: 1024 writes v5Affixes, armory buffs flow to activeArmory & muscle_duel_boost decrements after duel", () => {
  const collection = {
    "022|normal": 1,
    "057|normal": 1,
    "082|normal": 1,
    "087|normal": 1,
    "088|normal": 1,
    "094|normal": 1,
    "095|normal": 1,
    "711|normal": 1,
    "1024|normal": 1,
    "1039|normal": 1,
    "1015|normal": 1,
  };
  const { bookState } = prepareBookState(
    {
      deck: ["057", "082", "087", "088", "095"],
      activeOverlays: [
        {
          id: "ov-muscle",
          cardId: "070",
          kind: "muscle_duel_boost",
          label: "肌肉增强",
          detail: "下场对决伤害翻倍",
          accent: "coral",
          chargesLeft: 1,
          expiresAt: null,
        },
      ],
      firstSpellPackOpened: true,
      firstSpellDuelCompleted: true,
    },
    { collection, catalogById, now: NOW },
  );
  bookState.firstSpellPackOpened = true;
  bookState.firstSpellDuelCompleted = true;
  bookState.eventGauge = {
    current: 100,
    max: 100,
    overflowStored: 0,
    maxOverflow: 2,
    ready: true,
    lockedNextType: null,
    nextMainStoryId: null,
    spotlightActive: false,
    completedMainStoryIds: [
      "story_02_wilds_forest", "story_03_spell_shop", "story_04_dorias_dice", "story_05_binder_page_4",
      "story_06_specified_vault", "story_07_dorias_rare", "story_09_specified_trio", "story_10_grand_master",
    ],
  };
  seedPreopenedArena(bookState);

  // 1. 1024 看破 writes directly to bookState.v5Affixes
  const kRes = applyAdventureAction("spells/cast", { spellId: "1024", cardId: "022" }, ctxFor(bookState, collection));
  assert.ok(kRes.response.cast?.affix);
  assert.ok((bookState.v5Affixes?.["022"]?.unlocked || []).length >= 1, "1024 writes rolled sub-affix to v5Affixes");

  // 2. book/bind-cushion accepts legacy creatureId payload as well as targetCardId
  const cRes = applyAdventureAction("book/bind-cushion", { creatureId: "022" }, ctxFor(bookState, collection));
  assert.equal(cRes.response.cushionTargetId, "022");

  // 3. Dynamic duel from events/trigger records a canon invitation (never hardcoded wandering_hunter); explicit arena acceptance starts it with full armory mods + activeArmory
  const trig = applyAdventureAction("events/trigger", {}, { ...ctxFor(bookState, collection), random: () => 0.95 });
  assert.equal(trig.response.journey.kind, "duel");
  assert.equal(trig.response.battle, null);
  const accepted = applyAdventureAction(
    "arena/accept",
    { npcId: trig.response.journey.meetingId },
    { ...ctxFor(bookState, collection), random: () => 0.95 },
  );
  assert.equal(accepted.response.battle.npcId, trig.response.journey.meetingId);
  assert.notEqual(accepted.response.battle.npcId, "wandering_hunter");
  assert.ok(accepted.response.battle.activeArmory.length >= 4, "activeArmory exposes equipped Book! armory cards");
  assert.equal(accepted.response.battle.npcStatus.stunned, true, "088 不死的大金槌 stuns on Turn 1");
  assert.equal(accepted.response.battle.player.fortress, true, "087 信念之盾 opens with fortress");
  assert.equal(accepted.response.battle.fleeChance, 100, "095 秘密斗篷 grants 100% flee");

  // 4. Escaping with 1039 ends duel, advances EventGauge +50, and consumes 070 muscle_duel_boost!
  const esc = applyAdventureAction("battle/action", { kind: "spell", spellId: "1039" }, ctxFor(bookState, collection));
  assert.equal(esc.response.ended, true);
  assert.equal(esc.response.outcome.result, "escaped");
  assert.ok(esc.response.eventGauge.current >= 50);
  assert.equal((bookState.activeOverlays || []).some((o) => o.kind === "muscle_duel_boost"), false, "muscle_duel_boost consumed after duel");
});

test("v2 early-game pacing: spending 100 starter coins without Book! caretaking causes zero unlock-gift snowball, and free vouchers never advance paid counters or EventGauge", () => {
  const packs = packConfigs();
  const relic = packs.find((p) => p.id === "relic");
  {
    let coins = 100;
    let luck = 0;
    let paidPacksCount = 0;
    let collection = owns("022");
    const rng = seeded(2026);
    const { bookState } = prepareBookState(null, { collection, catalogById, now: NOW });
    for (let i = 0; i < 10; i += 1) {
      const res = resolvePackOpen({
        bookState,
        pack: relic,
        catalog: CATALOG,
        catalogById,
        collection,
        coins,
        luck,
        paidPacksCount,
        now: NOW,
        random: rng,
      });
      coins = Math.max(0, coins + res.coinDelta);
      luck = res.nextLuck;
      collection = applyCollectionDelta(collection, res.collectionDelta);
      if (!res.freePackUsed) paidPacksCount += 1;
      assert.deepEqual(res.newlyUnlockedPacks, [], "relic must not snowball-unlock without Book! caretaking");
    }
    assert.deepEqual(bookState.unlockedPacks, ["relic"]);
    assert.deepEqual(bookState.freePacks, {});
    assert.equal(bookState.stats.packCoinsSpent, 100);
    assert.equal(bookState.eventGauge.ready, true, "10 basic packs (15 progress each) prime early island journey right away");
    assert.equal(bookState.eventGauge.overflowStored, 1);
    assert.equal(bookState.eventGauge.current, 50);
  }

  // Opening a free voucher pack must NOT advance eventGauge, storyPackCounter, packCoinsSpent, or paid pity!
  const collection = owns("022");
  const { bookState } = prepareBookState(
    {
      bookVersion: 2,
      rulesVersion: 4,
      deck: [],
      unlockedPacks: ["relic", "wilds"],
      freePacks: { wilds: 1 },
      eventGauge: { current: 20, max: 100, overflowStored: 0, maxOverflow: 2, ready: false, completedMainStoryIds: ["story_02_wilds_forest", "story_03_spell_shop", "story_04_dorias_dice", "story_05_binder_page_4", "story_06_specified_vault", "story_07_rare_auction"] },
      storyPackCounter: 3,
      tutorial: { step: "done" },
    },
    { collection, catalogById, now: NOW },
  );
  const freeOpen = resolvePackOpen({
    bookState,
    pack: relic,
    catalog: CATALOG,
    catalogById,
    collection,
    coins: 0,
    luck: 0,
    paidPacksCount: 9, // would hit 10-pack 013 hard pity if free vouchers counted!
    now: NOW,
    random: () => 0.999,
  });
  assert.equal(freeOpen.freePackUsed, true);
  assert.equal(bookState.eventGauge.current, 20, "free voucher must not advance eventGauge");
  assert.equal(bookState.storyPackCounter, 3, "free voucher must not increment storyPackCounter");
  assert.equal(bookState.stats.packCoinsSpent, 0, "free voucher must not inflate packCoinsSpent");
  assert.ok(!freeOpen.draws.some((d) => d.id === "013"), "free voucher must not trigger 10-pack 013 hard pity");
});

test("E-H cards strip cleanly from legacy decks/presets, never roll sub-affixes, and 607 still pays +15 coins on draw", () => {
  const collection = owns("022", "163", "572", "607", "21449");
  const { bookState } = prepareBookState(
    {
      bookVersion: 2,
      rulesVersion: 4,
      deck: ["022", "572", "163"],
      presets: {
        preset_1: { id: "preset_1", name: "配置 1", deck: ["022", "572", "163"] },
        preset_2: { id: "preset_2", name: "配置 2", deck: ["21449", "022"] },
        preset_3: { id: "preset_3", name: "配置 3", deck: ["607"] },
      },
      tutorial: { step: "done" },
    },
    { collection, catalogById, now: NOW },
  );
  assert.deepEqual(bookState.deck, ["022"]);
  assert.deepEqual(bookState.presets.preset_1.deck, ["022"]);
  assert.deepEqual(bookState.presets.preset_2.deck, ["022"]);
  assert.deepEqual(bookState.presets.preset_3.deck, []);

  // Pulling 163 (plain E-H) records catalogUnlocked without rolling v5Affixes or cardExp;
  // pulling 607 pays its explicit card-face +15 coins without rolling Book! affixes.
  const settled = settleOpenedPack({
    bookState,
    pack: { id: "relic", cost: 10 },
    draws: [
      { id: "163", variant: "normal" },
      { id: "607", variant: "normal" },
    ],
    catalogById,
    collection: owns("022"),
    luckBefore: 0,
    luckAfter: 10,
    chargeCost: 10,
    freePackUsed: false,
    now: NOW,
    random: () => 0.01,
  });
  assert.ok(bookState.catalogUnlocked.includes("163"));
  assert.ok(bookState.catalogUnlocked.includes("607"));
  assert.equal(bookState.v5Affixes?.["163"], undefined);
  assert.equal(bookState.v5Affixes?.["607"], undefined);
  assert.equal(settled.instantCoins, 15);
});

test("extra-card draws carry the triggering effect name in extraSource and reset nextPack cleanly", () => {
  const packs = packConfigs();
  const relic = packs.find((p) => p.id === "relic");
  const collection = owns("022", "044", "1031");
  const { bookState } = prepareBookState(
    {
      bookVersion: 2,
      rulesVersion: 4,
      deck: ["044"],
      cardExp: { "044": 12 },
      unlockedPacks: ["relic"],
      tutorial: { step: "done" },
      activeOverlays: [
        {
          id: "pheromone-extra-draw",
          cardId: "071",
          kind: "pheromone_extra_draw",
          label: "费洛蒙 · 多开 (2包)",
          detail: "接下来 2 个卡包必定额外多开 +1 张卡",
          accent: "pink",
          chargesLeft: 2,
        },
      ],
    },
    { collection, catalogById, now: NOW },
  );

  // Cast 1031 解析 to queue +1 extra card with its spell source recorded.
  applyAdventureAction("spells/cast", { spellId: "1031" }, ctxFor(bookState, collection));
  assert.equal(bookState.effects.nextPack.extraCards, 1);
  assert.deepEqual(bookState.effects.nextPack.extraSources, ["咒语「解析」"]);

  // random = 0.01 triggers awakened 044 (+1), pheromone overlay (+1), and 1031 nextPack (+1).
  const opened = resolvePackOpen({
    bookState,
    pack: relic,
    catalog: CATALOG,
    catalogById,
    collection,
    coins: 200,
    luck: 0,
    paidPacksCount: 1,
    random: () => 0.01,
    now: NOW,
  });

  const extras = opened.draws.filter((d) => d.extra);
  assert.equal(extras.length, 3);
  assert.match(extras[0].extraSource, /千面奇才/);
  assert.equal(extras[1].extraSource, catalogById.get("071")?.name || "费洛蒙剂");
  assert.equal(extras[2].extraSource, "咒语「解析」");
  assert.deepEqual(bookState.effects.nextPack, { extraCards: 0, unownedBoost: false });
});

test("v6 workbench and legacy claim routes share the same accrual in either order", () => {
  for (const legacy of ["vaults/claim", "pocket/claim"]) {
    for (const modernFirst of [true, false]) {
      const collection = owns("022");
      const bookState = v4State({ collection, schemaVersion: 6, deck: ["022"],
        vaults: { "022": { banked: 2, anchor: NOW } },
        widgets: { "022": { cardId: "022", charges: 2, accrualAt: NOW } },
      });
      const ctx = ctxFor(bookState, collection);
      const modern = () => applyAdventureAction("widgets/interact", { cardId: "022", action: "primary" }, ctx);
      if (modernFirst) {
        assert.equal(modern().coinDelta, 32);
        assert.equal(applyAdventureAction(legacy, {}, ctx).coinDelta, 0);
      } else {
        assert.ok(applyAdventureAction(legacy, {}, ctx).coinDelta > 0);
        assert.throws(modern, { code: "NO_CHARGES" });
      }
    }
  }
});

test("zero allowance keeps ruby and tax intact, partial awards carry once without a second multiplier", () => {
  for (const [id, custom, gross] of [["076", { roamCoins: 30 }, 30], ["089", { taxPaid: 100 }, 16]]) {
    const collection = owns(id, "048");
    const bookState = v4State({ collection, schemaVersion: 6, deck: [id],
      economy: { availableCents: 0 }, widgets: { [id]: { cardId: id, custom: { ...custom } } },
    });
    const ctx = ctxFor(bookState, collection);
    const claim = () => applyAdventureAction("widgets/interact", { cardId: id, action: "primary" }, ctx);
    assert.equal(claim().coinDelta, 0);
    assert.deepEqual(bookState.widgets[id].custom, custom);
    bookState.economy.availableCents = 500;
    assert.equal(claim().coinDelta, 5);
    assert.equal(bookState.widgets[id].custom.pendingReturn, gross - 5);
    applyDeckSave(bookState, ["048", id], ctx);
    bookState.economy.availableCents = 5000;
    assert.equal(claim().coinDelta, gross - 5);
    assert.equal(bookState.widgets[id].custom.pendingReturn, 0);
  }
});

test("089 keeps previously earned tax above a lower preset cap, including partial 099 payouts", () => {
  for (const viaPanda of [false, true]) {
    const collection = owns("000", "089", "099");
    const bookState = v4State({ collection, schemaVersion: 6, deck: ["000", "089"],
      cardExp: { "089": 8 }, economy: { availableCents: 500 },
      widgets: { "089": { cardId: "089", custom: { taxPaid: 2500 } } },
    });
    const ctx = ctxFor(bookState, collection);
    const claim = (cardId = "089") => applyAdventureAction("widgets/interact", { cardId, action: "primary" }, ctx);
    const preview = () => evaluateWidgetViews(bookState, { now: NOW, cardIds: ["089"] })[0];
    assert.equal(preview().rawPreviewCoins, 360);
    assert.equal(claim().coinDelta, 5);
    assert.equal(bookState.widgets["089"].custom.pendingReturn, 355);
    applyDeckSave(bookState, ["089", "099"], ctx);
    bookState.economy.availableCents = viaPanda ? 30_000 : 48_000;
    assert.equal(preview().rawPreviewCoins, 330);
    assert.equal(preview().previewCoins, viaPanda ? 300 : 330);
    assert.equal(claim(viaPanda ? "099" : "089").coinDelta, viaPanda ? 300 : 330);
    const remaining = viaPanda ? 55 : 25;
    assert.equal(bookState.widgets["089"].custom.pendingReturn, remaining);
    bookState.economy.availableCents = 48_000;
    assert.equal(preview().previewCoins, remaining);
    assert.equal(claim().coinDelta, remaining);
    assert.equal(preview().ready, false);
    assert.throws(() => claim(), { code: "NO_TAX" });
  }
});

test("099 auto-claim debits tax separately and holds unpaid tax for a later claim", () => {
  const collection = owns("099", "089");
  const bookState = v4State({ collection, schemaVersion: 6, deck: ["099", "089"],
    economy: { availableCents: 300 }, widgets: { "089": { cardId: "089", custom: { taxPaid: 100 } } },
  });
  const ctx = ctxFor(bookState, collection);
  const result = applyAdventureAction("widgets/interact", { cardId: "099", action: "primary" }, ctx);
  assert.equal(result.coinDelta, 3);
  assert.equal(result.response.widget.meta.baseTip, 0);
  assert.equal(result.response.widget.meta.claimBonusCoins, 0);
  assert.equal(result.response.widget.eventProgressDelta, 0);
  assert.equal(bookState.economy.availableCents, 0);
  assert.equal(bookState.widgets["089"].custom.pendingReturn, 13);
});

test("applyAffixEquip allows unequipping down to empty, preserves expand on 2-slot swap, tolerates pre-existing overCapacity, and honors permanent catalogAltUnlocked", () => {
  // 1. Alt-art 023 with 2 unlocked affixes: unequipping both stays empty instead of snapping back to 2/2.
  {
    const collection = { "022|normal": 1, "023|normal": 7, "023|alt": 2 };
    const bookState = v4State({
      collection,
      schemaVersion: 6,
      deck: ["022", "023"],
      v5Affixes: {
        "023": {
          unlocked: [{ id: "haste", rank: "S" }, { id: "wander", rank: "A" }],
          equipped: ["haste", "wander"],
        },
      },
    });
    const ctx = ctxFor(bookState, collection);
    applyAffixEquip(bookState, { cardId: "023", equipped: ["wander"] }, ctx);
    assert.deepEqual(bookState.v5Affixes["023"].equipped, ["wander"]);
    applyAffixEquip(bookState, { cardId: "023", equipped: [] }, ctx);
    assert.deepEqual(bookState.v5Affixes["023"].equipped, []);
  }

  // 2. Full Book! with 023 holding [expand, haste] + unlocked wander: clicking wander preserves expand and succeeds.
  {
    const collection = {
      ...owns("022", "046", "003", "013"),
      "023|normal": 2,
      "023|alt": 1,
    };
    const bookState = v4State({
      collection,
      schemaVersion: 6,
      // basePages = 3; 022(1) + 046(1) + 003(1) + 023(0 via expand S) = 3/3 full
      deck: ["022", "046", "003", "023"],
      v5Affixes: {
        "023": {
          unlocked: [
            { id: "expand", rank: "S" },
            { id: "haste", rank: "S" },
            { id: "wander", rank: "A" },
          ],
          equipped: ["expand", "haste"],
        },
      },
    });
    const ctx = ctxFor(bookState, collection);
    const next = toggleEquippedSubAffixV5(bookState.v5Affixes["023"], "wander", true);
    assert.deepEqual(next, ["expand", "wander"]);
    applyAffixEquip(bookState, { cardId: "023", equipped: next }, ctx);
    assert.deepEqual(bookState.v5Affixes["023"].equipped, ["expand", "wander"]);
    // Explicitly dropping expand on a full deck still rejects with BOOK_OVER_CAPACITY.
    assert.throws(
      () => applyAffixEquip(bookState, { cardId: "023", equipped: ["wander"] }, ctx),
      { code: "BOOK_OVER_CAPACITY" },
    );
  }

  // 3. Pre-existing overCapacity (e.g. 4 paged cards in 3 base pages)
  //    must NOT block switching affixes on a card that does not worsen page deficit.
  {
    const collection = {
      ...owns("022", "046", "003", "013", "004"),
      "023|normal": 2,
      "023|alt": 1,
    };
    const bookState = v4State({
      collection,
      schemaVersion: 6,
      // 4 paged cards (022, 046, 003, 013) + 004(1) = 4/3 overCapacity when 004 drops expand
      deck: ["022", "046", "003", "013", "004"],
      v5Affixes: {
        "023": {
          unlocked: [
            { id: "haste", rank: "S" },
            { id: "wander", rank: "A" },
            { id: "fortune", rank: "A" },
          ],
          equipped: ["haste", "wander"],
        },
        "004": {
          unlocked: [
            { id: "expand", rank: "S" },
            { id: "haste", rank: "A" },
          ],
          equipped: ["haste"],
        },
      },
    });
    const overCtx = ctxFor(bookState, collection, { now: NOW });
    // Sanity check: 022(0p) + 046(1) + 003(1) + 013(1) + 004(1) = 4/3 overCapacity
    assert.equal(buildBookSession({ bookState, collection, catalogById, now: NOW }).book.overCapacity, true);
    // Switching off-deck 023 affixes succeeds even while deck is overCapacity
    applyAffixEquip(bookState, { cardId: "023", equipped: ["wander", "fortune"] }, overCtx);
    assert.deepEqual(bookState.v5Affixes["023"].equipped, ["wander", "fortune"]);
    // Equipping expand on in-deck 004 reduces overflow (fixes it to 3/3!) and succeeds
    applyAffixEquip(bookState, { cardId: "004", equipped: ["expand"] }, overCtx);
    assert.deepEqual(bookState.v5Affixes["004"].equipped, ["expand"]);
    // Dropping expand back off on an already-full/overCapacity deck still rejects if it worsens overflow
    bookState.deck.push("023"); // now 4/3 overCapacity
    assert.throws(
      () => applyAffixEquip(bookState, { cardId: "004", equipped: ["haste"] }, overCtx),
      { code: "BOOK_OVER_CAPACITY" },
    );
  }

  // 4. Permanent catalogAltUnlocked (physical alt copy = 0) still honors 2 sub-affix slots in applyAffixEquip.
  {
    const collection = { "022|normal": 1, "023|normal": 2 };
    const bookState = v4State({
      collection,
      schemaVersion: 6,
      deck: ["022"],
      catalogAltUnlocked: ["023"],
      v5Affixes: {
        "023": {
          unlocked: [
            { id: "haste", rank: "S" },
            { id: "wander", rank: "A" },
            { id: "fortune", rank: "A" },
          ],
          equipped: ["haste", "wander"],
        },
      },
    });
    const ctx = ctxFor(bookState, collection);
    applyAffixEquip(bookState, { cardId: "023", equipped: ["wander", "fortune"] }, ctx);
    assert.deepEqual(bookState.v5Affixes["023"].equipped, ["wander", "fortune"]);
  }
});

test("regression: vigor 068 doubles tapered widget coins cleanly, journey coin gains feed 056 photo studio, and 080+084 stays active in China daytime UTC+8", () => {
  // 1. 080 浮游石 + 084 圣骑士的首饰 at 10:00 UTC+8 (02:00 UTC — previously failed on UTC Workers!)
  const chinaMorning = Date.UTC(2026, 11, 15, 2, 0, 0); // 10:00 Beijing time
  const colPaladin = owns("080", "022", "046", "003", "013", "084");
  const paladinBook = v4State({
    collection: colPaladin,
    schemaVersion: 6,
    deck: ["080", "022", "046", "003", "013", "084"], // 5 paged - 2 floated in UTC+8 day = 3/3 active
  });
  const session = buildBookSession({ bookState: paladinBook, collection: colPaladin, catalogById, now: chinaMorning });
  assert.equal(session.book.overCapacity, false);
  assert.equal(session.book.hasPaladin, true, "084 must stay active in UTC+8 daytime even on UTC server");

  // 2. Journey event coin gain feeds lastBigCoinGain, and 056 replays without being crushed by recentOutput
  const now = 500_000_000;
  const colPhoto = owns("022", "056");
  const photoBook = v4State({
    collection: colPhoto,
    schemaVersion: 6,
    deck: ["022", "056"],
    economy: { availableCents: 2500, rubySpend: 0, stamps: 0, recentOutput: 4000, lastOutputAt: now },
    eventGauge: { current: 100, max: 100, ready: true, completedMainStoryIds: ["story_1_departure", "story_2_masadora", "story_3_spell_shop", "story_4_forest_duel", "story_5_dorias", "story_6_bisky_training", "story_7_soufrabi", "story_8_limero_quiz"] },
    firstSpellPackOpened: true,
    firstSpellDuelCompleted: true,
  });
  seedPreopenedArena(photoBook);
  const evRes = applyAdventureAction("events/trigger", { interactive: false }, ctxFor(photoBook, colPhoto, { now, random: () => 0.05 }));
  assert.ok(evRes.coinDelta > 0, "journey fortune awards coins");
  assert.ok(photoBook.stats.lastBigCoinGain >= evRes.coinDelta, "journey coins update lastBigCoinGain");
  const exposure = photoBook.stats.lastBigCoinGain;
  const replay = applyAdventureAction("widgets/interact", { cardId: "056", action: "primary" }, ctxFor(photoBook, colPhoto, { now, random: () => 0.5 }));
  assert.equal(replay.coinDelta, Math.round(exposure * 0.5));
  assert.equal(photoBook.stats.lastBigCoinGain || 0, 0);

  // 3. 068 vigor double-trigger doubles full WYSIWYG widget coins accurately
  const baseBook = v4State({
    collection: colPhoto,
    schemaVersion: 6,
    deck: ["022"],
    widgets: { "022": { cardId: "022", charges: 3, accrualAt: now } },
    economy: { availableCents: 2500, rubySpend: 0, stamps: 0 },
  });
  const vigorBook = structuredClone(baseBook);
  vigorBook.activeOverlays = [{
    id: "vigor-1",
    cardId: "068",
    kind: "vigor_double_trigger",
    label: "精力爆发",
    detail: "双倍触发",
    accent: "coral",
    expiresAt: now + 600_000,
    value: 1,
  }];
  const normalClaim = applyAdventureAction("widgets/interact", { cardId: "022", action: "primary" }, ctxFor(baseBook, colPhoto, { now, random: () => 0.5 }));
  const vigorClaim = applyAdventureAction("widgets/interact", { cardId: "022", action: "primary" }, ctxFor(vigorBook, colPhoto, { now, random: () => 0.5 }));
  assert.equal(vigorClaim.coinDelta, normalClaim.coinDelta * 2, "vigor potion must double actual settled coins");
  assert.match(vigorClaim.response.text, /双倍触发/);
});

test("prepareBookState initializes equipped eggs, deck swap preserves boosted egg time, and 099 reports warmed eggs", () => {
  const start = 600_000_000;
  const col = owns("099", "047", "022", "037", "089");
  // 1. Equipped egg without widget entry gets anchored on load
  const raw = { schemaVersion: 6, deck: ["047", "037"], widgets: {} };
  const prepared = prepareBookState(raw, { collection: col, catalog: CATALOG, catalogById, now: start }).bookState;
  assert.equal(prepared.widgets["037"]?.accrualAt, start);

  // 2. After 20m with 047 Lv.1 (+10%), swapping out 047 bakes 22m into pausedElapsedMs so progress never regresses
  const after20m = start + 20 * 60_000;
  applyDeckSave(prepared, ["037"], ctxFor(prepared, col, { now: after20m }));
  assert.equal(prepared.widgets["037"].custom?.pausedElapsedMs, 22 * 60_000);
  assert.equal(prepared.widgets["037"].accrualAt, after20m);

  // 3. Partial-rebate 099 claim (089 capped by return pool) still warms ready egg and preserves warmed-egg notice
  const rebatePanda = v4State({
    collection: col,
    schemaVersion: 6,
    deck: ["099", "089", "037"],
    widgets: {
      "089": { cardId: "089", custom: { taxPaid: 100 } },
      "037": { cardId: "037", progress: 1, accrualAt: start, cooldownUntil: 0 },
    },
    economy: { availableCents: 300, rubySpend: 0, stamps: 0 },
  });
  const pandaRes = applyAdventureAction("widgets/interact", { cardId: "099", action: "primary" }, ctxFor(rebatePanda, col, { now: start, random: () => 0.99 }));
  assert.equal(rebatePanda.widgets["037"].progress, 2);
  assert.match(pandaRes.response.text, /已温养奇蛋 ×1/);
});

test("buildBookSession and applyDeckSave honor permanent catalogAltUnlocked for 2nd-slot expand affixes", () => {
  const collection = { ...owns("022", "046", "003"), "023|normal": 2 };
  const bookState = v4State({
    collection,
    schemaVersion: 6,
    deck: ["022", "046", "003", "023"],
    catalogAltUnlocked: ["023"],
    v5Affixes: {
      "023": {
        unlocked: [{ id: "haste", rank: "S" }, { id: "expand", rank: "S" }],
        equipped: ["haste", "expand"],
      },
    },
  });
  const session = buildBookSession({ bookState, collection, catalogById, now: NOW });
  assert.equal(session.book.overCapacity, false);
  assert.equal(session.book.usedSlots, 3);
  assert.doesNotThrow(() => applyDeckSave(bookState, ["022", "046", "003", "023"], ctxFor(bookState, collection)));
});

function settleOne(bookState, collection, id, roll = 0.9, variant = "normal") {
  return settleOpenedPack({
    bookState, collection, catalogById, pack: { id: "relic", cost: 10, cardsPerPack: 1 },
    draws: [{ id, variant }], isPaid: true, chargeCost: 10, now: NOW, random: () => roll,
  }).draws[0];
}

test("054 uses the same amplified awakening chance as Book!, and powder waits for an eligible card", () => {
  const collection = owns("022", "054", "074");
  const before = v4State({ collection, deck: ["054"], schemaVersion: 6, growthVersion: 3, cardExp: { "054": 27 } });
  const after = v4State({ collection, deck: ["022", "074", "054"], schemaVersion: 6, growthVersion: 3, cardExp: { "054": 27 } });
  // At Lv.7, 054's 90% multiplier is rounded to 91% after 074 Lv.1's +1%
  // primary boost. The exact repeated chances are 1 − .72^1.90 ≈ 46.43%
  // versus 1 − .72^1.91 ≈ 46.60%; a .465 roll must distinguish the two.
  assert.equal(settleOne(before, collection, "046", 0.465).v5SubAffix, null);
  assert.ok(settleOne(after, collection, "046", 0.465).v5SubAffix);
  after.activeTempBuffs = [{ kind: "guaranteed_high_subaffix", chargesLeft: 1, cardId: "054" }];
  settleOne(after, collection, "1002");
  assert.equal(after.activeTempBuffs.length, 1);
  assert.ok(["S", "SS"].includes(settleOne(after, collection, "022").v5SubAffix.rank));
  assert.equal(after.activeTempBuffs.length, 0);
  assert.equal(settleOne(after, collection, "022").v5SubAffix, null);
});

test("copy growth retains fractional XP per card across reloads and applies equipped Insight only once", () => {
  const collection = owns("022", "046", "016");
  const book = v4State({ collection, deck: ["016", "022"] });
  assert.equal(settleOne(book, collection, "022").dupExpGain, 1);
  assert.equal(settleOne(book, collection, "046").dupExpGain, 1);
  assert.equal(book.counters["growth:022"], 40);
  assert.equal(book.counters["growth:046"], 40);
  const loaded = prepareBookState(JSON.parse(JSON.stringify(book)), { collection, catalogById, now: NOW }).bookState;
  // 016 Lv.1 contributes 2% per active card: each duplicate is 1.04 XP.
  // The target-local 0.04 remainder survives reload and 24 more draws.
  for (const id of ["022", "046"]) {
    for (let i = 0; i < 23; i++) assert.equal(settleOne(loaded, collection, id).dupExpGain, 1);
    assert.equal(loaded.counters["growth:" + id], 960);
    assert.equal(settleOne(loaded, collection, id).dupExpGain, 2);
    assert.equal(loaded.cardExp[id], 26);
    assert.equal(loaded.counters["growth:" + id], undefined);
  }
  const single = v4State({ collection, deck: ["022"] });
  single.v5Affixes["022"] = { unlocked: [{ id: "insight", rank: "SS" }], equipped: ["insight"] };
  assert.equal(settleOne(single, collection, "022", 0.9, "alt").dupExpGain, 6);
  assert.equal(settleOne(single, collection, "046").dupExpGain, 1);
});

test("切换阵容按原本的加速结算，保留卡用 ledger 衔接半个周期", () => {
  const collection = owns("062", "022");
  for (const deck of [["062"], ["022", "062"]]) {
    const bookState = v4State({ collection, deck: ["062", "022"] });
    bookState.widgets["022"] = { cardId: "022", charges: 0, accrualAt: NOW - 225_000 };
    applyDeckSave(bookState, deck, { collection, catalogById, now: NOW });
    // The old layout's 1.5 units are value-provenanced in the ledger. Raw
    // charges stays empty so the next layout cannot reprice those units.
    assert.equal(bookState.widgets["022"].charges, 0);
    assert.equal(bookState.widgets["022"].accrualAt, NOW);
    assert.deepEqual(bookState.widgets["022"].accrualLedger, {
      version: 1,
      units: 1.5,
      coins: 24,
    });
  }
});

test("basic pack growth copy is extra, follows purchase threshold and excludes full-level and severed cards", () => {
  const pack = packConfigs().find((p) => p.id === "relic");
  function open({ purchases = 20, roll = 0.1, free = false, maxed = false, severed = false } = {}) {
    const collection = owns("011", "013", "022", ...(severed ? ["014"] : []));
    const bookState = v4State({ collection,
      ...(free ? { freePacks: { relic: 1 } } : {}),
      ...(severed ? { deck: ["014"], severed: ["011"] } : {}) });
    // Phase B maxExp: 011 (B)=24, 014 (B)=24, 013 (A)=27
    bookState.cardExp = { "011": maxed ? 24 : 0, "014": 24, "013": 27 };
    return resolvePackOpen({ ...ctxFor(bookState, collection, { paidPacksCount: purchases, random: () => roll, coins: 100 }),
      catalog: CATALOG, pack, expectedCost: free ? 0 : 10 }).draws;
  }
  const draws = open();
  assert.equal(draws.length, 2);
  assert.equal(draws[1].id, "011");
  assert.equal(draws[1].extra, true);
  assert.equal(draws[1].variant, "normal");
  assert.equal(draws[1].dupExpGain, 1);
  for (const options of [{ purchases: 19 }, { roll: 0.2 }, { free: true }, { maxed: true }, { severed: true }]) {
    assert.equal(open(options).length, 1, JSON.stringify(options));
  }
});

test("编辑备用配置只保存该配置，保留主卡组及计时，确认后才切换", () => {
  const collection = owns("022", "006", "062");
  const book = v4State({ collection, deck: ["022", "062"] });
  book.widgets["022"] = { cardId: "022", charges: 1, accrualAt: NOW - 100_000 };
  const before = structuredClone(book.widgets);
  const opts = { now: NOW, collection, catalogById, presetId: "preset_2" };
  applyDeckSave(book, ["006"], { ...opts, activatePreset: false });
  assert.equal(book.activePresetId, "preset_1");
  assert.deepEqual(book.deck, ["022", "062"]);
  assert.deepEqual(book.widgets, before);
  const saved = prepareBookState(structuredClone(book), { now: NOW, collection, catalogById }).bookState;
  assert.deepEqual(saved.presets.preset_2.deck, ["006"]);
  assert.deepEqual(saved.deck, ["022", "062"]);
  applyDeckSave(saved, saved.presets.preset_2.deck, opts);
  assert.deepEqual(saved.deck, ["006"]);
  assert.equal(saved.activePresetId, "preset_2");
});

test("031 postcard applies through widgets/interact and refuses a maxed recipient before consuming the duplicate", () => {
  const collection = { ...owns("031", "011", "022"), "011|normal": 2 };
  const makeBook = (targetExp) => v4State({
    collection,
    schemaVersion: 6,
    growthVersion: 3,
    deck: ["031", "022"],
    cardExp: { "022": targetExp },
    widgets: {
      "031": { cardId: "031", accrualAt: NOW - 31 * MIN, custom: { pausedElapsedMs: 0 } },
    },
  });

  const ready = makeBook(0);
  const used = applyAdventureAction(
    "widgets/interact",
    { cardId: "031", action: "primary", cardIds: ["011"], targetCardId: "022" },
    ctxFor(ready, collection),
  );
  assert.equal(used.response.widget.expAwards[0].cardId, "022");
  assert.equal(used.response.widget.collectionDelta[0].delta, -1);
  assert.equal(
    ready.cardExp["022"],
    used.response.widget.expAwards[0].amount,
    "the applied target EXP matches the route response",
  );
  assert.ok(used.response.widget.expAwards[0].amount > 0);

  const maxed = makeBook(27);
  const beforeEntry = structuredClone(maxed.widgets["031"]);
  assert.throws(
    () => applyAdventureAction(
      "widgets/interact",
      { cardId: "031", action: "primary", cardIds: ["011"], targetCardId: "022" },
      ctxFor(maxed, collection),
    ),
    (error) => error.code === "INVALID_EXP_TARGET" && error.status === 409,
  );
  assert.equal(maxed.cardExp["022"], 27);
  assert.deepEqual(maxed.widgets["031"], beforeEntry, "a refused postcard leaves the source ready");
});

test("033 cookie rejects an un-equipped target through widgets/interact and consumes only when it can raise an affix", () => {
  const collection = owns("033", "022");
  const bookState = v4State({
    collection,
    schemaVersion: 6,
    growthVersion: 3,
    deck: ["033"],
    consumables: { "033": { remaining: 1, max: 10, lockedByRepair: false } },
    v5Affixes: { "022": { unlocked: [], equipped: [] } },
  });
  const ctx = ctxFor(bookState, collection);

  assert.throws(
    () => applyAdventureAction("widgets/interact", { cardId: "033", action: "primary", targetCardId: "022" }, ctx),
    (error) => error.code === "INVALID_AFFIX_TARGET" && error.status === 409,
  );
  assert.equal(bookState.consumables["033"].remaining, 1);
  assert.deepEqual(bookState.activeOverlays, []);

  bookState.v5Affixes["022"] = { unlocked: [{ id: "amplify", rank: "A" }], equipped: ["amplify"] };
  const used = applyAdventureAction("widgets/interact", { cardId: "033", action: "primary", targetCardId: "022" }, ctx);
  assert.equal(bookState.consumables["033"].remaining, 0);
  assert.equal(used.response.widget.meta.depleted, true);
  assert.equal(bookState.activeOverlays.find((overlay) => overlay.targetCardId === "022").kind, "cookie_max_affix");
});
