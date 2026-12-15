import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Check, ChevronRight, Eye } from "lucide-react";
import CardFace, { CardBack } from "./CardFace";
import StoryIcon from "./StoryIcon";
import { AffixPrismGlyph, TrophyCupGlyph } from "./IslandGlyphs";
import { isGameDeckCard } from "../book-engine";
import { cardArtURL, thumbURL } from "../game";
import { getRarityTier } from "../utils/rarity";
import { getStoryTheme } from "../utils/story-themes";
import { STORY_COLLECTION_BY_ID } from "../utils/story-collections";
import { warmCardPreview } from "../utils/card-previews";
import { acquireScrollLock } from "../utils/scroll-lock";
import {
  playClick,
  playExtractFanfare,
  playGainMaterialize,
  playLockedTap,
} from "../utils/sound";
import { useI18n } from "../i18n/react.jsx";
import "../i18n/dict-ui-book.js";
import "../styles/series-reward.css";

const T_REVEAL_MS = 380;
const T_CHIME_MS = 720;

function prefersReducedMotion() {
  return (
    typeof window !== "undefined" &&
    Boolean(window.matchMedia?.("(prefers-reduced-motion: reduce)").matches)
  );
}

/**
 * Full-viewport ceremonial reward page shown when a player completes a
 * collection series ("系列收藏") for the first time (or claims an eligible
 * unclaimed completed series on a matching draw) and receives a Full-Art card
 * belonging to that series.
 */
export default function SeriesCompletionRewardStage({
  rewards = [],
  byId = null,
  inspecting = false,
  onInspect = null,
  onClose,
}) {
  const { t, tx } = useI18n();
  const list = useMemo(
    () => (Array.isArray(rewards) ? rewards.filter((r) => r && r.seriesId && r.cardId) : []),
    [rewards],
  );
  const [index, setIndex] = useState(0);
  const [reduced] = useState(prefersReducedMotion);
  const [revealed, setRevealed] = useState(reduced);
  const rootRef = useRef(null);
  const primaryRef = useRef(null);

  const current = list[index] || list[0] || null;

  // Warm display art for every reward in the queue immediately.
  useEffect(() => {
    for (const item of list) {
      warmCardPreview(cardArtURL(String(item.cardId), "alt", "display"));
    }
  }, [list]);

  // Reset reveal animation whenever we step to the next reward in a multi-reward queue.
  useEffect(() => {
    if (!current) return undefined;
    if (reduced) {
      setRevealed(true);
      playGainMaterialize();
      return undefined;
    }
    setRevealed(false);
    playLockedTap();
    const tReveal = window.setTimeout(() => {
      setRevealed(true);
      playExtractFanfare(1);
    }, T_REVEAL_MS);
    const tChime = window.setTimeout(() => {
      playGainMaterialize();
    }, T_CHIME_MS);
    return () => {
      window.clearTimeout(tReveal);
      window.clearTimeout(tChime);
    };
  }, [current, index, reduced]);

  // Lock page scroll while the ceremony is open and restore focus on exit.
  useEffect(() => {
    if (list.length === 0) return undefined;
    const previous = document.activeElement;
    const releaseLock = acquireScrollLock();
    rootRef.current?.focus({ preventScroll: true });
    return () => {
      releaseLock();
      if (previous && previous.isConnected) previous.focus?.({ preventScroll: true });
    };
  }, [list.length]);

  useEffect(() => {
    if (revealed && !inspecting) {
      primaryRef.current?.focus({ preventScroll: true });
    }
  }, [revealed, inspecting, index]);

  const hasNext = index < list.length - 1;

  const advanceOrClose = useCallback(() => {
    playClick();
    if (hasNext) {
      setIndex((n) => n + 1);
    } else {
      onClose?.();
    }
  }, [hasNext, onClose]);

  // Capture Escape so pressing Esc steps/dismisses this reward page instead of
  // closing the underlying Opening stage.
  useEffect(() => {
    if (list.length === 0 || inspecting) return undefined;
    const onKey = (event) => {
      if (event.key === "Escape") {
        event.preventDefault();
        event.stopPropagation();
        if (revealed) advanceOrClose();
        return;
      }
      if (event.key !== "Tab" || !rootRef.current) return;
      const focusables = Array.from(
        rootRef.current.querySelectorAll("button:not([disabled])"),
      ).filter((el) => !el.closest("[inert]"));
      if (focusables.length === 0) {
        event.preventDefault();
        return;
      }
      const first = focusables[0];
      const last = focusables[focusables.length - 1];
      if (
        event.shiftKey &&
        (document.activeElement === first || !rootRef.current.contains(document.activeElement))
      ) {
        event.preventDefault();
        last.focus();
      } else if (
        !event.shiftKey &&
        (document.activeElement === last || !rootRef.current.contains(document.activeElement))
      ) {
        event.preventDefault();
        first.focus();
      }
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [advanceOrClose, inspecting, list.length, revealed]);

  if (!current || typeof document === "undefined") return null;

  const seriesMeta = STORY_COLLECTION_BY_ID.get(current.seriesId);
  const theme = getStoryTheme(current.seriesId);
  const memberIds = Array.isArray(current.memberIds) && current.memberIds.length > 0
    ? current.memberIds
    : Object.keys(seriesMeta?.members || {});
  const total = Number(current.total) || memberIds.length;
  const seriesName = tx(current.seriesName || seriesMeta?.name || current.seriesId);
  const seriesDescription = tx(current.seriesDescription || seriesMeta?.description || "");
  const resolvedCard =
    current.card ||
    byId?.get?.(String(current.cardId)) || {
      id: String(current.cardId),
      number: String(current.cardId),
      name: String(current.cardId),
      rank: "A",
      type: "slot",
    };
  const tier = getRarityTier(resolvedCard);
  const deckCard = isGameDeckCard(resolvedCard);
  const handleInspect = () => {
    if (!onInspect) return;
    playClick();
    onInspect(resolvedCard, "alt");
  };

  return createPortal(
    <div
      ref={rootRef}
      hidden={inspecting}
      className={"sr-root" + (revealed ? " is-revealed" : "")}
      style={{
        "--sr-accent": theme.accent,
        "--sr-accent-2": theme.accent2,
      }}
      role="dialog"
      aria-modal="true"
      aria-labelledby="sr-reward-title"
      tabIndex={-1}
    >
      <div className="sr-backdrop" aria-hidden="true">
        <i className="gi-sparkle sr-spark s1" />
        <i className="gi-sparkle sr-spark s2" />
        <i className="gi-sparkle sr-spark s3" />
        <i className="gi-sparkle sr-spark s4" />
        <i className="gi-sparkle sr-spark s5" />
      </div>

      <div className="sr-shell" key={`${current.seriesId}:${current.cardId}:${index}`}>
        <header className="sr-header">
          <div className="sr-kicker-row">
            <span className="sr-kicker">
              <TrophyCupGlyph size={15} />
              <span>{t("系列集齐奖励")}</span>
              <span className="sr-kicker-en">SERIES BONUS</span>
            </span>
            {list.length > 1 && (
              <span className="sr-step-pill" aria-label={t("第 {idx} 份，共 {total} 份奖励", { idx: index + 1, total: list.length })}>
                {index + 1} / {list.length}
              </span>
            )}
          </div>
          <h2 id="sr-reward-title" className="sr-title gi-title">
            {seriesName}
          </h2>
          <p className="sr-sub">
            <span className="sr-complete-stamp">
              <Check size={12} strokeWidth={3} />
              {t("{total}/{total} 已集齐", { total })}
            </span>
            <span>{t("获赠本系列专属全幅异画卡牌")}</span>
          </p>
        </header>

        <div className="sr-stage">
          <span className="sr-burst" aria-hidden="true">
            <span className="sr-burst-rays" />
          </span>
          <span className="sr-ring" aria-hidden="true" />
          <span className="sr-flash" aria-hidden="true" />
          <div className="sr-card-float">
            <div className="sr-card-flipper">
              <div className="sr-card-side sr-card-back" aria-hidden="true">
                <CardBack isAlt auraTier={tier} />
              </div>
              <div
                className={"sr-card-side sr-card-front" + (onInspect ? " is-clickable" : "")}
                onClick={revealed && onInspect ? handleInspect : undefined}
                title={onInspect ? t("点击鉴赏全幅卡面") : undefined}
              >
                <CardFace
                  card={resolvedCard}
                  variant="alt"
                  tilt
                  showcase
                  autoShimmer
                />
              </div>
            </div>
          </div>
        </div>

        <div className="sr-info">
          <div className="sr-card-plate">
            <div className="sr-plate-head">
              {resolvedCard.rank && resolvedCard.rank !== "—" && (
                <span className={`sr-rank-chip ${tier.key}`}>{resolvedCard.rank}</span>
              )}
              <span className="sr-card-num">№ {resolvedCard.number ?? resolvedCard.id}</span>
              <strong className="sr-card-name">{resolvedCard.name}</strong>
              <span className="sr-alt-pill">
                <AffixPrismGlyph size={12} />
                {t("全幅异画")}
              </span>
              <span className="sr-new-pill">
                {current.isNewAlt ? t("首次解锁全幅") : t("全幅收藏 +1")}
              </span>
            </div>
            <p className="sr-plate-benefit">
              {deckCard
                ? t("已收进图鉴与背包 · 放入 Book! 享主效果 +20% 与双副词条槽")
                : t("已收进图鉴与背包 · 可在集卡册切换全幅异画鉴赏")}
            </p>
          </div>

          {memberIds.length > 0 && (
            <div className="sr-members-wrap">
              <div className="sr-members-head">
                <strong>
                  <StoryIcon name={theme.icon} size={14} />
                  {tx(theme.badge)} · {t("本系列全套 ({total} 张)", { total })}
                </strong>
                <span>{t("{name} 升格全幅", { name: resolvedCard.name })}</span>
              </div>
              <ul className="sr-members-strip" aria-label={t("{name} 系列卡牌", { name: seriesName })}>
                {memberIds.map((mid) => {
                  const isRewarded = String(mid) === String(resolvedCard.id);
                  const memberCard = byId?.get?.(String(mid));
                  return (
                    <li
                      key={mid}
                      className={"sr-member-pip" + (isRewarded ? " is-rewarded" : "")}
                      title={memberCard?.name || mid}
                    >
                      <img
                        src={thumbURL(String(mid), isRewarded ? "alt" : "normal")}
                        alt={memberCard?.name || String(mid)}
                        width="34"
                        height="48"
                        loading="eager"
                        decoding="async"
                      />
                      {isRewarded && <span className="sr-member-tag">{t("全幅")}</span>}
                    </li>
                  );
                })}
              </ul>
              {seriesDescription && <p className="sr-lore">{seriesDescription}</p>}
            </div>
          )}
        </div>

        <div className="sr-actions" inert={!revealed}>
          {onInspect && (
            <button
              type="button"
              className="gi-btn gi-btn--paper sr-inspect"
              onClick={handleInspect}
            >
              <Eye size={16} />
              <span>{t("鉴赏卡面")}</span>
            </button>
          )}
          <button
            ref={primaryRef}
            type="button"
            className="gi-btn gi-btn--lg sr-primary"
            onClick={advanceOrClose}
          >
            {hasNext ? (
              <>
                <span>{t("下一份奖励 ({idx}/{total})", { idx: index + 1, total: list.length })}</span>
                <ChevronRight size={17} />
              </>
            ) : (
              <>
                <Check size={17} />
                <span>{t("收下全幅卡牌")}</span>
              </>
            )}
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
}
