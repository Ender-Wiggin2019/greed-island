import React, { useEffect, useMemo, useRef, useState } from "react";
import { ChevronRight } from "lucide-react";
import {
  DiceChargePips,
  formatDiceTime,
} from "./RiskDiceStage";
import {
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
import "../styles/luck-eggs.css";

/* ============================================================================
 * MASADORA LUCK PASSBOOK DOCK (№ 013 幸运存折 × 幸运遗物回涌 × № 025 风险骰子)
 * - Appears naturally ONLY after the player acquires card No. 013 Luck Passbook!
 * - Uses evocative canon-inspired descriptions (never leaks raw odds formulas).
 * - Animates owned Lucky Relic thumbnails hopping one by one whenever the
 *   passbook empties on a jackpot and bounces back up to the relic floor!
 * ============================================================================ */
export default function LuckDock({
  luck = 0,
  dice = null,
  ownedCardIds,
  book = null,
  recentFloorEvent = null,
  onFloorEventConsumed = null,
  onVisitCard = null,
  onOpenDice = null,
}) {
  const hasPassbook = book ? Boolean(book.hasPassbook) : Boolean(ownedCardIds?.has(LUCK_PASSBOOK_CARD_ID));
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

  // Stay hidden unless 013 Luck Passbook or 025 Risky Dice is placed in Book!
  if (!hasPassbook && !ownsDice) {
    return null;
  }

  const displayLuck = animLuck !== null ? animLuck : clampLuck(luck);
  const summary = computeLuckSummary(displayLuck);
  const safeDice = dice || computeDiceState({ diceAccrualAt: null, ownsDice });
  const pct = Math.max(0, Math.min(100, Math.round((displayLuck / MAX_LUCK) * 100)));

  return (
    <section
      className={
        "fortune-dock" +
        (summary.isMaxLuck ? " is-max" : "") +
        (surging ? " is-surging" : "") +
        (!ownsDice ? " is-solo" : "")
      }
      aria-label={ownsDice ? "幸运存折与多利亚斯风险骰子" : "幸运存折"}
    >
      {/* Left: Card 013 Passbook Emblem + Brass Gauge + Lucky Relic Floor Rail */}
      <div className="fd-left">
        {hasPassbook ? (
          <>
            <button
              type="button"
              className={"fd-passbook-thumb" + (summary.isMaxLuck ? " is-max" : "")}
              title="查看 № 013 幸运存折卡牌档案"
              onClick={() => {
                playClick();
                onVisitCard?.(LUCK_PASSBOOK_CARD_ID);
              }}
            >
              <img
                src={thumbURL(LUCK_PASSBOOK_CARD_ID, "normal")}
                alt="№ 013 幸运存折"
                width="44"
                height="60"
              />
              <span className="fd-passbook-code">013</span>
            </button>

            <div className="fd-copy">
              <div className="fd-title-row">
                <strong className="fd-passbook-title">
                  <PassbookGlyph size={14} />
                  <span>幸运存折（Book! 生效中）</span>
                </strong>
                <span className={"fd-ratio" + (surging ? " is-surging" : "")}>
                  {pct}%
                </span>
                {floor.total > 0 && (
                  <span
                    className="gi-seal-chip is-gold"
                    title={`Book! 活页中已激活 ${floor.contributors.length} 项底运来源：存折清空重置后自动回涌 ${floor.total}% 初始幸运`}
                  >
                    <span>重置底运 {floor.total}%</span>
                  </span>
                )}
              </div>

              <div
                className="fortune-gauge"
                role="progressbar"
                aria-valuenow={displayLuck}
                aria-valuemin={0}
                aria-valuemax={MAX_LUCK}
              >
                <div className="fortune-gauge-fill" style={{ width: `${pct}%` }} />
                <div className="fortune-gauge-ticks" aria-hidden="true" />
              </div>

              <div className="fd-meta-row">
                {surging ? (
                  <span className="fd-surge-note" role="status">
                    <GreedRingGlyph size={13} />
                    <b>幸运遗物共鸣</b> · 存折清空后初始幸运自动回涌中…
                  </span>
                ) : summary.isMaxLuck ? (
                  <span className="fd-max-callout">
                    <GreedRingGlyph size={13} />
                    <b>{summary.tier.flavor}</b>
                  </span>
                ) : (
                  <span className="fd-lore-note">{summary.tier.flavor}</span>
                )}
              </div>

              {floor.contributors.length > 0 && (
                <div className="fd-relic-rail" aria-label="Book! 已激活底运来源">
                  <span className="fd-relic-label">Book! 底运来源</span>
                  <div className="fd-relic-cards">
                    {floor.contributors.map((relic) => {
                      const isBouncing = bouncingId === relic.id;
                      const bouncedBonus = bouncedMap[relic.id];
                      const eff = SPECIAL_CARD_EFFECTS[relic.id];
                      return (
                        <button
                          key={relic.id}
                          type="button"
                          className={
                            `fd-relic-card tone-${relic.tone}` +
                            (isBouncing ? " is-bouncing" : "") +
                            (bouncedBonus ? " has-bounced" : "")
                          }
                          title={`${relic.short}（Book! 出战生效）：${eff?.summary || "存折清空重置后自动回涌初始幸运"}`}
                          onClick={() => {
                            playClick();
                            onVisitCard?.(relic.id);
                          }}
                        >
                          <span className="fd-relic-thumb">
                            <img
                              src={thumbURL(relic.id, "normal")}
                              alt={relic.name}
                              width="26"
                              height="36"
                            />
                          </span>
                          <span className="fd-relic-meta">
                            <b>{relic.name}</b>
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
          <div className="fd-copy">
            <div className="fd-title-row">
              <strong className="fd-passbook-title">
                <PassbookGlyph size={14} />
                <span>多利亚斯风险赌台已就绪</span>
              </strong>
            </div>
            <p className="fd-lore-note">
              025 风险骰子已在 Book! 出战。如需将大吉好运积存到幸运存折中，请同时放入「№ 013 幸运存折」。
            </p>
          </div>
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
                alt="№ 025 风险骰子"
                width="42"
                height="56"
              />
              <span className="fd-dice-code">025</span>
            </div>

            <div className="fd-dice-info">
              <div className="fd-dice-title">
                <IcosahedronGlyph size={15} />
                <strong>风险骰子</strong>
                <ChevronRight size={14} className="fd-dice-arrow" />
              </div>
              <div className="fd-dice-cd-row">
                <DiceChargePips dice={safeDice} compact />
                <span className="fd-dice-cd-label">
                  {safeDice.charges > 0 ? (
                    safeDice.isFull ? (
                      `可掷 ${safeDice.charges}/${safeDice.maxCharges}`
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
