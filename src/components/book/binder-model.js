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
import {
  ARMORY_TAG_IDS,
  getCardFilterTagIds,
  getCardTagDescriptors,
  hasCardFilterTag,
  hasCardTag,
} from "../../domain/card-tags.ts";
import { eggProgressOf } from "../../domain/growth-credit.ts";
import { EGG_HATCH_EXP, resolveCardEffectLine } from "../../cards/core/growth-curves.ts";
import { isConsumableCard } from "../../domain/consumables.ts";

const ARMORY_FILTER_IDS = new Set([
  ...ARMORY_TAG_IDS,
  "019", "021", "055", "057", "073", "598",
]);

export const PER_PAGE = 12; // 4 × 3 sleeves per binder page (desktop and phone)

export const BINDER_TABS = [
  { id: "slot", label: "指定口袋", short: "指定", tone: "sun" },
  { id: "spell", label: "咒语口袋", short: "咒语", tone: "sea" },
  { id: "item", label: "自由口袋", short: "自由", tone: "leaf" },
  { id: "gm", label: "GM 暗域", short: "暗域", tone: "violet" },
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

/**
 * Card-function and behavior filters. The first five facets are deliberately
 * player-facing tags rather than engine jargon; the remaining facets keep the
 * existing Book! effect filters available for advanced sorting.
 */
export const AFFIX_FILTERS = [
  { id: "creature", label: "生物", glyph: "mult" },
  { id: "gem", label: "宝石", glyph: "luck" },
  { id: "yield_short", label: "短周期收益", glyph: "base" },
  { id: "yield_long", label: "长周期收益", glyph: "growth" },
  { id: "yield_timed", label: "定时收益", glyph: "page" },
  { id: "page", label: "增加卡位", glyph: "page" },
  { id: "base", label: "产出", glyph: "base" },
  { id: "mult", label: "奇兽与增幅", glyph: "chain" },
  { id: "armory", label: "对决武装", glyph: "armory" },
  { id: "growth", label: "成长与孵蛋", glyph: "growth" },
  { id: "luck", label: "奇运与商店", glyph: "luck" },
  { id: "chain", label: "复制与连锁", glyph: "chain" },
];

export const FILTER_HELP = Object.freeze({
  page: "002、057、孵化后的 039 和 035 可以加页。080、066 和扩容词条可以减免占用。点卡看具体来源。",
  chain: "复制来源是变色龙猫的被动卡拟态，以及开库链中的复制、重鸣与镜像效果。",
  yield_short: "短周期收益会按分钟或冷却循环积累，离开 Book! 时只保留已攒满的份数。",
  yield_long: "长周期收益包含圣地与奇蛋，撤下后暂停并保留已走过的时间。",
  yield_timed: "定时收益包含短周期与长周期卡，按各自倒计时或蓄力规则推进。",
});

const TAG_FILTER_IDS = new Set(["creature", "gem", "yield_short", "yield_long", "yield_timed"]);
const SPACE_CARD_IDS = new Set(["002", "030", "035", "039", "057", "066", "080", "673"]);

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
export function specMatches(spec, filter, expand = false, cardId = null) {
  if (!filter || filter === "all") return true;
  if (TAG_FILTER_IDS.has(filter)) return Boolean(cardId && hasCardFilterTag(String(cardId), filter));
  if (filter === "mult" && cardId && hasCardTag(String(cardId), "creature")) return true;
  if (filter === "page" && cardId && SPACE_CARD_IDS.has(String(cardId))) return true;
  if (filter === "growth" && (cardId === "014" || cardId === "016")) return true;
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
export function buildBinderEntries({
  cards = [],
  owned,
  deck = [],
  cardAffixes = {},
  v5Affixes = {},
  cardExp = {},
  altPrimaryBoost,
  affixStacks = {},
  uniqueOwned = null,
  gmUnlocked = [],
  catalogUnlocked = [],
  catalogAltUnlocked = [],
  consumables = {},
  widgets = {},
}) {
  void cardAffixes;
  const deckSet = new Set(deck.map(String));
  const gmUnlockedSet = new Set((Array.isArray(gmUnlocked) ? gmUnlocked : []).map(String));
  const catalogUnlockedSet = new Set((Array.isArray(catalogUnlocked) ? catalogUnlocked : []).map(String));
  const catalogAltUnlockedSet = new Set((Array.isArray(catalogAltUnlocked) ? catalogAltUnlocked : []).map(String));
  const list = [];
  let collected = uniqueOwned;
  if (collected == null) {
    collected = 0;
    for (const c of cards) {
      if (c.type === "gm") continue;
      const cid = String(c.id);
      if ((owned?.get(`${cid}-normal`) || 0) + (owned?.get(`${cid}-alt`) || 0) > 0 || catalogUnlockedSet.has(cid)) {
        collected += 1;
      }
    }
  }
  cards.forEach((card, order) => {
    const id = String(card.id);
    const normal = owned?.get(`${card.id}-normal`) || 0;
    const alt = owned?.get(`${card.id}-alt`) || 0;
    const isGM = card.type === "gm";
    // GM cards are hidden Easter eggs: 100% invisible until their hidden trigger unlocks them!
    if (isGM && !gmUnlockedSet.has(id)) return;
    const isOwnedNow = normal + alt > 0;
    const discovered = isGM ? gmUnlockedSet.has(id) : isOwnedNow || catalogUnlockedSet.has(id);
    const consumable = isConsumableCard(id);
    const consumableStock = consumable ? consumables?.[id] || null : null;
    const depleted = Boolean(consumable && discovered && !isOwnedNow);
    const deckCard = isOwnedNow && !isGM && isGameDeckCard(card);
    const hasAlt = alt > 0 || catalogAltUnlockedSet.has(id);
    let v5Entry = null;
    let v5Unlocked = [];
    let v5Equipped = [];
    let expand = false;
    let growth = null;
    let primary = null;
    let exp = 0;
    if (deckCard || (discovered && !isGM && isGameDeckCard(card))) {
      exp = Math.max(0, Number(cardExp?.[id]) || 0);
      v5Entry = normalizeCardAffixStateV5(v5Affixes?.[card.id], hasAlt);
      v5Unlocked = v5Entry.unlocked.map((a) => describeSubAffix(a)).filter(Boolean);
      v5Equipped = v5Entry.equipped
        .map((aid) => v5Entry.unlocked.find((a) => a.id === aid))
        .filter(Boolean)
        .map((a) => describeSubAffix(a))
        .filter(Boolean);
      expand = v5Entry.equipped.includes("expand");
      const isMasterEgg = hasCardTag(id, "egg") && id !== "007";
      const eggProgress = isMasterEgg ? eggProgressOf({ cardExp, widgets }, id) : exp;
      const eggHatched = isMasterEgg && Boolean(widgets?.[id]?.hatched || exp >= EGG_HATCH_EXP);
      primary = getPrimaryAffixView(card, {
        exp,
        hasAltArt: hasAlt,
        hatched: eggHatched,
        altBoost: altPrimaryBoost,
      });
      if (deckCard) {
        if (isMasterEgg && !eggHatched) {
          growth = {
            cardId: id,
            level: 1,
            maxLevel: primary?.maxLevel ?? 7,
            exp: eggProgress,
            nextExp: EGG_HATCH_EXP,
            stepCopies: eggProgress,
            stepNeed: EGG_HATCH_EXP,
            progress: eggProgress / EGG_HATCH_EXP,
            awakened: false,
            maxed: false,
            egg: true,
            label: "孵化",
          };
        } else if (primary && primary.maxLevel > 1) {
          growth = {
            cardId: id,
            level: primary.level,
            maxLevel: primary.maxLevel,
            exp: primary.exp,
            nextExp: primary.nextExp,
            stepCopies: primary.stepCopies,
            stepNeed: primary.stepNeed,
            progress: primary.progress,
            awakened: isMasterEgg ? true : primary.maxed,
            maxed: primary.maxed,
            egg: isMasterEgg,
            label: isMasterEgg ? "觉醒" : "",
          };
        } else {
          growth = growthView(id, exp);
        }
      }
    }
    const widgetManifest = deckCard ? getWidgetManifest(id) : null;
    const spec = deckCard ? getExclusiveSpec(card, { exp }) : null;
    const tags = discovered ? getCardTagDescriptors(id) : [];
    const filterTags = discovered ? getCardFilterTagIds(id) : [];
    const spaceSources = [];
    if (expand) spaceSources.push("扩容词条");
    if (id === "002") spaceSources.push(resolveCardEffectLine(id, primary?.level ?? 1));
    if (id === "057") spaceSources.push("固定增加 2 页");
    if (id === "039") spaceSources.push("孵化后增加 2 页");
    if (id === "066") spaceSources.push("可为目标永久减免 1 页");
    if (id === "080") spaceSources.push("托起右侧的卡");
    if (id === "035") spaceSources.push("变色龙猫固定扩容");
    if (["030", "080", "673"].includes(id)) spaceSources.push("不占页卡牌");
    if (id === "035") spaceSources.push("可拟态 002 或 057 加页");
    list.push({
      key: id,
      id,
      card,
      order,
      discovered,
      owned: isOwnedNow,
      depleted,
      consumableStock,
      tags,
      filterTags,
      spaceSources,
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
      spec,
      tier: getRarityTier(card),
    });
  });
  return list;
}

const lower = (x) => String(x ?? "").toLowerCase();

export function filterBinderEntries(entries, filters = DEFAULT_FILTERS, { translate = null } = {}) {
  const { tab = "all", status = "all", rank = null, affix = null, query = "", sort = "number" } = filters;
  const q = lower(query).trim();
  const tr = typeof translate === "function" ? translate : null;
  const out = entries.filter((e) => {
    // "全部" = every collectible; GM files live only in their own tab.
    if (tab === "all" ? e.card.type === "gm" : e.card.type !== tab) return false;
    if (status === "owned" && !e.discovered) return false;
    if (status === "missing" && e.discovered) return false;
    if (status === "alt" && !e.hasAlt) return false;
    // Rarity and affix category never match an undiscovered card (no spoilers).
    if (rank && (!e.discovered || e.tier.id !== rank)) return false;
    if (TAG_FILTER_IDS.has(affix)) {
      const tagNeedsDeck = affix.startsWith("yield_");
      if ((!e.discovered || (tagNeedsDeck && !e.deckCard)) || !specMatches(e.spec, affix, e.expand, e.id)) return false;
    } else if (affix === "armory") {
      if (!e.deckCard || !ARMORY_FILTER_IDS.has(String(e.id))) return false;
    } else if (affix && (!e.deckCard || !specMatches(e.spec, affix, e.expand, e.id))) {
      return false;
    }
    if (q) {
      const hay = e.discovered
        ? [
            e.card.searchNames,
            e.card.name,
            e.card.en,
            e.card.number,
            ...(e.spaceSources || []),
            ...(e.tags || []).map((tag) => tag.label),
            e.exclusive?.name,
            e.exclusive?.text,
            tr ? tr(e.exclusive?.name) : null,
            tr ? tr(e.exclusive?.text) : null,
            ...(Array.isArray(e.v5Unlocked)
              ? e.v5Unlocked.flatMap((a) => (tr ? [a.name, a.text, tr(a.name), tr(a.text)] : [a.name, a.text]))
              : []),
          ].filter(Boolean).join(" ")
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
      if (e.discovered) s.owned += 1;
    }
  }
  return stats;
}

export function paginate(list, perPage = PER_PAGE) {
  const pages = [];
  for (let i = 0; i < list.length; i += perPage) pages.push(list.slice(i, i + perPage));
  return pages.length ? pages : [[]];
}
