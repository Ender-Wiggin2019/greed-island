import React, { useState } from "react";
import { ChevronDown, ChevronUp } from "lucide-react";
import { useI18n } from "../i18n/react.jsx";
import { playClick } from "../utils/sound.js";
import "../styles/guide-attendant.css";

/**
 * Lightweight, non-blocking onboarding companion featuring Attendant Eeta
 * (接待员 · 伊妲) from the arrival CG. Never blocks normal gameplay; players
 * can collapse it to a pill or skip onboarding cleanly at any time.
 */
export default function GuideAttendant({
  guidance,
  onAction,
  onSkip,
  busy = false,
}) {
  const { t, tx } = useI18n();
  const [collapsed, setCollapsed] = useState(false);

  if (!guidance) return null;

  if (collapsed) {
    return (
      <div className="gi-attendant-wrap" data-onboarding-stage={guidance.stage}>
        <button
          type="button"
          className="gi-attendant-pill"
          onClick={() => {
            playClick();
            setCollapsed(false);
          }}
          aria-label={t("展开接待员伊妲的新手指引")}
        >
          <img src="/art/intro/attendant.webp" alt="" />
          <span>{tx(guidance.badge)}</span>
          <ChevronUp size={15} />
        </button>
      </div>
    );
  }

  return (
    <div className="gi-attendant-wrap" data-onboarding-stage={guidance.stage}>
      <aside className="gi-attendant" aria-label={t("接待员伊妲的新手指引")}>
        <div className="gi-attendant-avatar" aria-hidden="true">
          <img src="/art/intro/attendant.webp" alt="" />
        </div>
        <div className="gi-attendant-body">
          <div className="gi-attendant-meta">
            <span className="gi-attendant-name">{tx(guidance.speaker)}</span>
            <span className="gi-attendant-badge">{tx(guidance.badge)}</span>
          </div>
          <p className="gi-attendant-line">{tx(guidance.line)}</p>
        </div>
        <div className="gi-attendant-actions">
          {guidance.ctaLabel && onAction && (
            <button
              type="button"
              className="gi-btn gi-btn--sm gi-attendant-cta"
              disabled={busy}
              onClick={() => {
                playClick();
                onAction(guidance);
              }}
            >
              {tx(guidance.ctaLabel)}
            </button>
          )}
          <button
            type="button"
            className="gi-attendant-util"
            aria-label={t("收起指引")}
            title={t("收起指引")}
            onClick={() => {
              playClick();
              setCollapsed(true);
            }}
          >
            <ChevronDown size={15} />
          </button>
          {onSkip && (
            <button
              type="button"
              className="gi-attendant-util"
              disabled={busy}
              onClick={() => {
                playClick();
                onSkip();
              }}
            >
              {t("跳过")}
            </button>
          )}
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
