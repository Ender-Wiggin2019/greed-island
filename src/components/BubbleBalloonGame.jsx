import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Coin } from "./Coin";
import { useI18n } from "../i18n/react.jsx";
import { computeBubbleBalloonPayout } from "../domain/widgets-engine.ts";
import { prefersReducedMotion } from "../utils/coin-fx";
import {
  playBubbleMistake,
  playBubblePop,
  playCoinScatter,
  playDiceChargeTick,
  playReflectExplosion,
} from "../utils/sound";
import "../styles/bubble-balloon.css";

const SCATTER_VECTORS = [
  { dx: -64, dy: -46, rot: -140, delay: 0 },
  { dx: 62, dy: -44, rot: 135, delay: 25 },
  { dx: -76, dy: 8, rot: -180, delay: 50 },
  { dx: 74, dy: 10, rot: 175, delay: 35 },
  { dx: -44, dy: -66, rot: -95, delay: 60 },
  { dx: 46, dy: -64, rot: 110, delay: 40 },
  { dx: -52, dy: 42, rot: -120, delay: 75 },
  { dx: 54, dy: 40, rot: 130, delay: 55 },
  { dx: -16, dy: -72, rot: -70, delay: 15 },
  { dx: 18, dy: -70, rot: 85, delay: 45 },
  { dx: -26, dy: 52, rot: -150, delay: 80 },
  { dx: 28, dy: 50, rot: 145, delay: 65 },
];

const SHARD_VECTORS = [
  { dx: -54, dy: -36, rot: -110 },
  { dx: 56, dy: -32, rot: 120 },
  { dx: -62, dy: 24, rot: -155 },
  { dx: 58, dy: 26, rot: 145 },
  { dx: 0, dy: -62, rot: 45 },
  { dx: -18, dy: 56, rot: -85 },
];

function rollBurstThreshold(color) {
  if (color === "red") {
    return 0.88 + Math.random() * 0.085; // 88%..96.5% (noticeably tougher!)
  }
  return 0.74 + Math.random() * 0.135; // 74%..87.5%
}

function formatRipenTime(ms) {
  const sec = Math.max(1, Math.ceil(ms / 1000));
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${m}:${String(s).padStart(2, "0")}`;
}

function pressureZoneOf(p, color) {
  const warnAt = color === "red" ? 0.72 : 0.62;
  const dangerAt = color === "red" ? 0.84 : 0.72;
  if (p >= dangerAt) return "danger";
  if (p >= warnAt) return "amber";
  if (p >= 0.42) return "sun";
  return "sea";
}

/**
 * Shared 60fps Balloon-Inflation ("气球蓄力") interactive component for 585 泡泡马.
 *
 * State machine:
 *   "idle" -> "inflating" <-> "paused" -> ("cashed_out" | "popped")
 *
 * Supports:
 * - Press & hold (mouse / touch / Spacebar) >= 180ms then release to immediately cash out & scatter coins
 * - Quick tap (< 180ms) pumps +18% into "paused" so cautious clickers / trackpad users can pump or stop safely
 * - Live White -> Red ripening timer when mounted in Book! workbench
 */
export default function BubbleBalloonGame({
  mode = "workbench",
  bubbleColor: initialColor = "white",
  ready = true,
  busy = false,
  coinMult = 1,
  ripenRemainingMs = 0,
  ripenTotalMs = 120_000,
  dragonTempered = false,
  cooldownText = "",
  attempt = 1,
  retryCost = 3,
  onComplete,
}) {
  const { t } = useI18n();
  const [liveColor, setLiveColor] = useState(initialColor === "red" ? "red" : "white");
  const [ripenLeftMs, setRipenLeftMs] = useState(Math.max(0, Number(ripenRemainingMs) || 0));
  const [phase, setPhase] = useState("idle"); // idle | inflating | paused | cashed_out | popped
  const [pressure, setPressure] = useState(0);
  const [resultStamp, setResultStamp] = useState(null);

  const stageRef = useRef(null);
  const phaseRef = useRef("idle");
  const pressureRef = useRef(0);
  const thresholdRef = useRef(rollBurstThreshold(initialColor === "red" ? "red" : "white"));
  const holdStartRef = useRef(0);
  const rafRef = useRef(0);
  const lastFrameRef = useRef(0);
  const lastTickBucketRef = useRef(-1);
  const finishTimerRef = useRef(0);
  const submittedRef = useRef(false);

  phaseRef.current = phase;
  pressureRef.current = pressure;

  // Sync incoming color & ripening timer from server view when idle
  useEffect(() => {
    const nextColor = initialColor === "red" ? "red" : "white";
    if (phaseRef.current === "idle") {
      setLiveColor(nextColor);
      thresholdRef.current = rollBurstThreshold(nextColor);
      setRipenLeftMs(nextColor === "red" ? 0 : Math.max(0, Number(ripenRemainingMs) || 0));
    }
  }, [initialColor, ripenRemainingMs]);

  // Live 1-second White -> Red ripening countdown while idle in workbench
  useEffect(() => {
    if (mode !== "workbench" || !ready || liveColor === "red" || phase !== "idle" || ripenLeftMs <= 0) {
      return undefined;
    }
    const deadline = Date.now() + ripenLeftMs;
    const id = window.setInterval(() => {
      const rem = Math.max(0, deadline - Date.now());
      setRipenLeftMs(rem);
      if (rem <= 0) {
        setLiveColor("red");
        thresholdRef.current = rollBurstThreshold("red");
      }
    }, 500);
    return () => window.clearInterval(id);
  }, [liveColor, mode, phase, ready, ripenLeftMs]);

  // Cleanup timers & RAF on unmount
  useEffect(() => {
    return () => {
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
      if (finishTimerRef.current) clearTimeout(finishTimerRef.current);
    };
  }, []);

  const safeMult = Math.max(0.5, Number(coinMult) || 1);
  const livePayout = useMemo(() => {
    const p = Math.max(0.08, pressure);
    const raw = computeBubbleBalloonPayout({ bubbleColor: liveColor, pressure: p, popped: false });
    return {
      ...raw,
      coins: Math.round(raw.baseCoins * safeMult),
    };
  }, [liveColor, pressure, safeMult]);

  const minCoins = Math.round((liveColor === "red" ? 16 : 12) * safeMult);
  const maxCoins = Math.round((liveColor === "red" ? 42 : 30) * safeMult);
  const popCoins = Math.round((liveColor === "red" ? 14 : 10) * safeMult);

  const finalize = useCallback(
    (popped, finalPressure) => {
      if (submittedRef.current) return;
      submittedRef.current = true;
      if (rafRef.current) {
        cancelAnimationFrame(rafRef.current);
        rafRef.current = 0;
      }
      const clampedP = Math.max(0.08, Math.min(1, finalPressure));
      const payout = computeBubbleBalloonPayout({
        bubbleColor: liveColor,
        pressure: clampedP,
        popped,
      });
      const isEventFail = mode === "event" && popped;
      const coins = isEventFail ? 0 : Math.round(payout.baseCoins * safeMult);
      setPressure(clampedP);
      setPhase(popped ? "popped" : "cashed_out");
      setResultStamp({
        popped,
        coins,
        isEventFail,
        label: isEventFail
          ? t("啪！充过头爆啦")
          : popped
            ? t("啪！爆泡抢收")
            : clampedP >= 0.78
              ? t("极限悬停 · 撒落金币")
              : clampedP >= 0.5
                ? t("饱满停手 · 撒落金币")
                : t("稳健落袋 · 撒落金币"),
      });

      if (popped) {
        playReflectExplosion();
        playBubbleMistake();
        if (!isEventFail) playCoinScatter();
      } else {
        playBubblePop(liveColor, 2);
        playCoinScatter();
      }

      const waitMs = prefersReducedMotion() ? 180 : popped ? 780 : 700;
      finishTimerRef.current = window.setTimeout(() => {
        onComplete?.(
          {
            pressure: Number(clampedP.toFixed(3)),
            popped,
            bubbleColor: liveColor,
            coins,
          },
          stageRef.current,
        );
      }, waitMs);
    },
    [liveColor, mode, onComplete, safeMult, t],
  );

  const stepFrame = useCallback(
    (ts) => {
      if (phaseRef.current !== "inflating") return;
      if (!lastFrameRef.current) lastFrameRef.current = ts;
      const dt = Math.min(0.05, Math.max(0, (ts - lastFrameRef.current) / 1000));
      lastFrameRef.current = ts;

      // Red bubble inflates slightly steadier & tolerates much higher pressure!
      const speed = liveColor === "red" ? 0.36 : 0.43;
      const nextP = Math.min(1, pressureRef.current + dt * speed);
      pressureRef.current = nextP;
      setPressure(nextP);

      const bucket = Math.floor(nextP * 8);
      if (bucket > lastTickBucketRef.current) {
        lastTickBucketRef.current = bucket;
        playDiceChargeTick(bucket + 1);
      }

      if (nextP >= thresholdRef.current) {
        finalize(true, thresholdRef.current);
        return;
      }

      rafRef.current = requestAnimationFrame(stepFrame);
    },
    [finalize, liveColor],
  );

  const startHold = useCallback(
    (e) => {
      if (e?.preventDefault) e.preventDefault();
      if (!ready || busy || submittedRef.current) return;
      if (phaseRef.current === "cashed_out" || phaseRef.current === "popped" || phaseRef.current === "inflating") return;

      if (phaseRef.current === "idle") {
        thresholdRef.current = rollBurstThreshold(liveColor);
        lastTickBucketRef.current = 0;
        const startP = 0.08;
        pressureRef.current = startP;
        setPressure(startP);
      }
      holdStartRef.current = performance.now();
      lastFrameRef.current = 0;
      phaseRef.current = "inflating";
      setPhase("inflating");
      playDiceChargeTick(Math.max(1, Math.floor(pressureRef.current * 8) + 1));
      rafRef.current = requestAnimationFrame(stepFrame);
    },
    [busy, liveColor, ready, stepFrame],
  );

  const releaseHold = useCallback(() => {
    if (phaseRef.current !== "inflating" || submittedRef.current) return;
    if (rafRef.current) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = 0;
    }
    const heldMs = performance.now() - holdStartRef.current;
    // Continuous press-and-hold (>= 180ms): release immediately cashes out & scatters coins!
    if (heldMs >= 180) {
      finalize(false, pressureRef.current);
      return;
    }
    // Quick tap (< 180ms): pump one crisp notch and pause so player can push further or stop safely
    const bumped = Math.min(1, pressureRef.current + 0.16);
    if (bumped >= thresholdRef.current) {
      finalize(true, thresholdRef.current);
      return;
    }
    pressureRef.current = bumped;
    setPressure(bumped);
    phaseRef.current = "paused";
    setPhase("paused");
  }, [finalize]);

  // Global pointerup / blur safety so releasing outside the button still cleanly cashes out!
  useEffect(() => {
    if (phase !== "inflating") return undefined;
    const onUp = () => releaseHold();
    window.addEventListener("pointerup", onUp);
    window.addEventListener("pointercancel", onUp);
    window.addEventListener("blur", onUp);
    return () => {
      window.removeEventListener("pointerup", onUp);
      window.removeEventListener("pointercancel", onUp);
      window.removeEventListener("blur", onUp);
    };
  }, [phase, releaseHold]);

  // Spacebar hold-to-inflate / release-to-cash-out support
  useEffect(() => {
    if (!ready || busy) return undefined;
    const onKeyDown = (e) => {
      if (e.code === "Space" && !e.repeat) {
        const tag = e.target?.tagName;
        if (tag === "INPUT" || tag === "TEXTAREA") return;
        e.preventDefault();
        startHold();
      }
    };
    const onKeyUp = (e) => {
      if (e.code === "Space") {
        e.preventDefault();
        releaseHold();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("keyup", onKeyUp);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("keyup", onKeyUp);
    };
  }, [busy, ready, releaseHold, startHold]);

  const zone = pressureZoneOf(pressure, liveColor);
  const orbScale = Number((1 + pressure * 0.52).toFixed(3));
  const auraScale = Number((0.9 + pressure * 0.62).toFixed(3));
  const pct = Math.round(pressure * 100);
  const finished = phase === "cashed_out" || phase === "popped";
  const isShaking = (phase === "inflating" || phase === "paused") && (zone === "amber" || zone === "danger");

  const zoneCopy =
    phase === "popped"
      ? mode === "event"
        ? t("充过头爆裂！可再试一次")
        : t("爆裂！抢收散落金币")
      : phase === "cashed_out"
        ? t("停手成功！满场撒落金币")
        : !ready
          ? cooldownText || t("泡泡马蓄气冷却中")
          : phase === "idle"
            ? liveColor === "red"
              ? t("红泡更耐久 · 按住气球或按钮充念")
              : t("按住充念，进度条变红前松手停下")
            : zone === "danger"
              ? t("快爆了！立刻松手撒金币！")
              : zone === "amber"
                ? t("气球绷紧中 · 随时准备松手！")
                : zone === "sun"
                  ? t("念泡渐渐饱满 · 继续充或松手")
                  : t("充念蓄力中…");

  const ripenRatio =
    liveColor === "red"
      ? 1
      : ripenTotalMs > 0
        ? Math.max(0, Math.min(1, 1 - ripenLeftMs / ripenTotalMs))
        : 0;

  const preventContext = (e) => e.preventDefault();

  return (
    <div
      ref={stageRef}
      className={
        `gi-bbg is-${liveColor} is-mode-${mode} is-zone-${zone}` +
        (finished ? " is-finished" : "")
      }
      data-bubble-game=""
      data-bubble-color={liveColor}
      data-bubble-phase={phase}
      onContextMenu={preventContext}
    >
      {/* Header: Bubble Color Type + Payout Range */}
      <div className="gi-bbg-head">
        <span className="gi-bbg-head-left">
          <span className={`gi-bbg-kind is-${liveColor}`}>
            <span className="gi-bbg-kind-dot" aria-hidden="true" />
            {liveColor === "red"
              ? dragonTempered
                ? t("龙息红念泡 · 超耐久")
                : t("红念泡 · 更加耐久")
              : t("白念泡 · 轻盈易破")}
          </span>
          {mode === "event" && attempt > 1 && (
            <span className="gi-bbg-attempt">{t("第 {n} 次重战", { n: attempt })}</span>
          )}
        </span>
        <span className="gi-bbg-range">
          <Coin size={13} />
          <span>{t("停手")} <b>+{minCoins}–{maxCoins}</b></span>
          <span>·</span>
          <span>
            {mode === "event"
              ? t("爆裂重吹 {n} 金", { n: retryCost })
              : t("爆裂保底 +{n}", { n: popCoins })}
          </span>
        </span>
      </div>

      {/* Workbench White -> Red ripening strip */}
      {mode === "workbench" && ready && liveColor === "white" && ripenLeftMs > 0 && phase === "idle" && (
        <div className="gi-bbg-ripen">
          <div className="gi-bbg-ripen-row">
            <span>{t("白泡静置蓄力中 · 积满自动转红泡")}</span>
            <b>{formatRipenTime(ripenLeftMs)}</b>
          </div>
          <div className="gi-bbg-ripen-track" aria-hidden="true">
            <div className="gi-bbg-ripen-fill" style={{ transform: `scaleX(${ripenRatio.toFixed(3)})` }} />
          </div>
        </div>
      )}

      {/* Balloon Arena */}
      <div className="gi-bbg-stage">
        <div className="gi-bbg-arena">
          <div
            className="gi-bbg-aura"
            style={{ "--bbg-aura-scale": auraScale }}
            aria-hidden="true"
          />

          <button
            type="button"
            className={
              "gi-bbg-orb-wrap" +
              (phase === "idle" && ready ? " is-idle" : "") +
              (isShaking ? " is-shaking" : "")
            }
            disabled={!ready || busy || finished}
            aria-label={liveColor === "red" ? t("按住为红念泡充念") : t("按住为白念泡充念")}
            onPointerDown={startHold}
            onContextMenu={preventContext}
          >
            <span className="gi-bbg-orb-scaler" style={{ "--bbg-scale": orbScale }}>
              <span
                className={
                  `gi-bbg-orb is-${liveColor}` +
                  (!ready ? " is-cooldown" : "") +
                  (finished ? " is-hidden" : "")
                }
              >
                <span className="gi-bbg-live-coins" key={pressure > 0 ? livePayout.coins : minCoins}>
                  {ready ? `+${pressure > 0 ? livePayout.coins : minCoins}` : "--"}
                </span>
                <span className="gi-bbg-live-sub">
                  {!ready
                    ? t("冷却")
                    : phase === "inflating"
                      ? t("松手撒金")
                      : liveColor === "red"
                        ? t("红泡")
                        : t("白泡")}
                </span>
              </span>
              <span className={"gi-bbg-knot" + (finished ? " is-hidden" : "")} aria-hidden="true" />
            </span>
          </button>

          {/* Scattered Coins & Pop Shards FX */}
          {finished && (
            <div className="gi-bbg-fx" aria-hidden="true">
              <span className={"gi-bbg-ring" + (phase === "popped" ? " is-popped" : "")} />
              {!(mode === "event" && phase === "popped") &&
                (phase === "popped" ? SCATTER_VECTORS.slice(0, 6) : SCATTER_VECTORS).map((v, i) => (
                  <span
                    key={`c-${i}`}
                    className="gi-bbg-scatter-coin"
                    style={{
                      "--dx": `${v.dx}px`,
                      "--dy": `${v.dy}px`,
                      "--rot": `${v.rot}deg`,
                      "--c-delay": `${v.delay}ms`,
                    }}
                  />
                ))}
              {phase === "popped" &&
                SHARD_VECTORS.map((s, i) => (
                  <span
                    key={`s-${i}`}
                    className="gi-bbg-shard"
                    style={{
                      "--dx": `${s.dx}px`,
                      "--dy": `${s.dy}px`,
                      "--rot": `${s.rot}deg`,
                    }}
                  />
                ))}
            </div>
          )}
        </div>

        {resultStamp && (
          <div className={"gi-bbg-stamp " + (resultStamp.popped ? "is-popped" : "is-won")}>
            <span>{resultStamp.label}</span>
            {!resultStamp.isEventFail && (
              <>
                <Coin size={14} />
                <span>+{resultStamp.coins}</span>
              </>
            )}
          </div>
        )}
      </div>

      {/* Color-shifting Progress Bar underneath */}
      <div className="gi-bbg-meter">
        <div className="gi-bbg-meter-head">
          <span className={`gi-bbg-zone-label is-${zone}`}>{zoneCopy}</span>
          <span className="gi-bbg-pct">{pct}%</span>
        </div>
        <div
          className="gi-bbg-bar-track"
          role="progressbar"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={pct}
          aria-label={t("气球充念压力进度条")}
        >
          <div
            className={`gi-bbg-bar-fill is-${zone}`}
            style={{ transform: `scaleX(${Math.max(0.02, pressure).toFixed(3)})` }}
          />
          <span className="gi-bbg-bar-tick is-mid" aria-hidden="true" />
          <span className="gi-bbg-bar-tick is-warn" aria-hidden="true" />
        </div>
      </div>

      {/* Hold / Pump + Cash-Out Controls */}
      <div className="gi-bbg-actions">
        <button
          type="button"
          className={
            "gi-bbg-hold-btn" +
            (phase === "inflating" ? " is-holding" : "") +
            (phase === "inflating" && zone === "danger" ? " is-danger-hold" : "")
          }
          disabled={!ready || busy || finished}
          onPointerDown={startHold}
          onContextMenu={preventContext}
          data-bubble-hold-btn=""
        >
          {!ready
            ? t("泡泡马冷却中")
            : finished
              ? phase === "popped" && mode === "event"
                ? t("气球爆裂…")
                : t("金币结算中…")
              : phase === "inflating"
                ? t("充念中… 松手撒落 +{n} 金币", { n: livePayout.coins })
                : phase === "paused"
                  ? t("继续按住充念（当前 {pct}%）", { pct })
                  : t("按住充念吹大 · 松手撒金币")}
        </button>

        {phase === "paused" && !finished && (
          <button
            type="button"
            className="gi-bbg-stop-btn"
            disabled={busy}
            onClick={() => finalize(false, pressureRef.current)}
            data-bubble-stop-btn=""
          >
            <Coin size={14} />
            <span>{t("见好停手 +{n}", { n: livePayout.coins })}</span>
          </button>
        )}
      </div>

      {mode === "workbench" && (
        <p className="gi-bbg-tip">
          {liveColor === "red"
            ? t("红念泡更耐久、上限更高 · 橙红边缘松手撒金最多")
            : t("白泡静置 2 分钟或用 051 刷新可淬成更耐久红泡")}
        </p>
      )}
    </div>
  );
}
