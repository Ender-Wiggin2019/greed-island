import React from "react";
import type { EventGauge } from "../domain/types.ts";
import { JourneyCompassGlyph } from "./IslandGlyphs.jsx";
import { MAIN_STORY_EVENTS } from "../domain/event-engine.ts";
import { playClick } from "../utils/sound.js";

export interface EventProgressBarProps {
  gauge: EventGauge | null | undefined;
  firstSpellPackOpened?: boolean;
  firstSpellDuelCompleted?: boolean;
  busy?: boolean;
  onTrigger?: (source: HTMLElement | null) => void;
}

const LOCKED_LABELS = {
  fortune: "已锁定 · 福缘奇遇",
  duel: "已锁定 · 猎人交锋",
  story: "已锁定 · 稀有剧情",
};

/**
 * 顶层大一统「岛屿旅途进度条」
 * - 拆包 / 秘宝互动 / 升级破壳 / 移动咒语统一推进；
 * - 满格后呼吸高亮，玩家主动点击触发事件（绝不强弹窗打断拆包）；
 * - 首包咒语开启后自动蓄满并亮起聚光灯指引，直入《河滩上的傲慢集卡客》教学交锋。
 */
export default function EventProgressBar({
  gauge,
  firstSpellPackOpened = false,
  firstSpellDuelCompleted = false,
  busy = false,
  onTrigger,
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
  const isTutorialSpotlight = Boolean(
    safe.ready && (safe.spotlightActive || (firstSpellPackOpened && !firstSpellDuelCompleted)),
  );
  const nextStory = safe.nextMainStoryId
    ? MAIN_STORY_EVENTS.find((m) => m.id === safe.nextMainStoryId) ?? null
    : null;

  let title = "岛屿旅途进度";
  if (isTutorialSpotlight) {
    title = "河滩上的傲慢集卡客 · 首场咒语交锋就绪";
  } else if (safe.ready && nextStory) {
    title = `主线奇遇就绪 · ${nextStory.title}`;
  } else if (safe.lockedNextType) {
    title = `岛屿旅途 · ${LOCKED_LABELS[safe.lockedNextType]}`;
  } else if (safe.ready) {
    title = "旅途奇遇已蓄满 · 点击出发";
  }

  return (
    <button
      type="button"
      className={[
        "gi-event-bar",
        safe.ready ? "is-ready" : "",
        isTutorialSpotlight ? "is-spotlight" : "",
      ]
        .filter(Boolean)
        .join(" ")}
      data-event-target=""
      disabled={busy || !safe.ready}
      onClick={(e) => {
        if (!safe.ready || busy) return;
        playClick();
        onTrigger?.(e.currentTarget);
      }}
      aria-label={`${title} ${safe.current}/${safe.max}`}
    >
      <span className="gi-event-bar-icon" aria-hidden="true">
        <JourneyCompassGlyph size={18} />
      </span>

      <span className="gi-event-bar-body">
        <span className="gi-event-bar-top">
          <span className="gi-event-bar-title">{title}</span>
          <span className="gi-event-bar-num">
            {safe.current}/{safe.max}
            {safe.overflowStored > 0 ? ` (+${safe.overflowStored})` : ""}
          </span>
        </span>
        <span className="gi-event-bar-track" aria-hidden="true">
          <span className="gi-event-bar-fill" style={{ width: `${Math.round(ratio * 100)}%` }} />
        </span>
      </span>

      {safe.ready && (
        <span className="gi-event-bar-cta">
          {busy ? "出发中…" : isTutorialSpotlight ? "迎战" : "触发奇遇"}
        </span>
      )}
    </button>
  );
}
