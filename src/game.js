import { api, requestKey, getGameMode, getConfig } from "./storage/game-api.js";
import { assetUrl } from "../shared/pwa/assets.js";

export const series = {
  starter: {
    title: "登岛初遇卡包",
    en: "FIRST ENCOUNTER",
    tag: "免费初遇礼",
    desc: "撕开你在贪婪之岛的第一包卡牌，开启玛莎多拉的收藏旅程。",
  },
  "milestone-passbook": {
    title: "十包里程碑礼",
    en: "MILESTONE REWARD · 10 PACKS",
    tag: "十包赠礼",
    desc: "累计拆封满 10 包的专属里程碑卡包，为你奉上开启幸运存折的珍稀秘宝。",
  },
  "milestone-dice": {
    title: "二十包里程碑礼",
    en: "MILESTONE REWARD · 20 PACKS",
    tag: "二十包赠礼",
    desc: "累计拆封满 20 包的专属里程碑卡包，为你奉上多利亚斯风险骰子。",
  },
  relic: {
    title: "指定口袋包",
    en: "RELIC SERIES",
    tag: "指定口袋",
    desc: "寻觅编号 000–099 的岛上秘宝。",
  },
  adventure: {
    title: "全卡综合冒险包",
    en: "ADVENTURE SERIES",
    tag: "全岛混合",
    desc: "指定卡、咒语与自由口袋道具皆有机会出现。",
  },
  wilds: {
    title: "荒野奇兽生态包",
    en: "WILDS ECOLOGY SERIES",
    tag: "生态 · 伙伴 · 扩容",
    desc: "聚焦掌上伙伴、森林奇兽、成长之蛋与空间扩容系卡牌。",
  },
  dorias: {
    title: "多利亚斯奇运包",
    en: "DORIAS FORTUNE SERIES",
    tag: "奇运 · 宝石 · 乘算",
    desc: "汇聚风险赌运、命运宝石、商业返现与邻接乘算核心卡牌。",
  },
  rare: {
    title: "稀有典藏包",
    en: "RARE ARCHIVE SERIES",
    tag: "SS · S · A 典藏",
    desc: "仅从已知 SS、S、A 级指定口袋卡中典藏一张。",
  },
  spell: {
    title: "咒语包",
    en: "SPELL SERIES",
    tag: "咒语限定",
    desc: "从追踪到守护，收集玛莎多拉的咒语。",
  },
};

export const typeName = {
  spell: "咒语卡",
  slot: "指定口袋卡",
  item: "自由口袋卡",
  gm: "GM 专用卡",
};

export const artURL = (id, variant) =>
  assetUrl(
    "/art/island/" +
      encodeURIComponent(id) +
      "-" +
      (variant === "alt" ? "full" : "normal") +
      ".webp",
  );

// The source masters above stay in the repository for exports and future
// re-encodes. UI cards use crisp 1024 px display derivatives (q=93 / lossless copy
// for 1024 px normals) and 600 px Retina thumbnails (q=90) for BOOK pages.
export const displayURL = (id, variant) =>
  assetUrl(
    "/art/island-display/" +
      encodeURIComponent(id) +
      "-" +
      (variant === "alt" ? "full" : "normal") +
      ".webp",
  );

export const thumbURL = (id, variant) =>
  assetUrl(
    "/art/island-thumbs/" +
      encodeURIComponent(id) +
      "-" +
      (variant === "alt" ? "full" : "normal") +
      ".webp",
  );

/**
 * Resolve one of the explicit card image resources used by the UI.
 * Keeping this mapping in one place is important: opening preloads and the
 * mounted CardImage must address the exact same URL for the browser cache to
 * satisfy the first reveal without a second request.
 */
export const cardArtURL = (id, variant, size = "display") => {
  if (size === "thumb") return thumbURL(id, variant);
  if (size === "source") return artURL(id, variant);
  return displayURL(id, variant);
};

export { api, requestKey, getGameMode, getConfig };
