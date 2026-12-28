import { resolveCardLevelValue } from "../core/growth-curves.ts";
import type { CardDefinition } from "../core/types.ts";

const MIN_MS = 60 * 1000;
const MAX_HAIR_STACKS = 8;

const LEVEL_STAT = Object.freeze({
  label: "单份产金",
  min: 15,
  max: 27,
  unit: "coin" as const,
});

export const card069HairTonic: CardDefinition = {
  id: "069",
  role: "treasury",
  tags: [],
  scalablePrimary: true,
  levelStat: LEVEL_STAT,
  widget: Object.freeze({
    cardId: "069",
    title: "长老的生发药",
    shortTitle: "长老生发",
    category: "treasury",
    mode: "half_tile",
    maxLevel: 7,
    accent: "leaf",
    icon: "jar",
    isTimedOutput: true,
    cooldownMs: 5 * MIN_MS,
    actionLabel: "领取",
    effectLine: "放得越久产金越多，撤下就清零",
  }),
  chargeAccrual: {
    intervalMs: 5 * MIN_MS,
    baseCap: 3,
    pandaClaimable: true,
    shortYield: true,
    soundCue: "coin",
    computeUnitCoins: ({ effectiveLevel, entry, mutating }) => {
      const nextStacks = Math.min(MAX_HAIR_STACKS, Math.floor(Number(entry.custom?.hairStacks) || 0) + 1);
      if (mutating) {
        entry.custom = { ...(entry.custom || {}), hairStacks: nextStacks };
      }
      return {
        unitCoins: resolveCardLevelValue("069", effectiveLevel, 15) * (1 + nextStacks * 0.1),
      };
    },
  },
  presentation: {
    instrument: "vault",
    intent: "claim",
    unit: "份",
  },
  caps: [
    { key: "maxHairStacks", value: MAX_HAIR_STACKS, description: "连续领取叠层上限 8 层（最高 +80%），撤下清零" },
  ],
};
