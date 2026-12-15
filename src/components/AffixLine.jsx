import React, { useEffect, useRef, useState } from "react";
import { playAffixLine, playAffixOmen } from "../utils/sound";
import { AffixGlyphV4, MasterEggGlyph } from "./IslandGlyphs";
import AffixDetail from "./AffixDetail";
import { GROWTH_DEFS } from "../book-engine";
import { t as translate } from "../i18n/index.js";
import { useI18n } from "../i18n/react.jsx";
import "../i18n/dict-ui-book.js";
import "../styles/affix.css";

/* ============================================================================
 * AFFIX LINE — the one component every affix uses (exclusive or universal).
 *   [rank block] [glyph] [专 seal?] name · one-line text [status] [socket | >]
 * Exact numbers live in the codex popup; the line itself stays short.
 *
 * Exports
 *   <AffixLine affix status compact active boosted onToggle toggleHint stacks detail inert />
 *       affix   describeUniversalAffix() / describeExclusiveAffix() shape
 *       stacks  历练 (quest) layers to show as "+N" (alias: `growth`, legacy)
 *       detail  context for the codex: { cardName, cardId, questStacks, growth }
 *   <AffixGems affixes max />            tiny rank gems (thumbnails)
 *   <AffixChips affixes max size />      universal affixes as rank-coloured glyph chips
 *   <GrowthBadge growth />               "Lv.N" / "蛋" / "破壳" sticker (growthView shape)
 *   <GrowthBar growth />                 thin exp bar (growthView.progress)
 *   <GrowthMeter growth />               badge + label + exp/next + bar + one next-step line
 *   <AffixReveal lines … />              sequential reveal used by the opening stage
 * ============================================================================ */

function RankBlock({ rank }) {
  return (
    <span className="al-rank" aria-hidden="true">
      <b className={rank === "SS" ? "is-double" : ""}>{rank}</b>
    </span>
  );
}

function StatusTag({ status, previousRank, rank }) {
  const { t } = useI18n();
  if (status === "new") return <em className="al-tag is-new">{t("新")}</em>;
  if (status === "upgraded") {
    return (
      <em className="al-tag is-up">
        {previousRank}
        <i aria-hidden="true">→</i>
        {rank}
      </em>
    );
  }
  if (status === "duplicate") return <em className="al-tag is-dup">{t("已有")}</em>;
  return null;
}

/**
 * One affix as a chunky game tag: [rank block] [glyph] name · one-line text.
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
  stacks = null,
  growth = null,
  detail = null,
  inert = false,
  className = "",
  style = undefined,
}) {
  const { t, tx } = useI18n();
  const [open, setOpen] = useState(false);
  if (!affix) return null;
  const toggle = onToggle || onClick;
  const exclusive = affix.kind === "exclusive";
  const layers = Number(stacks ?? (typeof growth === "number" ? growth : 0)) || 0;
  const affixName = tx(affix.name);
  const affixText = tx(affix.text);
  const cls = [
    "affix-line",
    `rank-${affix.rank}`,
    exclusive ? "kind-exclusive" : "kind-universal",
    affix.id === "crystal" ? "is-crystal" : "",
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
        aria-label={
          exclusive
            ? t("专属词条 {name} {rank}：{text}", { name: affixName, rank: affix.rank, text: affixText })
            : t("通用词条 {name} {rank}：{text}", { name: affixName, rank: affix.rank, text: affixText })
        }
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
            <AffixGlyphV4 id={affix.id} size={compact ? 15 : 18} />
          </span>
        )}
        {exclusive && <span className="al-seal" aria-hidden="true">{t("专")}</span>}
        <span className="al-name">{affixName}</span>
        <span className="al-text">{affixText}</span>
        {layers > 0 && <span className="al-growth">+{layers}</span>}
        {status && status !== "exclusive" && (
          <StatusTag status={status} previousRank={affix.previousRank} rank={affix.rank} />
        )}
        {toggle ? (
          <button
            type="button"
            className={"al-socket" + (active ? " is-on" : "")}
            aria-pressed={active}
            aria-label={active ? t("卸下 {name}", { name: affixName }) : t("装备 {name}", { name: affixName })}
            onPointerDown={(e) => e.stopPropagation()}
            onClick={(e) => {
              e.stopPropagation();
              toggle();
            }}
          >
            <i aria-hidden="true" />
            <span>{active ? t("装备中") : t("装备")}</span>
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
            questStacks: detail?.questStacks ?? layers,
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
        <i key={(a?.id || "x") + i} className={`ag rank-${a.rank}${a.kind === "exclusive" ? " is-ex" : ""}`} />
      ))}
    </span>
  );
}

/** Universal affixes as die-cut glyph chips in their rank colour (exclusive lines are skipped). */
export function AffixChips({ affixes = [], max = 2, size = 12, className = "" }) {
  const { tx } = useI18n();
  const list = affixes.filter((a) => a && a.kind !== "exclusive").slice(0, max);
  if (list.length === 0) return null;
  return (
    <span className={("affix-chips " + className).trim()} aria-hidden="true">
      {list.map((a, i) => (
        <i key={a.id + i} className={`ax-chip rank-${a.rank}${a.boosted ? " is-boosted" : ""}`} title={`${tx(a.name)} ${a.rank} · ${tx(a.text)}`}>
          <AffixGlyphV4 id={a.id} size={size} />
        </i>
      ))}
    </span>
  );
}

/* ---------- Growth (cardExp levels, eggs) ---------- */

/** Short badge text for a growthView: "Lv.N", eggs "蛋" until they hatch ("破壳"). */
export function growthBadgeText(growth) {
  if (!growth) return "";
  if (growth.egg) return growth.awakened ? translate("破壳") : translate("蛋");
  return `Lv.${growth.level}`;
}

export function GrowthBadge({ growth, className = "" }) {
  const { t } = useI18n();
  if (!growth) return null;
  const cls = [
    "gx-badge",
    growth.egg ? "is-egg" : "",
    growth.awakened ? "is-awake" : "",
    className,
  ]
    .filter(Boolean)
    .join(" ");
  return (
    <span
      className={cls}
      aria-label={growth.egg ? (growth.awakened ? t("已破壳觉醒") : t("孵化中")) : t("等级 {level}/{max}", { level: growth.level, max: growth.maxLevel })}
    >
      {growth.egg && <MasterEggGlyph size={11} hatched={growth.awakened} />}
      <b>{growth.egg ? (growth.awakened ? t("破壳") : t("蛋")) : `Lv.${growth.level}`}</b>
    </span>
  );
}

export function GrowthBar({ growth, className = "" }) {
  if (!growth) return null;
  const p = growth.awakened ? 1 : Math.max(0, Math.min(1, Number(growth.progress) || 0));
  return (
    <span className={("gx-bar" + (growth.awakened ? " is-full " : " ") + className).trim()} aria-hidden="true">
      <i style={{ transform: `scaleX(${p})` }} />
    </span>
  );
}

/** One line for the next step: next level's effect, the hatch reward, or the awakened effect. */
function growthNextLine(growth, { t, tx }) {
  const def = GROWTH_DEFS[growth.cardId];
  if (!def) return "";
  if (growth.awakened) return tx(def.awakenText || def.perLevel?.[def.perLevel.length - 1] || "");
  if (growth.egg) return def.awakenText ? t("破壳后：{text}", { text: tx(def.awakenText) }) : "";
  const next = def.perLevel?.[growth.level];
  return next ? `Lv.${growth.level + 1}: ${tx(next)}` : "";
}

/** Badge + label + exp / next + bar + one next-step line. */
export function GrowthMeter({ growth, compact = false, className = "" }) {
  const { t, tx } = useI18n();
  if (!growth) return null;
  const line = growthNextLine(growth, { t, tx });
  const count = growth.nextExp == null ? `${growth.exp}` : `${growth.exp}/${growth.nextExp}`;
  const label = tx(growth.label);
  return (
    <div className={["gx-meter", growth.egg ? "is-egg" : "", growth.awakened ? "is-awake" : "", compact ? "is-compact" : "", className].filter(Boolean).join(" ")}>
      <div className="gx-row">
        <GrowthBadge growth={growth} />
        <span className="gx-label">
          {growth.egg
            ? (growth.awakened ? t("已觉醒") : t("孵化 · {label}", { label }))
            : t("{label} · {level}/{max} 级", { label, level: growth.level, max: growth.maxLevel })}
        </span>
        <b className="gx-count">{growth.awakened && growth.egg ? t("满") : count}</b>
      </div>
      <GrowthBar growth={growth} />
      {line && <small className="gx-next">{line}</small>}
    </div>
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
