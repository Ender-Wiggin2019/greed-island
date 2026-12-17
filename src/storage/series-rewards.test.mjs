import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { DatabaseSync } from "node:sqlite";
import bundledCards from "../../data/cards.json" with { type: "json" };
import { prepareBookState, settleOpenedPack } from "../adventure-actions.js";
import { createEmptyBookState } from "../book-engine.js";
import { createLocalGameApi } from "./local-game-api.js";
import { createMemorySnapshotStore } from "./index.js";
import { createRuntime } from "../../server/shared.mjs";
import { NodeDatabase } from "../../server/node-db.mjs";
import { D1Database } from "../../server/d1-db.mjs";
import { SCHEMA_SQL } from "../../server/schema.mjs";

const catalogById = new Map(bundledCards.map((c) => [String(c.id), c]));

const JEWEL_IDS = ["073", "074", "075", "076", "077", "078", "079"];

function makeCardsByIds(ids) {
  return ids.map((id) => catalogById.get(id)).filter(Boolean);
}

test("prepareBookState never retroactively claims or grants series rewards for pre-existing completed sets", () => {
  const collection = Object.fromEntries(JEWEL_IDS.map((id) => [`${id}|normal`, 1]));
  const { bookState } = prepareBookState(createEmptyBookState(), {
    collection,
    catalogById,
    paidPacksCount: 5,
  });
  assert.deepEqual(bookState.seriesRewardsClaimed, []);
  assert.deepEqual(bookState.catalogAltUnlocked, []);
});

test("settleOpenedPack grants a series full-art card on first completion and via compatibility flag on next matching draw", () => {
  const pack = { id: "relic", name: "基础包", cost: 10, cardsPerPack: 1 };

  // 1) Pre-launch completed set (all 7 fateful-jewels owned, flag unset):
  //    Drawing an unrelated card ("001") must NOT trigger the reward.
  const preExistingCollection = Object.fromEntries(JEWEL_IDS.map((id) => [`${id}|normal`, 1]));
  const { bookState } = prepareBookState(createEmptyBookState(), {
    collection: preExistingCollection,
    catalogById,
    paidPacksCount: 5,
  });
  const unrelated = settleOpenedPack({
    bookState,
    pack,
    draws: [{ id: "001", variant: "normal" }],
    collection: preExistingCollection,
    catalog: bundledCards,
    catalogById,
    coins: 100,
    luck: 0,
    chargeCost: 10,
    isPaid: true,
    isShopPack: true,
    updateLuck: true,
    random: () => 0.5,
  });
  assert.deepEqual(unrelated.seriesCompletionRewards, []);
  assert.deepEqual(bookState.seriesRewardsClaimed, []);

  // 2) Next draw pulls a card belonging to fateful-jewels ("075"):
  //    Set is complete & flag not yet claimed -> rewards 1 full-art from fateful-jewels and sets flag.
  const matched = settleOpenedPack({
    bookState,
    pack,
    draws: [{ id: "075", variant: "normal" }],
    collection: { ...preExistingCollection, "001|normal": 1 },
    catalog: bundledCards,
    catalogById,
    coins: 90,
    luck: 0,
    chargeCost: 10,
    isPaid: true,
    isShopPack: true,
    updateLuck: true,
    random: () => 0.5,
  });
  assert.equal(matched.seriesCompletionRewards.length, 1);
  const reward = matched.seriesCompletionRewards[0];
  assert.equal(reward.seriesId, "fateful-jewels");
  assert.ok(JEWEL_IDS.includes(reward.cardId));
  assert.equal(reward.variant, "alt");
  assert.equal(reward.isNewAlt, true);
  assert.ok(bookState.seriesRewardsClaimed.includes("fateful-jewels"));
  assert.ok(bookState.catalogAltUnlocked.includes(reward.cardId));
  assert.ok(
    matched.collectionDelta.some((c) => c.cardId === reward.cardId && c.variant === "alt" && c.delta === 1),
    "collectionDelta must include +1 alt copy of the rewarded card",
  );

  // 3) Drawing another fateful-jewels card afterwards must NOT grant a second reward.
  const second = settleOpenedPack({
    bookState,
    pack,
    draws: [{ id: "073", variant: "normal" }],
    collection: { ...preExistingCollection, "001|normal": 1, [`${reward.cardId}|alt`]: 1 },
    catalog: bundledCards,
    catalogById,
    coins: 80,
    luck: 0,
    chargeCost: 10,
    isPaid: true,
    isShopPack: true,
    updateLuck: true,
    random: () => 0.5,
  });
  assert.deepEqual(second.seriesCompletionRewards, []);
});

test("Local Browser API: non-retroactive legacy save, compatibility reward on matching pull, replay safety, and archive round-trip", async () => {
  const legacyTimestamp = 1_700_000_000_000;
  const legacyCollection = Object.fromEntries(JEWEL_IDS.map((id) => [`${id}|normal`, 1]));
  const legacyProfile = {
    id: "local-legacy-1",
    kind: "guest",
    username: null,
    usernameNorm: null,
    passwordHash: null,
    coins: 500,
    luck: 0,
    diceAccrualAt: null,
    coinAccrualAt: legacyTimestamp,
    starterClaimed: true,
    starterWelcomeGranted: true,
    collection: legacyCollection,
    bookState: createEmptyBookState(),
    openings: [],
    idempotency: {},
    createdAt: legacyTimestamp,
    updatedAt: legacyTimestamp,
  };
  delete legacyProfile.bookState.seriesRewardsClaimed;
  const store = createMemorySnapshotStore({
    version: 2,
    activeProfileId: legacyProfile.id,
    profiles: { [legacyProfile.id]: legacyProfile },
    revision: 1,
  });

  // Restrict catalog to only fateful-jewels + 001 so we can deterministically pull from fateful-jewels.
  const miniCards = makeCardsByIds(JEWEL_IDS);
  const api = createLocalGameApi({
    store,
    cards: miniCards,
    now: () => legacyTimestamp + 60_000,
    random: () => 0.5, // normal pull (0.5 >= 0.04)
  });

  // Loading session must NOT retroactively grant rewards or backfill the flag.
  const meBefore = await api("auth/me");
  assert.deepEqual(meBefore.bookState.seriesRewardsClaimed, []);
  const colBefore = await api("collection");
  assert.equal((colBefore.cards || []).filter((e) => e.variant === "alt").length, 0);

  // Open a relic pack: draws one fateful-jewels normal card -> triggers series completion reward!
  const open1 = await api("packs/relic/open", {
    method: "POST",
    headers: { "Idempotency-Key": "series-test-open-1" },
    body: { expectedUserId: legacyProfile.id },
  });
  assert.equal(open1.cards.length, 1);
  assert.equal(open1.cards[0].variant, "normal");
  assert.equal(open1.seriesCompletionRewards.length, 1);
  const reward = open1.seriesCompletionRewards[0];
  assert.equal(reward.seriesId, "fateful-jewels");
  assert.ok(JEWEL_IDS.includes(reward.cardId));
  assert.equal(reward.variant, "alt");
  assert.equal(reward.card.id, reward.cardId);
  assert.equal(reward.card.variant, "alt");
  assert.ok(open1.session.bookState.seriesRewardsClaimed.includes("fateful-jewels"));

  // Collection now owns +1 full-art copy of the rewarded card.
  const colAfter = await api("collection");
  const altEntry = (colAfter.cards || []).find((e) => e.card.id === reward.cardId && e.variant === "alt");
  assert.equal(altEntry?.copies, 1);

  // Idempotent replay returns the exact same reward and does NOT add a second copy.
  const replay = await api("packs/relic/open", {
    method: "POST",
    headers: { "Idempotency-Key": "series-test-open-1" },
    body: { expectedUserId: legacyProfile.id },
  });
  assert.equal(replay.replayed, true);
  assert.equal(replay.seriesCompletionRewards.length, 1);
  assert.equal(replay.seriesCompletionRewards[0].cardId, reward.cardId);
  assert.equal(replay.seriesCompletionRewards[0].card.id, reward.cardId);
  const colReplay = await api("collection");
  assert.equal(
    (colReplay.cards || []).find((e) => e.card.id === reward.cardId && e.variant === "alt")?.copies,
    1,
  );

  // History carries seriesCompletionRewards for pending-opening recovery.
  const hist = await api("history");
  assert.equal(hist.openings[0].seriesCompletionRewards?.length, 1);
  assert.equal(hist.openings[0].seriesCompletionRewards[0].cardId, reward.cardId);

  // Next pack opening from the same series must NOT grant again.
  const open2 = await api("packs/relic/open", {
    method: "POST",
    headers: { "Idempotency-Key": "series-test-open-2" },
    body: { expectedUserId: legacyProfile.id },
  });
  assert.deepEqual(open2.seriesCompletionRewards, []);

  // Exporting and re-importing a sealed memory card preserves seriesRewardsClaimed.
  const exported = await api.exportMemoryCard();
  const imported = await api.importMemoryCard(JSON.stringify(exported.archive));
  assert.ok(imported.session.bookState.seriesRewardsClaimed.includes("fateful-jewels"));
});

test("Server runtime (Node SQLite): atomic series reward persistence, replay, and no double reward", async () => {
  const miniCards = makeCardsByIds(JEWEL_IDS);
  const dbPath = `:memory:`;
  const db = new NodeDatabase(dbPath);
  const nowTs = 1_700_000_000_000;
  const app = createRuntime({
    db,
    getCards: () => miniCards,
    now: () => nowTs,
    random: () => 0.5,
  });

  // Create guest via HTTP
  const guestRes = await app(new Request("http://localhost/api/auth/guest", { method: "POST" }));
  assert.equal(guestRes.status, 200);
  const cookie = guestRes.headers.get("set-cookie").split(";")[0];
  const guestBody = await guestRes.json();
  const userId = guestBody.user.id;

  // Seed 6 of 7 fateful-jewels directly in DB + coins to simulate completing the set on the next draw.
  // Actually seed all 7 normal cards with legacy book_json (no seriesRewardsClaimed) to test compatibility end-to-end!
  const legacyBook = createEmptyBookState();
  delete legacyBook.seriesRewardsClaimed;
  db.db.prepare("UPDATE users SET coins = 200, book_json = ? WHERE id = ?").run(JSON.stringify(legacyBook), userId);
  const ins = db.db.prepare(
    "INSERT INTO card_collection (user_id, card_id, variant, copies, created_at, updated_at) VALUES (?, ?, 'normal', 1, ?, ?)",
  );
  for (const id of JEWEL_IDS) ins.run(userId, id, nowTs, nowTs);

  // /api/me must NOT retroactively grant a full-art card.
  const meRes = await app(new Request("http://localhost/api/me", { headers: { Cookie: cookie } }));
  const meBody = await meRes.json();
  assert.deepEqual(meBody.bookState.seriesRewardsClaimed, []);
  assert.equal((await db.getCollection(userId)).filter((r) => r.variant === "alt").length, 0);

  // Open a relic pack -> draws a fateful-jewels card -> awards 1 full-art card atomically.
  const openRes = await app(
    new Request("http://localhost/api/packs/relic/open", {
      method: "POST",
      headers: { Cookie: cookie, "Content-Type": "application/json", "Idempotency-Key": "srv-series-1" },
      body: JSON.stringify({ expectedUserId: userId }),
    }),
  );
  assert.equal(openRes.status, 200);
  const openBody = await openRes.json();
  assert.equal(openBody.cards.length, 1);
  assert.equal(openBody.seriesCompletionRewards.length, 1);
  const reward = openBody.seriesCompletionRewards[0];
  assert.equal(reward.seriesId, "fateful-jewels");
  assert.ok(JEWEL_IDS.includes(reward.cardId));
  assert.equal(reward.card.variant, "alt");
  assert.ok(openBody.session.bookState.seriesRewardsClaimed.includes("fateful-jewels"));

  // DB card_collection received the full-art card while pack_openings.cards_json kept only the 1 drawn card.
  const colRows = await db.getCollection(userId);
  const altRow = colRows.find((r) => r.card_id === reward.cardId && r.variant === "alt");
  assert.equal(altRow?.copies, 1);
  const openingRow = await db.getOpeningByIdempotency(userId, "srv-series-1");
  assert.equal(JSON.parse(openingRow.cards_json).length, 1);

  // Replay returns the exact same reward without adding another copy.
  const replayRes = await app(
    new Request("http://localhost/api/packs/relic/open", {
      method: "POST",
      headers: { Cookie: cookie, "Content-Type": "application/json", "Idempotency-Key": "srv-series-1" },
      body: JSON.stringify({ expectedUserId: userId }),
    }),
  );
  const replayBody = await replayRes.json();
  assert.equal(replayBody.replayed, true);
  assert.equal(replayBody.seriesCompletionRewards.length, 1);
  assert.equal(replayBody.seriesCompletionRewards[0].cardId, reward.cardId);
  assert.equal(
    (await db.getCollection(userId)).find((r) => r.card_id === reward.cardId && r.variant === "alt")?.copies,
    1,
  );

  // Second pack touching fateful-jewels does not re-trigger.
  const open2Res = await app(
    new Request("http://localhost/api/packs/relic/open", {
      method: "POST",
      headers: { Cookie: cookie, "Content-Type": "application/json", "Idempotency-Key": "srv-series-2" },
      body: JSON.stringify({ expectedUserId: userId }),
    }),
  );
  const open2Body = await open2Res.json();
  assert.deepEqual(open2Body.seriesCompletionRewards, []);
  db.close();
});

test("D1Database chargeAndRecordOpening atomically persists rewardCards separately from cards_json", async () => {
  const sqlite = new DatabaseSync(":memory:");
  sqlite.exec("PRAGMA foreign_keys = ON;");
  sqlite.exec(SCHEMA_SQL);
  const fakeD1 = {
    prepare(sql) {
      const makeStmt = (values = []) => ({
        sql,
        values,
        bind: (...v) => makeStmt(v),
        run: async () => {
          const r = sqlite.prepare(sql).run(...values);
          return { success: true, meta: { changes: r.changes, last_row_id: r.lastInsertRowid } };
        },
        first: async () => sqlite.prepare(sql).get(...values) ?? null,
        all: async () => ({ success: true, results: sqlite.prepare(sql).all(...values), meta: { changes: 0 } }),
      });
      return makeStmt();
    },
    async batch(statements) {
      sqlite.exec("BEGIN IMMEDIATE");
      try {
        const results = [];
        for (const stmt of statements) {
          if (/^\s*SELECT\b/iu.test(stmt.sql)) {
            const row = sqlite.prepare(stmt.sql).get(...stmt.values);
            results.push({ success: true, results: row ? [row] : [], meta: { changes: 0 } });
          } else {
            const r = sqlite.prepare(stmt.sql).run(...stmt.values);
            results.push({ success: true, meta: { changes: r.changes, last_row_id: r.lastInsertRowid } });
          }
        }
        sqlite.exec("COMMIT");
        return results;
      } catch (e) {
        sqlite.exec("ROLLBACK");
        throw e;
      }
    },
  };
  const db = new D1Database(fakeD1);
  await db.createUser({
    id: "d1-u1",
    username: null,
    usernameNorm: null,
    passwordHash: null,
    isGuest: true,
    coins: 50,
    coinAccrualAt: 1000,
    createdAt: 1000,
    updatedAt: 1000,
  });
  const res = await db.chargeAndRecordOpening({
    id: "d1-open-1",
    userId: "d1-u1",
    packId: "relic",
    cost: 10,
    cards: [{ id: "079", variant: "normal" }],
    rewardCards: [{ id: "073", variant: "alt" }],
    idempotencyKey: "d1-key-1",
    now: 2000,
  });
  assert.equal(res.status, "created");
  assert.equal(JSON.parse(res.opening.cards_json).length, 1);
  const col = await db.getCollection("d1-u1");
  assert.equal(col.find((r) => r.card_id === "079" && r.variant === "normal")?.copies, 1);
  assert.equal(col.find((r) => r.card_id === "073" && r.variant === "alt")?.copies, 1);
  sqlite.close();
});
