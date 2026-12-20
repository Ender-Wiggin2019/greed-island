// Stable order: the three low bits of the v2 memory-code charge byte store
// portrait index + 1. Zero is the original, unpersonalized format.
export const PORTRAIT_IDS = Object.freeze(["gon", "killua", "bisky", "kurapika", "leorio", "chrollo", "hisoka"]);
export const PORTRAIT_NAMES = Object.freeze({
  gon: "小杰",
  killua: "奇犽",
  bisky: "比斯吉",
  kurapika: "酷拉皮卡",
  leorio: "雷欧力",
  chrollo: "库洛洛",
  hisoka: "西索",
});
export const MAX_ISLAND_NAME = 8;
export const CHARACTER_ISLAND_NAMES = Object.freeze([
  ...Object.values(PORTRAIT_NAMES), "磊札", "甘舒", "果列奴", "绝兹绝拉", "金·富力士",
]);
// Keep previously issued preset passes valid on reload.
export const PRESET_ISLAND_NAMES = Object.freeze([
  "见习收藏家", "岛上探索者", "寻宝猎人", "卡片猎人", "遗迹猎人", ...CHARACTER_ISLAND_NAMES,
]);

export function islandNameFromProfile(nickname) {
  return [...(nickname ?? "").trim().normalize("NFC")].slice(0, MAX_ISLAND_NAME).join("");
}

export function islandPass(value) {
  const name = typeof value?.name === "string" ? value.name.trim().normalize("NFC") : "";
  if (!name || [...name].length > MAX_ISLAND_NAME || !PORTRAIT_IDS.includes(value?.portrait)) return null;
  if (/[\p{Cc}\p{Cf}\p{Cs}\p{Zl}\p{Zp}]/u.test(name) || !/[\p{L}\p{N}\p{S}]/u.test(name)) return null;
  return { name, portrait: value.portrait };
}

// Old saves have no islandPass field, even if they never opened a pack.
// Newly issued passes resume at the ticket until starter/open commits.
export function needsArrival(session) {
  return Boolean(session?.user?.id && session.bookState?.islandPass !== undefined &&
    session.bookState.tutorial?.step === "open" && !session.starterClaimed);
}
