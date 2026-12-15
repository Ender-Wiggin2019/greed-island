/* Central configuration for site URLs and community links across locales.
 * Fill in discord / x / itch URLs once created and they will automatically
 * appear in the Help & Settings pages for international players.
 */

export const SITE_ORIGIN = "https://hxh.ender-wiggin.com";

export const SITE_URLS = {
  root: `${SITE_ORIGIN}/`,
  zh: `${SITE_ORIGIN}/zh/`,
  ja: `${SITE_ORIGIN}/ja/`,
  en: `${SITE_ORIGIN}/en/`,
};

export const REPO_URL = "https://github.com/Ender-Wiggin2019/greed-island";
export const REPO_ISSUES_URL = `${REPO_URL}/issues`;

/** Optional overseas community links — leave empty string until account is live. */
export const OVERSEAS_COMMUNITY = {
  discordUrl: "",
  xUrl: "",
  xHandle: "",
  itchUrl: "",
  redditUrl: "",
};

export const CN_CONTACTS = [
  { id: "qq-group", label: "QQ群", value: "629987285" },
  { id: "qq", label: "QQ", value: "209926937" },
  { id: "wechat", label: "微信", value: "spshuxue2015" },
];

export function getCommunityItems(lang = "zh", { groupOnly = false } = {}) {
  if (lang === "zh") {
    return groupOnly ? [CN_CONTACTS[0]] : CN_CONTACTS;
  }
  const items = [];
  if (OVERSEAS_COMMUNITY.discordUrl) {
    items.push({
      id: "discord",
      label: "Discord",
      value: OVERSEAS_COMMUNITY.discordUrl,
      href: OVERSEAS_COMMUNITY.discordUrl,
    });
  }
  if (OVERSEAS_COMMUNITY.xUrl) {
    items.push({
      id: "x",
      label: "X (Twitter)",
      value: OVERSEAS_COMMUNITY.xHandle || OVERSEAS_COMMUNITY.xUrl,
      href: OVERSEAS_COMMUNITY.xUrl,
    });
  }
  if (OVERSEAS_COMMUNITY.itchUrl) {
    items.push({
      id: "itch",
      label: "itch.io",
      value: OVERSEAS_COMMUNITY.itchUrl,
      href: OVERSEAS_COMMUNITY.itchUrl,
    });
  }
  if (!groupOnly || items.length === 0) {
    items.push({
      id: "site",
      label: lang === "ja" ? "公式サイト" : "Play URL",
      value: SITE_URLS[lang] || SITE_URLS.zh,
      href: SITE_URLS[lang] || SITE_URLS.zh,
    });
  }
  if (!groupOnly) {
    items.push({
      id: "github",
      label: lang === "ja" ? "不具合・要望 (GitHub)" : "Feedback & Issues (GitHub)",
      value: "GitHub / greed-island",
      href: REPO_ISSUES_URL,
    });
  }
  return items;
}
