/* Locale-specific Open Graph, Twitter Card, canonical & hreflang metadata
 * for static entry shells (/, /zh/, /ja/, /en/).
 */

export const SITE_ORIGIN = "https://hxh.ender-wiggin.com";

export const LOCALE_META = {
  zh: {
    htmlLang: "zh-CN",
    ogLocale: "zh_CN",
    alternates: ["ja_JP", "en_US"],
    path: "/zh/",
    title: "贪婪之岛 · 玛莎多拉魔法商店（免费同人集卡网页游戏）",
    siteName: "贪婪之岛 · 玛莎多拉魔法商店",
    description:
      "免费即开即玩的《全职猎人》贪婪之岛同人网页游戏：横向手撕卡包、170 张中/日/英三语卡池（含全幅异画与3D立体全幅）、Book! 工作台连携、3D 风险骰子与炸弹魔/西索对决。",
    ogImage: `${SITE_ORIGIN}/og/og-zh.jpg`,
    ogImageAlt: "贪婪之岛 2.0 玛莎多拉魔法商店：全幅卡包、风险骰子与全幅异画卡牌预览",
    loadingText: "正在读取记忆卡…",
  },
  ja: {
    htmlLang: "ja",
    ogLocale: "ja_JP",
    alternates: ["en_US", "zh_CN"],
    path: "/ja/",
    title: "グリードアイランド · 魔法都市マサドラ（無料ファンメイド集カードWebゲーム）",
    siteName: "グリードアイランド · 魔法都市マサドラ",
    description:
      "登録不要・完全無料・広告なしの非公式グリードアイランド集カードWebゲーム。パックを横に破く開封体験、170種のカード（通常版・フルアート・3D立体フルアート）、BOOK!シナジー、リスキーダイスや爆弾魔・ヒソカ対決をブラウザで遊べます。",
    ogImage: `${SITE_ORIGIN}/og/og-ja.jpg`,
    ogImageAlt: "グリードアイランド 2.0 魔法都市マサドラ：フルアートパック・リスキーダイス・カードプレビュー",
    loadingText: "メモリーカードを読み込み中…",
  },
  en: {
    htmlLang: "en",
    ogLocale: "en_US",
    alternates: ["ja_JP", "zh_CN"],
    path: "/en/",
    title: "Greed Island · Masadora Magic Shop (Free Browser Card-Ripping Game)",
    siteName: "Greed Island · Masadora Magic Shop",
    description:
      "Free, ad-free unofficial Hunter × Hunter Greed Island browser game. Swipe to tear booster packs, collect 170 cards (Normal, Full Art & 3D Parallax), build Book! combos, roll the 3D Risky Dice, and duel Genthru & Hisoka — no signup required.",
    ogImage: `${SITE_ORIGIN}/og/og-en.jpg`,
    ogImageAlt: "Greed Island 2.0 Masadora Magic Shop: booster packs, 3D Risky Dice, and Full Art cards",
    loadingText: "Reading Memory Card...",
  },
};

function escapeAttr(value) {
  return String(value)
    .replace(/&/g, "&amp;")
    .replace(/"/g, "&quot;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

export function buildSocialMetaBlock(localeKey, { isRoot = false } = {}) {
  const meta = LOCALE_META[localeKey] || LOCALE_META.zh;
  const canonicalUrl = isRoot ? `${SITE_ORIGIN}/` : `${SITE_ORIGIN}${meta.path}`;
  const lines = [
    `<link rel="canonical" href="${escapeAttr(canonicalUrl)}" />`,
    `<link rel="alternate" hreflang="x-default" href="${SITE_ORIGIN}/" />`,
    `<link rel="alternate" hreflang="zh-Hans" href="${SITE_ORIGIN}/zh/" />`,
    `<link rel="alternate" hreflang="ja" href="${SITE_ORIGIN}/ja/" />`,
    `<link rel="alternate" hreflang="en" href="${SITE_ORIGIN}/en/" />`,
    `<meta property="og:type" content="website" />`,
    `<meta property="og:site_name" content="${escapeAttr(meta.siteName)}" />`,
    `<meta property="og:url" content="${escapeAttr(canonicalUrl)}" />`,
    `<meta property="og:title" content="${escapeAttr(meta.title)}" />`,
    `<meta property="og:description" content="${escapeAttr(meta.description)}" />`,
    `<meta property="og:locale" content="${escapeAttr(meta.ogLocale)}" />`,
    ...meta.alternates.map((alt) => `<meta property="og:locale:alternate" content="${escapeAttr(alt)}" />`),
    `<meta property="og:image" content="${escapeAttr(meta.ogImage)}" />`,
    `<meta property="og:image:type" content="image/jpeg" />`,
    `<meta property="og:image:width" content="1200" />`,
    `<meta property="og:image:height" content="630" />`,
    `<meta property="og:image:alt" content="${escapeAttr(meta.ogImageAlt)}" />`,
    `<meta name="twitter:card" content="summary_large_image" />`,
    `<meta name="twitter:title" content="${escapeAttr(meta.title)}" />`,
    `<meta name="twitter:description" content="${escapeAttr(meta.description)}" />`,
    `<meta name="twitter:image" content="${escapeAttr(meta.ogImage)}" />`,
    `<meta name="twitter:image:alt" content="${escapeAttr(meta.ogImageAlt)}" />`,
  ];
  return lines.map((line) => `    ${line}`).join("\n");
}

/** Rewrite html lang, title, description, launcher loading copy, and inject OG/Twitter tags. */
export function applyLocaleMetaToHtml(html, localeKey, { isRoot = false } = {}) {
  const meta = LOCALE_META[localeKey] || LOCALE_META.zh;
  let out = html;
  out = out.replace(/<html\b[^>]*>/i, `<html lang="${meta.htmlLang}">`);
  out = out.replace(/<title>[\s\S]*?<\/title>/i, `<title>${escapeAttr(meta.title)}</title>`);
  if (/<meta\s+name=["']description["'][^>]*>/i.test(out)) {
    out = out.replace(
      /<meta\s+name=["']description["'][\s\S]*?\/>/i,
      `<meta name="description" content="${escapeAttr(meta.description)}" />`,
    );
  }
  out = out.replace(
    /content:\s*"正在读取记忆卡…"/g,
    `content: ${JSON.stringify(meta.loadingText)}`,
  );
  // Strip any existing OG/Twitter/canonical/hreflang tags before injecting fresh block
  out = out
    .replace(/\s*<link\b[^>]*\brel=["'](?:canonical|alternate)["'][^>]*>\s*/gi, "\n")
    .replace(/\s*<meta\b[^>]*\b(?:property=["']og:|name=["']twitter:)[^>]*>\s*/gi, "\n");
  const block = buildSocialMetaBlock(localeKey, { isRoot });
  out = out.replace(/<\/head>/i, `${block}\n  </head>`);
  return out;
}
