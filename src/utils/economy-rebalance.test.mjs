import test from "node:test";
import assert from "node:assert/strict";
import { CARD_CATALOG_BY_ID as catalogById, CARD_CATALOG } from "../domain/cards-catalog.ts";
import { applyAdventureAction, applyAffixEquip, applyDeckSave, buildBookSession, prepareBookState, resolvePackOpen, settleOpenedPack } from "../adventure-actions.js";
import { discoveryWeights, drawPack, eligibleCards, packConfigs, regularPoolProgress, visibleDiscoveryStreak } from "../game-rules.js";
import { refreshPackUnlocks } from "../pack-ladder.js";
import { decodeMemoryCode, encodeFullMemoryCode } from "../storage/memory-code.js";

const now = 1_800_000_000_000;
const basic = packConfigs().find(p => p.id === "relic");
const owns = (...ids) => Object.fromEntries(ids.map(id => [id + "|normal", 1]));
const fixture = (collection, extra = {}) => prepareBookState({
  bookVersion: 2, rulesVersion: 4, schemaVersion: 6, growthVersion: 3, deck: [],
  unlockedPacks: ["relic"], tutorial: { step: "done" }, ...extra,
}, { collection, catalogById, now }).bookState;
const smallPool = ["022", "003"].map(id => catalogById.get(id));

test("ordinary pool counters use permanent records and current exclusions, leaving finish packs separate", () => {
  const pack = packConfigs().find(p => p.id === "dorias");
  const available = eligibleCards(CARD_CATALOG, pack);
  const seen = new Set(available.slice(1).map(c => c.id));
  assert.deepEqual(regularPoolProgress(pack, available, seen), { total: 29, missing: 1 });
  const remaining = eligibleCards(CARD_CATALOG, pack, { recordedCardIds: seen, severed: [available[0].id] });
  assert.deepEqual(regularPoolProgress(pack, remaining, seen), { total: 28, missing: 0 });
  assert.equal(visibleDiscoveryStreak({ counters: { "discovery:dorias": 8 } }, pack, remaining, seen), 0);
  assert.equal(regularPoolProgress(pack, [], seen), null);
  assert.equal(regularPoolProgress({ ...pack, forceAlt: true }, available, seen), null);
});

test("new-card help moves only same-rank weight and leaves zero-weight exclusions alone", () => {
  const eligible = [...smallPool, catalogById.get("025"), catalogById.get("013")];
  const original = [2, 3, 0, 4];
  const result = discoveryWeights(eligible, original, new Set(["022", "013"]), 2);
  assert.deepEqual(original, [2, 3, 0, 4]);
  assert.equal(result[2], 0);
  assert.ok(Math.abs(result[1] / result[0] - 4.5) < 1e-9);
  assert.ok(Math.abs(result.reduce((a,b) => a + b) - 9) < 1e-9);
  assert.equal(discoveryWeights(eligible, original, new Set(), 0), original);
  const book = { counters: { "discovery:relic": 2 } };
  assert.equal(visibleDiscoveryStreak(book, basic, smallPool, new Set(["022"])), 2);
  assert.equal(visibleDiscoveryStreak(book, basic, smallPool, new Set(["022", "003"])), 0);
  assert.equal(visibleDiscoveryStreak(book, basic, [], new Set(["022"])), 0);
  assert.equal(visibleDiscoveryStreak({ ...book, freePacks: { relic: 1 } }, basic, smallPool, new Set(["022"])), 0);
});

test("paid streaks survive a save, cost no vouchers, skip refused purchases and reset on first discovery", () => {
  const collection = owns("013", "025", "022");
  let bookState = fixture(collection, { counters: { "discovery:rare": 7 } });
  const open = (roll, coins = 100) => resolvePackOpen({
    catalog: smallPool, catalogById, bookState, collection, pack: basic, now, paidPacksCount: 15,
    random: () => roll, coins, expectedCost: bookState.freePacks?.relic ? 0 : 10,
  });
  const key = "discovery:relic";
  assert.equal(open(.35).draws[0].id, "022");
  assert.equal(bookState.counters[key], 1);
  bookState = fixture(collection, JSON.parse(JSON.stringify(bookState)));
  assert.equal(bookState.counters[key], 1);
  assert.throws(() => open(.35, 0), { code: "INSUFFICIENT_COINS" });
  assert.equal(bookState.counters[key], 1);
  bookState.freePacks.relic = 1;
  assert.equal(open(.35).draws[0].id, "022");
  assert.equal(bookState.counters[key], 1);
  assert.equal(open(.05).draws[0].id, "022");
  assert.equal(bookState.counters[key], 2);
  assert.equal(open(.35).draws[0].id, "003");
  assert.equal(bookState.counters[key], undefined);
  assert.equal(bookState.counters["discovery:rare"], 7);
});

test("discovery helps the first card only, permanent discoveries and forced pity are respected", () => {
  const single = (opts, cards = smallPool, count = 1) => drawPack(cards,
    { ...basic, cardsPerPack: count }, () => .4, 0, { ...opts, isPaidPack: true });
  const base = { recordedCardIds: new Set(["022"]), ownedCardIds: new Set(["022"]), discoveryMisses: 1 };
  assert.deepEqual(single(base, smallPool, 2).map(d => d.id), ["003", "022"]);
  const sold = { ...base, recordedCardIds: new Set(["022", "003"]), unownedWeightMult: 10 };
  assert.equal(single(sold)[0].id, "022", "selling a recorded card never makes it new again");
  const pity = single({ ...base, priorPaidOpenings: 9 }, [...smallPool, catalogById.get("013")]);
  assert.equal(pity[0].id, "013");
});

test("050 and 1038 can favor a missing rank while the free discovery streak stays within ranks", () => {
  const collection = owns("013", "025", "022", "050");
  // One candidate per rank. Even a fifty-pack streak leaves these rank totals
  // unchanged. Spending a slot or a spell still helps the missing S card.
  const catalog = ["022", "007"].map(id => catalogById.get(id));
  function draw(dino, list, roll) {
    const bookState = fixture(collection, {
      deck: dino ? ["050"] : [],
      counters: { "discovery:relic": 50 },
      effects: { nextPack: { unownedBoost: list, extraCards: 0 } },
    });
    const result = resolvePackOpen({
      catalog, catalogById, bookState, collection, pack: basic, now,
      paidPacksCount: 15, random: () => roll, coins: 100, expectedCost: 10,
    });
    assert.equal(bookState.effects.nextPack.unownedBoost, false);
    return result.draws[0].id;
  }
  // The A card's cumulative threshold falls from .665 to .587, .499 and
  // .415 at ×1, ×1.4, ×2 and ×2.8 uncollected weight.
  assert.equal(draw(false, false, .62), "022");
  assert.equal(draw(true, false, .62), "007");
  assert.equal(draw(true, false, .55), "022");
  assert.equal(draw(false, true, .55), "007");
  assert.equal(draw(false, true, .45), "022");
  assert.equal(draw(true, true, .45), "007");
});

test("old non-productive records keep earned packs and do not grant new tiers on load", () => {
  const collection = owns("022", "598");
  const b = fixture(collection, { deck: ["598"], stats: { maxCardMultX100: 2800 },
    unlockedPacks: ["relic", "rare_ten"], freePacks: { rare_ten: 1 } });
  assert.equal(b.counters["legacy:mult100"], 2800);
  assert.equal(b.stats.maxCardMultX100, 1000);
  assert.equal(b.freePacks.rare_ten, 1);
  assert.ok(!b.unlockedPacks.includes("full_art_ten") && !b.unlockedPacks.includes("stereo_ten"));
  assert.deepEqual(refreshPackUnlocks(b, { maxCardMult: 15.99 }), []);
  assert.deepEqual(refreshPackUnlocks(b, { maxCardMult: 16 }), ["full_art_ten"]);
  assert.deepEqual(refreshPackUnlocks(b, { maxCardMult: 24 }), ["stereo_ten"]);
  assert.deepEqual(refreshPackUnlocks(b, { maxCardMult: 24 }), []);
  const after = fixture(collection, b);
  assert.equal(after.freePacks.rare_ten, 1);
  assert.equal(after.freePacks.full_art_ten, 1);
  assert.equal(after.freePacks.stereo_ten, 1);
});

test("the live luck meter and the jackpot receipt identify exactly the same floor and source", () => {
  const collection = owns("013", "020", "084", "017", "048", "022");
  const bookState = fixture(collection, { deck: ["048", "013", "084"] });
  const ctx = { collection, catalogById, bookState, now, luck: 100, coins: 100, random: () => .7 };
  const { book, adventure } = buildBookSession(ctx);
  assert.equal(book.luckFloor, 19);
  assert.equal(adventure.luckFloor, book.luckFloor);
  assert.deepEqual(book.floorContributors.map(c => [c.id, c.bonus]), [["013", 19]]);
  const result = settleOpenedPack({ ...ctx, pack: basic, draws: [{ id: "022", variant: "normal" }],
    isPaid: true, chargeCost: 10, updateLuck: true });
  assert.equal(result.luckMeta.floorTotal, book.luckFloor);
  assert.deepEqual(result.luckMeta.floorContributors, book.floorContributors);
});

test("GI2 preserves priced partial progress and migrates old fractional experience into v4 units", () => {
  const collection = owns("022", "001", "013");
  const bookState = fixture(collection, { deck: ["001", "022"], counters: { "discovery:relic": 2, "growth:022": 625 },
    widgets: { "022": { cardId: "022", accrualAt: now - 150_000 } } });
  applyDeckSave(bookState, ["022"], { collection, now, catalogById, catalog: CARD_CATALOG });
  const saved = { coins: 100, luck: 13, starterClaimed: true, paidPacksCount: 18, collection, bookState };
  const code = encodeFullMemoryCode(saved);
  const restored = decodeMemoryCode(code).progress.bookState;
  assert.deepEqual(restored.widgets["022"].accrualLedger, { version: 1, units: .5, coins: 16 });
  assert.equal(restored.counters["discovery:relic"], 2);
  // The fixture is an imported growthVersion=3 save. prepareBookState performs
  // the lossless 2x conversion: 625 legacy remainder -> +1 whole v4 unit and
  // 250 remainder. The marker must remain v4 after GI2 round-trip.
  assert.equal(restored.growthVersion, 4);
  assert.equal(restored.cardExp["022"], 1);
  assert.equal(restored.counters["growth:022"], 250);

  // A genuinely current v4 save must not be migrated a second time. This is
  // the companion new-format proof for fractional experience persistence.
  const currentBook = fixture(collection, {
    growthVersion: 4,
    deck: ["001", "022"],
    cardExp: {},
    counters: { "growth:022": 625 },
    widgets: { "022": { cardId: "022", accrualAt: now - 150_000 } },
  });
  const currentCode = encodeFullMemoryCode({
    coins: 100,
    luck: 13,
    starterClaimed: true,
    paidPacksCount: 18,
    collection,
    bookState: currentBook,
  });
  const currentRestored = decodeMemoryCode(currentCode).progress.bookState;
  assert.equal(currentRestored.growthVersion, 4);
  assert.equal(currentRestored.counters["growth:022"], 625);
});

test("binding a cushion or equipping a boost updates the producer record immediately", () => {
  const collection = owns("030", "022");
  const bookState = fixture(collection, { deck: ["030", "022"],
    v5Affixes: { "022": { unlocked: [{ id: "amplify", rank: "SS" }], equipped: [] } } });
  const ctx = { collection, bookState, catalogById, now };
  applyAdventureAction("book/bind-cushion", { targetCardId: "022" }, ctx);
  assert.equal(bookState.stats.maxCardMultX100, 120);
  applyAffixEquip(bookState, { cardId: "022", equipped: ["amplify"] }, ctx);
  assert.equal(bookState.stats.maxCardMultX100, 148);
  applyAdventureAction("book/bind-cushion", { targetCardId: null }, ctx);
  assert.equal(bookState.stats.maxCardMultX100, 148, "the peak remains a personal best");
});

test("mature wine grants the advertised 25 progress through either route, without duplicate base progress", () => {
  for (const cardId of ["006", "099"]) {
    const collection = owns("099", "006", "022");
    const bookState = fixture(collection, { deck: ["099", "006", "022"], widgets: {
      "006": { cardId: "006", charges: 6, accrualAt: now },
      "022": { cardId: "022", charges: 1, accrualAt: now },
    } });
    const result = applyAdventureAction("widgets/interact", { cardId, action: "primary" },
      { collection, bookState, catalogById, now, random: () => .99 });
    const { widget, eventGauge } = result.response;
    assert.equal(widget.eventProgressDelta, 25);
    assert.equal(eventGauge.current, 25);
    assert.deepEqual(widget.rewards.filter(r => r.kind === "progress").map(r => r.amount), [25]);
    if (cardId === "099") assert.deepEqual(widget.meta.claimedIds, ["006", "022"]);
  }
});

test("share codes preserve staged wine value as well as its unfinished next rung", () => {
  const collection = owns("006", "048");
  const b = fixture(collection, { deck: ["006"], widgets: {
    "006": { cardId: "006", accrualAt: now - 360_000 },
  } });
  applyDeckSave(b, ["048", "006"], { collection, now, catalogById });
  const saved = { coins: 100, luck: 0, starterClaimed: true, paidPacksCount: 10, collection, bookState: b };
  const bookState = decodeMemoryCode(encodeFullMemoryCode(saved)).progress.bookState;
  const value = bookState.widgets["006"].custom.stagedValue;
  assert.deepEqual(value, { version: 1, coins: 9, units: 1, fraction: .5, weightedFraction: .5 });
  const result = applyAdventureAction("widgets/interact", { cardId: "006", action: "primary" },
    { bookState, collection, catalogById, now: now + 120_000, random: () => .99 });
  assert.equal(result.coinDelta, Math.round(9 + 5.5 + 5.5 * 1.3));
});
