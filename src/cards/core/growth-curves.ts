/* ============================================================================
 * Greed Island — card levels, experience thresholds and primary effects.
 * v4 uses double the v3 experience scale. Values in the tables below are
 * current experience units. Master eggs hatch at 24 and then level normally.
 * 000 starts at its maximum level. 012, 014 and 015 have one fixed tier.
 * ============================================================================ */

import { ECONOMY } from "../../domain/economy-config.ts";

export type GrowthStatUnit =
  | "coin"
  | "pct"
  | "minus_pct"
  | "mult"
  | "pages"
  | "count"
  | "hours"
  | "minutes"
  | "exp"
  | "luck"
  | "text";

export interface CardGrowthSpec {
  readonly id: string;
  readonly maxLevel: number;
  /** Cumulative EXP thresholds from Lv.1 (index 0 = 0). For master eggs, post-hatch EXP. */
  readonly thresholds: readonly number[];
  /** Non-zero only for the 9 master eggs (24 progress to hatch into Lv.1). */
  readonly hatchExp: number;
  /** Total EXP needed to reach max level (including hatchExp for master eggs). */
  readonly maxExp: number;
  readonly statLabel: string;
  readonly unit: GrowthStatUnit;
  /** Primary numeric value at each level (length === maxLevel). */
  readonly values: readonly number[];
  /** Optional bottle/pack capacity per level for the 11 finite consumables. */
  readonly consumableCaps?: readonly number[];
  /** Optional clear Lv.Max exclusive unlock description (15 signature cards). */
  readonly maxLevelUnlock?: string;
  /** Optional custom value formatter for non-numeric or compound stats (e.g. 066, 031, 071). */
  readonly formatValue?: (level: number, value: number) => string;
  /** Zero-jargon standardized Chinese primary effect description at `level`. */
  readonly effectLine: (level: number, value: number) => string;
}

export const CURVE_SS_3: readonly number[] = Object.freeze([0, 8, 24]);
export const CURVE_S_REG_7: readonly number[] = Object.freeze([0, 2, 6, 14, 26, 42, 64]);
export const CURVE_S_CONS_7: readonly number[] = Object.freeze([0, 2, 6, 14, 26, 42, 62]);
export const CURVE_A_REG_7: readonly number[] = Object.freeze([0, 2, 6, 12, 22, 36, 54]);
export const CURVE_EGG_POST_7: readonly number[] = Object.freeze([0, 2, 6, 12, 22, 36, 54]);
export const CURVE_EGG_POST_5: readonly number[] = Object.freeze([0, 6, 16, 32, 54]);
export const CURVE_BCD_7: readonly number[] = Object.freeze([0, 2, 6, 12, 20, 32, 48]);
/** Fixed-effect cards keep one visible tier; legacy EXP remains stored losslessly. */
export const CURVE_FIXED_1: readonly number[] = Object.freeze([0]);

export const EGG_HATCH_EXP = 24;

export const MASTER_EGG_IDS: readonly string[] = Object.freeze([
  "037", "038", "039", "040", "041", "042", "043", "044", "045",
]);
export const MASTER_EGG_SET: ReadonlySet<string> = new Set(MASTER_EGG_IDS);

export const SS_THREE_TIER_IDS: readonly string[] = Object.freeze([
  "000", "001", "002", "081", "102", "110",
]);
export const SS_THREE_TIER_SET: ReadonlySet<string> = new Set(SS_THREE_TIER_IDS);

function trimNum(n: number, digits = 2): string {
  return String(Number(n.toFixed(digits)));
}

function defaultFormatValue(unit: GrowthStatUnit, value: number): string {
  switch (unit) {
    case "coin":
      return `${trimNum(value, 1)} 金币`;
    case "pct":
      return `+${trimNum(value, 1)}%`;
    case "minus_pct":
      return `${trimNum(value, 1)}%`;
    case "mult":
      return `×${trimNum(value, 2)}`;
    case "pages":
      return `+${trimNum(value, 1)} 页`;
    case "count":
      return `${trimNum(value, 0)} 张`;
    case "hours":
      return `${trimNum(value, 0)} 小时`;
    case "minutes":
      return `${trimNum(value, 0)} 分钟`;
    case "exp":
      return `+${trimNum(value, 1)} 经验`;
    case "luck":
      return `${trimNum(value, 0)} 点奇运`;
    default:
      return trimNum(value, 2);
  }
}

function spec(
  id: string,
  thresholds: readonly number[],
  statLabel: string,
  unit: GrowthStatUnit,
  values: readonly number[],
  effectLine: (level: number, value: number) => string,
  extra: {
    hatchExp?: number;
    consumableCaps?: readonly number[];
    maxLevelUnlock?: string;
    formatValue?: (level: number, value: number) => string;
  } = {},
): CardGrowthSpec {
  const hatchExp = extra.hatchExp ?? 0;
  const maxExp = hatchExp + (thresholds[thresholds.length - 1] ?? 0);
  return Object.freeze({
    id,
    maxLevel: thresholds.length,
    thresholds,
    hatchExp,
    maxExp,
    statLabel,
    unit,
    values: Object.freeze([...values]),
    ...(extra.consumableCaps ? { consumableCaps: Object.freeze([...extra.consumableCaps]) } : {}),
    ...(extra.maxLevelUnlock ? { maxLevelUnlock: extra.maxLevelUnlock } : {}),
    ...(extra.formatValue ? { formatValue: extra.formatValue } : {}),
    effectLine,
  });
}

/** 066 魔女的瘦身药 tier summary per level (Lv.1..Lv.7). */
export function slimmingTierForLevel(level: number): {
  maxTargets: number;
  bottleCharges: number;
  baseGrantRank: "A" | "S";
  maxRank: "A" | "S" | "SS";
  summary: string;
} {
  const lv = Math.max(1, Math.floor(level));
  const maxTargets = 2 + lv; // Lv.1=3 .. Lv.7=9 (boosted Lv.8=10)
  const bottleCharges = lv >= 7 ? 3 : lv >= 5 ? 2 : 1;
  const baseGrantRank: "A" | "S" = lv >= 3 ? "S" : "A";
  const maxRank: "A" | "S" | "SS" = lv >= 4 ? "SS" : lv >= 2 ? "S" : "A";
  const rankNote =
    lv === 1
      ? "赋予扩容 A"
      : lv === 2
        ? "赋予扩容 A，可将 A 升至 S"
        : lv === 3
          ? "直接赋予扩容 S"
          : lv >= 4
            ? "直接赋予扩容 S，可将 S 升至 SS"
            : "赋予扩容 A";
  return {
    maxTargets,
    bottleCharges,
    baseGrantRank,
    maxRank,
    summary: `上限 ${maxTargets} 张 · ${bottleCharges} 剂 · ${rankNote}`,
  };
}

/** 031 往返明信片 EXP grant table (guaranteed + bonus chance). */
export function postcardGrantForLevel(level: number): { base: number; bonusChance: number; bonusAmount: number; label: string } {
  const lv = Math.max(1, Math.floor(level));
  if (lv === 1) return { base: 2, bonusChance: 0.15, bonusAmount: 2, label: "+2 经验（15% 概率 +4）" };
  if (lv === 2) return { base: 2, bonusChance: 0.55, bonusAmount: 2, label: "+2 经验（55% 概率 +4）" };
  if (lv === 3) return { base: 4, bonusChance: 0, bonusAmount: 0, label: "稳定 +4 经验" };
  if (lv === 4) return { base: 4, bonusChance: 0.5, bonusAmount: 2, label: "+4 经验（50% 概率 +6）" };
  if (lv === 5) return { base: 6, bonusChance: 0, bonusAmount: 0, label: "稳定 +6 经验" };
  if (lv === 6) return { base: 6, bonusChance: 0.5, bonusAmount: 2, label: "+6 经验（50% 概率 +8）" };
  const extra = Math.max(0, lv - 7);
  return { base: 8 + extra * 2, bonusChance: 0, bonusAmount: 0, label: `稳定 +${8 + extra * 2} 经验` };
}

/** 032 黄莺糖 per-candy EXP grant table. */
export function candyGrantForLevel(level: number): { base: number; bonusChance: number; bonusAmount: number; label: string } {
  const lv = Math.max(1, Math.floor(level));
  if (lv === 1) return { base: 2, bonusChance: 0, bonusAmount: 0, label: "+2 经验" };
  if (lv === 2) return { base: 2, bonusChance: 0.4, bonusAmount: 2, label: "+2 经验（40% 概率 +4）" };
  if (lv === 3) return { base: 4, bonusChance: 0, bonusAmount: 0, label: "+4 经验" };
  if (lv === 4) return { base: 4, bonusChance: 0.4, bonusAmount: 2, label: "+4 经验（40% 概率 +6）" };
  if (lv === 5) return { base: 6, bonusChance: 0, bonusAmount: 0, label: "+6 经验" };
  if (lv === 6) return { base: 6, bonusChance: 0.4, bonusAmount: 2, label: "+6 经验（40% 概率 +8）" };
  const extra = Math.max(0, lv - 7);
  return { base: 8 + extra * 2, bonusChance: 0, bonusAmount: 0, label: `+${8 + extra * 2} 经验` };
}

/** 071 费洛蒙剂 extra-draw pack count table. */
export function pheromonePacksForLevel(level: number): { base: number; bonusChance: number; label: string } {
  const lv = Math.max(1, Math.floor(level));
  if (lv === 1) return { base: 1, bonusChance: 0, label: "下 1 包必多开 1 张" };
  if (lv === 2) return { base: 1, bonusChance: 0.5, label: "下 1 包必多开（50% 赠 2 包）" };
  if (lv === 3) return { base: 2, bonusChance: 0, label: "下 2 包必多开 1 张" };
  if (lv === 4) return { base: 2, bonusChance: 0.5, label: "下 2 包必多开（50% 赠 3 包）" };
  if (lv === 5) return { base: 3, bonusChance: 0, label: "下 3 包必多开 1 张" };
  if (lv === 6) return { base: 3, bonusChance: 0.5, label: "下 3 包必多开（50% 赠 4 包）" };
  const extra = Math.max(0, lv - 7);
  return { base: 4 + extra, bonusChance: 0, label: `下 ${4 + extra} 包必多开 1 张` };
}

const SPECS_LIST: readonly CardGrowthSpec[] = [
  /* ===================== SS 级（7 张 · Lv.1 → Lv.3 · 4 / 8 累计 12） ===================== */
  spec("002", CURVE_SS_3, "书页容量", "pages", [4, 5, 6],
    (_lv, v) => `使 Book! 书页容量额外增加 ${v} 页`),
  spec("000", CURVE_SS_3, "全书主效加成", "count", [1, 1, 1],
    () => "使出战中其他卡牌的主效果提升一级（无视上限）。"),
  spec("001", CURVE_SS_3, "生物效果倍率", "mult", [2.0, 2.2, 2.5],
    (_lv, v) => `右侧生物主效果 ×${trimNum(v)}。同类增幅相加，辅助卡另看实际效果`),
  spec("081", CURVE_SS_3, "宝石效果倍率", "mult", [2.0, 2.2, 2.5],
    (_lv, v) => `右侧宝石主效果 ×${trimNum(v)}，同类增幅相加。图鉴每收录 20 种，全队产金 +${ECONOMY.planetBlockPct}%`),
  spec("017", Object.freeze([0, 8, 24, 40, 56, 72, 88]), "等待时间", "hours", [24, 22, 20, 18, 16, 14, 12],
    (_lv, v) => `等待 ${v} 小时，气息会将一张卡牌变为全幅异画，并赋予 1 条随机 SS 级副词条。`),
  spec("102", CURVE_SS_3, "单次圣息推进", "pct", [50, 85, 120],
    (_lv, v) => `买包基础减价 8%。已有大天使时，可消耗 1 张一次推进 ${v}% 圣息，最多补满本轮`),
  spec("110", CURVE_SS_3, "买包折扣", "minus_pct", [12, 16, 20],
    (_lv, v) => `商店买包基础享受 ${v}% 折扣，利梅罗城堡问答大会享受 1 次豁免`,
    { formatValue: (_lv, v) => `${v}% 折扣` }),

  /* ===================== S 级常规（18 张 · Lv.1 → Lv.7 · 累计 32） ===================== */
  spec("005", CURVE_S_REG_7, "高阶副词条概率", "pct", [30, 40, 50, 60, 70, 80, 90],
    (lv, v) =>
      lv >= 7
        ? `蓄力 6 小时，为 1 张卡牌重铸副词条（S/SS 合计概率 ${v}%），且可直接自选副词条类型`
        : `蓄力 6 小时，为 1 张卡牌重铸 1 条副词条（S/SS 合计概率 ${v}%）`,
    {
      maxLevelUnlock: "重铸副词条时，可直接自选想要的副词条类型",
      formatValue: (_lv, v) => `S/SS 率 ${Math.min(100, Math.round(v))}%`,
    }),
  spec("007", CURVE_S_REG_7, "S 级产出概率", "pct", [40, 50, 60, 70, 80, 90, 100],
    (lv, v) =>
      lv >= 7
        ? "孕育 6 小时，必定产出 1 张 S 级指定卡牌"
        : `孕育 6 小时，产出 1 张 A 级或 S 级指定卡牌（S 级概率 ${Math.min(100, Math.round(v))}%）`,
    {
      maxLevelUnlock: "孕育完成后，100% 必定产出 S 级卡牌",
      formatValue: (_lv, v) => `${Math.min(100, Math.round(v))}% S 级`,
    }),
  spec("008", CURVE_S_REG_7, "单尾鱼售价", "coin", [7, 8, 9, 10, 11, 12, 13],
    (_lv, v) => `鱼群每 4 分钟翻倍，最多 2,048 尾。每尾可卖 ${Math.round(v)} 金币。`),
  spec("009", CURVE_S_REG_7, "单颗果实产金", "coin", [50, 51, 52, 53, 54, 55, 56],
    (_lv, v) => `定时结出金果，每颗产出 ${Math.round(v)} 金币`),
  spec("012", CURVE_FIXED_1, "传承副词条", "text", [1],
    () => "蓄力 8 小时，将来源卡牌的 1 条副词条传承给目标卡牌。",
    {
      formatValue: () => "转移 1 条",
    }),
  spec("015", CURVE_FIXED_1, "许愿卡牌", "count", [1],
    () => "每 2 小时许愿一次，魔神会提供 1 张你可能需要的卡牌。",
    { formatValue: () => "1 张卡牌" }),
  spec("016", CURVE_S_REG_7, "经验获取加成", "exp", [1, 2, 3, 4, 5, 6, 7],
    (_lv, v) => `左右相邻的卡牌每次获得经验时，额外获得 ${Math.round(v)} 点。`),
  spec("031", CURVE_S_REG_7, "回赠经验", "exp", [1.15, 1.55, 2.0, 2.5, 3.0, 3.5, 4.0],
    (lv) => `每 30 分钟寄出 1 张普通重复卡，回赠 ${postcardGrantForLevel(lv).label}。寄 A／S／SS 卡再加 2／4／6 点`,
    { formatValue: (lv) => postcardGrantForLevel(lv).label }),
  spec("035", CURVE_S_REG_7, "模仿强度", "pct", [50, 54, 58, 62, 66, 70, 74],
    (_lv, v) => `不占页，容量 +1。模仿 1 张被动卡，增幅发挥 ${Math.round(v)}%，页数与特殊能力照常生效`,
    { formatValue: (_lv, v) => `${Math.round(v)}% 强度` }),
  spec("036", CURVE_S_REG_7, "修复提速", "pct", [0, 10, 20, 30, 40, 50, 60],
    (lv, v) =>
      lv >= 7
        ? `修复用完的消耗品，修复速度提升 +${Math.round(v)}%，且修复期间查看不再有惩罚`
        : v > 0
          ? `修复用完的消耗品，修复速度提升 +${Math.round(v)}%`
          : "放入用完的消耗品进行修复，完工后恢复满额使用次数",
    {
      maxLevelUnlock: "修复消耗品期间，偷看不再产生任何惩罚",
      formatValue: (_lv, v) => (v > 0 ? `+${Math.round(v)}% 速度` : "标准速度"),
    }),
  spec("051", CURVE_S_REG_7, "附带推进进度", "pct", [0, 5, 10, 15, 20, 25, 30],
    (lv, v) =>
      lv >= 7
        ? `每 6 分钟可使 2 张定时卡牌立刻跳过冷却，并推进其他定时卡牌进度 +${Math.round(v)}%`
        : v > 0
          ? `每 6 分钟可使 1 张定时卡牌立刻跳过冷却，并推进其他定时卡牌进度 +${Math.round(v)}%`
          : "每 6 分钟可使 1 张定时卡牌立刻跳过冷却",
    {
      maxLevelUnlock: "每次发动可同时跳过 2 张定时卡牌的冷却",
      formatValue: (lv, v) => (lv >= 7 ? `跳 2 张 · 推进 +${Math.round(v)}%` : v > 0 ? `推进 +${Math.round(v)}%` : "跳过 1 张冷却"),
    }),
  spec("077", CURVE_S_REG_7, "全幅异画倍率", "mult", [1.4, 1.5, 1.6, 1.7, 1.8, 1.9, 2.0],
    (_lv, v) => `异画判定机会 ×${trimNum(v)}。付费开包出异画时赠 1 张稀有包券`),
  spec("080", CURVE_S_REG_7, "被托卡牌增幅", "pct", [5, 10, 15, 20, 25, 30, 35],
    (lv, v) =>
      lv >= 7
        ? `全天候不占书页，使右侧 3 张卡牌不占书页且主效果提升 +${Math.round(v)}%`
        : `全天候不占书页，使右侧 2 张卡牌不占书页且主效果提升 +${Math.round(v)}%`,
    {
      maxLevelUnlock: "全天候稳定托起右侧 3 张卡牌不占书页",
      formatValue: (lv, v) => (lv >= 7 ? `托 3 张 · +${Math.round(v)}%` : `托 2 张 · +${Math.round(v)}%`),
    }),
  spec("085", CURVE_S_REG_7, "挡盗反击金币", "coin", [20, 30, 40, 50, 60, 70, 80],
    (lv, v) =>
      lv >= 7
        ? `对决开局获得 3 层护盾，免疫奇遇盗窃并反击获得 ${Math.round(v)} 金币`
        : `对决开局获得 2 层护盾，免疫奇遇盗窃并反击获得 ${Math.round(v)} 金币`,
    { maxLevelUnlock: "猎人对决开局护盾提升至 3 层" }),
  spec("087", CURVE_S_REG_7, "旅途推进加成", "pct", [10, 14, 18, 22, 26, 30, 34],
    (_lv, v) => `对决免疫驱逐且战利品不会掉落，旅途推进速度提升 +${Math.round(v)}%`),
  spec("094", CURVE_S_REG_7, "偷牌额外金币", "coin", [15, 27, 39, 51, 63, 75, 87],
    (lv, v) =>
      lv >= 3
        ? `对决偷牌优先锁定高稀有卡（单次偷取 2 张），每次偷牌额外带走 ${Math.round(v)} 金币`
        : `对决偷牌优先锁定高稀有卡，每次偷牌额外带走 ${Math.round(v)} 金币`),
  spec("098", CURVE_S_REG_7, "炼银效率", "pct", [0, 10, 20, 30, 40, 50, 60],
    (_lv, v) =>
      v > 0
        ? `付费包重复卡炼银 +${Math.round(v)}%，100 白银换半价券或 4 点基础经验。只有经验瓶受主效果增幅`
        : "付费包重复卡炼银，100 白银换半价券或 4 点基础经验。只有经验瓶受主效果增幅",
    { formatValue: (_lv, v) => (v > 0 ? `+${Math.round(v)}% 炼银` : "基础炼银") }),
  spec("099", CURVE_S_REG_7, "代领产出加成", "pct", [5, 10, 15, 20, 25, 30, 35],
    (_lv, v) => `储量 +2。每 3 分钟代收产金、鱼和满阶酒或温养奇蛋，得 12 金币小费。代收产金 +${Math.round(v)}%。单领退税无额外奖励`),

  /* ===================== A 级常规（36 张 · Lv.1 → Lv.7 · 累计 27） ===================== */
  spec("003", CURVE_A_REG_7, "冷却缩短比例", "minus_pct", [50, 55, 60, 65, 70, 75, 80],
    (_lv, v) => `每 6 分钟蓄满一次清水；倾倒后，使出战中所有定时卡牌的冷却立刻缩短 ${Math.round(v)}%`,
    { formatValue: (_lv, v) => `缩短 ${Math.round(v)}%` }),
  spec("004", CURVE_A_REG_7, "开汤异画加成", "pct", [80, 100, 120, 140, 160, 180, 200],
    (_lv, v) => `随时间或付费开包蓄热；满热开汤后 10 分钟内，异画判定机会增加 +${Math.round(v)}%`),
  spec("006", CURVE_A_REG_7, "酒价倍率", "mult", [1.0, 1.08, 1.16, 1.24, 1.32, 1.4, 1.48],
    (_lv, v) => `每 4 分钟醇化 1 阶（最高 6 阶），开坛售酒按 ×${trimNum(v)} 倍率结算金币`),
  spec("010", CURVE_A_REG_7, "稀有故事权重", "mult", [1.8, 2.05, 2.3, 2.55, 2.8, 3.05, 3.3],
    (_lv, v) => `旅途中更易遇到正面奇遇（+15%），稀有和传说故事的出现权重乘以 ×${trimNum(v)}`),
  spec("013", CURVE_A_REG_7, "奇运保底值", "luck", [15, 21, 27, 33, 39, 45, 51],
    (_lv, v) => `记录你的奇运积蓄；触发满运大吉后，奇运保留 ${Math.min(100, Math.round(v))} 点底值`),
  spec("018", CURVE_A_REG_7, "连买折扣上限", "minus_pct", [20, 23, 26, 29, 32, 35, 38],
    (_lv, v) => `连续购买同款卡包每次增加 5% 折扣，单卡最高可达 ${Math.round(v)}%`,
    { formatValue: (_lv, v) => `最高 ${Math.round(v)}%` }),
  spec("019", CURVE_A_REG_7, "脱身概率", "pct", [80, 84, 88, 91, 94, 97, 100],
    (_lv, v) => `对决时 ${v}% 安全脱身。`, { formatValue: (_lv, v) => `${v}%` }),
  spec("022", CURVE_A_REG_7, "单份产金", "coin", [16, 17, 18, 19, 20, 21, 22],
    (_lv, v) => `四次元口袋每 5 分钟产出 ${Math.round(v)} 金币，基础储量 3 份`),
  spec("024", CURVE_A_REG_7, "正面奇遇概率", "pct", [4, 8, 12, 16, 20, 24, 28],
    (lv, v) => {
      const rerolls = lv >= 4 ? 2 : 1;
      return lv >= 7
        ? `出发前预览奇遇吉凶并可换台 ${rerolls} 次（末次必定正面），正面奇遇概率提升 +${Math.round(v)}%`
        : `出发前预览奇遇吉凶并可免费换台 ${rerolls} 次，正面奇遇概率提升 +${Math.round(v)}%`;
    },
    { maxLevelUnlock: "最后一次换台时，必定出现正面奇遇" }),
  spec("026", CURVE_A_REG_7, "离线产速加成", "pct", [50, 58, 66, 74, 82, 90, 98],
    (_lv, v) => `全队在线提速 ${ECONOMY.dwarfOnlinePct}%，离线改为提速 ${Math.round(v)}%`),
  spec("029", CURVE_A_REG_7, "配送提速", "pct", [0, 6, 12, 18, 24, 30, 36],
    (lv, v) =>
      lv >= 7
        ? `可预约任意常规卡牌（含 S 级），配送速度提升 +${Math.round(v)}%，到点 100% 送达`
        : v > 0
          ? `可预约任意 S 级以下常规卡牌，配送速度提升 +${Math.round(v)}%，到点 100% 送达`
          : "预约任意 1 张 S 级以下常规卡牌，到点 100% 送达",
    {
      maxLevelUnlock: "解除稀有度限制，可直接预约 S 级常规卡牌",
      formatValue: (_lv, v) => (v > 0 ? `+${Math.round(v)}% 配送速度` : "标准配送"),
    }),
  spec("046", CURVE_A_REG_7, "单份产金", "coin", [24, 26, 28, 30, 32, 34, 36],
    (_lv, v) => `每 6 分钟产出 ${Math.round(v)} 金币，亲手擦拭金星可获得 +30% 擦拭额外金币`),
  spec("047", CURVE_A_REG_7, "全书产速加成", "pct", [10, 11, 12, 13, 14, 15, 16],
    (_lv, v) => `全队提速 +${Math.round(v)}%。离线时按份储存的容量翻倍`),
  spec("048", CURVE_A_REG_7, "右侧增幅", "pct", [30, 34, 38, 42, 46, 50, 54],
    (_lv, v) => `使右侧 2 张卡牌的主效果提升 +${Math.round(v)}%`),
  spec("049", CURVE_A_REG_7, "全书产金加成", "pct", [20, 21, 22, 23, 24, 25, 26],
    (_lv, v) => `全队产金 +${Math.round(v)}%`),
  spec("050", CURVE_A_REG_7, "新卡权重倍率", "mult", [1.4, 1.52, 1.64, 1.76, 1.88, 2.0, 2.12],
    (_lv, v) => `开包时，未收录卡的抽取权重 ×${trimNum(v)}`),
  spec("053", CURVE_A_REG_7, "消费回馈上限", "coin", [28, 34, 40, 46, 52, 58, 64],
    (_lv, v) => `每实付 240 金币按出战生物数回馈金币（最低 8，单次上限 ${Math.round(v)} 金币；抽卡权重不变）`),
  spec("054", CURVE_A_REG_7, "副词条出现率", "pct", [30, 40, 50, 60, 70, 80, 90],
    (lv, v) =>
      lv >= 7
        ? `普通卡副词条判定机会 ×${trimNum(1 + v / 100)}；每 16 鳞粉保底必定出 S 级以上副词条`
        : `普通卡副词条判定机会 ×${trimNum(1 + v / 100)}；攒满 16 鳞粉下一包必出副词条`,
    { maxLevelUnlock: "鳞粉保底触发时，必定产出 S 级以上副词条" }),
  spec("055", CURVE_A_REG_7, "首偷额外金币", "coin", [10, 18, 26, 34, 42, 50, 58],
    (_lv, v) => `可投币积攒怨气。对决首次偷牌成功时消耗 3 层，偷牌数量翻倍并额外获得 ${Math.round(v)} 金币，剩余怨气保留`),
  spec("057", CURVE_A_REG_7, "书页容量", "pages", [2, 2.5, 3, 3.5, 4, 4.5, 5],
    (_lv, v) => `使 Book! 书页容量额外增加 ${trimNum(v, 1)} 页，并在对决中保护钱包免受盗窃`),
  spec("058", CURVE_A_REG_7, "再次触发概率", "pct", [25, 29, 33, 37, 41, 45, 49],
    (_lv, v) => `使右侧相邻的卡牌有 ${Math.min(100, Math.round(v))}% 概率再次触发一次效果`,
    { formatValue: (_lv, v) => `${Math.min(100, Math.round(v))}%` }),
  spec("059", CURVE_A_REG_7, "上课奇遇奖励", "pct", [35, 41, 47, 53, 59, 65, 71],
    (_lv, v) => `积攒学时开课；上课期间买包享受 9 折，且奇遇奖励提升 +${Math.round(v)}%`),
  spec("061", CURVE_A_REG_7, "体检奖励倍率", "mult", [1.0, 1.1, 1.2, 1.3, 1.4, 1.5, 1.6],
    (_lv, v) => `每 5 分钟可花 10 金币体检。25% 获得药水，否则获 ${Math.round(16 * v)} 金币并推进 ${Math.round(20 * v)} 点旅途`),
  spec("072", CURVE_A_REG_7, "手术失手率", "minus_pct", [20, 17, 14, 11, 8, 5, 0],
    (lv, v) =>
      lv >= 7
        ? "每 10 分钟为 1 张卡牌重洗副词条，0% 失手率必定成功"
        : `每 10 分钟为 1 张卡牌重洗副词条（失手率 ${Math.max(0, Math.round(v))}%）`,
    {
      maxLevelUnlock: "重洗副词条 0% 失手率，绝不失败",
      formatValue: (_lv, v) => `${Math.max(0, Math.round(v))}% 失手率`,
    }),
  spec("073", CURVE_A_REG_7, "转祸横财金币", "coin", [25, 33, 41, 49, 57, 65, 73],
    (_lv, v) => `大凶转得 ${Math.round(v)} 金币，普通负面奇遇的基础横财至少为此数。特殊故事按剧情结算`),
  spec("074", CURVE_A_REG_7, "左侧单卡增幅", "pct", [1, 1.2, 1.4, 1.6, 1.8, 2, 2.2],
    (_lv, v) => `左侧每有 1 张出战卡，右邻主效果 +${trimNum(v, 1)}%`),
  spec("075", CURVE_A_REG_7, "变色奇遇倍率", "mult", [1.0, 1.12, 1.24, 1.36, 1.48, 1.6, 1.72],
    (_lv, v) => `岛屿事件升级为高回报变色奇遇，变色奇遇奖励按 ×${trimNum(v)} 倍率结算`),
  spec("079", CURVE_A_REG_7, "共享词条强度", "pct", [100, 106, 112, 118, 124, 130, 136],
    (_lv, v) => `将左邻已装备的副词条分享给右邻。数值效果发挥 ${Math.round(v)}%，扩容按原阶生效`,
    { formatValue: (_lv, v) => `${Math.round(v)}% 强度` }),
  spec("082", CURVE_A_REG_7, "反击额外金币", "coin", [10, 18, 26, 34, 42, 50, 58],
    (_lv, v) => `对决被偷袭时反抢 1 张最稀有卡牌并震晕对手，反击额外获得 ${Math.round(v)} 金币`),
  spec("088", CURVE_A_REG_7, "震落金币", "coin", [10, 18, 26, 34, 42, 50, 58],
    (_lv, v) => `对决开局震晕对手 1 回合且首回合无视防壁，同时震落 ${Math.round(v)} 金币`),
  spec("089", CURVE_A_REG_7, "消费退税率", "minus_pct", [16, 18, 20, 22, 24, 26, 28],
    (lv, v) => `按实付金额的 ${Math.round(v)}% 退税，最多攒 ${240 + (lv - 1) * 30} 金币。对决获胜另得 20 金币`,
    { formatValue: (_lv, v) => `${Math.round(v)}% 退税` }),
  spec("090", CURVE_A_REG_7, "开局翻牌数", "count", [2, 3, 4, 5, 6, 7, 99],
    (lv, v) =>
      lv >= 7
        ? "占用 1.5 页，猎人对决开局翻开敌方全部卡牌"
        : `占用 1.5 页，猎人对决开局翻开敌方 ${Math.round(v)} 张未翻开的卡牌`,
    {
      maxLevelUnlock: "猎人对决开局直接翻开敌方全部卡牌",
      formatValue: (lv, v) => (lv >= 7 ? "全明牌" : `翻开 ${Math.round(v)} 张`),
    }),
  spec("091", CURVE_A_REG_7, "连施额外金币", "coin", [10, 18, 26, 34, 42, 50, 58],
    (lv, v) =>
      lv >= 7
        ? `对决每回合可连续施放 2 张咒语，连施获得 ${Math.round(v)} 金币，且第 2 张咒语不增加警戒`
        : `对决每回合可连续施放 2 张咒语，每次连施额外获得 ${Math.round(v)} 金币`,
    { maxLevelUnlock: "单回合连续施放的第 2 张咒语不增加警戒值" }),
  spec("095", CURVE_A_REG_7, "旅途推进加成", "pct", [10, 14, 18, 22, 26, 30, 34],
    (_lv, v) => `对决开局展开暗幕并可隐身脱身（节奏对决每段第 5 招前额外回 1 格念气，每段限一次），旅途推进提升 +${Math.round(v)}%`),
  spec("096", CURVE_A_REG_7, "高阶咒语权重", "pct", [0, 15, 30, 45, 60, 75, 90],
    (lv, v) =>
      lv >= 7
        ? `每 5 分钟可喂食重复卡牌，每次产出 2 张咒语卡（高稀有咒语权重 +${Math.round(v)}%）`
        : v > 0
          ? `每 5 分钟可喂食重复卡牌产出 1 张咒语卡（高稀有咒语权重 +${Math.round(v)}%）`
          : "每 5 分钟可喂食多余的重复卡牌，产出 1 张实用咒语卡",
    {
      maxLevelUnlock: "每次喂食可一次产出 2 张咒语卡",
      formatValue: (lv, v) => (lv >= 7 ? `产出 2 张 · 权重 +${Math.round(v)}%` : `权重 +${Math.round(v)}%`),
    }),
  spec("097", CURVE_A_REG_7, "拍照产金", "coin", [28, 33, 38, 43, 48, 53, 58],
    (_lv, v) => `每 7 分钟可拍摄 1 张定时卡牌，立刻产出 ${Math.round(v)} 金币`),

  /* ===================== B / C / D 级常规（33 张 · Lv.1 → Lv.7 · 累计 24） ===================== */
  spec("011", CURVE_BCD_7, "奇遇奖励加成", "pct", [15, 22, 29, 36, 43, 50, 57],
    (_lv, v) => `提高正面奇遇概率（+25%）并标出最优选项，奇遇奖励提升 +${Math.round(v)}%`),
  spec("014", CURVE_FIXED_1, "剪卡经验", "exp", [2],
    () => "蓄力 2 小时，剪掉 1 张重复卡牌并给该卡 2 点经验。",
    { formatValue: () => "2 点经验" }),
  spec("020", CURVE_BCD_7, "安眠金币", "coin", [60, 80, 100, 120, 140, 160, 180],
    (_lv, v) => `任意时段连续离线满 6 小时后，回归即可领取 ${Math.round(v)} 金币安眠奖励`),
  spec("021", CURVE_BCD_7, "高稀有权重加成", "pct", [3, 6, 9, 12, 15, 18, 21],
    (_lv, v) => `对决看穿对手意图、开包透视灵光，开包出 A 级以上卡牌权重提升 +${Math.round(v)}%`),
  spec("023", CURVE_BCD_7, "奇遇奖励加成", "pct", [10, 20, 30, 40, 50, 60, 70],
    (_lv, v) => `每 8 分钟写满一章，翻开直接触发 1 次岛屿奇遇，本次奇遇奖励提升 +${Math.round(v)}%`),
  spec("025", CURVE_BCD_7, "大吉收益倍率", "mult", [1.0, 1.12, 1.24, 1.36, 1.48, 1.6, 1.72],
    (_lv, v) => `上限 5 次（每 2 分钟恢复 1 次），掷出大吉时奇运与金币收益乘以 ×${trimNum(v)}`),
  spec("027", CURVE_BCD_7, "常驻买包折扣", "minus_pct", [10, 11.5, 13, 14.5, 16, 17.5, 19],
    (_lv, v) => `商店买包享受 ${trimNum(v, 1)}% 折扣，集满 16 枚印章可撕 1 张 6 折券`,
    { formatValue: (_lv, v) => `${trimNum(v, 1)}% 折扣` }),
  spec("028", CURVE_BCD_7, "干扰额外金币", "coin", [10, 16, 22, 28, 34, 40, 46],
    (_lv, v) => `对决中令对手第 1 回合随机出牌，触发时额外获得 ${Math.round(v)} 金币`),
  spec("030", CURVE_BCD_7, "承托增幅", "pct", [20, 23.5, 27, 30.5, 34, 37.5, 41],
    (_lv, v) => `不占书页，承托 1 张生物卡牌使其主效果提升 +${trimNum(v, 1)}%`),
  spec("034", CURVE_BCD_7, "自选额外金币", "coin", [10, 16, 22, 28, 34, 40, 46],
    (_lv, v) => `对决施放偷牌咒语时可自选 1 张目标卡牌，触发时额外获得 ${Math.round(v)} 金币`),
  spec("052", CURVE_BCD_7, "消费回馈金币", "coin", [48, 55, 62, 69, 76, 83, 90],
    (_lv, v) => `抽到立得 25 金币；商店每实付 400 金币额外产出 ${Math.round(v)} 金币`),
  spec("056", CURVE_BCD_7, "复刻比例", "minus_pct", [50, 54, 58, 62, 66, 70, 74],
    (_lv, v) => `出战时记录工作台收获和冒险中最高的一笔金币，退税和返奖除外。显影领取 ${Math.round(v)}%，用后清空，冷却 12 分钟`,
    { formatValue: (_lv, v) => `${Math.round(v)}% 复刻` }),
  spec("060", CURVE_BCD_7, "折算基础金币", "coin", [24, 26, 28, 30, 32, 34, 36],
    (_lv, v) => `每 7 分钟三选一，找回未收录的 B～H 级常规卡、拿咒语或 ${Math.round(v)} 金币。缺卡收齐后改领金币`),
  spec("062", CURVE_BCD_7, "时间加速", "pct", [100, 120, 140, 160, 180, 200, 220],
    (_lv, v) => `占用 2 页，使右侧相邻的 1 张卡牌时间加速 +${Math.round(v)}%`),
  spec("063", CURVE_BCD_7, "餐点增益强度", "mult", [1.0, 1.1, 1.2, 1.3, 1.4, 1.5, 1.6],
    (_lv, v) => `每 8 分钟三选一。提速 ${Math.round(ECONOMY.mealSpeedPct * v)}% 持续 15 分钟、立即加 ${Math.round(v)} 点经验或立即推进 ${Math.round(35 * v)} 点旅途`),
  spec("069", CURVE_BCD_7, "单份产金", "coin", [10, 11, 12, 13, 14, 15, 16],
    (_lv, v) => `每 5 分钟产出 ${Math.round(v)} 金币，每连领 1 次增产 ${ECONOMY.tonicClaimPct}%，撤下清零`),
  spec("076", CURVE_BCD_7, "挪位产金", "coin", [30, 34, 38, 42, 46, 50, 54],
    (_lv, v) => `旅途前挪换位置收获 ${Math.round(v)} 金币（原位 ${Math.round(v * 0.6)} 金币）；满印记换指定包券`),
  spec("078", CURVE_BCD_7, "单份产金", "coin", [14, 15, 16, 17, 18, 19, 20],
    (_lv, v) => `每 5 分钟产出 ${Math.round(v)} 金币，每空 1 页增产 ${ECONOMY.sapphireEmpty * 100}%，独自出战可存 ${ECONOMY.sapphireSoloCharges} 份`),
  spec("083", CURVE_BCD_7, "破防额外金币", "coin", [10, 18, 26, 34, 42, 50, 58],
    (_lv, v) => `对决无视防壁与暗幕并识破事件陷阱，破防壁时额外获得 ${Math.round(v)} 金币`),
  spec("093", CURVE_BCD_7, "稿酬倍率", "mult", [1.0, 1.1, 1.2, 1.3, 1.4, 1.5, 1.6],
    (_lv, v) => `每 6 分钟领取 ${ECONOMY.catalogBase} 金币。图鉴每收录 ${ECONOMY.catalogStep} 种，稿酬额外增加 ${trimNum(v)} 金币`),
  spec("266", CURVE_BCD_7, "买包折扣", "minus_pct", [6, 7.5, 9, 10.5, 12, 13.5, 15],
    (_lv, v) => `商店买包享受 ${trimNum(v, 1)}% 折扣`,
    { formatValue: (_lv, v) => `${trimNum(v, 1)}% 折扣` }),
  spec("unnumbered-cursed-statue-of-lady-luck", CURVE_BCD_7, "暴涨奇运", "luck", [25, 30, 35, 40, 45, 50, 55],
    (_lv, v) => `开包时 50% 概率奇运 -5 点，50% 概率奇运暴涨 +${Math.round(v)} 点`),
  spec("unnumbered-holy-golden-flag", CURVE_BCD_7, "胜战金币加成", "pct", [25, 35, 45, 55, 65, 75, 85],
    (_lv, v) => `猎人对决获胜时结算金币提升 +${Math.round(v)}%，旅途推进 +10%`),
  spec("unnumbered-white-spear-of-glory", CURVE_BCD_7, "首偷额外金币", "coin", [10, 18, 26, 34, 42, 50, 58],
    (_lv, v) => `对决首回合必破防壁且首次偷牌不增加警戒，首次偷牌额外获得 ${Math.round(v)} 金币`),
  spec("673", CURVE_BCD_7, "单份产金", "coin", [6, 7, 8, 9, 10, 11, 12],
    (_lv, v) => `不占书页的生物伙伴，每 5 分钟产出 ${Math.round(v)} 金币，基础储量 3 份`),
  spec("unnumbered-antique-clock", CURVE_BCD_7, "时间加速", "pct", [20, 25, 30, 35, 40, 45, 50],
    (_lv, v) => `使右侧相邻的 1 张定时卡牌时间加速 +${Math.round(v)}%`),
  spec("084", CURVE_BCD_7, "触发奇运", "luck", [3, 6, 9, 12, 15, 18, 21],
    (_lv, v) => `反弹风险骰子大凶、防壁升级为反射（节奏对决念气上限 +1（3→4）），触发时赠送 ${Math.round(v)} 点奇运`),
  spec("101", CURVE_BCD_7, "旅途门槛降低", "minus_pct", [20, 24, 28, 32, 36, 40, 44],
    (_lv, v) => `岛屿旅途触发门槛降低 ${Math.round(v)}%`,
    { formatValue: (_lv, v) => `-${Math.round(v)}%` }),
  spec("263", CURVE_BCD_7, "奇遇金币", "coin", [8, 10, 12, 14, 16, 18, 20],
    (_lv, v) => `感恩村民：每次触发岛屿奇遇额外赠送 ${Math.round(v)} 金币`),
  spec("585", CURVE_BCD_7, "气球金币倍率", "mult", [1.0, 1.15, 1.3, 1.45, 1.6, 1.75, 1.9],
    (_lv, v) => `每 5 分钟按住充念吹大红白气球赢取金币，金币奖励按 ×${trimNum(v)} 倍率结算`),
  spec("598", CURVE_BCD_7, "单生物震落金币", "coin", [10, 13, 16, 19, 22, 25, 28],
    (_lv, v) => `对决开局按场上其他生物卡牌数量震落金币，每张生物震落 ${Math.round(v)} 金币（≥2 张额外翻开敌方未翻开的卡牌）`),
  spec("7018", CURVE_BCD_7, "生物双倍概率", "pct", [10, 13, 16, 19, 22, 25, 28],
    (_lv, v) => `鱼塘繁殖提速 50%，右侧生物有 ${Math.round(v)}% 基础机会双倍收获`),
  spec("unnumbered-non-beckoning-cat", CURVE_BCD_7, "全幅异画倍率", "mult", [1.45, 1.55, 1.65, 1.75, 1.85, 1.95, 2.05],
    (_lv, v) => `产金 -15%，异画判定机会 ×${trimNum(v)}。黑暗翡翠可消除减产`),

  /* ===================== 11 张有限消耗品（Lv.1 → Lv.7 · B/A 累计 24 / S 累计 31） ===================== */
  spec("066", CURVE_BCD_7, "可扩容上限", "count", [3, 4, 5, 6, 7, 8, 9],
    (lv) => {
      const info = slimmingTierForLevel(lv);
      return `消耗品（每瓶 ${info.bottleCharges} 剂，本存档累计上限 ${info.maxTargets} 张）：为目标卡牌写入原生扩容副词条（${info.summary.split(" · ")[2]}），空瓶可在回收屋修复`;
    },
    {
      consumableCaps: [1, 1, 1, 1, 2, 2, 3],
      formatValue: (lv) => slimmingTierForLevel(lv).summary,
    }),
  spec("032", CURVE_BCD_7, "单颗提供经验", "exp", [1, 1.4, 2, 2.4, 3, 3.4, 4],
    (lv) => {
      const cap = 4 + Math.max(1, Math.floor(lv));
      return `消耗品（共 ${cap} 颗）：喂给 1 张卡牌提供 ${candyGrantForLevel(lv).label}，用空可在回收屋修复`;
    },
    {
      consumableCaps: [5, 6, 7, 8, 9, 10, 11],
      formatValue: (lv) => `${4 + Math.max(1, Math.floor(lv))} 颗 · ${candyGrantForLevel(lv).label}`,
    }),
  spec("064", CURVE_BCD_7, "心愿权重倍率", "mult", [8, 10, 12, 14, 16, 18, 20],
    (lv, v) => `消耗品（共 ${4 + Math.max(1, Math.floor(lv))} 粒）：下一包使指定心愿卡（非 SS）出现权重乘以 ×${Math.round(v)}`,
    { consumableCaps: [5, 6, 7, 8, 9, 10, 11] }),
  spec("067", CURVE_BCD_7, "增高持续时长", "hours", [24, 28, 32, 36, 40, 44, 48],
    (lv, v) => `消耗品（共 ${4 + Math.max(1, Math.floor(lv))} 粒）：令 1 张卡牌在 ${Math.round(v)} 小时内临时等级 +1`,
    { consumableCaps: [5, 6, 7, 8, 9, 10, 11] }),
  spec("068", CURVE_BCD_7, "双倍持续时长", "minutes", [10, 12, 14, 16, 18, 20, 24],
    (lv, v) => `消耗品（共 ${4 + Math.max(1, Math.floor(lv))} 粒）：${Math.round(v)} 分钟内，口袋、鱼塘等收获必定双倍，温养和寄信经验也翻倍`,
    { consumableCaps: [5, 6, 7, 8, 9, 10, 11] }),
  spec("070", CURVE_BCD_7, "胜战额外金币", "coin", [0, 10, 20, 30, 40, 50, 60],
    (lv, v) =>
      v > 0
        ? `消耗品（共 ${4 + Math.max(1, Math.floor(lv))} 瓶）：下场对决无视防壁且首偷多抢 1 张，获胜额外获得 ${Math.round(v)} 金币`
        : `消耗品（共 ${4 + Math.max(1, Math.floor(lv))} 瓶）：下场对决无视防壁且首偷多抢 1 张卡牌`,
    {
      consumableCaps: [5, 6, 7, 8, 9, 10, 11],
      formatValue: (lv, v) => `${4 + Math.max(1, Math.floor(lv))} 瓶${v > 0 ? ` · 胜 +${Math.round(v)} 金币` : ""}`,
    }),
  spec("071", CURVE_BCD_7, "必多开包数", "count", [1, 1.5, 2, 2.5, 3, 3.5, 4],
    (lv) => `消耗品（1 瓶）：${pheromonePacksForLevel(lv).label}，空瓶可在回收屋修复`,
    {
      consumableCaps: [1, 1, 1, 1, 1, 1, 1],
      formatValue: (lv) => pheromonePacksForLevel(lv).label,
    }),
  spec("086", CURVE_BCD_7, "脱身额外金币", "coin", [0, 6, 12, 18, 24, 30, 40],
    (lv, v) => {
      const arrows = 8 + Math.max(1, Math.floor(lv)) * 2;
      return v > 0
        ? `消耗品（共 ${arrows} 支箭）：对决中安全脱身保住全部战利品，并额外获得 ${Math.round(v)} 金币`
        : `消耗品（共 ${arrows} 支箭）：对决中射出离开之箭，100% 带战利品安全脱身`;
    },
    {
      consumableCaps: [10, 12, 14, 16, 18, 20, 22],
      formatValue: (lv, v) => `${8 + Math.max(1, Math.floor(lv)) * 2} 支箭${v > 0 ? ` · +${Math.round(v)} 金币` : ""}`,
    }),
  spec("033", CURVE_S_CONS_7, "满阶持续时长", "hours", [24, 28, 32, 36, 40, 44, 48],
    (lv, v) => `消耗品（共 ${8 + Math.max(1, Math.floor(lv)) * 2} 块）：令 1 张卡牌全部副词条在 ${Math.round(v)} 小时内临时升至 SS 级`,
    { consumableCaps: [10, 12, 14, 16, 18, 20, 22] }),
  spec("065", CURVE_S_CONS_7, "长耗时推进", "pct", [0, 4, 8, 12, 16, 20, 25],
    (lv, v) => {
      const pills = 2 + Math.max(1, Math.floor(lv));
      return v > 0
        ? `消耗品（共 ${pills} 粒）：出战短计时卡刷新一轮，出战长蓄力和已开始孵化的奇蛋另推进 ${Math.round(v)}%`
        : `消耗品（共 ${pills} 粒）：出战短计时卡刷新一轮`;
    },
    {
      consumableCaps: [3, 4, 5, 6, 7, 8, 9],
      formatValue: (lv, v) => `${2 + Math.max(1, Math.floor(lv))} 粒${v > 0 ? ` · 长耗时 +${Math.round(v)}%` : ""}`,
    }),
  spec("092", CURVE_S_CONS_7, "长耗时推进", "pct", [30, 35, 40, 45, 50, 55, 60],
    (lv, v) => {
      const eggSteps = Math.max(4, Math.round(EGG_HATCH_EXP * v / 100));
      return `消耗品（共 ${8 + Math.max(1, Math.floor(lv)) * 2} 张）：立刻完成 1 张定时卡牌，或推进长耗时卡牌 +${Math.round(v)}%。奇蛋实际快进 ${eggSteps}/${EGG_HATCH_EXP} 格`;
    },
    { consumableCaps: [10, 12, 14, 16, 18, 20, 22] }),

  /* ===================== 9 颗大师蛋（孵化 12 + 觉醒 Lv.1 → Lv.7 · 总计 39） ===================== */
  spec("037", CURVE_EGG_POST_7, "全书产速加成", "pct", [6, 7, 8, 9, 10, 11, 12],
    (_lv, v) => `破壳觉醒，全队提速 +${Math.round(v)}%`,
    { hatchExp: EGG_HATCH_EXP, formatValue: (_lv, v) => `提速 ${Math.round(v)}%` }),
  spec("038", CURVE_EGG_POST_7, "异画主效加成", "pct", [25, 29, 33, 37, 41, 45, 50],
    (_lv, v) => `破壳觉醒：所有全幅异画卡牌的主效果加成提升至 +${Math.round(v)}%`,
    { hatchExp: EGG_HATCH_EXP }),
  spec("039", CURVE_EGG_POST_5, "书页容量", "pages", [2, 2.5, 3, 3.5, 4],
    (_lv, v) => `破壳觉醒：使 Book! 书页容量额外增加 ${trimNum(v, 1)} 页`,
    { hatchExp: EGG_HATCH_EXP }),
  spec("040", CURVE_EGG_POST_7, "右侧增幅", "pct", [25, 30, 35, 40, 45, 50, 55],
    (_lv, v) => `破壳觉醒：使右侧相邻的 1 张卡牌主效果提升 +${Math.round(v)}%`,
    { hatchExp: EGG_HATCH_EXP }),
  spec("041", CURVE_EGG_POST_7, "旅途推进速度", "pct", [40, 48, 56, 64, 72, 80, 90],
    (_lv, v) => `破壳觉醒：岛屿旅途进度推进速度提升 +${Math.round(v)}%`,
    { hatchExp: EGG_HATCH_EXP }),
  spec("042", CURVE_EGG_POST_7, "成长与孵蛋效率", "pct", [50, 62, 74, 86, 98, 110, 125],
    (_lv, v) => `破壳觉醒，开包、黄莺糖和温养获得的经验提升 +${Math.round(v)}%`,
    { hatchExp: EGG_HATCH_EXP }),
  spec("043", CURVE_EGG_POST_7, "概率效果倍率", "mult", [1.5, 1.6, 1.7, 1.8, 1.9, 2.0, 2.1],
    (_lv, v) => `破壳觉醒，额外开卡和产出双倍的触发机会 ×${trimNum(v)}，各自最多触发一次`,
    { hatchExp: EGG_HATCH_EXP }),
  spec("044", CURVE_EGG_POST_7, "抽卡多开概率", "pct", [20, 24, 28, 32, 36, 40, 45],
    (_lv, v) => `破壳觉醒：每次开包有 +${Math.round(v)}% 概率额外多开出 1 张卡牌`,
    { hatchExp: EGG_HATCH_EXP }),
  spec("045", CURVE_EGG_POST_7, "全书产金加成", "pct", [6, 7, 8, 9, 10, 11, 12],
    (_lv, v) => `破壳觉醒，商店买包享 9 折，全队产金 +${Math.round(v)}%`,
    { hatchExp: EGG_HATCH_EXP }),
];

export const CARD_GROWTH_SPECS: Readonly<Record<string, CardGrowthSpec>> = Object.freeze(
  Object.fromEntries(SPECS_LIST.map((s) => [s.id, s])),
);

export const GROWABLE_CARD_IDS: readonly string[] = Object.freeze(SPECS_LIST.map((s) => s.id));

export function getCardGrowthSpec(cardId: string | null | undefined): CardGrowthSpec | null {
  if (!cardId) return null;
  return CARD_GROWTH_SPECS[String(cardId)] ?? null;
}

export function getCardMaxLevel(cardId: string | null | undefined, fallback = 7): number {
  return getCardGrowthSpec(cardId)?.maxLevel ?? fallback;
}

export function getCardMaxExp(cardId: string | null | undefined): number {
  return getCardGrowthSpec(cardId)?.maxExp ?? 24;
}

export function getCardThresholds(cardId: string | null | undefined): readonly number[] {
  return getCardGrowthSpec(cardId)?.thresholds ?? CURVE_BCD_7;
}

/**
 * Resolves the primary numeric value for `cardId` at `level`.
 * Supports temporary level boosts above `maxLevel` (e.g. Lv.7 + 1 from 000/067)
 * by extending linearly using the final level step.
 */
export function resolveCardLevelValue(cardId: string, level: number, fallback = 0): number {
  const specObj = getCardGrowthSpec(cardId);
  if (!specObj || specObj.values.length === 0) return fallback;
  const lv = Math.max(1, Math.floor(Number(level) || 1));
  const vals = specObj.values;
  if (lv <= vals.length) return vals[lv - 1];
  if (vals.length === 1) return vals[0];
  const step = vals[vals.length - 1] - vals[vals.length - 2];
  // Cap special sentinel/hard-ceiling values (090 full reveal = 99, 072 0% fail rate, 007/019 100%, 039 max +4 pages)
  if (specObj.id === "090") return 99;
  if (specObj.id === "072") return 0;
  if (specObj.id === "007" || specObj.id === "019") return 100;
  if (specObj.id === "039") return 4;
  const extraSteps = Math.min(3, lv - vals.length);
  return Number((vals[vals.length - 1] + step * extraSteps).toFixed(3));
}

export function resolveCardConsumableCap(cardId: string, level: number, fallback = 1): number {
  const specObj = getCardGrowthSpec(cardId);
  const caps = specObj?.consumableCaps;
  if (!caps || caps.length === 0) return fallback;
  const lv = Math.max(1, Math.floor(Number(level) || 1));
  if (lv <= caps.length) return caps[lv - 1];
  const step = caps.length >= 2 ? caps[caps.length - 1] - caps[caps.length - 2] : 0;
  return Math.max(1, Math.round(caps[caps.length - 1] + step * Math.min(2, lv - caps.length)));
}

export function formatCardLevelValue(cardId: string, level: number): string {
  const specObj = getCardGrowthSpec(cardId);
  if (!specObj) return "";
  const val = resolveCardLevelValue(cardId, level);
  return specObj.formatValue ? specObj.formatValue(level, val) : defaultFormatValue(specObj.unit, val);
}

export function formatCardEffectLine(cardId: string, level: number): string | null {
  const specObj = getCardGrowthSpec(cardId);
  if (!specObj) return null;
  const val = resolveCardLevelValue(cardId, level);
  return specObj.effectLine(level, val);
}

export interface CardLevelProgress {
  level: number;
  maxLevel: number;
  exp: number;
  nextExp: number | null;
  stepCopies: number;
  stepNeed: number | null;
  progress: number;
  maxed: boolean;
  /** True only for master eggs still incubating below hatchExp (24 v4 units). */
  isEggUnhatched: boolean;
  eggProgress: number;
  eggTarget: number;
}

export function computeCardLevelById(
  cardId: string,
  exp: number,
  options: { hatched?: boolean } = {},
): CardLevelProgress {
  const specObj = getCardGrowthSpec(cardId);
  // 000 is a rules-default card: once it is present in Book! it behaves as
  // permanently maxed, even when an old save has no explicit cardExp entry.
  const safeExp = cardId === "000" ? (specObj?.maxExp ?? CURVE_SS_3[CURVE_SS_3.length - 1]) : Math.max(0, Math.floor(Number(exp) || 0));
  if (!specObj) {
    // Fallback for unknown IDs
    const thresholds = CURVE_BCD_7;
    let level = 1;
    for (let i = 1; i < thresholds.length; i += 1) {
      if (safeExp >= thresholds[i]) level = i + 1;
    }
    const maxLevel = thresholds.length;
    const maxed = level >= maxLevel;
    const floor = thresholds[level - 1] ?? 0;
    const nextExp = maxed ? null : thresholds[level] ?? null;
    const stepNeed = nextExp === null ? null : Math.max(1, nextExp - floor);
    const stepCopies = stepNeed === null ? 0 : Math.max(0, Math.min(stepNeed, safeExp - floor));
    return {
      level,
      maxLevel,
      exp: safeExp,
      nextExp,
      stepCopies,
      stepNeed,
      progress: stepNeed === null ? 1 : Number((stepCopies / stepNeed).toFixed(3)),
      maxed,
      isEggUnhatched: false,
      eggProgress: 0,
      eggTarget: 0,
    };
  }

  if (specObj.hatchExp > 0) {
    const isHatched = options.hatched !== undefined ? Boolean(options.hatched) : safeExp >= specObj.hatchExp;
    if (!isHatched) {
      const clamped = Math.min(specObj.hatchExp, safeExp);
      return {
        level: 1,
        maxLevel: specObj.maxLevel,
        exp: safeExp,
        nextExp: specObj.hatchExp,
        stepCopies: clamped,
        stepNeed: specObj.hatchExp,
        progress: Number((clamped / specObj.hatchExp).toFixed(3)),
        maxed: false,
        isEggUnhatched: true,
        eggProgress: clamped,
        eggTarget: specObj.hatchExp,
      };
    }
    // Hatched master egg: Lv.1 starts at hatchExp (24), grows Lv.1 -> Lv.7 via post-hatch EXP.
    const awakeExp = Math.max(0, safeExp - specObj.hatchExp);
    const thresholds = specObj.thresholds;
    let level = 1;
    for (let i = 1; i < thresholds.length; i += 1) {
      if (awakeExp >= thresholds[i]) level = i + 1;
    }
    const maxed = level >= specObj.maxLevel;
    const floor = thresholds[level - 1] ?? 0;
    const nextAwake = maxed ? null : thresholds[level] ?? null;
    const stepNeed = nextAwake === null ? null : Math.max(1, nextAwake - floor);
    const stepCopies = stepNeed === null ? 0 : Math.max(0, Math.min(stepNeed, awakeExp - floor));
    return {
      level,
      maxLevel: specObj.maxLevel,
      exp: Math.max(specObj.hatchExp, safeExp),
      nextExp: nextAwake === null ? null : specObj.hatchExp + nextAwake,
      stepCopies,
      stepNeed,
      progress: stepNeed === null ? 1 : Number((stepCopies / stepNeed).toFixed(3)),
      maxed,
      isEggUnhatched: false,
      eggProgress: specObj.hatchExp,
      eggTarget: specObj.hatchExp,
    };
  }

  const thresholds = specObj.thresholds;
  let level = 1;
  for (let i = 1; i < thresholds.length; i += 1) {
    if (safeExp >= thresholds[i]) level = i + 1;
  }
  const maxed = level >= specObj.maxLevel;
  const floor = thresholds[level - 1] ?? 0;
  const nextExp = maxed ? null : thresholds[level] ?? null;
  const stepNeed = nextExp === null ? null : Math.max(1, nextExp - floor);
  const stepCopies = stepNeed === null ? 0 : Math.max(0, Math.min(stepNeed, safeExp - floor));
  return {
    level,
    maxLevel: specObj.maxLevel,
    exp: safeExp,
    nextExp,
    stepCopies,
    stepNeed,
    progress: stepNeed === null ? 1 : Number((stepCopies / stepNeed).toFixed(3)),
    maxed,
    isEggUnhatched: false,
    eggProgress: 0,
    eggTarget: 0,
  };
}

export interface CardGrowthLadderRow {
  level: number;
  expNeeded: number;
  totalExp: number;
  valueText: string;
  effectLine: string;
  maxUnlock?: string;
}

export function buildCardGrowthLadder(cardId: string): CardGrowthLadderRow[] {
  const specObj = getCardGrowthSpec(cardId);
  if (!specObj) return [];
  const rows: CardGrowthLadderRow[] = [];
  const startingLevel = cardId === "000" ? specObj.maxLevel : 1;
  for (let lv = startingLevel; lv <= specObj.maxLevel; lv += 1) {
    const prev = lv === 1 ? 0 : specObj.thresholds[lv - 2] ?? 0;
    const cur = specObj.thresholds[lv - 1] ?? 0;
    rows.push({
      level: lv,
      expNeeded: lv === startingLevel ? specObj.hatchExp : Math.max(1, cur - prev),
      totalExp: lv === startingLevel ? specObj.hatchExp : specObj.hatchExp + cur,
      valueText: formatCardLevelValue(cardId, lv),
      effectLine: formatCardEffectLine(cardId, lv) ?? "",
      ...(lv === specObj.maxLevel && specObj.maxLevelUnlock ? { maxUnlock: specObj.maxLevelUnlock } : {}),
    });
  }
  return rows;
}

export function resolveCardEffectLine(cardId: string, level: number): string {
  return formatCardEffectLine(cardId, level) ?? "";
}

export interface NextLevelPreview {
  currentLevel: number;
  nextLevel: number;
  maxLevel: number;
  expRemaining: number;
  statLabel: string;
  currentValue: string;
  nextValue: string;
  nextEffectLine: string;
  nextIsMaxUnlock: string | null;
}

export function getNextLevelPreview(
  cardId: string,
  exp: number,
  options: { hatched?: boolean } = {},
): NextLevelPreview | null {
  const specObj = getCardGrowthSpec(cardId);
  if (!specObj) return null;
  const cur = computeCardLevelById(cardId, exp, options);
  if (cur.isEggUnhatched || cur.maxed || cur.stepNeed == null) return null;
  const nextLevel = cur.level + 1;
  return {
    currentLevel: cur.level,
    nextLevel,
    maxLevel: specObj.maxLevel,
    expRemaining: Math.max(1, cur.stepNeed - cur.stepCopies),
    statLabel: specObj.statLabel,
    currentValue: formatCardLevelValue(cardId, cur.level),
    nextValue: formatCardLevelValue(cardId, nextLevel),
    nextEffectLine: formatCardEffectLine(cardId, nextLevel) ?? "",
    nextIsMaxUnlock: nextLevel === specObj.maxLevel ? (specObj.maxLevelUnlock ?? null) : null,
  };
}

/**
 * Lossless one-time migration from growthVersion=2 (old [0,1,3,8,18] / [0,1,4] / [0,12])
 * into growthVersion=3 (SS 3-tier [0,4,12], all other 107 cards 7-tier, master eggs 12 + 7-tier).
 *
 * Guarantees:
 *  - Old maxed SS (Lv.5, exp>=18) preserves MAX status -> new Lv.3 (exp=12).
 *  - Old Lv.2..4 SS maps cleanly onto new Lv.2 with proportional progress.
 *  - Old 5-tier cards keep their exact level (Lv.5 stays Lv.5, opening Lv.5 -> Lv.7).
 *  - Old 3-tier cards keep their exact level (Lv.3 stays Lv.3, opening Lv.3 -> Lv.7).
 *  - Hatched master eggs normalize to exp >= 12 (Awake Lv.1, opening Lv.1 -> Lv.7).
 */
const OLD_V2_FIVE_TIER: readonly number[] = [0, 1, 3, 8, 18];
const OLD_V2_THREE_TIER: readonly number[] = [0, 1, 4];
const OLD_V2_THREE_TIER_IDS: ReadonlySet<string> = new Set([
  "005", "012", "035", "055", "060", "061", "063", "072", "091", "099", "585",
  "032", "033", "064", "065", "066", "067", "068", "070", "071", "086", "092",
]);

// Immutable growth curves from the v3 save unit scale. Keep these separate
// from the live v4 curves: 017 changed from SS's old three tiers to seven
// tiers, while all other live thresholds are now doubled.
const HISTORICAL_V3_EGG_HATCH_EXP = 12;
const HISTORICAL_V3_SS_IDS: ReadonlySet<string> = new Set([
  "000", "001", "002", "017", "081", "102", "110",
]);
const HISTORICAL_V3_S_CONSUMABLE_IDS: ReadonlySet<string> = new Set(["033", "065", "092"]);
const HISTORICAL_V3_SS_THRESHOLDS: readonly number[] = [0, 4, 12];
const HISTORICAL_V3_S_REG_THRESHOLDS: readonly number[] = [0, 1, 3, 7, 13, 21, 32];
const HISTORICAL_V3_S_CONS_THRESHOLDS: readonly number[] = [0, 1, 3, 7, 13, 21, 31];
const HISTORICAL_V3_A_THRESHOLDS: readonly number[] = [0, 1, 3, 6, 11, 18, 27];
const HISTORICAL_V3_BCD_THRESHOLDS: readonly number[] = [0, 1, 3, 6, 10, 16, 24];

function sameThresholds(a: readonly number[], b: readonly number[]): boolean {
  return a.length === b.length && a.every((value, index) => value === b[index]);
}

function historicalV3ThresholdsForCard(id: string, specObj: CardGrowthSpec): readonly number[] {
  if (MASTER_EGG_SET.has(id)) return [0, HISTORICAL_V3_EGG_HATCH_EXP];
  if (HISTORICAL_V3_SS_IDS.has(id)) return HISTORICAL_V3_SS_THRESHOLDS;
  if (HISTORICAL_V3_S_CONSUMABLE_IDS.has(id)) return HISTORICAL_V3_S_CONS_THRESHOLDS;
  // 012 / 015 are now fixed-effect cards, but their old saves still used
  // the S-rank seven-tier meter. 014 was a B-rank card.
  if (id === "012" || id === "015" || sameThresholds(specObj.thresholds, CURVE_S_REG_7)) {
    return HISTORICAL_V3_S_REG_THRESHOLDS;
  }
  if (sameThresholds(specObj.thresholds, CURVE_S_CONS_7)) return HISTORICAL_V3_S_CONS_THRESHOLDS;
  if (sameThresholds(specObj.thresholds, CURVE_A_REG_7) || sameThresholds(specObj.thresholds, CURVE_EGG_POST_7)) {
    return HISTORICAL_V3_A_THRESHOLDS;
  }
  return HISTORICAL_V3_BCD_THRESHOLDS;
}

export function migrateCardExpV2ToV3(
  cardId: string,
  oldExp: number,
  options: { hatched?: boolean } = {},
): number {
  const id = String(cardId);
  const safe = Math.max(0, Math.floor(Number(oldExp) || 0));
  const specObj = getCardGrowthSpec(id);
  if (!specObj) return safe;

  // Master eggs: keep incubation 0..11 untouched; hatched eggs normalize to >= 12 (Awake Lv.1).
  if (specObj.hatchExp > 0) {
    return options.hatched || safe >= HISTORICAL_V3_EGG_HATCH_EXP
      ? Math.max(HISTORICAL_V3_EGG_HATCH_EXP, safe)
      : Math.min(HISTORICAL_V3_EGG_HATCH_EXP, safe);
  }

  if (safe === 0) return 0;

  // SS cards: old 5-tier [0,1,3,8,18] -> historical v3 [0,4,12].
  if (HISTORICAL_V3_SS_IDS.has(id)) {
    if (safe >= 18) return HISTORICAL_V3_SS_THRESHOLDS[2];
    if (safe >= 8) return HISTORICAL_V3_SS_THRESHOLDS[1] + 4;
    if (safe >= 3) return 4; // Old Lv.3 -> Lv.2
    if (safe >= 1) return 2; // Old Lv.2 -> Lv.1 50% toward Lv.2
    return 0;
  }

  // Regular / consumable cards migrating to historical v3 seven-tier curves:
  // preserve exact level + ceil partial progress.
  const oldThresholds = OLD_V2_THREE_TIER_IDS.has(id) ? OLD_V2_THREE_TIER : OLD_V2_FIVE_TIER;
  let oldLevel = 1;
  for (let i = 1; i < oldThresholds.length; i += 1) {
    if (safe >= oldThresholds[i]) oldLevel = i + 1;
  }
  const newThresholds = historicalV3ThresholdsForCard(id, specObj);
  const targetIdx = Math.min(newThresholds.length - 1, oldLevel - 1);
  if (oldLevel >= oldThresholds.length) {
    // Old maxed Lv.5 -> exact new Lv.5 floor; old maxed Lv.3 -> exact new Lv.3 floor
    return newThresholds[targetIdx];
  }
  const oldFloor = oldThresholds[targetIdx] ?? 0;
  const oldCeil = oldThresholds[targetIdx + 1] ?? oldFloor + 1;
  const frac = Math.max(0, Math.min(0.99, (safe - oldFloor) / Math.max(1, oldCeil - oldFloor)));
  const newFloor = newThresholds[targetIdx] ?? 0;
  const newSpan = Math.max(1, (newThresholds[targetIdx + 1] ?? newFloor + 1) - newFloor);
  const step = Math.ceil(frac * newSpan);
  return newFloor + Math.max(0, Math.min(newSpan - 1, step));
}
