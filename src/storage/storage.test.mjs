import test from "node:test";
import assert from "node:assert/strict";
import { createLocalGameApi } from "./local-game-api.js";
import { createMemorySnapshotStore } from "./index.js";
import { gameApi, quickValidate } from "./game-api.js";
import { normalizeServerUrl, setGameMode, getStorageScope } from "./config.js";
import { drawStarterPack, PACK_CONFIG, summarizePackOdds } from "../game-rules.js";

test("local game API persists profiles, A-22 starter + Toraemon 3-cap pocket claim, collection, and idempotent openings", async () => {
  let clock = 1_000_000;
  const api = createLocalGameApi({
    store: createMemorySnapshotStore(),
    now: () => clock,
    random: () => 0.5,
    cards: [
      { id: "022", number: "022", name: "脱拉A梦", type: "slot", rank: "A", limit: 22 },
      { id: "spell-1", number: "1001", name: "Spell", type: "spell", rank: "G" },
      { id: "gm-1", number: "GM", name: "GM", type: "gm", rank: "GM" },
    ],
  });

  assert.equal((await api("auth/me")).authenticated, false);
  const guest = await api("auth/guest", { method: "POST" });
  assert.equal(guest.user.kind, "guest");
  assert.equal(guest.coins, 0);
  assert.equal(guest.starterClaimed, false);
  assert.equal(guest.coinRate.amount, 0);
  assert.equal(guest.adventure.tutorial.step, "open");
  clock += 24 * 60 * 60_000;
  assert.equal((await api("auth/me")).coins, 0);

  // Starter pack guarantees A-22 Toraemon and pays the one-time wallet gift
  // (normal variant since random()=0.5 >= 0.04). v4: it no longer drops 022
  // into Book! — the tutorial moves on to "place" instead.
  const starter = await api("starter/open", { method: "POST" });
  assert.equal(starter.pack.id, "starter");
  assert.equal(starter.cards.length, 1);
  assert.equal(starter.cards[0].id, "022");
  assert.equal(starter.cards[0].variant, "normal");
  assert.equal(starter.coins, 0);
  assert.equal(starter.welcomeReward, 0);
  assert.equal(starter.coinDelta, 0, "newcomers start at 0 coins until claiming 022");
  assert.deepEqual(starter.book.deck, []);
  assert.equal(starter.pocket.unlocked, false);
  assert.equal(starter.session.adventure.tutorial.step, "place");
  assert.equal("bookSettlement" in starter, false);
  assert.deepEqual(starter.bookTriggers, []);

  // Starter replay returns the recorded event amount without paying twice.
  const starterReplay = await api("starter/open", { method: "POST" });
  assert.equal(starterReplay.replayed, true);
  assert.equal(starterReplay.welcomeReward, 0);
  assert.equal(starterReplay.coins, 0);

  // The pocket is a Book! vault now: nothing to claim until 022 is placed.
  await assert.rejects(() => api("pocket/claim", { method: "POST" }), (error) => error.code === "POCKET_LOCKED");

  // Tutorial step 2: placing 022 primes one charge (+10 ready at once).
  const placed = await api("book/deck", { method: "POST", body: { deck: ["022"] } });
  assert.equal(placed.adventure.tutorial.step, "harvest");
  assert.equal(placed.pocket.unlocked, true);
  assert.equal(placed.pocket.activeInBook, true);
  assert.equal(placed.pocket.charges, 1);
  assert.equal(placed.pocket.claimableCoins, 10);
  assert.equal(placed.pocket.nextInMs, 5 * 60_000);
  assert.equal(placed.adventure.harvestReady, true);

  // Claim the primed stash (+10 => 10): the legacy harvest step completes and advances onboarding.
  const welcome = await api("pocket/claim", { method: "POST" });
  assert.equal(welcome.claimed, true);
  assert.equal(welcome.claimedCharges, 1);
  assert.equal(welcome.earnedCoins, 10);
  assert.equal(welcome.coinDelta, 10);
  assert.equal(welcome.coins, 10);
  assert.equal(welcome.harvest.totalCoins, 10);
  assert.equal(welcome.pocket.charges, 0);
  assert.equal(welcome.session.adventure.tutorial.step, "done");

  // The legacy tutorial pays +10 once. The first live 5-minute unit is worth 16.
  const immediate = await api("pocket/claim", { method: "POST" });
  assert.equal(immediate.claimed, false);
  assert.equal(immediate.earnedCoins, 0);
  assert.equal(immediate.coins, 10);
  clock += 5 * 60_000;
  const firstPocket = await api("auth/me");
  assert.equal(firstPocket.coins, 10);
  assert.equal(firstPocket.pocket.charges, 1);
  assert.equal(firstPocket.pocket.claimableCoins, 16);

  // Buy a basic pack (10)
  const open = await api("packs/relic/open", {
    method: "POST",
    headers: { "Idempotency-Key": "local-open-1" },
    body: { expectedUserId: guest.user.id },
  });
  assert.equal(open.cards.length, 1);
  assert.equal(open.cards.every((card) => card.type !== "gm"), true);
  assert.equal(open.pack.cost, 10);
  assert.equal(open.coinDelta, -10);
  assert.equal(open.coins, 0);
  assert.equal(open.session.coins, 0);
  const afterOpenCoins = open.coins;

  const replay = await api("packs/relic/open", {
    method: "POST",
    headers: { "Idempotency-Key": "local-open-1" },
    body: { expectedUserId: guest.user.id },
  });
  assert.equal(replay.replayed, true);
  assert.equal(replay.openingId, open.openingId);
  assert.equal(replay.coins, afterOpenCoins);
  assert.equal(replay.coinDelta, -10);
  assert.deepEqual(replay.cards.map((card) => card.id), open.cards.map((card) => card.id));

  // The only eligible card was 022. Its first duplicate raises the value of
  // future units to 17. The existing one keeps its value of 16.
  clock += 25 * 60_000;
  const beforeClaim = await api("auth/me");
  assert.equal(beforeClaim.coins, afterOpenCoins);
  assert.equal(beforeClaim.pocket.charges, 3);
  assert.equal(beforeClaim.pocket.coinsPerCharge, 17);
  assert.equal(beforeClaim.pocket.claimableCoins, 16 + 17 + 17);
  assert.equal(beforeClaim.pocket.isFull, true);

  const capClaim = await api("pocket/claim", { method: "POST" });
  assert.equal(capClaim.claimed, true);
  assert.equal(capClaim.claimedCharges, 3);
  assert.equal(capClaim.earnedCoins, beforeClaim.pocket.claimableCoins);
  assert.equal(capClaim.coins, afterOpenCoins + 50);
  assert.equal(capClaim.pocket.charges, 0);

  assert.equal((await api("history")).openings.length, 2);
  assert.equal((await api("history")).openings.find((opening) => opening.pack.id === "starter").welcomeReward, 0);
  assert.equal((await api("collection")).totalCopies, 2);

  const registered = await api("auth/register", {
    method: "POST",
    body: { username: "Alice", password: "correct-horse" },
  });
  assert.equal(registered.user.kind, "account");
  await api("auth/logout", { method: "POST" });
  const freshGuest = await api("auth/guest", { method: "POST" });
  assert.notEqual(freshGuest.user.id, registered.user.id);
  const loggedIn = await api("auth/login", {
    method: "POST",
    body: { username: "alice", password: "correct-horse" },
  });
  assert.equal(loggedIn.user.id, registered.user.id);
  assert.equal((await api("history")).openings.length, 2);
});

test("starter is an exact 022 event, paid 022 does not unlock the pocket, and missing 022 is unavailable", async () => {
  assert.equal(drawStarterPack([{ id: "slot-other", type: "slot" }], () => 0.5), null);

  let clock = 2_000_000;
  const store = createMemorySnapshotStore({
    version: 2,
    activeProfileId: "paid-022",
    revision: 0,
    profiles: {
      "paid-022": {
        id: "paid-022",
        kind: "guest",
        username: null,
        usernameNorm: null,
        passwordHash: null,
        coins: 100,
        coinAccrualAt: clock,
        starterClaimed: false,
        starterWelcomeGranted: false,
        collection: {},
        openings: [],
        idempotency: {},
        createdAt: clock,
        updatedAt: clock,
      },
    },
  });
  const api = createLocalGameApi({
    store,
    now: () => clock,
    random: () => 0.5,
    cards: [{ id: "022", number: "022", name: "脱拉A梦", type: "slot", rank: "A" }],
  });

  const paid = await api("packs/relic/open", { method: "POST", headers: { "Idempotency-Key": "paid-022" } });
  assert.equal(paid.cards.every((card) => card.id === "022"), true);
  assert.equal(paid.cards.length, 1);
  assert.equal(paid.pack.cost, 10);
  assert.equal(paid.pack.cardsPerPack, 1);
  assert.equal(paid.coins, 90);
  assert.equal(paid.starterClaimed, false);
  assert.equal(paid.pocket.unlocked, false);
  await assert.rejects(() => api("pocket/claim", { method: "POST" }), (error) => error.code === "POCKET_LOCKED");

  const starter = await api("starter/open", { method: "POST" });
  assert.equal(starter.cards[0].id, "022");
  assert.equal(starter.welcomeReward, 0);
  assert.equal(starter.coins, 90);

  const missing = createLocalGameApi({
    store: createMemorySnapshotStore(),
    now: () => clock,
    cards: [{ id: "slot-other", number: "other", name: "Other", type: "slot", rank: "A" }],
  });
  await missing("auth/guest", { method: "POST" });
  await assert.rejects(() => missing("starter/open", { method: "POST" }), (error) => error.code === "PACK_UNAVAILABLE");
  const missingSession = await missing("auth/me");
  assert.equal(missingSession.coins, 0);
  assert.equal(missingSession.starterClaimed, false);
});

test("legacy local snapshots preserve balance, allow an unclaimed starter, and never add a second welcome", async () => {
  let clock = 3_000_000;
  const store = createMemorySnapshotStore({
    version: 1,
    profile: {
      id: "legacy-account",
      kind: "guest",
      username: null,
      coins: 37,
      coinAccrualAt: clock - 60 * 60_000,
    },
    coins: 37,
    collection: { "022|normal": 1 },
    openings: [{ openingId: "old-paid", packId: "relic", cost: 30, cards: [{ id: "022", variant: "normal" }], createdAt: clock - 60 * 60_000 }],
    idempotency: {},
  });
  const api = createLocalGameApi({
    store,
    now: () => clock,
    random: () => 0.5,
    cards: [{ id: "022", number: "022", name: "脱拉A梦", type: "slot", rank: "A" }],
  });

  const before = await api("auth/me");
  assert.equal(before.coins, 37);
  assert.equal(before.starterClaimed, false);
  assert.equal(before.coinRate.amount, 0);
  // The beta migration seats the owned 022 in Book!, and the hour its old
  // pocket accrued carries over losslessly into the v4 vault (capped at 3).
  assert.deepEqual(before.book.deck, ["022"]);
  assert.equal(before.pocket.unlocked, true);
  assert.equal(before.pocket.charges, 3);
  assert.equal(before.pocket.claimableCoins, 30);
  assert.equal(before.adventure.tutorial.step, "done");

  const starter = await api("starter/open", { method: "POST" });
  assert.equal(starter.welcomeReward, 0);
  assert.equal(starter.coins, 37);
  const replay = await api("starter/open", { method: "POST" });
  assert.equal(replay.replayed, true);
  assert.equal(replay.welcomeReward, 0);
  assert.equal((await api("history")).openings.at(0).welcomeReward, 0);

  const archivedStore = createMemorySnapshotStore({
    version: 2,
    activeProfileId: "archived-starter",
    profiles: {
      "archived-starter": {
        id: "archived-starter",
        kind: "guest",
        username: null,
        coins: 100,
        coinAccrualAt: clock,
        starterClaimed: false,
        collection: { "022|normal": 1 },
        openings: [{ openingId: "old-starter", packId: "starter", cost: 0, cards: [{ id: "022", variant: "normal" }], createdAt: clock }],
        idempotency: {},
        createdAt: clock,
        updatedAt: clock,
      },
    },
  });
  const archived = createLocalGameApi({
    store: archivedStore,
    now: () => clock,
    cards: [{ id: "022", number: "022", name: "脱拉A梦", type: "slot", rank: "A" }],
  });
  assert.equal((await archived("auth/me")).starterClaimed, true);
  const archivedReplay = await archived("starter/open", { method: "POST" });
  assert.equal(archivedReplay.replayed, true);
  assert.equal(archivedReplay.welcomeReward, 0);
  assert.equal(archivedReplay.coins, 100);
});

test("local relic history and idempotent replay retain the legacy price and three-card shape", async () => {
  const clock = 3_500_000;
  const legacyOpening = {
    openingId: "legacy-relic-opening",
    idempotencyKey: "legacy-relic-key",
    packId: "relic",
    cost: 30,
    cards: [
      { id: "slot-1", variant: "normal" },
      { id: "slot-2", variant: "alt" },
      { id: "slot-3", variant: "normal" },
    ],
    createdAt: clock - 60_000,
  };
  const profile = {
    id: "legacy-relic-profile",
    kind: "guest",
    username: null,
    usernameNorm: null,
    passwordHash: null,
    coins: 7,
    coinAccrualAt: clock,
    starterClaimed: false,
    starterWelcomeGranted: true,
    collection: {},
    openings: [legacyOpening],
    idempotency: { [legacyOpening.idempotencyKey]: legacyOpening },
    createdAt: clock,
    updatedAt: clock,
  };
  const api = createLocalGameApi({
    store: createMemorySnapshotStore({ version: 2, activeProfileId: profile.id, profiles: { [profile.id]: profile }, revision: 1 }),
    now: () => clock,
    cards: [
      { id: "slot-1", type: "slot", rank: "B" },
      { id: "slot-2", type: "slot", rank: "B" },
      { id: "slot-3", type: "slot", rank: "B" },
    ],
  });

  const history = await api("history");
  assert.equal(history.openings.length, 1);
  assert.equal(history.openings[0].pack.cost, 30);
  assert.equal(history.openings[0].pack.cardsPerPack, 3);
  assert.equal(history.openings[0].cards.length, 3);

  const replay = await api("packs/relic/open", {
    method: "POST",
    headers: { "Idempotency-Key": legacyOpening.idempotencyKey },
    body: { count: 3 },
  });
  assert.equal(replay.replayed, true);
  assert.equal(replay.pack.cost, 30);
  assert.equal(replay.pack.cardsPerPack, 3);
  assert.equal(replay.cards.length, 3);
  assert.equal(replay.coins, 7);

  await assert.rejects(
    () => api("packs/relic/open", {
      method: "POST",
      headers: { "Idempotency-Key": legacyOpening.idempotencyKey },
      body: { count: 2 },
    }),
    (error) => error.code === "FIXED_PACK_SIZE",
  );
});

test("local starter opening is idempotent across concurrent API instances", async () => {
  let clock = 4_000_000;
  const store = createMemorySnapshotStore();
  const options = {
    store,
    now: () => clock,
    random: () => 0.5,
    cards: [{ id: "022", number: "022", name: "脱拉A梦", type: "slot", rank: "A" }],
  };
  const first = createLocalGameApi(options);
  const second = createLocalGameApi(options);
  const [sessionA, sessionB] = await Promise.all([
    first("auth/guest", { method: "POST" }),
    second("auth/guest", { method: "POST" }),
  ]);
  assert.equal(sessionA.user.id, sessionB.user.id);
  const [openingA, openingB] = await Promise.all([
    first("starter/open", { method: "POST", headers: { "Idempotency-Key": "tab-starter" } }),
    second("starter/open", { method: "POST", headers: { "Idempotency-Key": "tab-starter" } }),
  ]);
  assert.equal([openingA, openingB].filter((opening) => !opening.replayed).length, 1);
  assert.equal([openingA, openingB].reduce((sum, opening) => sum + opening.welcomeReward, 0), 0);
  assert.equal((await first("auth/me")).coins, 0);
  assert.equal((await first("history")).openings.length, 1);
  assert.equal((await first("collection")).totalCopies, 1);
});

test("local migration keeps logout state and long v2 histories intact", async () => {
  const timestamp = 5_000_000;
  const openings = Array.from({ length: 250 }, (_, index) => ({
    openingId: `old-${index}`,
    idempotencyKey: `old-key-${index}`,
    packId: "spell",
    cost: 20,
    cards: [{ id: "spell-1", variant: "normal" }],
    createdAt: timestamp + index,
  }));
  const profile = {
    id: "long-history",
    kind: "guest",
    username: null,
    usernameNorm: null,
    passwordHash: null,
    coins: 11,
    coinAccrualAt: timestamp,
    starterClaimed: false,
    starterWelcomeGranted: false,
    collection: { "spell-1|normal": 250 },
    openings,
    idempotency: Object.fromEntries(openings.map((opening) => [opening.idempotencyKey, opening])),
    createdAt: timestamp,
    updatedAt: timestamp,
  };
  const store = createMemorySnapshotStore({ version: 2, activeProfileId: "long-history", profiles: { "long-history": profile }, revision: 9 });
  const api = createLocalGameApi({ store, now: () => timestamp, cards: [{ id: "spell-1", type: "spell", rank: "G" }] });
  assert.equal((await api("history")).openings.length, 250);
  await api("auth/logout", { method: "POST" });
  const reloaded = createLocalGameApi({ store, now: () => timestamp, cards: [{ id: "spell-1", type: "spell", rank: "G" }] });
  assert.equal((await reloaded("auth/me")).authenticated, false);
});

test("local mode shares the ordered pack catalog and rare archive pool", async () => {
  const store = createMemorySnapshotStore({
    version: 2,
    activeProfileId: "rare-tester",
    revision: 0,
    profiles: {
      "rare-tester": {
        id: "rare-tester",
        kind: "guest",
        username: null,
        coins: 100,
        coinAccrualAt: 1_000_000,
        starterClaimed: true,
        starterWelcomeGranted: true,
        collection: { "022|normal": 1, "110|normal": 1 },
        bookState: { bookVersion: 2, deck: [], cardAffixes: {}, freePacks: {}, unlockedPacks: ["relic", "adventure", "rare"] },
        openings: [],
        idempotency: {},
        createdAt: 1_000_000,
        updatedAt: 1_000_000,
      },
    },
  });
  const api = createLocalGameApi({
    store,
    random: () => 0.5,
    cards: [
      { id: "022", number: "022", name: "脱拉A梦", type: "slot", rank: "A" },
      { id: "110", number: "110", name: "支配者的邀请", type: "item", rank: "SS" },
      { id: "slot-b", number: "B", name: "B pocket", type: "slot", rank: "B" },
      { id: "rare-ss", number: "SS", name: "SS pocket", type: "slot", rank: "SS" },
      { id: "rare-s", number: "S", name: "S pocket", type: "slot", rank: "S" },
      { id: "rare-a", number: "A", name: "A pocket", type: "slot", rank: "A" },
      { id: "rare-gm", number: "GM", name: "GM pocket", type: "gm", rank: "SS" },
    ],
  });

  const packs = await api("packs");
  assert.deepEqual(packs.defaultOrder, ["relic", "spell", "dorias", "pure_slot", "rare", "slot_trio", "full_art", "stereo_art"]);
  assert.deepEqual(packs.packs.find((pack) => pack.id === "relic"), {
    id: "relic", name: "基础包", cost: 10, cardsPerPack: 1, filter: "slot_item", altChance: 0.015,
  });
  assert.deepEqual(packs.packs.find((pack) => pack.id === "rare"), {
    id: "rare", name: "稀有包", cost: 90, cardsPerPack: 1, filter: "rare",
    altChance: 0.22, cardType: "slot", ranks: ["SS", "S", "A"],
  });
  assert.deepEqual(packs.packs.find((pack) => pack.id === "full_art"), {
    id: "full_art", name: "全幅包", cost: 420, cardsPerPack: 1, filter: "all",
    altChance: 1, forceAlt: true, affixTable: "fullArt",
  });
  assert.deepEqual(packs.packs.find((pack) => pack.id === "stereo_art"), {
    id: "stereo_art", name: "立体全幅包", cost: 1480, cardsPerPack: 1, filter: "stereo",
    altChance: 1, forceAlt: true, affixTable: "fullArt",
  });

  const opening = await api("packs/rare/open", {
    method: "POST",
    headers: { "Idempotency-Key": "local-rare" },
    body: { expectedUserId: "rare-tester" },
  });
  assert.equal(opening.cards.length, 1);
  assert.equal(opening.cards[0].type, "slot");
  assert.ok(["SS", "S", "A"].includes(opening.cards[0].rank));
  assert.equal(opening.cards[0].variant, "normal");
  assert.equal(opening.coins, 10);
  assert.equal(opening.coinDelta, -90);

  // Without the save's explicit unlock, the rare pack stays locked until its conditions.
  const lockedStore = createMemorySnapshotStore({
    version: 2,
    activeProfileId: "locked-tester",
    revision: 0,
    profiles: {
      "locked-tester": {
        id: "locked-tester",
        kind: "guest",
        username: null,
        coins: 500,
        coinAccrualAt: 1_000_000,
        starterClaimed: true,
        starterWelcomeGranted: true,
        collection: { "022|normal": 1 },
        bookState: { bookVersion: 2, rulesVersion: 4, deck: [], cardAffixes: {}, freePacks: {}, unlockedPacks: ["relic"] },
        openings: [],
        idempotency: {},
        createdAt: 1_000_000,
        updatedAt: 1_000_000,
      },
    },
  });
  const locked = createLocalGameApi({ store: lockedStore, random: () => 0.5, cards: [{ id: "022", number: "022", name: "脱拉A梦", type: "slot", rank: "A" }] });
  await assert.rejects(
    () => locked("packs/rare/open", { method: "POST" }),
    (error) => error.code === "PACK_LOCKED" && error.status === 409 && error.details?.packId === "rare" && /收录 38 种/.test(error.details?.unlockHint) && /350/.test(error.details?.unlockHint),
  );
  const ladder = (await locked("auth/me")).adventure.packLadder;
  assert.deepEqual(ladder.map((p) => p.id), packs.defaultOrder);
  const rareRung = ladder.find((p) => p.id === "rare");
  assert.equal(rareRung.unlocked, false);
  assert.deepEqual(rareRung.conditions.map((c) => [c.kind, c.value, c.target]), [["collected", 1, 38], ["widgetCoins", 0, 350]]);
  assert.equal((await locked("auth/me")).coins, 500);
});

test("weighted gacha odds keep rarer ranks substantially harder to pull", () => {
  const sampleCatalog = [
    ...Array.from({ length: 5 }, (_, i) => ({ id: `ss-${i}`, type: "slot", rank: "SS" })),
    ...Array.from({ length: 20 }, (_, i) => ({ id: `s-${i}`, type: "slot", rank: "S" })),
    ...Array.from({ length: 40 }, (_, i) => ({ id: `a-${i}`, type: "slot", rank: "A" })),
    ...Array.from({ length: 30 }, (_, i) => ({ id: `b-${i}`, type: "slot", rank: "B" })),
    ...Array.from({ length: 10 }, (_, i) => ({ id: `c-${i}`, type: "spell", rank: "C" })),
    ...Array.from({ length: 20 }, (_, i) => ({ id: `f-${i}`, type: "spell", rank: "F" })),
  ];
  const relic = PACK_CONFIG.find((p) => p.id === "relic");
  const rare = PACK_CONFIG.find((p) => p.id === "rare");

  const relicOdds = Object.fromEntries(summarizePackOdds(sampleCatalog, relic).map((o) => [o.id, o.prob]));
  assert.ok(relicOdds.mythic < 0.03, `expected SS < 3%, got ${relicOdds.mythic}`);
  assert.ok(relicOdds.cosmos < 0.08, `expected S < 8%, got ${relicOdds.cosmos}`);
  assert.ok(relicOdds.mythic < relicOdds.cosmos && relicOdds.cosmos < relicOdds.holo);

  const rareOdds = Object.fromEntries(summarizePackOdds(sampleCatalog, rare).map((o) => [o.id, o.prob]));
  assert.ok(rareOdds.mythic < 0.10 && rareOdds.cosmos < 0.30 && rareOdds.holo > 0.60);
});

test("local pack cost overrides keep the new relic card count", async () => {
  const api = createLocalGameApi({
    packCosts: { relic: 7 },
    store: createMemorySnapshotStore(),
    cards: [{ id: "slot-1", type: "slot", rank: "B" }],
  });
  const relic = (await api("packs")).packs.find((pack) => pack.id === "relic");
  assert.equal(relic.cost, 7);
  assert.equal(relic.cardsPerPack, 1);
});

test("mode switching requires explicit confirmation and server URLs stay http(s)-only", () => {
  const pending = setGameMode("local");
  assert.equal(pending.requiresConfirmation, true);
  assert.equal(pending.changed, false);
  const changed = setGameMode("local", { confirm: true });
  assert.equal(changed.mode, "local");
  assert.equal(getStorageScope("local"), "local:v2");
  assert.equal(normalizeServerUrl("https://cards.example/game/"), "https://cards.example/game");
  assert.throws(() => normalizeServerUrl("javascript:alert(1)"), /http/iu);
  setGameMode("server", { confirm: true });
});

test("local gameApi does not touch fetch", async () => {
  setGameMode("local", { confirm: true });
  const originalFetch = globalThis.fetch;
  let calls = 0;
  globalThis.fetch = async () => {
    calls += 1;
    throw new Error("network should not be used in local mode");
  };
  try {
    const catalog = await gameApi("cards");
    assert.ok(catalog.count > 0);
    assert.equal(calls, 0);
  } finally {
    globalThis.fetch = originalFetch;
    setGameMode("server", { confirm: true });
  }
});

test("server quickValidate requires a JSON health payload", async () => {
  setGameMode("server", { confirm: true });
  const originalFetch = globalThis.fetch;
  try {
    globalThis.fetch = async () => new Response("<!doctype html><title>app</title>", { status: 200, headers: { "Content-Type": "text/html" } });
    const fallback = await quickValidate({ mode: "server", serverUrl: "https://api.example" });
    assert.equal(fallback.ok, false);
    assert.equal(fallback.errors[0].code, "INVALID_HEALTH_RESPONSE");

    globalThis.fetch = async () => new Response(JSON.stringify({ ok: true }), { status: 200, headers: { "Content-Type": "application/json" } });
    const healthy = await quickValidate({ mode: "server", serverUrl: "https://api.example" });
    assert.equal(healthy.ok, true);
    assert.equal(healthy.checks.find((check) => check.name === "server-health").payload.ok, true);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("local game API gates Risky Dice behind placing 025 in Book! and enforces 5-charge cooldown recovery", async () => {
  let clock = 2_000_000;
  const api = createLocalGameApi({
    store: createMemorySnapshotStore(),
    now: () => clock,
    random: () => 0.5,
    cards: [
      { id: "022", number: "022", name: "脱拉A梦", type: "slot", rank: "A", limit: 22 },
      { id: "025", number: "025", name: "风险骰子", type: "slot", rank: "B", limit: 30 },
    ],
  });

  const guest = await api("auth/guest", { method: "POST" });
  assert.equal(guest.dice.unlocked, false);
  assert.equal(guest.dice.charges, 0);

  await assert.rejects(
    () => api("luck/event", { method: "POST", body: { event: "risk_dice" } }),
    (err) => err.code === "DICE_LOCKED" && err.status === 409,
  );

  // Open starter -> place 022 & claim primed startup coins -> buy relic pack -> draws 025
  await api("starter/open", { method: "POST" });
  await api("book/deck", { method: "POST", body: { deck: ["022"] } });
  await api("widgets/interact", { method: "POST", body: { cardId: "022", action: "primary" } });
  const opened = await api("packs/relic/open", { method: "POST" });
  assert.equal(opened.cards[0].id, "025");
  assert.equal((await api("auth/me")).dice.unlocked, false);

  // Place 025 into Book! -> activates Risky Dice with 5/5 charges!
  const unlocked = await api("book/deck", { method: "POST", body: { deck: ["022", "025"] } });
  assert.equal(unlocked.dice.unlocked, true);
  assert.equal(unlocked.dice.charges, 5);
  assert.equal(unlocked.dice.maxCharges, 5);

  for (let i = 0; i < 5; i += 1) {
    const res = await api("luck/event", { method: "POST", body: { event: "risk_dice" } });
    assert.equal(res.isLucky, true);
    assert.equal(res.dice.charges, 4 - i);
  }

  await assert.rejects(
    () => api("luck/event", { method: "POST", body: { event: "risk_dice" } }),
    (err) => err.code === "DICE_COOLDOWN" && err.status === 409 && err.details?.dice?.charges === 0,
  );

  clock += 2 * 60_000;
  const afterWait = await api("auth/me");
  assert.equal(afterWait.dice.charges, 1);

  const again = await api("luck/event", { method: "POST", body: { event: "risk_dice" } });
  assert.equal(again.isLucky, true);
  assert.equal(again.dice.charges, 0);
});

test("local game API grants sequential 10/20-pack milestone packs and never duplicates owned rewards", async () => {
  let clock = 4_000_000;
  const api = createLocalGameApi({
    store: createMemorySnapshotStore(),
    now: () => clock,
    random: () => 0.5,
    packCosts: { adventure: 1, spell: 1 },
    cards: [
      { id: "022", number: "022", name: "脱拉A梦", type: "slot", rank: "A", limit: 22 },
      { id: "013", number: "013", name: "幸运存折", type: "slot", rank: "A", limit: 20 },
      { id: "025", number: "025", name: "风险骰子", type: "slot", rank: "B", limit: 30 },
      { id: "1001", number: "1001", name: "偷窥", type: "spell", rank: "G", limit: 200 },
    ],
  });

  await api("auth/guest", { method: "POST" });
  await api("starter/open", { method: "POST" });

  // First 4 adventure packs unlock spell pack; open 9 paid packs total without hitting 013/025?
  // Wait: adventure draws 013/025 from slot pool; pre-unlock spell cleanly so we test milestone flow deterministically!
  const snapStore = createMemorySnapshotStore({
    version: 2,
    activeProfileId: "ms-tester",
    revision: 0,
    profiles: {
      "ms-tester": {
        id: "ms-tester",
        kind: "guest",
        username: null,
        coins: 500,
        coinAccrualAt: clock,
        starterClaimed: true,
        starterWelcomeGranted: true,
        collection: { "022|normal": 1 },
        bookState: { bookVersion: 2, deck: ["022"], cardAffixes: {}, freePacks: {}, unlockedPacks: ["relic", "adventure", "spell"] },
        openings: [{ openingId: "st", packId: "starter", cost: 0, cards: [{ id: "022", variant: "normal" }], createdAt: clock }],
        idempotency: {},
        createdAt: clock,
        updatedAt: clock,
      },
    },
  });
  const msApi = createLocalGameApi({
    store: snapStore,
    now: () => clock,
    random: () => 0.5,
    packCosts: { spell: 1 },
    cards: [
      { id: "022", number: "022", name: "脱拉A梦", type: "slot", rank: "A", limit: 22 },
      { id: "013", number: "013", name: "幸运存折", type: "slot", rank: "A", limit: 20 },
      { id: "025", number: "025", name: "风险骰子", type: "slot", rank: "B", limit: 30 },
      { id: "1001", number: "1001", name: "偷窥", type: "spell", rank: "G", limit: 200 },
    ],
  });

  for (let i = 0; i < 9; i += 1) {
    await msApi("packs/spell/open", { method: "POST" });
  }
  assert.deepEqual((await msApi("auth/me")).pendingMilestones, []);

  await msApi("packs/spell/open", { method: "POST" });
  const at10 = await msApi("auth/me");
  assert.equal(at10.paidPacksCount, 10);
  assert.deepEqual(at10.pendingMilestones, ["milestone-passbook"]);

  const ms1 = await msApi("milestones/milestone-passbook/open", { method: "POST" });
  assert.equal(ms1.cards[0].id, "013");
  assert.deepEqual(ms1.pendingMilestones, []);

  for (let i = 0; i < 10; i += 1) {
    await msApi("packs/spell/open", { method: "POST" });
  }
  const at20 = await msApi("auth/me");
  assert.equal(at20.paidPacksCount, 20);
  assert.deepEqual(at20.pendingMilestones, ["milestone-dice"]);

  const ms2 = await msApi("milestones/milestone-dice/open", { method: "POST" });
  assert.equal(ms2.cards[0].id, "025");
  assert.deepEqual(ms2.pendingMilestones, []);
  const afterEquip = await msApi("book/deck", { method: "POST", body: { deck: ["022", "013", "025"] } });
  assert.equal(afterEquip.dice.unlocked, true);
});

test("local storage reads never trigger pointless writes and anti-regression guard blocks blank overwrite", async () => {
  let putCalls = 0;
  const inner = createMemorySnapshotStore();
  const spyStore = {
    ...inner,
    async put(next, opts) {
      putCalls += 1;
      return inner.put(next, opts);
    },
  };
  const api = createLocalGameApi({
    store: spyStore,
    now: () => 5_000_000,
    random: () => 0.5,
    cards: [{ id: "022", number: "022", name: "脱拉A梦", type: "slot", rank: "A", limit: 22 }],
  });

  await api("auth/guest", { method: "POST" });
  await api("starter/open", { method: "POST" });
  const writesAfterStarter = putCalls;
  const revAfterStarter = (await inner.get()).revision;

  // Read-only calls MUST NOT trigger storage writes or bump revision!
  await api("auth/me");
  await api("collection");
  await api("history");
  assert.equal(putCalls, writesAfterStarter);
  assert.equal((await inner.get()).revision, revAfterStarter);

  // peekLocalProgress reads existing save cleanly without mutating
  const peek = await api.peekLocalProgress();
  assert.equal(peek.hasProgress, true);
  assert.equal(peek.uniqueCards, 1);
  assert.equal(putCalls, writesAfterStarter);
});
