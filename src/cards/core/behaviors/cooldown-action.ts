/* ============================================================================
 * Reusable Behavior Primitive: Cooldown Preservation (`cooldown-action.ts`)
 *
 * Single source of truth for active cooldown computation & preset-swap
 * preservation so removing/re-adding a card can NEVER clear an active CD.
 * ============================================================================ */

/** Preserves an unexpired `cooldownUntil` across deck edits & preset switches. */
export function preserveCooldownUntil(prevCooldownUntil: unknown): number {
  const n = Number(prevCooldownUntil);
  return Number.isFinite(n) && n > 0 ? Math.floor(n) : 0;
}

/** Computes next cooldown timestamp scaled by effective speed (bounded to >=25% base CD). */
export function computeNextCooldownUntil(now: number, baseCooldownMs: number, effectiveSpeed: number): number {
  const cdFactor = Math.max(0.25, 1 / Math.max(0.5, effectiveSpeed));
  return now + Math.round(Math.max(0, baseCooldownMs) * cdFactor);
}
