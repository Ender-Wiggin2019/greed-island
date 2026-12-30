import { ECONOMY } from "../../domain/economy-config.ts";
import { resolveCardLevelValue } from "../core/growth-curves.ts";
import type { CardDefinition } from "../core/types.ts";

const MIN_MS = 60 * 1000;
/** One increment per successful collection, regardless of batch size. */
export function hairGrowthBonus(claims: number): number {
  return Number.isFinite(claims) ? Math.max(0, Math.floor(claims)) * (ECONOMY.tonicClaimPct / 100) : 0;
}

const LEVEL_STAT = Object.freeze({
  label: "单份产金",
  min: 10,
  max: 16,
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
    effectLine: `每连领 1 次增产 ${ECONOMY.tonicClaimPct}%，撤下清零`,
  }),
  chargeAccrual: {
    intervalMs: 5 * MIN_MS,
    baseCap: 3,
    pandaClaimable: true,
    shortYield: true,
    soundCue: "coin",
    computeUnitCoins: ({ effectiveLevel, entry, mutating }) => {
      const nextStacks = Math.max(0, Math.floor(Number(entry.custom?.hairStacks) || 0)) + 1;
      if (mutating) {
        entry.custom = { ...(entry.custom || {}), hairStacks: nextStacks };
      }
      return {
        unitCoins: resolveCardLevelValue("069", effectiveLevel, 10) * (1 + hairGrowthBonus(nextStacks)),
      };
    },
  },
  presentation: {
    instrument: "vault",
    intent: "claim",
    unit: "份",
  },
};
