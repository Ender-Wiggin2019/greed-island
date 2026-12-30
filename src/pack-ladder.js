/* v4 pack ladder (docs/gameplay-v4.md §3): the 8 booster packs, their pools,
 * pack progress coefficients, the 16 reserved cards, unlock conditions
 * + live progress, and the one-time "unlock gift" free pack.
 *
 * Pure data + pure functions. This module imports NO other rule module:
 * game-rules.js and book-engine.js build on top of it, never the reverse. */

// The asset manifest is data-only. Never include a card before its layered
// edition is registered. Normal alt ownership does not unlock this finish.
import { ECONOMY } from "./domain/economy-config.ts";
import { PARALLAX_CARD_BY_ID, STEREO_FULL_ART_PACK_ID } from "./utils/parallax-cards.ts";

/* ---------- Card-id sets this module owns ---------- */

/** Event/Map-only cards: never in any regular pack pool (15 journey/easter-egg + 083 RPS Sword of Truth). */
export const RESERVED_EVENT_CARD_IDS = new Set([
  "000", "002", "017", "005", "008", "015", "031", "035",
  "046", "053", "054", "077", "079", "083", "092", "099",
]);

/** Selectable subsets of the ordinary Full Art register, in shop order. */
export const FULL_ART_TYPES = Object.freeze(["slot", "item", "spell"]);

/** Reserved cards are removed at pool time. Fortune includes four collection
 *  helpers: extra draws, missing cards, wishes, and recycling duplicates. */
export const THEMED_PACK_CARD_IDS = Object.freeze({
  dorias: new Set([
    "011", "012", "013", "015", "018", "020", "024", "025", "027", "029", "043", "044", "045", "046",
    "050", "057", "060", "062", "064", "073", "074", "075", "076", "077", "078", "079", "084", "089", "097", "098",
    "607", "unnumbered-non-beckoning-cat", "unnumbered-cursed-statue-of-lady-luck",
  ]),
});

/** Creature cards (same list as book-engine's creature tag). */
export const CREATURE_CARD_IDS = new Set([
  "001", "008", "022", "035", "049", "050", "051", "052", "053", "054", "096", "098", "099",
  "572", "585", "598", "673", "697", "711", "1217", "7018",
]);

/** Every new player gets 022 from the starter pack, so it never counts as
 *  "encountering" a creature in progression facts. */
const STARTER_CREATURE_ID = "022";

export const RARE_PACK_RANKS = Object.freeze(["SS", "S", "A"]);
export const RARE_PACK_WIDGET_COINS = ECONOMY.rareWidgetCoins;
export const FULL_ART_PACK_WIDGET_COINS = ECONOMY.fullArtWidgetCoins;
export const STEREO_ART_PACK_WIDGET_COINS = ECONOMY.stereoWidgetCoins;
export const STEREO_ART_PACK_ID = STEREO_FULL_ART_PACK_ID;

// Same-pack echo rewards may grant a standard full art, never another
// premium finish. A stack of ordinary vouchers cannot buy the stereo pack.
export function echoVoucherId(packId) {
  if (packId === STEREO_ART_PACK_ID || packId === "stereo_ten" || packId === "full_art_ten") return "full_art";
  if (packId === "rare_ten") return "rare";
  return packId;
}

/* ---------- The ladder ---------- */

const cond = (kind, target, label, extra = {}) => Object.freeze({ kind, target, label, ...extra });

const LADDER_SOURCE = [
  {
    id: "relic", name: "基础包", en: "BASIC PACK", cost: 10, cardsPerPack: 1,
    packWeight: 1, eventGaugeGain: 15, altMeterGain: 4, altChance: 0.015, luckScale: 0.35, dupExpMult: 1,
    filter: "slot_item", starterUnlocked: true, matchAll: false, unlock: [], gift: false,
  },
  {
    id: "spell", name: "咒语包", en: "SPELL PACK", cost: 45, cardsPerPack: 3,
    packWeight: 4, eventGaugeGain: 45, altMeterGain: 16, altChance: 0.035, luckScale: 0.6, dupExpMult: 1,
    filter: "spell",
    matchAll: true,
    unlock: [cond("collected", 10, "收录 10 种非咒语卡"), cond("widgetActions", 2, "照料秘宝 2 次")],
    gift: true,
  },
  {
    id: "dorias", name: "奇运包", en: "FORTUNE PACK", cost: 36, cardsPerPack: 2,
    packWeight: 4, eventGaugeGain: 42, altMeterGain: 18, altChance: 0.05, luckScale: 0.85, dupExpMult: 1,
    filter: "themed",
    matchAll: true,
    unlock: [cond("packSpend", 180, "累计购包 180 金币"), cond("widgetCoins", 90, "秘宝产出 90 金币")],
    gift: true,
  },
  {
    id: "pure_slot", name: "指定包", en: "SPECIFIED PACK", cost: 40, cardsPerPack: 1,
    packWeight: 4, eventGaugeGain: 48, altMeterGain: 24, altChance: 0.10, luckScale: 1.25, dupExpMult: 2,
    filter: "slot",
    matchAll: true,
    unlock: [cond("slotOwned", 20, "拥有 20 种指定卡"), cond("eventsDone", 10, "完成 10 次岛屿旅途")],
    gift: true,
  },
  {
    id: "rare", name: "稀有包", en: "RARE PACK", cost: 90, cardsPerPack: 1,
    packWeight: 9, eventGaugeGain: 85, altMeterGain: 50, altChance: 0.22, luckScale: 1.8, dupExpMult: 3,
    filter: "rare",
    cardType: "slot", ranks: RARE_PACK_RANKS,
    matchAll: true,
    unlock: [cond("collected", 38, "收录 38 种非咒语卡"), cond("widgetCoins", RARE_PACK_WIDGET_COINS, `秘宝产出 ${RARE_PACK_WIDGET_COINS} 金币`)],
    gift: true,
  },
  {
    id: "slot_trio", name: "指定三连", en: "SPECIFIED TRIO", cost: 110, cardsPerPack: 3,
    packWeight: 11, eventGaugeGain: 100, altMeterGain: 60, altChance: 0.10, luckScale: 1.15, dupExpMult: 2,
    filter: "slot",
    matchAll: true,
    unlock: [cond("packSpend", 1500, "累计购包 1500 金币"), cond("slotOwned", 38, "拥有 38 种指定卡")],
    gift: true,
  },
  {
    id: "full_art", name: "全幅包", en: "FULL ART PACK", cost: ECONOMY.fullArtCost, cardsPerPack: 1,
    packWeight: 24, eventGaugeGain: 100, altMeterGain: 100, altChance: 1, luckScale: 1, dupExpMult: 2,
    filter: "all",
    forceAlt: true, affixTable: "fullArt", affixFloor: "A",
    matchAll: true,
    unlock: [cond("collected", 54, "收录 54 种非咒语卡"), cond("widgetCoins", FULL_ART_PACK_WIDGET_COINS, `秘宝产出 ${FULL_ART_PACK_WIDGET_COINS} 金币`)],
    gift: true,
  },
  {
    id: STEREO_ART_PACK_ID, name: "立体全幅包", en: "STEREO FULL ART", cost: ECONOMY.stereoArtCost, cardsPerPack: 1,
    packWeight: 24, eventGaugeGain: 100, altMeterGain: 100, altChance: 1, luckScale: 1, dupExpMult: 2,
    filter: "stereo", forceAlt: true, affixTable: "fullArt", affixFloor: "A",
    matchAll: true,
    unlock: [cond("collected", 70, "收录 70 种非咒语卡"), cond("widgetCoins", STEREO_ART_PACK_WIDGET_COINS, `秘宝产出 ${STEREO_ART_PACK_WIDGET_COINS} 金币`)],
    gift: false,
  },
];

const LEGACY_PACK_META = Object.freeze({
  wilds: Object.freeze({ packWeight: 3, eventGaugeGain: 22, altMeterGain: 14, altChance: 0.035, luckScale: 0.65, dupExpMult: 1 }),
  adventure: Object.freeze({ packWeight: 3, eventGaugeGain: 24, altMeterGain: 15, altChance: 0.035, luckScale: 0.65, dupExpMult: 1 }),
});

const RELIC_LADDER_BASE = LADDER_SOURCE.find((entry) => entry.id === "relic");

// Antokiba S02 ten-draw progression coefficients (kept outside PACK_LADDER so
// ordinary shop listings stay unchanged). eventGaugeGain = 10x basic pack (150,
// 0.75/coin monotone diminishing curve below slot_trio's 0.91/coin); packWeight
// stays strictly below 16 so one 6-off discounted ten-draw cannot self-sustain
// 027/054 16-point loops; altMeterGain matches cost * 0.4 between slot_trio (60)
// and full_art (100).
export const TEN_DRAW_PACK_META = Object.freeze({
  packWeight: 15,
  eventGaugeGain: (Number(RELIC_LADDER_BASE?.eventGaugeGain) || 15) * 10,
  altMeterGain: 80,
  altChance: Number(RELIC_LADDER_BASE?.altChance) || 0.015,
  luckScale: Number(RELIC_LADDER_BASE?.luckScale) || 0.35,
  dupExpMult: Number(RELIC_LADDER_BASE?.dupExpMult) || 1,
});

const SPECIAL_PACK_META = Object.freeze({
  trade_ten: TEN_DRAW_PACK_META,
});

/**
 * 3 Endgame Rare 10-Pull Packs unlocked by single-harvest coin OR max-card-mult breakthroughs.
 * Kept separate from the 8-pack standard `PACK_LADDER` so starter progression, dex pacing,
 * and standard 8-pack tests stay cleanly decoupled.
 */
const ENDGAME_TEN_SOURCE = [
  {
    id: "rare_ten", name: "稀有十连包", en: "RARE TEN-PULL", cost: 850, cardsPerPack: 10,
    packWeight: 15, eventGaugeGain: 150, altMeterGain: 100, altChance: 0.22, luckScale: 1.8, dupExpMult: 3,
    filter: "rare", cardType: "slot", ranks: RARE_PACK_RANKS, guaranteedMinRank: "S",
    forceAlt: false, endgame: true, starterUnlocked: false, matchAll: false, gift: true,
    unlock: [
      cond("bestHarvest", 500, "单次收获达到 500 金币"),
      cond("maxCardMult", 10, "产金卡自身倍率达到 ×10"),
    ],
  },
  {
    id: "full_art_ten", name: "全幅十连包", en: "FULL ART TEN-PULL", cost: 3800, cardsPerPack: 10,
    packWeight: 15, eventGaugeGain: 150, altMeterGain: 100, altChance: 1, luckScale: 1, dupExpMult: 2,
    filter: "all", forceAlt: true, affixTable: "fullArt", affixFloor: "A", guaranteedHighAffix: true,
    endgame: true, starterUnlocked: false, matchAll: false, gift: true,
    unlock: [
      cond("bestHarvest", 2000, "单次收获达到 2000 金币"),
      cond("maxCardMult", 16, "产金卡自身倍率达到 ×16"),
    ],
  },
  {
    id: "stereo_ten", name: "星耀立体十连包", en: "STEREO TEN-PULL", cost: 12800, cardsPerPack: 10,
    packWeight: 15, eventGaugeGain: 150, altMeterGain: 100, altChance: 1, luckScale: 1, dupExpMult: 2,
    filter: "stereo", forceAlt: true, affixTable: "fullArt", affixFloor: "A", guaranteedHighAffix: true,
    endgame: true, starterUnlocked: false, matchAll: false, gift: true,
    unlock: [
      cond("bestHarvest", 8000, "单次收获达到 8000 金币"),
      cond("maxCardMult", 24, "产金卡自身倍率达到 ×24"),
    ],
  },
];

function freezeLadderEntry(pack) {
  return Object.freeze({
    ...pack,
    packWeight: Math.max(1, Math.floor(Number(pack.packWeight) || 1)),
    eventGaugeGain: Math.max(1, Math.floor(Number(pack.eventGaugeGain) || 8)),
    altMeterGain: Math.max(1, Math.floor(Number(pack.altMeterGain) || 4)),
    altChance: Number.isFinite(Number(pack.altChance)) ? Math.max(0, Math.min(1, Number(pack.altChance))) : 0.04,
    luckScale: Number.isFinite(Number(pack.luckScale)) && Number(pack.luckScale) > 0 ? Number(pack.luckScale) : 1,
    dupExpMult: Math.max(1, Math.floor(Number(pack.dupExpMult) || 1)),
    forceAlt: Boolean(pack.forceAlt),
    endgame: Boolean(pack.endgame),
    starterUnlocked: Boolean(pack.starterUnlocked),
    matchAll: Boolean(pack.matchAll),
    unlock: Object.freeze([...pack.unlock]),
    gift: Boolean(pack.gift),
  });
}

export const PACK_LADDER = Object.freeze(LADDER_SOURCE.map(freezeLadderEntry));
export const ENDGAME_TEN_PACKS = Object.freeze(ENDGAME_TEN_SOURCE.map(freezeLadderEntry));
export const ENDGAME_TEN_PACK_IDS = Object.freeze(ENDGAME_TEN_PACKS.map((p) => p.id));
export const ALL_LADDER_PACKS = Object.freeze([...PACK_LADDER, ...ENDGAME_TEN_PACKS]);

const LADDER_BY_ID = new Map(ALL_LADDER_PACKS.map((pack) => [pack.id, pack]));

export function isEndgameTenPack(packId) {
  return ENDGAME_TEN_PACK_IDS.includes(String(packId || ""));
}

export const RETIRED_PACK_SIZES = Object.freeze({ adventure: 3, wilds: 2 });
export const isRetiredPack = id => Object.hasOwn(RETIRED_PACK_SIZES, id);
export const MAX_FREE_PACKS = 99;

// Repeated loads must neither mint vouchers nor erase balances above the
// ordinary cap when several old stacks are combined into one basic stack.
export function convertRetiredVouchers(freePacks) {
  for (const [id, cards] of Object.entries(RETIRED_PACK_SIZES)) {
    const qty = Math.min(MAX_FREE_PACKS, count(freePacks[id]));
    if (qty) freePacks.relic = count(freePacks.relic) + qty * cards;
    delete freePacks[id];
  }
}

export function addPackVouchers(freePacks, id, qty) {
  if (id === STEREO_ART_PACK_ID) return 0;
  const existing = count(freePacks[id]);
  const next = Math.min(Math.max(existing, MAX_FREE_PACKS), existing + count(qty));
  freePacks[id] = next;
  return Math.max(0, next - existing);
}

export const PACK_LADDER_IDS = Object.freeze(PACK_LADDER.map((pack) => pack.id));

export function findLadderPack(packId) {
  return LADDER_BY_ID.get(String(packId ?? "")) ?? null;
}

/**
 * Returns normalized pack progression coefficients for any ladder pack (or legacy/custom pack object).
 * Keeps task-card progress, Journey gauge gain, 004 altMeter, luck gain, and dup EXP proportional to pack tier.
 */
export function packProgressMeta(packOrId) {
  const rawId = typeof packOrId === "string" ? packOrId : String(packOrId?.id ?? "");
  const entry = findLadderPack(rawId);
  const special = SPECIAL_PACK_META[rawId] || null;
  const legacy = LEGACY_PACK_META[rawId] || null;
  const obj = packOrId && typeof packOrId === "object" ? packOrId : null;
  const pickInt = (key, fallback) => {
    if (Number.isFinite(Number(obj?.[key])) && Number(obj[key]) > 0) return Math.floor(Number(obj[key]));
    if (entry && Number.isFinite(Number(entry[key]))) return entry[key];
    if (special && Number.isFinite(Number(special[key]))) return special[key];
    if (legacy && Number.isFinite(Number(legacy[key]))) return legacy[key];
    return fallback;
  };
  const pickFloat = (key, fallback) => {
    if (Number.isFinite(Number(obj?.[key])) && Number(obj[key]) > 0) return Number(obj[key]);
    if (entry && Number.isFinite(Number(entry[key]))) return entry[key];
    if (special && Number.isFinite(Number(special[key]))) return special[key];
    if (legacy && Number.isFinite(Number(legacy[key]))) return legacy[key];
    return fallback;
  };
  const altChance = Number.isFinite(Number(obj?.altChance))
    ? Math.max(0, Math.min(1, Number(obj.altChance)))
    : entry
      ? entry.altChance
      : special
        ? special.altChance
        : legacy
          ? legacy.altChance
          : 0.04;
  return {
    packWeight: pickInt("packWeight", 1),
    eventGaugeGain: pickInt("eventGaugeGain", 8),
    altMeterGain: pickInt("altMeterGain", 4),
    altChance,
    luckScale: pickFloat("luckScale", 1),
    dupExpMult: pickInt("dupExpMult", 1),
  };
}

function unlockHintFor(pack) {
  if (pack.starterUnlocked) return "初始开放";
  return pack.unlock.map((c) => c.label).join(pack.matchAll ? " 且 " : " 或 ");
}

/** Old-shape rules kept for callers that read starterUnlocked / unlockHint / unlockTitle. */
export const PACK_UNLOCK_RULES = Object.freeze(Object.fromEntries(PACK_LADDER.map((pack) => [
  pack.id,
  Object.freeze({
    id: pack.id,
    starterUnlocked: pack.starterUnlocked,
    matchAll: pack.matchAll,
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

/**
 * Whether `cardId` is allowed to roll its Full-Art variant from a pack draw.
 * Event-limited cards can only drop Full-Art after the player has already unlocked
 * that card's Full-Art through its trial / arena / voucher path.
 */
export function canRollAltForCard(cardId, unlockedAltIds = []) {
  const id = String(cardId || "");
  if (!RESERVED_EVENT_CARD_IDS.has(id)) return true;
  return toIdSet(unlockedAltIds).has(id);
}

/** Regular card = not gm, not unowned event-reserved, and not on the 014 sever board. */
export function isRegularCard(card, { severed = [], recordedCardIds = [] } = {}) {
  if (!card || card.type === "gm") return false;
  const id = String(card.id);
  if (RESERVED_EVENT_CARD_IDS.has(id) && !toIdSet(recordedCardIds).has(id)) return false;
  return !toIdSet(severed).has(id);
}

function packRanks(pack) {
  if (Array.isArray(pack.ranks)) return pack.ranks;
  if (Array.isArray(pack.rankFilter)) return pack.rankFilter;
  return pack.filter === "rare" ? RARE_PACK_RANKS : null;
}

/** Whether `card` can drop from `pack` (a ladder entry or any {id, filter, cardType?, ranks?} config).
 *  Event-limited cards unlock into pools per variant:
 *   - Normal copy enters regular pools once recorded in `recordedCardIds`.
 *   - Full-Art copy enters Full-Art pools once recorded in `unlockedAltIds`.
 *   - Stereo copy enters Stereo pools once recorded in `unlockedStereoIds`.
 */
export function cardInPackPool(
  card,
  pack,
  { severed = [], recordedCardIds = [], unlockedAltIds = [], unlockedStereoIds = [] } = {},
) {
  if (!card || !pack || card.type === "gm") return false;
  const id = String(card.id);
  const severedSet = toIdSet(severed);
  if (severedSet.has(id)) return false;

  if (pack.id === STEREO_ART_PACK_ID || pack.id === "stereo_ten") {
    const isSlot = card.type === "slot";
    const isHighSpellOrItem = ["spell", "item"].includes(card.type) && ["S", "SS"].includes(card.rank);
    if (!isSlot && !isHighSpellOrItem) return false;
    const asset = PARALLAX_CARD_BY_ID.get(id);
    if (!asset) return false;
    if (asset.mapExclusive || RESERVED_EVENT_CARD_IDS.has(id)) {
      return toIdSet(unlockedStereoIds).has(id);
    }
    return true;
  }

  if (pack.id === "full_art" || pack.id === "full_art_ten") {
    if (RESERVED_EVENT_CARD_IDS.has(id) && !toIdSet(unlockedAltIds).has(id)) return false;
    const type = card.type;
    return FULL_ART_TYPES.includes(type) && (!pack.cardType || type === pack.cardType);
  }

  if (!isRegularCard(card, { severed: severedSet, recordedCardIds })) return false;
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
      typeOk = FULL_ART_TYPES.includes(type) && (!pack.cardType || type === pack.cardType);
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
export function packPool(
  cards,
  pack,
  { severed = [], recordedCardIds = [], unlockedAltIds = [], unlockedStereoIds = [] } = {},
) {
  if (!Array.isArray(cards) || !pack) return [];
  const severedSet = toIdSet(severed);
  const recordedSet = toIdSet(recordedCardIds);
  const unlockedAltSet = toIdSet(unlockedAltIds);
  const unlockedStereoSet = toIdSet(unlockedStereoIds);
  const options = {
    severed: severedSet,
    recordedCardIds: recordedSet,
    unlockedAltIds: unlockedAltSet,
    unlockedStereoIds: unlockedStereoSet,
  };
  return cards.filter((card) => cardInPackPool(card, pack, options));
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

/** Counts collectible non-spell, non-gm cards (slot + item); disposable spells never pad unlock counts. */
export function countCollectibleCards(owned, catalogById, catalogUnlocked) {
  let total = 0;
  const recorded = toIdSet(catalogUnlocked);
  for (const id of recorded.size ? new Set([...owned, ...recorded]) : owned) {
    const card = catalogGet(catalogById, id);
    if (card) {
      if (card.type === "slot" || card.type === "item") total += 1;
    } else if (owned.has(id) && !/^10\d\d$/.test(id) && !id.startsWith("-")) {
      // Legacy callers may lack a catalog. Never count unknown archive-only ids.
      total += 1;
    }
  }
  return total;
}

const NORMALIZED = Symbol("normalizedPackFacts");

/**
 * facts = { ownedCardIds: Set|array, slotOwnedCount?, paidPacksCount,
 *           widgetActions?, widgetCoinsTotal?, eventsDone?,
 *           harvests?, harvestCoinsTotal?, bestHarvest?, catalogById? }
 * `collected` includes permanent catalogUnlocked entries (slot + item); `slotOwnedCount`
 * is derived from ownedCardIds (+ catalogById, else the 000–099 id range).
 */
function normalizeFacts(facts = {}) {
  if (facts && facts[NORMALIZED]) return facts;
  const source = facts && typeof facts === "object" ? facts : {};
  const owned = toIdSet(source.ownedCardIds);
  const collected = countCollectibleCards(owned, source.catalogById, source.catalogUnlocked);
  const slotOwned = Number.isFinite(Number(source.slotOwnedCount)) && source.slotOwnedCount !== null
    ? count(source.slotOwnedCount)
    : countOwnedSlots(owned, source.catalogById);
  let creatures = 0;
  for (const id of owned) {
    if (id !== STARTER_CREATURE_ID && CREATURE_CARD_IDS.has(id)) creatures += 1;
  }
  const harvestTotal = count(source.harvestCoinsTotal);
  const widgetCoins = Math.max(count(source.widgetCoinsTotal), harvestTotal);
  const widgetActions = Math.max(count(source.widgetActions), count(source.harvests));
  const paidPacks = count(source.paidPacksCount);
  const packSpend = Math.max(count(source.packCoinsSpent), paidPacks * 10);
  return {
    [NORMALIZED]: true,
    owned,
    collected,
    creatures,
    slotOwned,
    paidPacks,
    packSpend,
    widgetActions,
    widgetCoins,
    eventsDone: count(source.eventsDone),
    harvestTotal,
    bestHarvest: Math.max(count(source.bestHarvest), count(source.maxSingleHarvestCoins)),
    maxCardMult: Number.isFinite(Number(source.maxCardMult)) ? Math.max(0, Number(source.maxCardMult)) : 0,
  };
}

function conditionRaw(condition, nf) {
  switch (condition.kind) {
    case "creature": return nf.creatures;
    case "collected": return nf.collected;
    case "harvestTotal": return Math.max(nf.harvestTotal, nf.widgetCoins);
    case "ownsAny": return (condition.cards || []).some((id) => nf.owned.has(String(id))) ? 1 : 0;
    case "slotOwned": return nf.slotOwned;
    case "bestHarvest": return nf.bestHarvest;
    case "maxCardMult": return nf.maxCardMult;
    case "paidPacks": return nf.paidPacks;
    case "packSpend": return nf.packSpend;
    case "widgetActions": return nf.widgetActions;
    case "widgetCoins": return nf.widgetCoins;
    case "eventsDone": return nf.eventsDone;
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
  const unlocked = pack.matchAll
    ? conditions.length > 0 && conditions.every((c) => c.done)
    : conditions.some((c) => c.done);
  let best = 0;
  if (unlocked) {
    best = 1;
  } else if (pack.matchAll && conditions.length > 0) {
    const sum = conditions.reduce((acc, c) => acc + (c.target > 0 ? Math.min(1, c.value / c.target) : 0), 0);
    best = Math.min(0.99, sum / conditions.length);
  } else {
    best = Math.min(
      1,
      conditions.reduce((max, c) => Math.max(max, c.target > 0 ? c.value / c.target : 0), 0),
    );
  }
  return {
    unlocked,
    conditions,
    best,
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
    catalogUnlocked: source.catalogUnlocked ?? bookState?.catalogUnlocked,
    packCoinsSpent: source.packCoinsSpent ?? stats.packCoinsSpent,
    widgetActions: source.widgetActions ?? stats.widgetActions,
    widgetCoinsTotal: source.widgetCoinsTotal ?? stats.widgetCoinsTotal,
    eventsDone: source.eventsDone ?? stats.eventsDone,
    harvests: source.harvests ?? stats.harvests,
    harvestCoinsTotal: source.harvestCoinsTotal ?? stats.harvestCoinsTotal,
    bestHarvest: Math.max(count(source.bestHarvest), count(stats.bestHarvest), count(stats.maxSingleHarvestCoins)),
    maxCardMult: Math.max(
      Number(source.maxCardMult) || 0,
      (Number(stats.maxCardMultX100) || 0) / 100,
    ),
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
    if (!isRetiredPack(key) && !unlocked.includes(key)) unlocked.push(key);
  }
  const freePacks = bookState.freePacks && typeof bookState.freePacks === "object" && !Array.isArray(bookState.freePacks)
    ? bookState.freePacks
    : {};
  convertRetiredVouchers(freePacks);
  const pending = Array.isArray(bookState.pendingUnlocks) ? bookState.pendingUnlocks.filter(id => !isRetiredPack(id)) : [];
  const nf = factsWithBook(bookState, facts);
  const newly = [];
  for (const pack of ALL_LADDER_PACKS) {
    if (unlocked.includes(pack.id)) continue;
    if (pack.starterUnlocked) {
      unlocked.push(pack.id);
      continue;
    }
    if (!progressFor(pack, nf).unlocked) continue;
    unlocked.push(pack.id);
    if (pack.gift) addPackVouchers(freePacks, pack.id, 1);
    if (!pending.includes(pack.id)) pending.push(pack.id);
    newly.push(pack.id);
  }
  bookState.unlockedPacks = unlocked;
  bookState.freePacks = freePacks;
  bookState.pendingUnlocks = pending;
  return newly;
}

/** Session payload for the 3 Endgame Rare 10-Pull packs. */
export function endgamePackView(bookState, facts = {}) {
  const nf = factsWithBook(bookState, facts);
  const unlockedSet = new Set(
    (Array.isArray(bookState?.unlockedPacks) ? bookState.unlockedPacks : []).map(String),
  );
  return ENDGAME_TEN_PACKS.map((pack) => {
    const progress = progressFor(pack, nf);
    const unlocked = unlockedSet.has(pack.id);
    return {
      id: pack.id,
      name: pack.name,
      en: pack.en,
      cost: pack.cost,
      cardsPerPack: pack.cardsPerPack,
      unlocked,
      gifted: pack.gift,
      endgame: true,
      matchAll: pack.matchAll,
      conditions: progress.conditions,
      best: unlocked ? 1 : progress.best,
    };
  });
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
      matchAll: pack.matchAll,
      conditions: progress.conditions,
      best: unlocked ? 1 : progress.best,
    };
  });
}
