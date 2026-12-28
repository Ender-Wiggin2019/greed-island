/* ============================================================================
 * GREED ISLAND v2 — Unified 126-Card Book! Workbench, Sanctuary & Buff Engine (v6)
 *
 * Architecture:
 *  - Powered by `evaluateBookPipeline` (strict Left -> Right One-Pass DAG, zero recursion).
 *  - All 126 deckable cards (100 slot + 26 item) have real executable hooks (0 unimplemented!).
 *  - Simplified Eggs (037–045): secret hazy omens before hatching, unified crack animation,
 *    9 distinct clean passive master buffs after hatching; 007 Pregnancy Stone = simple 12h cycle.
 *  - Simplified Pocket Creatures (049/050/051): zero stance toggles!
 *      049 掌上人鱼 -> passive treasury gold boost (+20%..+50%)
 *      050 掌上恐龙 -> passive unowned card weight (×1.4..×2.0)
 *      051 掌上飞龙 -> single-button refresh 1 short widget CD (2 when doubled by 001!)
 *  - 6 Long-Cycle Sanctuaries (005/012/017/029/031/036): pause elapsed ms on removal.
 *  - 12 Consumables (032/033/064-068/070-071/086/092/14170): finite stock + 036 Repair Shop.
 *  - 004 Hot Spring alt-art meter + 10-min player-triggered burst window.
 *  - 020 Mood Clock real-time midnight-to-7am sleep gold reward.
 *  - Zero Unicode emoji, zero currency letter "J", zero legacy Balatro/crystal jargon.
 * ============================================================================ */

import { levelValue } from "./card-level-values.ts";
import { bestPackCoupon } from "./pack-pricing.js";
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
  computeCardLevelFromExp,
  getCatalogCard,
} from "./cards-catalog.ts";
import {
  evaluateCardSubAffixMods,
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
  computeRepairDurationMs,
  ensureConsumableStock,
  isConsumableCard,
  isLockedByRepairShop,
  useConsumableCard,
} from "./consumables.ts";
import { purgeCardFromAllPresets } from "./book-presets.ts";
import { VILLAGER_JOURNEY_COINS, journeyGaugeMax } from "./event-engine.ts";
import {
  MAX_SLIMMING_USES,
  permanentSlimmingTargets,
  PHEROMONE_CARD_ID,
  PHEROMONE_PACKS_PER_BOTTLE,
  SLIMMING_POTION_ID,
  slimmingActiveSlotCount,
} from "./book-limits.ts";
import { RISK_DICE_CHARGE, passbookFloorForLevel } from "../game-rules.js";
import { isGameDeckCard, isLowRankPlainCard } from "../book-engine.js";
import { RESERVED_EVENT_CARD_IDS } from "../pack-ladder.js";
import { ECONOMY } from "./economy-config.ts";
import { previewWidgetCoins } from "./economy.ts";

const MIN_MS = 60 * 1000;
const HOUR_MS = 60 * MIN_MS;
const PHOTO_STUDIO_COIN_CAP = 90;
const BLUE_PLANET_TREASURY_BONUS_CAP = 0.48;
const MERMAID_TREASURY_BONUS_CAP = 0.8;

export const EGG_WIDGET_IDS: readonly string[] = Object.freeze([
  "037", "038", "039", "040", "041", "042", "043", "044", "045", "007",
]);

const EGG_SET = new Set(EGG_WIDGET_IDS);

/** Long-cycle sanctuary base durations (affected by haste, 047, 062, 092, 14170) */
export const SANCTUARY_BASE_MS: Readonly<Record<string, number>> = Object.freeze({
  "005": 6 * HOUR_MS,  // 神隐之洞: 6h -> higher-rarity sub-affix
  "012": 8 * HOUR_MS,  // 黄金辞典: 8h -> sacrifice card & transfer sub-affix
  "017": 24 * HOUR_MS, // 大天使的气息: 24h -> turn any card into Full-Art!
  "007": 12 * HOUR_MS, // 怀孕之石: 12h simple loop -> random A/S slot card
  "031": 30 * MIN_MS,  // 给死者的往返明信片: 30m -> mail dup card for growth copies
});

/** 029 强制预约券 arrival time by requested card rank (non-S/SS only) */
export function reservationDurationByRank(rank: string | null | undefined): number {
  const r = String(rank || "C").toUpperCase();
  if (r === "A") return 6 * HOUR_MS;
  if (r === "B") return 3 * HOUR_MS;
  if (r === "C" || r === "D") return 1 * HOUR_MS;
  if (r === "E" || r === "F") return 30 * MIN_MS;
  return 10 * MIN_MS; // G / H
}

/** Secret hazy omens shown on Master Eggs BEFORE hatching (never spoil actual buff numbers!) */
const EGG_HAZY_OMENS: Readonly<Record<string, [string, string, string]>> = Object.freeze({
  "037": ["蛋壳微微发烫", "内里传出律动节拍", "金芒裂纹跃跃欲试"],
  "038": ["壳面浮起淡彩纹", "隐约映出虹色光晕", "星辉纹路遍布蛋壳"],
  "039": ["蛋身沉稳如玉石", "隐隐传来低沉回响", "王冠裂纹正在舒展"],
  "040": ["轻贴耳畔似有清音", "壳内共鸣愈发清晰", "弦音震颤欲破壳出"],
  "041": ["壳表沾着微凉云气", "蛋身轻盈微微悬浮", "疾风星芒撕开裂缝"],
  "042": ["淡墨纹路悄然蔓延", "纸页沙沙声自内出", "金墨满壳即将破茧"],
  "043": ["壳内似有清脆骰声", "好运微光时明时灭", "金红星纹骤然亮起"],
  "044": ["蛋影随光线变幻", "隐约传来幕启掌声", "聚光裂隙已然绽开"],
  "045": ["蛋壳镀上一层暖金", "内里传出算珠轻响", "满壳金辉准备现世"],
  "007": ["石心泛起温润脉动", "星尘在石纹间流转", "秘宝气息已近满溢"],
});

/** Backend-only crisp, zero-overlap Master Egg buffs revealed ONLY after hatching! */
export const EGG_AWAKE_BUFFS: Readonly<
  Record<string, { label: string; detail: string; accent: ActiveBuffAccent }>
> = Object.freeze({
  "037": { label: "极限体魄 · 冷却 -20%", detail: "破壳觉醒：全书出战卡冷却时间缩短 20%", accent: "coral" },
  "038": { label: "灵感之眼 · 异画 +25%", detail: "破壳觉醒：全幅异画卡的主效果加成升至 +25%", accent: "pink" },
  "039": { label: "议会特权 · 容量 +2 页", detail: "破壳觉醒：Book! 容量额外增加 2 页", accent: "sun" },
  "040": { label: "共鸣乐章 · 右邻 +25%", detail: "破壳觉醒：右侧紧邻 1 张卡的数值效果提升 25%", accent: "violet" },
  "041": { label: "黄金航线 · 旅途 +40%", detail: "破壳觉醒：岛屿旅途进度推进速度提升 40%", accent: "sky" },
  "042": { label: "畅销连载 · 成长 +50%", detail: "破壳觉醒：全书成长与孵蛋效率提升 50%", accent: "leaf" },
  "043": { label: "天命豪赌 · 概率 ×1.5", detail: "破壳觉醒：全书概率类效果（吉兆、多开、返券）触发率 ×1.5", accent: "sun" },
  "044": { label: "千面奇才 · 多开 +20%", detail: "破壳觉醒：拆包时额外多开 1 张卡的几率 +20%", accent: "pink" },
  "045": { label: "商业帝国 · 9折 / 金+15%", detail: "破壳觉醒：商店买包常驻 9 折，全书产金 +15%", accent: "sun" },
});

function manifest(m: WidgetManifest): WidgetManifest {
  return Object.freeze(m);
}

/**
 * Interactive Workbench Widgets (every half_tile renders real card artwork!).
 * Zero redundant stance toggles; passive event/duel cards stay cleanly out of the widget clutter.
 */
export const WIDGET_MANIFESTS: Readonly<Record<string, WidgetManifest>> = Object.freeze({
  /* ---------- 10 Unified Incubation Eggs + Simple-Loop Pregnancy Stone ---------- */
  "037": manifest({ cardId: "037", title: "运动员之蛋", shortTitle: "大师蛋·体", category: "egg", mode: "half_tile", maxLevel: 2, accent: "coral", icon: "egg", isTimedOutput: true, cooldownMs: 3 * MIN_MS, actionLabel: "温养", effectLine: "温养推进孵化，破壳觉醒未知祝福" }),
  "038": manifest({ cardId: "038", title: "艺术家之蛋", shortTitle: "大师蛋·艺", category: "egg", mode: "half_tile", maxLevel: 2, accent: "pink", icon: "egg", isTimedOutput: true, cooldownMs: 3 * MIN_MS, actionLabel: "温养", effectLine: "温养推进孵化，破壳觉醒未知祝福" }),
  "039": manifest({ cardId: "039", title: "政治家之蛋", shortTitle: "大师蛋·政", category: "egg", mode: "half_tile", maxLevel: 2, accent: "sun", icon: "egg", isTimedOutput: true, cooldownMs: 3 * MIN_MS, actionLabel: "温养", effectLine: "温养推进孵化，破壳觉醒未知祝福" }),
  "040": manifest({ cardId: "040", title: "音乐家之蛋", shortTitle: "大师蛋·乐", category: "egg", mode: "half_tile", maxLevel: 2, accent: "violet", icon: "egg", isTimedOutput: true, cooldownMs: 3 * MIN_MS, actionLabel: "温养", effectLine: "温养推进孵化，破壳觉醒未知祝福" }),
  "041": manifest({ cardId: "041", title: "飞行员之蛋", shortTitle: "大师蛋·航", category: "egg", mode: "half_tile", maxLevel: 2, accent: "sky", icon: "egg", isTimedOutput: true, cooldownMs: 3 * MIN_MS, actionLabel: "温养", effectLine: "温养推进孵化，破壳觉醒未知祝福" }),
  "042": manifest({ cardId: "042", title: "作家之蛋", shortTitle: "大师蛋·文", category: "egg", mode: "half_tile", maxLevel: 2, accent: "leaf", icon: "egg", isTimedOutput: true, cooldownMs: 3 * MIN_MS, actionLabel: "温养", effectLine: "温养推进孵化，破壳觉醒未知祝福" }),
  "043": manifest({ cardId: "043", title: "赌徒之蛋", shortTitle: "大师蛋·运", category: "egg", mode: "half_tile", maxLevel: 2, accent: "sun", icon: "egg", isTimedOutput: true, cooldownMs: 3 * MIN_MS, actionLabel: "温养", effectLine: "温养推进孵化，破壳觉醒未知祝福" }),
  "044": manifest({ cardId: "044", title: "演员之蛋", shortTitle: "大师蛋·演", category: "egg", mode: "half_tile", maxLevel: 2, accent: "pink", icon: "egg", isTimedOutput: true, cooldownMs: 3 * MIN_MS, actionLabel: "温养", effectLine: "温养推进孵化，破壳觉醒未知祝福" }),
  "045": manifest({ cardId: "045", title: "社长之蛋", shortTitle: "大师蛋·商", category: "egg", mode: "half_tile", maxLevel: 2, accent: "sun", icon: "egg", isTimedOutput: true, cooldownMs: 3 * MIN_MS, actionLabel: "温养", effectLine: "温养推进孵化，破壳觉醒未知祝福" }),
  "007": manifest({ cardId: "007", title: "怀孕之石", shortTitle: "怀孕之石", category: "egg", mode: "half_tile", maxLevel: 1, accent: "violet", icon: "egg", isTimedOutput: true, cooldownMs: 12 * HOUR_MS, actionLabel: "诞下", effectLine: "每 12 小时诞下一张 A/S 级稀有卡" }),

  /* ---------- 6 Long-Cycle Miracle Sanctuaries (pause cleanly on removal) ---------- */
  "005": manifest({ cardId: "005", title: "神隐之洞", shortTitle: "神隐之洞", category: "shop_forge", mode: "drawer", maxLevel: 3, accent: "violet", icon: "forge", isTimedOutput: true, cooldownMs: 6 * HOUR_MS, actionLabel: "重铸", effectLine: "蓄满后放入 1 张卡，重铸出更强的副词条" }),
  "012": manifest({ cardId: "012", title: "黄金辞典", shortTitle: "黄金辞典", category: "shop_forge", mode: "drawer", maxLevel: 3, accent: "sun", icon: "dictionary", isTimedOutput: true, cooldownMs: 8 * HOUR_MS, actionLabel: "传承", effectLine: "蓄满后把一张卡的副词条转给另一张" }),
  "017": manifest({ cardId: "017", title: "大天使的气息", shortTitle: "大天使", category: "shop_forge", mode: "drawer", maxLevel: 1, accent: "pink", icon: "spring", isTimedOutput: true, cooldownMs: 24 * HOUR_MS, actionLabel: "点化", effectLine: "蓄满后把任意 1 张卡点化成全幅异画" }),
  "029": manifest({ cardId: "029", title: "强制预约券", shortTitle: "强制预约券", category: "shop_forge", mode: "drawer", maxLevel: 5, accent: "sun", icon: "stamp", isTimedOutput: true, cooldownMs: 10 * MIN_MS, actionLabel: "预约", effectLine: "预约 1 张 S 级以下的卡，到点必得" }),
  "031": manifest({ cardId: "031", title: "往返明信片", shortTitle: "往返明信片", category: "shop_forge", mode: "drawer", maxLevel: 5, accent: "sky", icon: "parcel", isTimedOutput: true, cooldownMs: 30 * MIN_MS, actionLabel: "寄卡", effectLine: "寄出多余的重复卡，换回经验喂给其他卡" }),
  "036": manifest({ cardId: "036", title: "回收屋", shortTitle: "回收屋", category: "shop_forge", mode: "drawer", maxLevel: 5, accent: "sky", icon: "repair", isTimedOutput: true, cooldownMs: HOUR_MS, actionLabel: "修补", effectLine: "修补用过的消耗卡；修完前偷看会前功尽弃" }),

  /* ---------- Core Creatures (simplified, zero stance clutter!) ---------- */
  "051": manifest({ cardId: "051", title: "掌上飞龙", shortTitle: "掌上飞龙", category: "creature", mode: "half_tile", maxLevel: 5, accent: "coral", icon: "dragon", isTimedOutput: true, cooldownMs: 6 * MIN_MS, actionLabel: "刷新冷却", effectLine: "让一张短周期秘宝立刻跳过冷却" }),
  "035": manifest({ cardId: "035", title: "变色龙猫", shortTitle: "变色龙猫", category: "creature", mode: "drawer", maxLevel: 3, accent: "violet", icon: "chameleon", isTimedOutput: false, cooldownMs: 0, actionLabel: "选目标", effectLine: "多给 1 页，并复制一位被动伙伴的能力（不含工作台）" }),
  "054": manifest({ cardId: "054", title: "千年凤蝶", shortTitle: "千年凤蝶", category: "creature", mode: "half_tile", maxLevel: 5, accent: "pink", icon: "butterfly", isTimedOutput: false, cooldownMs: 0, actionLabel: "撒鳞粉", effectLine: "更易出副词条；攒满鳞粉下一包必出 S/SS 副词条" }),
  "096": manifest({ cardId: "096", title: "千里眼之蛇", shortTitle: "千里眼蛇", category: "creature", mode: "drawer", maxLevel: 5, accent: "leaf", icon: "snake", isTimedOutput: true, cooldownMs: 5 * MIN_MS, actionLabel: "喂蛇", effectLine: "喂给它多余的重复卡，吐出实用咒语卡" }),
  "098": manifest({ cardId: "098", title: "银犬", shortTitle: "炼银银犬", category: "creature", mode: "drawer", maxLevel: 5, accent: "sky", icon: "silver_bowl", isTimedOutput: false, cooldownMs: 0, actionLabel: "兑换", effectLine: "重复卡炼成白银，换半价券或经验" }),
  "099": manifest({ cardId: "099", title: "佣人熊猫", shortTitle: "佣人熊猫", category: "creature", mode: "half_tile", maxLevel: 3, accent: "sun", icon: "bell", isTimedOutput: true, cooldownMs: 3 * MIN_MS, actionLabel: "代领", effectLine: "一键代领产金并温养奇蛋，定时产出存量上限 +2" }),
  "585": manifest({ cardId: "585", title: "泡泡马", shortTitle: "泡泡马", category: "creature", mode: "drawer", maxLevel: 3, accent: "coral", icon: "bubble", isTimedOutput: true, cooldownMs: 5 * MIN_MS, actionLabel: "戳泡泡", effectLine: "按顺序戳破 4 个念泡，赢小奖励" }),

  /* ---------- Burst Windows, Real-Time Clock, Fate & Forge ---------- */
  "003": manifest({ cardId: "003", title: "涌水之壶", shortTitle: "涌水之壶", category: "shop_forge", mode: "half_tile", maxLevel: 5, accent: "sea", icon: "jar", isTimedOutput: true, cooldownMs: 6 * MIN_MS, actionLabel: "倾倒", effectLine: "蓄满后倾倒，全书短周期秘宝冷却时间减半" }),
  "004": manifest({ cardId: "004", title: "美肌温泉", shortTitle: "美肌温泉", category: "shop_forge", mode: "half_tile", maxLevel: 5, accent: "pink", icon: "spring", isTimedOutput: false, cooldownMs: 0, actionLabel: "开温泉", effectLine: "随时间自动蓄热，付费开包可加速；满热开汤 10 分钟更易出全幅异画" }),
  "013": manifest({ cardId: "013", title: "幸运存折", shortTitle: "幸运存折", category: "fortune_fate", mode: "drawer", maxLevel: 5, accent: "sun", icon: "passbook", isTimedOutput: false, cooldownMs: 0, actionLabel: "翻看存折", effectLine: "记录你的奇运积蓄；大吉兑现后保留底运" }),
  "014": manifest({ cardId: "014", title: "断缘之剪", shortTitle: "断缘之剪", category: "shop_forge", mode: "drawer", maxLevel: 5, accent: "coral", icon: "shears", isTimedOutput: false, cooldownMs: 0, actionLabel: "剪卡", effectLine: "把不想抽到的卡移出卡池" }),
  "015": manifest({ cardId: "015", title: "任性魔神", shortTitle: "任性魔神", category: "fortune_fate", mode: "stage", maxLevel: 1, accent: "violet", icon: "lamp", isTimedOutput: true, cooldownMs: 12 * MIN_MS, actionLabel: "许愿", effectLine: "蓄满召唤魔神，三选一强力心愿" }),
  "020": manifest({ cardId: "020", title: "心度计", shortTitle: "心度计", category: "fortune_fate", mode: "half_tile", maxLevel: 5, accent: "sun", icon: "watch", isTimedOutput: false, cooldownMs: 0, actionLabel: "领安眠金", effectLine: "夜里不打扰它，早上就能领一笔安眠金" }),
  "023": manifest({ cardId: "023", title: "即兴书", shortTitle: "即兴书", category: "fortune_fate", mode: "half_tile", maxLevel: 5, accent: "violet", icon: "dictionary", isTimedOutput: true, cooldownMs: 8 * MIN_MS, actionLabel: "翻开新章", effectLine: "写满新章后翻开，直接触发 1 次岛屿奇遇" }),
  "025": manifest({ cardId: "025", title: "风险骰子", shortTitle: "风险骰子", category: "fortune_fate", mode: "stage", maxLevel: 5, accent: "coral", icon: "dice", isTimedOutput: false, cooldownMs: 0, actionLabel: "进入赌台", effectLine: "进多利亚斯赌台掷骰，赌一把奇运" }),
  "027": manifest({ cardId: "027", title: "万用通行回数券", shortTitle: "通行回数券", category: "shop_forge", mode: "half_tile", maxLevel: 5, accent: "leaf", icon: "ticket", isTimedOutput: false, cooldownMs: 0, actionLabel: "撕 6 折券", effectLine: "商店常驻买包折扣；集满 16 枚印章可撕 1 张 6 折券" }),
  "055": manifest({ cardId: "055", title: "复仇商店", shortTitle: "复仇商店", category: "fortune_fate", mode: "half_tile", maxLevel: 3, accent: "coral", icon: "stamp", isTimedOutput: false, cooldownMs: 0, actionLabel: "投币蓄怨", effectLine: "投币积攒怨气，下场对决首次偷牌数量翻倍" }),
  "059": manifest({ cardId: "059", title: "速成外语学校", shortTitle: "外语学校", category: "shop_forge", mode: "half_tile", maxLevel: 5, accent: "sky", icon: "watch", isTimedOutput: false, cooldownMs: 0, actionLabel: "开课", effectLine: "攒学时开课，上课期间买包 9 折" }),
  "060": manifest({ cardId: "060", title: "失物速递", shortTitle: "失物速递", category: "fortune_fate", mode: "drawer", maxLevel: 3, accent: "sky", icon: "parcel", isTimedOutput: true, cooldownMs: 7 * MIN_MS, actionLabel: "签收", effectLine: "定期找回没收集到的卡或消耗品" }),
  "061": manifest({ cardId: "061", title: "投币式体检", shortTitle: "投币体检", category: "fortune_fate", mode: "drawer", maxLevel: 3, accent: "leaf", icon: "checkup", isTimedOutput: true, cooldownMs: 5 * MIN_MS, actionLabel: "体检", effectLine: "投 10 金币体检，可能掉药水或经验" }),
  "063": manifest({ cardId: "063", title: "虚拟餐厅", shortTitle: "虚拟餐厅", category: "shop_forge", mode: "drawer", maxLevel: 3, accent: "coral", icon: "chef", isTimedOutput: true, cooldownMs: 8 * MIN_MS, actionLabel: "点餐", effectLine: "免费点 1 份营养餐，获得增益" }),
  "072": manifest({ cardId: "072", title: "疯狂博士整形机", shortTitle: "博士整形机", category: "shop_forge", mode: "stage", maxLevel: 3, accent: "violet", icon: "forge", isTimedOutput: true, cooldownMs: 10 * MIN_MS, actionLabel: "手术", effectLine: "为 1 张卡重洗副词条（偶尔会手术失手）" }),
  "091": manifest({ cardId: "091", title: "模型王", shortTitle: "模型王", category: "fortune_fate", mode: "half_tile", maxLevel: 3, accent: "coral", icon: "forge", isTimedOutput: false, cooldownMs: 0, actionLabel: "对决生效", effectLine: "对决每回合可连施 2 张咒语" }),
  "097": manifest({ cardId: "097", title: "3D相机", shortTitle: "3D 相机", category: "shop_forge", mode: "drawer", maxLevel: 5, accent: "sea", icon: "camera", isTimedOutput: true, cooldownMs: 7 * MIN_MS, actionLabel: "拍照", effectLine: "拍下 1 张短周期秘宝，立刻复现一笔金币收益" }),
  "102": manifest({ cardId: "102", title: "兑换券", shortTitle: "兑换券", category: "shop_forge", mode: "half_tile", maxLevel: 1, accent: "sun", icon: "ticket", isTimedOutput: false, cooldownMs: 0, actionLabel: "兑现", effectLine: "买包基础减价 8%，持有并接连使用多张，或许会引来天使的气息" }),

  /* ---------- Treasury & Work Output ---------- */
  "022": manifest({ cardId: "022", title: "脱拉A梦", shortTitle: "脱拉A梦", category: "treasury", mode: "half_tile", maxLevel: 5, accent: "sun", icon: "pouch", isTimedOutput: true, cooldownMs: 5 * MIN_MS, actionLabel: "领取", effectLine: "四次元口袋定时攒金币，基础容量 3 份" }),
  "046": manifest({ cardId: "046", title: "金粉少女", shortTitle: "金粉少女", category: "treasury", mode: "drawer", maxLevel: 5, accent: "sun", icon: "gold_dust", isTimedOutput: true, cooldownMs: 6 * MIN_MS, actionLabel: "擦金星", effectLine: "定时产金；亲手擦金星多拿 30%" }),
  "006": manifest({ cardId: "006", title: "产酒之泉", shortTitle: "产酒之泉", category: "treasury", mode: "drawer", maxLevel: 5, accent: "coral", icon: "wine", isTimedOutput: true, cooldownMs: 4 * MIN_MS, actionLabel: "开坛", effectLine: "酒越陈越值钱，择机开坛卖酒" }),
  "008": manifest({ cardId: "008", title: "不可思议之池", shortTitle: "奇异鱼塘", category: "treasury", mode: "stage", maxLevel: 5, accent: "sea", icon: "pond", isTimedOutput: true, cooldownMs: 4 * MIN_MS, actionLabel: "捕捞", effectLine: "放入鱼苗后会慢慢繁殖，超出两尾再捕捞换取金币" }),
  "009": manifest({ cardId: "009", title: "丰收之树", shortTitle: "丰收之树", category: "treasury", mode: "half_tile", maxLevel: 5, accent: "leaf", icon: "tree", isTimedOutput: true, cooldownMs: 5 * MIN_MS, actionLabel: "摇金果", effectLine: "定时结出金果，摇满 6 颗还能获赠卡包券" }),
  "056": manifest({ cardId: "056", title: "回忆照相馆", shortTitle: "回忆照相", category: "treasury", mode: "half_tile", maxLevel: 5, accent: "violet", icon: "camera", isTimedOutput: true, cooldownMs: 8 * MIN_MS, actionLabel: "复刻", effectLine: `复刻最近一笔大额收益的一部分，每次最多 ${PHOTO_STUDIO_COIN_CAP} 金币` }),
  "069": manifest({ cardId: "069", title: "长老的生发药", shortTitle: "长老生发", category: "treasury", mode: "half_tile", maxLevel: 5, accent: "leaf", icon: "jar", isTimedOutput: true, cooldownMs: 5 * MIN_MS, actionLabel: "领取", effectLine: "放得越久产金越多，撤下就清零" }),
  "076": manifest({ cardId: "076", title: "流浪的红宝石", shortTitle: "流浪红宝石", category: "treasury", mode: "half_tile", maxLevel: 5, accent: "coral", icon: "pouch", isTimedOutput: false, cooldownMs: 0, actionLabel: "领取", effectLine: "挪位跑旅途攒赏金，买包后按返奖额度领取；满印记换指定包券，领取不推进旅途" }),
  "078": manifest({ cardId: "078", title: "孤独的蓝宝石", shortTitle: "孤独蓝宝石", category: "treasury", mode: "half_tile", maxLevel: 5, accent: "sky", icon: "pouch", isTimedOutput: true, cooldownMs: 5 * MIN_MS, actionLabel: "领取", effectLine: "Book! 每张空页增产 16%，最多计五页；独自出战储量上限提高" }),
  "089": manifest({ cardId: "089", title: "税务长的护手", shortTitle: "税务护手", category: "treasury", mode: "half_tile", maxLevel: 5, accent: "sun", icon: "tax", isTimedOutput: false, cooldownMs: 0, actionLabel: "领退税", effectLine: "买包按实付金额的 16% 起退税。增幅提高退税率，吉兆触发时效果倍率翻倍，等级决定上限。" }),
  "093": manifest({ cardId: "093", title: "人生图鉴", shortTitle: "人生图鉴", category: "treasury", mode: "half_tile", maxLevel: 5, accent: "sun", icon: "dictionary", isTimedOutput: true, cooldownMs: 6 * MIN_MS, actionLabel: "领稿酬", effectLine: "按图鉴收录数量，定期为你发放稿酬" }),
  "673": manifest({ cardId: "673", title: "绿球藻", shortTitle: "绿球藻", category: "treasury", mode: "half_tile", maxLevel: 5, accent: "leaf", icon: "pouch", isTimedOutput: true, cooldownMs: 5 * MIN_MS, actionLabel: "领取", effectLine: "不占页（0 页）的免费【生物】伙伴，每 5 分钟微产金币" }),

  /* ---------- 12 Finite-Charge Consumable Cards ---------- */
  ...Object.fromEntries(
    Object.values(CONSUMABLE_SPECS).map((spec) => [
      spec.cardId,
      manifest({
        cardId: spec.cardId,
        title: spec.name,
        shortTitle: spec.name.slice(0, 7),
        category: "shop_forge",
        mode: spec.needsTarget === "none" ? "half_tile" : "drawer",
        maxLevel: 3,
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
export const PASSIVE_PRIMARY_EFFECTS: Readonly<Record<string, string>> = Object.freeze({
  "000": "全书出战卡的主效果与副词条同步提升 1 阶",
  "001": "右侧所有【生物】系卡牌的主效果翻倍",
  "002": "Book! 容量额外增加 4 页",
  "010": "旅途中更易遇到好事，稀有和传说故事的抽取权重 ×1.8",
  "011": "提高正面福缘概率与事件奖励，并标出最优选项",
  "016": "按出战未满级卡数加速全书成长，右侧首卡满级再 +20%",
  "018": "连买同款卡包逐次叠加额外折扣（最高减 20%）",
  "019": "遭遇战斗事件时，可 100% 灵魂脱身安全撤离",
  "021": "对决开局看穿对手意图，拆包前透视最高稀有度灵光",
  "024": "出发前预览事件吉凶，不满意可免费换台 1 次",
  "026": "离线期间，全书定时产出与长蓄力速度提升 50%",
  "028": "对决中，对手第 1 回合会神志恍惚、随机出牌",
  "030": "不占页，可垫在 1 张【生物】卡下使其效果提升 20%～30%",
  "034": "对决中施放偷牌咒语时，可在对方口袋里自选 1 张",
  "047": "全书定时产出与长蓄力速度 +35%，离线储存上限翻倍",
  "048": "使右侧 2 张卡牌的数值效果提升 30%～40%",
  "049": "歌声祝福：全书秘宝的金币收益提升 +20%～+28%",
  "050": "极速进化：拆包时未收录新卡的出现率提升 ×1.4～×2.0",
  "052": "抽到立得 25 金币；每实付 400 金币爆出 48 珍珠金币，余数保留",
  "053": "提升生物卡出率，每实付 240 金币按出战生物数吸引金币，余数保留",
  "057": "Book! 容量额外 +2 页，对决时护住钱袋不被偷走",
  "058": "使右侧紧邻的主动秘宝有 25%～45% 概率额外触发 1 次",
  "062": "占 2 页，使右侧紧邻 1 张卡的时间流速变为 2 倍",
  "073": "遭遇负面惩罚、大凶或受损时，将灾祸转嫁为横财",
  "074": "左侧每多 1 张出战卡，右侧紧邻卡的效果 +10%～+14%，最多计入 8 张",
  "075": "岛屿事件全部升级为高回报变色奇遇，盛产包券与珍品",
  "077": "常驻全幅异画概率 ×1.4～×2.0，付费包开出异画赠 1 张稀有包券",
  "079": "让右侧紧邻的卡同时共享左侧紧邻卡的副词条",
  "080": "不占页，托起右侧 1 张卡不占页（白天 07:00–19:00 托 2 张）",
  "081": "增强右侧【宝石】的效果，按图鉴总数提高全书产金，最多 +48%",
  "082": "对决被偷袭时反抢最稀有 1 卡并震晕对手，破绽时直接反杀",
  "083": "对决进攻无视防壁与暗幕，事件中自动识破赝品与陷阱",
  "084": "反弹风险骰子大凶，对决中的防壁升级为反射。节奏对决念气上限 +1（3→4）",
  "085": "对决开局自带 2 层替身念甲护盾，免疫事件盗窃",
  "087": "对决免疫驱逐，战利品袋全程坚牢绝不掉落",
  "088": "对决开局震晕对手 1 回合，首回合进攻无视防壁",
  "090": "占 1.5 页，开局透视 2 张底牌，再遇宿敌时对方全明牌",
  "094": "对决偷牌优先锁定最稀有卡（Lv.3 起单次偷 2 张）",
  "095": "对决开局展开暗幕，旅途中可隐身绕开不想打的拦截。节奏对决每段第 5 招前额外回 1 格念气，每段限一次",
  "101": "岛屿旅途进度条满格门槛降低 20%",
  "110": "买包基础减价 12%，支配者问答大会享 1 次皇家豁免",
  "263": `感恩村民：每次岛屿奇遇赠送 ${VILLAGER_JOURNEY_COINS} 金币`,
  "266": "买包基础减价 6%，增幅会提高减价比例，四舍五入到整数百分比",
  "598": "按出战其他【生物】数，开局控住对手并震落金币（≥2 只翻开暗牌）",
  "7018": "池塘繁殖速度 +50%，并使右侧所有【生物】双倍概率 +10%",
  "unnumbered-antique-clock": "使右侧紧邻 1 张计时秘宝加速 +20%～+40%",
  "unnumbered-cursed-statue-of-lady-luck": "拆包时一半几率奇运 -5、一半几率暴涨 +25",
  "unnumbered-holy-golden-flag": "对决获胜时，战斗结算金币 +25%，旅途推进 +10%",
  "unnumbered-non-beckoning-cat": "金币收益减少 15%，换取常驻全幅异画概率 ×1.45",
  "unnumbered-white-spear-of-glory": "对决首回合进攻必破防壁，且首次偷牌不增加警戒",
});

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

// A multiplier can travel through the pipeline even when the receiving card
// only grants a fixed permission, page count, or battle rule. Those cards
// must never advertise a percentage that has no effect on the outcome.
const SCALABLE_PRIMARY = new Set([
  "001", "004", "006", "008", "009", "011", "013", "015", "016", "018",
  "020", "022", "026", "027", "031", "040", "046", "047", "048", "049",
  "050", "051", "052", "053", "054", "056", "058", "060", "061", "062", "069", "074",
  "076", "077", "078", "081", "089", "093", "096", "097", "098", "099",
  "101", "102", "110", "263", "266", "585", "673", "7018", "unnumbered-antique-clock",
  "unnumbered-non-beckoning-cat", "unnumbered-holy-golden-flag",
]);

export function supportsPrimaryBoost(cardId: string): boolean {
  return SCALABLE_PRIMARY.has(cardId);
}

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
  const isEgg = EGG_SET.has(cid);
  const lv = computeCardLevelFromExp(opts.exp ?? 0, m?.maxLevel ?? 5, isEgg);
  const hasAltArt = Boolean(opts.hasAltArt);
  const isHatched = Boolean(opts.hatched || (isEgg && cid !== "007" && lv.maxed));
  const boostPct = Math.round((opts.altBoost ?? FULL_ART_PRIMARY_BOOST) * 100);

  let effectLine = m?.effectLine ?? PASSIVE_PRIMARY_EFFECTS[cid] ?? `${card.name}专属特权生效`;
  // Master Eggs ONLY reveal their awakened diff AFTER hatching!
  if (isEgg && cid !== "007" && isHatched && EGG_AWAKE_BUFFS[cid]) {
    effectLine = EGG_AWAKE_BUFFS[cid].detail;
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

export type GenieCardWishTier = "slot" | "non_slot" | "alt" | "exhausted";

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
 *  3) Missing full-art (`alt`) for any recorded non-GM card (never leaking unowned reserved cards)
 *  4) Exhausted when all regular cards and every recorded card's full-art are unlocked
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
  if (missingAlt.length > 0) {
    return {
      tier: "alt",
      pool: missingAlt,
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
  deck?: string[];
  activePresetId?: BookPresetId;
  presets?: Record<BookPresetId, BookPreset>;
  cushionTargetId?: string | null;
  cardExp?: Record<string, number>;
  v5Affixes?: Record<string, { unlocked: SubAffix[]; equipped: SubAffixId[] }>;
  widgets?: Record<string, WidgetStateEntry>;
  consumables?: Record<string, ConsumableStockEntry>;
  activeOverlays?: ActiveOverlayBuff[];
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

function cardLevelOf(bookState: WidgetEngineBookState, cardId: string) {
  const m = getWidgetManifest(cardId);
  const isEgg = EGG_SET.has(cardId);
  const exp = Math.max(0, Math.floor(Number(bookState.cardExp?.[cardId]) || 0));
  return computeCardLevelFromExp(exp, m?.maxLevel ?? 5, isEgg);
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

/** Evaluates whether 020 心度计 sleep reward is ready (zero actions between UTC+8 00:00 and 07:00) */
export function evaluateSleepClockStatus(
  bookState: WidgetEngineBookState,
  now: number,
  explicitHour?: number,
  effectiveLevel?: number,
): { eligible: boolean; alreadyClaimedToday: boolean; coins: number; statusLine: string } {
  const parts = islandDateParts(now);
  const hour = typeof explicitHour === "number" ? explicitHour : parts.hour;
  const today = localDateKey(now);
  const clock = bookState.sleepClock;
  const lv = Number.isFinite(Number(effectiveLevel)) && Number(effectiveLevel) >= 1
    ? Math.floor(Number(effectiveLevel))
    : cardLevelOf(bookState, "020").level;
  const coins = Math.round(levelValue("020", lv));

  if (clock?.lastClaimDay === today) {
    return { eligible: false, alreadyClaimedToday: true, coins, statusLine: "今日安眠金已领" };
  }
  if (hour < 7) {
    return { eligible: false, alreadyClaimedToday: false, coins, statusLine: "夜里别打开游戏，7 点后来领" };
  }
  const midnight = parts.midnightUtcMs;
  const sevenAm = midnight + 7 * HOUR_MS;
  const lastAct = Number(clock?.lastActionAt) || 0;
  if (clock?.violatedMidnightDay === today || (lastAct >= midnight && lastAct < sevenAm)) {
    return { eligible: false, alreadyClaimedToday: false, coins, statusLine: "凌晨打开过游戏，明早再来" };
  }
  // Eligible if latched earlier today OR prior session occurred before midnight with zero 00:00..07:00 activity!
  const sleptThrough = (clock?.eligibleDay === today || (lastAct > 0 && lastAct < midnight)) && now >= sevenAm;
  if (sleptThrough) {
    return { eligible: true, alreadyClaimedToday: false, coins, statusLine: "昨夜睡得好，可领安眠金" };
  }
  return { eligible: false, alreadyClaimedToday: false, coins, statusLine: "今晚 0–7 点别打开游戏" };
}

/** Records player activity timestamp for 020 心度计 sleep detection (preserves morning eligibility!). */
export function touchSleepClockAction(bookState: WidgetEngineBookState, now: number): void {
  const safeNow = Number.isFinite(now) ? now : Date.now();
  const parts = islandDateParts(safeNow);
  const today = localDateKey(safeNow);
  const midnight = parts.midnightUtcMs;
  const sevenAm = midnight + 7 * HOUR_MS;
  if (!bookState.sleepClock || typeof bookState.sleepClock !== "object") {
    bookState.sleepClock = {
      lastActionAt: safeNow,
      lastClaimDay: null,
      claimableCoins: 0,
      violatedMidnightDay: safeNow >= midnight && safeNow < sevenAm ? today : null,
      eligibleDay: null,
    };
    return;
  }
  const prevLastAct = Number(bookState.sleepClock.lastActionAt) || 0;
  if (safeNow >= midnight && safeNow < sevenAm) {
    bookState.sleepClock.violatedMidnightDay = today;
    if (bookState.sleepClock.eligibleDay === today) bookState.sleepClock.eligibleDay = null;
  } else if (
    safeNow >= sevenAm &&
    prevLastAct > 0 &&
    prevLastAct < midnight &&
    bookState.sleepClock.violatedMidnightDay !== today &&
    bookState.sleepClock.lastClaimDay !== today
  ) {
    bookState.sleepClock.eligibleDay = today;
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
  riskDiceMaxCharges: number;
  eventProgressMult: number;
  eventGaugeThresholdMult: number;
  eventPositiveBias: number;
  eventRewardMult: number;
  widgetSpeedMult: number;
  offlineSpeedMult: number;
  eggAutoSpeedMult: number;
  treasuryCoinMult: number;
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
  villagerCount: number;
  villagerCoinUnits: number;
  kitonCount: number;
}

export function ticketDiscount(slot: Pick<BookPipelineSlotResult, "cardId" | "mimicCardId" | "effectiveMult" | "effectiveLevel" | "active">) {
  const id = slot.mimicCardId ?? slot.cardId;
  if (!slot.active || !["266", "027", "102", "110"].includes(id)) return null;
  // Amplify the amount saved, not the remaining price. Round once, as for 027.
  const basePct = id === "266" ? 6 : id === "102" ? 8 : id === "110" ? 12 : [5, 7, 10, 12, 15][Math.min(4, Math.max(0, slot.effectiveLevel - 1))];
  const pct = Math.min(id === "027" ? 25 : 50, Math.round(basePct * slot.effectiveMult));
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
  let shopDiscountPct = 0;
  let altMult = 1;
  let altBurstMult = 1;
  let altPrimaryBoost = FULL_ART_PRIMARY_BOOST;
  let luckGainMult = 1;
  let passbookVisible = false;
  let passbookFloor = 0;
  let riskDiceMaxCharges: number = RISK_DICE_CHARGE.ownedMaxCharges;
  let eventProgressMult = 1;
  let eventGaugeThresholdMult = 1;
  let eventPositiveBias = 0;
  let eventRewardMult = 1;
  let widgetSpeedMult = 1;
  let offlineSpeedMult = 1;
  let eggAutoSpeedMult = 1;
  let treasuryCoinMult = 1;
  let treasuryPenalty = 1;
  let bluePlanetTreasuryBonus = 0;
  let mermaidTreasuryBonus = 0;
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
  let villagerCount = 0;
  let villagerCoinUnits = 0;
  let kitonCount = 0;

  // Count active creatures & unmaxed cards for synergy cards (053/598/016)
  const activeSlots = pipeline.slots.filter((s) => s.active);
  const creatureCount = activeSlots.filter((s) => hasCardTag(s.cardId, "creature")).length;
  // Sold and consumed cards still count as discoveries. Hidden GM entries do not.
  const catalog = new Set([...ownedSet, ...(bookState.catalogUnlocked || [])]);
  for (const id of catalog) if (getCatalogCard(id)?.type === "gm") catalog.delete(id);
  const unmaxedCount = activeSlots.filter((s) => !cardLevelOf(bookState, s.cardId).maxed).length;

  for (const slot of activeSlots) {
    const cardId = slot.cardId;
    const isMimicSlot = cardId === "035" && Boolean(slot.mimicCardId);
    const behaviorId = slot.mimicCardId ?? cardId;
    const mult = slot.effectiveMult;
    const lv = slot.effectiveLevel;

    if (cardId === "035") {
      hasChameleon = true;
      if (slot.mimicCardId) {
        const tName = getCatalogCard(slot.mimicCardId)?.name || slot.mimicCardId;
        badges.push({
          id: "buff-035",
          cardId,
          label: `变色龙拟态 · ${tName}`,
          detail: `变色龙猫：固定扩容 +1，并复制「${tName}」主词条`,
          accent: "violet",
          icon: "chameleon",
        });
      }
    }

    const badgeCountBeforeSwitch = badges.length;
    switch (behaviorId) {
      case "000":
        badges.push({ id: `buff-${cardId}`, cardId, label: "支配者祝福 · 全书 +1 阶", detail: "全书出战卡主效果与副词条同步提升 1 阶", accent: "sun", icon: "stamp" });
        break;
      case "001":
        badges.push({ id: `buff-${cardId}`, cardId, label: `密林 · 生物 ×${Number((1 + Math.min(2, mult)).toFixed(2))}`, detail: "一坪的密林：右侧【生物】卡牌效果翻倍", accent: "leaf", icon: "tree" });
        break;
      case "002":
        badges.push({ id: `buff-${cardId}`, cardId, label: "海岸线 · 容量 +4 页", detail: "一坪的海岸线：Book! 容量额外 +4 页", accent: "sea", icon: "pond" });
        break;
      case "010":
        eventPositiveBias += 0.15;
        badges.push({ id: `buff-${cardId}`, cardId, label: "黄金旅游书 · 稀有故事权重 ×1.8", detail: PASSIVE_PRIMARY_EFFECTS["010"], accent: "sun", icon: "dictionary" });
        break;
      case "011": {
        const rewardPct = Math.round(lerpLevel(15, 50, lv, 5) * mult);
        eventPositiveBias += 0.25;
        eventRewardMult += rewardPct / 100;
        markBestEventChoice = true;
        badges.push({ id: `buff-${cardId}`, cardId, label: `天秤 · 正面↑ / 奖励 +${rewardPct}%`, detail: `黄金天秤：提高正面福缘概率、事件奖励 +${rewardPct}% 并高亮最优项`, accent: "sun", icon: "scale" });
        break;
      }
      case "013": {
        passbookVisible = true;
        passbookFloor = Math.max(passbookFloor, Math.min(75, Math.round(passbookFloorForLevel(lv) * mult)));
        badges.push({ id: `buff-${cardId}`, cardId, label: `奇运留底 ${passbookFloor} 点`, detail: `大吉兑现后，奇运积蓄从 ${passbookFloor} 点重新开始`, accent: "sun", icon: "passbook" });
        break;
      }
      case "014": {
        severCap = Math.max(severCap, Math.min(12, lv * 2));
        break;
      }
      case "016": {
        const adjacent = pipeline.slots[slot.index + 1];
        const rightMaxed = adjacent?.active && cardLevelOf(bookState, adjacent.cardId).maxed;
        const bonus = (unmaxedCount * 0.25 + (rightMaxed ? 0.2 : 0)) * mult;
        if (bonus > 0) {
          growthExpMult += bonus;
          badges.push({ id: `buff-${cardId}`, cardId, label: `妖精王 · 成长 +${Math.round(bonus * 100)}%`, detail: PASSIVE_PRIMARY_EFFECTS["016"], accent: "leaf", icon: "bell" });
        }
        break;
      }
      case "019":
        alwaysFlee = true;
        badges.push({ id: `buff-${cardId}`, cardId, label: "游魂枕 · 战斗 100% 逃跑", detail: "遭遇战斗事件可 100% 灵魂脱身安全逃跑", accent: "sky", icon: "bubble" });
        break;
      case "020":
        hasMoodClock = true;
        break;
      case "021":
        hasSkullXray = true;
        seeIntent = true;
        badges.push({ id: `buff-${cardId}`, cardId, label: "骷髅眼镜 · 透视包与意图", detail: "对决看穿意图，拆包前透视卡包最高稀有度光晕", accent: "violet", icon: "camera" });
        break;
      case "024":
        hasIfTvPreview = true;
        badges.push({ id: `buff-${cardId}`, cardId, label: "如果电视 · 预览换台", detail: "开启事件前预览性质（正面/负面/战斗）并可换台 1 次", accent: "sky", icon: "tv" });
        break;
      case "025":
        riskDiceMaxCharges = Math.max(
          riskDiceMaxCharges,
          RISK_DICE_CHARGE.ownedMaxCharges + Math.max(0, Math.floor(Number(slot.subMods.capacityBonus) || 0)),
        );
        break;
      case "026":
        widgetSpeedMult += 0.15 * mult;
        offlineSpeedMult += 0.5 * mult;
        badges.push({ id: `buff-${cardId}`, cardId, label: `小矮人 · 离线 +${Math.round(50 * mult)}%`, detail: `七个工作小矮人：离线挂机提速 +${Math.round(50 * mult)}%，在线 +${Math.round(15 * mult)}%`, accent: "leaf", icon: "bell" });
        break;
      case "027": {
        const { pct } = ticketDiscount(slot)!;
        shopDiscountPct += pct;
        badges.push({ id: `buff-${cardId}`, cardId, label: `通行券 · 减价 ${pct}%`, detail: `万用通行回数券：全店常驻降价 ${pct}%`, accent: "leaf", icon: "ticket" });
        break;
      }
      case "028":
        firstTurnRandomEnemy = true;
        badges.push({ id: `buff-${cardId}`, cardId, label: "遥控器 · 敌首回合乱出", detail: "猎人对决对手第 1 回合神志恍惚随机出牌", accent: "coral", icon: "dial" });
        break;
      case "034":
        stealChooseCard = true;
        badges.push({ id: `buff-${cardId}`, cardId, label: "万能问卷 · 偷牌自选", detail: "猎人对决使用偷牌咒语时可在对方页面自选 1 张", accent: "sea", icon: "survey" });
        break;
      case "047": {
        const speedBonus = Math.min(0.5, 0.35 * mult);
        widgetSpeedMult += speedBonus;
        badges.push({ id: `buff-${cardId}`, cardId, label: `睡眠少女 · 产速 +${Math.round(speedBonus * 100)}%`, detail: `定时与长蓄力加速 +${Math.round(speedBonus * 100)}%，离线储格翻倍`, accent: "violet", icon: "watch" });
        break;
      }
      case "048":
        badges.push({ id: `buff-${cardId}`, cardId, label: `香气少女 · 右2张 +${Math.min(200, Math.round(lerpLevel(30, 40, lv, 5) * mult))}%`, detail: "从左往右，使右侧 2 张卡牌数值效果大幅提升", accent: "pink", icon: "spring" });
        break;
      case "049": {
        // Simplified 掌上人鱼: pure passive treasury gold boost (+20%..+28%, amplified by 001 up to +80%!)
        const rawBonus = (lerpLevel(20, 28, lv, 5) / 100) * mult;
        const bonus = Math.min(rawBonus, MERMAID_TREASURY_BONUS_CAP - mermaidTreasuryBonus);
        mermaidTreasuryBonus += bonus;
        treasuryCoinMult += bonus;
        const bonusPct = Math.round(bonus * 100);
        badges.push({ id: `buff-${cardId}`, cardId, label: `人鱼歌声 · 产金 +${bonusPct}%`, detail: `掌上人鱼 Lv.${lv}：全书秘宝金币收益 +${bonusPct}%`, accent: "sea", icon: "mermaid" });
        break;
      }
      case "050": {
        // Simplified 掌上恐龙: pure passive unowned new-card weight (×1.4..×2.0, doubled by 001!)
        const factor = Number((1 + (lerpLevel(1.4, 2.0, lv, 5) - 1) * mult).toFixed(2));
        unownedWeightMult *= factor;
        badges.push({ id: `buff-${cardId}`, cardId, label: `恐龙进化 · 新卡 ×${factor}`, detail: `掌上恐龙 Lv.${lv}：拆包未收录新卡权重 ×${factor}`, accent: "leaf", icon: "dino" });
        break;
      }
      case "054": {
        const pct = Math.round(lerpLevel(30, 80, lv, 5) * mult);
        subAffixAwakenMult += pct / 100;
        badges.push({ id: `buff-${cardId}`, cardId, label: `凤蝶 · 副词条 +${pct}%`, detail: `千年凤蝶：抽卡觉醒 A/S/SS 副词条率 +${pct}%`, accent: "pink", icon: "butterfly" });
        break;
      }
      case "057":
        walletProtect = true;
        badges.push({ id: `buff-${cardId}`, cardId, label: "藏身处 · 扩容+2 / 护钱包", detail: "Book! 容量额外 +2 页，对决保护钱袋不被顺走金币", accent: "sun", icon: "pouch" });
        break;
      case "073":
        hasDarkJade = true;
        badges.push({ id: `buff-${cardId}`, cardId, label: "黑暗翡翠 · 灾祸转横财", detail: "遭遇负面惩罚/大凶/受损时反赚横财", accent: "leaf", icon: "pouch" });
        break;
      case "075":
        hasAlexandrite = true;
        badges.push({ id: `buff-${cardId}`, cardId, label: "变色石 · 高能奇遇", detail: "岛屿事件升级为高波动变色奇遇", accent: "violet", icon: "dice" });
        break;
      case "077": {
        const factor = Number((1 + (lerpLevel(1.4, 2.0, lv, 5) - 1) * mult).toFixed(2));
        altMult *= factor;
        badges.push({ id: `buff-${cardId}`, cardId, label: `绿宝石 · 异画 ×${factor}`, detail: `召唤美的绿宝石：全幅异画率 ×${factor}，付费包出异画赠 1 张稀有券`, accent: "leaf", icon: "spring" });
        break;
      }
      case "081": {
        const dexBlocks = Math.floor(catalog.size / 20);
        const bonus = Math.min(dexBlocks * 0.06 * mult, BLUE_PLANET_TREASURY_BONUS_CAP - bluePlanetTreasuryBonus);
        bluePlanetTreasuryBonus += bonus;
        treasuryCoinMult += bonus;
        badges.push({ id: `buff-${cardId}`, cardId, label: `蓝色行星 · 宝石 ×${Number((1 + Math.min(2, mult)).toFixed(2))}`, detail: `增强右侧【宝石】效果，图鉴产金 +${Math.round(bonus * 100)}%（合计上限 +48%）`, accent: "sky", icon: "pond" });
        break;
      }
      case "082":
        counterOnSteal = true;
        counterStunOnSteal = true;
        eventProgressMult += 0.1;
        badges.push({ id: `buff-${cardId}`, cardId, label: "天罚之杖 · 被偷反抢眩晕", detail: "对决被偷袭时反抢最稀有卡并震晕对手（破绽时反杀），旅途推进 +10%", accent: "coral", icon: "scale" });
        break;
      case "083":
        ignoreWall = true;
        hasTrueSword = true;
        eventProgressMult += 0.1;
        badges.push({ id: `buff-${cardId}`, cardId, label: "真实之剑 · 无视防壁", detail: "对决进攻无视对手防壁，事件中自动识破假货，旅途推进 +10%", accent: "sky", icon: "scale" });
        break;
      case "084":
        hasPaladin = true;
        badges.push({ id: `buff-${cardId}`, cardId, label: "圣骑士 · 弹凶 / 反射", detail: "反弹风险骰大凶，对决防壁升级为反射。节奏对决念气上限 +1（3→4）", accent: "leaf", icon: "scale" });
        break;
      case "085":
        startShields += 2;
        immuneEventNegative = true;
        badges.push({ id: `buff-${cardId}`, cardId, label: "替身之铠 · 开局 2 盾", detail: "对决开局自带 2 层免伤念甲防盾，免疫事件盗窃", accent: "sky", icon: "scale" });
        break;
      case "087":
        immuneTeleport = true;
        fortressStart = true;
        eventProgressMult += 0.1;
        badges.push({ id: `buff-${cardId}`, cardId, label: "信念之盾 · 坚牢护赃", detail: "对决免疫左迁且战利品袋全程坚牢不掉，旅途推进 +10%", accent: "sun", icon: "scale" });
        break;
      case "088":
        startStun = true;
        firstStrikeIgnoreWall = true;
        eventProgressMult += 0.1;
        badges.push({ id: `buff-${cardId}`, cardId, label: "大金槌 · 开局震晕", detail: "对决开局震晕对手 1 回合且首回合破壁，旅途推进 +10%", accent: "coral", icon: "scale" });
        break;
      case "090":
        rememberOpponents = true;
        revealCards = Math.max(revealCards, 2);
        badges.push({ id: `buff-${cardId}`, cardId, label: "记忆之盔 · 透视底牌", detail: "对决开局透视 2 张底牌，遭遇宿敌全明牌", accent: "violet", icon: "camera" });
        break;
      case "091":
        doubleCastDuel = true;
        badges.push({ id: `buff-${cardId}`, cardId, label: "模型王 · 单回合双施法", detail: "对决中每回合可连打 2 张咒语卡", accent: "coral", icon: "forge" });
        break;
      case "094":
        stealPriorityRare = true;
        stealCount = Math.max(stealCount, lv >= 3 ? 2 : 1);
        eventProgressMult += 0.1;
        badges.push({ id: `buff-${cardId}`, cardId, label: lv >= 3 ? "盗贼之剑 · 稀有双偷" : "盗贼之剑 · 偷牌锁稀有", detail: lv >= 3 ? "偷牌直取最稀有且单次偷 2 张，旅途推进 +10%" : "偷牌直取对手最稀有卡（Lv.3 起偷 2 张），旅途推进 +10%", accent: "coral", icon: "scale" });
        break;
      case "095":
        hideStart = true;
        alwaysFlee = true;
        eventProgressMult += 0.1;
        badges.push({ id: `buff-${cardId}`, cardId, label: "秘密斗篷 · 暗幕 / 必逃", detail: "对决开局展开 2 回合暗幕且 100% 撤离，旅途推进 +10%。节奏对决每段第 5 招前额外回 1 格念气，每段限一次", accent: "violet", icon: "bubble" });
        break;
      case "099": {
        const extra = Math.round(2 * mult);
        storageCapBonus += extra;
        badges.push({ id: `buff-${cardId}`, cardId, label: `熊猫管家 · 存量上限 +${extra}`, detail: `定时产出储存上限 +${extra}，点「代领」一键收取并温养奇蛋`, accent: "sun", icon: "bell" });
        break;
      }
      case "101": {
        // Match the existing minimum gauge size in journeyGaugeMax.
        const reduction = Math.min(50, Math.round(20 * mult));
        eventGaugeThresholdMult = Math.max(0.5, eventGaugeThresholdMult * (1 - reduction / 100));
        badges.push({ id: `buff-${cardId}`, cardId, label: `详细地图 · 旅途门槛 -${reduction}%`, detail: `岛屿旅途所需进度降低 ${reduction}%`, accent: "leaf", icon: "parcel" });
        break;
      }
      case "102":
      case "110": {
        const { pct } = ticketDiscount(slot)!;
        shopDiscountPct += pct;
        const invite = behaviorId === "110";
        if (invite) hasRulerInvite = true;
        const label = invite ? "支配者邀请" : "兑换券";
        badges.push({ id: `buff-${cardId}`, cardId, label: `${label} · 减价 ${pct}%`, detail: `${label}：全店卡包减价 ${pct}%` + (invite ? "，利梅罗支配者问答大会享 1 次答错豁免换题" : ""), accent: "sun", icon: "ticket" });
        break;
      }
      case "263":
        villagerCount += 1;
        villagerCoinUnits += mult;
        break;
      case "266": {
        const { pct } = ticketDiscount(slot)!;
        shopDiscountPct += pct;
        badges.push({ id: `buff-${cardId}`, cardId, label: `通行票 · 减价 ${pct}%`, detail: `通行票：全店卡包减价 ${pct}%`, accent: "leaf", icon: "ticket" });
        break;
      }
      case "598":
        startWolfWeaken = Math.min(3, startWolfWeaken + Math.max(0, creatureCount - 1));
        break;
      case "7018":
        kitonCount += mult;
        break;
      case "unnumbered-cursed-statue-of-lady-luck":
        hasCursedStatue = true;
        break;
      case "unnumbered-non-beckoning-cat": {
        const factor = Number((1 + 0.45 * mult).toFixed(2));
        altMult *= factor;
        if (!hasBigRock) treasuryPenalty *= 0.85;
        badges.push({ id: `buff-${cardId}`, cardId, label: `不招财猫 · 异画 ×${factor}`, detail: `金币 -15%，全幅异画率 ×${factor}`, accent: "pink", icon: "spring" });
        break;
      }
      case "unnumbered-holy-golden-flag":
        duelCoinMult += 0.25 * mult;
        eventProgressMult += 0.1;
        badges.push({ id: `buff-${cardId}`, cardId, label: `神圣金旗 · 胜战金币 +${Math.round(25 * mult)}%`, detail: `对决获胜时，战斗结算金币 +${Math.round(25 * mult)}%，旅途推进 +10%`, accent: "sun", icon: "stamp" });
        break;
      case "unnumbered-white-spear-of-glory":
        firstStrikePierce = true;
        eventProgressMult += 0.1;
        badges.push({ id: `buff-${cardId}`, cardId, label: "荣耀白枪 · 静音破壁", detail: "对决首回合进攻必破防壁且首偷不加警戒，旅途推进 +10%", accent: "sky", icon: "scale" });
        break;
      default: {
        // Hatched Master Eggs (037–045): clean single-dimension master buffs!
        if (EGG_SET.has(behaviorId) && behaviorId !== "007") {
          const wBehavior = bookState.widgets?.[behaviorId];
          const hatched = Boolean(wBehavior?.hatched || cardLevelOf(bookState, behaviorId).maxed);
          if (hatched && EGG_AWAKE_BUFFS[behaviorId]) {
            const awake = EGG_AWAKE_BUFFS[behaviorId];
            badges.push({ id: `buff-egg-${behaviorId}`, cardId, label: awake.label, detail: awake.detail, accent: awake.accent, icon: "egg" });
            if (behaviorId === "037") widgetSpeedMult += 0.25; // -20% cooldown
            if (behaviorId === "038") altPrimaryBoost = 0.25;
            if (behaviorId === "041") eventProgressMult += 0.4;
            if (behaviorId === "042") growthExpMult += 0.5;
            if (behaviorId === "043") probEffectMult *= 1.5;
            if (behaviorId === "044") extraDrawChance += 0.2;
            if (behaviorId === "045") {
              shopDiscountPct += 10;
              treasuryCoinMult += 0.15;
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
      shopDiscountPct += 10;
      eventRewardMult += 0.35;
    } else if (ov.kind === "vigor_double_trigger") {
      doubleTriggerChance = 1;
    } else if (ov.kind === "muscle_duel_boost") {
      muscleDuelBoost = true;
    } else if (ov.kind === "pheromone_extra_draw") {
      guaranteedExtraDraw = true;
    }
  }

  const cardDiscountPct = Math.min(50, shopDiscountPct);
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
  }

  // Apply 043 Gambler Egg probability multiplier cleanly
  extraDrawChance = Math.min(0.95, extraDrawChance * probEffectMult);
  doubleTriggerChance = Math.min(1, doubleTriggerChance * probEffectMult);

  return {
    pipeline,
    auraLinks: pipeline.auraLinks,
    badges,
    catalogCount: catalog.size,
    cardDiscountPct,
    shopDiscountPct: Math.max(cardDiscountPct, bestPackCoupon(tempBuffs, null, now).pct),
    altMult: Number(altMult.toFixed(3)),
    altBurstMult: Number(altBurstMult.toFixed(3)),
    altPrimaryBoost,
    luckGainMult: Number(luckGainMult.toFixed(3)),
    passbookVisible,
    passbookFloor,
    riskDiceMaxCharges,
    eventProgressMult: Number(eventProgressMult.toFixed(3)),
    eventGaugeThresholdMult: Number(eventGaugeThresholdMult.toFixed(3)),
    eventPositiveBias: Number(eventPositiveBias.toFixed(3)),
    eventRewardMult: Number(eventRewardMult.toFixed(3)),
    widgetSpeedMult: Number(widgetSpeedMult.toFixed(3)),
    offlineSpeedMult: Number(offlineSpeedMult.toFixed(3)),
    eggAutoSpeedMult: Number(eggAutoSpeedMult.toFixed(3)),
    treasuryCoinMult: Number((treasuryCoinMult * treasuryPenalty).toFixed(3)),
    unownedWeightMult: Number(unownedWeightMult.toFixed(3)),
    extraDrawChance: Number(extraDrawChance.toFixed(3)),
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
    villagerCount,
    villagerCoinUnits: Number(villagerCoinUnits.toFixed(3)),
    kitonCount,
  };
}

function widgetDoubleChance(
  buffs: EvaluatedBuffModifiers,
  slot: BookPipelineSlotResult | undefined,
  fortune = slot?.subMods.fortuneChance ?? 0,
): number {
  const local = fortune + (slot?.extraDoubleChance ?? 0) + (slot?.retriggerChance ?? 0);
  return Math.min(1, local * buffs.probEffectMult + buffs.doubleTriggerChance);
}

function taxCap(level: number): number {
  return 200 + (level - 1) * 30;
}

// 089 scales the rebate rate, not the level cap. Preview, housekeeper and
// collection must use the same effective level and the same rounding.
function taxGauntletQuote(entry: WidgetStateEntry, level: number, effectiveMult: number) {
  const legacy = Math.max(0, Math.floor(Number(entry.custom?.taxCoins) || 0));
  const paid = Math.max(0, Number(entry.custom?.taxPaid) || 0);
  const carry = Math.max(0, Number(entry.custom?.taxRemainder) || 0);
  const pending = pendingReturn(entry);
  const multiplier = Math.max(1, effectiveMult);
  const ratePct = ECONOMY.taxBasePct + ECONOMY.taxBonusPct * (1 - 1 / multiplier);
  const refund = paid * (ratePct / 100) + carry;
  const whole = Math.floor(refund + 1e-8);
  const cap = taxCap(level);
  // Cap the new accrual first. Already earned credit cannot be amplified or
  // erased when switching to a lower-level preset before collecting it.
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
  "022", "046", "009", "069", "093", "078", "673", "089",
]);

function isWineSpringFull(
  bookState: WidgetEngineBookState,
  buffEval: EvaluatedBuffModifiers,
  now: number,
  altSet: Set<string>,
): boolean {
  const slot = buffEval.pipeline.byCardId.get("006");
  if (!slot?.active) return false;
  const manifestItem = getWidgetManifest("006");
  if (!manifestItem) return false;
  const entry = bookState.widgets?.["006"];
  const subMods = slot.subMods ?? evaluateCardSubAffixMods(bookState.v5Affixes?.["006"] as never, altSet.has("006"));
  const effectiveSpeed = buffEval.widgetSpeedMult * (slot.localSpeedMult ?? subMods.hasteMult);
  const interval = Math.max(30_000, Math.round(manifestItem.cooldownMs / Math.max(0.5, effectiveSpeed)));
  const anchor = Number(entry?.accrualAt) || now;
  const baseCharges = Math.max(0, Math.floor(Number(entry?.charges) || 0));
  const stage = Math.min(6, Math.floor(Math.max(0, now - anchor) / interval) + baseCharges);
  return stage >= 6;
}

function isMasterEggWarmable(
  bookState: WidgetEngineBookState,
  cardId: string,
  buffEval: EvaluatedBuffModifiers,
  now: number,
  altSet: Set<string>,
): boolean {
  if (!EGG_SET.has(cardId) || cardId === "007") return false;
  const slot = buffEval.pipeline.byCardId.get(cardId);
  if (!slot?.active) return false;
  const lvInfo = cardLevelOf(bookState, cardId);
  const entry = bookState.widgets?.[cardId];
  if (entry?.hatched || lvInfo.maxed) return false;
  if ((Number(entry?.cooldownUntil) || 0) > now) return false;
  const curProg = Math.floor(Number(entry?.progress) || 0);
  return curProg < 12;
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
    if (cid === "006") {
      if (isWineSpringFull(bookState, buffEval, now, altSet)) claimable += 1;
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
      const effectiveSpeed = buffEval.widgetSpeedMult * (slot.localSpeedMult ?? subMods.hasteMult);
      const interval = Math.max(30_000, Math.round(m.cooldownMs / Math.max(0.5, effectiveSpeed)));
      const anchor = Number(entry?.accrualAt) || now;
      const baseCharges = Math.max(0, Math.floor(Number(entry?.charges) || 0));
      const charges = Math.min(maxCharges, baseCharges + Math.floor(Math.max(0, now - anchor) / interval));
      if (charges > 0) claimable += 1;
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

/** Evaluates live visual views for every widget card in `cardIds` (defaults to `bookState.deck`). */
export function evaluateWidgetViews(
  bookState: WidgetEngineBookState,
  ctx: WidgetEngineContext & { cardIds?: string[] } = {},
): WidgetRuntimeView[] {
  const now = Number.isFinite(Number(ctx.now)) ? Number(ctx.now) : Date.now();
  const targetIds = ctx.cardIds ?? (Array.isArray(bookState.deck) ? bookState.deck.map(String) : []);
  const altSet = toSet(ctx.altCardIds);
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

    const effectiveSpeed = buffEval.widgetSpeedMult * (slot?.localSpeedMult ?? subMods.hasteMult);
    const viewEffMult = slot?.effectiveMult ?? (hasAlt ? 1 + buffEval.altPrimaryBoost : 1) * subMods.amplifyMult;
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
    const hatched = Boolean(entry.hatched || (EGG_SET.has(cardId) && cardId !== "007" && lvInfo.maxed));

    if (isConsumableCard(cardId)) {
      const spec = CONSUMABLE_SPECS[cardId];
      const stock = ensureConsumableStock(bookState, cardId, {
        capacityBonus: subMods.capacityBonus,
        hasAltArt: hasAlt,
        now,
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
        const permanent = permanentSlimmingTargets(bookState.activeOverlays);
        const grantSlotsAvailable =
          permanent.length < MAX_SLIMMING_USES && slimmingActiveSlotCount(bookState.activeOverlays, now) < MAX_SLIMMING_USES;
        progressRatio = maxCharges > 0 ? charges / maxCharges : 0;
        progressLabel =
          permanent.length >= MAX_SLIMMING_USES
            ? `${MAX_SLIMMING_USES}/${MAX_SLIMMING_USES} 已满`
            : `${charges}/${maxCharges}${spec.unitLabel} · ${permanent.length}/${MAX_SLIMMING_USES} 次`;
        ready = !locked && charges > 0 && grantSlotsAvailable;
        status = locked ? "cooldown" : ready ? "ready" : "running";
        statusLine = locked
          ? "在回收屋恢复中"
          : permanent.length >= MAX_SLIMMING_USES
            ? "本档永久减页次数已用完"
            : slimmingActiveSlotCount(bookState.activeOverlays, now) >= MAX_SLIMMING_USES
              ? "旧版瘦身效果仍在生效，等待失效"
              : charges <= 0
                ? `空瓶（0/1），可放回收屋恢复（余 ${MAX_SLIMMING_USES - permanent.length} 次额度）`
                : `还能永久减页 ${MAX_SLIMMING_USES - permanent.length} 次`;
        actionLabel = locked ? "恢复中" : permanent.length >= MAX_SLIMMING_USES ? "已用完" : charges <= 0 ? "待恢复" : spec.actionLabel;
      } else if (cardId === PHEROMONE_CARD_ID) {
        const activePacks =
          bookState.activeOverlays
            ?.filter((o) => o.kind === "pheromone_extra_draw" && (o.chargesLeft ?? 0) > 0)
            .reduce((sum, o) => sum + Math.floor(Number(o.chargesLeft) || 0), 0) || 0;
        progressRatio = maxCharges > 0 ? charges / maxCharges : 0;
        progressLabel = `${charges}/${maxCharges}${spec.unitLabel}`;
        ready = !locked && charges > 0;
        status = locked ? "cooldown" : ready ? "ready" : "running";
        statusLine = locked
          ? "在回收屋恢复中"
          : charges <= 0
            ? activePacks > 0
              ? `生效中（余 ${activePacks} 包）· 空瓶可放回收屋恢复`
              : "空瓶（0/1），可放回收屋缓慢恢复"
            : activePacks > 0
              ? `生效中（余 ${activePacks} 包）· 可再喷洒 1 瓶`
              : `满瓶就绪，下 ${PHEROMONE_PACKS_PER_BOTTLE} 包必多开 1 张`;
      }
    } else if (cardId === "007") {
      // Simplified 007 Pregnancy Stone: 12h cycle -> random A/S slot card -> reset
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
      const eggTarget = 12;
      const curProgress = Math.min(eggTarget, Math.floor(Number(entry.progress) || 0));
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
      const baseMs = SANCTUARY_BASE_MS[cardId];
      const elapsed = elapsedForSanctuary(entry, now, effectiveSpeed);
      progressRatio = Math.min(1, elapsed / baseMs);
      ready = elapsed >= baseMs;
      cooldownRemainingMs = ready ? 0 : Math.ceil((baseMs - elapsed) / Math.max(0.5, effectiveSpeed));
      progressLabel = ready ? "就绪" : `${Math.floor(progressRatio * 100)}%`;
      status = ready ? "ready" : "running";
      statusLine = ready ? "蓄满了，可以使用" : "正在慢慢蓄力";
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
      progressRatio = sleep.eligible ? 1 : sleep.alreadyClaimedToday ? 1 : 0.4;
      const sleepPreview = Math.round(sleep.coins * viewEffMult * buffEval.treasuryCoinMult * previewProcMult);
      previewCoins = sleepPreview;
      rawPreviewCoins = sleepPreview;
      progressLabel = sleep.eligible ? `+${sleepPreview}` : sleep.alreadyClaimedToday ? "已领" : "0–7 点";
      ready = sleep.eligible;
      status = ready ? "ready" : "running";
      statusLine = sleep.eligible
        ? `昨夜睡得好，可领 +${sleepPreview} 金币${vigorActive ? "（精力双倍）" : ""}`
        : sleep.statusLine;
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
      statusLine = ready ? `还能掷 ${realCharges} 次` : "筹码回补中";
      if (realCharges < realMax) etaMs = realNextMs;
    } else if (cardId === "022" || cardId === "046" || cardId === "009" || cardId === "069" || cardId === "093" || cardId === "078" || cardId === "673") {
      // 022 explicitly has fixed 3-slot base cap (removed level cap expansion!)
      maxCharges = treasuryCapacity(cardId, buffEval, entry);
      if (cardId === "022") {
        manifestItem = { ...manifestItem, effectLine: `四次元口袋定时攒金币，当前最多存 ${maxCharges} 份` };
      }
      const interval = Math.max(30_000, Math.round(manifestItem.cooldownMs / Math.max(0.5, effectiveSpeed)));
      const anchor = Number(entry.accrualAt) || now;
      const elapsed = Math.max(0, now - anchor);
      charges = Math.min(maxCharges, charges + Math.floor(elapsed / interval));
      const remainder = elapsed % interval;
      progressRatio = charges >= maxCharges ? 1 : (charges + remainder / interval) / maxCharges;
      progressLabel = `${charges}/${maxCharges}`;
      ready = charges > 0;
      status = ready ? "ready" : "running";
      let unitGold = 18;
      if (cardId === "022") unitGold = levelValue("022", viewEffectiveLevel);
      else if (cardId === "046") unitGold = levelValue("046", viewEffectiveLevel) * (ownedSetView.has("unnumbered-gold-dust-girl-guard") ? 1.2 : 1);
      else if (cardId === "009") unitGold = levelValue("009", viewEffectiveLevel);
      else if (cardId === "069") {
        const nextStacks = Math.min(8, Math.floor(Number(entry.custom?.hairStacks) || 0) + 1);
        unitGold = levelValue("069", viewEffectiveLevel) * (1 + nextStacks * 0.1);
      } else if (cardId === "078") {
        const emptyBonus = 1 + Math.min(ECONOMY.sapphireMaxEmpty, Math.max(0, buffEval.pipeline.emptyPages)) * ECONOMY.sapphireEmpty;
        unitGold = levelValue("078", viewEffectiveLevel) * emptyBonus;
      } else if (cardId === "093") {
        const catalogCount = buffEval.catalogCount;
        const catalogValue =
          ECONOMY.catalogFirst * Math.min(catalogCount, ECONOMY.catalogBreak) +
          ECONOMY.catalogLater * Math.max(0, catalogCount - ECONOMY.catalogBreak);
        unitGold = 12 + Math.floor(catalogValue) * levelValue("093", viewEffectiveLevel);
      } else if (cardId === "673") {
        unitGold = levelValue("673", viewEffectiveLevel);
      }
      if (charges > 0) {
        rawPreviewCoins = Math.round(charges * unitGold * viewEffMult * buffEval.treasuryCoinMult * previewProcMult);
        previewCoins = rawPreviewCoins;
      }
      const coinNote = formatProducerCoinNote(previewCoins, vigorActive);
      const soloSapphire = cardId === "078" && buffEval.pipeline.slots.filter((s) => s.active).length === 1;
      statusLine =
        soloSapphire
          ? ready ? `独自出战 · ${coinNote}` : "独自出战，储量上限提高"
          : charges >= maxCharges
            ? `存满了 · ${coinNote}`
            : ready
              ? `攒了 ${charges} 份 · ${coinNote}`
              : "正在攒第一份";
      if (charges < maxCharges) etaMs = interval - remainder;
    } else if (cardId === "006") {
      const stages = 6;
      const interval = Math.max(30_000, Math.round(manifestItem.cooldownMs / Math.max(0.5, effectiveSpeed)));
      const anchor = Number(entry.accrualAt) || now;
      const stage = Math.min(stages, Math.floor(Math.max(0, now - anchor) / interval) + charges);
      charges = stage;
      maxCharges = stages;
      progressRatio = stage / stages;
      progressLabel = `${stage}/${stages} 阶`;
      ready = stage >= 1;
      status = stage >= 2 ? "ready" : "running";
      if (stage >= 1) {
        const ladder = [0, 14, 30, 52, 80, 115, 160];
        rawPreviewCoins = Math.round(ladder[stage] * levelValue("006", viewEffectiveLevel) * viewEffMult * buffEval.treasuryCoinMult * previewProcMult);
        previewCoins = rawPreviewCoins;
      }
      const wineNote = formatProducerCoinNote(previewCoins, vigorActive);
      statusLine = stage >= stages
        ? `陈酿满阶 · ${wineNote}`
        : stage > 0
          ? `陈酿 ${stage} 阶 · ${wineNote}`
          : "新酒入坛中";
      if (stage < stages) etaMs = interval - (Math.max(0, now - anchor) % interval);
    } else if (cardId === "008") {
      const fishCount = Math.max(0, Math.floor(Number(entry.custom?.fishCount) || 0));
      const kitonMult = 1 + 0.5 * buffEval.kitonCount;
      const interval = Math.max(30_000, Math.round(manifestItem.cooldownMs / Math.max(0.5, effectiveSpeed * kitonMult)));
      const anchor = Number(entry.accrualAt) || now;
      const grown = fishCount > 0 ? Math.min(24, fishCount + Math.floor(Math.max(0, now - anchor) / interval) * 2) : 0;
      charges = grown;
      maxCharges = 24;
      progressRatio = grown / 24;
      progressLabel = `${grown} 尾`;
      ready = grown > ECONOMY.pondSeed;
      status = ready ? "ready" : "running";
      if (ready) {
        const pricePerFish = levelValue("008", viewEffectiveLevel) * (ownedSetView.has("1217") ? 1.25 : 1);
        rawPreviewCoins = Math.round((grown - ECONOMY.pondSeed) * pricePerFish * viewEffMult * buffEval.treasuryCoinMult * previewProcMult);
        previewCoins = rawPreviewCoins;
      }
      const pondNote = formatProducerCoinNote(previewCoins, vigorActive);
      statusLine = grown === 0
        ? "空塘，先放鱼苗"
        : grown <= ECONOMY.pondSeed
          ? "鱼苗尚未繁殖，暂不可捕捞"
          : `塘里有 ${grown} 尾鱼 · ${pondNote}`;
      actionLabel = grown === 0 ? "投放鱼苗" : "捕捞鱼群";
      if (fishCount > 0 && grown < 24) etaMs = interval - (Math.max(0, now - anchor) % interval);
    } else if (cardId === "003") {
      const interval = Math.max(30_000, Math.round(manifestItem.cooldownMs / Math.max(0.5, effectiveSpeed)));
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
      const interval = Math.max(30_000, Math.round(manifestItem.cooldownMs / Math.max(0.5, effectiveSpeed)));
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
      const rawPreview = pendingReturn(entry) + Math.round(readyCoins * Math.max(0, viewEffMult * buffEval.treasuryCoinMult * previewProcMult));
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
      ready = true;
      status = grudge >= 3 ? "ready" : "running";
      statusLine = grudge > 0 ? `已蓄 ${grudge} 层怨气` : "还没有怨气";
    } else if (cardId === "102") {
      const ownedSet = toSet(ctx.ownedCardIds);
      const hasAngel = ownedSet.has("017");
      const copies = Math.floor(Number(ctx.collection?.["102|normal"]) || 0) + Math.floor(Number(ctx.collection?.["102|alt"]) || 0);
      const canResonateUpgrade = copies >= 3 && Boolean(angelVoucherUpgrade(bookState, ctx, hasAngel));
      ready = hasAngel || copies >= 3;
      progressRatio = canResonateUpgrade || hasAngel ? 1 : Math.min(1, copies / 3);
      progressLabel = canResonateUpgrade ? "圣息共鸣" : hasAngel ? "可加速" : `${copies}/3 张`;
      status = ready ? "ready" : "running";
      statusLine = canResonateUpgrade
        ? "多张兑换券泛起翡翠微光，似能引动更深层的天使气息…"
        : hasAngel
          ? "消耗一张可为圣息加速，积攒多张或许另有奇迹…"
          : "听说接连使用多张，可能会带来天使的气息…";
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
      progressRatio = 1;
      ready = true;
      status = "ready";
      progressLabel = cardId === "014" ? `最多剪 ${buffEval.severCap} 张` : "";
      statusLine =
        cardId === "035"
          ? slot?.mimicCardId
            ? `正在模仿「${getCatalogCard(slot.mimicCardId)?.name}」`
            : "还没选模仿对象"
          : "随时可以剪";
    } else if (cardId === "056") {
      const lastBig = Math.max(18, Math.floor(Number(bookState.stats?.lastBigCoinGain) || 30));
      const ratio = levelValue("056", viewEffectiveLevel) / 100;
      const baseReplay = Math.min(PHOTO_STUDIO_COIN_CAP, Math.round(lastBig * ratio * viewEffMult));
      rawPreviewCoins = baseReplay * previewProcMult;
      previewCoins = rawPreviewCoins;
      ready = cooldownRemainingMs <= 0;
      status = ready ? "ready" : "cooldown";
      progressRatio = ready ? 1 : Math.max(0, 1 - cooldownRemainingMs / Math.max(1, manifestItem.cooldownMs));
      progressLabel = ready ? `+${previewCoins}` : "冷却";
      statusLine = ready
        ? `已记高光 +${lastBig} · 可复刻 +${previewCoins} 金币${vigorActive ? "（精力双倍）" : ""}`
        : `冷却中 · 已记高光 +${lastBig}`;
    } else if (cardId === "015") {
      const baseWishCoins = Math.min(220, Math.max(90, Math.round(110 * viewEffMult * buffEval.treasuryCoinMult)));
      rawPreviewCoins = baseWishCoins * previewProcMult;
      previewCoins = rawPreviewCoins;
      ready = cooldownRemainingMs <= 0;
      status = ready ? "ready" : "cooldown";
      progressRatio = ready ? 1 : Math.max(0, 1 - cooldownRemainingMs / Math.max(1, manifestItem.cooldownMs));
      progressLabel = ready ? "就绪" : "冷却";
      statusLine = ready
        ? `魔神已就绪 · 财富心愿可领 +${previewCoins} 金币${vigorActive ? "（精力双倍）" : ""}`
        : "冷却中";
    } else if (cardId === "060") {
      const baseParcelCoins = Math.min(90, Math.round(28 * viewEffMult * buffEval.treasuryCoinMult));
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
          statusLine = "暂无待领产出，可直接领管家小费";
        }
      }
    } else if (cardId === "072" && entry.custom?.broken) {
      ready = false;
      status = "cooldown";
      progressRatio = 0;
      progressLabel = "已损坏";
      statusLine = "机器已损坏，请使用「1034 净化」修复";
    } else {
      // Standard cooldown-ready widgets (051, 096, 585, 072, 097, 063, 061)
      ready = cooldownRemainingMs <= 0;
      status = ready ? "ready" : "cooldown";
      progressRatio = ready ? 1 : Math.max(0, 1 - cooldownRemainingMs / Math.max(1, manifestItem.cooldownMs));
      progressLabel = ready ? "就绪" : "冷却";
      statusLine = ready ? "准备好了，可以发动" : "冷却中";
    }

    if (slot?.active === false && !isConsumableCard(cardId)) {
      ready = false;
      status = "cooldown";
      statusLine = "页数不足，调整出战页后恢复";
      progressLabel = "超页";
    }

    views.push({
      cardId,
      manifest: manifestItem,
      level: slot?.effectiveLevel ?? lvInfo.level,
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
      custom: { ...(entry.custom || {}) },
      etaMs: Math.max(0, Math.round(etaMs)),
      ...(previewCoins != null ? { previewCoins } : {}),
      ...(rawPreviewCoins != null ? { rawPreviewCoins } : {}),
      ...(throttled ? { throttled: true } : {}),
      ...(vigorActive && previewCoins != null ? { vigorDoubledPreview: true } : {}),
    });
  }

  return views;
}

function addCopies(
  bookState: WidgetEngineBookState,
  cardId: string,
  amount: number,
  maxLevel: number,
  isEgg: boolean,
): { cardId: string; amount: number; leveledUp: boolean; newLevel: number } {
  if (!bookState.cardExp || typeof bookState.cardExp !== "object") bookState.cardExp = {};
  const prev = Math.max(0, Math.floor(Number(bookState.cardExp[cardId]) || 0));
  const before = computeCardLevelFromExp(prev, maxLevel, isEgg).level;
  const next = prev + Math.max(1, Math.floor(amount));
  const after = computeCardLevelFromExp(next, maxLevel, isEgg).level;
  bookState.cardExp[cardId] = next;
  return { cardId, amount, leveledUp: after > before, newLevel: after };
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
  const solo = cardId === "078" && buffs.pipeline.slots.filter(slot => slot.active).length === 1;
  const base = solo ? ECONOMY.sapphireSoloCharges : cardId === "009" ? 6 : 3;
  const online = base + (buffs.pipeline.byCardId.get(cardId)?.subMods.capacityBonus ?? 0) + buffs.storageCapBonus;
  // Earned offline overflow remains claimable, but never refills while online.
  return Math.max(online, Math.min(Number(entry?.charges) || 0, Number(entry?.custom?.offlineCharges) || 0));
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
  // 026 replaces its online +15% with +50%. Other speed effects apply once.
  const extraSpeed = Math.max(0, (buffs.offlineSpeedMult - 1) * (1 - 0.15 / 0.5));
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
    const extraTime = Math.round(duration * extraSpeed / speed);
    if (id === "004" && state.altMeter?.lastAccrualAt && extraSpeed > 0) {
      const meter = state.altMeter;
      meter.lastAccrualAt = Math.max(1, meter.lastAccrualAt - Math.round(
        Math.max(0, now - Math.max(start, meter.lastAccrualAt)) * extraSpeed / speed));
    } else if (SANCTUARY_BASE_MS[id] && extraSpeed > 0) {
      const paused = Math.max(0, Number(entry.custom?.pausedElapsedMs) || 0);
      entry.custom = { ...entry.custom, pausedElapsedMs: paused + Math.round(duration * extraSpeed * slot.localSpeedMult) };
    } else if (id === "006" || id === "008") {
      if (extraTime) entry.accrualAt = Math.max(1, anchor - extraTime);
    } else if (id !== "089" && PANDA_SIMPLE_TREASURY_IDS.includes(id)) {
      const interval = effectiveShortAccrualIntervalMs(id, state, buffs, altSet);
      const awayInterval = effectiveShortAccrualIntervalMs(id, state, { ...buffs, widgetSpeedMult: speed + extraSpeed }, altSet);
      if (interval <= 0 || awayInterval <= 0) continue;
      const normal = treasuryCapacity(id, buffs);
      const alreadyStored = Math.max(0, Math.floor(Number(entry.charges) || 0));
      const before = Math.max(0, start - anchor);
      const bank = Math.max(alreadyStored, Math.min(normal, alreadyStored + Math.floor(before / interval)));
      const limit = Math.max(bank, normal * (doubleStorage ? 2 : 1));
      const offlineMs = duration + (bank >= normal ? 0 : (before % interval) * awayInterval / interval);
      const charges = Math.min(limit, bank + Math.floor(offlineMs / awayInterval));
      entry.charges = charges;
      entry.accrualAt = charges >= normal ? now : now - Math.floor(offlineMs % awayInterval * interval / awayInterval);
      if (charges > normal) entry.custom = { ...entry.custom, offlineCharges: charges };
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
  const targetSpeed = buffEval.widgetSpeedMult * (targetSlot?.localSpeedMult ?? targetSubMods.hasteMult);
  const extraMult = cid === "008" ? 1 + 0.5 * buffEval.kitonCount : 1;
  return Math.max(30_000, Math.round(cm.cooldownMs / Math.max(0.5, targetSpeed * extraMult)));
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
    const targetSpeed = buffEval.widgetSpeedMult * (targetSlot?.localSpeedMult ?? targetSubMods.hasteMult);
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

  if (cid === "022" || cid === "046" || cid === "009" || cid === "069" || cid === "078" || cid === "093") {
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
    if (fishCount <= 0) return 0;
    const interval = effectiveShortAccrualIntervalMs(cid, bookState, buffEval, altSet);
    if (interval <= 0) return 0;
    const grown = Math.min(24, fishCount + Math.floor(Math.max(0, now - (Number(w?.accrualAt) || now)) / interval) * 2);
    if (grown >= 24) return 0;
    return grown <= ECONOMY.pondSeed ? 2 : 3;
  }

  return 0;
}

export function interactWithWidget(
  bookState: WidgetEngineBookState,
  payload: WidgetInteractionPayload,
  ctx: WidgetEngineContext = {},
): WidgetInteractionResult {
  const now = Number.isFinite(Number(ctx.now)) ? Number(ctx.now) : Date.now();
  const random = typeof ctx.random === "function" ? ctx.random : Math.random;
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

  const ownedSet = toSet(ctx.ownedCardIds);
  const recordedSet = new Set<string>([
    ...ownedSet,
    ...(Array.isArray(bookState.catalogUnlocked) ? bookState.catalogUnlocked.map(String) : []),
  ]);
  const altSet = toSet(ctx.altCardIds);
  const placed = Array.isArray(bookState.deck) ? bookState.deck.map(String) : [];

  // Consumable cards can be used either from Book! or directly from hand if owned
  if (isConsumableCard(cardId)) {
    const buffEval = evaluateActiveBuffs(bookState, ctx);
    const useRes = useConsumableCard(
      bookState,
      { cardId, targetCardId: payload.targetCardId ?? null },
      {
        now,
        ownedCardIds: ownedSet.size > 0 ? ownedSet : new Set(placed),
        altCardIds: altSet,
        collection: ctx.collection,
        growthMult: buffEval.growthExpMult,
      },
    );
    return {
      ok: true,
      cardId,
      action,
      statusText: useRes.statusText,
      soundCue: "buff",
      coinsDelta: 0,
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
  const effectiveSpeed = buffEval.widgetSpeedMult * (slot?.localSpeedMult ?? subMods.hasteMult);
  const cdFactor = Math.max(0.25, 1 / Math.max(0.5, effectiveSpeed));
  const nextCooldown = (ms: number) => now + Math.round(ms * cdFactor);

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
    eventProgressDelta: 15 + subMods.wanderProgress,
    expAwards: [],
    freePacks: {},
    grantedCards: [],
    collectionDelta: [],
    rewards: [],
    ...(doubleProc ? { meta: { doubleProc: true, vigorDoubled: vigorActive } } : {}),
  };

  // Standard cooldown guard for short active widgets
  const bypassCd = new Set([
    "mimic", "repair_start", "repair_peek", "repair_claim", "claim_reservation",
    "pond_stock", "pond_harvest", "feed_gasoline", "exchange",
  ]);
  const isSanctuary = Boolean(SANCTUARY_BASE_MS[cardId] || cardId === "029" || cardId === "036");
  const isMasterEgg = EGG_SET.has(cardId) && cardId !== "007";
  if (!isSanctuary && !isMasterEgg && manifestItem.cooldownMs > 0 && !bypassCd.has(action) && (entry.cooldownUntil || 0) > now) {
    const remainSec = Math.ceil(((entry.cooldownUntil || 0) - now) / 1000);
    throw Object.assign(new Error(`卡片冷却中，剩余 ${remainSec} 秒。`), { code: "WIDGET_ON_COOLDOWN", status: 409 });
  }

  /* ---------- 1. Simplified 007 Pregnancy Stone (12h loop -> random A/S slot card) ---------- */
  if (cardId === "007") {
    const targetMs = SANCTUARY_BASE_MS["007"];
    const elapsed = elapsedForSanctuary(entry, now, effectiveSpeed * buffEval.eggAutoSpeedMult);
    if (elapsed < targetMs) {
      throw Object.assign(new Error("怀孕之石仍在孕育蓄力中，请耐心等待蓄满。"), { code: "SANCTUARY_NOT_READY", status: 409 });
    }
    entry.accrualAt = now;
    entry.custom = { ...(entry.custom || {}), pausedElapsedMs: 0 };
    const candidates = CARD_CATALOG.filter(
      (c) => c.type === "slot" && (c.rank === "A" || c.rank === "S") && !RESERVED_EVENT_CARD_IDS.has(c.id),
    );
    const unowned = candidates.filter((c) => !recordedSet.has(c.id));
    const pool = unowned.length > 0 ? unowned : candidates;
    const picked = pool[Math.floor(random() * pool.length)] || candidates[0];
    result.grantedCards.push({ id: picked.id, variant: "normal" });
    result.collectionDelta.push({ cardId: picked.id, variant: "normal", delta: 1 });
    result.soundCue = "egg";
    result.eventProgressDelta = 30 + subMods.wanderProgress;
    result.statusText = `怀孕之石光芒绽放，诞下指定卡「${picked.name}」！`;
    result.rewards.push({ kind: "pack", amount: 1, label: `诞下 ${picked.name}`, cardId: picked.id });
    result.meta = { unifiedHatchAnimation: true, hatchedKind: "birth_card", bornCardId: picked.id };
    result.activeBuffs = evaluateActiveBuffs(bookState, ctx).badges;
    return result;
  }

  /* ---------- 2. Unified Master Eggs (037–045): shared crack animation + secret diff ---------- */
  if (EGG_SET.has(cardId)) {
    const eggTarget = 12;
    const isAlreadyHatched = Boolean(entry.hatched || lvInfo.maxed);
    if (isAlreadyHatched) {
      result.eventProgressDelta = 0;
      result.statusText = `「${manifestItem.title}」已觉醒：${EGG_AWAKE_BUFFS[cardId]?.label || "大师祝福"}`;
      result.activeBuffs = evaluateActiveBuffs(bookState, ctx).badges;
      return result;
    }
    const curProg = Math.floor(Number(entry.progress) || 0);
    if (curProg >= eggTarget) {
      entry.hatched = true;
      entry.progress = eggTarget;
      entry.cooldownUntil = 0;
      entry.accrualAt = now;
      entry.custom = { ...(entry.custom || {}), pausedElapsedMs: 0 };
      const expAward = addCopies(bookState, cardId, eggTarget, 2, true);
      result.expAwards.push(expAward);
      result.soundCue = "egg";
      result.eventProgressDelta = 30 + subMods.wanderProgress;
      const awake = EGG_AWAKE_BUFFS[cardId];
      result.statusText = `破壳觉醒！揭晓「${awake?.label || manifestItem.title}」`;
      result.rewards.push({ kind: "buff", amount: 1, label: "破壳觉醒!" });
      result.meta = {
        unifiedHatchAnimation: true,
        hatchedKind: "master_egg",
        awakeLabel: awake?.label,
        awakeDetail: awake?.detail,
      };
    } else {
      if ((entry.cooldownUntil || 0) > now) {
        const remainSec = Math.ceil(((entry.cooldownUntil || 0) - now) / 1000);
        throw Object.assign(new Error(`卡片冷却中，剩余 ${remainSec} 秒。`), { code: "WIDGET_ON_COOLDOWN", status: 409 });
      }
      const gain = Math.max(1, Math.round(1 * subMods.growthMult * buffEval.growthExpMult * procMult));
      const nextProg = Math.min(eggTarget, curProg + gain);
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
    // 神隐之洞: 6h -> re-roll 1 card to a strictly higher-tier sub-affix!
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
    let chosen: SubAffix;
    if (norm.unlocked.length === 0) {
      chosen = rollSubAffixV5({ variant: hasTargetAlt ? "alt" : "normal", guaranteed: true, random })!;
    } else {
      // Pick lowest-rank existing affix and upgrade it 1 rank higher (or roll new S/SS if all SS!)
      const upgradable = norm.unlocked.find((a) => a.rank !== "SS");
      if (upgradable) {
        chosen = { id: upgradable.id, rank: upgradeSubAffixRank(upgradable.rank, 1) };
      } else {
        chosen = rollSubAffixV5({ guaranteed: true, highTierOnly: true, excludeIds: norm.unlocked.map((a) => a.id), random })!;
      }
    }
    const merged = mergeRolledSubAffixV5(bookState.v5Affixes[targetId], chosen, hasTargetAlt);
    bookState.v5Affixes[targetId] = merged.entry;
    entry.accrualAt = now;
    entry.custom = { ...(entry.custom || {}), pausedElapsedMs: 0 };
    result.soundCue = "stamp";
    result.statusText = `神隐之洞重铸成功：「${getCatalogCard(targetId)?.name || targetId}」获得 ${chosen.rank} 阶副词条！`;
    result.rewards.push({ kind: "buff", amount: 1, label: `${chosen.rank} 阶升华` });
    result.meta = { craftedAffix: chosen, targetCardId: targetId };
    result.activeBuffs = evaluateActiveBuffs(bookState, ctx).badges;
    return result;
  }

  if (cardId === "012") {
    // 黄金辞典: 8h -> destroy 1 source card (NEVER 022 or repair-locked!) & transfer 1 sub-affix to target card!
    const baseMs = SANCTUARY_BASE_MS["012"];
    if (elapsedForSanctuary(entry, now, effectiveSpeed) < baseMs) {
      throw Object.assign(new Error("黄金辞典蓄力尚未完成。"), { code: "SANCTUARY_NOT_READY", status: 409 });
    }
    const sourceId = String(payload.cardIds?.[0] || "");
    const targetId = String(payload.targetCardId || "");
    const affixId = String(payload.choice || "");
    if (!sourceId || !targetId || sourceId === targetId) {
      throw Object.assign(new Error("请选择一张源卡牌与一张不同的目标卡牌。"), { code: "INVALID_TARGET", status: 400 });
    }
    const targetCard = getCatalogCard(targetId);
    if (!targetCard || !isGameDeckCard(targetCard)) {
      throw Object.assign(new Error("目标卡牌不具备 Book! 词条槽位。"), { code: "INVALID_TARGET", status: 400 });
    }
    if (sourceId === "012") {
      throw Object.assign(new Error("不能销毁「黄金辞典」自身作为源卡牌。"), { code: "INDESTRUCTIBLE_CARD", status: 409 });
    }
    if (INDESTRUCTIBLE_CARD_IDS.has(sourceId)) {
      throw Object.assign(new Error("「脱拉A梦」是岛屿启程伙伴，不能被销毁！"), { code: "INDESTRUCTIBLE_CARD", status: 409 });
    }
    if (isLockedByRepairShop(bookState, sourceId)) {
      throw Object.assign(new Error("该卡牌正在回收屋修复中，无法销毁。"), { code: "CONSUMABLE_LOCKED_REPAIR", status: 409 });
    }
    const srcAffixes = normalizeCardAffixStateV5(bookState.v5Affixes?.[sourceId], altSet.has(sourceId));
    const pickedAffix = affixId
      ? srcAffixes.unlocked.find((a) => a.id === affixId)
      : srcAffixes.unlocked[0];
    if (!pickedAffix) {
      throw Object.assign(new Error("源卡牌没有可转移的非专属副词条。"), { code: "NO_SOURCE_AFFIX", status: 409 });
    }
    const normCopies = Math.max(0, Math.floor(Number(ctx.collection?.[`${sourceId}|normal`]) || 0));
    const altCopies = Math.max(0, Math.floor(Number(ctx.collection?.[`${sourceId}|alt`]) || 0));
    if (normCopies + altCopies <= 0 && !ownedSet.has(sourceId)) {
      throw Object.assign(new Error("未持有该源卡牌。"), { code: "NOT_OWNED", status: 409 });
    }
    // Destroy 1 copy of source card (prefer normal) and transfer affix cleanly
    if (normCopies > 0) result.collectionDelta.push({ cardId: sourceId, variant: "normal", delta: -1 });
    else if (altCopies > 0) result.collectionDelta.push({ cardId: sourceId, variant: "alt", delta: -1 });
    if (normCopies + altCopies <= 1) {
      purgeCardFromAllPresets(bookState, sourceId);
    }
    if (!bookState.v5Affixes) bookState.v5Affixes = {};
    bookState.v5Affixes[targetId] = mergeRolledSubAffixV5(bookState.v5Affixes[targetId], pickedAffix, altSet.has(targetId)).entry;
    // Remove transferred affix from source card; if that emptied equipped while
    // another unlocked affix remains, let normalize auto-equip a remaining one.
    const remUnlocked = srcAffixes.unlocked.filter((a) => a.id !== pickedAffix.id);
    const remEquipped = srcAffixes.equipped.filter((id) => id !== pickedAffix.id);
    bookState.v5Affixes[sourceId] = normalizeCardAffixStateV5(
      {
        unlocked: remUnlocked,
        equipped: remEquipped.length > 0 ? remEquipped : undefined,
      },
      altSet.has(sourceId),
    );
    entry.accrualAt = now;
    entry.custom = { ...(entry.custom || {}), pausedElapsedMs: 0 };
    result.soundCue = "stamp";
    result.statusText = `黄金辞典传承完成：销毁「${getCatalogCard(sourceId)?.name}」，将 ${pickedAffix.rank} 阶词条移至「${getCatalogCard(targetId)?.name}」！`;
    result.rewards.push({ kind: "buff", amount: 1, label: "词条传承成功" });
    result.meta = { transferred: pickedAffix, sourceId, targetId };
    result.activeBuffs = evaluateActiveBuffs(bookState, ctx).badges;
    return result;
  }

  if (cardId === "017") {
    // 大天使的气息: 24h -> turn ANY owned normal card into Full-Art!
    const baseMs = SANCTUARY_BASE_MS["017"];
    if (elapsedForSanctuary(entry, now, effectiveSpeed) < baseMs) {
      throw Object.assign(new Error("大天使的气息仍在凝聚圣光中（可用 102 兑换券加速 50%）。"), { code: "SANCTUARY_NOT_READY", status: 409 });
    }
    const targetId = String(payload.targetCardId || "");
    const targetCard = getCatalogCard(targetId);
    if (!targetCard || targetCard.type === "gm" || !ownedSet.has(targetId)) {
      throw Object.assign(new Error("请选择一张已收录的普通卡牌进行全幅点化。"), { code: "INVALID_TARGET", status: 400 });
    }
    if (RESERVED_EVENT_CARD_IDS.has(targetId)) {
      throw Object.assign(new Error("事件限定卡的异画升级须通过其专属秘境或奇遇觉醒。"), { code: "RESERVED_EVENT_EXCLUSIVE", status: 409 });
    }
    if (altSet.has(targetId)) {
      throw Object.assign(new Error(`「${targetCard.name}」已经拥有全幅异画。`), { code: "ALREADY_ALT", status: 409 });
    }
    result.grantedCards.push({ id: targetId, variant: "alt" });
    result.collectionDelta.push({ cardId: targetId, variant: "alt", delta: 1 });
    if (!Array.isArray(bookState.catalogAltUnlocked)) bookState.catalogAltUnlocked = [];
    if (!bookState.catalogAltUnlocked.includes(targetId)) bookState.catalogAltUnlocked.push(targetId);
    entry.accrualAt = now;
    entry.custom = { ...(entry.custom || {}), pausedElapsedMs: 0 };
    result.soundCue = "egg";
    result.eventProgressDelta = 40 + subMods.wanderProgress;
    result.statusText = `奇迹降临！「${targetCard.name}」被大天使的气息点化为全幅异画！`;
    result.rewards.push({ kind: "pack", amount: 1, label: "点化全幅异画!", cardId: targetId });
    result.meta = { blessedAltCardId: targetId };
    result.activeBuffs = evaluateActiveBuffs(bookState, ctx).badges;
    return result;
  }

  if (cardId === "029") {
    // 强制预约券: specify ANY regular non-S/SS card -> arrive by rarity duration -> 100% guaranteed!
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
    if (!cat || cat.type === "gm" || cat.type === "spell" || cat.rank === "S" || cat.rank === "SS" || RESERVED_EVENT_CARD_IDS.has(cat.id)) {
      throw Object.assign(new Error("强制预约券只能预约常规非 S / SS 卡牌。"), { code: "INVALID_RESERVE_TARGET", status: 400 });
    }
    const rawDuration = reservationDurationByRank(cat.rank);
    const duration = Math.max(2 * MIN_MS, Math.round(rawDuration * cdFactor));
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
    // 给死者的往返明信片: mail 1 duplicate card (NEVER 022!) -> gain 1..4 universal growth copies for target!
    const baseMs = SANCTUARY_BASE_MS["031"];
    if (elapsedForSanctuary(entry, now, effectiveSpeed) < baseMs) {
      throw Object.assign(new Error("往返明信片邮路仍在准备中。"), { code: "SANCTUARY_NOT_READY", status: 409 });
    }
    const mailCardId = String(payload.cardIds?.[0] || "");
    const feedTargetId = String(payload.targetCardId || "");
    if (!mailCardId || INDESTRUCTIBLE_CARD_IDS.has(mailCardId) || isLockedByRepairShop(bookState, mailCardId)) {
      throw Object.assign(new Error("请选择一张可寄出的多余重复卡（不可寄出脱拉A梦或修复中耗材）。"), { code: "INVALID_MAIL_CARD", status: 400 });
    }
    const copies = Math.floor(Number(ctx.collection?.[`${mailCardId}|normal`]) || 0);
    if (copies < 2) {
      throw Object.assign(new Error("仅可寄出持有至少 2 张的重复卡牌，避免误清空收藏。"), { code: "NEED_DUPLICATE", status: 409 });
    }
    const mailRank = getCatalogCard(mailCardId)?.rank || "D";
    const basePoints = mailRank === "SS" ? 4 : mailRank === "S" ? 3 : mailRank === "A" ? 2 : 1;
    const gain = Math.max(1, Math.round(basePoints * effMult * procMult));
    const recipientCard = feedTargetId ? getCatalogCard(feedTargetId) : null;
    const recipient = feedTargetId && ownedSet.has(feedTargetId) && isGameDeckCard(recipientCard) ? feedTargetId : cardId;
    const recipientMaxLv = getWidgetManifest(recipient)?.maxLevel ?? 5;
    result.collectionDelta.push({ cardId: mailCardId, variant: "normal", delta: -1 });
    result.expAwards.push(addCopies(bookState, recipient, gain, recipientMaxLv, EGG_SET.has(recipient)));
    entry.accrualAt = now;
    entry.custom = { ...(entry.custom || {}), pausedElapsedMs: 0 };
    result.soundCue = "stamp";
    result.statusText = `寄出「${getCatalogCard(mailCardId)?.name}」收到回函，「${getCatalogCard(recipient)?.name}」经验 +${gain}！`;
    result.rewards.push({ kind: "exp", amount: gain, label: `回函成长 +${gain}` });
    result.activeBuffs = evaluateActiveBuffs(bookState, ctx).badges;
    return result;
  }

  if (cardId === "036") {
    // 回收屋: lock any damaged or empty consumable (0 <= remaining < max) -> power-scaled recovery -> restore full max!
    const repairTargetId = entry.custom?.repairTargetId ? String(entry.custom.repairTargetId) : null;
    const repairUntil = Number(entry.custom?.repairUntil) || 0;

    if (action === "repair_peek" && repairTargetId && repairUntil > now) {
      // Canon rule: peeking before done ruins the repair and returns the card untouched!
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

    // Start new repair job (supports 0/max empty bottles & single-bottle potions!)
    if (repairTargetId && repairUntil > now) {
      throw Object.assign(new Error("回收屋仍在闭门修复中，请等待完工或推门中止后再放入新卡。"), {
        code: "REPAIR_IN_PROGRESS",
        status: 409,
      });
    }
    const targetId = String(payload.targetCardId || payload.cardIds?.[0] || "");
    if (!isConsumableCard(targetId) || !ownedSet.has(targetId)) {
      throw Object.assign(new Error("请放入一张已持有且有损耗或已用空的【消耗】类卡牌。"), { code: "INVALID_REPAIR_TARGET", status: 400 });
    }
    if (targetId === SLIMMING_POTION_ID && permanentSlimmingTargets(bookState.activeOverlays).length >= MAX_SLIMMING_USES) {
      throw Object.assign(new Error(`「魔女的瘦身药」本档 ${MAX_SLIMMING_USES} 次永久减页额度已用完，无需再恢复。`), {
        code: "SLIMMING_TARGET_LIMIT",
        status: 409,
      });
    }
    const targetSub = evaluateCardSubAffixMods(bookState.v5Affixes?.[targetId] as never, altSet.has(targetId));
    const stock = ensureConsumableStock(bookState, targetId, { capacityBonus: targetSub.capacityBonus })!;
    if (stock.remaining >= stock.max) {
      throw Object.assign(new Error("该消耗卡当前完好无损，无需恢复。"), { code: "CONSUMABLE_FULL", status: 409 });
    }
    const duration = computeRepairDurationMs(targetId, stock.remaining, stock.max, effectiveSpeed);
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
    result.statusText = `已将「${CONSUMABLE_SPECS[targetId].name}」锁入回收屋，预计 ${etaLabel} 恢复（中途勿开门）！`;
    result.rewards.push({ kind: "buff", amount: 1, label: "闭门恢复中" });
    result.activeBuffs = evaluateActiveBuffs(bookState, ctx).badges;
    return result;
  }

  /* ---------- 4. Burst Windows, Real-Time Clock & Signature Widgets ---------- */
  if (cardId === "004") {
    // 美肌温泉: player triggers 10-min Alt-Art burst window!
    const spring = computeAltMeterLive(bookState.altMeter, now, effectiveSpeed);
    if (spring.liveVal < spring.max) {
      throw Object.assign(new Error(`温泉异画值积蓄中（${spring.liveVal}/${spring.max}），蓄满即可开启！`), {
        code: "ALT_METER_NOT_READY",
        status: 409,
      });
    }
    const burstPct = Math.round(levelValue("004", effectiveLevel) * effMult);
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
    // 心度计: real-time midnight-to-7am sleep gold claim!
    const sleep = evaluateSleepClockStatus(bookState, now, ctx.localHour, effectiveLevel);
    if (!sleep.eligible) {
      throw Object.assign(new Error(sleep.statusLine), { code: "SLEEP_CLOCK_NOT_READY", status: 409 });
    }
    const coins = Math.round(sleep.coins * effMult * buffEval.treasuryCoinMult * procMult);
    bookState.sleepClock = {
      lastActionAt: now,
      lastClaimDay: localDateKey(now),
      claimableCoins: 0,
    };
    entry.custom = { ...(entry.custom || {}), lastGoldAward: coins };
    bookState.stats = { ...(bookState.stats || {}), lastBigCoinGain: Math.max(coins, Number(bookState.stats?.lastBigCoinGain) || 0) };
    result.coinsDelta = coins;
    result.soundCue = "coin";
    result.statusText = `早安！昨夜 00:00–07:00 安眠未熬夜，心度计献上 +${coins} 金币${doubleProc ? "（双倍触发！）" : ""}！`;
    result.rewards.push({ kind: "coins", amount: coins, label: `安眠金 +${coins}` });
    result.activeBuffs = evaluateActiveBuffs(bookState, ctx).badges;
    return result;
  }

  if (cardId === "023") {
    // 即兴书: trigger an immediate bonus random island event!
    const interval = Math.max(30_000, Math.round(manifestItem.cooldownMs / Math.max(0.5, effectiveSpeed)));
    const anchor = Number(entry.accrualAt) || now;
    if (now - anchor < interval) {
      throw Object.assign(new Error("即兴书仍在自动书写下一章故事。"), { code: "WIDGET_ON_COOLDOWN", status: 409 });
    }
    entry.accrualAt = now;
    result.soundCue = "stamp";
    result.eventProgressDelta = journeyGaugeMax(bookState.stats?.eventsDone, buffEval.eventGaugeThresholdMult);
    result.statusText = "翻开即兴书新的一页，立刻触发一场额外随机奇遇！";
    result.rewards.push({ kind: "progress", amount: result.eventProgressDelta, label: "额外随机事件!" });
    result.meta = { triggerBonusEvent: true };
    result.activeBuffs = evaluateActiveBuffs(bookState, ctx).badges;
    return result;
  }

  if (cardId === "051") {
    // Simplified 掌上飞龙: single button refresh 1 short card cooldown / accrual cycle (2 when doubled by 001!)
    // Prioritize cards actively on cooldown (003/023/004/cooldownUntil) over partially charged producers,
    // and skip cards that are already ready / at max capacity so they never steal refreshes from 003.
    const refreshCount = effMult >= 1.8 ? 2 : 1;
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
    if (payload.targetCardId && prioritized.includes(String(payload.targetCardId))) {
      pickedTargets.push(String(payload.targetCardId));
    }
    for (const cid of prioritized) {
      if (pickedTargets.length >= refreshCount) break;
      if (!pickedTargets.includes(cid)) pickedTargets.push(cid);
    }
    for (const tid of pickedTargets) {
      const tw = ensureWidgetEntry(bookState, tid, now);
      tw.cooldownUntil = 0;
      if (tid === "004") {
        const meter = bookState.altMeter ?? { value: 0, max: 100, lastAccrualAt: now };
        bookState.altMeter = { ...meter, value: Math.min(meter.max, Math.floor(meter.value) + 35), lastAccrualAt: meter.lastAccrualAt || now };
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
    entry.cooldownUntil = nextCooldown(manifestItem.cooldownMs);
    result.soundCue = "buff";
    result.statusText =
      pickedTargets.length > 0
        ? `掌上飞龙喷吐龙息，立刻刷新 ${pickedTargets.map((t) => `「${getCatalogCard(t)?.name}」`).join("、")} 冷却！`
        : "掌上飞龙巡空振翅，当前暂无冷却中的短周期卡片。";
    result.rewards.push({ kind: "buff", amount: pickedTargets.length || 1, label: `刷新 ${pickedTargets.length || 1} 张卡` });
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
    entry.targetCardId = target;
    result.soundCue = "dial";
    result.eventProgressDelta = 0;
    result.statusText = `变色龙猫已拟态「${getCatalogCard(target)?.name || target}」主词条！`;
    result.activeBuffs = evaluateActiveBuffs(bookState, ctx).badges;
    return result;
  }

  if (cardId === "014") {
    // 断缘之剪: sever cap scales 2 / 4 / 6 / 8 / 10 by card level!
    const targetId = String(payload.targetCardId || "");
    if (!targetId) {
      throw Object.assign(new Error("请选择要剔除或恢复的卡牌。"), { code: "INVALID_SEVER_TARGET", status: 400 });
    }
    const list = Array.isArray(bookState.severed) ? [...bookState.severed] : [];
    const idx = list.indexOf(targetId);
    if (idx >= 0) {
      list.splice(idx, 1);
      result.statusText = `已将「${getCatalogCard(targetId)?.name || targetId}」放回抽卡池`;
    } else {
      if (list.length >= buffEval.severCap) {
        throw Object.assign(new Error(`当前等级断缘之剪最多剔除 ${buffEval.severCap} 张卡。`), { code: "SEVER_LIMIT", status: 409 });
      }
      list.push(targetId);
      result.statusText = `咔嚓！「${getCatalogCard(targetId)?.name || targetId}」已移出抽卡池（${list.length}/${buffEval.severCap}）`;
    }
    bookState.severed = list;
    result.soundCue = "shears";
    result.eventProgressDelta = 0;
    result.activeBuffs = evaluateActiveBuffs(bookState, ctx).badges;
    return result;
  }

  if (cardId === "003") {
    // 涌水之壶: halve all active short card cooldowns & advance accrual timers by half a cycle
    const interval = Math.max(30_000, Math.round(manifestItem.cooldownMs / Math.max(0.5, effectiveSpeed)));
    if (now - (Number(entry.accrualAt) || now) < interval) {
      throw Object.assign(new Error("涌水之壶尚未蓄满 1440L。"), { code: "WIDGET_ON_COOLDOWN", status: 409 });
    }
    const shortAccrualSet = new Set(["022", "046", "009", "069", "078", "093", "006", "008", "023", "059", "004"]);
    let affected = 0;
    for (const cid of deck) {
      if (cid === "003" || PAUSE_PRESERVE_CARD_IDS.has(cid)) continue;
      const w = ensureWidgetEntry(bookState, cid, now);
      let touched = false;
      if ((w.cooldownUntil || 0) > now) {
        w.cooldownUntil = now + Math.round((w.cooldownUntil! - now) * 0.5);
        touched = true;
      }
      if (cid === "004") {
        const meter = bookState.altMeter ?? { value: 0, max: 100, lastAccrualAt: now };
        if (meter.value < meter.max) {
          bookState.altMeter = { ...meter, value: Math.min(meter.max, Math.floor(meter.value) + 20), lastAccrualAt: meter.lastAccrualAt || now };
          touched = true;
        }
      } else if (shortAccrualSet.has(cid)) {
        const targetInterval = effectiveShortAccrualIntervalMs(cid, bookState, buffEval, altSet);
        if (targetInterval > 0) {
          if (cid === "023") {
            // 023 is a single-cycle cooldown widget: halve its remaining effective cooldown
            // (matching cooldownUntil cards) so haste can never push a single pour to 100%.
            const anchor = Math.min(Number(w.accrualAt) || now, now);
            const remaining = Math.max(0, targetInterval - Math.max(0, now - anchor));
            if (remaining > 0) {
              const shaved = Math.min(Math.max(0, remaining - 1), Math.round(remaining * 0.5));
              w.accrualAt = anchor - shaved;
              touched = true;
            }
          } else if (cid !== "008" || Math.floor(Number(w.custom?.fishCount) || 0) > 0) {
            w.accrualAt = Math.min(Number(w.accrualAt) || now, now) - Math.round(targetInterval * 0.5);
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
        ? `倾倒 1440L 清泉，全场 ${affected} 张短周期秘宝冷却缩短一半！`
        : "倾倒 1440L 清泉，当前暂无可加速的短周期秘宝（长蓄力圣殿与奇蛋不受影响）。";
    result.rewards.push({ kind: "buff", amount: affected || 1, label: "短周期冷却缩半!" });
    result.activeBuffs = evaluateActiveBuffs(bookState, ctx).badges;
    return result;
  }

  if (cardId === "054") {
    const powder = Math.floor(Number(entry.custom?.powder) || 0);
    if (powder < 16) {
      throw Object.assign(new Error(`鳞粉不足（${powder}/16），购包即可积蓄。`), { code: "NOT_ENOUGH_POWDER", status: 409 });
    }
    entry.custom = { ...(entry.custom || {}), powder: powder - 16 };
    pushTempBuff(bookState, {
      id: "butterfly-guaranteed-s",
      cardId: "054",
      label: "凤蝶鳞粉 · 下包必 S+ 词条",
      detail: "下一包必觉醒 1 条 S 或 SS 副词条",
      accent: "pink",
      chargesLeft: 1,
      kind: "guaranteed_high_subaffix",
    });
    result.soundCue = "buff";
    result.statusText = "挥撒千年凤蝶鳞粉：下一包必出 S / SS 副词条！";
    result.rewards.push({ kind: "buff", amount: 1, label: "下包必 S+ 词条" });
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
    pushOverlay(bookState, {
      id: "language-school-active",
      cardId: "059",
      kind: "language_school_timer",
      label: `外语学时 · 9折 / 事件+35%`,
      detail: `${storedMin} 分钟内全店 9 折且旅途事件收益 +35%`,
      accent: "sky",
      expiresAt: now + storedMin * MIN_MS,
    });
    result.soundCue = "dial";
    result.statusText = `启动外语计时器（${storedMin} 分钟）：商店 9 折 + 事件收益 +35%！`;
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
      const speed017 = slot017?.active ? buffEval.widgetSpeedMult * (slot017.localSpeedMult ?? 1) : 0;
      const curElapsed017 = elapsedForSanctuary(w017, now, speed017);
      if (curElapsed017 >= SANCTUARY_BASE_MS["017"]) {
        throw Object.assign(new Error("「大天使的气息」已蓄满，请先点化卡牌后再使用兑换券加速。"), {
          code: "SANCTUARY_ALREADY_READY",
          status: 409,
        });
      }
      w017.custom = { ...(w017.custom || {}), pausedElapsedMs: (Number(w017.custom?.pausedElapsedMs) || 0) + 12 * HOUR_MS };
      spendCopies(1);
      result.soundCue = "egg";
      result.statusText = "消耗 1 张兑换券，大天使的气息点化蓄力瞬间推进 +50%！";
      result.rewards.push({ kind: "buff", amount: 50, label: "大天使 +50%" });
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
    entry.custom = { ...(entry.custom || {}), grudge: Math.min(5, prev + 2) };
    result.coinsDelta = -10;
    result.eventProgressDelta = 0;
    result.soundCue = "coin";
    result.statusText = `向复仇商店支付 10 金币加码，怨气增至 ${entry.custom.grudge}/5！`;
    result.rewards.push({ kind: "buff", amount: 2, label: `怨气 ${entry.custom.grudge}/5` });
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
    const gain = pendingReturn(entry) + Math.round(
      roamCoins * Math.max(0, effMult * buffEval.treasuryCoinMult * procMult),
    );
    entry.custom = { ...(entry.custom || {}), roamCoins: 0, pendingReturn: 0 };
    result.coinsDelta = gain;
    result.eventProgressDelta = 0;
    result.soundCue = "coin";
    result.statusText = `收下流浪红宝石旅途巨款 +${gain} 金币${doubleProc ? "（双倍触发！）" : ""}！`;
    result.rewards.push({ kind: "coins", amount: gain, label: `+${gain} 金币` });
    bookState.stats = { ...(bookState.stats || {}), lastBigCoinGain: Math.max(gain, Number(bookState.stats?.lastBigCoinGain) || 0) };
    result.activeBuffs = evaluateActiveBuffs(bookState, ctx).badges;
    return result;
  }

  if (cardId === "096") {
    // 千里眼之蛇: feed duplicate C+ card (NEVER 022!) -> spit out 1015 念视 (2 if doubled by 001!)
    const feedId = String(payload.targetCardId || "");
    if (!feedId || INDESTRUCTIBLE_CARD_IDS.has(feedId) || isLockedByRepairShop(bookState, feedId)) {
      throw Object.assign(new Error("请选择一张多余的重复卡牌投喂千里眼之蛇。"), { code: "INVALID_FEED", status: 400 });
    }
    const copies = Math.floor(Number(ctx.collection?.[`${feedId}|normal`]) || 0);
    if (copies < 2) {
      throw Object.assign(new Error("仅可投喂至少持有 2 张的重复卡牌。"), { code: "NEED_DUPLICATE", status: 409 });
    }
    const spitCount = effMult >= 1.8 ? 2 : 1;
    result.collectionDelta.push({ cardId: feedId, variant: "normal", delta: -1 });
    for (let k = 0; k < spitCount; k += 1) {
      result.grantedCards.push({ id: "1015", variant: "normal" });
      result.collectionDelta.push({ cardId: "1015", variant: "normal", delta: 1 });
    }
    entry.cooldownUntil = nextCooldown(manifestItem.cooldownMs);
    result.soundCue = "buff";
    result.statusText = `千里眼之蛇吞下重复卡，吐出 ${spitCount} 张「1015 念视」咒语！`;
    result.rewards.push({ kind: "spell", amount: spitCount, label: `念视 ×${spitCount}` });
    result.activeBuffs = evaluateActiveBuffs(bookState, ctx).badges;
    return result;
  }

  if (cardId === "098") {
    const silver = Math.floor(Number(entry.custom?.silver) || 0);
    if (silver < 100) {
      throw Object.assign(new Error(`银盆白银不足（${silver}/100）。`), { code: "NOT_ENOUGH_SILVER", status: 409 });
    }
    entry.custom = { ...(entry.custom || {}), silver: silver - 100 };
    if (payload.choice === "growth_bottle" || payload.choice === "exp") {
      const target = String(payload.targetCardId || deck[0] || "022");
      const pts = Math.max(1, Math.round(2 * effMult));
      const tMax = getWidgetManifest(target)?.maxLevel ?? 5;
      result.expAwards.push(addCopies(bookState, target, pts, tMax, EGG_SET.has(target)));
      result.statusText = `银犬炼银换得万能成长瓶，「${getCatalogCard(target)?.name}」经验 +${pts}！`;
      result.rewards.push({ kind: "exp", amount: pts, label: `成长 +${pts}` });
    } else {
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
    // 疯狂博士整形机: 95% re-roll A/S/SS affix, 5% funny fail, 1% broken (fixable by 1034 净化)
    if (entry.custom?.broken) {
      throw Object.assign(new Error("整形机器已损坏！请使用「1034 净化」咒语一键修复。"), { code: "MACHINE_BROKEN", status: 409 });
    }
    const targetId = String(payload.targetCardId || "");
    const targetCard = getCatalogCard(targetId);
    if (!targetId || !ownedSet.has(targetId) || !targetCard || !isGameDeckCard(targetCard)) {
      throw Object.assign(new Error("请选择一张拥有 Book! 词条的卡牌进入整形手术室。"), { code: "INVALID_TARGET", status: 400 });
    }
    const roll = random();
    entry.cooldownUntil = nextCooldown(manifestItem.cooldownMs);
    if (roll >= 0.99) {
      entry.custom = { ...(entry.custom || {}), broken: true };
      result.soundCue = "dial";
      result.statusText = "轰隆！触发 1% 机器损坏，需用「1034 净化」修复！";
      result.meta = { outcome: "broken" };
    } else if (roll >= 0.94) {
      result.soundCue = "dial";
      result.statusText = "哎呀！触发 5% 手术失手，贴上了滑稽纱布，下次再来吧。";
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
    // 任性魔神: 3 wishes
    const choice = String(payload.choice || "coins");
    if (choice === "pack") {
      entry.cooldownUntil = nextCooldown(manifestItem.cooldownMs);
      result.freePacks.rare = 1;
      result.statusText = "任性魔神打了个响指，赐下 1 张稀有包券！";
      result.rewards.push({ kind: "pack", amount: 1, label: "稀有包券 ×1" });
    } else if (choice === "card") {
      const plan = resolveGenieCardWishPlan(bookState, ownedSet, altSet);
      if (plan.tier === "exhausted" || plan.pool.length === 0) {
        throw Object.assign(
          new Error("常规图鉴与对应全幅异画均已集齐（剩余限定卡需通过岛屿奇遇获取），请改选稀有包券或财富金币。"),
          { code: "GENIE_NO_UNOWNED_CARD", status: 409 },
        );
      }
      entry.cooldownUntil = nextCooldown(manifestItem.cooldownMs);
      const picked = plan.pool[Math.floor(random() * plan.pool.length)];
      if (!Array.isArray(bookState.catalogUnlocked)) bookState.catalogUnlocked = [];
      if (!bookState.catalogUnlocked.includes(picked.id)) bookState.catalogUnlocked.push(picked.id);
      if (plan.tier === "alt") {
        if (!Array.isArray(bookState.catalogAltUnlocked)) bookState.catalogAltUnlocked = [];
        if (!bookState.catalogAltUnlocked.includes(picked.id)) bookState.catalogAltUnlocked.push(picked.id);
        result.grantedCards.push({ id: picked.id, variant: "alt" });
        result.collectionDelta.push({ cardId: picked.id, variant: "alt", delta: 1 });
        result.statusText = `任性魔神变出一张未收录全幅异画「${picked.name}」！`;
        result.rewards.push({ kind: "pack", amount: 1, label: `${picked.name} · 全幅异画`, cardId: picked.id });
        result.meta = { genieWishTier: "alt", grantedCardId: picked.id, variant: "alt" };
      } else {
        result.grantedCards.push({ id: picked.id, variant: "normal" });
        result.collectionDelta.push({ cardId: picked.id, variant: "normal", delta: 1 });
        if (plan.tier === "slot") {
          result.statusText = `任性魔神变出一张未收录指定卡「${picked.name}」！`;
          result.rewards.push({ kind: "pack", amount: 1, label: picked.name, cardId: picked.id });
          result.meta = { genieWishTier: "slot", grantedCardId: picked.id, variant: "normal" };
        } else {
          result.statusText = `任性魔神变出一张未收录非指定卡「${picked.name}」！`;
          result.rewards.push({ kind: picked.type === "spell" ? "spell" : "pack", amount: 1, label: picked.name, cardId: picked.id });
          result.meta = { genieWishTier: "non_slot", grantedCardId: picked.id, variant: "normal" };
        }
      }
    } else {
      entry.cooldownUntil = nextCooldown(manifestItem.cooldownMs);
      const baseCoins = Math.min(220, Math.max(90, Math.round(110 * effMult * buffEval.treasuryCoinMult)));
      const coins = baseCoins * procMult;
      result.coinsDelta = coins;
      bookState.stats = { ...(bookState.stats || {}), lastBigCoinGain: Math.max(coins, Number(bookState.stats?.lastBigCoinGain) || 0) };
      result.statusText = `任性魔神满足了财富心愿，赐下 +${coins} 金币${doubleProc ? "（双倍触发！）" : ""}！`;
      result.rewards.push({ kind: "coins", amount: coins, label: `+${coins} 金币` });
    }
    result.soundCue = "egg";
    result.activeBuffs = evaluateActiveBuffs(bookState, ctx).badges;
    return result;
  }

  if (cardId === "060") {
    // 失物速递: player chooses parcel type (card / spell / coins)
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
      const baseCoins = Math.min(90, Math.round(28 * effMult * buffEval.treasuryCoinMult));
      const coins = baseCoins * procMult;
      result.coinsDelta = coins;
      result.statusText = `失物速递签收失物钱袋，拆出 +${coins} 金币${doubleProc ? "（双倍触发！）" : ""}！`;
      result.rewards.push({ kind: "coins", amount: coins, label: `+${coins} 金币` });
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
    if (random() < 0.25) {
      // "发现异常" -> clinic care jackpot: random potion consumable or +2 growth copies!
      const potions = ["032", "064", "066", "067", "068", "070", "071"];
      const prizeId = potions[Math.floor(random() * potions.length)];
      result.grantedCards.push({ id: prizeId, variant: "normal" });
      result.collectionDelta.push({ cardId: prizeId, variant: "normal", delta: 1 });
      result.statusText = `体检「发现异常」前往诊所调理，反获赠「${getCatalogCard(prizeId)?.name}」！`;
      result.rewards.push({ kind: "pack", amount: 1, label: getCatalogCard(prizeId)?.name || "药水", cardId: prizeId });
    } else {
      const bonus = Math.round(16 * effMult * procMult);
      result.coinsDelta += bonus;
      result.eventProgressDelta = 20 + subMods.wanderProgress;
      result.statusText = `体检结果「无异常」！返还健康红利 +${bonus} 金币${doubleProc ? "（双倍触发！）" : ""}并推进旅途！`;
      result.rewards.push({ kind: "coins", amount: bonus, label: `健康红利 +${bonus}` });
    }
    result.soundCue = "lever";
    result.activeBuffs = evaluateActiveBuffs(bookState, ctx).badges;
    return result;
  }

  if (cardId === "063") {
    entry.cooldownUntil = nextCooldown(manifestItem.cooldownMs);
    const choice = String(payload.choice || "speed");
    if (choice === "growth" || choice === "exp") {
      const target = String(payload.targetCardId || deck[0] || "022");
      const tMax = getWidgetManifest(target)?.maxLevel ?? 5;
      result.expAwards.push(addCopies(bookState, target, 1, tMax, EGG_SET.has(target)));
      result.statusText = `虚拟餐厅享完大餐，营养剂令「${getCatalogCard(target)?.name}」+1 张成长进度！`;
      result.rewards.push({ kind: "exp", amount: 1, label: "营养成长 +1" });
    } else if (choice === "journey") {
      result.eventProgressDelta = 35 + subMods.wanderProgress;
      result.statusText = "虚拟餐厅享完大餐，探索营养剂推进 +35 旅途进度！";
      result.rewards.push({ kind: "progress", amount: 35, label: "旅途 +35" });
    } else {
      pushTempBuff(bookState, {
        id: "restaurant-speed",
        cardId: "063",
        label: "营养加速 · 产速 +30%",
        detail: "15 分钟内全场卡片产速 +30%",
        accent: "coral",
        expiresAt: now + 15 * MIN_MS,
        kind: "speed_boost",
        value: 0.3,
      });
      result.statusText = "虚拟餐厅享完大餐，15 分钟全场产速 +30%！";
      result.rewards.push({ kind: "buff", amount: 30, label: "产速 +30%" });
    }
    result.soundCue = "cork";
    result.activeBuffs = evaluateActiveBuffs(bookState, ctx).badges;
    return result;
  }

  if (cardId === "585") {
    entry.cooldownUntil = nextCooldown(manifestItem.cooldownMs);
    const coins = Math.round(24 * effMult * buffEval.treasuryCoinMult * procMult);
    result.coinsDelta = coins;
    result.soundCue = "bubble";
    result.statusText = `啪啪啪戳破 4 颗红白念泡！赢得 +${coins} 金币${doubleProc ? "（双倍触发！）" : ""}与轻快旅途！`;
    result.rewards.push({ kind: "coins", amount: coins, label: `+${coins} 金币` });
    result.activeBuffs = evaluateActiveBuffs(bookState, ctx).badges;
    return result;
  }

  if (cardId === "097") {
    // 3D 相机: copy-trigger 1 short output widget ignoring CD
    const targetId = String(payload.targetCardId || deck.find((d) => d !== "097" && !PAUSE_PRESERVE_CARD_IDS.has(d) && Boolean(getWidgetManifest(d))) || "");
    if (!targetId || targetId === "097" || PAUSE_PRESERVE_CARD_IDS.has(targetId)) {
      throw Object.assign(new Error("请选择 Book! 中一张短周期秘宝卡进行立体拍摄。"), { code: "INVALID_CAMERA_TARGET", status: 400 });
    }
    entry.cooldownUntil = nextCooldown(manifestItem.cooldownMs);
    const coins = Math.round(levelValue("097", effectiveLevel) * effMult * buffEval.treasuryCoinMult * procMult);
    result.coinsDelta = coins;
    result.soundCue = "stamp";
    result.statusText = `3D 相机快门定格「${getCatalogCard(targetId)?.name}」，当场复现 +${coins} 金币收益${doubleProc ? "（双倍触发！）" : ""}！`;
    result.rewards.push({ kind: "coins", amount: coins, label: `复现 +${coins}` });
    result.activeBuffs = evaluateActiveBuffs(bookState, ctx).badges;
    return result;
  }

  if (cardId === "099") {
    // 佣人熊猫: one-click AFK housekeeper — collects all ready treasury outputs (plus full 6/6 Wine Spring)
    // and warms all ready unhatched Master Eggs (037–045), leaving final 12/12 hatch reveal to the player.
    entry.cooldownUntil = nextCooldown(manifestItem.cooldownMs);
    let totalCoins = 0;
    let claimedCount = 0;
    let warmedCount = 0;
    const claimedIds: string[] = [];
    const warmedIds: string[] = [];
    for (const cid of deck) {
      if (PANDA_SIMPLE_TREASURY_IDS.includes(cid)) {
        try {
          const sub = interactWithWidget(bookState, { cardId: cid, action: "primary" }, ctx);
          const hasFreePacks = Object.values(sub.freePacks || {}).some((cnt) => cnt > 0);
          if (sub.coinsDelta > 0 || hasFreePacks) {
            totalCoins += sub.coinsDelta;
            claimedIds.push(cid);
            if (cid === "089") {
              result.meta = { ...(result.meta || {}), taxClaim: sub.coinsDelta };
            }
            for (const [pid, cnt] of Object.entries(sub.freePacks || {})) {
              if (cnt > 0) {
                result.freePacks[pid] = (result.freePacks[pid] || 0) + cnt;
                result.rewards.push({ kind: "pack", amount: cnt, label: `代领包券 ×${cnt}` });
              }
            }
            claimedCount += 1;
          }
        } catch {
          // Skip not-yet-ready widgets cleanly
        }
      } else if (cid === "006" && isWineSpringFull(bookState, buffEval, now, altSet)) {
        try {
          const sub = interactWithWidget(bookState, { cardId: "006", action: "primary" }, ctx);
          if (sub.coinsDelta > 0) {
            totalCoins += sub.coinsDelta;
            claimedIds.push("006");
            claimedCount += 1;
          }
        } catch {
          // Skip cleanly
        }
      } else if (isMasterEggWarmable(bookState, cid, buffEval, now, altSet)) {
        try {
          interactWithWidget(bookState, { cardId: cid, action: "primary" }, ctx);
          warmedIds.push(cid);
          warmedCount += 1;
        } catch {
          // Skip cleanly
        }
      }
    }
    const baseTip = Math.round(12 * effMult * procMult);
    totalCoins += baseTip;
    result.coinsDelta = totalCoins;
    result.meta = { ...(result.meta || {}), claimedIds, warmedIds, doubleProc, vigorDoubled: vigorActive };
    result.soundCue = "coin";
    const summaryParts: string[] = [];
    if (claimedCount > 0 || warmedCount === 0) summaryParts.push(`${claimedCount} 项产出`);
    if (warmedCount > 0) summaryParts.push(`温养 ${warmedCount} 枚奇蛋`);
    result.statusText = `佣人熊猫管家代领完成（${summaryParts.join("，")}），共计入账 +${totalCoins} 金币${doubleProc ? "（双倍触发！）" : ""}！`;
    result.rewards.push({ kind: "coins", amount: totalCoins, label: `管家代领 +${totalCoins}` });
    if (warmedCount > 0) {
      result.rewards.push({ kind: "buff", amount: warmedCount, label: `温养奇蛋 ×${warmedCount}` });
    }
    result.activeBuffs = evaluateActiveBuffs(bookState, ctx).badges;
    return result;
  }

  /* ---------- 5. Core Treasury Widgets (022, 046, 006, 008, 009, 056, 069, 078, 089, 093, 572) ---------- */
  if (cardId === "006") {
    const stages = 6;
    const interval = Math.max(30_000, Math.round(manifestItem.cooldownMs / Math.max(0.5, effectiveSpeed)));
    const anchor = Number(entry.accrualAt) || now;
    const elapsed = Math.max(0, now - anchor);
    const baseStages = Math.max(0, Math.floor(Number(entry.charges) || 0));
    const rawStage = baseStages + Math.floor(elapsed / interval);
    const stage = Math.min(stages, rawStage);
    if (stage < 1) throw Object.assign(new Error("美酒尚未发酵出第一阶。"), { code: "WINE_NOT_READY", status: 409 });
    const ladder = [0, 14, 30, 52, 80, 115, 160];
    const coins = Math.round(ladder[stage] * levelValue("006", effectiveLevel) * effMult * buffEval.treasuryCoinMult * procMult);
    entry.charges = 0;
    entry.accrualAt = rawStage >= stages ? now : now - (elapsed % interval);
    result.coinsDelta = coins;
    result.soundCue = "cork";
    if (stage >= stages) {
      result.eventProgressDelta = 25 + subMods.wanderProgress;
      result.statusText = `满阶陈酿开坛飘香，拍出 +${coins} 金币${doubleProc ? "（双倍触发！）" : ""}并推进 +25 旅途！`;
      result.rewards.push({ kind: "progress", amount: 25, label: "满阶旅途 +25" });
    } else {
      result.statusText = `第 ${stage} 阶美酒开坛飘香，拍出 +${coins} 金币${doubleProc ? "（双倍触发！）" : ""}！`;
    }
    result.rewards.push({ kind: "coins", amount: coins, label: `+${coins} 金币` });
    bookState.stats = { ...(bookState.stats || {}), lastBigCoinGain: Math.max(coins, Number(bookState.stats?.lastBigCoinGain) || 0) };
    result.activeBuffs = evaluateActiveBuffs(bookState, ctx).badges;
    return result;
  }

  if (cardId === "008") {
    const fishCount = Math.max(0, Math.floor(Number(entry.custom?.fishCount) || 0));
    if (action === "pond_stock") {
      if (fishCount > 0) {
        throw Object.assign(new Error("鱼塘里已有鱼群，请先捕捞后再投放新鱼苗。"), { code: "POND_ALREADY_STOCKED", status: 409 });
      }
      entry.custom = { ...(entry.custom || {}), fishCount: 2 };
      entry.accrualAt = now;
      result.eventProgressDelta = 0;
      result.soundCue = "bubble";
      result.statusText = "已向不可思议之池投放首批鱼苗（2 尾），静待成倍繁殖！";
      result.rewards.push({ kind: "buff", amount: 2, label: "投放 2 尾鱼苗" });
      result.activeBuffs = evaluateActiveBuffs(bookState, ctx).badges;
      return result;
    }
    if (fishCount === 0) {
      entry.custom = { ...(entry.custom || {}), fishCount: 2 };
      entry.accrualAt = now;
      result.eventProgressDelta = 0;
      result.soundCue = "bubble";
      result.statusText = "已向不可思议之池投放首批鱼苗（2 尾），静待成倍繁殖！";
      result.rewards.push({ kind: "buff", amount: 2, label: "投放 2 尾鱼苗" });
      result.activeBuffs = evaluateActiveBuffs(bookState, ctx).badges;
      return result;
    }
    const kitonMult = 1 + 0.5 * buffEval.kitonCount;
    const hasGalgaida = ownedSet.has("1217");
    const interval = Math.max(30_000, Math.round(manifestItem.cooldownMs / Math.max(0.5, effectiveSpeed * kitonMult)));
    const anchor = Number(entry.accrualAt) || now;
    const elapsed = Math.max(0, now - anchor);
    const rawFish = fishCount + Math.floor(elapsed / interval) * 2;
    const grown = Math.min(24, rawFish);
    if (grown <= ECONOMY.pondSeed) {
      throw Object.assign(new Error("鱼苗尚未繁殖，至少再等待一轮后才能捕捞。"), { code: "POND_EARLY", status: 409 });
    }
    const pricePerFish = levelValue("008", effectiveLevel) * (hasGalgaida ? 1.25 : 1);
    const coins = Math.round((grown - ECONOMY.pondSeed) * pricePerFish * effMult * buffEval.treasuryCoinMult * procMult);
    result.eventProgressDelta = 15 + subMods.wanderProgress;
    entry.custom = { ...(entry.custom || {}), fishCount: ECONOMY.pondSeed };
    entry.accrualAt = rawFish >= 24 ? now : now - (elapsed % interval);
    result.coinsDelta = coins;
    result.soundCue = "coin";
    result.statusText = `捕捞鱼塘 ${grown} 尾肥鱼（留下 ${ECONOMY.pondSeed} 尾鱼苗）${hasGalgaida ? "（隐藏彩蛋 · 池中游出肥美加路加打！）" : ""}，兑得 +${coins} 金币${doubleProc ? "（双倍触发！）" : ""}并推进旅途！`;
    result.rewards.push({ kind: "coins", amount: coins, label: `+${coins} 金币` });
    bookState.stats = { ...(bookState.stats || {}), lastBigCoinGain: Math.max(coins, Number(bookState.stats?.lastBigCoinGain) || 0) };
    result.activeBuffs = evaluateActiveBuffs(bookState, ctx).badges;
    return result;
  }

  if (cardId === "056") {
    const lastBig = Math.max(18, Math.floor(Number(bookState.stats?.lastBigCoinGain) || 30));
    const ratio = levelValue("056", effectiveLevel) / 100;
    const baseCoins = Math.min(PHOTO_STUDIO_COIN_CAP, Math.round(lastBig * ratio * effMult));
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

  // Standard charge-accruing treasury cards: 022, 046, 009, 069, 078, 093, 673
  const maxCap = treasuryCapacity(cardId, buffEval, entry);
  const interval = Math.max(30_000, Math.round(manifestItem.cooldownMs / Math.max(0.5, effectiveSpeed)));
  const anchor = Number(entry.accrualAt) || now;
  const baseCharges = Math.max(0, Math.floor(Number(entry.charges) || 0));
  const elapsed = Math.max(0, now - anchor);
  const rawTotal = baseCharges + Math.floor(elapsed / interval);
  const accrued = Math.min(maxCap, rawTotal);
  if (accrued <= 0) {
    throw Object.assign(new Error("产出仍在积蓄中，请稍候领取。"), { code: "NO_CHARGES", status: 409 });
  }

  let unitGold = 18;
  const hasGuardEgg = cardId === "046" && ownedSet.has("unnumbered-gold-dust-girl-guard");
  if (cardId === "022") unitGold = levelValue("022", effectiveLevel);
  else if (cardId === "046") unitGold = levelValue("046", effectiveLevel) * (Number(payload.sweepRatio) >= 0.7 ? 1.3 : 1) * (hasGuardEgg ? 1.2 : 1);
  else if (cardId === "009") unitGold = levelValue("009", effectiveLevel);
  else if (cardId === "069") {
    const stacks = Math.min(8, Math.floor(Number(entry.custom?.hairStacks) || 0) + 1);
    entry.custom = { ...(entry.custom || {}), hairStacks: stacks };
    unitGold = levelValue("069", effectiveLevel) * (1 + stacks * 0.1);
  } else if (cardId === "078") {
    const emptyBonus = 1 + Math.min(ECONOMY.sapphireMaxEmpty, Math.max(0, buffEval.pipeline.emptyPages)) * ECONOMY.sapphireEmpty;
    unitGold = levelValue("078", effectiveLevel) * emptyBonus;
  } else if (cardId === "093") {
    const catalogCount = buffEval.catalogCount;
    const catalogValue =
      ECONOMY.catalogFirst * Math.min(catalogCount, ECONOMY.catalogBreak) +
      ECONOMY.catalogLater * Math.max(0, catalogCount - ECONOMY.catalogBreak);
    unitGold = 12 + Math.floor(catalogValue) * levelValue("093", effectiveLevel);
  } else if (cardId === "673") {
    unitGold = levelValue("673", effectiveLevel);
  }

  const coins = Math.round(accrued * unitGold * effMult * buffEval.treasuryCoinMult * procMult);
  const hitCap = rawTotal >= maxCap;
  if (entry.custom) delete entry.custom.offlineCharges;
  entry.charges = 0;
  entry.accrualAt = hitCap ? now : now - (elapsed % interval);
  result.coinsDelta = coins;
  result.soundCue = "coin";
  result.statusText = `领取「${manifestItem.title}」${accrued} 份产出，入账 +${coins} 金币${doubleProc ? "（双倍触发！）" : ""}${hasGuardEgg ? "（隐藏彩蛋 · 门外护卫妥帖守夜！）" : ""}！`;
  result.rewards.push({ kind: "coins", amount: coins, label: `+${coins} 金币` });
  if (cardId === "009" && accrued >= 6) {
    result.freePacks.relic = 1;
    result.statusText += ` 满树金果额外掉落基础包券 ×1！`;
    result.rewards.push({ kind: "pack", amount: 1, label: "基础包券 ×1" });
  }
  bookState.stats = { ...(bookState.stats || {}), lastBigCoinGain: Math.max(coins, Number(bookState.stats?.lastBigCoinGain) || 0) };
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
      const perDup = Math.max(6, Math.min(100, Math.round((opts.chargeCost / drawCount) * 0.5)));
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
        const perProc = Math.min(
          ECONOMY.beetleMax,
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
      if (random() < 0.5) {
        bonusLuck += 25;
        notices.push(
          cardId === "035"
            ? "变色龙猫拟态幸运女神雕像：幸运值再涨 +25！"
            : "幸运女神雕像微笑：幸运值暴涨 +25！",
        );
      } else if (!hasPaladin) {
        bonusLuck -= 5;
      }
    }
  }

  return { bonusCoins, bonusLuck, bonusFreePacks, notices };
}
