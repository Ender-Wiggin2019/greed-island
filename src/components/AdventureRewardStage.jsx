import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { getMapArenaStageSpec, getMapSiteSpec } from "../domain/island-map.ts";
import { getDesignatedTrialSpec, STAGE_META } from "../domain/designated-trials.ts";
import { useI18n } from "../i18n/react.jsx";
import { RPS_CHAMPION_HOLD_MS } from "../utils/adventure-rewards";
import { prefersReducedMotion } from "../utils/coin-fx";
import { openingRateOf, useOpeningSpeed } from "../utils/opening-speed";
import { acquireScrollLock } from "../utils/scroll-lock";
import { playExtractFanfare } from "../utils/sound";
import { Coins } from "./Coin";
import { TrophyCupGlyph } from "./IslandGlyphs";
import CardRevealStage from "./DuelLootRevealStage";
import "../i18n/dict-event-rewards.js";
import "../styles/adventure-reward.css";

// This stage only presents a committed receipt. Leaving it returns to the
// original outcome (including an unfinished story), never to an action handler.
export default function AdventureRewardStage({ receipt, byId, inspecting, onInspect, onClose }) {
  const { t, tx } = useI18n();
  const [reduced] = useState(prefersReducedMotion);
  const [phase, setPhase] = useState(() =>
    receipt.waitForClash && !reduced ? "clash" : receipt.victory ? "victory" : "cards",
  );
  const dialog = useRef(null);
  const rate = openingRateOf(useOpeningSpeed());
  const hasCards = receipt.cards.length > 0;
  const advance = useCallback(() => {
    if (hasCards) setPhase("cards");
    else onClose();
  }, [hasCards, onClose]);

  useEffect(() => {
    if (phase === "clash") {
      const timer = setTimeout(() => setPhase("victory"), RPS_CHAMPION_HOLD_MS);
      return () => clearTimeout(timer);
    }
    if (phase !== "victory") return;
    playExtractFanfare(1);
    const timer = setTimeout(advance, reduced ? 800 : Math.max(600, 1560 / rate));
    return () => clearTimeout(timer);
  }, [phase, advance, rate, reduced]);

  const visible = phase !== "clash" && !inspecting;
  useLayoutEffect(() => {
    if (!visible) return;
    const el = dialog.current;
    const release = acquireScrollLock();
    el.showModal();
    return () => {
      el.close();
      release();
    };
  }, [visible]);

  if (phase === "clash") return null;
  const site = receipt.siteId && getMapSiteSpec(receipt.siteId);
  const trial = receipt.trialId && getDesignatedTrialSpec(receipt.trialId);
  const stage = trial ? STAGE_META[receipt.stage] : site && getMapArenaStageSpec(site.id, receipt.stage);
  const location = [trial?.landmarkName || site?.badgeLabel, stage?.label].filter(Boolean).map((s) => tx(s)).join(" · ");
  const title = receipt.kind === "trial" ? t("秘境通关") : t("挑战成功");
  const label = receipt.victory ? t("通关奖励") : receipt.kind === "event" ? t("旅途收获") : t("获得卡牌");

  // A native dialog can sit above the workbench sheet and the trial, and
  // yield to the card inspector without resetting the flipped cards.
  return createPortal(
    <dialog
      ref={dialog}
      className="gi-reward-stage"
      aria-label={phase === "victory" ? title : label}
      onCancel={(event) => {
        event.preventDefault();
        if (phase === "victory") advance();
        else onClose();
      }}
      onKeyDown={(event) => event.stopPropagation()}
    >
      {phase === "victory" ? (
        <button type="button" className="gi-victory" onClick={advance}>
          <span className="gi-victory-seal"><TrophyCupGlyph size={60} /></span>
          <span className="gi-victory-site">{location}</span>
          <strong className="gi-title" role="status">{title}</strong>
          {receipt.coins > 0 && <Coins value={receipt.coins} sign="+" size="md" />}
          <span className="gi-victory-hint">{hasCards ? t("轻触揭晓奖励") : t("轻触继续")}</span>
        </button>
      ) : (
        <CardRevealStage
          cards={receipt.cards}
          presentation={{ label, location, text: receipt.text, rate }}
          byId={byId}
          inspecting={inspecting}
          onInspect={onInspect}
          onClose={onClose}
        />
      )}
    </dialog>,
    document.body,
  );
}
