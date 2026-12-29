import type { ActiveOverlayBuff } from "./types.ts";

/** The v2 Book! structural limits shared by the domain and legacy adapters.
 *  No artificial 24-page / 48-card cap: naturally bounded by the 114 unique deckable cards. */
export const BOOK_MAX_CARDS = 114;
export const BOOK_MAX_PAGES = 114;

/** 066 魔女的瘦身药 (base Lv.1 lifetime target limit; grows 3..9 across Lv.1..Lv.7). */
export const SLIMMING_POTION_ID = "066";
export const MAX_SLIMMING_USES = 3;

/** 071 疯狂博士的费洛蒙剂. */
export const PHEROMONE_CARD_ID = "071";
export const PHEROMONE_PACKS_PER_BOTTLE = 1;

/** Single-bottle high-impact potions whose capacity stays fixed at 1/1 (recoverable in 036 with long power-scaled repair times). */
export function isSingleBottleConsumable(cardId: string): boolean {
  const id = String(cardId || "");
  return id === SLIMMING_POTION_ID || id === PHEROMONE_CARD_ID;
}

/** Back-compat alias kept for existing imports. */
export const isCopyBackedConsumable = isSingleBottleConsumable;

/** Cards that already consume no Book! page and therefore cannot benefit. */
const INTRINSICALLY_FREE_CARD_IDS: ReadonlySet<string> = new Set([
  "030",
  "035",
  "080",
  "673",
]);

/**
 * Returns whether a card can receive 066's permanent one-page discount.
 * The potion itself and cards that are intrinsically free are not meaningful
 * targets, so rejecting them also prevents wasting one of the three grants.
 */
export function canSlimCard(cardId: string): boolean {
  const id = String(cardId || "");
  return Boolean(id) && id !== SLIMMING_POTION_ID && !INTRINSICALLY_FREE_CARD_IDS.has(id);
}

function isSlimmingOverlay(overlay: ActiveOverlayBuff | null | undefined): boolean {
  return Boolean(overlay && overlay.kind === "slim_zero_page");
}

function targetFor(overlay: ActiveOverlayBuff | null | undefined): string | null {
  if (!isSlimmingOverlay(overlay)) return null;
  const targetId = overlay?.targetCardId == null ? "" : String(overlay.targetCardId).trim();
  return targetId && canSlimCard(targetId) ? targetId : null;
}

/** A numeric expiry identifies the old, temporary 0-page implementation. */
export function isLegacySlimmingOverlay(overlay: ActiveOverlayBuff | null | undefined): boolean {
  return Boolean(isSlimmingOverlay(overlay) && overlay?.expiresAt !== undefined && overlay?.expiresAt !== null);
}

/** New grants intentionally omit `expiresAt`; null is also accepted by imports. */
export function isPermanentSlimmingOverlay(overlay: ActiveOverlayBuff | null | undefined): boolean {
  return Boolean(isSlimmingOverlay(overlay) && !isLegacySlimmingOverlay(overlay));
}

function uniqueTargets(
  overlays: readonly ActiveOverlayBuff[] | null | undefined,
  accept: (overlay: ActiveOverlayBuff) => boolean,
): string[] {
  const targets: string[] = [];
  const seen = new Set<string>();
  for (const overlay of Array.isArray(overlays) ? overlays : []) {
    if (!overlay || typeof overlay !== "object" || !accept(overlay)) continue;
    const targetId = targetFor(overlay);
    if (!targetId || seen.has(targetId)) continue;
    seen.add(targetId);
    targets.push(targetId);
  }
  return targets;
}

/** Returns all currently active targets from the legacy timed 0-page grants. */
export function legacySlimmingTargets(
  overlays: readonly ActiveOverlayBuff[] | null | undefined,
  now = Date.now(),
): string[] {
  const safeNow = Number.isFinite(Number(now)) ? Number(now) : Date.now();
  return uniqueTargets(overlays, (overlay) => {
    if (!isLegacySlimmingOverlay(overlay)) return false;
    const expiry = Number(overlay.expiresAt);
    // The old pipeline treated a non-positive/falsy expiry as active. Keep
    // that compatibility for malformed historical records while still
    // expiring normal positive timestamps exactly as before.
    return !Number.isFinite(expiry) || expiry <= 0 || expiry > safeNow;
  });
}

/** Counts legacy timed slots (not merely unique target ids) while active. */
export function legacySlimmingActiveSlotCount(
  overlays: readonly ActiveOverlayBuff[] | null | undefined,
  now = Date.now(),
): number {
  const safeNow = Number.isFinite(Number(now)) ? Number(now) : Date.now();
  let count = 0;
  for (const overlay of Array.isArray(overlays) ? overlays : []) {
    if (!isLegacySlimmingOverlay(overlay) || !targetFor(overlay)) continue;
    const expiry = Number(overlay.expiresAt);
    if (!Number.isFinite(expiry) || expiry <= 0 || expiry > safeNow) count += 1;
  }
  return count;
}

/** Returns permanent -1-page targets, without imposing a new-use cap. */
export function permanentSlimmingTargets(
  overlays: readonly ActiveOverlayBuff[] | null | undefined,
): string[] {
  return uniqueTargets(overlays, isPermanentSlimmingOverlay);
}

/** Simultaneous 066 slots: every active legacy slot plus permanent grants. */
export function slimmingActiveSlotCount(
  overlays: readonly ActiveOverlayBuff[] | null | undefined,
  now = Date.now(),
): number {
  return legacySlimmingActiveSlotCount(overlays, now) + permanentSlimmingTargets(overlays).length;
}

/** Returns targets currently receiving either legacy or permanent 066 effects. */
export function slimmingTargets(
  overlays: readonly ActiveOverlayBuff[] | null | undefined,
  now = Date.now(),
): string[] {
  const result = legacySlimmingTargets(overlays, now);
  const seen = new Set(result);
  for (const targetId of permanentSlimmingTargets(overlays)) {
    if (seen.has(targetId)) continue;
    seen.add(targetId);
    result.push(targetId);
  }
  return result;
}

/**
 * Keeps legacy timed overlays byte-for-byte compatible. The prior migration
 * draft rewrote them to permanent grants, which extended old effects and
 * silently discarded historic active slots. Normalization now only clones
 * the overlay list; pipeline evaluation handles expiry at read time.
 */
export function normalizeSlimmingOverlays(
  overlays: readonly ActiveOverlayBuff[] | null | undefined,
  _now = Date.now(),
): ActiveOverlayBuff[] {
  return Array.isArray(overlays) ? overlays.slice() : [];
}
