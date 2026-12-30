/* ============================================================================
 * Greed Island V2 — Malignant-Bug Invariant Checker (Layer 1)
 *
 * Only enforces objective, non-negotiable bug invariants (INV-1..INV-5).
 * Never enforces subjective balance/pacing thresholds so gameplay stays free
 * to iterate.
 * ============================================================================ */

import assert from "node:assert/strict";
import { CARD_CATALOG } from "../../src/domain/cards-catalog.ts";
import { BOOK_MAX_CARDS } from "../../src/domain/book-limits.ts";
import { isGrowthTracked } from "../../src/domain/card-growth.ts";
import { isConsumableCard } from "../../src/domain/consumables.ts";
import { evaluateBookPipeline } from "../../src/domain/book-pipeline.ts";
import { countBattleSpells } from "../../src/domain/duel-engine.ts";
import { evaluateActiveBuffs, evaluateWidgetViews } from "../../src/domain/widgets-engine.ts";
import { basePagesFor } from "../../src/book-engine.js";
import { RESERVED_EVENT_CARD_IDS } from "../../src/pack-ladder.js";
import { createMemorySnapshotStore } from "../../src/storage/index.js";
import { createLocalGameApi } from "../../src/storage/local-game-api.js";

export const CATALOG = CARD_CATALOG.map((c) => ({ ...c, id: String(c.id) }));
export const CATALOG_BY_ID = new Map(CATALOG.map((c) => [c.id, c]));

export const DEFAULT_VERIFY_NOW = Date.UTC(2026, 11, 14, 17, 0, 0);

/** Deterministic PRNG shared across verification suites. */
export function mulberry32(seed) {
  let a = (Number(seed) || 1) >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function cloneState(value) {
  return structuredClone(value);
}

/** Read a deep copy of the active persisted profile from an in-memory store. */
export async function readProfileSnapshot(store, profileId = "verify") {
  const raw = await store.get();
  const profile = raw?.profiles?.[profileId] ?? raw?.profiles?.[raw?.activeProfileId];
  return profile ? cloneState(profile) : null;
}

/** Build a fresh in-memory local API harness with controllable clock & RNG. */
export function createVerifyHarness({
  profileId = "verify",
  coins = 100,
  luck = 0,
  collection = { "022|normal": 1 },
  bookState = {},
  extraProfile = {},
  seed = 1,
  startNow = DEFAULT_VERIFY_NOW,
} = {}) {
  let clock = startNow;
  const random = mulberry32(seed);
  const initialState = {
    version: 2,
    activeProfileId: profileId,
    revision: 1,
    profiles: {
      [profileId]: {
        id: profileId,
        kind: "guest",
        username: null,
        usernameNorm: null,
        passwordHash: null,
        coins,
        luck,
        coinAccrualAt: startNow,
        starterClaimed: true,
        starterWelcomeGranted: true,
        collection: cloneState(collection),
        bookState: {
          schemaVersion: 6,
          growthVersion: 2,
          bookVersion: 2,
          rulesVersion: 4,
          deck: [],
          cardAffixes: {},
          unlockedPacks: ["relic"],
          freePacks: {},
          tutorial: { step: "done" },
          ...cloneState(bookState),
        },
        openings: [],
        idempotency: {},
        createdAt: startNow,
        updatedAt: startNow,
        ...cloneState(extraProfile),
      },
    },
  };
  const store = createMemorySnapshotStore(initialState);
  const api = createLocalGameApi({
    store,
    now: () => clock,
    random,
  });
  return {
    api,
    store,
    profileId,
    now: () => clock,
    setNow: (ms) => { clock = ms; },
    tick: (ms) => { clock += ms; },
    snapshot: () => readProfileSnapshot(store, profileId),
  };
}

export function ownedCardIdsOf(collection = {}) {
  const owned = new Set();
  for (const [key, copies] of Object.entries(collection || {})) {
    if (Number(copies) > 0) {
      const [id] = key.split("|");
      if (id) owned.add(id);
    }
  }
  return owned;
}

export function altCardIdsOf(collection = {}) {
  const alts = new Set();
  for (const [key, copies] of Object.entries(collection || {})) {
    if (Number(copies) > 0 && key.endsWith("|alt")) {
      alts.add(key.slice(0, -4));
    }
  }
  return alts;
}

export function summarizeProfile(profile) {
  if (!profile) return null;
  const bs = profile.bookState || {};
  return {
    coins: profile.coins,
    luck: profile.luck,
    deckLen: Array.isArray(bs.deck) ? bs.deck.length : 0,
    unlockedPacks: Array.isArray(bs.unlockedPacks) ? bs.unlockedPacks.length : 0,
    uniqueOwned: ownedCardIdsOf(profile.collection).size,
    catalogUnlocked: Array.isArray(bs.catalogUnlocked) ? bs.catalogUnlocked.length : 0,
    eventsDone: bs.stats?.eventsDone ?? 0,
    inBattle: Boolean(bs.adventure?.battle),
    inEvent: Boolean(bs.adventure?.event),
  };
}

function fail(code, message, context) {
  const details = JSON.stringify(context, null, 2);
  assert.fail(`[${code}] ${message}\nContext:\n${details}`);
}

/**
 * Assert that a rejected API call did not mutate any persisted profile state.
 * Catches partial writes, leaked cooldown resets, or consumed charges on error.
 */
export function assertAtomicRollback(before, after, actionMeta = {}) {
  try {
    assert.deepStrictEqual(after, before);
  } catch (err) {
    fail("INV-5-ATOMIC-ROLLBACK", "Rejected API action mutated persisted profile state", {
      action: actionMeta,
      before: summarizeProfile(before),
      after: summarizeProfile(after),
      diff: err.message.slice(0, 600),
    });
  }
}

/**
 * Check all core malignant-bug invariants (INV-1..INV-5) after any state transition.
 *
 * @param {object | null} before - Persisted profile snapshot before the action (optional for static checks)
 * @param {object} after - Persisted profile snapshot after the action
 * @param {object} [actionMeta] - Context describing the route/body/response
 * @param {object} [ctx] - Extra evaluation context ({ now })
 */
export function assertStateInvariants(before, after, actionMeta = {}, ctx = {}) {
  const now = ctx.now ?? after?.updatedAt ?? DEFAULT_VERIFY_NOW;
  const compactAction = {
    route: actionMeta.route,
    body: actionMeta.body,
    seed: actionMeta.seed,
    step: actionMeta.step,
  };
  const diag = (extra = {}) => ({
    action: compactAction,
    before: summarizeProfile(before),
    after: summarizeProfile(after),
    ...extra,
  });

  if (!after || typeof after !== "object") {
    fail("INV-1-PROFILE-MISSING", "Persisted profile is missing after action", diag());
  }
  const bs = after.bookState || {};

  /* ---------- INV-1: Numeric & Ledger Integrity ---------- */
  if (!Number.isSafeInteger(after.coins) || after.coins < 0) {
    fail("INV-1-COINS", `Invalid coins value: ${after.coins}`, diag({ coins: after.coins }));
  }
  if (!Number.isFinite(after.luck) || after.luck < 0) {
    fail("INV-1-LUCK", `Invalid luck value: ${after.luck}`, diag({ luck: after.luck }));
  }
  for (const [key, qty] of Object.entries(after.collection || {})) {
    if (!Number.isSafeInteger(qty) || qty < 0) {
      fail("INV-1-COLLECTION", `Invalid collection count for ${key}: ${qty}`, diag({ key, qty }));
    }
  }
  for (const [cid, exp] of Object.entries(bs.cardExp || {})) {
    if (!Number.isFinite(exp) || exp < 0) {
      fail("INV-1-CARD-EXP", `Invalid cardExp for ${cid}: ${exp}`, diag({ cid, exp }));
    }
  }
  for (const [pid, qty] of Object.entries(bs.freePacks || {})) {
    if (!Number.isSafeInteger(qty) || qty < 0 || qty > 999) {
      fail("INV-1-FREE-PACKS", `Invalid freePacks count for ${pid}: ${qty}`, diag({ pid, qty }));
    }
  }
  for (const [cid, stock] of Object.entries(bs.consumables || {})) {
    if (!stock || typeof stock !== "object") {
      fail("INV-1-CONSUMABLE-SHAPE", `Corrupted consumable entry for ${cid}`, diag({ cid, stock }));
    }
    if (!Number.isSafeInteger(stock.remaining) || stock.remaining < 0) {
      fail("INV-1-CONSUMABLE-REM", `Negative/non-int remaining for ${cid}: ${stock.remaining}`, diag({ cid, stock }));
    }
    if (!Number.isSafeInteger(stock.max) || stock.max < 1) {
      fail("INV-1-CONSUMABLE-MAX", `Invalid max charges for ${cid}: ${stock.max}`, diag({ cid, stock }));
    }
    if (stock.remaining > stock.max) {
      fail("INV-1-CONSUMABLE-OVERFLOW", `Consumable ${cid} remaining (${stock.remaining}) > max (${stock.max})`, diag({ cid, stock }));
    }
  }
  if (bs.eventGauge) {
    const cur = Number(bs.eventGauge.current);
    const max = Number(bs.eventGauge.max);
    if (!Number.isFinite(cur) || cur < 0 || !Number.isFinite(max) || max <= 0) {
      fail("INV-1-EVENT-GAUGE", "Corrupted eventGauge", diag({ eventGauge: bs.eventGauge }));
    }
  }
  if (bs.economy && typeof bs.economy === "object") {
    for (const [k, v] of Object.entries(bs.economy)) {
      if (typeof v === "number" && (!Number.isFinite(v) || v < 0)) {
        fail("INV-1-ECONOMY", `Invalid economy.${k}: ${v}`, diag({ economy: bs.economy }));
      }
    }
  }
  if (actionMeta.expectedPackCost !== undefined && actionMeta.response) {
    const resp = actionMeta.response;
    if (resp.freePackUsed) {
      if (resp.cost !== 0) {
        fail("INV-1-FREE-PACK-COST", `Free voucher pack charged ${resp.cost} coins`, diag({ cost: resp.cost }));
      }
    } else if (!resp.replayed && resp.cost !== actionMeta.expectedPackCost) {
      fail("INV-1-PAID-PACK-COST", `Paid pack charged ${resp.cost} instead of quote ${actionMeta.expectedPackCost}`, diag({
        charged: resp.cost,
        expected: actionMeta.expectedPackCost,
      }));
    }
  }

  /* ---------- INV-2: Growth Source Isolation & Monotonicity ---------- */
  if (before) {
    const beforeExp = before.bookState?.cardExp || {};
    const afterExp = bs.cardExp || {};
    const allExpIds = new Set([...Object.keys(beforeExp), ...Object.keys(afterExp)]);
    for (const cid of allExpIds) {
      if (!isGrowthTracked(cid)) continue;
      const bVal = Math.max(0, Math.floor(Number(beforeExp[cid]) || 0));
      const aVal = Math.max(0, Math.floor(Number(afterExp[cid]) || 0));
      if (aVal < bVal) {
        fail("INV-2-EXP-REGRESSED", `Permanent cardExp decreased for ${cid}: ${bVal} -> ${aVal}`, diag({ cid, bVal, aVal }));
      }
      if (actionMeta.forbidCardGrowth && aVal > bVal) {
        fail("INV-2-UNINTENDED-EXP", `Non-growth action increased cardExp for ${cid}: ${bVal} -> ${aVal}`, diag({ cid, bVal, aVal }));
      }
    }
  }

  /* ---------- INV-3: Catalog Monotonicity & Forbidden Card Isolation ---------- */
  if (before) {
    const beforeBs = before.bookState || {};
    for (const field of ["catalogUnlocked", "catalogAltUnlocked", "catalogStereoUnlocked"]) {
      const prevList = Array.isArray(beforeBs[field]) ? beforeBs[field] : [];
      const nextSet = new Set(Array.isArray(bs[field]) ? bs[field] : []);
      for (const id of prevList) {
        if (!nextSet.has(id)) {
          fail("INV-3-CATALOG-LOST", `${field} lost recorded card ${id}`, diag({ field, id }));
        }
      }
    }

    const beforeOwned = ownedCardIdsOf(before.collection);
    const afterOwned = ownedCardIdsOf(after.collection);
    const newlyOwned = [...afterOwned].filter((id) => !beforeOwned.has(id));

    if (actionMeta.forbidGmCards) {
      for (const id of newlyOwned) {
        if (CATALOG_BY_ID.get(id)?.type === "gm") {
          fail("INV-3-GM-LEAK", `Non-GM action leaked GM card ${id} into collection`, diag({ id }));
        }
      }
      for (const c of actionMeta.grantedCards || []) {
        const cid = String(c?.id || c?.cardId || "");
        if (cid && CATALOG_BY_ID.get(cid)?.type === "gm") {
          fail("INV-3-GM-GRANT", `Non-GM action granted GM card ${cid}`, diag({ card: c }));
        }
      }
    }

    if (actionMeta.forbidUnownedReserved) {
      const prevRecorded = new Set([
        ...beforeOwned,
        ...((beforeBs.catalogUnlocked || []).map(String)),
      ]);
      for (const id of newlyOwned) {
        if (RESERVED_EVENT_CARD_IDS.has(id) && !prevRecorded.has(id)) {
          fail("INV-3-RESERVED-LEAK", `Action leaked unowned reserved event card ${id}`, diag({ id }));
        }
      }
      for (const c of actionMeta.grantedCards || []) {
        const cid = String(c?.id || c?.cardId || "");
        if (cid && RESERVED_EVENT_CARD_IDS.has(cid) && !prevRecorded.has(cid)) {
          fail("INV-3-RESERVED-GRANT", `Action granted unowned reserved event card ${cid}`, diag({ card: c }));
        }
      }
    }
  }

  /* ---------- INV-4: Book! Limits, Consumables & Pipeline ---------- */
  const deck = Array.isArray(bs.deck) ? bs.deck : [];
  if (deck.length > BOOK_MAX_CARDS) {
    fail("INV-4-BOOK-CAP", `Deck length ${deck.length} exceeds BOOK_MAX_CARDS (${BOOK_MAX_CARDS})`, diag({ deckLen: deck.length }));
  }
  if (new Set(deck).size !== deck.length) {
    fail("INV-4-DECK-DUPES", "Deck contains duplicate card IDs", diag({ deck }));
  }
  const afterOwned = ownedCardIdsOf(after.collection);
  for (const cid of deck) {
    if (!afterOwned.has(cid)) {
      fail("INV-4-GHOST-DECK-CARD", `Deck contains unowned card ${cid}`, diag({ cid, deck }));
    }
  }

  if (before) {
    const beforeOwned = ownedCardIdsOf(before.collection);
    for (const cid of beforeOwned) {
      if (!isConsumableCard(cid)) continue;
      if (!afterOwned.has(cid)) {
        fail("INV-4-CONSUMABLE-DELETED", `Consumable ${cid} disappeared from collection instead of staying at 0/max`, diag({
          cid,
          stock: bs.consumables?.[cid],
        }));
      }
    }
  }

  const afterAlts = altCardIdsOf(after.collection);
  const ownedRegular = [...afterOwned].filter((id) => CATALOG_BY_ID.get(id)?.type !== "gm").length;
  const basePages = basePagesFor(ownedRegular);

  let pipeline;
  try {
    pipeline = evaluateBookPipeline({
      deck,
      basePages,
      cardExp: bs.cardExp || {},
      v5Affixes: bs.v5Affixes || {},
      widgets: bs.widgets || {},
      activeOverlays: bs.activeOverlays || [],
      altCardIds: afterAlts,
      cushionTargetId: bs.cushionTargetId ?? null,
      now,
    });
  } catch (err) {
    fail("INV-4-PIPELINE-THROW", `evaluateBookPipeline threw: ${err.message}`, diag());
  }
  for (const slot of pipeline.slots) {
    if (!Number.isFinite(slot.effectiveMult) || slot.effectiveMult <= 0) {
      fail("INV-4-PIPELINE-MULT", `Invalid effectiveMult for ${slot.cardId}: ${slot.effectiveMult}`, diag({ slot }));
    }
    if (!Number.isFinite(slot.pageCost) || slot.pageCost < 0) {
      fail("INV-4-PIPELINE-PAGE", `Invalid pageCost for ${slot.cardId}: ${slot.pageCost}`, diag({ slot }));
    }
  }
  try {
    const buffs = evaluateActiveBuffs(bs, {
      now,
      ownedCardIds: afterOwned,
      altCardIds: afterAlts,
      walletCoins: after.coins,
      luck: after.luck,
      basePages,
    });
    for (const [k, v] of [
      ["shopDiscountPct", buffs.shopDiscountPct],
      ["treasuryCoinMult", buffs.treasuryCoinMult],
      ["widgetSpeedMult", buffs.widgetSpeedMult],
      ["eventProgressMult", buffs.eventProgressMult],
    ]) {
      if (!Number.isFinite(v) || v < 0) {
        fail("INV-4-BUFF-NUMERIC", `Invalid buff ${k}: ${v}`, diag({ [k]: v }));
      }
    }
    if (buffs.shopDiscountPct >= 100) {
      fail("INV-4-BUFF-DISCOUNT", `shopDiscountPct >= 100 (${buffs.shopDiscountPct})`, diag({
        shopDiscountPct: buffs.shopDiscountPct,
      }));
    }
    evaluateWidgetViews(bs, {
      now,
      ownedCardIds: afterOwned,
      altCardIds: afterAlts,
      walletCoins: after.coins,
      luck: after.luck,
      basePages,
      collection: after.collection,
    });
  } catch (err) {
    if (err?.code === "ERR_ASSERTION") throw err;
    fail("INV-4-WIDGET-EVAL-THROW", `Active buffs / widget view evaluation threw: ${err.message}`, diag());
  }

  /* ---------- INV-5: Anti-Softlock & Sub-State Integrity ---------- */
  if (actionMeta.route === "events/trigger" && before) {
    const beforeSpells = countBattleSpells(before.collection, before.bookState?.spellsUsed || {}, CATALOG_BY_ID);
    const hadTutorialDuelOverride =
      Boolean(before.bookState?.firstSpellPackOpened) && !Boolean(before.bookState?.firstSpellDuelCompleted);
    if (beforeSpells === 0 && !hadTutorialDuelOverride && bs.adventure?.battle) {
      fail("INV-5-ZERO-SPELL-BATTLE", "Entered forced battle with 0 available battle spells", diag({
        battle: bs.adventure.battle,
      }));
    }
  }

  const battle = bs.adventure?.battle;
  if (battle) {
    if (battle.foeHp !== undefined && (!Number.isFinite(battle.foeHp) || battle.foeHp < 0)) {
      fail("INV-5-BATTLE-STATE", `Corrupted battle foeHp: ${battle.foeHp}`, diag({ battle }));
    }
  }
  const rps = bs.islandMap?.activeRps;
  if (rps) {
    if (!Number.isFinite(rps.round) || rps.round < 0 || rps.round > 10) {
      fail("INV-5-RPS-STATE", `Corrupted RPS match state`, diag({ rps }));
    }
  }
}

/** Routes that must NEVER increase permanent growth-tracked cardExp. */
export const NON_GROWTH_ROUTES = new Set([
  "luck/event",
  "book/deck",
  "book/card-affix",
  "book/sever",
  "book/bind-cushion",
  "presets/rename",
  "adventure/ack",
  "vaults/claim",
  "pocket/claim",
  "battle/action",
]);

/** Widget card IDs that are legitimately allowed to award permanent growth cardExp. */
export const GROWTH_WIDGET_IDS = new Set([
  "014", // 断缘之剪 credits the cut duplicate
  "032", // 黄莺糖
  "031", // 往返明信片
  "098", // 银犬 (growth_bottle / exp)
  "061", // 投币式体检 (can grant 032 / exp)
  "063", // 虚拟餐厅 (exp dish)
  "015", // 任性魔神 (card wish can hit duplicate / exp)
  "007", // 怀孕之石 (card grant)
  "029", // 强制预约券 (card grant)
  "060", // 失物速递 (card grant)
  "096", // 千里眼之蛇 (spell grant)
  "102", // 兑换券 (card/expedite)
]);
