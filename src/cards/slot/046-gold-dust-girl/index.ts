import { resolveCardLevelValue } from "../../core/growth-curves.ts";
import type { CardDefinition } from "../../core/types.ts";

const MIN_MS = 60 * 1000;
const GUARD_CARD_ID = "unnumbered-gold-dust-girl-guard";

const LEVEL_STAT = Object.freeze({
  label: "单份产金",
  min: 24,
  max: 36,
  unit: "coin" as const,
});

export const card046GoldDustGirl: CardDefinition = {
  id: "046",
  role: "treasury",
  tags: [],
  scalablePrimary: true,
  levelStat: LEVEL_STAT,
  widget: Object.freeze({
    cardId: "046",
    title: "金粉少女",
    shortTitle: "金粉少女",
    category: "treasury",
    mode: "drawer",
    maxLevel: 7,
    accent: "sun",
    icon: "gold_dust",
    isTimedOutput: true,
    cooldownMs: 6 * MIN_MS,
    actionLabel: "擦拭金星",
    effectLine: "每 6 分钟产金，亲手擦拭金星额外获得 +30% 金币",
  }),
  chargeAccrual: {
    intervalMs: 6 * MIN_MS,
    baseCap: 3,
    pandaClaimable: true,
    shortYield: true,
    soundCue: "coin",
    computeUnitCoins: ({ effectiveLevel, ownedSet, payload, mutating }) => {
      const hasGuard = ownedSet.has(GUARD_CARD_ID);
      const sweepBonus = mutating && Number(payload?.sweepRatio) >= 0.7 ? 1.3 : 1;
      const guardBonus = hasGuard ? 1.2 : 1;
      return {
        unitCoins: resolveCardLevelValue("046", effectiveLevel, 24) * sweepBonus * guardBonus,
        statusSuffix: mutating && hasGuard ? "（隐藏彩蛋 · 门外护卫妥帖守夜！）" : undefined,
      };
    },
    claimCoinMult: ({ payload }) => Number(payload?.sweepRatio) >= 0.7 ? 1.3 : 1,
  },
  presentation: {
    instrument: "vault",
    intent: "claim",
    unit: "份",
  },
};
