import test from "node:test";
import assert from "node:assert/strict";
import catalog from "../../data/cards.json" with { type: "json" };
import {
  AFFIX_RARITIES,
  BASE_BOOK_SLOTS,
  MAX_RETURN_RATIO,
  applySettlementToBookState,
  normalizeCardAffixEntry,
  rollUniversalAffix,
  buildMigratedBetaBookState,
  computeBetaCompensationGrant,
  computeUnlockedPackIds,
  evaluateBookDeck,
  mergeRolledAffixes,
  rollAffixesForPull,
  simulateBookSettlement,
  computeAffixResonances,
  resonancesForAffix,
  universalAffixLadder,
  universalAffixOdds,
  UNIVERSAL_AFFIX_LIST,
} from "../book-engine.js";
import { createLocalGameApi } from "../storage/local-game-api.js";
import { createMemorySnapshotStore } from "../storage/index.js";

const catalogById = new Map(catalog.map((c) => [c.id, c]));

test("Book! starts with 3 pages, the 4th unlocks with the collection, and page-free cards don't consume pages", () => {
  const empty = evaluateBookDeck({ deck: [], catalogById });
  assert.equal(empty.maxCapacity, BASE_BOOK_SLOTS);
  assert.equal(empty.nextUnlock.pages, 4);

  const twelve = new Set(catalog.filter((c) => c.type === "slot").slice(0, 12).map((c) => c.id));
  assert.equal(evaluateBookDeck({ deck: [], ownedCardIds: twelve, catalogById }).maxCapacity, 4);

  // 022 is page-free by its exclusive; a 负片 card is page-free by its universal affix.
  const owned = new Set(["022", "046", "003", "063", "083"]);
  const deck = evaluateBookDeck({
    deck: ["022", "046", "003", "063", "083"],
    cardAffixes: { "083": { unlocked: [{ id: "negative", rank: "S" }], equipped: ["negative"] } },
    ownedCardIds: owned,
    catalogById,
  });
  assert.equal(deck.usedSlots, 3);
  assert.equal(deck.freeCount, 2);
  assert.equal(deck.overCapacity, false);

  // Without 负片 the fifth card overflows the 3 pages.
  const over = evaluateBookDeck({ deck: ["022", "046", "003", "063", "083"], ownedCardIds: owned, catalogById });
  assert.equal(over.overCapacity, true);
  assert.equal(over.slots[4].overflow, true);

  // 057 adds two physical pages.
  const expanded = evaluateBookDeck({ deck: ["057", "046", "003", "063", "083"], ownedCardIds: new Set(["057", "046", "003", "063", "083"]), catalogById });
  assert.equal(expanded.maxCapacity, 5);
  assert.equal(expanded.overCapacity, false);
});

test("Order matters: +倍率 before ×倍率, and 重锤 multiplies only base already on the table", () => {
  const run = (deck) => simulateBookSettlement({
    deck,
    ownedCardIds: new Set(deck),
    catalogById,
    packListPrice: 10,
    draws: [{ id: "020", variant: "normal" }],
    ownedBefore: new Set(deck),
    random: () => 0.5,
  });
  const addThenMult = run(["063", "083", "051"]);
  const multThenAdd = run(["063", "051", "083"]);
  assert.ok(addThenMult.multiplier > multThenAdd.multiplier);

  const hammerLate = run(["063", "091", "088"]);
  const hammerEarly = run(["088", "063", "091"]);
  assert.ok(hammerLate.base > hammerEarly.base);
});

test("Retrigger, copy and synergy: 003 Water + 046 Gold Dust + 008 Pond", () => {
  const fourPages = new Set(catalog.filter((c) => c.type === "slot").slice(0, 12).map((c) => c.id));
  const args = (deck) => ({
    deck,
    ownedCardIds: new Set([...fourPages, ...deck]),
    catalogById,
    packListPrice: 10,
    draws: [{ id: "020", variant: "normal" }],
    ownedBefore: new Set(deck),
    random: () => 0.5,
  });
  const solo = simulateBookSettlement(args(["046"]));
  const combo = simulateBookSettlement(args(["003", "046", "008", "051"]));
  assert.ok(combo.synergies.some((s) => s.id === "bath-gold-dust"));
  assert.ok(combo.steps.some((st) => st.source === "retrigger"));
  assert.ok(combo.steps.some((st) => st.source === "copy"));
  assert.ok(combo.totalCoins > solo.totalCoins * 3, `combo ${combo.totalCoins} vs solo ${solo.totalCoins}`);
  assert.ok(combo.ratio <= MAX_RETURN_RATIO);

  // 048 lifts its neighbours' universal affixes by one rank.
  const boosted = evaluateBookDeck({
    deck: ["048", "046"],
    cardAffixes: { "046": { unlocked: [{ id: "gild", rank: "B" }], equipped: ["gild"] } },
    ownedCardIds: new Set(["048", "046"]),
    catalogById,
  });
  assert.equal(boosted.slots[1].activeAffixes[0].rank, "A");
  assert.equal(boosted.slots[1].activeAffixes[0].boosted, true);
});

test("Affix rolls use the D/B/A/S/SS palette, alt art rolls twice, 负片 is always S, duplicates upgrade", () => {
  const card = catalogById.get("046");
  assert.equal(rollAffixesForPull(card, "normal", () => 0.4).length, 1);
  const altRoll = rollAffixesForPull(card, "alt", () => 0.5);
  assert.equal(altRoll.length, 2);
  assert.notEqual(altRoll[0].id, altRoll[1].id);
  assert.ok(AFFIX_RARITIES[altRoll[0].rank]);

  // The last entry of the weighted list is 负片: force it and check its fixed rarity.
  const negative = rollUniversalAffix(card, "normal", () => 0.9999);
  assert.equal(negative.id, "negative");
  assert.equal(negative.rank, "S");

  const first = mergeRolledAffixes(null, [{ id: "gild", rank: "B" }], false);
  assert.equal(first.outcomes[0].status, "new");
  const second = mergeRolledAffixes(first.entry, [{ id: "gild", rank: "S" }], false);
  assert.equal(second.outcomes[0].status, "upgraded");
  assert.equal(second.outcomes[0].previousRank, "B");
});

test("Rules v2 affix ids migrate in place (coin_base -> 烫金, expand S -> 负片)", () => {
  const entry = normalizeCardAffixEntry({
    unlocked: [{ id: "coin_base", rank: "A" }, { id: "expand", rank: "S" }],
    equipped: ["expand"],
  }, false);
  assert.deepEqual(entry.unlocked.map((a) => a.id).sort(), ["gild", "negative"]);
  assert.deepEqual(entry.equipped, ["negative"]);
});

test("Settlement consequences: glass can shatter, growth accumulates, 084 flips curses, dice 大凶 zeroes", () => {
  const glassDeck = {
    deck: ["063"],
    cardAffixes: { "063": { unlocked: [{ id: "glass", rank: "B" }, { id: "growth", rank: "A" }], equipped: ["glass"] } },
    ownedCardIds: new Set(["063"]),
    catalogById,
    packListPrice: 10,
    draws: [{ id: "020", variant: "normal" }],
    random: () => 0.01,
  };
  const shattered = simulateBookSettlement(glassDeck);
  assert.deepEqual(shattered.shattered.map((s) => s.affixId), ["glass"]);
  const book = { deck: ["063"], cardAffixes: structuredClone(glassDeck.cardAffixes), growth: {}, freePacks: {} };
  applySettlementToBookState(book, shattered);
  assert.equal(book.cardAffixes["063"].unlocked.some((a) => a.id === "glass"), false);

  const grower = simulateBookSettlement({ ...glassDeck, deck: ["007"], ownedCardIds: new Set(["007"]), cardAffixes: {} });
  assert.equal(grower.growthDelta["007"], 1);

  const cursed = (deck) => simulateBookSettlement({ ...glassDeck, deck, cardAffixes: {}, ownedCardIds: new Set(deck) });
  assert.ok(cursed(["063", "084", "068"]).base > cursed(["063", "068"]).base);

  const unlucky = simulateBookSettlement({ ...glassDeck, deck: ["063", "025"], cardAffixes: {}, ownedCardIds: new Set(["063", "025"]), random: () => 0.99 });
  assert.equal(unlucky.diceOutcome.isLucky, false);
  assert.equal(unlucky.deckCoins, 0);
  const shielded = simulateBookSettlement({ ...glassDeck, deck: ["063", "025", "087"], cardAffixes: {}, ownedCardIds: new Set(["063", "025", "087"]), random: () => 0.99 });
  assert.ok(shielded.deckCoins > 0);
});

test("Non-global effects: removing 022 / 013 / 025 from Book! immediately disables their systems", async () => {
  let clock = 5_000_000;
  const api = createLocalGameApi({
    store: createMemorySnapshotStore(),
    now: () => clock,
    random: () => 0.5,
  });

  await api("auth/guest", { method: "POST" });
  const starter = await api("starter/open", { method: "POST" });
  // 022 starts equipped in Slot 1 -> pocket active!
  assert.deepEqual(starter.book.deck, ["022"]);
  assert.equal(starter.pocket.unlocked, true);
  assert.equal(starter.pocket.activeInBook, true);

  // Bench 022 -> pocket immediately deactivates and claim is blocked!
  const benched = await api("book/deck", { method: "POST", body: { deck: [] } });
  assert.equal(benched.pocket.unlocked, false);
  assert.equal(benched.pocket.activeInBook, false);
  clock += 15 * 60_000;
  await assert.rejects(() => api("pocket/claim", { method: "POST" }), (err) => err.code === "POCKET_LOCKED");

  // Re-equip 022 -> pocket reactivates cleanly starting fresh from now (0 benched accrual!)
  const reequipped = await api("book/deck", { method: "POST", body: { deck: ["022"] } });
  assert.equal(reequipped.pocket.unlocked, true);
  assert.equal(reequipped.pocket.charges, 0);
});

test("Progressive packs start with 2 unlocked and unlock wilds/dorias/rare via key cards", () => {
  const initial = computeUnlockedPackIds({ ownedCardIds: new Set(["022"]), paidPacksCount: 0 });
  assert.deepEqual(initial, ["relic", "adventure"]);

  const withMapAndDice = computeUnlockedPackIds({
    ownedCardIds: new Set(["022", "100", "025"]),
    paidPacksCount: 1,
  });
  assert.ok(withMapAndDice.includes("wilds"));
  assert.ok(withMapAndDice.includes("dorias"));
  assert.ok(!withMapAndDice.includes("rare"));

  const withInvitation = computeUnlockedPackIds({
    ownedCardIds: new Set(["022", "110"]),
    paidPacksCount: 1,
  });
  assert.ok(withInvitation.includes("rare"));
});

test("First-Beta (v1 -> v2) legacy save migrates affixes, auto-loads Book!, and grants one-time compensation coins", async () => {
  const clock = 9_000_000;
  const legacyCollection = {
    "022|normal": 2,
    "013|normal": 1,
    "046|alt": 1,
    "003|normal": 1,
    "084|normal": 1,
    "100|normal": 1,
  };
  const expectedGrant = computeBetaCompensationGrant({ uniqueCards: 6, altCards: 1 });
  assert.equal(expectedGrant, 60 + 6 * 4 + 1 * 15); // 99 coins!

  const store = createMemorySnapshotStore({
    version: 2,
    activeProfileId: "beta-veteran",
    revision: 0,
    profiles: {
      "beta-veteran": {
        id: "beta-veteran",
        kind: "guest",
        username: null,
        coins: 45,
        luck: 30,
        coinAccrualAt: clock,
        starterClaimed: true,
        starterWelcomeGranted: true,
        collection: legacyCollection,
        openings: [{ openingId: "st", packId: "starter", cost: 0, cards: [{ id: "022", variant: "normal" }], createdAt: clock }],
        idempotency: {},
        createdAt: clock,
        updatedAt: clock,
      },
    },
  });

  const api = createLocalGameApi({ store, now: () => clock, random: () => 0.5 });
  const me = await api("auth/me");
  // Balance preserved prior to clicking claim; beta migration modal flagged!
  assert.equal(me.coins, 45);
  assert.ok(me.book.betaMigration);
  assert.equal(me.book.betaMigration.acknowledged, false);
  assert.equal(me.book.betaMigration.grantCoins, expectedGrant);
  assert.equal(me.book.deck.length, 4); // 022 is page-free, plus three paged cards
  assert.equal(me.book.overCapacity, false);
  assert.ok(me.book.cardAffixes["046"].unlocked.length >= 2); // Alt-art got 2 affixes!
  assert.ok(me.book.unlockedPacks.includes("wilds")); // 100 map unlocked wilds!

  // Claim compensation grant once -> adds exact coins & prevents double-claim!
  const claimed = await api("book/claim-migration", { method: "POST" });
  assert.equal(claimed.claimed, true);
  assert.equal(claimed.grantCoins, expectedGrant);
  assert.equal(claimed.coins, 45 + expectedGrant);
  assert.equal(claimed.session.book.betaMigration.acknowledged, true);

  const secondClaim = await api("book/claim-migration", { method: "POST" });
  assert.equal(secondClaim.claimed, false);
  assert.equal(secondClaim.grantCoins, 0);
  assert.equal(secondClaim.coins, 45 + expectedGrant);

  // Switch affix on 046 via API -> persists cleanly
  const unlockedAffixIds = claimed.session.book.cardAffixes["046"].unlocked.map((a) => a.id);
  const switched = await api("book/card-affix", {
    method: "POST",
    body: { cardId: "046", equipped: [unlockedAffixIds[0]] },
  });
  assert.deepEqual(switched.book.cardAffixes["046"].equipped, [unlockedAffixIds[0]]);

  // Verify pure migration builder determinism
  const m1 = buildMigratedBetaBookState({ profileId: "x", collection: legacyCollection, catalogById, now: clock });
  const m2 = buildMigratedBetaBookState({ profileId: "x", collection: legacyCollection, catalogById, now: clock });
  assert.deepEqual(m1, m2);
});

test("Affix resonance: twins tier by count, pairs need both affixes, all-S participants resonate strongly", () => {
  const owned = new Set(["063", "083", "046", "003"]);
  const settle = (cardAffixes, deck = ["063", "083"]) =>
    simulateBookSettlement({ deck, cardAffixes, ownedCardIds: owned, catalogById, packCost: 20, previewOnly: true });
  const gB = { unlocked: [{ id: "gild", rank: "B" }], equipped: ["gild"] };
  const gS = { unlocked: [{ id: "gild", rank: "S" }], equipped: ["gild"] };

  const one = settle({ "063": gB });
  assert.equal(one.steps.filter((s) => s.source === "resonance").length, 0);

  const twin = settle({ "063": gB, "083": gB });
  const step = twin.steps.find((s) => s.resonanceId === "twin-gild");
  assert.ok(step, "two gild cards resonate");
  assert.equal(step.baseDelta, 3);
  assert.ok(twin.base > one.base + 3 - 0.01);

  const strong = settle({ "063": gS, "083": gS });
  const sStep = strong.steps.find((s) => s.resonanceId === "twin-gild");
  assert.equal(sStep.baseDelta, 4.5);
  assert.match(sStep.label, /强共鸣/);

  const aurora = settle({
    "063": { unlocked: [{ id: "laser", rank: "B" }], equipped: ["laser"] },
    "083": { unlocked: [{ id: "prism", rank: "A" }], equipped: ["prism"] },
  });
  const aStep = aurora.steps.find((s) => s.resonanceId === "aurora");
  assert.equal(aStep.xmult, 1.15);
  // Resonance settles after every card and before canon synergies
  const lastCard = Math.max(...aurora.steps.map((s, i) => (s.slotIndex >= 0 ? i : -1)));
  assert.ok(aurora.steps.indexOf(aStep) > lastCard);

  // Economy resonance shows up in the deck evaluation
  const shop = evaluateBookDeck({
    deck: ["063", "083"],
    cardAffixes: {
      "063": { unlocked: [{ id: "invite", rank: "B" }], equipped: ["invite"] },
      "083": { unlocked: [{ id: "bargain", rank: "B" }], equipped: ["bargain"] },
    },
    ownedCardIds: owned,
    catalogById,
  });
  assert.ok(shop.resonances.some((r) => r.id === "regular"));
  assert.equal(shop.discountPct, 3 + 3);

  // Codex helpers
  assert.ok(resonancesForAffix("prism").some((r) => r.id === "aurora"));
  assert.equal(universalAffixLadder("prism").map((r) => r.rank).join(","), "A,S,SS");
  const odds = universalAffixOdds("negative", "S");
  assert.ok(odds.oneIn > 10 && odds.oneIn < 60);
  for (const def of UNIVERSAL_AFFIX_LIST) assert.ok(resonancesForAffix(def.id).length >= 1, `${def.id} has a resonance`);
  assert.deepEqual(computeAffixResonances([]), []);
});

test("Growth resonance: twin growth adds an extra stack per settled pack", () => {
  const owned = new Set(["063", "083"]);
  const grow = { unlocked: [{ id: "growth", rank: "B" }], equipped: ["growth"] };
  const res = simulateBookSettlement({
    deck: ["063", "083"],
    cardAffixes: { "063": grow, "083": grow },
    ownedCardIds: owned,
    catalogById,
    packCost: 20,
    draws: [],
    random: () => 0.99,
  });
  assert.equal(res.growthDelta["063"], 2);
  assert.equal(res.growthDelta["083"], 2);
});

test("engine coin wording says 金币 (the UI renders it as the coin icon), never J", async () => {
  const engine = await import("../book-engine.js");
  const interest = engine.UNIVERSAL_AFFIXES.interest;
  for (const rank of Object.keys(interest.values || {})) {
    const text = interest.detail(interest.values[rank]);
    assert.match(text, /\d+ 金币/);
    assert.doesNotMatch(text, /\dJ|\d J/);
  }
  const detail = engine.exclusiveDetail({ interest: { per: 10, cap: 4 }, pocket: true, instant: { coins: 30 } });
  assert.match(detail, /钱包每 10 金币/);
  assert.match(detail, /\+10 金币/);
  assert.match(detail, /立得 30 金币/);
  assert.doesNotMatch(detail, /\d J/);
});
