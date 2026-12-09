/* v4 adventure glue (docs/gameplay-v4.md §1 / §8).
 *
 * The ONE place where the rule modules meet. Local (IndexedDB) and server
 * (Node / D1) APIs only do "read state → call these pure functions → write the
 * result back atomically", so both ends always agree.
 *
 * Every function takes a plain profile snapshot:
 *   collection  { "<cardId>|normal|alt": copies }  (copies > 0)
 *   catalog     card array, catalogById Map
 *   coins, luck, paidPacksCount, now (ms), random
 * and mutates only the bookState it is given. Coin / luck / collection changes
 * come back as deltas the caller persists in the same transaction.
 *
 * Rule errors are plain Errors with { code, status } (see ruleError()); the API
 * layers convert them into their own error types. */

import {
  MAX_BOOK_CARDS,
  applyDeckChange,
  applySever,
  cardMaxAffixSlots,
  createEmptyBookState,
  discountRateForPack,
  effectivePackCost,
  evaluateBookDeck,
  isGameDeckCard,
  legacyPocketView,
  mergeRolledAffixes,
  normalizeBookState,
  normalizeCardAffixEntry,
  onAdventureEvent,
  consumeRevenge,
  performHarvest,
  performPackOpenBookEffects,
  rollAffixesForPull,
  upgradeAffixRank,
} from "./book-engine.js";
import { PACK_LADDER_IDS, isRegularCard, packLadderView, refreshPackUnlocks } from "./pack-ladder.js";
import {
  battleAction,
  buildAdventurePanel,
  castSpell,
  chooseEvent,
  genieWish,
  relicsOnBattleWin,
  relicsOnHarvest,
  relicsOnPackOpen,
  salvageDuplicates,
} from "./spell-engine.js";
import { MAX_LUCK, clampLuck, computeNextLuck, drawPack } from "./game-rules.js";

const MAX_FREE_PACKS = 99;
const ANGEL_BREATH_ID = "017";
const SILVER_HOUND_ID = "098";

export const ADVENTURE_ROUTES = Object.freeze([
  "vaults/claim",
  "pocket/claim",
  "book/sever",
  "genie/wish",
  "spells/cast",
  "battle/action",
  "event/choose",
  "relics/salvage",
  "adventure/ack",
]);

/* ---------- small helpers ---------- */

export function ruleError(code, message, status = 400, details = undefined) {
  const err = new Error(message);
  err.code = code;
  err.status = status;
  if (details !== undefined) err.details = details;
  err.isRuleError = true;
  return err;
}

/** Errors thrown by the rule modules carry { code, status }. */
export function isRuleError(err) {
  return Boolean(err && typeof err === "object" && typeof err.code === "string" && Number.isInteger(err.status));
}

function int(value, fallback = 0) {
  const n = Math.floor(Number(value));
  return Number.isFinite(n) ? n : fallback;
}

function iso(ms) {
  return new Date(Number(ms)).toISOString();
}

function catalogMap(catalogById, catalog) {
  if (catalogById instanceof Map) return catalogById;
  return new Map((Array.isArray(catalog) ? catalog : []).map((c) => [String(c.id), c]));
}

function catalogList(catalog, catalogById) {
  if (Array.isArray(catalog)) return catalog;
  return catalogById instanceof Map ? Array.from(catalogById.values()) : [];
}

/** { owned:Set, alts:Set } from a "<id>|<variant>" → copies record (gm cards excluded). */
export function collectionSets(collection = {}, catalogById = null) {
  const owned = new Set();
  const alts = new Set();
  for (const [key, copies] of Object.entries(collection || {})) {
    if (!(Number(copies) > 0)) continue;
    const [cid, variant] = String(key).split("|");
    if (catalogById instanceof Map && catalogById.get(cid)?.type === "gm") continue;
    owned.add(cid);
    if (variant === "alt") alts.add(cid);
  }
  return { owned, alts };
}

/** Applies [{cardId, variant, delta}] to a copy of the record. Throws if any copy count would go negative. */
export function applyCollectionDelta(collection = {}, changes = []) {
  const next = { ...(collection || {}) };
  for (const { cardId, variant, delta } of changes || []) {
    const key = `${cardId}|${variant === "alt" ? "alt" : "normal"}`;
    const value = int(next[key]) + int(delta);
    if (value < 0) throw ruleError("COLLECTION_UNDERFLOW", "卡牌数量不足", 409);
    if (value === 0) delete next[key];
    else next[key] = value;
  }
  return next;
}

function addChange(list, cardId, variant, delta) {
  const id = String(cardId);
  const v = variant === "alt" ? "alt" : "normal";
  const hit = list.find((c) => c.cardId === id && c.variant === v);
  if (hit) hit.delta += delta;
  else list.push({ cardId: id, variant: v, delta });
}

function ladderFacts({ owned, catalogById, paidPacksCount, bookState }) {
  return {
    ownedCardIds: owned,
    catalogById,
    paidPacksCount: int(paidPacksCount),
    harvestCoinsTotal: int(bookState?.stats?.harvestCoinsTotal),
    bestHarvest: int(bookState?.stats?.bestHarvest),
  };
}

function evaluate({ bookState, owned, alts, catalogById, coins, now }) {
  return evaluateBookDeck({
    bookState,
    ownedCardIds: owned,
    altCardIds: alts,
    catalogById,
    walletCoins: Math.max(0, int(coins)),
    now,
  });
}

function activeSlots(ev) {
  return (ev?.slots || []).filter((s) => !s.overflow);
}

/** ctx for spell-engine (contract §7.5). */
function spellContext({ bookState, collection, catalog, catalogById, coins, owned, ev, random, now }) {
  const severed = ev?.sever?.active ? ev.sever.cards : [];
  const regularCards = catalogList(catalog, catalogById).filter((c) => isRegularCard(c, { severed }) && (c.type === "slot" || c.type === "item"));
  return {
    random,
    now,
    wallet: Math.max(0, int(coins)),
    collection,
    owned,
    catalogById,
    regularCards,
    battleMods: ev?.battleMods,
    eventMods: ev?.eventMods,
    bookState,
    helpers: { rollAffixesForPull, mergeRolledAffixes, upgradeAffixRank, cardMaxAffixSlots },
  };
}

/* ---------- 1. load / normalize ---------- */

/**
 * Normalizes a stored bookState to rules v4 and runs the pack-unlock transition
 * (new unlocks are gifted once and queued for the unlock banner).
 * legacy = { coinAccrualAt, hasProgress }
 * -> { bookState, newlyUnlocked }
 */
export function prepareBookState(raw, { collection = {}, catalogById, catalog, paidPacksCount = 0, legacy = {}, now = Date.now() } = {}) {
  const byId = catalogMap(catalogById, catalog);
  const { owned, alts } = collectionSets(collection, byId);
  const bookState = normalizeBookState(raw, { ownedCardIds: owned, altCardIds: alts, catalogById: byId, legacy, now });
  const newlyUnlocked = refreshPackUnlocks(bookState, ladderFacts({ owned, catalogById: byId, paidPacksCount, bookState }));
  return { bookState, newlyUnlocked };
}

export function emptyBookState() {
  return createEmptyBookState();
}

/* ---------- 2. session views ---------- */

/**
 * `session.book` (old fields kept for the existing UI) + the Book! evaluation.
 * -> { book, bookEval, pocket, adventure, luckVisible }
 */
export function buildBookSession({ bookState, collection = {}, catalog, catalogById, coins = 0, paidPacksCount = 0, now = Date.now() } = {}) {
  const byId = catalogMap(catalogById, catalog);
  const { owned, alts } = collectionSets(collection, byId);
  const ev = evaluate({ bookState, owned, alts, catalogById: byId, coins, now });
  const book = {
    ...bookState,
    maxCapacity: ev.maxCapacity,
    baseSlots: ev.baseSlots,
    capacityBonus: ev.capacityBonus,
    usedSlots: ev.usedSlots,
    overCapacity: ev.overCapacity,
    synergies: [],
    discountPct: ev.discountPct,
    discountRate: ev.discountRate,
    streakDiscount: ev.streakDiscount,
    luckFloor: ev.luckFloor,
    floorContributors: ev.floorContributors,
    altMult: ev.altMult,
    freePackChancePct: ev.freePackChancePct,
    extraDrawChance: ev.extraDrawChance,
    encoreChancePct: ev.encoreChancePct,
    vaultSpeed: ev.vaultSpeed,
    expectedMultiplier: ev.expectedMultiplier,
    hasPocket: ev.hasPocket,
    hasPassbook: ev.hasPassbook,
    hasDice: ev.hasDice,
    hasPaladin: ev.hasPaladin,
    luckVisible: ev.luckVisible,
  };
  const pocket = legacyPocketView(ev.vaults, now);
  const adventure = buildAdventureView({ bookState, collection, catalog, catalogById: byId, coins, paidPacksCount, now, ev, owned, alts });
  return { book, bookEval: ev, pocket, adventure, luckVisible: ev.luckVisible };
}

/** session.adventure (contract §8). */
export function buildAdventureView({ bookState, collection = {}, catalog, catalogById, coins = 0, paidPacksCount = 0, now = Date.now(), ev = null, owned = null, alts = null } = {}) {
  const byId = catalogMap(catalogById, catalog);
  const sets = owned && alts ? { owned, alts } : collectionSets(collection, byId);
  const evaluation = ev || evaluate({ bookState, owned: sets.owned, alts: sets.alts, catalogById: byId, coins, now });
  const ctx = spellContext({ bookState, collection, catalog, catalogById: byId, coins, owned: sets.owned, ev: evaluation, random: () => 0, now });
  const panel = buildAdventurePanel(bookState, ctx);
  const t = Number(now);
  return {
    vaults: evaluation.vaults.map((v) => ({
      ...v,
      nextAt: v.active && v.nextInMs > 0 ? iso(t + v.nextInMs) : null,
    })),
    harvestReady: Boolean(evaluation.harvestPreview?.ready),
    harvestPreview: evaluation.harvestPreview,
    spells: panel.spells,
    relics: panel.relics,
    genie: panel.genie,
    battle: panel.battle,
    event: panel.event,
    sever: evaluation.sever,
    growth: evaluation.growth,
    packLadder: packLadderView(bookState, ladderFacts({ owned: sets.owned, catalogById: byId, paidPacksCount, bookState })),
    pendingUnlocks: [...(bookState?.pendingUnlocks || [])],
    freePacks: { ...(bookState?.freePacks || {}) },
    tutorial: { step: bookState?.tutorial?.step || "done" },
    luckVisible: Boolean(evaluation.luckVisible),
    luckFloor: evaluation.luckFloor,
    stats: { ...(bookState?.stats || {}) },
    goldDust: panel.goldDust,
    effects: {
      signpost: bookState?.effects?.signpost ? { ...bookState.effects.signpost } : null,
      nextPack: { ...(bookState?.effects?.nextPack || { extraCards: 0, unownedBoost: false }) },
      clue: bookState?.effects?.clue || null,
    },
  };
}

/* ---------- 3. pack openings ---------- */

/** Rolls + merges the universal affixes of each draw into bookState.cardAffixes. */
export function rollDrawAffixes(bookState, draws, { alts, catalogById, random = Math.random, table = null } = {}) {
  const altSet = alts instanceof Set ? new Set(alts) : new Set(alts || []);
  return (draws || []).map((draw) => {
    const cid = String(draw.id);
    const card = catalogById.get(cid);
    if (!card || !isGameDeckCard(card)) return { ...draw };
    const rolled = Array.isArray(draw.rolledAffixes) && draw.rolledAffixes.length > 0
      ? draw.rolledAffixes
      : rollAffixesForPull(card, draw.variant, random, table ? { table } : undefined);
    if (draw.variant === "alt") altSet.add(cid);
    const merged = mergeRolledAffixes(bookState.cardAffixes[cid], rolled, altSet.has(cid));
    bookState.cardAffixes[cid] = merged.entry;
    return { ...draw, rolledAffixes: rolled, affixOutcomes: merged.outcomes };
  });
}

/**
 * Price check + draw for a shop pack (does NOT mutate anything).
 * -> { chargeCost, freeVoucher, draws (raw), ev }
 */
function drawShopPack({ bookState, pack, catalog, catalogById, collection, coins, luck, paidPacksCount = 0, priorPaidDraws, random, now, altArtProbability }) {
  const { owned, alts } = collectionSets(collection, catalogById);
  if (!(bookState.unlockedPacks || []).includes(pack.id)) {
    const hint = packLadderView(bookState, ladderFacts({ owned, catalogById, paidPacksCount, bookState }))
      .find((p) => p.id === pack.id)?.conditions?.map((c) => c.label).join(" 或 ") || "";
    throw ruleError("PACK_LOCKED", "这款卡包还没有解锁", 409, { packId: pack.id, unlockHint: hint });
  }
  const ev = evaluate({ bookState, owned, alts, catalogById, coins, now });
  const freeVoucher = int(bookState.freePacks?.[pack.id]) > 0;
  const chargeCost = freeVoucher ? 0 : effectivePackCost(pack.cost, discountRateForPack(ev, pack.id));
  if (int(coins) < chargeCost) {
    throw ruleError("INSUFFICIENT_COINS", "金币不够买这包", 409, { required: chargeCost });
  }
  const effects = bookState.effects || {};
  const roll = Number(random());
  const extraFromBook = roll < (ev.extraDraw?.chance2 || 0) ? 2 : roll < (ev.extraDraw?.chance1 || 0) ? 1 : 0;
  const extraCards = Math.min(5, extraFromBook + int(effects.nextPack?.extraCards));
  const signpost = effects.signpost && int(effects.signpost.packsLeft) > 0 ? effects.signpost : null;
  const draws = drawPack(catalog, pack, random, altArtProbability, {
    luck: clampLuck(luck),
    ownedCardIds: owned,
    priorPaidDraws,
    hasAngelBreath: activeSlots(ev).some((s) => s.cardId === ANGEL_BREATH_ID),
    altMult: ev.altMult,
    severed: ev.sever?.active ? ev.sever.cards : [],
    extraCards,
    signpost,
    unownedBoost: Boolean(effects.nextPack?.unownedBoost),
  });
  if (!draws || draws.length === 0) throw ruleError("PACK_UNAVAILABLE", "这款卡包暂时无法打开", 409);
  return { chargeCost, freeVoucher, draws, ev, owned, alts };
}

/**
 * Everything that happens after cards come out of a pack (any pack: shop,
 * starter, milestone). Mutates bookState; returns the deltas + response fields.
 *  isPaid: a shop purchase (counts for 089 tax / 018 streak / luck)
 *  updateLuck: shop packs move the luck meter; gifts do not
 */
export function settleOpenedPack({
  bookState,
  pack,
  draws = [],
  collection = {},
  catalog,
  catalogById,
  coins = 0,
  luck = 0,
  paidPacksCountAfter = 0,
  chargeCost = 0,
  isPaid = false,
  updateLuck = false,
  ev = null,
  random = Math.random,
  now = Date.now(),
} = {}) {
  const byId = catalogMap(catalogById, catalog);
  const { owned, alts } = collectionSets(collection, byId);
  const evaluation = ev || evaluate({ bookState, owned, alts, catalogById: byId, coins, now });
  const enriched = rollDrawAffixes(bookState, draws, { alts, catalogById: byId, random, table: pack?.affixTable || null });

  // Gift packs outside the shop ladder (starter / milestones) proc 连封 etc. as the basic pack,
  // so a voucher is never minted for a pack id the shop cannot open.
  const ladderPack = pack && typeof pack === "object" && !PACK_LADDER_IDS.includes(String(pack.id))
    ? { ...pack, id: "relic" }
    : pack;
  const book = performPackOpenBookEffects({
    bookState,
    draws: enriched,
    ownedBefore: owned,
    ownedCardIds: owned,
    altCardIds: alts,
    catalogById: byId,
    pack: ladderPack,
    chargeCost,
    isPaid,
    random,
    now,
  });
  const bonus = rollDrawAffixes(
    bookState,
    (book.bonusDraws || []).map((d) => ({ id: d.id, variant: d.variant || "normal", rolledAffixes: d.rolledAffixes, bonusFrom: d.from })),
    { alts, catalogById: byId, random },
  );

  const collectionDelta = [];
  for (const d of enriched) addChange(collectionDelta, d.id, d.variant, 1);
  for (const d of bonus) addChange(collectionDelta, d.id, d.variant, 1);

  const walletAfterBook = Math.max(0, int(coins) - int(chargeCost) + int(book.instantCoins));
  const relic = relicsOnPackOpen(bookState, { wallet: walletAfterBook, now });

  let luckMeta = null;
  let nextLuck = clampLuck(luck);
  if (updateLuck) {
    const active = activeSlots(evaluation);
    luckMeta = computeNextLuck({
      currentLuck: clampLuck(luck),
      draws: enriched,
      catalogById: byId,
      ownedCardIdsBefore: owned,
      hasPassbook: evaluation.luckVisible,
      hasSilverHound: active.some((s) => s.cardId === SILVER_HOUND_ID),
      strictPassbook: true,
      bonusLuck: int(evaluation.luckPerPack),
      customFloor: evaluation.luckFloor,
      customFloorContributors: evaluation.floorContributors,
    });
    nextLuck = clampLuck(luckMeta.nextLuck + int(relic.luck));
  } else if (int(relic.luck)) {
    nextLuck = clampLuck(nextLuck + int(relic.luck));
  }

  const coinDelta = -int(chargeCost) + int(book.instantCoins) + int(relic.coins);
  const collectionAfter = applyCollectionDelta(collection, collectionDelta);
  const after = collectionSets(collectionAfter, byId);
  const newlyUnlockedPacks = refreshPackUnlocks(
    bookState,
    ladderFacts({ owned: after.owned, catalogById: byId, paidPacksCount: paidPacksCountAfter, bookState }),
  );
  bookState.rev = int(bookState.rev) + 1;

  return {
    draws: enriched,
    bonusDraws: bonus.map((d) => ({ ...d, bonusFrom: d.bonusFrom || "book" })),
    collectionDelta,
    coinDelta,
    nextLuck,
    luckMeta,
    bookTriggers: book.bookTriggers,
    instantEvents: book.instantEvents,
    instantCoins: int(book.instantCoins),
    freePacksGranted: book.freePacksGranted,
    relicEvents: relic.relicEvents || [],
    relicText: relic.text || "",
    relicCoins: int(relic.coins),
    newlyUnlockedPacks,
  };
}

/**
 * A shop pack, start to finish (contract §5.5 / §8 "开包响应").
 * Throws PACK_LOCKED / INSUFFICIENT_COINS / PACK_UNAVAILABLE.
 * -> settleOpenedPack(...) & { chargeCost, freePackUsed, extraDraws, cards (main + extra + bonus) }
 */
export function resolvePackOpen({
  bookState,
  pack,
  catalog,
  catalogById,
  collection = {},
  coins = 0,
  luck = 0,
  paidPacksCount = 0,
  priorPaidDraws = 0,
  random = Math.random,
  now = Date.now(),
  altArtProbability,
} = {}) {
  const byId = catalogMap(catalogById, catalog);
  const list = catalogList(catalog, byId);
  const { chargeCost, freeVoucher, draws, ev } = drawShopPack({
    bookState, pack, catalog: list, catalogById: byId, collection, coins, luck, paidPacksCount, priorPaidDraws, random, now, altArtProbability,
  });

  // One-shot draw effects are spent by this pack.
  const effects = bookState.effects;
  if (effects?.signpost) {
    const left = int(effects.signpost.packsLeft) - 1;
    effects.signpost = left > 0 ? { ...effects.signpost, packsLeft: left } : null;
  }
  if (effects?.nextPack) effects.nextPack = { extraCards: 0, unownedBoost: false };
  if (freeVoucher) {
    const left = int(bookState.freePacks[pack.id]) - 1;
    if (left > 0) bookState.freePacks[pack.id] = left;
    else delete bookState.freePacks[pack.id];
  }

  const settled = settleOpenedPack({
    bookState,
    pack,
    draws,
    collection,
    catalog: list,
    catalogById: byId,
    coins,
    luck,
    paidPacksCountAfter: int(paidPacksCount) + 1,
    chargeCost,
    isPaid: true,
    updateLuck: true,
    ev,
    random,
    now,
  });
  return {
    ...settled,
    chargeCost,
    freePackUsed: freeVoucher,
    extraDraws: settled.draws.filter((d) => d.extra).length,
  };
}

/* ---------- 4. adventure routes ---------- */

const BOOK_EVENT_KINDS = new Set(["battleWin", "eventDone", "moveSpell", "steal", "block", "deflect", "robbed", "diceRoll", "growthBonus"]);

/** Applies a spell-engine Delta (except coins/luck/collection, which the caller persists). */
function absorbDelta(bookState, delta, { owned, alts, catalogById, now }) {
  for (const [pid, n] of Object.entries(delta?.freePacks || {})) {
    if (!(n > 0)) continue;
    bookState.freePacks[pid] = Math.min(MAX_FREE_PACKS, int(bookState.freePacks[pid]) + int(n));
  }
  const triggers = [];
  // spell-engine already counts battlesWon / eventsDone; onAdventureEvent must not double them.
  const keep = { battlesWon: int(bookState.stats?.battlesWon), eventsDone: int(bookState.stats?.eventsDone) };
  for (const e of delta?.adventureEvents || []) {
    if (!BOOK_EVENT_KINDS.has(e.kind)) continue;
    triggers.push(...onAdventureEvent(bookState, { kind: e.kind, amount: e.amount, now, ownedCardIds: owned, altCardIds: alts, catalogById }));
  }
  if (bookState.stats) Object.assign(bookState.stats, keep);
  return triggers;
}

function mergeInto(target, delta) {
  if (!delta) return;
  target.coins += int(delta.coins);
  target.luck += int(delta.luck);
  for (const c of delta.collection || []) addChange(target.collection, c.cardId, c.variant, int(c.delta));
  for (const [pid, n] of Object.entries(delta.freePacks || {})) target.freePacks[pid] = (target.freePacks[pid] || 0) + int(n);
  target.adventureEvents.push(...(delta.adventureEvents || []));
  target.cards.push(...(delta.cards || []));
  target.packs.push(...(delta.packs || []));
  if (delta.text) target.text = target.text ? `${target.text}${delta.text}` : delta.text;
  target.relicEvents.push(...(delta.relicEvents || []));
}

function blankDelta() {
  return { coins: 0, luck: 0, collection: [], freePacks: {}, adventureEvents: [], cards: [], packs: [], text: "", relicEvents: [] };
}

/**
 * The single dispatcher for the adventure routes (contract §8).
 * ctx = { bookState (normalized, mutated), collection, catalog, catalogById, coins, luck, paidPacksCount, now, random }
 * -> { coinDelta, luckDelta, nextLuck, collectionDelta, response, bookTriggers, changed }
 * `response` holds the route-specific fields (the API adds session / coins / coinDelta / serverTime).
 * Throws rule errors (isRuleError) — nothing is persisted then.
 */
export function applyAdventureAction(route, body = {}, ctx = {}) {
  const r = String(route || "").replace(/^\/?(api\/)?/u, "");
  if (!ADVENTURE_ROUTES.includes(r)) throw ruleError("NOT_FOUND", "API route not found", 404);
  const bookState = ctx.bookState;
  if (!bookState || typeof bookState !== "object") throw ruleError("BOOK_STATE_REQUIRED", "缺少存档状态", 500);
  const now = Number.isFinite(Number(ctx.now)) ? Number(ctx.now) : Date.now();
  const random = typeof ctx.random === "function" ? ctx.random : Math.random;
  const byId = catalogMap(ctx.catalogById, ctx.catalog);
  const catalog = catalogList(ctx.catalog, byId);
  const collection = ctx.collection || {};
  const coins = Math.max(0, int(ctx.coins));
  const luck = clampLuck(ctx.luck ?? 0);
  const { owned, alts } = collectionSets(collection, byId);
  const ev = evaluate({ bookState, owned, alts, catalogById: byId, coins, now });
  const sctx = spellContext({ bookState, collection, catalog, catalogById: byId, coins, owned, ev, random, now });
  const total = blankDelta();
  const input = body && typeof body === "object" ? body : {};
  let response = {};
  let changed = true;

  switch (r) {
    case "vaults/claim":
    case "pocket/claim": {
      const vaultsActive = ev.vaults.some((v) => v.active);
      if (!vaultsActive) {
        throw ruleError("POCKET_LOCKED", "把金库卡放进 Book! 才会攒钱", 409);
      }
      const { harvest, coins: earned } = performHarvest({
        bookState, ownedCardIds: owned, altCardIds: alts, catalogById: byId, walletCoins: coins, now, random,
      });
      if (!harvest) {
        changed = false;
        response = { claimed: false, harvest: null, claimedCharges: 0, earnedCoins: 0 };
        break;
      }
      total.coins += int(earned);
      for (const d of harvest.bonusDraws || []) {
        addChange(total.collection, d.id, d.variant || "normal", 1);
        total.cards.push({ id: String(d.id), variant: d.variant || "normal" });
      }
      const relic = relicsOnHarvest(bookState, sctx);
      mergeInto(total, relic);
      if (relic.growthBonus > 0) total.adventureEvents.push({ kind: "growthBonus", amount: relic.growthBonus });
      const pocketClaim = harvest.vaults.find((v) => v.cardId === "022");
      response = {
        claimed: true,
        harvest,
        claimedCharges: pocketClaim ? Math.round(pocketClaim.amount / 10) : 0,
        earnedCoins: int(earned),
      };
      break;
    }

    case "book/sever": {
      const cardId = String(input.cardId || "");
      const on = input.on !== false;
      if (on && !owned.has(cardId) && !byId.has(cardId)) throw ruleError("SEVER_INVALID", "没有这张卡", 400);
      const res = applySever(bookState, { cardId, on, slots: ev.slots, ownedCardIds: owned, altCardIds: alts, catalogById: byId });
      if (!res.ok) {
        const msg = res.reason === "inactive" ? "把断缘之剪放进 Book! 才能剪" : res.reason === "full" ? "剪位已满，先复原一张" : "只能剪常规卡";
        throw ruleError("SEVER_INVALID", msg, 409, { reason: res.reason });
      }
      response = { severed: res.severed };
      break;
    }

    case "genie/wish": {
      const delta = genieWish(bookState, { choice: input.choice, cardId: input.cardId ?? null, affixId: input.affixId ?? null }, sctx);
      mergeInto(total, delta);
      response = { wish: delta.wish };
      break;
    }

    case "spells/cast": {
      const delta = castSpell(bookState, { spellId: input.spellId, cardId: input.cardId ?? null }, sctx);
      mergeInto(total, delta);
      response = {
        cast: {
          spellId: delta.spellId,
          text: delta.text,
          coins: int(delta.coins),
          cards: delta.cards,
          packs: delta.packs,
          battle: delta.battle || null,
          event: delta.event || null,
          affix: delta.affix || null,
          signpost: delta.signpost || null,
          clue: delta.clue || null,
          repaired: delta.repaired || null,
        },
      };
      break;
    }

    case "battle/action": {
      const res = battleAction(bookState, { kind: input.kind, spellId: input.spellId }, sctx);
      mergeInto(total, res.delta);
      if (res.outcome?.result === "win") mergeInto(total, relicsOnBattleWin(bookState, sctx));
      if (res.outcome?.revengeUsed) consumeRevenge(bookState);
      response = { battle: res.battle, log: res.log, ended: res.ended, outcome: res.outcome || null };
      break;
    }

    case "event/choose": {
      const res = chooseEvent(bookState, { choiceId: input.choiceId }, sctx);
      mergeInto(total, res.outcome?.delta);
      response = {
        event: res.event,
        battle: res.battle || null,
        outcome: { text: res.outcome?.text || "", won: res.outcome?.won ?? null, delta: res.outcome?.delta || null },
        ended: res.ended,
      };
      break;
    }

    case "relics/salvage": {
      const card = byId.get(String(input.cardId || ""));
      const delta = salvageDuplicates(bookState, {
        cardId: input.cardId, variant: input.variant, count: input.count, rank: card?.rank,
      }, sctx);
      mergeInto(total, delta);
      response = { salvage: { grams: delta.grams, goldDust: delta.goldDust, burst: delta.burst || null } };
      break;
    }

    case "adventure/ack": {
      const kind = String(input.kind || "");
      if (kind === "unlock") {
        const pid = String(input.packId || "");
        bookState.pendingUnlocks = (bookState.pendingUnlocks || []).filter((id) => id !== pid);
      } else if (kind === "tutorial") {
        bookState.tutorial = { step: "done" };
      } else {
        throw ruleError("ACK_INVALID", "Unknown acknowledgement", 400);
      }
      response = {};
      break;
    }

    default:
      throw ruleError("NOT_FOUND", "API route not found", 404);
  }

  // Wallet can never go negative (event costs are checked here as a last line).
  if (coins + total.coins < 0) throw ruleError("INSUFFICIENT_COINS", "金币不够", 409, { required: -total.coins });

  const bookTriggers = absorbDelta(bookState, total, { owned, alts, catalogById: byId, now });

  // Collection copies never go negative either (throws COLLECTION_UNDERFLOW).
  const collectionAfter = applyCollectionDelta(collection, total.collection);
  const after = collectionSets(collectionAfter, byId);
  const newlyUnlockedPacks = refreshPackUnlocks(
    bookState,
    ladderFacts({ owned: after.owned, catalogById: byId, paidPacksCount: ctx.paidPacksCount, bookState }),
  );
  if (changed) bookState.rev = int(bookState.rev) + 1;

  const nextLuck = clampLuck(Math.min(MAX_LUCK, luck + total.luck));
  return {
    coinDelta: total.coins,
    luckDelta: nextLuck - luck,
    nextLuck,
    collectionDelta: total.collection.filter((c) => c.delta !== 0),
    response: {
      ...response,
      text: total.text || response.text || "",
      cards: total.cards,
      packs: total.packs,
      relicEvents: total.relicEvents,
      bookTriggers,
      newlyUnlockedPacks,
    },
    bookTriggers,
    newlyUnlockedPacks,
    changed: changed || total.coins !== 0 || total.collection.length > 0,
  };
}

/* ---------- 5. Book! deck / affix saves ---------- */

/**
 * Validates and applies a Book! deck save (vault rebase, 022 tutorial prime).
 * Throws BOOK_INVALID_CARD / BOOK_OVER_CAPACITY.
 * -> { tutorialPrimed }
 */
export function applyDeckSave(bookState, requested, { collection = {}, catalog, catalogById, now = Date.now() } = {}) {
  const byId = catalogMap(catalogById, catalog);
  const { owned, alts } = collectionSets(collection, byId);
  if (!Array.isArray(requested)) throw ruleError("BOOK_INVALID_CARD", "Invalid deck payload", 400);
  const deck = requested.map(String);
  const seen = new Set();
  for (const cid of deck) {
    if (seen.has(cid)) throw ruleError("BOOK_INVALID_CARD", "Book! 同名卡牌最多放置 1 张。", 400);
    seen.add(cid);
    if (!owned.has(cid) || !isGameDeckCard(byId.get(cid))) throw ruleError("BOOK_INVALID_CARD", "这张卡不能放进 Book!", 400);
  }
  const next = evaluateBookDeck({ bookState, deck, ownedCardIds: owned, altCardIds: alts, catalogById: byId, now });
  if (deck.length > MAX_BOOK_CARDS || next.overCapacity) {
    throw ruleError("BOOK_OVER_CAPACITY", "Book! 页数不够", 409, { used: deck.length, maxCapacity: next.maxCapacity });
  }
  const res = applyDeckChange(bookState, deck, { ownedCardIds: owned, altCardIds: alts, catalogById: byId, now });
  bookState.rev = int(bookState.rev) + 1;
  return res;
}

/** Validates and applies an equipped-affix change for one card. Throws AFFIX_NOT_UNLOCKED / BOOK_OVER_CAPACITY. */
export function applyAffixEquip(bookState, { cardId, equipped } = {}, { collection = {}, catalog, catalogById, now = Date.now() } = {}) {
  const byId = catalogMap(catalogById, catalog);
  const { owned, alts } = collectionSets(collection, byId);
  const cid = String(cardId || "");
  if (!owned.has(cid) || !Array.isArray(equipped)) throw ruleError("AFFIX_NOT_UNLOCKED", "这条词条还没有解锁", 400);
  const hasAlt = alts.has(cid);
  const prev = normalizeCardAffixEntry(bookState.cardAffixes[cid], hasAlt);
  const unlocked = new Set(prev.unlocked.map((a) => a.id));
  const deduped = Array.from(new Set(equipped.map(String)));
  if (deduped.length > cardMaxAffixSlots(hasAlt) || deduped.some((id) => !unlocked.has(id))) {
    throw ruleError("AFFIX_NOT_UNLOCKED", "这条词条还没有解锁", 400);
  }
  const nextAffixes = { ...bookState.cardAffixes, [cid]: normalizeCardAffixEntry({ unlocked: prev.unlocked, equipped: deduped }, hasAlt) };
  const next = evaluateBookDeck({ bookState, cardAffixes: nextAffixes, ownedCardIds: owned, altCardIds: alts, catalogById: byId, now });
  if (next.overCapacity) {
    throw ruleError("BOOK_OVER_CAPACITY", "Book! 页数不够", 409, { used: bookState.deck.length, maxCapacity: next.maxCapacity });
  }
  // Vaults accrue under the old layout before the page cost changes.
  applyDeckChange(bookState, bookState.deck, { ownedCardIds: owned, altCardIds: alts, catalogById: byId, now });
  bookState.cardAffixes = nextAffixes;
  // ...then re-anchor / freeze them under the new layout (no time has passed).
  applyDeckChange(bookState, bookState.deck, { ownedCardIds: owned, altCardIds: alts, catalogById: byId, now });
  bookState.rev = int(bookState.rev) + 1;
  return { ok: true };
}

export { MAX_BOOK_CARDS };
