/* ============================================================================
 * GREED ISLAND · 贪婪之岛冒险地图与四大稀有事件常驻小游戏引擎 (v7.3)
 *
 * Pure shared domain module (zero DOM, zero Node-only APIs) used by:
 *   - Local Browser IndexedDB API (`local-game-api.js`)
 *   - Node SQLite & Cloudflare D1 Server Runtime (`server/shared.mjs`)
 *   - React UI (`IslandMap.jsx`, `RpsTournamentModal.jsx`, `MapMinigameModal.jsx`,
 *               `PlayerLicense.jsx`)
 *   - Storybook verification stories
 *
 * Core Loop:
 *   Every Rare Journey Event (`tier === "rare"`, 4 total) unlocks its own
 *   permanent playable minigame site on the 「地图」 (`#map`) page, tied to:
 *     1) 1 iconic Greed Island location & unique interactive minigame
 *     2) 1 canon Hunter x Hunter card reward (with #083 真实之剑 crafted as a
 *        1-of-1 Map-Exclusive 3-layer Animated Stereo Full-Art that can NEVER
 *        be pulled from any booster pack!)
 *     3) 1 permanent exclusive achievement medal (shown on Map & License!)
 * ============================================================================ */

import { normalizeIslandMapAchievementIds } from "../utils/map-achievements.js";

export type RpsHand = "rock" | "scissors" | "paper";
export type RpsRoundOutcome = "win" | "lose" | "draw";

export type MapMinigameSiteId =
  | "antokiba_rps"
  | "soufrabi_dodgeball"
  | "dorias_casino"
  | "limeiro_quiz";

export type DiscoverableMapSiteId = MapMinigameSiteId | "antokiba_trade" | "nen_arena";
export type IslandMapSiteId = DiscoverableMapSiteId | "masadora_shop";

export interface RpsHandMeta {
  id: RpsHand;
  name: string;
  en: string;
  beats: RpsHand;
  losesTo: RpsHand;
  shout: string;
}

export const RPS_HANDS: Readonly<Record<RpsHand, RpsHandMeta>> = Object.freeze({
  rock: {
    id: "rock",
    name: "石头",
    en: "ROCK",
    beats: "scissors",
    losesTo: "paper",
    shout: "最初是石头！",
  },
  scissors: {
    id: "scissors",
    name: "剪刀",
    en: "SCISSORS",
    beats: "paper",
    losesTo: "rock",
    shout: "锋利剪刀！",
  },
  paper: {
    id: "paper",
    name: "布",
    en: "PAPER",
    beats: "rock",
    losesTo: "scissors",
    shout: "张掌化布！",
  },
});

export const RPS_HAND_LIST: readonly RpsHand[] = Object.freeze(["rock", "scissors", "paper"]);

export const ANTOKIBA_RPS_ACHIEVEMENT_ID = "antokiba_rps_champion";
export const ANTOKIBA_CANON_PRIZE_CARD_ID = "083"; // 真实之剑 (猜拳大会专属保留卡：普通 / 全幅 / 3层立体动画全幅，无法抽包获得!)
export const ANTOKIBA_STEREO_PRIZE_CARD_ID = "083";
export const ANTOKIBA_REPEAT_WIN_COINS = 25;
export const RPS_SCALES_CARD_ID = "011"; // 黄金天秤
export const RPS_SCALES_SEAL_SPELL_ID = "1025"; // 暗幕（最终轮封印黄金天秤）
export const RPS_TOTAL_ROUNDS = 8; // Max (Stage 3 Master) bracket length
export const LIMEIRO_QUIZ_ROUNDS = 10;
export const RULER_QUIZ_SLOT_TARGET = 99;
export const RULER_QUIZ_INVITE_CARD_ID = "110"; // 支配者的邀请（利梅罗问答考场 1 次皇家豁免）
export const RULER_QUIZ_REQUIRED_SLOT_IDS: readonly string[] = Object.freeze(
  Array.from({ length: RULER_QUIZ_SLOT_TARGET }, (_, i) => String(i + 1).padStart(3, "0")),
);
const RULER_QUIZ_REQUIRED_SLOT_SET = new Set<string>(RULER_QUIZ_REQUIRED_SLOT_IDS);
export const ISLAND_MAP_GATE_VERSION = 2;
export const MAP_RETRY_INTERVAL_MS = 10 * 60_000;

export function countNonRulerSlots(ids: Iterable<string> | null | undefined): number {
  if (!ids) return 0;
  const seen = new Set<string>();
  for (const raw of ids) {
    const id = String(raw);
    if (RULER_QUIZ_REQUIRED_SLOT_SET.has(id)) seen.add(id);
  }
  return seen.size;
}

export interface LimeiroAccessFacts {
  ownedCardIds?: Iterable<string> | null;
  catalogUnlocked?: readonly string[] | null;
  catalogAltUnlocked?: readonly string[] | null;
  catalogStereoUnlocked?: readonly string[] | null;
  islandMap?: unknown;
}

export function hasEarnedRulersBlessing(facts: LimeiroAccessFacts = {}): boolean {
  const has000 = (list: Iterable<string> | null | undefined) => {
    if (!list) return false;
    for (const raw of list) if (String(raw) === "000") return true;
    return false;
  };
  if (
    has000(facts.ownedCardIds) ||
    has000(facts.catalogUnlocked) ||
    has000(facts.catalogAltUnlocked) ||
    has000(facts.catalogStereoUnlocked)
  ) {
    return true;
  }
  if (facts.islandMap && typeof facts.islandMap === "object") {
    const raw = facts.islandMap as Record<string, unknown>;
    const achs = Array.isArray(raw.achievements) ? raw.achievements.map(String) : [];
    if (achs.includes("limeiro_quiz_scholar")) return true;
    const rawMg = raw.minigames && typeof raw.minigames === "object"
      ? (raw.minigames as Record<string, unknown>).limeiro_quiz
      : null;
    if (rawMg && typeof rawMg === "object") {
      const rec = rawMg as Record<string, unknown>;
      if (Math.floor(Number(rec.wins) || 0) > 0) return true;
      const am = rec.activeMatch && typeof rec.activeMatch === "object"
        ? (rec.activeMatch as Record<string, unknown>)
        : null;
      if (am?.status === "champion") return true;
    }
  }
  return false;
}

export function countLimeiroSlotProgress(facts: LimeiroAccessFacts = {}): number {
  const merged = new Set<string>();
  if (facts.ownedCardIds) for (const id of facts.ownedCardIds) merged.add(String(id));
  if (facts.catalogUnlocked) for (const id of facts.catalogUnlocked) merged.add(String(id));
  if (facts.catalogAltUnlocked) for (const id of facts.catalogAltUnlocked) merged.add(String(id));
  if (facts.catalogStereoUnlocked) for (const id of facts.catalogStereoUnlocked) merged.add(String(id));
  return countNonRulerSlots(merged);
}

export function qualifiesForLimeiroQuiz(facts: LimeiroAccessFacts = {}): boolean {
  return hasEarnedRulersBlessing(facts) || countLimeiroSlotProgress(facts) >= RULER_QUIZ_SLOT_TARGET;
}

export type MapArenaStage = 1 | 2 | 3;
export type MapArenaRewardVariant = "normal" | "alt" | "stereo";

export interface MapArenaStageSpec {
  stage: MapArenaStage;
  label: string;
  rewardVariant: MapArenaRewardVariant;
  rewardLabel: string;
  totalRounds: number;
  difficultyHint: string;
  unlockUniqueOwned: number;
  unlockLabel: string | null;
}

export interface MapArenaStageView {
  stage: MapArenaStage;
  label: string;
  rewardVariant: MapArenaRewardVariant;
  rewardLabel: string;
  totalRounds: number;
  difficultyHint: string;
  unlocked: boolean;
  cleared: boolean;
  unlockReason: string | null;
  progressValue: number;
  progressTarget: number;
}

export interface MapArenaFactsInput {
  uniqueOwned?: number;
  catalogUnlocked?: readonly string[];
  catalogAltUnlocked?: readonly string[];
  catalogStereoUnlocked?: readonly string[];
}

export const ANTOKIBA_RPS_STAGES: readonly MapArenaStageSpec[] = Object.freeze([
  {
    stage: 1,
    label: "初级赛",
    rewardVariant: "normal",
    rewardLabel: "普通指定卡",
    totalRounds: 5,
    difficultyHint: "初级 · 连胜 5 轮淘汰赛夺冠，解锁「真实之剑」普通卡",
    unlockUniqueOwned: 0,
    unlockLabel: null,
  },
  {
    stage: 2,
    label: "进阶赛",
    rewardVariant: "alt",
    rewardLabel: "全幅异画",
    totalRounds: 7,
    difficultyHint: "进阶 · 连胜 7 轮心理淘汰赛夺冠，解锁「真实之剑」全幅异画",
    unlockUniqueOwned: 36,
    unlockLabel: "收录 36 种非咒语卡",
  },
  {
    stage: 3,
    label: "宗师赛",
    rewardVariant: "stereo",
    rewardLabel: "立体全幅",
    totalRounds: 8,
    difficultyHint: "宗师 · 八轮巅峰淘汰赛决战拳王刚铁，解锁「真实之剑」立体全幅",
    unlockUniqueOwned: 58,
    unlockLabel: "收录 58 种非咒语卡",
  },
]);

export const SOUFRABI_DODGEBALL_STAGES: readonly MapArenaStageSpec[] = Object.freeze([
  {
    stage: 1,
    label: "初级赛",
    rewardVariant: "normal",
    rewardLabel: "普通指定卡",
    totalRounds: 3,
    difficultyHint: "初级 · 3 波海风试炼（3 格护盾），通关解锁「一坪的海岸线」普通卡",
    unlockUniqueOwned: 0,
    unlockLabel: null,
  },
  {
    stage: 2,
    label: "进阶赛",
    rewardVariant: "alt",
    rewardLabel: "全幅异画",
    totalRounds: 4,
    difficultyHint: "进阶 · 4 波双翼恶魔折返战（3 格护盾），通关解锁「一坪的海岸线」全幅异画",
    unlockUniqueOwned: 58,
    unlockLabel: "收录 58 种非咒语卡",
  },
  {
    stage: 3,
    label: "宗师赛",
    rewardVariant: "stereo",
    rewardLabel: "立体全幅",
    totalRounds: 5,
    difficultyHint: "宗师 · 5 波磊札全力绝杀（仅 2 格护盾 + 三叉裂空球），解锁立体全幅",
    unlockUniqueOwned: 76,
    unlockLabel: "收录 76 种非咒语卡",
  },
]);

export function getMapArenaStageSpecs(siteId: string): readonly MapArenaStageSpec[] | null {
  if (siteId === "antokiba_rps") return ANTOKIBA_RPS_STAGES;
  if (siteId === "soufrabi_dodgeball") return SOUFRABI_DODGEBALL_STAGES;
  return null;
}

export function getMapArenaStageSpec(siteId: string, stage: unknown): MapArenaStageSpec | null {
  const specs = getMapArenaStageSpecs(siteId);
  if (!specs) return null;
  const n = Math.floor(Number(stage));
  const clamped: MapArenaStage = n >= 3 ? 3 : n === 2 ? 2 : 1;
  return specs[clamped - 1];
}

// A repeat win pays 25 coins. None of the shortcuts should fund its own next attempt.
const MAP_RETRY_RULES = {
  antokiba_rps: { cost: 50, label: "贿赂擂台裁判" },
  soufrabi_dodgeball: { cost: 60, label: "请球场管理员加班" },
  dorias_casino: { cost: 80, label: "给荷官塞小费" },
  limeiro_quiz: { cost: 60, label: "请考官喝茶" },
} as const satisfies Record<MapMinigameSiteId, { cost: number; label: string }>;

/* ---------- Rare Event <-> Map Site 1:1 Registry ---------- */

export const RARE_EVENT_TO_MAP_SITE: Readonly<Record<string, DiscoverableMapSiteId>> = Object.freeze({
  antokiba_rps_invite: "antokiba_rps",
  soufrabi_lighthouse_dodgeball: "soufrabi_dodgeball",
  dorias_triple_dice: "dorias_casino",
  antokiba_trade_invite: "antokiba_trade",
  story_bisky_trial: "nen_arena",
});

export const MAP_MINIGAME_SITE_IDS: readonly MapMinigameSiteId[] = Object.freeze([
  "antokiba_rps",
  "soufrabi_dodgeball",
  "dorias_casino",
  "limeiro_quiz",
]);

/* ---------- 4 Playable Minigame Landmarks + 2 City Portals ---------- */

export interface IslandMapSiteSpec {
  id: IslandMapSiteId;
  name: string;
  region: string;
  subtitle: string;
  description: string;
  artCardId: string;
  /** Optional site-specific illustration path, resolved by the map UI. */
  artAsset?: string;
  xPct: number;
  yPct: number;
  status: "minigame" | "portal";
  minigameKind: "rps" | "dodgeball" | "risk_dice" | "quiz" | null;
  unlockEventId: string | null;
  unlockEventTitle: string | null;
  achievementId: string | null;
  achievementLabel: string | null;
  rewardCardId: string | null;
  rewardStereo: boolean;
  rewardMapExclusive: boolean;
  rewardSummary: string;
  badgeLabel: string;
  actionLabel: string;
  accent: "sun" | "sky" | "coral" | "leaf" | "pink" | "violet";
  canonNote: string;
}

export const ISLAND_MAP_SITES: readonly IslandMapSiteSpec[] = Object.freeze([
  {
    id: "antokiba_rps",
    name: "安多奇拔",
    region: "悬赏都市",
    subtitle: "每日猜拳大会 · 三阶淘汰赛（5 / 7 / 8 轮）",
    description: "悬赏都市中心广场每日开锣的绯红擂台！初级 5 轮、进阶 7 轮、宗师 8 轮三档制霸，步步解锁赛场专属保留秘宝。",
    artCardId: "011",
    xPct: 48,
    yPct: 50,
    status: "minigame",
    minigameKind: "rps",
    unlockEventId: "antokiba_rps_invite",
    unlockEventTitle: "悬赏都市的猜拳大会告示",
    achievementId: "antokiba_rps_champion",
    achievementLabel: "安多奇拔猜拳王",
    rewardCardId: "083",
    rewardStereo: true,
    rewardMapExclusive: true,
    rewardSummary: "安多奇拔冠军秘宝（通关后揭晓）",
    badgeLabel: "每日猜拳",
    actionLabel: "登台参加每日猜拳",
    accent: "sun",
    canonNote: "安多奇拔广场常年聚集各路好手，据说每一届猜拳擂台的优胜者都会带走一件令猎人们趋之若鹜的秘宝。",
  },
  {
    id: "soufrabi_dodgeball",
    name: "寿富拉比",
    region: "港口都市",
    subtitle: "磊札躲避球场 · 三阶动作反杀（3 / 4 / 5 波）",
    description: "海风咸涩的海岸灯塔球场！走位瞬步闪避磊札与恶魔轰出的念力魔球，迎击金色机会球接杀反轰；含初级 3 波、进阶 4 波、宗师 5 波三阶挑战！",
    artCardId: "1039",
    xPct: 80,
    yPct: 38,
    status: "minigame",
    minigameKind: "dodgeball",
    unlockEventId: "soufrabi_lighthouse_dodgeball",
    unlockEventTitle: "寿富拉比灯塔的海岸之约",
    achievementId: "soufrabi_dodgeball_king",
    achievementLabel: "海岸接杀王",
    rewardCardId: "002",
    rewardStereo: true,
    rewardMapExclusive: true,
    rewardSummary: "寿富拉比海岸秘宝（通关后揭晓）",
    badgeLabel: "动作躲避球",
    actionLabel: "踏入球场躲球反杀",
    accent: "leaf",
    canonNote: "磊札与十四名恶魔镇守的港城试炼，唯有在海风与重球之间挺过接杀反轰的挑战者，才能赢得他的认可。",
  },
  {
    id: "dorias_casino",
    name: "多利亚斯",
    region: "悬赏赌坊",
    subtitle: "命运风险骰台 · 三连押注试胆",
    description: "二十面体风险骰子在紫红赌桌上泛着寒光。每轮可在护符稳掷、顺势加注或高危倍注间权衡，连过三掷清台夺魁；若已拥有「025 风险骰子」还能触发真骰共鸣增经验。",
    artCardId: "025",
    xPct: 72,
    yPct: 78,
    status: "minigame",
    minigameKind: "risk_dice",
    unlockEventId: "dorias_triple_dice",
    unlockEventTitle: "多利亚斯暗室 · 命运骰台",
    achievementId: "dorias_lucky_roller",
    achievementLabel: "十九面天选者",
    rewardCardId: "025",
    rewardStereo: true,
    rewardMapExclusive: true,
    rewardSummary: "多利亚斯暗室头彩（通关后揭晓）",
    badgeLabel: "骰子小游戏",
    actionLabel: "落座挑战三连风险骰",
    accent: "coral",
    canonNote: "十九面大吉换取惊人奇运、一面大凶倾覆一切，是多利亚斯暗室里最扣人心弦的经典赌局。",
  },
  {
    id: "limeiro_quiz",
    name: "利梅罗城堡",
    region: "云海首都",
    subtitle: "支配者问答大会 · 十题满分终极考核",
    description: "集齐除 000 号外全部 99 张指定口袋卡后自动降临的终极盛典！从 Book! 秘宝、孵蛋培育、地图试炼到岛屿规则，连续十题满分全对即可受颁终极限定卡；答错即淘汰，休整 10 分钟或请考官喝茶可再次应考。",
    artCardId: "110",
    xPct: 50,
    yPct: 16,
    status: "minigame",
    minigameKind: "quiz",
    unlockEventId: "ruler_summon_99",
    unlockEventTitle: "指定口袋 99/100 自动召请",
    achievementId: "limeiro_quiz_scholar",
    achievementLabel: "利梅罗博学者",
    rewardCardId: "000",
    rewardStereo: true,
    rewardMapExclusive: true,
    rewardSummary: "利梅罗城堡终极礼遇（满分通关后揭晓）",
    badgeLabel: "支配者问答",
    actionLabel: "登殿参加支配者问答",
    accent: "pink",
    canonNote: "当猎人集齐除 000 号之外的全部 99 张指定口袋卡，云海之上的白石殿堂便会发出全岛召请——唯有十问满分的优胜者，方能受颁支配者的祝福。",
  },
  {
    id: "nen_arena",
    name: "岩石荒地战斗场",
    region: "岩石荒地",
    subtitle: "比斯吉的试炼 · 自由对练",
    description: "比斯吉在石柱间圈出一块空地。来这里温习三课，或找旅途中结识的对手切磋。",
    artCardId: "085",
    artAsset: "/art/intro/bisky.webp",
    xPct: 46,
    yPct: 81,
    status: "portal",
    minigameKind: null,
    unlockEventId: "story_bisky_trial",
    unlockEventTitle: "比斯吉的试炼",
    achievementId: null,
    achievementLabel: null,
    rewardCardId: null,
    rewardStereo: false,
    rewardMapExclusive: false,
    rewardSummary: "初次通过每一课，解锁修行装备与卡页",
    badgeLabel: "战斗场",
    actionLabel: "进入战斗场",
    accent: "sky",
    canonNote: "「原石要一点点打磨。今天没空？下回来，我还在这里。」",
  },
  {
    id: "masadora_shop",
    name: "玛莎多拉",
    region: "魔法都市",
    subtitle: "魔法商店与卡包工坊",
    description: "岛上唯一能自由采购咒语卡与各类卡包的魔法之都。随时可从地图快速传回商店拆包并推进旅途进度，解锁更多稀有事件。",
    artCardId: "1005",
    xPct: 22,
    yPct: 68,
    status: "portal",
    minigameKind: null,
    unlockEventId: "antokiba_trade_invite",
    unlockEventTitle: "安多奇拔的交换店",
    achievementId: null,
    achievementLabel: null,
    rewardCardId: null,
    rewardStereo: false,
    rewardMapExclusive: false,
    rewardSummary: "快速传送至魔法商店与 Book! 工作台",
    badgeLabel: "城市传送",
    actionLabel: "回到魔法商店",
    accent: "sky",
    canonNote: "小杰与奇犽在此采购咒语卡，并跟随比丝姬修习念能力进阶。",
  },
  {
    id: "antokiba_trade",
    name: "安多奇拔交换店",
    region: "悬赏都市",
    subtitle: "每日单卡 · 道具商店",
    description: "店主每天摆出三张单卡，优先挑你缺的。还能在这里获得「天堂制造」和十连抽卡包解锁券。",
    artCardId: "017",
    artAsset: "/art/icons/trade.webp",
    xPct: 28,
    yPct: 36,
    status: "portal",
    minigameKind: null,
    unlockEventId: "antokiba_trade_invite",
    unlockEventTitle: "安多奇拔的交换店",
    achievementId: null,
    achievementLabel: null,
    rewardCardId: null,
    rewardStereo: false,
    rewardMapExclusive: false,
    rewardSummary: "每日 3 张单卡与常驻道具",
    badgeLabel: "交换店",
    actionLabel: "进入安多奇拔交换店",
    accent: "violet",
    canonNote: "去玛莎多拉的路怎么走？以前也有两个少年在这里问过。",
  },
]);

export interface IslandMapAchievementSpec {
  id: string;
  glyphKind: "janken" | "dodgeball" | "dice" | "quiz";
  label: string;
  detail: string;
  siteId: MapMinigameSiteId;
  rewardCardId: string;
  rewardStereo: boolean;
  rewardMapExclusive: boolean;
}

export const ISLAND_MAP_ACHIEVEMENTS: readonly IslandMapAchievementSpec[] = Object.freeze([
  {
    id: "antokiba_rps_champion",
    glyphKind: "janken",
    label: "安多奇拔猜拳王",
    detail: "在安多奇拔每日猜拳大会夺得擂台冠军",
    siteId: "antokiba_rps",
    rewardCardId: "083",
    rewardStereo: true,
    rewardMapExclusive: true,
  },
  {
    id: "soufrabi_dodgeball_king",
    glyphKind: "dodgeball",
    label: "海岸接杀王",
    detail: "在寿富拉比灯塔球场接杀反轰击败磊札",
    siteId: "soufrabi_dodgeball",
    rewardCardId: "002",
    rewardStereo: true,
    rewardMapExclusive: true,
  },
  {
    id: "dorias_lucky_roller",
    glyphKind: "dice",
    label: "十九面天选者",
    detail: "在多利亚斯风险骰台连掷三轮大吉清台通关",
    siteId: "dorias_casino",
    rewardCardId: "025",
    rewardStereo: true,
    rewardMapExclusive: true,
  },
  {
    id: "limeiro_quiz_scholar",
    glyphKind: "quiz",
    label: "利梅罗博学者",
    detail: "集齐 99 张指定卡后，在利梅罗城堡支配者问答大会十题满分折桂",
    siteId: "limeiro_quiz",
    rewardCardId: "000",
    rewardStereo: true,
    rewardMapExclusive: true,
  },
]);

/* ---------- 1. Antokiba Daily RPS Opponents (8-Round Bracket) ---------- */

export interface RpsOpponentSpec {
  id: string;
  round: number;
  stageLabel: string;
  name: string;
  title: string;
  avatarCardId: string;
  openingLine: string;
  drawLine: string;
  winAgainstPlayerLine: string;
  loseToPlayerLine: string;
  tacticalTell: string;
  insightNote: string;
}

export const RPS_OPPONENTS: readonly RpsOpponentSpec[] = Object.freeze([
  {
    id: "bart_rookie",
    round: 1,
    stageLabel: "预赛",
    name: "巴特",
    title: "热拳新人",
    avatarCardId: "088",
    openingLine: "管他什么花招，每日首轮就得砸出一记硬邦邦的重拳！接招！",
    drawLine: "撞招了？好家伙，我这拳头还没收回去呢，再来！",
    winAgainstPlayerLine: "哈哈！果然硬碰硬最痛快！调整呼吸随时再战！",
    loseToPlayerLine: "呜哇，拳头被完全包住了……好眼力，下一轮加油！",
    tacticalTell: "他紧攥右拳蓄力，手指几乎没怎么松开。",
    insightNote: "黄金天秤微微倾斜：对方掌心强化系气场汇聚，极偏爱出「石头」。",
  },
  {
    id: "lina_blade",
    round: 2,
    stageLabel: "初赛",
    name: "莉娜",
    title: "轻步剑客",
    avatarCardId: "094",
    openingLine: "热身结束了吧？我的双指就像剑锋，专剪慢半拍的迟疑。",
    drawLine: "居然被挡下了……那我再快一拍！",
    winAgainstPlayerLine: "破绽就在松懈的那一刹那，下次看紧我的手指哦。",
    loseToPlayerLine: "被硬拳砸散了剑势……挺利落嘛，你晋级了！",
    tacticalTell: "她的食指与中指正轻敲剑柄，其余三指紧收。",
    insightNote: "黄金天秤微微倾斜：她习惯顺势亮出锋利的「剪刀」。",
  },
  {
    id: "blu_wanderer",
    round: 3,
    stageLabel: "64强",
    name: "布鲁",
    title: "游风旅人",
    avatarCardId: "054",
    openingLine: "一路靠拳头硬闯可走不远，借风张掌才是最从容的架势。",
    drawLine: "风向刚好撞在一起，有意思，再过一招！",
    winAgainstPlayerLine: "柔和的掌风最克刚猛重拳，调整心态再来吧。",
    loseToPlayerLine: "哎呀，顺风掌竟被一剪破开……佩服佩服！",
    tacticalTell: "他手腕松弛舒展，五指像迎风展翅般微微张开。",
    insightNote: "黄金天秤微微倾斜：对方掌面气场铺开，大概率舒掌出「布」。",
  },
  {
    id: "nick_analyst",
    round: 4,
    stageLabel: "32强",
    name: "尼克",
    title: "情报屋眼镜猎人",
    avatarCardId: "090",
    openingLine: "我刚在台下记下了你上一轮的胜手。按惯性，克制那一招的解法已经就位。",
    drawLine: "居然与我的推演完全重合……重新计算一拍！",
    winAgainstPlayerLine: "情报胜过蛮力，你的节奏已经被写进笔记本了。",
    loseToPlayerLine: "失算了……你居然提前反读了我的克制！",
    tacticalTell: "他推了推眼镜，目光停在你上一轮获胜的手势记录上。",
    insightNote: "黄金天秤微微倾斜：他倾向出能克制你上一轮胜手的招式。",
  },
  {
    id: "chika_mimic",
    round: 5,
    stageLabel: "16强",
    name: "奇卡",
    title: "镜像模仿怪才",
    avatarCardId: "035",
    openingLine: "刚才那招挺帅的嘛！我就喜欢照抄对手上一轮的招牌动作！",
    drawLine: "哈哈哈，连动作都一模一样！真好玩，再来一次！",
    winAgainstPlayerLine: "模仿成真啦！不过别气馁，下次别让我猜中哦！",
    loseToPlayerLine: "呜——照抄反而正中你的下怀，算你厉害！",
    tacticalTell: "他正学着你上一轮获胜时的手型在身侧比划。",
    insightNote: "黄金天秤微微倾斜：他大概率会直接模仿你上一轮获胜的手势。",
  },
  {
    id: "leo_brawler",
    round: 6,
    stageLabel: "8强",
    name: "雷欧",
    title: "重甲格斗家",
    avatarCardId: "085",
    openingLine: "能打进八强的都不简单。我第一拍习惯重拳开路，可别以为我不会变招！",
    drawLine: "接住第一拍了？好！这一回我张掌压垮你！",
    winAgainstPlayerLine: "重甲的压迫感可不是闹着玩的，重整架势再来！",
    loseToPlayerLine: "痛快！节奏完全被你看穿，半决赛别手软！",
    tacticalTell: "首拍右臂绷紧蓄拳，可一旦打平，他的指节便会悄然松开。",
    insightNote: "黄金天秤微微倾斜：首拍偏爱重锤「石头」，平局后会骤然变招出「布」。",
  },
  {
    id: "shade_psychic",
    round: 7,
    stageLabel: "半决赛",
    name: "黑影",
    title: "暗巷心理师",
    avatarCardId: "021",
    openingLine: "高手到了半决赛绝不会重复上一轮的招式……我就专门埋伏你『换招』的那一步。",
    drawLine: "连心理博弈都能咬平，你果然有站上决赛台的资格！",
    winAgainstPlayerLine: "想太多反而落入圈套了，这就是暗巷心理战。",
    loseToPlayerLine: "居然敢反其道沿用旧招……好胆识，决赛台归你了！",
    tacticalTell: "他笃定你会换招，刻意放空会被你上一轮招式直接克制的破绽。",
    insightNote: "黄金天秤微微倾斜：他偏爱出「会被你上一轮胜手克制」的招——沿用旧招反而奇效。",
  },
  {
    id: "gantetsu_champ",
    round: 8,
    stageLabel: "决赛",
    name: "刚铁",
    title: "安多奇拔卫冕拳王",
    avatarCardId: "083",
    openingLine: "安多奇拔有句老话叫「最初是石头」……可站上每日决赛台，真正的高手常在最后半拍张开五指。",
    drawLine: "漂亮！接得住我第一拍的人可不多——下一手我要收指变刃了！",
    winAgainstPlayerLine: "只差一步就能捧起今日冠军奖杯！调整呼吸，随时再来挑战！",
    loseToPlayerLine: "好一记果断的变招！今日安多奇拔猜拳大会的冠军——属于你了！",
    tacticalTell: "嘴上说着「最初是石头」，可他的手腕轻放，随时准备变化手势。",
    insightNote: "黄金天秤微微倾斜：首拍倾向张掌出「布」，若打平则会收指换「剪刀」。",
  },
]);

/* ---------- 2. Soufrabi Dodgeball Pitches (3 Rounds) ---------- */

export interface DodgeballRoundSpec {
  round: number;
  stageLabel: string;
  pitchName: string;
  narration: string;
  tacticalTell: string;
  insightNote: string;
  correctAction: "brace" | "cut" | "team_absorb";
  winLine: string;
  loseLine: string;
}

export const DODGEBALL_ACTIONS = Object.freeze([
  { id: "brace" as const, name: "缠坚硬接", subtitle: "正面顶住高速直线轰击" },
  { id: "cut" as const, name: "切线闪反", subtitle: "斜步截断刁钻弧线变向" },
  { id: "team_absorb" as const, name: "背脊联手卸力", subtitle: "合众人之力化解绝杀重球" },
]);

export const DODGEBALL_ROUNDS: readonly DodgeballRoundSpec[] = Object.freeze([
  {
    round: 1,
    stageLabel: "第一球",
    pitchName: "炮弹直球",
    narration: "磊札右脚深踏灯塔沙地，双臂后拉，排球裹着刺目白光笔直轰来——毫无旋转，纯粹以恐怖球速碾压正面！",
    tacticalTell: "球路笔直如箭、没有偏转迹象，最怕正面蓄力硬抗的守备架势。",
    insightNote: "放出系纯粹直线弹道——凝聚「坚」正面硬接即可稳稳抱住！",
    correctAction: "brace",
    winLine: "双掌虎口震麻，你竟真的将这记直球牢牢摁在怀里！磊札挑眉一笑：「热身结束。」",
    loseLine: "试图闪避或卸力慢了半拍，笔直球劲擦肩破网出界！磊札扬声道：「再来一局！」",
  },
  {
    round: 2,
    stageLabel: "第二球",
    pitchName: "恶魔折返曲球",
    narration: "磊札冷笑一声，手腕骤然横甩，排球划出诡异弧线直奔边线，四号白衣念兽已在半空举手准备二次变向！",
    tacticalTell: "球身高速侧旋，死守原地会被变向击中背后，必须抢先一步斜向切线截球。",
    insightNote: "念兽即将二次折射球路——提前斜步「切线闪反」就能把球拦截在变向之前！",
    correctAction: "cut",
    winLine: "你在念兽抬手前抢先斜切一步，一掌拍回刁钻曲球！海岸边响起一片喝彩！",
    loseLine: "排球经由白衣念兽半空一拍骤然折返，打了你一个措手不及！",
  },
  {
    round: 3,
    stageLabel: "第三波",
    pitchName: "合体双球扣杀",
    narration: "磊札高高跃起轰出分叉双球，左右封锁整片后场，唯有找准缝隙闪避并反击金色机会球！",
    tacticalTell: "双球同时封线，沉稳寻找安全空档并紧盯金色反击球。",
    insightNote: "迎击发光的金色机会球即可接杀反轰！",
    correctAction: "team_absorb",
    winLine: "你稳稳吃下排山倒海的球劲，反手一记暴扣击穿防守！磊札挑眉大笑！",
    loseLine: "被狂暴球劲震退场外，磊札抱臂道：「记住节奏与走位，随时再来！」",
  },
  {
    round: 4,
    stageLabel: "第四波",
    pitchName: "双翼交叉绝杀",
    narration: "四号与六号白衣恶魔同时展开双翼，在左右边线织出连续折返交叉火力网！",
    tacticalTell: "留意双翼恶魔的接力闪光，利用瞬步穿越交叉球道！",
    insightNote: "擦弹蓄势能更快逼出金色反击机会球。",
    correctAction: "cut",
    winLine: "行云流水的瞬步穿过交叉火力，一记金色反扣重创恶魔防线！",
    loseLine: "双翼交叉折射死角刁钻，稍微慢了一拍被击破护盾！",
  },
  {
    round: 5,
    stageLabel: "终极波",
    pitchName: "十四恶魔合体扣杀",
    narration: "所有恶魔化作狂暴念气回流磊札掌心！三叉裂空球与合体暴扣排山倒海轰向底线！",
    tacticalTell: "全神贯注穿梭于三叉裂空球缝隙之间，抓住金色机会球一击定胜负！",
    insightNote: "在最后关头稳住走位，金色反杀球就是终结一击！",
    correctAction: "team_absorb",
    winLine: "全力接杀化作金虹直贯全场！磊札畅快大笑：「这片海岸归你了！」",
    loseLine: "合体扣杀势不可挡，重整架势后再来挑战宗师巅峰吧！",
  },
]);

/* ---------- 3. Limeiro Castle Quiz Question Bank (32 In-Game Mechanics & Greed Island Questions) ---------- */

export interface LimeiroQuizQuestion {
  id: string;
  question: string;
  /** Optional card IDs explicitly referenced in the prompt (shown visually to reinforce memory; never spoiler answers). */
  cardIds?: readonly string[];
  options: readonly [{ id: "a"; text: string }, { id: "b"; text: string }, { id: "c"; text: string }];
  answerId: "a" | "b" | "c";
  explanation: string;
}

export const LIMEIRO_QUIZ_BANK: readonly LimeiroQuizQuestion[] = Object.freeze([
  // --- A. 孵蛋、工作台与秘宝数值 ---
  {
    id: "q_master_egg_steps",
    question: "Book! 中培育「大师之蛋」（№ 037–045），需手动温养满几格破壳？",
    cardIds: ["037"],
    options: [
      { id: "a", text: "8 格" },
      { id: "b", text: "10 格" },
      { id: "c", text: "12 格" },
    ],
    answerId: "c",
    explanation: "大师之蛋基础每 3 分钟温养 1 次，满 12 格破壳觉醒。",
  },
  {
    id: "q_pregnancy_stone_cycle",
    question: "「№ 007 怀孕之石」出战后，基础每隔多久诞下 1 张 A/S 级稀有卡？",
    cardIds: ["007"],
    options: [
      { id: "a", text: "每 6 小时" },
      { id: "b", text: "每 12 小时" },
      { id: "c", text: "每 24 小时" },
    ],
    answerId: "b",
    explanation: "「№ 007 怀孕之石」基础孕育周期为 12 小时。",
  },
  {
    id: "q_starter_toraemon",
    question: "「№ 022 脱拉A梦」在无外部加成时，基础最多存几份金币？",
    cardIds: ["022"],
    options: [
      { id: "a", text: "最多 3 份" },
      { id: "b", text: "最多 4 份" },
      { id: "c", text: "最多 5 份" },
    ],
    answerId: "a",
    explanation: "脱拉A梦基础上限为 3 份，可用「099 佣人熊猫」等进一步扩容。",
  },
  {
    id: "q_maid_panda_cap",
    question: "「№ 099 佣人熊猫」出战后，会将定时产出秘宝的存量上限提高几份？",
    cardIds: ["099"],
    options: [
      { id: "a", text: "上限 +1" },
      { id: "b", text: "上限 +2" },
      { id: "c", text: "上限 +3" },
    ],
    answerId: "b",
    explanation: "佣人熊猫提供储存上限 +2，并可一键代领产金、温养奇蛋。",
  },
  {
    id: "q_hot_spring_burst",
    question: "「№ 004 美肌温泉」满热开汤后，全幅异画率提升窗口持续多久？",
    cardIds: ["004"],
    options: [
      { id: "a", text: "3 分钟" },
      { id: "b", text: "5 分钟" },
      { id: "c", text: "10 分钟" },
    ],
    answerId: "c",
    explanation: "美肌温泉开汤后开启 10 分钟全幅异画爆发窗口，适合集中拆包。",
  },
  {
    id: "q_recycle_room",
    question: "「033 荷尔蒙饼干」「068 精力增强药」用空后，Book! 中可靠哪张卡修复次数？",
    cardIds: ["033", "068"],
    options: [
      { id: "a", text: "№ 008 不可思议之池" },
      { id: "b", text: "№ 036 回收屋" },
      { id: "c", text: "№ 005 神隐之洞" },
    ],
    answerId: "b",
    explanation: "用空的消耗品会保留空瓶，放入「№ 036 回收屋」即可缓慢修复。",
  },
  {
    id: "q_if_tv",
    question: "「№ 024 如果电视」出战后，每次岛屿旅途会提供哪项能力？",
    cardIds: ["024"],
    options: [
      { id: "a", text: "预告未来 3 轮事件，但不可更改" },
      { id: "b", text: "将负面波折自动替换为猎人对决" },
      { id: "c", text: "预告本轮频道，每轮免费换台 1 次" },
    ],
    answerId: "c",
    explanation: "如果电视会提前预告频道（福缘/波折/相遇），并允许免费换台 1 次。",
  },
  {
    id: "q_chameleon_cat",
    question: "Book! 中，「№ 035 变色龙猫」的拟态可复制哪类伙伴？",
    cardIds: ["035"],
    options: [
      { id: "a", text: "另一张出战被动/光环卡（不含主动卡）" },
      { id: "b", text: "另一张工作台产金主动卡" },
      { id: "c", text: "背包中任意未出战的 SS 级卡" },
    ],
    answerId: "a",
    explanation: "变色龙猫可复制 Book! 中另一张出战被动/光环卡，不复制工作台主动卡。",
  },
  {
    id: "q_levitation_stone",
    question: "「№ 080 浮游石」在哪个时段可让右侧 2 张出战卡免占页数（夜间为 1 张）？",
    cardIds: ["080"],
    options: [
      { id: "a", text: "夜间时段（19:00–06:59）" },
      { id: "b", text: "白天日间（07:00–18:59）" },
      { id: "c", text: "刚拆完卡包的 10 分钟内" },
    ],
    answerId: "b",
    explanation: "浮游石白天（07:00–18:59）托起右侧 2 张卡，入夜回落为 1 张。",
  },
  {
    id: "q_photo_studio",
    question: "想在工作台按比例复刻近期单次高光金币收益，应依靠哪张卡？",
    options: [
      { id: "a", text: "№ 089 税务长的护手" },
      { id: "b", text: "№ 055 复仇商店" },
      { id: "c", text: "№ 056 回忆照相馆" },
    ],
    answerId: "c",
    explanation: "「№ 056 回忆照相馆」会定格近期单次高光金币收益，就绪后可按比例复刻。",
  },
  {
    id: "q_wandering_ruby",
    question: "想让「№ 076 流浪的红宝石」在旅途中持续攒赏金，应该怎么操作？",
    cardIds: ["076"],
    options: [
      { id: "a", text: "每次旅途前为它挪动出战位置" },
      { id: "b", text: "固定放在第 1 格永不移动" },
      { id: "c", text: "移出 Book! 放在收藏册等待" },
    ],
    answerId: "a",
    explanation: "流浪的红宝石喜爱迁徙：挪位跑旅途赚得更多，连停原位后会停产。",
  },
  {
    id: "q_sever_shears",
    question: "激活「№ 014 断缘之剪」后，可对哪类卡牌执行「剪卡」暂移出卡池？",
    cardIds: ["014"],
    options: [
      { id: "a", text: "任意已收录卡，含地图限定卡" },
      { id: "b", text: "常规卡（不含限定保留卡与 GM 卡）" },
      { id: "c", text: "仅限 H 级与 G 级道具卡" },
    ],
    answerId: "b",
    explanation: "断缘之剪只能剪除常规卡，限定保留卡不在常规卡池中，无法剪除。",
  },
  {
    id: "q_luck_passbook",
    question: "「№ 013 幸运存折」开启奇运积蓄后，满多少点触发「大吉降临」保底？",
    cardIds: ["013"],
    options: [
      { id: "a", text: "50 点" },
      { id: "b", text: "80 点" },
      { id: "c", text: "100 点" },
    ],
    answerId: "c",
    explanation: "奇运满 100 点触发「大吉降临」，下次拆包必现高阶卡或全幅异画。",
  },
  {
    id: "q_book_overcapacity",
    question: "当 Book! 放入的卡牌超出当前页数上限时，多出的末尾卡会怎样？",
    options: [
      { id: "a", text: "超页休眠暂不生效，腾出页数即恢复" },
      { id: "b", text: "全部出战卡效果减半" },
      { id: "c", text: "自动退回背包并清空等级" },
    ],
    answerId: "a",
    explanation: "超出页数的末尾卡仅进入休眠，不会丢失或降级。",
  },
  {
    id: "q_lost_parcel",
    question: "签收「№ 060 失物速递」包裹时，可在哪三类失物中三选一？",
    cardIds: ["060"],
    options: [
      { id: "a", text: "基础包券、奇运包券、稀有包券" },
      { id: "b", text: "遗失卡包裹、咒语卷轴、旅人钱袋" },
      { id: "c", text: "指定卡碎片、副词条水晶、奇运点" },
    ],
    answerId: "b",
    explanation: "失物速递可在找回遗失卡、拾回咒语卷轴与拆取金币钱袋间三选一。",
  },
  {
    id: "q_capricious_genie",
    question: "向「№ 015 任性魔神」许愿时，提供哪三大心愿方向三选一？",
    cardIds: ["015"],
    options: [
      { id: "a", text: "升级副词条、重置冷却、免费扩页" },
      { id: "b", text: "全幅异画、咒语礼袋、旅途满格" },
      { id: "c", text: "稀有卡包、指定卡牌、财富金币" },
    ],
    answerId: "c",
    explanation: "任性魔神可在稀有包券、缺失指定卡与含加成的财富金币间三选一。",
  },

  // --- B. 隐藏彩蛋与蜕变机制 ---
  {
    id: "q_angel_voucher_count",
    question: "需凑齐几张「№ 102 兑换券」，才能引来或晋升「№ 017 大天使的气息」？",
    cardIds: ["102", "017"],
    options: [
      { id: "a", text: "3 张" },
      { id: "b", text: "4 张" },
      { id: "c", text: "5 张" },
    ],
    answerId: "a",
    explanation: "每凑齐 3 张「102 兑换券」即可依次召唤大天使原卡、晋升全幅与立体全幅。",
  },
  {
    id: "q_model_king_fuel",
    question: "在 Book! 中发动「№ 091 模型王」隐藏飙车（旅途 +200），需消耗哪张燃料卡？",
    cardIds: ["091"],
    options: [
      { id: "a", text: "№ 21449 石头" },
      { id: "b", text: "№ 14170 汽油" },
      { id: "c", text: "№ 585 泡泡马" },
    ],
    answerId: "b",
    explanation: "为「091 模型王」注入「№ 14170 汽油」即可触发飙车彩蛋，瞬间推进 +200 旅途。",
  },
  {
    id: "q_blank_map_transform",
    question: "持有「№ 100 空白岛屿地图」，需完成几次旅途才能蜕变为「№ 101 详细岛屿地图」？",
    cardIds: ["100", "101"],
    options: [
      { id: "a", text: "4 次旅途" },
      { id: "b", text: "6 次旅途" },
      { id: "c", text: "8 次旅途" },
    ],
    answerId: "c",
    explanation: "携带空白岛屿地图走完 8 次旅途，即可自动蜕变为详细岛屿地图。",
  },
  {
    id: "q_detailed_map_effect",
    question: "「№ 101 详细岛屿地图」放入 Book! 出战后，旅途满格门槛降低多少？",
    cardIds: ["101"],
    options: [
      { id: "a", text: "降低 20%" },
      { id: "b", text: "降低 30%" },
      { id: "c", text: "降低 40%" },
    ],
    answerId: "a",
    explanation: "「№ 101 详细岛屿地图」可将岛屿旅途满格门槛永久降低 20%。",
  },
  {
    id: "q_sick_villager_cure",
    question: "持有「№ 163 生病的村民」时，Book! 出战哪张卡跑旅途能将其治愈为「№ 263 健康的村民」？",
    cardIds: ["163", "263"],
    options: [
      { id: "a", text: "№ 065 魔女的回春药 或 № 004 美肌温泉" },
      { id: "b", text: "№ 033 荷尔蒙饼干 或 № 003 涌水之壶" },
      { id: "c", text: "№ 084 圣骑士的首饰 或 № 017 大天使的气息" },
    ],
    answerId: "c",
    explanation: "出战「084 圣骑士的首饰」或「017 大天使的气息」同行旅途，即可治愈生病的村民。",
  },
  {
    id: "q_ruler_invite_perk",
    question: "「№ 110 支配者的邀请」除赋予 1 次皇家豁免外，在商店提供多少永久折扣？",
    cardIds: ["110"],
    options: [
      { id: "a", text: "额外 92 折（降 8%）" },
      { id: "b", text: "额外 88 折（降 12%）" },
      { id: "c", text: "额外 80 折（降 20%）" },
    ],
    answerId: "b",
    explanation: "支配者的邀请提供全店额外 88 折，并在利梅罗考场赋予 1 次答错豁免换题。",
  },

  // --- C. 商店、地图地标与猎人对决 ---
  {
    id: "q_trade_shop_daily",
    question: "地图上的「安多奇拔交换店」每天会刷新几张优先补缺的每日单卡？",
    options: [
      { id: "a", text: "3 张单卡" },
      { id: "b", text: "4 张单卡" },
      { id: "c", text: "5 张单卡" },
    ],
    answerId: "a",
    explanation: "交换店每日刷新 3 张优先补缺单卡，并常驻售卖天堂制造与十连解锁券。",
  },
  {
    id: "q_map_cooldown",
    question: "地图常驻小游戏与试炼结束后，默认休整多久可免费再次挑战？",
    options: [
      { id: "a", text: "5 分钟" },
      { id: "b", text: "10 分钟" },
      { id: "c", text: "30 分钟" },
    ],
    answerId: "b",
    explanation: "常驻地图挑战的免费休整冷却统一为 10 分钟，期间也可按规付费加赛。",
  },
  {
    id: "q_first_spell_pack",
    question: "解锁玛莎多拉「咒语包」后，拆开第一包必定开出哪三张起手咒语？",
    options: [
      { id: "a", text: "磁力（1005）、防壁（1003）、暗幕（1025）" },
      { id: "b", text: "解析（1031）、看破（1033）、净化（1034）" },
      { id: "c", text: "念视（1015）、强夺（1021）、同行（1039）" },
    ],
    answerId: "c",
    explanation: "首包咒语包固定包含念视、强夺、同行，助新人快速上手看牌、抢卡与漫游。",
  },
  {
    id: "q_series_reward",
    question: "首次集齐「系列收藏」中任意一个系列的全部卡牌，会获赠什么？",
    options: [
      { id: "a", text: "1 张本系列全幅异画卡" },
      { id: "b", text: "1 张立体全幅包免费券" },
      { id: "c", text: "Book! 永久 +1 页容量" },
    ],
    answerId: "a",
    explanation: "首次集齐任意系列全套卡牌，即获赠 1 张本系列专属全幅异画。",
  },
  {
    id: "q_risk_dice",
    question: "二十面体「№ 025 风险骰子」共有多少面大吉与多少面大凶？",
    cardIds: ["025"],
    options: [
      { id: "a", text: "18 大吉、2 大凶" },
      { id: "b", text: "19 大吉、1 大凶" },
      { id: "c", text: "16 大吉、4 大凶" },
    ],
    answerId: "b",
    explanation: "风险骰子共有 19 面大吉与 1 面大凶，避开那面骷髅大凶即可节节升运。",
  },
  {
    id: "q_paladin_necklace",
    question: "「№ 084 圣骑士的首饰」出战后，在风险骰子与对决中有哪两重护佑？",
    cardIds: ["084"],
    options: [
      { id: "a", text: "对决免疫偷窃，且风险骰次数翻倍" },
      { id: "b", text: "风险骰冷却减半，且强夺连偷 2 张" },
      { id: "c", text: "反弹风险骰「大凶」，且对决防壁升为「反射」" },
    ],
    answerId: "c",
    explanation: "圣骑士的首饰可弹开风险骰大凶诅咒，并把对决防壁强化为反射。",
  },
  {
    id: "q_dark_jade",
    question: "哪张指定口袋卡能在遭遇大凶或旅途波折时「转凶为财」替你护航？",
    options: [
      { id: "a", text: "№ 073 黑暗翡翠" },
      { id: "b", text: "№ 077 召唤美的绿宝石" },
      { id: "c", text: "№ 079 彩虹钻石" },
    ],
    answerId: "a",
    explanation: "「№ 073 黑暗翡翠」能替佩戴者承受灾祸并化为意外之财。",
  },
  {
    id: "q_insight_buff",
    question: "安多奇拔猜拳宗师赛需连胜几轮击败刚铁？决赛轮「011 黄金天秤」会被哪张咒语封印？",
    cardIds: ["011"],
    options: [
      { id: "a", text: "连胜 8 轮 · 被「1025 暗幕」封印" },
      { id: "b", text: "连胜 7 轮 · 被「1033 看破」封印" },
      { id: "c", text: "连胜 6 轮 · 被「1003 防壁」封印" },
    ],
    answerId: "a",
    explanation: "猜拳宗师赛共 8 轮；黄金天秤可感应前 7 轮，决赛轮会被「1025 暗幕」封印。",
  },
  {
    id: "q_soufrabi_dodgeball_rule",
    question: "寿富拉比灯塔躲避球挑战磊札，初级、进阶、宗师各需顶住几波攻势？",
    options: [
      { id: "a", text: "2 / 3 / 4 波" },
      { id: "b", text: "3 / 4 / 5 波" },
      { id: "c", text: "4 / 5 / 6 波" },
    ],
    answerId: "b",
    explanation: "躲避球赛程分为初级 3 波、进阶 4 波、宗师 5 波，迎击金色机会球即可反轰。",
  },
  {
    id: "q_book_call",
    question: "贪婪之岛中，召唤集卡册与将卡片还原为实物的口令分别是？",
    options: [
      { id: "a", text: "「Start!」与「Return!」" },
      { id: "b", text: "「Book!」与「Release!」" },
      { id: "c", text: "「Book!」与「Gain!」" },
    ],
    answerId: "c",
    explanation: "「Book!」召唤随身集卡册，「Gain!」将卡片解除卡片化还原为实物。",
  },
  {
    id: "q_truth_sword_rule",
    question: "按原著与图鉴设定，「№ 083 真实之剑」若误斩「真实之物」会怎样？",
    cardIds: ["083"],
    options: [
      { id: "a", text: "剑刃碎裂，归鞘 1 天后再生" },
      { id: "b", text: "真品被复制成两张普通卡" },
      { id: "c", text: "永久失去锋芒，需回收屋修复" },
    ],
    answerId: "a",
    explanation: "真实之剑专斩虚假；误斩真实之物时剑刃会当场碎裂，归鞘 1 天后再生。",
  },
  {
    id: "q_secret_cloak",
    question: "「№ 095 秘密斗篷」出战后，在旅途与猎人对决中具备哪项保命能力？",
    cardIds: ["095"],
    options: [
      { id: "a", text: "开局自动偷走对手 1 张指定卡" },
      { id: "b", text: "免疫大凶并使商店降价 15%" },
      { id: "c", text: "零消耗隐身避战，对决必逃且开局 2 回合暗幕" },
    ],
    answerId: "c",
    explanation: "秘密斗篷可零消耗隐身绕开拦截，对决开局自带 2 回合暗幕且 100% 撤离。",
  },
]);

/**
 * Resolves the active Limeiro quiz question for `round` (1-based).
 * Backward-compatible with existing in-progress matches from older builds:
 * if a saved `questionIds` slot carries a retired ID, deterministically maps
 * each missing slot to a distinct valid question so UI and step settlement stay identical.
 */
export function resolveLimeiroQuizQuestion(
  questionIds: readonly string[] | undefined,
  round: number,
): LimeiroQuizQuestion {
  const idx = Math.max(0, Math.floor(round) - 1);
  const rawList = Array.isArray(questionIds) ? questionIds : [];
  const rawId = rawList[idx];
  if (rawId) {
    const exact = LIMEIRO_QUIZ_BANK.find((item) => item.id === rawId);
    if (exact) return exact;
  }
  const used = new Set<string>();
  for (let i = 0; i < rawList.length; i += 1) {
    const known = LIMEIRO_QUIZ_BANK.find((item) => item.id === rawList[i]);
    if (known) used.add(known.id);
  }
  let chosen: LimeiroQuizQuestion | null = null;
  for (let i = 0; i <= idx; i += 1) {
    const slotId = rawList[i];
    const exact = slotId ? LIMEIRO_QUIZ_BANK.find((item) => item.id === slotId) : undefined;
    if (exact) {
      if (i === idx) chosen = exact;
      continue;
    }
    const seedStr = `${slotId || "slot"}:${i}`;
    let hash = 0;
    for (let c = 0; c < seedStr.length; c += 1) {
      hash = (hash * 31 + seedStr.charCodeAt(c)) >>> 0;
    }
    const candidates = LIMEIRO_QUIZ_BANK.filter((item) => !used.has(item.id));
    const pool = candidates.length > 0 ? candidates : LIMEIRO_QUIZ_BANK;
    const picked = pool[hash % pool.length] || LIMEIRO_QUIZ_BANK[0];
    used.add(picked.id);
    if (i === idx) chosen = picked;
  }
  return chosen || LIMEIRO_QUIZ_BANK[idx % LIMEIRO_QUIZ_BANK.length] || LIMEIRO_QUIZ_BANK[0];
}

/* ---------- State Types ---------- */

export interface RpsRoundLog {
  round: number;
  stageLabel: string;
  opponentId: string;
  opponentName: string;
  playerHand: RpsHand;
  opponentHand: RpsHand;
  result: RpsRoundOutcome;
  reaction: string;
}

export interface MinigameRewardGrant {
  firstTimeChampion: boolean;
  firstClearForStage?: boolean;
  stage?: MapArenaStage;
  rewardVariant?: MapArenaRewardVariant | null;
  achievementId: string | null;
  canonCardId: string | null;
  canonCardVariant: "alt" | "normal" | null;
  stereoCardId: string | null;
  bonusCoinsForExisting?: number;
  coins: number;
}

// Keep alias for backward compatibility
export type RpsRewardGrant = MinigameRewardGrant;

export interface RpsTournamentMatch {
  status: "active" | "champion" | "eliminated";
  stage: MapArenaStage;
  round: number;
  totalRounds: number;
  drawsInRound: number;
  lastPlayerHand: RpsHand | null;
  history: RpsRoundLog[];
  startedAt: number;
  finishedAt: number | null;
  rewardClaimed: MinigameRewardGrant | null;
}

export interface GenericMinigameLog {
  round: number;
  stageLabel: string;
  choiceLabel: string;
  outcome: "win" | "lose" | "shielded";
  detail: string;
  rollValue?: number;
}

export interface GenericMinigameMatch {
  siteId: Exclude<MapMinigameSiteId, "antokiba_rps">;
  status: "active" | "champion" | "eliminated";
  stage: MapArenaStage;
  round: number;
  totalRounds: number;
  shieldAvailable: boolean;
  potCoins?: number;
  questionIds: string[];
  history: GenericMinigameLog[];
  startedAt: number;
  finishedAt: number | null;
  rewardClaimed: MinigameRewardGrant | null;
}

export interface IslandMapRpsStats {
  championships: number;
  clearedStage: 0 | 1 | 2 | 3;
  roundsWon: number;
  matchesPlayed: number;
  currentStreak: number;
  bestStreak: number;
  activeMatch: RpsTournamentMatch | null;
}

export interface MinigameSiteRecord {
  wins: number;
  plays: number;
  clearedStage?: 0 | 1 | 2 | 3;
  activeMatch: GenericMinigameMatch | null;
}

export interface IslandMapState {
  unlocked: boolean;
  unlockedAt: number | null;
  gateVersion: number;
  unlockedSites: string[];
  achievements: string[];
  rps: IslandMapRpsStats;
  minigames: Partial<Record<Exclude<MapMinigameSiteId, "antokiba_rps">, MinigameSiteRecord>>;
}

export function createEmptyIslandMapState(): IslandMapState {
  return {
    unlocked: false,
    unlockedAt: null,
    gateVersion: ISLAND_MAP_GATE_VERSION,
    unlockedSites: [],
    achievements: [],
    rps: {
      championships: 0,
      clearedStage: 0,
      roundsWon: 0,
      matchesPlayed: 0,
      currentStreak: 0,
      bestStreak: 0,
      activeMatch: null,
    },
    minigames: {},
  };
}

function int(v: unknown, fallback = 0): number {
  const n = Math.floor(Number(v));
  return Number.isFinite(n) ? n : fallback;
}

function clampArenaStage(v: unknown, fallback: MapArenaStage = 1): MapArenaStage {
  const n = int(v, fallback);
  if (n >= 3) return 3;
  if (n === 2) return 2;
  return 1;
}

function clampClearedArenaStage(v: unknown, fallback: 0 | 1 | 2 | 3 = 0): 0 | 1 | 2 | 3 {
  const n = int(v, fallback);
  if (n >= 3) return 3;
  if (n === 2) return 2;
  if (n === 1) return 1;
  return 0;
}

function isRpsHand(v: unknown): v is RpsHand {
  return v === "rock" || v === "scissors" || v === "paper";
}

function normalizeReward(raw: unknown): MinigameRewardGrant | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Record<string, unknown>;
  const rewardVariant =
    r.rewardVariant === "stereo"
      ? "stereo"
      : r.rewardVariant === "alt"
        ? "alt"
        : r.rewardVariant === "normal"
          ? "normal"
          : r.stereoCardId
            ? "stereo"
            : r.canonCardVariant === "alt"
              ? "alt"
              : r.canonCardVariant === "normal"
                ? "normal"
                : null;
  return {
    firstTimeChampion: Boolean(r.firstTimeChampion),
    ...(r.firstClearForStage !== undefined ? { firstClearForStage: Boolean(r.firstClearForStage) } : {}),
    ...(r.stage != null ? { stage: clampArenaStage(r.stage, 1) } : {}),
    ...(rewardVariant ? { rewardVariant } : {}),
    achievementId: typeof r.achievementId === "string" ? r.achievementId : null,
    canonCardId: typeof r.canonCardId === "string" ? r.canonCardId : null,
    canonCardVariant: r.canonCardVariant === "alt" ? "alt" : r.canonCardVariant === "normal" ? "normal" : null,
    stereoCardId: typeof r.stereoCardId === "string" ? r.stereoCardId : null,
    bonusCoinsForExisting: Math.max(0, int(r.bonusCoinsForExisting, 0)),
    coins: Math.max(0, int(r.coins, 0)),
  };
}

function inferRpsStageFromTotalRounds(totalRounds: number): MapArenaStage {
  if (totalRounds >= 8) return 3;
  if (totalRounds >= 7) return 2;
  return 1;
}

function inferDodgeballStageFromTotalRounds(totalRounds: number): MapArenaStage {
  if (totalRounds >= 5) return 3;
  if (totalRounds >= 4) return 2;
  return 1;
}

function normalizeRpsMatch(raw: unknown): RpsTournamentMatch | null {
  if (!raw || typeof raw !== "object") return null;
  const obj = raw as Record<string, unknown>;
  const status = obj.status === "champion" || obj.status === "eliminated" ? obj.status : "active";
  const totalRounds = Math.max(1, Math.min(12, int(obj.totalRounds, ANTOKIBA_RPS_STAGES[0].totalRounds)));
  const stage = obj.stage != null ? clampArenaStage(obj.stage, 1) : inferRpsStageFromTotalRounds(totalRounds);
  const round = Math.max(1, Math.min(totalRounds, int(obj.round, 1)));
  const history = Array.isArray(obj.history)
    ? obj.history
        .filter((h): h is Record<string, unknown> => Boolean(h && typeof h === "object"))
        .slice(-40)
        .map((h) => ({
          round: Math.max(1, int(h.round, 1)),
          stageLabel: String(h.stageLabel || ""),
          opponentId: String(h.opponentId || ""),
          opponentName: String(h.opponentName || ""),
          playerHand: isRpsHand(h.playerHand) ? h.playerHand : "rock",
          opponentHand: isRpsHand(h.opponentHand) ? h.opponentHand : "rock",
          result: (h.result === "win" || h.result === "lose" ? h.result : "draw") as RpsRoundOutcome,
          reaction: String(h.reaction || ""),
        }))
    : [];
  return {
    status,
    stage,
    round,
    totalRounds,
    drawsInRound: Math.max(0, int(obj.drawsInRound, 0)),
    lastPlayerHand: isRpsHand(obj.lastPlayerHand) ? obj.lastPlayerHand : null,
    history,
    startedAt: Math.max(0, int(obj.startedAt, 0)),
    finishedAt: obj.finishedAt == null ? null : Math.max(0, int(obj.finishedAt, 0)),
    rewardClaimed: normalizeReward(obj.rewardClaimed),
  };
}

const GENERIC_SITE_IDS: readonly Exclude<MapMinigameSiteId, "antokiba_rps">[] = Object.freeze([
  "soufrabi_dodgeball",
  "dorias_casino",
  "limeiro_quiz",
]);

function normalizeGenericMatch(
  siteId: Exclude<MapMinigameSiteId, "antokiba_rps">,
  raw: unknown,
): GenericMinigameMatch | null {
  if (!raw || typeof raw !== "object") return null;
  const obj = raw as Record<string, unknown>;
  const status = obj.status === "champion" || obj.status === "eliminated" ? obj.status : "active";
  const totalRounds = Math.max(
    1,
    Math.min(12, int(obj.totalRounds, siteId === "limeiro_quiz" ? LIMEIRO_QUIZ_ROUNDS : 3)),
  );
  const stage =
    obj.stage != null
      ? clampArenaStage(obj.stage, 1)
      : siteId === "soufrabi_dodgeball"
        ? inferDodgeballStageFromTotalRounds(totalRounds)
        : 1;
  const round = Math.max(1, Math.min(totalRounds, int(obj.round, 1)));
  const questionIds = Array.isArray(obj.questionIds) ? obj.questionIds.map(String).slice(0, 12) : [];
  const history = Array.isArray(obj.history)
    ? obj.history
        .filter((h): h is Record<string, unknown> => Boolean(h && typeof h === "object"))
        .slice(-12)
        .map((h) => ({
          round: Math.max(1, int(h.round, 1)),
          stageLabel: String(h.stageLabel || ""),
          choiceLabel: String(h.choiceLabel || ""),
          outcome: (h.outcome === "lose" ? "lose" : h.outcome === "shielded" ? "shielded" : "win") as "win" | "lose" | "shielded",
          detail: String(h.detail || ""),
          ...(typeof h.rollValue === "number" ? { rollValue: int(h.rollValue) } : {}),
        }))
    : [];
  return {
    siteId,
    status,
    stage,
    round,
    totalRounds,
    shieldAvailable: Boolean(obj.shieldAvailable),
    ...(siteId === "dorias_casino" ? { potCoins: Math.max(0, Math.min(200, int(obj.potCoins, 0))) } : {}),
    questionIds,
    history,
    startedAt: Math.max(0, int(obj.startedAt, 0)),
    finishedAt: obj.finishedAt == null ? null : Math.max(0, int(obj.finishedAt, 0)),
    rewardClaimed: normalizeReward(obj.rewardClaimed),
  };
}

const VALID_SITE_IDS = new Set<string>(ISLAND_MAP_SITES.map((s) => s.id));
const VALID_ACHIEVEMENT_IDS = new Set<string>(ISLAND_MAP_ACHIEVEMENTS.map((a) => a.id));

export function normalizeIslandMapState(raw: unknown): IslandMapState {
  const base = createEmptyIslandMapState();
  if (!raw || typeof raw !== "object") return base;
  const obj = raw as Record<string, unknown>;
  const unlocked = Boolean(obj.unlocked);
  const unlockedSites = Array.from(
    new Set(
      (Array.isArray(obj.unlockedSites) ? obj.unlockedSites : [])
        .map(String)
        .filter((id) => VALID_SITE_IDS.has(id)),
    ),
  );
  if (unlocked && !unlockedSites.includes("masadora_shop")) {
    unlockedSites.push("masadora_shop");
  }
  const achievements = [...normalizeIslandMapAchievementIds(obj.achievements)]
    .filter((id) => VALID_ACHIEVEMENT_IDS.has(id));
  const rawRps = obj.rps && typeof obj.rps === "object" ? (obj.rps as Record<string, unknown>) : {};
  const rawMinigames =
    obj.minigames && typeof obj.minigames === "object" ? (obj.minigames as Record<string, unknown>) : {};
  const minigames: IslandMapState["minigames"] = {};
  for (const sid of GENERIC_SITE_IDS) {
    const rec = rawMinigames[sid];
    if (rec && typeof rec === "object") {
      const r = rec as Record<string, unknown>;
      const wins = Math.max(0, int(r.wins, 0));
      const activeMatch = normalizeGenericMatch(sid, r.activeMatch);
      const hasLegacyWin = wins > 0 || activeMatch?.status === "champion";
      const clearedStage =
        r.clearedStage != null
          ? clampClearedArenaStage(r.clearedStage, 0)
          : hasLegacyWin
            ? (sid === "soufrabi_dodgeball" ? 1 : 1)
            : 0;
      minigames[sid] = {
        wins,
        plays: Math.max(0, int(r.plays, 0)),
        clearedStage,
        activeMatch,
      };
    }
  }
  // Some older saves retained the victories but lost the separate badge list.
  // Restore the marks without issuing the first-clear prize a second time.
  const rpsMatch = normalizeRpsMatch(rawRps.activeMatch);
  for (const { siteId, id } of ISLAND_MAP_ACHIEVEMENTS) {
    const won = siteId === "antokiba_rps"
      ? int(rawRps.championships) > 0 || rpsMatch?.status === "champion"
      : (minigames[siteId]?.wins ?? 0) > 0 || minigames[siteId]?.activeMatch?.status === "champion";
    if (won && !achievements.includes(id)) achievements.push(id);
  }
  const rpsChamps = Math.max(0, int(rawRps.championships, 0));
  const rpsClearedStage =
    rawRps.clearedStage != null
      ? clampClearedArenaStage(rawRps.clearedStage, 0)
      : rpsChamps > 0 || rpsMatch?.status === "champion"
        ? (rpsMatch?.stage ?? 1)
        : 0;
  return {
    unlocked,
    unlockedAt: obj.unlockedAt == null ? null : Math.max(0, int(obj.unlockedAt, 0)),
    gateVersion: Math.max(0, int(obj.gateVersion, 0)),
    unlockedSites,
    achievements,
    rps: {
      championships: rpsChamps,
      clearedStage: rpsClearedStage,
      roundsWon: Math.max(0, int(rawRps.roundsWon, 0)),
      matchesPlayed: Math.max(0, int(rawRps.matchesPlayed, 0)),
      currentStreak: Math.max(0, int(rawRps.currentStreak, 0)),
      bestStreak: Math.max(0, int(rawRps.bestStreak, 0)),
      activeMatch: rpsMatch,
    },
    minigames,
  };
}

/** Permanently unlocks the Greed Island Map page & discovers a specific landmark (or all sites if omitted). */
export function unlockIslandMapState(
  raw: unknown,
  now = Date.now(),
  siteId?: DiscoverableMapSiteId | "all",
): IslandMapState {
  const state = normalizeIslandMapState(raw);
  const wasUnlocked = state.unlocked;
  state.unlocked = true;
  state.gateVersion = Math.max(state.gateVersion, ISLAND_MAP_GATE_VERSION);
  if (!wasUnlocked || !state.unlockedAt) state.unlockedAt = Math.max(0, int(now, Date.now()));
  if (!state.unlockedSites.includes("masadora_shop")) state.unlockedSites.push("masadora_shop");
  if (!siteId || siteId === "all") {
    for (const id of [...MAP_MINIGAME_SITE_IDS, "antokiba_trade"] as const) {
      if (!state.unlockedSites.includes(id)) state.unlockedSites.push(id);
    }
  } else if (VALID_SITE_IDS.has(siteId) && !state.unlockedSites.includes(siteId)) {
    state.unlockedSites.push(siteId);
  }
  return state;
}

/**
 * One-time gate reconciliation for legacy saves (gateVersion < 2) where owning
 * #101 Detailed Map previously auto-unlocked all 4 minigame sites without
 * triggering their story/journey events. Preserves any site the player has
 * already played, won, earned an achievement on, or unlocked via its story,
 * and preserves Antokiba Trade Shop for saves that already have trade history.
 */
export function reconcileIslandMapGate(
  raw: unknown,
  {
    completedMainStoryIds = [],
    hasTradeShopHistory = false,
  }: { completedMainStoryIds?: readonly string[]; hasTradeShopHistory?: boolean } = {},
): IslandMapState {
  const state = normalizeIslandMapState(raw);
  if (state.gateVersion >= ISLAND_MAP_GATE_VERSION) {
    if (state.unlocked && hasTradeShopHistory && !state.unlockedSites.includes("antokiba_trade")) {
      state.unlockedSites.push("antokiba_trade");
    }
    return state;
  }

  const doneStories = new Set((completedMainStoryIds || []).map(String));
  const earned = new Set(state.achievements);
  const hadAllBlanketUnlock = MAP_MINIGAME_SITE_IDS.every((id) => state.unlockedSites.includes(id));

  const keptSites: string[] = [];
  for (const sid of MAP_MINIGAME_SITE_IDS) {
    if (!state.unlockedSites.includes(sid)) continue;
    let keep = false;
    if (sid === "antokiba_rps") {
      keep =
        doneStories.has("story_antokiba_rps") ||
        earned.has("antokiba_rps_champion") ||
        state.rps.matchesPlayed > 0 ||
        state.rps.championships > 0 ||
        Boolean(state.rps.activeMatch);
    } else if (sid === "soufrabi_dodgeball") {
      const rec = state.minigames.soufrabi_dodgeball;
      keep =
        doneStories.has("story_soufrabi_dodgeball") ||
        earned.has("soufrabi_dodgeball_king") ||
        Boolean(rec && (rec.plays > 0 || rec.wins > 0 || rec.activeMatch));
    } else if (sid === "limeiro_quiz") {
      const rec = state.minigames.limeiro_quiz;
      keep =
        earned.has("limeiro_quiz_scholar") ||
        Boolean(rec && (rec.wins > 0 || rec.activeMatch?.status === "champion"));
    } else if (sid === "dorias_casino") {
      const rec = state.minigames.dorias_casino;
      keep =
        !hadAllBlanketUnlock ||
        earned.has("dorias_lucky_roller") ||
        Boolean(rec && (rec.plays > 0 || rec.wins > 0 || rec.activeMatch));
    }
    if (keep) keptSites.push(sid);
  }
  if (doneStories.has("story_bisky_trial") && state.unlockedSites.includes("nen_arena")) keptSites.push("nen_arena");
  if ((state.unlockedSites.includes("antokiba_trade") || hasTradeShopHistory) && keptSites.length > 0) {
    keptSites.push("antokiba_trade");
  }

  state.gateVersion = ISLAND_MAP_GATE_VERSION;
  if (keptSites.length > 0) {
    state.unlocked = true;
    state.unlockedSites = ["masadora_shop", ...keptSites];
  } else {
    state.unlocked = false;
    state.unlockedAt = null;
    state.unlockedSites = [];
  }
  return state;
}

export interface LimeiroAccessSyncResult {
  state: IslandMapState;
  qualified: boolean;
  earned: boolean;
  slotsCollected: number;
  autoUnlockedNow: boolean;
  revokedLegacySite: boolean;
}

/**
 * Enforces the 99/100 Designated Pocket gate for Limeiro Castle (`limeiro_quiz`)
 * while preserving legacy saves that already earned #000 Ruler's Blessing or the
 * `limeiro_quiz_scholar` achievement:
 *   - Already earned #000 / `limeiro_quiz_scholar`: keep access intact.
 *   - Collected all 99 other designated slots (`001`–`099`): auto-unlock `limeiro_quiz` immediately.
 *   - Otherwise (<99 non-000 slots & no #000 yet): hide/strip any legacy premature `limeiro_quiz` unlock.
 */
export function syncLimeiroMapAccess(
  raw: unknown,
  facts: LimeiroAccessFacts & { now?: number } = {},
): LimeiroAccessSyncResult {
  let state = normalizeIslandMapState(raw);
  const now = Number.isFinite(Number(facts.now)) ? Number(facts.now) : Date.now();
  const mergedFacts: LimeiroAccessFacts = { ...facts, islandMap: state };
  const earned = hasEarnedRulersBlessing(mergedFacts);
  const slotsCollected = countLimeiroSlotProgress(mergedFacts);
  const qualified = earned || slotsCollected >= RULER_QUIZ_SLOT_TARGET;

  let autoUnlockedNow = false;
  let revokedLegacySite = false;

  if (earned) {
    // Legacy compatibility: players who already obtained #000 keep their existing map state untouched.
  } else if (slotsCollected >= RULER_QUIZ_SLOT_TARGET) {
    if (!state.unlocked || !state.unlockedSites.includes("limeiro_quiz")) {
      state = unlockIslandMapState(state, now, "limeiro_quiz");
      autoUnlockedNow = true;
    }
  } else {
    const hadSite = state.unlockedSites.includes("limeiro_quiz");
    const rec = state.minigames.limeiro_quiz;
    const hadActive = Boolean(rec?.activeMatch && rec.activeMatch.status !== "champion");
    if (hadSite || hadActive) {
      revokedLegacySite = true;
      state.unlockedSites = state.unlockedSites.filter((id) => id !== "limeiro_quiz");
      if (rec && rec.wins <= 0) {
        delete state.minigames.limeiro_quiz;
      } else if (rec && rec.activeMatch) {
        rec.activeMatch = null;
      }
      const remainingNonMasadora = state.unlockedSites.filter((id) => id !== "masadora_shop");
      if (remainingNonMasadora.length === 0) {
        state.unlocked = false;
        state.unlockedAt = null;
        state.unlockedSites = [];
      }
    }
  }

  return {
    state,
    qualified,
    earned,
    slotsCollected,
    autoUnlockedNow,
    revokedLegacySite,
  };
}

export function getMapSiteSpec(siteId: string): IslandMapSiteSpec | null {
  return ISLAND_MAP_SITES.find((s) => s.id === siteId) || null;
}

export interface MapRetryRequest {
  expectedCost?: number;
  retryFinishedAt?: number;
}

type MatchClock = Pick<RpsTournamentMatch, "finishedAt" | "status">;

export function mapRetryOffer(siteId: MapMinigameSiteId, match: MatchClock | null | undefined, now: number) {
  if (!match || match.status === "active" || match.finishedAt == null) return null;
  const freeAt = match.finishedAt + MAP_RETRY_INTERVAL_MS;
  if (now >= freeAt) return null;
  return { ...MAP_RETRY_RULES[siteId], freeAt, retryFinishedAt: match.finishedAt };
}

function mapError(code: string, message: string, details?: Record<string, number>): never {
  throw Object.assign(new Error(message), { isRuleError: true, status: 409, code, details });
}

function requireDiscoveredSite(raw: unknown, siteId: MapMinigameSiteId): IslandMapState {
  const state = normalizeIslandMapState(raw);
  if (!state.unlocked || !state.unlockedSites.includes(siteId)) {
    mapError("MAP_SITE_LOCKED", "先在岛屿旅途中发现这处地点。");
  }
  return state;
}

function entryCost(
  siteId: MapMinigameSiteId,
  previous: MatchClock | null,
  now: number,
  request: MapRetryRequest,
  coins: number,
): number {
  const offer = mapRetryOffer(siteId, previous, now);
  const paid = request.retryFinishedAt !== undefined || (request.expectedCost ?? 0) !== 0;
  if (paid && (!previous || previous.status === "active" || request.retryFinishedAt !== previous.finishedAt)) {
    mapError("MAP_RETRY_STALE", "对局已更新，请重新查看赛场。");
  }
  // An offer expiring while the player confirms is always settled for free.
  if (!offer) return 0;
  if (!paid) mapError("MAP_COOLDOWN", "这场试炼还在休整，请等待下一场或付费加赛。", { freeAt: offer.freeAt });
  if (request.expectedCost !== offer.cost) mapError("MAP_RETRY_STALE", "加赛费用已更新，请重新确认。");
  if (coins < offer.cost) mapError("INSUFFICIENT_COINS", "金币不足，请等待免费场次。", { required: offer.cost });
  return offer.cost;
}

/* ---------- 3-Stage Arena Progression Helpers (RPS & Dodgeball) ---------- */

export function effectiveArenaClearedStage(
  siteId: "antokiba_rps" | "soufrabi_dodgeball",
  state: IslandMapState,
  facts?: MapArenaFactsInput | null,
): 0 | 1 | 2 | 3 {
  const cardId = siteId === "antokiba_rps" ? ANTOKIBA_CANON_PRIZE_CARD_ID : "002";
  const recCleared: 0 | 1 | 2 | 3 =
    siteId === "antokiba_rps"
      ? state.rps.clearedStage
      : (state.minigames[siteId]?.clearedStage ?? 0);
  let eff: 0 | 1 | 2 | 3 = recCleared;
  const stereoList = facts?.catalogStereoUnlocked;
  const altList = facts?.catalogAltUnlocked;
  const normList = facts?.catalogUnlocked;
  if (Array.isArray(stereoList) && stereoList.includes(cardId)) eff = 3;
  else if (Array.isArray(altList) && altList.includes(cardId) && eff < 2) eff = 2;
  else if (Array.isArray(normList) && normList.includes(cardId) && eff < 1) eff = 1;
  return eff;
}

export function buildArenaStageViews(
  siteId: "antokiba_rps" | "soufrabi_dodgeball",
  state: IslandMapState,
  facts?: MapArenaFactsInput | null,
): MapArenaStageView[] {
  const specs = getMapArenaStageSpecs(siteId)!;
  const cleared = effectiveArenaClearedStage(siteId, state, facts);
  const uniqueOwned = Math.max(0, int(facts?.uniqueOwned, 0));
  const checkCollection = facts != null && facts.uniqueOwned != null;
  return specs.map((spec) => {
    const isCleared = cleared >= spec.stage;
    if (spec.stage === 1) {
      return {
        ...spec,
        unlocked: true,
        cleared: isCleared,
        unlockReason: null,
        progressValue: 1,
        progressTarget: 1,
      };
    }
    const prevCleared = cleared >= spec.stage - 1;
    const collectionOk = !checkCollection || uniqueOwned >= spec.unlockUniqueOwned;
    const unlocked = isCleared || (prevCleared && collectionOk);
    let unlockReason: string | null = null;
    if (!unlocked) {
      const prevLabel = specs[spec.stage - 2].label;
      if (!prevCleared && !collectionOk) {
        unlockReason = `先通关${prevLabel}，并${spec.unlockLabel}`;
      } else if (!prevCleared) {
        unlockReason = `先通关${prevLabel}`;
      } else {
        unlockReason = `${spec.unlockLabel}（${Math.min(uniqueOwned, spec.unlockUniqueOwned)}/${spec.unlockUniqueOwned}）`;
      }
    }
    return {
      ...spec,
      unlocked,
      cleared: isCleared,
      unlockReason,
      progressValue: checkCollection ? Math.min(uniqueOwned, spec.unlockUniqueOwned) : spec.unlockUniqueOwned,
      progressTarget: Math.max(1, spec.unlockUniqueOwned),
    };
  });
}

export function recommendedArenaStage(
  siteId: "antokiba_rps" | "soufrabi_dodgeball",
  state: IslandMapState,
  facts?: MapArenaFactsInput | null,
): MapArenaStage {
  const views = buildArenaStageViews(siteId, state, facts);
  const firstUncleared = views.find((v) => v.unlocked && !v.cleared);
  if (firstUncleared) return firstUncleared.stage;
  const highestUnlocked = [...views].reverse().find((v) => v.unlocked);
  return highestUnlocked?.stage ?? 1;
}

/* ---------- Antokiba RPS Minigame Logic ---------- */

export function compareRpsHands(player: RpsHand, opponent: RpsHand): RpsRoundOutcome {
  if (player === opponent) return "draw";
  return RPS_HANDS[player].beats === opponent ? "win" : "lose";
}

export function getOpponentForRound(round: number, totalRounds = RPS_TOTAL_ROUNDS): RpsOpponentSpec {
  const clampedTotal = Math.max(1, Math.min(RPS_OPPONENTS.length, Math.floor(totalRounds) || RPS_TOTAL_ROUNDS));
  const clampedRound = Math.max(1, Math.min(clampedTotal, Math.floor(round) || 1));
  const base = RPS_OPPONENTS[clampedRound - 1];
  if (clampedTotal === RPS_TOTAL_ROUNDS) return base;
  const stageLabel =
    clampedRound === clampedTotal
      ? "决赛"
      : clampedTotal >= 5 && clampedRound === clampedTotal - 1
        ? "半决赛"
        : base.stageLabel;
  return { ...base, stageLabel };
}

export function pickOpponentRpsHand(
  match: Pick<RpsTournamentMatch, "round" | "drawsInRound" | "lastPlayerHand"> & { totalRounds?: number },
  random: () => number = Math.random,
  { hasGoldenScales = false, hasInsightBuff = false }: { hasGoldenScales?: boolean; hasInsightBuff?: boolean } = {},
): RpsHand {
  const r = Math.min(0.999999, Math.max(0, Number(random()) || 0));
  const weightedPick = (weights: Record<RpsHand, number>): RpsHand => {
    const total = weights.rock + weights.scissors + weights.paper;
    let acc = 0;
    for (const h of RPS_HAND_LIST) {
      acc += weights[h] / total;
      if (r < acc) return h;
    }
    return "rock";
  };

  // Golden Scales (011) sharpens reads on all rounds EXCEPT the final round (sealed by 1025 暗幕!).
  const totalRounds = Math.max(1, int(match.totalRounds, RPS_TOTAL_ROUNDS));
  const isFinalRound = match.round >= totalRounds;
  const scalesActive = !isFinalRound && Boolean(hasGoldenScales || hasInsightBuff);
  const insightBonus = scalesActive ? 0.12 : 0;
  const biasHand = (favored: RpsHand, baseHigh = 0.76): RpsHand => {
    const high = Math.min(0.9, baseHigh + insightBonus);
    const rest = (1 - high) / 2;
    const weights: Record<RpsHand, number> = { rock: rest, scissors: rest, paper: rest };
    weights[favored] = high;
    return weightedPick(weights);
  };

  switch (match.round) {
    case 1:
      return biasHand("rock", 0.78);
    case 2:
      return biasHand("scissors", 0.76);
    case 3:
      return biasHand("paper", 0.76);
    case 4: {
      const counter = match.lastPlayerHand ? RPS_HANDS[match.lastPlayerHand].losesTo : "scissors";
      return biasHand(counter, 0.76);
    }
    case 5: {
      const mimic = match.lastPlayerHand || "paper";
      return biasHand(mimic, 0.76);
    }
    case 6:
      return match.drawsInRound > 0 ? biasHand("paper", 0.76) : biasHand("rock", 0.76);
    case 7: {
      // Reverse mind-game: expects player to switch away from lastPlayerHand, so favors the hand beaten by lastPlayerHand
      const bait = match.lastPlayerHand ? RPS_HANDS[match.lastPlayerHand].beats : "rock";
      return biasHand(bait, 0.76);
    }
    default:
      // Round 8 Final — Gantetsu: opens with Paper (0.74), switches to Scissors (0.74) after a draw
      return match.drawsInRound > 0 ? biasHand("scissors", 0.74) : biasHand("paper", 0.74);
  }
}

export function startAntokibaRpsMatch(
  raw: unknown,
  now = Date.now(),
  retry: MapRetryRequest & { stage?: MapArenaStage } = {},
  coins = 0,
  opts: { stage?: MapArenaStage; facts?: MapArenaFactsInput | null } = {},
): { state: IslandMapState; match: RpsTournamentMatch; cost: number } {
  const state = requireDiscoveredSite(raw, "antokiba_rps");
  const previous = state.rps.activeMatch;
  const cost = entryCost("antokiba_rps", previous, now, retry, coins);
  if (previous?.status === "active") return { state, match: previous, cost };

  const requestedStage = opts.stage ?? retry.stage;
  const stage: MapArenaStage = requestedStage != null ? clampArenaStage(requestedStage, 1) : 1;
  if (stage > 1 && opts.facts) {
    const stageView = buildArenaStageViews("antokiba_rps", state, opts.facts)[stage - 1];
    if (!stageView?.unlocked) {
      mapError("MAP_STAGE_LOCKED", stageView?.unlockReason || "该难度赛事尚未解锁。");
    }
  }
  const spec = ANTOKIBA_RPS_STAGES[stage - 1];
  const match: RpsTournamentMatch = {
    status: "active",
    stage,
    round: 1,
    totalRounds: spec.totalRounds,
    drawsInRound: 0,
    lastPlayerHand: null,
    history: [],
    startedAt: Math.max(0, int(now, Date.now())),
    finishedAt: null,
    rewardClaimed: null,
  };
  state.rps.matchesPlayed += 1;
  state.rps.activeMatch = match;
  return { state, match, cost };
}

export interface RpsPlayResolution {
  state: IslandMapState;
  match: RpsTournamentMatch;
  roundResult: RpsRoundLog;
  tournamentEnded: boolean;
  wonTournament: boolean;
  reward: MinigameRewardGrant | null;
}

export function playAntokibaRpsRound(
  raw: unknown,
  playerHand: RpsHand,
  {
    now = Date.now(),
    random = Math.random,
    hasGoldenScales = false,
    hasInsightBuff = false,
    facts = null,
  }: {
    now?: number;
    random?: () => number;
    hasGoldenScales?: boolean;
    hasInsightBuff?: boolean;
    facts?: MapArenaFactsInput | null;
  } = {},
): RpsPlayResolution {
  if (!isRpsHand(playerHand)) {
    throw new Error("无效的猜拳手势");
  }
  const state = requireDiscoveredSite(raw, "antokiba_rps");
  const match = state.rps.activeMatch;
  if (match?.status !== "active") mapError("MAP_MATCH_INACTIVE", "请先从地图开始一场挑战。");
  const opp = getOpponentForRound(match.round, match.totalRounds);
  const opponentHand = pickOpponentRpsHand(match, random, { hasGoldenScales, hasInsightBuff });
  const result = compareRpsHands(playerHand, opponentHand);
  const reaction =
    result === "draw"
      ? opp.drawLine
      : result === "win"
        ? opp.loseToPlayerLine
        : opp.winAgainstPlayerLine;

  const roundLog: RpsRoundLog = {
    round: match.round,
    stageLabel: opp.stageLabel,
    opponentId: opp.id,
    opponentName: opp.name,
    playerHand,
    opponentHand,
    result,
    reaction,
  };
  match.history.push(roundLog);

  let tournamentEnded = false;
  let wonTournament = false;
  let reward: MinigameRewardGrant | null = null;

  if (result === "draw") {
    match.drawsInRound += 1;
  } else if (result === "lose") {
    match.status = "eliminated";
    match.finishedAt = Math.max(0, int(now, Date.now()));
    state.rps.currentStreak = 0;
    tournamentEnded = true;
  } else {
    state.rps.roundsWon += 1;
    match.lastPlayerHand = playerHand;
    match.drawsInRound = 0;
    if (match.round >= match.totalRounds) {
      match.status = "champion";
      match.finishedAt = Math.max(0, int(now, Date.now()));
      state.rps.championships += 1;
      state.rps.currentStreak += 1;
      state.rps.bestStreak = Math.max(state.rps.bestStreak, state.rps.currentStreak);
      tournamentEnded = true;
      wonTournament = true;

      const stage = clampArenaStage(match.stage, inferRpsStageFromTotalRounds(match.totalRounds));
      const stageSpec = ANTOKIBA_RPS_STAGES[stage - 1];
      const prevCleared = effectiveArenaClearedStage("antokiba_rps", state, facts);
      const firstTimeChampion = !state.achievements.includes(ANTOKIBA_RPS_ACHIEVEMENT_ID);
      if (firstTimeChampion) state.achievements.push(ANTOKIBA_RPS_ACHIEVEMENT_ID);
      if (stage > state.rps.clearedStage) state.rps.clearedStage = stage;

      const alreadyHadTier =
        prevCleared >= stage ||
        (stage === 1 && Array.isArray(facts?.catalogUnlocked) && facts!.catalogUnlocked!.includes(ANTOKIBA_CANON_PRIZE_CARD_ID)) ||
        (stage === 2 && Array.isArray(facts?.catalogAltUnlocked) && facts!.catalogAltUnlocked!.includes(ANTOKIBA_CANON_PRIZE_CARD_ID)) ||
        (stage === 3 && Array.isArray(facts?.catalogStereoUnlocked) && facts!.catalogStereoUnlocked!.includes(ANTOKIBA_STEREO_PRIZE_CARD_ID));

      const firstClearForStage = !alreadyHadTier;
      if (firstClearForStage) {
        reward = {
          firstTimeChampion,
          firstClearForStage: true,
          stage,
          rewardVariant: stageSpec.rewardVariant,
          achievementId: firstTimeChampion ? ANTOKIBA_RPS_ACHIEVEMENT_ID : null,
          canonCardId: ANTOKIBA_CANON_PRIZE_CARD_ID,
          canonCardVariant: stage === 1 ? "normal" : "alt",
          stereoCardId: stage === 3 ? ANTOKIBA_STEREO_PRIZE_CARD_ID : null,
          coins: 0,
        };
      } else {
        reward = {
          firstTimeChampion: false,
          firstClearForStage: false,
          stage,
          rewardVariant: null,
          achievementId: null,
          canonCardId: null,
          canonCardVariant: null,
          stereoCardId: null,
          coins: ANTOKIBA_REPEAT_WIN_COINS,
        };
      }
      match.rewardClaimed = reward;
    } else {
      match.round += 1;
    }
  }

  return { state, match, roundResult: roundLog, tournamentEnded, wonTournament, reward };
}

/* ---------- 2..5 Unified Permanent Map Minigames Engine ---------- */

export function isGenericMinigameSiteId(id: string): id is Exclude<MapMinigameSiteId, "antokiba_rps"> {
  return (GENERIC_SITE_IDS as readonly string[]).includes(id);
}

function pickQuizQuestionIds(random: () => number, count = LIMEIRO_QUIZ_ROUNDS): string[] {
  const pool = LIMEIRO_QUIZ_BANK.map((q) => q.id);
  for (let i = pool.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.min(0.999999, Math.max(0, Number(random()) || 0)) * (i + 1));
    const tmp = pool[i];
    pool[i] = pool[j];
    pool[j] = tmp;
  }
  return pool.slice(0, Math.min(pool.length, Math.max(1, count)));
}

function pickReplacementQuizQuestionId(excludeIds: Iterable<string>, random: () => number): string {
  const excluded = new Set(Array.from(excludeIds, String));
  const fresh = LIMEIRO_QUIZ_BANK.map((q) => q.id).filter((id) => !excluded.has(id));
  const pool = fresh.length > 0 ? fresh : LIMEIRO_QUIZ_BANK.map((q) => q.id);
  const idx = Math.floor(Math.min(0.999999, Math.max(0, Number(random()) || 0)) * pool.length);
  return pool[idx] || LIMEIRO_QUIZ_BANK[0].id;
}

export function startMapMinigameMatch(
  raw: unknown,
  siteId: Exclude<MapMinigameSiteId, "antokiba_rps">,
  {
    now = Date.now(),
    random = Math.random,
    retry = {},
    coins = 0,
    stage: explicitStage,
    facts = null,
    hasRulerInvite = false,
  }: {
    now?: number;
    random?: () => number;
    retry?: MapRetryRequest & { stage?: MapArenaStage };
    coins?: number;
    stage?: MapArenaStage;
    facts?: MapArenaFactsInput | null;
    hasRulerInvite?: boolean;
  } = {},
): { state: IslandMapState; match: GenericMinigameMatch; cost: number } {
  const state = requireDiscoveredSite(raw, siteId);
  const prev = state.minigames[siteId] || { wins: 0, plays: 0, clearedStage: 0 as const, activeMatch: null };
  const cost = entryCost(siteId, prev.activeMatch, now, retry, coins);
  if (prev.activeMatch?.status === "active") return { state, match: prev.activeMatch, cost };

  let stage: MapArenaStage = 1;
  let totalRounds = siteId === "limeiro_quiz" ? LIMEIRO_QUIZ_ROUNDS : 3;
  if (siteId === "soufrabi_dodgeball") {
    const requested = explicitStage ?? retry.stage;
    stage = requested != null ? clampArenaStage(requested, 1) : 1;
    if (stage > 1 && facts) {
      const stageView = buildArenaStageViews("soufrabi_dodgeball", state, facts)[stage - 1];
      if (!stageView?.unlocked) {
        mapError("MAP_STAGE_LOCKED", stageView?.unlockReason || "该难度球赛尚未解锁。");
      }
    }
    totalRounds = SOUFRABI_DODGEBALL_STAGES[stage - 1].totalRounds;
  }

  const match: GenericMinigameMatch = {
    siteId,
    status: "active",
    stage,
    round: 1,
    totalRounds,
    shieldAvailable: siteId === "dorias_casino" || (siteId === "limeiro_quiz" && Boolean(hasRulerInvite)),
    ...(siteId === "dorias_casino" ? { potCoins: 0 } : {}),
    questionIds: siteId === "limeiro_quiz" ? pickQuizQuestionIds(random, totalRounds) : [],
    history: [],
    startedAt: Math.max(0, int(now, Date.now())),
    finishedAt: null,
    rewardClaimed: null,
  };
  state.minigames[siteId] = {
    wins: prev.wins,
    plays: prev.plays + 1,
    clearedStage: prev.clearedStage ?? 0,
    activeMatch: match,
  };
  return { state, match, cost };
}

export interface GenericMinigameResolution {
  state: IslandMapState;
  match: GenericMinigameMatch;
  roundLog: GenericMinigameLog;
  ended: boolean;
  won: boolean;
  reward: MinigameRewardGrant | null;
}

export function playMapMinigameStep(
  raw: unknown,
  siteId: Exclude<MapMinigameSiteId, "antokiba_rps">,
  choice: string,
  {
    now = Date.now(),
    random = Math.random,
    ownedAltIds = new Set<string>(),
    facts = null,
  }: {
    now?: number;
    random?: () => number;
    ownedAltIds?: Set<string>;
    facts?: MapArenaFactsInput | null;
  } = {},
): GenericMinigameResolution {
  const state = requireDiscoveredSite(raw, siteId);
  const rec = state.minigames[siteId];
  if (!rec || rec.activeMatch?.status !== "active") mapError("MAP_MATCH_INACTIVE", "请先从地图开始一场挑战。");
  const match = rec.activeMatch;
  const site = getMapSiteSpec(siteId)!;

  let roundLog: GenericMinigameLog;
  let passedRound = false;
  let stayedSameRound = false;

  if (siteId === "soufrabi_dodgeball") {
    const spec = DODGEBALL_ROUNDS[Math.min(DODGEBALL_ROUNDS.length - 1, match.round - 1)];
    if (choice === "wave_clear") {
      passedRound = true;
      roundLog = {
        round: match.round,
        stageLabel: spec.stageLabel,
        choiceLabel: `${spec.pitchName} · 接杀反轰`,
        outcome: "win",
        detail: spec.winLine,
      };
    } else if (choice === "defeat") {
      passedRound = false;
      roundLog = {
        round: match.round,
        stageLabel: spec.stageLabel,
        choiceLabel: "护盾耗尽",
        outcome: "lose",
        detail: spec.loseLine,
      };
    } else {
      const act = DODGEBALL_ACTIONS.find((a) => a.id === choice);
      if (!act) throw new Error("无效的躲避球回合结算");
      passedRound = act.id === spec.correctAction;
      roundLog = {
        round: match.round,
        stageLabel: spec.stageLabel,
        choiceLabel: act.name,
        outcome: passedRound ? "win" : "lose",
        detail: passedRound ? spec.winLine : spec.loseLine,
      };
    }
  } else if (siteId === "dorias_casino") {
    const useShield = choice === "safe_roll" && match.shieldAvailable;
    const isEdge = choice === "edge_roll";
    if (choice !== "safe_roll" && choice !== "bold_roll" && choice !== "edge_roll") {
      throw new Error("请选择掷骰方式");
    }
    const r = Math.min(0.999999, Math.max(0, Number(random()) || 0));
    const face = Math.floor(r * 20) + 1;
    const curseThreshold = isEdge ? 17 : 20;
    const isCurse = face >= curseThreshold;
    const stageLabel = `第 ${match.round} 掷`;
    const choiceLabel = isEdge ? "高危倍注（1–16 吉）" : useShield ? "护符稳掷" : "顺势加注";
    const bonusPot = isEdge ? 20 : useShield ? 0 : 8;
    if (!isCurse) {
      passedRound = true;
      match.potCoins = Math.max(0, int(match.potCoins, 0)) + bonusPot;
      roundLog = {
        round: match.round,
        stageLabel,
        choiceLabel,
        outcome: "win",
        rollValue: face,
        detail: isEdge
          ? `二十面体稳落「高倍大吉 · ${face} 号面」！满堂惊呼，赌桌彩头暴涨 +${bonusPot} 金币！`
          : bonusPot > 0
            ? `二十面体停在「大吉 · ${face} 号面」！顺势赢得桌面彩头 +${bonusPot} 金币！`
            : `二十面体停在「大吉 · ${face} 号面」！护符稳稳护持，安全挺进下一掷！`,
      };
    } else if (useShield) {
      match.shieldAvailable = false;
      stayedSameRound = true;
      roundLog = {
        round: match.round,
        stageLabel,
        choiceLabel,
        outcome: "shielded",
        rollValue: face,
        detail: "骷髅面「大凶」现身一瞬，圣骑士护符碎光弹开了厄运！本轮无损重掷！",
      };
    } else {
      passedRound = false;
      roundLog = {
        round: match.round,
        stageLabel,
        choiceLabel,
        outcome: "lose",
        rollValue: face,
        detail: isEdge
          ? `二十面体落在了「${face} 号险面」！高倍押注反噬清零，里克奇耸耸肩：「胆子够大，歇会儿再来？」`
          : "紫黑骷髅「大凶」翻面！筹码清零，里克奇耸耸肩：「二十面骰子就是这么刺激，再来一局？」",
      };
    }
  } else {
    // limeiro_quiz — 10-question perfect-score exam; active 110 Ruler's Invitation grants 1 royal exemption (replaces the missed question with a fresh one, still requires perfect score!)
    const q = resolveLimeiroQuizQuestion(match.questionIds, match.round);
    const picked = q.options.find((o) => o.id === choice);
    if (!picked) throw new Error("请选择一个答案");
    passedRound = picked.id === q.answerId;
    if (!passedRound && match.shieldAvailable) {
      match.shieldAvailable = false;
      stayedSameRound = true;
      const replacementId = pickReplacementQuizQuestionId([...match.questionIds, q.id], random);
      const nextIds = Array.from({ length: Math.max(match.totalRounds, match.questionIds.length) }, (_, idx) =>
        idx === match.round - 1 ? replacementId : match.questionIds[idx] || resolveLimeiroQuizQuestion(match.questionIds, idx + 1).id,
      );
      match.questionIds = nextIds;
      roundLog = {
        round: match.round,
        stageLabel: `第 ${match.round} 题`,
        choiceLabel: picked.text,
        outcome: "shielded",
        detail: `皇家豁免生效，考官已换新题！原题解析：${q.explanation}`,
      };
    } else {
      roundLog = {
        round: match.round,
        stageLabel: `第 ${match.round} 题`,
        choiceLabel: picked.text,
        outcome: passedRound ? "win" : "lose",
        detail: passedRound ? `答对了！${q.explanation}` : `答错了。${q.explanation}`,
      };
    }
  }

  match.history.push(roundLog);

  let ended = false;
  let won = false;
  let reward: MinigameRewardGrant | null = null;

  if (stayedSameRound) {
    // Shield absorbed Great Curse; player stays on the same round
  } else if (!passedRound) {
    match.status = "eliminated";
    match.finishedAt = Math.max(0, int(now, Date.now()));
    ended = true;
  } else if (match.round >= match.totalRounds) {
    match.status = "champion";
    match.finishedAt = Math.max(0, int(now, Date.now()));
    rec.wins += 1;
    ended = true;
    won = true;

    const achId = site.achievementId!;
    const firstTimeChampion = !state.achievements.includes(achId);
    if (firstTimeChampion) state.achievements.push(achId);

    if (siteId === "soufrabi_dodgeball") {
      const stage = clampArenaStage(match.stage, inferDodgeballStageFromTotalRounds(match.totalRounds));
      const stageSpec = SOUFRABI_DODGEBALL_STAGES[stage - 1];
      const cardId = site.rewardCardId!;
      const prevCleared = effectiveArenaClearedStage("soufrabi_dodgeball", state, facts);
      if (stage > (rec.clearedStage ?? 0)) rec.clearedStage = stage;
      const alreadyHadTier =
        prevCleared >= stage ||
        (stage === 1 && Array.isArray(facts?.catalogUnlocked) && facts!.catalogUnlocked!.includes(cardId)) ||
        (stage === 2 && Array.isArray(facts?.catalogAltUnlocked) && facts!.catalogAltUnlocked!.includes(cardId)) ||
        (stage === 3 && Array.isArray(facts?.catalogStereoUnlocked) && facts!.catalogStereoUnlocked!.includes(cardId));

      if (!alreadyHadTier) {
        reward = {
          firstTimeChampion,
          firstClearForStage: true,
          stage,
          rewardVariant: stageSpec.rewardVariant,
          achievementId: firstTimeChampion ? achId : null,
          canonCardId: cardId,
          canonCardVariant: stage === 1 ? "normal" : "alt",
          stereoCardId: stage === 3 ? cardId : null,
          coins: 0,
        };
      } else {
        reward = {
          firstTimeChampion: false,
          firstClearForStage: false,
          stage,
          rewardVariant: null,
          achievementId: null,
          canonCardId: null,
          canonCardVariant: null,
          stereoCardId: null,
          coins: ANTOKIBA_REPEAT_WIN_COINS,
        };
      }
    } else if (firstTimeChampion) {
      const cardId = site.rewardCardId!;
      const alreadyHasAlt = !site.rewardStereo && ownedAltIds.has(cardId);
      const casinoPot = siteId === "dorias_casino"
        ? match.history.reduce((sum, row) => {
            if (row.outcome !== "win") return sum;
            return sum + (row.choiceLabel.includes("高危倍注") ? 20 : row.choiceLabel.includes("顺势加注") ? 8 : 0);
          }, 0)
        : 0;
      reward = {
        firstTimeChampion: true,
        firstClearForStage: true,
        achievementId: achId,
        canonCardId: cardId,
        canonCardVariant: "alt",
        stereoCardId: site.rewardStereo ? cardId : null,
        bonusCoinsForExisting: alreadyHasAlt ? 80 : 0,
        coins: (alreadyHasAlt ? 80 : 0) + casinoPot,
      };
    } else {
      const casinoPot = siteId === "dorias_casino"
        ? match.history.reduce((sum, row) => {
            if (row.outcome !== "win") return sum;
            return sum + (row.choiceLabel.includes("高危倍注") ? 20 : row.choiceLabel.includes("顺势加注") ? 8 : 0);
          }, 0)
        : 0;
      reward = {
        firstTimeChampion: false,
        firstClearForStage: false,
        achievementId: null,
        canonCardId: null,
        canonCardVariant: null,
        stereoCardId: null,
        coins: ANTOKIBA_REPEAT_WIN_COINS + casinoPot,
      };
    }
    match.rewardClaimed = reward;
  } else {
    match.round += 1;
  }

  return { state, match, roundLog, ended, won, reward };
}

/* ---------- Map UI View Builder ---------- */

export interface IslandMapSiteView extends IslandMapSiteSpec {
  discovered: boolean;
  completed: boolean;
  wins: number;
  clearedStage?: 0 | 1 | 2 | 3;
  recommendedStage?: MapArenaStage;
  stages?: MapArenaStageView[];
  activeMatch: RpsTournamentMatch | GenericMinigameMatch | null;
}

export interface IslandMapView {
  unlocked: boolean;
  unlockedAt: number | null;
  discoveredCount: number;
  totalMinigames: number;
  sites: IslandMapSiteView[];
  achievements: Array<IslandMapAchievementSpec & { earned: boolean }>;
  rps: IslandMapRpsStats & {
    championEarned: boolean;
    currentOpponent: RpsOpponentSpec;
    hasGoldenScales: boolean;
    hasInsightBuff: boolean;
    stages: MapArenaStageView[];
    recommendedStage: MapArenaStage;
  };
  minigames: IslandMapState["minigames"];
  hasTruthSword: boolean;
  hasGoldenScales: boolean;
  hasInsightBuff: boolean;
  hasRulerInvite: boolean;
  ownsRulerInvite: boolean;
  rulerSlotsProgress: {
    current: number;
    target: number;
    earned: boolean;
  };
}

export function buildIslandMapView(
  raw: unknown,
  {
    ownedCardIds = new Set<string>(),
    activeDeck = null,
    facts = null,
  }: {
    ownedCardIds?: Set<string>;
    activeDeck?: readonly string[] | ReadonlySet<string> | null;
    facts?: MapArenaFactsInput | null;
  } = {},
): IslandMapView {
  const state = normalizeIslandMapState(raw);
  const earnedSet = new Set(state.achievements);
  const unlockedSet = new Set(state.unlockedSites);
  const activeRps = state.rps.activeMatch;
  const activeRound = activeRps?.status === "active" ? activeRps.round : 1;
  const activeTotalRounds = activeRps?.status === "active" ? activeRps.totalRounds : ANTOKIBA_RPS_STAGES[0].totalRounds;
  const activeSet =
    activeDeck instanceof Set
      ? activeDeck
      : Array.isArray(activeDeck)
        ? new Set(activeDeck.map(String))
        : null;
  // Golden Scales (011) & Ruler's Invitation (110) activate ONLY when carried in the Book! active deck.
  const hasGoldenScales = Boolean(activeSet && activeSet.has(RPS_SCALES_CARD_ID) && ownedCardIds.has(RPS_SCALES_CARD_ID));
  const ownsRulerInvite = ownedCardIds.has(RULER_QUIZ_INVITE_CARD_ID);
  const hasRulerInvite = Boolean(activeSet && activeSet.has(RULER_QUIZ_INVITE_CARD_ID) && ownsRulerInvite);
  const hasTruthSword = ownedCardIds.has(ANTOKIBA_CANON_PRIZE_CARD_ID);
  const accessFacts: LimeiroAccessFacts = {
    ownedCardIds,
    catalogUnlocked: facts?.catalogUnlocked,
    catalogAltUnlocked: facts?.catalogAltUnlocked,
    catalogStereoUnlocked: facts?.catalogStereoUnlocked,
    islandMap: state,
  };
  const rulerSlotsProgress = {
    current: countLimeiroSlotProgress(accessFacts),
    target: RULER_QUIZ_SLOT_TARGET,
    earned: hasEarnedRulersBlessing(accessFacts),
  };

  const rpsStages = buildArenaStageViews("antokiba_rps", state, facts);
  const rpsRecommended = recommendedArenaStage("antokiba_rps", state, facts);
  const rpsEffectiveCleared = effectiveArenaClearedStage("antokiba_rps", state, facts);
  const dodgeballStages = buildArenaStageViews("soufrabi_dodgeball", state, facts);
  const dodgeballRecommended = recommendedArenaStage("soufrabi_dodgeball", state, facts);
  const dodgeballEffectiveCleared = effectiveArenaClearedStage("soufrabi_dodgeball", state, facts);

  const sites: IslandMapSiteView[] = ISLAND_MAP_SITES.map((s) => {
    const discovered = s.unlockEventId ? unlockedSet.has(s.id) : state.unlocked;
    const completed = Boolean(s.achievementId && earnedSet.has(s.achievementId));
    const wins =
      s.id === "antokiba_rps"
        ? state.rps.championships
        : isGenericMinigameSiteId(s.id)
          ? state.minigames[s.id]?.wins || 0
          : 0;
    const activeMatch =
      s.id === "antokiba_rps"
        ? state.rps.activeMatch
        : isGenericMinigameSiteId(s.id)
          ? state.minigames[s.id]?.activeMatch || null
          : null;
    const stageExtras =
      s.id === "antokiba_rps"
        ? { clearedStage: rpsEffectiveCleared, recommendedStage: rpsRecommended, stages: rpsStages }
        : s.id === "soufrabi_dodgeball"
          ? { clearedStage: dodgeballEffectiveCleared, recommendedStage: dodgeballRecommended, stages: dodgeballStages }
          : {};
    return {
      ...s,
      discovered,
      completed,
      wins,
      ...stageExtras,
      activeMatch,
    };
  });

  const discoveredCount = sites.filter((s) => s.status === "minigame" && s.discovered).length;

  return {
    unlocked: state.unlocked,
    unlockedAt: state.unlockedAt,
    discoveredCount,
    totalMinigames: MAP_MINIGAME_SITE_IDS.length,
    sites,
    achievements: ISLAND_MAP_ACHIEVEMENTS.map((a) => ({
      ...a,
      earned: earnedSet.has(a.id),
    })),
    rps: {
      ...state.rps,
      clearedStage: rpsEffectiveCleared,
      championEarned: earnedSet.has(ANTOKIBA_RPS_ACHIEVEMENT_ID),
      currentOpponent: getOpponentForRound(activeRound, activeTotalRounds),
      hasGoldenScales,
      hasInsightBuff: hasGoldenScales,
      stages: rpsStages,
      recommendedStage: rpsRecommended,
    },
    minigames: state.minigames,
    hasTruthSword,
    hasGoldenScales,
    hasInsightBuff: hasGoldenScales,
    hasRulerInvite,
    ownsRulerInvite,
    rulerSlotsProgress,
  };
}
