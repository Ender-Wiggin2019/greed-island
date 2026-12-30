import test from "node:test";
import assert from "node:assert/strict";
import { createHash, createHmac } from "node:crypto";
import { REGISTERED_STEREO_CARD_IDS } from "../utils/stereo-collection.js";
import bundledCards from "../../data/cards.json" with { type: "json" };
import { hmacSha256Hex, sealText, sha256Hex } from "./crypto-seal.js";
import { CompactCodecError, lzCompress, lzDecompress } from "./compact-lz.js";
import { decodeMemoryCode, encodeFullMemoryCode, encodeMemoryCode } from "./memory-code.js";
import {
  buildMemoryCodeFromServerSnapshot,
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
  const store = createMemorySnapshotStore();
  const api = createLocalGameApi({
    store,
    now: () => clock,
    random: () => 0.3,
  });

  const guest = await api("auth/guest", { method: "POST" });
  await api("starter/open", { method: "POST" });
  // V2 starts at 0 coins; seed wallet coins and empty deck so deductions stay exact for rollback verification
  const snap = await store.get();
  snap.profiles[guest.user.id].coins = 100;
  await store.put(snap);
  await api("book/deck", { method: "POST", body: { deck: [] } });
  await api("packs/relic/open", { method: "POST" });

  const beforeExport = await api("auth/me");
  const snapCoins = beforeExport.coins;
  assert.ok(snapCoins >= 0);

  const exported = await api.exportMemoryCard();
  assert.equal(exported.summary.coins, snapCoins);
  assert.equal(exported.summary.luck, beforeExport.luck);
  assert.ok(exported.memoryCode.startsWith("GI2-"));
  assert.equal(decodeMemoryCode(exported.memoryCode).progress.edition, 2);
  assert.equal(decodeMemoryCode(exported.memoryCode).progress.fullProgress, true);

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

test("compact-lz round-trips empty, repetitive, and random buffers and blocks corrupt/bomb payloads", () => {
  const empty = lzCompress(new Uint8Array(0));
  assert.deepEqual(lzDecompress(empty), new Uint8Array(0));

  const repetitive = new TextEncoder().encode("greed-island-book-state-".repeat(200));
  const compRep = lzCompress(repetitive);
  assert.ok(compRep.length < repetitive.length * 0.15, `expected strong compression, got ${compRep.length}/${repetitive.length}`);
  assert.deepEqual(lzDecompress(compRep), repetitive);

  // Incompressible pseudo-random bytes
  const rand = new Uint8Array(512);
  let seed = 0x12345678;
  for (let i = 0; i < rand.length; i += 1) {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    rand[i] = (seed >>> 24) & 0xff;
  }
  assert.deepEqual(lzDecompress(lzCompress(rand)), rand);

  // Enforce maxBytes bomb guard
  assert.throws(
    () => lzDecompress(compRep, { maxBytes: 128 }),
    (err) => err instanceof CompactCodecError && err.code === "LZ_OVERFLOW",
  );
  // Reject invalid back-reference distance
  assert.throws(
    () => lzDecompress(new Uint8Array([0x80, 0x05])),
    (err) => err instanceof CompactCodecError && err.code === "LZ_CORRUPT",
  );
});

test("GI2 full-progress Memory Code preserves complete Book! state, levels, sub-affixes, story, map, packs, and GM cards", async () => {
  const now = 1_750_000_000_000;
  const AFFIX_IDS = ["expand", "amplify", "haste", "capacity", "insight", "wander", "fortune"];
  const RANKS = ["A", "S", "SS"];
  const collection = {};
  const cardExp = {};
  const v5Affixes = {};
  for (let i = 0; i < 60; i += 1) {
    const id = COLLECTIBLE_IDS[i];
    collection[`${id}|normal`] = (i % 4) + 1;
    if (i % 3 === 0) collection[`${id}|alt`] = 1;
    cardExp[id] = (i % 9) + 1;
    if (i % 2 === 0) {
      const a1 = AFFIX_IDS[i % AFFIX_IDS.length];
      const a2 = AFFIX_IDS[(i + 3) % AFFIX_IDS.length];
      v5Affixes[id] = {
        unlocked: [
          { id: a1, rank: RANKS[i % 3] },
          { id: a2, rank: RANKS[(i + 1) % 3] },
        ],
        equipped: i % 3 === 0 ? [a2, a1] : [a1],
      };
    }
  }
  // Ensure deck cards 084 and 098 are owned in collection too
  collection["084|normal"] = 1;
  collection["098|normal"] = 1;
  // Card with future/unknown affix falls through without loss
  v5Affixes["022"] = {
    unlocked: [{ id: "expand", rank: "SS" }, { id: "future_affix", rank: "A" }],
    equipped: ["expand", "future_affix"],
  };
  // Depleted card only present in permanent dex (0 physical copies)
  const depletedId = COLLECTIBLE_IDS[120];
  const depletedAltId = COLLECTIBLE_IDS[121];
  const stereoIds = ["017", "081"];

  const richBookState = {
    bookVersion: 2,
    rulesVersion: 4,
    schemaVersion: 6,
    growthVersion: 3,
    rev: 188,
    tradeShop: {
      day: "2025-06-15", revision: 6, priceVersion: 2, stock: { S01: 1, S02: 1 }, heavenEquipped: true,
      offers: [
        { cardId: "003", variant: "normal", price: 1400, sold: true },
        { cardId: "004", variant: "alt", price: 4300, sold: false },
        { cardId: "010", variant: "normal", price: 1400, sold: false },
      ],
    },
    islandPass: { name: "奇犽", portrait: "killua" },
    activePresetId: "preset_2",
    duelPresetId: "preset_3",
    presets: {
      preset_1: { id: "preset_1", name: "主力产出", deck: ["022", "013", "025", "003", "008"] },
      preset_2: { id: "preset_2", name: "对决编队", deck: ["022", "084", "098", "017"] },
      preset_3: { id: "preset_3", name: "孵蛋组", deck: ["022", "007", "044"] },
    },
    deck: ["022", "084", "098", "017"],
    cardExp,
    v5Affixes,
    widgets: {
      "022": { cardId: "022", progress: 0, charges: 2, accrualAt: now - 120_000, cooldownUntil: 0, lastTriggeredAt: now - 60_000, hatched: false, custom: {} },
      "007": { cardId: "007", progress: 0, charges: 0, accrualAt: now - 3_600_000, cooldownUntil: 0, lastTriggeredAt: 0, hatched: false, custom: { pausedElapsedMs: 12_345_000, isPaused: false } },
    },
    consumables: {
      "032": { remaining: 2, max: 5, repairLocked: false },
      "066": { remaining: 0, max: 1, repairLocked: true, repairDoneAt: now + 36_000_000 },
    },
    activeOverlays: [
      { id: "sl-1", kind: "slimming", targetCardId: "017", presetId: "preset_2", expiresAt: null },
    ],
    activeTempBuffs: [],
    eventGauge: {
      current: 70,
      max: 100,
      overflowStored: 15,
      maxOverflow: 100,
      ready: false,
      lockedNextType: "story",
      nextMainStoryId: "story_09_specified_trio",
      completedMainStoryIds: [
        "story_02_wilds_forest",
        "story_03_spell_shop",
        "story_04_dorias_dice",
        "story_05_binder_page_4",
        "story_antokiba_rps",
        "story_06_specified_vault",
        "story_07_rare_auction",
      ],
      spotlightActive: false,
      chapter7Journeys: 2,
      waitingSince: now - 500_000,
    },
    firstSpellPackOpened: true,
    firstSpellDuelCompleted: true,
    unlockedPacks: ["relic", "spell", "dorias", "pure_slot", "rare", "slot_trio", "full_art", "stereo_art"],
    freePacks: { relic: 4, rare: 2, full_art: 1 },
    pendingUnlocks: [],
    severed: ["012"],
    spellsUsed: { "1001": 3, "1018": 1 },
    wishesUsed: 2,
    catalogUnlocked: [...Object.keys(collection).map((k) => k.split("|")[0]), depletedId, depletedAltId],
    catalogAltUnlocked: [depletedAltId],
    catalogStereoUnlocked: stereoIds,
    seriesRewardsClaimed: ["protagonist-mainline", "finale-cards"],
    cushionTargetId: "049",
    altMeter: { value: 64, max: 100, lastAccrualAt: now - 10_000 },
    sleepClock: { lastActionAt: now - 5_000, lastClaimDay: "2026-12-16", claimableCoins: 0 },
    storyPackCounter: 11,
    blankMapProgress: 8,
    blankMapCompleted: true,
    villagerHealed: true,
    discoveredEggs: ["egg_alpha"],
    knownOpponents: ["npc_bomber"],
    gmUnlocked: ["-003", "-002"],
    gmExcludedIds: ["npc_skip"],
    islandMap: {
      unlocked: true,
      unlockedAt: now - 86_400_000,
      gateVersion: 2,
      unlockedSites: ["masadora_shop", "antokiba_rps", "soufrabi_dodgeball", "antokiba_trade"],
      achievements: ["antokiba_rps_champion"],
      rps: {
        championships: 2,
        roundsWon: 14,
        matchesPlayed: 5,
        currentStreak: 3,
        bestStreak: 7,
        activeMatch: null,
      },
      minigames: {
        soufrabi_dodgeball: { wins: 3, plays: 4, activeMatch: null },
      },
    },
    stats: {
      harvests: 95,
      harvestCoinsTotal: 15_000,
      bestHarvest: 720,
      lastHarvest: 260,
      widgetActions: 140,
      widgetCoinsTotal: 22_000,
      packSpend: 14_500,
      eventsDone: 38,
      battlesWon: 16,
      spellsCast: 15,
    },
    economy: { returnPool: 180, prodDay: "2026-12-16", prodToday: 420 },
    tutorial: { step: "done" },
    adventure: { battle: null, event: null, relics: [], visited: ["v1"], met: ["m1"], lastNpc: "m1", goldDust: 55 },
  };

  // Seed local API with rich profile + paid openings + claimed milestone
  const seededStore = createMemorySnapshotStore({
    version: 2,
    revision: 12,
    activeProfileId: "p-rich",
    profiles: {
      "p-rich": {
        id: "p-rich",
        kind: "guest",
        username: null,
        coins: 4_321,
        luck: 84,
        coinAccrualAt: now - 300_000,
        diceAccrualAt: now - 60_000,
        starterClaimed: true,
        starterWelcomeGranted: true,
        collection,
        bookState: richBookState,
        legacyJoin: { grantCoins: 320, joinedAt: now - 100_000 },
        openings: [
          { openingId: "o-s", packId: "starter", cost: 0, cards: [{ id: "022", variant: "normal" }], createdAt: now - 900_000 },
          { openingId: "o-m10", packId: "milestone-passbook", cost: 0, cards: [{ id: "013", variant: "normal" }], createdAt: now - 800_000 },
          ...Array.from({ length: 25 }, (_, k) => ({
            openingId: `o-p-${k}`,
            packId: "relic",
            cost: 10,
            cards: [{ id: "022", variant: "normal" }],
            createdAt: now - 700_000 + k * 1000,
          })),
        ],
        idempotency: {},
        createdAt: now - 1_000_000,
        updatedAt: now,
      },
    },
  });

  const sourceApi = createLocalGameApi({ store: seededStore, now: () => now, random: () => 0.4 });
  const exported = await sourceApi.exportMemoryCard();
  assert.ok(exported.memoryCode.startsWith("GI2-"));
  assert.ok(exported.memoryCode.length <= 3600, `expected compact GI2 code <= 3600 chars, got ${exported.memoryCode.length}`);
  assert.ok(exported.archive.card.startsWith("GIMC2Z."), "large archive should use compressed GIMC2Z sealing");

  // Also test wrapped/spaced paste resilience
  const wrappedCode = exported.memoryCode.replace(/(.{64})/g, "$1\n");
  const decoded = decodeMemoryCode(wrappedCode);
  assert.equal(decoded.format, "gi2");
  assert.equal(decoded.progress.fullProgress, true);
  assert.equal(decoded.summary.unlockedPacksCount, 8);
  assert.equal(decoded.summary.storyChapters, 7);
  assert.equal(decoded.summary.uniqueCards, 65); // 62 owned + 2 depleted permanent dex entries + 1 stereo-only (081)

  // Import GI2 code into a brand-new browser store and verify EVERY Book! subsystem survived!
  const targetStore = createMemorySnapshotStore();
  const targetApi = createLocalGameApi({ store: targetStore, now: () => now, random: () => 0.4 });
  await targetApi.importMemoryCard(wrappedCode);

  const restoredMe = await targetApi("auth/me");
  const restoredCol = await targetApi("collection");
  assert.equal(restoredMe.coins, 4_321);
  assert.equal(restoredMe.luck, 84);
  assert.equal(restoredMe.paidPacksCount, 25);
  assert.equal(restoredMe.pendingMilestones.some((m) => m.id === "milestone-passbook"), false, "claimed milestone-passbook must not be re-claimable");
  assert.deepEqual(restoredMe.bookState.islandPass, { name: "奇犽", portrait: "killua" });
  assert.equal(restoredMe.user.username, null);
  assert.equal(restoredMe.bookState.activePresetId, "preset_2");
  assert.equal(restoredMe.bookState.duelPresetId, "preset_3");
  assert.deepEqual(restoredMe.bookState.deck, ["022", "084", "098", "017"]);
  assert.equal(restoredMe.bookState.presets.preset_1.name, "主力产出");
  assert.equal(restoredMe.bookState.presets.preset_2.name, "对决编队");
  for (const pid of richBookState.unlockedPacks) {
    assert.ok(restoredMe.bookState.unlockedPacks.includes(pid), `missing unlocked pack ${pid}`);
  }
  assert.ok(restoredMe.bookState.unlockedPacks.includes("rare_ten"), "bestHarvest 720 auto-unlocks rare_ten on import");
  assert.deepEqual(restoredMe.bookState.freePacks, { relic: 4, rare: 2, full_art: 1, rare_ten: 1 });
  assert.deepEqual(restoredMe.bookState.eventGauge.completedMainStoryIds, richBookState.eventGauge.completedMainStoryIds);
  assert.equal(restoredMe.bookState.eventGauge.chapter7Journeys, 2);
  assert.equal(restoredMe.bookState.eventGauge.waitingSince, now - 500_000);
  assert.deepEqual(restoredMe.bookState.tradeShop, richBookState.tradeShop);
  assert.equal(restoredMe.bookState.islandMap.unlocked, true);
  assert.deepEqual(restoredMe.bookState.islandMap.unlockedSites, ["masadora_shop", "antokiba_rps", "soufrabi_dodgeball", "antokiba_trade"]);
  assert.deepEqual(restoredMe.bookState.islandMap.achievements, ["antokiba_rps_champion", "soufrabi_dodgeball_king"]);
  assert.equal(restoredMe.bookState.islandMap.rps.bestStreak, 7);
  assert.equal(restoredMe.bookState.islandMap.minigames.soufrabi_dodgeball.wins, 3);
  assert.deepEqual(restoredMe.bookState.gmUnlocked, ["-003", "-002"]);
  assert.deepEqual(restoredMe.bookState.seriesRewardsClaimed, ["protagonist-mainline", "finale-cards"]);
  assert.equal(restoredMe.bookState.blankMapProgress, 8);
  assert.equal(restoredMe.bookState.blankMapCompleted, true);
  assert.equal(restoredMe.bookState.villagerHealed, true);
  assert.equal(restoredMe.bookState.consumables["066"].repairLocked, true);
  assert.equal(restoredMe.bookState.widgets["007"].custom.pausedElapsedMs, 12_345_000);
  assert.equal(restoredMe.bookState.activeOverlays.length, 1);
  assert.equal(restoredMe.bookState.activeOverlays[0].targetCardId, "017");
  assert.equal(restoredMe.bookState.cardExp[COLLECTIBLE_IDS[5]], cardExp[COLLECTIBLE_IDS[5]] * 2, "the v3 snapshot restores its progress in v4 units");
  const restoredAffix6 = restoredMe.bookState.v5Affixes[COLLECTIBLE_IDS[6]];
  const expectedAffix6 = v5Affixes[COLLECTIBLE_IDS[6]];
  assert.deepEqual(restoredAffix6.equipped, expectedAffix6.equipped);
  assert.deepEqual(
    [...restoredAffix6.unlocked].sort((a, b) => a.id.localeCompare(b.id)),
    [...expectedAffix6.unlocked].sort((a, b) => a.id.localeCompare(b.id)),
  );
  assert.deepEqual(restoredMe.bookState.v5Affixes["022"], v5Affixes["022"]);
  assert.ok(restoredMe.bookState.catalogUnlocked.includes(depletedId));
  assert.ok(restoredMe.bookState.catalogAltUnlocked.includes(depletedAltId));
  assert.deepEqual(restoredMe.bookState.catalogStereoUnlocked, stereoIds);
  assert.equal(restoredMe.bookState.stats.widgetCoinsTotal, 22_000);
  assert.equal(restoredMe.bookState.betaMigration, null);
  assert.equal(restoredMe.legacyJoin?.grantCoins, 320);
  assert.equal(restoredCol.cards.length, Object.keys(collection).length);

  // Re-exporting from restored GI2 state keeps paidPacksCount intact
  const reExported = await targetApi.exportMemoryCard();
  assert.equal(decodeMemoryCode(reExported.memoryCode).progress.paidPacksCount, 25);

  // Single-character tamper in GI2 fails authentication
  const idx = 24;
  const tampered = exported.memoryCode.slice(0, idx) + (exported.memoryCode[idx] === "A" ? "B" : "A") + exported.memoryCode.slice(idx + 1);
  assert.throws(() => decodeMemoryCode(tampered), (err) => err.code === "MEMORY_CODE_TAMPERED");

  // Tampering compressed GIMC2Z archive also fails authentication
  const editedArchive = structuredClone(exported.archive);
  editedArchive.card = editedArchive.card.slice(0, 32) + (editedArchive.card[32] === "A" ? "B" : "A") + editedArchive.card.slice(33);
  assert.throws(() => parseSaveArchive(JSON.stringify(editedArchive)), (err) => err.code === "SAVE_ARCHIVE_TAMPERED");
});

test("Uncompressed legacy GIMC2. v2 archives and server snapshots with freePackUsed/seriesRewards round-trip losslessly", () => {
  const now = 1_750_000_000_000;
  const legacyUncompressedState = {
    version: 2,
    revision: 4,
    activeProfileId: "p-legacy-gimc2",
    profiles: {
      "p-legacy-gimc2": {
        id: "p-legacy-gimc2",
        kind: "guest",
        username: null,
        coins: 555,
        luck: 30,
        starterClaimed: true,
        collection: { "022|normal": 1 },
        bookState: { bookVersion: 2, deck: ["022"], unlockedPacks: ["relic"] },
        openings: [],
      },
    },
  };
  const plainInner = {
    sourceMode: "local",
    exportedAt: new Date(now).toISOString(),
    edition: 2,
    summary: summarizeLocalState(legacyUncompressedState),
    payload: { snapshotType: "local-v2", state: legacyUncompressedState },
  };
  const legacyGimc2 = {
    format: "greed-island-memory-card",
    schemaVersion: 2,
    label: "GREED ISLAND · MEMORY CARD",
    card: "GIMC2." + sealText(JSON.stringify(plainInner), "GI-SAVE-ARCHIVE-V2"),
  };
  const parsedLegacy = parseSaveArchive(JSON.stringify(legacyGimc2));
  assert.equal(parsedLegacy.edition, 2);
  assert.equal(parsedLegacy.summary.coins, 555);

  // Server snapshot preserves freePackUsed, bonusDraws, seriesCompletionRewards, and paidPacksCountOffset
  const srvArchive = createSaveArchiveFromServerSnapshot({
    session: {
      user: { id: "u-srv-2", kind: "account", username: "Kurapika" },
      coins: 1200,
      luck: 40,
      starterClaimed: true,
      paidPacksCount: 42,
      bookState: { bookVersion: 2, deck: ["022"], unlockedPacks: ["relic", "spell"] },
      serverTime: new Date(now).toISOString(),
    },
    collection: [{ cardId: "022", variant: "normal", copies: 2 }],
    history: [
      {
        openingId: "op-free-1",
        pack: { id: "relic", cost: 0 },
        cost: 0,
        freePackUsed: true,
        cards: [
          { id: "022", variant: "normal" },
          { id: "013", variant: "normal", extra: true, extraSource: "叠张" },
          { id: "003", variant: "alt", bonusFrom: "007" },
        ],
        seriesCompletionRewards: [
          { seriesId: "s1", seriesName: "测试系列", total: 3, memberIds: ["022"], cardId: "017", variant: "alt", isNewAlt: true },
        ],
        createdAt: new Date(now).toISOString(),
      },
    ],
  });
  const parsedSrv = parseSaveArchive(JSON.stringify(srvArchive));
  const srvProfile = parsedSrv.state.profiles[parsedSrv.state.activeProfileId];
  assert.equal(srvProfile.paidPacksCountOffset, 42);
  assert.equal(srvProfile.openings[0].freePackUsed, true);
  assert.equal(srvProfile.openings[0].bonusDraws.length, 1);
  assert.equal(srvProfile.openings[0].bonusDraws[0].bonusFrom, "007");
  assert.equal(srvProfile.openings[0].seriesCompletionRewards[0].cardId, "017");

  // Full GI2 code built from server snapshot keeps bookState too
  const srvCode = buildMemoryCodeFromServerSnapshot({
    session: {
      user: { id: "u-srv-2", kind: "account", username: "Kurapika" },
      coins: 1200,
      luck: 40,
      starterClaimed: true,
      paidPacksCount: 42,
      bookState: { bookVersion: 2, deck: ["022"], unlockedPacks: ["relic", "spell"], gmUnlocked: ["-003"] },
    },
    collection: [{ cardId: "022", variant: "normal", copies: 2 }],
  });
  assert.ok(srvCode.startsWith("GI2-"));
  const decSrvCode = decodeMemoryCode(srvCode);
  assert.equal(decSrvCode.progress.fullProgress, true);
  assert.equal(decSrvCode.progress.paidPacksCount, 42);
  assert.deepEqual(decSrvCode.progress.bookState.gmUnlocked, ["-003"]);
  assert.deepEqual(decSrvCode.progress.bookState.unlockedPacks, ["relic", "spell"]);
});

test("GI2 full-progress code at 166/166 maxed stays compact under 3800 chars", () => {
  const fullCollection = {};
  const cardExp = {};
  const v5Affixes = {};
  for (let i = 0; i < COLLECTIBLE_IDS.length; i += 1) {
    const id = COLLECTIBLE_IDS[i];
    fullCollection[`${id}|normal`] = (i % 5) + 1;
    fullCollection[`${id}|alt`] = (i % 2) + 1;
    cardExp[id] = 15;
    v5Affixes[id] = {
      unlocked: [{ id: "expand", rank: "SS" }, { id: "amplify", rank: "S" }],
      equipped: ["expand", "amplify"],
    };
  }
  const code = encodeFullMemoryCode({
    coins: 999_999,
    luck: 100,
    starterClaimed: true,
    starterWelcomeGranted: true,
    paidPacksCount: 800,
    claimedMilestones: ["milestone_10", "milestone_20"],
    collection: fullCollection,
    bookState: {
      bookVersion: 2,
      rulesVersion: 4,
      schemaVersion: 6,
      growthVersion: 3,
      islandPass: { name: "满图鉴猎人", portrait: "gon" },
      activePresetId: "A",
      presets: {
        A: { id: "A", name: "主力", deck: COLLECTIBLE_IDS.slice(0, 12) },
        B: { id: "B", name: "对决", deck: COLLECTIBLE_IDS.slice(12, 20) },
        C: { id: "C", name: "成长", deck: COLLECTIBLE_IDS.slice(20, 28) },
      },
      deck: COLLECTIBLE_IDS.slice(0, 12),
      cardExp,
      v5Affixes,
      unlockedPacks: ["relic", "spell", "dorias", "pure_slot", "rare", "slot_trio", "full_art", "stereo_art"],
      freePacks: { relic: 10, rare: 5, full_art: 2 },
      eventGauge: { current: 100, max: 100, completedMainStoryIds: ["story_1", "story_2", "story_3", "story_4", "story_5", "story_6", "story_7"] },
      islandMap: { unlocked: true, clearedSites: ["antokiba", "masadora", "soufrabi"], achievements: ["rps_champ", "dodgeball_clear"] },
      gmUnlocked: ["-003", "-002", "-001", "-000"],
      stats: { harvests: 500, harvestCoinsTotal: 100_000, widgetActions: 600, widgetCoinsTotal: 120_000, packSpend: 90_000, eventsDone: 100 },
    },
  });
  assert.ok(code.startsWith("GI2-"));
  assert.ok(code.length <= 3800, `expected 166/166 max GI2 code <= 3800 chars, got ${code.length}`);
  const decoded = decodeMemoryCode(code);
  assert.equal(decoded.summary.uniqueCards, 166);
  assert.equal(decoded.summary.altCards, 166);
  assert.equal(decoded.progress.bookState.gmUnlocked.length, 4);
  assert.equal(decoded.progress.bookState.cardExp[COLLECTIBLE_IDS[165]], 15);
  assert.deepEqual(decoded.progress.bookState.v5Affixes[COLLECTIBLE_IDS[165]].equipped, ["expand", "amplify"]);
});

test("GI2 v4 archive round-trips the expanded 017 seven-tier maximum", () => {
  const code = encodeFullMemoryCode({
    coins: 0,
    luck: 0,
    collection: { "017|normal": 1 },
    bookState: {
      schemaVersion: 6,
      growthVersion: 4,
      deck: ["017"],
      cardExp: { "017": 88 },
    },
  });
  const decoded = decodeMemoryCode(code);
  assert.equal(decoded.progress.bookState.growthVersion, 4);
  assert.equal(decoded.progress.bookState.cardExp["017"], 88);
});

test("GI2 subVersion 6 keeps its historical XP predictor and ceilings", () => {
  const code = encodeFullMemoryCode({
    collection: { "017|normal": 1, "022|normal": 2, "022|alt": 1 },
    bookState: {
      schemaVersion: 6,
      growthVersion: 3,
      deck: ["017", "022"],
      cardExp: { "017": 12, "022": 9 },
    },
  }, { subVersion: 6 });
  const decoded = decodeMemoryCode(code);
  assert.equal(decoded.progress.subVersion, 6);
  assert.equal(decoded.progress.bookState.growthVersion, 3);
  assert.deepEqual(decoded.progress.bookState.cardExp, { "022": 9, "017": 12 });
});

test("older Book! archives keep all permanent finishes with zero physical copies", async () => {
  const store = createMemorySnapshotStore();
  const source = createLocalGameApi({ store, legacyStore: createMemorySnapshotStore() });
  const { user } = await source("auth/guest", { method: "POST" });
  const state = await store.get();
  const profile = state.profiles[user.id];
  profile.collection = {};
  profile.bookState = {
    bookVersion: 1,
    catalogUnlocked: ["bogus"],
    catalogAltUnlocked: [...COLLECTIBLE_IDS, "bogus", "022"],
    catalogStereoUnlocked: [...REGISTERED_STEREO_CARD_IDS, "1001", "bogus"],
  };
  const target = createLocalGameApi({ store: createMemorySnapshotStore(), legacyStore: createMemorySnapshotStore() });
  await target.importMemoryCard(JSON.stringify(createSaveArchiveFromLocalState(state)));
  const { bookState } = await target("auth/me");
  assert.deepEqual(new Set(bookState.catalogUnlocked), new Set(COLLECTIBLE_IDS));
  assert.deepEqual(new Set(bookState.catalogAltUnlocked), new Set(COLLECTIBLE_IDS));
  assert.deepEqual(new Set(bookState.catalogStereoUnlocked), new Set(REGISTERED_STEREO_CARD_IDS));
  assert.equal((await target("collection")).cards.length, 0);
  assert.equal(bookState.betaMigration, null);
});
