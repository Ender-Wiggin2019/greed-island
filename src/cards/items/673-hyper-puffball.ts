import { interpolateLevelStat } from "../core/level-math.ts";
import type { CardDefinition } from "../core/types.ts";

const MIN_MS = 60 * 1000;

const LEVEL_STAT = Object.freeze({
  label: "每份产金",
  min: 6,
  max: 10,
  unit: "coin" as const,
});

export const card673HyperPuffball: CardDefinition = {
  id: "673",
  role: "treasury",
  tags: ["creature"],
  scalablePrimary: true,
  pageCost: 0,
  levelStat: LEVEL_STAT,
  widget: Object.freeze({
    cardId: "673",
    title: "绿球藻",
    shortTitle: "绿球藻",
    category: "treasury",
    mode: "half_tile",
    maxLevel: 5,
    accent: "leaf",
    icon: "pouch",
    isTimedOutput: true,
    cooldownMs: 5 * MIN_MS,
    actionLabel: "领取",
    effectLine: "不占页（0 页）的免费【生物】伙伴，每 5 分钟微产金币",
  }),
  chargeAccrual: {
    intervalMs: 5 * MIN_MS,
    baseCap: 3,
    pandaClaimable: true,
    shortYield: true,
    soundCue: "coin",
    computeUnitCoins: ({ effectiveLevel }) => ({
      unitCoins: interpolateLevelStat(LEVEL_STAT, effectiveLevel),
    }),
  },
  presentation: {
    instrument: "vault",
    intent: "claim",
    unit: "份",
  },
};
