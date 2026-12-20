import React from "react";
import { useCapabilities } from "@gi/runtime-contract/react";
import { useI18n } from "../i18n/react.jsx";

// Restricted channels only accept card numbers from the local catalog.
// Do not reveal the names of cards the player has not discovered.
export default function CardSearchField({ entries, placeholder, ...props }) {
  const { allowFreeText } = useCapabilities();
  const { t, cardNameById } = useI18n();
  if ((typeof __GI_TOY_BUILD__ === "undefined" || !__GI_TOY_BUILD__) && allowFreeText) {
    return <input type="search" placeholder={placeholder} {...props} />;
  }
  return (
    <select className="gi-card-select" aria-label={t("搜索卡牌")} {...props}>
      <option value="">{t("全部卡牌")}</option>
      {entries.map(({ card, discovered }) => (
        <option key={card.id} value={card.number || card.id}>
          {card.number || card.id}{discovered ? " · " + cardNameById(card.id, card.name) : ""}
        </option>
      ))}
    </select>
  );
}
