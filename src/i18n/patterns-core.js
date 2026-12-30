import { getRegisteredDicts, registerPatterns } from "./index.js";

const withHelpers = (handler) => (...args) => {
  const helpers = args[args.length - 1];
  const match = args[0];
  const groups = args.slice(1, args.length - 3);
  return handler(match, groups, helpers);
};

const PACK_NAMES_JA = Object.freeze({
  "基础包": "ベーシックパック",
  "冒险包": "冒険パック",
  "奇运包": "奇運パック",
  "咒语包": "呪文パック",
  "指定包": "指定パック",
  "稀有包": "レアパック",
  "指定三连": "指定3連パック",
  "全幅包": "フルアートパック",
  "立体全幅包": "立体フルアートパック",
  "卡包": "パック",
});

const PACK_NAMES_EN = Object.freeze({
  "基础包": "Basic Pack",
  "冒险包": "Adventure Pack",
  "奇运包": "Fortune Pack",
  "咒语包": "Spell Pack",
  "指定包": "Specified Pack",
  "稀有包": "Rare Pack",
  "指定三连": "Specified Trio",
  "全幅包": "Full Art Pack",
  "立体全幅包": "3D Full Art Pack",
  "卡包": "Pack",
});

const VAULT_NAMES_JA = Object.freeze({
  "四次元腹袋": "四次元ポケット",
  "沐浴金池": "金粉の湯池",
  "等差养鱼池": "不思議ヶ池の養魚池",
  "陈酿酒坛": "熟成酒甕",
  "四季果树": "四季の果樹",
  "吞金银盆": "金食いの銀皿",
  "贪婪国库": "強欲の国庫",
  "金库": "金庫",
});

const VAULT_NAMES_EN = Object.freeze({
  "四次元腹袋": "4D Belly Pocket",
  "沐浴金池": "Gold Dust Basin",
  "等差养鱼池": "Mystery Fish Pond",
  "陈酿酒坛": "Aged Liquor Vat",
  "四季果树": "Four-Season Fruit Tree",
  "吞金银盆": "Coin-Eating Silver Bowl",
  "贪婪国库": "Greed Treasury",
  "金库": "Vault",
});

function plural(n, singular, pluralWord) {
  return Number(n) === 1 ? singular : pluralWord;
}

function txPack(name, lang) {
  const map = lang === "ja" ? PACK_NAMES_JA : PACK_NAMES_EN;
  return map[name] || (lang === "ja" ? "パック" : "Pack");
}

function txVault(name, lang) {
  const map = lang === "ja" ? VAULT_NAMES_JA : VAULT_NAMES_EN;
  return map[name] || name;
}

function txCardOrText(raw, helpers) {
  const trimmed = String(raw || "").trim();
  if (!trimmed) return "";
  const mappedCard = helpers.cardName(trimmed);
  if (mappedCard !== trimmed) {
    // src/i18n/index.js runs replaceEmbeddedCardNames() after patterns;
    // when a ja card name embeds the exact zh prefix (e.g. "防壁" -> "防壁（ディフェンシブウォール）"),
    // keep the bare name so replaceEmbeddedCardNames expands it once instead of twice.
    if (helpers.lang === "ja" && mappedCard.startsWith(trimmed)) return trimmed;
    return mappedCard;
  }
  return helpers.tx(trimmed);
}

function txSingleOp(part, lang) {
  const s = part.trim();
  let m;
  if ((m = /^底金 ([+-]?[0-9.]+)$/.exec(s))) {
    return lang === "ja" ? `基礎額 ${m[1]}` : `Base ${m[1]}`;
  }
  if ((m = /^倍率 ([+-][0-9.]+)$/.exec(s))) {
    return lang === "ja" ? `倍率 ${m[1]}` : `Mult ${m[1]}`;
  }
  if ((m = /^倍率 ×([0-9.]+)$/.exec(s))) {
    return lang === "ja" ? `倍率 ×${m[1]}` : `Mult ×${m[1]}`;
  }
  if ((m = /^已累计底金 ×([0-9.]+)$/.exec(s))) {
    return lang === "ja" ? `累計基礎額 ×${m[1]}` : `Accumulated Base ×${m[1]}`;
  }
  return s;
}

function txOps(str, lang) {
  return str
    .split("，")
    .map((p) => txSingleOp(p, lang))
    .join(lang === "ja" ? "、" : ", ");
}

function txHow(how, helpers) {
  const trimmed = how.trim();
  const dict = getRegisteredDicts()[helpers.lang];
  if (dict?.has(trimmed)) return dict.get(trimmed);
  return trimmed
    .split(" / ")
    .map((p) => helpers.tx(p.trim()))
    .join(" / ");
}

function txRandomChoices(body, helpers) {
  return body
    .split(" / ")
    .map((item) => {
      const m = /^(.+?)(?:（(.+?)）)? (\d+)%$/.exec(item.trim());
      if (!m) return helpers.tx(item.trim());
      const [, label, inner, weight] = m;
      const tLabel = helpers.tx(label);
      if (!inner) return `${tLabel} ${weight}%`;
      const tInner = inner === "送 1 张咒语"
        ? (helpers.lang === "ja" ? "呪文カード1枚" : "grant 1 Spell")
        : txOps(inner, helpers.lang);
      return helpers.lang === "ja"
        ? `${tLabel}（${tInner}） ${weight}%`
        : `${tLabel} (${tInner}) ${weight}%`;
    })
    .join(" / ");
}

function txClause(part, helpers, patterns) {
  const trimmed = part.trim();
  if (!trimmed) return part;
  const dict = getRegisteredDicts()[helpers.lang];
  if (dict?.has(trimmed)) return dict.get(trimmed);
  const mappedCard = helpers.cardName(trimmed);
  if (mappedCard !== trimmed) {
    if (helpers.lang === "ja" && mappedCard.startsWith(trimmed)) return trimmed;
    return mappedCard;
  }
  if (!/[\u4e00-\u9fff]/.test(trimmed)) return trimmed;
  let out = trimmed;
  for (const [regex, replacement] of patterns) {
    if (regex.test(out)) {
      out = out.replace(
        regex,
        typeof replacement === "function"
          ? (...args) => replacement(...args, helpers)
          : replacement,
      );
    }
  }
  return out;
}

function splitAndTranslate(sep, joinSepJa, joinSepEn, getPatterns) {
  return withHelpers((full, _groups, helpers) => {
    if (!/[\u4e00-\u9fff]/.test(full)) return full;
    if (helpers.lang === "ja" && /[\u3040-\u30ff]/.test(full)) return full;
    const parts = full.split(sep);
    if (parts.length < 2) return full;
    const joinSep = helpers.lang === "ja" ? joinSepJa : joinSepEn;
    const patterns = getPatterns(helpers.lang);
    return parts.map((part) => txClause(part, helpers, patterns)).join(joinSep);
  });
}

const PACK_NAME_ALT = "基础包|冒险包|奇运包|咒语包|指定包|稀有包|指定三连|全幅包|立体全幅包|卡包";
const VAULT_NAME_ALT = "四次元腹袋|沐浴金池|等差养鱼池|陈酿酒坛|四季果树|吞金银盆|贪婪国库|金库";
const GROWTH_LABEL_ALT = "涌泉|美肌|酿造|孕育|养鱼|剪缘|回收|孵化|金粉|进化|龙息|羽化|记仇|速成|生发|流浪|召美|圣光|替身|征税|图鉴|盗术|存银";
const RARITY_SHORT_ALT = "SS 神话|S 传说|A 史诗|B/C 精良|D–H 普通|GM 专用";
const RARITY_FOIL_ALT = "耀世神金箔|炽焰传说橙箔|秘境星紫虹箔|冰魄蔚蓝缎箔|象牙珠光典藏|虚空电青权限箔";

// =========================================================================
// Japanese Pattern Rules
// =========================================================================
const patternsJa = [
  // --- Pack Ladder (src/pack-ladder.js) ---
  [/^收录 (\d+) 种非咒语卡$/, "非呪文カードを $1 種収録"],
  [/^照料秘宝 (\d+) 次$/, "秘宝を $1 回世話する"],
  [/^累计购包 (\d+) 金币$/, "パック購入累計 $1 コイン"],
  [/^秘宝产出 (\d+) 金币$/, "秘宝から累計 $1 コイン産出"],
  [/^拥有 (\d+) 种指定卡$/, "指定ポケットカードを $1 種所持"],
  [/^完成 (\d+) 次岛屿旅途$/, "島の旅路を $1 回達成"],

  // --- Sub-Affixes (src/domain/sub-affixes.ts) ---
  [/^效果强度 \+(\d+)%$/, "効果強度 +$1%"],
  [/^这张卡的效果数值提升 \+(\d+)%$/, "このカードの効果数値が +$1% 上昇"],
  [/^产出更快 \+(\d+)%$/, "産出速度 +$1%"],
  [/^这张卡的产出与冷却速度加快 \+(\d+)%$/, "このカードの産出・クールダウン速度が +$1% 高速化"],
  [/^可存上限 \+(\d+)$/, "貯蔵上限 +$1"],
  [/^这张卡能攒下的产出或可用次数上限 \+(\d+)$/, "このカードの貯蔵上限・使用回数上限 +$1"],
  [/^成长与孵化效率 \+(\d+)%$/, "成長・孵化効率 +$1%"],
  [/^本卡成长与孵化效率提升 \+(\d+)%$/, "このカードの成長・孵化効率が +$1% 上昇"],
  [/^旅途进度 \+(\d+)$/, "旅路進行 +$1"],
  [/^每次使用这张卡，岛屿旅途额外前进 (\d+) 步$/, "このカードを使うたび、島の旅路が追加で $1 進む"],
  [/^(\d+)% 几率退税倍率翻倍$/, "$1% で還付倍率が2倍"],
  [/^领取时有 (\d+)% 几率使效果倍率翻倍，提高退税率，等级上限不变$/, "受取時に $1% の確率で効果倍率が2倍になり、還付率が上昇。レベルによる上限は変わりません"],
  [/^退税倍率 \+(\d+)%$/, "還付倍率 +$1%"],
  [/^效果倍率 \+(\d+)%，提高退税率，等级上限不变$/, "効果倍率 +$1% で還付率が上昇。レベルによる上限は変わりません"],
  [/^(\d+)% 几率双倍$/, "$1% で2倍"],
  [/^使用这张卡时有 (\d+)% 几率得到双倍收获$/, "このカード使用時、$1% の確率で2倍の収穫を得る"],

  // --- Book Pipeline / Presets / Cards Catalog / Growth ---
  [/^愿望软垫 \+(\d+)%$/, "コネクッション +$1%"],
  [/^变色龙拟态 · 软垫 \+(\d+)%$/, "カメレオン擬態 · コネクッション +$1%"],
  [/^再触发 (\d+)%$/, "再発動 $1%"],
  [/^时间折叠 ×([0-9.]+)$/, "時間圧縮 ×$1"],
  [/^钟摆加速 \+(\d+)%$/, "振り子加速 +$1%"],
  [/^奇鱼双倍 \+(\d+)%$/, "チドン2倍 +$1%"],
  [/^(香气增幅|密林生物|行星宝石|共鸣乐章|挚友共鸣) \+(\d+(?:\.\d+)?)%$/, withHelpers((_m, [label, pct], h) => `${h.tx(label)} +${pct}%`)],
  [/^撤下将清空连涨层数 \((\d+)\)$/, "外すと連続成長スタック ($1) がリセットされます"],
  [/^全幅异画 · 主效果 \+(\d+)% · 双副词条槽$/, "フルアート · 固有効果 +$1% · サブ特性枠 ×2"],
  [/^([^；]+)专属机能生效$/, withHelpers((_m, [name], h) => `${txCardOrText(name, h)}の固有機能が発動`)],
  [/^重复卡 ×(\d+)$/, "重複カード ×$1"],

  // --- Rarity & Opening Assets (src/utils/rarity.js, opening-assets.js) ---
  [/^★ (SS|S|GM) · 全幅 · ([^；]*)$/, withHelpers((_m, [rank, name], h) => `★ ${rank} · フルアート · ${txCardOrText(name, h)}`)],
  [/^✦ 彩虹全幅异画 · ([^；]*)$/, withHelpers((_m, [name], h) => `✦ 虹色フルアート · ${txCardOrText(name, h)}`)],
  [/^★ SS 神话曜金 · ([^；]*)$/, withHelpers((_m, [name], h) => `★ SS 神話曜金 · ${txCardOrText(name, h)}`)],
  [/^✦ S 级炽焰传说 · ([^；]*)$/, withHelpers((_m, [name], h) => `✦ S 熾焔伝説 · ${txCardOrText(name, h)}`)],
  [/^✦ A 级星紫史诗 · ([^；]*)$/, withHelpers((_m, [name], h) => `✦ A 星紫エピック · ${txCardOrText(name, h)}`)],
  [/^★ GM 权限卡 · ([^；]*)$/, withHelpers((_m, [name], h) => `★ GM 権限カード · ${txCardOrText(name, h)}`)],
  [/^([^；]+) · 极光彩虹全幅$/, withHelpers((_m, [tierLabel], h) => `${h.tx(tierLabel)} · オーロラ虹フルアート`)],
  [/^(SS 神话|S 传说|GM 专用) · 全幅异画$/, withHelpers((_m, [short], h) => `${h.tx(short)} · フルアート`)],
  [new RegExp(`^([^；]+) · (${RARITY_SHORT_ALT}) · 极光彩虹浮雕全幅$`), withHelpers((_m, [num, short], h) => `${num} · ${h.tx(short)} · オーロラ虹浮彫フルアート`)],
  [new RegExp(`^([^；]+) · (${RARITY_FOIL_ALT})$`), withHelpers((_m, [num, foil], h) => `${num} · ${h.tx(foil)}`)],
  [/^卡牌插画加载超时：(.+)$/, "カード画像の読み込みがタイムアウトしました：$1"],
  [/^卡牌插画加载失败：(.+)$/, "カード画像の読み込みに失敗しました：$1"],
  [/^卡牌插画解码失败：(.+)$/, "カード画像のデコードに失敗しました：$1"],
  [/^有 (\d+) 项开包资源加载失败，请重试。$/, "パック開封リソース $1 件の読み込みに失敗しました。再試行してください。"],

  // --- Book Engine: Universal Affixes (src/book-engine.js) ---
  [/^不占页，页数 \+(\d+)$/, "ページ消費なし、ページ数 +$1"],
  [/^放入 Book! 不占页，且 Book! 页数 \+(\d+)$/, "Book! 配置時ページ消費なし、さらに Book! ページ数 +$1"],
  [/^开库底金 \+(\d+)$/, "開庫基礎額 +$1"],
  [/^开库倍率 ×([0-9.]+)$/, "開庫倍率 ×$1"],
  [/^开库 ×([0-9.]+)，易碎$/, "開庫 ×$1（割れやすい）"],
  [/^开库时每次触发：倍率 ×([0-9.]+)；开库后 1\/(\d+) 概率碎裂（词条消失），碎时爆出 \+(\d+) 金币$/, "開庫時の発動ごと：倍率 ×$1；開庫後 1/$2 の確率で砕け（特性消失）、破損時に +$3 コイン放出"],
  [/^开库后 1\/(\d+) 概率碎裂（词条消失），碎时爆出 \+(\d+) 金币$/, "開庫後 1/$1 の確率で砕け（特性消失）、破損時に +$2 コイン放出"],
  [/^再触发 (\d+) 次$/, "再発動 $1 回"],
  [/^开库时本卡再触发 (\d+) 次$/, "開庫時このカードが追加で $1 回発動"],
  [/^开包 (\d+)% 多开 1 张$/, "開封時 $1% で 1 枚追加"],
  [/^每次开包 (\d+)% 概率多开 1 张牌(?:；另有 (\d+)% 概率多开 2 张)?$/, withHelpers((_m, [p1, p2]) => `パック開封ごとに ${p1}% で1枚追加${p2 ? `；さらに ${p2}% で2枚追加` : ""}`)],
  [/^开包 (\d+)% 赠同款券$/, "開封時 $1% で同パック券"],
  [/^每次开包 (\d+)% 概率获赠同款免费卡包券(?:，其中 (\d+)% 改赠全幅包券)?。立体全幅包只返普通全幅包券。$/, withHelpers((_m, [pct, fa]) => `パック開封ごとに ${pct}% で同種の無料パック券を獲得${fa ? `（うち ${fa}% はフルアートパック券に昇格）` : ""}。立体フルアートパックは通常フルアートパック券を返還。`)],
  [/^异画率 ×([0-9.]+)$/, "フルアート率 ×$1"],
  [/^全幅异画概率 ×([0-9.]+)(?:；开出异画时 (\d+)% 赠([^；]+?)券)?$/, withHelpers((_m, [alt, pct, pack]) => `フルアート確率 ×${alt}${pack ? `；フルアート出現時 ${pct}% で${txPack(pack, "ja")}券を獲得` : ""}`)],
  [/^历练每层底金 \+(\d+)$/, "歴戦1層ごと基礎額 +$1"],
  [/^每次开库 \/ 胜战 \/ 事件 \+1 层；开库时每层底金 \+(\d+)；每满 8 层倍率 ×1\.15（叠乘）$/, "開庫・勝利・イベントごとに +1 層；開庫時に1層ごと基礎額 +$1；8層ごとに倍率 ×1.15（乗算）"],
  [/^对决多抢 (\d+) 金币$/, "デュエル奪取 +$1 コイン"],
  [/^对决偷窃 \/ 进攻命中额外抢 \+(\d+) 金币(；无视普通防壁)?$/, withHelpers((_m, [coins, ig]) => `デュエルの盗取・攻撃命中時に追加で +${coins} コイン奪取${ig ? "；通常の防壁を無視" : ""}`)],
  [/^开局防盾 (\d+) 层$/, "開幕シールド $1 層"],
  [/^对决开局自带 (\d+) 层免费防盾(；格挡时反弹给对手)?$/, withHelpers((_m, [shields, ref]) => `デュエル開幕時に無料シールド ${shields} 層を付与${ref ? "；防御時に相手へ跳ね返す" : ""}`)],
  [/^看穿 (\d+) 张，逃跑 \+(\d+)%$/, "$1 枚見破り、逃走 +$2%"],
  [/^对决开局看穿 NPC (\d+) 张卡，逃跑率 \+(\d+)%(；始终预知对手意图)?$/, withHelpers((_m, [rev, flee, see]) => `デュエル開幕時にNPCのカードを ${rev} 枚見破り、逃走率 +${flee}%${see ? "；常に相手の意図を予知" : ""}`)],

  // --- Book Engine: Dynamic Exclusive Short Lines ---
  [/^陈酿酒坛，满坛 (\d+)$/, "熟成酒甕、満杯 $1"],
  [/^养鱼池，封顶 (\d+)$/, "養魚池、上限 $1"],
  [/^剪影板 (\d+) 个剪位$/, "縁切りボード $1 枠"],
  [/^每 (\d+) 包修复晶脆$/, "$1 パックごとにクリスタル修復"],
  [/^8 分钟存 (\d+)，邻水加速$/, "8分ごとに $1 貯蓄、水隣接で加速"],
  [/^每只奇兽底金 \+(\d+)$/, "奇獣1体ごと基礎額 +$1"],
  [/^开库 ×([0-9.]+)$/, "開庫 ×$1"],
  [/^打工底金 \+(\d+)$/, "アルバイト基礎額 +$1"],
  [/^底金 \+(\d+)，稳步生长$/, "基礎額 +$1、着実に成長"],
  [/^开库 ×([0-9.]+)，收后换位$/, "開庫 ×$1、開庫後に移動"],
  [/^对决自动挡 (\d+) 击$/, "デュエルで $1 撃自動防御"],
  [/^买包退税，胜战 \+(\d+)$/, "購入還付、勝利で +$1"],
  [/^按图鉴升阶，底金 \+(\d+)$/, "図鑑収録で強化、基礎額 +$1"],
  [/^重复卡存银 \+(\d+)$/, "重複カードで銀皿 +$1"],

  // --- Book Engine: Battle / Event / Ops / Vaults / Growth / Exclusive Details ---
  [/^每 (\d+) 只出战奇兽 \+1 助战（上限 3）$/, "編成中の奇獣 $1 体ごとに助っ人 +1（上限 3）"],
  [/^对决首张咒语 (\d+)% 不消耗$/, "デュエル最初の呪文が $1% で消費されない"],
  [/^对决开局免费透视 NPC (\d+) 张卡$/, "デュエル開幕時、NPCのカードを無料で $1 枚透視"],
  [/^同行 \/ 漂流遇到稀有事件的概率 ×([0-9.]+)$/, "同行・漂流でレアイベントに遭遇する確率 ×$1"],

  [/^开库时每次触发：([^；]+)$/, withHelpers((_m, [core]) => `開庫時の発動ごと：${txOps(core, "ja")}`)],
  [/^(位于首格时|位于末格时|位于首\/末格时|邻接水系卡时|邻接汽油时)：([^；]+)$/, withHelpers((_m, [when, ops], h) => `${h.tx(when)}：${txOps(ops, "ja")}`)],
  [/^(每只出战奇兽|每张出战卡|每个空页|出战卡每种稀有度|每个相邻卡|每收录 10 种卡|每种已解锁卡包)：([^；]+?)(?:（上限 (\d+)）)?$/, withHelpers((_m, [by, ops, max], h) => `${h.tx(by)}：${txOps(ops, "ja")}${max ? `（上限 ${max}）` : ""}`)],

  [/^金库「([^；]+?)」：每 ([0-9.]+) 分钟存 (\d+) 金币，最多 (\d+) 格(?:；邻接水系卡时产速 ×([0-9.]+))?$/, withHelpers((_m, [name, mins, per, max, wb]) => `金庫「${txVault(name, "ja")}」：${mins} 分ごとに ${per} コイン貯蓄、最大 ${max} 枠${wb ? `；水系カードに隣接時、産出速度 ×${wb}` : ""}`)],
  [/^邻接水系卡时产速 ×([0-9.]+)$/, "水系カードに隣接時、産出速度 ×$1"],
  [/^金库「([^；]+?)」：每 ([0-9.]+) 分钟或每拆 1 包推进 1 轮，底金 5→15→30→50…（5·n\(n\+1\)\/2），封顶 (\d+)$/, withHelpers((_m, [name, mins, cap]) => `金庫「${txVault(name, "ja")}」：${mins} 分ごと、または1パック開封ごとに1周進行、基礎額 5→15→30→50…（5·n(n+1)/2）、上限 ${cap}`)],
  [/^金库「([^；]+?)」：每 ([0-9.]+) 分钟或每拆 1 包发酵 1 天，底金 ([0-9→]+)（第 6 天）$/, withHelpers((_m, [name, mins, ladder]) => `金庫「${txVault(name, "ja")}」：${mins} 分ごと、または1パック開封ごとに1日熟成、基礎額 ${ladder}（6日目）`)],
  [/^金库「([^；]+?)」：每 ([0-9.]+) 分钟或每 (\d+) 包熟 1 颗金果（各 (\d+) 金币，共 (\d+) 颗）(?:；满树领取再送 1 张([^；]+?)券)?$/, withHelpers((_m, [name, mins, ppu, per, max, pack]) => `金庫「${txVault(name, "ja")}」：${mins} 分ごと、または ${ppu} パックごとに金の果実が1個実る（各 ${per} コイン、全 ${max} 個）${pack ? `；満実受取で${txPack(pack, "ja")}券を1枚贈呈` : ""}`)],
  [/^满树领取再送 1 张([^；]+?)券$/, withHelpers((_m, [pack]) => `満実受取で${txPack(pack, "ja")}券を1枚贈呈`)],
  [/^金库「([^；]+?)」：每开出 1 张重复卡存 \+(\d+) 金币，封顶 (\d+)$/, withHelpers((_m, [name, per, cap]) => `金庫「${txVault(name, "ja")}」：重複カードを1枚引くごとに +${per} コイン貯蓄、上限 ${cap}`)],
  [/^实付买包按 (\d+)% 起退税，随倍率提高，封顶 (\d+)。每场胜战另得 (\d+) 金币$/, "有料パック実払額の $1% から還付（倍率で上昇、上限 $2）。デュエル勝利ごとに別途 $3 コイン"],

  [/^胜战（\+(\d+)）$/, "デュエル勝利（+$1）"],
  [/^完成事件（\+(\d+)）$/, "イベント完了（+$1）"],
  [/^成长：按([^；]+?)自动升阶（([0-9 /]+)）$/, withHelpers((_m, [how, lvls], h) => `成長：${txHow(how, h)}に応じて自動昇格（${lvls}）`)],
  [/^孵化：([^；]+?)累计 (\d+) 点破壳觉醒$/, withHelpers((_m, [how, need], h) => `孵化：${txHow(how, h)}を累計 ${need} 達成で孵化覚醒`)],
  [/^记仇：([^；]+?)每次 \+1，满 (\d+) 爆发后清零$/, withHelpers((_m, [how, need], h) => `怨念：${txHow(how, h)}ごとに +1、${need} 到達で発動しリセット`)],
  [/^成长：([^；]+?)每次 \+1 经验，每满 (\d+) 点生出 1 张卡$/, withHelpers((_m, [how, cycle], h) => `成長：${txHow(how, h)}ごとに経験値 +1、${cycle} Ptごとにカードを1枚生み出す`)],
  [/^成长：([^；]+?)获得经验，升级阈值 ([0-9 /]+)$/, withHelpers((_m, [how, lvls], h) => `成長：${txHow(how, h)}で経験値獲得（Lv閾値 ${lvls}）`)],

  [/^钱包每 (\d+) 金币，底金 \+1（上限 \+(\d+)）$/, "所持コイン $1 ごとに基礎額 +1（上限 +$2）"],
  [/^把上次开库金币的 (\d+)% 加进底金$/, "前回開庫コインの $1% を基礎額に加算"],
  [/^倍率 < ([0-9.]+) 时倍率 \+([0-9.]+)，否则底金 \+(\d+)$/, "倍率 < $1 なら倍率 +$2、そうでなければ基礎額 +$3"],
  [/^随机：([^；]+)$/, withHelpers((_m, [body], h) => `ランダム：${txRandomChoices(body, h)}`)],
  [/^大吉上限升至 ×([0-9.]+)$/, "大吉倍率上限が ×$1 に上昇"],
  [/^(\d+)% 免疫大凶$/, "$1% の確率で大凶を回避"],
  [/^记仇满 3 时下次开库 ×([0-9.]+)（或对决偷窃翻倍），之后清零$/, "怨念が 3 に達すると次の開庫 ×$1（またはデュエルの盗取2倍）、その後リセット"],
  [/^开库每连跳 (\d+) 步，本卡倍率再 \+([0-9.]+)×（上限 ×([0-9.]+)）$/, "開庫が $1 ステップ連鎖するごとに、このカードの倍率 +$2×（上限 ×$3）"],
  [/^每 (\d+) 次开库，右邻改为连触发 2 次$/, "$1 回開庫ごとに右隣が2回連続発動"],
  [/^出战卡重触发上限提升到 (\d+) 次$/, "編成カードの再発動上限が $1 回に上昇"],
  [/^复制(右邻|左邻|首格卡)的专属效果$/, withHelpers((_m, [target]) => `${target === "右邻" ? "右隣" : target === "左邻" ? "左隣" : "先頭スロット"}の固有効果をコピー`)],
  [/^借用(左邻|右邻)的开库词条(?:（\+(\d+) 阶）)?$/, withHelpers((_m, [side, boost]) => `${side === "左邻" ? "左隣" : "右隣"}の開庫特性を借用${boost ? `（+${boost} ランク）` : ""}`)],
  [/^占 ([0-9.]+) 页$/, "$1 ページ消費"],
  [/^Book! 页数 \+(\d+)$/, "Book! ページ数 +$1"],
  [/^所有出战卡的通用词条 \+(\d+) 阶$/, "すべての編成カードの汎用特性 +$1 ランク"],
  [/^相邻卡的通用词条 \+(\d+) 阶$/, "隣接カードの汎用特性 +$1 ランク"],
  [/^自身通用词条 \+(\d+) 阶$/, "自身の汎用特性 +$1 ランク"],
  [/^词条的概率效果 ×([0-9.]+)（上限 100%）$/, "特性の確率効果 ×$1（上限 100%）"],
  [/^商店卡包 -(\d+)%（合计上限 30%）$/, "ショップのパック -$1%（合計上限 30%）"],
  [/^连续购买同一款卡包，每连 1 次再 -(\d+)%（上限 (\d+)%）$/, "同じパックを連続購入するごとに追加 -$1%（上限 $2%）"],
  [/^开出异画时赠稀有包券(?:（(\d+)% 改赠全幅包券）)?$/, withHelpers((_m, [pct]) => `フルアート出現時にレアパック券を贈呈${pct ? `（${pct}% でフルアートパック券に昇格）` : ""}`)],
  [/^携行每拆 (\d+) 包赠 1 张稀有包券$/, "編成して $1 パック開封ごとにレアパック券を1枚贈呈"],
  [/^每次开包额外 (\d+)% 概率获赠同款卡包券，立体全幅包改赠普通全幅包券$/, "パック開封ごとに追加で $1% の確率で同パック券を獲得（立体フルアートパックは通常フルアートパック券）"],
  [/^每次开包额外 (\d+)% 概率多开 1 张$/, "パック開封ごとに追加で $1% の確率で1枚多く出現"],
  [/^整包全是杂卡（道具卡）时补偿 (\d+) 金币$/, "パック内がすべてアイテムカードの時、$1 コインを補償"],
  [/^携行每实付 (\d+) 金币可得最多 (\d+) 珍珠金币$/, "編成して実払 $1 コインごとに最大 $2 真珠コインを獲得"],
  [/^每满 (\d+) 经验生出 1 张带 2 条高阶词条的常规指定卡$/, "経験値 $1 ごとに高ランク特性2つ付きの通常指定カードを1枚生み出す"],
  [/^携行每拆 (\d+) 包自动修复 1 条碎掉的晶脆$/, "編成して $1 パック開封ごとに砕けたクリスタル特性を1つ自動修復"],
  [/^开出新卡时，所有出战金库推进 (\d+) 轮$/, "新カード収録時、すべての編成金庫が $1 周進行"],
  [/^抽到时立得 (\d+) 金币$/, "引いた瞬間に $1 コイン獲得"],
  [/^抽到时立得 1 张([^；]+?)券$/, withHelpers((_m, [pack]) => `引いた瞬間に${txPack(pack, "ja")}券を1枚獲得`)],
  [/^抽到时立送 (\d+) 张随机咒语卡$/, "引いた瞬間にランダムな呪文カードを $1 枚獲得"],
  [/^所有定时金库产速 ×([0-9.]+)$/, "すべての時間金庫の産出速度 ×$1"],
  [/^储格型金库上限 \+(\d+) 格$/, "枠蓄積型金庫の上限 +$1 枠"],
  [/^相邻的水系金库产速 ×([0-9.]+)$/, "隣接する水系金庫の産出速度 ×$1"],
  [/^首格卡获得的经验 ×([0-9.]+)$/, "先頭スロットのカードが得る経験値 ×$1"],
  [/^出战的蛋每次多得 (\d+) 点孵化经验$/, "編成中の卵が得る孵化経験値 +$1"],
  [/^奇运清空后回涌 \+(\d+)%$/, "奇運リセット後に +$1% 還元"],
  [/^(邻接水系卡时，)?每包奇运 \+(\d+)%$/, withHelpers((_m, [water, pct]) => `${water ? "水系カードに隣接時、" : ""}パック開封ごとに奇運 +${pct}%`)],
  [/^对决自动挡下 (\d+) 次攻击$/, "デュエルで攻撃を $1 回自動防御"],
  [/^对决一次偷 (\d+) 张$/, "デュエルで一度に $1 枚盗む"],
  [/^断缘剪影板：(\d+) 个剪位，剪上的常规卡不再出现在卡包里$/, "縁切りボード：$1 枠。指定した通常カードはパックから出現しなくなる"],

  // --- Book Engine: Harvest Steps, Vault Progress, Trigger Logs ---
  [/^升级！解锁第 (\d+) 剪位$/, "レベルアップ！第 $1 縁切り枠を解放"],
  [/^升级！Lv\.(\d+)$/, "レベルアップ！Lv.$1"],
  [/^(\d+)\/(\d+) 格$/, "$1/$2 枠"],
  [/^第 (\d+) 轮$/, "第 $1 周"],
  [/^陈酿 (\d+) 天$/, "熟成 $1 日"],
  [/^(\d+)\/(\d+) 颗$/, "$1/$2 個"],
  [new RegExp(`^(${VAULT_NAME_ALT}) \\+(\\d+)$`), withHelpers((_m, [name, amt]) => `${txVault(name, "ja")} +${amt}`)],
  [/^模仿 \+([0-9.]+)$/, "模倣 +$1"],
  [/^(大吉|大凶反转) (\d+) 连 ×([0-9.]+)$/, withHelpers((_m, [res, streak, mult], h) => `${h.tx(res)} ${streak} 連 ×${mult}`)],
  [/^复制 ([^；]+)$/, withHelpers((_m, [name], h) => `コピー ${txCardOrText(name, h)}`)],
  [/^晶脆碎裂 \+(\d+)$/, "クリスタル破損 +$1"],
  [/^开库收益已达金库本金的 (\d+) 倍上限$/, "開庫収益は金庫元本の $1 倍上限に到達"],
  [/^晶脆碎裂 ×(\d+)$/, "クリスタル破損 ×$1"],
  [/^([^；]+?) · 诞下 ([^；]+)$/, withHelpers((_m, [parent, child], h) => `${txCardOrText(parent, h)} · ${txCardOrText(child, h)} が誕生`)],
  [/^底金 ([+-]?[0-9.]+)$/, "基礎額 $1"],
  [/^已累计底金 ×([0-9.]+)$/, "累計基礎額 ×$1"],
  [/^池鱼第 (\d+) 轮$/, "養魚 第 $1 周"],
  [/^陈酿第 (\d+) 天$/, "熟成 $1 日目"],
  [/^金果 \+(\d+)$/, "金の果実 +$1"],
  [/^银盆 \+(\d+)$/, "銀皿 +$1"],
  [/^国库 \+(\d+)$/, "国庫 +$1"],
  [/^金库推进 (\d+) 轮$/, "金庫 +$1 周進行"],
  [/^(\d+) 座金库$/, "金庫 $1 箇所"],
  [/^连封 · ([^；]+?)券$/, withHelpers((_m, [pack]) => `アンコール · ${txPack(pack, "ja")}券`)],
  [/^彩印 · ([^；]+?)券$/, withHelpers((_m, [pack]) => `フォイル · ${txPack(pack, "ja")}券`)],
  [/^([^；]+?) · 稀有包券$/, withHelpers((_m, [name], h) => `${txCardOrText(name, h)} · レアパック券`)],
  [/^稀有包券 \+(\d+)$/, "レアパック券 +$1"],
  [/^灵感 \+(\d+)$/, "ひらめき +$1"],
  [new RegExp(`^([^；]+?) · (${PACK_NAME_ALT})券$`), withHelpers((_m, [name, pack], h) => `${txCardOrText(name, h)} · ${txPack(pack, "ja")}券`)],
  [new RegExp(`^(${PACK_NAME_ALT})券 \\+(\\d+)$`), withHelpers((_m, [pack, cnt]) => `${txPack(pack, "ja")}券 +${cnt}`)],
  [/^修复 ([^；]+)$/, withHelpers((_m, [name], h) => `${txCardOrText(name, h)} を修復`)],
  [/^([^；]+?) · 珍珠金币$/, withHelpers((_m, [name], h) => `${txCardOrText(name, h)} · 真珠コイン`)],
  [/^珍珠 \+(\d+)$/, "真珠 +$1"],
  [/^([^；]+?) · 安慰金币$/, withHelpers((_m, [name], h) => `${txCardOrText(name, h)} · 補償コイン`)],
  [/^安慰 \+(\d+)$/, "補償 +$1"],
  [/^([^；]+?) · 立得金币$/, withHelpers((_m, [name], h) => `${txCardOrText(name, h)} · 即時コイン`)],
  [/^历练 \+(\d+)$/, "歴戦 +$1"],
  [/^(\d+) 层$/, "$1 層"],
  [/^产速 \+(\d+)%$/, "速度 +$1%"],

  // --- Dynamic Growth Delta, Affix Short, Numbered Card Chip, Composite Splitters ---
  [new RegExp(`^(${GROWTH_LABEL_ALT}) \\+(\\d+)$`), withHelpers((_m, [label, n], h) => `${h.tx(label)} +${n}`)],
  [/^([^；]+?) (D|B|A|S|SS)$/, withHelpers((full, [name, rank], h) => {
    if (/[\u3040-\u30ff]/.test(full)) return full;
    const translated = h.tx(name);
    return translated !== name ? `${translated} ${rank}` : full;
  })],
  [/^(\d{3,5}) ([^；]+)$/, withHelpers((full, [id, name], h) => {
    if (/[\u3040-\u30ff]/.test(full)) return full;
    const mapped = h.cardName(name);
    if (mapped === name || mapped.startsWith(name)) return full;
    return `${id} ${mapped}`;
  })],
  [/^.+ (?:且|或) .+$/, withHelpers((full, _g, h) => {
    if (!/[\u4e00-\u9fff]/.test(full) || /[\u3040-\u30ff]/.test(full)) return full;
    const sep = full.includes(" 且 ") ? " 且 " : " 或 ";
    const joinSep = sep === " 且 " ? " かつ " : " または ";
    return full.split(sep).map((p) => txClause(p, h, patternsJa)).join(joinSep);
  })],
  [/^[^；]+；.+$/, splitAndTranslate("；", "；", "; ", () => patternsJa)],
  [/^.+ · .+$/, splitAndTranslate(" · ", " · ", " · ", () => patternsJa)],
];

// =========================================================================
// English Pattern Rules
// =========================================================================
const patternsEn = [
  // --- Pack Ladder (src/pack-ladder.js) ---
  [/^收录 (\d+) 种非咒语卡$/, "Collect $1 non-Spell cards"],
  [/^照料秘宝 (\d+) 次$/, withHelpers((_m, [n]) => `Tend Relics ${n} ${plural(n, "time", "times")}`)],
  [/^累计购包 (\d+) 金币$/, "Spend $1 Coins on packs"],
  [/^秘宝产出 (\d+) 金币$/, "Earn $1 Coins from Relics"],
  [/^拥有 (\d+) 种指定卡$/, "Own $1 Specified Slot cards"],
  [/^完成 (\d+) 次岛屿旅途$/, withHelpers((_m, [n]) => `Complete ${n} Island ${plural(n, "Journey", "Journeys")}`)],

  // --- Sub-Affixes (src/domain/sub-affixes.ts) ---
  [/^效果强度 \+(\d+)%$/, "Effect power +$1%"],
  [/^这张卡的效果数值提升 \+(\d+)%$/, "Increases this card's effect values by +$1%"],
  [/^产出更快 \+(\d+)%$/, "Production speed +$1%"],
  [/^这张卡的产出与冷却速度加快 \+(\d+)%$/, "Speeds up this card's production and cooldown by +$1%"],
  [/^可存上限 \+(\d+)$/, "Storage cap +$1"],
  [/^这张卡能攒下的产出或可用次数上限 \+(\d+)$/, "Increases this card's stored output or charge cap by +$1"],
  [/^成长与孵化效率 \+(\d+)%$/, "Growth & hatch rate +$1%"],
  [/^本卡成长与孵化效率提升 \+(\d+)%$/, "Boosts this card's growth and hatching speed by +$1%"],
  [/^旅途进度 \+(\d+)$/, "Journey progress +$1"],
  [/^每次使用这张卡，岛屿旅途额外前进 (\d+) 步$/, "Advances Island Journey by +$1 extra each time this card is used"],
  [/^(\d+)% 几率退税倍率翻倍$/, "$1% chance for 2× rebate multiplier"],
  [/^领取时有 (\d+)% 几率使效果倍率翻倍，提高退税率，等级上限不变$/, "$1% chance to double the effect multiplier when claiming. This raises the rebate rate and leaves the level cap unchanged."],
  [/^退税倍率 \+(\d+)%$/, "Rebate multiplier +$1%"],
  [/^效果倍率 \+(\d+)%，提高退税率，等级上限不变$/, "+$1% to the effect multiplier. This raises the rebate rate and leaves the level cap unchanged."],
  [/^(\d+)% 几率双倍$/, "$1% chance to double"],
  [/^使用这张卡时有 (\d+)% 几率得到双倍收获$/, "$1% chance for double yield when using this card"],

  // --- Book Pipeline / Presets / Cards Catalog / Growth ---
  [/^愿望软垫 \+(\d+)%$/, "Favor Cushion +$1%"],
  [/^变色龙拟态 · 软垫 \+(\d+)%$/, "Chameleon Mimic · Favor Cushion +$1%"],
  [/^再触发 (\d+)%$/, "Retrigger $1%"],
  [/^时间折叠 ×([0-9.]+)$/, "Time Fold ×$1"],
  [/^钟摆加速 \+(\d+)%$/, "Pendulum Haste +$1%"],
  [/^奇鱼双倍 \+(\d+)%$/, "Chidon Double +$1%"],
  [/^(香气增幅|密林生物|行星宝石|共鸣乐章|挚友共鸣) \+(\d+(?:\.\d+)?)%$/, withHelpers((_m, [label, pct], h) => `${h.tx(label)} +${pct}%`)],
  [/^撤下将清空连涨层数 \((\d+)\)$/, "Removing resets growth streak ($1)"],
  [/^全幅异画 · 主效果 \+(\d+)% · 双副词条槽$/, "Full Art · Primary Effect +$1% · 2 Sub-Affix Slots"],
  [/^([^；]+)专属机能生效$/, withHelpers((_m, [name], h) => `${txCardOrText(name, h)}'s exclusive effect is active`)],
  [/^重复卡 ×(\d+)$/, "Duplicate ×$1"],

  // --- Rarity & Opening Assets (src/utils/rarity.js, opening-assets.js) ---
  [/^★ (SS|S|GM) · 全幅 · ([^；]*)$/, withHelpers((_m, [rank, name], h) => `★ ${rank} · Full Art · ${txCardOrText(name, h)}`)],
  [/^✦ 彩虹全幅异画 · ([^；]*)$/, withHelpers((_m, [name], h) => `✦ Prismatic Full Art · ${txCardOrText(name, h)}`)],
  [/^★ SS 神话曜金 · ([^；]*)$/, withHelpers((_m, [name], h) => `★ SS Solar Sovereign Gold · ${txCardOrText(name, h)}`)],
  [/^✦ S 级炽焰传说 · ([^；]*)$/, withHelpers((_m, [name], h) => `✦ S Blazing Legendary · ${txCardOrText(name, h)}`)],
  [/^✦ A 级星紫史诗 · ([^；]*)$/, withHelpers((_m, [name], h) => `✦ A Arcane Amethyst Epic · ${txCardOrText(name, h)}`)],
  [/^★ GM 权限卡 · ([^；]*)$/, withHelpers((_m, [name], h) => `★ GM Master Card · ${txCardOrText(name, h)}`)],
  [/^([^；]+) · 极光彩虹全幅$/, withHelpers((_m, [tierLabel], h) => `${h.tx(tierLabel)} · Aurora Rainbow Full Art`)],
  [/^(SS 神话|S 传说|GM 专用) · 全幅异画$/, withHelpers((_m, [short], h) => `${h.tx(short)} · Full Art`)],
  [new RegExp(`^([^；]+) · (${RARITY_SHORT_ALT}) · 极光彩虹浮雕全幅$`), withHelpers((_m, [num, short], h) => `${num} · ${h.tx(short)} · Hyper-Prismatic Rainbow Alt`)],
  [new RegExp(`^([^；]+) · (${RARITY_FOIL_ALT})$`), withHelpers((_m, [num, foil], h) => `${num} · ${h.tx(foil)}`)],
  [/^卡牌插画加载超时：(.+)$/, "Card artwork load timed out: $1"],
  [/^卡牌插画加载失败：(.+)$/, "Failed to load card artwork: $1"],
  [/^卡牌插画解码失败：(.+)$/, "Failed to decode card artwork: $1"],
  [/^有 (\d+) 项开包资源加载失败，请重试。$/, withHelpers((_m, [n]) => `Failed to load ${n} pack opening ${plural(n, "asset", "assets")}. Please retry.`)],

  // --- Book Engine: Universal Affixes (src/book-engine.js) ---
  [/^不占页，页数 \+(\d+)$/, withHelpers((_m, [n]) => `0 pages, Book! +${n} ${plural(n, "page", "pages")}`)],
  [/^放入 Book! 不占页，且 Book! 页数 \+(\d+)$/, withHelpers((_m, [n]) => `Takes 0 pages in Book! and grants +${n} Book! ${plural(n, "page", "pages")}`)],
  [/^开库底金 \+(\d+)$/, "Harvest Base +$1"],
  [/^开库倍率 ×([0-9.]+)$/, "Harvest Mult ×$1"],
  [/^开库 ×([0-9.]+)，易碎$/, "Harvest ×$1, Fragile"],
  [/^开库时每次触发：倍率 ×([0-9.]+)；开库后 1\/(\d+) 概率碎裂（词条消失），碎时爆出 \+(\d+) 金币$/, "Each harvest trigger: Mult ×$1; after harvest, 1/$2 chance to shatter (affix lost) and burst for +$3 Coins"],
  [/^开库后 1\/(\d+) 概率碎裂（词条消失），碎时爆出 \+(\d+) 金币$/, "after harvest, 1/$1 chance to shatter (affix lost) and burst for +$2 Coins"],
  [/^再触发 (\d+) 次$/, "Retrigger $1x"],
  [/^开库时本卡再触发 (\d+) 次$/, withHelpers((_m, [n]) => `Retriggers this card ${n} ${plural(n, "time", "times")} on harvest`)],
  [/^开包 (\d+)% 多开 1 张$/, "$1% chance for +1 card per pack"],
  [/^每次开包 (\d+)% 概率多开 1 张牌(?:；另有 (\d+)% 概率多开 2 张)?$/, withHelpers((_m, [p1, p2]) => `Each pack has a ${p1}% chance for +1 extra card${p2 ? `; plus ${p2}% for +2 extra cards` : ""}`)],
  [/^开包 (\d+)% 赠同款券$/, "$1% chance for free same-pack voucher"],
  [/^每次开包 (\d+)% 概率获赠同款免费卡包券(?:，其中 (\d+)% 改赠全幅包券)?。立体全幅包只返普通全幅包券。$/, withHelpers((_m, [pct, fa]) => `Each pack has a ${pct}% chance to grant a free same-pack voucher${fa ? ` (${fa}% upgraded to a Full Art Pack voucher)` : ""}. 3D Full Art Packs refund a standard Full Art Pack voucher.`)],
  [/^异画率 ×([0-9.]+)$/, "Full Art rate ×$1"],
  [/^全幅异画概率 ×([0-9.]+)(?:；开出异画时 (\d+)% 赠([^；]+?)券)?$/, withHelpers((_m, [alt, pct, pack]) => `Full Art chance ×${alt}${pack ? `; ${pct}% chance on Full Art pull to grant a ${txPack(pack, "en")} voucher` : ""}`)],
  [/^历练每层底金 \+(\d+)$/, "Quest Base +$1 per stack"],
  [/^每次开库 \/ 胜战 \/ 事件 \+1 层；开库时每层底金 \+(\d+)；每满 8 层倍率 ×1\.15（叠乘）$/, "+1 stack per harvest / Duel win / event; +$1 Base per stack on harvest; ×1.15 Mult per 8 stacks (multiplicative)"],
  [/^对决多抢 (\d+) 金币$/, "Duel steal +$1 Coins"],
  [/^对决偷窃 \/ 进攻命中额外抢 \+(\d+) 金币(；无视普通防壁)?$/, withHelpers((_m, [coins, ig]) => `Steal / attack hits in Duels take +${coins} extra Coins${ig ? "; ignores standard Defensive Wall" : ""}`)],
  [/^开局防盾 (\d+) 层$/, withHelpers((_m, [n]) => `Start with ${n} ${plural(n, "shield", "shields")}`)],
  [/^对决开局自带 (\d+) 层免费防盾(；格挡时反弹给对手)?$/, withHelpers((_m, [n, ref]) => `Start Duels with ${n} free ${plural(n, "shield", "shields")}${ref ? "; reflects attacks when blocking" : ""}`)],
  [/^看穿 (\d+) 张，逃跑 \+(\d+)%$/, withHelpers((_m, [rev, flee]) => `Reveal ${rev} ${plural(rev, "card", "cards")}, flee +${flee}%`)],
  [/^对决开局看穿 NPC (\d+) 张卡，逃跑率 \+(\d+)%(；始终预知对手意图)?$/, withHelpers((_m, [rev, flee, see]) => `Reveal ${rev} NPC ${plural(rev, "card", "cards")} at Duel start, flee rate +${flee}%${see ? "; always foresee opponent's intent" : ""}`)],

  // --- Book Engine: Dynamic Exclusive Short Lines ---
  [/^陈酿酒坛，满坛 (\d+)$/, "Aged Liquor Vat, max $1"],
  [/^养鱼池，封顶 (\d+)$/, "Fish Pond, cap $1"],
  [/^剪影板 (\d+) 个剪位$/, withHelpers((_m, [n]) => `Sever Board: ${n} ${plural(n, "slot", "slots")}`)],
  [/^每 (\d+) 包修复晶脆$/, "Repair Crystal every $1 packs"],
  [/^8 分钟存 (\d+)，邻水加速$/, "Stores $1 every 8 min; faster beside Water"],
  [/^每只奇兽底金 \+(\d+)$/, "Base +$1 per Creature"],
  [/^开库 ×([0-9.]+)$/, "Harvest ×$1"],
  [/^打工底金 \+(\d+)$/, "Side-job Base +$1"],
  [/^底金 \+(\d+)，稳步生长$/, "Base +$1, grows steadily"],
  [/^开库 ×([0-9.]+)，收后换位$/, "Harvest ×$1, relocates after"],
  [/^对决自动挡 (\d+) 击$/, withHelpers((_m, [n]) => `Auto-block ${n} Duel ${plural(n, "hit", "hits")}`)],
  [/^买包退税，胜战 \+(\d+)$/, "Pack tax rebate, +$1 per Duel win"],
  [/^按图鉴升阶，底金 \+(\d+)$/, "Scales with Binder, Base +$1"],
  [/^重复卡存银 \+(\d+)$/, "Duplicate card stores +$1"],

  // --- Book Engine: Battle / Event / Ops / Vaults / Growth / Exclusive Details ---
  [/^每 (\d+) 只出战奇兽 \+1 助战（上限 3）$/, "Per $1 active Creatures: +1 ally (max 3)"],
  [/^对决首张咒语 (\d+)% 不消耗$/, "$1% chance the first Spell in a Duel is not consumed"],
  [/^对决开局免费透视 NPC (\d+) 张卡$/, withHelpers((_m, [n]) => `Free peek at ${n} NPC ${plural(n, "card", "cards")} at Duel start`)],
  [/^同行 \/ 漂流遇到稀有事件的概率 ×([0-9.]+)$/, "Rare event chance ×$1 on Accompany / Drift"],

  [/^开库时每次触发：([^；]+)$/, withHelpers((_m, [core]) => `Each harvest trigger: ${txOps(core, "en")}`)],
  [/^(位于首格时|位于末格时|位于首\/末格时|邻接水系卡时|邻接汽油时)：([^；]+)$/, withHelpers((_m, [when, ops], h) => `${h.tx(when)}: ${txOps(ops, "en")}`)],
  [/^(每只出战奇兽|每张出战卡|每个空页|出战卡每种稀有度|每个相邻卡|每收录 10 种卡|每种已解锁卡包)：([^；]+?)(?:（上限 (\d+)）)?$/, withHelpers((_m, [by, ops, max], h) => `${h.tx(by)}: ${txOps(ops, "en")}${max ? ` (max ${max})` : ""}`)],

  [/^金库「([^；]+?)」：每 ([0-9.]+) 分钟存 (\d+) 金币，最多 (\d+) 格(?:；邻接水系卡时产速 ×([0-9.]+))?$/, withHelpers((_m, [name, mins, per, max, wb]) => `Vault "${txVault(name, "en")}": stores ${per} Coins every ${mins} min, up to ${max} ${plural(max, "charge", "charges")}${wb ? `; ×${wb} speed beside a Water card` : ""}`)],
  [/^邻接水系卡时产速 ×([0-9.]+)$/, "×$1 speed beside a Water card"],
  [/^金库「([^；]+?)」：每 ([0-9.]+) 分钟或每拆 1 包推进 1 轮，底金 5→15→30→50…（5·n\(n\+1\)\/2），封顶 (\d+)$/, withHelpers((_m, [name, mins, cap]) => `Vault "${txVault(name, "en")}": +1 round every ${mins} min or pack opened, Base 5→15→30→50... (5·n(n+1)/2), cap ${cap}`)],
  [/^金库「([^；]+?)」：每 ([0-9.]+) 分钟或每拆 1 包发酵 1 天，底金 ([0-9→]+)（第 6 天）$/, withHelpers((_m, [name, mins, ladder]) => `Vault "${txVault(name, "en")}": ages 1 day every ${mins} min or pack opened, Base ${ladder} (Day 6)`)],
  [/^金库「([^；]+?)」：每 ([0-9.]+) 分钟或每 (\d+) 包熟 1 颗金果（各 (\d+) 金币，共 (\d+) 颗）(?:；满树领取再送 1 张([^；]+?)券)?$/, withHelpers((_m, [name, mins, ppu, per, max, pack]) => `Vault "${txVault(name, "en")}": ripens 1 golden fruit every ${mins} min or ${ppu} packs (${per} Coins each, ${max} max)${pack ? `; claiming full tree grants 1 ${txPack(pack, "en")} voucher` : ""}`)],
  [/^满树领取再送 1 张([^；]+?)券$/, withHelpers((_m, [pack]) => `claiming full tree grants 1 ${txPack(pack, "en")} voucher`)],
  [/^金库「([^；]+?)」：每开出 1 张重复卡存 \+(\d+) 金币，封顶 (\d+)$/, withHelpers((_m, [name, per, cap]) => `Vault "${txVault(name, "en")}": stores +${per} Coins per duplicate card pulled, cap ${cap}`)],
  [/^实付买包按 (\d+)% 起退税，随倍率提高，封顶 (\d+)。每场胜战另得 (\d+) 金币$/, "Paid packs rebate from $1% up with multipliers, cap $2. Each Duel win adds $3 Coins"],

  [/^胜战（\+(\d+)）$/, "Duel win (+$1)"],
  [/^完成事件（\+(\d+)）$/, "Event completed (+$1)"],
  [/^成长：按([^；]+?)自动升阶（([0-9 /]+)）$/, withHelpers((_m, [how, lvls], h) => `Growth: auto-levels via ${txHow(how, h)} (${lvls})`)],
  [/^孵化：([^；]+?)累计 (\d+) 点破壳觉醒$/, withHelpers((_m, [how, need], h) => `Hatch: reach ${need} via ${txHow(how, h)} to hatch & awaken`)],
  [/^记仇：([^；]+?)每次 \+1，满 (\d+) 爆发后清零$/, withHelpers((_m, [how, need], h) => `Grudge: +1 on ${txHow(how, h)}; unleashes at ${need} then resets`)],
  [/^成长：([^；]+?)每次 \+1 经验，每满 (\d+) 点生出 1 张卡$/, withHelpers((_m, [how, cycle], h) => `Growth: +1 EXP on ${txHow(how, h)}; births 1 card every ${cycle} EXP`)],
  [/^成长：([^；]+?)获得经验，升级阈值 ([0-9 /]+)$/, withHelpers((_m, [how, lvls], h) => `Growth: gain EXP via ${txHow(how, h)} (thresholds ${lvls})`)],

  [/^钱包每 (\d+) 金币，底金 \+1（上限 \+(\d+)）$/, "+1 Base per $1 Coins in wallet (max +$2)"],
  [/^把上次开库金币的 (\d+)% 加进底金$/, "Adds $1% of last harvest Coins to Base"],
  [/^倍率 < ([0-9.]+) 时倍率 \+([0-9.]+)，否则底金 \+(\d+)$/, "If Mult < $1, Mult +$2; otherwise Base +$3"],
  [/^随机：([^；]+)$/, withHelpers((_m, [body], h) => `Random: ${txRandomChoices(body, h)}`)],
  [/^大吉上限升至 ×([0-9.]+)$/, "Great Luck Mult cap raised to ×$1"],
  [/^(\d+)% 免疫大凶$/, "$1% chance to dodge Great Curse"],
  [/^记仇满 3 时下次开库 ×([0-9.]+)（或对决偷窃翻倍），之后清零$/, "At 3 Grudge, next harvest ×$1 (or doubles Duel steal), then resets"],
  [/^开库每连跳 (\d+) 步，本卡倍率再 \+([0-9.]+)×（上限 ×([0-9.]+)）$/, "Every $1 harvest steps chained, this card's Mult +$2× (cap ×$3)"],
  [/^每 (\d+) 次开库，右邻改为连触发 2 次$/, "Every $1 harvests, right neighbor retriggers twice"],
  [/^出战卡重触发上限提升到 (\d+) 次$/, "Raises active card retrigger cap to $1"],
  [/^复制(右邻|左邻|首格卡)的专属效果$/, withHelpers((_m, [target]) => `Copies ${target === "右邻" ? "right neighbor's" : target === "左邻" ? "left neighbor's" : "first-slot card's"} exclusive effect`)],
  [/^借用(左邻|右邻)的开库词条(?:（\+(\d+) 阶）)?$/, withHelpers((_m, [side, boost]) => `Borrows ${side === "左邻" ? "left neighbor's" : "right neighbor's"} harvest affixes${boost ? ` (+${boost} rank)` : ""}`)],
  [/^占 ([0-9.]+) 页$/, withHelpers((_m, [n]) => `Occupies ${n} ${plural(n, "page", "pages")}`)],
  [/^Book! 页数 \+(\d+)$/, withHelpers((_m, [n]) => `Book! +${n} ${plural(n, "page", "pages")}`)],
  [/^所有出战卡的通用词条 \+(\d+) 阶$/, "All active cards' universal affixes +$1 rank"],
  [/^相邻卡的通用词条 \+(\d+) 阶$/, "Adjacent cards' universal affixes +$1 rank"],
  [/^自身通用词条 \+(\d+) 阶$/, "Own universal affixes +$1 rank"],
  [/^词条的概率效果 ×([0-9.]+)（上限 100%）$/, "Affix trigger odds ×$1 (cap 100%)"],
  [/^商店卡包 -(\d+)%（合计上限 30%）$/, "Shop packs -$1% (30% total cap)"],
  [/^连续购买同一款卡包，每连 1 次再 -(\d+)%（上限 (\d+)%）$/, "Buying the same pack consecutively grants -$1% per streak (cap $2%)"],
  [/^开出异画时赠稀有包券(?:（(\d+)% 改赠全幅包券）)?$/, withHelpers((_m, [pct]) => `Grants a Rare Pack voucher on Full Art pull${pct ? ` (${pct}% upgraded to Full Art Pack voucher)` : ""}`)],
  [/^携行每拆 (\d+) 包赠 1 张稀有包券$/, "Grants 1 Rare Pack voucher every $1 packs opened while active"],
  [/^每次开包额外 (\d+)% 概率获赠同款卡包券，立体全幅包改赠普通全幅包券$/, "Extra $1% chance per pack for a same-pack voucher (3D Full Art refunds standard Full Art)"],
  [/^每次开包额外 (\d+)% 概率多开 1 张$/, "Extra $1% chance per pack for +1 card"],
  [/^整包全是杂卡（道具卡）时补偿 (\d+) 金币$/, "Refunds $1 Coins when an entire pack contains only Item cards"],
  [/^携行每实付 (\d+) 金币可得最多 (\d+) 珍珠金币$/, "Up to $2 Pearl Coins per $1 paid Coins while active"],
  [/^每满 (\d+) 经验生出 1 张带 2 条高阶词条的常规指定卡$/, "Every $1 EXP, births 1 regular Specified card with 2 high-rank affixes"],
  [/^携行每拆 (\d+) 包自动修复 1 条碎掉的晶脆$/, "Auto-repairs 1 shattered Crystal affix every $1 packs opened while active"],
  [/^开出新卡时，所有出战金库推进 (\d+) 轮$/, withHelpers((_m, [n]) => `Discovering a new card advances all active Vaults by ${n} ${plural(n, "round", "rounds")}`)],
  [/^抽到时立得 (\d+) 金币$/, "Grants $1 Coins instantly on pull"],
  [/^抽到时立得 1 张([^；]+?)券$/, withHelpers((_m, [pack]) => `Grants 1 ${txPack(pack, "en")} voucher instantly on pull`)],
  [/^抽到时立送 (\d+) 张随机咒语卡$/, withHelpers((_m, [n]) => `Grants ${n} random Spell ${plural(n, "card", "cards")} on pull`)],
  [/^所有定时金库产速 ×([0-9.]+)$/, "All timed Vaults produce ×$1 faster"],
  [/^储格型金库上限 \+(\d+) 格$/, withHelpers((_m, [n]) => `Charge-based Vault cap +${n} ${plural(n, "charge", "charges")}`)],
  [/^相邻的水系金库产速 ×([0-9.]+)$/, "Adjacent Water Vaults produce ×$1 faster"],
  [/^首格卡获得的经验 ×([0-9.]+)$/, "First-slot card gains ×$1 EXP"],
  [/^出战的蛋每次多得 (\d+) 点孵化经验$/, "Active Eggs gain +$1 extra hatch EXP each time"],
  [/^奇运清空后回涌 \+(\d+)%$/, "+$1% Luck rebound on reset"],
  [/^(邻接水系卡时，)?每包奇运 \+(\d+)%$/, withHelpers((_m, [water, pct]) => `${water ? "When beside a Water card, " : ""}+${pct}% Luck per pack`)],
  [/^对决自动挡下 (\d+) 次攻击$/, withHelpers((_m, [n]) => `Auto-blocks ${n} ${plural(n, "attack", "attacks")} in Duels`)],
  [/^对决一次偷 (\d+) 张$/, withHelpers((_m, [n]) => `Steals ${n} ${plural(n, "card", "cards")} at once in Duels`)],
  [/^断缘剪影板：(\d+) 个剪位，剪上的常规卡不再出现在卡包里$/, withHelpers((_m, [n]) => `Sever Board: ${n} ${plural(n, "slot", "slots")}; severed regular cards no longer drop from packs`)],

  // --- Book Engine: Harvest Steps, Vault Progress, Trigger Logs ---
  [/^升级！解锁第 (\d+) 剪位$/, "Level Up! Unlocked Sever Slot #$1"],
  [/^升级！Lv\.(\d+)$/, "Level Up! Lv.$1"],
  [/^(\d+)\/(\d+) 格$/, "$1/$2 charges"],
  [/^第 (\d+) 轮$/, "Round $1"],
  [/^陈酿 (\d+) 天$/, withHelpers((_m, [n]) => `Aged ${n} ${plural(n, "day", "days")}`)],
  [/^(\d+)\/(\d+) 颗$/, "$1/$2 fruits"],
  [new RegExp(`^(${VAULT_NAME_ALT}) \\+(\\d+)$`), withHelpers((_m, [name, amt]) => `${txVault(name, "en")} +${amt}`)],
  [/^模仿 \+([0-9.]+)$/, "Mimic +$1"],
  [/^(大吉|大凶反转) (\d+) 连 ×([0-9.]+)$/, withHelpers((_m, [res, streak, mult], h) => `${h.tx(res)} ${streak}-streak ×${mult}`)],
  [/^复制 ([^；]+)$/, withHelpers((_m, [name], h) => `Copy ${txCardOrText(name, h)}`)],
  [/^晶脆碎裂 \+(\d+)$/, "Crystal Shatter +$1"],
  [/^开库收益已达金库本金的 (\d+) 倍上限$/, "Harvest reached the $1x Vault principal cap"],
  [/^晶脆碎裂 ×(\d+)$/, "Crystal Shattered ×$1"],
  [/^([^；]+?) · 诞下 ([^；]+)$/, withHelpers((_m, [parent, child], h) => `${txCardOrText(parent, h)} · Birthed ${txCardOrText(child, h)}`)],
  [/^底金 ([+-]?[0-9.]+)$/, "Base $1"],
  [/^倍率 ([+-][0-9.]+)$/, "Mult $1"],
  [/^倍率 ×([0-9.]+)$/, "Mult ×$1"],
  [/^已累计底金 ×([0-9.]+)$/, "Accumulated Base ×$1"],
  [/^池鱼第 (\d+) 轮$/, "Pond Round $1"],
  [/^陈酿第 (\d+) 天$/, "Aged Day $1"],
  [/^金果 \+(\d+)$/, "Golden Fruit +$1"],
  [/^银盆 \+(\d+)$/, "Silver Bowl +$1"],
  [/^国库 \+(\d+)$/, "Treasury +$1"],
  [/^金库推进 (\d+) 轮$/, withHelpers((_m, [n]) => `Vaults +${n} ${plural(n, "round", "rounds")}`)],
  [/^(\d+) 座金库$/, withHelpers((_m, [n]) => `${n} ${plural(n, "Vault", "Vaults")}`)],
  [/^连封 · ([^；]+?)券$/, withHelpers((_m, [pack]) => `Encore · ${txPack(pack, "en")} Voucher`)],
  [/^彩印 · ([^；]+?)券$/, withHelpers((_m, [pack]) => `Foil · ${txPack(pack, "en")} Voucher`)],
  [/^([^；]+?) · 稀有包券$/, withHelpers((_m, [name], h) => `${txCardOrText(name, h)} · Rare Pack Voucher`)],
  [/^稀有包券 \+(\d+)$/, "Rare Pack Voucher +$1"],
  [/^灵感 \+(\d+)$/, "Inspiration +$1"],
  [new RegExp(`^([^；]+?) · (${PACK_NAME_ALT})券$`), withHelpers((_m, [name, pack], h) => `${txCardOrText(name, h)} · ${txPack(pack, "en")} Voucher`)],
  [new RegExp(`^(${PACK_NAME_ALT})券 \\+(\\d+)$`), withHelpers((_m, [pack, cnt]) => `${txPack(pack, "en")} Voucher +${cnt}`)],
  [/^修复 ([^；]+)$/, withHelpers((_m, [name], h) => `Repaired ${txCardOrText(name, h)}`)],
  [/^([^；]+?) · 珍珠金币$/, withHelpers((_m, [name], h) => `${txCardOrText(name, h)} · Pearl Coins`)],
  [/^珍珠 \+(\d+)$/, "Pearl +$1"],
  [/^([^；]+?) · 安慰金币$/, withHelpers((_m, [name], h) => `${txCardOrText(name, h)} · Consolation Coins`)],
  [/^安慰 \+(\d+)$/, "Consolation +$1"],
  [/^([^；]+?) · 立得金币$/, withHelpers((_m, [name], h) => `${txCardOrText(name, h)} · Instant Coins`)],
  [/^历练 \+(\d+)$/, "Quest +$1"],
  [/^(\d+) 层$/, withHelpers((_m, [n]) => `${n} ${plural(n, "stack", "stacks")}`)],
  [/^产速 \+(\d+)%$/, "Speed +$1%"],

  // --- Dynamic Growth Delta, Affix Short, Numbered Card Chip, Composite Splitters ---
  [new RegExp(`^(${GROWTH_LABEL_ALT}) \\+(\\d+)$`), withHelpers((_m, [label, n], h) => `${h.tx(label)} +${n}`)],
  [/^([^；]+?) (D|B|A|S|SS)$/, withHelpers((full, [name, rank], h) => {
    if (!/[\u4e00-\u9fff]/.test(full)) return full;
    const translated = h.tx(name);
    return translated !== name ? `${translated} ${rank}` : full;
  })],
  [/^(\d{3,5}) ([^；]+)$/, withHelpers((full, [id, name], h) => {
    if (!/[\u4e00-\u9fff]/.test(full)) return full;
    const mapped = h.cardName(name);
    return mapped !== name ? `${id} ${mapped}` : full;
  })],
  [/^.+ (?:且|或) .+$/, withHelpers((full, _g, h) => {
    if (!/[\u4e00-\u9fff]/.test(full)) return full;
    const sep = full.includes(" 且 ") ? " 且 " : " 或 ";
    const joinSep = sep === " 且 " ? " and " : " or ";
    return full.split(sep).map((p) => txClause(p, h, patternsEn)).join(joinSep);
  })],
  [/^[^；]+；.+$/, splitAndTranslate("；", "；", "; ", () => patternsEn)],
  [/^.+ · .+$/, splitAndTranslate(" · ", " · ", " · ", () => patternsEn)],
];

registerPatterns(patternsJa, patternsEn);
