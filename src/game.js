import { api, requestKey, getGameMode, getConfig } from "./storage/game-api.js";
import { TRUE_ENDING_BONUS_CARD } from "./domain/endings.js";
import { TRADE_ITEMS } from "./domain/trade-shop.js";
import { assetUrl } from "../shared/pwa/assets.js";

// One entry per pack id (v4 ladder order). `title` is the short counter name
// from src/pack-ladder.js; `desc` is a single line describing the pool.
export const series = {
  starter: {
    title: "登岛初遇卡包",
    en: "FIRST ENCOUNTER",
    tag: "免费初遇礼",
    desc: "你在贪婪之岛的第一包，必得 022 脱拉A梦。",
  },
  "milestone-passbook": {
    title: "十包里程碑礼",
    en: "MILESTONE REWARD · 10 PACKS",
    tag: "十包赠礼",
    desc: "累计拆满 10 包的里程碑礼，必得 013 幸运存折。",
  },
  "milestone-dice": {
    title: "二十包里程碑礼",
    en: "MILESTONE REWARD · 20 PACKS",
    tag: "二十包赠礼",
    desc: "累计拆满 20 包的里程碑礼，必得 025 风险骰子。",
  },
  trade_ten: {
    title: "十连抽卡包",
    en: "TEN-DRAW PACK",
    tag: "全卡池十连抽",
    desc: "指定卡、道具卡和咒语卡混抽，每包 10 张。",
  },
  relic: {
    title: "基础包",
    en: "BASIC PACK",
    tag: "指定+杂卡",
    desc: "指定卡与道具混抽。购满 20 包后，20% 机会加送成长副本。",
  },
  adventure: {
    title: "冒险包",
    en: "ADVENTURE PACK",
    tag: "三连混抽",
    desc: "常规指定卡与道具卡混抽，一次三张。",
  },
  dorias: {
    title: "奇运包",
    en: "FORTUNE PACK",
    tag: "赌运宝石",
    desc: "赌运道具、命运宝石，还有找新卡、炼银的帮手。",
  },
  spell: {
    title: "咒语包",
    en: "SPELL PACK",
    tag: "一次性咒语",
    desc: "三张一次性咒语卡，对决与奇遇都靠它。",
  },
  pure_slot: {
    title: "指定包",
    en: "SPECIFIED PACK",
    tag: "纯指定卡",
    desc: "只出常规指定口袋卡，没有杂卡。",
  },
  rare: {
    title: "稀有包",
    en: "RARE PACK",
    tag: "A·S·SS",
    desc: "只出常规 A、S、SS 级指定卡。",
  },
  slot_trio: {
    title: "指定三连",
    en: "SPECIFIED TRIO",
    tag: "三张指定",
    desc: "三张纯常规指定卡，连撕三张。",
  },
  full_art: {
    title: "全幅包",
    en: "FULL ART PACK",
    tag: "必出全幅",
    desc: "可选指定卡、道具卡或咒语卡，必出该类未收录的全幅异画。",
  },
  stereo_art: {
    title: "立体全幅包",
    en: "STEREO FULL ART",
    tag: "三层景深",
    desc: "最高稀有度的全幅卡。转动卡面，前景与远景会随之移动。",
  },
  rare_ten: {
    title: "稀有十连包",
    en: "RARE TEN-PULL",
    tag: "十连必出 S+",
    desc: "连开 10 张 A/S/SS 指定卡，至少 1 张 S 或 SS 级，重复经验 ×3。",
  },
  full_art_ten: {
    title: "全幅十连包",
    en: "FULL ART TEN-PULL",
    tag: "十张全幅",
    desc: "连开 10 张全幅异画卡，必定附带副词条且至少 1 条 S/SS 级副词条。",
  },
  stereo_ten: {
    title: "星耀立体十连包",
    en: "STEREO TEN-PULL",
    tag: "十张立体",
    desc: "连开 10 张立体全幅卡（优先未收录），至少 1 条 S/SS 级副词条。",
  },
};

export const fullArtTypeName = { slot: "指定卡", item: "道具卡", spell: "咒语卡" };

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
// re-encodes. Use 896px display art for details and 480px for small cards
// (see tools/export-art.mjs).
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
  if (id === TRUE_ENDING_BONUS_CARD.id) return assetUrl("/art/ending/island-owner.webp");
  if (Object.hasOwn(TRADE_ITEMS, id)) return assetUrl("/art/trade/" + id + ".webp");
  if (size === "thumb") return thumbURL(id, variant);
  if (size === "source") return artURL(id, variant);
  return displayURL(id, variant);
};

export { api, requestKey, getGameMode, getConfig };
