import test from "node:test";
import assert from "node:assert/strict";
import { withFakeBrowserStorage } from "../../shared/storage/fake-idb.helper.mjs";
import {
  __resetStorageForTests,
  createMemorySnapshotStore,
  createSnapshotStore,
  probeStorageDurability,
  scanSaveFragments,
} from "./index.js";
import { createLocalGameApi } from "./local-game-api.js";
import { createLocalGameApi as createV1LocalGameApi } from "../../editions/v1/src/storage/local-game-api.js";
import {
  createSaveArchiveFromLocalState,
  sealLegacyArchivePayload,
  summarizeLocalState,
} from "./save-archive.js";
import { encodeMemoryCode } from "./memory-code.js";
import { computeLegacyJoinGrant } from "./legacy-bridge.js";
import {
  __resetSlotsForTests,
  listSlots,
  readSlotArchive,
  slotsOlderThan,
  writeAutoSlot,
  writeSlot,
} from "./memory-slots.js";
import { localActivationHash, normalizeActivationCode } from "./activation-codes.js";

function v1State({ id = "local-v1hunter", coins = 55, collection = { "022|normal": 1, "003|normal": 2, "017|alt": 1 }, revision = 40 } = {}) {
  return {
    version: 2,
    activeProfileId: id,
    profiles: {
      [id]: {
        id, kind: "guest", username: null, coins, luck: 0, starterClaimed: true, starterWelcomeGranted: true,
        collection, openings: [{ openingId: "o1", packId: "relic", cost: 10, cards: [], createdAt: 1 }],
        idempotency: {}, coinAccrualAt: 1_000, createdAt: 1_000, updatedAt: 2_000,
      },
    },
    revision,
  };
}

function fresh() {
  __resetStorageForTests();
  __resetSlotsForTests();
}

test("sealed v2 rows round-trip through IndexedDB and hand-edited rows are refused, not loaded", async () => {
  fresh();
  await withFakeBrowserStorage(async ({ indexedDB, localStorage }) => {
    const store = createSnapshotStore("local:v2", { sealed: true });
    await store.put({ ...v1State(), revision: 5 });
    __resetStorageForTests();
    const again = createSnapshotStore("local:v2", { sealed: true });
    const loaded = await again.get();
    assert.equal(loaded.profiles["local-v1hunter"].coins, 55);
    assert.equal(again.lastReadStatus().idb, "ok");

    // Edit coins inside the IndexedDB row and the localStorage mirror
    const rows = indexedDB.databases.get("greed-island-browser").stores.get("snapshots").rows;
    const row = rows.get("local:v2");
    rows.set("local:v2", { ...row, data: row.data.replace('"coins":55', '"coins":99999') });
    for (const [k, v] of localStorage.map) {
      // Edit the coins field inside the signed data (not e.g. a "55" in savedAt).
      if (k.includes("mirror")) {
        const edited = v.replace('\\"coins\\":55', '\\"coins\\":99999');
        assert.notEqual(edited, v);
        localStorage.setItem(k, edited);
      }
    }
    __resetStorageForTests();
    const third = createSnapshotStore("local:v2", { sealed: true });
    const afterTamper = await third.get();
    assert.equal(afterTamper, null);
    const status = third.lastReadStatus();
    assert.ok(status.tampered.includes("idb-primary"));
    assert.ok(status.tampered.includes("ls-mirror"));
  });
});

test("a read failure never turns into a fresh blank save; the player must opt in", async () => {
  fresh();
  const store = createMemorySnapshotStore(null, { readStatus: { idb: "error", mirror: "empty", tampered: [], winner: null } });
  const api = createLocalGameApi({ store, legacyStore: createMemorySnapshotStore(), random: () => 0.5 });
  await assert.rejects(api("auth/guest", { method: "POST" }), (err) => err.code === "STORAGE_UNREADABLE");
  assert.equal(await store.get(), null);
  const session = await api("auth/guest", { method: "POST", body: { acceptFreshCard: true } });
  assert.equal(session.authenticated ?? true, true);
  assert.ok(session.user?.id);

  const tampered = createMemorySnapshotStore(null, { readStatus: { idb: "ok", mirror: "tampered", tampered: ["idb-primary"], winner: null } });
  const api2 = createLocalGameApi({ store: tampered, legacyStore: createMemorySnapshotStore(), random: () => 0.5 });
  await assert.rejects(api2("auth/guest", { method: "POST" }), (err) => err.code === "SAVE_TAMPERED");
});

test("the first-edition save is only peeked read-only; joining v2 grants coins once and copies no cards", async () => {
  fresh();
  const legacyStore = createMemorySnapshotStore(v1State());
  const store = createMemorySnapshotStore();
  const api = createLocalGameApi({ store, legacyStore, random: () => 0.5 });
  await api("auth/guest", { method: "POST" });

  const peek = await api.peekLegacyV1();
  assert.equal(peek.uniqueCards, 3);
  assert.equal(peek.altCards, 1);
  const v1Snapshot = v1State();
  const v1Profile = v1Snapshot.profiles[v1Snapshot.activeProfileId];
  const expected = computeLegacyJoinGrant({ collection: v1Profile.collection, coins: v1Profile.coins }).total;
  assert.equal(peek.grant.total, expected);
  assert.equal(peek.claimedOnDevice, false);
  assert.ok(peek.archive, "a sealed v1 archive is prepared for server-mode joins");

  const before = (await api("auth/me")).coins;
  const joined = await api("legacy/join", { method: "POST" });
  assert.equal(joined.grantCoins, expected);
  assert.equal(joined.session.coins, before + expected);
  assert.equal(joined.session.legacyJoin.grantCoins, expected);
  assert.equal((await api("collection")).count, 0, "v1 cards stay in v1");

  await assert.rejects(api("legacy/join", { method: "POST" }), (e) => e.code === "LEGACY_ALREADY_JOINED");
  // A second v2 profile on the same device cannot reuse the same v1 save
  await api("auth/logout", { method: "POST" });
  await api("auth/guest", { method: "POST" });
  await assert.rejects(api("legacy/join", { method: "POST" }), (e) => e.code === "LEGACY_ALREADY_CLAIMED");
  assert.equal((await api.peekLegacyV1()).claimedOnDevice, true);

  // The v1 save itself is untouched
  assert.deepEqual(await legacyStore.get(), v1State());
});

test("v1 memory codes / files cannot be loaded into v2, and v2 codes never re-pay the beta grant", async () => {
  fresh();
  const api = createLocalGameApi({ store: createMemorySnapshotStore(), legacyStore: createMemorySnapshotStore(), random: () => 0.5 });
  await api("auth/guest", { method: "POST" });

  const v1Code = encodeMemoryCode({ coins: 70, starterClaimed: true, collection: { "022|normal": 1, "003|alt": 1 } });
  await assert.rejects(api.importMemoryCard(v1Code), (e) => e.code === "LEGACY_EDITION_SAVE" && e.details.legacy.uniqueCards === 2);
  const state = v1State();
  const v1File = JSON.stringify(sealLegacyArchivePayload({ payload: { snapshotType: "local-v2", state }, sourceMode: "local", summary: summarizeLocalState(state) }));
  await assert.rejects(api.importMemoryCard(v1File), (e) => e.code === "LEGACY_EDITION_SAVE");

  await api("starter/open", { method: "POST" });
  const { memoryCode } = await api.exportMemoryCard();
  const coins = (await api("auth/me")).coins;
  await api.importMemoryCard(memoryCode);
  const after = await api("auth/me");
  assert.equal(after.coins, coins);
  assert.equal(after.book?.betaMigration ?? null, null);
  await api.importMemoryCard(memoryCode);
  assert.equal((await api("auth/me")).coins, coins);
});

test("a Book!-edition save left under the old shared scope is adopted once; v1 saves are not", async () => {
  fresh();
  const v2Store = createMemorySnapshotStore();
  const oldV2 = v1State({ id: "local-booker" });
  oldV2.profiles["local-booker"].bookState = { bookVersion: 3, deck: [], cardAffixes: {} };
  const api = createLocalGameApi({ store: v2Store, legacyStore: createMemorySnapshotStore(oldV2), random: () => 0.5 });
  const me = await api("auth/me");
  assert.equal(me.user.id, "local-booker");
  assert.equal((await v2Store.get()).profiles["local-booker"].coins, 55);

  const v1Only = createMemorySnapshotStore();
  const api2 = createLocalGameApi({ store: v1Only, legacyStore: createMemorySnapshotStore(v1State()), random: () => 0.5 });
  assert.equal((await api2("auth/me")).user, null);
  assert.equal(await v1Only.get(), null);
});

test("browser-mode activation codes credit coins onto the save and are single-use per device", async () => {
  fresh();
  const code = "GIR-ABCD-EFGH-JKLM";
  const known = localActivationHash(normalizeActivationCode(code), { iterations: 10 });
  const activationLookup = (norm) => (localActivationHash(norm, { iterations: 10 }) === known
    ? { hash: known, coins: 300, tierLabel: "300 J", codeHint: "GIR-****-****-JKLM" }
    : null);
  const api = createLocalGameApi({ store: createMemorySnapshotStore(), legacyStore: createMemorySnapshotStore(), random: () => 0.5, activationLookup });
  await api("auth/guest", { method: "POST" });
  await api("starter/open", { method: "POST" });
  const before = await api("auth/me");
  const cards = (await api("collection")).count;

  await assert.rejects(api("recovery/preview", { method: "POST", body: { code: "GIR-2222-2222-2222" } }), (e) => e.code === "RECOVERY_CODE_INVALID");
  const preview = await api("recovery/preview", { method: "POST", body: { code: code.toLowerCase() } });
  assert.equal(preview.coins, 300);
  const redeemed = await api("recovery/redeem", { method: "POST", body: { code } });
  assert.equal(redeemed.session.coins, before.coins + 300);
  assert.equal((await api("collection")).count, cards, "nothing is wiped");
  await assert.rejects(api("recovery/redeem", { method: "POST", body: { code } }), (e) => e.code === "RECOVERY_CODE_USED");

  // Loading an older memory card cannot reset the ledger
  const { memoryCode } = await api.exportMemoryCard();
  await api.importMemoryCard(memoryCode);
  await assert.rejects(api("recovery/redeem", { method: "POST", body: { code } }), (e) => e.code === "RECOVERY_CODE_USED");
});

test("the Book! fragment scan only lists Book! saves and never touches the first edition's save", async () => {
  fresh();
  await withFakeBrowserStorage(async ({ indexedDB, localStorage }) => {
    // First-edition scope: two profiles, the richer one inactive (e.g. a lost guest)
    const v1 = createSnapshotStore("local");
    const state = v1State();
    state.profiles["local-lost"] = { ...state.profiles["local-v1hunter"], id: "local-lost", collection: { "001|normal": 3, "002|normal": 1, "003|normal": 1, "004|alt": 1 } };
    state.activeProfileId = "local-v1hunter";
    await v1.put(state);
    const api = createLocalGameApi({ random: () => 0.5 });
    await api("auth/guest", { method: "POST" });
    __resetStorageForTests();

    const rows = () => indexedDB.databases.get("greed-island-browser").stores.get("snapshots").rows;
    const v1Row = JSON.stringify(rows().get("local"));
    const v1Mirror = localStorage.getItem("greed-island:mirror:v1:local");
    const raw = await scanSaveFragments();
    assert.ok(raw.some((f) => f.scope === "local"), "the engine-level sweep sees every scope");
    const list = await createLocalGameApi({ random: () => 0.5 }).scanFragments();
    assert.equal(list.filter((f) => f.edition !== 2).length, 0, "no first-edition fragment is offered in v2");
    assert.equal(typeof createLocalGameApi().restoreLegacyFragment, "undefined", "v2 has no way to write the v1 save");
    assert.equal(JSON.stringify(rows().get("local")), v1Row);
    assert.equal(localStorage.getItem("greed-island:mirror:v1:local"), v1Mirror);
  });
});

test("durability probe reports volatile storage when nothing can be written", async () => {
  fresh();
  const prevIdb = globalThis.indexedDB;
  const prevLs = globalThis.localStorage;
  delete globalThis.indexedDB;
  globalThis.localStorage = { getItem() { throw new Error("blocked"); }, setItem() { throw new Error("blocked"); }, removeItem() {} };
  try {
    const probe = await probeStorageDurability();
    assert.equal(probe.volatile, true);
  } finally {
    if (prevIdb !== undefined) globalThis.indexedDB = prevIdb;
    if (prevLs === undefined) delete globalThis.localStorage; else globalThis.localStorage = prevLs;
  }
  await withFakeBrowserStorage(async () => {
    __resetStorageForTests();
    const ok = await probeStorageDurability();
    assert.equal(ok.volatile, false);
    assert.equal(ok.idb, true);
  });
});

test("memory card blocks hold sealed archives, refuse tampering, and list older blocks for cleanup", async () => {
  fresh();
  await withFakeBrowserStorage(async ({ indexedDB }) => {
    const state = v1State();
    state.profiles["local-v1hunter"].bookState = { bookVersion: 3 };
    const archive = createSaveArchiveFromLocalState(state);
    await writeSlot("1", archive, { now: 1_000 });
    await writeSlot("2", archive, { now: 2_000 });
    await writeAutoSlot(archive, { now: 2_500 });
    const skipped = await writeAutoSlot(archive, { now: 2_600 });
    assert.equal(skipped.skipped, true);

    // A blank / regressed save never replaces the richer auto block, even when forced
    const blank = v1State({ collection: {} });
    blank.profiles["local-v1hunter"].bookState = { bookVersion: 3 };
    const regressed = await writeAutoSlot(createSaveArchiveFromLocalState(blank), { force: true, now: 9_000 });
    assert.equal(regressed.reason, "regression");

    const slots = await listSlots();
    assert.deepEqual(slots.map((s) => s.empty), [false, false, false, true]);
    assert.equal(slots[1].summary.uniqueCards, 3);
    const older = await slotsOlderThan(2_000);
    assert.deepEqual(older.map((s) => s.id), ["1"]);

    const back = await readSlotArchive("2");
    assert.equal(back.card, archive.card);

    const rows = indexedDB.databases.get("greed-island-memory-card-v2").stores.get("slots").rows;
    const rec = rows.get("1");
    const i = 30;
    rows.set("1", { ...rec, archive: { ...rec.archive, card: rec.archive.card.slice(0, i) + (rec.archive.card[i] === "A" ? "B" : "A") + rec.archive.card.slice(i + 1) } });
    __resetSlotsForTests();
    await assert.rejects(readSlotArchive("1"), (e) => e.code === "SAVE_ARCHIVE_TAMPERED");
  });
});

test("invalid IDB rows are reported as tampered instead of becoming a fresh save", async () => {
  fresh();
  await withFakeBrowserStorage(async ({ indexedDB, localStorage }) => {
    const v1 = createSnapshotStore("bad-v1");
    await v1.put(v1State({ revision: 3 }));
    const snapshots = indexedDB.databases.get("greed-island-browser").stores.get("snapshots").rows;
    snapshots.set("bad-v1", { scope: "bad-v1", legacy: "not-a-snapshot" });
    localStorage.removeItem("greed-island:mirror:v1:bad-v1");
    __resetStorageForTests();

    const badV1 = createSnapshotStore("bad-v1");
    assert.equal(await badV1.get(), null);
    assert.equal(badV1.lastReadStatus().idb, "ok");
    assert.ok(badV1.lastReadStatus().tampered.includes("idb-primary"));
    const v1Api = createV1LocalGameApi({ store: badV1 });
    await assert.rejects(v1Api("auth/guest", { method: "POST" }), (error) => error.code === "SAVE_TAMPERED");

    const v2 = createSnapshotStore("bad-v2", { sealed: true });
    await v2.put(v1State({ revision: 3 }));
    const sealedRow = snapshots.get("bad-v2");
    snapshots.set("bad-v2", { ...sealedRow, sig: undefined });
    localStorage.removeItem("greed-island:mirror:v1:bad-v2");
    __resetStorageForTests();

    const badV2 = createSnapshotStore("bad-v2", { sealed: true });
    assert.equal(await badV2.get(), null);
    assert.ok(badV2.lastReadStatus().tampered.includes("idb-primary"));
  });
});

test("engine write failure does not leak an unsaved mutation through its memory cache", async () => {
  fresh();
  await withFakeBrowserStorage(async ({ indexedDB, localStorage }) => {
    const store = createSnapshotStore("write-failure");
    await store.put(v1State({ revision: 1 }));
    const db = indexedDB.databases.get("greed-island-browser");
    db.failRequests.add("snapshots:put");
    localStorage.setItem = () => { throw new Error("localStorage blocked"); };

    const result = await store.put(v1State({ coins: 56, revision: 2 }));
    assert.deepEqual(result, { idb: false, mirror: false, blocked: false });
    __resetStorageForTests();
    const reloaded = createSnapshotStore("write-failure");
    const saved = await reloaded.get();
    assert.equal(saved.profiles["local-v1hunter"].coins, 55);
  });
});

test("engine get returns a caller-isolated snapshot", async () => {
  fresh();
  await withFakeBrowserStorage(async () => {
    const store = createSnapshotStore("get-isolation");
    await store.put(v1State({ revision: 1 }));
    const read = await store.get();
    read.profiles["local-v1hunter"].coins = 999;
    const again = await store.get();
    assert.equal(again.profiles["local-v1hunter"].coins, 55);
  });
});

test("a backup read failure is surfaced even when the primary row is valid", async () => {
  fresh();
  await withFakeBrowserStorage(async ({ indexedDB }) => {
    const store = createSnapshotStore("backup-read-failure");
    await store.put(v1State({ revision: 1 }));
    await store.put(v1State({ coins: 56, revision: 2 }));
    indexedDB.databases.get("greed-island-browser").failRequests.add("snapshots_backup:get");
    __resetStorageForTests();

    const again = createSnapshotStore("backup-read-failure");
    const loaded = await again.get();
    assert.equal(loaded.profiles["local-v1hunter"].coins, 56);
    assert.equal(again.lastReadStatus().idb, "error");
  });
});

test("local opening responses wait for a confirmed durable write in both editions", async () => {
  const cards = [{ id: "022", number: "022", name: "脱拉A梦", type: "slot", rank: "A" }];
  const assertFailedStarter = async (makeApi) => {
    let fail = false;
    const base = createMemorySnapshotStore();
    const store = {
      ...base,
      async put(next, options) {
        if (fail) return { idb: false, mirror: false, blocked: false };
        return base.put(next, options);
      },
    };
    const api = makeApi(store);
    await api("auth/guest", { method: "POST" });
    fail = true;
    await assert.rejects(api("starter/open", { method: "POST" }), (error) => error.code === "STORAGE_WRITE_FAILED");
    const state = await base.get();
    const profile = state.profiles[state.activeProfileId];
    assert.equal(profile.starterClaimed, false);
    assert.equal(profile.coins, 0);
    assert.deepEqual(profile.collection, {});
  };

  await assertFailedStarter((store) => createV1LocalGameApi({ store, cards, random: () => 0.5 }));

  // The Book! API uses the same durable-write contract.
  await assertFailedStarter((store) => createLocalGameApi({ store, cards, random: () => 0.5 }));
});

test("repairing a missing primary never persists a caller's next uncommitted edit", async () => {
  fresh();
  await withFakeBrowserStorage(async ({ indexedDB }) => {
    const store = createSnapshotStore("repair");
    await store.put(v1State({ revision: 1 }));
    const primary = indexedDB.databases.get("greed-island-browser").stores.get("snapshots").rows;
    primary.delete("repair");
    const working = await store.get();
    working.profiles[working.activeProfileId].coins = 999;
    // The repair transaction completes independently of the API's transaction.
    for (let retry = 0; !primary.has("repair") && retry < 100; retry++) {
      await new Promise((done) => setTimeout(done, 2));
    }
    assert.equal(primary.get("repair").profiles[working.activeProfileId].coins, 55);
  });
});

test("neither a racing equal revision nor a stale tab can replace a committed opening", async () => {
  fresh();
  await withFakeBrowserStorage(async ({ localStorage }) => {
    const store = createSnapshotStore("race");
    const mirror = "greed-island:mirror:v1:race";
    await store.put(v1State({ revision: 9, coins: 45 }));
    const before = localStorage.getItem(mirror);
    for (const revision of [8, 9]) {
      assert.equal((await store.put(v1State({ revision, coins: 999 }))).blocked, true);
      assert.equal(localStorage.getItem(mirror), before);
    }
    localStorage.removeItem(mirror); // repeat with only IDB available at read time
    assert.equal((await store.put(v1State({ revision: 9, coins: 999 }))).blocked, true);
    fresh();
    const current = await createSnapshotStore("race").get();
    assert.equal(current.profiles[current.activeProfileId].coins, 45);
    assert.equal(JSON.parse(localStorage.getItem(mirror)).data, JSON.parse(before).data);
  });
});
