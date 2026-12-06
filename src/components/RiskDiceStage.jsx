import React, { useCallback, useEffect, useRef, useState } from "react";
import { X } from "lucide-react";
import { BurstCanvas } from "./AmbientField";
import { Coin } from "./Pack";
import {
  CurseSealGlyph,
  DicePipGlyph,
  GestureOrbitGlyph,
  GreedRingGlyph,
  HourglassGlyph,
  IcosahedronGlyph,
  PaladinCrestGlyph,
  StreakFlameGlyph,
} from "./IslandGlyphs";
import { api } from "../game";
import {
  MAX_LUCK,
  PALADIN_CARD_ID,
  RISK_DICE_CARD_ID,
  RISK_DICE_CHARGE,
  computeDiceState,
  computeLuckSummary,
} from "../game-rules";
import { createRiskyDiceScene } from "../utils/riskyDice3D";
import {
  playClick,
  playDiceBounce,
  playDiceChargeTick,
  playDiceLucky,
  playDiceSettle,
  playDiceToss,
  playDiceUnlucky,
  playGainMaterialize,
  setMusicScene,
} from "../utils/sound";
import "../styles/luck-eggs.css";

export function formatDiceTime(ms) {
  const safe = Math.max(0, Math.ceil(Number(ms || 0) / 1000));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
}

export function getLiveDice(session, now, ownsDiceFallback = false) {
  const base = session?.dice;
  const ownsDice = base ? Boolean(base.ownsDice) : Boolean(ownsDiceFallback);
  const anchor = base?.diceAccrualAt ? Date.parse(base.diceAccrualAt) : null;
  return computeDiceState({
    diceAccrualAt: Number.isFinite(anchor) ? anchor : null,
    now,
    ownsDice,
    intervalMs:
      base?.intervalMs ??
      (ownsDice ? RISK_DICE_CHARGE.ownedIntervalMs : RISK_DICE_CHARGE.intervalMs),
    maxCharges:
      base?.maxCharges ??
      (ownsDice ? RISK_DICE_CHARGE.ownedMaxCharges : RISK_DICE_CHARGE.maxCharges),
  });
}

export function DiceChargePips({ dice, compact = false }) {
  const safeDice = dice || computeDiceState({ diceAccrualAt: null, ownsDice: false });
  const max = safeDice.maxCharges || 3;
  const elapsedInCycle = safeDice.isFull
    ? safeDice.intervalMs
    : Math.max(0, safeDice.intervalMs - safeDice.nextInMs);
  const partialPct = safeDice.intervalMs > 0
    ? Math.max(0, Math.min(100, Math.round((elapsedInCycle / safeDice.intervalMs) * 100)))
    : 0;

  return (
    <div
      className={"dice-charge-pips" + (compact ? " is-compact" : "") + (safeDice.isFull ? " is-full" : "")}
      aria-label={`风险骰子可用投掷次数 ${safeDice.charges} / ${max}`}
    >
      {Array.from({ length: max }, (_, idx) => {
        const ready = idx < safeDice.charges;
        const charging = !safeDice.isFull && idx === safeDice.charges;
        return (
          <div
            key={idx}
            className={
              "dice-pip-slot" +
              (ready ? " is-ready" : charging ? " is-charging" : " is-empty")
            }
            title={
              ready
                ? `第 ${idx + 1} 次掷骰已就绪`
                : charging
                  ? `冷却恢复中 · 剩余 ${formatDiceTime(safeDice.nextInMs)}`
                  : "等待蓄力恢复"
            }
          >
            {charging && (
              <span
                className="dice-pip-fill"
                style={{ "--fill-pct": `${partialPct}%` }}
                aria-hidden="true"
              />
            )}
            <DicePipGlyph size={compact ? 12 : 14} filled={ready} />
          </div>
        );
      })}
    </div>
  );
}

/* ============================================================================
 * SHARED CORE CONTROLLER FOR BOTH FULL DORIAS STAGE & COMPACT 025 CARD DETAIL
 * ============================================================================ */
function useRiskDiceController({ dice, onLuckUpdated }) {
  const canvasRef = useRef(null);
  const trayRef = useRef(null);
  const burstRef = useRef(null);
  const sceneRef = useRef(null);
  const streakRef = useRef(0);
  const chargeTimerRef = useRef(null);
  const chargeStepRef = useRef(0);
  const chargingRef = useRef(false);
  const pointerHandledRef = useRef(false);
  const dragRef = useRef({ active: false, moved: 0, lastX: 0, lastY: 0, startTime: 0 });

  const [webglReady, setWebglReady] = useState(true);
  const [rolling, setRolling] = useState(false);
  const [charging, setCharging] = useState(false);
  const [streak, setStreak] = useState(0);
  const [history, setHistory] = useState([]);
  const [lastResult, setLastResult] = useState(null);
  const [trayImpact, setTrayImpact] = useState(false);
  const [curseFlash, setCurseFlash] = useState(false);
  const [error, setError] = useState("");

  streakRef.current = streak;
  const charges = dice ? dice.charges : RISK_DICE_CHARGE.maxCharges;
  const canRoll = !rolling && charges > 0;

  const emitBurst = useCallback((colors, count = 34, spread = Math.PI * 2, speed = 280) => {
    const el = trayRef.current;
    const burst = burstRef.current;
    if (!el || !burst) return;
    const rect = el.getBoundingClientRect();
    burst.emit(rect.width * 0.5, rect.height * 0.5, { count, colors, spread, speed });
  }, []);

  const stopChargeVisuals = useCallback(() => {
    chargingRef.current = false;
    setCharging(false);
    sceneRef.current?.setCharging(false);
    if (chargeTimerRef.current) {
      clearInterval(chargeTimerRef.current);
      chargeTimerRef.current = null;
    }
    chargeStepRef.current = 0;
  }, []);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return undefined;

    const scene = createRiskyDiceScene(canvas, {
      onBounce(intensity, pan) {
        playDiceBounce(intensity, pan);
        if (intensity > 0.72) {
          setTrayImpact(true);
          setTimeout(() => setTrayImpact(false), 210);
          emitBurst(["rgba(220,235,220,0.5)", "#dfc284", "#78b596"], 12, Math.PI, 130);
        }
      },
      onSettle(pan) {
        playDiceSettle(pan);
      },
      onRollComplete(response) {
        setRolling(false);
        if (!response) return;
        const kind = response.isLucky
          ? "lucky"
          : response.shieldedByPaladin
            ? "shield"
            : "curse";
        setHistory((prev) => [
          ...prev.slice(-7),
          {
            id: Date.now() + Math.random(),
            kind,
            label: kind === "lucky" ? "吉" : kind === "shield" ? "御" : "凶",
          },
        ]);

        if (response.isLucky) {
          const nextStreak = streakRef.current + 1;
          setStreak(nextStreak);
          playDiceLucky(nextStreak);
          setMusicScene("dice", { heat: Math.min(4, nextStreak), streak: nextStreak });
          emitBurst(["#fff5c4", "#ffd85c", "#d9a23b", "#8ff5c6", "#ffffff"], 46, Math.PI * 2, 320);
        } else {
          setStreak(0);
          setTrayImpact(true);
          setTimeout(() => setTrayImpact(false), 380);
          if (response.shieldedByPaladin) {
            playGainMaterialize();
            emitBurst(["#8ff5c6", "#ffd85c", "#ffffff"], 48, Math.PI * 2, 320);
          } else {
            playDiceUnlucky();
            setCurseFlash(true);
            setTimeout(() => setCurseFlash(false), 900);
            emitBurst(["#ff3b28", "#a81414", "#261012", "#ff8b66"], 48, Math.PI * 2, 300);
          }
          setMusicScene("shop", { heat: 0, streak: 0 });
        }
        setLastResult(response);
        // Reveal luck & coin gain at the exact moment the 3D die settles!
        onLuckUpdated?.({
          luck: response.luck,
          coins: response.coins,
          dice: response.dice,
          serverTime: response.serverTime,
        });
      },
    });

    if (!scene) {
      setWebglReady(false);
      return undefined;
    }
    sceneRef.current = scene;

    return () => {
      stopChargeVisuals();
      scene.destroy();
      sceneRef.current = null;
      setMusicScene("shop", { heat: 0, streak: 0 });
    };
  }, [emitBurst, onLuckUpdated, stopChargeVisuals]);

  const handleRoll = useCallback(async () => {
    stopChargeVisuals();
    if (rolling) return;
    if (charges <= 0) {
      setError(`冷却蓄力中，距离下次恢复还剩 ${formatDiceTime(dice?.nextInMs || 0)}`);
      return;
    }
    setRolling(true);
    setError("");
    setCurseFlash(false);
    playDiceToss();
    setMusicScene("dice", { heat: Math.min(4, streakRef.current + 1), streak: streakRef.current });

    let response;
    try {
      response = await api("luck/event", {
        method: "POST",
        body: { event: "risk_dice" },
      });
    } catch (err) {
      setRolling(false);
      if (err?.details?.dice) {
        onLuckUpdated?.({ dice: err.details.dice, serverTime: err.details.serverTime });
      }
      setError(err?.message || "骰子晃动受阻，请稍后再试");
      return;
    }

    // Consume charge visually immediately without spoiling luck/coin outcome until settle!
    if (response.dice) {
      onLuckUpdated?.({ dice: response.dice, serverTime: response.serverTime });
    }

    if (sceneRef.current) {
      sceneRef.current.startRoll({
        isLucky: Boolean(response.isLucky),
        shieldedByPaladin: Boolean(response.shieldedByPaladin),
        payload: response,
      });
    } else {
      setRolling(false);
      setLastResult(response);
      onLuckUpdated?.({
        luck: response.luck,
        coins: response.coins,
        dice: response.dice,
        serverTime: response.serverTime,
      });
    }
  }, [charges, dice?.nextInMs, onLuckUpdated, rolling, stopChargeVisuals]);

  const beginCharge = useCallback(() => {
    if (!canRoll || chargingRef.current) return;
    chargingRef.current = true;
    chargeStepRef.current = 0;
    setCharging(true);
    setError("");
    sceneRef.current?.setCharging(true);
    playDiceChargeTick(0);
    chargeTimerRef.current = setInterval(() => {
      chargeStepRef.current += 1;
      playDiceChargeTick(chargeStepRef.current);
    }, 145);
  }, [canRoll]);

  const releaseChargeAndRoll = useCallback(() => {
    if (!chargingRef.current) return;
    handleRoll();
  }, [handleRoll]);

  function onTrayPointerDown(e) {
    if (rolling) return;
    e.currentTarget.setPointerCapture?.(e.pointerId);
    dragRef.current = {
      active: true,
      moved: 0,
      lastX: e.clientX,
      lastY: e.clientY,
      startTime: performance.now(),
    };
    sceneRef.current?.setDragging(true);
  }

  function onTrayPointerMove(e) {
    if (!dragRef.current.active) return;
    const dx = e.clientX - dragRef.current.lastX;
    const dy = e.clientY - dragRef.current.lastY;
    dragRef.current.lastX = e.clientX;
    dragRef.current.lastY = e.clientY;
    dragRef.current.moved += Math.hypot(dx, dy);
    sceneRef.current?.applyDragDelta(dx, dy);
  }

  function onTrayPointerUp() {
    if (!dragRef.current.active) return;
    const moved = dragRef.current.moved;
    const elapsed = performance.now() - dragRef.current.startTime;
    dragRef.current.active = false;
    sceneRef.current?.setDragging(false);

    const speed = elapsed > 0 ? moved / elapsed : 0;
    if (!rolling && (moved < 9 || (moved > 70 && speed > 0.75))) {
      handleRoll();
    }
  }

  function onThrowButtonPointerDown(e) {
    if (e.button !== 0 || !canRoll) return;
    pointerHandledRef.current = true;
    beginCharge();
  }

  function onThrowButtonPointerUp() {
    if (chargingRef.current) {
      releaseChargeAndRoll();
    }
    setTimeout(() => {
      pointerHandledRef.current = false;
    }, 0);
  }

  function onThrowButtonClick() {
    if (pointerHandledRef.current) return;
    handleRoll();
  }

  return {
    canvasRef,
    trayRef,
    burstRef,
    webglReady,
    rolling,
    charging,
    canRoll,
    streak,
    history,
    lastResult,
    trayImpact,
    curseFlash,
    error,
    beginCharge,
    releaseChargeAndRoll,
    stopChargeVisuals,
    handleRoll,
    onTrayPointerDown,
    onTrayPointerMove,
    onTrayPointerUp,
    onThrowButtonPointerDown,
    onThrowButtonPointerUp,
    onThrowButtonClick,
  };
}

/* ============================================================================
 * COMPACT 3D RISKY DICE WIDGET (embedded inside No. 025 CardDetail archive)
 * ============================================================================ */
export function RiskDiceToy({
  luck = 0,
  dice = null,
  ownedCardIds,
  onLuckUpdated,
  compact = true,
}) {
  const ownsDice = ownedCardIds?.has(RISK_DICE_CARD_ID);
  const ownsPaladin = ownedCardIds?.has(PALADIN_CARD_ID);
  const safeDice = dice || computeDiceState({ diceAccrualAt: null, ownsDice });
  const summary = computeLuckSummary(luck);
  const pct = Math.max(0, Math.min(100, Math.round((summary.luck / MAX_LUCK) * 100)));

  const ctrl = useRiskDiceController({ dice: safeDice, onLuckUpdated });

  return (
    <div className={"dice3d-wrap" + (compact ? " is-compact" : "")}>
      <div
        ref={ctrl.trayRef}
        className={[
          "dice3d-tray",
          ctrl.trayImpact ? "is-impact" : "",
          ctrl.curseFlash ? "is-curse-flash" : "",
          ctrl.charging ? "is-charging" : "",
          ctrl.lastResult?.isLucky && !ctrl.rolling ? "is-lucky-glow" : "",
          ctrl.lastResult && !ctrl.lastResult.isLucky && !ctrl.lastResult.shieldedByPaladin && !ctrl.rolling
            ? "is-curse-glow"
            : "",
          ctrl.rolling ? "is-rolling" : "",
        ]
          .filter(Boolean)
          .join(" ")}
        onPointerDown={ctrl.onTrayPointerDown}
        onPointerMove={ctrl.onTrayPointerMove}
        onPointerUp={ctrl.onTrayPointerUp}
        onPointerCancel={ctrl.onTrayPointerUp}
      >
        <div className="dice3d-brass-corners" aria-hidden="true" />
        <BurstCanvas ref={ctrl.burstRef} />

        {ctrl.webglReady ? (
          <canvas
            ref={ctrl.canvasRef}
            className="dice3d-canvas"
            aria-label="025 风险骰子 3D 黑色二十面体"
          />
        ) : (
          <div className="dice3d-fallback">
            <strong>{ctrl.lastResult ? (ctrl.lastResult.isLucky ? "大吉" : "大凶") : "大吉"}</strong>
          </div>
        )}

        <div className="dice3d-overlay-top">
          <span className="dice3d-badge">
            <IcosahedronGlyph size={13} />
            <span>№ 025 · 19 大吉 / 1 大凶</span>
          </span>
          {ctrl.streak > 0 && (
            <span className="dice3d-streak">
              <StreakFlameGlyph size={13} />
              <span>连吉 ×{ctrl.streak}</span>
            </span>
          )}
        </div>

        {ctrl.lastResult && !ctrl.rolling && (
          <div
            className={
              "dice3d-stamp " +
              (ctrl.lastResult.shieldedByPaladin
                ? "is-shield"
                : ctrl.lastResult.isLucky
                  ? "is-lucky"
                  : "is-curse")
            }
            role="status"
          >
            {ctrl.lastResult.isLucky ? (
              <>
                <b>大 吉</b>
                <span>
                  {ctrl.lastResult.luckDelta > 0 ? `奇运 +${ctrl.lastResult.luckDelta}` : "大吉满格"}
                  {ctrl.lastResult.coinBonus > 0 ? ` · 金币 +${ctrl.lastResult.coinBonus}` : ""}
                </span>
              </>
            ) : ctrl.lastResult.shieldedByPaladin ? (
              <>
                <PaladinCrestGlyph size={16} />
                <b>圣光御厄</b>
                <span>084 反弹大凶 · 奇运 +10</span>
              </>
            ) : (
              <>
                <CurseSealGlyph size={16} />
                <b>大 凶</b>
                <span>奇运骤散（当前 {ctrl.lastResult.luck}）</span>
              </>
            )}
          </div>
        )}

        {!ctrl.rolling && (
          <div className="dice3d-gesture-hint" aria-hidden="true">
            <GestureOrbitGlyph size={13} />
            <span>拖动赏玩 20 面 · 点击台面直接掷出</span>
          </div>
        )}
      </div>

      <div className="dice3d-hud">
        <div className="dice3d-compact-status">
          <DiceChargePips dice={safeDice} compact />
          <span className="dice3d-cd-text">
            {safeDice.isFull ? (
              `可掷 ${safeDice.charges}/${safeDice.maxCharges}`
            ) : (
              <>
                <HourglassGlyph size={12} />
                <time>{formatDiceTime(safeDice.nextInMs)}</time>
              </>
            )}
          </span>
        </div>

        <div className="dice3d-luck-row">
          <div className="dice3d-luck-label">
            <GreedRingGlyph size={14} />
            <span>
              奇运 <b>{summary.luck}</b> / {MAX_LUCK}
            </span>
            {ownsPaladin && (
              <em className="gi-seal-chip is-emerald">
                <PaladinCrestGlyph size={11} /> 084 防大凶
              </em>
            )}
          </div>
          <div className="fortune-gauge is-compact" aria-hidden="true">
            <div className="fortune-gauge-fill" style={{ width: `${pct}%` }} />
            <div className="fortune-gauge-ticks" />
          </div>
        </div>

        <button
          type="button"
          className="gold-btn dice3d-throw-btn"
          disabled={!ctrl.canRoll}
          onPointerDown={ctrl.onThrowButtonPointerDown}
          onPointerUp={ctrl.onThrowButtonPointerUp}
          onPointerLeave={ctrl.stopChargeVisuals}
          onClick={ctrl.onThrowButtonClick}
        >
          {safeDice.charges <= 0 ? <HourglassGlyph size={16} /> : <IcosahedronGlyph size={16} />}
          <span>
            {ctrl.rolling
              ? "二十面体翻滚中…"
              : safeDice.charges <= 0
                ? `冷却蓄力中 · ${formatDiceTime(safeDice.nextInMs)}`
                : `掷出风险骰子（+${ownsDice ? 18 : 12} 奇运）`}
          </span>
        </button>
      </div>

      {ctrl.error && <small className="dice3d-error">{ctrl.error}</small>}
    </div>
  );
}

/* ============================================================================
 * FULL-VIEWPORT IMMERSIVE DORIAS CASINO STAGE (多利亚斯赌台 · № 025)
 * Mirrors Opening.jsx theater craftsmanship: walnut & brass table, dynamic
 * spotlight dimming during throw, hold-to-charge anticipation, live cooldown!
 * ============================================================================ */
export default function RiskDiceStage({
  luck = 0,
  coins = 0,
  dice = null,
  ownedCardIds,
  onLuckUpdated,
  onClose,
}) {
  const ownsDice = ownedCardIds?.has(RISK_DICE_CARD_ID);
  const ownsPaladin = ownedCardIds?.has(PALADIN_CARD_ID);
  const safeDice = dice || computeDiceState({ diceAccrualAt: null, ownsDice });
  const summary = computeLuckSummary(luck);
  const pct = Math.max(0, Math.min(100, Math.round((summary.luck / MAX_LUCK) * 100)));
  const cooldownMins = Math.max(1, Math.round(safeDice.intervalMs / 60000));

  const closeBtnRef = useRef(null);
  const ctrl = useRiskDiceController({ dice: safeDice, onLuckUpdated });

  // Lock page scroll while immersed in the Dorias casino stage
  useEffect(() => {
    const prev = document.body.style.overflow;
    const prevFocus = document.activeElement;
    document.body.style.overflow = "hidden";
    const raf = requestAnimationFrame(() => closeBtnRef.current?.focus({ preventScroll: true }));
    return () => {
      cancelAnimationFrame(raf);
      document.body.style.overflow = prev;
      if (prevFocus instanceof HTMLElement && prevFocus !== document.body && prevFocus.isConnected) {
        prevFocus.focus({ preventScroll: true });
      }
    };
  }, []);

  // Keyboard shortcuts: Escape to exit, Hold/Tap Spacebar to charge & hurl!
  useEffect(() => {
    const onKeyDown = (e) => {
      if (e.key === "Escape") {
        e.preventDefault();
        playClick();
        onClose?.();
        return;
      }
      if (e.code === "Space" && !e.repeat && document.activeElement?.tagName !== "INPUT") {
        e.preventDefault();
        ctrl.beginCharge();
      }
    };
    const onKeyUp = (e) => {
      if (e.code === "Space" && document.activeElement?.tagName !== "INPUT") {
        e.preventDefault();
        ctrl.releaseChargeAndRoll();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("keyup", onKeyUp);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("keyup", onKeyUp);
    };
  }, [ctrl, onClose]);

  const theaterFocused = ctrl.rolling || ctrl.charging;

  return (
    <div
      className={[
        "dorias-stage",
        theaterFocused ? "is-focused" : "",
        ctrl.lastResult?.isLucky && !ctrl.rolling ? "is-lucky-mood" : "",
        ctrl.lastResult && !ctrl.lastResult.isLucky && !ctrl.lastResult.shieldedByPaladin && !ctrl.rolling
          ? "is-curse-mood"
          : "",
      ]
        .filter(Boolean)
        .join(" ")}
      role="dialog"
      aria-modal="true"
      aria-label="多利亚斯赌台 · 025 风险骰子"
    >
      {/* Ambient Dorias overhead lantern & mahogany vignette */}
      <div className="dorias-backdrop" aria-hidden="true" />
      <div className="dorias-spotlight" aria-hidden="true" />

      {/* Top Ceremonial Header Rail */}
      <header className="dorias-topbar">
        <div className="dorias-title-block">
          <span className="dorias-eyebrow">
            <IcosahedronGlyph size={14} />
            <span>DORIAS CASINO · № 025</span>
          </span>
          <h2>
            风险骰子 <small>リスキーダイス</small>
          </h2>
        </div>

        <div className="dorias-top-metrics">
          <div className={"dorias-fortune-pill" + (summary.isMaxLuck ? " is-max" : "")}>
            <GreedRingGlyph size={15} />
            <div className="dorias-fp-body">
              <div className="dorias-fp-row">
                <span>奇运积蓄</span>
                <b>
                  {summary.luck} / {MAX_LUCK}
                </b>
                <em>{summary.tier.title}</em>
              </div>
              <div className="fortune-gauge is-mini" aria-hidden="true">
                <div className="fortune-gauge-fill" style={{ width: `${pct}%` }} />
                <div className="fortune-gauge-ticks" />
              </div>
            </div>
          </div>

          <div className="dorias-coin-pill" aria-label={`当前金币 ${coins}`}>
            <Coin size="sm" />
            <b>{Number(coins || 0).toLocaleString("zh-CN")}</b>
          </div>

          <button
            ref={closeBtnRef}
            type="button"
            className="dorias-close-btn"
            onClick={() => {
              playClick();
              onClose?.();
            }}
          >
            <X size={16} />
            <span>离开赌台</span>
          </button>
        </div>
      </header>

      {/* Centerpiece Hammered-Brass & Walnut 3D Obsidian Icosahedron Arena */}
      <div className="dorias-arena-shell">
        <div className="dorias-wood-frame">
          <span className="dorias-corner tl" aria-hidden="true" />
          <span className="dorias-corner tr" aria-hidden="true" />
          <span className="dorias-corner bl" aria-hidden="true" />
          <span className="dorias-corner br" aria-hidden="true" />

          <div
            ref={ctrl.trayRef}
            className={[
              "dice3d-tray",
              "is-theater",
              ctrl.trayImpact ? "is-impact" : "",
              ctrl.curseFlash ? "is-curse-flash" : "",
              ctrl.charging ? "is-charging" : "",
              ctrl.lastResult?.isLucky && !ctrl.rolling ? "is-lucky-glow" : "",
              ctrl.lastResult && !ctrl.lastResult.isLucky && !ctrl.lastResult.shieldedByPaladin && !ctrl.rolling
                ? "is-curse-glow"
                : "",
              ctrl.rolling ? "is-rolling" : "",
            ]
              .filter(Boolean)
              .join(" ")}
            onPointerDown={ctrl.onTrayPointerDown}
            onPointerMove={ctrl.onTrayPointerMove}
            onPointerUp={ctrl.onTrayPointerUp}
            onPointerCancel={ctrl.onTrayPointerUp}
          >
            <BurstCanvas ref={ctrl.burstRef} />

            {ctrl.webglReady ? (
              <canvas
                ref={ctrl.canvasRef}
                className="dice3d-canvas"
                aria-label="025 风险骰子 3D 黑色二十面体"
              />
            ) : (
              <div className="dice3d-fallback">
                <strong>{ctrl.lastResult ? (ctrl.lastResult.isLucky ? "大吉" : "大凶") : "大吉"}</strong>
              </div>
            )}

            {/* Top inner velvet tags */}
            <div className="dice3d-overlay-top">
              <span className="dice3d-badge">
                <IcosahedronGlyph size={13} />
                <span>黑曜二十面体 · 十九面「大吉」 / 一面「大凶」</span>
              </span>

              <div className="dorias-top-right-tags">
                {ctrl.charging && (
                  <span className="dorias-charge-tag">松手掷出</span>
                )}
                {ctrl.streak > 0 && (
                  <span className="dice3d-streak">
                    <StreakFlameGlyph size={13} />
                    <span>连吉 ×{ctrl.streak}</span>
                  </span>
                )}
              </div>
            </div>

            {/* Engraved Casino Ledger Chips (Recent Throws) */}
            {ctrl.history.length > 0 && (
              <div className="dorias-history-rail" aria-label="近期掷骰记录">
                <span className="dorias-history-label">本局签筹</span>
                <div className="dorias-history-chips">
                  {ctrl.history.map((item) => (
                    <span key={item.id} className={"dorias-chip is-" + item.kind}>
                      {item.label}
                    </span>
                  ))}
                </div>
              </div>
            )}

            {/* Dramatic Lacquer Verdict Stamp */}
            {ctrl.lastResult && !ctrl.rolling && (
              <div
                className={
                  "dice3d-stamp " +
                  (ctrl.lastResult.shieldedByPaladin
                    ? "is-shield"
                    : ctrl.lastResult.isLucky
                      ? "is-lucky"
                      : "is-curse")
                }
                role="status"
              >
                {ctrl.lastResult.isLucky ? (
                  <>
                    <GreedRingGlyph size={17} />
                    <b>大 吉</b>
                    <span>
                      {ctrl.lastResult.luckDelta > 0
                        ? `奇运 +${ctrl.lastResult.luckDelta}`
                        : "大吉满格已就绪"}
                      {ctrl.lastResult.coinBonus > 0 ? ` · 金币 +${ctrl.lastResult.coinBonus}` : ""}
                    </span>
                  </>
                ) : ctrl.lastResult.shieldedByPaladin ? (
                  <>
                    <PaladinCrestGlyph size={17} />
                    <b>圣光御厄</b>
                    <span>084 圣骑士的首饰挡下大凶 · 反赠 +10 奇运</span>
                  </>
                ) : (
                  <>
                    <CurseSealGlyph size={17} />
                    <b>大 凶</b>
                    <span>厄运降临 · 积蓄奇运大幅消散（余 {ctrl.lastResult.luck}）</span>
                  </>
                )}
              </div>
            )}

            {/* Subtle interaction hint at bottom edge of velvet */}
            {!ctrl.rolling && !ctrl.charging && (
              <div className="dice3d-gesture-hint" aria-hidden="true">
                <GestureOrbitGlyph size={14} />
                <span>拖动旋转赏玩二十面体 · 点击台面、长按按钮或按空格键蓄力掷出</span>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Bottom Brass Casino Control Console */}
      <footer className="dorias-console">
        {/* Left: Cooldown & Charge Slots */}
        <div className="dorias-charge-panel">
          <div className="dorias-cp-head">
            <span className="dorias-cp-label">掷骰蓄力</span>
            <strong className="dorias-cp-ratio">
              {safeDice.charges} / {safeDice.maxCharges}
            </strong>
            <span className="dorias-cp-timer">
              {safeDice.isFull ? (
                "已蓄满"
              ) : (
                <>
                  <HourglassGlyph size={12} />
                  <time>{formatDiceTime(safeDice.nextInMs)}</time>
                </>
              )}
            </span>
          </div>
          <DiceChargePips dice={safeDice} />
          <small className="dorias-cp-rule">
            每 {cooldownMins} 分钟恢复 1 次 · {ownsDice ? "已藏 025（上限 5 次）" : "集齐 025 扩至 5 次 / 2 分冷却"}
          </small>
        </div>

        {/* Center: Primary Tactile Brass Throw Trigger */}
        <div className="dorias-throw-center">
          <button
            type="button"
            className={
              "gold-btn dorias-throw-btn" +
              (ctrl.charging ? " is-charging" : "") +
              (safeDice.charges <= 0 ? " is-cooldown" : "")
            }
            disabled={!ctrl.canRoll}
            onPointerDown={ctrl.onThrowButtonPointerDown}
            onPointerUp={ctrl.onThrowButtonPointerUp}
            onPointerLeave={ctrl.stopChargeVisuals}
            onClick={ctrl.onThrowButtonClick}
          >
            {safeDice.charges <= 0 ? (
              <HourglassGlyph size={18} />
            ) : (
              <IcosahedronGlyph size={19} />
            )}
            <span className="dorias-throw-copy">
              <strong>
                {ctrl.rolling
                  ? "黑曜骰子翻滚落下中…"
                  : ctrl.charging
                    ? "松开手掌 · 掷向赌台"
                    : safeDice.charges <= 0
                      ? `冷却蓄力中 · ${formatDiceTime(safeDice.nextInMs)}`
                      : summary.isMaxLuck
                        ? "大吉已满 · 仍可试运"
                        : "掷出风险骰子"}
              </strong>
              <small>
                {ctrl.rolling
                  ? "屏息等待最终定面"
                  : safeDice.charges <= 0
                    ? `下次恢复还剩 ${formatDiceTime(safeDice.nextInMs)}`
                    : `大吉 +${ownsDice ? 18 : 12} 奇运 · +${ownsDice ? 3 : 2} 金币 · 1/20 大凶`}
              </small>
            </span>
          </button>
          {ctrl.error && <small className="dice3d-error">{ctrl.error}</small>}
        </div>

        {/* Right: Relic Ward Plaques (025 & 084) */}
        <div className="dorias-relics-panel">
          <div className={"dorias-relic-plaque" + (ownsDice ? " is-active" : "")}>
            <IcosahedronGlyph size={15} />
            <div>
              <strong>№ 025 风险骰子</strong>
              <span>{ownsDice ? "已共鸣 · +18 奇运 / 2分冷却" : "未收录 · 收藏后强化蓄力"}</span>
            </div>
          </div>
          <div className={"dorias-relic-plaque" + (ownsPaladin ? " is-active is-emerald" : "")}>
            <PaladinCrestGlyph size={15} />
            <div>
              <strong>№ 084 圣骑士的首饰</strong>
              <span>{ownsPaladin ? "圣光护佑 · 免疫 1/20 大凶" : "未收录 · 可反弹大凶诅咒"}</span>
            </div>
          </div>
        </div>
      </footer>
    </div>
  );
}
