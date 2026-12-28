import React, { useCallback, useEffect, useRef, useState } from "react";
import CardFace from "./CardFace";
import CardImage from "./CardImage";
import { Coin } from "./Coin";
import { GrowthSproutGlyph } from "./IslandGlyphs";
import { GROWTH_RULES } from "../domain/card-growth.ts";
import { playClick, playGainMaterialize, playHoverTick } from "../utils/sound";
import { useI18n } from "../i18n/react.jsx";
import { growthReportView, dismissGrowthBatch } from "./growth-report-navigation.js";
import "../i18n/dict-ui-book.js";
import "../styles/growth-report.css";

/* ============================================================================
 * 成长播报 — card EXP / level-up popup (Book! edition).
 *
 *   <GrowthReport entries={GrowthEntry[]} byId guide onClose />
 *     First-time guide, then one receipt. Tap a row for optional details.
 *   <GrowthToast entries byId onDone />  quiet gains (no level-up, not a pack)
 *   <GrowthRules compact />               the rules card (guide + inspector)
 *
 * Entries come from src/domain/card-growth.ts (segments per level crossed,
 * effect numbers at old vs new level). Bars animate segment by segment: fill
 * → burst + level tick → restart from 0 → settle.
 * ========================================================================== */

const prefersReducedMotion = () =>
  typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;

// Growth is a receipt, not a waiting room. Keep the fill / level-up rhythm,
// but let a multi-card batch reach its readable result quickly.
const GROWTH_SEGMENT_BASE_MS = 180;
const GROWTH_SEGMENT_SCALE_MS = 320;
const GROWTH_LEVEL_HOLD_MS = 240;

function Sparkle({ className = "", style }) {
  return (
    <svg className={"gr-spark " + className} style={style} viewBox="0 0 24 24" aria-hidden="true">
      <path d="M12 0 14.6 9.4 24 12 14.6 14.6 12 24 9.4 14.6 0 12 9.4 9.4Z" fill="currentColor" />
    </svg>
  );
}

/** Plays `segments` one by one; returns the bar width, shown level and a pop counter. */
function useGrowthBar(entry, { delay = 0, onLevelUp, onDone } = {}) {
  const segs = entry?.segments?.length ? entry.segments : [{ level: 1, from: 0, to: 0, levelUp: false }];
  const [state, setState] = useState(() => ({
    level: segs[0].level,
    width: segs[0]?.from ?? 0,
    animate: false,
    pops: 0,
    done: false,
  }));
  const cb = useRef({ onLevelUp, onDone });
  cb.current = { onLevelUp, onDone };

  useEffect(() => {
    const timers = [];
    const later = (fn, ms) => timers.push(window.setTimeout(fn, ms));
    if (prefersReducedMotion()) {
      const last = segs[segs.length - 1];
      setState({ level: last.level, width: last.to, animate: false, pops: entry ? entry.toLevel - entry.fromLevel : 0, done: true });
      if (entry?.leveledUp) cb.current.onLevelUp?.(entry.toLevel);
      cb.current.onDone?.();
      return () => {};
    }
    let t = delay;
    segs.forEach((seg, i) => {
      const dur = Math.round(GROWTH_SEGMENT_BASE_MS + GROWTH_SEGMENT_SCALE_MS * Math.max(0.08, seg.to - seg.from));
      later(() => setState((s) => ({ ...s, level: seg.level, width: seg.from, animate: false })), t);
      later(() => {
        setState((s) => ({ ...s, width: seg.to, animate: true }));
        playHoverTick();
      }, t + 40);
      t += 40 + dur;
      if (seg.levelUp) {
        const nextLevel = seg.level + 1;
        later(() => {
          setState((s) => ({ ...s, level: nextLevel, pops: s.pops + 1 }));
          playGainMaterialize();
          cb.current.onLevelUp?.(nextLevel);
        }, t);
        t += GROWTH_LEVEL_HOLD_MS;
      }
      if (i === segs.length - 1) {
        later(() => {
          setState((s) => ({ ...s, done: true }));
          cb.current.onDone?.();
        }, t);
      }
    });
    return () => timers.forEach((id) => window.clearTimeout(id));
    // The entry object is stable for the life of a page.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [entry]);

  return state;
}

function LevelPips({ level, max, popKey }) {
  return (
    <span className="gr-pips" aria-label={`Lv.${level} / ${max}`}>
      {Array.from({ length: max }, (_, i) => (
        <i key={i} className={i < level ? "is-on" + (i === level - 1 && popKey ? " is-new" : "") : ""} />
      ))}
    </span>
  );
}

function ExpBar({ entry, bar, big = false }) {
  const last = entry.segments[entry.segments.length - 1];
  const showMax = bar.done && entry.maxed;
  const counter = showMax
    ? "MAX"
    : bar.done && entry.stepNeed
      ? `${entry.stepCopies}/${entry.stepNeed}`
      : "";
  return (
    <span className={"gr-bar" + (big ? " is-big" : "") + (showMax ? " is-max" : "")}>
      <span key={bar.pops} className={"gr-bar-lv" + (bar.pops ? " is-pop" : "")}>
        Lv.<b>{bar.level}</b>
      </span>
      <span className="gr-bar-track">
        <span
          className={"gr-bar-fill" + (bar.animate ? " is-anim" : "")}
          style={{ width: `${Math.round((bar.width ?? last.to) * 100)}%` }}
        />
        <span className="gr-bar-shine" aria-hidden="true" />
        {bar.pops > 0 && <span key={"f" + bar.pops} className="gr-bar-flash" aria-hidden="true" />}
      </span>
      <span className="gr-bar-count">{counter}</span>
    </span>
  );
}

function StatChange({ stat }) {
  const { tx } = useI18n();
  if (!stat) return null;
  const val = (v) =>
    stat.unit === "coin" ? (
      <>
        <Coin size="xs" />
        {v}
      </>
    ) : (
      v
    );
  return (
    <div className="gr-stat">
      <span className="gr-stat-label">{tx(stat.label)}</span>
      <span className="gr-stat-from">{val(stat.from)}</span>
      <svg className="gr-stat-arrow" viewBox="0 0 24 12" aria-hidden="true">
        <path d="M1 6h18M15 1.5 21 6l-6 4.5" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
      <span className="gr-stat-to">{val(stat.to)}</span>
    </div>
  );
}

/* ----------------------------- rules card ------------------------------ */

const RULE_TONES = { sun: "var(--sun)", pink: "var(--pink)", sea: "var(--sea)" };

function RuleIcon({ kind }) {
  if (kind === "dup") {
    return (
      <svg viewBox="0 0 32 32" aria-hidden="true">
        <rect x="4" y="7" width="15" height="20" rx="2.5" fill="var(--paper)" stroke="var(--ink-900)" strokeWidth="2" transform="rotate(-8 11 17)" />
        <rect x="12" y="5" width="15" height="20" rx="2.5" fill="var(--sun)" stroke="var(--ink-900)" strokeWidth="2" transform="rotate(7 19 15)" />
        <path d="M19.5 11v8M15.5 15h8" stroke="var(--ink-900)" strokeWidth="2.4" strokeLinecap="round" transform="rotate(7 19 15)" />
      </svg>
    );
  }
  if (kind === "alt") {
    return (
      <svg viewBox="0 0 32 32" aria-hidden="true">
        <rect x="8" y="4" width="17" height="24" rx="2.5" fill="var(--pink)" stroke="var(--ink-900)" strokeWidth="2" />
        <path d="M16.5 9 18 14.5 23.5 16 18 17.5 16.5 23 15 17.5 9.5 16 15 14.5Z" fill="var(--paper)" stroke="var(--ink-900)" strokeWidth="1.2" />
      </svg>
    );
  }
  return (
    <svg viewBox="0 0 32 32" aria-hidden="true">
      <rect x="5" y="7" width="22" height="18" rx="3" fill="var(--sea)" stroke="var(--ink-900)" strokeWidth="2" />
      <path d="M5.5 9.5 16 17l10.5-7.5" fill="none" stroke="var(--ink-900)" strokeWidth="2" strokeLinejoin="round" />
      <circle cx="25" cy="8" r="5" fill="var(--sun)" stroke="var(--ink-900)" strokeWidth="1.8" />
      <path d="M25 5.6v4.8M22.6 8h4.8" stroke="var(--ink-900)" strokeWidth="1.8" strokeLinecap="round" />
    </svg>
  );
}

const LADDER = [
  { from: 1, need: 1 },
  { from: 2, need: 2 },
  { from: 3, need: 5 },
  { from: 4, need: 10 },
];

export function GrowthRules({ compact = false }) {
  const { t, tx } = useI18n();
  return (
    <div className={"gr-rules" + (compact ? " is-compact" : "")}>
      <ol className="gr-rule-steps">
        {GROWTH_RULES.steps.map((s, i) => (
          <li key={s.key} style={{ "--tone": RULE_TONES[s.tone], "--i": i }}>
            <span className="gr-rule-icon">
              <RuleIcon kind={s.key} />
            </span>
            <span className="gr-rule-text">
              <b>{tx(s.title)}</b>
              <small>{tx(s.detail)}</small>
            </span>
          </li>
        ))}
      </ol>
      <div className="gr-ladder" aria-label={tx(GROWTH_RULES.ladder)}>
        {LADDER.map((step, i) => (
          <React.Fragment key={step.from}>
            <span className="gr-ladder-lv">Lv.{step.from}</span>
            <span className="gr-ladder-need" style={{ "--i": i }}>
              <i>{step.need}</i>
              <small>{t("经验")}</small>
            </span>
          </React.Fragment>
        ))}
        <span className="gr-ladder-lv is-top">Lv.5</span>
      </div>
      <p className="gr-rule-note">
        <GrowthSproutGlyph size={14} /> {tx(GROWTH_RULES.payoff)}
      </p>
      <p className="gr-rule-note is-quiet">
        <Coin size="xs" /> {tx(GROWTH_RULES.overflow)}
      </p>
    </div>
  );
}

/* ------------------------------ pages ---------------------------------- */

function BatchSkipButton({ onSkip }) {
  const { t } = useI18n();
  return (
    <button type="button" className="gr-btn gr-skip-btn" onClick={onSkip}>
      {t("略过整批升级")}
    </button>
  );
}

function GuidePage({ onNext, onSkip, entry, byId }) {
  const { t } = useI18n();
  const card = entry ? byId?.get(entry.cardId) : null;
  return (
    <div className="gr-page gr-guide">
      <div className="gr-guide-hero" aria-hidden="true">
        <span className="gr-guide-card is-a">{card ? <CardImage card={card} variant="normal" thumbnail className="gr-guide-art" /> : null}</span>
        <span className="gr-guide-card is-b">{card ? <CardImage card={card} variant="normal" thumbnail className="gr-guide-art" /> : null}</span>
        <span className="gr-guide-plus">EXP +1</span>
        <Sparkle className="s1" />
        <Sparkle className="s2" />
      </div>
      <p className="gr-eyebrow">{t("新机制 · 卡牌成长")}</p>
      <h2 className="gr-title">{t("第一次获得经验！")}</h2>
      <p className="gr-lede">{t("卡牌会靠经验升级，等级越高主效果越强。经验从这些地方来：")}</p>
      <GrowthRules />
      <div className="gr-page-actions">
        <button type="button" className="gr-btn is-sun" onClick={onNext} autoFocus>
          {t("明白了，看看成长")}
        </button>
        <BatchSkipButton onSkip={onSkip} />
      </div>
    </div>
  );
}

function SummaryRow({ entry, byId, index, onInspect }) {
  const { t, tx, cardNameById } = useI18n();
  const card = byId?.get(entry.cardId);
  const displayName = card?.name || cardNameById(entry.cardId, entry.name);
  // A large batch should show its final numbers immediately. Only the
  // optional spotlight plays every level and its associated sound.
  const bar = {
    level: entry.toLevel, width: entry.segments.at(-1)?.to ?? 0,
    done: true, pops: entry.leveledUp ? 1 : 0,
  };
  return (
    <li className={"gr-row" + (entry.leveledUp ? " is-level" : "") + (bar.pops ? " has-popped" : "")} style={{ "--i": index }}>
      <button
        type="button"
        className="gr-row-button"
        onClick={() => onInspect?.(entry)}
        aria-label={t("查看 {name} 的升级变化", { name: displayName })}
      >
        <span className="gr-row-thumb">
          {card && <CardImage card={card} variant="normal" thumbnail className="gr-row-art" />}
        </span>
        <span className="gr-row-main">
          <span className="gr-row-head">
            <b className="gr-row-name">{displayName}</b>
            <span className="gr-exp-chip">EXP +{entry.gain}</span>
            {entry.source && <small className="gr-row-src">{tx(entry.source)}</small>}
          </span>
          <ExpBar entry={entry} bar={bar} />
        </span>
        {entry.leveledUp && <span className="gr-row-up">Lv.{entry.fromLevel} → {entry.toLevel}</span>}
      </button>
    </li>
  );
}

function SummaryPage({ entries, byId, onSkip, onInspect }) {
  const { t } = useI18n();
  const ups = entries.filter((e) => e.leveledUp).length;
  useEffect(() => {
    if (ups) playGainMaterialize();
  }, [ups]);
  return (
    <div className="gr-page gr-summary">
      <p className="gr-eyebrow">
        <GrowthSproutGlyph size={14} /> {t("成长播报")}
      </p>
      <h2 className="gr-title">{ups > 0 ? t("{n} 张卡牌升级了！", { n: ups }) : t("{n} 张卡牌获得经验", { n: entries.length })}</h2>
      <p className="gr-summary-hint">{t("点卡牌查看成长详情")}</p>
      <ul className="gr-rows">
        {entries.map((e, i) => (
          <SummaryRow key={e.cardId} entry={e} byId={byId} index={i} onInspect={onInspect} />
        ))}
      </ul>
      <div className="gr-page-actions">
        <button type="button" className="gr-btn is-sun" onClick={onSkip}>
          {t("全部收下")}
        </button>
      </div>
    </div>
  );
}

function SpotlightPage({ entry, byId, onBack, onSkip, position }) {
  const { t, tx, cardNameById } = useI18n();
  const card = byId?.get(entry.cardId);
  const displayName = card?.name || cardNameById(entry.cardId, entry.name);
  const [lit, setLit] = useState(false);
  const [settled, setSettled] = useState(false);
  const bar = useGrowthBar(entry, {
    delay: 260,
    onLevelUp: () => setLit(true),
    onDone: () => setSettled(true),
  });
  const celebrate = entry.leveledUp && lit;
  return (
    <div className={"gr-page gr-spot" + (celebrate ? " is-lit" : "") + (settled ? " is-settled" : "")}>
      {position && <span className="gr-spot-pos">{position}</span>}
      <div className="gr-spot-stage">
        <span className="gr-rays" aria-hidden="true" />
        <span className="gr-ring" aria-hidden="true" key={"r" + bar.pops} />
        {celebrate &&
          Array.from({ length: 10 }, (_, i) => (
            <Sparkle key={"c" + bar.pops + "-" + i} className="gr-confetti" style={{ "--a": `${i * 36 + 8}deg`, "--d": `${70 + (i % 3) * 22}px`, "--t": `${i * 30}ms` }} />
          ))}
        <div className="gr-spot-card" key={"k" + bar.pops}>
          {card && <CardFace card={card} variant="normal" lite compact thumbnail />}
        </div>
        {celebrate && <span className="gr-shout" key={"s" + bar.pops}>LEVEL UP!</span>}
      </div>

      <h2 className="gr-spot-name">{displayName}</h2>
      <div className="gr-spot-level">
        <span className="gr-lv-roll" key={bar.level}>
          Lv.<b>{bar.level}</b>
        </span>
        <LevelPips level={bar.level} max={entry.maxLevel} popKey={bar.pops} />
        <span className="gr-exp-chip is-big">EXP +{entry.gain}</span>
      </div>
      <ExpBar entry={entry} bar={bar} big />
      {entry.source && <p className="gr-spot-src">{t("来自 {source}", { source: tx(entry.source) })}</p>}

      <div className={"gr-effect" + (settled ? " is-in" : "")}>
        {entry.leveledUp ? (
          <>
            <p className="gr-effect-title">
              <Sparkle className="gr-effect-spark" /> {t("主效果提升 · Lv.{from} → Lv.{to}", { from: entry.fromLevel, to: entry.toLevel })}
            </p>
            <StatChange stat={entry.stat} />
            {entry.stat ? (
              <p className="gr-effect-line">{tx(entry.effectAfter)}</p>
            ) : (
              <p className="gr-effect-actual">
                <b>{t("实际效果")}</b>
                <span>{tx(entry.effectAfter)}</span>
              </p>
            )}
            {!entry.stat && (
              <p className="gr-effect-hint">
                {entry.effectBefore === entry.effectAfter
                  ? t("这次升级不改动固定规则，实际效果如上")
                  : t("升级后的实际规则如上，可在卡牌详情继续查看增益关系")}
              </p>
            )}
          </>
        ) : (
          <>
            <p className="gr-effect-title">{t("离下一级还差 {n} 点经验", { n: entry.toNext ?? 0 })}</p>
            <p className="gr-effect-line">{tx(entry.effectAfter)}</p>
          </>
        )}
        {entry.maxed && <p className="gr-effect-max">{t("已满级 · 之后再抽到同名卡会自动换成金币")}</p>}
      </div>

      <div className="gr-page-actions">
        <button type="button" className="gr-btn is-sun" onClick={onSkip}>
          {position ? t("全部收下") : t("收下")}
        </button>
        {position && (
          <button type="button" className="gr-btn gr-skip-btn" onClick={onBack}>
            {t("返回汇总")}
          </button>
        )}
      </div>
    </div>
  );
}

/* ----------------------------- overlay --------------------------------- */

export default function GrowthReport({ entries = [], byId, guide = false, onGuideSeen, onClose }) {
  const { t } = useI18n();
  const [showGuide, setShowGuide] = useState(guide);
  const [selectedId, setSelectedId] = useState(null);
  const page = growthReportView(entries, showGuide, selectedId);
  const skipBatch = useCallback(() => {
    playClick();
    dismissGrowthBatch(page, { onGuideSeen, onClose });
  }, [page, onGuideSeen, onClose]);

  useEffect(() => {
    const onKey = (e) => {
      if (e.key === "Escape") skipBatch();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [skipBatch]);

  if (!page) return null;
  const finishGuide = () => {
    playClick();
    onGuideSeen?.();
    setShowGuide(false);
  };
  const select = (entry) => {
    playClick();
    setSelectedId(entry?.cardId ?? null);
  };
  return (
    <div className="gr-scrim" role="presentation">
      <section className={"gr-sheet is-" + page.kind} role="dialog" aria-modal="true" aria-label={t("成长播报")}>
        <span className="gr-sheet-pattern" aria-hidden="true" />
        {page.kind === "guide" && <GuidePage onNext={finishGuide} onSkip={skipBatch} entry={entries[0]} byId={byId} />}
        {!showGuide && entries.length > 1 && (
          <div hidden={page.kind !== "summary"}>
            <SummaryPage entries={entries} byId={byId} onSkip={skipBatch} onInspect={select} />
          </div>
        )}
        {page.kind === "spot" && (
          <SpotlightPage entry={page.entry} byId={byId} onBack={() => select(null)} onSkip={skipBatch} position={page.position} />
        )}
      </section>
    </div>
  );
}

/** Quiet gain: a top sticker with a live bar, auto-dismisses. */
export function GrowthToast({ entries = [], byId, onDone }) {
  const { t, tx, cardNameById } = useI18n();
  const entry = entries[0];
  const card = entry ? byId?.get(entry.cardId) : null;
  const bar = useGrowthBar(entry, { delay: 180 });
  useEffect(() => {
    const id = window.setTimeout(() => onDone?.(), 3200);
    return () => window.clearTimeout(id);
  }, [onDone]);
  if (!entry) return null;
  const displayName = card?.name || cardNameById(entry.cardId, entry.name);
  return (
    <div className="gr-toast" role="status" onClick={onDone}>
      <span className="gr-row-thumb is-sm">{card && <CardImage card={card} variant="normal" thumbnail className="gr-row-art" />}</span>
      <span className="gr-row-main">
        <span className="gr-row-head">
          <b className="gr-row-name">{displayName}</b>
          <span className="gr-exp-chip">EXP +{entry.gain}</span>
          {entries.length > 1 ? (
            <small className="gr-row-src">{t("等 {n} 张", { n: entries.length })}</small>
          ) : (
            entry.source && <small className="gr-row-src">{tx(entry.source)}</small>
          )}
        </span>
        <ExpBar entry={entry} bar={bar} />
      </span>
    </div>
  );
}
