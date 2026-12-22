import test from "node:test";
import assert from "node:assert/strict";
import { createTelemetryCollector } from "./collector.js";

function memoryKv() {
  const map = new Map();
  return {
    get: (k) => map.get(k) ?? null,
    set: (k, v) => map.set(k, String(v)),
  };
}

test("collector enforces 30-min cross-reload persistent cold backup, 15-min exit cooldown, and piggybacked pack/harvest aggregation", async () => {
  let clock = 1_797_600_000_000;
  let rev = 3;
  let hash = "c".repeat(64);
  const kv = memoryKv();
  const sent = [];

  const makeCollector = () => createTelemetryCollector({
    endpoint: "/api/t/beacon",
    edition: "v2",
    appVersion: "test-sha",
    storage: kv,
    now: () => clock,
    initialSaveDelayMs: 300_000,    // 5 min
    saveIntervalMs: 1_800_000,      // 30 min
    exitCooldownMs: 900_000,        // 15 min
    exitMinDwellMs: 120_000,        // 2 min
    urgentSaveCooldownMs: 120_000,  // 2 min
    getIdentity: () => ({
      deviceId: "d_test_device_1",
      sessionId: "s_test_session_1",
      recoverySecretHash: "b".repeat(64),
    }),
    getClientMeta: ({ storageHealth }) => ({
      lang: "zh",
      platform: "desktop",
      isPwa: false,
      storageHealth,
    }),
    captureSnapshot: async () => ({
      profileId: "local-p1",
      revision: rev,
      format: "gi2",
      memoryCode: "GI2-AAECAwQFBgcICQoLDA0ODxAREhMUFRYXGBkaGxwdHh8=",
      sha256: hash,
      summary: {
        passName: "测试猎人",
        revision: rev,
        coins: 90,
        uniqueCards: 5,
        totalOpenings: 2,
      },
    }),
    fetchImpl: async (url, init) => {
      sent.push({ url, body: JSON.parse(init.body) });
      return new Response(null, { status: 204 });
    },
  });

  const c1 = makeCollector();

  // Bounce exit after 10s with no action -> ZERO network calls
  c1.markSaveDirty("initial", { userAction: false });
  clock += 10_000;
  assert.equal(await c1.flush({ useBeacon: true }), false);
  assert.equal(sent.length, 0);

  // Player opens 2 packs & claims 1 harvest -> NO immediate network flush; waits for cold backup
  c1.trackPack({ packId: "relic", cost: 10, freeUsed: false, altCount: 1 });
  c1.trackPack({ packId: "adventure", cost: 40, freeUsed: true, stereoCount: 1 });
  c1.trackHarvest(85);
  c1.markSaveDirty("periodic", { userAction: true });
  assert.equal(await c1.flush(), false);
  assert.equal(sent.length, 0);

  // After 5 min warm-up -> 1 cold backup beacon carries BOTH save AND folded pack_batch + harvest_batch!
  clock += 305_000;
  assert.equal(await c1.flush(), true);
  assert.equal(sent.length, 1);
  assert.equal(sent[0].body.save.revision, 3);
  assert.equal(sent[0].body.events.length, 2);
  assert.equal(sent[0].body.events[0].action, "pack_batch");
  assert.equal(sent[0].body.events[0].data.count, 2);
  assert.equal(sent[0].body.events[1].action, "harvest_batch");
  assert.equal(sent[0].body.events[1].data.totalCoins, 85);

  // Simulate page RELOAD (new collector instance sharing localStorage) 10 min later with rev 4:
  // Must STILL respect persisted 30-min cooldown & 15-min exit cooldown!
  clock += 10 * 60_000;
  rev = 4;
  hash = "d".repeat(64);
  const c2 = makeCollector();
  c2.trackPack({ packId: "relic", cost: 10 });
  c2.trackPack({ packId: "relic", cost: 10 });
  c2.trackPack({ packId: "relic", cost: 10 });
  c2.markSaveDirty("periodic", { userAction: true });
  assert.equal(await c2.flush(), false, "periodic backup blocked by persisted 30-min cooldown");
  assert.equal(await c2.flush({ useBeacon: true }), false, "exit backup blocked by persisted 15-min cooldown");
  assert.equal(sent.length, 1);

  // 6 more minutes later (total 16 min since last sync) -> exit backup IS allowed!
  clock += 6 * 60_000;
  assert.equal(await c2.flush({ useBeacon: true }), true);
  assert.equal(sent.length, 2);
  assert.equal(sent[1].body.save.revision, 4);

  // Duplicate errors across reloads on the SAME UTC day are deduplicated!
  c2.track("error", "runtime_error", { message: "once-per-day" });
  assert.equal(await c2.flush(), true);
  assert.equal(sent.length, 3);
  const c3 = makeCollector();
  c3.track("error", "runtime_error", { message: "once-per-day" });
  assert.equal(c3.pendingCount(), 0, "same error must not re-fire on reload same day");
});

function makeHarness(respond) {
  const state = { clock: 1_797_600_000_000, rev: 3, sent: [] };
  state.collector = createTelemetryCollector({
    storage: memoryKv(),
    now: () => state.clock,
    getIdentity: () => ({ deviceId: "d_retry", sessionId: "s_retry", recoverySecretHash: "b".repeat(64) }),
    getClientMeta: () => ({ lang: "zh", platform: "desktop", isPwa: false, storageHealth: "ok" }),
    captureSnapshot: async () => ({
      profileId: "local-p1",
      revision: state.rev,
      format: "gi2",
      memoryCode: "GI2-AAECAwQFBgcICQoLDA0ODxAREhMUFRYXGBkaGxwdHh8=",
      sha256: String(state.rev).repeat(64).slice(0, 64),
      summary: { revision: state.rev, uniqueCards: 5, totalOpenings: 2 },
    }),
    fetchImpl: async (url, init) => {
      const body = JSON.parse(init.body);
      state.sent.push(body);
      return respond(state.sent.length, body);
    },
  });
  return state;
}

test("a failed upload keeps its pack and harvest counts and backs up the newest save next time", async () => {
  const h = makeHarness((n) => {
    if (n === 1) throw new TypeError("Failed to fetch");
    return new Response(null, { status: n === 2 ? 503 : 204 });
  });
  const c = h.collector;
  c.trackPack({ packId: "relic", cost: 10, altCount: 1 });
  c.trackHarvest(85);
  c.track("adventure", "trials/resolve", { won: true });
  c.markSaveDirty("milestone");
  h.clock += 6 * 60_000;
  assert.equal(await c.flush(), false);

  // More play and a newer save before the retry
  h.rev = 4;
  c.trackPack({ packId: "relic", cost: 10 });
  c.trackPack({ packId: "adventure", cost: 40, freeUsed: true });
  c.trackHarvest(15);
  h.clock += 5 * 60_000;
  assert.equal(await c.flush(), false);
  h.clock += 5 * 60_000;
  assert.equal(await c.flush(), true);

  assert.equal(h.sent.length, 3);
  const last = h.sent[2];
  assert.equal(last.save.revision, 4);
  assert.equal(last.save.snapshotReason, "milestone");
  assert.equal(last.sessionStart, true);
  assert.deepEqual(last.events.map((e) => e.action), ["trials/resolve", "pack_batch", "harvest_batch"]);
  assert.deepEqual(last.events[1].data, {
    count: 3, freeCount: 1, coinsSpent: 60, altHits: 1, stereoHits: 0,
    byPack: {
      relic: { total: 2, free: 0, coins: 20, altHits: 1, stereoHits: 0 },
      adventure: { total: 1, free: 1, coins: 40, altHits: 0, stereoHits: 0 },
    },
  });
  assert.deepEqual(last.events[2].data, { count: 2, totalCoins: 100, maxHarvest: 85 });

  h.clock += 60 * 60_000;
  assert.equal(await c.flush(), false, "nothing is left to send after the retry went through");
});

test("a timed-out upload repeats the save but not the counts, which may already be stored", async () => {
  const h = makeHarness((n) => {
    if (n === 1) throw new DOMException("The operation was aborted.", "AbortError");
    return new Response(null, { status: 204 });
  });
  h.collector.trackPack({ packId: "relic", cost: 10 });
  h.collector.markSaveDirty("periodic");
  h.clock += 6 * 60_000;
  assert.equal(await h.collector.flush(), false);
  assert.equal(await h.collector.flush(), true);
  assert.equal(h.sent[1].save.revision, 3);
  assert.equal(h.sent[1].events, undefined);
});

test("a rejected upload is not repeated, and 404 turns the collector off", async () => {
  const rejected = makeHarness(() => new Response(null, { status: 413 }));
  rejected.collector.trackPack({ packId: "relic", cost: 10 });
  rejected.collector.markSaveDirty("periodic");
  rejected.clock += 6 * 60_000;
  assert.equal(await rejected.collector.flush(), false);
  assert.equal(await rejected.collector.flush(), false);
  assert.equal(rejected.sent.length, 1);

  const missing = makeHarness(() => new Response("Not Found", { status: 404 }));
  missing.collector.track("error", "runtime_error", { message: "x" });
  assert.equal(await missing.collector.flush(), false);
  assert.equal(missing.collector.isDisabled(), true);
  missing.collector.stop();
});

test("unusual pack ids are counted like any other", () => {
  const h = makeHarness(() => new Response(null, { status: 204 }));
  h.collector.trackPack({ packId: "__proto__", cost: 10 });
  h.collector.trackPack({ packId: "constructor", cost: 10 });
  assert.equal({}.total, undefined);
  assert.equal(Object.total, undefined);
});
