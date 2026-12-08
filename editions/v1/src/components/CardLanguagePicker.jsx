import React, { createContext, useContext } from "react";
import { cardLanguages } from "../card-language";

export const CardLanguageContext = createContext({ language: "zh", selectLanguage: () => {} });

export default function CardLanguagePicker() {
  const { language, selectLanguage } = useContext(CardLanguageContext);
  return (
    <label className="card-language-picker">
      <span>卡牌语言</span>
      <select value={language} onChange={(event) => selectLanguage(event.target.value)}>
        {cardLanguages.map(({ id, name }) => <option key={id} value={id} lang={id}>{name}</option>)}
      </select>
    </label>
  );
}
