// Prototype only. Keys are physical controls, techniques are the decisions a player recognises.
export const BASE = {
  ten: { name: "缠", key: "A", what: "护住身体", tip: "让气贴着身体流动，挡住迎面而来的攻击。" },
  zetsu: { name: "绝", key: "S", what: "隐藏气息", tip: "收敛气息，摆脱追踪。对手虚弱时，也能悄悄靠近他的口袋。" },
  ren: { name: "练", key: "D", what: "增加气量", tip: "让更多气从身体里涌出来。蓄满两格气，可以抵掉一次失误。" },
  hatsu: { name: "发", key: "F", what: "抓住破绽", tip: "把气化作招式。对方露出空当时，立刻出手。" },
};
export const SKILLS = {
  ...BASE,
  return: { name: "接杀", what: "接住再打回去", tip: "先用缠接住球，再用练稳住气，最后用发把球打回去。" },
  gyo: { name: "凝", what: "看穿隐藏的气", tip: "把气集中在眼睛上。连按两次「练」，就能看见藏起来的气。" },
  ken: { name: "坚", what: "抵挡重击", tip: "先用「缠」裹住全身，再用「练」加厚防护。它能挡住蓄力重击。" },
  en: { name: "圆", what: "找出隐身对手", tip: "先用「练」把气放开，再用「缠」维持范围。气碰到对手，就能找到他。" },
};
export const SEQUENCES = {
  ten: ["ten"],
  zetsu: ["zetsu"],
  ren: ["ren"],
  hatsu: ["hatsu"],
  gyo: ["ren", "ren"],
  ken: ["ten", "ren"],
  en: ["ren", "ten"],
  return: ["ten", "ren", "hatsu"],
};
export const order = Object.keys(BASE);
export const buttonsFor = (stage) => (stage.three ? ["ten", "zetsu", "hatsu"] : order);
export const recipe = (skill) => SEQUENCES[skill].map((id) => BASE[id].name).join(" → ");
export const KEYS = Object.fromEntries(order.map((id) => ["Key" + BASE[id].key, id]));

const act = (label, skill, icon, extra = {}) => ({ label, skill, icon, ...extra });
const block = (title, icon = "glove") => act(title, "ten", icon);
const flee = (title = "锁定了你的气") => act(title, "zetsu", "track");
const burst = (title = "气量不足") => act(title, "ren", "charge");
const strike = (title = "露出破绽") => act(title, "hatsu", "target");
const see = (title, icon = "thread") => act(title, "gyo", icon);
const brace = (title, icon = "smash") => act(title, "ken", icon);
const gone = (title = "身影消失") => act(title, "en", "vanish", { invisible: true });
const weak = (title = "虚弱 · 口袋松开") => act(title, "zetsu", "weak", { weak: true });
const digit = act("竖起食指", "gyo", "finger", { quiz: true });
const fist = block("直拳！"),
  look = flee("追踪你的气"),
  gap = strike("门户大开"),
  energy = burst("气快散了");
const crush = brace("蓄力重拳！"),
  blank = gone("突然消失");
const lessons = [
  {
    id: "basics",
    name: "比斯吉",
    face: "bisky",
    title: "岩石荒地的相遇",
    sub: "攻守与脱身",
    place: "岩石荒地",
    bpm: 70,
    line: "小杰、奇犽，别急着还手。先试试怎么护住自己，再想办法甩开我！",
    teach: [fist, look, gap],
    moves: [fist, gap, look],
    three: true,
    need: 4,
    limit: 4,
    read: 3400,
    combo: 1200,
    intro: "缠、绝、发",
    order: [0, 1, 2, 0, 2, 1, 0],
    code: "01",
  },
  {
    id: "sight",
    name: "比斯吉",
    face: "bisky",
    title: "指尖的数字",
    sub: "练与凝",
    place: "玛莎多拉山道",
    bpm: 72,
    line: "看清我的手指。你肉眼看到的，只有一根手指。把气集中到眼睛上呢？",
    teach: [energy, digit],
    moves: [digit, fist, energy, gap, look],
    need: 5,
    limit: 4,
    read: 3250,
    combo: 1150,
    intro: "练、凝",
    order: [2, 0, 1, 2, 0, 4, 3, 1, 0],
    code: "02",
  },
  {
    id: "range",
    name: "比斯吉",
    face: "bisky",
    title: "攻防的次序",
    sub: "坚与圆",
    place: "石柱高地",
    bpm: 74,
    line: "同样是缠和练，先后顺序一换，效果就不一样了。等会儿可别找不到我！",
    teach: [crush, blank, weak()],
    moves: [crush, blank, gap, weak(), energy, fist, digit],
    need: 5,
    limit: 4,
    read: 3150,
    combo: 1050,
    intro: "坚、圆、潜行",
    order: [0, 2, 1, 4, 3, 5, 0, 1, 6],
    code: "03",
  },
];
export const LESSONS = lessons.map((s, i) => ({
  ...s,
  lesson: i + 1,
  band: i ? 1 : 0,
  threats: ["steal", "steal", "rob"],
}));

// Difficulty comes from understanding distinct tells. A whole family of attacks
// can use the same answer, even when the art and spoken names differ.
const foes = [
  [
    "rookie",
    "新手玩家",
    "新手的挑战",
    "你也刚学会念吗？来比比谁先露出破绽！",
    72,
    [block("迎面直拳"), strike("脚下踉跄"), flee("循着气追来")],
  ],
  [
    "pickpocket",
    "河滩扒手",
    "河滩的快手",
    "眼睛盯着我，别让你的口袋先投降。",
    74,
    [block("伸手抢卡", "snatch"), strike("扑了个空"), block("抛石子", "stone"), flee("追着脚印来")],
  ],
  [
    "collector",
    "傲慢集卡客",
    "河滩的赌约",
    "我的卡册你拿得走吗？低头可别大意！",
    75,
    [
      block("甩出卡册", "cards"),
      strike("低头翻书"),
      flee("查找你的气"),
      block("硬币弹射", "coinShot"),
      weak("虚弱 · 手一松"),
    ],
  ],
  [
    "forger",
    "夜市赝品师",
    "真假难辨",
    "纸可以做成卡，气也可以。猜猜哪张是真的？",
    76,
    [
      see("真假分身", "double"),
      block("纸牌飞刃", "cards"),
      strike("换牌空隙"),
      burst("气量见底"),
      see("隐形印记"),
      weak(),
    ],
  ],
  [
    "wanderer",
    "巡游猎人",
    "荒野伏击",
    "草丛里不一定藏着猎人。注意脚下的气。",
    77,
    [
      block("飞石", "stone"),
      see("隐形绊线"),
      flee("追踪猎物"),
      burst("气息涣散"),
      strike("落地不稳"),
      gone("没入草丛"),
      weak(),
    ],
  ],
  [
    "bounty",
    "赏金猎人",
    "磁力追猎",
    "留在你身上的印记，会带我找到你。",
    78,
    [
      see("追踪印记"),
      block("磁力飞拳"),
      brace("蓄力冲撞"),
      strike("收网空隙"),
      flee(),
      burst(),
      gone("凭空消失"),
      weak(),
    ],
  ],
  [
    "bara",
    "巴拉",
    "重拳试炼",
    "顶住第一拳，也得小心藏在后面的第二拳。",
    79,
    [
      block("正面刺拳"),
      brace("蓄力重击"),
      see("藏起的暗拳"),
      block("摆拳"),
      burst(),
      strike("重拳落空"),
      brace("双拳重压"),
      weak(),
      flee(),
    ],
  ],
  [
    "sub",
    "萨布",
    "暗线陷阱",
    "我一直站在这里？再仔细看看。",
    79,
    [
      see("地上的念线"),
      block("突袭肘击"),
      gone("原地消失"),
      strike("换位破绽"),
      block("飞石掩护", "stone"),
      brace("蓄力肘击"),
      flee(),
      weak(),
      burst(),
      see("伪装分身", "double"),
    ],
  ],
  [
    "boss",
    "猎卡团首领",
    "突破包围",
    "守得住正面，也得顾得上背后。",
    80,
    [
      block("合围夹击", "snatch"),
      gone("藏入人群"),
      brace("全力围攻"),
      strike("包围有缺口"),
      see("虚假分身", "double"),
      burst(),
      weak(),
      flee("搜寻你的气"),
      block("袖箭", "cards"),
      see("隐形陷索"),
      brace("三人重锤"),
    ],
  ],
  [
    "tsezguerra",
    "绝兹绝拉",
    "猎人的高跳",
    "别被高度吓到，留意我落地的那一瞬。",
    80,
    [
      block("飞踢", "stone"),
      brace("高空重坠"),
      gone("跳出视野"),
      strike("落地破绽"),
      burst(),
      see("暗藏的落点"),
      block("扫腿"),
      weak(),
      flee(),
      see("残像", "double"),
      brace("蓄力踏地"),
      strike("起跳空隙"),
    ],
  ],
  [
    "hisoka",
    "西索",
    "西索的魔术",
    "看好我的手。你以为飞过来的，只有扑克牌吗？",
    80,
    [
      block("飞牌", "cards"),
      block("硬币攻击", "coinShot"),
      see("伸缩自如的爱", "gum"),
      gone("身影消失"),
      brace("弹力重拳", "smash"),
      weak("虚弱 · 卡套松开"),
      see("轻薄的假象", "double"),
      strike("洗牌的破绽"),
      block("扑克牌连投", "cards"),
      burst("气息快耗尽"),
      brace("蓄力回弹", "smash"),
      flee("气息被锁定"),
      see("隐形念线"),
    ],
    [0, 1, 2, 4, 3, 5],
  ],
  [
    "genthru",
    "炸弹魔",
    "倒计时的尽头",
    "当心我的手。下一次碰面，倒计时就开始了。",
    82,
    [
      block("掌击"),
      see("生命之音", "timer"),
      brace("一撮火药", "bomb"),
      gone("遁入烟幕"),
      strike("收手空隙"),
      weak("虚弱 · 气已耗尽"),
      see("隐形引线"),
      block("碎石飞溅", "stone"),
      flee("追踪你的气"),
      burst("气息紊乱"),
      brace("双掌爆破", "bomb"),
      block("突进肘击"),
      gone("烟尘中消失"),
      strike("引爆后摇"),
      brace("蓄力爆破", "bomb"),
    ],
    [0, 1, 2, 3, 4, 5],
  ],
  [
    "chrollo",
    "团长",
    "盗贼的极意",
    "我只是翻了一页。你刚才盯着的是书，还是另一只手？",
    81,
    [
      see("盗贼的极意 · 隐去的书页", "cards"),
      block("袖中短刀", "cards"),
      gone("翻页 · 身影消失"),
      brace("密室游鱼 · 夹击", "smash"),
      strike("合上书的空隙"),
      weak("虚弱 · 书签松脱"),
      see("走廊里的假人", "double"),
      burst("气息不稳"),
      block("书脊撞击", "glove"),
      flee("追查你的气"),
      brace("双重夹击"),
      gone("潜入人群"),
      strike("换手翻页"),
      see("书签的隐记"),
    ],
    [0, 1, 2, 3, 4, 5],
  ],
];
export const RIVALS = foes.map(([id, name, title, line, bpm, moves, order], i) => ({
  id,
  name,
  title,
  line,
  bpm,
  moves,
  order,
  face: id,
  place: i < 3 ? "岩石荒地" : i < 7 ? "玛莎多拉山道" : "安多奇拔",
  read: i < 3 ? 3100 : i < 7 ? 2950 : i < 11 ? 2800 : 2700,
  combo: i < 7 ? 970 : i < 10 ? 880 : i === 10 ? 850 : 780,
  need: [4, 4, 4, 5, 5, 6, 6, 7, 7, 8, 9, 10, 10][i],
  limit: i < 3 ? 4 : i < 7 ? 3 : 2,
  three: i < 3,
  band: i < 3 ? 0 : i < 7 ? 1 : 2,
  threats:
    i === 11
      ? ["break", "steal", "rob"]
      : i === 6
        ? ["break", "rob", "break"]
        : i === 4 || i === 7
          ? ["steal", "break", "rob"]
          : ["steal", "rob", "steal"],
}));
// The guest has a separate medal. Keep every existing album page and GM unlock stable.
export const ALBUM_RIVALS = RIVALS.filter((stage) => stage.id !== "chrollo");
export const ALL = [...LESSONS, ...RIVALS];
export const byId = (id) => (id === "razor" ? RAZOR : ALL.find((s) => s.id === id) || LESSONS[0]);
export const LADDER = ["pickpocket", "hisoka", "genthru"];
export const GUIDES = [
  { id: "basics", theme: "第一课", name: "岩石荒地", lesson: "护体、脱身与反击", short: "基础" },
  { id: "sight", theme: "第二课", name: "玛莎多拉山道", lesson: "看清指尖的数字", short: "凝" },
  { id: "range", theme: "第三课", name: "石柱高地", lesson: "练习坚与圆", short: "坚与圆" },
  { id: "arena", theme: "月例悬赏", name: "安多奇拔", lesson: "三人连擂", short: "擂台赛" },
];
export const headline = (move) => (move.weak ? "绝 · 潜行" : move.quiz ? "凝 · 看数字" : SKILLS[move.skill].name);
export function responses(stage) {
  const groups = [];
  for (const move of stage.finisher ? [...stage.moves, stage.finisher] : stage.moves) {
    const name = headline(move);
    const row = groups.find((r) => r.name === name);
    if (row) row.tells.push(move.label);
    else groups.push({ name, skill: move.skill, tells: [move.label] });
  }
  return groups;
}

// The invitation is never part of the public roster. Every set has its own
// bag, musical tempo and response window but uses the same four physical keys.
const court = (label, skill, icon, extra) => act(label, skill, icon, { court: true, ...extra });
const serve = court("放出系 · 直球", "ten", "serve");
const spike = court("蓄力扣杀", "ken", "spike");
const fake = court("藏起的球路", "gyo", "relay");
const relay = court("念兽换位 · 球消失了", "en", "relay");
const fusion = court("念兽合体 · 重扣", "ken", "fusion");
const rebound = court("回球空隙", "hatsu", "return");
const pursuit = court("念兽锁定气息", "zetsu", "relay");
const finisher = court("最后一球 · 全力扣杀", "return", "return");
const drain = burst("接球后气量不足");
const openers = [serve, spike, rebound, court("擦网快球", "ten", "serve"), drain, fake, pursuit];
const devils = [
  relay,
  fusion,
  fake,
  pursuit,
  rebound,
  court("念兽交叉传球", "ten", "relay"),
  court("两侧都是假球", "gyo", "relay"),
  burst("连续接球 · 气量不足"),
  court("分裂后露出破绽", "hatsu", "fusion"),
  court("外场蓄力重扣", "ken", "spike"),
];
const match = [
  court("收回念兽 · 大力发球", "ken", "spike"),
  court("球影凭空消失", "en", "relay"),
  court("隐形念球", "gyo", "serve"),
  court("起跳的破绽", "hatsu", "return"),
  serve,
  fusion,
  relay,
  spike,
  pursuit,
  fake,
  drain,
  court("虚弱 · 卡袋松了", "zetsu", "return", { weak: true }),
  court("反弹直球", "ten", "serve"),
];
export const RAZOR_PHASES = [openers, devils, match].map((moves, i) => ({
  id: "razor",
  face: "razor",
  name: "磊扎",
  place: "寿富拉比 · 灯塔球场",
  boss: true,
  wave: i + 1,
  title: ["放出系发球", "十四人之恶魔", "最后一球"][i],
  line: "你以为拿到冠军就结束了？还有一球。用你在这座岛上学会的本事，把它打回来吧！",
  band: 2,
  bpm: [84, 87, 90][i],
  need: [10, 11, 12][i],
  limit: i === 2 ? 1 : 2,
  read: [2450, 2200, 2000][i],
  combo: [780, 720, 660][i],
  threats: [
    ["rob", "steal", "break"],
    ["break", "rob", "steal"],
    ["break", "rob", "break"],
  ][i],
  moves,
  order: i === 2 ? [0] : [0, 1, 2],
  finisher: i === 2 ? finisher : null,
}));
export const RAZOR = RAZOR_PHASES[0];
export const COURT_MOVES = [...new Set([...openers, ...devils, ...match, finisher])];
export const COURT = { id: "razor", theme: "赛后邀请", name: "寿富拉比", lesson: "灯塔球场", short: "灯塔" };
