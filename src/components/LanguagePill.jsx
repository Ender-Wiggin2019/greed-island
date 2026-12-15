import React from "react";
import { LANG_META } from "../i18n/index.js";
import { useI18n } from "../i18n/react.jsx";
import { playClick } from "../utils/sound";

/**
 * Die-cut Island Pop language switcher pill (中文 / 日本語 / EN).
 * Used in SoundTitle, FirstArrival CG, and IslandSettings.
 */
export default function LanguagePill({ className = "", compact = false, onSelect = null }) {
  const { lang, setLang, t } = useI18n();

  function pick(id) {
    if (id === lang) return;
    playClick();
    setLang(id);
    onSelect?.(id);
  }

  return (
    <div
      className={`gi-lang-pill${compact ? " is-compact" : ""}${className ? ` ${className}` : ""}`}
      role="group"
      aria-label={t("选择语言")}
    >
      {LANG_META.map((item) => {
        const active = item.id === lang;
        return (
          <button
            key={item.id}
            type="button"
            lang={item.id}
            className={`gi-lang-pill-btn${active ? " is-active" : ""}`}
            aria-pressed={active}
            onClick={() => pick(item.id)}
          >
            {compact ? item.shortLabel : item.label}
          </button>
        );
      })}
    </div>
  );
}
