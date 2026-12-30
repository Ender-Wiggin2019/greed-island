/* ============================================================================
 * GREED ISLAND · "BOOK!" 出战页 · 规则核心 (rules v4)
 *
 * Pure shared rules module used by the Local Browser API, the Node SQLite /
 * Cloudflare D1 server runtime and the React UI. No Node-only APIs; every
 * random / time dependency is injected (`random`, `now`).
 *
 * Mental model (docs/gameplay-v4.md §4–§5):
 *  - Book! has PAGES (3 → 4/5/6 as the collection grows, ≤ 12 with bonus
 *    pages). Cards placed in Book! occupy pages; the active (non-overflow)
 *    row is what works.
 *  - Money is made by 7 VAULT cards that accrue over time / packs while they
 *    sit in Book!. Claiming them is a HARVEST: the vault total is the base,
 *    then every active card resolves LEFT → RIGHT (additive base first,
 *    multipliers later, retriggers, copies, neighbours). No cap on the total.
 *  - Every card carries ONE exclusive effect (one short line) and 1–2 random
 *    universal affixes (12 kinds, D / B / A / S / SS).
 *  - Growth cards gain permanent per-card-id EXP while they sit in Book! and
 *    level up (eggs hatch / awaken).
 *  - Opening packs feeds Book! (exp, vault progress, vouchers) — it never
 *    pays a Book! coin return any more.
 * ============================================================================ */

import { normalizeArenaState } from "./domain/nen-session.js";
import { ECONOMY } from "./domain/economy-config.ts";
import { creditFixedExperience, eggProgressOf } from "./domain/growth-credit.ts";
import { normalizeEconomy, payReturn } from "./domain/economy.ts";
import { isRegisteredStereoCard } from "./utils/stereo-collection.js";
import { normalizeEndings } from "./domain/endings.js";
import { islandPass } from "./island-pass.js";
import { MAX_FREE_PACKS, RETIRED_PACK_SIZES, STEREO_ART_PACK_ID, addPackVouchers, computeUnlockedPackIds, convertRetiredVouchers, echoVoucherId, isRetiredPack, packProgressMeta } from "./pack-ladder.js";
import { evaluateBookPipeline } from "./domain/book-pipeline.ts";
import { BOOK_MAX_CARDS, BOOK_MAX_PAGES, SLIMMING_POTION_ID } from "./domain/book-limits.ts";
import { computeCardLevelById, getCardGrowthSpec, resolveCardEffectLine, resolveCardLevelValue } from "./cards/core/growth-curves.ts";

// NOTE: BOOK_GAMEPLAY_VERSION gates the one-time v1 -> v2 beta migration in both
// runtimes. Rules v3 / v4 are data-compatible upgrades handled inside
// normalization, so this constant must stay at 2.
export const BOOK_GAMEPLAY_VERSION = 2;
export const BOOK_RULES_VERSION = 4;

export const BASE_BOOK_SLOTS = 3;
export const MAX_BOOK_SLOTS = 12; // pages, including bonus pages
export const MAX_BOOK_CARDS = BOOK_MAX_CARDS; // cards, including page-free cards
export const MAX_DISCOUNT_RATE = 0.3;
export const MAX_TRIGGERS_PER_CARD = 4;
/** @deprecated v3 return-ratio scale; kept only so old UI imports resolve. Unused by any rule. */
export const BASE_PER_FULL_RETURN = 32;

const MAX_DICE_STREAK = 12;
const MAX_SEVER_SLOTS = 12;
const SHATTER_LOG_SIZE = 5;
const MAX_V6_HARVEST_RETURN = 4;

/* ---------- Pages ---------- */

export const BOOK_PAGE_UNLOCKS = Object.freeze([
  Object.freeze({ pages: 4, uniqueCards: 12 }),
  Object.freeze({ pages: 5, uniqueCards: 30 }),
  Object.freeze({ pages: 6, uniqueCards: 60 }),
  Object.freeze({ pages: 7, uniqueCards: 95 }),
  Object.freeze({ pages: 8, uniqueCards: 130 }),
  Object.freeze({ pages: 9, uniqueCards: 160 }),
]);

export function basePagesFor(uniqueOwned = 0) {
  let pages = BASE_BOOK_SLOTS;
  for (const step of BOOK_PAGE_UNLOCKS) {
    if (uniqueOwned >= step.uniqueCards) pages = Math.max(pages, step.pages);
  }
  return pages;
}

export function nextPageUnlock(uniqueOwned = 0) {
  const step = BOOK_PAGE_UNLOCKS.find((s) => uniqueOwned < s.uniqueCards);
  if (!step) return null;
  return { pages: step.pages, uniqueCards: step.uniqueCards, remaining: step.uniqueCards - uniqueOwned };
}

function withBonusPages(unlock, bonusPages = 0, maxPages = MAX_BOOK_SLOTS) {
  if (!unlock || !bonusPages) return unlock;
  return { ...unlock, pages: Math.min(maxPages, unlock.pages + bonusPages) };
}

/* ---------- Unified Affix Rarity Tiers (matches src/utils/rarity.js) ---------- */

export const AFFIX_RANK_ORDER = Object.freeze(["D", "B", "A", "S", "SS"]);

export const AFFIX_RARITIES = Object.freeze({
  D: Object.freeze({ rank: "D", order: 1, tierId: "matte", key: "tier-matte", label: "普通", accent: "#e2d7bc", glow: "rgba(232, 222, 196, 0.34)" }),
  B: Object.freeze({ rank: "B", order: 2, tierId: "satin", key: "tier-satin", label: "精良", accent: "#58c2ff", glow: "rgba(84, 190, 255, 0.56)" }),
  A: Object.freeze({ rank: "A", order: 3, tierId: "holo", key: "tier-holo", label: "史诗", accent: "#c973ff", glow: "rgba(196, 108, 255, 0.78)" }),
  S: Object.freeze({ rank: "S", order: 4, tierId: "cosmos", key: "tier-cosmos", label: "传说", accent: "#ff9124", glow: "rgba(255, 138, 28, 0.86)" }),
  SS: Object.freeze({ rank: "SS", order: 5, tierId: "mythic", key: "tier-mythic", label: "神话", accent: "#ffd83d", glow: "rgba(255, 206, 46, 0.9)" }),
});

export function affixRankOrder(rank) {
  return AFFIX_RARITIES[String(rank || "D").toUpperCase()]?.order ?? 1;
}

export function upgradeAffixRank(rank, steps = 1) {
  const idx = AFFIX_RANK_ORDER.indexOf(String(rank || "D").toUpperCase());
  const safe = idx >= 0 ? idx : 0;
  return AFFIX_RANK_ORDER[Math.min(AFFIX_RANK_ORDER.length - 1, safe + Math.max(0, steps))];
}

/** Card rank -> affix rarity. The exclusive affix always shares the card's rarity. */
export function cardAffixRank(card) {
  const r = String(card?.rank || "").toUpperCase();
  if (r === "SS") return "SS";
  if (r === "S") return "S";
  if (r === "A") return "A";
  if (r === "B" || r === "C") return "B";
  return "D";
}

/* ---------- Small shared helpers ---------- */

const fmtNum = (n) => (Number.isInteger(n) ? String(n) : Number(n).toFixed(2).replace(/0+$/, "").replace(/\.$/, ""));
const r2 = (n) => Number((Number(n) || 0).toFixed(2));
const toSet = (v) => (v instanceof Set ? v : new Set(v ? Array.from(v, String) : []));
const clampNum = (v, lo, hi) => Math.max(lo, Math.min(hi, Number.isFinite(Number(v)) ? Number(v) : lo));
const clampInt = (v, lo, hi) => Math.floor(clampNum(v, lo, hi));
const isObj = (v) => Boolean(v) && typeof v === "object" && !Array.isArray(v);

function safeRandom(random) {
  const value = Number(typeof random === "function" ? random() : Math.random());
  return Number.isFinite(value) && value >= 0 && value < 1 ? value : Math.random();
}

const PACK_SHORT_NAMES = Object.freeze({
  relic: "基础包", adventure: "冒险包", dorias: "奇运包", spell: "咒语包",
  pure_slot: "指定包", rare: "稀有包", slot_trio: "指定三连", full_art: "全幅包", stereo_art: "立体全幅包", starter: "基础包",
});
const packName = (id) => PACK_SHORT_NAMES[id] || "卡包";

/* ---------- Universal Affixes v4 (12 kinds, contract §4) ----------
 * `values[rank]` is the raw value; `text(v)` one short line; `detail(v)` exact.
 * `timing` says when it works: layout | harvest | pack | battle. */

export const UNIVERSAL_AFFIXES = Object.freeze({
  expand: Object.freeze({
    id: "expand", name: "扩容", category: "space", timing: "layout", weight: 5,
    values: Object.freeze({
      B: Object.freeze({ cost: 0.5, pages: 0 }),
      A: Object.freeze({ cost: 0, pages: 0 }),
      S: Object.freeze({ cost: 0, pages: 1 }),
      SS: Object.freeze({ cost: 0, pages: 2 }),
    }),
    text: (v) => (v.cost > 0 ? "只占半页" : v.pages > 0 ? `不占页，页数 +${v.pages}` : "不占页"),
    detail: (v) => (v.cost > 0
      ? "放入 Book! 只占 ½ 页"
      : v.pages > 0 ? `放入 Book! 不占页，且 Book! 页数 +${v.pages}` : "放入 Book! 不占页"),
  }),
  gilt: Object.freeze({
    id: "gilt", name: "铸金", category: "base", timing: "harvest", weight: 18,
    values: Object.freeze({ D: 6, B: 10, A: 16, S: 26, SS: 42 }),
    text: (v) => `开库底金 +${v}`,
    detail: (v) => `开库时每次触发：底金 +${v}`,
  }),
  radiance: Object.freeze({
    id: "radiance", name: "棱光", category: "mult", timing: "harvest", weight: 9,
    values: Object.freeze({ A: 1.25, S: 1.45, SS: 1.75 }),
    text: (v) => `开库倍率 ×${fmtNum(v)}`,
    detail: (v) => `开库时每次触发：倍率 ×${fmtNum(v)}`,
  }),
  crystal: Object.freeze({
    id: "crystal", name: "晶脆", category: "risk", timing: "harvest", weight: 6,
    values: Object.freeze({
      B: Object.freeze({ x: 1.6, odds: 6, burst: 40 }),
      A: Object.freeze({ x: 1.9, odds: 7, burst: 80 }),
      S: Object.freeze({ x: 2.3, odds: 8, burst: 140 }),
      SS: Object.freeze({ x: 2.8, odds: 10, burst: 220 }),
    }),
    text: (v) => `开库 ×${fmtNum(v.x)}，易碎`,
    detail: (v) => `开库时每次触发：倍率 ×${fmtNum(v.x)}；开库后 1/${v.odds} 概率碎裂（词条消失），碎时爆出 +${v.burst} 金币`,
  }),
  resound: Object.freeze({
    id: "resound", name: "重鸣", category: "trigger", timing: "harvest", weight: 5,
    values: Object.freeze({ A: 0.5, S: 1, SS: 2 }),
    text: (v) => (v < 1 ? "50% 再触发 1 次" : `再触发 ${v} 次`),
    detail: (v) => (v < 1 ? "开库时本卡 50% 概率再触发 1 次" : `开库时本卡再触发 ${v} 次`),
  }),
  extra_draw: Object.freeze({
    id: "extra_draw", name: "叠张", category: "draw", timing: "pack", weight: 8,
    values: Object.freeze({
      B: Object.freeze({ p1: 14, p2: 0 }),
      A: Object.freeze({ p1: 24, p2: 0 }),
      S: Object.freeze({ p1: 36, p2: 0 }),
      SS: Object.freeze({ p1: 52, p2: 8 }),
    }),
    text: (v) => `开包 ${v.p1}% 多开 1 张`,
    detail: (v) => `每次开包 ${v.p1}% 概率多开 1 张牌${v.p2 ? `；另有 ${v.p2}% 概率多开 2 张` : ""}`,
  }),
  encore: Object.freeze({
    id: "encore", name: "连封", category: "economy", timing: "pack", weight: 7,
    values: Object.freeze({
      B: Object.freeze({ pct: 6, fullArt: 0 }),
      A: Object.freeze({ pct: 10, fullArt: 0 }),
      S: Object.freeze({ pct: 15, fullArt: 2 }),
      SS: Object.freeze({ pct: 22, fullArt: 5 }),
    }),
    text: (v) => `开包 ${v.pct}% 赠同款券`,
    detail: (v) => `每次开包 ${v.pct}% 概率获赠同款免费卡包券${v.fullArt ? `，其中 ${v.fullArt}% 改赠全幅包券` : ""}。立体全幅包只返普通全幅包券。`,
  }),
  foil: Object.freeze({
    id: "foil", name: "彩印", category: "luck", timing: "pack", weight: 8,
    values: Object.freeze({
      B: Object.freeze({ alt: 1.2, voucherPct: 0, voucher: null }),
      A: Object.freeze({ alt: 1.4, voucherPct: 0, voucher: null }),
      S: Object.freeze({ alt: 1.6, voucherPct: 30, voucher: "rare" }),
      SS: Object.freeze({ alt: 1.8, voucherPct: 30, voucher: "full_art" }),
    }),
    text: (v) => `异画率 ×${fmtNum(v.alt)}`,
    detail: (v) => `全幅异画概率 ×${fmtNum(v.alt)}${v.voucher ? `；开出异画时 ${v.voucherPct}% 赠${packName(v.voucher)}券` : ""}`,
  }),
  quest: Object.freeze({
    id: "quest", name: "历练", category: "growth", timing: "harvest", weight: 10,
    values: Object.freeze({ D: 1, B: 2, A: 3, S: 4, SS: 6 }),
    text: (v) => `历练每层底金 +${v}`,
    detail: (v) => `每次开库 / 胜战 / 事件 +1 层；开库时每层底金 +${v}；每满 8 层倍率 ×1.15（叠乘）`,
  }),
  breaker: Object.freeze({
    id: "breaker", name: "破甲", category: "battle", timing: "battle", weight: 7,
    values: Object.freeze({
      B: Object.freeze({ coins: 15, ignoreWall: false }),
      A: Object.freeze({ coins: 25, ignoreWall: false }),
      S: Object.freeze({ coins: 40, ignoreWall: true }),
      SS: Object.freeze({ coins: 60, ignoreWall: true }),
    }),
    text: (v) => `对决多抢 ${v.coins} 金币`,
    detail: (v) => `对决偷窃 / 进攻命中额外抢 +${v.coins} 金币${v.ignoreWall ? "；无视普通防壁" : ""}`,
  }),
  ward: Object.freeze({
    id: "ward", name: "念甲", category: "battle", timing: "battle", weight: 7,
    values: Object.freeze({
      B: Object.freeze({ shields: 1, reflect: false }),
      A: Object.freeze({ shields: 1, reflect: false }),
      S: Object.freeze({ shields: 2, reflect: true }),
      SS: Object.freeze({ shields: 2, reflect: true }),
    }),
    text: (v) => `开局防盾 ${v.shields} 层`,
    detail: (v) => `对决开局自带 ${v.shields} 层免费防盾${v.reflect ? "；格挡时反弹给对手" : ""}`,
  }),
  keen: Object.freeze({
    id: "keen", name: "敏锐", category: "battle", timing: "battle", weight: 7,
    values: Object.freeze({
      B: Object.freeze({ reveal: 1, flee: 10, seeIntent: false }),
      A: Object.freeze({ reveal: 2, flee: 15, seeIntent: false }),
      S: Object.freeze({ reveal: 2, flee: 20, seeIntent: true }),
      SS: Object.freeze({ reveal: 3, flee: 25, seeIntent: true }),
    }),
    text: (v) => `看穿 ${v.reveal} 张，逃跑 +${v.flee}%`,
    detail: (v) => `对决开局看穿 NPC ${v.reveal} 张卡，逃跑率 +${v.flee}%${v.seeIntent ? "；始终预知对手意图" : ""}`,
  }),
});

export const UNIVERSAL_AFFIX_LIST = Object.freeze(Object.values(UNIVERSAL_AFFIXES));

function affixMinRank(def) {
  return AFFIX_RANK_ORDER.find((r) => def.values[r] !== undefined) || "D";
}

function affixMaxRank(def) {
  return [...AFFIX_RANK_ORDER].reverse().find((r) => def.values[r] !== undefined) || "SS";
}

function clampRankFor(def, rank) {
  const r = String(rank || "").toUpperCase();
  if (def.values[r] !== undefined) return r;
  const allowed = AFFIX_RANK_ORDER.filter((x) => def.values[x] !== undefined);
  const order = affixRankOrder(r);
  return allowed.find((x) => affixRankOrder(x) >= order) || allowed[allowed.length - 1];
}

export function describeUniversalAffix(affix) {
  const def = UNIVERSAL_AFFIXES[affix?.id];
  if (!def) return null;
  const rank = clampRankFor(def, String(affix.rank || affixMinRank(def)).toUpperCase());
  const rankSpec = AFFIX_RARITIES[rank];
  const value = def.values[rank];
  return {
    id: def.id,
    kind: "universal",
    name: def.name,
    category: def.category,
    timing: def.timing,
    rank,
    rankLabel: rankSpec.label,
    tierKey: rankSpec.key,
    tierId: rankSpec.tierId,
    accent: rankSpec.accent,
    value,
    text: def.text(value),
    detail: def.detail(value),
    short: `${def.name} ${rank}`,
    // Backward-compatible aliases for older UI code paths
    effectLabel: def.text(value),
    summary: def.detail(value),
  };
}

/* ---------- Affix id migration (v2 -> v3 -> v4, contract §4.3) ----------
 * Lossless and idempotent. When two old affixes on one card land on the same
 * v4 id, the higher rank is kept and bumped one more step (clamped). */

const V2_TO_V3 = Object.freeze({
  coin_base: "gild", treasure: "gild", coin_mult: "laser", rebate: "interest", discount: "bargain",
  luck_flat: "omen", luck_gain: "omen", alt_foil: "iris", retrigger_right: "echo", mirror_left: "laser",
  chain_pack: "invite", expand: "growth",
});

const V3_TO_V4 = Object.freeze({
  gild: "gilt", laser: "radiance", prism: "radiance", glass: "crystal", echo: "resound", growth: "quest",
  interest: "gilt", invite: "encore", omen: "foil", iris: "foil", bargain: "encore", negative: "expand",
});

/**
 * Maps one stored affix to v4. `fromRules < 3` means the save predates rules v3,
 * where `expand` was the v2 growth affix (S/SS = page-free), not v4 扩容.
 * Returns { id, rank, legacy } or null for unknown ids.
 */
function migrateAffix(item, fromRules = BOOK_RULES_VERSION) {
  if (!item || typeof item !== "object") return null;
  let id = String(item.id || "");
  let rank = String(item.rank || "D").toUpperCase();
  if (!AFFIX_RARITIES[rank]) rank = "D";
  const v2Expand = id === "expand" && Number(fromRules) < 3;
  if (UNIVERSAL_AFFIXES[id] && !v2Expand) return { id, rank: clampRankFor(UNIVERSAL_AFFIXES[id], rank), legacy: false };
  if (V2_TO_V3[id] && (!V3_TO_V4[id] || v2Expand)) {
    const hi = affixRankOrder(rank) >= affixRankOrder("A");
    if (id === "expand") id = affixRankOrder(rank) >= affixRankOrder("S") ? "negative" : "growth";
    else if (id === "coin_mult" && hi) id = "prism";
    else id = V2_TO_V3[id];
  }
  if (!V3_TO_V4[id]) return null;
  if (id === "laser" && affixRankOrder(rank) < affixRankOrder("A")) rank = "A";
  if (id === "negative" && affixRankOrder(rank) < affixRankOrder("S")) rank = "S";
  const v4 = V3_TO_V4[id];
  return { id: v4, rank: clampRankFor(UNIVERSAL_AFFIXES[v4], rank), legacy: true };
}

/** Normalizes one card's affix shelf (and migrates old ids). */
export function normalizeCardAffixEntry(raw, hasAltArt = false, { fromRules = BOOK_RULES_VERSION } = {}) {
  const groups = new Map(); // v4 id -> { best, count, legacy }
  const rawToV4 = new Map();
  if (Array.isArray(raw?.unlocked)) {
    for (const item of raw.unlocked) {
      const mapped = migrateAffix(item, fromRules);
      if (!mapped) continue;
      rawToV4.set(String(item.id), mapped.id);
      const g = groups.get(mapped.id) || { best: mapped.rank, count: 0, legacy: false };
      if (affixRankOrder(mapped.rank) > affixRankOrder(g.best)) g.best = mapped.rank;
      g.count += 1;
      g.legacy = g.legacy || mapped.legacy;
      groups.set(mapped.id, g);
    }
  }
  const unlocked = [];
  for (const [id, g] of groups) {
    const def = UNIVERSAL_AFFIXES[id];
    let rank = g.best;
    if (g.count >= 2 && g.legacy) {
      const bumped = upgradeAffixRank(rank, 1);
      rank = affixRankOrder(bumped) <= affixRankOrder(affixMaxRank(def)) ? bumped : affixMaxRank(def);
    }
    unlocked.push({ id, rank: clampRankFor(def, rank) });
  }
  unlocked.sort((a, b) => affixRankOrder(b.rank) - affixRankOrder(a.rank) || a.id.localeCompare(b.id));
  const have = new Set(unlocked.map((a) => a.id));
  const maxSlots = cardMaxAffixSlots(hasAltArt);
  const equipped = [];
  if (Array.isArray(raw?.equipped)) {
    for (const rawId of raw.equipped) {
      const id = rawToV4.get(String(rawId)) || migrateAffix({ id: rawId, rank: "S" }, fromRules)?.id || String(rawId);
      if (have.has(id) && !equipped.includes(id) && equipped.length < maxSlots) equipped.push(id);
    }
  }
  if (equipped.length === 0) {
    for (const item of unlocked) {
      if (equipped.length >= maxSlots) break;
      equipped.push(item.id);
    }
  }
  return { unlocked, equipped };
}

/* ---------- Affix codex helpers ---------- */

/** All allowed ranks of a universal affix with their wording, weakest first. */
export function universalAffixLadder(affixId) {
  const def = UNIVERSAL_AFFIXES[affixId];
  if (!def) return [];
  return AFFIX_RANK_ORDER.filter((r) => def.values[r] !== undefined).map((rank) => {
    const v = def.values[rank];
    return { rank, text: def.text(v), detail: def.detail(v) };
  });
}

const AFFIX_RANK_WEIGHTS = Object.freeze({
  low: Object.freeze([{ rank: "D", w: 46 }, { rank: "B", w: 32 }, { rank: "A", w: 15 }, { rank: "S", w: 5.5 }, { rank: "SS", w: 1.5 }]),
  mid: Object.freeze([{ rank: "D", w: 28 }, { rank: "B", w: 36 }, { rank: "A", w: 23 }, { rank: "S", w: 10 }, { rank: "SS", w: 3 }]),
  high: Object.freeze([{ rank: "D", w: 10 }, { rank: "B", w: 28 }, { rank: "A", w: 34 }, { rank: "S", w: 21 }, { rank: "SS", w: 7 }]),
  alt: Object.freeze([{ rank: "D", w: 0 }, { rank: "B", w: 22 }, { rank: "A", w: 38 }, { rank: "S", w: 28 }, { rank: "SS", w: 12 }]),
  fullArt: Object.freeze([{ rank: "A", w: 50 }, { rank: "S", w: 35 }, { rank: "SS", w: 15 }]),
});

/**
 * Odds that ONE universal affix roll lands on this affix at this exact rank.
 * Returns { p, oneIn, share } (share = the affix's share of all rolls).
 */
export function universalAffixOdds(affixId, rank, tableKey = "mid") {
  const def = UNIVERSAL_AFFIXES[affixId];
  if (!def) return null;
  const total = UNIVERSAL_AFFIX_LIST.reduce((s, a) => s + a.weight, 0);
  const share = def.weight / total;
  const table = AFFIX_RANK_WEIGHTS[tableKey] || AFFIX_RANK_WEIGHTS.mid;
  const eligible = table.filter((e) => def.values[e.rank] !== undefined && e.w > 0);
  const sum = eligible.reduce((s, e) => s + e.w, 0) || 1;
  const p = share * ((eligible.find((e) => e.rank === String(rank).toUpperCase())?.w || 0) / sum);
  return { p, oneIn: p > 0 ? Math.round(1 / p) : null, share };
}

/** Ranks E–H non-spell cards have no Book! affixes (only special explicit-money / unspoiled hidden easter eggs). */
export const NON_AFFIX_RANKS = Object.freeze(new Set(["E", "F", "G", "H"]));

export function isLowRankPlainCard(card) {
  if (!card || typeof card !== "object") return false;
  if (card.type !== "slot" && card.type !== "item") return false;
  const rank = String(card.rank ?? card.gameRank ?? "").trim().toUpperCase();
  return NON_AFFIX_RANKS.has(rank);
}

export function isGameDeckCard(card) {
  if (!card) return false;
  if (card.type !== "slot" && card.type !== "item") return false;
  return !isLowRankPlainCard(card);
}

/* ---------- Card tags ---------- */

const WATER_CARDS = new Set(["003", "004", "006", "008", "049", "7018"]);
const CREATURE_CARDS = new Set([
  "001", "008", "022", "035", "049", "050", "051", "052", "053", "054", "096", "098", "099",
  "585", "598", "673", "7018",
]);
const JEWEL_CARDS = new Set(["073", "074", "075", "076", "077", "078", "079"]);
const EGG_CARDS = new Set(["037", "038", "039", "040", "041", "042", "043", "044", "045"]);
/** Event-only cards (contract §3). Mirrors pack-ladder's list so this module stays standalone. */
const RESERVED_CARD_IDS = new Set([
  "000", "002", "017", "005", "008", "015", "031", "035", "046", "053", "054", "077", "079", "092", "099",
]);
const FUEL_CARD_ID = "14170";

export function cardTags(id) {
  const tags = [];
  if (WATER_CARDS.has(id)) tags.push("water");
  if (CREATURE_CARDS.has(id)) tags.push("creature");
  if (JEWEL_CARDS.has(id)) tags.push("jewel");
  if (EGG_CARDS.has(id)) tags.push("egg");
  if (VAULT_DEFS[id]) tags.push("vault");
  if (GROWTH_BASE[id]) tags.push("growth");
  return tags;
}

/* ---------- Vault definitions (contract §5.3) ---------- */

export const VAULT_DEFS = Object.freeze({
  "022": Object.freeze({ kind: "charges", name: "四次元腹袋", intervalMs: 300000, perCharge: 10, maxCharges: 3 }),
  "046": Object.freeze({ kind: "charges", name: "沐浴金池", intervalMs: 480000, perChargeByLevel: Object.freeze([20, 27, 34, 41, 48]), maxChargesByLevel: Object.freeze([2, 2, 2, 3, 3]), waterBoost: 1.5 }),
  "008": Object.freeze({ kind: "pond", name: "等差养鱼池", intervalMs: 240000, packStep: 1, step: 5, capByLevel: Object.freeze([120, 180, 240, 300, 360]) }),
  "006": Object.freeze({ kind: "wine", name: "陈酿酒坛", intervalMs: 360000, packStep: 1, ladder: Object.freeze([0, 10, 25, 45, 75, 115, 170]), topByLevel: Object.freeze([170, 200, 235, 265, 300]) }),
  "009": Object.freeze({ kind: "tree", name: "四季果树", intervalMs: 360000, packsPerUnit: 2, perUnit: 15, maxUnits: 6, fullBonusPack: "relic" }),
  "098": Object.freeze({ kind: "pile", name: "吞金银盆", onDupByLevel: Object.freeze([10, 14, 18, 21, 24]), capByLevel: Object.freeze([160, 185, 210, 235, 260]) }),
  "089": Object.freeze({ kind: "pile", name: "贪婪国库", taxPct: 25, onWin: 25, capByLevel: Object.freeze([200, 230, 260, 290, 320]) }),
});

const TIMED_VAULT_KINDS = new Set(["charges", "pond", "wine", "tree"]);
const WATER_VAULTS = new Set(["046", "008", "006"]);
const byLevel = (arr, level) => arr[Math.max(0, Math.min(arr.length - 1, (level || 1) - 1))];

/* ---------- Card growth (contract §5.2) ----------
 * Only active (non-overflow) Book! cards gain exp. Exp is stored per card id
 * forever (dupes / alt art / re-equipping keep it). Eggs are single-threshold
 * awakenings. Tracks name the event that grants exp. */

const DEFAULT_LEVELS = Object.freeze([0, 3, 8, 15, 25]);

function growthBase(tracks, label, extra = {}) {
  const list = Array.isArray(tracks) ? tracks : [tracks];
  return Object.freeze({ track: list[0], tracks: Object.freeze(list), levels: DEFAULT_LEVELS, label, ...extra });
}

const GROWTH_BASE = Object.freeze({
  "003": growthBase("harvestTrigger", "涌泉", { awakenText: "每 3 次开库，右邻连触发 2 次" }),
  "004": growthBase("plainPull", "美肌"),
  "006": growthBase("agedWine", "酿造"),
  "007": growthBase("packOpened", "孕育", { levels: Object.freeze([0, 10, 20, 30, 40]), cycle: 10 }),
  "008": growthBase("deepPond", "养鱼"),
  "014": growthBase("dupPull", "剪缘", { levels: Object.freeze([0, 5, 15, 30, 50]) }),
  "036": growthBase(["dupPull", "shatter"], "回收"),
  "037": growthBase("harvestTrigger", "孵化", { levels: Object.freeze([0, 12]), egg: true }),
  "038": growthBase("rarePull", "孵化", { levels: Object.freeze([0, 6]), egg: true }),
  "039": growthBase(["battleWin", "eventDone"], "孵化", { levels: Object.freeze([0, 15]), egg: true, expBy: Object.freeze({ battleWin: 5, eventDone: 3 }) }),
  "040": growthBase("packOpened", "孵化", { levels: Object.freeze([0, 10]), egg: true }),
  "041": growthBase("moveSpell", "孵化", { levels: Object.freeze([0, 5]), egg: true }),
  "042": growthBase("newCard", "孵化", { levels: Object.freeze([0, 10]), egg: true }),
  "043": growthBase("diceRoll", "孵化", { levels: Object.freeze([0, 8]), egg: true }),
  "044": growthBase("firstSlotHarvest", "孵化", { levels: Object.freeze([0, 6]), egg: true }),
  "045": growthBase("harvestCoins", "孵化", { levels: Object.freeze([0, 500]), egg: true, coinExp: true }),
  "046": growthBase("harvestClaim", "金粉"),
  "050": growthBase(["packOpened", "battleWin"], "进化"),
  "051": growthBase("harvestTrigger", "龙息", { awakenText: "满级开口说话：对决破盾" }),
  "054": growthBase("harvestTrigger", "羽化"),
  "055": growthBase(["grudge"], "记仇", { levels: Object.freeze([0, 3]), consumable: true }),
  "059": growthBase("harvestClaim", "速成", { levels: Object.freeze([0, 1, 2, 4, 6]) }),
  "069": growthBase("harvestClaim", "生发"),
  "076": growthBase("roam", "流浪"),
  "077": growthBase("altPull", "召美"),
  "084": growthBase("deflect", "圣光"),
  "085": growthBase("block", "替身"),
  "089": growthBase("taxed", "征税"),
  "093": growthBase("owned", "图鉴", { levels: Object.freeze([0, 20, 40, 60, 80]), auto: true }),
  "094": growthBase("steal", "盗术", { levels: Object.freeze([0, 5]) }),
  "098": growthBase("dupPull", "存银"),
});

/** Level (1-based) of a growth card for an exp value. Non-growth cards are always 1. */
export function cardLevel(cardId, exp = 0) {
  const def = GROWTH_BASE[String(cardId)];
  if (!def) return 1;
  const v = Math.max(0, Number(exp) || 0);
  let level = 1;
  for (let i = 1; i < def.levels.length; i += 1) if (v >= def.levels[i]) level = i + 1;
  return level;
}

/** UI view of one growth card. For 093 pass the unique collection size as `exp`. */
export function growthView(cardId, exp = 0) {
  const id = String(cardId);
  const def = GROWTH_BASE[id];
  if (!def) return null;
  const value = Math.max(0, Math.floor(Number(exp) || 0));
  const level = cardLevel(id, value);
  const maxLevel = def.levels.length;
  const maxed = level >= maxLevel;
  let nextExp = maxed ? null : def.levels[level];
  let floor = def.levels[level - 1];
  if (def.cycle) {
    nextExp = (Math.floor(value / def.cycle) + 1) * def.cycle;
    floor = nextExp - def.cycle;
  }
  const progress = nextExp == null ? 1 : Math.max(0, Math.min(1, (value - floor) / Math.max(1, nextExp - floor)));
  return {
    cardId: id,
    level,
    maxLevel,
    exp: value,
    nextExp,
    progress: r2(progress),
    awakened: maxed,
    maxed,
    egg: Boolean(def.egg),
    label: def.label,
    track: def.track,
    awakenText: GROWTH_DEFS[id]?.awakenText || null,
  };
}

/* ---------- Exclusive effects (one per card, contract §5.6 / plan §七) ----------
 * Harvest ops (per trigger):  base · mult (+倍率) · xmult (×倍率) · xbase (×已累计底金)
 *   when: { if: first|last|edge|waterAdj|adjFuel, ...ops }
 *   per:  { by: creature|deckCard|emptyPage|rarityKind|adjacent|owned10|unlockedPack, base?|mult?|xmult?, max? }
 *   wallet {per,max} · lastHarvestPct · mimicBest · balance · random[] · dice · revenge · cascade
 * Triggers: retrigger right|left|both|first|last|self|edges · retriggerBurst · copy right|left|first|rarest
 *   · mirror left|right (+mirrorBoost) · consumeLeft · flipAdj · triggerCap
 * After harvest: wander random|swapRight|swapLeft
 * Layout: free · freeRight · halfRight · pageCost · pages · fixedPage · upgradeAll/Adj/Self
 * Risk: glassSafe · firstSafe · diceShield half|void · diceCap · diceDodge
 * Shop / packs: discount · altMult · encore · extraDraw · streak · consolation · pearl · births
 *   · repairEvery · rareEvery · altVoucher/fullArtPct · newCardVault · instant {coins|voucher|spells}
 * Growth / luck: growth · expBoost · firstExp · eggBoost · luckFloor · luckVisible · luckPerPack · chanceMult
 * Vaults: vault · vaultSpeed · vaultCap · adjWaterSpeed
 * Adventure: battle {...} · event {...} · autoBlock · stealCount · sever/severSlots · genie
 * `lv: { field|"a.b": [perLevel] }` sets values by growth level; `awake` merges at max level.
 * `text` may be a function of the resolved spec. */

const EX = {
  // 000–009 · 天地与源泉
  "000": { name: "神赐", text: "全书词条 +1 阶", upgradeAll: 1, chanceMult: 2, battle: { npcWontSteal: true } },
  "001": { name: "密林", text: "每只奇兽底金 +8", per: { by: "creature", base: 8 }, battle: { alliesPer: 2 } },
  "002": { name: "海岸", text: "扩 2 页，末格再触发", pages: 2, retrigger: "last" },
  "003": { name: "涌泉", text: "右邻再触发 1 次", retrigger: "right", adjWaterSpeed: 1.5, growth: true, awake: { retriggerBurst: 3 } },
  "004": { name: "美肌", text: (s) => `异画率 ×${fmtNum(s.altMult)}`, altMult: 1.25, growth: true, lv: { altMult: [1.25, 1.4, 1.6, 1.8, 2] } },
  "005": { name: "神隐", text: "右邻不占页", freeRight: true, battle: { alwaysFlee: true } },
  "006": { name: "酒泉", text: (s) => `陈酿酒坛，满坛 ${byLevel(VAULT_DEFS["006"].topByLevel, s.level)}`, vault: true, growth: true },
  "007": { name: "孕育", text: "每 10 经验生 1 张卡", births: 10, growth: true },
  "008": { name: "幻池", text: (s) => `养鱼池，封顶 ${byLevel(VAULT_DEFS["008"].capByLevel, s.level)}`, vault: true, growth: true },
  "009": { name: "丰收", text: "6 颗金果，满树送券", vault: true },
  // 010–019 · 金色道具
  "010": { name: "导游", text: "稀有事件率 ×2", event: { rareEventMult: 2 } },
  "011": { name: "天秤", text: "补强较弱的一方", balance: { below: 1.5, mult: 0.4, base: 20 } },
  "012": { name: "辞典", text: "新卡推进金库 1 轮", newCardVault: 1 },
  "013": { name: "存折", text: "奇运可见，清空补 10%", luckVisible: true, luckFloor: 10 },
  "014": { name: "断缘", text: (s) => `剪影板 ${s.severSlots} 个剪位`, sever: true, severSlots: 1, growth: true, lv: { severSlots: [1, 2, 3, 4, 5] } },
  "015": { name: "神灯", text: "一次性神灯三选一", genie: true },
  "016": { name: "忠告", text: "左邻再触发 1 次", retrigger: "left", event: { markBest: true } },
  "017": { name: "圣息", text: "开库 ×1.8，晶脆不碎", xmult: 1.8, glassSafe: true, luckFloor: 10 },
  "018": { name: "媚眼", text: "连买同包每次 -5%", streak: { per: 5, max: 20 } },
  "019": { name: "游魂", text: "事件免疫负面", event: { immuneNegative: true } },
  // 020–029
  "020": { name: "心度", text: "全杂卡补偿 12 金币", consolation: 12, luckFloor: 5 },
  "021": { name: "骷髅", text: "对决预知意图", battle: { seeIntent: true } },
  "022": { name: "腹袋", text: "不占页，5 分钟存 10", free: true, vault: true },
  "023": { name: "即兴", text: "随机：底金/倍率/咒语", random: [
    { w: 45, base: 30, label: "灵感 · 底金" },
    { w: 40, xmult: 1.6, label: "灵感 · 倍率" },
    { w: 15, spell: 1, label: "灵感 · 咒语" },
  ] },
  "024": { name: "如果", text: "开库 ×1.35", xmult: 1.35 },
  "025": { name: "大吉", text: "开库掷骰，大吉连乘", dice: true },
  "026": { name: "代班", text: "金库产速 ×1.35", vaultSpeed: 1.35, vaultCap: 1 },
  "027": { name: "回数", text: "首张咒语 50% 不耗", discount: 5, battle: { firstSpellFreeChance: 0.5 } },
  "028": { name: "换台", text: "倍率 +0.3，收后换位", mult: 0.3, wander: "swapRight" },
  "029": { name: "预约", text: "抽到立赠指定包券", instant: { voucher: "pure_slot" } },
  // 030–039
  "030": { name: "软垫", text: "大凶保住一半", diceShield: "half", battle: { swapBest: true } },
  "031": { name: "往返", text: "左右邻各再触发 1 次", retrigger: "both" },
  "032": { name: "歌喉", text: "复制本轮最高底金", mimicBest: true },
  "033": { name: "亲近", text: "左右邻方向翻转", flipAdj: true },
  "034": { name: "问卷", text: "每种稀有度底金 +6", per: { by: "rarityKind", base: 6 }, battle: { probe: true } },
  "035": { name: "拟态", text: "复制左邻专属", copy: "left", fixedPage: true },
  "036": { name: "回收", text: (s) => `每 ${s.repairEvery} 包修复晶脆`, repairEvery: 8, growth: true, lv: { repairEvery: [8, 7, 6, 5, 4] } },
  // 037–045 · 九颗大师之蛋 (text = hatch task; awakeText once awakened)
  "037": { name: "运动员", text: "孵化：重触发 12 次", growth: true, awakeText: "首尾格各再触发 1 次", awake: { retrigger: "edges" } },
  "038": { name: "艺术家", text: "孵化：开出 6 张珍卡", growth: true, awakeText: "异画 ×1.8，拆包进度满 30 送稀有券", awake: { altMult: 1.8, rareEvery: 30 } },
  "039": { name: "政治家", text: "孵化：胜战或事件", growth: true, awakeText: "开库 ×1.5", awake: { xmult: 1.5 } },
  "040": { name: "音乐家", text: "孵化：携行拆 10 包", growth: true, awakeText: "每连跳 3 步再放大", awake: { cascade: { every: 3, step: 0.15, max: 2 } } },
  "041": { name: "飞行员", text: "孵化：移动咒语 5 次", growth: true, awakeText: "开包 +28% 多开 1 张", awake: { extraDraw: 28 } },
  "042": { name: "作家", text: "孵化：新收录 10 种", growth: true, awakeText: "每 10 种收录 ×1.06", awake: { per: { by: "owned10", xmult: 1.06 } } },
  "043": { name: "赌徒", text: "孵化：掷骰 8 次", growth: true, awakeText: "大吉上限 ×4.5", awake: { diceCap: 4.5, diceDodge: 0.5 } },
  "044": { name: "演员", text: "孵化：首格开库 6 次", growth: true, awakeText: "首格复制最稀有专属", awake: { copy: "rarest" } },
  "045": { name: "社长", text: "孵化：开库累计 500", growth: true, awakeText: "底金 +45，商店 75 折", awake: { base: 45, discount: 25 } },
  // 046–054 · 少女与掌心伙伴
  "046": { name: "金粉", text: (s) => `8 分钟存 ${byLevel(VAULT_DEFS["046"].perChargeByLevel, s.level)}，邻水加速`, vault: true, growth: true },
  "047": { name: "安眠", text: "定时金库产速 ×1.6", vaultSpeed: 1.6 },
  "048": { name: "芬芳", text: "左右邻词条 +1 阶", upgradeAdj: 1 },
  "049": { name: "人鱼", text: "邻水每包奇运 +3", luckPerPack: 3, needWaterAdj: true },
  "050": { name: "进化", text: (s) => `每只奇兽底金 +${s.per.base}`, per: { by: "creature", base: 6 }, growth: true, lv: { "per.base": [6, 10, 14, 18, 22] } },
  "051": { name: "龙息", text: (s) => `开库 ×${fmtNum(s.xmult)}`, xmult: 1.3, growth: true, lv: { xmult: [1.3, 1.5, 1.7, 1.95, 2.2] }, awake: { battle: { shieldBreak: true } } },
  "052": { name: "献珠", text: "抽到立得 25 金币", instant: { coins: 25 }, pearl: { every: ECONOMY.pearlSpend, coins: ECONOMY.pearlCoins } },
  "053": { name: "虫王", text: "每只奇兽底金 +5", per: { by: "creature", base: 5 }, instant: { voucher: "relic" } },
  "054": { name: "羽化", text: (s) => `开库 ×${fmtNum(s.xmult)}`, xmult: 1.2, growth: true, lv: { xmult: [1.2, 1.35, 1.5, 1.65, 1.8] } },
  // 055–063 · 商店街
  "055": { name: "复仇", text: "记仇满 3，开库 ×2", revenge: 2, growth: true },
  "056": { name: "留影", text: "上次开库 15% 垫底金", lastHarvestPct: 15 },
  "057": { name: "暗格", text: "扩 2 页，首格不碎", pages: 2, firstSafe: true },
  "058": { name: "回放", text: "自身再触发 1 次", retrigger: "self" },
  "059": { name: "速成", text: (s) => `打工底金 +${s.base}`, base: 8, growth: true, lv: { base: [8, 12, 16, 18, 20] } },
  "060": { name: "速递", text: "抽到立送 2 张咒语", instant: { spells: 2 } },
  "061": { name: "体检", text: "钱包每 20 金币 +1", wallet: { per: 20, max: 30 } },
  "062": { name: "王座", text: "首格再触发，经验 ×2", retrigger: "first", firstExp: 2 },
  "063": { name: "饱餐", text: "开库底金 +18", base: 18 },
  // 064–072 · 药柜（带副作用）
  "064": { name: "媚药", text: "开库 ×1.45，底金 -10", xmult: 1.45, base: -10 },
  "065": { name: "回春", text: "成长经验每次 +1", expBoost: 1 },
  "066": { name: "瘦身", text: "每个空页倍率 +0.3", per: { by: "emptyPage", mult: 0.3 } },
  "067": { name: "增高", text: "放末格开库 ×1.8", when: { if: "last", xmult: 1.8 } },
  "068": { name: "精力", text: "×1.7，重触发上限 6", xmult: 1.7, base: -15, triggerCap: 6 },
  "069": { name: "生发", text: (s) => `底金 +${s.base}，稳步生长`, base: 4, growth: true, lv: { base: [4, 9, 16, 25, 36] } },
  "070": { name: "肌肉", text: "底金 +36，倍率 -0.15", base: 36, mult: -0.15 },
  "071": { name: "吸引", text: "赠券与多开率提升", encore: 8, extraDraw: 10 },
  "072": { name: "整形", text: "自身词条 +1 阶", upgradeSelf: 1 },
  // 073–079 · 命运珠宝盒
  "073": { name: "转嫁", text: "吞掉左邻，开库 ×2", consumeLeft: true, xmult: 2, battle: { curseTransfer: true } },
  "074": { name: "挚友", text: "每个邻居底金 +12", per: { by: "adjacent", base: 12 } },
  "075": { name: "变色", text: "奇遇：×2.2 或落空", random: [
    { w: 35, xmult: 2.2, label: "奇遇 · 翻倍" },
    { w: 30, base: 45, label: "奇遇 · 金币" },
    { w: 35, label: "奇遇 · 落空" },
  ] },
  "076": { name: "流浪", text: (s) => `开库 ×${fmtNum(s.xmult)}，收后换位`, xmult: 1.35, wander: "random", growth: true, lv: { xmult: [1.35, 1.5, 1.7, 1.9, 2.1] } },
  "077": { name: "召美", text: (s) => (s.altVoucher ? "异画 ×1.5，出异画送券" : "异画率 ×1.5"), altMult: 1.5, growth: true, lv: { altVoucher: [0, 1, 1, 1, 1], fullArtPct: [0, 0, 0, 20, 30] } },
  "078": { name: "孤寂", text: "每个空页开库 ×1.2", per: { by: "emptyPage", xmult: 1.2 } },
  "079": { name: "虹光", text: "每种稀有度 ×1.12", per: { by: "rarityKind", xmult: 1.12 } },
  // 080–099 · 器物与伙伴
  "080": { name: "浮游", text: "不占页，右邻半页", free: true, halfRight: true },
  "081": { name: "星环", text: "每张出战卡倍率 +0.1", per: { by: "deckCard", mult: 0.1 } },
  "082": { name: "天罚", text: "被偷时反劈 1 张", battle: { counterOnSteal: true } },
  "083": { name: "真实", text: "进攻无视防壁暗幕", battle: { ignoreWall: true } },
  "084": { name: "圣骑", text: "防壁变反射，负面反转 · 气+1", paladin: true, luckFloor: 5, growth: true, lv: { luckFloor: [5, 8, 10, 13, 16] }, battle: { wallToReflect: true } },
  "085": { name: "替身", text: (s) => `对决自动挡 ${s.autoBlock} 击`, autoBlock: 1, glassSafe: true, growth: true, lv: { autoBlock: [1, 1, 2, 2, 2] } },
  "086": { name: "挫折", text: "对决射出「离开」之箭" },
  "087": { name: "信念", text: "免大凶与传送", diceShield: "void", battle: { immuneTeleport: true } },
  "088": { name: "重锤", text: "已累计底金 ×1.45", xbase: 1.45, battle: { startStun: true } },
  "089": { name: "征税", text: () => `买包退税，胜战 +${ECONOMY.taxWin}`, vault: true, growth: true },
  "090": { name: "铭记", text: "交手 NPC 下次明牌", battle: { rememberNpc: true } },
  "091": { name: "组装", text: "邻汽油：开库 ×1.8", when: { if: "adjFuel", xmult: 1.8 }, battle: { doubleCast: true } },
  "092": { name: "影武", text: "复制首格专属", copy: "first", battle: { firstRobImmune: true } },
  "093": { name: "图鉴", text: (s) => `按图鉴升阶，底金 +${s.base}`, base: 6, growth: true, lv: { base: [6, 12, 20, 30, 42] } },
  "094": { name: "盗取", text: (s) => (s.stealCount > 1 ? "一次偷 2 张高阶卡" : "偷卡优先高阶"), stealCount: 1, growth: true, lv: { stealCount: [1, 2] }, battle: { stealPriorityRare: true } },
  "095": { name: "斗篷", text: "首格开库×1.5，第5招回气", when: { if: "first", xmult: 1.5 }, battle: { hideStart: true, alwaysFlee: true } },
  "096": { name: "千里眼", text: "开局免费透视", battle: { revealCards: 2, peekSpellAfter: true } },
  "097": { name: "复刻", text: "借右邻词条 +1 阶", mirror: "right", mirrorBoost: 1 },
  "098": { name: "银盆", text: (s) => `重复卡存银 +${byLevel(VAULT_DEFS["098"].onDupByLevel, s.level)}`, vault: true, growth: true },
  "099": { name: "打理", text: "金库 ×1.2，孵蛋加速", vaultSpeed: 1.2, eggBoost: 1, instant: { voucher: "spell" } },
  // 100+ · 道具卡（E–H 级无 Book! 词条；仅 607 保留卡面现钞即时兑付）
  "101": { name: "详图", text: "每种已解锁包底金 +4", per: { by: "unlockedPack", base: 4 } },
  "102": { name: "兑换", text: "赠券率 +10%，降价 8%", encore: 10, discount: 8 },
  "110": { name: "邀请", text: "降价 10%，异画 ×1.3", discount: 10, altMult: 1.3 },
  "263": { name: "康复", text: "开库底金 +8", base: 8 },
  "266": { name: "通行", text: "卡包降价 5%", discount: 5 },
  "585": { name: "泡泡", text: "开库底金 +5", base: 5 },
  "598": { name: "狼群", text: "每只奇兽底金 +5", per: { by: "creature", base: 5 } },
  "607": { name: "现钞", text: "抽到即兑，最多 15 金币", instant: { coins: 15 } },
  "673": { name: "绿藻", text: "开库底金 +4", base: 4 },
  "7018": { name: "奇鱼", text: "开库底金 +6", base: 6 },
  "unnumbered-antique-clock": { name: "古钟", text: "开库底金 +6", base: 6 },
  "unnumbered-cursed-statue-of-lady-luck": { name: "诅咒", text: "开库 ×1.6，底金 -20", xmult: 1.6, base: -20 },
  "unnumbered-holy-golden-flag": { name: "金旗", text: "首格倍率 +0.5", when: { if: "first", mult: 0.5 } },
  "unnumbered-non-beckoning-cat": { name: "不招", text: "异画 ×1.5，底金 -10", altMult: 1.5, base: -10 },
  "unnumbered-white-spear-of-glory": { name: "白枪", text: "倍率 +0.3", mult: 0.3 },
};

const FALLBACK_BY_RANK = Object.freeze({
  SS: { name: "秘宝", text: "开库底金 +20", base: 20 },
  S: { name: "秘宝", text: "开库底金 +16", base: 16 },
  A: { name: "秘宝", text: "开库底金 +12", base: 12 },
  B: { name: "秘宝", text: "开库底金 +8", base: 8 },
  D: { name: "秘宝", text: "开库底金 +4", base: 4 },
});

/** Raw (level-agnostic) exclusive table. `text` may be a function; use getExclusiveSpec for resolved specs. */
export const EXCLUSIVE_CARD_EFFECTS = Object.freeze(
  Object.fromEntries(Object.entries(EX).map(([id, ex]) => [id, Object.freeze({ ...ex, id })])),
);

function setPath(obj, path, value) {
  const keys = path.split(".");
  let cur = obj;
  for (let i = 0; i < keys.length - 1; i += 1) {
    cur[keys[i]] = { ...(cur[keys[i]] || {}) };
    cur = cur[keys[i]];
  }
  cur[keys[keys.length - 1]] = value;
}

/** Fills level-driven values and the awakening into a concrete spec. */
function resolveSpec(raw, level = 1) {
  if (!raw) return null;
  const def = GROWTH_BASE[raw.id];
  const maxLevel = def ? def.levels.length : 1;
  const lvl = Math.max(1, Math.min(maxLevel, Math.floor(Number(level) || 1)));
  const spec = { ...raw, level: lvl, maxLevel };
  if (raw.lv) {
    for (const [path, arr] of Object.entries(raw.lv)) setPath(spec, path, byLevel(arr, lvl));
  }
  spec.awakened = Boolean(def) && lvl >= maxLevel;
  if (spec.awakened && raw.awake) {
    const { battle, ...rest } = raw.awake;
    Object.assign(spec, rest);
    if (battle) spec.battle = { ...(raw.battle || {}), ...battle };
  }
  spec.text = spec.awakened && raw.awakeText ? raw.awakeText : typeof raw.text === "function" ? raw.text(spec) : raw.text;
  delete spec.lv;
  delete spec.awake;
  return spec;
}

/** Growth definitions with a per-level effect line (for the level ladder UI). */
export const GROWTH_DEFS = Object.freeze(Object.fromEntries(Object.entries(GROWTH_BASE).map(([id, def]) => {
  const raw = EXCLUSIVE_CARD_EFFECTS[id];
  const perLevel = def.levels.map((_, i) => resolveSpec(raw, i + 1)?.text || "");
  const awakenText = def.awakenText || (def.egg ? raw?.awakeText : perLevel[perLevel.length - 1]) || null;
  return [id, Object.freeze({ ...def, perLevel: Object.freeze(perLevel), awakenText })];
})));

/** Engine-level exclusive spec, resolved at a growth level (default Lv.1). Null for spells / GM cards. */
export function getExclusiveSpec(card, { level = null, exp = null } = {}) {
  if (!card) return null;
  if (typeof card === "object" && !isGameDeckCard(card)) return null;
  const id = String(card.id ?? card);
  const lvl = level != null ? level : exp != null ? cardLevel(id, exp) : 1;
  if (EXCLUSIVE_CARD_EFFECTS[id]) return resolveSpec(EXCLUSIVE_CARD_EFFECTS[id], lvl);
  return resolveSpec({ ...FALLBACK_BY_RANK[cardAffixRank(card)], id }, 1);
}

/* ---------- Exclusive detail (exact, reviewer-facing) ---------- */

const BY_LABEL = {
  creature: "每只出战奇兽",
  deckCard: "每张出战卡",
  emptyPage: "每个空页",
  rarityKind: "出战卡每种稀有度",
  adjacent: "每个相邻卡",
  owned10: "每收录 10 种卡",
  unlockedPack: "每种已解锁卡包",
};
const WHEN_LABEL = {
  first: "位于首格时",
  last: "位于末格时",
  edge: "位于首/末格时",
  waterAdj: "邻接水系卡时",
  adjFuel: "邻接汽油时",
};
const TRIGGER_LABEL = {
  right: "开库时右邻再触发 1 次",
  left: "开库时左邻再触发 1 次",
  both: "开库时左右邻各再触发 1 次",
  first: "开库时首格卡再触发 1 次",
  last: "开库时末格卡再触发 1 次",
  self: "开库时自身再触发 1 次",
  edges: "开库时首格与末格各再触发 1 次",
};
const BATTLE_LABEL = {
  npcWontSteal: () => "对决中 NPC 不敢偷你",
  alliesPer: (v) => `每 ${v} 只出战奇兽 +1 助战（上限 3）`,
  alwaysFlee: () => "对决逃跑必成",
  seeIntent: () => "对决预知 NPC 下回合意图",
  firstSpellFreeChance: (v) => `对决首张咒语 ${Math.round(v * 100)}% 不消耗`,
  swapBest: () => "交换必换 NPC 最稀有卡",
  probe: () => "对决开局知道 NPC 口袋最高稀有度",
  shieldBreak: () => "对决进攻破盾",
  curseTransfer: () => "对决负面效果转嫁给 NPC",
  counterOnSteal: () => "被偷时反劈 NPC 1 张卡",
  ignoreWall: () => "进攻无视防壁与暗幕",
  wallToReflect: () => "防壁 / 城门升级为反射。节奏对决念气上限 +1（3→4）",
  dropLootOnFlee: () => "逃跑时震落 NPC 1 件战利品",
  immuneTeleport: () => "免疫破坏与传送",
  startStun: () => "对决开局震晕 NPC 1 回合",
  rememberNpc: () => "交手过的 NPC 下次明牌",
  doubleCast: () => "邻接汽油时对决每回合可连打 2 张咒语",
  firstRobImmune: () => "对决免首次被反抢",
  stealPriorityRare: () => "偷卡优先高阶",
  hideStart: () => "对决开局自带暗幕。节奏对决每段第 5 招前额外回 1 格念气（每段限一次）",
  revealCards: (v) => `对决开局免费透视 NPC ${v} 张卡`,
  peekSpellAfter: () => "战后吐出 1 张窥探咒语",
};
const EVENT_LABEL = {
  rareEventMult: (v) => `同行 / 漂流遇到稀有事件的概率 ×${fmtNum(v)}`,
  immuneNegative: () => "事件负面惩罚无效",
  markBest: () => "事件中标出最佳选项",
};

function opsDetail(o) {
  const parts = [];
  if (o.base) parts.push(`底金 ${o.base > 0 ? "+" : ""}${fmtNum(o.base)}`);
  if (o.mult) parts.push(`倍率 ${o.mult > 0 ? "+" : ""}${fmtNum(o.mult)}`);
  if (o.xmult) parts.push(`倍率 ×${fmtNum(o.xmult)}`);
  if (o.xbase) parts.push(`已累计底金 ×${fmtNum(o.xbase)}`);
  return parts.join("，");
}

function vaultDetail(id, level = 1) {
  const v = VAULT_DEFS[id];
  if (!v) return "";
  const minutes = v.intervalMs ? fmtNum(v.intervalMs / 60000) : null;
  if (v.kind === "charges") {
    const per = v.perCharge ?? byLevel(v.perChargeByLevel, level);
    const max = v.maxCharges ?? byLevel(v.maxChargesByLevel, level);
    return `金库「${v.name}」：每 ${minutes} 分钟存 ${per} 金币，最多 ${max} 格${v.waterBoost ? `；邻接水系卡时产速 ×${v.waterBoost}` : ""}`;
  }
  if (v.kind === "pond") {
    return `金库「${v.name}」：每 ${minutes} 分钟或每拆 1 包推进 1 轮，底金 5→15→30→50…（5·n(n+1)/2），封顶 ${byLevel(v.capByLevel, level)}`;
  }
  if (v.kind === "wine") {
    return `金库「${v.name}」：每 ${minutes} 分钟或每拆 1 包发酵 1 天，底金 ${v.ladder.slice(1, 6).join("→")}→${byLevel(v.topByLevel, level)}（第 6 天）`;
  }
  if (v.kind === "tree") {
    return `金库「${v.name}」：每 ${minutes} 分钟或每 ${v.packsPerUnit} 包熟 1 颗金果（各 ${v.perUnit} 金币，共 ${v.maxUnits} 颗）；满树领取再送 1 张${packName(v.fullBonusPack)}券`;
  }
  if (id === "098") {
    return `金库「${v.name}」：每开出 1 张重复卡存 +${byLevel(v.onDupByLevel, level)} 金币，封顶 ${byLevel(v.capByLevel, level)}`;
  }
  return `实付买包按 ${ECONOMY.taxBasePct}% 起退税，随倍率提高，封顶 ${byLevel(v.capByLevel, level)}。每场胜战另得 ${ECONOMY.taxWin} 金币`;
}

function growthDetail(id) {
  const def = GROWTH_BASE[id];
  if (!def) return "";
  const TRACK = {
    dupPull: "开出重复卡", packOpened: "携行拆包", plainPull: "开出 B 级及以下的卡", rarePull: "开出 A 级以上或异画",
    altPull: "开出异画", newCard: "收录新卡", harvestClaim: "开库", harvestTrigger: id === "037" ? "开库中的每次重触发" : id === "003" ? "右邻被它再触发" : "开库触发",
    firstSlotHarvest: "位于首格开库", harvestCoins: "开库金币（每 1 金币 1 点）", roam: "在新格位开库", agedWine: "陈酿 ≥4 天开坛",
    deepPond: "养鱼 ≥3 轮领取", battleWin: def.expBy?.battleWin ? `胜战（+${def.expBy.battleWin}）` : "胜战",
    eventDone: def.expBy?.eventDone ? `完成事件（+${def.expBy.eventDone}）` : "完成事件", moveSpell: "施放磁力 / 同行 / 漂流",
    diceRoll: "掷风险骰子", deflect: "反弹或挡下大凶", block: "对决挡刀", steal: "对决偷到卡", grudge: "拆包无新卡或被抢",
    shatter: "晶脆碎裂", taxed: "征到税金", owned: "图鉴收录种数",
  };
  const how = def.tracks.map((t) => TRACK[t] || t).join(" / ");
  if (def.auto) return `成长：按${how}自动升阶（${def.levels.join(" / ")}）`;
  if (def.egg) return `孵化：${how}累计 ${def.levels[1]} 点破壳觉醒`;
  if (def.consumable) return `记仇：${how}每次 +1，满 ${def.levels[1]} 爆发后清零`;
  if (def.cycle) return `成长：${how}每次 +1 经验，每满 ${def.cycle} 点生出 1 张卡`;
  return `成长：${how}获得经验，升级阈值 ${def.levels.join(" / ")}`;
}

/** Exact, reviewer-facing description generated from every engine field. */
export function exclusiveDetail(ex) {
  if (!ex) return "";
  const parts = [];
  const core = opsDetail(ex);
  if (core) parts.push(`开库时每次触发：${core}`);
  if (ex.when) parts.push(`${WHEN_LABEL[ex.when.if] || ex.when.if}：${opsDetail(ex.when)}`);
  if (ex.per) parts.push(`${BY_LABEL[ex.per.by] || ex.per.by}：${opsDetail(ex.per)}${ex.per.max ? `（上限 ${ex.per.max}）` : ""}`);
  if (ex.wallet) parts.push(`钱包每 ${ex.wallet.per} 金币，底金 +1（上限 +${ex.wallet.max}）`);
  if (ex.lastHarvestPct) parts.push(`把上次开库金币的 ${ex.lastHarvestPct}% 加进底金`);
  if (ex.mimicBest) parts.push("底金 + 本轮此前最高的单步底金");
  if (ex.balance) parts.push(`倍率 < ${ex.balance.below} 时倍率 +${ex.balance.mult}，否则底金 +${ex.balance.base}`);
  if (ex.random) parts.push(`随机：${ex.random.map((r) => `${r.label}${opsDetail(r) ? `（${opsDetail(r)}）` : r.spell ? "（送 1 张咒语）" : ""} ${r.w}%`).join(" / ")}`);
  if (ex.dice) parts.push("开库时掷 20 面骰：大吉倍率 ×1.15^连胜（上限 ×3）；20 点大凶本次开库归零");
  if (ex.diceShield) parts.push(ex.diceShield === "void" ? "大凶不再归零" : "大凶时保住一半");
  if (ex.diceCap) parts.push(`大吉上限升至 ×${fmtNum(ex.diceCap)}`);
  if (ex.diceDodge) parts.push(`${Math.round(ex.diceDodge * 100)}% 免疫大凶`);
  if (ex.revenge) parts.push(`记仇满 3 时下次开库 ×${fmtNum(ex.revenge)}（或对决偷窃翻倍），之后清零`);
  if (ex.cascade) parts.push(`开库每连跳 ${ex.cascade.every} 步，本卡倍率再 +${ex.cascade.step}×（上限 ×${ex.cascade.max}）`);
  if (ex.retrigger) parts.push(TRIGGER_LABEL[ex.retrigger] || ex.retrigger);
  if (ex.retriggerBurst) parts.push(`每 ${ex.retriggerBurst} 次开库，右邻改为连触发 2 次`);
  if (ex.triggerCap) parts.push(`出战卡重触发上限提升到 ${ex.triggerCap} 次`);
  if (ex.copy) parts.push(ex.copy === "rarest" ? "位于首格时复制 Book! 中最稀有卡的专属效果" : `复制${ex.copy === "right" ? "右邻" : ex.copy === "left" ? "左邻" : "首格卡"}的专属效果`);
  if (ex.mirror) parts.push(`借用${ex.mirror === "left" ? "左邻" : "右邻"}的开库词条${ex.mirrorBoost ? `（+${ex.mirrorBoost} 阶）` : ""}`);
  if (ex.consumeLeft) parts.push("左邻不再结算（被吞噬）");
  if (ex.flipAdj) parts.push("左右邻的「左 / 右」方向效果互换");
  if (ex.wander) parts.push(ex.wander === "random" ? "每次开库后随机换到新位置" : ex.wander === "swapRight" ? "每次开库后与右邻换位" : "每次开库后与左邻换位");
  if (ex.free) parts.push("不占页");
  if (ex.freeRight) parts.push("右邻不占页");
  if (ex.halfRight) parts.push("右邻只占半页");
  if (ex.pageCost) parts.push(`占 ${ex.pageCost} 页`);
  if (ex.pages) parts.push(`Book! 页数 +${ex.pages}`);
  if (ex.fixedPage) parts.push("始终占 1 页（不受扩容 / 不占页影响）");
  if (ex.upgradeAll) parts.push(`所有出战卡的通用词条 +${ex.upgradeAll} 阶`);
  if (ex.upgradeAdj) parts.push(`相邻卡的通用词条 +${ex.upgradeAdj} 阶`);
  if (ex.upgradeSelf) parts.push(`自身通用词条 +${ex.upgradeSelf} 阶`);
  if (ex.chanceMult) parts.push(`词条的概率效果 ×${ex.chanceMult}（上限 100%）`);
  if (ex.glassSafe) parts.push("在 Book! 时全书晶脆不会碎裂");
  if (ex.firstSafe) parts.push("首格卡的晶脆不会碎裂");
  if (ex.discount) parts.push(`商店卡包 -${ex.discount}%（合计上限 30%）`);
  if (ex.streak) parts.push(`连续购买同一款卡包，每连 1 次再 -${ex.streak.per}%（上限 ${ex.streak.max}%）`);
  if (ex.altMult) parts.push(`全幅异画概率 ×${fmtNum(ex.altMult)}`);
  if (ex.altVoucher) parts.push(`开出异画时赠稀有包券${ex.fullArtPct ? `（${ex.fullArtPct}% 改赠全幅包券）` : ""}`);
  if (ex.rareEvery) parts.push(`携行每拆 ${ex.rareEvery} 包赠 1 张稀有包券`);
  if (ex.encore) parts.push(`每次开包额外 ${ex.encore}% 概率获赠同款卡包券，立体全幅包改赠普通全幅包券`);
  if (ex.extraDraw) parts.push(`每次开包额外 ${ex.extraDraw}% 概率多开 1 张`);
  if (ex.consolation) parts.push(`整包全是杂卡（道具卡）时补偿 ${ex.consolation} 金币`);
  if (ex.pearl) parts.push(`携行每实付 ${ex.pearl.every} 金币可得最多 ${ex.pearl.coins} 珍珠金币`);
  if (ex.births) parts.push(`每满 ${ex.births} 经验生出 1 张带 2 条高阶词条的常规指定卡`);
  if (ex.repairEvery) parts.push(`携行每拆 ${ex.repairEvery} 包自动修复 1 条碎掉的晶脆`);
  if (ex.newCardVault) parts.push(`开出新卡时，所有出战金库推进 ${ex.newCardVault} 轮`);
  if (ex.instant?.coins) parts.push(`抽到时立得 ${ex.instant.coins} 金币`);
  if (ex.instant?.voucher) parts.push(`抽到时立得 1 张${packName(ex.instant.voucher)}券`);
  if (ex.instant?.spells) parts.push(`抽到时立送 ${ex.instant.spells} 张随机咒语卡`);
  if (ex.vault) parts.push(vaultDetail(ex.id, ex.level));
  if (ex.vaultSpeed) parts.push(`所有定时金库产速 ×${fmtNum(ex.vaultSpeed)}`);
  if (ex.vaultCap) parts.push(`储格型金库上限 +${ex.vaultCap} 格`);
  if (ex.adjWaterSpeed) parts.push(`相邻的水系金库产速 ×${fmtNum(ex.adjWaterSpeed)}`);
  if (ex.growth) parts.push(growthDetail(ex.id));
  if (ex.expBoost) parts.push("Book! 中所有「+1 经验」改为 +2");
  if (ex.firstExp) parts.push(`首格卡获得的经验 ×${ex.firstExp}`);
  if (ex.eggBoost) parts.push(`出战的蛋每次多得 ${ex.eggBoost} 点孵化经验`);
  if (ex.luckVisible) parts.push("显示隐藏奇运");
  if (ex.luckFloor) parts.push(`奇运清空后回涌 +${ex.luckFloor}%`);
  if (ex.luckPerPack) parts.push(`${ex.needWaterAdj ? "邻接水系卡时，" : ""}每包奇运 +${ex.luckPerPack}%`);
  if (ex.paladin) parts.push("开库中的负面数值反转为正面；大凶视为大吉");
  if (ex.autoBlock) parts.push(`对决自动挡下 ${ex.autoBlock} 次攻击`);
  if (ex.stealCount && ex.stealCount > 1) parts.push(`对决一次偷 ${ex.stealCount} 张`);
  if (ex.sever) parts.push(`断缘剪影板：${ex.severSlots || 1} 个剪位，剪上的常规卡不再出现在卡包里`);
  if (ex.genie) parts.push("消耗 1 份副本许愿：巨款 / 稀世卡包券 / 词条升阶 三选一");
  for (const [k, v] of Object.entries(ex.battle || {})) if (BATTLE_LABEL[k] && v) parts.push(BATTLE_LABEL[k](v));
  for (const [k, v] of Object.entries(ex.event || {})) if (EVENT_LABEL[k] && v) parts.push(EVENT_LABEL[k](v));
  if (parts.length === 0 && ex.text) parts.push(ex.text);
  return parts.filter(Boolean).join("；");
}

/** Player-facing exclusive affix line (same shape as describeUniversalAffix). Pass `level` / `exp` for growth cards. */
export function describeExclusiveAffix(card, { level = null, exp = null } = {}) {
  const ex = getExclusiveSpec(card, { level, exp });
  if (!ex) return null;
  const rank = cardAffixRank(typeof card === "object" ? card : { rank: "B" });
  const rankSpec = AFFIX_RARITIES[rank];
  return {
    id: `ex-${ex.id}`,
    kind: "exclusive",
    name: ex.name,
    category: "exclusive",
    rank,
    rankLabel: rankSpec.label,
    tierKey: rankSpec.key,
    tierId: rankSpec.tierId,
    accent: rankSpec.accent,
    text: ex.text,
    detail: exclusiveDetail(ex),
    short: `${ex.name} ${rank}`,
    free: Boolean(ex.free),
    negative: Boolean(ex.base < 0 || ex.mult < 0),
    vault: Boolean(ex.vault),
    growth: Boolean(ex.growth),
    level: ex.level,
    maxLevel: ex.maxLevel,
    awakened: Boolean(ex.awakened),
  };
}

/** Backward compatible shape: { title, tag, summary, tone } */
export function getExclusiveCardEffect(card, opts = {}) {
  const ex = getExclusiveSpec(card, opts);
  if (!ex) return null;
  return {
    ...ex,
    title: ex.name,
    tag: "专属词条",
    tone: "gold",
    summary: ex.text,
    detail: exclusiveDetail(ex),
  };
}

/* ---------- Removed in v4: synergies & affix resonances ----------
 * Kept as empty exports so stale imports never crash. */

export const BOOK_SYNERGIES = Object.freeze([]);
export const AFFIX_RESONANCES = Object.freeze([]);
export function synergyDetail() { return ""; }
export function resonanceDetail() { return ""; }
export function computeActiveSynergies() { return []; }
export function computeAffixResonances() { return []; }
export function resonancesForAffix() { return []; }

/* ---------- Pack ladder (moved to pack-ladder.js; re-exported for old imports) ---------- */

export { PACK_UNLOCK_RULES, THEMED_PACK_CARD_IDS, computeUnlockedPackIds } from "./pack-ladder.js";

/* ---------- Affix Rolling & Card Affix Inventory ---------- */

export function cardMaxAffixSlots(hasAltArt = false) {
  return hasAltArt ? 2 : 1;
}

/** Next equipped list after the player taps one unlocked universal affix (null = no change). */
export function toggleEquippedAffix(entry, affixId, maxSlots = 1) {
  const equipped = Array.isArray(entry?.equipped) ? entry.equipped : [];
  const unlocked = Array.isArray(entry?.unlocked) ? entry.unlocked : [];
  if (!unlocked.some((a) => a.id === affixId)) return null;
  if (equipped.includes(affixId)) {
    if (equipped.length <= 1 && unlocked.length === 1) return null;
    return equipped.filter((id) => id !== affixId);
  }
  if (maxSlots <= 1) return [affixId];
  if (equipped.length >= maxSlots) return [...equipped.slice(1), affixId];
  return [...equipped, affixId];
}

function rankTableFor(card, variant, tableKey) {
  if (tableKey && AFFIX_RANK_WEIGHTS[tableKey]) return AFFIX_RANK_WEIGHTS[tableKey];
  if (variant === "alt") return AFFIX_RANK_WEIGHTS.alt;
  const cardRank = String(card?.rank || "").toUpperCase();
  if (cardRank === "SS" || cardRank === "S") return AFFIX_RANK_WEIGHTS.high;
  if (cardRank === "A" || cardRank === "B") return AFFIX_RANK_WEIGHTS.mid;
  return AFFIX_RANK_WEIGHTS.low;
}

/** One universal affix roll. `tableKey` forces a rank table (e.g. "fullArt"). */
export function rollUniversalAffix(card, variant = "normal", random = Math.random, excludeIds = new Set(), tableKey = null) {
  if (!isGameDeckCard(card)) return null;
  const table = rankTableFor(card, variant, tableKey);
  const candidates = UNIVERSAL_AFFIX_LIST.filter((a) => !excludeIds.has(a.id));
  const pool = candidates.length > 0 ? candidates : UNIVERSAL_AFFIX_LIST;
  const totalWeight = pool.reduce((sum, a) => sum + a.weight, 0);
  let target = safeRandom(random) * totalWeight;
  let picked = pool[pool.length - 1];
  for (const a of pool) {
    target -= a.weight;
    if (target < 0) {
      picked = a;
      break;
    }
  }
  const eligible = table.filter((entry) => picked.values[entry.rank] !== undefined && entry.w > 0);
  const rankPool = eligible.length > 0 ? eligible : [{ rank: affixMinRank(picked), w: 1 }];
  const rankTotal = rankPool.reduce((sum, r) => sum + r.w, 0);
  let rTarget = safeRandom(random) * rankTotal;
  let rank = rankPool[rankPool.length - 1].rank;
  for (const entry of rankPool) {
    rTarget -= entry.w;
    if (rTarget < 0) {
      rank = entry.rank;
      break;
    }
  }
  return { id: picked.id, rank };
}

/**
 * Universal affixes rolled for one pulled card: 1 for normal, 2 for alt art.
 * `options.table === "fullArt"` → always 2 rolls on the A 50 / S 35 / SS 15 table.
 */
export function rollAffixesForPull(card, variant = "normal", random = Math.random, options = {}) {
  if (!isGameDeckCard(card)) return [];
  const fullArt = options?.table === "fullArt";
  const count = fullArt || variant === "alt" ? 2 : 1;
  const result = [];
  const used = new Set();
  for (let i = 0; i < count; i += 1) {
    const rolled = rollUniversalAffix(card, variant, random, used, fullArt ? "fullArt" : null);
    if (rolled) {
      used.add(rolled.id);
      result.push(rolled);
    }
  }
  return result;
}

/**
 * Merges newly rolled affixes into a card's affix shelf.
 * Returns { entry, outcomes: [{ id, rank, status: "new" | "upgraded" | "duplicate", previousRank? }] }
 */
export function mergeRolledAffixes(existingEntry, rolledAffixes, hasAltArt = false) {
  const base = normalizeCardAffixEntry(existingEntry, hasAltArt);
  const map = new Map(base.unlocked.map((a) => [a.id, { ...a }]));
  const equipped = [...base.equipped];
  const maxSlots = cardMaxAffixSlots(hasAltArt);
  const outcomes = [];

  for (const raw of rolledAffixes || []) {
    const rolled = migrateAffix(raw);
    if (!rolled) continue;
    const prev = map.get(rolled.id);
    if (!prev) {
      map.set(rolled.id, { id: rolled.id, rank: rolled.rank });
      if (equipped.length < maxSlots && !equipped.includes(rolled.id)) equipped.push(rolled.id);
      outcomes.push({ id: rolled.id, rank: rolled.rank, status: "new" });
    } else if (affixRankOrder(rolled.rank) > affixRankOrder(prev.rank)) {
      map.set(rolled.id, { id: rolled.id, rank: rolled.rank });
      outcomes.push({ id: rolled.id, rank: rolled.rank, previousRank: prev.rank, status: "upgraded" });
    } else {
      outcomes.push({ id: rolled.id, rank: rolled.rank, status: "duplicate" });
    }
  }

  return {
    entry: normalizeCardAffixEntry({ unlocked: Array.from(map.values()), equipped }, hasAltArt),
    outcomes,
  };
}

/**
 * Ordered affix lines for one pull, for the opening reveal:
 * exclusive line first (card rarity), then the universal rolls of THIS pull.
 */
export function getPullAffixLines(card, pull = {}) {
  if (!isGameDeckCard(card)) return [];
  const lines = [];
  const ex = describeExclusiveAffix(card, { level: pull.level ?? null });
  if (ex) lines.push({ ...ex, status: "exclusive" });
  const outcomes = Array.isArray(pull.affixOutcomes) && pull.affixOutcomes.length > 0
    ? pull.affixOutcomes
    : Array.isArray(pull.rolledAffixes) ? pull.rolledAffixes.map((a) => ({ ...a, status: "new" })) : [];
  for (const out of outcomes) {
    const mapped = migrateAffix(out);
    const info = mapped && describeUniversalAffix(mapped);
    if (info) lines.push({ ...info, status: out.status || "new", previousRank: out.previousRank || null });
  }
  return lines;
}

/* ---------- Book! State (contract §2) ---------- */

const TUTORIAL_STEPS = new Set(["open", "place", "harvest", "done"]);
const STAT_KEYS = ["harvests", "harvestCoinsTotal", "bestHarvest", "lastHarvest", "widgetActions", "widgetCoinsTotal", "packCoinsSpent", "battlesWon", "eventsDone", "spellsCast", "newCards"];

function emptyStats() {
  return Object.fromEntries(STAT_KEYS.map((k) => [k, 0]));
}

function emptyAdventure() {
  return { battle: null, event: null, relics: [], visited: [], met: [], lastNpc: null, goldDust: 0 };
}

function emptyEffects() {
  return { signpost: null, nextPack: { extraCards: 0, unownedBoost: false }, clue: null };
}

// Only account creation opts in. Empty books used for migration must stay unmarked.
export function createNewPlayerBookState() {
  return { ...createEmptyBookState(), islandPass: null };
}

export function createEmptyBookState() {
  return {
    bookVersion: BOOK_GAMEPLAY_VERSION,
    rulesVersion: BOOK_RULES_VERSION,
    economy: normalizeEconomy(),
    rev: 0,
    deck: [],
    cardAffixes: {},
    growth: {},
    affixStacks: {},
    cardExp: {},
    vaults: {},
    severed: [],
    spellsUsed: {},
    wishesUsed: 0,
    freePacks: {},
    unlockedPacks: ["relic"],
    pendingUnlocks: [],
    diceStreak: 0,
    settledPacks: 0,
    lastPack: { id: null, streak: 0 },
    effects: emptyEffects(),
    adventure: emptyAdventure(),
    nenArena: normalizeArenaState(),
    stats: emptyStats(),
    tutorial: { step: "open" },
    shatteredLog: [],
    counters: {},
    roam: { seen: [] },
    guideClaimedSteps: [],
    seriesRewardsClaimed: [],
    betaMigration: null,
  };
}

/** Fills missing sub-objects in place (for states that skipped normalization). */
function ensureShape(state) {
  if (!state || typeof state !== "object") return state;
  const blank = createEmptyBookState();
  for (const key of ["cardAffixes", "growth", "affixStacks", "cardExp", "vaults", "spellsUsed", "freePacks", "counters"]) {
    if (!isObj(state[key])) state[key] = {};
  }
  for (const key of ["deck", "severed", "unlockedPacks", "pendingUnlocks", "shatteredLog", "guideClaimedSteps", "seriesRewardsClaimed"]) {
    if (!Array.isArray(state[key])) state[key] = [...blank[key]];
  }
  if (!isObj(state.stats)) state.stats = emptyStats();
  for (const k of STAT_KEYS) if (!Number.isFinite(Number(state.stats[k]))) state.stats[k] = 0;
  if (!isObj(state.lastPack)) state.lastPack = { id: null, streak: 0 };
  if (!isObj(state.effects)) state.effects = emptyEffects();
  if (!isObj(state.adventure)) state.adventure = emptyAdventure();
  if (!isObj(state.tutorial) || !TUTORIAL_STEPS.has(state.tutorial.step)) state.tutorial = { step: "done" };
  if (!isObj(state.roam) || !Array.isArray(state.roam.seen)) state.roam = { seen: [] };
  if (!Number.isFinite(Number(state.diceStreak))) state.diceStreak = 0;
  if (!Number.isFinite(Number(state.settledPacks))) state.settledPacks = 0;
  return state;
}

function cleanIdList(list, { max = 500, keep = null } = {}) {
  const out = [];
  for (const raw of Array.isArray(list) ? list : []) {
    const id = String(raw ?? "");
    if (!id || out.includes(id) || (keep && !keep(id))) continue;
    out.push(id);
    if (out.length >= max) break;
  }
  return out;
}

function cleanCountMap(raw, { max = 1e9, keep = null, float = false } = {}) {
  const out = {};
  if (!isObj(raw)) return out;
  for (const [k, v] of Object.entries(raw)) {
    if (keep && !keep(String(k))) continue;
    const n = float ? clampNum(v, 0, max) : clampInt(v, 0, max);
    if (n > 0) out[String(k)] = n;
  }
  return out;
}

function parseTime(value) {
  if (value == null || value === "") return null;
  const n = typeof value === "number" ? value : /^\d+$/.test(String(value)) ? Number(value) : Date.parse(String(value));
  return Number.isFinite(n) ? n : null;
}

function normalizeVaultState(raw) {
  const anchor = parseTime(raw?.anchor);
  return {
    anchor,
    banked: clampNum(raw?.banked, 0, 1e6),
    packs: clampInt(raw?.packs, 0, 1e9),
    stored: clampInt(raw?.stored, 0, 1e7),
  };
}

/**
 * Normalizes / migrates a stored bookState to rules v4. Old saves are lossless:
 * affixes migrate (§4.3), 022's legacy pocket accrual seeds `vaults["022"]`,
 * the tutorial is "done" for anyone with progress.
 *  legacy = { coinAccrualAt, hasProgress } (from the profile / users row)
 */
export function normalizeBookState(raw, {
  ownedCardIds = new Set(),
  altCardIds = new Set(),
  catalogById = null,
  legacy = {},
  now = Date.now(),
} = {}) {
  const base = createEmptyBookState();
  const owned = toSet(ownedCardIds);
  const alts = toSet(altCardIds);
  const hasCatalog = catalogById instanceof Map && catalogById.size > 0;
  if (!raw || typeof raw !== "object") {
    if (legacy?.hasProgress) base.tutorial.step = "done";
    return base;
  }
  const fromRules = Number(raw.rulesVersion) || 2;

  const cardAffixes = {};
  if (isObj(raw.cardAffixes)) {
    for (const [cid, entry] of Object.entries(raw.cardAffixes)) {
      const id = String(cid);
      cardAffixes[id] = normalizeCardAffixEntry(entry, alts.has(id), { fromRules });
    }
  }

  const deck = [];
  for (const rawId of Array.isArray(raw.deck) ? raw.deck : []) {
    const id = String(rawId || "");
    if (!id || deck.includes(id)) continue;
    if (owned.size > 0 && !owned.has(id)) continue;
    if (hasCatalog && !isGameDeckCard(catalogById.get(id))) continue;
    if (deck.length >= MAX_BOOK_CARDS) break;
    deck.push(id);
  }

  const growth = cleanCountMap(raw.growth, { max: 40 });
  const cardExp = cleanCountMap(raw.cardExp, { keep: (id) => Boolean(GROWTH_BASE[id]) && !GROWTH_BASE[id].auto });
  if (cardExp["055"]) cardExp["055"] = Math.min(cardExp["055"], GROWTH_BASE["055"].levels[1]);

  let affixStacks = cleanCountMap(raw.affixStacks, { max: 999 });
  if (!isObj(raw.affixStacks) && fromRules < 4) {
    // v3 「成长」 stacks become 「历练」 stacks on cards whose growth affix migrated to quest.
    affixStacks = {};
    for (const [cid, n] of Object.entries(growth)) {
      if (cardAffixes[cid]?.unlocked.some((a) => a.id === "quest")) affixStacks[cid] = n;
    }
  }

  const vaults = {};
  if (isObj(raw.vaults)) {
    for (const [cid, v] of Object.entries(raw.vaults)) {
      if (VAULT_DEFS[cid] && isObj(v)) vaults[cid] = normalizeVaultState(v);
    }
  }

  const isRegular = (id) => {
    if (RESERVED_CARD_IDS.has(id)) return false;
    if (!hasCatalog) return true;
    const card = catalogById.get(id);
    return Boolean(card) && card.type === "slot";
  };
  const severed = cleanIdList(raw.severed, { max: MAX_SEVER_SLOTS, keep: isRegular });
  const spellsUsed = cleanCountMap(raw.spellsUsed, {
    max: 9999,
    keep: (id) => !hasCatalog || catalogById.get(id)?.type === "spell",
  });
  const freePacks = cleanCountMap(raw.freePacks, { max: MAX_FREE_PACKS });
  // The old per-pack limit applied to each inventory separately.
  if (freePacks.relic === MAX_FREE_PACKS) {
    const stacks = 1 + Object.values(RETIRED_PACK_SIZES).reduce((sum, size) => sum + size, 0);
    freePacks.relic = clampInt(raw.freePacks.relic, 0, MAX_FREE_PACKS * stacks);
  }
  convertRetiredVouchers(freePacks);
  delete freePacks[STEREO_ART_PACK_ID];
  const unlockedPacks = cleanIdList(["relic", ...(Array.isArray(raw.unlockedPacks) ? raw.unlockedPacks : [])], {
    max: 32,
    keep: (id) => !isRetiredPack(id),
  });
  const pendingUnlocks = cleanIdList(raw.pendingUnlocks, {
    max: 32,
    keep: (id) => !isRetiredPack(id),
  });

  const lastPackRaw = isObj(raw.lastPack) ? raw.lastPack : {};
  const lastPack = {
    id: lastPackRaw.id ? String(lastPackRaw.id) : null,
    streak: lastPackRaw.id ? clampInt(lastPackRaw.streak, 0, 99) : 0,
  };

  const effRaw = isObj(raw.effects) ? raw.effects : {};
  const signpost = isObj(effRaw.signpost) && effRaw.signpost.cardId && clampInt(effRaw.signpost.packsLeft, 0, 10) > 0
    ? { cardId: String(effRaw.signpost.cardId), packsLeft: clampInt(effRaw.signpost.packsLeft, 0, 10) }
    : null;
  const nextPackExtraCards = clampInt(effRaw.nextPack?.extraCards, 0, 5);
  const nextPackExtraSources = nextPackExtraCards > 0 && Array.isArray(effRaw.nextPack?.extraSources)
    ? effRaw.nextPack.extraSources
        .map((s) => (typeof s === "string" ? s.trim() : ""))
        .filter(Boolean)
        .slice(0, 5)
    : [];
  const effects = {
    signpost,
    nextPack: {
      extraCards: nextPackExtraCards,
      unownedBoost: Boolean(effRaw.nextPack?.unownedBoost),
      ...(nextPackExtraSources.length > 0 ? { extraSources: nextPackExtraSources } : {}),
    },
    clue: effRaw.clue ? String(effRaw.clue) : null,
  };

  const advRaw = isObj(raw.adventure) ? raw.adventure : {};
  const adventure = {
    battle: isObj(advRaw.battle) ? advRaw.battle : null,
    event: isObj(advRaw.event) ? advRaw.event : null,
    relics: (Array.isArray(advRaw.relics) ? advRaw.relics : []).filter(isObj).slice(0, 3),
    visited: cleanIdList(advRaw.visited, { max: 200 }),
    met: cleanIdList(advRaw.met, { max: 200 }),
    lastNpc: advRaw.lastNpc ? String(advRaw.lastNpc) : null,
    goldDust: clampInt(advRaw.goldDust, 0, 1e6),
  };

  const stats = emptyStats();
  if (isObj(raw.stats)) for (const k of STAT_KEYS) stats[k] = clampInt(raw.stats[k], 0, 1e12);
  if (Number(raw.stats?.lastBigCoinGain) > 0) {
    stats.lastBigCoinGain = clampInt(raw.stats.lastBigCoinGain, 0, Number.MAX_SAFE_INTEGER);
  }
  if (Number(raw.stats?.opponentsBanished) > 0) {
    stats.opponentsBanished = clampInt(raw.stats.opponentsBanished, 0, 1e12);
  }
  if (Number(raw.stats?.cardReforges) > 0) {
    stats.cardReforges = clampInt(raw.stats.cardReforges, 0, 1e12);
  }
  if (Number(raw.stats?.maxSingleHarvestCoins) > 0) {
    stats.maxSingleHarvestCoins = clampInt(raw.stats.maxSingleHarvestCoins, 0, 1e12);
  }
  if (Number(raw.stats?.maxCardMultX100) > 0) {
    stats.maxCardMultX100 = clampInt(raw.stats.maxCardMultX100, 0, 1e12);
  }
  stats.widgetActions = Math.max(stats.widgetActions, stats.harvests);
  stats.widgetCoinsTotal = Math.max(stats.widgetCoinsTotal, stats.harvestCoinsTotal);

  const step = isObj(raw.tutorial) && TUTORIAL_STEPS.has(raw.tutorial.step)
    ? raw.tutorial.step
    : deck.length > 0 || legacy?.hasProgress || raw.betaMigration ? "done" : "open";
  const rawStage = isObj(raw.tutorial) && typeof raw.tutorial.stage === "string" ? raw.tutorial.stage : null;
  const keepExtendedTutorial = Boolean(
    rawStage &&
    rawStage !== "done" &&
    !["open_starter", "place_022", "harvest_022"].includes(rawStage),
  );
  const tutorial = keepExtendedTutorial
    ? {
        step,
        stage: rawStage,
        ...(clampInt(raw.tutorial?.scriptedPacksOpened, 0, 99) > 0 ? { scriptedPacksOpened: clampInt(raw.tutorial.scriptedPacksOpened, 0, 99) } : {}),
        ...(raw.tutorial?.bubbleEventDone ? { bubbleEventDone: true } : {}),
        ...(raw.tutorial?.affixEventDone ? { affixEventDone: true } : {}),
        ...(raw.tutorial?.bubblePlayed ? { bubblePlayed: true } : {}),
        ...(raw.tutorial?.comboRefreshed ? { comboRefreshed: true } : {}),
      }
    : { step };

  const shatteredLog = (Array.isArray(raw.shatteredLog) ? raw.shatteredLog : [])
    .filter((e) => isObj(e) && e.cardId && UNIVERSAL_AFFIXES[e.affixId])
    .map((e) => ({ cardId: String(e.cardId), affixId: String(e.affixId), rank: clampRankFor(UNIVERSAL_AFFIXES[e.affixId], e.rank) }))
    .slice(-SHATTER_LOG_SIZE);

  const counters = cleanCountMap(raw.counters, { max: 1e6 });
  const roam = { seen: (Array.isArray(raw.roam?.seen) ? raw.roam.seen : []).map((n) => clampInt(n, 0, MAX_BOOK_CARDS - 1)).filter((n, i, a) => a.indexOf(n) === i) };
  const endings = normalizeEndings(raw.endings);

  const betaMigration = isObj(raw.betaMigration)
    ? {
        fromVersion: Number(raw.betaMigration.fromVersion) || 1,
        uniqueCards: clampInt(raw.betaMigration.uniqueCards, 0, 1e6),
        altCards: clampInt(raw.betaMigration.altCards, 0, 1e6),
        totalCopies: clampInt(raw.betaMigration.totalCopies, 0, 1e9),
        grantCoins: clampInt(raw.betaMigration.grantCoins, 0, 1e6),
        claimed: Boolean(raw.betaMigration.claimed),
        acknowledged: Boolean(raw.betaMigration.acknowledged),
        migratedAt: Number(raw.betaMigration.migratedAt) || Number(now) || Date.now(),
      }
    : null;

  const state = {
    bookVersion: Number(raw.bookVersion) >= BOOK_GAMEPLAY_VERSION ? Number(raw.bookVersion) : BOOK_GAMEPLAY_VERSION,
    rulesVersion: BOOK_RULES_VERSION,
    rev: clampInt(raw.rev, 0, Number.MAX_SAFE_INTEGER),
    economy: normalizeEconomy(raw.economy),
    ...(raw.islandPass !== undefined ? { islandPass: islandPass(raw.islandPass) } : {}),
    deck,
    cardAffixes,
    growth,
    affixStacks,
    cardExp,
    vaults,
    severed,
    spellsUsed,
    wishesUsed: clampInt(raw.wishesUsed, 0, 9999),
    freePacks,
    unlockedPacks,
    pendingUnlocks,
    diceStreak: clampInt(raw.diceStreak, 0, MAX_DICE_STREAK),
    settledPacks: clampInt(raw.settledPacks, 0, 1e12),
    lastPack,
    effects,
    adventure,
    nenArena: normalizeArenaState(raw.nenArena),
    stats,
    tutorial,
    shatteredLog,
    counters,
    roam,
    guideClaimedSteps: cleanIdList(raw.guideClaimedSteps, { max: 32 }),
    seriesRewardsClaimed: cleanIdList(raw.seriesRewardsClaimed, { max: 64 }),
    ...(Array.isArray(raw.slimmingAppliedIds) && raw.slimmingAppliedIds.length > 0
      ? { slimmingAppliedIds: cleanIdList(raw.slimmingAppliedIds, { max: 32 }) }
      : {}),
    betaMigration,
    ...(endings ? { endings } : {}),
  };

  // Legacy pocket: an old save with 022 in Book! keeps what its pocket accrued (5 min / 10 / 3).
  const t = Number.isFinite(Number(now)) ? Number(now) : Date.now();
  if (!state.vaults["022"] && deck.includes("022")) {
    const since = parseTime(legacy?.coinAccrualAt);
    const banked = since == null ? 0 : Math.max(0, Math.min(VAULT_DEFS["022"].maxCharges, (t - since) / VAULT_DEFS["022"].intervalMs));
    state.vaults["022"] = { anchor: null, banked: r2(banked * 1e4) / 1e4, packs: 0, stored: 0 };
  }

  // Active timed vaults always tick from an anchor; inactive ones are frozen.
  const layout = resolveDeckSlots({ ...state, ownedCardIds: owned, altCardIds: alts, catalogById: hasCatalog ? catalogById : new Map() });
  const activeIds = new Set(layout.slots.filter((s) => !s.overflow).map((s) => s.cardId));
  for (const id of Object.keys(VAULT_DEFS)) {
    if (!TIMED_VAULT_KINDS.has(VAULT_DEFS[id].kind)) continue;
    if (activeIds.has(id)) {
      if (!state.vaults[id]) state.vaults[id] = { anchor: t, banked: 0, packs: 0, stored: 0 };
      else if (state.vaults[id].anchor == null) state.vaults[id].anchor = t;
    }
  }
  return state;
}

/* ---------- Deck Layout: pages, page-free cards, overflow, effective affixes ---------- */

/**
 * Resolves each deck card into a slot: page cost (fractional), overflow,
 * effective universal affixes (000 / 048 / 072 upgrades), level-resolved
 * exclusive spec, growth view and quest stacks.
 */
export function resolveDeckSlots({
  deck = [],
  cardAffixes = {},
  v5Affixes = {},
  altCardIds = new Set(),
  catalogById = new Map(),
  ownedCardIds = new Set(),
  cardExp = {},
  affixStacks = {},
  activeCardIds = null,
} = {}) {
  const alts = toSet(altCardIds);
  const owned = toSet(ownedCardIds);
  const catalog = catalogById instanceof Map ? catalogById : new Map();
  const ids = [];
  for (const raw of Array.isArray(deck) ? deck : []) {
    const id = String(raw);
    if (!ids.includes(id) && ids.length < MAX_BOOK_CARDS) ids.push(id);
  }
  const basePages = basePagesFor(owned.size);
  const hasRuler = activeCardIds ? activeCardIds.has("000") : ids.includes("000");
  const hasFragrance = !activeCardIds || activeCardIds.has("048");

  const raw = ids.map((id) => {
    const card = catalog.get(id) || null;
    const exp = id === "093" ? owned.size : Number(cardExp?.[id]) || 0;
    const level = cardLevel(id, exp);
    const spec = getExclusiveSpec(card ?? { id, type: "slot", rank: "B" }, { level });
    const entry = normalizeCardAffixEntry(cardAffixes?.[id], alts.has(id));
    return { id, card, exp, level, spec, entry };
  });

  let bonusPages = 0;
  const resolved = raw.map(({ id, card, exp, level, spec, entry }, idx) => {
    const leftId = idx > 0 ? ids[idx - 1] : null;
    const rightId = idx < ids.length - 1 ? ids[idx + 1] : null;
    const tierBoost =
      (hasRuler ? 1 : 0) +
      (hasFragrance && leftId === "048" ? 1 : 0) +
      (hasFragrance && rightId === "048" ? 1 : 0) +
      (spec?.upgradeSelf ? 1 : 0);
    const unlockedMap = new Map(entry.unlocked.map((a) => [a.id, a]));
    const activeAffixes = entry.equipped
      .map((affixId) => unlockedMap.get(affixId))
      .filter(Boolean)
      .map((a) => {
        const effectiveRank = tierBoost > 0 ? upgradeAffixRank(a.rank, tierBoost) : a.rank;
        const info = describeUniversalAffix({ id: a.id, rank: effectiveRank });
        return { ...info, baseRank: a.rank, boosted: info.rank !== a.rank };
      });
    const legacyExpand = activeAffixes.find((a) => a.id === "expand");
    let expand = legacyExpand;
    const v5Entry = v5Affixes?.[id];
    if (v5Entry && Array.isArray(v5Entry.equipped) && v5Entry.equipped.includes("expand")) {
      const v5Item = Array.isArray(v5Entry.unlocked) ? v5Entry.unlocked.find((a) => a?.id === "expand") : null;
      const r = String(v5Item?.rank || "A").toUpperCase();
      const v5Cost = r === "A" ? 0.5 : 0;
      const v5Pages = r === "SS" ? 1 : 0;
      if (!expand || v5Cost < (expand.value?.cost ?? 1) || v5Pages > (expand.value?.pages ?? 0)) {
        expand = { id: "expand", rank: r, value: { cost: v5Cost, pages: v5Pages } };
      }
    }
    if (spec?.pages) bonusPages += spec.pages;
    if (expand?.value?.pages) bonusPages += expand.value.pages;
    return { id, card, exp, level, spec, entry, activeAffixes, expand, leftId, rightId };
  });

  const capacity = Math.min(MAX_BOOK_SLOTS, basePages + bonusPages);
  let pagesUsed = 0;
  const slots = resolved.map(({ id, card, exp, level, spec, entry, activeAffixes, expand, leftId, rightId }, idx) => {
    const leftSpec = idx > 0 ? resolved[idx - 1].spec : null;
    let pageCost = spec?.pageCost || 1;
    let freeReason = null;
    if (spec?.fixedPage) {
      pageCost = 1;
    } else if (spec?.free) {
      pageCost = 0;
      freeReason = "exclusive";
    } else if (leftSpec?.freeRight) {
      pageCost = 0;
      freeReason = "neighbor";
    } else {
      if (expand) {
        pageCost *= expand.value.cost;
        freeReason = pageCost === 0 ? "expand" : null;
      }
      if (leftSpec?.halfRight && pageCost > 0) pageCost *= 0.5;
    }
    const overflow = pagesUsed + pageCost > capacity + 1e-9;
    if (!overflow) pagesUsed += pageCost;
    const cardLike = card ?? { id, type: "slot", rank: "B" };
    return {
      index: idx,
      cardId: id,
      card,
      isAlt: alts.has(id),
      exclusive: getExclusiveCardEffect(cardLike, { level }),
      exclusiveSpec: spec,
      exclusiveAffix: describeExclusiveAffix(cardLike, { level }),
      activeAffixes,
      unlockedCount: entry.unlocked.length,
      leftId,
      rightId,
      free: pageCost === 0,
      freeReason,
      pageCost,
      overflow,
      level,
      growth: GROWTH_BASE[id] ? growthView(id, exp) : null,
      questStacks: Math.max(0, Math.floor(Number(affixStacks?.[id]) || 0)),
      growthStacks: 0,
      vault: VAULT_DEFS[id] ? VAULT_DEFS[id].kind : null,
      tags: cardTags(id),
    };
  });

  return { slots, capacity, basePages, bonusPages, pagesUsed: r2(pagesUsed), synergies: [] };
}

// Display progress follows the card's own ladder. Temporary levels affect the
// current effect but never make a card appear to have earned permanent XP.
// Only update the public view; the legacy vault compatibility ops stay intact.
function setCurrentGrowthView(slot, state) {
  const id = slot.cardId;
  const spec = getCardGrowthSpec(id);
  if (!spec) return;
  const egg = spec.hatchExp > 0;
  const exp = Number(state.cardExp?.[id]) || 0;
  const hatched = egg && Boolean(state.widgets?.[id]?.hatched || exp >= spec.hatchExp);
  const current = computeCardLevelById(id, exp, { hatched });
  if (current.isEggUnhatched) {
    const cells = eggProgressOf(state, id);
    Object.assign(current, { exp: cells, eggProgress: cells, stepCopies: cells, progress: cells / spec.hatchExp });
  }
  const awakened = egg ? !current.isEggUnhatched : current.maxed;
  const name = current.isEggUnhatched ? "孵化" : spec.statLabel;
  const text = current.isEggUnhatched
    ? "温养推进孵化，破壳后解锁专属效果"
    : resolveCardEffectLine(id, slot.effectiveLevel || current.level);
  slot.level = current.level;
  slot.growth = { ...current, cardId: id, egg, awakened, label: name };
  const display = { name, text, level: current.level, maxLevel: current.maxLevel, awakened };
  if (slot.exclusive) Object.assign(slot.exclusive, display, { title: name, summary: text, detail: text });
  if (slot.exclusiveAffix) Object.assign(slot.exclusiveAffix, display, {
    detail: text, short: name + " " + slot.exclusiveAffix.rank,
  });
  if (slot.exclusiveSpec) Object.assign(slot.exclusiveSpec, display);
}

function layoutFor(bookState, { ownedCardIds, altCardIds, catalogById, now } = {}) {
  const s = bookState || {};
  const pipeline = Number(s.schemaVersion) >= 6 ? evaluateBookPipeline({
    deck: s.deck,
    basePages: basePagesFor(toSet(ownedCardIds).size),
    cardExp: s.cardExp,
    v5Affixes: s.v5Affixes,
    widgets: s.widgets,
    activeOverlays: s.activeOverlays,
    altCardIds,
    cushionTargetId: s.cushionTargetId,
    now,
  }) : null;
  const activeCardIds = pipeline ? new Set(pipeline.slots.filter((slot) => slot.active).map((slot) => slot.cardId)) : null;
  const layout = resolveDeckSlots({
    deck: s.deck,
    cardAffixes: s.cardAffixes,
    v5Affixes: s.v5Affixes,
    cardExp: s.cardExp,
    affixStacks: s.affixStacks,
    ownedCardIds,
    altCardIds,
    catalogById,
    activeCardIds,
  });
  if (!pipeline) return layout;
  for (const slot of layout.slots) {
    const resolved = pipeline.byCardId.get(slot.cardId);
    slot.overflow = !resolved.active;
    slot.pageCost = resolved.pageCost;
    slot.free = resolved.pageCost === 0;
    slot.effectiveMult = resolved.effectiveMult;
    slot.mimicCardId = resolved.mimicCardId || null;
    // 052 pack returns and 014 slots use the level mapped to the copied card.
    slot.effectiveLevel = resolved.effectiveLevel;
    slot.behaviorLevel = resolved.behaviorLevel;
    if (!slot.free) slot.freeReason = null;
    // Permanent page discounts and single-bottle consumables are handled solely by v6 engines.
    if (slot.cardId === SLIMMING_POTION_ID || slot.cardId === "071") slot.exclusiveSpec = {};
  }
  return {
    ...layout,
    capacity: pipeline.totalCapacity,
    bonusPages: pipeline.bonusPages,
    pagesUsed: pipeline.usedPages,
  };
}

const activeOf = (slots) => (Array.isArray(slots) ? slots : slots?.slots || []).filter((s) => s && !s.overflow);

/* ---------- Growth exp ---------- */

function expModsFor(active) {
  const has = (id) => active.some((s) => s.cardId === id);
  return {
    boost: has("065"),
    eggBoost: active.reduce((n, s) => n + (s.exclusiveSpec?.eggBoost || 0), 0),
    firstId: has("062") && active.length > 0 ? active[0].cardId : null,
  };
}

/** Exp a growth card gains for `events` occurrences of `track` (065 / 062 / 099 applied). */
function expAmount(cardId, track, events, mods) {
  const def = GROWTH_BASE[cardId];
  if (!def || def.auto || !(events > 0)) return 0;
  if (def.coinExp) return Math.floor(events);
  let unit = def.expBy?.[track] ?? 1;
  if (mods.boost && unit === 1) unit = 2;
  if (def.egg && mods.eggBoost) unit += mods.eggBoost;
  let gain = unit * events;
  if (mods.firstId === cardId) gain *= 2;
  return gain;
}

/** Adds exp in place; returns { before, after, delta, level, prevLevel, leveledUp, view }. */
function addExp(state, cardId, delta) {
  const def = GROWTH_BASE[cardId];
  const before = Math.max(0, Number(state.cardExp[cardId]) || 0);
  let after = before + Math.max(0, delta);
  if (def?.consumable) after = Math.min(after, def.levels[def.levels.length - 1]);
  if (after > 0) state.cardExp[cardId] = after;
  const prevLevel = cardLevel(cardId, before);
  const level = cardLevel(cardId, after);
  return { before, after, delta: after - before, prevLevel, level, leveledUp: level > prevLevel, view: growthView(cardId, after) };
}

function levelBadge(cardId, level) {
  const def = GROWTH_BASE[cardId];
  if (!def) return null;
  if (def.egg) return "破壳觉醒！";
  if (cardId === "014") return `升级！解锁第 ${level} 剪位`;
  if (cardId === "055") return "记仇满了！";
  return `升级！Lv.${level}`;
}

/* ---------- Vault model (contract §5.3) ---------- */

/** Timed-vault speed for one active slot index. */
function vaultSpeedAt(id, active, idx) {
  let speed = 1;
  for (const s of active) if (s.exclusiveSpec?.vaultSpeed) speed *= s.exclusiveSpec.vaultSpeed;
  const neighbours = [active[idx - 1], active[idx + 1]].filter(Boolean);
  if (id === "046" && neighbours.some((s) => WATER_CARDS.has(s.cardId))) speed *= VAULT_DEFS["046"].waterBoost;
  if (WATER_VAULTS.has(id)) {
    const pump = neighbours.find((s) => s.exclusiveSpec?.adjWaterSpeed);
    if (pump) speed *= pump.exclusiveSpec.adjWaterSpeed;
  }
  return speed;
}

function vaultCapBonus(active) {
  return active.reduce((n, s) => n + (s.exclusiveSpec?.vaultCap || 0), 0);
}

function pondValue(n, step, cap) {
  return Math.min(cap, (step * n * (n + 1)) / 2);
}

/** Static parameters of a vault at a level / cap bonus. */
function vaultParams(id, level, capBonus = 0) {
  const def = VAULT_DEFS[id];
  if (def.kind === "charges") {
    const per = def.perCharge ?? byLevel(def.perChargeByLevel, level);
    const maxUnits = (def.maxCharges ?? byLevel(def.maxChargesByLevel, level)) + capBonus;
    return { maxUnits, value: (u) => u * per, maxAmount: maxUnits * per, perUnit: per };
  }
  if (def.kind === "pond") {
    const cap = byLevel(def.capByLevel, level);
    let maxUnits = 1;
    while (pondValue(maxUnits, def.step, cap) < cap) maxUnits += 1;
    return { maxUnits, value: (u) => pondValue(u, def.step, cap), maxAmount: cap, perUnit: def.step };
  }
  if (def.kind === "wine") {
    const ladder = [...def.ladder.slice(0, 6), byLevel(def.topByLevel, level)];
    return { maxUnits: 6, value: (u) => ladder[Math.min(6, u)], maxAmount: ladder[6], perUnit: null };
  }
  if (def.kind === "tree") {
    return { maxUnits: def.maxUnits, value: (u) => u * def.perUnit, maxAmount: def.maxUnits * def.perUnit, perUnit: def.perUnit };
  }
  const cap = byLevel(def.capByLevel, level);
  return { maxUnits: cap, value: (u) => Math.min(cap, u), maxAmount: cap, perUnit: null };
}

function vaultLevel(state, id) {
  return GROWTH_BASE[id] ? cardLevel(id, state?.cardExp?.[id]) : 1;
}

/** Live numbers of one vault (does not mutate). */
function vaultRuntime(state, id, active, now) {
  const def = VAULT_DEFS[id];
  const idx = active.findIndex((s) => s.cardId === id);
  const isActive = idx >= 0;
  const level = vaultLevel(state, id);
  const params = vaultParams(id, level, def.kind === "charges" ? vaultCapBonus(active) : 0);
  const st = normalizeVaultState(state?.vaults?.[id]);
  if (def.kind === "pile") {
    // Since v6 these two legacy piles never refill. Their original balance is
    // an outstanding refund, separate from new silver or spent-pack tax.
    if (Number(state.schemaVersion) >= 6 && st.stored > 0) {
      let credit = Math.floor(normalizeEconomy(state.economy).availableCents / 100);
      for (let i = 0; i < idx; i++) {
        const prior = active[i].cardId;
        if (VAULT_DEFS[prior]?.kind === "pile") credit -= normalizeVaultState(state.vaults?.[prior]).stored;
      }
      const amount = Math.min(st.stored, Math.max(0, credit));
      return {
        id, def, idx, active: isActive, level: computeCardLevelById(id, state.cardExp?.[id] || 0).level,
        params: { ...params, maxUnits: st.stored, maxAmount: st.stored }, st, speed: 1,
        raw: st.stored, units: amount, amount, nextInMs: null,
      };
    }
    const amount = Math.min(params.maxAmount, st.stored);
    return { id, def, idx, active: isActive, level, params, st, speed: 1, raw: amount, units: amount, amount, nextInMs: null };
  }
  const speed = isActive ? vaultSpeedAt(id, active, idx) : 1;
  const elapsed = isActive && st.anchor != null ? Math.max(0, Number(now) - st.anchor) : 0;
  const raw = Math.min(params.maxUnits, st.banked + (elapsed * speed) / def.intervalMs);
  const units = Math.min(params.maxUnits, Math.floor(raw + 1e-9));
  const full = units >= params.maxUnits;
  const nextInMs = !isActive ? null : full ? 0 : Math.max(0, Math.ceil(((1 - (raw - units)) * def.intervalMs) / speed - 1e-6));
  return { id, def, idx, active: isActive, level, params, st, speed, raw, units, amount: params.value(units), nextInMs };
}

function vaultProgressText(rt) {
  const { def, units, params, amount } = rt;
  if (def.kind === "charges") return `${units}/${params.maxUnits} 格`;
  if (def.kind === "pond") return `第 ${units} 轮`;
  if (def.kind === "wine") return `陈酿 ${units} 天`;
  if (def.kind === "tree") return `${units}/${params.maxUnits} 颗`;
  return `${amount}/${params.maxAmount}`;
}

const UNIT_LABEL = { charges: "格", pond: "轮", wine: "天", tree: "颗", pile: "金币" };

function toVaultView(rt) {
  return {
    cardId: rt.id,
    kind: rt.def.kind,
    name: rt.def.name,
    active: rt.active,
    frozen: !rt.active,
    units: rt.units,
    maxUnits: rt.params.maxUnits,
    amount: rt.amount,
    maxAmount: rt.params.maxAmount,
    nextInMs: rt.nextInMs,
    intervalMs: rt.def.intervalMs || null,
    speed: r2(rt.speed),
    ready: rt.amount > 0,
    level: rt.level,
    progressText: vaultProgressText(rt),
    unitLabel: UNIT_LABEL[rt.def.kind],
    packs: rt.st.packs,
  };
}

/**
 * Vault views (contract §5.3 / §5.5b). Active vaults first in Book! order, then
 * frozen ones that still hold progress.
 * Accepts { bookState, now } plus either `slots` / `layout` or { ownedCardIds, altCardIds, catalogById }.
 */
export function computeVaultViews({ bookState, slots = null, layout = null, ownedCardIds, altCardIds, catalogById, now = Date.now() } = {}) {
  const state = bookState || createEmptyBookState();
  const resolved = slots || layout || layoutFor(state, { ownedCardIds, altCardIds, catalogById, now });
  const active = activeOf(resolved);
  const views = [];
  for (const s of active) if (VAULT_DEFS[s.cardId]) views.push(toVaultView(vaultRuntime(state, s.cardId, active, now)));
  for (const id of Object.keys(VAULT_DEFS)) {
    if (views.some((v) => v.cardId === id) || !state.vaults?.[id]) continue;
    const rt = vaultRuntime(state, id, active, now);
    if (rt.raw > 0 || rt.st.stored > 0) views.push(toVaultView(rt));
  }
  return views;
}

/** Old `session.pocket` shape derived from 022's vault view (for the legacy UI / pocket/claim route). */
export function legacyPocketView(views = [], now = Date.now()) {
  const v = (views || []).find((x) => x.cardId === "022");
  const per = VAULT_DEFS["022"].perCharge;
  if (!v || !v.active) {
    return {
      unlocked: false, cardId: "022", charges: v?.units || 0, maxCharges: v?.maxUnits || VAULT_DEFS["022"].maxCharges,
      coinsPerCharge: per, claimableCoins: 0, maxCoins: (v?.maxUnits || 3) * per, intervalMs: VAULT_DEFS["022"].intervalMs,
      isFull: false, nextInMs: 0, nextChargeAt: null, pocketAccrualAt: null,
    };
  }
  const effInterval = Math.max(1000, Math.round(VAULT_DEFS["022"].intervalMs / (v.speed || 1)));
  const isFull = v.units >= v.maxUnits;
  const nextInMs = isFull ? 0 : Math.max(0, Number(v.nextInMs) || 0);
  const partialMs = isFull ? 0 : Math.max(0, effInterval - Math.min(effInterval, nextInMs));
  const effAnchor = Number(now) - (v.units * effInterval + partialMs);
  return {
    unlocked: true,
    cardId: "022",
    charges: v.units,
    maxCharges: v.maxUnits,
    coinsPerCharge: per,
    claimableCoins: v.amount,
    maxCoins: v.maxAmount,
    intervalMs: effInterval,
    isFull,
    nextInMs,
    nextChargeAt: isFull ? null : new Date(Number(now) + nextInMs).toISOString(),
    pocketAccrualAt: new Date(effAnchor).toISOString(),
  };
}

/**
 * Folds elapsed time into `banked` for every timed vault (in place), using the
 * layout that was in effect since the anchor; then anchors active vaults at
 * `now` and freezes inactive ones (anchor = null).
 */
export function rebaseVaults(bookState, { slots = null, layout = null, ownedCardIds, altCardIds, catalogById, now = Date.now() } = {}) {
  const state = ensureShape(bookState);
  const active = activeOf(slots || layout || layoutFor(state, { ownedCardIds, altCardIds, catalogById, now }));
  const activeIds = new Set(active.map((s) => s.cardId));
  for (const id of Object.keys(VAULT_DEFS)) {
    if (!TIMED_VAULT_KINDS.has(VAULT_DEFS[id].kind)) continue;
    if (!state.vaults[id] && !activeIds.has(id)) continue;
    const rt = vaultRuntime(state, id, active, now);
    state.vaults[id] = {
      ...rt.st,
      banked: Number(rt.raw.toFixed(6)),
      anchor: activeIds.has(id) ? Number(now) : null,
    };
  }
  return state;
}

/** Re-anchors after a layout change (no time passes): active → anchor now, inactive → frozen. */
function reanchorVaults(state, active, now) {
  const activeIds = new Set(active.map((s) => s.cardId));
  for (const id of Object.keys(VAULT_DEFS)) {
    if (!TIMED_VAULT_KINDS.has(VAULT_DEFS[id].kind)) continue;
    if (!state.vaults[id] && !activeIds.has(id)) continue;
    const st = normalizeVaultState(state.vaults[id]);
    state.vaults[id] = { ...st, anchor: activeIds.has(id) ? Number(now) : null };
  }
}

/** Adds whole units to an active timed vault (packs / 012). Assumes a fresh rebase. Returns the runtime after. */
function advanceVault(state, id, active, units, now) {
  const before = vaultRuntime(state, id, active, now);
  const st = normalizeVaultState(state.vaults[id]);
  st.banked = Math.min(before.params.maxUnits, st.banked + units);
  state.vaults[id] = st;
  return { before, after: vaultRuntime(state, id, active, now) };
}

function resetVaultAfterClaim(state, claim, now) {
  const def = VAULT_DEFS[claim.cardId];
  const st = normalizeVaultState(state.vaults[claim.cardId]);
  if (def.kind === "pile") st.stored = Number(state.schemaVersion) >= 6 ? Math.max(0, st.stored - claim.amount) : 0;
  else if (def.kind === "charges") st.banked = claim.units >= claim.maxUnits ? 0 : Number(Math.max(0, st.banked - claim.units).toFixed(6));
  else st.banked = 0;
  if (def.kind !== "pile" && st.anchor != null) st.anchor = Number(now);
  state.vaults[claim.cardId] = st;
}

/* ---------- Harvest · Balatro-style left → right (contract §5.4) ---------- */

function pickWeighted(list, roll) {
  const total = list.reduce((s, r) => s + r.w, 0) || 1;
  let t = roll * total;
  for (const r of list) {
    t -= r.w;
    if (t < 0) return r;
  }
  return list[list.length - 1];
}

function spellIdsOf(catalogById) {
  if (!(catalogById instanceof Map)) return [];
  return Array.from(catalogById.values()).filter((c) => c?.type === "spell").map((c) => String(c.id)).sort();
}

const HARVEST_AFFIXES = new Set(["gilt", "radiance", "crystal", "quest"]);
const RANK_WEIGHT = { SS: 5, S: 4, A: 3, B: 2, C: 2, D: 1 };

/**
 * Resolves one harvest. Pure: never mutates `bookState`.
 * vaultClaims: [{ cardId, name, amount, units?, maxUnits?, freePack? }]
 * Returns { base, multiplier, crystalBurst, totalCoins, steps, shattered, quest, expDelta,
 *           nextDeck, freePacksGranted, notes, diceOutcome, nextDiceStreak, bonusDraws,
 *           revengeConsumed, roamSeen, zeroed, halved }
 */
export function simulateVaultHarvest({
  bookState = null,
  slots = [],
  capacity = null,
  vaultClaims = [],
  ownedCardIds = new Set(),
  catalogById = new Map(),
  walletCoins = 0,
  random = Math.random,
  previewOnly = false,
} = {}) {
  const state = bookState || createEmptyBookState();
  const isV6 = Number(state.schemaVersion) >= 6;
  // Refunds inherited from the old economy have already been priced. Do not
  // multiply them, re-roll them with dice or trigger quests on a partial refund.
  if (isV6 && vaultClaims?.some((c) => VAULT_DEFS[c.cardId]?.kind === "pile")) {
    const timed = vaultClaims.filter((c) => VAULT_DEFS[c.cardId]?.kind !== "pile");
    const refunds = vaultClaims.reduce((n, c) => n + (VAULT_DEFS[c.cardId]?.kind === "pile" ? c.amount : 0), 0);
    const resolved = timed.length ? simulateVaultHarvest({
      bookState, slots, capacity, vaultClaims: timed, ownedCardIds, catalogById, walletCoins, random, previewOnly,
    }) : {
      base: 0, multiplier: 1, crystalBurst: 0, totalCoins: 0, steps: [], shattered: [], quest: {},
      expDelta: {}, nextDeck: null, freePacksGranted: {}, notes: [], diceOutcome: null,
      nextDiceStreak: null, bonusDraws: [], revengeConsumed: false, roamSeen: null, zeroed: false, halved: false,
    };
    const base = resolved.base + refunds;
    const totalCoins = resolved.totalCoins + refunds;
    return { ...resolved, base, multiplier: base > 0 ? r2(totalCoins / base) : 1, totalCoins };
  }
  const vaultPrincipal = (vaultClaims || []).reduce((sum, claim) => sum + Math.max(0, Number(claim.amount) || 0), 0);
  const owned = toSet(ownedCardIds);
  const active = activeOf(slots);
  const n = active.length;
  const roll = () => safeRandom(random);
  const paladin = active.some((s) => s.exclusiveSpec?.paladin);
  const chanceMult = Math.max(1, ...active.map((s) => s.exclusiveSpec?.chanceMult || 1));
  const pagesUsed = active.reduce((sum, s) => sum + (s.pageCost || 0), 0);
  const cap = Number.isFinite(Number(capacity)) && capacity != null ? Number(capacity) : Math.max(BASE_BOOK_SLOTS, Math.ceil(pagesUsed));
  const stats = state.stats || {};
  const ctx = {
    creature: active.filter((s) => CREATURE_CARDS.has(s.cardId)).length,
    deckCard: n,
    emptyPage: Math.max(0, Math.floor(cap - pagesUsed + 1e-9)),
    rarityKind: new Set(active.map((s) => cardAffixRank(s.card ?? { rank: "B" }))).size,
    owned10: Math.floor(owned.size / 10),
    unlockedPack: Math.max(1, (state.unlockedPacks || []).length),
  };

  // --- Effective specs: 033 flips neighbour directions; copies resolve to their target ---
  const flipped = active.map((_, i) => Boolean(active[i - 1]?.exclusiveSpec?.flipAdj || active[i + 1]?.exclusiveSpec?.flipAdj));
  const dirOf = (d, i) => (flipped[i] && (d === "left" || d === "right") ? (d === "left" ? "right" : "left") : d);
  const side = (i, d) => (d === "left" ? active[i - 1] : d === "right" ? active[i + 1] : null);
  const rarestOther = (i) => {
    let best = null;
    active.forEach((s, j) => {
      if (j === i || s.exclusiveSpec?.copy) return;
      const w = RANK_WEIGHT[String(s.card?.rank || "B").toUpperCase()] || 1;
      if (!best || w > best.w) best = { s, w };
    });
    return best?.s || null;
  };
  const eff = active.map((s, i) => {
    const own = s.exclusiveSpec || {};
    if (!own.copy) return { spec: own, from: null };
    const target = own.copy === "first" ? active[0]
      : own.copy === "rarest" ? (i === 0 ? rarestOther(i) : null)
        : side(i, dirOf(own.copy, i));
    if (!target || target === s || target.exclusiveSpec?.copy) return { spec: {}, from: null };
    return { spec: target.exclusiveSpec || {}, from: target };
  });

  // --- Trigger counts ---
  const cardCap = Math.max(MAX_TRIGGERS_PER_CARD, ...active.map((s) => s.exclusiveSpec?.triggerCap || 0));
  const triggers = new Array(n).fill(1);
  const given = new Array(n).fill(0);
  const consumed = new Array(n).fill(false);
  const resoundChance = new Array(n).fill(0);
  const burstHarvest = (Number(stats.harvests) || 0) % 3 === 2;
  const bump = (from, to, k = 1) => {
    if (to < 0 || to >= n) return;
    triggers[to] += k;
    given[from] += k;
  };
  for (let i = 0; i < n; i += 1) {
    const ex = eff[i].spec;
    if (ex.retrigger) {
      const d = dirOf(ex.retrigger, i);
      const k = ex.retriggerBurst && burstHarvest ? 2 : 1;
      if (d === "right") bump(i, i + 1, k);
      else if (d === "left") bump(i, i - 1, k);
      else if (d === "both") { bump(i, i - 1); bump(i, i + 1); }
      else if (d === "first") bump(i, 0);
      else if (d === "last") bump(i, n - 1);
      else if (d === "self") bump(i, i);
      else if (d === "edges") { bump(i, 0); if (n > 1) bump(i, n - 1); }
    }
    if (ex.consumeLeft && i > 0) consumed[i - 1] = true;
    for (const aff of active[i].activeAffixes || []) {
      if (aff.id !== "resound") continue;
      if (aff.value >= 1) triggers[i] += aff.value;
      else resoundChance[i] = Math.min(1, aff.value * chanceMult);
    }
  }
  for (let i = 0; i < n; i += 1) {
    if (resoundChance[i] >= 1) triggers[i] += 1;
    else if (resoundChance[i] > 0 && !previewOnly && roll() < resoundChance[i]) triggers[i] += 1;
    triggers[i] = consumed[i] ? 0 : Math.min(cardCap, triggers[i]);
  }
  const totalRetriggers = triggers.reduce((s, t) => s + Math.max(0, t - 1), 0);

  // --- Running state ---
  let base = 0;
  let mult = 1;
  const steps = [];
  const notes = [];
  const bonusDraws = [];
  let bestCardBase = 0;
  let cardSteps = 0;
  let revengeConsumed = false;
  const revengeReady = hasRevengeCharge(state);

  const pflip = (v) => (paladin && v < 0 ? -v : v);
  const D = () => ({ base: 0, mult: 0, xmult: 1 });
  const addBase = (d, v) => { base += v; d.base += v; };
  const addMult = (d, v) => { mult += v; d.mult += v; };
  const mulMult = (d, f) => { mult *= f; d.xmult *= f; };
  const ops = (d, o, w = 1) => {
    if (!o) return;
    if (o.base) addBase(d, pflip(o.base) * w);
    if (o.mult) addMult(d, pflip(o.mult) * w);
    if (o.xbase && o.xbase > 1) addBase(d, Math.max(0, base) * (o.xbase - 1) * w);
    if (o.xmult && o.xmult !== 1) {
      const x = paladin && o.xmult < 1 ? 1 / o.xmult : o.xmult;
      mulMult(d, 1 + (x - 1) * w);
    }
  };
  const step = (slot, source, d, label, extra = {}) => {
    const x = Math.abs(d.xmult - 1) > 0.001 ? r2(d.xmult) : null;
    steps.push({
      slotIndex: slot ? slot.index : -1,
      cardId: slot ? slot.cardId : extra.cardId || "",
      cardName: slot ? slot.card?.name || slot.cardId : extra.cardName || "",
      source,
      label,
      baseDelta: r2(d.base),
      multDelta: r2(d.mult),
      xmult: x,
      baseAfter: r2(base),
      multAfter: r2(mult),
      coinDelta: Math.round(d.base),
      mult: x,
      luckDelta: 0,
      ...extra,
    });
  };

  // --- 1. Vault claims form the base ---
  for (const claim of vaultClaims || []) {
    const amount = Math.max(0, Number(claim.amount) || 0);
    if (amount <= 0) continue;
    const slot = active.find((s) => s.cardId === claim.cardId) || null;
    const d = D();
    addBase(d, amount);
    step(slot, "vault", d, `${claim.name || VAULT_DEFS[claim.cardId]?.name || "金库"} +${amount}`, { cardId: claim.cardId, cardName: claim.name, vaultAmount: amount });
  }

  // --- Dice (025): one roll per harvest, every trigger of 025 applies it ---
  const diceAwake = active.find((s) => s.exclusiveSpec?.diceCap);
  const diceCap = diceAwake ? diceAwake.exclusiveSpec.diceCap : 3;
  const streak0 = clampInt(state.diceStreak, 0, MAX_DICE_STREAK);
  let dice = null;
  const rollDice = () => {
    if (previewOnly) {
      const streak = Math.min(MAX_DICE_STREAK, streak0 + 1);
      return { face: null, result: "preview", streak, mult: r2(Math.min(diceCap, Math.pow(1.15, streak))) };
    }
    const face = Math.floor(roll() * 20) + 1;
    const lucky = (result) => {
      const streak = Math.min(MAX_DICE_STREAK, streak0 + 1);
      return { face, result, streak, mult: r2(Math.min(diceCap, Math.pow(1.15, streak))) };
    };
    if (face !== 20) return lucky("lucky");
    if (paladin) return lucky("deflected");
    if (diceAwake && roll() < (diceAwake.exclusiveSpec.diceDodge || 0)) return { face, result: "dodged", streak: streak0, mult: 1 };
    if (active.some((s) => s.exclusiveSpec?.diceShield === "void")) return { face, result: "void", streak: 0, mult: 1 };
    if (active.some((s) => s.exclusiveSpec?.diceShield === "half")) return { face, result: "half", streak: 0, mult: 1 };
    return { face, result: "zero", streak: 0, mult: 1 };
  };
  const DICE_NOTE = { lucky: "大吉", deflected: "大凶反转", dodged: "大凶 · 闪过", void: "大凶 · 信念护住", half: "大凶 · 软垫缓冲", zero: "大凶", preview: "大吉" };

  const perCount = (by, i) => (by === "adjacent" ? (i > 0 ? 1 : 0) + (i < n - 1 ? 1 : 0) : Number(ctx[by] || 0));
  const condOk = (cond, i) => {
    const nb = [active[i - 1], active[i + 1]].filter(Boolean);
    if (cond === "first") return i === 0;
    if (cond === "last") return i === n - 1;
    if (cond === "edge") return i === 0 || i === n - 1;
    if (cond === "waterAdj") return nb.some((s) => WATER_CARDS.has(s.cardId));
    if (cond === "adjFuel") return nb.some((s) => s.cardId === FUEL_CARD_ID);
    return false;
  };

  const applyExclusive = (d, ex, i, t, noteList) => {
    ops(d, ex);
    if (ex.when && condOk(ex.when.if, i)) ops(d, ex.when);
    if (ex.per) {
      let c = perCount(ex.per.by, i);
      if (ex.per.max) c = Math.min(c, ex.per.max);
      if (c > 0) {
        if (ex.per.xmult) mulMult(d, Math.pow(ex.per.xmult, c));
        else ops(d, { base: (ex.per.base || 0) * c, mult: (ex.per.mult || 0) * c });
      }
    }
    if (ex.wallet) {
      const v = Math.min(ex.wallet.max, Math.floor(Math.max(0, Number(walletCoins) || 0) / ex.wallet.per));
      if (v > 0) addBase(d, v);
    }
    if (ex.lastHarvestPct) {
      const reference = isV6 ? Math.min(Number(stats.lastHarvest) || 0, vaultPrincipal) : Number(stats.lastHarvest) || 0;
      const v = Math.round((reference * ex.lastHarvestPct) / 100);
      if (v > 0) addBase(d, v);
    }
    if (ex.mimicBest && bestCardBase > 0) {
      addBase(d, bestCardBase);
      noteList.push(`模仿 +${fmtNum(r2(bestCardBase))}`);
    }
    if (ex.balance) {
      if (mult < ex.balance.below) addMult(d, ex.balance.mult);
      else addBase(d, ex.balance.base);
    }
    if (ex.random) {
      if (previewOnly) {
        const total = ex.random.reduce((s, r) => s + r.w, 0) || 1;
        for (const r of ex.random) ops(d, r, r.w / total);
      } else {
        const pick = pickWeighted(ex.random, roll());
        ops(d, pick);
        if (pick.spell) {
          const spells = spellIdsOf(catalogById);
          if (spells.length) bonusDraws.push({ id: spells[Math.floor(roll() * spells.length)], variant: "normal", from: active[i].cardId });
        }
        noteList.push(pick.label);
      }
    }
    if (ex.dice) {
      if (!dice) dice = rollDice();
      if (dice.mult > 1) mulMult(d, dice.mult);
      noteList.push(dice.result === "lucky" || dice.result === "deflected" || dice.result === "preview"
        ? `${DICE_NOTE[dice.result]} ${dice.streak} 连 ×${fmtNum(dice.mult)}`
        : DICE_NOTE[dice.result]);
    }
    if (ex.revenge && t === 0 && revengeReady) {
      mulMult(d, ex.revenge);
      if (!previewOnly) revengeConsumed = true;
      noteList.push("复仇爆发");
    }
    if (ex.cascade) {
      const k = Math.floor(cardSteps / ex.cascade.every);
      if (k > 0) mulMult(d, Math.min(ex.cascade.max, 1 + ex.cascade.step * k));
    }
  };

  const applyAffixes = (d, affixes, stacks) => {
    for (const a of affixes) {
      if (a.id === "gilt") addBase(d, a.value);
      else if (a.id === "radiance") mulMult(d, a.value);
      else if (a.id === "crystal") mulMult(d, a.value.x);
      else if (a.id === "quest" && stacks > 0) {
        addBase(d, stacks * a.value);
        const tiers = Math.floor(stacks / 8);
        if (tiers > 0) mulMult(d, Math.pow(1.15, tiers));
      }
    }
  };

  // --- 2. Cards left → right ---
  for (let i = 0; i < n; i += 1) {
    const slot = active[i];
    if (consumed[i]) {
      step(slot, "consumed", D(), "被吞噬");
      continue;
    }
    const { spec: ex, from } = eff[i];
    for (let t = 0; t < triggers[i]; t += 1) {
      const d = D();
      const noteList = [];
      if (from && t === 0) noteList.push(`复制 ${from.card?.name || from.cardId}`);
      applyExclusive(d, ex, i, t, noteList);
      applyAffixes(d, (slot.activeAffixes || []).filter((a) => HARVEST_AFFIXES.has(a.id)), slot.questStacks || 0);
      if (ex.mirror) {
        const target = side(i, dirOf(ex.mirror, i));
        const borrowed = (target?.activeAffixes || []).filter((a) => HARVEST_AFFIXES.has(a.id))
          .map((a) => (ex.mirrorBoost ? { ...describeUniversalAffix({ id: a.id, rank: upgradeAffixRank(a.rank, ex.mirrorBoost) }) } : a));
        if (borrowed.length > 0) {
          applyAffixes(d, borrowed, target.questStacks || 0);
          noteList.push("借用词条");
        }
      }
      const hasDelta = Math.abs(d.base) > 1e-6 || Math.abs(d.mult) > 1e-6 || Math.abs(d.xmult - 1) > 1e-6;
      if (!hasDelta && noteList.length === 0) continue;
      const source = t > 0 ? "retrigger" : from ? "copy" : ex.dice ? "dice" : "card";
      step(slot, source, d, noteList.length ? noteList.join(" · ") : slot.exclusiveAffix?.name || "结算", ex.dice && dice ? { dice: { ...dice } } : {});
      if (d.base > bestCardBase) bestCardBase = d.base;
      cardSteps += 1;
    }
  }

  // --- 3. Crystal shatter (decided after the cards) ---
  const shattered = [];
  let crystalBurst = 0;
  if (!previewOnly) {
    const safeAll = active.some((s) => s.exclusiveSpec?.glassSafe);
    const safeFirst = active.some((s) => s.exclusiveSpec?.firstSafe);
    active.forEach((s, i) => {
      for (const aff of s.activeAffixes || []) {
        if (aff.id !== "crystal") continue;
        if (safeAll || (safeFirst && i === 0)) continue;
        if (roll() < 1 / aff.value.odds) {
          shattered.push({ cardId: s.cardId, affixId: "crystal", rank: aff.baseRank || aff.rank, burst: aff.value.burst });
          crystalBurst += aff.value.burst;
          step(s, "crystal", D(), `晶脆碎裂 +${aff.value.burst}`, { burst: aff.value.burst, coinDelta: aff.value.burst });
        }
      }
    });
  }

  // --- 4. Total ---
  const finalBase = Math.max(0, base);
  const finalMult = Math.max(0, mult);
  let totalCoins = Math.round(finalBase * finalMult) + crystalBurst;
  let zeroed = false;
  let halved = false;
  if (dice && !previewOnly) {
    if (dice.result === "zero") { totalCoins = 0; zeroed = true; }
    if (dice.result === "half") { totalCoins = Math.round(totalCoins / 2); halved = true; }
  }
  if (dice && previewOnly) {
    // 19/20 lucky; the 1/20 大凶 branch scales by the best shield present.
    const diceTriggers = active.reduce((k, s, i) => k + (eff[i].spec.dice ? triggers[i] : 0), 0);
    const undone = Math.pow(dice.mult, Math.max(1, diceTriggers));
    const bad = paladin ? 1
      : active.some((s) => s.exclusiveSpec?.diceShield === "void") ? 1 / undone
        : active.some((s) => s.exclusiveSpec?.diceShield === "half") ? 0.5 / undone : 0;
    totalCoins = Math.round(totalCoins * (0.95 + 0.05 * bad));
  }
  const harvestCap = Math.round(vaultPrincipal * MAX_V6_HARVEST_RETURN);
  const capped = isV6 && totalCoins > harvestCap;
  if (capped) {
    totalCoins = harvestCap;
    notes.push(`开库收益已达金库本金的 ${MAX_V6_HARVEST_RETURN} 倍上限`);
  }
  if (dice && !previewOnly) notes.push(DICE_NOTE[dice.result]);
  if (revengeConsumed) notes.push("复仇商店爆发");
  if (shattered.length) notes.push(`晶脆碎裂 ×${shattered.length}`);

  // --- 5. Persistent consequences (described, applied by applyHarvestToBookState) ---
  const quest = {};
  const expDelta = {};
  let nextDeck = null;
  let roamSeen = null;
  const freePacksGranted = {};
  if (!previewOnly) {
    for (const s of active) if ((s.activeAffixes || []).some((a) => a.id === "quest")) quest[s.cardId] = 1;

    const mods = isV6 ? null : expModsFor(active);
    const claimOf = (id) => (vaultClaims || []).find((c) => c.cardId === id);
    const seen = Array.isArray(state.roam?.seen) ? state.roam.seen : [];
    // Only legacy saves use harvest counters (including coins) as EXP.
    const harvestGrowthSlots = isV6 ? [] : active;
    harvestGrowthSlots.forEach((s, i) => {
      const def = GROWTH_BASE[s.cardId];
      if (!def) return;
      let gain = 0;
      for (const track of def.tracks) {
        let ev = 0;
        if (track === "harvestClaim") ev = s.cardId === "046" ? ((claimOf("046")?.amount || 0) > 0 ? 1 : 0) : 1;
        else if (track === "harvestTrigger") ev = s.cardId === "037" ? totalRetriggers : s.cardId === "003" ? given[i] : triggers[i];
        else if (track === "firstSlotHarvest") ev = i === 0 ? 1 : 0;
        else if (track === "harvestCoins") ev = totalCoins;
        else if (track === "roam") ev = seen.includes(i) ? 0 : 1;
        else if (track === "agedWine") ev = (claimOf("006")?.units || 0) >= 4 ? 1 : 0;
        else if (track === "deepPond") ev = (claimOf("008")?.units || 0) >= 3 ? 1 : 0;
        else if (track === "diceRoll") ev = dice ? 1 : 0;
        else if (track === "deflect") ev = dice?.result === "deflected" ? 1 : 0;
        else if (track === "shatter") ev = shattered.length;
        gain += expAmount(s.cardId, track, ev, mods);
      }
      if (gain > 0) expDelta[s.cardId] = gain;
    });

    const roamer = active.findIndex((s) => s.exclusiveSpec?.wander === "random" && GROWTH_BASE[s.cardId]?.track === "roam");
    if (roamer >= 0) {
      const next = seen.includes(roamer) ? [...seen] : [...seen, roamer];
      roamSeen = next.length >= n ? [roamer] : next;
    }

    for (const c of vaultClaims || []) if (c.freePack) freePacksGranted[c.freePack] = (freePacksGranted[c.freePack] || 0) + 1;
    if (Object.keys(freePacksGranted).length) notes.push("满树摇落：赠卡包券");

    // Wanderers rearrange the deck after the harvest
    const order = (state.deck || []).map(String);
    let moved = false;
    for (const s of active) {
      const w = s.exclusiveSpec?.wander;
      if (!w) continue;
      const at = order.indexOf(s.cardId);
      if (at < 0) continue;
      if (w === "swapRight" && at < order.length - 1) {
        [order[at], order[at + 1]] = [order[at + 1], order[at]];
        moved = true;
      } else if (w === "swapLeft" && at > 0) {
        [order[at], order[at - 1]] = [order[at - 1], order[at]];
        moved = true;
      } else if (w === "random" && order.length > 1) {
        order.splice(at, 1);
        let target = Math.floor(roll() * (order.length + 1));
        if (target === at) target = (target + 1) % (order.length + 1);
        order.splice(target, 0, s.cardId);
        moved = true;
      }
    }
    if (moved) nextDeck = order;
  }

  const nextDiceStreak = dice && !previewOnly ? dice.streak : streak0;
  return {
    base: r2(capped ? vaultPrincipal : finalBase),
    multiplier: r2(capped ? totalCoins / Math.max(1, vaultPrincipal) : finalMult),
    crystalBurst,
    totalCoins: Math.max(0, totalCoins),
    steps,
    shattered,
    quest,
    expDelta,
    nextDeck,
    freePacksGranted,
    notes,
    diceOutcome: dice ? { ...dice, isLucky: dice.result === "lucky" || dice.result === "deflected", deflected: dice.result === "deflected" } : null,
    nextDiceStreak,
    bonusDraws,
    revengeConsumed,
    roamSeen,
    zeroed,
    halved,
  };
}

/** Applies a harvest's persistent consequences in place. Returns the level-ups. */
export function applyHarvestToBookState(bookState, harvest) {
  const state = ensureShape(bookState);
  if (!harvest) return [];
  const levelUps = [];
  for (const [cid, k] of Object.entries(harvest.quest || {})) {
    state.affixStacks[cid] = Math.min(999, (Number(state.affixStacks[cid]) || 0) + k);
  }
  for (const [cid, d] of Object.entries(harvest.expDelta || {})) {
    const info = addExp(state, cid, d);
    if (info.leveledUp) levelUps.push({ cardId: cid, level: info.level, badge: levelBadge(cid, info.level) });
  }
  if (harvest.revengeConsumed) consumeRevenge(state);
  for (const { cardId, affixId, rank } of harvest.shattered || []) {
    const entry = state.cardAffixes[cardId];
    if (entry) {
      entry.unlocked = (entry.unlocked || []).filter((a) => a.id !== affixId);
      entry.equipped = (entry.equipped || []).filter((id) => id !== affixId);
    }
    state.shatteredLog = [...state.shatteredLog, { cardId, affixId, rank }].slice(-SHATTER_LOG_SIZE);
  }
  if (Array.isArray(harvest.nextDeck) && harvest.nextDeck.length === state.deck.length) state.deck = harvest.nextDeck.map(String);
  const actualFreePacksGranted = {};
  for (const [pid, count] of Object.entries(harvest.freePacksGranted || {})) {
    const added = addPackVouchers(state.freePacks, pid, count);
    if (added > 0) actualFreePacksGranted[pid] = added;
  }
  harvest.freePacksGranted = actualFreePacksGranted;
  if (Array.isArray(harvest.notes) && !Object.keys(actualFreePacksGranted).length) {
    harvest.notes = harvest.notes.filter(note => note !== "满树摇落：赠卡包券");
  }
  if (harvest.nextDiceStreak != null) state.diceStreak = clampInt(harvest.nextDiceStreak, 0, MAX_DICE_STREAK);
  if (Array.isArray(harvest.roamSeen)) state.roam = { seen: harvest.roamSeen };
  const total = Math.max(0, Number(harvest.totalCoins) || 0);
  state.stats.harvests += 1;
  state.stats.harvestCoinsTotal += total;
  state.stats.bestHarvest = Math.max(state.stats.bestHarvest, harvest.singleCoins ?? total);
  state.stats.lastHarvest = total;
  if (state.tutorial.step !== "done") {
    state.tutorial = {
      step: "done",
      stage: "pack1_voucher",
    };
  }
  return levelUps;
}

/**
 * High-level harvest for the API (contract §5.5b): claims every ready active
 * vault, resolves Book!, mutates bookState. harvest = null when nothing is ready.
 */
export function performHarvest({
  bookState,
  pipeline,
  ownedCardIds = new Set(),
  altCardIds = new Set(),
  catalogById = new Map(),
  walletCoins = 0,
  now = Date.now(),
  random = Math.random,
  excludeCardIds = new Set(),
} = {}) {
  const state = ensureShape(bookState);
  const layout = layoutFor(state, { ownedCardIds, altCardIds, catalogById, now });
  rebaseVaults(state, { slots: layout.slots, now });
  const active = activeOf(layout.slots);
  const excluded = excludeCardIds instanceof Set
    ? excludeCardIds
    : new Set(Array.isArray(excludeCardIds) ? excludeCardIds.map(String) : []);
  const claims = [];
  for (const s of active) {
    if (excluded.has(String(s.cardId))) continue;
    if (!VAULT_DEFS[s.cardId]) continue;
    const rt = vaultRuntime(state, s.cardId, active, now);
    if (rt.amount <= 0) continue;
    const claim = { cardId: s.cardId, name: rt.def.name, kind: rt.def.kind, amount: rt.amount, units: rt.units, maxUnits: rt.params.maxUnits };
    if (rt.def.kind === "tree" && rt.units >= rt.params.maxUnits && rt.def.fullBonusPack) claim.freePack = rt.def.fullBonusPack;
    claims.push(claim);
  }
  if (claims.length === 0) return { harvest: null, coins: 0 };

  const result = simulateVaultHarvest({
    bookState: state,
    slots: layout.slots,
    capacity: layout.capacity,
    vaultClaims: claims,
    ownedCardIds,
    catalogById,
    walletCoins,
    random,
  });
  if (Number(state.schemaVersion) >= 6) {
    const timed = claims.filter((claim) => claim.kind !== "pile");
    const refunds = claims.filter((claim) => claim.kind === "pile").reduce((sum, c) => sum + c.amount, 0);
    const production = result.totalCoins - refunds;
    if (refunds) result.totalCoins = production + payReturn(state, refunds);
    result.singleCoins = timed.length <= 1 ? production : Math.min(production, Math.max(...timed.map(c => c.amount)));
  }
  if (pipeline) {
    for (const { cardId, kind } of claims) {
      if (kind === "pile") continue;
      const entry = state.widgets?.[cardId];
      if (!entry) continue;
      entry.charges = 0;
      entry.accrualAt = now;
      if (cardId === "008") entry.custom = { ...entry.custom, fishCount: 2 };
    }
  }
  for (const claim of claims) resetVaultAfterClaim(state, claim, now);
  const levelUps = applyHarvestToBookState(state, result);
  reanchorVaults(state, activeOf(layoutFor(state, { ownedCardIds, altCardIds, catalogById, now })), now);

  const harvest = {
    id: `harvest-${Number(now)}-${state.stats.harvests}`,
    vaults: claims.map(({ cardId, name, amount }) => ({ cardId, name, amount })),
    base: result.base,
    multiplier: result.multiplier,
    crystalBurst: result.crystalBurst,
    totalCoins: result.totalCoins,
    steps: result.steps,
    shattered: result.shattered,
    freePacksGranted: result.freePacksGranted,
    deckOrder: layout.slots.map((s) => s.cardId),
    nextDeck: result.nextDeck,
    notes: result.notes,
    diceOutcome: result.diceOutcome,
    bonusDraws: result.bonusDraws,
    levelUps,
    expDelta: result.expDelta,
  };
  return { harvest, coins: result.totalCoins };
}

/* ---------- Pack-open hooks (contract §5.5) ---------- */

function analyzePackDraws(draws, ownedBefore, catalogById) {
  const before = toSet(ownedBefore);
  const seen = new Set();
  const out = { total: 0, dupCount: 0, newCount: 0, plainCount: 0, rareCount: 0, altCount: 0, allItems: true, newIds: [] };
  for (const draw of draws || []) {
    if (!draw || draw.bonusFrom) continue;
    const cid = String(draw.id);
    const meta = catalogById instanceof Map ? catalogById.get(cid) : null;
    const rank = String(meta?.rank || "").toUpperCase();
    const alt = draw.variant === "alt";
    out.total += 1;
    if (before.has(cid) || seen.has(cid)) out.dupCount += 1;
    else {
      out.newCount += 1;
      out.newIds.push(cid);
    }
    seen.add(cid);
    const rare = alt || rank === "SS" || rank === "S" || rank === "A";
    if (rare) out.rareCount += 1;
    else out.plainCount += 1;
    if (alt) out.altCount += 1;
    if (meta?.type !== "item") out.allItems = false;
  }
  if (out.total === 0) out.allItems = false;
  return out;
}

function regularHighCards(catalogById, severed = []) {
  if (!(catalogById instanceof Map)) return [];
  const cut = new Set(severed);
  return Array.from(catalogById.values())
    .filter((c) => c?.type === "slot" && ["A", "S", "SS"].includes(String(c.rank).toUpperCase()) && !RESERVED_CARD_IDS.has(String(c.id)) && !cut.has(String(c.id)))
    .sort((a, b) => String(a.id).localeCompare(String(b.id)));
}

/**
 * Book! reactions to one opened pack. Mutates `bookState` in place (vault
 * progress, exp, counters, freePacks, stats, tutorial). Pure otherwise.
 *  slots: resolveDeckSlots().slots (overflow is ignored)
 *  draws: [{ id, variant, rolledAffixes?, extra?, bonusFrom? }]
 * Returns { bookTriggers, instantCoins, instantEvents, freePacksGranted, bonusDraws }.
 * freePacksGranted is ALREADY added to bookState.freePacks; instantCoins is for the wallet.
 */
export function applyPackOpenToBook({
  bookState,
  slots = [],
  draws = [],
  ownedBefore = new Set(),
  altCardIds = new Set(),
  catalogById = new Map(),
  pack = null,
  chargeCost = 0,
  isPaid = false,
  isFreeVoucher = false,
  packWeight = undefined,
  random = Math.random,
  now = Date.now(),
} = {}) {
  const state = ensureShape(bookState);
  const active = activeOf(slots);
  const has = (id) => active.some((s) => s.cardId === id);
  const specOf = (id) => active.find((s) => s.cardId === id)?.exclusiveSpec || null;
  const roll = () => safeRandom(random);
  const rawPackId = typeof pack === "string" ? pack : pack?.id || "relic";
  const packId = echoVoucherId(rawPackId === "starter" ? "relic" : rawPackId);
  const effectiveWeight = Number.isFinite(Number(packWeight)) && Number(packWeight) > 0
    ? Math.floor(Number(packWeight))
    : packProgressMeta(pack || packId).packWeight;
  const chanceMult = Math.max(1, ...active.map((s) => s.exclusiveSpec?.chanceMult || 1));
  const a = analyzePackDraws(draws, ownedBefore, catalogById);
  const nameOf = (id) => (catalogById instanceof Map ? catalogById.get(id)?.name : null) || id;

  rebaseVaults(state, { slots: active, now });

  const triggers = new Map();
  const instantEvents = [];
  let instantCoins = 0;
  const freePacksGranted = {};
  const bonusDraws = [];
  // Apply voucher grants at the point they are produced so the response and
  // the inventory share the same capped delta. A full stack must not emit a
  // misleading free-pack event or trigger.
  const grant = (pid, k = 1) => {
    const added = addPackVouchers(state.freePacks, pid, k);
    if (added > 0) freePacksGranted[pid] = (freePacksGranted[pid] || 0) + added;
    return added;
  };
  const coins = (cardId, requested, label) => {
    const amount = payReturn(state, requested);
    instantCoins += amount;
    if (amount) instantEvents.push({ type: "coins", cardId, amount, label });
    return amount;
  };
  const trig = (cardId, kind, patch) => {
    const prev = triggers.get(cardId);
    const rank = { instant: 1, exp: 2, vault: 3 };
    if (!prev) {
      triggers.set(cardId, {
        cardId, cardName: nameOf(cardId), kind, deltaText: patch.deltaText || "",
        progress: patch.progress || null, leveledUp: Boolean(patch.leveledUp), newLevel: patch.newLevel ?? null, badge: patch.badge || null,
      });
      return;
    }
    // The strongest kind (vault > exp > instant) leads the text and owns the progress bar.
    const leads = rank[kind] > rank[prev.kind];
    if (patch.deltaText) {
      prev.deltaText = !prev.deltaText ? patch.deltaText : leads ? `${patch.deltaText} · ${prev.deltaText}` : `${prev.deltaText} · ${patch.deltaText}`;
    }
    if (leads) {
      prev.kind = kind;
      if (patch.progress) prev.progress = patch.progress;
    } else if (!prev.progress && patch.progress) prev.progress = patch.progress;
    if (patch.leveledUp) {
      prev.leveledUp = true;
      prev.newLevel = patch.newLevel;
    }
    if (patch.badge && (patch.leveledUp || !prev.badge)) prev.badge = patch.badge;
  };
  const expProgress = (view) => ({
    value: view.exp,
    max: view.nextExp ?? view.exp,
    text: view.nextExp == null ? "满级" : `${view.exp}/${view.nextExp}`,
  });

  // --- 1. Legacy v4 growth exp & 007 births (v6 uses copy-based cardExp & 6h sanctuary 007) ---
  const isV6State = Number(state.schemaVersion || 0) >= 6;
  const mods = expModsFor(active);
  const PACK_TRACKS = {
    dupPull: a.dupCount,
    packOpened: a.total > 0 ? 1 : 0,
    plainPull: a.plainCount,
    rarePull: a.rareCount,
    altPull: a.altCount,
    newCard: a.newCount,
    grudge: a.total > 0 && a.newCount === 0 ? 1 : 0,
    taxed: isPaid && chargeCost > 0 ? 1 : 0,
  };
  const severedBase = has("014") ? state.severed : [];
  if (!isV6State) {
    for (const s of active) {
      const def = GROWTH_BASE[s.cardId];
      if (!def) continue;
      let gain = 0;
      for (const track of def.tracks) gain += expAmount(s.cardId, track, PACK_TRACKS[track] || 0, mods);
      if (gain <= 0) continue;
      const info = addExp(state, s.cardId, gain);
      trig(s.cardId, "exp", {
        deltaText: `${def.label} +${info.delta}`,
        progress: expProgress(info.view),
        leveledUp: info.leveledUp,
        newLevel: info.leveledUp ? info.level : null,
        badge: info.leveledUp ? levelBadge(s.cardId, info.level) : null,
      });
      // 007 · every full 10 exp gives birth to a regular high-rank card with 2 affixes
      if (s.exclusiveSpec?.births) {
        const births = Math.floor(info.after / s.exclusiveSpec.births) - Math.floor(info.before / s.exclusiveSpec.births);
        const pool = regularHighCards(catalogById, severedBase);
        for (let b = 0; b < births && pool.length > 0; b += 1) {
          const card = pool[Math.floor(roll() * pool.length)];
          bonusDraws.push({ id: String(card.id), variant: "normal", from: s.cardId, rolledAffixes: rollAffixesForPull(card, "normal", random, { table: "fullArt" }) });
          instantEvents.push({ type: "card", cardId: s.cardId, label: `${nameOf(s.cardId)} · 诞下 ${card.name}` });
          trig(s.cardId, "exp", { badge: "诞生新卡！" });
        }
      }
    }
  }

  // --- 2. Vault progress (active vaults only) ---
  const vaultText = (rt) => ({ value: rt.amount, max: rt.params.maxAmount, text: rt.def.kind === "pond" || rt.def.kind === "wine" ? `底金 ${rt.amount}` : `${rt.amount}/${rt.params.maxAmount}` });
  for (const s of active) {
    const def = VAULT_DEFS[s.cardId];
    if (!def || a.total === 0 || isV6State) continue;
    const id = s.cardId;
    if (def.kind === "pond" || def.kind === "wine" || def.kind === "tree") {
      const step = def.kind === "tree" ? 1 / def.packsPerUnit : def.packStep;
      const { before, after } = advanceVault(state, id, active, step, now);
      state.vaults[id].packs += 1;
      if (after.raw <= before.raw + 1e-9) continue;
      const deltaText = def.kind === "pond" ? `池鱼第 ${after.units} 轮`
        : def.kind === "wine" ? `陈酿第 ${after.units} 天`
          : after.units > before.units ? `金果 +${after.units - before.units}` : "金果生长中";
      trig(id, "vault", { deltaText, progress: def.kind === "tree" ? { value: after.units, max: after.params.maxUnits, text: `${after.units}/${after.params.maxUnits} 颗` } : vaultText(after) });
    } else if (id === "098" && a.dupCount > 0) {
      const rt = vaultRuntime(state, id, active, now);
      const add = byLevel(def.onDupByLevel, rt.level) * a.dupCount;
      const st = normalizeVaultState(state.vaults[id]);
      const stored = Math.min(rt.params.maxAmount, st.stored + add);
      state.vaults[id] = { ...st, stored, packs: st.packs + 1 };
      trig(id, "vault", { deltaText: `银盆 +${stored - st.stored}`, progress: { value: stored, max: rt.params.maxAmount, text: `${stored}/${rt.params.maxAmount}` } });
    } else if (id === "089" && isPaid && chargeCost > 0) {
      const rt = vaultRuntime(state, id, active, now);
      const tax = Math.round((Number(chargeCost) * def.taxPct) / 100);
      const st = normalizeVaultState(state.vaults[id]);
      const stored = Math.min(rt.params.maxAmount, st.stored + tax);
      state.vaults[id] = { ...st, stored, packs: st.packs + 1 };
      trig(id, "vault", { deltaText: `国库 +${stored - st.stored}`, progress: { value: stored, max: rt.params.maxAmount, text: `${stored}/${rt.params.maxAmount}` } });
    }
  }
  // 012 · each new card advances every active unit vault by one round
  const dict = specOf("012");
  if (!isV6State && dict?.newCardVault && a.newCount > 0) {
    let advanced = 0;
    for (const s of active) {
      if (!VAULT_DEFS[s.cardId] || !TIMED_VAULT_KINDS.has(VAULT_DEFS[s.cardId].kind)) continue;
      const { before, after } = advanceVault(state, s.cardId, active, dict.newCardVault * a.newCount, now);
      if (after.raw > before.raw + 1e-9) advanced += 1;
    }
    if (advanced > 0) trig("012", "instant", { deltaText: `金库推进 ${a.newCount} 轮`, progress: { value: advanced, max: advanced, text: `${advanced} 座金库` } });
  }

  // --- 3. Universal affixes on packs: 连封 / 彩印 (叠张 already happened while drawing) ---
  for (const s of active) {
    for (const aff of s.activeAffixes || []) {
      if (aff.id === "encore" && !isFreeVoucher) {
        const r = roll() * 100;
        const fa = Math.min(100, aff.value.fullArt * chanceMult);
        const pct = Math.min(100, aff.value.pct * chanceMult);
        if (r < fa) {
          if (grant("full_art") > 0) {
            instantEvents.push({ type: "free_pack", cardId: s.cardId, packId: "full_art", label: "连封 · 全幅包券" });
            trig(s.cardId, "instant", { deltaText: "连封 · 全幅包券" });
          }
        } else if (r < pct) {
          if (grant(packId) > 0) {
            instantEvents.push({ type: "free_pack", cardId: s.cardId, packId, label: `连封 · ${packName(packId)}券` });
            trig(s.cardId, "instant", { deltaText: "连封 · 赠券" });
          }
        }
      } else if (aff.id === "foil" && aff.value.voucher && (!isV6State || isPaid)) {
        for (let k = 0; k < a.altCount; k += 1) {
          if (roll() * 100 < Math.min(100, aff.value.voucherPct * chanceMult)) {
            if (grant(aff.value.voucher) > 0) {
              instantEvents.push({ type: "free_pack", cardId: s.cardId, packId: aff.value.voucher, label: `彩印 · ${packName(aff.value.voucher)}券` });
              trig(s.cardId, "instant", { deltaText: `彩印 · ${packName(aff.value.voucher)}券` });
            }
          }
        }
      }
    }
    const ex = s.exclusiveSpec || {};
    if (!isV6State && ex.encore && !isFreeVoucher && roll() * 100 < Math.min(100, ex.encore * chanceMult)) {
      if (grant(packId) > 0) {
        instantEvents.push({ type: "free_pack", cardId: s.cardId, packId, label: `${nameOf(s.cardId)} · ${packName(packId)}券` });
        trig(s.cardId, "instant", { deltaText: rawPackId === packId ? "赠同款券" : "赠全幅包券" });
      }
    }
  }

  // --- 4. Exclusive pack effects of active cards ---
  for (const s of active) {
    const ex = s.exclusiveSpec || {};
    const id = s.cardId;
    if (!isV6State && ex.rareEvery && !isFreeVoucher) {
      state.counters[id] = (Number(state.counters[id]) || 0) + effectiveWeight;
      if (state.counters[id] >= ex.rareEvery) {
        const procs = Math.floor(state.counters[id] / ex.rareEvery);
        state.counters[id] %= ex.rareEvery;
        const granted = grant("rare", procs);
        if (granted > 0) {
          instantEvents.push({ type: "free_pack", cardId: id, packId: "rare", label: `${nameOf(id)} · 稀有包券` });
          trig(id, "instant", { deltaText: `稀有包券 +${granted}`, badge: "艺术家的馈赠" });
        }
      } else {
        trig(id, "instant", { deltaText: `灵感 +${effectiveWeight}`, progress: { value: state.counters[id], max: ex.rareEvery, text: `${state.counters[id]}/${ex.rareEvery}` } });
      }
    }
    if (ex.altVoucher && a.altCount > 0 && !isV6State) {
      for (let k = 0; k < a.altCount; k += 1) {
        const full = roll() * 100 < (ex.fullArtPct || 0);
        const pid = full ? "full_art" : "rare";
        if (grant(pid) > 0) {
          instantEvents.push({ type: "free_pack", cardId: id, packId: pid, label: `${nameOf(id)} · ${packName(pid)}券` });
          trig(id, "instant", { deltaText: `${packName(pid)}券 +1` });
        }
      }
    }
    if (!isV6State && ex.repairEvery && !isFreeVoucher) {
      state.counters[id] = Math.min(ex.repairEvery, (Number(state.counters[id]) || 0) + effectiveWeight);
      if (state.counters[id] >= ex.repairEvery && state.shatteredLog.length > 0) {
        const fixed = repairShattered(state, { altCardIds });
        if (fixed) {
          state.counters[id] = 0;
          trig(id, "instant", { deltaText: `修复 ${nameOf(fixed.cardId)}`, badge: "晶脆修复！" });
        }
      }
    }
    const pearlSpec = ex.pearl || (id === "035" && s.mimicCardId === "052" ? EXCLUSIVE_CARD_EFFECTS["052"]?.pearl : null);
    if (pearlSpec && isPaid && chargeCost > 0) {
      state.counters[id] = (Number(state.counters[id]) || 0) + chargeCost;
      if (state.counters[id] >= pearlSpec.every) {
        const procs = Math.floor(state.counters[id] / pearlSpec.every);
        state.counters[id] %= pearlSpec.every;
        const effectiveMult = Math.max(0.25, Number(s.effectiveMult) || 1);
        const isV6PearlSource = isV6State && (id === "052" || (id === "035" && s.mimicCardId === "052"));
        const basePearlCoins = isV6PearlSource
          ? resolveCardLevelValue("052", s.behaviorLevel, pearlSpec.coins)
          : pearlSpec.coins;
        const payoutPerProc = Math.round(basePearlCoins * effectiveMult);
        const payout = payoutPerProc * procs;
        const paid = coins(id, payout, `${nameOf(id)} · 珍珠金币`);
        trig(id, "instant", { deltaText: paid ? `珍珠 +${paid}` : "本轮返奖已领完" });
      } else {
        trig(id, "instant", { deltaText: "珍珠孕育中", progress: { value: state.counters[id], max: pearlSpec.every, text: `${state.counters[id]}/${pearlSpec.every}` } });
      }
    }
    if (!isV6State && ex.consolation && !isFreeVoucher && a.allItems) {
      // Cap consolation strictly below paid pack cost (40% rebate max) so cheap packs can never turn an infinite profit.
      const refund = chargeCost > 0
        ? Math.min(ex.consolation, Math.max(2, Math.floor(chargeCost * 0.4)))
        : ex.consolation;
      const paid = coins(id, refund, `${nameOf(id)} · 安慰金币`);
      trig(id, "instant", { deltaText: paid ? `安慰 +${paid}` : "本轮返奖已领完" });
    }
  }

  // --- 5. 018 streak bookkeeping (paid opens only; always tracked) ---
  if (isPaid && rawPackId !== "starter") {
    state.lastPack = state.lastPack.id === rawPackId
      ? { id: rawPackId, streak: Math.min(99, (Number(state.lastPack.streak) || 0) + 1) }
      : { id: rawPackId, streak: 1 };
  }

  // --- 6. On-pull instant effects (no Book! needed) ---
  const spells = spellIdsOf(catalogById);
  for (const draw of draws || []) {
    if (!draw || draw.bonusFrom) continue;
    const cid = String(draw.id);
    const inst = EXCLUSIVE_CARD_EFFECTS[cid]?.instant;
    if (!inst) continue;
    if (inst.coins) coins(cid, inst.coins, `${nameOf(cid)} · 立得金币`);
    if (!isV6State && inst.voucher) {
      if (grant(inst.voucher) > 0) {
        instantEvents.push({ type: "free_pack", cardId: cid, packId: inst.voucher, label: `${nameOf(cid)} · ${packName(inst.voucher)}券` });
      }
    }
    if (inst.spells && spells.length > 0) {
      for (let k = 0; k < inst.spells; k += 1) {
        const sid = spells[Math.floor(roll() * spells.length)];
        bonusDraws.push({ id: sid, variant: "normal", from: cid });
        instantEvents.push({ type: "spell", cardId: cid, label: `${nameOf(cid)} · ${nameOf(sid)}` });
      }
    }
  }

  // --- 7. Bookkeeping ---
  state.stats.newCards += a.newCount;
  state.settledPacks += 1;
  if (state.tutorial.step === "open" && a.total > 0) {
    state.tutorial = { step: "place" };
  }

  const order = active.map((s) => s.cardId);
  const bookTriggers = [...triggers.values()]
    .filter((t) => t.deltaText || t.badge || t.leveledUp || t.progress)
    .sort((x, y) => order.indexOf(x.cardId) - order.indexOf(y.cardId));
  return { bookTriggers, instantCoins, instantEvents, freePacksGranted, bonusDraws };
}

/** API wrapper (contract §5.5b): resolves the layout, rebases vaults, applies the pack. Mutates bookState. */
export function performPackOpenBookEffects({
  bookState,
  draws = [],
  ownedBefore = new Set(),
  ownedCardIds = new Set(),
  altCardIds = new Set(),
  catalogById = new Map(),
  pack = null,
  chargeCost = 0,
  isPaid = false,
  isFreeVoucher = false,
  packWeight = undefined,
  random = Math.random,
  now = Date.now(),
} = {}) {
  const state = ensureShape(bookState);
  // The Book! that "saw" this pack is the one laid out before its cards arrived.
  const layout = layoutFor(state, { ownedCardIds: toSet(ownedBefore).size > 0 ? ownedBefore : ownedCardIds, altCardIds, catalogById, now });
  return applyPackOpenToBook({ bookState: state, slots: layout.slots, draws, ownedBefore, altCardIds, catalogById, pack, chargeCost, isPaid, isFreeVoucher, packWeight, random, now });
}

/** Restores the most recent shattered affix (036 回收屋 / 1034 净化). Returns the log entry or null. */
export function repairShattered(bookState, { altCardIds = new Set() } = {}) {
  const state = ensureShape(bookState);
  const entry = state.shatteredLog.pop();
  if (!entry) return null;
  const alts = toSet(altCardIds);
  // Without the variant set, keep up to two equipped; the next normalization trims normal cards.
  const hasAlt = alts.size > 0 ? alts.has(entry.cardId) : true;
  state.cardAffixes[entry.cardId] = mergeRolledAffixes(state.cardAffixes[entry.cardId], [{ id: entry.affixId, rank: entry.rank }], hasAlt).entry;
  return entry;
}

/* ---------- Adventure hooks (contract §7.5) ---------- */

const ADVENTURE_TRACKS = {
  battleWin: "battleWin",
  eventDone: "eventDone",
  moveSpell: "moveSpell",
  steal: "steal",
  block: "block",
  deflect: "deflect",
  robbed: "grudge",
  diceRoll: "diceRoll",
};

/**
 * Battle / event / spell outcomes feeding Book!: growth exp, quest stacks,
 * 089 win tax, stats. Mutates bookState; returns BookTrigger[].
 * kind ∈ battleWin|eventDone|moveSpell|steal|block|deflect|robbed|diceRoll|growthBonus
 */
export function onAdventureEvent(bookState, { slots = null, kind, amount = 1, growthExpBonusByCardId = {}, now = Date.now(), ownedCardIds, altCardIds, catalogById } = {}) {
  const state = ensureShape(bookState);
  const resolved = slots || layoutFor(state, { ownedCardIds, altCardIds, catalogById, now }).slots;
  const active = activeOf(resolved);
  const times = Math.max(0, Math.floor(Number(amount) || 0));
  const out = [];
  if (!times) return out;
  const isV6 = Number(state.schemaVersion) >= 6;
  const mods = isV6 ? null : expModsFor(active);
  const nameOf = (s) => s.card?.name || s.cardId;
  const push = (s, patch) => out.push({ cardId: s.cardId, cardName: nameOf(s), kind: "exp", progress: null, leveledUp: false, newLevel: null, badge: null, deltaText: "", ...patch });

  // Copy-based saves keep battle counters separate from permanent growth.
  if (isV6 && kind === "robbed" && active.some((s) => s.cardId === "055")) {
    state.widgets ??= {};
    const shop = state.widgets["055"] ??= { cardId: "055" };
    shop.custom ??= {};
    shop.custom.grudge = Math.min(5, (Number(shop.custom.grudge) || 0) + times);
  }
  if (isV6 && kind === "growthBonus") {
    for (const s of active) {
      const cid = s.cardId;
      const def = GROWTH_BASE[cid];
      if (!def || def.auto || def.coinExp || def.consumable) continue;
      const before = computeCardLevelById(cid, state.cardExp[cid] || 0);
      const gain = creditFixedExperience(state, cid, times, growthExpBonusByCardId[cid]);
      if (!gain) continue;
      const after = computeCardLevelById(cid, state.cardExp[cid]);
      push(s, {
        deltaText: `经验 +${gain}`,
        progress: { value: after.exp, max: after.nextExp ?? after.exp, text: after.maxed ? "满级" : `${after.exp}/${after.nextExp}` },
        leveledUp: after.level > before.level,
        newLevel: after.level > before.level ? after.level : null,
      });
    }
  }
  const growthSlots = isV6 ? [] : active;
  for (const s of growthSlots) {
    const def = GROWTH_BASE[s.cardId];
    if (!def || def.auto) continue;
    let gain = 0;
    if (kind === "growthBonus") {
      if (def.coinExp || def.consumable) continue;
      gain = expAmount(s.cardId, def.track, times, mods);
    } else if (def.tracks.includes(ADVENTURE_TRACKS[kind])) {
      gain = expAmount(s.cardId, ADVENTURE_TRACKS[kind], times, mods);
    }
    if (s.cardId === "089" && kind === "battleWin") gain += expAmount("089", "taxed", times, mods);
    if (gain <= 0) continue;
    const info = addExp(state, s.cardId, gain);
    push(s, {
      deltaText: `${def.label} +${info.delta}`,
      progress: { value: info.view.exp, max: info.view.nextExp ?? info.view.exp, text: info.view.nextExp == null ? "满级" : `${info.view.exp}/${info.view.nextExp}` },
      leveledUp: info.leveledUp,
      newLevel: info.leveledUp ? info.level : null,
      badge: info.leveledUp ? levelBadge(s.cardId, info.level) : null,
    });
  }

  if (kind === "battleWin" || kind === "eventDone") {
    for (const s of active) {
      if (!(s.activeAffixes || []).some((a) => a.id === "quest")) continue;
      state.affixStacks[s.cardId] = Math.min(999, (Number(state.affixStacks[s.cardId]) || 0) + times);
      push(s, { kind: "instant", deltaText: `历练 +${times}`, progress: { value: state.affixStacks[s.cardId], max: Math.ceil((state.affixStacks[s.cardId] + 1) / 8) * 8, text: `${state.affixStacks[s.cardId]} 层` } });
    }
  }
  if (kind === "battleWin") {
    state.stats.battlesWon += times;
    const tax = active.find((s) => s.cardId === "089");
    if (tax && !isV6) {
      const rt = vaultRuntime(state, "089", active, now);
      const st = normalizeVaultState(state.vaults["089"]);
      const stored = Math.min(rt.params.maxAmount, st.stored + VAULT_DEFS["089"].onWin * times);
      state.vaults["089"] = { ...st, stored };
      push(tax, { kind: "vault", deltaText: `国库 +${stored - st.stored}`, progress: { value: stored, max: rt.params.maxAmount, text: `${stored}/${rt.params.maxAmount}` } });
    }
  }
  if (kind === "eventDone") state.stats.eventsDone += times;
  return out;
}

function hasRevengeCharge(state) {
  if (Number(state.schemaVersion) >= 6) return Number(state.widgets?.["055"]?.custom?.grudge) >= 3;
  return Number(state.cardExp?.["055"]) >= GROWTH_BASE["055"].levels[1];
}

/** Only pre-v6 saves store spendable grudge in cardExp. */
export function consumeRevenge(bookState) {
  const state = ensureShape(bookState);
  if (!hasRevengeCharge(state)) return false;
  if (Number(state.schemaVersion) >= 6) {
    const grudge = Math.max(0, Math.floor(Number(state.widgets["055"]?.custom?.grudge) || 0));
    state.widgets["055"].custom.grudge = Math.max(0, grudge - 3);
  }
  else delete state.cardExp["055"];
  return true;
}

/* ---------- Deck changes & sever board ---------- */

/**
 * Applies an (already validated) deck change: vaults accrue under the old
 * layout up to `now`, then re-anchor / freeze under the new one; 022 tutorial
 * prime (+10 ready at once). Mutates bookState.
 */
export function applyDeckChange(bookState, nextDeck, { ownedCardIds = new Set(), altCardIds = new Set(), catalogById = new Map(), now = Date.now() } = {}) {
  const state = ensureShape(bookState);
  const had022 = state.deck.includes("022");
  rebaseVaults(state, { slots: layoutFor(state, { ownedCardIds, altCardIds, catalogById, now }).slots, now });
  state.deck = (Array.isArray(nextDeck) ? nextDeck : []).map(String).filter((id, i, arr) => id && arr.indexOf(id) === i).slice(0, MAX_BOOK_CARDS);
  const active = activeOf(layoutFor(state, { ownedCardIds, altCardIds, catalogById, now }).slots);
  reanchorVaults(state, active, now);
  let tutorialPrimed = false;
  const step = state.tutorial.step;
  if ((step === "place" || step === "open") && !had022 && active.some((s) => s.cardId === "022")) {
    const st = normalizeVaultState(state.vaults["022"]);
    state.vaults["022"] = { ...st, banked: Math.max(st.banked, 1), anchor: Number(now) };
    state.tutorial = { step: "harvest" };
    tutorialPrimed = true;
  }
  return { tutorialPrimed };
}

/**
 * Puts a regular card on / off the 014 sever board (in place).
 * Returns { ok, severed, reason? } — reason ∈ "inactive" | "full" | "not_regular".
 */
export function applySever(bookState, { cardId, on = true, slots = null, maxSlots = null, ownedCardIds, altCardIds, catalogById, now = Date.now() } = {}) {
  const state = ensureShape(bookState);
  const id = String(cardId || "");
  if (!on) {
    state.severed = state.severed.filter((x) => x !== id);
    return { ok: true, severed: [...state.severed] };
  }
  const isV6State = Number(state.schemaVersion) >= 6;
  const active = activeOf(slots || layoutFor(state, { ownedCardIds, altCardIds, catalogById, now }).slots);
  const shears = active.find((s) => s.exclusiveSpec?.sever || (isV6State && s.mimicCardId === "014"));
  if (!shears) return { ok: false, severed: [...state.severed], reason: "inactive" };
  const card = catalogById instanceof Map ? catalogById.get(id) : null;
  if (!id || RESERVED_CARD_IDS.has(id) || (catalogById instanceof Map && card?.type !== "slot")) {
    return { ok: false, severed: [...state.severed], reason: "not_regular" };
  }
  if (state.severed.includes(id)) return { ok: true, severed: [...state.severed] };
  let derivedLimit = shears.exclusiveSpec?.severSlots || 1;
  if (isV6State) {
    const behaviorLevels = active
      .filter((slot) => (slot.mimicCardId ?? slot.cardId) === "014")
      .map((slot) => Number(slot.behaviorLevel) || 1);
    const baseLevel = computeCardLevelById("014", state.cardExp["014"] || 0).level;
    const level = Math.max(baseLevel, ...behaviorLevels);
    derivedLimit = Math.round(resolveCardLevelValue("014", level, 2));
  }
  const limit = Number.isFinite(Number(maxSlots)) && Number(maxSlots) > 0
    ? Math.floor(Number(maxSlots))
    : derivedLimit;
  if (state.severed.length >= limit) return { ok: false, severed: [...state.severed], reason: "full" };
  state.severed = [...state.severed, id];
  return { ok: true, severed: [...state.severed] };
}

/* ---------- Book! evaluation (UI + server passives) ---------- */

const BATTLE_MOD_KEYS = Object.freeze([
  "shields", "reflectOnBlock", "wallToReflect", "seeIntent", "revealCards", "fleeBonus", "alwaysFlee", "dropLootOnFlee",
  "hideStart", "stealBonusCoins", "ignoreWall", "firstSpellFreeChance", "npcWontSteal", "counterOnSteal", "immuneTeleport",
  "rememberNpc", "doubleCast", "stealCount", "stealPriorityRare", "startStun", "firstRobImmune", "swapBest", "peekSpellAfter",
  "shieldBreak", "curseTransfer", "allies", "probe", "revengeReady", "questStacks",
]);

function emptyBattleMods() {
  return {
    shields: 0, reflectOnBlock: false, wallToReflect: false, seeIntent: false, revealCards: 0, fleeBonus: 0,
    alwaysFlee: false, dropLootOnFlee: false, hideStart: false, stealBonusCoins: 0, ignoreWall: false,
    firstSpellFreeChance: 0, npcWontSteal: false, counterOnSteal: false, immuneTeleport: false, rememberNpc: false,
    doubleCast: false, stealCount: 1, stealPriorityRare: false, startStun: false, firstRobImmune: false,
    swapBest: false, peekSpellAfter: false, shieldBreak: false, curseTransfer: false, allies: 0, probe: false,
    revengeReady: false, questStacks: 0,
  };
}

function computeBattleMods(active, state) {
  const m = emptyBattleMods();
  const creatures = active.filter((s) => CREATURE_CARDS.has(s.cardId)).length;
  active.forEach((s, i) => {
    const ex = s.exclusiveSpec || {};
    const b = ex.battle || {};
    for (const aff of s.activeAffixes || []) {
      if (aff.id === "ward") {
        m.shields += aff.value.shields;
        if (aff.value.reflect) m.reflectOnBlock = true;
      } else if (aff.id === "keen") {
        m.revealCards += aff.value.reveal;
        m.fleeBonus += aff.value.flee;
        if (aff.value.seeIntent) m.seeIntent = true;
      } else if (aff.id === "breaker") {
        m.stealBonusCoins += aff.value.coins;
        if (aff.value.ignoreWall) m.ignoreWall = true;
      } else if (aff.id === "quest") {
        m.questStacks += s.questStacks || 0;
      }
    }
    if (ex.autoBlock) m.shields += ex.autoBlock;
    if (b.alliesPer) m.allies = Math.min(3, Math.floor(creatures / b.alliesPer));
    if (b.doubleCast) {
      const nb = [active[i - 1], active[i + 1]].filter(Boolean);
      if (nb.some((x) => x.cardId === FUEL_CARD_ID)) m.doubleCast = true;
    }
    if (b.revealCards) m.revealCards += b.revealCards;
    if (b.firstSpellFreeChance) m.firstSpellFreeChance = Math.max(m.firstSpellFreeChance, b.firstSpellFreeChance);
    for (const key of ["wallToReflect", "seeIntent", "alwaysFlee", "dropLootOnFlee", "hideStart", "ignoreWall", "npcWontSteal",
      "counterOnSteal", "immuneTeleport", "rememberNpc", "stealPriorityRare", "startStun", "firstRobImmune", "swapBest",
      "peekSpellAfter", "shieldBreak", "curseTransfer", "probe"]) {
      if (b[key]) m[key] = true;
    }
    if (ex.stealCount) m.stealCount = Math.max(m.stealCount, ex.stealCount);
  });
  m.revengeReady = active.some((s) => s.cardId === "055") && hasRevengeCharge(state);
  return m;
}

function computeEventMods(active) {
  const e = { rareEventMult: 1, immuneNegative: false, markBest: false };
  for (const s of active) {
    const ev = s.exclusiveSpec?.event || {};
    if (ev.rareEventMult) e.rareEventMult = Math.max(e.rareEventMult, ev.rareEventMult);
    if (ev.immuneNegative) e.immuneNegative = true;
    if (ev.markBest) e.markBest = true;
  }
  return e;
}

/**
 * Everything the UI / API needs about the current Book!. Pass `bookState`
 * (preferred); `deck` / `cardAffixes` override it for drag previews.
 */
export function evaluateBookDeck({
  bookState = null,
  deck = null,
  cardAffixes = null,
  ownedCardIds = new Set(),
  altCardIds = new Set(),
  catalogById = new Map(),
  walletCoins = 0,
  now = Date.now(),
} = {}) {
  // Shallow working copy: evaluation never mutates the caller's state.
  const state = ensureShape({
    ...createEmptyBookState(),
    ...(bookState || {}),
    stats: { ...emptyStats(), ...(isObj(bookState?.stats) ? bookState.stats : {}) },
    ...(deck ? { deck: deck.map(String) } : {}),
    ...(cardAffixes ? { cardAffixes } : {}),
  });
  const owned = toSet(ownedCardIds);
  const layout = layoutFor(state, { ownedCardIds: owned, altCardIds, catalogById, now });
  const active = activeOf(layout.slots);
  const has = (id) => active.some((s) => s.cardId === id);
  const chanceMult = Math.max(1, ...active.map((s) => s.exclusiveSpec?.chanceMult || 1));

  let discountPct = 0;
  let altMult = 1;
  let encorePct = 0;
  let encoreFullArtPct = 0;
  let vaultSpeed = 1;
  let vaultCap = 0;
  let luckFloor = 0;
  let luckPerPack = 0;
  const floorContributors = [];
  const miss1 = [];
  const miss2 = [];

  active.forEach((slot, i) => {
    const ex = slot.exclusiveSpec || {};
    if (ex.discount) discountPct += ex.discount;
    if (ex.altMult) altMult *= ex.altMult;
    if (ex.encore) encorePct += ex.encore * chanceMult;
    if (ex.extraDraw) miss1.push(Math.min(1, (ex.extraDraw * chanceMult) / 100));
    if (ex.vaultSpeed) vaultSpeed *= ex.vaultSpeed;
    if (ex.vaultCap) vaultCap += ex.vaultCap;
    if (ex.luckPerPack) {
      const nb = [active[i - 1], active[i + 1]].filter(Boolean);
      if (!ex.needWaterAdj || nb.some((x) => WATER_CARDS.has(x.cardId))) luckPerPack += ex.luckPerPack;
    }
    if (ex.luckFloor) {
      luckFloor += ex.luckFloor;
      floorContributors.push({ id: slot.cardId, name: slot.card?.name || slot.cardId, short: `${slot.cardId} ${slot.card?.name || ""}`.trim(), bonus: ex.luckFloor, tone: "gold" });
    }
    for (const aff of slot.activeAffixes || []) {
      if (aff.id === "foil") altMult *= aff.value.alt;
      else if (aff.id === "encore") {
        encorePct += aff.value.pct * chanceMult;
        encoreFullArtPct += aff.value.fullArt * chanceMult;
      } else if (aff.id === "extra_draw") {
        miss1.push(Math.min(1, (aff.value.p1 * chanceMult) / 100));
        if (aff.value.p2) miss2.push(Math.min(1, (aff.value.p2 * chanceMult) / 100));
      }
    }
  });

  const combine = (list) => 1 - list.reduce((p, x) => p * (1 - x), 1);
  const chance2 = Math.min(0.5, combine(miss2));
  const chance1 = Math.max(chance2, Math.min(0.95, combine(miss1)));
  const discountRate = Math.min(MAX_DISCOUNT_RATE, Math.max(0, discountPct / 100));
  const streakSpecs = active
    .map((s) => s.exclusiveSpec?.streak || (s.cardId === "035" && s.mimicCardId === "018" ? EXCLUSIVE_CARD_EFFECTS["018"]?.streak : null))
    .filter(Boolean);
  const streakDiscount = streakSpecs.length > 0 && state.lastPack?.id
    ? {
        packId: state.lastPack.id,
        streak: state.lastPack.streak,
        pct: streakSpecs.reduce((sum, spec) => sum + Math.min(spec.max, spec.per * (Number(state.lastPack.streak) || 0)), 0),
      }
    : null;

  // Vaults + harvest preview (deterministic)
  const vaults = computeVaultViews({ bookState: state, slots: layout.slots, now });
  const claims = vaults.filter((v) => v.active && v.amount > 0).map((v) => ({ cardId: v.cardId, name: v.name, amount: v.amount, units: v.units, maxUnits: v.maxUnits }));
  const preview = simulateVaultHarvest({
    bookState: state, slots: layout.slots, capacity: layout.capacity, vaultClaims: claims,
    ownedCardIds: owned, catalogById, walletCoins, previewOnly: true,
  });
  const harvestPreview = {
    base: preview.base,
    multiplier: preview.multiplier,
    expectedCoins: claims.length > 0 ? preview.totalCoins : 0,
    vaultBase: claims.reduce((s, c) => s + c.amount, 0),
    ready: claims.length > 0,
  };

  const isV6State = Number(state.schemaVersion) >= 6;
  if (isV6State) {
    for (const slot of layout.slots) setCurrentGrowthView(slot, state);
  }
  const growth = active.filter((s) => s.growth).map((s) => ({ ...s.growth }));
  const shears = !isV6State && active.find((slot) => slot.exclusiveSpec?.sever);
  const modernSeverView = computeCardLevelById("014", state.cardExp["014"] || 0);
  const severView = isV6State ? modernSeverView : growthView("014", state.cardExp["014"] || 0);
  const severSlots = shears ? shears.exclusiveSpec.severSlots || 1 : 0;
  const sever = {
    active: Boolean(shears),
    slots: severSlots,
    level: severView.level,
    exp: severView.exp,
    nextExp: severView.nextExp,
    ...(isV6State
      ? {
          maxLevel: modernSeverView.maxLevel,
          stepCopies: modernSeverView.stepCopies,
          stepNeed: modernSeverView.stepNeed,
          progress: modernSeverView.progress,
        }
      : {}),
    cards: shears ? state.severed.slice(0, severSlots) : [],
  };

  const luckFloorTotal = Math.min(85, Math.round(luckFloor));
  const cardCount = layout.slots.length;
  const freeCount = layout.slots.filter((s) => s.free && !s.overflow).length;
  const pocketView = vaults.find((v) => v.cardId === "022");
  return {
    slots: layout.slots,
    cardCount,
    freeCount,
    usedSlots: layout.pagesUsed,
    baseSlots: layout.basePages,
    capacityBonus: layout.bonusPages,
    maxCapacity: layout.capacity,
    maxCards: MAX_BOOK_CARDS,
    overCapacity: layout.slots.some((s) => s.overflow),
    // Shown as "第 N 页": count affix bonus pages too, so the label always names the next page.
    nextUnlock: withBonusPages(nextPageUnlock(owned.size), layout.bonusPages, state.schemaVersion >= 6 ? BOOK_MAX_PAGES : MAX_BOOK_SLOTS),
    synergies: [],
    resonances: [],
    hasPaladin: has("084"),
    hasPassbook: has("013"),
    hasPocket: has("022"),
    hasDice: has("025"),
    discountRate,
    discountPct: Math.round(discountRate * 100),
    streakDiscount,
    altMult: Math.min(4, r2(altMult)),
    extraDraw: { chance1: r2(chance1), chance2: r2(chance2) },
    extraDrawChance: r2(chance1),
    encore: { chancePct: r2(Math.min(100, encorePct)), fullArtPct: r2(Math.min(100, encoreFullArtPct)) },
    encoreChancePct: r2(Math.min(100, encorePct)),
    freePackChancePct: r2(Math.min(100, encorePct)),
    vaultSpeed: r2(vaultSpeed),
    vaults,
    harvestPreview,
    battleMods: computeBattleMods(active, state),
    eventMods: computeEventMods(active),
    luckVisible: has("013"),
    luckFloor: luckFloorTotal,
    floorContributors,
    luckPerPack,
    growth,
    sever,
    pocketMaxChargesBonus: vaultCap,
    pocketSpeedMult: r2(pocketView?.speed || vaultSpeed),
    expectedBase: harvestPreview.base,
    expectedMultiplier: harvestPreview.multiplier,
    expectedReturnPct: 0,
  };
}

/** Total discount rate for one pack, including 018's same-pack streak. */
export function discountRateForPack(bookEval, packId) {
  const base = Number(bookEval?.discountRate) || 0;
  const streak = bookEval?.streakDiscount && bookEval.streakDiscount.packId === packId ? bookEval.streakDiscount.pct / 100 : 0;
  return Math.min(MAX_DISCOUNT_RATE, Math.max(0, base + streak));
}

/** Would this deck fit? Used by servers to validate saves. */
export function deckFitsBook(args = {}) {
  const layout = resolveDeckSlots(args);
  return !layout.slots.some((s) => s.overflow) && layout.slots.length <= MAX_BOOK_CARDS;
}

export function effectivePackCost(baseCost, discountRate = 0, { maxRate = 0.99 } = {}) {
  const safeCost = Math.max(0, Math.floor(Number(baseCost) || 0));
  if (safeCost === 0) return 0;
  const cap = Number.isFinite(Number(maxRate)) ? Math.min(0.99, Math.max(0, Number(maxRate))) : 0.99;
  const rate = Math.min(cap, Math.max(0, Number(discountRate) || 0));
  return Math.max(1, Math.round(safeCost * (1 - rate)));
}

/* ---------- Deprecated v3 pack settlement (zero coins; the API no longer calls these) ---------- */

/** @deprecated rules v4 pays no Book! coins on pack open. Kept so stale imports resolve. */
export function simulateBookSettlement({ deck = [], packCost = 10, packListPrice = null } = {}) {
  return {
    totalCoins: 0, deckCoins: 0, instantCoins: 0, base: 0, multiplier: 1, rawRatio: 0, ratio: 0, capped: false, softened: false,
    listPrice: Math.max(1, Number(packListPrice ?? packCost) || 10), bonusLuck: 0, effectiveMultiplier: 1, steps: [],
    instantEvents: [], freePacksGranted: {}, synergies: [], resonances: [], diceOutcome: null, diceZeroed: false,
    nextDiceStreak: 0, growthDelta: {}, shattered: [], nextDeck: null, deckOrder: (deck || []).map(String),
    settledPacks: 0, nextRoamingBoostPacks: 0, deprecated: true,
  };
}

/** @deprecated no-op in rules v4. */
export function applySettlementToBookState(bookState) {
  return bookState;
}

/* ---------- First-Beta (v1 -> v2) Save Migration & Compensation ---------- */

function seededRandom(seedStr) {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < seedStr.length; i += 1) {
    h ^= seedStr.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  return () => {
    h += 0x6d2b79f5;
    let t = Math.imul(h ^ (h >>> 15), 1 | h);
    t ^= t + Math.imul(t ^ (t >>> 7), 61 | t);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function computeBetaCompensationGrant({ uniqueCards = 0, altCards = 0 } = {}) {
  const unique = Math.max(0, Math.floor(Number(uniqueCards) || 0));
  const alts = Math.max(0, Math.floor(Number(altCards) || 0));
  if (unique === 0 && alts === 0) return 0;
  return Math.min(600, 60 + unique * 4 + alts * 15);
}

export function buildMigratedBetaBookState({
  profileId = "beta",
  collection = {},
  paidPacksCount = 0,
  catalogById = new Map(),
  now = Date.now(),
} = {}) {
  const uniqueIds = new Set();
  const altIds = new Set();
  const copyCounts = new Map();
  let totalCopies = 0;

  for (const [key, rawCopies] of Object.entries(collection || {})) {
    const copies = Math.max(0, Math.floor(Number(rawCopies) || 0));
    if (copies <= 0) continue;
    const [cid, variant] = key.includes("|") ? key.split("|") : key.split("-");
    const card = catalogById instanceof Map ? catalogById.get(cid) : null;
    if (card?.type === "gm") continue;
    uniqueIds.add(cid);
    if (variant === "alt") altIds.add(cid);
    copyCounts.set(cid, (copyCounts.get(cid) || 0) + copies);
    totalCopies += copies;
  }

  const rng = seededRandom(`gi-beta-v2:${profileId}:${uniqueIds.size}:${totalCopies}`);
  const cardAffixes = {};
  for (const cid of uniqueIds) {
    const card = catalogById instanceof Map ? catalogById.get(cid) : null;
    if (card && !isGameDeckCard(card)) continue;
    const isAlt = altIds.has(cid);
    const copies = Math.min(5, copyCounts.get(cid) || 1);
    let entry = { unlocked: [], equipped: [] };
    for (let c = 0; c < copies; c += 1) {
      const rollVariant = isAlt && c === 0 ? "alt" : "normal";
      const rolled = rollAffixesForPull(card ?? { id: cid, type: "slot", rank: "B" }, rollVariant, rng);
      entry = mergeRolledAffixes(entry, rolled, isAlt).entry;
    }
    cardAffixes[cid] = entry;
  }

  // Starter loadout: 022 is page-free, so it rides along with up to 3 paged cards.
  const preferredOrder = ["022", "046", "003", "013", "025", "084", "098", "008", "079", "081", "017"];
  const deck = [];
  let paged = 0;
  const tryAdd = (cid) => {
    if (deck.includes(cid) || !uniqueIds.has(cid)) return;
    const card = catalogById instanceof Map ? catalogById.get(cid) : null;
    if (card && !isGameDeckCard(card)) return;
    const free = Boolean(getExclusiveSpec(card ?? { id: cid, type: "slot", rank: "B" })?.free);
    if (!free && paged >= BASE_BOOK_SLOTS) return;
    deck.push(cid);
    if (!free) paged += 1;
  };
  for (const pid of preferredOrder) tryAdd(pid);
  for (const cid of uniqueIds) {
    if (paged >= BASE_BOOK_SLOTS) break;
    tryAdd(cid);
  }

  const unlockedPacks = computeUnlockedPackIds({ ownedCardIds: uniqueIds, paidPacksCount });
  const grantCoins = computeBetaCompensationGrant({ uniqueCards: uniqueIds.size, altCards: altIds.size });

  return {
    bookState: {
      ...createEmptyBookState(),
      deck,
      cardAffixes,
      unlockedPacks,
      tutorial: { step: "done" },
      betaMigration: {
        fromVersion: 1,
        uniqueCards: uniqueIds.size,
        altCards: altIds.size,
        totalCopies,
        grantCoins,
        claimed: false,
        acknowledged: false,
        migratedAt: Number(now) || Date.now(),
      },
    },
    grantCoins,
  };
}

/** Book! state for an imported Book!-edition save that carries no Book! data
 *  (memory codes, server snapshots): cards get their affixes and a starter
 *  loadout, but NO beta grant. Without this, re-importing an exported code
 *  re-ran the first-beta migration and paid its coins again on every import. */
export function buildSettledImportBookState(args = {}) {
  const state = { ...buildMigratedBetaBookState(args).bookState, betaMigration: null };
  // Old Book! archives may retain the dex after the last physical copy is
  // spent. Keep these records without creating copies or reissuing rewards.
  const { priorBook, catalogById } = args;
  if (priorBook && catalogById instanceof Map) {
    const known = (ids) => Array.isArray(ids)
      ? ids.map(String).filter((id) => catalogById.has(id) && catalogById.get(id).type !== "gm") : [];
    const stereo = new Set(known(priorBook.catalogStereoUnlocked).filter(isRegisteredStereoCard));
    const alt = new Set([...known(priorBook.catalogAltUnlocked), ...stereo]);
    state.catalogStereoUnlocked = [...stereo];
    state.catalogAltUnlocked = [...alt];
    state.catalogUnlocked = [...new Set([...known(priorBook.catalogUnlocked), ...alt])];
  }
  return state;
}

/* ---------- Legacy onboarding quests (unused in v4; export kept for old imports) ---------- */

export const PLAY_GUIDE_STEPS = Object.freeze([
  Object.freeze({ id: "starter", title: "拆开初遇首包", desc: "撕开免费登岛卡包，遇见第一位伙伴「022 脱拉A梦」。", rewardCoins: 0, actionLabel: "拆开首包" }),
  Object.freeze({ id: "equip", title: "喊出 Book!", desc: "卡牌只有放进 Book! 才会生效。脱拉A梦不占页，放进去就开始攒金币。", rewardCoins: 15, actionLabel: "放入 022" }),
  Object.freeze({ id: "open", title: "看 Book! 开库", desc: "金库攒满后点领取，Book! 会从左到右结算：先垫底金，再乘倍率。", rewardCoins: 15, actionLabel: "去领取" }),
  Object.freeze({ id: "affix", title: "读懂词条", desc: "每张卡有一条专属效果和随机的通用词条，点开卡牌就能切换。", rewardCoins: 20, actionLabel: "查看词条" }),
]);
