/* Trilingual copy for the 2026-12-29 CardAdjustment ledger rows.
 *
 * These entries stay separate from dict-balance.js so the dated release notes
 * can be reviewed without colliding with the live balance/status vocabulary.
 */

import { registerDict } from "./index.js";

registerDict({
  "出战页直接看收益": {
    ja: "出撃ページで実収益を直接確認",
    en: "See actual yields on the Battle Page",
  },
  "卡位只显示自身倍率，换阵可能改写之前攒下的金币": {
    ja: "カード枠には自身の倍率だけが表示され、編成変更で貯めたコインが書き換わることがありました",
    en: "Card slots showed only their own multiplier, and rearranging could rewrite Coins already saved",
  },
  "每张产金卡都按完整基础产量结算。拖动时能看到试排收益，点卡查看每次能领多少、要等多久。": {
    ja: "どの位置のカードも基礎生産量はそのまま。ドラッグして収益を試算し、タップして受取額と所要時間を確認できます。",
    en: "Every producer keeps its full base yield. Drag to preview a layout, then tap a card to see its payout and interval.",
  },
  "全队产金和提速分开相加，每张出战卡都能享受。已攒的金币、酒和鱼保留原价，收获时仍能翻倍。": {
    ja: "コイン生産量と速度は別々に加算され、全員に適用されます。貯めたコイン、酒、魚は元の価値を保ち、受取時に倍増することがあります。",
    en: "Team coin and speed bonuses add separately and apply to every active card. Stored coins, wine, and fish keep their original value and can still double at harvest.",
  },

  "重复包帮你补图鉴": {
    ja: "重複パックで図鑑を補完",
    en: "Duplicate packs help fill your Binder",
  },
  "连续开到重复卡也不会改善下次抽取": {
    ja: "重複カードを引き続けても、次の抽選は改善されませんでした",
    en: "Repeated duplicate pulls did not improve the next draw",
  },
  "付费开常规包没出新卡，下次付费开同款包时，第一抽中同稀有度的未收录卡各多一份权重。": {
    ja: "有料の通常パックで新カードが出なかった場合、次に同じパックを有料で開くと、最初の1枚で同じレア度の未収録カードにそれぞれ重みを1つ追加します。",
    en: "If a paid regular pack contains no new card, the first draw of your next paid pack of the same type gives each uncollected card of that rarity one extra weight.",
  },
  "连续重复可累积，开到新卡后重置。用券不累积，也不消耗。原有保底照常。": {
    ja: "連続重複は蓄積し、新カードを引くとリセットされます。券で開封しても蓄積せず、券も消費しません。既存の最低保証はそのままです。",
    en: "The duplicate streak stacks and resets when you pull a new card. Tickets do not add to or consume the streak. Existing guarantees remain unchanged.",
  },

  "奇运包多了四种收集帮手": {
    ja: "奇運パックに4種類の収集サポートを追加",
    en: "Four collection helpers join the Fortune Pack",
  },
  "奇运包有 25 种可抽卡，收集到后期经常开到重复卡。": {
    ja: "奇運パックの抽選対象は25種で、収集が進むと重複カードが頻繁に出ていました。",
    en: "The Fortune Pack had 25 cards in its pool, so duplicates became common later in the collection.",
  },
  "新增大演员的蛋、掌上恐龙、魔女的媚药和银犬。每包仍有两张卡，各稀有度的基础概率保持到小数点后两位。": {
    ja: "大俳優の卵、手乗りザウルス、魔女の媚薬、シルバードッグを追加しました。各パックのカードは2枚のまま、レア度ごとの基本確率は小数点以下2桁まで維持します。",
    en: "Added Fledgling Actor, Miniature Dino, Witch's Love Potion, and Silver Dog. Each pack still contains two cards, and base odds for every rarity remain unchanged to two decimal places.",
  },
  "想多抽可孵化大演员的蛋，想找新卡可带掌上恐龙，想要特定卡可用媚药，重复卡还能让银犬炼银。": {
    ja: "追加で引きたいなら大俳優の卵を孵化し、新カードを探すなら手乗りザウルスを編成し、特定カードには魔女の媚薬を使えます。重複カードはシルバードッグで銀に精錬できます。",
    en: "Hatch a Fledgling Actor for extra pulls, bring a Miniature Dino to find new cards, use Witch's Love Potion for a specific card, and let Silver Dog refine duplicates into silver.",
  },

  "增益与拟态": {
    ja: "強化と擬態",
    en: "Buffs and Mimicry",
  },
  "重复的同类增幅连续相乘，放入更多卡牌时经验和产金可同时大幅上涨": {
    ja: "同種の強化を連続で掛け合わせると、カードを増やしたとき経験値とコイン収益が同時に大きく伸びていました",
    en: "Repeated same-type boosts multiplied successively, so adding more cards could sharply raise both EXP and Coins",
  },
  "密林和行星的同类增幅相加。变色龙猫发挥 50%～74% 的数值增幅，页数和特殊能力照常。": {
    ja: "密林と青い惑星の同種強化は加算されます。カメレオンキャットは数値強化を50%～74%発揮し、ページ数と特殊能力は通常どおりです。",
    en: "Jungle and Blue Planet boosts of the same type now add together. Chameleon Cat applies 50%–74% of its copied value; page cost and special abilities remain unchanged.",
  },
  "1 级时，贤者的海蓝宝石左侧每有 1 张出战卡，右邻主效果 +1%。妖精王每张出战卡加 2% 经验，孤独的蓝宝石每空 1 页增产 3%。": {
    ja: "Lv.1 では賢者のアクアマリンの左の出撃カード 1 枚につき右隣の主効果 +1%。妖精王は出撃 1 枚ごとに経験値 +2%、孤独のサファイアは空き 1 ページごとに生産量 +3%。",
    en: "At level 1, each active card left of Sage’s Aquamarine adds 1% to its right neighbor’s main effect. The Fairy King grants 2% EXP per active card. The Lonely Sapphire gains 3% yield per empty page.",
  },

  "收获与显影": {
    ja: "収穫と現像",
    en: "Harvest and Photo Development",
  },
  "同一笔高收益能重复显影，熊猫代领会遗漏部分额外奖励": {
    ja: "同じ高額収益を何度も現像でき、パンダの代行受取では一部の追加報酬が抜けていました",
    en: "The same high payout could be developed repeatedly, and Panda's auto-collection could miss some bonus rewards",
  },
  "照相馆出战时只保留最高一笔，显影领取 50%～74% 后清空，冷却 12 分钟。": {
    ja: "写真館を編成中は最高額の1件だけを保持し、50%～74%を現像で受け取ると消去されます。クールダウンは12分です。",
    en: "When Photo Studio is equipped, it keeps only the highest single payout. Developing claims 50%–74% and clears the record. It takes 12 minutes to recharge.",
  },
  "熊猫可代收鱼和满阶酒，保留额外奖励。合计和退税不能拍成新照片，单领退税不发小费。": {
    ja: "パンダは魚と満タンの酒を代わりに受け取り、追加報酬も保持します。合計額と還付は新しい写真にできず、還付だけを受け取ってもチップは出ません。",
    en: "Panda can auto-collect fish and max-aged wine while preserving bonus rewards. Combined totals and tax refunds cannot become a new photo, and claiming only a tax refund pays no tip.",
  },

  "幸运与保底": {
    ja: "幸運と最低保証",
    en: "Luck and Guarantees",
  },
  "概率直接乘算，普通增益叠加就可能变成必出": {
    ja: "確率をそのまま掛け合わせ、通常の強化を重ねると確定になり得ました",
    en: "Probabilities were multiplied directly, so ordinary bonuses could stack into guaranteed hits",
  },
  "提高的是至少命中一次的机会。多开、双倍和异画仍可触发，明确写着必得的效果继续必得。": {
    ja: "高まるのは少なくとも1回命中する確率です。追加排出・2倍・フルアートは引き続き発動し、明記された確定効果は確定のままです。",
    en: "Bonuses now raise the chance of at least one hit. Extra pulls, doubles, and Full Art can still trigger; explicitly guaranteed effects remain guaranteed.",
  },
  "在商店查看当前适用的异画概率。每张卡的双倍机会合并计算，同笔产出只翻倍一次。": {
    ja: "ショップで現在適用されるフルアート確率を確認できます。各カードの2倍チャンスはまとめて計算し、同じ収益は1回だけ2倍になります。",
    en: "Check the currently applicable Full Art chance in the Shop. Each card's double chance is combined, and one payout is doubled only once.",
  },

  "先看能否生效，再花资源": {
    ja: "効果を確認してから資源を使う",
    en: "Check effectiveness before spending",
  },
  "部分道具和咒语可能扣除库存或进入冷却，却没有实际收益": {
    ja: "一部のアイテムやスペルは在庫を消費したりクールダウンに入ったりしても、実際の収益がありませんでした",
    en: "Some items and Spells could consume stock or enter cooldown without producing a result",
  },
  "满级卡不能再喂糖，未装副词条的卡不能吃饼干。没有可推进的计时目标时，回春药和套票留在手里。": {
    ja: "最大レベルのカードにはキャンディを与えられず、サブ効果を装備していないカードにはクッキーを使えません。進められるタイマー対象がないときは、若返り薬とシャドーチケットを手元に残します。",
    en: "Max-level cards cannot be fed Candy, and cards with no equipped sub-affix cannot use Cookies. If no timed target can advance, Rejuvenation and Shadow Tickets stay in your inventory.",
  },
  "开包和黄莺糖的零碎经验会积累。温养、喂糖和重复卡一起推进奇蛋的 12 格孵化进度。": {
    ja: "パック開封とウグイスキャンディーの少量XPは蓄積します。温め、餌やり、重複カードが一緒に奇卵の12マス孵化進行を進めます。",
    en: "Small amounts of EXP from pack openings and Parrot Candy accumulate. Warming, feeding, and duplicate cards jointly advance the Egg's 12-cell hatch progress.",
  },

  "对决奖励跟着实际动作走": {
    ja: "対決報酬は実際の行動に応じて発生",
    en: "Duel rewards follow real actions",
  },
  "部分对决能力的额外金币或奇运只写在卡面上": {
    ja: "一部の対決能力は追加コインや幸運がカード面に書かれているだけでした",
    en: "Some Duel abilities listed bonus Coins or Luck only on the card face",
  },
  "按各卡等级和实际动作结算。首次偷牌、破壁、反击和胜利各有自己的触发时机。": {
    ja: "カードのレベルと実際の行動に応じて精算します。初回の盗み、壁破壊、反撃、勝利にはそれぞれ固有の発動タイミングがあります。",
    en: "Rewards settle by card level and actual action. The first steal, wall break, counterattack, and victory each have their own trigger timing.",
  },
  "复仇商店每次投入 10 金币，怨气达到 3 点就能影响下一场对决。": {
    ja: "仕返し商店への投資は1回10コイン。怨気が3点に達すると次の対決に影響します。",
    en: "Each Revenge Shop investment costs 10 Coins; reaching 3 Grudge affects the next Duel.",
  },

  "十连包看真实产出": {
    ja: "10連パックは実際の収益で解放",
    en: "Ten-Pulls track real output",
  },
  "任意卡位达到 10、30、80 倍都有机会解锁对应十连包": {
    ja: "どのカード枠でも10・30・80倍に達すれば、対応する10連パックを解放できる可能性がありました",
    en: "Any card slot reaching 10, 30, or 80 times could unlock the corresponding Ten-Pull pack",
  },
  "出战的收获卡自身达到 10、16、24 倍，或单笔收获达到 500、2000、8000 金币，都能解锁相应十连包。": {
    ja: "編成中の収穫カード自身が10・16・24倍に達するか、1回の収穫が500・2000・8000コインに達すると、対応する10連パックを解放できます。",
    en: "A deployed harvest card reaching 10, 16, or 24 times, or a single harvest of 500, 2,000, or 8,000 Coins, unlocks the corresponding Ten-Pull pack.",
  },
  "已经解锁的卡包和领取过的奖励保留。多项代领的合计金额不计入单笔纪录。": {
    ja: "解放済みのパックと受取済みの報酬は保持されます。複数の代行受取を合算した金額は1回分の記録に数えません。",
    en: "Unlocked packs and claimed rewards remain. The combined amount from multiple auto-claims does not count as a single record.",
  },

  // Tags absent from the shared balance vocabulary.
  "产金": { ja: "コイン生成", en: "Coin Production" },
  "显影": { ja: "現像", en: "Photo Development" },
  "双倍": { ja: "2倍", en: "Double" },
  "消耗品": { ja: "消耗品", en: "Consumable" },
  "奖励": { ja: "報酬", en: "Reward" },
});
