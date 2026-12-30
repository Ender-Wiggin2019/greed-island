/* Ordered trilingual regex pattern translators (ja / en) for Slice 2 dynamic
 * strings and runtime concatenations.
 *
 * Covers every player-visible template literal and composed message across:
 *   - src/spell-engine.js
 *   - src/adventure-actions.js
 *   - src/domain/event-engine.ts
 *   - src/domain/consumables.ts
 */

import { getRegisteredDicts, registerPatterns, translateCardName, tx } from "./index.js";

function lookupDict(key, lang) {
  const dicts = getRegisteredDicts();
  const map = lang === "ja" ? dicts.ja : dicts.en;
  return map.get(key);
}

/** Translate a card / spell name using card-locales.json first, then dict. */
function tCard(name, lang) {
  if (!name) return "";
  const mapped = translateCardName(name, lang);
  if (mapped !== name) return mapped;
  const hit = lookupDict(name, lang);
  return hit !== undefined ? hit : name;
}

/** Translate an NPC name, event title, affix name, pack name, or dict phrase. */
function tTerm(text, lang) {
  if (!text) return "";
  const hit = lookupDict(text, lang);
  if (hit !== undefined) return hit;
  const card = translateCardName(text, lang);
  return card !== text ? card : text;
}

/** Translate one or more bracketed card names like 「掌上人鱼」「金粉少女」. */
function tCardList(raw, lang) {
  const names = [];
  raw.replace(/「([^」]+)」/g, (_, inner) => {
    names.push(tCard(inner, lang));
    return "";
  });
  if (names.length === 0) return tCard(raw, lang);
  if (lang === "ja") return names.map((n) => `「${n}」`).join("");
  if (names.length === 1) return `"${names[0]}"`;
  if (names.length === 2) return `"${names[0]}" and "${names[1]}"`;
  return `${names.slice(0, -1).map((n) => `"${n}"`).join(", ")}, and "${names[names.length - 1]}"`;
}

/** Join an optional translated prefix sentence with a translated suffix cleanly. */
function joinSentence(head, tail, lang) {
  if (!head) return tail;
  const prefix = tx(head, lang);
  if (lang === "en") return `${prefix.trimEnd()} ${tail}`;
  return `${prefix}${tail}`;
}

/** Translate a pack voucher label like 指定包券 / 基础包券 / 稀有包券. */
function tVoucherLabel(label, lang) {
  const hit = lookupDict(label, lang);
  if (hit !== undefined) return hit;
  if (label.endsWith("券")) {
    const base = label.slice(0, -1);
    const pack = tTerm(base, lang);
    return lang === "ja" ? `${pack}券` : `${pack} Voucher`;
  }
  return tTerm(label, lang);
}

function makePackRewardJa(coins, extraPack, extraSpells, extraCandy) {
  let out = `+${coins} コインを獲得`;
  if (extraPack) out += "、パック券 ×1 付属";
  if (extraSpells) out += "、実用呪文カード付属";
  if (extraCandy) out += "、ウグイスキャンディー ×1 付属";
  return out;
}

function makePackRewardEn(coins, extraPack, extraSpells, extraCandy) {
  const parts = [`Gained +${coins} Coins`];
  if (extraPack) parts.push("Pack Voucher ×1");
  if (extraSpells) parts.push("handy Spell Cards");
  if (extraCandy) parts.push("Parrot Candy ×1");
  return parts.join(", plus ");
}

/* ========================================================================== */
/* Japanese Pattern Rules (patternsJa)                                        */
/* ========================================================================== */

const patternsJa = [
  /* ---------- A. Compound / Suffix Splitters (run first) ---------- */
  [
    /^([\s\S]+?)（本存档 (\d+) 次永久减页额度已全部用完）$/,
    (_, head, max) => `${tx(head, "ja")}（このセーブの永久減ページ枠 ${max} 回をすべて使用済み）`,
  ],
  [
    /^（本存档 (\d+) 次永久减页额度已全部用完）$/,
    (_, max) => `（このセーブの永久減ページ枠 ${max} 回をすべて使用済み）`,
  ],
  [
    /^([\s\S]+?)（「([^」]+)」已用空，卡牌保留，可放入「036 回收屋」缓慢恢复或再抽到同卡补满）$/,
    (_, head, name) =>
      `${tx(head, "ja")}（「${tCard(name, "ja")}」は空になりましたがカードは保持され、「036 リサイクルルーム」で徐々に回復するか、同じカードを引いて全回復できます）`,
  ],
  [
    /^（「([^」]+)」已用空，卡牌保留，可放入「036 回收屋」缓慢恢复或再抽到同卡补满）$/,
    (_, name) =>
      `（「${tCard(name, "ja")}」は空になりましたがカードは保持され、「036 リサイクルルーム」で徐々に回復するか、同じカードを引いて全回復できます）`,
  ],
  [
    /^([\s\S]+?)\n\n(【隐藏彩蛋】[\s\S]+)$/,
    (_, head, tail) => `${tx(head, "ja")}\n\n${tx(tail, "ja")}`,
  ],
  [
    /^([\s\S]+?) · (指定包券 ×\d+|红宝石印记 \+\d+（\d+\/\d+）|村民感恩 \+\d+ 金币|隐藏彩蛋：[\s\S]+|卡牌 ×\d+|奇运积蓄 \+\d+|[^\s·]+券 ×\d+|本轮返奖[\s\S]+)$/,
    (_, head, tail) => `${tx(head, "ja")} · ${tx(tail, "ja")}`,
  ],
  [
    /^([\s\S]+?) 护手胜利奖励 \+(\d+) 金币$/,
    (_, head, n) => `${tx(head, "ja")} 籠手勝利ボーナス +${n} コイン`,
  ],
  [
    /^\s*护手胜利奖励 \+(\d+) 金币$/,
    (_, n) => `籠手勝利ボーナス +${n} コイン`,
  ],
  [
    /^(?:([\s\S]+[。！？\n]))?拆弹奖励：全幅包券 1 张。$/,
    (_, head) => joinSentence(head, "解除報酬：フルアートパック券 1 枚。", "ja"),
  ],
  [
    /^(?:([\s\S]+[。！？\n]))?下一包多开 1 张。$/,
    (_, head) => joinSentence(head, "次のパックの開封枚数が +1 枚増える。", "ja"),
  ],
  [
    /^(?:([\s\S]+[。！？\n]))?名单上提到：([^。]+)。$/,
    (_, head, title) => joinSentence(head, `名簿に記載：${tTerm(title, "ja")}。`, "ja"),
  ],
  [
    /^(?:([\s\S]+[。！？\n]))?游魂枕护住了你，没有任何损失。$/,
    (_, head) => joinSentence(head, "遊魂枕があなたを守り、損失を一切受けなかった。", "ja"),
  ],
  [
    /^(?:([\s\S]+[。！？\n]))?你已持有「([^」]+)」，对方改赠 (\d+) 金币。$/,
    (_, head, name, coins) =>
      joinSentence(head, `「${tCard(name, "ja")}」はすでに所持しているため、代わりに ${coins} コインを贈られた。`, "ja"),
  ],
  [
    /^(?:([\s\S]+[。！？\n]))?线索：([^。]+)。$/,
    (_, head, title) => joinSentence(head, `手がかり：${tTerm(title, "ja")}。`, "ja"),
  ],
  [
    /^(?:([\s\S]+[。！？\n]))?金粉袋子装满了，获得指定包券 ×(\d+)。$/,
    (_, head, times) => joinSentence(head, `金粉袋がいっぱいになり、指定ポケットパック券 ×${times} を獲得！`, "ja"),
  ],
  [
    /^(?:([\s\S]+[。！？\n]))?悬赏令兑现：200 金币与稀有包券。$/,
    (_, head) => joinSentence(head, "懸賞令を達成：200 コインとレアパック券を獲得。", "ja"),
  ],
  [
    /^(?:([\s\S]+[。！？\n]))?完胜的念压震散了念弹，生命之音解除。$/,
    (_, head) => joinSentence(head, "完勝のオーラが念爆弾を吹き飛ばし、命の音が解除された。", "ja"),
  ],
  [
    /^(?:([\s\S]+[。！？\n]))?「净化」修好了故障的疯狂博士整形机器！$/,
    (_, head) => joinSentence(head, "「浄化（ピュリファイ）」が故障したマッド博士の整形マシーンを修復した！", "ja"),
  ],
  [
    /^(?:([\s\S]+[。！？\n]))?「净化」驱散了怪疾！「163 生病的村民」痊愈蜕变为「263 健康的村民」，村民感恩送上 25 金币！$/,
    (_, head) =>
      joinSentence(
        head,
        "「浄化（ピュリファイ）」が奇病を祓った！「163 病気の村人」は全快して「263 元気な村人」に変わり、お礼に 25 コインを贈ってくれた！",
        "ja",
      ),
  ],
  [
    /^(?:([\s\S]+[。！？\n]))?清澄念光净化周身负面状态，获赠 25 金币。$/,
    (_, head) => joinSentence(head, "清らかな念の光が身の回りの不調を浄化し、25 コインを得た。", "ja"),
  ],
  [
    /^(?:([\s\S]+[。！？\n]))?生命之音引爆，炸飞了 (\d+) 金币。$/,
    (_, head, loss) => joinSentence(head, `命の音が起爆し、${loss} コインが吹き飛んだ。`, "ja"),
  ],

  /* ---------- B. src/spell-engine.js Templates ---------- */
  [/^「([^」]+)」需要先选一张卡$/, (_, name) => `「${tCard(name, "ja")}」は先にカードを 1 枚選択してください`],
  [/^「([^」]+)」只能在对决中施放$/, (_, name) => `「${tCard(name, "ja")}」はデュエル中のみ使用できます`],
  [/^「([^」]+)」不能在对决中施放$/, (_, name) => `「${tCard(name, "ja")}」はデュエル中には使用できません`],
  [/^没有可用的「([^」]+)」$/, (_, name) => `使用可能な「${tCard(name, "ja")}」がありません`],
  [
    /^「([^」]+)」刷出了 ([A-Z]+) 阶「([^」]+)」。$/,
    (_, card, rank, affix) => `「${tCard(card, "ja")}」にランク ${rank} の特性「${tTerm(affix, "ja")}」が発現した。`,
  ],
  [/^「([^」]+)」没有显出新的词条。$/, (_, card) => `「${tCard(card, "ja")}」に新たな特性は現れなかった。`],
  [
    /^再生生效！「([^」]+)」恢复满额 (\d+)\/(\d+)！$/,
    (_, card, cur, max) => `リサイクル発動！「${tCard(card, "ja")}」が満タン（${cur}/${max}）に全回復した！`,
  ],
  [
    /^(\d+) 张多余的「([^」]+)」换成了 (\d+) 金币。$/,
    (_, n, card, coins) => `余剰の「${tCard(card, "ja")}」${n} 枚を ${coins} コインに換金した。`,
  ],
  [/^宝签化作了「([^」]+)」。$/, (_, card) => `宝籤（ロトリー）が「${tCard(card, "ja")}」に変わった。`],
  [
    /^拟态变出 1 张「([^」]+)」（突破进度 \+1 张）！$/,
    (_, card) => `擬態で「${tCard(card, "ja")}」を 1 枚生み出した（限界突破 +1）！`,
  ],
  [
    /^路标指向「([^」]+)」，接下来 3 包它更容易出现。$/,
    (_, card) => `道標が「${tCard(card, "ja")}」を指し示した。次の 3 パックで出やすくなる。`,
  ],
  [/^解析出线索：([^。]+)。$/, (_, title) => `手がかりを特定：${tTerm(title, "ja")}。`],
  [/^通讯那头的猎人寄来了「([^」]+)」。$/, (_, card) => `交信先のハンターが「${tCard(card, "ja")}」を送ってくれた。`],
  [/^([^。]+)出现在你面前。$/, (_, npc) => `${tTerm(npc, "ja")}が目の前に現れた。`],
  [/^你来到了「([^」]+)」。$/, (_, title) => `「${tTerm(title, "ja")}」に到着した。`],
  [
    /^狼群围猎压迫：控住对手 (\d+) 回合(?:，震落 (\d+) 金币)?(并逼露 1 张暗牌)?。$/,
    (_, turns, coins, reveal) =>
      `群狼の包囲圧迫：相手を ${turns} ターン拘束${coins ? `し ${coins} コインを弾き落とし` : ""}${reveal ? "、伏せカードを 1 枚暴いた" : ""}。`,
  ],
  [/^破甲加成：多抢了 (\d+) 金币。$/, (_, b) => `装甲貫通ボーナス：さらに ${b} コイン奪取。`],
  [
    /^「防壁」挡下了你的「([^」]+)」。$/,
    (_, spell) => `相手の「防壁（ディフェンシブウォール）」があなたの「${tCard(spell, "ja")}」を弾いた。`,
  ],
  [/^扒手得手，摸走了(「.+」)。$/, (_, loot) => `掏摸成功！${tCardList(loot, "ja")}をかすめ取った。`],
  [/^扒手摸走了 (\d+) 金币。$/, (_, coins) => `掏摸で ${coins} コインをかすめ取った。`],
  [/^窃盗精准得手，偷走了(「.+」)！$/, (_, loot) => `シーフ見事成功！${tCardList(loot, "ja")}を鮮やかに盗み出した！`],
  [/^窃盗偷走了 (\d+) 金币。$/, (_, coins) => `シーフで ${coins} コインを盗み出した。`],
  [
    /^强夺得手，一把夺走了(「.+」)！对手愣在原地，趁现在打出「同行」带卡脱身！$/,
    (_, loot) =>
      `強奪成功！${tCardList(loot, "ja")}を一気に奪い取った！相手が呆然としている今、「同行（アカンパニー）」で戦利品ごと脱出しよう！`,
  ],
  [/^强夺得手，一把夺走了(「.+」)！$/, (_, loot) => `強奪成功！${tCardList(loot, "ja")}を一気に奪い取った！`],
  [/^强夺抢走了 (\d+) 金币。$/, (_, coins) => `強奪で ${coins} コインを奪い取った。`],
  [
    /^无声复制出一张「([^」]+)」，对手毫无察觉（警戒 \+0）！$/,
    (_, card) => `無音で「${tCard(card, "ja")}」を 1 枚複製！相手はまったく気づいていない（警戒 +0）！`,
  ],
  [
    /^用「([^」]+)」换走了「([^」]+)」。$/,
    (_, given, taken) => `「${tCard(given, "ja")}」と引き換えに「${tCard(taken, "ja")}」を交換した。`,
  ],
  [
    /^顺手塞了张假货过去，白换走了「([^」]+)」！$/,
    (_, taken) => `偽物をこっそり押し付け、タダ同然で「${tCard(taken, "ja")}」をせしめた！`,
  ],
  [/^交换得手，换来了「([^」]+)」。$/, (_, taken) => `交換成功！「${tCard(taken, "ja")}」を手に入れた。`],
  [/^交换换来了 (\d+) 金币。$/, (_, coins) => `交換で ${coins} コインを手に入れた。`],
  [
    /^征收了 (\d+) 金币(?:和(「.+」))?！$/,
    (_, coins, loot) => `徴収成功！${coins} コイン${loot ? `と${tCardList(loot, "ja")}` : ""}を取り立てた！`,
  ],
  [
    /^投石正中，砸落 (\d+) 金币(并震翻 1 张暗牌)?！$/,
    (_, amt, rev) => `ストーンスロー命中！${amt} コインを弾き落とし${rev ? "、伏せカードを 1 枚めくった" : ""}！`,
  ],
  [
    /^凶弹命中！震晕对手并砸落 (\d+) 金币(、震翻 1 张暗牌)?！$/,
    (_, amt, rev) => `凶弾命中！相手を気絶させて ${amt} コインを弾き落とし${rev ? "、さらに伏せカードを 1 枚めくった" : ""}！`,
  ],
  [
    /^凶弹命中！对手被震晕在原地(，还震翻了 1 张暗牌)?！$/,
    (_, rev) => `凶弾命中！相手はその場で気絶した${rev ? "うえ、伏せカードも 1 枚めくれた" : ""}！`,
  ],
  [
    /^磁力牵制住对手退路（2 回合禁逃），顺势吸走(「.+」)！$/,
    (_, loot) => `マグネティックフォースで相手の退路を封じ（2 ターン逃走不可）、そのまま${tCardList(loot, "ja")}を引き寄せた！`,
  ],
  [
    /^磁力牵制住对手退路，吸来 (\d+) 金币！$/,
    (_, coins) => `マグネティックフォースで相手の退路を封じ、${coins} コインを引き寄せた！`,
  ],
  [/^「离开」生效，(.+)被逐出了岛屿。$/, (_, npc) => `「離脱（リーブ）」発動！${tTerm(npc, "ja")}を島外へ追い出した。`],
  [/^「左迁」生效，(.+)被送到了岛上某处。$/, (_, npc) => `「左遷（レルゲイト）」発動！${tTerm(npc, "ja")}を島のどこかへ飛ばした。`],
  [
    /^「初心」生效，(.+?)被送回了起点(?:，慌乱中掉下了「([^」]+)」)?。$/,
    (_, npc, card) =>
      `「デパーチャー」発動！${tTerm(npc, "ja")}をスタート地点へ戻した${card ? `。慌てて落とした「${tCard(card, "ja")}」を回収した` : ""}。`,
  ],
  [/^(.+)抢回了「([^」]+)」。$/, (_, npc, card) => `${tTerm(npc, "ja")}が「${tCard(card, "ja")}」を奪い返した。`],
  [/^(.+)抢回了 (\d+) 金币战利品。$/, (_, npc, amt) => `${tTerm(npc, "ja")}が戦利品の ${amt} コインを奪い返した。`],
  [/^(.+)什么也没摸到。$/, (_, npc) => `${tTerm(npc, "ja")}は何も掴めなかった。`],
  [/^(.+)从你钱袋里顺走了 (\d+) 金币。$/, (_, npc, amt) => `${tTerm(npc, "ja")}があなたの財布から ${amt} コインを抜き取った。`],
  [
    /^反射！凶弹反劈回去，顺势抢来(「.+」)并震晕对手！$/,
    (_, loot) => `リフレクション！凶弾を跳ね返しつつ${tCardList(loot, "ja")}を奪い、相手を気絶させた！`,
  ],
  [
    /^反射！凶弹反劈回去，震落 (\d+) 金币并震晕对手！$/,
    (_, amt) => `リフレクション！凶弾を跳ね返して ${amt} コインを弾き落とし、相手を気絶させた！`,
  ],
  [
    /^反射！你反手抢来了 (\d+) 金币并震晕对手！$/,
    (_, coins) => `リフレクション！反撃で ${coins} コインを奪い、相手を気絶させた！`,
  ],
  [
    /^反射！你反手抢来了(「.+」)并震晕对手！$/,
    (_, loot) => `リフレクション！反撃で${tCardList(loot, "ja")}を奪い、相手を気絶させた！`,
  ],
  [/^(防壁|念甲防盾|圣水)挡下了这一击。$/, (_, what) => `${tTerm(what, "ja")}がこの一撃を防ぎ切った。`],
  [
    /^(.+)的「左迁」把你送走了，战利品散落一地。$/,
    (_, npc) => `${tTerm(npc, "ja")}の「左遷（レルゲイト）」で飛ばされ、戦利品が散らばってしまった。`,
  ],
  [/^(.+)的「左迁」把你送走了。$/, (_, npc) => `${tTerm(npc, "ja")}の「左遷（レルゲイト）」で別の場所へ飛ばされた。`],
  [
    /^黑暗翡翠把凶弹转嫁回去：震晕对手并震落 (\d+) 金币！$/,
    (_, amt) => `闇のヒスイが凶弾の厄を相手へ転嫁：気絶させて ${amt} コインを弾き落とした！`,
  ],
  [/^凶弹毁掉了战利品「([^」]+)」。$/, (_, card) => `凶弾によって戦利品の「${tCard(card, "ja")}」が破壊された。`],
  [/^凶弹打散了 (\d+) 金币战利品。$/, (_, amt) => `凶弾によって戦利品の ${amt} コインが吹き飛んだ。`],
  [
    /^天罚之杖反劈，你反抢「([^」]+)」(并震晕对手)?！$/,
    (_, card, stun) => `天罰のつえの反撃！逆に「${tCard(card, "ja")}」を奪い${stun ? "、相手を気絶させた" : ""}！`,
  ],
  [
    /^天罚之杖反劈，你夺来 (\d+) 金币(并震晕对手)?！$/,
    (_, coins, stun) => `天罰のつえの反撃！逆に ${coins} コインを奪い${stun ? "、相手を気絶させた" : ""}！`,
  ],
  [/^(.+)被震住了，这拍动弹不得。$/, (_, npc) => `${tTerm(npc, "ja")}は気絶しており、このターン動けない。`],
  [/^(.+)一把揪住想逃的你。$/, (_, npc) => `${tTerm(npc, "ja")}が逃げようとしたあなたの襟首を掴んだ。`],
  [/^(.+)竖起了「防壁」。$/, (_, npc) => `${tTerm(npc, "ja")}が「ディフェンシブウォール」を張った。`],
  [
    /^(.+)用「透视」盯上了你最值钱的战利品。$/,
    (_, npc) => `${tTerm(npc, "ja")}が「透視（フルラスコピー）」であなたの最上位戦利品に狙いを定めた。`,
  ],
  [/^(.+)正在蓄力，露出了破绽。$/, (_, npc) => `${tTerm(npc, "ja")}が念を溜め始め、隙を見せた。`],
  [/^(.+)见势不妙，转身溜走了。$/, (_, npc) => `${tTerm(npc, "ja")}は形勢不利と見て、踵を返して逃げ出した。`],
  [/^(.+)按兵不动，盯着你。$/, (_, npc) => `${tTerm(npc, "ja")}は動かず、じっとあなたを睨んでいる。`],
  [/^(.+)彻底栽了，丢下钱袋撤走了。$/, (_, npc) => `${tTerm(npc, "ja")}は完敗し、財布を投げ出して撤退した。`],
  [/^(.+)离开了，战利品归你。$/, (_, npc) => `${tTerm(npc, "ja")}は立ち去り、戦利品はあなたのものとなった。`],
  [/^他还丢下了「([^」]+)」。$/, (_, card) => `さらに相手は「${tCard(card, "ja")}」を落としていった。`],
  [/^千里眼之蛇吐出一张「([^」]+)」。$/, (_, spell) => `千里眼の蛇が「${tCard(spell, "ja")}」を 1 枚吐き出した。`],
  [/^你施放了「([^」]+)」。$/, (_, spell) => `あなたは「${tCard(spell, "ja")}」を発動した。`],
  [
    /^敲钱挑衅！趁隙撞落 (\d+) 金币(并震晕对手)?，对手警戒上升(，破绽彻底露出！|。)$/,
    (_, amt, stun, exp) =>
      `挑発ヒット！隙を突いて ${amt} コインを弾き落とし${stun ? "相手を気絶させ" : ""}、相手の警戒が上昇${exp.includes("破绽") ? "——隙が完全に露出した！" : "した。"}`,
  ],
  [
    /^贴身挑衅！你逼近施压，对手警戒上升(，破绽彻底露出！|。)$/,
    (_, exp) =>
      `肉薄挑発！間合いを詰めて圧力をかけ、相手の警戒が上昇${exp.includes("破绽") ? "——隙が完全に露出した！" : "した。"}`,
  ],
  [
    /^拉满挫折之弓射出「离开」之箭（余 (\d+) 支），带着战利品安全脱身！$/,
    (_, rem) => `挫折の弓から「離脱」の矢を放ち（残り ${rem} 本）、戦利品ごと安全に離脱した！`,
  ],
  [/^挫折之弓一箭射落了「([^」]+)」。$/, (_, card) => `挫折の弓の一矢が「${tCard(card, "ja")}」を射落とした。`],
  [/^奇兽助战，叼来了「([^」]+)」。$/, (_, card) => `相棒の奇獣が援護し、「${tCard(card, "ja")}」を咥えてきた。`],
  [/^奇兽助战，叼来了 (\d+) 金币。$/, (_, coins) => `相棒の奇獣が援護し、${coins} コインを咥えてきた。`],
  [/^(.+)不耐烦了，转身离开。$/, (_, npc) => `${tTerm(npc, "ja")}は痺れを切らし、背を向けて立ち去った。`],
  [/^需要持有「([^」]+)」$/, (_, card) => `「${tCard(card, "ja")}」の所持が必要です`],
  [/^需要咒语「([^」]+)」$/, (_, spell) => `呪文「${tCard(spell, "ja")}」が必要です`],
  [/^信物栏已满（最多 (\d+) 件）$/, (_, max) => `旅の遺物スロットが満杯です（最大 ${max} 個）`],
  [/^岛屿奇遇「([^」]+)」$/, (_, title) => `島の奇遇「${tTerm(title, "ja")}」`],
  [
    /^重复卡可分解成金粉，每 (\d+) 克换 1 张指定包券$/,
    (_, grams) => `重複カードを金粉へ分解でき、${grams}g ごとに指定ポケットパック券 1 枚と交換`,
  ],
  [/^封坛生酒开封，卖得 (\d+) 金币。$/, (_, sale) => `封緘生酒を解禁し、${sale} コインで売れた。`],
  [/^(\d+) 张「([^」]+)」化作 (\d+) 克金粉。$/, (_, n, card, g) => `「${tCard(card, "ja")}」${n} 枚が ${g}g の金粉になった。`],
  [/^魔神打了个响指，(\d+) 金币从天而降。$/, (_, coins) => `魔人が指を鳴らすと、空から ${coins} コインが降り注いだ。`],
  [
    /^「([^」]+)」的「([^」]+)」升到了 ([A-Z]+) 阶。$/,
    (_, card, affix, rank) => `「${tCard(card, "ja")}」の特性「${tTerm(affix, "ja")}」がランク ${rank} に昇格した。`,
  ],

  /* ---------- C. src/adventure-actions.js Templates ---------- */
  [/^([^·\n]+) · 千面奇才$/, (_, actor) => `${tCard(actor, "ja")} · 千面の才`],
  [/^([^·\n]+) · 叠张$/, (_, card) => `${tCard(card, "ja")} · 追加ドロー`],
  [/^([^。\n]+)，实际入账 (\d+) 金币$/, (_, label, paid) => `${tTerm(label, "ja")}、実受取 ${paid} コイン`],
  [/^\+(\d+) 金币$/, (_, paid) => `+${paid} コイン`],
  [
    /^本轮返奖额度已用完，奇遇金币(（含健康村民感恩）)?实收 0 金币（下次付费买包后补充）$/,
    (_, vil) =>
      `今サイクルの還元枠を使い切ったため、奇遇コイン${vil ? "（元気な村人の謝礼含む）" : ""}は 0 コイン受取（次回有料パック購入で補充）`,
  ],
  [
    /^本轮返奖实收 (\d+) 金币（返奖额度已用完(，含健康村民感恩)?，下次付费买包后补充）$/,
    (_, actual, vil) =>
      `今サイクルの還元受取 ${actual} コイン（還元枠上限${vil ? "・元気な村人の謝礼含む" : ""}、次回有料パック購入で補充）`,
  ],
  [/^(基础包|咒语包|奇运包|指定包|稀有包|指定三连|全幅包|立体全幅包|卡包)券 ×(\d+)$/, (_, pack, n) => `${tTerm(pack, "ja")}券 ×${n}`],
  [/^卡牌 ×(\d+)$/, (_, n) => `カード ×${n}`],
  [/^奇运积蓄 \+(\d+)$/, (_, n) => `奇運チャージ +${n}`],
  [/^(?: · )?红宝石印记 \+(\d+)（(\d+)\/(\d+)）$/, (_, add, cur, max) => `ルビー刻印 +${add}（${cur}/${max}）`],
  [
    /^隐藏奇遇触发！你以「([^」]+)」驱散了怪疾，「163 生病的村民」康复化作「263 健康的村民」，并感恩奉上 25 金币谢礼！$/,
    (_, cure) =>
      `隠し奇遇が発動！「${tCard(cure, "ja")}」で奇病を祓い、「163 病気の村人」は「263 元気な村人」へ全快して 25 コインの謝礼を贈ってくれた！`,
  ],
  [
    /^羊皮纸上的墨迹尚未描满（(\d+) \/ 8）$/,
    (_, prog) => `羊皮紙の航路はまだ描き切れていません（${prog} / 8）`,
  ],
  [
    /^排除撤销：「([^」]+)」已恢复至遭遇名单。$/,
    (_, target) => `排除を解除：「${tTerm(target, "ja")}」をランダム遭遇リストへ復帰させた。`,
  ],
  [
    /^排除发动：已将「([^」]+)」移出随机遭遇名单。$/,
    (_, target) => `排除を発動：「${tTerm(target, "ja")}」をランダム遭遇リストから除外した。`,
  ],
  [
    /^出战页已达 (\d+) 张上限，请先取出其他卡牌$/,
    (_, max) => `Book! の配置枚数が上限（${max} 枚）に達しています。先に他のカードを外してください`,
  ],

  /* ---------- D. src/domain/event-engine.ts Templates ---------- */
  [
    /^完成第 5 章，收录 38 种非咒语卡且秘宝产出 (\d+) 金币$/,
    (_, coins) => `第5章クリア、呪文以外 38 種収録、秘宝産出 ${coins} コイン`,
  ],
  [
    /^完成第 6 章后，累计购包进度 (\d+) 点或再经历 (\d+) 次旅途$/,
    (_, pts, trips) => `第6章クリア後、パック購入進行 ${pts} pt または島巡り ${trips} 回`,
  ],
  [
    /^完成第 7 章，收录 54 种非咒语卡且秘宝产出 (\d+) 金币（或拥有 5 张全幅异画）$/,
    (_, coins) => `第7章クリア、呪文以外 54 種収録＆秘宝産出 ${coins} コイン（またはフルアート 5 枚所持）`,
  ],
  [
    /^(\n\n)?【隐藏彩蛋】随身携带的「100 空白岛屿地图」在八次岛屿旅途中悄然绘满全岛航线，蜕变为「101 详细岛屿地图」，并附赠 1 张([^！]+)！$/,
    (_, nl, voucher) =>
      `${nl || ""}【隠しイベント】携帯していた「100 島の地図（白紙）」に八度の島巡りで全航路が書き込まれ、「101 島の地図（完成）」へ変化！さらに${tVoucherLabel(voucher, "ja")} 1 枚を獲得！`,
  ],
  [
    /^(?: · )?隐藏彩蛋：空白地图绘满蜕变为「详细岛屿地图」\+([^×\s]+) ×1$/,
    (_, voucher) => `隠しイベント：白紙の地図が「詳細な島の地図」へ完成＋${tVoucherLabel(voucher, "ja")} ×1`,
  ],
  [
    /^(\n\n)?【隐藏彩蛋】Book! 中的「([^」]+)」悄然泛起微光，驱散了「163 生病的村民」身上的怪疾！康复的村民化作「263 健康的村民」，满怀感激地送上 25 金币谢礼！$/,
    (_, nl, healer) =>
      `${nl || ""}【隠しイベント】Book! の「${tCard(healer, "ja")}」が静かに輝き、「163 病気の村人」の奇病を祓った！全快した村人は「263 元気な村人」となり、感謝の 25 コインを贈ってくれた！`,
  ],
  [/^(?: · )?村民感恩 \+(\d+) 金币$/, (_, coins) => `元気な村人の謝礼 +${coins} コイン`],
  [
    /^(?:Book! 扩至 (\d+) 页，)?「([^」]+)」已解锁 · 旅途赏金 \+(\d+) 金币$/,
    (_, pages, pack, bonus) =>
      `${pages ? `Book! ${pages} ページに拡張、` : ""}「${tTerm(pack, "ja")}」は解放済み · 旅の報奨金 +${bonus} コイン`,
  ],
  [/^Book! 扩至 (\d+) 页，$/, (_, pages) => `Book! が ${pages} ページに拡張、`],
  [
    /^签名板套近乎先得 \+(\d+) 见面礼，看准对方卡页亮牌夺卡！$/,
    (_, gift) => `色紙で気さくに挨拶して挨拶料 +${gift} コイン！相手のポケットを見極めてカードを奪え！`,
  ],
  [/^([^·\n]+) · 黑暗翡翠转嫁$/, (_, title) => `${tTerm(title, "ja")} · 闇のヒスイ転嫁`],
  [
    /^(.+?) 然而黑暗翡翠幽光一闪，将厄运尽数转嫁出去，反倒为你招来一笔横财！$/,
    (_, nar) => `${tTerm(nar, "ja")} しかし闇のヒスイが妖しく輝き、厄災をすべて逸らして思わぬ棚ぼたを呼び込んだ！`,
  ],
  [/^黑暗翡翠转嫁灾祸：反赚 \+(\d+) 金币！$/, (_, coins) => `闇のヒスイで厄を転嫁：逆に +${coins} コイン獲得！`],
  [/^([^·\n]+) · 化险为夷$/, (_, title) => `${tTerm(title, "ja")} · 危機回避`],
  [
    /^(.+?) 凭随身秘宝的庇护，你从容识破并全身而退，顺手拾获一袋零钱。$/,
    (_, nar) => `${tTerm(nar, "ja")} 携帯した秘宝の加護で悠々と見破り無傷で切り抜け、ついでに小銭袋を拾った。`,
  ],
  [/^免疫惩罚，反得 \+(\d+) 金币$/, (_, coins) => `ペナルティ無効、逆に +${coins} コイン獲得`],
  [
    /^损失 -(\d+) 金币（装备黑暗翡翠\/如果电视\/替身之铠可化解）$/,
    (_, loss) => `損失 -${loss} コイン（闇のヒスイ／もしもテレビ／身代わりの鎧で回避可能）`,
  ],
  [/^获得 \+(\d+) 金币，附赠稀有包券 ×1$/, (_, coins) => `+${coins} コインを獲得、レアパック券 ×1 付属`],
  [/^获得 \+(\d+) 金币，附赠奇运包券 ×1$/, (_, coins) => `+${coins} コインを獲得、フォーチュンパック券 ×1 付属`],
  [
    /^获得 \+(\d+) 金币(，附赠卡包券 ×1)?(，附赠实用咒语卡)?(，获赠黄莺糖 ×1)?$/,
    (_, coins, p, s, c) => makePackRewardJa(coins, Boolean(p), Boolean(s), Boolean(c)),
  ],

  /* ---------- E. src/domain/consumables.ts Templates ---------- */
  [
    /^共 1 瓶：永久令 1 张出战卡少占 1 页（每档最多 (\d+) 张，空瓶可在回收屋恢复）$/,
    (_, max) => `計 1 本：配置カード 1 枚の消費ページを永久 -1（1セーブ最大 ${max} 枚、空瓶はリサイクルルームで回復可）`,
  ],
  [
    /^共 1 瓶：下 (\d+) 包必多开 1 张卡（含立体全幅包，空瓶可在回收屋恢复）$/,
    (_, n) => `計 1 本：次の ${n} パックで必ず +1 枚追加排出（立体フルアート対応、空瓶はリサイクルルームで回復可）`,
  ],
  [/^你当前没有可用的「([^」]+)」$/, (_, name) => `使用可能な「${tCard(name, "ja")}」を所持していません`],
  [/^「([^」]+)」正在回收屋修复中，暂不可使用$/, (_, name) => `「${tCard(name, "ja")}」はリサイクルルームで修復中のため使用できません`],
  [
    /^「([^」]+)」已经享受过瘦身药的永久减页，不能重复指定$/,
    (_, name) => `「${tCard(name, "ja")}」はすでに魔女の痩せ薬で永久減ページ済みのため重複指定できません`,
  ],
  [
    /^瘦身药每个存档最多永久减免 (\d+) 张卡的 1 页$/,
    (_, max) => `魔女の痩せ薬で永久減ページできるのは 1 セーブ最大 ${max} 枚までです`,
  ],
  [
    /^「([^」]+)」当前为空（0\/(\d+)），可放入「036 回收屋」缓慢恢复，或再抽到同类卡直接补满$/,
    (_, name, max) => `「${tCard(name, "ja")}」は現在空（0/${max}）です。「036 リサイクルルーム」で徐々に回復するか、同じカードを引いて全回復できます`,
  ],
  [
    /^喂食黄莺糖，「([^」]+)」经验 \+(\d+)(?:，升至 Lv\.(\d+)！)?$/,
    (_, name, gain, lv) =>
      `ウグイスキャンディーを与え、「${tCard(name, "ja")}」の経験値 +${gain}${lv ? `、Lv.${lv} にアップ！` : ""}`,
  ],
  [/^饼干满阶 · (.+)$/, (_, name) => `クッキー最大ランク · ${tCard(name, "ja")}`],
  [/^24 小时内「([^」]+)」所有副词条暂升至 SS 满阶$/, (_, name) => `24時間、「${tCard(name, "ja")}」の全サブ特性を一時的に SS ランクへ`],
  [
    /^「([^」]+)」吃下荷尔蒙饼干，24 小时内词条全升至 SS 满阶！$/,
    (_, name) => `「${tCard(name, "ja")}」がホルモンクッキーを食べ、24時間すべての特性が SS ランクに昇格！`,
  ],
  [/^媚药心愿 · (.+)$/, (_, name) => `媚薬の願掛け · ${tCard(name, "ja")}`],
  [/^下一包「([^」]+)」出现权重 ×8$/, (_, name) => `次のパックで「${tCard(name, "ja")}」の出現重み ×8`],
  [
    /^亲吻魔女的媚药：下一包「([^」]+)」出现率大幅飙升！$/,
    (_, name) => `魔女の媚薬にキス：次のパックで「${tCard(name, "ja")}」の出現率が急上昇！`,
  ],
  [/^瘦身 -1 页 · (.+)$/, (_, name) => `スリム -1 ページ · ${tCard(name, "ja")}`],
  [/^永久令「([^」]+)」少占 1 页$/, (_, name) => `「${tCard(name, "ja")}」の消費ページを永久に -1`],
  [
    /^「([^」]+)」服下瘦身药，永久少占 Book! 1 页！$/,
    (_, name) => `「${tCard(name, "ja")}」が魔女の痩せ薬を服用し、Book! での消費が永久に -1 ページ！`,
  ],
  [/^增高 \+1 级 · (.+)$/, (_, name) => `背伸び +1 Lv · ${tCard(name, "ja")}`],
  [/^24 小时内「([^」]+)」临时等级 \+1$/, (_, name) => `24時間、「${tCard(name, "ja")}」のレベルを一時的に +1`],
  [
    /^「([^」]+)」服下增高药，24 小时内临时等级 \+1！$/,
    (_, name) => `「${tCard(name, "ja")}」が背伸び薬を服用し、24時間レベルが一時的に +1！`,
  ],
  [/^费洛蒙 · 多开 \((\d+)包\)$/, (_, n) => `フェロモン · 追加排出 (${n}パック)`],
  [
    /^接下来 (\d+) 个卡包必定额外多开 \+1 张卡（含立体全幅包）$/,
    (_, n) => `次の ${n} パックは必ず +1 枚追加排出（立体フルアートパック対応）`,
  ],
  [
    /^喷洒 1 瓶费洛蒙剂：多开效果已叠加至接下来 (\d+) 个卡包（含立体全幅包）！$/,
    (_, n) => `フェロモン剤を 1 本噴霧：追加排出効果が次の ${n} パックまで累積しました（立体フルアート対応）！`,
  ],
  [
    /^喷洒 1 瓶费洛蒙剂：下 (\d+) 个卡包必定额外多开 \+1 张卡（含立体全幅包）！$/,
    (_, n) => `フェロモン剤を 1 本噴霧：次の ${n} パックで必ず +1 枚追加排出（立体フルアート対応）！`,
  ],
  [
    /^撕下影武者套票代班，「([^」]+)」到货倒计时缩短 30%！$/,
    (_, name) => `影武者切符で代行し、「${tCard(name, "ja")}」の入荷カウントダウンを 30% 短縮！`,
  ],
  [
    /^撕下影武者套票代班，「([^」]+)」修补倒计时缩短 30%！$/,
    (_, name) => `影武者切符で代行し、「${tCard(name, "ja")}」の修復カウントダウンを 30% 短縮！`,
  ],
  [
    /^撕下影武者套票代班，「([^」]+)」蓄力进度快进 \+30%！$/,
    (_, name) => `影武者切符で代行し、「${tCard(name, "ja")}」のチャージ進行を +30% 早送り！`,
  ],
  [
    /^撕下影武者套票代班，「([^」]+)」奇蛋孵化进度快进 \+(\d+(?:\.\d+)?)\/(\d+) 格！$/,
    (_, name, steps, total) => `影武者切符で代行し、「${tCard(name, "ja")}」の奇卵孵化を +${steps}/${total} マス早送り！`,
  ],
  [
    /^撕下影武者套票，「([^」]+)」立刻蓄满就绪！$/,
    (_, name) => `影武者切符を切り、「${tCard(name, "ja")}」が即座に準備完了！`,
  ],
];

/* ========================================================================== */
/* English Pattern Rules (patternsEn)                                         */
/* ========================================================================== */

const patternsEn = [
  /* ---------- A. Compound / Suffix Splitters (run first) ---------- */
  [
    /^([\s\S]+?)（本存档 (\d+) 次永久减页额度已全部用完）$/,
    (_, head, max) => `${tx(head, "en")} (All ${max} permanent page-reduction uses for this save have been spent)`,
  ],
  [
    /^（本存档 (\d+) 次永久减页额度已全部用完）$/,
    (_, max) => `(All ${max} permanent page-reduction uses for this save have been spent)`,
  ],
  [
    /^([\s\S]+?)（「([^」]+)」已用空，卡牌保留，可放入「036 回收屋」缓慢恢复或再抽到同卡补满）$/,
    (_, head, name) =>
      `${tx(head, "en")} ("${tCard(name, "en")}" is now empty—card kept; restore it in "036 Recycling Room" or pull a duplicate to refill)`,
  ],
  [
    /^（「([^」]+)」已用空，卡牌保留，可放入「036 回收屋」缓慢恢复或再抽到同卡补满）$/,
    (_, name) =>
      `("${tCard(name, "en")}" is now empty—card kept; restore it in "036 Recycling Room" or pull a duplicate to refill)`,
  ],
  [
    /^([\s\S]+?)\n\n(【隐藏彩蛋】[\s\S]+)$/,
    (_, head, tail) => `${tx(head, "en")}\n\n${tx(tail, "en")}`,
  ],
  [
    /^([\s\S]+?) · (指定包券 ×\d+|红宝石印记 \+\d+（\d+\/\d+）|村民感恩 \+\d+ 金币|隐藏彩蛋：[\s\S]+|卡牌 ×\d+|奇运积蓄 \+\d+|[^\s·]+券 ×\d+|本轮返奖[\s\S]+)$/,
    (_, head, tail) => `${tx(head, "en")} · ${tx(tail, "en")}`,
  ],
  [
    /^([\s\S]+?) 护手胜利奖励 \+(\d+) 金币$/,
    (_, head, n) => `${tx(head, "en")} · Tax Gauntlet win bonus +${n} Coins`,
  ],
  [
    /^\s*护手胜利奖励 \+(\d+) 金币$/,
    (_, n) => `Tax Gauntlet win bonus +${n} Coins`,
  ],
  [
    /^(?:([\s\S]+[。！？\n]))?拆弹奖励：全幅包券 1 张。$/,
    (_, head) => joinSentence(head, "Defusal reward: 1 Full Art Pack Voucher.", "en"),
  ],
  [
    /^(?:([\s\S]+[。！？\n]))?下一包多开 1 张。$/,
    (_, head) => joinSentence(head, "Your next pack draws +1 extra card.", "en"),
  ],
  [
    /^(?:([\s\S]+[。！？\n]))?名单上提到：([^。]+)。$/,
    (_, head, title) => joinSentence(head, `List mentions: ${tTerm(title, "en")}.`, "en"),
  ],
  [
    /^(?:([\s\S]+[。！？\n]))?游魂枕护住了你，没有任何损失。$/,
    (_, head) => joinSentence(head, "Poltergeist Pillow protected you—zero loss suffered.", "en"),
  ],
  [
    /^(?:([\s\S]+[。！？\n]))?你已持有「([^」]+)」，对方改赠 (\d+) 金币。$/,
    (_, head, name, coins) =>
      joinSentence(head, `You already own "${tCard(name, "en")}"—they gifted you ${coins} Coins instead.`, "en"),
  ],
  [
    /^(?:([\s\S]+[。！？\n]))?线索：([^。]+)。$/,
    (_, head, title) => joinSentence(head, `Clue: ${tTerm(title, "en")}.`, "en"),
  ],
  [
    /^(?:([\s\S]+[。！？\n]))?金粉袋子装满了，获得指定包券 ×(\d+)。$/,
    (_, head, times) => joinSentence(head, `Gold Dust Pouch filled up—gained Specified Pack Voucher ×${times}!`, "en"),
  ],
  [
    /^(?:([\s\S]+[。！？\n]))?悬赏令兑现：200 金币与稀有包券。$/,
    (_, head) => joinSentence(head, "Bounty claimed: 200 Coins and a Rare Pack Voucher.", "en"),
  ],
  [
    /^(?:([\s\S]+[。！？\n]))?完胜的念压震散了念弹，生命之音解除。$/,
    (_, head) => joinSentence(head, "Your overwhelming victory shattered the Nen bomb—Countdown defused.", "en"),
  ],
  [
    /^(?:([\s\S]+[。！？\n]))?「净化」修好了故障的疯狂博士整形机器！$/,
    (_, head) => joinSentence(head, "\"Purify\" repaired the broken Mad Scientist's Plastic Surgery machine!", "en"),
  ],
  [
    /^(?:([\s\S]+[。！？\n]))?「净化」驱散了怪疾！「163 生病的村民」痊愈蜕变为「263 健康的村民」，村民感恩送上 25 金币！$/,
    (_, head) =>
      joinSentence(
        head,
        "\"Purify\" banished the illness! \"163 Sick Villagers\" recovered into \"263 Healthy Villagers\" and gifted you 25 Coins in gratitude!",
        "en",
      ),
  ],
  [
    /^(?:([\s\S]+[。！？\n]))?清澄念光净化周身负面状态，获赠 25 金币。$/,
    (_, head) => joinSentence(head, "A pure Nen glow cleansed lingering ill effects, granting 25 Coins.", "en"),
  ],
  [
    /^(?:([\s\S]+[。！？\n]))?生命之音引爆，炸飞了 (\d+) 金币。$/,
    (_, head, loss) => joinSentence(head, `Countdown detonated, blasting away ${loss} Coins.`, "en"),
  ],

  /* ---------- B. src/spell-engine.js Templates ---------- */
  [/^「([^」]+)」需要先选一张卡$/, (_, name) => `"${tCard(name, "en")}" requires selecting a target card first`],
  [/^「([^」]+)」只能在对决中施放$/, (_, name) => `"${tCard(name, "en")}" can only be cast during a duel`],
  [/^「([^」]+)」不能在对决中施放$/, (_, name) => `"${tCard(name, "en")}" cannot be cast during a duel`],
  [/^没有可用的「([^」]+)」$/, (_, name) => `No available copies of "${tCard(name, "en")}"`],
  [
    /^「([^」]+)」刷出了 ([A-Z]+) 阶「([^」]+)」。$/,
    (_, card, rank, affix) => `"${tCard(card, "en")}" awakened Rank ${rank} "${tTerm(affix, "en")}".`,
  ],
  [/^「([^」]+)」没有显出新的词条。$/, (_, card) => `No new affix emerged on "${tCard(card, "en")}".`],
  [
    /^再生生效！「([^」]+)」恢复满额 (\d+)\/(\d+)！$/,
    (_, card, cur, max) => `Recycle activated! "${tCard(card, "en")}" refilled to full (${cur}/${max})!`,
  ],
  [
    /^(\d+) 张多余的「([^」]+)」换成了 (\d+) 金币。$/,
    (_, n, card, coins) => `Recycled ${n} extra ${Number(n) === 1 ? "copy" : "copies"} of "${tCard(card, "en")}" for ${coins} Coins.`,
  ],
  [/^宝签化作了「([^」]+)」。$/, (_, card) => `Lottery transformed into "${tCard(card, "en")}".`],
  [
    /^拟态变出 1 张「([^」]+)」（突破进度 \+1 张）！$/,
    (_, card) => `Mimic conjured 1 copy of "${tCard(card, "en")}" (+1 breakthrough progress)!`,
  ],
  [
    /^路标指向「([^」]+)」，接下来 3 包它更容易出现。$/,
    (_, card) => `Guidepost now points toward "${tCard(card, "en")}"—boosted odds for the next 3 packs.`,
  ],
  [/^解析出线索：([^。]+)。$/, (_, title) => `Analysis revealed a clue: ${tTerm(title, "en")}.`],
  [/^通讯那头的猎人寄来了「([^」]+)」。$/, (_, card) => `The Hunter on the other end sent "${tCard(card, "en")}".`],
  [/^([^。]+)出现在你面前。$/, (_, npc) => `${tTerm(npc, "en")} appeared before you.`],
  [/^你来到了「([^」]+)」。$/, (_, title) => `You arrived at "${tTerm(title, "en")}".`],
  [
    /^狼群围猎压迫：控住对手 (\d+) 回合(?:，震落 (\d+) 金币)?(并逼露 1 张暗牌)?。$/,
    (_, turns, coins, reveal) =>
      `Wolf Pack Ambush: pinned the foe for ${turns} ${Number(turns) === 1 ? "turn" : "turns"}${coins ? `, knocking loose ${coins} Coins` : ""}${reveal ? " and exposing 1 hidden card" : ""}.`,
  ],
  [/^破甲加成：多抢了 (\d+) 金币。$/, (_, b) => `Armor-pierce bonus: seized +${b} extra Coins.`],
  [
    /^「防壁」挡下了你的「([^」]+)」。$/,
    (_, spell) => `"Defensive Wall" blocked your "${tCard(spell, "en")}".`,
  ],
  [/^扒手得手，摸走了(「.+」)。$/, (_, loot) => `Pickpocket succeeded! Swiped ${tCardList(loot, "en")}.`],
  [/^扒手摸走了 (\d+) 金币。$/, (_, coins) => `Pickpocket swiped ${coins} Coins.`],
  [/^窃盗精准得手，偷走了(「.+」)！$/, (_, loot) => `Thief struck true and stole ${tCardList(loot, "en")}!`],
  [/^窃盗偷走了 (\d+) 金币。$/, (_, coins) => `Thief stole ${coins} Coins.`],
  [
    /^强夺得手，一把夺走了(「.+」)！对手愣在原地，趁现在打出「同行」带卡脱身！$/,
    (_, loot) =>
      `Mug succeeded—you seized ${tCardList(loot, "en")}! While they're stunned, cast "Accompany" to escape with your loot!`,
  ],
  [/^强夺得手，一把夺走了(「.+」)！$/, (_, loot) => `Mug succeeded—you seized ${tCardList(loot, "en")}!`],
  [/^强夺抢走了 (\d+) 金币。$/, (_, coins) => `Mug wrested away ${coins} Coins.`],
  [
    /^无声复制出一张「([^」]+)」，对手毫无察觉（警戒 \+0）！$/,
    (_, card) => `Silently cloned "${tCard(card, "en")}"—the foe noticed nothing (Alert +0)!`,
  ],
  [
    /^用「([^」]+)」换走了「([^」]+)」。$/,
    (_, given, taken) => `Traded "${tCard(given, "en")}" for "${tCard(taken, "en")}".`,
  ],
  [
    /^顺手塞了张假货过去，白换走了「([^」]+)」！$/,
    (_, taken) => `Slipped them a decoy and walked off with "${tCard(taken, "en")}" for free!`,
  ],
  [/^交换得手，换来了「([^」]+)」。$/, (_, taken) => `Trade succeeded—acquired "${tCard(taken, "en")}".`],
  [/^交换换来了 (\d+) 金币。$/, (_, coins) => `Trade brought in ${coins} Coins.`],
  [
    /^征收了 (\d+) 金币(?:和(「.+」))?！$/,
    (_, coins, loot) => `Levied ${coins} Coins${loot ? ` and ${tCardList(loot, "en")}` : ""}!`,
  ],
  [
    /^投石正中，砸落 (\d+) 金币(并震翻 1 张暗牌)?！$/,
    (_, amt, rev) => `Rock Toss hit home—knocked loose ${amt} Coins${rev ? " and flipped 1 hidden card" : ""}!`,
  ],
  [
    /^凶弹命中！震晕对手并砸落 (\d+) 金币(、震翻 1 张暗牌)?！$/,
    (_, amt, rev) => `Bullet landed! Stunned the foe and knocked loose ${amt} Coins${rev ? ", flipping 1 hidden card" : ""}!`,
  ],
  [
    /^凶弹命中！对手被震晕在原地(，还震翻了 1 张暗牌)?！$/,
    (_, rev) => `Bullet landed! The foe was stunned in place${rev ? " and dropped 1 hidden card face-up" : ""}!`,
  ],
  [
    /^磁力牵制住对手退路（2 回合禁逃），顺势吸走(「.+」)！$/,
    (_, loot) => `Magnetic Force cut off their escape (pinned 2 turns) and pulled in ${tCardList(loot, "en")}!`,
  ],
  [
    /^磁力牵制住对手退路，吸来 (\d+) 金币！$/,
    (_, coins) => `Magnetic Force pinned their retreat and pulled in ${coins} Coins!`,
  ],
  [/^「离开」生效，(.+)被逐出了岛屿。$/, (_, npc) => `"Leave" took effect—${tTerm(npc, "en")} was banished from the island.`],
  [/^「左迁」生效，(.+)被送到了岛上某处。$/, (_, npc) => `"Relegate" took effect—${tTerm(npc, "en")} was warped elsewhere on the island.`],
  [
    /^「初心」生效，(.+?)被送回了起点(?:，慌乱中掉下了「([^」]+)」)?。$/,
    (_, npc, card) =>
      `"Origin" sent ${tTerm(npc, "en")} back to the starting point${card ? `, dropping "${tCard(card, "en")}" in the panic` : ""}.`,
  ],
  [/^(.+)抢回了「([^」]+)」。$/, (_, npc, card) => `${tTerm(npc, "en")} snatched back "${tCard(card, "en")}".`],
  [/^(.+)抢回了 (\d+) 金币战利品。$/, (_, npc, amt) => `${tTerm(npc, "en")} reclaimed ${amt} looted Coins.`],
  [/^(.+)什么也没摸到。$/, (_, npc) => `${tTerm(npc, "en")} came up empty-handed.`],
  [/^(.+)从你钱袋里顺走了 (\d+) 金币。$/, (_, npc, amt) => `${tTerm(npc, "en")} lifted ${amt} Coins from your wallet.`],
  [
    /^反射！凶弹反劈回去，顺势抢来(「.+」)并震晕对手！$/,
    (_, loot) => `Reflect! Sent Bullet right back, seizing ${tCardList(loot, "en")} and stunning the foe!`,
  ],
  [
    /^反射！凶弹反劈回去，震落 (\d+) 金币并震晕对手！$/,
    (_, amt) => `Reflect! Sent Bullet right back, knocking loose ${amt} Coins and stunning the foe!`,
  ],
  [
    /^反射！你反手抢来了 (\d+) 金币并震晕对手！$/,
    (_, coins) => `Reflect! Countered to seize ${coins} Coins and stun the foe!`,
  ],
  [
    /^反射！你反手抢来了(「.+」)并震晕对手！$/,
    (_, loot) => `Reflect! Countered to seize ${tCardList(loot, "en")} and stun the foe!`,
  ],
  [/^(防壁|念甲防盾|圣水)挡下了这一击。$/, (_, what) => `${tTerm(what, "en")} blocked the strike.`],
  [
    /^(.+)的「左迁」把你送走了，战利品散落一地。$/,
    (_, npc) => `${tTerm(npc, "en")}'s "Relegate" warped you away, scattering your loot.`,
  ],
  [/^(.+)的「左迁」把你送走了。$/, (_, npc) => `${tTerm(npc, "en")}'s "Relegate" warped you away.`],
  [
    /^黑暗翡翠把凶弹转嫁回去：震晕对手并震落 (\d+) 金币！$/,
    (_, amt) => `Night Jade redirected Bullet back: stunned the foe and knocked loose ${amt} Coins!`,
  ],
  [/^凶弹毁掉了战利品「([^」]+)」。$/, (_, card) => `Bullet destroyed your looted "${tCard(card, "en")}".`],
  [/^凶弹打散了 (\d+) 金币战利品。$/, (_, amt) => `Bullet scattered ${amt} looted Coins.`],
  [
    /^天罚之杖反劈，你反抢「([^」]+)」(并震晕对手)?！$/,
    (_, card, stun) => `Staff of Judgment struck back—seized "${tCard(card, "en")}"${stun ? " and stunned the foe" : ""}!`,
  ],
  [
    /^天罚之杖反劈，你夺来 (\d+) 金币(并震晕对手)?！$/,
    (_, coins, stun) => `Staff of Judgment struck back—seized ${coins} Coins${stun ? " and stunned the foe" : ""}!`,
  ],
  [/^(.+)被震住了，这拍动弹不得。$/, (_, npc) => `${tTerm(npc, "en")} is stunned and cannot move this turn.`],
  [/^(.+)一把揪住想逃的你。$/, (_, npc) => `${tTerm(npc, "en")} grabbed you before you could bolt.`],
  [/^(.+)竖起了「防壁」。$/, (_, npc) => `${tTerm(npc, "en")} raised "Defensive Wall".`],
  [
    /^(.+)用「透视」盯上了你最值钱的战利品。$/,
    (_, npc) => `${tTerm(npc, "en")} cast "Fluoroscopy," locking onto your most valuable loot.`,
  ],
  [/^(.+)正在蓄力，露出了破绽。$/, (_, npc) => `${tTerm(npc, "en")} is charging up, leaving an opening!`],
  [/^(.+)见势不妙，转身溜走了。$/, (_, npc) => `Sensing trouble, ${tTerm(npc, "en")} turned tail and fled.`],
  [/^(.+)按兵不动，盯着你。$/, (_, npc) => `${tTerm(npc, "en")} holds steady, watching you closely.`],
  [/^(.+)彻底栽了，丢下钱袋撤走了。$/, (_, npc) => `${tTerm(npc, "en")} went down hard, dropping their Coins in retreat.`],
  [/^(.+)离开了，战利品归你。$/, (_, npc) => `${tTerm(npc, "en")} left—all loot is yours.`],
  [/^他还丢下了「([^」]+)」。$/, (_, card) => `They also dropped "${tCard(card, "en")}".`],
  [/^千里眼之蛇吐出一张「([^」]+)」。$/, (_, spell) => `Clairvoyant Snake coughed up a "${tCard(spell, "en")}".`],
  [/^你施放了「([^」]+)」。$/, (_, spell) => `You cast "${tCard(spell, "en")}".`],
  [
    /^敲钱挑衅！趁隙撞落 (\d+) 金币(并震晕对手)?，对手警戒上升(，破绽彻底露出！|。)$/,
    (_, amt, stun, exp) =>
      `Coin-knocking taunt! Shook loose ${amt} Coins${stun ? " and stunned the foe" : ""}, raising their Alert${exp.includes("破绽") ? "—now completely Exposed!" : "."}`,
  ],
  [
    /^贴身挑衅！你逼近施压，对手警戒上升(，破绽彻底露出！|。)$/,
    (_, exp) =>
      `Close-range taunt! Your pressure raised the foe's Alert${exp.includes("破绽") ? "—now completely Exposed!" : "."}`,
  ],
  [
    /^拉满挫折之弓射出「离开」之箭（余 (\d+) 支），带着战利品安全脱身！$/,
    (_, rem) => `Loosed a "Leave" arrow from Quiver of Frustration (${rem} left) and escaped safely with your loot!`,
  ],
  [/^挫折之弓一箭射落了「([^」]+)」。$/, (_, card) => `An arrow from Quiver of Frustration shot down "${tCard(card, "en")}".`],
  [/^奇兽助战，叼来了「([^」]+)」。$/, (_, card) => `Your creature partner jumped in and fetched "${tCard(card, "en")}".`],
  [/^奇兽助战，叼来了 (\d+) 金币。$/, (_, coins) => `Your creature partner jumped in and fetched ${coins} Coins.`],
  [/^(.+)不耐烦了，转身离开。$/, (_, npc) => `${tTerm(npc, "en")} lost patience and walked off.`],
  [/^需要持有「([^」]+)」$/, (_, card) => `Requires "${tCard(card, "en")}"`],
  [/^需要咒语「([^」]+)」$/, (_, spell) => `Requires Spell "${tCard(spell, "en")}"`],
  [/^信物栏已满（最多 (\d+) 件）$/, (_, max) => `Relic slots full (max ${max})`],
  [/^岛屿奇遇「([^」]+)」$/, (_, title) => `Island Encounter "${tTerm(title, "en")}"`],
  [
    /^重复卡可分解成金粉，每 (\d+) 克换 1 张指定包券$/,
    (_, grams) => `Salvage duplicates into gold dust: every ${grams}g converts into 1 Specified Pack Voucher`,
  ],
  [/^封坛生酒开封，卖得 (\d+) 金币。$/, (_, sale) => `Sealed Wine unsealed and sold for ${sale} Coins.`],
  [
    /^(\d+) 张「([^」]+)」化作 (\d+) 克金粉。$/,
    (_, n, card, g) => `Salvaged ${n} ${Number(n) === 1 ? "copy" : "copies"} of "${tCard(card, "en")}" into ${g}g of gold dust.`,
  ],
  [/^魔神打了个响指，(\d+) 金币从天而降。$/, (_, coins) => `The Genie snapped his fingers and ${coins} Coins rained from the sky.`],
  [
    /^「([^」]+)」的「([^」]+)」升到了 ([A-Z]+) 阶。$/,
    (_, card, affix, rank) => `"${tCard(card, "en")}"'s "${tTerm(affix, "en")}" upgraded to Rank ${rank}.`,
  ],

  /* ---------- C. src/adventure-actions.js Templates ---------- */
  [/^([^·\n]+) · 千面奇才$/, (_, actor) => `${tCard(actor, "en")} · Thousand Faces`],
  [/^([^·\n]+) · 叠张$/, (_, card) => `${tCard(card, "en")} · Extra Draw`],
  [/^([^。\n]+)，实际入账 (\d+) 金币$/, (_, label, paid) => `${tTerm(label, "en")}: credited ${paid} Coins`],
  [/^\+(\d+) 金币$/, (_, paid) => `+${paid} Coins`],
  [
    /^本轮返奖额度已用完，奇遇金币(（含健康村民感恩）)?实收 0 金币（下次付费买包后补充）$/,
    (_, vil) =>
      `Cycle return cap reached—encounter Coins${vil ? " (incl. Healthy Villagers bonus)" : ""} paid 0 Coins (replenishes on next paid pack)`,
  ],
  [
    /^本轮返奖实收 (\d+) 金币（返奖额度已用完(，含健康村民感恩)?，下次付费买包后补充）$/,
    (_, actual, vil) =>
      `Cycle return paid ${actual} Coins (return cap reached${vil ? ", incl. Healthy Villagers bonus" : ""}; replenishes on next paid pack)`,
  ],
  [/^(基础包|咒语包|奇运包|指定包|稀有包|指定三连|全幅包|立体全幅包|卡包)券 ×(\d+)$/, (_, pack, n) => `${tTerm(pack, "en")} Voucher ×${n}`],
  [/^卡牌 ×(\d+)$/, (_, n) => `Cards ×${n}`],
  [/^奇运积蓄 \+(\d+)$/, (_, n) => `Luck +${n}`],
  [/^(?: · )?红宝石印记 \+(\d+)（(\d+)\/(\d+)）$/, (_, add, cur, max) => `Ruby Stamp +${add} (${cur}/${max})`],
  [
    /^隐藏奇遇触发！你以「([^」]+)」驱散了怪疾，「163 生病的村民」康复化作「263 健康的村民」，并感恩奉上 25 金币谢礼！$/,
    (_, cure) =>
      `Hidden Secret triggered! Using "${tCard(cure, "en")}," you cured "163 Sick Villagers" into "263 Healthy Villagers" and received 25 Coins in gratitude!`,
  ],
  [
    /^羊皮纸上的墨迹尚未描满（(\d+) \/ 8）$/,
    (_, prog) => `The parchment map isn't fully inked yet (${prog} / 8)`,
  ],
  [
    /^排除撤销：「([^」]+)」已恢复至遭遇名单。$/,
    (_, target) => `Eliminate lifted: "${tTerm(target, "en")}" restored to the encounter pool.`,
  ],
  [
    /^排除发动：已将「([^」]+)」移出随机遭遇名单。$/,
    (_, target) => `Eliminate activated: "${tTerm(target, "en")}" removed from random encounters.`,
  ],
  [
    /^出战页已达 (\d+) 张上限，请先取出其他卡牌$/,
    (_, max) => `Active Book! reached the ${max}-card limit—remove another card first`,
  ],

  /* ---------- D. src/domain/event-engine.ts Templates ---------- */
  [
    /^完成第 5 章，收录 38 种非咒语卡且秘宝产出 (\d+) 金币$/,
    (_, coins) => `Finish Ch. 5, collect 38 non-spell cards, and earn ${coins} Coins from Book! treasures`,
  ],
  [
    /^完成第 6 章后，累计购包进度 (\d+) 点或再经历 (\d+) 次旅途$/,
    (_, pts, trips) => `After Ch. 6, accumulate ${pts} pack progress points or complete ${trips} more journeys`,
  ],
  [
    /^完成第 7 章，收录 54 种非咒语卡且秘宝产出 (\d+) 金币（或拥有 5 张全幅异画）$/,
    (_, coins) => `Finish Ch. 7, collect 54 non-spell cards & earn ${coins} Coins from treasures (or own 5 Full Art cards)`,
  ],
  [
    /^(\n\n)?【隐藏彩蛋】随身携带的「100 空白岛屿地图」在八次岛屿旅途中悄然绘满全岛航线，蜕变为「101 详细岛屿地图」，并附赠 1 张([^！]+)！$/,
    (_, nl, voucher) =>
      `${nl || ""}[Hidden Secret] Over eight island journeys, your "100 Map of the Island (empty)" quietly filled in every route, transforming into "101 Map of the Island (detailed)" with 1 ${tVoucherLabel(voucher, "en")}!`,
  ],
  [
    /^(?: · )?隐藏彩蛋：空白地图绘满蜕变为「详细岛屿地图」\+([^×\s]+) ×1$/,
    (_, voucher) => `Hidden Secret: Blank map completed into "Map of the Island (detailed)" + ${tVoucherLabel(voucher, "en")} ×1`,
  ],
  [
    /^(\n\n)?【隐藏彩蛋】Book! 中的「([^」]+)」悄然泛起微光，驱散了「163 生病的村民」身上的怪疾！康复的村民化作「263 健康的村民」，满怀感激地送上 25 金币谢礼！$/,
    (_, nl, healer) =>
      `${nl || ""}[Hidden Secret] "${tCard(healer, "en")}" in your Book! glowed softly, curing "163 Sick Villagers" into "263 Healthy Villagers" who gifted you 25 Coins in gratitude!`,
  ],
  [/^(?: · )?村民感恩 \+(\d+) 金币$/, (_, coins) => `Villager gratitude +${coins} Coins`],
  [
    /^(?:Book! 扩至 (\d+) 页，)?「([^」]+)」已解锁 · 旅途赏金 \+(\d+) 金币$/,
    (_, pages, pack, bonus) =>
      `${pages ? `Book! expanded to ${pages} pages, ` : ""}"${tTerm(pack, "en")}" already unlocked · Journey bounty +${bonus} Coins`,
  ],
  [/^Book! 扩至 (\d+) 页，$/, (_, pages) => `Book! expanded to ${pages} pages, `],
  [
    /^签名板套近乎先得 \+(\d+) 见面礼，看准对方卡页亮牌夺卡！$/,
    (_, gift) => `Broke the ice with Colored Paper for +${gift} Coins—now read their pouch and seize their cards!`,
  ],
  [/^([^·\n]+) · 黑暗翡翠转嫁$/, (_, title) => `${tTerm(title, "en")} · Night Jade Deflection`],
  [
    /^(.+?) 然而黑暗翡翠幽光一闪，将厄运尽数转嫁出去，反倒为你招来一笔横财！$/,
    (_, nar) => `${tTerm(nar, "en")} Yet Night Jade flashed darkly, deflecting all misfortune and turning it into a windfall!`,
  ],
  [/^黑暗翡翠转嫁灾祸：反赚 \+(\d+) 金币！$/, (_, coins) => `Night Jade deflected the calamity: gained +${coins} Coins instead!`],
  [/^([^·\n]+) · 化险为夷$/, (_, title) => `${tTerm(title, "en")} · Crisis Averted`],
  [
    /^(.+?) 凭随身秘宝的庇护，你从容识破并全身而退，顺手拾获一袋零钱。$/,
    (_, nar) => `${tTerm(nar, "en")} Shielded by your Book! relics, you saw through it unscathed and pocketed a pouch of Coins.`,
  ],
  [/^免疫惩罚，反得 \+(\d+) 金币$/, (_, coins) => `Penalty negated—gained +${coins} Coins instead`],
  [
    /^损失 -(\d+) 金币（装备黑暗翡翠\/如果电视\/替身之铠可化解）$/,
    (_, loss) => `Lost -${loss} Coins (counter with Night Jade / Hypothetical T.V. / Sacrifice Armor)`,
  ],
  [/^获得 \+(\d+) 金币，附赠稀有包券 ×1$/, (_, coins) => `Gained +${coins} Coins, plus Rare Pack Voucher ×1`],
  [/^获得 \+(\d+) 金币，附赠奇运包券 ×1$/, (_, coins) => `Gained +${coins} Coins, plus Fortune Pack Voucher ×1`],
  [
    /^获得 \+(\d+) 金币(，附赠卡包券 ×1)?(，附赠实用咒语卡)?(，获赠黄莺糖 ×1)?$/,
    (_, coins, p, s, c) => makePackRewardEn(coins, Boolean(p), Boolean(s), Boolean(c)),
  ],

  /* ---------- E. src/domain/consumables.ts Templates ---------- */
  [
    /^共 1 瓶：永久令 1 张出战卡少占 1 页（每档最多 (\d+) 张，空瓶可在回收屋恢复）$/,
    (_, max) => `1 btl: Permanently reduce 1 Book! card's page cost by 1 (max ${max} per save; refillable in Recycling Room)`,
  ],
  [
    /^共 1 瓶：下 (\d+) 包必多开 1 张卡（含立体全幅包，空瓶可在回收屋恢复）$/,
    (_, n) => `1 btl: Guaranteed +1 extra card in your next ${n} ${Number(n) === 1 ? "pack" : "packs"} (incl. 3D Full Art; refillable in Recycling Room)`,
  ],
  [/^你当前没有可用的「([^」]+)」$/, (_, name) => `You don't currently have an available "${tCard(name, "en")}"`],
  [/^「([^」]+)」正在回收屋修复中，暂不可使用$/, (_, name) => `"${tCard(name, "en")}" is currently being restored in Recycling Room`],
  [
    /^「([^」]+)」已经享受过瘦身药的永久减页，不能重复指定$/,
    (_, name) => `"${tCard(name, "en")}" already has permanent Diet Pills page reduction`,
  ],
  [
    /^瘦身药每个存档最多永久减免 (\d+) 张卡的 1 页$/,
    (_, max) => `Diet Pills can permanently reduce at most ${max} cards per save`,
  ],
  [
    /^「([^」]+)」当前为空（0\/(\d+)），可放入「036 回收屋」缓慢恢复，或再抽到同类卡直接补满$/,
    (_, name, max) => `"${tCard(name, "en")}" is empty (0/${max})—place it in "036 Recycling Room" to restore or pull a duplicate to refill`,
  ],
  [
    /^喂食黄莺糖，「([^」]+)」经验 \+(\d+)(?:，升至 Lv\.(\d+)！)?$/,
    (_, name, gain, lv) =>
      `Fed Parrot Candy: "${tCard(name, "en")}" EXP +${gain}${lv ? `, leveled up to Lv.${lv}!` : ""}`,
  ],
  [/^饼干满阶 · (.+)$/, (_, name) => `Max Affixes · ${tCard(name, "en")}`],
  [/^24 小时内「([^」]+)」所有副词条暂升至 SS 满阶$/, (_, name) => `All sub-affixes on "${tCard(name, "en")}" temporarily boosted to Rank SS for 24h`],
  [
    /^「([^」]+)」吃下荷尔蒙饼干，24 小时内词条全升至 SS 满阶！$/,
    (_, name) => `"${tCard(name, "en")}" ate Hormone Cookies—all affixes boosted to Rank SS for 24h!`,
  ],
  [/^媚药心愿 · (.+)$/, (_, name) => `Love Potion Wish · ${tCard(name, "en")}`],
  [/^下一包「([^」]+)」出现权重 ×8$/, (_, name) => `"${tCard(name, "en")}" pull weight ×8 in your next pack`],
  [
    /^亲吻魔女的媚药：下一包「([^」]+)」出现率大幅飙升！$/,
    (_, name) => `Kissed Witch's Love Potion: "${tCard(name, "en")}" odds surged for your next pack!`,
  ],
  [/^瘦身 -1 页 · (.+)$/, (_, name) => `Slim -1 Page · ${tCard(name, "en")}`],
  [/^永久令「([^」]+)」少占 1 页$/, (_, name) => `Permanently reduces "${tCard(name, "en")}" page cost by 1`],
  [
    /^「([^」]+)」服下瘦身药，永久少占 Book! 1 页！$/,
    (_, name) => `"${tCard(name, "en")}" took Diet Pills—permanently uses 1 fewer Book! page!`,
  ],
  [/^增高 \+1 级 · (.+)$/, (_, name) => `Growth +1 Lv · ${tCard(name, "en")}`],
  [/^24 小时内「([^」]+)」临时等级 \+1$/, (_, name) => `Temporarily grants "${tCard(name, "en")}" +1 Level for 24h`],
  [
    /^「([^」]+)」服下增高药，24 小时内临时等级 \+1！$/,
    (_, name) => `"${tCard(name, "en")}" took Growth Pills—temporary Level +1 for 24h!`,
  ],
  [/^费洛蒙 · 多开 \((\d+)包\)$/, (_, n) => `Pheromones · Extra Pull (${n} ${Number(n) === 1 ? "pack" : "packs"})`],
  [
    /^接下来 (\d+) 个卡包必定额外多开 \+1 张卡（含立体全幅包）$/,
    (_, n) => `Guaranteed +1 extra card in your next ${n} ${Number(n) === 1 ? "pack" : "packs"} (incl. 3D Full Art)`,
  ],
  [
    /^喷洒 1 瓶费洛蒙剂：多开效果已叠加至接下来 (\d+) 个卡包（含立体全幅包）！$/,
    (_, n) => `Sprayed 1 bottle of Pheromones: extra-card bonus stacked to your next ${n} packs (incl. 3D Full Art)!`,
  ],
  [
    /^喷洒 1 瓶费洛蒙剂：下 (\d+) 个卡包必定额外多开 \+1 张卡（含立体全幅包）！$/,
    (_, n) => `Sprayed 1 bottle of Pheromones: guaranteed +1 extra card in your next ${n} ${Number(n) === 1 ? "pack" : "packs"} (incl. 3D Full Art)!`,
  ],
  [
    /^撕下影武者套票代班，「([^」]+)」到货倒计时缩短 30%！$/,
    (_, name) => `Tore a Swap Ticket: "${tCard(name, "en")}" delivery timer reduced by 30%!`,
  ],
  [
    /^撕下影武者套票代班，「([^」]+)」修补倒计时缩短 30%！$/,
    (_, name) => `Tore a Swap Ticket: "${tCard(name, "en")}" repair timer reduced by 30%!`,
  ],
  [
    /^撕下影武者套票代班，「([^」]+)」蓄力进度快进 \+30%！$/,
    (_, name) => `Tore a Swap Ticket: "${tCard(name, "en")}" charge progress fast-forwarded +30%!`,
  ],
  [
    /^撕下影武者套票代班，「([^」]+)」奇蛋孵化进度快进 \+(\d+(?:\.\d+)?)\/(\d+) 格！$/,
    (_, name, steps, total) => `Tore a Swap Ticket: "${tCard(name, "en")}" Master Egg hatch progress advanced +${steps}/${total} cells!`,
  ],
  [
    /^撕下影武者套票，「([^」]+)」立刻蓄满就绪！$/,
    (_, name) => `Tore a Swap Ticket: "${tCard(name, "en")}" is instantly charged and ready!`,
  ],
];

registerPatterns(patternsJa, patternsEn);
