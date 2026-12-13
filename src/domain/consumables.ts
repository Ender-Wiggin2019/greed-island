/* ============================================================================
 * GREED ISLAND v2 — Consumables × 036 Repair Shop Closed-Loop Engine (v6)
 *
 * 12 finite-charge Consumable cards:
 *  - 032 黄莺糖 (5)       : Feed 1 growth card +1 copy progress (multiplied by 悟性!)
 *  - 033 荷尔蒙饼干 (10)  : 24h all affixes on 1 card temporarily upgraded to SS max rank
 *  - 064 魔女的媚药 (5)   : Next pack boosts chosen non-SS regular wishlist card weight ×8
 *  - 065 魔女的回春药 (3) : Instantly clears all active desktop widget CDs & refills 1 short output
 *  - 066 魔女的瘦身药 (5) : 24h target card occupies 0 Book! pages
 *  - 067 长老的增高药 (5) : 24h target card gains temporary Level +1 (even beyond Lv.5 -> Lv.6!)
 *  - 068 长老的精力增强药 (5): 10min manual desktop widget interactions trigger twice
 *  - 070 疯狂博士的肌肉增强剂 (5): Next Hunter Duel pierces walls & first steal grabs +1 extra card
 *  - 071 疯狂博士的费洛蒙剂 (5): Next 3 packs each draw +1 extra card guaranteed
 *  - 086 挫折之弓 (10 支箭): In Duel, spend 1 arrow to cast free 离开 (instant win keeping loot)
 *  - 092 影武者套票 (10 张): Instantly ready any short widget OR advance long sanctuary/egg +30%
 *  - 14170 汽油 (3 瓶)    : 1h target widget speed ×2; OR fuel 091 模型王 -> +200 journey progress!
 *
 * Rules:
 *  - Remaining drops to 0 -> card vanishes from active stock & all presets (ZERO ghost cards),
 *    while permanent dex completion (`catalogUnlocked` / `catalogAltUnlocked`) is NEVER lost!
 *  - Remaining >= 1 and < max -> can be locked into 036 回收屋 for repair (longer when missing more).
 *    While locked inside 036, the card CANNOT be used, destroyed, or fed elsewhere.
 *  - Pulling a duplicate copy of a consumable refills remaining to full max!
 * ============================================================================ */

import type {
  ActiveOverlayBuff,
  BookPreset,
  BookPresetId,
  ConsumableStockEntry,
  WidgetStateEntry,
} from "./types.ts";
import { PAUSE_PRESERVE_CARD_IDS, hasCardTag } from "./card-tags.ts";
import { computeCardLevelFromExp, getCatalogCard } from "./cards-catalog.ts";
import { evaluateCardSubAffixMods } from "./sub-affixes.ts";
import { purgeCardFromAllPresets } from "./book-presets.ts";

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
  /** Repair time when missing all but 1 charge (1h .. 6h scaling smoothly by missing ratio) */
  maxRepairMs: number;
}

export const CONSUMABLE_SPECS: Readonly<Record<string, ConsumableSpec>> = Object.freeze({
  "032": Object.freeze({
    cardId: "032",
    name: "黄莺糖",
    unitLabel: "颗",
    baseMax: 5,
    needsTarget: "growth_card",
    effectLine: "消耗 5 颗：喂给一张卡 经验 +1",
    actionLabel: "喂食糖果",
    maxRepairMs: 3 * HOUR_MS,
  }),
  "033": Object.freeze({
    cardId: "033",
    name: "荷尔蒙饼干",
    unitLabel: "块",
    baseMax: 10,
    needsTarget: "owned_card",
    effectLine: "消耗 10 块：24 小时内 1 张卡全词条升至满阶",
    actionLabel: "服下饼干",
    maxRepairMs: 5 * HOUR_MS,
  }),
  "064": Object.freeze({
    cardId: "064",
    name: "魔女的媚药",
    unitLabel: "粒",
    baseMax: 5,
    needsTarget: "wishlist_card",
    effectLine: "消耗 5 粒：下包心愿非 SS 卡权重 ×8",
    actionLabel: "亲吻药片",
    maxRepairMs: 3 * HOUR_MS,
  }),
  "065": Object.freeze({
    cardId: "065",
    name: "魔女的回春药",
    unitLabel: "粒",
    baseMax: 3,
    needsTarget: "none",
    effectLine: "消耗 3 粒：一键清空全场卡片冷却并推进产出",
    actionLabel: "时光回春",
    maxRepairMs: 4 * HOUR_MS,
  }),
  "066": Object.freeze({
    cardId: "066",
    name: "魔女的瘦身药",
    unitLabel: "粒",
    baseMax: 5,
    needsTarget: "owned_card",
    effectLine: "消耗 5 粒：24 小时内 1 张在岗卡占 0 页",
    actionLabel: "瘦身减页",
    maxRepairMs: 3 * HOUR_MS,
  }),
  "067": Object.freeze({
    cardId: "067",
    name: "长老的增高药",
    unitLabel: "粒",
    baseMax: 5,
    needsTarget: "owned_card",
    effectLine: "消耗 5 粒：24 小时内 1 张卡临时等级 +1",
    actionLabel: "增高升阶",
    maxRepairMs: 3 * HOUR_MS,
  }),
  "068": Object.freeze({
    cardId: "068",
    name: "长老的精力增强药",
    unitLabel: "粒",
    baseMax: 5,
    needsTarget: "none",
    effectLine: "消耗 5 粒：10 分钟内手动互动触发双倍",
    actionLabel: "精力爆发",
    maxRepairMs: 3 * HOUR_MS,
  }),
  "070": Object.freeze({
    cardId: "070",
    name: "疯狂博士的肌肉增强剂",
    unitLabel: "瓶",
    baseMax: 5,
    needsTarget: "none",
    effectLine: "消耗 5 瓶：下场对决无视防壁且首偷多抢 +1 张",
    actionLabel: "饮下增强",
    maxRepairMs: 3 * HOUR_MS,
  }),
  "071": Object.freeze({
    cardId: "071",
    name: "疯狂博士的费洛蒙剂",
    unitLabel: "瓶",
    baseMax: 5,
    needsTarget: "none",
    effectLine: "消耗 5 瓶：下 3 包每包必多开 +1 张卡",
    actionLabel: "喷洒吸引",
    maxRepairMs: 4 * HOUR_MS,
  }),
  "086": Object.freeze({
    cardId: "086",
    name: "挫折之弓",
    unitLabel: "支箭",
    baseMax: 10,
    needsTarget: "duel_only",
    effectLine: "消耗 10 箭：对决中免费放「离开」直胜",
    actionLabel: "拉弓射箭",
    maxRepairMs: 5 * HOUR_MS,
  }),
  "092": Object.freeze({
    cardId: "092",
    name: "影武者套票",
    unitLabel: "张",
    baseMax: 10,
    needsTarget: "widget_card",
    effectLine: "消耗 10 张：短周期卡片立刻就绪或长蓄力推进 30%",
    actionLabel: "撕票代班",
    maxRepairMs: 6 * HOUR_MS,
  }),
  "14170": Object.freeze({
    cardId: "14170",
    name: "汽油",
    unitLabel: "瓶",
    baseMax: 3,
    needsTarget: "widget_card",
    effectLine: "消耗 3 瓶：卡片 1 小时 ×2 速，喂模型王连满 2 层旅途",
    actionLabel: "加注燃料",
    maxRepairMs: 2 * HOUR_MS,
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

/** Computes max capacity for a consumable card including `capacity` sub-affix bonus. */
export function maxConsumableCharges(cardId: string, capacityBonus = 0): number {
  const spec = getConsumableSpec(cardId);
  if (!spec) return 0;
  return spec.baseMax + Math.max(0, Math.floor(Number(capacityBonus) || 0));
}

/** Ensures an owned consumable card has a valid stock entry (used on draw & v5->v6 migration). */
export function ensureConsumableStock(
  bookState: ConsumableBookState,
  cardId: string,
  opts: { capacityBonus?: number; hasAltArt?: boolean } = {},
): ConsumableStockEntry | null {
  const spec = getConsumableSpec(cardId);
  if (!spec) return null;
  const id = spec.cardId;
  const max = maxConsumableCharges(id, opts.capacityBonus ?? 0);
  if (!bookState.consumables || typeof bookState.consumables !== "object") {
    bookState.consumables = {};
  }
  const existing = bookState.consumables[id];
  if (existing && typeof existing === "object") {
    existing.max = Math.max(max, Math.floor(Number(existing.max) || max));
    existing.remaining = Math.max(0, Math.min(existing.max, Math.floor(Number(existing.remaining) || 0)));
    recordPermanentCatalog(bookState, id, Boolean(opts.hasAltArt));
    return existing;
  }
  const created: ConsumableStockEntry = { remaining: max, max, lockedByRepair: false };
  bookState.consumables[id] = created;
  recordPermanentCatalog(bookState, id, Boolean(opts.hasAltArt));
  return created;
}

/** Called whenever a player draws a consumable card: refills stock to full max! */
export function onConsumableCardDrawn(
  bookState: ConsumableBookState,
  cardId: string,
  opts: { capacityBonus?: number; variant?: "normal" | "alt" | string } = {},
): ConsumableStockEntry | null {
  const spec = getConsumableSpec(cardId);
  if (!spec) return null;
  const id = spec.cardId;
  const max = maxConsumableCharges(id, opts.capacityBonus ?? 0);
  if (!bookState.consumables || typeof bookState.consumables !== "object") {
    bookState.consumables = {};
  }
  const prev = bookState.consumables[id];
  // If currently locked in 036 Repair Shop, do not unlock prematurely; refill cleanly once claimed or immediately if unlocked
  if (prev?.lockedByRepair) {
    prev.max = max;
    recordPermanentCatalog(bookState, id, opts.variant === "alt");
    return prev;
  }
  const entry: ConsumableStockEntry = { remaining: max, max, lockedByRepair: false };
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

/** Computes 036 Repair Shop duration proportional to missing charges (1h minimum, up to spec.maxRepairMs). */
export function computeRepairDurationMs(
  cardId: string,
  remaining: number,
  max: number,
  speedMult = 1,
): number {
  const spec = getConsumableSpec(cardId);
  if (!spec) return 2 * HOUR_MS;
  const safeMax = Math.max(2, Math.floor(max));
  const missing = Math.max(1, safeMax - Math.max(1, Math.floor(remaining)));
  const ratio = Math.min(1, missing / Math.max(1, safeMax - 1));
  const rawMs = HOUR_MS + Math.round(ratio * Math.max(0, spec.maxRepairMs - HOUR_MS));
  const factor = Math.max(0.25, 1 / Math.max(0.5, Number(speedMult) || 1));
  return Math.max(15 * MIN_MS, Math.round(rawMs * factor));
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
  eventProgressDelta: number;
  expAwards: Array<{ cardId: string; amount: number; leveledUp: boolean; newLevel: number }>;
  collectionDelta: Array<{ cardId: string; variant: "normal" | "alt"; delta: number }>;
}

/**
 * Executes 1 charge of any consumable card.
 * Enforces repair-lock guard, applies effect, and if remaining hits 0 removes the card
 * cleanly from stock & all presets while permanently preserving dex completion.
 */
export function useConsumableCard(
  bookState: ConsumableBookState,
  payload: { cardId: string; targetCardId?: string | null; inDuel?: boolean },
  ctx: {
    now?: number;
    ownedCardIds?: Set<string> | string[];
    altCardIds?: Set<string> | string[];
    collection?: Record<string, number>;
    growthMult?: number;
  } = {},
): UseConsumableResult {
  const now = Number.isFinite(Number(ctx.now)) ? Number(ctx.now) : Date.now();
  const cardId = String(payload.cardId || "");
  const spec = getConsumableSpec(cardId);
  if (!spec) {
    throw Object.assign(new Error("该卡牌不是消耗品"), { code: "NOT_CONSUMABLE", status: 400 });
  }
  const ownedSet = ctx.ownedCardIds instanceof Set ? ctx.ownedCardIds : new Set(ctx.ownedCardIds || []);
  const altSet = ctx.altCardIds instanceof Set ? ctx.altCardIds : new Set(ctx.altCardIds || []);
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

  const subMods = evaluateCardSubAffixMods(bookState.v5Affixes?.[cardId] as never, altSet.has(cardId));
  const stock = ensureConsumableStock(bookState, cardId, {
    capacityBonus: subMods.capacityBonus,
    hasAltArt: altSet.has(cardId),
  })!;
  if (stock.remaining <= 0) {
    throw Object.assign(new Error(`「${spec.name}」已耗尽`), { code: "CONSUMABLE_DEPLETED", status: 409 });
  }

  const targetId = payload.targetCardId ? String(payload.targetCardId) : null;
  let statusText = "";
  let eventProgressDelta = 0;
  const expAwards: UseConsumableResult["expAwards"] = [];

  switch (cardId) {
    case "032": {
      if (!targetId || !ownedSet.has(targetId) || targetId === "032") {
        throw Object.assign(new Error("请选择一张已收录的成长卡牌喂食黄莺糖"), {
          code: "INVALID_TARGET",
          status: 400,
        });
      }
      const targetSub = evaluateCardSubAffixMods(bookState.v5Affixes?.[targetId] as never, altSet.has(targetId));
      const gain = Math.max(1, Math.round(1 * targetSub.growthMult * (Number(ctx.growthMult) || 1)));
      if (!bookState.cardExp || typeof bookState.cardExp !== "object") bookState.cardExp = {};
      const prev = Math.max(0, Math.floor(Number(bookState.cardExp[targetId]) || 0));
      const targetIsEgg = hasCardTag(targetId, "egg");
      const targetMaxLv = targetIsEgg ? (targetId === "007" ? 1 : 2) : 5;
      const beforeLv = computeCardLevelFromExp(prev, targetMaxLv, targetIsEgg).level;
      const next = prev + gain;
      const afterLv = computeCardLevelFromExp(next, targetMaxLv, targetIsEgg).level;
      bookState.cardExp[targetId] = next;
      expAwards.push({ cardId: targetId, amount: gain, leveledUp: afterLv > beforeLv, newLevel: afterLv });
      const tName = getCatalogCard(targetId)?.name || targetId;
      statusText = `喂食黄莺糖，「${tName}」经验 +${gain}${afterLv > beforeLv ? `，升至 Lv.${afterLv}！` : ""}`;
      break;
    }
    case "033": {
      if (!targetId || !ownedSet.has(targetId)) {
        throw Object.assign(new Error("请选择一张卡牌服下荷尔蒙饼干"), { code: "INVALID_TARGET", status: 400 });
      }
      const tName = getCatalogCard(targetId)?.name || targetId;
      pushOverlay(bookState, {
        id: `cookie-${targetId}`,
        cardId: "033",
        kind: "cookie_max_affix",
        label: `饼干满阶 · ${tName}`,
        detail: `24 小时内「${tName}」所有副词条暂升至 SS 满阶`,
        accent: "pink",
        targetCardId: targetId,
        expiresAt: now + 24 * HOUR_MS,
      });
      statusText = `「${tName}」吃下荷尔蒙饼干，24 小时内词条全升至 SS 满阶！`;
      break;
    }
    case "064": {
      if (!targetId) {
        throw Object.assign(new Error("请选择一张常规非 SS 心愿卡牌"), { code: "INVALID_TARGET", status: 400 });
      }
      const cat = getCatalogCard(targetId);
      if (!cat || cat.type === "gm" || cat.type === "spell" || cat.rank === "SS") {
        throw Object.assign(new Error("魔女的媚药只能锁定常规非 SS 卡牌"), { code: "INVALID_TARGET", status: 400 });
      }
      pushOverlay(bookState, {
        id: "love-potion-wishlist",
        cardId: "064",
        kind: "love_potion_wishlist",
        label: `媚药心愿 · ${cat.name}`,
        detail: `下一包「${cat.name}」出现权重 ×8`,
        accent: "pink",
        targetCardId: targetId,
        chargesLeft: 1,
        value: 8,
      });
      statusText = `亲吻魔女的媚药：下一包「${cat.name}」出现率大幅飙升！`;
      break;
    }
    case "065": {
      if (!bookState.widgets || typeof bookState.widgets !== "object") bookState.widgets = {};
      const shortAccrualBoostMs: Record<string, number> = {
        "022": 5 * MIN_MS,
        "046": 6 * MIN_MS,
        "009": 5 * MIN_MS,
        "069": 5 * MIN_MS,
        "078": 5 * MIN_MS,
        "093": 6 * MIN_MS,
        "572": 5 * MIN_MS,
        "006": 4 * MIN_MS,
        "008": 4 * MIN_MS,
        "003": 6 * MIN_MS,
        "023": 8 * MIN_MS,
        "059": 10 * MIN_MS,
      };
      const ids = new Set<string>([
        ...Object.keys(bookState.widgets),
        ...(Array.isArray(bookState.deck) ? bookState.deck.map(String) : []),
      ]);
      for (const wid of ids) {
        if (PAUSE_PRESERVE_CARD_IDS.has(wid) || wid === "065") continue;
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
      statusText = "服下魔女的回春药：全场短周期卡片冷却清空并立刻推进一轮！";
      break;
    }
    case "066": {
      if (!targetId || !ownedSet.has(targetId)) {
        throw Object.assign(new Error("请选择一张卡牌服下瘦身药"), { code: "INVALID_TARGET", status: 400 });
      }
      const tName = getCatalogCard(targetId)?.name || targetId;
      pushOverlay(bookState, {
        id: `slim-${targetId}`,
        cardId: "066",
        kind: "slim_zero_page",
        label: `瘦身 0 页 · ${tName}`,
        detail: `24 小时内「${tName}」不占 Book! 页数`,
        accent: "leaf",
        targetCardId: targetId,
        expiresAt: now + 24 * HOUR_MS,
      });
      statusText = `「${tName}」服下瘦身药，24 小时内不占 Book! 页数！`;
      break;
    }
    case "067": {
      if (!targetId || !ownedSet.has(targetId)) {
        throw Object.assign(new Error("请选择一张卡牌服下增高药"), { code: "INVALID_TARGET", status: 400 });
      }
      const tName = getCatalogCard(targetId)?.name || targetId;
      pushOverlay(bookState, {
        id: `tall-${targetId}`,
        cardId: "067",
        kind: "tall_plus_level",
        label: `增高 +1 级 · ${tName}`,
        detail: `24 小时内「${tName}」临时等级 +1`,
        accent: "sun",
        targetCardId: targetId,
        expiresAt: now + 24 * HOUR_MS,
      });
      statusText = `「${tName}」服下增高药，24 小时内临时等级 +1！`;
      break;
    }
    case "068": {
      pushOverlay(bookState, {
        id: "elder-vigor-burst",
        cardId: "068",
        kind: "vigor_double_trigger",
        label: "精力爆发 · 互动双倍",
        detail: "10 分钟内所有手动桌面互动连续触发 2 次",
        accent: "coral",
        expiresAt: now + 10 * MIN_MS,
      });
      statusText = "服下精力增强药：10 分钟内所有手动集卡册互动触发双倍！";
      break;
    }
    case "070": {
      pushOverlay(bookState, {
        id: "muscle-duel-boost",
        cardId: "070",
        kind: "muscle_duel_boost",
        label: "肌肉增强 · 破壁多偷",
        detail: "下一场猎人对决无视防壁，首次偷牌多抢 +1 张（奇袭撞双倍金币并震晕）",
        accent: "coral",
        chargesLeft: 1,
        value: 2,
      });
      statusText = "饮下肌肉增强剂：下一场猎人对决无视防壁且首偷多抢 +1 张！";
      break;
    }
    case "071": {
      const existing = bookState.activeOverlays?.find((o) => o.kind === "pheromone_extra_draw");
      const nextCharges = (existing?.chargesLeft || 0) + 3;
      pushOverlay(bookState, {
        id: "pheromone-extra-draw",
        cardId: "071",
        kind: "pheromone_extra_draw",
        label: `费洛蒙 · 多开 (${nextCharges}包)`,
        detail: `接下来 ${nextCharges} 个卡包必定额外多开 +1 张卡`,
        accent: "pink",
        chargesLeft: nextCharges,
      });
      statusText = "喷洒费洛蒙剂：接下来 3 个卡包每包必多开 +1 张卡！";
      break;
    }
    case "086": {
      statusText = "拉满挫折之弓，射出一记必胜「离开」之箭！";
      break;
    }
    case "092": {
      if (!targetId) {
        throw Object.assign(new Error("请选择一张正在蓄力或冷却的集卡册卡片"), {
          code: "INVALID_TARGET",
          status: 400,
        });
      }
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
        const shaved = Math.max(MIN_MS, Math.round(remain * 0.3));
        w.custom = { ...w.custom, arriveAt: Math.max(now, Number(w.custom.arriveAt) - shaved) };
        statusText = `撕下影武者套票代班，「${getCatalogCard(targetId)?.name || targetId}」到货倒计时缩短 30%！`;
      } else if (targetId === "036" && w.custom?.repairTargetId && Number(w.custom?.repairUntil) > now) {
        const remain = Number(w.custom.repairUntil) - now;
        const shaved = Math.max(MIN_MS, Math.round(remain * 0.3));
        w.custom = { ...w.custom, repairUntil: Math.max(now, Number(w.custom.repairUntil) - shaved) };
        statusText = `撕下影武者套票代班，「${getCatalogCard(targetId)?.name || targetId}」修补倒计时缩短 30%！`;
      } else if (targetId === "004") {
        const meter = bookState.altMeter ?? { value: 0, max: 100, lastAccrualAt: now };
        bookState.altMeter = {
          ...meter,
          value: Math.min(meter.max, Math.floor(meter.value) + 50),
          lastAccrualAt: meter.lastAccrualAt || now,
        };
        statusText = "撕下影武者套票，「美肌温泉」热气蓄满 +50！";
      } else if (PAUSE_PRESERVE_CARD_IDS.has(targetId)) {
        const custom = { ...(w.custom || {}) };
        // Advance long sanctuary/egg by 30% (exact duration resolved per card)
        const boostMs = targetId === "017" ? 7.2 * HOUR_MS : targetId === "007" ? 3.6 * HOUR_MS : targetId === "012" ? 2.4 * HOUR_MS : 1.8 * HOUR_MS;
        custom.pausedElapsedMs = (Number(custom.pausedElapsedMs) || 0) + boostMs;
        if (targetId >= "037" && targetId <= "045") {
          w.progress = Math.min(12, (Number(w.progress) || 0) + 4);
          if (w.progress >= 12) w.cooldownUntil = 0;
        }
        w.custom = custom;
        statusText = `撕下影武者套票代班，「${getCatalogCard(targetId)?.name || targetId}」蓄力进度快进 +30%！`;
      } else {
        w.cooldownUntil = 0;
        const shortCycleMs: Record<string, number> = {
          "022": 5 * MIN_MS, "046": 6 * MIN_MS, "009": 5 * MIN_MS, "069": 5 * MIN_MS,
          "078": 5 * MIN_MS, "093": 6 * MIN_MS, "572": 5 * MIN_MS, "006": 4 * MIN_MS,
          "008": 4 * MIN_MS, "003": 6 * MIN_MS, "023": 8 * MIN_MS, "059": 10 * MIN_MS,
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
    case "14170": {
      if (targetId === "091") {
        // Canon Easter Egg: 091 模型王 ("燃料另购") fueled by 14170 汽油!
        eventProgressDelta = 200;
        statusText = "给「模型王」加满汽油全速飙车！瞬间连满 2 层岛屿旅途事件条！";
      } else {
        const tName = targetId ? getCatalogCard(targetId)?.name || targetId : "全场卡片";
        pushOverlay(bookState, {
          id: `gasoline-${targetId || "all"}`,
          cardId: "14170",
          kind: "gasoline_speed",
          label: `汽油提速 ×2 · ${tName}`,
          detail: `1 小时内「${tName}」运转速度 ×2`,
          accent: "coral",
          targetCardId: targetId,
          expiresAt: now + HOUR_MS,
        });
        statusText = `注入汽油点火！「${tName}」接下来 1 小时速度 ×2！`;
      }
      break;
    }
    default:
      break;
  }

  // Consume 1 charge
  stock.remaining = Math.max(0, stock.remaining - 1);
  const depleted = stock.remaining <= 0;
  const collectionDelta: UseConsumableResult["collectionDelta"] = [];

  if (depleted) {
    // Permanently preserve dex completion & alt art record BEFORE removing active copies!
    recordPermanentCatalog(bookState, cardId, altSet.has(cardId));
    // Remove all active copies from wallet collection so card vanishes until re-drawn
    const col = ctx.collection || {};
    const normCopies = Math.max(0, Math.floor(Number(col[`${cardId}|normal`]) || 0));
    const altCopies = Math.max(0, Math.floor(Number(col[`${cardId}|alt`]) || 0));
    if (normCopies > 0) collectionDelta.push({ cardId, variant: "normal", delta: -normCopies });
    if (altCopies > 0) collectionDelta.push({ cardId, variant: "alt", delta: -altCopies });
    // Scrub cleanly from deck and all 3 presets (zero ghost slots!)
    purgeCardFromAllPresets(bookState, cardId);
    statusText += `（「${spec.name}」已全部用尽消失，图鉴收录永久保留）`;
  }

  return {
    ok: true,
    cardId,
    remaining: stock.remaining,
    max: stock.max,
    depleted,
    statusText,
    eventProgressDelta,
    expAwards,
    collectionDelta,
  };
}
