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

export type RpsHand = "rock" | "scissors" | "paper";
export type RpsRoundOutcome = "win" | "lose" | "draw";

export type MapMinigameSiteId =
  | "antokiba_rps"
  | "soufrabi_dodgeball"
  | "dorias_casino"
  | "limeiro_quiz";

export type IslandMapSiteId = MapMinigameSiteId | "masadora_shop";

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
export const ANTOKIBA_CANON_PRIZE_CARD_ID = "083"; // 真实之剑 (地图限定唯一 3 层立体动画全幅 · 无法抽包获得!)
export const ANTOKIBA_STEREO_PRIZE_CARD_ID = "083"; // 与原著完全一致：083 本身就是唯一立体动画全幅！
export const ANTOKIBA_REPEAT_WIN_COINS = 25;
export const RPS_TOTAL_ROUNDS = 8;

/* ---------- Rare Event <-> Map Site 1:1 Registry ---------- */

export const RARE_EVENT_TO_MAP_SITE: Readonly<Record<string, MapMinigameSiteId>> = Object.freeze({
  antokiba_rps_invite: "antokiba_rps",
  soufrabi_lighthouse_dodgeball: "soufrabi_dodgeball",
  dorias_triple_dice: "dorias_casino",
  ruler_banquet: "limeiro_quiz",
});

export const MAP_MINIGAME_SITE_IDS: readonly MapMinigameSiteId[] = Object.freeze([
  "antokiba_rps",
  "soufrabi_dodgeball",
  "dorias_casino",
  "limeiro_quiz",
]);

/* ---------- 4 Playable Minigame Landmarks + 1 Hub Portal ---------- */

export interface IslandMapSiteSpec {
  id: IslandMapSiteId;
  name: string;
  region: string;
  subtitle: string;
  description: string;
  artCardId: string;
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
    subtitle: "每日猜拳大会 · 八轮淘汰赛",
    description: "悬赏都市中心广场每日开锣的绯红擂台！识破八位猎人的出招习惯、连闯八轮夺冠，抱走卡包无法抽到的限定立体动画卡。",
    artCardId: "083",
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
    rewardSummary: "唯一地图限定立体动画全幅：№ 083 真实之剑（无法从卡包抽到）",
    badgeLabel: "每日猜拳",
    actionLabel: "登台参加每日猜拳",
    accent: "sun",
    canonNote: "原著猜拳大会官方指定奖品正是「083 真实之剑」，也是小杰领悟念能力「猜猜拳」的起点。",
  },
  {
    id: "soufrabi_dodgeball",
    name: "寿富拉比",
    region: "港口都市",
    subtitle: "磊札躲避球场 · 动作闪避反杀",
    description: "海风咸涩的海岸灯塔球场！左右走位与瞬步躲避磊札和恶魔轰出的念力魔球，看准金色机会球正面接杀反轰，连破三波即可通关！",
    artCardId: "002",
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
    rewardMapExclusive: false,
    rewardSummary: "原著 SS 级立体动画全幅：№ 002 一坪的海岸线（掀起浪花）",
    badgeLabel: "动作躲避球",
    actionLabel: "踏入球场躲球反杀",
    accent: "leaf",
    canonNote: "磊札与十四名恶魔镇守的港城试炼，原著中击败他便可赢取 SS 级指定口袋卡「一坪的海岸线」。",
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
    rewardStereo: false,
    rewardMapExclusive: false,
    rewardSummary: "原著指定全幅异画：№ 025 风险骰子（已拥有时加赠大吉赏金）",
    badgeLabel: "骰子小游戏",
    actionLabel: "落座挑战三连风险骰",
    accent: "coral",
    canonNote: "十九面大吉换取惊人奇运、一面大凶倾覆一切，是多利亚斯暗室里最扣人心弦的经典赌局。",
  },
  {
    id: "limeiro_quiz",
    name: "利梅罗城堡",
    region: "云海首都",
    subtitle: "支配者问答盛典 · 三题终极考核",
    description: "云海之上的白石城堡为通晓贪婪之岛的猎人敞开大门。连续答对三道关于岛屿与指定口袋卡的考核题，即可赢得支配者的终极祝福。",
    artCardId: "000",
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
    rewardSummary: "原著通关终极卡：№ 000 支配者的祝福（SS★ 立体动画全幅）",
    badgeLabel: "问答小游戏",
    actionLabel: "登殿参加支配者问答",
    accent: "pink",
    canonNote: "原著集齐 99 张指定口袋卡后触发的终极百题问答盛典，夺冠者获颁 № 000 支配者的祝福。",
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
    unlockEventId: null,
    unlockEventTitle: null,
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
    detail: "在安多奇拔每日猜拳大会连胜八轮夺冠",
    siteId: "antokiba_rps",
    rewardCardId: "083",
    rewardStereo: true,
    rewardMapExclusive: true,
  },
  {
    id: "soufrabi_dodgeball_king",
    glyphKind: "dodgeball",
    label: "海岸接杀王",
    detail: "在寿富拉比灯塔球场连防磊札三记魔球反杀获胜",
    siteId: "soufrabi_dodgeball",
    rewardCardId: "002",
    rewardStereo: true,
    rewardMapExclusive: false,
  },
  {
    id: "dorias_lucky_roller",
    glyphKind: "dice",
    label: "十九面天选者",
    detail: "在多利亚斯风险骰台连掷三轮大吉清台通关",
    siteId: "dorias_casino",
    rewardCardId: "025",
    rewardStereo: false,
    rewardMapExclusive: false,
  },
  {
    id: "limeiro_quiz_scholar",
    glyphKind: "quiz",
    label: "利梅罗博学者",
    detail: "在利梅罗城堡支配者问答盛典三题全对折桂",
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
    insightNote: "念视捕捉到掌心强化系气场——他极偏爱出「石头」。",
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
    insightNote: "黄金天秤微微一倾——她习惯顺势亮出锋利的「剪刀」。",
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
    insightNote: "念气在掌面均匀铺开——他这轮高概率舒掌出「布」。",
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
    tacticalTell: "他推了推眼镜，似乎准备专克你上一轮赢下比赛的那一手。",
    insightNote: "黄金天秤示警——他倾向出能克制你上一轮手势的招式。",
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
    insightNote: "念视捕获镜像纹路——他大概率会直接复制你上一轮的手势。",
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
    insightNote: "念视看穿套路：首拍偏爱重锤「石头」，平局后会骤然变招出「布」。",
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
    insightNote: "逆向心理读牌：他偏爱出「会被你上一轮招式克制」的招——沿用旧招反而奇效！",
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
    winAgainstPlayerLine: "只差一步就能抱走限定「真实之剑」！调整呼吸，随时再来挑战！",
    loseToPlayerLine: "好一记果断的变招！今日安多奇拔八轮猜拳大会的冠军——属于你了！",
    tacticalTell: "嘴上说着「最初是石头」，可他的手腕轻放，随时准备舒展开五指。",
    insightNote: "念视微光闪过：首拍倾向张掌出「布」，若打平则会立刻收指换「剪刀」。",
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
    stageLabel: "决胜球",
    pitchName: "合体全力扣杀",
    narration: "所有恶魔化作狂暴念气回流磊札掌心！他高高跃起扣出足以击穿礁石的终极绝杀球——海浪都被球风劈成两半！",
    tacticalTell: "威力远超单人承受极限，唯有背脊相抵、合全队之力共同卸力才能反杀！",
    insightNote: "单人硬接必被震飞——发动「背脊联手卸力」把巨力层层化解并反轰回去！",
    correctAction: "team_absorb",
    winLine: "三人背脊紧贴稳稳吃下排山倒海的球劲，反手一记暴扣击穿防守！磊札畅快大笑：「这片海岸归你了！」",
    loseLine: "单凭一人之力终究被狂暴球劲震退场外，磊札抱臂道：「记住团队的配合，随时再来！」",
  },
]);

/* ---------- 3. Limeiro Castle Quiz Question Bank (3 Questions) ---------- */

export interface LimeiroQuizQuestion {
  id: string;
  question: string;
  options: readonly [{ id: "a"; text: string }, { id: "b"; text: string }, { id: "c"; text: string }];
  answerId: "a" | "b" | "c";
  explanation: string;
}

export const LIMEIRO_QUIZ_BANK: readonly LimeiroQuizQuestion[] = Object.freeze([
  {
    id: "q_antokiba_prize",
    question: "在悬赏都市安多奇拔 9 月举办的「猜拳大会」中，官方头奖是哪一张指定口袋卡？",
    options: [
      { id: "a", text: "№ 083 真实之剑" },
      { id: "b", text: "№ 084 圣骑士的首饰" },
      { id: "c", text: "№ 025 风险骰子" },
    ],
    answerId: "a",
    explanation: "安多奇拔 9 月猜拳大会奖品为「083 真实之剑」（1 月双人拔河才是 084 圣骑士的首饰）。",
  },
  {
    id: "q_risk_dice",
    question: "二十面体指定口袋卡「№ 025 风险骰子」上，一共有多少面大吉与多少面大凶？",
    options: [
      { id: "a", text: "10 面大吉、10 面大凶" },
      { id: "b", text: "19 面大吉、1 面大凶" },
      { id: "c", text: "18 面大吉、2 面大凶" },
    ],
    answerId: "b",
    explanation: "风险骰子共有 19 面大吉与 1 面大凶——只要不掷到那一面大凶，好运便会接踵而至。",
  },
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
    id: "q_angel_breath",
    question: "在贪婪之岛中，连致命伤势或不治之症都能一口气治愈的 SS 级神卡是？",
    options: [
      { id: "a", text: "№ 017 大天使的气息" },
      { id: "b", text: "№ 065 魔女的返老还童药" },
      { id: "c", text: "№ 004 美肌温泉" },
    ],
    answerId: "a",
    explanation: "№ 017「大天使的气息」只现身一次，一口愈息即可治愈一切致命伤与绝症。",
  },
  {
    id: "q_accompany",
    question: "想要把身边的同伴整队一起传送到曾去过的城市或见过的玩家身边，应使用哪张咒语卡？",
    options: [
      { id: "a", text: "№ 1039 同行（Accompany）" },
      { id: "b", text: "№ 1020 赝作（Fake）" },
      { id: "c", text: "№ 1003 防壁（Defensive Wall）" },
    ],
    answerId: "a",
    explanation: "「同行」可带领半径内的同伴全员传送，也是原著中集结 15 人挑战磊札的关键咒语。",
  },
  {
    id: "q_book_call",
    question: "在贪婪之岛里，想要召唤出随身集卡册查看指定口袋与自由口袋，必须喊出哪句口令？",
    options: [
      { id: "a", text: "「Gain!」" },
      { id: "b", text: "「Book!」" },
      { id: "c", text: "「Start!」" },
    ],
    answerId: "b",
    explanation: "喊出「Book!」即可唤出集卡册，「Gain!」则是将卡片解除卡片化还原为实物。",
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
  roundsWon: number;
  matchesPlayed: number;
  currentStreak: number;
  bestStreak: number;
  activeMatch: RpsTournamentMatch | null;
}

export interface MinigameSiteRecord {
  wins: number;
  plays: number;
  activeMatch: GenericMinigameMatch | null;
}

export interface IslandMapState {
  unlocked: boolean;
  unlockedAt: number | null;
  unlockedSites: string[];
  achievements: string[];
  rps: IslandMapRpsStats;
  minigames: Partial<Record<Exclude<MapMinigameSiteId, "antokiba_rps">, MinigameSiteRecord>>;
}

export function createEmptyIslandMapState(): IslandMapState {
  return {
    unlocked: false,
    unlockedAt: null,
    unlockedSites: [],
    achievements: [],
    rps: {
      championships: 0,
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

function isRpsHand(v: unknown): v is RpsHand {
  return v === "rock" || v === "scissors" || v === "paper";
}

function normalizeReward(raw: unknown): MinigameRewardGrant | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Record<string, unknown>;
  return {
    firstTimeChampion: Boolean(r.firstTimeChampion),
    achievementId: typeof r.achievementId === "string" ? r.achievementId : null,
    canonCardId: typeof r.canonCardId === "string" ? r.canonCardId : null,
    canonCardVariant: r.canonCardVariant === "alt" ? "alt" : r.canonCardVariant === "normal" ? "normal" : null,
    stereoCardId: typeof r.stereoCardId === "string" ? r.stereoCardId : null,
    bonusCoinsForExisting: Math.max(0, int(r.bonusCoinsForExisting, 0)),
    coins: Math.max(0, int(r.coins, 0)),
  };
}

function normalizeRpsMatch(raw: unknown): RpsTournamentMatch | null {
  if (!raw || typeof raw !== "object") return null;
  const obj = raw as Record<string, unknown>;
  const status = obj.status === "champion" || obj.status === "eliminated" ? obj.status : "active";
  const totalRounds = Math.max(1, Math.min(12, int(obj.totalRounds, RPS_TOTAL_ROUNDS)));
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
  const totalRounds = Math.max(1, Math.min(5, int(obj.totalRounds, 3)));
  const round = Math.max(1, Math.min(totalRounds, int(obj.round, 1)));
  const questionIds = Array.isArray(obj.questionIds) ? obj.questionIds.map(String).slice(0, 5) : [];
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
  const achievements = Array.from(
    new Set(
      (Array.isArray(obj.achievements) ? obj.achievements : [])
        .map(String)
        .filter((id) => VALID_ACHIEVEMENT_IDS.has(id)),
    ),
  );
  const rawRps = obj.rps && typeof obj.rps === "object" ? (obj.rps as Record<string, unknown>) : {};
  const rawMinigames =
    obj.minigames && typeof obj.minigames === "object" ? (obj.minigames as Record<string, unknown>) : {};
  const minigames: IslandMapState["minigames"] = {};
  for (const sid of GENERIC_SITE_IDS) {
    const rec = rawMinigames[sid];
    if (rec && typeof rec === "object") {
      const r = rec as Record<string, unknown>;
      minigames[sid] = {
        wins: Math.max(0, int(r.wins, 0)),
        plays: Math.max(0, int(r.plays, 0)),
        activeMatch: normalizeGenericMatch(sid, r.activeMatch),
      };
    }
  }
  return {
    unlocked,
    unlockedAt: obj.unlockedAt == null ? null : Math.max(0, int(obj.unlockedAt, 0)),
    unlockedSites,
    achievements,
    rps: {
      championships: Math.max(0, int(rawRps.championships, 0)),
      roundsWon: Math.max(0, int(rawRps.roundsWon, 0)),
      matchesPlayed: Math.max(0, int(rawRps.matchesPlayed, 0)),
      currentStreak: Math.max(0, int(rawRps.currentStreak, 0)),
      bestStreak: Math.max(0, int(rawRps.bestStreak, 0)),
      activeMatch: normalizeRpsMatch(rawRps.activeMatch),
    },
    minigames,
  };
}

/** Permanently unlocks the Greed Island Map page & discovers a specific city/minigame site (or all sites if omitted). */
export function unlockIslandMapState(
  raw: unknown,
  now = Date.now(),
  siteId?: MapMinigameSiteId | "all",
): IslandMapState {
  const state = normalizeIslandMapState(raw);
  const wasUnlocked = state.unlocked;
  state.unlocked = true;
  if (!wasUnlocked || !state.unlockedAt) state.unlockedAt = Math.max(0, int(now, Date.now()));
  if (!state.unlockedSites.includes("masadora_shop")) state.unlockedSites.push("masadora_shop");
  if (!siteId || siteId === "all") {
    for (const s of ISLAND_MAP_SITES) {
      if (!state.unlockedSites.includes(s.id)) state.unlockedSites.push(s.id);
    }
  } else if (VALID_SITE_IDS.has(siteId) && !state.unlockedSites.includes(siteId)) {
    state.unlockedSites.push(siteId);
  }
  return state;
}

export function getMapSiteSpec(siteId: string): IslandMapSiteSpec | null {
  return ISLAND_MAP_SITES.find((s) => s.id === siteId) || null;
}

/* ---------- Antokiba RPS Minigame Logic ---------- */

export function compareRpsHands(player: RpsHand, opponent: RpsHand): RpsRoundOutcome {
  if (player === opponent) return "draw";
  return RPS_HANDS[player].beats === opponent ? "win" : "lose";
}

export function getOpponentForRound(round: number): RpsOpponentSpec {
  const idx = Math.max(0, Math.min(RPS_OPPONENTS.length - 1, Math.floor(round) - 1));
  return RPS_OPPONENTS[idx];
}

export function pickOpponentRpsHand(
  match: Pick<RpsTournamentMatch, "round" | "drawsInRound" | "lastPlayerHand">,
  random: () => number = Math.random,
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

  const biasHand = (favored: RpsHand, high = 0.6): RpsHand => {
    const rest = (1 - high) / 2;
    const weights: Record<RpsHand, number> = { rock: rest, scissors: rest, paper: rest };
    weights[favored] = high;
    return weightedPick(weights);
  };

  switch (match.round) {
    case 1:
      return biasHand("rock", 0.62);
    case 2:
      return biasHand("scissors", 0.6);
    case 3:
      return biasHand("paper", 0.6);
    case 4: {
      const counter = match.lastPlayerHand ? RPS_HANDS[match.lastPlayerHand].losesTo : "scissors";
      return biasHand(counter, 0.6);
    }
    case 5: {
      const mimic = match.lastPlayerHand || "paper";
      return biasHand(mimic, 0.6);
    }
    case 6:
      return match.drawsInRound > 0 ? biasHand("paper", 0.6) : biasHand("rock", 0.6);
    case 7: {
      // Reverse mind-game: expects player to switch away from lastPlayerHand, so favors the hand beaten by lastPlayerHand
      const bait = match.lastPlayerHand ? RPS_HANDS[match.lastPlayerHand].beats : "rock";
      return biasHand(bait, 0.6);
    }
    default:
      // Round 8 Final — Gantetsu: opens with Paper (0.58), switches to Scissors (0.58) after a draw
      return match.drawsInRound > 0 ? biasHand("scissors", 0.58) : biasHand("paper", 0.58);
  }
}

export function startAntokibaRpsMatch(
  raw: unknown,
  now = Date.now(),
): { state: IslandMapState; match: RpsTournamentMatch } {
  const state = unlockIslandMapState(raw, now, "antokiba_rps");
  const match: RpsTournamentMatch = {
    status: "active",
    round: 1,
    totalRounds: RPS_TOTAL_ROUNDS,
    drawsInRound: 0,
    lastPlayerHand: null,
    history: [],
    startedAt: Math.max(0, int(now, Date.now())),
    finishedAt: null,
    rewardClaimed: null,
  };
  state.rps.matchesPlayed += 1;
  state.rps.activeMatch = match;
  return { state, match };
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
  { now = Date.now(), random = Math.random }: { now?: number; random?: () => number } = {},
): RpsPlayResolution {
  if (!isRpsHand(playerHand)) {
    throw new Error("无效的猜拳手势");
  }
  let state = normalizeIslandMapState(raw);
  if (!state.rps.activeMatch || state.rps.activeMatch.status !== "active") {
    state = startAntokibaRpsMatch(state, now).state;
  }
  const match = state.rps.activeMatch!;
  const opp = getOpponentForRound(match.round);
  const opponentHand = pickOpponentRpsHand(match, random);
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

      const firstTimeChampion = !state.achievements.includes(ANTOKIBA_RPS_ACHIEVEMENT_ID);
      if (firstTimeChampion) {
        state.achievements.push(ANTOKIBA_RPS_ACHIEVEMENT_ID);
        // Unique 1-of-1 Map-Exclusive 3-Layer Animated Stereo Full-Art: #083 Sword of Truth!
        reward = {
          firstTimeChampion: true,
          achievementId: ANTOKIBA_RPS_ACHIEVEMENT_ID,
          canonCardId: ANTOKIBA_CANON_PRIZE_CARD_ID,
          canonCardVariant: "alt",
          stereoCardId: ANTOKIBA_STEREO_PRIZE_CARD_ID,
          coins: 0,
        };
      } else {
        reward = {
          firstTimeChampion: false,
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

function pickQuizQuestionIds(random: () => number): string[] {
  const pool = LIMEIRO_QUIZ_BANK.map((q) => q.id);
  for (let i = pool.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.min(0.999999, Math.max(0, Number(random()) || 0)) * (i + 1));
    const tmp = pool[i];
    pool[i] = pool[j];
    pool[j] = tmp;
  }
  return pool.slice(0, 3);
}

export function startMapMinigameMatch(
  raw: unknown,
  siteId: Exclude<MapMinigameSiteId, "antokiba_rps">,
  { now = Date.now(), random = Math.random }: { now?: number; random?: () => number } = {},
): { state: IslandMapState; match: GenericMinigameMatch } {
  const state = unlockIslandMapState(raw, now, siteId);
  const prev = state.minigames[siteId] || { wins: 0, plays: 0, activeMatch: null };
  const match: GenericMinigameMatch = {
    siteId,
    status: "active",
    round: 1,
    totalRounds: 3,
    shieldAvailable: siteId === "dorias_casino",
    questionIds: siteId === "limeiro_quiz" ? pickQuizQuestionIds(random) : [],
    history: [],
    startedAt: Math.max(0, int(now, Date.now())),
    finishedAt: null,
    rewardClaimed: null,
  };
  state.minigames[siteId] = {
    wins: prev.wins,
    plays: prev.plays + 1,
    activeMatch: match,
  };
  return { state, match };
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
  }: { now?: number; random?: () => number; ownedAltIds?: Set<string> } = {},
): GenericMinigameResolution {
  let state = normalizeIslandMapState(raw);
  if (!state.minigames[siteId]?.activeMatch || state.minigames[siteId]!.activeMatch!.status !== "active") {
    state = startMapMinigameMatch(state, siteId, { now, random }).state;
  }
  const rec = state.minigames[siteId]!;
  const match = rec.activeMatch!;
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
    const face = Math.floor(r * 20) + 1; // 1..19 Great Luck, 20 Great Curse (or slightly higher tension on bold!)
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
    if (firstTimeChampion) {
      state.achievements.push(achId);
      const cardId = site.rewardCardId!;
      const alreadyHasAlt = !site.rewardStereo && ownedAltIds.has(cardId);
      reward = {
        firstTimeChampion: true,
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
    hasInsightBuff: boolean;
  };
  minigames: IslandMapState["minigames"];
  hasTruthSword: boolean;
  hasInsightBuff: boolean;
}

export function buildIslandMapView(
  raw: unknown,
  { ownedCardIds = new Set<string>() }: { ownedCardIds?: Set<string> } = {},
): IslandMapView {
  const state = normalizeIslandMapState(raw);
  const earnedSet = new Set(state.achievements);
  const unlockedSet = new Set(state.unlockedSites);
  const activeRound = state.rps.activeMatch?.status === "active" ? state.rps.activeMatch.round : 1;
  const hasInsightBuff = ownedCardIds.has("1015") || ownedCardIds.has("011");
  const hasTruthSword = ownedCardIds.has("083");

  const sites: IslandMapSiteView[] = ISLAND_MAP_SITES.map((s) => {
    const discovered = s.status === "portal" ? state.unlocked : unlockedSet.has(s.id);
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
    return {
      ...s,
      discovered,
      completed,
      wins,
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
      championEarned: earnedSet.has(ANTOKIBA_RPS_ACHIEVEMENT_ID),
      currentOpponent: getOpponentForRound(activeRound),
      hasInsightBuff,
    },
    minigames: state.minigames,
    hasTruthSword,
    hasInsightBuff,
  };
}
