import React, { useEffect, useRef, useState } from "react";
import { playAffixLine, playAffixOmen } from "../utils/sound";
import "../styles/affix.css";

/* ============================================================================
 * AFFIX LINE — the one component every affix uses (exclusive or universal).
 *   [rank gem] [专 seal?] name · fuzzy text [status]
 * The exact numbers stay in the tooltip; the line itself stays short.
 * ============================================================================ */

function RankGem({ rank }) {
  return (
    <span className="al-gem" aria-hidden="true">
      <svg viewBox="0 0 28 28">
        <path className="al-gem-body" d="M14 1.8 25.2 8.2v11.6L14 26.2 2.8 19.8V8.2Z" />
        <path className="al-gem-facet" d="M14 1.8 25.2 8.2 14 14 2.8 8.2Z" />
        <path className="al-gem-rim" d="M14 4.6 22.8 9.6v8.8L14 23.4 5.2 18.4V9.6Z" />
      </svg>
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

export function AffixLine({
  affix,
  status = null,
  compact = false,
  active = false,
  boosted = false,
  onClick = null,
  growth = null,
  className = "",
  style = undefined,
}) {
  if (!affix) return null;
  const exclusive = affix.kind === "exclusive";
  const cls = [
    "affix-line",
    `rank-${affix.rank}`,
    exclusive ? "kind-exclusive" : "kind-universal",
    affix.id === "negative" ? "is-negative" : "",
    affix.id === "glass" ? "is-glass" : "",
    affix.negative ? "is-cursed" : "",
    compact ? "is-compact" : "",
    active ? "is-active" : "",
    boosted || affix.boosted ? "is-boosted" : "",
    onClick ? "is-interactive" : "",
    className,
  ]
    .filter(Boolean)
    .join(" ");

  const tooltip = `${exclusive ? "专属" : "通用"} · ${affix.name} ${affix.rank}\n${affix.detail || affix.text}`;
  const content = (
    <>
      <RankGem rank={affix.rank} />
      {exclusive && <span className="al-seal" aria-label="专属词条">专</span>}
      <span className="al-name">{affix.name}</span>
      <span className="al-text">{affix.text}</span>
      {growth != null && growth > 0 && <span className="al-growth">+{growth}</span>}
      {status && status !== "exclusive" && (
        <StatusTag status={status} previousRank={affix.previousRank} rank={affix.rank} />
      )}
    </>
  );

  if (onClick) {
    return (
      <button type="button" className={cls} title={tooltip} onClick={onClick} aria-pressed={active} style={style}>
        {content}
      </button>
    );
  }
  return (
    <div className={cls} title={tooltip} style={style}>
      {content}
    </div>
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
