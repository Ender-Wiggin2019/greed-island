import React from "react";
import { PORTRAIT_IDS } from "../island-pass.js";
import { useI18n } from "../i18n/react.jsx";
import { playClick } from "../utils/sound.js";
import { portraits } from "./island-portraits.js";

export default function ArrivalRegistrationForm({ portrait, onPortrait, onSubmit, sending, submitDisabled, toy, children }) {
  const { t } = useI18n();
  return (
    <form className="gi-arrival-form" onSubmit={onSubmit}>
      <div className="gi-arrival-panel is-scan">
        <img src="/art/intro/scan.webp" alt={t("接待员点亮感应屏")} />
        <i />
      </div>
      <fieldset disabled={sending} className={toy ? "gi-arrival-toy-fields" : undefined}>
        <legend>{t("选一张证件照")}</legend>
        <div className="gi-arrival-portraits">
          {PORTRAIT_IDS.map((id) => (
            <label key={id}>
              <input type="radio" name="portrait" value={id} aria-label={t(portraits[id].label)}
                checked={id === portrait} onChange={() => { playClick(); onPortrait(id); }} />
              <img src={portraits[id].src} alt="" draggable="false" />
              <i />
            </label>
          ))}
        </div>
        <label id="arrival-name-label" htmlFor="arrival-player">{t("你在岛上叫什么？")}</label>
        {children}
      </fieldset>
      <button type="submit" className="gi-btn gi-arrival-action" disabled={sending || submitDisabled}>
        {sending ? t("正在签发…") : t("确认登记")}
      </button>
    </form>
  );
}
