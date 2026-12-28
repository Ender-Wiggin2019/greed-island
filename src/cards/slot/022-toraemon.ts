import { interpolateLevelStat } from "../core/level-math.ts";
import type { CardDefinition } from "../core/types.ts";

const MIN_MS = 60 * 1000;

const LEVEL_STAT = Object.freeze({
  label: "每份产金",
  min: 16,
  max: 24,
  unit: "coin" as const,
});

export const card022Toraemon: CardDefinition = {
  id: "022",
  role: "treasury",
  tags: ["creature"],
  scalablePrimary: true,
  levelStat: LEVEL_STAT,
  widget: Object.freeze({
    cardId: "022",
    title: "脱拉A梦",
    shortTitle: "脱拉A梦",
    category: "treasury",
    mode: "half_tile",
    maxLevel: 5,
    accent: "sun",
    icon: "pouch",
    isTimedOutput: true,
    cooldownMs: 5 * MIN_MS,
    actionLabel: "领取",
    effectLine: "四次元口袋定时攒金币，基础容量 3 份",
  }),
  chargeAccrual: {
    intervalMs: 5 * MIN_MS,
    baseCap: 3,
    pandaClaimable: true,
    shortYield: true,
    soundCue: "coin",
    formatManifest: (manifest, maxCharges) => ({
      ...manifest,
      effectLine: `四次元口袋定时攒金币，当前最多存 ${maxCharges} 份`,
    }),
    computeUnitCoins: ({ effectiveLevel }) => ({
      unitCoins: interpolateLevelStat(LEVEL_STAT, effectiveLevel),
    }),
  },
  presentation: {
    instrument: "vault",
    intent: "claim",
    unit: "份",
  },
  caps: [
    { key: "baseCap", value: 3, description: "基础最多存 3 份（可由 099 佣人熊猫、丰饶词条与 047 离线翻倍扩容）" },
  ],
};
