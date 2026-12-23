import assert from "node:assert/strict";
import test from "node:test";
import type { SaveSnapshotEnvelope } from "@gi/runtime-contract";
import { createMockToySdk } from "@gi/platform-mock/mock-toy-sdk";
import { createBilibiliCloudSyncDriver } from "./cloud-sync.ts";

const save: SaveSnapshotEnvelope = {
  profileId: "hunter", revision: 4, updatedAt: 10000, format: "gi2", sha256: "", memoryCode: "GI2-test",
  summary: { passName: null, revision: 4, coins: 90, luck: 0, uniqueCards: 2, altCards: 0,
    stereoCards: 0, totalCopies: 2, paidPacksCount: 1, totalOpenings: 2 },
};

test("A missing SDK cloud reply is an error, never an empty save or late restore", async () => {
  const { sdk } = createMockToySdk({ loggedIn: true });
  const sync = createBilibiliCloudSyncDriver({ sdk, requestTimeoutMs: 30 });
  let finish!: (items: Record<string, string>) => void;
  sdk.getCloudStorage = () => new Promise(resolve => { finish = resolve; });
  const pending = sync.pull();
  assert.equal(sync.canAutoPush!("milestone"), false);
  const result = await pending;
  assert.equal(result.status, "error");
  assert.match(result.error ?? "", /超时/);
  finish({});
  await new Promise<void>(resolve => setImmediate(resolve));
  assert.equal(sync.getStatus().state, "error");
  sdk.getCloudStorage = async () => null as unknown as Record<string, string>;
  assert.equal((await sync.pull()).status, "error");
  sdk.getCloudStorage = async () => ({});
  assert.equal((await sync.pull()).status, "empty");
});

test("Automatic snapshots are gated before encoding during cooldown, backoff, conflict and stalled writes", async () => {
  const { sdk, controller } = createMockToySdk({ loggedIn: true });
  let clock = 1_000_000;
  const sync = createBilibiliCloudSyncDriver({ sdk, now: () => clock, requestTimeoutMs: 35 });
  const auto = sync.canAutoPush!;
  assert.equal(auto("milestone"), true);
  assert.equal((await sync.push(save, "milestone")).status, "ok");
  clock += 14_999;
  assert.equal(auto("milestone"), false);
  // Leaving the page is the last chance to save, so it skips this wait.
  assert.equal(auto("background"), true);
  assert.equal(sync.autoPushDelay!("milestone"), 1);
  assert.equal(sync.autoPushDelay!("periodic"), 45_001);
  clock++;
  assert.equal(auto("milestone"), true);
  assert.equal(auto("periodic"), false);
  clock += 45_000;
  assert.equal(auto("periodic"), true);
  sync.setConflict!({ local: save, remote: null, reason: "diverged", detectedAt: clock });
  assert.equal(auto("milestone"), false);
  sync.setConflict!(null);
  controller.setRateLimit(true);
  assert.equal((await sync.push(save, "manual")).status, "rate_limited");
  assert.equal(auto("milestone"), false);
  controller.setRateLimit(false);
  clock += 60_000;
  let count = 0;
  let ack!: () => void;
  sdk.setCloudStorage = () => new Promise(resolve => { count++; ack = resolve; });
  const stuck = sync.push(save, "manual");
  assert.equal(auto("milestone"), false);
  assert.equal((await sync.push(save, "manual")).status, "skipped");
  assert.equal((await stuck).status, "error");
  assert.equal(auto("periodic"), false);
  assert.equal(count, 1);
  ack();
  await new Promise<void>(resolve => setImmediate(resolve));
  assert.equal(sync.getStatus().state, "error");
  assert.equal(auto("milestone"), true);
});

test("Manual slots share the startup read and cannot be overwritten after an unknown or invalid listing", async () => {
  const { sdk } = createMockToySdk({ loggedIn: true });
  const sync = createBilibiliCloudSyncDriver({ sdk, requestTimeoutMs: 40 });
  let reads = 0;
  let writes = 0;
  sdk.getCloudStorage = () => { reads++; return new Promise(() => {}); };
  sdk.setCloudStorage = async () => { writes++; };
  const pull = sync.pull();
  await assert.rejects(sync.listCloudSlots!(), /超时/);
  assert.equal((await pull).status, "error");
  assert.equal(reads, 1);
  assert.equal((await sync.pushCloudSlot!(1, save)).status, "error");
  sdk.getCloudStorage = async () => ({ ms1_m: "not a manifest" });
  await assert.rejects(sync.listCloudSlots!(), /信息异常/);
  assert.equal((await sync.pushCloudSlot!(1, save)).status, "error");
  assert.equal(writes, 0);
  sdk.getCloudStorage = async () => ({});
  assert.deepEqual(await sync.listCloudSlots!(), []);
  assert.equal((await sync.pushCloudSlot!(1, save)).status, "ok");
  assert.equal(writes, 1);
  const slots = await sync.listCloudSlots!();
  assert.equal(slots[0]?.slot, 1);
  assert.equal(slots[0]?.summary.coins, 90);
});

test("The SDK preserves a bounded lineage through the existing primary manifest without extra keys", async () => {
  const { sdk, controller } = createMockToySdk({ loggedIn: true });
  const sync = createBilibiliCloudSyncDriver({ sdk });
  const cloudParents = Array.from({ length: 7 }, (_, i) => String(i).repeat(64));
  assert.equal((await sync.push({ ...save, cloudParents }, "manual")).status, "ok");
  assert.equal(Object.keys(controller.state.cloudStorage).length, 3);
  assert.ok(new TextEncoder().encode(controller.state.cloudStorage.gi2_m).length < 1024);
  const read = await sync.pull();
  assert.deepEqual(read.envelope?.cloudParents, cloudParents.slice(0, 4));
});

test("Leaving twice in a row writes once, and a reported rate limit still holds", async () => {
  const { sdk, controller } = createMockToySdk({ loggedIn: true });
  let clock = 1_000_000;
  const sync = createBilibiliCloudSyncDriver({ sdk, now: () => clock });
  assert.equal((await sync.push(save, "background")).status, "ok");
  assert.equal(sync.canAutoPush!("background"), false); // visibilitychange, then onPageClose
  clock += 3_000;
  assert.equal(sync.canAutoPush!("background"), true);
  controller.setRateLimit(true);
  assert.equal((await sync.push({ ...save, revision: 5, memoryCode: "GI2-5" }, "background")).status, "rate_limited");
  clock += 5_000;
  assert.equal(sync.canAutoPush!("background"), false);
  assert.ok(sync.autoPushDelay!("milestone") >= 20_000);
});

test("The player's id and join date travel with the save, but only in the shape this game creates", async () => {
  const { sdk } = createMockToySdk({ loggedIn: true });
  const sync = createBilibiliCloudSyncDriver({ sdk });
  const identity = { profileId: "local-0123abcd-ef45-6789", createdAt: 1_760_000_000_000 };
  await sync.push({ ...save, identity }, "manual");
  assert.deepEqual((await sync.pull()).envelope?.identity, identity);
  for (const profileId of ["__proto__", "local-<b>", "other-0123abcd", ""]) {
    await sync.push({ ...save, identity: { profileId, createdAt: 1 }, memoryCode: "GI2-" + profileId.length }, "manual");
    const pulled = await sync.pull();
    assert.equal(pulled.status, "ok");
    assert.equal(pulled.envelope?.identity, undefined);
  }
});

test("Settings use their own key, never raise a save error, and switch on with a late host answer", async () => {
  const { sdk, controller } = createMockToySdk({ loggedIn: true });
  let enabled = false;
  const sync = createBilibiliCloudSyncDriver({ sdk, enabled: () => enabled });
  assert.equal(sync.kind, "none");
  assert.equal(await sync.writePreferences!("{}"), false);
  assert.equal(await sync.readPreferences!(), null);
  enabled = true;
  assert.equal(sync.kind, "bilibili-cloud");
  assert.equal(sync.getStatus().state, "idle");
  assert.equal(await sync.writePreferences!('{"s":"1"}'), true);
  assert.equal(await sync.readPreferences!(), '{"s":"1"}');
  await sync.push(save, "manual");
  assert.equal(controller.state.cloudStorage.gi_prefs, '{"s":"1"}'); // a save leaves them alone
  assert.equal(await sync.writePreferences!("x".repeat(1_025)), false);
  sdk.setCloudStorage = async () => { throw new Error("offline"); };
  assert.equal(await sync.writePreferences!('{"s":"0"}'), false);
  assert.equal(sync.getStatus().state, "synced");
});
