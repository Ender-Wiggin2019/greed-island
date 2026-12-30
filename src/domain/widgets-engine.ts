/* ============================================================================
 * GREED ISLAND v2 — Book! Workbench, Sanctuary & Buff Engine (v6)
 *
 * Architecture:
 *  - Powered by `evaluateBookPipeline` (strict Left -> Right One-Pass DAG, zero recursion).
 *  - 114 cards have Book! growth curves. Other items can have collection-only effects.
 *  - Simplified Eggs (037–045): secret hazy omens before hatching, unified crack animation,
 *    9 distinct clean passive master buffs after hatching; 007 Pregnancy Stone = simple 6h cycle.
 *  - Simplified Pocket Creatures (049/050/051): zero stance toggles!
 *      049 掌上人鱼 -> passive treasury gold boost
 *      050 掌上恐龙 -> passive unrecorded card weight (×1.4..×2.12)
 *      051 掌上飞龙 -> single-button refresh 1 short widget CD (2 when doubled by 001!)
 *  - 6 Long-Cycle Sanctuaries (005/012/017/029/031/036): pause elapsed ms on removal.
 *  - 12 Consumables (032/033/064-068/070-071/086/092/14170): finite stock + 036 Repair Shop.
 *  - 004 Hot Spring alt-art meter + 10-min player-triggered burst window.
 *  - 020 Mood Clock real-time midnight-to-7am sleep gold reward.
 *  - Zero Unicode emoji, zero currency letter "J", zero legacy Balatro/crystal jargon.
 * ============================================================================ */

import { supportsPrimaryBoost } from "./card-tags.ts";
export { supportsPrimaryBoost } from "./card-tags.ts";
import { anyChance, productionSpeed, productionStrength, repeatedChance } from "./effect-scaling.ts";
import { levelValue } from "./card-level-values.ts";
import { bestPackCoupon, combineDiscountRates } from "./pack-pricing.js";
import type {
  ActiveBuffAccent,
  ActiveBuffBadge,
  ActiveOverlayBuff,
  AltArtMeterState,
  BookAuraLink,
  BookPreset,
  BookPresetId,
  CardCatalogEntry,
  ConsumableStockEntry,
  PendingEventPreview,
  SleepClockState,
  SubAffix,
  SubAffixId,
  SubAffixRank,
  WidgetInteractionPayload,
  WidgetInteractionResult,
  WidgetManifest,
  WidgetRuntimeView,
  WidgetStateEntry,
  WidgetVisualStatus,
} from "./types.ts";
import {
  INDESTRUCTIBLE_CARD_IDS,
  PAUSE_PRESERVE_CARD_IDS,
  hasCardTag,
  isChameleonMimicableCard,
} from "./card-tags.ts";
import {
  CARD_CATALOG,
  FULL_ART_PRIMARY_BOOST,
  getCatalogCard,
} from "./cards-catalog.ts";
import {
  SUB_AFFIX_DEFS,
  SUB_AFFIX_IDS,
  evaluateCardSubAffixMods,
  isSubAffixId,
  mergeRolledSubAffixV5,
  normalizeCardAffixStateV5,
  rollSubAffixV5,
  upgradeSubAffixRank,
} from "./sub-affixes.ts";
import {
  evaluateBookPipeline,
  resolveChameleonMimicTarget,
  type BookPipelineResult,
  type BookPipelineSlotResult,
} from "./book-pipeline.ts";
import {
  CONSUMABLE_SPECS,
  collectSlimmingAppliedIds,
  computeRepairDurationMs,
  consumableLevelOf,
  ensureConsumableStock,
  isConsumableCard,
  isLockedByRepairShop,
  useConsumableCard,
} from "./consumables.ts";
import { purgeCardFromAllPresets } from "./book-presets.ts";
import { creditCardExperience, eggProgressOf, EXPERIENCE_SCALE } from "./growth-credit.ts";
import { VILLAGER_JOURNEY_COINS, journeyGaugeMax } from "./event-engine.ts";
import {
  PHEROMONE_CARD_ID,
  SLIMMING_POTION_ID,
} from "./book-limits.ts";
import { RISK_DICE_CHARGE, passbookFloorForLevel } from "../game-rules.js";
import { isGameDeckCard, isLowRankPlainCard } from "../book-engine.js";
import { RESERVED_EVENT_CARD_IDS } from "../pack-ladder.js";
import { ECONOMY } from "./economy-config.ts";
import { POND_CAP, POND_EXPONENTIAL_MODE, rememberStage, resumeStage, stagedOutput, stagedUnitRate, type StagedId } from "./staged-production.ts";
import { previewWidgetCoins } from "./economy.ts";
import {
  sanctuaryDurationMs,
  cardRegistry,
  computeAccrualInterval,
  computeAccrualSnapshot,
  computeChargeAccrualCapacity,
  computeNextCooldownUntil,
  computePostClaimAnchor,
  evaluateChargeAccrualView,
  executeChargeAccrualClaim,
} from "../cards/index.ts";
import { appendChargeAccrualLedger, readChargeAccrualLedger } from "./accrual-ledger.ts";
import { changedProductionValueIds, readProductionValues } from "./production-transition.ts";
import {
  EGG_HATCH_EXP,
  MASTER_EGG_SET,
  computeCardLevelById,
  getCardGrowthSpec,
  pheromonePacksForLevel,
  postcardGrantForLevel,
  resolveCardEffectLine,
  resolveCardLevelValue,
  slimmingTierForLevel,
} from "../cards/core/growth-curves.ts";

const MIN_MS = 60 * 1000;
const HOUR_MS = 60 * MIN_MS;
const SLEEP_OFFLINE_REQUIRED_MS = 6 * HOUR_MS;
const HARVEST_BURST_THRESHOLD_COINS = 1000;
const WIDGET_PROGRESS = 15;
const MATURE_WINE_PROGRESS = 25;

function formatDurationShort(ms: number): string {
  const minutes = Math.max(1, Math.ceil(Math.max(0, Number(ms) || 0) / MIN_MS));
  if (minutes < 60) return `${minutes} 分钟`;
  const hours = Number((minutes / 60).toFixed(1));
  return `${hours} 小时`;
}

export const EGG_WIDGET_IDS: readonly string[] = Object.freeze(cardRegistry.deriveEggIds());

const EGG_SET = new Set(EGG_WIDGET_IDS);

/** Long-cycle sanctuary base durations (derived from registered Sanctuary & Egg cards). */
export const SANCTUARY_BASE_MS: Readonly<Record<string, number>> = Object.freeze(
  cardRegistry.deriveSanctuaryBaseDurations(),
);

/** 029 强制预约券 arrival time by requested card rank (S rank unlocked at Lv.7!) */
export function reservationDurationByRank(rank: string | null | undefined): number {
  const r = String(rank || "C").toUpperCase();
  if (r === "S") return 12 * HOUR_MS;
  if (r === "A") return 6 * HOUR_MS;
  if (r === "B") return 3 * HOUR_MS;
  if (r === "C" || r === "D") return 1 * HOUR_MS;
  if (r === "E" || r === "F") return 30 * MIN_MS;
  return 10 * MIN_MS; // G / H
}

/** Secret hazy omens shown on Master Eggs BEFORE hatching (derived from `cardRegistry`). */
const EGG_HAZY_OMENS: Readonly<Record<string, readonly [string, string, string]>> = Object.freeze(
  cardRegistry.deriveEggHazyOmens(),
);

/** Backend-only crisp, zero-overlap Master Egg buffs revealed ONLY after hatching (derived from `cardRegistry`). */
export const EGG_AWAKE_BUFFS: Readonly<
  Record<string, { label: string; detail: string; accent: ActiveBuffAccent }>
> = Object.freeze(cardRegistry.deriveEggAwakeBuffs());

function manifest(m: WidgetManifest): WidgetManifest {
  return Object.freeze(m);
}

export type BubbleBalloonColor = "white" | "red";

/** Ready white bubbles sitting in Book! ripen into tougher red bubbles after 2 minutes. */
export const BUBBLE_RIPEN_MS = 2 * MIN_MS;

export interface BubbleBalloonPayout {
  bubbleColor: BubbleBalloonColor;
  pressure: number;
  popped: boolean;
  baseCoins: number;
  tierLabel: string;
}

export function computeBubbleBalloonPayout(input: {
  bubbleColor: BubbleBalloonColor;
  pressure?: number | null;
  popped?: boolean | null;
}): BubbleBalloonPayout {
  const bubbleColor: BubbleBalloonColor = input.bubbleColor === "red" ? "red" : "white";
  const hasExplicitInput = input.pressure != null || input.popped != null;
  const popped = Boolean(input.popped);
  const rawPressure = hasExplicitInput ? Number(input.pressure) : 0.75;
  const pressure = Number.isFinite(rawPressure)
    ? Math.max(0.05, Math.min(1, rawPressure))
    : 0.75;

  if (popped) {
    return {
      bubbleColor,
      pressure,
      popped: true,
      baseCoins: bubbleColor === "red" ? 14 : 10,
      tierLabel: "爆裂抢收",
    };
  }
  const baseCoins =
    bubbleColor === "red"
      ? Math.round(15 + Math.pow(pressure, 1.4) * 27)
      : Math.round(11 + Math.pow(pressure, 1.35) * 19);
  const tierLabel =
    pressure >= 0.78 ? "极限悬停" : pressure >= 0.5 ? "饱满撒金" : "稳健落袋";
  return {
    bubbleColor,
    pressure,
    popped: false,
    baseCoins,
    tierLabel,
  };
}

export interface BubbleHorseLiveState {
  bubbleColor: BubbleBalloonColor;
  seedColor: BubbleBalloonColor;
  ripenRemainingMs: number;
  ripenProgress: number;
  minCoins: number;
  maxCoins: number;
  popCoins: number;
  dragonTempered: boolean;
}

export function resolveBubbleHorseState(
  entry: WidgetStateEntry | null | undefined,
  now: number,
  ready: boolean,
  coinMult = 1,
): BubbleHorseLiveState {
  const seedColor: BubbleBalloonColor = entry?.custom?.bubbleSeedColor === "red" ? "red" : "white";
  const readySince =
    Number(entry?.custom?.readySince) ||
    Number(entry?.cooldownUntil) ||
    Number(entry?.accrualAt) ||
    now;
  const elapsedReadyMs = ready ? Math.max(0, now - readySince) : 0;
  const ripened = ready && seedColor === "white" && elapsedReadyMs >= BUBBLE_RIPEN_MS;
  const bubbleColor: BubbleBalloonColor = seedColor === "red" || ripened ? "red" : "white";
  const ripenRemainingMs =
    !ready || bubbleColor === "red" ? 0 : Math.max(0, BUBBLE_RIPEN_MS - elapsedReadyMs);
  const ripenProgress =
    bubbleColor === "red" ? 1 : !ready ? 0 : Math.max(0, Math.min(1, elapsedReadyMs / BUBBLE_RIPEN_MS));
  const safeMult = Math.max(0.5, Number(coinMult) || 1);
  const baseMin = bubbleColor === "red" ? 16 : 12;
  const baseMax = bubbleColor === "red" ? 42 : 30;
  const basePop = bubbleColor === "red" ? 14 : 10;
  return {
    bubbleColor,
    seedColor,
    ripenRemainingMs,
    ripenProgress: Number(ripenProgress.toFixed(3)),
    minCoins: Math.round(baseMin * safeMult),
    maxCoins: Math.round(baseMax * safeMult),
    popCoins: Math.round(basePop * safeMult),
    dragonTempered: Boolean(entry?.custom?.dragonTempered && ready && bubbleColor === "red"),
  };
}

function formatRipenCountdown(ms: number): string {
  const sec = Math.max(1, Math.ceil(ms / 1000));
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${m}:${String(s).padStart(2, "0")}`;
}

/**
 * Interactive Workbench Widgets (every half_tile renders real card artwork!).
 * Zero redundant stance toggles; passive event/duel cards stay cleanly out of the widget clutter.
 */
export const WIDGET_MANIFESTS: Readonly<Record<string, WidgetManifest>> = Object.freeze({
  /* ---------- Registered Card Families (10 Eggs + 6 Sanctuaries + 7 Charge-Accrual Treasuries) ---------- */
  ...cardRegistry.deriveWidgetManifests(),

  /* ---------- Core Creatures (simplified, zero stance clutter!) ---------- */
  "051": manifest({ cardId: "051", title: "掌上飞龙", shortTitle: "掌上飞龙", category: "creature", mode: "half_tile", maxLevel: 7, accent: "coral", icon: "dragon", isTimedOutput: true, cooldownMs: 6 * MIN_MS, actionLabel: "刷新冷却", effectLine: "使定时卡牌立刻跳过冷却（满级同时跳过 2 张）" }),
  "035": manifest({ cardId: "035", title: "变色龙猫", shortTitle: "变色龙猫", category: "creature", mode: "drawer", maxLevel: 7, accent: "violet", icon: "chameleon", isTimedOutput: false, cooldownMs: 0, actionLabel: "选目标", effectLine: "不占书页并额外提供 1 页容量，模仿被动卡的数值增幅按 50%–74% 发挥，页数与特殊能力照常" }),
  "054": manifest({ cardId: "054", title: "千年凤蝶", shortTitle: "千年凤蝶", category: "creature", mode: "half_tile", maxLevel: 7, accent: "pink", icon: "butterfly", isTimedOutput: false, cooldownMs: 0, actionLabel: "撒鳞粉", effectLine: "提高开包副词条概率；攒满 16 鳞粉下一包必出副词条（满级必出 S+）" }),
  "096": manifest({ cardId: "096", title: "千里眼之蛇", shortTitle: "千里眼蛇", category: "creature", mode: "drawer", maxLevel: 7, accent: "leaf", icon: "snake", isTimedOutput: true, cooldownMs: 5 * MIN_MS, actionLabel: "喂蛇", effectLine: "喂食重复卡牌产出实用咒语卡，高阶咒语权重随等级提升（满级每次产出 2 张）" }),
  "098": manifest({ cardId: "098", title: "银犬", shortTitle: "炼银银犬", category: "creature", mode: "drawer", maxLevel: 7, accent: "sky", icon: "silver_bowl", isTimedOutput: false, cooldownMs: 0, actionLabel: "兑换", effectLine: "重复卡牌炼成白银，每 100 白银可换半价券或经验瓶" }),
  "099": manifest({ cardId: "099", title: "佣人熊猫", shortTitle: "佣人熊猫", category: "creature", mode: "half_tile", maxLevel: 7, accent: "sun", icon: "bell", isTimedOutput: true, cooldownMs: 3 * MIN_MS, actionLabel: "代领", effectLine: "定时产出储量上限 +2；一键代领产金并温养奇蛋，附带代领金币加成" }),
  "585": manifest({ cardId: "585", title: "泡泡马", shortTitle: "泡泡马", category: "creature", mode: "drawer", maxLevel: 7, accent: "coral", icon: "bubble", isTimedOutput: true, cooldownMs: 5 * MIN_MS, actionLabel: "吹念泡", effectLine: "按住充念吹大红白气球，爆前松手撒金币（红泡更耐久）" }),

  /* ---------- Burst Windows, Real-Time Clock, Fate & Forge ---------- */
  "003": manifest({ cardId: "003", title: "涌水之壶", shortTitle: "涌水之壶", category: "shop_forge", mode: "half_tile", maxLevel: 7, accent: "sea", icon: "jar", isTimedOutput: true, cooldownMs: 6 * MIN_MS, actionLabel: "倾倒", effectLine: "蓄满后倾倒，使全书定时卡牌冷却立刻缩短" }),
  "004": manifest({ cardId: "004", title: "美肌温泉", shortTitle: "美肌温泉", category: "shop_forge", mode: "half_tile", maxLevel: 7, accent: "pink", icon: "spring", isTimedOutput: false, cooldownMs: 0, actionLabel: "开温泉", effectLine: "随时间与付费开包蓄热；满热开汤 10 分钟大幅提升全幅异画概率" }),
  "013": manifest({ cardId: "013", title: "幸运存折", shortTitle: "幸运存折", category: "fortune_fate", mode: "drawer", maxLevel: 7, accent: "sun", icon: "passbook", isTimedOutput: false, cooldownMs: 0, actionLabel: "翻看存折", effectLine: "记录你的奇运积蓄；满运大吉兑现后保留底运" }),
  "014": manifest({ cardId: "014", title: "断缘之剪", shortTitle: "断缘之剪", category: "shop_forge", mode: "drawer", maxLevel: 1, accent: "coral", icon: "shears", isTimedOutput: false, cooldownMs: 2 * HOUR_MS, actionLabel: "剪卡", effectLine: "蓄力 2 小时，剪掉 1 张重复卡牌并给该卡 2 点经验" }),
  "015": manifest({ cardId: "015", title: "任性魔神", shortTitle: "任性魔神", category: "fortune_fate", mode: "stage", maxLevel: 1, accent: "violet", icon: "lamp", isTimedOutput: true, cooldownMs: 2 * HOUR_MS, actionLabel: "许愿", effectLine: "每 2 小时许愿 1 次，魔神提供 1 张你可能需要的卡牌" }),
  "020": manifest({ cardId: "020", title: "心度计", shortTitle: "心度计", category: "fortune_fate", mode: "half_tile", maxLevel: 7, accent: "sun", icon: "watch", isTimedOutput: false, cooldownMs: 0, actionLabel: "领安眠金", effectLine: "任意时段连续离线满 6 小时后，回归即可领取安眠金币" }),
  "023": manifest({ cardId: "023", title: "即兴书", shortTitle: "即兴书", category: "fortune_fate", mode: "half_tile", maxLevel: 7, accent: "violet", icon: "dictionary", isTimedOutput: true, cooldownMs: 8 * MIN_MS, actionLabel: "翻开新章", effectLine: "写满新章后翻开，直接触发 1 次岛屿奇遇并提升本次奇遇奖励" }),
  "025": manifest({ cardId: "025", title: "风险骰子", shortTitle: "风险骰子", category: "fortune_fate", mode: "stage", maxLevel: 7, accent: "coral", icon: "dice", isTimedOutput: false, cooldownMs: 0, actionLabel: "进入赌台", effectLine: "上限 5 次（每 2 分钟恢复 1 次），掷出大吉收获丰厚奇运与金币" }),
  "027": manifest({ cardId: "027", title: "万用通行回数券", shortTitle: "通行回数券", category: "shop_forge", mode: "half_tile", maxLevel: 7, accent: "leaf", icon: "ticket", isTimedOutput: false, cooldownMs: 0, actionLabel: "撕 6 折券", effectLine: "商店常驻买包折扣；集满 16 枚印章可撕 1 张 6 折券" }),
  "055": manifest({ cardId: "055", title: "复仇商店", shortTitle: "复仇商店", category: "fortune_fate", mode: "half_tile", maxLevel: 7, accent: "coral", icon: "stamp", isTimedOutput: false, cooldownMs: 0, actionLabel: "投币蓄怨", effectLine: "每次投入 10 金币最多增加 2 层怨气；达到 3 层即可影响下场对决，最多 5 层" }),
  "059": manifest({ cardId: "059", title: "速成外语学校", shortTitle: "外语学校", category: "shop_forge", mode: "half_tile", maxLevel: 7, accent: "sky", icon: "watch", isTimedOutput: false, cooldownMs: 0, actionLabel: "开课", effectLine: "积攒学时开课；上课期间买包 9 折且奇遇奖励大幅提升" }),
  "060": manifest({ cardId: "060", title: "失物速递", shortTitle: "失物速递", category: "fortune_fate", mode: "drawer", maxLevel: 7, accent: "sky", icon: "parcel", isTimedOutput: true, cooldownMs: 7 * MIN_MS, actionLabel: "签收", effectLine: "任选未收录 B～H 级常规卡、咒语或金币" }),
  "061": manifest({ cardId: "061", title: "投币式体检", shortTitle: "投币体检", category: "fortune_fate", mode: "drawer", maxLevel: 7, accent: "leaf", icon: "checkup", isTimedOutput: true, cooldownMs: 5 * MIN_MS, actionLabel: "体检", effectLine: "投入 10 金币体检，25% 获药水，否则获金币并推进旅途" }),
  "063": manifest({ cardId: "063", title: "虚拟餐厅", shortTitle: "虚拟餐厅", category: "shop_forge", mode: "drawer", maxLevel: 7, accent: "coral", icon: "chef", isTimedOutput: true, cooldownMs: 8 * MIN_MS, actionLabel: "点餐", effectLine: "免费享用一份营养餐，获得产速、经验或旅途增益" }),
  "072": manifest({ cardId: "072", title: "疯狂博士整形机", shortTitle: "博士整形机", category: "shop_forge", mode: "stage", maxLevel: 7, accent: "violet", icon: "forge", isTimedOutput: true, cooldownMs: 10 * MIN_MS, actionLabel: "手术", effectLine: "为 1 张卡牌重洗副词条（满级 0% 失手率必定成功）" }),
  "091": manifest({ cardId: "091", title: "模型王", shortTitle: "模型王", category: "fortune_fate", mode: "half_tile", maxLevel: 7, accent: "coral", icon: "forge", isTimedOutput: false, cooldownMs: 0, actionLabel: "对决生效", effectLine: "对决每回合可连施 2 张咒语并获额外金币（满级第 2 张不加警戒）" }),
  "097": manifest({ cardId: "097", title: "3D相机", shortTitle: "3D 相机", category: "shop_forge", mode: "drawer", maxLevel: 7, accent: "sea", icon: "camera", isTimedOutput: true, cooldownMs: 7 * MIN_MS, actionLabel: "拍照", effectLine: "拍摄 1 张定时卡牌，立刻复现一笔金币收益" }),
  "102": manifest({ cardId: "102", title: "兑换券", shortTitle: "兑换券", category: "shop_forge", mode: "drawer", maxLevel: 3, accent: "sun", icon: "ticket", isTimedOutput: false, cooldownMs: 0, actionLabel: "兑现", effectLine: "买包基础享受 8% 折扣；消耗 1 张可让大天使的气息一次推进，按等级并以剩余蓄力封顶" }),

  /* ---------- Custom Treasury & Work Output (remaining non-charge-accrual cards) ---------- */
  "006": manifest({ cardId: "006", title: "产酒之泉", shortTitle: "产酒之泉", category: "treasury", mode: "drawer", maxLevel: 7, accent: "coral", icon: "wine", isTimedOutput: true, cooldownMs: 4 * MIN_MS, actionLabel: "开坛", effectLine: "美酒越陈越值钱，最高 6 阶开坛卖酒" }),
  "008": manifest({ cardId: "008", title: "不可思议之池", shortTitle: "奇异鱼塘", category: "treasury", mode: "stage", maxLevel: 7, accent: "sea", icon: "pond", isTimedOutput: true, cooldownMs: 4 * MIN_MS, actionLabel: "捕捞", effectLine: "鱼群每 4 分钟翻倍，最多 2,048 尾。每尾可卖 7 金币。" }),
  "056": manifest({ cardId: "056", title: "回忆照相馆", shortTitle: "回忆照相", category: "treasury", mode: "half_tile", maxLevel: 7, accent: "violet", icon: "camera", isTimedOutput: true, cooldownMs: 12 * MIN_MS, actionLabel: "复刻", effectLine: "出战时记录最高单笔收获或冒险奖励，显影后清空，冷却 12 分钟" }),
  "076": manifest({ cardId: "076", title: "流浪的红宝石", shortTitle: "流浪红宝石", category: "treasury", mode: "half_tile", maxLevel: 7, accent: "coral", icon: "pouch", isTimedOutput: false, cooldownMs: 0, actionLabel: "领取", effectLine: "旅途前挪换位置攒金币，买包后按返奖额度领取；满印记换指定包券" }),
  "089": manifest({ cardId: "089", title: "税务长的护手", shortTitle: "税务护手", category: "treasury", mode: "half_tile", maxLevel: 7, accent: "sun", icon: "tax", isTimedOutput: false, cooldownMs: 0, actionLabel: "领退税", effectLine: "商店买包按实付金额比例退税（随等级提高基础退税率，基础储量 240 金币，每级多存 30 金币）" }),

  /* ---------- 11 Finite-Charge Consumable Cards ---------- */
  ...Object.fromEntries(
    Object.values(CONSUMABLE_SPECS).map((spec) => [
      spec.cardId,
      manifest({
        cardId: spec.cardId,
        title: spec.name,
        shortTitle: spec.name.slice(0, 7),
        category: "shop_forge",
        mode: spec.needsTarget === "none" ? "half_tile" : "drawer",
        maxLevel: 7,
        accent: "coral",
        icon: "jar",
        isTimedOutput: false,
        cooldownMs: 0,
        actionLabel: spec.actionLabel,
        effectLine: spec.effectLine,
      }),
    ]),
  ),
});

export const WIDGET_CARD_IDS: readonly string[] = Object.freeze(Object.keys(WIDGET_MANIFESTS));

/**
 * Concise 1-line primary affix descriptions for all non-widget deckable cards.
 * Rules: name is ALWAYS 100% identical to card.name; zero legacy arithmetic or crystal jargon.
 */
const PASSIVE_IDS_LIST = [
  "000", "001", "002", "010", "011", "016", "018", "019", "021", "024", "026",
  "028", "030", "034", "047", "048", "049", "050", "052", "053", "057", "058",
  "062", "073", "074", "075", "077", "079", "080", "081", "082", "083", "084",
  "085", "087", "088", "090", "094", "095", "101", "110", "263", "266", "598",
  "7018", "unnumbered-antique-clock", "unnumbered-cursed-statue-of-lady-luck",
  "unnumbered-holy-golden-flag", "unnumbered-non-beckoning-cat", "unnumbered-white-spear-of-glory",
] as const;

export const PASSIVE_PRIMARY_EFFECTS: Readonly<Record<string, string>> = Object.freeze(
  Object.fromEntries(PASSIVE_IDS_LIST.map((id) => [id, resolveCardEffectLine(id, 1) || `${id} 专属效果`])),
);

export const HIDDEN_EASTER_EGG_CARD_IDS: ReadonlySet<string> = new Set([
  "163", // 生病的村民 (cured by 1034 / 084 / 017 -> 263 健康的村民)
  "100", // 空白岛屿地图 (silently fills over 8 journeys -> 101 详细岛屿地图)
  "14170", // 汽油 (secret fuel for 091 模型王)
  "1217", // 加路加打 (secret pond bonus for 008 不可思议之池)
  "unnumbered-gold-dust-girl-guard", // 金粉少女护卫 (secret bonus for 046 金粉少女)
  "21449", // 石头 (secret duel decoy with 1008 交换 & opponent steals)
]);

export const SPECIAL_MONEY_LOW_RANK_IDS: ReadonlySet<string> = new Set([
  "607", // 万金礼券 (card face explicitly pays instant coins on pull)
]);

/**
 * Complete registry verifying that ALL 114 SS–D deckable cards have live hooks,
 * while all 12 E–H non-spell cards are cleanly classified as explicit money,
 * unspoiled hidden easter eggs, or plain collectibles (ZERO orphans!).
 */
export const BOOK_CARD_IMPLEMENTATION_MAP: Readonly<Record<string, string>> = Object.freeze(
  Object.fromEntries(
    CARD_CATALOG.filter((c) => c.type === "slot" || c.type === "item").map((c) => {
      const id = c.id;
      if (isLowRankPlainCard(c)) {
        if (SPECIAL_MONEY_LOW_RANK_IDS.has(id)) return [id, "special_instant_money"];
        if (HIDDEN_EASTER_EGG_CARD_IDS.has(id)) return [id, "hidden_easter_egg"];
        return [id, "plain_collectible"];
      }
      if (EGG_SET.has(id)) return [id, "egg_unified"];
      if (isConsumableCard(id)) return [id, "consumable_loop"];
      if (SANCTUARY_BASE_MS[id] || id === "029" || id === "036") return [id, "sanctuary_forge"];
      if (WIDGET_MANIFESTS[id]) return [id, "workbench_widget"];
      if (PASSIVE_PRIMARY_EFFECTS[id]) return [id, "passive_pipeline_or_rule"];
      return [id, "UNIMPLEMENTED"];
    }),
  ),
);

export function getPrimaryAffixView(
  card: { id: string; name: string; type?: string; rank?: string; gameRank?: string } | null | undefined,
  opts: { exp?: number; hasAltArt?: boolean; hatched?: boolean; altBoost?: number } = {},
): {
  cardId: string;
  name: string;
  effectLine: string;
  isWidget: boolean;
  level: number;
  maxLevel: number;
  exp: number;
  nextExp: number | null;
  stepCopies: number;
  stepNeed: number | null;
  progress: number;
  maxed: boolean;
  hasAltArt: boolean;
  altBoostLabel: string | null;
} | null {
  if (!card) return null;
  if (card.type === "spell" || card.type === "gm" || isLowRankPlainCard(card)) return null;
  const cid = String(card.id);
  const catalogCard = getCatalogCard(cid);
  if (catalogCard && isLowRankPlainCard(catalogCard)) return null;
  const m = WIDGET_MANIFESTS[cid] ?? null;
  const isMasterEgg = MASTER_EGG_SET.has(cid);
  const rawExp = Math.max(0, Math.floor(Number(opts.exp ?? 0) || 0));
  const isHatched = Boolean(opts.hatched || (isMasterEgg && rawExp >= EGG_HATCH_EXP));
  const effectiveExp = isMasterEgg && isHatched ? Math.max(EGG_HATCH_EXP, rawExp) : rawExp;
  const lv = computeCardLevelById(cid, effectiveExp, isMasterEgg ? { hatched: isHatched } : undefined);
  const hasAltArt = Boolean(opts.hasAltArt);
  const boostPct = Math.round((opts.altBoost ?? FULL_ART_PRIMARY_BOOST) * 100);

  let effectLine = resolveCardEffectLine(cid, lv.level) ?? m?.effectLine ?? PASSIVE_PRIMARY_EFFECTS[cid] ?? `${card.name}专属特权生效`;
  // Master Eggs ONLY reveal their awakened effect AFTER hatching!
  if (isMasterEgg && !isHatched) {
    effectLine = m?.effectLine ?? "温养推进孵化，破壳后解锁专属效果";
  }

  return {
    cardId: cid,
    name: card.name,
    effectLine,
    isWidget: Boolean(m),
    level: lv.level,
    maxLevel: lv.maxLevel,
    exp: lv.exp,
    nextExp: lv.nextExp,
    stepCopies: lv.stepCopies,
    stepNeed: lv.stepNeed,
    progress: lv.progress,
    maxed: lv.maxed,
    hasAltArt,
    altBoostLabel: !hasAltArt ? null : supportsPrimaryBoost(cid)
      ? `全幅异画 · 主效果 +${boostPct}% · 双副词条槽` : "全幅异画 · 双副词条槽",
  };
}

export function getWidgetManifest(cardId: string): WidgetManifest | null {
  return WIDGET_MANIFESTS[String(cardId)] ?? null;
}

export type GenieCardWishTier = "slot" | "non_slot" | "duplicate" | "exhausted";

export interface GenieCardWishPlan {
  tier: GenieCardWishTier;
  pool: CardCatalogEntry[];
  missingSlotCount: number;
  missingNonSlotCount: number;
  missingAltCount: number;
}

/**
 * Resolves 015 Fickle Genie's card wish tier using permanent dex + live ownership:
 *  1) Regular designated slot cards (`slot`, non-reserved) not yet recorded
 *  2) Regular non-designated cards (`item` / `spell`, non-reserved) not yet recorded
 *  3) A duplicate of an owned regular card once all ordinary catalogue cards
 *     are recorded. Full-art completion never becomes a third wish tier.
 *  4) Exhausted only when there is no owned regular card to replay
 */
export function resolveGenieCardWishPlan(
  bookState: Pick<WidgetEngineBookState, "catalogUnlocked" | "catalogAltUnlocked"> | null | undefined,
  ownedCardIds?: Iterable<string> | null,
  altCardIds?: Iterable<string> | null,
): GenieCardWishPlan {
  const recordedSet = new Set<string>([
    ...(ownedCardIds ? Array.from(ownedCardIds, String) : []),
    ...(Array.isArray(bookState?.catalogUnlocked) ? bookState.catalogUnlocked.map(String) : []),
  ]);
  const recordedAltSet = new Set<string>([
    ...(altCardIds ? Array.from(altCardIds, String) : []),
    ...(Array.isArray(bookState?.catalogAltUnlocked) ? bookState.catalogAltUnlocked.map(String) : []),
  ]);

  const missingSlot = CARD_CATALOG.filter(
    (c) => c.type === "slot" && !RESERVED_EVENT_CARD_IDS.has(c.id) && !recordedSet.has(c.id),
  );
  const missingNonSlot = CARD_CATALOG.filter(
    (c) => (c.type === "item" || c.type === "spell") && !RESERVED_EVENT_CARD_IDS.has(c.id) && !recordedSet.has(c.id),
  );
  const missingAlt = CARD_CATALOG.filter(
    (c) =>
      c.type !== "gm" &&
      !RESERVED_EVENT_CARD_IDS.has(c.id) &&
      !recordedAltSet.has(c.id),
  );
  const duplicatePool = (ownedCardIds ? Array.from(ownedCardIds, String) : [])
    .map((id) => CARD_CATALOG.find((card) => card.id === id))
    .filter((card): card is CardCatalogEntry => Boolean(card))
    .filter((card) =>
      (card.type === "slot" || card.type === "item") && !RESERVED_EVENT_CARD_IDS.has(card.id),
    );

  if (missingSlot.length > 0) {
    return {
      tier: "slot",
      pool: missingSlot,
      missingSlotCount: missingSlot.length,
      missingNonSlotCount: missingNonSlot.length,
      missingAltCount: missingAlt.length,
    };
  }
  if (missingNonSlot.length > 0) {
    return {
      tier: "non_slot",
      pool: missingNonSlot,
      missingSlotCount: 0,
      missingNonSlotCount: missingNonSlot.length,
      missingAltCount: missingAlt.length,
    };
  }
  if (duplicatePool.length > 0) {
    return {
      tier: "duplicate",
      pool: duplicatePool,
      missingSlotCount: 0,
      missingNonSlotCount: 0,
      missingAltCount: missingAlt.length,
    };
  }
  return {
    tier: "exhausted",
    pool: [],
    missingSlotCount: 0,
    missingNonSlotCount: 0,
    missingAltCount: 0,
  };
}

export interface WidgetEngineBookState {
  counters?: Record<string, number>;
  deck?: string[];
  activePresetId?: BookPresetId;
  presets?: Record<BookPresetId, BookPreset>;
  cushionTargetId?: string | null;
  cardExp?: Record<string, number>;
  v5Affixes?: Record<string, { unlocked: SubAffix[]; equipped: SubAffixId[] }>;
  widgets?: Record<string, WidgetStateEntry>;
  consumables?: Record<string, ConsumableStockEntry>;
  activeOverlays?: ActiveOverlayBuff[];
  slimmingAppliedIds?: string[];
  catalogUnlocked?: string[];
  catalogAltUnlocked?: string[];
  catalogStereoUnlocked?: string[];
  altMeter?: AltArtMeterState;
  sleepClock?: SleepClockState;
  pendingEventPreview?: PendingEventPreview | null;
  blankMapProgress?: number;
  knownOpponents?: string[];
  gmUnlocked?: string[];
  activeTempBuffs?: Array<{
    id: string;
    cardId: string;
    label: string;
    detail: string;
    accent: ActiveBuffAccent;
    chargesLeft?: number;
    expiresAt?: number | null;
    kind: string;
    value?: number;
    packId?: string;
    keyword?: string;
  }>;
  eventGauge?: {
    current: number;
    max: number;
    overflowStored: number;
    maxOverflow: number;
    ready: boolean;
    lockedNextType: "fortune" | "duel" | "story" | null;
    nextMainStoryId: string | null;
    completedMainStoryIds: string[];
    spotlightActive: boolean;
  };
  unlockedPacks?: string[];
  freePacks?: Record<string, number>;
  severed?: string[];
  stats?: Record<string, number>;
  economy?: import("./economy.ts").EconomyState;
}

export interface WidgetEngineContext {
  now?: number;
  localHour?: number;
  random?: () => number;
  walletCoins?: number;
  luck?: number;
  basePages?: number;
  ownedCardIds?: Set<string> | string[];
  altCardIds?: Set<string> | string[];
  collection?: Record<string, number>;
  unlockedPacks?: string[];
  dice?: {
    ownsDice?: boolean;
    charges?: number;
    maxCharges?: number;
    nextInMs?: number;
  } | null;
}

function ensureWidgetEntry(bookState: WidgetEngineBookState, cardId: string, now: number): WidgetStateEntry {
  if (!bookState.widgets || typeof bookState.widgets !== "object") {
    bookState.widgets = {};
  }
  const existing = bookState.widgets[cardId];
  if (existing && typeof existing === "object") {
    if (!existing.custom || typeof existing.custom !== "object") existing.custom = {};
    return existing;
  }
  const created: WidgetStateEntry = {
    cardId,
    targetCardId: null,
    progress: 0,
    charges: 0,
    accrualAt: now,
    cooldownUntil: 0,
    lastTriggeredAt: 0,
    hatched: false,
    custom: {},
  };
  bookState.widgets[cardId] = created;
  return created;
}

export function resolveCardLevelDisplay(
  cardId: string,
  bookState?: Pick<WidgetEngineBookState, "cardExp" | "widgets"> | null,
  pipeline?: Pick<BookPipelineResult, "byCardId"> | null,
): {
  baseLevel: number;
  maxLevel: number;
  levelBonus: number;
  effectiveLevel: number;
  isMasterEgg: boolean;
  eggProgress: number;
  hatched: boolean;
} {
  const cid = String(cardId || "");
  const isMasterEgg = MASTER_EGG_SET.has(cid);
  const rawExp = Math.max(0, Math.floor(Number(bookState?.cardExp?.[cid]) || 0));
  const widgetEntry = bookState?.widgets?.[cid];
  const eggProgress = isMasterEgg
    ? eggProgressOf(bookState ?? {}, cid, widgetEntry)
    : rawExp;
  const hatched = isMasterEgg && Boolean(widgetEntry?.hatched || rawExp >= EGG_HATCH_EXP);
  const effectiveExp = isMasterEgg ? (hatched ? Math.max(EGG_HATCH_EXP, rawExp) : eggProgress) : rawExp;
  const lvInfo = computeCardLevelById(cid, effectiveExp, isMasterEgg ? { hatched } : undefined);
  const baseLevel = isMasterEgg && !hatched ? 1 : lvInfo.level;
  const maxLevel = lvInfo.maxLevel;
  const slot = pipeline?.byCardId?.get(cid);
  const levelBonus =
    (!isMasterEgg || hatched) && slot?.active
      ? Math.max(0, Math.floor(slot.effectiveLevel) - baseLevel)
      : 0;
  return {
    baseLevel,
    maxLevel,
    levelBonus,
    effectiveLevel: slot?.active ? slot.effectiveLevel : baseLevel,
    isMasterEgg,
    eggProgress,
    hatched,
  };
}

function cardLevelOf(bookState: WidgetEngineBookState, cardId: string) {
  const isMasterEgg = MASTER_EGG_SET.has(cardId);
  const rawExp = Math.max(0, Math.floor(Number(bookState.cardExp?.[cardId]) || 0));
  const wHatched = isMasterEgg && Boolean(bookState.widgets?.[cardId]?.hatched || rawExp >= EGG_HATCH_EXP);
  const exp = isMasterEgg && wHatched ? Math.max(rawExp, EGG_HATCH_EXP) : rawExp;
  return computeCardLevelById(cardId, exp, isMasterEgg ? { hatched: wHatched } : undefined);
}

/**
 * Resolve the only cards that the active experience choices may grow.
 *
 * The drawer sends a card id from the client, so never trust the id merely
 * because it exists in the catalog or in the submitted payload.  Experience
 * bottles are deliberately limited to an owned, active Book! card with a
 * real growth ladder that has not reached its final level.  `excludeSource`
 * preserves 098's existing "another card" wording without changing 063's
 * existing self-target behavior.
 */
function resolveActiveGrowthTarget(
  bookState: WidgetEngineBookState,
  targetCardId: unknown,
  activeDeck: readonly string[],
  ownedSet: ReadonlySet<string>,
  sourceCardId: string,
  excludeSource: boolean,
): string | null {
  const target = String(targetCardId || "");
  if (!target || (excludeSource && target === sourceCardId)) return null;
  if (!activeDeck.includes(target) || !ownedSet.has(target)) return null;
  const targetCard = getCatalogCard(target);
  if (!targetCard || !isGameDeckCard(targetCard) || !getCardGrowthSpec(target)) return null;
  const targetProgress = cardLevelOf(bookState, target);
  if (targetProgress.maxed || targetProgress.nextExp === null) return null;
  return target;
}

function toSet(v?: Set<string> | string[]): Set<string> {
  if (v instanceof Set) return v;
  return new Set(Array.isArray(v) ? v.map(String) : []);
}

function lerpLevel(min: number, max: number, level: number, maxLevel: number): number {
  if (maxLevel <= 1) return max;
  const t = Math.max(0, Math.min(1.25, (level - 1) / (maxLevel - 1)));
  return Number((min + (max - min) * t).toFixed(3));
}

function computeAltMeterLive(
  rawMeter: AltArtMeterState | undefined,
  now: number,
  speed: number,
): { max: number; baseVal: number; anchor: number; ratePerMin: number; liveExact: number; liveVal: number; etaMs: number } {
  const max = Math.max(1, Math.floor(Number(rawMeter?.max) || 100));
  const baseVal = Math.max(0, Math.min(max, Math.floor(Number(rawMeter?.value) || 0)));
  const rawAnchor = Number(rawMeter?.lastAccrualAt);
  const anchor = Number.isFinite(rawAnchor) && rawAnchor > 0 ? rawAnchor : now;
  const ratePerMin = 2 * Math.max(0.1, speed);
  const elapsedMin = Math.max(0, (now - anchor) / MIN_MS);
  const liveExact = Math.min(max, baseVal + elapsedMin * ratePerMin);
  const liveVal = Math.min(max, Math.floor(liveExact));
  const etaMs = liveVal >= max ? 0 : Math.ceil(((max - liveExact) / ratePerMin) * MIN_MS);
  return { max, baseVal, anchor, ratePerMin, liveExact, liveVal, etaMs };
}

function elapsedForSanctuary(entry: WidgetStateEntry, now: number, speedMult: number): number {
  const pausedMs = Math.max(0, Number(entry.custom?.pausedElapsedMs) || 0);
  if (entry.custom?.isPaused || speedMult <= 0) return pausedMs;
  const hasAnchor = entry.accrualAt !== undefined && entry.accrualAt !== null && Number.isFinite(Number(entry.accrualAt));
  const anchor = hasAnchor ? Number(entry.accrualAt) : now;
  const liveRaw = Math.max(0, now - anchor);
  return pausedMs + Math.round(liveRaw * Math.max(0.25, speedMult));
}

const ISLAND_TZ_OFFSET_MS = 8 * HOUR_MS; // Asia/Shanghai (UTC+8) — consistent across browser & Cloudflare Worker

function islandDateParts(now: number): { year: number; month: number; day: number; hour: number; midnightUtcMs: number } {
  const shifted = new Date(now + ISLAND_TZ_OFFSET_MS);
  const year = shifted.getUTCFullYear();
  const month = shifted.getUTCMonth();
  const day = shifted.getUTCDate();
  const hour = shifted.getUTCHours();
  const midnightUtcMs = Date.UTC(year, month, day, 0, 0, 0, 0) - ISLAND_TZ_OFFSET_MS;
  return { year, month, day, hour, midnightUtcMs };
}

function localDateKey(now: number): string {
  const p = islandDateParts(now);
  return `${p.year}-${String(p.month + 1).padStart(2, "0")}-${String(p.day).padStart(2, "0")}`;
}

/** Evaluates whether 020 心度计 sleep reward is ready (any continuous 6+ hours offline, no clock-hour gate). */
export function evaluateSleepClockStatus(
  bookState: WidgetEngineBookState,
  now: number,
  _explicitHour?: number,
  effectiveLevel?: number,
): { eligible: boolean; alreadyClaimedToday: boolean; coins: number; remainingMs: number; statusLine: string } {
  const today = localDateKey(now);
  const clock = bookState.sleepClock;
  const lv = Number.isFinite(Number(effectiveLevel)) && Number(effectiveLevel) >= 1
    ? Math.floor(Number(effectiveLevel))
    : cardLevelOf(bookState, "020").level;
  const coins = Math.round(resolveCardLevelValue("020", lv, 60));

  const lastAct = Number(clock?.lastActionAt) || 0;
  const elapsedOffline = lastAct > 0 ? Math.max(0, now - lastAct) : 0;
  const latched = Boolean((Number(clock?.claimableCoins) || 0) > 0 || (clock?.eligibleDay && clock.eligibleDay === today));
  const eligible = latched || elapsedOffline >= SLEEP_OFFLINE_REQUIRED_MS;

  if (eligible) {
    return {
      eligible: true,
      alreadyClaimedToday: false,
      coins,
      remainingMs: 0,
      statusLine: "已连续离线满 6 小时，可领安眠金币",
    };
  }
  const remainingMs = lastAct > 0 ? Math.max(0, SLEEP_OFFLINE_REQUIRED_MS - elapsedOffline) : SLEEP_OFFLINE_REQUIRED_MS;
  const remainHours = Math.max(1, Math.ceil(remainingMs / HOUR_MS));
  return {
    eligible: false,
    alreadyClaimedToday: false,
    coins,
    remainingMs,
    statusLine: `再连续离线约 ${remainHours} 小时可领安眠金`,
  };
}

/** Records player activity timestamp for 020 心度计 (latches reward if returning after >=6h offline!). */
export function touchSleepClockAction(bookState: WidgetEngineBookState, now: number): void {
  const safeNow = Number.isFinite(now) ? now : Date.now();
  if (!bookState.sleepClock || typeof bookState.sleepClock !== "object") {
    bookState.sleepClock = {
      lastActionAt: safeNow,
      lastClaimDay: null,
      claimableCoins: 0,
      violatedMidnightDay: null,
      eligibleDay: null,
    };
    return;
  }
  const prevLastAct = Number(bookState.sleepClock.lastActionAt) || 0;
  if (prevLastAct > 0 && safeNow - prevLastAct >= SLEEP_OFFLINE_REQUIRED_MS) {
    bookState.sleepClock.claimableCoins = Math.max(1, Math.floor(Number(bookState.sleepClock.claimableCoins) || 0));
  }
  if (safeNow > prevLastAct) {
    bookState.sleepClock.lastActionAt = safeNow;
  }
}

export interface EvaluatedBuffModifiers {
  pipeline: BookPipelineResult;
  auraLinks: BookAuraLink[];
  badges: ActiveBuffBadge[];
  catalogCount: number;
  cardDiscountPct: number;
  shopDiscountPct: number;
  altMult: number;
  altBurstMult: number;
  altPrimaryBoost: number;
  luckGainMult: number;
  passbookVisible: boolean;
  passbookFloor: number;
  passbookSource: string | null;
  riskDiceMaxCharges: number;
  eventProgressMult: number;
  eventGaugeThresholdMult: number;
  eventPositiveBias: number;
  eventRewardMult: number;
  wanderingRubyMovedCoins: number;
  wanderingRubyStayedCoins: number;
  widgetSpeedMult: number;
  offlineSpeedMult: number;
  offlineExtraSpeed: number;
  eggAutoSpeedMult: number;
  treasuryCoinMult: number;
  treasuryPenalty: number;
  unownedWeightMult: number;
  extraDrawChance: number;
  guaranteedExtraDraw: boolean;
  subAffixAwakenMult: number;
  deckSwapCooldownMult: number;
  storageCapBonus: number;
  doubleTriggerChance: number;
  probEffectMult: number;
  severCap: number;
  // Special rule flags
  hasIfTvPreview: boolean;
  hasSkullXray: boolean;
  hasChameleon: boolean;
  hasPaladin: boolean;
  hasDarkJade: boolean;
  hasAlexandrite: boolean;
  hasRulerInvite: boolean;
  hasBigRock: boolean;
  hasStoneDecoy: boolean;
  hasSignatureBoard: boolean;
  hasCursedStatue: boolean;
  hasTrueSword: boolean;
  hasMoodClock: boolean;
  // Duel flags
  ignoreWall: boolean;
  firstTurnRandomEnemy: boolean;
  stealChooseCard: boolean;
  winExtraSpell: boolean;
  startStun: boolean;
  alwaysFlee: boolean;
  immuneEventNegative: boolean;
  markBestEventChoice: boolean;
  rememberOpponents: boolean;
  doubleCastDuel: boolean;
  startShields: number;
  startWolfWeaken: number;
  duelCoinMult: number;
  firstStrikePierce: boolean;
  firstStrikeIgnoreWall: boolean;
  muscleDuelBoost: boolean;
  walletProtect: boolean;
  fortressStart: boolean;
  fakeArmorDecoy: boolean;
  counterOnSteal: boolean;
  counterStunOnSteal: boolean;
  immuneTeleport: boolean;
  stealCount: number;
  stealPriorityRare: boolean;
  hideStart: boolean;
  revealCards: number;
  seeIntent: boolean;
  growthExpMult: number;
  /** Flat v4-unit XP bonuses for cards immediately left/right of each 016. */
  growthExpBonusByCardId: Readonly<Record<string, number>>;
  villagerCount: number;
  villagerCoinUnits: number;
  kitonCount: number;
  // Phase B level-scaled fields
  rareStoryWeightMult: number;
  soulEscapePct: number;
  highRankWeightPct: number;
  ifTvRerolls: number;
  ifTvFinalPositive: boolean;
  riskDiceRewardMult: number;
  darkJadeCoins: number;
  alexandriteMult: number;
  paladinLuckBonus: number;
  butterflyMaxPity: boolean;
  doubleCastZeroAlert: boolean;
  cursedStatueGain: number;
  duelBonusCoins: Record<string, number>;
}

export function ticketDiscount(slot: Pick<BookPipelineSlotResult, "cardId" | "mimicCardId" | "effectiveMult" | "effectiveLevel" | "active"> & { behaviorLevel?: number }) {
  const id = slot.mimicCardId ?? slot.cardId;
  if (!slot.active || !["266", "027", "102", "110"].includes(id)) return null;
  const basePct =
    id === "102"
      ? 8
      : resolveCardLevelValue(id, slot.behaviorLevel ?? slot.effectiveLevel, id === "266" ? 6 : id === "110" ? 12 : 10);
  // Amplify the discount percentage itself (individual card stays strictly <95% so cost stays positive).
  // Keep 266's level curve fractional result until pack pricing settles it.
  // The other legacy pass cards intentionally retain their integer display
  // contract (for example 102's 8% × 1.08 remains 9%).
  const rawPct = Math.min(95, Math.max(0, basePct * slot.effectiveMult));
  const pct = id === "266" ? Number(rawPct.toFixed(2)) : Math.round(rawPct);
  return { basePct, pct };
}

/**
 * Evaluates all live Buff badges & gameplay modifiers from the Left->Right pipeline
 * plus active timed overlays (004 Hot Spring burst, 033/066/067/068/070/071/14170 consumables, 059 school timer).
 */
export function evaluateActiveBuffs(
  bookState: WidgetEngineBookState,
  ctx: WidgetEngineContext = {},
): EvaluatedBuffModifiers {
  const now = Number.isFinite(Number(ctx.now)) ? Number(ctx.now) : Date.now();
  const deck = Array.isArray(bookState.deck) ? bookState.deck.map(String) : [];
  const altSet = toSet(ctx.altCardIds);
  const ownedSet = toSet(ctx.ownedCardIds);
  const overlays = (Array.isArray(bookState.activeOverlays) ? bookState.activeOverlays : []).filter(
    (o) => (!o.expiresAt || o.expiresAt > now) && (o.chargesLeft === undefined || o.chargesLeft > 0),
  );

  const pipeline = evaluateBookPipeline({
    deck,
    basePages: ctx.basePages ?? 3,
    cardExp: bookState.cardExp,
    v5Affixes: bookState.v5Affixes,
    widgets: bookState.widgets,
    activeOverlays: overlays,
    altCardIds: altSet,
    cushionTargetId: bookState.cushionTargetId,
    now,
    localHour: ctx.localHour,
  });

  const badges: ActiveBuffBadge[] = [];
  const cardDiscountRates: number[] = [];
  let altMult = 1;
  let altBurstMult = 1;
  let altPrimaryBoost = FULL_ART_PRIMARY_BOOST;
  let luckGainMult = 1;
  let passbookVisible = false;
  let passbookFloor = 0;
  let passbookSource: string | null = null;
  let riskDiceMaxCharges: number = RISK_DICE_CHARGE.ownedMaxCharges;
  let eventProgressMult = 1;
  let eventGaugeThresholdMult = 1;
  let eventPositiveBias = 0;
  let eventRewardMult = 1;
  let wanderingRubyMovedCoins = Number(ECONOMY.rubyMoved);
  let wanderingRubyStayedCoins = Number(ECONOMY.rubyStayed);
  let widgetSpeedMult = 1;
  let offlineSpeedMult = 1;
  let offlineExtraSpeed = 0;
  let eggAutoSpeedMult = 1;
  let treasuryCoinMult = 1;
  let treasuryPenalty = 1;
  let unownedWeightMult = 1;
  let extraDrawChance = 0;
  let guaranteedExtraDraw = false;
  let subAffixAwakenMult = 1;
  let storageCapBonus = 0;
  let doubleTriggerChance = 0;
  let probEffectMult = 1;
  let severCap = 2;

  let hasIfTvPreview = false;
  let hasSkullXray = false;
  let hasChameleon = false;
  let hasPaladin = false;
  let hasDarkJade = false;
  let hasAlexandrite = false;
  let hasRulerInvite = false;
  const hasBigRock = pipeline.hasNegativeImmunity;
  const hasStoneDecoy = ownedSet.has("21449");
  let hasSignatureBoard = false;
  let hasCursedStatue = false;
  let hasTrueSword = false;
  let hasMoodClock = false;

  let ignoreWall = false;
  let firstTurnRandomEnemy = false;
  let stealChooseCard = false;
  let winExtraSpell = false;
  let startStun = false;
  let alwaysFlee = false;
  let immuneEventNegative = false;
  let markBestEventChoice = false;
  let rememberOpponents = false;
  let doubleCastDuel = false;
  let startShields = 0;
  let startWolfWeaken = 0;
  let duelCoinMult = 1;
  let firstStrikePierce = false;
  let firstStrikeIgnoreWall = false;
  let muscleDuelBoost = false;
  let walletProtect = false;
  let fortressStart = false;
  let fakeArmorDecoy = false;
  let counterOnSteal = false;
  let counterStunOnSteal = false;
  let immuneTeleport = false;
  let stealCount = 1;
  let stealPriorityRare = false;
  let hideStart = false;
  let revealCards = 0;
  let seeIntent = false;
  let growthExpMult = 1;
  const growthExpBonusByCardId: Record<string, number> = {};
  let villagerCount = 0;
  let villagerCoinUnits = 0;
  let kitonCount = 0;
  let rareStoryWeightMult = 1;
  let soulEscapePct = 0;
  let highRankWeightPct = 0;
  let ifTvRerolls = 0;
  let ifTvFinalPositive = false;
  let riskDiceRewardMult = 1;
  let darkJadeCoins = 25;
  let alexandriteMult = 1;
  // Keep the legacy 10-point fallback for callers that do not equip 084, but
  // do not use that fallback as the equipped card's minimum.  Otherwise Lv.1–3
  // (3 / 6 / 9) were silently promoted to 10.
  let paladinLuckBonus = 0;
  let butterflyMaxPity = false;
  let doubleCastZeroAlert = false;
  let cursedStatueGain = 25;
  const duelBonusCoins: Record<string, number> = {};

  // 016 counts even graduated teammates so leveling up never weakens the team.
  const activeSlots = pipeline.slots.filter((s) => s.active);
  const creatureCount = activeSlots.filter((s) => hasCardTag(s.cardId, "creature")).length;
  // Sold and consumed cards still count as discoveries. Hidden GM entries do not.
  const catalog = new Set([...ownedSet, ...(bookState.catalogUnlocked || [])]);
  for (const id of catalog) if (getCatalogCard(id)?.type === "gm") catalog.delete(id);

  for (const slot of activeSlots) {
    const cardId = slot.cardId;
    const isMimicSlot = cardId === "035" && Boolean(slot.mimicCardId);
    const behaviorId = slot.mimicCardId ?? cardId;
    const mult = slot.effectiveMult;
    const lv = slot.behaviorLevel;
    // Keep physical-card behavior exactly as before.  A copied primary effect
    // uses only 035's outgoing scale (not an incoming family aura), so the
    // copied value is folded once and never re-amplified by this switch.
    const mimicPrimaryScale = isMimicSlot ? Math.max(0, Number(slot.emissionScale) || 1) : 1;
    const scaleMimicAmount = (value: number) => isMimicSlot ? value * mimicPrimaryScale : value;
    const scaleMimicFactor = (factor: number) => isMimicSlot ? 1 + (factor - 1) * mimicPrimaryScale : factor;

    if (cardId === "035") {
      hasChameleon = true;
      if (slot.mimicCardId) {
        const tName = getCatalogCard(slot.mimicCardId)?.name || slot.mimicCardId;
        badges.push({
          id: "buff-035",
          cardId,
          label: `变色龙拟态 · ${tName}`,
          detail: `变色龙猫：容量 +1，模仿「${tName}」的数值增幅，发挥 ${Math.round(resolveCardLevelValue("035", slot.effectiveLevel, 50))}%`,
          accent: "violet",
          icon: "chameleon",
        });
      }
    }

    const badgeCountBeforeSwitch = badges.length;
    switch (behaviorId) {
      case "000": {
        badges.push({ id: `buff-${cardId}`, cardId, label: "支配者祝福 · 主效果 +1 级", detail: resolveCardEffectLine("000", lv), accent: "sun", icon: "stamp" });
        break;
      }
      case "001": {
        const factor = Number((1 + (resolveCardLevelValue("001", lv, 2) - 1) * slot.emissionScale).toFixed(2));
        badges.push({ id: `buff-${cardId}`, cardId, label: `密林 · 生物 ×${factor}`, detail: `一坪的密林：右侧所有生物卡牌效果乘以 ×${factor}`, accent: "leaf", icon: "tree" });
        break;
      }
      case "002": {
        const pages = Math.round(resolveCardLevelValue("002", lv, 4));
        badges.push({ id: `buff-${cardId}`, cardId, label: `海岸线 · 容量 +${pages} 页`, detail: `一坪的海岸线：Book! 书页容量额外 +${pages} 页`, accent: "sea", icon: "pond" });
        break;
      }
      case "010": {
        const w = Number(scaleMimicFactor(resolveCardLevelValue("010", lv, 1.8)).toFixed(2));
        eventPositiveBias += scaleMimicAmount(0.15);
        rareStoryWeightMult = Math.max(rareStoryWeightMult, w);
        badges.push({ id: `buff-${cardId}`, cardId, label: `黄金旅游书 · 稀有权重 ×${w}`, detail: resolveCardEffectLine("010", lv), accent: "sun", icon: "dictionary" });
        break;
      }
      case "011": {
        const baseRewardPct = resolveCardLevelValue("011", lv, 15);
        const rewardPct = Math.round(isMimicSlot ? baseRewardPct * mimicPrimaryScale : baseRewardPct * mult);
        eventPositiveBias += scaleMimicAmount(0.25);
        eventRewardMult += rewardPct / 100;
        markBestEventChoice = true;
        badges.push({ id: `buff-${cardId}`, cardId, label: `天秤 · 正面↑ / 奖励 +${rewardPct}%`, detail: `黄金天秤：提高正面奇遇概率、奇遇奖励 +${rewardPct}% 并标出最优选项`, accent: "sun", icon: "scale" });
        break;
      }
      case "013": {
        passbookVisible = true;
        const base = passbookFloorForLevel(lv);
        const floor = mult === 1 ? base : Math.floor(100 * repeatedChance(base / 100, mult));
        if (floor > passbookFloor) {
          passbookFloor = floor;
          passbookSource = cardId;
        }
        badges.push({ id: `buff-${cardId}`, cardId, label: `奇运留底 ${passbookFloor} 点`, detail: `触发满运大吉后，奇运从 ${passbookFloor} 点重新积蓄`, accent: "sun", icon: "passbook" });
        break;
      }
      case "014": {
        severCap = Math.max(severCap, Math.round(resolveCardLevelValue("014", lv, 2)));
        break;
      }
      case "016": {
        // 016 is a flat, strict-unit adjacency effect in v4. It never turns
        // into a team-wide percentage and never grants a bonus to a distant
        // card: only the immediately active left/right slots are targeted.
        const perCard = Math.max(0, Math.round(scaleMimicAmount(resolveCardLevelValue("016", lv, 1))));
        if (perCard > 0) {
          for (const neighborIndex of [slot.index - 1, slot.index + 1]) {
            const neighbor = pipeline.slots[neighborIndex];
            if (!neighbor?.active) continue;
            growthExpBonusByCardId[neighbor.cardId] = (growthExpBonusByCardId[neighbor.cardId] || 0) + perCard;
          }
          badges.push({ id: `buff-${cardId}`, cardId, label: `妖精王 · 左右每次经验 +${perCard} 点`, detail: resolveCardEffectLine("016", lv), accent: "leaf", icon: "bell" });
        }
        break;
      }
      case "019": {
        const chance = Math.min(100, Math.round(scaleMimicAmount(resolveCardLevelValue("019", lv, 80))));
        soulEscapePct = Math.max(soulEscapePct, chance);
        badges.push({ id: `buff-${cardId}`, cardId, label: `游魂枕 · ${chance}% 安全脱身`, detail: resolveCardEffectLine("019", lv), accent: "sky", icon: "bubble" });
        break;
      }
      case "020":
        hasMoodClock = true;
        break;
      case "021": {
        hasSkullXray = true;
        seeIntent = true;
        highRankWeightPct += Math.round(scaleMimicAmount(resolveCardLevelValue("021", lv, 3)));
        badges.push({ id: `buff-${cardId}`, cardId, label: `骷髅眼镜 · A+ 权重 +${highRankWeightPct}%`, detail: resolveCardEffectLine("021", lv), accent: "violet", icon: "camera" });
        break;
      }
      case "024": {
        hasIfTvPreview = true;
        const posPct = Math.round(scaleMimicAmount(resolveCardLevelValue("024", lv, 4)));
        eventPositiveBias += posPct / 100;
        ifTvRerolls = Math.max(ifTvRerolls, lv >= 4 ? 2 : 1);
        if (lv >= 7) ifTvFinalPositive = true;
        badges.push({ id: `buff-${cardId}`, cardId, label: `如果电视 · 换台 ${ifTvRerolls} 次`, detail: resolveCardEffectLine("024", lv), accent: "sky", icon: "tv" });
        break;
      }
      case "025":
        riskDiceMaxCharges = Math.max(
          riskDiceMaxCharges,
          RISK_DICE_CHARGE.ownedMaxCharges + Math.max(0, Math.floor(Number(slot.subMods.capacityBonus) || 0)),
        );
        riskDiceRewardMult = Math.max(riskDiceRewardMult, resolveCardLevelValue("025", lv, 1));
        break;
      case "026": {
        const offlinePct = resolveCardLevelValue("026", lv, 50) / 100;
        const onlinePct = ECONOMY.dwarfOnlinePct / 100;
        widgetSpeedMult += onlinePct * mult;
        offlineSpeedMult += offlinePct * mult;
        offlineExtraSpeed += (offlinePct - onlinePct) * mult;
        badges.push({ id: `buff-${cardId}`, cardId, label: `小矮人 · 离线 +${Number((offlinePct * 100 * mult).toFixed(1))}%`, detail: `离线提速 ${Number((offlinePct * 100 * mult).toFixed(1))}%，在线提速 ${Number((ECONOMY.dwarfOnlinePct * mult).toFixed(1))}%`, accent: "leaf", icon: "bell" });
        break;
      }
      case "027": {
        const { pct } = ticketDiscount(slot)!;
        cardDiscountRates.push(pct);
        badges.push({ id: `buff-${cardId}`, cardId, label: `通行券 · 折扣 ${Math.round(pct)}%`, detail: `万用通行回数券：商店买包折上折 ${Math.round(pct)}%`, accent: "leaf", icon: "ticket" });
        break;
      }
      case "028": {
        firstTurnRandomEnemy = true;
        duelBonusCoins["028"] = Math.max(duelBonusCoins["028"] || 0, Math.round(scaleMimicAmount(resolveCardLevelValue("028", lv, 10))));
        badges.push({ id: `buff-${cardId}`, cardId, label: "遥控器 · 敌首回合乱出", detail: resolveCardEffectLine("028", lv), accent: "coral", icon: "dial" });
        break;
      }
      case "034": {
        stealChooseCard = true;
        duelBonusCoins["034"] = Math.max(duelBonusCoins["034"] || 0, Math.round(scaleMimicAmount(resolveCardLevelValue("034", lv, 10))));
        badges.push({ id: `buff-${cardId}`, cardId, label: "万能问卷 · 偷牌自选", detail: resolveCardEffectLine("034", lv), accent: "sea", icon: "survey" });
        break;
      }
      case "047": {
        const speedBonus = (resolveCardLevelValue("047", lv, 10) / 100) * mult;
        widgetSpeedMult += speedBonus;
        badges.push({ id: `buff-${cardId}`, cardId, label: `睡眠少女 · 提速 +${Number((speedBonus * 100).toFixed(1))}%`, detail: "全队提速。离线时按份储存的容量翻倍", accent: "violet", icon: "watch" });
        break;
      }
      case "048": {
        const pct = Math.round(resolveCardLevelValue("048", lv, 30) * mult);
        badges.push({ id: `buff-${cardId}`, cardId, label: `香气少女 · 右侧 2 张 +${pct}%`, detail: `使右侧 2 张卡牌的主效果提升 +${pct}%`, accent: "pink", icon: "spring" });
        break;
      }
      case "049": {
        const bonus = (resolveCardLevelValue("049", lv, 20) / 100) * mult;
        treasuryCoinMult += bonus;
        const bonusPct = Number((bonus * 100).toFixed(1));
        badges.push({ id: `buff-${cardId}`, cardId, label: `人鱼歌声 · 产金 +${bonusPct}%`, detail: "全队产金增加。点产金卡查看每份收益", accent: "sea", icon: "mermaid" });
        break;
      }
      case "050": {
        const factor = Number((1 + (resolveCardLevelValue("050", lv, 1.4) - 1) * mult).toFixed(2));
        unownedWeightMult += factor - 1;
        badges.push({ id: `buff-${cardId}`, cardId, label: `恐龙进化 · 新卡 ×${factor}`, detail: `掌上恐龙 Lv.${lv}：开包未收录新卡权重 ×${factor}`, accent: "leaf", icon: "dino" });
        break;
      }
      case "054": {
        const pct = Math.round(resolveCardLevelValue("054", lv, 30) * mult);
        subAffixAwakenMult += pct / 100;
        if (lv >= 7) butterflyMaxPity = true;
        badges.push({ id: `buff-${cardId}`, cardId, label: `凤蝶 · 觉醒机会 ×${Number((1 + pct / 100).toFixed(2))}`, detail: resolveCardEffectLine("054", lv), accent: "pink", icon: "butterfly" });
        break;
      }
      case "055": {
        duelBonusCoins["055"] = Math.max(duelBonusCoins["055"] || 0, Math.round(resolveCardLevelValue("055", lv, 10)));
        break;
      }
      case "057": {
        walletProtect = true;
        const pages = resolveCardLevelValue("057", lv, 2);
        badges.push({ id: `buff-${cardId}`, cardId, label: `藏身处 · 容量 +${pages} 页 / 护钱包`, detail: resolveCardEffectLine("057", lv), accent: "sun", icon: "pouch" });
        break;
      }
      case "073": {
        hasDarkJade = true;
        darkJadeCoins = Math.max(darkJadeCoins, Math.round(scaleMimicAmount(resolveCardLevelValue("073", lv, 25))));
        badges.push({ id: `buff-${cardId}`, cardId, label: `黑暗翡翠 · 转祸 +${darkJadeCoins} 金`, detail: resolveCardEffectLine("073", lv), accent: "leaf", icon: "pouch" });
        break;
      }
      case "075": {
        hasAlexandrite = true;
        alexandriteMult = Math.max(alexandriteMult, scaleMimicFactor(resolveCardLevelValue("075", lv, 1)));
        badges.push({ id: `buff-${cardId}`, cardId, label: `变色石 · 奇遇 ×${Number(alexandriteMult.toFixed(2))}`, detail: resolveCardEffectLine("075", lv), accent: "violet", icon: "dice" });
        break;
      }
      case "076": {
        // The journey records the source card's value at event time.  Claiming
        // later must not re-amplify an old Ruby balance after a deck swap or
        // level-up, while a 035 mimic still follows the same live multiplier.
        const moved = resolveCardLevelValue("076", lv, ECONOMY.rubyMoved);
        const sourceMult = Math.max(0.25, Number(mult) || 1);
        wanderingRubyMovedCoins = Math.max(
          wanderingRubyMovedCoins,
          Math.round(moved * sourceMult),
        );
        wanderingRubyStayedCoins = Math.max(wanderingRubyStayedCoins, ECONOMY.rubyStayed);
        break;
      }
      case "077": {
        const factor = Number((1 + (resolveCardLevelValue("077", lv, 1.4) - 1) * mult).toFixed(2));
        altMult += factor - 1;
        badges.push({ id: `buff-${cardId}`, cardId, label: `绿宝石 · 异画机会 ×${factor}`, detail: `召唤美的绿宝石：异画判定机会 ×${factor}，付费包出异画赠 1 张稀有券`, accent: "leaf", icon: "spring" });
        break;
      }
      case "081": {
        const dexBlocks = Math.floor(catalog.size / 20);
        const bonus = dexBlocks * (ECONOMY.planetBlockPct / 100) * mult;
        const gemFactor = Number((1 + (resolveCardLevelValue("081", lv, 2) - 1) * slot.emissionScale).toFixed(2));
        treasuryCoinMult += bonus;
        badges.push({ id: `buff-${cardId}`, cardId, label: `蓝色行星 · 宝石 ×${gemFactor}`, detail: `右侧宝石效果 ×${gemFactor}，图鉴产金 +${Number((bonus * 100).toFixed(1))}%`, accent: "sky", icon: "pond" });
        break;
      }
      case "082": {
        counterOnSteal = true;
        counterStunOnSteal = true;
        eventProgressMult += scaleMimicAmount(0.1);
        duelBonusCoins["082"] = Math.max(duelBonusCoins["082"] || 0, Math.round(scaleMimicAmount(resolveCardLevelValue("082", lv, 10))));
        badges.push({ id: `buff-${cardId}`, cardId, label: "天罚之杖 · 被偷反抢眩晕", detail: resolveCardEffectLine("082", lv), accent: "coral", icon: "scale" });
        break;
      }
      case "083": {
        ignoreWall = true;
        hasTrueSword = true;
        eventProgressMult += scaleMimicAmount(0.1);
        duelBonusCoins["083"] = Math.max(duelBonusCoins["083"] || 0, Math.round(scaleMimicAmount(resolveCardLevelValue("083", lv, 10))));
        badges.push({ id: `buff-${cardId}`, cardId, label: "真实之剑 · 无视防壁", detail: resolveCardEffectLine("083", lv), accent: "sky", icon: "scale" });
        break;
      }
      case "084": {
        hasPaladin = true;
        paladinLuckBonus = Math.max(paladinLuckBonus, Math.round(scaleMimicAmount(resolveCardLevelValue("084", lv, 3))));
        badges.push({ id: `buff-${cardId}`, cardId, label: `圣骑士 · 弹凶 / 反射`, detail: resolveCardEffectLine("084", lv), accent: "leaf", icon: "scale" });
        break;
      }
      case "085": {
        const shieldCount = lv >= 7 ? 3 : 2;
        startShields += shieldCount;
        immuneEventNegative = true;
        duelBonusCoins["085"] = Math.max(duelBonusCoins["085"] || 0, Math.round(scaleMimicAmount(resolveCardLevelValue("085", lv, 20))));
        badges.push({ id: `buff-${cardId}`, cardId, label: `替身之铠 · 开局 ${shieldCount} 盾`, detail: resolveCardEffectLine("085", lv), accent: "sky", icon: "scale" });
        break;
      }
      case "087": {
        immuneTeleport = true;
        fortressStart = true;
        const progPct = scaleMimicAmount(resolveCardLevelValue("087", lv, 10) / 100);
        eventProgressMult += progPct;
        badges.push({ id: `buff-${cardId}`, cardId, label: `信念之盾 · 旅途 +${Math.round(progPct * 100)}%`, detail: resolveCardEffectLine("087", lv), accent: "sun", icon: "scale" });
        break;
      }
      case "088": {
        startStun = true;
        firstStrikeIgnoreWall = true;
        eventProgressMult += scaleMimicAmount(0.1);
        duelBonusCoins["088"] = Math.max(duelBonusCoins["088"] || 0, Math.round(scaleMimicAmount(resolveCardLevelValue("088", lv, 10))));
        badges.push({ id: `buff-${cardId}`, cardId, label: "大金槌 · 开局震晕", detail: resolveCardEffectLine("088", lv), accent: "coral", icon: "scale" });
        break;
      }
      case "090": {
        rememberOpponents = true;
        const count = Math.round(resolveCardLevelValue("090", lv, 2));
        revealCards = Math.max(revealCards, count);
        badges.push({ id: `buff-${cardId}`, cardId, label: count >= 99 ? "记忆之盔 · 敌方全明牌" : `记忆之盔 · 翻开 ${count} 张`, detail: resolveCardEffectLine("090", lv), accent: "violet", icon: "camera" });
        break;
      }
      case "091": {
        doubleCastDuel = true;
        if (lv >= 7) doubleCastZeroAlert = true;
        duelBonusCoins["091"] = Math.max(duelBonusCoins["091"] || 0, Math.round(resolveCardLevelValue("091", lv, 10)));
        badges.push({ id: `buff-${cardId}`, cardId, label: lv >= 7 ? "模型王 · 双施法且零警戒" : "模型王 · 单回合双施法", detail: resolveCardEffectLine("091", lv), accent: "coral", icon: "forge" });
        break;
      }
      case "094": {
        stealPriorityRare = true;
        stealCount = Math.max(stealCount, lv >= 3 ? 2 : 1);
        eventProgressMult += scaleMimicAmount(0.1);
        duelBonusCoins["094"] = Math.max(duelBonusCoins["094"] || 0, Math.round(scaleMimicAmount(resolveCardLevelValue("094", lv, 15))));
        badges.push({ id: `buff-${cardId}`, cardId, label: lv >= 3 ? "盗贼之剑 · 稀有双偷" : "盗贼之剑 · 偷牌锁稀有", detail: resolveCardEffectLine("094", lv), accent: "coral", icon: "scale" });
        break;
      }
      case "095": {
        hideStart = true;
        alwaysFlee = true;
        const progPct = scaleMimicAmount(resolveCardLevelValue("095", lv, 10) / 100);
        eventProgressMult += progPct;
        badges.push({ id: `buff-${cardId}`, cardId, label: `秘密斗篷 · 暗幕 / 旅途 +${Math.round(progPct * 100)}%`, detail: resolveCardEffectLine("095", lv), accent: "violet", icon: "bubble" });
        break;
      }
      case "099": {
        const extra = 2;
        storageCapBonus += extra;
        const claimPct = Math.round(resolveCardLevelValue("099", lv, 5));
        badges.push({ id: `buff-${cardId}`, cardId, label: `熊猫管家 · 储量 +${extra} / 代领 +${claimPct}%`, detail: resolveCardEffectLine("099", lv), accent: "sun", icon: "bell" });
        break;
      }
      case "101": {
        // Add progress per point, so a second map still helps without a hidden cutoff.
        const base = resolveCardLevelValue("101", lv, 20) / 100;
        const before = eventGaugeThresholdMult;
        eventGaugeThresholdMult = 1 / (1 / before + base / (1 - base) * mult);
        const reducePct = Math.round(100 * (1 - eventGaugeThresholdMult));
        badges.push({ id: `buff-${cardId}`, cardId, label: `详细地图 · 合计门槛 -${reducePct}%`, detail: `岛屿旅途触发门槛合计降低 ${reducePct}%`, accent: "leaf", icon: "parcel" });
        break;
      }
      case "102":
      case "110": {
        const { pct } = ticketDiscount(slot)!;
        cardDiscountRates.push(pct);
        const invite = behaviorId === "110";
        if (invite) hasRulerInvite = true;
        const label = invite ? "支配者邀请" : "兑换券";
        badges.push({ id: `buff-${cardId}`, cardId, label: `${label} · 折扣 ${Math.round(pct)}%`, detail: `${label}：商店买包折上折 ${Math.round(pct)}%` + (invite ? "，利梅罗城堡问答大会享 1 次豁免" : ""), accent: "sun", icon: "ticket" });
        break;
      }
      case "263": {
        villagerCount += 1;
        const coinsPerJourney = resolveCardLevelValue("263", lv, VILLAGER_JOURNEY_COINS);
        villagerCoinUnits += (coinsPerJourney / Math.max(1, VILLAGER_JOURNEY_COINS)) * mult;
        break;
      }
      case "266": {
        const { pct } = ticketDiscount(slot)!;
        cardDiscountRates.push(pct);
        badges.push({ id: `buff-${cardId}`, cardId, label: `通行票 · 折扣 ${pct}%`, detail: `通行票：商店买包折上折 ${pct}%`, accent: "leaf", icon: "ticket" });
        break;
      }
      case "598": {
        startWolfWeaken = Math.min(3, startWolfWeaken + Math.max(0, creatureCount - 1));
        duelBonusCoins["598"] = Math.max(duelBonusCoins["598"] || 0, Math.round(scaleMimicAmount(resolveCardLevelValue("598", lv, 10))));
        break;
      }
      case "7018": {
        kitonCount += mult;
        break;
      }
      case "unnumbered-cursed-statue-of-lady-luck": {
        hasCursedStatue = true;
        cursedStatueGain = Math.max(cursedStatueGain, Math.round(scaleMimicAmount(resolveCardLevelValue("unnumbered-cursed-statue-of-lady-luck", lv, 25))));
        break;
      }
      case "unnumbered-non-beckoning-cat": {
        const baseCat = resolveCardLevelValue("unnumbered-non-beckoning-cat", lv, 1.45);
        const factor = Number((1 + (baseCat - 1) * mult).toFixed(2));
        altMult += factor - 1;
        if (!hasBigRock) treasuryPenalty *= 0.85;
        badges.push({ id: `buff-${cardId}`, cardId, label: `不招财猫 · 异画机会 ×${factor}`, detail: `${hasBigRock ? "已免除减产" : "产金 -15%"}，异画判定机会 ×${factor}`, accent: "pink", icon: "spring" });
        break;
      }
      case "unnumbered-holy-golden-flag": {
        const basePct = resolveCardLevelValue("unnumbered-holy-golden-flag", lv, 25);
        const pct = Math.round(basePct * (isMimicSlot ? mimicPrimaryScale : mult));
        duelCoinMult += pct / 100;
        eventProgressMult += scaleMimicAmount(0.1);
        badges.push({ id: `buff-${cardId}`, cardId, label: `神圣金旗 · 胜战金币 +${pct}%`, detail: `对决获胜时，结算金币 +${pct}%，旅途推进 +10%`, accent: "sun", icon: "stamp" });
        break;
      }
      case "unnumbered-white-spear-of-glory": {
        firstStrikePierce = true;
        eventProgressMult += scaleMimicAmount(0.1);
        duelBonusCoins["unnumbered-white-spear-of-glory"] = Math.max(
          duelBonusCoins["unnumbered-white-spear-of-glory"] || 0,
          Math.round(scaleMimicAmount(resolveCardLevelValue("unnumbered-white-spear-of-glory", lv, 10))),
        );
        badges.push({ id: `buff-${cardId}`, cardId, label: "荣耀白枪 · 破壁不加警戒", detail: resolveCardEffectLine("unnumbered-white-spear-of-glory", lv), accent: "sky", icon: "scale" });
        break;
      }
      default: {
        // Hatched Master Eggs (037–045): grow Lv.1 -> Lv.7 post-hatch!
        if (MASTER_EGG_SET.has(behaviorId)) {
          const wBehavior = bookState.widgets?.[behaviorId];
          const rawExp = Math.max(0, Math.floor(Number(bookState.cardExp?.[behaviorId]) || 0));
          const hatched = Boolean(wBehavior?.hatched || rawExp >= EGG_HATCH_EXP);
          if (hatched && EGG_AWAKE_BUFFS[behaviorId]) {
            const awake = EGG_AWAKE_BUFFS[behaviorId];
            const eggVal = resolveCardLevelValue(behaviorId, lv);
            badges.push({
              id: `buff-egg-${behaviorId}`,
              cardId,
              label: `${awake.label.split(" · ")[0]} · Lv.${lv}`,
              detail: resolveCardEffectLine(behaviorId, lv) || awake.detail,
              accent: awake.accent,
              icon: "egg",
            });
            if (behaviorId === "037") widgetSpeedMult += eggVal / 100;
            if (behaviorId === "038") altPrimaryBoost = Math.max(altPrimaryBoost, eggVal / 100);
            if (behaviorId === "041") eventProgressMult += eggVal / 100;
            if (behaviorId === "042") growthExpMult += eggVal / 100;
            if (behaviorId === "043") probEffectMult *= eggVal;
            if (behaviorId === "044") extraDrawChance += eggVal / 100;
            if (behaviorId === "045") {
              cardDiscountRates.push(10);
              treasuryCoinMult += eggVal / 100;
            }
          }
        }
        break;
      }
    }
    if (isMimicSlot) {
      badges.length = badgeCountBeforeSwitch;
    }
  }

  // Apply Active Overlays (004 Hot Spring burst, 059 school timer, 068 vigor, 070 muscle, 071 pheromone)
  for (const ov of overlays) {
    badges.push({
      id: ov.id,
      cardId: ov.cardId,
      label: ov.label,
      detail: ov.detail,
      accent: ov.accent,
      icon: getWidgetManifest(ov.cardId)?.icon || "spring",
      expiresAt: ov.expiresAt ?? null,
    });
    if (ov.kind === "spring_alt_burst") {
      altBurstMult *= Number(ov.value) || 2;
    } else if (ov.kind === "language_school_timer") {
      cardDiscountRates.push(10);
      eventRewardMult += (Number(ov.value) || 35) / 100;
    } else if (ov.kind === "vigor_double_trigger") {
      doubleTriggerChance = 1;
    } else if (ov.kind === "muscle_duel_boost") {
      muscleDuelBoost = true;
    } else if (ov.kind === "pheromone_extra_draw") {
      guaranteedExtraDraw = true;
    }
  }

  // Phase B multiplicative stacking ("折上折") with zero arbitrary 50% cap!
  const cardDiscountPct = Number((combineDiscountRates(cardDiscountRates) * 100).toFixed(2));
  // Legacy activeTempBuffs support (098 silver half-price, 054 butterfly powder, 063 restaurant nutrient)
  const tempBuffs = Array.isArray(bookState.activeTempBuffs) ? bookState.activeTempBuffs : [];
  for (const tb of tempBuffs) {
    if (tb.expiresAt && tb.expiresAt <= now) continue;
    if (tb.chargesLeft !== undefined && tb.chargesLeft <= 0) continue;
    badges.push({
      id: tb.id,
      cardId: tb.cardId,
      label: (tb.chargesLeft ?? 0) > 1 ? `${tb.label} ×${tb.chargesLeft}` : tb.label,
      detail: tb.detail,
      accent: tb.accent,
      icon: getWidgetManifest(tb.cardId)?.icon || "pouch",
      expiresAt: tb.expiresAt ?? null,
    });
    if (tb.kind === "growth_boost") growthExpMult += Number(tb.value) || 0.4;
    if (tb.kind === "speed_boost") widgetSpeedMult += Number(tb.value) || 0.4;
    if (tb.kind === "event_reward_boost") eventRewardMult += Number(tb.value) || 0.1;
  }

  // 043 provides extra chances, never a second copy of the prize.
  extraDrawChance = repeatedChance(extraDrawChance, probEffectMult);
  const bestCouponPct = bestPackCoupon(tempBuffs, null, now).pct;
  const shopDiscountPct = Math.max(cardDiscountPct, bestCouponPct);

  return {
    pipeline,
    auraLinks: pipeline.auraLinks,
    badges,
    catalogCount: catalog.size,
    cardDiscountPct,
    shopDiscountPct,
    altMult: Number(altMult.toFixed(3)),
    altBurstMult: Number(altBurstMult.toFixed(3)),
    altPrimaryBoost,
    luckGainMult: Number(luckGainMult.toFixed(3)),
    passbookVisible,
    passbookFloor,
    passbookSource,
    riskDiceMaxCharges,
    eventProgressMult: Number(eventProgressMult.toFixed(3)),
    eventGaugeThresholdMult: Number(eventGaugeThresholdMult.toFixed(3)),
    eventPositiveBias: Number(eventPositiveBias.toFixed(3)),
    eventRewardMult: Number(eventRewardMult.toFixed(3)),
    wanderingRubyMovedCoins: Math.max(0, Math.round(wanderingRubyMovedCoins)),
    wanderingRubyStayedCoins: Math.max(0, Math.round(wanderingRubyStayedCoins)),
    widgetSpeedMult: Number(widgetSpeedMult.toFixed(3)),
    offlineSpeedMult: Number(offlineSpeedMult.toFixed(3)),
    offlineExtraSpeed: Number(offlineExtraSpeed.toFixed(3)),
    eggAutoSpeedMult: Number(eggAutoSpeedMult.toFixed(3)),
    treasuryCoinMult: Number((treasuryCoinMult * treasuryPenalty).toFixed(3)),
    treasuryPenalty,
    unownedWeightMult: Number(unownedWeightMult.toFixed(3)),
    extraDrawChance,
    guaranteedExtraDraw,
    subAffixAwakenMult: Number(subAffixAwakenMult.toFixed(3)),
    deckSwapCooldownMult: 0, // Zero global swap cooldown in v6!
    storageCapBonus,
    doubleTriggerChance: Number(doubleTriggerChance.toFixed(3)),
    probEffectMult: Number(probEffectMult.toFixed(3)),
    severCap,
    hasIfTvPreview,
    hasSkullXray,
    hasChameleon,
    hasPaladin,
    hasDarkJade,
    hasAlexandrite,
    hasRulerInvite,
    hasBigRock,
    hasStoneDecoy,
    hasSignatureBoard,
    hasCursedStatue,
    hasTrueSword,
    hasMoodClock,
    ignoreWall,
    firstTurnRandomEnemy,
    stealChooseCard,
    winExtraSpell,
    startStun,
    alwaysFlee,
    immuneEventNegative,
    markBestEventChoice,
    rememberOpponents,
    doubleCastDuel,
    startShields,
    startWolfWeaken,
    duelCoinMult: Number(duelCoinMult.toFixed(3)),
    firstStrikePierce,
    firstStrikeIgnoreWall,
    muscleDuelBoost,
    walletProtect,
    fortressStart,
    fakeArmorDecoy,
    counterOnSteal,
    counterStunOnSteal,
    immuneTeleport,
    stealCount,
    stealPriorityRare,
    hideStart,
    revealCards,
    seeIntent,
    growthExpMult: Number(growthExpMult.toFixed(3)),
    growthExpBonusByCardId: Object.freeze(Object.fromEntries(
      Object.entries(growthExpBonusByCardId).map(([id, value]) => [id, Math.max(0, Math.round(value))]),
    )),
    villagerCount,
    villagerCoinUnits: Number(villagerCoinUnits.toFixed(3)),
    kitonCount,
    rareStoryWeightMult: Number(rareStoryWeightMult.toFixed(3)),
    soulEscapePct,
    highRankWeightPct,
    ifTvRerolls,
    ifTvFinalPositive,
    riskDiceRewardMult: Number(riskDiceRewardMult.toFixed(3)),
    darkJadeCoins,
    alexandriteMult: Number(alexandriteMult.toFixed(3)),
    paladinLuckBonus: hasPaladin ? paladinLuckBonus : 10,
    butterflyMaxPity,
    doubleCastZeroAlert,
    cursedStatueGain,
    duelBonusCoins,
  };
}

export function widgetDoubleChance(
  buffs: EvaluatedBuffModifiers,
  slot: BookPipelineSlotResult | undefined,
  fortune = slot?.subMods.fortuneChance ?? 0,
): number {
  const local = anyChance(fortune, slot?.extraDoubleChance ?? 0, slot?.retriggerChance ?? 0);
  return anyChance(repeatedChance(local, buffs.probEffectMult), buffs.doubleTriggerChance);
}

function taxCap(level: number): number {
  return 240 + Math.max(0, level - 1) * 30;
}

// 089 scales the rebate rate by level + effectiveMult; preview, housekeeper and
// collection share the exact same formula.
function taxGauntletQuote(entry: WidgetStateEntry, level: number, effectiveMult: number) {
  const legacy = Math.max(0, Math.floor(Number(entry.custom?.taxCoins) || 0));
  const paid = Math.max(0, Number(entry.custom?.taxPaid) || 0);
  const carry = Math.max(0, Number(entry.custom?.taxRemainder) || 0);
  const pending = pendingReturn(entry);
  const multiplier = Math.max(1, effectiveMult);
  const basePct = resolveCardLevelValue("089", level, ECONOMY.taxBasePct);
  const ratePct = basePct + ECONOMY.taxBonusPct * (1 - 1 / multiplier);
  const refund = paid * (ratePct / 100) + carry;
  const whole = Math.floor(refund + 1e-8);
  const cap = taxCap(level);
  const legacyOverflow = Math.max(0, legacy - cap);
  const accrued = Math.min(cap, Math.round(Math.min(legacy, cap) * multiplier) + whole);
  const raw = Math.min(cap, pending + accrued);
  return {
    cap, ratePct, raw,
    deferred: Math.min(ECONOMY.maxReturn, pending + accrued - raw + legacyOverflow),
    remainder: Math.max(0, refund - whole),
    hasSource: legacy > 0 || paid > 0 || pending > 0,
    hasNewTax: legacy > 0 || paid > 0,
  };
}

function formatProducerCoinNote(
  previewCoins: number | undefined,
  vigorActive: boolean,
): string {
  if (previewCoins == null) return "";
  return `可领 +${previewCoins} 金币${vigorActive ? "（精力双倍）" : ""}`;
}

const PANDA_SIMPLE_TREASURY_IDS: readonly string[] = Object.freeze([
  ...cardRegistry.derivePandaSimpleTreasuryIds(),
  "089",
]);

function canPandaHarvestStage(
  id: StagedId, state: WidgetEngineBookState, buffs: EvaluatedBuffModifiers, now: number, alts: Set<string>,
): boolean {
  const entry = state.widgets?.[id];
  if (!entry || !buffs.pipeline.byCardId.get(id)?.active) return false;
  const interval = effectiveShortAccrualIntervalMs(id, state, buffs, alts);
  const stock = stagedOutput(id, entry, now, interval, 1);
  // Wine is only auto-collected at its premium peak. The pond follows the
  // same opt-in timing rule: Panda waits for the 2,048-fish ceiling so it
  // never silently destroys a player's manual small-catch / growth gamble.
  return stock.full;
}

function isMasterEggWarmable(
  bookState: WidgetEngineBookState,
  cardId: string,
  buffEval: EvaluatedBuffModifiers,
  now: number,
  _altSet: Set<string>,
): boolean {
  if (!MASTER_EGG_SET.has(cardId)) return false;
  const slot = buffEval.pipeline.byCardId.get(cardId);
  if (!slot?.active) return false;
  const rawExp = Math.max(0, Math.floor(Number(bookState.cardExp?.[cardId]) || 0));
  const entry = bookState.widgets?.[cardId];
  if (entry?.hatched || rawExp >= EGG_HATCH_EXP) return false;
  if ((Number(entry?.cooldownUntil) || 0) > now) return false;
  return eggProgressOf(bookState, cardId, entry) < EGG_HATCH_EXP;
}

function countPandaReadyTargets(
  bookState: WidgetEngineBookState,
  buffEval: EvaluatedBuffModifiers,
  now: number,
  altSet: Set<string>,
): { claimable: number; warmable: number } {
  let claimable = 0;
  let warmable = 0;
  for (const slot of buffEval.pipeline.slots) {
    if (!slot.active) continue;
    const cid = slot.cardId;
    if (cid === "006" || cid === "008") {
      if (canPandaHarvestStage(cid, bookState, buffEval, now, altSet)) claimable += 1;
      continue;
    }
    if (cid === "089") {
      const entry = bookState.widgets?.["089"];
      if (!entry) continue;
      const proc = widgetDoubleChance(buffEval, slot) >= 1 ? 2 : 1;
      const { raw } = taxGauntletQuote(entry, slot.effectiveLevel, slot.effectiveMult * proc);
      if (raw > 0 && previewWidgetCoins(bookState, "089", raw) > 0) {
        claimable += 1;
      }
      continue;
    }
    if (PANDA_SIMPLE_TREASURY_IDS.includes(cid)) {
      const m = getWidgetManifest(cid);
      if (!m) continue;
      const entry = bookState.widgets?.[cid];
      const subMods = slot.subMods ?? evaluateCardSubAffixMods(bookState.v5Affixes?.[cid] as never, altSet.has(cid));
      const maxCharges = treasuryCapacity(cid, buffEval, entry);
      const effectiveSpeed = productionSpeed(slot.localSpeedMult ?? subMods.hasteMult, buffEval.widgetSpeedMult, slot.isTimedProducer);
      const interval = Math.max(1_000, Math.round(m.cooldownMs / Math.max(0.5, effectiveSpeed)));
      const anchor = Number(entry?.accrualAt) || now;
      const baseCharges = Math.max(0, Math.floor(Number(entry?.charges) || 0));
      const pendingUnits = readChargeAccrualLedger(entry)?.units || 0;
      const liveCapacity = Math.max(0, maxCharges - pendingUnits);
      const liveUnits = Math.min(liveCapacity, baseCharges + Math.max(0, now - anchor) / interval);
      if (Math.floor(pendingUnits + liveUnits + 1e-9) > 0) claimable += 1;
      continue;
    }
    if (isMasterEggWarmable(bookState, cid, buffEval, now, altSet)) {
      warmable += 1;
    }
  }
  return { claimable, warmable };
}

/** Three vouchers advance the permanent 017 register, even if its last copy was spent. */
function angelVoucherUpgrade(bookState: WidgetEngineBookState, ctx: WidgetEngineContext, hasCopy: boolean) {
  if (bookState.catalogStereoUnlocked?.includes("017")) return null;
  if (bookState.catalogAltUnlocked?.includes("017") || toSet(ctx.altCardIds).has("017")) return "stereo";
  return hasCopy || bookState.catalogUnlocked?.includes("017") ? "alt" : null;
}

/**
 * Classifies owned regular Book! cards eligible for 017 Angel's Breath.
 * Once every owned eligible regular Book! card already has full art, 017 enters
 * `affixOnlyFallback` mode so it can still bestow SS sub-affixes and reset
 * its charge (so 102 Vouchers can advance the following cycle).
 */
function getAngelBlessTargets(
  bookState: WidgetEngineBookState,
  ownedSet: ReadonlySet<string>,
  altSet: ReadonlySet<string>,
): { eligibleIds: string[]; nonAltIds: string[]; affixOnlyFallback: boolean } {
  const unlockedAlts = new Set<string>([
    ...altSet,
    ...(Array.isArray(bookState.catalogAltUnlocked) ? bookState.catalogAltUnlocked.map(String) : []),
  ]);
  const eligibleIds: string[] = [];
  const nonAltIds: string[] = [];
  for (const id of ownedSet) {
    if (id === "017" || RESERVED_EVENT_CARD_IDS.has(id)) continue;
    const card = getCatalogCard(id);
    if (!card || !isGameDeckCard(card)) continue;
    eligibleIds.push(id);
    if (!unlockedAlts.has(id)) nonAltIds.push(id);
  }
  return {
    eligibleIds,
    nonAltIds,
    affixOnlyFallback: eligibleIds.length > 0 && nonAltIds.length === 0,
  };
}

/** Evaluates live visual views for every widget card in `cardIds` (defaults to `bookState.deck`). */
function expiredProductionOverlays(
  bookState: WidgetEngineBookState,
  now: number,
): ActiveOverlayBuff[] {
  return (Array.isArray(bookState.activeOverlays) ? bookState.activeOverlays : [])
    .filter((overlay) =>
      (overlay?.kind === "cookie_max_affix" || overlay?.kind === "tall_plus_level") &&
      Number.isFinite(Number(overlay.expiresAt)) &&
      Number(overlay.expiresAt) > 0 &&
      Number(overlay.expiresAt) <= now,
    )
    .sort((a, b) => Number(a.expiresAt) - Number(b.expiresAt));
}

function cloneBookStateForPreview(bookState: WidgetEngineBookState): WidgetEngineBookState {
  if (typeof structuredClone === "function") return structuredClone(bookState);
  return JSON.parse(JSON.stringify(bookState)) as WidgetEngineBookState;
}

export function evaluateWidgetViews(
  bookState: WidgetEngineBookState,
  ctx: WidgetEngineContext & { cardIds?: string[] } = {},
): WidgetRuntimeView[] {
  const now = Number.isFinite(Number(ctx.now)) ? Number(ctx.now) : Date.now();
  const targetIds = ctx.cardIds ?? (Array.isArray(bookState.deck) ? bookState.deck.map(String) : []);
  const altSet = toSet(ctx.altCardIds);
  // A visual query must not persist a boundary checkpoint.  Only clone when
  // there is an expired production overlay to reconcile; ordinary previews
  // retain the existing cheap path.  The cloned overlay is removed after its
  // boundary is replayed so the recursive view pass cannot reconcile twice.
  const expiredOverlays = expiredProductionOverlays(bookState, now);
  if (expiredOverlays.length > 0) {
    const previewBookState = cloneBookStateForPreview(bookState);
    reconcileExpiredProductionOverlays(
      previewBookState,
      ctx,
      now,
      toSet(ctx.ownedCardIds),
      altSet,
    );
    const expiredIds = new Set(expiredOverlays.map((overlay) => overlay.id));
    previewBookState.activeOverlays = (previewBookState.activeOverlays || [])
      .filter((overlay) => !expiredIds.has(overlay.id));
    return evaluateWidgetViews(previewBookState, ctx);
  }
  const buffEval = evaluateActiveBuffs(bookState, ctx);
  const badgeByCard = new Map(buffEval.badges.map((b) => [b.cardId, b]));
  const views: WidgetRuntimeView[] = [];

  for (const cardId of targetIds) {
    let manifestItem = getWidgetManifest(cardId);
    if (!manifestItem) continue;

    const slot = buffEval.pipeline.byCardId.get(cardId);
    const lvInfo = cardLevelOf(bookState, cardId);
    const hasAlt = altSet.has(cardId);
    const subMods = slot?.subMods ?? evaluateCardSubAffixMods(bookState.v5Affixes?.[cardId] as never, hasAlt);
    const entry = bookState.widgets?.[cardId] ?? {
      cardId,
      progress: 0,
      charges: 0,
      accrualAt: now,
      cooldownUntil: 0,
      hatched: false,
      custom: {},
    };

    const effectiveSpeed = productionSpeed(slot?.localSpeedMult ?? subMods.hasteMult, buffEval.widgetSpeedMult, slot?.isTimedProducer ?? false);
    const viewEffMult = slot?.effectiveMult ?? (hasAlt ? 1 + buffEval.altPrimaryBoost : 1) * subMods.amplifyMult;
    const viewCoinMult = productionStrength(viewEffMult, buffEval.treasuryCoinMult, slot?.isTimedProducer ?? false, buffEval.treasuryPenalty);
    const viewEffectiveLevel = slot?.effectiveLevel ?? lvInfo.level;
    const vigorActive = buffEval.doubleTriggerChance >= 1;
    // A guaranteed combo is predictable even without 068. Never roll partial chances in a preview.
    const previewProcMult = widgetDoubleChance(buffEval, slot, subMods.fortuneChance) >= 1 ? 2 : 1;
    const ownedSetView = toSet(ctx.ownedCardIds);
    const rawCdMs = Math.max(0, (Number(entry.cooldownUntil) || 0) - now);
    let cooldownRemainingMs = Math.round(rawCdMs);
    let status: WidgetVisualStatus = cooldownRemainingMs > 0 ? "cooldown" : "running";
    let progressRatio = Math.max(0, Math.min(1, Number(entry.progress) || 0));
    let progressLabel = "";
    let statusLine = "运转中";
    let charges = Math.max(0, Math.floor(Number(entry.charges) || 0));
    let maxCharges = 1 + subMods.capacityBonus + (manifestItem.isTimedOutput ? buffEval.storageCapBonus : 0);
    let ready = false;
    let actionLabel = manifestItem.actionLabel;
    let etaMs = 0;
    let previewCoins: number | undefined;
    let rawPreviewCoins: number | undefined;
    let throttled = false;
    let viewCustom: Record<string, unknown> = { ...(entry.custom || {}) };
    const rawExpForEgg = Math.max(0, Math.floor(Number(bookState.cardExp?.[cardId]) || 0));
    const hatched = Boolean(entry.hatched || (MASTER_EGG_SET.has(cardId) && rawExpForEgg >= EGG_HATCH_EXP));

    if (isConsumableCard(cardId)) {
      const spec = CONSUMABLE_SPECS[cardId];
      const stock = ensureConsumableStock(bookState, cardId, {
        capacityBonus: subMods.capacityBonus,
        hasAltArt: hasAlt,
        now,
        level: viewEffectiveLevel,
      })!;
      charges = stock.remaining;
      maxCharges = stock.max;
      progressRatio = maxCharges > 0 ? charges / maxCharges : 0;
      progressLabel = `${charges}/${maxCharges}${spec.unitLabel}`;
      const locked = isLockedByRepairShop(bookState, cardId);
      ready = !locked && charges > 0 && spec.needsTarget !== "duel_only";
      status = locked ? "cooldown" : ready ? "ready" : "running";
      statusLine = locked
        ? "在回收屋恢复中"
        : spec.needsTarget === "duel_only"
          ? charges > 0
            ? "对决中才能使用"
            : "已用空，可放回收屋恢复"
          : charges > 0
            ? `还能用 ${charges} ${spec.unitLabel}`
            : "已用空，可放回收屋恢复";
      actionLabel = locked ? "恢复中" : charges <= 0 ? "待恢复" : spec.actionLabel;
      if (cardId === SLIMMING_POTION_ID) {
        const tier = slimmingTierForLevel(viewEffectiveLevel);
        const applied = collectSlimmingAppliedIds(bookState);
        const canStillApplyOrUpgrade =
          applied.length < tier.maxTargets ||
          (tier.maxRank !== "A" && applied.length > 0);
        progressRatio = maxCharges > 0 ? charges / maxCharges : 0;
        progressLabel = `${charges}/${maxCharges}${spec.unitLabel} · ${applied.length}/${tier.maxTargets} 张`;
        ready = !locked && charges > 0 && canStillApplyOrUpgrade;
        status = locked ? "cooldown" : ready ? "ready" : "running";
        statusLine = locked
          ? "在回收屋恢复中"
          : charges <= 0
            ? `空瓶（0/${maxCharges}），可放回收屋恢复（已用 ${applied.length}/${tier.maxTargets} 张）`
            : applied.length >= tier.maxTargets
              ? `名额 ${applied.length}/${tier.maxTargets} 已满，可为已有扩容卡升阶或升级瘦身药扩大上限`
              : `可赋予【扩容 ${tier.baseGrantRank}】（上限 ${applied.length}/${tier.maxTargets} 张）`;
        actionLabel = locked ? "恢复中" : charges <= 0 ? "待恢复" : spec.actionLabel;
      } else if (cardId === PHEROMONE_CARD_ID) {
        const activePacks =
          bookState.activeOverlays
            ?.filter((o) => o.kind === "pheromone_extra_draw" && (o.chargesLeft ?? 0) > 0)
            .reduce((sum, o) => sum + Math.floor(Number(o.chargesLeft) || 0), 0) || 0;
        const pher = pheromonePacksForLevel(viewEffectiveLevel);
        progressRatio = maxCharges > 0 ? charges / maxCharges : 0;
        progressLabel = `${charges}/${maxCharges}${spec.unitLabel}`;
        ready = !locked && charges > 0;
        status = locked ? "cooldown" : ready ? "ready" : "running";
        statusLine = locked
          ? "在回收屋恢复中"
          : charges <= 0
            ? activePacks > 0
              ? `生效中（余 ${activePacks} 包）· 空瓶可放回收屋恢复`
              : `空瓶（0/${maxCharges}），可放回收屋缓慢恢复`
            : activePacks > 0
              ? `生效中（余 ${activePacks} 包）· 可再喷洒 1 剂`
              : `满瓶就绪，${pher.label}`;
      }
    } else if (cardId === "007") {
      // Simplified 007 Pregnancy Stone: 6h cycle -> random A/S slot card -> reset
      const targetMs = SANCTUARY_BASE_MS["007"];
      const elapsed = elapsedForSanctuary(entry, now, effectiveSpeed * buffEval.eggAutoSpeedMult);
      progressRatio = Math.min(1, elapsed / targetMs);
      ready = elapsed >= targetMs;
      cooldownRemainingMs = ready ? 0 : Math.ceil((targetMs - elapsed) / Math.max(0.5, effectiveSpeed * buffEval.eggAutoSpeedMult));
      progressLabel = ready ? "孕育完成" : `${Math.floor(progressRatio * 100)}%`;
      status = ready ? "ready" : "running";
      statusLine = ready ? "孕育完成，可诞下稀有卡" : "秘石正在孕育";
      actionLabel = ready ? "诞下" : "孕育中";
    } else if (EGG_SET.has(cardId)) {
      // Unified Master Eggs (037–045): pure active manual warming (12 steps, 3-minute CD; zero passive auto-hatching!)
      const omens = EGG_HAZY_OMENS[cardId] || ["壳内微微发热", "蛋身轻轻颤动", "裂纹浮现星芒"];
      const eggTarget = EGG_HATCH_EXP;
      const curProgress = eggProgressOf(bookState, cardId, entry);
      progressRatio = curProgress / eggTarget;
      progressLabel = `${curProgress}/${eggTarget}`;
      if (hatched) {
        status = "ready";
        ready = false;
        cooldownRemainingMs = 0;
        statusLine = "已破壳，祝福常驻生效";
        actionLabel = "已觉醒";
        progressRatio = 1;
        progressLabel = "觉醒";
      } else if (curProgress >= eggTarget) {
        status = "ready";
        ready = true;
        cooldownRemainingMs = 0;
        statusLine = "蛋壳裂开了，可以破壳！";
        actionLabel = "破壳";
      } else {
        ready = cooldownRemainingMs <= 0;
        status = cooldownRemainingMs > 0 ? "cooldown" : "ready";
        statusLine = progressRatio >= 0.65 ? omens[2] : progressRatio >= 0.3 ? omens[1] : omens[0];
        actionLabel = "温养";
      }
    } else if (cardId === "005" || cardId === "012" || cardId === "017" || cardId === "031") {
      // Long-cycle Miracle Sanctuaries (pause cleanly on removal!)
      const baseMs = sanctuaryDurationMs(cardId, viewEffectiveLevel);
      if (cardId === "017") {
        manifestItem = { ...manifestItem, effectLine: resolveCardEffectLine("017", viewEffectiveLevel), cooldownMs: baseMs };
      }
      const elapsed = elapsedForSanctuary(entry, now, effectiveSpeed);
      progressRatio = Math.min(1, elapsed / baseMs);
      ready = elapsed >= baseMs;
      cooldownRemainingMs = ready ? 0 : Math.ceil((baseMs - elapsed) / Math.max(0.5, effectiveSpeed));
      progressLabel = ready ? "就绪" : `${Math.floor(progressRatio * 100)}%`;
      status = ready ? "ready" : "running";
      statusLine = ready ? "蓄满了，可以使用" : "正在慢慢蓄力";
      if (cardId === "017" && ownedSetView.size > 0) {
        const angelTargets = getAngelBlessTargets(bookState, ownedSetView, altSet);
        viewCustom = {
          ...viewCustom,
          angelAffixFallback: angelTargets.affixOnlyFallback,
        };
        if (angelTargets.affixOnlyFallback) {
          actionLabel = "赐福";
          if (ready) statusLine = "全幅已齐，可为出战卡赐福 SS 副词条";
        }
      }
    } else if (cardId === "036") {
      const repairTargetId = entry.custom?.repairTargetId ? String(entry.custom.repairTargetId) : null;
      const repairUntil = Number(entry.custom?.repairUntil) || 0;
      const repairDuration = Math.max(MIN_MS, Number(entry.custom?.repairDurationMs) || HOUR_MS);
      if (repairTargetId && repairUntil > now) {
        progressRatio = Math.max(0.05, 1 - (repairUntil - now) / repairDuration);
        cooldownRemainingMs = repairUntil - now;
        progressLabel = "修理中";
        ready = false;
        status = "running";
        statusLine = "关门修理中，别偷看";
        actionLabel = "查看进度";
      } else if (repairTargetId && repairUntil <= now) {
        progressRatio = 1;
        progressLabel = "完工";
        ready = true;
        status = "ready";
        statusLine = "修好了，开门验收";
        actionLabel = "验收";
      } else {
        progressRatio = 0;
        progressLabel = "空闲";
        ready = true;
        status = "ready";
        statusLine = "放入用过的消耗卡修满";
        actionLabel = "修补";
      }
    } else if (cardId === "029") {
      const reservedCardId = entry.custom?.reservedCardId ? String(entry.custom.reservedCardId) : null;
      const arriveAt = Number(entry.custom?.arriveAt) || 0;
      const totalMs = Math.max(MIN_MS, Number(entry.custom?.reserveDurationMs) || 10 * MIN_MS);
      if (reservedCardId && arriveAt > now) {
        progressRatio = Math.max(0.08, 1 - (arriveAt - now) / totalMs);
        cooldownRemainingMs = arriveAt - now;
        progressLabel = "运送中";
        ready = false;
        status = "cooldown";
        statusLine = "预约的卡正在送来";
      } else if (reservedCardId && arriveAt <= now) {
        progressRatio = 1;
        progressLabel = "已到货";
        ready = true;
        status = "ready";
        statusLine = `「${getCatalogCard(reservedCardId)?.name || reservedCardId}」到货了`;
        actionLabel = "签收";
      } else {
        progressRatio = 1;
        progressLabel = "可预约";
        ready = true;
        status = "ready";
        statusLine = "预约一张想要的卡";
      }
    } else if (cardId === "004") {
      // 004 美肌温泉: accrues passively over time (+2/min * speed) AND accelerates on paid pack opens.
      const spring = computeAltMeterLive(bookState.altMeter, now, effectiveSpeed);
      const burstActive = (bookState.activeOverlays || []).some((o) => o.kind === "spring_alt_burst" && (!o.expiresAt || o.expiresAt > now));
      progressRatio = spring.liveExact / spring.max;
      progressLabel = `${spring.liveVal}/${spring.max}`;
      ready = !burstActive && spring.liveVal >= spring.max;
      status = burstActive ? "impact" : ready ? "ready" : "running";
      statusLine = burstActive ? "温泉开放中，更易出全幅异画" : ready ? "温泉满了，可以开启" : "温泉蓄热中";
      actionLabel = burstActive ? "泡汤中" : "开温泉";
      if (!burstActive && !ready) etaMs = spring.etaMs;
    } else if (cardId === "020") {
      const sleep = evaluateSleepClockStatus(bookState, now, ctx.localHour, viewEffectiveLevel);
      progressRatio = sleep.eligible
        ? 1
        : Math.max(0.05, Math.min(0.98, 1 - sleep.remainingMs / SLEEP_OFFLINE_REQUIRED_MS));
      const sleepPreview = Math.round(sleep.coins * viewCoinMult * previewProcMult);
      previewCoins = sleepPreview;
      rawPreviewCoins = sleepPreview;
      progressLabel = sleep.eligible ? `+${sleepPreview}` : `离 6h`;
      ready = sleep.eligible;
      status = ready ? "ready" : "running";
      statusLine = sleep.eligible
        ? `连续离线满 6 小时，可领 +${sleepPreview} 金币${vigorActive ? "（精力双倍）" : ""}`
        : sleep.statusLine;
      if (!ready) etaMs = sleep.remainingMs;
    } else if (cardId === "013") {
      const luck = Math.max(0, Math.min(100, Math.floor(Number(ctx.luck) || 0)));
      progressRatio = luck / 100;
      progressLabel = `${luck}`;
      ready = false;
      status = luck >= 100 ? "ready" : "running";
      statusLine = `奇运积蓄 · ${luck >= 100 ? "大吉降临" : luck >= 60 ? "鸿运将至" : luck >= 30 ? "气运渐盛" : "微运初聚"}`;
    } else if (cardId === "025") {
      const realMax = Math.max(1, Math.floor(Number(ctx.dice?.maxCharges) || buffEval.riskDiceMaxCharges));
      const realCharges = Math.max(0, Math.min(realMax, Math.floor(Number(ctx.dice?.charges ?? realMax))));
      const realNextMs = Math.max(0, Math.floor(Number(ctx.dice?.nextInMs) || 0));
      charges = realCharges;
      maxCharges = realMax;
      cooldownRemainingMs = realCharges > 0 ? 0 : realNextMs;
      progressRatio = realMax > 0 ? realCharges / realMax : 0;
      progressLabel = `${realCharges}/${realMax}`;
      ready = realCharges > 0;
      status = ready ? "ready" : "cooldown";
      statusLine = ready ? `还能掷 ${realCharges} 次` : "投掷次数恢复中";
      if (realCharges < realMax) etaMs = realNextMs;
    } else if (cardRegistry.isChargeAccrualCard(cardId)) {
      const chargeDef = cardRegistry.getChargeAccrual(cardId)!;
      const evaluated = evaluateChargeAccrualView(chargeDef, {
        now,
        entry,
        maxCharges: treasuryCapacity(cardId, buffEval, entry),
        effectiveSpeed,
        effectiveLevel: viewEffectiveLevel,
        effectiveMult: viewEffMult,
        previewProcMult,
        vigorActive,
        buffs: {
          widgetSpeedMult: buffEval.widgetSpeedMult,
          treasuryCoinMult: buffEval.treasuryCoinMult,
          treasuryPenalty: buffEval.treasuryPenalty,
          storageCapBonus: buffEval.storageCapBonus,
          catalogCount: buffEval.catalogCount,
          emptyPages: buffEval.pipeline.emptyPages,
          activeSlotCount: buffEval.pipeline.slots.filter((s) => s.active).length,
        },
        ownedSet: ownedSetView,
        formatCoinNote: formatProducerCoinNote,
      });
      manifestItem = evaluated.manifest;
      charges = evaluated.charges;
      maxCharges = evaluated.maxCharges;
      progressRatio = evaluated.progressRatio;
      progressLabel = evaluated.progressLabel;
      ready = evaluated.ready;
      status = evaluated.status;
      statusLine = evaluated.statusLine;
      etaMs = evaluated.etaMs;
      rawPreviewCoins = evaluated.rawPreviewCoins;
      previewCoins = evaluated.previewCoins;
    } else if (cardId === "006") {
      const stages = 6;
      const interval = effectiveShortAccrualIntervalMs(cardId, bookState, buffEval, altSet);
      const stock = stagedOutput(cardId, entry, now, interval, stagedUnitRate(cardId, viewEffectiveLevel, viewCoinMult, false));
      const stage = stock.value.units;
      charges = stage;
      maxCharges = stages;
      progressRatio = stage / stages;
      progressLabel = `${stage}/${stages} 阶`;
      ready = stage >= 1;
      status = ready ? "ready" : "running";
      if (ready) {
        rawPreviewCoins = Math.round(stock.value.coins * previewProcMult);
        previewCoins = rawPreviewCoins;
      }
      const wineNote = formatProducerCoinNote(previewCoins, vigorActive);
      statusLine = stage >= stages
        ? `陈酿满阶 · ${wineNote}`
        : stage > 0
          ? `陈酿 ${stage} 阶 · ${wineNote}`
          : "新酒入坛中";
      etaMs = stock.etaMs;
    } else if (cardId === "008") {
      const interval = effectiveShortAccrualIntervalMs(cardId, bookState, buffEval, altSet);
      const rate = stagedUnitRate(cardId, viewEffectiveLevel, viewCoinMult, ownedSetView.has("1217"));
      const stock = stagedOutput(cardId, entry, now, interval, rate);
      const grown = stock.fish;
      charges = grown;
      maxCharges = POND_CAP;
      progressRatio = grown / POND_CAP;
      progressLabel = `${grown} 尾`;
      ready = stock.value.units > 0;
      status = ready ? "ready" : "running";
      if (ready) {
        rawPreviewCoins = Math.round(stock.value.coins * previewProcMult);
        previewCoins = rawPreviewCoins;
      }
      const pondNote = formatProducerCoinNote(previewCoins, vigorActive);
      statusLine = grown === 0
        ? "空塘，先放鱼苗"
        : grown <= ECONOMY.pondSeed
          ? "鱼苗尚未繁殖，暂不可捕捞"
          : `塘里有 ${grown} 尾鱼 · ${pondNote}`;
      actionLabel = grown === 0 ? "投放鱼苗" : "捕捞鱼群";
      etaMs = stock.etaMs;
    } else if (cardId === "003") {
      const interval = Math.max(1_000, Math.round(manifestItem.cooldownMs / Math.max(0.5, effectiveSpeed)));
      const anchor = Number(entry.accrualAt) || now;
      const ratio = Math.min(1, Math.max(0, now - anchor) / interval);
      ready = ratio >= 1;
      const liters = ready ? 1440 : Math.min(1439, Math.floor(ratio * 1440));
      progressRatio = ratio;
      progressLabel = `${liters}L`;
      status = ready ? "ready" : "running";
      statusLine = ready ? "水壶满了，可以倾倒" : "清泉蓄水中";
      if (!ready) etaMs = Math.max(0, interval - Math.max(0, now - anchor));
    } else if (cardId === "023") {
      const interval = Math.max(1_000, Math.round(manifestItem.cooldownMs / Math.max(0.5, effectiveSpeed)));
      const anchor = Number(entry.accrualAt) || now;
      const ratio = Math.min(1, Math.max(0, now - anchor) / interval);
      progressRatio = ratio;
      progressLabel = `${Math.floor(ratio * 100)}%`;
      ready = ratio >= 1;
      status = ready ? "ready" : "running";
      statusLine = ready ? "新章写好了，可以翻开" : "下一章书写中";
      if (!ready) etaMs = Math.max(0, interval - Math.max(0, now - anchor));
    } else if (cardId === "059") {
      const storedMin = Math.min(20, Math.floor((Number(entry.custom?.storedMin) || 0) + Math.max(0, now - (Number(entry.accrualAt) || now)) / (2 * MIN_MS)));
      const activeTimer = (bookState.activeOverlays || []).some((o) => o.kind === "language_school_timer" && (!o.expiresAt || o.expiresAt > now));
      progressRatio = storedMin / 20;
      progressLabel = `${storedMin}/20 分`;
      ready = !activeTimer && storedMin >= 5;
      status = activeTimer ? "impact" : ready ? "ready" : "running";
      statusLine = activeTimer ? "上课中，买包 9 折" : ready ? "学时够了，可以开课" : "积攒学时中";
    } else if (cardId === "076") {
      const readyCoins = Math.floor(Number(entry.custom?.roamCoins) || 0);
      const stale = Math.floor(Number(entry.custom?.staleEvents) || 0);
      // New journey deposits are already scaled by the source card at event
      // time.  Legacy records without the marker retain their old claim-time
      // multiplier for a lossless migration.
      const claimSourceMult = entry.custom?.roamCoinsFrozen ? 1 : viewEffMult;
      const rawPreview = pendingReturn(entry) + Math.round(readyCoins * Math.max(0, claimSourceMult * buffEval.treasuryCoinMult * previewProcMult));
      const settledPreview = rawPreview > 0 ? previewWidgetCoins(bookState, "076", rawPreview) : 0;
      if (rawPreview > 0) {
        rawPreviewCoins = rawPreview;
        previewCoins = settledPreview;
        throttled = settledPreview < rawPreview;
      }
      progressRatio = rawPreview > 0 ? (settledPreview > 0 ? 1 : 0.35) : 0.2;
      progressLabel = settledPreview > 0 ? `+${settledPreview}` : rawPreview > 0 ? "待返奖" : stale >= 3 ? "罢工" : "待挪位";
      ready = settledPreview > 0;
      status = ready ? "ready" : "running";
      statusLine = rawPreview > 0
        ? settledPreview > 0
          ? throttled
            ? `返奖额度可领 ${settledPreview}/${rawPreview} 金币，余款购包后补领`
            : `流浪金到手，可领 ${settledPreview} 金币`
          : `已攒 ${rawPreview} 金币，付费买包补回返奖额度后可领`
        : stale >= 3
          ? "待太久罢工了，挪个位置"
          : "挪位置、跑旅途来攒金；领取不推进旅途";
    } else if (cardId === "055") {
      const grudge = Math.floor(Number(entry.custom?.grudge) || 0);
      progressRatio = Math.min(1, grudge / 5);
      progressLabel = `${grudge}/5`;
      ready = grudge < 5;
      status = grudge >= 3 ? "ready" : "running";
      statusLine = grudge >= 5
        ? "怨气已满（5/5），下场对决自动触发"
        : grudge === 4
          ? "已蓄 4 层怨气，可影响下场对决；继续投入 10 金币只加 1 层"
        : grudge >= 3
          ? `已蓄 ${grudge} 层怨气，可影响下场对决；继续投入 10 金币可加 2 层`
          : `每次投入 10 金币增加 2 层怨气（当前 ${grudge}/5）`;
    } else if (cardId === "102") {
      const ownedSet = toSet(ctx.ownedCardIds);
      const hasAngel = ownedSet.has("017");
      const copies = Math.floor(Number(ctx.collection?.["102|normal"]) || 0) + Math.floor(Number(ctx.collection?.["102|alt"]) || 0);
      const upgradeStage = angelVoucherUpgrade(bookState, ctx, hasAngel);
      const canResonate = copies >= 3 && (Boolean(upgradeStage) || !hasAngel);
      const resonateStage: "normal" | "alt" | "stereo" | null = canResonate ? (upgradeStage ?? "normal") : null;
      const angelTargets = ownedSet.size > 0 ? getAngelBlessTargets(bookState, ownedSet, altSet) : null;
      const angelAffixFallback = Boolean(angelTargets?.affixOnlyFallback);
      const angelEntry = bookState.widgets?.["017"];
      const angelSlot = buffEval.pipeline.byCardId.get("017");
      const angelSpeed = angelSlot?.active
        ? productionSpeed(angelSlot.localSpeedMult ?? 1, buffEval.widgetSpeedMult, false)
        : 0;
      const angelBaseMs = sanctuaryDurationMs("017", angelSlot?.active ? angelSlot.effectiveLevel : cardLevelOf(bookState, "017").level);
      const angelElapsedMs = angelEntry ? elapsedForSanctuary(angelEntry, now, angelSpeed) : 0;
      const angelRemainingMs = Math.max(0, angelBaseMs - angelElapsedMs);
      const boostPct = Math.max(0, Math.round(resolveCardLevelValue("102", viewEffectiveLevel, 50)));
      const nominalBoostMs = Math.round((angelBaseMs * boostPct) / 100);
      const actualBoostMs = Math.min(angelRemainingMs, nominalBoostMs);
      const canAccelerate = !canResonate && hasAngel && copies > 0 && angelRemainingMs > 0;
      const actualBoostPct = angelBaseMs > 0 ? Number(((actualBoostMs / angelBaseMs) * 100).toFixed(1)) : 0;
      const elapsedPct = angelBaseMs > 0 ? Math.min(100, Math.floor((angelElapsedMs / angelBaseMs) * 100)) : 0;
      const remainingHours = Number((angelRemainingMs / HOUR_MS).toFixed(1));
      ready = canResonate || canAccelerate;
      progressRatio = canResonate ? 1 : hasAngel ? Math.min(1, angelElapsedMs / angelBaseMs) : Math.min(1, copies / 3);
      progressLabel = canResonate
        ? "圣息共鸣"
        : hasAngel
          ? angelRemainingMs > 0
            ? `${elapsedPct}% · 余 ${remainingHours} 小时`
            : "蓄力已满"
          : `${copies}/3 张`;
      status = ready ? "ready" : "running";
      statusLine = canResonate
        ? resonateStage === "normal"
          ? "集齐 3 张兑换券，共鸣引来「017 大天使的气息」"
          : "多张兑换券可以共鸣，解锁大天使的下一重图鉴形态"
        : hasAngel && canAccelerate
          ? `消耗 1 张可一次推进圣息 ${actualBoostPct}%（最多 ${boostPct}%），当前还差 ${remainingHours} 小时`
          : hasAngel && angelRemainingMs <= 0
            ? angelAffixFallback
              ? "大天使的气息已蓄满，可先前往大天使赐福副词条"
              : "大天使的气息已蓄满，请先点化一张普通卡牌"
            : hasAngel
              ? "暂无可用兑换券"
              : "听说接连使用多张，可能会带来天使的气息…";
      viewCustom = {
        ...viewCustom,
        voucherCopies: copies,
        angelHasCopy: hasAngel,
        angelCanResonate: canResonate,
        angelResonateStage: resonateStage,
        angelAffixFallback,
        angelElapsedMs,
        angelRemainingMs,
        angelBoostPct: actualBoostPct,
        angelNominalBoostPct: boostPct,
        angelCanAccelerate: canAccelerate,
      };
    } else if (cardId === "091") {
      const ownedSet = toSet(ctx.ownedCardIds);
      const gasCopies =
        Math.floor(Number(ctx.collection?.["14170|normal"]) || 0) +
        Math.floor(Number(ctx.collection?.["14170|alt"]) || 0);
      const hasFuel = gasCopies > 0 || ownedSet.has("14170");
      ready = hasFuel;
      progressRatio = hasFuel ? 1 : 0;
      progressLabel = hasFuel ? `燃料×${Math.max(1, gasCopies)}` : "待命";
      actionLabel = hasFuel ? "注入燃料" : "对决生效";
      status = hasFuel ? "ready" : "running";
      statusLine = hasFuel ? "隐藏彩蛋：背包里的「汽油」正好能发动模型王！" : "对决每回合可连施 2 张咒语（燃料另购）";
    } else if (cardId === "098") {
      const silver = Math.max(0, Math.floor(Number(entry.custom?.silver) || 0));
      progressRatio = Math.min(1, silver / 100);
      progressLabel = `${silver}/100`;
      ready = silver >= 100;
      status = ready ? "ready" : "running";
      statusLine = ready ? "银盆满了，可以兑换" : "重复卡在炼成白银";
    } else if (cardId === "054") {
      const powder = Math.max(0, Math.floor(Number(entry.custom?.powder) || 0));
      progressRatio = Math.min(1, powder / 16);
      progressLabel = `${powder}/16`;
      ready = powder >= 16;
      status = ready ? "ready" : "running";
      statusLine = ready ? "鳞粉满了，可以挥撒" : "购包会按卡包阶梯攒鳞粉";
    } else if (cardId === "027") {
      const stamps = Math.max(0, Math.floor(Number(entry.custom?.stamps) || 0));
      progressRatio = Math.min(1, stamps / 16);
      progressLabel = `${stamps}/16 章`;
      ready = stamps >= 16;
      status = ready ? "ready" : "running";
      statusLine = ready ? "集满 16 章，可撕 6 折券" : "买包会按卡包阶梯盖章";
    } else if (cardId === "089") {
      const quote = taxGauntletQuote(entry, viewEffectiveLevel, viewEffMult * previewProcMult);
      const { raw: rawPreview, cap, ratePct } = quote;
      manifestItem = {
        ...manifestItem,
        effectLine: `实付退税 ${Number(ratePct.toFixed(2))}% · Lv.${viewEffectiveLevel} 上限 ${cap} 金币`,
      };
      const settledPreview = rawPreview > 0 ? previewWidgetCoins(bookState, "089", rawPreview) : 0;
      if (rawPreview > 0) {
        rawPreviewCoins = rawPreview;
        previewCoins = settledPreview;
        throttled = settledPreview < rawPreview;
      }
      progressRatio = rawPreview > 0 ? Math.max(0.35, Math.min(1, settledPreview / cap)) : 0;
      progressLabel = `${settledPreview}`;
      ready = settledPreview > 0;
      status = ready ? "ready" : "running";
      statusLine = rawPreview > 0
        ? settledPreview > 0
          ? throttled
            ? `返奖额度可领 ${settledPreview}/${rawPreview} 金币，余款购包后补领`
            : `有退税可以领 ${settledPreview} 金币`
          : `已攒 ${rawPreview} 退税，付费买包补回返奖额度后可领`
        : quote.hasSource || quote.remainder > 0
          ? "退税小数已保留，攒够一枚再领"
          : "买包会攒退税";
    } else if (cardId === "035" || cardId === "014") {
      if (cardId === "014") {
        const cooling = cooldownRemainingMs > 0;
        ready = !cooling;
        status = ready ? "ready" : "cooldown";
        progressRatio = ready ? 1 : Math.max(0, 1 - cooldownRemainingMs / Math.max(1, manifestItem.cooldownMs));
        progressLabel = ready ? "就绪" : "冷却";
        statusLine = ready
          ? "可以剪掉一张重复卡牌并获得该卡经验"
          : `剪刀蓄力中 · 还需 ${formatDurationShort(cooldownRemainingMs)}`;
      } else {
        progressRatio = 1;
        ready = true;
        status = "ready";
        progressLabel = "";
        statusLine = slot?.mimicCardId
          ? `正在模仿「${getCatalogCard(slot.mimicCardId)?.name}」`
          : "还没选模仿对象";
      }
    } else if (cardId === "056") {
      const lastBig = Math.max(0, Math.floor(Number(bookState.stats?.lastBigCoinGain) || 0));
      const ratio = resolveCardLevelValue("056", viewEffectiveLevel, 50) / 100;
      const baseReplay = Math.round(lastBig * ratio);
      rawPreviewCoins = baseReplay * previewProcMult;
      previewCoins = rawPreviewCoins;
      const cooling = cooldownRemainingMs > 0;
      ready = !cooling && lastBig > 0;
      status = ready ? "ready" : cooling ? "cooldown" : "running";
      progressRatio = cooling ? Math.max(0, 1 - cooldownRemainingMs / Math.max(1, manifestItem.cooldownMs)) : ready ? 1 : 0;
      progressLabel = ready ? `+${previewCoins}` : cooling ? "冷却" : "等照片";
      statusLine = lastBig <= 0
        ? "等待收获或冒险奖励，自动留存最高一笔"
        : ready ? `高光 +${lastBig} · 显影 +${previewCoins} 金币${vigorActive ? "（精力双倍）" : ""} · 用后清空`
        : `冷却中 · 已记高光 +${lastBig}`;
    } else if (cardId === "015") {
      ready = cooldownRemainingMs <= 0;
      status = ready ? "ready" : "cooldown";
      progressRatio = ready ? 1 : Math.max(0, 1 - cooldownRemainingMs / Math.max(1, manifestItem.cooldownMs));
      progressLabel = ready ? "就绪" : "冷却";
      statusLine = ready
        ? "魔神已就绪 · 左右摩擦后可以许愿"
        : `魔神冷却中 · 还需 ${formatDurationShort(cooldownRemainingMs)}`;
    } else if (cardId === "060") {
      const baseParcelCoins = Math.round(resolveCardLevelValue("060", viewEffectiveLevel, 24) * viewCoinMult);
      rawPreviewCoins = baseParcelCoins * previewProcMult;
      previewCoins = rawPreviewCoins;
      ready = cooldownRemainingMs <= 0;
      status = ready ? "ready" : "cooldown";
      progressRatio = ready ? 1 : Math.max(0, 1 - cooldownRemainingMs / Math.max(1, manifestItem.cooldownMs));
      progressLabel = ready ? "就绪" : "冷却";
      statusLine = ready ? "失物包裹已到，选一件签收" : "冷却中";
    } else if (cardId === "099") {
      ready = cooldownRemainingMs <= 0;
      status = ready ? "ready" : "cooldown";
      progressRatio = ready ? 1 : Math.max(0, 1 - cooldownRemainingMs / Math.max(1, manifestItem.cooldownMs));
      progressLabel = ready ? "就绪" : "冷却";
      if (!ready) {
        statusLine = "冷却中";
      } else {
        const { claimable, warmable } = countPandaReadyTargets(bookState, buffEval, now, altSet);
        if (claimable > 0 && warmable > 0) {
          statusLine = `可代领 ${claimable} 项产出 · 温养 ${warmable} 枚奇蛋`;
        } else if (claimable > 0) {
          statusLine = `可代领 ${claimable} 项产出`;
        } else if (warmable > 0) {
          statusLine = `可温养 ${warmable} 枚奇蛋`;
        } else {
          ready = false;
          status = "running";
          progressLabel = "等待";
          progressRatio = 0;
          statusLine = "等待产金卡蓄满一份或奇蛋可以温养";
        }
      }
    } else if (cardId === "585") {
      ready = cooldownRemainingMs <= 0;
      const bubbleLevelMult = resolveCardLevelValue("585", viewEffectiveLevel, 1);
      const bubbleCoinMult = bubbleLevelMult * viewCoinMult * previewProcMult;
      const bInfo = resolveBubbleHorseState(entry, now, ready, bubbleCoinMult);
      status = ready ? "ready" : "cooldown";
      progressRatio = ready ? 1 : Math.max(0, 1 - cooldownRemainingMs / Math.max(1, manifestItem.cooldownMs));
      progressLabel = !ready
        ? "冷却"
        : bInfo.bubbleColor === "red"
          ? "红泡蓄满"
          : "白泡就绪";
      actionLabel = !ready
        ? "冷却中"
        : bInfo.bubbleColor === "red"
          ? "吹红泡"
          : "吹白泡";
      statusLine = !ready
        ? "泡泡马蓄气冷却中"
        : bInfo.dragonTempered
          ? `龙息淬成红泡 · 更耐久，至高撒落 +${bInfo.maxCoins} 金币`
          : bInfo.bubbleColor === "red"
            ? `红泡蓄满 · 更耐久，至高撒落 +${bInfo.maxCoins} 金币`
            : `白泡就绪 · 静置 ${formatRipenCountdown(bInfo.ripenRemainingMs)} 蓄成红泡，也可直接充念`;
      previewCoins = bInfo.maxCoins;
      rawPreviewCoins = bInfo.maxCoins;
      entry.custom = {
        ...(entry.custom || {}),
        bubbleColor: bInfo.bubbleColor,
        ripenRemainingMs: bInfo.ripenRemainingMs,
        ripenProgress: bInfo.ripenProgress,
        minCoins: bInfo.minCoins,
        maxCoins: bInfo.maxCoins,
        popCoins: bInfo.popCoins,
        coinMult: Number(bubbleCoinMult.toFixed(3)),
        dragonTempered: bInfo.dragonTempered,
      };
    } else if (cardId === "072" && entry.custom?.broken) {
      ready = false;
      status = "cooldown";
      progressRatio = 0;
      progressLabel = "已损坏";
      statusLine = "机器已损坏，请使用「1034 净化」修复";
    } else {
      // Standard cooldown-ready widgets (051, 096, 072, 097, 063, 061)
      ready = cooldownRemainingMs <= 0;
      status = ready ? "ready" : "cooldown";
      progressRatio = ready ? 1 : Math.max(0, 1 - cooldownRemainingMs / Math.max(1, manifestItem.cooldownMs));
      progressLabel = ready ? "就绪" : "冷却";
      statusLine = ready ? "准备好了，可以发动" : "冷却中";
    }

    // The card face and drawer both consume the runtime manifest. Keep the
    // level-scaled text in sync for the three cards whose rules are authored
    // in growth-curves.ts, including registry-produced 007/009 manifests.
    if (cardId === "007" || cardId === "008" || cardId === "009") {
      const currentEffectLine = resolveCardEffectLine(cardId, viewEffectiveLevel);
      if (currentEffectLine) manifestItem = { ...manifestItem, effectLine: currentEffectLine };
    }

    if (slot?.active === false && !isConsumableCard(cardId)) {
      ready = false;
      status = "cooldown";
      statusLine = "页数不足，调整出战页后恢复";
      progressLabel = "超页";
    }

    const isUnhatchedEgg = MASTER_EGG_SET.has(cardId) && !hatched;
    const displayBaseLevel = isUnhatchedEgg ? 1 : lvInfo.level;
    const displayLevelBonus =
      !isUnhatchedEgg && slot?.active
        ? Math.max(0, Math.floor(slot.effectiveLevel) - displayBaseLevel)
        : 0;

    // Target pickers need to distinguish a real started timer from the
    // synthetic zero-progress entry used only for previews of legacy saves.
    viewCustom = { ...viewCustom, __started: Boolean(bookState.widgets?.[cardId]) };
    views.push({
      cardId,
      manifest: manifestItem,
      level: isUnhatchedEgg ? 1 : (slot?.effectiveLevel ?? displayBaseLevel),
      baseLevel: displayBaseLevel,
      levelBonus: displayLevelBonus,
      maxLevel: lvInfo.maxLevel,
      exp: lvInfo.exp,
      nextExp: lvInfo.nextExp,
      status,
      statusLine,
      progressRatio: Number(progressRatio.toFixed(3)),
      progressLabel,
      cooldownRemainingMs,
      charges,
      maxCharges,
      stance: null,
      stanceLabel: null,
      ready,
      hatched,
      actionLabel,
      hasAltArt: hasAlt,
      subAffixes: subMods.equippedDescriptors,
      activeBuff: badgeByCard.get(cardId) ?? null,
      custom: viewCustom,
      etaMs: Math.max(0, Math.round(etaMs)),
      ...(previewCoins != null ? { previewCoins } : {}),
      ...(rawPreviewCoins != null ? { rawPreviewCoins } : {}),
      ...(throttled ? { throttled: true } : {}),
      ...(vigorActive && previewCoins != null ? { vigorDoubledPreview: true } : {}),
    });
  }

  return views;
}

interface ProductionMutationContext {
  now: number;
  beforeBuffs: EvaluatedBuffModifiers;
  context: WidgetEngineContext;
  ownedCardIds: Set<string>;
  altCardIds: Set<string>;
}

function transitionAfterMutation(
  bookState: WidgetEngineBookState,
  mutation: ProductionMutationContext,
): void {
  const afterBuffs = evaluateActiveBuffs(bookState, {
    ...mutation.context,
    now: mutation.now,
    ownedCardIds: mutation.ownedCardIds,
    altCardIds: mutation.altCardIds,
  });
  transitionChargeAccruals(bookState, {
    now: mutation.now,
    beforeBuffs: mutation.beforeBuffs,
    afterBuffs,
    ownedCardIds: mutation.ownedCardIds,
    altCardIds: mutation.altCardIds,
  });
}

/**
 * Expired 033/067 overlays are replayed at their exact boundary before any
 * later action can observe the base layout.  Real actions persist the
 * checkpoint and remove only the processed overlays; preview callers run this
 * on a clone, so merely opening a panel never writes the source save.
 */
export function reconcileExpiredProductionOverlays(
  bookState: WidgetEngineBookState,
  ctx: WidgetEngineContext,
  now: number,
  ownedCardIds: Set<string>,
  altCardIds: Set<string>,
): void {
  const expired = expiredProductionOverlays(bookState, now);
  if (expired.length === 0) return;

  let index = 0;
  while (index < expired.length) {
    const boundary = Number(expired[index].expiresAt);
    const group = [];
    while (index < expired.length && Number(expired[index].expiresAt) === boundary) {
      group.push(expired[index]);
      index += 1;
    }
    const beforeIds = new Set(group);
    const beforeState: WidgetEngineBookState = {
      ...bookState,
      activeOverlays: (bookState.activeOverlays || []).map((overlay) =>
        beforeIds.has(overlay)
          ? { ...overlay, expiresAt: boundary + 1 }
          : overlay,
      ),
    };
    const boundaryCtx = { ...ctx, now: boundary, ownedCardIds, altCardIds };
    const beforeBuffs = evaluateActiveBuffs(beforeState, boundaryCtx);
    const afterBuffs = evaluateActiveBuffs(bookState, boundaryCtx);
    transitionChargeAccruals(bookState, {
      now: boundary,
      beforeBuffs,
      afterBuffs,
      ownedCardIds,
      altCardIds,
    });
  }
  const expiredIds = new Set(expired.map((overlay) => overlay.id));
  bookState.activeOverlays = (bookState.activeOverlays || [])
    .filter((overlay) => !expiredIds.has(overlay.id));
}

function addCopies(
  bookState: WidgetEngineBookState,
  cardId: string,
  amount: number,
  _maxLevel?: number,
  isEgg?: boolean,
  mutation?: ProductionMutationContext,
): { cardId: string; amount: number; leveledUp: boolean; newLevel: number } {
  if (!bookState.cardExp || typeof bookState.cardExp !== "object") bookState.cardExp = {};
  const isMasterEgg = isEgg ?? MASTER_EGG_SET.has(cardId);
  const prev = Math.max(0, Math.floor(Number(bookState.cardExp[cardId]) || 0));
  const wasHatched = isMasterEgg && Boolean(bookState.widgets?.[cardId]?.hatched || prev >= EGG_HATCH_EXP);
  const before = computeCardLevelById(cardId, prev, isMasterEgg ? { hatched: wasHatched } : undefined).level;
  const adjacentBonus = mutation?.beforeBuffs?.growthExpBonusByCardId[cardId] ?? 0;
  const credit = creditCardExperience(bookState, cardId, amount + adjacentBonus);
  const after = credit.level;
  if (mutation) transitionAfterMutation(bookState, mutation);
  return { cardId, amount: credit.gain, leveledUp: after > before, newLevel: after };
}

/** One unprinted high point, separate from the lifetime achievement record. */
export function recordPhotoHarvest(bookState: WidgetEngineBookState, coins: number, studioActive: boolean): void {
  if (!studioActive || !Number.isFinite(coins) || coins < 1) return;
  bookState.stats ??= {};
  bookState.stats.lastBigCoinGain = Math.max(Math.floor(coins), Number(bookState.stats.lastBigCoinGain) || 0);
}

/**
 * Applies Phase B high-harvest Golden Burst & personal record tracking for timed/active
 * coin harvests (NEVER called on pack rebates 076/089).
 */
function applyGoldenHarvestBurst(
  bookState: WidgetEngineBookState,
  result: WidgetInteractionResult,
  coins: number,
  buffs: EvaluatedBuffModifiers,
): void {
  const safeCoins = Math.max(0, Math.floor(Number(coins) || 0));
  if (safeCoins <= 0) return;
  if (!bookState.stats || typeof bookState.stats !== "object") bookState.stats = {};
  const prevBest = Math.max(0, Math.floor(Number(bookState.stats.maxSingleHarvestCoins) || 0));
  recordPhotoHarvest(bookState, safeCoins, Boolean(buffs.pipeline.byCardId.get("056")?.active));
  if (safeCoins > prevBest) {
    bookState.stats.maxSingleHarvestCoins = safeCoins;
  }
  if (safeCoins < HARVEST_BURST_THRESHOLD_COINS) return;

  const burstLuck = 15;
  const burstProgress = 20;
  const beatRecordBy25 = prevBest >= 500 && safeCoins >= Math.ceil(prevBest * 1.25);
  result.luckDelta += burstLuck;
  result.eventProgressDelta += burstProgress;
  result.rewards.push({ kind: "luck", amount: burstLuck, label: `爆金奇运 +${burstLuck}` });
  result.rewards.push({ kind: "progress", amount: burstProgress, label: `爆金旅途 +${burstProgress}` });
  if (beatRecordBy25) {
    result.freePacks.rare = (result.freePacks.rare || 0) + 1;
    result.rewards.push({ kind: "pack", amount: 1, label: "破纪录赠稀有包券 ×1", packId: "rare" });
  }
  result.burstReward = {
    triggered: true,
    luckDelta: burstLuck,
    eventProgressDelta: burstProgress,
    newRecord: safeCoins > prevBest,
    bonusRareVoucher: beatRecordBy25,
    coins: safeCoins,
  };
  result.statusText += beatRecordBy25
    ? "【爆金破纪录！奇运 +15、旅途 +20，额外获赠稀有包券 ×1】"
    : "【爆金共振！奇运 +15、旅途 +20】";
}

function pushOverlay(bookState: WidgetEngineBookState, overlay: ActiveOverlayBuff): void {
  if (!Array.isArray(bookState.activeOverlays)) bookState.activeOverlays = [];
  bookState.activeOverlays = bookState.activeOverlays.filter((o) => o.id !== overlay.id);
  bookState.activeOverlays.push(overlay);
}

function pushTempBuff(
  bookState: WidgetEngineBookState,
  buff: NonNullable<WidgetEngineBookState["activeTempBuffs"]>[number],
): void {
  if (!Array.isArray(bookState.activeTempBuffs)) bookState.activeTempBuffs = [];
  // Identical non-expiring vouchers stack. Timed effects still refresh their
  // duration and must never extend an expired voucher's lifetime.
  if (buff.chargesLeft && !buff.expiresAt) {
    const previous = bookState.activeTempBuffs.find((b) =>
      b.id === buff.id && b.kind === buff.kind && !b.expiresAt && b.value === buff.value);
    if (previous) {
      previous.chargesLeft = Math.max(0, Math.floor(Number(previous.chargesLeft ?? 1) || 0)) + buff.chargesLeft;
      return;
    }
  }
  bookState.activeTempBuffs = bookState.activeTempBuffs.filter((b) => b.id !== buff.id);
  bookState.activeTempBuffs.push(buff);
}

/**
 * Pure state-transition executor for `POST /api/widgets/interact`.
 * Covers all desktop widgets, 6 long sanctuaries, unified eggs, 12 consumables & 020 sleep clock.
 */
// Previously earned refunds are already multiplied. Repositioning must
// never multiply the same balance again.
function pendingReturn(entry: { custom?: Record<string, unknown> }): number {
  return Math.max(0, Math.floor(Number(entry.custom?.pendingReturn) || 0));
}

export function treasuryCapacity(cardId: string, buffs: EvaluatedBuffModifiers, entry?: WidgetStateEntry): number {
  const activeSlotCount = buffs.pipeline.slots.filter((slot) => slot.active).length;
  const capacityBonus = buffs.pipeline.byCardId.get(cardId)?.subMods.capacityBonus ?? 0;
  const chargeDef = cardRegistry.getChargeAccrual(cardId);
  if (chargeDef) {
    const cap = computeChargeAccrualCapacity(
      chargeDef,
      { storageCapBonus: buffs.storageCapBonus, activeSlotCount },
      capacityBonus,
      entry,
    );
    // 047's extra warehouse is unlocked by an actual offline overflow marker.
    // A ledger can already hold old-layout units, so raw current charges may
    // be below the ordinary cap while combined storage uses the doubled cap.
    const hasOfflineOverflow = Number(entry?.custom?.offlineCharges) > 0;
    const hasDoubleOfflineStorage = buffs.pipeline.slots.some(
      (slot) => slot.active && (slot.mimicCardId ?? slot.cardId) === "047",
    );
    if (hasOfflineOverflow && hasDoubleOfflineStorage) {
      const cfg = chargeDef.chargeAccrual!;
      const solo = Boolean(cfg.soloBaseCap && activeSlotCount === 1);
      const base = solo ? cfg.soloBaseCap! : cfg.baseCap;
      const online = base + Math.max(0, capacityBonus) + Math.max(0, buffs.storageCapBonus);
      return Math.max(cap, online * 2);
    }
    return cap;
  }
  const base = cardId === "009" ? 6 : 3;
  const online = base + capacityBonus + buffs.storageCapBonus;
  // Earned offline overflow remains claimable, but never refills while online.
  return Math.max(online, Math.min(Number(entry?.charges) || 0, Number(entry?.custom?.offlineCharges) || 0));
}

/**
 * Read the old-layout value of one charge-accrual unit.
 *
 * This is deliberately the same quote used by checkpointing and by the live
 * claim path: card-specific unit rules are evaluated once, then the slot and
 * treasury multipliers are applied.  Callers comparing two layouts can use it
 * without reimplementing the card registry's shared pricing rules.
 */
export function chargeAccrualUnitValue(
  bookState: WidgetEngineBookState,
  cardId: string,
  buffs: EvaluatedBuffModifiers,
  ownedCardIds?: Set<string> | string[],
): number {
  const def = cardRegistry.getChargeAccrual(cardId);
  const slot = buffs.pipeline.byCardId.get(cardId);
  const entry = bookState.widgets?.[cardId];
  if (!def || !slot?.active || !entry) return 0;
  const { unitCoins } = def.chargeAccrual!.computeUnitCoins({
    cardId,
    effectiveLevel: slot.effectiveLevel,
    entry,
    buffs: {
      widgetSpeedMult: buffs.widgetSpeedMult,
      treasuryCoinMult: buffs.treasuryCoinMult,
      storageCapBonus: buffs.storageCapBonus,
      catalogCount: buffs.catalogCount,
      emptyPages: buffs.pipeline.emptyPages,
      activeSlotCount: buffs.pipeline.slots.filter((s) => s.active).length,
    },
    ownedSet: toSet(ownedCardIds),
    mutating: false,
  });
  return Math.max(0, unitCoins * productionStrength(slot.effectiveMult, buffs.treasuryCoinMult, slot.isTimedProducer, buffs.treasuryPenalty));
}

/** Quote one producer under a particular Book! snapshot, including staged cards. */
export function productionUnitValueForTransition(
  bookState: WidgetEngineBookState,
  cardId: string,
  buffs: EvaluatedBuffModifiers,
  ownedCardIds?: Set<string> | string[],
): number {
  const slot = buffs.pipeline.byCardId.get(cardId);
  if (!slot?.active) return 0;
  if (cardId === "006" || cardId === "008") {
    const strength = productionStrength(
      slot.effectiveMult,
      buffs.treasuryCoinMult,
      slot.isTimedProducer,
      buffs.treasuryPenalty,
    );
    return Math.max(0, stagedUnitRate(cardId, slot.effectiveLevel, strength, toSet(ownedCardIds).has("1217")));
  }
  return chargeAccrualUnitValue(bookState, cardId, buffs, ownedCardIds);
}

/**
 * Rebind only producers whose next-unit value changed.  This is deliberately
 * value-only: speed-only actions keep their timer fraction, and ordinary
 * pack opens do not clear a live accumulator just because they were opened.
 */
export function transitionChargeAccruals(
  bookState: WidgetEngineBookState,
  ctx: {
    now: number;
    beforeBuffs: EvaluatedBuffModifiers;
    afterBuffs: EvaluatedBuffModifiers;
    ownedCardIds?: Set<string> | string[];
    altCardIds?: Set<string> | string[];
    beforeOwnedCardIds?: Set<string> | string[];
    afterOwnedCardIds?: Set<string> | string[];
    beforeAltCardIds?: Set<string> | string[];
    afterAltCardIds?: Set<string> | string[];
    cardIds?: Iterable<string>;
  },
): string[] {
  const beforeOwned = ctx.beforeOwnedCardIds ?? ctx.ownedCardIds;
  const afterOwned = ctx.afterOwnedCardIds ?? ctx.ownedCardIds;
  const ids = ctx.cardIds
    ? [...ctx.cardIds].map(String)
    : [
      ...ctx.beforeBuffs.pipeline.slots.map((slot) => slot.cardId),
      ...ctx.afterBuffs.pipeline.slots.map((slot) => slot.cardId),
    ];
  const before = readProductionValues(ids, (cardId) => productionUnitValueForTransition(
    bookState,
    cardId,
    ctx.beforeBuffs,
    beforeOwned,
  ));
  const after = readProductionValues(ids, (cardId) => productionUnitValueForTransition(
    bookState,
    cardId,
    ctx.afterBuffs,
    afterOwned,
  ));
  const changed = changedProductionValueIds(before, after);
  const checkpointIds = changed.filter((cardId) => ctx.beforeBuffs.pipeline.byCardId.get(cardId)?.active);
  if (checkpointIds.length === 0) return [];
  checkpointChargeAccruals(bookState, {
    now: ctx.now,
    buffs: ctx.beforeBuffs,
    ownedCardIds: beforeOwned,
    altCardIds: ctx.beforeAltCardIds ?? ctx.altCardIds,
    cardIds: checkpointIds,
  });
  if (checkpointIds.some((cardId) => cardId === "006" || cardId === "008")) {
    resumeStagedProduction(bookState, ctx.afterBuffs, ctx.now, toSet(ctx.afterAltCardIds ?? ctx.altCardIds));
  }
  return checkpointIds;
}

/**
 * Checkpoint charge-producing widgets before a Book! layout/value change.
 *
 * The live entry is then an empty current-layout accumulator, while the old
 * layout's whole and fractional progress is retained as value provenance.
 * Claim-time effects (notably a deliberate double trigger) remain outside this
 * function and are applied by the shared claim path.
 */
export function checkpointChargeAccruals(
  bookState: WidgetEngineBookState,
  ctx: {
    now: number;
    buffs: EvaluatedBuffModifiers;
    ownedCardIds?: Set<string> | string[];
    altCardIds?: Set<string> | string[];
    cardIds?: Iterable<string>;
  },
): void {
  const now = Number.isFinite(Number(ctx.now)) ? Number(ctx.now) : Date.now();
  const ownedSet = toSet(ctx.ownedCardIds);
  const altSet = toSet(ctx.altCardIds);
  const ids = ctx.cardIds
    ? [...ctx.cardIds].map(String)
    : ctx.buffs.pipeline.slots.filter((slot) => slot.active).map((slot) => slot.cardId);
  const seen = new Set<string>();
  for (const cardId of ids) {
    if (seen.has(cardId)) continue;
    seen.add(cardId);
    const def = cardRegistry.getChargeAccrual(cardId);
    const slot = ctx.buffs.pipeline.byCardId.get(cardId);
    const entry = bookState.widgets?.[cardId];
    if (!slot?.active || !entry) continue;
    if (cardId === "006" || cardId === "008") {
      const interval = effectiveShortAccrualIntervalMs(cardId, bookState, ctx.buffs, altSet);
      const strength = productionStrength(slot.effectiveMult, ctx.buffs.treasuryCoinMult, slot.isTimedProducer, ctx.buffs.treasuryPenalty);
      const rate = stagedUnitRate(cardId, slot.effectiveLevel, strength, ownedSet.has("1217"));
      rememberStage(entry, stagedOutput(cardId, entry, now, interval, rate).value);
      continue;
    }
    if (!def) continue;
    const subMods = slot.subMods ?? evaluateCardSubAffixMods(bookState.v5Affixes?.[cardId] as never, altSet.has(cardId));
    const effectiveSpeed = productionSpeed(slot.localSpeedMult ?? subMods.hasteMult, ctx.buffs.widgetSpeedMult, slot.isTimedProducer);
    const intervalMs = computeAccrualInterval(def.chargeAccrual!.intervalMs, effectiveSpeed);
    const maxCharges = treasuryCapacity(cardId, ctx.buffs, entry);
    const pendingUnits = readChargeAccrualLedger(entry)?.units || 0;
    const liveCapacity = Math.max(0, maxCharges - pendingUnits);
    if (liveCapacity <= 1e-9) {
      // A full old-layout warehouse blocks new accumulation until it is
      // claimed.  Re-anchor now so claiming it later cannot resurrect time
      // that elapsed while the live capacity was unavailable.
      if (entry.custom) delete entry.custom.offlineCharges;
      entry.charges = 0;
      entry.accrualAt = now;
      continue;
    }
    const snap = computeAccrualSnapshot({
      now,
      anchor: Number(entry.accrualAt) || now,
      baseUnits: Math.max(0, Math.floor(Number(entry.charges) || 0)),
      intervalMs,
      maxUnits: Math.max(1, Math.floor(liveCapacity)),
    });
    // `snap.units` is intentionally integral for the UI.  Rebind also keeps
    // the unfilled fraction, which is the part that used to be re-priced by
    // the next layout on the first post-swap preview.
    const baseUnits = Math.max(0, Math.floor(Number(entry.charges) || 0));
    const accruedUnits = Math.min(liveCapacity, baseUnits + snap.elapsedMs / intervalMs);
    if (accruedUnits <= 0) continue;
    const oldCoinPerUnit = chargeAccrualUnitValue(bookState, cardId, ctx.buffs, ownedSet);
    if (oldCoinPerUnit > 0) {
      appendChargeAccrualLedger(entry, accruedUnits, accruedUnits * oldCoinPerUnit);
    }
    if (entry.custom) delete entry.custom.offlineCharges;
    entry.charges = 0;
    entry.accrualAt = now;
  }
}

/** Pair with a checkpoint of the same stages before rebinding a live layout. */
export function resumeStagedProduction(
  state: WidgetEngineBookState,
  buffs: EvaluatedBuffModifiers,
  now: number,
  alts: Set<string>,
): void {
  for (const id of ["006", "008"] as const) {
    const entry = state.widgets?.[id];
    if (entry && buffs.pipeline.byCardId.get(id)?.active) {
      resumeStage(id, entry, now, effectiveShortAccrualIntervalMs(id, state, buffs, alts));
    }
  }
}

/** One real background window. Online time before the boundary cannot fill
 * the extra storage, and none of this activity credits the wallet directly. */
export function applyOfflineProduction(
  state: WidgetEngineBookState,
  window: { offlineSince: number; offlineUntil: number },
  ctx: WidgetEngineContext,
): void {
  const { offlineSince: start, offlineUntil: now } = window;
  if (!(now > start && start > 0)) return;
  const buffs = evaluateActiveBuffs(state, { ...ctx, now });
  const doubleStorage = buffs.pipeline.slots.some(s => s.active && (s.mimicCardId ?? s.cardId) === "047");
  // 026 replaces its online boost with the level-specific away rate.
  const extraSpeed = buffs.offlineExtraSpeed;
  const speed = buffs.widgetSpeedMult;
  if (extraSpeed === 0 && !doubleStorage) return;
  const altSet = toSet(ctx.altCardIds);
  for (const slot of buffs.pipeline.slots) {
    if (!slot.active) continue;
    const id = slot.cardId;
    const entry = state.widgets?.[id];
    if (!entry) continue;
    const anchor = Number(entry.accrualAt) || start;
    const duration = Math.max(0, now - Math.max(start, anchor));
    if (!duration) continue;
    // Convert the extra work back into wall time at this slot’s online speed.
    const onlineRate = productionSpeed(slot.localSpeedMult, speed, slot.isTimedProducer);
    const awayRate = productionSpeed(slot.localSpeedMult, speed + extraSpeed, slot.isTimedProducer);
    const extraTime = Math.round(duration * (awayRate / onlineRate - 1));
    if (id === "004" && state.altMeter?.lastAccrualAt && extraSpeed > 0) {
      const meter = state.altMeter;
      meter.lastAccrualAt = Math.max(1, meter.lastAccrualAt - Math.round(
        Math.max(0, now - Math.max(start, meter.lastAccrualAt)) * extraSpeed / speed));
    } else if (SANCTUARY_BASE_MS[id] && extraSpeed > 0) {
      const paused = Math.max(0, Number(entry.custom?.pausedElapsedMs) || 0);
      entry.custom = { ...entry.custom, pausedElapsedMs: paused + Math.round(duration * extraSpeed * slot.localSpeedMult) };
    } else if (id === "006" || id === "008" || id === "003" || id === "023" || id === "059") {
      if (extraTime) entry.accrualAt = Math.max(1, anchor - extraTime);
    } else if (id !== "089" && PANDA_SIMPLE_TREASURY_IDS.includes(id)) {
      const interval = effectiveShortAccrualIntervalMs(id, state, buffs, altSet);
      const awayInterval = effectiveShortAccrualIntervalMs(id, state, { ...buffs, widgetSpeedMult: speed + extraSpeed }, altSet);
      if (interval <= 0 || awayInterval <= 0) continue;
      // Read the ordinary online cap without allowing a previous offline
      // marker to make this new window's bank retroactively oversized.
      const ordinaryCustom = { ...(entry.custom || {}) };
      delete ordinaryCustom.offlineCharges;
      const ordinaryEntry: WidgetStateEntry = {
        ...entry,
        charges: 0,
        custom: ordinaryCustom,
      };
      const normal = treasuryCapacity(id, buffs, ordinaryEntry);
      const pendingUnits = readChargeAccrualLedger(entry)?.units || 0;
      // The ordinary bank and the offline overflow are different capacities.
      // In particular, 047's doubled warehouse applies to time spent away;
      // it must not retroactively double the online time that was already
      // present when the offline window began.  Pending old-layout units also
      // consume capacity in both cases.
      const ordinaryStorageCap = Math.max(0, normal - pendingUnits);
      const offlineStorageCap = Math.max(
        ordinaryStorageCap,
        normal * (doubleStorage ? 2 : 1) - pendingUnits,
      );
      if (offlineStorageCap <= 1e-9) {
        if (entry.custom) delete entry.custom.offlineCharges;
        entry.charges = 0;
        entry.accrualAt = now;
        continue;
      }
      const alreadyStored = Math.max(0, Math.floor(Number(entry.charges) || 0));
      const before = Math.max(0, start - anchor);
      const bank = Math.max(
        alreadyStored,
        Math.min(ordinaryStorageCap, alreadyStored + Math.floor(before / interval)),
      );
      const limit = Math.max(bank, offlineStorageCap);
      const offlineMs = duration + (
        bank >= ordinaryStorageCap ? 0 : (before % interval) * awayInterval / interval
      );
      const charges = Math.min(limit, bank + Math.floor(offlineMs / awayInterval));
      const wholeCharges = Math.floor(charges + 1e-9);
      const fractionalCharges = Math.max(0, charges - wholeCharges);
      if (fractionalCharges > 1e-9) {
        // Raw widget charges are integral. Once a fractional live capacity is
        // reached (e.g. old ledger 2.5/3), move that fraction to provenance so
        // it can combine into a complete claim instead of disappearing on the
        // next preview's floor() conversion.
        const unitValue = chargeAccrualUnitValue(state, id, buffs, ctx.ownedCardIds);
        if (unitValue > 0) {
          appendChargeAccrualLedger(entry, fractionalCharges, fractionalCharges * unitValue);
        }
      }
      entry.charges = wholeCharges;
      const reachedOrdinaryCap = charges >= ordinaryStorageCap - 1e-9;
      entry.accrualAt = reachedOrdinaryCap
        ? now
        : now - Math.floor(offlineMs % awayInterval * interval / awayInterval);
      if (charges > ordinaryStorageCap + 1e-9) {
        entry.custom = { ...entry.custom, offlineCharges: wholeCharges };
      } else if (entry.custom) {
        delete entry.custom.offlineCharges;
      }
    }
  }
}

export function effectiveShortAccrualIntervalMs(
  cid: string,
  bookState: WidgetEngineBookState,
  buffEval: EvaluatedBuffModifiers,
  altSet: Set<string>,
): number {
  // 059 accrues study minutes at a fixed wall-clock rate (2 min per study minute; 10 min for 5 study minutes).
  if (cid === "059") return 10 * MIN_MS;
  const cm = getWidgetManifest(cid);
  if (!cm || cm.cooldownMs <= 0) return 0;
  const targetSlot = buffEval.pipeline.byCardId.get(cid);
  const targetSubMods =
    targetSlot?.subMods ?? evaluateCardSubAffixMods(bookState.v5Affixes?.[cid] as never, altSet.has(cid));
  const targetSpeed = productionSpeed(targetSlot?.localSpeedMult ?? targetSubMods.hasteMult, buffEval.widgetSpeedMult, targetSlot?.isTimedProducer ?? false);
  const extraMult = cid === "008" ? 1 + 0.5 * buffEval.kitonCount : 1;
  return Math.max(1_000, Math.round(cm.cooldownMs / Math.max(0.5, targetSpeed * extraMult)));
}

/**
 * Priority for 051 掌上飞龙 target selection (0 = already ready/full, skip):
 *   1: Actively on cooldown / locked until full (cooldownUntil > now, 003 < 1440L, 023 < 100%, 004 < 100, 059 < 5m)
 *   2: Multi-charge producers currently at 0 claimable output
 *   3: Partially charged multi-charge producers below cap
 */
function dragonRefreshPriority(
  cid: string,
  bookState: WidgetEngineBookState,
  buffEval: EvaluatedBuffModifiers,
  altSet: Set<string>,
  now: number,
): 0 | 1 | 2 | 3 {
  if (cid === "051" || PAUSE_PRESERVE_CARD_IDS.has(cid)) return 0;
  const w = bookState.widgets?.[cid];
  if (cid === "056" && !(Number(bookState.stats?.lastBigCoinGain) > 0)) return 0;
  if ((w?.cooldownUntil || 0) > now) return 1;

  if (cid === "003" || cid === "023") {
    const interval = effectiveShortAccrualIntervalMs(cid, bookState, buffEval, altSet);
    if (interval <= 0) return 0;
    const anchor = Number(w?.accrualAt) || now;
    const ratio = Math.min(1, Math.max(0, now - anchor) / interval);
    return ratio < 1 ? 1 : 0;
  }

  if (cid === "004") {
    const burstActive = (bookState.activeOverlays || []).some(
      (o) => o.kind === "spring_alt_burst" && (!o.expiresAt || o.expiresAt > now),
    );
    if (burstActive) return 0;
    const targetSlot = buffEval.pipeline.byCardId.get("004");
    const targetSubMods =
      targetSlot?.subMods ?? evaluateCardSubAffixMods(bookState.v5Affixes?.["004"] as never, altSet.has("004"));
    const targetSpeed = productionSpeed(targetSlot?.localSpeedMult ?? targetSubMods.hasteMult, buffEval.widgetSpeedMult, targetSlot?.isTimedProducer ?? false);
    const spring = computeAltMeterLive(bookState.altMeter, now, targetSpeed);
    return spring.liveVal < spring.max ? 1 : 0;
  }

  if (cid === "059") {
    const activeTimer = (bookState.activeOverlays || []).some(
      (o) => o.kind === "language_school_timer" && (!o.expiresAt || o.expiresAt > now),
    );
    if (activeTimer) return 0;
    const storedMin = Math.min(
      20,
      Math.floor((Number(w?.custom?.storedMin) || 0) + Math.max(0, now - (Number(w?.accrualAt) || now)) / (2 * MIN_MS)),
    );
    if (storedMin < 5) return 1;
    return storedMin < 20 ? 3 : 0;
  }

  if (cardRegistry.isChargeAccrualCard(cid)) {
    const interval = effectiveShortAccrualIntervalMs(cid, bookState, buffEval, altSet);
    if (interval <= 0) return 0;
    const maxCharges = treasuryCapacity(cid, buffEval, w);
    const baseCharges = Math.max(0, Math.floor(Number(w?.charges) || 0));
    const elapsed = Math.max(0, now - (Number(w?.accrualAt) || now));
    const current = Math.min(maxCharges, baseCharges + Math.floor(elapsed / interval));
    if (current >= maxCharges) return 0;
    return current === 0 ? 2 : 3;
  }

  if (cid === "006") {
    const interval = effectiveShortAccrualIntervalMs(cid, bookState, buffEval, altSet);
    if (interval <= 0) return 0;
    const baseCharges = Math.max(0, Math.floor(Number(w?.charges) || 0));
    const stage = Math.min(6, baseCharges + Math.floor(Math.max(0, now - (Number(w?.accrualAt) || now)) / interval));
    if (stage >= 6) return 0;
    return stage === 0 ? 2 : 3;
  }

  if (cid === "008") {
    const fishCount = Math.max(0, Math.floor(Number(w?.custom?.fishCount) || 0));
    if (!w || fishCount <= 0) return 0;
    const interval = effectiveShortAccrualIntervalMs(cid, bookState, buffEval, altSet);
    if (interval <= 0) return 0;
    const grown = stagedOutput("008", w, now, interval, 1).fish;
    if (grown >= POND_CAP) return 0;
    return grown <= ECONOMY.pondSeed ? 2 : 3;
  }

  if (cid === "585") {
    const liveBubble = resolveBubbleHorseState(w, now, true, 1);
    return liveBubble.bubbleColor === "white" ? 3 : 0;
  }

  return 0;
}

/** 003 only spends a full water cycle when at least one active timer can move. */
function canWaterJarAdvanceTarget(
  cid: string,
  bookState: WidgetEngineBookState,
  buffEval: EvaluatedBuffModifiers,
  altSet: Set<string>,
  now: number,
): boolean {
  if (cid === "003" || PAUSE_PRESERVE_CARD_IDS.has(cid)) return false;
  if (cid === "004") {
    const spring = computeAltMeterLive(bookState.altMeter, now, productionSpeed(
      buffEval.pipeline.byCardId.get(cid)?.localSpeedMult ?? 1,
      buffEval.widgetSpeedMult,
      buffEval.pipeline.byCardId.get(cid)?.isTimedProducer ?? false,
    ));
    const burstActive = (bookState.activeOverlays || []).some(
      (overlay) => overlay.kind === "spring_alt_burst" && (!overlay.expiresAt || overlay.expiresAt > now),
    );
    return !burstActive && spring.liveExact < spring.max;
  }
  const entry = bookState.widgets?.[cid];
  if (!entry) return false;
  if ((Number(entry.cooldownUntil) || 0) > now) return true;
  const interval = effectiveShortAccrualIntervalMs(cid, bookState, buffEval, altSet);
  if (interval <= 0) return false;
  const anchor = Number(entry.accrualAt) || now;
  const elapsed = Math.max(0, now - anchor);
  if (cid === "003" || cid === "023") return elapsed < interval;
  if (cid === "006") {
    return stagedOutput("006", entry, now, interval, 1).value.units < 6;
  }
  if (cid === "008") {
    return Math.max(0, Math.floor(Number(entry.custom?.fishCount) || 0)) > 0 &&
      stagedOutput("008", entry, now, interval, 1).fish < POND_CAP;
  }
  if (cid === "059") {
    const stored = Math.min(20, Math.floor((Number(entry.custom?.storedMin) || 0) + elapsed / (2 * MIN_MS)));
    return stored < 20;
  }
  if (!cardRegistry.isChargeAccrualCard(cid)) return false;
  const maxCharges = treasuryCapacity(cid, buffEval, entry);
  const pendingUnits = readChargeAccrualLedger(entry)?.units || 0;
  return pendingUnits + Math.max(0, Math.floor(Number(entry.charges) || 0)) + elapsed / interval < maxCharges;
}

function replaceBookState(target: WidgetEngineBookState, source: WidgetEngineBookState): void {
  for (const key of Object.keys(target) as Array<keyof WidgetEngineBookState>) {
    delete target[key];
  }
  Object.assign(target, source);
}

/**
 * Reconcile expired production in a working copy first.  If the requested
 * action is rejected, the source save remains byte-for-byte untouched; a
 * successful action commits the reconciled copy back to the caller's object.
 */
export function interactWithWidget(
  bookState: WidgetEngineBookState,
  payload: WidgetInteractionPayload,
  ctx: WidgetEngineContext = {},
): WidgetInteractionResult {
  const now = Number.isFinite(Number(ctx.now)) ? Number(ctx.now) : Date.now();
  const expired = expiredProductionOverlays(bookState, now);
  if (expired.length === 0) return interactWithWidgetInternal(bookState, payload, ctx);

  const working = cloneBookStateForPreview(bookState);
  const ownedSet = toSet(ctx.ownedCardIds);
  const altSet = toSet(ctx.altCardIds);
  reconcileExpiredProductionOverlays(working, ctx, now, ownedSet, altSet);
  const result = interactWithWidgetInternal(working, payload, ctx);
  replaceBookState(bookState, working);
  return result;
}

function interactWithWidgetInternal(
  bookState: WidgetEngineBookState,
  payload: WidgetInteractionPayload,
  ctx: WidgetEngineContext = {},
): WidgetInteractionResult {
  const now = Number.isFinite(Number(ctx.now)) ? Number(ctx.now) : Date.now();
  const random = typeof ctx.random === "function" ? ctx.random : Math.random;
  const ownedSet = toSet(ctx.ownedCardIds);
  const altSet = toSet(ctx.altCardIds);
  const cardId = String(payload.cardId || "");
  const action = String(payload.action || "primary");
  const manifestItem = getWidgetManifest(cardId);
  if (!manifestItem) {
    throw Object.assign(new Error("未知的集卡册卡片"), { code: "WIDGET_NOT_FOUND", status: 404 });
  }

  // Record non-sleep action for 020 clock (except claiming 020 itself!)
  if (cardId !== "020") {
    touchSleepClockAction(bookState, now);
  }

  const recordedSet = new Set<string>([
    ...ownedSet,
    ...(Array.isArray(bookState.catalogUnlocked) ? bookState.catalogUnlocked.map(String) : []),
  ]);
  const placed = Array.isArray(bookState.deck) ? bookState.deck.map(String) : [];

  // Consumable cards can be used either from Book! or directly from hand if owned
  if (isConsumableCard(cardId)) {
    const buffEval = evaluateActiveBuffs(bookState, ctx);
    const cSlot = buffEval.pipeline.byCardId.get(cardId);
    const cLevel = cSlot?.active ? cSlot.effectiveLevel : consumableLevelOf(bookState, cardId);
    const growthTarget = payload.targetCardId ? buffEval.pipeline.byCardId.get(payload.targetCardId) : undefined;
    const activeSlots = buffEval.pipeline.slots.filter((item) => item.active);
    const widgetSpeeds = Object.fromEntries(
      activeSlots.map((item) => [
        item.cardId,
        productionSpeed(item.localSpeedMult ?? 1, buffEval.widgetSpeedMult, item.isTimedProducer),
      ]),
    );
    const widgetCapacities = Object.fromEntries(
      activeSlots.map((item) => [item.cardId, treasuryCapacity(item.cardId, buffEval, bookState.widgets?.[item.cardId])]),
    );
    const useRes = useConsumableCard(
      bookState,
      {
        cardId,
        targetCardId: payload.targetCardId ?? null,
        replaceSlotIndex: payload.replaceSlotIndex ?? null,
      },
      {
        now,
        random,
        ownedCardIds: ownedSet.size > 0 ? ownedSet : new Set(placed),
        altCardIds: altSet,
        activeCardIds: activeSlots.map((item) => item.cardId),
        widgetSpeeds,
        widgetLevels: Object.fromEntries(activeSlots.map(s => [s.cardId, s.effectiveLevel])),
        widgetCapacities,
        collection: ctx.collection,
        growthMult: buffEval.growthExpMult,
        targetInsightMult: growthTarget?.active ? growthTarget.subMods.growthMult : undefined,
        growthExpBonus: growthTarget?.active ? buffEval.growthExpBonusByCardId?.[growthTarget.cardId] : undefined,
        effectiveLevel: cLevel,
      },
    );
    // 032/033/067 can change an active producer's level or effective value.
    // Commit this only after the consumable has passed all validation; rejected
    // uses therefore leave both the timer and its ledger untouched.
    transitionAfterMutation(bookState, {
      now,
      beforeBuffs: buffEval,
      context: ctx,
      ownedCardIds: ownedSet,
      altCardIds: altSet,
    });
    return {
      ok: true,
      cardId,
      action,
      statusText: useRes.statusText,
      soundCue: "buff",
      coinsDelta: useRes.coinsDelta,
      luckDelta: 0,
      eventProgressDelta: useRes.eventProgressDelta,
      expAwards: useRes.expAwards,
      freePacks: {},
      grantedCards: [],
      collectionDelta: useRes.collectionDelta,
      rewards: [
        {
          kind: "buff",
          amount: 1,
          label: useRes.depleted ? "已用空·可送回收屋" : `剩余 ${useRes.remaining}/${useRes.max}`,
        },
      ],
      activeBuffs: evaluateActiveBuffs(bookState, ctx).badges,
      meta: { remaining: useRes.remaining, max: useRes.max, depleted: useRes.depleted },
    };
  }

  if (!placed.includes(cardId)) {
    throw Object.assign(new Error("请先将这张卡放入 Book! 工作台。"), { code: "WIDGET_NOT_IN_DECK", status: 409 });
  }

  const buffEval = evaluateActiveBuffs(bookState, ctx);
  const slot = buffEval.pipeline.byCardId.get(cardId);
  if (slot?.active === false) {
    throw Object.assign(new Error("这张卡超出 Book! 页数，调整出战页后才能发动。"), { code: "BOOK_OVER_CAPACITY", status: 409 });
  }
  const deck = buffEval.pipeline.slots.filter((entry) => entry.active).map((entry) => entry.cardId);
  const entry = ensureWidgetEntry(bookState, cardId, now);
  const lvInfo = cardLevelOf(bookState, cardId);
  const effectiveLevel = slot?.effectiveLevel ?? lvInfo.level;
  const subMods = slot?.subMods ?? evaluateCardSubAffixMods(bookState.v5Affixes?.[cardId] as never, altSet.has(cardId));
  const effMult = slot?.effectiveMult ?? (altSet.has(cardId) ? 1 + buffEval.altPrimaryBoost : 1) * subMods.amplifyMult;
  const coinMult = productionStrength(effMult, buffEval.treasuryCoinMult, slot?.isTimedProducer ?? false, buffEval.treasuryPenalty);
  const effectiveSpeed = productionSpeed(slot?.localSpeedMult ?? subMods.hasteMult, buffEval.widgetSpeedMult, slot?.isTimedProducer ?? false);
  const nextCooldown = (ms: number) => computeNextCooldownUntil(now, ms, effectiveSpeed);

  // Double-proc roll: sub-affix `fortune` + 7018 `extraDoubleChance` + 058 `retriggerChance` + 068 vigor burst
  const vigorActive = buffEval.doubleTriggerChance >= 1;
  const doubleProb = widgetDoubleChance(buffEval, slot, subMods.fortuneChance);
  const doubleProc = doubleProb > 0 && random() < doubleProb;
  const procMult = doubleProc ? 2 : 1;

  const result: WidgetInteractionResult = {
    ok: true,
    cardId,
    action,
    statusText: "",
    soundCue: "buff",
    coinsDelta: 0,
    luckDelta: 0,
    eventProgressDelta: WIDGET_PROGRESS + subMods.wanderProgress,
    expAwards: [],
    freePacks: {},
    grantedCards: [],
    collectionDelta: [],
    rewards: [],
    ...(doubleProc ? { meta: { doubleProc: true, vigorDoubled: vigorActive } } : {}),
  };

  if (cardId === "051" && action !== "primary") {
    throw Object.assign(new Error("掌上飞龙只能使用刷新冷却动作。"), { code: "INVALID_WIDGET_ACTION", status: 400 });
  }

  // Secondary actions are independent of the owning card's primary cooldown.
  // Keep the bypass paired by card so another card cannot borrow an action
  // (for example, 051 must not accept 008's pond action as a free refresh).
  const cooldownBypassActions: Readonly<Record<string, ReadonlySet<string>>> = {
    "035": new Set(["mimic"]),
    "036": new Set(["repair_start", "repair_peek", "repair_claim"]),
    "029": new Set(["claim_reservation"]),
    "008": new Set(["pond_stock", "pond_harvest"]),
    "091": new Set(["feed_gasoline"]),
    "102": new Set(["exchange"]),
  };
  const bypassCd = cooldownBypassActions[cardId]?.has(action) ?? false;
  const isSanctuary = Boolean(SANCTUARY_BASE_MS[cardId] || cardId === "029" || cardId === "036");
  const isMasterEgg = EGG_SET.has(cardId) && cardId !== "007";
  if (!isSanctuary && !isMasterEgg && manifestItem.cooldownMs > 0 && !bypassCd && (entry.cooldownUntil || 0) > now) {
    const remainSec = Math.ceil(((entry.cooldownUntil || 0) - now) / 1000);
    throw Object.assign(new Error(`卡片冷却中，剩余 ${remainSec} 秒。`), { code: "WIDGET_ON_COOLDOWN", status: 409 });
  }

  /* ---------- 1. Simplified 007 Pregnancy Stone (6h loop -> A/S slot card, Lv.7 100% S!) ---------- */
  if (cardId === "007") {
    const targetMs = SANCTUARY_BASE_MS["007"];
    const elapsed = elapsedForSanctuary(entry, now, effectiveSpeed * buffEval.eggAutoSpeedMult);
    if (elapsed < targetMs) {
      throw Object.assign(new Error("怀孕之石仍在孕育蓄力中，请耐心等待蓄满。"), { code: "SANCTUARY_NOT_READY", status: 409 });
    }
    entry.accrualAt = now;
    entry.custom = { ...(entry.custom || {}), pausedElapsedMs: 0 };
    const sProb = Math.min(1, resolveCardLevelValue("007", effectiveLevel, 40) / 100);
    const rollS = effectiveLevel >= 7 || random() < sProb;
    const allSlotAS = CARD_CATALOG.filter(
      (c) =>
        c.type === "slot" &&
        (c.rank === "A" || c.rank === "S") &&
        (!RESERVED_EVENT_CARD_IDS.has(c.id) || recordedSet.has(c.id)),
    );
    const sPool = allSlotAS.filter((c) => c.rank === "S");
    const aPool = allSlotAS.filter((c) => c.rank === "A");
    const preferred = rollS && sPool.length > 0 ? sPool : aPool.length > 0 ? aPool : allSlotAS;
    const unowned = preferred.filter((c) => !recordedSet.has(c.id));
    const pool = unowned.length > 0 ? unowned : preferred;
    const picked = pool[Math.floor(random() * pool.length)] || allSlotAS[0];
    result.grantedCards.push({ id: picked.id, variant: "normal" });
    result.collectionDelta.push({ cardId: picked.id, variant: "normal", delta: 1 });
    result.soundCue = "egg";
    result.eventProgressDelta = 30 + subMods.wanderProgress;
    result.statusText = `怀孕之石光芒绽放，诞下 ${picked.rank} 级指定卡「${picked.name}」！`;
    result.rewards.push({ kind: "pack", amount: 1, label: `诞下 ${picked.name}`, cardId: picked.id });
    result.meta = { unifiedHatchAnimation: true, hatchedKind: "birth_card", bornCardId: picked.id };
    result.activeBuffs = evaluateActiveBuffs(bookState, ctx).badges;
    return result;
  }

  /* ---------- 2. Unified Master Eggs (037–045): hatch at 12, then grow Lv.1..Lv.7 ---------- */
  if (EGG_SET.has(cardId)) {
    const eggTarget = EGG_HATCH_EXP;
    const rawEggExp = Math.max(0, Math.floor(Number(bookState.cardExp?.[cardId]) || 0));
    const isAlreadyHatched = Boolean(entry.hatched || rawEggExp >= eggTarget);
    if (isAlreadyHatched) {
      result.eventProgressDelta = 0;
      result.statusText = `「${manifestItem.title}」已觉醒（Lv.${effectiveLevel}）：${resolveCardEffectLine(cardId, effectiveLevel) || EGG_AWAKE_BUFFS[cardId]?.label || "大师祝福"}`;
      result.activeBuffs = evaluateActiveBuffs(bookState, ctx).badges;
      return result;
    }
    const curProg = eggProgressOf(bookState, cardId, entry);
    if (curProg >= eggTarget) {
      entry.hatched = true;
      entry.progress = eggTarget;
      entry.cooldownUntil = 0;
      entry.accrualAt = now;
      entry.custom = { ...(entry.custom || {}), pausedElapsedMs: 0 };
      const neededExp = Math.max(0, eggTarget - rawEggExp);
      if (neededExp > 0) {
        // This action converts already earned warmth. It does not award a
        // second copy of those twelve cells as post-hatch EXP.
        (bookState.cardExp ??= {})[cardId] = eggTarget;
        result.expAwards.push({ cardId, amount: neededExp, leveledUp: false, newLevel: 1 });
      }
      result.soundCue = "egg";
      result.eventProgressDelta = 30 + subMods.wanderProgress;
      const awake = EGG_AWAKE_BUFFS[cardId];
      result.statusText = `破壳觉醒！揭晓「${awake?.label || manifestItem.title}」（继续获得同卡可升至 Lv.${getCardGrowthSpec(cardId)?.maxLevel ?? 7}）`;
      result.rewards.push({ kind: "buff", amount: 1, label: "破壳觉醒!" });
      result.meta = {
        unifiedHatchAnimation: true,
        hatchedKind: "master_egg",
        awakeLabel: awake?.label,
        awakeDetail: resolveCardEffectLine(cardId, 1) || awake?.detail,
      };
    } else {
      if ((entry.cooldownUntil || 0) > now) {
        const remainSec = Math.ceil(((entry.cooldownUntil || 0) - now) / 1000);
        throw Object.assign(new Error(`卡片冷却中，剩余 ${remainSec} 秒。`), { code: "WIDGET_ON_COOLDOWN", status: 409 });
      }
      const adjacencyBonus = Number(buffEval.growthExpBonusByCardId?.[cardId]) || 0;
      const warmth = EXPERIENCE_SCALE * subMods.growthMult * buffEval.growthExpMult * procMult + adjacencyBonus;
      const nextProg = Math.min(eggTarget, Number((curProg + warmth).toFixed(3)));
      const gain = Number((nextProg - curProg).toFixed(3));
      entry.progress = nextProg;
      entry.accrualAt = now;
      entry.custom = { ...(entry.custom || {}), pausedElapsedMs: 0 };
      entry.cooldownUntil = nextProg >= eggTarget ? 0 : nextCooldown(manifestItem.cooldownMs);
      result.soundCue = "egg";
      const omens = EGG_HAZY_OMENS[cardId] || ["壳内温热"];
      const ratio = Math.min(1, nextProg / eggTarget);
      result.statusText =
        nextProg >= eggTarget
          ? `掌心温养 +${gain} · 蛋壳裂开了，可以破壳！`
          : `掌心温养 +${gain} · ${ratio >= 0.65 ? omens[2] : ratio >= 0.3 ? omens[1] : omens[0]}`;
      result.rewards.push({ kind: "progress", amount: result.eventProgressDelta, label: `旅途 +${result.eventProgressDelta}` });
    }
    result.activeBuffs = evaluateActiveBuffs(bookState, ctx).badges;
    return result;
  }

  /* ---------- 3. Six Long-Cycle Miracle Sanctuaries (005, 012, 017, 029, 031, 036) ---------- */
  if (cardId === "005") {
    // 神隐之洞: 6h -> re-roll/upgrade 1 card's sub-affix; Lv.7 unlocks choosing exact sub-affix type!
    const baseMs = SANCTUARY_BASE_MS["005"];
    if (elapsedForSanctuary(entry, now, effectiveSpeed) < baseMs) {
      throw Object.assign(new Error("神隐之洞蓄力尚未完成。"), { code: "SANCTUARY_NOT_READY", status: 409 });
    }
    const targetId = String(payload.targetCardId || "");
    const targetCard = getCatalogCard(targetId);
    if (!targetId || !ownedSet.has(targetId) || !targetCard || !isGameDeckCard(targetCard)) {
      throw Object.assign(new Error("请选择一张拥有 Book! 词条的已收录卡牌投入神隐之洞。"), { code: "INVALID_TARGET", status: 400 });
    }
    if (!bookState.v5Affixes) bookState.v5Affixes = {};
    const hasTargetAlt = altSet.has(targetId);
    const norm = normalizeCardAffixStateV5(bookState.v5Affixes[targetId], hasTargetAlt);
    const highTierProb = Math.min(1, resolveCardLevelValue("005", effectiveLevel, 30) / 100);
    const requestedType =
      effectiveLevel >= 7 && payload.affixChoiceId && isSubAffixId(String(payload.affixChoiceId))
        ? (String(payload.affixChoiceId) as SubAffixId)
        : null;
    let chosen: SubAffix;
    if (requestedType) {
      const existing = norm.unlocked.find((a) => a.id === requestedType);
      if (existing && existing.rank !== "SS") {
        chosen = { id: requestedType, rank: upgradeSubAffixRank(existing.rank, 1) };
      } else if (existing && existing.rank === "SS") {
        chosen = { id: requestedType, rank: "SS" };
      } else {
        const isHigh = random() < highTierProb;
        const rank: SubAffixRank = isHigh ? (random() < 0.3 ? "SS" : "S") : "A";
        chosen = { id: requestedType, rank };
      }
    } else if (norm.unlocked.length === 0) {
      chosen = rollSubAffixV5({
        variant: hasTargetAlt ? "alt" : "normal",
        guaranteed: true,
        highTierOnly: random() < highTierProb,
        random,
      })!;
    } else {
      const upgradable = norm.unlocked.find((a) => a.rank !== "SS");
      if (upgradable) {
        chosen = { id: upgradable.id, rank: upgradeSubAffixRank(upgradable.rank, 1) };
      } else {
        chosen = rollSubAffixV5({
          guaranteed: true,
          highTierOnly: random() < highTierProb,
          excludeIds: norm.unlocked.map((a) => a.id),
          random,
        })!;
      }
    }
    const merged = mergeRolledSubAffixV5(bookState.v5Affixes[targetId], chosen, hasTargetAlt);
    bookState.v5Affixes[targetId] = merged.entry;
    entry.accrualAt = now;
    entry.custom = { ...(entry.custom || {}), pausedElapsedMs: 0 };
    result.soundCue = "stamp";
    const affixLabel = SUB_AFFIX_DEFS[chosen.id]?.name || chosen.id;
    result.statusText = `神隐之洞重铸成功：「${getCatalogCard(targetId)?.name || targetId}」获得【${affixLabel} ${chosen.rank}】副词条！`;
    result.rewards.push({ kind: "buff", amount: 1, label: `${affixLabel} ${chosen.rank}` });
    result.meta = { craftedAffix: chosen, targetCardId: targetId };
    result.activeBuffs = evaluateActiveBuffs(bookState, ctx).badges;
    return result;
  }

  if (cardId === "012") {
    // 黄金辞典: 8h -> transfer exactly 1 sub-affix. The source card remains
    // owned; only the selected affix moves to the target card.
    const baseMs = SANCTUARY_BASE_MS["012"];
    if (elapsedForSanctuary(entry, now, effectiveSpeed) < baseMs) {
      throw Object.assign(new Error("黄金辞典蓄力尚未完成。"), { code: "SANCTUARY_NOT_READY", status: 409 });
    }
    const sourceId = String(payload.cardIds?.[0] || "");
    const targetId = String(payload.targetCardId || "");
    const affixId = String(payload.choice || "");
    if (!sourceId || !targetId || sourceId === targetId) {
      throw Object.assign(new Error("请选择一张来源卡牌与一张不同的目标卡牌。"), { code: "INVALID_TARGET", status: 400 });
    }
    const targetCard = getCatalogCard(targetId);
    if (!targetCard || !ownedSet.has(targetId) || !isGameDeckCard(targetCard)) {
      throw Object.assign(new Error("目标卡牌不具备 Book! 副词条槽位。"), { code: "INVALID_TARGET", status: 400 });
    }
    if (sourceId === "012") {
      throw Object.assign(new Error("不能选择「黄金辞典」自身作为来源卡牌。"), { code: "INDESTRUCTIBLE_CARD", status: 409 });
    }
    if (isLockedByRepairShop(bookState, sourceId)) {
      throw Object.assign(new Error("该卡牌正在回收屋修复中，无法作为传承来源。"), { code: "CONSUMABLE_LOCKED_REPAIR", status: 409 });
    }
    const srcAffixes = normalizeCardAffixStateV5(bookState.v5Affixes?.[sourceId], altSet.has(sourceId));
    const pickedAffix = affixId
      ? srcAffixes.unlocked.find((a) => a.id === affixId)
      : srcAffixes.unlocked[0];
    if (!pickedAffix) {
      throw Object.assign(new Error("来源卡牌没有可传承的副词条。"), { code: "NO_SOURCE_AFFIX", status: 409 });
    }
    const normCopies = Math.max(0, Math.floor(Number(ctx.collection?.[`${sourceId}|normal`]) || 0));
    const altCopies = Math.max(0, Math.floor(Number(ctx.collection?.[`${sourceId}|alt`]) || 0));
    if (normCopies + altCopies <= 0 && !ownedSet.has(sourceId)) {
      throw Object.assign(new Error("未持有该来源卡牌。"), { code: "NOT_OWNED", status: 409 });
    }
    if (!bookState.v5Affixes) bookState.v5Affixes = {};
    const transfer = mergeRolledSubAffixV5(bookState.v5Affixes[targetId], pickedAffix, altSet.has(targetId));
    if (transfer.outcome === "kept") {
      throw Object.assign(new Error("目标已持有同种且不低于此阶的副词条。"), { code: "AFFIX_ALREADY_OWNED", status: 409 });
    }
    bookState.v5Affixes[targetId] = transfer.entry;
    const remUnlocked = srcAffixes.unlocked.filter((a) => a.id !== pickedAffix.id);
    const remEquipped = srcAffixes.equipped.filter((id) => id !== pickedAffix.id);
    bookState.v5Affixes[sourceId] = normalizeCardAffixStateV5(
      {
        unlocked: remUnlocked,
        equipped: remEquipped,
      },
      altSet.has(sourceId),
    );
    entry.accrualAt = now;
    entry.custom = { ...(entry.custom || {}), pausedElapsedMs: 0 };
    result.soundCue = "stamp";
    result.statusText = `黄金辞典传承完成：将「${getCatalogCard(sourceId)?.name}」的 ${pickedAffix.rank} 阶副词条移至「${getCatalogCard(targetId)?.name}」，来源卡保留。`;
    result.rewards.push({ kind: "buff", amount: 1, label: "词条传承成功" });
    result.meta = { transferred: pickedAffix, sourceId, targetId, keptSource: true };
    result.activeBuffs = evaluateActiveBuffs(bookState, ctx).badges;
    return result;
  }

  if (cardId === "017") {
    const baseMs = sanctuaryDurationMs("017", effectiveLevel);
    if (elapsedForSanctuary(entry, now, effectiveSpeed) < baseMs) {
      throw Object.assign(new Error("大天使的气息仍在凝聚圣光中（可用 102 兑换券加速）。"), { code: "SANCTUARY_NOT_READY", status: 409 });
    }
    const targetId = String(payload.targetCardId || "");
    const targetCard = getCatalogCard(targetId);
    if (!targetCard || targetId === "017" || !ownedSet.has(targetId) || !isGameDeckCard(targetCard)) {
      throw Object.assign(new Error("请选择另一张持有的普通出战卡进行全幅点化。"), { code: "INVALID_TARGET", status: 400 });
    }
    if (RESERVED_EVENT_CARD_IDS.has(targetId)) {
      throw Object.assign(new Error("事件限定卡的异画升级须通过其专属秘境或奇遇觉醒。"), { code: "RESERVED_EVENT_EXCLUSIVE", status: 409 });
    }
    const angelTargets = getAngelBlessTargets(bookState, ownedSet, altSet);
    const targetAlreadyAlt = altSet.has(targetId) || Boolean(bookState.catalogAltUnlocked?.includes(targetId));
    if (targetAlreadyAlt && !angelTargets.affixOnlyFallback) {
      throw Object.assign(new Error(`「${targetCard.name}」已经拥有全幅异画。`), { code: "ALREADY_ALT", status: 409 });
    }
    const affixOnlyFallback = targetAlreadyAlt && angelTargets.affixOnlyFallback;
    if (!affixOnlyFallback) {
      result.grantedCards.push({ id: targetId, variant: "alt" });
      result.collectionDelta.push({ cardId: targetId, variant: "normal", delta: -1 }, { cardId: targetId, variant: "alt", delta: 1 });
      if (!Array.isArray(bookState.catalogAltUnlocked)) bookState.catalogAltUnlocked = [];
      if (!bookState.catalogAltUnlocked.includes(targetId)) bookState.catalogAltUnlocked.push(targetId);
    }

    // Prefer an affix that can still be unlocked or improved.
    if (!bookState.v5Affixes) bookState.v5Affixes = {};
    const existing = normalizeCardAffixStateV5(bookState.v5Affixes[targetId], true);
    const alreadySS = new Set(existing.unlocked.filter((a) => a.rank === "SS").map((a) => a.id));
    const improvable = SUB_AFFIX_IDS.filter((id) => !alreadySS.has(id));
    const candidates = improvable.length ? improvable : SUB_AFFIX_IDS;
    const grantedAffix: SubAffix = { id: candidates[Math.floor(random() * candidates.length)], rank: "SS" };
    const mergedAffix = mergeRolledSubAffixV5(existing, grantedAffix, true);
    bookState.v5Affixes[targetId] = mergedAffix.entry;
    const affixOutcome = mergedAffix.outcome;

    entry.accrualAt = now;
    entry.custom = { ...(entry.custom || {}), pausedElapsedMs: 0 };
    result.soundCue = "egg";
    result.eventProgressDelta = 40 + subMods.wanderProgress;
    const affixName = SUB_AFFIX_DEFS[grantedAffix.id]?.name || grantedAffix.id;
    if (affixOnlyFallback) {
      result.statusText = affixOutcome !== "kept"
        ? `圣光赐福！全部常规全幅已齐，大天使的气息为「${targetCard.name}」赋予【${affixName} ${grantedAffix.rank}】副词条！`
        : `圣光赐福！「${targetCard.name}」的【${affixName || "副词条"}】已达同阶或满阶，大天使的气息完成本轮祈愿并重新蓄力！`;
      result.rewards.push({
        kind: "buff",
        amount: 1,
        label: affixOutcome !== "kept" ? `${affixName} ${grantedAffix.rank}` : "圣光赐福完成",
      });
      result.meta = {
        blessedAltCardId: null,
        blessedAffixCardId: targetId,
        grantedAffix,
        affixOnlyFallback: true,
        affixOutcome,
      };
    } else {
      result.statusText = `奇迹降临！「${targetCard.name}」被大天使的气息点化为全幅异画，并赋予【${affixName} ${grantedAffix.rank}】副词条！`;
      result.rewards.push({ kind: "pack", amount: 1, label: "点化全幅异画!", cardId: targetId });
      result.rewards.push({ kind: "buff", amount: 1, label: `${affixName} ${grantedAffix.rank}` });
      result.meta = { blessedAltCardId: targetId, grantedAffix };
    }
    result.activeBuffs = evaluateActiveBuffs(bookState, ctx).badges;
    return result;
  }

  if (cardId === "029") {
    // 强制预约券: Lv.1..6 non-S/SS regular cards; Lv.7 unlocks S-rank regular cards too!
    const reservedCardId = entry.custom?.reservedCardId ? String(entry.custom.reservedCardId) : null;
    const arriveAt = Number(entry.custom?.arriveAt) || 0;
    if (action === "claim_reservation" || (reservedCardId && arriveAt <= now)) {
      if (!reservedCardId || arriveAt > now) {
        throw Object.assign(new Error("预约卡牌尚未送达。"), { code: "RESERVATION_PENDING", status: 409 });
      }
      const cat = getCatalogCard(reservedCardId);
      result.grantedCards.push({ id: reservedCardId, variant: "normal" });
      result.collectionDelta.push({ cardId: reservedCardId, variant: "normal", delta: 1 });
      entry.custom = { ...(entry.custom || {}), reservedCardId: null, arriveAt: 0, reserveDurationMs: 0 };
      result.soundCue = "stamp";
      result.statusText = `强制预约券签收成功：获得指定卡牌「${cat?.name || reservedCardId}」！`;
      result.rewards.push({ kind: "pack", amount: 1, label: `签收 ${cat?.name || reservedCardId}`, cardId: reservedCardId });
      result.activeBuffs = evaluateActiveBuffs(bookState, ctx).badges;
      return result;
    }
    if (reservedCardId && arriveAt > now) {
      throw Object.assign(new Error("当前已有预约正在派送中，请等待签收后再预约下一张。"), { code: "RESERVATION_PENDING", status: 409 });
    }
    const targetId = String(payload.targetCardId || "");
    const cat = getCatalogCard(targetId);
    const allowS = effectiveLevel >= 7;
    const blockedReserved = cat ? RESERVED_EVENT_CARD_IDS.has(cat.id) && !recordedSet.has(cat.id) : true;
    const blockedRank = !cat || cat.rank === "SS" || (cat.rank === "S" && !allowS);
    if (!cat || cat.type === "gm" || cat.type === "spell" || blockedRank || blockedReserved) {
      throw Object.assign(
        new Error(allowS ? "满级强制预约券可预约任意非 SS 可抽取卡牌。" : "强制预约券只能预约常规 S 级以下卡牌（升至满级可解锁预约 S 级）。"),
        { code: "INVALID_RESERVE_TARGET", status: 400 },
      );
    }
    const rawDuration = reservationDurationByRank(cat.rank);
    const levelSpeedBonus = 1 + resolveCardLevelValue("029", effectiveLevel, 0) / 100;
    const duration = Math.max(MIN_MS, Math.round(rawDuration / Math.max(0.5, effectiveSpeed * levelSpeedBonus)));
    entry.custom = {
      ...(entry.custom || {}),
      reservedCardId: cat.id,
      arriveAt: now + duration,
      reserveDurationMs: duration,
    };
    result.soundCue = "stamp";
    result.statusText = `已盖章预约「${cat.name}」（${cat.rank} 级），预计 ${Math.ceil(duration / MIN_MS)} 分钟后必达！`;
    result.rewards.push({ kind: "buff", amount: 1, label: `预约 ${cat.name}` });
    result.activeBuffs = evaluateActiveBuffs(bookState, ctx).badges;
    return result;
  }

  if (cardId === "031") {
    // 给死者的往返明信片: mail 1 duplicate card (NEVER 022!) -> postcardGrantForLevel EXP!
    const baseMs = SANCTUARY_BASE_MS["031"];
    if (elapsedForSanctuary(entry, now, effectiveSpeed) < baseMs) {
      throw Object.assign(new Error("往返明信片邮路仍在准备中。"), { code: "SANCTUARY_NOT_READY", status: 409 });
    }
    const mailCardId = String(payload.cardIds?.[0] || "");
    if (!mailCardId || INDESTRUCTIBLE_CARD_IDS.has(mailCardId) || isLockedByRepairShop(bookState, mailCardId)) {
      throw Object.assign(new Error("请选择一张可寄出的多余重复卡（不可寄出脱拉A梦或修复中耗材）。"), { code: "INVALID_MAIL_CARD", status: 400 });
    }
    const copies = Math.floor(Number(ctx.collection?.[`${mailCardId}|normal`]) || 0);
    if (copies < 2) {
      throw Object.assign(new Error("仅可寄出持有至少 2 张的重复卡牌，避免误清空收藏。"), { code: "NEED_DUPLICATE", status: 409 });
    }
    const mailRank = getCatalogCard(mailCardId)?.rank || "D";
    const rankBonus = mailRank === "SS" ? 6 : mailRank === "S" ? 4 : mailRank === "A" ? 2 : 0;
    const grant = postcardGrantForLevel(effectiveLevel);
    const requestedTargetId = String(payload.targetCardId || "").trim();
    const recipientCard = requestedTargetId ? getCatalogCard(requestedTargetId) : null;
    if (
      requestedTargetId &&
      (!ownedSet.has(requestedTargetId) || !isGameDeckCard(recipientCard) || !getCardGrowthSpec(requestedTargetId))
    ) {
      throw Object.assign(new Error("请选择一张已持有且有成长阶梯的卡牌接收回函经验。"), {
        code: "INVALID_EXP_TARGET",
        status: 400,
      });
    }
    const recipient = requestedTargetId || cardId;
    const recipientProgress = cardLevelOf(bookState, recipient);
    const recipientSpec = getCardGrowthSpec(recipient);
    if (!recipientSpec || recipientProgress.maxed || recipientProgress.nextExp === null) {
      throw Object.assign(new Error("这张卡已满级，请选择另一张卡接收回函经验。"), {
        code: "INVALID_EXP_TARGET",
        status: 409,
      });
    }
    const rolledBase = grant.base + (grant.bonusChance > 0 && random() < grant.bonusChance ? grant.bonusAmount : 0);
    const gain = Math.max(1, Math.round((rolledBase + rankBonus) * effMult * procMult));
    const remainingExp = Math.max(0, recipientSpec.maxExp - recipientProgress.exp);
    const appliedGain = Math.min(gain, remainingExp);
    if (appliedGain <= 0) {
      throw Object.assign(new Error("这张卡已满级，请选择另一张卡接收回函经验。"), {
        code: "INVALID_EXP_TARGET",
        status: 409,
      });
    }
    result.collectionDelta.push({ cardId: mailCardId, variant: "normal", delta: -1 });
    result.expAwards.push(addCopies(bookState, recipient, appliedGain, undefined, MASTER_EGG_SET.has(recipient), {
      now,
      beforeBuffs: buffEval,
      context: ctx,
      ownedCardIds: ownedSet,
      altCardIds: altSet,
    }));
    entry.accrualAt = now;
    entry.custom = { ...(entry.custom || {}), pausedElapsedMs: 0 };
    result.soundCue = "stamp";
    result.statusText = `寄出「${getCatalogCard(mailCardId)?.name}」收到回函，「${getCatalogCard(recipient)?.name}」经验 +${appliedGain}！`;
    result.rewards.push({ kind: "exp", amount: appliedGain, label: `回函经验 +${appliedGain}` });
    result.activeBuffs = evaluateActiveBuffs(bookState, ctx).badges;
    return result;
  }

  if (cardId === "036") {
    // 回收屋: Lv.1..7 repair speed +0%..+60%; Lv.7 peek has ZERO penalty!
    const repairTargetId = entry.custom?.repairTargetId ? String(entry.custom.repairTargetId) : null;
    const repairUntil = Number(entry.custom?.repairUntil) || 0;

    if (action === "repair_peek" && repairTargetId && repairUntil > now) {
      if (effectiveLevel >= 7) {
        const remainMin = Math.max(1, Math.ceil((repairUntil - now) / MIN_MS));
        result.soundCue = "dial";
        result.eventProgressDelta = 0;
        result.statusText = `满级回收屋无惧偷看：「${CONSUMABLE_SPECS[repairTargetId]?.name || repairTargetId}」修复顺利进行中，约还需 ${remainMin} 分钟。`;
        result.activeBuffs = evaluateActiveBuffs(bookState, ctx).badges;
        return result;
      }
      if (bookState.consumables?.[repairTargetId]) {
        bookState.consumables[repairTargetId].lockedByRepair = false;
      }
      entry.custom = { ...(entry.custom || {}), repairTargetId: null, repairUntil: 0, repairDurationMs: 0 };
      result.soundCue = "dial";
      result.eventProgressDelta = 0;
      result.statusText = `忍不住提前推门偷看，回收屋修复作废！「${CONSUMABLE_SPECS[repairTargetId]?.name || repairTargetId}」原样退回。`;
      result.activeBuffs = evaluateActiveBuffs(bookState, ctx).badges;
      return result;
    }

    if (action === "repair_claim" || (repairTargetId && repairUntil <= now)) {
      if (!repairTargetId || repairUntil > now) {
        throw Object.assign(new Error("回收屋仍在闭门修复中，切勿提前偷看！"), { code: "REPAIR_NOT_DONE", status: 409 });
      }
      const stock = ensureConsumableStock(bookState, repairTargetId)!;
      stock.remaining = stock.max;
      stock.lockedByRepair = false;
      entry.custom = { ...(entry.custom || {}), repairTargetId: null, repairUntil: 0, repairDurationMs: 0 };
      result.soundCue = "stamp";
      result.statusText = `回收屋开门验收：「${CONSUMABLE_SPECS[repairTargetId]?.name || repairTargetId}」已完好恢复至 ${stock.max}/${stock.max}！`;
      result.rewards.push({ kind: "buff", amount: stock.max, label: "耗材恢复完成!" });
      result.activeBuffs = evaluateActiveBuffs(bookState, ctx).badges;
      return result;
    }

    if (repairTargetId && repairUntil > now) {
      throw Object.assign(new Error("回收屋仍在闭门修复中，请等待完工或推门中止后再放入新卡。"), {
        code: "REPAIR_IN_PROGRESS",
        status: 409,
      });
    }
    const targetId = String(payload.targetCardId || payload.cardIds?.[0] || "");
    if (!isConsumableCard(targetId) || !ownedSet.has(targetId)) {
      throw Object.assign(new Error("请放入一张已持有且有损耗或已用空的消耗品卡牌。"), { code: "INVALID_REPAIR_TARGET", status: 400 });
    }
    const targetSub = evaluateCardSubAffixMods(bookState.v5Affixes?.[targetId] as never, altSet.has(targetId));
    const stock = ensureConsumableStock(bookState, targetId, { capacityBonus: targetSub.capacityBonus })!;
    if (stock.remaining >= stock.max) {
      throw Object.assign(new Error("该消耗卡当前完好无损，无需恢复。"), { code: "CONSUMABLE_FULL", status: 409 });
    }
    const repairSpeedMult = effectiveSpeed * (1 + resolveCardLevelValue("036", effectiveLevel, 0) / 100);
    const duration = computeRepairDurationMs(targetId, stock.remaining, stock.max, repairSpeedMult);
    const totalMin = Math.max(1, Math.ceil(duration / MIN_MS));
    const etaLabel = totalMin >= 60 ? `${Number((totalMin / 60).toFixed(1))} 小时` : `${totalMin} 分钟`;
    stock.lockedByRepair = true;
    entry.custom = {
      ...(entry.custom || {}),
      repairTargetId: targetId,
      repairUntil: now + duration,
      repairDurationMs: duration,
    };
    result.soundCue = "dial";
    result.statusText = `已将「${CONSUMABLE_SPECS[targetId].name}」锁入回收屋，预计 ${etaLabel} 恢复${effectiveLevel >= 7 ? "（满级查看无惩罚）" : "（中途勿开门）"}！`;
    result.rewards.push({ kind: "buff", amount: 1, label: "闭门恢复中" });
    result.activeBuffs = evaluateActiveBuffs(bookState, ctx).badges;
    return result;
  }

  /* ---------- 4. Burst Windows, Real-Time Clock & Signature Widgets ---------- */
  if (cardId === "004") {
    const spring = computeAltMeterLive(bookState.altMeter, now, effectiveSpeed);
    if (spring.liveVal < spring.max) {
      throw Object.assign(new Error(`温泉异画值积蓄中（${spring.liveVal}/${spring.max}），蓄满即可开启！`), {
        code: "ALT_METER_NOT_READY",
        status: 409,
      });
    }
    const burstPct = Math.round(resolveCardLevelValue("004", effectiveLevel, 80) * effMult);
    const burstFactor = Number((1 + burstPct / 100).toFixed(2));
    bookState.altMeter = { value: 0, max: spring.max, lastAccrualAt: now };
    pushOverlay(bookState, {
      id: "hot-spring-alt-burst",
      cardId: "004",
      kind: "spring_alt_burst",
      label: `温泉异画 +${burstPct}%`,
      detail: `美肌温泉热气升腾：10 分钟内全幅异画概率 +${burstPct}%`,
      accent: "pink",
      expiresAt: now + 10 * MIN_MS,
      value: burstFactor,
    });
    result.soundCue = "bubble";
    result.statusText = `美肌温泉开启！接下来 10 分钟全幅异画概率 +${burstPct}%！`;
    result.rewards.push({ kind: "buff", amount: burstPct, label: `异画 +${burstPct}% (10分)` });
    result.meta = { springAnimation: true, durationMs: 10 * MIN_MS, burstFactor };
    result.activeBuffs = evaluateActiveBuffs(bookState, ctx).badges;
    return result;
  }

  if (cardId === "020") {
    // 心度计: 6+ hours continuous offline reward (any time of day!)
    const sleep = evaluateSleepClockStatus(bookState, now, ctx.localHour, effectiveLevel);
    if (!sleep.eligible) {
      throw Object.assign(new Error(sleep.statusLine), { code: "SLEEP_CLOCK_NOT_READY", status: 409 });
    }
    const coins = Math.round(sleep.coins * coinMult * procMult);
    bookState.sleepClock = {
      lastActionAt: now,
      lastClaimDay: localDateKey(now),
      claimableCoins: 0,
      eligibleDay: null,
    };
    entry.custom = { ...(entry.custom || {}), lastGoldAward: coins };
    result.coinsDelta = coins;
    result.soundCue = "coin";
    result.statusText = `欢迎回来！连续离线满 6 小时，心度计献上 +${coins} 金币${doubleProc ? "（双倍触发！）" : ""}！`;
    result.rewards.push({ kind: "coins", amount: coins, label: `安眠金 +${coins}` });
    applyGoldenHarvestBurst(bookState, result, coins, buffEval);
    result.activeBuffs = evaluateActiveBuffs(bookState, ctx).badges;
    return result;
  }

  if (cardId === "023") {
    // 即兴书: trigger an immediate bonus random island event with level-scaled reward boost!
    const interval = Math.max(1_000, Math.round(manifestItem.cooldownMs / Math.max(0.5, effectiveSpeed)));
    const anchor = Number(entry.accrualAt) || now;
    if (now - anchor < interval) {
      throw Object.assign(new Error("即兴书仍在自动书写下一章故事。"), { code: "WIDGET_ON_COOLDOWN", status: 409 });
    }
    entry.accrualAt = now;
    const rewardPct = Math.round(resolveCardLevelValue("023", effectiveLevel, 10));
    pushTempBuff(bookState, {
      id: "impromptu-book-boost",
      cardId: "023",
      label: `即兴新章 · 奇遇奖励 +${rewardPct}%`,
      detail: `本次岛屿奇遇奖励额外提升 +${rewardPct}%`,
      accent: "violet",
      chargesLeft: 1,
      kind: "event_reward_boost",
      value: rewardPct / 100,
    });
    result.soundCue = "stamp";
    result.eventProgressDelta = journeyGaugeMax(bookState.stats?.eventsDone, buffEval.eventGaugeThresholdMult);
    result.statusText = `翻开即兴书新的一页，立刻触发一场岛屿奇遇（本次奖励 +${rewardPct}%）！`;
    result.rewards.push({ kind: "progress", amount: result.eventProgressDelta, label: `额外奇遇 +${rewardPct}%!` });
    result.meta = { triggerBonusEvent: true, rewardPct };
    result.activeBuffs = evaluateActiveBuffs(bookState, ctx).badges;
    return result;
  }

  if (cardId === "051") {
    // 掌上飞龙: Lv.1..6 refreshes 1 timed card (2 when doubled by 001 or at Lv.7!)
    // Lv.2..7 also advances all other timed cards by +5%..+30%!
    const refreshCount = effectiveLevel >= 7 || effMult >= 1.8 ? 2 : 1;
    const pushPct = Math.max(0, resolveCardLevelValue("051", effectiveLevel, 0)) / 100;
    const prioritized = deck
      .map((cid, index) => ({
        cid,
        index,
        priority: dragonRefreshPriority(cid, bookState, buffEval, altSet, now),
      }))
      .filter((item) => item.priority > 0)
      .sort((a, b) => a.priority - b.priority || a.index - b.index)
      .map((item) => item.cid);
    const pickedTargets: string[] = [];
    const requestedTarget = payload.targetCardId === undefined || payload.targetCardId === null
      ? ""
      : String(payload.targetCardId).trim();
    if (requestedTarget && !prioritized.includes(requestedTarget)) {
      throw Object.assign(new Error("请选择当前出战且仍可刷新的定时卡牌。"), {
        code: "INVALID_REFRESH_TARGET",
        status: 409,
      });
    }
    if (requestedTarget) {
      pickedTargets.push(requestedTarget);
    }
    for (const cid of prioritized) {
      if (pickedTargets.length >= refreshCount) break;
      if (!pickedTargets.includes(cid)) pickedTargets.push(cid);
    }
    let temperedBubbleHorse = false;
    for (const tid of pickedTargets) {
      const tw = ensureWidgetEntry(bookState, tid, now);
      tw.cooldownUntil = 0;
      if (tid === "004") {
        const meter = bookState.altMeter ?? { value: 0, max: 100, lastAccrualAt: now };
        bookState.altMeter = { ...meter, value: Math.min(meter.max, Math.floor(meter.value) + 35), lastAccrualAt: meter.lastAccrualAt || now };
      } else if (tid === "585") {
        temperedBubbleHorse = true;
        tw.custom = {
          ...(tw.custom || {}),
          bubbleSeedColor: "red",
          readySince: now,
          dragonTempered: true,
        };
      } else {
        const stepMs = effectiveShortAccrualIntervalMs(tid, bookState, buffEval, altSet);
        const cm = getWidgetManifest(tid);
        const skipMs =
          tid === "003" || tid === "023"
            ? Math.max(stepMs, cm?.cooldownMs || 0)
            : stepMs;
        if (skipMs > 0) {
          tw.accrualAt = Math.min(Number(tw.accrualAt) || now, now) - skipMs;
        }
      }
    }
    let pushedOtherCard = false;
    if (pushPct > 0) {
      for (const cid of deck) {
        if (cid === "051" || pickedTargets.includes(cid) || PAUSE_PRESERVE_CARD_IDS.has(cid)) continue;
        const tw = bookState.widgets?.[cid];
        if (!tw) continue;
        if ((tw.cooldownUntil || 0) > now) {
          const remain = tw.cooldownUntil! - now;
          tw.cooldownUntil = now + Math.max(0, Math.round(remain * (1 - pushPct)));
          pushedOtherCard = true;
        } else {
          const stepMs = effectiveShortAccrualIntervalMs(cid, bookState, buffEval, altSet);
          if (stepMs > 0 && cid !== "003" && cid !== "023") {
            tw.accrualAt = Math.min(Number(tw.accrualAt) || now, now) - Math.round(stepMs * pushPct);
            pushedOtherCard = true;
          }
        }
      }
    }
    if (pickedTargets.length === 0 && !pushedOtherCard) {
      result.soundCue = "buff";
      result.eventProgressDelta = 0;
      result.statusText = "掌上飞龙巡空振翅，当前暂无可刷新的定时卡片。";
      result.activeBuffs = evaluateActiveBuffs(bookState, ctx).badges;
      return result;
    }
    entry.cooldownUntil = nextCooldown(manifestItem.cooldownMs);
    result.soundCue = "buff";
    const pushNote = pushPct > 0 ? `，并推进其他定时卡牌进度 +${Math.round(pushPct * 100)}%` : "";
    result.statusText = pickedTargets.length === 0
      ? `掌上飞龙巡空振翅，没有可直接刷新的卡片，但已推进其他定时卡牌${pushNote}！`
      : temperedBubbleHorse
        ? `掌上飞龙喷吐龙息，立刻刷新 ${pickedTargets.map((t) => `「${getCatalogCard(t)?.name}」`).join("、")}，并把念泡淬炼成更耐久的红泡${pushNote}！`
        : `掌上飞龙喷吐龙息，立刻刷新 ${pickedTargets.map((t) => `「${getCatalogCard(t)?.name}」`).join("、")} 冷却${pushNote}！`;
    result.rewards.push({
      kind: "buff",
      amount: pickedTargets.length || 1,
      label: temperedBubbleHorse ? "刷新 + 淬成红泡" : `刷新 ${pickedTargets.length || 1} 张卡`,
    });
    result.activeBuffs = evaluateActiveBuffs(bookState, ctx).badges;
    return result;
  }

  if (cardId === "035") {
    // 变色龙猫: choose passive mimic target (workbench/consumable cards cannot be copied)
    const target = String(payload.targetCardId || "");
    if (!target || target === "035" || !deck.includes(target)) {
      throw Object.assign(new Error("请选择 Book! 中另一张出战被动卡作为拟态目标。"), { code: "INVALID_MIMIC_TARGET", status: 400 });
    }
    if (!isChameleonMimicableCard(target)) {
      throw Object.assign(new Error("变色龙猫只能复制被动/光环类卡牌，不能复制工作台卡牌。"), { code: "INVALID_MIMIC_TARGET", status: 400 });
    }
    // A mimic switch changes the value of every affected producer without
    // changing the producer's own widget entry.  Freeze the old layout first
    // so the next preview/claim cannot re-price historical progress.
    checkpointChargeAccruals(bookState, { now, buffs: buffEval, ownedCardIds: ownedSet, altCardIds: altSet });
    entry.targetCardId = target;
    resumeStagedProduction(bookState, evaluateActiveBuffs(bookState, ctx), now, altSet);
    result.soundCue = "dial";
    result.eventProgressDelta = 0;
    result.statusText = `变色龙猫已拟态「${getCatalogCard(target)?.name || target}」主词条！`;
    result.activeBuffs = evaluateActiveBuffs(bookState, ctx).badges;
    return result;
  }

  if (cardId === "014") {
    // 断缘之剪: a two-hour charge consumes one owned duplicate copy and gives
    // the same card up to 2 EXP. The card kind stays in the draw pool; this is
    // a duplicate-to-growth action, not a permanent pool ban.
    const targetId = String(payload.targetCardId || "");
    const targetCard = targetId ? getCatalogCard(targetId) : null;
    const normalCopies = Math.max(0, Math.floor(Number(ctx.collection?.[`${targetId}|normal`]) || 0));
    const altCopies = Math.max(0, Math.floor(Number(ctx.collection?.[`${targetId}|alt`]) || 0));
    if (
      !targetId ||
      !targetCard ||
      !isGameDeckCard(targetCard) ||
      RESERVED_EVENT_CARD_IDS.has(targetId) ||
      !ownedSet.has(targetId) ||
      normalCopies + altCopies < 2 ||
      isLockedByRepairShop(bookState, targetId)
    ) {
      throw Object.assign(new Error("请选择一张拥有至少 2 张、尚未满级且未锁定的重复卡牌。"), { code: "INVALID_SEVER_TARGET", status: 400 });
    }
    const targetProgress = cardLevelOf(bookState, targetId);
    const targetSpec = getCardGrowthSpec(targetId);
    if (!targetSpec || targetProgress.maxed) {
      throw Object.assign(new Error("这张卡已满级，不消耗重复卡，请选择尚未满级的卡牌。"), { code: "INVALID_EXP_TARGET", status: 409 });
    }
    const consumedVariant = normalCopies > 0 ? "normal" : "alt";
    result.collectionDelta.push({ cardId: targetId, variant: consumedVariant, delta: -1 });
    entry.cooldownUntil = nextCooldown(manifestItem.cooldownMs);
    const award = addCopies(bookState, targetId, 2, undefined, undefined, {
      now, beforeBuffs: buffEval, context: ctx, ownedCardIds: ownedSet, altCardIds: altSet,
    });
    result.expAwards.push(award);
    const name = targetCard.name || targetId;
    result.rewards.push({ kind: "exp", amount: award.amount, label: `${name} 经验 +${award.amount}` });
    result.statusText = `剪掉了「${name}」的一张重复卡，经验 +${award.amount}。`;
    result.meta = { targetCardId: targetId, consumedVariant, expGain: award.amount };
    result.soundCue = "shears";
    result.eventProgressDelta = 0;
    result.activeBuffs = evaluateActiveBuffs(bookState, ctx).badges;
    return result;
  }

  if (cardId === "003") {
    // 涌水之壶: shorten active timed card cooldowns by 50%..80% (level-scaled, never replays self)
    const interval = Math.max(1_000, Math.round(manifestItem.cooldownMs / Math.max(0.5, effectiveSpeed)));
    if (now - (Number(entry.accrualAt) || now) < interval) {
      throw Object.assign(new Error("涌水之壶尚未蓄满 1440L。"), { code: "WIDGET_ON_COOLDOWN", status: 409 });
    }
    const shavePct = Math.min(90, resolveCardLevelValue("003", effectiveLevel, 50));
    const shaveRatio = shavePct / 100;
    const shortAccrualSet = new Set(["022", "046", "009", "069", "078", "093", "673", "006", "008", "023", "059", "004"]);
    const eligibleTargets = deck.filter((cid) => canWaterJarAdvanceTarget(cid, bookState, buffEval, altSet, now));
    if (eligibleTargets.length === 0) {
      result.soundCue = "bubble";
      result.eventProgressDelta = 0;
      result.statusText = "当前没有可加速的已出战定时卡牌，清泉保留（长耗时卡牌不受影响）。";
      result.activeBuffs = evaluateActiveBuffs(bookState, ctx).badges;
      return result;
    }
    let affected = 0;
    for (const cid of eligibleTargets) {
      if (cid === "003" || PAUSE_PRESERVE_CARD_IDS.has(cid)) continue;
      const w = ensureWidgetEntry(bookState, cid, now);
      let touched = false;
      if ((w.cooldownUntil || 0) > now) {
        w.cooldownUntil = now + Math.round((w.cooldownUntil! - now) * (1 - shaveRatio));
        touched = true;
      }
      if (cid === "004") {
        const meter = bookState.altMeter ?? { value: 0, max: 100, lastAccrualAt: now };
        if (meter.value < meter.max) {
          bookState.altMeter = { ...meter, value: Math.min(meter.max, Math.floor(meter.value) + Math.round(40 * shaveRatio)), lastAccrualAt: meter.lastAccrualAt || now };
          touched = true;
        }
      } else if (shortAccrualSet.has(cid)) {
        const targetInterval = effectiveShortAccrualIntervalMs(cid, bookState, buffEval, altSet);
        if (targetInterval > 0) {
          if (cid === "023") {
            const anchor = Math.min(Number(w.accrualAt) || now, now);
            const remaining = Math.max(0, targetInterval - Math.max(0, now - anchor));
            if (remaining > 0) {
              const shaved = Math.min(Math.max(0, remaining - 1), Math.round(remaining * shaveRatio));
              w.accrualAt = anchor - shaved;
              touched = true;
            }
          } else if (cid !== "008" || Math.floor(Number(w.custom?.fishCount) || 0) > 0) {
            w.accrualAt = Math.min(Number(w.accrualAt) || now, now) - Math.round(targetInterval * shaveRatio);
            touched = true;
          }
        }
      }
      if (touched) affected += 1;
    }
    entry.accrualAt = now;
    result.soundCue = "bubble";
    result.statusText =
      affected > 0
        ? `倾倒 1440L 清泉，全场 ${affected} 张定时卡牌冷却缩短 ${shavePct}%！`
        : "倾倒 1440L 清泉，当前暂无可加速的定时卡牌（长耗时卡牌不受影响）。";
    result.rewards.push({ kind: "buff", amount: affected || 1, label: `冷却缩短 ${shavePct}%!` });
    result.activeBuffs = evaluateActiveBuffs(bookState, ctx).badges;
    return result;
  }

  if (cardId === "054") {
    const powder = Math.floor(Number(entry.custom?.powder) || 0);
    if (powder < 16) {
      throw Object.assign(new Error(`鳞粉不足（${powder}/16），购包即可积蓄。`), { code: "NOT_ENOUGH_POWDER", status: 409 });
    }
    entry.custom = { ...(entry.custom || {}), powder: powder - 16 };
    const isMaxPity = effectiveLevel >= 7;
    pushTempBuff(bookState, {
      id: "butterfly-guaranteed-s",
      cardId: "054",
      label: isMaxPity ? "凤蝶鳞粉 · 下包必 S+ 词条" : "凤蝶鳞粉 · 下包必出词条",
      detail: isMaxPity ? "下一包必定觉醒 1 条 S 或 SS 级副词条" : "下一包必定觉醒 1 条副词条（满级必出 S+）",
      accent: "pink",
      chargesLeft: 1,
      kind: isMaxPity ? "guaranteed_high_subaffix" : "guaranteed_subaffix",
    });
    result.soundCue = "buff";
    result.statusText = isMaxPity
      ? "挥撒千年凤蝶鳞粉：下一包必定出现 S / SS 级副词条！"
      : "挥撒千年凤蝶鳞粉：下一包必定出现副词条！";
    result.rewards.push({ kind: "buff", amount: 1, label: isMaxPity ? "下包必 S+ 词条" : "下包必出词条" });
    result.activeBuffs = evaluateActiveBuffs(bookState, ctx).badges;
    return result;
  }

  if (cardId === "027") {
    const stamps = Math.floor(Number(entry.custom?.stamps) || 0);
    if (stamps < 16) {
      throw Object.assign(new Error(`集章不足（${stamps}/16），买包会自动盖章。`), { code: "NOT_ENOUGH_STAMPS", status: 409 });
    }
    entry.custom = { ...(entry.custom || {}), stamps: stamps - 16 };
    pushTempBuff(bookState, {
      id: "ticket-60-off",
      cardId: "027",
      label: "回数券 · 下包 6 折",
      detail: "下一次购买卡包享 6 折特权",
      accent: "leaf",
      chargesLeft: 1,
      kind: "half_price_pack",
      value: 40,
    });
    result.soundCue = "stamp";
    result.statusText = "撕下万用通行回数券：下一次买包直接享受 6 折特惠！";
    result.rewards.push({ kind: "buff", amount: 1, label: "下包 6 折!" });
    result.activeBuffs = evaluateActiveBuffs(bookState, ctx).badges;
    return result;
  }

  if (cardId === "059") {
    const stepMs = 2 * MIN_MS;
    const anchor = Number(entry.accrualAt) || now;
    const elapsed = Math.max(0, now - anchor);
    const baseMin = Math.max(0, Number(entry.custom?.storedMin) || 0);
    const rawMin = baseMin + Math.floor(elapsed / stepMs);
    const storedMin = Math.min(20, rawMin);
    if (storedMin < 5) {
      throw Object.assign(new Error("已存学时不足 5 分钟，请稍后再启动计时器。"), { code: "NOT_ENOUGH_TIME", status: 409 });
    }
    const hitCap = rawMin >= 20;
    entry.custom = { ...(entry.custom || {}), storedMin: 0 };
    entry.accrualAt = hitCap ? now : now - (elapsed % stepMs);
    const schoolRewardPct = Math.round(resolveCardLevelValue("059", effectiveLevel, 35));
    pushOverlay(bookState, {
      id: "language-school-active",
      cardId: "059",
      kind: "language_school_timer",
      label: `外语学时 · 9折 / 奇遇+${schoolRewardPct}%`,
      detail: `${storedMin} 分钟内全店 9 折且岛屿奇遇奖励 +${schoolRewardPct}%`,
      accent: "sky",
      expiresAt: now + storedMin * MIN_MS,
      value: schoolRewardPct,
    });
    result.soundCue = "dial";
    result.statusText = `启动外语计时器（${storedMin} 分钟）：商店 9 折 + 奇遇奖励 +${schoolRewardPct}%！`;
    result.rewards.push({ kind: "buff", amount: storedMin, label: `学时 ${storedMin}分` });
    result.activeBuffs = evaluateActiveBuffs(bookState, ctx).badges;
    return result;
  }

  if (cardId === "091") {
    // Unspoiled hidden easter egg: 091 模型王 ("燃料另购") fueled by 14170 汽油!
    const normGas = Math.max(0, Math.floor(Number(ctx.collection?.["14170|normal"]) || 0));
    const altGas = Math.max(0, Math.floor(Number(ctx.collection?.["14170|alt"]) || 0));
    if (normGas + altGas <= 0 && !ownedSet.has("14170")) {
      throw Object.assign(new Error("模型王目前缺少合适燃料，尚无法发动引擎。"), { code: "MISSING_FUEL", status: 409 });
    }
    if (!Array.isArray(bookState.catalogUnlocked)) bookState.catalogUnlocked = [];
    if (!bookState.catalogUnlocked.includes("14170")) bookState.catalogUnlocked.push("14170");
    if (normGas > 0) result.collectionDelta.push({ cardId: "14170", variant: "normal", delta: -1 });
    else if (altGas > 0) result.collectionDelta.push({ cardId: "14170", variant: "alt", delta: -1 });
    result.eventProgressDelta = 200;
    result.soundCue = "lever";
    result.statusText = "隐藏彩蛋触发！将「14170 汽油」注入「091 模型王」，一比一跑车引擎轰鸣，旅途进度直冲 +200！";
    result.rewards.push({ kind: "progress", amount: 200, label: "彩蛋飙车 +200 旅途!" });
    result.activeBuffs = evaluateActiveBuffs(bookState, ctx).badges;
    return result;
  }

  if (cardId === "102") {
    // 兑换券 hidden easter egg:
    //  - 3 copies without 017 -> grants 017 大天使的气息 (normal)
    //  - 3 copies with 017 normal (no alt yet) -> awakens 017 Full-Art (alt)
    //  - 3 copies with 017 alt (no stereo yet) -> awakens 017 3D Stereo Full-Art (stereo)
    //  - 1 copy with 017 (or once stereo is owned) -> accelerates 017 sanctuary +50%!
    const normCopies = Math.max(0, Math.floor(Number(ctx.collection?.["102|normal"]) || 0));
    const altCopies = Math.max(0, Math.floor(Number(ctx.collection?.["102|alt"]) || 0));
    const copies = normCopies + altCopies;
    const spendCopies = (need: number) => {
      const useNorm = Math.min(normCopies, need);
      const useAlt = Math.min(altCopies, need - useNorm);
      if (useNorm > 0) result.collectionDelta.push({ cardId: "102", variant: "normal", delta: -useNorm });
      if (useAlt > 0) result.collectionDelta.push({ cardId: "102", variant: "alt", delta: -useAlt });
      if (copies - need <= 0) purgeCardFromAllPresets(bookState, "102");
    };
    const hasCopy = ownedSet.has("017");
    const upgrade = copies >= 3 ? angelVoucherUpgrade(bookState, ctx, hasCopy) : null;

    if (!hasCopy && !upgrade) {
      if (copies < 3) {
        throw Object.assign(
          new Error(`单张兑换券的微光尚显微弱，多积攒几张再试或许能引来天使的气息…（当前 ${copies} 张）`),
          { code: "NEED_3_VOUCHERS", status: 409 },
        );
      }
      spendCopies(3);
      if (!Array.isArray(bookState.catalogUnlocked)) bookState.catalogUnlocked = [];
      if (!bookState.catalogUnlocked.includes("017")) bookState.catalogUnlocked.push("017");
      result.grantedCards.push({ id: "017", variant: "normal" });
      result.collectionDelta.push({ cardId: "017", variant: "normal", delta: 1 });
      result.soundCue = "egg";
      result.statusText = "数张兑换券在掌心共鸣化光，竟引来了传说中的「017 大天使的气息」！";
      result.rewards.push({ kind: "pack", amount: 1, label: "引来大天使的气息!", cardId: "017" });
    } else if (upgrade === "alt") {
      spendCopies(3);
      if (!Array.isArray(bookState.catalogUnlocked)) bookState.catalogUnlocked = [];
      if (!bookState.catalogUnlocked.includes("017")) bookState.catalogUnlocked.push("017");
      if (!Array.isArray(bookState.catalogAltUnlocked)) bookState.catalogAltUnlocked = [];
      if (!bookState.catalogAltUnlocked.includes("017")) bookState.catalogAltUnlocked.push("017");
      result.grantedCards.push({ id: "017", variant: "alt" });
      result.collectionDelta.push({ cardId: "017", variant: "alt", delta: 1 });
      result.soundCue = "egg";
      result.statusText = "翡翠微光交汇升腾，数张兑换券竟将「017 大天使的气息」蜕变为全幅异画！";
      result.rewards.push({ kind: "pack", amount: 1, label: "大天使 · 全幅异画!", cardId: "017" });
    } else if (upgrade === "stereo") {
      spendCopies(3);
      if (!Array.isArray(bookState.catalogUnlocked)) bookState.catalogUnlocked = [];
      if (!bookState.catalogUnlocked.includes("017")) bookState.catalogUnlocked.push("017");
      if (!Array.isArray(bookState.catalogAltUnlocked)) bookState.catalogAltUnlocked = [];
      if (!bookState.catalogAltUnlocked.includes("017")) bookState.catalogAltUnlocked.push("017");
      if (!Array.isArray(bookState.catalogStereoUnlocked)) bookState.catalogStereoUnlocked = [];
      if (!bookState.catalogStereoUnlocked.includes("017")) bookState.catalogStereoUnlocked.push("017");
      result.grantedCards.push({ id: "017", variant: "alt" });
      result.collectionDelta.push({ cardId: "017", variant: "alt", delta: 1 });
      result.soundCue = "egg";
      result.statusText = "云海圣光倾泻而下，数张兑换券共鸣具现出至高「017 大天使的气息 · 立体全幅」！";
      result.rewards.push({ kind: "pack", amount: 1, label: "大天使 · 立体全幅!", cardId: "017" });
    } else {
      if (copies < 1) throw Object.assign(new Error("没有可用的兑换券。"), { code: "NOT_OWNED", status: 409 });
      const w017 = ensureWidgetEntry(bookState, "017", now);
      const slot017 = buffEval.pipeline.byCardId.get("017");
      const speed017 = slot017?.active
        ? productionSpeed(slot017.localSpeedMult ?? 1, buffEval.widgetSpeedMult, false)
        : 0;
      const curElapsed017 = elapsedForSanctuary(w017, now, speed017);
      const angelAffixFallback = getAngelBlessTargets(bookState, ownedSet, altSet).affixOnlyFallback;
      const fullErrorMsg = angelAffixFallback
        ? "「大天使的气息」已蓄满，请先前往大天使赐福副词条后再使用兑换券加速。"
        : "「大天使的气息」已蓄满，请先点化卡牌后再使用兑换券加速。";
      const baseMs = sanctuaryDurationMs("017", slot017?.active ? slot017.effectiveLevel : cardLevelOf(bookState, "017").level);
      if (curElapsed017 >= baseMs) {
        throw Object.assign(new Error(fullErrorMsg), {
          code: "SANCTUARY_ALREADY_READY",
          status: 409,
        });
      }
      const boostPct = Math.round(resolveCardLevelValue("102", effectiveLevel, 50));
      const nominalBoostMs = Math.round((baseMs * boostPct) / 100);
      const remainingMs = Math.max(0, baseMs - curElapsed017);
      const boostMs = Math.min(remainingMs, nominalBoostMs);
      if (boostMs <= 0) {
        throw Object.assign(new Error(fullErrorMsg), {
          code: "SANCTUARY_ALREADY_READY",
          status: 409,
        });
      }
      const actualBoostPct = Number(((boostMs / baseMs) * 100).toFixed(1));
      w017.custom = {
        ...(w017.custom || {}),
        pausedElapsedMs: Math.min(baseMs, (Number(w017.custom?.pausedElapsedMs) || 0) + boostMs),
        ...(!slot017?.active ? { isPaused: true } : {}),
      };
      spendCopies(1);
      result.soundCue = "egg";
      result.statusText = boostMs < nominalBoostMs
        ? `消耗 1 张兑换券，一次推进大天使的气息 +${actualBoostPct}%（刚好填满本次剩余蓄力）！`
        : `消耗 1 张兑换券，一次推进大天使的气息 +${actualBoostPct}%！`;
      result.rewards.push({ kind: "buff", amount: actualBoostPct, label: `大天使 +${actualBoostPct}%` });
      result.meta = {
        ...(result.meta || {}),
        angelBoostMs: boostMs,
        angelBoostPct: actualBoostPct,
        angelRemainingMs: remainingMs,
      };
    }
    result.activeBuffs = evaluateActiveBuffs(bookState, ctx).badges;
    return result;
  }

  if (cardId === "055") {
    const prev = Math.floor(Number(entry.custom?.grudge) || 0);
    if (prev >= 5) {
      throw Object.assign(new Error("复仇商店怨气已满（5/5），下场对决偷牌即可爆发！"), { code: "GRUDGE_FULL", status: 409 });
    }
    const wallet = Math.max(0, Math.floor(Number(ctx.walletCoins) || 0));
    if (wallet < 10) {
      throw Object.assign(new Error("至少需要 10 金币向复仇商店加码怨气。"), { code: "NOT_ENOUGH_COINS", status: 409 });
    }
    const next = Math.min(5, prev + 2);
    const added = next - prev;
    entry.custom = { ...(entry.custom || {}), grudge: next };
    result.coinsDelta = -10;
    result.eventProgressDelta = 0;
    result.soundCue = "coin";
    result.statusText = `向复仇商店支付 10 金币加码，怨气增至 ${entry.custom.grudge}/5！`;
    result.rewards.push({ kind: "buff", amount: added, label: `怨气 ${entry.custom.grudge}/5（+${added}）` });
    result.activeBuffs = evaluateActiveBuffs(bookState, ctx).badges;
    return result;
  }

  if ((cardId === "076" || cardId === "089") && (bookState.economy?.availableCents ?? 100) < 100) {
    result.statusText = "返奖记录已保留，付费买包后可继续领取";
    result.eventProgressDelta = 0;
    return result;
  }

  if (cardId === "076") {
    const roamCoins = Math.floor(Number(entry.custom?.roamCoins) || 0);
    if (roamCoins <= 0 && !pendingReturn(entry)) {
      throw Object.assign(new Error("流浪的红宝石暂无可领金币，挪动格位并触发事件即可爆金！"), { code: "NO_ROAM_COINS", status: 409 });
    }
    const claimSourceMult = entry.custom?.roamCoinsFrozen ? 1 : effMult;
    const gain = pendingReturn(entry) + Math.round(
      roamCoins * Math.max(0, claimSourceMult * buffEval.treasuryCoinMult * procMult),
    );
    entry.custom = { ...(entry.custom || {}), roamCoins: 0, pendingReturn: 0, roamCoinsFrozen: false };
    result.coinsDelta = gain;
    result.eventProgressDelta = 0;
    result.soundCue = "coin";
    result.statusText = `收下流浪红宝石旅途巨款 +${gain} 金币${doubleProc ? "（双倍触发！）" : ""}！`;
    result.rewards.push({ kind: "coins", amount: gain, label: `+${gain} 金币` });
    result.activeBuffs = evaluateActiveBuffs(bookState, ctx).badges;
    return result;
  }

  if (cardId === "096") {
    // 千里眼之蛇: feed duplicate card (NEVER 022!) -> spit out utility spell (Lv.7 / doubled spits 2!)
    const feedId = String(payload.targetCardId || "");
    if (!feedId || INDESTRUCTIBLE_CARD_IDS.has(feedId) || isLockedByRepairShop(bookState, feedId)) {
      throw Object.assign(new Error("请选择一张多余的重复卡牌投喂千里眼之蛇。"), { code: "INVALID_FEED", status: 400 });
    }
    const copies = Math.floor(Number(ctx.collection?.[`${feedId}|normal`]) || 0);
    if (copies < 2) {
      throw Object.assign(new Error("仅可投喂至少持有 2 张的重复卡牌。"), { code: "NEED_DUPLICATE", status: 409 });
    }
    const spitCount = effectiveLevel >= 7 || effMult >= 1.8 ? 2 : 1;
    const highWeightBonus = resolveCardLevelValue("096", effectiveLevel, 0) / 100;
    const highSpellChance = Math.min(0.85, highWeightBonus * 0.7);
    const rareSpells = ["1016", "1039", "1034", "1015", "1008", "1021"];
    const chosenNames: string[] = [];
    result.collectionDelta.push({ cardId: feedId, variant: "normal", delta: -1 });
    for (let k = 0; k < spitCount; k += 1) {
      // The level bonus applies to every spit, including the first one.  At
      // Lv.2–6 the snake still spits one spell, so its disclosed high-rank
      // weight must not be a dead level.
      const useRareSpell = highSpellChance > 0 && random() < highSpellChance;
      const spellId = useRareSpell
        ? rareSpells[Math.floor(random() * rareSpells.length)] ?? "1015"
        : "1015";
      result.grantedCards.push({ id: spellId, variant: "normal" });
      result.collectionDelta.push({ cardId: spellId, variant: "normal", delta: 1 });
      chosenNames.push(getCatalogCard(spellId)?.name || spellId);
    }
    entry.cooldownUntil = nextCooldown(manifestItem.cooldownMs);
    result.soundCue = "buff";
    result.statusText = `千里眼之蛇吞下重复卡，吐出 ${spitCount} 张咒语卡（${chosenNames.join("、")}）${highWeightBonus > 0 ? `，高阶权重 +${Math.round(highWeightBonus * 100)}%` : ""}！`;
    result.rewards.push({ kind: "spell", amount: spitCount, label: `${chosenNames[0]} ×${spitCount}` });
    result.activeBuffs = evaluateActiveBuffs(bookState, ctx).badges;
    return result;
  }

  if (cardId === "098") {
    const silver = Math.floor(Number(entry.custom?.silver) || 0);
    if (silver < 100) {
      throw Object.assign(new Error(`银盆白银不足（${silver}/100）。`), { code: "NOT_ENOUGH_SILVER", status: 409 });
    }
    if (payload.choice === "growth_bottle" || payload.choice === "exp") {
      const target = resolveActiveGrowthTarget(bookState, payload.targetCardId, deck, ownedSet, cardId, true);
      if (!target) {
        throw Object.assign(new Error("请选择一张已持有、正在 Book! 出战且尚未满级的其它成长卡牌。"), {
          code: "INVALID_EXP_TARGET",
          status: 400,
        });
      }
      entry.custom = { ...(entry.custom || {}), silver: silver - 100 };
      const pts = Math.max(1, Math.round(4 * effMult));
      result.expAwards.push(addCopies(bookState, target, pts, undefined, MASTER_EGG_SET.has(target), {
        now,
        beforeBuffs: buffEval,
        context: ctx,
        ownedCardIds: ownedSet,
        altCardIds: altSet,
      }));
      result.statusText = `银犬炼银换得经验瓶，「${getCatalogCard(target)?.name}」经验 +${pts}！`;
      result.rewards.push({ kind: "exp", amount: pts, label: `经验 +${pts}` });
    } else {
      entry.custom = { ...(entry.custom || {}), silver: silver - 100 };
      pushTempBuff(bookState, {
        id: "silver-half-price",
        cardId: "098",
        label: "白银半价券 · 下包 5 折",
        detail: "下一次购包享 5 折半价特惠",
        accent: "sky",
        chargesLeft: 1,
        kind: "half_price_pack",
        value: 50,
      });
      result.statusText = "银犬摇尾炼出纯银印记：下一包直接半价 5 折！";
      result.rewards.push({ kind: "buff", amount: 1, label: "下包半价!" });
    }
    result.soundCue = "coin";
    result.activeBuffs = evaluateActiveBuffs(bookState, ctx).badges;
    return result;
  }

  if (cardId === "072") {
    // 疯狂博士整形机: Lv.1..7 fail rate 20%..0% (Lv.7 = 0% fail, 0% broken!)
    if (entry.custom?.broken) {
      throw Object.assign(new Error("整形机器已损坏！请使用「1034 净化」咒语一键修复。"), { code: "MACHINE_BROKEN", status: 409 });
    }
    const targetId = String(payload.targetCardId || "");
    const targetCard = getCatalogCard(targetId);
    if (!targetId || !ownedSet.has(targetId) || !targetCard || !isGameDeckCard(targetCard)) {
      throw Object.assign(new Error("请选择一张拥有 Book! 词条的卡牌进入整形手术室。"), { code: "INVALID_TARGET", status: 400 });
    }
    const failRate = Math.max(0, resolveCardLevelValue("072", effectiveLevel, 20) / 100);
    const brokenRate = failRate > 0 ? Math.min(0.01, failRate * 0.1) : 0;
    const roll = random();
    entry.cooldownUntil = nextCooldown(manifestItem.cooldownMs);
    if (brokenRate > 0 && roll >= 1 - brokenRate) {
      entry.custom = { ...(entry.custom || {}), broken: true };
      result.soundCue = "dial";
      result.statusText = "轰隆！机器发生故障，需用「1034 净化」修复！";
      result.meta = { outcome: "broken" };
    } else if (failRate > 0 && roll >= 1 - failRate) {
      result.soundCue = "dial";
      result.statusText = "哎呀！手术失手贴上了滑稽纱布，下次再来吧。";
      result.meta = { outcome: "fail" };
    } else {
      const hasTAlt = altSet.has(targetId);
      const rolled = rollSubAffixV5({ variant: hasTAlt ? "alt" : "normal", guaranteed: true, random })!;
      if (!bookState.v5Affixes) bookState.v5Affixes = {};
      bookState.v5Affixes[targetId] = mergeRolledSubAffixV5(bookState.v5Affixes[targetId], rolled, hasTAlt).entry;
      result.soundCue = "stamp";
      result.statusText = `整形大成功！「${getCatalogCard(targetId)?.name}」觉醒 ${rolled.rank} 阶副词条！`;
      result.rewards.push({ kind: "buff", amount: 1, label: `${rolled.rank} 阶新词条` });
      result.meta = { outcome: "success", rolled };
    }
    result.activeBuffs = evaluateActiveBuffs(bookState, ctx).badges;
    return result;
  }

  if (cardId === "015") {
    // 任性魔神: one card wish every two hours. The wish resolves an ordinary
    // catalogue card and replays an owned regular card once the catalogue is
    // complete. Full-Art ownership never becomes a wish tier. Legacy
    // `choice` values are ignored so every entry point shares this rule.
    const plan = resolveGenieCardWishPlan(bookState, ownedSet, altSet);
    if (plan.tier === "exhausted" || plan.pool.length === 0) {
      throw Object.assign(
        new Error("任性魔神暂时没有可许愿的合资格卡牌。"),
        { code: "GENIE_NO_UNOWNED_CARD", status: 409 },
      );
    }
    entry.cooldownUntil = nextCooldown(manifestItem.cooldownMs);
    const picked = plan.pool[Math.floor(random() * plan.pool.length)];
    if (!Array.isArray(bookState.catalogUnlocked)) bookState.catalogUnlocked = [];
    if (!bookState.catalogUnlocked.includes(picked.id)) bookState.catalogUnlocked.push(picked.id);
    result.grantedCards.push({ id: picked.id, variant: "normal" });
    result.collectionDelta.push({ cardId: picked.id, variant: "normal", delta: 1 });
    const duplicate = plan.tier === "duplicate";
    result.statusText = duplicate
      ? `任性魔神补来一张重复卡「${picked.name}」！`
      : `任性魔神补来一张你可能需要的卡「${picked.name}」！`;
    result.rewards.push({ kind: picked.type === "spell" ? "spell" : "pack", amount: 1, label: picked.name, cardId: picked.id });
    result.meta = { genieWishTier: plan.tier, grantedCardId: picked.id, variant: "normal", duplicate };
    result.soundCue = "egg";
    result.activeBuffs = evaluateActiveBuffs(bookState, ctx).badges;
    return result;
  }

  if (cardId === "060") {
    // 失物速递: player chooses parcel type (card / spell / coins); coins uncapped & level-scaled
    entry.cooldownUntil = nextCooldown(manifestItem.cooldownMs);
    const choice = String(payload.choice || "card");
    const missingLow = CARD_CATALOG.filter(
      (c) => (c.type === "slot" || c.type === "item") && !recordedSet.has(c.id) && ["H", "G", "F", "E", "D", "C", "B"].includes(c.rank) && !RESERVED_EVENT_CARD_IDS.has(c.id),
    );
    const travelSpells = CARD_CATALOG.filter((c) => ["1039", "1016", "1009"].includes(c.id));
    const spellPool = CARD_CATALOG.filter(
      (c) => c.type === "spell" && (["H", "G", "F", "E", "D", "C"].includes(c.rank) || ["1039", "1016", "1009"].includes(c.id)),
    );
    if (choice === "spell" && spellPool.length > 0) {
      const missingReserved = Array.from(RESERVED_EVENT_CARD_IDS).some((rid) => !recordedSet.has(rid));
      const useTravel = travelSpells.length > 0 && random() < (missingReserved ? 0.45 : 0.3);
      const pickFrom = useTravel ? travelSpells : spellPool;
      const sp = pickFrom[Math.floor(random() * pickFrom.length)];
      result.grantedCards.push({ id: sp.id, variant: "normal" });
      result.collectionDelta.push({ cardId: sp.id, variant: "normal", delta: 1 });
      result.statusText = `失物速递签收咒语包裹：拾回「${sp.name}」！`;
      result.rewards.push({ kind: "spell", amount: 1, label: sp.name, cardId: sp.id });
    } else if (choice === "coins" || missingLow.length === 0 || (choice !== "card" && random() >= 0.7)) {
      const baseCoins = Math.round(resolveCardLevelValue("060", effectiveLevel, 24) * coinMult);
      const coins = baseCoins * procMult;
      result.coinsDelta = coins;
      result.statusText = `失物速递签收失物钱袋，拆出 +${coins} 金币${doubleProc ? "（双倍触发！）" : ""}！`;
      result.rewards.push({ kind: "coins", amount: coins, label: `+${coins} 金币` });
      applyGoldenHarvestBurst(bookState, result, coins, buffEval);
    } else {
      const found = missingLow[Math.floor(random() * missingLow.length)];
      result.grantedCards.push({ id: found.id, variant: "normal" });
      result.collectionDelta.push({ cardId: found.id, variant: "normal", delta: 1 });
      result.statusText = `失物速递签收成功：找回遗失的未收录卡「${found.name}」！`;
      result.rewards.push({ kind: "pack", amount: 1, label: found.name, cardId: found.id });
    }
    result.soundCue = "stamp";
    result.activeBuffs = evaluateActiveBuffs(bookState, ctx).badges;
    return result;
  }

  if (cardId === "061") {
    const wallet = Math.max(0, Math.floor(Number(ctx.walletCoins) || 0));
    if (wallet < 10) {
      throw Object.assign(new Error("投币式体检需要投入 10 金币。"), { code: "NOT_ENOUGH_COINS", status: 409 });
    }
    entry.cooldownUntil = nextCooldown(manifestItem.cooldownMs);
    result.coinsDelta = -10;
    const rewardMult = resolveCardLevelValue("061", effectiveLevel, 1);
    if (random() < 0.25) {
      const potions = ["032", "064", "066", "067", "068", "070", "071"];
      const prizeId = potions[Math.floor(random() * potions.length)];
      result.grantedCards.push({ id: prizeId, variant: "normal" });
      result.collectionDelta.push({ cardId: prizeId, variant: "normal", delta: 1 });
      result.statusText = `体检「发现异常」前往诊所调理，反获赠「${getCatalogCard(prizeId)?.name}」！`;
      result.rewards.push({ kind: "pack", amount: 1, label: getCatalogCard(prizeId)?.name || "药水", cardId: prizeId });
    } else {
      const bonus = Math.round(16 * rewardMult * effMult * procMult);
      result.coinsDelta += bonus;
      result.eventProgressDelta = Math.round(20 * rewardMult) + subMods.wanderProgress;
      result.statusText = `体检结果「无异常」！返还健康红利 +${bonus} 金币${doubleProc ? "（双倍触发！）" : ""}并推进旅途！`;
      result.rewards.push({ kind: "coins", amount: bonus, label: `健康红利 +${bonus}` });
    }
    result.soundCue = "lever";
    result.activeBuffs = evaluateActiveBuffs(bookState, ctx).badges;
    return result;
  }

  if (cardId === "063") {
    const choice = String(payload.choice || "speed");
    const mealMult = resolveCardLevelValue("063", effectiveLevel, 1);
    if (choice === "growth" || choice === "exp") {
      const target = resolveActiveGrowthTarget(bookState, payload.targetCardId, deck, ownedSet, cardId, false);
      if (!target) {
        throw Object.assign(new Error("请选择一张已持有、正在 Book! 出战且尚未满级的成长卡牌。"), {
          code: "INVALID_EXP_TARGET",
          status: 400,
        });
      }
      entry.cooldownUntil = nextCooldown(manifestItem.cooldownMs);
      const pts = Math.max(1, Math.round(2 * mealMult));
      result.expAwards.push(addCopies(bookState, target, pts, undefined, MASTER_EGG_SET.has(target), {
        now,
        beforeBuffs: buffEval,
        context: ctx,
        ownedCardIds: ownedSet,
        altCardIds: altSet,
      }));
      result.statusText = `虚拟餐厅享完大餐，营养剂令「${getCatalogCard(target)?.name}」经验 +${pts}！`;
      result.rewards.push({ kind: "exp", amount: pts, label: `营养经验 +${pts}` });
    } else if (choice === "journey") {
      entry.cooldownUntil = nextCooldown(manifestItem.cooldownMs);
      const prog = Math.round(35 * mealMult);
      result.eventProgressDelta = prog + subMods.wanderProgress;
      result.statusText = `虚拟餐厅享完大餐，探索营养剂推进 +${prog} 旅途进度！`;
      result.rewards.push({ kind: "progress", amount: prog, label: `旅途 +${prog}` });
    } else {
      entry.cooldownUntil = nextCooldown(manifestItem.cooldownMs);
      const speedPct = Math.round(ECONOMY.mealSpeedPct * mealMult);
      const speedVal = speedPct / 100;
      pushTempBuff(bookState, {
        id: "restaurant-speed",
        cardId: "063",
        label: `营养加速 · 产速 +${speedPct}%`,
        detail: `15 分钟内全场卡片产速 +${speedPct}%`,
        accent: "coral",
        expiresAt: now + 15 * MIN_MS,
        kind: "speed_boost",
        value: speedVal,
      });
      result.statusText = `虚拟餐厅享完大餐，15 分钟全场产速 +${speedPct}%！`;
      result.rewards.push({ kind: "buff", amount: speedPct, label: `产速 +${speedPct}%` });
    }
    result.soundCue = "cork";
    result.activeBuffs = evaluateActiveBuffs(bookState, ctx).badges;
    return result;
  }

  if (cardId === "585") {
    const liveBubble = resolveBubbleHorseState(entry, now, true, 1);
    const payout = computeBubbleBalloonPayout({
      bubbleColor: liveBubble.bubbleColor,
      pressure: payload.pressure,
      popped: payload.popped,
    });
    const nextCd = nextCooldown(manifestItem.cooldownMs);
    entry.cooldownUntil = nextCd;
    const nextSeedColor: BubbleBalloonColor = random() < 0.3 ? "red" : "white";
    entry.custom = {
      ...(entry.custom || {}),
      bubbleSeedColor: nextSeedColor,
      readySince: nextCd,
      dragonTempered: false,
    };
    const bubbleMult = resolveCardLevelValue("585", effectiveLevel, 1);
    const coins = Math.round(payout.baseCoins * bubbleMult * coinMult * procMult);
    const colorName = payout.bubbleColor === "red" ? "红念泡" : "白念泡";
    const pct = Math.round(payout.pressure * 100);
    result.coinsDelta = coins;
    result.soundCue = "bubble";
    result.statusText = payout.popped
      ? `啪的一声！${colorName}充念过头炸裂，抢收撒落金币 +${coins}${doubleProc ? "（双倍触发！）" : ""}！`
      : `${payout.tierLabel}（${pct}%）！${colorName}漫天撒落 +${coins} 金币${doubleProc ? "（双倍触发！）" : ""}！`;
    result.rewards.push({
      kind: "coins",
      amount: coins,
      label: payout.popped ? `爆裂抢收 +${coins}` : `撒落金币 +${coins}`,
    });
    result.meta = {
      bubbleColor: payout.bubbleColor,
      pressure: payout.pressure,
      popped: payout.popped,
      nextBubbleSeedColor: nextSeedColor,
    };
    applyGoldenHarvestBurst(bookState, result, coins, buffEval);
    result.activeBuffs = evaluateActiveBuffs(bookState, ctx).badges;
    return result;
  }

  if (cardId === "097") {
    const targetId = String(payload.targetCardId || deck.find((d) => d !== "097" && !PAUSE_PRESERVE_CARD_IDS.has(d) && Boolean(getWidgetManifest(d))) || "");
    const targetCard = targetId ? getCatalogCard(targetId) : null;
    const targetManifest = targetId ? getWidgetManifest(targetId) : null;
    if (
      !targetId ||
      targetId === "097" ||
      PAUSE_PRESERVE_CARD_IDS.has(targetId) ||
      !deck.includes(targetId) ||
      !targetCard ||
      targetCard.type === "gm" ||
      targetCard.type === "spell" ||
      !targetManifest?.isTimedOutput
    ) {
      throw Object.assign(new Error("请选择 Book! 中一张定时卡牌进行立体拍摄。"), { code: "INVALID_CAMERA_TARGET", status: 400 });
    }
    entry.cooldownUntil = nextCooldown(manifestItem.cooldownMs);
    const coins = Math.round(resolveCardLevelValue("097", effectiveLevel, 28) * coinMult * procMult);
    result.coinsDelta = coins;
    result.soundCue = "stamp";
    result.statusText = `3D 相机快门定格「${getCatalogCard(targetId)?.name}」，当场复现 +${coins} 金币收益${doubleProc ? "（双倍触发！）" : ""}！`;
    result.rewards.push({ kind: "coins", amount: coins, label: `复现 +${coins}` });
    applyGoldenHarvestBurst(bookState, result, coins, buffEval);
    result.activeBuffs = evaluateActiveBuffs(bookState, ctx).badges;
    return result;
  }

  if (cardId === "099") {
    // 佣人熊猫: collects ready treasury outputs + warms eggs, with +5%..+35% claim bonus!
    let totalCoins = 0;
    let nonTaxCoins = 0;
    const claimedIds: string[] = [];
    const warmedIds: string[] = [];
    // Awards belong to each real harvest. Summing coins for display must never
    // re-run a burst, award a second voucher, or create a larger photograph.
    for (const cid of deck) {
      const collect = PANDA_SIMPLE_TREASURY_IDS.includes(cid) ||
        ((cid === "006" || cid === "008") && canPandaHarvestStage(cid, bookState, buffEval, now, altSet));
      const warm = !collect && isMasterEggWarmable(bookState, cid, buffEval, now, altSet);
      if (!collect && !warm) continue;
      let sub: WidgetInteractionResult;
      try {
        sub = interactWithWidget(bookState, { cardId: cid, action: cid === "008" ? "pond_harvest" : "primary" }, ctx);
      } catch (error) {
        if (["NO_CHARGES", "WIDGET_ON_COOLDOWN", "NO_TAX_COINS", "NO_TAX", "NOT_READY", "EGG_NOT_READY"].includes(String((error as { code?: string }).code))) continue;
        throw error;
      }
      if (warm) {
        warmedIds.push(cid);
        result.expAwards.push(...sub.expAwards);
        continue;
      }
      if (sub.coinsDelta <= 0 && !Object.values(sub.freePacks).some((cnt) => cnt > 0)) continue;
      totalCoins += sub.coinsDelta;
      if (cid === "089") result.meta = { ...(result.meta || {}), taxClaim: sub.coinsDelta };
      else nonTaxCoins += sub.coinsDelta;
      claimedIds.push(cid);
      result.luckDelta += sub.luckDelta;
      // One interaction earns one base advance. Mature wine upgrades the
      // usual 15 to 25; each qualifying burst keeps its independent +20.
      if (cid === "006") result.eventProgressDelta += MATURE_WINE_PROGRESS - WIDGET_PROGRESS;
      if (sub.burstReward) {
        result.eventProgressDelta += sub.burstReward.eventProgressDelta;
        if (!result.burstReward || sub.burstReward.coins > result.burstReward.coins) result.burstReward = sub.burstReward;
      }
      result.rewards.push(...sub.rewards.filter((r) => r.kind !== "coins"));
      for (const [pid, cnt] of Object.entries(sub.freePacks)) {
        if (cnt > 0) result.freePacks[pid] = (result.freePacks[pid] || 0) + cnt;
      }
    }
    const claimedCount = claimedIds.length;
    const warmedCount = warmedIds.length;
    if (!claimedCount && !warmedCount) {
      throw Object.assign(new Error("暂无可代领的产出或可温养的奇蛋。"), { code: "PANDA_EMPTY", status: 409 });
    }
    entry.cooldownUntil = nextCooldown(manifestItem.cooldownMs);
    const claimBonusPct = resolveCardLevelValue("099", effectiveLevel, 5) / 100;
    const claimBonusCoins = nonTaxCoins > 0 ? Math.round(nonTaxCoins * claimBonusPct) : 0;
    // A tax-only claim is exactly a refund. Splitting a small return over
    // many visits must not create new income, journey progress or a photo.
    const taxOnly = claimedCount === 1 && claimedIds[0] === "089" && !warmedCount;
    if (taxOnly) result.eventProgressDelta = 0;
    const baseTip = taxOnly ? 0 : Math.round(12 * effMult * procMult);
    totalCoins += baseTip + claimBonusCoins;
    result.coinsDelta = totalCoins;
    result.meta = { ...(result.meta || {}), claimedIds, warmedIds, claimBonusCoins, baseTip, doubleProc, vigorDoubled: vigorActive };
    result.soundCue = "coin";
    const summaryParts: string[] = [];
    if (claimedCount > 0 || warmedCount === 0) summaryParts.push(`${claimedCount} 项产出`);
    if (warmedCount > 0) summaryParts.push(`温养 ${warmedCount} 枚奇蛋`);
    const bonusNote = baseTip > 0 ? `（含小费 ${baseTip}${claimBonusCoins > 0 ? `、代领加成 ${claimBonusCoins}` : ""}）` : "";
    result.statusText = `佣人熊猫代领完成（${summaryParts.join("，")}），共计入账 +${totalCoins} 金币${bonusNote}${doubleProc && !taxOnly ? "（小费双倍）" : ""}！`;
    result.rewards.push({ kind: "coins", amount: totalCoins, label: `管家代领 +${totalCoins}` });
    if (warmedCount > 0) {
      result.rewards.push({ kind: "buff", amount: warmedCount, label: `温养奇蛋 ×${warmedCount}` });
    }
    result.activeBuffs = evaluateActiveBuffs(bookState, ctx).badges;
    return result;
  }

  /* ---------- 5. Core Treasury Widgets (022, 046, 006, 008, 009, 056, 069, 078, 089, 093, 673) ---------- */
  if (cardId === "006") {
    const stages = 6;
    const interval = effectiveShortAccrualIntervalMs(cardId, bookState, buffEval, altSet);
    const stock = stagedOutput(cardId, entry, now, interval, stagedUnitRate(cardId, effectiveLevel, coinMult, false));
    const stage = stock.value.units;
    if (stage < 1) throw Object.assign(new Error("美酒尚未发酵出第一阶。"), { code: "WINE_NOT_READY", status: 409 });
    const coins = Math.round(stock.value.coins * procMult);
    rememberStage(entry, stock.value, true);
    entry.charges = 0;
    entry.accrualAt = now - Math.round(stock.value.fraction * interval);
    result.coinsDelta = coins;
    result.soundCue = "cork";
    if (stage >= stages) {
      result.eventProgressDelta = MATURE_WINE_PROGRESS + subMods.wanderProgress;
      result.statusText = `满阶陈酿开坛飘香，拍出 +${coins} 金币${doubleProc ? "（双倍触发！）" : ""}并推进 +25 旅途！`;
      result.rewards.push({ kind: "progress", amount: MATURE_WINE_PROGRESS, label: `满阶旅途 +${MATURE_WINE_PROGRESS}` });
    } else {
      result.statusText = `第 ${stage} 阶美酒开坛飘香，拍出 +${coins} 金币${doubleProc ? "（双倍触发！）" : ""}！`;
    }
    result.rewards.push({ kind: "coins", amount: coins, label: `+${coins} 金币` });
    applyGoldenHarvestBurst(bookState, result, coins, buffEval);
    result.activeBuffs = evaluateActiveBuffs(bookState, ctx).badges;
    return result;
  }

  if (cardId === "008") {
    const fishCount = Math.max(0, Math.floor(Number(entry.custom?.fishCount) || 0));
    if (action === "pond_stock") {
      if (fishCount > 0) {
        throw Object.assign(new Error("鱼塘里已有鱼群，请先捕捞后再投放新鱼苗。"), { code: "POND_ALREADY_STOCKED", status: 409 });
      }
      entry.custom = { ...(entry.custom || {}), fishCount: 2, growthMode: POND_EXPONENTIAL_MODE };
      entry.accrualAt = now;
      result.eventProgressDelta = 0;
      result.soundCue = "bubble";
      result.statusText = "已向不可思议之池投放首批鱼苗（2 尾），静待成倍繁殖！";
      result.rewards.push({ kind: "buff", amount: 2, label: "投放 2 尾鱼苗" });
      result.activeBuffs = evaluateActiveBuffs(bookState, ctx).badges;
      return result;
    }
    if (fishCount === 0) {
      entry.custom = { ...(entry.custom || {}), fishCount: 2, growthMode: POND_EXPONENTIAL_MODE };
      entry.accrualAt = now;
      result.eventProgressDelta = 0;
      result.soundCue = "bubble";
      result.statusText = "已向不可思议之池投放首批鱼苗（2 尾），静待成倍繁殖！";
      result.rewards.push({ kind: "buff", amount: 2, label: "投放 2 尾鱼苗" });
      result.activeBuffs = evaluateActiveBuffs(bookState, ctx).badges;
      return result;
    }
    const hasGalgaida = ownedSet.has("1217");
    const interval = effectiveShortAccrualIntervalMs(cardId, bookState, buffEval, altSet);
    const stock = stagedOutput(cardId, entry, now, interval, stagedUnitRate(cardId, effectiveLevel, coinMult, hasGalgaida));
    const grown = stock.fish;
    if (stock.value.units <= 0) {
      throw Object.assign(new Error("鱼苗尚未繁殖，至少再等待一轮后才能捕捞。"), { code: "POND_EARLY", status: 409 });
    }
    const coins = Math.round(stock.value.coins * procMult);
    result.eventProgressDelta = 15 + subMods.wanderProgress;
    rememberStage(entry, stock.value, true);
    // A claimed legacy batch is settled at its old price; the fresh seed
    // starts the current exponential rule set for the next catch. If a
    // fractional old-layout remainder is still staged, keep that remainder
    // linear until it is settled too.
    const remainderMode = (entry.custom?.stagedValue as { growthMode?: string } | undefined)?.growthMode;
    entry.custom = {
      ...(entry.custom || {}),
      fishCount: ECONOMY.pondSeed,
      growthMode: remainderMode === "linear-v1" ? remainderMode : POND_EXPONENTIAL_MODE,
    };
    entry.accrualAt = now - Math.round(stock.value.fraction * interval);
    result.coinsDelta = coins;
    result.soundCue = "coin";
    result.statusText = `捕捞鱼塘 ${grown} 尾肥鱼（留下 ${ECONOMY.pondSeed} 尾鱼苗）${hasGalgaida ? "（隐藏彩蛋 · 池中游出肥美加路加打！）" : ""}，兑得 +${coins} 金币${doubleProc ? "（双倍触发！）" : ""}并推进旅途！`;
    result.rewards.push({ kind: "coins", amount: coins, label: `+${coins} 金币` });
    applyGoldenHarvestBurst(bookState, result, coins, buffEval);
    result.activeBuffs = evaluateActiveBuffs(bookState, ctx).badges;
    return result;
  }

  if (cardId === "056") {
    // The source already included every production bonus. A print consumes the exposure once.
    const lastBig = Math.max(0, Math.floor(Number(bookState.stats?.lastBigCoinGain) || 0));
    const ratio = resolveCardLevelValue("056", effectiveLevel, 50) / 100;
    if (lastBig <= 0) {
      throw Object.assign(new Error("还没有照片，先收获金币或完成一次冒险。"), { code: "PHOTO_EMPTY", status: 409 });
    }
    const baseCoins = Math.round(lastBig * ratio);
    bookState.stats!.lastBigCoinGain = 0;
    const coins = baseCoins * procMult;
    entry.cooldownUntil = nextCooldown(manifestItem.cooldownMs);
    result.coinsDelta = coins;
    result.soundCue = "coin";
    result.statusText = `回忆照相馆暗房显影，复刻上次高光收入 +${coins} 金币${doubleProc ? "（双倍触发！）" : ""}！`;
    result.rewards.push({ kind: "coins", amount: coins, label: `复刻 +${coins}` });
    result.activeBuffs = evaluateActiveBuffs(bookState, ctx).badges;
    return result;
  }

  if (cardId === "089") {
    const { raw: gain, remainder, deferred, hasSource, hasNewTax } = taxGauntletQuote(entry, effectiveLevel, effMult * procMult);
    if (!hasSource) {
      throw Object.assign(new Error("护手暂无可领退税，买包会自动沉淀。"), { code: "NO_TAX", status: 409 });
    }
    if (gain <= 0) {
      throw Object.assign(new Error("护手退税尚未积到整枚金币，请稍后再领。"), { code: "NO_TAX", status: 409 });
    }
    entry.custom = { ...(entry.custom || {}), taxCoins: 0, taxPaid: 0, taxRemainder: remainder, pendingReturn: deferred };
    result.eventProgressDelta = 0;
    result.coinsDelta = gain;
    result.soundCue = "coin";
    result.statusText = `税务长的护手发放退税 +${gain} 金币${doubleProc && hasNewTax ? "（效果倍率翻倍）" : ""}！`;
    result.rewards.push({ kind: "coins", amount: gain, label: `+${gain} 金币` });
    result.activeBuffs = evaluateActiveBuffs(bookState, ctx).badges;
    return result;
  }

  // Standard charge-accruing treasury cards (022, 046, 009, 069, 078, 093, 673) — delegated to CardRegistry
  const chargeDef = cardRegistry.getChargeAccrual(cardId);
  if (chargeDef) {
    const { coins } = executeChargeAccrualClaim(chargeDef, {
      now,
      entry,
      maxCharges: treasuryCapacity(cardId, buffEval, entry),
      effectiveSpeed,
      effectiveLevel,
      effectiveMult: effMult,
      procMult,
      doubleProc,
      buffs: {
        widgetSpeedMult: buffEval.widgetSpeedMult,
        treasuryCoinMult: buffEval.treasuryCoinMult,
          treasuryPenalty: buffEval.treasuryPenalty,
        storageCapBonus: buffEval.storageCapBonus,
        catalogCount: buffEval.catalogCount,
        emptyPages: buffEval.pipeline.emptyPages,
        activeSlotCount: buffEval.pipeline.slots.filter((s) => s.active).length,
      },
      ownedSet,
      payload,
      result,
    });
    applyGoldenHarvestBurst(bookState, result, coins, buffEval);
    result.activeBuffs = evaluateActiveBuffs(bookState, ctx).badges;
    return result;
  }

  // Fallback for any unregistered generic charge-accrual widget
  const maxCap = treasuryCapacity(cardId, buffEval, entry);
  const interval = computeAccrualInterval(manifestItem.cooldownMs, effectiveSpeed);
  const snap = computeAccrualSnapshot({
    now,
    anchor: Number(entry.accrualAt) || now,
    baseUnits: Math.max(0, Math.floor(Number(entry.charges) || 0)),
    intervalMs: interval,
    maxUnits: maxCap,
  });
  if (snap.units <= 0) {
    throw Object.assign(new Error("产出仍在积蓄中，请稍候领取。"), { code: "NO_CHARGES", status: 409 });
  }
  const coins = Math.round(snap.units * 18 * coinMult * procMult);
  if (entry.custom) delete entry.custom.offlineCharges;
  entry.charges = 0;
  entry.accrualAt = computePostClaimAnchor({ now, elapsedMs: snap.elapsedMs, intervalMs: interval, hitCap: snap.hitCap });
  result.coinsDelta = coins;
  result.soundCue = "coin";
  result.statusText = `领取「${manifestItem.title}」${snap.units} 份产出，入账 +${coins} 金币${doubleProc ? "（双倍触发！）" : ""}！`;
  result.rewards.push({ kind: "coins", amount: coins, label: `+${coins} 金币` });
  applyGoldenHarvestBurst(bookState, result, coins, buffEval);
  result.activeBuffs = evaluateActiveBuffs(bookState, ctx).badges;
  return result;
}

export function creditTaxGauntlet(
  bookState: WidgetEngineBookState,
  amount: number,
  now = Date.now(),
  ctx: WidgetEngineContext = {},
): number {
  if (amount <= 0) return 0;
  const slot = evaluateActiveBuffs(bookState, { ...ctx, now }).pipeline.byCardId.get("089");
  if (!slot?.active) return 0;
  const entry = ensureWidgetEntry(bookState, "089", now);
  const cap = taxCap(slot.effectiveLevel);
  const prev = Math.floor(Number(entry.custom?.taxCoins) || 0);
  if (prev >= cap) return 0;
  const next = Math.min(cap, prev + Math.max(1, Math.floor(amount)));
  entry.custom = { ...(entry.custom || {}), taxCoins: next };
  return Math.max(0, next - prev);
}

/**
 * Feeds pack-driven desktop widgets & passive pack triggers whenever the player opens a pack.
 */
export function onPackOpenedWidgetsHook(
  bookState: WidgetEngineBookState,
  opts: {
    draws: Array<{ id: string; variant?: string }>;
    ownedBefore: Set<string>;
    activeDeck?: string[];
    chargeCost: number;
    isPaid?: boolean;
    isShopPack?: boolean;
    consumeLovePotion?: boolean;
    packWeight?: number;
    altMeterGain?: number;
    speedMult?: number;
    springSpeedMult?: number;
    pipeline?: BookPipelineResult;
    now?: number;
    random?: () => number;
  },
): { bonusCoins: number; bonusLuck: number; bonusFreePacks: Record<string, number>; notices: string[] } {
  const now = Number.isFinite(Number(opts.now)) ? Number(opts.now) : Date.now();
  const random = typeof opts.random === "function" ? opts.random : Math.random;
  const deck = opts.activeDeck ?? bookState.deck ?? [];
  const isPaid = opts.isPaid !== undefined ? Boolean(opts.isPaid) : opts.chargeCost > 0;
  const packWeight = Number.isFinite(Number(opts.packWeight)) && Number(opts.packWeight) > 0
    ? Math.floor(Number(opts.packWeight))
    : Math.max(1, Math.round(Math.max(10, Number(opts.chargeCost) || 10) / 10));
  const altMeterGain = Number.isFinite(Number(opts.altMeterGain)) && Number(opts.altMeterGain) >= 0
    ? Math.floor(Number(opts.altMeterGain))
    : isPaid
      ? Math.min(100, Math.max(4, Math.round((Number(opts.chargeCost) || 40) * 0.4)))
      : 0;
  let dupCount = 0;
  let newCount = 0;
  let altPulled = 0;
  const seen = new Set(opts.ownedBefore);
  for (const d of opts.draws || []) {
    const cid = String(d.id);
    if (seen.has(cid)) dupCount += 1;
    else newCount += 1;
    seen.add(cid);
    if (d.variant === "alt") altPulled += 1;
  }
  const drawCount = Math.max(1, (opts.draws || []).length);

  let bonusCoins = 0;
  let bonusLuck = 0;
  const bonusFreePacks: Record<string, number> = {};
  const notices: string[] = [];
  const hasPaladin = deck.includes("084");

  // Decrement charge-based overlays (064 love potion, 071 pheromone) ONLY on real shop packs
  if (Array.isArray(bookState.activeOverlays) && opts.isShopPack !== false) {
    for (const ov of bookState.activeOverlays) {
      if (
        (ov.kind === "pheromone_extra_draw" || (ov.kind === "love_potion_wishlist" && opts.consumeLovePotion !== false)) &&
        ov.chargesLeft &&
        ov.chargesLeft > 0
      ) {
        ov.chargesLeft -= 1;
      }
    }
    bookState.activeOverlays = bookState.activeOverlays.filter(
      (o) => (o.chargesLeft === undefined || o.chargesLeft > 0) && (!o.expiresAt || o.expiresAt > now),
    );
  }

  const resolved035Mimic = resolveChameleonMimicTarget(deck, bookState.widgets);

  for (const cardId of deck) {
    const entry = ensureWidgetEntry(bookState, cardId, now);
    const behaviorId = cardId === "035" && resolved035Mimic ? resolved035Mimic : cardId;
    if (cardId === "098" && dupCount > 0 && isPaid && opts.chargeCost > 0) {
      const prev = Math.floor(Number(entry.custom?.silver) || 0);
      const slot098 = opts.pipeline?.byCardId.get("098");
      const lv098 = slot098?.effectiveLevel ?? cardLevelOf(bookState, "098").level;
      const effMult098 = 1 + resolveCardLevelValue("098", lv098, 0) / 100;
      const perDup = Math.max(6, Math.min(100, Math.round((opts.chargeCost / drawCount) * 0.5 * effMult098)));
      entry.custom = { ...(entry.custom || {}), silver: Math.min(200, prev + dupCount * perDup) };
    }
    if (cardId === "054" && isPaid) {
      const prev = Math.floor(Number(entry.custom?.powder) || 0);
      entry.custom = { ...(entry.custom || {}), powder: Math.min(32, prev + packWeight) };
    }
    if (cardId === "027" && isPaid && opts.chargeCost > 0) {
      const prev = Math.floor(Number(entry.custom?.stamps) || 0);
      entry.custom = { ...(entry.custom || {}), stamps: Math.min(48, prev + packWeight) };
    }
    if (cardId === "004" && isPaid && altMeterGain > 0) {
      // 004 美肌温泉: bank elapsed passive accrual BEFORE adding pack-tier gain, preserving sub-point time remainder!
      const speed = Math.max(0.5, Number(opts.springSpeedMult ?? opts.speedMult) || 1);
      const spring = computeAltMeterLive(bookState.altMeter, now, speed);
      const hadAnchor = Number(bookState.altMeter?.lastAccrualAt) > 0;
      const wholePassive = Math.max(0, spring.liveVal - spring.baseVal);
      const nextValue = Math.min(spring.max, spring.baseVal + wholePassive + altMeterGain);
      const nextAnchor =
        nextValue >= spring.max || !hadAnchor
          ? now
          : Math.min(now, spring.anchor + Math.round((wholePassive / spring.ratePerMin) * MIN_MS));
      bookState.altMeter = {
        value: nextValue,
        max: spring.max,
        lastAccrualAt: nextAnchor,
      };
    }
    if (cardId === "089" && isPaid && opts.chargeCost > 0) {
      const paid = Math.max(0, Math.floor(Number(opts.chargeCost) || 0));
      // `taxCoins` is a legacy balance. Keep it intact while the E ledger
      // accumulates paid spend and carries fractional tax between claims.
      const taxPaid = Math.max(0, Number(entry.custom?.taxPaid) || 0) + paid;
      entry.custom = {
        ...(entry.custom || {}),
        taxPaid,
      };
    }
    // 052 珍珠蝗虫 payout is owned by book-engine.js and counts actual paid
    // spend (400 coins per 48, with remainder carry), never pack weight.
    if (behaviorId === "053" && isPaid) {
      const prevPts = Math.floor(Number(entry.custom?.beetlePoints ?? entry.custom?.beetlePacks) || 0);
      const paid = Math.max(0, Math.floor(Number(opts.chargeCost) || 0));
      const nextPts = prevPts + paid;
      const procs = Math.floor(nextPts / ECONOMY.beetleSpend);
      entry.custom = { ...(entry.custom || {}), beetlePoints: nextPts % ECONOMY.beetleSpend };
      if (procs > 0) {
        const creatures = deck.filter((c) => hasCardTag(c, "creature")).length;
        const sourceSlot = opts.pipeline?.byCardId.get(cardId);
        const sourceMult = Math.max(0.25, Number(sourceSlot?.effectiveMult) || 1);
        const sourceLv = sourceSlot?.effectiveLevel ?? cardLevelOf(bookState, behaviorId).level;
        const cap053 = Math.round(resolveCardLevelValue("053", sourceLv, ECONOMY.beetleMax));
        const perProc = Math.min(
          cap053,
          Math.max(ECONOMY.beetleMin, Math.round(creatures * ECONOMY.beetlePerCreature * sourceMult)),
        );
        const g = perProc * procs;
        bonusCoins += g;
        notices.push(
          cardId === "035"
            ? `变色龙猫拟态国王白大甲虫，额外献上 +${g} 林间金币！`
            : `国王白大甲虫费洛蒙吸引群落，献上 +${g} 林间金币！`,
        );
      }
    }
    if (cardId === "055" && newCount === 0) {
      const prev = Math.floor(Number(entry.custom?.grudge) || 0);
      entry.custom = { ...(entry.custom || {}), grudge: Math.min(5, prev + 1) };
    }
    if (behaviorId === "077" && isPaid && altPulled > 0) {
      bonusFreePacks.rare = (bonusFreePacks.rare || 0) + 1;
      notices.push(
        cardId === "035"
          ? "变色龙猫拟态召唤美的绿宝石，额外获赠稀有包券 ×1！"
          : "召唤美的绿宝石共鸣全幅异画，获赠稀有包券 ×1！",
      );
    }
    if (behaviorId === "unnumbered-cursed-statue-of-lady-luck" && isPaid) {
      const slotStat = opts.pipeline?.byCardId.get(cardId);
      const statLv = slotStat?.effectiveLevel ?? cardLevelOf(bookState, behaviorId).level;
      const surgeBase = resolveCardLevelValue("unnumbered-cursed-statue-of-lady-luck", statLv, 25);
      const surgeScale = cardId === "035" && slotStat?.mimicCardId === "unnumbered-cursed-statue-of-lady-luck"
        ? Math.max(0, Number(slotStat.emissionScale) || 1)
        : 1;
      const surge = Math.round(surgeBase * surgeScale);
      if (random() < 0.5) {
        bonusLuck += surge;
        notices.push(
          cardId === "035"
            ? `变色龙猫拟态幸运女神雕像：奇运再涨 +${surge}！`
            : `幸运女神雕像微笑：奇运暴涨 +${surge}！`,
        );
      } else if (!hasPaladin) {
        bonusLuck -= 5;
      }
    }
  }

  return { bonusCoins, bonusLuck, bonusFreePacks, notices };
}
