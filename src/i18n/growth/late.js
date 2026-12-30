/*
 * Late-growth effect-line templates (cards after 081, plus unnumbered growth cards).
 *
 * The first column is generated from formatCardEffectLine(id, level) by replacing
 * every Arabic-number token with '#'.  The other columns use $1, $2, ... in the
 * same order as those tokens. This includes fixed numbers and decimals.
 */
export default [
  [
    "买包基础减价 #%。已有大天使时，可消耗 # 张一次推进 #% 圣息，最多补满本轮",
    "パック基本価格を $1% OFF。大天使所持時、$2枚を消費して聖息を一度に $3% 進める（今周回の上限まで）",
    "Packs are $1% cheaper. With Angel's Breath, spend $2 Voucher to advance Holy Breath by $3% once, up to this round's cap.",
  ],
  [
    "商店买包基础享受 #% 折扣，利梅罗城堡问答大会享受 # 次豁免",
    "ショップのパック基本価格を $1% OFF。リーメイロ城クイズ大会で $2 回の免除",
    "Shop packs get a base $1% discount. The Limeiro Castle Quiz grants $2 exemption.",
  ],
  [
    "对决开局获得 # 层护盾，免疫奇遇盗窃并反击获得 # 金币",
    "対決開始時にシールドを $1 層得る。奇遇の強奪を無効化し、反撃で $2 コインを得る",
    "Start each Duel with $1 shield stacks. Block encounter theft and gain $2 Coins on the counterattack.",
  ],
  [
    "对决免疫驱逐且战利品不会掉落，旅途推进速度提升 +#%",
    "対決中は追放無効で戦利品を失わず、旅路進行速度 +$1%",
    "Duels cannot expel you and never drop loot; Journey progress speed +$1%.",
  ],
  [
    "对决偷牌优先锁定高稀有卡，每次偷牌额外带走 # 金币",
    "対決中の奪取は高レアカードを優先し、毎回追加 $1 コイン",
    "Duel steals prioritize high-rarity cards and take $1 extra Coins each time.",
  ],
  [
    "对决偷牌优先锁定高稀有卡（单次偷取 # 张），每次偷牌额外带走 # 金币",
    "対決中の奪取は高レアカードを優先（一度に $1 枚）、毎回追加 $2 コイン",
    "Duel steals prioritize high-rarity cards (take $1 cards per steal), plus $2 Coins each time.",
  ],
  [
    "付费包重复卡炼银，# 白银换半价券或 # 点基础经验。只有经验瓶受主效果增幅",
    "有料パックの重複カードを銀に精錬。銀 $1 で半額券または基礎経験値 $2 を交換。経験ボトルだけ主効果で増幅",
    "Refine duplicate paid-pack cards into Silver: trade $1 Silver for a half-price coupon or $2 base EXP. Only EXP bottles receive the primary-effect boost.",
  ],
  [
    "付费包重复卡炼银 +#%，# 白银换半价券或 # 点基础经验。只有经验瓶受主效果增幅",
    "有料パックの重複カードを銀に精錬 +$1%。銀 $2 で半額券または基礎経験値 $3 を交換。経験ボトルだけ主効果で増幅",
    "Refine duplicate paid-pack cards into Silver at +$1%. Trade $2 Silver for a half-price coupon or $3 base EXP. Only EXP bottles receive the primary-effect boost.",
  ],
  [
    "储量 +#。每 # 分钟代收产金、鱼和满阶酒或温养奇蛋，得 # 金币小费。代收产金 +#%。单领退税无额外奖励",
    "保管上限 +$1。$2分ごとにコイン・魚・熟成酒を回収し、奇蛋を温養。チップ $3 コイン。自動回収のコイン +$4%。還付だけの受取には追加報酬なし",
    "Storage +$1. Every $2 minutes, collect Coins, fish, and fully aged wine or warm a Master Egg. Earn a $3-Coin tip. Auto-collected Coins +$4%. Tax-only claims get no extra reward.",
  ],
  [
    "对决被偷袭时反抢 # 张最稀有卡牌并震晕对手，反击额外获得 # 金币",
    "対決で奪われると最もレアなカードを $1 枚奪い返し、相手を気絶。反撃で追加 $2 コイン",
    "When robbed in a Duel, steal back $1 card—the rarest one—and stun the foe. Counterattack for $2 extra Coins.",
  ],
  [
    "对决开局震晕对手 # 回合且首回合无视防壁，同时震落 # 金币",
    "対決開始時、相手を $1 ターン気絶させ、初回は防壁を無視。同時に $2 コインを震落",
    "At Duel start, stun the foe for $1 turn and ignore Defensive Wall on the first turn. Knock down $2 Coins.",
  ],
  [
    "按实付金额的 #% 退税，最多攒 # 金币。对决获胜另得 # 金币",
    "実支払額の $1% を還付、蓄積上限 $2 コイン。対決勝利で追加 $3 コイン",
    "Refund $1% of the amount paid, up to $2 Coins. Duel wins add $3 Coins.",
  ],
  [
    "占用 # 页，猎人对决开局翻开敌方 # 张未翻开的卡牌",
    "$1ページを使い、ハンター対決開始時に敵の伏せカードを $2 枚公開",
    "Uses $1 pages. Reveal $2 face-down enemy cards at the start of a Hunter Duel.",
  ],
  [
    "占用 # 页，猎人对决开局翻开敌方全部卡牌",
    "$1ページを使い、ハンター対決開始時に敵のカードをすべて公開",
    "Uses $1 pages. Reveal all enemy cards at the start of a Hunter Duel.",
  ],
  [
    "对决每回合可连续施放 # 张咒语，每次连施额外获得 # 金币",
    "対決では毎ターン $1 枚のスペルを連続発動でき、連続発動ごとに追加 $2 コイン",
    "Cast $1 Spell cards in succession each Duel turn. Each chain grants $2 extra Coins.",
  ],
  [
    "对决每回合可连续施放 # 张咒语，连施获得 # 金币，且第 # 张咒语不增加警戒",
    "対決では毎ターン $1 枚のスペルを連続発動でき、連続発動で $2 コイン。スペル番号 $3 は警戒を増やさない",
    "Cast $1 Spell cards in succession each Duel turn. The chain grants $2 Coins, and Spell number $3 does not raise Alert.",
  ],
  [
    "对决开局展开暗幕并可隐身脱身（节奏对决每段第 # 招前额外回 # 格念气，每段限一次），旅途推进提升 +#%",
    "対決開始時に暗幕を展開し潜伏撤退可能（リズム対決では各段 $1 手目までにオーラを $2 回復、各段一度）。旅路進行 +$3%",
    "Opens Duels with Blackout Curtain and stealth escape (Rhythm Duels restore +$2 Aura before move $1, once per phase); Journey progress +$3%.",
  ],
  [
    "每 # 分钟可喂食多余的重复卡牌，产出 # 张实用咒语卡",
    "$1分ごとに余分な重複カードを与え、実用スペルカードを $2 枚生産",
    "Every $1 minutes, feed extra duplicate cards to produce $2 useful Spell cards.",
  ],
  [
    "每 # 分钟可喂食重复卡牌产出 # 张咒语卡（高稀有咒语权重 +#%）",
    "$1分ごとに重複カードを与えてスペルカードを $2 枚生産（高レアスペルの重み +$3%）",
    "Every $1 minutes, feed duplicate cards to produce $2 Spell cards (high-rarity Spell weight +$3%).",
  ],
  [
    "每 # 分钟可喂食重复卡牌，每次产出 # 张咒语卡（高稀有咒语权重 +#%）",
    "$1分ごとに重複カードを与え、毎回 $2 枚のスペルカードを生産（高レアスペルの重み +$3%）",
    "Every $1 minutes, feed duplicate cards to produce $2 Spell cards each time (high-rarity Spell weight +$3%).",
  ],
  [
    "每 # 分钟可拍摄 # 张定时卡牌，立刻产出 # 金币",
    "$1分ごとに定時カードを $2 枚撮影し、すぐに $3 コインを生産",
    "Every $1 minutes, photograph $2 timed cards and instantly produce $3 Coins.",
  ],
  [
    "对决无视防壁与暗幕并识破事件陷阱，破防壁时额外获得 # 金币",
    "対決で防壁と暗幕を無視してイベントの罠を見破り、防壁を破ると追加 $1 コイン",
    "In Duels, ignore Defensive Wall and Blackout Curtain and see through event traps. Breaking a Wall grants $1 extra Coins.",
  ],
  [
    "每 # 分钟领取 # 金币。图鉴每收录 # 种，稿酬额外增加 # 金币",
    "$1 分ごとに $2 コイン。図鑑登録 $3 種ごとに原稿料が $4 コイン増える",
    "Earn $2 Coins every $1 min, plus $4 Coins for every $3 distinct cards recorded.",
  ],
  [
    "商店买包享受 #% 折扣",
    "ショップのパック $1% OFF",
    "Shop packs are $1% off.",
  ],
  [
    "开包时 #% 概率奇运 -# 点，#% 概率奇运暴涨 +# 点",
    "開封時、$1%の確率で奇運 -$2、$3%の確率で奇運が +$4 急上昇",
    "When opening a pack, $1% chance to lose $2 Luck, or $3% chance for Luck to surge by +$4.",
  ],
  [
    "猎人对决获胜时结算金币提升 +#%，旅途推进 +#%",
    "ハンター対決の勝利時、精算コイン +$1%、旅路進行 +$2%",
    "Hunter Duel wins grant +$1% Coins and +$2% Journey progress.",
  ],
  [
    "对决首回合必破防壁且首次偷牌不增加警戒，首次偷牌额外获得 # 金币",
    "対決の初回ターンは必ず防壁を破り、初回奪取で警戒を増やさず、追加 $1 コインを得る",
    "The first Duel turn always breaks Defensive Wall. The first steal adds no Alert and grants $1 extra Coins.",
  ],
  [
    "不占书页的生物伙伴，每 # 分钟产出 # 金币，基础储量 # 份",
    "Book! のページを使わない生物伙伴。$1分ごとに $2 コインを生産、基本貯蔵 $3 回分",
    "A creature companion that uses no Book! pages. Every $1 minutes it produces $2 Coins, with $3 base charges.",
  ],
  [
    "使右侧相邻的 # 张定时卡牌时间加速 +#%",
    "右隣の定時カード $1 枚の時間を +$2% 加速",
    "Accelerates the timer of $1 adjacent right-side timed card by +$2%.",
  ],
  [
    "反弹风险骰子大凶、防壁升级为反射（节奏对决念气上限 +#（#→#）），触发时赠送 # 点奇运",
    "リスキーダイスの大凶を反射し、防壁を反射へ強化（リズム対決のオーラ上限 +$1（$2→$3））。発動時に奇運 +$4",
    "Reflect Risky Dice calamity and upgrade Defensive Wall to Reflect (Rhythm Duel Aura cap +$1 ($2→$3)). Grants +$4 Luck on trigger.",
  ],
  [
    "岛屿旅途触发门槛降低 #%",
    "島の旅の発動しきい値を $1% 低下",
    "Lowers the Island Journey trigger threshold by $1%.",
  ],
  [
    "感恩村民：每次触发岛屿奇遇额外赠送 # 金币",
    "感謝する村人：島の奇遇を発動するたび追加 $1 コイン",
    "Grateful villagers grant $1 extra Coins each time an Island encounter triggers.",
  ],
  [
    "每 # 分钟按住充念吹大红白气球赢取金币，金币奖励按 ×# 倍率结算",
    "$1分ごとに長押しで念を溜め、赤白の風船を膨らませてコインを獲得。報酬倍率 ×$2",
    "Every $1 minutes, hold to charge Nen and inflate the red-and-white balloon. The Coin reward pays at ×$2.",
  ],
  [
    "对决开局按场上其他生物卡牌数量震落金币，每张生物震落 # 金币（≥# 张额外翻开敌方未翻开的卡牌）",
    "対決開始時、場の他の生物カード数に応じてコインを落とす。生物ごとに $1 コイン（$2 枚以上なら敵の伏せカードも公開）",
    "At Duel start, knock down Coins based on other creatures in play: $1 Coins per creature (with ≥$2, also reveal enemy face-down cards).",
  ],
  [
    "鱼塘繁殖提速 #%，右侧生物有 #% 基础机会双倍收获",
    "魚塘の繁殖速度 +$1%、右側の全生物は基本 $2% の確率で収穫が倍になる",
    "Pond breeding is $1% faster. Right-side creatures have a base $2% chance to double their harvest.",
  ],
  [
    "产金 -#%，异画判定机会 ×#。黑暗翡翠可消除减产",
    "コイン収入 -$1%、フルアート判定 ×$2。闇のヒスイで減産を解除可能",
    "Coin income -$1%; Full Art chance ×$2. Night Jade can remove the penalty.",
  ],
  [
    "消耗品（共 # 支箭）：对决中射出离开之箭，#% 带战利品安全脱身",
    "消耗品（$1 本）：対決中に「離脱」の矢を放ち、$2% の確率で戦利品を保って安全離脱",
    "Consumable ($1 arrows). Fire a \"Leave\" arrow in a Duel for a $2% safe escape with all loot.",
  ],
  [
    "消耗品（共 # 支箭）：对决中安全脱身保住全部战利品，并额外获得 # 金币",
    "消耗品（$1 本）：対決で安全離脱して戦利品をすべて守り、追加 $2 コインを得る",
    "Consumable ($1 arrows). Escape safely from a Duel with all loot and gain $2 extra Coins.",
  ],
  [
    "消耗品（共 # 张）：立刻完成 # 张定时卡牌，或推进长耗时卡牌 +#%。奇蛋实际快进 #/# 格",
    "消耗品（$1 枚）：定時カード $2 枚を即時完了、または長時間カードを +$3% 進める。奇卵は実際に $4/$5 マス早送り",
    "Consumable ($1 cards). Instantly complete $2 timed cards, or advance long-duration cards by +$3%. Master Eggs actually jump $4/$5 cells.",
  ],
];
