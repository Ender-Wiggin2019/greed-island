import { ECONOMY } from "../../domain/economy-config.ts";
import { resolveCardLevelValue } from "../core/growth-curves.ts";
import type { CardDefinition } from "../core/types.ts";

const MIN_MS = 60 * 1000;

const LEVEL_STAT = Object.freeze({
  label: "稿酬倍率",
  min: 1,
  max: 1.6,
  unit: "mult" as const,
});

export const card093LifeEncyclopedia: CardDefinition = {
  id: "093",
  role: "treasury",
  tags: [],
  scalablePrimary: true,
  levelStat: LEVEL_STAT,
  widget: Object.freeze({
    cardId: "093",
    title: "人生图鉴",
    shortTitle: "人生图鉴",
    category: "treasury",
    mode: "half_tile",
    maxLevel: 7,
    accent: "sun",
    icon: "dictionary",
    isTimedOutput: true,
    cooldownMs: 6 * MIN_MS,
    actionLabel: "领稿酬",
    effectLine: "按图鉴收录数量，定期为你发放稿酬",
  }),
  chargeAccrual: {
    intervalMs: 6 * MIN_MS,
    baseCap: 3,
    pandaClaimable: true,
    shortYield: true,
    soundCue: "coin",
    computeUnitCoins: ({ effectiveLevel, buffs }) => {
      const catalogCount = buffs.catalogCount;
      const catalogValue =
        ECONOMY.catalogFirst * Math.min(catalogCount, ECONOMY.catalogBreak) +
        ECONOMY.catalogLater * Math.max(0, catalogCount - ECONOMY.catalogBreak);
      return {
        unitCoins: 12 + Math.floor(catalogValue) * resolveCardLevelValue("093", effectiveLevel, 1),
      };
    },
  },
  presentation: {
    instrument: "vault",
    intent: "claim",
    unit: "份",
  },
};
