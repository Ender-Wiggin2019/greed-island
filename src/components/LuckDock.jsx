import React, { useEffect, useMemo, useRef, useState } from "react";
import { ChevronRight } from "lucide-react";
import {
  DiceChargePips,
  formatDiceTime,
} from "./RiskDiceStage";
import {
  BrassPadlockGlyph,
  GreedRingGlyph,
  HourglassGlyph,
  IcosahedronGlyph,
  PassbookGlyph,
} from "./IslandGlyphs";
import { thumbURL } from "../game";
import {
  LUCK_PASSBOOK_CARD_ID,
  MAX_LUCK,
  RISK_DICE_CARD_ID,
  SPECIAL_CARD_EFFECTS,
  clampLuck,
  computeDiceState,
  computeLuckSummary,
  computeLuckyFloor,
} from "../game-rules";
import { playClick, playRelicBounce } from "../utils/sound";
import { useI18n } from "../i18n/react.jsx";
import "../styles/luck-eggs.css";

/* ============================================================================
 * MASADORA LUCK PASSBOOK DOCK (№ 013 幸运存折 × 幸运遗物回涌 × № 025 风险骰子)
 * - v4: 奇运 always accrues in the background; it is only VISIBLE while
 *   № 013 幸运存折 sits in Book! (`luckVisible`, from session.adventure).
 *   Hidden → one compact locked chip, never the meter or the number.
 * - Visible → the gauge with the reset floor (底运) marked on it.
 * - Uses evocative canon-inspired descriptions (never leaks raw odds formulas).
 * - Animates owned Lucky Relic thumbnails hopping one by one whenever the
 *   passbook empties on a jackpot and bounces back up to the relic floor!
 * ============================================================================ */
export default function LuckDock({
  luck = 0,
  luckVisible,
  dice = null,
  ownedCardIds,
  book = null,
  recentFloorEvent = null,
  onFloorEventConsumed = null,
  onVisitCard = null,
  onOpenDice = null,
}) {
  const { t, tx, cardNameById } = useI18n();
  const passbookInBook = book ? Boolean(book.luckVisible ?? book.hasPassbook) : Boolean(ownedCardIds?.has(LUCK_PASSBOOK_CARD_ID));
  // The prop (session.adventure.luckVisible) wins; older sessions fall back to the Book! flags.
  const hasPassbook = typeof luckVisible === "boolean" ? luckVisible : passbookInBook;
  const ownsPassbook = Boolean(ownedCardIds?.has?.(LUCK_PASSBOOK_CARD_ID));
  const ownsDice = book ? Boolean(book.hasDice) : Boolean(ownedCardIds?.has(RISK_DICE_CARD_ID));
  const floor = useMemo(
    () =>
      book
        ? {
            total: Number(book.luckFloor || 0),
            contributors: Array.isArray(book.floorContributors) ? book.floorContributors : [],
          }
        : computeLuckyFloor(ownedCardIds),
    [book, ownedCardIds],
  );

  const [animLuck, setAnimLuck] = useState(null);
  const [bouncingId, setBouncingId] = useState(null);
  const [bouncedMap, setBouncedMap] = useState({});
  const [surging, setSurging] = useState(false);
  const playedEventIdRef = useRef(null);

  useEffect(() => {
    if (!hasPassbook || !recentFloorEvent?.id) return undefined;
    if (playedEventIdRef.current === recentFloorEvent.id) return undefined;
    const contributors = Array.isArray(recentFloorEvent.contributors)
      ? recentFloorEvent.contributors
      : [];
    if (contributors.length === 0) return undefined;

    playedEventIdRef.current = recentFloorEvent.id;
    const reduced = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    if (reduced) {
      onFloorEventConsumed?.(recentFloorEvent.id);
      return undefined;
    }

    const timers = [];
    setSurging(true);
    setAnimLuck(0);
    setBouncedMap({});
    setBouncingId(null);

    let running = 0;
    contributors.forEach((relic, idx) => {
      const startAt = 280 + idx * 420;
      timers.push(
        setTimeout(() => {
          running = clampLuck(running + relic.bonus);
          setBouncingId(relic.id);
          setBouncedMap((prev) => ({ ...prev, [relic.id]: relic.bonus }));
          setAnimLuck(running);
          playRelicBounce(idx);
        }, startAt),
      );
      timers.push(
        setTimeout(() => {
          setBouncingId((cur) => (cur === relic.id ? null : cur));
        }, startAt + 340),
      );
    });

    const settleAt = 280 + contributors.length * 420 + 700;
    timers.push(
      setTimeout(() => {
        setSurging(false);
        setAnimLuck(null);
        setBouncingId(null);
        setBouncedMap({});
        onFloorEventConsumed?.(recentFloorEvent.id);
      }, settleAt),
    );

    return () => {
      timers.forEach(clearTimeout);
    };
  }, [hasPassbook, onFloorEventConsumed, recentFloorEvent]);

  // 奇运 is hidden: one compact locked chip (luck keeps accruing invisibly).
  const lockedChip = (
    <button
      type="button"
      className={"fortune-lock" + (ownsPassbook ? " is-owned" : "")}
      disabled={!ownsPassbook || !onVisitCard}
      onClick={() => {
        playClick();
        onVisitCard?.(LUCK_PASSBOOK_CARD_ID);
      }}
      aria-label={ownsPassbook ? t("把 013 幸运存折放进 Book! 才能看见奇运 · 查看 013") : t("把 013 幸运存折放进 Book! 才能看见奇运")}
    >
      <span className="fortune-lock-icon" aria-hidden="true">
        <PassbookGlyph size={14} />
        <BrassPadlockGlyph size={11} className="fortune-lock-pad" />
      </span>
      <span className="fortune-lock-text">{t("把 013 幸运存折放进 Book! 才能看见奇运")}</span>
    </button>
  );

  if (!hasPassbook && !ownsDice) {
    return (
      <section className="fortune-dock is-locked" aria-label={t("奇运积蓄（未显示）")}>
        {lockedChip}
      </section>
    );
  }

  const displayLuck = animLuck !== null ? animLuck : clampLuck(luck);
  const summary = computeLuckSummary(displayLuck);
  const safeDice = dice || computeDiceState({ diceAccrualAt: null, ownsDice });
  const pct = Math.max(0, Math.min(100, Math.round((displayLuck / MAX_LUCK) * 100)));
  const floorPct = Math.max(0, Math.min(100, Math.round(Number(floor.total) || 0)));

  return (
    <section
      className={
        "fortune-dock" +
        (summary.isMaxLuck ? " is-max" : "") +
        (surging ? " is-surging" : "") +
        (!ownsDice ? " is-solo" : "")
      }
      aria-label={ownsDice ? t("幸运存折与多利亚斯风险骰子") : t("幸运存折")}
    >
      {/* Left: Card 013 Passbook Emblem + Brass Gauge + Lucky Relic Floor Rail */}
      <div className="fd-left">
        {hasPassbook ? (
          <>
            <button
              type="button"
              className={"fd-passbook-thumb" + (summary.isMaxLuck ? " is-max" : "")}
              title={t("查看 № 013 幸运存折卡牌档案")}
              onClick={() => {
                playClick();
                onVisitCard?.(LUCK_PASSBOOK_CARD_ID);
              }}
            >
              <img
                src={thumbURL(LUCK_PASSBOOK_CARD_ID, "normal")}
                alt={t("№ 013 幸运存折")}
                width="44"
                height="60"
              />
              <span className="fd-passbook-code">013</span>
            </button>

            <div className="fd-copy">
              <div className="fd-title-row">
                <strong className="fd-passbook-title">
                  <PassbookGlyph size={14} />
                  <span>{t("幸运存折（Book! 生效中）")}</span>
                </strong>
                <span className={"fd-ratio" + (surging ? " is-surging" : "")}>
                  {pct}%
                </span>
                {floor.total > 0 && (
                  <span
                    className="gi-seal-chip is-gold"
                    title={t("Book! 活页中已激活 {count} 项底运来源：存折清空重置后自动回涌 {total}% 初始幸运", {
                      count: floor.contributors.length,
                      total: floor.total,
                    })}
                  >
                    <span>{t("重置底运 {total}%", { total: floor.total })}</span>
                  </span>
                )}
              </div>

              <div
                className="fortune-gauge"
                role="progressbar"
                aria-valuenow={displayLuck}
                aria-valuemin={0}
                aria-valuemax={MAX_LUCK}
                aria-valuetext={floorPct > 0 ? t("{pct}% · 清空后回到 {floorPct}%", { pct, floorPct }) : `${pct}%`}
              >
                <div className="fortune-gauge-fill" style={{ width: `${pct}%` }} />
                <div className="fortune-gauge-ticks" aria-hidden="true" />
                {floorPct > 0 && (
                  <i
                    className="fortune-gauge-floor"
                    style={{ left: `${floorPct}%` }}
                    title={t("重置底运 {floorPct}%：清空后从这里起步", { floorPct })}
                    aria-hidden="true"
                  />
                )}
              </div>

              <div className="fd-meta-row">
                {surging ? (
                  <span className="fd-surge-note" role="status">
                    <GreedRingGlyph size={13} />
                    <b>{t("幸运遗物共鸣")}</b> {t("· 存折清空后初始幸运自动回涌中…")}
                  </span>
                ) : summary.isMaxLuck ? (
                  <span className="fd-max-callout">
                    <GreedRingGlyph size={13} />
                    <b>{tx(summary.tier.flavor)}</b>
                  </span>
                ) : (
                  <span className="fd-lore-note">{tx(summary.tier.flavor)}</span>
                )}
              </div>

              {floor.contributors.length > 0 && (
                <div className="fd-relic-rail" aria-label={t("Book! 已激活底运来源")}>
                  <span className="fd-relic-label">{t("Book! 底运来源")}</span>
                  <div className="fd-relic-cards">
                    {floor.contributors.map((relic) => {
                      const isBouncing = bouncingId === relic.id;
                      const bouncedBonus = bouncedMap[relic.id];
                      const eff = SPECIAL_CARD_EFFECTS[relic.id];
                      const rName = cardNameById(relic.id, relic.name);
                      const rShort = `${relic.id} ${rName}`;
                      const rSummary = eff?.summary ? tx(eff.summary) : t("存折清空重置后自动回涌初始幸运");
                      return (
                        <button
                          key={relic.id}
                          type="button"
                          className={
                            `fd-relic-card tone-${relic.tone}` +
                            (isBouncing ? " is-bouncing" : "") +
                            (bouncedBonus ? " has-bounced" : "")
                          }
                          title={t("{short}（Book! 出战生效）：{summary}", { short: rShort, summary: rSummary })}
                          onClick={() => {
                            playClick();
                            onVisitCard?.(relic.id);
                          }}
                        >
                          <span className="fd-relic-thumb">
                            <img
                              src={thumbURL(relic.id, "normal")}
                              alt={rName}
                              width="26"
                              height="36"
                            />
                          </span>
                          <span className="fd-relic-meta">
                            <b>{rName}</b>
                            <em>+{relic.bonus}%</em>
                          </span>
                          {bouncedBonus && (
                            <span className="fd-relic-pop" aria-hidden="true">
                              +{bouncedBonus}%
                            </span>
                          )}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          </>
        ) : (
          <div className="fd-copy">{lockedChip}</div>
        )}
      </div>

      {/* Right: Engraved Dorias Risky Dice Portal — appears ONLY after pulling No. 025 Risky Dice! */}
      {ownsDice && (
        <div className="fd-actions">
          <button
            type="button"
            className={"fd-dice-portal" + (safeDice.charges > 0 ? " is-ready" : " is-cooldown")}
            onClick={() => {
              playClick();
              onOpenDice?.();
            }}
          >
            <div className="fd-dice-card-thumb">
              <img
                src={thumbURL(RISK_DICE_CARD_ID, "normal")}
                alt={t("№ 025 风险骰子")}
                width="42"
                height="56"
              />
              <span className="fd-dice-code">025</span>
            </div>

            <div className="fd-dice-info">
              <div className="fd-dice-title">
                <IcosahedronGlyph size={15} />
                <strong>{t("风险骰子")}</strong>
                <ChevronRight size={14} className="fd-dice-arrow" />
              </div>
              <div className="fd-dice-cd-row">
                <DiceChargePips dice={safeDice} compact />
                <span className="fd-dice-cd-label">
                  {safeDice.charges > 0 ? (
                    safeDice.isFull ? (
                      t("可掷 {charges}/{max}", { charges: safeDice.charges, max: safeDice.maxCharges })
                    ) : (
                      <>
                        {safeDice.charges}/{safeDice.maxCharges} · <time>{formatDiceTime(safeDice.nextInMs)}</time>
                      </>
                    )
                  ) : (
                    <>
                      <HourglassGlyph size={11} />
                      <time>{formatDiceTime(safeDice.nextInMs)}</time>
                    </>
                  )}
                </span>
              </div>
            </div>
          </button>
        </div>
      )}
    </section>
  );
}
