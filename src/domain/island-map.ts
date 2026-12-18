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
export const LIMEIRO_QUIZ_ROUNDS = 5;
export const ISLAND_MAP_GATE_VERSION = 2;
export const MAP_RETRY_INTERVAL_MS = 10 * 60_000;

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
  ruler_banquet: "limeiro_quiz",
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
    subtitle: "命运风险骰台 · 三连大吉试胆",
    description: "二十面体风险骰子在紫红赌桌上泛着寒光。十九面大吉、一面大凶——携带一次圣骑士护符，连续掷出三轮大吉即可清台夺魁。",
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
    subtitle: "支配者问答盛典 · 五题终极考核",
    description: "云海之上的白石城堡只为真正走遍贪婪之岛的猎人敞开大门。从岛屿冒险、Book! 秘宝到原著秘闻，连续答对五道随机考题即可通过终极考核。",
    artCardId: "110",
    xPct: 50,
    yPct: 16,
    status: "minigame",
    minigameKind: "quiz",
    unlockEventId: "ruler_banquet",
    unlockEventTitle: "利梅罗城堡 · 支配者问答盛典",
    achievementId: "limeiro_quiz_scholar",
    achievementLabel: "利梅罗博学者",
    rewardCardId: "000",
    rewardStereo: true,
    rewardMapExclusive: false,
    rewardSummary: "利梅罗城堡终极礼遇（通关后揭晓）",
    badgeLabel: "问答小游戏",
    actionLabel: "登殿参加支配者问答",
    accent: "pink",
    canonNote: "云海之上的白石殿堂只向真正熟悉贪婪之岛的旅人敞开，连过考官五问便能见证传说中的终极礼遇。",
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
    detail: "在利梅罗城堡支配者问答盛典五题全对折桂",
    siteId: "limeiro_quiz",
    rewardCardId: "000",
    rewardStereo: true,
    rewardMapExclusive: false,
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

/* ---------- 3. Limeiro Castle Quiz Question Bank (24 Adventure & In-Game Questions) ---------- */

export interface LimeiroQuizQuestion {
  id: string;
  question: string;
  options: readonly [{ id: "a"; text: string }, { id: "b"; text: string }, { id: "c"; text: string }];
  answerId: "a" | "b" | "c";
  explanation: string;
}

export const LIMEIRO_QUIZ_BANK: readonly LimeiroQuizQuestion[] = Object.freeze([
  // --- A. 登岛启程与冒险常识 ---
  {
    id: "q_starter_toraemon",
    question: "初登贪婪之岛拆开首包时，陪伴你开启「Book! 工作台」并靠四次元腹袋攒金币的伙伴卡是？",
    options: [
      { id: "a", text: "№ 022 脱拉A梦" },
      { id: "b", text: "№ 035 变色龙猫" },
      { id: "c", text: "№ 060 失物速递" },
    ],
    answerId: "a",
    explanation: "登岛首包固定邂逅「№ 022 脱拉A梦」，放入 Book! 工作台即可随时间攒下金币份额。",
  },
  {
    id: "q_book_call",
    question: "在贪婪之岛里，想要召唤随身集卡册查看指定口袋与出战页，必须喊出哪句口令？",
    options: [
      { id: "a", text: "「Gain!」" },
      { id: "b", text: "「Book!」" },
      { id: "c", text: "「Start!」" },
    ],
    answerId: "b",
    explanation: "喊出「Book!」即可唤出集卡册，「Gain!」则是将卡片解除卡片化还原为实物。",
  },
  {
    id: "q_masadora_shop",
    question: "在贪婪之岛的众多城镇中，唯一能自由采购咒语卡与各类卡包的魔法都市是哪一座？",
    options: [
      { id: "a", text: "安多奇拔" },
      { id: "b", text: "寿富拉比" },
      { id: "c", text: "玛莎多拉" },
    ],
    answerId: "c",
    explanation: "玛莎多拉是岛上的魔法商店之都，小杰与奇犽也在此买咒语卡并跟随比丝姬修行。",
  },
  {
    id: "q_series_reward",
    question: "在猎人通行证的「系列收藏」中，首次集齐任意一个系列的全部卡牌，会获得什么特别回馈？",
    options: [
      { id: "a", text: "获赠 1 张本系列全幅异画卡牌" },
      { id: "b", text: "立刻把该系列卡牌全部清零重抽" },
      { id: "c", text: "强制触发一次炸弹魔遭遇战" },
    ],
    answerId: "a",
    explanation: "首次集齐任意系列全套卡牌，都会获赠 1 张该系列专属全幅异画，装入 Book! 还有主效果加成与双副词条槽。",
  },
  {
    id: "q_blank_map_transform",
    question: "持有「№ 100 空白岛屿地图」时，需要完成多少次岛屿旅途才能将羊皮纸描满、蜕变为「№ 101 详细岛屿地图」？",
    options: [
      { id: "a", text: "3 次旅途" },
      { id: "b", text: "8 次旅途" },
      { id: "c", text: "20 次旅途" },
    ],
    answerId: "b",
    explanation: "带着空白岛屿地图走过 8 次岛屿旅途，地图便会完整显影为「№ 101 详细岛屿地图」，并大幅加快后续旅途推进。",
  },
  {
    id: "q_accompany",
    question: "旅途中想把同伴整队传送至去过的城市，或在猎人对决战前直接绕开对手，可以发动哪张咒语卡？",
    options: [
      { id: "a", text: "№ 1039 同行（Accompany）" },
      { id: "b", text: "№ 1020 赝品（Fake）" },
      { id: "c", text: "№ 1003 防壁（Defensive Wall）" },
    ],
    answerId: "a",
    explanation: "「同行」既能带领同伴全员传送，也能在本游戏的猎人对决战前优雅绕开强劲对手。",
  },

  // --- B. Book! 工作台与秘宝连携 ---
  {
    id: "q_recycle_room",
    question: "当「033 荷尔蒙饼干」「068 长老的精力增强药」等消耗品用空后，在 Book! 中该如何让空瓶慢慢恢复次数？",
    options: [
      { id: "a", text: "放进「№ 036 回收屋」逐步修复（或抽到重复卡补满）" },
      { id: "b", text: "拖进商店直接折价销毁" },
      { id: "c", text: "对着风险骰子连掷三次大凶" },
    ],
    answerId: "a",
    explanation: "用尽的消耗品仍会保留在图鉴与卡册中，放入「№ 036 回收屋」即可随时间修复充能，抽到重复卡也会直接补满。",
  },
  {
    id: "q_if_tv",
    question: "将「№ 024 如果电视」放进 Book! 出战后，每次准备踏上岛屿旅途时会出现什么特别效果？",
    options: [
      { id: "a", text: "把所有卡包价格强制翻倍" },
      { id: "b", text: "提前预告本轮频道类型，并允许每轮免费换台 1 次" },
      { id: "c", text: "跳过所有奇遇直接回到登岛注册页" },
    ],
    answerId: "b",
    explanation: "「如果电视」能提前切入频道预告（福缘/波折/猎人交锋），不满意时还能按遥控器免费换台一次。",
  },
  {
    id: "q_chameleon_cat",
    question: "在 Book! 出战编组中，「№ 035 变色龙猫」除了多提供 1 页容量外，还能复制哪一类伙伴的能力？",
    options: [
      { id: "a", text: "另一张出战的被动/光环类伙伴（不可复制工作台主动卡）" },
      { id: "b", text: "商店货架上尚未解锁的立体全幅包" },
      { id: "c", text: "对决中对手手里的任意咒语卡" },
    ],
    answerId: "a",
    explanation: "变色龙猫兼具扩页与拟态之力，专门复制 Book! 中另一张出战被动/光环卡的效果，但不复制工作台主动卡。",
  },
  {
    id: "q_levitation_stone",
    question: "指定口袋卡「№ 080 浮游石」放进 Book! 出战后，在什么时候会让部分出战卡免占页数？",
    options: [
      { id: "a", text: "仅在午夜零点整的 1 分钟内" },
      { id: "b", text: "白天日间时段（此时可轻盈托起额外出战卡）" },
      { id: "c", text: "只有在钱包金币恰好为 0 时" },
    ],
    answerId: "b",
    explanation: "「浮游石」随昼夜律动生效，日间能托起出战卡省出宝贵页数；入夜回落后则需留意出战页是否超页。",
  },
  {
    id: "q_photo_studio",
    question: "刚刚靠一次丰厚收获赚进一大笔金币，想在 Book! 工作台里把这笔高光收益按比例再复刻一次，要找哪张卡？",
    options: [
      { id: "a", text: "№ 056 回忆照相馆" },
      { id: "b", text: "№ 004 美肌温泉" },
      { id: "c", text: "№ 021 骷髅眼镜" },
    ],
    answerId: "a",
    explanation: "「回忆照相馆」会记下你的近期单次高光金币收益，冷却就绪后即可按下快门按比例复刻入账。",
  },
  {
    id: "q_luck_passbook",
    question: "哪一张指定口袋卡会为你开启「奇运」累计条，令开包攒满 100 幸运时必出高阶或全幅异画？",
    options: [
      { id: "a", text: "№ 013 幸运存折" },
      { id: "b", text: "№ 073 黑暗翡翠" },
      { id: "c", text: "№ 060 失物速递" },
    ],
    answerId: "a",
    explanation: "收录「№ 013 幸运存折」后便会唤醒奇运系统；每次开包持续累积幸运，触顶 100 时迎来高阶/全幅保底爆发。",
  },
  {
    id: "q_book_overcapacity",
    question: "当你在 Book! 出战页里放进了超过当前页数上限的卡牌，多出页数限制的末尾卡牌会处于什么状态？",
    options: [
      { id: "a", text: "自动升级为 SS 级全幅卡" },
      { id: "b", text: "超页休眠暂未生效，调整回页数上限内即可重新激活" },
      { id: "c", text: "立即被没收并扣除全部金币" },
    ],
    answerId: "b",
    explanation: "Book! 会严格按当前可用页数激活前排卡牌，超出页数的末尾卡会标记为「超页未生效」，不会丢失卡牌。",
  },
  {
    id: "q_lost_parcel",
    question: "在 Book! 工作台中签收「№ 060 失物速递」的包裹时，可以在哪三种失物之间自由挑一件？",
    options: [
      { id: "a", text: "卡册遗失包裹、蜡封咒语卷轴、失落旅人钱袋" },
      { id: "b", text: "石头、剪刀、布" },
      { id: "c", text: "基础包、全幅包、立体全幅包" },
    ],
    answerId: "a",
    explanation: "「失物速递」每份充能都允许你在找回低中阶未收录卡、拾回实用咒语卡或拆取金币酬谢之间按需三选一。",
  },
  {
    id: "q_capricious_genie",
    question: "在 Book! 工作台中向「№ 015 任性魔神」许愿时，他允许你在哪三大心愿方向中择一实现？",
    options: [
      { id: "a", text: "稀有卡包、指定卡牌、财富金币" },
      { id: "b", text: "更改昵称、切换语言、重置存档" },
      { id: "c", text: "增加对手血量、清空背包、跳过商店" },
    ],
    answerId: "a",
    explanation: "魔神充能就绪后可任选卡包、缺失指定卡或含出战加成的金币礼金，是中后期补全图鉴的强力引擎。",
  },

  // --- C. 风险骰子、护符与猎人对决 ---
  {
    id: "q_risk_dice",
    question: "二十面体指定口袋卡「№ 025 风险骰子」上，一共有多少面大吉与多少面大凶？",
    options: [
      { id: "a", text: "10 面大吉、10 面大凶" },
      { id: "b", text: "19 面大吉、1 面大凶" },
      { id: "c", text: "18 面大吉、2 面大凶" },
    ],
    answerId: "b",
    explanation: "风险骰子共有 19 面大吉与 1 面大凶——只要避开那一面骷髅大凶，奇运便会节节攀升。",
  },
  {
    id: "q_paladin_necklace",
    question: "把「№ 084 圣骑士的首饰」放进 Book! 生效后，在多利亚斯风险骰子与猎人对决中会触发哪两重护佑？",
    options: [
      { id: "a", text: "自动反弹风险骰子「大凶」，且对决「防壁」升级为「反射」" },
      { id: "b", text: "让所有卡包永久免费且不再消耗金币" },
      { id: "c", text: "让风险骰子变成 20 面全是大凶" },
    ],
    answerId: "a",
    explanation: "圣骑士的首饰能化险为夷：投出大凶时自动弹开诅咒，还能在对决里将普通防壁强化为反制对手的反射。",
  },
  {
    id: "q_dark_jade",
    question: "尚未装备圣骑士的首饰时，哪张指定口袋卡能在你遭遇大凶厄运时「转凶为财」替你护航？",
    options: [
      { id: "a", text: "№ 073 黑暗翡翠" },
      { id: "b", text: "№ 065 魔女的回春药" },
      { id: "c", text: "№ 004 美肌温泉" },
    ],
    answerId: "a",
    explanation: "「№ 073 黑暗翡翠」专门替佩戴者承受灾祸并将其转化为意外之财，是风险骰台的另一道保险。",
  },
  {
    id: "q_secret_cloak",
    question: "旅途中突然遭遇陌生猎人亮牌挑战，除了使用咒语卡「同行」，装备哪张指定口袋卡也能直接隐身绕开？",
    options: [
      { id: "a", text: "№ 095 秘密斗篷" },
      { id: "b", text: "№ 083 真实之剑" },
      { id: "c", text: "№ 022 脱拉A梦" },
    ],
    answerId: "a",
    explanation: "把「№ 095 秘密斗篷」放入 Book! 出战，遭遇猎人时即可直接选择隐身绕开，零消耗避战。",
  },
  {
    id: "q_defensive_wall",
    question: "进入猎人对决回合后，想要立刻挡下对手的下一次抢夺或攻击，应该从手牌里施放哪张咒语卡？",
    options: [
      { id: "a", text: "№ 1003 防壁" },
      { id: "b", text: "№ 1005 磁力" },
      { id: "c", text: "№ 1031 解析" },
    ],
    answerId: "a",
    explanation: "「防壁」是猎人对决中最稳妥的防御咒语，若 Book! 中还激活了 084 圣骑士的首饰，更会升级为「反射」。",
  },
  {
    id: "q_insight_buff",
    question: "在安多奇拔每日猜拳大会的宗师巅峰赛中，想要一路过关斩将击败拳王刚铁，需要连续击败几位对手？",
    options: [
      { id: "a", text: "3 位对手" },
      { id: "b", text: "5 位对手" },
      { id: "c", text: "8 位对手（预赛直至决赛）" },
    ],
    answerId: "c",
    explanation: "安多奇拔猜拳大会分为初级 5 轮、进阶 7 轮与宗师 8 轮；若在 Book! 出战页携带「011 黄金天秤」，还能感应除最终轮外的出招倾向！",
  },

  // --- D. 贪婪之岛原著与地标秘闻 ---
  {
    id: "q_truth_sword_rule",
    question: "按照卡片设定，手持「№ 083 真实之剑」如果一刀斩中了『真实之物』，会发生什么？",
    options: [
      { id: "a", text: "真品会化作两倍金币" },
      { id: "b", text: "剑刃会当场碎裂，入鞘一天后再生" },
      { id: "c", text: "直接触发咒语卡「离开」" },
    ],
    answerId: "b",
    explanation: "真实之剑专斩虚假之物；若误斩真实之物，剑刃会立刻碎裂并在归鞘 1 天后再生。",
  },
  {
    id: "q_soufrabi_dodgeball_rule",
    question: "在港城寿富拉比的灯塔躲避球场挑战守关人磊札时，面对飞来的各类念力球该如何破局反杀？",
    options: [
      { id: "a", text: "站原地不动硬吃所有红紫魔球" },
      { id: "b", text: "走位与瞬步躲开红紫魔球，迎击金色机会球接杀反轰" },
      { id: "c", text: "对着球场大喊「Book!」把排球收进卡册" },
    ],
    answerId: "b",
    explanation: "红/紫魔球需要灵活走位或瞬步闪避，只有迎上发光的金色机会球才能完美接杀并反轰磊札！",
  },
  {
    id: "q_angel_breath",
    question: "在贪婪之岛中，传说只现身一次、一口愈息就能治愈致命伤势与不治之症的 SS 级神卡是？",
    options: [
      { id: "a", text: "№ 017 大天使的气息" },
      { id: "b", text: "№ 065 魔女的回春药" },
      { id: "c", text: "№ 004 美肌温泉" },
    ],
    answerId: "a",
    explanation: "№ 017「大天使的气息」只现身一次，一口愈息即可治愈一切致命伤与绝症。",
  },
]);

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
    Math.min(8, int(obj.totalRounds, siteId === "limeiro_quiz" ? LIMEIRO_QUIZ_ROUNDS : 3)),
  );
  const stage =
    obj.stage != null
      ? clampArenaStage(obj.stage, 1)
      : siteId === "soufrabi_dodgeball"
        ? inferDodgeballStageFromTotalRounds(totalRounds)
        : 1;
  const round = Math.max(1, Math.min(totalRounds, int(obj.round, 1)));
  const questionIds = Array.isArray(obj.questionIds) ? obj.questionIds.map(String).slice(0, 8) : [];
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
        doneStories.has("story_limeiro_quiz") ||
        earned.has("limeiro_quiz_scholar") ||
        Boolean(rec && (rec.plays > 0 || rec.wins > 0 || rec.activeMatch));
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
  }: {
    now?: number;
    random?: () => number;
    retry?: MapRetryRequest & { stage?: MapArenaStage };
    coins?: number;
    stage?: MapArenaStage;
    facts?: MapArenaFactsInput | null;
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
    shieldAvailable: siteId === "dorias_casino",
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
    if (choice !== "safe_roll" && choice !== "bold_roll") {
      throw new Error("请选择掷骰方式");
    }
    const r = Math.min(0.999999, Math.max(0, Number(random()) || 0));
    const face = Math.floor(r * 20) + 1;
    const isCurse = face === 20;
    const stageLabel = `第 ${match.round} 掷`;
    const choiceLabel = useShield ? "携护符掷骰" : "纯胆识掷骰";
    if (!isCurse) {
      passedRound = true;
      roundLog = {
        round: match.round,
        stageLabel,
        choiceLabel,
        outcome: "win",
        rollValue: face,
        detail: `二十面体停在「大吉 · ${face} 号面」！满堂喝彩，筹码节节攀升！`,
      };
    } else if (useShield) {
      match.shieldAvailable = false;
      stayedSameRound = true;
      roundLog = {
        round: match.round,
        stageLabel,
        choiceLabel,
        outcome: "shielded",
        rollValue: 20,
        detail: "骷髅面「大凶」现身一瞬，圣骑士护符碎光弹开了厄运！本轮无损重掷！",
      };
    } else {
      passedRound = false;
      roundLog = {
        round: match.round,
        stageLabel,
        choiceLabel,
        outcome: "lose",
        rollValue: 20,
        detail: "紫黑骷髅「大凶」翻面！筹码清零，里克奇耸耸肩：「二十面骰子就是这么刺激，再来一局？」",
      };
    }
  } else {
    // limeiro_quiz
    const qid = match.questionIds[match.round - 1] || LIMEIRO_QUIZ_BANK[match.round - 1].id;
    const q = LIMEIRO_QUIZ_BANK.find((item) => item.id === qid) || LIMEIRO_QUIZ_BANK[0];
    const picked = q.options.find((o) => o.id === choice);
    if (!picked) throw new Error("请选择一个答案");
    passedRound = picked.id === q.answerId;
    roundLog = {
      round: match.round,
      stageLabel: `第 ${match.round} 题`,
      choiceLabel: picked.text,
      outcome: passedRound ? "win" : "lose",
      detail: passedRound ? `回答正确！${q.explanation}` : `惜败！正确答案解析：${q.explanation}`,
    };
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
      reward = {
        firstTimeChampion: true,
        firstClearForStage: true,
        achievementId: achId,
        canonCardId: cardId,
        canonCardVariant: "alt",
        stereoCardId: site.rewardStereo ? cardId : null,
        bonusCoinsForExisting: alreadyHasAlt ? 80 : 0,
        coins: alreadyHasAlt ? 80 : 0,
      };
    } else {
      reward = {
        firstTimeChampion: false,
        firstClearForStage: false,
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
  // Golden Scales (011) activates ONLY when actively carried in the Book! active deck.
  const hasGoldenScales = Boolean(activeSet && activeSet.has(RPS_SCALES_CARD_ID) && ownedCardIds.has(RPS_SCALES_CARD_ID));
  const hasTruthSword = ownedCardIds.has(ANTOKIBA_CANON_PRIZE_CARD_ID);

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
  };
}
