/* ============================================================================
 * GREED ISLAND v2 — Consumables × 036 Repair Shop Closed-Loop Engine (v7)
 *
 * 11 finite-charge Consumable cards (all grow Lv.1 -> Lv.7):
 *  - 032 黄莺糖            : Feed 1 card +1..+4 EXP (multiplied by insight & growth aura)
 *  - 033 荷尔蒙饼干         : 24..48h all affixes on 1 card temporarily upgraded to SS max rank
 *  - 064 魔女的媚药         : Next pack boosts chosen non-SS wishlist card weight ×8..×20
 *  - 065 魔女的回春药       : Instantly clears all active timed card CDs & refills 1 cycle (+0%..25% long cycle)
 *  - 066 魔女的瘦身药       : Grants/upgrades native 【扩容】 sub-affix (A -> S -> SS) in normal affix slots
 *                             Quota grows 3 -> 9 unique cards across Lv.1..Lv.7; bottle holds 1 -> 3 doses!
 *  - 067 长老的增高药       : 24..48h target card gains temporary Level +1 (can exceed Lv.Max!)
 *  - 068 长老的精力增强药   : 10..24min of guaranteed double rewards where supported
 *  - 070 疯狂博士的肌肉增强剂: Next Hunter Duel ignores walls, first steal +1 card (+0..60 win coins)
 *  - 071 疯狂博士的费洛蒙剂 : Next 1..4 packs draw +1 extra card guaranteed (including stereo_art)
 *  - 086 挫折之弓           : Equipped in Duel, spend 1 arrow to cast free 离开 (+0..40 escape coins)
 *  - 092 影武者套票         : Instantly ready any timed card OR advance long sanctuary/egg +30%..+60%
 * ============================================================================ */

import type {
  ActiveOverlayBuff,
  BookPreset,
  BookPresetId,
  ConsumableStockEntry,
  SubAffixId,
  SubAffixRank,
  WidgetStateEntry,
} from "./types.ts";
import { PASSIVE_DECK_CARD_IDS, PAUSE_PRESERVE_CARD_IDS, SHORT_YIELD_CARD_IDS, hasCardTag } from "./card-tags.ts";
import { carryExperience, creditCardExperience, eggProgressOf } from "./growth-credit.ts";
import { readChargeAccrualLedger } from "./accrual-ledger.ts";
import { POND_CAP, stagedOutput } from "./staged-production.ts";
import { getCatalogCard } from "./cards-catalog.ts";
import {
  evaluateCardSubAffixMods,
  maxSubAffixSlots,
  normalizeCardAffixStateV5,
  subAffixRankOrder,
} from "./sub-affixes.ts";
import {
  sanctuaryDurationMs,
  cardRegistry,
  evaluateSanctuaryElapsedMs,
  sanctuaryBoostMs,
} from "../cards/index.ts";
import {
  candyGrantForLevel,
  computeCardLevelById,
  EGG_HATCH_EXP,
  MASTER_EGG_SET,
  pheromonePacksForLevel,
  resolveCardConsumableCap,
  resolveCardLevelValue,
  slimmingTierForLevel,
} from "../cards/core/growth-curves.ts";
import { isGameDeckCard } from "../book-engine.js";
import { RESERVED_EVENT_CARD_IDS } from "../pack-ladder.js";
import {
  canSlimCard,
  isSingleBottleConsumable,
  permanentSlimmingTargets,
  PHEROMONE_CARD_ID,
  SLIMMING_POTION_ID,
} from "./book-limits.ts";

const MIN_MS = 60 * 1000;
const HOUR_MS = 60 * MIN_MS;

export interface ConsumableSpec {
  cardId: string;
  name: string;
  unitLabel: string;
  baseMax: number;
  needsTarget: "growth_card" | "owned_card" | "wishlist_card" | "widget_card" | "none" | "duel_only";
  effectLine: string;
  actionLabel: string;
  /** Repair time when completely empty (0/max), scaled by ability power (5h .. 24h). */
  maxRepairMs: number;
}

export const CONSUMABLE_SPECS: Readonly<Record<string, ConsumableSpec>> = Object.freeze({
  "032": Object.freeze({
    cardId: "032",
    name: "黄莺糖",
    unitLabel: "颗",
    baseMax: 5,
    needsTarget: "growth_card",
    effectLine: "喂给 1 张卡牌提供经验（随等级提高颗数与经验，用空可在回收屋恢复）",
    actionLabel: "喂食糖果",
    maxRepairMs: 5 * HOUR_MS,
  }),
  "033": Object.freeze({
    cardId: "033",
    name: "荷尔蒙饼干",
    unitLabel: "块",
    baseMax: 10,
    needsTarget: "owned_card",
    effectLine: "令 1 张卡牌所有副词条暂时升至 SS 级（随等级延长持续时间，用空可在回收屋恢复）",
    actionLabel: "服下饼干",
    maxRepairMs: 10 * HOUR_MS,
  }),
  "064": Object.freeze({
    cardId: "064",
    name: "魔女的媚药",
    unitLabel: "粒",
    baseMax: 5,
    needsTarget: "wishlist_card",
    effectLine: "下一包大幅提高指定非 SS 心愿卡牌的出现权重（用空可在回收屋恢复）",
    actionLabel: "亲吻药片",
    maxRepairMs: 7 * HOUR_MS,
  }),
  "065": Object.freeze({
    cardId: "065",
    name: "魔女的回春药",
    unitLabel: "粒",
    baseMax: 3,
    needsTarget: "none",
    effectLine: "当前出战定时卡牌冷却清空并推进一轮；高等级额外推进已装备长蓄力卡与已开始未破壳奇蛋",
    actionLabel: "时光回春",
    maxRepairMs: 12 * HOUR_MS,
  }),
  "066": Object.freeze({
    cardId: "066",
    name: "魔女的瘦身药",
    unitLabel: "剂",
    baseMax: 1,
    needsTarget: "owned_card",
    effectLine: "为指定卡牌赋予或升级原生【扩容】副词条（随等级扩大张数上限与词条阶位）",
    actionLabel: "赋予扩容",
    maxRepairMs: 16 * HOUR_MS,
  }),
  "067": Object.freeze({
    cardId: "067",
    name: "长老的增高药",
    unitLabel: "粒",
    baseMax: 5,
    needsTarget: "owned_card",
    effectLine: "令 1 张卡牌临时等级 +1，可突破当前等级上限（用空可在回收屋恢复）",
    actionLabel: "增高升阶",
    maxRepairMs: 7 * HOUR_MS,
  }),
  "068": Object.freeze({
    cardId: "068",
    name: "长老的精力增强药",
    unitLabel: "粒",
    baseMax: 5,
    needsTarget: "none",
    effectLine: "短时间内，口袋、鱼塘等收获必定双倍，温养和寄信经验也翻倍",
    actionLabel: "精力爆发",
    maxRepairMs: 8 * HOUR_MS,
  }),
  "070": Object.freeze({
    cardId: "070",
    name: "疯狂博士的肌肉增强剂",
    unitLabel: "瓶",
    baseMax: 5,
    needsTarget: "none",
    effectLine: "下场猎人对决无视防壁且首次偷牌多抢 1 张（用空可在回收屋恢复）",
    actionLabel: "饮下增强",
    maxRepairMs: 6 * HOUR_MS,
  }),
  "071": Object.freeze({
    cardId: "071",
    name: "疯狂博士的费洛蒙剂",
    unitLabel: "剂",
    baseMax: 1,
    needsTarget: "none",
    effectLine: "接下来若干个卡包必定额外多开 1 张卡牌（含立体全幅包，用空可在回收屋恢复）",
    actionLabel: "喷洒吸引",
    maxRepairMs: 24 * HOUR_MS,
  }),
  "086": Object.freeze({
    cardId: "086",
    name: "挫折之弓",
    unitLabel: "支箭",
    baseMax: 10,
    needsTarget: "duel_only",
    effectLine: "装备出战后，对决中可射箭施放「离开」100% 安全脱身（用空可在回收屋恢复）",
    actionLabel: "拉弓射箭",
    maxRepairMs: 8 * HOUR_MS,
  }),
  "092": Object.freeze({
    cardId: "092",
    name: "影武者套票",
    unitLabel: "张",
    baseMax: 10,
    needsTarget: "widget_card",
    effectLine: "令定时卡牌立刻就绪，或让长耗时卡牌推进蓄力进度（用空可在回收屋恢复）",
    actionLabel: "撕票代班",
    maxRepairMs: 14 * HOUR_MS,
  }),
});

export const CONSUMABLE_CARD_IDS: readonly string[] = Object.freeze(Object.keys(CONSUMABLE_SPECS));

export function isConsumableCard(cardId: string): boolean {
  return Object.prototype.hasOwnProperty.call(CONSUMABLE_SPECS, String(cardId));
}

export function getConsumableSpec(cardId: string): ConsumableSpec | null {
  return CONSUMABLE_SPECS[String(cardId)] ?? null;
}

export interface ConsumableBookState {
  counters?: Record<string, number>;
  deck?: string[];
  activePresetId?: BookPresetId;
  presets?: Record<BookPresetId, BookPreset>;
  cushionTargetId?: string | null;
  cardExp?: Record<string, number>;
  v5Affixes?: Record<string, { unlocked: Array<{ id: string; rank: string }>; equipped: string[] }>;
  widgets?: Record<string, WidgetStateEntry>;
  altMeter?: { value: number; max: number; lastAccrualAt: number };
  consumables?: Record<string, ConsumableStockEntry>;
  activeOverlays?: ActiveOverlayBuff[];
  slimmingAppliedIds?: string[];
  catalogUnlocked?: string[];
  catalogAltUnlocked?: string[];
}

function recordPermanentCatalog(
  bookState: ConsumableBookState,
  cardId: string,
  hasAltArt: boolean,
): void {
  const id = String(cardId);
  if (!Array.isArray(bookState.catalogUnlocked)) bookState.catalogUnlocked = [];
  if (!bookState.catalogUnlocked.includes(id)) bookState.catalogUnlocked.push(id);
  if (hasAltArt) {
    if (!Array.isArray(bookState.catalogAltUnlocked)) bookState.catalogAltUnlocked = [];
    if (!bookState.catalogAltUnlocked.includes(id)) bookState.catalogAltUnlocked.push(id);
  }
}

export function consumableLevelOf(bookState: ConsumableBookState | null | undefined, cardId: string): number {
  const rawExp = Math.max(0, Math.floor(Number(bookState?.cardExp?.[cardId]) || 0));
  return computeCardLevelById(cardId, rawExp).level;
}

/** Collects all unique card IDs counted against 066's lifetime quota (native + legacy permanent overlays). */
export function collectSlimmingAppliedIds(bookState: ConsumableBookState | null | undefined): string[] {
  const seen = new Set<string>();
  if (Array.isArray(bookState?.slimmingAppliedIds)) {
    for (const id of bookState.slimmingAppliedIds) {
      if (id) seen.add(String(id));
    }
  }
  for (const id of permanentSlimmingTargets(bookState?.activeOverlays)) {
    if (id) seen.add(String(id));
  }
  return [...seen];
}

/**
 * Lossless one-time migration of legacy permanent `slim_zero_page` overlays into
 * native `expand` S sub-affixes in `v5Affixes`:
 *  - If target has a free equipped slot, already has `expand` equipped, or has no other
 *    affixes equipped -> writes/upgrades native `expand S` into `v5Affixes` and removes the legacy overlay.
 *  - If target's equipped slots are already occupied by other affixes -> keeps the legacy
 *    overlay read-only compatible (zero loss of existing affixes!) and records the card in `slimmingAppliedIds`.
 */
export function migrateLegacySlimmingOverlays(
  bookState: ConsumableBookState,
  altCardIds?: Set<string> | Iterable<string>,
): { migratedIds: string[]; keptReadOnlyIds: string[] } {
  const altSet = altCardIds instanceof Set ? altCardIds : new Set(Array.from(altCardIds ?? [], String));
  const overlays = Array.isArray(bookState.activeOverlays) ? bookState.activeOverlays : [];
  const applied = new Set(collectSlimmingAppliedIds(bookState));
  const migratedIds: string[] = [];
  const keptReadOnlyIds: string[] = [];
  const nextOverlays: ActiveOverlayBuff[] = [];

  for (const ov of overlays) {
    if (ov?.kind !== "slim_zero_page" || ov.expiresAt || !ov.targetCardId) {
      nextOverlays.push(ov);
      continue;
    }
    const targetId = String(ov.targetCardId);
    applied.add(targetId);
    const hasAlt = altSet.has(targetId) || Boolean(bookState.catalogAltUnlocked?.includes(targetId));
    const maxSlots = maxSubAffixSlots(hasAlt);
    if (!bookState.v5Affixes || typeof bookState.v5Affixes !== "object") bookState.v5Affixes = {};
    const norm = normalizeCardAffixStateV5(bookState.v5Affixes[targetId] as never, hasAlt);
    const hasExpandEquipped = norm.equipped.includes("expand");
    const hasFreeSlot = norm.equipped.length < maxSlots;

    if (hasExpandEquipped || hasFreeSlot) {
      const existingExpand = norm.unlocked.find((a) => a.id === "expand");
      const targetRank: SubAffixRank =
        existingExpand && subAffixRankOrder(existingExpand.rank) > subAffixRankOrder("S")
          ? existingExpand.rank
          : "S";
      const nextUnlocked = [
        ...norm.unlocked.filter((a) => a.id !== "expand"),
        { id: "expand" as SubAffixId, rank: targetRank },
      ];
      const nextEquipped = hasExpandEquipped ? [...norm.equipped] : [...norm.equipped, "expand" as SubAffixId];
      bookState.v5Affixes[targetId] = normalizeCardAffixStateV5(
        { unlocked: nextUnlocked, equipped: nextEquipped },
        hasAlt,
      );
      migratedIds.push(targetId);
    } else {
      keptReadOnlyIds.push(targetId);
      nextOverlays.push(ov);
    }
  }

  bookState.activeOverlays = nextOverlays;
  if (applied.size > 0) {
    bookState.slimmingAppliedIds = [...applied];
  }
  return { migratedIds, keptReadOnlyIds };
}

/** Computes max capacity for a consumable card including level growth and `capacity` sub-affix bonus. */
export function maxConsumableCharges(cardId: string, capacityBonus = 0, level = 1): number {
  const spec = getConsumableSpec(cardId);
  if (!spec) return 0;
  const levelBase = resolveCardConsumableCap(cardId, level, spec.baseMax);
  if (isSingleBottleConsumable(cardId)) return levelBase;
  return levelBase + Math.max(0, Math.floor(Number(capacityBonus) || 0));
}

/** Ensures an owned consumable card has a valid stock entry (used on draw & migration). */
export function ensureConsumableStock(
  bookState: ConsumableBookState,
  cardId: string,
  opts: { capacityBonus?: number; hasAltArt?: boolean; now?: number; level?: number } = {},
): ConsumableStockEntry | null {
  const spec = getConsumableSpec(cardId);
  if (!spec) return null;
  const id = spec.cardId;
  const lv = Number.isFinite(Number(opts.level)) && Number(opts.level) >= 1
    ? Math.floor(Number(opts.level))
    : consumableLevelOf(bookState, id);
  const max = maxConsumableCharges(id, opts.capacityBonus ?? 0, lv);
  if (!bookState.consumables || typeof bookState.consumables !== "object") {
    bookState.consumables = {};
  }
  const existing = bookState.consumables[id];
  if (existing && typeof existing === "object") {
    if (isSingleBottleConsumable(id)) {
      existing.max = max;
      existing.remaining = Math.max(0, Math.min(max, Math.floor(Number(existing.remaining) || 0)));
    } else {
      existing.max = opts.capacityBonus !== undefined ? max : Math.max(max, Math.floor(Number(existing.max) || max));
      existing.remaining = Math.max(0, Math.min(existing.max, Math.floor(Number(existing.remaining) || 0)));
    }
    recordPermanentCatalog(bookState, id, Boolean(opts.hasAltArt));
    return existing;
  }
  const created: ConsumableStockEntry = {
    remaining: max,
    max,
    lockedByRepair: false,
  };
  bookState.consumables[id] = created;
  recordPermanentCatalog(bookState, id, Boolean(opts.hasAltArt));
  return created;
}

/** Called whenever a player draws a consumable card: refills stock to full max! */
export function onConsumableCardDrawn(
  bookState: ConsumableBookState,
  cardId: string,
  opts: { capacityBonus?: number; variant?: "normal" | "alt" | string; now?: number; level?: number } = {},
): ConsumableStockEntry | null {
  const spec = getConsumableSpec(cardId);
  if (!spec) return null;
  const id = spec.cardId;
  const lv = Number.isFinite(Number(opts.level)) && Number(opts.level) >= 1
    ? Math.floor(Number(opts.level))
    : consumableLevelOf(bookState, id);
  const max = maxConsumableCharges(id, opts.capacityBonus ?? 0, lv);
  if (!bookState.consumables || typeof bookState.consumables !== "object") {
    bookState.consumables = {};
  }
  const prev = bookState.consumables[id];
  const effectiveMax = isSingleBottleConsumable(id)
    ? max
    : opts.capacityBonus !== undefined
      ? max
      : Math.max(max, Math.floor(Number(prev?.max) || max));
  if (prev?.lockedByRepair) {
    prev.max = effectiveMax;
    recordPermanentCatalog(bookState, id, opts.variant === "alt");
    return prev;
  }
  const entry: ConsumableStockEntry = {
    remaining: effectiveMax,
    max: effectiveMax,
    lockedByRepair: false,
  };
  bookState.consumables[id] = entry;
  recordPermanentCatalog(bookState, id, opts.variant === "alt");
  return entry;
}

export function isLockedByRepairShop(bookState: ConsumableBookState, cardId: string): boolean {
  const id = String(cardId);
  if (bookState.consumables?.[id]?.lockedByRepair) return true;
  const shop = bookState.widgets?.["036"]?.custom;
  return Boolean(shop?.repairTargetId && String(shop.repairTargetId) === id);
}

export function clearObsoleteSlimmingRepair(_bookState: ConsumableBookState): void {
  // Intentionally empty: 066 and 071 repair jobs are valid.
}

/**
 * Computes 036 Repair Shop duration based on ability power (spec.maxRepairMs) and missing ratio.
 * Speed scales cleanly with 036 level & speed auras (no artificial 40% speed floor).
 */
export function computeRepairDurationMs(
  cardId: string,
  remaining: number,
  max: number,
  speedMult = 1,
): number {
  const spec = getConsumableSpec(cardId);
  if (!spec) return 4 * HOUR_MS;
  const safeMax = Math.max(1, Math.floor(max));
  const safeRem = Math.max(0, Math.min(safeMax, Math.floor(remaining)));
  const missing = Math.max(1, safeMax - safeRem);
  let rawMs: number;
  if (safeMax === 1) {
    rawMs = spec.maxRepairMs;
  } else {
    const floorMs = Math.min(spec.maxRepairMs, Math.max(2 * HOUR_MS, Math.round(spec.maxRepairMs * 0.35)));
    const stepRatio = Math.min(1, (missing - 1) / Math.max(1, safeMax - 1));
    rawMs = Math.round(floorMs + stepRatio * Math.max(0, spec.maxRepairMs - floorMs));
  }
  return Math.max(MIN_MS, Math.round(rawMs / Math.max(0.5, Number(speedMult) || 1)));
}

function pushOverlay(bookState: ConsumableBookState, overlay: ActiveOverlayBuff): void {
  if (!Array.isArray(bookState.activeOverlays)) bookState.activeOverlays = [];
  bookState.activeOverlays = bookState.activeOverlays.filter((o) => o.id !== overlay.id);
  bookState.activeOverlays.push(overlay);
}

export interface UseConsumableResult {
  ok: boolean;
  cardId: string;
  remaining: number;
  max: number;
  depleted: boolean;
  statusText: string;
  coinsDelta: number;
  eventProgressDelta: number;
  expAwards: Array<{ cardId: string; amount: number; leveledUp: boolean; newLevel: number }>;
  collectionDelta: Array<{ cardId: string; variant: "normal" | "alt"; delta: number }>;
}

/**
 * Executes 1 charge of any consumable card.
 * Enforces repair-lock guard, applies level-scaled effect, and preserves empty bottle (0/max) for 036 repair.
 */
export function useConsumableCard(
  bookState: ConsumableBookState,
  payload: { cardId: string; targetCardId?: string | null; inDuel?: boolean; replaceSlotIndex?: number | null },
  ctx: {
    now?: number;
    random?: () => number;
    ownedCardIds?: Set<string> | string[];
    altCardIds?: Set<string> | string[];
    /** Active Book! slots. Consumables may be used from hand, but their area effects only touch equipped cards. */
    activeCardIds?: Set<string> | string[];
    /** Live per-card production speed/capacity, used to reject no-op timer targets. */
    widgetLevels?: Record<string, number>;
    widgetSpeeds?: Record<string, number>;
    widgetCapacities?: Record<string, number>;
    collection?: Record<string, number>;
    growthMult?: number;
    targetInsightMult?: number;
    /** Flat v4-unit adjacency bonus supplied by 016's left/right neighbors. */
    growthExpBonus?: number;
    effectiveLevel?: number;
  } = {},
): UseConsumableResult {
  const now = Number.isFinite(Number(ctx.now)) ? Number(ctx.now) : Date.now();
  const random = typeof ctx.random === "function" ? ctx.random : Math.random;
  const cardId = String(payload.cardId || "");
  const spec = getConsumableSpec(cardId);
  if (!spec) {
    throw Object.assign(new Error("该卡牌不是消耗品"), { code: "NOT_CONSUMABLE", status: 400 });
  }
  const ownedSet = ctx.ownedCardIds instanceof Set ? ctx.ownedCardIds : new Set(ctx.ownedCardIds || []);
  const altSet = ctx.altCardIds instanceof Set ? ctx.altCardIds : new Set(ctx.altCardIds || []);
  const recordedSet = new Set<string>([
    ...ownedSet,
    ...(Array.isArray(bookState.catalogUnlocked) ? bookState.catalogUnlocked.map(String) : []),
  ]);
  if (!ownedSet.has(cardId)) {
    throw Object.assign(new Error(`你当前没有可用的「${spec.name}」`), { code: "CONSUMABLE_NOT_OWNED", status: 409 });
  }
  if (isLockedByRepairShop(bookState, cardId)) {
    throw Object.assign(new Error(`「${spec.name}」正在回收屋修复中，暂不可使用`), {
      code: "CONSUMABLE_LOCKED_REPAIR",
      status: 409,
    });
  }
  if (spec.needsTarget === "duel_only" && !payload.inDuel) {
    throw Object.assign(new Error("「挫折之弓」需在猎人对决中拉弓施放"), {
      code: "CONSUMABLE_DUEL_ONLY",
      status: 409,
    });
  }

  const effectiveLv = Number.isFinite(Number(ctx.effectiveLevel)) && Number(ctx.effectiveLevel) >= 1
    ? Math.floor(Number(ctx.effectiveLevel))
    : consumableLevelOf(bookState, cardId);

  const targetLevelOf = (id: string) => ctx.widgetLevels?.[id] ?? consumableLevelOf(bookState, id);
  const targetId = payload.targetCardId ? String(payload.targetCardId) : null;
  let slimmingNextRank: SubAffixRank | null = null;
  const slimTier = slimmingTierForLevel(effectiveLv);
  if (cardId === SLIMMING_POTION_ID) {
    const targetCard = targetId ? getCatalogCard(targetId) : null;
    if (!targetId || !ownedSet.has(targetId) || !isGameDeckCard(targetCard) || !canSlimCard(targetId)) {
      throw Object.assign(new Error("请选择一张已收录且可入册的卡牌服下瘦身药"), {
        code: "INVALID_TARGET",
        status: 400,
      });
    }
    const targetHasAlt = altSet.has(targetId) || Boolean(bookState.catalogAltUnlocked?.includes(targetId));
    const normAffix = normalizeCardAffixStateV5(bookState.v5Affixes?.[targetId] as never, targetHasAlt);
    const existingExpand = normAffix.unlocked.find((a) => a.id === "expand");
    if (!existingExpand) {
      slimmingNextRank = slimTier.baseGrantRank;
    } else if (existingExpand.rank === "A" && subAffixRankOrder(slimTier.maxRank) >= subAffixRankOrder("S")) {
      slimmingNextRank = "S";
    } else if (existingExpand.rank === "S" && slimTier.maxRank === "SS") {
      slimmingNextRank = "SS";
    } else {
      throw Object.assign(
        new Error(`「${targetCard?.name || targetId}」已拥有扩容 ${existingExpand.rank}，升级瘦身药后可继续提升阶位`),
        {
          code: "SLIMMING_TARGET_DUPLICATE",
          status: 409,
        },
      );
    }
    const appliedIds = collectSlimmingAppliedIds(bookState);
    if (!appliedIds.includes(targetId) && appliedIds.length >= slimTier.maxTargets) {
      throw Object.assign(
        new Error(`当前等级（Lv.${effectiveLv}）瘦身药最多作用于 ${slimTier.maxTargets} 张卡牌，升级可提高上限`),
        {
          code: "SLIMMING_TARGET_LIMIT",
          status: 409,
        },
      );
    }
  }

  // 033 only raises ranks that are already equipped. Resolve this before the
  // stock lookup so a target with no effective affix cannot consume a cookie
  // or leave behind a no-op overlay.
  if (cardId === "033") {
    const targetCard = targetId ? getCatalogCard(targetId) : null;
    if (!targetId || !ownedSet.has(targetId) || !isGameDeckCard(targetCard)) {
      throw Object.assign(new Error("请选择一张可入册卡牌服下荷尔蒙饼干"), { code: "INVALID_TARGET", status: 400 });
    }
    const targetHasAlt = altSet.has(targetId) || Boolean(bookState.catalogAltUnlocked?.includes(targetId));
    const targetAffixes = normalizeCardAffixStateV5(bookState.v5Affixes?.[targetId] as never, targetHasAlt);
    const hasUpgradeableAffix = targetAffixes.equipped.some((id) =>
      targetAffixes.unlocked.some((affix) => affix.id === id && affix.rank !== "SS"),
    );
    if (!hasUpgradeableAffix) {
      throw Object.assign(new Error("请选择一张至少有 1 条未达 SS 的已装备副词条卡牌，荷尔蒙饼干才会生效。"), {
        code: "INVALID_AFFIX_TARGET",
        status: 409,
      });
    }
  }

  const subMods = evaluateCardSubAffixMods(bookState.v5Affixes?.[cardId] as never, altSet.has(cardId));
  const stock = ensureConsumableStock(bookState, cardId, {
    capacityBonus: subMods.capacityBonus,
    hasAltArt: altSet.has(cardId),
    now,
    level: effectiveLv,
  })!;
  if (stock.remaining <= 0) {
    throw Object.assign(
      new Error(`「${spec.name}」当前为空（0/${stock.max}），可放入「036 回收屋」缓慢恢复，或再抽到同类卡直接补满`),
      {
        code: "CONSUMABLE_DEPLETED",
        status: 409,
      },
    );
  }

  let statusText = "";
  let coinsDelta = 0;
  let eventProgressDelta = 0;
  const expAwards: UseConsumableResult["expAwards"] = [];

  switch (cardId) {
    case "032": {
      const targetCard = targetId ? getCatalogCard(targetId) : null;
      if (!targetId || !ownedSet.has(targetId) || targetId === "032" || !isGameDeckCard(targetCard)) {
        throw Object.assign(new Error("请选择一张已收录的成长卡牌喂食黄莺糖"), {
          code: "INVALID_TARGET",
          status: 400,
        });
      }
      const before = computeCardLevelById(targetId, Number(bookState.cardExp?.[targetId]) || 0);
      if (before.maxed) {
        throw Object.assign(new Error("这张卡已满级，请选择另一张卡喂糖。"), { code: "INVALID_EXP_TARGET", status: 409 });
      }
      const candy = candyGrantForLevel(effectiveLv);
      const rolledBase = candy.base + (candy.bonusChance > 0 && random() < candy.bonusChance ? candy.bonusAmount : 0);
      const insight = ctx.targetInsightMult ??
        evaluateCardSubAffixMods(bookState.v5Affixes?.[targetId] as never, altSet.has(targetId)).growthMult;
      const award = carryExperience(
        bookState,
        targetId,
        rolledBase,
        insight * (Number(ctx.growthMult) || 1),
        Number(ctx.growthExpBonus) || 0,
      );
      const beforeLv = before.level;
      const credit = creditCardExperience(bookState, targetId, award);
      const actualGain = credit.gain;
      const afterLv = credit.level;
      expAwards.push({ cardId: targetId, amount: actualGain, leveledUp: afterLv > beforeLv, newLevel: afterLv });
      const tName = getCatalogCard(targetId)?.name || targetId;
      statusText = `喂食黄莺糖，「${tName}」经验 +${actualGain}${afterLv > beforeLv ? `，升至 Lv.${afterLv}！` : ""}`;
      break;
    }
    case "033": {
      const targetCard = targetId ? getCatalogCard(targetId) : null;
      if (!targetId || !ownedSet.has(targetId) || !isGameDeckCard(targetCard)) {
        throw Object.assign(new Error("请选择一张可入册卡牌服下荷尔蒙饼干"), { code: "INVALID_TARGET", status: 400 });
      }
      const hours = Math.round(resolveCardLevelValue("033", effectiveLv, 24));
      const tName = getCatalogCard(targetId)?.name || targetId;
      pushOverlay(bookState, {
        id: `cookie-${targetId}`,
        cardId: "033",
        kind: "cookie_max_affix",
        label: `饼干满阶 · ${tName}`,
        detail: `${hours} 小时内「${tName}」所有副词条暂升至 SS 级`,
        accent: "pink",
        targetCardId: targetId,
        expiresAt: now + hours * HOUR_MS,
      });
      statusText = `「${tName}」吃下荷尔蒙饼干，${hours} 小时内所有副词条升至 SS 级！`;
      break;
    }
    case "064": {
      if (!targetId) {
        throw Object.assign(new Error("请选择一张非 SS 心愿卡牌"), { code: "INVALID_TARGET", status: 400 });
      }
      const cat = getCatalogCard(targetId);
      const blockedReserved = RESERVED_EVENT_CARD_IDS.has(targetId) && !recordedSet.has(targetId);
      if (!cat || cat.type === "gm" || cat.type === "spell" || cat.rank === "SS" || blockedReserved) {
        throw Object.assign(new Error("魔女的媚药只能锁定可抽取的非 SS 卡牌"), { code: "INVALID_TARGET", status: 400 });
      }
      const weightMult = Math.round(resolveCardLevelValue("064", effectiveLv, 8));
      pushOverlay(bookState, {
        id: "love-potion-wishlist",
        cardId: "064",
        kind: "love_potion_wishlist",
        label: `媚药心愿 · ${cat.name}`,
        detail: `下一包「${cat.name}」出现权重 ×${weightMult}`,
        accent: "pink",
        targetCardId: targetId,
        chargesLeft: 1,
        value: weightMult,
      });
      statusText = `亲吻魔女的媚药：下一包「${cat.name}」出现权重提升至 ×${weightMult}！`;
      break;
    }
    case "065": {
      const shortAccrualBoostMs: Record<string, number> = {
        "022": 5 * MIN_MS,
        "046": 6 * MIN_MS,
        "009": 5 * MIN_MS,
        "069": 5 * MIN_MS,
        "078": 5 * MIN_MS,
        "093": 6 * MIN_MS,
        "673": 5 * MIN_MS,
        "006": 4 * MIN_MS,
        "008": 4 * MIN_MS,
        "003": 6 * MIN_MS,
        "023": 8 * MIN_MS,
        "059": 10 * MIN_MS,
      };
      const longBoostPct = Math.max(0, Math.round(resolveCardLevelValue("065", effectiveLv, 0)));
      const activeIds = new Set<string>(
        Array.from(
          ctx.activeCardIds ?? (Array.isArray(bookState.deck) ? bookState.deck : []),
          String,
        ),
      );
      const speedOf = (wid: string) => Math.max(0.5, Number(ctx.widgetSpeeds?.[wid]) || 1);
      const canAdvance = (wid: string): boolean => {
        if (wid === "065" || !activeIds.has(wid)) return false;
        const w = bookState.widgets?.[wid];
        const speed = speedOf(wid);

        if (wid === "004") {
          const meter = bookState.altMeter;
          const max = Math.max(1, Math.floor(Number(meter?.max) || 100));
          const value = Math.max(0, Math.min(max, Math.floor(Number(meter?.value) || 0)));
          const anchor = Number(meter?.lastAccrualAt);
          const live = value + (Number.isFinite(anchor) && anchor > 0
            ? Math.max(0, now - anchor) / MIN_MS * 2 * speed
            : 0);
          const burstActive = (bookState.activeOverlays || []).some(
            (overlay) => overlay.kind === "spring_alt_burst" && (!overlay.expiresAt || overlay.expiresAt > now),
          );
          return !burstActive && live < max;
        }

        // The two sanctuary-only helpers (029/036) use arrival/repair anchors;
        // the old generic pausedElapsedMs write never advanced either one.
        if (PAUSE_PRESERVE_CARD_IDS.has(wid)) {
          if (MASTER_EGG_SET.has(wid)) {
            const progress = eggProgressOf(bookState, wid, w);
            return Boolean(
              longBoostPct > 0 &&
              w &&
              !w.hatched &&
              progress > 0 &&
              progress < EGG_HATCH_EXP,
            );
          }
          const duration = sanctuaryDurationMs(wid, targetLevelOf(wid));
          if (!duration || !w || longBoostPct <= 0) return false;
          const elapsed = evaluateSanctuaryElapsedMs({
            now,
            anchor: Number(w.accrualAt) || now,
            pausedElapsedMs: Number(w.custom?.pausedElapsedMs) || 0,
            effectiveSpeed: speed,
          });
          return elapsed > 0 && elapsed < duration;
        }

        // A cooldown card must have a real started entry; do not create a
        // blank entry solely because it is equipped.
        if (!w) return false;
        if ((Number(w.cooldownUntil) || 0) > now) return true;
        const stepMs = shortAccrualBoostMs[wid];
        if (!stepMs) return false;
        const interval = Math.max(1_000, Math.round(stepMs / speed));
        const anchor = Number(w.accrualAt) || now;
        const elapsed = Math.max(0, now - anchor);
        if (wid === "003" || wid === "023") return elapsed < interval;
        if (wid === "006") {
          const staged = Number((w.custom?.stagedValue as { units?: unknown } | undefined)?.units) || 0;
          return Math.max(Number(w.charges) || 0, staged) + Math.floor(elapsed / interval) < 6;
        }
        if (wid === "008") {
          const fish = Math.max(0, Math.floor(Number(w.custom?.fishCount) || 0));
          if (fish <= 0) return false;
          return stagedOutput("008", w, now, interval, 1).fish < POND_CAP;
        }
        if (wid === "059") {
          const stored = Math.min(20, Math.floor((Number(w.custom?.storedMin) || 0) + elapsed / (2 * MIN_MS)));
          return stored < 20;
        }
        if (cardRegistry.isChargeAccrualCard(wid)) {
          const cap = Math.max(1, Number(ctx.widgetCapacities?.[wid]) || 3);
          const pending = readChargeAccrualLedger(w)?.units || 0;
          return pending + Math.max(0, Math.floor(Number(w.charges) || 0)) + Math.floor(elapsed / interval) < cap;
        }
        return false;
      };
      const ids = new Set<string>([...activeIds].filter(canAdvance));
      // Journey story rewards use this primitive outside the Book! widget
      // route (there is no activeCardIds context). They still consume a real
      // potion for the story, while a Book! click always supplies the active
      // set and must refuse a no-op.
      if (ids.size === 0 && ctx.activeCardIds !== undefined) {
        throw Object.assign(new Error("当前出战没有可回春的定时卡牌或未完成长蓄力。"), {
          code: "NO_REVIVE_TARGET",
          status: 409,
        });
      }
      if (!bookState.widgets || typeof bookState.widgets !== "object") bookState.widgets = {};
      for (const wid of ids) {
        if (wid === "065") continue;
        if (PAUSE_PRESERVE_CARD_IDS.has(wid)) {
          // Master Eggs are manual 12-cell meters, not sanctuary clocks. Only a
          // started, equipped, unhatched egg receives the fractional cell push;
          // keeping the fraction in `progress` lets repeated potions add up.
          if (MASTER_EGG_SET.has(wid)) {
            const egg = bookState.widgets[wid];
            const currentProgress = eggProgressOf(bookState, wid, egg);
            if (!egg || egg.hatched || currentProgress <= 0 || currentProgress >= EGG_HATCH_EXP || longBoostPct <= 0) continue;
            const nextProgress = Number(Math.min(
              EGG_HATCH_EXP,
              currentProgress + (EGG_HATCH_EXP * longBoostPct) / 100,
            ).toFixed(6));
            egg.progress = nextProgress;
            continue;
          }
          if (longBoostPct > 0) {
            const w = bookState.widgets[wid] || {
              cardId: wid,
              progress: 0,
              charges: 0,
              accrualAt: now,
              cooldownUntil: 0,
              custom: {},
            };
            bookState.widgets[wid] = w;
            const custom = { ...(w.custom || {}) };
            const boostMs = sanctuaryBoostMs(wid, longBoostPct / 100, targetLevelOf(wid));
            if (boostMs > 0) {
              custom.pausedElapsedMs = (Number(custom.pausedElapsedMs) || 0) + boostMs;
            }
            w.custom = custom;
          }
          continue;
        }
        const entry = bookState.widgets[wid] || {
          cardId: wid,
          progress: 0,
          charges: 0,
          accrualAt: now,
          cooldownUntil: 0,
          custom: {},
        };
        bookState.widgets[wid] = entry;
        entry.cooldownUntil = 0;
        const stepMs = shortAccrualBoostMs[wid];
        if (stepMs) {
          const anchor = Number(entry.accrualAt) || now;
          entry.accrualAt = Math.min(anchor, now) - stepMs;
        }
        if (wid === "004") {
          const meter = bookState.altMeter ?? { value: 0, max: 100, lastAccrualAt: now };
          bookState.altMeter = {
            ...meter,
            value: Math.min(meter.max, Math.floor(meter.value) + 25),
            lastAccrualAt: meter.lastAccrualAt || now,
          };
        }
      }
      statusText =
        longBoostPct > 0
          ? `服下魔女的回春药：当前出战定时卡牌冷却清空并推进一轮，已装备长蓄力卡与已开始未破壳奇蛋进度 +${longBoostPct}%！`
          : "服下魔女的回春药：当前出战定时卡牌冷却清空并立刻推进一轮！";
      break;
    }
    case "066": {
      const safeTarget = targetId!;
      const tName = getCatalogCard(safeTarget)?.name || safeTarget;
      const targetHasAlt = altSet.has(safeTarget) || Boolean(bookState.catalogAltUnlocked?.includes(safeTarget));
      const maxSlots = maxSubAffixSlots(targetHasAlt);
      if (!bookState.v5Affixes || typeof bookState.v5Affixes !== "object") bookState.v5Affixes = {};
      const norm = normalizeCardAffixStateV5(bookState.v5Affixes[safeTarget] as never, targetHasAlt);
      const grantedRank: SubAffixRank = slimmingNextRank ?? slimTier.baseGrantRank;
      const nextUnlocked = [
        ...norm.unlocked.filter((a) => a.id !== "expand"),
        { id: "expand" as SubAffixId, rank: grantedRank },
      ];
      let nextEquipped = [...norm.equipped];
      if (!nextEquipped.includes("expand")) {
        if (nextEquipped.length < maxSlots) {
          nextEquipped.push("expand");
        } else {
          const rawIdx = payload.replaceSlotIndex;
          const idx =
            rawIdx !== null && rawIdx !== undefined && Number.isInteger(Number(rawIdx)) && Number(rawIdx) >= 0 && Number(rawIdx) < nextEquipped.length
              ? Number(rawIdx)
              : nextEquipped.length - 1;
          nextEquipped[idx] = "expand";
        }
      }
      bookState.v5Affixes[safeTarget] = normalizeCardAffixStateV5(
        { unlocked: nextUnlocked, equipped: nextEquipped },
        targetHasAlt,
      );
      // Clean up any legacy slim_zero_page overlay on this card now that native expand is applied.
      if (Array.isArray(bookState.activeOverlays)) {
        bookState.activeOverlays = bookState.activeOverlays.filter(
          (ov) => !(ov.kind === "slim_zero_page" && String(ov.targetCardId) === safeTarget),
        );
      }
      const nextApplied = new Set(collectSlimmingAppliedIds(bookState));
      nextApplied.add(safeTarget);
      bookState.slimmingAppliedIds = [...nextApplied];
      const desc =
        grantedRank === "SS"
          ? "不占书页且 Book! 容量 +1 页"
          : grantedRank === "S"
            ? "不占书页"
            : "仅占半页";
      statusText = `「${tName}」服下魔女的瘦身药，获得原生【扩容 ${grantedRank}】副词条（${desc}）！`;
      break;
    }
    case "067": {
      const targetCard = targetId ? getCatalogCard(targetId) : null;
      if (!targetId || !ownedSet.has(targetId) || !isGameDeckCard(targetCard)) {
        throw Object.assign(new Error("请选择一张可入册卡牌服下增高药"), { code: "INVALID_TARGET", status: 400 });
      }
      const hours = Math.round(resolveCardLevelValue("067", effectiveLv, 24));
      const tName = getCatalogCard(targetId)?.name || targetId;
      pushOverlay(bookState, {
        id: `tall-${targetId}`,
        cardId: "067",
        kind: "tall_plus_level",
        label: `增高 +1 级 · ${tName}`,
        detail: `${hours} 小时内「${tName}」临时等级 +1`,
        accent: "sun",
        targetCardId: targetId,
        expiresAt: now + hours * HOUR_MS,
      });
      statusText = `「${tName}」服下增高药，${hours} 小时内临时等级 +1！`;
      break;
    }
    case "068": {
      const minutes = Math.round(resolveCardLevelValue("068", effectiveLv, 10));
      pushOverlay(bookState, {
        id: "elder-vigor-burst",
        cardId: "068",
        kind: "vigor_double_trigger",
        label: "精力爆发 · 收获双倍",
        detail: `${minutes} 分钟内，口袋、鱼塘等收获必定双倍，温养和寄信经验也翻倍`,
        accent: "coral",
        expiresAt: now + minutes * MIN_MS,
      });
      statusText = `精力增强药生效！接下来 ${minutes} 分钟，口袋、鱼塘等收获必定双倍，温养和寄信经验也翻倍。`;
      break;
    }
    case "070": {
      const winCoins = Math.max(0, Math.round(resolveCardLevelValue("070", effectiveLv, 0)));
      pushOverlay(bookState, {
        id: "muscle-duel-boost",
        cardId: "070",
        kind: "muscle_duel_boost",
        label: "肌肉增强 · 破壁多偷",
        detail:
          winCoins > 0
            ? `下一场猎人对决无视防壁，首次偷牌多抢 +1 张，获胜额外获得 +${winCoins} 金币`
            : "下一场猎人对决无视防壁，首次偷牌多抢 +1 张",
        accent: "coral",
        chargesLeft: 1,
        value: winCoins,
      });
      statusText =
        winCoins > 0
          ? `饮下肌肉增强剂：下一场猎人对决无视防壁、首偷多抢 +1 张，获胜再奖 +${winCoins} 金币！`
          : "饮下肌肉增强剂：下一场猎人对决无视防壁且首偷多抢 +1 张！";
      break;
    }
    case "071": {
      const pher = pheromonePacksForLevel(effectiveLv);
      const packsGranted = pher.base + (pher.bonusChance > 0 && random() < pher.bonusChance ? 1 : 0);
      const existing = bookState.activeOverlays?.find((o) => o.kind === "pheromone_extra_draw");
      const nextCharges = (existing?.chargesLeft || 0) + packsGranted;
      pushOverlay(bookState, {
        id: "pheromone-extra-draw",
        cardId: "071",
        kind: "pheromone_extra_draw",
        label: `费洛蒙 · 多开 (${nextCharges}包)`,
        detail: `接下来 ${nextCharges} 个卡包必定额外多开 +1 张卡（含立体全幅包）`,
        accent: "pink",
        chargesLeft: nextCharges,
      });
      statusText =
        nextCharges > packsGranted
          ? `喷洒 1 剂费洛蒙剂：多开效果已叠加至接下来 ${nextCharges} 个卡包（含立体全幅包）！`
          : `喷洒 1 剂费洛蒙剂：下 ${packsGranted} 个卡包必定额外多开 +1 张卡（含立体全幅包）！`;
      break;
    }
    case "086": {
      const escapeCoins = Math.max(0, Math.round(resolveCardLevelValue("086", effectiveLv, 0)));
      coinsDelta = escapeCoins;
      statusText =
        escapeCoins > 0
          ? `拉满挫折之弓射出「离开」之箭，安全脱身并回收 +${escapeCoins} 金币！`
          : "拉满挫折之弓射出「离开」之箭，带着战利品安全脱身！";
      break;
    }
    case "092": {
      const targetCard = targetId ? getCatalogCard(targetId) : null;
      const activeIds = new Set<string>(
        Array.from(ctx.activeCardIds ?? (Array.isArray(bookState.deck) ? bookState.deck : []), String),
      );
      const targetEntry = targetId ? bookState.widgets?.[targetId] : undefined;
      const targetSpeed = Math.max(0.5, Number(ctx.widgetSpeeds?.[targetId || ""]) || 1);
      const shortCycleMs: Record<string, number> = {
        ...cardRegistry.deriveShortAccrualIntervals(),
        "006": 4 * MIN_MS,
        "008": 4 * MIN_MS,
        "003": 6 * MIN_MS,
        "023": 8 * MIN_MS,
        "059": 10 * MIN_MS,
      };
      const canAdvanceTarget = Boolean(
        targetId &&
        targetCard &&
        ownedSet.has(targetId) &&
        activeIds.has(targetId) &&
        targetId !== cardId &&
        targetCard.type !== "gm" &&
        targetCard.type !== "spell" &&
        !PASSIVE_DECK_CARD_IDS.has(targetId) &&
        !isConsumableCard(targetId) &&
        (
          targetId === "004"
            ? (() => {
                const meter = bookState.altMeter;
                const max = Math.max(1, Math.floor(Number(meter?.max) || 100));
                const value = Math.max(0, Math.min(max, Math.floor(Number(meter?.value) || 0)));
                const anchor = Number(meter?.lastAccrualAt);
                const live = value + (Number.isFinite(anchor) && anchor > 0
                  ? Math.max(0, now - anchor) / MIN_MS * 2 * targetSpeed
                  : 0);
                const burstActive = (bookState.activeOverlays || []).some(
                  (overlay) => overlay.kind === "spring_alt_burst" && (!overlay.expiresAt || overlay.expiresAt > now),
                );
                return !burstActive && live < max;
              })()
            : targetId === "029"
              ? Boolean(targetEntry?.custom?.reservedCardId && Number(targetEntry.custom.arriveAt) > now)
              : targetId === "036"
                ? Boolean(targetEntry?.custom?.repairTargetId && Number(targetEntry.custom.repairUntil) > now)
                : PAUSE_PRESERVE_CARD_IDS.has(targetId)
                  ? (() => {
                      if (MASTER_EGG_SET.has(targetId)) {
                        const progress = eggProgressOf(bookState, targetId, targetEntry);
                        return !targetEntry?.hatched && progress > 0 && progress < EGG_HATCH_EXP;
                      }
                      if (!targetEntry) return false;
                      const duration = sanctuaryDurationMs(targetId, targetLevelOf(targetId));
                      if (!duration) return false;
                      const elapsed = evaluateSanctuaryElapsedMs({
                        now,
                        anchor: Number(targetEntry.accrualAt) || now,
                        pausedElapsedMs: Number(targetEntry.custom?.pausedElapsedMs) || 0,
                        effectiveSpeed: targetSpeed,
                      });
                      return elapsed > 0 && elapsed < duration;
                    })()
                  : (() => {
                      if (!targetEntry) return false;
                      if ((Number(targetEntry.cooldownUntil) || 0) > now) return true;
                      const baseInterval = shortCycleMs[targetId];
                      if (!baseInterval) return false;
                      const interval = Math.max(1_000, Math.round(baseInterval / targetSpeed));
                      const anchor = Number(targetEntry.accrualAt) || now;
                      const elapsed = Math.max(0, now - anchor);
                      if (targetId === "003" || targetId === "023") return elapsed < interval;
                      if (targetId === "006") {
                        const staged = Number((targetEntry.custom?.stagedValue as { units?: unknown } | undefined)?.units) || 0;
                        return Math.max(Number(targetEntry.charges) || 0, staged) + Math.floor(elapsed / interval) < 6;
                      }
                      if (targetId === "008") {
                        const fish = Math.max(0, Math.floor(Number(targetEntry.custom?.fishCount) || 0));
                        return fish > 0 && stagedOutput("008", targetEntry, now, interval, 1).fish < POND_CAP;
                      }
                      if (targetId === "059") {
                        const stored = Math.min(20, Math.floor((Number(targetEntry.custom?.storedMin) || 0) + elapsed / (2 * MIN_MS)));
                        return stored < 20;
                      }
                      if (SHORT_YIELD_CARD_IDS.has(targetId) && cardRegistry.isChargeAccrualCard(targetId)) {
                        const cap = Math.max(1, Number(ctx.widgetCapacities?.[targetId]) || 3);
                        const pending = readChargeAccrualLedger(targetEntry)?.units || 0;
                        return pending + Math.max(0, Math.floor(Number(targetEntry.charges) || 0)) + Math.floor(elapsed / interval) < cap;
                      }
                      return false;
                    })()
        ),
      );
      if (
        !targetId ||
        !targetCard ||
        !canAdvanceTarget
      ) {
        throw Object.assign(new Error("请选择一张已出战、已开始且仍有未完成蓄力或冷却的主动卡牌"), {
          code: "INVALID_TARGET",
          status: 400,
        });
      }
      const boostPct = Math.max(30, Math.round(resolveCardLevelValue("092", effectiveLv, 30)));
      const boostRatio = boostPct / 100;
      if (!bookState.widgets) bookState.widgets = {};
      const w = bookState.widgets[targetId] || {
        cardId: targetId,
        progress: 0,
        charges: 0,
        accrualAt: now,
        cooldownUntil: 0,
        custom: {},
      };
      bookState.widgets[targetId] = w;
      if (targetId === "029" && w.custom?.reservedCardId && Number(w.custom?.arriveAt) > now) {
        const remain = Number(w.custom.arriveAt) - now;
        const shaved = Math.max(MIN_MS, Math.round(remain * boostRatio));
        w.custom = { ...w.custom, arriveAt: Math.max(now, Number(w.custom.arriveAt) - shaved) };
        statusText = `撕下影武者套票代班，「${getCatalogCard(targetId)?.name || targetId}」到货倒计时缩短 ${boostPct}%！`;
      } else if (targetId === "036" && w.custom?.repairTargetId && Number(w.custom?.repairUntil) > now) {
        const remain = Number(w.custom.repairUntil) - now;
        const shaved = Math.max(MIN_MS, Math.round(remain * boostRatio));
        w.custom = { ...w.custom, repairUntil: Math.max(now, Number(w.custom.repairUntil) - shaved) };
        statusText = `撕下影武者套票代班，「${getCatalogCard(targetId)?.name || targetId}」修补倒计时缩短 ${boostPct}%！`;
      } else if (targetId === "004") {
        const meter = bookState.altMeter ?? { value: 0, max: 100, lastAccrualAt: now };
        bookState.altMeter = {
          ...meter,
          value: Math.min(meter.max, Math.floor(meter.value) + Math.round(50 * (boostRatio / 0.3))),
          lastAccrualAt: meter.lastAccrualAt || now,
        };
        statusText = `撕下影武者套票，「美肌温泉」热气大幅蓄满！`;
      } else if (PAUSE_PRESERVE_CARD_IDS.has(targetId)) {
        const custom = { ...(w.custom || {}) };
        const boostMs = sanctuaryBoostMs(targetId, boostRatio, targetLevelOf(targetId));
        custom.pausedElapsedMs = (Number(custom.pausedElapsedMs) || 0) + boostMs;
        if (targetId >= "037" && targetId <= "045") {
          const eggSteps = Math.max(4, Math.round(EGG_HATCH_EXP * boostRatio));
          const before = eggProgressOf(bookState, targetId, w);
          w.progress = Math.min(EGG_HATCH_EXP, before + eggSteps);
          const gained = Number((w.progress - before).toFixed(3));
          if (w.progress >= EGG_HATCH_EXP) w.cooldownUntil = 0;
          statusText = `撕下影武者套票代班，「${getCatalogCard(targetId)?.name || targetId}」奇蛋孵化进度快进 +${gained}/${EGG_HATCH_EXP} 格！`;
        } else {
          statusText = `撕下影武者套票代班，「${getCatalogCard(targetId)?.name || targetId}」蓄力进度快进 +${boostPct}%！`;
        }
        w.custom = custom;
      } else {
        w.cooldownUntil = 0;
        const shortCycleMs: Record<string, number> = {
          ...cardRegistry.deriveShortAccrualIntervals(),
          "006": 4 * MIN_MS, "008": 4 * MIN_MS, "003": 6 * MIN_MS, "023": 8 * MIN_MS, "059": 10 * MIN_MS,
        };
        if (shortCycleMs[targetId]) {
          w.accrualAt = Math.min(Number(w.accrualAt) || now, now) - shortCycleMs[targetId];
        } else {
          w.charges = Math.max(1, (Number(w.charges) || 0) + 1);
        }
        statusText = `撕下影武者套票，「${getCatalogCard(targetId)?.name || targetId}」立刻蓄满就绪！`;
      }
      break;
    }
    default:
      break;
  }

  stock.remaining = Math.max(0, stock.remaining - 1);
  const depleted = stock.remaining <= 0;
  const collectionDelta: UseConsumableResult["collectionDelta"] = [];
  recordPermanentCatalog(bookState, cardId, altSet.has(cardId));

  if (cardId === SLIMMING_POTION_ID && collectSlimmingAppliedIds(bookState).length >= slimTier.maxTargets) {
    statusText += `（当前等级 ${slimTier.maxTargets} 张扩容名额已用满，升级瘦身药可继续扩容）`;
  } else if (depleted) {
    statusText += `（「${spec.name}」已用空，卡牌保留，可放入「036 回收屋」缓慢恢复或再抽到同卡补满）`;
  }

  return {
    ok: true,
    cardId,
    remaining: stock.remaining,
    max: stock.max,
    depleted,
    statusText,
    coinsDelta,
    eventProgressDelta,
    expAwards,
    collectionDelta,
  };
}
