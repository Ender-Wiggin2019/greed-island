import React, { useState } from "react";
import type { WidgetVisualStatus, ActiveBuffAccent } from "../domain/types.ts";
import { HourglassGlyph, WidgetGlyph } from "../components/IslandGlyphs.jsx";

export interface WidgetHalfCardProps {
  cardId: string;
  /** 半格组件标题（红线 <= 7 字） */
  title: string;
  /** 状态短句（红线 <= 10 字） */
  statusLine: string;
  /** 操作按钮文案（红线 <= 5 字） */
  actionLabel: string;
  status: WidgetVisualStatus;
  accent?: ActiveBuffAccent;
  icon?: string;
  level?: number;
  maxLevel?: number;
  progressRatio?: number;
  progressLabel?: string;
  cooldownRemainingMs?: number;
  stanceLabel?: string | null;
  hasAltArt?: boolean;
  /** Optional quick stance switch pills (diegetic switches instead of <select>) */
  stances?: Array<{ id: string; short: string; active: boolean; accent?: ActiveBuffAccent }>;
  onSelectStance?: (stanceId: string, source: HTMLElement | null) => void;
  onAction?: (source: HTMLElement | null) => void;
  onInspect?: () => void;
  disabled?: boolean;
  levelUpStamp?: boolean;
}

function formatCd(ms: number): string {
  const totalSec = Math.max(0, Math.ceil(ms / 1000));
  const m = Math.floor(totalSec / 60);
  const s = totalSec % 60;
  return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
}

/**
 * 1/2 屏宽 Bento Tile 四态互动组件底座：
 *  - running  计时/推进态（液面/刻度推进）
 *  - ready    就绪态（--sun 金边脉冲 + 四芒星微跳）
 *  - impact   触发态（3px 物理下沉 + 闪光）
 *  - cooldown 冷却态（古铜沙漏半透遮罩 + --font-num 倒计时）
 */
export default function WidgetHalfCard({
  cardId,
  title,
  statusLine,
  actionLabel,
  status,
  accent = "sun",
  icon = "pouch",
  level = 1,
  maxLevel = 5,
  progressRatio = 0,
  progressLabel = "",
  cooldownRemainingMs = 0,
  stanceLabel = null,
  hasAltArt = false,
  stances,
  onSelectStance,
  onAction,
  onInspect,
  disabled = false,
  levelUpStamp = false,
}: WidgetHalfCardProps) {
  const [impacting, setImpacting] = useState(false);
  const clampedProgress = Math.max(0, Math.min(1, Number.isFinite(progressRatio) ? progressRatio : 0));
  const visualStatus: WidgetVisualStatus = impacting ? "impact" : status;
  const isReady = visualStatus === "ready";
  const isCooldown = visualStatus === "cooldown" && cooldownRemainingMs > 0;

  function triggerAction(event: React.MouseEvent<HTMLButtonElement>) {
    if (disabled || isCooldown) return;
    setImpacting(true);
    window.setTimeout(() => setImpacting(false), 260);
    onAction?.(event.currentTarget);
  }

  return (
    <article
      className={[
        "gi-wtile",
        `is-${visualStatus}`,
        `accent-${accent}`,
        hasAltArt ? "is-alt" : "",
      ]
        .filter(Boolean)
        .join(" ")}
      data-widget-card={cardId}
    >
      {/* Ready corner sparkle */}
      {isReady && (
        <span className="gi-wtile-ready-spark" aria-hidden="true">
          <i className="gi-sparkle" />
        </span>
      )}

      {/* Lv.UP physical stamp */}
      {levelUpStamp && (
        <span className="gi-wtile-lvup" aria-live="polite">
          Lv.UP
        </span>
      )}

      {/* Header: glyph + short title (<= 7 chars) + level pip strip */}
      <div className="gi-wtile-head">
        <button
          type="button"
          className="gi-wtile-id"
          onClick={() => onInspect?.()}
          title={`查看 № ${cardId} ${title}`}
        >
          <span className="gi-wtile-glyph" aria-hidden="true">
            <WidgetGlyph name={icon} size={18} />
          </span>
          <span className="gi-wtile-title">{title}</span>
        </button>

        {maxLevel > 1 && (
          <span className="gi-wtile-lv" aria-label={`等级 ${level}/${maxLevel}`}>
            <span className="gi-wtile-lv-num">Lv.{level}</span>
            <span className="gi-wtile-pips" aria-hidden="true">
              {Array.from({ length: Math.min(5, maxLevel) }, (_, i) => (
                <i key={i} className={i < level ? "is-lit" : ""} />
              ))}
            </span>
          </span>
        )}
      </div>

      {/* Diegetic stance switch tabs (when widget has stances) */}
      {stances && stances.length > 0 ? (
        <div className="gi-wtile-stances" role="group" aria-label={`${title} 姿态切换`}>
          {stances.map((st) => (
            <button
              key={st.id}
              type="button"
              className={
                "gi-wtile-stance-btn" +
                (st.active ? " is-active" : "") +
                (st.accent ? ` is-${st.accent}` : "")
              }
              aria-pressed={st.active}
              onClick={(e) => onSelectStance?.(st.id, e.currentTarget)}
            >
              {st.short}
            </button>
          ))}
        </div>
      ) : stanceLabel ? (
        <div className="gi-wtile-stance-tag">{stanceLabel}</div>
      ) : null}

      {/* Visual gauge / liquid meter + short status line (<= 10 chars) */}
      <div className="gi-wtile-meter">
        <div className="gi-wtile-track" aria-hidden="true">
          <div className="gi-wtile-fill" style={{ width: `${Math.round(clampedProgress * 100)}%` }} />
        </div>
        <div className="gi-wtile-meta">
          <span className="gi-wtile-status">{statusLine}</span>
          {progressLabel && <b className="gi-wtile-metric">{progressLabel}</b>}
        </div>
      </div>

      {/* Primary tactile sticker button (>= 44px touch target, <= 5 chars) */}
      <button
        type="button"
        className={`gi-wtile-cta gi-btn ${isReady ? "" : "gi-btn--night"}`}
        disabled={disabled || isCooldown}
        onClick={triggerAction}
      >
        <span>{actionLabel}</span>
      </button>

      {/* Bronze hourglass cooldown veil */}
      {isCooldown && (
        <div className="gi-wtile-cd-veil" aria-label={`冷却中 ${formatCd(cooldownRemainingMs)}`}>
          <span className="gi-wtile-cd-pill">
            <HourglassGlyph size={14} />
            <b>{formatCd(cooldownRemainingMs)}</b>
          </span>
        </div>
      )}
    </article>
  );
}
