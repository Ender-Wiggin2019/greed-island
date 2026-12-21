import React, { useEffect, useRef } from "react";
import { ArrowRight, Crown, Shield, Sparkles, X } from "lucide-react";
import { LIMEIRO_QUIZ_ROUNDS, RULER_QUIZ_SLOT_TARGET } from "../domain/island-map.ts";
import { displayURL } from "../game";
import { useI18n } from "../i18n/react.jsx";
import { acquireScrollLock } from "../utils/scroll-lock";
import { playAffixLine, playClick } from "../utils/sound";
import { MilestoneGlyph } from "./IslandGlyphs";
import "../styles/island-map.css";

/**
 * 99/100 Designated Pocket Auto-Triggered Ceremonial Summons Modal.
 * Fires immediately when a hunter collects all 99 non-000 designated slot cards
 * (001–099) without yet owning #000 Ruler's Blessing.
 */
export default function RulerSummonModal({
  slotsCollected = RULER_QUIZ_SLOT_TARGET,
  target = RULER_QUIZ_SLOT_TARGET,
  hasRulerInvite = false,
  ownsRulerInvite = false,
  busy = false,
  onEnterQuiz,
  onDefer,
}) {
  const { t } = useI18n();
  const primaryRef = useRef(null);
  const soundPlayedRef = useRef(false);

  useEffect(() => {
    const prevFocus = document.activeElement;
    const release = acquireScrollLock();
    if (!soundPlayedRef.current) {
      soundPlayedRef.current = true;
      playAffixLine("SS", { exclusive: true, index: 0 });
    }
    const raf = requestAnimationFrame(() => {
      primaryRef.current?.focus({ preventScroll: true });
    });
    const onKey = (e) => {
      if (e.key === "Escape" && !busy) {
        e.preventDefault();
        playClick();
        onDefer?.();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("keydown", onKey);
      release();
      if (prevFocus instanceof HTMLElement && prevFocus !== document.body && prevFocus.isConnected) {
        prevFocus.focus({ preventScroll: true });
      }
    };
  }, [busy, onDefer]);

  return (
    <div
      className="rps-overlay is-summon"
      role="dialog"
      aria-modal="true"
      aria-labelledby="ruler-summon-title"
      onClick={(e) => {
        if (e.target === e.currentTarget && !busy) {
          playClick();
          onDefer?.();
        }
      }}
    >
      <article className="rps-modal ruler-summon-modal">
        <header className="rps-head ruler-summon-head">
          <div className="rps-head-title">
            <span>{t("GREED ISLAND · {cur}/{target} FULL-ISLAND SUMMON", { cur: slotsCollected, target })}</span>
            <h2 id="ruler-summon-title">{t("全岛召请 · 支配者问答大会")}</h2>
          </div>
          <button
            type="button"
            className="rps-close"
            disabled={busy}
            aria-label={t("稍后再去")}
            onClick={() => {
              playClick();
              onDefer?.();
            }}
          >
            <X size={18} aria-hidden="true" />
          </button>
        </header>

        <div className="ruler-summon-body">
          <div className="ruler-summon-hero">
            <div className="ruler-summon-seal">
              <img
                src={displayURL("110", "normal")}
                alt={t("利梅罗城堡召请")}
                draggable="false"
              />
              <span className="ruler-summon-counter">
                <Crown size={13} aria-hidden="true" />
                <b>{slotsCollected}/{target + 1}</b>
              </span>
            </div>
            <div className="ruler-summon-copy">
              <span className="ruler-summon-badge">
                <MilestoneGlyph kind="quiz" size={15} />
                <span>{t("指定口袋 99/100 达成 · 地图地标已开启")}</span>
              </span>
              <h3>{t("利梅罗城堡向你敞开殿门")}</h3>
              <p>
                {t("你已集齐除 № 000 之外的全部 99 张指定口袋卡。云海之上的白石城堡已向全岛降下火漆召请——唯有十题满分折桂的猎人，方能受颁传说中的终极限定卡。")}
              </p>
            </div>
          </div>

          <ul className="ruler-summon-rules">
            <li>
              <Sparkles size={15} aria-hidden="true" />
              <span>
                {t("终极考核：连续满分答对 {n} 道贪婪之岛实操与规则考题；答错即淘汰，休整 10 分钟或请考官喝茶可再次应考。", {
                  n: LIMEIRO_QUIZ_ROUNDS,
                })}
              </span>
            </li>
            <li className={hasRulerInvite ? "is-active-perk" : ""}>
              <Shield size={15} aria-hidden="true" />
              <span>
                {hasRulerInvite
                  ? t("「110 支配者的邀请」已生效：本次登殿享 1 次皇家豁免（答错免淘汰并由考官另换一题）。")
                  : ownsRulerInvite
                    ? t("你已持有「110 支配者的邀请」：将其放入 Book! 出战后赴考，可享 1 次答错豁免换题特权。")
                    : t("地图地标「利梅罗城堡」已永久点亮，你可随时往返应考；装备「110 支配者的邀请」可享 1 次皇家豁免。")}
              </span>
            </li>
          </ul>

          <div className="ruler-summon-actions">
            <button
              ref={primaryRef}
              type="button"
              className="gi-btn gi-btn--lg ruler-summon-cta"
              disabled={busy}
              onClick={() => {
                playClick();
                onEnterQuiz?.();
              }}
            >
              <span>{t("立即登殿参加支配者问答")}</span>
              <ArrowRight size={17} aria-hidden="true" />
            </button>
            <button
              type="button"
              className="gi-btn gi-btn--night gi-btn--lg"
              disabled={busy}
              onClick={() => {
                playClick();
                onDefer?.();
              }}
            >
              {t("稍后从地图赴约")}
            </button>
          </div>
        </div>
      </article>
    </div>
  );
}
