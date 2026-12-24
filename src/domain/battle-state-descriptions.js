/*
 * Shared battle-state vocabulary.
 *
 * This module deliberately has no React or engine imports.  Help pages, card
 * detail sheets, the classic heist stage, and the rhythm duel can all consume
 * the same ids, labels, and player-facing explanations.
 */

export const BATTLE_STATE_DEFINITIONS = Object.freeze({
  shield: Object.freeze({
    id: "shield",
    side: "player",
    label: "念甲防盾",
    short: "挡下一次对手攻击",
    detail: "挡下一次偷窃、强夺或普通攻击；凶弹等破坏性招式仍按自身规则处理。",
    unit: "层",
  }),
  wall: Object.freeze({
    id: "wall",
    side: "player",
    label: "防壁",
    short: "挡下一次攻击",
    detail: "挡下对手的一次攻击，消耗一层。它也能保护战利品不被普通偷窃带走。",
    unit: "层",
  }),
  reflect: Object.freeze({
    id: "reflect",
    side: "player",
    label: "反射",
    short: "反弹下一次攻击",
    detail: "将下一次对手攻击反弹回去，并震晕对手；在破绽或蓄力状态下可能直接完胜。",
    unit: "层",
  }),
  holyWater: Object.freeze({
    id: "holyWater",
    side: "player",
    label: "圣水",
    short: "最多挡三次攻击",
    detail: "每层挡下一次对手攻击，最多维持三次；被消耗后剩余层数会实时更新。",
    unit: "层",
  }),
  veil: Object.freeze({
    id: "veil",
    side: "player",
    label: "暗幕",
    short: "闪避偷袭并提高脱身率",
    detail: "暗幕持续期间有机会闪避偷窃或强夺，徒步脱身率额外提高 25%。",
    unit: "回合",
  }),
  fortress: Object.freeze({
    id: "fortress",
    side: "player",
    label: "坚牢",
    short: "守住战利品",
    detail: "坚牢封住战利品袋，使普通偷窃无法夺走战利品；也能保护站位免受左迁。",
    unit: "",
  }),
  decoy: Object.freeze({
    id: "decoy",
    side: "player",
    label: "赝品诱饵",
    short: "被偷时可能掉包",
    detail: "对手发动偷窃时，有机会把目标换成赝品，并令对手震晕一回合。",
    unit: "",
  }),
  alert: Object.freeze({
    id: "alert",
    side: "npc",
    label: "警戒",
    short: "越高越容易反抢",
    detail: "偷窃和挑衅会提高警戒。达到上限后对手会暴露下一步，并进入可用反射一击收网的破绽态。",
    unit: "格",
  }),
  npcWall: Object.freeze({
    id: "npcWall",
    side: "npc",
    label: "对手防壁",
    short: "挡下多数偷牌",
    detail: "对手的防壁会挡下多数偷牌咒语；强夺、投石、凶弹或带破壁效果的招式可以击穿。",
    unit: "层",
  }),
  stunned: Object.freeze({
    id: "stunned",
    side: "npc",
    label: "震晕",
    short: "下回合无法行动",
    detail: "对手被震住，下一回合无法正常出招；回合结束后会减少剩余回合数。",
    unit: "回合",
  }),
  pinned: Object.freeze({
    id: "pinned",
    side: "npc",
    label: "磁力牵制",
    short: "暂时无法逃跑",
    detail: "对手的退路被磁力牵制，持续期间无法用撤退意图离场。",
    unit: "回合",
  }),
  charged: Object.freeze({
    id: "charged",
    side: "npc",
    label: "蓄力",
    short: "下一击更凶并暴露破绽",
    detail: "对手已蓄满念，下一次攻击按强化攻击处理，同时会暴露破绽；反射可借此直接收网。",
    unit: "",
  }),
  aimed: Object.freeze({
    id: "aimed",
    side: "npc",
    label: "透视锁定",
    short: "瞄准最值钱的战利品",
    detail: "对手已经看穿战利品，下一次反抢会优先拿走价值最高的卡或战利品。",
    unit: "",
  }),
});

function safeCount(value, fallback = 0) {
  const n = Math.floor(Number(value));
  return Number.isFinite(n) ? Math.max(0, n) : fallback;
}

/**
 * Resolves one state id into the stable shape consumed by UI and help pages.
 * `count` is intentionally kept numeric so callers can render their own
 * locale-aware quantity format.
 */
export function describeBattleState(id, count = 1, extra = {}) {
  const definition = BATTLE_STATE_DEFINITIONS[id] || BATTLE_STATE_DEFINITIONS["alert"];
  const n = safeCount(count, 1);
  return {
    id: definition.id,
    side: definition.side,
    label: definition.label,
    short: definition.short,
    detail: definition.detail,
    count: n,
    unit: definition.unit,
    ...extra,
  };
}

/**
 * Converts the mutable battle state into the visible status chips for both
 * sides.  This is also useful to non-React consumers that need a help summary.
 */
export function buildBattleStatusViews({
  player = {},
  npc = {},
  alert = 0,
  maxAlert = 3,
  flags = {},
  fakeDecoyAvailable = false,
} = {}) {
  const playerBuffs = [];
  const npcBuffs = [];
  const push = (list, id, count = 1, extra = {}) => list.push(describeBattleState(id, count, extra));

  if (safeCount(player.shields) > 0) push(playerBuffs, "shield", player.shields);
  if (safeCount(player.wall) > 0) push(playerBuffs, "wall", player.wall);
  if (safeCount(player.reflect) > 0) push(playerBuffs, "reflect", player.reflect);
  if (safeCount(player.holyWater) > 0) push(playerBuffs, "holyWater", player.holyWater);
  if (safeCount(player.veil) > 0) push(playerBuffs, "veil", player.veil);
  if (player.fortress) push(playerBuffs, "fortress", 1);
  if (fakeDecoyAvailable && !flags.fakeDecoyUsed) push(playerBuffs, "decoy", 1);

  const alertValue = Math.min(Math.max(0, safeCount(alert)), Math.max(1, safeCount(maxAlert, 3)));
  if (alertValue > 0 || alertValue === 0) {
    push(npcBuffs, "alert", alertValue, { max: Math.max(1, safeCount(maxAlert, 3)) });
  }
  if (safeCount(npc.wall) > 0) push(npcBuffs, "npcWall", npc.wall);
  if (safeCount(npc.stunned) > 0) push(npcBuffs, "stunned", npc.stunned);
  if (safeCount(npc.pinned) > 0) push(npcBuffs, "pinned", npc.pinned);
  if (npc.charged) push(npcBuffs, "charged", 1);
  if (npc.aimed) push(npcBuffs, "aimed", 1);

  return { player: playerBuffs, npc: npcBuffs };
}

export function battleStateHelpEntries() {
  return Object.values(BATTLE_STATE_DEFINITIONS).map((definition) => ({
    id: definition.id,
    side: definition.side,
    label: definition.label,
    short: definition.short,
    detail: definition.detail,
    unit: definition.unit,
  }));
}
