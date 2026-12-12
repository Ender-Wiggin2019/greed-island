import React, { useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import type { EventGauge } from "../domain/types.ts";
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

/* ---------- Sky route geometry (pixel space, height fixed) ---------- */

const MAP_H = 66;
const ROUTE_Y = 38;
const ROUTE_AMP = 8;
const START_PAD = 46; // leaves room for the Masadora tower on the left
const END_PAD = 50; // and the destination island on the right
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

/** Masadora departure tower on its cloud (left end of the route). */
function PortTower() {
  return (
    <g className="gt-port" transform="translate(22 0)">
      <path className="gt-port-cloud" d="M-19 55H19A6 6 0 0 0 15 45A9 9 0 0 0 -1 41A10 10 0 0 0 -14 46A5 5 0 0 0 -19 55Z" />
      <path className="gt-port-pole" d="M0 13V4" />
      <path className="gt-port-flag" d="M0 4.4l8 2.6-8 2.6z" />
      <rect className="gt-port-body" x="-7" y="27" width="14" height="19" rx="1.5" />
      <path className="gt-port-dome" d="M-8.5 28C-8.5 20 0 18.5 0 12.5C0 18.5 8.5 20 8.5 28Z" />
      <rect className="gt-port-window" x="-2" y="33" width="4" height="7" rx="2" />
    </g>
  );
}

/** Destination island (right end). Rays + sparkles show only once reached. */
function DestinationIsle({ x, reached, kind }: { x: number; reached: boolean; kind: string }) {
  return (
    <g className={"gt-isle is-" + kind + (reached ? " is-reached" : "")} transform={`translate(${x.toFixed(1)} 0)`}>
      {reached && (
        <g className="gt-isle-glow" transform="translate(0 34)">
          <circle className="gt-isle-halo" r="26" />
          <g className="gt-isle-rays">
            {Array.from({ length: 12 }, (_, i) => (
              <path key={i} d="M-3 -16L0 -33L3 -16Z" transform={`rotate(${i * 30})`} />
            ))}
          </g>
        </g>
      )}
      <path className="gt-isle-rock" d="M-20 39H20L10 49L3 58L-3 51L-12 47Z" />
      <path className="gt-isle-grass" d="M-21 39.5C-20 33 20 33 21 39.5Z" />
      <path className="gt-isle-trunk" d="M7 37C8 31 6 26 9 21" />
      <path className="gt-isle-leaf" d="M9 21C5 18 1 19 -1 22C3 21 6 21 9 21ZM9 21C12 17 16 17 18 19C14 19 12 20 9 21ZM9 21C10 16 8 13 5 12C7 15 8 18 9 21Z" />
      <path className="gt-port-pole" d="M-9 37V18" />
      <path className="gt-isle-flag" d="M-9 18.4l11 3.8-11 3.8z" />
      {reached && (
        <g className="gt-isle-sparks">
          <path d={STAR} transform="translate(-24 14) scale(0.7)" />
          <path d={STAR} transform="translate(23 8) scale(0.55)" />
          <path d={STAR} transform="translate(26 50) scale(0.45)" />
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
 *   (出发 / 迎战) and flashes once at the moment it becomes ready;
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

  const rawRatio = Math.max(0, Math.min(1, safe.current / Math.max(1, safe.max)));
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
  let isleKind = safe.lockedNextType || "any";

  if (activeTrip) {
    tone = "resume";
    eyebrow = activeTrip.kind === "battle" ? "对决进行中" : "奇遇进行中";
    title = activeTrip.title || (activeTrip.kind === "battle" ? "对手还在等你" : "未知之地");
    cta = "继续";
    isleKind = activeTrip.kind === "battle" ? "duel" : "fortune";
  } else if (isTutorial) {
    tone = "ready";
    eyebrow = "抵达 · 可迎战";
    title = "河滩上的傲慢集卡客";
    cta = "迎战";
    isleKind = "duel";
  } else if (ready && nextStory) {
    tone = "ready";
    eyebrow = "抵达 · 主线奇遇";
    title = nextStory.title;
    cta = "出发";
    isleKind = "story";
  } else if (ready) {
    tone = "ready";
    eyebrow = charges > 1 ? `抵达小岛 · 可出发 ${charges} 次` : "抵达小岛 · 可出发";
    title = safe.lockedNextType ? LOCKED_NEXT[safe.lockedNextType] : "前方有奇遇在等你";
    cta = "出发";
  } else if (safe.lockedNextType) {
    title = LOCKED_NEXT[safe.lockedNextType];
  }

  const live = tone !== "idle";
  const reached = live || rawRatio >= 1;
  const ratio = live ? 1 : rawRatio;
  const label = live
    ? `${eyebrow}：${title}，${cta}`
    : `岛屿旅途 ${safe.current}/${safe.max}，热气球抵达小岛后可出发`;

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
        isTutorial ? "is-tutorial" : "",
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
            {busy ? "出发中…" : cta}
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
        </defs>

        <g className="gt-twinkles">
          <path d={STAR} transform={`translate(${(width * 0.2).toFixed(1)} 11) scale(0.4)`} />
          <path d={STAR} transform={`translate(${(width * 0.44).toFixed(1)} 59) scale(0.32)`} />
          <path d={STAR} transform={`translate(${(width * 0.64).toFixed(1)} 9) scale(0.36)`} />
          <path d={STAR} transform={`translate(${(width * 0.82).toFixed(1)} 60) scale(0.3)`} />
        </g>

        <PortTower />

        <path className="gt-route-ahead" d={geo.d} />
        <g clipPath={`url(#${clipId})`}>
          <path className="gt-route-done-ink" d={geo.d} />
          <path className="gt-route-done" d={geo.d} />
        </g>

        {WAYPOINTS.map((t) => {
          const p = geo.point(t);
          const lit = ratio >= t;
          return (
            <g key={t} transform={`translate(${p.x.toFixed(1)} ${p.y.toFixed(1)})`}>
              <path className={"gt-waypoint" + (lit ? " is-lit" : "")} d={STAR} />
            </g>
          );
        })}

        <DestinationIsle x={width - 24} reached={reached} kind={isleKind} />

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
