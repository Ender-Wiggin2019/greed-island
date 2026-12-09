/* ============================================================================
 * GREED ISLAND · "BOOK!" 出战页 · 词条与结算引擎 (rules v3)
 *
 * Pure shared rules module used by the Local Browser API, the Node SQLite /
 * Cloudflare D1 server runtime and the React UI previews.
 *
 * Mental model (deliberately close to a deck-builder scoring table):
 *  - Book! has PAGES. 3 pages to start; the 4th/5th/6th unlock as the
 *    collection grows, and a few cards physically add pages.
 *  - Every card placed in Book! normally occupies one page. 「负片」cards (and
 *    a handful of exclusive effects) occupy NO page — that is the expansion
 *    concept made visible: the card sits in the row, the page counter doesn't move.
 *  - Each pack opened settles Book! from left to right into two numbers:
 *      基数 (base)  — added by most cards
 *      倍率 (mult)  — starts at 1, raised by "+" effects and multiplied by "×"
 *    Final return = 基数 × 倍率, expressed as a share of the pack's list price
 *    (32 基数 × 1 倍率 = 100%), softened above 100% and hard-capped at 200%.
 *  - Every card has ONE exclusive affix (rarity = card rarity) and 1–2
 *    universal affixes rolled at random (rarity random). Both use the same
 *    D / B / A / S / SS palette and the same UI component.
 *  - Player-facing text is intentionally fuzzy ("少量金币", "倍率放大"); the
 *    exact numbers live in `detail` for tooltips and review.
 * ============================================================================ */

import { islandCollections } from "./utils/island-collections.js";

// NOTE: BOOK_GAMEPLAY_VERSION gates the one-time v1 -> v2 beta migration in both
// runtimes. Rules v3 is a data-compatible upgrade handled inside normalization,
// so this constant must stay at 2 or every existing save would be re-migrated.
export const BOOK_GAMEPLAY_VERSION = 2;
export const BOOK_RULES_VERSION = 3;

export const BASE_BOOK_SLOTS = 3;
export const MAX_BOOK_SLOTS = 9; // pages, including bonus pages
export const MAX_BOOK_CARDS = 10; // cards, including page-free cards
export const MAX_DISCOUNT_RATE = 0.3;
export const MAX_REBATE_RATE = 0;
export const MAX_COIN_MULTIPLIER = 40;
export const BASE_PER_FULL_RETURN = 32; // 32 基数 × 1 倍率 = 100% of the pack price
export const SOFT_RETURN_FROM = 1; // above 100%, extra return counts half
export const MAX_RETURN_RATIO = 2; // hard cap 200%
export const MAX_TRIGGERS_PER_CARD = 3;
export const MAX_GROWTH_STACKS = 40;

/* Page unlocks: a visible lock on the next page keeps a clear medium-term goal. */
export const BOOK_PAGE_UNLOCKS = Object.freeze([
  Object.freeze({ pages: 4, uniqueCards: 12 }),
  Object.freeze({ pages: 5, uniqueCards: 30 }),
  Object.freeze({ pages: 6, uniqueCards: 60 }),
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

/* ---------- Fuzzy wording (player-facing magnitude words) ---------- */

export function coinWord(n) {
  const v = Math.abs(Number(n) || 0);
  if (v <= 2) return "微量";
  if (v <= 4) return "少量";
  if (v <= 7) return "适量";
  if (v <= 11) return "大量";
  return "海量";
}
export const gainText = (n) => (n < 0 ? `-${coinWord(n)}金币` : `+${coinWord(n)}金币`);

export function multAddWord(v) {
  const x = Math.abs(Number(v) || 0);
  if (x <= 0.15) return "微幅";
  if (x <= 0.25) return "小幅";
  if (x <= 0.4) return "适度";
  if (x <= 0.6) return "大幅";
  return "巨幅";
}
export const multText = (v) => (v < 0 ? `倍率${multAddWord(v)}下降` : `倍率${multAddWord(v)}提升`);

export function xmultText(x) {
  const v = Number(x) || 1;
  if (v <= 1.2) return "倍率略微放大";
  if (v <= 1.35) return "倍率放大";
  if (v <= 1.65) return "倍率大幅放大";
  if (v <= 2.1) return "倍率翻倍";
  return "倍率暴涨";
}

function chanceWord(pct) {
  const v = Number(pct) || 0;
  if (v <= 5) return "偶尔";
  if (v <= 10) return "有时";
  if (v <= 20) return "常常";
  return "经常";
}

const fmtNum = (n) => (Number.isInteger(n) ? String(n) : Number(n).toFixed(2).replace(/0+$/, "").replace(/\.$/, ""));

/* ---------- Universal Affixes (random, 12 distinct ideas) ----------
 * Every universal affix declares its allowed ranks and a value per rank.
 * `text(v)` is the fuzzy one-liner shown on cards; `detail(v)` is exact. */

export const UNIVERSAL_AFFIXES = Object.freeze({
  gild: Object.freeze({
    id: "gild",
    name: "烫金",
    category: "base",
    weight: 20,
    values: Object.freeze({ D: 2, B: 3, A: 4, S: 6, SS: 9 }),
    text: (v) => gainText(v),
    detail: (v) => `基数 +${v}`,
  }),
  laser: Object.freeze({
    id: "laser",
    name: "镭射",
    category: "mult",
    weight: 15,
    values: Object.freeze({ B: 0.1, A: 0.2, S: 0.3, SS: 0.5 }),
    text: (v) => multText(v),
    detail: (v) => `倍率 +${fmtNum(v)}`,
  }),
  prism: Object.freeze({
    id: "prism",
    name: "七彩",
    category: "mult",
    weight: 7,
    values: Object.freeze({ A: 1.15, S: 1.3, SS: 1.5 }),
    text: (v) => xmultText(v),
    detail: (v) => `倍率 ×${fmtNum(v)}`,
  }),
  glass: Object.freeze({
    id: "glass",
    name: "玻璃",
    category: "risk",
    weight: 6,
    values: Object.freeze({
      B: Object.freeze({ x: 1.4, odds: 6 }),
      A: Object.freeze({ x: 1.6, odds: 8 }),
      S: Object.freeze({ x: 1.8, odds: 10 }),
      SS: Object.freeze({ x: 2.2, odds: 12 }),
    }),
    text: (v) => `${xmultText(v.x)}，但易碎`,
    detail: (v) => `倍率 ×${fmtNum(v.x)}；每次结算 1/${v.odds} 概率碎裂（词条消失）`,
  }),
  echo: Object.freeze({
    id: "echo",
    name: "回响",
    category: "trigger",
    weight: 5,
    values: Object.freeze({ A: 0.5, S: 1, SS: 2 }),
    text: (v) => (v < 1 ? "偶尔再结算一次" : v >= 2 ? "再结算两次" : "再结算一次"),
    detail: (v) => (v < 1 ? "50% 概率本卡再触发 1 次" : `本卡再触发 ${v} 次`),
  }),
  growth: Object.freeze({
    id: "growth",
    name: "成长",
    category: "base",
    weight: 10,
    values: Object.freeze({
      D: Object.freeze({ per: 0.25, cap: 6 }),
      B: Object.freeze({ per: 0.4, cap: 8 }),
      A: Object.freeze({ per: 0.5, cap: 10 }),
      S: Object.freeze({ per: 0.75, cap: 14 }),
      SS: Object.freeze({ per: 1, cap: 20 }),
    }),
    text: (v) => (v.per <= 0.25 ? "缓慢成长" : v.per <= 0.5 ? "稳步成长" : "快速成长"),
    detail: (v) => `每结算一包永久 +${fmtNum(v.per)} 基数（上限 ${v.cap}）`,
  }),
  interest: Object.freeze({
    id: "interest",
    name: "存息",
    category: "base",
    weight: 8,
    values: Object.freeze({
      D: Object.freeze({ per: 20, cap: 3 }),
      B: Object.freeze({ per: 16, cap: 4 }),
      A: Object.freeze({ per: 12, cap: 6 }),
      S: Object.freeze({ per: 10, cap: 8 }),
      SS: Object.freeze({ per: 8, cap: 12 }),
    }),
    text: (v) => (v.cap <= 4 ? "钱包越鼓，金币略多" : "钱包越鼓，金币越多"),
    detail: (v) => `钱包每 ${v.per} 金币，基数 +1（上限 +${v.cap}）`,
  }),
  invite: Object.freeze({
    id: "invite",
    name: "邀约",
    category: "economy",
    weight: 7,
    values: Object.freeze({ B: 4, A: 6, S: 9, SS: 13 }),
    text: (v) => `${chanceWord(v)}赠送卡包券`,
    detail: (v) => `每包 ${v}% 概率获赠同款免费卡包券`,
  }),
  omen: Object.freeze({
    id: "omen",
    name: "吉兆",
    category: "luck",
    weight: 8,
    values: Object.freeze({ D: 1, B: 2, A: 3, S: 4, SS: 6 }),
    text: (v) => `奇运${v <= 2 ? "微增" : v <= 4 ? "小增" : "大增"}`,
    detail: (v) => `每包为幸运存折 +${v}% 奇运`,
  }),
  iris: Object.freeze({
    id: "iris",
    name: "异彩",
    category: "luck",
    weight: 6,
    values: Object.freeze({ B: 1.1, A: 1.2, S: 1.35, SS: 1.5 }),
    text: (v) => (v <= 1.2 ? "异画稍易出现" : "异画更易出现"),
    detail: (v) => `全幅异画概率 ×${fmtNum(v)}`,
  }),
  bargain: Object.freeze({
    id: "bargain",
    name: "议价",
    category: "economy",
    weight: 6,
    values: Object.freeze({ D: 2, B: 3, A: 5, S: 7, SS: 10 }),
    text: (v) => (v <= 3 ? "卡包略降价" : "卡包降价"),
    detail: (v) => `商店卡包 -${v}%（合计上限 30%）`,
  }),
  negative: Object.freeze({
    id: "negative",
    name: "负片",
    category: "space",
    weight: 4,
    forceRank: "S",
    values: Object.freeze({ S: 1, SS: 1 }),
    text: () => "不占页",
    detail: () => "放入 Book! 时不占用页数",
  }),
});

export const UNIVERSAL_AFFIX_LIST = Object.freeze(Object.values(UNIVERSAL_AFFIXES));

/* ---------- Affix Resonance (共鸣) ----------
 * Equipped universal affixes across the active Book! row resonate:
 *   twin — the same affix on 2+ cards (tiers by count)
 *   pair / trio — a named recipe of different affixes (any cards, alt cards may hold two)
 * When every participating affix is S or above the resonance is 「强共鸣」(effects ×1.5).
 * Score ops (base / mult / xmult) settle after the cards, before canon synergies.
 * Economy ops (luck / voucher / discount / altMult / growth) are per pack. */

export const AFFIX_RESONANCES = Object.freeze([
  Object.freeze({ id: "twin-gild", kind: "twin", name: "金箔叠印", affixes: ["gild"], text: "烫金压着烫金，金光叠厚",
    tiers: Object.freeze([{ at: 2, base: 3 }, { at: 3, base: 7 }, { at: 4, base: 12 }]), tone: "gold" }),
  Object.freeze({ id: "twin-laser", kind: "twin", name: "镭射交织", affixes: ["laser"], text: "几道镭射在卡面交错",
    tiers: Object.freeze([{ at: 2, mult: 0.3 }, { at: 3, mult: 0.7 }]), tone: "satin" }),
  Object.freeze({ id: "twin-prism", kind: "twin", name: "棱镜回廊", affixes: ["prism"], text: "光在棱镜之间来回折射",
    tiers: Object.freeze([{ at: 2, xmult: 1.1 }, { at: 3, xmult: 1.25 }]), tone: "prismatic" }),
  Object.freeze({ id: "twin-glass", kind: "twin", name: "琉璃风铃", affixes: ["glass"], text: "易碎的东西挂在一起，叮当作响",
    tiers: Object.freeze([{ at: 2, xmult: 1.15 }, { at: 3, xmult: 1.3 }]), tone: "satin" }),
  Object.freeze({ id: "twin-echo", kind: "twin", name: "回音谷", affixes: ["echo"], text: "回声撞上回声",
    tiers: Object.freeze([{ at: 2, mult: 0.4 }]), tone: "cosmos" }),
  Object.freeze({ id: "twin-growth", kind: "twin", name: "雨林", affixes: ["growth"], text: "成长卡每包多长一层",
    tiers: Object.freeze([{ at: 2, growth: 1 }, { at: 3, growth: 2 }]), tone: "emerald" }),
  Object.freeze({ id: "twin-interest", kind: "twin", name: "复式账本", affixes: ["interest"], text: "两本账一起记息",
    tiers: Object.freeze([{ at: 2, base: 4 }]), tone: "gold" }),
  Object.freeze({ id: "twin-invite", kind: "twin", name: "宾客盈门", affixes: ["invite"], text: "请柬越发越多",
    tiers: Object.freeze([{ at: 2, voucher: 4 }]), tone: "emerald" }),
  Object.freeze({ id: "twin-omen", kind: "twin", name: "群星吉兆", affixes: ["omen"], text: "吉兆接连出现",
    tiers: Object.freeze([{ at: 2, luck: 2 }, { at: 3, luck: 5 }]), tone: "cosmos" }),
  Object.freeze({ id: "twin-iris", kind: "twin", name: "双色虹", affixes: ["iris"], text: "两道异彩并成双虹",
    tiers: Object.freeze([{ at: 2, altMult: 1.1 }]), tone: "prismatic" }),
  Object.freeze({ id: "twin-bargain", kind: "twin", name: "拼单", affixes: ["bargain"], text: "一起砍价更便宜",
    tiers: Object.freeze([{ at: 2, discount: 3 }]), tone: "gold" }),
  Object.freeze({ id: "twin-negative", kind: "twin", name: "暗房", affixes: ["negative"], text: "几张负片叠成显影",
    tiers: Object.freeze([{ at: 2, mult: 0.5 }, { at: 3, mult: 1 }]), tone: "mythic" }),

  Object.freeze({ id: "aurora", kind: "pair", name: "极光", affixes: ["laser", "prism"], text: "镭射穿过棱镜", xmult: 1.15, tone: "prismatic" }),
  Object.freeze({ id: "compound", kind: "pair", name: "复利", affixes: ["gild", "interest"], text: "金子生金子", base: 5, tone: "gold" }),
  Object.freeze({ id: "windchime", kind: "pair", name: "风铃", affixes: ["glass", "echo"], text: "玻璃的回声", xmult: 1.2, tone: "satin" }),
  Object.freeze({ id: "auspice", kind: "pair", name: "祥瑞", affixes: ["omen", "iris"], text: "吉兆染上异彩", luck: 3, altMult: 1.1, tone: "cosmos" }),
  Object.freeze({ id: "regular", kind: "pair", name: "熟客", affixes: ["invite", "bargain"], text: "老板认得你了", discount: 3, voucher: 3, tone: "emerald" }),
  Object.freeze({ id: "annual-rings", kind: "pair", name: "年轮", affixes: ["growth", "echo"], text: "每一圈都在回响", growth: 1, mult: 0.2, tone: "emerald" }),
  Object.freeze({ id: "darkroom", kind: "pair", name: "显影", affixes: ["negative", "gild"], text: "金粉落在底片上", base: 6, tone: "mythic" }),
  Object.freeze({ id: "spectrum", kind: "pair", name: "反相光谱", affixes: ["negative", "prism"], text: "倒过来的彩虹", xmult: 1.2, tone: "mythic" }),
  Object.freeze({ id: "triple-foil", kind: "trio", name: "三重烫印", affixes: ["gild", "laser", "prism"], text: "金、镭射、七彩一次压印", xmult: 1.2, base: 4, tone: "mythic" }),
]);

const RESONANCE_OP_KEYS = ["base", "mult", "xmult", "luck", "voucher", "discount", "altMult", "growth"];

function scaleResonanceOps(ops, strong) {
  const out = {};
  for (const k of RESONANCE_OP_KEYS) {
    const v = ops[k];
    if (v === undefined) continue;
    if (!strong) out[k] = v;
    else if (k === "xmult" || k === "altMult") out[k] = Number((1 + (v - 1) * 1.5).toFixed(3));
    else if (k === "growth") out[k] = v;
    else out[k] = Number((v * 1.5).toFixed(2));
  }
  return out;
}

export function resonanceDetail(ops) {
  const parts = [];
  if (ops.base) parts.push(`基数 +${fmtNum(ops.base)}`);
  if (ops.mult) parts.push(`倍率 +${fmtNum(ops.mult)}`);
  if (ops.xmult) parts.push(`倍率 ×${fmtNum(ops.xmult)}`);
  if (ops.luck) parts.push(`每包奇运 +${fmtNum(ops.luck)}%`);
  if (ops.voucher) parts.push(`卡包券概率 +${fmtNum(ops.voucher)}%`);
  if (ops.discount) parts.push(`卡包 -${fmtNum(ops.discount)}%`);
  if (ops.altMult) parts.push(`异画 ×${fmtNum(ops.altMult)}`);
  if (ops.growth) parts.push(`成长 +${ops.growth} 层/包`);
  return parts.join("，");
}

function pickOps(def, count) {
  if (def.kind !== "twin") {
    const ops = {};
    for (const k of RESONANCE_OP_KEYS) if (def[k] !== undefined) ops[k] = def[k];
    return { ops, at: def.affixes.length };
  }
  let tier = null;
  for (const t of def.tiers) if (count >= t.at) tier = t;
  if (!tier) return null;
  const { at, ...ops } = tier;
  return { ops, at };
}

/**
 * Active resonances for resolved slots (non-overflow only).
 * Each: { id, kind, name, text, tone, affixes, count, strong, ops, detail, cardIds }
 */
export function computeAffixResonances(slots = []) {
  const byAffix = new Map(); // id -> [{ cardId, order }]
  for (const s of slots) {
    if (!s || s.overflow) continue;
    const seen = new Set();
    for (const a of s.activeAffixes || []) {
      if (!a || seen.has(a.id)) continue;
      seen.add(a.id);
      if (!byAffix.has(a.id)) byAffix.set(a.id, []);
      byAffix.get(a.id).push({ cardId: s.cardId, order: affixRankOrder(a.rank) });
    }
  }
  const active = [];
  for (const def of AFFIX_RESONANCES) {
    let picked;
    let participants;
    if (def.kind === "twin") {
      const list = byAffix.get(def.affixes[0]) || [];
      picked = pickOps(def, list.length);
      if (!picked) continue;
      participants = [...list].sort((a, b) => b.order - a.order).slice(0, picked.at);
    } else {
      if (!def.affixes.every((id) => (byAffix.get(id) || []).length > 0)) continue;
      picked = pickOps(def, 0);
      participants = def.affixes.map((id) => [...byAffix.get(id)].sort((a, b) => b.order - a.order)[0]);
    }
    const strong = participants.every((p) => p.order >= AFFIX_RARITIES.S.order);
    const ops = scaleResonanceOps(picked.ops, strong);
    const count = def.kind === "twin" ? (byAffix.get(def.affixes[0]) || []).length : def.affixes.length;
    active.push({
      id: def.id,
      kind: def.kind,
      name: def.name,
      text: def.text,
      tone: def.tone,
      affixes: [...def.affixes],
      count,
      strong,
      ops,
      detail: resonanceDetail(ops),
      cardIds: [...new Set(participants.map((p) => p.cardId))],
    });
  }
  return active;
}

/** Every resonance recipe a given affix takes part in (for the codex / detail popup). */
export function resonancesForAffix(affixId) {
  return AFFIX_RESONANCES.filter((r) => r.affixes.includes(affixId)).map((r) => {
    const first = r.kind === "twin" ? r.tiers[0] : r;
    const ops = {};
    for (const k of RESONANCE_OP_KEYS) if (first[k] !== undefined) ops[k] = first[k];
    return {
      id: r.id,
      kind: r.kind,
      name: r.name,
      text: r.text,
      tone: r.tone,
      affixes: [...r.affixes],
      need: r.kind === "twin" ? r.tiers[0].at : r.affixes.length,
      detail: resonanceDetail(ops),
    };
  });
}

/* ---------- Affix rarity math (for the codex) ---------- */

/** All allowed ranks of a universal affix with their wording, weakest first. */
export function universalAffixLadder(affixId) {
  const def = UNIVERSAL_AFFIXES[affixId];
  if (!def) return [];
  return AFFIX_RANK_ORDER.filter((r) => def.values[r] !== undefined).map((rank) => {
    const v = def.values[rank];
    return { rank, text: def.text(v), detail: def.detail(v) };
  });
}

/**
 * Odds that ONE universal affix roll lands on this affix at this exact rank,
 * from a typical (A/B) card. Returns { p, oneIn, share } where share is the
 * affix's share of all rolls regardless of rank.
 */
export function universalAffixOdds(affixId, rank, tableKey = "mid") {
  const def = UNIVERSAL_AFFIXES[affixId];
  if (!def) return null;
  const total = UNIVERSAL_AFFIX_LIST.reduce((s, a) => s + a.weight, 0);
  const share = def.weight / total;
  let rankP = 1;
  if (!def.forceRank) {
    const table = AFFIX_RANK_WEIGHTS_BY_CARD[tableKey] || AFFIX_RANK_WEIGHTS_BY_CARD.mid;
    const eligible = table.filter((e) => def.values[e.rank] !== undefined && e.w > 0);
    const sum = eligible.reduce((s, e) => s + e.w, 0) || 1;
    rankP = (eligible.find((e) => e.rank === rank)?.w || 0) / sum;
  } else if (rank !== def.forceRank) {
    rankP = 0;
  }
  const p = share * rankP;
  return { p, oneIn: p > 0 ? Math.round(1 / p) : null, share };
}

/* Rules v2 ids -> v3 ids (idempotent, applied while normalizing saves). */
const LEGACY_AFFIX_MAP = Object.freeze({
  coin_base: "gild",
  treasure: "gild",
  coin_mult: "laser",
  rebate: "interest",
  discount: "bargain",
  luck_flat: "omen",
  luck_gain: "omen",
  alt_foil: "iris",
  retrigger_right: "echo",
  mirror_left: "laser",
  chain_pack: "invite",
  expand: "growth",
});

function legacyAffix(item) {
  if (!item || typeof item !== "object") return null;
  const rank = String(item.rank || "D").toUpperCase();
  if (UNIVERSAL_AFFIXES[item.id]) return { id: item.id, rank };
  let id = LEGACY_AFFIX_MAP[item.id];
  if (!id) return null;
  if (item.id === "expand" && (rank === "S" || rank === "SS")) id = "negative";
  if (item.id === "coin_mult" && affixRankOrder(rank) >= affixRankOrder("A")) id = "prism";
  return { id, rank };
}

function clampRankFor(def, rank) {
  if (def.forceRank) return def.values[rank] !== undefined ? rank : def.forceRank;
  if (def.values[rank] !== undefined) return rank;
  const allowed = AFFIX_RANK_ORDER.filter((r) => def.values[r] !== undefined);
  const order = affixRankOrder(rank);
  return allowed.find((r) => affixRankOrder(r) >= order) || allowed[allowed.length - 1];
}

function affixMinRank(def) {
  return AFFIX_RANK_ORDER.find((r) => def.values[r] !== undefined) || "D";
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

export function isGameDeckCard(card) {
  if (!card) return false;
  return card.type === "slot" || card.type === "item";
}

/* ---------- Card tags ---------- */

const WATER_CARDS = new Set(["003", "004", "006", "008", "049", "1217", "7018"]);
const CREATURE_CARDS = new Set([
  "001", "008", "022", "035", "049", "050", "051", "052", "053", "054", "096", "098", "099",
  "572", "585", "598", "673", "697", "711", "1217", "7018",
]);
const JEWEL_CARDS = new Set(["073", "074", "075", "076", "077", "078", "079"]);
const EGG_CARDS = new Set(["037", "038", "039", "040", "041", "042", "043", "044", "045"]);

export function cardTags(id) {
  const tags = [];
  if (WATER_CARDS.has(id)) tags.push("water");
  if (CREATURE_CARDS.has(id)) tags.push("creature");
  if (JEWEL_CARDS.has(id)) tags.push("jewel");
  if (EGG_CARDS.has(id)) tags.push("egg");
  return tags;
}

/* ---------- Exclusive Affixes (one per card, rarity = card rarity) ----------
 * Fields understood by the engine:
 *   per trigger:  base, mult, xmult, xbase
 *   when: { if, base?, mult?, xmult? }   if ∈ first|last|edge|waterAdj|dupPull|newPull|rarePull|lowPull|noNew
 *   per:  { by, base?, mult?, xmult?, max? }  by ∈ creature|deckCard|emptyPage|rarityKind|dupPull|newPull|synergy|unlockedPack|adjacent|owned10|egg
 *   retrigger: right|left|both|first|self|waterSelf     copy: right|left|first     mirror: left|right
 *   grow: { per, cap }   random: [{ w, base?, mult?, xmult?, voucher?, label }]   consumeLeft   wander: random|swapRight|swapLeft
 *   harvest: n (voucher every n settles)   dice   diceShield: half|void
 *   passives: free, freeRight, pageCost, pages, discount, altMult, luckFloor, luckGain, omen, invite, pocket, passbook,
 *             paladin, pocketSpeed, pocketMax, upgradeAll, upgradeAdj, upgradeSelf, glassSafe, growBoost
 *   instant (on pull, even outside Book!): { coins?, voucher?, luck? }
 */

const EX = {
  // 000–009 · 天地与源泉
  "000": { name: "神赐", text: "全书通用词条升一阶", upgradeAll: 1 },
  "001": { name: "密林", text: "奇兽越多，倍率越高", per: { by: "creature", mult: 0.25 } },
  "002": { name: "海岸", text: "Book! 扩出两页", pages: 2, base: 4 },
  "003": { name: "涌泉", text: "右邻再结算一次", retrigger: "right", base: 2 },
  "004": { name: "美肌", text: "异画更易出现", altMult: 1.25, omen: 2 },
  "005": { name: "神隐", text: "右邻不占页", freeRight: true, mult: 0.1 },
  "006": { name: "酒泉", text: multText(0.3), mult: 0.3 },
  "007": { name: "孕育", text: "随拆包不断成长", grow: { per: 1, cap: 16 } },
  "008": { name: "幻池", text: "复制右邻的专属词条", copy: "right" },
  "009": { name: "丰收", text: "定期结出卡包券", harvest: 6, base: 4 },
  // 010–019 · 金色道具
  "010": { name: "导游", text: "解锁的卡包越多，金币越多", per: { by: "unlockedPack", base: 2 } },
  "011": { name: "天秤", text: "补强较弱的一方", balance: true },
  "012": { name: "辞典", text: "抽到新卡时倍率大增", per: { by: "newPull", mult: 0.4 } },
  "013": { name: "存折", text: "开启奇运储蓄", passbook: true, omen: 2 },
  "014": { name: "断缘", text: "重复卡化为金币", per: { by: "dupPull", base: 4 } },
  "015": { name: "许愿", text: "每包实现一个随机愿望", random: [
    { w: 40, base: 12, label: "愿望 · 金币" },
    { w: 40, xmult: 1.6, label: "愿望 · 倍率" },
    { w: 20, voucher: 1, label: "愿望 · 卡包券" },
  ] },
  "016": { name: "忠告", text: "左邻再结算一次", retrigger: "left", mult: 0.1 },
  "017": { name: "圣息", text: "出珍稀卡时倍率暴涨，玻璃不碎", when: { if: "rarePull", xmult: 2.5 }, glassSafe: true, altMult: 1.15 },
  "018": { name: "媚眼", text: "卡包降价", discount: 8 },
  "019": { name: "游魂", text: "奇运小增，底运常驻", omen: 3, luckFloor: 4 },
  // 020–029
  "020": { name: "心度", text: "空手而归时给予补偿", when: { if: "lowPull", base: 10 }, luckFloor: 4 },
  "021": { name: "透视", text: "异画稍易出现", altMult: 1.15, base: 2 },
  "022": { name: "口袋", text: "不占页，腹袋定时产币", free: true, pocket: true },
  "023": { name: "即兴", text: "每包随机灵感", random: [
    { w: 50, base: 6, label: "灵感 · 金币" },
    { w: 50, mult: 0.3, label: "灵感 · 倍率" },
  ] },
  "024": { name: "如果", text: xmultText(1.2), xmult: 1.2 },
  "025": { name: "大吉", text: "连续大吉倍率递增，大凶归零", dice: true },
  "026": { name: "代班", text: "腹袋产得更快、存得更多", pocketSpeed: 1.35, pocketMax: 2, base: 2 },
  "027": { name: "回数", text: "卡包略降价，偶尔赠券", discount: 5, invite: 4 },
  "028": { name: "换台", text: "倍率小增，每包后与右邻换位", mult: 0.2, wander: "swapRight" },
  "029": { name: "预约", text: "抽到时立得卡包券", instant: { voucher: 1 }, discount: 4 },
  // 030–039
  "030": { name: "软垫", text: "大凶时保住一半", diceShield: "half", base: 3 },
  "031": { name: "往返", text: "左右邻各再结算一次", retrigger: "both" },
  "032": { name: "歌喉", text: multText(0.2), mult: 0.2 },
  "033": { name: "亲近", text: "邻居越多，倍率越高", per: { by: "adjacent", mult: 0.4 } },
  "034": { name: "问卷", text: "稀有度越杂，金币越多", per: { by: "rarityKind", base: 2 } },
  "035": { name: "拟态", text: "复制左邻的专属词条", copy: "left" },
  "036": { name: "回收", text: "重复卡越多，倍率越高", per: { by: "dupPull", mult: 0.3 } },
  // 037–045 eggs: slow growth with a small personality each
  "037": { name: "孵化", text: "缓慢成长", grow: { per: 0.5, cap: 10 }, base: 1 },
  "038": { name: "孵化", text: "缓慢成长，异画略易出现", grow: { per: 0.5, cap: 8 }, altMult: 1.08 },
  "039": { name: "孵化", text: "缓慢成长，卡包略降价", grow: { per: 0.5, cap: 8 }, discount: 2 },
  "040": { name: "孵化", text: "蛋越多，倍率越高", per: { by: "egg", mult: 0.1 }, grow: { per: 0.25, cap: 6 } },
  "041": { name: "孵化", text: "缓慢成长", grow: { per: 0.5, cap: 10 }, base: 1 },
  "042": { name: "孵化", text: "缓慢成长，奇运微增", grow: { per: 0.5, cap: 8 }, omen: 1 },
  "043": { name: "孵化", text: "风险骰子大吉更快叠加", diceBoost: 1, grow: { per: 0.25, cap: 6 } },
  "044": { name: "孵化", text: "位于首格时倍率小增", when: { if: "first", mult: 0.2 }, grow: { per: 0.25, cap: 6 } },
  "045": { name: "孵化", text: "缓慢成长，卡包略降价", grow: { per: 0.5, cap: 8 }, discount: 2 },
  // 046–054 · 少女与掌心伙伴
  "046": { name: "金粉", text: "+适量金币，邻水时再结算", base: 6, retrigger: "waterSelf" },
  "047": { name: "安眠", text: "腹袋产得更快", pocketSpeed: 1.5, base: 3 },
  "048": { name: "芬芳", text: "相邻卡的通用词条升一阶", upgradeAdj: 1 },
  "049": { name: "人鱼", text: "倍率小增，奇运小增", mult: 0.2, omen: 3 },
  "050": { name: "进化", text: "奇兽越多，金币越多", base: 3, per: { by: "creature", base: 2 } },
  "051": { name: "龙息", text: xmultText(1.4), xmult: 1.4 },
  "052": { name: "献珠", text: "抽到时立得金币", instant: { coins: 12 }, base: 3 },
  "053": { name: "虫王", text: "奇兽越多，金币越多", per: { by: "creature", base: 3 } },
  "054": { name: "羽化", text: "羁绊越多，倍率越高", per: { by: "synergy", mult: 0.3 } },
  // 055–063 · 商店街
  "055": { name: "复仇", text: "没抽到新卡时倍率放大", when: { if: "noNew", xmult: 1.5 } },
  "056": { name: "留影", text: "借用左邻的通用词条", mirror: "left" },
  "057": { name: "暗格", text: "Book! 扩出两页", pages: 2 },
  "058": { name: "回放", text: "自身再结算一次", retrigger: "self", base: 3 },
  "059": { name: "速成", text: "快速成长，但上限较低", grow: { per: 1.5, cap: 9 } },
  "060": { name: "速递", text: "抽到时立得卡包券", instant: { voucher: 1 }, base: 2 },
  "061": { name: "体检", text: "钱包越鼓，金币越多", interest: { per: 10, cap: 8 } },
  "062": { name: "王座", text: "首格卡再结算一次", retrigger: "first" },
  "063": { name: "饱餐", text: gainText(5), base: 5 },
  // 064–072 · 药柜（带副作用）
  "064": { name: "媚药", text: "倍率放大，金币略减", xmult: 1.3, base: -4 },
  "065": { name: "回春", text: "全书成长加速", growBoost: 1, base: 3 },
  "066": { name: "瘦身", text: "空页越多，倍率越高", per: { by: "emptyPage", mult: 0.3 } },
  "067": { name: "增高", text: "位于末格时倍率提升", mult: 0.1, when: { if: "last", mult: 0.3 } },
  "068": { name: "精力", text: "倍率大幅放大，金币减少", xmult: 1.45, base: -6 },
  "069": { name: "生发", text: "稳步成长", grow: { per: 0.75, cap: 10 } },
  "070": { name: "肌肉", text: "+大量金币，倍率略降", base: 11, mult: -0.15 },
  "071": { name: "吸引", text: "有时赠送卡包券", invite: 8, base: 2 },
  "072": { name: "整形", text: "自身通用词条升一阶", upgradeSelf: 1, base: 3 },
  // 073–079 · 命运珠宝盒
  "073": { name: "转嫁", text: "吞掉左邻，倍率大幅放大", consumeLeft: true, xmult: 1.6 },
  "074": { name: "挚友", text: "邻居越多，金币越多", per: { by: "adjacent", base: 4 } },
  "075": { name: "变色", text: "每包一次随机奇遇", random: [
    { w: 35, base: 14, label: "奇遇 · 金币" },
    { w: 30, xmult: 2, label: "奇遇 · 翻倍" },
    { w: 35, label: "奇遇 · 落空" },
  ] },
  "076": { name: "流浪", text: "倍率放大，每包后随机换位", xmult: 1.3, wander: "random" },
  "077": { name: "召美", text: "异画大幅易出现", altMult: 1.5 },
  "078": { name: "孤寂", text: "空页越多，倍率越大", per: { by: "emptyPage", xmult: 1.25 } },
  "079": { name: "虹光", text: "稀有度越杂，倍率越高", per: { by: "rarityKind", mult: 0.15 } },
  // 080–099 · 器物与伙伴
  "080": { name: "浮游", text: "不占页", free: true, base: 2 },
  "081": { name: "星环", text: "出战卡越多，倍率越高", per: { by: "deckCard", mult: 0.2 }, luckFloor: 6 },
  "082": { name: "天罚", text: xmultText(1.25), xmult: 1.25 },
  "083": { name: "真实", text: multText(0.25), mult: 0.25 },
  "084": { name: "净蚀", text: "所有负面效果反转", paladin: true, luckFloor: 5 },
  "085": { name: "替身", text: "+适量金币，玻璃不碎", glassSafe: true, base: 6 },
  "086": { name: "挫折", text: "没抽到珍稀卡时倍率放大", when: { if: "lowPull", xmult: 1.4 } },
  "087": { name: "信念", text: "大凶无效，倍率小增", diceShield: "void", mult: 0.2 },
  "088": { name: "重锤", text: "已累积的金币放大", xbase: 1.4 },
  "089": { name: "征税", text: "出战卡越多，金币越多", per: { by: "deckCard", base: 2 } },
  "090": { name: "铭记", text: xmultText(1.2), xmult: 1.2 },
  "091": { name: "组装", text: gainText(4), base: 4 },
  "092": { name: "影武", text: "复制首格的专属词条", copy: "first" },
  "093": { name: "图鉴", text: "收藏越多，金币越多", per: { by: "owned10", base: 1, max: 15 } },
  "094": { name: "盗取", text: "重复卡越多，倍率越大", per: { by: "dupPull", xmult: 1.15 } },
  "095": { name: "斗篷", text: "位于首格时倍率大幅放大", when: { if: "first", xmult: 1.4 } },
  "096": { name: "千里眼", text: "新卡给金币，异画略易出现", per: { by: "newPull", base: 3 }, altMult: 1.1 },
  "097": { name: "复刻", text: "借用右邻的通用词条", mirror: "right" },
  "098": { name: "嗅宝", text: "重复卡化为金币，底运常驻", per: { by: "dupPull", base: 4 }, luckFloor: 5 },
  "099": { name: "打理", text: "+适量金币，有时赠券", base: 6, invite: 9 },
  // 100+ · 道具卡
  "100": { name: "拓图", text: "解锁的卡包越多，金币越多", per: { by: "unlockedPack", base: 1 } },
  "101": { name: "详图", text: "解锁的卡包越多，金币越多", per: { by: "unlockedPack", base: 2 } },
  "102": { name: "兑换", text: "经常赠送卡包券，卡包降价", invite: 20, discount: 8 },
  "110": { name: "邀请", text: "卡包降价，异画更易出现", discount: 10, altMult: 1.3 },
  "163": { name: "病弱", text: "倍率下降（可被净化）", mult: -0.3 },
  "263": { name: "康复", text: gainText(4), base: 4 },
  "266": { name: "通行", text: "卡包略降价", discount: 5 },
  "572": { name: "巨躯", text: "占两页，+海量金币", pageCost: 2, base: 14 },
  "585": { name: "泡泡", text: "奇运微增，+微量金币", omen: 2, base: 2 },
  "598": { name: "狼群", text: "奇兽越多，金币越多", per: { by: "creature", base: 2 } },
  "607": { name: "现钞", text: "抽到时立得金币", instant: { coins: 10 }, base: 1 },
  "673": { name: "绿藻", text: "缓慢成长", grow: { per: 0.25, cap: 6 } },
  "697": { name: "蜕色", text: "异画稍易出现", altMult: 1.08 },
  "711": { name: "遥控", text: "每包后与左邻换位", wander: "swapLeft", base: 2 },
  "1217": { name: "鲜鱼", text: gainText(2), base: 2 },
  "7018": { name: "奇鱼", text: gainText(3), base: 3 },
  "14170": { name: "燃油", text: "+微量金币，能点燃模型王", base: 1 },
  "21449": { name: "垫石", text: gainText(2), base: 2 },
  "25008": { name: "压阵", text: gainText(3), base: 3 },
  "unnumbered-antique-clock": { name: "古钟", text: "缓慢成长", grow: { per: 0.5, cap: 8 } },
  "unnumbered-cursed-statue-of-lady-luck": { name: "诅咒", text: "倍率大幅放大，金币大减", xmult: 1.6, base: -10 },
  "unnumbered-gold-dust-girl-guard": { name: "护卫", text: gainText(3), base: 3 },
  "unnumbered-holy-golden-flag": { name: "金旗", text: "位于首格时倍率提升", when: { if: "first", mult: 0.4 } },
  "unnumbered-non-beckoning-cat": { name: "不招", text: "异画大幅易出现，金币减少", altMult: 1.5, base: -6 },
  "unnumbered-someones-colored-paper": { name: "签名", text: "抽到新卡时给金币", per: { by: "newPull", base: 2 } },
  "unnumbered-white-spear-of-glory": { name: "白枪", text: multText(0.3), mult: 0.3 },
};

export const EXCLUSIVE_CARD_EFFECTS = Object.freeze(
  Object.fromEntries(Object.entries(EX).map(([id, ex]) => [id, Object.freeze({ ...ex, id })])),
);

const FALLBACK_BY_RANK = Object.freeze({
  SS: { name: "秘宝", text: gainText(10), base: 10 },
  S: { name: "秘宝", text: gainText(8), base: 8 },
  A: { name: "秘宝", text: gainText(6), base: 6 },
  B: { name: "秘宝", text: gainText(4), base: 4 },
  D: { name: "秘宝", text: gainText(2), base: 2 },
});

/** Raw engine-level exclusive spec for a card (or null for spells/GM cards). */
export function getExclusiveSpec(card) {
  if (!card) return null;
  const id = String(card.id ?? card);
  if (EXCLUSIVE_CARD_EFFECTS[id]) return EXCLUSIVE_CARD_EFFECTS[id];
  if (typeof card === "object" && !isGameDeckCard(card)) return null;
  return { ...FALLBACK_BY_RANK[cardAffixRank(card)], id };
}

const BY_LABEL = {
  creature: "每张奇兽",
  deckCard: "每张出战卡",
  emptyPage: "每个空页",
  rarityKind: "每种稀有度",
  dupPull: "每张重复卡",
  newPull: "每张新卡",
  synergy: "每个羁绊",
  unlockedPack: "每种已解锁卡包",
  adjacent: "每个相邻卡",
  owned10: "每收录 10 种卡",
  egg: "每颗出战的蛋",
};
const WHEN_LABEL = {
  first: "位于首格时",
  last: "位于末格时",
  edge: "位于首/末格时",
  waterAdj: "邻接水系时",
  dupPull: "抽到重复卡时",
  newPull: "抽到新卡时",
  rarePull: "抽到 A 级以上或异画时",
  lowPull: "全是 B 级以下时",
  noNew: "没有新卡时",
};
const TRIGGER_LABEL = {
  right: "右邻再触发 1 次",
  left: "左邻再触发 1 次",
  both: "左右邻各再触发 1 次",
  first: "首格卡再触发 1 次",
  self: "自身再触发 1 次",
  waterSelf: "邻接水系时自身再触发 1 次",
};

function opsDetail(o) {
  const parts = [];
  if (o.base) parts.push(`基数 ${o.base > 0 ? "+" : ""}${fmtNum(o.base)}`);
  if (o.mult) parts.push(`倍率 ${o.mult > 0 ? "+" : ""}${fmtNum(o.mult)}`);
  if (o.xmult) parts.push(`倍率 ×${fmtNum(o.xmult)}`);
  if (o.xbase) parts.push(`基数 ×${fmtNum(o.xbase)}`);
  return parts.join("，");
}

/** Exact, reviewer-facing description generated from the engine fields. */
export function exclusiveDetail(ex) {
  if (!ex) return "";
  const parts = [];
  const core = opsDetail(ex);
  if (core) parts.push(core);
  if (ex.when) parts.push(`${WHEN_LABEL[ex.when.if] || ex.when.if}：${opsDetail(ex.when)}`);
  if (ex.per) parts.push(`${BY_LABEL[ex.per.by] || ex.per.by}：${opsDetail(ex.per)}${ex.per.max ? `（上限 ${ex.per.max}）` : ""}`);
  if (ex.retrigger) parts.push(TRIGGER_LABEL[ex.retrigger]);
  if (ex.copy) parts.push(`复制${ex.copy === "right" ? "右邻" : ex.copy === "left" ? "左邻" : "首格"}的专属词条`);
  if (ex.mirror) parts.push(`借用${ex.mirror === "left" ? "左邻" : "右邻"}的通用词条`);
  if (ex.grow) parts.push(`每结算一包永久 +${fmtNum(ex.grow.per)} 基数（上限 ${ex.grow.cap}）`);
  if (ex.interest) parts.push(`钱包每 ${ex.interest.per} 金币 基数 +1（上限 ${ex.interest.cap}）`);
  if (ex.random) parts.push(`随机：${ex.random.map((r) => `${r.label}${opsDetail(r) ? `(${opsDetail(r)})` : r.voucher ? "(卡包券)" : ""} ${r.w}%`).join(" / ")}`);
  if (ex.balance) parts.push("倍率 < 1.5 时倍率 +0.3，否则基数 +8");
  if (ex.consumeLeft) parts.push("左邻本包不结算");
  if (ex.wander) parts.push(ex.wander === "random" ? "每包后随机换到新位置" : ex.wander === "swapRight" ? "每包后与右邻换位" : "每包后与左邻换位");
  if (ex.harvest) parts.push(`每结算 ${ex.harvest} 包结出 1 张卡包券`);
  if (ex.dice) parts.push("每包自动掷 20 面骰：大吉倍率 ×(1 + 0.1×连胜，最高 ×2)，大凶本包归零");
  if (ex.diceShield) parts.push(ex.diceShield === "void" ? "大凶不再归零" : "大凶时保留一半");
  if (ex.diceBoost) parts.push("大吉连胜额外 +1");
  if (ex.free) parts.push("不占页");
  if (ex.freeRight) parts.push("右邻不占页");
  if (ex.pageCost) parts.push(`占 ${ex.pageCost} 页`);
  if (ex.pages) parts.push(`页数 +${ex.pages}`);
  if (ex.discount) parts.push(`卡包 -${ex.discount}%`);
  if (ex.altMult) parts.push(`异画概率 ×${fmtNum(ex.altMult)}`);
  if (ex.luckFloor) parts.push(`存折底运 +${ex.luckFloor}%`);
  if (ex.omen) parts.push(`每包奇运 +${ex.omen}%`);
  if (ex.invite) parts.push(`每包 ${ex.invite}% 赠券`);
  if (ex.pocket) parts.push("启用脱拉A梦腹袋（每 5 分钟 +10 金币）");
  if (ex.passbook) parts.push("启用幸运存折");
  if (ex.paladin) parts.push("负面数值反转为正面；大凶视为大吉");
  if (ex.pocketSpeed) parts.push(`腹袋产速 ×${fmtNum(ex.pocketSpeed)}`);
  if (ex.pocketMax) parts.push(`腹袋上限 +${ex.pocketMax}`);
  if (ex.upgradeAll) parts.push("所有出战卡的通用词条 +1 阶");
  if (ex.upgradeAdj) parts.push("相邻卡的通用词条 +1 阶");
  if (ex.upgradeSelf) parts.push("自身通用词条 +1 阶");
  if (ex.glassSafe) parts.push("出战时玻璃词条不会碎裂");
  if (ex.growBoost) parts.push("所有成长每包额外 +1 层");
  if (ex.instant?.coins) parts.push(`抽到时立得 ${ex.instant.coins} 金币`);
  if (ex.instant?.voucher) parts.push("抽到时立得 1 张卡包券");
  return parts.join("；");
}

/** Player-facing exclusive affix line (same shape as describeUniversalAffix). */
export function describeExclusiveAffix(card) {
  const ex = getExclusiveSpec(card);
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
  };
}

/** Backward compatible shape: { title, tag, summary, tone } */
export function getExclusiveCardEffect(card) {
  const ex = getExclusiveSpec(card);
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

/* ---------- Book! Synergies (canon combos, settle after all cards) ---------- */

export const BOOK_SYNERGIES = Object.freeze([
  Object.freeze({ id: "bath-gold-dust", name: "清泉浴金粉", text: "金粉少女在涌水中沐浴", required: ["046", "003"], xmult: 1.3, tone: "gold" }),
  Object.freeze({ id: "killua-wish", name: "奇犽的如意算盘", text: "大吉与许愿共鸣", required: ["025", "015"], base: 8, luck: 5, tone: "cosmos" }),
  Object.freeze({ id: "dorias-jackpot", name: "多利亚斯头奖", text: "赌场的彩虹", required: ["025", "079"], xmult: 1.25, altMult: 1.2, tone: "prismatic" }),
  Object.freeze({ id: "paladin-village", name: "圣光解咒", text: "净化病弱的村民", required: ["084", "163"], base: 10, luck: 5, tone: "emerald" }),
  Object.freeze({ id: "sleepless-engine", name: "不眠打工人", text: "二十四小时代班", required: ["026", "047"], mult: 0.3, pocketSpeed: 1.3, tone: "gold" }),
  Object.freeze({ id: "plastic-fuel", name: "模型王加满油", text: "燃油轰鸣", required: ["091", "14170"], xmult: 1.5, tone: "cosmos" }),
  Object.freeze({
    id: "fish-pond",
    name: "双倍养鱼池",
    text: "池鱼日日翻倍",
    check: (set) => set.has("008") && (set.has("1217") || set.has("7018")),
    base: 12,
    tone: "satin",
  }),
  Object.freeze({ id: "palm-trio", name: "掌心三小只", text: "三位伙伴齐聚，多出一页", required: ["049", "050", "051"], pages: 1, mult: 0.5, tone: "emerald" }),
  Object.freeze({
    id: "fateful-jewels",
    name: "命运珠宝盒",
    text: "两颗以上命运宝石共振",
    check: (set) => {
      let count = 0;
      for (const id of JEWEL_CARDS) if (set.has(id)) count += 1;
      return count >= 2;
    },
    xmult: 1.25,
    tone: "prismatic",
  }),
  Object.freeze({ id: "finale-trio", name: "三格结局传承", text: "通关者的荣光", required: ["084", "081", "002"], xmult: 1.6, altMult: 1.3, tone: "mythic" }),
]);

export function synergyDetail(syn) {
  const parts = [];
  const core = opsDetail(syn);
  if (core) parts.push(core);
  if (syn.luck) parts.push(`奇运 +${syn.luck}%`);
  if (syn.altMult) parts.push(`异画 ×${fmtNum(syn.altMult)}`);
  if (syn.pages) parts.push(`页数 +${syn.pages}`);
  if (syn.pocketSpeed) parts.push(`腹袋产速 ×${fmtNum(syn.pocketSpeed)}`);
  return parts.join("，");
}

export function computeActiveSynergies(deckIds) {
  const set = new Set((deckIds || []).map(String));
  const active = [];
  for (const syn of BOOK_SYNERGIES) {
    const matched = typeof syn.check === "function"
      ? syn.check(set)
      : Array.isArray(syn.required) && syn.required.every((id) => set.has(id));
    if (matched) active.push({ ...syn, desc: `${syn.text}：${synergyDetail(syn)}` });
  }
  return active;
}

/* ---------- Progressive Pack Unlock Rules (Initial 2 -> Unlock up to 6) ---------- */

export const PACK_UNLOCK_RULES = Object.freeze({
  relic: Object.freeze({ id: "relic", starterUnlocked: true, unlockHint: "初始开放", unlockTitle: "指定口袋包" }),
  adventure: Object.freeze({ id: "adventure", starterUnlocked: true, unlockHint: "初始开放", unlockTitle: "全卡综合冒险包" }),
  wilds: Object.freeze({
    id: "wilds",
    starterUnlocked: false,
    keyCards: Object.freeze(["100", "049", "050", "051", "052", "053", "054", "098", "099", "585"]),
    minPaidPacks: 3,
    unlockHint: "抽到「100 空白岛屿地图」或任意奇兽/伙伴卡（或累计拆 3 包）解锁",
    unlockTitle: "荒野奇兽生态包",
  }),
  dorias: Object.freeze({
    id: "dorias",
    starterUnlocked: false,
    keyCards: Object.freeze(["013", "025", "043", "075", "079"]),
    minPaidPacks: 5,
    unlockHint: "抽到「013 幸运存折」「025 风险骰子」或任意赌运卡（或累计拆 5 包）解锁",
    unlockTitle: "多利亚斯奇运包",
  }),
  spell: Object.freeze({
    id: "spell",
    starterUnlocked: false,
    keyCards: Object.freeze(["096", "086", "095"]),
    minUniqueCards: 6,
    minPaidPacks: 4,
    unlockHint: "收录满 6 种卡牌（或累计拆 4 包）解锁",
    unlockTitle: "咒语包",
  }),
  rare: Object.freeze({
    id: "rare",
    starterUnlocked: false,
    keyCards: Object.freeze(["110", "017", "081", "077", "079", "084"]),
    minUniqueCards: 12,
    minPaidPacks: 10,
    unlockHint: "抽到「110 支配者的邀请」/ 珍稀宝石，或收录满 12 种卡牌解锁",
    unlockTitle: "稀有典藏包",
  }),
});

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

export function computeUnlockedPackIds({ ownedCardIds = new Set(), paidPacksCount = 0, explicitUnlocked = [] } = {}) {
  const owned = ownedCardIds instanceof Set ? ownedCardIds : new Set(ownedCardIds ?? []);
  const unlocked = new Set(["relic", "adventure"]);
  for (const id of explicitUnlocked || []) {
    if (PACK_UNLOCK_RULES[id]) unlocked.add(String(id));
  }
  const uniqueCount = owned.size;
  const paid = Math.max(0, Math.floor(Number(paidPacksCount) || 0));
  for (const rule of Object.values(PACK_UNLOCK_RULES)) {
    if (rule.starterUnlocked) {
      unlocked.add(rule.id);
      continue;
    }
    const hasKeyCard = Array.isArray(rule.keyCards) && rule.keyCards.some((cid) => owned.has(cid));
    const hitsUnique = rule.minUniqueCards != null && uniqueCount >= rule.minUniqueCards;
    const hitsPaid = rule.minPaidPacks != null && paid >= rule.minPaidPacks;
    if (hasKeyCard || hitsUnique || hitsPaid) unlocked.add(rule.id);
  }
  return Array.from(unlocked);
}

/* ---------- Affix Rolling & Card Affix Inventory ---------- */

function safeRandom(random) {
  const value = Number(typeof random === "function" ? random() : Math.random());
  return Number.isFinite(value) && value >= 0 && value < 1 ? value : Math.random();
}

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

const AFFIX_RANK_WEIGHTS_BY_CARD = Object.freeze({
  low: Object.freeze([{ rank: "D", w: 46 }, { rank: "B", w: 32 }, { rank: "A", w: 15 }, { rank: "S", w: 5.5 }, { rank: "SS", w: 1.5 }]),
  mid: Object.freeze([{ rank: "D", w: 28 }, { rank: "B", w: 36 }, { rank: "A", w: 23 }, { rank: "S", w: 10 }, { rank: "SS", w: 3 }]),
  high: Object.freeze([{ rank: "D", w: 10 }, { rank: "B", w: 28 }, { rank: "A", w: 34 }, { rank: "S", w: 21 }, { rank: "SS", w: 7 }]),
  alt: Object.freeze([{ rank: "D", w: 0 }, { rank: "B", w: 22 }, { rank: "A", w: 38 }, { rank: "S", w: 28 }, { rank: "SS", w: 12 }]),
});

export function rollUniversalAffix(card, variant = "normal", random = Math.random, excludeIds = new Set()) {
  if (!isGameDeckCard(card)) return null;
  const isAlt = variant === "alt";
  const cardRank = String(card?.rank || "").toUpperCase();
  const table = isAlt
    ? AFFIX_RANK_WEIGHTS_BY_CARD.alt
    : (cardRank === "SS" || cardRank === "S")
      ? AFFIX_RANK_WEIGHTS_BY_CARD.high
      : (cardRank === "A" || cardRank === "B")
        ? AFFIX_RANK_WEIGHTS_BY_CARD.mid
        : AFFIX_RANK_WEIGHTS_BY_CARD.low;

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

  // Rarity: forced for type-defined rarities (负片), otherwise rolled within the allowed ranks.
  const r2 = safeRandom(random);
  if (picked.forceRank) return { id: picked.id, rank: picked.forceRank };
  const eligible = table.filter((entry) => picked.values[entry.rank] !== undefined && entry.w > 0);
  const rankPool = eligible.length > 0 ? eligible : [{ rank: affixMinRank(picked), w: 1 }];
  const rankTotal = rankPool.reduce((sum, r) => sum + r.w, 0);
  let rTarget = r2 * rankTotal;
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

export function rollAffixesForPull(card, variant = "normal", random = Math.random) {
  if (!isGameDeckCard(card)) return [];
  const count = variant === "alt" ? 2 : 1;
  const result = [];
  const used = new Set();
  for (let i = 0; i < count; i += 1) {
    const rolled = rollUniversalAffix(card, variant, random, used);
    if (rolled) {
      used.add(rolled.id);
      result.push(rolled);
    }
  }
  return result;
}

export function normalizeCardAffixEntry(raw, hasAltArt = false) {
  const unlockedMap = new Map();
  const legacyEquip = new Map();
  if (Array.isArray(raw?.unlocked)) {
    for (const item of raw.unlocked) {
      const mapped = legacyAffix(item);
      if (!mapped) continue;
      const def = UNIVERSAL_AFFIXES[mapped.id];
      const rank = clampRankFor(def, mapped.rank);
      if (item.id !== mapped.id) legacyEquip.set(item.id, mapped.id);
      const prev = unlockedMap.get(def.id);
      if (!prev || affixRankOrder(rank) > affixRankOrder(prev.rank)) {
        unlockedMap.set(def.id, { id: def.id, rank });
      }
    }
  }
  const unlocked = Array.from(unlockedMap.values()).sort(
    (a, b) => affixRankOrder(b.rank) - affixRankOrder(a.rank) || a.id.localeCompare(b.id),
  );
  const maxSlots = cardMaxAffixSlots(hasAltArt);
  const equipped = [];
  if (Array.isArray(raw?.equipped)) {
    for (const rawId of raw.equipped) {
      const id = legacyEquip.get(rawId) || rawId;
      if (unlockedMap.has(id) && !equipped.includes(id) && equipped.length < maxSlots) equipped.push(id);
    }
  }
  if (equipped.length === 0 && unlocked.length > 0) {
    for (const item of unlocked) {
      if (equipped.length >= maxSlots) break;
      equipped.push(item.id);
    }
  }
  return { unlocked, equipped };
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

  for (const rolled of rolledAffixes || []) {
    if (!rolled || !UNIVERSAL_AFFIXES[rolled.id]) continue;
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
  const ex = describeExclusiveAffix(card);
  if (ex) lines.push({ ...ex, status: "exclusive" });
  const outcomes = Array.isArray(pull.affixOutcomes) && pull.affixOutcomes.length > 0
    ? pull.affixOutcomes
    : Array.isArray(pull.rolledAffixes) ? pull.rolledAffixes.map((a) => ({ ...a, status: "new" })) : [];
  for (const out of outcomes) {
    const mapped = legacyAffix(out);
    const info = mapped && describeUniversalAffix(mapped);
    if (info) lines.push({ ...info, status: out.status || "new", previousRank: out.previousRank || null });
  }
  return lines;
}

/* ---------- Book! State ---------- */

export function createEmptyBookState() {
  return {
    bookVersion: BOOK_GAMEPLAY_VERSION,
    rulesVersion: BOOK_RULES_VERSION,
    deck: [],
    cardAffixes: {},
    growth: {},
    freePacks: {},
    unlockedPacks: ["relic", "adventure"],
    diceStreak: 0,
    settledPacks: 0,
    roamingBoostPacks: 0,
    lastRoamingSlot: -1,
    guideClaimedSteps: [],
    betaMigration: null,
  };
}

export function normalizeBookState(raw, { ownedCardIds = new Set(), altCardIds = new Set(), catalogById = null } = {}) {
  const base = createEmptyBookState();
  if (!raw || typeof raw !== "object") return base;

  const owned = ownedCardIds instanceof Set ? ownedCardIds : new Set(ownedCardIds ?? []);
  const alts = altCardIds instanceof Set ? altCardIds : new Set(altCardIds ?? []);

  const cardAffixes = {};
  if (raw.cardAffixes && typeof raw.cardAffixes === "object") {
    for (const [cid, entry] of Object.entries(raw.cardAffixes)) {
      const id = String(cid);
      cardAffixes[id] = normalizeCardAffixEntry(entry, alts.has(id));
    }
  }

  const seen = new Set();
  const deck = [];
  for (const rawId of Array.isArray(raw.deck) ? raw.deck : []) {
    const id = String(rawId || "");
    if (!id || seen.has(id)) continue;
    if (owned.size > 0 && !owned.has(id)) continue;
    const card = catalogById?.get(id);
    if (card && !isGameDeckCard(card)) continue;
    if (deck.length >= MAX_BOOK_CARDS) break;
    seen.add(id);
    deck.push(id);
  }

  const growth = {};
  if (raw.growth && typeof raw.growth === "object") {
    for (const [cid, n] of Object.entries(raw.growth)) {
      const v = Math.max(0, Math.min(MAX_GROWTH_STACKS, Math.floor(Number(n) || 0)));
      if (v > 0) growth[String(cid)] = v;
    }
  }

  const freePacks = {};
  if (raw.freePacks && typeof raw.freePacks === "object") {
    for (const [pid, count] of Object.entries(raw.freePacks)) {
      const n = Math.max(0, Math.min(99, Math.floor(Number(count) || 0)));
      if (n > 0) freePacks[String(pid)] = n;
    }
  }

  const unlockedPacks = Array.isArray(raw.unlockedPacks)
    ? Array.from(new Set(["relic", "adventure", ...raw.unlockedPacks.map(String)]))
    : ["relic", "adventure"];

  const guideClaimedSteps = Array.isArray(raw.guideClaimedSteps)
    ? Array.from(new Set(raw.guideClaimedSteps.map(String)))
    : [];

  const betaMigration = raw.betaMigration && typeof raw.betaMigration === "object"
    ? {
        fromVersion: Number(raw.betaMigration.fromVersion) || 1,
        uniqueCards: Math.max(0, Math.floor(Number(raw.betaMigration.uniqueCards) || 0)),
        altCards: Math.max(0, Math.floor(Number(raw.betaMigration.altCards) || 0)),
        totalCopies: Math.max(0, Math.floor(Number(raw.betaMigration.totalCopies) || 0)),
        grantCoins: Math.max(0, Math.floor(Number(raw.betaMigration.grantCoins) || 0)),
        claimed: Boolean(raw.betaMigration.claimed),
        acknowledged: Boolean(raw.betaMigration.acknowledged),
        migratedAt: Number(raw.betaMigration.migratedAt) || Date.now(),
      }
    : null;

  return {
    bookVersion: Number(raw.bookVersion) >= BOOK_GAMEPLAY_VERSION ? Number(raw.bookVersion) : BOOK_GAMEPLAY_VERSION,
    rulesVersion: BOOK_RULES_VERSION,
    deck,
    cardAffixes,
    growth,
    freePacks,
    unlockedPacks,
    diceStreak: Math.max(0, Math.min(10, Math.floor(Number(raw.diceStreak) || 0))),
    settledPacks: Math.max(0, Math.floor(Number(raw.settledPacks) || 0)),
    roamingBoostPacks: 0,
    lastRoamingSlot: Number.isInteger(raw.lastRoamingSlot) ? raw.lastRoamingSlot : -1,
    guideClaimedSteps,
    betaMigration,
  };
}

/* ---------- Deck Layout: pages, 负片, overflow, effective affixes ---------- */

function isNegativeEquipped(entry) {
  return entry.equipped.includes("negative");
}

/**
 * Resolves each deck card into a slot: page cost (0 for 负片 / free cards),
 * overflow (does not fit the pages), effective universal affixes (with
 * 000 / 048 / 072 upgrades) and its exclusive spec.
 */
export function resolveDeckSlots({
  deck = [],
  cardAffixes = {},
  altCardIds = new Set(),
  catalogById = new Map(),
  ownedCardIds = new Set(),
  growth = {},
} = {}) {
  const alts = altCardIds instanceof Set ? altCardIds : new Set(altCardIds ?? []);
  const owned = ownedCardIds instanceof Set ? ownedCardIds : new Set(ownedCardIds ?? []);
  const ids = [];
  for (const raw of Array.isArray(deck) ? deck : []) {
    const id = String(raw);
    if (!ids.includes(id) && ids.length < MAX_BOOK_CARDS) ids.push(id);
  }

  const synergies = computeActiveSynergies(ids);
  const basePages = basePagesFor(owned.size);
  let bonusPages = synergies.reduce((sum, s) => sum + (s.pages || 0), 0);

  const raw = ids.map((id) => {
    const card = catalogById instanceof Map ? catalogById.get(id) : null;
    const spec = getExclusiveSpec(card ?? { id, type: "slot", rank: "B" });
    const entry = normalizeCardAffixEntry(cardAffixes[id], alts.has(id));
    if (spec?.pages) bonusPages += spec.pages;
    return { id, card, spec, entry };
  });
  const capacity = Math.min(MAX_BOOK_SLOTS, basePages + bonusPages);
  const hasRuler = ids.includes("000");

  let pagesUsed = 0;
  const slots = raw.map(({ id, card, spec, entry }, idx) => {
    const leftId = idx > 0 ? ids[idx - 1] : null;
    const rightId = idx < ids.length - 1 ? ids[idx + 1] : null;
    const leftSpec = idx > 0 ? raw[idx - 1].spec : null;

    const tierBoost =
      (hasRuler ? 1 : 0) +
      (leftId === "048" ? 1 : 0) +
      (rightId === "048" ? 1 : 0) +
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

    const negative = isNegativeEquipped(entry);
    const freeByLeft = Boolean(leftSpec?.freeRight);
    const free = Boolean(spec?.free) || negative || freeByLeft;
    const pageCost = free ? 0 : spec?.pageCost || 1;
    const overflow = pagesUsed + pageCost > capacity;
    if (!overflow) pagesUsed += pageCost;

    return {
      index: idx,
      cardId: id,
      card,
      isAlt: alts.has(id),
      exclusive: getExclusiveCardEffect(card ?? { id, type: "slot", rank: "B" }),
      exclusiveSpec: spec,
      exclusiveAffix: describeExclusiveAffix(card ?? { id, type: "slot", rank: "B" }),
      activeAffixes,
      unlockedCount: entry.unlocked.length,
      leftId,
      rightId,
      free,
      freeReason: spec?.free ? "exclusive" : negative ? "negative" : freeByLeft ? "neighbor" : null,
      pageCost,
      overflow,
      growthStacks: Math.max(0, Math.floor(Number(growth?.[id]) || 0)),
      tags: cardTags(id),
    };
  });

  return { slots, capacity, basePages, bonusPages, pagesUsed, synergies };
}

/* ---------- Settlement (one pack) ---------- */

function analyzeDraws(draws, ownedBefore, catalogById) {
  let dupCount = 0;
  let newCount = 0;
  let rare = false;
  let allLow = draws.length > 0;
  const seenInPack = new Set();
  for (const draw of draws || []) {
    const cid = String(draw.id);
    const meta = catalogById instanceof Map ? catalogById.get(cid) : null;
    const rank = String(meta?.rank || "").toUpperCase();
    const isDup = ownedBefore.has(cid) || seenInPack.has(cid);
    seenInPack.add(cid);
    if (isDup) dupCount += 1;
    else newCount += 1;
    if (draw.variant === "alt" || rank === "SS" || rank === "S" || rank === "A") {
      rare = true;
      allLow = false;
    }
  }
  return { dupCount, newCount, rare, allLow };
}

/**
 * Resolves Book! left-to-right for one opened pack.
 * In `previewOnly` mode it returns the deterministic expected value for a
 * typical pull (used by Book! previews), with no randomness and no mutations.
 */
export function simulateBookSettlement({
  deck = [],
  cardAffixes = {},
  ownedCardIds = new Set(),
  altCardIds = new Set(),
  catalogById = new Map(),
  packId = "relic",
  packCost = 10,
  packListPrice = null,
  draws = [],
  ownedBefore = null,
  unlockedPacksCount = 2,
  diceStreak = 0,
  growth = {},
  walletCoins = 0,
  settledPacks = 0,
  random = Math.random,
  previewOnly = false,
} = {}) {
  const owned = ownedCardIds instanceof Set ? ownedCardIds : new Set(ownedCardIds ?? []);
  const before = ownedBefore instanceof Set ? ownedBefore : owned;
  const layout = resolveDeckSlots({ deck, cardAffixes, altCardIds, catalogById, ownedCardIds: owned, growth });
  const active = layout.slots.filter((s) => !s.overflow);
  const activeIds = active.map((s) => s.cardId);
  const activeSet = new Set(activeIds);
  const synergies = computeActiveSynergies(activeIds);
  const resonances = computeAffixResonances(active);
  const paladin = activeSet.has("084");
  const glassSafe = active.some((s) => s.exclusiveSpec?.glassSafe);
  const growBoost = active.reduce((n, s) => n + (s.exclusiveSpec?.growBoost || 0), 0);
  const listPrice = Math.max(1, Number(packListPrice ?? packCost) || 10);

  // Expected pull profile for previews; exact counts for real settlements.
  const pull = previewOnly
    ? { dupCount: 0.6, newCount: 0.4, rare: 0.2, allLow: 0.6 }
    : (() => {
        const a = analyzeDraws(draws || [], before, catalogById);
        return { ...a, rare: a.rare ? 1 : 0, allLow: a.allLow ? 1 : 0 };
      })();

  const pages = layout.capacity;
  const emptyPages = Math.max(0, pages - active.reduce((n, s) => n + s.pageCost, 0));
  const ctx = {
    creature: active.filter((s) => CREATURE_CARDS.has(s.cardId)).length,
    egg: active.filter((s) => EGG_CARDS.has(s.cardId)).length,
    deckCard: active.length,
    emptyPage: emptyPages,
    rarityKind: new Set(active.map((s) => cardAffixRank(s.card ?? { rank: "B" }))).size,
    dupPull: pull.dupCount,
    newPull: pull.newCount,
    synergy: synergies.length,
    unlockedPack: Math.max(2, Number(unlockedPacksCount) || 2),
    owned10: Math.floor(owned.size / 10),
  };

  // --- Trigger counts (retriggers & consumption) ---
  const n = active.length;
  const triggers = new Array(n).fill(1);
  const consumed = new Array(n).fill(false);
  const echoChance = new Array(n).fill(0);
  for (let i = 0; i < n; i += 1) {
    const s = active[i];
    const ex = s.exclusiveSpec || {};
    const leftIsWater = i > 0 && WATER_CARDS.has(active[i - 1].cardId);
    const rightIsWater = i < n - 1 && WATER_CARDS.has(active[i + 1].cardId);
    if (ex.retrigger === "right" && i + 1 < n) triggers[i + 1] += 1;
    if (ex.retrigger === "left" && i > 0) triggers[i - 1] += 1;
    if (ex.retrigger === "both") {
      if (i > 0) triggers[i - 1] += 1;
      if (i + 1 < n) triggers[i + 1] += 1;
    }
    if (ex.retrigger === "first" && n > 0) triggers[0] += 1;
    if (ex.retrigger === "self") triggers[i] += 1;
    if (ex.retrigger === "waterSelf" && (leftIsWater || rightIsWater)) triggers[i] += 1;
    if (ex.consumeLeft && i > 0) consumed[i - 1] = true;
    for (const aff of s.activeAffixes) {
      if (aff.id !== "echo") continue;
      if (aff.value >= 1) triggers[i] += aff.value;
      else echoChance[i] = aff.value;
    }
  }
  for (let i = 0; i < n; i += 1) {
    if (echoChance[i] > 0 && !previewOnly && safeRandom(random) < echoChance[i]) triggers[i] += 1;
    triggers[i] = consumed[i] ? 0 : Math.min(MAX_TRIGGERS_PER_CARD, triggers[i]);
  }

  // --- Running state ---
  let base = 0;
  let mult = 1;
  let luck = 0;
  let voucherChance = 0;
  let vouchers = 0;
  let nextDiceStreak = Math.max(0, Math.floor(Number(diceStreak) || 0));
  let diceOutcome = null;
  let diceRolled = false;
  let diceZeroed = false;
  const diceShields = new Set(active.map((s) => s.exclusiveSpec?.diceShield).filter(Boolean));
  const diceBoost = active.reduce((sum, s) => sum + (s.exclusiveSpec?.diceBoost || 0), 0);
  const steps = [];
  const growthDelta = {};
  const shattered = [];

  const flip = (v) => (paladin && v < 0 ? -v : v);

  function applyOps(o, w = 1, scale = 1) {
    const d = { base: 0, mult: 0, xmult: 1 };
    if (!o || w <= 0) return d;
    if (o.base) {
      const v = flip(o.base) * w * scale;
      base += v;
      d.base += v;
    }
    if (o.mult) {
      const v = flip(o.mult) * w * scale;
      mult += v;
      d.mult += v;
    }
    if (o.xbase && o.xbase > 1) {
      const f = 1 + (o.xbase - 1) * w;
      const added = base * (f - 1);
      base += added;
      d.base += added;
    }
    if (o.xmult && o.xmult !== 1) {
      const f = 1 + (o.xmult - 1) * w;
      mult *= f;
      d.xmult *= f;
    }
    return d;
  }

  function merge(a, b) {
    return { base: a.base + b.base, mult: a.mult + b.mult, xmult: a.xmult * b.xmult };
  }

  function condWeight(cond, slotIdx) {
    switch (cond) {
      case "first": return slotIdx === 0 ? 1 : 0;
      case "last": return slotIdx === n - 1 ? 1 : 0;
      case "edge": return slotIdx === 0 || slotIdx === n - 1 ? 1 : 0;
      case "waterAdj":
        return (slotIdx > 0 && WATER_CARDS.has(active[slotIdx - 1].cardId)) ||
          (slotIdx < n - 1 && WATER_CARDS.has(active[slotIdx + 1].cardId)) ? 1 : 0;
      case "dupPull": return previewOnly ? 0.6 : pull.dupCount > 0 ? 1 : 0;
      case "newPull": return previewOnly ? 0.4 : pull.newCount > 0 ? 1 : 0;
      case "rarePull": return pull.rare;
      case "lowPull": return pull.allLow;
      case "noNew": return previewOnly ? 0.6 : pull.newCount === 0 && (draws || []).length > 0 ? 1 : 0;
      default: return 0;
    }
  }

  function adjacentCount(slotIdx) {
    return (slotIdx > 0 ? 1 : 0) + (slotIdx < n - 1 ? 1 : 0);
  }

  /** Applies one card's exclusive spec. Returns { delta, notes }. */
  function applyExclusive(slot, ex, slotIdx, isFirstTrigger, isCopy) {
    let delta = { base: 0, mult: 0, xmult: 1 };
    const notes = [];
    if (!ex) return { delta, notes };

    delta = merge(delta, applyOps(ex));
    if (ex.when) delta = merge(delta, applyOps(ex.when, condWeight(ex.when.if, slotIdx)));
    if (ex.per) {
      let count = ex.per.by === "adjacent" ? adjacentCount(slotIdx) : Number(ctx[ex.per.by] || 0);
      if (ex.per.max) count = Math.min(count, ex.per.max);
      if (count > 0) {
        if (ex.per.xmult) {
          const f = Math.pow(ex.per.xmult, count);
          mult *= f;
          delta.xmult *= f;
        } else {
          delta = merge(delta, applyOps({ base: ex.per.base, mult: ex.per.mult }, 1, count));
        }
      }
    }
    if (ex.balance) {
      if (mult < 1.5) delta = merge(delta, applyOps({ mult: 0.3 }));
      else delta = merge(delta, applyOps({ base: 8 }));
    }
    if (ex.grow) {
      const v = Math.min(ex.grow.cap, slot.growthStacks * ex.grow.per);
      if (v > 0) delta = merge(delta, applyOps({ base: v }));
    }
    if (ex.interest) {
      const v = Math.min(ex.interest.cap, Math.floor(Math.max(0, walletCoins) / ex.interest.per));
      if (v > 0) delta = merge(delta, applyOps({ base: v }));
    }
    if (ex.random) {
      if (previewOnly) {
        const total = ex.random.reduce((s, r) => s + r.w, 0) || 1;
        for (const r of ex.random) delta = merge(delta, applyOps(r, r.w / total));
      } else {
        const total = ex.random.reduce((s, r) => s + r.w, 0) || 1;
        let t = safeRandom(random) * total;
        let pick = ex.random[ex.random.length - 1];
        for (const r of ex.random) {
          t -= r.w;
          if (t < 0) {
            pick = r;
            break;
          }
        }
        delta = merge(delta, applyOps(pick));
        if (pick.voucher) vouchers += pick.voucher;
        notes.push(pick.label);
      }
    }
    if (ex.dice) {
      if (previewOnly) {
        const expected = Math.min(10, nextDiceStreak + 1);
        const f = 1 + 0.1 * expected * 0.95;
        mult *= f;
        delta.xmult *= f;
      } else {
        if (!diceRolled) {
          diceRolled = true;
          const face = Math.floor(safeRandom(random) * 20) + 1;
          const lucky = face !== 20;
          if (lucky || paladin) {
            nextDiceStreak = Math.min(10, nextDiceStreak + (lucky ? 1 : 2) + diceBoost);
            diceOutcome = { face, isLucky: lucky, deflected: !lucky, streak: nextDiceStreak, mult: Number((1 + 0.1 * nextDiceStreak).toFixed(2)) };
            luck += lucky ? 2 : 5;
          } else {
            nextDiceStreak = 0;
            diceOutcome = { face, isLucky: false, deflected: false, streak: 0, mult: 1 };
            if (!diceShields.has("void")) diceZeroed = true;
          }
        }
        if (diceOutcome && (diceOutcome.isLucky || diceOutcome.deflected)) {
          const f = diceOutcome.mult;
          mult *= f;
          delta.xmult *= f;
          notes.push(diceOutcome.deflected ? "大凶反转" : `大吉 ${diceOutcome.streak} 连`);
        } else if (diceOutcome) {
          notes.push(diceShields.has("void") ? "大凶 · 信念护住" : diceShields.has("half") ? "大凶 · 软垫缓冲" : "大凶");
        }
      }
    }
    if (ex.omen && isFirstTrigger) luck += ex.omen;
    if (ex.invite && isFirstTrigger) voucherChance += ex.invite;
    return { delta, notes };
  }

  function applyUniversal(slot, affixes) {
    let delta = { base: 0, mult: 0, xmult: 1 };
    const notes = [];
    for (const aff of affixes) {
      const v = aff.value;
      if (aff.id === "gild") delta = merge(delta, applyOps({ base: v }));
      else if (aff.id === "laser") delta = merge(delta, applyOps({ mult: v }));
      else if (aff.id === "prism") delta = merge(delta, applyOps({ xmult: v }));
      else if (aff.id === "glass") delta = merge(delta, applyOps({ xmult: v.x }));
      else if (aff.id === "growth") {
        const g = Math.min(v.cap, slot.growthStacks * v.per);
        if (g > 0) delta = merge(delta, applyOps({ base: g }));
      } else if (aff.id === "interest") {
        const g = Math.min(v.cap, Math.floor(Math.max(0, walletCoins) / v.per));
        if (g > 0) delta = merge(delta, applyOps({ base: g }));
      }
    }
    return { delta, notes };
  }

  function pushStep(slot, source, delta, notes, label) {
    const hasDelta = Math.abs(delta.base) > 0.001 || Math.abs(delta.mult) > 0.001 || Math.abs(delta.xmult - 1) > 0.001;
    if (!hasDelta && notes.length === 0) return;
    steps.push({
      slotIndex: slot.index,
      cardId: slot.cardId,
      cardName: slot.card?.name || slot.cardId,
      source,
      label: notes.length > 0 ? notes.join(" · ") : label,
      baseDelta: Number(delta.base.toFixed(2)),
      multDelta: Number(delta.mult.toFixed(2)),
      xmult: Math.abs(delta.xmult - 1) > 0.001 ? Number(delta.xmult.toFixed(2)) : null,
      baseAfter: Number(base.toFixed(2)),
      multAfter: Number(mult.toFixed(2)),
      // Legacy fields kept for older consumers
      coinDelta: Math.round(delta.base),
      mult: Math.abs(delta.xmult - 1) > 0.001 ? Number(delta.xmult.toFixed(2)) : null,
      luckDelta: 0,
    });
  }

  // --- Left-to-right resolution ---
  for (let i = 0; i < n; i += 1) {
    const slot = active[i];
    if (consumed[i]) {
      steps.push({
        slotIndex: slot.index, cardId: slot.cardId, cardName: slot.card?.name || slot.cardId,
        source: "consumed", label: "被吞噬", baseDelta: 0, multDelta: 0, xmult: null,
        baseAfter: Number(base.toFixed(2)), multAfter: Number(mult.toFixed(2)), coinDelta: 0, mult: null, luckDelta: 0,
      });
      continue;
    }
    for (let t = 0; t < triggers[i]; t += 1) {
      const isFirst = t === 0;
      const source = isFirst ? "card" : "retrigger";
      let total = { base: 0, mult: 0, xmult: 1 };
      const notes = [];

      // Exclusive (or the exclusive it copies)
      let exSpec = slot.exclusiveSpec;
      let copied = false;
      if (exSpec?.copy) {
        const target = exSpec.copy === "right" ? active[i + 1] : exSpec.copy === "left" ? active[i - 1] : active[0];
        if (target && target !== slot && !target.exclusiveSpec?.copy) {
          exSpec = target.exclusiveSpec;
          copied = true;
          notes.push(`复制 ${target.card?.name || target.cardId}`);
        } else {
          exSpec = null;
        }
      }
      const exRes = applyExclusive(slot, exSpec, i, isFirst, copied);
      total = merge(total, exRes.delta);
      notes.push(...exRes.notes);

      // Universal affixes (own + mirrored)
      const uni = applyUniversal(slot, slot.activeAffixes);
      total = merge(total, uni.delta);
      const mirror = slot.exclusiveSpec?.mirror;
      if (mirror) {
        const target = mirror === "left" ? active[i - 1] : active[i + 1];
        if (target) {
          const borrowed = target.activeAffixes.filter((a) => a.id !== "negative" && a.id !== "echo");
          const m = applyUniversal(slot, borrowed);
          total = merge(total, m.delta);
          if (borrowed.length > 0) notes.push("借用词条");
        }
      }

      pushStep(slot, copied && isFirst ? "copy" : source, total, notes, slot.exclusiveAffix?.name || "结算");
    }

    // Per-pack (not per-trigger) affix effects
    for (const aff of slot.activeAffixes) {
      if (aff.id === "omen") luck += aff.value;
      if (aff.id === "invite") voucherChance += aff.value;
    }
  }

  // --- Affix resonance (共鸣) ---
  let resonanceGrowth = 0;
  for (const res of resonances) {
    const d = applyOps({ base: res.ops.base, mult: res.ops.mult, xmult: res.ops.xmult });
    if (res.ops.luck) luck += res.ops.luck;
    if (res.ops.voucher) voucherChance += res.ops.voucher;
    if (res.ops.growth) resonanceGrowth += res.ops.growth;
    const scored = Math.abs(d.base) > 0 || Math.abs(d.mult) > 0 || Math.abs(d.xmult - 1) > 0.001;
    steps.push({
      slotIndex: -1,
      cardId: res.id,
      cardName: res.name,
      source: "resonance",
      label: `${res.strong ? "强共鸣" : "共鸣"} · ${res.name}`,
      baseDelta: Number(d.base.toFixed(2)),
      multDelta: Number(d.mult.toFixed(2)),
      xmult: Math.abs(d.xmult - 1) > 0.001 ? Number(d.xmult.toFixed(2)) : null,
      baseAfter: Number(base.toFixed(2)),
      multAfter: Number(mult.toFixed(2)),
      coinDelta: Math.round(d.base),
      mult: Math.abs(d.xmult - 1) > 0.001 ? Number(d.xmult.toFixed(2)) : null,
      luckDelta: res.ops.luck || 0,
      resonanceId: res.id,
      affixes: res.affixes,
      scored,
    });
  }

  // --- Synergies (climax) ---
  for (const syn of synergies) {
    const d = applyOps(syn);
    if (syn.luck) luck += syn.luck;
    if (Math.abs(d.base) > 0 || Math.abs(d.mult) > 0 || Math.abs(d.xmult - 1) > 0.001) {
      steps.push({
        slotIndex: -1,
        cardId: syn.id,
        cardName: syn.name,
        source: "synergy",
        label: `羁绊 · ${syn.name}`,
        baseDelta: Number(d.base.toFixed(2)),
        multDelta: Number(d.mult.toFixed(2)),
        xmult: Math.abs(d.xmult - 1) > 0.001 ? Number(d.xmult.toFixed(2)) : null,
        baseAfter: Number(base.toFixed(2)),
        multAfter: Number(mult.toFixed(2)),
        coinDelta: Math.round(d.base),
        mult: Math.abs(d.xmult - 1) > 0.001 ? Number(d.xmult.toFixed(2)) : null,
        luckDelta: syn.luck || 0,
      });
    }
  }

  // --- Final score ---
  const finalBase = Math.max(0, base);
  const finalMult = Math.max(0, Math.min(MAX_COIN_MULTIPLIER, mult));
  let raw = finalBase * finalMult;
  if (diceZeroed) raw = diceShields.has("half") ? raw / 2 : 0;
  const rawRatio = raw / BASE_PER_FULL_RETURN;
  const softRatio = rawRatio <= SOFT_RETURN_FROM ? rawRatio : SOFT_RETURN_FROM + (rawRatio - SOFT_RETURN_FROM) * 0.5;
  const ratio = Math.min(MAX_RETURN_RATIO, softRatio);
  const deckCoins = Math.max(0, Math.round(ratio * listPrice));

  // --- Post-pack consequences (real settlements only) ---
  const instantEvents = [];
  let instantCoins = 0;
  let instantLuck = 0;
  const freePacksGranted = {};
  let nextDeck = null;

  if (!previewOnly) {
    // Growth: every active card with growth (affix or exclusive) gains stacks
    for (const s of active) {
      const grows = Boolean(s.exclusiveSpec?.grow) || s.activeAffixes.some((a) => a.id === "growth");
      const harvest = Boolean(s.exclusiveSpec?.harvest);
      if (grows || harvest) growthDelta[s.cardId] = 1 + (grows ? growBoost + resonanceGrowth : 0);
      if (harvest) {
        const nextStacks = s.growthStacks + 1;
        if (nextStacks % s.exclusiveSpec.harvest === 0) {
          vouchers += 1;
          steps.push({
            slotIndex: s.index, cardId: s.cardId, cardName: s.card?.name || s.cardId, source: "harvest",
            label: "丰收 · 结出卡包券", baseDelta: 0, multDelta: 0, xmult: null,
            baseAfter: Number(base.toFixed(2)), multAfter: Number(mult.toFixed(2)), coinDelta: 0, mult: null, luckDelta: 0,
          });
        }
      }
    }

    // Glass: each glass affix may shatter
    if (!glassSafe) {
      for (const s of active) {
        for (const aff of s.activeAffixes) {
          if (aff.id !== "glass") continue;
          if (safeRandom(random) < 1 / aff.value.odds) shattered.push({ cardId: s.cardId, affixId: "glass", rank: aff.baseRank });
        }
      }
    }

    // Vouchers
    const chance = Math.min(35, Math.max(0, voucherChance));
    if (chance > 0 && safeRandom(random) * 100 < chance) vouchers += 1;
    if (vouchers > 0) {
      freePacksGranted[packId] = (freePacksGranted[packId] || 0) + vouchers;
      steps.push({
        slotIndex: -1, cardId: "voucher", cardName: "卡包券", source: "chain",
        label: `获赠卡包券 ×${vouchers}`, baseDelta: 0, multDelta: 0, xmult: null,
        baseAfter: Number(base.toFixed(2)), multAfter: Number(mult.toFixed(2)), coinDelta: 0, mult: null, luckDelta: 0, freePackId: packId,
      });
    }

    // Wanderers rearrange the deck after the pack
    const order = layout.slots.map((s) => s.cardId);
    let moved = false;
    for (const s of active) {
      const w = s.exclusiveSpec?.wander;
      if (!w) continue;
      const at = order.indexOf(s.cardId);
      if (w === "swapRight" && at >= 0 && at < order.length - 1) {
        [order[at], order[at + 1]] = [order[at + 1], order[at]];
        moved = true;
      } else if (w === "swapLeft" && at > 0) {
        [order[at], order[at - 1]] = [order[at - 1], order[at]];
        moved = true;
      } else if (w === "random" && order.length > 1) {
        order.splice(at, 1);
        let target = Math.floor(safeRandom(random) * (order.length + 1));
        if (target === at) target = (target + 1) % (order.length + 1);
        order.splice(target, 0, s.cardId);
        moved = true;
      }
    }
    if (moved) nextDeck = order;

    // On-pull instant effects (work even when the card is not in Book!)
    for (const draw of draws || []) {
      const cid = String(draw.id);
      const cardMeta = catalogById instanceof Map ? catalogById.get(cid) : null;
      const inst = EXCLUSIVE_CARD_EFFECTS[cid]?.instant;
      if (!inst) continue;
      if (inst.coins) {
        instantCoins += inst.coins;
        instantEvents.push({ type: "coins", cardId: cid, cardName: cardMeta?.name || cid, amount: inst.coins, label: `${cardMeta?.name || cid} · 立得金币` });
      }
      if (inst.luck) {
        instantLuck += inst.luck;
        instantEvents.push({ type: "luck", cardId: cid, cardName: cardMeta?.name || cid, amount: inst.luck, label: `${cardMeta?.name || cid} · 奇运` });
      }
      if (inst.voucher) {
        freePacksGranted.relic = (freePacksGranted.relic || 0) + inst.voucher;
        instantEvents.push({ type: "free_pack", cardId: cid, cardName: cardMeta?.name || cid, packId: "relic", label: `${cardMeta?.name || cid} · 卡包券 +1` });
      }
    }
  }

  return {
    totalCoins: deckCoins + instantCoins,
    deckCoins,
    instantCoins,
    base: Number(finalBase.toFixed(2)),
    multiplier: Number(finalMult.toFixed(2)),
    rawRatio: Number(rawRatio.toFixed(3)),
    ratio: Number(ratio.toFixed(3)),
    capped: softRatio > MAX_RETURN_RATIO,
    softened: rawRatio > SOFT_RETURN_FROM,
    listPrice,
    bonusLuck: Math.round(luck) + instantLuck,
    effectiveMultiplier: Number(finalMult.toFixed(2)),
    steps,
    instantEvents,
    freePacksGranted,
    synergies: synergies.map((s) => ({ id: s.id, name: s.name, desc: s.desc, tone: s.tone })),
    resonances: resonances.map((r) => ({ id: r.id, name: r.name, strong: r.strong, affixes: r.affixes, detail: r.detail, tone: r.tone })),
    diceOutcome,
    diceZeroed,
    nextDiceStreak,
    growthDelta,
    shattered,
    nextDeck,
    deckOrder: layout.slots.map((s) => s.cardId),
    settledPacks: Math.max(0, Number(settledPacks) || 0) + (previewOnly ? 0 : 1),
    nextRoamingBoostPacks: 0,
  };
}

/** Applies the persistent consequences of a settlement onto a book state (mutates & returns it). */
export function applySettlementToBookState(bookState, settlement) {
  if (!bookState || !settlement) return bookState;
  bookState.diceStreak = Math.max(0, Math.min(10, Number(settlement.nextDiceStreak) || 0));
  bookState.roamingBoostPacks = 0;
  bookState.settledPacks = Math.max(0, Number(settlement.settledPacks) || Number(bookState.settledPacks) || 0);
  bookState.freePacks = bookState.freePacks || {};
  for (const [pid, count] of Object.entries(settlement.freePacksGranted || {})) {
    bookState.freePacks[pid] = Math.min(99, Number(bookState.freePacks[pid] || 0) + Number(count));
  }
  bookState.growth = bookState.growth || {};
  for (const [cid, d] of Object.entries(settlement.growthDelta || {})) {
    bookState.growth[cid] = Math.min(MAX_GROWTH_STACKS, Number(bookState.growth[cid] || 0) + Number(d || 0));
  }
  for (const { cardId, affixId } of settlement.shattered || []) {
    const entry = bookState.cardAffixes?.[cardId];
    if (!entry) continue;
    entry.unlocked = (entry.unlocked || []).filter((a) => a.id !== affixId);
    entry.equipped = (entry.equipped || []).filter((id) => id !== affixId);
  }
  if (Array.isArray(settlement.nextDeck) && settlement.nextDeck.length === (bookState.deck || []).length) {
    bookState.deck = settlement.nextDeck.map(String);
  }
  return bookState;
}

/* ---------- Book! evaluation (UI + server passives) ---------- */

export function evaluateBookDeck({
  deck = [],
  cardAffixes = {},
  ownedCardIds = new Set(),
  altCardIds = new Set(),
  catalogById = new Map(),
  unlockedPacksCount = 2,
  diceStreak = 0,
  growth = {},
  walletCoins = 0,
} = {}) {
  const owned = ownedCardIds instanceof Set ? ownedCardIds : new Set(ownedCardIds ?? []);
  const layout = resolveDeckSlots({ deck, cardAffixes, altCardIds, catalogById, ownedCardIds: owned, growth });
  const active = layout.slots.filter((s) => !s.overflow);
  const activeSet = new Set(active.map((s) => s.cardId));
  const synergies = computeActiveSynergies(active.map((s) => s.cardId));

  let discountPct = 0;
  let luckFloor = 0;
  let luckGainPct = 0;
  let altMult = 1;
  let freePackChancePct = 0;
  let pocketMaxBonus = 0;
  let pocketSpeedMult = 1;
  let luckPerPack = 0;
  const floorContributors = [];

  for (const slot of active) {
    const ex = slot.exclusiveSpec || {};
    if (ex.discount) discountPct += ex.discount;
    if (ex.altMult) altMult *= ex.altMult;
    if (ex.invite) freePackChancePct += ex.invite;
    if (ex.omen) luckPerPack += ex.omen;
    if (ex.pocketMax) pocketMaxBonus += ex.pocketMax;
    if (ex.pocketSpeed) pocketSpeedMult *= ex.pocketSpeed;
    if (ex.luckFloor) {
      luckFloor += ex.luckFloor;
      floorContributors.push({
        id: slot.cardId,
        name: slot.card?.name || slot.cardId,
        short: `${slot.cardId} ${slot.card?.name || ""}`.trim(),
        bonus: ex.luckFloor,
        tone: "gold",
      });
    }
    for (const aff of slot.activeAffixes) {
      if (aff.id === "bargain") discountPct += aff.value;
      else if (aff.id === "iris") altMult *= aff.value;
      else if (aff.id === "invite") freePackChancePct += aff.value;
      else if (aff.id === "omen") luckPerPack += aff.value;
    }
  }
  for (const syn of synergies) {
    if (syn.altMult) altMult *= syn.altMult;
    if (syn.pocketSpeed) pocketSpeedMult *= syn.pocketSpeed;
  }
  const resonances = computeAffixResonances(active);
  for (const res of resonances) {
    if (res.ops.discount) discountPct += res.ops.discount;
    if (res.ops.altMult) altMult *= res.ops.altMult;
    if (res.ops.voucher) freePackChancePct += res.ops.voucher;
    if (res.ops.luck) luckPerPack += res.ops.luck;
  }

  const clampedDiscount = Math.min(MAX_DISCOUNT_RATE, Math.max(0, discountPct / 100));
  const preview = simulateBookSettlement({
    deck,
    cardAffixes,
    ownedCardIds: owned,
    altCardIds,
    catalogById,
    packCost: 10,
    packListPrice: 10,
    draws: [],
    unlockedPacksCount,
    diceStreak,
    growth,
    walletCoins,
    previewOnly: true,
  });

  const cardCount = layout.slots.length;
  const freeCount = layout.slots.filter((s) => s.free && !s.overflow).length;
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
    nextUnlock: nextPageUnlock(owned.size),
    synergies,
    resonances,
    hasPaladin: activeSet.has("084"),
    hasPassbook: activeSet.has("013"),
    hasPocket: activeSet.has("022"),
    hasDice: activeSet.has("025"),
    discountRate: clampedDiscount,
    discountPct: Math.round(clampedDiscount * 100),
    rebateRate: 0,
    rebatePct: 0,
    coinPct: 0,
    luckFloor: Math.min(85, Math.round(luckFloor)),
    floorContributors,
    luckGainPct,
    luckPerPack,
    altMult: Math.min(3, Number(altMult.toFixed(2))),
    freePackChancePct: Math.min(35, Math.max(0, freePackChancePct)),
    pocketMaxChargesBonus: pocketMaxBonus,
    pocketSpeedMult: Math.min(3, Number(pocketSpeedMult.toFixed(2))),
    expectedBase: preview.base,
    expectedMultiplier: preview.multiplier,
    expectedReturnPct: Math.round(preview.ratio * 100),
    expectedCoinsPerPack: preview.deckCoins,
    expectedLuckBonus: preview.bonusLuck,
    expectedSoftened: preview.softened,
    expectedCapped: preview.capped,
  };
}

/** Would this deck fit? Used by servers to validate saves. */
export function deckFitsBook(args) {
  const layout = resolveDeckSlots(args);
  return !layout.slots.some((s) => s.overflow) && layout.slots.length <= MAX_BOOK_CARDS;
}

export function effectivePackCost(baseCost, discountRate = 0) {
  const safeCost = Math.max(0, Math.floor(Number(baseCost) || 0));
  if (safeCost === 0) return 0;
  const rate = Math.min(MAX_DISCOUNT_RATE, Math.max(0, Number(discountRate) || 0));
  return Math.max(1, Math.round(safeCost * (1 - rate)));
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
  return { ...buildMigratedBetaBookState(args).bookState, betaMigration: null };
}

/* ---------- In-Play Guided Onboarding Quests ---------- */

export const PLAY_GUIDE_STEPS = Object.freeze([
  Object.freeze({ id: "starter", title: "拆开初遇首包", desc: "撕开免费登岛卡包，遇见第一位伙伴「022 脱拉A梦」。", rewardCoins: 0, actionLabel: "拆开首包" }),
  Object.freeze({ id: "equip", title: "喊出 Book!", desc: "卡牌只有放进 Book! 才会生效。脱拉A梦不占页，放进去就开始产币。", rewardCoins: 15, actionLabel: "放入 022" }),
  Object.freeze({ id: "open", title: "看 Book! 结算", desc: "再拆一包，Book! 会从左到右结算：先攒基数，再乘倍率。", rewardCoins: 15, actionLabel: "去拆一包" }),
  Object.freeze({ id: "affix", title: "读懂词条", desc: "每张卡有一条专属词条和随机的通用词条，点开卡牌就能切换。", rewardCoins: 20, actionLabel: "查看词条" }),
]);
