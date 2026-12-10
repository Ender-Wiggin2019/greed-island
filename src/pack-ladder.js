/* v4 pack ladder (docs/gameplay-v4.md §3): the 9 booster packs, their pools,
 * the 15 event-reserved cards, unlock conditions + live progress, and the
 * one-time "unlock gift" free pack.
 *
 * Pure data + pure functions. This module imports NO other rule module:
 * game-rules.js and book-engine.js build on top of it, never the reverse. */

/* ---------- Card-id sets this module owns ---------- */

/** Event-only cards: never in any regular pack pool. */
export const RESERVED_EVENT_CARD_IDS = new Set([
  "000", "002", "017", "005", "008", "015", "031", "035",
  "046", "053", "054", "077", "079", "092", "099",
]);

/** Themed pack tables (moved verbatim from book-engine; reserved cards are
 *  removed at pool time, not here, so the tables stay the canon lists). */
export const THEMED_PACK_CARD_IDS = Object.freeze({
  wilds: new Set([
    "001", "008", "009", "022", "035", "037", "038", "039", "040", "041", "042", "043", "044", "045",
    "049", "050", "051", "052", "053", "054", "096", "098", "099",
    "100", "101", "572", "585", "598", "673", "697", "711", "1217", "7018",
  ]),
  dorias: new Set([
    "011", "012", "013", "015", "018", "020", "024", "025", "027", "029", "043", "045", "046",
    "057", "060", "062", "073", "074", "075", "076", "077", "078", "079", "084", "089", "097",
    "607", "unnumbered-non-beckoning-cat", "unnumbered-cursed-statue-of-lady-luck",
  ]),
});

/** Creature cards (same list as book-engine's creature tag). */
export const CREATURE_CARD_IDS = new Set([
  "001", "008", "022", "035", "049", "050", "051", "052", "053", "054", "096", "098", "099",
  "572", "585", "598", "673", "697", "711", "1217", "7018",
]);

/** Every new player gets 022 from the starter pack, so it never counts as
 *  "encountering" a creature for the wilds unlock. */
const STARTER_CREATURE_ID = "022";

export const RARE_PACK_RANKS = Object.freeze(["SS", "S", "A"]);

/* ---------- The ladder ---------- */

const cond = (kind, target, label, extra = {}) => Object.freeze({ kind, target, label, ...extra });

const LADDER_SOURCE = [
  {
    id: "relic", name: "基础包", en: "BASIC PACK", cost: 10, cardsPerPack: 1,
    filter: "slot_item", starterUnlocked: true, unlock: [], gift: false,
  },
  {
    id: "adventure", name: "冒险包", en: "ADVENTURE PACK", cost: 35, cardsPerPack: 3,
    filter: "slot_item", starterUnlocked: true, unlock: [], gift: false,
  },
  {
    id: "wilds", name: "生态包", en: "WILDS PACK", cost: 28, cardsPerPack: 2, filter: "themed",
    unlock: [cond("creature", 1, "邂逅 1 只奇兽"), cond("collected", 4, "收录满 4 种")],
    gift: true,
  },
  {
    id: "dorias", name: "奇运包", en: "FORTUNE PACK", cost: 36, cardsPerPack: 2, filter: "themed",
    unlock: [
      cond("harvestTotal", 60, "开库累计 60 金币"),
      cond("ownsAny", 1, "拥有 013 或 025", { cards: Object.freeze(["013", "025"]) }),
    ],
    gift: true,
  },
  {
    id: "spell", name: "咒语包", en: "SPELL PACK", cost: 45, cardsPerPack: 3, filter: "spell",
    unlock: [cond("collected", 6, "收录满 6 种")],
    gift: true,
  },
  {
    id: "pure_slot", name: "指定包", en: "SPECIFIED PACK", cost: 40, cardsPerPack: 1, filter: "slot",
    unlock: [cond("slotOwned", 5, "拥有 5 种指定卡")],
    gift: true,
  },
  {
    id: "rare", name: "稀有包", en: "RARE PACK", cost: 90, cardsPerPack: 1, filter: "rare",
    cardType: "slot", ranks: RARE_PACK_RANKS,
    unlock: [cond("bestHarvest", 100, "单次开库 100 金币"), cond("collected", 15, "收录满 15 种")],
    gift: true,
  },
  {
    id: "slot_trio", name: "指定三连", en: "SPECIFIED TRIO", cost: 110, cardsPerPack: 3, filter: "slot",
    unlock: [cond("paidPacks", 15, "累计拆 15 包"), cond("slotOwned", 12, "拥有 12 种指定卡")],
    gift: true,
  },
  {
    id: "full_art", name: "全幅包", en: "FULL ART PACK", cost: 480, cardsPerPack: 1, filter: "slot",
    forceAlt: true, affixTable: "fullArt", affixFloor: "A",
    unlock: [cond("bestHarvest", 300, "单次开库 300 金币"), cond("collected", 25, "收录满 25 种")],
    gift: true,
  },
];

/**
 * PACK_LADDER entry:
 * { id, name (short name), en, cost, cardsPerPack, filter, cardType?, ranks?,
 *   forceAlt, affixTable?, affixFloor?, starterUnlocked, unlock: [{kind, target, cards?, label}], gift }
 * filter ∈ slot_item (regular slot + item) | themed (THEMED table) | spell | slot | rare (cardType + ranks)
 */
export const PACK_LADDER = Object.freeze(LADDER_SOURCE.map((pack) => Object.freeze({
  ...pack,
  forceAlt: Boolean(pack.forceAlt),
  starterUnlocked: Boolean(pack.starterUnlocked),
  unlock: Object.freeze([...pack.unlock]),
  gift: Boolean(pack.gift),
})));

const LADDER_BY_ID = new Map(PACK_LADDER.map((pack) => [pack.id, pack]));

export const PACK_LADDER_IDS = Object.freeze(PACK_LADDER.map((pack) => pack.id));

export function findLadderPack(packId) {
  return LADDER_BY_ID.get(String(packId ?? "")) ?? null;
}

function unlockHintFor(pack) {
  if (pack.starterUnlocked) return "初始开放";
  return pack.unlock.map((c) => c.label).join(" 或 ");
}

/** Old-shape rules kept for callers that read starterUnlocked / unlockHint / unlockTitle. */
export const PACK_UNLOCK_RULES = Object.freeze(Object.fromEntries(PACK_LADDER.map((pack) => [
  pack.id,
  Object.freeze({
    id: pack.id,
    starterUnlocked: pack.starterUnlocked,
    unlockHint: unlockHintFor(pack),
    unlockTitle: pack.name,
    conditions: pack.unlock,
  }),
])));

/* ---------- Pools ---------- */

function toIdSet(ids) {
  if (ids instanceof Set) {
    let allStrings = true;
    for (const id of ids) {
      if (typeof id !== "string") { allStrings = false; break; }
    }
    return allStrings ? ids : new Set(Array.from(ids, String));
  }
  if (Array.isArray(ids)) return new Set(ids.map(String));
  return new Set();
}

/** Regular card = not gm, not event-reserved, and not on the 014 sever board. */
export function isRegularCard(card, { severed = [] } = {}) {
  if (!card || card.type === "gm") return false;
  const id = String(card.id);
  if (RESERVED_EVENT_CARD_IDS.has(id)) return false;
  return !toIdSet(severed).has(id);
}

function packRanks(pack) {
  if (Array.isArray(pack.ranks)) return pack.ranks;
  if (Array.isArray(pack.rankFilter)) return pack.rankFilter;
  return pack.filter === "rare" ? RARE_PACK_RANKS : null;
}

/** Whether `card` can drop from `pack` (a ladder entry or any {id, filter, cardType?, ranks?} config). */
export function cardInPackPool(card, pack, { severed = [] } = {}) {
  if (!pack || !isRegularCard(card, { severed })) return false;
  const id = String(card.id);
  const type = card.type;
  let typeOk;
  switch (pack.filter) {
    case "slot_item":
      typeOk = type === "slot" || type === "item";
      break;
    case "themed": {
      const table = THEMED_PACK_CARD_IDS[pack.id];
      typeOk = table ? table.has(id) : (type === "slot" || type === "item");
      break;
    }
    case "rare":
      typeOk = type === (pack.cardType ?? "slot");
      break;
    case "all":
      typeOk = true;
      break;
    default:
      typeOk = type === pack.filter;
  }
  if (!typeOk) return false;
  const ranks = packRanks(pack);
  if (!ranks) return true;
  const rank = String(card.rank ?? "").trim().toUpperCase();
  return ranks.some((value) => String(value).toUpperCase() === rank);
}

/** Cards that can drop from `pack` (array, catalogue order). */
export function packPool(cards, pack, { severed = [] } = {}) {
  if (!Array.isArray(cards) || !pack) return [];
  const severedSet = toIdSet(severed);
  return cards.filter((card) => cardInPackPool(card, pack, { severed: severedSet }));
}

/* ---------- Unlock facts & progress ---------- */

function count(value) {
  const n = Number(value);
  return Number.isFinite(n) && n > 0 ? Math.floor(n) : 0;
}

function catalogGet(catalogById, id) {
  if (!catalogById) return null;
  if (catalogById instanceof Map) return catalogById.get(id) ?? null;
  if (typeof catalogById === "object") return catalogById[id] ?? null;
  return null;
}

function countOwnedSlots(owned, catalogById) {
  let total = 0;
  for (const id of owned) {
    const card = catalogGet(catalogById, id);
    if (card ? card.type === "slot" : /^0\d\d$/.test(id)) total += 1;
  }
  return total;
}

const NORMALIZED = Symbol("normalizedPackFacts");

/**
 * facts = { ownedCardIds: Set|array, slotOwnedCount?, paidPacksCount, harvestCoinsTotal,
 *           bestHarvest, catalogById? }
 * slotOwnedCount is derived from ownedCardIds (+ catalogById, else the 000–099 id
 * range) when not supplied.
 */
function normalizeFacts(facts = {}) {
  if (facts && facts[NORMALIZED]) return facts;
  const source = facts && typeof facts === "object" ? facts : {};
  const owned = toIdSet(source.ownedCardIds);
  const slotOwned = Number.isFinite(Number(source.slotOwnedCount)) && source.slotOwnedCount !== null
    ? count(source.slotOwnedCount)
    : countOwnedSlots(owned, source.catalogById);
  let creatures = 0;
  for (const id of owned) {
    if (id !== STARTER_CREATURE_ID && CREATURE_CARD_IDS.has(id)) creatures += 1;
  }
  return {
    [NORMALIZED]: true,
    owned,
    collected: owned.size,
    creatures,
    slotOwned,
    paidPacks: count(source.paidPacksCount),
    harvestTotal: count(source.harvestCoinsTotal),
    bestHarvest: count(source.bestHarvest),
  };
}

function conditionRaw(condition, nf) {
  switch (condition.kind) {
    case "creature": return nf.creatures;
    case "collected": return nf.collected;
    case "harvestTotal": return nf.harvestTotal;
    case "ownsAny": return (condition.cards || []).some((id) => nf.owned.has(String(id))) ? 1 : 0;
    case "slotOwned": return nf.slotOwned;
    case "bestHarvest": return nf.bestHarvest;
    case "paidPacks": return nf.paidPacks;
    default: return 0;
  }
}

function progressFor(pack, nf) {
  if (pack.starterUnlocked) return { unlocked: true, conditions: [], best: 1 };
  const conditions = pack.unlock.map((condition) => {
    const raw = conditionRaw(condition, nf);
    const target = condition.target;
    return {
      kind: condition.kind,
      label: condition.label,
      value: Math.min(target, raw),
      target,
      done: raw >= target,
    };
  });
  const best = conditions.reduce((max, c) => Math.max(max, c.target > 0 ? c.value / c.target : 0), 0);
  return {
    unlocked: conditions.some((c) => c.done),
    conditions,
    best: Math.min(1, best),
  };
}

/**
 * Live unlock progress for one pack.
 * -> { unlocked, conditions: [{ kind, label, value, target, done }], best: 0..1 }
 * `unlocked` means "conditions met" (starter packs are always unlocked); value is
 * clamped to target so the UI can render "收录 4/6 种" bars directly.
 */
export function packUnlockProgress(packId, facts = {}) {
  const pack = findLadderPack(packId);
  if (!pack) return { unlocked: false, conditions: [], best: 0 };
  return progressFor(pack, normalizeFacts(facts));
}

/**
 * Old signature kept: { ownedCardIds, paidPacksCount, explicitUnlocked } plus optional
 * `facts` (harvest stats etc.). Returns every unlocked pack id in ladder order —
 * already-unlocked (explicit) packs stay unlocked. Does NOT grant gifts; use
 * refreshPackUnlocks() for the state transition.
 */
export function computeUnlockedPackIds({
  ownedCardIds = new Set(),
  paidPacksCount = 0,
  explicitUnlocked = [],
  facts = null,
} = {}) {
  const merged = {
    ...(facts && typeof facts === "object" ? facts : {}),
    ownedCardIds: facts?.ownedCardIds ?? ownedCardIds,
    paidPacksCount: facts?.paidPacksCount ?? paidPacksCount,
  };
  const nf = normalizeFacts(merged);
  const explicit = new Set((Array.isArray(explicitUnlocked) ? explicitUnlocked : []).map(String));
  return PACK_LADDER
    .filter((pack) => pack.starterUnlocked || explicit.has(pack.id) || progressFor(pack, nf).unlocked)
    .map((pack) => pack.id);
}

function factsWithBook(bookState, facts) {
  const source = facts && typeof facts === "object" ? facts : {};
  if (source[NORMALIZED]) return source;
  const stats = bookState && typeof bookState.stats === "object" && bookState.stats ? bookState.stats : {};
  return normalizeFacts({
    ...source,
    harvestCoinsTotal: source.harvestCoinsTotal ?? stats.harvestCoinsTotal,
    bestHarvest: source.bestHarvest ?? stats.bestHarvest,
  });
}

/**
 * Unlock state transition (mutates bookState):
 *  - starter packs missing from unlockedPacks are added silently;
 *  - every other pack whose conditions are met and that is NOT already in
 *    unlockedPacks is added, gets freePacks[id] += 1 when the ladder says gift,
 *    and is queued in pendingUnlocks for the unlock banner.
 * Packs already in unlockedPacks are never gifted (old saves keep their packs
 * without back-pay), so the gift happens exactly once per pack.
 * harvestCoinsTotal / bestHarvest fall back to bookState.stats.
 * -> newly unlocked (non-starter) pack ids, ladder order.
 */
export function refreshPackUnlocks(bookState, facts = {}) {
  if (!bookState || typeof bookState !== "object") return [];
  const unlocked = [];
  for (const id of Array.isArray(bookState.unlockedPacks) ? bookState.unlockedPacks : []) {
    const key = String(id);
    if (!unlocked.includes(key)) unlocked.push(key);
  }
  const freePacks = bookState.freePacks && typeof bookState.freePacks === "object" && !Array.isArray(bookState.freePacks)
    ? bookState.freePacks
    : {};
  const pending = Array.isArray(bookState.pendingUnlocks) ? bookState.pendingUnlocks : [];
  const nf = factsWithBook(bookState, facts);
  const newly = [];
  for (const pack of PACK_LADDER) {
    if (unlocked.includes(pack.id)) continue;
    if (pack.starterUnlocked) {
      unlocked.push(pack.id);
      continue;
    }
    if (!progressFor(pack, nf).unlocked) continue;
    unlocked.push(pack.id);
    if (pack.gift) freePacks[pack.id] = count(freePacks[pack.id]) + 1;
    if (!pending.includes(pack.id)) pending.push(pack.id);
    newly.push(pack.id);
  }
  bookState.unlockedPacks = unlocked;
  bookState.freePacks = freePacks;
  bookState.pendingUnlocks = pending;
  return newly;
}

/**
 * Session payload for the counter's padlocks / unlock panel.
 * -> [{ id, name, cost, cardsPerPack, unlocked, gifted, conditions: [{kind,label,value,target,done}], best }]
 * `unlocked` reflects bookState.unlockedPacks (starter packs always true);
 * `gifted` = unlocking this pack comes with one free pack ("立赠 1 包");
 * `best` is 1 for unlocked packs, else the closest condition's progress (0..1).
 */
export function packLadderView(bookState, facts = {}) {
  const nf = factsWithBook(bookState, facts);
  const unlockedSet = new Set(
    (Array.isArray(bookState?.unlockedPacks) ? bookState.unlockedPacks : []).map(String),
  );
  return PACK_LADDER.map((pack) => {
    const progress = progressFor(pack, nf);
    const unlocked = pack.starterUnlocked || unlockedSet.has(pack.id);
    return {
      id: pack.id,
      name: pack.name,
      cost: pack.cost,
      cardsPerPack: pack.cardsPerPack,
      unlocked,
      gifted: pack.gift,
      conditions: progress.conditions,
      best: unlocked ? 1 : progress.best,
    };
  });
}
