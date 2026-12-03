import { api, requestKey, getGameMode, getConfig } from "./storage/game-api.js";

export const series = {
  spell: {
    title: "咒语卡包",
    en: "SPELL SERIES",
    tag: "咒语限定",
    desc: "从追踪到守护，收集玛莎多拉的咒语。",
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

export { api, requestKey, getGameMode, getConfig };
