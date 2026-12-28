/** Shared base values for the growth report, workbench previews and actual rewards.
 * Percentages are percentage points. Temporary level boosts may reach Lv.6. */
export const LEVEL_STATS: Readonly<Record<string, { label: string; min: number; max: number; unit: "coin" | "pct" | "mult" }>> =
  Object.freeze({
    "020": { label: "安眠金", min: 60, max: 180, unit: "coin" },
    "004": { label: "异画加成", min: 80, max: 200, unit: "pct" },
    "097": { label: "拍照产金", min: 28, max: 44, unit: "coin" },
    "022": { label: "每份产金", min: 16, max: 24, unit: "coin" },
    "046": { label: "每份产金", min: 24, max: 36, unit: "coin" },
    "009": { label: "每颗金果", min: 14, max: 22, unit: "coin" },
    "069": { label: "基础产金", min: 15, max: 23, unit: "coin" },
    "078": { label: "基础产金", min: 22, max: 34, unit: "coin" },
    "093": { label: "稿酬倍率", min: 1, max: 1.32, unit: "mult" },
    "008": { label: "鱼价", min: 7, max: 11, unit: "coin" },
    "056": { label: "复刻比例", min: 50, max: 90, unit: "pct" },
    "006": { label: "酒价倍率", min: 1, max: 1.36, unit: "mult" },
    "673": { label: "每份产金", min: 6, max: 10, unit: "coin" },
  });

export function levelValue(id: string, level: number): number {
  const { min, max } = LEVEL_STATS[id];
  const step = Math.max(0, Math.min(5, level - 1));
  return Number((min + (max - min) * step / 4).toFixed(3));
}
