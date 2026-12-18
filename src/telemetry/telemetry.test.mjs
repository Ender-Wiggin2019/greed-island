import test from "node:test";
import assert from "node:assert/strict";
import { createTelemetryCollector } from "./collector.js";

test("collector enforces gentle periodic save cadence, deduplicates errors & save hashes, and circuit-breaks on 404", async () => {
  let clock = 1_797_600_000_000;
  let snapshotCalls = 0;
  let rev = 3;
  let hash = "c".repeat(64);
  const sent = [];

  const collector = createTelemetryCollector({
    endpoint: "/api/t/beacon",
    edition: "v2",
    appVersion: "test-sha",
    now: () => clock,
    initialSaveDelayMs: 45_000,
    saveIntervalMs: 180_000,
    urgentSaveCooldownMs: 30_000,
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
    captureSnapshot: async () => {
      snapshotCalls += 1;
      return {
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
      };
    },
    fetchImpl: async (url, init) => {
      sent.push({ url, body: JSON.parse(init.body) });
      return new Response(null, { status: 204 });
    },
  });

  // Duplicate error events are collapsed within a session
  collector.track("error", "runtime_error", { message: "boom" });
  collector.track("error", "runtime_error", { message: "boom" });
  assert.equal(collector.pendingCount(), 1);

  // Immediately after startup (< 45s): normal gameplay marks dirty but does NOT upload save yet!
  collector.track("pack", "packs/relic/open", { packId: "relic", cost: 10 });
  collector.markSaveDirty("milestone");
  await collector.flush();
  assert.equal(sent.length, 1);
  assert.equal(sent[0].body.events.length, 2);
  assert.equal(sent[0].body.save, undefined, "must not upload cloud save immediately before warm-up window");
  assert.equal(snapshotCalls, 0);

  // After 50s warm-up window -> first periodic cloud backup uploads cleanly
  clock += 50_000;
  const okFirst = await collector.flush();
  assert.equal(okFirst, true);
  assert.equal(sent.length, 2);
  assert.equal(sent[1].body.save.revision, 3);
  assert.equal(sent[1].body.save.snapshotReason, "milestone");
  assert.equal("passwordHash" in (sent[1].body.summary || {}), false);

  // 60s later (< 180s saveIntervalMs), even with new revision, periodic backup waits politely!
  clock += 60_000;
  rev = 4;
  hash = "d".repeat(64);
  collector.markSaveDirty("periodic");
  const okTooSoon = await collector.flush();
  assert.equal(okTooSoon, false, "must respect 3-minute periodic backup interval");
  assert.equal(sent.length, 2);

  // After full 180s interval -> next backup uploads rev 4
  clock += 125_000;
  const okPeriodic = await collector.flush();
  assert.equal(okPeriodic, true);
  assert.equal(sent.length, 3);
  assert.equal(sent[2].body.save.revision, 4);

  // Identical revision + sha256 does NOT re-send save even after another 180s
  clock += 200_000;
  collector.markSaveDirty("periodic");
  const okDedup = await collector.flush();
  assert.equal(okDedup, false);
  assert.equal(sent.length, 3);

  // Circuit-breaker disables session silently on 404
  const c404 = createTelemetryCollector({
    endpoint: "/api/t/beacon",
    now: () => clock,
    getIdentity: () => ({ deviceId: "d_404", sessionId: "s_404", recoverySecretHash: "e".repeat(64) }),
    getClientMeta: () => ({ lang: "zh", platform: "desktop", isPwa: false, storageHealth: "ok" }),
    fetchImpl: async () => new Response("Not Found", { status: 404 }),
  });
  c404.track("session", "session_start");
  const res404 = await c404.flush();
  assert.equal(res404, false);
  assert.equal(c404.isDisabled(), true);
});
