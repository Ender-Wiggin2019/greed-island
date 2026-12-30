#!/usr/bin/env node
/* ============================================================================
 * GREED ISLAND v2 — General-Purpose Player Behavior & Pacing Benchmark
 *
 * Drives the REAL production rule engines (adventure-actions, pack-ladder,
 * game-rules, widgets-engine, book-pipeline, event-engine, spell-engine)
 * across realistic player archetypes, time horizons, and seeded Monte Carlo
 * runs so economy, unlock cadence, multi-card packs, Book! workbench impact,
 * and anti-softlock health can be evaluated objectively after any change.
 *
 * Usage:
 *   node tools/benchmark-sim.mjs [options]
 *   npm run benchmark -- --scenario early --seeds 40 --trace
 * ============================================================================ */

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { Worker, isMainThread, parentPort, workerData } from "node:worker_threads";

import rawCatalog from "../data/cards.json" with { type: "json" };
import {
  applyAdventureAction,
  applyCollectionDelta,
  applyDeckSave,
  collectionSets,
  noteRiskDiceRoll,
  prepareBookState,
  resolvePackOpen,
  settleOpenedPack,
} from "../src/adventure-actions.js";
import {
  DEFAULT_ALT_ART_PROBABILITY,
  PACK_CONFIG,
  RISK_DICE_CARD_ID,
  RISK_DICE_CHARGE,
  STARTER_PACK,
  STARTER_WELCOME_COINS,
  applyRiskDiceRoll,
  computeDiceConsume,
  computePendingMilestones,
  drawMilestonePack,
  drawStarterPack,
  endgamePackConfigs,
  findMilestonePack,
  packConfigs,
} from "../src/game-rules.js";
import { PACK_LADDER, PACK_LADDER_IDS, packPool } from "../src/pack-ladder.js";
import { evaluateBookPipeline } from "../src/domain/book-pipeline.ts";
import { computeCardLevelById, getCardGrowthSpec } from "../src/cards/core/growth-curves.ts";
import { countBattleSpells } from "../src/domain/duel-engine.ts";
import { MAIN_STORY_EVENTS } from "../src/domain/event-engine.ts";
import { evaluateActiveBuffs, evaluateWidgetViews } from "../src/domain/widgets-engine.ts";
import { deckPricing, effectiveRateForPack } from "../src/domain/pack-pricing.js";
import { basePagesFor, effectivePackCost, evaluateBookDeck, MAX_BOOK_CARDS, isGameDeckCard } from "../src/book-engine.js";

const CATALOG = rawCatalog.map((c) => ({ ...c, id: String(c.id) }));
const CATALOG_BY_ID = new Map(CATALOG.map((c) => [c.id, c]));
const MIN_MS = 60_000;
const RAIL_ORDER = [
  "stereo_art", "full_art",
  "stereo_ten", "full_art_ten", "rare_ten",
  "rare", "slot_trio", "pure_slot", "spell", "dorias", "relic",
];
const STARTER_PACK_COUNT = PACK_LADDER.filter((p) => p.starterUnlocked).length;
const TOTAL_PACK_COUNT = PACK_LADDER.length;
const UNLOCKABLE_PACK_IDS = PACK_LADDER.filter((p) => !p.starterUnlocked).map((p) => p.id);

const RANK_SCORE = { SS: 10, S: 8, A: 6, B: 4, C: 3, D: 2, E: 1, F: 1, G: 1, H: 1 };

// Safe auto-interactable widget cards (excludes manual-target forge/reroll drawers that need player picks)
const AUTO_WIDGET_IDS = new Set([
  "022", "046", "009", "006", "008", "069", "078", "089", "093", "673",
  "076", "098", "056", "027", "059", "060", "063", "023", "099", "004",
  "037", "038", "039", "040", "041", "042", "043", "044", "045",
]);

const DECK_PRIORITY = {
  treasury: [
    "022", "013", "025", "046", "009", "006", "008", "069", "093", "089",
    "078", "076", "098", "056", "099", "027", "059", "060", "063",
    "084", "011", "024", "101", "263", "004", "045", "040", "042",
  ],
  collector: [
    "022", "013", "025", "004", "077", "079", "046", "009", "093", "089",
    "098", "006", "008", "069", "027", "059", "060", "084", "011", "024",
    "101", "038", "042", "045", "076", "263", "063",
  ],
  casual: [
    "022", "013", "025", "046", "009", "069", "093", "089", "006", "098",
    "060", "063", "027", "084", "263",
  ],
};

/* ---------- Built-in Scenarios ---------- */

export const SCENARIOS = Object.freeze({
  burst: {
    id: "burst",
    name: "开局零等待爆发测试 (0m)",
    duration: 0,
    checkpoints: [0],
    seeds: 50,
  },
  early: {
    id: "early",
    name: "前期开荒节奏评估 (0–30m)",
    duration: 30,
    checkpoints: [0, 5, 10, 15, 20, 30],
    seeds: 30,
  },
  standard: {
    id: "standard",
    name: "标准全流程节奏基准 (0–120m)",
    duration: 120,
    checkpoints: [0, 5, 10, 20, 30, 60, 120],
    seeds: 20,
  },
  endgame: {
    id: "endgame",
    name: "长线养成与终局基准 (0–240m)",
    duration: 240,
    checkpoints: [0, 10, 30, 60, 120, 180, 240],
    seeds: 15,
  },
});

/* ---------- Built-in Player Archetypes ---------- */

export const ARCHETYPES = Object.freeze({
  shop_default: {
    id: "shop_default",
    label: "标准活跃玩家",
    description: "按商店首位推荐购包，积极照料 Book! 工作台与旅途对决（每 5 分钟巡检）",
    usesBook: true,
    usesDice: true,
    checkinEveryMin: 5,
    deckProfile: "treasury",
    buyPolicy: "shop_default",
    duelPolicy: "tactical",
    activeProgression: true,
  },
  casual: {
    id: "casual",
    label: "休闲挂机玩家",
    description: "开局玩 5 分钟后每 20 分钟回来收一次工作台、拆包与跑旅途，佛系编组",
    usesBook: true,
    usesDice: true,
    checkinEveryMin: 20,
    deckProfile: "casual",
    buyPolicy: "shop_default",
    duelPolicy: "tactical",
    activeProgression: false,
  },
  relic_grinder: {
    id: "relic_grinder",
    label: "基础包单抽流",
    description: "专注买 10 金币基础包（最大化开包次数与保底推进），正常使用工作台",
    usesBook: true,
    usesDice: true,
    checkinEveryMin: 5,
    deckProfile: "treasury",
    buyPolicy: "relic_only",
    duelPolicy: "tactical",
    activeProgression: true,
  },
  adventure_rusher: {
    id: "adventure_rusher",
    label: "多卡包连抽党",
    description: "基础包开荒解锁后只买 2–3 张多卡包（生态/奇运/指定三连），验证多卡包节奏",
    usesBook: true,
    usesDice: true,
    checkinEveryMin: 5,
    deckProfile: "treasury",
    buyPolicy: "multi_card",
    duelPolicy: "tactical",
    activeProgression: true,
  },
  hoarder_collector: {
    id: "hoarder_collector",
    label: "图鉴高阶收集党",
    description: "解锁高阶包后优先攒钱冲指定/稀有/三连/全幅包，主攻收集与异画养成",
    usesBook: true,
    usesDice: true,
    checkinEveryMin: 5,
    deckProfile: "collector",
    buyPolicy: "collector",
    duelPolicy: "tactical",
    activeProgression: true,
  },
  no_book_clicker: {
    id: "no_book_clicker",
    label: "纯抽卡不玩 Book!",
    description: "极端反例：领完初始包只点商店和旅途，从不把卡放进 Book! 或照料秘宝",
    usesBook: false,
    usesDice: false,
    checkinEveryMin: 5,
    deckProfile: "casual",
    buyPolicy: "shop_default",
    duelPolicy: "flee",
    activeProgression: false,
  },
});

export const ARCHETYPE_IDS = Object.freeze(Object.keys(ARCHETYPES));

/* ---------- Deterministic PRNG & Stats Helpers ---------- */

export function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function round2(n) {
  return Number((Number(n) || 0).toFixed(2));
}

function percentile(sorted, p) {
  if (!sorted.length) return null;
  const idx = Math.min(sorted.length - 1, Math.max(0, Math.floor((sorted.length - 1) * p)));
  return sorted[idx];
}

function summarizeNumbers(values) {
  const nums = values.filter((v) => typeof v === "number" && Number.isFinite(v)).sort((a, b) => a - b);
  if (!nums.length) return { mean: null, p10: null, p50: null, p90: null, min: null, max: null, rate: 0 };
  const mean = nums.reduce((a, b) => a + b, 0) / nums.length;
  return {
    mean: round2(mean),
    p10: round2(percentile(nums, 0.1)),
    p50: round2(percentile(nums, 0.5)),
    p90: round2(percentile(nums, 0.9)),
    min: round2(nums[0]),
    max: round2(nums[nums.length - 1]),
    rate: round2(nums.length / values.length),
  };
}

/* ---------- Bot Decision Policies ---------- */

function isCheckinMinute(archetype, minute) {
  if (minute === 0) return true;
  if (archetype.id === "casual") {
    return minute === 5 || minute % archetype.checkinEveryMin === 0;
  }
  return minute % archetype.checkinEveryMin === 0;
}

function buildRecommendedDeck({ bookState, owned, collectibleSize, alts, profileName, now }) {
  const priorities = DECK_PRIORITY[profileName] || DECK_PRIORITY.treasury;
  const ownedDeckCards = [];
  for (const id of owned) {
    if (isGameDeckCard(CATALOG_BY_ID.get(id))) ownedDeckCards.push(id);
  }
  const prioritySet = new Set(priorities);
  const ordered = [
    ...priorities.filter((id) => owned.has(id) && isGameDeckCard(CATALOG_BY_ID.get(id))),
    ...ownedDeckCards
      .filter((id) => !prioritySet.has(id))
      .sort((a, b) => (RANK_SCORE[CATALOG_BY_ID.get(b)?.rank] || 0) - (RANK_SCORE[CATALOG_BY_ID.get(a)?.rank] || 0)),
  ];

  const basePages = basePagesFor(owned.size);

  const chosen = [];
  for (const cid of ordered) {
    if (chosen.length >= MAX_BOOK_CARDS) break;
    const candidate = [...chosen, cid];
    const pipe = evaluateBookPipeline({
      deck: candidate,
      basePages,
      cardExp: bookState.cardExp,
      v5Affixes: bookState.v5Affixes,
      widgets: bookState.widgets,
      activeOverlays: bookState.activeOverlays,
      altCardIds: alts,
      cushionTargetId: bookState.cushionTargetId,
      now,
    });
    if (!(pipe.overCapacity ?? (pipe.usedPages > pipe.totalCapacity + 1e-6))) chosen.push(cid);
  }
  return chosen;
}

// Match the shop's affordability check. List prices would bias the simulation
// toward cheaper packs and change the number of duplicates a player gets.
function paidPackPrices({ bookState, packById, owned, alts, coins, luck, now }) {
  const allAlts = new Set([...alts, ...(bookState.catalogAltUnlocked || []), ...(bookState.catalogStereoUnlocked || [])]);
  const ctx = { now, ownedCardIds: owned, altCardIds: allAlts, walletCoins: coins };
  const deck = evaluateBookDeck({ bookState, catalogById: CATALOG_BY_ID, ...ctx });
  const buffs = evaluateActiveBuffs(bookState, { ...ctx, luck, basePages: deck.baseSlots });
  const pricing = deckPricing(deck, buffs);
  return (id) => {
    if (bookState.freePacks?.[id] > 0 && id !== "stereo_art") return 0;
    const rate = effectiveRateForPack(id, pricing.discountRate, pricing.streakDiscount, bookState.activeTempBuffs, now);
    return effectivePackCost(packById.get(id).cost, rate);
  };
}

function choosePaidPack({ policy, unlockedSet, priceOf, coins, battleSpellCount, owned }) {
  const canAfford = (id) => unlockedSet.has(id) && coins >= priceOf(id);

  if (policy === "relic_only") {
    return canAfford("relic") ? "relic" : null;
  }

  if (policy === "multi_card") {
    // Buy relic only until the first multi-card pack unlocks, then save/buy 2–3 card packs exclusively.
    const multiOrder = ["slot_trio", "dorias"];
    if (unlockedSet.has("spell") && battleSpellCount < 2 && canAfford("spell")) return "spell";
    const anyMultiUnlocked = multiOrder.some((id) => unlockedSet.has(id));
    if (!anyMultiUnlocked) {
      return canAfford("relic") ? "relic" : null;
    }
    for (const id of multiOrder) {
      if (canAfford(id)) return id;
    }
    return null;
  }

  if (policy === "collector") {
    if (unlockedSet.has("spell") && battleSpellCount < 2 && canAfford("spell")) return "spell";
    // If full_art is unlocked and we're close/rich, save for full_art occasionally
    if (canAfford("full_art")) return "full_art";
    // Save for rare / slot_trio / pure_slot once unlocked instead of draining on relic
    const preferred = ["rare", "slot_trio", "pure_slot", "dorias", "relic"];
    const topUnlockedGoal = preferred.find((id) => unlockedSet.has(id) && id !== "relic");
    if (topUnlockedGoal && !canAfford(topUnlockedGoal) && topUnlockedGoal !== "rare") {
      // Save up unless already far below goal and starter phase
      if (owned.size >= 15) return null;
    }
    for (const id of preferred) {
      if (canAfford(id)) return id;
    }
    return null;
  }

  // "shop_default": mirrors Pack.jsx rail order (rarest affordable pack first),
  // buying spell packs only when low on battle spells so coins aren't wasted on excess spells.
  for (const id of RAIL_ORDER) {
    if (!unlockedSet.has(id)) continue;
    if (id === "spell" && battleSpellCount >= 3) continue;
    if (canAfford(id)) return id;
  }
  return null;
}

function pickDuelAction(battle, collection, spellsUsed, ownedSet, policy) {
  if (policy === "flee") return { kind: "flee" };
  const avail = (id) => {
    const copies = Math.floor(Number(collection[`${id}|normal`] || 0)) + Math.floor(Number(collection[`${id}|alt`] || 0));
    const used = Math.floor(Number(spellsUsed?.[id] || 0));
    return copies - used > 0;
  };
  const pouchCards = Array.isArray(battle?.pouch?.cards) ? battle.pouch.cards : [];
  const hasUnrevealed = pouchCards.some((c) => !c.revealed && !c.stolen);
  const lootCount = (battle?.loot?.cards?.length || 0);

  // 1. If we already stole good loot, escape safely with Accompany/Return/Drift/Flee
  if (lootCount >= 1) {
    if (avail("1039")) return { kind: "spell", spellId: "1039" };
    if (avail("1009")) return { kind: "spell", spellId: "1009" };
    if (avail("1016")) return { kind: "spell", spellId: "1016" };
    return { kind: "flee" };
  }

  // 2. Reveal cards first if we have a scouting spell
  if (hasUnrevealed) {
    if (avail("1015")) return { kind: "spell", spellId: "1015" };
    if (avail("1002")) return { kind: "spell", spellId: "1002" };
    if (avail("1001")) return { kind: "spell", spellId: "1001" };
  }

  // 3. Steal highest-value (prefer unowned + high rank) revealed target
  let bestIdx = null;
  let bestScore = -1;
  pouchCards.forEach((c, idx) => {
    if (c.stolen) return;
    if (!c.revealed) return;
    const score = (ownedSet.has(String(c.id)) ? 0 : 20) + (RANK_SCORE[c.rank] || 1);
    if (score > bestScore) {
      bestScore = score;
      bestIdx = idx;
    }
  });
  for (const sid of ["1021", "1007", "1006"]) {
    if (avail(sid)) {
      return bestIdx !== null ? { kind: "spell", spellId: sid, targetPouchIndex: bestIdx } : { kind: "spell", spellId: sid };
    }
  }

  // 4. Otherwise defend or flee cleanly
  if (avail("1039")) return { kind: "spell", spellId: "1039" };
  if (avail("1009")) return { kind: "spell", spellId: "1009" };
  return { kind: "flee" };
}

/* ---------- Single-Player Full Simulation ---------- */

export function simulatePlayer({
  archetype = ARCHETYPES.shop_default,
  seed = 1,
  duration = 120,
  checkpoints = [0, 5, 10, 20, 30, 60, 120],
  overrides = {},
  recordTrace = false,
} = {}) {
  const persona = typeof archetype === "string" ? ARCHETYPES[archetype] : archetype;
  if (!persona) throw new Error(`Unknown archetype: ${archetype}`);

  const rng = mulberry32((seed * 2654435761 + persona.id.length * 97) >>> 0);
  const startNow = 1_760_000_000_000;
  let now = startNow;

  const packs = [...packConfigs(overrides.packCosts), ...endgamePackConfigs(overrides.packCosts)];
  const packById = new Map(packs.map((p) => [p.id, p]));
  const starterCoins = Number.isFinite(Number(overrides.starterCoins))
    ? Math.max(0, Math.floor(Number(overrides.starterCoins)))
    : STARTER_WELCOME_COINS;
  const altProb = Number.isFinite(Number(overrides.altArtProbability))
    ? Number(overrides.altArtProbability)
    : DEFAULT_ALT_ART_PROBABILITY;

  // Initial state: open real starter pack (022 + welcome coins)
  let coins = 0;
  let luck = 0;
  let paidPacksCount = 0;
  let freePacksOpened = 0;
  let totalCardsPulled = 0;
  let diceAccrualAt = null;
  let collection = {};
  const claimedMilestones = new Set();

  const { bookState } = prepareBookState(null, { collection, catalog: CATALOG, catalogById: CATALOG_BY_ID, now });
  const starterDraws = drawStarterPack(CATALOG, rng, altProb);
  const starterSettled = settleOpenedPack({
    bookState,
    pack: STARTER_PACK,
    draws: starterDraws,
    collection,
    catalog: CATALOG,
    catalogById: CATALOG_BY_ID,
    coins,
    luck,
    paidPacksCountAfter: 0,
    chargeCost: 0,
    isPaid: false,
    updateLuck: false,
    random: rng,
    now,
  });
  collection = applyCollectionDelta(collection, starterSettled.collectionDelta);
  coins = Math.max(0, coins + starterSettled.coinDelta) + starterCoins;
  luck = starterSettled.nextLuck;
  totalCardsPulled += starterDraws.length;

  const trace = [];
  const purchaseTrace = [];
  const log = (minute, text) => {
    if (recordTrace) trace.push({ minute, text });
  };
  log(0, `开局初遇包获得 022 脱拉A梦，启动资金 ${coins} 金币`);

  // Telemetry accumulators
  const income = { starter: starterCoins, widget: 0, event: 0, duel: 0, dice: 0, packInstant: 0 };
  const unlockAt = {}; // packId -> { minute, paidPacks, collectible }
  const storyAt = {};  // storyId -> { minute, paidPacks }
  let passbook013At = null;
  let dice025At = null;
  let maxSimultaneousUnlocks = 0;
  let maxFreeBurstInMinute = 0;
  let duelsFought = 0;
  let duelsWithLoot = 0;
  let diceRolls = 0;
  let softlockErrors = 0;
  let timedIncome = 0;
  let paidWithNewCard = 0;
  let paidWithoutNewCard = 0;
  let longestPaidRepeat = 0;
  let completedPoolSwitches = 0;
  let firstFortyPaid = null;
  let guardHits = 0;
  const firstPaid = {};
  const journeyMinutes = []; // Only resolved events, excluding rerolls and TV previews.

  const checkpointSet = new Set(checkpoints.map((m) => Math.max(0, Math.floor(Number(m)))));
  const snapshots = {};

  const recordKeyCardAcquisition = (minute) => {
    const { owned } = collectionSets(collection, CATALOG_BY_ID);
    if (!passbook013At && owned.has("013")) {
      passbook013At = { minute, paidPacks: paidPacksCount };
      log(minute, `获得关键卡 013 幸运存折（第 ${paidPacksCount} 付费包）`);
    }
    if (!dice025At && owned.has("025")) {
      dice025At = { minute, paidPacks: paidPacksCount };
      log(minute, `获得关键卡 025 风险骰子（第 ${paidPacksCount} 付费包）`);
    }
  };

  const recordUnlocks = (minute, newly) => {
    if (!Array.isArray(newly) || newly.length === 0) return;
    const { collectible } = collectionSets(collection, CATALOG_BY_ID);
    for (const pid of newly) {
      if (!unlockAt[pid]) {
        unlockAt[pid] = { minute, paidPacks: paidPacksCount, collectible: collectible.size };
        log(minute, `解锁新卡包「${packById.get(pid)?.name || pid}」（${PACK_LADDER.find(p => p.id === pid)?.gift ? "立赠 1 包 · " : ""}收录 ${collectible.size} 种，付费 ${paidPacksCount} 包）`);
      }
    }
  };

  const recordStoryCompletions = (minute) => {
    for (const sid of bookState.eventGauge?.completedMainStoryIds || []) {
      if (!storyAt[sid]) {
        storyAt[sid] = { minute, paidPacks: paidPacksCount };
      }
    }
  };

  let lastDeckSig = "";
  const syncDeck = (minute) => {
    if (!persona.usesBook) return;
    const { owned, collectible, alts } = collectionSets(collection, CATALOG_BY_ID);
    const sig = `${owned.size}|${collectible.size}|${alts.size}|${(bookState.deck || []).length}`;
    if (sig === lastDeckSig) return;
    lastDeckSig = sig;
    const desired = buildRecommendedDeck({
      bookState,
      owned,
      collectibleSize: collectible.size,
      alts,
      profileName: persona.deckProfile,
      now,
    });
    const prev = bookState.deck || [];
    if (desired.length !== prev.length || desired.some((id, i) => id !== prev[i])) {
      try {
        applyDeckSave(bookState, desired, { collection, catalog: CATALOG, catalogById: CATALOG_BY_ID, now });
        lastDeckSig = `${owned.size}|${collectible.size}|${alts.size}|${(bookState.deck || []).length}`;
        if (prev.length === 0) log(minute, `放入 Book! 初始阵容：[${desired.join(", ")}]`);
      } catch {
        // Ignore capacity edge mismatch
      }
    }
  };

  const runAction = (route, body) => {
    const res = applyAdventureAction(route, body, {
      bookState,
      collection,
      catalog: CATALOG,
      catalogById: CATALOG_BY_ID,
      coins,
      luck,
      paidPacksCount,
      now,
      random: rng,
    });
    coins += res.coinDelta;
    luck = res.nextLuck;
    collection = applyCollectionDelta(collection, res.collectionDelta);
    if (!Number.isFinite(coins) || coins < 0) softlockErrors += 1;
    return res;
  };

  const takeSnapshot = (minute) => {
    const { owned, collectible, alts } = collectionSets(collection, CATALOG_BY_ID);
    let slotOwned = 0;
    let spellsOwned = 0;
    for (const id of owned) {
      const t = CATALOG_BY_ID.get(id)?.type;
      if (t === "slot") slotOwned += 1;
      else if (t === "spell") spellsOwned += 1;
    }
    const naturalLevel = (id) => computeCardLevelById(id, bookState.cardExp?.[id] || 0, {
      hatched: bookState.widgets?.[id]?.hatched || undefined,
    }).level;
    const deckLevels = (bookState.deck || []).map(naturalLevel);
    const avgDeckLevel = deckLevels.length ? round2(deckLevels.reduce((a, b) => a + b, 0) / deckLevels.length) : 1;
    const cardsLeveledUp = Object.keys(bookState.cardExp || {}).filter(
      (cid) => owned.has(cid) && getCardGrowthSpec(cid) && naturalLevel(cid) > 1,
    ).length;

    const totalPacks = paidPacksCount + freePacksOpened;
    snapshots[minute] = {
      minute,
      coins,
      paidPacks: paidPacksCount,
      paidWithNewCard,
      longestPaidRepeat,
      permanentCatalog: bookState.catalogUnlocked?.length || 0,
      freePacks: freePacksOpened,
      totalPacks,
      freeShare: totalPacks > 0 ? round2(freePacksOpened / totalPacks) : 0,
      totalCardsPulled,
      collectibleOwned: collectible.size,
      slotOwned,
      altOwned: alts.size,
      stereoOwned: bookState.catalogStereoUnlocked?.length || 0,
      spellsOwned,
      unlockedPacks: (bookState.unlockedPacks || []).length,
      storiesCompleted: (bookState.eventGauge?.completedMainStoryIds || []).length,
      eventsDone: Number(bookState.stats?.eventsDone || 0),
      widgetActions: Number(bookState.stats?.widgetActions || 0),
      widgetCoinsTotal: Number(bookState.stats?.widgetCoinsTotal || 0),
      duelsFought,
      duelsWithLoot,
      diceRolls,
      diceExp: bookState.cardExp?.[RISK_DICE_CARD_ID] || 0,
      avgDeckLevel,
      cardsLeveledUp,
      income: { ...income },
      timedIncome,
      basePages: basePagesFor(owned.size),
      deckSize: bookState.deck.length,
      guardHits,
    };
  };

  // Equip starter 022 at t=0 for personas that use Book!
  syncDeck(0);

  for (let m = 0; m <= duration; m += 1) {
    now = startNow + m * MIN_MS;
    let unlocksThisMinute = 0;
    let freeOpenedThisMinute = 0;

    if (isCheckinMinute(persona, m)) {
      syncDeck(m);

      // 1. Care for ready Book! desktop widgets
      if (persona.usesBook && (bookState.deck || []).length > 0) {
        const { owned, alts } = collectionSets(collection, CATALOG_BY_ID);
        const views = evaluateWidgetViews(bookState, {
          basePages: basePagesFor(owned.size),
          now,
          luck,
          walletCoins: coins,
          ownedCardIds: owned,
          altCardIds: alts,
        });
        const orderedViews = [...views].sort((a, b) =>
          a.cardId === "099" ? -1 : b.cardId === "099" ? 1 : 0,
        );
        for (const v of orderedViews) {
          if (!AUTO_WIDGET_IDS.has(v.cardId)) continue;
          // Stock an empty pond once. It cannot become "ready" without that action.
          const needsFry = v.cardId === "008" && v.charges === 0 && v.status === "running";
          if (!needsFry && v.status !== "ready") continue;
          // 006 wine: let it age slightly for better yield unless full
          if (v.cardId === "006" && v.progressRatio < 0.5) continue;
          const payload = v.cardId === "046"
            ? { cardId: "046", action: "primary", sweepRatio: 0.85 }
            : v.cardId === "008"
              ? { cardId: "008", action: v.actionLabel?.includes("放") ? "pond_stock" : "pond_harvest" }
              : { cardId: v.cardId, action: "primary" };
          try {
            const wRes = runAction("widgets/interact", payload);
            if (wRes.coinDelta > 0) {
              income.widget += wRes.coinDelta;
              const paidTax = v.cardId === "099" ? Number(wRes.response?.widget?.meta?.paidTax) || 0 : 0;
              if (!["076", "089"].includes(v.cardId)) timedIncome += Math.max(0, wRes.coinDelta - paidTax);
            }
            if (wRes.newlyUnlockedPacks?.length) {
              unlocksThisMinute += wRes.newlyUnlockedPacks.length;
              recordUnlocks(m, wRes.newlyUnlockedPacks);
            }
            if (wRes.coinDelta > 0) log(m, `照料工作台 ${v.cardId}：+${wRes.coinDelta} 金币（余额 ${coins}）`);
          } catch (error) {
            // An earlier Panda claim can make the precomputed list stale.
            // A programming error must never be counted as a skipped action.
            if (!error?.code) throw error;
          }
        }

        // Roll 025 Risky Dice when equipped in Book!
        if (persona.usesDice && (bookState.deck || []).includes(RISK_DICE_CARD_ID)) {
          const buffEval = evaluateActiveBuffs(bookState, { now, basePages: basePagesFor(owned.size), ownedCardIds: owned, altCardIds: alts, walletCoins: coins, luck });
          const intervalMs = Math.max(20_000, Math.round(RISK_DICE_CHARGE.ownedIntervalMs / Math.max(1, buffEval.widgetSpeedMult)));
          for (let r = 0; r < buffEval.riskDiceMaxCharges; r += 1) {
            const cons = computeDiceConsume({
              diceAccrualAt,
              now,
              ownsDice: true,
              intervalMs,
              maxCharges: buffEval.riskDiceMaxCharges,
            });
            if (!cons.allowed) break;
            diceAccrualAt = cons.nextAccrualAt;
            const rollRes = applyRiskDiceRoll({
              currentLuck: luck,
              ownsDice: true,
              ownsPaladin: buffEval.hasPaladin,
              hasDarkJade: buffEval.hasDarkJade,
              rewardMult: buffEval.riskDiceRewardMult,
              darkJadeCoins: buffEval.darkJadeCoins,
              paladinLuckBonus: buffEval.paladinLuckBonus,
              random: rng,
            });
            luck = rollRes.nextLuck;
            coins += rollRes.coinBonus;
            income.dice += rollRes.coinBonus;
            diceRolls += 1;
            noteRiskDiceRoll(bookState, { owned, alts, coins, luck, paidPacksCount, now });
          }
        }
      }

      // 2. Claim eligible 10/20-pack milestones (013 / 025)
      for (let mg = 0; mg < 2; mg += 1) {
        const { owned } = collectionSets(collection, CATALOG_BY_ID);
        const pendingMs = computePendingMilestones({
          paidPacksCount,
          ownedCardIds: owned,
          claimedMilestoneIds: claimedMilestones,
        });
        if (!pendingMs.length) break;
        const mid = pendingMs[0];
        const mPack = findMilestonePack(mid);
        const mDraws = drawMilestonePack(CATALOG, mid, rng, altProb);
        if (!mPack || !mDraws) break;
        claimedMilestones.add(mid);
        const settled = settleOpenedPack({
          bookState,
          pack: mPack,
          draws: mDraws,
          collection,
          catalog: CATALOG,
          catalogById: CATALOG_BY_ID,
          coins,
          luck,
          paidPacksCountAfter: paidPacksCount,
          chargeCost: 0,
          isPaid: false,
          updateLuck: false,
          random: rng,
          now,
        });
        collection = applyCollectionDelta(collection, settled.collectionDelta);
        coins = Math.max(0, coins + settled.coinDelta);
        luck = settled.nextLuck;
        totalCardsPulled += mDraws.length;
        recordKeyCardAcquisition(m);
        if (settled.newlyUnlockedPacks?.length) {
          unlocksThisMinute += settled.newlyUnlockedPacks.length;
          recordUnlocks(m, settled.newlyUnlockedPacks);
        }
        syncDeck(m);
      }

      // 3. Main shop / journey / free-voucher loop
      // Phase B removes hard multiplier/deck-size/discount caps, so maxed 50+ card Lv.7
      // decks can legitimately earn 1,800+ coins per check-in and spend them at ~70%
      // multiplicative discounts (~650 steps including triggered journeys & free packs).
      // Allow up to 1,500 steps while tripping guardHits immediately if 120+ paid packs
      // ever fail to reduce the wallet (catches any infinite-money loop instantly).
      const MAX_CHECKIN_LOOP = 1500;
      const startLoopCoins = coins;
      let paidInLoop = 0;
      let guard = 0;
      while (guard++ < MAX_CHECKIN_LOOP) {
        // Ack any queued unlock banners
        if (Array.isArray(bookState.pendingUnlocks) && bookState.pendingUnlocks.length > 0) {
          for (const pid of [...bookState.pendingUnlocks]) {
            runAction("adventure/ack", { kind: "unlock", packId: pid });
          }
        }

        // Open any free voucher immediately (same as player clicking glowing free pack)
        const unlockedSet = new Set(bookState.unlockedPacks || []);
        // Keep the unlock milestone, but never try to buy a sold-out finish.
        for (const id of ["full_art", "stereo_art"]) {
          if (!unlockedSet.has(id)) continue;
          const recorded = new Set((id === "stereo_art" ? bookState.catalogStereoUnlocked : bookState.catalogAltUnlocked) || []);
          const pool = packPool(CATALOG, packById.get(id), { recordedCardIds: bookState.catalogUnlocked });
          if (pool.every(card => recorded.has(String(card.id)))) unlockedSet.delete(id);
        }
        const freeId = RAIL_ORDER.find((id) => unlockedSet.has(id) && (bookState.freePacks?.[id] || 0) > 0);
        if (freeId) {
          const pack = packById.get(freeId);
          const res = resolvePackOpen({
            bookState,
            pack,
            catalog: CATALOG,
            catalogById: CATALOG_BY_ID,
            collection,
            coins,
            luck,
            paidPacksCount,
            random: rng,
            now,
            altArtProbability: altProb,
          });
          coins = Math.max(0, coins + res.coinDelta);
          luck = res.nextLuck;
          collection = applyCollectionDelta(collection, res.collectionDelta);
          if (res.coinDelta > 0) income.packInstant += res.coinDelta;
          freePacksOpened += 1;
          freeOpenedThisMinute += 1;
          totalCardsPulled += res.draws.length + (res.bonusDraws?.length || 0);
          log(m, `拆开赠送「${pack.name}」(${res.draws.length}张) · 余额 ${coins}`);
          recordKeyCardAcquisition(m);
          if (res.newlyUnlockedPacks?.length) {
            unlocksThisMinute += res.newlyUnlockedPacks.length;
            recordUnlocks(m, res.newlyUnlockedPacks);
          }
          syncDeck(m);
          continue;
        }

        // Resolve active duel if any
        if (bookState.adventure?.battle) {
          duelsFought += 1;
          let turns = 0;
          let wonLoot = false;
          while (bookState.adventure?.battle && turns++ < 15) {
            const { owned } = collectionSets(collection, CATALOG_BY_ID);
            const act = pickDuelAction(bookState.adventure.battle, collection, bookState.spellsUsed, owned, persona.duelPolicy);
            const bRes = runAction("battle/action", act);
            if (bRes.coinDelta > 0) income.duel += bRes.coinDelta;
            if ((bRes.response?.cards?.length || 0) > 0) wonLoot = true;
            if (bRes.newlyUnlockedPacks?.length) {
              unlocksThisMinute += bRes.newlyUnlockedPacks.length;
              recordUnlocks(m, bRes.newlyUnlockedPacks);
            }
            if (bRes.response?.ended) break;
          }
          if (bookState.adventure?.battle) softlockErrors += 1;
          if (wonLoot) duelsWithLoot += 1;
          recordKeyCardAcquisition(m);
          syncDeck(m);
          continue;
        }

        // Trigger Journey Event when balloon arrives
        if (bookState.eventGauge?.ready) {
          const evRes = runAction("events/trigger", {});
          let journey = evRes.response?.journey;
          if (journey?.kind === "tv_preview") {
            if (journey.nature === "negative") {
              const reroll = runAction("events/trigger", { tvAction: "reroll" });
              journey = reroll.response?.journey;
            }
            const conf = runAction("events/trigger", { tvAction: "confirm" });
            journey = conf.response?.journey;
            if (conf.coinDelta > 0) income.event += conf.coinDelta;
            if (conf.newlyUnlockedPacks?.length) {
              unlocksThisMinute += conf.newlyUnlockedPacks.length;
              recordUnlocks(m, conf.newlyUnlockedPacks);
            }
          } else {
            if (evRes.coinDelta > 0) income.event += evRes.coinDelta;
            if (evRes.newlyUnlockedPacks?.length) {
              unlocksThisMinute += evRes.newlyUnlockedPacks.length;
              recordUnlocks(m, evRes.newlyUnlockedPacks);
            }
          }
          if (journey?.unlockedPackId && !unlockAt[journey.unlockedPackId]) {
            unlocksThisMinute += 1;
            recordUnlocks(m, [journey.unlockedPackId]);
          }
          recordStoryCompletions(m);
          recordKeyCardAcquisition(m);
          if (journey) {
            journeyMinutes.push(m);
            log(m, `岛屿旅途 [${journey.kind}] ${journey.title}（${journey.rewardText || ""}）`);
          }
          syncDeck(m);
          continue;
        }

        // Buy next paid pack according to persona policy
        const { owned, alts } = collectionSets(collection, CATALOG_BY_ID);
        const priceOf = paidPackPrices({ bookState, packById, owned, alts, coins, luck, now });
        const battleSpells = countBattleSpells(collection, bookState.spellsUsed);
        // A collecting player saves for a first paid copy. Gifts never satisfy this goal.
        const goal = overrides.saveForArt && ["stereo_art", "full_art"].find(
          id => unlockedSet.has(id) && firstPaid[id] === undefined,
        );
        let buyId = goal ? (coins >= priceOf(goal) ? goal : null) : choosePaidPack({
          policy: persona.buyPolicy,
          unlockedSet,
          priceOf,
          coins,
          battleSpellCount: battleSpells,
          owned,
        });
        if (!buyId) break;

        // Optional counterfactual. The normal benchmark keeps its original policy.
        // Model a collector reading the shop labels, without seeing any future draws.
        if (overrides.avoidCompletedFortune && buyId === "dorias" && !bookState.severed?.length
          && unlockedSet.has("relic") && priceOf(buyId) > 0 && priceOf("relic") > 0 && coins >= priceOf("relic")) {
          const recordedCardIds = new Set(bookState.catalogUnlocked || []);
          const pool = id => packPool(CATALOG, packById.get(id), { recordedCardIds });
          const fortune = pool(buyId);
          if (fortune.length && fortune.every(c => recordedCardIds.has(c.id))
            && pool("relic").some(c => !recordedCardIds.has(c.id))) {
            buyId = "relic";
            completedPoolSwitches++;
          }
        }

        const pack = packById.get(buyId);
        const catalogBeforePurchase = bookState.catalogUnlocked?.length || 0;
        const knownAtPurchase = recordTrace ? new Set(bookState.catalogUnlocked || []) : null;
        const res = resolvePackOpen({
          bookState,
          pack,
          expectedCost: priceOf(buyId),
          catalog: CATALOG,
          catalogById: CATALOG_BY_ID,
          collection,
          coins,
          luck,
          paidPacksCount,
          random: rng,
          now,
          altArtProbability: altProb,
        });
        coins = Math.max(0, coins + res.coinDelta);
        luck = res.nextLuck;
        collection = applyCollectionDelta(collection, res.collectionDelta);
        income.packInstant += Math.max(0, res.coinDelta + res.chargeCost);
        if (res.freePackUsed) {
          freePacksOpened += 1;
          freeOpenedThisMinute += 1;
        } else {
          paidPacksCount += 1;
          // Measure the experience across all purchased packs. Vouchers are
          // ignored here, as are new finishes for an already discovered card.
          if ((bookState.catalogUnlocked?.length || 0) > catalogBeforePurchase) {
            paidWithNewCard++;
            paidWithoutNewCard = 0;
          } else {
            longestPaidRepeat = Math.max(longestPaidRepeat, ++paidWithoutNewCard);
          }
          // Fixed exposure avoids mistaking fewer purchases for fewer dry spells.
          if (paidPacksCount === 40) firstFortyPaid = { minute: m, paidWithNewCard, longestPaidRepeat };
          if (knownAtPurchase) {
            // A trace can distinguish a pool with one rare card missing from
            // a long string of duplicates in a still-wide basic pool.
            const pool = packPool(CATALOG, pack, { recordedCardIds: knownAtPurchase });
            purchaseTrace.push({
              paid: paidPacksCount, minute: m, pack: buyId, cost: res.chargeCost,
              unseen: pool.filter(card => !knownAtPurchase.has(card.id)).map(card => card.id),
              drawn: res.draws.map(draw => draw.id), repeat: paidWithoutNewCard,
            });
          }
          paidInLoop += 1;
          firstPaid[buyId] ??= m;
          if (paidInLoop >= 120 && coins >= startLoopCoins) {
            guard = MAX_CHECKIN_LOOP + 1;
            break;
          }
        }
        totalCardsPulled += res.draws.length + (res.bonusDraws?.length || 0);
        log(m, `购买「${pack.name}」(-${res.chargeCost} 金币, ${res.draws.length}张) · 余额 ${coins}`);
        recordKeyCardAcquisition(m);
        if (res.newlyUnlockedPacks?.length) {
          unlocksThisMinute += res.newlyUnlockedPacks.length;
          recordUnlocks(m, res.newlyUnlockedPacks);
        }
        syncDeck(m);
      }
      if (guard > MAX_CHECKIN_LOOP) guardHits += 1;
    }

    if (unlocksThisMinute > maxSimultaneousUnlocks) maxSimultaneousUnlocks = unlocksThisMinute;
    if (freeOpenedThisMinute > maxFreeBurstInMinute) maxFreeBurstInMinute = freeOpenedThisMinute;

    if (checkpointSet.has(m)) {
      takeSnapshot(m);
    }
  }

  return {
    archetype: persona.id,
    seed,
    duration,
    checkpoints: snapshots,
    unlockAt,
    storyAt,
    passbook013At,
    dice025At,
    maxSimultaneousUnlocks,
    maxFreeBurstInMinute,
    softlockErrors,
    firstPaid,
    completedPoolSwitches,
    firstFortyPaid,
    journeyMinutes,
    guardHits,
    trace,
    purchaseTrace,
  };
}

/* ---------- Monte Carlo Aggregation & Scorecard ---------- */

function aggregateCheckpoint(runs, minute) {
  const snaps = runs.map((r) => r.checkpoints[minute]).filter(Boolean);
  const avgOf = (fn) => round2(snaps.reduce((s, x) => s + fn(x), 0) / Math.max(1, snaps.length));
  const p50Of = (fn) => round2(percentile(snaps.map(fn).sort((a, b) => a - b), 0.5) ?? 0);

  const widgetInc = avgOf((s) => s.income.widget);
  const eventInc = avgOf((s) => s.income.event);
  const duelInc = avgOf((s) => s.income.duel);
  const diceInc = avgOf((s) => s.income.dice);
  const packInc = avgOf((s) => s.income.packInstant);
  const earnedTotal = widgetInc + eventInc + duelInc + diceInc + packInc;

  return {
    minute,
    paidPacks: avgOf((s) => s.paidPacks),
    paidWithNewCard: avgOf((s) => s.paidWithNewCard),
    longestPaidRepeatP50: p50Of((s) => s.longestPaidRepeat),
    permanentCatalog: avgOf((s) => s.permanentCatalog),
    freePacks: avgOf((s) => s.freePacks),
    freeSharePct: round2(avgOf((s) => s.freeShare) * 100),
    collectible: avgOf((s) => s.collectibleOwned),
    collectibleP50: p50Of((s) => s.collectibleOwned),
    timedIncome: avgOf((s) => s.timedIncome),
    basePages: avgOf((s) => s.basePages),
    deckSize: avgOf((s) => s.deckSize),
    coinsP50: p50Of((s) => s.coins),
    coinsP95: percentile(snaps.map(s => s.coins).sort((a, b) => a - b), 0.95),
    guardHits: snaps.reduce((sum, s) => sum + s.guardHits, 0),
    slotOwned: avgOf((s) => s.slotOwned),
    altOwned: avgOf((s) => s.altOwned),
    stereoOwned: avgOf((s) => s.stereoOwned),
    unlockedPacks: avgOf((s) => s.unlockedPacks),
    stories: avgOf((s) => s.storiesCompleted),
    eventsDone: avgOf((s) => s.eventsDone),
    widgetActions: avgOf((s) => s.widgetActions),
    widgetCoins: avgOf((s) => s.widgetCoinsTotal),
    duelsFought: avgOf((s) => s.duelsFought),
    cardsLeveledUp: avgOf((s) => s.cardsLeveledUp),
    coinsWallet: avgOf((s) => s.coins),
    widgetIncomeSharePct: earnedTotal > 0 ? round2((widgetInc / earnedTotal) * 100) : 0,
    incomeBreakdown: {
      starter: avgOf((s) => s.income.starter),
      widget: widgetInc,
      event: eventInc,
      duel: duelInc,
      dice: diceInc,
      packInstant: packInc,
    },
  };
}

export function evaluateHealth(report) {
  const checks = [];
  const add = (id, label, status, detail) => checks.push({ id, label, status, detail });

  // 1. Zero softlocks across all archetypes & seeds
  const totalErrors = Object.values(report.archetypes).reduce((s, a) => s + a.softlockErrors, 0);
  add(
    "ZERO_SOFTLOCKS",
    "零软锁与异常校验",
    totalErrors === 0 ? "PASS" : "FAIL",
    totalErrors === 0 ? `全部 ${report.meta.seeds * Object.keys(report.archetypes).length} 局模拟零异常` : `发现 ${totalErrors} 次异常/软锁`,
  );

  // 2. Minute-0 no snowball check
  const m0Items = Object.values(report.archetypes)
    .map((a) => ({ id: a.id, snap: a.checkpoints[0] }))
    .filter((x) => x.snap);
  if (m0Items.length > 0) {
    const worstUnlocked = Math.max(...m0Items.map((x) => x.snap.unlockedPacks));
    const worstFree = Math.max(...m0Items.map((x) => x.snap.freePacks));
    const maxAllowed = round2(STARTER_PACK_COUNT + 0.1);
    const status = worstUnlocked <= maxAllowed && worstFree <= 0.5 ? "PASS" : worstUnlocked <= STARTER_PACK_COUNT + 1 ? "WARN" : "FAIL";
    add(
      "M0_NO_SNOWBALL",
      "开局 0 分钟防滚雪球",
      status,
      `最高已解锁 ${worstUnlocked}/${TOTAL_PACK_COUNT} 包，最高免费包 ${worstFree}（目标 ≤${maxAllowed} 包且免费包 ≤0.5）`,
    );
  }

  // 3. Minute-10 gentle opening (focus on shop_default & casual)
  const m10Default = report.archetypes.shop_default?.checkpoints?.[10];
  if (m10Default) {
    const newlyUnlocked = round2(m10Default.unlockedPacks - STARTER_PACK_COUNT);
    const status = newlyUnlocked <= 1.25 && m10Default.freePacks <= 1.5 ? "PASS" : newlyUnlocked <= 2.2 ? "WARN" : "FAIL";
    add(
      "M10_GENTLE_OPENING",
      "前 10 分钟平缓解锁（标准玩家）",
      status,
      `10 分钟新解锁 ${newlyUnlocked} 款、获得 ${m10Default.freePacks} 免费包（目标 0–1 款）`,
    );
  }

  // 4. Chain burst check (simultaneous unlocks in 1 minute)
  const activeArchs = Object.values(report.archetypes).filter((a) => ARCHETYPES[a.id]?.activeProgression);
  if (activeArchs.length > 0) {
    const worstChain = Math.max(...activeArchs.map((a) => a.maxSimultaneousUnlocks.p50 ?? 0));
    const status = worstChain <= 1 ? "PASS" : worstChain <= 2 ? "WARN" : "FAIL";
    add(
      "NO_DOMINO_CHAIN",
      "无多米诺连环破锁",
      status,
      `活跃策略单分钟中位最大同时解锁数 = ${worstChain}（目标 ≤1）`,
    );
  }

  // 5. Book! workbench economy relevance (at 60m or final checkpoint >= 30m)
  const refArch = report.archetypes.shop_default || activeArchs[0];
  const refMin = refArch?.checkpoints?.[60] ? 60 : refArch?.checkpoints?.[30] ? 30 : null;
  if (refArch && refMin !== null) {
    const share = refArch.checkpoints[refMin].widgetIncomeSharePct;
    const status = share >= 40 ? "PASS" : share >= 25 ? "WARN" : "FAIL";
    add(
      "BOOK_ECONOMY_RELEVANT",
      `Book! 工作台养成贡献 (${refMin}m)`,
      status,
      `标准玩家非启动金币中工作台产出占 ${share}%（目标 ≥40%）`,
    );
  }

  // 6. Mid/Late steady progression (at 120m if present)
  if (refArch?.checkpoints?.[120]) {
    const snap120 = refArch.checkpoints[120];
    const passPacks = Math.max(4, TOTAL_PACK_COUNT - 1.5);
    const warnPacks = Math.max(3, TOTAL_PACK_COUNT - 3.5);
    const status = snap120.unlockedPacks >= passPacks && snap120.stories >= 4 ? "PASS" : snap120.unlockedPacks >= warnPacks ? "WARN" : "FAIL";
    add(
      "STEADY_LATE_PROGRESS",
      "120 分钟中后期成长可达性",
      status,
      `标准玩家 120m 已解锁 ${snap120.unlockedPacks}/${TOTAL_PACK_COUNT} 包、主线 ${snap120.stories}/${MAIN_STORY_EVENTS.length} 章、收录 ${snap120.collectible} 种`,
    );
  }

  return checks;
}

export function runBenchmark({
  scenario = "standard",
  archetypes = ARCHETYPE_IDS,
  seeds = undefined,
  duration = undefined,
  checkpoints = undefined,
  overrides = {},
  includeTrace = false,
} = {}) {
  const sc = SCENARIOS[scenario] || SCENARIOS.standard;
  const finalDuration = Number.isFinite(Number(duration)) ? Math.max(0, Math.floor(Number(duration))) : sc.duration;
  const finalSeeds = Number.isFinite(Number(seeds)) ? Math.max(1, Math.floor(Number(seeds))) : sc.seeds;
  const rawCps = Array.isArray(checkpoints) && checkpoints.length > 0 ? checkpoints : sc.checkpoints;
  const finalCheckpoints = Array.from(
    new Set(rawCps.map((m) => Math.max(0, Math.min(finalDuration, Math.floor(Number(m)))))),
  ).sort((a, b) => a - b);
  if (!finalCheckpoints.includes(finalDuration)) finalCheckpoints.push(finalDuration);

  const archList = (Array.isArray(archetypes) ? archetypes : [archetypes])
    .filter((id) => Boolean(ARCHETYPES[id]));
  if (archList.length === 0) throw new Error("No valid archetypes selected");

  const results = {};
  for (const aid of archList) {
    const runs = [];
    for (let s = 1; s <= finalSeeds; s += 1) {
      runs.push(
        simulatePlayer({
          archetype: aid,
          seed: s,
          duration: finalDuration,
          checkpoints: finalCheckpoints,
          overrides,
          recordTrace: includeTrace && s === 1,
        }),
      );
    }

    const cpAgg = {};
    for (const m of finalCheckpoints) {
      cpAgg[m] = aggregateCheckpoint(runs, m);
    }

    const unlockTimeline = {};
    for (const pid of UNLOCKABLE_PACK_IDS) {
      const mins = runs.map((r) => r.unlockAt[pid]?.minute ?? null);
      const packs = runs.map((r) => r.unlockAt[pid]?.paidPacks ?? null);
      const reached = mins.filter((v) => v !== null).length;
      unlockTimeline[pid] = {
        reachedPct: round2((reached / runs.length) * 100),
        minute: summarizeNumbers(mins),
        paidPacks: summarizeNumbers(packs),
      };
    }

    const storyTimeline = {};
    for (const st of MAIN_STORY_EVENTS) {
      const mins = runs.map((r) => r.storyAt[st.id]?.minute ?? null);
      const reached = mins.filter((v) => v !== null).length;
      storyTimeline[st.id] = {
        order: st.order,
        title: st.title,
        reachedPct: round2((reached / runs.length) * 100),
        minute: summarizeNumbers(mins),
      };
    }

    results[aid] = {
      id: aid,
      label: ARCHETYPES[aid].label,
      description: ARCHETYPES[aid].description,
      checkpoints: cpAgg,
      unlockTimeline,
      storyTimeline,
      passbook013: {
        minute: summarizeNumbers(runs.map((r) => r.passbook013At?.minute ?? null)),
        paidPacks: summarizeNumbers(runs.map((r) => r.passbook013At?.paidPacks ?? null)),
      },
      dice025: {
        minute: summarizeNumbers(runs.map((r) => r.dice025At?.minute ?? null)),
        paidPacks: summarizeNumbers(runs.map((r) => r.dice025At?.paidPacks ?? null)),
      },
      maxSimultaneousUnlocks: summarizeNumbers(runs.map((r) => r.maxSimultaneousUnlocks)),
      maxFreeBurstInMinute: summarizeNumbers(runs.map((r) => r.maxFreeBurstInMinute)),
      softlockErrors: runs.reduce((s, r) => s + r.softlockErrors, 0),
      sampleTrace: includeTrace ? runs[0]?.trace || [] : [],
    };
  }

  const report = {
    meta: {
      scenario: sc.id,
      scenarioName: sc.name,
      duration: finalDuration,
      checkpoints: finalCheckpoints,
      seeds: finalSeeds,
      overrides,
      generatedAt: new Date().toISOString(),
    },
    archetypes: results,
    health: [],
  };
  report.health = evaluateHealth(report);
  return report;
}

export function compareBenchmarks(current, baseline) {
  const diffs = [];
  const sharedCps = current.meta.checkpoints.filter((m) => baseline.meta?.checkpoints?.includes(m));
  for (const [aid, curA] of Object.entries(current.archetypes)) {
    const baseA = baseline.archetypes?.[aid];
    if (!baseA) continue;
    for (const m of sharedCps) {
      const c = curA.checkpoints[m];
      const b = baseA.checkpoints[m];
      if (!c || !b) continue;
      diffs.push({
        archetype: aid,
        label: curA.label,
        minute: m,
        paidPacksDelta: round2(c.paidPacks - b.paidPacks),
        freePacksDelta: round2(c.freePacks - b.freePacks),
        collectibleDelta: round2(c.collectible - b.collectible),
        unlockedDelta: round2(c.unlockedPacks - b.unlockedPacks),
        storiesDelta: round2(c.stories - b.stories),
        widgetShareDelta: round2(c.widgetIncomeSharePct - b.widgetIncomeSharePct),
      });
    }
  }
  return diffs;
}

/* ---------- Markdown Report Formatter ---------- */

function signed(n) {
  if (n > 0) return `+${n}`;
  return String(n);
}

export function formatMarkdownReport(report, comparison = null) {
  const lines = [];
  const { meta, archetypes, health } = report;
  const finalMin = meta.checkpoints[meta.checkpoints.length - 1];

  lines.push(`# Greed Island v2 玩家行为与数值节奏基准报告`);
  lines.push(``);
  lines.push(`- **场景**：${meta.scenarioName}（\`${meta.scenario}\` · 0–${meta.duration} 分钟）`);
  lines.push(`- **蒙特卡洛样本**：每个玩家画像 **${meta.seeds} 组随机种子**，检查点 \`[${meta.checkpoints.join(", ")}]\` 分钟`);
  if (meta.overrides && Object.keys(meta.overrides).length > 0) {
    lines.push(`- **自定义覆盖参数**：\`${JSON.stringify(meta.overrides)}\``);
  }
  lines.push(``);

  // 1. Health Scorecard
  lines.push(`## 1. 节奏健康度评分卡`);
  lines.push(``);
  lines.push(`| 检查项 | 状态 | 实测结果 |`);
  lines.push(`| :--- | :---: | :--- |`);
  for (const h of health) {
    lines.push(`| ${h.label} (\`${h.id}\`) | **${h.status}** | ${h.detail} |`);
  }
  lines.push(``);

  // 2. Final Checkpoint Cross-Archetype Overview
  lines.push(`## 2. 各玩家画像表现总览（${finalMin} 分钟终态均值）`);
  lines.push(``);
  lines.push(`| 玩家画像 | 付费包 | 免费包 (占比) | 非咒语收录 (指定) | 异画 (立体) | 已解锁包 | 主线章 | 照料秘宝 | 工作台金币占比 | 单分钟最大连破 |`);
  lines.push(`| :--- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |`);
  for (const a of Object.values(archetypes)) {
    const s = a.checkpoints[finalMin];
    lines.push(
      `| **${a.label}** (\`${a.id}\`) | ${s.paidPacks} | ${s.freePacks} (${s.freeSharePct}%) | ${s.collectible} (${s.slotOwned}) | ${s.altOwned} (${s.stereoOwned}) | ${s.unlockedPacks}/${TOTAL_PACK_COUNT} | ${s.stories}/${MAIN_STORY_EVENTS.length} | ${s.widgetActions} | ${s.widgetIncomeSharePct}% | ${a.maxSimultaneousUnlocks.p50} |`,
    );
  }
  lines.push(``);

  // 3. Time-Series Curves for Key Checkpoints
  lines.push(`## 3. 分时间节点节奏曲线`);
  lines.push(``);
  for (const a of Object.values(archetypes)) {
    lines.push(`### ${a.label} (\`${a.id}\`) — ${a.description}`);
    lines.push(``);
    lines.push(`| 时间 | 付费包 | 免费包 | 收录 (指定) | 已解锁 | 主线 | 旅途次数 | 照料秘宝 | 秘宝产出币 | 钱包余额 |`);
    lines.push(`| ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |`);
    for (const m of meta.checkpoints) {
      const s = a.checkpoints[m];
      lines.push(
        `| ${m}m | ${s.paidPacks} | ${s.freePacks} | ${s.collectible} (${s.slotOwned}) | ${s.unlockedPacks}/${TOTAL_PACK_COUNT} | ${s.stories}/${MAIN_STORY_EVENTS.length} | ${s.eventsDone} | ${s.widgetActions} | ${s.widgetCoins} | ${s.coinsWallet} |`,
      );
    }
    lines.push(``);
  }

  // 4. Pack Unlock Timeline (p50 minute + paid packs)
  if (meta.duration > 0) {
    lines.push(`## 4. 各卡包解锁时间线（中位数 P50 分钟 / 付费包数 · 达成率）`);
    lines.push(``);
    const packHeaders = UNLOCKABLE_PACK_IDS.map((pid) => PACK_LADDER.find((p) => p.id === pid)?.name || pid);
    lines.push(`| 玩家画像 | ${packHeaders.join(" | ")} | 013 存折 | 025 骰子 |`);
    lines.push(`| :--- | ${packHeaders.map(() => "---:").join(" | ")} | ---: | ---: |`);
    for (const a of Object.values(archetypes)) {
      const cells = UNLOCKABLE_PACK_IDS.map((pid) => {
        const u = a.unlockTimeline[pid];
        if (!u || u.reachedPct === 0) return "未达";
        return `${u.minute.p50}m/${u.paidPacks.p50}包 (${u.reachedPct}%)`;
      });
      const p013 = a.passbook013.minute.p50 !== null ? `${a.passbook013.minute.p50}m/${a.passbook013.paidPacks.p50}包` : "未达";
      const p025 = a.dice025.minute.p50 !== null ? `${a.dice025.minute.p50}m/${a.dice025.paidPacks.p50}包` : "未达";
      lines.push(`| **${a.label}** | ${cells.join(" | ")} | ${p013} | ${p025} |`);
    }
    lines.push(``);
  }

  // 5. Optional Baseline Comparison
  if (Array.isArray(comparison) && comparison.length > 0) {
    lines.push(`## 5. 与基线对比（Delta = 当前 - 基线）`);
    lines.push(``);
    lines.push(`| 画像 | 时间 | 付费包 Δ | 免费包 Δ | 收录 Δ | 解锁包 Δ | 主线 Δ | 工作台占比 Δ |`);
    lines.push(`| :--- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |`);
    for (const d of comparison) {
      lines.push(
        `| ${d.label} | ${d.minute}m | ${signed(d.paidPacksDelta)} | ${signed(d.freePacksDelta)} | ${signed(d.collectibleDelta)} | ${signed(d.unlockedDelta)} | ${signed(d.storiesDelta)} | ${signed(d.widgetShareDelta)}% |`,
      );
    }
    lines.push(``);
  }

  // 6. Optional Sample Trace
  const traced = Object.values(archetypes).filter((a) => a.sampleTrace?.length > 0);
  if (traced.length > 0) {
    lines.push(`## 6. 单局玩家行为实录（Seed #1 抽样）`);
    lines.push(``);
    for (const a of traced) {
      lines.push(`### ${a.label} (\`${a.id}\`)`);
      lines.push(``);
      for (const entry of a.sampleTrace.slice(0, 60)) {
        lines.push(`- **[${String(entry.minute).padStart(3, " ")}m]** ${entry.text}`);
      }
      if (a.sampleTrace.length > 60) {
        lines.push(`- …（共 ${a.sampleTrace.length} 条记录，已截断前 60 条）`);
      }
      lines.push(``);
    }
  }

  return lines.join("\n");
}

/* ---------- CLI Runner ---------- */

function parseCliArgs(argv) {
  const opts = {
    scenario: "standard",
    archetypes: ARCHETYPE_IDS,
    seeds: undefined,
    duration: undefined,
    checkpoints: undefined,
    overrides: {},
    json: false,
    out: null,
    compare: null,
    trace: false,
    jobs: undefined,
    help: false,
  };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    const next = () => argv[++i];
    if (arg === "--help" || arg === "-h") opts.help = true;
    else if (arg === "--scenario" || arg === "-s") opts.scenario = next();
    else if (arg === "--seeds" || arg === "-n") opts.seeds = Number(next());
    else if (arg === "--duration" || arg === "-d") opts.duration = Number(next());
    else if (arg === "--checkpoints" || arg === "-c") {
      opts.checkpoints = String(next() || "").split(",").map((x) => Number(x.trim())).filter(Number.isFinite);
    } else if (arg === "--archetypes" || arg === "-a") {
      const val = String(next() || "all");
      opts.archetypes = val === "all" ? ARCHETYPE_IDS : val.split(",").map((x) => x.trim()).filter(Boolean);
    } else if (arg === "--overrides") {
      opts.overrides = JSON.parse(next() || "{}");
    } else if (arg === "--jobs" || arg === "-j") {
      opts.jobs = Number(next());
    } else if (arg === "--json") opts.json = true;
    else if (arg === "--out" || arg === "-o") opts.out = next();
    else if (arg === "--compare") opts.compare = next();
    else if (arg === "--trace") opts.trace = true;
  }
  return opts;
}

function printHelp() {
  console.log(`Greed Island v2 Player Behavior & Pacing Benchmark

Usage:
  node tools/benchmark-sim.mjs [options]
  npm run benchmark -- [options]

Options:
  -s, --scenario <id>      Preset scenario: burst | early | standard | endgame (default: standard)
  -a, --archetypes <csv>   Comma-separated archetypes or "all" (default: all)
                           Available: ${ARCHETYPE_IDS.join(", ")}
  -n, --seeds <N>          Monte Carlo seeds per archetype (overrides scenario default)
  -d, --duration <min>     Total simulated play time in minutes
  -c, --checkpoints <csv>  Snapshot minutes, e.g. 0,5,10,30,60,120
  -j, --jobs <N>           Parallel worker threads (default: auto CPU cores)
      --overrides <json>   Hypothetical tuning overrides, e.g. '{"starterCoins":60}'
      --trace              Print Seed #1 play-by-play action log per archetype
      --json               Output raw JSON report to stdout
  -o, --out <path>         Save JSON benchmark snapshot to file
      --compare <path>     Compare against a saved baseline JSON snapshot
  -h, --help               Show this help`);
}

function summarizeArchetypeRuns(aid, runs, finalCheckpoints, includeTrace) {
  const cpAgg = {};
  for (const m of finalCheckpoints) {
    cpAgg[m] = aggregateCheckpoint(runs, m);
  }
  const unlockTimeline = {};
  for (const pid of UNLOCKABLE_PACK_IDS) {
    const mins = runs.map((r) => r.unlockAt[pid]?.minute ?? null);
    const packs = runs.map((r) => r.unlockAt[pid]?.paidPacks ?? null);
    const reached = mins.filter((v) => v !== null).length;
    unlockTimeline[pid] = {
      reachedPct: round2((reached / runs.length) * 100),
      minute: summarizeNumbers(mins),
      paidPacks: summarizeNumbers(packs),
    };
  }
  const storyTimeline = {};
  for (const st of MAIN_STORY_EVENTS) {
    const mins = runs.map((r) => r.storyAt[st.id]?.minute ?? null);
    const reached = mins.filter((v) => v !== null).length;
    storyTimeline[st.id] = {
      order: st.order,
      title: st.title,
      reachedPct: round2((reached / runs.length) * 100),
      minute: summarizeNumbers(mins),
    };
  }
  return {
    id: aid,
    label: ARCHETYPES[aid].label,
    description: ARCHETYPES[aid].description,
    checkpoints: cpAgg,
    unlockTimeline,
    storyTimeline,
    passbook013: {
      minute: summarizeNumbers(runs.map((r) => r.passbook013At?.minute ?? null)),
      paidPacks: summarizeNumbers(runs.map((r) => r.passbook013At?.paidPacks ?? null)),
    },
    dice025: {
      minute: summarizeNumbers(runs.map((r) => r.dice025At?.minute ?? null)),
      paidPacks: summarizeNumbers(runs.map((r) => r.dice025At?.paidPacks ?? null)),
    },
    maxSimultaneousUnlocks: summarizeNumbers(runs.map((r) => r.maxSimultaneousUnlocks)),
    maxFreeBurstInMinute: summarizeNumbers(runs.map((r) => r.maxFreeBurstInMinute)),
    softlockErrors: runs.reduce((s, r) => s + r.softlockErrors, 0),
    sampleTrace: includeTrace ? runs.find((r) => r.seed === 1)?.trace || [] : [],
  };
}

export async function runBenchmarkParallel({
  scenario = "standard",
  archetypes = ARCHETYPE_IDS,
  seeds = undefined,
  duration = undefined,
  checkpoints = undefined,
  overrides = {},
  includeTrace = false,
  jobs = undefined,
} = {}) {
  const sc = SCENARIOS[scenario] || SCENARIOS.standard;
  const finalDuration = Number.isFinite(Number(duration)) ? Math.max(0, Math.floor(Number(duration))) : sc.duration;
  const finalSeeds = Number.isFinite(Number(seeds)) ? Math.max(1, Math.floor(Number(seeds))) : sc.seeds;
  const rawCps = Array.isArray(checkpoints) && checkpoints.length > 0 ? checkpoints : sc.checkpoints;
  const finalCheckpoints = Array.from(
    new Set(rawCps.map((m) => Math.max(0, Math.min(finalDuration, Math.floor(Number(m)))))),
  ).sort((a, b) => a - b);
  if (!finalCheckpoints.includes(finalDuration)) finalCheckpoints.push(finalDuration);

  const archList = (Array.isArray(archetypes) ? archetypes : [archetypes]).filter((id) => Boolean(ARCHETYPES[id]));
  if (archList.length === 0) throw new Error("No valid archetypes selected");

  const tasks = [];
  for (const aid of archList) {
    for (let s = 1; s <= finalSeeds; s += 1) {
      tasks.push({ aid, seed: s });
    }
  }
  const maxJobs = Number.isFinite(Number(jobs)) && Number(jobs) >= 1
    ? Math.floor(Number(jobs))
    : Math.min(8, typeof os.availableParallelism === "function" ? os.availableParallelism() : 4);
  const workerCount = Math.min(maxJobs, tasks.length);

  if (workerCount <= 1 || finalDuration === 0) {
    return runBenchmark({ scenario, archetypes: archList, seeds: finalSeeds, duration: finalDuration, checkpoints: finalCheckpoints, overrides, includeTrace });
  }

  // Round-robin shard tasks so heavy archetypes (e.g. relic_grinder) spread evenly across cores
  const shards = Array.from({ length: workerCount }, () => []);
  tasks.forEach((t, idx) => shards[idx % workerCount].push(t));

  const selfPath = fileURLToPath(import.meta.url);
  const shardResults = await Promise.all(
    shards.map(
      (shard) =>
        new Promise((resolve, reject) => {
          const w = new Worker(selfPath, {
            workerData: {
              shard,
              duration: finalDuration,
              checkpoints: finalCheckpoints,
              overrides,
              includeTrace,
            },
          });
          w.once("message", resolve);
          w.once("error", reject);
        }),
    ),
  );

  const runsByArch = Object.fromEntries(archList.map((aid) => [aid, []]));
  for (const list of shardResults) {
    for (const run of list) runsByArch[run.archetype].push(run);
  }
  for (const aid of archList) runsByArch[aid].sort((a, b) => a.seed - b.seed);

  const results = {};
  for (const aid of archList) {
    results[aid] = summarizeArchetypeRuns(aid, runsByArch[aid], finalCheckpoints, includeTrace);
  }

  const report = {
    meta: {
      scenario: sc.id,
      scenarioName: sc.name,
      duration: finalDuration,
      checkpoints: finalCheckpoints,
      seeds: finalSeeds,
      overrides,
      generatedAt: new Date().toISOString(),
    },
    archetypes: results,
    health: [],
  };
  report.health = evaluateHealth(report);
  return report;
}

if (!isMainThread && workerData?.shard) {
  const { shard, duration, checkpoints, overrides, includeTrace } = workerData;
  const out = shard.map(({ aid, seed }) =>
    simulatePlayer({
      archetype: aid,
      seed,
      duration,
      checkpoints,
      overrides,
      recordTrace: includeTrace && seed === 1,
    }),
  );
  parentPort?.postMessage(out);
} else if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  const opts = parseCliArgs(process.argv.slice(2));
  if (opts.help) {
    printHelp();
    process.exit(0);
  }
  const report = await runBenchmarkParallel({
    scenario: opts.scenario,
    archetypes: opts.archetypes,
    seeds: opts.seeds,
    duration: opts.duration,
    checkpoints: opts.checkpoints,
    overrides: opts.overrides,
    includeTrace: opts.trace,
    jobs: opts.jobs,
  });

  if (opts.out) {
    const outPath = path.resolve(opts.out);
    fs.mkdirSync(path.dirname(outPath), { recursive: true });
    fs.writeFileSync(outPath, JSON.stringify(report, null, 2), "utf8");
  }

  let comparison = null;
  if (opts.compare) {
    const base = JSON.parse(fs.readFileSync(path.resolve(opts.compare), "utf8"));
    comparison = compareBenchmarks(report, base);
  }

  if (opts.json) {
    console.log(JSON.stringify(comparison ? { report, comparison } : report, null, 2));
  } else {
    console.log(formatMarkdownReport(report, comparison));
  }
}
