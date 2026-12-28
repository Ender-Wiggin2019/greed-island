import { cardRegistry } from "../cards/index.ts";
import { CARD_GROWTH_SPECS, getCardGrowthSpec, resolveCardLevelValue } from "../cards/core/growth-curves.ts";
import { interpolateLevelStat } from "../cards/core/level-math.ts";

export interface LegacyLevelStatEntry {
  label: string;
  min: number;
  max: number;
  unit: "coin" | "pct" | "mult";
}

function growthUnitToLegacy(unit: string): "coin" | "pct" | "mult" {
  if (unit === "coin") return "coin";
  if (unit === "mult") return "mult";
  return "pct";
}

const GROWTH_DERIVED_STATS: Record<string, LegacyLevelStatEntry> = Object.fromEntries(
  Object.values(CARD_GROWTH_SPECS).map((s) => [
    s.id,
    {
      label: s.statLabel,
      min: s.values[0] ?? 0,
      max: s.values[s.values.length - 1] ?? 0,
      unit: growthUnitToLegacy(s.unit),
    },
  ]),
);

/** Shared base values for the growth report, workbench previews and actual rewards.
 * Single-source derived from `CARD_GROWTH_SPECS` (all 114 cards) and `cardRegistry`. */
export const LEVEL_STATS: Readonly<Record<string, LegacyLevelStatEntry>> = Object.freeze({
  ...cardRegistry.deriveLevelStats(),
  ...GROWTH_DERIVED_STATS,
});

export function levelValue(id: string, level: number): number {
  const spec = getCardGrowthSpec(id);
  if (spec) return resolveCardLevelValue(id, level);
  const fallback = LEVEL_STATS[id];
  if (!fallback) return 0;
  return interpolateLevelStat(fallback, level, 7);
}
