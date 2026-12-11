import React from "react";
import type { EventGauge } from "../domain/types.ts";
import { JourneyCompassGlyph, SpellGroupGlyph } from "./IslandGlyphs.jsx";
import { MAIN_STORY_EVENTS } from "../domain/event-engine.ts";
import { playClick } from "../utils/sound.js";

export interface ActiveTrip {
  kind: "battle" | "event";
  title?: string;
}

export interface EventProgressBarProps {
  gauge: EventGauge | null | undefined;
  firstSpellPackOpened?: boolean;
  firstSpellDuelCompleted?: boolean;
  busy?: boolean;
  /** A duel / event already in progress: the strip becomes a "continue" call. */
  activeTrip?: ActiveTrip | null;
  onTrigger?: (source: HTMLElement | null) => void;
  onResume?: () => void;
}

const LOCKED_NEXT = {
  fortune: "下一站 · 福缘奇遇",
  duel: "下一站 · 猎人交锋",
  story: "下一站 · 主线剧情",
};

/**
 * 岛屿旅途 · journey strip under the shop hero.
 * - idle: quiet night strip with a gauge and a one-line "how it fills" hint;
 * - ready: turns into a sun sticker with a pulsing halo and a coral call to
 *   action (出发 / 迎战), so a triggerable event can never be missed;
 * - a duel / event in progress: coral "继续" call (resume the stage).
 * Engine details (overflow counters, lock flags) are translated into plain
 * player language: stored charges show as "可出发 N 次".
 */
export default function EventProgressBar({
  gauge,
  firstSpellPackOpened = false,
  firstSpellDuelCompleted = false,
  busy = false,
  activeTrip = null,
  onTrigger,
  onResume,
}: EventProgressBarProps) {
  const safe: EventGauge = gauge ?? {
    current: 0,
    max: 100,
    overflowStored: 0,
    maxOverflow: 2,
    ready: false,
    lockedNextType: null,
    nextMainStoryId: null,
    completedMainStoryIds: [],
    spotlightActive: false,
  };

  const ratio = Math.max(0, Math.min(1, safe.current / Math.max(1, safe.max)));
  const charges = (safe.current >= safe.max ? 1 : 0) + Math.max(0, safe.overflowStored || 0);
  const ready = Boolean(safe.ready) && !activeTrip;
  const isTutorial = Boolean(
    ready && (safe.spotlightActive || (firstSpellPackOpened && !firstSpellDuelCompleted)),
  );
  const nextStory = safe.nextMainStoryId
    ? MAIN_STORY_EVENTS.find((m) => m.id === safe.nextMainStoryId) ?? null
    : null;

  let tone = "idle";
  let eyebrow = "岛屿旅途";
  let title = "拆包、照料秘宝都会推进旅途";
  let cta = "";
  let glyph: React.ReactNode = <JourneyCompassGlyph size={22} />;

  if (activeTrip) {
    tone = "resume";
    eyebrow = activeTrip.kind === "battle" ? "对决进行中" : "奇遇进行中";
    title = activeTrip.title || (activeTrip.kind === "battle" ? "对手还在等你" : "未知之地");
    cta = "继续";
    glyph = <SpellGroupGlyph group={activeTrip.kind === "battle" ? "start" : "voyage"} size={22} />;
  } else if (isTutorial) {
    tone = "ready";
    eyebrow = "可迎战";
    title = "河滩上的傲慢集卡客";
    cta = "迎战";
    glyph = <SpellGroupGlyph group="start" size={22} />;
  } else if (ready && nextStory) {
    tone = "ready";
    eyebrow = "主线奇遇 · 可出发";
    title = nextStory.title;
    cta = "出发";
  } else if (ready) {
    tone = "ready";
    eyebrow = charges > 1 ? `旅途满格 · 可出发 ${charges} 次` : "旅途满格 · 可出发";
    title = safe.lockedNextType ? LOCKED_NEXT[safe.lockedNextType] : "前方有奇遇在等你";
    cta = "出发";
  } else if (safe.lockedNextType) {
    title = LOCKED_NEXT[safe.lockedNextType];
  }

  const live = tone !== "idle";
  const label = live ? `${eyebrow}：${title}，${cta}` : `岛屿旅途 ${safe.current}/${safe.max}，满格后可出发`;

  return (
    <button
      type="button"
      className={["gi-trail", "is-" + tone, isTutorial ? "is-tutorial" : ""].filter(Boolean).join(" ")}
      data-event-target=""
      disabled={busy || !live}
      onClick={(e) => {
        if (busy) return;
        if (activeTrip) {
          onResume?.();
          return;
        }
        if (!ready) return;
        playClick();
        onTrigger?.(e.currentTarget);
      }}
      aria-label={label}
    >
      <span className="gi-trail-icon" aria-hidden="true">
        {live && <span className="gi-trail-rays" />}
        <span className="gi-trail-medal">{glyph}</span>
      </span>

      <span className="gi-trail-body">
        <span className="gi-trail-eyebrow">{eyebrow}</span>
        <span className="gi-trail-title">{title}</span>
        {tone === "idle" && (
          <span className="gi-trail-meter" aria-hidden="true">
            <span className="gi-trail-track">
              <span className="gi-trail-fill" style={{ transform: `scaleX(${ratio.toFixed(3)})` }} />
            </span>
            <span className="gi-trail-num">
              {safe.current}
              <small>/{safe.max}</small>
            </span>
          </span>
        )}
      </span>

      {live && (
        <span className="gi-trail-cta" aria-hidden="true">
          {busy ? "出发中…" : cta}
          <svg viewBox="0 0 12 12" width="12" height="12" focusable="false">
            <path d="M4 2.2 8 6l-4 3.8" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        </span>
      )}
    </button>
  );
}
