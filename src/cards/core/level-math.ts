import type { CardLevelStatSpec } from "./types.ts";

/**
 * Canonical 5-tier linear interpolation (supports temporary Lv.6 boost).
 * Shared by card modules and `src/domain/card-level-values.ts`.
 */
export function interpolateLevelStat(spec: CardLevelStatSpec, level: number): number {
  const step = Math.max(0, Math.min(5, level - 1));
  return Number((spec.min + ((spec.max - spec.min) * step) / 4).toFixed(3));
}
