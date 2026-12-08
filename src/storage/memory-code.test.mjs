import test from "node:test";
import assert from "node:assert/strict";
import { createHash, createHmac } from "node:crypto";
import bundledCards from "../../data/cards.json" with { type: "json" };
import { hmacSha256Hex, sha256Hex } from "./crypto-seal.js";
import { decodeMemoryCode, encodeMemoryCode } from "./memory-code.js";
import {
  createSaveArchiveFromLocalState,
  createSaveArchiveFromServerSnapshot,
  parseSaveArchive,
  parseSavePayload,
  saveEditionOf,
  sealLegacyArchivePayload,
  summarizeLocalState,
} from "./save-archive.js";
import { createLocalGameApi } from "./local-game-api.js";
import { createMemorySnapshotStore, createSnapshotStore } from "./index.js";

const COLLECTIBLE_IDS = bundledCards.filter((c) => c.type !== "gm").map((c) => String(c.id));

test("pure-JS SHA-256 and HMAC-SHA256 match Node native crypto bit-for-bit", () => {
  const vectors = ["", "abc", "greed-island-masadora-022-025", "x".repeat(1000)];
  for (const msg of vectors) {
    assert.equal(sha256Hex(msg), createHash("sha256").update(msg).digest("hex"));
    assert.equal(
      hmacSha256Hex("hunter-key-secret", msg),
      createHmac("sha256", "hunter-key-secret").update(msg).digest("hex"),
    );
  }
});

test("GI1 Memory Code stays ultra-compact across starter, mid-game, and full 166/166 collections", () => {
  // 1. Starter (1 card: 022)
  const starterCode = encodeMemoryCode({
    coins: 100,
    luck: 0,
    starterClaimed: true,
    pocketCharges: 0,
    diceCharges: 3,
    collection: { "022|normal": 1 },
  });
  const starterRawLen = starterCode.replace(/-/g, "").length;
  assert.ok(starterCode.startsWith("GI1-"));
  assert.ok(starterRawLen <= 32, `expected starter code <= 32 chars, got ${starterRawLen}: ${starterCode}`);
  const decodedStarter = decodeMemoryCode(starterCode);
  assert.equal(decodedStarter.progress.coins, 100);
  assert.equal(decodedStarter.progress.starterClaimed, true);
  assert.equal(decodedStarter.progress.collection["022|normal"], 1);

  // 2. Mid-game (20 cards, alt art, copies, Chinese hunter name)
  const midCollection = {};
  for (let i = 0; i < 20; i += 1) {
    midCollection[`${COLLECTIBLE_IDS[i]}|normal`] = (i % 4) + 1;
    if (i % 5 === 0) midCollection[`${COLLECTIBLE_IDS[i]}|alt`] = 1;
  }
  const midCode = encodeMemoryCode({
    coins: 1245,
    luck: 68,
    starterClaimed: true,
    pocketCharges: 2,
    diceCharges: 4,
    username: "小杰",
    collection: midCollection,
  });
  const midDecoded = decodeMemoryCode(midCode);
  assert.equal(midDecoded.progress.coins, 1245);
  assert.equal(midDecoded.progress.luck, 68);
  assert.equal(midDecoded.progress.pocketCharges, 2);
  assert.equal(midDecoded.progress.diceCharges, 4);
  assert.equal(midDecoded.progress.username, "小杰");
  assert.deepEqual(midDecoded.progress.collection, midCollection);

  // 3. Full 166/166 single-copy collection (auto-selects dense 2-bit mode!)
  const fullSingle = {};
  for (const id of COLLECTIBLE_IDS) fullSingle[`${id}|normal`] = 1;
  const fullSingleCode = encodeMemoryCode({
    coins: 9800,
    luck: 100,
    starterClaimed: true,
    pocketCharges: 3,
    diceCharges: 5,
    collection: fullSingle,
  });
  const fullSingleLen = fullSingleCode.replace(/-/g, "").length;
  assert.ok(fullSingleLen <= 92, `expected full 166 single-copy code <= 92 chars, got ${fullSingleLen}`);
  const fullSingleDecoded = decodeMemoryCode(fullSingleCode);
  assert.equal(fullSingleDecoded.progress.mode, "dense");
  assert.equal(fullSingleDecoded.summary.uniqueCards, 166);
  assert.deepEqual(fullSingleDecoded.progress.collection, fullSingle);

  // 4. Full 166/166 BOTH normal + alt + varint > 15 copies
  const fullMax = {};
  for (let i = 0; i < COLLECTIBLE_IDS.length; i += 1) {
    fullMax[`${COLLECTIBLE_IDS[i]}|normal`] = i === 0 ? 42 : 3;
    fullMax[`${COLLECTIBLE_IDS[i]}|alt`] = i === 1 ? 19 : 2;
  }
  const fullMaxCode = encodeMemoryCode({
    coins: 999_999,
    luck: 99,
    starterClaimed: true,
    pocketCharges: 3,
    diceCharges: 5,
    collection: fullMax,
  });
  const fullMaxLen = fullMaxCode.replace(/-/g, "").length;
  assert.ok(fullMaxLen <= 320, `expected max 166 dual-variant code <= 320 chars, got ${fullMaxLen}`);
  const fullMaxDecoded = decodeMemoryCode(fullMaxCode);
  assert.equal(fullMaxDecoded.progress.coins, 999_999);
  assert.equal(fullMaxDecoded.progress.collection[`${COLLECTIBLE_IDS[0]}|normal`], 42);
  assert.equal(fullMaxDecoded.progress.collection[`${COLLECTIBLE_IDS[1]}|alt`], 19);
  assert.equal(fullMaxDecoded.summary.altCards, 166);

  // 5. Fuzz 40 random salts to guarantee zero separator/alphabet collisions
  for (let i = 0; i < 40; i += 1) {
    const c = encodeMemoryCode({
      coins: 123 + i * 7,
      luck: i % 101,
      starterClaimed: true,
      collection: midCollection,
    });
    const d = decodeMemoryCode(c);
    assert.equal(d.progress.coins, 123 + i * 7);
    assert.equal(d.summary.uniqueCards, 20);
  }
});

test("GI1 Memory Code rejects any single-character tampering or truncation", () => {
  const code = encodeMemoryCode({
    coins: 250,
    luck: 40,
    starterClaimed: true,
    collection: { "022|normal": 1, "025|alt": 1 },
  });

  // Flip a character in the middle of the sealed payload
  const chars = code.split("");
  const targetIdx = chars.findIndex((c, idx) => idx > 6 && c !== "-");
  chars[targetIdx] = chars[targetIdx] === "A" ? "B" : "A";
  const tampered = chars.join("");

  assert.throws(() => decodeMemoryCode(tampered), (err) => err.code === "MEMORY_CODE_TAMPERED");

  // Truncated copy
  assert.throws(
    () => decodeMemoryCode(code.slice(0, code.length - 3)),
    (err) => err.code === "MEMORY_CODE_TAMPERED" || err.code === "MEMORY_CODE_CHARS" || err.code === "MEMORY_CODE_TRUNCATED",
  );
});

test("Sealed .gi-save.json archive verifies server exports and blocks text-editor tampering", () => {
  const archive = createSaveArchiveFromServerSnapshot({
    session: {
      user: { id: "u-server-1", kind: "account", username: "Killua" },
      coins: 310,
      luck: 54,
      starterClaimed: true,
      pocket: { charges: 1, pocketAccrualAt: new Date(1_700_000_000_000).toISOString() },
      dice: { charges: 2, diceAccrualAt: new Date(1_700_000_000_000).toISOString() },
      serverTime: new Date(1_700_000_300_000).toISOString(),
    },
    collection: [
      { cardId: "022", variant: "normal", copies: 1 },
      { cardId: "025", variant: "alt", copies: 2 },
    ],
    history: [
      {
        openingId: "op-1",
        pack: { id: "relic", cost: 10 },
        cards: [{ id: "025", variant: "alt" }],
        createdAt: new Date(1_700_000_100_000).toISOString(),
      },
    ],
  });

  const parsed = parseSavePayload(JSON.stringify(archive));
  assert.equal(parsed.kind, "archive");
  assert.equal(parsed.sourceMode, "server");
  assert.equal(parsed.summary.coins, 310);
  assert.equal(parsed.summary.luck, 54);
  assert.equal(parsed.summary.uniqueCards, 2);
  assert.equal(parsed.summary.altCards, 1);

  // v2 memory card: nothing readable or editable outside the sealed blob
  assert.equal(archive.schemaVersion, 2);
  assert.equal(archive.summary, undefined);
  assert.ok(!JSON.stringify(archive).includes("Killua"));
  assert.equal(parsed.edition, 2);

  // Tamper: flip 1 char inside the sealed card
  const edited = structuredClone(archive);
  const i = 40;
  edited.card = edited.card.slice(0, i) + (edited.card[i] === "A" ? "B" : "A") + edited.card.slice(i + 1);
  assert.throws(() => parseSaveArchive(JSON.stringify(edited)), (err) => err.code === "SAVE_ARCHIVE_TAMPERED");
});

test("First-edition (v1) .gi-save.json archives still verify, report edition 1, and reject header edits", () => {
  const state = {
    version: 2,
    activeProfileId: "v1p",
    profiles: { v1p: { id: "v1p", kind: "guest", coins: 80, luck: 0, collection: { "022|normal": 1, "003|alt": 1 }, openings: [] } },
    revision: 3,
  };
  const archive = sealLegacyArchivePayload({
    payload: { snapshotType: "local-v2", state },
    sourceMode: "local",
    summary: summarizeLocalState(state),
  });
  const parsed = parseSaveArchive(JSON.stringify(archive));
  assert.equal(parsed.edition, 1);
  assert.equal(saveEditionOf(parsed), 1);
  assert.equal(parsed.summary.uniqueCards, 2);

  const editedSummary = structuredClone(archive);
  editedSummary.summary.coins = 999999;
  assert.throws(() => parseSaveArchive(JSON.stringify(editedSummary)), (err) => err.code === "SAVE_ARCHIVE_TAMPERED");

  // Re-sealing a v1 state with the v2 format keeps edition 1 (no laundering via export)
  const resealed = createSaveArchiveFromLocalState(state);
  assert.equal(parseSaveArchive(resealed).edition, 1);
});

test("Local game API exports, imports with pre-restore rollback, and supports 1-click undo", async () => {
  let clock = 10_000_000;
  const api = createLocalGameApi({
    store: createMemorySnapshotStore(),
    now: () => clock,
    random: () => 0.5,
  });

  await api("auth/guest", { method: "POST" });
  await api("starter/open", { method: "POST" });
  // Empty deck so coins deduct predictably for exact rollback verification
  await api("book/deck", { method: "POST", body: { deck: [] } });
  await api("packs/relic/open", { method: "POST" });

  const beforeExport = await api("auth/me");
  const snapCoins = beforeExport.coins;
  assert.ok(snapCoins >= 0);

  const exported = await api.exportMemoryCard();
  assert.equal(exported.summary.coins, snapCoins);
  assert.equal(exported.summary.luck, beforeExport.luck);
  assert.ok(exported.memoryCode.startsWith("GI1-"));
  assert.equal(decodeMemoryCode(exported.memoryCode).progress.edition, 2);

  // Spend coins to diverge current state
  await api("packs/relic/open", { method: "POST" });
  const diverged = await api("auth/me");
  const divergedCoins = diverged.coins;
  assert.notEqual(divergedCoins, snapCoins);

  // Import the earlier Memory Code -> restores exact coins & luck and saves rollback!
  const restored = await api.importMemoryCard(exported.memoryCode);
  assert.equal(restored.kind, "memory-code");
  assert.equal(restored.canUndo, true);
  assert.equal((await api("auth/me")).coins, snapCoins);
  assert.equal((await api("auth/me")).luck, beforeExport.luck);
  assert.equal(await api.hasRollback(), true);

  // Undo restores the diverged state cleanly
  const undone = await api.undoLastImport();
  assert.equal(undone.restored, true);
  assert.equal((await api("auth/me")).coins, divergedCoins);
  assert.equal(await api.hasRollback(), false);
});

test("Dual-write localStorage mirror recovers state and rejects tampered mirror entries", async () => {
  const backing = new Map();
  const prevLS = globalThis.localStorage;
  globalThis.localStorage = {
    getItem: (k) => (backing.has(k) ? backing.get(k) : null),
    setItem: (k, v) => { backing.set(k, String(v)); },
    removeItem: (k) => { backing.delete(k); },
  };
  try {
    const scope = "test-mirror-recovery";
    const storeA = createSnapshotStore(scope);
    await storeA.put({
      version: 2,
      activeProfileId: "p1",
      profiles: { p1: { id: "p1", kind: "guest", coins: 420, luck: 50, collection: { "022|normal": 1 }, openings: [] } },
      revision: 7,
    });

    // Simulate fresh tab / cleared memory reading from verified localStorage mirror
    const storeB = createSnapshotStore(scope);
    const recovered = await storeB.get();
    assert.equal(recovered.revision, 7);
    assert.equal(recovered.profiles.p1.coins, 420);

    // Tamper with localStorage mirror JSON -> must be rejected rather than trusted!
    const key = `greed-island:mirror:v1:${scope}`;
    const tamperedRecord = JSON.parse(backing.get(key));
    tamperedRecord.data = tamperedRecord.data.replace("420", "999999");
    backing.set(key, JSON.stringify(tamperedRecord));

    await storeB.clear();
    // Re-inject ONLY the tampered mirror after clear and confirm store refuses it
    backing.set(key, JSON.stringify(tamperedRecord));
    const afterTamper = await storeB.get();
    assert.equal(afterTamper, null);
  } finally {
    if (prevLS === undefined) delete globalThis.localStorage;
    else globalThis.localStorage = prevLS;
  }
});
