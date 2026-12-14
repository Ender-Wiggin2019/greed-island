#!/usr/bin/env node

/*
 * Greed Island V2 — bounded economy stress loop
 *
 * This is deliberately narrower than tools/benchmark-sim.mjs.  It starts from
 * a matched, already-established in-memory profile, opens exactly 220 paid
 * relic (basic) packs, consumes any free vouchers produced along the way, and
 * settles journeys and Roaming Ruby claims whenever the real rules say they
 * are ready.  It never reads or writes a save.
 */

import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

export const BALANCE_LOOP_SCHEMA = "greed-island.v2.balance-loop.v1";
export const PURCHASES_PER_RUN = 220;
export const DEFAULT_INITIAL_COINS = 150_000;
export const DEFAULT_NOW = Date.UTC(2026, 11, 14, 17);

const THIS_FILE = fileURLToPath(import.meta.url);
const DEFAULT_ROOT = resolve(dirname(THIS_FILE), "..");
const STARTING_FIXED_IDS = Object.freeze([
  "022", "013", "025", "263", "076", "011", "018", "081", "048", "074", "089",
]);
const MAX_UNIQUE_STARTING_CARDS = 60;
const MAX_FREE_PACKS = 1_500;
const MAX_JOURNEYS = 600;
const MAX_LOOP_STEPS = 8_000;

/**
 * The targeted comparison.  `moveRuby` models the original exploit's
 * deliberate position change after each journey.  The four-card variant
 * swaps 263 and 076, while the three-card variant rotates 076 with its next
 * neighbour so the engine sees a genuine slot move on every journey.
 */
export const BALANCE_SCENARIOS = Object.freeze({
  villager: Object.freeze({
    id: "villager",
    label: "263 健康的村民（单卡）",
    deck: Object.freeze(["263"]),
    moveRuby: false,
  }),
  combo: Object.freeze({
    id: "combo",
    label: "076 + 011 + 018（流浪组合）",
    deck: Object.freeze(["076", "011", "018"]),
    moveRuby: true,
  }),
  combo_villager: Object.freeze({
    id: "combo_villager",
    label: "263 + 076 + 011 + 018（组合并带村民）",
    deck: Object.freeze(["263", "076", "011", "018"]),
    moveRuby: true,
  }),
  six_ordered: Object.freeze({
    id: "six_ordered",
    label: "081 + 048 + 263 + 076 + 011 + 018（六卡顺序，换位）",
    deck: Object.freeze(["081", "048", "263", "076", "011", "018"]),
    moveRuby: true,
  }),
  six_scrambled: Object.freeze({
    id: "six_scrambled",
    label: "263 + 076 + 011 + 018 + 081 + 048（六卡调序，换位）",
    deck: Object.freeze(["263", "076", "011", "018", "081", "048"]),
    moveRuby: true,
  }),
  six_static: Object.freeze({
    id: "six_static",
    label: "081 + 048 + 263 + 076 + 011 + 018（六卡顺序，原位）",
    deck: Object.freeze(["081", "048", "263", "076", "011", "018"]),
    moveRuby: false,
  }),
});

function int(value, fallback = 0) {
  const n = Math.floor(Number(value));
  return Number.isFinite(n) ? n : fallback;
}
function round2(value) {
  return Number((Number(value) || 0).toFixed(2));
}
function percentile(values, p) {
  if (!values.length) return null;
  const ordered = [...values].sort((a, b) => a - b);
  const index = Math.min(ordered.length - 1, Math.max(0, Math.floor((ordered.length - 1) * p)));
  return round2(ordered[index]);
}

/** Same small PRNG used by the general benchmark, kept local for snapshots. */
export function mulberry32(seed) {
  let a = int(seed) >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function moduleUrl(root, relativePath) {
  return pathToFileURL(resolve(root, relativePath)).href;
}

async function loadEngine(root) {
  const [adventure, rules, eventEngine] = await Promise.all([
    import(moduleUrl(root, "src/adventure-actions.js")),
    import(moduleUrl(root, "src/game-rules.js")),
    import(moduleUrl(root, "src/domain/event-engine.ts")),
  ]);
  const rawCatalog = JSON.parse(readFileSync(resolve(root, "data/cards.json"), "utf8"));
  if (!Array.isArray(rawCatalog) || rawCatalog.length === 0) {
    throw new Error(`Card catalog is empty: ${resolve(root, "data/cards.json")}`);
  }
  const catalog = rawCatalog.map((card) => ({ ...card, id: String(card.id) }));
  const catalogById = new Map(catalog.map((card) => [String(card.id), card]));
  const packs = rules.packConfigs();
  const basic = packs.find((pack) => pack.id === "relic");
  if (!basic) throw new Error("Current engine does not expose the relic/basic pack");
  if (!Array.isArray(eventEngine.MAIN_STORY_EVENTS) || eventEngine.MAIN_STORY_EVENTS.length === 0) {
    throw new Error("Current engine does not expose main-story event definitions");
  }
  return {
    ...adventure,
    ...rules,
    MAIN_STORY_EVENTS: eventEngine.MAIN_STORY_EVENTS,
    catalog,
    catalogById,
    packs,
    basic,
  };
}

function normalizeSeeds(input) {
  if (Array.isArray(input)) {
    const seeds = input.map((seed) => int(seed, NaN));
    if (!seeds.length || seeds.some((seed) => !Number.isInteger(seed))) {
      throw new TypeError("seeds must be a non-empty integer array");
    }
    return seeds;
  }
  const count = int(input === undefined ? 30 : input, NaN);
  if (!Number.isInteger(count) || count < 1 || count > 10_000) {
    throw new RangeError("seeds must be an integer from 1 through 10000");
  }
  return Array.from({ length: count }, (_, index) => index + 1);
}

function normalizeScenarioIds(input) {
  if (input === undefined || input === null || input === "") return Object.keys(BALANCE_SCENARIOS);
  const values = Array.isArray(input) ? input : String(input).split(",");
  const ids = values.map((value) => String(value).trim()).filter(Boolean);
  if (!ids.length) throw new TypeError("scenarios must contain at least one scenario id");
  for (const id of ids) {
    if (!BALANCE_SCENARIOS[id]) throw new RangeError(`unknown balance scenario: ${id}`);
  }
  return [...new Set(ids)];
}

function makeStartingCollection({ engine, seed, scenario }) {
  const owned = new Set([...STARTING_FIXED_IDS, ...scenario.deck]);
  const random = mulberry32(9_000 + seed);
  let attempts = 0;
  while (owned.size < MAX_UNIQUE_STARTING_CARDS) {
    if (++attempts > 20_000) throw new Error("Unable to construct the bounded starting collection");
    const draw = engine.drawPack(
      engine.catalog,
      engine.basic,
      random,
      undefined,
      { ownedCardIds: owned, priorPaidOpenings: 200 },
    );
    const card = draw?.[0];
    if (!card?.id) throw new Error("Basic pack did not produce a starting card");
    owned.add(String(card.id));
  }
  return {
    owned,
    collection: Object.fromEntries([...owned].map((id) => [`${id}|normal`, 1])),
  };
}

function createContext({ engine, seed, scenario, now, initialCoins }) {
  const { owned, collection } = makeStartingCollection({ engine, seed, scenario });
  const raw = {
    schemaVersion: 6,
    growthVersion: 2,
    unlockedPacks: engine.packs.map((pack) => pack.id),
    firstSpellPackOpened: true,
    firstSpellDuelCompleted: true,
    stats: {
      eventsDone: 45,
      widgetActions: 90,
      widgetCoinsTotal: 1_500,
      packCoinsSpent: 3_000,
    },
    eventGauge: {
      max: 220,
      current: 0,
      completedMainStoryIds: engine.MAIN_STORY_EVENTS.map((event) => event.id),
    },
  };
  const ctx = {
    catalog: engine.catalog,
    catalogById: engine.catalogById,
    now,
    collection,
    coins: initialCoins,
    luck: 0,
    // The profile is already past the 220 threshold; this counter is only
    // used by pack-ladder/story facts and is never persisted.
    paidPacksCount: 300,
    random: mulberry32(seed),
  };
  ctx.bookState = engine.prepareBookState(raw, ctx).bookState;
  engine.applyDeckSave(ctx.bookState, scenario.deck, ctx);
  assert.deepEqual(ctx.bookState.deck, scenario.deck);
  assert.equal(ctx.bookState.eventGauge.max, 220);
  assert.equal(ctx.bookState.eventGauge.current, 0);
  return { ctx, owned };
}

function settle(ctx, result, engine) {
  ctx.collection = engine.applyCollectionDelta(ctx.collection, result.collectionDelta);
  ctx.coins += int(result.coinDelta);
  ctx.luck = int(result.nextLuck);
  if (ctx.coins < 0) throw new Error("Balance loop crossed a negative wallet despite full funding");
}

function nextFreePack(bookState, packs, blocked) {
  for (const pack of packs) {
    if (blocked.has(pack.id)) continue;
    if (int(bookState.freePacks?.[pack.id]) > 0) return pack;
  }
  return null;
}

function moveRubyDeck(deck) {
  const next = [...deck];
  const ruby = next.indexOf("076");
  if (ruby < 0 || next.length < 2) return next;
  const villager = next.indexOf("263");
  if (villager >= 0) {
    [next[ruby], next[villager]] = [next[villager], next[ruby]];
    return next;
  }
  const neighbour = (ruby + 1) % next.length;
  [next[ruby], next[neighbour]] = [next[neighbour], next[ruby]];
  return next;
}

function recordAction(row, source, result, ctx, engine) {
  settle(ctx, result, engine);
  row[source] += int(result.coinDelta);
}

function drainJourney({ engine, ctx, row, scenario, blockedFreePacks }) {
  let eventSteps = 0;
  while (ctx.bookState.eventGauge?.ready) {
    if (++row.journeys > MAX_JOURNEYS) throw new Error("Journey loop exceeded the safety bound");
    const eventResult = engine.applyAdventureAction("events/trigger", {}, ctx);
    recordAction(row, "eventCoinDelta", eventResult, ctx, engine);
    const journey = eventResult.response?.journey || {};
    row.eventKinds[journey.kind || journey.nature || "unknown"] =
      (row.eventKinds[journey.kind || journey.nature || "unknown"] || 0) + 1;

    // The targeted decks do not contain 024, but keep the guard explicit so
    // an alternate snapshot cannot leave a preview unresolved forever.
    if (journey.kind === "tv_preview") {
      const confirmResult = engine.applyAdventureAction("events/trigger", { tvAction: "confirm" }, ctx);
      recordAction(row, "eventCoinDelta", confirmResult, ctx, engine);
      const confirmed = confirmResult.response?.journey || {};
      row.eventKinds[confirmed.kind || confirmed.nature || "unknown"] =
        (row.eventKinds[confirmed.kind || confirmed.nature || "unknown"] || 0) + 1;
    }

    while (ctx.bookState.adventure?.battle) {
      if (++eventSteps > MAX_JOURNEYS * 20) throw new Error("Battle loop exceeded the safety bound");
      const battleResult = engine.applyAdventureAction("battle/action", { kind: "flee" }, ctx);
      recordAction(row, "battleCoinDelta", battleResult, ctx, engine);
      row.battleActions += 1;
    }

    // Ruby payout is a real widget interaction. It is deliberately claimed
    // only after the journey has created a positive balance in the widget.
    if (ctx.bookState.deck?.includes("076") && (int(ctx.bookState.widgets?.["076"]?.custom?.roamCoins) > 0 ||
      int(ctx.bookState.widgets?.["076"]?.custom?.pendingReturn) > 0)) {
      const bountyResult = engine.applyAdventureAction("widgets/interact", { cardId: "076", action: "primary" }, ctx);
      recordAction(row, "bountyCoinDelta", bountyResult, ctx, engine);
      row.bountyClaims += 1;
    }

    if (scenario.moveRuby && ctx.bookState.deck?.includes("076")) {
      const nextDeck = moveRubyDeck(ctx.bookState.deck);
      if (nextDeck.some((id, index) => id !== ctx.bookState.deck[index])) {
        engine.applyDeckSave(ctx.bookState, nextDeck, ctx);
        row.rubyMoves += 1;
      }
    }
    if (++eventSteps > MAX_JOURNEYS * 20) throw new Error("Event drain exceeded the safety bound");
  }
  void blockedFreePacks;
}

function runScenario({ engine, seed, scenario, now, initialCoins }) {
  const { ctx } = createContext({ engine, seed, scenario, now, initialCoins });
  const row = {
    seed,
    paidPacks: 0,
    freePacks: 0,
    spent: 0,
    packCoinDelta: 0,
    paidPackCoinDelta: 0,
    freePackCoinDelta: 0,
    eventCoinDelta: 0,
    battleCoinDelta: 0,
    bountyCoinDelta: 0,
    journeys: 0,
    bountyClaims: 0,
    rubyMoves: 0,
    battleActions: 0,
    eventKinds: {},
    initialCoins,
    finalCoins: initialCoins,
    net: 0,
    sustained: false,
    profitable: false,
    freePackIds: {},
    blockedFreePacks: {},
  };
  const blockedFreePacks = new Set();
  let steps = 0;

  while (row.paidPacks < PURCHASES_PER_RUN || nextFreePack(ctx.bookState, engine.packs, blockedFreePacks)) {
    if (++steps > MAX_LOOP_STEPS) throw new Error("Balance loop exceeded the global safety bound");
    if (row.freePacks > MAX_FREE_PACKS) throw new Error("Free-pack chain exceeded the safety bound");
    const gift = nextFreePack(ctx.bookState, engine.packs, blockedFreePacks);
    if (!gift && row.paidPacks >= PURCHASES_PER_RUN) break;
    const pack = gift || engine.basic;
    let result;
    try {
      result = engine.resolvePackOpen({ ...ctx, pack });
    } catch (error) {
      if (gift && ["FULL_ART_EXHAUSTED", "PACK_UNAVAILABLE", "STEREO_ART_EXHAUSTED", "STEREO_ART_SEVERED", "FULL_ART_SEVERED"].includes(error?.code)) {
        blockedFreePacks.add(gift.id);
        row.blockedFreePacks[gift.id] = (row.blockedFreePacks[gift.id] || 0) + int(ctx.bookState.freePacks?.[gift.id]);
        continue;
      }
      throw error;
    }
    settle(ctx, result, engine);
    row.packCoinDelta += int(result.coinDelta);
    if (result.freePackUsed) {
      row.freePacks += 1;
      row.freePackIds[pack.id] = (row.freePackIds[pack.id] || 0) + 1;
      row.freePackCoinDelta += int(result.coinDelta);
    } else {
      row.paidPacks += 1;
      ctx.paidPacksCount += 1;
      row.spent += int(result.chargeCost);
      row.paidPackCoinDelta += int(result.coinDelta);
    }
    if (++steps > MAX_LOOP_STEPS) throw new Error("Balance loop exceeded the global safety bound");

    drainJourney({ engine, ctx, row, scenario, blockedFreePacks });
  }

  row.finalCoins = ctx.coins;
  row.net = row.finalCoins - row.initialCoins;
  row.sustained = row.paidPacks === PURCHASES_PER_RUN;
  row.profitable = row.net > 0;
  row.accountingNet = row.packCoinDelta + row.eventCoinDelta + row.battleCoinDelta + row.bountyCoinDelta;
  if (row.net !== row.accountingNet) {
    throw new Error(`Wallet accounting mismatch for seed ${seed}: ${row.net} !== ${row.accountingNet}`);
  }
  return row;
}

function summarizeRuns(runs) {
  const nets = runs.map((run) => run.net);
  const mean = nets.reduce((sum, value) => sum + value, 0) / Math.max(1, nets.length);
  const sustained = runs.filter((run) => run.sustained).length;
  const profitable = runs.filter((run) => run.profitable).length;
  return {
    sampleCount: runs.length,
    meanNetPer220: round2(mean),
    p50: percentile(nets, 0.5),
    p95: percentile(nets, 0.95),
    p50NetPer220: percentile(nets, 0.5),
    p95NetPer220: percentile(nets, 0.95),
    sustainRate: round2(sustained / Math.max(1, runs.length)),
    profitRate: round2(profitable / Math.max(1, runs.length)),
    sustainedRuns: sustained,
    profitableRuns: profitable,
    runs,
  };
}

/**
 * Run the bounded stress test against the current source tree or an alternate
 * source snapshot.
 *
 * @param {Object} [options]
 * @param {string} [options.root] alternate greed-island source root
 * @param {number|number[]} [options.seeds=30] count (1..10000) or explicit seed list
 * @param {string|string[]} [options.scenarios] scenario ids; defaults to all targeted controls
 * @returns {Promise<Object>} JSON-safe benchmark-gate result
 */
export async function runBalanceLoop(options = {}) {
  const root = resolve(options.root || DEFAULT_ROOT);
  if (!existsSync(resolve(root, "src/adventure-actions.js"))) {
    throw new Error(`Source root is missing src/adventure-actions.js: ${root}`);
  }
  const seeds = normalizeSeeds(options.seeds);
  const scenarioIds = normalizeScenarioIds(options.scenarios);
  const now = Number.isFinite(Number(options.now)) ? Number(options.now) : DEFAULT_NOW;
  const initialCoins = Number.isFinite(Number(options.initialCoins))
    ? Math.max(0, Math.floor(Number(options.initialCoins)))
    : DEFAULT_INITIAL_COINS;
  if (initialCoins < PURCHASES_PER_RUN * 10) {
    throw new RangeError(`initialCoins must fund at least ${PURCHASES_PER_RUN * 10} basic-pack coins`);
  }
  const engine = await loadEngine(root);
  const scenarioResults = {};
  for (const scenarioId of scenarioIds) {
    const scenario = BALANCE_SCENARIOS[scenarioId];
    const runs = seeds.map((seed) => runScenario({ engine, seed, scenario, now, initialCoins }));
    scenarioResults[scenarioId] = {
      id: scenario.id,
      label: scenario.label,
      deck: [...scenario.deck],
      moveRuby: scenario.moveRuby,
      ...summarizeRuns(runs),
    };
  }
  return {
    schema: BALANCE_LOOP_SCHEMA,
    sourceRoot: root,
    sampleCount: seeds.length,
    seeds: [...seeds],
    purchasesPerRun: PURCHASES_PER_RUN,
    initialCoins,
    scenarios: scenarioResults,
    methodology: {
      pack: "relic",
      paidPurchases: PURCHASES_PER_RUN,
      freeVouchers: "consumed when available; they do not count toward paidPurchases",
      startingProfile: "60 unique normal cards, all eight main-story chapters complete, 45 prior journeys, event threshold 220",
      elapsedTime: "none; one fixed timestamp is passed to every engine call",
      events: "trigger every ready journey, flee battles, claim ready 076 Ruby bounty, then apply the configured real deck move",
      timedProduction: "not claimed; no elapsed-time income is included",
      random: "mulberry32 seed; matched starting collection uses 9000 + seed, run actions use seed",
      quantiles: "sorted values at floor((n - 1) * p); p50 and p95",
      rates: "decimal fractions over runs; sustain means exactly 220 paid packs, profit means net > 0",
      persistence: "in-memory only; no save, network, or personal-data access",
    },
  };
}

function parseCli(argv) {
  const options = {};
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === "--root") options.root = argv[++i];
    else if (arg === "--seeds") options.seeds = argv[++i];
    else if (arg === "--scenario" || arg === "--scenarios") options.scenarios = argv[++i];
    else if (arg.startsWith("--root=")) options.root = arg.slice("--root=".length);
    else if (arg.startsWith("--seeds=")) options.seeds = arg.slice("--seeds=".length);
    else if (arg.startsWith("--scenario=")) options.scenarios = arg.slice("--scenario=".length);
    else if (arg.startsWith("--scenarios=")) options.scenarios = arg.slice("--scenarios=".length);
    else if (arg === "--help" || arg === "-h") {
      options.help = true;
    } else {
      throw new Error(`Unknown option: ${arg}`);
    }
  }
  return options;
}

if (resolve(process.argv[1] || "") === THIS_FILE) {
  try {
    const options = parseCli(process.argv.slice(2));
    if (options.help) {
      console.log("Usage: node tools/balance-loop.mjs [--seeds 30] [--root /path/to/greed-island] [--scenarios villager,combo,combo_villager,six_ordered,six_scrambled,six_static]");
    } else {
      const report = await runBalanceLoop(options);
      console.log(JSON.stringify(report, null, 2));
    }
  } catch (error) {
    console.error(error?.stack || error);
    process.exitCode = 1;
  }
}
