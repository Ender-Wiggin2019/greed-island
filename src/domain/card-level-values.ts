import { cardRegistry } from "../cards/index.ts";
import { interpolateLevelStat } from "../cards/core/level-math.ts";

/** Shared base values for the growth report, workbench previews and actual rewards.
 * Percentages are percentage points. Temporary level boosts may reach Lv.6.
 * Registered cards (022, 046, 009, 069, 078, 093, 673, ...) derive directly from `cardRegistry`. */
export const LEVEL_STATS: Readonly<Record<string, { label: string; min: number; max: number; unit: "coin" | "pct" | "mult" }>> =
  Object.freeze({
    "020": { label: "安眠金", min: 60, max: 180, unit: "coin" },
    "004": { label: "异画加成", min: 80, max: 200, unit: "pct" },
    "097": { label: "拍照产金", min: 28, max: 44, unit: "coin" },
    "008": { label: "鱼价", min: 7, max: 11, unit: "coin" },
    "056": { label: "复刻比例", min: 50, max: 90, unit: "pct" },
    "006": { label: "酒价倍率", min: 1, max: 1.36, unit: "mult" },
    ...cardRegistry.deriveLevelStats(),
  });

export function levelValue(id: string, level: number): number {
  return interpolateLevelStat(LEVEL_STATS[id], level);
}
