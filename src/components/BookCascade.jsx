import React, { useCallback, useEffect, useRef, useState } from "react";
import { BASE_PER_FULL_RETURN } from "../book-engine";
import { Coin, Coins } from "./Coin";
import { CrackBurstGlyph, HourglassGlyph } from "./IslandGlyphs";
import {
  playDiceLucky,
  playDiceUnlucky,
  playGlassShatter,
  playScoreTick,
  playScoreTotal,
} from "../utils/sound";
import { t as translate, tx as translateRuntime } from "../i18n/index.js";
import { useI18n } from "../i18n/react.jsx";
import "../i18n/dict-ui-book.js";
import "../styles/book-stage.css";
import "../styles/book-deck.css";

/* ============================================================================
 * BOOK! CASCADE — Balatro-style left-to-right scoring playback.
 * v4: drives the vault HARVEST replay (底金 × 倍率 = 金币, no cap):
 *   vault base drops onto the scoreboard → cards resolve left → right
 *   (base +16 / mult ×1.45 / retrigger double bounce / crystal shatter burst /
 *   dice) → the total slams down. Skippable via `skip()`.
 * `CascadeLedger` (the old 回本 plate) stays exported for older callers.
 * ========================================================================== */

export const fmtScore = (n) => {
  const v = Number(n) || 0;
  if (Number.isInteger(v)) return String(v);
  return v.toFixed(2).replace(/0+$/, "").replace(/\.$/, "");
};
const fmt = fmtScore;

const DICE_GOOD = new Set(["lucky", "deflected", "preview"]);
const DICE_TEXT = { zero: "大凶", void: "大凶 · 护住", half: "大凶 · 减半", dodged: "大凶 · 闪过" };

/**
 * One popup for one cascade step: { kind, text, retrigger?, good? }.
 * kind ∈ vault | base | minus | mult | xmult | crystal | dice | luck | note
 */
export function stepPopup(step) {
  if (!step) return null;
  const retrigger = step.source === "retrigger";
  const tag = (pop) => ({ ...pop, retrigger, source: step.source });
  if (step.source === "consumed") return tag({ kind: "note", text: translate("被吞噬") });
  if (step.source === "harvest") return tag({ kind: "luck", text: translate("卡包券") });
  if (step.source === "vault") {
    return tag({ kind: "vault", text: `+${fmt(step.vaultAmount ?? step.baseDelta)}` });
  }
  if (step.source === "crystal") {
    return tag({ kind: "crystal", text: `+${fmt(step.burst ?? step.coinDelta)}` });
  }
  if (step.dice) {
    const good = DICE_GOOD.has(step.dice.result);
    const x = step.xmult && step.xmult !== 1 ? step.xmult : step.dice.mult;
    return tag({
      kind: "dice",
      good,
      text: good ? translate("大吉 ×{x}", { x: fmt(x) }) : translate(DICE_TEXT[step.dice.result] || "大凶"),
    });
  }
  if (step.xmult && step.xmult !== 1) {
    const text = `×${fmt(step.xmult)}`;
    if (step.baseDelta) return tag({ kind: "xmult", text: `${step.baseDelta > 0 ? "+" : ""}${fmt(step.baseDelta)}  ${text}` });
    return tag({ kind: "xmult", text });
  }
  if (step.multDelta) {
    const m = translate("{sign}{val} 倍", { sign: step.multDelta > 0 ? "+" : "", val: fmt(step.multDelta) });
    if (step.baseDelta) return tag({ kind: "mult", text: `${step.baseDelta > 0 ? "+" : ""}${fmt(step.baseDelta)}  ${m}` });
    return tag({ kind: "mult", text: m });
  }
  if (step.baseDelta) {
    return tag({ kind: step.baseDelta < 0 ? "minus" : "base", text: `${step.baseDelta > 0 ? "+" : ""}${fmt(step.baseDelta)}` });
  }
  if (step.luckDelta) return tag({ kind: "luck", text: translate("+{n} 运", { n: step.luckDelta }) });
  return tag({ kind: "note", text: translateRuntime(step.label || "") });
}

const IDLE = Object.freeze({
  phase: "idle",
  running: false,
  done: false,
  stepIdx: -1,
  slot: -1,
  popups: {},
  base: null,
  mult: null,
  pulse: null,
  pulseSeq: 0,
  banner: null,
  drops: [],
  burst: 0,
  cracks: {},
  dice: null,
  total: null,
  zeroed: false,
  halved: false,
});

function totalOf(result) {
  if (Number.isFinite(Number(result?.totalCoins))) return Math.max(0, Number(result.totalCoins));
  if (Number.isFinite(Number(result?.deckCoins))) return Math.max(0, Number(result.deckCoins));
  return null;
}

function finalStateOf(result) {
  const steps = Array.isArray(result?.steps) ? result.steps : [];
  const cracks = {};
  let dice = null;
  for (const s of steps) {
    if (s.source === "crystal" && s.slotIndex >= 0) cracks[s.slotIndex] = true;
    if (s.dice) dice = s.dice;
  }
  const outcome = result?.diceOutcome?.result;
  return {
    ...IDLE,
    phase: "landed",
    done: true,
    base: result?.base ?? 0,
    mult: result?.multiplier ?? 1,
    drops: Array.isArray(result?.vaults) ? result.vaults.map((v) => String(v.cardId)) : [],
    burst: Number(result?.crystalBurst) || 0,
    cracks,
    dice: dice || result?.diceOutcome || null,
    total: totalOf(result),
    zeroed: Boolean(result?.zeroed || result?.diceZeroed || outcome === "zero"),
    halved: Boolean(result?.halved || outcome === "half"),
  };
}

function stepDelay(step, i) {
  if (step.source === "vault") return 460;
  if (step.source === "crystal") return 560;
  if (step.dice) return 620;
  const base = Math.max(170, 400 - i * 24); // Balatro rhythm: deliberate, then faster
  return step.source === "retrigger" ? base + 120 : base;
}

function stepSound(step, pop, i) {
  if (step.source === "crystal") return playGlassShatter();
  if (pop?.kind === "dice") return pop.good ? playDiceLucky(step.dice?.streak || 1) : playDiceUnlucky();
  const kind = step.xmult ? "xmult" : step.multDelta ? "mult" : "base";
  return playScoreTick(kind, i);
}

function applyStep(prev, step, i) {
  const pop = stepPopup(step);
  const kind = pop?.kind;
  const pulse =
    kind === "base" || kind === "minus" || kind === "vault"
      ? "base"
      : kind === "mult" || kind === "xmult" || (kind === "dice" && step.xmult)
        ? "mult"
        : kind === "crystal"
          ? "burst"
          : null;
  return {
    ...prev,
    stepIdx: i,
    slot: step.slotIndex,
    base: step.baseAfter ?? prev.base,
    mult: step.multAfter ?? prev.mult,
    pulse,
    pulseSeq: i + 1,
    banner: step.slotIndex < 0 && step.source !== "vault" ? { text: step.label, kind: step.source, seq: i } : prev.banner,
    popups: step.slotIndex >= 0 && pop ? { ...prev.popups, [step.slotIndex]: { ...pop, seq: i } } : prev.popups,
    drops: step.source === "vault" && step.cardId ? [...prev.drops, String(step.cardId)] : prev.drops,
    burst: step.source === "crystal" ? prev.burst + (Number(step.burst ?? step.coinDelta) || 0) : prev.burst,
    cracks: step.source === "crystal" && step.slotIndex >= 0 ? { ...prev.cracks, [step.slotIndex]: true } : prev.cracks,
    dice: step.dice || prev.dice,
  };
}

/**
 * Plays `result.steps` one at a time (a HarvestResult, or an old settlement).
 * Pass a new object to replay. Returns the live tally + per-slot popups and
 * `skip()`: while running it lands the total at once; once landed it ends the
 * hold early. `done` turns true when the total lands; `onDone` fires after
 * `holdMs` (or `skipHoldMs` after a skip).
 */
export function useHarvestCascade(result, { onDone, holdMs = 2600, skipHoldMs = 900 } = {}) {
  const [state, setState] = useState(IDLE);
  const doneRef = useRef(onDone);
  doneRef.current = onDone;
  const ctl = useRef({ skip: null });

  useEffect(() => {
    ctl.current = { skip: null };
    if (!result || !Array.isArray(result.steps)) {
      setState(IDLE);
      return undefined;
    }
    const steps = result.steps;
    const finalState = finalStateOf(result);
    const timers = [];
    const clear = () => {
      timers.forEach(clearTimeout);
      timers.length = 0;
    };
    let phase = "running";

    const end = () => {
      if (phase === "ended") return;
      phase = "ended";
      clear();
      setState((prev) => ({ ...prev, phase: "ended", running: false, done: true, popups: {}, slot: -1 }));
      doneRef.current?.();
    };
    const land = (silent = false) => {
      if (phase !== "running") return;
      phase = "landed";
      setState((prev) => ({ ...prev, ...finalState, popups: prev.popups, banner: prev.banner }));
      if (silent) return;
      const total = finalState.total ?? 0;
      playScoreTotal(result.ratio ?? (total > 0 && !finalState.zeroed ? 1 : 0.4));
    };

    const reduced = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    if (reduced || steps.length === 0) {
      phase = "landed";
      setState(finalState);
      if (!reduced) playScoreTotal(result.ratio ?? 1);
      timers.push(setTimeout(end, reduced ? holdMs : Math.min(holdMs, 1600)));
      ctl.current.skip = end;
      return clear;
    }

    setState({ ...IDLE, phase: "running", running: true, base: 0, mult: 1 });
    let t = 320;
    steps.forEach((step, i) => {
      timers.push(
        setTimeout(() => {
          setState((prev) => applyStep(prev, step, i));
          stepSound(step, stepPopup(step), i);
        }, t),
      );
      t += stepDelay(step, i);
    });
    timers.push(setTimeout(() => land(false), t + 240));
    timers.push(setTimeout(end, t + 240 + holdMs));

    ctl.current.skip = () => {
      if (phase === "running") {
        clear();
        land(false);
        timers.push(setTimeout(end, skipHoldMs));
      } else if (phase === "landed") {
        end();
      }
    };
    return clear;
  }, [result]); // eslint-disable-line react-hooks/exhaustive-deps

  const skip = useCallback(() => ctl.current.skip?.(), []);
  return { ...state, skip };
}

/** Back-compat name (old per-pack settlement); same machinery. */
export function useSettlementCascade(settlement, options = {}) {
  return useHarvestCascade(settlement, options);
}

/* ---------- 底金 × 倍率 = 金币 — the harvest scoreboard ---------- */

/**
 * mode: "preview" (next harvest forecast) | "live" (replay running / landed).
 * drops: [{ cardId, name, amount, thumb }] vault tokens that already landed.
 */
export const HarvestLedger = React.forwardRef(function HarvestLedger(
  {
    mode = "preview",
    base = 0,
    mult = 1,
    total = null,
    ready = true,
    burst = 0,
    pulse = null,
    pulseSeq = 0,
    drops = [],
    zeroed = false,
    halved = false,
    caption = null,
  },
  ref,
) {
  const { t, tx, lang } = useI18n();
  const locale = lang === "ja" ? "ja-JP" : lang === "en" ? "en-US" : "zh-CN";
  const live = mode === "live";
  const landed = live && total != null;
  const b = Math.round((Number(base) || 0) * 10) / 10;
  const m = Math.round((Number(mult) || 0) * 100) / 100;
  const label = caption ? tx(caption) : live ? t("本次开库") : t("下次开库预估");
  const aria = live
    ? landed
      ? t("{label} {total} 金币", { label, total })
      : t("{label}：底金 {base} × 倍率 {mult}", { label, base: fmt(b), mult: fmt(m) })
    : t("下次开库预估 {total} 金币（底金 {base} × 倍率 {mult}）", {
        total: ready ? total ?? 0 : 0,
        base: fmt(b),
        mult: fmt(m),
      });

  return (
    <div
      ref={ref}
      className={[
        "hv-board",
        live ? "is-live" : "is-preview",
        landed ? "is-landed" : "",
        zeroed ? "is-zeroed" : "",
        !live && !ready ? "is-idle" : "",
      ]
        .filter(Boolean)
        .join(" ")}
      role="status"
      aria-live="polite"
      aria-label={aria}
    >
      {live && drops.length > 0 && (
        <div className="hv-drops" aria-hidden="true">
          {drops.map((d, i) => (
            <span key={`${d.cardId}-${i}`} className="hv-drop" style={{ "--i": i }}>
              {d.thumb && <img src={d.thumb} alt="" draggable="false" />}
              <b className="gi-coins">+{fmt(d.amount)}</b>
            </span>
          ))}
        </div>
      )}
      <div className="hv-cells">
        <div
          className={"hv-cell is-base" + (pulse === "base" ? " is-pulse" : "")}
          key={pulse === "base" ? `b${pulseSeq}` : "b"}
        >
          <small>{t("底金")}</small>
          <b>{fmt(b)}</b>
        </div>
        <span className="hv-op" aria-hidden="true">×</span>
        <div
          className={"hv-cell is-mult" + (pulse === "mult" ? " is-pulse" : "")}
          key={pulse === "mult" ? `m${pulseSeq}` : "m"}
        >
          <small>{t("倍率")}</small>
          <b>{fmt(m)}</b>
        </div>
        <span className="hv-op" aria-hidden="true">=</span>
        <div className={"hv-cell is-total" + (landed ? " is-slam" : "")} key={landed ? "t-landed" : "t"}>
          <small>{label}</small>
          {live && !landed ? (
            <b className="hv-pending" aria-hidden="true">
              <i />
              <i />
              <i />
            </b>
          ) : !live && !ready ? (
            <b className="hv-wait">
              <HourglassGlyph size={14} />
              {t("积蓄中")}
            </b>
          ) : (
            <b className="gi-coins">
              <Coin size="md" />
              {Number(total || 0).toLocaleString(locale)}
            </b>
          )}
        </div>
      </div>
      {live && burst > 0 && (
        <span className={"hv-burst" + (pulse === "burst" ? " is-pulse" : "")} key={pulse === "burst" ? `c${pulseSeq}` : "c"}>
          <CrackBurstGlyph size={14} />
          {t("晶脆")} <Coins value={burst} sign="+" />
        </span>
      )}
      {landed && (zeroed || halved) && <span className="hv-flag">{zeroed ? t("大凶 · 本次归零") : t("大凶 · 减半")}</span>}
    </div>
  );
});

/** 基数 × 倍率 = 回本 — the old per-pack plate (kept for older callers). */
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
  const { t, tx } = useI18n();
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
        <small>{t("基数")}</small>
        <b>{fmt(Math.round(b * 10) / 10)}</b>
      </div>
      <span className="bkl-op" aria-hidden="true">×</span>
      <div className={"bkl-cell is-mult" + (pulse === "mult" ? " is-pulse" : "")} key={pulse === "mult" ? `m${m}` : "m"}>
        <small>{t("倍率")}</small>
        <b>{fmt(Math.round(m * 100) / 100)}</b>
      </div>
      <span className="bkl-op" aria-hidden="true">=</span>
      <div className="bkl-cell is-total">
        <small>{caption ? tx(caption) : t("回本")}</small>
        <b>
          {zeroed ? "0" : pct}
          <i>%</i>
        </b>
        {(coins != null || listPrice != null) && !running && (
          <em>
            {coins != null ? (
              <Coins value={coins} sign="+" />
            ) : (
              <>{t("约")} <Coins value={Math.round(liveRatio * listPrice)} /></>
            )}
            {listPrice != null && coins == null ? <> / <Coins value={listPrice} /> {t("包")}</> : null}
          </em>
        )}
        {!running && (capped || softened) && <span className="bkl-flag">{capped ? t("已达上限") : t("超出部分减半")}</span>}
      </div>
    </div>
  );
}
