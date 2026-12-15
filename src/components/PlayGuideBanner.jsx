import React, { useState } from "react";
import { Check, ChevronRight } from "lucide-react";
import { useI18n } from "../i18n/react.jsx";
import { Coin } from "./Pack";
import { BookDeckGlyph } from "./IslandGlyphs";
import { PLAY_GUIDE_STEPS } from "../book-engine";
import { playClick } from "../utils/sound";

/* ============================================================================
 * IN-PLAY GUIDED ONBOARDING STRIP (玩中引导 · 4 步轻巧渐进教程)
 * Never blocks the player with modal walls; surfaces the single next natural
 * action and hands out crisp strategy-sized coin rewards (+15 / +15 / +20),
 * each one bursting out of the button into the purse via coin-fx.
 * ============================================================================ */

export default function PlayGuideBanner({
  session,
  ownedCardIds,
  onOpenStarter,
  onQuickEquipStarter,
  onScrollToCounter,
  onInspectFirstCard,
  onClaimGuideStep,
}) {
  const { t, tx } = useI18n();
  const [busyStep, setBusyStep] = useState(null);
  const [dismissed, setDismissed] = useState(false);

  const book = session?.book;
  if (!session?.authenticated || !book || dismissed) return null;

  const claimedSet = new Set(book.guideClaimedSteps || []);
  const starterDone = Boolean(session.starterClaimed);
  const equipDone = (book.deck?.length || 0) >= 1;
  const openDone = Number(session.paidPacksCount || 0) >= 1;
  const affixReady = (ownedCardIds?.size || 0) >= 1 && openDone;

  // Hide once all 3 rewardable steps are claimed (or for veteran migrated accounts who already know the shop)
  const allClaimed = ["equip", "open", "affix"].every((id) => claimedSet.has(id));
  if (allClaimed) return null;

  const stepStates = PLAY_GUIDE_STEPS.map((step) => {
    let completed = false;
    if (step.id === "starter") completed = starterDone;
    else if (step.id === "equip") completed = equipDone;
    else if (step.id === "open") completed = openDone;
    else if (step.id === "affix") completed = claimedSet.has("affix");
    const claimed = step.id === "starter" ? starterDone : claimedSet.has(step.id);
    const claimable = step.id !== "starter" && !claimed && (
      (step.id === "equip" && equipDone) ||
      (step.id === "open" && openDone) ||
      (step.id === "affix" && affixReady)
    );
    return { ...step, completed, claimed, claimable };
  });

  const current = stepStates.find((s) => !s.claimed) || stepStates[stepStates.length - 1];
  const doneCount = stepStates.filter((s) => s.claimed).length;

  async function handleAction(event) {
    if (busyStep) return;
    const source = event?.currentTarget ?? null;
    if (current.claimable && current.id !== "affix") {
      setBusyStep(current.id);
      try {
        await onClaimGuideStep?.(current.id, source);
      } finally {
        setBusyStep(null);
      }
      return;
    }
    playClick();
    if (current.id === "starter") {
      onOpenStarter?.();
    } else if (current.id === "equip") {
      await onQuickEquipStarter?.();
    } else if (current.id === "open") {
      onScrollToCounter?.();
    } else if (current.id === "affix") {
      onInspectFirstCard?.();
      if (affixReady && !claimedSet.has("affix")) {
        setBusyStep("affix");
        try {
          await onClaimGuideStep?.("affix", source);
        } finally {
          setBusyStep(null);
        }
      }
    }
  }

  return (
    <section className="play-guide-strip" aria-label={t("Book! 玩法引导")}>
      <div className="pgs-left">
        <span className="pgs-icon">
          <BookDeckGlyph size={17} />
        </span>
        <div className="pgs-copy">
          <div className="pgs-head">
            <span className="pgs-kicker">{t("猎人上手指引 · {done} / {total}", { done: doneCount, total: stepStates.length })}</span>
            <strong>{tx(current.title)}</strong>
            {current.rewardCoins > 0 && (
              <span className="pgs-reward">
                <Coin size="sm" /> +{current.rewardCoins}
              </span>
            )}
          </div>
          <p>{tx(current.desc)}</p>
        </div>
      </div>

      <div className="pgs-right">
        <div className="pgs-pips" aria-hidden="true">
          {stepStates.map((s) => (
            <i key={s.id} className={s.claimed ? "is-done" : s.id === current.id ? "is-cur" : ""} />
          ))}
        </div>
        <button
          type="button"
          className={current.claimable ? "gold-btn pgs-btn" : "secondary pgs-btn"}
          disabled={Boolean(busyStep)}
          onClick={handleAction}
        >
          {current.claimable && current.id !== "affix" ? (
            <>
              <Check size={14} />
              <span className="gi-coins">{t("领取")} <Coin size="xs" />+{current.rewardCoins}</span>
            </>
          ) : (
            <>
              <span>{tx(current.actionLabel)}</span>
              <ChevronRight size={14} />
            </>
          )}
        </button>
        <button
          type="button"
          className="pgs-dismiss"
          title={t("暂时收起引导")}
          onClick={() => {
            playClick();
            setDismissed(true);
          }}
        >
          {t("收起")}
        </button>
      </div>
    </section>
  );
}
