/* ============================================================================
 * GREED ISLAND v2 — Dual-Track Card Catalog & Same-Name Primary Affix Registry
 *
 * Rules (Master Construction Plan §二 & §四.1):
 *  - Every card keeps its permanent `id` and resolves `gameDescription || officialDescription`.
 *  - Every deckable card has 1 primary affix whose name is 100% identical to `card.name`.
 *  - Drawing a duplicate copy converts into permanent card growth EXP:
 *      normal copy -> +3 EXP | full-art copy -> +8 EXP.
 *  - Owning the full-art variant boosts the card's primary effect by +20% (×1.2)
 *    and unlocks its 2nd auxiliary sub-affix slot.
 * ============================================================================ */

import bundledCards from "../../data/cards.json" with { type: "json" };
import type { CardCatalogEntry } from "./types.ts";

export const DUPLICATE_NORMAL_EXP = 3;
export const DUPLICATE_ALT_EXP = 8;
export const FULL_ART_PRIMARY_BOOST = 0.2; // +20% primary effect

export const DEFAULT_EXP_THRESHOLDS: readonly number[] = Object.freeze([0, 6, 16, 32, 56]);
export const THREE_TIER_EXP_THRESHOLDS: readonly number[] = Object.freeze([0, 8, 22]);
export const EGG_EXP_THRESHOLDS: readonly number[] = Object.freeze([0, 12]);

export const CARD_CATALOG: readonly CardCatalogEntry[] = Object.freeze(
  bundledCards as CardCatalogEntry[],
);

export const CARD_CATALOG_BY_ID: ReadonlyMap<string, CardCatalogEntry> = new Map(
  CARD_CATALOG.map((card) => [card.id, card]),
);

export function getCatalogCard(cardId: string): CardCatalogEntry | null {
  return CARD_CATALOG_BY_ID.get(String(cardId)) ?? null;
}

export function resolveCardDisplayDescription(card: Partial<CardCatalogEntry> | null | undefined): string {
  if (!card) return "";
  return card.gameDescription || card.officialDescription || card.description || "";
}

export function duplicateExpForVariant(variant: "normal" | "alt" | string): number {
  return variant === "alt" ? DUPLICATE_ALT_EXP : DUPLICATE_NORMAL_EXP;
}

export function expThresholdsForCard(maxLevel = 5, isEgg = false): readonly number[] {
  if (isEgg) return EGG_EXP_THRESHOLDS;
  if (maxLevel <= 1) return [0];
  if (maxLevel === 2) return [0, 12];
  if (maxLevel === 3) return THREE_TIER_EXP_THRESHOLDS;
  return DEFAULT_EXP_THRESHOLDS;
}

export function computeCardLevelFromExp(
  exp: number,
  maxLevel = 5,
  isEgg = false,
): { level: number; maxLevel: number; exp: number; nextExp: number | null; progress: number; maxed: boolean } {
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
  const progress =
    nextExp === null
      ? 1
      : Math.max(0, Math.min(1, (safeExp - floor) / Math.max(1, nextExp - floor)));
  return {
    level,
    maxLevel: actualMax,
    exp: safeExp,
    nextExp,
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
    effectLine?: string;
  } = {},
): PrimaryAffixSummary {
  const hasAltArt = Boolean(options.hasAltArt);
  return {
    cardId: card.id,
    name: card.name,
    level: Math.max(1, Math.floor(options.level ?? 1)),
    maxLevel: Math.max(1, Math.floor(options.maxLevel ?? 5)),
    hasAltArt,
    altBoostMultiplier: hasAltArt ? 1 + FULL_ART_PRIMARY_BOOST : 1,
    altBoostLabel: hasAltArt ? "全幅异画 · 主效果 +20% · 双副词条槽" : null,
    effectLine: options.effectLine ?? `${card.name}专属机能生效`,
  };
}
