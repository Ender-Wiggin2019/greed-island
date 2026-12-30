/* Automated CI Gates for Greed Island Memory Code Codec (subVersion = 7):
 *   Gate 1: Frozen v2 dictionary immutability lock (prevents reordering/breaking old saves).
 *   Gate 2: Live domain schema coverage audit (catches any newly added card/widget/trial/
 *           story/site/pack/affix/series/notice/bookState key immediately in CI!).
 *   Gate 3: rANS & hypergeometric bitmap mathematical lossless fuzzing + corruption guards.
 *   Gate 4: Live game playthrough zero-overflow & exact millisecond-lossless round-trip.
 *   Gate 5: Future unknown feature forward-lossless guarantee via residual overflow patch.
 *   Gate 6: Backward compatibility with legacy GI2 subVersion=1 and GI1 codes,
 *           plus the v6 -> v7 upgrade path.
 *   Gate 7: Compression size budget regression guard across starter/mid/endgame saves.
 */

import test from "node:test";
import assert from "node:assert/strict";
import bundledCards from "../../data/cards.json" with { type: "json" };
import { createEmptyBookState, isGameDeckCard, PLAY_GUIDE_STEPS } from "../book-engine.js";
import { prepareBookState } from "../adventure-actions.js";
import { PORTRAIT_IDS } from "../island-pass.js";
import { MILESTONE_PACKS } from "../game-rules.js";
import { ALL_LADDER_PACKS } from "../pack-ladder.js";
import { CARD_GROWTH_SPECS } from "../cards/core/growth-curves.ts";
import { SUB_AFFIX_IDS, SUB_AFFIX_RANKS } from "../domain/sub-affixes.ts";
import { DESIGNATED_CARD_TRIALS } from "../domain/designated-trials.ts";
import { ISLAND_MAP_ACHIEVEMENTS, ISLAND_MAP_SITES } from "../domain/island-map.ts";
import { MAIN_STORY_EVENTS } from "../domain/event-engine.ts";
import { CONSUMABLE_SPECS } from "../domain/consumables.ts";
import { EGG_WIDGET_IDS, WIDGET_MANIFESTS } from "../domain/widgets-engine.ts";
import { GM_EASTER_EGG_SPECS } from "../domain/gm-eggs.ts";
import { CARD_ADJUSTMENT_RELEASES } from "../card-adjustments.js";
import { PARALLAX_CARD_BY_ID } from "../utils/parallax-cards.ts";
import { STORY_COLLECTION_IDS } from "../utils/story-collections.js";
import { NPCS } from "../spell-engine.js";
import { TRADE_ITEMS } from "../domain/trade-shop.js";
import {
  compressAuxJson,
  createRansModel,
  decompressAuxJson,
  RansCodecError,
  RansDecoder,
  RansEncoder,
} from "./compact-rans.js";
import {
  auditDomainSchemaCoverage,
  CODEC_SCHEMA_V2,
  CODEC_SCHEMA_V3,
  CODEC_SCHEMA_V4,
  CODEC_SCHEMA_V5,
  CODEC_SCHEMA_V6,
  CODEC_SCHEMA_V7,
  computeSchemaFingerprint,
  FROZEN_SCHEMA_V2_SHA256,
  FROZEN_SCHEMA_V3_SHA256,
  FROZEN_SCHEMA_V4_SHA256,
  FROZEN_SCHEMA_V5_SHA256,
} from "./memory-code-schema.js";
import { applyResidualPatch, computeResidualPatch } from "./memory-code-codec.js";
import { decodeMemoryCode, encodeFullMemoryCode } from "./memory-code.js";
import { createLocalGameApi } from "./local-game-api.js";
import { createMemorySnapshotStore } from "./index.js";

function mulberry32(seed) {
  return () => {
    seed = (seed + 0x6d2b79f5) >>> 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// These cards are fixed-effect in the live v4 growth table, but old saves can
// still carry their former level EXP.  The codec must retain the historical
// storage range instead of treating the live maxExp=0 as a serialization cap.
const HISTORICAL_FIXED_CARD_EXP_CAPS = Object.freeze({
  "012": 64,
  "014": 48,
  "015": 64,
});

test("[Gate 1] Frozen CODEC_SCHEMA_V2 & CODEC_SCHEMA_V3 dictionary tables remain immutable (never reordered or mutated)", () => {
  const actualV2 = computeSchemaFingerprint(CODEC_SCHEMA_V2);
  assert.equal(
    actualV2,
    FROZEN_SCHEMA_V2_SHA256,
    "CODEC_SCHEMA_V2 tables were mutated! NEVER edit existing v2 dictionary entries (this breaks old player memory codes).",
  );
  const actualV3 = computeSchemaFingerprint(CODEC_SCHEMA_V3);
  assert.equal(
    actualV3,
    FROZEN_SCHEMA_V3_SHA256,
    "CODEC_SCHEMA_V3 tables were mutated! NEVER edit existing v3 dictionary entries (this breaks old player memory codes). Create CODEC_SCHEMA_V4 (subVersion=4) with appended entries instead.",
  );
  const actualV4 = computeSchemaFingerprint(CODEC_SCHEMA_V4);
  assert.equal(
    actualV4,
    FROZEN_SCHEMA_V4_SHA256,
    "CODEC_SCHEMA_V4 tables were mutated! NEVER edit existing v4 dictionary entries (this breaks old player memory codes). Create CODEC_SCHEMA_V5 (subVersion=5) with appended entries instead.",
  );
  const actualV5 = computeSchemaFingerprint(CODEC_SCHEMA_V5);
  assert.equal(
    actualV5,
    FROZEN_SCHEMA_V5_SHA256,
    "CODEC_SCHEMA_V5 tables were mutated! NEVER edit existing v5 dictionary entries (this breaks old player memory codes). Create CODEC_SCHEMA_V6 (subVersion=6) with appended entries instead.",
  );
  // V6 is the byte-compatible archive format for old Book! saves; V7 only
  // appends the doubled experience ceilings and 017 ladder.
  assert.equal(
    computeSchemaFingerprint(CODEC_SCHEMA_V6),
    "af24e2cbe014ab3aa8c6f384f4066cc432115edf97512426ab3b9d59bc9d6f9b",
    "CODEC_SCHEMA_V6 tables changed; old GI2 v6 archives must remain decodable.",
  );
  assert.equal(
    computeSchemaFingerprint(CODEC_SCHEMA_V7),
    "d77a2a963905feb736a91cac1d5c8279775a74fa0c4016792ede04131e43de75",
    "CODEC_SCHEMA_V7 tables changed; update the schema only with an explicit compatibility review.",
  );
});

test("[Gate 2] Live game domain registries and runtime bookState keys are 100% covered by codec schema", () => {
  const collectible = bundledCards.filter((c) => c && c.type !== "gm");
  const collectibleIds = collectible.map((c) => String(c.id));
  const growableIds = [];
  const growableMaxExp = {};
  for (const spec of Object.values(CARD_GROWTH_SPECS)) {
    growableIds.push(spec.id);
    growableMaxExp[spec.id] = HISTORICAL_FIXED_CARD_EXP_CAPS[spec.id] ?? spec.maxExp;
  }

  const catalogById = new Map(bundledCards.map((c) => [String(c.id), c]));
  const preparedSample = prepareBookState(createEmptyBookState(), {
    collection: { "022|normal": 1 },
    catalogById,
    paidPacksCount: 1,
    now: 1_750_000_000_000,
  }).bookState;

  const ownerReleases = CARD_ADJUSTMENT_RELEASES.filter((r) => r.kind === "card" && r.popupEligible !== false);
  const audit = auditDomainSchemaCoverage(
    {
      collectibleIds,
      growableIds,
      growableMaxExp,
      stereoIds: [...PARALLAX_CARD_BY_ID.keys()].filter((id) => collectibleIds.includes(id)),
      spellIds: collectible.filter((c) => c.type === "spell").map((c) => String(c.id)),
      widgetIds: Object.keys(WIDGET_MANIFESTS),
      consumableIds: Object.keys(CONSUMABLE_SPECS),
      trialIds: DESIGNATED_CARD_TRIALS.map((t) => t.id),
      storyIds: MAIN_STORY_EVENTS.map((e) => e.id),
      siteIds: ISLAND_MAP_SITES.map((s) => s.id),
      achievementIds: ISLAND_MAP_ACHIEVEMENTS.map((a) => a.id),
      packIds: ALL_LADDER_PACKS.map((p) => p.id),
      subAffixIds: [...SUB_AFFIX_IDS],
      subAffixRanks: [...SUB_AFFIX_RANKS],
      gmIds: Object.keys(GM_EASTER_EGG_SPECS),
      seriesIds: [...STORY_COLLECTION_IDS],
      milestoneIds: MILESTONE_PACKS.map((m) => m.id),
      npcIds: Object.keys(NPCS),
      eggIds: [...EGG_WIDGET_IDS],
      portraitIds: [...PORTRAIT_IDS],
      guideStepIds: PLAY_GUIDE_STEPS.map((s) => s.id),
      tradeItemIds: Object.keys(TRADE_ITEMS),
      ownerReleaseIds: ownerReleases.map((r) => r.id),
      bookStateKeys: [...new Set([...Object.keys(createEmptyBookState()), ...Object.keys(preparedSample)])],
    },
    CODEC_SCHEMA_V7,
  );

  assert.equal(
    audit.ok,
    true,
    `Live domain drifted from memory-code-schema.js! Unregistered entries detected:\n${JSON.stringify(audit.issues, null, 2)}\n` +
      "Note: runtime overflow still protects players against data loss, but add a new subVersion schema so memory codes stay compact.",
  );
  for (const [id, historicalMaxExp] of Object.entries(HISTORICAL_FIXED_CARD_EXP_CAPS)) {
    assert.equal(CARD_GROWTH_SPECS[id]?.maxExp, 0, `${id} must remain fixed in the live v4 growth table`);
    assert.equal(
      CODEC_SCHEMA_V7.GROWABLE_BY_ID.get(id)?.maxExp,
      historicalMaxExp,
      `${id} must retain its historical codec storage capacity`,
    );
  }
});

test("[Gate 2] Fixed-card historical EXP 012/014/015 survives a v7 codec round-trip", () => {
  const historicalExp = { "012": 64, "014": 48, "015": 64 };
  let diagnostics;
  const code = encodeFullMemoryCode(
    {
      collection: { "012|normal": 1, "014|normal": 2, "015|normal": 1 },
      bookState: {
        bookVersion: 2,
        rulesVersion: 4,
        schemaVersion: 6,
        growthVersion: 3,
        deck: ["012", "014", "015"],
        cardExp: historicalExp,
      },
    },
    { onDiagnostics: (d) => { diagnostics = d; } },
  );
  assert.equal(diagnostics.hasOverflow, false, "historical fixed-card EXP should fit native codec storage");
  const decoded = decodeMemoryCode(code);
  assert.equal(decoded.progress.subVersion, 7);
  assert.deepEqual(decoded.progress.bookState.cardExp, historicalExp);
});

test("[Gate 3] Pure-JS rANS & hypergeometric bitmaps round-trip losslessly across extreme values and reject corruption", () => {
  const rnd = mulberry32(999);
  const skew = createRansModel([1, 2, 5, 13, 80, 300, 1200]);

  const enc = new RansEncoder();
  // Extreme bit probabilities
  const bits = [
    [true, 1], [false, 1], [true, 4095], [false, 4095], [true, 2048], [false, 2048],
  ];
  for (const [b, p] of bits) enc.putBit(b, p);

  // Uniform values including > 256 non-power-of-two ranges
  const uniforms = [
    [0, 1], [0, 2], [1, 2], [0, 7], [6, 7], [0, 101], [100, 101],
    [0, 1000], [999, 1000], [512, 1000], [0, 20992], [20991, 20992],
  ];
  for (const [v, r] of uniforms) enc.putUniform(v, r);

  // Skewed symbols
  const syms = Array.from({ length: 80 }, () => Math.floor(rnd() * 7));
  for (const s of syms) enc.putSymbol(s, skew);

  // VarUInt up to 53-bit MAX_SAFE_INTEGER + signed ints
  const uints = [0, 1, 7, 8, 63, 64, 511, 10000, 1_000_000, 2 ** 31, 2 ** 32 + 7, Number.MAX_SAFE_INTEGER];
  for (const u of uints) enc.putVarUInt(u);
  const sints = [0, 1, -1, 127, -128, 999_999, -999_999];
  for (const s of sints) enc.putSignedInt(s);

  // Anchors & millisecond-exact relative timestamps (past, future, 1970, sub-ms, null, 0)
  const anchors = [0, 10_000_123, 1_750_000_123_456, 2_500_000_999_999];
  for (const a of anchors) enc.putAnchorMs(a);
  const baseA = 1_750_000_123_456;
  const relTs = [
    [null, true], [0, true], [baseA, true], [baseA - 500_000, true],
    [baseA - 500_321, true], [baseA + 36_000_789, false], [10_000, true],
  ];
  for (const [ts, past] of relTs) enc.putRelativeTimestamp(ts, baseA, { nullable: true, preferPast: past });

  // Dates (normal, leap year, pre-2025, empty, custom non-YMD)
  const dates = [null, "2025-01-01", "2024-02-29", "2026-12-18", "2035-07-04", "custom-day"];
  for (const d of dates) enc.putYmdDate(d);

  // Strings (empty, ASCII, CJK, Japanese kana, emoji surrogate pairs)
  const strings = ["", "Killua-99", "奇犽·揍敌客", "ハンター×ハンター", "🌟贪婪之岛2.0🎴"];
  for (const str of strings) enc.putString(str);

  // Hypergeometric bitmaps across ALL sparsity regimes
  const sets = [
    [[], 166],
    [[0], 166],
    [[165], 166],
    [[3, 22, 84, 120, 165], 166],
    [Array.from({ length: 83 }, (_, i) => i * 2), 166],
    [Array.from({ length: 165 }, (_, i) => i), 166],
    [Array.from({ length: 166 }, (_, i) => i), 166],
  ];
  for (const [s, n] of sets) enc.putIndexSet(s, n);

  const bytes = enc.finish();
  const dec = new RansDecoder(bytes);

  for (const [b, p] of bits) assert.equal(dec.getBit(p), b);
  for (const [v, r] of uniforms) assert.equal(dec.getUniform(r), v);
  for (const s of syms) assert.equal(dec.getSymbol(skew), s);
  for (const u of uints) assert.equal(dec.getVarUInt(), u);
  for (const s of sints) assert.equal(dec.getSignedInt(), s);
  for (const a of anchors) assert.equal(dec.getAnchorMs(), a);
  for (const [ts, past] of relTs) {
    assert.equal(dec.getRelativeTimestamp(baseA, { nullable: true, preferPast: past }), ts);
  }
  for (const d of dates) assert.equal(dec.getYmdDate(), d);
  for (const str of strings) assert.equal(dec.getString(), str);
  for (const [s, n] of sets) assert.deepEqual(dec.getIndexSet(n), s);
  dec.assertFinished();

  // Trailing byte must fail exact EOF check
  const withExtra = new Uint8Array(bytes.length + 1);
  withExtra.set(bytes, 0);
  withExtra[bytes.length] = 0x42;
  assert.throws(() => {
    const d2 = new RansDecoder(withExtra);
    for (const [, p] of bits) d2.getBit(p);
    for (const [, r] of uniforms) d2.getUniform(r);
    for (let i = 0; i < syms.length; i += 1) d2.getSymbol(skew);
    for (let i = 0; i < uints.length; i += 1) d2.getVarUInt();
    for (let i = 0; i < sints.length; i += 1) d2.getSignedInt();
    for (let i = 0; i < anchors.length; i += 1) d2.getAnchorMs();
    for (const [, past] of relTs) d2.getRelativeTimestamp(baseA, { nullable: true, preferPast: past });
    for (let i = 0; i < dates.length; i += 1) d2.getYmdDate();
    for (let i = 0; i < strings.length; i += 1) d2.getString();
    for (const [, n] of sets) d2.getIndexSet(n);
    d2.assertFinished();
  }, (err) => err instanceof RansCodecError && err.code === "RANS_TRAILING");

  // Aux JSON blob round-trip + bomb limit
  const sampleObj = { a: "x".repeat(400), nested: { k: 123 } };
  const blob = compressAuxJson(sampleObj);
  assert.deepEqual(decompressAuxJson(blob), sampleObj);
  assert.throws(
    () => decompressAuxJson(blob, { maxBytes: 100 }),
    (err) => err instanceof RansCodecError && err.code === "RANS_CORRUPT",
  );
});

test("[Gate 4 & Gate 7] Live saves produce ZERO overflow, stay within strict length budgets, and round-trip millisecond-exact", async () => {
  const now = 1_750_000_123_456;

  // 1) Starter save
  const starterApi = createLocalGameApi({ store: createMemorySnapshotStore(), now: () => now, random: () => 0.3 });
  await starterApi("auth/guest", { method: "POST" });
  await starterApi("starter/open", { method: "POST" });
  const starterMe = await starterApi("auth/me");
  let starterDiag;
  const starterV2 = encodeFullMemoryCode(
    {
      coins: starterMe.coins,
      luck: starterMe.luck,
      starterClaimed: starterMe.starterClaimed,
      collection: { "022|normal": 1 },
      bookState: starterMe.bookState,
    },
    { onDiagnostics: (d) => { starterDiag = d; } },
  );
  const starterV1 = encodeFullMemoryCode(
    {
      coins: starterMe.coins,
      luck: starterMe.luck,
      starterClaimed: starterMe.starterClaimed,
      collection: { "022|normal": 1 },
      bookState: starterMe.bookState,
    },
    { subVersion: 1 },
  );
  assert.equal(starterDiag.hasOverflow, false, `Starter save must not overflow: ${JSON.stringify(starterDiag)}`);
  assert.ok(starterV2.length <= 80, `Starter GI2 must stay <= 80 chars, got ${starterV2.length}`);
  assert.ok(starterV2.length < starterV1.length * 0.1, `Starter v2 (${starterV2.length}) should crush v1 (${starterV1.length})`);

  // 2) Full 166/166 realistic endgame with EVERY v7 subsystem + sub-second ms timestamps
  const S = CODEC_SCHEMA_V7;
  const rnd = mulberry32(303);
  const col = {};
  const exp = {};
  const aff = {};
  for (const id of S.COLLECTIBLE_IDS) {
    const n = rnd() < 0.25 ? 1 : rnd() < 0.50 ? 2 : rnd() < 0.75 ? 4 : rnd() < 0.90 ? 7 : 12;
    col[`${id}|normal`] = n;
    const hasAlt = rnd() < 0.55;
    if (hasAlt) col[`${id}|alt`] = rnd() < 0.72 ? 1 : rnd() < 0.92 ? 2 : 3;
    const g = S.GROWABLE_BY_ID.get(id);
    if (g) {
      let eVal = Math.min(g.maxExp, (n - 1) + (hasAlt ? 3 * col[`${id}|alt`] : 0));
      if (rnd() < 0.15) eVal = Math.min(g.maxExp, eVal + Math.floor(rnd() * 4) + 1);
      if (eVal > 0) exp[id] = eVal;
    }
    if (g && rnd() < 0.80) {
      const a1 = S.SUB_AFFIX_IDS[Math.floor(rnd() * 7)];
      const r1 = rnd() < 0.45 ? "A" : rnd() < 0.80 ? "S" : "SS";
      if (rnd() < 0.55) {
        const others = S.SUB_AFFIX_IDS.filter((x) => x !== a1);
        const a2 = others[Math.floor(rnd() * others.length)];
        const r2 = rnd() < 0.45 ? "A" : rnd() < 0.80 ? "S" : "SS";
        aff[id] = { unlocked: [{ id: a1, rank: r1 }, { id: a2, rank: r2 }], equipped: hasAlt ? [a1, a2] : [a1] };
      } else {
        aff[id] = { unlocked: [{ id: a1, rank: r1 }], equipped: [a1] };
      }
    }
  }
  const trials = {};
  for (const tid of S.TRIAL_IDS) {
    trials[tid] = { discoveredAt: now - 86_400_321, clearedStage: 3, lastFinishedAt: now - 3_600_789, plays: 5, wins: 3 };
  }
  const widgets = {};
  for (const wid of S.WIDGET_IDS.slice(0, 15)) {
    widgets[wid] = {
      cardId: wid,
      progress: 2,
      charges: 1,
      accrualAt: now - Math.floor(rnd() * 600_000),
      cooldownUntil: 0,
      lastTriggeredAt: now - 60_000,
      hatched: true,
      custom: { pausedElapsedMs: 12_345_678, isPaused: false },
    };
  }
  const consumables = {};
  for (const cid of S.CONSUMABLE_IDS) {
    consumables[cid] = { remaining: Math.max(0, CONSUMABLE_SPECS[cid].baseMax - 1), max: CONSUMABLE_SPECS[cid].baseMax, lockedByRepair: false };
  }
  const endgameBook = {
    bookVersion: 2,
    rulesVersion: 4,
    schemaVersion: 6,
    growthVersion: 4,
    rev: 512,
    islandPass: { name: "奇犽", portrait: "killua" },
    activePresetId: "preset_2",
    duelPresetId: "preset_3",
    presets: {
      preset_1: { id: "preset_1", name: "主力产出", deck: ["022", "013", "025", "003", "008", "046"] },
      preset_2: { id: "preset_2", name: "对决编队", deck: ["022", "084", "098", "017", "051", "095"] },
      preset_3: { id: "preset_3", name: "孵蛋组", deck: ["022", "007", "044", "037", "038"] },
    },
    deck: ["022", "084", "098", "017", "051", "095"],
    cardExp: exp,
    v5Affixes: aff,
    widgets,
    consumables,
    activeOverlays: [
      { id: "sl-1", cardId: "066", kind: "slim_zero_page", label: "瘦身减页", detail: "永久少占1页", accent: "leaf", targetCardId: "017", presetId: "preset_2", expiresAt: null },
    ],
    eventGauge: {
      current: 70, max: 100, overflowStored: 1, maxOverflow: 2, ready: false, lockedNextType: "story",
      nextMainStoryId: null, completedMainStoryIds: [...S.STORY_IDS], spotlightActive: false,
      chapter7Journeys: 3, waitingSince: now - 500_111,
    },
    firstSpellPackOpened: true,
    firstSpellDuelCompleted: true,
    unlockedPacks: [...S.PACK_IDS],
    freePacks: { relic: 4, rare: 2, full_art: 1 },
    severed: ["012", "018"],
    spellsUsed: { "1001": 5, "1008": 3, "1018": 2, "1025": 4 },
    wishesUsed: 2,
    catalogStereoUnlocked: [...S.STEREO_IDS].slice(0, 40),
    seriesRewardsClaimed: [...S.SERIES_IDS].slice(0, 16),
    cushionTargetId: "049",
    altMeter: { value: 64, max: 100, lastAccrualAt: now - 10_222 },
    sleepClock: { lastActionAt: now - 5_333, lastClaimDay: "2026-12-16", claimableCoins: 0 },
    storyPackCounter: 30,
    blankMapProgress: 8,
    blankMapCompleted: true,
    villagerHealed: true,
    discoveredEggs: [...S.EGG_IDS].slice(0, 8),
    knownOpponents: [...S.NPC_IDS].slice(0, 6),
    gmUnlocked: [...S.GM_IDS],
    gmExcludedIds: ["pickpocket"],
    tradeShop: {
      day: "2026-12-16", revision: 6, priceVersion: 2, stock: { S01: 1, S02: 1, S03: 1 }, heavenEquipped: true,
      offers: [
        { cardId: "003", variant: "normal", price: 1400, sold: true },
        { cardId: "004", variant: "alt", price: 4300, sold: false },
        { cardId: "010", variant: "normal", price: 1400, sold: false },
      ],
    },
    islandMap: {
      unlocked: true, unlockedAt: now - 86_400_555, gateVersion: 2,
      unlockedSites: ["masadora_shop", "antokiba_rps", "soufrabi_dodgeball", "dorias_casino", "limeiro_quiz", "antokiba_trade"],
      achievements: [...S.ACHIEVEMENT_IDS],
      rps: { championships: 3, clearedStage: 3, roundsWon: 24, matchesPlayed: 7, currentStreak: 3, bestStreak: 8, activeMatch: null },
      minigames: {
        soufrabi_dodgeball: { wins: 3, plays: 4, clearedStage: 3, activeMatch: null },
        dorias_casino: { wins: 2, plays: 3, clearedStage: 1, activeMatch: null },
        limeiro_quiz: { wins: 2, plays: 2, clearedStage: 1, activeMatch: null },
      },
    },
    designatedTrials: {
      discovered: [...S.TRIAL_IDS], completed: [...S.TRIAL_IDS], records: trials,
      lastTriggeredAtEvents: 38, pendingTrialId: null, pendingFromJourney: false, pendingStage: 1, activeAttempt: null,
    },
    stats: {
      harvests: 95, harvestCoinsTotal: 15000, bestHarvest: 720, lastHarvest: 260,
      widgetActions: 140, widgetCoinsTotal: 22000, packCoinsSpent: 14500,
      eventsDone: 38, battlesWon: 16, spellsCast: 15, newCards: 166,
    },
    economy: { availableCents: 12000, rubySpend: 500, stamps: 4 },
  };

  const store = createMemorySnapshotStore({
    version: 2,
    revision: 12,
    activeProfileId: "p-endgame",
    profiles: {
      "p-endgame": {
        id: "p-endgame",
        kind: "guest",
        username: null,
        coins: 12345,
        luck: 84,
        coinAccrualAt: now - 300_444,
        diceAccrualAt: now - 60_555,
        starterClaimed: true,
        starterWelcomeGranted: true,
        collection: col,
        bookState: endgameBook,
        legacyJoin: { grantCoins: 500, joinedAt: now - 999_888 },
        openings: [],
        idempotency: {},
        createdAt: now - 1_000_000,
        updatedAt: now,
      },
    },
  });
  const api = createLocalGameApi({ store, now: () => now, random: () => 0.4 });
  const me = await api("auth/me");
  let endDiag;
  const endV2 = encodeFullMemoryCode(
    {
      coins: me.coins,
      luck: me.luck,
      starterClaimed: me.starterClaimed,
      coinAccrualAt: now - 300_444,
      diceAccrualAt: now - 60_555,
      paidPacksCount: 420,
      claimedMilestones: ["milestone-passbook", "milestone-dice"],
      collection: col,
      bookState: me.bookState,
      legacyJoin: { grantCoins: 500, joinedAt: now - 999_888 },
    },
    { onDiagnostics: (d) => { endDiag = d; } },
  );
  const endV1 = encodeFullMemoryCode(
    {
      coins: me.coins,
      luck: me.luck,
      starterClaimed: me.starterClaimed,
      coinAccrualAt: now - 300_444,
      diceAccrualAt: now - 60_555,
      paidPacksCount: 420,
      claimedMilestones: ["milestone-passbook", "milestone-dice"],
      collection: col,
      bookState: me.bookState,
      legacyJoin: { grantCoins: 500, joinedAt: now - 999_888 },
    },
    { subVersion: 1 },
  );

  assert.equal(endDiag.hasOverflow, false, `Full live endgame save must produce 0 overflow, got: ${JSON.stringify(endDiag)}`);
  // V7 carries the expanded experience ceilings, so its fixed endgame budget
  // is 100 chars above the historical V6 gate while remaining far below the
  // JSON/legacy format.
  assert.ok(endV2.length <= 1150, `Endgame 166/166 GI2 v7 must stay <= 1150 chars, got ${endV2.length}`);
  assert.ok(endV2.length < endV1.length * 0.25, `Endgame v2 (${endV2.length}) should shrink >75% vs v1 (${endV1.length})`);

  // Millisecond-exact lossless round-trip verification!
  const decoded = decodeMemoryCode(endV2);
  assert.equal(decoded.progress.subVersion, 7);
  assert.equal(decoded.progress.coinAccrualAt, now - 300_444);
  assert.equal(decoded.progress.diceAccrualAt, now - 60_555);
  assert.equal(decoded.progress.legacyJoin.joinedAt, now - 999_888);
  assert.equal(decoded.progress.bookState.eventGauge.waitingSince, now - 500_111);
  assert.equal(decoded.progress.bookState.islandMap.unlockedAt, now - 86_400_555);
  assert.equal(decoded.progress.bookState.designatedTrials.records.trial_046_gold_dust.discoveredAt, now - 86_400_321);
  assert.equal(decoded.progress.bookState.designatedTrials.records.trial_046_gold_dust.lastFinishedAt, now - 3_600_789);
  assert.equal(decoded.progress.bookState.widgets["102"].custom.pausedElapsedMs, 12_345_678);
  assert.equal(decoded.progress.bookState.altMeter.lastAccrualAt, now - 10_222);
  assert.equal(decoded.progress.bookState.sleepClock.lastActionAt, now - 5_333);
  assert.deepEqual(decoded.progress.collection, col);
  assert.deepEqual(decoded.progress.bookState.cardExp, me.bookState.cardExp);
  assert.deepEqual(decoded.progress.bookState.tradeShop, me.bookState.tradeShop);
  assert.deepEqual(decoded.progress.bookState.presets, me.bookState.presets);
  assert.deepEqual(decoded.progress.bookState.cardAdjustmentNotices, me.bookState.cardAdjustmentNotices);
  assert.deepEqual(decoded.progress.bookState.vaults, me.bookState.vaults);
});

test("[Gate 5] Future unknown features (new top-level keys, nested fields, unknown enums, live battles) survive 100% losslessly via residual overflow", () => {
  const now = 1_760_000_987_654;
  const futureBookState = {
    bookVersion: 2,
    rulesVersion: 4,
    schemaVersion: 7,
    growthVersion: 3,
    rev: 77,
    islandPass: { name: "未来猎人", portrait: "bisky" },
    activePresetId: "preset_1",
    presets: {
      preset_1: { id: "preset_1", name: "配置 1", deck: ["022"], futureBadge: "gold" },
      preset_2: { id: "preset_2", name: "配置 2", deck: [] },
      preset_3: { id: "preset_3", name: "配置 3", deck: [] },
    },
    deck: ["022"],
    cardExp: { "022": 9, future_card_999: 4 },
    v5Affixes: {
      "022": {
        unlocked: [{ id: "expand", rank: "SS" }, { id: "future_warp", rank: "SSS" }],
        equipped: ["expand", "future_warp"],
      },
    },
    widgets: {
      "022": {
        cardId: "022", progress: 1, charges: 2, accrualAt: now - 5000, cooldownUntil: 0, lastTriggeredAt: 0, hatched: false,
        custom: { pausedElapsedMs: 1234, isPaused: false, futureAuraLevel: 7, futureTag: "nebula" },
      },
    },
    eventGauge: {
      current: 55, max: 100, overflowStored: 0, maxOverflow: 2, ready: false, lockedNextType: null,
      nextMainStoryId: "story_future_99", completedMainStoryIds: ["story_02_wilds_forest", "story_future_98"],
      spotlightActive: false, futureBranchFlag: true,
    },
    unlockedPacks: ["relic", "future_mythic_pack"],
    islandMap: {
      unlocked: true, unlockedAt: now - 10_000, gateVersion: 3,
      unlockedSites: ["masadora_shop", "antokiba_rps", "future_greed_castle"],
      achievements: ["antokiba_rps_champion", "future_castle_lord"],
      rps: {
        championships: 1, clearedStage: 1, roundsWon: 5, matchesPlayed: 1, currentStreak: 1, bestStreak: 5,
        activeMatch: { status: "active", stage: 2, round: 3, totalRounds: 7, drawsInRound: 1, lastPlayerHand: "rock", history: [], startedAt: now - 2000, finishedAt: null, rewardClaimed: null },
      },
      minigames: {},
      futureFishing: { level: 9, trophy: "king_koi" },
    },
    designatedTrials: {
      discovered: ["trial_046_gold_dust", "trial_future_castle"],
      completed: ["trial_046_gold_dust"],
      records: {
        trial_046_gold_dust: { discoveredAt: now - 50_000, clearedStage: 1, lastFinishedAt: now - 10_000, plays: 2, wins: 1 },
        trial_future_castle: { discoveredAt: now - 3_000, clearedStage: 0, lastFinishedAt: null, plays: 1, wins: 0, secretRank: "X" },
      },
      lastTriggeredAtEvents: 10, pendingTrialId: null, pendingFromJourney: false, pendingStage: 1, activeAttempt: null,
    },
    stats: { harvests: 10, futureRaids: 42 },
    activeTempBuffs: [{ id: "tb-1", cardId: "024", kind: "future_buff", label: "预知", detail: "d", accent: "sky", chargesLeft: 2 }],
    pendingEventPreview: { id: "ev-1", kind: "fortune", title: "福缘", hint: "h", rerolled: false, seed: 42 },
    // Brand-new top-level future v7 subsystem!
    futureGuildHall: { guildId: "greed-7", members: ["小杰", "奇犽"], treasury: 9999, upgraded: true },
  };

  let diag;
  const code = encodeFullMemoryCode(
    {
      coins: 888,
      luck: 50,
      starterClaimed: true,
      collection: { "022|normal": 2 },
      bookState: futureBookState,
      legacyJoin: { grantCoins: 300, joinedAt: now - 40_000, futureSource: "season-1" },
    },
    { onDiagnostics: (d) => { diag = d; } },
  );

  assert.equal(diag.hasOverflow, true, "Future unknown fields should engage the residual overflow safety net");
  const decoded = decodeMemoryCode(code);
  const b = decoded.progress.bookState;

  assert.deepEqual(b.futureGuildHall, futureBookState.futureGuildHall);
  assert.deepEqual(b.islandMap.futureFishing, futureBookState.islandMap.futureFishing);
  assert.deepEqual(b.islandMap.rps.activeMatch, futureBookState.islandMap.rps.activeMatch);
  assert.deepEqual(b.islandMap.unlockedSites, futureBookState.islandMap.unlockedSites);
  assert.deepEqual(b.islandMap.achievements, futureBookState.islandMap.achievements);
  assert.deepEqual(b.widgets["022"].custom, futureBookState.widgets["022"].custom);
  assert.equal(b.presets.preset_1.futureBadge, "gold");
  assert.deepEqual(b.v5Affixes["022"], futureBookState.v5Affixes["022"]);
  assert.equal(b.cardExp.future_card_999, 4);
  assert.equal(b.eventGauge.futureBranchFlag, true);
  assert.equal(b.eventGauge.nextMainStoryId, "story_future_99");
  assert.deepEqual(b.eventGauge.completedMainStoryIds, futureBookState.eventGauge.completedMainStoryIds);
  assert.deepEqual(b.unlockedPacks, futureBookState.unlockedPacks);
  assert.deepEqual(b.designatedTrials.records.trial_future_castle, futureBookState.designatedTrials.records.trial_future_castle);
  assert.equal(b.stats.futureRaids, 42);
  assert.deepEqual(b.activeTempBuffs, futureBookState.activeTempBuffs);
  assert.deepEqual(b.pendingEventPreview, futureBookState.pendingEventPreview);
  assert.deepEqual(decoded.progress.legacyJoin, { grantCoins: 300, joinedAt: now - 40_000, futureSource: "season-1" });

  // Residual patch unit check: deletion + type replacement
  const baseObj = { a: 1, b: { keep: 1, drop: 2 }, c: { nested: true } };
  const targetObj = { a: 1, b: { keep: 1, added: 3 }, c: "now-a-string" };
  const patch = computeResidualPatch(targetObj, baseObj, ".root");
  assert.deepEqual(applyResidualPatch(baseObj, patch), targetObj);
});

test("[Gate 6] Backward compatibility: frozen GI1/GI2 archives decode and re-export as latest subVersion=7", async () => {
  const now = 1_750_000_000_000;
  // Exact frozen golden strings generated by pre-upgrade HEAD (commit 80bd640):
  const FROZEN_GI1_ED1 = "GI1-ESKR-QaMC-GAmq-PMNn-E/Z1-v/JE-Xgg";
  const FROZEN_GI1_ED2 = "GI1-ESKg-Yp0D-GQ1N-jVqh-Czd3-YyKY-5A3M-/RS2-W2oB-BxQ";
  const FROZEN_GI2_SUBV1 =
    "GI2-M0RVZrBHSuKJ5ZJ1MK3OTQKkQO9ftOyWWFKheUlQyeft379PNmijKx1q338syEg6ZXHARl9gPxaAIq08ftQELUgqLMlnGAlidf6jyiiVrMQQaFJ0Ee1XxNIJSUa7zjQLC1xqrAh7vJq5zgrUoTmcjBZv4hFT8Rqd4924jXs57Hg90VU3l7BZGVSaWWBTslwZqZHIDcAsoiMnU8YpM7h/9WfACPcdAnigmw+dzXeKcA18Gld+QUgw8CkPC9SlEX9QHvAUyzFXU+PvuKdjGMp/SRSwxAJH5CX+qdZFIRdIR5/V6ldcHehjGhpRLfDCairXNWFl4ui+apr96d2rsBYZVV/hepfgl4v83PE/dRYpTkP6pxD2zxsSgnHuUOHZ0j/rE7UZvGNkmQ5vNp4Cm1zKGq/F2aIVhfhV9MLUln3nw/7a0S0E2UZEQDIYR9q83NNZ2OupP6oSdGwJZUgTGB9Cu8JZF1P+bxuEResIUrSrdyY47jrnRrfmig";

  // 1. Frozen first-edition GI1 (edition=1): decodes cleanly, blocked from v2 direct import, eligible for legacy/join
  const dEd1 = decodeMemoryCode(FROZEN_GI1_ED1);
  assert.equal(dEd1.format, "gi1");
  assert.equal(dEd1.progress.edition, 1);
  assert.equal(dEd1.progress.coins, 320);
  assert.equal(dEd1.progress.luck, 45);
  assert.deepEqual(dEd1.progress.collection, { "022|normal": 2, "002|alt": 1 });

  const legApi = createLocalGameApi({ store: createMemorySnapshotStore(), now: () => now, random: () => 0.4 });
  await legApi("auth/guest", { method: "POST" });
  await assert.rejects(() => legApi.importMemoryCard(FROZEN_GI1_ED1), (err) => err.code === "LEGACY_EDITION_SAVE");
  const joinRes = await legApi("legacy/join", { method: "POST", body: { payload: FROZEN_GI1_ED1 } });
  assert.ok(joinRes.grantCoins > 0);

  // 2. Frozen Book! GI1 (edition=2, with stereo & pass): imports cleanly and re-exports as latest GI2 subVersion=7
  const dEd2 = decodeMemoryCode(FROZEN_GI1_ED2);
  assert.equal(dEd2.format, "gi1");
  assert.equal(dEd2.progress.edition, 2);
  assert.equal(dEd2.progress.coins, 510);
  assert.deepEqual(dEd2.progress.islandPass, { name: "小杰", portrait: "gon" });
  assert.deepEqual(dEd2.progress.catalogStereoUnlocked, ["017"]);

  const ed2Api = createLocalGameApi({ store: createMemorySnapshotStore(), now: () => now, random: () => 0.4 });
  await ed2Api.importMemoryCard(FROZEN_GI1_ED2);
  const ed2ReExp = await ed2Api.exportMemoryCard();
  assert.equal(decodeMemoryCode(ed2ReExp.memoryCode).progress.subVersion, 7);

  // 3. Frozen legacy GI2 (subVersion=1): decodes, imports all Book! state, and re-exports far shorter in subVersion=7
  const dSubV1 = decodeMemoryCode(FROZEN_GI2_SUBV1);
  assert.equal(dSubV1.format, "gi2");
  assert.equal(dSubV1.progress.coins, 2500);
  assert.equal(dSubV1.progress.luck, 77);
  assert.equal(dSubV1.progress.paidPacksCount, 40);
  assert.deepEqual(dSubV1.progress.claimedMilestones, ["milestone-passbook"]);
  assert.equal(dSubV1.progress.coinAccrualAt, now - 120_000);
  assert.equal(dSubV1.progress.diceAccrualAt, now - 30_000);
  assert.deepEqual(dSubV1.progress.bookState.islandPass, { name: "奇犽", portrait: "killua" });
  assert.deepEqual(dSubV1.progress.bookState.deck, ["022", "017"]);
  assert.deepEqual(dSubV1.progress.bookState.cardExp, { "022": 6, "017": 12 });
  assert.deepEqual(dSubV1.progress.bookState.v5Affixes["017"].equipped, ["expand"]);
  assert.deepEqual(dSubV1.progress.bookState.unlockedPacks, ["relic", "spell", "dorias"]);
  assert.deepEqual(dSubV1.progress.bookState.freePacks, { relic: 2 });
  assert.deepEqual(dSubV1.progress.bookState.catalogStereoUnlocked, ["017", "083"]);
  assert.deepEqual(dSubV1.progress.bookState.gmUnlocked, ["-003"]);

  const subV1Api = createLocalGameApi({ store: createMemorySnapshotStore(), now: () => now, random: () => 0.4 });
  await subV1Api.importMemoryCard(FROZEN_GI2_SUBV1);
  const subV1Me = await subV1Api("auth/me");
  assert.equal(subV1Me.coins, 2500);
  assert.deepEqual(subV1Me.bookState.deck, ["022", "017"]);
  assert.equal(subV1Me.bookState.growthVersion, 4, "frozen GI2 v1 imports into the current v4 experience scale");
  assert.deepEqual(subV1Me.bookState.cardExp, { "017": 16, "022": 10 });
  assert.deepEqual(subV1Me.bookState.gmUnlocked, ["-003"]);
  assert.deepEqual(subV1Me.bookState.catalogStereoUnlocked, ["017", "083"]);

  const subV1ReExp = await subV1Api.exportMemoryCard();
  assert.equal(decodeMemoryCode(subV1ReExp.memoryCode).progress.subVersion, 7);
  assert.ok(
    subV1ReExp.memoryCode.length < FROZEN_GI2_SUBV1.length * 0.4,
    `Re-exported subVersion=7 (${subV1ReExp.memoryCode.length}) should crush frozen subVersion=1 (${FROZEN_GI2_SUBV1.length})`,
  );

  // 4. Direct subVersion=1 through subVersion=7 parity (plus rich nenArena & S03 zero-overflow!)
  const payload = {
    coins: 777,
    luck: 42,
    starterClaimed: true,
    paidPacksCount: 15,
    collection: { "022|normal": 3, "017|alt": 1 },
    bookState: {
      bookVersion: 2,
      rulesVersion: 4,
      schemaVersion: 6,
      growthVersion: 2,
      deck: ["022", "017"],
      cardExp: { "022": 4, "017": 6 },
      v5Affixes: { "017": { unlocked: [{ id: "expand", rank: "SS" }], equipped: ["expand"] } },
      unlockedPacks: ["relic", "spell"],
      gmUnlocked: ["-003"],
    },
  };
  const v1Code = encodeFullMemoryCode(payload, { subVersion: 1 });
  const v2Code = encodeFullMemoryCode(payload, { subVersion: 2 });
  const v3Code = encodeFullMemoryCode(payload, { subVersion: 3 });
  const v4Code = encodeFullMemoryCode(payload, { subVersion: 4 });
  const v5Code = encodeFullMemoryCode(payload, { subVersion: 5 });
  const v6Code = encodeFullMemoryCode(payload, { subVersion: 6 });
  const v7Code = encodeFullMemoryCode(payload);
  assert.ok(v2Code.length < v1Code.length);
  assert.ok(v3Code.length < v1Code.length);
  assert.ok(v4Code.length < v1Code.length);
  assert.ok(v5Code.length < v1Code.length);
  assert.ok(v6Code.length < v1Code.length);
  assert.ok(v7Code.length < v1Code.length);
  const d1 = decodeMemoryCode(v1Code);
  const d2 = decodeMemoryCode(v2Code);
  const d3 = decodeMemoryCode(v3Code);
  const d4 = decodeMemoryCode(v4Code);
  const d5 = decodeMemoryCode(v5Code);
  const d6 = decodeMemoryCode(v6Code);
  const d7 = decodeMemoryCode(v7Code);
  assert.equal(d2.progress.subVersion, 2);
  assert.equal(d3.progress.subVersion, 3);
  assert.equal(d4.progress.subVersion, 4);
  assert.equal(d5.progress.subVersion, 5);
  assert.equal(d6.progress.subVersion, 6);
  assert.equal(d7.progress.subVersion, 7);
  for (const dx of [d2, d3, d4, d5, d6, d7]) {
    assert.equal(d1.progress.coins, dx.progress.coins);
    assert.deepEqual(d1.progress.collection, dx.progress.collection);
    assert.deepEqual(d1.progress.bookState.cardExp, dx.progress.bookState.cardExp);
    assert.deepEqual(d1.progress.bookState.v5Affixes, dx.progress.bookState.v5Affixes);
    assert.deepEqual(d1.progress.bookState.unlockedPacks, dx.progress.bookState.unlockedPacks);
    assert.deepEqual(d1.progress.bookState.gmUnlocked, dx.progress.bookState.gmUnlocked);
  }

  // SubVersion=2/3/4/5/6 imports upgrade smoothly to subVersion=7 on re-export!
  const subV2Api = createLocalGameApi({ store: createMemorySnapshotStore(), now: () => now, random: () => 0.4 });
  await subV2Api.importMemoryCard(v2Code);
  const subV2ReExp = await subV2Api.exportMemoryCard();
  assert.equal(decodeMemoryCode(subV2ReExp.memoryCode).progress.subVersion, 7);

  // Rich Nen Arena + S03 + 673 + Phase B fields (10-digit coins, slimmingAppliedIds, endgame 10-pull packs, burst stats) round-trip with ZERO overflow!
  let nenDiag = null;
  const nenPayload = {
    ...payload,
    coins: 250_000_000,
    bookState: {
      ...payload.bookState,
      growthVersion: 3,
      unlockedPacks: ["relic", "spell", "rare_ten", "full_art_ten", "stereo_ten"],
      slimmingAppliedIds: ["022", "046", "062"],
      stats: {
        harvests: 0,
        harvestCoinsTotal: 0,
        bestHarvest: 0,
        lastHarvest: 0,
        widgetActions: 0,
        widgetCoinsTotal: 0,
        packCoinsSpent: 0,
        battlesWon: 0,
        eventsDone: 0,
        spellsCast: 0,
        newCards: 0,
        maxSingleHarvestCoins: 8400,
        maxCardMultX100: 8500,
      },
      widgets: {
        "673": {
          cardId: "673",
          charges: 2,
          progress: 0,
          accrualAt: now - 120_000,
          cooldownUntil: 0,
          lastTriggeredAt: 0,
          hatched: false,
          custom: {},
        },
      },
      tradeShop: {
        day: "2026-12-25",
        revision: 3,
        priceVersion: 2,
        offers: [],
        stock: { S03: 1 },
        heavenEquipped: false,
      },
      nenArena: {
        profile: {
          done: ["basics", "sight", "range", "arena", "razor"],
          seen: 3,
          wins: ["rookie", "hisoka", "genthru"],
          gear: "084",
          known: ["rookie", "pickpocket", "hisoka", "genthru", "chrollo"],
          invites: ["basics"],
          read: ["basics"],
          journey: true,
          firstDigit: 4,
          duelMedals: ["hisoka", "genthru"],
          finds: ["022", "084"],
          clean: ["basics", "hisoka", "razor"],
          rematches: { hisoka: { n: 2, pending: true, cards: ["084"] } },
          gmStolen: ["-003", "-000"],
          gmRepeats: 1,
        },
        match: null,
        duels: [
          { id: "rookie", mode: "clash", advantage: false },
          { id: "sub", mode: "magnet", advantage: true },
        ],
      },
    },
  };
  const nenV7Code = encodeFullMemoryCode(nenPayload, { onDiagnostics: (d) => { nenDiag = d; } });
  assert.equal(nenDiag.hasOverflow, false, `Rich V7 save must have 0 overflow: ${JSON.stringify(nenDiag)}`);
  const dNen = decodeMemoryCode(nenV7Code);
  assert.equal(dNen.progress.subVersion, 7);
  assert.equal(dNen.progress.coins, 250_000_000);
  assert.deepEqual(dNen.progress.bookState.slimmingAppliedIds, ["022", "046", "062"]);
  assert.deepEqual(dNen.progress.bookState.unlockedPacks, ["relic", "spell", "rare_ten", "full_art_ten", "stereo_ten"]);
  assert.equal(dNen.progress.bookState.stats.maxSingleHarvestCoins, 8400);
  assert.equal(dNen.progress.bookState.stats.maxCardMultX100, 8500);
  assert.deepEqual(dNen.progress.bookState.nenArena, nenPayload.bookState.nenArena);
  assert.deepEqual(dNen.progress.bookState.tradeShop, nenPayload.bookState.tradeShop);
  assert.deepEqual(dNen.progress.bookState.widgets["673"], nenPayload.bookState.widgets["673"]);
});
