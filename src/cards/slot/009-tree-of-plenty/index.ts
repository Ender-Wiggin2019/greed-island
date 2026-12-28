import { resolveCardLevelValue } from "../../core/growth-curves.ts";
import type { CardDefinition } from "../../core/types.ts";

const MIN_MS = 60 * 1000;

const LEVEL_STAT = Object.freeze({
  label: "单颗果实产金",
  min: 14,
  max: 26,
  unit: "coin" as const,
});

export const card009TreeOfPlenty: CardDefinition = {
  id: "009",
  role: "treasury",
  tags: [],
  scalablePrimary: true,
  levelStat: LEVEL_STAT,
  widget: Object.freeze({
    cardId: "009",
    title: "丰收之树",
    shortTitle: "丰收之树",
    category: "treasury",
    mode: "half_tile",
    maxLevel: 7,
    accent: "leaf",
    icon: "tree",
    isTimedOutput: true,
    cooldownMs: 5 * MIN_MS,
    actionLabel: "摇金果",
    effectLine: "定时结出金果，摇满 6 颗还能获赠卡包券",
  }),
  chargeAccrual: {
    intervalMs: 5 * MIN_MS,
    baseCap: 6,
    pandaClaimable: true,
    shortYield: true,
    soundCue: "coin",
    computeUnitCoins: ({ effectiveLevel }) => ({
      unitCoins: resolveCardLevelValue("009", effectiveLevel, 14),
    }),
    onClaim: ({ title, accrued, coins, doubleProc }) => {
      if (accrued < 6) return;
      return {
        freePacks: { relic: 1 },
        statusText: `领取「${title}」${accrued} 份产出，入账 +${coins} 金币${doubleProc ? "（双倍触发！）" : ""}！ 满树金果额外掉落基础包券 ×1！`,
        extraRewards: [{ kind: "pack", amount: 1, label: "基础包券 ×1" }],
      };
    },
  },
  presentation: {
    instrument: "vault",
    intent: "claim",
    unit: "份",
  },
  caps: [
    { key: "voucherThreshold", value: 6, description: "单次摇满 6 颗金果额外赠送 1 张基础包券" },
  ],
};
