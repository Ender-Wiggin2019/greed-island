/* Trilingual dictionary (zh -> ja / en) for Slice 2 adventure, spell, duel,
 * event, consumable, and hidden GM engines.
 *
 * Covers exact player-visible strings across:
 *   - src/spell-engine.js
 *   - src/adventure-actions.js
 *   - src/domain/event-engine.ts
 *   - src/domain/duel-engine.ts
 *   - src/domain/consumables.ts
 *   - src/domain/gm-eggs.ts
 *   - src/utils/riskyDice3D.js (face labels shared with RiskDiceStage)
 *
 * NOTE: "复制" is intentionally NOT overridden here because dict-core.js maps
 * it to UI Copy (コピー / Copy). Spell 1011 ("复制") resolves via card-locales.json
 * (複製（クローン） / Clone) through translateCardName / translateCardNameById.
 */

import { registerDict } from "./index.js";

registerDict({
  /* ====================================================================== */
  /* 1. Sub-affix Names & Generic Engine Errors (spell-engine.js)           */
  /* ====================================================================== */
  "扩容": { ja: "拡張", en: "Expand" },
  "增幅": { ja: "増幅", en: "Amplify" },
  "迅捷": { ja: "迅速", en: "Haste" },
  "丰饶": { ja: "豊穣", en: "Abundance" },
  "悟性": { ja: "悟性", en: "Insight" },
  "旅运": { ja: "旅運", en: "Wanderlust" },
  "吉兆": { ja: "吉兆", en: "Fortune" },
  "缺少存档状态": { ja: "セーブデータが見つかりません", en: "Missing save state" },

  /* ====================================================================== */
  /* 2. Spell Names, Effect Lines & Battle Descriptions (40 Spells)         */
  /* ====================================================================== */
  // Tool spells (10)
  "看破": { ja: "看破（ペネトレイト）", en: "Dispel" },
  "为一张卡觉醒或重洗 1 条新副词条": {
    ja: "カード1枚のサブ特性を1つ覚醒または再抽選する",
    en: "Awaken or reroll 1 new sub-affix on a card",
  },
  "再生": { ja: "再生（リサイクル）", en: "Recycle" },
  "将多余重复卡换金币，或补满 1 张 C 级以下消耗卡": {
    ja: "余剰の重複カードをコインに換金、またはランクC以下の消耗カードを全回復",
    en: "Convert excess duplicate cards into Coins, or fully refill 1 Rank C or lower consumable card",
  },
  "宝签": { ja: "宝籤（ロトリー）", en: "Lottery" },
  "随机变出一张常规卡": {
    ja: "通常カードをランダムに1枚出現させる",
    en: "Transform into a random regular card",
  },
  "拟态": { ja: "擬態（トランスフォーム）", en: "Mimic" },
  "复制一张已有的常规非 SS 卡（推进 +1 张突破）": {
    ja: "所持しているSS以外の通常カードを1枚複製する（限界突破 +1）",
    en: "Duplicate an owned non-SS regular card (+1 breakthrough copy)",
  },
  "赝品": { ja: "贋作（フェイク）", en: "Fake" },
  "换指定包券与 25 金币；随身携带替挡一次偷窃": {
    ja: "指定ポケットパック券と 25 コインに交換。所持中は盗難を1回身代わりで防ぐ",
    en: "Exchange for a Specified Pack Voucher and 25 Coins; while held, acts as a decoy against 1 steal",
  },
  "净化": { ja: "浄化（ピュリファイ）", en: "Purify" },
  "净化岛上异常、修复故障或化解负面获 25 金币": {
    ja: "島の異常を浄化・故障を修復、または不調を祓って 25 コインを獲得",
    en: "Cleanse island anomalies, repair broken machines, or clear ill effects for 25 Coins",
  },
  "路标": { ja: "道標（ガイドポスト）", en: "Guidepost" },
  "接下来 3 包，指定那张卡更容易出现": {
    ja: "次の 3 パックで、指定したカードが出やすくなる",
    en: "Boosts the pull rate of 1 chosen card for the next 3 packs",
  },
  "解析": { ja: "解析（アナリシス）", en: "Analysis" },
  "得到一条保留卡事件线索，下一包多开 1 张": {
    ja: "イベント限定カードの手がかりを1つ得て、次のパックの開封枚数 +1",
    en: "Reveal 1 event-exclusive card clue and draw +1 extra card in your next pack",
  },
  "名单": { ja: "名簿（リスト）", en: "List" },
  "下一包未收录卡出现率翻倍，并得到一条线索": {
    ja: "次のパックで未収録カードの出現率が2倍になり、手がかりも1つ獲得",
    en: "Doubles uncollected card odds in your next pack and reveals 1 clue",
  },
  "通讯": { ja: "交信（コンタクト）", en: "Contact" },
  "获赠一张未收录的 B/A 级指定卡": {
    ja: "未収録のランクB/A指定ポケットカードを1枚譲り受ける",
    en: "Receive 1 uncollected Rank B or A Specified Slot card",
  },

  // Start / Dual-use movement spells (6)
  "磁力": { ja: "磁力（マグネティックフォース）", en: "Magnetic Force" },
  "飞往猎人身边开战；对决中可控住对手 2 回合并震落 1 卡": {
    ja: "ハンターの元へ飛びデュエル開始。対決中は相手を 2 ターン足止めし 1 枚弾き落とす",
    en: "Fly to a Hunter to duel; in duels, pin the foe for 2 turns and yank 1 pouch card",
  },
  "磁力 ON！控住对手 2 回合禁逃，并震落 1 张口袋卡": {
    ja: "磁力（マグネティックフォース）オン！相手を 2 ターン逃走不可にし、ポケットカードを 1 枚引き寄せる",
    en: "Magnetic Force ON! Pin the foe from fleeing for 2 turns and yank 1 pouch card",
  },
  "冲突": { ja: "衝突（コリジョン）", en: "Collision" },
  "找上一名更强、口袋更鼓的对手": {
    ja: "より手強く、ポケットの潤った対戦相手を探し出す",
    en: "Seek out a stronger opponent with a richer pouch",
  },
  "追踪": { ja: "追跡（トレース）", en: "Trace" },
  "再次找到上一次交手的对手，开局明牌": {
    ja: "直前に戦った相手を再び見つけ出し、初手の行動を見抜く",
    en: "Track down your previous opponent and read their opening move",
  },
  "同行": { ja: "同行（アカンパニー）", en: "Accompany" },
  "前往新地点遇事件；对决中 100% 带走战利品脱身": {
    ja: "新たな場所へ飛びイベントに遭遇。対決中は戦利品を 100% 持ち帰って離脱",
    en: "Travel to a new event; in duels, escape 100% safely with all loot",
  },
  "同行 ON！100% 带走全部战利品瞬移脱身，旅途 +50": {
    ja: "同行（アカンパニー）オン！全戦利品を持って 100% 瞬時離脱、島巡り進行 +50",
    en: "Accompany ON! Warp out 100% safely with all loot, Journey progress +50",
  },
  "漂流": { ja: "漂流（ドリフト）", en: "Drift" },
  "漂往新地点寻限定卡；对决中 100% 脱身获福缘": {
    ja: "未踏の地へ漂流し限定カードを探す。対決中は 100% 離脱し福運を得る",
    en: "Drift to a new location hunting exclusive cards; in duels, escape 100% with bonus fortune",
  },
  "漂流 ON！100% 带走全部战利品脱身，落地获随机福缘": {
    ja: "漂流（ドリフト）オン！全戦利品を持って 100% 離脱し、着地先で思わぬ福運を得る",
    en: "Drift ON! Escape 100% safely with all loot and land on a lucky windfall",
  },
  "再来": { ja: "再来（リターン）", en: "Return" },
  "飞回曾到过的地方；对决中 100% 带卡传回商店": {
    ja: "訪れたことのある場所へ戻る。対決中は戦利品を 100% 持って街へ帰還",
    en: "Return to a visited location; in duels, warp back to the shop 100% with all loot",
  },
  "再来 ON！100% 带走全部战利品传回玛莎多拉": {
    ja: "再来（リターン）オン！全戦利品を持って 100% マサドラへ帰還する",
    en: "Return ON! Warp back to Masadora 100% safely with all loot",
  },

  // Battle · Peek spells (5)
  "偷窥": { ja: "盗視（スティール）", en: "Peek" },
  "看穿对手钱袋并翻开 2 张口袋卡（可点击放大）": {
    ja: "相手の財布を見抜き、ポケットカードを 2 枚公開する（タップで拡大）",
    en: "Reveal the foe's coin pouch and flip 2 pouch cards (tap to zoom)",
  },
  "透视": { ja: "透視（フルラスコピー）", en: "Fluoroscopy" },
  "翻开对手整页口袋卡（全部可点击放大）": {
    ja: "相手のポケットカードをすべて公開する（全カード拡大可能）",
    en: "Flip every card in the foe's pouch (all zoomable)",
  },
  "念视": { ja: "念視（サイトビジョン）", en: "Clairvoyance" },
  "翻开全部卡页与钱袋，本场全程预知对手意图": {
    ja: "全カードと財布を公開し、このデュエル中は相手の意図を常に見抜く",
    en: "Reveal all pouch cards and Coins, and read the foe's intent all duel",
  },
  "紧贴": { ja: "密着（アドヒージョン）", en: "Cling" },
  "看穿整页与意图，之后偷窃可精准指定或直取最稀有卡": {
    ja: "全カードと意図を見抜き、以後の奪取で狙い撃ちまたは最高レア優先",
    en: "Reveal all cards and intent; future steals target chosen or rarest cards",
  },
  "神眼": { ja: "神眼（ゴッドアイ）", en: "Eye of God" },
  "翻开一切并震晕 1 回合，下次偷窃必取最稀有且不加警戒": {
    ja: "すべてを暴き 1 ターン気絶させ、次の奪取は最高レア確定かつ警戒 +0",
    en: "Reveal all and stun 1 turn; next steal takes the rarest card with +0 Alert",
  },

  // Battle · Steal / Disrupt spells (9)
  "扒手": { ja: "掏摸（ピックポケット）", en: "Pickpocket" },
  "随机偷走对手 1 张口袋卡": {
    ja: "相手のポケットからランダムにカードを 1 枚盗む",
    en: "Steal 1 random card from the foe's pouch",
  },
  "窃盗": { ja: "窃盗（シーフ）", en: "Thief" },
  "精准偷取 1 张已翻开卡（暗牌优先偷指定卡）": {
    ja: "公開済みのカードを 1 枚狙って盗む（伏せ札は指定カード優先）",
    en: "Precisely steal 1 revealed card (prioritizes Specified cards if hidden)",
  },
  "强夺": { ja: "強奪（ロブ）", en: "Mug" },
  "无视防壁硬抢最稀有卡（已翻开时可指定目标）": {
    ja: "防壁を無視して最高レアカードを奪う（公開済みなら対象指定可）",
    en: "Pierce walls to seize the rarest card (or pick any revealed target)",
  },
  // 1011 复制 name kept in dict-core.js / card-locales.json; effect line registered here:
  "复制 1 张口袋卡收入战利品，不增加对手警戒": {
    ja: "ポケットカードを 1 枚複製して戦利品へ。相手の警戒は上がらない",
    en: "Clone 1 pouch card into your loot without raising the foe's Alert",
  },
  "交换": { ja: "交換（トレード）", en: "Trade" },
  "用最差战利品或诱饵换走对手最稀有/指定的 1 张卡": {
    ja: "一番安い戦利品や囮と引き換えに、相手の最高レア／指定カードを 1 枚交換する",
    en: "Swap your weakest loot or a decoy for the foe's rarest or targeted card",
  },
  "征收": { ja: "徴収（レヴィ）", en: "Levy" },
  "抄走对手一半钱袋并偷取 1 张口袋卡": {
    ja: "相手の財布の半分を徴収し、さらにポケットカードを 1 枚盗む",
    en: "Seize half the foe's coin pouch and steal 1 pouch card",
  },
  "投石": { ja: "投石（ストーンスロー）", en: "Rock Toss" },
  "击碎防壁并砸落 15 金币；无壁时震翻 1 张暗牌": {
    ja: "防壁を砕き 15 コインを落とす。防壁がなければ伏せカードを 1 枚めくる",
    en: "Shatter walls and knock loose 15 Coins; flips 1 hidden card if unguarded",
  },
  "凶弹": { ja: "凶弾（ショット）", en: "Bullet" },
  "击穿防壁、震晕 1 回合并砸落 20 金币": {
    ja: "防壁を貫き、相手を 1 ターン気絶させて 20 コインを弾き落とす",
    en: "Pierce walls, stun the foe for 1 turn, and knock loose 20 Coins",
  },
  "堕落": { ja: "堕落（コラプション）", en: "Corruption" },
  "令对手震晕 1 回合，警戒直降 2 格": {
    ja: "相手を 1 ターン気絶させ、警戒を 2 段階下げる",
    en: "Stun the foe for 1 turn and drop their Alert by 2",
  },

  // Battle · Guard spells (6)
  "防壁": { ja: "防壁（ディフェンシブウォール）", en: "Defensive Wall" },
  "挡下对手下一次反抢或攻击": {
    ja: "相手の次の反撃や奪い返しを 1 回防ぐ",
    en: "Block the foe's next attack or counter-steal",
  },
  "城门": { ja: "城門（キャッスルゲート）", en: "Drawbridge" },
  "挡下对手接下来 2 次反抢或攻击": {
    ja: "相手の反撃や奪い返しを 2 回防ぐ",
    en: "Block the foe's next 2 attacks or counter-steals",
  },
  "反射": { ja: "反射（リフレクション）", en: "Reflect" },
  "反弹下次攻击夺最稀有卡；破绽/蓄力时一击反杀": {
    ja: "次の攻撃を跳ね返し最高レアを奪う。隙・溜め状態なら一撃逆転勝利",
    en: "Reflect the next attack to steal the rarest card; instant counter-KO if Exposed or Charged",
  },
  "暗幕": { ja: "暗幕（ブラックアウトカーテン）", en: "Blackout Curtain" },
  "2 回合内窥探失效、反抢半数落空、徒步逃跑 +25%": {
    ja: "2 ターンの間、偵察無効・奪い返し半減・徒歩逃走率 +25%",
    en: "For 2 turns: block peeks, halve counter-steals, and gain +25% flee chance",
  },
  "圣水": { ja: "聖水（ホーリーウォーター）", en: "Holy Water" },
  "本场常驻护罩，自动挡下 3 次攻击": {
    ja: "このデュエル中ずっと有効な護り。攻撃を自動で 3 回防ぐ",
    en: "Persistent barrier that automatically blocks 3 attacks this duel",
  },
  "坚牢": { ja: "堅牢（プリズン）", en: "Fortress" },
  "本场锁死战利品袋不被抢毁，且免疫左迁驱逐": {
    ja: "このデュエル中、戦利品を強奪・破壊から守り、左遷による追放も無効化",
    en: "Lock your loot pouch against theft or destruction and negate Relegate all duel",
  },

  // Battle · Escape / Banish spells (4)
  "妥协": { ja: "妥協（コンプロマイズ）", en: "Compromise" },
  "握手言和：100% 带走全部战利品与对手一半钱袋": {
    ja: "握手で和解：全戦利品と相手の財布の半分を 100% 持ち帰る",
    en: "Shake hands on a truce: leave 100% safely with all loot and half the foe's Coins",
  },
  "离开": { ja: "離脱", en: "Leave" },
  "把对手逐出岛屿，立即洗劫完胜并全收钱袋": {
    ja: "相手を島外へ追い出し、即座に完勝して財布をすべて頂戴する",
    en: "Banish the foe from the island for an instant win taking their entire pouch",
  },
  "左迁": { ja: "左遷（レルゲイト）", en: "Relegate" },
  "把对手送到岛上某处，100% 带着全部战利品脱身": {
    ja: "相手を島のどこかへ飛ばし、全戦利品を持って 100% 離脱する",
    en: "Send the foe somewhere else on the island and escape 100% with all loot",
  },
  "初心": { ja: "初心（デパーチャー）", en: "Origin" },
  "把对手送回起点，他慌乱中额外掉下 1 张卡归你": {
    ja: "相手をスタート地点へ戻し、慌てて落としたカードを 1 枚手に入れる",
    en: "Send the foe back to the start; they drop 1 extra card in the panic",
  },

  /* ====================================================================== */
  /* 3. Spell Cast Static Results & Validation Messages                     */
  /* ====================================================================== */
  "「净化」洗去了念弹，生命之音解除。": {
    ja: "「浄化（ピュリファイ）」が念爆弾を洗い流し、命の音が解除された。",
    en: "\"Purify\" washed away the Nen bomb—Countdown has been defused.",
  },
  "这张卡不能作为目标": { ja: "このカードは対象にできません", en: "This card cannot be targeted" },
  "事件限定卡不能作为目标": { ja: "イベント限定カードは対象にできません", en: "Event-exclusive cards cannot be targeted" },
  "你还没有这张卡": { ja: "このカードをまだ所持していません", en: "You do not own this card yet" },
  "没有这张咒语": { ja: "その呪文カードは存在しません", en: "Unknown spell card" },
  "先了结眼前的对决或事件": { ja: "まずは進行中のデュエルかイベントを終わらせてください", en: "Finish your current duel or event first" },
  "E 级及以下卡牌不带词条，无法使用「看破」": {
    ja: "ランクE以下のカードには特性が付かないため、「看破（ペネトレイト）」は使えません",
    en: "Rank E and lower cards have no affixes and cannot be targeted by \"Dispel\"",
  },
  "这张卡没有多余的重复副本（或未损耗的 C 级以下消耗品）": {
    ja: "余剰の重複カード（または消耗済みのランクC以下消耗品）がありません",
    en: "No excess duplicate copies (or spent Rank C or lower consumable) to recycle",
  },
  "宝签化作了 20 金币。": { ja: "宝籤（ロトリー）は 20 コインに変わった。", en: "Lottery turned into 20 Coins." },
  "「拟态」不能复制 SS 级卡牌": {
    ja: "「擬態（トランスフォーム）」はランクSSのカードを複製できません",
    en: "\"Mimic\" cannot duplicate Rank SS cards",
  },
  "赝品换来指定包券 1 张与 25 金币。": {
    ja: "贋作（フェイク）が指定ポケットパック券 1 枚と 25 コインに換わった。",
    en: "Fake traded for 1 Specified Pack Voucher and 25 Coins.",
  },
  "「净化」驱散了怪疾！「163 生病的村民」痊愈蜕变为「263 健康的村民」，村民感恩送上 25 金币！": {
    ja: "「浄化（ピュリファイ）」が奇病を祓った！「163 病気の村人」は全快して「263 元気な村人」に変わり、お礼に 25 コインを贈ってくれた！",
    en: "\"Purify\" banished the illness! \"163 Sick Villagers\" recovered into \"263 Healthy Villagers\" and gifted you 25 Coins in gratitude!",
  },
  "「净化」修好了故障的疯狂博士整形机器！": {
    ja: "「浄化（ピュリファイ）」が故障した「マッド博士の整形マシーン」を修復した！",
    en: "\"Purify\" repaired the broken Mad Scientist's Plastic Surgery machine!",
  },
  "清澄念光净化周身负面状态，获赠 25 金币。": {
    ja: "清らかな念の光が身の回りの不調を浄化し、25 コインを得た。",
    en: "A pure Nen glow cleansed lingering ill effects, granting 25 Coins.",
  },
  "这张卡不在常规卡池里": { ja: "このカードは通常プールに含まれていません", en: "This card is not in the regular pool" },
  "咒语「解析」": { ja: "呪文「解析（アナリシス）」", en: "Spell \"Analysis\"" },
  "保留卡的传闻都已查明。": { ja: "イベント限定カードの噂はすべて突き止めた。", en: "All event-exclusive card rumors have already been uncovered." },
  "下一包多开 1 张。": { ja: "次のパックの開封枚数が +1 枚増える。", en: "Your next pack draws +1 extra card." },
  "下一包未收录卡出现率翻倍。": { ja: "次のパックで未収録カードの出現率が2倍になる。", en: "Uncollected card odds are doubled in your next pack." },
  "通讯那头的猎人寄来了 30 金币。": { ja: "交信先のハンターが 30 コインを送ってくれた。", en: "The Hunter on the other end sent 30 Coins." },
  "还没有到过任何地方": { ja: "まだ訪れた場所がありません", en: "You haven't visited any locations yet" },

  /* ====================================================================== */
  /* 4. Duel NPCs (11) & Enemy Intent Labels                                */
  /* ====================================================================== */
  "河滩扒手": { ja: "川辺のスリ", en: "Riverbank Pickpocket" },
  "专挑新手的扒手": { ja: "初心者ばかり狙うスリ", en: "Pickpocket preying on rookies" },
  "哟，新来的？口袋挺鼓啊。": { ja: "よぉ新人、ポケットが膨らんでるじゃねぇか。", en: "Hey rookie—pockets looking awfully full." },

  "落单的新手玩家": { ja: "はぐれ初心者プレイヤー", en: "Stray Rookie Player" },
  "刚登岛的新手": { ja: "入島したばかりの初心者", en: "Freshly arrived newcomer" },
  "别、别过来！我也是有咒语的！": { ja: "く、来るな！俺だって呪文カードくらい持ってるんだぞ！", en: "S-stay back! I've got Spell Cards too!" },

  "夜市赝品师": { ja: "夜市の贋作師", en: "Night-Market Forger" },
  "以假乱真的摊主": { ja: "本物そっくりの偽物を売る店主", en: "Stallkeeper of flawless fakes" },
  "看看我的货？真的假的，你分得清吗。": { ja: "俺の品を見てくかい？本物か偽物か、見分けられるかな。", en: "Care to inspect my wares? Tell me if you can spot the fakes." },

  "磁力赏金猎人": { ja: "マグネット賞金稼ぎ", en: "Magnetic Bounty Hunter" },
  "受雇抢卡的猎人": { ja: "カード強奪を請け負うハンター", en: "Hired card-hunting mercenary" },
  "有人出钱买你的卡，抱歉了。": { ja: "お前のカードに懸賞金が出てね。悪く思うなよ。", en: "Someone paid good money for your cards. Nothing personal." },

  "巴拉": { ja: "バラ", en: "Bara" },
  "炸弹魔的同伙": { ja: "爆弾魔の仲間", en: "Bomber's Accomplice" },
  "根斯说了，见到落单的就动手。": { ja: "ゲンスルーの指示だ。単独の奴は見つけ次第やる。", en: "Genthru's orders—spot a solo player, take 'em out." },

  "萨布": { ja: "サブ", en: "Sub" },
  "别紧张，只是想跟你交换点情报。": { ja: "そう身構えるな。ちょっとした情報交換をしたいだけさ。", en: "Relax—I just want to trade a little information." },

  "猎卡团首领": { ja: "カード狩り団のリーダー", en: "Card-Hunter Gang Boss" },
  "盘踞城外的玩家团": { ja: "街外れを仕切るプレイヤー集団", en: "Head of an outlaw player syndicate" },
  "这片地盘上的卡，都得先过我的手。": { ja: "この縄張りのカードは、まず俺の目を通してもらうぜ。", en: "Every card in this territory goes through me first." },

  "绝兹绝拉": { ja: "ツェズゲラ", en: "Tsezguerra" },
  "受雇入岛的职业猎人": { ja: "雇われて入島したプロハンター", en: "Hired Pro Hunter" },
  "交易谈不拢，那就按岛上的规矩来。": { ja: "交渉決裂なら、この島のルールで決着をつけるまでだ。", en: "If we can't strike a deal, we settle this by island rules." },

  "根斯": { ja: "ゲンスルー", en: "Genthru" },
  "炸弹魔": { ja: "爆弾魔", en: "Bomber" },
  "来，握个手吧。": { ja: "さあ、握手しようか。", en: "Come on—let's shake hands." },
  "伸出手要和你握手，掌心的念正在凝聚": {
    ja: "握手を求めて手を差し出し、掌に念を練り上げている",
    en: "Reaching out for a handshake as Nen condenses in his palm",
  },

  "河滩上的傲慢集卡客": { ja: "川辺の傲慢なコレクター", en: "Arrogant Riverbank Collector" },
  "带着稀有奇兽卡炫耀的同行": { ja: "レア奇獣カードを自慢する同業者", en: "Show-off Hunter flashing a rare creature card" },
  "河滩上的傲慢集卡客晃了晃卡册：「刚入手的 A 级奇兽伙伴，你连念视都没有吧？」": {
    ja: "川辺の傲慢なコレクターがバインダーを揺らした。「手に入れたばかりのA級奇獣だ。お前、念視すら持ってないんだろう？」",
    en: "The Arrogant Riverbank Collector flashes his binder: \"Fresh Rank A creature partner—bet you don't even have Clairvoyance.\"",
  },

  "荒野巡游的集卡猎人": { ja: "荒野を巡るカードハンター", en: "Wandering Card Hunter" },
  "正在清点口袋的对手": { ja: "ポケットを整理中の対戦相手", en: "Rival Hunter sorting through a pouch" },
  "荒野巡游的集卡猎人迎面走来，主动亮出了对决架势！": {
    ja: "荒野を巡るカードハンターが正面から近づき、デュエルの構えを取った！",
    en: "A Wandering Card Hunter steps into your path and squares up for a duel!",
  },

  // Enemy intent labels
  "准备施放「窃盗」": { ja: "「窃盗（シーフ）」を構えている", en: "Preparing to cast \"Thief\"" },
  "准备施放「强夺」": { ja: "「強奪（ロブ）」を構えている", en: "Preparing to cast \"Mug\"" },
  "准备施放「凶弹」": { ja: "「凶弾（ショット）」を構えている", en: "Preparing to cast \"Bullet\"" },
  "要竖起「防壁」": { ja: "「防壁（ディフェンシブウォール）」を張る構え", en: "About to raise \"Defensive Wall\"" },
  "施放「透视」盯上你的战利品": { ja: "「透視（フルラスコピー）」で戦利品を狙っている", en: "Casting \"Fluoroscopy\" to eye your loot" },
  "掌心的念正在凝聚": { ja: "掌に念を練り上げている", en: "Condensing Nen in their palm" },
  "准备施放「左迁」": { ja: "「左遷（レルゲイト）」を構えている", en: "Preparing to cast \"Relegate\"" },
  "四处张望，想要开溜": { ja: "辺りを窺い、逃げ出そうとしている", en: "Glancing around, looking to bolt" },
  "按兵不动": { ja: "様子を窺っている", en: "Holding position" },
  "蓄满了念，准备连毁两件战利品": { ja: "念を溜め切り、戦利品を2つ連続で破壊する構え", en: "Fully charged—about to destroy 2 loot items in a row" },
  "蓄满了念，准备连抢两次": { ja: "念を溜め切り、2回連続で奪い返す構え", en: "Fully charged—about to snatch twice in a row" },
  "被震住了，下回合无法行动": { ja: "気絶中・次のターン行動不能", en: "Stunned—cannot act next turn" },

  /* ====================================================================== */
  /* 5. Duel Log Exact Lines, Armory Triggers & Battle Errors               */
  /* ====================================================================== */
  "你循着「追踪」的指引找到了他，看穿了他的第一步。": {
    ja: "「追跡（トレース）」の導きで相手を捕捉し、初手の動きを見抜いた。",
    en: "Guided by \"Trace,\" you tracked them down and read their opening move.",
  },
  "不死的大金槌当头一震，对手开局陷入眩晕。": {
    ja: "不死の大金槌が頭上を揺さぶり、相手は開幕から気絶した。",
    en: "Eternal Hammer strikes overhead—the foe starts the duel stunned!",
  },
  "秘密斗篷展开暗幕，撤退通道已打开。": {
    ja: "秘密のマントが暗幕を展開し、撤退ルートを確保した。",
    en: "Secret Cape unfurls a Blackout Curtain, opening your escape route.",
  },
  "信念之盾在身前张开坚牢，战利品已受守护。": {
    ja: "信念の楯が眼前に堅牢を張り、戦利品を守護した。",
    en: "Shield of Faith projects a Fortress before you—your loot is protected.",
  },
  "肌肉增强爆发：顺手多抢 1 张卡！": {
    ja: "筋肉増強が炸裂：ついでにカードを +1 枚追加強奪！",
    en: "Steroid Surge: snatched +1 extra card!",
  },
  "神眼暗影掩护：这次顺手未惊动对手（警戒 +0）。": {
    ja: "神眼の影に紛れた手さばき：相手に気づかれなかった（警戒 +0）。",
    en: "Eye of God shadow cover: the steal went unnoticed (Alert +0).",
  },
  "荣耀白枪静音首击：未惊动对手（警戒 +0）。": {
    ja: "栄光の白槍・無音の先制：相手に気づかれなかった（警戒 +0）。",
    en: "White Spear of Glory silent first strike: went unnoticed (Alert +0).",
  },
  "复仇商店的怨气爆发，这次偷窃翻倍。": {
    ja: "仕返し商店の怨念が噴き出し、今回の奪取量が2倍になった。",
    en: "Revenge Shop's grudge erupts—this steal hits double!",
  },
  "破壁一击：对手的防壁碎了。": {
    ja: "防壁破りの一撃：相手の防壁が砕け散った。",
    en: "Wall-breaker strike: the foe's Defensive Wall shattered.",
  },
  "你无视了对手的防壁。": { ja: "相手の防壁をすり抜けた。", en: "You bypassed the foe's Defensive Wall." },
  "偷窥得手：看清了他的钱袋和 2 张卡页藏牌，点击卡牌可放大端详。": {
    ja: "盗視成功：相手の財布とポケットカード 2 枚を見抜いた。カードをタップして拡大確認できる。",
    en: "Peek succeeded! Revealed their Coins and 2 pouch cards—tap any card to zoom.",
  },
  "透视之下，他的整页口袋卡一览无余。": {
    ja: "透視の下で、相手のポケットカードがすべて丸見えになった。",
    en: "Under Fluoroscopy, every card in their pouch lies bare.",
  },
  "念视看穿了他的整页藏牌与下一步意图！": {
    ja: "念視が全ポケットカードと次の一手まで見抜いた！",
    en: "Clairvoyance exposed their entire pouch and next intent!",
  },
  "紧贴锁定了他的卡页，之后偷窃直取最稀有卡，也可点卡指定目标。": {
    ja: "密着でポケットをロックオン。以後の奪取は最高レアを直撃し、カードの直接指定も可能。",
    en: "Cling locked onto their pouch—future steals grab the rarest card or any card you tap.",
  },
  "神眼洞悉全局，他当场失神，你下次偷牌将零警戒得手！": {
    ja: "神眼がすべてを見通し、相手はその場で硬直。次の奪取は警戒 +0 で決まる！",
    en: "Eye of God sees all—the foe freezes in shock, and your next steal raises zero Alert!",
  },
  "他的口袋空空，扒手扑了个空。": { ja: "相手のポケットは空で、掏摸は空振りに終わった。", en: "Their pouch is empty—Pickpocket came up empty-handed." },
  "他的口袋空空，窃盗扑了个空。": { ja: "相手のポケットは空で、窃盗は空振りに終わった。", en: "Their pouch is empty—Thief came up empty-handed." },
  "S 级强夺硬生生撕碎了对手的防壁！": {
    ja: "ランクSの「強奪（ロブ）」が相手の防壁を力ずくで引き裂いた！",
    en: "Rank S \"Mug\" ripped straight through the foe's Defensive Wall!",
  },
  "强夺震得他连退几步，可口袋里已经没东西了。": {
    ja: "強奪の衝撃で相手は後ずさったが、ポケットにはもう何も残っていなかった。",
    en: "Mug staggered them backward, but their pouch was already empty.",
  },
  "他手上没有可复制的卡。": { ja: "複製できるカードが相手の手元にない。", en: "They have no cards left to clone." },
  "没有可交换的卡。": { ja: "交換できるカードがない。", en: "No cards available to trade." },
  "投石砸碎了他的防壁！": { ja: "投石が相手の防壁を叩き割った！", en: "Rock Toss shattered their Defensive Wall!" },
  "投石震得他手一抖，翻开了 1 张暗牌！": {
    ja: "投石に驚いた手が震え、伏せカードが 1 枚めくれた！",
    en: "Rock Toss jolted their hand, flipping 1 face-down card!",
  },
  "投石正中，挑动了对手的神经。": { ja: "投石が命中し、相手の神経を逆なでした。", en: "Rock Toss hit home, rattling the opponent's nerves." },
  "凶弹击穿了他的防壁！": { ja: "凶弾が相手の防壁を撃ち抜いた！", en: "Bullet punched straight through their Defensive Wall!" },
  "堕落缠上了他：下拍动弹不得，警戒也直降 2 格。": {
    ja: "堕落がまとわりついた：次の手番は身動きできず、警戒も 2 段階低下。",
    en: "Corruption took hold: immobilized next turn and Alert dropped by 2.",
  },
  "磁力死死牵制住对手，2 回合内无法撤退！": {
    ja: "磁力が相手をがっちり拘束し、2 ターン撤退不能にした！",
    en: "Magnetic Force pinned the foe down—no escaping for 2 turns!",
  },
  "你递出「妥协」，他犹豫片刻，握住了你的手。": {
    ja: "「妥協（コンプロマイズ）」を差し出すと、相手は一瞬迷ってから手を握り返した。",
    en: "You offered \"Compromise.\" After a moment's hesitation, they shook your hand.",
  },
  "圣骑士的首饰让防壁化作反射。": {
    ja: "聖騎士の首飾りの力で、防壁が反射（リフレクション）に変化した。",
    en: "Paladin's Necklace transformed Defensive Wall into Reflect.",
  },
  "你竖起了防壁。": { ja: "防壁を張り巡らせた。", en: "You raised a Defensive Wall." },
  "圣骑士的首饰让城门化作两层反射。": {
    ja: "聖騎士の首飾りの力で、城門が二層の反射（リフレクション）に変化した。",
    en: "Paladin's Necklace transformed Drawbridge into 2 stacks of Reflect.",
  },
  "城门在你身前落下。": { ja: "重厚な城門が目の前に降りた。", en: "A Drawbridge dropped down in front of you." },
  "反射之光护在你身前，就等他撞上来。": {
    ja: "反射の光が身の前で煌めく。あとは相手が飛び込んでくるだけだ。",
    en: "Reflect shimmers before you, waiting for their strike.",
  },
  "暗幕笼罩了你（2 回合闪避与逃跑 +25%）。": {
    ja: "暗幕があなたを包んだ（2 ターン回避・逃走率 +25%）。",
    en: "Blackout Curtain cloaks you (+25% evade & flee for 2 turns).",
  },
  "圣水护住了你，本场还能挡 3 次。": {
    ja: "聖水の護りが展開された。この試合であと 3 回防げる。",
    en: "Holy Water shields you—3 blocks remaining this duel.",
  },
  "坚牢封住了你的战利品袋，无人可夺。": {
    ja: "堅牢が戦利品袋を封鎖し、誰にも奪わせない。",
    en: "Fortress sealed your loot pouch—nothing can be taken.",
  },
  "「同行」发动！你拎着全部战利品闪跃至下一据点（旅途事件进度 +50）！": {
    ja: "「同行（アカンパニー）」発動！全戦利品を抱えて次の拠点へ瞬時移動（島巡り進行 +50）！",
    en: "\"Accompany\" activated! You warped to the next waypoint with all your loot (Journey +50)!",
  },
  "「再来」发动！传送光幕瞬间带你带着全部战利品安全回城！": {
    ja: "「再来（リターン）」発動！転送の光幕が全戦利品ごとあなたを街へ安全に帰還させた！",
    en: "\"Return\" activated! A flash of light whisked you and all your loot safely back to town!",
  },
  "「漂流」发动！你带着战利品随机脱身，落地意外拾获 20 金币！": {
    ja: "「漂流（ドリフト）」発動！戦利品を抱えてランダム離脱し、着地先で思わぬ 20 コインを拾った！",
    en: "\"Drift\" activated! You escaped with your loot and stumbled upon 20 Coins on landing!",
  },
  "对手卡页已被洗劫一空，只能丢下钱袋认栽！": {
    ja: "相手のポケットは空っぽになった。財布を投げ出して降参するしかない！",
    en: "The foe's pouch has been picked clean—they drop their Coins and concede!",
  },
  "藏身处不动产护住了你的钱袋，对手一分钱也没摸到。": {
    ja: "隠れ家不動産が財布を守り切り、相手は1コインも触れられなかった。",
    en: "Hideout Realtor safeguarded your wallet—they couldn't touch a single Coin.",
  },
  "左迁被反射，对手自己被送走了。": {
    ja: "左遷が跳ね返り、相手自身がどこかへ飛ばされた。",
    en: "Relegate bounced back—the foe banished themselves!",
  },
  "凶弹被反射回去，正中他自己并震晕对手！": {
    ja: "凶弾が跳ね返り、相手自身に直撃して気絶させた！",
    en: "Bullet bounced straight back, hitting and stunning the foe!",
  },
  "暴怒反杀！完美反射直接击溃对手防线，卡页与钱袋全归你！": {
    ja: "怒涛のカウンター決着！完璧な反射で相手の守りを粉砕し、カードも財布も総取りだ！",
    en: "Counter-KO! A flawless Reflect shattered their guard—their pouch and Coins are all yours!",
  },
  "坚牢护住了你的站位，「左迁」失效了。": {
    ja: "堅牢が足場を守り、「左遷（レルゲイト）」を無効化した。",
    en: "Fortress held your ground—\"Relegate\" failed!",
  },
  "信念之盾让「左迁」失效了。": {
    ja: "信念の楯が「左遷（レルゲイト）」を弾き返した。",
    en: "Shield of Faith negated \"Relegate\"!",
  },
  "念甲防盾": { ja: "念甲シールド", en: "Nen Shield" },
  "坚牢护住了战利品，他什么也没拿到。": {
    ja: "堅牢が戦利品を守り切り、相手は何も奪えなかった。",
    en: "Fortress protected your loot—they got nothing.",
  },
  "暗幕之下，他扑了个空。": { ja: "暗幕に阻まれ、相手は空を切った。", en: "Under Blackout Curtain, their grab missed completely." },
  "黑暗翡翠把凶弹转嫁回他身上，对手当场震晕！": {
    ja: "闇のヒスイが凶弾の厄を相手へ転嫁し、その場で気絶させた！",
    en: "Night Jade redirected the Bullet back at them, stunning them on the spot!",
  },
  "凶弹落空了。": { ja: "凶弾は空を切った。", en: "Bullet missed." },
  "遥控鼠窜出搅局替你挡下一击，你趁乱拉开撤退空当（徒步逃跑 +40%）！": {
    ja: "リモコンラットが飛び出して一撃を妨害！混乱に乗じて退路を開いた（徒歩逃走 +40%）！",
    en: "Radio Rat darted out to intercept the blow, opening a getaway gap (+40% flee chance)!",
  },
  "钓鱼成功！对手兴冲冲偷走的竟然是一块「21449 石头」，气急败坏愣住 1 回合！": {
    ja: "引っかかった！相手が得意げに盗んだのは「21449 石」だった。怒りで 1 ターン固まった！",
    en: "Bait taken! They gleefully swiped \"21449 Rock\" and froze in fury for 1 turn!",
  },
  "随身「1020 赝品」暗中掉包，对手偷到一张假卡当场愣住！": {
    ja: "携帯していた「1020 贋作（フェイク）」とすり替わり、偽物を掴まされた相手はその場で呆然とした！",
    en: "Your \"1020 Fake\" swapped in—the foe grabbed a decoy and froze in shock!",
  },
  "影武者替你挨了这一下，什么也没丢。": {
    ja: "影武者が身代わりとなり、何も失わずに済んだ。",
    en: "Your Swap Ticket double took the hit—nothing was lost.",
  },
  "破绽天罚！对手被一杖反杀，丢下钱袋认栽！": {
    ja: "隙を突く天罰！一撃の反撃で相手を仕留め、財布ごと降参させた！",
    en: "Punishing Judgment! One counter-blow finished the exposed foe—they drop their Coins and yield!",
  },
  "见异思迁遥控器扰乱了对手心绪，第一拍胡乱出牌！": {
    ja: "移り気リモコンが相手の思考を乱し、初手で滅茶苦茶な行動を取らせた！",
    en: "Capricious Remote scrambled their focus—they fumbled their opening move!",
  },
  "暗幕挡住了他的「透视」。": { ja: "暗幕が相手の「透視（フルラスコピー）」を遮った。", en: "Blackout Curtain blocked their \"Fluoroscopy.\"" },
  "根斯掌心的念越聚越浓。": { ja: "ゲンスルーの掌に念がいっそう濃く集まっていく。", en: "Nen grows denser in Genthru's palm." },
  "「解放」！": { ja: "「解放（リリース）」！", en: "\"Release\"!" },
  "你带着战利品脱身了。": { ja: "戦利品を抱えて見事に離脱した。", en: "You slipped away with your loot." },
  "双方握手言和，各自离去。": { ja: "互いに握手で手打ちとし、それぞれ立ち去った。", en: "Both sides shook on a truce and parted ways." },
  "你被传到岛上某处，本场战利品没能带走。": {
    ja: "島のどこかへ飛ばされ、今回の戦利品は持ち帰れなかった。",
    en: "You were warped elsewhere on the island and couldn't keep this duel's loot.",
  },
  "眼下没有进行中的对决": { ja: "現在進行中のデュエルはありません", en: "No duel is currently in progress" },
  "通行回数券生效，这张咒语没有消耗。": {
    ja: "顔パス回数券が発動し、この呪文カードは消費されなかった。",
    en: "Book of V.I.P. Passes triggered—this spell was not consumed.",
  },
  "模型王加持：本回合还能再打 1 张咒语。": {
    ja: "プラキングの効果：このターン、もう 1 枚呪文を発動できる。",
    en: "Plastic King boost: you can cast 1 more spell this turn.",
  },
  "破壁奇袭！一记重拳砸碎了对手的「防壁」，对手当场失衡震晕！": {
    ja: "防壁破りの奇襲！渾身の一撃が相手の「防壁」を叩き割り、そのまま気絶させた！",
    en: "Wall-breaking strike! A heavy blow shattered their \"Defensive Wall\" and stunned them!",
  },
  "需将「挫折之弓」装备至本次对决出战页": {
    ja: "今回の対決出撃ページに「挫折の弓」を装備する必要があります",
    en: "Equip \"Quiver of Frustration\" in your active duel preset first",
  },
  "挫折之弓没有可用箭矢": { ja: "挫折の弓に使える矢が残っていません", en: "No arrows left in Quiver of Frustration" },
  "拉满挫折之弓射出最后一支「离开」之箭，带着战利品安全脱身！（箭筒已空，可在回收屋恢复）": {
    ja: "挫折の弓を満月に引き、最後の「離脱」の矢を放って戦利品ごと安全に離脱した！（矢筒は空になり、リサイクルルームで回復可）",
    en: "You loosed the final \"Leave\" arrow from Quiver of Frustration and escaped safely with your loot! (Quiver empty—restore it in Recycling Room)",
  },
  "你转身就跑，成功甩开了他。": { ja: "きびすを返して駆け出し、見事に振り切った。", en: "You bolted and shook them off cleanly." },
  "你想逃，却被他拦住了去路。": { ja: "逃げようとしたが、退路を塞がれた。", en: "You tried to flee, but they cut off your escape." },
  "这回合还没出手": { ja: "このターンはまだ行動していません", en: "You haven't acted yet this turn" },
  "你收手观望。": { ja: "手を引いて様子を見た。", en: "You held back and watched." },
  "只能施放咒语、奇袭或逃跑": { ja: "選択できるのは呪文・奇襲・逃走のみです", en: "You can only cast a spell, strike, or flee" },

  // duel-engine.ts exact strings
  "手头无可用对决咒语": { ja: "使えるデュエル呪文がありません", en: "No battle spells available" },
  "尚未开启首个咒语包": { ja: "最初のスペルパックをまだ開封していません", en: "First Spell Pack not opened yet" },
  "提示：先打「念视」看穿并点开放大对手卡页，再用「强夺」偷走未收录奇兽，最后用「同行」带走战利品安全脱身！": {
    ja: "ヒント：まず「念視（サイトビジョン）」で相手のポケットを見抜き拡大確認、次に「強奪（ロブ）」で未収録奇獣を奪い、最後に「同行（アカンパニー）」で戦利品ごと安全離脱しよう！",
    en: "Tip: Cast \"Clairvoyance\" to reveal and zoom the foe's pouch, use \"Mug\" to seize the uncollected creature, then escape safely with \"Accompany\"!",
  },
  "稳妥绕行": { ja: "安全に迂回する", en: "Detour Safely" },
  "免咒语安全分支 · 稳妥撤离并略有所得": {
    ja: "呪文不要の安全ルート · 無事に離脱して少し実入りを得る",
    en: "Spell-free safe route · Slip away safely with a small find",
  },

  /* ====================================================================== */
  /* 6. 27 Adventure Events (15 Reserved Canon Stories + 12 Daily/Ambush)   */
  /* ====================================================================== */
  // 1. Ruler's Quiz (000)
  "支配者问答大会": { ja: "支配者クイズ大会", en: "Ruler's Quiz Tournament" },
  "城堡广场上正在报名问答大会。冠军将得到一座城堡和一座万人城镇。": {
    ja: "城の広場でクイズ大会の受付が行われている。優勝者には城と一万人の街が贈られるという。",
    en: "Sign-ups are open in the castle square for the Quiz Tournament. The champion wins a castle and a town of ten thousand.",
  },
  "交 30 金币报名参赛": { ja: "30 コイン払って出場する", en: "Pay 30 Coins to enter" },
  "你领到了参赛号码牌。": { ja: "出場者ゼッケンを受け取った。", en: "You received your contestant number." },
  "在台下旁听": { ja: "客席から観戦する", en: "Watch from the crowd" },
  "你记下了几道题，心里有了底。": { ja: "いくつか出題傾向をメモし、手応えを掴んだ。", en: "You jotted down a few questions and got a feel for the quiz." },
  "第一题：哪张咒语能把「赝品」「复制」「拟态」变出的卡全部还原？": {
    ja: "第1問：「贋作」「複製」「擬態」で変化したカードをすべて元に戻せる呪文は？",
    en: "Question 1: Which spell reverts cards transformed by \"Fake,\" \"Clone,\" or \"Mimic\"?",
  },
  "答对了，台下一片掌声。": { ja: "正解！客席から拍手が沸き起こった。", en: "Correct! Applause erupts from the crowd." },
  "答错了。你领了 10 金币纪念奖下台。": { ja: "不正解。参加賞の 10 コインを受け取って降壇した。", en: "Wrong answer. You stepped down with a 10-Coin consolation prize." },
  "决赛题：「大天使的气息」能做到什么？": {
    ja: "決勝問題：「大天使の息吹」の効力は？",
    en: "Final Question: What can \"Angel's Breath\" do?",
  },
  "治愈一人的致命伤或不治之症": { ja: "1人の致命傷や不治の病を完全に治す", en: "Cure one person's fatal wound or incurable illness" },
  "全场起立。城堡钥匙与「支配者的祝福」交到了你手上。": {
    ja: "会場総立ち！城の鍵と「支配者の祝福」があなたの手に託された。",
    en: "Standing ovation! The castle keys and \"Ruler's Blessing\" are placed in your hands.",
  },
  "让死者复活": { ja: "死者を蘇らせる", en: "Bring the dead back to life" },
  "差了一步。你拿到亚军奖金 40 金币。": { ja: "あと一歩。準優勝賞金 40 コインを受け取った。", en: "So close! You walk away with the 40-Coin runner-up prize." },
  "施放「解析」查证后作答": { ja: "「解析（アナリシス）」で確認してから答える", en: "Cast \"Analysis\" to verify before answering" },
  "答案分毫不差。「支配者的祝福」归你了。": {
    ja: "一分の狂いもない解答だ。「支配者の祝福」はあなたのものとなった。",
    en: "Spot-on answer. \"Ruler's Blessing\" is yours.",
  },

  // 2. Razor's Dodgeball (002)
  "磊札躲避球": { ja: "レイザーのドッジボール", en: "Razor's Dodgeball Match" },
  "海盗们拦在海岸线前：想要这张卡，就在躲避球上赢过磊札。参赛要凑齐十五人。": {
    ja: "海賊たちが海岸線の前で立ち塞がる。カードが欲しければドッジボールでレイザーに勝て——参加には15人必要だ。",
    en: "Pirates block the shoreline: beat Razor at dodgeball to win the card. Fifteen players are required to enter.",
  },
  "花 30 金币雇齐队友": { ja: "30 コインで助っ人を雇い揃える", en: "Spend 30 Coins to hire a full squad" },
  "临时队友到齐了。": { ja: "即席チームのメンバーが揃った。", en: "Your makeshift teammates have arrived." },
  "只带同伴硬上": { ja: "仲間だけで強行出場する", en: "Enter with just your companions" },
  "人数勉强凑够，比赛开始。": { ja: "どうにか頭数を揃え、試合が始まった。", en: "Barely enough players to qualify—the match begins." },
  "放弃比赛": { ja: "試合を辞退する", en: "Forfeit the match" },
  "你转身离开了海岸。": { ja: "背を向けて海岸を後にした。", en: "You turned away and left the coast." },
  "磊札的念球呼啸而来，接球的手一阵发麻。": {
    ja: "レイザーの念球が唸りを上げて飛来し、受け止める手が痺れる。",
    en: "Razor's Nen-charged ball roars in—your palms go numb on impact.",
  },
  "正面接住念球": { ja: "正面から念球を受け止める", en: "Catch the Nen ball head-on" },
  "球被你死死抱在怀里。": { ja: "ボールを胸にがっちり抱え込んだ。", en: "You locked the ball tight against your chest." },
  "你被打出界外，海盗丢给你 15 金币。": {
    ja: "コート外へ吹き飛ばされた。海賊が 15 コインを放り投げてよこした。",
    en: "You were blasted out of bounds. The pirates tossed you 15 Coins.",
  },
  "满场游走拖住他": { ja: "コートを駆け回り粘り強くかわす", en: "Weave around the court to stall him" },
  "磊札投空了几球，轮到你们反攻。": { ja: "レイザーの数投をかわし切り、反撃の番が回ってきた。", en: "Razor missed several throws—now it's your turn to counter." },
  "你还是被打中了，海盗丢给你 10 金币。": {
    ja: "結局直撃を食らった。海賊が 10 コインを投げてよこした。",
    en: "He clipped you anyway. The pirates tossed you 10 Coins.",
  },
  "披上「替身之铠」接球": { ja: "「身代わりの鎧」を纏って受け止める", en: "Catch it wearing \"Sacrifice Armor\"" },
  "铠甲替你挡下了冲击。": { ja: "鎧が凄まじい衝撃を肩代わりしてくれた。", en: "The armor absorbed the crushing impact for you." },
  "最后一球。你和同伴叠起身形，准备合力反击。": {
    ja: "最後の一投。仲間と体勢を重ね、渾身の合体アタックを放つ時だ。",
    en: "Final ball. You and your companions brace together for a combined counter-throw.",
  },
  "三人合力击球": { ja: "3人で力を合わせて打ち返す", en: "Unleash a three-way combined spike" },
  "球砸穿了磊札的防守。海盗交出了「一坪的海岸线」。": {
    ja: "ボールがレイザーの守りを打ち破った！海賊たちは「一坪の海岸線」を差し出した。",
    en: "The ball blew past Razor's guard! The pirates hand over \"Plot of Beach.\"",
  },
  "球被磊札接住。海盗敬你是条汉子，送上 30 金币。": {
    ja: "ボールはレイザーに受け止められた。海賊はあなたの根性に免じて 30 コインを贈った。",
    en: "Razor caught the shot. Impressed by your grit, the pirates award you 30 Coins.",
  },
  "认输离场": { ja: "負けを認めて退場する", en: "Concede and step off the court" },
  "磊札笑着放你离开，还塞给你 20 金币。": {
    ja: "レイザーはニヤリと笑って見送り、20 コインを握らせてくれた。",
    en: "Razor grins, lets you go, and slips you 20 Coins.",
  },

  // 3. Cliff Village Rescue (017)
  "悬崖孤村救人": { ja: "断崖の孤村での救命", en: "Rescue at the Cliffside Village" },
  "悬崖顶的孤村里，一个村民高烧不退。村长说，只有天使的一口气能救他。": {
    ja: "断崖絶壁の孤村で、村人が高熱にうなされている。村長曰く、救えるのは天使のひと吹きだけだという。",
    en: "In an isolated clifftop village, a villager burns with fever. The elder says only an angel's breath can save them.",
  },
  "攀上悬崖去看看": { ja: "断崖を登って様子を見に行く", en: "Climb the cliff to check" },
  "你抓着岩缝爬进了村子。": { ja: "岩の裂け目に指を掛け、村へと辿り着いた。", en: "Gripping rocky crevices, you scaled your way into the village." },
  "留下 20 金币买药就走": { ja: "薬代として 20 コイン置いて去る", en: "Leave 20 Coins for medicine and go" },
  "村长连声道谢，你觉得运气好了一些。": { ja: "村長に何度も礼を言われ、少し運気が上向いた気がした。", en: "The elder thanked you profusely; you feel luckier already." },
  "病人的呼吸越来越弱。传说天使只为真心救人的人现身一次。": {
    ja: "病人の息は次第に弱まる。天使は真に人を救いたい者の前にだけ一度現れるという。",
    en: "The patient's breathing grows faint. Legend says the angel appears once only to those who truly wish to heal.",
  },
  "施放「净化」驱散病气": { ja: "「浄化（ピュリファイ）」で病魔を祓う", en: "Cast \"Purify\" to dispel the illness" },
  "病气散去，天边亮起一道白光。": { ja: "病の気配が霧散し、空の彼方に一条の白い光が差した。", en: "The miasma clears, and a shaft of white light pierces the sky." },
  "花 30 金币守夜照料": { ja: "30 コイン分の支度で夜通し看病する", en: "Spend 30 Coins to nurse them through the night" },
  "天快亮时，天边亮起一道白光。": { ja: "夜明け間際、空の彼方に一条の白い光が差した。", en: "Just before dawn, a shaft of white light breaks across the horizon." },
  "病情稳住了，天使却没有出现。": { ja: "容体は落ち着いたが、天使は姿を現さなかった。", en: "Their fever stabilized, though the angel did not appear." },
  "下山离开": { ja: "山を下りて立ち去る", en: "Climb down and leave" },
  "你回头望了一眼，村子隐进了云里。": { ja: "振り返ると、村はすでに雲の奥へ霞んでいた。", en: "You glanced back as the village vanished into the clouds." },
  "天使从白光中走出，俯身看着病人。": { ja: "白い光の中から天使が舞い降り、病人を優しく覗き込んだ。", en: "An angel steps forth from the white light and leans over the patient." },
  "请天使救下村民": { ja: "村人を救ってほしいと願う", en: "Ask the angel to save the villager" },
  "天使吹出一口气，村民睁开了眼。她把余下的气息封进卡片交给了你。": {
    ja: "天使がひと息吹きかけると村人は目を開いた。天使は残りの息吹をカードに封じ、あなたに授けた。",
    en: "The angel breathed gently and the villager opened their eyes. She sealed the remaining breath into a card for you.",
  },
  "请她把祝福留给全村": { ja: "村全体への祝福を願う", en: "Ask her to bless the whole village" },
  "村民们凑了 60 金币谢你，天使微笑着消失了。": {
    ja: "村人たちは感謝の印に 60 コインを集めて差し出し、天使は微笑んで光へ溶けた。",
    en: "The villagers pooled 60 Coins in thanks as the angel smiled and faded away.",
  },

  // 4. Spirited Away Hollow (005)
  "神隐之洞": { ja: "神隠しの洞", en: "Spirited Away Hollow" },
  "山脚有个无人看守的洞口。走进去的人，会从本国某个无人之地走出来。": {
    ja: "山の麓に誰も見張りのいない洞穴がある。中に入ると、国のどこか無人の場所へ抜けてしまうという。",
    en: "An unguarded cavern yawns at the mountain's foot. Whoever enters emerges somewhere utterly deserted.",
  },
  "花 10 金币买白漆，沿路做记号": { ja: "10 コインで白い塗料を買い、道すがら印を付ける", en: "Spend 10 Coins on white paint to mark the walls" },
  "你在洞壁上留下了一串记号。": { ja: "洞窟の壁に点々と目印を残して進んだ。", en: "You painted a trail of markings along the cavern wall." },
  "直接走进洞窟": { ja: "そのまま洞窟へ踏み込む", en: "Walk straight into the cave" },
  "黑暗里走了很久，前方忽然透出光。": { ja: "暗闇を長く歩いた末、前方にふと光が差し込んだ。", en: "After a long stretch in the dark, daylight suddenly breaks ahead." },
  "绕道离开": { ja: "迂回して立ち去る", en: "Take a detour around it" },
  "你没有冒这个险。": { ja: "無茶な賭けは見送ることにした。", en: "You decided not to risk it." },
  "你站在一片陌生的荒原上，四下无人。": { ja: "見知らぬ荒野の真ん中に立っていた。辺りに人影はない。", en: "You stand in an unfamiliar wasteland, completely alone." },
  "循着记号回到洞口": { ja: "印を辿って洞口へ戻る", en: "Follow your markings back to the mouth" },
  "记号把你带回洞口，石台上放着「神隐之洞」。": {
    ja: "目印が洞口へと導き、石台の上に「神隠しの洞」が置かれていた。",
    en: "Your trail led right back to the mouth—\"Spirited Away Hollow\" rests on the stone altar.",
  },
  "四处寻找回去的路": { ja: "帰り道を探して歩き回る", en: "Search around for the way back" },
  "你凭直觉找回洞口，在石台上发现了「神隐之洞」。": {
    ja: "勘を頼りに洞口へ辿り着き、石台の上で「神隠しの洞」を見つけた。",
    en: "Following instinct, you found the cave mouth and claimed \"Spirited Away Hollow\" from the altar.",
  },
  "你绕回了城镇，只捡到旅人遗落的 20 金币。": {
    ja: "街へ戻り着き、旅人が落とした 20 コインだけを拾った。",
    en: "You circled back to town, finding only 20 Coins dropped by a traveler.",
  },
  "施放「再来」飞回洞口": { ja: "「再来（リターン）」で洞口へ戻る", en: "Cast \"Return\" back to the cave mouth" },
  "一道光把你送回洞口，「神隐之洞」就在石台上。": {
    ja: "光があなたを洞口へ送り返した。石台の上に「神隠しの洞」が輝いている。",
    en: "A flash of light brought you back to the entrance—\"Spirited Away Hollow\" sits right on the altar.",
  },

  // 5. Mystery Pond (008)
  "不可思议之池": { ja: "不思議ヶ池", en: "Mystery Pond" },
  "林间小池边，老渔夫说：放进一条鱼，明天就会多出一条。": {
    ja: "森の小池のほとりで老漁師が語る。魚を1匹放てば、翌日にはもう1匹増えているのだと。",
    en: "By a woodland pond, an old fisherman says: release one fish today, and tomorrow there will be two.",
  },
  "花 15 金币买鱼放进去": { ja: "15 コインで魚を買って放つ", en: "Spend 15 Coins on a fish to release" },
  "鱼摆了摆尾巴，沉进了池底。": { ja: "魚は尾をひらりと振り、池の底へ沈んでいった。", en: "The fish flicked its tail and vanished into the depths." },
  "空着手等一夜": { ja: "手ぶらのまま一晩待つ", en: "Wait overnight empty-handed" },
  "天亮时，池里竟游着两条鱼。": { ja: "夜が明けると、池には不思議と2匹の魚が泳いでいた。", en: "At dawn, two fish were somehow swimming in the pond." },
  "池面平静如镜，什么也没发生。": { ja: "水面は鏡のように静まり返り、何も起こらなかった。", en: "The pond remained glass-still; nothing happened." },
  "第二天池里果然多了一条一样的鱼。老渔夫想把池子转让出去。": {
    ja: "翌日、池には同じ魚がもう1匹増えていた。老漁師は池を譲りたいと言い出した。",
    en: "Sure enough, an identical fish appeared the next day. The old fisherman offers to part with the pond.",
  },
  "掏 60 金币买下池子": { ja: "60 コインを払って池を買い取る", en: "Pay 60 Coins to buy the pond" },
  "老渔夫把「不可思议之池」交给了你。": { ja: "老漁師は「不思議ヶ池」をあなたに託した。", en: "The old fisherman handed \"Mystery Pond\" over to you." },
  "帮他补渔网换池子": { ja: "漁網の修繕を手伝って譲ってもらう", en: "Mend his fishing nets in exchange" },
  "渔网补得结实，老渔夫爽快地把池子让给了你。": {
    ja: "見事に網を繕い上げると、老漁師は気前よく池を譲ってくれた。",
    en: "Impressed by your sturdy knotwork, the fisherman gladly gifted you the pond.",
  },
  "渔网补好了，他付了你 15 金币工钱。": { ja: "網を直し終え、手間賃として 15 コインを受け取った。", en: "You finished mending the nets, and he paid you 15 Coins." },
  "捞两条鱼去卖": { ja: "魚を2匹すくって売りに行く", en: "Scoop up two fish to sell" },
  "鱼卖了 30 金币。": { ja: "魚は 30 コインで売れた。", en: "The fish sold for 30 Coins." },

  // 6. Fickle Genie (015)
  "任性魔神的愿望单": { ja: "きまぐれ魔人の願いリスト", en: "The Fickle Genie's Wish List" },
  "瓶里的魔神打着哈欠：列出一千个不同的愿望，我挑三个替你实现。": {
    ja: "壺の魔人があくび混じりに言う。違う願いを千個書け、その中から三つ選んで叶えてやろう。",
    en: "The genie yawns from his lamp: list a thousand distinct wishes, and I'll pick three to grant.",
  },
  "熬夜写满一千个愿望": { ja: "徹夜で千個の願いを書き上げる", en: "Stay up all night writing 1,000 wishes" },
  "天亮时，你交上厚厚一叠清单。": { ja: "夜明け頃、分厚いリストの束を差し出した。", en: "By sunrise, you handed over a thick stack of pages." },
  "只写最想要的那一个": { ja: "一番欲しい願いを一つだけ書く", en: "Write down only your single biggest wish" },
  "魔神嫌你偷懒，随手丢下 40 金币。": { ja: "魔人は手抜きだと呆れ、40 コインを放り投げた。", en: "Calling you lazy, the genie tossed 40 Coins your way." },
  "魔神翻着清单，眉头越皱越紧：只改金额的愿望不算数。": {
    ja: "リストをめくる魔人の眉が寄る。「金額を変えただけの願いはカウントせんぞ」",
    en: "Flipping through the pages, the genie scowls: \"Changing the dollar amount doesn't count as a new wish.\"",
  },
  "花 20 金币买纸墨重新誊写": { ja: "20 コインで紙とインクを買い書き直す", en: "Spend 20 Coins on ink and paper to rewrite it" },
  "魔神挑出三个愿望点点头，钻回瓶中跟你走了。": {
    ja: "魔人は三つの願いを選んで頷き、壺へ戻ってあなたについてきた。",
    en: "Satisfied, the genie picked three wishes, slipped back into his lamp, and joined you.",
  },
  "赌他挑不出毛病": { ja: "アラを見つけられない方に賭ける", en: "Bet he won't spot any flaws" },
  "魔神找不出破绽，只好认输跟你走。": { ja: "魔人はケチをつけられず、観念してあなたについてきた。", en: "Unable to find a loophole, the genie admitted defeat and came along." },
  "魔神把清单撕了，钻回瓶里不再理你。": { ja: "魔人はリストを破り捨て、壺の奥へ引っ込んでしまった。", en: "The genie ripped up the list and retreated into his lamp." },
  "施放「解析」逐条核对": { ja: "「解析（アナリシス）」で全項目を精査する", en: "Cast \"Analysis\" to audit every entry" },
  "清单无懈可击，魔神心服口服地跟你走了。": {
    ja: "一点の隙もないリストに、魔人は感服してあなたについてきた。",
    en: "Not a single duplicate in sight—impressed, the genie joined you.",
  },

  // 7. Double Postcard to the Dead (031)
  "寄往彼岸的明信片": { ja: "彼岸へ届く往復葉書", en: "Postcard to the Beyond" },
  "邮局柜台的老人递来一张明信片：写上逝者的名字，明天就有回信。": {
    ja: "郵便局の老人が葉書を差し出す。亡き人の名を書けば、翌日には返事が届くという。",
    en: "An old postal clerk slides a postcard across the counter: write the name of someone departed, and a reply arrives tomorrow.",
  },
  "写给一位故人": { ja: "亡き旧友へ宛てて書く", en: "Address it to an old friend" },
  "你写下名字，把明信片投进了邮筒。": { ja: "名前を記し、葉書をポストへ投函した。", en: "You wrote a name and dropped the postcard into the mailbox." },
  "帮老人整理信件": { ja: "老人の郵便整理を手伝う", en: "Help the clerk sort the mail" },
  "老人付了你 20 金币。": { ja: "老人はお礼に 20 コインを払ってくれた。", en: "The old clerk paid you 20 Coins." },
  "第二天清晨，回信真的到了。字迹熟悉得让人发愣。": {
    ja: "翌朝、本当に返事が届いていた。見覚えのある筆跡に思わず息を呑む。",
    en: "The next morning, a reply truly arrived—in handwriting so familiar it stops you cold.",
  },
  "花 50 金币请老人转让整套": { ja: "50 コインで葉書の束ごと譲ってもらう", en: "Offer 50 Coins for the whole set" },
  "老人把一整套「给死者的往返明信片」交给了你。": {
    ja: "老人は「死者への往復葉書」を一式まるごと譲ってくれた。",
    en: "The clerk handed over a full set of \"Double Postcard to the Dead.\"",
  },
  "替老人送完今天的信": { ja: "今日の配達をすべて引き受ける", en: "Deliver the rest of today's mail" },
  "信全部送达，老人把明信片送给了你。": { ja: "すべて届け終えると、老人は葉書をあなたに贈った。", en: "Every letter delivered—the clerk gifted you the postcards." },
  "信送完了，老人付了你 20 金币。": { ja: "配達を終え、老人から 20 コインを受け取った。", en: "With the route complete, the clerk paid you 20 Coins." },
  "把回信珍藏起来": { ja: "返事を大切にしまい込む", en: "Treasure the reply" },
  "你把回信贴身收好，心里踏实了许多。": { ja: "返事を懐に大切に納めると、心がすっと落ち着いた。", en: "You tucked the reply close to your chest, feeling deeply at peace." },

  // 8. Chameleon Cat (035)
  "驯服变色龙猫": { ja: "カメレオンキャットを懐かせる", en: "Taming the Chameleon Cat" },
  "草丛里窜出一头小象，转眼又变成了巨大的仓鼠。是变色龙猫。": {
    ja: "茂みから小象が飛び出し、瞬く間に巨大なハムスターへ姿を変えた。カメレオンキャットだ。",
    en: "A tiny elephant bursts from the brush, morphing mid-stride into a giant hamster—a Chameleon Cat!",
  },
  "悄悄跟上去": { ja: "そっと後をつける", en: "Trail it quietly" },
  "你压低身子跟在后面。": { ja: "気配を殺して後ろをついていった。", en: "You kept low and followed behind." },
  "施放「偷窥」看清它的真身": { ja: "「盗視（スティール）」で正体を見抜く", en: "Cast \"Peek\" to see its true form" },
  "你看清了它的真身：一只怕生的小猫。": { ja: "見抜いた正体は、人見知りな小さな子猫だった。", en: "You saw through the disguise: a shy little kitten." },
  "不去打扰它": { ja: "そっとしておく", en: "Leave it undisturbed" },
  "它变成一只鸟飞走了。": { ja: "小鳥に化けて空へ飛び去ってしまった。", en: "It shifted into a bird and flew off." },
  "它停在溪边警惕地盯着你，随时会再变个样子逃走。": {
    ja: "小川のほとりで警戒心を露わにあなたを見つめている。今にも別の姿へ化けて逃げ出しそうだ。",
    en: "It pauses by the creek, watching warily—ready to shapeshift and bolt at any second.",
  },
  "蹲下来慢慢伸出手": { ja: "しゃがんでゆっくり手を差し出す", en: "Crouch and slowly extend a hand" },
  "它嗅了嗅你的手指，蹭了上来。「变色龙猫」跟你走了。": {
    ja: "指先の匂いを嗅ぐと、すり寄ってきた。「カメレオンキャット」が仲間になった。",
    en: "It sniffed your fingers and nuzzled in. \"Chameleon Cat\" came along with you.",
  },
  "花 25 金币买鱼干引诱": { ja: "25 コインで煮干しを買って誘う", en: "Spend 25 Coins on dried fish to lure it" },
  "鱼干还没吃完，它已经趴在你脚边。": { ja: "煮干しを食べ終える前に、もう足元へ丸くなっていた。", en: "Before the snack was even gone, it had curled up at your feet." },
  "它叼走鱼干，变成一只狐狸溜了。": { ja: "煮干しを咥えるなり狐に化けて逃げ去った。", en: "It snatched the fish, turned into a fox, and bolted." },

  // 9. Gold Dust Girl (046)
  "害羞的金粉少女": { ja: "恥ずかしがり屋の金粉少女", en: "The Shy Gold Dust Girl" },
  "一栋门窗紧闭的小屋里，住着全身会析出金粉的少女。她很怕生。": {
    ja: "雨戸を閉め切った小屋に、体中から金粉を生み出す少女が暮らしている。ひどく人見知りらしい。",
    en: "Inside a shuttered cottage lives a girl whose skin sheds pure gold dust. She is terribly shy.",
  },
  "在门外轻声打招呼": { ja: "戸口の外から優しく声をかける", en: "Greet her softly outside the door" },
  "门开了一条缝。": { ja: "扉がほんの少しだけ開いた。", en: "The door eased open a crack." },
  "用力敲门": { ja: "強くノックする", en: "Knock loudly" },
  "屋里没有回应，窗帘拉得更紧了。": { ja: "中から返事はなく、カーテンがさらに固く閉ざされた。", en: "No answer came; the curtains pulled even tighter." },
  "少女隔着门缝看你。她说，每天都要有人帮她烧好洗澡水。": {
    ja: "扉の隙間から覗く少女は、毎日お風呂のお湯を沸かしてくれる人が必要なのだと呟いた。",
    en: "Peeking through the crack, she says she needs someone to heat her bathwater every single day.",
  },
  "花 40 金币备足柴火": { ja: "40 コインで薪をたっぷり用意する", en: "Spend 40 Coins to stock plenty of firewood" },
  "热水烧好了。少女红着脸，决定跟你走。": {
    ja: "温かいお湯が沸き上がった。少女は頬を染め、あなたについていくと頷いた。",
    en: "A warm bath is ready. Blushing, she agrees to come with you.",
  },
  "请「香气少女」陪她聊天": { ja: "「発香少女」に話し相手になってもらう", en: "Invite \"Aromatherapy Girl\" to chat with her" },
  "两个少女很快熟络起来，她答应跟你走。": {
    ja: "二人はすぐに打ち解け、少女はあなたについていくと約束した。",
    en: "The two girls hit it off right away, and she gladly agrees to join you.",
  },
  "收集门口的金粉": { ja: "玄関先にこぼれた金粉を集める", en: "Gather the gold dust by the doorstep" },
  "门口的金粉换了 35 金币。": { ja: "戸口の金粉を換金し、35 コインになった。", en: "The doorstep gold dust fetched 35 Coins." },

  // 10. King White Stag Beetle (053)
  "傍晚散步的白甲虫": { ja: "夕暮れ散歩の白オオクワガタ", en: "Evening Stroll of the White Beetle" },
  "巨大的虫巢外，只有虫王白大甲虫会在傍晚独自出来散步。": {
    ja: "巨大な虫の巣の外。虫の王キングホワイトオオクワガタだけは、夕暮れに一人で散歩へ出てくる。",
    en: "Outside the towering hive, only the King White Stag Beetle ventures out alone for an evening stroll.",
  },
  "等到傍晚，收敛气息埋伏": { ja: "夕暮れまで絶で気配を消し待ち伏せる", en: "Wait until dusk and conceal your presence" },
  "你屏住呼吸，伏在草丛里。": { ja: "息を殺して茂みに身を潜めた。", en: "Holding your breath, you crouched deep in the brush." },
  "掏巢里的虫蜜换钱": { ja: "巣の蜜を採って換金する", en: "Scoop hive nectar to sell" },
  "虫蜜卖了 40 金币。": { ja: "集めた蜜は 40 コインで売れた。", en: "The hive nectar sold for 40 Coins." },
  "虫群蜂拥而出，你丢下 15 金币才脱身。": {
    ja: "虫の大群が押し寄せ、15 コインを落としてようやく逃げ切った。",
    en: "The swarm poured out—you dropped 15 Coins escaping.",
  },
  "夕阳下，雪白的甲虫慢悠悠爬出巢穴，离你只有几步。": {
    ja: "夕陽の下、純白のオオクワガタが悠々と巣から這い出し、わずか数歩先まで近づいた。",
    en: "In the sunset glow, the snow-white beetle ambles out just a few paces away.",
  },
  "一把扣住它": { ja: "素早く手づかみで押さえる", en: "Snatch it in one quick grab" },
  "白甲虫在你掌心收起了翅膀。": { ja: "白い甲虫はあなたの手のひらで大人しく羽を畳んだ。", en: "The white beetle folded its wings calmly in your palm." },
  "它察觉到你，振翅飞回了巢里。": { ja: "気配に気づかれ、羽音を立てて巣へ飛び戻ってしまった。", en: "Sensing you, it buzzed back inside the hive." },
  "施放「紧贴」锁定它的行踪": { ja: "「密着（アドヒージョン）」で行方を追尾する", en: "Cast \"Cling\" to track its trail" },
  "无论它爬向哪里，你都先一步等在那儿。": {
    ja: "どこへ這っていこうと、あなたが必ず一歩先で待ち受けていた。",
    en: "No matter where it crawled, you were already waiting one step ahead.",
  },
  "花 30 金币用蜜糖引它过来": { ja: "30 コインの甘い蜜でおびき寄せる", en: "Spend 30 Coins on sweet syrup to lure it" },
  "它循着甜味爬进了你的手心。": { ja: "甘い香りに誘われ、そのまま手のひらへ這い乗った。", en: "Drawn by the sweetness, it crawled right into your hand." },
  "它吃完蜜糖，慢悠悠爬回了巢。": { ja: "蜜だけ平らげると、のんびり巣へ帰ってしまった。", en: "After licking up the syrup, it strolled leisurely back to its hive." },

  // 11. Millennium Butterfly (054)
  "千年凤蝶羽化之夜": { ja: "千年アゲハ羽化の夜", en: "Night of the Millennium Butterfly" },
  "老树上挂着一枚金色的蛹。传说捕获千年凤蝶的家族会世代繁荣。": {
    ja: "古木の枝に黄金の蛹が揺れている。千年アゲハを捕えた一族は末代まで栄えるという。",
    en: "A golden chrysalis hangs from an ancient tree. Legend says the family that catches a Millennium Butterfly prospers for generations.",
  },
  "守在树下等它羽化": { ja: "木の下で羽化を待ち続ける", en: "Keep vigil beneath the tree until it emerges" },
  "夜深了，蛹壳轻轻颤动。": { ja: "夜が更け、蛹の殻がかすかに震え始めた。", en: "Deep into the night, the golden chrysalis begins to tremble." },
  "把位置卖给收集家": { ja: "場所の情報をコレクターに売る", en: "Sell the location to a collector" },
  "收集家付了 45 金币。": { ja: "コレクターが 45 コインを支払った。", en: "The collector paid you 45 Coins." },
  "蛹壳裂开，一对流光的翅膀缓缓展开。": {
    ja: "殻が割れ、光を纏った一対の翅がゆっくりと広がっていく。",
    en: "The shell splits, revealing a pair of luminous wings slowly unfurling.",
  },
  "张网罩住它": { ja: "網を広げて捕らえる", en: "Cast a net over it" },
  "凤蝶落进网里，翅膀映亮了整片林子。": {
    ja: "アゲハは網に収まり、翅の輝きが森じゅうを照らし出した。",
    en: "The butterfly settled into your net, illuminating the entire grove.",
  },
  "它在月光里飞远了。": { ja: "月光の中へと舞い上がり、彼方へ消えていった。", en: "It drifted away into the moonlight." },
  "花 25 金币献上花蜜": { ja: "25 コインで極上の花蜜を供える", en: "Spend 25 Coins to offer fresh nectar" },
  "凤蝶停在花蜜上，再也不肯飞走。": { ja: "アゲハは花蜜に降り立ち、もう飛び立とうとしなかった。", en: "The butterfly alighted on the nectar and refused to leave." },

  // 12. Beauty Magnet Emerald (077)
  "美容名家的寻宝": { ja: "美容家の秘宝探し", en: "The Beauticians' Treasure Hunt" },
  "一群美容名家在城里四处打听：谁见过那颗会召集他们的绿宝石？": {
    ja: "街じゅうで一流の美容家たちが尋ね回っている。「俺たちを呼び寄せるエメラルドを見なかったか？」",
    en: "A troupe of master beauticians combs the town: who has seen the emerald that draws them in?",
  },
  "帮他们寻找宝石": { ja: "一緒に宝石を探す", en: "Help them search for the gem" },
  "你在喷泉边看见一抹绿光。": { ja: "噴水の縁に、ひと筋の緑の煌めきを見つけた。", en: "You caught a glint of green beside the fountain." },
  "替他们跑腿打杂": { ja: "雑用や使い走りを手伝う", en: "Run errands for them" },
  "名家们付了 25 金币跑腿费。": { ja: "美容家たちからお礼に 25 コインを受け取った。", en: "The beauticians paid you 25 Coins for your help." },
  "宝石卡在喷泉的石缝里。名家们屏住呼吸看着你。": {
    ja: "宝石は噴水の石の隙間に挟まっていた。美容家たちが息を呑んであなたを見つめる。",
    en: "The gem is wedged tight in the fountain masonry. The beauticians hold their breath watching you.",
  },
  "小心把它撬出来": { ja: "慎重にこじり出す", en: "Carefully pry it free" },
  "宝石落进掌心，名家们当场认你做了主人。": {
    ja: "宝石が掌に転がり落ちた瞬間、美容家たちはあなたを主と認めた。",
    en: "As the emerald dropped into your palm, the beauticians bowed and pledged their service.",
  },
  "宝石滑进了水道。名家们给了你 15 金币辛苦费。": {
    ja: "宝石は水路へ滑り落ちてしまった。労いとして 15 コインを受け取った。",
    en: "The gem slipped down the drain. They still gave you 15 Coins for your trouble.",
  },
  "施放「看破」辨认真伪": { ja: "「看破（ペネトレイト）」で本物を見抜く", en: "Cast \"Dispel\" to spot the real gem" },
  "假宝石一一现形，真的那颗归你了。": {
    ja: "偽物の宝石が次々と化けの皮を剥がされ、本物があなたの手に渡った。",
    en: "Every decoy revealed itself—the genuine emerald is yours.",
  },
  "花 35 金币请石匠帮忙": { ja: "35 コインで石工を呼んで外してもらう", en: "Pay 35 Coins for a stonemason's help" },
  "石匠撬开石缝，「召唤美的绿宝石」完好无损。": {
    ja: "石工が綺麗に石を外し、「美を呼ぶエメラルド」は無傷で取り出された。",
    en: "The mason freed the stone cleanly—\"Beauty Magnet Emerald\" emerged without a scratch.",
  },

  // 13. Rainbow Diamond Proposal (079)
  "彩虹钻石的求婚": { ja: "レインボーダイヤのプロポーズ", en: "The Rainbow Diamond Proposal" },
  "一个年轻人攥着彩虹钻石，紧张得说不出话。他想今晚向恋人求婚。": {
    ja: "レインボーダイヤを握りしめた青年が、緊張で言葉も出ずにいる。今夜、恋人にプロポーズしたいのだという。",
    en: "Clutching a Rainbow Diamond, a young man is too nervous to speak. He plans to propose tonight.",
  },
  "陪他排练求婚词": { ja: "プロポーズの言葉を一緒に練習する", en: "Rehearse his proposal with him" },
  "排练到第十遍，他终于不结巴了。": { ja: "十度目の練習で、ようやく噛まずに言えるようになった。", en: "By the tenth rehearsal, he finally said it without stumbling." },
  "劝他把钻石卖了": { ja: "ダイヤを売るよう勧める", en: "Convince him to sell the diamond" },
  "他犹豫着卖了钻石，分你 30 金币谢礼。": { ja: "青年は迷いつつダイヤを売り、謝礼に 30 コインを分けてくれた。", en: "Hesitantly, he sold the gem and shared 30 Coins with you." },
  "广场亮起灯火，恋人已经到了。他回头看你，手心全是汗。": {
    ja: "広場に明かりが灯り、恋人が姿を現した。振り返る青年の掌は汗びっしょりだ。",
    en: "Lanterns glow across the square as his sweetheart arrives. He glances back at you, palms drenched in sweat.",
  },
  "推他一把": { ja: "そっと背中を押す", en: "Give him a gentle push" },
  "求婚成功。他把另一颗「彩虹钻石」送给你作谢礼。": {
    ja: "プロポーズ大成功！青年はお礼にもう一つの「レインボーダイヤ」を贈ってくれた。",
    en: "She said yes! Grateful, he gifted you his spare \"Rainbow Diamond.\"",
  },
  "他还是没敢开口。": { ja: "結局、最後まで声をかけられなかった。", en: "He still couldn't muster the courage to speak." },
  "花 30 金币布置花路": { ja: "30 コインで花の道をしつらえる", en: "Spend 30 Coins to line a floral path" },
  "花路尽头，她点了头。他把另一颗「彩虹钻石」托付给你。": {
    ja: "花の道の先で彼女は頷いた。青年はもう一つの「レインボーダイヤ」をあなたに託した。",
    en: "At the end of the flower-strewn path, she nodded yes. He entrusted his spare \"Rainbow Diamond\" to you.",
  },

  // 14. Swap Ticket Stand-In (092)
  "影武者的一天": { ja: "影武者の一日", en: "A Day as a Body Double" },
  "一位贵族撕下一张票塞给你：请代替我生活二十四小时。": {
    ja: "貴族が切符を1枚ちぎって握らせた。「24時間だけ、私の代わりを務めてくれ」",
    en: "A nobleman tears off a ticket and presses it into your palm: live my life for twenty-four hours.",
  },
  "答应当替身": { ja: "影武者を引き受ける", en: "Accept the stand-in role" },
  "你换上礼服，成了宅邸的主人。": { ja: "礼服に袖を通し、屋敷の主になりすました。", en: "You slipped into formal attire and became master of the manor." },
  "婉言谢绝": { ja: "丁重に断る", en: "Politely decline" },
  "贵族失望地收回了票。": { ja: "貴族は残念そうに切符を引っ込めた。", en: "The nobleman pocketed the ticket in disappointment." },
  "傍晚，几个刺客摸进了宅邸。现在你就是贵族本人。": {
    ja: "夕暮れ時、数人の暗殺者が屋敷へ忍び込んだ。今、狙われている貴族とはあなた自身だ。",
    en: "At dusk, assassins slip into the estate. Right now, you are the nobleman.",
  },
  "施放「防壁」挡下暗算": { ja: "「防壁（ディフェンシブウォール）」で奇襲を防ぐ", en: "Cast \"Defensive Wall\" to stop the ambush" },
  "暗器全被弹开。贵族回来后，把整册「影武者套票」送给了你。": {
    ja: "暗器はすべて弾き返された。戻った貴族は「影武者切符」一冊を丸ごとあなたに贈った。",
    en: "Every hidden blade bounced harmlessly off. Upon returning, the noble gifted you the whole book of \"Swap Ticket.\"",
  },
  "硬撑到天亮": { ja: "夜明けまで意地で耐え抜く", en: "Hold out until sunrise" },
  "你撑到了天亮。贵族把「影武者套票」送给了你。": {
    ja: "見事に朝まで守り切った。貴族は「影武者切符」をあなたに贈った。",
    en: "You lasted until dawn. The nobleman rewarded you with \"Swap Ticket.\"",
  },
  "你翻窗逃走，钱袋里掉了 20 金币。": { ja: "窓から飛び降りて逃げ出し、財布から 20 コイン落とした。", en: "You leaped out a window to escape, dropping 20 Coins." },
  "领了报酬趁乱溜走": { ja: "報酬だけ掴んで混乱に乗じ逃げ出す", en: "Grab your pay and slip out in the chaos" },
  "你揣着 15 金币报酬，消失在夜色里。": { ja: "報酬の 15 コインを懐に入れ、闇夜へ紛れ込んだ。", en: "Pocketing 15 Coins, you vanished into the night." },

  // 15. Panda Maid Nursery (099)
  "佣人熊猫的托儿所": { ja: "メイドパンダの託児所", en: "Panda Maid's Nursery" },
  "一只系着围裙的熊猫，正手忙脚乱地照看一群孩子。": {
    ja: "エプロン姿のパンダが、大勢の子どもたちのお世話にてんてこ舞いしている。",
    en: "An apron-clad panda is frantically trying to wrangle a roomful of energetic children.",
  },
  "帮它哄孩子睡觉": { ja: "子どもたちの寝かしつけを手伝う", en: "Help tuck the kids in for a nap" },
  "孩子们一个个打起了呵欠。": { ja: "子どもたちが次々と大きなあくびを始めた。", en: "One by one, the children began to yawn." },
  "花 20 金币给孩子买点心": { ja: "20 コインでおやつを買ってくる", en: "Spend 20 Coins on snacks for the kids" },
  "孩子们吃饱了，很快睡着。": { ja: "お腹を満たした子どもたちは、あっという間に眠りについた。", en: "With full bellies, the children drifted right off to sleep." },
  "路过": { ja: "通り過ぎる", en: "Walk on by" },
  "你没有打扰它们。": { ja: "邪魔をせずそのまま通り過ぎた。", en: "You left them in peace." },
  "孩子们睡着了。熊猫打量着你，像是在挑选新主人。": {
    ja: "子どもたちが寝静まると、パンダは新しい主を見定めるようにあなたをじっと見つめた。",
    en: "With the children asleep, the panda sizes you up as though choosing a new employer.",
  },
  "邀请它跟你走": { ja: "一緒に来ないかと誘う", en: "Invite it to come with you" },
  "熊猫解下围裙，跟在了你身后。": { ja: "パンダはエプロンを畳み、あなたの後ろについてきた。", en: "The panda untied its apron and trotted along behind you." },
  "熊猫摇摇头，继续去晾衣服了。": { ja: "パンダは首を横に振り、洗濯物を干しに戻った。", en: "The panda shook its head and went back to hanging laundry." },
  "请它做一顿饭": { ja: "手料理を一品お願いする", en: "Ask it to cook a meal" },
  "饭菜香得惊人。临走时它塞给你 20 金币。": {
    ja: "驚くほど絶品の料理だった。別れ際、お小遣いに 20 コインを握らせてくれた。",
    en: "The meal was unbelievably delicious. As you left, it pressed 20 Coins into your hand.",
  },

  // 16. Dorias Gamble Table
  "多利亚斯赌台": { ja: "ドリアスの賭け台", en: "Dorias High-Stakes Table" },
  "多利亚斯的赌台上，庄家推来一枚二十面骰：十九面大吉，一面大凶。": {
    ja: "ドリアスの賭け台でディーラーが二十面ダイスを滑らせた。19面が大吉、1面が大凶だ。",
    en: "At a Dorias gaming table, the dealer slides over a twenty-sided die: nineteen Great Luck faces, one Great Curse.",
  },
  "押 25 金币掷一次": { ja: "25 コイン賭けて一度振る", en: "Bet 25 Coins and roll once" },
  "大吉！庄家推来 45 金币。": { ja: "大吉！ディーラーが 45 コインを押し出してきた。", en: "Great Luck! The dealer pushes 45 Coins your way." },
  "大凶。押金被收走了。": { ja: "大凶。賭け金は没収された。", en: "Great Curse. The house sweeps your wager." },
  "看一眼就走": { ja: "眺めるだけで立ち去る", en: "Take a look and walk away" },
  "你摸了摸钱袋，转身离开。": { ja: "財布を軽く押さえ、背を向けて立ち去った。", en: "Patting your coin pouch, you walked away." },
  "庄家把骰子推回来：要不要押上刚赢的，再掷一次？": {
    ja: "ディーラーがダイスを差し戻す。「今の勝ち分をそのまま乗せて、もう一振りどうだい？」",
    en: "The dealer slides the die back: \"Care to let your winnings ride for another roll?\"",
  },
  "押 45 金币再掷": { ja: "45 コイン全額乗せて再挑戦", en: "Bet 45 Coins and roll again" },
  "又是大吉！围观的人越来越多。": { ja: "またしても大吉！野次馬がどんどん集まってきた。", en: "Great Luck again! A crowd gathers around the table." },
  "大凶。刚赢的全吐了回去。": { ja: "大凶。さっき稼いだ分が全部吹き飛んだ。", en: "Great Curse. Everything you just won vanishes." },
  "见好就收": { ja: "勝ち逃げする", en: "Cash out while ahead" },
  "你揣着金币离开了赌台。": { ja: "コインを懐に収め、賭け台を後にした。", en: "You pocketed your Coins and stepped away from the table." },
  "连续大吉。庄家擦了擦汗，示意还能再押一次。": {
    ja: "連続大吉。ディーラーは額の汗を拭い、まだ張れるぞと合図した。",
    en: "Back-to-back Great Luck! Wiping his brow, the dealer gestures for one more bet.",
  },
  "押 90 金币再掷": { ja: "90 コイン張ってもう一度振る", en: "Bet 90 Coins for a third roll" },
  "三连大吉！全场欢呼。": { ja: "三連大吉！場内から大歓声が沸き上がった。", en: "Triple Great Luck! The whole casino erupts in cheers." },
  "大凶。先前赢的全没了。": { ja: "大凶。それまでの勝ちがすべて水泡に帰した。", en: "Great Curse. Every last Coin from the streak is gone." },
  "收手离场": { ja: "ここで手を引く", en: "Walk away a winner" },
  "你在欢呼声中离开了赌台。": { ja: "歓声に見送られながら賭け台を後にした。", en: "You left the table to a round of cheers." },

  // 17. Masadora Spell Market
  "玛莎多拉咒语市集": { ja: "マサドラ呪文マーケット", en: "Masadora Spell Market" },
  "玛莎多拉的街角摆出了咒语摊。摊主压低声音说，今天有折扣。": {
    ja: "マサドラの街角に呪文の露店が出ている。店主が声を潜め、今日は特価だと言う。",
    en: "A spell stall sits on a Masadora street corner. The vendor lowers his voice: today's stock is discounted.",
  },
  "花 12 金币买一张随机咒语": { ja: "12 コインでランダム呪文を 1 枚買う", en: "Spend 12 Coins for 1 random spell" },
  "摊主从柜台下摸出一张咒语卡。": { ja: "店主がカウンターの下から呪文カードを 1 枚取り出した。", en: "The vendor pulled a Spell Card from beneath the counter." },
  "花 38 金币买咒语包券": { ja: "38 コインでスペルパック券を買う", en: "Spend 38 Coins for a Spell Pack Voucher" },
  "你拿到一张咒语包券。": { ja: "スペルパック券を 1 枚手に入れた。", en: "You received 1 Spell Pack Voucher." },
  "只是看看": { ja: "眺めるだけにする", en: "Just browsing" },
  "你记下了几种咒语的名字。": { ja: "いくつか呪文の名前を頭に入れた。", en: "You memorized a few spell names." },

  // 18. Bomber's Handshake
  "炸弹魔的握手": { ja: "爆弾魔の握手", en: "The Bomber's Handshake" },
  "一个笑容满面的玩家递来一张 A 级卡，说想交个朋友，伸手要握。": {
    ja: "満面の笑みのプレイヤーがランクAカードを差し出し、仲良くなろうと握手を求めてきた。",
    en: "A beaming player offers you a Rank A card, asks to be friends, and extends a hand to shake.",
  },
  "握手收下礼物": { ja: "握手して贈り物を受け取る", en: "Shake hands and accept the gift" },
  "他贴着你耳边说了句「解放」。你的手腕上浮现出倒数的念弹。": {
    ja: "耳元で「解放（リリース）」と囁かれた瞬間、手首にカウントダウンの念爆弾が浮かび上がった。",
    en: "He whispered \"Release\" in your ear—a ticking Nen bomb materialized on your wrist.",
  },
  "施放「净化」后再握手": { ja: "「浄化（ピュリファイ）」を唱えてから握手する", en: "Cast \"Purify\" before shaking hands" },
  "念弹刚成形就被净化，他脸色一变，扔下卡跑了。": {
    ja: "念爆弾は形を成す前に浄化された。男は顔色を変え、カードを放り出して逃げ去った。",
    en: "The bomb dissolved the instant it formed. Pale-faced, he dropped the card and bolted.",
  },
  "放弃，转身离开": { ja: "断って背を向ける", en: "Refuse and walk away" },
  "你没有握那只手。": { ja: "その手を握ることはなかった。", en: "You didn't take that hand." },

  // 19. Tsezguerra's Bounty
  "绝兹绝拉的悬赏令": { ja: "ツェズゲラの懸賞依頼", en: "Tsezguerra's Bounty Notice" },
  "职业猎人绝兹绝拉在酒馆贴出悬赏：谁能赢下三场对决，就付一笔重金。": {
    ja: "プロハンターのツェズゲラが酒場に張り紙を出している。デュエルに3勝した者へ多額の報奨金を払うという。",
    en: "Pro Hunter Tsezguerra posted a tavern bounty: win three duels for a hefty payout.",
  },
  "揭下悬赏令": { ja: "懸賞依頼を引き受ける", en: "Take the bounty notice" },
  "悬赏令收进了旅途信物栏。": { ja: "懸賞依頼を旅の遺物スロットへ収めた。", en: "Added the Bounty Notice to your Journey Relics." },
  "花 10 金币请他喝一杯": { ja: "10 コインで一杯おごる", en: "Buy him a drink for 10 Coins" },
  "他随口提起一条保留卡的传闻。": { ja: "彼はさりげなくイベント限定カードの噂を漏らしてくれた。", en: "He casually dropped a rumor about an event-exclusive card." },
  "放弃": { ja: "見送る", en: "Pass" },
  "你没有揭下悬赏令。": { ja: "張り紙には手を出さなかった。", en: "You left the bounty notice on the board." },

  // 20. Bisky's Training Notes
  "比司吉的修行笔记": { ja: "ビスケの修行ノート", en: "Bisky's Training Notes" },
  "一位看似少女的念能力者递来手抄笔记：照着练，Book! 里的卡会长得更快。": {
    ja: "少女の姿をした念能力者が手書きのノートを差し出した。「この通りに鍛えれば、Book! のカードがもっと早く育つわよ」",
    en: "A young-looking Nen master hands you handwritten notes: train by these, and your Book! cards will grow faster.",
  },
  "收下修行笔记": { ja: "修行ノートを受け取る", en: "Accept the Training Notes" },
  "修行笔记收进了旅途信物栏。": { ja: "修行ノートを旅の遺物スロットへ収めた。", en: "Added the Training Notes to your Journey Relics." },
  "陪她对练一场": { ja: "組手に付き合う", en: "Spar a round with her" },
  "你被摔得七荤八素，气息却顺畅了许多。": {
    ja: "目が回るほど投げ飛ばされたが、オーラの巡りは見違えるほど澄んだ。",
    en: "She tossed you silly, yet your aura flows smoother than ever.",
  },
  "她耸耸肩，把笔记收了回去。": { ja: "彼女は肩をすくめ、ノートをしまい込んだ。", en: "She shrugged and tucked the notes back away." },

  // 21. Sealed Wine
  "酒馆的封坛酒": { ja: "酒場の封緘生酒", en: "The Tavern's Sealed Wine" },
  "酒馆老板搬出一坛封口的生酒：等上一阵再开封，能卖出好价钱。": {
    ja: "酒場の主人が封をした生酒の甕を運び出した。しばらく寝かせて開ければ高値で売れるという。",
    en: "The barkeep hauls out a sealed jug of raw vintage: let it age a while before unsealing, and it'll fetch a handsome price.",
  },
  "花 20 金币买下封坛酒券": { ja: "20 コインで封緘生酒の預かり券を買う", en: "Spend 20 Coins for the Sealed Wine Claim" },
  "封坛生酒券收进了旅途信物栏。": { ja: "封緘生酒券を旅の遺物スロットへ収めた。", en: "Added the Sealed Wine Claim to your Journey Relics." },
  "当场喝一杯": { ja: "その場で一杯いただく", en: "Have a glass right now" },
  "酒很烈，你觉得运气好了一些。": { ja: "喉を焼く強烈な一杯だ。運気が少し上向いた気がする。", en: "Strong stuff—you feel a surge of good luck." },
  "你谢过老板，离开了酒馆。": { ja: "主人に礼を言い、酒場を後にした。", en: "You thanked the barkeep and left the tavern." },

  // 22. Gold Dust Trader
  "金粉商人": { ja: "金粉商人", en: "Gold Dust Merchant" },
  "一个背着秤的商人说，他收重复的卡，按成色换成金粉。": {
    ja: "天秤を背負った商人が言う。重複したカードを引き取り、等級に応じて金粉へ換えてくれるそうだ。",
    en: "A merchant carrying brass scales offers to turn duplicate cards into pure gold dust by grade.",
  },
  "收下他的金粉袋子": { ja: "金粉袋を受け取る", en: "Take his Gold Dust Pouch" },
  "金粉袋子收进了旅途信物栏。": { ja: "金粉袋を旅の遺物スロットへ収めた。", en: "Added the Gold Dust Pouch to your Journey Relics." },
  "帮他称一批货": { ja: "荷物の計量を手伝う", en: "Help him weigh a shipment" },
  "商人付了你 20 金币。": { ja: "商人が手間賃に 20 コインを払ってくれた。", en: "The merchant paid you 20 Coins." },
  "商人背着秤走远了。": { ja: "商人は天秤を背負い直し、遠くへ去っていった。", en: "Shouldering his scales, the merchant wandered off." },

  // 23. Magnet Ambush
  "伏击：磁力来袭": { ja: "奇襲：磁力（マグネティックフォース）飛来", en: "Ambush: Incoming Magnetic Force" },
  "一道光落在你面前。一名赏金猎人用「磁力」追了过来。": {
    ja: "ひと筋の光が目の前へ降り立った。賞金稼ぎが「磁力」で追ってきたのだ。",
    en: "A flash of light lands right in front of you—a bounty hunter has tracked you with \"Magnetic Force.\"",
  },
  "迎战": { ja: "迎え撃つ", en: "Stand & Fight" },
  "你摸出咒语卡，对峙开始。": { ja: "呪文カードに手をかけ、対峙が始まった。", en: "You drew your Spell Cards—the standoff begins." },
  "交出 20 金币了事": { ja: "20 コインを渡して見逃してもらう", en: "Hand over 20 Coins to settle it" },
  "他掂了掂钱袋，飞走了。": { ja: "男は財布の重みを確かめ、空へ飛び去った。", en: "He weighed the Coins in his palm and flew off." },
  "施放「左迁」把他送走": { ja: "「左遷（レルゲイト）」で吹き飛ばす", en: "Cast \"Relegate\" to send him packing" },
  "他被送到岛上某处，掉下了 15 金币。": {
    ja: "男は島のどこかへ飛ばされ、足元に 15 コインが残った。",
    en: "He vanished to somewhere else on the island, leaving 15 Coins behind.",
  },

  // 24. Bubble Horse
  "浅滩泡泡马": { ja: "浅瀬のバブルホース", en: "Shoal Bubble Horse" },
  "浅滩上一匹泡泡马吐着红白两色的泡泡。泡泡在哪边破，它就往反方向跑。": {
    ja: "浅瀬でバブルホースが紅白の泡を吐いている。泡が割れた側とは逆方向へ跳ねる習性だ。",
    en: "A Bubble Horse blows red and white bubbles along the shallows—pop a bubble on one side, and it bolts the opposite way.",
  },
  "弹石子戳红泡，赶它进围栏": { ja: "小石で赤い泡を割り、柵へ追い込む", en: "Flick pebbles at the red bubbles to herd it in" },
  "泡泡马一头冲进了围栏。": { ja: "バブルホースは勢いよく柵の中へ飛び込んだ。", en: "The Bubble Horse charged straight into the corral!" },
  "它冲进了芦苇丛。": { ja: "葦の茂みの奥へ駆け込んでしまった。", en: "It bolted deep into the reeds." },
  "放念气震白泡，引它去渡口": { ja: "オーラで白い泡を割り、渡し場へ誘導する", en: "Burst the white bubbles with Nen to guide it to the ferry" },
  "船夫谢你帮忙，付了 20 金币，还告诉你一条线索。": {
    ja: "船頭がお礼に 20 コインをくれ、さらに手がかりも1つ教えてくれた。",
    en: "Grateful for the assist, the ferryman paid you 20 Coins and shared a clue.",
  },

  // 25. Rock Field
  "岩石地带": { ja: "岩石地帯", en: "The Boulder Slope" },
  "碎石坡上散落着几百块石头。据说其中几块底下压着卡片。": {
    ja: "岩場に何百もの石が転がっている。そのうちのいくつかの下にカードが隠れているらしい。",
    en: "Hundreds of stones litter the rocky slope. Rumor has it a few hide cards underneath.",
  },
  "随手翻几块": { ja: "手近な石をいくつかめくる", en: "Flip over a few stones" },
  "石头底下压着一张卡。": { ja: "石の下からカードが 1 枚出てきた。", en: "A card lay tucked beneath the stone!" },
  "翻了半天，只捡到一块「石头」。": { ja: "散々ひっくり返して見つけたのは「石」だけだった。", en: "After all that flipping, all you found was a \"Rock.\"" },
  "花 25 金币雇人一起翻": { ja: "25 コインで人手を雇い一気に探す", en: "Spend 25 Coins to hire help lifting boulders" },
  "众人合力翻开大石，底下是一张好卡。": {
    ja: "皆で力を合わせて大岩を退けると、下から掘り出し物のカードが現れた。",
    en: "Together you heaved a massive boulder aside—and found a fine card beneath.",
  },
  "施放「透视」看穿岩层": { ja: "「透視（フルラスコピー）」で岩場を見通す", en: "Cast \"Fluoroscopy\" to scan the rocks" },
  "你一眼看到了最深处那张卡。": { ja: "一番奥に潜んでいたカードを一目で見抜いた。", en: "You spotted the deepest hidden card in an instant." },

  // 26. Lost Rookie
  "迷路的新手玩家": { ja: "道に迷った初心者プレイヤー", en: "Lost Rookie Player" },
  "一个刚登岛的新手抱着书发呆：咒语卡到底去哪里买？": {
    ja: "入島したばかりの初心者がバインダーを抱えて途方に暮れている。「呪文カードってどこで買えるんですか？」",
    en: "A brand-new player clutches their binder, looking lost: \"Where on earth do you buy Spell Cards?\"",
  },
  "带他去玛莎多拉": { ja: "マサドラまで案内する", en: "Guide them to Masadora" },
  "他买到第一包咒语，分了你一张。": { ja: "初めての呪文パックを買ったお礼に、1枚分けてくれた。", en: "They bought their first Spell Pack and shared a card with you." },
  "教他怎么用「防壁」": { ja: "「防壁」の使い方を教える", en: "Teach them how to use \"Defensive Wall\"" },
  "他塞给你 10 金币学费。": { ja: "授業料だと言って 10 コインを握らせてくれた。", en: "They pressed 10 Coins into your hand as tuition." },
  "不理他": { ja: "放っておく", en: "Ignore them" },
  "你从他身边走了过去。": { ja: "そのまま脇を通り過ぎた。", en: "You walked right past." },

  // 27. Cursed Statue of Lady Luck
  "幸运女神的诅咒雕像": { ja: "幸運の女神の呪い像", en: "Cursed Statue of Lady Luck" },
  "路边立着一尊幸运女神像。底座刻着：摸我者，福祸各半。": {
    ja: "道端に幸運の女神像が佇んでいる。台座には「我に触れし者、吉凶は半々」と刻まれている。",
    en: "A statue of Lady Luck stands beside the road. Its plinth reads: \"Who touches me shares half blessing, half bane.\"",
  },
  "伸手摸一下": { ja: "そっと触れてみる", en: "Reach out and touch it" },
  "神像泛起金光，30 金币从底座滚了出来。": {
    ja: "像が黄金色に輝き、台座から 30 コインが転がり出た。",
    en: "Golden light washed over the statue as 30 Coins rolled from its base.",
  },
  "一阵寒意袭来，奇运散去了一些。": { ja: "背筋に冷気が走り、奇運が少し霧散した。", en: "A sudden chill swept over you, draining some of your Luck." },
  "施放「净化」后再摸": { ja: "「浄化（ピュリファイ）」で祓ってから触れる", en: "Cast \"Purify\" before touching it" },
  "诅咒被洗去，神像只留下祝福。": { ja: "呪いが清められ、女神像は祝福だけをもたらした。", en: "With the curse cleansed, only the statue's blessing remained." },
  "绕开它": { ja: "触れずに迂回する", en: "Steer clear of it" },
  "你没有碰那尊雕像。": { ja: "その像には触れず立ち去った。", en: "You left the statue untouched." },

  // Event engine errors & fallbacks (spell-engine.js)
  "没有可以前往的地方": { ja: "移動できる場所がありません", en: "No destinations available" },
  "进洞前没有留下记号": { ja: "洞窟へ入る前に目印を付けていません", en: "You didn't leave markings before entering" },
  "条件未满足": { ja: "条件を満たしていません", en: "Requirement not met" },
  "金币不足": { ja: "コインが足りません", en: "Not enough Coins" },
  "已持有这件信物": { ja: "この遺物はすでに所持しています", en: "You already hold this Relic" },
  "游魂枕护住了你，没有任何损失。": {
    ja: "遊魂枕があなたを守り、損失を一切受けなかった。",
    en: "Poltergeist Pillow protected you—zero loss suffered.",
  },
  "岛屿奇遇": { ja: "島の奇遇", en: "Island Encounter" },
  "眼下没有进行中的事件": { ja: "現在進行中のイベントはありません", en: "No active event right now" },
  "这个事件已经消失了": { ja: "このイベントはすでに終了しました", en: "This event has already vanished" },
  "你见好就收、稳妥绕开正面冲突，顺路拾得 8 金币。": {
    ja: "無理せず正面衝突を避けて迂回し、道すがら 8 コインを拾った。",
    en: "You wisely bypassed the clash and picked up 8 Coins along the way.",
  },
  "没有这个选项": { ja: "その選択肢はありません", en: "Invalid choice" },

  /* ====================================================================== */
  /* 7. Journey Relics (5) & Fickle Genie (015)                             */
  /* ====================================================================== */
  "金粉袋子": { ja: "金粉袋", en: "Gold Dust Pouch" },
  "绝兹绝拉悬赏令": { ja: "ツェズゲラの懸賞令", en: "Tsezguerra's Bounty" },
  "再赢 3 场对决，兑现 200 金币与稀有包券": {
    ja: "デュエルに 3 勝すると 200 コインとレアパック券を獲得",
    en: "Win 3 duels to claim 200 Coins and a Rare Pack Voucher",
  },
  "比司吉修行笔记": { ja: "ビスケの修行ノート", en: "Bisky's Training Notes" },
  "接下来 5 次照料秘宝，Book! 成长卡基础经验 +2": {
    ja: "次の 5 回の秘宝お手入れで、Book! 成長カードの経験値 +2",
    en: "Next 5 Book! harvests grant +2 EXP to growth cards",
  },
  "封坛生酒券": { ja: "封緘生酒券", en: "Sealed Wine Claim" },
  "再拆 8 包后开封，按返奖额度最多获得 260 金币": {
    ja: "あと 8 パック開封で解禁、還元枠に応じ最大 260 コイン獲得",
    en: "Unseals after 8 pack openings for up to 260 Coins (subject to return cap)",
  },
  "生命之音倒计时": { ja: "命の音カウントダウン", en: "Countdown Timer" },
  "4 包内赢 1 场对决或施放「净化」拆弹，否则爆炸": {
    ja: "4 パック以内にデュエル 1 勝か「浄化」で解除しないと爆発",
    en: "Win 1 duel or cast \"Purify\" within 4 packs to defuse—or it detonates",
  },
  "比司吉的修行笔记练完了。": { ja: "ビスケの修行ノートをすべて修了した。", en: "Finished practicing Bisky's Training Notes." },
  "照着修行笔记练习，成长卡基础经验 +2。": {
    ja: "修行ノートに沿って稽古し、成長カードの経験値 +2。",
    en: "Trained with Bisky's notes: growth card EXP +2.",
  },
  "悬赏令兑现：200 金币与稀有包券。": {
    ja: "懸賞令を達成：200 コインとレアパック券を獲得。",
    en: "Bounty claimed: 200 Coins and a Rare Pack Voucher.",
  },
  "完胜的念压震散了念弹，生命之音解除。": {
    ja: "完勝のオーラが念爆弾を吹き飛ばし、命の音が解除された。",
    en: "Your overwhelming victory shattered the Nen bomb—Countdown defused.",
  },
  "需要信物「金粉袋子」": { ja: "遺物「金粉袋」が必要です", en: "Requires the \"Gold Dust Pouch\" Relic" },
  "这张卡不能分解": { ja: "このカードは分解できません", en: "This card cannot be salvaged" },
  "分解数量无效": { ja: "分解枚数が無効です", en: "Invalid salvage quantity" },
  "至少要保留 1 张": { ja: "最低 1 枚は手元に残す必要があります", en: "You must keep at least 1 copy" },
  "没有可许的愿望了": { ja: "残りの願いがありません", en: "No wishes remaining" },
  "魔神变出一张全幅包券。": { ja: "魔人がフルアートパック券を 1 枚出現させた。", en: "The Genie conjured a Full Art Pack Voucher." },
  "魔神变出一张稀有包券。": { ja: "魔人がレアパック券を 1 枚出現させた。", en: "The Genie conjured a Rare Pack Voucher." },
  "请选择一张卡和一条已装备的词条": { ja: "カードと装備中の特性を 1 つ選択してください", en: "Select a card and an equipped affix" },
  "这条词条没有装备在这张卡上": { ja: "その特性はこのカードに装備されていません", en: "That affix is not equipped on this card" },
  "这条词条已是最高阶": { ja: "その特性はすでに最高ランクです", en: "That affix is already at maximum rank" },
  "请选择一个愿望": { ja: "願いを 1 つ選択してください", en: "Please choose a wish" },

  /* ====================================================================== */
  /* 8. Adventure Actions, Pack Gates, Hidden Easter Eggs & GM Toys         */
  /* ====================================================================== */
  "卡牌数量不足": { ja: "カードの所持枚数が足りません", en: "Not enough copies of this card" },
  "对决武装生效中": { ja: "デュエル装備が発動中", en: "Duel armament active" },
  " 且 ": { ja: " かつ ", en: " and " },
  " 或 ": { ja: " または ", en: " or " },
  "这款卡包还没有解锁": { ja: "このパックはまだ解放されていません", en: "This pack is not unlocked yet" },
  "已集齐当前可获得的立体全幅。": {
    ja: "現在入手可能な立体フルアートをすべてコンプリートしました。",
    en: "You've collected every currently available 3D Full Art card.",
  },
  "014 断缘之剪挡住了剩余的立体全幅，请先复原一张卡。": {
    ja: "014 縁切り鋏が残りの立体フルアートを遮っています。先にカードを 1 枚復元してください。",
    en: "014 Connection Severing Scissors is blocking the remaining 3D Full Art cards—restore a card first.",
  },
  "这款全幅卡包暂时没有可用卡牌": {
    ja: "このフルアートパックに排出可能なカードがありません",
    en: "No cards are currently available in this Full Art pack",
  },
  "全幅异画图鉴已收齐，暂无新的全幅异画可开": {
    ja: "フルアート図鑑はコンプリート済みのため、新規排出はありません",
    en: "Your Full Art Binder is complete—no new Full Art cards remain",
  },
  "014 断缘之剪挡住了剩余的全幅异画，请先复原一张卡": {
    ja: "014 縁切り鋏が残りのフルアートを遮っています。先にカードを 1 枚復元してください",
    en: "014 Connection Severing Scissors is blocking the remaining Full Art cards—restore a card first",
  },
  "卡包价格或赠包数量已变化，请重新选包。": {
    ja: "パック価格または無料券の枚数が変わりました。もう一度選択してください。",
    en: "Pack price or free voucher count has changed—please select the pack again.",
  },
  "金币不够买这包": { ja: "このパックを買うコインが足りません", en: "Not enough Coins for this pack" },
  "暂无可获得的立体全幅。": { ja: "入手可能な立体フルアートが現在ありません。", en: "No 3D Full Art cards are currently available." },
  "费洛蒙剂": { ja: "フェロモン剤", en: "Pheromones" },
  "叠张效果": { ja: "追加ドロー効果", en: "Extra Draw Bonus" },
  "演员之蛋": { ja: "大俳優の卵", en: "Fledgling Actor" },
  "额外开卡增益": { ja: "追加開封ブースト", en: "Extra Pull Boost" },
  "这款卡包暂时无法打开": { ja: "このパックは現在開封できません", en: "This pack cannot be opened right now" },
  "请选择照片并填写 1 至 8 个字的玩家名。": {
    ja: "写真を選び、1〜8文字のプレイヤー名を入力してください。",
    en: "Please choose a portrait and enter a player name of 1 to 8 characters.",
  },
  "这份存档已经登岛。": { ja: "このセーブはすでに上陸済みです。", en: "This save has already arrived on the island." },
  "通行证已签发，请核对证件。": { ja: "通行証は発行済みです。内容をご確認ください。", en: "Island Pass already issued—please verify your credentials." },
  "把金库卡放进 Book! 才会攒钱": {
    ja: "金庫カードを Book! に配置するとコインが貯まります",
    en: "Place a vault card into Book! to accumulate Coins",
  },
  "没有这张卡": { ja: "そのカードは存在しません", en: "Card not found" },
  "把断缘之剪放进 Book! 才能剪": {
    ja: "縁切り鋏を Book! に配置するとカットできます",
    en: "Place Connection Severing Scissors in Book! to sever cards",
  },
  "剪位已满，先复原一张": { ja: "カット枠がいっぱいです。先に 1 枚復元してください", en: "Sever slots are full—restore a card first" },
  "只能剪常规卡": { ja: "カットできるのは通常カードのみです", en: "Only regular cards can be severed" },
  "愿望软垫只能垫在已收录的【生物】卡牌下方": {
    ja: "コネクッションは収録済みの【生物】カードの下にしか敷けません",
    en: "Favor Cushion can only be placed beneath an owned [Creature] card",
  },
  "本轮返奖，余款已保留": { ja: "今サイクル還元分・残額は保持", en: "Cycle return paid; remainder preserved" },
  "隐藏彩蛋：「生病的村民」痊愈为「健康的村民」+25 金币": {
    ja: "隠しイベント：「病気の村人」が「元気な村人」に全快 +25 コイン",
    en: "Hidden Secret: \"Sick Villagers\" healed into \"Healthy Villagers\" +25 Coins",
  },
  " · 隐藏彩蛋：「生病的村民」痊愈为「健康的村民」+25 金币": {
    ja: " · 隠しイベント：「病気の村人」が「元気な村人」に全快 +25 コイン",
    en: " · Hidden Secret: \"Sick Villagers\" healed into \"Healthy Villagers\" +25 Coins",
  },
  " · 指定包券 ×1": { ja: " · 指定ポケットパック券 ×1", en: " · Specified Pack Voucher ×1" },
  "指定包券 ×1": { ja: "指定ポケットパック券 ×1", en: "Specified Pack Voucher ×1" },
  "尚未拥有「163 生病的村民」": { ja: "「163 病気の村人」をまだ所持していません", en: "You don't own \"163 Sick Villagers\" yet" },
  "这位村民早已康复如初": { ja: "この村人はすでに元気になっています", en: "These villagers have already recovered" },
  "需要拥有「017 大天使的气息」": { ja: "「017 大天使の息吹」の所持が必要です", en: "Requires \"017 Angel's Breath\"" },
  "需要拥有「084 圣骑士的首饰」": { ja: "「084 聖騎士の首飾り」の所持が必要です", en: "Requires \"084 Paladin's Necklace\"" },
  "需要一张可用的「1034 净化」咒语卡": {
    ja: "使用可能な「1034 浄化（ピュリファイ）」が 1 枚必要です",
    en: "Requires an available \"1034 Purify\" Spell Card",
  },
  "还缺少能够驱散怪疾的卡牌或咒语": {
    ja: "奇病を祓えるカードまたは呪文が足りません",
    en: "Missing a card or spell capable of curing the illness",
  },
  "大天使的气息": { ja: "大天使の息吹", en: "Angel's Breath" },
  "圣骑士的首饰": { ja: "聖騎士の首飾り", en: "Paladin's Necklace" },
  "还找不到需要加注汽油的载具": { ja: "ガソリンを注ぐ乗り物がまだ見つかりません", en: "No vehicle found that needs Gasoline" },
  "背包里没有多余的「14170 汽油」": { ja: "手元に使える「14170 ガソリン」がありません", en: "No \"14170 Gasoline\" left in your pack" },
  "隐藏奇遇触发！将「14170 汽油」注入「091 模型王」，一比一跑车引擎轰鸣全开，岛屿旅途进度直冲 +200！": {
    ja: "隠し奇遇が発動！「14170 ガソリン」を「091 プラキング」へ注ぐと原寸大スポーツカーのエンジンが咆哮し、島巡り進行 +200！",
    en: "Hidden Secret triggered! Pouring \"14170 Gasoline\" into \"091 Plastic King\" fires up a full-scale sports car—Island Journey +200!",
  },
  "尚未拥有「100 空白岛屿地图」": { ja: "「100 島の地図（白紙）」をまだ所持していません", en: "You don't own \"100 Map of the Island (empty)\" yet" },
  "这张地图早已绘制完成": { ja: "この地図はすでに完成しています", en: "This map is already complete" },
  "隐藏奇遇完成！走遍八处岛屿后，空白羊皮纸终于绘成「101 详细岛屿地图」，并附赠 1 张免费卡包券！": {
    ja: "隠し奇遇達成！八度の島巡りを経て白紙の羊皮紙が「101 島の地図（完成）」へと書き上がり、無料パック券を 1 枚獲得！",
    en: "Hidden Secret complete! After eight island journeys, the blank parchment became \"101 Map of the Island (detailed)\" with 1 free Pack Voucher!",
  },
  "需要同时拥有「1217 加路加打」与「008 不可思议之池」": {
    ja: "「1217 ガルガイダー」と「008 不思議ヶ池」の両方が必要です",
    en: "Requires both \"1217 Galgaida\" and \"008 Mystery Pond\"",
  },
  "隐藏奇遇触发！「1217 加路加打」跃入「008 不可思议之池」激起银色水花！以后每次捕捞永久享 ×1.25 金币加成，并获发现礼 +15 金币！": {
    ja: "隠し奇遇が発動！「1217 ガルガイダー」が「008 不思議ヶ池」へ飛び込み銀色の水しぶきを上げた！以後、漁のコインが永久 ×1.25、発見報酬 +15 コイン！",
    en: "Hidden Secret triggered! \"1217 Galgaida\" leaped into \"008 Mystery Pond\" in a silver splash—permanent ×1.25 fishing Coins plus +15 Coins discovery gift!",
  },
  "「1217 加路加打」在「008 不可思议之池」里悠然游弋，每次捕捞持续享受 ×1.25 金币加成。": {
    ja: "「1217 ガルガイダー」が「008 不思議ヶ池」を優雅に泳いでおり、毎回の漁に ×1.25 コインボーナスが持続中。",
    en: "\"1217 Galgaida\" glides through \"008 Mystery Pond,\" granting a lasting ×1.25 Coin bonus on every haul.",
  },
  "需要同时拥有「金粉少女护卫」与「046 金粉少女」": {
    ja: "「金粉少女の護衛」と「046 金粉少女」の両方が必要です",
    en: "Requires both \"Gold Dust Girl Guard\" and \"046 Gold Dust Girl\"",
  },
  "隐藏奇遇触发！护卫已就位守护「046 金粉少女」，以后每次擦金星永久享 ×1.2 金币加成，并获发现礼 +15 金币！": {
    ja: "隠し奇遇が発動！護衛が「046 金粉少女」の傍らに着任し、以後ずっと金粉採取コイン ×1.2、発見報酬 +15 コイン！",
    en: "Hidden Secret triggered! The guard is now watching over \"046 Gold Dust Girl\"—permanent ×1.2 gold-dust Coins plus +15 Coins discovery gift!",
  },
  "护卫正尽职守候在「046 金粉少女」身旁，每次擦金星持续享受 ×1.2 金币加成。": {
    ja: "護衛が「046 金粉少女」を献身的に警護しており、金粉採取の ×1.2 コインボーナスが持続中。",
    en: "The guard stands vigil beside \"046 Gold Dust Girl,\" granting a lasting ×1.2 Coin bonus on every harvest.",
  },
  "需要同时拥有「21449 石头」与「1008 交换」": {
    ja: "「21449 石」と「1008 交換（トレード）」の両方が必要です",
    en: "Requires both \"21449 Rock\" and \"1008 Trade\"",
  },
  "隐藏奇遇触发！你把「21449 石头」悄悄藏在口袋表层：对决施放「1008 交换」时优先充当诱饵，对手偷牌时还会顺走石头气得愣住 1 回合！（发现礼 +10 金币）": {
    ja: "隠し奇遇が発動！「21449 石」をポケットの一番上へ忍ばせた。デュエルで「1008 交換」の囮になり、相手が盗むと石を掴まされ 1 ターン硬直！（発見報酬 +10 コイン）",
    en: "Hidden Secret triggered! You tucked \"21449 Rock\" at the top of your pouch—it serves as decoy bait for \"1008 Trade\" and stuns thieves for 1 turn! (Discovery gift +10 Coins)",
  },
  "「21449 石头」正稳稳躺在口袋最外层，随时准备在对决里给偷牌客一个惊喜。": {
    ja: "「21449 石」がポケットの一番上で待機中。デュエルで泥棒にサプライズを贈る準備は万端だ。",
    en: "\"21449 Rock\" sits neatly at the top of your pouch, ready to surprise card thieves in duels.",
  },
  "未知的隐藏奇遇": { ja: "不明な隠し奇遇です", en: "Unknown hidden secret" },
  "该 GM 暗域彩蛋尚未解锁": { ja: "このGM隠しカードはまだ解放されていません", en: "This hidden GM secret has not been unlocked yet" },
  "秩序发动：岛屿旅途事件进度瞬间蓄满！": {
    ja: "秩序（デバッグ）発動：島巡りイベントゲージが一気に満タンになった！",
    en: "Debug activated: Island Journey gauge instantly filled to 100%!",
  },
  "排除解除：所有岛屿负面奇遇恢复常态。": {
    ja: "排除（エリミネート）解除：島のマイナス奇遇がすべて通常に戻った。",
    en: "Eliminate lifted: all negative island encounters restored to normal.",
  },
  "排除发动：已将恶劣负面遭遇移出岛屿奇遇池！": {
    ja: "排除（エリミネート）発動：厄介なマイナス遭遇を島巡りプールから除外した！",
    en: "Eliminate activated: harsh negative encounters have been removed from the island pool!",
  },
  "GM 暗域特权已响应。": { ja: "GM隠し特権が応答した。", en: "GM Secret privilege acknowledged." },
  "金币不够": { ja: "コインが足りません", en: "Not enough Coins" },
  "Book! 同名卡牌最多放置 1 张。": { ja: "Book! に同名カードは最大 1 枚までです。", en: "At most 1 copy of each card can be placed in Book!." },
  "这张卡不能放进 Book!": { ja: "このカードは Book! に入れられません", en: "This card cannot be placed in Book!" },
  "Book! 页数不够": { ja: "Book! のページ数が足りません", en: "Not enough Book! pages" },
  "这条词条还没有解锁": { ja: "この特性はまだ解放されていません", en: "This affix has not been unlocked yet" },
  "超过可装备副词条槽上限": { ja: "装備可能なサブ特性スロット上限を超えています", en: "Exceeds max equipped sub-affix slots" },
  "看准对方卡页亮牌夺卡！": { ja: "相手のポケットを見極めてカードを奪い取れ！", en: "Read their pouch and seize their cards!" },

  /* ====================================================================== */
  /* 9. 8-Chapter Main Story & Dynamic 3-State Encounters (event-engine.ts) */
  /* ====================================================================== */
  // Chapter 1
  "荒野林间的奇兽足迹": { ja: "荒野の森の奇獣の足跡", en: "Creature Tracks in the Wilds" },
  "旅途第一章 · 林间相遇": { ja: "旅の第1章 · 森の出会い", en: "Chapter 1 · Woodland Encounter" },
  "收录 7 种非咒语卡且照料秘宝 1 次触发": {
    ja: "呪文以外のカードを 7 種収録し、秘宝を 1 回お手入れで発生",
    en: "Collect 7 non-spell cards and tend a Book! treasure once",
  },
  "沿着溪边湿润的足印前行，你偶遇在灌木间嬉戏的掌上奇兽群。林间向导送你一袋旅途盘缠，叮嘱你回玛莎多拉的魔法商店挑些新包。": {
    ja: "小川沿いの湿った足跡を辿ると、茂みで戯れる手乗り奇獣の群れに出会った。森の案内人から旅費の小袋を貰い、マサドラの魔法ショップで新パックを選ぶよう勧められた。",
    en: "Following damp tracks along the creek, you spot miniature creatures playing in the brush. A woodland guide hands you a pouch of travel Coins and urges you to browse Masadora's Magic Shop.",
  },
  "获赠 +25 金币": { ja: "+25 コインを獲得", en: "Received +25 Coins" },

  // Chapter 2
  "玛莎多拉咒语书摊": { ja: "マサドラの呪文露店", en: "Masadora Spell Stall" },
  "旅途第二章 · 解锁咒语包": { ja: "旅の第2章 · スペルパック解放", en: "Chapter 2 · Spell Pack Unlocked" },
  "咒语包": { ja: "スペルパック", en: "Spell Pack" },
  "完成第 1 章，收录 10 种非咒语卡且照料秘宝 2 次": {
    ja: "第1章クリア、呪文以外 10 種収録、秘宝お手入れ 2 回",
    en: "Finish Ch. 1, collect 10 non-spell cards, and tend treasures 2 times",
  },
  "拐角处的老魔导士掀开绒布，亮出闪烁念光的咒语卡匣：「想要在岛上抢占先机，先拆开你的第一包咒语卡吧！」": {
    ja: "街角の老魔導士がビロード布をめくり、念の光が瞬く呪文箱を見せた。「この島で先手を取りたければ、まずは最初の呪文パックを開けてみなさい！」",
    en: "An old mage on the corner lifts a velvet cloth to reveal a glowing Spell Card chest: \"To seize the upper hand on this island, rip open your first Spell Pack!\"",
  },
  "解锁「咒语包」并获赠咒语包券 ×1（首包必含念视+强夺+同行）": {
    ja: "「スペルパック」解放＆スペルパック券 ×1 獲得（初回は念視＋強奪＋同行が確定）",
    en: "Unlocked \"Spell Pack\" + Spell Pack Voucher ×1 (1st pack guarantees Clairvoyance, Mug & Accompany)",
  },

  // Chapter 3
  "多利亚斯的奇运酒馆": { ja: "ドリアスの奇運酒場", en: "Dorias Fortune Tavern" },
  "旅途第三章 · 解锁奇运包": { ja: "旅の第3章 · フォーチュンパック解放", en: "Chapter 3 · Fortune Pack Unlocked" },
  "奇运包": { ja: "フォーチュンパック", en: "Fortune Pack" },
  "完成第 2 章，累计购包 180 金币且秘宝产出 90 金币": {
    ja: "第2章クリア、パック購入累計 180 コイン、秘宝産出 90 コイン",
    en: "Finish Ch. 2, spend 180 Coins on packs, and earn 90 Coins from Book! treasures",
  },
  "悬赏都市多利亚斯的霓虹亮起，桌上的黑曜石二十面骰叮当作响。掌柜向你开放了汇集命运秘宝的【奇运包】！": {
    ja: "懸賞都市ドリアスのネオンが灯り、卓上の黒曜石二十面ダイスが鳴り響く。店主が運命の秘宝を集めた【フォーチュンパック】を解禁してくれた！",
    en: "The neon lights of Prize City Dorias flicker to life as an obsidian twenty-sided die clatters on the felt. The proprietor opens the fate-laden [Fortune Pack] for you!",
  },
  "解锁「奇运包」并获赠奇运包券 ×1": {
    ja: "「フォーチュンパック」解放＆フォーチュンパック券 ×1 獲得",
    en: "Unlocked \"Fortune Pack\" + Fortune Pack Voucher ×1",
  },

  // Chapter 4
  "集卡书的念力共鸣": { ja: "集カード帳の念共鳴", en: "Nen Resonance of the Binder" },
  "旅途第四章 · Book! 扩至 4 页": { ja: "旅の第4章 · Book! が 4 ページに拡張", en: "Chapter 4 · Book! Expands to 4 Pages" },
  "完成第 3 章且收录 22 种非咒语卡": {
    ja: "第3章クリア、呪文以外のカードを 22 種収録",
    en: "Finish Ch. 3 and collect 22 non-spell cards",
  },
  "随着藏卡日渐丰盈，手中的集卡书发出清脆金鸣，全新的第 4 页出战卡槽在光芒中展开！": {
    ja: "コレクションが充実するにつれ、手元の集カード帳が澄んだ金色の音色を響かせ、新たな第4ページが光の中に開かれた！",
    en: "As your collection swells, your binder chimes with crisp golden resonance—a brand-new 4th Book! page unfolds in light!",
  },
  "Book! 扩至 4 页，获赠 +40 金币": {
    ja: "Book! が 4 ページに拡張、+40 コインを獲得",
    en: "Book! expanded to 4 pages, +40 Coins",
  },

  // Chapter 5
  "指定口袋密室线索": { ja: "指定ポケット密室の手がかり", en: "Clue to the Specified Vault" },
  "旅途第五章 · 解锁指定包": { ja: "旅の第5章 · 指定ポケットパック解放", en: "Chapter 5 · Specified Pack Unlocked" },
  "指定包": { ja: "指定ポケットパック", en: "Specified Pack" },
  "完成第 4 章，拥有 20 种指定卡且完成 10 次岛屿旅途": {
    ja: "第4章クリア、指定カード 20 種所持、島巡り 10 回達成",
    en: "Finish Ch. 4, own 20 Specified cards, and complete 10 Island Journeys",
  },
  "你在旧石碑背面拓下了指定口袋秘宝的分布图。玛莎多拉柜台随之为你解锁了纯净的【指定包】货架！": {
    ja: "古い石碑の裏から指定ポケット秘宝の分布図を写し取った。マサドラのカウンターに純粋な【指定ポケットパック】の棚が解放された！",
    en: "On the back of a weathered stele you rubbed a map of Specified Slot relics. Masadora's counter now unlocks the pure [Specified Pack] shelf for you!",
  },
  "解锁「指定包」并获赠指定包券 ×1": {
    ja: "「指定ポケットパック」解放＆指定ポケットパック券 ×1 獲得",
    en: "Unlocked \"Specified Pack\" + Specified Pack Voucher ×1",
  },

  // Chapter 6
  "寿富拉比的珍品展": { ja: "ソフラビの珍品展示会", en: "Soufrabi Rare Exhibition" },
  "旅途第六章 · 解锁稀有包": { ja: "旅の第6章 · レアパック解放", en: "Chapter 6 · Rare Pack Unlocked" },
  "稀有包": { ja: "レアパック", en: "Rare Pack" },
  "海风吹拂港城寿富拉比，你在海滨鉴宝会上赢得席位，受邀踏入只陈列 A/S/SS 珍品的【稀有包】贵宾区！": {
    ja: "潮風の吹く港町ソフラビ。海辺の鑑定会で席を勝ち取り、A/S/SS ランクの逸品だけを並べた【レアパック】VIP区画へ招かれた！",
    en: "Sea breezes sweep port town Soufrabi. Winning a seat at the seaside appraisal, you're invited into the VIP [Rare Pack] lounge showcasing only Rank A/S/SS treasures!",
  },
  "解锁「稀有包」并获赠稀有包券 ×1": {
    ja: "「レアパック」解放＆レアパック券 ×1 獲得",
    en: "Unlocked \"Rare Pack\" + Rare Pack Voucher ×1",
  },

  // Chapter 7
  "老猎人的三连秘契": { ja: "老ハンターの三連秘契約", en: "The Veteran Hunter's Trio Pact" },
  "旅途第七章 · Book! 扩至 5 页 & 解锁指定三连": {
    ja: "旅の第7章 · Book! 5 ページ拡張＆指定3連解放",
    en: "Chapter 7 · Book! 5 Pages & Specified Trio",
  },
  "指定三连": { ja: "指定ポケット3連パック", en: "Specified Trio" },
  "资深猎人将编组手记与金封【指定三连】特许令一并相赠——Book! 扩至第 5 页，并可一次连开三张指定卡！": {
    ja: "歴戦のハンターから編成手記と金封【指定ポケット3連】の特許状を授かった——Book! が 5 ページへ拡張し、指定カードを一度に 3 枚連続開封できる！",
    en: "A seasoned Hunter presents you his deck journal and a gold-sealed [Specified Trio] charter—Book! expands to 5 pages, and you can pull three Specified cards at once!",
  },
  "Book! 扩至 5 页，解锁「指定三连」并获赠指定三连券 ×1": {
    ja: "Book! 5 ページ拡張、「指定ポケット3連パック」解放＆指定3連券 ×1 獲得",
    en: "Book! expanded to 5 pages, unlocked \"Specified Trio\" + Specified Trio Voucher ×1",
  },

  // Chapter 8 (Finale)
  "全幅星辉殿堂": { ja: "フルアート星輝の殿堂", en: "Starlight Full Art Sanctuary" },
  "旅途终章 · Book! 扩至 6 页 & 解锁全幅包": {
    ja: "旅の終章 · Book! 6 ページ拡張＆フルアートパック解放",
    en: "Final Chapter · Book! 6 Pages & Full Art Pack",
  },
  "全幅包": { ja: "フルアートパック", en: "Full Art Pack" },
  "岛屿中央的星辉高塔为你敞开大门，珍稀的全幅异画在穹顶下流光溢彩——Book! 扩至第 6 页，【全幅包】正式开放！": {
    ja: "島の中央にそびえる星輝の塔が扉を開いた。ドームの下で希少なフルアートが光彩を放つ——Book! が 6 ページへ拡張し、【フルアートパック】が正式解禁！",
    en: "The Starlight Spire at the island's heart opens its gates as gleaming Full Art cards shimmer beneath the dome—Book! expands to 6 pages and [Full Art Pack] is now open!",
  },
  "Book! 扩至 6 页，解锁「全幅包」并获赠全幅包券 ×1": {
    ja: "Book! 6 ページ拡張、「フルアートパック」解放＆フルアートパック券 ×1 獲得",
    en: "Book! expanded to 6 pages, unlocked \"Full Art Pack\" + Full Art Pack Voucher ×1",
  },

  // Dynamic Fortunes, Twists, Castle Quiz, TV Previews
  "玛莎多拉流动货郎": { ja: "マサドラの行商人", en: "Masadora Peddler" },
  "路边热心的货郎见你是认真集卡的猎人，慷慨送上旅途盘缠与补给。": {
    ja: "道端の親切な行商人が熱心なカード収集家と見込み、旅費と補給を気前よく差し出してくれた。",
    en: "A friendly roadside peddler admires your dedication and shares travel Coins and supplies.",
  },
  "迷路的商会信使": { ja: "道に迷った商会の使者", en: "Lost Guild Courier" },
  "你替商会信使指明了前往寿富拉比的近路，他递来一张基础包券致谢。": {
    ja: "商会の使者にソフラビへの近道を教えると、お礼にベーシックパック券を 1 枚くれた。",
    en: "You showed a guild courier the shortcut to Soufrabi, earning a Basic Pack Voucher in thanks.",
  },
  "遗落的咒语皮囊": { ja: "置き忘れの呪文ポーチ", en: "Forgotten Spell Pouch" },
  "你在溪滩礁石缝中捡到一只无主皮囊，里面完好收着两张实用咒语卡！": {
    ja: "川原の岩陰で持ち主不明の革袋を拾った。中には実用的な呪文カードが 2 枚きれいに収まっている！",
    en: "Wedged between riverbank rocks you found an unclaimed leather pouch holding two handy Spell Cards!",
  },
  "林间药师的赠礼": { ja: "森の薬師の贈り物", en: "Woodland Apothecary's Gift" },
  "偶遇摆摊的岛屿药师，她见你行囊轻盈，笑吟吟送上一份便携消耗珍品。": {
    ja: "露店を広げる島の薬師と出会い、軽装のあなたを見て微笑みながら携帯用の消耗珍品を贈ってくれた。",
    en: "You met a traveling island apothecary who smiled at your light pack and gifted you a handy consumable.",
  },
  "港城鉴宝红利": { ja: "港町の鑑定掘り出し物", en: "Port Town Appraisal Windfall" },
  "你在寿富拉比集市一眼挑中蒙尘古匣，转手便赚得一笔可观金币。": {
    ja: "ソフラビの市で埃を被った古箱を一目で見抜き、転売してまとまったコインを稼いだ。",
    en: "At Soufrabi's market you spotted a dusty antique box and flipped it for a tidy profit in Coins.",
  },
  "爱恶作剧的山猴": { ja: "いたずら好きな山猿", en: "Mischievous Mountain Monkey" },
  "调皮的小猴从树冠扑下来抢走了你几枚零钱——幸好口袋里的卡牌毫发无损。": {
    ja: "いたずら猿が樹上から飛び降り小銭をかすめ去った——幸いポケットのカードは無事だった。",
    en: "A cheeky monkey swooped down from the canopy and swiped a few Coins—thankfully your cards are unharmed.",
  },
  "迷雾森林的陷阱": { ja: "霧の森の罠", en: "Misty Forest Snare" },
  "林中白雾骤起，你在岔路踩中了旧猎人留下的绊脚阵，狼狈丢下些许盘缠脱身。": {
    ja: "森に濃い霧が立ち込め、分かれ道で昔のハンターの足止め罠にかかった。小銭を少し落として脱出した。",
    en: "Thick mist rolled in and you tripped an old Hunter's snare at the fork, dropping a few Coins getting free.",
  },
  "黑市赝品摊主": { ja: "闇市の偽物売り", en: "Black-Market Swindler" },
  "街角摊主向你兜售金光闪闪的神秘礼盒，付完定金才发觉只是空盒！": {
    ja: "街角の店主から金色の謎の箱を買わされたが、手付金を払った後で空箱だと気づいた！",
    en: "A corner hustler sold you a glittering mystery box—only after paying did you realize it was empty!",
  },
  "利梅罗城堡 · 支配者问答盛典": { ja: "リメイロ城 · 支配者クイズ祝祭", en: "Limeiro Castle · Ruler's Quiz Gala" },
  "凭「110 支配者的邀请」踏入首都利梅罗城堡！你从容答对全部岛屿谜题，赢得丰厚皇家赏金与稀有包券！": {
    ja: "「110 支配者からの招待」で首都リメイロ城へ入場！島の難問をすべて鮮やかに解き明かし、王家の賞金とレアパック券を勝ち取った！",
    en: "With \"110 Ruler's Invitation,\" you entered Limeiro Castle, aced every island riddle, and won a royal bounty plus a Rare Pack Voucher!",
  },
  "频道 · 猎人交锋（战斗）": { ja: "チャンネル · ハンター対決（バトル）", en: "Channel · Hunter Clash (Duel)" },
  "前方侦测到携带珍稀卡牌的猎人对手，准备施放咒语或换台！": {
    ja: "前方にレアカードを持つハンターを探知。呪文を構えるかチャンネルを切り替えよう！",
    en: "A rival Hunter carrying rare cards lies ahead—ready your spells or switch channels!",
  },
  "频道 · 岛屿波折（负面）": { ja: "チャンネル · 島のハプニング（マイナス）", en: "Channel · Island Mishap (Negative)" },
  "雪花屏透出小麻烦的气息——按遥控器换台，或靠护身秘宝化解！": {
    ja: "砂嵐の画面に厄介ごとの気配——リモコンでチャンネル変更するか、護りの秘宝で受け流そう！",
    en: "Static hints at trouble ahead—change the channel with your remote or counter it with protective relics!",
  },
  "频道 · 福缘奇遇（正面）": { ja: "チャンネル · 福運の奇遇（プラス）", en: "Channel · Lucky Encounter (Fortune)" },
  "暖金色信号！前方是一场稳赚不赔的岛屿好礼奇遇。": {
    ja: "温かな金色の電波！この先は確実に実入りがある島の幸運イベントだ。",
    en: "A warm golden signal! A risk-free island windfall waits right ahead.",
  },
  "指定包券": { ja: "指定ポケットパック券", en: "Specified Pack Voucher" },
  "基础包券": { ja: "ベーシックパック券", en: "Basic Pack Voucher" },
  "当前没有待切换的如果电视频道。": {
    ja: "切り替え待ちのもしもテレビのチャンネルがありません。",
    en: "There is no Hypothetical T.V. channel ready to switch.",
  },
  "本次事件已经使用过换台机会。": {
    ja: "今回のイベントではすでにチャンネル変更を使用済みです。",
    en: "You have already switched channels for this encounter.",
  },
  "如果电视 · 已换台（0 次剩余）": { ja: "もしもテレビ · 切替済（残り 0 回）", en: "Hypothetical T.V. · Switched (0 left)" },
  "点击「进入本频道」立即触发该事件": {
    ja: "「このチャンネルに入る」をタップして即座にイベント開始",
    en: "Click \"Enter Channel\" to trigger this encounter immediately",
  },
  "旅途事件进度条尚未蓄满。": { ja: "島巡りイベントゲージがまだ満タンではありません。", en: "The Island Journey gauge is not full yet." },
  "首场咒语教学交锋": { ja: "初めての呪文チュートリアル戦", en: "First Spell Tutorial Duel" },
  "河滩上的傲慢集卡客挡住了去路！": {
    ja: "川辺の傲慢なコレクターが行く手を塞いだ！",
    en: "The Arrogant Riverbank Collector blocks your path!",
  },
  "先用「念视」看穿并点开放大卡页，再用「强夺」偷走未收录奇兽，最后「同行」跑路！": {
    ja: "まず「念視」でポケットを見抜いて拡大し、「強奪」で未収録奇獣を奪い、「同行」で安全離脱！",
    en: "Cast \"Clairvoyance\" to reveal & zoom, \"Mug\" the uncollected creature, then \"Accompany\" out!",
  },
  "卡包": { ja: "パック", en: "Pack" },
  "基础包": { ja: "ベーシックパック", en: "Basic Pack" },
  "立体全幅包": { ja: "立体フルアートパック", en: "3D Full Art Pack" },
  "如果电视 · 频道预告（可换台 1 次）": {
    ja: "もしもテレビ · チャンネル予告（切替 1 回可）",
    en: "Hypothetical T.V. · Preview (1 switch left)",
  },
  "可立刻进入，或按遥控器换台重摇事件性质": {
    ja: "すぐに入るか、リモコンでチャンネルを切り替えてイベント種別を再抽選できます",
    en: "Enter right away, or hit the remote to reroll the encounter type once",
  },
  "路遇友善的咒语行商": { ja: "親切な呪文行商人との出会い", en: "Friendly Spell Peddler" },
  "咒语补给奇遇": { ja: "呪文補給の奇遇", en: "Spell Supply Encounter" },
  "行商注意到你手头暂缺对决咒语，慷慨赠上一套侦查、顺手与脱身咒语以备不时之需。": {
    ja: "行商人はあなたの手元にデュエル呪文がないことに気づき、偵察・奪取・離脱の3点セットを気前よく譲ってくれた。",
    en: "Noticing you're out of battle spells, the peddler generously gifts you a starter set for scouting, stealing, and escaping.",
  },
  "获得咒语卡「透视」×1、「扒手」×1、「再来」×1、+12 金币": {
    ja: "呪文カード「透視」×1・「掏摸」×1・「再来」×1、+12 コインを獲得",
    en: "Gained Spell Cards \"Fluoroscopy\" ×1, \"Pickpocket\" ×1, \"Return\" ×1, and +12 Coins",
  },
  "猎人交锋": { ja: "ハンター対決", en: "Hunter Duel" },
  "看穿对手卡页、顺走未收录稀卡，再用同行/再来带走全部战利品！": {
    ja: "相手のポケットを見抜き未収録レアを奪い、同行／再来で全戦利品を持ち帰ろう！",
    en: "Reveal their pouch, snatch uncollected rares, and escape with all loot using Accompany or Return!",
  },
  "灾祸化横财": { ja: "厄災が棚ぼたに", en: "Misfortune Turned Windfall" },
  "识破危机": { ja: "危機を見抜いた", en: "Hazard Defused" },
  "岛屿小波折": { ja: "島の小さなハプニング", en: "Island Mishap" },
  "利梅罗特权奇遇": { ja: "リメイロ特権イベント", en: "Limeiro Royal Privilege" },
  "变色石的奇异际遇": { ja: "アレキサンドライトの奇運", en: "Wild Luck Alexandrite Fate" },
  "变色大吉": { ja: "奇運・大吉", en: "Prismatic Jackpot" },
  "变色微澜": { ja: "奇運・小波乱", en: "Prismatic Ripple" },
  "亚历山大变色石折射出夺目虹光，你在无名遗迹发掘出沉甸甸的珍宝与奇运包券！": {
    ja: "奇運アレキサンドライトが眩い虹光を放ち、名もなき遺跡からずっしりとした財宝とフォーチュンパック券を掘り当てた！",
    en: "Wild Luck Alexandrite refracts blinding rainbow light—you unearth heavy treasure and a Fortune Pack Voucher in nameless ruins!",
  },
  "变色石色泽一暗，小破了点零钱，但更大机缘就在前方。": {
    ja: "アレキサンドライトの輝きが一瞬曇り小銭を少し落としたが、さらなる好機がすぐ先に待っている。",
    en: "The stone's luster dims briefly, costing a few Coins—yet greater fortune lies just ahead.",
  },
  "小损 -8 金币": { ja: "小損失 -8 コイン", en: "Minor loss: -8 Coins" },
  "福缘奇遇": { ja: "福運の奇遇", en: "Lucky Encounter" },

  /* ====================================================================== */
  /* 10. Consumables (11 Cards, Units, Effects, Actions & Errors)           */
  /* ====================================================================== */
  "黄莺糖": { ja: "ウグイスキャンディー", en: "Parrot Candy" },
  "颗": { ja: "粒", en: "pcs" },
  "共 5 颗：喂给 1 张卡，经验 +1（用空可在回收屋恢复）": {
    ja: "計 5 粒：カード 1 枚に与えて経験値 +1（空になってもリサイクルルームで回復可）",
    en: "5 pcs: Feed 1 card for +1 EXP (refillable in Recycling Room when empty)",
  },
  "喂食糖果": { ja: "キャンディーを与える", en: "Feed Candy" },

  "荷尔蒙饼干": { ja: "ホルモンクッキー", en: "Hormone Cookies" },
  "块": { ja: "枚", en: "pcs" },
  "共 10 块：24 小时内令 1 张卡全词条升至满阶（用空可在回收屋恢复）": {
    ja: "計 10 枚：24時間、カード 1 枚の全特性を最大ランクへ昇格（空でもリサイクルルームで回復可）",
    en: "10 pcs: Boost all affixes on 1 card to max rank for 24h (refillable in Recycling Room)",
  },
  "服下饼干": { ja: "クッキーを食べる", en: "Eat Cookie" },

  "魔女的媚药": { ja: "魔女の媚薬", en: "Witch's Love Potion" },
  "粒": { ja: "粒", en: "pills" },
  "共 5 粒：下一包大幅提升心愿卡（非 SS）出现率（用空可在回收屋恢复）": {
    ja: "計 5 粒：次のパックで願掛けカード（SS以外）の出現率を大幅上昇（空でもリサイクルルームで回復可）",
    en: "5 pills: Greatly boosts 1 non-SS wishlist card's odds in your next pack (refillable in Recycling Room)",
  },
  "亲吻药片": { ja: "錠剤にキスする", en: "Kiss Pill" },

  "魔女的回春药": { ja: "魔女の若返り薬", en: "Witch's Rejuvenation Potion" },
  "共 3 粒：清空全场短周期秘宝冷却并立刻推进产出（用空可在回收屋恢复）": {
    ja: "計 3 粒：全短期秘宝のクールダウンを解除し産出を即座に進行（空でもリサイクルルームで回復可）",
    en: "3 pills: Clear all short-cycle Book! cooldowns and immediately advance outputs (refillable in Recycling Room)",
  },
  "时光回春": { ja: "時を巻き戻す", en: "Rejuvenate" },

  "魔女的瘦身药": { ja: "魔女の痩せ薬", en: "Witch's Diet Pills" },
  "瓶": { ja: "本", en: "btl" },
  "瘦身减页": { ja: "スリム減ページ", en: "Slim -1 Page" },

  "长老的增高药": { ja: "長老の背伸び薬", en: "Doyen's Growth Pills" },
  "共 5 粒：24 小时内令 1 张卡临时等级 +1（用空可在回收屋恢复）": {
    ja: "計 5 粒：24時間、カード 1 枚のレベルを一時的に +1（空でもリサイクルルームで回復可）",
    en: "5 pills: Temporarily grant 1 card +1 Level for 24h (refillable in Recycling Room)",
  },
  "增高升阶": { ja: "レベル一時上昇", en: "Boost +1 Lv." },

  "长老的精力增强药": { ja: "長老の精力増強薬", en: "Doyen's Virility Pills" },
  "共 5 粒：10 分钟内手动照料秘宝触发双倍（用空可在回收屋恢复）": {
    ja: "計 5 粒：10分間、手動での秘宝お手入れが 2 倍発動（空でもリサイクルルームで回復可）",
    en: "5 pills: Manual Book! treasure harvests trigger twice for 10 min (refillable in Recycling Room)",
  },
  "精力爆发": { ja: "精力バースト", en: "Vigor Burst" },

  "疯狂博士的肌肉增强剂": { ja: "マッド博士の筋肉増強剤", en: "Mad Scientist's Steroids" },
  "共 5 瓶：下场对决无视防壁，首次偷牌多抢 1 张（用空可在回收屋恢复）": {
    ja: "計 5 本：次のデュエルで防壁無視、初回奪取 +1 枚追加（空でもリサイクルルームで回復可）",
    en: "5 btl: Next duel ignores walls and grabs +1 extra card on first steal (refillable in Recycling Room)",
  },
  "饮下增强": { ja: "増強剤を飲む", en: "Drink Steroids" },

  "疯狂博士的费洛蒙剂": { ja: "マッド博士のフェロモン剤", en: "Mad Scientist's Pheromones" },
  "喷洒吸引": { ja: "スプレー噴霧", en: "Spray Pheromones" },

  "挫折之弓": { ja: "挫折の弓", en: "Quiver of Frustration" },
  "支箭": { ja: "本", en: "arrows" },
  "共 10 箭：装备出战后，对决中可射箭施放「离开」100% 安全脱身（用空可在回收屋恢复）": {
    ja: "計 10 本：出撃装備時、対決中に「離脱」の矢を放ち 100% 安全離脱（空でもリサイクルルームで回復可）",
    en: "10 arrows: When equipped for duels, fire a \"Leave\" arrow for a 100% safe escape keeping loot (refillable in Recycling Room)",
  },
  "拉弓射箭": { ja: "弓を引いて放つ", en: "Loose Arrow" },

  "影武者套票": { ja: "影武者切符", en: "Swap Ticket" },
  "张": { ja: "枚", en: "tickets" },
  "共 10 张：令短周期卡立刻就绪，或让长蓄力卡快进 30%（用空可在回收屋恢复）": {
    ja: "計 10 枚：短期カードを即完了、または長期チャージカードを 30% 早送り（空でもリサイクルルームで回復可）",
    en: "10 tickets: Instantly ready a short-cycle card or speed a long-charge card by 30% (refillable in Recycling Room)",
  },
  "撕票代班": { ja: "切符を切って代行", en: "Tear Ticket" },

  // Consumable errors, buffs & status messages
  "该卡牌不是消耗品": { ja: "このカードは消耗品ではありません", en: "This card is not a consumable" },
  "「挫折之弓」需在猎人对决中拉弓施放": {
    ja: "「挫折の弓」はハンター対決中のみ使用できます",
    en: "\"Quiver of Frustration\" can only be loosed during a Hunter Duel",
  },
  "请选择一张已收录且尚未减页的可入册卡牌服下瘦身药": {
    ja: "収録済みかつ未減ページの Book! 対応カードを選んでください",
    en: "Select an owned Book!-eligible card that hasn't been slimmed yet",
  },
  "请选择一张已收录的成长卡牌喂食黄莺糖": {
    ja: "ウグイスキャンディーを与える収録済みの成長カードを選んでください",
    en: "Select an owned growth card to feed Parrot Candy",
  },
  "请选择一张可入册卡牌服下荷尔蒙饼干": {
    ja: "ホルモンクッキーを使う Book! 対応カードを選んでください",
    en: "Select a Book!-eligible card for Hormone Cookies",
  },
  "请选择一张常规非 SS 心愿卡牌": {
    ja: "SS以外の通常カードから願掛け対象を選んでください",
    en: "Select a regular non-SS wishlist card",
  },
  "魔女的媚药只能锁定常规非 SS 卡牌": {
    ja: "魔女の媚薬は SS 以外の通常カードのみ指定できます",
    en: "Witch's Love Potion can only target regular non-SS cards",
  },
  "服下魔女的回春药：全场短周期卡片冷却清空并立刻推进一轮！": {
    ja: "魔女の若返り薬を服用：全短期カードのクールダウンを解除し、産出を 1 サイクル進めた！",
    en: "Took Witch's Rejuvenation Potion: all short-cycle cooldowns cleared and outputs advanced by 1 cycle!",
  },
  "目标卡": { ja: "対象カード", en: "Target Card" },
  "请选择一张可入册卡牌服下增高药": {
    ja: "長老の背伸び薬を使う Book! 対応カードを選んでください",
    en: "Select a Book!-eligible card for Doyen's Growth Pills",
  },
  "精力爆发 · 互动双倍": { ja: "精力バースト · 操作 2 倍", en: "Vigor Burst · Double Harvest" },
  "10 分钟内所有手动桌面互动连续触发 2 次": {
    ja: "10 分間、すべての手動デスクトップ操作が連続 2 回発動",
    en: "All manual Book! interactions trigger twice for 10 minutes",
  },
  "服下精力增强药：10 分钟内所有手动集卡册互动触发双倍！": {
    ja: "精力増強薬を服用：10 分間、すべての手動バインダー操作が 2 倍発動！",
    en: "Took Virility Pills: all manual Binder interactions trigger twice for 10 minutes!",
  },
  "肌肉增强 · 破壁多偷": { ja: "筋肉増強 · 防壁破り＆追加奪取", en: "Steroids · Pierce & +1 Steal" },
  "下一场猎人对决无视防壁，首次偷牌多抢 +1 张（奇袭撞双倍金币并震晕）": {
    ja: "次のハンター対決で防壁無効、初回奪取 +1 枚（奇襲はコイン 2 倍＆気絶）",
    en: "Next Hunter Duel pierces walls & steals +1 extra card on first steal (Strikes deal 2x Coins & stun)",
  },
  "饮下肌肉增强剂：下一场猎人对决无视防壁且首偷多抢 +1 张！": {
    ja: "筋肉増強剤を飲用：次のハンター対決で防壁無効＆初回奪取 +1 枚！",
    en: "Drank Steroids: your next Hunter Duel pierces walls and grabs +1 extra card on first steal!",
  },
  "拉满挫折之弓射出「离开」之箭，带着战利品安全脱身！": {
    ja: "挫折の弓から「離脱」の矢を放ち、戦利品ごと安全に離脱した！",
    en: "Loosed a \"Leave\" arrow from Quiver of Frustration and escaped safely with your loot!",
  },
  "请选择一张正在蓄力或冷却的集卡册卡片": {
    ja: "チャージ中またはクールダウン中のバインダーカードを選んでください",
    en: "Select a charging or cooling-down Binder card",
  },
  "撕下影武者套票，「美肌温泉」热气蓄满 +50！": {
    ja: "影武者切符を切り、「美肌温泉」の湯気ゲージが +50 チャージされた！",
    en: "Tore a Swap Ticket—\"Skin Care Hot Springs\" steam gauge surged +50!",
  },

  /* ====================================================================== */
  /* 11. Hidden GM Easter Egg Cards (-003..-000) (gm-eggs.ts)               */
  /* ====================================================================== */
  "集齐 166 张常规卡后，在灯塔向磊扎窃取": {
    ja: "通常カード 166 種をコンプリート後、灯台でレイザーから奪取",
    en: "Collect all 166 regular cards, then steal from Razor at the Lighthouse",
  },
  "排除": { ja: "排除", en: "Eliminate" },
  "累计用「离开 / 左迁」逐走 10 名对手，或满槽使用「断缘之剪」": {
    ja: "「離脱／左遷」で累計 10 人の相手を追放するか、全枠で「縁切り鋏」を使用",
    en: "Banish 10 opponents with Leave / Relegate, or fill all \"Connection Severing Scissors\" slots",
  },
  "GM 逐客令": { ja: "GM 追放令", en: "GM Banishment" },
  "将 1 位不喜欢的随机对手加入黑名单，今后永不再遇": {
    ja: "苦手なランダム対戦相手を 1 人ブラックリストに入れ、今後二度と遭遇しない",
    en: "Blacklist 1 unwanted random opponent so you never encounter them again",
  },

  "虚无": { ja: "虚無", en: "Reset" },
  "累计使用神隐之洞 / 黄金辞典 / 博士整形机改造卡牌满 5 次": {
    ja: "神隠しの洞／黄金辞典／博士の整形マシーンでカードを累計 5 回改造",
    en: "Reforge cards 5 times using Spirited Away Hollow, Golden Dictionary, or Plastic Surgery",
  },
  "GM 清零橡皮": { ja: "GM リセット消しゴム", en: "GM Reset Eraser" },
  "随时免费无损重选任意卡牌的副词条装配": {
    ja: "いつでも無料・無損失で任意カードのサブ特性構成をやり直せる",
    en: "Freely re-equip any card's sub-affix loadout anytime at zero cost",
  },

  "掌握": { ja: "掌握", en: "Under Control" },
  "在 Book! 触发 3 条以上从左往右光环连线，且拥有至少 1 张全幅异画": {
    ja: "Book! で左から右へのオーラ連携を 3 本以上同時発動し、フルアートを 1 枚以上所持",
    en: "Activate 3+ left-to-right aura links in Book! while owning at least 1 Full Art card",
  },
  "GM 摄影定格": { ja: "GM フォトモード", en: "GM Photo Frame" },
  "解锁无水印全幅箔光鉴赏模式": {
    ja: "透かしなしのフルアート箔押し鑑賞モードを解放",
    en: "Unlock watermark-free Full Art foil showcase mode",
  },

  "秩序": { ja: "秩序", en: "Debug" },
  "指定口袋收集满 80 种": { ja: "指定ポケットカードを 80 種収集", en: "Collect 80 different Specified Slot cards" },
  "GM 奇迹开关": { ja: "GM ミラクルスイッチ", en: "GM Miracle Switch" },
  "随时手动立刻蓄满一次岛屿旅途事件进度条": {
    ja: "いつでも手動で島巡りイベントゲージを即座に満タンにする",
    en: "Manually fill the Island Journey event gauge to 100% anytime",
  },

  /* ====================================================================== */
  /* 12. Risky Dice Face Labels (riskyDice3D.js / RiskDiceStage.jsx)        */
  /* ====================================================================== */
  "吉": { ja: "吉", en: "Luck" },
  "凶": { ja: "凶", en: "Curse" },
  "大吉": { ja: "大吉", en: "Great Luck" },
  "大凶": { ja: "大凶", en: "Great Curse" },
});
