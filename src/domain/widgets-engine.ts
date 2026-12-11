/* ============================================================================
 * GREED ISLAND v2 — 38+ Diversified Workbench Widgets & Creature Buff Engine
 *
 * Pure deterministic state machine (Master Construction Plan §四.3 & M4):
 *   - Batch 4.1 (9):  Creature Partners & Stance Buffs (049, 051, 050, 035, 098, 096, 099, 054, 585)
 *   - Batch 4.2 (10): Hazy Incubation Eggs (037–045 Master Eggs + 007 Pregnancy Stones)
 *   - Batch 4.3 (9):  Shop Privileges, Pool Sculpting & Forging (027, 004, 014, 029, 072, 036, 097, 003, 063)
 *   - Batch 4.4 (10): Fortune & Fate Manipulation (013, 025, 015, 024, 011, 020, 012, 060, 034, 061)
 *   - Group 5   (11): Core Treasury & Work Helpers (022, 046, 006, 008, 009, 089, 056, 069, 093, 026, 062)
 *
 * Copy redlines strictly enforced:
 *   - shortTitle <= 7 chars
 *   - statusLine <= 10 chars
 *   - effectLine <= 18 chars
 *   - actionLabel <= 5 chars
 *   - ZERO Emoji, ZERO currency letter "J", ZERO banned slang.
 * ============================================================================ */

import type {
  ActiveBuffAccent,
  ActiveBuffBadge,
  SubAffix,
  WidgetCategory,
  WidgetInteractionPayload,
  WidgetInteractionResult,
  WidgetManifest,
  WidgetRuntimeView,
  WidgetStateEntry,
  WidgetVisualStatus,
} from "./types.ts";
import { computeCardLevelFromExp, getCatalogCard } from "./cards-catalog.ts";
import { evaluateCardSubAffixMods, mergeRolledSubAffixV5, rollSubAffixV5 } from "./sub-affixes.ts";

const MIN_MS = 60 * 1000;

export const EGG_WIDGET_IDS: readonly string[] = Object.freeze([
  "037", "038", "039", "040", "041", "042", "043", "044", "045", "007",
]);

const EGG_SET = new Set(EGG_WIDGET_IDS);

const EGG_HAZY_OMENS: Readonly<Record<string, [string, string, string]>> = Object.freeze({
  "037": ["蛋壳微微发烫", "内里传出律动节拍", "金芒裂纹跃跃欲试"],
  "038": ["壳面浮起淡彩纹", "隐约映出虹色光晕", "星辉纹路遍布蛋壳"],
  "039": ["蛋身沉稳如玉石", "隐隐传来低沉回响", "王冠裂纹正在舒展"],
  "040": ["轻贴耳畔似有清音", "壳内共鸣愈发清晰", "弦音震颤欲破壳出"],
  "041": ["壳表沾着微凉云气", "蛋身轻盈微微悬浮", "疾风星芒撕开裂缝"],
  "042": ["淡墨纹路悄然蔓延", "纸页沙沙声自内出", "金墨满壳即将破茧"],
  "043": ["壳内似有清脆骰声", "好运微光时明时灭", "金红星纹骤然亮起"],
  "044": ["蛋影随光线变幻", "隐约传来幕启掌声", "聚光裂隙已然绽开"],
  "045": ["蛋壳镀上一层暖金", "内里传出算珠轻响", "满壳金辉准备现世"],
  "007": ["石心泛起温润脉动", "星尘在石纹间流转", "秘宝气息已近满溢"],
});

const EGG_AWAKE_BUFFS: Readonly<
  Record<string, { label: string; detail: string; accent: ActiveBuffAccent }>
> = Object.freeze({
  "037": { label: "体魄大师 · 产速 +25%", detail: "破壳觉醒：所有组件产出与充能速度 +25%", accent: "coral" },
  "038": { label: "艺术大师 · 异画 ×1.45", detail: "破壳觉醒：全幅异画概率 ×1.45", accent: "pink" },
  "039": { label: "统御大师 · 折扣 +8%", detail: "破壳觉醒：全店卡包常驻额外 8% 折扣", accent: "sun" },
  "040": { label: "乐理大师 · 旅途 +25%", detail: "破壳觉醒：旅途事件进度推进 +25%", accent: "violet" },
  "041": { label: "领航大师 · 多开 +18%", detail: "破壳觉醒：拆包额外多开 1 张卡概率 +18%", accent: "sky" },
  "042": { label: "文豪大师 · 经验 +40%", detail: "破壳觉醒：在岗卡牌成长经验效率 +40%", accent: "leaf" },
  "043": { label: "奇运大师 · 奇运 +40%", detail: "破壳觉醒：奇运积蓄效率 +40%", accent: "sun" },
  "044": { label: "千面大师 · 双倍 +12%", detail: "破壳觉醒：组件触发 12% 概率触发双倍", accent: "pink" },
  "045": { label: "商道大师 · 折扣 +12%", detail: "破壳觉醒：全店卡包常驻 12% 折扣", accent: "sun" },
  "007": { label: "孕育秘石 · 定期诞卡", detail: "觉醒完成：蓄满一轮可诞下高稀有指定卡", accent: "violet" },
});

function manifest(m: WidgetManifest): WidgetManifest {
  return Object.freeze(m);
}

export const WIDGET_MANIFESTS: Readonly<Record<string, WidgetManifest>> = Object.freeze({
  /* ---------- Batch 4.1: 9 Creature Partners & Stance Buffs ---------- */
  "049": manifest({
    cardId: "049",
    title: "掌上人鱼",
    shortTitle: "掌上人鱼",
    category: "creature",
    mode: "half_tile",
    maxLevel: 5,
    accent: "sea",
    icon: "mermaid",
    isTimedOutput: true,
    cooldownMs: 4 * MIN_MS,
    stances: [
      { id: "coral", label: "珊瑚浅滩", short: "浅滩", buffLabel: "浅滩 · 奇运提升", accent: "sun" },
      { id: "abyss", label: "深海星渊", short: "深海", buffLabel: "深海 · 异画提升", accent: "sea" },
      { id: "pearl", label: "珍珠暖流", short: "暖流", buffLabel: "暖流 · 旅途加速", accent: "sky" },
    ],
    actionLabel: "投喂海露",
    effectLine: "切水域获奇运、异画或旅途 Buff",
  }),
  "051": manifest({
    cardId: "051",
    title: "掌上飞龙",
    shortTitle: "掌上飞龙",
    category: "creature",
    mode: "drawer",
    maxLevel: 5,
    accent: "coral",
    icon: "dragon",
    isTimedOutput: true,
    cooldownMs: 6 * MIN_MS,
    stances: [
      { id: "warm", label: "暖翼栖息", short: "暖翼", buffLabel: "暖翼 · 产速提升", accent: "coral" },
      { id: "patrol", label: "巡空戒备", short: "巡空", buffLabel: "巡空 · 破壁夺咒", accent: "violet" },
    ],
    actionLabel: "刷新 CD",
    effectLine: "双姿增益，满能刷新 1 组件 CD",
  }),
  "050": manifest({
    cardId: "050",
    title: "掌上恐龙",
    shortTitle: "掌上恐龙",
    category: "creature",
    mode: "half_tile",
    maxLevel: 5,
    accent: "leaf",
    icon: "dino",
    isTimedOutput: true,
    cooldownMs: 5 * MIN_MS,
    stances: [
      { id: "rock", label: "岩窟甲龙", short: "甲龙", buffLabel: "甲龙 · 多开护盾", accent: "sun" },
      { id: "jungle", label: "丛林迅猛龙", short: "迅猛", buffLabel: "迅猛 · 新卡权重", accent: "leaf" },
      { id: "sky", label: "雷鸣翼龙", short: "翼龙", buffLabel: "翼龙 · 先手必逃", accent: "sky" },
    ],
    actionLabel: "培育进化",
    effectLine: "三栖进化，获多开/新卡/对战增益",
  }),
  "035": manifest({
    cardId: "035",
    title: "变色龙猫",
    shortTitle: "变色龙猫",
    category: "creature",
    mode: "drawer",
    maxLevel: 3,
    accent: "violet",
    icon: "chameleon",
    isTimedOutput: false,
    cooldownMs: 0,
    actionLabel: "拟态锁定",
    effectLine: "拟态伙伴，Buff 增 40-70%",
  }),
  "098": manifest({
    cardId: "098",
    title: "银犬",
    shortTitle: "炼银银犬",
    category: "creature",
    mode: "drawer",
    maxLevel: 5,
    accent: "sky",
    icon: "silver_bowl",
    isTimedOutput: false,
    cooldownMs: 0,
    actionLabel: "炼银兑宝",
    effectLine: "重复卡攒白银，满槽换半价券或经验瓶",
  }),
  "096": manifest({
    cardId: "096",
    title: "千里眼之蛇",
    shortTitle: "千里眼蛇",
    category: "creature",
    mode: "drawer",
    maxLevel: 5,
    accent: "leaf",
    icon: "snake",
    isTimedOutput: true,
    cooldownMs: 5 * MIN_MS,
    actionLabel: "饲蛇炼咒",
    effectLine: "喂多余重复卡，吐出实用咒语卡",
  }),
  "099": manifest({
    cardId: "099",
    title: "佣人熊猫",
    shortTitle: "佣人熊猫",
    category: "creature",
    mode: "half_tile",
    maxLevel: 3,
    accent: "sun",
    icon: "bell",
    isTimedOutput: true,
    cooldownMs: 3 * MIN_MS,
    actionLabel: "管家代领",
    effectLine: "一键代领，换组CD减半、上限+1",
  }),
  "054": manifest({
    cardId: "054",
    title: "千年凤蝶",
    shortTitle: "千年凤蝶",
    category: "creature",
    mode: "half_tile",
    maxLevel: 5,
    accent: "pink",
    icon: "butterfly",
    isTimedOutput: false,
    cooldownMs: 0,
    actionLabel: "挥撒鳞粉",
    effectLine: "A+ 副词条率提升，撒粉下包保底",
  }),
  "585": manifest({
    cardId: "585",
    title: "泡泡马",
    shortTitle: "泡泡马",
    category: "creature",
    mode: "drawer",
    maxLevel: 3,
    accent: "coral",
    icon: "bubble",
    isTimedOutput: true,
    cooldownMs: 5 * MIN_MS,
    actionLabel: "戳破念泡",
    effectLine: "戳 4 念泡，获闪避或返券 Buff",
  }),

  /* ---------- Batch 4.2: 10 Hazy Incubation Eggs ---------- */
  "037": manifest({ cardId: "037", title: "运动员之蛋", shortTitle: "大师蛋·体", category: "egg", mode: "half_tile", maxLevel: 2, accent: "coral", icon: "egg", isTimedOutput: true, cooldownMs: 3 * MIN_MS, actionLabel: "掌心温养", effectLine: "温养推进孵化，满阶破壳觉醒大师祝福" }),
  "038": manifest({ cardId: "038", title: "艺术家之蛋", shortTitle: "大师蛋·艺", category: "egg", mode: "half_tile", maxLevel: 2, accent: "pink", icon: "egg", isTimedOutput: true, cooldownMs: 3 * MIN_MS, actionLabel: "掌心温养", effectLine: "温养推进孵化，满阶破壳觉醒大师祝福" }),
  "039": manifest({ cardId: "039", title: "政治家之蛋", shortTitle: "大师蛋·政", category: "egg", mode: "half_tile", maxLevel: 2, accent: "sun", icon: "egg", isTimedOutput: true, cooldownMs: 3 * MIN_MS, actionLabel: "掌心温养", effectLine: "温养推进孵化，满阶破壳觉醒大师祝福" }),
  "040": manifest({ cardId: "040", title: "音乐家之蛋", shortTitle: "大师蛋·乐", category: "egg", mode: "half_tile", maxLevel: 2, accent: "violet", icon: "egg", isTimedOutput: true, cooldownMs: 3 * MIN_MS, actionLabel: "掌心温养", effectLine: "温养推进孵化，满阶破壳觉醒大师祝福" }),
  "041": manifest({ cardId: "041", title: "飞行员之蛋", shortTitle: "大师蛋·航", category: "egg", mode: "half_tile", maxLevel: 2, accent: "sky", icon: "egg", isTimedOutput: true, cooldownMs: 3 * MIN_MS, actionLabel: "掌心温养", effectLine: "温养推进孵化，满阶破壳觉醒大师祝福" }),
  "042": manifest({ cardId: "042", title: "作家之蛋", shortTitle: "大师蛋·文", category: "egg", mode: "half_tile", maxLevel: 2, accent: "leaf", icon: "egg", isTimedOutput: true, cooldownMs: 3 * MIN_MS, actionLabel: "掌心温养", effectLine: "温养推进孵化，满阶破壳觉醒大师祝福" }),
  "043": manifest({ cardId: "043", title: "赌徒之蛋", shortTitle: "大师蛋·运", category: "egg", mode: "half_tile", maxLevel: 2, accent: "sun", icon: "egg", isTimedOutput: true, cooldownMs: 3 * MIN_MS, actionLabel: "掌心温养", effectLine: "温养推进孵化，满阶破壳觉醒大师祝福" }),
  "044": manifest({ cardId: "044", title: "演员之蛋", shortTitle: "大师蛋·演", category: "egg", mode: "half_tile", maxLevel: 2, accent: "pink", icon: "egg", isTimedOutput: true, cooldownMs: 3 * MIN_MS, actionLabel: "掌心温养", effectLine: "温养推进孵化，满阶破壳觉醒大师祝福" }),
  "045": manifest({ cardId: "045", title: "社长之蛋", shortTitle: "大师蛋·商", category: "egg", mode: "half_tile", maxLevel: 2, accent: "sun", icon: "egg", isTimedOutput: true, cooldownMs: 3 * MIN_MS, actionLabel: "掌心温养", effectLine: "温养推进孵化，满阶破壳觉醒大师祝福" }),
  "007": manifest({ cardId: "007", title: "怀孕之石", shortTitle: "怀孕之石", category: "egg", mode: "half_tile", maxLevel: 2, accent: "violet", icon: "egg", isTimedOutput: true, cooldownMs: 4 * MIN_MS, actionLabel: "掌心温养", effectLine: "蓄满破壳觉醒，每轮诞下高阶指定卡" }),

  /* ---------- Batch 4.3: 9 Shop Privilege, Pool Sculpting & Forge ---------- */
  "027": manifest({ cardId: "027", title: "万用通行回数券", shortTitle: "通行回数券", category: "shop_forge", mode: "half_tile", maxLevel: 5, accent: "leaf", icon: "ticket", isTimedOutput: false, cooldownMs: 0, actionLabel: "撕券进阶", effectLine: "买包集章进阶，全店 6-20% 折扣" }),
  "004": manifest({ cardId: "004", title: "美肌温泉", shortTitle: "美肌温泉", category: "shop_forge", mode: "half_tile", maxLevel: 5, accent: "pink", icon: "spring", isTimedOutput: false, cooldownMs: 0, actionLabel: "沐浴开运", effectLine: "拆包升温沐浴注奇运，异画增幅" }),
  "014": manifest({ cardId: "014", title: "断缘之剪", shortTitle: "断缘之剪", category: "shop_forge", mode: "drawer", maxLevel: 5, accent: "coral", icon: "shears", isTimedOutput: false, cooldownMs: 0, actionLabel: "剪影剔除", effectLine: "剪掉已收录普通卡，移出抽卡池" }),
  "029": manifest({ cardId: "029", title: "强制预约券", shortTitle: "强制预约券", category: "shop_forge", mode: "drawer", maxLevel: 5, accent: "sun", icon: "stamp", isTimedOutput: true, cooldownMs: 8 * MIN_MS, actionLabel: "盖章预约", effectLine: "预约指定卡包，到点签收特批折价券" }),
  "072": manifest({ cardId: "072", title: "疯狂博士整形机", shortTitle: "博士整形机", category: "shop_forge", mode: "stage", maxLevel: 3, accent: "violet", icon: "forge", isTimedOutput: true, cooldownMs: 10 * MIN_MS, actionLabel: "进入手术室", effectLine: "95% 觉醒或重铸 A+ 副词条" }),
  "036": manifest({ cardId: "036", title: "回收屋", shortTitle: "回收屋", category: "shop_forge", mode: "drawer", maxLevel: 5, accent: "sky", icon: "repair", isTimedOutput: true, cooldownMs: 15 * MIN_MS, actionLabel: "闭门重炼", effectLine: "2重复卡锁门15分重炼，偷看作废" }),
  "097": manifest({ cardId: "097", title: "3D相机", shortTitle: "3D 相机", category: "shop_forge", mode: "drawer", maxLevel: 5, accent: "sea", icon: "camera", isTimedOutput: true, cooldownMs: 7 * MIN_MS, actionLabel: "立体快门", effectLine: "拍摄在岗组件，无视 CD 触发一次" }),
  "003": manifest({ cardId: "003", title: "涌水之壶", shortTitle: "涌水之壶", category: "shop_forge", mode: "half_tile", maxLevel: 5, accent: "sea", icon: "jar", isTimedOutput: true, cooldownMs: 6 * MIN_MS, actionLabel: "倾倒清泉", effectLine: "满1440L倾倒，全场CD缩半" }),
  "063": manifest({ cardId: "063", title: "虚拟餐厅", shortTitle: "虚拟餐厅", category: "shop_forge", mode: "stage", maxLevel: 3, accent: "coral", icon: "chef", isTimedOutput: true, cooldownMs: 8 * MIN_MS, actionLabel: "主厨点餐", effectLine: "三道菜品合成经验/加速/旅途增益" }),

  /* ---------- Batch 4.4a: 10 Fortune & Fate Manipulation ---------- */
  "013": manifest({ cardId: "013", title: "幸运存折", shortTitle: "幸运存折", category: "fortune_fate", mode: "half_tile", maxLevel: 5, accent: "sun", icon: "passbook", isTimedOutput: false, cooldownMs: 0, actionLabel: "提取大吉", effectLine: "记录奇运，满百提取必出高罕并提高底运" }),
  "025": manifest({ cardId: "025", title: "风险骰子", shortTitle: "风险骰子", category: "fortune_fate", mode: "stage", maxLevel: 5, accent: "coral", icon: "dice", isTimedOutput: false, cooldownMs: 0, actionLabel: "进入赌台", effectLine: "进入 3D 赌台投掷二十面风险骰" }),
  "015": manifest({ cardId: "015", title: "任性魔神", shortTitle: "任性魔神", category: "fortune_fate", mode: "stage", maxLevel: 1, accent: "violet", icon: "lamp", isTimedOutput: true, cooldownMs: 12 * MIN_MS, actionLabel: "摩擦神灯", effectLine: "蓄满愿力召唤魔神，三选一强力心愿奖励" }),
  "024": manifest({ cardId: "024", title: "如果电视", shortTitle: "如果电视", category: "fortune_fate", mode: "stage", maxLevel: 3, accent: "sky", icon: "tv", isTimedOutput: true, cooldownMs: 6 * MIN_MS, actionLabel: "调台锁定", effectLine: "调 3 预告频道，钦定下次事件类型" }),
  "011": manifest({ cardId: "011", title: "黄金天秤", shortTitle: "黄金天秤", category: "fortune_fate", mode: "drawer", maxLevel: 3, accent: "sun", icon: "scale", isTimedOutput: true, cooldownMs: 6 * MIN_MS, actionLabel: "权衡机缘", effectLine: "二选一获益，并在事件高亮最优项" }),
  "020": manifest({
    cardId: "020",
    title: "心度计",
    shortTitle: "心度计",
    category: "fortune_fate",
    mode: "half_tile",
    maxLevel: 3,
    accent: "sun",
    icon: "watch",
    isTimedOutput: false,
    cooldownMs: 0,
    stances: [
      { id: "12", label: "12点 · 澄心", short: "12点", buffLabel: "12点 · 奇运守护", accent: "sun" },
      { id: "3", label: "3点 · 远行", short: "3点", buffLabel: "3点 · 旅途 +35%", accent: "sea" },
      { id: "6", label: "6点 · 蓄宝", short: "6点", buffLabel: "6点 · 积蓄 +20%", accent: "leaf" },
      { id: "9", label: "9点 · 奇遇", short: "9点", buffLabel: "9点 · 高罕波动", accent: "violet" },
    ],
    actionLabel: "拨动指针",
    effectLine: "拨动四档指针切换常驻增益",
  }),
  "012": manifest({ cardId: "012", title: "黄金辞典", shortTitle: "黄金辞典", category: "fortune_fate", mode: "drawer", maxLevel: 5, accent: "sun", icon: "dictionary", isTimedOutput: true, cooldownMs: 8 * MIN_MS, actionLabel: "翻阅词页", effectLine: "点亮当日猎人关键词，获得限时词灵悬赏" }),
  "060": manifest({ cardId: "060", title: "失物速递", shortTitle: "失物速递", category: "fortune_fate", mode: "drawer", maxLevel: 3, accent: "sky", icon: "parcel", isTimedOutput: true, cooldownMs: 7 * MIN_MS, actionLabel: "签收包裹", effectLine: "三件失物包裹挑一签收，拆出好礼" }),
  "034": manifest({ cardId: "034", title: "万能问卷", shortTitle: "万能问卷", category: "fortune_fate", mode: "drawer", maxLevel: 3, accent: "sea", icon: "survey", isTimedOutput: true, cooldownMs: 6 * MIN_MS, actionLabel: "投递问卷", effectLine: "换保留卡线索、旅途与下次看穿 2 卡" }),
  "061": manifest({ cardId: "061", title: "投币式体检", shortTitle: "投币体检", category: "fortune_fate", mode: "drawer", maxLevel: 3, accent: "leaf", icon: "checkup", isTimedOutput: true, cooldownMs: 5 * MIN_MS, actionLabel: "拉杆体检", effectLine: "投 10 金币体检，获成长提速或觉醒" }),

  /* ---------- Batch 4.4b: Core Treasury & Work Output ---------- */
  "022": manifest({ cardId: "022", title: "脱拉A梦", shortTitle: "脱拉A梦", category: "treasury", mode: "half_tile", maxLevel: 5, accent: "sun", icon: "pouch", isTimedOutput: true, cooldownMs: 5 * MIN_MS, actionLabel: "领取金币", effectLine: "四次元腹袋稳健蓄格产出金币，升级扩容" }),
  "046": manifest({ cardId: "046", title: "金粉少女", shortTitle: "金粉少女", category: "treasury", mode: "drawer", maxLevel: 5, accent: "sun", icon: "gold_dust", isTimedOutput: true, cooldownMs: 6 * MIN_MS, actionLabel: "擦集金星", effectLine: "擦集金星，手动收集多得 30% 金币" }),
  "006": manifest({ cardId: "006", title: "产酒之泉", shortTitle: "产酒之泉", category: "treasury", mode: "drawer", maxLevel: 5, accent: "coral", icon: "wine", isTimedOutput: true, cooldownMs: 4 * MIN_MS, actionLabel: "观色开坛", effectLine: "观酒色择机开坛，陈酿越久单价越高" }),
  "008": manifest({ cardId: "008", title: "不可思议之池", shortTitle: "奇异鱼塘", category: "treasury", mode: "stage", maxLevel: 5, accent: "sea", icon: "pond", isTimedOutput: true, cooldownMs: 4 * MIN_MS, actionLabel: "捕捞鱼群", effectLine: "投放鱼苗成倍繁殖，捕捞兑付金币与奇遇" }),
  "009": manifest({ cardId: "009", title: "丰收之树", shortTitle: "丰收之树", category: "treasury", mode: "half_tile", maxLevel: 5, accent: "leaf", icon: "tree", isTimedOutput: true, cooldownMs: 5 * MIN_MS, actionLabel: "摇落金果", effectLine: "结满 6 颗金果摇落，满树额外掉券" }),
  "089": manifest({ cardId: "089", title: "税务长的护手", shortTitle: "税务护手", category: "treasury", mode: "half_tile", maxLevel: 5, accent: "sun", icon: "tax", isTimedOutput: false, cooldownMs: 0, actionLabel: "领取退税", effectLine: "每次买包自动沉淀退税，随时开启领取" }),
  "056": manifest({ cardId: "056", title: "回忆照相馆", shortTitle: "回忆照相", category: "treasury", mode: "half_tile", maxLevel: 3, accent: "violet", icon: "camera", isTimedOutput: true, cooldownMs: 6 * MIN_MS, actionLabel: "暗房复刻", effectLine: "暗房显影复刻上次金币产出的一部分收益" }),
  "069": manifest({ cardId: "069", title: "长老的生发药", shortTitle: "长老生发", category: "treasury", mode: "half_tile", maxLevel: 5, accent: "leaf", icon: "jar", isTimedOutput: true, cooldownMs: 5 * MIN_MS, actionLabel: "领取高产", effectLine: "后期阶梯成长型打工产出，满级收益丰厚" }),
  "093": manifest({ cardId: "093", title: "人生图鉴", shortTitle: "人生图鉴", category: "treasury", mode: "half_tile", maxLevel: 5, accent: "sun", icon: "dictionary", isTimedOutput: true, cooldownMs: 6 * MIN_MS, actionLabel: "领取稿酬", effectLine: "按当前图鉴收录里程碑定期发放稿酬" }),
  "026": manifest({ cardId: "026", title: "七个工作小矮人", shortTitle: "工作小矮人", category: "treasury", mode: "half_tile", maxLevel: 3, accent: "leaf", icon: "bell", isTimedOutput: false, cooldownMs: 0, actionLabel: "代班打工", effectLine: "代班打工，产出类组件提速 +35%" }),
  "062": manifest({ cardId: "062", title: "国王俱乐部", shortTitle: "国王俱乐部", category: "treasury", mode: "half_tile", maxLevel: 3, accent: "sun", icon: "stamp", isTimedOutput: false, cooldownMs: 0, actionLabel: "激励首格", effectLine: "打工加速 Buff，在岗成长经验提速" }),
});

export const WIDGET_CARD_IDS: readonly string[] = Object.freeze(Object.keys(WIDGET_MANIFESTS));

/**
 * Concise 1-line primary affix descriptions for all non-widget deckable cards.
 * Rules: name is ALWAYS 100% identical to card.name; zero Balatro arithmetic jargon.
 */
export const PASSIVE_PRIMARY_EFFECTS: Readonly<Record<string, string>> = Object.freeze({
  "000": "全书在岗卡牌主效果与副词条同步升阶",
  "001": "奇兽伙伴成长加速，并在迷雾事件中庇护",
  "002": "Book! 容量额外 +2 页，并提升旅途收获",
  "005": "放入不占书页，并让紧邻卡牌同样不占页",
  "010": "旅途事件触发稀有奇遇与主线线索概率翻倍",
  "016": "强化在岗伙伴的被动增益与成长效率",
  "017": "常驻全幅异画增幅，并大幅提升奇运回涌",
  "018": "连续购买同款卡包时逐次叠加额外折扣",
  "019": "免疫岛屿事件中的所有负面惩罚与扣币",
  "021": "猎人对决开局直接看穿对手下一步意图",
  "023": "每次触发旅途事件额外附赠随机实用好礼",
  "028": "切换 Book! 预设或调整姿态时额外送奇运",
  "030": "遭遇风险骰子大凶或波折时减免一半损失",
  "031": "强化在岗组件互动收益，额外推进旅途",
  "032": "领取产出或奇运时额外附带一份共鸣回礼",
  "033": "放宽 Book! 编排限制，辅助邻位伙伴成长",
  "047": "在岗定时产出与充能组件冷却速度 ×1.6",
  "048": "在岗期间为相邻卡牌提升副词条生效档位",
  "052": "每次抽到本卡时立刻献上 25 金币珍珠礼金",
  "053": "提升生态包奇兽出现率与奇兽伙伴亲密成长",
  "055": "遭遇对手抢夺后积蓄战意，下场对决收益翻倍",
  "057": "Book! 容量额外 +2 页，稳固在岗组件状态",
  "058": "在岗期间有概率让组件互动连续生效两次",
  "059": "提升打工产出类组件的金币收益与成长速度",
  "064": "高额放大商店奇运积累与全幅异画出现率",
  "065": "在岗卡牌每次触发互动额外多得 +1 成长经验",
  "066": "Book! 保留空页时，提升全场组件冷却速度",
  "067": "放入 Book! 后稳步提高旅途事件奖励档位",
  "068": "显著强化在岗组件连续触发与成长上限",
  "070": "强化打工类与探索类组件的保底金币产出",
  "071": "提升拆包多开 1 张卡与返还卡包券的概率",
  "073": "高风险高回报，显著放大全幅异画与珍品率",
  "074": "在岗伙伴越多，全队打工与奇运加成越高",
  "075": "大幅提升极品奇遇权重，奇遇波动更刺激",
  "076": "拆包与事件互动后加速推进岛屿旅途进度",
  "077": "常驻全幅异画出现率 ×1.5",
  "078": "Book! 留出空页时大幅提升高罕卡与异画率",
  "079": "常驻全幅异画增幅，并强化奇运底线回涌",
  "080": "放入不占书页，且让右侧卡牌仅占半页",
  "081": "常驻奇运底线回涌，并加速工作台产出节奏",
  "082": "猎人对决被对手偷袭时自动反击夺回 1 张卡",
  "083": "猎人对决施放进攻咒语时无视对手防壁与暗幕",
  "084": "挡下风险骰子大凶，且对决防壁升级为反射",
  "085": "猎人对决开局自动获得 1 层免伤念甲护盾",
  "086": "猎人对决逃跑必成功，并顺手震落对手战利品",
  "087": "免疫大凶厄运与传送类咒语，守护已得战利品",
  "088": "大幅增强对决压制力，更快击溃对手气势",
  "090": "交手过的对手再次相遇时直接全明牌展示底牌",
  "091": "猎人对决每回合允许连续施放 2 张对决咒语",
  "092": "在岗时协助复制首格伙伴的常驻增益效果",
  "094": "猎人对决偷窃时优先锁定对手最稀有的卡牌",
  "095": "面对拦路事件可从容脱身并保留全部战利品",
  "100": "每解锁一款卡包，提升全岛旅途探索效率",
  "101": "每解锁一款卡包，提升稀有奇遇与旅途奖励",
  "102": "商店卡包降价 8%，并提升拆包返券概率",
  "110": "全店卡包降价 10%，且全幅异画出现率 ×1.3",
  "163": "虚弱的村民，期待救治后蜕变为健康村民",
  "263": "精神抖擞的村民，在岗时定期送上旅途谢礼",
  "266": "玛莎多拉商路通行，常驻全店卡包降价 5%",
  "572": "沉稳巨躯，在岗大幅提升打工产出与对决气势",
  "598": "与奇兽伙伴同行时，提升旅途进度与成长速度",
  "607": "每次抽到本卡时立刻兑付 10 金币现钞",
  "673": "微光绿藻，在岗提供温和的奇运与成长辅助",
  "697": "常驻全幅异画出现率小幅提升（×1.08）",
  "711": "灵巧巡游，在岗微幅加速组件充能与旅途进度",
  "1217": "岛屿鲜鱼，在岗为水栖奇兽与池塘提供加成",
  "7018": "深水珍稀奇鱼，在岗提升水栖伙伴成长与奇运",
  "14170": "特种燃油，辅助机械类与锻造类组件提速",
  "21449": "朴实垫石，在岗提供稳健的旅途与基础守护",
  "25008": "厚重岩石，在岗稳固对决防线与打工节拍",
  "unnumbered-antique-clock": "黄铜座钟，令在岗组件运转与冷却略微加快",
  "unnumbered-cursed-statue-of-lady-luck": "极端际遇，放大拆包高罕波动与奇遇惊喜",
  "unnumbered-gold-dust-girl-guard": "沉默铁卫，守护金粉秘宝并略微提升奇运",
  "unnumbered-holy-golden-flag": "庄严战旗，在猎人对决正面交锋中增强气势",
  "unnumbered-non-beckoning-cat": "偏爱异色珍品，常驻全幅异画出现率 ×1.5",
  "unnumbered-someones-colored-paper": "资深猎人签名，按图鉴收录推进旅途收获",
  "unnumbered-white-spear-of-glory": "骑士长枪，猎人对决中强化穿透与压制力",
});

export function getPrimaryAffixView(
  card: { id: string; name: string; type?: string } | null | undefined,
  opts: { exp?: number; hasAltArt?: boolean } = {},
): {
  cardId: string;
  name: string;
  effectLine: string;
  isWidget: boolean;
  level: number;
  maxLevel: number;
  exp: number;
  nextExp: number | null;
  progress: number;
  maxed: boolean;
  hasAltArt: boolean;
  altBoostLabel: string | null;
} | null {
  if (!card) return null;
  const cid = String(card.id);
  const m = WIDGET_MANIFESTS[cid] ?? null;
  const isEgg = EGG_SET.has(cid);
  const lv = computeCardLevelFromExp(opts.exp ?? 0, m?.maxLevel ?? 5, isEgg);
  const hasAltArt = Boolean(opts.hasAltArt);
  return {
    cardId: cid,
    name: card.name,
    effectLine: m?.effectLine ?? PASSIVE_PRIMARY_EFFECTS[cid] ?? `${card.name}专属特权生效`,
    isWidget: Boolean(m),
    level: lv.level,
    maxLevel: lv.maxLevel,
    exp: lv.exp,
    nextExp: lv.nextExp,
    progress: lv.progress,
    maxed: lv.maxed,
    hasAltArt,
    altBoostLabel: hasAltArt ? "全幅异画 · 主效果 +20% · 双副词条槽" : null,
  };
}

export function getWidgetManifest(cardId: string): WidgetManifest | null {
  return WIDGET_MANIFESTS[String(cardId)] ?? null;
}

export interface WidgetEngineBookState {
  deck?: string[];
  cardExp?: Record<string, number>;
  v5Affixes?: Record<string, { unlocked: SubAffix[]; equipped: string[] }>;
  widgets?: Record<string, WidgetStateEntry>;
  activeTempBuffs?: Array<{
    id: string;
    cardId: string;
    label: string;
    detail: string;
    accent: ActiveBuffAccent;
    chargesLeft?: number;
    expiresAt?: number | null;
    kind: string;
    value?: number;
    packId?: string;
    keyword?: string;
  }>;
  eventGauge?: {
    current: number;
    max: number;
    overflowStored: number;
    maxOverflow: number;
    ready: boolean;
    lockedNextType: "fortune" | "duel" | "story" | null;
    nextMainStoryId: string | null;
    completedMainStoryIds: string[];
    spotlightActive: boolean;
  };
  freePacks?: Record<string, number>;
  severed?: string[];
  stats?: Record<string, number>;
}

export interface WidgetEngineContext {
  now?: number;
  random?: () => number;
  walletCoins?: number;
  luck?: number;
  ownedCardIds?: Set<string> | string[];
  altCardIds?: Set<string> | string[];
  collection?: Record<string, number>;
  unlockedPacks?: string[];
  /** Live Risky Dice state from session.dice (single source of truth for 025) */
  dice?: {
    ownsDice?: boolean;
    charges?: number;
    maxCharges?: number;
    nextInMs?: number;
  } | null;
}

function ensureWidgetEntry(bookState: WidgetEngineBookState, cardId: string, now: number): WidgetStateEntry {
  if (!bookState.widgets || typeof bookState.widgets !== "object") {
    bookState.widgets = {};
  }
  const existing = bookState.widgets[cardId];
  if (existing && typeof existing === "object") {
    if (!existing.custom || typeof existing.custom !== "object") existing.custom = {};
    return existing;
  }
  const m = getWidgetManifest(cardId);
  const created: WidgetStateEntry = {
    cardId,
    stance: m?.stances?.[0]?.id,
    targetCardId: null,
    progress: 0,
    charges: 0,
    accrualAt: now,
    cooldownUntil: 0,
    lastTriggeredAt: 0,
    hatched: false,
    custom: {},
  };
  bookState.widgets[cardId] = created;
  return created;
}

function cardLevelOf(bookState: WidgetEngineBookState, cardId: string): {
  level: number;
  maxLevel: number;
  exp: number;
  nextExp: number | null;
  progress: number;
  maxed: boolean;
} {
  const m = getWidgetManifest(cardId);
  const isEgg = EGG_SET.has(cardId);
  const exp = Math.max(0, Math.floor(Number(bookState.cardExp?.[cardId]) || 0));
  return computeCardLevelFromExp(exp, m?.maxLevel ?? 5, isEgg);
}

function toSet(v?: Set<string> | string[]): Set<string> {
  if (v instanceof Set) return v;
  return new Set(Array.isArray(v) ? v.map(String) : []);
}

function lerpLevel(min: number, max: number, level: number, maxLevel: number): number {
  if (maxLevel <= 1) return max;
  const t = Math.max(0, Math.min(1, (level - 1) / (maxLevel - 1)));
  return Number((min + (max - min) * t).toFixed(3));
}

export interface EvaluatedBuffModifiers {
  badges: ActiveBuffBadge[];
  shopDiscountPct: number;
  altMult: number;
  luckGainMult: number;
  eventProgressMult: number;
  widgetSpeedMult: number;
  unownedWeightMult: number;
  extraDrawChance: number;
  subAffixAwakenMult: number;
  deckSwapCooldownMult: number;
  storageCapBonus: number;
  doubleTriggerChance: number;
  ignoreWall: boolean;
  winExtraSpell: boolean;
  startStun: boolean;
  alwaysFlee: boolean;
  immuneEventNegative: boolean;
  markBestEventChoice: boolean;
  growthExpMult: number;
}

/**
 * Evaluates all live enamel Buff badges & gameplay modifiers from the active Book! deck
 * plus active temporary buffs (e.g. 098 half-price silver seal, 054 butterfly powder,
 * 585 bubble phantom, 063 restaurant nutrient, 012 golden dictionary bounty).
 */
export function evaluateActiveBuffs(
  bookState: WidgetEngineBookState,
  ctx: WidgetEngineContext = {},
): EvaluatedBuffModifiers {
  const now = Number.isFinite(Number(ctx.now)) ? Number(ctx.now) : Date.now();
  const deck = Array.isArray(bookState.deck) ? bookState.deck.map(String) : [];
  const altSet = toSet(ctx.altCardIds);

  // Check if 035 变色龙猫 is active & mimicking a target in deck
  const hasChameleon = deck.includes("035");
  const chameleonEntry = hasChameleon ? bookState.widgets?.["035"] : null;
  const mimicTargetId =
    chameleonEntry?.targetCardId && deck.includes(chameleonEntry.targetCardId) && chameleonEntry.targetCardId !== "035"
      ? chameleonEntry.targetCardId
      : null;
  const chameleonLv = hasChameleon ? cardLevelOf(bookState, "035").level : 1;
  const mimicBoost = mimicTargetId ? lerpLevel(0.4, 0.7, chameleonLv, 3) : 0;

  const strengthOf = (cardId: string): number => {
    const hasAlt = altSet.has(cardId);
    const sub = evaluateCardSubAffixMods(bookState.v5Affixes?.[cardId] as never, hasAlt);
    let mult = (hasAlt ? 1.2 : 1) * sub.amplifyMult;
    if (mimicTargetId === cardId) mult *= 1 + mimicBoost;
    return Number(mult.toFixed(3));
  };

  const badges: ActiveBuffBadge[] = [];
  let shopDiscountPct = 0;
  let altMult = 1;
  let luckGainMult = 1;
  let eventProgressMult = 1;
  let widgetSpeedMult = 1;
  let unownedWeightMult = 1;
  let extraDrawChance = 0;
  let subAffixAwakenMult = 1;
  let deckSwapCooldownMult = 1;
  let storageCapBonus = 0;
  let doubleTriggerChance = 0;
  let ignoreWall = false;
  let winExtraSpell = false;
  let startStun = false;
  let alwaysFlee = false;
  let immuneEventNegative = false;
  let markBestEventChoice = false;
  let growthExpMult = 1;

  for (const cardId of deck) {
    const lvInfo = cardLevelOf(bookState, cardId);
    const w = bookState.widgets?.[cardId];
    const mult = strengthOf(cardId);

    switch (cardId) {
      case "049": {
        const stance = w?.stance || "coral";
        if (stance === "coral") {
          const bonus = Math.round(lerpLevel(35, 80, lvInfo.level, 5) * mult);
          luckGainMult += bonus / 100;
          badges.push({ id: "buff-049", cardId, label: `浅滩 Buff · 奇运 +${bonus}%`, detail: `掌上人鱼 Lv.${lvInfo.level}：拆包奇运获取效率 +${bonus}%`, accent: "sun", icon: "mermaid", stanceKey: stance });
        } else if (stance === "abyss") {
          const factor = Number((1 + (lerpLevel(1.25, 1.75, lvInfo.level, 5) - 1) * mult).toFixed(2));
          altMult *= factor;
          badges.push({ id: "buff-049", cardId, label: `深海 Buff · 异画 ×${factor}`, detail: `掌上人鱼 Lv.${lvInfo.level}：异画与 A+ 珍品出现率 ×${factor}`, accent: "sea", icon: "mermaid", stanceKey: stance });
        } else {
          const bonus = Math.round(lerpLevel(30, 65, lvInfo.level, 5) * mult);
          eventProgressMult += bonus / 100;
          badges.push({ id: "buff-049", cardId, label: `暖流 Buff · 旅途 +${bonus}%`, detail: `掌上人鱼 Lv.${lvInfo.level}：旅途事件进度获取 +${bonus}%`, accent: "sky", icon: "mermaid", stanceKey: stance });
        }
        break;
      }
      case "051": {
        const stance = w?.stance || "warm";
        if (stance === "warm") {
          const bonus = Math.round(lerpLevel(20, 45, lvInfo.level, 5) * mult);
          widgetSpeedMult += bonus / 100;
          badges.push({ id: "buff-051", cardId, label: `暖翼 Buff · 产速 +${bonus}%`, detail: `掌上飞龙 Lv.${lvInfo.level}：其他组件产出与孵蛋提速 +${bonus}%`, accent: "coral", icon: "dragon", stanceKey: stance });
        } else {
          ignoreWall = true;
          winExtraSpell = true;
          badges.push({ id: "buff-051", cardId, label: "巡空 Buff · 破壁夺咒", detail: `掌上飞龙 Lv.${lvInfo.level}：攻击无视防壁，胜战额外带回 1 张咒语`, accent: "violet", icon: "dragon", stanceKey: stance });
        }
        break;
      }
      case "050": {
        const stance = w?.stance || "jungle";
        if (stance === "rock") {
          const pct = Math.round(lerpLevel(15, 35, lvInfo.level, 5) * mult);
          extraDrawChance += pct / 100;
          immuneEventNegative = true;
          badges.push({ id: "buff-050", cardId, label: `甲龙 Buff · 多开 +${pct}%`, detail: `岩窟甲龙 Lv.${lvInfo.level}：拆包多开 1 卡 +${pct}% 并免疫事件负面`, accent: "sun", icon: "dino", stanceKey: stance });
        } else if (stance === "jungle") {
          const weight = Number((1 + (lerpLevel(1.3, 2.0, lvInfo.level, 5) - 1) * mult).toFixed(2));
          unownedWeightMult *= weight;
          badges.push({ id: "buff-050", cardId, label: `丛林 Buff · 新卡 ×${weight}`, detail: `丛林迅猛龙 Lv.${lvInfo.level}：拆包未收录新卡权重 ×${weight}`, accent: "leaf", icon: "dino", stanceKey: stance });
        } else {
          startStun = true;
          alwaysFlee = true;
          badges.push({ id: "buff-050", cardId, label: "翼龙 Buff · 眩晕必逃", detail: `雷鸣翼龙 Lv.${lvInfo.level}：对战开局眩晕对手 1 回合且必逃`, accent: "sky", icon: "dino", stanceKey: stance });
        }
        break;
      }
      case "035": {
        if (mimicTargetId) {
          const targetName = getCatalogCard(mimicTargetId)?.name || mimicTargetId;
          badges.push({
            id: "buff-035",
            cardId,
            label: `拟态 ${targetName} +${Math.round(mimicBoost * 100)}%`,
            detail: `变色龙猫 Lv.${lvInfo.level}：强化 ${targetName} 的 Buff 强度 +${Math.round(mimicBoost * 100)}%`,
            accent: "violet",
            icon: "chameleon",
            stanceKey: mimicTargetId,
          });
        }
        break;
      }
      case "099": {
        deckSwapCooldownMult *= 0.5;
        storageCapBonus += 1;
        badges.push({ id: "buff-099", cardId, label: "管家 Buff · CD 减半 / 上限 +1", detail: "佣人熊猫：换组 CD 缩短 50%，全场积蓄组件储存上限 +1", accent: "sun", icon: "bell" });
        break;
      }
      case "054": {
        const pct = Math.round(lerpLevel(30, 80, lvInfo.level, 5) * mult);
        subAffixAwakenMult += pct / 100;
        badges.push({ id: "buff-054", cardId, label: `瑞兆 Buff · 副词条 +${pct}%`, detail: `千年凤蝶 Lv.${lvInfo.level}：A/S/SS 副词条爆率 +${pct}%`, accent: "pink", icon: "butterfly" });
        break;
      }
      case "027": {
        const steps = [6, 9, 12, 16, 20];
        const pct = Math.min(30, Math.round(steps[Math.min(4, lvInfo.level - 1)] * mult));
        shopDiscountPct += pct;
        const displayFold = Math.max(70, 100 - pct);
        badges.push({ id: "buff-027", cardId, label: `通行特权 · 全店 ${displayFold} 折`, detail: `万用通行回数券 Lv.${lvInfo.level}：全店卡包降价 ${pct}%`, accent: "leaf", icon: "ticket" });
        break;
      }
      case "004": {
        const pct = Math.round(lerpLevel(20, 100, lvInfo.level, 5) * mult);
        altMult *= 1 + pct / 100;
        badges.push({ id: "buff-004", cardId, label: `温泉 Buff · 异画 +${pct}%`, detail: `美肌温泉 Lv.${lvInfo.level}：全幅异画爆率 +${pct}%`, accent: "pink", icon: "spring" });
        break;
      }
      case "011": {
        markBestEventChoice = true;
        badges.push({ id: "buff-011", cardId, label: "天秤 Buff · 高亮最优项", detail: "黄金天秤：在所有岛屿多分支事件中自动高亮最有利选项", accent: "sun", icon: "scale" });
        break;
      }
      case "020": {
        const stance = w?.stance || "12";
        if (stance === "12") {
          badges.push({ id: "buff-020", cardId, label: "心度 12点 · 奇运守护", detail: "心度计 12 点：奇运清空自动回涌底线守护", accent: "sun", icon: "watch", stanceKey: stance });
        } else if (stance === "3") {
          eventProgressMult += 0.35;
          badges.push({ id: "buff-020", cardId, label: "心度 3点 · 旅途 +35%", detail: "心度计 3 点：旅途事件进度推进 +35%", accent: "sea", icon: "watch", stanceKey: stance });
        } else if (stance === "6") {
          widgetSpeedMult += 0.2;
          badges.push({ id: "buff-020", cardId, label: "心度 6点 · 积蓄 +20%", detail: "心度计 6 点：秘宝组件积蓄提速 +20%", accent: "leaf", icon: "watch", stanceKey: stance });
        } else {
          altMult *= 1.22;
          badges.push({ id: "buff-020", cardId, label: "心度 9点 · 高罕波动 ↑", detail: "心度计 9 点：高稀有度与异画波动率提升", accent: "violet", icon: "watch", stanceKey: stance });
        }
        break;
      }
      case "026": {
        widgetSpeedMult += 0.35;
        badges.push({ id: "buff-026", cardId, label: "小矮人 Buff · 打工 +35%", detail: "七个工作小矮人：代班打工加速产出组件 +35%", accent: "leaf", icon: "bell" });
        break;
      }
      case "062": {
        growthExpMult *= 1.5;
        badges.push({ id: "buff-062", cardId, label: "俱乐部 Buff · 成长加速", detail: "国王俱乐部：在岗核心组件成长经验提速", accent: "sun", icon: "stamp" });
        break;
      }
      default: {
        if (EGG_SET.has(cardId) && (w?.hatched || lvInfo.maxed)) {
          const awake = EGG_AWAKE_BUFFS[cardId];
          if (awake) {
            badges.push({ id: `buff-egg-${cardId}`, cardId, label: awake.label, detail: awake.detail, accent: awake.accent, icon: "egg" });
            if (cardId === "037") widgetSpeedMult += 0.25;
            if (cardId === "038") altMult *= 1.45;
            if (cardId === "039") shopDiscountPct += 8;
            if (cardId === "040") eventProgressMult += 0.25;
            if (cardId === "041") extraDrawChance += 0.18;
            if (cardId === "042") growthExpMult += 0.4;
            if (cardId === "043") luckGainMult += 0.4;
            if (cardId === "044") doubleTriggerChance += 0.12;
            if (cardId === "045") shopDiscountPct += 12;
          }
        }
        break;
      }
    }
  }

  // Append active temporary buffs (filter out expired or depleted)
  const tempBuffs = Array.isArray(bookState.activeTempBuffs) ? bookState.activeTempBuffs : [];
  for (const tb of tempBuffs) {
    if (tb.expiresAt && tb.expiresAt <= now) continue;
    if (tb.chargesLeft !== undefined && tb.chargesLeft <= 0) continue;
    badges.push({
      id: tb.id,
      cardId: tb.cardId,
      label: tb.label,
      detail: tb.detail,
      accent: tb.accent,
      icon: getWidgetManifest(tb.cardId)?.icon || "pouch",
      expiresAt: tb.expiresAt ?? null,
    });
    if (tb.kind === "half_price_pack") shopDiscountPct = Math.max(shopDiscountPct, 50);
    if (tb.kind === "growth_boost") growthExpMult += Number(tb.value) || 0.4;
  }

  return {
    badges,
    shopDiscountPct: Math.min(50, shopDiscountPct),
    altMult: Number(altMult.toFixed(3)),
    luckGainMult: Number(luckGainMult.toFixed(3)),
    eventProgressMult: Number(eventProgressMult.toFixed(3)),
    widgetSpeedMult: Number(widgetSpeedMult.toFixed(3)),
    unownedWeightMult: Number(unownedWeightMult.toFixed(3)),
    extraDrawChance: Math.min(0.8, Number(extraDrawChance.toFixed(3))),
    subAffixAwakenMult: Number(subAffixAwakenMult.toFixed(3)),
    deckSwapCooldownMult: Number(deckSwapCooldownMult.toFixed(3)),
    storageCapBonus,
    doubleTriggerChance: Math.min(0.75, Number(doubleTriggerChance.toFixed(3))),
    ignoreWall,
    winExtraSpell,
    startStun,
    alwaysFlee,
    immuneEventNegative,
    markBestEventChoice,
    growthExpMult: Number(growthExpMult.toFixed(3)),
  };
}

/** Evaluates live visual views for every widget card in `cardIds` (defaults to `bookState.deck`). */
export function evaluateWidgetViews(
  bookState: WidgetEngineBookState,
  ctx: WidgetEngineContext & { cardIds?: string[] } = {},
): WidgetRuntimeView[] {
  const now = Number.isFinite(Number(ctx.now)) ? Number(ctx.now) : Date.now();
  const targetIds = ctx.cardIds ?? (Array.isArray(bookState.deck) ? bookState.deck.map(String) : []);
  const altSet = toSet(ctx.altCardIds);
  const buffEval = evaluateActiveBuffs(bookState, ctx);
  const badgeByCard = new Map(buffEval.badges.map((b) => [b.cardId, b]));
  const views: WidgetRuntimeView[] = [];

  for (const cardId of targetIds) {
    const manifestItem = getWidgetManifest(cardId);
    if (!manifestItem) continue;

    const lvInfo = cardLevelOf(bookState, cardId);
    const hasAlt = altSet.has(cardId);
    const subMods = evaluateCardSubAffixMods(bookState.v5Affixes?.[cardId] as never, hasAlt);
    const entry = bookState.widgets?.[cardId] ?? {
      cardId,
      stance: manifestItem.stances?.[0]?.id,
      progress: 0,
      charges: 0,
      accrualAt: now,
      cooldownUntil: 0,
      hatched: false,
      custom: {},
    };

    const effectiveSpeed = buffEval.widgetSpeedMult * subMods.hasteMult;
    const rawCdMs = Math.max(0, (Number(entry.cooldownUntil) || 0) - now);
    let cooldownRemainingMs = Math.round(rawCdMs);
    const stance = entry.stance ?? manifestItem.stances?.[0]?.id ?? null;
    const stanceSpec = manifestItem.stances?.find((s) => s.id === stance) ?? null;

    let status: WidgetVisualStatus = cooldownRemainingMs > 0 ? "cooldown" : "running";
    let progressRatio = Math.max(0, Math.min(1, Number(entry.progress) || 0));
    let progressLabel = "";
    let statusLine = "运转中";
    let charges = Math.max(0, Math.floor(Number(entry.charges) || 0));
    let maxCharges = 1 + subMods.capacityBonus + (manifestItem.isTimedOutput ? buffEval.storageCapBonus : 0);
    let ready = false;
    let actionLabel = manifestItem.actionLabel;
    const hatched = Boolean(entry.hatched || (EGG_SET.has(cardId) && lvInfo.maxed));

    if (EGG_SET.has(cardId)) {
      const omens = EGG_HAZY_OMENS[cardId] || ["壳内微微发热", "蛋身轻轻颤动", "裂纹浮现星芒"];
      const eggTarget = cardId === "007" ? 10 : 12;
      const curProgress = Math.min(eggTarget, Math.floor(Number(entry.progress) || lvInfo.exp));
      progressRatio = curProgress / eggTarget;
      progressLabel = `${curProgress}/${eggTarget}`;
      if (hatched && cardId !== "007") {
        status = "ready";
        ready = false;
        statusLine = "已破壳觉醒";
        actionLabel = "觉醒祝福";
        progressRatio = 1;
        progressLabel = "觉醒";
      } else if (hatched && cardId === "007") {
        const stoneProg = Math.min(10, Math.floor(Number(entry.custom?.birthCharge) || 0));
        progressRatio = stoneProg / 10;
        progressLabel = `${stoneProg}/10`;
        ready = stoneProg >= 10;
        status = ready ? "ready" : cooldownRemainingMs > 0 ? "cooldown" : "running";
        statusLine = ready ? "秘宝即将降生" : "孕育奇石充能";
        actionLabel = ready ? "诞下秘宝" : "掌心温养";
      } else if (curProgress >= eggTarget) {
        status = "ready";
        ready = true;
        statusLine = omens[2];
        actionLabel = "破壳觉醒";
      } else {
        ready = cooldownRemainingMs <= 0;
        status = cooldownRemainingMs > 0 ? "cooldown" : "ready";
        statusLine = progressRatio >= 0.65 ? omens[2] : progressRatio >= 0.3 ? omens[1] : omens[0];
        actionLabel = "掌心温养";
      }
    } else if (cardId === "022" || cardId === "046" || cardId === "009" || cardId === "069" || cardId === "093") {
      const baseMax = cardId === "009" ? 6 : cardId === "022" ? 3 + Math.floor(lvInfo.level / 2) : 3;
      maxCharges = baseMax + subMods.capacityBonus + buffEval.storageCapBonus;
      const interval = Math.max(30_000, Math.round(manifestItem.cooldownMs / Math.max(0.5, effectiveSpeed)));
      const anchor = Number(entry.accrualAt) || now;
      const elapsed = Math.max(0, now - anchor);
      const accrued = Math.min(maxCharges, charges + Math.floor(elapsed / interval));
      charges = accrued;
      const remainder = elapsed % interval;
      progressRatio = charges >= maxCharges ? 1 : (charges + remainder / interval) / maxCharges;
      progressLabel = `${charges}/${maxCharges}`;
      ready = charges > 0;
      status = ready ? "ready" : "running";
      statusLine = charges >= maxCharges ? "储存已满格" : ready ? `可领 ${charges} 份` : "正在积蓄中";
    } else if (cardId === "006") {
      const stages = 6;
      const interval = Math.max(30_000, Math.round(manifestItem.cooldownMs / Math.max(0.5, effectiveSpeed)));
      const anchor = Number(entry.accrualAt) || now;
      const stage = Math.min(stages, Math.floor(Math.max(0, now - anchor) / interval) + charges);
      charges = stage;
      maxCharges = stages;
      progressRatio = stage / stages;
      progressLabel = `${stage}/${stages} 阶`;
      ready = stage >= 1;
      status = stage >= stages ? "ready" : ready ? "running" : "running";
      if (stage >= 2) status = "ready";
      statusLine = stage >= stages ? "陈酿臻至满阶" : stage > 0 ? `陈酿第 ${stage} 阶` : "新酒入坛中";
    } else if (cardId === "008") {
      const fishCount = Math.max(0, Math.floor(Number(entry.custom?.fishCount) || 0));
      const interval = Math.max(30_000, Math.round(manifestItem.cooldownMs / Math.max(0.5, effectiveSpeed)));
      const anchor = Number(entry.accrualAt) || now;
      const grown = fishCount > 0 ? Math.min(24, fishCount + Math.floor(Math.max(0, now - anchor) / interval) * 2) : 0;
      charges = grown;
      maxCharges = 24;
      progressRatio = grown / 24;
      progressLabel = `${grown} 尾`;
      ready = true;
      status = grown >= 6 ? "ready" : "running";
      statusLine = grown === 0 ? "空塘待放鱼苗" : `鱼群繁殖 ${grown} 尾`;
      actionLabel = grown === 0 ? "投放鱼苗" : "捕捞鱼群";
    } else if (cardId === "003") {
      const interval = Math.max(30_000, Math.round(manifestItem.cooldownMs / Math.max(0.5, effectiveSpeed)));
      const anchor = Number(entry.accrualAt) || now;
      const ratio = Math.min(1, Math.max(0, now - anchor) / interval);
      const liters = Math.round(ratio * 1440);
      progressRatio = ratio;
      progressLabel = `${liters}L`;
      ready = liters >= 1440;
      status = ready ? "ready" : "running";
      statusLine = ready ? "满 1440 升可倾" : "清泉蓄水中";
    } else if (cardId === "098") {
      const silver = Math.max(0, Math.floor(Number(entry.custom?.silver) || 0));
      const cap = 100;
      progressRatio = Math.min(1, silver / cap);
      progressLabel = `${silver}/${cap}`;
      ready = silver >= cap;
      status = ready ? "ready" : "running";
      statusLine = ready ? "银盆满槽可兑" : "重复卡炼银中";
    } else if (cardId === "054") {
      const powder = Math.max(0, Math.floor(Number(entry.custom?.powder) || 0));
      const cap = 5;
      progressRatio = Math.min(1, powder / cap);
      progressLabel = `${powder}/${cap}`;
      ready = powder >= cap;
      status = ready ? "ready" : "running";
      statusLine = ready ? "鳞粉满匣可撒" : "拆包积蓄鳞粉";
    } else if (cardId === "027") {
      const stamps = Math.max(0, Math.floor(Number(entry.custom?.stamps) || 0));
      const need = 4;
      progressRatio = Math.min(1, stamps / need);
      progressLabel = `${stamps}/${need} 章`;
      ready = stamps >= need;
      status = ready ? "ready" : "running";
      statusLine = ready ? "集满金章可进阶" : "买包自动盖章";
    } else if (cardId === "004") {
      const heat = Math.max(0, Math.floor(Number(entry.custom?.heat) || 0));
      const cap = 5;
      progressRatio = Math.min(1, heat / cap);
      progressLabel = `${heat}/${cap}`;
      ready = heat >= cap;
      status = ready ? "ready" : "running";
      statusLine = ready ? "汤池沸腾可沐浴" : "拆包加热泉水";
    } else if (cardId === "013") {
      const luck = Math.max(0, Math.min(100, Math.floor(Number(ctx.luck) || 0)));
      progressRatio = luck / 100;
      progressLabel = `${luck}%`;
      ready = luck >= 100;
      status = ready ? "ready" : "running";
      statusLine = ready ? "大吉盈满可提取" : "奇运稳步积蓄";
    } else if (cardId === "089") {
      const tax = Math.max(0, Math.floor(Number(entry.custom?.taxCoins) || 0));
      const cap = 200 + (lvInfo.level - 1) * 30;
      progressRatio = Math.min(1, tax / cap);
      progressLabel = `${tax}`;
      ready = tax > 0;
      status = ready ? "ready" : "running";
      statusLine = ready ? `待领退税 ${tax}` : "消费自动退税";
    } else if (cardId === "036") {
      const lockUntil = Number(entry.custom?.repairUntil) || 0;
      const activeJob = Boolean(entry.custom?.repairCards);
      if (activeJob && lockUntil > now) {
        progressRatio = Math.max(0.08, 1 - (lockUntil - now) / (15 * MIN_MS));
        progressLabel = "锁门中";
        ready = true;
        status = "running";
        statusLine = "闭门重炼勿偷看";
        actionLabel = "查看门扉";
      } else if (activeJob && lockUntil <= now) {
        progressRatio = 1;
        progressLabel = "完工";
        ready = true;
        status = "ready";
        statusLine = "重炼完工可开门";
        actionLabel = "开门验收";
      } else {
        progressRatio = 0;
        progressLabel = "空闲";
        ready = true;
        status = "ready";
        statusLine = "投入 2 重复卡";
      }
    } else if (cardId === "029") {
      const arriveAt = Number(entry.custom?.arriveAt) || 0;
      const reservedPack = entry.custom?.reservedPack ? String(entry.custom.reservedPack) : null;
      if (reservedPack && arriveAt > now) {
        progressRatio = Math.max(0.1, 1 - (arriveAt - now) / manifestItem.cooldownMs);
        progressLabel = "运输中";
        ready = false;
        status = "cooldown";
        statusLine = "特批卡包在途中";
      } else if (reservedPack && arriveAt <= now) {
        progressRatio = 1;
        progressLabel = "已到货";
        ready = true;
        status = "ready";
        statusLine = "预约卡包已到货";
        actionLabel = "签收特批券";
      } else {
        progressRatio = 1;
        progressLabel = "可预约";
        ready = true;
        status = "ready";
        statusLine = "勾选卡包盖章";
      }
    } else if (cardId === "025") {
      const realMax = Math.max(1, Math.floor(Number(ctx.dice?.maxCharges) || 5));
      const realCharges = Math.max(0, Math.min(realMax, Math.floor(Number(ctx.dice?.charges ?? realMax))));
      const realNextMs = Math.max(0, Math.floor(Number(ctx.dice?.nextInMs) || 0));
      charges = realCharges;
      maxCharges = realMax;
      cooldownRemainingMs = realCharges > 0 ? 0 : realNextMs;
      progressRatio = realCharges / realMax;
      progressLabel = `${realCharges}/${realMax}`;
      ready = realCharges > 0;
      status = ready ? "ready" : "cooldown";
      statusLine = ready ? `可掷 ${realCharges}/${realMax} 次` : "骰子充能中";
      actionLabel = "进入赌台";
    } else if (cardId === "026" || cardId === "062" || cardId === "035" || cardId === "014" || cardId === "020") {
      progressRatio = 1;
      ready = true;
      status = "ready";
      progressLabel = "生效";
      statusLine = stanceSpec ? stanceSpec.label : "常驻特权生效中";
    } else {
      // Standard cooldown-ready interactive widgets (049, 051, 050, 096, 099, 585, 072, 097, 063, 025, 015, 024, 011, 012, 060, 034, 061, 056)
      ready = cooldownRemainingMs <= 0;
      status = ready ? "ready" : "cooldown";
      progressRatio = ready ? 1 : Math.max(0, 1 - cooldownRemainingMs / Math.max(1, manifestItem.cooldownMs));
      progressLabel = ready ? "就绪" : "冷却";
      statusLine = ready
        ? stanceSpec
          ? `${stanceSpec.short} · 可互动`
          : "机关就绪可触发"
        : "充能冷却中";
    }

    views.push({
      cardId,
      manifest: manifestItem,
      level: lvInfo.level,
      maxLevel: lvInfo.maxLevel,
      exp: lvInfo.exp,
      nextExp: lvInfo.nextExp,
      status,
      statusLine,
      progressRatio: Number(progressRatio.toFixed(3)),
      progressLabel,
      cooldownRemainingMs,
      charges,
      maxCharges,
      stance,
      stanceLabel: stanceSpec?.label ?? null,
      ready,
      hatched,
      actionLabel,
      hasAltArt: hasAlt,
      subAffixes: subMods.equippedDescriptors,
      activeBuff: badgeByCard.get(cardId) ?? null,
      custom: { ...(entry.custom || {}) },
    });
  }

  return views;
}

function addExp(
  bookState: WidgetEngineBookState,
  cardId: string,
  amount: number,
  maxLevel: number,
  isEgg: boolean,
): { cardId: string; amount: number; leveledUp: boolean; newLevel: number } {
  if (!bookState.cardExp || typeof bookState.cardExp !== "object") bookState.cardExp = {};
  const prev = Math.max(0, Math.floor(Number(bookState.cardExp[cardId]) || 0));
  const before = computeCardLevelFromExp(prev, maxLevel, isEgg).level;
  const next = prev + Math.max(1, Math.floor(amount));
  const after = computeCardLevelFromExp(next, maxLevel, isEgg).level;
  bookState.cardExp[cardId] = next;
  return { cardId, amount, leveledUp: after > before, newLevel: after };
}

function pushTempBuff(
  bookState: WidgetEngineBookState,
  buff: NonNullable<WidgetEngineBookState["activeTempBuffs"]>[number],
): void {
  if (!Array.isArray(bookState.activeTempBuffs)) bookState.activeTempBuffs = [];
  bookState.activeTempBuffs = bookState.activeTempBuffs.filter((b) => b.id !== buff.id);
  bookState.activeTempBuffs.push(buff);
}

/**
 * Pure state-transition executor for `POST /api/widgets/interact`.
 * Handles all 38+ desktop widgets cleanly and returns atomic deltas + fly-fx rewards.
 */
export function interactWithWidget(
  bookState: WidgetEngineBookState,
  payload: WidgetInteractionPayload,
  ctx: WidgetEngineContext = {},
): WidgetInteractionResult {
  const now = Number.isFinite(Number(ctx.now)) ? Number(ctx.now) : Date.now();
  const random = typeof ctx.random === "function" ? ctx.random : Math.random;
  const cardId = String(payload.cardId || "");
  const action = String(payload.action || "primary");
  const manifestItem = getWidgetManifest(cardId);
  if (!manifestItem) {
    throw Object.assign(new Error("未知的桌面组件"), { code: "WIDGET_NOT_FOUND", status: 404 });
  }
  const deck = Array.isArray(bookState.deck) ? bookState.deck.map(String) : [];
  if (!deck.includes(cardId)) {
    throw Object.assign(new Error("请先将这张卡放入 Book! 工作台。"), { code: "WIDGET_NOT_IN_DECK", status: 409 });
  }

  const entry = ensureWidgetEntry(bookState, cardId, now);
  const altSet = toSet(ctx.altCardIds);
  const hasAlt = altSet.has(cardId);
  const subMods = evaluateCardSubAffixMods(bookState.v5Affixes?.[cardId] as never, hasAlt);
  const buffEval = evaluateActiveBuffs(bookState, ctx);
  const lvInfo = cardLevelOf(bookState, cardId);
  const effMult = (hasAlt ? 1.2 : 1) * subMods.amplifyMult * (lvInfo.maxed ? 1 + subMods.maxLevelBonus : 1);
  const cdFactor = Math.max(0.35, 1 / (buffEval.widgetSpeedMult * subMods.hasteMult));
  const nextCooldown = (ms: number) => now + Math.round(ms * cdFactor);

  // Double-proc roll from `fortune` sub-affix + `044` awakened master egg
  const fortuneChance = Math.min(0.85, subMods.fortuneChance + buffEval.doubleTriggerChance);
  const doubleProc = fortuneChance > 0 && random() < fortuneChance;
  const procMult = doubleProc ? 2 : 1;

  const result: WidgetInteractionResult = {
    ok: true,
    cardId,
    action,
    statusText: "",
    soundCue: "buff",
    coinsDelta: 0,
    luckDelta: subMods.fortuneLuck > 0 && doubleProc ? subMods.fortuneLuck : 0,
    eventProgressDelta: 10 + subMods.wanderProgress,
    expAwards: [],
    freePacks: {},
    grantedCards: [],
    collectionDelta: [],
    rewards: [],
  };

  // Universal stance switching (049 / 051 / 050 / 020)
  if (action === "stance" && manifestItem.stances) {
    const target = manifestItem.stances.find((s) => s.id === payload.stance);
    if (!target) {
      throw Object.assign(new Error("无效的姿态选项"), { code: "WIDGET_INVALID_STANCE", status: 400 });
    }
    entry.stance = target.id;
    result.soundCue = "dial";
    result.eventProgressDelta = 0;
    result.statusText = `已切换为「${target.label}」`;
    result.rewards.push({ kind: "buff", amount: 1, label: target.buffLabel });
    result.activeBuffs = evaluateActiveBuffs(bookState, ctx).badges;
    return result;
  }

  // Enforce standard cooldown for timed active actions (except safe/drawer sub-actions)
  const bypassCooldown = new Set(["stance", "mimic", "repair_peek", "repair_claim", "claim_reservation", "pond_stock", "pond_harvest"]);
  if (manifestItem.cooldownMs > 0 && !bypassCooldown.has(action) && (entry.cooldownUntil || 0) > now) {
    const remainSec = Math.ceil(((entry.cooldownUntil || 0) - now) / 1000);
    throw Object.assign(new Error(`组件冷却中，剩余 ${remainSec} 秒。`), { code: "WIDGET_ON_COOLDOWN", status: 409 });
  }

  /* ---------- Batch 4.2: 10 Hazy Incubation Eggs (037–045 + 007) ---------- */
  if (EGG_SET.has(cardId)) {
    const eggTarget = cardId === "007" ? 10 : 12;
    const isAlreadyHatched = Boolean(entry.hatched || lvInfo.maxed);

    if (isAlreadyHatched && cardId === "007") {
      const stoneCharge = Math.floor(Number(entry.custom?.birthCharge) || 0);
      if (stoneCharge >= 10) {
        entry.custom = { ...(entry.custom || {}), birthCharge: 0 };
        const pool = ["003", "004", "006", "009", "013", "025", "049", "050", "051", "072"];
        const bornId = pool[Math.floor(random() * pool.length)] || "049";
        result.grantedCards.push({ id: bornId, variant: "normal" });
        result.collectionDelta.push({ cardId: bornId, variant: "normal", delta: 1 });
        result.soundCue = "egg";
        result.eventProgressDelta = 30 + subMods.wanderProgress;
        result.statusText = `怀孕之石诞下高阶指定卡「${getCatalogCard(bornId)?.name || bornId}」！`;
        result.rewards.push({ kind: "pack", amount: 1, label: "诞下指定卡", cardId: bornId });
      } else {
        const gain = Math.round(2 * subMods.growthMult * procMult);
        entry.custom = { ...(entry.custom || {}), birthCharge: Math.min(10, stoneCharge + gain) };
        entry.cooldownUntil = nextCooldown(manifestItem.cooldownMs);
        result.soundCue = "egg";
        result.statusText = `掌心温养，孕育进度 +${gain}`;
        result.rewards.push({ kind: "progress", amount: result.eventProgressDelta, label: `旅途 +${result.eventProgressDelta}` });
      }
      result.activeBuffs = evaluateActiveBuffs(bookState, ctx).badges;
      return result;
    }

    const curProg = Math.floor(Number(entry.progress) || lvInfo.exp);
    if (!isAlreadyHatched && curProg >= eggTarget) {
      entry.hatched = true;
      entry.progress = eggTarget;
      const expAward = addExp(bookState, cardId, eggTarget, 2, true);
      result.expAwards.push(expAward);
      result.soundCue = "egg";
      result.eventProgressDelta = 30 + subMods.wanderProgress;
      const awakeInfo = EGG_AWAKE_BUFFS[cardId];
      result.statusText = `破壳觉醒！激活「${awakeInfo?.label || manifestItem.title}」`;
      result.rewards.push({ kind: "buff", amount: 1, label: "破壳觉醒!" });
      result.rewards.push({ kind: "progress", amount: result.eventProgressDelta, label: `旅途 +${result.eventProgressDelta}` });
      result.activeBuffs = evaluateActiveBuffs(bookState, ctx).badges;
      return result;
    }

    const warmStep = Math.max(1, Math.round(2 * subMods.growthMult * buffEval.growthExpMult * procMult));
    const nextProg = Math.min(eggTarget, curProg + warmStep);
    entry.progress = nextProg;
    entry.cooldownUntil = nextCooldown(manifestItem.cooldownMs);
    result.expAwards.push(addExp(bookState, cardId, warmStep, 2, true));
    result.soundCue = "egg";
    result.statusText = nextProg >= eggTarget ? "壳面裂纹满溢，可点击【破壳觉醒】！" : `掌心温养，孵化进度 ${nextProg}/${eggTarget}`;
    result.rewards.push({ kind: "exp", amount: warmStep, label: `孵化 +${warmStep}` });
    result.activeBuffs = evaluateActiveBuffs(bookState, ctx).badges;
    return result;
  }

  /* ---------- Specific Widget Handlers ---------- */
  switch (cardId) {
    case "049": {
      const expGain = Math.round(3 * subMods.growthMult * procMult);
      result.expAwards.push(addExp(bookState, "049", expGain, 5, false));
      entry.cooldownUntil = nextCooldown(manifestItem.cooldownMs);
      result.luckDelta += Math.round(4 * effMult);
      result.soundCue = "buff";
      result.statusText = `投喂海露，亲密经验 +${expGain}，奇运 +${result.luckDelta}`;
      result.rewards.push({ kind: "exp", amount: expGain, label: `经验 +${expGain}` });
      result.rewards.push({ kind: "luck", amount: result.luckDelta, label: `奇运 +${result.luckDelta}` });
      break;
    }

    case "051": {
      const targetId = String(payload.targetCardId || "");
      const candidates = deck.filter((id) => id !== "051" && (bookState.widgets?.[id]?.cooldownUntil || 0) > now);
      const picked = targetId && deck.includes(targetId) && targetId !== "051" ? targetId : candidates[0] || deck.find((id) => id !== "051");
      if (picked) {
        const tw = ensureWidgetEntry(bookState, picked, now);
        tw.cooldownUntil = 0;
        tw.accrualAt = now - (getWidgetManifest(picked)?.cooldownMs || 300_000);
      }
      entry.cooldownUntil = nextCooldown(manifestItem.cooldownMs);
      result.expAwards.push(addExp(bookState, "051", 2 * procMult, 5, false));
      result.soundCue = "buff";
      const name = picked ? getCatalogCard(picked)?.name || picked : "场上组件";
      result.statusText = `飞龙龙息立即刷新「${name}」CD！`;
      result.rewards.push({ kind: "buff", amount: 1, label: "CD 已刷新" });
      break;
    }

    case "050": {
      const expGain = Math.round(3 * subMods.growthMult * procMult);
      result.expAwards.push(addExp(bookState, "050", expGain, 5, false));
      entry.cooldownUntil = nextCooldown(manifestItem.cooldownMs);
      result.soundCue = "buff";
      result.statusText = `培育恐龙成长，经验 +${expGain}`;
      result.rewards.push({ kind: "exp", amount: expGain, label: `经验 +${expGain}` });
      break;
    }

    case "035": {
      const targetId = String(payload.targetCardId || "");
      if (!targetId || targetId === "035" || !deck.includes(targetId)) {
        throw Object.assign(new Error("请选择 Book! 中的另一张在岗卡进行拟态。"), { code: "WIDGET_INVALID_TARGET", status: 400 });
      }
      entry.targetCardId = targetId;
      result.soundCue = "dial";
      result.eventProgressDelta = 4;
      const targetName = getCatalogCard(targetId)?.name || targetId;
      result.statusText = `变色龙猫已拟态锁定「${targetName}」！`;
      result.rewards.push({ kind: "buff", amount: 1, label: `拟态 ${targetName}` });
      break;
    }

    case "098": {
      const silver = Math.floor(Number(entry.custom?.silver) || 0);
      if (silver < 100) {
        throw Object.assign(new Error(`白银刻度不足（${silver}/100），拆出重复卡自动积攒。`), { code: "WIDGET_NOT_READY", status: 409 });
      }
      const choice = payload.choice === "exp" ? "exp" : "half_price";
      entry.custom = { ...(entry.custom || {}), silver: silver - 100 };
      if (choice === "half_price") {
        pushTempBuff(bookState, {
          id: "temp-098-half",
          cardId: "098",
          label: "银犬银章 · 下包 5 折",
          detail: "下一包任意已解锁卡包立减 50%",
          accent: "sky",
          chargesLeft: 1,
          kind: "half_price_pack",
          value: 50,
        });
        result.soundCue = "stamp";
        result.statusText = "兑现【半价买包银章】！下一包立减 50%";
        result.rewards.push({ kind: "buff", amount: 1, label: "半价银章" });
      } else {
        const targetId = payload.targetCardId && deck.includes(payload.targetCardId) ? payload.targetCardId : deck[0] || "098";
        const expAmt = Math.round(lerpLevel(4, 8, lvInfo.level, 5) * effMult * procMult);
        result.expAwards.push(addExp(bookState, targetId, expAmt, getWidgetManifest(targetId)?.maxLevel ?? 5, EGG_SET.has(targetId)));
        result.soundCue = "buff";
        result.statusText = `兑现【成长经验瓶】，${getCatalogCard(targetId)?.name || targetId} 经验 +${expAmt}`;
        result.rewards.push({ kind: "exp", amount: expAmt, label: `经验 +${expAmt}` });
      }
      break;
    }

    case "096": {
      const feedId = String(payload.targetCardId || "");
      const col = ctx.collection || {};
      const normalCopies = Math.floor(Number(col[`${feedId}|normal`]) || 0);
      if (!feedId || normalCopies < 2) {
        throw Object.assign(new Error("需要投喂 1 张至少拥有 2 张的多余普通重复卡。"), { code: "WIDGET_NEEDS_DUPLICATE", status: 409 });
      }
      const highTierSpells = ["1015", "1021", "1039", "1016", "1003", "1004"];
      const basicSpells = ["1001", "1002", "1006", "1003", "1032", "1039"];
      const pool = lvInfo.level >= 3 ? highTierSpells : basicSpells;
      const spellId = pool[Math.floor(random() * pool.length)] || "1015";
      result.collectionDelta.push({ cardId: feedId, variant: "normal", delta: -1 });
      result.collectionDelta.push({ cardId: spellId, variant: "normal", delta: 1 });
      result.grantedCards.push({ id: spellId, variant: "normal" });
      entry.cooldownUntil = nextCooldown(manifestItem.cooldownMs);
      result.expAwards.push(addExp(bookState, "096", 2, 5, false));
      result.soundCue = "cork";
      result.statusText = `千里眼之蛇炼成咒语「${getCatalogCard(spellId)?.name || spellId}」！`;
      result.rewards.push({ kind: "spell", amount: 1, label: getCatalogCard(spellId)?.name || "咒语 +1", cardId: spellId });
      break;
    }

    case "099": {
      let collected = 0;
      const treasuryIds = ["022", "046", "009", "089", "069", "093"];
      for (const tid of deck) {
        if (!treasuryIds.includes(tid)) continue;
        const view = evaluateWidgetViews(bookState, { ...ctx, cardIds: [tid] })[0];
        if (view?.ready) {
          const sub = interactWithWidget(bookState, { cardId: tid, action: "primary" }, ctx);
          result.coinsDelta += sub.coinsDelta;
          result.luckDelta += sub.luckDelta;
          for (const [pid, n] of Object.entries(sub.freePacks)) {
            result.freePacks[pid] = (result.freePacks[pid] || 0) + n;
          }
          collected += 1;
        }
      }
      entry.cooldownUntil = nextCooldown(manifestItem.cooldownMs);
      result.eventProgressDelta = (14 + collected * 4) + subMods.wanderProgress;
      result.soundCue = collected > 0 ? "coin" : "buff";
      result.statusText = collected > 0 ? `管家代领 ${collected} 项产出并送上点心` : "管家送上点心，推进旅途进度";
      if (result.coinsDelta > 0) result.rewards.push({ kind: "coins", amount: result.coinsDelta, label: `+${result.coinsDelta}` });
      result.rewards.push({ kind: "progress", amount: result.eventProgressDelta, label: `旅途 +${result.eventProgressDelta}` });
      break;
    }

    case "054": {
      const powder = Math.floor(Number(entry.custom?.powder) || 0);
      if (powder < 5) {
        throw Object.assign(new Error(`虹彩鳞粉不足（${powder}/5），拆包自动积蓄。`), { code: "WIDGET_NOT_READY", status: 409 });
      }
      entry.custom = { ...(entry.custom || {}), powder: powder - 5 };
      pushTempBuff(bookState, {
        id: "temp-054-powder",
        cardId: "054",
        label: "凤蝶鳞粉 · 下包必出 S/SS 副词条",
        detail: "下一包拆封必定觉醒高阶 S/SS 副词条",
        accent: "pink",
        chargesLeft: 1,
        kind: "sub_affix_guaranteed",
      });
      result.soundCue = "buff";
      result.statusText = "挥撒虹彩鳞粉！下一包必出高阶副词条";
      result.rewards.push({ kind: "buff", amount: 1, label: "高阶保底 Buff" });
      break;
    }

    case "585": {
      pushTempBuff(bookState, {
        id: "temp-585-phantom",
        cardId: "585",
        label: "念泡幻影 · 闪避 / 35% 返券",
        detail: "下场对战闪避首击，或下包 35% 返还同款卡包券",
        accent: "coral",
        chargesLeft: 1,
        kind: "bubble_phantom",
        value: 35,
      });
      entry.cooldownUntil = nextCooldown(manifestItem.cooldownMs);
      result.expAwards.push(addExp(bookState, "585", 2, 3, false));
      result.soundCue = "bubble";
      result.statusText = "连破 4 颗念泡，激活【念泡幻影】Buff！";
      result.rewards.push({ kind: "buff", amount: 1, label: "念泡幻影" });
      break;
    }

    case "027": {
      const stamps = Math.floor(Number(entry.custom?.stamps) || 0);
      if (stamps < 4) {
        throw Object.assign(new Error(`集点金章不足（${stamps}/4），每次买包自动盖章。`), { code: "WIDGET_NOT_READY", status: 409 });
      }
      entry.custom = { ...(entry.custom || {}), stamps: stamps - 4 };
      result.expAwards.push(addExp(bookState, "027", 6, 5, false));
      result.freePacks["relic"] = (result.freePacks["relic"] || 0) + 1;
      result.soundCue = "stamp";
      result.statusText = "撕券进阶！折扣升级并获赠基础包券 ×1";
      result.rewards.push({ kind: "pack", amount: 1, label: "基础包券 ×1", packId: "relic" });
      break;
    }

    case "004": {
      const heat = Math.floor(Number(entry.custom?.heat) || 0);
      if (heat < 5) {
        throw Object.assign(new Error(`汤池热度不足（${heat}/5），拆包自动升温。`), { code: "WIDGET_NOT_READY", status: 409 });
      }
      entry.custom = { ...(entry.custom || {}), heat: heat - 5 };
      const luckGain = Math.round((16 + lvInfo.level * 4) * effMult * procMult);
      result.luckDelta += luckGain;
      result.expAwards.push(addExp(bookState, "004", 3, 5, false));
      result.soundCue = "cork";
      result.statusText = `沐浴开运，注入奇运 +${luckGain}%！`;
      result.rewards.push({ kind: "luck", amount: luckGain, label: `奇运 +${luckGain}` });
      break;
    }

    case "014": {
      const targetId = String(payload.targetCardId || "");
      const maxSlots = lvInfo.level;
      const curSevered = Array.isArray(bookState.severed) ? [...bookState.severed] : [];
      if (curSevered.includes(targetId)) {
        bookState.severed = curSevered.filter((id) => id !== targetId);
        result.statusText = `已复原「${getCatalogCard(targetId)?.name || targetId}」回卡池`;
      } else {
        if (!targetId) throw Object.assign(new Error("请选择一张已收录的普通指定卡。"), { code: "WIDGET_INVALID_TARGET", status: 400 });
        if (curSevered.length >= maxSlots) {
          throw Object.assign(new Error(`剪位已满（${maxSlots}/${maxSlots}），请先复原一张。`), { code: "SEVER_FULL", status: 409 });
        }
        bookState.severed = [...curSevered, targetId];
        result.statusText = `已将「${getCatalogCard(targetId)?.name || targetId}」剪出抽卡池！`;
      }
      result.soundCue = "shears";
      result.eventProgressDelta = 4;
      break;
    }

    case "029": {
      if (action === "claim_reservation") {
        const reserved = entry.custom?.reservedPack ? String(entry.custom.reservedPack) : null;
        const arriveAt = Number(entry.custom?.arriveAt) || 0;
        if (!reserved) throw Object.assign(new Error("当前没有预约中的卡包。"), { code: "WIDGET_NOT_READY", status: 409 });
        if (arriveAt > now) throw Object.assign(new Error("预约卡包尚未到货。"), { code: "WIDGET_ON_COOLDOWN", status: 409 });
        entry.custom = { ...(entry.custom || {}), reservedPack: null, arriveAt: 0 };
        if (lvInfo.level >= 5) {
          result.freePacks[reserved] = (result.freePacks[reserved] || 0) + 1;
          result.statusText = "签收免单赠礼券 ×1！";
          result.rewards.push({ kind: "pack", amount: 1, label: "免单赠礼券", packId: reserved });
        } else {
          const pct = [40, 50, 60, 80][Math.min(3, lvInfo.level - 1)];
          pushTempBuff(bookState, {
            id: "temp-029-voucher",
            cardId: "029",
            label: `特批预约 · 立减 ${pct}%`,
            detail: `下一次购买指定预约卡包立减 ${pct}%`,
            accent: "sun",
            chargesLeft: 1,
            kind: "reserved_discount",
            value: pct,
            packId: reserved,
          });
          result.statusText = `签收特批 ${Math.round((100 - pct) / 10)} 折预约券！`;
          result.rewards.push({ kind: "buff", amount: 1, label: `特批 ${Math.round((100 - pct) / 10)} 折券` });
        }
        result.expAwards.push(addExp(bookState, "029", 3, 5, false));
        result.soundCue = "stamp";
      } else {
        const packId = String(payload.packId || "adventure");
        entry.custom = { ...(entry.custom || {}), reservedPack: packId, arriveAt: nextCooldown(manifestItem.cooldownMs) };
        result.soundCue = "stamp";
        result.statusText = "已盖章提交商会特批预约单！";
        result.rewards.push({ kind: "buff", amount: 1, label: "已预约" });
      }
      break;
    }

    case "072": {
      const targetId = String(payload.targetCardId || deck[0] || "072");
      const success = random() < 0.95;
      entry.cooldownUntil = nextCooldown(manifestItem.cooldownMs);
      result.soundCue = "lever";
      if (success) {
        if (!bookState.v5Affixes || typeof bookState.v5Affixes !== "object") bookState.v5Affixes = {};
        const rolled = rollSubAffixV5({
          variant: altSet.has(targetId) ? "alt" : "normal",
          random,
          guaranteed: true,
          highTierOnly: lvInfo.level >= 3,
        });
        if (rolled) {
          const merged = mergeRolledSubAffixV5(bookState.v5Affixes[targetId] as never, rolled, altSet.has(targetId));
          bookState.v5Affixes[targetId] = merged.entry;
        }
        result.expAwards.push(addExp(bookState, "072", 3, 3, false));
        result.statusText = `手术成功！「${getCatalogCard(targetId)?.name || targetId}」觉醒 A+ 副词条`;
        result.rewards.push({ kind: "buff", amount: 1, label: "副词条重塑!" });
        result.meta = { surgerySuccess: true, rolled };
      } else {
        result.luckDelta += 18;
        result.statusText = "缠成绷带木乃伊！获得奇运 +18 趣味补偿";
        result.rewards.push({ kind: "luck", amount: 18, label: "奇运 +18" });
        result.meta = { surgerySuccess: false, mummy: true };
      }
      break;
    }

    case "036": {
      if (action === "repair_peek") {
        // Peeking early voids the repair job!
        entry.custom = { ...(entry.custom || {}), repairCards: null, repairUntil: 0 };
        result.soundCue = "shears";
        result.statusText = "中途开门偷看，本次重炼作废！";
        result.meta = { voided: true };
      } else if (action === "repair_claim") {
        const until = Number(entry.custom?.repairUntil) || 0;
        if (!entry.custom?.repairCards || until > now) {
          throw Object.assign(new Error("维修房尚未到点，千万别提前开门！"), { code: "WIDGET_ON_COOLDOWN", status: 409 });
        }
        entry.custom = { ...(entry.custom || {}), repairCards: null, repairUntil: 0 };
        const prizePack = lvInfo.level >= 4 ? "rare" : "pure_slot";
        result.freePacks[prizePack] = (result.freePacks[prizePack] || 0) + 1;
        result.expAwards.push(addExp(bookState, "036", 4, 5, false));
        result.soundCue = "cork";
        result.statusText = `闭门完工！重炼获赠${prizePack === "rare" ? "稀有包" : "指定包"}券 ×1`;
        result.rewards.push({ kind: "pack", amount: 1, label: "重炼卡包券", packId: prizePack });
      } else {
        const ids = Array.isArray(payload.cardIds) ? payload.cardIds.map(String).slice(0, 2) : [];
        if (ids.length < 2) {
          throw Object.assign(new Error("请放入 2 张多余重复卡再锁门重炼。"), { code: "WIDGET_NEEDS_DUPLICATE", status: 400 });
        }
        for (const cid of ids) {
          result.collectionDelta.push({ cardId: cid, variant: "normal", delta: -1 });
        }
        entry.custom = { ...(entry.custom || {}), repairCards: ids, repairUntil: now + 15 * MIN_MS };
        result.soundCue = "stamp";
        result.statusText = "已锁门开启 15 分钟重炼，中途开门将作废！";
      }
      break;
    }

    case "097": {
      const targetId = String(payload.targetCardId || deck.find((id) => id !== "097") || "");
      if (!targetId || targetId === "097" || !deck.includes(targetId)) {
        throw Object.assign(new Error("请对准 Book! 中另一张组件按快门。"), { code: "WIDGET_INVALID_TARGET", status: 400 });
      }
      const tw = ensureWidgetEntry(bookState, targetId, now);
      tw.cooldownUntil = 0;
      tw.charges = Math.max(1, Number(tw.charges) || 0);
      const sub = interactWithWidget(bookState, { cardId: targetId, action: "primary" }, ctx);
      entry.cooldownUntil = nextCooldown(manifestItem.cooldownMs);
      result.coinsDelta += sub.coinsDelta;
      result.luckDelta += sub.luckDelta;
      result.eventProgressDelta += Math.round(sub.eventProgressDelta * 0.5);
      for (const [pid, n] of Object.entries(sub.freePacks)) result.freePacks[pid] = (result.freePacks[pid] || 0) + n;
      result.soundCue = "dial";
      result.statusText = `3D 相机复刻触发「${getCatalogCard(targetId)?.name || targetId}」！`;
      result.rewards.push({ kind: "buff", amount: 1, label: "立体复刻" });
      break;
    }

    case "003": {
      const cutPct = lerpLevel(0.35, 0.6, lvInfo.level, 5);
      let affected = 0;
      for (const tid of deck) {
        if (tid === "003") continue;
        const tw = bookState.widgets?.[tid];
        if (tw && (tw.cooldownUntil || 0) > now) {
          const remain = (tw.cooldownUntil || 0) - now;
          tw.cooldownUntil = now + Math.round(remain * (1 - cutPct));
          affected += 1;
        }
      }
      entry.accrualAt = now;
      entry.cooldownUntil = nextCooldown(manifestItem.cooldownMs);
      result.soundCue = "cork";
      result.statusText = `倾倒 1,440 升清泉！${affected} 个组件 CD 缩 ${Math.round(cutPct * 100)}%`;
      result.rewards.push({ kind: "buff", amount: affected, label: `CD -${Math.round(cutPct * 100)}%` });
      break;
    }

    case "063": {
      const choice = payload.choice || "exp";
      entry.cooldownUntil = nextCooldown(manifestItem.cooldownMs);
      result.soundCue = "buff";
      if (choice === "cd") {
        for (const tid of deck) {
          if (tid === "063") continue;
          const tw = bookState.widgets?.[tid];
          if (tw && (tw.cooldownUntil || 0) > now) tw.cooldownUntil = now + Math.round(((tw.cooldownUntil || 0) - now) * 0.5);
        }
        result.statusText = "享用幻境套餐！全场组件 CD 瞬间加速 50%";
        result.rewards.push({ kind: "buff", amount: 1, label: "CD 瞬间加速" });
      } else if (choice === "journey") {
        result.eventProgressDelta = 55 + subMods.wanderProgress;
        result.statusText = "享用幻境套餐！旅途事件进度直冲大半格";
        result.rewards.push({ kind: "progress", amount: result.eventProgressDelta, label: `旅途 +${result.eventProgressDelta}` });
      } else {
        for (const tid of deck) {
          result.expAwards.push(addExp(bookState, tid, 2, getWidgetManifest(tid)?.maxLevel ?? 5, EGG_SET.has(tid)));
        }
        result.statusText = "享用幻境套餐！在岗全卡成长经验 +2";
        result.rewards.push({ kind: "exp", amount: 2, label: "全卡经验 +2" });
      }
      break;
    }

    case "013": {
      const curLuck = Math.floor(Number(ctx.luck) || 0);
      if (curLuck < 100) {
        throw Object.assign(new Error(`奇运尚未满百（${curLuck}/100）。`), { code: "WIDGET_NOT_READY", status: 409 });
      }
      const floorPct = Math.round(lerpLevel(10, 26, lvInfo.level, 5));
      pushTempBuff(bookState, {
        id: "temp-013-jackpot",
        cardId: "013",
        label: "存折大吉 · 下包必出 A+ 或异画",
        detail: "已提取满百大吉，下一包保底高罕或全幅异画",
        accent: "sun",
        chargesLeft: 1,
        kind: "guaranteed_high_pull",
      });
      result.luckDelta = -(100 - floorPct);
      result.expAwards.push(addExp(bookState, "013", 3, 5, false));
      result.soundCue = "stamp";
      result.statusText = `提取大吉成功！下包保底高罕，底运回涌 ${floorPct}%`;
      result.rewards.push({ kind: "luck", amount: floorPct, label: `底运 ${floorPct}%` });
      break;
    }

    case "025": {
      // 025 Risky Dice opens the dedicated 3D Dorias Risky Dice full-screen stage (POST /api/luck/event).
      // Never roll a duplicate off-stage dice here.
      result.soundCue = "dial";
      result.statusText = "请进入 3D 多利亚斯赌台投掷二十面风险骰";
      result.meta = { openDiceStage: true };
      break;
    }

    case "015": {
      const wish = payload.choice || "pack";
      entry.cooldownUntil = nextCooldown(manifestItem.cooldownMs);
      result.soundCue = "buff";
      if (wish === "coins") {
        const amt = Math.round(90 * effMult * procMult);
        result.coinsDelta += amt;
        result.statusText = `魔神赐下丰厚礼金 +${amt} 金币！`;
        result.rewards.push({ kind: "coins", amount: amt, label: `+${amt}` });
      } else if (wish === "upgrade") {
        const targetId = payload.targetCardId && deck.includes(payload.targetCardId) ? payload.targetCardId : deck[0] || "022";
        result.expAwards.push(addExp(bookState, targetId, 14, 5, false));
        if (!bookState.v5Affixes || typeof bookState.v5Affixes !== "object") bookState.v5Affixes = {};
        const rolled = rollSubAffixV5({ variant: "alt", random, guaranteed: true });
        if (rolled) {
          const merged = mergeRolledSubAffixV5(bookState.v5Affixes[targetId] as never, rolled, altSet.has(targetId));
          bookState.v5Affixes[targetId] = merged.entry;
        }
        result.statusText = `魔神赐福！「${getCatalogCard(targetId)?.name || targetId}」直升成长并觉醒副词条`;
        result.rewards.push({ kind: "exp", amount: 14, label: "直升成长!" });
      } else {
        const packId = random() < 0.25 ? "full_art" : "rare";
        result.freePacks[packId] = (result.freePacks[packId] || 0) + 1;
        result.statusText = `魔神赐下${packId === "full_art" ? "全幅包" : "稀有包"}券 ×1！`;
        result.rewards.push({ kind: "pack", amount: 1, label: packId === "full_art" ? "全幅包券" : "稀有包券", packId });
      }
      break;
    }

    case "024": {
      const ch = Number(payload.channel) || 1;
      const lockedType: "fortune" | "duel" | "story" = ch === 2 ? "duel" : ch === 3 ? "story" : "fortune";
      if (bookState.eventGauge) {
        bookState.eventGauge.lockedNextType = lockedType;
      }
      entry.custom = { ...(entry.custom || {}), lockedChannel: ch, lockedType };
      entry.cooldownUntil = nextCooldown(manifestItem.cooldownMs);
      result.soundCue = "dial";
      const labels = { fortune: "福缘奇遇", duel: "猎人交锋", story: "稀有剧情线索" };
      result.statusText = `已录制锁定频道 ${ch}：下次旅途必出【${labels[lockedType]}】`;
      result.rewards.push({ kind: "buff", amount: 1, label: `锁定·${labels[lockedType]}` });
      break;
    }

    case "011": {
      const side = payload.choice === "right" ? "right" : "left";
      entry.cooldownUntil = nextCooldown(manifestItem.cooldownMs);
      result.soundCue = "dial";
      if (side === "left") {
        result.luckDelta += Math.round(12 * effMult * procMult);
        result.statusText = `天秤倾向左侧：获奇运 +${result.luckDelta}`;
        result.rewards.push({ kind: "luck", amount: result.luckDelta, label: `奇运 +${result.luckDelta}` });
      } else {
        result.eventProgressDelta = Math.round(28 * effMult * procMult) + subMods.wanderProgress;
        result.statusText = `天秤倾向右侧：旅途进度 +${result.eventProgressDelta}`;
        result.rewards.push({ kind: "progress", amount: result.eventProgressDelta, label: `旅途 +${result.eventProgressDelta}` });
      }
      break;
    }

    case "012": {
      const kw = payload.choice || "奇兽";
      pushTempBuff(bookState, {
        id: "temp-012-dict",
        cardId: "012",
        label: `词灵悬赏 · ${kw}`,
        detail: `铭记关键词「${kw}」，相关动作额外掉落成长与旅途进度`,
        accent: "sun",
        chargesLeft: 3,
        kind: "keyword_bounty",
        keyword: kw,
      });
      entry.cooldownUntil = nextCooldown(manifestItem.cooldownMs);
      result.soundCue = "stamp";
      result.statusText = `点亮金光词页「${kw}」，获 3 次词灵悬赏！`;
      result.rewards.push({ kind: "buff", amount: 3, label: `词灵·${kw}` });
      break;
    }

    case "060": {
      const pick = payload.choice || "A";
      entry.cooldownUntil = nextCooldown(manifestItem.cooldownMs);
      result.soundCue = "cork";
      if (pick === "A") {
        const sp = "1039";
        result.collectionDelta.push({ cardId: sp, variant: "normal", delta: 1 });
        result.grantedCards.push({ id: sp, variant: "normal" });
        result.statusText = "签收遗失包裹！开出咒语卡「同行」";
        result.rewards.push({ kind: "spell", amount: 1, label: "同行 ×1", cardId: sp });
      } else if (pick === "B") {
        result.freePacks["wilds"] = (result.freePacks["wilds"] || 0) + 1;
        result.statusText = "签收遗失包裹！开出生态包券 ×1";
        result.rewards.push({ kind: "pack", amount: 1, label: "生态包券", packId: "wilds" });
      } else {
        result.eventProgressDelta = 35 + subMods.wanderProgress;
        result.statusText = "签收遗失包裹！发现稀有事件路标线索";
        result.rewards.push({ kind: "progress", amount: result.eventProgressDelta, label: `旅途 +${result.eventProgressDelta}` });
      }
      break;
    }

    case "034": {
      entry.cooldownUntil = nextCooldown(manifestItem.cooldownMs);
      result.eventProgressDelta = Math.round(32 * effMult) + subMods.wanderProgress;
      pushTempBuff(bookState, {
        id: "temp-034-peek",
        cardId: "034",
        label: "问卷情报 · 下战看穿 2 卡",
        detail: "下一次交锋开局自动看穿对手 2 张底牌",
        accent: "sea",
        chargesLeft: 1,
        kind: "duel_peek_2",
      });
      result.soundCue = "stamp";
      result.statusText = `NPC 交出实情！旅途 +${result.eventProgressDelta}，下次看穿 2 张底牌`;
      result.rewards.push({ kind: "progress", amount: result.eventProgressDelta, label: `旅途 +${result.eventProgressDelta}` });
      break;
    }

    case "061": {
      if ((Number(ctx.walletCoins) || 0) < 10) {
        throw Object.assign(new Error("投币式体检需要投入 10 金币。"), { code: "INSUFFICIENT_COINS", status: 409 });
      }
      result.coinsDelta = -10;
      entry.cooldownUntil = nextCooldown(manifestItem.cooldownMs);
      result.soundCue = "lever";
      if (random() < 0.22) {
        result.freePacks["rare"] = (result.freePacks["rare"] || 0) + 1;
        result.eventProgressDelta = 100;
        result.statusText = "检出「念力觉醒」！赠稀有包券 ×1 并拉满旅途进度！";
        result.rewards.push({ kind: "pack", amount: 1, label: "稀有包券", packId: "rare" });
        result.rewards.push({ kind: "progress", amount: 100, label: "旅途蓄满!" });
      } else {
        pushTempBuff(bookState, {
          id: "temp-061-fit",
          cardId: "061",
          label: "体魄充沛 · 成长 +40%",
          detail: "全队近期成长经验获取提速 +40%",
          accent: "leaf",
          chargesLeft: 5,
          kind: "growth_boost",
          value: 0.4,
        });
        result.statusText = "检出「体魄充沛」！全队成长效率 +40%";
        result.rewards.push({ kind: "buff", amount: 1, label: "成长 +40%" });
      }
      break;
    }

    /* ---------- Core Treasury Output Widgets ---------- */
    case "022": {
      const view = evaluateWidgetViews(bookState, { ...ctx, cardIds: ["022"] })[0];
      const count = Math.max(1, view?.charges || 0);
      const perCharge = Math.round((10 + (lvInfo.level - 1) * 3) * effMult);
      const coins = perCharge * count * procMult;
      entry.charges = 0;
      entry.accrualAt = now;
      entry.custom = { ...(entry.custom || {}), lastCoins: coins };
      if (!bookState.stats) bookState.stats = {};
      bookState.stats.lastWidgetCoins = coins;
      result.coinsDelta = coins;
      result.soundCue = "coin";
      result.statusText = `四次元腹袋领取 +${coins} 金币`;
      result.rewards.push({ kind: "coins", amount: coins, label: `+${coins}` });
      break;
    }

    case "046": {
      const view = evaluateWidgetViews(bookState, { ...ctx, cardIds: ["046"] })[0];
      const count = Math.max(1, view?.charges || 0);
      const sweepRatio = Math.max(0, Math.min(1, Number(payload.sweepRatio ?? 1)));
      const manualBonus = 1 + 0.3 * sweepRatio; // +30% extra when sweeping stars manually
      const base = (22 + (lvInfo.level - 1) * 7) * count;
      const coins = Math.round(base * manualBonus * effMult * procMult);
      entry.charges = 0;
      entry.accrualAt = now;
      if (!bookState.stats) bookState.stats = {};
      bookState.stats.lastWidgetCoins = coins;
      result.coinsDelta = coins;
      result.soundCue = "coin";
      result.statusText = `擦集金星收益 +${coins} 金币${sweepRatio >= 0.8 ? "（含 +30% 手动加成）" : ""}`;
      result.rewards.push({ kind: "coins", amount: coins, label: `+${coins}` });
      break;
    }

    case "006": {
      const view = evaluateWidgetViews(bookState, { ...ctx, cardIds: ["006"] })[0];
      const stage = Math.max(1, Math.min(6, view?.charges || 1));
      const ladder = [0, 14, 32, 58, 92, 138, 195];
      const coins = Math.round((ladder[stage] || 14) * (1 + (lvInfo.level - 1) * 0.15) * effMult * procMult);
      entry.charges = 0;
      entry.accrualAt = now;
      if (!bookState.stats) bookState.stats = {};
      bookState.stats.lastWidgetCoins = coins;
      result.coinsDelta = coins;
      if (stage >= 6) result.eventProgressDelta += 25;
      result.soundCue = "cork";
      result.statusText = `开坛陈酿 ${stage} 阶，售得 +${coins} 金币`;
      result.rewards.push({ kind: "coins", amount: coins, label: `+${coins}` });
      break;
    }

    case "008": {
      if (action === "pond_stock") {
        entry.custom = { ...(entry.custom || {}), fishCount: Math.max(4, (Number(entry.custom?.fishCount) || 0) + 4) };
        entry.accrualAt = now;
        result.soundCue = "cork";
        result.statusText = "已向生态鱼塘投放鱼苗，开始倍增繁殖！";
        result.rewards.push({ kind: "buff", amount: 4, label: "鱼苗 +4" });
      } else {
        const view = evaluateWidgetViews(bookState, { ...ctx, cardIds: ["008"] })[0];
        const fish = Math.max(2, view?.charges || 2);
        const coins = Math.round(fish * (8 + lvInfo.level * 2) * effMult * procMult);
        entry.custom = { ...(entry.custom || {}), fishCount: 2 };
        entry.accrualAt = now;
        if (!bookState.stats) bookState.stats = {};
        bookState.stats.lastWidgetCoins = coins;
        result.coinsDelta = coins;
        result.eventProgressDelta += Math.min(30, fish);
        result.soundCue = "coin";
        result.statusText = `捕捞 ${fish} 尾珍稀鱼群，获 +${coins} 金币`;
        result.rewards.push({ kind: "coins", amount: coins, label: `+${coins}` });
      }
      break;
    }

    case "009": {
      const view = evaluateWidgetViews(bookState, { ...ctx, cardIds: ["009"] })[0];
      const fruits = Math.max(1, view?.charges || 1);
      const coins = Math.round(fruits * 16 * effMult * procMult);
      const fullTree = fruits >= 6;
      entry.charges = 0;
      entry.accrualAt = now;
      if (!bookState.stats) bookState.stats = {};
      bookState.stats.lastWidgetCoins = coins;
      result.coinsDelta = coins;
      if (fullTree) result.freePacks["adventure"] = (result.freePacks["adventure"] || 0) + 1;
      result.soundCue = "coin";
      result.statusText = fullTree ? `满树摇落 ${fruits} 金果！+${coins} 金币并掉冒险包券` : `摇落 ${fruits} 颗金果，+${coins} 金币`;
      result.rewards.push({ kind: "coins", amount: coins, label: `+${coins}` });
      if (fullTree) result.rewards.push({ kind: "pack", amount: 1, label: "冒险包券", packId: "adventure" });
      break;
    }

    case "089": {
      const tax = Math.floor(Number(entry.custom?.taxCoins) || 0);
      if (tax <= 0) throw Object.assign(new Error("退税箱暂无金币，买包自动沉淀。"), { code: "WIDGET_NOT_READY", status: 409 });
      entry.custom = { ...(entry.custom || {}), taxCoins: 0 };
      const coins = Math.round(tax * effMult * procMult);
      result.coinsDelta = coins;
      result.soundCue = "coin";
      result.statusText = `领取消费退税 +${coins} 金币`;
      result.rewards.push({ kind: "coins", amount: coins, label: `+${coins}` });
      break;
    }

    case "056": {
      const prevGain = Math.max(15, Math.floor(Number(bookState.stats?.lastWidgetCoins) || 20));
      const coins = Math.round(prevGain * lerpLevel(0.25, 0.5, lvInfo.level, 3) * effMult * procMult);
      entry.cooldownUntil = nextCooldown(manifestItem.cooldownMs);
      result.coinsDelta = coins;
      result.soundCue = "coin";
      result.statusText = `暗房复刻上次收益，获 +${coins} 金币`;
      result.rewards.push({ kind: "coins", amount: coins, label: `+${coins}` });
      break;
    }

    case "069": {
      const view = evaluateWidgetViews(bookState, { ...ctx, cardIds: ["069"] })[0];
      const charges = Math.max(1, view?.charges || 1);
      const tierYield = [12, 20, 32, 48, 70][Math.min(4, lvInfo.level - 1)];
      const coins = Math.round(tierYield * charges * effMult * procMult);
      entry.charges = 0;
      entry.accrualAt = now;
      result.coinsDelta = coins;
      result.expAwards.push(addExp(bookState, "069", 2, 5, false));
      result.soundCue = "coin";
      result.statusText = `生发打工产出 +${coins} 金币`;
      result.rewards.push({ kind: "coins", amount: coins, label: `+${coins}` });
      break;
    }

    case "093": {
      const ownedCount = toSet(ctx.ownedCardIds).size;
      const coins = Math.round((10 + Math.floor(ownedCount / 5) * 4) * effMult * procMult);
      entry.charges = 0;
      entry.accrualAt = now;
      result.coinsDelta = coins;
      result.soundCue = "coin";
      result.statusText = `人生图鉴稿酬发放 +${coins} 金币`;
      result.rewards.push({ kind: "coins", amount: coins, label: `+${coins}` });
      break;
    }

    default: {
      result.soundCue = "buff";
      result.statusText = `${manifestItem.shortTitle}常驻增益运行中`;
      break;
    }
  }

  result.activeBuffs = evaluateActiveBuffs(bookState, ctx).badges;
  return result;
}

/**
 * Feeds pack-driven desktop widgets whenever the player opens any booster pack.
 */
export function onPackOpenedWidgetsHook(
  bookState: WidgetEngineBookState,
  opts: {
    draws: Array<{ id: string; variant?: string }>;
    ownedBefore: Set<string>;
    chargeCost: number;
    now?: number;
  },
): void {
  const now = Number.isFinite(Number(opts.now)) ? Number(opts.now) : Date.now();
  const deck = Array.isArray(bookState.deck) ? bookState.deck.map(String) : [];
  let dupCount = 0;
  const seen = new Set(opts.ownedBefore);
  for (const d of opts.draws || []) {
    const cid = String(d.id);
    if (seen.has(cid)) dupCount += 1;
    seen.add(cid);
  }

  for (const cardId of deck) {
    const entry = ensureWidgetEntry(bookState, cardId, now);
    if (cardId === "098" && dupCount > 0) {
      const prev = Math.floor(Number(entry.custom?.silver) || 0);
      entry.custom = { ...(entry.custom || {}), silver: Math.min(200, prev + dupCount * 20) };
    }
    if (cardId === "054") {
      const prev = Math.floor(Number(entry.custom?.powder) || 0);
      entry.custom = { ...(entry.custom || {}), powder: Math.min(10, prev + 1) };
    }
    if (cardId === "027" && opts.chargeCost > 0) {
      const prev = Math.floor(Number(entry.custom?.stamps) || 0);
      entry.custom = { ...(entry.custom || {}), stamps: Math.min(12, prev + 1) };
    }
    if (cardId === "004") {
      const prev = Math.floor(Number(entry.custom?.heat) || 0);
      entry.custom = { ...(entry.custom || {}), heat: Math.min(10, prev + 1) };
    }
    if (cardId === "089" && opts.chargeCost > 0) {
      const prev = Math.floor(Number(entry.custom?.taxCoins) || 0);
      const refund = Math.max(2, Math.round(opts.chargeCost * 0.25));
      entry.custom = { ...(entry.custom || {}), taxCoins: Math.min(320, prev + refund) };
    }
    if (EGG_SET.has(cardId)) {
      if (entry.hatched && cardId === "007") {
        const prev = Math.floor(Number(entry.custom?.birthCharge) || 0);
        entry.custom = { ...(entry.custom || {}), birthCharge: Math.min(10, prev + 2) };
      } else if (!entry.hatched) {
        const prev = Math.floor(Number(entry.progress) || 0);
        entry.progress = Math.min(cardId === "007" ? 10 : 12, prev + 1);
      }
    }
  }
}
