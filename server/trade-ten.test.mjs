import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createApp } from "./index.mjs";

const CARDS = JSON.parse(readFileSync(new URL("../data/cards.json", import.meta.url), "utf8"));

async function makeClient() {
  const app = createApp({ dbPath: ":memory:", cards: CARDS, random: () => 0.999 });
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

test("server trade_ten uses the normal paid receipt and keeps the S02 unlock key", async (t) => {
  const client = await makeClient();
  t.after(() => client.close());

  const guest = await client.request("/api/auth/guest", { method: "POST", body: "{}" });
  assert.equal(guest.response.status, 200);
  const userId = guest.body.user.id;
  const book = guest.body.bookState;
  book.islandMap = { unlocked: true, gateVersion: 2, unlockedSites: [] };
  book.tradeShop = { day: "", revision: 5, offers: [], stock: { S02: 1 }, heavenEquipped: false };
  book.freePacks = { relic: 2, trade_ten: 1 };
  client.app.db.db.prepare("UPDATE users SET book_json = ?, coins = 1000 WHERE id = ?").run(JSON.stringify(book), userId);

  const packs = await client.request("/api/packs");
  assert.equal(packs.body.packs.some((pack) => pack.id === "trade_ten"), false);

  const outdated = await client.request("/api/packs/trade_ten/open", {
    method: "POST",
    headers: { "Idempotency-Key": "trade-server-old-price" },
    body: JSON.stringify({ expectedCost: 100, count: 10 }),
  });
  assert.equal(outdated.response.status, 409);
  assert.equal(outdated.body.error.code, "PACK_PRICE_CHANGED");
  assert.equal(client.app.db.db.prepare("SELECT coins FROM users WHERE id = ?").get(userId).coins, 1000);

  const open = await client.request("/api/packs/trade_ten/open", {
    method: "POST",
    headers: { "Idempotency-Key": "trade-server-1" },
    body: JSON.stringify({ expectedCost: 200, count: 10 }),
  });
  assert.equal(open.response.status, 200);
  assert.equal(open.body.pack.id, "trade_ten");
  assert.equal(open.body.pack.name, "十连抽卡包");
  assert.equal(open.body.pack.cardsPerPack, 10);
  assert.equal(open.body.cards.length, 10);
  assert.equal(open.body.coins, 800);
  assert.equal(open.body.coinDelta, -200);
  assert.equal(open.body.freePackUsed, false);
  assert.equal(open.body.tradeTicketUsed, undefined);
  assert.equal(open.body.session.paidPacksCount, 1);
  assert.equal(open.body.session.bookState.tradeShop.stock.S02, 1);
  assert.equal(open.body.session.bookState.tradeShop.revision, 5);
  assert.equal(open.body.session.bookState.freePacks.relic, 2);
  assert.equal(open.body.session.bookState.freePacks.trade_ten, 1);
  assert.deepEqual(open.body.freePacksGranted, {});

  const dbOpening = client.app.db.db.prepare("SELECT pack_id, cost FROM pack_openings WHERE user_id = ?").get(userId);
  assert.equal(dbOpening.pack_id, "trade_ten");
  assert.equal(dbOpening.cost, 200);
  assert.equal((await client.app.db.getMilestoneProgress(userId)).paidPacksCount, 1);

  const replay = await client.request("/api/packs/trade_ten/open", {
    method: "POST",
    headers: { "Idempotency-Key": "trade-server-1" },
    body: JSON.stringify({ count: 10 }),
  });
  assert.equal(replay.response.status, 200);
  assert.equal(replay.body.replayed, true);
  assert.deepEqual(replay.body.cards, open.body.cards);
  assert.equal(client.app.db.db.prepare("SELECT COUNT(*) AS count FROM pack_openings WHERE user_id = ?").get(userId).count, 1);

  const second = await client.request("/api/packs/trade_ten/open", {
    method: "POST",
    headers: { "Idempotency-Key": "trade-server-2" },
    body: JSON.stringify({ expectedCost: 200, count: 10 }),
  });
  assert.equal(second.response.status, 200);
  assert.equal(second.body.replayed, false);
  assert.ok(second.body.coins < open.body.coins);
  assert.equal(second.body.pack.cost, 200);
  const refunds = second.body.cards.reduce((sum, card) => sum + (card.overflowRefundCoins ?? 0), 0);
  assert.equal(second.body.coinDelta, -200 + refunds);
  assert.equal(second.body.session.paidPacksCount, 2);
  assert.equal(second.body.session.bookState.tradeShop.stock.S02, 1);

  const history = await client.request("/api/history");
  assert.equal(history.response.status, 200);
  assert.equal(history.body.openings[0].pack.name, "十连抽卡包");
  assert.equal(history.body.openings[0].cost, 200);
  assert.equal(history.body.openings[0].tradeTicketUsed, undefined);
});

test("server trade_ten rejects a forged open before consuming stock when the map is locked", async (t) => {
  const client = await makeClient();
  t.after(() => client.close());
  const guest = await client.request("/api/auth/guest", { method: "POST", body: "{}" });
  const userId = guest.body.user.id;
  const book = guest.body.bookState;
  book.islandMap = { unlocked: false, gateVersion: 2, unlockedSites: [] };
  book.tradeShop = { day: "", revision: 2, offers: [], stock: { S02: 1 }, heavenEquipped: false };
  client.app.db.db.prepare("UPDATE users SET book_json = ? WHERE id = ?").run(JSON.stringify(book), userId);

  const locked = await client.request("/api/packs/trade_ten/open", {
    method: "POST",
    headers: { "Idempotency-Key": "trade-server-locked" },
    body: JSON.stringify({ expectedCost: 200, count: 10 }),
  });
  assert.equal(locked.response.status, 409);
  assert.equal(locked.body.error.code, "PACK_LOCKED");
  const saved = JSON.parse(client.app.db.db.prepare("SELECT book_json FROM users WHERE id = ?").get(userId).book_json);
  assert.equal(saved.tradeShop.stock.S02, 1);
  assert.equal(saved.tradeShop.revision, 2);
});

test("server trade_ten requires the exact permanent S02 unlock key", async (t) => {
  const client = await makeClient();
  t.after(() => client.close());
  const guest = await client.request("/api/auth/guest", { method: "POST", body: "{}" });
  const userId = guest.body.user.id;
  const book = guest.body.bookState;
  book.islandMap = { unlocked: true, gateVersion: 2, unlockedSites: [] };
  book.tradeShop = { day: "", revision: 3, offers: [], stock: {}, heavenEquipped: false };
  client.app.db.db.prepare("UPDATE users SET book_json = ?, coins = 1000 WHERE id = ?").run(JSON.stringify(book), userId);

  const locked = await client.request("/api/packs/trade_ten/open", {
    method: "POST",
    headers: { "Idempotency-Key": "trade-server-no-key" },
    body: JSON.stringify({ expectedCost: 200, count: 10 }),
  });
  assert.equal(locked.response.status, 409);
  assert.equal(locked.body.error.code, "TRADE_PACK_LOCKED");
});
