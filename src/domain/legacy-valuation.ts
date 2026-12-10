/* ============================================================================
 * GREED ISLAND v2 — Tiered v1 Collection Valuation Engine
 * Pure function shared by browser (IndexedDB), Node SQLite, and Cloudflare D1.
 *
 * Rules (Master Construction Plan §三.2):
 *  - Base Departure Grant: +80 coins (requires >= 1 non-GM card)
 *  - Catalog Rarity Value (per unique non-GM card):
 *      SS: +45 | S: +25 | A: +12 | B/C: +6 | D-H: +3
 *  - Full-Art Treasure Value (per unique non-GM alt-art card):
 *      SS/S: +50 | A: +30 | B or lower: +18
 *  - Excess Duplicate Copies:
 *      extra normal copy: +1 | extra alt copy: +8 (capped at +160)
 *  - v1 Wallet Balance Allowance:
 *      20% of v1 coins (capped at +100)
 *  - Final Total Bounds (when eligible): floor 100, cap 1,200 coins.
 * ============================================================================ */

import bundledCards from "../../data/cards.json" with { type: "json" };
import type { CardCatalogEntry, LegacyValuationReport } from "./types.ts";

export const LEGACY_VALUATION_RULES = Object.freeze({
  baseGrant: 80,
  minFloor: 100,
  maxCap: 1200,
  catalogRarity: Object.freeze({
    SS: 45,
    S: 25,
    A: 12,
    BC: 6,
    DH: 3,
  }),
  altRarity: Object.freeze({
    SSS: 50,
    A: 30,
    BOrLower: 18,
  }),
  duplicateNormalPerCopy: 1,
  duplicateAltPerCopy: 8,
  duplicateCap: 160,
  walletRate: 0.2,
  walletCap: 100,
});

const DEFAULT_CATALOG_BY_ID: ReadonlyMap<string, { type: string; rank: string }> = new Map(
  (bundledCards as CardCatalogEntry[]).map((c) => [
    String(c.id),
    { type: c.type, rank: String(c.gameRank ?? c.rank ?? "D").toUpperCase() },
  ]),
);

function getCardMeta(
  cardId: string,
  catalogById?: Map<string, { type?: string; rank?: string; gameRank?: string }> | Record<string, { type?: string; rank?: string; gameRank?: string }> | null,
): { type: string; rank: string } | null {
  if (catalogById) {
    const entry = catalogById instanceof Map ? catalogById.get(cardId) : catalogById[cardId];
    if (entry) {
      return {
        type: String(entry.type ?? "item"),
        rank: String(entry.gameRank ?? entry.rank ?? "D").toUpperCase(),
      };
    }
  }
  return DEFAULT_CATALOG_BY_ID.get(cardId) ?? null;
}

function catalogTierKey(rank: string): "SS" | "S" | "A" | "BC" | "DH" {
  const r = rank.toUpperCase();
  if (r === "SS") return "SS";
  if (r === "S") return "S";
  if (r === "A") return "A";
  if (r === "B" || r === "C") return "BC";
  return "DH";
}

function altTierKey(rank: string): "SSS" | "A" | "BOrLower" {
  const r = rank.toUpperCase();
  if (r === "SS" || r === "S") return "SSS";
  if (r === "A") return "A";
  return "BOrLower";
}

export interface LegacyValuationInput {
  collection?: Record<string, number> | null;
  coins?: number;
  catalogById?:
    | Map<string, { type?: string; rank?: string; gameRank?: string }>
    | Record<string, { type?: string; rank?: string; gameRank?: string }>
    | null;
}

export function evaluateLegacyCollectionValue({
  collection = {},
  coins = 0,
  catalogById = null,
}: LegacyValuationInput = {}): LegacyValuationReport {
  const perCard = new Map<string, { rank: string; normal: number; alt: number }>();

  if (collection && typeof collection === "object") {
    for (const [key, rawCopies] of Object.entries(collection)) {
      const copies = Math.max(0, Math.floor(Number(rawCopies) || 0));
      if (copies <= 0) continue;
      const [cid, variantRaw] = String(key).split("|");
      const meta = getCardMeta(cid, catalogById);
      if (!meta || meta.type === "gm") continue;
      const entry = perCard.get(cid) ?? { rank: meta.rank, normal: 0, alt: 0 };
      if (variantRaw === "alt") entry.alt += copies;
      else entry.normal += copies;
      perCard.set(cid, entry);
    }
  }

  const v1Coins = Math.max(0, Math.floor(Number(coins) || 0));
  const uniqueCards = perCard.size;

  if (uniqueCards === 0) {
    return {
      eligible: false,
      uniqueCards: 0,
      altCards: 0,
      totalCopies: 0,
      rawTotal: 0,
      total: 0,
      floored: false,
      capped: false,
      minFloor: LEGACY_VALUATION_RULES.minFloor,
      maxCap: LEGACY_VALUATION_RULES.maxCap,
      breakdown: {
        baseGrant: 0,
        catalogRarityPart: 0,
        catalogRarityCounts: { SS: 0, S: 0, A: 0, BC: 0, DH: 0 },
        altArtPart: 0,
        altArtCounts: { SSS: 0, A: 0, BOrLower: 0 },
        duplicatePart: 0,
        duplicateRaw: 0,
        duplicateCapped: false,
        extraNormalCopies: 0,
        extraAltCopies: 0,
        walletPart: 0,
        walletRaw: 0,
        walletCapped: false,
        v1Coins,
      },
    };
  }

  const catalogRarityCounts = { SS: 0, S: 0, A: 0, BC: 0, DH: 0 };
  const altArtCounts = { SSS: 0, A: 0, BOrLower: 0 };
  let catalogRarityPart = 0;
  let altArtPart = 0;
  let altCards = 0;
  let totalCopies = 0;
  let extraNormalCopies = 0;
  let extraAltCopies = 0;

  for (const entry of perCard.values()) {
    totalCopies += entry.normal + entry.alt;

    const cTier = catalogTierKey(entry.rank);
    catalogRarityCounts[cTier] += 1;
    catalogRarityPart += LEGACY_VALUATION_RULES.catalogRarity[cTier];

    if (entry.alt > 0) {
      altCards += 1;
      const aTier = altTierKey(entry.rank);
      altArtCounts[aTier] += 1;
      altArtPart += LEGACY_VALUATION_RULES.altRarity[aTier];
    }

    if (entry.normal > 1) extraNormalCopies += entry.normal - 1;
    if (entry.alt > 1) extraAltCopies += entry.alt - 1;
  }

  const duplicateRaw =
    extraNormalCopies * LEGACY_VALUATION_RULES.duplicateNormalPerCopy +
    extraAltCopies * LEGACY_VALUATION_RULES.duplicateAltPerCopy;
  const duplicatePart = Math.min(LEGACY_VALUATION_RULES.duplicateCap, duplicateRaw);
  const duplicateCapped = duplicateRaw > LEGACY_VALUATION_RULES.duplicateCap;

  const walletRaw = Math.floor(v1Coins * LEGACY_VALUATION_RULES.walletRate);
  const walletPart = Math.min(LEGACY_VALUATION_RULES.walletCap, walletRaw);
  const walletCapped = walletRaw > LEGACY_VALUATION_RULES.walletCap;

  const baseGrant = LEGACY_VALUATION_RULES.baseGrant;
  const rawTotal = baseGrant + catalogRarityPart + altArtPart + duplicatePart + walletPart;
  const floored = rawTotal < LEGACY_VALUATION_RULES.minFloor;
  const capped = rawTotal > LEGACY_VALUATION_RULES.maxCap;
  const total = Math.max(
    LEGACY_VALUATION_RULES.minFloor,
    Math.min(LEGACY_VALUATION_RULES.maxCap, rawTotal),
  );

  return {
    eligible: true,
    uniqueCards,
    altCards,
    totalCopies,
    rawTotal,
    total,
    floored,
    capped,
    minFloor: LEGACY_VALUATION_RULES.minFloor,
    maxCap: LEGACY_VALUATION_RULES.maxCap,
    breakdown: {
      baseGrant,
      catalogRarityPart,
      catalogRarityCounts,
      altArtPart,
      altArtCounts,
      duplicatePart,
      duplicateRaw,
      duplicateCapped,
      extraNormalCopies,
      extraAltCopies,
      walletPart,
      walletRaw,
      walletCapped,
      v1Coins,
    },
  };
}
