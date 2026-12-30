/*
 * Mid-growth effect-line templates (cards 040-081).
 *
 * The first column is generated from formatCardEffectLine(id, level) by
 * replacing every Arabic-number token with '#'. The other columns use
 * $1, $2, ... in that same order, including fixed numbers and decimals.
 */
export default [
  [
    "破壳觉醒：使右侧相邻的 # 张卡牌主效果提升 +#%",
    "破殻覚醒：右隣のカード $1 枚のメイン効果を +$2% 強化",
    "After hatching, boost the primary effect of the $1 card(s) to the right by +$2%",
  ],
  [
    "破壳觉醒：岛屿旅途进度推进速度提升 +#%",
    "破殻覚醒：島の旅路の進行速度を +$1%",
    "After hatching, increase Journey progress speed by +$1%",
  ],
  [
    "破壳觉醒，开包、黄莺糖和温养获得的经验提升 +#%",
    "破殻覚醒：パック開封・ウグイスキャンディー・温めで得る経験値を +$1%",
    "After hatching, gain +$1% EXP from pack openings, Parrot Candy, and warming",
  ],
  [
    "破壳觉醒，额外开卡和产出双倍的触发机会 ×#，各自最多触发一次",
    "破殻覚醒：追加カードと収益倍増の発動確率 ×$1。各効果は一度まで",
    "After hatching, extra-card and double-yield chance ×$1. Each effect can trigger once",
  ],
  [
    "破壳觉醒：每次开包有 +#% 概率额外多开出 # 张卡牌",
    "破殻覚醒：パックごとに +$1% でカードを $2 枚追加",
    "After hatching, each pack has a +$1% chance to add $2 card(s)",
  ],
  [
    "破壳觉醒，商店买包享 # 折，全队产金 +#%",
    "孵化後、ショップのパック価格が定価の $1 割になり、全体のコイン生産量 +$2%",
    "After hatching, shop packs cost $1 tenths of their normal price. Team coin yield +$2%.",
  ],
  [
    "每 # 分钟产出 # 金币，亲手擦拭金星可获得 +#% 擦拭额外金币",
    "+$1 コインを $2 分ごとに生成。金星を磨くと磨き分にさらに +$3%",
    "Generate $1 Coins every $2 min. Polishing the Gold Star adds +$3% extra Coins to the polish payout",
  ],
  [
    "全队提速 +#%。离线时按份储存的容量翻倍",
    "チーム全体の速度 +$1%。オフライン中はストック式の貯蔵量が倍になる",
    "Team speed +$1%. Charge storage doubles while offline.",
  ],
  [
    "使右侧 # 张卡牌的主效果提升 +#%",
    "右側の $1 枚のカードのメイン効果を +$2% 強化",
    "Boost the primary effect of the $1 card(s) to the right by +$2%",
  ],
  [
    "全队产金 +#%",
    "全体のコイン生産量 +$1%",
    "Team coin yield +$1%.",
  ],
  [
    "开包时，未收录卡的抽取权重 ×#",
    "パック開封時、未収録カードの抽選重み ×$1",
    "When opening a pack, uncollected card draw weight ×$1",
  ],
  [
    "每 # 分钟可使 # 张定时卡牌立刻跳过冷却",
    "毎 $1 分ごとに $2 枚のタイマーカードのクールダウンを即時スキップ",
    "Every $1 min, instantly skip cooldown for $2 timed card(s)",
  ],
  [
    "每 # 分钟可使 # 张定时卡牌立刻跳过冷却，并推进其他定时卡牌进度 +#%",
    "毎 $1 分、$2 枚のタイマーカードのクールダウンを即時スキップし、他のタイマーカードを +$3% 進行",
    "Every $1 min, instantly skip cooldown for $2 timed card(s) and advance other timed cards by +$3%",
  ],
  [
    "抽到立得 # 金币；商店每实付 # 金币额外产出 # 金币",
    "引いたら $1 コイン。ショップで実払 $2 コインごとに追加で $3 コイン",
    "Gain $1 Coins on a pull. Gain $3 extra Coins per $2 paid Coins in the Shop",
  ],
  [
    "每实付 # 金币按出战生物数回馈金币（最低 #，单次上限 # 金币；抽卡权重不变）",
    "実払 $1 コインごとに編成中の生物数で還元（最低 $2、各回の上限は $3 コイン。抽選重みは不変）",
    "Per $1 paid Coins, return Coins based on active Creatures (minimum $2, max $3 per payout. Draw weights unchanged)",
  ],
  [
    "普通卡副词条判定机会 ×#；攒满 # 鳞粉下一包必出副词条",
    "通常カードのサブ効果判定チャンス ×$1。鱗粉 $2 枚で次のパックにサブ効果を保証",
    "Regular-card sub-affix chance ×$1; $2 scales guarantee a sub-affix on the next pack",
  ],
  [
    "普通卡副词条判定机会 ×#；每 # 鳞粉保底必定出 S 级以上副词条",
    "通常カードのサブ効果判定チャンス ×$1。鱗粉 $2 枚ごとに最低保証で S 以上のサブ効果",
    "Regular-card sub-affix chance ×$1. Every $2 scales guarantees an S-or-higher sub-affix",
  ],
  [
    "可投币积攒怨气。对决首次偷牌成功时消耗 # 层，偷牌数量翻倍并额外获得 # 金币，剩余怨气保留",
    "コインを投入して恨みを蓄積。対決で初めて盗みに成功すると $1 層を消費し、盗みを倍増してさらに $2 コイン。残りの恨みは保持",
    "Invest Coins to build Grudge. On the first successful Duel steal, spend $1 Grudge layers, double the steal, gain $2 extra Coins, and keep the rest",
  ],
  [
    "出战时记录工作台收获和冒险中最高的一笔金币，退税和返奖除外。显影领取 #%，用后清空，冷却 # 分钟",
    "編成中はワークベンチと冒険の最高収益を記録（還付・返賞を除く）。現像で $1% を受け取ると消去、クールダウン $2 分",
    "While equipped, record the highest Workbench or Adventure payout, excluding rebates and return bonuses. Develop $1% to claim it, then clear it. Cooldown $2 min",
  ],
  [
    "使 Book! 书页容量额外增加 # 页，并在对决中保护钱包免受盗窃",
    "Book! のページ容量を +$1 ページ。対決中はウォレットを盗みから守る",
    "Book! capacity +$1 page(s). Protects your wallet from Duel theft",
  ],
  [
    "使右侧相邻的卡牌有 #% 概率再次触发一次效果",
    "右隣のカードに $1% で効果をもう一度発動",
    "The card to the right has a $1% chance to trigger its effect again",
  ],
  [
    "积攒学时开课；上课期间买包享受 # 折，且奇遇奖励提升 +#%",
    "学習時間を貯めて開講。授業中はショップのパック価格が $1 割引、イベント報酬 +$2%",
    "Build class time to start lessons. During class, shop packs cost $1 tenths of list price and Event rewards gain +$2%",
  ],
  [
    "每 # 分钟三选一，找回未收录的 B～H 级常规卡、拿咒语或 # 金币。缺卡收齐后改领金币",
    "毎 $1 分、未収録の B～H ランク通常カード、呪文、または $2 コインから三択。全収録後はコインを受取",
    "Every $1 min, choose a missing B–H regular card, a Spell, or $2 Coins. After the set is complete, receive Coins instead",
  ],
  [
    "每 # 分钟可花 # 金币体检。#% 获得药水，否则获 # 金币并推进 # 点旅途",
    "毎 $1 分、$2 コインで健康診断。$3% でポーション、それ以外は $4 コインと旅路 +$5",
    "Every $1 min, spend $2 Coins for a checkup. $3% grants a potion. Otherwise gain $4 Coins and advance Journey by $5",
  ],
  [
    "占用 # 页，使右侧相邻的 # 张卡牌时间加速 +#%",
    "+$1 ページを使用し、右隣の $2 枚のカードの時間を +$3% 加速",
    "Uses $1 page(s) and speeds the $2 card(s) to the right by +$3%",
  ],
  [
    "每 # 分钟三选一。提速 #% 持续 # 分钟、立即加 # 点经验或立即推进 # 点旅途",
    "毎 $1 分に三択。+$2% 速度を $3 分、即時経験値 +$4、または旅路 +$5",
    "Every $1 min, choose: +$2% speed for $3 min, +$4 EXP now, or +$5 Journey progress",
  ],
  [
    "消耗品（共 # 粒）：下一包使指定心愿卡（非 SS）出现权重乘以 ×#",
    "消耗品（$1 粒）：次のパックで指定のウィッシュカード（SS 以外）の抽選重み ×$2",
    "Consumable ($1 dose(s)). Next pack gives the chosen Wish card (not SS) draw weight ×$2",
  ],
  [
    "消耗品（共 # 粒）：出战短计时卡刷新一轮",
    "消耗品（$1 粒）：出撃中の短時間タイマーを一巡進める",
    "Consumable ($1 dose(s)). Advance active short timers by one cycle",
  ],
  [
    "消耗品（共 # 粒）：出战短计时卡刷新一轮，出战长蓄力和已开始孵化的奇蛋另推进 #%",
    "消耗品（$1 粒）：出撃中の短時間タイマーを一巡進め、長時間チャージと開始済みの奇卵をさらに +$2% 進行",
    "Consumable ($1 dose(s)). Advance active short timers by one cycle and advance active long charges and started Eggs by +$2%",
  ],
  [
    "消耗品（每瓶 # 剂，本存档累计上限 # 张）：为目标卡牌写入原生扩容副词条（赋予扩容 A），空瓶可在回收屋修复",
    "消耗品（各瓶 $1 回分、セーブごとの上限 $2 枚）：対象カードに標準の拡張サブ効果を書き込む（拡張 A を付与）。空容器はリサイクルルームで修復",
    "Consumable (each bottle has $1 charge(s), save limit $2 card(s)). Write the native Expand sub-affix to a target card (grant Expand A). Empty bottles can be repaired at the Recycling Room",
  ],
  [
    "消耗品（每瓶 # 剂，本存档累计上限 # 张）：为目标卡牌写入原生扩容副词条（赋予扩容 A，可将 A 升至 S），空瓶可在回收屋修复",
    "消耗品（各瓶 $1 回分、セーブごとの上限 $2 枚）：対象カードに標準の拡張サブ効果を書き込む（拡張 A を付与し、A を S に強化可）。空容器はリサイクルルームで修復",
    "Consumable (each bottle has $1 charge(s), save limit $2 card(s)). Write the native Expand sub-affix to a target card (grant Expand A; A can be raised to S). Empty bottles can be repaired at the Recycling Room",
  ],
  [
    "消耗品（每瓶 # 剂，本存档累计上限 # 张）：为目标卡牌写入原生扩容副词条（直接赋予扩容 S），空瓶可在回收屋修复",
    "消耗品（各瓶 $1 回分、セーブごとの上限 $2 枚）：対象カードに標準の拡張サブ効果を書き込む（拡張 S を直接付与）。空容器はリサイクルルームで修復",
    "Consumable (each bottle has $1 charge(s), save limit $2 card(s)). Write the native Expand sub-affix to a target card (grant Expand S directly). Empty bottles can be repaired at the Recycling Room",
  ],
  [
    "消耗品（每瓶 # 剂，本存档累计上限 # 张）：为目标卡牌写入原生扩容副词条（直接赋予扩容 S，可将 S 升至 SS），空瓶可在回收屋修复",
    "消耗品（各瓶 $1 回分、セーブごとの上限 $2 枚）：対象カードに標準の拡張サブ効果を書き込む（拡張 S を直接付与し、S を SS に強化可）。空容器はリサイクルルームで修復",
    "Consumable (each bottle has $1 charge(s), save limit $2 card(s)). Write the native Expand sub-affix to a target card (grant Expand S directly; S can be raised to SS). Empty bottles can be repaired at the Recycling Room",
  ],
  [
    "消耗品（共 # 粒）：令 # 张卡牌在 # 小时内临时等级 +#",
    "消耗品（$1 粒）：$2 枚のカードを $3 時間、仮レベル +$4",
    "Consumable ($1 dose(s)). Temporarily raise $2 card(s) by +$4 level(s) for $3 hours",
  ],
  [
    "消耗品（共 # 粒）：# 分钟内，口袋、鱼塘等收获必定双倍，温养和寄信经验也翻倍",
    "消耗品（$1 粒）：$2 分間、ポケットや不思議ヶ池などの収穫を必ず倍増し、温めと郵送 XP も倍増",
    "Consumable ($1 dose(s)). For $2 min, pouch and Mystery Pond harvests always double. Warming and mail EXP also double",
  ],
  [
    "每 # 分钟产出 # 金币，每连领 # 次增产 #%，撤下清零",
    "$1 分ごとに $2 コイン。連続受取 $3 回ごとに生産量 +$4%。編成から外すとリセット",
    "Earn $2 Coins every $1 min. Each $3 consecutive collection adds $4% to future yields. Removing the card resets the bonus.",
  ],
  [
    "消耗品（共 # 瓶）：下场对决无视防壁且首偷多抢 # 张卡牌",
    "消耗品（$1 本）：次の対決で防壁を無視し、初回の盗みでカードを追加で $2 枚奪う",
    "Consumable ($1 bottle(s)). Next Duel ignores Shields and the first steal takes $2 extra card(s)",
  ],
  [
    "消耗品（共 # 瓶）：下场对决无视防壁且首偷多抢 # 张，获胜额外获得 # 金币",
    "消耗品（$1 本）：次の対決で防壁を無視し、初回の盗みで追加 $2 枚、勝利時さらに $3 コイン",
    "Consumable ($1 bottle(s)). Next Duel ignores Shields, first steal takes $2 extra card(s), and victory grants $3 extra Coins",
  ],
  [
    "消耗品（# 瓶）：下 # 包必多开 # 张，空瓶可在回收屋修复",
    "消耗品（$1 本）：次の $2 パック必ず追加で $3 枚。空瓶はリサイクルルームで修復",
    "Consumable ($1 bottle(s)). The next $2 pack(s) always add $3 card(s). Empty bottles can be repaired at the Recycling Room",
  ],
  [
    "消耗品（# 瓶）：下 # 包必多开（#% 赠 # 包），空瓶可在回收屋修复",
    "消耗品（$1 本）：次の $2 パック必ず追加（$3% で $4 パック贈呈）。空瓶はリサイクルルームで修復",
    "Consumable ($1 bottle(s)). The next $2 pack(s) always add cards. At $3%, receive $4 bonus pack(s). Empty bottles can be repaired at the Recycling Room",
  ],
  [
    "每 # 分钟为 # 张卡牌重洗副词条（失手率 #%）",
    "毎 $1 分、$2 枚のカードのサブ効果を再抽選（失敗率 $3%）",
    "Every $1 min, reroll sub-affixes for $2 card(s) (failure rate $3%)",
  ],
  [
    "每 # 分钟为 # 张卡牌重洗副词条，#% 失手率必定成功",
    "毎 $1 分、$2 枚のカードのサブ効果を再抽選。失敗率 $3% なら必ず成功",
    "Every $1 min, reroll sub-affixes for $2 card(s). At a $3% failure rate, it always succeeds",
  ],
  [
    "大凶转得 # 金币，普通负面奇遇的基础横财至少为此数。特殊故事按剧情结算",
    "大凶で $1 コイン。通常の悪いイベントの基礎横財は少なくともこの額。特殊ストーリーは展開に応じて精算",
    "Great Curse grants $1 Coins. Ordinary negative Encounters pay at least this base windfall. Special stories settle by their plot",
  ],
  [
    "左侧每有 # 张出战卡，右邻主效果 +#%",
    "左側の出撃カード $1 枚ごとに、右隣の主効果 +$2%",
    "For every $1 active card on the left, the card immediately to the right gains +$2% to its main effect.",
  ],
  [
    "岛屿事件升级为高回报变色奇遇，变色奇遇奖励按 ×# 倍率结算",
    "島のイベントを高報酬の変色奇遇へ強化し、変色奇遇報酬を ×$1 で精算",
    "Upgrades Island Events into high-yield Prism Shift Encounters. Rewards settle at ×$1",
  ],
  [
    "旅途前挪换位置收获 # 金币（原位 # 金币）；满印记换指定包券",
    "旅路の出発前に位置を移して $1 コインを獲得（その場なら $2 コイン）。印章を満たすと指定ポケットパック券に交換",
    "Move before a Journey to gain $1 Coins ($2 Coins without moving). Full stamps trade for a Specified Pack Voucher",
  ],
  [
    "异画判定机会 ×#。付费开包出异画时赠 # 张稀有包券",
    "フルアート判定チャンス ×$1。有料パックでフルアートが出るとレアパック券を $2 枚",
    "Full Art chance ×$1. A paid pack with Full Art grants $2 Rare Pack Voucher(s)",
  ],
  [
    "每 # 分钟产出 # 金币，每空 # 页增产 #%，独自出战可存 # 份",
    "$1 分ごとに $2 コイン。空き $3 ページにつき生産量 +$4%。単独出撃なら $5 回分まで保存可能",
    "Earn $2 Coins every $1 min, plus $4% for every $3 empty page. Stores $5 charges when deployed alone.",
  ],
  [
    "将左邻已装备的副词条分享给右邻。数值效果发挥 #%，扩容按原阶生效",
    "左隣の装備済みサブ効果を右隣へ共有。数値効果は $1% で発揮し、拡張は元のランク",
    "Share the equipped sub-affix from the left neighbor with the right neighbor. Numeric effects work at $1%; Expand keeps its original rank",
  ],
  [
    "全天候不占书页，使右侧 # 张卡牌不占书页且主效果提升 +#%",
    "常時ページを使わず、右側 $1 枚のカードをページなしにしてメイン効果を +$2% 強化",
    "Uses no pages at all. The $1 card(s) to the right use no pages and gain +$2% primary effect",
  ],
  [
    "右侧宝石主效果 ×#，同类增幅相加。图鉴每收录 # 种，全队产金 +#%",
    "右側の宝石の主効果 ×$1。同系統の強化は加算。図鑑登録 $2 種ごとに全体のコイン生産量 +$3%",
    "Gems to the right gain ×$1 to their main effect. Bonuses of the same kind add together. Every $2 distinct cards recorded increases team coin yield by $3%.",
  ],
];
