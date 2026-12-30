import { registerDict } from "./index.js";

/* Slice 3 trilingual dictionary:
 *  - src/domain/widgets-engine.ts
 *  - src/widgets/widget-presentation.ts
 *  - src/utils/island-collections.js
 *  - src/utils/story-collections.js
 *  - src/utils/story-themes.js
 *  - src/announcements.js
 *  - src/game.js
 *  - src/storage/{errors,memory-code,save-archive,local-game-api,game-api}.js
 *  - shared/storage/{activation-codes,crypto-seal,memory-slots,pack-checkout}.js
 */
registerDict({
  // =========================================================================
  // 1. src/domain/widgets-engine.ts — Master Egg Hazy Omens
  // =========================================================================
  "蛋壳微微发烫": { ja: "殻がほのかに熱い", en: "The shell feels faintly warm" },
  "内里传出律动节拍": { ja: "内側から力強い鼓動が響く", en: "A steady rhythmic pulse beats inside" },
  "金芒裂纹跃跃欲试": { ja: "金色のひびが今にも弾けそう", en: "Golden cracks shimmer, ready to burst" },
  "壳面浮起淡彩纹": { ja: "殻の表面に淡い彩りが浮かぶ", en: "Soft pastel patterns surface on the shell" },
  "隐约映出虹色光晕": { ja: "ほのかな虹色の光輪が揺らめく", en: "A faint iridescent halo shimmers within" },
  "星辉纹路遍布蛋壳": { ja: "星屑の紋様が殻一面に広がる", en: "Starlit tracery spreads across the shell" },
  "蛋身沉稳如玉石": { ja: "玉石のようにどっしりとした重み", en: "Heavy and poised like carved jade" },
  "隐隐传来低沉回响": { ja: "奥底から重厚な響きが伝わる", en: "A deep, resonant hum echoes within" },
  "王冠裂纹正在舒展": { ja: "王冠型のひびが静かに広がる", en: "Crown-shaped fissures slowly unfurl" },
  "轻贴耳畔似有清音": { ja: "耳を当てると澄んだ音色がする", en: "Press an ear close—a clear note rings" },
  "壳内共鸣愈发清晰": { ja: "殻の中の共鳴がいっそう澄み渡る", en: "The resonance inside grows crystal clear" },
  "弦音震颤欲破壳出": { ja: "震える弦音が殻を破りそうだ", en: "Trembling chords strain to break free" },
  "壳表沾着微凉云气": { ja: "殻の表面にひんやりとした雲気", en: "Cool wisps of cloud cling to the shell" },
  "蛋身轻盈微微悬浮": { ja: "殻が軽やかにふわりと浮かぶ", en: "The egg hovers lightly above your palm" },
  "疾风星芒撕开裂缝": { ja: "疾風の星光がひびを切り裂く", en: "Starlight gales tear open bright cracks" },
  "淡墨纹路悄然蔓延": { ja: "淡い墨の模様が静かに滲む", en: "Pale ink lines quietly spread across it" },
  "纸页沙沙声自内出": { ja: "中からページをめくる衣擦れの音", en: "Soft rustling of pages stirs inside" },
  "金墨满壳即将破茧": { ja: "金墨が殻を満たし羽化が近い", en: "Golden ink brims—ready to break forth" },
  "壳内似有清脆骰声": { ja: "中から軽やかなダイスの転がる音", en: "A crisp rattle of dice sounds inside" },
  "好运微光时明时灭": { ja: "幸運の微光が明滅している", en: "A lucky glint flickers on and off" },
  "金红星纹骤然亮起": { ja: "金と紅の星紋がまばゆく灯る", en: "Crimson-gold star marks flare brightly" },
  "蛋影随光线变幻": { ja: "光の加減で殻の影が移ろう", en: "Its silhouette shifts with every beam of light" },
  "隐约传来幕启掌声": { ja: "遠くから開演の拍手が聞こえる", en: "Distant opening-night applause drifts out" },
  "聚光裂隙已然绽开": { ja: "スポットライトの裂け目が開く", en: "Spotlight fissures split wide open" },
  "蛋壳镀上一层暖金": { ja: "殻が温かな金色に輝いている", en: "A warm golden sheen coats the shell" },
  "内里传出算珠轻响": { ja: "内側から算盤を弾く軽やかな音", en: "The crisp click of abacus beads echoes inside" },
  "满壳金辉准备现世": { ja: "満ちた金輝が今にも世へ放たれる", en: "Brimming golden luster prepares to emerge" },
  "石心泛起温润脉动": { ja: "石の芯から温かな脈動が伝わる", en: "A gentle warmth pulses from the stone's core" },
  "星尘在石纹间流转": { ja: "星屑が石目のあいだを巡る", en: "Stardust flows through the stone's veins" },
  "秘宝气息已近满溢": { ja: "秘宝の気配が今にも満ちあふれる", en: "The aura of a rare treasure nearly overflows" },
  "壳内微微发热": { ja: "殻の内側がほのかに温かい", en: "Warmth stirs gently inside the shell" },
  "蛋身轻轻颤动": { ja: "殻がかすかに震えている", en: "The egg quivers softly" },
  "裂纹浮现星芒": { ja: "ひび割れから星の光が覗く", en: "Starlight glints through fine cracks" },
  "壳内温热": { ja: "殻の内側が温かい", en: "Warm inside the shell" },
  "大师祝福": { ja: "マスターの祝福", en: "Master's Blessing" },

  // =========================================================================
  // 2. src/domain/widgets-engine.ts — Master Egg Awakened Buffs
  // =========================================================================
  "极限体魄 · 冷却 -20%": { ja: "極限の肉体 · CD -20%", en: "Peak Physique · Cooldown -20%" },
  "破壳觉醒：全书出战卡冷却时间缩短 20%": {
    ja: "孵化覚醒：Book! 編成カードのクールダウン時間 -20%",
    en: "Hatched Awakening: Reduces cooldown of all active Book! cards by 20%",
  },
  "灵感之眼 · 异画 +25%": { ja: "閃きの瞳 · フルアート +25%", en: "Muse's Eye · Full Art +25%" },
  "破壳觉醒：全幅异画卡的主效果加成升至 +25%": {
    ja: "孵化覚醒：フルアートカードのメイン効果ボーナスが +25% に上昇",
    en: "Hatched Awakening: Raises Full Art cards' primary effect bonus to +25%",
  },
  "议会特权 · 容量 +2 页": { ja: "議会特権 · 容量 +2 ページ", en: "Council Privilege · +2 Pages" },
  "破壳觉醒：Book! 容量额外增加 2 页": {
    ja: "孵化覚醒：Book! のページ容量が追加で +2 ページ",
    en: "Hatched Awakening: Increases Book! capacity by +2 pages",
  },
  "共鸣乐章 · 右邻 +25%": { ja: "共鳴楽章 · 右隣 +25%", en: "Resonant Aria · Right Neighbor +25%" },
  "破壳觉醒：右侧紧邻 1 张卡的数值效果提升 25%": {
    ja: "孵化覚醒：右隣 1 枚のカードの数値効果が +25% 上昇",
    en: "Hatched Awakening: Boosts the numerical effect of the card directly to the right by 25%",
  },
  "黄金航线 · 旅途 +40%": { ja: "黄金航路 · 旅路 +40%", en: "Golden Airway · Journey +40%" },
  "破壳觉醒：岛屿旅途进度推进速度提升 40%": {
    ja: "孵化覚醒：島の旅路ゲージの進行速度 +40%",
    en: "Hatched Awakening: Increases Island Journey progress speed by 40%",
  },
  "畅销连载 · 成长 +50%": { ja: "大ヒット連載 · 成長 +50%", en: "Bestseller · Growth +50%" },
  "破壳觉醒：全书成长与孵蛋效率提升 50%": {
    ja: "孵化覚醒：Book! 全体の成長・孵化効率 +50%",
    en: "Hatched Awakening: Increases Book!-wide growth and egg hatching efficiency by 50%",
  },
  "天命豪赌 · 概率 ×1.5": { ja: "天命の勝負 · 確率 ×1.5", en: "Fated Wager · Proc Rate ×1.5" },
  "破壳觉醒：全书概率类效果（吉兆、多开、返券）触发率 ×1.5": {
    ja: "孵化覚醒：Book! 全体の確率系効果（吉兆・追加ドロー・券還元）の発動率 ×1.5",
    en: "Hatched Awakening: Multiplies all Book! probability effects (Double Proc, Extra Draw, Voucher Returns) by ×1.5",
  },
  "千面奇才 · 多开 +20%": { ja: "千の仮面 · 追加ドロー +20%", en: "Thousand Faces · Extra Draw +20%" },
  "破壳觉醒：拆包时额外多开 1 张卡的几率 +20%": {
    ja: "孵化覚醒：パック開封時に追加で 1 枚多く引ける確率 +20%",
    en: "Hatched Awakening: +20% chance to draw 1 extra card when opening packs",
  },
  "商业帝国 · 9折 / 金+15%": { ja: "商業帝国 · 10%OFF / コイン+15%", en: "Trade Empire · 10% Off / Coins +15%" },
  "破壳觉醒：商店买包常驻 9 折，全书产金 +15%": {
    ja: "孵化覚醒：ショップのパック購入が常時 10%OFF、Book! 全体のコイン収益 +15%",
    en: "Hatched Awakening: Permanent 10% shop discount on packs and +15% Book! Coin income",
  },

  // =========================================================================
  // 3. src/domain/widgets-engine.ts — Widget Manifests (Titles, Actions, Effects)
  // =========================================================================
  "运动员之蛋": { ja: "スポーツ選手の卵", en: "Athlete's Egg" },
  "大师蛋·体": { ja: "卵·体", en: "Egg · Sport" },
  "温养": { ja: "温める", en: "Warm" },
  "温养推进孵化，破壳觉醒未知祝福": {
    ja: "手で温めて孵化を進め、殻を破ると未知の祝福が覚醒する",
    en: "Warm to advance incubation; hatches into a hidden Master's Blessing",
  },
  "艺术家之蛋": { ja: "アーティストの卵", en: "Artist's Egg" },
  "大师蛋·艺": { ja: "卵·芸", en: "Egg · Art" },
  "政治家之蛋": { ja: "政治家の卵", en: "Politician's Egg" },
  "大师蛋·政": { ja: "卵·政", en: "Egg · Civic" },
  "音乐家之蛋": { ja: "ミュージシャンの卵", en: "Musician's Egg" },
  "大师蛋·乐": { ja: "卵·楽", en: "Egg · Music" },
  "飞行员之蛋": { ja: "パイロットの卵", en: "Pilot's Egg" },
  "大师蛋·航": { ja: "卵·航", en: "Egg · Flight" },
  "作家之蛋": { ja: "作家の卵", en: "Novelist's Egg" },
  "大师蛋·文": { ja: "卵·文", en: "Egg · Lit" },
  "赌徒之蛋": { ja: "ギャンブラーの卵", en: "Gambler's Egg" },
  "大师蛋·运": { ja: "卵·運", en: "Egg · Luck" },
  "演员之蛋": { ja: "俳優の卵", en: "Actor's Egg" },
  "大师蛋·演": { ja: "卵·演", en: "Egg · Stage" },
  "社长之蛋": { ja: "社長の卵", en: "CEO's Egg" },
  "大师蛋·商": { ja: "卵·商", en: "Egg · Trade" },
  "怀孕之石": { ja: "身重の石", en: "Pregnancy Stones" },
  "诞下": { ja: "誕生", en: "Deliver" },
  "每 6 小时诞下一张 A/S 级稀有卡": {
    ja: "6時間ごとに A / S ランクのレア指定カードを 1 枚生み出す",
    en: "Yields one A or S rank Specified card every 6 hours",
  },
  "每 6 小时孕育 1 张 A/S 级指定卡牌（满级必定产出 S 级）": {
    ja: "6時間ごとに A / S ランクの指定カードを 1 枚孕育（最大レベルは S 確定）",
    en: "Gestates one A or S rank Specified card every 6 hours (guaranteed S at max level)",
  },
  "神隐之洞": { ja: "神隠しの洞", en: "Spirited Away Hollow" },
  "重铸": { ja: "再鍛造", en: "Reforge" },
  "蓄满后放入 1 张卡，重铸出更强的副词条": {
    ja: "満充電後にカード 1 枚を入れると、より高位のサブ効果へ再鍛造する",
    en: "When full, place 1 card inside to reforge a stronger Sub-Affix",
  },
  "黄金辞典": { ja: "黄金辞典", en: "Golden Dictionary" },
  "传承": { ja: "継承", en: "Transfer" },
  "蓄满后把一张卡的副词条转给另一张": {
    ja: "満充電後、1 枚のカードのサブ効果を別のカードへ継承する",
    en: "When full, sacrifice one card to transfer its Sub-Affix to another",
  },
  "大天使的气息": { ja: "大天使の息吹", en: "Angel's Breath" },
  "大天使": { ja: "大天使", en: "Angel's Breath" },
  "点化": { ja: "昇華", en: "Bless" },
  "蓄满后把任意 1 张卡点化成全幅异画": {
    ja: "満充電後、任意のカード 1 枚をフルアートへ昇華する",
    en: "When full, bless any 1 owned card into Full Art",
  },
  "强制预约券": { ja: "強制予約券", en: "Pre-Order Vouchers" },
  "预约": { ja: "予約", en: "Reserve" },
  "预约 1 张 S 级以下的卡，到点必得": {
    ja: "S ランク未満のカードを 1 枚予約し、到着時刻に確定入手",
    en: "Reserve any non-S/SS card for guaranteed delivery on arrival",
  },
  "往返明信片": { ja: "往復葉書", en: "Double Postcard" },
  "寄卡": { ja: "投函", en: "Mail Card" },
  "寄出多余的重复卡，换回经验喂给其他卡": {
    ja: "余った重複カードを投函し、別のカード用の成長経験値を受け取る",
    en: "Mail an extra duplicate card to earn growth EXP for another card",
  },
  "回收屋": { ja: "リサイクルルーム", en: "Recycling Room" },
  "修补": { ja: "修理", en: "Repair" },
  "修补用过的消耗卡；修完前偷看会前功尽弃": {
    ja: "使用済みの消耗カードを修理。完了前に覗くと失敗して戻る",
    en: "Restores used consumables; peeking before it finishes ruins the repair",
  },
  "掌上飞龙": { ja: "手乗りドラゴン", en: "Miniature Dragon" },
  "刷新冷却": { ja: "CDリセット", en: "Reset CD" },
  "让一张短周期秘宝立刻跳过冷却": {
    ja: "短周期アイテムカード 1 枚のクールダウンを即座に完了させる",
    en: "Instantly finishes the cooldown of one short-cycle item card",
  },
  "变色龙猫": { ja: "カメレオンキャット", en: "Chameleon Cat" },
  "选目标": { ja: "対象選択", en: "Set Target" },
  "多给 1 页，并复制一位被动伙伴的能力（不含工作台）": {
    ja: "Book! 容量 +1 ページ、さらにパッシブ仲間 1 枚の能力をコピー（作業台カードは対象外）",
    en: "Adds +1 Book! page and copies one passive ally's effect (workbench cards excluded)",
  },
  "多给 1 页，并模仿一位伙伴的能力": {
    ja: "Book! 容量 +1 ページ、さらに他の編成カード 1 枚の能力を模倣",
    en: "Adds +1 Book! page and mimics one allied card's primary effect",
  },
  "千年凤蝶": { ja: "千年アゲハ", en: "Millennium Butterfly" },
  "撒鳞粉": { ja: "鱗粉散布", en: "Scatter Dust" },
  "更易出副词条；攒满鳞粉下一包必出 S/SS 副词条": {
    ja: "サブ効果の覚醒率上昇。鱗粉を貯め切ると次のパックで S/SS サブ効果が確定",
    en: "Boosts Sub-Affix odds; full powder guarantees an S/SS Sub-Affix next pack",
  },
  "绿球藻": { ja: "マリモッチ", en: "Hyper Puffball" },
  "不占页（0 页）的免费【生物】伙伴，每 5 分钟微产金币": {
    ja: "ページ消費 0 の無料【生物】パートナー。5 分ごとに少しずつコインを産出",
    en: "A free 0-page [Creature] partner that steadily yields coins every 5 minutes",
  },
  "千里眼之蛇": { ja: "千里眼の蛇", en: "Clairvoyant Snake" },
  "千里眼蛇": { ja: "千里眼の蛇", en: "Clairvoyant Snake" },
  "喂蛇": { ja: "餌やり", en: "Feed Snake" },
  "喂给它多余的重复卡，吐出实用咒语卡": {
    ja: "余った重複カードを食べさせると、実用的な呪文カードを吐き出す",
    en: "Feed an extra duplicate card to receive a handy Spell card",
  },
  "银犬": { ja: "シルバードッグ", en: "Silver Dog" },
  "炼银银犬": { ja: "シルバードッグ", en: "Silver Dog" },
  "兑换": { ja: "交換", en: "Redeem" },
  "重复卡炼成白银，换半价券或经验": {
    ja: "重複カードを銀へ精錬し、半額券や成長経験値と交換できる",
    en: "Refines duplicates into silver to trade for half-off vouchers or EXP",
  },
  "佣人熊猫": { ja: "メイドパンダ", en: "Panda Maid" },
  "代领": { ja: "一括受取", en: "Collect All" },
  "帮你代领产出，存量上限 +2，还会照看奇蛋": {
    ja: "収益を一括代理受取。保管上限 +2、さらに卵の孵化も世話してくれる",
    en: "Collects ready outputs for you, adds +2 storage cap, and tends Eggs",
  },
  "一键代领产金并温养奇蛋，定时产出存量上限 +2": {
    ja: "ワンタップで収益を一括受取＆卵を温める。定時産出の保管上限 +2",
    en: "One-click collects ready Coin outputs & warms Eggs; timed output storage cap +2",
  },
  "泡泡马": { ja: "バブルホース", en: "Bubble Horse" },
  "戳泡泡": { ja: "泡を割る", en: "Pop Bubbles" },
  "按顺序戳破 4 个念泡，赢小奖励": {
    ja: "赤白 4 つの念の泡を順番に割って、ささやかな報酬を獲得",
    en: "Pop 4 aura bubbles in order to win a quick Coin reward",
  },
  "涌水之壶": { ja: "湧き水の壺", en: "Pitcher of Eternal Water" },
  "倾倒": { ja: "注ぐ", en: "Pour" },
  "蓄满后倾倒，全书短周期秘宝冷却时间减半": {
    ja: "満水で注ぐと、Book! 内の短周期アイテムの待ち時間が半減",
    en: "When full, pour to halve cooldowns on all short-cycle Book! items",
  },
  "美肌温泉": { ja: "美肌温泉", en: "Skin Care Hot Springs" },
  "开温泉": { ja: "開湯", en: "Open Spring" },
  "蓄满后开启温泉，10 分钟内更易开出全幅异画": {
    ja: "満タンで開湯すると、10分間フルアートが出やすくなる",
    en: "When full, open for 10 minutes of boosted Full Art pull odds",
  },
  "随时间自动蓄热，付费开包可加速；满热开汤 10 分钟更易出全幅异画": {
    ja: "時間経過で自動蓄熱、有料パック開封でさらに加速。満タンで開湯すると 10 分間フルアートが出やすくなる",
    en: "Charges passively over time (paid packs accelerate); when full, open for 10 min of boosted Full Art odds",
  },
  "幸运存折": { ja: "幸運通帳", en: "Luck Bankbook" },
  "翻看存折": { ja: "通帳を見る", en: "View Book" },
  "记录你的奇运积蓄；大吉兑现后保留底运": {
    ja: "奇運の蓄積を記録。大吉の発動後も一定の底運が残る",
    en: "Tracks your Luck Reserve and keeps a floor after Great Luck triggers",
  },
  "断缘之剪": { ja: "縁切り鋏", en: "Connection Severing Scissors" },
  "剪卡": { ja: "重複カードを1枚切断", en: "Clip 1 duplicate card" },
  "把不想抽到的卡移出卡池": {
    ja: "引きたくないカードを排出プールから除外できる",
    en: "Snip unwanted cards out of the pack pull pool",
  },
  "任性魔神": { ja: "きまぐれ魔人", en: "Fickle Genie" },
  "许愿": { ja: "願う", en: "Make Wish" },
  "蓄满召唤魔神，三选一强力心愿": {
    ja: "満充電で魔人を呼び出し、3つの強力な願いから 1 つを選ぶ",
    en: "When charged, summon the Genie to choose 1 of 3 powerful wishes",
  },
  "心度计": { ja: "心度計", en: "Mood Clock" },
  "领安眠金": { ja: "安眠報酬", en: "Claim Rest" },
  "夜里不打扰它，早上就能领一笔安眠金": {
    ja: "深夜にゲームを開かず休めば、朝に安眠コインを受け取れる",
    en: "Leave the game untouched overnight to claim morning Rest Coins",
  },
  "即兴书": { ja: "アドリブブック", en: "Tome of a Thousand Tales" },
  "翻开新章": { ja: "新章を開く", en: "Open Chapter" },
  "写满新章后翻开，直接触发 1 次岛屿奇遇": {
    ja: "新章が書き上がったら開くことで、島のイベントを即 1 回発生",
    en: "Open a completed chapter to trigger a bonus Island Event at once",
  },
  "风险骰子": { ja: "リスキーダイス", en: "Risky Dice" },
  "进入赌台": { ja: "カジノ卓へ", en: "Casino Table" },
  "进多利亚斯赌台掷骰，赌一把奇运": {
    ja: "ドリアスのカジノ卓でダイスを振り、奇運を賭ける",
    en: "Step up to the Dorias Casino Table and roll for high-stakes Luck",
  },
  "万用通行回数券": { ja: "顔パス回数券", en: "Book of V.I.P. Passes" },
  "通行回数券": { ja: "顔パス回数券", en: "V.I.P. Passes" },
  "撕 6 折券": { ja: "40%OFF券", en: "Tear 40% Off" },
  "商店常驻买包折扣；集满 16 枚印章可撕 1 张 6 折券": {
    ja: "ショップ常時割引。スタンプ 16 個で 40%OFF 券を 1 枚切り取れる",
    en: "Permanent shop discount; collect 16 stamps to tear a 40% Off voucher",
  },
  "复仇商店": { ja: "仕返し商店", en: "Revenge Shop" },
  "投币蓄怨": { ja: "恨みを積む", en: "Fuel Grudge" },
  "投币积攒怨气，下场对决首次偷牌数量翻倍": {
    ja: "コインを投じて恨みを貯め、次のデュエル初回奪取の枚数を倍増",
    en: "Drop Coins to build Grudge—doubles cards stolen on your next duel's first steal",
  },
  "速成外语学校": { ja: "即席外語スクール", en: "Instant Foreign Language School" },
  "外语学校": { ja: "外語スクール", en: "Language School" },
  "开课": { ja: "開講", en: "Start Class" },
  "攒学时开课，上课期间买包 9 折": {
    ja: "学習時間を貯めて開講。授業中はパック購入が 10%OFF",
    en: "Bank study minutes to start class for 10% off packs while active",
  },
  "失物速递": { ja: "失し物宅配便", en: "Long Lost Delivery" },
  "签收": { ja: "受け取る", en: "Receive" },
  "定期找回没收集到的卡或消耗品": {
    ja: "未収録カードや呪文・コインを定期的に届けてくれる",
    en: "Periodically delivers uncollected cards, spells, or Coins",
  },
  "投币式体检": { ja: "コイン式健康診断", en: "Instant Checkup" },
  "投币体检": { ja: "健康診断", en: "Checkup" },
  "体检": { ja: "診断", en: "Checkup" },
  "投 10 金币体检，可能掉药水或经验": {
    ja: "10 コインで受診。健康ボーナスや薬アイテムが手に入ることも",
    en: "Pay 10 Coins for a checkup—may yield bonus Coins or rare potions",
  },
  "虚拟餐厅": { ja: "バーチャルレストラン", en: "Virtual Restaurant" },
  "点餐": { ja: "注文", en: "Order" },
  "免费点 1 份营养餐，获得增益": {
    ja: "無料で栄養食を 1 品注文し、強化バフを獲得",
    en: "Order 1 free nutrient meal for a choice of buffs",
  },
  "疯狂博士整形机": { ja: "マッド博士の整形マシーン", en: "Mad Scientist's Plastic Surgery" },
  "博士整形机": { ja: "整形マシーン", en: "Surgery Machine" },
  "手术": { ja: "施術", en: "Operate" },
  "为 1 张卡重洗副词条（偶尔会手术失手）": {
    ja: "カード 1 枚のサブ効果を引き直す（まれに失敗・故障あり）",
    en: "Re-rolls a card's Sub-Affix (with a small chance of a comical mishap)",
  },
  "模型王": { ja: "プラキング", en: "Plastic King" },
  "对决生效": { ja: "デュエル有効", en: "Duel Passive" },
  "对决每回合可连施 2 张咒语": {
    ja: "デュエル中、毎ターン呪文カードを 2 枚連続で発動できる",
    en: "Cast up to 2 Spell cards per turn during Hunter Duels",
  },
  "3D相机": { ja: "3Dカメラ", en: "3-D Camera" },
  "3D 相机": { ja: "3Dカメラ", en: "3-D Camera" },
  "拍照": { ja: "撮影", en: "Snap Photo" },
  "拍下 1 张短周期秘宝，立刻复现一笔金币收益": {
    ja: "短周期アイテム 1 枚を撮影し、即座にコイン収益を再現する",
    en: "Snap a short-cycle item card to instantly reproduce a Coin payout",
  },
  "兑换券": { ja: "引き換え券", en: "Voucher" },
  "全店 92 折；可为大天使加速，或 3 张换一张": {
    ja: "全店 8%OFF。大天使の息吹を加速、または 3 枚で大天使と交換",
    en: "8% off shop; speed up Angel's Breath by 50% or trade 3 for Angel's Breath",
  },
  "脱拉A梦": { ja: "トラエモン", en: "Toraemon" },
  "领取": { ja: "受け取る", en: "Claim" },
  "四次元口袋定时攒金币，基础容量 3 份": {
    ja: "腹袋にコインが定期的に貯まる（基本容量 3 回分）",
    en: "Periodically stores Coins in its pocket (base capacity: 3 batches)",
  },
  "金粉少女": { ja: "金粉少女", en: "Gold Dust Girl" },
  "擦金星": { ja: "金粉を拭う", en: "Brush Dust" },
  "定时产金；亲手擦金星多拿 30%": {
    ja: "定期的にコインを産出。手で金粉を拭うと収益 +30%",
    en: "Produces Coins over time; brushing gold dust manually pays +30% more",
  },
  "产酒之泉": { ja: "酒生みの泉", en: "Liquor Spring" },
  "开坛": { ja: "開封", en: "Uncork" },
  "酒越陈越值钱，择机开坛卖酒": {
    ja: "熟成させるほど高値になる。頃合いを見て開封しコイン化",
    en: "Value rises as it ages—uncork at the right stage to sell for Coins",
  },
  "不可思议之池": { ja: "不思議ヶ池", en: "Mystery Pond" },
  "奇异鱼塘": { ja: "不思議ヶ池", en: "Mystery Pond" },
  "捕捞": { ja: "収穫", en: "Harvest" },
  "放入鱼苗后会慢慢繁殖，超出两尾再捕捞换取金币": {
    ja: "稚魚を放つと少しずつ増え、2 匹を超えたら収穫してコインに換金",
    en: "Stock fry and let them multiply; harvest surplus beyond 2 fish for Coins",
  },
  "鱼群每 4 分钟翻倍，最多 2,048 尾。每尾可卖 7 金币。": {
    ja: "魚群は毎 4 分で倍増し、最大 2,048 匹。魚ごとに 7 コイン。",
    en: "The school doubles every 4 min, up to 2,048 fish. Each fish sells for 7 Coins.",
  },
  "丰收之树": { ja: "豊作の樹", en: "Tree of Plenty" },
  "摇金果": { ja: "実を揺らす", en: "Shake Tree" },
  "定时结出金果，每颗产出 50 金币": {
    ja: "定期的に金の果実が実り、1 個につき 50 コイン",
    en: "Bears golden fruit over time; each fruit pays 50 Coins",
  },
  "回忆照相馆": { ja: "思い出写真館", en: "Perfect Memory Studio" },
  "回忆照相": { ja: "思い出写真館", en: "Memory Studio" },
  "复刻": { ja: "再現", en: "Reprint" },
  "复刻最近一笔大额收益的一部分，每次最多 90 金币": {
    ja: "直近の大口コイン収益の一部を再現（1回あたり最大 90 コイン）",
    en: "Reprints a share of your latest big Coin gain (up to 90 Coins each)",
  },
  "长老的生发药": { ja: "長老の毛生え薬", en: "Doyen's Hair Restorer" },
  "长老生发": { ja: "長老の毛生え薬", en: "Hair Restorer" },
  "放得越久产金越多，撤下就清零": {
    ja: "編成し続けるほど産出コインが増加。外すと累積リセット",
    en: "Earns more Coins the longer it stays slotted; removing resets stacks",
  },
  "流浪的红宝石": { ja: "さまようルビー", en: "Roaming Ruby" },
  "流浪红宝石": { ja: "さまようルビー", en: "Roaming Ruby" },
  "常挪位置、跑旅途会掉巨款；满足印记条件可换包券，领取不推进旅途": {
    ja: "配置換えと旅路で大金を産む。条件を満たせばパック券にも。受取で旅路は進まない",
    en: "Move slots and run journeys for huge payouts; claiming does not advance Journey",
  },
  "挪位跑旅途攒赏金，买包后按返奖额度领取；满印记换指定包券，领取不推进旅途": {
    ja: "位置替えと旅路で賞金を蓄積し、パック購入の還元枠で受取。刻印満タンで指定パック券と交換可、受取で旅路は進まない",
    en: "Move slots & run journeys to bank bounties, claimed from paid-pack return allowance. Full stamps grant a Specified voucher; claiming won't advance Journey",
  },
  "孤独的蓝宝石": { ja: "孤独なサファイヤ", en: "Lonely Sapphire" },
  "孤独蓝宝石": { ja: "孤独なサファイヤ", en: "Lonely Sapphire" },
  "Book! 每张空页增产 16%，最多计五页；独自出战储量上限提高": {
    ja: "Book! の空きページ 1 枚につき +16%（最大 5 ページ）。単独編成で保管上限アップ",
    en: "+16% output per empty Book! page (up to 5); higher storage cap when slotted solo",
  },
  "税务长的护手": { ja: "税務長の籠手", en: "Tax Collector's Gauntlet" },
  "税务护手": { ja: "税務長の籠手", en: "Tax Gauntlet" },
  "领退税": { ja: "還付受取", en: "Claim Rebate" },
  "买包按实付金额的 16% 起退税。增幅提高退税率，吉兆触发时效果倍率翻倍，等级决定上限。": {
    ja: "パックの実払額の16%から還付。増幅で還付率が上がり、吉兆発動で効果倍率が2倍に。上限はレベルで決まります。",
    en: "Rebates start at 16% of the pack price paid. Amplify raises the rate, Fortune doubles the effect multiplier when triggered, and level sets the cap.",
  },
  "人生图鉴": { ja: "人生図鑑", en: "Book of Life" },
  "领稿酬": { ja: "印税受取", en: "Collect Royalties" },
  "按图鉴收录数量，定期为你发放稿酬": {
    ja: "図鑑の収録数に応じて、定期的に印税コインを支給",
    en: "Pays periodic Coin royalties scaled by your Binder collection count",
  },

  // Consumable titles, truncated shortTitles, actions, units, and plainEffect-stripped lines
  "黄莺糖": { ja: "ウグイスキャンディー", en: "Parrot Candy" },
  "荷尔蒙饼干": { ja: "ホルモンクッキー", en: "Hormone Cookies" },
  "魔女的媚药": { ja: "魔女の媚薬", en: "Witch's Love Potion" },
  "魔女的回春药": { ja: "魔女の若返り薬", en: "Witch's Rejuvenation Potion" },
  "魔女的瘦身药": { ja: "魔女の痩せ薬", en: "Witch's Diet Pills" },
  "长老的增高药": { ja: "長老の背伸び薬", en: "Doyen's Growth Pills" },
  "长老的精力增强药": { ja: "長老の精力増強薬", en: "Doyen's Virility Pills" },
  "长老的精力增强": { ja: "長老の精力増強薬", en: "Virility Pills" },
  "疯狂博士的肌肉增强剂": { ja: "マッド博士の筋肉増強剤", en: "Mad Scientist's Steroids" },
  "疯狂博士的肌肉": { ja: "マッド博士の筋肉剤", en: "Mad Steroids" },
  "疯狂博士的费洛蒙剂": { ja: "マッド博士のフェロモン剤", en: "Mad Scientist's Pheromones" },
  "疯狂博士的费洛": { ja: "マッド博士のフェロモン", en: "Mad Pheromones" },
  "挫折之弓": { ja: "挫折の弓", en: "Quiver of Frustration" },
  "影武者套票": { ja: "影武者切符", en: "Swap Ticket" },
  "喂食糖果": { ja: "飴を与える", en: "Feed Candy" },
  "服下饼干": { ja: "クッキー使用", en: "Eat Cookie" },
  "亲吻药片": { ja: "媚薬を使う", en: "Kiss Pill" },
  "时光回春": { ja: "若返り発動", en: "Rejuvenate" },
  "瘦身减页": { ja: "ページ削減", en: "Slim Page" },
  "增高升阶": { ja: "Lv一時+1", en: "Boost Level" },
  "精力爆发": { ja: "精力解放", en: "Surge Vigor" },
  "饮下增强": { ja: "増強剤使用", en: "Drink Steroid" },
  "喷洒吸引": { ja: "フェロモン散布", en: "Spray Bottle" },
  "拉弓射箭": { ja: "矢を射る", en: "Loose Arrow" },
  "撕票代班": { ja: "切符を使う", en: "Use Ticket" },
  "颗": { ja: "粒", en: "pcs" },
  "块": { ja: "枚", en: "pcs" },
  "粒": { ja: "粒", en: "pills" },
  "瓶": { ja: "本", en: "btl" },
  "支箭": { ja: "本", en: "arrows" },
  "喂给 1 张卡，经验 +1（用空可在回收屋恢复）": {
    ja: "カード 1 枚に成長経験値 +1（空になったらリサイクルルームで回復）",
    en: "Grant +1 growth EXP to 1 card (repair in Recycling Room when empty)",
  },
  "24 小时内令 1 张卡全词条升至满阶（用空可在回收屋恢复）": {
    ja: "24時間、カード 1 枚の全サブ効果を最高ランクへ昇格（リサイクルルームで回復可）",
    en: "Upgrades all Sub-Affixes on 1 card to max tier for 24h (repairable in Recycling Room)",
  },
  "下一包大幅提升心愿卡（非 SS）出现率（用空可在回收屋恢复）": {
    ja: "次のパックで指定した非SSカードの出現率を大幅アップ（リサイクルルームで回復可）",
    en: "Greatly boosts a chosen non-SS card's odds on your next pack (repairable)",
  },
  "清空全场短周期秘宝冷却并立刻推进产出（用空可在回收屋恢复）": {
    ja: "全短周期アイテムの待機を解消し産出を即座に進行（リサイクルルームで回復可）",
    en: "Clears all short-cycle cooldowns and advances output at once (repairable)",
  },
  "永久令 1 张出战卡少占 1 页（每档最多 3 张，空瓶可在回收屋恢复）": {
    ja: "編成カード 1 枚の消費ページを永久に -1（セーブ毎に最大 3 枚、空瓶は修理可）",
    en: "Permanently reduces 1 card's Book! page cost by 1 (max 3 per save; bottle repairable)",
  },
  "24 小时内令 1 张卡临时等级 +1（用空可在回收屋恢复）": {
    ja: "24時間、カード 1 枚のレベルを一時的に +1（リサイクルルームで回復可）",
    en: "Grants +1 temporary level to 1 card for 24h (repairable in Recycling Room)",
  },
  "10 分钟内手动照料秘宝触发双倍（用空可在回收屋恢复）": {
    ja: "10分間、手動でのアイテム操作が 2 倍発動（リサイクルルームで回復可）",
    en: "Manual workbench triggers fire twice for 10 min (repairable in Recycling Room)",
  },
  "下场对决无视防壁，首次偷牌多抢 1 张（用空可在回收屋恢复）": {
    ja: "次のデュエルで防壁を無視し、初回奪取で +1 枚追加奪取（リサイクルルームで回復可）",
    en: "Next duel pierces Defensive Wall and steals +1 extra card on first steal (repairable)",
  },
  "下 1 包必多开 1 张卡（含立体全幅包，空瓶可在回收屋恢复）": {
    ja: "次の 1 パックで必ず +1 枚追加ドロー（立体フルアート含む・空瓶は修理可）",
    en: "Next 1 pack draws +1 extra card guaranteed, even 3D Full Art (bottle repairable)",
  },
  "对决中免费施放「离开」直接获胜（用空可在回收屋恢复）": {
    ja: "デュエル中に「離脱（リーブ）」を無料発動して即勝利（リサイクルルームで回復可）",
    en: "Cast \"Leave\" for free during a duel to win at once (repairable in Recycling Room)",
  },
  "令短周期卡立刻就绪，或让长蓄力卡快进 30%（用空可在回收屋恢复）": {
    ja: "短周期カードを即準備完了、または長周期カードを 30% 早送り（修理可）",
    en: "Instantly readies a short-cycle card or fast-forwards a sanctuary/egg by 30% (repairable)",
  },

  // =========================================================================
  // 4. src/domain/widgets-engine.ts — PASSIVE_PRIMARY_EFFECTS
  // =========================================================================
  "全书出战卡的主效果与副词条同步提升 1 阶": {
    ja: "Book! 編成カードすべてのメイン効果とサブ効果が 1 段階上昇",
    en: "Raises every active Book! card's primary effect and Sub-Affixes by 1 tier",
  },
  "右侧所有【生物】系卡牌的主效果翻倍": {
    ja: "右側にあるすべての【生物】カードのメイン効果が 2 倍になる",
    en: "Doubles the primary effect of all [Creature] cards to its right",
  },
  "Book! 容量额外增加 4 页": {
    ja: "Book! のページ容量が追加で +4 ページ増加",
    en: "Increases Book! capacity by +4 extra pages",
  },
  "黄金旅游书 · 稀有故事权重 ×1.8": { ja: "黄金るるぶ · レア物語の重み ×1.8", en: "Guidebook · Rare story weight ×1.8" },
  "旅途中更易遇到好事，稀有和传说故事的抽取权重 ×1.8": { ja: "旅先で幸運に出会いやすくなり、レアと伝説の物語の抽選の重みが1.8倍に", en: "Favors positive encounters and multiplies the draw weight of rare and legendary stories by 1.8." },
  "旅途中邂逅稀有奇遇与限定卡线索的概率翻倍": {
    ja: "旅路でレア奇遇や限定カードの手がかりに出会う確率が 2 倍",
    en: "Doubles odds of rare encounters and exclusive-card clues on Island Journeys",
  },
  "提高正面福缘概率与事件奖励，并标出最优选项": {
    ja: "吉イベント率とイベント報酬を高め、最適選択肢をハイライト表示",
    en: "Boosts positive encounter odds and rewards, and highlights the best choice",
  },
  "按出战未满级卡数加速全书成长，右侧首卡满级再 +20%": {
    ja: "未カンスト編成カード数に応じて Book! 全体の成長を加速。右隣が最大Lvならさらに +20%",
    en: "Accelerates Book! growth per unmaxed active card (+20% more if right neighbor is max Lv)",
  },
  "连买同款卡包逐次叠加额外折扣（最高减 20%）": {
    ja: "同じパックを連続購入するたび追加割引が累積（最大 20%OFF）",
    en: "Consecutive purchases of the same pack stack extra discounts (up to 20% off)",
  },
  "遭遇战斗事件时，可 100% 灵魂脱身安全撤离": {
    ja: "バトルイベント遭遇時、100% 幽体離脱で安全に撤退できる",
    en: "100% safe astral escape whenever you encounter a combat event",
  },
  "对决开局看穿对手意图，拆包前透视最高稀有度灵光": {
    ja: "デュエル開始時に相手の意図を見抜き、開封前にパック最高レアのオーラを透視",
    en: "Reads opponent intent at duel start and previews each pack's highest rarity aura",
  },
  "出发前预览事件吉凶，不满意可免费换台 1 次": {
    ja: "出発前にイベントの吉凶をプレビューし、気に入らなければ無料で 1 回チャンネル変更",
    en: "Previews encounter fortune before departing; change channels once for free",
  },
  "离线期间，全书定时产出与长蓄力速度提升 50%": {
    ja: "オフライン中、Book! の定期産出と長期チャージ速度が +50%",
    en: "Boosts timed output and long-charge speed by +50% while offline",
  },
  "对决中，对手第 1 回合会神志恍惚、随机出牌": {
    ja: "デュエル 1 ターン目、相手が気まぐれに陥りランダムにカードを出す",
    en: "Confuses the opponent on Turn 1 of duels, forcing a random card play",
  },
  "不占页，可垫在 1 张【生物】卡下使其效果提升 20%～30%": {
    ja: "ページ消費 0。【生物】カード 1 枚の下に敷くと効果を +20%〜+30% 強化",
    en: "Costs 0 pages; tuck beneath 1 [Creature] card to boost its effect by 20%–30%",
  },
  "对决中施放偷牌咒语时，可在对方口袋里自选 1 张": {
    ja: "デュエルで奪取系呪文を使う際、相手のポケットから好きな 1 枚を選べる",
    en: "Lets you hand-pick 1 card from your rival's pocket when casting steal spells",
  },
  "全书定时产出与长蓄力速度 +35%，离线储存上限翻倍": {
    ja: "Book! の定期産出と長期チャージ速度 +35%、オフライン保管上限が 2 倍",
    en: "Timed output & sanctuary speed +35%; doubles offline storage cap",
  },
  "使右侧 2 张卡牌的数值效果提升 30%～40%": {
    ja: "右側 2 枚のカードの数値効果を +30%〜+40% 強化",
    en: "Boosts the numerical effects of the next 2 cards to the right by 30%–40%",
  },
  "歌声祝福：全书秘宝的金币收益提升 +20%～+28%": {
    ja: "歌声の祝福：Book! 全体のコイン収益を +20%〜+28% 強化",
    en: "Song Blessing: Boosts all Book! Coin income by +20% to +28%",
  },
  "极速进化：未收录卡的抽取权重 ×1.4～×2.12": {
    ja: "急速進化：未収録カードの抽選の重みが 1.4～2.12 倍",
    en: "Rapid Evolution gives uncollected cards ×1.4 to ×2.12 weight.",
  },
  "抽到立得 25 金币；每实付 400 金币爆出 48 珍珠金币，余数保留": {
    ja: "獲得時に即 25 コイン。実支払 400 コインごとに真珠 48 コインが弾ける（端数繰越）",
    en: "Instant 25 Coins on pull; bursts 48 pearl Coins per 400 Coins spent (carryover kept)",
  },
  "提升生物卡出率，每实付 240 金币按出战生物数吸引金币，余数保留": {
    ja: "生物カードの出現率上昇。実支払 240 コインごとに編成生物数に応じたコインを引き寄せる",
    en: "Raises Creature pull odds and attracts Coins per 240 Coins spent based on active Creatures",
  },
  "Book! 容量额外 +2 页，对决时护住钱袋不被偷走": {
    ja: "Book! 容量 +2 ページ、さらにデュエル中にコイン袋を盗難から守る",
    en: "Adds +2 Book! pages and shields your Coin purse from theft in duels",
  },
  "使右侧紧邻的主动秘宝有 25%～45% 概率额外触发 1 次": {
    ja: "右隣のアクティブアイテムが 25%〜45% の確率でもう 1 回追加発動",
    en: "Gives the active card directly to the right a 25%–45% chance to trigger twice",
  },
  "占 2 页，使右侧紧邻 1 张卡的时间流速变为 2 倍": {
    ja: "2 ページ消費。右隣 1 枚のカードの時間経過速度を 2 倍にする",
    en: "Costs 2 pages; doubles time flow for the card directly to the right",
  },
  "遭遇负面惩罚、大凶或受损时，将灾祸转嫁为横财": {
    ja: "ペナルティ・大凶・損害を受けたとき、災いをそらして思わぬコインへ変える",
    en: "Turns penalties, Great Curses, and losses into unexpected windfalls",
  },
  "左侧每多 1 张出战卡，右侧紧邻卡的效果 +10%～+14%，最多计入 8 张": {
    ja: "左側の編成カード 1 枚につき、右隣のカード効果 +10%〜+14%（最大 8 枚）",
    en: "Boosts the right neighbor by +10%–+14% per active card to the left (up to 8)",
  },
  "岛屿事件全部升级为高回报变色奇遇，盛产包券与珍品": {
    ja: "島のイベントが高報酬の変色奇遇に昇格し、パック券や珍品が出やすくなる",
    en: "Upgrades Island Events into high-yield Alexandrite encounters rich in vouchers & rarities",
  },
  "常驻全幅异画概率 ×1.4～×2.0，付费包开出异画赠 1 张稀有包券": {
    ja: "常時フルアート出現率 ×1.4〜×2.0。有料パックでフルアートを引くとレアパック券 ×1 進呈",
    en: "Permanent Full Art rate ×1.4–×2.0; pulling Full Art in a paid pack grants 1 Rare Pack voucher",
  },
  "让右侧紧邻的卡同时共享左侧紧邻卡的副词条": {
    ja: "右隣のカードが、左隣のカードのサブ効果も同時に共有する",
    en: "Lets the card on the right also inherit the Sub-Affixes of the card on the left",
  },
  "不占页，托起右侧 1 张卡不占页（白天 07:00–19:00 托 2 张）": {
    ja: "ページ消費 0。右隣 1 枚のページ消費を 0 にする（日中 07:00–19:00 は 2 枚）",
    en: "Costs 0 pages and floats 1 card to its right for free (2 cards during 07:00–19:00)",
  },
  "增强右侧【宝石】的效果，按图鉴总数提高全书产金，最多 +48%": {
    ja: "右側の【宝石】効果を強化し、図鑑収録数に応じて Book! 産出コイン最大 +48%",
    en: "Powers up [Gem] cards to its right and boosts Book! Coin income by Binder total (up to +48%)",
  },
  "对决被偷袭时反抢最稀有 1 卡并震晕对手，破绽时直接反杀": {
    ja: "デュエルで奇襲された際、相手の最高レア 1 枚を奪い返してスタン（隙ありなら即撃破）",
    en: "Counters duel steals by snatching the rival's rarest card and stunning them (instant KO on opening)",
  },
  "对决进攻无视防壁与暗幕，事件中自动识破赝品与陷阱": {
    ja: "デュエルの攻撃が防壁と暗幕を貫通し、イベントでは贋作や罠を自動で見抜く",
    en: "Duel attacks ignore Defensive Wall & Blackout Curtain; auto-exposes fakes & traps in events",
  },
  "反弹风险骰子大凶，对决中的防壁升级为反射": {
    ja: "リスキーダイスの大凶を跳ね返し、デュエルの「防壁」が「反射」へ昇格",
    en: "Deflects Risky Dice Great Curses and upgrades Defensive Wall to Reflect in duels",
  },
  "反弹风险骰子大凶，对决中的防壁升级为反射。节奏对决念气上限 +1（3→4）": {
    ja: "リスキーダイスの大凶を跳ね返し、デュエルの「防壁」が「反射」へ昇格。リズム対戦のオーラ上限 +1（3→4）",
    en: "Deflects Risky Dice Great Curses and upgrades Defensive Wall to Reflect in duels; Rhythm Duel aura cap +1 (3→4)",
  },
  "对决开局自带 2 层替身念甲护盾，免疫事件盗窃": {
    ja: "デュエル開始時に身代わり念シールドを 2 層付与、イベントでの盗難を無効化",
    en: "Starts duels with 2 Sacrifice Aura Shields and blocks theft in events",
  },
  "对决免疫驱逐，战利品袋全程坚牢绝不掉落": {
    ja: "デュエルで追放系を無効化し、戦利品袋を最後まで堅牢に守る",
    en: "Immune to banishment in duels; keeps your loot pouch locked tight from start to finish",
  },
  "对决开局震晕对手 1 回合，首回合进攻无视防壁": {
    ja: "デュエル開始時に相手を 1 ターン気絶させ、1 ターン目の攻撃が防壁を無視",
    en: "Stuns your opponent for Turn 1 and lets your opening strike ignore Defensive Wall",
  },
  "占 1.5 页，开局透视 2 张底牌，再遇宿敌时对方全明牌": {
    ja: "1.5 ページ消費。開始時に相手の手札 2 枚を透視、再戦の宿敵は全手札公開",
    en: "Costs 1.5 pages; reveals 2 enemy cards at duel start, or their entire hand on a rematch",
  },
  "对决偷牌优先锁定最稀有卡（Lv.3 起单次偷 2 张）": {
    ja: "デュエルの奪取が相手の最高レアを優先狙撃（Lv.3 以上で一度に 2 枚奪取）",
    en: "Prioritizes the opponent's rarest card on steals (steals 2 cards at once from Lv.3)",
  },
  "对决开局展开暗幕，旅途中可隐身绕开不想打的拦截": {
    ja: "デュエル開始時に暗幕を展開し、旅路では戦いたくない待ち伏せを回避できる",
    en: "Opens duels under Blackout Curtain and lets you slip past unwanted ambushes on Journeys",
  },
  "对决开局展开暗幕，旅途中可隐身绕开不想打的拦截。节奏对决每段第 5 招前额外回 1 格念气，每段限一次": {
    ja: "デュエル開始時に暗幕を展開し、旅路では戦いたくない待ち伏せを回避できる。リズム対戦のみ各ラリーの5手目の直前にオーラを追加で1回復（各ラリー1回限り）",
    en: "Opens duels under Blackout Curtain and lets you slip past unwanted ambushes on Journeys; recover 1 extra aura before move 5 of each Rhythm Duel rally",
  },
  "岛屿旅途进度条满格门槛降低 20%": {
    ja: "島の旅路ゲージの満タン必要量を 20% 軽減",
    en: "Reduces the Island Journey gauge requirement by 20%",
  },
  "商店永久额外 88 折，支配者问答大会享 1 次皇家豁免": {
    ja: "ショップ常時追加 12%OFF、支配者クイズ大会で王室免除 1 回",
    en: "Permanent extra 12% shop discount and 1 Royal Exemption in the Ruler's Quiz",
  },
  "商店永久额外 88 折，解锁利梅罗城堡问答奇遇": {
    ja: "ショップ常時追加 12%OFF、さらにリメイロ城のクイズ奇遇を解放",
    en: "Permanent extra 12% shop discount and unlocks the Limeiro Castle Quiz encounter",
  },
  "玛莎多拉商路通行证，常驻全店买包 94 折": {
    ja: "マサドラ商路パス。全店パック購入が常時 6%OFF",
    en: "Masadora trade pass granting a permanent 6% shop discount on packs",
  },
  "按出战其他【生物】数，开局控住对手并震落金币（≥2 只翻开暗牌）": {
    ja: "他の編成【生物】数に応じて開幕に相手を制圧しコインを落とす（2 体以上で伏せ札公開）",
    en: "Suppresses rivals and knocks loose Coins per other active [Creature] (2+ reveals hidden cards)",
  },
  "不占页（0 页）的免费【生物】伙伴，还会持续微产金币": {
    ja: "ページ消費 0 の無料【生物】パートナー。さらに少しずつコインを産み続ける",
    en: "Free 0-page [Creature] companion that steadily trickles bonus Coins",
  },
  "池塘繁殖速度 +50%，并使右侧所有【生物】双倍概率 +10%": {
    ja: "不思議ヶ池の繁殖速度 +50%、さらに右側の全【生物】の 2 倍発動率 +10%",
    en: "Mystery Pond breeding speed +50%, plus +10% double-proc chance for all [Creature] cards to its right",
  },
  "使右侧紧邻 1 张计时秘宝加速 +20%～+40%": {
    ja: "右隣 1 枚のタイマー系アイテムを +20%〜+40% 加速",
    en: "Speeds up the timed item card directly to its right by +20% to +40%",
  },
  "拆包时一半几率奇运 -5、一半几率暴涨 +25": {
    ja: "パック開封時、半分の確率で奇運 -5、半分の確率で奇運 +25 急上昇",
    en: "On pack open, 50% chance of -5 Luck and 50% chance of a +25 Luck surge",
  },
  "对决获胜时，战斗结算金币 +25%，旅途推进 +10%": {
    ja: "デュエル勝利時の精算コイン +25%、旅の進行度 +10%",
    en: "+25% Coins at settlement on a duel win, +10% journey progress",
  },
  "金币收益减少 15%，换取常驻全幅异画概率 ×1.45": {
    ja: "コイン収益 -15% の代わりに、常時フルアート出現率 ×1.45",
    en: "Trades -15% Coin income for permanent ×1.45 Full Art pull odds",
  },
  "对决首回合进攻必破防壁，且首次偷牌不增加警戒": {
    ja: "デュエル 1 ターン目の攻撃が必ず防壁を破り、初回奪取で警戒度が上がらない",
    en: "Turn-1 attack always shatters Defensive Wall, and your first steal raises zero alert",
  },

  // =========================================================================
  // 5. src/domain/widgets-engine.ts — Sleep Clock, Buff Badges & Status Lines
  // =========================================================================
  "今日安眠金已领": { ja: "本日の安眠コインは受取済み", en: "Today's Rest Coins claimed" },
  "夜里别打开游戏，7 点后来领": { ja: "深夜は開かず、朝 7 時以降に受取を", en: "Keep closed overnight; claim after 7 AM" },
  "凌晨打开过游戏，明早再来": { ja: "深夜に起動したため、また明朝に", en: "Opened after midnight—try again tomorrow" },
  "昨夜睡得好，可领安眠金": { ja: "ぐっすり安眠！報酬を受け取れます", en: "Well rested! Rest Coins ready to claim" },
  "今晚 0–7 点别打开游戏": { ja: "今夜 0〜7 時はゲームを閉じたままで", en: "Keep the game closed 0:00–7:00 tonight" },

  "支配者祝福 · 全书 +1 阶": { ja: "支配者の祝福 · 全体 +1 段階", en: "Ruler's Blessing · All +1 Tier" },
  "支配者祝福 · 主效果 +1 级": { ja: "支配者の祝福 · 主効果 +1 レベル", en: "Ruler's Blessing · Primary effects +1 level" },
  "全书出战卡主效果与副词条同步提升 1 阶": {
    ja: "Book! 編成カードのメイン効果とサブ効果が 1 段階上昇",
    en: "Raises active Book! cards' primary effects and Sub-Affixes by 1 tier",
  },
  "一坪的密林：右侧【生物】卡牌效果翻倍": {
    ja: "一坪の密林：右側の【生物】カード効果が 2 倍",
    en: "Patch of Forest: Doubles [Creature] card effects to its right",
  },
  "海岸线 · 容量 +4 页": { ja: "海岸線 · 容量 +4 ページ", en: "Plot of Beach · +4 Pages" },
  "一坪的海岸线：Book! 容量额外 +4 页": {
    ja: "一坪の海岸線：Book! のページ容量 +4 ページ",
    en: "Plot of Beach: Adds +4 extra Book! pages",
  },
  "黄金旅游书 · 奇遇翻倍": { ja: "黄金るるぶ · 奇遇 2 倍", en: "Guidebook · 2× Rare Events" },
  "旅途稀有奇遇与保留卡线索概率翻倍": {
    ja: "旅路でのレア奇遇と限定カード手がかりの出現率 2 倍",
    en: "Doubles rare Journey encounters and exclusive-card clue odds",
  },
  "按出战未满级卡数加速全书成长": {
    ja: "未カンスト編成カード数に応じて Book! 全体の成長を加速",
    en: "Accelerates Book! growth per unmaxed active card",
  },
  "游魂枕 · 战斗 100% 逃跑": { ja: "遊魂枕 · バトル 100% 撤退", en: "Poltergeist Pillow · 100% Flee" },
  "遭遇战斗事件可 100% 灵魂脱身安全逃跑": {
    ja: "バトルイベント遭遇時に 100% 幽体離脱で安全撤退",
    en: "100% safe astral escape from combat encounters",
  },
  "骷髅眼镜 · 透视包与意图": { ja: "スケルトンメガネ · 透視", en: "X-Ray Goggles · Pack & Intent" },
  "对决看穿意图，拆包前透视卡包最高稀有度光晕": {
    ja: "デュエルで相手の意図を見抜き、開封前に最高レアのオーラを透視",
    en: "Reads duel intent and previews each pack's highest rarity glow",
  },
  "如果电视 · 预览换台": { ja: "もしもテレビ · 予報＆選局", en: "Hypothetical T.V. · Preview" },
  "开启事件前预览性质（正面/负面/战斗）并可换台 1 次": {
    ja: "イベント開始前に性質（吉/凶/戦闘）を予報し 1 回チャンネル変更可能",
    en: "Previews event type (fortune / hazard / combat) with 1 free reroll",
  },
  "小矮人 · 离线 +50%": { ja: "働く小人 · オフライン +50%", en: "Night Shift Dwarves · Offline +50%" },
  "七个工作小矮人：离线挂机提速 +50%，在线 +15%": {
    ja: "７人の働く小人：オフライン放置 +50% 加速、オンライン +15%",
    en: "Night Shift Dwarves: +50% offline speed, +15% online speed",
  },
  "遥控器 · 敌首回合乱出": { ja: "移り気リモコン · 敵 1T 混乱", en: "Capricious Remote · T1 Confuse" },
  "猎人对决对手第 1 回合神志恍惚随机出牌": {
    ja: "ハンターデュエル 1 ターン目、相手が混乱してランダム出牌",
    en: "Confuses rival on Turn 1 of Hunter Duels into playing randomly",
  },
  "万能问卷 · 偷牌自选": { ja: "なんでもアンケート · 奪取選択", en: "Universal Survey · Pick Steal" },
  "猎人对决使用偷牌咒语时可在对方页面自选 1 张": {
    ja: "ハンターデュエルで奪取呪文を使う際、相手のページから 1 枚選択可能",
    en: "Choose 1 specific card from the rival's page when casting steal spells",
  },
  "睡眠少女 · 产速 ×1.5": { ja: "睡眠少女 · 速度 ×1.5", en: "Sleeping Girl · Speed ×1.5" },
  "定时与长蓄力加速 ×1.5，离线储格翻倍": {
    ja: "定期産出と長期チャージ速度 ×1.5、オフライン保管枠が 2 倍",
    en: "Timed & sanctuary charge speed ×1.5; doubles offline storage slots",
  },
  "从左往右，使右侧 2 张卡牌数值效果大幅提升": {
    ja: "左から右へ、右側 2 枚のカードの数値効果を大幅強化",
    en: "Left-to-right aura greatly boosts the next 2 cards to the right",
  },
  "藏身处 · 扩容+2 / 护钱包": { ja: "隠れ家 · 容量+2 / 財布保護", en: "Hideout · +2 Pages / Safe Purse" },
  "Book! 容量额外 +2 页，对决保护钱袋不被顺走金币": {
    ja: "Book! 容量 +2 ページ、デュエルでコインを盗まれなくなる",
    en: "+2 Book! pages and protects your Coins from theft in duels",
  },
  "黑暗翡翠 · 灾祸转横财": { ja: "闇のヒスイ · 災いを富へ", en: "Night Jade · Curse to Windfall" },
  "遭遇负面惩罚/大凶/受损时反赚横财": {
    ja: "ペナルティ・大凶・損害時に逆に思わぬコインを獲得",
    en: "Converts negative penalties, Great Curses, and losses into Coins",
  },
  "变色石 · 高能奇遇": { ja: "変色石 · 高報酬奇遇", en: "Alexandrite · Wild Encounters" },
  "岛屿事件升级为高波动变色奇遇": {
    ja: "島のイベントが高リターンの変色奇遇にアップグレード",
    en: "Upgrades Island Events into high-stakes Alexandrite encounters",
  },
  "天罚之杖 · 被偷反抢眩晕": { ja: "天罰のつえ · 反撃奪取＆気絶", en: "Staff of Judgment · Counter Stun" },
  "对决被偷袭时反抢最稀有卡并震晕对手（破绽时反杀），旅途推进 +10%": {
    ja: "奇襲を受けた際に相手の最高レアを奪い返し気絶（隙ありで即勝利）、旅路進行 +10%",
    en: "Steals back rarest card & stuns on ambush (KO on opening); Journey +10%",
  },
  "真实之剑 · 无视防壁": { ja: "真実の剣 · 防壁貫通", en: "Sword of Truth · Pierce Wall" },
  "对决进攻无视对手防壁，事件中自动识破假货，旅途推进 +10%": {
    ja: "デュエルで相手の防壁を無視、イベントで偽物を自動看破、旅路進行 +10%",
    en: "Ignores enemy Defensive Wall, spots fakes in events, Journey +10%",
  },
  "圣骑士 · 弹凶 / 反射": { ja: "聖騎士 · 大凶弾き / 反射", en: "Paladin · Ward Curse / Reflect" },
  "反弹风险骰大凶，对决防壁升级为反射": {
    ja: "リスキーダイスの大凶を跳ね返し、デュエルの防壁が反射へ昇格",
    en: "Deflects Risky Dice Great Curses; upgrades Defensive Wall to Reflect",
  },
  "反弹风险骰大凶，对决防壁升级为反射。节奏对决念气上限 +1（3→4）": {
    ja: "リスキーダイスの大凶を跳ね返し、デュエルの防壁が反射へ昇格。リズム対戦のオーラ上限 +1（3→4）",
    en: "Deflects Risky Dice Great Curses; upgrades Defensive Wall to Reflect; Rhythm Duel aura cap +1 (3→4)",
  },
  "替身之铠 · 开局 2 盾": { ja: "身代わりの鎧 · 開幕 2 盾", en: "Sacrifice Armor · 2 Shields" },
  "对决开局自带 2 层免伤念甲防盾，免疫事件盗窃": {
    ja: "デュエル開始時に 2 層の念甲シールド付与、イベント盗難無効",
    en: "Starts duels with 2 damage-negating aura shields; immune to event theft",
  },
  "信念之盾 · 坚牢护赃": { ja: "信念の楯 · 堅牢保護", en: "Shield of Faith · Fortress Loot" },
  "对决免疫左迁且战利品袋全程坚牢不掉，旅途推进 +10%": {
    ja: "左遷無効＆戦利品袋を最後まで堅牢保護、旅路進行 +10%",
    en: "Immune to Relegate; loot pouch locked tight all duel; Journey +10%",
  },
  "大金槌 · 开局震晕": { ja: "不死の大金槌 · 開幕気絶", en: "Eternal Hammer · T1 Stun" },
  "对决开局震晕对手 1 回合且首回合破壁，旅途推进 +10%": {
    ja: "デュエル開幕に相手を 1 ターン気絶＆初手防壁破壊、旅路進行 +10%",
    en: "Stuns rival on Turn 1 and breaks Defensive Wall; Journey +10%",
  },
  "记忆之盔 · 透视底牌": { ja: "記憶の兜 · 手札透視", en: "Memory Helmet · Reveal Hand" },
  "对决开局透视 2 张底牌，遭遇宿敌全明牌": {
    ja: "デュエル開始時に相手の手札 2 枚を透視、宿敵は全手札公開",
    en: "Reveals 2 enemy cards at start, or all cards on a rival rematch",
  },
  "模型王 · 单回合双施法": { ja: "プラキング · 1T 2 連呪文", en: "Plastic King · Double Cast" },
  "对决中每回合可连打 2 张咒语卡": {
    ja: "デュエル中、毎ターン呪文カードを 2 枚連続で発動可能",
    en: "Cast 2 Spell cards back-to-back each duel turn",
  },
  "盗贼之剑 · 稀有双偷": { ja: "盗賊の剣 · レア 2 枚奪取", en: "Bandit's Blade · Dual Rare Steal" },
  "盗贼之剑 · 偷牌锁稀有": { ja: "盗賊の剣 · 最高レア狙撃", en: "Bandit's Blade · Rare Target" },
  "偷牌直取最稀有且单次偷 2 张，旅途推进 +10%": {
    ja: "奪取で相手の最高レアを狙い一度に 2 枚奪取、旅路進行 +10%",
    en: "Targets rarest cards and steals 2 at once; Journey +10%",
  },
  "偷牌直取对手最稀有卡（Lv.3 起偷 2 张），旅途推进 +10%": {
    ja: "奪取で相手の最高レアを直撃（Lv.3 から 2 枚奪取）、旅路進行 +10%",
    en: "Targets opponent's rarest card (steals 2 from Lv.3); Journey +10%",
  },
  "秘密斗篷 · 暗幕 / 必逃": { ja: "秘密のマント · 暗幕 / 必逃", en: "Secret Cape · Curtain / Escape" },
  "对决开局展开 2 回合暗幕且 100% 撤离，旅途推进 +10%": {
    ja: "デュエル開始時に 2 ターン暗幕を展開＆100% 撤退可能、旅路進行 +10%",
    en: "2-turn Blackout Curtain at start, 100% retreat, Journey +10%",
  },
  "对决开局展开 2 回合暗幕且 100% 撤离，旅途推进 +10%。节奏对决每段第 5 招前额外回 1 格念气，每段限一次": {
    ja: "デュエル開始時に 2 ターン暗幕を展開＆100% 撤退可能、旅路進行 +10%。リズム対戦のみ各ラリーの5手目の直前にオーラを追加で1回復（各ラリー1回限り）",
    en: "2-turn Blackout Curtain at start, 100% retreat, Journey +10%; recover 1 extra aura before move 5 of each Rhythm Duel rally",
  },
  "熊猫管家 · 上限+2 / 自动孵蛋": { ja: "メイドパンダ · 上限+2 / 孵化", en: "Panda Maid · Cap +2 / Auto-Egg" },
  "熊猫管家 · 存量上限 +2": { ja: "メイドパンダ · 保管上限 +2", en: "Panda Maid · Storage Cap +2" },
  "储存上限 +2，自动照料全部【奇蛋】提速 ×1.5": {
    ja: "保管上限 +2、すべての【卵】を自動世話して孵化速度 ×1.5",
    en: "+2 storage cap and automatically tends all [Egg] cards at ×1.5 speed",
  },
  "定时产出储存上限 +2，点「代领」一键收取并温养奇蛋": {
    ja: "定時産出の保管上限 +2。「一括受取」で収益回収と卵の温めをまとめて実行",
    en: "+2 storage cap on timed outputs; press Collect All to harvest Coins & warm ready Eggs",
  },
  "详细地图 · 旅途门槛 -20%": { ja: "詳細地図 · 旅路必要量 -20%", en: "Detailed Map · Journey -20%" },
  "岛屿旅途所需进度降低 20%": {
    ja: "島の旅路イベント発動に必要なゲージ量を 20% 軽減",
    en: "Lowers the progress required to trigger Island Journeys by 20%",
  },
  "支配者邀请 · 88 折": { ja: "支配者の招待 · 12%OFF", en: "Ruler's Invitation · 12% Off" },
  "全店额外 88 折，利梅罗支配者问答大会享 1 次答错豁免换题": {
    ja: "全店追加 12%OFF、リメイロ支配者クイズで誤答免除＆問題差し替え 1 回",
    en: "Extra 12% off all shop packs & 1 Royal Exemption (fresh question) in the Limeiro Ruler's Quiz",
  },
  "全店额外 88 折并解锁利梅罗城堡问答奇遇": {
    ja: "全店追加 12%OFF、リメイロ城のクイズ奇遇を解放",
    en: "Extra 12% off all shop packs & unlocks the Limeiro Castle Quiz",
  },
  "不招财猫 · 异画 ×1.45": { ja: "招かない猫 · フルアート ×1.45", en: "Non-Beckoning Cat · Art ×1.45" },
  "金币 -15%，全幅异画率 ×1.45": {
    ja: "コイン収益 -15%、フルアート出現率 ×1.45",
    en: "Coins -15%, Full Art rate ×1.45",
  },
  "神圣金旗 · 胜战金币+25%": { ja: "聖なる黄金旗 · 勝利コイン+25%", en: "Holy Golden Flag · Duel Coins +25%" },
  "对决获胜金币加成 +25%，旅途推进 +10%": {
    ja: "デュエル勝利コイン +25%、旅路進行 +10%",
    en: "+25% duel victory Coins and +10% Journey progress",
  },
  "荣耀白枪 · 静音破壁": { ja: "栄光の白槍 · 無音破壁", en: "White Spear · Silent Pierce" },
  "对决首回合进攻必破防壁且首偷不加警戒，旅途推进 +10%": {
    ja: "デュエル初手攻撃で必ず防壁破壊＆初回奪取で警戒増加なし、旅路進行 +10%",
    en: "Turn-1 attack always breaks Wall, first steal adds 0 alert; Journey +10%",
  },

  // Runtime statuses & widget labels
  "运转中": { ja: "稼働中", en: "Running" },
  "在回收屋恢复中": { ja: "リサイクルルームで修理中", en: "Repairing in Recycling Room" },
  "对决中才能使用": { ja: "デュエル中のみ使用可能", en: "Usable only during Duels" },
  "已用空，可放回收屋恢复": { ja: "空になりました（リサイクルルームで修理可）", en: "Depleted—repair in Recycling Room" },
  "恢复中": { ja: "修理中", en: "Repairing" },
  "待恢复": { ja: "要修理", en: "Needs Repair" },
  "本档永久减页次数已用完": { ja: "このセーブの永久ページ削減枠を使い切りました", en: "Permanent page-slim limit reached on this save" },
  "旧版瘦身效果仍在生效，等待失效": { ja: "旧版の減ページ効果が有効中です（終了待ち）", en: "Legacy slim effect still active; awaiting expiry" },
  "已用完": { ja: "使用上限", en: "Maxed Out" },
  "空瓶（0/1），可放回收屋缓慢恢复": { ja: "空瓶（0/1）· リサイクルルームでゆっくり修理可能", en: "Empty bottle (0/1)—repair slowly in Recycling Room" },
  "孕育完成": { ja: "誕生準備完了", en: "Ready to Birth" },
  "孕育完成，可诞下稀有卡": { ja: "孕育完了！レア指定カードを生み出せます", en: "Ready! Deliver a rare A/S Specified card" },
  "秘石正在孕育": { ja: "身重の石がゆっくりと孕育中", en: "The stone is gestating..." },
  "孕育中": { ja: "孕育中", en: "Gestating" },
  "已破壳，祝福常驻生效": { ja: "孵化済み · 祝福が常時発動中", en: "Hatched · Blessing permanently active" },
  "已觉醒": { ja: "覚醒済み", en: "Awakened" },
  "觉醒": { ja: "覚醒", en: "Awakened" },
  "蛋壳裂开了，可以破壳！": { ja: "殻が割れました！孵化できます！", en: "The shell is cracking—ready to hatch!" },
  "破壳": { ja: "孵化", en: "Hatch" },
  "就绪": { ja: "準備完了", en: "Ready" },
  "蓄满了，可以使用": { ja: "チャージ満タン！発動できます", en: "Fully charged and ready to use" },
  "正在慢慢蓄力": { ja: "ゆっくりチャージ中", en: "Charging steadily..." },
  "修理中": { ja: "修理中", en: "Repairing" },
  "关门修理中，别偷看": { ja: "扉を閉めて修理中…絶対に覗かないで", en: "Repairing behind closed doors—do not peek" },
  "查看进度": { ja: "進捗確認", en: "Check Status" },
  "完工": { ja: "完了", en: "Done" },
  "修好了，开门验收": { ja: "修理完了！扉を開けて受け取ろう", en: "Repaired! Open the door to claim" },
  "验收": { ja: "検収", en: "Collect" },
  "空闲": { ja: "待機中", en: "Idle" },
  "放入用过的消耗卡修满": { ja: "減った消耗カードを入れて全回復", en: "Place a used consumable inside to restore it" },
  "运送中": { ja: "配送中", en: "In Transit" },
  "预约的卡正在送来": { ja: "予約したカードを配送中です", en: "Your reserved card is on the way" },
  "已到货": { ja: "到着済み", en: "Arrived" },
  "可预约": { ja: "予約可能", en: "Available" },
  "预约一张想要的卡": { ja: "欲しいカードを 1 枚予約する", en: "Reserve a card you want" },
  "温泉开放中，更易出全幅异画": { ja: "開湯中！フルアートが出やすくなっています", en: "Hot Spring open—Full Art rate boosted!" },
  "温泉满了，可以开启": { ja: "湯気が満タン！開湯できます", en: "Hot Spring full—ready to open!" },
  "温泉蓄热中": { ja: "温泉を温め中…", en: "Heating the spring..." },
  "泡汤中": { ja: "入浴中", en: "Active" },
  "已领": { ja: "受取済", en: "Claimed" },
  "0–7 点": { ja: "0–7時", en: "0–7 AM" },
  "筹码回补中": { ja: "ダイス回数を回復中", en: "Recharging rolls..." },
  "独自出战，储量上限提高": { ja: "単独編成中 · 保管上限アップ", en: "Slotted solo—storage cap increased" },
  "存满了，快领取": { ja: "満タンです！受け取りましょう", en: "Full! Claim your Coins now" },
  "正在攒第一份": { ja: "最初の 1 回分を蓄積中", en: "Accruing first batch..." },
  "陈酿满阶，最值钱": { ja: "最高熟成！今が一番の高値", en: "Peak vintage—maximum value!" },
  "新酒入坛中": { ja: "新酒を仕込み中…", en: "Fermenting fresh vintage..." },
  "空塘，先放鱼苗": { ja: "空の池です。まず稚魚を放ちましょう", en: "Pond is empty—stock fry first" },
  "鱼苗尚未繁殖，暂不可捕捞": { ja: "稚魚がまだ増えていません", en: "Fry have not multiplied yet" },
  "投放鱼苗": { ja: "稚魚を放つ", en: "Stock Fry" },
  "捕捞鱼群": { ja: "魚を収穫", en: "Harvest Fish" },
  "水壶满了，可以倾倒": { ja: "満水になりました！注げます", en: "Pitcher is full—ready to pour!" },
  "清泉蓄水中": { ja: "清水を貯めています…", en: "Filling with spring water..." },
  "新章写好了，可以翻开": { ja: "新章が完成！ページを開けます", en: "New chapter written—ready to open!" },
  "下一章书写中": { ja: "次の章を執筆中…", en: "Writing the next chapter..." },
  "上课中，买包 9 折": { ja: "授業中 · パック購入 10%OFF", en: "In session · 10% off packs" },
  "学时够了，可以开课": { ja: "学習時間が貯まりました！開講できます", en: "Enough study time—ready to start class!" },
  "积攒学时中": { ja: "学習時間を蓄積中…", en: "Banking study minutes..." },
  "待返奖": { ja: "還元待ち", en: "Pending" },
  "罢工": { ja: "サボり中", en: "Stalled" },
  "待挪位": { ja: "移動待ち", en: "Move Slot" },
  "流浪金已攒下，共用额度暂时不足": { ja: "流浪コイン蓄積済み（共用受取枠が一時不足）", en: "Roaming Coins banked; shared payout budget temporarily low" },
  "待太久罢工了，挪个位置": { ja: "同じ場所に長居してサボり中。位置を動かそう", en: "Restless from staying put—move it to another slot" },
  "挪位置、跑旅途来攒金；领取不推进旅途": { ja: "位置替えと旅路で貯金。受取で旅路は進みません", en: "Move slots & run journeys to build Coins; claiming won't advance Journey" },
  "还没有怨气": { ja: "まだ恨みは溜まっていません", en: "No Grudge built up yet" },
  "可加速": { ja: "加速可", en: "Boost Ready" },
  "可为大天使加速一半": { ja: "大天使の息吹のチャージを 50% 加速可能", en: "Can speed up Angel's Breath by 50%" },
  "集齐 3 张换大天使": { ja: "3 枚集めると大天使の息吹と交換可能", en: "Collect 3 copies to trade for Angel's Breath" },
  "待命": { ja: "スタンバイ", en: "Standby" },
  "注入燃料": { ja: "給油する", en: "Add Fuel" },
  "隐藏彩蛋：背包里的「汽油」正好能发动模型王！": {
    ja: "隠し要素：所持中の「ガソリン」でプラキングのエンジンが始動できる！",
    en: "Hidden Easter Egg: Your \"Gasoline\" can fire up Plastic King's engine!",
  },
  "对决每回合可连施 2 张咒语（燃料另购）": {
    ja: "デュエルで毎ターン呪文を 2 連発可能（ガソリン別売）",
    en: "Cast 2 spells per turn in duels (gasoline sold separately)",
  },
  "银盆满了，可以兑换": { ja: "銀皿が満タン！交換できます", en: "Silver bowl is full—ready to redeem!" },
  "重复卡在炼成白银": { ja: "重複カードを銀へ精錬中…", en: "Refining duplicates into silver..." },
  "鳞粉满了，可以挥撒": { ja: "鱗粉が満タン！散布できます", en: "Powder full—ready to scatter!" },
  "购包会按卡包阶梯攒鳞粉": { ja: "パック購入のランクに応じて鱗粉が貯まります", en: "Buying packs builds powder by pack tier" },
  "集满 16 章，可撕 6 折券": { ja: "16 印達成！40%OFF 券を切り取れます", en: "16 stamps full—tear a 40% Off voucher!" },
  "买包会按卡包阶梯盖章": { ja: "パック購入のランクに応じてスタンプを押印", en: "Buying packs earns stamps by pack tier" },
  "退税已记录，共用额度暂时不足": { ja: "還付額は記録済み（共用受取枠が一時不足）", en: "Rebate recorded; shared payout budget temporarily low" },
  "退税小数已保留，攒够一枚再领": { ja: "端数は繰越保存中。1 コイン貯まったら受取可能", en: "Fractional rebate saved—claim once it reaches 1 full Coin" },
  "买包会攒退税": { ja: "パック購入で還付コインが貯まります", en: "Buying packs accumulates Coin rebates" },
  "还没选模仿对象": { ja: "模倣対象がまだ選ばれていません", en: "No mimic target selected yet" },
  "随时可以剪": { ja: "いつでも除外カードを編集可能", en: "Snip or restore cards anytime" },
  "冷却": { ja: "クールダウン", en: "Cooldown" },
  "准备好了，可以发动": { ja: "準備完了！発動できます", en: "Ready to activate!" },
  "暂无待领产出，可直接领管家小费": {
    ja: "回収待ちの収益はありません（執事チップのみ受取可）",
    en: "No outputs ready—collect maid tip Coins now",
  },
  "冷却中": { ja: "クールダウン中", en: "On Cooldown" },
  "页数不足，调整出战页后恢复": { ja: "ページ不足のため休止中。編成調整で復帰します", en: "Paused (over page cap)—adjust Book! pages to reactivate" },
  "超页": { ja: "ページ超過", en: "Over Cap" },

  // Widget interaction responses & error messages
  "未知的集卡册卡片": { ja: "不明な Book! カードです", en: "Unknown Book! widget card." },
  "已用空·可送回收屋": { ja: "空 · リサイクルルームへ", en: "Empty · Repairable" },
  "请先将这张卡放入 Book! 工作台。": { ja: "先にこのカードを Book! ワークベンチへ編成してください。", en: "Place this card into your Book! Workbench first." },
  "这张卡超出 Book! 页数，调整出战页后才能发动。": {
    ja: "このカードは Book! のページ上限を超えています。編成を調整してから発動してください。",
    en: "This card exceeds your Book! page limit. Adjust your active pages to use it.",
  },
  "怀孕之石仍在孕育蓄力中，请耐心等待蓄满。": {
    ja: "身重の石はまだ孕育中です。満タンまでお待ちください。",
    en: "Pregnancy Stones are still gestating—wait until fully charged.",
  },
  "破壳觉醒!": { ja: "孵化覚醒！", en: "Hatched!" },
  "神隐之洞蓄力尚未完成。": { ja: "神隠しの洞はまだチャージが完了していません。", en: "Spirited Away Hollow is not fully charged yet." },
  "请选择一张拥有 Book! 词条的已收录卡牌投入神隐之洞。": {
    ja: "Book! 効果を持つ収録済みカードを 1 枚選んで神隠しの洞へ入れてください。",
    en: "Select an owned Book!-eligible card to place into Spirited Away Hollow.",
  },
  "黄金辞典蓄力尚未完成。": { ja: "黄金辞典はまだチャージが完了していません。", en: "Golden Dictionary is not fully charged yet." },
  "请选择一张源卡牌与一张不同的目标卡牌。": {
    ja: "継承元カードと異なる継承先カードをそれぞれ選択してください。",
    en: "Please select a source card and a different target card.",
  },
  "目标卡牌不具备 Book! 词条槽位。": { ja: "対象カードには Book! サブ効果枠がありません。", en: "Target card does not have Book! Sub-Affix slots." },
  "不能销毁「黄金辞典」自身作为源卡牌。": {
    ja: "「黄金辞典」自身を継承元として消滅させることはできません。",
    en: "Cannot sacrifice \"Golden Dictionary\" itself as the source card.",
  },
  "「脱拉A梦」是岛屿启程伙伴，不能被销毁！": {
    ja: "「トラエモン」は旅立ちの相棒のため消滅させられません！",
    en: "\"Toraemon\" is your starter companion and cannot be sacrificed!",
  },
  "该卡牌正在回收屋修复中，无法销毁。": {
    ja: "そのカードはリサイクルルームで修理中のため消滅させられません。",
    en: "That card is locked in the Recycling Room and cannot be sacrificed.",
  },
  "源卡牌没有可转移的非专属副词条。": {
    ja: "継承元カードに移せるサブ効果がありません。",
    en: "The source card has no transferable Sub-Affixes.",
  },
  "未持有该源卡牌。": { ja: "指定された継承元カードを所持していません。", en: "You do not own that source card." },
  "词条传承成功": { ja: "サブ効果継承成功", en: "Sub-Affix Transferred" },
  "大天使的气息仍在凝聚圣光中（可用 102 兑换券加速 50%）。": {
    ja: "大天使の息吹はまだ聖光を溜めています（102 引き換え券で 50% 加速可能）。",
    en: "Angel's Breath is still gathering light (use 102 Voucher to speed up +50%).",
  },
  "请选择一张已收录的普通卡牌进行全幅点化。": {
    ja: "フルアートへ昇華する収録済みの通常カードを 1 枚選んでください。",
    en: "Select an owned normal card to bless into Full Art.",
  },
  "点化全幅异画!": { ja: "フルアート昇華！", en: "Full Art Blessed!" },
  "预约卡牌尚未送达。": { ja: "予約カードはまだ到着していません。", en: "Your reserved card has not arrived yet." },
  "当前已有预约正在派送中，请等待签收后再预约下一张。": {
    ja: "すでに別の予約カードが配送中です。受け取ってから次を予約してください。",
    en: "A reservation is already in transit—claim it before placing another.",
  },
  "强制预约券只能预约常规非 S / SS 卡牌。": {
    ja: "強制予約券は通常の S・SS ランク以外のカードのみ予約できます。",
    en: "Pre-Order Vouchers can only reserve regular cards below S / SS rank.",
  },
  "往返明信片邮路仍在准备中。": { ja: "往復葉書はただいま郵送準備中です。", en: "Double Postcard is still preparing its next delivery." },
  "请选择一张可寄出的多余重复卡（不可寄出脱拉A梦或修复中耗材）。": {
    ja: "投函できる重複カードを 1 枚選んでください（トラエモンや修理中カードは不可）。",
    en: "Choose an eligible extra duplicate card to mail (excludes Toraemon and repairing items).",
  },
  "仅可寄出持有至少 2 张的重复卡牌，避免误清空收藏。": {
    ja: "コレクション保護のため、2 枚以上所持している重複カードのみ投函できます。",
    en: "Only cards with at least 2 copies can be mailed, keeping your collection safe.",
  },
  "回收屋仍在闭门修复中，切勿提前偷看！": {
    ja: "リサイクルルームは扉を閉めて修理中です。まだ開けないでください！",
    en: "The Recycling Room is still repairing—do not open the door early!",
  },
  "耗材恢复完成!": { ja: "消耗カード修理完了！", en: "Consumable Restored!" },
  "请放入一张已持有且有损耗或已用空的【消耗】类卡牌。": {
    ja: "使用済みまたは空になった所持済みの【消耗】カードを入れてください。",
    en: "Insert an owned [Consumable] card that has used or empty charges.",
  },
  "该消耗卡当前完好无损，无需恢复。": {
    ja: "その消耗カードは満タンのため修理の必要はありません。",
    en: "That consumable is already at full capacity and needs no repair.",
  },
  "闭门恢复中": { ja: "閉扉修理中", en: "Repair Started" },
  "即兴书仍在自动书写下一章故事。": {
    ja: "アドリブブックは次の章を自動執筆中です。",
    en: "Tome of a Thousand Tales is still writing the next chapter.",
  },
  "翻开即兴书新的一页，立刻触发一场额外随机奇遇！": {
    ja: "アドリブブックの新章を開き、追加のランダム奇遇イベントを即発生！",
    en: "Opened a fresh page of Tome of a Thousand Tales—bonus Island Event triggered!",
  },
  "额外随机事件!": { ja: "追加イベント発生！", en: "Bonus Event!" },
  "掌上飞龙巡空振翅，当前暂无冷却中的短周期卡片。": {
    ja: "手乗りドラゴンが旋回しましたが、現在クールダウン中の短周期カードがありません。",
    en: "Miniature Dragon circled overhead, but no short-cycle cards are currently on cooldown.",
  },
  "请选择 Book! 中另一张出战被动卡作为拟态目标。": {
    ja: "Book! 内の他のパッシブ編成カード 1 枚を模倣対象に選んでください。",
    en: "Select another active passive card in your Book! to mimic.",
  },
  "变色龙猫只能复制被动/光环类卡牌，不能复制工作台卡牌。": {
    ja: "カメレオンキャットはパッシブ／オーラ系カードのみコピー可能で、作業台カードは対象外です。",
    en: "Chameleon Cat can only copy passive/aura cards, not workbench cards.",
  },
  "请选择 Book! 中另一张出战卡牌作为拟态目标。": {
    ja: "Book! 内の他の編成カード 1 枚を模倣対象に選んでください。",
    en: "Select another active card in your Book! to mimic.",
  },
  "请选择要剔除或恢复的卡牌。": {
    ja: "除外または復帰させるカードを選択してください。",
    en: "Select a card to banish from or restore to the pull pool.",
  },
  "涌水之壶尚未蓄满 1440L。": { ja: "湧き水の壺はまだ 1440L に達していません。", en: "Pitcher of Eternal Water has not filled to 1440L yet." },
  "倾倒 1440L 清泉，当前暂无可加速的短周期秘宝（长蓄力圣殿与奇蛋不受影响）。": {
    ja: "1440L の清水を注ぎましたが、加速できる短周期カードがありません（長周期・卵は対象外）。",
    en: "Poured 1440L of spring water, but no short-cycle cards could be accelerated (sanctuaries & eggs unaffected).",
  },
  "短周期冷却缩半!": { ja: "短周期 CD 半減！", en: "Short CDs Halved!" },
  "凤蝶鳞粉 · 下包必 S+ 词条": { ja: "アゲハ鱗粉 · 次パック S+ 確定", en: "Butterfly Dust · Guaranteed S+ Affix" },
  "下一包必觉醒 1 条 S 或 SS 副词条": {
    ja: "次のパックで S または SS サブ効果が 1 つ確定覚醒",
    en: "Next pack guarantees 1 S or SS Sub-Affix awakening",
  },
  "挥撒千年凤蝶鳞粉：下一包必出 S / SS 副词条！": {
    ja: "千年アゲハの鱗粉を散布：次のパックで S / SS サブ効果が確定出現！",
    en: "Scattered Millennium Butterfly dust: next pack guarantees an S / SS Sub-Affix!",
  },
  "下包必 S+ 词条": { ja: "次パック S+ 確定", en: "Next Pack S+ Affix" },
  "回数券 · 下包 6 折": { ja: "回数券 · 次パック 40%OFF", en: "V.I.P. Pass · Next Pack 40% Off" },
  "下一次购买卡包享 6 折特权": { ja: "次回のパック購入が 40%OFF", en: "40% off your next pack purchase" },
  "撕下万用通行回数券：下一次买包直接享受 6 折特惠！": {
    ja: "顔パス回数券を切り取り：次のパック購入が 40%OFF になります！",
    en: "Tore a Book of V.I.P. Passes ticket: 40% off your next pack!",
  },
  "下包 6 折!": { ja: "次パック 40%OFF！", en: "Next Pack 40% Off!" },
  "外语学时 · 9折 / 事件+35%": { ja: "外語授業 · 10%OFF / 報酬+35%", en: "Language Class · 10% Off / Events +35%" },
  "已存学时不足 5 分钟，请稍后再启动计时器。": {
    ja: "蓄積した学習時間が 5 分未満です。もう少し貯めてから開始してください。",
    en: "Less than 5 study minutes banked—wait a bit longer before starting the timer.",
  },
  "模型王目前缺少合适燃料，尚无法发动引擎。": {
    ja: "プラキングには適切な燃料が足りず、まだエンジンを始動できません。",
    en: "Plastic King lacks proper fuel and cannot start its engine yet.",
  },
  "隐藏彩蛋触发！将「14170 汽油」注入「091 模型王」，一比一跑车引擎轰鸣，旅途进度直冲 +200！": {
    ja: "隠し要素発動！「14170 ガソリン」を「091 プラキング」に給油し、実物大スポーツカーが爆走！旅路進行 +200！",
    en: "Hidden Easter Egg! Poured \"14170 Gasoline\" into \"091 Plastic King\"—the 1:1 sports car roars ahead for +200 Journey!",
  },
  "彩蛋飙车 +200 旅途!": { ja: "隠し爆走 +200 旅路！", en: "Joyride +200 Journey!" },
  "没有可用的兑换券。": { ja: "使用できる引き換え券がありません。", en: "No Vouchers available to use." },
  "消耗 1 张兑换券，大天使的气息点化蓄力瞬间推进 +50%！": {
    ja: "引き換え券を 1 枚消費し、大天使の息吹のチャージが一気に +50% 進行！",
    en: "Spent 1 Voucher—Angel's Breath charge surged ahead by +50%!",
  },
  "大天使 +50%": { ja: "大天使 +50%", en: "Angel's Breath +50%" },
  "3 张兑换券共鸣绽放，成功兑换 SS 奇迹卡「017 大天使的气息」！": {
    ja: "3 枚の引き換え券が共鳴し、SS 奇跡カード「017 大天使の息吹」を獲得！",
    en: "3 Vouchers resonated in light—redeemed SS miracle card \"017 Angel's Breath\"!",
  },
  "兑换大天使的气息!": { ja: "大天使の息吹を獲得！", en: "Angel's Breath Claimed!" },
  "至少需要 10 金币向复仇商店加码怨气。": {
    ja: "仕返し商店で恨みを積むには 10 コイン以上必要です。",
    en: "You need at least 10 Coins to fuel Grudge at the Revenge Shop.",
  },
  "返奖记录已保留，付费买包后可继续领取": {
    ja: "還元記録は保持されています。有料パック購入後に引き続き受け取れます",
    en: "Rebate balance preserved—open a paid pack to continue claiming",
  },
  "流浪的红宝石暂无可领金币，挪动格位并触发事件即可爆金！": {
    ja: "さまようルビーに受取可能なコインがありません。スロット移動とイベントで貯まります！",
    en: "Roaming Ruby has no Coins ready yet—swap its slot and run events to build payouts!",
  },
  "请选择一张多余的重复卡牌投喂千里眼之蛇。": {
    ja: "千里眼の蛇に与える余剰の重複カードを 1 枚選んでください。",
    en: "Choose an extra duplicate card to feed to Clairvoyant Snake.",
  },
  "仅可投喂至少持有 2 张的重复卡牌。": {
    ja: "2 枚以上所持している重複カードのみ与えられます。",
    en: "Only cards with at least 2 copies can be fed.",
  },
  "白银半价券 · 下包 5 折": { ja: "銀の半額券 · 次パック 50%OFF", en: "Silver Voucher · Next Pack 50% Off" },
  "下一次购包享 5 折半价特惠": { ja: "次回のパック購入が半額（50%OFF）", en: "50% off your next pack purchase" },
  "银犬摇尾炼出纯银印记：下一包直接半价 5 折！": {
    ja: "シルバードッグが純銀の印を精錬：次のパックが半額 50%OFF！",
    en: "Silver Dog forged a pure silver seal: 50% off your next pack!",
  },
  "下包半价!": { ja: "次パック半額！", en: "Next Pack 50% Off!" },
  "整形机器已损坏！请使用「1034 净化」咒语一键修复。": {
    ja: "整形マシーンが故障中！「1034 浄化（ピュリファイ）」の呪文で修理してください。",
    en: "The Surgery Machine is broken! Cast \"1034 Purify\" to repair it instantly.",
  },
  "请选择一张拥有 Book! 词条的卡牌进入整形手术室。": {
    ja: "Book! サブ効果枠のあるカードを 1 枚選んで施術室へ入れてください。",
    en: "Select a Book!-eligible card to enter the surgery chamber.",
  },
  "轰隆！触发 1% 机器损坏，需用「1034 净化」修复！": {
    ja: "ドカン！1% の確率でマシーン故障！「1034 浄化（ピュリファイ）」で修理が必要です！",
    en: "KABOOM! Hit the 1% machine breakdown—repair it with \"1034 Purify\"!",
  },
  "哎呀！触发 5% 手术失手，贴上了滑稽纱布，下次再来吧。": {
    ja: "おっと！5% の確率で施術ミス！コミカルな包帯を貼られました。また次回どうぞ。",
    en: "Oops! Hit the 5% surgical mishap—patched up with comical bandages. Better luck next time!",
  },
  "任性魔神打了个响指，赐下 1 张稀有包券！": {
    ja: "きまぐれ魔人が指を鳴らし、レアパック券を 1 枚授けた！",
    en: "Fickle Genie snapped its fingers and granted 1 Rare Pack voucher!",
  },
  "稀有包券 ×1": { ja: "レアパック券 ×1", en: "Rare Pack Voucher ×1" },
  "常规图鉴与对应全幅异画均已集齐（剩余限定卡需通过岛屿奇遇获取），请改选稀有包券或财富金币。": {
    ja: "通常図鑑と対応フルアートはすべて収集済みです（残る限定カードは島の奇遇で獲得）。レアパック券かコインをお選びください。",
    en: "All regular cards and their Full Arts are already collected (remaining exclusives drop from Island Events). Choose a Rare Pack voucher or Coins instead.",
  },
  "投币式体检需要投入 10 金币。": { ja: "コイン式健康診断には 10 コインが必要です。", en: "Instant Checkup requires 10 Coins." },
  "药水": { ja: "薬アイテム", en: "Potion" },
  "营养成长 +1": { ja: "栄養成長 +1", en: "Nutrient Growth +1" },
  "虚拟餐厅享完大餐，探索营养剂推进 +35 旅途进度！": {
    ja: "バーチャルレストランで満腹！探索用サプリで旅路進行 +35！",
    en: "Finished a feast at Virtual Restaurant—explorer supplement advances Journey by +35!",
  },
  "旅途 +35": { ja: "旅路 +35", en: "Journey +35" },
  "营养加速 · 产速 +30%": { ja: "栄養ブースト · 産速 +30%", en: "Nutrient Rush · Speed +30%" },
  "15 分钟内全场卡片产速 +30%": { ja: "15分間、全カードの産出速度 +30%", en: "+30% card production speed for 15 min" },
  "虚拟餐厅享完大餐，15 分钟全场产速 +30%！": {
    ja: "バーチャルレストランで満腹！15分間、全カードの産出速度 +30%！",
    en: "Finished a feast at Virtual Restaurant—+30% production speed for 15 minutes!",
  },
  "产速 +30%": { ja: "産速 +30%", en: "Speed +30%" },
  "请选择 Book! 中一张短周期秘宝卡进行立体拍摄。": {
    ja: "立体撮影する短周期アイテムカードを Book! から 1 枚選んでください。",
    en: "Select a short-cycle item card in your Book! to photograph.",
  },
  "美酒尚未发酵出第一阶。": { ja: "まだ 1 段階目の発酵が終わっていません。", en: "The liquor has not finished fermenting Stage 1 yet." },
  "满阶旅途 +25": { ja: "満熟成旅路 +25", en: "Peak Vintage Journey +25" },
  "鱼塘里已有鱼群，请先捕捞后再投放新鱼苗。": {
    ja: "池にはすでに魚がいます。先に収穫してから新しい稚魚を放ってください。",
    en: "The pond already has fish—harvest them before stocking new fry.",
  },
  "已向不可思议之池投放首批鱼苗（2 尾），静待成倍繁殖！": {
    ja: "不思議ヶ池に最初の稚魚（2 匹）を放流しました。増殖をお楽しみに！",
    en: "Stocked Mystery Pond with 2 starter fry—wait for them to multiply!",
  },
  "投放 2 尾鱼苗": { ja: "稚魚 2 匹を放流", en: "Stocked 2 Fry" },
  "鱼苗尚未繁殖，至少再等待一轮后才能捕捞。": {
    ja: "稚魚がまだ繁殖していません。あと 1 サイクル以上待ってから収穫してください。",
    en: "The fry have not multiplied yet—wait at least one cycle before harvesting.",
  },
  "护手暂无可领退税，买包会自动沉淀。": {
    ja: "税務長の籠手に還付コインがありません。パック購入で自動的に貯まります。",
    en: "No Coin rebate ready yet—buying packs automatically accrues rebates.",
  },
  "护手退税尚未积到整枚金币，请稍后再领。": {
    ja: "還付額がまだ 1 コインに達していません。もう少し貯まってからお受け取りください。",
    en: "Rebate has not reached 1 full Coin yet—check back after more pack purchases.",
  },
  "产出仍在积蓄中，请稍候领取。": {
    ja: "収益はまだ蓄積中です。少し待ってからお受け取りください。",
    en: "Output is still accruing—check back shortly to claim.",
  },
  "基础包券 ×1": { ja: "ベーシックパック券 ×1", en: "Basic Pack Voucher ×1" },
  "满树金果额外掉落基础包券 ×1！": {
    ja: "満樹の黄金果実からベーシックパック券 ×1 が追加ドロップ！",
    en: "A full harvest dropped a bonus Basic Pack Voucher ×1!",
  },
  "召唤美的绿宝石共鸣全幅异画，获赠稀有包券 ×1！": {
    ja: "美を呼ぶエメラルドがフルアートに共鳴し、レアパック券 ×1 を獲得！",
    en: "Beauty Magnet Emerald resonated with your Full Art pull—awarded Rare Pack Voucher ×1!",
  },
  "变色龙猫拟态召唤美的绿宝石，额外获赠稀有包券 ×1！": {
    ja: "カメレオンキャットが美を呼ぶエメラルドを模倣し、さらにレアパック券 ×1 を獲得！",
    en: "Chameleon Cat mimicked Beauty Magnet Emerald—awarded an extra Rare Pack Voucher ×1!",
  },
  "幸运女神雕像微笑：幸运值暴涨 +25！": {
    ja: "幸運の女神像が微笑み、奇運が一気に +25 上昇！",
    en: "The Statue of Lady Luck smiles: Luck surges by +25!",
  },
  "变色龙猫拟态幸运女神雕像：幸运值再涨 +25！": {
    ja: "カメレオンキャットが幸運の女神像を模倣し、奇運がさらに +25 上昇！",
    en: "Chameleon Cat mimicked Statue of Lady Luck: Luck surges by another +25!",
  },

  // =========================================================================
  // 6. src/widgets/widget-presentation.ts — Instruments, Ribbons, Luck Tiers
  // =========================================================================
  "章": { ja: "印", en: "stamps" },
  "层": { ja: "層", en: "stacks" },
  "份": { ja: "回分", en: "chg" },
  "张": { ja: "枚", en: "cards" },
  "分": { ja: "分", en: "min" },
  "阶": { ja: "段階", en: "tier" },
  "尾": { ja: "匹", en: "fish" },
  "次": { ja: "回", en: "uses" },
  "卡": { ja: "カード", en: "card" },
  "可掷骰": { ja: "ダイス可", en: "Roll Ready" },
  "可破壳": { ja: "孵化可能", en: "Hatch Ready" },
  "可温养": { ja: "温め可能", en: "Warm Ready" },
  "可诞下": { ja: "誕生可能", en: "Deliver Now" },
  "可领取": { ja: "受取可能", en: "Claim Now" },
  "可发动": { ja: "発動可能", en: "Ready" },
  "后回补 1 次": { ja: "後に+1回", en: "until +1 roll" },
  "后到货": { ja: "後に到着", en: "until arrival" },
  "后就绪": { ja: "後に準備完了", en: "until ready" },
  "后修好": { ja: "後に修理完了", en: "until repaired" },
  "后蓄满": { ja: "後に満充電", en: "until full" },
  "后再攒 1 份": { ja: "後に+1回分", en: "to next batch" },
  "后攒好 1 份": { ja: "後に1回分", en: "to 1st batch" },
  "后升 1 阶": { ja: "後に+1段階", en: "to next stage" },
  "对决中用": { ja: "デュエル専用", en: "Duel Only" },
  "微运初聚": { ja: "微運の兆し", en: "Faint Fortune" },
  "好运刚开始积攒": { ja: "小さな幸運が貯まり始めた", en: "Good luck is just beginning to gather" },
  "气运渐盛": { ja: "気運の高まり", en: "Rising Luck" },
  "存折页间泛起微光": { ja: "通帳のページからほのかな光", en: "A soft gleam rises from the bankbook pages" },
  "鸿运将至": { ja: "強運の予感", en: "Surging Fortune" },
  "稀世卡片的气息近在咫尺": { ja: "稀少なカードの気配がすぐそこに", en: "The aura of a rare card is right around the corner" },
  "大吉降临": { ja: "大吉到来", en: "Great Luck Ready" },
  "下次拆包必现 A 级以上或全幅异画": {
    ja: "次のパックで A ランク以上またはフルアート確定",
    en: "Next pack guarantees A-rank or higher, or a Full Art card",
  },
  "奇运积蓄 · 微运初聚": { ja: "奇運ゲージ · 微運の兆し", en: "Luck Reserve · Faint Fortune" },
  "奇运积蓄 · 气运渐盛": { ja: "奇運ゲージ · 気運の高まり", en: "Luck Reserve · Rising Luck" },
  "奇运积蓄 · 鸿运将至": { ja: "奇運ゲージ · 強運の予感", en: "Luck Reserve · Surging Fortune" },
  "奇运积蓄 · 大吉降临": { ja: "奇運ゲージ · 大吉到来", en: "Luck Reserve · Great Luck Ready" },

  // =========================================================================
  // 7. src/utils/island-collections.js — 16 Island Lore Collections
  // =========================================================================
  "掌中的梦想": { ja: "手のひらの夢", en: "Dreams in Your Palm" },
  "每天捧上三个小时。蛋壳里住着的，是你想成为的那个人。": {
    ja: "毎日3時間、両手で温める。殻の中で眠っているのは、いつか君がなりたい自分だ。",
    en: "Hold it warm for three hours a day. Inside the shell sleeps the person you dream of becoming.",
  },
  "今天手心里只有一颗蛋。把它捂暖，也许有一天你会站在赛场上。": {
    ja: "今、手のひらにあるのは小さな卵ひとつ。温め続ければ、いつか晴れの舞台に立てるかもしれない。",
    en: "Today you hold only an egg. Keep it warm, and one day you may step onto the arena floor.",
  },
  "还画不出心里的那幅画？把想画它的心意留给这颗蛋。": {
    ja: "心の絵がまだ描けなくてもいい。描きたいという想いごと、この卵に託してみよう。",
    en: "Can't paint the vision in your heart yet? Pour that longing into this egg.",
  },
  "想让大家听见的主张有很多。今天，先把这颗蛋捧稳。": {
    ja: "世に届けたい主張はたくさんある。まずは今日、この卵を両手でしっかり抱こう。",
    en: "You have so much to say to the world. Today, start by holding this egg steady.",
  },
  "演奏会还早，手心已经能为第一个音符留出位置。": {
    ja: "演奏会はまだ先でも、手のひらには最初のひと音を迎える余白ができている。",
    en: "The concert hall is still far away, yet your palm already makes room for the first note.",
  },
  "在真正摸到操纵杆之前，飞行员的梦刚好装得进手掌。": {
    ja: "操縦桿を握るその日まで、大空への夢はちょうど手のひらに収まる。",
    en: "Before your hands ever touch a flight stick, a pilot's dream fits right in your palm.",
  },
  "还没有人读过你的书。这颗小小的蛋，已经替你留住了动笔的念头。": {
    ja: "まだ誰も君の本を読んではいない。それでも小さな卵が、書き始める想いを守っている。",
    en: "No one has read your book yet—still, this tiny egg keeps your spark to write alive.",
  },
  "赌徒第一场要赌的，是自己能不能每天把这颗蛋捂暖。": {
    ja: "ギャンブラー最初の勝負は、この卵を毎日欠かさず温められるかどうかだ。",
    en: "A gambler's very first bet is whether they can keep this egg warm every single day.",
  },
  "掌声还很远。就从每天三个小时，慢慢等到登台的那一刻。": {
    ja: "拍手喝采はまだ遠い。毎日3時間、幕が上がるその瞬間をじっくり待とう。",
    en: "The applause is still distant. Take it three hours a day until the curtain finally rises.",
  },
  "第一天的事业只有一颗蛋，和一双愿意好好捧住它的手。": {
    ja: "初日の資本は卵ひとつと、それを丁寧に抱き続ける両手だけ。",
    en: "Day one of an empire is just a single egg—and two hands willing to cradle it with care.",
  },

  "掌心伙伴": { ja: "手乗りの仲間たち", en: "Palm-Sized Companions" },
  "三位小小的岛民，个头都刚好能坐在你的手掌上。": {
    ja: "ちょうど手のひらに収まる、島の小さな住人三人組。",
    en: "Three tiny islanders, each just small enough to sit right in the palm of your hand.",
  },
  "把住处布置得舒服一点。有一天，这只小人鱼也许会唱给你听。": {
    ja: "水槽を心地よく整えてあげよう。いつかこの小さな人魚が、君のために歌ってくれるかも。",
    en: "Make its home cozy enough, and one day this miniature mermaid may sing for you.",
  },
  "换个地方住，下一代小恐龙就可能长出完全不同的样子。": {
    ja: "暮らす環境を変えれば、次の世代の小さな恐竜はまるで違う姿に育つかもしれない。",
    en: "Move to a new home, and the next generation of miniature dinos may grow into something wholly different.",
  },
  "这只小龙今天听懂了你的话。好好照顾它，有一天它也能开口答你。": {
    ja: "小さな竜は今日、君の言葉を理解した。愛情を込めて育てれば、いつか返事をしてくれるだろう。",
    en: "This little dragon understood you today. Care for it well, and one day it will answer back.",
  },

  "命运珠宝盒": { ja: "運命の宝石箱", en: "Jewel Box of Fate" },
  "七颗宝石，七种人生。拿起一颗，想想你愿意接受哪种命运。": {
    ja: "七つの宝石、七通りの人生。ひとつ手に取り、どの運命を受け入れるか考えてみよう。",
    en: "Seven gems, seven fates. Pick one up and decide which destiny you are willing to carry.",
  },
  "黑暗翡翠替你避开的一场灾祸，会悄悄落在另一个人身上。": {
    ja: "闇のヒスイがそらした災いは、気づかれぬまま誰か別の人へと降りかかる。",
    en: "Every misfortune Night Jade turns away from you quietly falls upon someone else.",
  },
  "比海蓝色光泽更可贵的，是从此能认识几位终生知己。": {
    ja: "海のような輝きよりも尊いのは、生涯の友と呼べる人々と巡り会えること。",
    en: "More precious than its ocean luster are the lifelong friends it brings into your life.",
  },
  "把它带在身上，往后会有只属于你的奇遇。好坏都得亲自去看。": {
    ja: "身につければ、自分だけの貴重な体験が訪れる。吉か凶かは、その目で確かめるしかない。",
    en: "Carry it with you for experiences no one else will ever share—good or ill, you must witness them yourself.",
  },
  "红宝石把财富装进你的行囊，却催你在一周之内再次启程。": {
    ja: "ルビーは旅袋に巨万の富を満たしながら、1週間以内に次の土地へ旅立つよう急かす。",
    en: "The ruby fills your pack with wealth, yet urges you back onto the road within a week.",
  },
  "戴上绿宝石，连能帮你变美的人都会陆续出现在身边。": {
    ja: "エメラルドを身につければ、美しさを引き出してくれる人々まで次々と現れる。",
    en: "Wear this emerald, and even those who can make you more radiant will gather around you.",
  },
  "珠宝盒会越来越满。只是得到财富的那一天，还有谁能坐在你身旁？": {
    ja: "宝石箱はどんどん満たされていく。けれど富を手にした日、隣に座ってくれる人はいるだろうか。",
    en: "The jewel box grows ever fuller—yet on the day fortune arrives, who will remain beside you?",
  },
  "向心上人求婚时，让这七种颜色替你见证那个答案。": {
    ja: "愛する人にプロポーズするとき、七色の輝きにその返事を見届けてもらおう。",
    en: "When you propose to the one you love, let these seven colors witness the answer.",
  },

  "岛上商店街": { ja: "島の商店街", en: "Island Shopping Street" },
  "逛过这九家店，你能找回丢失的物件，也能取回某一天的自己。": {
    ja: "この九軒を巡れば、失くした品物も、あの日の自分もきっと見つかる。",
    en: "Stroll past these nine shops to reclaim lost keepsakes—or a piece of who you once were.",
  },
  "这家店的价目表上，连一肚子委屈也能折算成一笔账。": {
    ja: "この店の料金表では、胸に溜まった恨みさえきっちり勘定に換算される。",
    en: "On this shop's price list, even a heart full of grudges can be tallied into a bill.",
  },
  "还记得最想留住的那一刻吗？告诉店主时间，他就能把照片递给你。": {
    ja: "一番残したい瞬間を覚えている？店主に日時を告げれば、その1枚を手渡してくれる。",
    en: "Remember the moment you most wish to keep? Give the owner the date and time, and he will hand you the print.",
  },
  "你挑地方，经纪人造屋。从交钥匙那天起，入口就是你一个人的秘密。": {
    ja: "場所を選び、建ててもらう。鍵を受け取った日から、入口は自分だけの秘密になる。",
    en: "You pick the spot; the realtor builds the room. From the day you take the key, its entrance is yours alone.",
  },
  "带走一卷别人的秘密录像，也得把看过的一切留在心里。": {
    ja: "他人の秘密のビデオを借りたなら、見たことは胸の奥にしまっておかなければならない。",
    en: "Borrow a tape of someone else's secret, and you must keep everything you watch locked in your heart.",
  },
  "计时器里存着你上过的每一堂课。按下开关，外语就能脱口而出。": {
    ja: "タイマーに刻まれた受講時間のぶんだけ、スイッチひとつで異国の言葉が口をついて出る。",
    en: "Every lesson you attend is stored in the timer; flip the switch, and the language flows effortlessly.",
  },
  "那件找了一个月的东西，原来只差你打一个电话。明天记得收件。": {
    ja: "1か月探した忘れ物も、電話一本で片づく。明日の配達を受け取るのをお忘れなく。",
    en: "That treasure you searched for all month was just one phone call away. Be home for delivery tomorrow.",
  },
  "投下 500 金币，等机器吐出「无异常」。只有三个字，也足以让人松口气。": {
    ja: "500コインを入れて「異常なし」と表示されるのを待つ。たった一言でも、ほっと胸をなで下ろせる。",
    en: "Drop in 500 Coins and wait for \"No Abnormalities.\" Two simple words, yet enough to breathe easy.",
  },
  "在这里当国王的一小时，抵得上门外的一整天。": {
    ja: "ここで王様として過ごす1時間は、外の世界の丸1日に匹敵する。",
    en: "One hour ruling as king inside is worth an entire day beyond the door.",
  },
  "点一桌最想吃的菜。等你满足地放下筷子，店员才递来真正的营养剂。": {
    ja: "食べたい料理を好きなだけ注文しよう。満ち足りて箸を置いたあと、本物の栄養剤が差し出される。",
    en: "Order a table of every dish you crave. Only after you set down your chopsticks does the waiter bring the real nutrient pack.",
  },

  "魔女与博士的药柜": { ja: "魔女と博士の薬棚", en: "Witch & Doctor's Apothecary" },
  "魔女、长老和疯狂博士，各自珍藏着一套改变容貌与身体的配方。": {
    ja: "魔女・長老・マッド博士がそれぞれ秘蔵する、姿と肉体を変える怪しげな処方集。",
    en: "The Witch, the Doyen, and the Mad Scientist each guard their own formulas to reshape body and face.",
  },
  "一粒藏着吻的药片，能换来整整一周的爱意。": {
    ja: "口づけを秘めた一粒が、丸一週間の恋心を呼び寄せる。",
    en: "A single pill sealed with a kiss earns a full week of devotion.",
  },
  "镜子里的人年轻了一岁，心里记得的那些年却一刻也没少。": {
    ja: "鏡の向こうの自分は1歳若返っても、胸に刻まれた歳月はひと欠片も減らない。",
    en: "The face in the mirror grows a year younger, yet not a single memory fades from your heart.",
  },
  "一粒就轻一公斤。魔女的天平，总是一丝不差。": {
    ja: "一粒でちょうど1キロ軽くなる。魔女の天秤に狂いはない。",
    en: "One pill, one kilogram lighter. The Witch's scales never miss by a gram.",
  },
  "再站回门框旁量一次，头顶的铅笔印又高了一厘米。": {
    ja: "もう一度柱の前に立って測ってみよう。頭上の鉛筆の印が、また1センチ高くなっている。",
    en: "Stand against the doorframe once more—the pencil mark above your head climbs another centimeter.",
  },
  "这瓶药装着长老的精力秘方，光是名字就够让人脸红。": {
    ja: "長老秘伝の精力剤が詰まった小瓶。名前を口にするだけで頬が熱くなる。",
    en: "This bottle holds the Doyen's secret vitality recipe—its name alone is enough to make you blush.",
  },
  "长老一定忘不了提醒客人戴手套。这药连手心都能长毛。": {
    ja: "長老は客に手袋をはめるよう必ず念を押す。手のひらにまで毛が生えてしまうからだ。",
    en: "The Doyen never forgets to remind buyers to wear gloves—this tonic grows hair even on your palms.",
  },
  "理想的体格就装在瓶子里。难的是明天还得鼓起勇气，再尝一次那个味道。": {
    ja: "理想の肉体はこの瓶の中。難しいのは、明日またあの味に挑む勇気を振り絞ることだ。",
    en: "The ideal physique sits right in this bottle. The hard part is braving that flavor again tomorrow.",
  },
  "博士漏装了调节旋钮。有时太受欢迎，连独自散步都难。": {
    ja: "博士は調整ダイヤルを付け忘れた。モテすぎて、一人で散歩するのもひと苦労だ。",
    en: "The doctor forgot to install a dial. Sometimes being irresistible makes even a quiet stroll impossible.",
  },
  "往机器里放一张照片，就能期待一张新面孔。博士至今还没消除那点失败的可能。": {
    ja: "写真を1枚入れれば新しい顔が手に入る。ただし博士はいまだ、わずかな失敗率を消せていない。",
    en: "Feed in a photo and await a brand-new face—though the doctor still hasn't fixed that tiny chance of failure.",
  },

  "猎人的武器架": { ja: "ハンターの武器架", en: "Hunter's Armory" },
  "岛上的武器各有脾气，拿起它们的人最好先读完卡面。": {
    ja: "島の武器にはどれも癖がある。手に取る前に、まずはカードの説明をよく読んでおこう。",
    en: "Every weapon on the island has a temper—read the card text carefully before picking one up.",
  },
  "举杖喊出名字以前，最好想想自己做过的事。天罚也可能落在持杖人头上。": {
    ja: "杖を掲げて名を呼ぶ前に、己の行いを振り返れ。天罰は持ち主自身にも降りかかる。",
    en: "Before raising the staff and calling a name, weigh your own deeds—judgment can strike the wielder too.",
  },
  "一刀斩断虚假。遇上真的东西，碎掉的反倒是自己的剑。": {
    ja: "偽りを一刀両断にする剣。本物に斬り掛かれば、砕け散るのは剣のほうだ。",
    en: "Cuts cleanly through every falsehood—strike something true, and the blade shatters instead.",
  },
  "大锤落下时，连挥锤的人也猜不到会冒出哪一道攻击咒语。": {
    ja: "大金槌を振り下ろす瞬間、振るう本人にもどの攻撃呪文が出るかわからない。",
    en: "When the hammer swings down, not even its wielder knows which attack spell will erupt.",
  },
  "一把剑里藏着三种偷盗咒语。要等击中对手，才知道是哪一种。": {
    ja: "一振りの剣に三種の奪取呪文を秘めている。どれが発動するかは斬りつけてからのお楽しみ。",
    en: "Three theft spells sleep inside one blade; you only learn which one strikes when it lands.",
  },

  "冒险者的行装": { ja: "冒険者の装具", en: "Adventurer's Kit" },
  "穿戴齐备再动身。能挡下一次诅咒，或给自己留一条退路，都值得占一个口袋。": {
    ja: "備えを整えてから出発しよう。呪いを弾き退路を残せる道具なら、ポケット1枠の価値は十分にある。",
    en: "Gear up before setting out. Anything that wards a curse or secures a way home earns its pocket.",
  },
  "首饰把飞来的诅咒弹回去。伸手碰到受诅咒的卡片，还能解开它的束缚。": {
    ja: "飛んでくる呪いを跳ね返し、呪われたカードに触れればその縛りさえ解き放つ。",
    en: "Reflects incoming curses—and simply touching a cursed card breaks its bind.",
  },
  "这副铠甲救过你几次，就记住几次。谁也不知道它还能挡下几次。": {
    ja: "この鎧に救われた回数を数えておこう。あと何回耐えてくれるかは誰にもわからない。",
    en: "Count each time this armor saves you—no one knows how many hits remain before it shatters.",
  },
  "箭筒里还剩几支箭，你就还有几次发动「离开」、平安回家的机会。": {
    ja: "矢筒に残る矢の本数だけ、「離脱（リーブ）」で無事帰還できる切り札がある。",
    en: "Each arrow left in the quiver is one more chance to cast \"Leave\" and return home safe.",
  },
  "伙伴们再靠近一点。站在持盾人二十米以内，四种驱逐咒语就奈何不了你们。": {
    ja: "仲間たちよ、もっと近くへ。盾の持ち主から20メートル以内なら四種の追放呪文も通じない。",
    en: "Stay close to the shield-bearer—within twenty meters, four banishment spells cannot touch you.",
  },
  "每发动一次「征收」，自己的指定口袋也要付出一张卡。": {
    ja: "「徴収（レヴィ）」を一度放つたび、自分の指定ポケットからもカードが1枚失われる。",
    en: "Every time you unleash \"Levy,\" one card from your own Specified Slots pays the toll.",
  },
  "一路的见闻都能记得清清楚楚。旅途结束时，最想先歇一歇的恐怕是脖子。": {
    ja: "旅の見聞をすべて鮮明に記憶してくれる。旅の終わりに一番休めたいのは、きっと首筋だ。",
    en: "Remembers every sight along the road in vivid detail—though your neck may beg for rest first.",
  },
  "把斗篷一披，「暗幕」便随你同行。": {
    ja: "マントをひとたび羽織れば、「暗幕（ブラックアウトカーテン）」が常に寄り添う。",
    en: "Draw the cape over your shoulders, and \"Blackout Curtain\" walks wherever you go.",
  },

  "岛上的餐桌": { ja: "島の食卓", en: "Table of the Island" },
  "带上一只壶、一袋糖，再挑一棵每天都会结果的树。这一桌都是岛上的滋味。": {
    ja: "壺と飴袋、そして毎日実る樹をひと枝。この食卓には島の恵みが詰まっている。",
    en: "Bring a pitcher, a bag of candy, and a tree that fruits each dawn—a feast of island flavors.",
  },
  "装满一壶又一壶，它一天能涌出 1,440 升清水。": {
    ja: "汲んでも汲んでも尽きない清水は、1日に 1,440 リットルも湧き出る。",
    en: "Fill jug after jug—it pours forth 1,440 liters of pure spring water every day.",
  },
  "今天舀出的是泉水，下周再来开瓶。酿成哪种酒，要尝过才知道。": {
    ja: "今日汲んだのは澄んだ泉水。1週間後に栓を抜けば、どんな美酒に化けたか味わえる。",
    en: "Scoop clear spring water today, uncork it next week—only a sip reveals what vintage it became.",
  },
  "昨晚池里明明只有一条鱼。今早低头一看，它已经有伴了。": {
    ja: "昨夜、池にいたのは確かに1匹だけだった。今朝覗き込むと、もう仲間が増えている。",
    en: "Last night there was just a single fish in the pond. Look down this morning, and it has company.",
  },
  "今天尽管把熟果分给朋友。明早推开窗，满树又是一顿新口味的早餐。": {
    ja: "熟れた実は今日のうちに仲間へ分けよう。明朝窓を開ければ、また新しい味の朝食が枝いっぱいに実る。",
    en: "Share today's ripe fruit freely—open the window tomorrow morning to a whole tree of fresh new flavors.",
  },
  "含过一颗黄莺糖，就能学出任何声音。想再多唱一会儿，可得忍住别喝水。": {
    ja: "一粒なめればどんな声でも真似できる。もう少し歌い続けたいなら、水は我慢しよう。",
    en: "One piece of Parrot Candy lets you mimic any voice—just resist drinking water if you want an encore.",
  },
  "饼干吃完，镜中的自己换了个模样。二十四小时后才会变回来。": {
    ja: "クッキーを食べ終えると、鏡の自分は別の姿に。元に戻るのは24時間後だ。",
    en: "Finish a cookie and a different reflection greets you in the mirror—for twenty-four hours.",
  },
  "再难找的菜也能点到。菜单能满足馋虫，真正填补营养的却是餐后那一小份补剂。": {
    ja: "どんな幻の料理も注文できる。舌は満たされるが、体を養うのは食後の小さな栄養剤だ。",
    en: "Even the rarest delicacy is on the menu; the feast thrills the palate, while the tiny post-meal packet does the nourishing.",
  },

  "口袋旅行家": { ja: "ポケットの旅人", en: "Pocket Traveler" },
  "能穿过无人之地、看清未知，也能把车和另一个身份带上路。": {
    ja: "無人の地を抜け、未知を見通し、愛車や別の人生さえポケットに携えて旅をする。",
    en: "Step through empty lands, see the unseen, and pack a car—or another life—into your pocket.",
  },
  "走进去再走出来，人已经到了本国某个无人之地；回程不用花钱。": {
    ja: "入って出た先は国内のどこか人知れぬ場所。帰り道に旅費はいらない。",
    en: "Step in and step out somewhere uninhabited in your homeland—with a free return trip included.",
  },
  "枕着它，灵魂能离开身体；二十四小时内不回来，就再也回不来了。": {
    ja: "頭を預ければ魂が体から抜け出す。24時間以内に戻らねば、二度と戻れない。",
    en: "Rest your head to let your soul wander free—fail to return within twenty-four hours, and you never will.",
  },
  "把穿透程度调好，物品里外都能看见；咒语卡包仍是唯一的盲区。": {
    ja: "透視度を合わせれば中身まで丸見え。ただしスペルパックだけは唯一の死角だ。",
    en: "Dial in the depth to see clean through anything—except sealed Spell Packs, its sole blind spot.",
  },
  "一张票换一扇门：任何场所都能进去，不过每册只有一千次机会。": {
    ja: "1枚でどんな扉も開く顔パス。ただし1冊につき千回限りだ。",
    en: "One pass opens any door in the world—limited to one thousand entries per booklet.",
  },
  "把一比一模型的零件拼成车，功能照常；汽油得自己买。": {
    ja: "実物大のプラモデルを組み立てれば普通に走る車になる。ただしガソリンは別売りだ。",
    en: "Assemble the 1:1 model kit into a working car—runs just like the real thing, gasoline sold separately.",
  },
  "撕票交给想替代的人，你就能过上对方的生活。一天之后，这个身份要还回去。": {
    ja: "切符をちぎって渡せば、その相手の人生を丸1日体験できる。翌日には元通り。",
    en: "Hand over a torn ticket to step into someone else's shoes—for one full day before swapping back.",
  },

  "明天的锦囊": { ja: "明日への知恵袋", en: "Tomorrow's Keepsake" },
  "把明天的相遇、选择、答案和好运，先折叠进今天。": {
    ja: "明日の出会いも、選択も、答えも幸運も、あらかじめ今日へ折り畳んでおく。",
    en: "Fold tomorrow's meetings, choices, answers, and good fortune neatly into today.",
  },
  "翻到一个时间和地点，下一次相遇就有了方向。": {
    ja: "ページを開いて日時と場所を知れば、次の出会いへの道しるべが見える。",
    en: "Open to a time and a place, and your next fateful meeting gains a compass.",
  },
  "两条路都想走时，让天平替你看看哪一条更有利于将来。": {
    ja: "二つの道で迷ったなら、将来に味方するほうを天秤に委ねてみよう。",
    en: "Torn between two paths? Let the Golden Scales weigh which serves your future best.",
  },
  "今天记住一词，明天它就会派上用场；发光那一页别错过。": {
    ja: "今日覚えた言葉が明日きっと役に立つ。光るページを見逃さないように。",
    en: "Memorize a glowing entry today, and tomorrow it will prove its worth—don't skip the shining page.",
  },
  "把平日里的小幸运先存起来，等需要时再折现取回。": {
    ja: "日々のささやかな幸運を預けておけば、ここぞという時に引き出せる。",
    en: "Deposit everyday strokes of luck now, and cash them in when it truly counts.",
  },
  "它总能温和地点出你的不足。有时你还没开口，妖精王已经来敲门了。": {
    ja: "足りないところを穏やかに諭してくれる。時には尋ねる前から妖精王が現れることも。",
    en: "It gently points out what you lack—sometimes the Fairy King knocks before you even ask.",
  },
  "对着遥控器说一句「如果……」，电视会把结果播给你一到三十小时。": {
    ja: "リモコンへ「もしも……」と囁けば、その結果を1〜30時間たっぷり映し出してくれる。",
    en: "Speak a \"What if...\" into the remote, and the screen broadcasts how it unfolds for one to thirty hours.",
  },
  "眼看着就要卖光的那件东西，总算能为你留下一份。": {
    ja: "売り切れ寸前だったあの一品も、これで確実にひとつ取り置ける。",
    en: "That coveted item just about to sell out—at last, one copy is guaranteed with your name on it.",
  },

  "心事收藏家": { ja: "想いの蒐集家", en: "Keeper of Unspoken Hearts" },
  "那些很难当面说出口的心事，岛上也许有张卡能替你传达。": {
    ja: "面と向かっては言い出せない想いも、島のカードなら届けてくれるかもしれない。",
    en: "For feelings too delicate to speak aloud, somewhere on the island sits a card made to carry them.",
  },
  "剪开照片，照片里的人就不会再与你相见；下剪之前，再看一眼那张合照吧。": {
    ja: "写真に鋏を入れれば、写った相手とは二度と会わなくなる。切る前にもう一度だけ見つめておこう。",
    en: "Cut the photograph and its subject will never cross your path again—take one last look before you snip.",
  },
  "一眨眼就让人上瘾，想停下来并不容易。": {
    ja: "ひとたびウインクされれば夢中になり、引き返すのはたやすくない。",
    en: "A single wink leaves you hooked; tearing yourself away is never easy.",
  },
  "钟面替你报出此刻的精神状态，调到十二点，心就能恢复平静。": {
    ja: "文字盤が今の心の状態を知らせてくれる。針を12時に合わせれば、心は穏やかさを取り戻す。",
    en: "The dial reads the state of your heart—turn the hand to twelve o'clock, and calm returns.",
  },
  "十档情绪遥控在别人之间，却调不动别人对自己的心意。": {
    ja: "10段階の感情を他者同士で操れても、自分へ向く想いだけは動かせない。",
    en: "Ten levels of emotion to dial between others—yet never toward yourself.",
  },
  "留个座，想好你最想拜托对方的那件事。他会答应一个力所能及的请求。": {
    ja: "席を空け、一番頼みたいことを思い描こう。叶えられる範囲なら、相手はひとつ願いを聞いてくれる。",
    en: "Save a seat and choose your dearest favor—they will grant any single request within their power.",
  },
  "那些当时来不及说的话，今晚都可以写进去。明天，信箱里会有回音。": {
    ja: "あのとき間に合わなかった言葉も今夜書き綴ろう。明日の郵便受けにはきっと返事が届く。",
    en: "Write every word you never got to say tonight. By morning, a reply will wait in the mailbox.",
  },
  "把关于自己的问题写下去，对方会逐题如实回答；问卷还能反复使用。": {
    ja: "自分への疑問を書き連ねれば、相手は一問ずつ正直に答えてくれる。しかも何度でも使える。",
    en: "Write your questions about yourself and receive honest answers line by line—and the survey can be used again.",
  },

  "奇妙的室友": { ja: "不思議な同居人たち", en: "Curious Housemates" },
  "等你入睡才开工的小矮人，忙着照顾孩子的熊猫。和他们同住，日子会是什么模样？": {
    ja: "眠った後に動き出す小人たちや、子守が得意なパンダ。彼らと暮らす日々はどんな景色だろう。",
    en: "Dwarves who clock in once you sleep, and a panda bustling with chores—what would life be like under one roof?",
  },
  "七个工作小矮人只在你睡着时开工，超出你能力的活，他们也做不了。": {
    ja: "７人の働く小人は眠っている間だけ働く。ただし自分の能力を超える仕事はできない。",
    en: "The seven dwarves work only while you sleep, and never beyond what you yourself could do.",
  },
  "每天给她洗一次澡，身上落下的金粉就能收集；一天约五百克。": {
    ja: "毎日お風呂に入れてあげると、体から落ちる金粉を集められる。1日およそ500グラム。",
    en: "Bathe her once a day to gather the gold dust she sheds—roughly 500 grams daily.",
  },
  "她替你睡满二十四小时，你可以一直清醒、继续行动。": {
    ja: "代わりに24時間眠ってくれるから、君は一睡もせず活動し続けられる。",
    en: "She sleeps in your place, leaving you wide awake and active around the clock.",
  },
  "站在她身边，鼻尖会闻到最舒服的香气，压力也跟着松开。": {
    ja: "そばに立つだけで一番心地よい香りが漂い、張り詰めた気持ちもふっとほどける。",
    en: "Stand beside her and the most comforting scent drifts past, gently untying every knot of stress.",
  },
  "它爱整洁也会烹饪，还可能会缝纫或园艺；照顾孩子尤其拿手。": {
    ja: "掃除や料理はもちろん、裁縫や園芸をこなす個体も。とりわけ子育てはお手のもの。",
    en: "Tidy, handy in the kitchen, sometimes skilled at sewing or gardening—and unmatched at caring for children.",
  },

  "森林观察手册": { ja: "密林フィールドノート", en: "Forest Field Notes" },
  "在密林和草地里，观察那些会模仿、藏珍珠、带来繁荣的生命。": {
    ja: "密林と草原を歩き、擬態し、真珠を宿し、繁栄をもたらす不思議な生き物たちを観察しよう。",
    en: "Wander woods and meadows to observe creatures that mimic, hide pearls, and bring prosperity.",
  },
  "想问问这条蛇看见了什么？喂它一张 C 级以上的卡，它会吐出一张「念视」。": {
    ja: "この蛇が見たものを知りたい？Cランク以上のカードを食べさせれば「念視（サイトビジョン）」を吐き出す。",
    en: "Curious what this snake has seen? Feed it a C-rank or higher card, and it spits out \"Clairvoyance.\"",
  },
  "密林里住着当地独有的物种，遇见它们不用先躲起来。": {
    ja: "この密林には固有の生き物たちが暮らしている。出会ってもすぐに隠れる必要はない。",
    en: "Endemic species call this patch of woods home—no need to duck for cover when you meet them.",
  },
  "它能学各种动物的样子，却始终只有原来的体积；小象和巨型仓鼠都可能出现。": {
    ja: "どんな動物にも化けるが体格はそのまま。小さな象や巨大なハムスターに出会えるかも。",
    en: "It mimics any animal while keeping its own size—miniature elephants and giant hamsters alike.",
  },
  "腹部藏着珍珠的蝗虫，要等十几年才会成群出现。": {
    ja: "腹部に真珠を宿すイナゴ。大群で姿を現すのは十数年に一度だけだ。",
    en: "Locusts cradling pearls in their abdomens, swarming only once every dozen years or more.",
  },
  "抓到它，家族的繁荣会一代代延续。": {
    ja: "この蝶を捕まえた者の家は、代々末永く繁栄すると伝えられている。",
    en: "Catch one, and prosperity is said to follow your family for generations.",
  },
  "每天把 5 g 黄金混进食物，它会排出 1 kg 固体白银。": {
    ja: "毎日5グラムの金を餌に混ぜて与えると、1キログラムの純銀を排出する。",
    en: "Mix 5 grams of gold into its daily meal, and it yields 1 kilogram of solid silver.",
  },

  "留住这一刻": { ja: "この瞬間を封じて", en: "Keep This Moment" },
  "故事、人生交集和照片，不只被记住，还能换一种形式留下来。": {
    ja: "物語も、人生の交差も、写真の記憶も、別の形に姿を変えて手元に残せる。",
    en: "Stories, lives crossed, and photographs—not just remembered, but preserved in new forms.",
  },
  "舍不得丢的旧物，放进屋里，轻轻关门。明天再见时，它会和第一次用时一样好。": {
    ja: "手放せない大切な品を部屋に置き、そっと扉を閉めよう。明日には新品同様に蘇っている。",
    en: "Place a treasured worn item inside and gently close the door. Tomorrow it will be as good as new.",
  },
  "每次翻开都是新故事，书签夹住哪里，故事就停在哪里等你。": {
    ja: "開くたびに新しい物語が始まり、栞を挟んだ場所で続きが君を待っている。",
    en: "Every opening brings a new tale; slip in a bookmark, and the story pauses right there for you.",
  },
  "出生以来遇见过谁、说过什么、经历过什么，都可能写满数十万页。": {
    ja: "生まれてから出会った人々、交わした言葉、歩んだ記憶が数十万ページに綴られる。",
    en: "Everyone you have met, every word spoken, every memory since birth—spanning hundreds of thousands of pages.",
  },
  "照片冲出来不再是平面，连纹理都在；大小还可以随手调。": {
    ja: "現像されるのは平面ではなく質感まで備えた立体像。サイズも自在に変えられる。",
    en: "Prints emerge not flat, but sculpted in full texture—and resizable at will.",
  },

  "口袋里的奇石": { ja: "ポケットの奇石", en: "Odd Stones in Your Pocket" },
  "有的石头漂在阳光里，有的石头硬得出奇；奇怪的重量，各有用途。": {
    ja: "陽の光で浮かぶ石も、驚くほど硬い石もある。不思議な重みにはそれぞれの使い道がある。",
    en: "Some stones float in sunlight, others are impossibly hard—strange weights, each with its purpose.",
  },
  "三公斤的石头贴身一个月，再过一周，男石或女石会替你选定孩子性别。": {
    ja: "3キロの石を1か月身につけ、さらに1週間。男石か女石かで生まれる子の性別が決まる。",
    en: "Carry a three-kilogram stone for a month plus a week; Male or Female stone decides the child's sex.",
  },
  "只有约一克拉，却能漂起来托住一个人；先让它晒够阳光。": {
    ja: "わずか1カラットほどで人ひとり浮かせる石。まずはたっぷり太陽の光を浴びせよう。",
    en: "Barely one carat, yet strong enough to lift a person—just let it soak in plenty of sunlight first.",
  },
  "一块普通石头，硬得出奇，大小不限。": {
    ja: "ありふれた石に見えて、驚くほど頑丈。大きさはさまざまだ。",
    en: "An ordinary-looking stone, surprisingly hard and found in every size.",
  },
  "一块简单的大石块，想要时直接召出。": {
    ja: "飾り気のない大きな岩。必要なときにそのまま呼び出せる。",
    en: "A plain, hefty boulder—summoned straight out whenever you need one.",
  },

  "疗愈角落": { ja: "癒やしの隠れ家", en: "Healing Corner" },
  "泡半小时、调到十二点、站在香气旁；还有人替你睡，让清醒留给你。": {
    ja: "30分の湯浴み、12時の針、心地よい香り。眠りさえ任せれば、澄んだ朝が君のものになる。",
    en: "Soak half an hour, dial twelve o'clock, breathe in gentle fragrance—and let someone else do the sleeping.",
  },
  "每天泡上半小时，皮肤上的烦恼会慢慢退开，最后柔滑得像婴儿。": {
    ja: "毎日30分浸かれば肌の悩みはすっと引き、赤ん坊のようにすべすべになる。",
    en: "Soak thirty minutes daily and skin troubles melt away, leaving it baby-smooth.",
  },
  "把钟面调到十二点，心情就能恢复平静；也可按场合调整。": {
    ja: "文字盤を12時に合わせれば心が落ち着く。場面に合わせて別の時刻へ動かすこともできる。",
    en: "Set the clock to twelve o'clock to restore peace of mind—or tune it to suit the occasion.",
  },
  "她替你睡觉，让你二十四小时都能保持清醒、继续活动。": {
    ja: "代わりに眠ってくれるので、24時間ずっと頭が冴えたまま行動できる。",
    en: "She sleeps in your stead so you can stay clear-headed and active for twenty-four hours.",
  },
  "她散发出最舒服的香气，待在身旁就能舒缓压力、恢复精神。": {
    ja: "一番心地よい香りを漂わせ、そばにいるだけで疲れやストレスを解きほぐしてくれる。",
    en: "She radiates your ideal comforting scent, melting away stress and restoring your spirits.",
  },

  // =========================================================================
  // 8. src/utils/story-collections.js — 6 Canon Protagonist & Anime Collections
  // =========================================================================
  "主角主线": { ja: "主人公のクリア軌跡", en: "Main Story Journey" },
  "从磊札的球场到最后的三格卡夹，六张卡记下了小杰一行人的通关旅程。": {
    ja: "レイザーのコートから最後の3枚ホルダーまで、6枚のカードがゴンたちのクリアの軌跡を刻む。",
    en: "From Razor's court to the final three-slot binder, six cards chronicle Gon's path to clearing the game.",
  },
  "离岛时只能带走三张卡。小杰他们还真想过，把更多宝物塞进脱拉A梦的腹袋里。": {
    ja: "持ち帰れるのは3枚だけ。ゴンたちはトラエモンの腹袋にもっと宝を詰め込めないか本気で考えた。",
    en: "Only three cards can leave the island—though Gon and his friends really did try stuffing extra treasures into Toraemon's pouch.",
  },
  "比司吉上岛就惦记着这颗宝石。通关时轮到她挑奖励，她早就知道自己要哪一张。": {
    ja: "ビスケが上陸当初から狙っていた宝石。クリア報酬を選ぶ番が来たとき、答えは最初から決まっていた。",
    en: "Bisky came to the island with her heart set on this gem. When her turn came to pick a reward, she already knew.",
  },
  "为了这一小片海岸，小杰、奇犽和西索站在一起，接住了磊札的球。": {
    ja: "この小さな海岸のため、ゴン・キルア・ヒソカの三人は肩を並べ、レイザーの剛球を受け止めた。",
    en: "For this tiny plot of beach, Gon, Killua, and Hisoka stood side by side to catch Razor's ball.",
  },
  "小杰用这条首饰解开村民身上的诅咒。恢复健康的村民，送了他们一颗奇运亚历山大变色石。": {
    ja: "ゴンはこの首飾りで村人たちの呪いを解いた。元気を取り戻した村人は奇運アレキサンドライトを贈った。",
    en: "Gon used this necklace to lift the villagers' curse, and in gratitude they gifted him Wild Luck Alexandrite.",
  },
  "打赢炸弹客后，小杰也把大天使的气息用在了刚刚交手的对手身上。": {
    ja: "爆弾魔（ボマー）との死闘の末、ゴンは戦ったばかりの相手にも大天使の息吹を差し伸べた。",
    en: "After defeating the Bombers, Gon used Angel's Breath even on the foes he had just fought.",
  },
  "只要说出一个名字，两个人就能一同启程。找父亲的最后一步，小杰想和奇犽一起走。": {
    ja: "名前をひとつ呼べば二人で旅立てる。父を探す最後の一歩を、ゴンはキルアと共に踏み出したかった。",
    en: "Speak one name and two can travel together. For the final step toward his father, Gon wanted Killua by his side.",
  },

  "结局带出": { ja: "島からの持ち帰り", en: "Finale Three-Card Takeout" },
  "离开贪婪之岛时，奖励卡夹里只有三个位置。": {
    ja: "グリードアイランドを離れるとき、報酬のカードホルダーには3枠しかない。",
    en: "Upon clearing Greed Island, the victory card case holds only three slots.",
  },
  "离岛时，「同行」被拟态成 002「一坪的海岸线」。到了岛外，圣骑士的首饰才让它恢复原貌。": {
    ja: "離島時、「同行（アカンパニー）」は 002「一坪の海岸線」に擬態していた。外の世界で聖騎士の首飾りが真の姿を戻す。",
    en: "On departure, \"Accompany\" was disguised as 002 \"Plot of Beach\"—until Paladin's Necklace restored its true face outside.",
  },
  "卡夹里的这颗行星有了归宿。比司吉带走了她梦寐以求的蓝色宝石。": {
    ja: "ホルダーに収まった蒼い星は持ち主のもとへ。ビスケは念願のブループラネットを持ち帰った。",
    en: "This planet in the binder found its home as Bisky carried away the blue jewel of her dreams.",
  },
  "走出游戏，小杰戴上圣骑士的首饰，伸手一碰。「一坪的海岸线」露出了真正的名字。": {
    ja: "ゲームを出たゴンが聖騎士の首飾りを着けてそっと触れると、「一坪の海岸線」は本来の名を現した。",
    en: "Back in the real world, Gon slipped on Paladin's Necklace and reached out—revealing \"Plot of Beach\" for what it truly was.",
  },

  "比司吉心愿": { ja: "ビスケの願い", en: "Bisky's Wish" },
  "三人通关时，比司吉给自己挑了一份礼物。": {
    ja: "三人でクリアしたとき、ビスケが自分へのご褒美に選んだのはたったひとつ。",
    en: "When the trio cleared the game, Bisky picked one single treasure for herself.",
  },
  "那么多宝物，比司吉偏偏为这一抹蓝色上了岛。现在，它也在你的集卡书里了。": {
    ja: "数多の秘宝の中、ビスケがこの一筋の青だけを求めて島へ渡った。今、それは君の集カード帳にも輝いている。",
    en: "Out of every treasure on the island, Bisky came solely for this shade of blue. Now it rests in your Binder too.",
  },

  "奇犽的如意算盘": { ja: "キルアの皮算用", en: "Killua's Clever Combo" },
  "能把哪两张卡搭在一起，在现实里也交上好运？奇犽早就盘算过了。": {
    ja: "どの2枚を組み合わせれば現実世界でも大当たりを引けるか？キルアはとっくに計算していた。",
    en: "Which two cards could bend luck even in the real world? Killua had already worked out the combo.",
  },
  "一千个愿望，魔神只挑三个。奇犽想到的搭档是一枚能左右运气的骰子。": {
    ja: "千の願いから魔人が選ぶのは三つ。キルアが思いついた相棒は、運を操る一片のダイスだった。",
    en: "Out of a thousand wishes, the Genie grants three—so Killua paired it with a die that tips the scales of fortune.",
  },
  "十九面大吉，一面大凶。如果先掷出大吉，再请任性魔神挑愿望呢？": {
    ja: "19面が大吉、1面が大凶。先に大吉を出してからきまぐれ魔人に願いを選ばせたら……？",
    en: "Nineteen faces of Great Blessing, one of Great Curse. What if you rolled Great Blessing right before asking the Genie?",
  },

  "奇犽的赌局": { ja: "キルアの賭け", en: "Killua's Casino Run" },
  "在多利亚斯的赌场，奇犽把好运押在了老虎机上。": {
    ja: "懸賞都市ドリアスのカジノで、キルアはスロットマシンに運を懸けた。",
    en: "At the Dorias casino, Killua put his luck on the line at the slot machines.",
  },
  "奇犽掷出大吉，老虎机送上头奖。直到身旁有人掷出大凶，他才想起这枚骰子的另一面。": {
    ja: "大吉を出して大当たりを引き当てたキルア。しかし隣で誰かが大凶を出した瞬間、このダイスの恐ろしさを思い知る。",
    en: "Killua rolled Great Blessing and hit the jackpot—until a bystander rolled Great Curse, revealing the die's darker side.",
  },
  "一把好运气，换来七种颜色。奇犽在赌场赢到的头奖就是这颗彩虹钻石。": {
    ja: "ひと振りの幸運が七色の輝きに変わる。キルアがカジノで射止めた特賞がこのレインボーダイヤだ。",
    en: "One streak of luck turned into seven dazzling colors—the Rainbow Diamond jackpot Killua won at the casino.",
  },

  "动画名场面": { ja: "アニメ名シーン集", en: "Iconic Anime Moments" },
  "沿着卡片，回到 2011 版动画里它们登场的那一集。": {
    ja: "カードをたどり、2011年版アニメでそれらが輝いたあのエピソードへ。",
    en: "Follow each card back to the episode where it shone in the 2011 anime.",
  },
  "第 66 集 · 奇犽考完猎人执照归队，三人一起寻找国王白大甲虫。": {
    ja: "第66話 · ハンター試験に合格して戻ったキルアと合流し、三人でキングホワイトオオクワガタを探す。",
    en: "Ep. 66 · Fresh back with his Hunter License, Killua rejoins Gon and Bisky to hunt the King White Stag Beetle.",
  },
  "第 66 集 · 奇犽在赌场尝到了大吉的甜头，也亲眼看到了大凶的代价。": {
    ja: "第66話 · カジノで大吉の甘美さを味わったキルアは、同時に大凶の代償も目の当たりにする。",
    en: "Ep. 66 · Killua tastes the thrill of a Great Blessing at the casino—and witnesses the steep price of a Great Curse.",
  },
  "第 71 集 · 拿下躲避球的最后一分，大家终于赢得了「一坪的海岸线」。": {
    ja: "第71話 · ドッジボールの最後の一点を制し、ついに「一坪の海岸線」を勝ち取る。",
    en: "Ep. 71 · Scoring the final point of the dodgeball match, the team wins \"Plot of Beach.\"",
  },
  "第 74 集 · 战斗结束，天使俯身吹出一口气。重伤的小杰得以痊愈。": {
    ja: "第74話 · 戦いが終わり、舞い降りた天使がそっと息を吹きかける。重傷を負ったゴンの傷が癒えていく。",
    en: "Ep. 74 · As the battle ends, the angel leans down and breathes softly, healing Gon's grave wounds.",
  },
  "第 75 集 · 一路填满指定口袋，小杰终于把编号 000 放进卡册，完成了金留下的游戏。": {
    ja: "第75話 · 指定ポケットをすべて埋め、ついにNo.000を収めたゴンは、ジンが遺したゲームを制覇する。",
    en: "Ep. 75 · With every Specified Slot filled, Gon places No. 000 into his Binder, clearing the game Ging left behind.",
  },
  "第 75 集 · 小杰在最后的问答大会胜出，收到一封通往城堡的邀请。": {
    ja: "第75話 · 最終クイズ大会を制したゴンは、リメイロ城への招待状を受け取る。",
    en: "Ep. 75 · Winning the final quiz tournament, Gon receives an invitation to Limeiro Castle.",
  },
  "第 75 集 · 比司吉拿到蓝色行星，她上岛时的心愿终于成真。": {
    ja: "第75話 · ビスケがブループラネットを手にし、島へ渡った日からの願いがついに叶う。",
    en: "Ep. 75 · Bisky claims Blue Planet at last, fulfilling the wish that brought her to the island.",
  },
  "第 75 集 · 小杰用圣骑士的首饰解开伪装，卡夹里的海岸线变回了同行。": {
    ja: "第75話 · ゴンが聖騎士の首飾りで擬態を解くと、ホルダーの海岸線は本来の「同行」へ姿を変える。",
    en: "Ep. 75 · Using Paladin's Necklace to break the disguise, Plot of Beach transforms back into Accompany.",
  },
  "第 75 集 · 小杰与奇犽发动「同行」，向名单上的 Nigg 出发。第 76 集揭晓了等在那里的猎人。": {
    ja: "第75話 · ゴンとキルアは「同行（アカンパニー）」を発動し、名簿の「ニッグ」のもとへ出発。第76話で待つハンターの正体が明かされる。",
    en: "Ep. 75 · Gon and Killua cast \"Accompany\" toward \"Nigg\" on the list. Ep. 76 reveals the Hunter waiting there.",
  },

  // =========================================================================
  // 9. src/utils/story-themes.js — Story Categories & Theme Badges
  // =========================================================================
  "主角羁绊": { ja: "主人公の絆", en: "Canon Arc" },
  "岛屿奇闻": { ja: "島の奇譚", en: "Island Lore" },
  "通关主线": { ja: "攻略軌跡", en: "Clear Path" },
  "离岛三格": { ja: "持帰三枠", en: "Final Three" },
  "梦幻蓝星": { ja: "夢の蒼星", en: "Blue Planet" },
  "奇犽妙计": { ja: "キルア策", en: "Killua's Plan" },
  "豪运头奖": { ja: "豪運特賞", en: "Jackpot Run" },
  "名场面志": { ja: "名場面録", en: "Anime Log" },
  "孵化之梦": { ja: "孵化の夢", en: "Dream Eggs" },
  "掌心生灵": { ja: "手乗生物", en: "Palm Pets" },
  "七彩命运": { ja: "七色運命", en: "Seven Gems" },
  "岛屿商铺": { ja: "島の商店", en: "Island Shops" },
  "秘制药剂": { ja: "秘伝薬棚", en: "Apothecary" },
  "武装秘器": { ja: "ハンター武具", en: "Armory" },
  "守护行装": { ja: "守護装具", en: "Gear Kit" },
  "珍馐百味": { ja: "島の食卓", en: "Pantry" },
  "异境行旅": { ja: "異境旅具", en: "Traveler" },
  "预见锦囊": { ja: "未来知恵", en: "Foresight" },
  "心意信笺": { ja: "想いの文", en: "Heartfelt" },
  "奇居伙伴": { ja: "同居仲間", en: "Housemates" },
  "密林博物": { ja: "密林博物", en: "Field Notes" },
  "时光封存": { ja: "瞬間封存", en: "Keepsakes" },
  "奇异矿石": { ja: "奇石蒐集", en: "Odd Stones" },
  "治愈秘境": { ja: "癒やし処", en: "Sanctuary" },
  "秘闻词条": { ja: "島の秘話", en: "Lore Entry" },

  // =========================================================================
  // 10. src/announcements.js — Release Announcements
  // =========================================================================
  "玩法大更新：Book! 工作台、卡包阶梯与咒语旅途": {
    ja: "大型アップデート：Book! ワークベンチ・パック解放・呪文の旅路",
    en: "Major Gameplay Update: Book! Workbench, Pack Ladder & Spell Journeys",
  },
  "A 测": { ja: "αテスト", en: "Alpha" },
  "玩法全面重整：秘宝照料、卡牌成长与岛屿冒险各走一条清晰的路。": {
    ja: "ゲーム全体を刷新：アイテム運用・カード成長・島の冒険がそれぞれ明快な導線になりました。",
    en: "A ground-up overhaul: item care, card growth, and island adventures each follow a clear, rewarding loop.",
  },
  "Book! 秘宝工作台": { ja: "Book! アイテムワークベンチ", en: "Book! Item Workbench" },
  "把秘宝、奇兽与神迹卡放进 Book!，它们会在商店工作台亮起专属小机关：收金币、孵奇蛋、摇金果、掷风险骰子……位置编排还会触发左向右的协同加成。": {
    ja: "秘宝・生物・奇跡カードを Book! に入れるとショップのワークベンチに専用ギミックが点灯。コイン回収・卵の孵化・果実収穫・リスキーダイスに加え、左から右への配置シナジーも発動します。",
    en: "Slot treasures, creatures, and miracles into Book! to light up dedicated workbench instruments—collect Coins, hatch eggs, shake fruit, roll Risky Dice—with left-to-right synergy chains.",
  },
  "卡包阶梯": { ja: "パック解放ラダー", en: "Pack Ladder" },
  "柜台按稀有度解锁多款卡包。黄铜锁里是下一款，点开能看解锁进度；解锁时立赠 1 包。": {
    ja: "カウンターにレア度別の多彩なパックが並びます。真鍮の錠前をタップすると解放条件を確認でき、解放時には即座に 1 パック進呈されます。",
    en: "Unlock new packs tier by tier at the shop counter. Tap any brass padlock to view progress, and receive 1 free pack on every unlock.",
  },
  "卡牌成长与副词条": { ja: "カード成長＆サブ効果", en: "Card Growth & Sub-Affixes" },
  "放在 Book! 里的卡会积累经验升级，奇兽蛋会破壳觉醒。副词条精简为 7 种 A/S/SS 稀有副词条，旧档词条已无损转换。": {
    ja: "Book! に編成したカードは経験値を積んでレベルアップし、卵は孵化して覚醒します。サブ効果は 7 種の A/S/SS レア効果へ整理され、旧セーブの効果もそのまま変換済みです。",
    en: "Cards slotted in Book! earn EXP to level up, while Eggs hatch into awakened buffs. Sub-Affixes are streamlined into 7 crisp A/S/SS tiers, seamlessly converted from prior saves.",
  },
  "咒语与旅途": { ja: "呪文と島の旅路", en: "Spells & Island Journeys" },
  "咒语卡可以施放了：开战咒语会遇到其他玩家，同行与漂流会遇到奇遇。用掉的咒语不影响收录。": {
    ja: "呪文カードが発動可能に！攻撃系呪文で他プレイヤーとのデュエルへ、同行や漂流で島の奇遇イベントへ出発できます。消費しても図鑑収録はそのまま残ります。",
    en: "Spell cards are now castable: launch duels against rival players or cast Accompany and Drift for Island Events. Consuming a spell never removes it from your Binder.",
  },
  "新的店内音乐": { ja: "新しいショップ BGM", en: "New Shop Music" },
  "商店换上了新的背景音乐。翻开 Book! 时它会变得柔和一些，在设置里可以单独关掉音乐。": {
    ja: "ショップに新しい BGM を追加しました。Book! を開くと穏やかな音色に変化し、設定から BGM のみを個別にオフにできます。",
    en: "The shop now features a brand-new soundtrack that softens whenever you open Book!. Music can be muted separately in Settings.",
  },
  "改动很大，如果遇到问题，欢迎在帮助页联系我们。": {
    ja: "大幅な変更のため、不具合やお気づきの点があればヘルプページよりご連絡ください。",
    en: "This is a big update—if you run into any issues, please reach out via the Help page.",
  },
  "版本更新：记忆卡升级与主屏幕支持": {
    ja: "アップデート：メモリーカード強化＆ホーム画面対応",
    en: "Update: Upgraded Memory Card & Home Screen Support",
  },
  "欢迎来到 Book! 版。这次更新专注于让你的收藏更安全、打开更快。": {
    ja: "Book! 版へようこそ。今回の更新ではコレクションの安全性と起動スピードを強化しました。",
    en: "Welcome to the Book! edition. This update focuses on keeping your collection safer and opening faster.",
  },
  "支持保存到主屏幕": { ja: "ホーム画面への追加に対応", en: "Add to Home Screen Support" },
  "可以把 Book! 版添加到手机主屏幕，像应用一样全屏打开。卡图会缓存在本机，再次进入更快，网络不稳时也能继续浏览。": {
    ja: "Book! 版をスマホのホーム画面に追加し、アプリのように全画面で起動できます。カード画像も端末にキャッシュされ、次回以降の表示が高速でオフライン寄りでも快適に閲覧できます。",
    en: "Install Book! edition to your phone's home screen for a full-screen app feel. Card art caches locally for faster loads and smoother browsing on spotty connections.",
  },
  "更好的存档体验": { ja: "より安心なセーブ体験", en: "Safer Save Experience" },
  "记忆卡区块：区块 0 在拆包后自动存档，区块 1–3 可手动存档、读档；存档与写出的记忆卡文件都经过加密封印。浏览器读取存档失败时会先暂停，不会用空白存档覆盖旧进度。": {
    ja: "メモリーカードブロック：ブロック 0 は開封後に自動保存、ブロック 1〜3 は手動保存・読込に対応。セーブや書き出しファイルはすべて暗号封印され、読込失敗時も空データで上書きせず一時停止します。",
    en: "Memory Card blocks: Block 0 autosaves after pack openings, while Blocks 1–3 support manual save/load. Every save and exported file is cryptographically sealed, and read errors pause safely instead of overwriting your progress.",
  },
  "第一版进度可以带来补给": { ja: "第1版の進行度で旅立ち補給", en: "Bring Supplies from 1st Edition" },
  "第一版与 Book! 版的存档各自独立，第一版保持原样、可以继续游玩；按第一版的收集进度，可以在 Book! 版领取一次加入补给。": {
    ja: "第1版と Book! 版のセーブは独立しており、第1版もそのまま遊び続けられます。第1版の収集状況に応じて、Book! 版で一度だけ旅立ち補給を受け取れます。",
    en: "1st Edition and Book! saves stay completely separate—keep playing 1st Edition anytime, and claim a one-time welcome supply in Book! scaled to your 1st Edition collection.",
  },
  "建议每日存档一次": { ja: "1日1回のバックアップ推奨", en: "Back Up Once a Day" },
  "在「游戏设置 · 记忆卡」写出记忆卡文件并妥善保存，避免意外的数据丢失。": {
    ja: "「ゲーム設定 · メモリーカード」からファイルを書き出して保管しておくと、万が一のデータ消失を防げます。",
    en: "Export your Memory Card file under \"Settings · Memory Card\" and keep a safe copy to guard against unexpected browser data loss.",
  },
  "目前属于 A 测，预计这一周会有一次大更新，丰富游戏玩法，敬请期待。": {
    ja: "現在は αテスト期間中です。今週中にゲームプレイを大きく拡充する大型アップデートを予定していますので、どうぞお楽しみに。",
    en: "We are currently in Alpha, with a major gameplay expansion coming soon—stay tuned!",
  },

  // =========================================================================
  // 11. src/game.js — Pack Catalog & Card Type Labels
  // =========================================================================
  "登岛初遇卡包": { ja: "初上陸パック", en: "First Encounter Pack" },
  "免费初遇礼": { ja: "無料初回ギフト", en: "Free Starter Gift" },
  "你在贪婪之岛的第一包，必得 022 脱拉A梦。": {
    ja: "グリードアイランド最初の 1 パック。022 トラエモンが確定入手。",
    en: "Your very first pack on Greed Island—guarantees 022 Toraemon.",
  },
  "十包里程碑礼": { ja: "10パック達成ギフト", en: "10-Pack Milestone Gift" },
  "十包赠礼": { ja: "10パック贈呈", en: "10-Pack Reward" },
  "累计拆满 10 包的里程碑礼，必得 013 幸运存折。": {
    ja: "累計 10 パック開封の記念ギフト。013 幸運通帳が確定入手。",
    en: "Milestone gift for opening 10 packs—guarantees 013 Luck Bankbook.",
  },
  "二十包里程碑礼": { ja: "20パック達成ギフト", en: "20-Pack Milestone Gift" },
  "二十包赠礼": { ja: "20パック贈呈", en: "20-Pack Reward" },
  "累计拆满 20 包的里程碑礼，必得 025 风险骰子。": {
    ja: "累計 20 パック開封の記念ギフト。025 リスキーダイスが確定入手。",
    en: "Milestone gift for opening 20 packs—guarantees 025 Risky Dice.",
  },
  "基础包": { ja: "ベーシックパック", en: "Basic Pack" },
  "指定+杂卡": { ja: "指定＋アイテム", en: "Slot + Item" },
  "常规指定卡混着岛上道具杂卡，一次一张。": {
    ja: "通常の指定カードと島のアイテムカードが混ざる 1 枚入りパック。",
    en: "One card per pack mixing regular Specified Slots and Island items.",
  },
  "冒险包": { ja: "アドベンチャーパック", en: "Adventure Pack" },
  "三连混抽": { ja: "3枚ミックス", en: "3-Card Mix" },
  "常规指定卡与道具卡混抽，一次三张。": {
    ja: "通常の指定カードとアイテムカードを一度に 3 枚開封。",
    en: "Three cards at once mixing regular Specified Slots and Island items.",
  },
  "奇运包": { ja: "フォーチュンパック", en: "Fortune Pack" },
  "赌运宝石": { ja: "奇運＆宝石", en: "Luck & Gems" },
  "赌运道具、命运宝石与高倍率增幅秘宝。": {
    ja: "奇運アイテム・運命の宝石・高倍率ブースト秘宝を厳選収録。",
    en: "Curated fortune relics, fateful gems, and high-multiplier boosters.",
  },
  "咒语包": { ja: "呪文パック", en: "Spell Pack" },
  "一次性咒语": { ja: "使い切り呪文", en: "Single-Use Spells" },
  "三张一次性咒语卡，对决与奇遇都靠它。": {
    ja: "デュエルや奇遇に欠かせない使い切り呪文カードを 3 枚封入。",
    en: "Three single-use Spell cards built for Hunter Duels and Island Events.",
  },
  "指定包": { ja: "指定ポケットパック", en: "Specified Pack" },
  "纯指定卡": { ja: "指定カード確定", en: "Pure Specified" },
  "只出常规指定口袋卡，没有杂卡。": {
    ja: "通常の指定ポケットカードのみ排出。アイテム混入なし。",
    en: "Strictly regular Specified Slot cards—zero filler items.",
  },
  "稀有包": { ja: "レアパック", en: "Rare Pack" },
  "只出常规 A、S、SS 级指定卡。": {
    ja: "通常の A・S・SS ランク指定カードのみ排出。",
    en: "Strictly regular A, S, and SS rank Specified Slot cards.",
  },
  "指定三连": { ja: "指定ポケット3連", en: "Specified Trio" },
  "三张指定": { ja: "指定カード3枚", en: "3 Specified Cards" },
  "三张纯常规指定卡，连撕三张。": {
    ja: "純粋な通常指定カードを 3 枚まとめて開封。",
    en: "Three pure regular Specified Slot cards torn open back-to-back.",
  },
  "全幅包": { ja: "フルアートパック", en: "Full Art Pack" },
  "必出全幅": { ja: "フルアート確定", en: "Guaranteed Full Art" },
  "可选指定卡、道具卡或咒语卡，必出该类未收录的全幅异画。": {
    ja: "指定・アイテム・呪文から選択。選んだ種類の未収録フルアートが必ず出ます。",
    en: "Choose Specified, Item or Spell for a new Full Art of that type.",
  },
  "立体全幅包": { ja: "立体フルアートパック", en: "3D Full Art Pack" },
  "三层景深": { ja: "3層パララックス", en: "3-Layer Depth" },
  "最高稀有度的全幅卡。转动卡面，前景与远景会随之移动。": {
    ja: "最高レア度の立体フルアート。カードを傾けると前景と遠景が奥行きをもって動く。",
    en: "The rarest Full Art tier—tilt the card to watch foreground and background shift in 3D depth.",
  },
  "咒语卡": { ja: "呪文カード", en: "Spell Card" },
  "指定口袋卡": { ja: "指定ポケットカード", en: "Specified Slot Card" },
  "自由口袋卡": { ja: "フリーポケットカード", en: "Free Slot Card" },
  "GM 专用卡": { ja: "GM専用カード", en: "GM Exclusive" },

  // =========================================================================
  // 12. src/storage/errors.js — API & Gameplay Errors
  // =========================================================================
  "当前账号已变更，请核对余额后重新购买。": {
    ja: "現在のアカウントが切り替わりました。所持コインをご確認のうえ再度ご購入ください。",
    en: "Active account changed—please check your Coin balance and try buying again.",
  },
  "金币不足，请稍候再来。": {
    ja: "コインが足りません。少し貯めてからまたお越しください。",
    en: "Not enough Coins—check back once you have earned more.",
  },
  "账号或密码不正确。": {
    ja: "ハンター名またはパスワードが正しくありません。",
    en: "Incorrect Hunter name or password.",
  },
  "这个猎人名已经有人使用。": {
    ja: "そのハンター名はすでに使われています。",
    en: "That Hunter name is already taken.",
  },
  "会话已结束，请刷新后重试。": {
    ja: "セッションが終了しました。ページを更新してやり直してください。",
    en: "Your session has expired. Refresh the page and try again.",
  },
  "猎人名须为 3–64 个字母、文字、数字、下划线、点或短横线。": {
    ja: "ハンター名は 3〜64 文字の英数字・漢字かな・アンダースコア・ドット・ハイフンで入力してください。",
    en: "Hunter name must be 3–64 letters, characters, digits, underscores, dots, or hyphens.",
  },
  "密码须为 8–256 个字符。": {
    ja: "パスワードは 8〜256 文字で入力してください。",
    en: "Password must be 8–256 characters.",
  },
  "此卡池暂时无法开包。": {
    ja: "このパックは現在開封できません。",
    en: "This pack pool is temporarily unavailable.",
  },
  "该主题卡包尚未解锁，请先通过拆包或收集达成解锁条件。": {
    ja: "このテーマパックはまだ未解放です。パック開封や収集を進めて解放条件を満たしてください。",
    en: "This pack is still locked—keep opening packs or collecting cards to unlock it.",
  },
  "请先将 № 022 脱拉A梦放入 Book! 出战活页后再领取腹袋金币。": {
    ja: "先に № 022 トラエモンを Book! の編成ページに入れてから、腹袋のコインを受け取ってください。",
    en: "Place № 022 Toraemon into your Book! Active Pages before claiming pocket Coins.",
  },
  "暂未达到该里程碑奖励条件或已领取过。": {
    ja: "マイルストーン条件をまだ満たしていないか、すでに受取済みです。",
    en: "Milestone requirement not yet met, or this reward has already been claimed.",
  },
  "请先将 № 025 风险骰子放入 Book! 出战活页以开启多利亚斯赌台。": {
    ja: "ドリアスのカジノ卓を開くには、先に № 025 リスキーダイスを Book! の編成ページに入れてください。",
    en: "Place № 025 Risky Dice into your Book! Active Pages to open the Dorias Casino Table.",
  },
  "风险骰子正在冷却蓄力中，请稍候再掷。": {
    ja: "リスキーダイスはただいま回数回復中です。少し待ってから振ってください。",
    en: "Risky Dice is recharging—wait a moment before rolling again.",
  },
  "Book! 页数不够了：先移出一张卡，或换上「负片」卡。": {
    ja: "Book! のページが足りません。カードを 1 枚外すか、ページ拡張・0ページカードを入れてください。",
    en: "Not enough Book! pages: remove a card first, or swap in a Negative / zero-page card.",
  },
  "该卡牌无法放入 Book! 出战活页（仅支持已收录的游戏卡牌，且同名限放 1 张）。": {
    ja: "そのカードは Book! に編成できません（収録済みの対象カードのみ、同名 1 枚まで）。",
    en: "That card cannot be slotted into Book! (only owned eligible game cards, max 1 copy per name).",
  },
  "该词条尚未在此卡牌上解锁。": {
    ja: "そのサブ効果はまだこのカードで解放されていません。",
    en: "That Sub-Affix is not unlocked on this card yet.",
  },
  "激活码无效，请核对管理员提供的完整激活码。": {
    ja: "アクティベーションコードが無効です。管理者から受け取った完全なコードをご確認ください。",
    en: "Invalid activation code. Please check the full code provided by the administrator.",
  },
  "这枚激活码已被使用，每枚激活码仅限核销一次。": {
    ja: "このコードは使用済みです。1つのコードにつき 1 回限り有効です。",
    en: "This activation code has already been redeemed (one use per code).",
  },
  "请确认将金币计入当前存档后再核销。": {
    ja: "現在のセーブにコインを付与することを確認してから引き換えてください。",
    en: "Please confirm crediting the Coins to your current save before redeeming.",
  },
  "这份存档已经领取过加入 v2 的补给。": {
    ja: "このセーブはすでに Book! 版の旅立ち補給を受け取り済みです。",
    en: "This save has already claimed the Book! edition welcome supply.",
  },
  "这份第一版存档已经为另一份 v2 存档兑换过补给。": {
    ja: "この第1版セーブはすでに別の Book! 版セーブへ補給を引き換え済みです。",
    en: "This 1st Edition save has already redeemed its welcome supply for another Book! save.",
  },
  "没有找到第一版的收集进度。": {
    ja: "第1版の収集データが見つかりませんでした。",
    en: "No 1st Edition collection progress was found.",
  },
  "这是 Book! 版记忆卡，请直接在记忆卡中读取。": {
    ja: "これは Book! 版のメモリーカードです。メモリーカード画面から直接読み込んでください。",
    en: "This is already a Book! Memory Card—load it directly in the Memory Card menu.",
  },
  "记忆卡读取失败：浏览器存储暂时无法访问，已暂停新建存档以免覆盖旧进度。": {
    ja: "メモリーカード読込エラー：ブラウザ保存領域にアクセスできないため、既存進行の上書きを防ぐため新規作成を一時停止しました。",
    en: "Memory Card read failed: browser storage is temporarily unreachable. Creating a blank save was paused to protect your existing progress.",
  },
  "记忆卡封印受损：本机存档被改动过，已拒绝读取。": {
    ja: "メモリーカード封印破損：ローカルセーブが改ざんされているため読込を拒否しました。",
    en: "Memory Card seal broken: local save data was tampered with and rejected.",
  },
  "存档数据校验未通过或格式无效，无法同步。": {
    ja: "セーブデータの検証に失敗したか形式が無効なため、同期できませんでした。",
    en: "Save data failed verification or has an invalid format and cannot be synced.",
  },
  "此看板仅对管理员账号（默认 Ender）开放。": {
    ja: "このパネルは管理者アカウント（初期設定：Ender）専用です。",
    en: "This dashboard is restricted to administrator accounts (default: Ender).",
  },
  "静态版只保存本机身份；如需账号登录，请切换服务器模式。": {
    ja: "ローカル版では端末内のデータのみ保存されます。アカウントでログインするにはサーバー接続へ切り替えてください。",
    en: "Local Browser mode stores progress on this device only. Switch to Server Mode to sign in with an account.",
  },
  "暂时无法连接游戏服务器，请检查网络后重试。": {
    ja: "ゲームサーバーへ接続できません。通信環境を確認して再試行してください。",
    en: "Unable to reach the game server. Check your connection and try again.",
  },
  "无法连接商店，请重试。": {
    ja: "ショップに接続できませんでした。もう一度お試しください。",
    en: "Could not connect to the shop. Please try again.",
  },

  // =========================================================================
  // 13. src/storage/memory-code.js — Hunter Memory Code Validation Errors
  // =========================================================================
  "记忆码不完整，请确认已完整复制。": {
    ja: "メモリーコードが途中で切れています。最後までコピーされているかご確認ください。",
    en: "Memory Code is incomplete—make sure you copied the entire code.",
  },
  "记忆码数值异常，无法解析。": {
    ja: "メモリーコードの数値が異常なため読み取れません。",
    en: "Memory Code contains an invalid value and cannot be decoded.",
  },
  "记忆码卡牌数据不完整。": {
    ja: "メモリーコードのカードデータが不完全です。",
    en: "Memory Code card data is incomplete.",
  },
  "记忆码中包含异常卡牌张数，已拒绝载入。": {
    ja: "メモリーコードに不正なカード枚数が含まれているため読込を拒否しました。",
    en: "Memory Code contains an out-of-range card count and was rejected.",
  },
  "请输入猎人记忆码。": {
    ja: "ハンターメモリーコードを入力してください。",
    en: "Please enter a Hunter Memory Code.",
  },
  "记忆码格式无效，应以 GI1- 开头。": {
    ja: "メモリーコードの形式が無効です。GI1- で始まるコードを入力してください。",
    en: "Invalid Memory Code format—it must start with GI1-.",
  },
  "记忆码格式无效，应以 GI2- 或 GI1- 开头。": {
    ja: "メモリーコードの形式が無効です。GI2- または GI1- で始まるコードを入力してください。",
    en: "Invalid Memory Code format—it must start with GI2- or GI1-.",
  },
  "记忆码压缩数据受损，无法解析。": {
    ja: "メモリーコードの圧縮データが破損しているため読み取れません。",
    en: "Memory Code compressed payload is corrupted and cannot be decoded.",
  },
  "记忆码包含非法字符，请检查是否完整复制。": {
    ja: "メモリーコードに無効な文字が含まれています。正しくコピーされているかご確認ください。",
    en: "Memory Code contains invalid characters—check that it was copied cleanly.",
  },
  "记忆码长度不足，可能未完整复制。": {
    ja: "メモリーコードが短すぎます。コピーが途切れている可能性があります。",
    en: "Memory Code is too short and may have been truncated when copied.",
  },
  "记忆码封缄校验未通过：内容已被改动或复制残缺，已拒绝载入。": {
    ja: "メモリーコードの封印検証に失敗しました。内容が改変されたか欠損しているため読込を拒否しました。",
    en: "Memory Code seal verification failed: content was altered or incomplete and has been rejected.",
  },
  "记忆码状态位异常，已拒绝载入。": {
    ja: "メモリーコードのステータス値が異常なため読込を拒否しました。",
    en: "Memory Code status flags are invalid; load rejected.",
  },
  "记忆码金币数超出有效范围，已拒绝载入。": {
    ja: "メモリーコードのコイン数が有効範囲を超えているため読込を拒否しました。",
    en: "Memory Code Coin count is out of valid bounds; load rejected.",
  },
  "记忆码状态数据不完整。": {
    ja: "メモリーコードの状態データが不完全です。",
    en: "Memory Code state data is incomplete.",
  },
  "记忆码蓄力槽位异常，已拒绝载入。": {
    ja: "メモリーコードのチャージ値が異常なため読込を拒否しました。",
    en: "Memory Code charge slot data is invalid; load rejected.",
  },
  "记忆码猎人名数据不完整。": {
    ja: "メモリーコードのハンター名データが不完全です。",
    en: "Memory Code Hunter name data is incomplete.",
  },
  "记忆码猎人名长度异常。": {
    ja: "メモリーコードのハンター名の長さが不正です。",
    en: "Memory Code Hunter name length is invalid.",
  },
  "记忆码藏卡索引缺失。": {
    ja: "メモリーコードの所持カード索引が欠落しています。",
    en: "Memory Code collection index is missing.",
  },
  "记忆码藏卡数量超出图鉴上限。": {
    ja: "メモリーコードのカード種数が図鑑上限を超えています。",
    en: "Memory Code card count exceeds the Binder catalog limit.",
  },
  "记忆码藏卡条目不完整。": {
    ja: "メモリーコードの所持カード項目が不完全です。",
    en: "Memory Code collection entry is incomplete.",
  },
  "记忆码卡牌索引异常，已拒绝载入。": {
    ja: "メモリーコードのカード索引が異常なため読込を拒否しました。",
    en: "Memory Code card index is invalid; load rejected.",
  },
  "记忆码存在空卡牌条目。": {
    ja: "メモリーコードに空のカード項目が含まれています。",
    en: "Memory Code contains an empty card entry.",
  },
  "记忆码图鉴位图不完整。": {
    ja: "メモリーコードの図鑑データが不完全です。",
    en: "Memory Code Binder bitmap is incomplete.",
  },
  "记忆码存在无效扩展条目。": {
    ja: "メモリーコードに無効な拡張項目が含まれています。",
    en: "Memory Code contains an invalid extended card entry.",
  },
  "记忆码立体全幅图鉴数量超出上限。": {
    ja: "メモリーコードの立体フルアート図鑑数が上限を超えています。",
    en: "Memory Code 3D Full Art catalog count exceeds the limit.",
  },
  "记忆码立体全幅索引异常，已拒绝载入。": {
    ja: "メモリーコードの立体フルアート索引が異常なため読込を拒否しました。",
    en: "Memory Code 3D Full Art index is invalid; load rejected.",
  },
  "记忆码包含多余尾部字节，已拒绝载入。": {
    ja: "メモリーコードに余分なデータが含まれているため読込を拒否しました。",
    en: "Memory Code has unexpected trailing bytes; load rejected.",
  },

  // =========================================================================
  // 14. src/storage/save-archive.js — Save Archive Export / Import Errors
  // =========================================================================
  "当前没有可导出的本机存档。": {
    ja: "書き出せるローカルセーブがありません。",
    en: "There is no local save available to export.",
  },
  "当前没有活跃的猎人档案。": {
    ja: "アクティブなハンタープロフィールがありません。",
    en: "There is no active Hunter profile.",
  },
  "当前未连接猎人会话，无法导出存档。": {
    ja: "ハンターセッションに接続されていないため、セーブを書き出せません。",
    en: "Not connected to a Hunter session—cannot export save.",
  },
  "当前没有可生成记忆码的本机进度。": {
    ja: "メモリーコードを作成できるローカル進行データがありません。",
    en: "There is no local progress available to generate a Memory Code.",
  },
  "当前未连接猎人会话，无法生成记忆码。": {
    ja: "ハンターセッションに接続されていないため、メモリーコードを作成できません。",
    en: "Not connected to a Hunter session—cannot generate a Memory Code.",
  },
  "存档内部结构受损，无法载入。": {
    ja: "セーブデータの内部構造が破損しているため読み込めません。",
    en: "Save archive structure is corrupted and cannot be loaded.",
  },
  "存档中缺少有效的猎人档案。": {
    ja: "セーブデータに有効なハンタープロフィールが含まれていません。",
    en: "Save archive is missing a valid Hunter profile.",
  },
  "存档金币数值异常，已拒绝载入。": {
    ja: "セーブ内のコイン数が異常なため読込を拒否しました。",
    en: "Save archive Coin value is out of range; load rejected.",
  },
  "存档奇运数值异常，已拒绝载入。": {
    ja: "セーブ内の奇運値が異常なため読込を拒否しました。",
    en: "Save archive Luck value is out of range; load rejected.",
  },
  "存档包含非图鉴卡牌条目，已拒绝载入。": {
    ja: "図鑑に存在しないカード項目が含まれているため読込を拒否しました。",
    en: "Save archive contains unknown non-catalog card entries; load rejected.",
  },
  "存档卡牌张数超出范围，已拒绝载入。": {
    ja: "セーブ内のカード枚数が許容範囲を超えているため読込を拒否しました。",
    en: "Save archive card quantity is out of bounds; load rejected.",
  },
  "无法读取存档文件：不是有效的 JSON 格式。": {
    ja: "セーブファイルを読み込めません：有効な JSON 形式ではありません。",
    en: "Unable to read save file: not valid JSON.",
  },
  "这不是有效的贪婪之岛记忆卡存档文件。": {
    ja: "有効なグリードアイランド・メモリーカードファイルではありません。",
    en: "This is not a valid Greed Island Memory Card archive file.",
  },
  "存档文件缺少必要封缄字段。": {
    ja: "セーブファイルに必要な封印フィールドが不足しています。",
    en: "Save file is missing required seal fields.",
  },
  "记忆卡封缄校验未通过：存档文件已被改动或损坏，已拒绝载入。": {
    ja: "メモリーカードの封印検証に失敗しました。ファイルが改変または破損しているため読込を拒否しました。",
    en: "Memory Card seal check failed: the archive file was modified or corrupted and rejected.",
  },
  "记忆卡密文解封失败，文件可能已损坏。": {
    ja: "メモリーカードの復号に失敗しました。ファイルが破損している可能性があります。",
    en: "Failed to unseal the Memory Card vault—the file may be corrupted.",
  },
  "记忆卡摘要与正文不一致，已拒绝载入。": {
    ja: "メモリーカードの要約と本体データが一致しないため読込を拒否しました。",
    en: "Memory Card summary does not match its contents; load rejected.",
  },
  "记忆卡文件缺少封印数据。": {
    ja: "メモリーカードファイルに封印データが含まれていません。",
    en: "Memory Card file is missing sealed payload data.",
  },
  "记忆卡封印校验未通过：文件已被改动或损坏，已拒绝载入。": {
    ja: "メモリーカードの封印検証に失敗しました。ファイルが改ざん・破損しているため読込を拒否しました。",
    en: "Memory Card seal verification failed: file was tampered with or damaged and rejected.",
  },
  "记忆卡解封失败，文件可能已损坏或未完整复制。": {
    ja: "メモリーカードの開封に失敗しました。破損またはコピー途切れの可能性があります。",
    en: "Failed to open Memory Card—the file may be damaged or incompletely copied.",
  },
  "记忆码内容为空。": {
    ja: "メモリーコードの内容が空です。",
    en: "Memory Code payload is empty.",
  },
  "请粘贴猎人记忆码或选择 .gi-save.json 记忆卡文件。": {
    ja: "ハンターメモリーコードを貼り付けるか、.gi-save.json メモリーカードファイルを選択してください。",
    en: "Paste a Hunter Memory Code or choose a .gi-save.json Memory Card file.",
  },

  // =========================================================================
  // 15. src/storage/local-game-api.js & game-api.js
  // =========================================================================
  "记忆卡读取失败：浏览器存储暂时无法访问，为避免覆盖旧进度已暂停新建存档。": {
    ja: "メモリーカード読込エラー：ブラウザ保存領域へアクセスできないため、既存データ保護のため新規作成を停止しました。",
    en: "Memory Card read failed: browser storage is temporarily inaccessible. New save creation was paused to avoid overwriting existing progress.",
  },
  "记忆卡写入失败：本次操作未能保存，请稍后重试。": {
    ja: "メモリーカード書込エラー：今回の操作を保存できませんでした。しばらくしてから再試行してください。",
    en: "Memory Card write failed: this action could not be saved. Please try again shortly.",
  },
  "这是 Book! 版记忆卡，请直接在记忆卡中读取，无需申请加入补给。": {
    ja: "これは Book! 版のメモリーカードです。補給申請は不要なのでメモリーカード画面からそのまま読み込んでください。",
    en: "This is already a Book! Memory Card—load it directly from the Memory Card menu instead of requesting a welcome supply.",
  },
  "存档已变化，请回到经典版核对启程礼后再切换。": {
    ja: "セーブ内容が変更されました。クラシック版に戻って旅立ちギフトを確認してから切り替えてください。",
    en: "Your save changed—return to Classic edition to verify your Departure Gift before switching.",
  },
  "这份记忆卡已经领取过加入补给。": {
    ja: "このメモリーカードはすでに旅立ち補給を受け取り済みです。",
    en: "This Memory Card has already claimed the welcome supply.",
  },
  "这份第一版存档已经为本机的另一份记忆卡兑换过补给。": {
    ja: "この第1版セーブはすでにこの端末の別メモリーカードで補給を引き換え済みです。",
    en: "This 1st Edition save has already redeemed its supply for another Memory Card on this device.",
  },
  "这枚激活码已在本机使用过。": {
    ja: "このアクティベーションコードはこの端末で使用済みです。",
    en: "This activation code has already been used on this device.",
  },
  "这是第一版（v1）的记忆卡。两个版本的存档相互独立：请到第一版继续游玩，或用它申请「加入 v2」补给。": {
    ja: "これは第1版（v1）のメモリーカードです。両バージョンのセーブは独立しています。第1版で続けて遊ぶか、Book! 版の旅立ち補給申請にお使いください。",
    en: "This is a 1st Edition (v1) Memory Card. Saves for the two editions are separate: continue playing in 1st Edition, or use it to claim your Book! (v2) welcome supply.",
  },
  "记忆卡存档内容无效，无法载入。": {
    ja: "メモリーカードのセーブ内容が無効なため読み込めません。",
    en: "Memory Card save contents are invalid and cannot be loaded.",
  },
  "当前环境不支持撤销恢复。": {
    ja: "現在の環境では復元の取り消しに対応していません。",
    en: "Undo restore is not supported in this environment.",
  },
  "没有可撤销的覆盖记录。": {
    ja: "取り消せる上書き履歴がありません。",
    en: "There is no overwrite history available to undo.",
  },
  "服务器地址必须使用 http:// 或 https://。": {
    ja: "サーバーURLは http:// または https:// で始まる必要があります。",
    en: "Server URL must begin with http:// or https://.",
  },
  "此浏览器没有 IndexedDB；当前会话只能使用内存临时存档。": {
    ja: "このブラウザでは IndexedDB が利用できないため、現在は一時メモリ保存のみ動作します。",
    en: "IndexedDB is unavailable in this browser; this session can only use temporary in-memory saves.",
  },
  "服务器健康检查不是 JSON { ok: true }": {
    ja: "サーバーのヘルスチェック応答が JSON { ok: true } ではありません",
    en: "Server health check did not return JSON { ok: true }",
  },

  // =========================================================================
  // 16. shared/storage/{activation-codes,crypto-seal,memory-slots,pack-checkout}.js
  // =========================================================================
  ["初行者补给 · 150 " + "J"]: { ja: "初心者補給 · 150 コイン", en: "Starter Supply · 150 Coins" },
  ["探索者补给 · 200 " + "J"]: { ja: "探索者補給 · 200 コイン", en: "Explorer Supply · 200 Coins" },
  ["资深猎人补给 · 300 " + "J"]: { ja: "ベテランハンター補給 · 300 コイン", en: "Veteran Hunter Supply · 300 Coins" },
  ["玛莎多拉宝库 · 500 " + "J"]: { ja: "マサドラの宝庫 · 500 コイン", en: "Masadora Vault · 500 Coins" },
  ["贪婪之岛典藏 · 1000 " + "J"]: { ja: "グリードアイランド秘蔵 · 1000 コイン", en: "Greed Island Reserve · 1000 Coins" },

  "记忆卡数据损坏，无法读取。": {
    ja: "メモリーカードのデータが破損しているため読み取れません。",
    en: "Memory Card data is corrupted and cannot be read.",
  },
  "记忆卡数据不完整，可能未完整复制。": {
    ja: "メモリーカードのデータが不完全です。コピーが途切れている可能性があります。",
    en: "Memory Card data is incomplete—it may have been truncated when copied.",
  },
  "记忆卡封印校验未通过：内容被改动或已损坏，已拒绝读取。": {
    ja: "メモリーカードの封印検証に失敗しました。内容が改ざんまたは破損しているため読込を拒否しました。",
    en: "Memory Card seal check failed: content was altered or corrupted and rejected.",
  },
  "自动存档": { ja: "オートセーブ", en: "Autosave" },
  "请重新选择卡包。": { ja: "パックをもう一度お選びください。", en: "Please select a pack again." },
  "失物包裹已到，选一件签收": { ja: "落とし物便が到着、1つ選んで受取", en: "Lost parcel arrived — pick one" },
  "出战光环": { ja: "編成オーラ", en: "Deck Aura" },
  "出战秘宝": { ja: "編成秘宝", en: "Deck Relic" },
  "佩戴者可反弹诅咒。放入 Book! 出战生效：投掷风险骰子遭遇「大凶」时将自动反弹厄运并化险为夷；对决中的防壁也会升级为反射，幸运存折重置时留存初始幸运。": {
    ja: "呪いを跳ね返す首飾り。Book! に編成中：リスキーダイスの「大凶」を自動で弾き、対決の「防壁」が「反射」に強化され、幸運通帳リセット時の底運も維持します。",
    en: "Deflects curses while active in Book!: automatically blocks Risky Dice Unlucky rolls, upgrades Duel Shields into Reflect, and preserves Luck Passbook floor on reset.",
  },
  "放进 Book! 激活光环：护佑风险骰子免受大凶反噬，并将对决防壁升级为反射。": {
    ja: "Book! に編成で発動：リスキーダイスの大凶を自動で弾き、対決の防壁を反射へ強化します。",
    en: "Place in Book! to activate: blocks Risky Dice Unlucky rolls and upgrades Duel Shields into Reflect.",
  },
  "获得咒语卡「透视」×1、「扒手」×1、「同行」×1、+12 金币": {
    ja: "スペル「透視」×1・「扒手」×1・「同行」×1、+12 コインを獲得",
    en: "Gained Spells Sight ×1, Pickpocket ×1, Accompany ×1, +12 Coins",
  },
  "行商注意到你手头暂缺对决咒语，慷慨赠上一套侦查、顺手与同行咒语以备不时之需。": {
    ja: "行商人は手持ちのスペルが少ないことに気づき、偵察・奪取・同行のスペル一式を気前よく譲ってくれた。",
    en: "Noticing you're low on spells, the peddler generously hands you a scouting, pickpocket, and Accompany kit.",
  },
});
