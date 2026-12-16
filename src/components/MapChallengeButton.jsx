import React, { useEffect, useState } from "react";
import { mapRetryOffer } from "../domain/island-map.ts";
import { useI18n } from "../i18n/react.jsx";
import { playClick } from "../utils/sound";
import { Coins } from "./Coin";

// The map and all three end screens quote the same finished match. A stale
// confirmation must never authorize a charge for the next match.
export default function MapChallengeButton({ siteId, match, now, coins, busy, onStart, className = "", children }) {
  const { t } = useI18n();
  const [confirmation, setConfirmation] = useState(null);
  const [localNow, setLocalNow] = useState(Date.now);
  const clock = now ?? localNow;
  const offer = mapRetryOffer(siteId, match, clock);
  const freeAt = offer?.freeAt;
  // Standalone demos don't receive the server-synchronized Game clock.
  useEffect(() => {
    if (now != null || !freeAt) return;
    const timer = setInterval(() => setLocalNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [now, freeAt]);

  if (!offer) {
    return (
      <button type="button" className={`gi-btn ${className}`} disabled={busy} onClick={() => onStart()}>
        {children ?? t("免费再战")}
      </button>
    );
  }

  const seconds = Math.ceil((offer.freeAt - clock) / 1000);
  const time = [Math.floor(seconds / 60), seconds % 60].map(n => String(n).padStart(2, "0")).join(":");
  const insufficient = coins != null && coins < offer.cost;
  const confirming = confirmation === offer.retryFinishedAt && !insufficient;
  const choose = () => {
    if (!confirming) {
      playClick();
      setConfirmation(offer.retryFinishedAt);
      return;
    }
    setConfirmation(null);
    onStart({ retryFinishedAt: offer.retryFinishedAt, expectedCost: offer.cost });
  };
  return (
    <div className="imap-retry">
      <div className="imap-retry-clock">
        <span>{t("免费再战")}</span>
        <b role="timer" aria-live="off">{time}</b>
      </div>
      <div className="imap-retry-actions">
        {confirming && (
          <button type="button" className="gi-btn gi-btn--night gi-btn--sm" disabled={busy}
            onClick={() => { playClick(); setConfirmation(null); }}>{t("取消")}</button>
        )}
        <button type="button" className="gi-btn gi-btn--sm imap-bribe" disabled={busy || insufficient} onClick={choose}>
          {t(insufficient ? "金币不足" : confirming ? "确认加赛" : offer.label)}
          <Coins value={offer.cost} size="sm" />
        </button>
      </div>
    </div>
  );
}
