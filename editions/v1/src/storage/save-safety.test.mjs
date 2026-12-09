/* First-edition save safety: the guarantees the public game relies on. */
import test from "node:test";
import assert from "node:assert/strict";
import { withFakeBrowserStorage } from "../../../../shared/storage/fake-idb.helper.mjs";
import { __resetStorageForTests, createMemorySnapshotStore, createSnapshotStore } from "./index.js";
import { createLocalGameApi } from "./local-game-api.js";
import { getStorageScope } from "./config.js";
import { parseSavePayload } from "./save-archive.js";
import { __resetSlotsForTests, listSlots, readSlotArchive, writeSlot } from "./memory-slots.js";
import { localActivationHash, normalizeActivationCode } from "./activation-codes.js";
import { createSaveArchiveFromLocalState as createBookArchive } from "../../../../src/storage/save-archive.js";
import { createLocalGameApi as createBookApi } from "../../../../src/storage/local-game-api.js";

function v1State({ id = "local-hunter", coins = 55, collection = { "022|normal": 1, "003|normal": 2, "017|alt": 1 }, revision = 40 } = {}) {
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

test("the first edition keeps its original save scope", () => {
  assert.equal(getStorageScope("local"), "local");
});

test("an existing first-edition save written by the released build loads unchanged", async () => {
  fresh();
  await withFakeBrowserStorage(async ({ indexedDB }) => {
    const released = createSnapshotStore("local");
    await released.put(v1State());
    const before = JSON.stringify(indexedDB.databases.get("greed-island-browser").stores.get("snapshots").rows.get("local"));
    __resetStorageForTests();
    const api = createLocalGameApi({ random: () => 0.5 });
    const me = await api("auth/me");
    assert.equal(me.user.id, "local-hunter");
    assert.equal(me.coins >= 55, true);
    assert.equal((await api("collection")).count, 3);
    assert.equal(indexedDB.databases.get("greed-island-browser").version, 2, "the shared database version is never bumped");
    assert.ok(before.length > 0);
  });
});

test("a read failure never turns into a fresh blank save; the player must opt in", async () => {
  fresh();
  const store = createMemorySnapshotStore(null, { readStatus: { idb: "error", mirror: "empty", tampered: [], winner: null } });
  const api = createLocalGameApi({ store, random: () => 0.5 });
  await assert.rejects(api("auth/guest", { method: "POST" }), (err) => err.code === "STORAGE_UNREADABLE");
  assert.equal(await store.get(), null, "nothing was written over the unreadable save");
  const session = await api("auth/guest", { method: "POST", body: { acceptFreshCard: true } });
  assert.ok(session.user?.id);

  // The mirror still holds the save: no block, the save loads from it.
  const mirrored = createMemorySnapshotStore(v1State(), { readStatus: { idb: "error", mirror: "ok", tampered: [], winner: "ls-mirror" } });
  const api2 = createLocalGameApi({ store: mirrored, random: () => 0.5 });
  const me = await api2("auth/me");
  assert.equal(me.user.id, "local-hunter");
});

test("activation codes credit coins, are single-use, and the ledger survives reloads and memory-card loads", async () => {
  fresh();
  const code = "GIR-ABCD-EFGH-JKLM";
  const known = localActivationHash(normalizeActivationCode(code), { iterations: 10 });
  const activationLookup = (norm) => (localActivationHash(norm, { iterations: 10 }) === known
    ? { hash: known, coins: 300, tierLabel: "300 J", codeHint: "GIR-****-****-JKLM" }
    : null);
  const store = createMemorySnapshotStore();
  const api = createLocalGameApi({ store, random: () => 0.5, activationLookup });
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

  // A new page load (fresh API over the same stored state) still knows the code.
  const reloaded = createLocalGameApi({ store, random: () => 0.5, activationLookup });
  await assert.rejects(reloaded("recovery/redeem", { method: "POST", body: { code } }), (e) => e.code === "RECOVERY_CODE_USED");

  // Loading an older memory card cannot reset the ledger.
  const { memoryCode } = await reloaded.exportMemoryCard();
  await reloaded.importMemoryCard(memoryCode);
  await assert.rejects(reloaded("recovery/redeem", { method: "POST", body: { code } }), (e) => e.code === "RECOVERY_CODE_USED");
});

test("each code can be claimed once across editions, reloads and restores", async () => {
  fresh();
  await withFakeBrowserStorage(async () => {
    const codes = new Map([
      ["GIR222222222222", { hash: "small-code", coins: 100 }],
      ["GIR333333333333", { hash: "large-code", coins: 1000 }],
    ]);
    const activationLookup = (code) => codes.get(code);
    const post = (api, path, body) => api(path, { method: "POST", body });
    const used = (error) => error.code === "RECOVERY_CODE_USED";
    const small = { code: "GIR-2222-2222-2222" };
    const large = { code: "GIR-3333-3333-3333" };
    const store = createSnapshotStore("local");
    const v1 = createLocalGameApi({ store, activationLookup });
    const v2 = createBookApi({ store: createSnapshotStore("local:v2", { sealed: true }), activationLookup });

    await post(v1, "auth/guest");
    await post(v2, "auth/guest");
    const { archive } = await v1.exportMemoryCard();
    assert.equal((await post(v1, "recovery/preview", small)).coins, 100);
    assert.equal((await post(v1, "recovery/preview", large)).coins, 1000);

    const results = await Promise.allSettled([
      post(v1, "recovery/redeem", small),
      post(v2, "recovery/redeem", small),
    ]);
    const successes = results.filter((result) => result.status === "fulfilled");
    const failures = results.filter((result) => result.status === "rejected" && used(result.reason));
    assert.equal(successes.length, 1);
    assert.equal(failures.length, 1);
    const totalCoins = (await v1("auth/me")).coins + (await v2("auth/me")).coins;
    assert.equal(totalCoins, 100);

    const beforeSecondCode = (await v1("auth/me")).coins;
    const second = await post(v1, "recovery/redeem", large);
    assert.equal(second.session.coins, beforeSecondCode + 1000);

    await v1.importMemoryCard(JSON.stringify(archive));
    fresh();
    const reloaded = createLocalGameApi({ store: createSnapshotStore("local"), activationLookup });
    await assert.rejects(post(reloaded, "recovery/preview", small), used);
    await assert.rejects(post(reloaded, "recovery/redeem", large), used);
  });
});

test("Book!-edition memory cards are refused by the first edition", () => {
  const state = v1State();
  state.profiles["local-hunter"].bookState = { bookVersion: 3 };
  const bookArchive = JSON.stringify(createBookArchive(state));
  assert.throws(() => parseSavePayload(bookArchive));
});

test("the fragment scan lists first-edition saves only and changes nothing", async () => {
  fresh();
  await withFakeBrowserStorage(async ({ indexedDB, localStorage }) => {
    const v1 = createSnapshotStore("local");
    const state = v1State();
    state.profiles["local-lost"] = { ...state.profiles["local-hunter"], id: "local-lost", collection: { "001|normal": 3, "002|normal": 1, "004|alt": 1 } };
    await v1.put(state);
    // A Book!-edition save on the same origin (its own sealed scope)
    const book = createBookApi({ random: () => 0.5 });
    await book("auth/guest", { method: "POST" });
    await book("starter/open", { method: "POST" });
    __resetStorageForTests();

    const rows = () => indexedDB.databases.get("greed-island-browser").stores.get("snapshots").rows;
    const snapshot = () => JSON.stringify([...rows().entries()]) + JSON.stringify([...localStorage.map.entries()]);
    const beforeScan = snapshot();
    const list = await createLocalGameApi({ random: () => 0.5 }).scanFragments();
    assert.ok(list.length >= 1);
    assert.ok(list.every((f) => f.edition === 1 && f.scope === "local"), "only first-edition fragments are offered");
    assert.ok(list.some((f) => f.profileId === "local-lost"));
    assert.equal(snapshot(), beforeScan, "scanning is read-only");
  });
});

test("memory card blocks live in the first edition's own database", async () => {
  fresh();
  await withFakeBrowserStorage(async ({ indexedDB }) => {
    const api = createLocalGameApi({ store: createMemorySnapshotStore(v1State()), random: () => 0.5 });
    const { archive } = await api.exportMemoryCard();
    await writeSlot("1", archive, { now: 1_000 });
    assert.ok(indexedDB.databases.has("greed-island-memory-card"));
    assert.equal(indexedDB.databases.has("greed-island-memory-card-v2"), false);
    const slots = await listSlots();
    assert.equal(slots.find((s) => s.id === "1")?.empty, false);
    assert.ok(await readSlotArchive("1"));
  });
});
