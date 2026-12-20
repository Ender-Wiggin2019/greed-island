// Prototype only. Keys are physical controls, techniques are the decisions a player recognises.
export const BASE = {
  ten: { name: "缠", key: "A", what: "护住身体", tip: "消耗 1 格念气，能挡 1 攻。面对 2 攻，也能先挡下一半。" },
  zetsu: { name: "绝", key: "S", what: "隐藏气息", tip: "收敛气息，摆脱追踪。对手虚弱时，也能悄悄靠近他的口袋。" },
  ren: { name: "练", key: "D", what: "增加气量", tip: "看见你的气量不足时用练，多回 1 格念气。两次成功的练还能抵消一次失误。" },
  hatsu: { name: "发", key: "F", what: "抓住破绽", tip: "把气化作招式。对方露出空当时，立刻出手。" },
};
export const SKILLS = {
  ...BASE,
  return: { name: "接杀", what: "接住再打回去", tip: "先用缠接住球，再用练稳住气，最后用发把球打回去。" },
  gyo: { name: "凝", what: "看穿隐藏的气", tip: "把气集中在眼睛上。连按两次「练」，就能看见藏起来的气。" },
  ken: { name: "坚", what: "抵挡重击", tip: "缠后接练，消耗 2 格。守住重击返还 1 格，用在轻击上会多耗气。" },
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
// Visual beats only. A second pose follows the player's first correct input.
const perform = (move, ...poses) => ({ ...move, poses });
const block = (title, icon = "glove") => act(title, "ten", icon, { power: 1 });
const flee = (title = "锁定了你的气") => act(title, "zetsu", "track");
const burst = (title = "你的气量不足！") => act(title, "ren", "charge");
const strike = (title = "露出破绽") => act(title, "hatsu", "target");
const see = (title, icon = "thread", extra = {}) => act(title, "gyo", icon, extra);
const brace = (title, icon = "smash", extra = {}) => act(title, "ken", icon, { power: 2, ...extra });
const gone = (title = "身影消失", extra = {}) => act(title, "en", "vanish", { invisible: true, ...extra });
const weak = (title = "虚弱 · 口袋松开") => act(title, "zetsu", "weak", { weak: true });
const digit = act("竖起食指", "gyo", "finger", { quiz: true });
const fist = block("直拳！"),
  look = flee("追踪你的气"),
  gap = strike("门户大开"),
  energy = burst("你的气快散了！");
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
    line: "你们两个简直是未经雕琢的原石！别急着还手，先试试怎么护住自己、甩开我！",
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
    line: "连隐藏的气都看不见，在贪婪之岛可是会吃大亏的！盯紧我的食指，把气集中到眼睛上！",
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
    line: "别以为学会基础就了不起了！缠和练只要换个顺序，效果就天差地别——等会儿可别找不到我！",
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
      strike("翻书露破绽"),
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
      burst("你的气量见底！"),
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
      burst("你的气息涣散！"),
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
    "看好我的手哦～♦ 魔术师可是无所不能的，你以为飞过来的只有扑克牌吗～♠",
    80,
    [
      perform(block("飞牌", "cards"), "flick"),
      perform(block("硬币攻击", "coinShot"), "coin"),
      see("暗藏念线", "gum", {
        poses: ["ponder", "thread"],
        ability: "伸缩自如的爱",
        callout: "不用凝的话，可是看不见黏在你身上的爱哦～♦",
      }),
      gone("身影消失"),
      brace("弹射飞石", "gum", {
        poses: ["thread", "sling"],
        ability: "伸缩自如的爱",
        callout: "接好这颗弹回来的石块吧～♣",
      }),
      perform(weak("虚弱 · 卡套松开"), "shuffle"),
      see("真假替身", "double", {
        poses: ["veil", "fan"],
        ability: "轻薄的假象",
        callout: "魔术师可是无所不能的哦～♠ 猜猜哪边是真的？",
      }),
      perform(strike("洗牌的破绽"), "shuffle"),
      perform(block("扑克牌连投", "cards"), "flick"),
      perform(burst("你的气息快耗尽！"), "ponder"),
      brace("蓄力回弹", "gum", {
        poses: ["thread", "sling"],
        ability: "伸缩自如的爱",
        callout: "绷紧……放开！这一击可是会弹回来的哦～♥",
      }),
      perform(flee("气息被锁定"), "thread"),
      perform(see("隐形念线"), "fan", "thread"),
    ],
    [0, 1, 2, 4, 3, 5],
  ],
  [
    "genthru",
    "炸弹魔",
    "倒计时的尽头",
    "当心我的手。只要喊出那两个字——倒计时就开始了！",
    82,
    [
      perform(block("掌击", "palm"), "palm"),
      see("倒计时标记", "timer", {
        poses: ["hush", "spark"],
        ability: "生命之音",
        callout: "听见心跳加速的声音了吗？『生命之音』已经埋下了！",
      }),
      brace("掌心引爆", "bomb", {
        poses: ["spark", "blast"],
        ability: "一撮火药",
        callout: "别想躲——尝尝『一撮火药』的威力吧！",
      }),
      gone("遁入烟幕"),
      perform(strike("收手空隙"), "offer"),
      perform(weak("虚弱 · 卡袋松开"), "adjust"),
      perform(see("隐形引线"), "adjust", "spark"),
      perform(block("碎石飞溅", "stone"), "blast"),
      perform(flee("追踪你的气"), "adjust"),
      perform(burst("你的气息紊乱！"), "hush"),
      brace("双掌爆破", "bomb", {
        poses: ["spark", "twin"],
        ability: "一撮火药",
        callout: "双手同时贴上去引爆，可不是擦伤这么简单！",
      }),
      perform(block("突进肘击"), "elbow"),
      gone("烟尘中消失"),
      perform(strike("引爆后摇"), "adjust"),
      brace("全功率爆破", "bomb", {
        poses: ["twin", "blast"],
        ability: "解放",
        callout: "全力引爆——给我连卡册一起炸飞吧！",
      }),
    ],
    [0, 1, 2, 3, 4, 5],
  ],
  [
    "chrollo",
    "团长",
    "盗贼的极意",
    "我只是翻开了一页书。你刚才紧盯着的是『盗贼的极意』，还是我藏在背后的另一只手？",
    81,
    [
      see("隐去的书页", "book", {
        poses: ["open", "turn"],
        stolen: true,
        ability: "盗贼的极意",
        callout: "书页翻动了……你看见藏在字缝里的气了吗？",
      }),
      perform(block("袖中短刀", "knife"), "knife"),
      gone("瞬间移动", {
        stolen: true,
        ability: "盗贼的极意",
        callout: "瞬间移动——你还能跟上我的踪迹吗？",
      }),
      brace("密室游鱼", "fish", {
        poses: ["turn", "fish"],
        stolen: true,
        ability: "盗贼的极意",
        callout: "在密室之中，鱼群会吞噬掉一切……",
      }),
      perform(strike("合上书的空隙"), "close"),
      perform(weak("虚弱 · 书签松脱"), "turn"),
      see("走廊里的假人", "double", {
        poses: ["puppet", "open"],
        stolen: true,
        ability: "盗贼的极意",
        callout: "真品与赝品混在一起，分得清吗？",
      }),
      perform(burst("你的气息不稳！"), "open"),
      perform(block("书脊撞击", "book"), "spine"),
      perform(flee("追查你的气"), "puppet"),
      brace("一撮火药", "bomb", {
        poses: ["turn", "ignite"],
        stolen: true,
        ability: "盗贼的极意",
        callout: "借用一下那位炸弹魔的招式——『一撮火药』。",
      }),
      gone("潜入人群"),
      perform(strike("换手翻页 · 空隙"), "turn"),
      perform(see("书签的隐记"), "open", "turn"),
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
  // A completely missed 2-power strike hurts twice. Keep room for a
  // recovery even in the toughest bouts.
  limit: i < 3 || (i >= 5 && i < 7) ? 4 : 3,
  previousLimit: i < 3 ? 4 : i < 7 ? 3 : 2,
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

// Hidden two-phase Lighthouse Boss, unlocked after collecting all 166 regular cards.
// Phase 1 tests pure Emitter dodgeball. Phase 2 plays the 4 GM cards directly.
const serve = act("放出系 · 直球", "ten", "serve", { court: true, power: 1, poses: ["serve"] });
const spike = act("合体重扣", "ken", "fusion", {
  poses: ["spike", "serve"],
  court: true,
  power: 2,
  ability: "十四人之恶魔",
  callout: "合体吧——用全身的气挡下这一记重扣！",
});
const opening = act("回球空隙", "hatsu", "return", { court: true, poses: ["brace"] });
const gmEliminate = act("排除", "ken", "gmCard", {
  poses: ["card", "call"],
  court: true,
  power: 2,
  card: "-003",
  ability: "管理员卡",
  callout: "规则特权——这一记「排除」，接得住吗！",
});
const gmReset = act("你的气量归零！", "ren", "gmCard", {
  poses: ["call"],
  court: true,
  card: "-002",
  ability: "管理员卡 · 虚无",
  callout: "「虚无」发动！你的念气，先替你归零了！",
});
const gmControl = act("锁住你的气", "zetsu", "gmCard", {
  poses: ["card"],
  court: true,
  card: "-001",
  ability: "管理员卡 · 掌握",
  callout: "「掌握」发动——藏好气息，别被我定在原地了！",
});
const gmDebug = act("秩序", "ken", "gmCard", {
  poses: ["card", "focus"],
  court: true,
  power: 2,
  card: "-000",
  ability: "管理员卡",
  callout: "「秩序」发动！接下游戏管理员的全力吧！",
});
const finisher = act("最后一球 · 回击！", "hatsu", "return", {
  poses: ["focus"],
  court: true,
  ability: "灯塔决胜球",
  callout: "就是现在！把集齐 166 张卡的本事打回来！",
});
export const RAZOR_PHASES = [
  {
    id: "razor", face: "razor", name: "磊扎", place: "寿富拉比 · 灯塔球场",
    boss: true, wave: 1, title: "一阶段 · 放出系躲避球",
    line: "集齐了全部 166 张常规卡啊。先接住我的放出系发球，再见识管理员卡吧！",
    band: 2, bpm: 80, need: 6, limit: 3, read: 2800, combo: 960,
    threats: ["rob", "steal", "break"],
    moves: [serve, spike, opening],
    order: [0, 1, 2],
    finisher: null,
  },
  {
    id: "razor", face: "razor", name: "磊扎", place: "寿富拉比 · 灯塔球场",
    boss: true, wave: 2, title: "二阶段 · 游戏管理员卡",
    line: "好身手！既然你堂堂正正走到了这里，就用真正的管理员卡来检验你吧！",
    band: 2, bpm: 84, need: 8, limit: 3, read: 2700, combo: 900,
    threats: ["break", "rob", "steal"],
    moves: [gmEliminate, gmReset, gmControl, gmDebug],
    order: [0, 1, 2, 3],
    finisher,
  },
];
export const RAZOR = RAZOR_PHASES[0];
export const COURT_MOVES = [...RAZOR_PHASES[0].moves, ...RAZOR_PHASES[1].moves, finisher];
export const COURT = { id: "razor", theme: "隐藏挑战", name: "寿富拉比", lesson: "灯塔球场", short: "灯塔" };
