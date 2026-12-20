import translations from "../data/card-locales.json" with { type: "json" };
import { detectPathLanguage, readSavedLanguage, resolveInitialLanguage } from "../shared/i18n/locale.js";
import { fixedLanguage } from "./i18n/index.js";

export const cardLanguages = [
  { id: "zh", name: "中文" },
  { id: "ja", name: "日本語" },
  { id: "en", name: "English" },
];
const preference = "greed-island:v2:card-language";
export function readCardLanguage() {
  if (fixedLanguage) return fixedLanguage;
  try {
    if (typeof window !== "undefined") {
      const fromPath = detectPathLanguage(window.location.pathname);
      if (fromPath && cardLanguages.some(({ id }) => id === fromPath)) return fromPath;
    }
    const value = localStorage.getItem(preference);
    if (cardLanguages.some(({ id }) => id === value)) return value;
    const savedUi = readSavedLanguage();
    if (savedUi && cardLanguages.some(({ id }) => id === savedUi)) return savedUi;
    if (
      localStorage.getItem("gi:v2:sound:muted") !== null ||
      localStorage.getItem("gi:edition:current") !== null ||
      localStorage.getItem("gi:shop:seen-packs:v1") !== null
    ) {
      return "zh";
    }
    if (typeof window !== "undefined") {
      const detected = resolveInitialLanguage();
      if (cardLanguages.some(({ id }) => id === detected)) return detected;
    }
  } catch {}
  return "zh";
}
export function writeCardLanguage(language) {
  if (fixedLanguage) return;
  if (!cardLanguages.some(({ id }) => id === language)) return;
  try { localStorage.setItem(preference, language); } catch {}
}
export function localizeCard(card, preferredLanguage) {
  const language = fixedLanguage ?? preferredLanguage;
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
