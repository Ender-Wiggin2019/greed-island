import React, { useEffect, useRef, useState } from "react";
import { BASE_PER_FULL_RETURN } from "../book-engine";
import { Coins } from "./Coin";
import { playGlassShatter, playScoreTick, playScoreTotal } from "../utils/sound";
import "../styles/book-stage.css";

/* ============================================================================
 * BOOK! CASCADE — Balatro-style left-to-right scoring playback.
 * The ledger is the one place where exact numbers live: 基数 × 倍率 = 回本.
 * Affix wording stays fuzzy; the score itself stays honest.
 * ============================================================================ */

const fmt = (n) => {
  const v = Number(n) || 0;
  if (Number.isInteger(v)) return String(v);
  return v.toFixed(2).replace(/0+$/, "").replace(/\.$/, "");
};

export function stepPopup(step) {
  if (!step) return null;
  if (step.source === "consumed") return { kind: "note", text: "被吞噬" };
  if (step.source === "harvest") return { kind: "luck", text: "卡包券" };
  if (step.xmult && step.xmult !== 1) {
    const text = `×${fmt(step.xmult)}`;
    if (step.baseDelta) return { kind: "xmult", text: `${step.baseDelta > 0 ? "+" : ""}${fmt(step.baseDelta)}  ${text}` };
    return { kind: "xmult", text };
  }
  if (step.multDelta) {
    const m = `${step.multDelta > 0 ? "+" : ""}${fmt(step.multDelta)} 倍`;
    if (step.baseDelta) return { kind: "mult", text: `${step.baseDelta > 0 ? "+" : ""}${fmt(step.baseDelta)}  ${m}` };
    return { kind: "mult", text: m };
  }
  if (step.baseDelta) return { kind: step.baseDelta < 0 ? "minus" : "base", text: `${step.baseDelta > 0 ? "+" : ""}${fmt(step.baseDelta)}` };
  if (step.luckDelta) return { kind: "luck", text: `+${step.luckDelta} 运` };
  return { kind: "note", text: step.label || "" };
}

const IDLE = { running: false, done: false, stepIdx: -1, slot: -1, popups: {}, base: null, mult: null, pulse: null, banner: null };

/**
 * Plays `settlement.steps` one at a time. Pass a new settlement object to
 * replay. Returns the live tally for the ledger plus per-slot popups.
 */
export function useSettlementCascade(settlement, { onDone, holdMs = 2400 } = {}) {
  const [state, setState] = useState(IDLE);
  const doneRef = useRef(onDone);
  doneRef.current = onDone;

  useEffect(() => {
    if (!settlement || !Array.isArray(settlement.steps)) {
      setState(IDLE);
      return undefined;
    }
    const steps = settlement.steps;
    const finalState = {
      ...IDLE,
      done: true,
      base: settlement.base,
      mult: settlement.multiplier,
    };
    const reduced = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    if (reduced || steps.length === 0) {
      setState(finalState);
      const t = setTimeout(() => doneRef.current?.(), reduced ? holdMs : 1200);
      return () => clearTimeout(t);
    }

    const timers = [];
    setState({ ...IDLE, running: true, base: 0, mult: 1 });
    let t = 320;
    steps.forEach((step, i) => {
      timers.push(
        setTimeout(() => {
          const pop = stepPopup(step);
          setState((prev) => ({
            ...prev,
            stepIdx: i,
            slot: step.slotIndex,
            base: step.baseAfter,
            mult: step.multAfter,
            pulse: pop?.kind === "base" || pop?.kind === "minus" ? "base" : pop?.kind === "mult" || pop?.kind === "xmult" ? "mult" : null,
            banner: step.slotIndex < 0 ? { text: step.label, kind: step.source, seq: i } : prev.banner,
            popups:
              step.slotIndex >= 0 && pop
                ? { ...prev.popups, [step.slotIndex]: { ...pop, seq: i } }
                : prev.popups,
          }));
          const kind = step.xmult ? "xmult" : step.multDelta ? "mult" : "base";
          playScoreTick(kind, i);
        }, t),
      );
      // Balatro rhythm: starts deliberate, accelerates as the chain grows
      t += Math.max(150, 380 - i * 26);
    });
    timers.push(
      setTimeout(() => {
        setState((prev) => ({ ...prev, ...finalState, popups: prev.popups, banner: prev.banner }));
        playScoreTotal(settlement.ratio);
        if (settlement.shattered?.length) setTimeout(playGlassShatter, 360);
      }, t + 260),
    );
    timers.push(
      setTimeout(() => {
        setState((prev) => ({ ...prev, popups: {}, slot: -1 }));
        doneRef.current?.();
      }, t + 260 + holdMs),
    );
    return () => timers.forEach(clearTimeout);
  }, [settlement]); // eslint-disable-line react-hooks/exhaustive-deps

  return state;
}

/** 基数 × 倍率 = 回本 — the scoring plate. */
export function CascadeLedger({
  base,
  mult,
  ratio = null,
  coins = null,
  listPrice = null,
  pulse = null,
  running = false,
  done = false,
  softened = false,
  capped = false,
  zeroed = false,
  compact = false,
  caption = null,
}) {
  const b = Number(base) || 0;
  const m = Number(mult) || 0;
  const liveRatio = ratio != null && !running ? ratio : (b * m) / BASE_PER_FULL_RETURN;
  const pct = Math.round(liveRatio * 100);
  return (
    <div
      className={[
        "bk-ledger",
        compact ? "is-compact" : "",
        running ? "is-running" : "",
        done ? "is-done" : "",
        pct >= 100 ? "is-profit" : "",
        zeroed ? "is-zeroed" : "",
      ]
        .filter(Boolean)
        .join(" ")}
      aria-live="polite"
    >
      <div className={"bkl-cell is-base" + (pulse === "base" ? " is-pulse" : "")} key={pulse === "base" ? `b${b}` : "b"}>
        <small>基数</small>
        <b>{fmt(Math.round(b * 10) / 10)}</b>
      </div>
      <span className="bkl-op" aria-hidden="true">×</span>
      <div className={"bkl-cell is-mult" + (pulse === "mult" ? " is-pulse" : "")} key={pulse === "mult" ? `m${m}` : "m"}>
        <small>倍率</small>
        <b>{fmt(Math.round(m * 100) / 100)}</b>
      </div>
      <span className="bkl-op" aria-hidden="true">=</span>
      <div className="bkl-cell is-total">
        <small>{caption || "回本"}</small>
        <b>
          {zeroed ? "0" : pct}
          <i>%</i>
        </b>
        {(coins != null || listPrice != null) && !running && (
          <em>
            {coins != null ? (
              <Coins value={coins} sign="+" />
            ) : (
              <>约 <Coins value={Math.round(liveRatio * listPrice)} /></>
            )}
            {listPrice != null && coins == null ? <> / <Coins value={listPrice} /> 包</> : null}
          </em>
        )}
        {!running && (capped || softened) && <span className="bkl-flag">{capped ? "已达上限" : "超出部分减半"}</span>}
      </div>
    </div>
  );
}
