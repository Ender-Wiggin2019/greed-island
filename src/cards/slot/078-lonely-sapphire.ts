import { ECONOMY } from "../../domain/economy-config.ts";
import { resolveCardLevelValue } from "../core/growth-curves.ts";
import type { CardDefinition } from "../core/types.ts";

const MIN_MS = 60 * 1000;

const LEVEL_STAT = Object.freeze({
  label: "单份产金",
  min: 14,
  max: 20,
  unit: "coin" as const,
});

export const card078LonelySapphire: CardDefinition = {
  id: "078",
  role: "treasury",
  tags: ["gem"],
  scalablePrimary: true,
  levelStat: LEVEL_STAT,
  widget: Object.freeze({
    cardId: "078",
    title: "孤独的蓝宝石",
    shortTitle: "孤独蓝宝石",
    category: "treasury",
    mode: "half_tile",
    maxLevel: 7,
    accent: "sky",
    icon: "pouch",
    isTimedOutput: true,
    cooldownMs: 5 * MIN_MS,
    actionLabel: "领取",
    effectLine: `每空 1 页增产 ${ECONOMY.sapphireEmpty * 100}%，独自出战可存 ${ECONOMY.sapphireSoloCharges} 份`,
  }),
  chargeAccrual: {
    intervalMs: 5 * MIN_MS,
    baseCap: 3,
    soloBaseCap: ECONOMY.sapphireSoloCharges,
    pandaClaimable: true,
    shortYield: true,
    soundCue: "coin",
    computeUnitCoins: ({ effectiveLevel, buffs }) => {
      const emptyBonus = 1 + buffs.emptyPages * ECONOMY.sapphireEmpty;
      return {
        unitCoins: resolveCardLevelValue("078", effectiveLevel, 14) * emptyBonus,
      };
    },
    formatStatusLine: ({ charges, maxCharges, ready, coinNote, buffs }) => {
      if (buffs.activeSlotCount === 1) {
        return ready ? `独自出战 · ${coinNote}` : "独自出战，储量上限提高";
      }
      return charges >= maxCharges ? `存满了 · ${coinNote}` : ready ? `攒了 ${charges} 份 · ${coinNote}` : "正在攒第一份";
    },
  },
  presentation: {
    instrument: "vault",
    intent: "claim",
    unit: "份",
  },
  caps: [
    { key: "sapphireSoloCharges", value: ECONOMY.sapphireSoloCharges, description: "独自出战时基础储量上限提升至 6 份" },
  ],
};
