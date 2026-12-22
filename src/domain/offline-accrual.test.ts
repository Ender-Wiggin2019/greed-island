import test from "node:test";
import assert from "node:assert/strict";
import { markOffline, readOfflineAccrual, settleOffline } from "./offline-accrual.ts";

test("offline lifecycle requires an explicit hidden marker and does not infer old-save time", () => {
  const legacy: Record<string, unknown> = { bookVersion: 6 };
  const noWindow = settleOffline(legacy, 20_000);
  assert.equal(noWindow.changed, false);
  assert.equal(noWindow.reason, "no_window");
  assert.equal(readOfflineAccrual(legacy).offlineSince, null);
});

test("mark is idempotent and never moves the original hidden boundary", () => {
  const state: Record<string, unknown> = {};
  const first = markOffline(state, 100_000);
  assert.equal(first.changed, true);
  assert.equal(readOfflineAccrual(state).offlineSince, 100_000);

  const duplicate = markOffline(state, 200_000);
  assert.equal(duplicate.changed, false);
  assert.equal(duplicate.reason, "already_marked");
  assert.equal(readOfflineAccrual(state).offlineSince, 100_000);
});

test("settle closes one window and a replay cannot produce a second window", () => {
  const state: Record<string, unknown> = {};
  markOffline(state, 1_000_000);

  const settled = settleOffline(state, 3_500_000);
  assert.equal(settled.changed, true);
  assert.equal(settled.reason, "settled");
  assert.deepEqual(settled.window, {
    offlineSince: 1_000_000,
    offlineUntil: 3_500_000,
    elapsedMs: 2_500_000,
  });
  assert.equal(readOfflineAccrual(state).offlineSince, null);
  assert.equal(readOfflineAccrual(state).lastSettledAt, 3_500_000);

  const replay = settleOffline(state, 4_000_000);
  assert.equal(replay.changed, false);
  assert.equal(replay.reason, "no_window");
});

test("clock skew does not close or move the persisted window", () => {
  const state: Record<string, unknown> = {};
  markOffline(state, 5_000_000);
  const skew = settleOffline(state, 4_999_999);
  assert.equal(skew.changed, false);
  assert.equal(skew.reason, "clock_skew");
  assert.equal(readOfflineAccrual(state).offlineSince, 5_000_000);
});

test("a same-tick foreground transition closes the window without granting time", () => {
  const state = {};
  markOffline(state, 5_000_000);
  assert.equal(settleOffline(state, 5_000_000).window?.elapsedMs, 0);
  assert.equal(settleOffline(state, 6_000_000).changed, false);
});
