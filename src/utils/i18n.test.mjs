import test from "node:test";
import assert from "node:assert/strict";
import {
  buildLocaleUrl,
  detectBrowserLanguage,
  detectPathLanguage,
  normalizeLang,
  resolveInitialLanguage,
} from "../../shared/i18n/locale.js";
import "../i18n/init.js";
import { describeSubAffix } from "../domain/sub-affixes.ts";
import { getRegisteredDicts, t, tx } from "../i18n/index.js";
import { applyLocaleMetaToHtml, LOCALE_META } from "../../tools/og-meta.mjs";

const ALLOWED_TYPOGRAPHY = new Set(["★", "✦", "↗", "↖", "↘", "↙", "←", "→", "↑", "↓", "—", "–", "·", "•", "※"]);
const EMOJI_RE = /(?:\p{Emoji_Presentation}|\p{Extended_Pictographic})/gu;
const CURRENCY_J_RE = /(?:\d|\})\s?J(?![A-Za-z0-9_])/;
const CJK_RE = /[\u4e00-\u9fff]/;

test("locale path-suffix detection and URL builder handle /zh, /ja, /en and preserve hash", () => {
  assert.equal(detectPathLanguage("/ja"), "ja");
  assert.equal(detectPathLanguage("/ja/"), "ja");
  assert.equal(detectPathLanguage("/en"), "en");
  assert.equal(detectPathLanguage("/en/"), "en");
  assert.equal(detectPathLanguage("/zh/"), "zh");
  assert.equal(detectPathLanguage("/v2/ja/"), "ja");
  assert.equal(detectPathLanguage("/v2/en"), "en");
  assert.equal(detectPathLanguage("/"), null);
  assert.equal(detectPathLanguage("/unknown"), null);

  assert.equal(normalizeLang("ja-JP"), "ja");
  assert.equal(normalizeLang("zh-TW"), "zh");
  assert.equal(normalizeLang("en-US"), "en");

  // Path suffix beats saved preference and query
  assert.equal(resolveInitialLanguage({ pathname: "/ja/", saved: "zh", search: "" }), "ja");
  assert.equal(resolveInitialLanguage({ pathname: "/en", saved: "ja", search: "" }), "en");
  // Saved preference beats default on root
  assert.equal(resolveInitialLanguage({ pathname: "/", saved: "ja", search: "", fallbackToBrowser: false }), "ja");

  // Unknown / unsupported browser locales ALWAYS fall back to Chinese ("zh")
  assert.equal(detectBrowserLanguage(["fr-FR", "de-DE"]), "zh");
  assert.equal(detectBrowserLanguage(["ko-KR"]), "zh");
  assert.equal(detectBrowserLanguage([]), "zh");
  assert.equal(detectBrowserLanguage(["ja-JP", "en-US"]), "ja");
  assert.equal(detectBrowserLanguage(["en-GB", "fr-FR"]), "en");
  assert.equal(
    resolveInitialLanguage({ pathname: "/", saved: null, search: "", hasExistingSave: false, browserLanguages: ["fr-FR", "es-ES"] }),
    "zh",
  );
  // Existing pre-i18n players keep Chinese even on an English or Japanese OS unless explicitly choosing a path or saved lang
  assert.equal(
    resolveInitialLanguage({ pathname: "/", saved: null, search: "", hasExistingSave: true, browserLanguages: ["en-US"] }),
    "zh",
  );
  assert.equal(
    resolveInitialLanguage({ pathname: "/", saved: null, search: "", hasExistingSave: true, browserLanguages: ["ja-JP"] }),
    "zh",
  );
  // Explicit locale path still wins even with an existing save
  assert.equal(
    resolveInitialLanguage({ pathname: "/en/", saved: null, search: "", hasExistingSave: true, browserLanguages: ["zh-CN"] }),
    "en",
  );

  assert.equal(buildLocaleUrl("ja", { pathname: "/", search: "", hash: "#shop" }), "/ja/#shop");
  assert.equal(buildLocaleUrl("en", { pathname: "/ja/", search: "?lang=ja", hash: "#book" }), "/en/#book");
  assert.equal(buildLocaleUrl("zh", { pathname: "/v2/en/", search: "", hash: "#help" }), "/v2/zh/#help");
});

test("all registered i18n ja/en dictionary entries obey zero-emoji and zero-J rules", () => {
  const { ja, en } = getRegisteredDicts();
  assert.ok(ja.size > 3000, `expected full ja dict (>3000 entries), got ${ja.size}`);
  assert.ok(en.size > 3000, `expected full en dict (>3000 entries), got ${en.size}`);

  const violations = [];
  for (const [key, val] of ja.entries()) {
    const emojis = [...val.matchAll(EMOJI_RE)].map((m) => m[0]).filter((c) => !ALLOWED_TYPOGRAPHY.has(c));
    if (emojis.length) violations.push(`ja emoji [${key}] -> ${emojis.join(" ")}`);
    if (CURRENCY_J_RE.test(val)) violations.push(`ja currency J [${key}] -> ${val}`);
  }
  for (const [key, val] of en.entries()) {
    const emojis = [...val.matchAll(EMOJI_RE)].map((m) => m[0]).filter((c) => !ALLOWED_TYPOGRAPHY.has(c));
    if (emojis.length) violations.push(`en emoji [${key}] -> ${emojis.join(" ")}`);
    if (CURRENCY_J_RE.test(val)) violations.push(`en currency J [${key}] -> ${val}`);
    if (CJK_RE.test(val)) violations.push(`en CJK leak [${key}] -> ${val}`);
  }
  assert.deepEqual(violations, [], `i18n guideline violations:\n${violations.slice(0, 20).join("\n")}`);
});

test("core UI and dynamic engine phrases translate cleanly in ja and en without CJK leaks or doubled ruby", () => {
  const samples = [
    "欢迎来到贪婪之岛！",
    "魔法都市 · 玛莎多拉",
    "登记身份",
    "收录 10 种非咒语卡 且 照料秘宝 2 次",
    "累计购包 180 金币 且 秘宝产出 90 金币",
    "025 风险骰子",
    "获得 120 金币",
    "挡下对手下一次反抢或攻击",
    "要竖起「防壁」",
    "系列集齐奖励",
    "首次集齐任意系列，即获赠 1 张本系列全幅异画",
    "已收进图鉴与背包 · 放入 Book! 享主效果 +15% 与双副词条槽",
    "0/3 份",
    "3/3 份",
    "2/5 尾",
    "1/3 瓶",
    "扩容 A",
    "丰饶 SS",
    "领取 2 份",
    "诞下 金粉少女",
    "稀有包 券",
    "★ SS · 全幅 · 大天使的气息",
    "实付退税 19.06% · Lv.5 上限 320 金币",
    "税务长的护手发放退税 +23 金币（效果倍率翻倍）！",
    "收下流浪红宝石旅途巨款 +60 金币（双倍触发！）！",
    "返奖额度可领 38/353 金币，余款购包后补领",
    "已攒 353 金币，付费买包补回返奖额度后可领",
    "陈酿满阶 · 可领 +218 金币",
    "陈酿满阶 · 可领 +218 金币（精力双倍）",
    "睡眠少女 · 产速 +35%",
    "增强右侧【宝石】效果，图鉴产金 +36%（合计上限 +48%）",
    "可代领 2 项产出 · 温养 1 枚奇蛋",
    "佣人熊猫管家代领完成（2 项产出，温养 1 枚奇蛋），共计入账 +185 金币！",
  ];
  for (const s of samples) {
    const enOut = tx(s, "en");
    const jaOut = tx(s, "ja");
    assert.ok(enOut && !CJK_RE.test(enOut), `EN leak for "${s}" -> "${enOut}"`);
    assert.ok(jaOut && !/（[^）]+）（[^）]+）/.test(jaOut), `JA doubled ruby for "${s}" -> "${jaOut}"`);
  }
  assert.equal(t("请填写 1 至 {max} 个字的玩家名。", { max: 12 }, "en"), "Please enter a name between 1 and 12 characters.");
});

test("089 affix rows and rank details distinguish the rate multiplier from a doubled payout", () => {
  for (const [rank, chance, power] of [["A", 5, 10], ["S", 10, 18], ["SS", 25, 28]]) {
    const fortune = describeSubAffix({ id: "fortune", rank }, "089");
    const amp = describeSubAffix({ id: "amplify", rank }, "089");
    assert.equal(fortune.text, `${chance}% 几率退税倍率翻倍`);
    assert.equal(amp.text, `退税倍率 +${power}%`);
    for (const desc of [fortune, amp]) {
      assert.match(desc.detail, /等级上限不变/);
      for (const line of [desc.text, desc.detail]) {
        assert.doesNotMatch(tx(line, "en"), CJK_RE);
        assert.notEqual(tx(line, "ja"), line);
      }
    }
    assert.equal(describeSubAffix({ id: "fortune", rank }, "022").text, `${chance}% 几率双倍`);
  }
});

test("OG static HTML generator injects locale-specific Open Graph and Twitter Card tags", () => {
  const base = '<!doctype html><html lang="zh-CN"><head><meta name="description" content="old" /><title>old</title></head><body></body></html>';
  for (const locale of ["zh", "ja", "en"]) {
    const out = applyLocaleMetaToHtml(base, locale, { isRoot: false });
    const meta = LOCALE_META[locale];
    assert.ok(out.includes(`<html lang="${meta.htmlLang}">`));
    assert.ok(out.includes(`property="og:image" content="${meta.ogImage}"`));
    assert.ok(out.includes(`property="og:locale" content="${meta.ogLocale}"`));
    assert.ok(out.includes('name="twitter:card" content="summary_large_image"'));
    assert.ok(out.includes(`href="https://hxh.ender-wiggin.com/${locale}/"`));
  }
});
