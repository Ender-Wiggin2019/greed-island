import React from "react";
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
  RISK_DICE_CARD_ID,
  computeDiceState,
  computeLuckSummary,
} from "../game-rules";
import { playClick } from "../utils/sound";
import "../styles/luck-eggs.css";

/* ============================================================================
 * MASADORA FORTUNE LEDGER DOCK (奇运积蓄 · 013 幸运存折 × 025 风险骰子入口)
 * Crafted to harmonize seamlessly with ToraemonPocketBar & PackCounter wood/brass
 * ============================================================================ */
export default function LuckDock({
  luck = 0,
  dice = null,
  ownedCardIds,
  onOpenDice,
}) {
  const summary = computeLuckSummary(luck);
  const hasPassbook = ownedCardIds?.has(LUCK_PASSBOOK_CARD_ID);
  const ownsDice = ownedCardIds?.has(RISK_DICE_CARD_ID);
  const safeDice = dice || computeDiceState({ diceAccrualAt: null, ownsDice });
  const pct = Math.max(0, Math.min(100, Math.round((summary.luck / summary.maxLuck) * 100)));

  return (
    <section
      className={"fortune-dock" + (summary.isMaxLuck ? " is-max" : "")}
      aria-label="奇运积蓄与多利亚斯风险骰子"
    >
      {/* Left: Engraved Fortune Medallion + Segmented Brass Gauge */}
      <div className="fd-left">
        <div className={"fd-medallion" + (summary.isMaxLuck ? " is-max" : "")} aria-hidden="true">
          <GreedRingGlyph size={24} />
          <span className="fd-medallion-num">{summary.luck}</span>
        </div>

        <div className="fd-copy">
          <div className="fd-title-row">
            <strong>奇运积蓄</strong>
            <span className={"fd-tier-seal is-" + summary.tier.id}>
              {summary.tier.title}
            </span>
            <span className="fd-ratio">
              {summary.luck} <small>/ {summary.maxLuck}</small>
            </span>

            {hasPassbook && (
              <span
                className="gi-seal-chip is-gold"
                title="已收藏 № 013 幸运存折，开包积蓄奇运提升 +35%"
              >
                <PassbookGlyph size={12} />
                <span>013 幸运存折 +35%</span>
              </span>
            )}
          </div>

          <div className="fortune-gauge" role="progressbar" aria-valuenow={summary.luck} aria-valuemin={0} aria-valuemax={summary.maxLuck}>
            <div className="fortune-gauge-fill" style={{ width: `${pct}%` }} />
            <div className="fortune-gauge-ticks" aria-hidden="true" />
          </div>

          <div className="fd-meta-row">
            {summary.isMaxLuck ? (
              <span className="fd-max-callout">
                <GreedRingGlyph size={13} />
                <b>大吉天命已满</b> · 下次拆开任意卡包必现 A 级以上或全幅异画
              </span>
            ) : (
              <>
                <span className="fd-odd-tag">
                  SS / S 掉率 <b>×{summary.ssMultiplier}</b>
                </span>
                <span className="fd-sep" aria-hidden="true">·</span>
                <span className="fd-odd-tag">
                  全幅异画 <b>{Math.round(summary.altChance * 100)}%</b>
                </span>
                <span className="fd-sep" aria-hidden="true">·</span>
                <span className="fd-lore-note">
                  普通卡与重复卡自动积蓄奇运，满 100 必现大吉
                </span>
              </>
            )}
          </div>
        </div>
      </div>

      {/* Right: Engraved Dorias Risky Dice Portal with Live Cooldown / Charges */}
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
              src={thumbURL(RISK_DICE_CARD_ID, ownsDice ? "alt" : "normal")}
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
    </section>
  );
}
