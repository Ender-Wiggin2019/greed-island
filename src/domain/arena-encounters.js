// Story-only meetings. Every choice ends the scene without starting a clock,
// touching inventory or constructing a battle. Keys are the arena roster IDs.
export const ARENA_SITE = "nen_arena";
export const BISKY_STORY = "story_bisky_trial";
export const BISKY_INTRO = {
  title: "比斯吉的试炼",
  subtitle: "玛莎多拉山路 · 一位迷路的少女",
  narration: "去玛莎多拉的路上，一位金发少女抱着膝盖坐在岩石旁，眼里泪汪汪的，模样楚楚可怜。「人家一个人走不出这片荒地……能带上我吗？」你打算怎么做？",
  choices: [
    ["greet", "礼貌打招呼", "你刚伸出手，她一把扣住你的手腕。「待人有礼是好事。可一放松，护着全身的气就散啦。」"],
    ["ambush", "偷偷攻击", "你的拳头还没递出去，就被她两根手指夹住了。她顺势把你拎了起来。「拳头一攥紧，肩上的气就全跑过去了。谁看不出来呀？」"],
    ["run", "扭头就跑", "你一口气跑过三道石柱，后领却被人轻轻提了起来。「腿脚倒快。可你一路漏着气，闭上眼睛都追得上。」"],
  ],
  ending: "「我是比斯吉。好端端一颗原石，哪能这么糟蹋！往后碰上真正的敌人可就没这么走运了。我来给你特训。」她在地图上画了个圈，约你有空再来。",
};

// Meeting a new rival always opens practice. Only opponents with a real Book!
// card battle can leave a second, voluntary invitation for the player's own deck.
export const ENCOUNTERS = [
  {
    id: "rookie", at: 10, name: "新手玩家", card: "1005", title: "拿反了的地图",
    text: "岔路口，一个新手把地图翻来覆去。看见你，他赶忙把卡册藏到身后，连声说自己一张好卡都没有。",
    options: [["替他把地图转正", "他红着脸认出了回城的路，问你下次能不能一起练习。"], ["给他指指路牌", "他抬头一看，路牌就在头顶。你们笑成一团，约好改天切磋。"]],
  },
  {
    id: "pickpocket", at: 12, name: "河滩扒手", card: "1006", title: "河滩上的第三只手",
    text: "河水映出一只悄悄伸向你卡袋的手。你停下脚步，身后的少年也一动不动。",
    options: [["指一指水里的倒影", "「连倒影也看？下次挑个没水的地方！」少年收回手，留下了战斗场的约定。"], ["悄悄换个口袋", "他摸出一把细沙，忍不住笑了。「真行。下次我可要光明正大地赢。」"]],
  },
  {
    id: "collector", at: 14, name: "傲慢集卡客", card: "1015", title: "河滩上的傲慢集卡客",
    text: "集卡客把一张罕见的奇兽卡在指间转了一圈。「想看清它，就先学会念视。」他把卡收回书里，等着你回话。",
    options: [["请教念视的用法", "「念视看清卡页，强夺拿走目标，同行还能带你脱身。」他把三步写在一张战书背面。"], ["记住他藏卡的那一页", "他合上书，笑着递来战书。「好眼力。等你有空，来试试能不能带走它。」"]],
  },
  {
    id: "forger", at: 16, name: "夜市赝品师", card: "1020", title: "夜市里的两张真品",
    text: "夜市摊主把两张一模一样的卡摆在灯下。「只收一张的钱。你挑哪张？」两张卡竟连折痕都一样。",
    options: [["看灯下的影子", "影子只有一道。摊主一弹指，另一张卡散成了气。「改天再来猜猜我的招式。」"], ["让他自己先挑", "他伸出手，指尖却穿过了卡片。「哎呀，露馅了。下回到战斗场再演给你看。」"]],
  },
  {
    id: "wanderer", at: 18, name: "巡游猎人", card: "1040", title: "草叶上的露珠",
    text: "草原上只有一排草尖没沾露水。远处的巡游猎人抬了抬帽檐，示意你继续走。",
    options: [["停步观察草尖", "晨光照出藏在草间的一根细线。猎人收回线，朝你点点头。"], ["从上风处绕过去", "你走出草丛时，他正好收起陷阱。「还以为至少能让你摔一跤呢。」"]],
  },
  {
    id: "bounty", at: 21, name: "赏金猎人", card: "1014", title: "不会消失的脚印",
    text: "你在集市转了三圈，同一双靴子始终跟在后面。赏金猎人摊开手，你的衣角正连着一缕气。",
    options: [["用凝检查衣角", "你找到了细小的记号。他撕下悬赏单当战书，约你下次正面较量。"], ["请他喝杯茶", "茶还没凉，他就承认这趟是来试探你的。临走前，他留下了战斗场的坐标。"]],
  },
  {
    id: "boss", at: 24, name: "猎卡团首领", card: "1021", title: "只收卡的路障",
    text: "猎卡团封住了山口，首领坐在路障上。「要过路，得先拿出点真本事。」",
    options: [["找出包围的缺口", "你从两块岩石之间钻了过去。首领笑着收队，邀你改日在战斗场见。"], ["指给他看另一条路", "首领低头看看地图，招呼手下撤掉路障。「下次换个地方比吧。」"]],
  },
  {
    id: "tsezguerra", at: 27, name: "绝兹绝拉", card: "1039", title: "石壁上的刻痕",
    text: "绝兹绝拉没有助跑，原地一跃，在高处的岩壁上留下新刻痕。「你刚才在看哪里？」",
    options: [["看他起跳的双脚", "「对，先看气往哪儿流。」猎人把高度记进小册子，邀你改日再练。"], ["看他落地的地方", "脚下连尘土都没扬起。他笑了笑。「落地的功夫也值得学。」"]],
  },
  {
    id: "hisoka", at: 30, name: "西索", card: "1007", title: "飞回来的扑克牌",
    text: "一张扑克牌从树梢飘下来，落地前忽然倒飞回去。西索靠着树干，指间夹着那张牌。「看清楚了么？」",
    options: [["用凝寻找那根线", "你看见一缕粉色的气缩回他的指尖。「不错。下次，可别只盯着线看。」"], ["盯住他另一只手", "一枚藏在掌心的硬币闪了一下。西索收起笑容，又笑得更开心了。「越来越有意思了。」"]],
  },
  {
    id: "chrollo", at: 50, viaAccompany: true, name: "团长", card: "1011", title: "名单上的假名",
    text: "同行名单里写着「库洛洛·鲁西鲁」。比斯吉瞥了眼你捡到的扑克牌。「借了别人的名字呀。想试试真正的旅团团长会怎么出招吗？」",
    options: [["请她重演翻书的动作", "比斯吉用气勾出一个捧书的身影。「把书拿在手里，空出来的那只手才最危险。」"], ["看看书页里藏了什么", "书页间的黑影合拢，化成额上印着十字的男人。「这是我照着情报做的念影，够你练一阵了。」"]],
  },
  {
    id: "bara", at: 37, name: "巴拉", card: "088", title: "碎石铺成的小路",
    text: "路中央的巨石裂成了两半。巴拉正甩着手腕，问你猜不猜得出他用了几拳。",
    options: [["数数石上的拳印", "你指向两道重叠的拳痕。巴拉咧嘴一笑。「下次也别漏掉第二拳。」"], ["绕到巨石背后", "背面还有一道裂纹。巴拉拍拍石头。「会看背后的人，才值得比试。」"]],
  },
  {
    id: "sub", at: 40, name: "萨布", card: "1027", title: "路口的两道影子",
    text: "萨布站在岔路口，一左一右两道影子都向你点头。「猜对了，我就告诉你同伴在哪里。」",
    options: [["留意地上的细线", "你越过那根念线，右边的人影立刻消失了。「下回见，我会把线藏得更好。」"], ["听脚下碎石的响声", "碎石响起的方向和影子相反。萨布从石后走出，在地图上指了个地方。"]],
  },
  {
    id: "genthru", at: 45, name: "炸弹魔", card: "1029", title: "握手之前",
    text: "眼镜男微笑着朝你伸出手，身后的两个人却同时后退。你想起比斯吉的叮嘱，留意到他掌心聚起的气。",
    options: [["隔着岩缝向他点头", "他放下手。岩缝旁忽然炸出一个小坑。「知道一撮火药的距离啊。」你记住了炸弹魔的动作。"], ["看清他护住的那只手", "「好眼力。」对方收起掌心的气。比斯吉在你身后低声说：「要防爆炸，他自己也得先护住手。」"]],
  },
];

/**
 * Antokiba bounty-board contracts.  These are adapters for the existing
 * `nen_arena` battle route, not new map landmarks or new story characters.
 * `magnet` is the information / nen duel against the known bounty hunter;
 * `clash` is the card-steal duel against the existing Bomber encounter.
 * The reward cards are existing rare Book! cards and are granted only on a
 * first clear by the battle settlement layer.
 */
export const ANTOKIBA_BOUNTY_BATTLE_SPECS = Object.freeze({
  magnet: Object.freeze({
    id: "antokiba_bounty_nen",
    siteId: "antokiba_trade",
    mode: "magnet",
    npcId: "bounty_hunter",
    encounterId: "bounty",
    title: "悬赏令 · 念战",
    opponentName: "赏金猎人",
    description: "用念视看清悬赏猎人的口袋，再以现有战斗咒语赢下正面念战。",
    recommendedSpellIds: Object.freeze(["1015", "1039"]),
    reward: Object.freeze({ cardId: "085", variant: "normal", label: "替身之铠", rank: "S" }),
  }),
  clash: Object.freeze({
    id: "antokiba_bounty_steal",
    siteId: "antokiba_trade",
    mode: "clash",
    npcId: "genthru",
    encounterId: "genthru",
    title: "悬赏令 · 夺卡战",
    opponentName: "炸弹魔",
    description: "用凶弹打乱防线，在既有夺卡战规则下夺走对手口袋中的稀有卡。",
    recommendedSpellIds: Object.freeze(["1029", "1021", "1034"]),
    reward: Object.freeze({ cardId: "094", variant: "normal", label: "盗贼之剑", rank: "S" }),
  }),
});

// The board is derived from permanent map progress. Old saves have the
// same offers as new arrivals. Only a formal win records a completed event.
export function pendingAntokibaBounty(book, npcId) {
  const spec = Object.values(ANTOKIBA_BOUNTY_BATTLE_SPECS).find((s) => s.npcId === npcId);
  if (!spec || !arenaOpen(book) || !book.islandMap.unlockedSites.includes(spec.siteId)) return null;
  return book.adventure?.visited?.includes(spec.id) ? null : spec;
}

export function meetingForStage(id) {
  return ENCOUNTERS.find((episode) => episode.id === id);
}
export const arenaOpen = (book) =>
  book.islandMap?.unlocked === true && book.islandMap.unlockedSites?.includes(ARENA_SITE) === true;
const npcIds = {
  collector: "arrogant_riverbank_collector",
  wanderer: "wandering_hunter",
  bounty: "bounty_hunter",
  boss: "gang_boss",
};
export const realNpc = (id) => {
  if (!meetingForStage(id) || id === "hisoka" || id === "chrollo") return null;
  return npcIds[id] || id;
};
export function hasMetStage(book, id) {
  const knownArena = Array.isArray(book?.nenArena?.profile?.known) ? book.nenArena.profile.known : [];
  if (knownArena.includes(id)) return true;
  const knownOpp = Array.isArray(book?.knownOpponents) ? book.knownOpponents : [];
  const metDuel = Array.isArray(book?.adventure?.met) ? book.adventure.met : [];
  const npcId = realNpc(id);
  return knownOpp.includes(id) || metDuel.includes(id) || (!!npcId && (knownOpp.includes(npcId) || metDuel.includes(npcId)));
}
export function normalizeInvitations(input) {
  const duels = [];
  for (const entry of Array.isArray(input) ? input : []) {
    const id = entry?.id;
    if (!realNpc(id) || duels.some((d) => d.id === id)) continue;
    duels.push({ id, mode: entry.mode === "clash" ? "clash" : "magnet", advantage: id === "sub" && !!entry.advantage });
  }
  return duels;
}
export function duelInvitations(book) {
  if (!arenaOpen(book)) return [];
  return normalizeInvitations(book.nenArena?.duels).map(({ id, advantage }) => ({
    npcId: realNpc(id), name: meetingForStage(id).name, tutorial: id === "collector", advantage,
  }));
}
/** @param {"clash"|"magnet"|null} [mode] */
export function rememberMeeting(book, id, mode = null, advantage = false) {
  if (!meetingForStage(id)) return;
  const state = book.nenArena ??= {};
  const profile = state.profile ??= {};
  profile.journey = true;
  profile.known = [...new Set([...(profile.known || []), id])];
  if (!mode || !realNpc(id)) return;
  const duels = normalizeInvitations(state.duels);
  const old = duels.find((entry) => entry.id === id);
  if (old) {
    if (advantage) Object.assign(old, { mode, advantage: true });
  } else duels.push({ id, mode, advantage });
  state.duels = duels;
}

/** Issues both existing Antokiba bounty-board invitations without inventing a
 * new persistence key.  The normal arena gate still decides when they appear
 * in `duelInvitations` and when `arena/accept` may start them. */
export function issueAntokibaBountyInvitations(book) {
  rememberMeeting(book, "bounty", ANTOKIBA_BOUNTY_BATTLE_SPECS.magnet.mode);
  rememberMeeting(book, "genthru", ANTOKIBA_BOUNTY_BATTLE_SPECS.clash.mode);
  return [
    { npcId: ANTOKIBA_BOUNTY_BATTLE_SPECS.magnet.npcId, mode: ANTOKIBA_BOUNTY_BATTLE_SPECS.magnet.mode },
    { npcId: ANTOKIBA_BOUNTY_BATTLE_SPECS.clash.npcId, mode: ANTOKIBA_BOUNTY_BATTLE_SPECS.clash.mode },
  ];
}
