import React, { useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import { ECONOMY } from "../domain/economy-config.ts";
import type { EventGauge } from "../domain/types.ts";
import { MAIN_STORY_EVENTS } from "../domain/event-engine.ts";
import {
  ONBOARDING_EVENT1_MAX,
  ONBOARDING_EVENT2_MAX,
} from "../domain/onboarding-script.ts";
import { useI18n } from "../i18n/react.jsx";
import { playClick } from "../utils/sound.js";

export interface ActiveTrip {
  kind: "event" | "trial";
  title?: string;
}

export interface EventProgressBarProps {
  gauge: EventGauge | null | undefined;
  firstSpellPackOpened?: boolean;
  firstSpellDuelCompleted?: boolean;
  tutorialStage?: string;
  busy?: boolean;
  /** A story or TV preview already in progress: the strip becomes a "continue" call. */
  activeTrip?: ActiveTrip | null;
  onTrigger?: (source: HTMLElement | null) => void;
  onResume?: () => void;
}

const LOCKED_NEXT = {
  fortune: "下一站 · 福缘奇遇",
  duel: "下一站 · 战斗预约",
  story: "下一站 · 主线剧情",
};

/* ---------- Sky route geometry (pixel space, height fixed) ---------- */

const MAP_H = 86;
const ROUTE_Y = 44;
const ROUTE_AMP = 9;
const START_PAD = 64; // leaves room for the Masadora tower on the left
const END_PAD = 70; // and the destination island on the right
const BALLOON_SRC = "/art/shop-v3/masadora-float-far.webp";
const BALLOON_H = 46;
const BALLOON_W = Math.round((BALLOON_H * 480) / 606);
const WAYPOINTS = [0.25, 0.5, 0.75];
const STAR = "M0 -6L1.7 -1.7L6 0L1.7 1.7L0 6L-1.7 1.7L-6 0L-1.7 -1.7Z";

function routeGeometry(width: number) {
  const x0 = START_PAD;
  const x1 = Math.max(x0 + 60, width - END_PAD);
  const span = x1 - x0;
  // About one gentle wave per 230px so wide screens don't get a flat line.
  const waves = Math.max(1, Math.round(span / 230)) + 0.5;
  const yAt = (t: number) => ROUTE_Y - ROUTE_AMP * Math.sin(t * Math.PI * 2 * waves);
  const point = (t: number) => ({ x: x0 + span * t, y: yAt(t) });
  const steps = Math.max(24, Math.round(span / 6));
  let d = "";
  for (let i = 0; i <= steps; i += 1) {
    const p = point(i / steps);
    d += `${i === 0 ? "M" : "L"}${p.x.toFixed(1)} ${p.y.toFixed(1)}`;
  }
  return { x0, x1, d, point };
}

function useWidth<T extends Element>(fallback: number) {
  const ref = useRef<T | null>(null);
  const [width, setWidth] = useState(fallback);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return undefined;
    const read = () => {
      const w = Math.round(el.getBoundingClientRect().width);
      if (w > 0) setWidth((cur) => (Math.abs(cur - w) >= 1 ? w : cur));
    };
    read();
    if (typeof ResizeObserver === "undefined") return undefined;
    const ro = new ResizeObserver(read);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return [ref, width] as const;
}

/** Distant flat scenery: two cel-shaded hill bands over a scalloped sea. */
function Horizon({ width, clipId }: { width: number; clipId: string }) {
  const w = Math.max(1, width);
  const hills = (base: number, amp: number, period: number, phase: number) => {
    let d = `M0 ${MAP_H}L0 ${base}`;
    const steps = Math.max(12, Math.round(w / 18));
    for (let i = 0; i <= steps; i += 1) {
      const x = (w * i) / steps;
      // Angular peaks (|sin|) read as the reference art's faceted mountains.
      const y = base - amp * Math.abs(Math.sin((x / period) * Math.PI + phase));
      d += `L${x.toFixed(1)} ${y.toFixed(1)}`;
    }
    return d + `L${w} ${MAP_H}Z`;
  };
  let waves = `M0 ${MAP_H}L0 80`;
  for (let x = 0; x <= w + 12; x += 12) waves += `Q${(x + 6).toFixed(1)} 77 ${(x + 12).toFixed(1)} 80`;
  waves += `L${w + 12} ${MAP_H}Z`;
  return (
    <g className="gt-horizon" clipPath={`url(#${clipId})`}>
      <path className="gt-hill-far" d={hills(74, 13, 140, 0.6)} />
      <path className="gt-hill-near" d={hills(80, 8, 90, 1.9)} />
      <path className="gt-sea" d={waves} />
    </g>
  );
}

/** Flat cloud puff with a hard shadow sliver underneath. */
function Cloud({ x, y, s = 1, cls = "" }: { x: number; y: number; s?: number; cls?: string }) {
  return (
    <g className={"gt-cloud " + cls} transform={`translate(${x.toFixed(1)} ${y}) scale(${s})`}>
      <g className="gt-cloud-drift">
        <path className="gt-cloud-shade" d="M-17 3H17A5 5 0 0 1 13 7H-13A5 5 0 0 1 -17 3Z" />
        <path className="gt-cloud-body" d="M-18 4H18A6 6 0 0 0 13 -4A8 8 0 0 0 0 -8A9 9 0 0 0 -11 -3A6 6 0 0 0 -18 4Z" />
      </g>
    </g>
  );
}

/** Masadora departure tower on its cloud (left end of the route). */
function PortTower() {
  return (
    <g className="gt-port" transform="translate(34 0)">
      {/* cloud base: body + flat shade */}
      <path className="gt-port-cloud-shade" d="M-21 62H21A6 6 0 0 1 16 67H-16A6 6 0 0 1 -21 62Z" />
      <path className="gt-port-cloud" d="M-22 63H22A7 7 0 0 0 17 51A10 10 0 0 0 0 46A11 11 0 0 0 -15 52A6 6 0 0 0 -22 63Z" />
      {/* side turret */}
      <rect className="gt-port-body" x="7" y="35" width="9" height="17" />
      <path className="gt-port-roof" d="M6 36L11.5 26L17 36Z" />
      <rect className="gt-port-window is-small" x="10" y="40" width="3" height="5" rx="1.5" />
      {/* main tower: lit face + shaded facet */}
      <rect className="gt-port-body" x="-10" y="26" width="18" height="27" />
      <rect className="gt-port-facet" x="2" y="27" width="5" height="25" />
      <path className="gt-port-band" d="M-10 33H8" />
      <path className="gt-port-dome" d="M-12 27C-12 17 -1 15 -1 7C-1 15 10 17 10 27Z" />
      <path className="gt-port-dome-hi" d="M-8 25C-8 19 -3 16 -1 10C-2 16 -4 20 -4 25Z" />
      <path className="gt-port-pole" d="M-1 8V-1" />
      <path className="gt-port-flag" d="M-1 -0.6L10 2.6L-1 5.8Z" />
      <path className="gt-port-door" d="M-5 53V45A3 3 0 0 1 1 45V53Z" />
      <rect className="gt-port-window" x="-6" y="36" width="4" height="6" rx="2" />
          </g>
  );
}

/** Kind emblem shown on the destination badge. */
function IsleEmblem({ kind }: { kind: string }) {
  if (kind === "duel") {
    return (
      <g className="gt-emblem-glyph">
        <path d="M-4.5 -4.5L4 4M4.5 -4.5L-4 4" />
        <path d="M2.2 5.8L5.8 2.2M-2.2 5.8L-5.8 2.2" />
      </g>
    );
  }
  if (kind === "fortune") {
    return (
      <g className="gt-emblem-glyph is-fill">
        <circle cx="-2.4" cy="-2.4" r="2.6" />
        <circle cx="2.4" cy="-2.4" r="2.6" />
        <circle cx="-2.4" cy="2.4" r="2.6" />
        <circle cx="2.4" cy="2.4" r="2.6" />
      </g>
    );
  }
  if (kind === "story") {
    return (
      <g className="gt-emblem-glyph">
        <path d="M0 -3.6C-2 -5 -4.4 -5 -6 -4.2V4.4C-4.4 3.6 -2 3.6 0 5C2 3.6 4.4 3.6 6 4.4V-4.2C4.4 -5 2 -5 0 -3.6Z" />
        <path d="M0 -3.6V5" />
      </g>
    );
  }
  return (
    <g className="gt-emblem-glyph">
      <path d="M-2.6 -2.4A2.8 2.8 0 1 1 1 0.4C0 1 0 1.6 0 2.6" />
      <circle className="is-dot" cx="0" cy="5.4" r="0.9" />
    </g>
  );
}

/** Destination: a faceted floating island + emblem badge. Lights up once reached. */
function DestinationIsle({ x, reached, kind }: { x: number; reached: boolean; kind: string }) {
  return (
    <g className={"gt-isle is-" + kind + (reached ? " is-reached" : "")} transform={`translate(${x.toFixed(1)} 0)`}>
      {reached && (
        <g className="gt-isle-glow" transform="translate(0 15)">
          <circle className="gt-isle-halo" r="22" />
          <g className="gt-isle-rays">
            {Array.from({ length: 12 }, (_, i) => (
              <path key={i} d="M-3 -14L0 -30L3 -14Z" transform={`rotate(${i * 30})`} />
            ))}
          </g>
        </g>
      )}
      <g className="gt-isle-float">
        {/* dangling rocks */}
        <path className="gt-isle-crumb c1" d="M-11 66L-7 65L-8 70Z" />
        <path className="gt-isle-crumb c2" d="M6 69L10 68L8.5 73Z" />
        {/* rock body: light face, mid facet, dark facet */}
        <path className="gt-isle-rock" d="M-23 49H23L15 57L6 66L0 62L-7 64L-15 56Z" />
        <path className="gt-isle-rock-mid" d="M2 49H23L15 57L6 66L3 58Z" />
        <path className="gt-isle-rock-dark" d="M10 49H23L15 57Z" />
        <path className="gt-isle-crack" d="M-11 52L-7 57L-9 60" />
        {/* grass cap with highlight */}
        <path className="gt-isle-grass" d="M-24 49.5C-23 42 23 42 24 49.5L18 51L12 49.5L6 51.5L0 49.5L-6 51.5L-12 49.5L-18 51Z" />
        <path className="gt-isle-grass-hi" d="M-18 45.6C-12 43.4 -4 43 2 43.4C-5 44.4 -11 45 -15 46.6Z" />
        {/* palm */}
        <path className="gt-isle-trunk" d="M9 46C10 40 8 35 11 30" />
        <path className="gt-isle-leaf" d="M11 30C6 27 1 28 -1 32C3 30 7 30 11 30ZM11 30C15 25 20 26 22 29C17 28.4 14 29 11 30ZM11 30C12 25 10 21 6 20C9 23 10 27 11 30ZM11 30C15 31 18 34 18 38C16 35 13 32 11 30Z" />
        <circle className="gt-isle-nut" cx="10.6" cy="31.4" r="1.4" />
        {/* hut */}
        <rect className="gt-isle-hut" x="-14" y="38" width="10" height="8" />
        <path className="gt-isle-hut-roof" d="M-16 39L-9 32.5L-2 39Z" />
        <rect className="gt-isle-hut-door" x="-10.4" y="41" width="3" height="5" />
      </g>
      {/* emblem badge (what waits there) */}
      <g className="gt-emblem" transform="translate(0 15)">
        <path className="gt-emblem-pin" d="M0 9V16" />
        <circle className="gt-emblem-disc" r="9" />
        <circle className="gt-emblem-ring" r="6.6" />
        <IsleEmblem kind={kind} />
      </g>
      {reached && (
        <g className="gt-isle-sparks">
          <path d={STAR} transform="translate(-26 18) scale(0.7)" />
          <path d={STAR} transform="translate(25 10) scale(0.55)" />
          <path d={STAR} transform="translate(28 42) scale(0.45)" />
        </g>
      )}
    </g>
  );
}

/**
 * 岛屿旅途 · journey strip under the shop hero, drawn as a sky route: the
 * Masadora balloon flies from the shop tower toward a floating island while
 * the gauge fills; waypoint stars light up at 25 / 50 / 75 %.
 * - idle: night panel, gold travelled line, dashed line still ahead;
 * - ready: the balloon lands on the island, which lights up (rays, sparks),
 *   the strip turns into a sun sticker with a coral call to action
 *   (出发 / 继续) and flashes once at the moment it becomes ready;
 * - a duel / event in progress: coral "继续" call (resume the stage).
 * Engine details (overflow counters, lock flags) are translated into plain
 * player language: stored charges show as "可出发 N 次".
 */
export default function EventProgressBar({
  gauge,
  firstSpellPackOpened = false,
  firstSpellDuelCompleted = false,
  tutorialStage = "done",
  busy = false,
  activeTrip = null,
  onTrigger,
  onResume,
}: EventProgressBarProps) {
  const { t, tx } = useI18n();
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

  const rawRatio = Math.max(0, Math.min(1, safe.current / Math.max(1, safe.max)));
  const charges = (safe.current >= safe.max ? 1 : 0) + Math.max(0, safe.overflowStored || 0);
  const biskyTrialPending = safe.nextMainStoryId === "story_bisky_trial";
  // The opening Bisky meeting is a one-time free story. It is intentionally
  // clickable as soon as the engine points at it, even if the travel gauge
  // has not reached its normal threshold yet.
  const ready = (Boolean(safe.ready) || biskyTrialPending) && !activeTrip;
  const isSpotlight = Boolean(
    ready && (safe.spotlightActive || (firstSpellPackOpened && !firstSpellDuelCompleted)),
  );
  const nextStory = safe.nextMainStoryId
    ? MAIN_STORY_EVENTS.find((m) => m.id === safe.nextMainStoryId) ??
      (biskyTrialPending ? { title: "比斯吉的试炼" } : null)
    : null;

  const isEvent1Short = safe.max === ONBOARDING_EVENT1_MAX;
  const isEvent2Short = safe.max === ONBOARDING_EVENT2_MAX;
  const isFirstShortVoyage = isEvent1Short || isEvent2Short;
  const isGuidedBubble =
    ready &&
    (tutorialStage === "event1_bubble" ||
      (isEvent1Short &&
        (tutorialStage === "harvest_022" ||
          tutorialStage === "pack1_voucher" ||
          tutorialStage === "pack2_dragon")));
  const isGuidedAffix =
    ready &&
    !isGuidedBubble &&
    (tutorialStage === "event2_affix" || isEvent2Short);

  let tone = "idle";
  let eyebrow = safe.chapter7Journeys != null && !safe.nextMainStoryId
    ? t("第七章 · 旅途 {cur}/{max}", { cur: safe.chapter7Journeys, max: ECONOMY.chapter7Journeys })
    : isEvent1Short
      ? t("首次旅途 · 近在咫尺")
      : isEvent2Short
        ? t("星光旅途 · 近在咫尺")
        : t("岛屿旅途");
  let title = safe.waitingSince != null
    ? t("满 {mins} 分钟，收获秘宝可补满", { mins: ECONOMY.journeyCatchUpMinutes })
    : isEvent1Short
      ? t("领 022 并拆 2 包基础包，即刻出发遇泡泡马")
      : isEvent2Short
        ? t("吹念泡 + 飞龙刷新，即刻出发进刻铭台")
        : t("付费拆包、照料秘宝可推进旅途");
  let cta = "";
  let isleKind = safe.lockedNextType || "any";

  if (activeTrip) {
    tone = "resume";
    eyebrow = t("奇遇进行中");
    title = activeTrip.title
      ? tx(activeTrip.title)
      : t("未知之地");
    cta = t("继续");
    isleKind = activeTrip.kind === "trial" ? "story" : "fortune";
  } else if (isGuidedBubble) {
    tone = "ready";
    eyebrow = t("抵达 · 林间奇遇");
    title = t("林间遇马 · 气球蓄力赢 585 泡泡马");
    cta = t("出发");
    isleKind = "story";
  } else if (isGuidedAffix) {
    tone = "ready";
    eyebrow = t("抵达 · 星光奇遇");
    title = t("林间的星光刻铭台 · 铭刻与合成副词条");
    cta = t("出发");
    isleKind = "story";
  } else if (ready && nextStory && (biskyTrialPending || !isSpotlight)) {
    tone = "ready";
    eyebrow = t("抵达 · 故事会面");
    title = tx(nextStory.title);
    cta = t("出发");
    isleKind = "story";
  } else if (isSpotlight) {
    tone = "ready";
    eyebrow = t("抵达 · 故事会面");
    title = t("河滩上的傲慢集卡客");
    cta = t("出发");
    isleKind = "story";
  } else if (ready) {
    tone = "ready";
    eyebrow = charges > 1 ? t("抵达小岛 · 可出发 {charges} 次", { charges }) : t("抵达小岛 · 可出发");
    title = safe.lockedNextType ? t(LOCKED_NEXT[safe.lockedNextType]) : t("前方有奇遇在等你");
    cta = t("出发");
  } else if (safe.lockedNextType) {
    title = t(LOCKED_NEXT[safe.lockedNextType]);
  }

  const live = tone !== "idle";
  const reached = live || rawRatio >= 1;
  const ratio = live ? 1 : rawRatio;
  const label = live
    ? t("{eyebrow}：{title}，{cta}", { eyebrow, title, cta })
    : t("{eyebrow} {current}/{max}，{title}，热气球抵达小岛后可出发", {
        eyebrow,
        current: safe.current,
        max: safe.max,
        title,
      });

  // One-shot "arrival" flash when the strip turns ready while on screen.
  const [arriving, setArriving] = useState(false);
  const wasReady = useRef(ready);
  useEffect(() => {
    if (ready && !wasReady.current) {
      setArriving(true);
      const t = window.setTimeout(() => setArriving(false), 2200);
      wasReady.current = ready;
      return () => window.clearTimeout(t);
    }
    wasReady.current = ready;
    return undefined;
  }, [ready]);

  const [mapRef, width] = useWidth<SVGSVGElement>(320);
  const geo = routeGeometry(width);
  const balloon = geo.point(ratio);
  const clipId = "gt-done-" + useId().replace(/:/g, "");

  return (
    <button
      type="button"
      className={[
        "gi-trail",
        "is-" + tone,
        isSpotlight || isGuidedAffix ? "is-tutorial" : "",
        isGuidedAffix ? "gi-guide-glow" : "",
        arriving ? "is-arriving" : "",
      ].filter(Boolean).join(" ")}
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
      <span className="gi-trail-head">
        <span className="gi-trail-body">
          <span className="gi-trail-eyebrow">{eyebrow}</span>
          <span className="gi-trail-title">{title}</span>
        </span>
        {live ? (
          <span className="gi-trail-cta" aria-hidden="true">
            {busy ? t("出发中…") : cta}
            <svg viewBox="0 0 12 12" width="12" height="12" focusable="false">
              <path d="M4 2.2 8 6l-4 3.8" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </span>
        ) : (
          <span className="gi-trail-num" aria-hidden="true">
            {safe.current}
            <small>/{safe.max}</small>
          </span>
        )}
      </span>

      <svg
        ref={mapRef}
        className="gi-trail-map"
        width="100%"
        height={MAP_H}
        viewBox={`0 0 ${width} ${MAP_H}`}
        aria-hidden="true"
        focusable="false"
      >
        <defs>
          <clipPath id={clipId}>
            <rect x="0" y="0" width={balloon.x.toFixed(1)} height={MAP_H} />
          </clipPath>
          <clipPath id={clipId + "-hz"}>
            <rect x="0" y="-40" width={width} height={MAP_H + 40} rx="17" />
          </clipPath>
        </defs>

        <Horizon width={width} clipId={clipId + "-hz"} />

        <g className="gt-twinkles">
          <path d={STAR} transform={`translate(${(width * 0.2).toFixed(1)} 10) scale(0.4)`} />
          <path d={STAR} transform={`translate(${(width * 0.47).toFixed(1)} 64) scale(0.3)`} />
          <path d={STAR} transform={`translate(${(width * 0.66).toFixed(1)} 8) scale(0.36)`} />
          <path d={STAR} transform={`translate(${(width * 0.86).toFixed(1)} 66) scale(0.28)`} />
        </g>

        <Cloud x={width * 0.3} y={16} s={0.8} cls="c1" />
        <Cloud x={width * 0.62} y={66} s={0.62} cls="c2" />
        {width > 520 && <Cloud x={width * 0.8} y={14} s={0.7} cls="c3" />}

        <PortTower />

        <path className="gt-route-under" d={geo.d} />
        <path className="gt-route-ahead" d={geo.d} />
        <g clipPath={`url(#${clipId})`}>
          <path className="gt-route-done-ink" d={geo.d} />
          <path className="gt-route-done" d={geo.d} />
          <path className="gt-route-flow" d={geo.d} />
        </g>

        {WAYPOINTS.map((t) => {
          const p = geo.point(t);
          const lit = ratio >= t;
          return (
            <g key={t} className={"gt-wp" + (lit ? " is-lit" : "")} transform={`translate(${p.x.toFixed(1)} ${p.y.toFixed(1)})`}>
              {lit && <circle className="gt-wp-burst" r="9" />}
              <circle className="gt-wp-disc" r="7.2" />
              <path className="gt-waypoint" d={STAR} transform="scale(0.78)" />
            </g>
          );
        })}

        <DestinationIsle x={width - 32} reached={reached} kind={isleKind} />

        {ratio > 0.06 && ratio < 1 && (
          <g className="gt-wake">
            {[0.035, 0.07, 0.105].map((d, i) => {
              const p = geo.point(Math.max(0, ratio - d));
              return <circle key={d} cx={p.x.toFixed(1)} cy={(p.y + 4).toFixed(1)} r={(3.2 - i * 0.8).toFixed(1)} style={{ animationDelay: `${-i * 0.4}s` }} />;
            })}
          </g>
        )}

        <g
          className="gt-balloon"
          style={{ transform: `translate(${balloon.x.toFixed(1)}px, ${balloon.y.toFixed(1)}px)` }}
        >
          <g className="gt-balloon-bob">
            <ellipse className="gt-balloon-shadow" cx="1.5" cy={BALLOON_H / 2 + 3} rx={BALLOON_W * 0.32} ry="2.4" />
            <image
              href={BALLOON_SRC}
              x={-BALLOON_W / 2}
              y={-BALLOON_H / 2 - 2}
              width={BALLOON_W}
              height={BALLOON_H}
              preserveAspectRatio="xMidYMid meet"
            />
          </g>
        </g>
      </svg>
    </button>
  );
}
