import React from "react";
import { useI18n } from "../../i18n/react.jsx";

export function SoulEscapeButton({ player, onAttempt, pending, className }) {
  const { t } = useI18n();
  if (!onAttempt || !(player?.soulEscapePct > 0)) return null;
  return (
    <button className={className} disabled={pending || player.soulAttempted}
      onClick={(event) => onAttempt(event.currentTarget)}>
      {player.soulAttempted ? t("游魂枕未能脱身") : t("游魂枕脱身（{pct}%）", { pct: player.soulEscapePct })}
    </button>
  );
}
