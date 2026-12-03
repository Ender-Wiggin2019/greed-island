import test from "node:test";
import assert from "node:assert/strict";
import { createLocalGameApi } from "./local-game-api.js";
import { createMemorySnapshotStore } from "./index.js";
import { gameApi, quickValidate } from "./game-api.js";
import { normalizeServerUrl, setGameMode, getStorageScope } from "./config.js";

test("local game API persists profiles, A-22 starter + Toraemon 3-cap pocket claim, collection, and idempotent openings", async () => {
  let clock = 1_000_000;
  const api = createLocalGameApi({
    store: createMemorySnapshotStore(),
    now: () => clock,
    random: () => 0.5,
    cards: [
      { id: "022", number: "022", name: "虎艾蒙", type: "slot", rank: "A", limit: 22 },
      { id: "spell-1", number: "1001", name: "Spell", type: "spell", rank: "G" },
      { id: "gm-1", number: "GM", name: "GM", type: "gm", rank: "GM" },
    ],
  });

  assert.equal((await api("auth/me")).authenticated, false);
  const guest = await api("auth/guest", { method: "POST" });
  assert.equal(guest.user.kind, "guest");
  assert.equal(guest.coins, 100);
  assert.equal(guest.starterClaimed, false);

  // Starter pack guarantees A-22 Toraemon (0 cost, normal variant since random()=0.5 >= 0.04)
  const starter = await api("starter/open", { method: "POST" });
  assert.equal(starter.pack.id, "starter");
  assert.equal(starter.cards.length, 1);
  assert.equal(starter.cards[0].id, "022");
  assert.equal(starter.cards[0].variant, "normal");
  assert.equal(starter.coins, 100);
  assert.equal(starter.pocket.unlocked, true);
  assert.equal(starter.pocket.charges, 1);
  assert.equal(starter.pocket.claimableCoins, 10);

  // Claim welcome stash (+10 => 110), then buy spell pack (-20 => 90)
  const welcome = await api("pocket/claim", { method: "POST" });
  assert.equal(welcome.claimed, true);
  assert.equal(welcome.earnedCoins, 10);
  assert.equal(welcome.coins, 110);

  const open = await api("packs/spell/open", {
    method: "POST",
    headers: { "Idempotency-Key": "local-open-1" },
    body: { expectedUserId: guest.user.id },
  });
  assert.equal(open.cards.length, 5);
  assert.equal(open.cards.every((card) => card.type !== "gm"), true);
  assert.equal(open.coins, 90);

  const replay = await api("packs/spell/open", {
    method: "POST",
    headers: { "Idempotency-Key": "local-open-1" },
    body: { expectedUserId: guest.user.id },
  });
  assert.equal(replay.replayed, true);
  assert.equal(replay.openingId, open.openingId);
  assert.equal(replay.coins, 90);

  // Advance 25 minutes -> no silent uncapped accrual, pocket caps strictly at 3 charges (+30 coins)
  clock += 25 * 60_000;
  const beforeClaim = await api("auth/me");
  assert.equal(beforeClaim.coins, 90);
  assert.equal(beforeClaim.pocket.charges, 3);
  assert.equal(beforeClaim.pocket.claimableCoins, 30);
  assert.equal(beforeClaim.pocket.isFull, true);

  const capClaim = await api("pocket/claim", { method: "POST" });
  assert.equal(capClaim.claimed, true);
  assert.equal(capClaim.claimedCharges, 3);
  assert.equal(capClaim.earnedCoins, 30);
  assert.equal(capClaim.coins, 120);
  assert.equal(capClaim.pocket.charges, 0);

  assert.equal((await api("history")).openings.length, 2);
  assert.equal((await api("collection")).totalCopies, 6);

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

test("local mode shares the ordered pack catalog and rare archive pool", async () => {
  const randomValues = [0, 0.5];
  const api = createLocalGameApi({
    store: createMemorySnapshotStore(),
    random: () => randomValues.shift() ?? 0.5,
    cards: [
      { id: "slot-b", number: "B", name: "B pocket", type: "slot", rank: "B" },
      { id: "rare-ss", number: "SS", name: "SS pocket", type: "slot", rank: "SS" },
      { id: "rare-s", number: "S", name: "S pocket", type: "slot", rank: "S" },
      { id: "rare-a", number: "A", name: "A pocket", type: "slot", rank: "A" },
      { id: "rare-gm", number: "GM", name: "GM pocket", type: "gm", rank: "SS" },
    ],
  });

  const packs = await api("packs");
  assert.deepEqual(packs.defaultOrder, ["relic", "adventure", "rare", "spell"]);
  assert.deepEqual(packs.packs.find((pack) => pack.id === "rare"), {
    id: "rare", name: "稀有典藏包", cost: 65, cardsPerPack: 1, filter: "rare",
    altChance: 0.04, cardType: "slot", ranks: ["SS", "S", "A"],
  });

  const guest = await api("auth/guest", { method: "POST" });
  const opening = await api("packs/rare/open", {
    method: "POST",
    headers: { "Idempotency-Key": "local-rare" },
    body: { expectedUserId: guest.user.id },
  });
  assert.equal(opening.cards.length, 1);
  assert.equal(opening.cards[0].id, "rare-ss");
  assert.equal(opening.cards[0].type, "slot");
  assert.equal(opening.cards[0].variant, "normal");
  assert.equal(opening.coins, 35);
});

test("mode switching requires explicit confirmation and server URLs stay http(s)-only", () => {
  const pending = setGameMode("local");
  assert.equal(pending.requiresConfirmation, true);
  assert.equal(pending.changed, false);
  const changed = setGameMode("local", { confirm: true });
  assert.equal(changed.mode, "local");
  assert.equal(getStorageScope("local"), "local");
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
