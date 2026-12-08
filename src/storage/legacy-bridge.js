/* First edition (v1) -> Book! edition (v2) bridge.
 *
 * The two editions keep fully separate saves: v1 keeps playing from / on
 * the same origin with its own IndexedDB scope ("local"), v2 writes to
 * "local:v2" (browser) or D1 (server). Joining v2 never copies v1 cards; it
 * reads v1 collection progress once and converts it into a coin supply grant.
 *
 * Pure and environment-neutral: shared by the browser runtime and the server.
 */

import bundledCards from "../../data/cards.json" with { type: "json" };
import { sha256Hex } from "./crypto-seal.js";

export const LEGACY_V1_SCOPE = "local";
export const V2_LOCAL_SCOPE = "local:v2";
/** The first edition is served from the site root; the Book! edition from /v2/. */
export const LEGACY_V1_PATH = "/";

/** Same curve as the earlier in-place beta grant, so test-server veterans and
 *  production v1 players are treated alike: 60 J base + 4 J per unique card +
 *  15 J per full-art variant, capped at 600 J (= 60 basic packs). */
export const LEGACY_GRANT_RULES = Object.freeze({
  base: 60,
  perUnique: 4,
  perAlt: 15,
  cap: 600,
});

const GM_IDS = new Set(bundledCards.filter((c) => c?.type === "gm").map((c) => String(c.id)));
const COLLECTIBLE_IDS = new Set(bundledCards.filter((c) => c && c.type !== "gm").map((c) => String(c.id)));
export const COLLECTIBLE_TOTAL = COLLECTIBLE_IDS.size;

export function computeLegacyJoinGrant({ uniqueCards = 0, altCards = 0 } = {}) {
  const unique = Math.max(0, Math.floor(Number(uniqueCards) || 0));
  const alts = Math.max(0, Math.floor(Number(altCards) || 0));
  if (unique === 0 && alts === 0) {
    return { base: 0, uniquePart: 0, altPart: 0, capped: false, total: 0 };
  }
  const uniquePart = unique * LEGACY_GRANT_RULES.perUnique;
  const altPart = alts * LEGACY_GRANT_RULES.perAlt;
  const raw = LEGACY_GRANT_RULES.base + uniquePart + altPart;
  return {
    base: LEGACY_GRANT_RULES.base,
    uniquePart,
    altPart,
    capped: raw > LEGACY_GRANT_RULES.cap,
    total: Math.min(LEGACY_GRANT_RULES.cap, raw),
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

/** Summary + grant preview for one v1 profile. */
export function describeLegacyProfile(profile) {
  if (!profile) return null;
  const counts = summarizeCollectionRecord(profile.collection);
  if (counts.uniqueCards === 0) return null;
  const grant = computeLegacyJoinGrant(counts);
  return {
    fingerprint: legacyFingerprintForProfile(profile),
    profileId: String(profile.id ?? ""),
    username: profile.username ?? null,
    coins: Math.max(0, Math.floor(Number(profile.coins) || 0)),
    openingsCount: Array.isArray(profile.openings) ? profile.openings.length : 0,
    createdAt: Number(profile.createdAt) || null,
    updatedAt: Number(profile.updatedAt) || null,
    collectibleTotal: COLLECTIBLE_TOTAL,
    ...counts,
    grant,
  };
}

/** Grant source from a parsed first-edition payload (archive or memory code). */
export function describeLegacyPayload(parsed) {
  if (!parsed) return null;
  if (parsed.kind === "memory-code") {
    const collection = parsed.progress?.collection ?? {};
    const counts = summarizeCollectionRecord(collection);
    if (counts.uniqueCards === 0) return null;
    return {
      fingerprint: legacyFingerprintForCollection(collection),
      profileId: null,
      username: parsed.progress?.username ?? null,
      coins: Math.max(0, Math.floor(Number(parsed.progress?.coins) || 0)),
      openingsCount: 0,
      createdAt: null,
      updatedAt: null,
      collectibleTotal: COLLECTIBLE_TOTAL,
      ...counts,
      grant: computeLegacyJoinGrant(counts),
    };
  }
  return describeLegacyProfile(pickLegacyProfile(parsed.state));
}
