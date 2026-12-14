import test from "node:test";
import assert from "node:assert/strict";
import { createLocalGameApi } from "./local-game-api.js";
import { createMemorySnapshotStore } from "./index.js";

const cards = [
  { id: "017", number: "017", name: "大天使的气息", type: "slot", rank: "SS" },
  { id: "081", number: "081", name: "蓝色星球", type: "slot", rank: "SS" },
  { id: "051", number: "051", name: "小型飞龙", type: "slot", rank: "S" },
  { id: "080", number: "080", name: "浮游石", type: "slot", rank: "S" },
];

function seededLocal() {
  const now = 100_000;
  const store = createMemorySnapshotStore({
    version: 2,
    revision: 0,
    activeProfileId: "stereo-owner",
    profiles: {
      "stereo-owner": {
        id: "stereo-owner",
        kind: "guest",
        username: null,
        coins: 2_000,
        coinAccrualAt: now,
        starterClaimed: true,
        starterWelcomeGranted: true,
        collection: { "017|normal": 1 },
        bookState: {
          bookVersion: 4,
          rulesVersion: 4,
          deck: [],
          cardAffixes: {},
          freePacks: {},
          unlockedPacks: ["relic", "full_art", "stereo_art"],
          catalogUnlocked: ["017"],
          catalogAltUnlocked: [],
        },
        openings: [],
        idempotency: {},
        createdAt: now,
        updatedAt: now,
      },
    },
  });
  return { now, store, api: createLocalGameApi({ store, cards, now: () => now, random: () => 0 }) };
}

test("local stereo opening persists one stereo draw, replay, history, and archive metadata", async () => {
  const { api } = seededLocal();
  const open = await api("packs/stereo_art/open", {
    method: "POST",
    headers: { "Idempotency-Key": "stereo-local-1" },
    body: {},
  });
  assert.equal(open.pack.id, "stereo_art");
  assert.equal(open.pack.cost, 1_480);
  assert.equal(open.cards.length, 1);
  assert.equal(open.cards[0].variant, "alt");
  assert.equal(open.cards[0].stereo, true);
  assert.deepEqual(open.session.bookState.catalogStereoUnlocked, ["017"]);

  const replay = await api("packs/stereo_art/open", {
    method: "POST",
    headers: { "Idempotency-Key": "stereo-local-1" },
    body: {},
  });
  assert.equal(replay.replayed, true);
  assert.deepEqual(replay.cards, open.cards);

  const history = await api("history");
  assert.equal(history.openings[0].cost, 1_480);
  assert.equal(history.openings[0].cards[0].stereo, true);

  const exported = await api.exportMemoryCard();
  const decoded = (await import("./memory-code.js")).decodeMemoryCode(exported.memoryCode);
  assert.deepEqual(decoded.progress.catalogStereoUnlocked, ["017"]);

  const restored = seededLocal();
  await restored.api.importMemoryCard(JSON.stringify(exported.archive));
  const restoredSession = await restored.api("auth/me");
  assert.deepEqual(restoredSession.bookState.catalogStereoUnlocked, ["017"]);
  assert.equal((await restored.api("history")).openings[0].cards[0].stereo, true);

  const compactRestored = seededLocal();
  await compactRestored.api.importMemoryCard(exported.memoryCode);
  assert.deepEqual((await compactRestored.api("auth/me")).bookState.catalogStereoUnlocked, ["017"]);
});
