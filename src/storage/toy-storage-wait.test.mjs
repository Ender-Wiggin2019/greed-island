import test from "node:test";
import assert from "node:assert/strict";
import { setTimeout as wait } from "node:timers/promises";
import { createLocalGameApi } from "./local-game-api.js";
import { __resetStorageForTests, createMemorySnapshotStore, createSnapshotStore, withScopeLock } from "./index.js";
import { createFakeLocalStorage, withFakeBrowserStorage } from "../../shared/storage/fake-idb.helper.mjs";
import { previewPack, settleTornPack } from "../../shared/storage/pack-checkout.js";

const now = 1_800_000_000_000;
const scope = "local:v2";
const post = { method: "POST" };
const claim = { ...post, body: { cardId: "022", action: "primary" } };

async function player(store) {
  const api = createLocalGameApi({
    store, legacyStore: createMemorySnapshotStore(), random: () => 0.25, now: () => now, storageTimeoutMs: 70,
  });
  const { user } = await api("auth/guest", post);
  await api("starter/open", post);
  const state = await store.get();
  const profile = state.profiles[user.id];
  profile.coins = 100;
  profile.bookState.tutorial = { step: "done" };
  profile.bookState.deck = ["022"];
  profile.bookState.widgets = { "022": { cardId: "022", charges: 0, accrualAt: now - 600_000 } };
  state.revision++;
  await store.put(state);
  const pack = (await api("packs")).packs.find(p => p.id === "relic");
  const tab = createFakeLocalStorage();
  const open = key => settleTornPack(previewPack(pack, pack.cost, user.id, key), {
    api, scope, storage: fn => fn(tab), confirm: () => {},
  });
  return { api, open, tab, user, pack };
}

test("Toy lock contention cancels a tear and a 022 harvest without a delayed debit or payout", async () => {
  const store = createMemorySnapshotStore();
  const { api, open, tab, user, pack } = await player(store);
  const before = await store.get();
  let unlock;
  const held = withScopeLock(scope, () => new Promise(resolve => { unlock = resolve; }));
  try {
    await Promise.all([
      assert.rejects(open("attempt1"), { code: "STORAGE_BUSY" }),
      assert.rejects(api("widgets/interact", claim), { code: "STORAGE_BUSY" }),
    ]);
  } finally {
    unlock();
    await held;
  }
  await withScopeLock(scope, () => {});
  assert.deepEqual(await store.get(), before);
  assert.equal(tab.length, 1);
  const receipt = await open("attempt2");
  assert.equal(tab.length, 0);
  assert.equal(receipt.coins, before.profiles[user.id].coins - pack.cost);
  const collected = await api("widgets/interact", claim);
  assert.ok(collected.coinDelta > 0);
  assert.equal(collected.coins, receipt.coins + collected.coinDelta);
  assert.equal((await api("history")).openings.length, 2);
});

test("A browser that ignores AbortSignal cannot run an expired lock callback", async () => {
  let lateGrant;
  let calls = 0;
  const prev = Object.getOwnPropertyDescriptor(globalThis.navigator, "locks");
  try {
    Object.defineProperty(globalThis.navigator, "locks", { configurable: true, value: {
      request: (_name, _options, action) => new Promise(resolve => { lateGrant = () => resolve(action()); }),
    }});
    await assert.rejects(withScopeLock("late", () => calls++, { waitTimeoutMs: 25 }), { code: "STORAGE_BUSY" });
    lateGrant();
    await wait(1);
    assert.equal(calls, 0);
  } finally {
    if (prev) Object.defineProperty(globalThis.navigator, "locks", prev);
    else delete globalThis.navigator.locks;
  }
});

test("An acquired lock is held for the whole commit even when it takes longer than the wait limit", async () => {
  const sequence = [];
  await Promise.all([
    withScopeLock("active", async () => { await wait(45); sequence.push("saved"); }, { waitTimeoutMs: 10 }),
    withScopeLock("active", () => sequence.push("next")),
  ]);
  assert.deepEqual(sequence, ["saved", "next"]);
});

test("A missing IndexedDB read event releases the lock without buying from stale data", async () => {
  __resetStorageForTests();
  await withFakeBrowserStorage(async ({ indexedDB }) => {
    const store = createSnapshotStore(scope, { sealed: true, storageTimeoutMs: 75 });
    const { api, open, tab } = await player(store);
    const db = indexedDB.databases.get("greed-island-browser");
    const original = db.transaction.bind(db);
    const before = await store.get();
    let hung;
    db.transaction = (...args) => {
      const tx = original(...args);
      db.transaction = original;
      hung = tx;
      tx.objectStore = () => ({ get() { tx.pending++; return {}; } });
      return tx;
    };
    await assert.rejects(open("first-tear"), { code: "STORAGE_TIMEOUT" });
    assert.equal(hung.finished, true);
    assert.deepEqual(await store.get(), before);
    assert.equal(tab.length, 1);
    await open("retry");
    assert.equal((await api("history")).openings.length, 2);
  });
  __resetStorageForTests();
});

test("A stalled IndexedDB commit can use a confirmed mirror, never an unconfirmed in-memory draft", async () => {
  __resetStorageForTests();
  await withFakeBrowserStorage(async ({ indexedDB, localStorage }) => {
    const store = createSnapshotStore(scope, { sealed: true, storageTimeoutMs: 65 });
    const { open, user } = await player(store);
    const db = indexedDB.databases.get("greed-island-browser");
    const original = db.transaction.bind(db);
    db.transaction = (names, mode) => {
      const tx = original(names, mode);
      if (mode === "readwrite") tx.maybeCommit = () => {};
      return tx;
    };
    const confirmed = await open("confirmed");
    assert.equal((await store.get()).profiles[user.id].coins, confirmed.coins);
    localStorage.setItem = () => { throw new Error("quota"); };
    await assert.rejects(open("no-storage"), { code: "STORAGE_WRITE_FAILED" });
    assert.equal((await store.get()).profiles[user.id].coins, confirmed.coins);
    db.transaction = original;
    await wait(85);
  });
  __resetStorageForTests();
});
