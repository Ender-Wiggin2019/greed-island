/* ============================================================================
 * GREED ISLAND v2 — 13 Secret Island Landmarks & 3-Stage Designated Trials
 *
 * Pure shared domain module (zero DOM, zero Node-only APIs) powering:
 *   1. Mysterious, guaranteed ONE-TIME Journey discovery for all 13 non-map
 *      event-exclusive Designated Cards (zero upfront spoiler guides or codex
 *      checklists — encountering a secret landmark feels like an Easter egg!).
 *   2. Permanent Island Map landmark unlock on discovery (whether you win OR
 *      lose the first encounter!), complete with the standard 10-minute Map
 *      cooldown (`TRIAL_RETRY_INTERVAL_MS`) + optional themed paid rematch.
 *   3. 3-Difficulty Trial Ladder per Secret Landmark:
 *        - Stage 1 (初级试炼): Unlocked on Journey discovery -> Normal card
 *        - Stage 2 (进阶试炼): Clear Stage 1 + collection milestone -> Full-Art (alt)
 *        - Stage 3 (宗师试炼): Clear Stage 2 + endgame milestone -> 3D Stereo Full-Art (stereo)
 *      Normal, Full-Art, and 3D Stereo finishes of all 15 event-exclusive cards
 *      are strictly exclusive to their island games (never drop from packs!).
 *   4. Concrete, meaningful themed rewards/effects on clear (coins, luck,
 *      growth EXP, tactical spells, or journey charge) so every encounter and
 *      revisit has tangible gameplay value.
 *
 * Zero Unicode emojis, zero "J" currency labels, zero banned mobile slang.
 * ============================================================================ */

import { RESERVED_EVENT_CARD_IDS } from "../pack-ladder.js";
import type { MainStoryFacts } from "./event-engine.ts";
import { MAP_RETRY_INTERVAL_MS } from "./island-map.ts";

export type DesignatedTrialTier = "early" | "mid" | "late" | "endgame";
export type DesignatedTrialStage = 1 | 2 | 3;
export type DesignatedRewardVariant = "normal" | "alt" | "stereo";

export type DesignatedTrialGameKind =
  | "gold_dust"
  | "zetsu_stalk"
  | "moth_catch"
  | "prism_align"
  | "pond_reel"
  | "mimic_spot"
  | "nursery_rush"
  | "postcard_memory"
  | "cave_path"
  | "gem_loupe"
  | "manor_parry"
  | "genie_audit";

export interface DesignatedTrialConcreteEffect {
  /** Base coins granted on clear (strictly below paid retryCost to prevent loops). */
  coins: number;
  /** Luck bonus granted on clear. */
  luck?: number;
  /** Growth EXP granted to 1 random active Book! growth card (or all non-maxed if expAll). */
  exp?: number;
  expAll?: boolean;
  /** Optional pool of tactical spell IDs (1 random spell granted on clear). */
  spellPool?: readonly string[];
  /** Optional Journey EventGauge charge points granted on clear. */
  gaugeBoost?: number;
  /** Short player-facing summary of this landmark's concrete effect. */
  summary: string;
}

export interface DesignatedTrialStageUnlock {
  stage: 2 | 3;
  uniqueOwned: number;
  label: string;
}

export interface DesignatedTrialSpec {
  id: string;
  order: number;
  cardId: string;
  cardNumber: string;
  tier: DesignatedTrialTier;
  tierLabel: string;
  /** Secret landmark name revealed once discovered on Journey & Map. */
  landmarkName: string;
  /** Region tag shown on Map card & Trial Modal header. */
  region: string;
  /** Atmospheric encounter title (zero card-name spoilers before clearing Stage 1). */
  rumorTitle: string;
  /** Rich story intro displayed on the Trial Modal before starting the minigame. */
  storyIntro: string;
  /** Concrete 1-line playable control summary shown inside the trial modal. */
  mechanicTitle: string;
  mechanicHint: string;
  /** Stage-specific difficulty subtitles shown when choosing Stage 1 / 2 / 3. */
  stageHints: readonly [string, string, string];
  gameKind: DesignatedTrialGameKind;
  accent: "sun" | "sea" | "leaf" | "coral" | "violet" | "sky" | "pink";
  /** Optional thematic card/spell whose ownership grants a helpful non-consumed perk. */
  perkCardId: string;
  perkLabel: string;
  /** Paid rematch rule during the 10-minute Map cooldown (cost > repeat reward value). */
  retryCost: number;
  retryLabel: string;
  /** Concrete gameplay effect triggered when winning this landmark's trial. */
  winEffect: DesignatedTrialConcreteEffect;
  /** Unlock gates for Stage 2 (Full-Art) and Stage 3 (3D Stereo Full-Art). */
  stage2Unlock: DesignatedTrialStageUnlock;
  stage3Unlock: DesignatedTrialStageUnlock;
  victoryLine: string;
  retryLine: string;
  /** Guaranteed Journey progression trigger predicate (1-time discovery). */
  qualifies: (facts: DesignatedTrialFacts) => boolean;
}

export interface DesignatedTrialRecord {
  discoveredAt: number | null;
  clearedStage: 0 | 1 | 2 | 3;
  lastFinishedAt: number | null;
  plays: number;
  wins: number;
}

export interface DesignatedTrialActiveAttempt {
  trialId: string;
  stage: DesignatedTrialStage;
  startedAt: number;
  fromJourney: boolean;
}

export interface DesignatedTrialsState {
  /** One-time journey discoveries already triggered (never re-trigger in Journey). */
  discovered: string[];
  /** Trials cleared at least once (clearedStage >= 1; kept for legacy compatibility). */
  completed: string[];
  /** Per-landmark 3-stage clearance & 10-minute Map cooldown records. */
  records: Record<string, DesignatedTrialRecord>;
  /** eventsDone snapshot after the most recent trial triggered (ensures breathing room). */
  lastTriggeredAtEvents: number | null;
  /** Active trial triggered from Journey awaiting win, fail, or postpone. */
  pendingTrialId: string | null;
  /** True only when pendingTrialId was launched by consuming a Journey gauge trigger. */
  pendingFromJourney: boolean;
  /** Stage currently queued for pendingTrialId (defaults to 1). */
  pendingStage: DesignatedTrialStage;
  /** Live in-progress attempt (Journey or Map) awaiting settlement. */
  activeAttempt: DesignatedTrialActiveAttempt | null;
}

export interface DesignatedTrialFacts {
  uniqueOwned: number;
  slotOwned: number;
  altOwned: number;
  eventsDone: number;
  ownedCardIds?: ReadonlySet<string>;
  catalogUnlocked?: readonly string[];
  catalogAltUnlocked?: readonly string[];
  catalogStereoUnlocked?: readonly string[];
}

export type TrialFactsInput = Partial<Omit<MainStoryFacts, "ownedCardIds">> & Partial<DesignatedTrialFacts>;

export interface DesignatedTrialStageView {
  stage: DesignatedTrialStage;
  label: string;
  rewardVariant: DesignatedRewardVariant;
  rewardLabel: string;
  difficultyHint: string;
  unlocked: boolean;
  cleared: boolean;
  unlockReason: string | null;
  progressValue: number;
  progressTarget: number;
}

export interface DesignatedTrialRetryOffer {
  cost: number;
  label: string;
  freeAt: number;
  retryFinishedAt: number;
}

export interface DesignatedTrialMapEntryView {
  id: string;
  order: number;
  cardId: string;
  cardNumber: string;
  tier: DesignatedTrialTier;
  tierLabel: string;
  landmarkName: string;
  region: string;
  rumorTitle: string;
  mechanicTitle: string;
  gameKind: DesignatedTrialGameKind;
  accent: DesignatedTrialSpec["accent"];
  clearedStage: 0 | 1 | 2 | 3;
  plays: number;
  wins: number;
  lastFinishedAt: number | null;
  retryOffer: DesignatedTrialRetryOffer | null;
  recommendedStage: DesignatedTrialStage;
  hasNewRewardAvailable: boolean;
  winEffectSummary: string;
  stages: DesignatedTrialStageView[];
}

export interface DesignatedTrialLaunchView {
  id: string;
  cardId: string;
  cardNumber: string;
  tier: DesignatedTrialTier;
  tierLabel: string;
  landmarkName: string;
  region: string;
  rumorTitle: string;
  location: string;
  storyIntro: string;
  mechanicTitle: string;
  mechanicHint: string;
  gameKind: DesignatedTrialGameKind;
  accent: DesignatedTrialSpec["accent"];
  stage: DesignatedTrialStage;
  stageLabel: string;
  difficultyHint: string;
  rewardVariant: DesignatedRewardVariant;
  rewardLabel: string;
  firstClearForStage: boolean;
  clearedStage: 0 | 1 | 2 | 3;
  stages: DesignatedTrialStageView[];
  winEffectSummary: string;
  perkActive: boolean;
  perkLabel: string;
  victoryLine: string;
  retryLine: string;
  retryOffer: DesignatedTrialRetryOffer | null;
  alreadyCompleted: boolean;
  isFirstEverTrial: boolean;
  fromJourney: boolean;
}

export interface TrialRetryRequest {
  expectedCost?: number;
  retryFinishedAt?: number;
}

export const TRIAL_MIN_JOURNEY_GAP = 1;
export const TRIAL_RETRY_INTERVAL_MS = MAP_RETRY_INTERVAL_MS; // 10 minutes, identical to Map arenas!
export const TRIAL_DEFEAT_CONSOLATION_LUCK = 3;

export const STAGE_META: Readonly<Record<DesignatedTrialStage, { label: string; rewardVariant: DesignatedRewardVariant; rewardLabel: string }>> =
  Object.freeze({
    1: { label: "初级试炼", rewardVariant: "normal", rewardLabel: "普通指定卡" },
    2: { label: "进阶试炼", rewardVariant: "alt", rewardLabel: "全幅异画" },
    3: { label: "宗师试炼", rewardVariant: "stereo", rewardLabel: "立体全幅" },
  });

/* ---------- 13 Secret Island Landmarks & Trials ---------- */

export const DESIGNATED_CARD_TRIALS: readonly DesignatedTrialSpec[] = Object.freeze([
  // --- TIER 1: 前期启程 (4 A-Rank Secret Landmarks) ---
  {
    id: "trial_046_gold_dust",
    order: 1,
    cardId: "046",
    cardNumber: "046",
    tier: "early",
    tierLabel: "林荫秘境",
    landmarkName: "沐金阁",
    region: "林荫静巷",
    rumorTitle: "门窗紧闭的沐金小屋",
    storyIntro: "林荫巷尾立着一栋门窗紧闭的木屋，柔光之中飘散着细密温润的金色微尘与三连金珠丝带。轻柔拂过收集它们，但切莫胡乱猛划惊起风声或触碰暗红波纹吓到怕生的屋主。",
    mechanicTitle: "拾光拂金 · 三波轻柔收尘",
    mechanicHint: "轻缓划过或点触飘落金尘与三连金珠丝带攒满目标；切勿胡乱猛划拉满「惊风度」或触碰暗红惊扰波纹。",
    stageHints: [
      "初级 · 32 秒内历经三波金雾收集 24 克金粉，容错 3 次",
      "进阶 · 30 秒内收集 36 克金粉，三连金珠丝带与高频波纹齐现，容错 2 次",
      "宗师 · 28 秒内收集 48 克金粉，疾风金雨与严苛风速判定，容错 2 次",
    ],
    gameKind: "gold_dust",
    accent: "sun",
    perkCardId: "048",
    perkLabel: "已收录「香气少女」· 柔光判定区加宽且惊风上限提高",
    retryCost: 50,
    retryLabel: "送一盏桂花蜜茶",
    winEffect: { coins: 25, luck: 6, summary: "金币 +25 · 奇运 +6" },
    stage2Unlock: { stage: 2, uniqueOwned: 32, label: "收录 32 种非咒语卡" },
    stage3Unlock: { stage: 3, uniqueOwned: 52, label: "收录 52 种非咒语卡" },
    victoryLine: "温热的水雾中门扉轻轻拉开，少女红着脸递出那张流光溢彩的指定口袋卡。",
    retryLine: "窗帘猛地拉紧了——这次秘境已铭刻在你的岛屿地图上，休整片刻随时再来拜访吧。",
    qualifies: (f) => f.uniqueOwned >= 12 && f.eventsDone >= 3,
  },
  {
    id: "trial_053_white_beetle",
    order: 2,
    cardId: "053",
    cardNumber: "053",
    tier: "early",
    tierLabel: "幽林秘境",
    landmarkName: "幽林巨巢",
    region: "黄昏步道",
    rumorTitle: "暮色虫巢的潜行追踪",
    storyIntro: "巨大的虫巢在暮色里归于寂静，唯有通体雪白的虫王独自缓缓踱步出巢。趁它放松时按住潜行贴近，一旦触角颤动回望，立刻松手施展「绝」彻底收敛气息！",
    mechanicTitle: "黄昏绝息 · 潜行捕虫",
    mechanicHint: "在日落倒计时结束前按住潜行贴近虫王；见触角颤动立刻松手施展「绝」屏息，提防假动作与突袭回望！",
    stageHints: [
      "初级 · 28 秒限时，多轮潜行追踪与急转回望，允许暴露 2 次",
      "进阶 · 25 秒限时，虫王加入假动作回眸与短预警，允许暴露 2 次",
      "宗师 · 22 秒极限限时，高敏暴怒扫视，一步踏错即功亏一篑（容错 1 次）",
    ],
    gameKind: "zetsu_stalk",
    accent: "leaf",
    perkCardId: "1033",
    perkLabel: "已收录「紧贴」· 触角预警时间延长",
    retryCost: 55,
    retryLabel: "撒一把捕虫蜜饵",
    winEffect: { coins: 25, exp: 2, summary: "金币 +25 · 随机出战成长卡经验 +2" },
    stage2Unlock: { stage: 2, uniqueOwned: 35, label: "收录 35 种非咒语卡" },
    stage3Unlock: { stage: 3, uniqueOwned: 55, label: "收录 55 种非咒语卡" },
    victoryLine: "你在它毫无防备的一瞬稳稳合拢双掌，雪白虫王收起鞘翅化作卡片！",
    retryLine: "念气漏出一丝，白影振翅溜回巢口——「幽林巨巢」已记入你的岛屿地图，冷却后可再赴潜行！",
    qualifies: (f) => f.uniqueOwned >= 16 && f.eventsDone >= 5,
  },
  {
    id: "trial_054_phoenix_moth",
    order: 3,
    cardId: "054",
    cardNumber: "054",
    tier: "early",
    tierLabel: "月夜秘境",
    landmarkName: "老橡树林",
    region: "月华林间",
    rumorTitle: "古树月夜的金色虫蛹",
    storyIntro: "深夜林间微风拂过，金色虫蛹悄然裂开，一对如星河流淌的翅膀在月光下划出八字轨迹。看准金色真蝶穿过瞬移月华环的一瞬果断撒网，切莫被淡紫幻影蝶惑乱节奏！",
    mechanicTitle: "月光捕网 · 瞬移月环截光",
    mechanicHint: "瞄准金色真蝶穿过月华聚焦环的一瞬撒网（空网需 0.8 秒收网重整）；避开淡紫「幻影」假蝶，后段月环还会瞬移换位！",
    stageHints: [
      "初级 · 34 秒内截获 5 道鳞粉，后段开启瞬移月环与幻影蝶（容错 3 次）",
      "进阶 · 32 秒内截获 7 道鳞粉，全程瞬移月环与幻影蝶干扰（容错 3 次）",
      "宗师 · 30 秒内截获 9 道鳞粉，漂移月环与双轨高速蝶舞（容错 2 次）",
    ],
    gameKind: "moth_catch",
    accent: "sun",
    perkCardId: "011",
    perkLabel: "已收录「黄金天秤」· 月华聚焦环扩大",
    retryCost: 55,
    retryLabel: "点一盏月露捕虫灯",
    winEffect: { coins: 20, luck: 12, summary: "金币 +20 · 奇运 +12" },
    stage2Unlock: { stage: 2, uniqueOwned: 38, label: "收录 38 种非咒语卡" },
    stage3Unlock: { stage: 3, uniqueOwned: 58, label: "收录 58 种非咒语卡" },
    victoryLine: "璀璨的金色鳞粉在掌心凝结成流光卡面，整片林地仿佛都被点亮了！",
    retryLine: "差了半拍，凤蝶轻盈绕过月环——「老橡树林」已记入地图，稍后可再来守候月夜！",
    qualifies: (f) => f.uniqueOwned >= 20 && f.eventsDone >= 7,
  },
  {
    id: "trial_079_rainbow_diamond",
    order: 4,
    cardId: "079",
    cardNumber: "079",
    tier: "early",
    tierLabel: "星灯秘境",
    landmarkName: "棱镜工坊",
    region: "星灯广场",
    rumorTitle: "广场灯火前的七彩棱镜",
    storyIntro: "星灯广场即将亮灯，紧张得说不出话的青年捧着戒托向你求助。在星灯倒计时结束前，依次旋转棱镜连续打通三幕渐进折射光路，让日光贯通钻戒核心织出完整七彩虹桥！",
    mechanicTitle: "七彩棱镜 · 三幕折射合光",
    mechanicHint: "在限时内依次打通 3 幕递增棱镜光路（支持键盘 1~4 键旋转）；后两幕增至 4 枚棱镜与联动镜架！",
    stageHints: [
      "初级 · 48 秒内连破 3 幕光路（3 镜引路 → 4 镜折跃 → 4 镜深织），不限步数",
      "进阶 · 42 秒内连破 3 幕光路（6 档切面与终幕联动镜架），每幕限 16 步",
      "宗师 · 38 秒极限连破 3 幕光路（全 6 档精密联动折射），每幕限 14 步",
    ],
    gameKind: "prism_align",
    accent: "pink",
    perkCardId: "075",
    perkLabel: "已收录「变色石」· 棱镜对准亮起微光且星灯延时 +6 秒",
    retryCost: 55,
    retryLabel: "请工匠重校镜架",
    winEffect: { coins: 25, luck: 8, summary: "金币 +25 · 奇运 +8" },
    stage2Unlock: { stage: 2, uniqueOwned: 40, label: "收录 40 种非咒语卡" },
    stage3Unlock: { stage: 3, uniqueOwned: 60, label: "收录 60 种非咒语卡" },
    victoryLine: "七道虹光贯通广场，恋人含泪点头！青年激动地把珍稀卡片郑重托付给你！",
    retryLine: "折射光偏了几度——「棱镜工坊」已记入地图，稍后可回来重新对焦！",
    qualifies: (f) => f.uniqueOwned >= 24 && f.eventsDone >= 9,
  },

  // --- TIER 2: 中期探索 (3 S-Rank Secret Landmarks) ---
  {
    id: "trial_008_wondrous_pond",
    order: 5,
    cardId: "008",
    cardNumber: "008",
    tier: "mid",
    tierLabel: "秘池奇境",
    landmarkName: "山涧秘池",
    region: "苍蓝溪谷",
    rumorTitle: "银波荡漾的山涧秘池",
    storyIntro: "隐蔽山谷中卧着一汪翡翠秘池，池中银鱼一旦跃出水面便会在翌日成倍繁衍。握紧钓竿，按住抬升绿色浮标、松手下沉，稳稳框住灵动银鱼拉满收线槽！",
    mechanicTitle: "秘池控漂 · 三段拉力搏鱼",
    mechanicHint: "在限时内长按水域或按钮牵引光网框住银鱼完成三段搏斗；突破 35% 与 70% 时鱼王将翻腾逆转水流，趁力竭泛金光猛拉进度！",
    stageHints: [
      "初级 · 36 秒限时三段搏鱼，含两次鱼王翻腾，控漂光网宽裕",
      "进阶 · 33 秒限时三段搏鱼，高频冲刺变向与收窄光网",
      "宗师 · 30 秒极限三段搏鱼，疾速暗流翻腾与极窄控漂光网",
    ],
    gameKind: "pond_reel",
    accent: "sea",
    perkCardId: "032",
    perkLabel: "已收录「大丰收之树」· 控鱼浮标区加长",
    retryCost: 60,
    retryLabel: "撒一捧秘制鱼饵",
    winEffect: { coins: 25, exp: 2, summary: "金币 +25 · 随机出战成长卡经验 +2" },
    stage2Unlock: { stage: 2, uniqueOwned: 48, label: "收录 48 种非咒语卡" },
    stage3Unlock: { stage: 3, uniqueOwned: 66, label: "收录 66 种非咒语卡" },
    victoryLine: "水花四溅，通体透亮的银鱼跃入竹篓，清澈池水瞬间凝成指定卡片！",
    retryLine: "鱼线一松，银鱼甩尾潜回深水——「山涧秘池」已记入地图，稍后可再来抛竿！",
    qualifies: (f) => f.uniqueOwned >= 29 && f.eventsDone >= 11,
  },
  {
    id: "trial_035_chameleon_cat",
    order: 6,
    cardId: "035",
    cardNumber: "035",
    tier: "mid",
    tierLabel: "竹林奇境",
    landmarkName: "迷雾竹林",
    region: "风铃小径",
    rumorTitle: "迷雾竹林里的拟态地洞",
    storyIntro: "竹林深处的稀世幻兽钻进了纵横交错的林间地洞，还会混同刺栗球与林蛙一同冒头！滑动「凝」念眼视界圈扫过冒头的拟态雾团（或按空格释放全图透视），认清真身立刻敲击捕获！",
    mechanicTitle: "凝眼打地鼠 · 迷雾破幻捕获",
    mechanicHint: "移动光标或手指用「凝」视界圈扫清洞口伪装（也可按空格释放全图「凝」扫描），认出 035 变色龙猫真身火速点击捕获，切莫误敲刺栗/林蛙假影或乱拍空洞！",
    stageHints: [
      "初级 · 36 秒内捕获 10 次，每次 2 洞同冒，宽幅「凝」视界，容错 3 次",
      "进阶 · 34 秒内捕获 14 次，3 洞同冒且出现 +2 金猫与尾声疾风加时，容错 3 次",
      "宗师 · 32 秒内捕获 18 次，3~4 洞高速齐冒与收窄「凝」视界，容错 2 次",
    ],
    gameKind: "mimic_spot",
    accent: "leaf",
    perkCardId: "1002",
    perkLabel: "已收录「偷窥」·「凝」视界大幅加宽且全图扫描冷却缩短 35%",
    retryCost: 60,
    retryLabel: "摇响引猫风铃",
    winEffect: { coins: 20, spellPool: ["1002", "1003", "1039"], summary: "金币 +20 · 获赠 1 张战术咒语卡" },
    stage2Unlock: { stage: 2, uniqueOwned: 50, label: "收录 50 种非咒语卡" },
    stage3Unlock: { stage: 3, uniqueOwned: 68, label: "收录 68 种非咒语卡" },
    victoryLine: "灌木后探出毛茸茸的小脑袋，幻兽心服口服地蹭了蹭你的掌心，化为指定卡片！",
    retryLine: "一阵风铃轻响，它又化作树影溜走了——「迷雾竹林」已记入地图，冷却后可再来识破它！",
    qualifies: (f) => f.uniqueOwned >= 34 && f.eventsDone >= 13,
  },
  {
    id: "trial_099_maid_panda",
    order: 7,
    cardId: "099",
    cardNumber: "099",
    tier: "mid",
    tierLabel: "晴空小镇",
    landmarkName: "阳光托儿所",
    region: "木屋院落",
    rumorTitle: "忙翻天的阳光托儿所",
    storyIntro: "阳光托儿所迎来最忙的午间高峰！黑白大管家必须在摇篮区、晾衣竹竿区、米粥灶台区三线飞奔——一边安抚萌娃并抢抓半空飞舞的玩具，一边抢在雷雨前速收晾衣，还要把灶台火候稳稳控在黄金温区！",
    mechanicTitle: "熊猫大管家 · 三线手忙脚乱",
    mechanicHint: "点击三区（或按 1/2/3、A/S/D 键）令熊猫飞奔救场：左区摇篮安抚并接住飞来玩具，中区雷雨前速收晾衣，右区于黄金温区搅锅盛粥，将满意度拉满 100%！",
    stageHints: [
      "初级 · 36 秒内将满意度拉满 100%，单波阵雨与舒缓火候，容错 3 次",
      "进阶 · 34 秒内拉满 100%，双连阵雨突袭与快速升温，容错 3 次",
      "宗师 · 32 秒高峰极限，连环暴雨、双飞玩具与跨区连击倍率，容错 2 次",
    ],
    gameKind: "nursery_rush",
    accent: "coral",
    perkCardId: "047",
    perkLabel: "已收录「睡眠少女」· 宝宝心情下降减缓 30% 且灶台黄金温区加宽",
    retryCost: 60,
    retryLabel: "带一篮新鲜竹笋",
    winEffect: { coins: 25, exp: 1, expAll: true, summary: "金币 +25 · 出战页全部成长卡经验 +1" },
    stage2Unlock: { stage: 2, uniqueOwned: 52, label: "收录 52 种非咒语卡" },
    stage3Unlock: { stage: 3, uniqueOwned: 70, label: "收录 70 种非咒语卡" },
    victoryLine: "宝宝们安稳睡着，晾衣绳也收得整整齐齐！圆滚滚的管家朝你深深鞠躬，献上卡片！",
    retryLine: "奶瓶和米勺差点打翻啦——「阳光托儿所」已记入地图，歇口气再来帮忙吧！",
    qualifies: (f) => f.uniqueOwned >= 39 && f.eventsDone >= 15,
  },

  // --- TIER 3: 后期秘境 (4 S-Rank Secret Landmarks) ---
  {
    id: "trial_031_postcard_dead",
    order: 8,
    cardId: "031",
    cardNumber: "031",
    tier: "late",
    tierLabel: "暮色秘境",
    landmarkName: "暮色邮局",
    region: "无名长街",
    rumorTitle: "暮色邮局的彼岸回信",
    storyIntro: "黄昏尽头有一间只亮着暖黄铜灯的旧邮局。老邮差低声说，要寄出通往彼岸的往返明信片，必须准确复现邮筒上闪耀的印记序列——漏掉一枚便无法送达。",
    mechanicTitle: "彼岸邮戳 · 印记旋律记忆",
    mechanicHint: "仔细记住星月、孤帆、银叶、怀表四枚邮戳依次亮起的顺序，随后按原序逐一盖印。",
    stageHints: [
      "初级 · 完成 3 轮盖印（3 → 4 → 5 枚序列，终轮限时 12 秒）",
      "进阶 · 完成 3 轮加速盖印（4 → 5 → 6 枚序列，每轮限时 10 秒）",
      "宗师 · 完成 4 轮疾速盖印（4 → 5 → 6 → 7 枚彼岸长序列，每轮限时 9 秒）",
    ],
    gameKind: "postcard_memory",
    accent: "violet",
    perkCardId: "020",
    perkLabel: "已收录「替身之盔」· 邮戳闪耀放缓且每轮限时 +3 秒",
    retryCost: 65,
    retryLabel: "贴一枚纪念火漆邮票",
    winEffect: { coins: 25, gaugeBoost: 25, summary: "金币 +25 · 岛屿旅途热气球 +25%" },
    stage2Unlock: { stage: 2, uniqueOwned: 60, label: "收录 60 种非咒语卡" },
    stage3Unlock: { stage: 3, uniqueOwned: 76, label: "收录 76 种非咒语卡" },
    victoryLine: "最后一枚火漆稳稳落下，信箱里飘出一封带着温柔字迹的回信与珍贵卡片。",
    retryLine: "邮戳次序差了一笔，火漆黯淡下来——「暮色邮局」已记入地图，稍后可再来寄信。",
    qualifies: (f) => f.uniqueOwned >= 45 && f.eventsDone >= 18,
  },
  {
    id: "trial_005_spirit_cave",
    order: 9,
    cardId: "005",
    cardNumber: "005",
    tier: "late",
    tierLabel: "古洞秘境",
    landmarkName: "无名白漆洞",
    region: "雾岭山脚",
    rumorTitle: "无名山脚的白漆迷窟",
    storyIntro: "山脚古洞内部幽深莫测，前人留下的荧光白漆记号只会在火把点亮的一瞬显形。牢记石砖上亮起的安全路线，在暗雾笼罩后一步步稳稳踏至祭坛！",
    mechanicTitle: "白漆寻路 · 暗雾迷窟挑战",
    mechanicHint: "牢记高阶迷窟中发光白漆路线（忽略暗淡裂纹假标记）；火把熄灭后于限时内沿原路一步步踏至祭坛。",
    stageHints: [
      "初级 · 5×5 暗室 ×2，附带干扰裂砖与 14 秒通行限时，容错 2 次",
      "进阶 · 5×5 深窟 ×2，白漆瞬闪且含假标记，12 秒限时，容错 1 次",
      "宗师 · 6×6 幽深迷阵 ×3，13~16 步长廊与 11 秒限时，容错 1 次",
    ],
    gameKind: "cave_path",
    accent: "violet",
    perkCardId: "100",
    perkLabel: "已收录「地图」· 暗室容错次数 +1",
    retryCost: 65,
    retryLabel: "重燃一束荧光火把",
    winEffect: { coins: 25, spellPool: ["1009", "1011", "1015", "1034"], summary: "金币 +25 · 获赠 1 张秘术咒语卡" },
    stage2Unlock: { stage: 2, uniqueOwned: 62, label: "收录 62 种非咒语卡" },
    stage3Unlock: { stage: 3, uniqueOwned: 78, label: "收录 78 种非咒语卡" },
    victoryLine: "踏上最后一块祭坛石砖，洞窟深处吹来清冽古风，那张奇遇卡片静静悬浮在你眼前！",
    retryLine: "踩偏了一块暗砖，一阵旋风将你送回洞口——「无名白漆洞」已记入地图，稍后再探！",
    qualifies: (f) => f.uniqueOwned >= 50 && f.eventsDone >= 21,
  },
  {
    id: "trial_077_beauty_emerald",
    order: 10,
    cardId: "077",
    cardNumber: "077",
    tier: "late",
    tierLabel: "古矿秘境",
    landmarkName: "翡翠古矿",
    region: "黑市鉴宝台",
    rumorTitle: "翡翠矿脉的真品鉴宝",
    storyIntro: "古矿深处封存着一块尚未剥壳的三层翡翠原石。移动念视透晶镜逐层穿透粗岩表皮、翡翠晶脉与净晶核心，精准凿除暗黑杂质与需双敲破甲的顽固黑晶，切勿盲点累积裂纹或误伤纯晶核心！",
    mechanicTitle: "念视透晶 · 三层剔瑕雕琢",
    mechanicHint: "移动透晶镜逐层透视矿壳，点碎暗紫杂质（带甲黑晶需连敲 2 次破甲追击）；镜内盲点空岩满 3 格会裂伤护盾，切勿误伤翠绿纯晶！",
    stageHints: [
      "初级 · 36 秒内凿穿三层共 11 处杂质（含顽固黑晶），护盾容错 3 次",
      "进阶 · 34 秒内凿穿三层共 14 处杂质，透晶视野收窄且游离加快，容错 3 次",
      "宗师 · 32 秒内凿穿三层共 18 处活跃杂质与重甲黑晶、干扰光雾，容错 2 次",
    ],
    gameKind: "gem_loupe",
    accent: "leaf",
    perkCardId: "1004",
    perkLabel: "已收录「解析」· 透晶视野加宽并提前标出晶核摘要",
    retryCost: 65,
    retryLabel: "付一笔鉴宝台押金",
    winEffect: { coins: 30, luck: 10, summary: "金币 +30 · 奇运 +10" },
    stage2Unlock: { stage: 2, uniqueOwned: 65, label: "收录 65 种非咒语卡" },
    stage3Unlock: { stage: 3, uniqueOwned: 80, label: "收录 80 种非咒语卡" },
    victoryLine: "四芒星翠光破石而出，满室生辉！古矿守卫赞叹你的独到眼力，奉上至宝卡片！",
    retryLine: "高仿品混过了初检——「翡翠古矿」已记入地图，休整片刻再来细看波形！",
    qualifies: (f) => f.uniqueOwned >= 55 && f.eventsDone >= 24,
  },
  {
    id: "trial_092_shadow_ticket",
    order: 11,
    cardId: "092",
    cardNumber: "092",
    tier: "late",
    tierLabel: "暗夜秘境",
    landmarkName: "暗夜宅邸",
    region: "孤峰长廊",
    rumorTitle: "暗夜宅邸的替身护卫",
    storyIntro: "大宅主人遭暗杀团盯上，悬赏重托你代替他熬过三更长夜！紧盯三扇落地高窗——见暗红刺客闪现立刻竖起「防壁」格挡，放行暖金提灯侍从，更切忌对着空窗乱点导致挥空失衡！",
    mechanicTitle: "三更守夜 · 精准防壁格挡",
    mechanicHint: "熬过子夜、丑时、破晓三更攻势：仅在暗红刺客现身时点窗格挡；对着空窗乱点会触发 0.65 秒挥空硬直，见到提灯侍从请勿误伤！",
    stageHints: [
      "初级 · 格挡 10 波三更攻势，守夜护盾 3 层",
      "进阶 · 格挡 14 波混战急袭，高频双窗侍从混行，护盾 3 层",
      "宗师 · 格挡 18 波破晓连环伏击，双窗刺客齐袭且仅 2 层护盾",
    ],
    gameKind: "manor_parry",
    accent: "coral",
    perkCardId: "1006",
    perkLabel: "已收录「防壁」· 额外获得 1 层守夜护盾",
    retryCost: 65,
    retryLabel: "再接一份夜间护卫契",
    winEffect: { coins: 25, spellPool: ["1006", "1021", "1031"], summary: "金币 +25 · 获赠 1 张防御/反制咒语卡" },
    stage2Unlock: { stage: 2, uniqueOwned: 68, label: "收录 68 种非咒语卡" },
    stage3Unlock: { stage: 3, uniqueOwned: 82, label: "收录 82 种非咒语卡" },
    victoryLine: "晨光刺破夜幕，刺客全数退散！大宅主人递来一整叠珍贵套票并化作指定卡！",
    retryLine: "暗器从死角掠过——「暗夜宅邸」已记入地图，养精蓄锐后再来守夜！",
    qualifies: (f) => f.uniqueOwned >= 60 && f.eventsDone >= 27,
  },

  // --- TIER 4: 传说终局 (2 SS-Rank Secret Landmarks) ---
  {
    id: "trial_015_fickle_genie",
    order: 12,
    cardId: "015",
    cardNumber: "015",
    tier: "endgame",
    tierLabel: "云巅传说",
    landmarkName: "云巅旧灯台",
    region: "孤峰神灯",
    rumorTitle: "云巅灯台的古铜神灯",
    storyIntro: "山巅古铜神灯微微发烫，睡眼惺忪的任性魔神正赖在灯腹里不肯现身！趁限定时间疯狂左右擦拭神灯蓄满热力，待青烟喷涌立刻狂点神灯与金愿火花，用极限手速把他彻底唤醒！",
    mechanicTitle: "云巅擦灯 · 极限手速唤魔神",
    mechanicHint: "左右来回狂擦古铜神灯（支持鼠标滑动、手指拖擦或 A/D 键）蓄满热力，爆发后疯狂连点神灯与金愿泡（或连按空格）拉满唤魔进度；高阶关注意神灯烫手预警及时停手散热！",
    stageHints: [
      "初级 · 24 秒限时手速冲刺，狂擦神灯与连点金泡交替爆发，无过热惩罚",
      "进阶 · 22 秒高强手速冲刺，穿插 2 次「神灯烫手」停手散热挑战",
      "宗师 · 20 秒极限手速狂燃，3 次过热急停与最后 5 秒 ×1.4 冲刺加成",
    ],
    gameKind: "genie_audit",
    accent: "sky",
    perkCardId: "1004",
    perkLabel: "已收录「解析」· 擦灯与连点蓄力 +18% 且烫手预警延长",
    retryCost: 70,
    retryLabel: "重擦古铜神灯",
    winEffect: { coins: 30, exp: 3, summary: "金币 +30 · 随机出战成长卡经验 +3" },
    stage2Unlock: { stage: 2, uniqueOwned: 72, label: "收录 72 种非咒语卡" },
    stage3Unlock: { stage: 3, uniqueOwned: 86, label: "收录 86 种非咒语卡" },
    victoryLine: "魔神抚掌大笑：「有点意思！这千份愿望里确实藏着真正有趣的灵魂！」言罢化作璀璨 S 卡片！",
    retryLine: "魔神撇撇嘴撕碎了纸卷——「云巅旧灯台」已记入地图，回头再来接招！",
    qualifies: (f) => f.uniqueOwned >= 66 && f.eventsDone >= 30,
  },
]);

const TRIAL_BY_ID = new Map(DESIGNATED_CARD_TRIALS.map((t) => [t.id, t]));
const TRIAL_BY_CARD_ID = new Map(DESIGNATED_CARD_TRIALS.map((t) => [t.cardId, t]));

/* ---------- State Normalization ---------- */

function int(v: unknown, fallback = 0): number {
  const n = Number(v);
  return Number.isFinite(n) ? Math.floor(n) : fallback;
}

function clampStage(v: unknown): DesignatedTrialStage {
  const n = int(v, 1);
  if (n >= 3) return 3;
  if (n === 2) return 2;
  return 1;
}

function clampClearedStage(v: unknown): 0 | 1 | 2 | 3 {
  const n = int(v, 0);
  if (n >= 3) return 3;
  if (n === 2) return 2;
  if (n === 1) return 1;
  return 0;
}

export function createEmptyTrialRecord(): DesignatedTrialRecord {
  return {
    discoveredAt: null,
    clearedStage: 0,
    lastFinishedAt: null,
    plays: 0,
    wins: 0,
  };
}

export function createEmptyDesignatedTrialsState(): DesignatedTrialsState {
  return {
    discovered: [],
    completed: [],
    records: {},
    lastTriggeredAtEvents: null,
    pendingTrialId: null,
    pendingFromJourney: false,
    pendingStage: 1,
    activeAttempt: null,
  };
}

export function normalizeDesignatedTrialsState(raw: unknown): DesignatedTrialsState {
  if (!raw || typeof raw !== "object") return createEmptyDesignatedTrialsState();
  const obj = raw as Record<string, unknown>;
  const discovered = Array.from(
    new Set(
      (Array.isArray(obj.discovered) ? obj.discovered : [])
        .map(String)
        .filter((id) => TRIAL_BY_ID.has(id)),
    ),
  );
  const completed = Array.from(
    new Set(
      (Array.isArray(obj.completed) ? obj.completed : [])
        .map(String)
        .filter((id) => TRIAL_BY_ID.has(id)),
    ),
  );
  for (const cid of completed) {
    if (!discovered.includes(cid)) discovered.push(cid);
  }

  const rawRecords = obj.records && typeof obj.records === "object" ? (obj.records as Record<string, unknown>) : {};
  const records: Record<string, DesignatedTrialRecord> = {};
  for (const [tid, rawRec] of Object.entries(rawRecords)) {
    if (!TRIAL_BY_ID.has(tid) || !rawRec || typeof rawRec !== "object") continue;
    const r = rawRec as Record<string, unknown>;
    const clearedStage = clampClearedStage(r.clearedStage);
    records[tid] = {
      discoveredAt: r.discoveredAt == null ? null : Math.max(0, int(r.discoveredAt, 0)),
      clearedStage,
      lastFinishedAt: r.lastFinishedAt == null ? null : Math.max(0, int(r.lastFinishedAt, 0)),
      plays: Math.max(0, int(r.plays, 0)),
      wins: Math.max(0, int(r.wins, 0)),
    };
    if (!discovered.includes(tid)) discovered.push(tid);
    if (clearedStage >= 1 && !completed.includes(tid)) completed.push(tid);
  }
  for (const tid of discovered) {
    if (!records[tid]) records[tid] = createEmptyTrialRecord();
    if (completed.includes(tid) && records[tid].clearedStage < 1) {
      records[tid].clearedStage = 1;
    }
  }

  const rawLast = obj.lastTriggeredAtEvents;
  const lastTriggeredAtEvents =
    rawLast == null || !Number.isFinite(Number(rawLast)) ? null : Math.max(0, Math.floor(Number(rawLast)));
  const pendingRaw = typeof obj.pendingTrialId === "string" && TRIAL_BY_ID.has(obj.pendingTrialId) ? obj.pendingTrialId : null;
  if (pendingRaw && !discovered.includes(pendingRaw)) {
    discovered.push(pendingRaw);
    if (!records[pendingRaw]) records[pendingRaw] = createEmptyTrialRecord();
  }

  let activeAttempt: DesignatedTrialActiveAttempt | null = null;
  if (obj.activeAttempt && typeof obj.activeAttempt === "object") {
    const a = obj.activeAttempt as Record<string, unknown>;
    const aId = typeof a.trialId === "string" && TRIAL_BY_ID.has(a.trialId) ? a.trialId : null;
    if (aId) {
      activeAttempt = {
        trialId: aId,
        stage: clampStage(a.stage),
        startedAt: Math.max(0, int(a.startedAt, 0)),
        fromJourney: Boolean(a.fromJourney),
      };
    }
  }

  return {
    discovered,
    completed,
    records,
    lastTriggeredAtEvents,
    pendingTrialId: pendingRaw,
    pendingFromJourney: Boolean(pendingRaw && obj.pendingFromJourney),
    pendingStage: pendingRaw ? clampStage(obj.pendingStage) : 1,
    activeAttempt,
  };
}

export function getDesignatedTrialSpec(trialId: string): DesignatedTrialSpec | null {
  return TRIAL_BY_ID.get(String(trialId || "")) ?? null;
}

export function getDesignatedTrialByCardId(cardId: string): DesignatedTrialSpec | null {
  return TRIAL_BY_CARD_ID.get(String(cardId || "")) ?? null;
}

/* ---------- Facts, Stages & Cooldown Helpers ---------- */

export function normalizeTrialFacts(facts: TrialFactsInput = {}): DesignatedTrialFacts {
  const owned = facts.ownedCardIds instanceof Set ? facts.ownedCardIds : new Set<string>();
  let slotOwned =
    typeof facts.slotOwned === "number" && Number.isFinite(facts.slotOwned)
      ? Math.max(0, Math.floor(facts.slotOwned))
      : 0;
  if (slotOwned === 0 && owned.size > 0) {
    for (const id of owned) {
      if (/^0\d\d$/.test(id)) slotOwned += 1;
    }
  }
  return {
    uniqueOwned: Math.max(0, int(facts.uniqueOwned)),
    slotOwned,
    altOwned: Math.max(0, int(facts.altOwned)),
    eventsDone: Math.max(0, int(facts.eventsDone)),
    ownedCardIds: owned,
    catalogUnlocked: Array.isArray(facts.catalogUnlocked) ? facts.catalogUnlocked.map(String) : [],
    catalogAltUnlocked: Array.isArray(facts.catalogAltUnlocked) ? facts.catalogAltUnlocked.map(String) : [],
    catalogStereoUnlocked: Array.isArray(facts.catalogStereoUnlocked) ? facts.catalogStereoUnlocked.map(String) : [],
  };
}

export function trialRetryOffer(
  spec: DesignatedTrialSpec,
  record: DesignatedTrialRecord | null | undefined,
  now: number,
): DesignatedTrialRetryOffer | null {
  if (!record || record.lastFinishedAt == null) return null;
  const freeAt = record.lastFinishedAt + TRIAL_RETRY_INTERVAL_MS;
  if (now >= freeAt) return null;
  return {
    cost: spec.retryCost,
    label: spec.retryLabel,
    freeAt,
    retryFinishedAt: record.lastFinishedAt,
  };
}

/**
 * Computes effective cleared stage (`0..3`) for a landmark, smoothly bridging
 * veteran saves that may already own the normal/alt/stereo finish.
 */
export function effectiveClearedStage(
  spec: DesignatedTrialSpec,
  state: DesignatedTrialsState,
  facts: DesignatedTrialFacts,
): 0 | 1 | 2 | 3 {
  let cleared: 0 | 1 | 2 | 3 = state.records[spec.id]?.clearedStage ?? 0;
  if (cleared < 1 && (state.completed.includes(spec.id) || facts.ownedCardIds?.has(spec.cardId) || facts.catalogUnlocked?.includes(spec.cardId))) {
    cleared = 1;
  }
  if (cleared >= 1 && cleared < 2 && facts.catalogAltUnlocked?.includes(spec.cardId)) {
    cleared = 2;
  }
  if (cleared >= 2 && cleared < 3 && facts.catalogStereoUnlocked?.includes(spec.cardId)) {
    cleared = 3;
  }
  return cleared;
}

export function buildTrialStageViews(
  spec: DesignatedTrialSpec,
  state: DesignatedTrialsState,
  facts: DesignatedTrialFacts,
): DesignatedTrialStageView[] {
  const clearedStage = effectiveClearedStage(spec, state, facts);
  const s1Cleared = clearedStage >= 1;
  const s2Cleared = clearedStage >= 2;
  const s3Cleared = clearedStage >= 3;

  const s2Progress = Math.min(spec.stage2Unlock.uniqueOwned, facts.uniqueOwned);
  const s2Unlocked = s1Cleared && facts.uniqueOwned >= spec.stage2Unlock.uniqueOwned;
  const s2Reason = !s1Cleared
    ? "需先通关初级试炼"
    : facts.uniqueOwned < spec.stage2Unlock.uniqueOwned
      ? `需${spec.stage2Unlock.label}（当前 ${facts.uniqueOwned}/${spec.stage2Unlock.uniqueOwned}）`
      : null;

  const s3Progress = Math.min(spec.stage3Unlock.uniqueOwned, facts.uniqueOwned);
  const s3Unlocked = s2Cleared && facts.uniqueOwned >= spec.stage3Unlock.uniqueOwned;
  const s3Reason = !s2Cleared
    ? "需先通关进阶试炼"
    : facts.uniqueOwned < spec.stage3Unlock.uniqueOwned
      ? `需${spec.stage3Unlock.label}（当前 ${facts.uniqueOwned}/${spec.stage3Unlock.uniqueOwned}）`
      : null;

  return [
    {
      stage: 1,
      label: STAGE_META[1].label,
      rewardVariant: STAGE_META[1].rewardVariant,
      rewardLabel: STAGE_META[1].rewardLabel,
      difficultyHint: spec.stageHints[0],
      unlocked: true,
      cleared: s1Cleared,
      unlockReason: null,
      progressValue: 1,
      progressTarget: 1,
    },
    {
      stage: 2,
      label: STAGE_META[2].label,
      rewardVariant: STAGE_META[2].rewardVariant,
      rewardLabel: STAGE_META[2].rewardLabel,
      difficultyHint: spec.stageHints[1],
      unlocked: s2Unlocked,
      cleared: s2Cleared,
      unlockReason: s2Reason,
      progressValue: s2Progress,
      progressTarget: spec.stage2Unlock.uniqueOwned,
    },
    {
      stage: 3,
      label: STAGE_META[3].label,
      rewardVariant: STAGE_META[3].rewardVariant,
      rewardLabel: STAGE_META[3].rewardLabel,
      difficultyHint: spec.stageHints[2],
      unlocked: s3Unlocked,
      cleared: s3Cleared,
      unlockReason: s3Reason,
      progressValue: s3Progress,
      progressTarget: spec.stage3Unlock.uniqueOwned,
    },
  ];
}

export function pickRecommendedStage(stages: readonly DesignatedTrialStageView[]): DesignatedTrialStage {
  const nextUnclear = stages.find((s) => s.unlocked && !s.cleared);
  if (nextUnclear) return nextUnclear.stage;
  const highestUnlocked = [...stages].reverse().find((s) => s.unlocked);
  return highestUnlocked?.stage ?? 1;
}

/* ---------- Guaranteed One-Time Journey Discovery ---------- */

/**
 * Finds the next qualified ONE-TIME Secret Landmark Trial ready to trigger on
 * the Island Journey.
 *
 * Guarantees:
 *   1. Every single one of the 13 secret landmarks triggers ONCE along the
 *      player's journey — never skipped or permanently missed (even veteran
 *      saves that already owned a normal card still discover the landmark once
 *      so they unlock Stage 2 Full-Art & Stage 3 Stereo on the Island Map!).
 *   2. Enforces a gentle 1-journey gap (`TRIAL_MIN_JOURNEY_GAP`) after the
 *      previous trial so discoveries feel organic and never dump back-to-back.
 */
export function findNextDesignatedTrial(
  rawState: unknown,
  rawFacts: TrialFactsInput,
): DesignatedTrialSpec | null {
  const state = normalizeDesignatedTrialsState(rawState);
  const facts = normalizeTrialFacts(rawFacts);
  if (state.pendingTrialId) return null;

  if (
    state.lastTriggeredAtEvents !== null &&
    facts.eventsDone < state.lastTriggeredAtEvents + TRIAL_MIN_JOURNEY_GAP
  ) {
    return null;
  }

  const discoveredSet = new Set(state.discovered);
  for (const trial of DESIGNATED_CARD_TRIALS) {
    if (discoveredSet.has(trial.id)) continue;
    if (trial.qualifies(facts)) return trial;
  }
  return null;
}

/**
 * Marks a secret landmark trial as discovered (1-time journey encounter!) and
 * opens Stage 1 (or the highest unlocked uncleared stage for veteran saves).
 */
export function activateJourneyDesignatedTrial(
  rawState: unknown,
  trialId: string,
  eventsDone: number,
  now = Date.now(),
  factsInput: TrialFactsInput = {},
): { state: DesignatedTrialsState; trial: DesignatedTrialSpec; stage: DesignatedTrialStage; isFirstEverTrial: boolean } {
  const trial = getDesignatedTrialSpec(trialId);
  if (!trial) {
    throw Object.assign(new Error("未找到该秘境试炼。"), { isRuleError: true, code: "TRIAL_UNKNOWN", status: 400 });
  }
  const state = normalizeDesignatedTrialsState(rawState);
  const isFirstEverTrial = state.discovered.length === 0;
  if (!state.discovered.includes(trial.id)) {
    state.discovered.push(trial.id);
  }
  if (!state.records[trial.id]) {
    state.records[trial.id] = {
      ...createEmptyTrialRecord(),
      discoveredAt: Math.max(0, int(now, Date.now())),
    };
  } else if (state.records[trial.id].discoveredAt == null) {
    state.records[trial.id].discoveredAt = Math.max(0, int(now, Date.now()));
  }

  const facts = normalizeTrialFacts(factsInput);
  const stages = buildTrialStageViews(trial, state, facts);
  const stage = pickRecommendedStage(stages);

  state.lastTriggeredAtEvents = Math.max(0, int(eventsDone)) + 1;
  state.pendingTrialId = trial.id;
  state.pendingFromJourney = true;
  state.pendingStage = stage;
  state.activeAttempt = {
    trialId: trial.id,
    stage,
    startedAt: Math.max(0, int(now, Date.now())),
    fromJourney: true,
  };
  return { state, trial, stage, isFirstEverTrial };
}

/**
 * Starts a Map-launched attempt on a discovered secret landmark, enforcing the
 * chosen stage's unlock gate AND the 10-minute Map cooldown / paid rematch rule.
 */
export function startMapDesignatedTrialAttempt(
  rawState: unknown,
  trialId: string,
  requestedStage: unknown,
  opts: {
    now?: number;
    coins?: number;
    retry?: TrialRetryRequest | null;
    facts?: TrialFactsInput;
  } = {},
): { state: DesignatedTrialsState; trial: DesignatedTrialSpec; stage: DesignatedTrialStage; cost: number } {
  const trial = getDesignatedTrialSpec(trialId);
  if (!trial) {
    throw Object.assign(new Error("未找到该秘境试炼。"), { isRuleError: true, code: "TRIAL_UNKNOWN", status: 400 });
  }
  const state = normalizeDesignatedTrialsState(rawState);
  const now = Math.max(0, int(opts.now, Date.now()));
  const coins = Math.max(0, int(opts.coins, 0));
  const facts = normalizeTrialFacts(opts.facts);

  if (!state.discovered.includes(trial.id)) {
    throw Object.assign(new Error("请先在岛屿旅途中发现这处秘境。"), { isRuleError: true, code: "TRIAL_LOCKED", status: 409 });
  }

  // If this exact trial is already pending from Journey, allow resuming it for free!
  if (state.pendingTrialId === trial.id && state.pendingFromJourney) {
    const stage = state.pendingStage || 1;
    state.activeAttempt = { trialId: trial.id, stage, startedAt: now, fromJourney: true };
    return { state, trial, stage, cost: 0 };
  }

  const stages = buildTrialStageViews(trial, state, facts);
  const stage: DesignatedTrialStage = requestedStage == null ? pickRecommendedStage(stages) : clampStage(requestedStage);
  const stageView = stages[stage - 1];
  if (!stageView?.unlocked) {
    throw Object.assign(
      new Error(stageView?.unlockReason || "该难度关卡尚未解锁。"),
      { isRuleError: true, code: "TRIAL_STAGE_LOCKED", status: 409 },
    );
  }

  const record = state.records[trial.id] || createEmptyTrialRecord();
  const offer = trialRetryOffer(trial, record, now);
  let cost = 0;
  if (offer) {
    const retry = opts.retry || {};
    const expectedCost = retry.expectedCost == null ? null : Math.max(0, int(retry.expectedCost, -1));
    const retryFinishedAt = retry.retryFinishedAt == null ? null : Math.max(0, int(retry.retryFinishedAt, -1));
    if (expectedCost == null) {
      throw Object.assign(
        new Error("这处秘境还在休整，请等待冷却结束或付费加赛。"),
        { isRuleError: true, code: "TRIAL_COOLDOWN", status: 409, details: { cost: offer.cost, freeAt: offer.freeAt } },
      );
    }
    if (expectedCost !== offer.cost || (retryFinishedAt != null && retryFinishedAt !== offer.retryFinishedAt)) {
      throw Object.assign(
        new Error("加赛费用已更新，请重新确认。"),
        { isRuleError: true, code: "TRIAL_RETRY_CHANGED", status: 409, details: { cost: offer.cost, freeAt: offer.freeAt } },
      );
    }
    if (coins < offer.cost) {
      throw Object.assign(
        new Error("金币不足，请等待冷却结束免费再战。"),
        { isRuleError: true, code: "INSUFFICIENT_COINS", status: 409, details: { cost: offer.cost } },
      );
    }
    cost = offer.cost;
  }

  state.activeAttempt = {
    trialId: trial.id,
    stage,
    startedAt: now,
    fromJourney: false,
  };
  return { state, trial, stage, cost };
}

/* ---------- View Builders ---------- */

/**
 * Builds the UI launch payload for `DesignatedTrialModal` (works for Journey
 * triggers, Map launches, and Storybook playground).
 */
export function buildDesignatedTrialLaunchView(
  trial: DesignatedTrialSpec,
  opts: {
    state: DesignatedTrialsState;
    stage?: DesignatedTrialStage;
    facts?: TrialFactsInput;
    now?: number;
    isFirstEverTrial?: boolean;
    fromJourney?: boolean;
  },
): DesignatedTrialLaunchView {
  const now = Math.max(0, int(opts.now, Date.now()));
  const facts = normalizeTrialFacts(opts.facts);
  const owned = facts.ownedCardIds ?? new Set<string>();
  const stages = buildTrialStageViews(trial, opts.state, facts);
  const stage: DesignatedTrialStage = opts.stage ? clampStage(opts.stage) : pickRecommendedStage(stages);
  const stageView = stages[stage - 1] || stages[0];
  const clearedStage = effectiveClearedStage(trial, opts.state, facts);
  const perkActive = Boolean(
    trial.perkCardId && (owned.has(trial.perkCardId) || facts.catalogUnlocked?.includes(trial.perkCardId)),
  );
  const record = opts.state.records[trial.id] || createEmptyTrialRecord();

  return {
    id: trial.id,
    cardId: trial.cardId,
    cardNumber: trial.cardNumber,
    tier: trial.tier,
    tierLabel: trial.tierLabel,
    landmarkName: trial.landmarkName,
    region: trial.region,
    rumorTitle: trial.rumorTitle,
    location: `${trial.region} · ${trial.landmarkName}`,
    storyIntro: trial.storyIntro,
    mechanicTitle: trial.mechanicTitle,
    mechanicHint: trial.mechanicHint,
    gameKind: trial.gameKind,
    accent: trial.accent,
    stage,
    stageLabel: stageView.label,
    difficultyHint: stageView.difficultyHint,
    rewardVariant: stageView.rewardVariant,
    rewardLabel: stageView.rewardLabel,
    firstClearForStage: !stageView.cleared,
    clearedStage,
    stages,
    winEffectSummary: trial.winEffect.summary,
    perkActive,
    perkLabel: trial.perkLabel,
    victoryLine: trial.victoryLine,
    retryLine: trial.retryLine,
    retryOffer: trialRetryOffer(trial, record, now),
    alreadyCompleted: stageView.cleared,
    isFirstEverTrial: Boolean(opts.isFirstEverTrial),
    fromJourney: Boolean(opts.fromJourney),
  };
}

/**
 * Builds the mystery-preserving Island Map view of ONLY discovered secret
 * landmarks (never leaks undiscovered landmarks, counts, or spoiler clues!).
 */
export function buildDiscoveredTrialsMapView(
  rawState: unknown,
  opts: {
    facts?: TrialFactsInput;
    now?: number;
  } = {},
): DesignatedTrialMapEntryView[] {
  const state = normalizeDesignatedTrialsState(rawState);
  const facts = normalizeTrialFacts(opts.facts);
  const now = Math.max(0, int(opts.now, Date.now()));
  const discoveredSet = new Set(state.discovered);

  const out: DesignatedTrialMapEntryView[] = [];
  for (const trial of DESIGNATED_CARD_TRIALS) {
    if (!discoveredSet.has(trial.id)) continue;
    const record = state.records[trial.id] || createEmptyTrialRecord();
    const stages = buildTrialStageViews(trial, state, facts);
    const clearedStage = effectiveClearedStage(trial, state, facts);
    const recommendedStage = pickRecommendedStage(stages);
    const hasNewRewardAvailable = stages.some((s) => s.unlocked && !s.cleared);

    out.push({
      id: trial.id,
      order: trial.order,
      cardId: trial.cardId,
      cardNumber: trial.cardNumber,
      tier: trial.tier,
      tierLabel: trial.tierLabel,
      landmarkName: trial.landmarkName,
      region: trial.region,
      rumorTitle: trial.rumorTitle,
      mechanicTitle: trial.mechanicTitle,
      gameKind: trial.gameKind,
      accent: trial.accent,
      clearedStage,
      plays: record.plays,
      wins: record.wins,
      lastFinishedAt: record.lastFinishedAt,
      retryOffer: trialRetryOffer(trial, record, now),
      recommendedStage,
      hasNewRewardAvailable,
      winEffectSummary: trial.winEffect.summary,
      stages,
    });
  }

  out.sort((a, b) => a.order - b.order);
  return out;
}

/** Verify RESERVED_EVENT_CARD_IDS coverage helper (13 secret trials + 000 + 002 = 15). */
export function isEventTrialExclusiveCardId(cardId: string): boolean {
  return RESERVED_EVENT_CARD_IDS.has(String(cardId || ""));
}
