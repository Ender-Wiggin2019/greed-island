import React, { useCallback, useEffect, useState } from "react";
import { pickLang, useSharedLang } from "../i18n/ui.js";

const COPY = {
  zh: {
    title: "跳过剩余的开包动画？",
    skip: "跳过并收下",
    keep: "继续开包",
    body: "这包卡牌已保存。继续开包可以接着看，不会再次扣费。",
  },
  ja: {
    title: "残りの開封演出をスキップしますか？",
    skip: "スキップして受け取る",
    keep: "開封を続ける",
    body: "このパックのカードは保存済みです。このまま続けて見ても再度コインは消費されません。",
  },
  en: {
    title: "Skip remaining pack reveal?",
    skip: "Skip & Collect",
    keep: "Keep Opening",
    body: "This pack is already saved. Continuing the reveal will not charge you again.",
  },
};

// X and Escape share the same semantics. Unsealed rewards (including free
// starter packs) keep their recovery record until the player explicitly skips.
export function useOpeningExit({ preview, done, settling, onClose, Dialog, classic = false, lang: explicitLang }) {
  const lang = useSharedLang(explicitLang);
  const c = pickLang(lang, COPY);
  const [confirming, setConfirming] = useState(false);
  const requestClose = useCallback(() => {
    if (settling) return;
    if (preview || done) onClose();
    else setConfirming(true);
  }, [settling, preview, done, onClose]);

  useEffect(() => {
    const onKey = (event) => {
      if (event.key === "Escape" && !event.repeat && !document.querySelector("dialog[open]")) {
        event.preventDefault();
        requestClose();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [requestClose]);

  const resume = () => setConfirming(false);
  const exitDialog = confirming && (
    <Dialog title={c.title} onClose={resume} footer={<>
      <button type="button" className={classic ? "secondary" : "gi-btn gi-btn--paper"} onClick={onClose}>
        {c.skip}
      </button>
      <button type="button" className={classic ? "gold-btn" : "gi-btn"} onClick={resume}>
        {c.keep}
      </button>
    </>}>
      {c.body}
    </Dialog>
  );
  return { requestClose, exitDialog };
}
