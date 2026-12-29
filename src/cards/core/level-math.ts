import type { CardLevelStatSpec } from "./types.ts";

/**
 * Linear stat interpolation supporting arbitrary max levels and temporary boosts
 * (+1/+2 above maxLevel via final-step extrapolation).
 */
export function interpolateLevelStat(spec: CardLevelStatSpec, level: number, maxLevel = 7): number {
  const safeMax = Math.max(2, Math.floor(maxLevel));
  const step = Math.max(0, Math.min(safeMax + 1, level - 1));
  return Number((spec.min + ((spec.max - spec.min) * step) / (safeMax - 1)).toFixed(3));
}
