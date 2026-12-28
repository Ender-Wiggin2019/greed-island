import { resolveCardLevelValue } from "../core/growth-curves.ts";
import type { CardDefinition } from "../core/types.ts";

const MIN_MS = 60 * 1000;

const LEVEL_STAT = Object.freeze({
  label: "单份产金",
  min: 6,
  max: 12,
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
    maxLevel: 7,
    accent: "leaf",
    icon: "pouch",
    isTimedOutput: true,
    cooldownMs: 5 * MIN_MS,
    actionLabel: "领取",
    effectLine: "不占书页的生物伙伴，每 5 分钟产出金币",
  }),
  chargeAccrual: {
    intervalMs: 5 * MIN_MS,
    baseCap: 3,
    pandaClaimable: true,
    shortYield: true,
    soundCue: "coin",
    computeUnitCoins: ({ effectiveLevel }) => ({
      unitCoins: resolveCardLevelValue("673", effectiveLevel, 6),
    }),
  },
  presentation: {
    instrument: "vault",
    intent: "claim",
    unit: "份",
  },
};
