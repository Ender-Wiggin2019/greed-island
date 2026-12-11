/* ============================================================================
 * BOOK! BINDER MODEL — pure data for the collection half of the book.
 * One entry per card (canonical order). Unowned cards never leak their name,
 * rank or affix: they only match by number and never by rarity / category.
 * ============================================================================ */

import {
  getExclusiveSpec,
  growthView,
  isGameDeckCard,
} from "../../book-engine.js";
import { getRarityTier } from "../../utils/rarity.js";
import { describeSubAffix, normalizeCardAffixStateV5 } from "../../domain/sub-affixes.ts";
import { getPrimaryAffixView, getWidgetManifest } from "../../domain/widgets-engine.ts";

export const PER_PAGE = 12; // 4 × 3 sleeves per binder page (desktop and phone)

export const BINDER_TABS = [
  { id: "slot", label: "指定口袋", short: "指定", tone: "sun" },
  { id: "spell", label: "咒语口袋", short: "咒语", tone: "sea" },
  { id: "item", label: "自由口袋", short: "自由", tone: "leaf" },
  { id: "gm", label: "GM 档案", short: "GM", tone: "violet" },
  { id: "all", label: "全部", short: "全部", tone: "coral" },
];

export const STATUS_FILTERS = [
  { id: "all", label: "全部" },
  { id: "owned", label: "已收录" },
  { id: "missing", label: "未收录" },
  { id: "alt", label: "异画" },
];

export const RANK_FILTERS = [
  { id: "mythic", label: "SS", tone: "ss" },
  { id: "cosmos", label: "S", tone: "s" },
  { id: "holo", label: "A", tone: "a" },
  { id: "satin", label: "B·C", tone: "b" },
  { id: "matte", label: "D–H", tone: "d" },
];

/** Card-function filter categories (v5: widget roles + Book! space + growth + pack). */
export const AFFIX_FILTERS = [
  { id: "base", label: "产出", glyph: "base" },
  { id: "mult", label: "奇兽与Buff", glyph: "chain" },
  { id: "page", label: "页数", glyph: "page" },
  { id: "growth", label: "成长与孵蛋", glyph: "growth" },
  { id: "luck", label: "奇运与商店", glyph: "luck" },
];

export const SORTS = [
  { id: "number", label: "编号" },
  { id: "rarity", label: "稀有度" },
  { id: "copies", label: "持有数" },
];

export const DEFAULT_FILTERS = Object.freeze({
  tab: "all",
  status: "all",
  rank: null,
  affix: null,
  query: "",
  sort: "number",
});

/** Does an exclusive spec belong to a filter category? `expand` = the card wears the 扩容 affix. */
export function specMatches(spec, filter, expand = false) {
  if (!filter || filter === "all") return true;
  if (!spec) return filter === "page" && expand;
  const has = (o, k) => Boolean(o && o[k]);
  switch (filter) {
    case "base":
      return spec.base > 0 || has(spec, "xbase") || has(spec.per, "base") || has(spec.when, "base") || has(spec, "vault")
        || has(spec, "lastHarvestPct") || has(spec, "mimicBest") || has(spec, "wallet") || has(spec, "balance");
    case "mult":
      return has(spec, "mult") || has(spec, "xmult") || has(spec.per, "mult") || has(spec.per, "xmult") || has(spec.when, "mult")
        || has(spec.when, "xmult") || has(spec, "random") || has(spec, "dice") || has(spec, "revenge");
    case "page":
      return expand || has(spec, "pages") || has(spec, "free") || has(spec, "freeRight") || has(spec, "halfRight") || has(spec, "pageCost");
    case "chain":
      return has(spec, "retrigger") || has(spec, "copy") || has(spec, "mirror") || has(spec, "upgradeAdj") || has(spec, "upgradeAll")
        || has(spec, "upgradeSelf") || has(spec, "consumeLeft") || has(spec, "wander") || has(spec, "flipAdj") || has(spec, "vaultSpeed");
    case "growth":
      return has(spec, "growth");
    case "luck":
      return has(spec, "discount") || has(spec, "altMult") || has(spec, "luckFloor") || has(spec, "luckVisible") || has(spec, "luckPerPack")
        || has(spec, "instant") || has(spec, "encore") || has(spec, "extraDraw") || has(spec, "streak") || has(spec, "newCardVault")
        || has(spec, "sever") || has(spec, "chanceMult");
    default:
      return true;
  }
}

/**
 * Every card as one sleeve, with ownership + Book! data for owned deck cards:
 * affix shelf, level-resolved exclusive effect, growth view (cardExp; 093 uses
 * the unique collection size) and 历练 stacks.
 */
export function buildBinderEntries({ cards = [], owned, deck = [], cardAffixes = {}, v5Affixes = {}, cardExp = {}, affixStacks = {}, uniqueOwned = null }) {
  void cardAffixes;
  const deckSet = new Set(deck.map(String));
  const list = [];
  let collected = uniqueOwned;
  if (collected == null) {
    collected = 0;
    for (const c of cards) {
      if (c.type !== "gm" && (owned?.get(`${c.id}-normal`) || 0) + (owned?.get(`${c.id}-alt`) || 0) > 0) collected += 1;
    }
  }
  cards.forEach((card, order) => {
    const id = String(card.id);
    const normal = owned?.get(`${card.id}-normal`) || 0;
    const alt = owned?.get(`${card.id}-alt`) || 0;
    const isGM = card.type === "gm";
    const discovered = isGM || normal + alt > 0;
    const deckCard = discovered && !isGM && isGameDeckCard(card);
    const hasAlt = alt > 0;
    let v5Entry = null;
    let v5Unlocked = [];
    let v5Equipped = [];
    let expand = false;
    let growth = null;
    let primary = null;
    let exp = 0;
    if (deckCard) {
      exp = id === "093" ? collected : Math.max(0, Number(cardExp?.[id]) || 0);
      v5Entry = normalizeCardAffixStateV5(v5Affixes?.[card.id], hasAlt);
      v5Unlocked = v5Entry.unlocked.map((a) => describeSubAffix(a)).filter(Boolean);
      v5Equipped = v5Entry.equipped
        .map((aid) => v5Entry.unlocked.find((a) => a.id === aid))
        .filter(Boolean)
        .map((a) => describeSubAffix(a))
        .filter(Boolean);
      expand = v5Entry.equipped.includes("expand");
      growth = growthView(id, exp);
      primary = getPrimaryAffixView(card, { exp, hasAltArt: hasAlt });
    }
    const widgetManifest = deckCard ? getWidgetManifest(id) : null;
    list.push({
      key: id,
      id,
      card,
      order,
      discovered,
      owned: normal + alt > 0,
      isGM,
      normal,
      alt,
      hasAlt,
      bothVariants: normal > 0 && alt > 0,
      copies: normal + alt,
      variant: hasAlt ? "alt" : "normal",
      deckCard,
      inDeck: deckSet.has(id),
      entry: v5Entry,
      v5Entry,
      v5Unlocked,
      v5Equipped,
      equipped: v5Equipped,
      expand,
      growth,
      primary,
      widgetManifest,
      questStacks: deckCard ? Math.max(0, Math.floor(Number(affixStacks?.[id]) || 0)) : 0,
      exclusive: primary
        ? { id: `primary_${id}`, kind: "exclusive", name: primary.name, text: primary.effectLine, rank: card.rank || "A", level: primary.level }
        : null,
      spec: deckCard ? getExclusiveSpec(card, { exp }) : null,
      tier: getRarityTier(card),
    });
  });
  return list;
}

const lower = (x) => String(x ?? "").toLowerCase();

export function filterBinderEntries(entries, filters = DEFAULT_FILTERS) {
  const { tab = "all", status = "all", rank = null, affix = null, query = "", sort = "number" } = filters;
  const q = lower(query).trim();
  const out = entries.filter((e) => {
    // "全部" = every collectible; GM files live only in their own tab.
    if (tab === "all" ? e.card.type === "gm" : e.card.type !== tab) return false;
    if (status === "owned" && !e.discovered) return false;
    if (status === "missing" && e.discovered) return false;
    if (status === "alt" && !e.hasAlt) return false;
    // Rarity and affix category never match an undiscovered card (no spoilers).
    if (rank && (!e.discovered || e.tier.id !== rank)) return false;
    if (affix && (!e.deckCard || !specMatches(e.spec, affix, e.expand))) return false;
    if (q) {
      const hay = e.discovered
        ? [e.card.searchNames, e.card.name, e.card.en, e.card.number, e.exclusive?.name, e.exclusive?.text].filter(Boolean).join(" ")
        : String(e.card.number);
      if (!lower(hay).includes(q)) return false;
    }
    return true;
  });
  if (sort === "rarity") {
    out.sort((a, b) => {
      const ra = a.discovered ? a.tier.order : -1;
      const rb = b.discovered ? b.tier.order : -1;
      return rb - ra || a.order - b.order;
    });
  } else if (sort === "copies") {
    out.sort((a, b) => b.copies - a.copies || a.order - b.order);
  }
  return out;
}

export function binderTabStats(entries) {
  const stats = {};
  for (const tab of BINDER_TABS) stats[tab.id] = { total: 0, owned: 0 };
  for (const e of entries) {
    // GM files are not collectible, so "全部" matches the header's collectible total.
    for (const id of e.card.type === "gm" ? ["gm"] : [e.card.type, "all"]) {
      const s = stats[id];
      if (!s) continue;
      s.total += 1;
      if (e.owned) s.owned += 1;
    }
  }
  return stats;
}

export function paginate(list, perPage = PER_PAGE) {
  const pages = [];
  for (let i = 0; i < list.length; i += perPage) pages.push(list.slice(i, i + perPage));
  return pages.length ? pages : [[]];
}
