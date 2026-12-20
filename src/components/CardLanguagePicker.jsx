import React, { createContext, useContext } from "react";
import { cardLanguages } from "../card-language";
import { useI18n } from "../i18n/react.jsx";
import { fixedLanguage } from "../i18n/index.js";

export const CardLanguageContext = createContext({ language: "zh", selectLanguage: () => {} });

export default function CardLanguagePicker() {
  const { t } = useI18n();
  const { language, selectLanguage } = useContext(CardLanguageContext);
  if (fixedLanguage) return null;
  return (
    <label className="card-language-picker">
      <span>{t("卡牌语言")}</span>
      <select value={language} onChange={(event) => selectLanguage(event.target.value)}>
        {cardLanguages.map(({ id, name }) => <option key={id} value={id} lang={id}>{name}</option>)}
      </select>
    </label>
  );
}
