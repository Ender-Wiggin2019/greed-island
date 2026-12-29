import test from "node:test";
import assert from "node:assert/strict";
import { createCloudProgress, compareProgress, sharedCloudProgress, startCloudUploads } from "./cloud-progress.js";
import { createLocalGameApi } from "./local-game-api.js";
import { createMemorySnapshotStore } from "./index.js";
import { createFakeLocalStorage } from "../../shared/storage/fake-idb.helper.mjs";
import { sha256Hex } from "./crypto-seal.js";

function save(revision, coins, memoryCode = "GI2-" + revision) {
  return { profileId: "test", revision, updatedAt: revision * 1000, memoryCode, localCommitId: "commit" + revision,
    unstarted: false, summary: { coins, uniqueCards: 5, altCards: 0, stereoCards: 0, totalOpenings: 10 } };
}

function scenario() {
  const storage = createFakeLocalStorage();
  const state = { local: save(2, 100), remote: null, conflict: null, writes: 0, restores: 0, pulls: 0, switched: false };
  const sync = {
    getStatus: () => ({ conflict: state.conflict }),
    setConflict: v => { state.conflict = v; },
    pull: async () => {
      state.pulls++;
      if (state.failed) return { status: "error" };
      return { status: state.remote ? "ok" : "empty", envelope: state.remote, accountSwitched: state.switched };
    },
    push: async snap => {
      if (state.writeFailure) return { status: "error" };
      state.writes++;
      state.remote = snap;
      state.conflict = null;
      return { status: "ok" };
    },
  };
  const make = () => createCloudProgress({ sync, storage, now: () => 5000,
    capture: async () => ({ ...state.local, memoryCode: state.local.memoryCode + "-re-encoded" }),
    restore: async () => {
      state.restores++;
      state.local = { ...state.remote, profileId: "imported", localCommitId: "restored", revision: 40 };
      return { savedCommitId: "restored" };
    },
    refresh: async () => {}, startFresh: async () => { throw new Error("unexpected reset"); },
  });
  return { state, make, storage };
}

test("A confirmed common point survives reload and changing GI2 export bytes, without keeping the save itself", async () => {
  const { state, make, storage } = scenario();
  const p = make();
  assert.equal(p.confirmed(), false);
  await p.run("startup");
  assert.equal(p.confirmed(), true);
  assert.equal(state.writes, 1);
  assert.equal((await make().run("compare")).verdict, "same");
  assert.equal((await make().run("compare")).lastCommonAt, 5000);
  assert.equal(storage.length, 1);
  assert.doesNotMatch(storage.getItem(storage.key(0)), /GI2-|coins|nickname/);
  const before = state.remote;
  state.local = save(3, 70);
  state.local.updatedAt = 500;
  assert.equal((await p.run("compare")).verdict, "local_newer");
  assert.equal(state.writes, 1);
  await p.run("manual");
  assert.equal(state.writes, 2);
  assert.deepEqual(state.remote.cloudParents, [sha256Hex(before.memoryCode)]);
  assert.equal((await make().run("compare")).verdict, "same");
});

test("A remote descendant is compared before replacing played local data, and imported IDs rebase correctly", async () => {
  const { state, make } = scenario();
  const p = make();
  await p.run("startup");
  state.remote = { ...save(1, 50, "other-device"), profileId: "other", cloudParents: [sha256Hex(state.remote.memoryCode)] };
  assert.equal((await p.run("compare")).verdict, "cloud_newer");
  assert.equal(state.conflict, null);
  await p.run("milestone");
  assert.equal(state.conflict.comparison.verdict, "cloud_newer");
  assert.equal(state.restores, 0);
  assert.equal(state.writes, 1);
  await p.run("remote");
  assert.equal(state.restores, 1);
  assert.equal((await make().run("compare")).verdict, "same");
});

test("A newer clock, greater revision or higher balance never authorizes an unproven replacement", async () => {
  const { state, make } = scenario();
  state.remote = save(144, 5000, "unverified");
  const p = make();
  await p.run("startup");
  assert.equal(state.conflict.comparison.verdict, "unknown");
  assert.equal(state.restores + state.writes, 0);
  state.local = save(3, 90);
  await assert.rejects(p.run("local"), /变化/);
  assert.equal(state.writes, 0);
  state.remote = save(145, 5001, "updated elsewhere");
  await assert.rejects(p.run("remote"), /变化/);
  assert.equal(state.restores, 0);
  await p.run("local");
  assert.equal(state.writes, 1);
  assert.deepEqual(state.remote.cloudParents, []);
});

test("Two changes, switched accounts, missing cloud replies and failed writes are never silently resolved", async () => {
  const { state, make } = scenario();
  const p = make();
  await p.run("startup");
  state.local = save(3, 55);
  state.remote = save(4, 33);
  assert.equal((await p.run("compare")).verdict, "diverged");
  await p.run("manual");
  assert.equal(state.conflict.comparison.verdict, "diverged");
  state.switched = true;
  assert.equal((await p.run("compare")).verdict, "account_switched");
  await assert.rejects(p.run("local"), /变化/);
  state.writeFailure = true;
  await assert.rejects(p.run("local"), /尚未确认/);
  assert.equal(state.writes, 1);
  state.failed = true;
  await assert.rejects(p.run("manual"), /无法核对/);
  assert.equal(state.writes, 1);
  state.failed = false;
  state.switched = false;
  state.remote = null;
  assert.equal((await p.run("compare")).verdict, "unknown");
});

test("Only an unstarted guest may automatically restore a verified remote save", async () => {
  const { state, make } = scenario();
  state.local = { ...state.local, unstarted: true };
  state.remote = save(8, 123);
  const p = make();
  await p.run("startup");
  assert.equal(state.restores, 1);
  assert.equal(state.writes, 0);
  assert.equal((await make().run("compare")).verdict, "same");
  assert.throws(() => compareProgress(state.local, { status: "corrupt" }), /未能核对/);
});

test("Local import rechecks the expected revision inside the storage lock and keeps a rollback", async () => {
  const store = createMemorySnapshotStore();
  const api = createLocalGameApi({ store, legacyStore: createMemorySnapshotStore(), getPlatformNickname: () => null });
  const post = { method: "POST" };
  await api("local/resume", post);
  const guest = await api.snapshotForTelemetry();
  assert.equal(guest.unstarted, true);
  await api("starter/open", post);
  const before = await api.snapshotForTelemetry();
  assert.equal(before.unstarted, false);
  assert.ok(before.localCommitId);
  await assert.rejects(api.importMemoryCard(before.memoryCode, { expectedLocal: guest }), { code: "SAVE_CHANGED" });
  assert.equal(await store.getRollback(), null);
  const imported = await api.importMemoryCard(before.memoryCode, { expectedLocal: before });
  const after = await api.snapshotForTelemetry();
  assert.ok(imported.savedCommitId);
  assert.equal(imported.savedCommitId, after.localCommitId);
  assert.notEqual(after.profileId, before.profileId);
  assert.equal((await store.getRollback()).revision, before.revision);
});

test("A deliberate switch to an empty account keeps the old local save recoverable and rejects stale choices", async () => {
  const store = createMemorySnapshotStore();
  const api = createLocalGameApi({ store, legacyStore: createMemorySnapshotStore(), getPlatformNickname: () => null });
  const post = { method: "POST" };
  await api("local/resume", post);
  const before = await api.snapshotForTelemetry();
  await api("starter/open", post);
  const after = await api.snapshotForTelemetry();
  const create = expectedLocal => api("auth/guest", { ...post, body: { newCloudAccount: true, expectedLocal } });
  await assert.rejects(create(before), { code: "SAVE_CHANGED" });
  await create(after);
  const fresh = await api.snapshotForTelemetry();
  assert.equal(fresh.unstarted, true);
  assert.notEqual(fresh.profileId, after.profileId);
  assert.equal((await store.getRollback()).revision, after.revision);
  await api.undoLastImport();
  assert.equal((await api.snapshotForTelemetry()).summary.coins, after.summary.coins);
});

test("Two isolated devices can follow the same Toy save without overwriting divergent play", async () => {
  const { createMockToySdk } = await import("../../packages/platform-mock/src/mock-toy-sdk.ts");
  const { createBilibiliCloudSyncDriver } = await import("../../packages/platform-bilibili/src/cloud-sync.ts");
  const { sdk } = createMockToySdk({ loggedIn: true });
  async function device() {
    const api = createLocalGameApi({ store: createMemorySnapshotStore(), legacyStore: createMemorySnapshotStore(), getPlatformNickname: () => null });
    await api("local/resume", { method: "POST" });
    const sync = createBilibiliCloudSyncDriver({ sdk, hashString: sha256Hex, milestonePushIntervalMs: 0 });
    const progress = createCloudProgress({ sync, storage: createFakeLocalStorage(), capture: api.snapshotForTelemetry,
      restore: api.importMemoryCard, refresh: () => api("local/resume", { method: "POST" }) });
    return { api, sync, progress };
  }
  const a = await device();
  await a.api("starter/open", { method: "POST" });
  await a.api("book/deck", { method: "POST", body: { deck: ["022"] } });
  await a.api("widgets/interact", { method: "POST", body: { cardId: "022", action: "primary" } });
  await a.progress.run("startup");
  const b = await device();
  await b.progress.run("startup");
  assert.equal((await b.progress.run("compare")).verdict, "same");
  await a.api("packs/relic/open", { method: "POST" });
  await a.progress.run("manual");
  assert.equal((await b.progress.run("compare")).verdict, "cloud_newer");
  await b.api("packs/relic/open", { method: "POST" });
  await b.progress.run("manual");
  assert.equal(b.sync.getStatus().conflict.comparison.verdict, "diverged");
  assert.equal((await a.progress.run("compare")).verdict, "same");
  await b.progress.run("remote");
  assert.equal((await b.progress.run("compare")).verdict, "same");
});

test("Postponing a conflict allows local play without a background cloud overwrite", async () => {
  const { state, make } = scenario();
  state.remote = save(14, 250);
  const p = make();
  await p.run("startup");
  assert.ok(state.conflict);
  assert.equal(p.confirmed(), false);
  p.pause();
  assert.equal(state.conflict, null);
  assert.equal(p.confirmed(), false);
  assert.equal(p.allowed("background"), false);
  await p.run("background");
  assert.equal(state.writes + state.restores, 0);
  assert.equal(state.pulls, 1);
  await p.run("manual");
  assert.ok(state.conflict);
});

test("A seemingly blank guest with map progress is never eligible for automatic replacement", async () => {
  const store = createMemorySnapshotStore();
  const api = createLocalGameApi({ store, legacyStore: createMemorySnapshotStore(), getPlatformNickname: () => null });
  await api("local/resume", { method: "POST" });
  const state = await store.get();
  state.profiles[state.activeProfileId].bookState.islandMap.unlocked = true;
  await store.put(state);
  assert.equal((await api.snapshotForTelemetry()).unstarted, false);
});

test("Non-Toy import still accepts a null second argument and retains the rollback", async () => {
  const store = createMemorySnapshotStore();
  const api = createLocalGameApi({ store, legacyStore: createMemorySnapshotStore() });
  const post = { method: "POST" };
  await api("local/resume", post);
  await api("starter/open", post);
  const before = await api.snapshotForTelemetry();
  await api.importMemoryCard(before.memoryCode, null);
  const after = await api.snapshotForTelemetry();
  assert.equal(after.summary.uniqueCards, before.summary.uniqueCards);
  assert.equal(after.summary.coins, before.summary.coins);
  assert.equal((await store.getRollback()).revision, before.revision);
});

const settle = async () => { for (let i = 0; i < 12; i++) await Promise.resolve(); };

function uploads(t, { delay = 0 } = {}) {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const { state, make } = scenario();
  const on = {};
  const status = { state: "idle" };
  const sync = { getStatus: () => status, autoPushDelay: () => state.delay };
  state.delay = delay;
  const progress = make();
  const listen = (name) => (listener) => { on[name] = listener; return () => { delete on[name]; }; };
  const stop = startCloudUploads(progress, sync, { onHide: listen("hide"), onShow: listen("show"), onMutation: listen("change") });
  const play = (route) => { state.local = save(state.local.revision + 1, state.local.summary.coins - 5); on.change({ route }); };
  const pass = async (ms) => { t.mock.timers.tick(ms); await settle(); };
  return { state, on, status, stop, play, pass, progress };
}

test("A change made during the throttle is saved when it ends instead of being dropped", async (t) => {
  const { state, play, pass, stop, on } = uploads(t);
  await settle();
  assert.equal(state.writes, 1); // the start itself
  state.delay = 15_000;
  play("packs/open");
  play("binder/update");
  await pass(14_000);
  assert.equal(state.writes, 1);
  state.delay = 0;
  await pass(1_100);
  assert.equal(state.writes, 2);
  assert.equal(state.remote.revision, 4);
  on.change({ route: "local/resume" });
  on.change({ route: "intro/register" });
  await pass(60_000);
  assert.equal(state.writes, 2); // nothing was played
  stop();
  assert.deepEqual(Object.keys(on), []);
});

test("Leaving the page saves a waiting change at once, and only when there is one", async (t) => {
  const { state, on, play, pass } = uploads(t, { delay: 15_000 });
  await settle();
  const pulls = state.pulls;
  on.hide();
  await settle();
  assert.equal(state.pulls, pulls);
  play("packs/open");
  on.hide();
  await settle();
  assert.equal(state.writes, 2);
  await pass(20_000);
  assert.equal(state.writes, 2);
});

test("A failed start and a failed write are both retried, and a conflict holds everything back", async (t) => {
  const { state, on, status, play, pass, progress } = uploads(t);
  state.failed = true;
  await settle();
  assert.equal(state.writes, 0);
  play("packs/open"); // before the first comparison: kept, not sent blindly
  await pass(400);
  assert.equal(state.writes, 0);
  state.failed = false;
  await pass(4_000);
  assert.equal(state.writes, 1);
  assert.equal(state.remote.revision, 3);

  state.writeFailure = true;
  status.state = "error";
  play("packs/open");
  await pass(400);
  assert.equal(state.writes, 1);
  state.writeFailure = false;
  await pass(29_000);
  assert.equal(state.writes, 1);
  await pass(1_500);
  assert.equal(state.writes, 2);
  status.state = "synced";

  state.remote = save(9, 1, "GI2-other-device");
  play("packs/open");
  await pass(400);
  assert.equal(state.conflict.comparison.verdict, "diverged");
  play("packs/open");
  on.hide();
  await pass(600_000);
  assert.equal(state.writes, 2);
  assert.equal(progress.needsStart(), false); // the player decides, no new probe
});

test("The start screen and the game share one lifecycle per cloud", async () => {
  const sync = { getStatus: () => ({}) };
  const deps = { storage: createFakeLocalStorage(), capture: async () => null, restore: async () => null };
  assert.equal(sharedCloudProgress(sync, deps), sharedCloudProgress(sync, deps));
  assert.notEqual(sharedCloudProgress({ ...sync }, deps), sharedCloudProgress(sync, deps));
});

test("The player's own cloud save brings back the whole licence after the App lost its storage", async () => {
  const post = { method: "POST" };
  const make = (nickname) => createLocalGameApi({ store: createMemorySnapshotStore(), legacyStore: createMemorySnapshotStore(),
    getPlatformNickname: () => nickname, random: () => 0 });
  const first = make("蓝海猎人");
  await first("local/resume", post);
  await first("intro/register", { ...post, body: { name: "蓝海猎人", portrait: "bisky" } });
  await first("starter/open", post);
  const saved = await first.snapshotForTelemetry();
  assert.equal(saved.identity.profileId, saved.profileId);

  const emptied = make(null);
  await emptied("local/resume", post);
  const guest = await emptied.snapshotForTelemetry();
  await emptied.importMemoryCard(saved.memoryCode, { expectedLocal: guest, identity: saved.identity });
  const back = await emptied.snapshotForTelemetry();
  assert.deepEqual(back.identity, saved.identity);
  assert.equal(back.summary.coins, saved.summary.coins);
  assert.deepEqual((await emptied("auth/me")).bookState.islandPass, { name: "蓝海猎人", portrait: "bisky" });
  await emptied("local/resume", post);
  assert.equal((await emptied.snapshotForTelemetry()).profileId, saved.profileId);

  // A pasted code is anyone's: progress yes, licence and unapproved name no.
  const pasted = make(null);
  await pasted("local/resume", post);
  await pasted.importMemoryCard(saved.memoryCode);
  const other = await pasted.snapshotForTelemetry();
  assert.notEqual(other.profileId, saved.profileId);
  assert.notEqual((await pasted("auth/me")).bookState.islandPass.name, "蓝海猎人");
});
