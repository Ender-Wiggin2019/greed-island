/* ============================================================================
 * GREED ISLAND v2 — Lightweight 5-Tag Card Classification
 *
 * Keeps Deck-building intuitive and expressive without heavy taxonomy trees:
 *  - creature   【生物】(19): Amplified ×2 by 001 一坪的密林, +25% by 030 愿望软垫
 *  - consumable 【消耗】(12+1): Finite charges, vanishes at 0 (dex kept), repairable in 036 回收屋
 *  - gem        【宝石】(9):  Amplified ×2 by 081 蓝色行星
 *  - egg        【奇蛋】(10): 037–045 Master Eggs + 007 Pregnancy Stone (unified hatch animation)
 *  - armory     【武装】(13): Hunter Duel weapons, armor & combat tools
 * ============================================================================ */

import type { CardFilterTagDescriptor, CardFilterTagId, CardTagDescriptor, CardTagId } from "./types.ts";
import { cardRegistry } from "../cards/index.ts";

export const CARD_TAG_META: Readonly<Record<CardTagId, CardTagDescriptor>> = Object.freeze({
  creature: Object.freeze({ id: "creature", label: "生物", accent: "leaf" }),
  consumable: Object.freeze({ id: "consumable", label: "消耗", accent: "coral" }),
  gem: Object.freeze({ id: "gem", label: "宝石", accent: "sky" }),
  egg: Object.freeze({ id: "egg", label: "奇蛋", accent: "sun" }),
  armory: Object.freeze({ id: "armory", label: "武装", accent: "violet" }),
});

/**
 * Binder-only yield groupings. Keep these separate from CardTagId so gameplay
 * code continues to see the compact five-tag taxonomy above. A short yield is
 * a repeatable Book! timer/charge cycle; a long yield is a sanctuary or egg
 * that keeps elapsed progress while removed; timed is the union shown by the
 * broadest yield filter.
 */
export const SHORT_YIELD_CARD_IDS: ReadonlySet<string> = new Set([
  "003", "006", "008", "009", "015", "022", "023", "046", "051", "056", "059", "060", "061",
  "063", "069", "072", "078", "093", "096", "097", "099", "585", "673",
]);

export const LONG_YIELD_CARD_IDS: ReadonlySet<string> = new Set(cardRegistry.derivePausePreserveIds());

export const TIMED_YIELD_CARD_IDS: ReadonlySet<string> = new Set([
  ...SHORT_YIELD_CARD_IDS,
  ...LONG_YIELD_CARD_IDS,
  // Passive support cards do not have their own widget manifest, but their
  // documented effect explicitly accelerates timed/long-cycle production.
  "026", "047",
]);

export const CARD_FILTER_TAG_META: Readonly<Record<CardFilterTagId, CardFilterTagDescriptor>> = Object.freeze({
  creature: Object.freeze({ id: "creature", label: "生物", accent: "leaf" }),
  consumable: Object.freeze({ id: "consumable", label: "消耗", accent: "coral" }),
  gem: Object.freeze({ id: "gem", label: "宝石", accent: "sky" }),
  egg: Object.freeze({ id: "egg", label: "奇蛋", accent: "sun" }),
  armory: Object.freeze({ id: "armory", label: "武装", accent: "violet" }),
  yield_short: Object.freeze({ id: "yield_short", label: "短周期收益", accent: "sea" }),
  yield_long: Object.freeze({ id: "yield_long", label: "长周期收益", accent: "violet" }),
  yield_timed: Object.freeze({ id: "yield_timed", label: "定时收益", accent: "sun" }),
});

/** 15 Creature cards (eat 001 一坪的密林 ×2 & 030 愿望软垫 +25%; E–H wild cards stay plain collectibles) */
export const CREATURE_TAG_IDS: ReadonlySet<string> = new Set([
  "022", // 脱拉A梦
  "035", // 变色龙猫
  "049", // 掌上人鱼
  "050", // 掌上恐龙
  "051", // 掌上飞龙
  "052", // 珍珠蝗虫
  "053", // 国王白大甲虫
  "054", // 千年凤蝶
  "096", // 千里眼之蛇
  "098", // 银犬
  "099", // 佣人熊猫
  "585", // 泡泡马
  "598", // 群狼之首
  "673", // 绿球藻
  "7018", // 奇顿
]);

/** 11 finite-charge Consumable cards (use -> -1, 0 -> vanish from stock, repairable in 036) */
export const CONSUMABLE_TAG_IDS: ReadonlySet<string> = new Set([
  "032", // 黄莺糖 (5)
  "033", // 荷尔蒙饼干 (10)
  "064", // 魔女的媚药 (5)
  "065", // 魔女的回春药 (3)
  "066", // 魔女的瘦身药 (5)
  "067", // 长老的增高药 (5)
  "068", // 长老的精力增强药 (5)
  "070", // 疯狂博士的肌肉增强剂 (5)
  "071", // 疯狂博士的费洛蒙剂 (5)
  "086", // 挫折之弓 (10 支箭)
  "092", // 影武者套票 (10 张)
]);

/** 9 Gem cards (eat 081 蓝色行星 ×2) */
export const GEM_TAG_IDS: ReadonlySet<string> = new Set([
  "073", // 黑暗翡翠
  "074", // 贤者的海蓝宝石
  "075", // 奇运亚历山大变色石
  "076", // 流浪的红宝石
  "077", // 召唤美的绿宝石
  "078", // 孤独的蓝宝石
  "079", // 彩虹钻石
  "080", // 浮游石
  "081", // 蓝色行星
]);

/** 10 Egg / Stone Incubation cards (037–045 + 007) — derived from `cardRegistry` */
export const EGG_TAG_IDS: ReadonlySet<string> = new Set(cardRegistry.deriveEggIds());

/** 14 Armory / Duel combat equipment cards */
export const ARMORY_TAG_IDS: ReadonlySet<string> = new Set([
  "028", // 见异思迁遥控器
  "034", // 万能问卷
  "082", // 天罚之杖
  "083", // 真实之剑
  "084", // 圣骑士的首饰
  "085", // 替身之铠
  "086", // 挫折之弓 (dual tag: armory + consumable)
  "087", // 信念之盾
  "088", // 不死的大金槌
  "090", // 记忆之盔
  "091", // 模型王
  "094", // 盗贼之剑
  "095", // 秘密斗篷
  "unnumbered-holy-golden-flag", // 777 神圣金旗
  "unnumbered-white-spear-of-glory", // 778 荣耀白枪
]);

/** Long-cycle sanctuary/egg cards whose progress PAUSES instead of resetting when removed from Book! */
export const PAUSE_PRESERVE_CARD_IDS: ReadonlySet<string> = new Set(cardRegistry.derivePausePreserveIds());

/** Protected starter anchor card that can never be destroyed/consumed/mailed away */
export const INDESTRUCTIBLE_CARD_IDS: ReadonlySet<string> = new Set(["022"]);

/**
 * Non-workbench passive / aura Book! cards (1:1 with `PASSIVE_PRIMARY_EFFECTS`).
 * 035 变色龙猫 can ONLY mimic these passive cards — workbench active widgets and
 * consumables cannot be copied.
 */
export const PASSIVE_DECK_CARD_IDS: ReadonlySet<string> = new Set([
  "000",
  "001",
  "002",
  "010",
  "011",
  "016",
  "018",
  "019",
  "021",
  "024",
  "026",
  "028",
  "030",
  "034",
  "047",
  "048",
  "049",
  "050",
  "052",
  "053",
  "057",
  "058",
  "062",
  "073",
  "074",
  "075",
  "077",
  "079",
  "080",
  "081",
  "082",
  "083",
  "084",
  "085",
  "087",
  "088",
  "090",
  "094",
  "095",
  "101",
  "110",
  "263",
  "266",
  "598",
  "7018",
  "unnumbered-antique-clock",
  "unnumbered-cursed-statue-of-lady-luck",
  "unnumbered-holy-golden-flag",
  "unnumbered-non-beckoning-cat",
  "unnumbered-white-spear-of-glory",
]);

export function isChameleonMimicableCard(cardId: string | null | undefined): boolean {
  if (!cardId) return false;
  const id = String(cardId);
  return id !== "035" && PASSIVE_DECK_CARD_IDS.has(id);
}

export function getCardTagIds(cardId: string): CardTagId[] {
  const id = String(cardId);
  const tags: CardTagId[] = [];
  if (CREATURE_TAG_IDS.has(id)) tags.push("creature");
  if (CONSUMABLE_TAG_IDS.has(id)) tags.push("consumable");
  if (GEM_TAG_IDS.has(id)) tags.push("gem");
  if (EGG_TAG_IDS.has(id)) tags.push("egg");
  if (ARMORY_TAG_IDS.has(id)) tags.push("armory");
  return tags;
}

export function getCardTagDescriptors(cardId: string): CardTagDescriptor[] {
  return getCardTagIds(cardId).map((t) => CARD_TAG_META[t]);
}

/** Returns gameplay tags plus the binder-only yield facets without changing CardTagId. */
export function getCardFilterTagIds(cardId: string): CardFilterTagId[] {
  const id = String(cardId);
  const tags = [...getCardTagIds(id)] as CardFilterTagId[];
  if (SHORT_YIELD_CARD_IDS.has(id)) tags.push("yield_short");
  if (LONG_YIELD_CARD_IDS.has(id)) tags.push("yield_long");
  if (TIMED_YIELD_CARD_IDS.has(id)) tags.push("yield_timed");
  return tags;
}

export function getCardFilterTagDescriptors(cardId: string): CardFilterTagDescriptor[] {
  return getCardFilterTagIds(cardId).map((tag) => CARD_FILTER_TAG_META[tag]);
}

export function hasCardFilterTag(cardId: string, tag: CardFilterTagId): boolean {
  const id = String(cardId);
  if (tag === "yield_short") return SHORT_YIELD_CARD_IDS.has(id);
  if (tag === "yield_long") return LONG_YIELD_CARD_IDS.has(id);
  if (tag === "yield_timed") return TIMED_YIELD_CARD_IDS.has(id);
  return hasCardTag(id, tag);
}

export function hasCardTag(cardId: string, tag: CardTagId): boolean {
  const id = String(cardId);
  switch (tag) {
    case "creature":
      return CREATURE_TAG_IDS.has(id);
    case "consumable":
      return CONSUMABLE_TAG_IDS.has(id);
    case "gem":
      return GEM_TAG_IDS.has(id);
    case "egg":
      return EGG_TAG_IDS.has(id);
    case "armory":
      return ARMORY_TAG_IDS.has(id);
    default:
      return false;
  }
}

// A multiplier can travel through the pipeline even when the receiving card
// only grants a fixed permission, page count, or battle rule. Those cards
// must never advertise a percentage that has no effect on the outcome.
const SCALABLE_PRIMARY = new Set([
  ...cardRegistry.deriveScalablePrimaryIds(),
  "001", "004", "006", "008", "011", "013", "015", "016", "018",
  "020", "026", "027", "031", "040", "047", "048", "049",
  "050", "051", "052", "053", "054", "058", "060", "061", "062", "074",
  "076", "077", "081", "089", "096", "097", "098", "099",
  "101", "102", "110", "263", "266", "585", "7018", "unnumbered-antique-clock",
  "unnumbered-non-beckoning-cat", "unnumbered-holy-golden-flag",
]);

export function supportsPrimaryBoost(cardId: string): boolean {
  return SCALABLE_PRIMARY.has(cardId);
}
