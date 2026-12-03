import test from "node:test";
import assert from "node:assert/strict";
import { createLocalGameApi } from "./local-game-api.js";
import { createMemorySnapshotStore } from "./index.js";
import { gameApi, quickValidate } from "./game-api.js";
import { normalizeServerUrl, setGameMode, getStorageScope } from "./config.js";

test("local game API persists profiles, accrual, collection, and idempotent openings", async () => {
  let clock = 1_000_000;
  const api = createLocalGameApi({
    store: createMemorySnapshotStore(),
    now: () => clock,
    random: () => 0,
    cards: [
      { id: "spell-1", number: "1001", name: "Spell", type: "spell", rank: "G" },
      { id: "gm-1", number: "GM", name: "GM", type: "gm", rank: "GM" },
    ],
  });

  assert.equal((await api("auth/me")).authenticated, false);
  const guest = await api("auth/guest", { method: "POST" });
  assert.equal(guest.user.kind, "guest");
  assert.equal(guest.coins, 100);

  const open = await api("packs/spell/open", {
    method: "POST",
    headers: { "Idempotency-Key": "local-open-1" },
    body: { expectedUserId: guest.user.id },
  });
  assert.equal(open.cards.length, 5);
  assert.equal(open.cards.every((card) => card.type !== "gm"), true);
  assert.equal(open.coins, 80);

  const replay = await api("packs/spell/open", {
    method: "POST",
    headers: { "Idempotency-Key": "local-open-1" },
    body: { expectedUserId: guest.user.id },
  });
  assert.equal(replay.replayed, true);
  assert.equal(replay.openingId, open.openingId);
  assert.equal(replay.coins, 80);

  clock += 120_000;
  assert.equal((await api("auth/me")).coins, 82);
  assert.equal((await api("history")).openings.length, 1);
  assert.equal((await api("collection")).totalCopies, 5);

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
  assert.equal((await api("history")).openings.length, 1);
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
