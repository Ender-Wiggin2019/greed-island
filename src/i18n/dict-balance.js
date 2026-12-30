/* Trilingual strings introduced by the pack, Book! balance, pocket and GM UI.
 * Keep this slice separate from the long card archive so small balance changes
 * can be reviewed without touching card-description translations.
 */

import { getRegisteredDicts, registerDict, registerPatterns, translateCardName } from "./index.js";

function translateToken(text, lang) {
  const dicts = getRegisteredDicts();
  const map = lang === "ja" ? dicts.ja : dicts.en;
  return map.get(text) || translateCardName(text, lang) || text;
}

registerDict({
  "左侧 {n} 张 · {bonus} → {target}": { ja: "左に {n} 枚 · {bonus} → {target}", en: "{n} to the left · {bonus} → {target}" },
  "全队提速。离线时按份储存的容量翻倍": {
    ja: "チーム全体を加速。オフライン中はストック容量が倍になります",
    en: "Speeds up the team. Charge storage doubles while offline.",
  },
  "全队产金增加。点产金卡查看每份收益": {
    ja: "チーム全体のコイン生産量が増加。各カードをタップすると 1 回分の収益が確認できます",
    en: "Increases team coin yield. Tap a producer to see the payout per charge.",
  },
  "只增强右邻。左侧每张出战卡都按卡面比例增加右邻的主效果，不占页的卡也算。固定效果不变。": {
    ja: "右隣だけを強化。左の出撃カードはページ消費なしでも 1 枚ずつ数えます。固定効果は変わりません。",
    en: "Only the right neighbor gains the printed bonus per active card to the left, including zero-page cards. Fixed effects stay unchanged.",
  },
  "增强右侧宝石。同类加成相加，绿宝石只获得宝石加成的四分之一。图鉴每收录 20 种另加 1% 全队产金。": {
    ja: "右側の宝石を強化。同系統の効果は加算。エメラルドには宝石強化の 4 分の 1 が適用されます。図鑑登録 20 種につき全体のコイン生産量 +1%。",
    en: "Boosts gems to the right. Same-kind bonuses add. Emerald receives one quarter of the gem bonus. Every 20 distinct cards recorded adds 1% team coin yield.",
  },
  "全书共享效果。所有产金卡和长蓄力都享受相同的提速。离线期间，按份储存的产金卡可多存一倍。": {
    ja: "ブック全体に適用。コイン生産と長時間チャージを一律に加速。オフライン中はストック式の貯蔵量が倍になります。",
    en: "Book-wide effect. All producers and long charges gain the same speed boost. Charge-based producers store twice as much while offline.",
  },
  "点卡看各自收益": {
    ja: "タップして各カードの収益を確認",
    en: "Tap a card to see its yield",
  },
  "赌运道具、命运宝石，还有找新卡、炼银的帮手。": {
    ja: "運試しの道具、運命の宝石、新しいカード探しや銀の精錬を助ける品。",
    en: "Luck items, destiny gems, and tools for finding new cards and refining silver.",
  },
  "这张卡现在无法获得该奖励，请重新选择。": {
    ja: "このカードは現在その報酬を受け取れません。もう一度選んでください。",
    en: "This card can no longer receive the reward. Please choose another card.",
  },
  // Production preview / time labels
  "{s} 秒": { ja: "{s} 秒", en: "{s} sec" },
  "{m} 分钟": { ja: "{m} 分", en: "{m} min" },
  "{m} 分 {s} 秒": { ja: "{m} 分 {s} 秒", en: "{m} min {s} sec" },

  // Pack and pool discovery hints
  "缺 {n} 种": { ja: "残り{n}種", en: "{n} missing" },
  "当前可抽的卡已收齐。想发现新卡，可以换个卡包。": {
    ja: "現在出るカードはすべて収集済みです。新しいカードは別のパックで探しましょう。",
    en: "You’ve collected every card currently available here. Try another pack to find new cards.",
  },
  "下次随机开包未收录卡权重 ×2，名单不叠加，可能获得线索": {
    ja: "次のランダム開封で未収録カードの抽選の重みが 2 倍。名簿同士は重複しません。手掛かりを得ることもあります。",
    en: "Next random pack doubles uncollected card weight. Lists do not stack. You may find a clue.",
  },
  "下次随机开包时，未收录卡的权重翻倍，可与掌上恐龙配合。": {
    ja: "次のランダム開封で未収録カードの抽選の重みが 2 倍になります。手乗りザウルスと併用できます。",
    en: "Your next random pack doubles the weight of uncollected cards. This works with Miniature Dino.",
  },
  "仅对可出异画的卡判定，基础 {chance}": {
    ja: "異画対象カードのみ判定・基礎 {chance}",
    en: "Eligible full-art cards only · Base {chance}",
  },
  "可出异画的卡 · {chance}": {
    ja: "異画対象カード · {chance}",
    en: "Eligible full-art cards · {chance}",
  },
  "仅首张生效，稀有度不变。用券不累积，也不消耗。": {
    ja: "最初の 1 枚の抽選だけに適用（レア度は不変）。券で開封しても連続重複カウントは変わりません。",
    en: "Affects only the first draw; rarity is unchanged. Opening with a ticket does not change the duplicate-streak count.",
  },
  "首张新卡加权 · 连续 {n} 包重复": {
    ja: "同レア度の未収録カードを最初の 1 枚の抽選で加重 · {n} パック連続重複",
    en: "First draw weights all uncollected cards of that rarity · {n} duplicate packs",
  },
  "已连续 {n} 包重复。下次付费开同款包，首张同稀有度的新卡多 {tickets} 份抽取权重。抽到新卡后重置。": {
    ja: "連続 {n} パック重複。次に同じパックを有料で開くと、そのレア度の未収録カード全候補に、最初の 1 枚の抽選用重みを {tickets} 口追加。新カードでリセット。",
    en: "Duplicate packs in a row: {n}. The next paid pack of the same type gives all uncollected candidates of that rarity {tickets} extra relative draw weights on the first draw. A new card resets it.",
  },

  // Book! team bonuses and per-card preview
  "共 {n} 张产金卡 · 点卡看各自收益": {
    ja: "コイン生成カード {n} 枚 · タップで各カードの収益",
    en: "{n} coin producers · Tap each card for its yield",
  },
  "全队产金 +{pct}%": {
    ja: "全体のコイン生産量 +{pct}%",
    en: "Team coin yield +{pct}%",
  },
  "开包经验 +{pct}%": { ja: "開封経験値 +{pct}%", en: "Pack XP +{pct}%" },
  "全队提速 +{pct}%": {
    ja: "チーム全体の速度 +{pct}%",
    en: "Team speed +{pct}%",
  },
  "全队产金 ×{n}": { ja: "全体コイン生成 ×{n}", en: "Team coin yield ×{n}" },
  "异画机会 ×{n}": { ja: "異画チャンス ×{n}", en: "Full-art chance ×{n}" },
  "{chance} 多开一张": { ja: "{chance} もう 1 枚", en: "{chance} extra card" },
  "下包必多开一张": { ja: "次のパックは必ずもう 1 枚", en: "Next pack always adds one card" },
  " / 首阶 · 每 {time}": { ja: " / 初回 · {time} ごと", en: " / first step · every {time}" },
  " / 两尾 · 每 {time}": { ja: " / 2 尾 · {time} ごと", en: " / 2 fish · every {time}" },
  " / 选钱袋 · 冷却 {time}": { ja: " / コイン袋選択 · クールダウン {time}", en: " / choose a coin pouch · cooldown {time}" },
  " / 份 · 每 {time}": { ja: " / 1 回分 · {time} ごと", en: " / charge · every {time}" },
  "试排中 · 松手暂存，确认后生效": { ja: "仮配置中 · 離して保存し、確認後に反映", en: "Previewing · Release to stage, then apply" },
  "点卡查看生效范围，确认后应用到工作台": { ja: "カードをタップして適用範囲を確認し、ワークベンチで反映", en: "Tap a card to see its scope, then apply it to the Workbench" },
  "签收时三选一 · 缺卡、咒语或金币": { ja: "受取時に 3 択 · 不足カード・呪文・コイン", en: "Choose one on delivery · missing card, Spell, or Coins" },

  // Toraemon pocket
  "第 {idx} 份已存好": { ja: "第 {idx} 回分を保存済み", en: "Charge {idx} stored" },
  "每 {mins} 分钟约 {coins} 金币 · 可存 {max} 份": {
    ja: "約 {coins} コイン / {mins} 分 · {max} 回保存可",
    en: "About {coins} Coins every {mins} min · Stores {max} charges",
  },
  "已存 {coins} 金币": { ja: "保存済み {coins} コイン", en: "Stored {coins} Coins" },
  "新攒每份约 {per} 金币，每 {mins} 分钟一份，可存 {max} 份。换阵前攒下的部分保留原来的价值。": {
    ja: "新規分は 1 回約 {per} コイン、{mins} 分ごとに 1 回、最大 {max} 回。配置変更前の蓄積価値はそのままです。",
    en: "Each new charge is about {per} Coins every {mins} min; stores up to {max}. Value saved before a deck change is preserved.",
  },

  // Card Inspector production details
  " · 本阵 ×{mult}": { ja: " · この構成 ×{mult}", en: " · This deck ×{mult}" },
  "每 {time} 升一阶，新酒首阶 {coins} 金币，满阶 {full} 金币": {
    ja: "{time} ごとに熟成 1 段階 · 新酒 {coins} コイン、満タン {full} コイン",
    en: "Levels up every {time} · New wine {coins} Coins, full vat {full} Coins",
  },
  "投苗后每 {time} 多两尾，约 {coins} 金币，满塘 {full} 金币": {
    ja: "放流後 {time} ごとに 2 尾追加 · 約 {coins} コイン、満池 {full} コイン",
    en: "Adds two fish every {time} · About {coins} Coins, full pond {full} Coins",
  },
  "选金币包裹得 {coins} 金币，冷却 {time}": {
    ja: "コイン袋を選ぶと {coins} コイン · クールダウン {time}",
    en: "Choose a coin pouch for {coins} Coins · Cooldown {time}",
  },
  "每 {time} 新攒约 {coins} 金币": { ja: "{time} ごとに約 {coins} コインを蓄積", en: "About {coins} Coins accrue every {time}" },
  " · 已含必定双倍": { ja: " · 必ず 2 倍を含む", en: " · Guaranteed double included" },
  " · {chance} 额外翻倍": { ja: " · {chance} 追加 2 倍", en: " · {chance} chance to double" },
  "先在出战页放入至少 1 张生物卡，再选它作为承托目标。": {
    ja: "先にバトルページへ生物カードを 1 枚以上置き、そのカードを支え先に選んでください。",
    en: "Place at least one Creature card on the Battle Page, then choose it as the support target.",
  },

  // GM shortcuts
  "选择要排除的对手": { ja: "除外する対戦相手を選択", en: "Choose an opponent to exclude" },
  "点选一位对手，今后的旅途将避开对方。再次点选即可撤销。": {
    ja: "対戦相手を選ぶと今後の旅で避けます。もう一度選ぶと解除できます。",
    en: "Select an opponent to avoid them on future journeys. Select again to undo.",
  },
  "撤销 {name}": { ja: "{name} を解除", en: "Undo {name}" },
  "排除 {name}": { ja: "{name} を除外", en: "Exclude {name}" },
  "暂无可排除的对手。": { ja: "除外できる対戦相手はいません。", en: "No opponents can be excluded." },
  "选择要装配副词条的卡牌": { ja: "サブ効果を装備するカードを選択", en: "Choose a card for sub-affix loadout" },
  "选一张卡，免费更换已解锁的副词条。": { ja: "カードを選ぶと、解放済みサブ効果を無料で変更できます。", en: "Choose a card to change its unlocked sub-affixes for free." },
  "暂无已解锁副词条的卡。": { ja: "解放済みサブ効果のあるカードはありません。", en: "No cards have unlocked sub-affixes." },
  "选择要鉴赏的全幅异画": { ja: "鑑賞するフルアートを選択", en: "Choose a full-art card to view" },
  "点选已持有的全幅异画，欣赏大图与箔光。": { ja: "所持しているフルアートを選び、大画像と箔光を鑑賞できます。", en: "Select a held full-art card to view its large image and foil shine." },
  "收录全幅异画后，就能在这里鉴赏。": { ja: "フルアートを収録すると、ここで鑑賞できます。", en: "Collect a full-art card to view it here." },
  "GM 逐客令": { ja: "GM 立入禁止令", en: "GM Eject Order" },
  "将 1 位不喜欢的随机对手加入黑名单，今后永不再遇": { ja: "ランダムな対戦相手 1 人をブラックリストに追加し、以後遭遇しない", en: "Blacklist one random opponent permanently." },
  "GM 清零橡皮": { ja: "GM リセット消しゴム", en: "GM Reset Eraser" },
  "随时免费无损重选任意卡牌的副词条装配": { ja: "いつでも無料・無損で任意カードのサブ効果装備を選び直す", en: "Reroll any card's sub-affix loadout for free without loss." },
  "GM 摄影定格": { ja: "GM フォトフリーズ", en: "GM Foil Snapshot" },
  "解锁无水印全幅箔光鉴赏模式": { ja: "透かしなしのフルアート箔光鑑賞を解放", en: "Unlock the watermark-free full-art foil gallery." },
  "GM 奇迹开关": { ja: "GM ミラクルスイッチ", en: "GM Miracle Switch" },
  "随时手动立刻蓄满一次岛屿旅途事件进度条": { ja: "島の旅イベント進行ゲージをいつでも 1 回満タンにする", en: "Instantly fill the island journey event meter once." },

  // Widget drawer, delivery and targeted errors
  "选一张已收录、尚无全幅异画的普通 Book! 卡牌": { ja: "収録済みでフルアート未解放の通常 Book! カードを 1 枚選択", en: "Choose one collected regular Book! card without full art" },
  "所有符合条件的普通 Book! 卡牌均已解锁全幅异画！": { ja: "条件に合う通常 Book! カードはすべてフルアート解放済みです。", en: "Every eligible regular Book! card has full art unlocked!" },
  "赐福": { ja: "祝福", en: "Bless" },
  "全幅已齐，可为出战卡赐福 SS 副词条": { ja: "通常フルアート全種済み · 出撃カードに SS サブ効果を祝福できます", en: "All regular full arts owned — ready to bless a Book! card with an SS sub-affix" },
  "将一张普通版「{name}」变为全幅异画。": { ja: "通常版の「{name}」1 枚をフルアートにします。", en: "Turn one regular copy of {name} into Full Art." },
  "游魂枕带你安全脱身了。": { ja: "遊魂枕で安全に離脱した。", en: "The pillow carried you safely out of the duel." },
  "游魂枕未能带你脱身，本段对决继续。": { ja: "遊魂枕で離脱できなかった。対決を続けよう。", en: "The pillow failed to get you out. This round continues." },
  "本段无法再次使用游魂枕。": { ja: "このラウンドではもう遊魂枕を使えない。", en: "The pillow cannot be used again this round." },
  "孵化 {cur}/{need}": { ja: "孵化 {cur}/{need}", en: "Incubating {cur}/{need}" },
  "孵化进度 {cur}/{need}（破壳后可继续升级至 Lv.{max}）": { ja: "孵化 {cur}/{need}（孵化後は Lv.{max} まで成長）", en: "Incubating {cur}/{need}. After hatching, train up to Lv.{max}." },
  "攒满 {need} 点经验即可破壳，觉醒后可升至 Lv.{max}。": { ja: "経験値 {need} で孵化し、覚醒後は Lv.{max} まで成長します。", en: "Hatch at {need} XP, then train up to Lv.{max}." },
  "普通重复卡获得 2 点基础经验": { ja: "通常の重複カードは基本経験値 2 を獲得", en: "Regular duplicates grant 2 base XP." },
  "获得 6 点基础经验，并解锁第二个副词条槽": { ja: "基本経験値 6 を獲得し、二つ目のサブ効果スロットを解放", en: "Gain 6 base XP and unlock a second sub-affix slot." },
  "点开卡牌，可查看升至下一级所需的经验和效果。": { ja: "カードを開くと、次のレベルに必要な経験値と効果が確認できます。", en: "Open a card to see its next effect and the XP it needs." },
  "第 2 步 · 选择接收「{affix}」的卡牌": { ja: "手順 2 ·「{affix}」を受け取るカードを選ぶ", en: "Step 2 · Choose a card to receive {affix}" },
  "没有卡牌可以接收这条副词条。请选择其他词条。": { ja: "この効果を受け取れるカードがありません。別のサブ効果を選んでください。", en: "No card can receive this sub-affix. Choose another." },
  "目标已持有同种且不低于此阶的副词条。": { ja: "対象は同じ種類で同等以上のサブ効果をすでに持っています。", en: "The target already has this sub-affix at the same or a higher rank." },
  "游魂枕未能脱身": { ja: "遊魂枕での離脱に失敗", en: "Pillow escape failed" },
  "游魂枕脱身（{pct}%）": { ja: "遊魂枕で離脱（{pct}%）", en: "Pillow escape ({pct}%)" },
  "圣光赐福 · SS 词条": { ja: "聖光祝福 · 新 SS サブ効果", en: "Holy Blessing · SS Affix" },
  "常规全幅异画已齐 · 选一张普通 Book! 卡牌赐福 SS 副词条": { ja: "通常フルアート全種済み · 通常 Book! カードを 1 枚選んで SS サブ効果を祝福", en: "All regular full arts owned · Choose a regular Book! card for an SS sub-affix blessing" },
  "暂无可接受大天使赐福的普通 Book! 卡牌。": { ja: "大天使の祝福を受けられる通常 Book! カードがありません。", en: "No eligible regular Book! card is available for Angel's Breath." },
  "常规全幅异画已全部收录，本次点化自动转为圣光赐福：不重复发卡，改为「{affix}」并重置蓄力。": {
    ja: "通常のフルアートはすべて収録済みです。今回は自動的に聖光祝福へ切り替わり、重複カードを出さずに「{affix}」を与えてチャージをリセットします。",
    en: "All regular full arts are already collected. This activation automatically switches to Holy Blessing: no duplicate card is minted, granting \"{affix}\" and resetting the charge.",
  },
  "为「{name}」赐福副词条": { ja: "「{name}」にサブ効果を祝福", en: "Bless \"{name}\" with a Sub-Affix" },
  "圣光赐福完成": { ja: "聖光祝福完了", en: "Holy Blessing Complete" },
  "集齐 3 张兑换券，共鸣引来「017 大天使的气息」": {
    ja: "交換券が 3 枚揃いました。共鳴して「017 大天使の息吹」を呼び寄せられます",
    en: "3 Vouchers ready — resonate to summon \"017 Angel's Breath\"",
  },
  "消耗 3 张兑换券产生共鸣，引来传说中的「017 大天使的气息」。": {
    ja: "交換券を 3 枚消費して共鳴し、伝説の「017 大天使の息吹」を呼び寄せます。",
    en: "Spend 3 Vouchers to resonate and summon the legendary \"017 Angel's Breath\".",
  },
  "消耗 3 张兑换券产生共鸣，将「017 大天使的气息」晋升为全幅异画。": {
    ja: "交換券を 3 枚消費して共鳴し、「017 大天使の息吹」をフルアートへ昇格します。",
    en: "Spend 3 Vouchers to resonate and upgrade \"017 Angel's Breath\" to Full Art.",
  },
  "消耗 3 张兑换券产生共鸣，将「017 大天使的气息」晋升为立体全幅。": {
    ja: "交換券を 3 枚消費して共鳴し、「017 大天使の息吹」を立体フルアートへ昇格します。",
    en: "Spend 3 Vouchers to resonate and upgrade \"017 Angel's Breath\" to 3D Stereo Full Art.",
  },
  "大天使的气息已蓄满，可先前往大天使赐福副词条": {
    ja: "大天使の息吹は満タンです。先に大天使でサブ効果を祝福できます",
    en: "Angel's Breath is full — visit Angel's Breath to bless a sub-affix first",
  },
  "大天使的气息已蓄满，请先点化一张普通卡牌": {
    ja: "大天使の息吹は満タンです。先に通常カードを 1 枚昇華してください",
    en: "Angel's Breath is full — bless one regular card first",
  },
  "多张兑换券可以共鸣，解锁大天使的下一重图鉴形态": {
    ja: "複数の交換券が共鳴し、大天使の次の図鑑形態を解放できます",
    en: "Multiple Vouchers can resonate to unlock Angel's Breath's next finish",
  },
  "「大天使的气息」已蓄满，请先点化卡牌后再使用兑换券加速。": {
    ja: "「大天使の息吹」は満タンです。先にカードを昇華してから交換券で加速してください。",
    en: "\"Angel's Breath\" is already full. Bless a card before accelerating with a Voucher.",
  },
  "大天使的气息已经蓄满，常规全幅已齐时可先前往大天使赐福副词条，再使用兑换券加速。": {
    ja: "大天使の息吹は満タンです。通常フルアート全種済みのため、先に大天使でサブ効果を祝福してから交換券で加速してください。",
    en: "Angel's Breath is full. Since all regular full arts are owned, bless a sub-affix with Angel's Breath first, then accelerate with a Voucher.",
  },
  "「大天使的气息」已蓄满，请先前往大天使赐福副词条后再使用兑换券加速。": {
    ja: "「大天使の息吹」は満タンです。先に大天使でサブ効果を祝福してから交換券で加速してください。",
    en: "\"Angel's Breath\" is already full. Bless a sub-affix with Angel's Breath before accelerating with a Voucher.",
  },
  "兑换券 · 余 {n} 张": { ja: "交換券 · 残り {n} 枚", en: "Vouchers · {n} left" },
  "本次消耗 1 张，推进大天使的气息 {pct}%（最多 {max}%）；当前还差 {hours} 小时，接近满格时只结算剩余部分。": {
    ja: "今回 1 枚を消費し、大天使の息吹を {pct}% 進行（最大 {max}%） · 残り {hours} 時間、満タン間近は残り分だけ反映します。",
    en: "Spend 1 voucher to advance Angel's Breath by {pct}% (up to {max}%). {hours} hours remain; near full, only the remaining amount is counted.",
  },
  "大天使的气息已经蓄满，请先点化一张普通 Book! 卡牌。": { ja: "大天使の息吹は満タンです。先に通常 Book! カードを 1 枚点化してください。", en: "Angel's Breath is full. Awaken one regular Book! card first." },
  "集齐 3 张可引来或升格大天使的气息；已有大天使时，1 张可推进一次蓄力。": { ja: "3 枚集めると大天使の息吹を呼ぶか昇格できます。大天使がいれば 1 枚で 1 回チャージが進みます。", en: "Collect 3 to summon or upgrade Angel's Breath; with an Angel, 1 advances one charge." },
  "消耗 1 张，推进圣息（余 {hours} 小时）": { ja: "1 枚消費 · 聖息を進行（残り {hours} 時間）", en: "Spend 1 · Advance Holy Breath ({hours} hours left)" },
  "兑现圣息共鸣": { ja: "聖息共鳴を引き換える", en: "Redeem Holy Breath resonance" },
  "兑换券尚未满足发动条件": { ja: "交換券の発動条件を満たしていません", en: "Voucher conditions are not met" },
  "当前没有可获得经验的已持有出战卡（未满级且有成长）。": { ja: "経験を得られる所持中の出撃カードがありません（未最大レベルで成長対象のカードのみ）。", en: "No held active card can gain XP (it must not be maxed and must support growth)." },
  "找回 1 张未收录的 B～H 级常规卡，收齐后改领金币": { ja: "未収録の B～H 級通常カードを 1 枚回収。全収録後はコインに変更", en: "Recover 1 uncollected B–H regular card; after completing the set, receive Coins instead" },
  "这张卡已满级，请选择另一张卡喂糖。": { ja: "このカードは最大レベルです。別のカードを選んで糖を与えてください。", en: "This card is max level. Choose another card to feed the candy." },

  // 031 postcard and 032/033 consumable target pickers
  "基础 +{base} 经验（含阶位 +{rb}）": { ja: "基本 +{base} XP（レア度ボーナス +{rb}）", en: "Base +{base} XP (rarity bonus +{rb})" },
  "接收回函经验": { ja: "返信 XP を受け取る", en: "Receive return XP" },
  "暂无可寄出的多余普通重复卡（需持有 2 张以上，且脱拉A梦不可寄出）。": {
    ja: "送れる余分な通常重複カードがありません（2 枚以上所持、トラえもんは対象外）。",
    en: "No spare regular duplicate can be sent (you need 2+ copies; Toraemon is excluded).",
  },
  "选寄出重复卡": { ja: "送る重複カードを選択", en: "Choose a duplicate to send" },
  "选收信强化卡": { ja: "返信 XP の強化先を選択", en: "Choose the card to strengthen" },
  "返回改选寄出卡": { ja: "戻る：送るカードを選び直す", en: "Back: choose a different card to send" },
  "第 1 步 · 选择寄出的多余重复卡（消耗 1 张，当前基础回函 +{base} 经验）": {
    ja: "ステップ 1 · 送る余分な重複カードを選択（1 枚消費、現在の基本返信 XP +{base}）",
    en: "Step 1 · Choose a spare duplicate to send (spends 1; base return XP +{base})",
  },
  "寄出的重复卡稀有度越高，回函额外经验越多（A +2 / S +4 / SS +6），且受 Book! 倍率加成。": {
    ja: "送る重複カードのレア度が高いほど返信 XP が増加（A +2 / S +4 / SS +6）。Book! 倍率も適用されます。",
    en: "Higher-rarity duplicates grant more return XP (A +2 / S +4 / SS +6), also multiplied by Book! bonuses.",
  },
  "第 2 步 · 选择接收回函经验的目标卡牌": { ja: "ステップ 2 · 返信 XP を受け取るカードを選択", en: "Step 2 · Choose the card to receive the return XP" },
  "即将寄出「{src}」（消耗 1 张），回函经验将直接注入「{dst}」。": {
    ja: "「{src}」を 1 枚送り、返信 XP を「{dst}」へ直接注入します。",
    en: "Send one “{src}”; its return XP goes directly into “{dst}”.",
  },
  "下一步：选择接收经验的目标卡": { ja: "次へ：XP の受取先を選択", en: "Next: choose the XP recipient" },
  "寄出「{src}」→ 强化「{dst}」": { ja: "「{src}」を送り → 「{dst}」を強化", en: "Send “{src}” → Boost “{dst}”" },
  "邮路还在准备中": { ja: "郵送ルートを準備中", en: "Mail route is still preparing" },
  "选择目标卡牌 · 剩余 {progress}，用空可在回收屋恢复": {
    ja: "対象カードを選択 · 残り {progress}（空ならリサイクルハウスで回復）",
    en: "Choose a target card · {progress} left (recover empty stock at the Recycle Shop)",
  },
  "经验 +{a}~{b}": { ja: "XP +{a}～{b}", en: "XP +{a}–{b}" },
  "经验 +{a}": { ja: "XP +{a}", en: "XP +{a}" },
  "请选择一张已收录的成长卡牌喂食黄莺糖": {
    ja: "収録済みの成長カードを 1 枚選び、ウグイス糖を与えてください",
    en: "Choose a collected growth card to feed the Oriole Candy.",
  },
  "选择有已装备副词条的目标卡牌 · 剩余 {progress}": {
    ja: "装備済みサブ効果がある対象カードを選択 · 残り {progress}",
    en: "Choose a target card with an equipped sub-affix · {progress} left",
  },
  "当前没有可提升的已装备副词条卡牌，饼干不会产生效果。": {
    ja: "強化できる装備済みサブ効果のあるカードがありません。クッキーは効果を発揮しません。",
    en: "No card has an equipped sub-affix that can be upgraded; the cookie would have no effect.",
  },
  "{h} 小时全词条升 SS": { ja: "全サブ効果を SS に · {h} 時間", en: "All sub-affixes to SS · {h} hours" },
  "请选择一张可入册卡牌服下荷尔蒙饼干": {
    ja: "Book! に入れられるカードを 1 枚選び、ホルモンクッキーを使ってください",
    en: "Choose a card that can enter Book! for the Hormone Cookie.",
  },
  "请选择一张至少有 1 条未达 SS 的已装备副词条卡牌，荷尔蒙饼干才会生效。": {
    ja: "SS 未満の装備済みサブ効果が 1 つ以上あるカードを選んでください。ホルモンクッキーが有効になります。",
    en: "Choose a card with at least one equipped sub-affix below SS for the Hormone Cookie to work.",
  },

  // 003 / 055 / 065 / 068 / 092 status and effect copy
  "当前出战定时卡牌冷却清空并推进一轮；高等级额外推进已装备长蓄力卡与已开始未破壳奇蛋": {
    ja: "出撃中のタイマーをリセットして 1 サイクル進行。高レベルでは装備中の長時間チャージカードと開始済み未孵化の奇蛋も追加進行",
    en: "Reset active timers and advance one cycle; higher levels also advance equipped long-charge cards and started, unhatched eggs",
  },
  "当前没有可加速的已出战定时卡牌，清泉保留（长耗时卡牌不受影响）。": {
    ja: "加速できる出撃中のタイマーカードがありません。清泉は保持されます（長時間チャージには影響しません）。",
    en: "No active timed card can be accelerated. The spring is kept (long-charge cards are unaffected).",
  },
  "倾倒 1440L 清泉，当前暂无可加速的定时卡牌（长耗时卡牌不受影响）。": {
    ja: "1440L の清泉を注ぎました。今は加速できるタイマーカードがありません（長時間チャージには影響しません）。",
    en: "Poured 1440 L of spring water, but no timed card can be accelerated right now (long-charge cards are unaffected).",
  },
  "令定时卡牌立刻就绪，或让长耗时卡牌推进蓄力进度（用空可在回收屋恢复）": {
    ja: "タイマーカードを即時準備完了にするか、長時間チャージの進行を早めます（空ならリサイクルハウスで回復）",
    en: "Make a timed card ready instantly, or advance a long-charge card (recover empty stock at the Recycle Shop)",
  },
  "当前出战没有可回春的定时卡牌或未完成长蓄力。": {
    ja: "出撃中に若返らせられるタイマーカードや未完了の長時間チャージがありません。",
    en: "No active timed card or unfinished long charge can be rejuvenated.",
  },
  "服下魔女的回春药：当前出战定时卡牌冷却清空并立刻推进一轮！": {
    ja: "魔女の若返り薬を使用：出撃中のタイマーをリセットして 1 サイクル進めました！",
    en: "Rejuvenation used: active timers reset and advanced one cycle!",
  },
  "选择一张已出战、已开始且仍有未完成蓄力或冷却的主动卡牌": {
    ja: "出撃中で、開始済みかつ未完了のチャージまたはクールダウンが残るアクティブカードを選択してください",
    en: "Choose an active card that is in the deck, started, and still has unfinished charge or cooldown.",
  },
  "每次投入 10 金币最多增加 2 层怨气；达到 3 层即可影响下场对决，最多 5 层": {
    ja: "10 コインを投入するたび怨気は最大 2 層増加。3 層で次の対決に影響し、最大 5 層",
    en: "Each 10-Coin investment adds up to 2 Grudge; 3 can affect the next duel, up to 5",
  },
  "每次投入 10 金币增加 2 层怨气；达到 3 层即可影响下场对决，最多 5 层": {
    ja: "10 コインを投入するたび怨気 +2。3 層で次の対決に影響し、最大 5 層",
    en: "Each 10-Coin investment adds 2 Grudge; 3 can affect the next duel, up to 5",
  },
  "投币蓄怨 · 10 金币": { ja: "投資して怨気を蓄積 · 10 コイン", en: "Invest to build Grudge · 10 Coins" },
  "怨气已满": { ja: "怨気は満タンです", en: "Grudge is full" },
  "怨气已满（5/5），下场对决自动触发": { ja: "怨気満タン（5/5）。次の対決で自動発動", en: "Grudge full (5/5); it triggers automatically in the next duel" },
  "已蓄 4 层怨气，可影响下场对决；继续投入 10 金币只加 1 层": {
    ja: "怨気を 4 層蓄積。次の対決に影響できます。さらに 10 コイン投入しても +1 層だけです",
    en: "Grudge is at 4 layers and can affect the next duel; another 10-Coin investment adds only 1 layer",
  },
  "短时间内，口袋、鱼塘等收获必定双倍，温养和寄信经验也翻倍": {
    ja: "短時間、ポケットや魚池などの収穫は必ず 2 倍になり、卵の温めと返信 XP も 2 倍になります",
    en: "For a short time, pouch and fish-pond harvests are guaranteed double; egg-warming and mail XP are doubled too",
  },
  "精力爆发": { ja: "精力爆発", en: "Vigor Burst" },
  "精力爆发 · 收获双倍": { ja: "精力爆発 · 収穫 2 倍", en: "Vigor Burst · Double Harvests" },
  "10 分钟内，口袋、鱼塘等收获必定双倍，温养和寄信经验也翻倍": {
    ja: "10 分間、ポケットや魚池などの収穫は必ず 2 倍になり、卵の温めと返信 XP も 2 倍になります",
    en: "For 10 minutes, pouch and fish-pond harvests are guaranteed double; egg-warming and mail XP are doubled too",
  },
  "10 分钟收获双倍": { ja: "10 分間の収穫 2 倍", en: "Double harvests for 10 minutes" },
  "回工作台畅快触发秘宝": { ja: "ワークベンチに戻って秘宝を思い切り発動", en: "Return to the Workbench and trigger the relics freely" },
  "撕下影武者套票，「美肌温泉」热气大幅蓄满！": { ja: "影武者チケット：「美肌温泉」の熱気を大きくチャージしました！", en: "Shadow Ticket: greatly charged the Hot Spring's heat!" },

  // 030 cushion target guidance
  " · 自动": { ja: " · 自動", en: " · Auto" },
  "放入能受增幅的生物卡，软垫会自动托住第一张": {
    ja: "強化対象になる生物カードを入れると、クッションが最初の 1 枚を自動で支えます",
    en: "Add a Creature card that can be boosted; the cushion automatically supports the first one",
  },
  "这张生物当前无法获得软垫增幅，请换一张。": {
    ja: "この生物は現在クッションの強化を受けられません。別のカードを選んでください。",
    en: "This Creature cannot receive the cushion's boost right now. Choose another card.",
  },
  "不占页，自动增强第一张能受增幅的生物。点选可固定目标，再点一次恢复自动。": {
    ja: "ページを使わず、強化対象になる最初の生物を自動強化します。タップで対象を固定し、もう一度タップすると自動選択に戻ります。",
    en: "Uses no page and automatically boosts the first eligible Creature. Tap to lock a target; tap again to return to auto-select.",
  },

  // Field Guide additions
  "卡位不够，怎么放下更多张卡？": { ja: "カード枠が足りないとき、どう増やす？", en: "How do I fit more cards?" },
  "怎么让卡片不占页？": { ja: "カードをページ 0 にするには？", en: "How can a card use no pages?" },
  "030、035、080、673 天生不占页。066 魔女的瘦身药能赋予或提升「扩容」词条。装上后，A 级最多占半页，S 级不占页，SS 级还增加 1 页。瘦身药初始可给 3 张卡使用，升到 7 级可给 9 张。": {
    ja: "030・035・080・673 は元から 0 ページです。066 魔女のスリム薬は「拡張」サブ効果を付与・強化します。装備後は A 級が最大半ページ、S 級が 0 ページ、SS 級はさらに 1 ページ増加。スリム薬は初期 3 枚、Lv.7 で 9 枚まで使えます。",
    en: "030, 035, 080, and 673 use no pages by default. 066 Witch's Slimming Potion grants or upgrades Expand: rank A uses at most half a page, S uses none, and SS adds 1 page. It starts with 3 targets and reaches 9 at level 7.",
  },
  "第一套卡组怎么摆？": { ja: "最初のデッキはどう並べる？", en: "How should I arrange my first deck?" },
  "先放脱拉A梦，每 5 分钟得 16 金币。把一坪的密林放在左边，每份就有 32 金币。扩容后可以继续加产金卡，每张都能拿到完整收益。": {
    ja: "まずトラエモンを配置すると、5 分ごとに 16 コイン。左に一坪の密林を置くと 32 コイン。ページを増やしても各カードは本来の収益を得られます。",
    en: "Start with Toraemon for 16 Coins every 5 minutes. Put Patch of Forest on its left to earn 32. Expand the Book and add more producers. Each keeps its full yield.",
  },
  "贤者的海蓝宝石怎么摆？": {
    ja: "賢者のアクアマリンはどこに置く？",
    en: "Where should I place Sage’s Aquamarine?",
  },
  "把它放在想加强的卡左边。1 级时，宝石左侧每有 1 张出战卡，右邻主效果就多 1%。左侧放 20 张就是 +20%，不占页的卡也算。": {
    ja: "強化したいカードのすぐ左に置きます。Lv.1 なら宝石の左にある出撃カード 1 枚につき右隣の主効果 +1%。20 枚なら +20%。ページを使わないカードも数えます。",
    en: "Put it immediately to the left of the card you want to boost. At level 1, each active card to the gem’s left adds 1% to its right neighbor’s main effect. With 20 cards, that’s +20%. Zero-page cards count too.",
  },
  "换阵会改变已经存下的金币吗？": { ja: "デッキ変更で貯めたコインは変わる？", en: "Does changing decks change saved Coins?" },
  "按份产金、陈酿和养鱼都会记住已攒部分的价值，换阵只改变之后新攒的部分。领取时仍可触发双倍。": {
    ja: "回数制の生成・熟成・養魚は貯めた分の価値を保持します。デッキ変更で変わるのは、その後に貯める分だけです。受取時の 2 倍も発動します。",
    en: "Per-charge producers, aging, and fish ponds preserve the value already saved. A deck change affects only new charges. A double payout can still trigger when you claim.",
  },
  "加成可以接力吗？": { ja: "強化をリレーできますか？", en: "Can boosts be relayed?" },
  "增益卡看自身等级、异画和词条。密林和蓝色行星的同类加成相加，变色龙猫按自己的模仿强度加入。多张增益卡一起扶持主力，比把增益传来传去更有效。": {
    ja: "強化カードは自身のレベル・異画・効果を参照します。密林と青い惑星の同種強化は加算され、カメレオンキャットは自身の模倣強度で加わります。強化カードを複数で主力に重ねる方が、強化を伝え回すより有効です。",
    en: "Boost cards use their own level, full art, and affixes. Same-type boosts from Jungle and Blue Planet add together; Chameleon Cat joins at its own mimic strength. Stacking boosts on the main card is better than relaying them.",
  },
  "一坪的海岸线从 1 级到 3 级分别增加 4、5、6 页。057 藏身处不动产增加 2 页，039 大政治家的蛋孵化后增加 2 页。035 变色龙猫自身不占页并加 1 页，拟态 002 或 057 时还能复制加页效果。固定页数不随增幅翻倍。": {
    ja: "一坪の海岸線はレベル順に 4、5、6 ページ増やします。057 と孵化後の 039 は初期で各 2 ページ。035 はページを使わず 1 ページ増やし、002 または 057 の増ページも模倣できます。固定のページ数は倍率で倍増しません。",
    en: "One Patch of Shore adds 4, 5, then 6 pages. At base level, 057 and hatched 039 each add 2. Card 035 uses no page, adds one, and can copy the pages from 002 or 057. Multipliers do not double fixed pages.",
  },
  "普通重复卡基础经验为 2 点，指定包和指定三连为 4 点，稀有包为 6 点。抽到全幅异画的基础经验为 6 点，首次收录也能获得。黄莺糖可以喂给想培养的卡。": {
    ja: "通常の重複は基本経験値 2、指定パックと指定三連は 4、レアパックは 6。フルアートは初入手でも基本経験値 6。育てたいカードにはウグイスキャンディーを与えられます。",
    en: "A regular duplicate grants 2 base XP, or 4 from a Specified pack or triple and 6 from a Rare pack. Full Art grants 6 base XP even on first discovery. Feed candy to a card you want to train.",
  },
  "点开卡片即可查看下一级所需经验和效果。一坪的海岸线共 3 级，大天使的气息共 7 级，支配者的祝福获得时就是满级。大师蛋要先孵化。": {
    ja: "カードを開くと次のレベルまでの経験値と効果が分かります。一坪の海岸線は 3 段階、大天使の息吹は 7 段階。支配者の祝福は入手時に最高レベルです。達人の卵は先に孵化させます。",
    en: "Open a card to see the XP required and its next effect. One Patch of Shore has 3 levels, Angel’s Breath has 7, and Ruler’s Blessing starts at max level. Hatch Master Eggs before leveling them.",
  },
  "购满 20 包后，再用金币买基础包，有 20% 机会加送一张已持有且未满级的 B～D 级普通成长卡。开包播报速度可在设置里调整。": {
    ja: "20 パック購入後、コインで基本パックを買うと 20% で、所持中で育成途中の B～D ランク通常カードをもう 1 枚獲得。開封の表示速度は設定で変更できます。",
    en: "After buying 20 packs, each Basic pack bought with Coins has a 20% chance to include another regular B–D card you own that can still level up. Adjust the reveal speed in Settings.",
  },
  "距升级还差几张？": { ja: "あと何枚でレベルアップ？", en: "How many cards until the next level?" },
  "点开卡片可看还差多少经验。SS 卡共 3 级，累计 4、12 点升级。常规 S、A、B～D 卡共 7 级，满级分别需要 32、27、24 点。大师蛋先孵满 12 格，破壳后再成长，大政治家的蛋共 5 级。": {
    ja: "カードを開くと必要な経験値を確認できます。SS は 3 レベルで累計 4・12 点。通常の S・A・B～D は 7 レベルで、最大まで 32・27・24 点が必要です。マスターエッグは 12 マス孵化してから成長し、大政治家の卵は 5 レベルです。",
    en: "Open a card to see the XP needed. SS has 3 levels, reached at 4 and 12 total XP. Regular S, A, and B–D have 7 levels, requiring 32, 27, and 24 XP to max. Hatch the Master Egg through 12 cells first; the Great Politician's Egg has 5 levels.",
  },
  "一直开到重复卡怎么办？": { ja: "重複カードばかり出るときは？", en: "What if I keep opening duplicate cards?" },
  "每次花金币开常规包却没有新卡，下次付费开同款包时，首张同稀有度的新卡就多一份抽取权重。连续重复可累积，抽到新卡重置。用券不累积，也不消耗。": {
    ja: "コインで通常パックを開けて新カードが出なかった回数は、次に同じパックを有料で開けると、最初の 1 枚の抽選でそのレア度の未収録カード全候補に重みを追加します。連続重複で蓄積し、新カードでリセット。券で開封しても連続重複カウントは変わりません。",
    en: "Each paid regular pack opened with no new card increases the relative weights of all uncollected candidates of that rarity on the first draw of your next paid pack of that type. Repeats stack; a new card resets the streak. Opening with a ticket does not change the duplicate-streak count.",
  },

  // Updated error / status copy
  "对手发动偷窃时，有 45% 机会把目标换成赝品，并令对手震晕一回合。": {
    ja: "相手が盗むとき 45% で対象を偽物に替え、相手を 1 ターン気絶させます。",
    en: "When the opponent steals, there is a 45% chance to swap the target for a decoy and stun the opponent for one turn.",
  },
  "被偷时可能掉包": { ja: "盗まれると入れ替わることがあります", en: "May be swapped when stolen" },

  // Additional Field Guide help for the team-bonus curve
  "多张全队加成怎么算？": { ja: "複数の全体強化はどう計算する？", en: "How are multiple team bonuses calculated?" },
  "同类全队加成直接相加。比如睡眠少女提速 10%，再加上觉醒后的蛋提速 6%，全队就提速 16%。产金和提速分开算。": {
    ja: "同種の全体効果は足し算です。眠り少女の速度 +10% と孵化した卵の +6% で全体の速度は +16%。コイン生産量と速度は別々に計算します。",
    en: "Team bonuses of the same kind add together. A 10% speed boost plus 6% from a hatched egg gives everyone 16% more speed. Coin yield and speed are separate.",
  },
});

// The page thresholds are assembled from BOOK_PAGE_UNLOCKS in FieldGuide, so
// translate the whole help sentence without hard-coding a second balance table.
const pageHelpRe = /^初始有 3 页。持有不同卡牌达到 ([0-9、]+) 种，基础容量就会依次升到 ([0-9、]+) 页。多数卡占 1 页，卡面会标出例外。$/;
const bonusLabels = [
  [/^妖精王 · 经验 \+([\d.]+)%$/, "妖精王 · 経験値 +$1%", "Fairy King · EXP +$1%"],
  [/^妖精王 · 左右每次经验 \+(\d+) 点$/, "妖精王 · 左右隣接カードの経験値 +$1", "Fairy King · Adjacent-card EXP +$1"],
  [/^睡眠少女 · 提速 \+([\d.]+)%$/, "睡眠少女 · 速度 +$1%", "Sleeping Girl · Speed +$1%"],
  [/^人鱼歌声 · 产金 \+([\d.]+)%$/, "人魚の歌 · コイン生産 +$1%", "Mermaid Song · Coin yield +$1%"],
  [/^小矮人 · 离线 \+([\d.]+)%$/, "働く小人 · オフライン +$1%", "Night Shift Dwarves · Offline +$1%"],
  [/^离线提速 ([\d.]+)%，在线提速 ([\d.]+)%$/, "オフライン速度 +$1%、オンライン速度 +$2%", "Speed +$1% offline, +$2% online"],
  [/^蓝色行星 · 宝石 ×([\d.]+)$/, "ブループラネット · 宝石効果 ×$1", "Blue Planet · Gems ×$1"],
  [/^右侧宝石效果 ×([\d.]+)，图鉴产金 \+([\d.]+)%$/, "右側の宝石効果 ×$1、図鑑によるコイン生産 +$2%", "Gems to the right ×$1, collection coin bonus +$2%"],
  [/^增强右侧宝石。图鉴每收录 (\d+) 种卡，全队产金 \+([\d.]+)%。$/, "右側の宝石を強化。図鑑登録 $1 種ごとに全体のコイン生産量 +$2%。", "Boosts gems to the right. Every $1 distinct cards recorded adds $2% team coin yield."],
];
registerPatterns(
  bonusLabels.map(([pattern, ja]) => [pattern, ja]),
  bonusLabels.map(([pattern, , en]) => [pattern, en]),
);

registerPatterns(
  [[pageHelpRe, (_match, counts, pages) => `初期は 3 ページ。異なるカードを ${counts} 種集めると、基本容量は ${pages} ページへ順に増えます。通常は 1 ページで、例外はカード表示に記載されます。`]],
  [[pageHelpRe, (_match, counts, pages) => `Start with 3 pages. Collecting ${counts.replaceAll("、", ", ")} different cards raises base capacity to ${pages.replaceAll("、", ", ")} pages in order. Most cards use 1 page; exceptions are shown on the card.`]],
);

// Runtime status strings with level- or state-dependent numbers.
const waterJarStatusRe = /^倾倒 1440L 清泉，全场 (\d+) 张定时卡牌冷却缩短 (\d+)%！$/;
const vigorStatusRe = /^精力增强药生效！接下来 (\d+) 分钟，口袋、鱼塘等收获必定双倍，温养和寄信经验也翻倍。$/;
const grudgeReadyRe = /^已蓄 (\d+) 层怨气，可影响下场对决；继续投入 10 金币可加 2 层$/;
const grudgeBuildingRe = /^每次投入 10 金币增加 2 层怨气（当前 (\d+)\/5）$/;
const rejuvenateStatusRe = /^服下魔女的回春药：当前出战定时卡牌冷却清空并推进一轮，已装备长蓄力卡与已开始未破壳奇蛋进度 \+(\d+)%！$/;
const cookieStatusRe = /^「(.+?)」吃下荷尔蒙饼干，(\d+) 小时内所有副词条升至 SS 级！$/;
const shadowArrivalRe = /^撕下影武者套票代班，「(.+?)」到货倒计时缩短 (\d+)%！$/;
const shadowRepairRe = /^撕下影武者套票代班，「(.+?)」修补倒计时缩短 (\d+)%！$/;
const shadowChargeRe = /^撕下影武者套票代班，「(.+?)」蓄力进度快进 \+(\d+)%！$/;
const shadowReadyRe = /^撕下影武者套票，「(.+?)」立刻蓄满就绪！$/;
const angelAffixBlessRe = /^圣光赐福！全部常规全幅已齐，大天使的气息为「(.+?)」赋予【(.+?) (S|SS)】副词条！$/;
const angelAffixKeptRe = /^圣光赐福！「(.+?)」的【(.+?)】已达同阶或满阶，大天使的气息完成本轮祈愿并重新蓄力！$/;
registerPatterns(
  [
    [waterJarStatusRe, (_match, count, pct) => `1440L の清泉を注ぎ、${count} 枚のタイマーカードを ${pct}% 加速しました！`],
    [vigorStatusRe, (_match, minutes) => `精力増強薬が発動！次の ${minutes} 分間、ポケットや魚池などの収穫は必ず 2 倍になり、卵の温めと返信 XP も 2 倍です。`],
    [grudgeReadyRe, (_match, layers) => `怨気を ${layers} 層蓄積。次の対決に影響できます。さらに 10 コインで 2 層追加できます`],
    [grudgeBuildingRe, (_match, layers) => `10 コインごとに怨気 +2（現在 ${layers}/5）`],
    [rejuvenateStatusRe, (_match, pct) => `魔女の若返り薬を使用：出撃中のタイマーをリセットして 1 サイクル進め、装備中の長時間チャージカードと開始済み未孵化の奇蛋を +${pct}% 進行！`],
    [cookieStatusRe, (_match, name, hours) => `「${name}」がホルモンクッキーを食べ、${hours} 時間すべてのサブ効果が SS になります！`],
    [shadowArrivalRe, (_match, name, pct) => `影武者チケットで代行：「${name}」の到着までの時間を ${pct}% 短縮しました！`],
    [shadowRepairRe, (_match, name, pct) => `影武者チケットで代行：「${name}」の修復時間を ${pct}% 短縮しました！`],
    [shadowChargeRe, (_match, name, pct) => `影武者チケットで代行：「${name}」のチャージを +${pct}% 進めました！`],
    [shadowReadyRe, (_match, name) => `影武者チケット：「${name}」を即時準備完了にしました！`],
    [angelAffixBlessRe, (_match, name, affix, rank) => `聖光祝福！通常フルアート全種済みのため、大天使の息吹が「${translateToken(name, "ja")}」に【${translateToken(affix, "ja")} ${rank}】サブ効果を付与しました！`],
    [angelAffixKeptRe, (_match, name, affix) => `聖光祝福！「${translateToken(name, "ja")}」の【${translateToken(affix, "ja")}】はすでに同ランクまたは最大のため、大天使の息吹は今回の祈りを終えて再チャージに入りました！`],
  ],
  [
    [waterJarStatusRe, (_match, count, pct) => `Poured 1440 L of spring water and shortened ${count} timed-card cooldowns by ${pct}%!`],
    [vigorStatusRe, (_match, minutes) => `Vigor Burst active! For the next ${minutes} minutes, pouch and fish-pond harvests are guaranteed double; egg-warming and mail XP are doubled too.`],
    [grudgeReadyRe, (_match, layers) => `Grudge is at ${layers} layers and can affect the next duel. Invest 10 Coins for 2 more layers.`],
    [grudgeBuildingRe, (_match, layers) => `Each 10-Coin investment adds 2 Grudge (${layers}/5).`],
    [rejuvenateStatusRe, (_match, pct) => `Rejuvenation used: active timers reset and advance one cycle; equipped long-charge cards and started, unhatched eggs advance +${pct}%!`],
    [cookieStatusRe, (_match, name, hours) => `"${name}" ate the Hormone Cookie; all sub-affixes become SS for ${hours} hours!`],
    [shadowArrivalRe, (_match, name, pct) => `Shadow Ticket delegation: "${name}" arrival time shortened by ${pct}%!`],
    [shadowRepairRe, (_match, name, pct) => `Shadow Ticket delegation: "${name}" repair time shortened by ${pct}%!`],
    [shadowChargeRe, (_match, name, pct) => `Shadow Ticket delegation: "${name}" charge advanced by ${pct}%!`],
    [shadowReadyRe, (_match, name) => `Shadow Ticket: "${name}" is ready instantly!`],
    [angelAffixBlessRe, (_match, name, affix, rank) => `Holy Blessing! With all regular full arts collected, Angel's Breath bestowed [${translateToken(affix, "en")} ${rank}] onto "${translateToken(name, "en")}"!`],
    [angelAffixKeptRe, (_match, name, affix) => `Holy Blessing! "${translateToken(name, "en")}" already has [${translateToken(affix, "en")}] at that rank or higher, so Angel's Breath completed this cycle and began recharging!`],
  ],
);
