import React, { useState } from "react";
import type { WidgetVisualStatus, ActiveBuffAccent, WidgetRuntimeView, WidgetManifest } from "../domain/types.ts";
import { getCardTagDescriptors } from "../domain/card-tags.ts";
import CardImage from "../components/CardImage.jsx";
import { HourglassGlyph } from "../components/IslandGlyphs.jsx";
import WidgetInstrument from "./WidgetInstrument.tsx";
import { CoinText } from "../components/CoinText.jsx";
import { formatCountdown, plainEffect, presentTile } from "./widget-presentation.ts";

export interface WidgetHalfCardProps {
  cardId: string;
  title: string;
  statusLine: string;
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
  /** Full engine view (preferred). Legacy scalar props are used when absent. */
  view?: WidgetRuntimeView;
  /** Current 奇运积蓄 (for 013). */
  luck?: number;
  /** false when the dice stage can't be opened (025). */
  canOpenStage?: boolean;
}

function legacyView(props: WidgetHalfCardProps): WidgetRuntimeView {
  const manifest: WidgetManifest = {
    cardId: props.cardId,
    title: props.title,
    shortTitle: props.title,
    category: "treasury",
    mode: "half_tile",
    maxLevel: props.maxLevel ?? 1,
    accent: props.accent ?? "sun",
    icon: props.icon ?? "pouch",
    isTimedOutput: false,
    cooldownMs: 0,
    actionLabel: props.actionLabel,
    effectLine: "",
  };
  return {
    cardId: props.cardId,
    manifest,
    level: props.level ?? 1,
    maxLevel: props.maxLevel ?? 1,
    exp: 0,
    nextExp: null,
    status: props.status,
    statusLine: props.statusLine,
    progressRatio: props.progressRatio ?? 0,
    progressLabel: props.progressLabel ?? "",
    cooldownRemainingMs: props.cooldownRemainingMs ?? 0,
    charges: 0,
    maxCharges: 0,
    stance: null,
    stanceLabel: props.stanceLabel ?? null,
    ready: props.status === "ready",
    hatched: false,
    actionLabel: props.actionLabel,
    hasAltArt: Boolean(props.hasAltArt),
    subAffixes: [],
    activeBuff: null,
    custom: {},
  };
}

/** Level pips: one pip per level, lit up to the current level. */
function LevelPips({ level, maxLevel }: { level: number; maxLevel: number }) {
  if (maxLevel <= 1) return null;
  const pips = Array.from({ length: Math.min(6, maxLevel) }, (_, i) => i);
  return (
    <span className="gi-dev-lv" aria-label={`等级 ${level}/${maxLevel}`}>
      <small>Lv</small>
      <span className="gi-dev-pips" aria-hidden="true">
        {pips.map((i) => (
          <i key={i} className={i < level ? "is-lit" : ""} />
        ))}
      </span>
    </span>
  );
}

/**
 * Workbench "mini device" tile. Card-plate header (№ · name · level pips),
 * the card art in a framed window, a physical instrument that shows what the
 * card is doing, one plain status line with a live countdown and a single
 * clear action. Ready tiles light up (sun keyline, bulbs, ribbon, bouncing CTA).
 */
export default function WidgetHalfCard(props: WidgetHalfCardProps) {
  const {
    cardId,
    springBursting = false,
    onAction,
    onInspect,
    disabled = false,
    levelUpStamp = false,
    luck = 0,
    canOpenStage = true,
  } = props;
  const view = props.view ?? legacyView(props);
  const [pressed, setPressed] = useState(false);
  const p = presentTile(view, { luck, canOpenStage });
  const title = view.manifest.title || props.title;
  const accent = view.manifest.accent || props.accent || "sun";
  const tags = getCardTagDescriptors(cardId);
  const primaryTag = tags[0] ?? null;
  const isCooling = view.status === "cooldown" && view.cooldownRemainingMs > 0 && !p.attention;
  const isImpact = view.status === "impact";
  const effect = plainEffect(p.dormant && view.activeBuff ? view.activeBuff.detail : view.manifest.effectLine);
  const number = /^\d+$/.test(cardId) ? cardId : "";

  function press(event: React.MouseEvent<HTMLButtonElement>) {
    if (disabled || !p.ctaEnabled) return;
    setPressed(true);
    window.setTimeout(() => setPressed(false), 320);
    onAction?.(event.currentTarget);
  }

  const stateClass = p.dormant
    ? "is-dormant"
    : p.attention
      ? "is-attn"
      : isImpact
        ? "is-impact"
        : isCooling
          ? "is-cooling"
          : "is-running";

  return (
    <article
      className={[
        "gi-dev",
        `accent-${accent}`,
        `inst-${p.instrument}`,
        `intent-${p.intent}`,
        stateClass,
        pressed ? "is-pressed" : "",
        view.hasAltArt ? "is-alt" : "",
        springBursting ? "is-spring-burst" : "",
      ]
        .filter(Boolean)
        .join(" ")}
      data-widget-card={cardId}
      data-attention={p.attention ? "true" : undefined}
    >
      {p.attention && (
        <span className="gi-dev-bulbs" aria-hidden="true">
          <i className="is-a" />
          <i className="is-b" />
        </span>
      )}

      <header className="gi-dev-plate">
        {number && <span className="gi-dev-no" aria-label={`№ ${number}`}>{number}</span>}
        <button type="button" className="gi-dev-name" onClick={() => onInspect?.()} title={`查看 ${title} 卡面`}>
          {title}
        </button>
        <LevelPips level={view.level} maxLevel={view.maxLevel} />
      </header>

      <div className="gi-dev-body">
        <button
          type="button"
          className="gi-dev-window"
          onClick={() => onInspect?.()}
          aria-label={`查看 ${title} 卡面`}
        >
          <span className="gi-dev-mat">
            {p.attention && <span className="gi-dev-rays" aria-hidden="true" />}
            <CardImage
              card={{ id: cardId, name: title }}
              variant={view.hasAltArt ? "alt" : "normal"}
              thumbnail
              className="gi-dev-art"
            />
          </span>
          {primaryTag && !p.attention && <span className={`gi-dev-tag is-${primaryTag.accent}`}>{primaryTag.label}</span>}
          {p.attention && (
            <span className="gi-dev-ribbon">
              <i className="gi-sparkle" aria-hidden="true" />
              {p.ribbon}
            </span>
          )}
          {p.dormant && <span className="gi-dev-stamp">已觉醒</span>}
        </button>

        <div className="gi-dev-panel">
          <WidgetInstrument view={view} p={p} />

          <p className="gi-dev-status" aria-live="polite">
            <span className="gi-dev-status-text">{view.statusLine}</span>
            {p.countdownMs > 0 && p.ctaEnabled && (
              <span className="gi-dev-eta">
                <HourglassGlyph size={12} />
                <b>{formatCountdown(p.countdownMs)}</b>
                <small>{p.countdownLabel}</small>
              </span>
            )}
          </p>

          <div className="gi-dev-foot">
            {effect && <p className="gi-dev-effect"><CoinText text={effect} /></p>}
            {!p.dormant && (
              <button
                type="button"
                className={[
                  "gi-dev-cta",
                  "gi-btn",
                  "gi-btn--sm",
                  p.attention ? "is-hot" : p.intent === "tool" || p.intent === "display" || p.ctaEnabled ? "gi-btn--paper" : "gi-btn--night",
                ].join(" ")}
                disabled={disabled || !p.ctaEnabled}
                onClick={press}
              >
                {!p.ctaEnabled && p.countdownMs > 0 ? (
                  <>
                    <HourglassGlyph size={14} />
                    <span className="gi-dev-cta-time">{formatCountdown(p.countdownMs)}</span>
                    <small className="gi-dev-cta-sub">{p.countdownLabel}</small>
                  </>
                ) : (
                  <span>{disabled ? "处理中…" : p.ctaLabel}</span>
                )}
              </button>
            )}
          </div>
        </div>
      </div>

      {springBursting && (
        <div className="gi-spring-steam" aria-hidden="true">
          <i />
          <i />
          <i />
        </div>
      )}

      {levelUpStamp && (
        <span className="gi-dev-lvup" aria-live="polite">
          Lv.UP
        </span>
      )}
    </article>
  );
}
