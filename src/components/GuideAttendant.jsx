import React, { useEffect, useState } from "react";
import { ChevronRight, Minus } from "lucide-react";
import { useI18n } from "../i18n/react.jsx";
import { playClick } from "../utils/sound.js";
import "../styles/guide-attendant.css";

const TYPEWRITER_MS = 24;

function prefersReducedMotion() {
  return typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
}

/**
 * Floating RPG-style character dialogue box for Attendant Eeta (伊妲).
 * Breaking-out bust portrait + comic speech bubble with SVG tail, tilted
 * nameplate, layout-stable typewriter reveal, and one-tap corner collapse.
 */
export default function GuideAttendant({
  guidance,
  onAction,
  onSkip,
  busy = false,
}) {
  const { t, tx } = useI18n();
  const [collapsed, setCollapsed] = useState(false);

  const fullLine = guidance ? tx(guidance.line) : "";
  const [typedLen, setTypedLen] = useState(() => (prefersReducedMotion() ? fullLine.length : 0));

  useEffect(() => {
    if (!fullLine) {
      setTypedLen(0);
      return undefined;
    }
    if (prefersReducedMotion()) {
      setTypedLen(fullLine.length);
      return undefined;
    }
    setTypedLen(0);
    const chars = Array.from(fullLine);
    let idx = 0;
    const timer = window.setInterval(() => {
      idx += 1;
      setTypedLen(idx);
      if (idx >= chars.length) window.clearInterval(timer);
    }, TYPEWRITER_MS);
    return () => window.clearInterval(timer);
  }, [fullLine]);

  if (!guidance) return null;

  const chars = Array.from(fullLine);
  const doneTyping = typedLen >= chars.length;
  const visibleLine = doneTyping ? fullLine : chars.slice(0, typedLen).join("");

  if (collapsed) {
    return (
      <div
        className="gi-attendant-dock is-collapsed"
        data-onboarding-stage={guidance.stage}
      >
        <button
          type="button"
          className="gi-attendant-fab"
          onClick={() => {
            playClick();
            setCollapsed(false);
          }}
          aria-label={t("展开伊妲的新手对话")}
        >
          <span className="gi-attendant-fab-art" aria-hidden="true">
            <img src="/art/intro/attendant.webp" alt="" />
          </span>
          <span className="gi-attendant-fab-name">{tx(guidance.speaker)}</span>
          <span className="gi-attendant-step">{tx(guidance.badge)}</span>
        </button>
      </div>
    );
  }

  return (
    <div
      className="gi-attendant-dock"
      data-onboarding-stage={guidance.stage}
    >
      <aside className="gi-attendant-dialog" aria-label={t("伊妲的新手对话")}>
        <button
          type="button"
          className="gi-attendant-portrait"
          aria-label={t("收起伊妲对话框")}
          title={t("点击收起对话")}
          onClick={() => {
            playClick();
            setCollapsed(true);
          }}
        >
          <span className="gi-attendant-halo" aria-hidden="true" />
          <img src="/art/intro/attendant.webp" alt="" draggable="false" />
        </button>

        <div
          key={guidance.stage}
          className="gi-attendant-bubble"
          onClick={() => {
            if (!doneTyping) setTypedLen(chars.length);
          }}
        >
          <svg
            className="gi-attendant-tail"
            width="17"
            height="24"
            viewBox="0 0 17 24"
            aria-hidden="true"
          >
            <path d="M 17 2 L 2 12 L 17 22 Z" className="gi-attendant-tail-fill" />
            <path d="M 15 2 L 2 12 L 15 22" className="gi-attendant-tail-stroke" />
          </svg>

          <div className="gi-attendant-nametag">
            <span className="gi-attendant-speaker">{tx(guidance.speaker)}</span>
            <span className="gi-attendant-step">{tx(guidance.badge)}</span>
          </div>

          <div className="gi-attendant-rim-tools">
            {onSkip && (
              <button
                type="button"
                className="gi-attendant-rim-btn is-text"
                disabled={busy}
                onClick={(event) => {
                  event.stopPropagation();
                  playClick();
                  onSkip();
                }}
              >
                {t("跳过")}
              </button>
            )}
            <button
              type="button"
              className="gi-attendant-rim-btn is-icon"
              aria-label={t("收起对话框")}
              title={t("收起对话框")}
              onClick={(event) => {
                event.stopPropagation();
                playClick();
                setCollapsed(true);
              }}
            >
              <Minus size={13} strokeWidth={2.75} />
            </button>
          </div>

          <div className="gi-attendant-content">
            <p className="gi-attendant-speech">
              <span className="gi-attendant-ghost" aria-hidden="true">
                {fullLine}
                <span className="gi-attendant-caret" />
              </span>
              <span className="gi-attendant-live">
                {visibleLine}
                {doneTyping && <span className="gi-attendant-caret" aria-hidden="true" />}
              </span>
            </p>

            {guidance.ctaLabel && onAction && (
              <button
                type="button"
                className="gi-btn gi-btn--sm gi-attendant-cta"
                disabled={busy}
                onClick={(event) => {
                  event.stopPropagation();
                  playClick();
                  onAction(guidance);
                }}
              >
                <span>{tx(guidance.ctaLabel)}</span>
                <ChevronRight size={15} strokeWidth={2.75} aria-hidden="true" />
              </button>
            )}
          </div>
        </div>
      </aside>
    </div>
  );
}

/**
 * Slim post-graduation goal strip on the Shop page so newly graduated players
 * always see the next tangible unlock milestone (Spell Pack or 10-pack Passbook).
 */
export function NextGoalStrip({
  ownedTypes = 0,
  paidPacksCount = 0,
  unlockedPacks = [],
  onDismiss,
}) {
  const { t } = useI18n();
  const hasSpellPack = Array.isArray(unlockedPacks) && unlockedPacks.includes("spell");
  if (hasSpellPack && paidPacksCount >= 10) return null;

  let text = null;
  if (!hasSpellPack) {
    const cur = Math.min(10, Math.max(0, Number(ownedTypes) || 0));
    text = (
      <>
        {t("收录")} <b>{cur}/10</b> {t("种卡牌 → 解锁 3 连抽「咒语包」并开启首次念力对决")}
      </>
    );
  } else if (paidPacksCount < 10) {
    const cur = Math.min(10, Math.max(0, Number(paidPacksCount) || 0));
    text = (
      <>
        {t("累计拆包")} <b>{cur}/10</b> {t("→ 领取「013 幸运存折」，永久显示奇运保底")}
      </>
    );
  }

  if (!text) return null;

  return (
    <div className="gi-goal-strip" role="status" aria-label={t("下一步目标")}>
      <div className="gi-goal-strip-main">
        <span className="gi-goal-tag">{t("下一目标")}</span>
        <span className="gi-goal-text">{text}</span>
      </div>
      {onDismiss && (
        <button
          type="button"
          className="gi-goal-dismiss"
          aria-label={t("隐藏目标提示")}
          onClick={() => {
            playClick();
            onDismiss();
          }}
        >
          ×
        </button>
      )}
    </div>
  );
}
