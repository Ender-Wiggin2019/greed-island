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
  assert.equal(auto("background"), false);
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
