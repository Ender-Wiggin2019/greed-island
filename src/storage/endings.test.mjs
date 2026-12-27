import { GM_CARD_IDS } from "../domain/cards-catalog.ts";
import { REGISTERED_STEREO_CARD_IDS } from "../utils/stereo-collection.js";
import test from "node:test";
import assert from "node:assert/strict";
import { createLocalGameApi } from "./local-game-api.js";
import { createMemorySnapshotStore } from "./index.js";
import {
  REGULAR_ENDING_CARD_IDS, endingProgress, pendingEnding,
} from "../domain/endings.js";

const NOW = 1_800_000_000_000;

function endingStore() {
  return createMemorySnapshotStore({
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
        coins: 0,
        luck: 0,
        coinAccrualAt: NOW,
        starterClaimed: true,
        starterWelcomeGranted: true,
        collection: {},
        bookState: {
          bookVersion: 2,
          rulesVersion: 4,
          deck: [],
          cardAffixes: {},
          unlockedPacks: ["relic"],
          freePacks: {},
          tutorial: { step: "done" },
          catalogUnlocked: [...REGULAR_ENDING_CARD_IDS],
          catalogAltUnlocked: [...REGULAR_ENDING_CARD_IDS],
          catalogStereoUnlocked: [...REGISTERED_STEREO_CARD_IDS],
          gmUnlocked: [...GM_CARD_IDS],
        },
        openings: [],
        idempotency: {},
        createdAt: NOW,
        updatedAt: NOW,
      },
    },
  });
}

test("local book/ending is gated, immutable, idempotent, and persists through archive/memory export", async () => {
  const store = endingStore();
  const api = createLocalGameApi({ store, now: () => NOW });
  const before = await api("auth/me");
  assert.equal(before.bookState.endings, undefined, "complete saves do not auto-claim an ending");

  const cardId = REGULAR_ENDING_CARD_IDS[0];
  const first = await api("book/ending", {
    method: "POST",
    body: { expectedUserId: "hunter", kind: "first", cardId, variant: "normal" },
  });
  assert.equal(first.ending.first.cardId, cardId);
  assert.equal(first.ending.first.at, NOW);
  assert.deepEqual(first.cards, []);
  assert.deepEqual((await api("collection")).cards, []);

  const replay = await api("book/ending", {
    method: "POST",
    body: { expectedUserId: "hunter", kind: "first", cardId, variant: "normal" },
  });
  assert.equal(replay.idempotent, true);
  await assert.rejects(
    () => api("book/ending", {
      method: "POST",
      body: { expectedUserId: "hunter", kind: "first", cardId: REGULAR_ENDING_CARD_IDS[1], variant: "normal" },
    }),
    (error) => error.code === "ENDING_ALREADY_CHOSEN",
  );

  const final = await api("book/ending", {
    method: "POST",
    body: { expectedUserId: "hunter", kind: "true" },
  });
  assert.equal(final.ending.trueAt, NOW);
  assert.deepEqual(final.bonusCard, { id: "island-owner", variant: "alt", uncounted: true });
  assert.deepEqual(final.cards, []);

  const { memoryCode, archive } = await api.exportMemoryCard();
  for (const data of [memoryCode, JSON.stringify(archive)]) {
    const restored = createLocalGameApi({ store: createMemorySnapshotStore(), now: () => NOW + 1 });
    await restored.importMemoryCard(data);
    const session = await restored("auth/me");
    assert.deepEqual(session.bookState.endings, final.ending);
    const retry = await restored("book/ending", {
      method: "POST",
      body: { expectedUserId: session.user.id, kind: "true" },
    });
    assert.equal(retry.idempotent, true);
    assert.equal(retry.ending.trueAt, NOW);
    assert.deepEqual((await restored("collection")).cards, []);
  }
});

test("each ending remains pending after an interrupted claim and stops only after a durable receipt", async () => {
  const store = endingStore();
  const tab = () => createLocalGameApi({ store, now: () => NOW });
  const blocked = createLocalGameApi({
    store: { ...store, put: async () => ({ idb: false, mirror: false, blocked: true }) },
    now: () => NOW,
  });
  const pending = async () => {
    const { bookState } = await tab()("auth/me");
    return pendingEnding(endingProgress(bookState), bookState.endings);
  };
  for (const kind of ["first", "true"]) {
    const claim = api => api("book/ending", {
      method: "POST", body: { expectedUserId: "hunter", kind, cardId: "017", variant: "normal" },
    });
    assert.equal(await pending(), kind);
    await assert.rejects(() => claim(blocked), { code: "STORAGE_WRITE_FAILED" });
    assert.equal(await pending(), kind);
    const { memoryCode } = await tab().exportMemoryCard();
    const restored = createLocalGameApi({ store: createMemorySnapshotStore(), now: () => NOW + 5 });
    await restored.importMemoryCard(memoryCode);
    const { bookState } = await restored("auth/me");
    assert.equal(pendingEnding(endingProgress(bookState), bookState.endings), kind);
    const results = await Promise.all([claim(tab()), claim(tab())]);
    assert.deepEqual(results.map(r => r.idempotent).sort(), [false, true]);
    assert.deepEqual(results[0].ending, results[1].ending);
    assert.equal(await pending(), kind === "first" ? "true" : null);
    assert.deepEqual((await tab()("collection")).cards, []);
  }
});
