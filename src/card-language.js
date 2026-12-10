import translations from "../data/card-locales.json";

export const cardLanguages = [
  { id: "zh", name: "中文" },
  { id: "ja", name: "日本語" },
  { id: "en", name: "English" },
];
const preference = "greed-island:v2:card-language";
export function readCardLanguage() {
  try {
    const value = localStorage.getItem(preference);
    if (cardLanguages.some(({ id }) => id === value)) return value;
  } catch {}
  return "zh";
}
export function writeCardLanguage(language) {
  if (!cardLanguages.some(({ id }) => id === language)) return;
  try { localStorage.setItem(preference, language); } catch {}
}
export function localizeCard(card, language) {
  const entry = translations[card.id];
  const text = entry?.[language];
  const gameDescription =
    text?.gameDescription ||
    text?.description ||
    card.gameDescription ||
    card.officialDescription ||
    card.description ||
    "";
  const officialDescription =
    text?.officialDescription !== undefined
      ? text.officialDescription
      : (card.officialDescription ?? null);
  const gameNumber = card.gameNumber ?? card.number;
  const gameRank = card.gameRank ?? card.rank;
  return {
    ...card,
    number: gameNumber,
    gameNumber,
    officialNumber: card.officialNumber ?? null,
    rank: gameRank,
    gameRank,
    officialRank: card.officialRank ?? null,
    name: text?.name || (language === "en" ? card.en : card.name),
    gameDescription,
    officialDescription,
    description: gameDescription || officialDescription || "",
    provenance: card.provenance ?? {
      number: "official",
      rankLimit: "official",
      description: "official",
    },
    language,
    searchNames: [
      gameNumber,
      card.officialNumber,
      card.name,
      card.en,
      ...cardLanguages.map(({ id }) => entry?.[id]?.name),
    ]
      .filter(Boolean)
      .join(" "),
  };
}
export const cardLabels = {
  zh: { slot: "指定口袋", spell: "咒语卡", item: "自由口袋", gm: "GM 专用", alt: "全幅异画" },
  ja: { slot: "指定ポケット", spell: "呪文カード", item: "フリーポケット", gm: "ゲームマスター専用", alt: "フルアート" },
  en: { slot: "Specified Slot", spell: "Spell Card", item: "Free Slot", gm: "Game Master Only", alt: "Full Art" },
};
