/* ============================================================================
 * GREED ISLAND v2 — Dual-Track Card Catalog & Copy-Based Card Growth
 *
 * Rules:
 *  - Every card keeps its permanent `id` and resolves `gameDescription || officialDescription`.
 *  - Every deckable card has 1 primary affix whose name is 100% identical to `card.name`.
 *  - Copy-based card growth (intuitive, zero abstract RPG XP):
 *      normal duplicate copy -> +2 experience units
 *      full-art pack pull     -> +6 experience units (and unlocks full-art appearance + 2nd sub-affix slot + +15% primary boost)
 *  - 5-tier cards (Lv.1 -> Lv.5): cumulative thresholds = [0, 1, 3, 8, 18]
 *  - 3-tier cards (Lv.1 -> Lv.3): incremental copies needed = 1 / 3
 *      cumulative thresholds = [0, 1, 4]
 *  - Egg incubation cards (037–045): handled via unified hatch meter (maxLevel = 2)
 * ============================================================================ */

import bundledCards from "../../data/cards.json" with { type: "json" };
import type { CardCatalogEntry } from "./types.ts";
import {
  CURVE_BCD_7,
  CURVE_SS_3,
  EGG_HATCH_EXP,
  MASTER_EGG_SET,
  computeCardLevelById,
  getCardGrowthSpec,
  migrateCardExpV2ToV3,
} from "../cards/core/growth-curves.ts";

/** Normal duplicate = +1 copy; Full-Art pack pull = +3 copies */
export const DUPLICATE_NORMAL_COPIES = 2;
export const DUPLICATE_ALT_COPIES = 6;

/** Backward-compatible aliases so existing callers continue resolving cleanly */
export const DUPLICATE_NORMAL_EXP = DUPLICATE_NORMAL_COPIES;
export const DUPLICATE_ALT_EXP = DUPLICATE_ALT_COPIES;

export const FULL_ART_PRIMARY_BOOST = 0.15; // +15% primary effect (+25% with hatched 038)

/** Cumulative default 7-tier experience thresholds (the v4, 2x unit scale). */
export const DEFAULT_EXP_THRESHOLDS: readonly number[] = CURVE_BCD_7;
/** SS three-tier experience thresholds (the v4, 2x unit scale). */
export const THREE_TIER_EXP_THRESHOLDS: readonly number[] = CURVE_SS_3;
/** Unified egg hatch threshold (the v4, 2x unit scale). */
export const EGG_EXP_THRESHOLDS: readonly number[] = Object.freeze([0, EGG_HATCH_EXP]);

/** Persisted marker for the current experience tuning (v4 doubles v3's units). */
export const CARD_GROWTH_VERSION = 4;

/** Legacy v5 thresholds used for lossless pre-v6 save migration. */
const LEGACY_V5_THRESHOLDS = [0, 6, 16, 32, 56];
/** Schema-6 copy thresholds used by the one-time tuning migration. */
const LEGACY_V6_THRESHOLDS = [0, 1, 3, 7, 15];
/** Egg hatch meter in the historical v3/v6 save unit scale. */
const HISTORICAL_EGG_HATCH_EXP = 12;

export const CARD_CATALOG: readonly CardCatalogEntry[] = Object.freeze(
  bundledCards as CardCatalogEntry[],
);

export const CARD_CATALOG_BY_ID: ReadonlyMap<string, CardCatalogEntry> = new Map(
  CARD_CATALOG.map((card) => [card.id, card]),
);

/** Regular dex excludes hidden GM Easter Egg cards (-003..-000): exactly 166 cards. */
export const REGULAR_DEX_CARDS: readonly CardCatalogEntry[] = Object.freeze(
  CARD_CATALOG.filter((c) => c.type !== "gm"),
);

export const GM_CARD_IDS: readonly string[] = Object.freeze(
  CARD_CATALOG.filter((c) => c.type === "gm").map((c) => c.id),
);

export function getCatalogCard(cardId: string): CardCatalogEntry | null {
  return CARD_CATALOG_BY_ID.get(String(cardId)) ?? null;
}

export function resolveCardDisplayDescription(card: Partial<CardCatalogEntry> | null | undefined): string {
  if (!card) return "";
  return card.gameDescription || card.officialDescription || card.description || "";
}

export function duplicateExpForVariant(variant: "normal" | "alt" | string): number {
  return variant === "alt" ? DUPLICATE_ALT_COPIES : DUPLICATE_NORMAL_COPIES;
}

/**
 * Migrate a v3 persisted meter into the v4 experience unit scale.
 *
 * This is deliberately a plain 2x conversion rather than a level remap:
 * every v4 threshold is exactly twice the v3 threshold, and 017's former
 * three-tier maximum (12) therefore lands at 24 inside its new seven-tier
 * meter. Keeping the raw progress ratio is what makes old saves idempotent
 * and preserves the old level when the new 017 ladder is loaded.
 */
export function migrateV3CopiesToV4(
  exp: number,
  _cardId?: string,
  { hatched = false } = {},
): number {
  const safe = Math.max(0, Math.floor(Number(exp) || 0));
  if (safe === 0) return 0;
  return safe * 2;
}

export function expThresholdsForCard(maxLevel = 7, isEgg = false, cardId?: string): readonly number[] {
  if (cardId) {
    const spec = getCardGrowthSpec(cardId);
    if (spec) {
      if (spec.hatchExp > 0) return [0, spec.hatchExp];
      return spec.thresholds;
    }
  }
  if (isEgg) return EGG_EXP_THRESHOLDS;
  if (maxLevel <= 1) return [0];
  if (maxLevel === 2) return [0, 12];
  if (maxLevel === 3) return THREE_TIER_EXP_THRESHOLDS;
  return DEFAULT_EXP_THRESHOLDS;
}

function mapExpBetweenThresholds(
  exp: number,
  oldThresholds: readonly number[],
  newThresholds: readonly number[],
  { preservePartialRatio = false } = {},
): number {
  const safe = Math.max(0, Math.floor(Number(exp) || 0));
  if (safe === 0 || newThresholds.length <= 1) return 0;

  let oldLevel = 1;
  for (let i = 1; i < oldThresholds.length; i += 1) {
    if (safe >= oldThresholds[i]) oldLevel = i + 1;
  }
  const targetIdx = Math.min(newThresholds.length - 1, oldLevel - 1);
  if (targetIdx >= newThresholds.length - 1) return newThresholds[newThresholds.length - 1];

  const oldFloor = oldThresholds[Math.min(targetIdx, oldThresholds.length - 1)] ?? 0;
  const oldCeil = oldThresholds[Math.min(targetIdx + 1, oldThresholds.length - 1)] ?? oldFloor + 1;
  const frac = Math.max(0, Math.min(0.99, (safe - oldFloor) / Math.max(1, oldCeil - oldFloor)));
  const newFloor = newThresholds[targetIdx] ?? 0;
  const newSpan = Math.max(1, (newThresholds[targetIdx + 1] ?? newFloor + 1) - newFloor);
  // Ceil keeps a partially filled step from losing progress when integer copy
  // meters have different widths. Exact level thresholds still map exactly.
  const step = preservePartialRatio ? Math.ceil(frac * newSpan) : Math.floor(frac * newSpan);
  return newFloor + Math.max(0, Math.min(newSpan - 1, step));
}

const OLD_V2_THREE_TIER_SET: ReadonlySet<string> = new Set([
  "005", "012", "035", "055", "060", "061", "063", "072", "091", "099", "585",
  "032", "033", "064", "065", "066", "067", "068", "070", "071", "086", "092",
]);

// Generic historical v3 fallback for callers that do not have a card ID.
// Production migration always supplies cardId and uses the card's exact
// historical curve in growth-curves.ts.
const HISTORICAL_V3_DEFAULT_THRESHOLDS: readonly number[] = [0, 1, 3, 6, 10, 16, 24];

function historicalFallbackThresholds(maxLevel: number): readonly number[] {
  if (maxLevel <= 1) return [0];
  if (maxLevel === 3) return [0, 4, 12];
  return HISTORICAL_V3_DEFAULT_THRESHOLDS;
}
/**
 * Lossless migration helper from pre-v6 abstract XP (0/6/16/32/56) into the
 * historical v3 copy scale. The caller performs the separate v3 -> v4 2x
 * conversion after this function returns.
 */
export function migrateLegacyExpToCopies(
  legacyExp: number,
  maxLevel?: number,
  isEgg = false,
  cardId?: string,
  hatched = false,
): number {
  const safe = Math.max(0, Math.floor(Number(legacyExp) || 0));
  const resolvedEgg = isEgg || Boolean(cardId && MASTER_EGG_SET.has(cardId));
  // This helper returns the historical v3 meter. The caller performs the
  // separate v3 -> v4 2x conversion, so a previously hatched egg must remain
  // at 12 here (not the live v4 hatch threshold 24).
  if (safe === 0) return hatched && resolvedEgg ? HISTORICAL_EGG_HATCH_EXP : 0;
  if (resolvedEgg) {
    return hatched
      ? Math.max(HISTORICAL_EGG_HATCH_EXP, safe)
      : Math.min(HISTORICAL_EGG_HATCH_EXP, safe);
  }
  // v1/v2 SS cards were still five-tier. The SS three-tier list only applies
  // to the v3 target; do not use it to select old input thresholds here.
  const oldMax = maxLevel ?? (cardId && OLD_V2_THREE_TIER_SET.has(cardId) ? 3 : 5);
  const oldV2Thresholds = oldMax === 3 ? [0, 1, 4] : [0, 1, 3, 8, 18];
  const oldV5Thresholds = oldMax === 3 ? [0, 8, 22] : LEGACY_V5_THRESHOLDS;
  const v2Exp = mapExpBetweenThresholds(safe, oldV5Thresholds, oldV2Thresholds);
  return cardId
    ? migrateCardExpV2ToV3(cardId, v2Exp, { hatched })
    : mapExpBetweenThresholds(safe, oldV5Thresholds, historicalFallbackThresholds(oldMax));
}

/**
 * One-time migration for schema-6 copy progress after threshold rebalances
 * (v1 [0,1,3,7,15] -> v2 [0,1,3,8,18] -> v3 per-card SS 3-tier / 7-tier).
 */
export function migrateV6CopiesToCurrent(
  exp: number,
  maxLevel?: number,
  isEgg = false,
  cardId?: string,
  prevGrowthVersion = 1,
  hatched = false,
): number {
  const safe = Math.max(0, Math.floor(Number(exp) || 0));
  const resolvedEgg = isEgg || Boolean(cardId && MASTER_EGG_SET.has(cardId));
  if (resolvedEgg) {
    // See migrateLegacyExpToCopies: this function also returns historical v3
    // units and is followed by the one-time v4 scale conversion.
    if (hatched) return Math.max(HISTORICAL_EGG_HATCH_EXP, safe);
    // Schema-6 already stored post-hatch growth in the same meter. Preserve a
    // value above the hatch point even if an old widget forgot its marker.
    return safe;
  }
  if (safe === 0) return 0;
  // As above, HISTORICAL_V3 SS membership describes the target only; old
  // v1/v2 input for 017 and the other SS cards was five-tier.
  const oldMax = maxLevel ?? (cardId && OLD_V2_THREE_TIER_SET.has(cardId) ? 3 : 5);
  // First normalize growthVersion < 2 (old 0/1/3/7/15) into v2 (0/1/3/8/18)
  const v2Exp =
    prevGrowthVersion < 2 && oldMax !== 3
      ? mapExpBetweenThresholds(safe, LEGACY_V6_THRESHOLDS, [0, 1, 3, 8, 18], { preservePartialRatio: true })
      : safe;
  if (cardId && getCardGrowthSpec(cardId)) {
    return migrateCardExpV2ToV3(cardId, v2Exp, { hatched });
  }
  return mapExpBetweenThresholds(v2Exp, oldMax === 3 ? [0, 1, 4] : [0, 1, 3, 8, 18], historicalFallbackThresholds(oldMax), {
    preservePartialRatio: true,
  });
}

/** Coin refund paid when a player pulls copies of an already-maxed card */
export function overflowCoinRefundByRank(rank: string | null | undefined, variant: "normal" | "alt" = "normal"): number {
  const r = String(rank || "D").toUpperCase();
  const base =
    r === "SS" ? 40 : r === "S" ? 28 : r === "A" ? 18 : r === "B" ? 12 : r === "C" ? 8 : 5;
  return variant === "alt" ? base * 3 : base;
}

export function computeCardLevelFromExp(
  exp: number,
  maxLevel = 7,
  isEgg = false,
  cardId?: string,
  hatched = false,
): {
  level: number;
  maxLevel: number;
  exp: number;
  nextExp: number | null;
  /** Copies needed within the current level step */
  stepCopies: number;
  stepNeed: number | null;
  progress: number;
  maxed: boolean;
} {
  if (cardId && getCardGrowthSpec(cardId)) {
    const res = computeCardLevelById(cardId, exp, { hatched });
    return {
      level: res.level,
      maxLevel: res.maxLevel,
      exp: res.exp,
      nextExp: res.nextExp,
      stepCopies: res.stepCopies,
      stepNeed: res.stepNeed,
      progress: res.progress,
      maxed: res.maxed,
    };
  }
  const thresholds = expThresholdsForCard(maxLevel, isEgg);
  const safeExp = Math.max(0, Math.floor(Number(exp) || 0));
  let level = 1;
  for (let i = 1; i < thresholds.length; i += 1) {
    if (safeExp >= thresholds[i]) level = i + 1;
  }
  const actualMax = thresholds.length;
  const maxed = level >= actualMax;
  const floor = thresholds[level - 1] ?? 0;
  const nextExp = maxed ? null : (thresholds[level] ?? null);
  const stepNeed = nextExp === null ? null : Math.max(1, nextExp - floor);
  const stepCopies = stepNeed === null ? 0 : Math.max(0, Math.min(stepNeed, safeExp - floor));
  const progress =
    stepNeed === null ? 1 : Math.max(0, Math.min(1, stepCopies / stepNeed));
  return {
    level,
    maxLevel: actualMax,
    exp: safeExp,
    nextExp,
    stepCopies,
    stepNeed,
    progress: Number(progress.toFixed(3)),
    maxed,
  };
}

export interface PrimaryAffixSummary {
  cardId: string;
  /** Always 100% identical to the card's name */
  name: string;
  level: number;
  maxLevel: number;
  hasAltArt: boolean;
  altBoostMultiplier: number;
  altBoostLabel: string | null;
  effectLine: string;
}

export function buildPrimaryAffixSummary(
  card: Pick<CardCatalogEntry, "id" | "name">,
  options: {
    level?: number;
    maxLevel?: number;
    hasAltArt?: boolean;
    altBoost?: number;
    effectLine?: string;
  } = {},
): PrimaryAffixSummary {
  const hasAltArt = Boolean(options.hasAltArt);
  const boost = Number.isFinite(Number(options.altBoost))
    ? Number(options.altBoost)
    : FULL_ART_PRIMARY_BOOST;
  const pct = Math.round(boost * 100);
  return {
    cardId: card.id,
    name: card.name,
    level: Math.max(1, Math.floor(options.level ?? 1)),
    maxLevel: Math.max(1, Math.floor(options.maxLevel ?? 5)),
    hasAltArt,
    altBoostMultiplier: hasAltArt ? Number((1 + boost).toFixed(2)) : 1,
    altBoostLabel: hasAltArt ? `全幅异画 · 主效果 +${pct}% · 双副词条槽` : null,
    effectLine: options.effectLine ?? `${card.name}专属机能生效`,
  };
}
