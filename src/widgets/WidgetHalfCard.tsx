import React, { useState } from "react";
import type { WidgetVisualStatus, ActiveBuffAccent } from "../domain/types.ts";
import { getCardTagDescriptors } from "../domain/card-tags.ts";
import CardImage from "../components/CardImage.jsx";
import { HourglassGlyph } from "../components/IslandGlyphs.jsx";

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
  /** Optional spring steam effect when 004 美肌温泉 just triggered */
  springBursting?: boolean;
  stances?: Array<{ id: string; short: string; active: boolean; accent?: ActiveBuffAccent }>;
  onSelectStance?: (stanceId: string, source: HTMLElement | null) => void;
  onAction?: (source: HTMLElement | null) => void;
  onInspect?: () => void;
  disabled?: boolean;
  levelUpStamp?: boolean;
}

function formatCd(ms: number): string {
  const totalSec = Math.max(0, Math.ceil(ms / 1000));
  if (totalSec >= 3600) {
    const h = Math.floor(totalSec / 3600);
    const m = Math.floor((totalSec % 3600) / 60);
    return `${h}h${String(m).padStart(2, "0")}m`;
  }
  const m = Math.floor(totalSec / 60);
  const s = totalSec % 60;
  return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
}

/**
 * 1/2 屏宽 Bento Tile 实卡立绘互动组件：
 *  - 强制嵌入真实卡牌插画（拥有全幅异画即优先展示全幅异画），彻底告别纯 SVG 框。
 *  - 四态触感反馈（running / ready / impact / cooldown）+ 轻标签徽章（生物 / 消耗 / 奇蛋 / 宝石 / 武装）。
 */
export default function WidgetHalfCard({
  cardId,
  title,
  statusLine,
  actionLabel,
  status,
  accent = "sun",
  level = 1,
  maxLevel = 5,
  progressRatio = 0,
  progressLabel = "",
  cooldownRemainingMs = 0,
  hasAltArt = false,
  springBursting = false,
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
  const tags = getCardTagDescriptors(cardId);
  const primaryTag = tags[0] ?? null;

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
        "gi-wtile--art",
        `is-${visualStatus}`,
        `accent-${accent}`,
        hasAltArt ? "is-alt" : "",
        springBursting ? "is-spring-burst" : "",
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

      {/* 004 Hot Spring steam animation layer */}
      {springBursting && (
        <div className="gi-spring-steam" aria-hidden="true">
          <i /><i /><i />
        </div>
      )}

      {/* Lv.UP physical stamp */}
      {levelUpStamp && (
        <span className="gi-wtile-lvup" aria-live="polite">
          Lv.UP
        </span>
      )}

      <div className="gi-wtile-art-layout">
        {/* Real Card Artwork Portrait (NEVER pure SVG icon box!) */}
        <button
          type="button"
          className={"gi-wtile-thumb" + (hasAltArt ? " is-alt" : "")}
          onClick={() => onInspect?.()}
          title={`查看 № ${cardId} ${title}`}
        >
          <CardImage
            card={{ id: cardId, name: title }}
            variant={hasAltArt ? "alt" : "normal"}
            thumbnail
            className="gi-wtile-thumb-img"
          />
          {primaryTag && (
            <span className={`gi-wtile-tag is-${primaryTag.accent}`}>{primaryTag.label}</span>
          )}
        </button>

        {/* Right compact body: title + Lv + meter + primary CTA */}
        <div className="gi-wtile-main">
          <div className="gi-wtile-head">
            <button
              type="button"
              className="gi-wtile-id"
              onClick={() => onInspect?.()}
              title={`查看 № ${cardId} ${title}`}
            >
              <span className="gi-wtile-title">{title}</span>
            </button>

            {maxLevel > 1 && (
              <span className="gi-wtile-lv" aria-label={`等级 ${level}/${maxLevel}`}>
                <span className="gi-wtile-lv-num">Lv.{level}</span>
              </span>
            )}
          </div>

          <div className="gi-wtile-meter">
            <div className="gi-wtile-track" aria-hidden="true">
              <div className="gi-wtile-fill" style={{ width: `${Math.round(clampedProgress * 100)}%` }} />
            </div>
            <div className="gi-wtile-meta">
              <span className="gi-wtile-status">{statusLine}</span>
              {progressLabel && <b className="gi-wtile-metric">{progressLabel}</b>}
            </div>
          </div>

          <button
            type="button"
            className={`gi-wtile-cta gi-btn ${isReady ? "" : "gi-btn--night"}`}
            disabled={disabled || isCooldown}
            onClick={triggerAction}
          >
            <span>{actionLabel}</span>
          </button>
        </div>
      </div>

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
