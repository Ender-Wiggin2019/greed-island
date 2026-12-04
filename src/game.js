import { api, requestKey, getGameMode, getConfig } from "./storage/game-api.js";

export const series = {
  starter: {
    title: "登岛初遇卡包",
    en: "FIRST ENCOUNTER · A-22",
    tag: "必得 A-22 虎艾蒙",
    desc: "撕开你的第一包贪婪之岛卡牌，收获会为你持续攒下金币的财富伙伴「虎艾蒙」。",
  },
  relic: {
    title: "指定口袋包",
    en: "RELIC SERIES",
    tag: "指定口袋",
    desc: "寻觅编号 000–099 的岛上秘宝。",
  },
  adventure: {
    title: "岛屿冒险包",
    en: "ADVENTURE SERIES",
    tag: "全岛混合",
    desc: "指定卡、咒语与自由口袋道具皆有机会出现。",
  },
  rare: {
    title: "稀有典藏包",
    en: "RARE ARCHIVE SERIES",
    tag: "SS · S · A 典藏",
    desc: "仅从已知 SS、S、A 级指定口袋卡中典藏一张。",
  },
  spell: {
    title: "咒语卡包",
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
  "/art/island/" +
  encodeURIComponent(id) +
  "-" +
  (variant === "alt" ? "full" : "normal") +
  ".webp";

// The source masters above stay in the repository for exports and future
// re-encodes. UI cards use crisp 1024 px display derivatives (q=93 / lossless copy
// for 1024 px normals) and 600 px Retina thumbnails (q=90) for BOOK pages.
export const displayURL = (id, variant) =>
  "/art/island-display/" +
  encodeURIComponent(id) +
  "-" +
  (variant === "alt" ? "full" : "normal") +
  ".webp";

export const thumbURL = (id, variant) =>
  "/art/island-thumbs/" +
  encodeURIComponent(id) +
  "-" +
  (variant === "alt" ? "full" : "normal") +
  ".webp";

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
