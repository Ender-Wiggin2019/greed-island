/* ============================================================================
 * Reusable Behavior Primitive: Long-Cycle Sanctuary Timer (`sanctuary-timer.ts`)
 *
 * Single canonical table of sanctuary durations so `widgets-engine.ts`,
 * `consumables.ts` (092 30% boost), and `book-presets.ts` (pause-on-remove)
 * can NEVER drift out of sync (preventing bugs like 031 30m vs 6h mismatch).
 * ============================================================================ */

import { resolveCardLevelValue } from "../growth-curves.ts";

const MIN_MS = 60 * 1000;
const HOUR_MS = 60 * MIN_MS;

export const SANCTUARY_DURATIONS_MS: Readonly<Record<string, number>> = Object.freeze({
  "005": 6 * HOUR_MS,  // 神隐之洞
  "012": 8 * HOUR_MS,  // 黄金辞典
  "017": 24 * HOUR_MS, // 大天使的气息
  "007": 6 * HOUR_MS, // 怀孕之石
  "031": 30 * MIN_MS,  // 给死者的往返明信片
});

export function sanctuaryDurationMs(cardId: string, level = 1): number {
  return cardId === "017"
    ? resolveCardLevelValue("017", level, 24) * HOUR_MS
    : SANCTUARY_DURATIONS_MS[cardId];
}

/** Canonical 30% boost (used by 092 Shadow Ticket) derived directly from duration. */
export function sanctuaryBoostMs(cardId: string, ratio = 0.3, level = 1): number {
  const base = sanctuaryDurationMs(cardId, level);
  if (!base) return Math.round(6 * HOUR_MS * ratio);
  return Math.round(base * ratio);
}

export function evaluateSanctuaryElapsedMs(opts: {
  readonly now: number;
  readonly anchor: number;
  readonly pausedElapsedMs: number;
  readonly effectiveSpeed: number;
  readonly isPaused?: boolean;
}): number {
  const base = Math.max(0, Number(opts.pausedElapsedMs) || 0);
  if (opts.isPaused) return base;
  const anchor = Number.isFinite(opts.anchor) && opts.anchor > 0 ? opts.anchor : opts.now;
  const delta = Math.max(0, opts.now - anchor) * Math.max(0.5, opts.effectiveSpeed);
  return base + delta;
}
