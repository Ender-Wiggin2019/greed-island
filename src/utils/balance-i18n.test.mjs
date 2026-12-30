import test from "node:test";
import assert from "node:assert/strict";
import "../i18n/init.js";
import { getRegisteredDicts, t, tx } from "../i18n/index.js";

const CJK_RE = /[\u3400-\u9fff]/;
const PLACEHOLDER_RE = /\{([A-Za-z0-9_]+)\}/g;

const CASES = [
  ["点卡看各自收益", {}],
  ["左侧 {n} 张 · {bonus} → {target}", { n: 7, bonus: "+8.4%", target: "Toraemon" }],
  ["贤者的海蓝宝石怎么摆？", {}],
  ["{s} 秒", { s: 7 }],
  ["{m} 分 {s} 秒", { m: 2, s: 7 }],
  ["首张新卡加权 · 连续 {n} 包重复", { n: 3 }],
  ["缺 {n} 种", { n: 5 }],
  ["已收齐", {}],
  ["当前可抽的卡已收齐。想发现新卡，可以换个卡包。", {}],
  ["已连续 {n} 包重复。下次付费开同款包，首张同稀有度的新卡多 {tickets} 份抽取权重。抽到新卡后重置。", { n: 3, tickets: 6 }],
  ["仅首张生效，稀有度不变。用券不累积，也不消耗。", {}],
  [" · 本阵 ×{mult}", { mult: 1.25 }],
  ["全队产金 ×{n}", { n: 1.3 }],
  ["全队提速 +{pct}%", { pct: 16 }],
  ["共 {n} 张产金卡 · 点卡看各自收益", { n: 3 }],
  ["全队产金 +{pct}%", { pct: 33.5 }],
  ["每 {time} 新攒约 {coins} 金币", { time: "5 min", coins: 12 }],
  ["兑换券 · 余 {n} 张", { n: 2 }],
  ["本次消耗 1 张，推进大天使的气息 {pct}%（最多 {max}%）；当前还差 {hours} 小时，接近满格时只结算剩余部分。", { pct: 12, max: 50, hours: 2.5 }],
  ["赐福", {}],
  ["全幅已齐，可为出战卡赐福 S/SS 副词条", {}],
  ["圣光赐福 · 新 S/SS 词条", {}],
  ["常规全幅异画已齐 · 选一张普通 Book! 卡牌赐福 S/SS 副词条", {}],
  ["暂无可接受大天使赐福的普通 Book! 卡牌。", {}],
  ["常规全幅异画已全部收录，本次点化自动转为圣光赐福：不重复发卡，改为「{affix}」并重置蓄力。", { affix: "SS" }],
  ["为「{name}」赐福副词条", { name: "Toraemon" }],
  ["圣光赐福完成", {}],
  ["集齐 3 张兑换券，共鸣引来「017 大天使的气息」", {}],
  ["消耗 3 张兑换券产生共鸣，引来传说中的「017 大天使的气息」。", {}],
  ["消耗 3 张兑换券产生共鸣，将「017 大天使的气息」晋升为全幅异画。", {}],
  ["消耗 3 张兑换券产生共鸣，将「017 大天使的气息」晋升为立体全幅。", {}],
  ["大天使的气息已蓄满，可先前往大天使赐福副词条", {}],
  ["大天使的气息已蓄满，请先点化一张普通卡牌", {}],
  ["多张兑换券可以共鸣，解锁大天使的下一重图鉴形态", {}],
  ["大天使的气息已经蓄满，常规全幅已齐时可先前往大天使赐福副词条，再使用兑换券加速。", {}],
  ["「大天使的气息」已蓄满，请先前往大天使赐福副词条后再使用兑换券加速。", {}],
  ["「大天使的气息」已蓄满，请先点化卡牌后再使用兑换券加速。", {}],
  ["基础 +{base} 经验（含阶位 +{rb}）", { base: 2, rb: 1 }],
  ["第 1 步 · 选择寄出的多余重复卡（消耗 1 张，当前基础回函 +{base} 经验）", { base: "2~3" }],
  ["即将寄出「{src}」（消耗 1 张），回函经验将直接注入「{dst}」。", { src: "025", dst: "049" }],
  ["选择目标卡牌 · 剩余 {progress}，用空可在回收屋恢复", { progress: "3/5" }],
  ["经验 +{a}~{b}", { a: 1, b: 2 }],
  ["经验 +{a}", { a: 1 }],
  ["选择有已装备副词条的目标卡牌 · 剩余 {progress}", { progress: "2/5" }],
  ["{h} 小时全词条升 SS", { h: 24 }],
  ["当前出战定时卡牌冷却清空并推进一轮；高等级额外推进已装备长蓄力卡与已开始未破壳奇蛋", {}],
  ["当前没有可加速的已出战定时卡牌，清泉保留（长耗时卡牌不受影响）。", {}],
  ["倾倒 1440L 清泉，当前暂无可加速的定时卡牌（长耗时卡牌不受影响）。", {}],
  ["选择一张已出战、已开始且仍有未完成蓄力或冷却的主动卡牌", {}],
  ["每次投入 10 金币最多增加 2 层怨气；达到 3 层即可影响下场对决，最多 5 层", {}],
  ["已蓄 4 层怨气，可影响下场对决；继续投入 10 金币只加 1 层", {}],
  ["每次投入 10 金币增加 2 层怨气；达到 3 层即可影响下场对决，最多 5 层", {}],
  ["投币蓄怨 · 10 金币", {}],
  ["怨气已满", {}],
  ["短时间内，口袋、鱼塘等收获必定双倍，温养和寄信经验也翻倍", {}],
  ["精力爆发 · 收获双倍", {}],
  ["10 分钟内，口袋、鱼塘等收获必定双倍，温养和寄信经验也翻倍", {}],
  ["10 分钟收获双倍", {}],
  [" · 自动", {}],
  ["放入能受增幅的生物卡，软垫会自动托住第一张", {}],
  ["这张生物当前无法获得软垫增幅，请换一张。", {}],
  ["不占页，自动增强第一张能受增幅的生物。点选可固定目标，再点一次恢复自动。", {}],
  ["排除 {name}", { name: "Razor" }],
];

function placeholders(value) {
  return [...String(value).matchAll(PLACEHOLDER_RE)].map((match) => match[1]).sort();
}

test("balance UI translations preserve every dynamic placeholder", () => {
  for (const [key, vars] of CASES) {
    for (const lang of ["ja", "en"]) {
      const template = getRegisteredDicts()[lang].get(key);
      assert.ok(template, `${lang} is not registered: ${key}`);
      assert.deepEqual(placeholders(template), placeholders(key), `${lang} template mismatch: ${key}`);
      const translated = t(key, vars, lang);
      assert.notEqual(translated, key, `${lang} is missing: ${key}`);
      assert.doesNotMatch(translated, PLACEHOLDER_RE, `${lang} left an unresolved placeholder: ${key}`);
      if (lang === "en") assert.doesNotMatch(translated, CJK_RE, `English CJK leak: ${key}`);
    }
  }
});

test("FieldGuide page thresholds use the registered dynamic pattern", () => {
  const source = "初始有 3 页。持有不同卡牌达到 12、30、60、95、130、160 种，基础容量就会依次升到 4、5、6、7、8、9 页。多数卡占 1 页，卡面会标出例外。";
  const en = tx(source, "en");
  const ja = tx(source, "ja");
  assert.match(en, /^Start with 3 pages\./);
  assert.match(en, /12, 30, 60, 95, 130, 160/);
  assert.doesNotMatch(en, CJK_RE);
  assert.match(ja, /^初期は 3 ページ。/);
  assert.match(ja, /12、30、60、95、130、160/);
});

test("runtime status translations cover the new target guards and consumable feedback", () => {
  const cases = [
    "挚友共鸣 +1.2%",
    "妖精王 · 经验 +46.2%",
    "睡眠少女 · 提速 +13.5%",
    "人鱼歌声 · 产金 +33.5%",
    "小矮人 · 离线 +32.5%",
    "离线提速 32.5%，在线提速 2.5%",
    "蓝色行星 · 宝石 ×2",
    "右侧宝石效果 ×2，图鉴产金 +2.5%",
    "增强右侧宝石。图鉴每收录 20 种卡，全队产金 +1%。",
    "倾倒 1440L 清泉，全场 2 张定时卡牌冷却缩短 50%！",
    "精力增强药生效！接下来 10 分钟，口袋、鱼塘等收获必定双倍，温养和寄信经验也翻倍。",
    "已蓄 3 层怨气，可影响下场对决；继续投入 10 金币可加 2 层",
    "每次投入 10 金币增加 2 层怨气（当前 2/5）",
    "服下魔女的回春药：当前出战定时卡牌冷却清空并推进一轮，已装备长蓄力卡与已开始未破壳奇蛋进度 +25%！",
    "「049 掌上人鱼」吃下荷尔蒙饼干，24 小时内所有副词条升至 SS 级！",
    "撕下影武者套票代班，「037 大天使的气息」奇蛋孵化进度快进 +4/12 格！",
    "圣光赐福！全部常规全幅已齐，大天使的气息为「掌上人鱼」赋予【增幅 SS】副词条！",
    "圣光赐福！「掌上人鱼」的【增幅】已达同阶或满阶，大天使的气息完成本轮祈愿并重新蓄力！",
  ];
  for (const source of cases) {
    for (const lang of ["ja", "en"]) {
      const translated = tx(source, lang);
      assert.notEqual(translated, source, `${lang} is missing runtime translation: ${source}`);
      if (lang === "en") assert.doesNotMatch(translated, CJK_RE, `English CJK leak: ${source}`);
    }
  }
});
