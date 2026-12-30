import { repeatedChance } from "./effect-scaling.ts";

/* ============================================================================
 * GREED ISLAND v2 — Scarce A/S/SS Auxiliary Sub-Affixes (v6 Finalized)
 *
 * Only 7 auxiliary sub-affixes exist, exclusively at A / S / SS ranks:
 *  - expand   扩容: A 半页 | S 不占页 | SS 不占页且 Book! 容量 +1 页
 *  - amplify  增幅: 主效果与 Buff +10% / +18% / +28%
 *  - haste    迅捷: 产出或冷却速度 +15% / +25% / +35%
 *  - capacity 丰饶: 储存格数或次数上限 +1 / +2 / +3
 *  - insight  悟性: 成长与孵化效率 +50% / +75% / ×2
 *  - wander   旅运: 每次触发额外推进 +5 / +10 / +18 旅途事件进度
 *  - fortune  吉兆: 5% / 10% / 25% 概率触发双倍效果
 * ============================================================================ */

import type {
  CardAffixStateV5,
  SubAffix,
  SubAffixDescriptor,
  SubAffixId,
  SubAffixRank,
} from "./types.ts";

export const SUB_AFFIX_RANKS: readonly SubAffixRank[] = Object.freeze(["A", "S", "SS"]);

export const NORMAL_SUB_AFFIX_CHANCE = 0.28; // 72% blank / 28% awaken A+

const RANK_ACCENT: Record<SubAffixRank, string> = {
  A: "var(--rar-a)",
  S: "var(--rar-s)",
  SS: "var(--rar-ss)",
};

interface SubAffixSpec<V> {
  id: SubAffixId;
  name: string;
  weight: number;
  values: Record<SubAffixRank, V>;
  text: (v: V) => string;
  detail: (v: V) => string;
}

export const SUB_AFFIX_DEFS = Object.freeze({
  expand: {
    id: "expand",
    name: "扩容",
    weight: 10,
    values: {
      A: { pageCost: 0.5, bonusPages: 0 },
      S: { pageCost: 0, bonusPages: 0 },
      SS: { pageCost: 0, bonusPages: 1 },
    },
    text: (v) => (v.pageCost > 0 ? "只占半页" : v.bonusPages > 0 ? "不占页且容量 +1 页" : "不占页"),
    detail: (v) =>
      v.pageCost > 0
        ? "放入 Book! 时仅占用 0.5 页"
        : v.bonusPages > 0
          ? "放入 Book! 不占页，并额外扩大 Book! 容量 +1 页"
          : "放入 Book! 时不占用书页",
  } satisfies SubAffixSpec<{ pageCost: number; bonusPages: number }>,

  amplify: {
    id: "amplify",
    name: "增幅",
    weight: 16,
    values: {
      A: 0.1,
      S: 0.18,
      SS: 0.28,
    },
    text: (v) => `效果强度 +${Math.round(v * 100)}%`,
    detail: (v) => `这张卡的效果数值提升 +${Math.round(v * 100)}%`,
  } satisfies SubAffixSpec<number>,

  haste: {
    id: "haste",
    name: "迅捷",
    weight: 16,
    values: {
      A: 0.15,
      S: 0.25,
      SS: 0.35,
    },
    text: (v) => `产出更快 +${Math.round(v * 100)}%`,
    detail: (v) => `这张卡的产出与冷却速度加快 +${Math.round(v * 100)}%`,
  } satisfies SubAffixSpec<number>,

  capacity: {
    id: "capacity",
    name: "丰饶",
    weight: 14,
    values: {
      A: 1,
      S: 2,
      SS: 3,
    },
    text: (v) => `可存上限 +${v}`,
    detail: (v) => `这张卡能攒下的产出或可用次数上限 +${v}`,
  } satisfies SubAffixSpec<number>,

  insight: {
    id: "insight",
    name: "悟性",
    weight: 14,
    values: {
      A: { growthMult: 1.5, maxLevelBonus: 0 },
      S: { growthMult: 1.75, maxLevelBonus: 0 },
      SS: { growthMult: 2, maxLevelBonus: 0 },
    },
    text: (v) =>
      v.growthMult >= 2
        ? "成长 ×2"
        : `成长与孵化效率 +${Math.round((v.growthMult - 1) * 100)}%`,
    detail: (v) =>
      v.growthMult >= 2
        ? "本卡成长与孵化效率翻倍（×2）"
        : `本卡成长与孵化效率提升 +${Math.round((v.growthMult - 1) * 100)}%`,
  } satisfies SubAffixSpec<{ growthMult: number; maxLevelBonus: number }>,

  wander: {
    id: "wander",
    name: "旅运",
    weight: 15,
    values: {
      A: 5,
      S: 10,
      SS: 18,
    },
    text: (v) => `旅途进度 +${v}`,
    detail: (v) => `每次使用这张卡，岛屿旅途额外前进 ${v} 步`,
  } satisfies SubAffixSpec<number>,

  fortune: {
    id: "fortune",
    name: "吉兆",
    weight: 15,
    values: {
      A: { doubleChance: 0.05, bonusLuck: 0 },
      S: { doubleChance: 0.1, bonusLuck: 0 },
      SS: { doubleChance: 0.25, bonusLuck: 0 },
    },
    text: (v) => `${Math.round(v.doubleChance * 100)}% 几率双倍`,
    detail: (v) => `使用这张卡时有 ${Math.round(v.doubleChance * 100)}% 几率得到双倍收获`,
  } satisfies SubAffixSpec<{ doubleChance: number; bonusLuck: number }>,
});

export const SUB_AFFIX_IDS: readonly SubAffixId[] = Object.freeze(
  Object.keys(SUB_AFFIX_DEFS) as SubAffixId[],
);

export function subAffixRankOrder(rank: string): number {
  if (rank === "SS") return 3;
  if (rank === "S") return 2;
  return 1;
}

export function isSubAffixId(id: string): id is SubAffixId {
  return Object.prototype.hasOwnProperty.call(SUB_AFFIX_DEFS, id);
}

export function normalizeSubAffixRank(rank: string | undefined): SubAffixRank {
  const up = String(rank || "A").toUpperCase();
  if (up === "SS") return "SS";
  if (up === "S") return "S";
  return "A";
}

export function describeSubAffix(affix: SubAffix | null | undefined, cardId?: string): SubAffixDescriptor | null {
  if (!affix || !isSubAffixId(affix.id)) return null;
  const rank = normalizeSubAffixRank(affix.rank);
  const def = SUB_AFFIX_DEFS[affix.id] as SubAffixSpec<unknown>;
  const val = def.values[rank];
  let text = def.text(val);
  let detail = def.detail(val);
  // 089 converts its effect multiplier to a diminishing rebate rate.
  if (cardId === "089" && affix.id === "fortune") {
    const pct = Math.round(SUB_AFFIX_DEFS.fortune.values[rank].doubleChance * 100);
    text = `${pct}% 几率退税倍率翻倍`;
    detail = `领取时有 ${pct}% 几率使效果倍率翻倍，提高退税率，等级上限不变`;
  } else if (cardId === "089" && affix.id === "amplify") {
    const pct = Math.round(SUB_AFFIX_DEFS.amplify.values[rank] * 100);
    text = `退税倍率 +${pct}%`;
    detail = `效果倍率 +${pct}%，提高退税率，等级上限不变`;
  }
  return {
    id: affix.id,
    name: def.name,
    rank,
    short: `${def.name} ${rank}`,
    text,
    detail,
    accent: RANK_ACCENT[rank],
  };
}

export function maxSubAffixSlots(hasAltArt: boolean): number {
  return hasAltArt ? 2 : 1;
}

function pickWeighted<T>(items: Array<[T, number]>, random: () => number): T {
  const total = items.reduce((sum, [, w]) => sum + Math.max(0, w), 0);
  let r = Math.min(0.999999, Math.max(0, random())) * total;
  for (const [item, w] of items) {
    r -= Math.max(0, w);
    if (r < 0) return item;
  }
  return items[items.length - 1][0];
}

export interface RollSubAffixOptions {
  variant?: "normal" | "alt";
  random?: () => number;
  /** Multiplier from 054 千年凤蝶 passive Buff (e.g., 1.3..1.8) */
  awakenRateMult?: number;
  /** Guaranteed high tier (S/SS) from 054 撒粉 Buff or 072 整形机 */
  guaranteed?: boolean;
  highTierOnly?: boolean;
  excludeIds?: Iterable<SubAffixId>;
}

/**
 * Rolls a scarce A/S/SS auxiliary sub-affix for a deckable card pull.
 * Returns null on the 72% clean normal pull.
 */
export function rollSubAffixV5(options: RollSubAffixOptions = {}): SubAffix | null {
  const {
    variant = "normal",
    random = Math.random,
    awakenRateMult = 1,
    guaranteed = false,
    highTierOnly = false,
    excludeIds = [],
  } = options;

  const isAlt = variant === "alt";
  if (!isAlt && !guaranteed) {
    const chance = repeatedChance(NORMAL_SUB_AFFIX_CHANCE, Math.max(1, awakenRateMult));
    if (random() >= chance) return null;
  }

  const excluded = new Set(excludeIds);
  const candidates = SUB_AFFIX_IDS.filter((id) => !excluded.has(id));
  const pool = candidates.length > 0 ? candidates : [...SUB_AFFIX_IDS];
  const id = pickWeighted(
    pool.map((aid) => [aid, SUB_AFFIX_DEFS[aid].weight]),
    random,
  );

  const rankTable: Array<[SubAffixRank, number]> = highTierOnly
    ? [
        ["S", 70],
        ["SS", 30],
      ]
    : isAlt
      ? [
          ["A", 48],
          ["S", 36],
          ["SS", 16],
        ]
      : [
          ["A", 65],
          ["S", 27],
          ["SS", 8],
        ];
  const rank = pickWeighted(rankTable, random);
  return { id, rank };
}

export function normalizeCardAffixStateV5(
  raw: Partial<CardAffixStateV5> | null | undefined,
  hasAltArt = false,
): CardAffixStateV5 {
  const map = new Map<SubAffixId, SubAffixRank>();
  if (Array.isArray(raw?.unlocked)) {
    for (const item of raw.unlocked) {
      if (!item || !isSubAffixId(String(item.id))) continue;
      const id = item.id as SubAffixId;
      const rank = normalizeSubAffixRank(item.rank);
      const prev = map.get(id);
      if (!prev || subAffixRankOrder(rank) > subAffixRankOrder(prev)) {
        map.set(id, rank);
      }
    }
  }
  const unlocked: SubAffix[] = [...map.entries()]
    .map(([id, rank]) => ({ id, rank }))
    .sort((a, b) => subAffixRankOrder(b.rank) - subAffixRankOrder(a.rank) || a.id.localeCompare(b.id));

  const slots = maxSubAffixSlots(hasAltArt);
  const hasExplicitEquipped = Array.isArray(raw?.equipped);
  const hadRawEquipped = hasExplicitEquipped && raw!.equipped!.length > 0;
  const equipped: SubAffixId[] = [];
  if (hasExplicitEquipped) {
    for (const id of raw!.equipped!) {
      if (isSubAffixId(String(id)) && map.has(id as SubAffixId) && !equipped.includes(id as SubAffixId) && equipped.length < slots) {
        equipped.push(id as SubAffixId);
      }
    }
  }
  // Auto-equip up to `slots` only when `equipped` was omitted (legacy/partial state)
  // or when every previously equipped ID became invalid/removed. Preserve an explicit
  // empty `equipped: []` so unequipping the last affix never snaps everything back on.
  if (equipped.length === 0 && (!hasExplicitEquipped || hadRawEquipped)) {
    for (const item of unlocked) {
      if (equipped.length >= slots) break;
      equipped.push(item.id);
    }
  }
  return { unlocked, equipped };
}

export function mergeRolledSubAffixV5(
  prev: Partial<CardAffixStateV5> | null | undefined,
  rolled: SubAffix | null,
  hasAltArt = false,
): { entry: CardAffixStateV5; outcome: "none" | "new" | "upgraded" | "kept" } {
  const base = normalizeCardAffixStateV5(prev, hasAltArt);
  if (!rolled || !isSubAffixId(rolled.id)) {
    return { entry: base, outcome: "none" };
  }
  const existing = base.unlocked.find((a) => a.id === rolled.id);
  let outcome: "new" | "upgraded" | "kept" = "kept";
  const nextUnlocked = base.unlocked.map((a) => ({ ...a }));
  if (!existing) {
    nextUnlocked.push({ id: rolled.id, rank: rolled.rank });
    outcome = "new";
  } else if (subAffixRankOrder(rolled.rank) > subAffixRankOrder(existing.rank)) {
    const hit = nextUnlocked.find((a) => a.id === rolled.id);
    if (hit) hit.rank = rolled.rank;
    outcome = "upgraded";
  }
  const slots = maxSubAffixSlots(hasAltArt);
  const nextEquipped = [...base.equipped];
  if (outcome === "new" && nextEquipped.length < slots && !nextEquipped.includes(rolled.id)) {
    nextEquipped.push(rolled.id);
  }
  return {
    entry: normalizeCardAffixStateV5({ unlocked: nextUnlocked, equipped: nextEquipped }, hasAltArt),
    outcome,
  };
}

/** Toggles one unlocked v5 sub-affix on/off respecting the 1-slot (normal) / 2-slot (full-art) cap. */
export function toggleEquippedSubAffixV5(
  raw: Partial<CardAffixStateV5> | null | undefined,
  affixId: SubAffixId | string,
  hasAltArt = false,
): SubAffixId[] | null {
  if (!isSubAffixId(String(affixId))) return null;
  const id = affixId as SubAffixId;
  const state = normalizeCardAffixStateV5(raw, hasAltArt);
  if (!state.unlocked.some((a) => a.id === id)) return null;
  const slots = maxSubAffixSlots(hasAltArt);
  if (state.equipped.includes(id)) {
    return state.equipped.filter((x) => x !== id);
  }
  if (state.equipped.length < slots) {
    return [...state.equipped, id];
  }
  // When swapping on a multi-slot (2-slot) card, avoid evicting "expand" if a
  // non-expand slot is available; otherwise swapping a secondary affix on a full
  // Book! deck drops page capacity and trips BOOK_OVER_CAPACITY.
  if (slots > 1 && state.equipped[0] === "expand") {
    const dropIdx = state.equipped.findIndex((x) => x !== "expand");
    if (dropIdx >= 0) {
      return [...state.equipped.filter((_, idx) => idx !== dropIdx), id];
    }
  }
  return [...state.equipped.slice(1), id];
}

export function upgradeSubAffixRank(rank: SubAffixRank, steps = 1): SubAffixRank {
  const order = subAffixRankOrder(rank);
  const next = Math.min(3, order + Math.max(0, Math.floor(steps)));
  return next >= 3 ? "SS" : next === 2 ? "S" : "A";
}

/** Computes aggregate modifiers contributed by equipped v5 sub-affixes on a card. */
export function evaluateCardSubAffixMods(
  entry: Partial<CardAffixStateV5> | null | undefined,
  hasAltArt = false,
  opts: { forceMaxRank?: boolean; rankStepBonus?: number; extraAffixes?: SubAffix[] } = {},
): {
  pageCostOverride: number | null;
  bonusPages: number;
  amplifyMult: number;
  hasteMult: number;
  capacityBonus: number;
  growthMult: number;
  maxLevelBonus: number;
  wanderProgress: number;
  fortuneChance: number;
  fortuneLuck: number;
  equippedDescriptors: SubAffixDescriptor[];
} {
  const norm = normalizeCardAffixStateV5(entry, hasAltArt);
  const effectiveMap = new Map<SubAffixId, SubAffixRank>();
  for (const id of norm.equipped) {
    const found = norm.unlocked.find((a) => a.id === id);
    if (!found) continue;
    let rank = found.rank;
    if (opts.forceMaxRank) rank = "SS";
    else if (opts.rankStepBonus && opts.rankStepBonus > 0) rank = upgradeSubAffixRank(rank, opts.rankStepBonus);
    effectiveMap.set(id, rank);
  }
  if (Array.isArray(opts.extraAffixes)) {
    for (const extra of opts.extraAffixes) {
      if (!extra || !isSubAffixId(extra.id)) continue;
      let rank = normalizeSubAffixRank(extra.rank);
      if (opts.forceMaxRank) rank = "SS";
      else if (opts.rankStepBonus && opts.rankStepBonus > 0) rank = upgradeSubAffixRank(rank, opts.rankStepBonus);
      const prev = effectiveMap.get(extra.id);
      if (!prev || subAffixRankOrder(rank) > subAffixRankOrder(prev)) {
        effectiveMap.set(extra.id, rank);
      }
    }
  }

  let pageCostOverride: number | null = null;
  let bonusPages = 0;
  let amplifyBonus = 0;
  let hasteBonus = 0;
  let capacityBonus = 0;
  let growthMult = 1;
  let maxLevelBonus = 0;
  let wanderProgress = 0;
  let fortuneChance = 0;
  let fortuneLuck = 0;
  const equippedDescriptors: SubAffixDescriptor[] = [];

  for (const [id, rank] of effectiveMap.entries()) {
    const desc = describeSubAffix({ id, rank });
    if (desc) equippedDescriptors.push(desc);
    switch (id) {
      case "expand": {
        const v = SUB_AFFIX_DEFS.expand.values[rank];
        pageCostOverride = pageCostOverride === null ? v.pageCost : Math.min(pageCostOverride, v.pageCost);
        bonusPages += v.bonusPages;
        break;
      }
      case "amplify":
        amplifyBonus += SUB_AFFIX_DEFS.amplify.values[rank];
        break;
      case "haste":
        hasteBonus += SUB_AFFIX_DEFS.haste.values[rank];
        break;
      case "capacity":
        capacityBonus += SUB_AFFIX_DEFS.capacity.values[rank];
        break;
      case "insight": {
        const v = SUB_AFFIX_DEFS.insight.values[rank];
        growthMult = Math.max(growthMult, v.growthMult);
        maxLevelBonus += v.maxLevelBonus;
        break;
      }
      case "wander":
        wanderProgress += SUB_AFFIX_DEFS.wander.values[rank];
        break;
      case "fortune": {
        const v = SUB_AFFIX_DEFS.fortune.values[rank];
        fortuneChance += v.doubleChance;
        fortuneLuck += v.bonusLuck;
        break;
      }
    }
  }

  return {
    pageCostOverride,
    bonusPages,
    amplifyMult: Number((1 + amplifyBonus).toFixed(3)),
    hasteMult: Number((1 + hasteBonus).toFixed(3)),
    capacityBonus,
    growthMult,
    maxLevelBonus,
    wanderProgress,
    fortuneChance: Math.min(0.85, Number(fortuneChance.toFixed(3))),
    fortuneLuck,
    equippedDescriptors,
  };
}
