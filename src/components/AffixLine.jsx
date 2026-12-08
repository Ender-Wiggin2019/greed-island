import React, { useEffect, useRef, useState } from "react";
import { playAffixLine, playAffixOmen } from "../utils/sound";
import { AffixGlyph } from "./IslandGlyphs";
import AffixDetail from "./AffixDetail";
import "../styles/affix.css";

/* ============================================================================
 * AFFIX LINE — the one component every affix uses (exclusive or universal).
 *   [rank block] [glyph] [专 seal?] name · fuzzy text [status] [socket | >]
 * Exact numbers live in the codex popup; the line itself stays short.
 * ============================================================================ */

function RankBlock({ rank }) {
  return (
    <span className="al-rank" aria-hidden="true">
      <b className={rank === "SS" ? "is-double" : ""}>{rank}</b>
    </span>
  );
}

function StatusTag({ status, previousRank, rank }) {
  if (status === "new") return <em className="al-tag is-new">新</em>;
  if (status === "upgraded") {
    return (
      <em className="al-tag is-up">
        {previousRank}
        <i aria-hidden="true">→</i>
        {rank}
      </em>
    );
  }
  if (status === "duplicate") return <em className="al-tag is-dup">已有</em>;
  return null;
}

/**
 * One affix as a chunky game tag: [rank block] [glyph] name · fuzzy text.
 * Click opens the affix codex (AffixDetail). `onToggle` adds an equip socket
 * on the right (and an equip button inside the codex).
 */
export function AffixLine({
  affix,
  status = null,
  compact = false,
  active = false,
  boosted = false,
  onToggle = null,
  onClick = null,
  toggleHint = "",
  growth = null,
  detail = null,
  inert = false,
  className = "",
  style = undefined,
}) {
  const [open, setOpen] = useState(false);
  if (!affix) return null;
  const toggle = onToggle || onClick;
  const exclusive = affix.kind === "exclusive";
  const cls = [
    "affix-line",
    `rank-${affix.rank}`,
    exclusive ? "kind-exclusive" : "kind-universal",
    affix.id === "negative" ? "is-negative" : "",
    affix.id === "glass" ? "is-glass" : "",
    affix.negative ? "is-cursed" : "",
    compact ? "is-compact" : "",
    toggle ? "has-socket" : "",
    toggle && !active ? "is-idle" : "",
    active ? "is-active" : "",
    boosted || affix.boosted ? "is-boosted" : "",
    inert ? "is-inert" : "is-openable",
    className,
  ]
    .filter(Boolean)
    .join(" ");

  const openDetail = (e) => {
    e.stopPropagation();
    if (inert) return;
    setOpen(true);
  };

  return (
    <>
      <div
        className={cls}
        style={style}
        role={inert ? undefined : "button"}
        tabIndex={inert ? undefined : 0}
        aria-haspopup={inert ? undefined : "dialog"}
        aria-label={`${exclusive ? "专属" : "通用"}词条 ${affix.name} ${affix.rank}：${affix.text}`}
        onPointerDown={(e) => e.stopPropagation()}
        onClick={openDetail}
        onKeyDown={(e) => {
          if (!inert && (e.key === "Enter" || e.key === " ")) {
            e.preventDefault();
            e.stopPropagation();
            setOpen(true);
          }
        }}
      >
        <RankBlock rank={affix.rank} />
        {!exclusive && (
          <span className="al-glyph" aria-hidden="true">
            <AffixGlyph id={affix.id} size={compact ? 14 : 17} />
          </span>
        )}
        {exclusive && <span className="al-seal" aria-hidden="true">专</span>}
        <span className="al-name">{affix.name}</span>
        <span className="al-text">{affix.text}</span>
        {growth != null && growth > 0 && <span className="al-growth">+{growth}</span>}
        {status && status !== "exclusive" && (
          <StatusTag status={status} previousRank={affix.previousRank} rank={affix.rank} />
        )}
        {toggle ? (
          <button
            type="button"
            className={"al-socket" + (active ? " is-on" : "")}
            aria-pressed={active}
            aria-label={active ? `卸下 ${affix.name}` : `装备 ${affix.name}`}
            onPointerDown={(e) => e.stopPropagation()}
            onClick={(e) => {
              e.stopPropagation();
              toggle();
            }}
          >
            <i aria-hidden="true" />
            <span>{active ? "装备中" : "装备"}</span>
          </button>
        ) : (
          !inert && (
            <span className="al-more" aria-hidden="true">
              <svg viewBox="0 0 12 12">
                <path d="M4.5 2.5 8 6l-3.5 3.5" />
              </svg>
            </span>
          )
        )}
      </div>
      {open && (
        <AffixDetail
          affix={affix}
          context={{
            ...(detail || {}),
            equipped: active,
            onToggle: toggle || null,
            toggleHint,
          }}
          onClose={() => setOpen(false)}
        />
      )}
    </>
  );
}

/** Compact row of rank gems (for thumbnails / pockets). */
export function AffixGems({ affixes = [], max = 4 }) {
  return (
    <span className="affix-gems" aria-hidden="true">
      {affixes.slice(0, max).map((a, i) => (
        <i
          key={(a?.id || "x") + i}
          className={`ag rank-${a.rank}${a.kind === "exclusive" ? " is-ex" : ""}${a.id === "negative" ? " is-negative" : ""}`}
        />
      ))}
    </span>
  );
}

const GAP_BY_RANK = { D: 260, B: 300, A: 380, S: 360, SS: 420 };
const OMEN_BY_RANK = { S: 620, SS: 980 };

/**
 * Reveals affix lines one by one. High-rarity lines get an "omen" beat first
 * (the slot pulses in its rarity colour) before the line inks in.
 */
export function AffixReveal({ lines = [], startDelay = 120, playKey = "", instant = false, onLineReveal, onDone, compact = false }) {
  const [shown, setShown] = useState(instant ? lines.length : 0);
  const [omenAt, setOmenAt] = useState(-1);
  const cbRef = useRef({ onLineReveal, onDone });
  cbRef.current = { onLineReveal, onDone };

  useEffect(() => {
    const reduced = instant || window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    if (reduced) {
      setShown(lines.length);
      setOmenAt(-1);
      cbRef.current.onDone?.();
      return undefined;
    }
    setShown(0);
    setOmenAt(-1);
    const timers = [];
    let t = startDelay;
    lines.forEach((line, i) => {
      const omen = OMEN_BY_RANK[line.rank] || 0;
      if (omen) {
        timers.push(setTimeout(() => {
          setOmenAt(i);
          playAffixOmen(line.rank);
        }, t));
        t += omen;
      }
      timers.push(setTimeout(() => {
        setOmenAt(-1);
        setShown(i + 1);
        playAffixLine(line.rank, { exclusive: line.kind === "exclusive", index: i });
        cbRef.current.onLineReveal?.(i, line);
      }, t));
      t += GAP_BY_RANK[line.rank] || 280;
    });
    timers.push(setTimeout(() => cbRef.current.onDone?.(), t + 80));
    return () => timers.forEach(clearTimeout);
    // playKey lets a parent replay the same lines deliberately
  }, [playKey, instant, lines.length, startDelay]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <div className={"affix-reveal" + (compact ? " is-compact" : "")} role="list">
      {lines.map((line, i) => {
        if (i < shown) {
          return (
            <div key={line.id + i} role="listitem" className="ar-row is-in" style={{ "--ar-i": i }}>
              <AffixLine affix={line} status={line.status} compact={compact} />
            </div>
          );
        }
        return (
          <div
            key={line.id + i}
            role="listitem"
            aria-hidden="true"
            className={`ar-row is-pending rank-${line.rank}${omenAt === i ? " is-omen" : ""}`}
          >
            <span className="ar-placeholder" />
          </div>
        );
      })}
    </div>
  );
}

export default AffixLine;
