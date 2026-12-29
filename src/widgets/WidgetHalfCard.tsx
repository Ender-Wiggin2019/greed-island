import React, { useState } from "react";
import type { WidgetVisualStatus, ActiveBuffAccent, WidgetRuntimeView, WidgetManifest } from "../domain/types.ts";
import { cardAttributes } from "../domain/card-attributes.ts";
import CardImage from "../components/CardImage.jsx";
import { HourglassGlyph } from "../components/IslandGlyphs.jsx";
import WidgetInstrument from "./WidgetInstrument.tsx";
import { CoinText } from "../components/CoinText.jsx";
import { GuideHint, guideClass } from "../components/GuideSpotlight.jsx";
import { formatCountdown, plainEffect, presentTile } from "./widget-presentation.ts";
import { useI18n } from "../i18n/react.jsx";
import "../i18n/dict-ui-book.js";

function localizeEffect(raw: string, lang: string, tx: (s: string) => string): string {
  const plain = plainEffect(raw);
  if (lang === "zh") return plain;
  const fromPlain = tx(plain);
  if (fromPlain !== plain) return fromPlain;
  const fromRaw = tx(raw);
  if (fromRaw !== raw) return fromRaw;
  return fromPlain;
}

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
  guided?: boolean;
  guideLabel?: string;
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

/** Compact level badge: shows exact Lv.N/Max (e.g. Lv.4/7 or Lv.3/3) + optional boost (+1) pill. */
function LevelPips({ level, maxLevel, levelBonus = 0 }: { level: number; maxLevel: number; levelBonus?: number }) {
  const { t } = useI18n();
  if (maxLevel <= 1) return null;
  const bonus = Math.max(0, Math.floor(Number(levelBonus) || 0));
  const isMax = level >= maxLevel;
  return (
    <span
      className={"gi-dev-lv" + (isMax ? " is-max" : "")}
      aria-label={
        bonus > 0
          ? t("等级 {level}/{max}（+{bonus}）", { level, max: maxLevel, bonus })
          : t("等级 {level}/{max}", { level, max: maxLevel })
      }
    >
      <small>Lv</small>
      <b className="gi-dev-lv-num">{level}/{maxLevel}</b>
      {bonus > 0 && <em className="gi-dev-lv-boost">+{bonus}</em>}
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
  const { t, tx, lang, cardName, cardNameById } = useI18n();
  const {
    cardId,
    springBursting = false,
    onAction,
    onInspect,
    disabled = false,
    levelUpStamp = false,
    guided = false,
    guideLabel = "",
    luck = 0,
    canOpenStage = true,
  } = props;
  const view = props.view ?? legacyView(props);
  const [pressed, setPressed] = useState(false);
  const p = presentTile(view, { luck, canOpenStage });
  const rawTitle = view.manifest.title || props.title;
  const title = cardNameById(cardId, cardName(rawTitle));
  const accent = view.manifest.accent || props.accent || "sun";
  const tags = cardAttributes(cardId);
  const primaryTag = tags[0] ?? null;
  const isCooling = view.status === "cooldown" && view.cooldownRemainingMs > 0 && !p.attention;
  const isImpact = view.status === "impact";
  const rawEffect = p.dormant && view.activeBuff ? view.activeBuff.detail : view.manifest.effectLine;
  const effect = localizeEffect(rawEffect, lang, tx);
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
        guided ? "is-guided" : "",
      ]
        .filter(Boolean)
        .join(" ")}
      data-widget-card={cardId}
      data-attention={p.attention ? "true" : undefined}
      data-guide-target={guided ? "true" : undefined}
    >
      {p.attention && (
        <span className="gi-dev-bulbs" aria-hidden="true">
          <i className="is-a" />
          <i className="is-b" />
        </span>
      )}

      <header className="gi-dev-plate">
        {number && <span className="gi-dev-no" aria-label={`№ ${number}`}>{number}</span>}
        <button type="button" className="gi-dev-name" onClick={() => onInspect?.()} title={t("查看 {title} 卡面", { title })}>
          {title}
        </button>
        <LevelPips level={view.baseLevel ?? view.level} maxLevel={view.maxLevel} levelBonus={view.levelBonus ?? 0} />
      </header>

      <div className="gi-dev-body">
        <button
          type="button"
          className="gi-dev-window"
          onClick={() => onInspect?.()}
          aria-label={t("查看 {title} 卡面", { title })}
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
          {primaryTag && !p.attention && <span data-kind={primaryTag.id} className="gi-dev-tag">{tx(primaryTag.label)}</span>}
          {p.attention && (
            <span className="gi-dev-ribbon">
              <i className="gi-sparkle" aria-hidden="true" />
              {tx(p.ribbon)}
            </span>
          )}
          {p.dormant && <span className="gi-dev-stamp">{t("已觉醒")}</span>}
        </button>

        <div className="gi-dev-panel">
          <WidgetInstrument view={view} p={p} />

          <p className="gi-dev-status" aria-live="polite">
            <span className="gi-dev-status-text">{tx(view.statusLine)}</span>
            {p.countdownMs > 0 && p.ctaEnabled && (
              <span className="gi-dev-eta">
                <HourglassGlyph size={12} />
                <b>{tx(formatCountdown(p.countdownMs))}</b>
                <small>{tx(p.countdownLabel)}</small>
              </span>
            )}
          </p>

          <div className="gi-dev-foot">
            {effect && <p className="gi-dev-effect"><CoinText keywords text={effect} /></p>}
            {!p.dormant && (
              <div className={guided && p.ctaEnabled ? "gi-dev-guide-wrap" : undefined}>
                {guided && p.ctaEnabled && guideLabel && (
                  <GuideHint text={guideLabel} arrow="down" className="gi-dev-guide-hint" />
                )}
                <button
                  type="button"
                  className={guideClass(
                    Boolean(guided && p.ctaEnabled),
                    [
                      "gi-dev-cta",
                      "gi-btn",
                      "gi-btn--sm",
                      p.attention ? "is-hot" : p.intent === "tool" || p.intent === "display" || p.ctaEnabled ? "gi-btn--paper" : "gi-btn--night",
                    ].join(" "),
                  )}
                  disabled={disabled || !p.ctaEnabled}
                  onClick={press}
                >
                  {!p.ctaEnabled && p.countdownMs > 0 ? (
                    <>
                      <HourglassGlyph size={14} />
                      <span className="gi-dev-cta-time">{tx(formatCountdown(p.countdownMs))}</span>
                      <small className="gi-dev-cta-sub">{tx(p.countdownLabel)}</small>
                    </>
                  ) : (
                    <span>{disabled ? t("处理中…") : tx(p.ctaLabel)}</span>
                  )}
                </button>
              </div>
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
