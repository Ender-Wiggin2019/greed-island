import React, { useCallback, useEffect, useRef, useState } from "react";
import { X } from "lucide-react";
import { BurstCanvas } from "./AmbientField";
import { Coin, Coins } from "./Coin";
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
import { api, thumbURL } from "../game";
import {
  MAX_LUCK,
  PALADIN_CARD_ID,
  RISK_DICE_CARD_ID,
  RISK_DICE_CHARGE,
  computeDiceState,
  computeLuckSummary,
} from "../game-rules";
import { CHARGE_FULL_SECONDS, createRiskyDiceScene } from "../utils/riskyDice3D";
import { useI18n } from "../i18n/react.jsx";
import { acquireScrollLock } from "../utils/scroll-lock";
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

/* № 025 as printed on the G.I. card header: number · name · rank-limit */
const CARD_PLATE = { number: "25", name: "风险骰子", kana: "リスキーダイス", rankLimit: "B-30" };
const CHARGE_FULL_MS = CHARGE_FULL_SECONDS * 1000;
const TAP_POWER = 0.45;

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
  return {
    ...computeDiceState({
      diceAccrualAt: Number.isFinite(anchor) ? anchor : null,
      now,
      ownsDice,
      intervalMs:
        base?.intervalMs ??
        (ownsDice ? RISK_DICE_CHARGE.ownedIntervalMs : RISK_DICE_CHARGE.intervalMs),
      maxCharges:
        base?.maxCharges ??
        (ownsDice ? RISK_DICE_CHARGE.ownedMaxCharges : RISK_DICE_CHARGE.maxCharges),
    }),
    activeInBook: Boolean(base?.activeInBook ?? ownsDice),
    ownsCard: Boolean(base?.ownsCard ?? ownsDice),
  };
}

export function DiceChargePips({ dice, compact = false }) {
  const { t } = useI18n();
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
      aria-label={t("风险骰子可用投掷次数 {charges} / {max}", { charges: safeDice.charges, max })}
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
                ? t("第 {idx} 次掷骰已就绪", { idx: idx + 1 })
                : charging
                  ? t("冷却恢复中 · 剩余 {time}", { time: formatDiceTime(safeDice.nextInMs) })
                  : t("等待蓄力恢复")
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

function vibrate(pattern) {
  try {
    if (typeof navigator !== "undefined" && typeof navigator.vibrate === "function") navigator.vibrate(pattern);
  } catch {
    /* haptics are a bonus */
  }
}

function resultKind(result) {
  if (!result) return null;
  if (result.isLucky) return "lucky";
  return result.shieldedByPaladin ? "shield" : "curse";
}

/* ============================================================================
 * SHARED CONTROLLER (full Dorias stage + compact № 025 card-detail toy)
 * ============================================================================ */
function useRiskDiceController({ dice, onLuckUpdated }) {
  const { t, tx } = useI18n();
  const canvasRef = useRef(null);
  const trayRef = useRef(null);
  const burstRef = useRef(null);
  const sceneRef = useRef(null);
  const streakRef = useRef(0);
  const chargeTimerRef = useRef(null);
  const chargeFullTimerRef = useRef(null);
  const chargeStepRef = useRef(0);
  const chargeStartRef = useRef(0);
  const chargingRef = useRef(false);
  const rollingRef = useRef(false);
  const pointerHandledRef = useRef(false);
  const dragRef = useRef({ active: false, moved: 0, startX: 0, startY: 0, lastX: 0, lastY: 0, startTime: 0 });

  const [webglReady, setWebglReady] = useState(true);
  const [rolling, setRolling] = useState(false);
  const [charging, setCharging] = useState(false);
  const [chargeFull, setChargeFull] = useState(false);
  const [suspense, setSuspense] = useState(false);
  const [streak, setStreak] = useState(0);
  const [history, setHistory] = useState([]);
  const [lastResult, setLastResult] = useState(null);
  const [trayImpact, setTrayImpact] = useState(false);
  const [curseFlash, setCurseFlash] = useState(false);
  const [error, setError] = useState("");

  streakRef.current = streak;
  rollingRef.current = rolling;
  const unlocked = dice ? Boolean(dice.unlocked ?? dice.ownsDice) : true;
  const charges = dice ? dice.charges : RISK_DICE_CHARGE.ownedMaxCharges;
  const canRoll = unlocked && !rolling && charges > 0;

  const emitBurst = useCallback((colors, count = 34, spread = Math.PI * 2, speed = 280) => {
    const el = trayRef.current;
    const burst = burstRef.current;
    if (!el || !burst) return;
    const rect = el.getBoundingClientRect();
    const point = sceneRef.current?.getDieScreenPoint?.() || { x: rect.width * 0.5, y: rect.height * 0.5 };
    burst.emit(point.x, point.y, { count, colors, spread, speed });
  }, []);

  const flashImpact = useCallback((ms) => {
    setTrayImpact(true);
    setTimeout(() => setTrayImpact(false), ms);
  }, []);

  const stopChargeVisuals = useCallback(() => {
    chargingRef.current = false;
    setCharging(false);
    setChargeFull(false);
    sceneRef.current?.setCharging(false);
    if (chargeTimerRef.current) {
      clearInterval(chargeTimerRef.current);
      chargeTimerRef.current = null;
    }
    if (chargeFullTimerRef.current) {
      clearTimeout(chargeFullTimerRef.current);
      chargeFullTimerRef.current = null;
    }
    chargeStepRef.current = 0;
  }, []);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return undefined;

    const scene = createRiskyDiceScene(canvas, {
      onBounce(intensity, pan) {
        playDiceBounce(intensity, pan);
        if (intensity > 0.5) vibrate(Math.round(10 + intensity * 14));
        if (intensity > 0.72) {
          flashImpact(210);
          emitBurst(["rgba(255,246,224,0.7)", "#ffd23f", "#ff8f8a"], 12, Math.PI, 130);
        }
      },
      onSuspense() {
        setSuspense(true);
        vibrate([8, 120, 8, 120, 8]);
      },
      onSettle(pan) {
        playDiceSettle(pan);
      },
      onRollComplete(response) {
        setRolling(false);
        setSuspense(false);
        if (!response) return;
        const kind = resultKind(response);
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
          vibrate([14, 50, 22]);
          setMusicScene("dice", { heat: Math.min(4, nextStreak), streak: nextStreak });
          emitBurst(["#fff6e0", "#ffe98a", "#ffd23f", "#ffab1f", "#ffffff"], 40 + Math.min(30, nextStreak * 6), Math.PI * 2, 320);
        } else {
          setStreak(0);
          flashImpact(380);
          if (response.shieldedByPaladin || response.darkJadeDeflected) {
            playGainMaterialize();
            vibrate([20, 40, 20]);
            emitBurst(["#c9f59b", "#6bd35a", "#ffd23f", "#ffffff"], 48, Math.PI * 2, 320);
          } else {
            playDiceUnlucky();
            vibrate([70, 50, 140]);
            setCurseFlash(true);
            setTimeout(() => setCurseFlash(false), 900);
            emitBurst(["#ff5d5d", "#d63a4a", "#16132e", "#ff8f8a"], 48, Math.PI * 2, 300);
          }
          setMusicScene("shop", { heat: 0, streak: 0 });
        }
        setLastResult(response);
        // Reveal luck & coin gain at the exact moment the die settles
        onLuckUpdated?.({
          luck: response.luck,
          coins: response.coins,
          dice: response.dice,
          eventGauge: response.eventGauge,
          serverTime: response.serverTime,
          coinGain: Number(response.coinBonus) || 0,
          from: trayRef.current,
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
  }, [emitBurst, flashImpact, onLuckUpdated, stopChargeVisuals]);

  const handleRoll = useCallback(async ({ power = TAP_POWER, direction = null } = {}) => {
    stopChargeVisuals();
    if (rollingRef.current) return;
    if (charges <= 0) {
      setError(t("筹码回补中，下一枚还需 {time}", { time: formatDiceTime(dice?.nextInMs || 0) }));
      return;
    }
    rollingRef.current = true;
    setRolling(true);
    setError("");
    setCurseFlash(false);
    setLastResult(null);
    playDiceToss();
    vibrate(12);
    setMusicScene("dice", { heat: Math.min(4, streakRef.current + 1), streak: streakRef.current });

    let response;
    try {
      response = await api("luck/event", {
        method: "POST",
        body: { event: "risk_dice" },
      });
    } catch (err) {
      rollingRef.current = false;
      setRolling(false);
      if (err?.details?.dice) {
        onLuckUpdated?.({ dice: err.details.dice, serverTime: err.details.serverTime });
      }
      setError(err?.message ? tx(err.message) : t("骰子晃动受阻，请稍后再试"));
      return;
    }

    // Spend the charge right away; luck & coins wait for the die to settle
    if (response.dice) {
      onLuckUpdated?.({ dice: response.dice, eventGauge: response.eventGauge, serverTime: response.serverTime });
    }

    if (sceneRef.current) {
      sceneRef.current.startRoll({
        isLucky: Boolean(response.isLucky),
        shieldedByPaladin: Boolean(response.shieldedByPaladin || response.darkJadeDeflected),
        payload: response,
        power,
        direction,
      });
    } else {
      rollingRef.current = false;
      setRolling(false);
      setLastResult(response);
      onLuckUpdated?.({
        luck: response.luck,
        coins: response.coins,
        dice: response.dice,
        eventGauge: response.eventGauge,
        serverTime: response.serverTime,
        coinGain: Number(response.coinBonus) || 0,
        from: trayRef.current,
      });
    }
  }, [charges, dice?.nextInMs, onLuckUpdated, stopChargeVisuals, t, tx]);

  const beginCharge = useCallback(() => {
    if (!canRoll || chargingRef.current) return;
    chargingRef.current = true;
    chargeStepRef.current = 0;
    chargeStartRef.current = performance.now();
    setCharging(true);
    setChargeFull(false);
    setError("");
    sceneRef.current?.setCharging(true);
    playDiceChargeTick(0);
    chargeTimerRef.current = setInterval(() => {
      chargeStepRef.current += 1;
      playDiceChargeTick(chargeStepRef.current);
    }, 145);
    chargeFullTimerRef.current = setTimeout(() => {
      setChargeFull(true);
      vibrate(16);
    }, CHARGE_FULL_MS);
  }, [canRoll]);

  const releaseChargeAndRoll = useCallback(() => {
    if (!chargingRef.current) return;
    const held = performance.now() - chargeStartRef.current;
    const scenePower = sceneRef.current?.getChargePower?.();
    const power = Math.max(0.3, Math.min(1, Number.isFinite(scenePower) ? scenePower : held / CHARGE_FULL_MS));
    handleRoll({ power });
  }, [handleRoll]);

  function onTrayPointerDown(e) {
    if (rollingRef.current || chargingRef.current) return;
    e.currentTarget.setPointerCapture?.(e.pointerId);
    dragRef.current = {
      active: true,
      moved: 0,
      startX: e.clientX,
      startY: e.clientY,
      lastX: e.clientX,
      lastY: e.clientY,
      startTime: performance.now(),
      recent: [],
    };
    sceneRef.current?.setDragging(true);
  }

  function onTrayPointerMove(e) {
    const drag = dragRef.current;
    if (!drag.active) return;
    const dx = e.clientX - drag.lastX;
    const dy = e.clientY - drag.lastY;
    drag.lastX = e.clientX;
    drag.lastY = e.clientY;
    drag.moved += Math.hypot(dx, dy);
    const now = performance.now();
    drag.recent.push({ t: now, x: e.clientX, y: e.clientY });
    while (drag.recent.length > 2 && now - drag.recent[0].t > 90) drag.recent.shift();
    sceneRef.current?.applyDragDelta(dx, dy);
  }

  function onTrayPointerUp() {
    const drag = dragRef.current;
    if (!drag.active) return;
    drag.active = false;
    sceneRef.current?.setDragging(false);
    if (rollingRef.current) return;

    // Release velocity over the last ~90ms decides whether this was a flick
    const first = drag.recent[0];
    const last = drag.recent[drag.recent.length - 1];
    const span = first && last ? last.t - first.t : 0;
    const vx = span > 0 ? (last.x - first.x) / span : 0;
    const vy = span > 0 ? (last.y - first.y) / span : 0;
    const speed = Math.hypot(vx, vy); // px per ms

    if (drag.moved < 9) {
      handleRoll({ power: TAP_POWER });
    } else if (drag.moved > 60 && speed > 0.7) {
      handleRoll({ power: Math.min(1, 0.35 + speed / 3.2), direction: [vx, vy] });
    }
  }

  function onThrowButtonPointerDown(e) {
    if (e.button !== 0 || !canRoll) return;
    pointerHandledRef.current = true;
    beginCharge();
  }

  function onThrowButtonPointerUp() {
    if (chargingRef.current) releaseChargeAndRoll();
    setTimeout(() => {
      pointerHandledRef.current = false;
    }, 0);
  }

  function onThrowButtonClick() {
    if (pointerHandledRef.current) return;
    handleRoll({ power: TAP_POWER });
  }

  return {
    canvasRef,
    trayRef,
    burstRef,
    webglReady,
    rolling,
    charging,
    chargeFull,
    suspense,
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

function trayClassName(ctrl, extra = "") {
  const kind = !ctrl.rolling ? resultKind(ctrl.lastResult) : null;
  return [
    "dice3d-tray",
    extra,
    ctrl.trayImpact ? "is-impact" : "",
    ctrl.curseFlash ? "is-curse-flash" : "",
    ctrl.charging ? "is-charging" : "",
    ctrl.suspense ? "is-suspense" : "",
    kind === "lucky" ? "is-lucky-glow" : "",
    kind === "curse" ? "is-curse-glow" : "",
    kind === "shield" ? "is-shield-glow" : "",
    ctrl.rolling ? "is-rolling" : "",
  ]
    .filter(Boolean)
    .join(" ");
}

/* Odds tag: 19 大吉 / 1 大凶 */
function OddsTag() {
  const { t } = useI18n();
  return (
    <span className="dice3d-odds" aria-label={t("十九面大吉，一面大凶")}>
      <em className="is-lucky">{t("大吉")} <b>19</b></em>
      <em className="is-curse">{t("大凶")} <b>1</b></em>
    </span>
  );
}

/* The verdict lands like a hanko seal slammed onto the felt */
function VerdictStamp({ result, streak = 0, compact = false, luckVisible = true }) {
  const { t } = useI18n();
  const kind = result?.darkJadeDeflected ? "shield" : resultKind(result);
  if (!kind) return null;
  const seal = kind === "lucky" ? t("大吉") : result?.darkJadeDeflected ? t("转财") : kind === "shield" ? t("御厄") : t("大凶");
  return (
    <div className={"dice3d-stamp is-" + kind + (compact ? " is-compact" : "")} role="status">
      <span className="dice3d-seal" aria-hidden="true">
        {kind === "shield" ? <PaladinCrestGlyph size={compact ? 18 : 22} /> : kind === "curse" ? <CurseSealGlyph size={compact ? 18 : 22} /> : null}
        <b>{seal}</b>
      </span>
      <span className="dice3d-verdict">
        {kind === "lucky" && (
          <>
            <strong>{streak > 1 ? t("连吉 ×{streak}", { streak }) : t("大吉降临")}</strong>
            <span className="dice3d-gains">
              {luckVisible ? (
                result.luckDelta > 0 ? <em>{t("奇运 +{delta}", { delta: result.luckDelta })}</em> : <em>{t("奇运已满格")}</em>
              ) : (
                <em>{t("奇运蓄能")}</em>
              )}
              {result.coinBonus > 0 && <Coins value={result.coinBonus} sign="+" />}
            </span>
          </>
        )}
        {kind === "shield" && result?.darkJadeDeflected && (
          <>
            <strong>{t("灾祸转横财")}</strong>
            <span className="dice3d-gains">
              <em>{t("073 黑暗翡翠化厄为财")}</em>
              {result.coinBonus > 0 && <Coins value={result.coinBonus} sign="+" />}
            </span>
          </>
        )}
        {kind === "shield" && !result?.darkJadeDeflected && (
          <>
            <strong>{t("圣光御厄")}</strong>
            <span className="dice3d-gains">
              <em>{t("084 圣骑士的首饰挡下大凶")}</em>
              {luckVisible && <em>{t("奇运 +{delta}", { delta: Math.max(0, result.luckDelta || 10) })}</em>}
            </span>
          </>
        )}
        {kind === "curse" && (
          <>
            <strong>{t("厄运降临")}</strong>
            <span className="dice3d-gains">
              <em>{t("积蓄的奇运消散")}</em>
              {luckVisible && <em>{t("余 {luck}", { luck: result.luck })}</em>}
            </span>
          </>
        )}
      </span>
    </div>
  );
}

function HistoryChips({ history }) {
  const { t } = useI18n();
  if (!history.length) return null;
  return (
    <div className="dorias-history-rail" aria-label={t("本局掷骰记录")}>
      <span className="dorias-history-label">{t("本局")}</span>
      <div className="dorias-history-chips">
        {history.map((item) => (
          <span key={item.id} className={"dorias-chip is-" + item.kind}>
            <i>{t(item.label)}</i>
          </span>
        ))}
      </div>
    </div>
  );
}

function TrayCanvas({ ctrl }) {
  const { t } = useI18n();
  return ctrl.webglReady ? (
    <canvas ref={ctrl.canvasRef} className="dice3d-canvas" aria-label={t("№ 025 风险骰子 · 黑曜石二十面体")} />
  ) : (
    <div className="dice3d-fallback">
      <strong>{ctrl.lastResult ? (ctrl.lastResult.isLucky ? t("大吉") : t("大凶")) : t("大吉")}</strong>
    </div>
  );
}

/* ============================================================================
 * COMPACT 3D WIDGET (embedded inside the № 025 CardDetail archive)
 * ============================================================================ */
export function RiskDiceToy({
  luck = 0,
  dice = null,
  ownedCardIds,
  paladinActive = undefined,
  paladinInDeck = false,
  luckVisible = true,
  onLuckUpdated,
  compact = true,
}) {
  const { t, lang } = useI18n();
  const ownsDice = Boolean(dice?.activeInBook ?? ownedCardIds?.has(RISK_DICE_CARD_ID));
  const ownsPaladin = typeof paladinActive === "boolean" ? paladinActive : Boolean(ownedCardIds?.has(PALADIN_CARD_ID));
  const safeDice = dice || computeDiceState({ diceAccrualAt: null, ownsDice });
  const summary = computeLuckSummary(luck);
  const pct = Math.max(0, Math.min(100, Math.round((summary.luck / MAX_LUCK) * 100)));

  const ctrl = useRiskDiceController({ dice: safeDice, onLuckUpdated });

  return (
    <div className={"dice3d-wrap" + (compact ? " is-compact" : "")}>
      <div
        ref={ctrl.trayRef}
        className={trayClassName(ctrl)}
        onPointerDown={ctrl.onTrayPointerDown}
        onPointerMove={ctrl.onTrayPointerMove}
        onPointerUp={ctrl.onTrayPointerUp}
        onPointerCancel={ctrl.onTrayPointerUp}
      >
        <BurstCanvas ref={ctrl.burstRef} />
        <TrayCanvas ctrl={ctrl} />

        <div className="dice3d-overlay-top">
          <OddsTag />
          {ctrl.streak > 0 && (
            <span className={"dice3d-streak" + (ctrl.streak >= 3 ? " is-hot" : "")}>
              <StreakFlameGlyph size={13} />
              <span>{t("连吉 ×{streak}", { streak: ctrl.streak })}</span>
            </span>
          )}
        </div>

        {!ctrl.rolling && <VerdictStamp result={ctrl.lastResult} streak={ctrl.streak} compact luckVisible={luckVisible} />}

        {!ctrl.rolling && !ctrl.charging && !ctrl.lastResult && (
          <div className="dice3d-gesture-hint" aria-hidden="true">
            <GestureOrbitGlyph size={13} />
            <span>{t("拖动赏玩 · 轻点或甩出掷骰")}</span>
          </div>
        )}
      </div>

      <div className="dice3d-hud">
        <div className="dice3d-compact-status">
          <DiceChargePips dice={safeDice} compact />
          <span className="dice3d-cd-text">
            {safeDice.isFull ? (
              t("可掷 {charges}/{max}", { charges: safeDice.charges, max: safeDice.maxCharges })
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
              {t("奇运")} <b>{luckVisible ? summary.luck : (lang === "en" ? "??" : "？？")}</b>{luckVisible ? ` / ${MAX_LUCK}` : ""}
            </span>
            {ownsPaladin ? (
              <em className="gi-seal-chip is-emerald">
                <PaladinCrestGlyph size={11} /> {t("084 防大凶")}
              </em>
            ) : paladinInDeck ? (
              <em className="gi-seal-chip is-coral">
                <PaladinCrestGlyph size={11} /> {t("084 超页未生效")}
              </em>
            ) : null}
          </div>
          <div className="fortune-gauge is-compact" aria-hidden="true">
            <div className="fortune-gauge-fill" style={{ width: `${luckVisible ? pct : 0}%` }} />
            <div className="fortune-gauge-ticks" />
          </div>
        </div>

        <button
          type="button"
          className={"gi-btn dice3d-throw-btn" + (ctrl.charging ? " is-charging" : "") + (ctrl.chargeFull ? " is-full" : "")}
          disabled={!ctrl.canRoll}
          onPointerDown={ctrl.onThrowButtonPointerDown}
          onPointerUp={ctrl.onThrowButtonPointerUp}
          onPointerLeave={ctrl.stopChargeVisuals}
          onClick={ctrl.onThrowButtonClick}
        >
          {safeDice.charges <= 0 ? <HourglassGlyph size={16} /> : <IcosahedronGlyph size={16} />}
          <span>
            {ctrl.rolling
              ? t("骰子翻滚中…")
              : ctrl.charging
                ? ctrl.chargeFull ? t("念已满 · 松手掷出") : t("练 · 蓄念中")
                : safeDice.charges <= 0
                  ? t("筹码回补中 · {time}", { time: formatDiceTime(safeDice.nextInMs) })
                  : t("掷出风险骰子")}
          </span>
          <span className="dorias-ren-meter" aria-hidden="true"><i /></span>
        </button>
      </div>

      {ctrl.error && <small className="dice3d-error">{ctrl.error}</small>}
    </div>
  );
}

/* ============================================================================
 * FULL-VIEWPORT 多利亚斯赌台 · № 025
 * The stage borrows the G.I. card itself: header plates (number · name ·
 * rank-limit), a black card body with a cream picture-window rule around the
 * felt, and a cream description panel in a crimson marbled border as console.
 * ============================================================================ */
export default function RiskDiceStage({
  luck = 0,
  coins = 0,
  dice = null,
  ownedCardIds,
  paladinActive = undefined,
  paladinInDeck = false,
  darkJadeActive = false,
  luckVisible = true,
  onLuckUpdated,
  onClose,
}) {
  const { t, lang, cardNameById } = useI18n();
  const locale = lang === "ja" ? "ja-JP" : lang === "en" ? "en-US" : "zh-CN";
  const plateName = cardNameById(RISK_DICE_CARD_ID, CARD_PLATE.name);
  const plateSub = lang === "ja" ? "RISKY DICE" : CARD_PLATE.kana;
  const ownsDice = Boolean(dice?.activeInBook ?? ownedCardIds?.has(RISK_DICE_CARD_ID));
  const ownsPaladin = typeof paladinActive === "boolean" ? paladinActive : Boolean(ownedCardIds?.has(PALADIN_CARD_ID));
  const ownsPaladinCard = Boolean(ownedCardIds?.has(PALADIN_CARD_ID));
  const safeDice = dice || computeDiceState({ diceAccrualAt: null, ownsDice });
  const summary = computeLuckSummary(luck);
  const pct = Math.max(0, Math.min(100, Math.round((summary.luck / MAX_LUCK) * 100)));
  const cooldownMins = Math.max(1, Math.round(safeDice.intervalMs / 60000));
  const outOfCharges = safeDice.charges <= 0;

  const closeBtnRef = useRef(null);
  const ctrl = useRiskDiceController({ dice: safeDice, onLuckUpdated });

  // Lock page scroll while the casino stage is open (ref-counted!)
  useEffect(() => {
    const prevFocus = document.activeElement;
    const release = acquireScrollLock();
    const raf = requestAnimationFrame(() => closeBtnRef.current?.focus({ preventScroll: true }));
    return () => {
      cancelAnimationFrame(raf);
      release();
      if (prevFocus instanceof HTMLElement && prevFocus !== document.body && prevFocus.isConnected) {
        prevFocus.focus({ preventScroll: true });
      }
    };
  }, []);

  // Escape leaves; hold Space to gather 練, release to throw
  useEffect(() => {
    const onKeyDown = (e) => {
      if (e.key === "Escape") {
        e.preventDefault();
        playClick();
        onClose?.();
        return;
      }
      if (e.code === "Space" && document.activeElement?.tagName !== "INPUT") {
        e.preventDefault();
        if (!e.repeat) ctrl.beginCharge();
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
  const mood = !ctrl.rolling ? resultKind(ctrl.lastResult) : null;

  let throwTitle = t("掷出风险骰子");
  let throwHint = t("按住蓄念 · 松手掷出（空格键同效）");
  if (ctrl.rolling) {
    throwTitle = ctrl.suspense ? t("骰子在棱上摇晃…") : t("骰子翻滚中…");
    throwHint = t("屏息等待定面");
  } else if (ctrl.charging) {
    throwTitle = ctrl.chargeFull ? t("念已满 · 松手掷出") : t("练 · 蓄念中");
    throwHint = t("蓄得越久，骰子飞得越高");
  } else if (outOfCharges) {
    throwTitle = t("筹码回补中 · {time}", { time: formatDiceTime(safeDice.nextInMs) });
    throwHint = t("每 {mins} 分钟回补 1 枚筹码", { mins: cooldownMins });
  } else if (summary.isMaxLuck) {
    throwTitle = t("大吉已满 · 仍可试运");
  }

  return (
    <div
      className={[
        "dorias-stage",
        theaterFocused ? "is-focused" : "",
        ctrl.suspense ? "is-suspense" : "",
        mood ? `is-${mood}-mood` : "",
      ]
        .filter(Boolean)
        .join(" ")}
      role="dialog"
      aria-modal="true"
      aria-label={t("多利亚斯赌台 · № 025 风险骰子")}
    >
      <div className="dorias-backdrop" aria-hidden="true" />
      <div className="dorias-spotlight" aria-hidden="true" />

      <header className="dorias-topbar">
        <div className="dorias-title-block">
          <span className="dorias-eyebrow">{t("DORIAS CASINO · 多利亚斯赌台")}</span>
          <h2 className="gi-plate-row" aria-label={`№ 025 ${plateName} ${plateSub} ${CARD_PLATE.rankLimit}`}>
            <span className="gi-plate is-num" aria-hidden="true">{CARD_PLATE.number}</span>
            <span className="gi-plate is-name" aria-hidden="true">
              <b>{plateName}</b>
              <small>{plateSub}</small>
            </span>
            <span className="gi-plate is-rank" aria-hidden="true">{CARD_PLATE.rankLimit}</span>
          </h2>
        </div>

        <div className="dorias-top-metrics">
          <div className={"dorias-fortune-pill" + (luckVisible && summary.isMaxLuck ? " is-max" : "")}>
            <GreedRingGlyph size={15} />
            <div className="dorias-fp-body">
              <div className="dorias-fp-row">
                <span>{t("奇运积蓄")}</span>
                <b>{luckVisible ? summary.luck : (lang === "en" ? "??" : "？？")}</b>
                {luckVisible && <em>/ {MAX_LUCK}</em>}
              </div>
              <div className="fortune-gauge is-mini" aria-hidden="true">
                <div className="fortune-gauge-fill" style={{ width: `${luckVisible ? pct : 0}%` }} />
                <div className="fortune-gauge-ticks" />
              </div>
            </div>
          </div>

          <div className="dorias-coin-pill" data-coin-target="pulse" aria-label={t("当前金币 {coins}", { coins })}>
            <Coin size="sm" />
            <b>{Number(coins || 0).toLocaleString(locale)}</b>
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
            <span>{t("离开赌台")}</span>
          </button>
        </div>
      </header>

      <div className="dorias-arena-shell">
        <div className="dorias-card-frame">
          <span className="dorias-marquee" aria-hidden="true">
            <i className="is-a" />
            <i className="is-b" />
          </span>

          <div
            ref={ctrl.trayRef}
            className={trayClassName(ctrl, "is-theater")}
            onPointerDown={ctrl.onTrayPointerDown}
            onPointerMove={ctrl.onTrayPointerMove}
            onPointerUp={ctrl.onTrayPointerUp}
            onPointerCancel={ctrl.onTrayPointerUp}
          >
            <BurstCanvas ref={ctrl.burstRef} />
            <TrayCanvas ctrl={ctrl} />

            <div className="dice3d-overlay-top">
              <OddsTag />
              <div className="dorias-top-right-tags">
                {ctrl.charging && (
                  <span className={"dorias-charge-tag" + (ctrl.chargeFull ? " is-full" : "")}>
                    {ctrl.chargeFull ? t("念 · 满") : t("练")}
                  </span>
                )}
                {ctrl.streak > 0 && (
                  <span className={"dice3d-streak" + (ctrl.streak >= 3 ? " is-hot" : "")}>
                    <StreakFlameGlyph size={13} />
                    <span>{t("连吉 ×{streak}", { streak: ctrl.streak })}</span>
                  </span>
                )}
              </div>
            </div>

            <HistoryChips history={ctrl.history} />

            {!ctrl.rolling && <VerdictStamp result={ctrl.lastResult} streak={ctrl.streak} luckVisible={luckVisible} />}

            {!ctrl.rolling && !ctrl.charging && ctrl.history.length === 0 && (
              <div className="dice3d-gesture-hint" aria-hidden="true">
                <GestureOrbitGlyph size={14} />
                <span>{t("拖动赏玩 · 轻点台面掷出 · 朝任意方向甩出")}</span>
              </div>
            )}
          </div>

          <div className="dorias-frame-foot" aria-hidden="true">
            <span>GREED ISLAND · DORIAS</span>
            <span>No.025 · B-30</span>
          </div>
        </div>
      </div>

      <footer className="dorias-console">
        <div className="dorias-charge-panel">
          <div className="dorias-cp-head">
            <span className="dorias-cp-label">{t("掷骰筹码")}</span>
            <strong className="dorias-cp-ratio">
              {safeDice.charges}<small>/{safeDice.maxCharges}</small>
            </strong>
            <span className="dorias-cp-timer">
              {safeDice.isFull ? (
                t("已满")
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
            {t("每 {mins} 分钟回补 1 枚 · 上限 {max} 枚", { mins: cooldownMins, max: safeDice.maxCharges })}
          </small>
        </div>

        <div className="dorias-throw-center">
          <button
            type="button"
            className={
              "gi-btn gi-btn--lg dorias-throw-btn" +
              (ctrl.charging ? " is-charging" : "") +
              (ctrl.chargeFull ? " is-full" : "") +
              (outOfCharges ? " is-cooldown" : "")
            }
            disabled={!ctrl.canRoll}
            onPointerDown={ctrl.onThrowButtonPointerDown}
            onPointerUp={ctrl.onThrowButtonPointerUp}
            onPointerLeave={ctrl.stopChargeVisuals}
            onClick={ctrl.onThrowButtonClick}
          >
            <span className="dorias-throw-medal" aria-hidden="true">
              {outOfCharges ? <HourglassGlyph size={20} /> : <IcosahedronGlyph size={22} />}
            </span>
            <span className="dorias-throw-copy">
              <strong>{throwTitle}</strong>
              <small>{throwHint}</small>
            </span>
            <span className="dorias-ren-meter" aria-hidden="true"><i /></span>
          </button>
          {ctrl.error && <small className="dice3d-error">{ctrl.error}</small>}
        </div>

        <div className="dorias-relics-panel">
          <div className={"dorias-relic-card" + (ownsDice ? " is-active" : "")}>
            <img src={thumbURL(RISK_DICE_CARD_ID, "normal")} alt="" loading="lazy" draggable="false" />
            <div>
              <span className="dorias-relic-no">No.025</span>
              <strong>{cardNameById(RISK_DICE_CARD_ID, "风险骰子")}</strong>
              <span>{t("大吉蓄奇运并赠金币")}</span>
            </div>
          </div>
          <div className={"dorias-relic-card" + (ownsPaladin ? " is-active is-leaf" : " is-missing")}>
            <img src={thumbURL(PALADIN_CARD_ID, "normal")} alt="" loading="lazy" draggable="false" />
            <div>
              <span className="dorias-relic-no">No.084</span>
              <strong>{cardNameById(PALADIN_CARD_ID, "圣骑士的首饰")}</strong>
              <span>
                {ownsPaladin
                  ? t("生效中 · 大凶自动反弹")
                  : paladinInDeck
                    ? t("已在 Book! 但超页未生效 · 请调整出战页")
                    : ownsPaladinCard
                      ? t("未放入 Book! · 放入后挡大凶")
                      : darkJadeActive
                        ? t("未收录 · 073 黑暗翡翠转财护航中")
                        : t("未收录 · 放入 Book! 可挡大凶")}
              </span>
            </div>
          </div>
        </div>
      </footer>
    </div>
  );
}
