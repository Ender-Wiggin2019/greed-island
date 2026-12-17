import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createApp } from "./index.mjs";

const CARDS = JSON.parse(readFileSync(new URL("../data/cards.json", import.meta.url), "utf8"));
const NOW = 1_800_000_000_000;

async function makeClient() {
  const app = createApp({ dbPath: ":memory:", cards: CARDS, random: () => 0.999, now: () => NOW });
  await new Promise((resolve) => app.listen(0, "127.0.0.1", resolve));
  const base = `http://127.0.0.1:${app.address().port}`;
  let cookie = "";

  async function request(path, init = {}) {
    const headers = new Headers(init.headers);
    if (cookie) headers.set("Cookie", cookie);
    const response = await fetch(base + path, { ...init, headers });
    const setCookie = response.headers.get("set-cookie");
    if (setCookie) cookie = setCookie.split(";", 1)[0];
    const text = await response.text();
    return { response, body: text ? JSON.parse(text) : null };
  }

  return {
    app,
    request,
    close: () => new Promise((resolve) => app.close(() => { app.closeDatabase(); resolve(); })),
  };
}

function rpsMatch(status, finishedAt = null) {
  return {
    status,
    round: 1,
    totalRounds: 8,
    drawsInRound: 0,
    lastPlayerHand: null,
    history: [],
    startedAt: finishedAt === null ? NOW : finishedAt - 1_000,
    finishedAt,
    rewardClaimed: null,
  };
}

function islandMap({ unlockedSites = [], activeMatch = null } = {}) {
  return {
    unlocked: true,
    unlockedAt: NOW - 10_000,
    gateVersion: 2,
    unlockedSites: ["masadora_shop", ...unlockedSites],
    achievements: [],
    rps: {
      championships: 0,
      roundsWon: 0,
      matchesPlayed: activeMatch ? 1 : 0,
      currentStreak: 0,
      bestStreak: 0,
      activeMatch,
    },
    minigames: {},
  };
}

function saveBook(client, userId, book, coins) {
  client.app.db.db.prepare("UPDATE users SET book_json = ?, coins = ? WHERE id = ?")
    .run(JSON.stringify(book), coins, userId);
}

async function createGuest(client, book, coins) {
  const guest = await client.request("/api/auth/guest", { method: "POST", body: "{}" });
  assert.equal(guest.response.status, 200);
  saveBook(client, guest.body.user.id, { ...guest.body.bookState, islandMap: book }, coins);
  return guest.body.user.id;
}

test("map routes require discovered sites and never implicitly start a match on play", async (t) => {
  const client = await makeClient();
  t.after(() => client.close());

  const book = islandMap();
  const userId = await createGuest(client, book, 0);

  const lockedRps = await client.request("/api/map/rps-start", { method: "POST", body: "{}" });
  assert.equal(lockedRps.response.status, 409);
  assert.equal(lockedRps.body.error.code, "MAP_SITE_LOCKED");

  const lockedMinigame = await client.request("/api/map/minigame-start", {
    method: "POST",
    body: JSON.stringify({ siteId: "soufrabi_dodgeball" }),
  });
  assert.equal(lockedMinigame.response.status, 409);
  assert.equal(lockedMinigame.body.error.code, "MAP_SITE_LOCKED");

  const discovered = {
    ...book,
    unlockedSites: ["masadora_shop", "antokiba_rps", "soufrabi_dodgeball"],
  };
  const saved = JSON.parse(client.app.db.db.prepare("SELECT book_json FROM users WHERE id = ?").get(userId).book_json);
  saveBook(client, userId, { ...saved, islandMap: discovered }, 0);

  const implicitRps = await client.request("/api/map/rps-play", {
    method: "POST",
    body: JSON.stringify({ hand: "rock" }),
  });
  assert.equal(implicitRps.response.status, 409);
  assert.equal(implicitRps.body.error.code, "MAP_MATCH_INACTIVE");

  const implicitMinigame = await client.request("/api/map/minigame-play", {
    method: "POST",
    body: JSON.stringify({ siteId: "soufrabi_dodgeball", choice: "wave_clear" }),
  });
  assert.equal(implicitMinigame.response.status, 409);
  assert.equal(implicitMinigame.body.error.code, "MAP_MATCH_INACTIVE");
});

test("recent map losses allow one paid retry without double-charging concurrent requests", async (t) => {
  const client = await makeClient();
  t.after(() => client.close());

  const finishedAt = NOW - 1_000;
  const book = islandMap({
    unlockedSites: ["antokiba_rps"],
    activeMatch: rpsMatch("eliminated", finishedAt),
  });
  const userId = await createGuest(client, book, 100);

  const cooldown = await client.request("/api/map/rps-start", { method: "POST", body: "{}" });
  assert.equal(cooldown.response.status, 409);
  assert.equal(cooldown.body.error.code, "MAP_COOLDOWN");
  assert.equal(client.app.db.db.prepare("SELECT coins FROM users WHERE id = ?").get(userId).coins, 100);

  const retry = { retryFinishedAt: finishedAt, expectedCost: 50 };
  const [rpsRetry, minigameRetry] = await Promise.all([
    client.request("/api/map/rps-start", { method: "POST", body: JSON.stringify(retry) }),
    client.request("/api/map/minigame-start", {
      method: "POST",
      body: JSON.stringify({ siteId: "antokiba_rps", ...retry }),
    }),
  ]);
  const concurrent = [rpsRetry, minigameRetry];
  assert.ok(concurrent.every(({ response }) => response.status === 200 || response.status === 409));
  assert.ok(concurrent.some(({ response }) => response.status === 200));
  assert.equal(concurrent.filter(({ body }) => body?.coinDelta === -50).length, 1);
  assert.equal(client.app.db.db.prepare("SELECT coins FROM users WHERE id = ?").get(userId).coins, 50);

  const afterRetry = JSON.parse(client.app.db.db.prepare("SELECT book_json FROM users WHERE id = ?").get(userId).book_json);
  assert.equal(afterRetry.islandMap.rps.activeMatch.status, "active");
  assert.equal(afterRetry.islandMap.rps.matchesPlayed, 2);

  const stale = await client.request("/api/map/rps-start", {
    method: "POST",
    body: JSON.stringify(retry),
  });
  assert.equal(stale.response.status, 409);
  assert.equal(stale.body.error.code, "MAP_RETRY_STALE");
  assert.equal(client.app.db.db.prepare("SELECT coins FROM users WHERE id = ?").get(userId).coins, 50);
});

test("map retry rejects an insufficient wallet without changing the eliminated match", async (t) => {
  const client = await makeClient();
  t.after(() => client.close());

  const finishedAt = NOW - 1_000;
  const book = islandMap({
    unlockedSites: ["antokiba_rps"],
    activeMatch: rpsMatch("eliminated", finishedAt),
  });
  const userId = await createGuest(client, book, 49);

  const result = await client.request("/api/map/minigame-start", {
    method: "POST",
    body: JSON.stringify({ siteId: "antokiba_rps", retryFinishedAt: finishedAt, expectedCost: 50 }),
  });
  assert.equal(result.response.status, 409);
  assert.equal(result.body.error.code, "INSUFFICIENT_COINS");
  assert.equal(client.app.db.db.prepare("SELECT coins FROM users WHERE id = ?").get(userId).coins, 49);
  const saved = JSON.parse(client.app.db.db.prepare("SELECT book_json FROM users WHERE id = ?").get(userId).book_json);
  assert.equal(saved.islandMap.rps.activeMatch.status, "eliminated");
  assert.equal(saved.islandMap.rps.activeMatch.finishedAt, finishedAt);
});
