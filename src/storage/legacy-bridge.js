/* First edition (v1) -> Book! edition (v2) bridge.
 *
 * The two editions keep fully separate saves: v1 keeps playing on
 * the same origin with its own IndexedDB scope ("local"), v2 writes to
 * "local:v2" (browser) or D1 (server). Joining v2 never copies v1 cards; it
 * reads v1 collection progress once and converts it into a tiered coin supply
 * grant (src/domain/legacy-valuation.ts).
 *
 * Pure and environment-neutral: shared by the browser runtime and the server.
 */

import bundledCards from "../../data/cards.json" with { type: "json" };
import { sha256Hex } from "./crypto-seal.js";
import {
  LEGACY_VALUATION_RULES,
  evaluateLegacyCollectionValue,
} from "../domain/legacy-valuation.ts";

export const LEGACY_V1_SCOPE = "local";
export const V2_LOCAL_SCOPE = "local:v2";
/** Fallback for standalone builds without the production launcher. */
export const LEGACY_V1_PATH = "/";

export { LEGACY_VALUATION_RULES };

export const LEGACY_GRANT_RULES = Object.freeze({
  base: LEGACY_VALUATION_RULES.baseGrant,
  minFloor: LEGACY_VALUATION_RULES.minFloor,
  cap: LEGACY_VALUATION_RULES.maxCap,
  duplicateCap: LEGACY_VALUATION_RULES.duplicateCap,
  walletCap: LEGACY_VALUATION_RULES.walletCap,
  walletRate: LEGACY_VALUATION_RULES.walletRate,
});

const GM_IDS = new Set(bundledCards.filter((c) => c?.type === "gm").map((c) => String(c.id)));
const COLLECTIBLE_IDS = new Set(bundledCards.filter((c) => c && c.type !== "gm").map((c) => String(c.id)));
export const COLLECTIBLE_TOTAL = COLLECTIBLE_IDS.size;

/**
 * Computes the v1 -> v2 coin supply grant using the tiered collection valuation
 * formula (Master Construction Plan §三.2).
 * Accepts `{ collection, coins }` (full tiered valuation) or legacy summary
 * counts `{ uniqueCards, altCards, coins }` as a fallback.
 */
export function computeLegacyJoinGrant(input = {}) {
  if (input && typeof input.collection === "object" && input.collection !== null) {
    const report = evaluateLegacyCollectionValue({
      collection: input.collection,
      coins: input.coins ?? 0,
      catalogById: input.catalogById ?? null,
    });
    return {
      ...report,
      base: report.breakdown.baseGrant,
      uniquePart: report.breakdown.catalogRarityPart,
      altPart: report.breakdown.altArtPart,
      duplicatePart: report.breakdown.duplicatePart,
      walletPart: report.breakdown.walletPart,
    };
  }
  const unique = Math.max(0, Math.floor(Number(input?.uniqueCards) || 0));
  const alts = Math.max(0, Math.floor(Number(input?.altCards) || 0));
  const v1Coins = Math.max(0, Math.floor(Number(input?.coins) || 0));
  if (unique === 0 && alts === 0) {
    const empty = evaluateLegacyCollectionValue({ collection: {}, coins: v1Coins });
    return { ...empty, base: 0, uniquePart: 0, altPart: 0, duplicatePart: 0, walletPart: 0 };
  }
  // Conservative fallback when only raw counts are provided (without card IDs)
  const uniquePart = unique * LEGACY_VALUATION_RULES.catalogRarity.BC;
  const altPart = alts * LEGACY_VALUATION_RULES.altRarity.BOrLower;
  const walletRaw = Math.floor(v1Coins * LEGACY_VALUATION_RULES.walletRate);
  const walletPart = Math.min(LEGACY_VALUATION_RULES.walletCap, walletRaw);
  const rawTotal = LEGACY_VALUATION_RULES.baseGrant + uniquePart + altPart + walletPart;
  const floored = rawTotal < LEGACY_VALUATION_RULES.minFloor;
  const capped = rawTotal > LEGACY_VALUATION_RULES.maxCap;
  const total = Math.max(LEGACY_VALUATION_RULES.minFloor, Math.min(LEGACY_VALUATION_RULES.maxCap, rawTotal));
  return {
    eligible: true,
    uniqueCards: unique,
    altCards: alts,
    totalCopies: unique + alts,
    rawTotal,
    total,
    floored,
    capped,
    minFloor: LEGACY_VALUATION_RULES.minFloor,
    maxCap: LEGACY_VALUATION_RULES.maxCap,
    base: LEGACY_VALUATION_RULES.baseGrant,
    uniquePart,
    altPart,
    duplicatePart: 0,
    walletPart,
    breakdown: {
      baseGrant: LEGACY_VALUATION_RULES.baseGrant,
      catalogRarityPart: uniquePart,
      catalogRarityCounts: { SS: 0, S: 0, A: 0, BC: unique, DH: 0 },
      altArtPart: altPart,
      altArtCounts: { SSS: 0, A: 0, BOrLower: alts },
      duplicatePart: 0,
      duplicateRaw: 0,
      duplicateCapped: false,
      extraNormalCopies: 0,
      extraAltCopies: 0,
      walletPart,
      walletRaw,
      walletCapped: walletRaw > LEGACY_VALUATION_RULES.walletCap,
      v1Coins,
    },
  };
}

/** Count collectible progress from a `"<id>|<variant>" -> copies` record. */
export function summarizeCollectionRecord(collection) {
  const unique = new Set();
  const alts = new Set();
  let totalCopies = 0;
  for (const [key, raw] of Object.entries(collection && typeof collection === "object" ? collection : {})) {
    const copies = Math.max(0, Math.floor(Number(raw) || 0));
    if (copies <= 0) continue;
    const [cid, variant] = String(key).split("|");
    if (GM_IDS.has(cid) || !COLLECTIBLE_IDS.has(cid)) continue;
    unique.add(cid);
    if (variant === "alt") alts.add(cid);
    totalCopies += copies;
  }
  return { uniqueCards: unique.size, altCards: alts.size, totalCopies };
}

function isV2Profile(profile) {
  return Boolean(profile?.bookState && typeof profile.bookState === "object" && profile.bookState.bookVersion != null);
}

// Simply visiting the old preview could create an empty guest. Offer the
// invitation for that guest too, but never replace it or another profile.
export function isUnstartedBookGuest(profile) {
  return Boolean(profile?.id && profile.kind === "guest" && !profile.username &&
    !profile.starterClaimed && !profile.legacyJoin && !profile.bookState?.islandPass &&
    profile.coins === 0 && Array.isArray(profile.openings) && profile.openings.length === 0 &&
    profile.collection && Object.keys(profile.collection).length === 0);
}

/** Live, on-device invitations must never spend an inactive player's progress.
 * A standalone archive can still use pickLegacyProfile to recover an older save. */
export function activeLegacyProfile(state) {
  const profile = state?.version === 2
    ? state.profiles?.[state.activeProfileId]
    : state?.profile && { ...state.profile, coins: state.coins ?? state.profile.coins,
        collection: state.collection ?? state.profile.collection, openings: state.openings ?? state.profile.openings };
  return profile && !isV2Profile(profile) ? profile : null;
}

/** Pick the v1 profile that represents the player: the active one when it has
 *  progress, otherwise the profile with the most collected cards. */
export function pickLegacyProfile(state) {
  if (!state || typeof state !== "object") return null;
  const profiles = state.version === 2 && state.profiles && typeof state.profiles === "object"
    ? Object.values(state.profiles)
    : state.profile
      ? [{ ...state.profile, collection: state.collection ?? state.profile.collection, coins: state.coins ?? state.profile.coins }]
      : [];
  const candidates = profiles.filter((p) => p && typeof p === "object" && !isV2Profile(p));
  if (candidates.length === 0) return null;
  const scored = candidates.map((p) => ({ p, s: summarizeCollectionRecord(p.collection) }));
  const active = scored.find(({ p }) => p.id && p.id === state.activeProfileId);
  if (active && active.s.uniqueCards > 0) return active.p;
  scored.sort((a, b) => b.s.uniqueCards - a.s.uniqueCards || b.s.totalCopies - a.s.totalCopies);
  return scored[0].s.uniqueCards > 0 ? scored[0].p : null;
}

/** Stable identity of one v1 save, so the same save cannot fund several v2
 *  saves (per device in browser mode, globally in server mode). */
export function legacyFingerprintForProfile(profile) {
  const id = String(profile?.id ?? "");
  const created = Number(profile?.createdAt) || 0;
  if (id) return sha256Hex(`gi-v1-save|${id}|${created}`).slice(0, 40);
  return legacyFingerprintForCollection(profile?.collection);
}

/** Fallback identity for a memory code (no profile id inside): the sorted
 *  collection itself. */
export function legacyFingerprintForCollection(collection) {
  const entries = Object.entries(collection && typeof collection === "object" ? collection : {})
    .filter(([, n]) => Number(n) > 0)
    .map(([k, n]) => `${k}=${Math.floor(Number(n))}`)
    .sort();
  return sha256Hex(`gi-v1-code|${entries.join(",")}`).slice(0, 40);
}

/** Summary + tiered valuation grant preview for one v1 profile. */
export function describeLegacyProfile(profile) {
  if (!profile) return null;
  const counts = summarizeCollectionRecord(profile.collection);
  if (counts.uniqueCards === 0) return null;
  const coins = Math.max(0, Math.floor(Number(profile.coins) || 0));
  const grant = computeLegacyJoinGrant({ collection: profile.collection, coins });
  return {
    fingerprint: legacyFingerprintForProfile(profile),
    profileId: String(profile.id ?? ""),
    username: profile.username ?? null,
    coins,
    openingsCount: Array.isArray(profile.openings) ? profile.openings.length : 0,
    createdAt: Number(profile.createdAt) || null,
    updatedAt: Number(profile.updatedAt) || null,
    collectibleTotal: COLLECTIBLE_TOTAL,
    ...counts,
    grant,
    valuation: grant,
  };
}

/** Grant source from a parsed first-edition payload (archive or memory code). */
export function describeLegacyPayload(parsed) {
  if (!parsed) return null;
  if (parsed.kind === "memory-code") {
    const collection = parsed.progress?.collection ?? {};
    const counts = summarizeCollectionRecord(collection);
    if (counts.uniqueCards === 0) return null;
    const coins = Math.max(0, Math.floor(Number(parsed.progress?.coins) || 0));
    const grant = computeLegacyJoinGrant({ collection, coins });
    return {
      fingerprint: legacyFingerprintForCollection(collection),
      profileId: null,
      username: parsed.progress?.username ?? null,
      coins,
      openingsCount: 0,
      createdAt: null,
      updatedAt: null,
      collectibleTotal: COLLECTIBLE_TOTAL,
      ...counts,
      grant,
      valuation: grant,
    };
  }
  return describeLegacyProfile(pickLegacyProfile(parsed.state));
}
