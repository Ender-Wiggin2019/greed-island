/* Book! edition announcements (newest first). Read state is kept per edition
 * under ANNOUNCEMENTS_SEEN_KEY. */
export const ANNOUNCEMENTS_SEEN_KEY = "gi:v2:announcements:seen";

export function announcementsForPlayer(items, createdAt) {
  const joinedAt = typeof createdAt === "string" ? Date.parse(createdAt) : createdAt;
  if (!Number.isFinite(joinedAt) || joinedAt <= 0) return items;
  // A date-only announcement is available from the start of that Beijing day.
  return items.filter(({ date }) => Date.parse(`${date}T00:00:00+08:00`) > joinedAt);
}

export const ANNOUNCEMENTS = [
  {
    id: "2026-12-18-arena-encounters",
    date: "2026-12-18",
    title: "旅途先见面，有空再对战",
    tag: "A 测",
    lead: "路上遇到对手，聊几句就能继续出发。什么时候开战，由你决定。",
    points: [
      {
        title: "比斯吉的试炼",
        text: "在商店的旅途条上遇见比斯吉后，地图会新增「岩石荒地战斗场」。已经走过这段路的玩家也会补上这次相遇。",
      },
      {
        title: "放心练，随时回来",
        text: "比斯吉的三课和普通自由对练中，标有 ∞ 的咒语可反复使用，不扣库存。练习道具用后归还。失败没有惩罚，每课首胜有奖励。",
      },
      {
        title: "看攻防，省念气",
        text: "1 攻用「缠」，2 攻用「坚」。重击只用缠也能挡一半。每招之间会回气，圣骑士的首饰和秘密斗篷也能帮上忙。",
      },
      {
        title: "收下战书，改日赴约",
        text: "旅途中结识的新对手会加入自由对练。正式战书留在地图上，赴约才用自己的咒语卡。战胜强敌还能获得专属印记。",
      },
    ],
    closing: "欢迎来战斗场试试！也可以先去拆包，比斯吉会等你。",
  },
  {
    id: "2026-12-17-nen-rhythm",
    date: "2026-12-17",
    title: "新增对战玩法「节奏迎战」",
    tag: "A 测",
    lead: "对决时，试试新的「节奏迎战」！你也可以继续选择熟悉的「亮牌迎战」。",
    points: [
      {
        title: "跟着比斯吉逐课学习",
        text: "从地图进入「念力修行」，跟比斯吉学会缠、绝、练、发。看清对手的动作，跟着节拍接招。",
      },
      {
        title: "一段交锋，一张咒语",
        text: "击溃对手就能出牌进攻，失守时可以出牌防守或硬接。修行用借来的牌，旅途实战会消耗自己的咒语。",
      },
      {
        title: "安多奇拔的三人连擂",
        text: "挑战擂台，收集暗域卡，试试能否无伤过关。错过的邀请会留在修行地图，随时可以回来。",
      },
    ],
    closing: "欢迎来体验新对战！哪一招最难接？可以通过「帮助与联系」告诉我。",
  },
  {
    id: "2026-12-09-v4-adventure",
    date: "2026-12-09",
    title: "玩法大更新：Book! 工作台、卡包阶梯与咒语旅途",
    tag: "A 测",
    lead: "玩法全面重整：秘宝照料、卡牌成长与岛屿冒险各走一条清晰的路。",
    points: [
      {
        title: "Book! 秘宝工作台",
        text: "把秘宝、奇兽与神迹卡放进 Book!，它们会在商店工作台亮起专属小机关：收金币、孵奇蛋、摇金果、掷风险骰子……位置编排还会触发左向右的协同加成。",
      },
      {
        title: "卡包阶梯",
        text: "柜台按稀有度解锁多款卡包。黄铜锁里是下一款，点开能看解锁进度；解锁时立赠 1 包。",
      },
      {
        title: "卡牌成长与副词条",
        text: "放在 Book! 里的卡会积累经验升级，奇兽蛋会破壳觉醒。副词条精简为 7 种 A/S/SS 稀有副词条，旧档词条已无损转换。",
      },
      {
        title: "咒语与旅途",
        text: "咒语卡可以施放了：开战咒语会遇到其他玩家，同行与漂流会遇到奇遇。用掉的咒语不影响收录。",
      },
      {
        title: "新的店内音乐",
        text: "商店换上了新的背景音乐。翻开 Book! 时它会变得柔和一些，在设置里可以单独关掉音乐。",
      },
    ],
    closing: "改动很大，如果遇到问题，欢迎在帮助页联系我们。",
  },
  {
    id: "2026-12-08-v2-memory-card",
    date: "2026-12-08",
    title: "版本更新：记忆卡升级与主屏幕支持",
    tag: "A 测",
    lead: "欢迎来到 Book! 版。这次更新专注于让你的收藏更安全、打开更快。",
    points: [
      {
        title: "支持保存到主屏幕",
        text: "可以把 Book! 版添加到手机主屏幕，像应用一样全屏打开。卡图会缓存在本机，再次进入更快，网络不稳时也能继续浏览。",
      },
      {
        title: "更好的存档体验",
        text: "记忆卡区块：区块 0 在拆包后自动存档，区块 1–3 可手动存档、读档；存档与写出的记忆卡文件都经过加密封印。浏览器读取存档失败时会先暂停，不会用空白存档覆盖旧进度。",
      },
      {
        title: "第一版进度可以带来补给",
        text: "第一版与 Book! 版的存档各自独立，第一版保持原样、可以继续游玩；按第一版的收集进度，可以在 Book! 版领取一次加入补给。",
      },
      {
        title: "建议每日存档一次",
        text: "在「游戏设置 · 记忆卡」写出记忆卡文件并妥善保存，避免意外的数据丢失。",
      },
    ],
    closing: "目前属于 A 测，预计这一周会有一次大更新，丰富游戏玩法，敬请期待。",
  },
];
