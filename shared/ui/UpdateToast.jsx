import React from "react";
import { RenewSparkGlyph } from "./info-glyphs.jsx";
import { pickLang, useSharedLang } from "../i18n/ui.js";
import "./help.css";

const COPY = {
  zh: { ready: "新版本已就绪", reload: "刷新", later: "稍后" },
  ja: { ready: "新しいバージョンが利用可能です", reload: "更新", later: "あとで" },
  en: { ready: "New version ready", reload: "Refresh", later: "Later" },
};

/**
 * A newer deploy took over in the background. Never reloads by itself: the
 * player decides when (and the game hides this during pack openings).
 */
export default function UpdateToast({ onReload, onDismiss, lang: explicitLang }) {
  const lang = useSharedLang(explicitLang);
  const c = pickLang(lang, COPY);
  return (
    <div className="gi-update-toast" role="status">
      <RenewSparkGlyph size={17} />
      <span>{c.ready}</span>
      <button type="button" className="gold-btn" onClick={onReload}>
        {c.reload}
      </button>
      <button type="button" className="secondary" onClick={onDismiss}>
        {c.later}
      </button>
    </div>
  );
}
