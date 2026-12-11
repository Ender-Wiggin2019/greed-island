/* ============================================================================
 * GREED ISLAND v2 — Dual-Track Card Catalog & Copy-Based Card Growth
 *
 * Rules:
 *  - Every card keeps its permanent `id` and resolves `gameDescription || officialDescription`.
 *  - Every deckable card has 1 primary affix whose name is 100% identical to `card.name`.
 *  - Copy-based card growth (intuitive, zero abstract RPG XP):
 *      normal duplicate copy -> +1 copy
 *      full-art copy         -> +6 copies (and unlocks full-art appearance + 2nd sub-affix slot + +20% primary boost)
 *  - 5-tier cards (Lv.1 -> Lv.5): incremental copies needed = 1 / 2 / 4 / 8
 *      cumulative thresholds = [0, 1, 3, 7, 15]
 *  - 3-tier cards (Lv.1 -> Lv.3): incremental copies needed = 1 / 3
 *      cumulative thresholds = [0, 1, 4]
 *  - Egg incubation cards (037–045): handled via unified hatch meter (maxLevel = 2)
 * ============================================================================ */

import bundledCards from "../../data/cards.json" with { type: "json" };
import type { CardCatalogEntry } from "./types.ts";

/** Normal duplicate = +1 copy; Full-Art pull = +6 copies */
export const DUPLICATE_NORMAL_COPIES = 1;
export const DUPLICATE_ALT_COPIES = 6;

/** Backward-compatible aliases so existing callers continue resolving cleanly */
export const DUPLICATE_NORMAL_EXP = DUPLICATE_NORMAL_COPIES;
export const DUPLICATE_ALT_EXP = DUPLICATE_ALT_COPIES;

export const FULL_ART_PRIMARY_BOOST = 0.2; // +20% primary effect (+35% with hatched 038)

/** Incremental 1 / 2 / 4 / 8 -> cumulative [0, 1, 3, 7, 15] */
export const DEFAULT_EXP_THRESHOLDS: readonly number[] = Object.freeze([0, 1, 3, 7, 15]);
/** Incremental 1 / 3 -> cumulative [0, 1, 4] */
export const THREE_TIER_EXP_THRESHOLDS: readonly number[] = Object.freeze([0, 1, 4]);
/** Unified egg hatch threshold (12 warm/time units, or 100% hatch bar) */
export const EGG_EXP_THRESHOLDS: readonly number[] = Object.freeze([0, 12]);

/** Legacy v5 thresholds used for lossless v5 -> v6 save migration */
const LEGACY_V5_THRESHOLDS = [0, 6, 16, 32, 56];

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

export function expThresholdsForCard(maxLevel = 5, isEgg = false): readonly number[] {
  if (isEgg) return EGG_EXP_THRESHOLDS;
  if (maxLevel <= 1) return [0];
  if (maxLevel === 2) return [0, 12];
  if (maxLevel === 3) return THREE_TIER_EXP_THRESHOLDS;
  return DEFAULT_EXP_THRESHOLDS;
}

/**
 * Lossless migration helper from v5 abstract XP (0/6/16/32/56) into v6 copy progress
 * (0/1/3/7/15) so existing players NEVER drop a single card level on upgrade.
 */
export function migrateLegacyExpToCopies(legacyExp: number, maxLevel = 5, isEgg = false): number {
  const safe = Math.max(0, Math.floor(Number(legacyExp) || 0));
  if (safe === 0) return 0;
  if (isEgg) return Math.min(12, safe);
  const newThresholds = expThresholdsForCard(maxLevel, false);
  const oldThresholds = maxLevel === 3 ? [0, 8, 22] : LEGACY_V5_THRESHOLDS;
  let oldLv = 1;
  for (let i = 1; i < oldThresholds.length; i += 1) {
    if (safe >= oldThresholds[i]) oldLv = i + 1;
  }
  const targetIdx = Math.min(newThresholds.length - 1, oldLv - 1);
  if (targetIdx >= newThresholds.length - 1) return newThresholds[newThresholds.length - 1];
  const oldFloor = oldThresholds[targetIdx] ?? 0;
  const oldCeil = oldThresholds[targetIdx + 1] ?? oldFloor + 1;
  const frac = Math.max(0, Math.min(0.99, (safe - oldFloor) / Math.max(1, oldCeil - oldFloor)));
  const newFloor = newThresholds[targetIdx];
  const newSpan = newThresholds[targetIdx + 1] - newFloor;
  return newFloor + Math.floor(frac * newSpan);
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
  maxLevel = 5,
  isEgg = false,
): {
  level: number;
  maxLevel: number;
  exp: number;
  nextExp: number | null;
  /** Copies needed within the current level step (e.g., 1, 2, 4, or 8) */
  stepCopies: number;
  stepNeed: number | null;
  progress: number;
  maxed: boolean;
} {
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
