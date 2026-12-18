import React, { useCallback, useEffect, useRef, useState } from "react";
import { AlertTriangle, Clock, Eye, Footprints, Shield, Sparkles } from "lucide-react";
import { TrialArtSprite, TrialSceneBackdrop } from "../TrialSceneBackdrop";
import {
  playBubbleMistake,
  playClick,
  playDialClick,
  playGainMaterialize,
  playRadarAlert,
  playResonance,
  playStampThud,
} from "../../../utils/sound";
import "../../../styles/trials-group-b.css";

const STAGE_CONFIG = {
  1: {
    timeLimitSec: 28,
    maxSlips: 2,
    warnMs: 560,
    creepSpeed: 17.5,
    calmMinMs: 900,
    calmMaxMs: 1580,
    scanMinMs: 900,
    scanMaxMs: 1260,
    scanTurnGraceMs: 130,
    fakeoutChance: 0,
    pushbackPct: 22,
  },
  2: {
    timeLimitSec: 25,
    maxSlips: 2,
    warnMs: 390,
    creepSpeed: 16.5,
    calmMinMs: 740,
    calmMaxMs: 1380,
    scanMinMs: 850,
    scanMaxMs: 1180,
    scanTurnGraceMs: 115,
    fakeoutChance: 0.28,
    pushbackPct: 25,
  },
  3: {
    timeLimitSec: 22,
    maxSlips: 1,
    warnMs: 280,
    creepSpeed: 15.5,
    calmMinMs: 620,
    calmMaxMs: 1220,
    scanMinMs: 800,
    scanMaxMs: 1100,
    scanTurnGraceMs: 105,
    fakeoutChance: 0.35,
    pushbackPct: 28,
  },
};

const TWITCH_MS = 280;
const CAUGHT_RECOIL_MS = 460;

function pickStageConfig(difficulty) {
  if (difficulty >= 3) return STAGE_CONFIG[3];
  if (difficulty === 2) return STAGE_CONFIG[2];
  return STAGE_CONFIG[1];
}

function randomRange(min, max) {
  return min + Math.random() * Math.max(0, max - min);
}

/**
 * 053 国王白大甲虫 · 黄昏绝息潜行
 * Explicit state machines:
 *   - beetleState: "calm" | "twitch" | "warn" | "scan"
 *   - hunterStance: "zetsu" | "creeping" | "settling" | "caught"
 */
export default function ZetsuStalkGame({ difficulty = 1, perkActive = false, onWin, onFail }) {
  const cfg = pickStageConfig(difficulty);
  const warnDurationMs = Math.round(cfg.warnMs * (perkActive ? 1.38 : 1));
  const settleDurationMs = perkActive ? 70 : 100;

  const [dist, setDist] = useState(0);
  const [timeLeft, setTimeLeft] = useState(cfg.timeLimitSec);
  const [beetleState, setBeetleState] = useState("calm");
  const [hunterStance, setHunterStance] = useState("zetsu");
  const [holding, setHolding] = useState(false);
  const [slips, setSlips] = useState(0);
  const [footprints, setFootprints] = useState([]);
  const [feedback, setFeedback] = useState(
    difficulty >= 2
      ? "趁暮色未尽按住潜行贴近虫王；触角颤动立刻松手「绝」屏息，提防假动作！"
      : "趁暮色未尽按住林间走廊或按钮潜行贴近虫王，触角颤动立刻松手施展「绝」！"
  );

  // Mutable refs for 60fps RAF & timer consistency
  const doneRef = useRef(false);
  const holdingRef = useRef(false);
  const beetleStateRef = useRef("calm");
  const hunterStanceRef = useRef("zetsu");
  const distRef = useRef(0);
  const slipsRef = useRef(0);
  const timeLeftRef = useRef(cfg.timeLimitSec);
  const settleRemRef = useRef(0);
  const scanStartedAtRef = useRef(0);
  const caughtInScanRef = useRef(false);
  const caughtUntilRef = useRef(0);
  const lastStepDistRef = useRef(0);
  const stepSeqRef = useRef(0);
  const cycleCountRef = useRef(0);
  const streakTwitchRef = useRef(0);
  const onWinRef = useRef(onWin);
  const onFailRef = useRef(onFail);

  useEffect(() => {
    onWinRef.current = onWin;
    onFailRef.current = onFail;
  }, [onWin, onFail]);

  const setStance = useCallback((next) => {
    if (hunterStanceRef.current === next) return;
    hunterStanceRef.current = next;
    setHunterStance(next);
  }, []);

  const startCreep = useCallback(() => {
    if (doneRef.current || holdingRef.current) return;
    holdingRef.current = true;
    settleRemRef.current = settleDurationMs;
    setHolding(true);
    setStance("creeping");
    playClick();
  }, [setStance, settleDurationMs]);

  const stopCreep = useCallback(() => {
    if (!holdingRef.current) return;
    holdingRef.current = false;
    setHolding(false);
    if (!doneRef.current && hunterStanceRef.current !== "caught") {
      settleRemRef.current = settleDurationMs;
      setStance("settling");
    }
  }, [setStance, settleDurationMs]);

  // Global release & Space/Enter keyboard support
  useEffect(() => {
    const onPointerRelease = () => stopCreep();
    const onWindowBlur = () => stopCreep();
    const onKeyDown = (e) => {
      if (e.key === " " || e.key === "Enter") {
        e.preventDefault();
        if (!e.repeat) startCreep();
      }
    };
    const onKeyUp = (e) => {
      if (e.key === " " || e.key === "Enter") {
        e.preventDefault();
        stopCreep();
      }
    };

    window.addEventListener("pointerup", onPointerRelease);
    window.addEventListener("pointercancel", onPointerRelease);
    window.addEventListener("blur", onWindowBlur);
    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("keyup", onKeyUp);
    return () => {
      window.removeEventListener("pointerup", onPointerRelease);
      window.removeEventListener("pointercancel", onPointerRelease);
      window.removeEventListener("blur", onWindowBlur);
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("keyup", onKeyUp);
    };
  }, [startCreep, stopCreep]);

  // Beetle AI state machine: calm -> (twitch -> calm) | (warn -> scan -> calm)
  useEffect(() => {
    let cancelled = false;
    let timerId = 0;

    const transition = (nextState, fromTwitch = false) => {
      if (cancelled || doneRef.current) return;
      beetleStateRef.current = nextState;
      setBeetleState(nextState);

      if (nextState === "calm") {
        caughtInScanRef.current = false;
        const minMs = fromTwitch ? Math.max(460, Math.round(cfg.calmMinMs * 0.72)) : cfg.calmMinMs;
        const maxMs = fromTwitch ? Math.round(cfg.calmMaxMs * 0.85) : cfg.calmMaxMs;
        const baseDelay =
          cycleCountRef.current === 0
            ? Math.min(1250, Math.max(820, randomRange(minMs, maxMs)))
            : randomRange(minMs, maxMs);
        timerId = window.setTimeout(() => {
          if (cancelled || doneRef.current) return;
          const canFakeout =
            cfg.fakeoutChance > 0 &&
            cycleCountRef.current > 0 &&
            streakTwitchRef.current < 2;
          if (canFakeout && Math.random() < cfg.fakeoutChance) {
            streakTwitchRef.current += 1;
            transition("twitch");
          } else {
            streakTwitchRef.current = 0;
            transition("warn");
          }
        }, baseDelay);
      } else if (nextState === "twitch") {
        playRadarAlert(1);
        setFeedback("触角微颤——仔细辨认，随时准备抢步！");
        timerId = window.setTimeout(() => {
          if (cancelled || doneRef.current) return;
          setFeedback("只是虚惊假动作！立刻抓紧暮色向前潜行！");
          transition("calm", true);
        }, TWITCH_MS);
      } else if (nextState === "warn") {
        cycleCountRef.current += 1;
        playRadarAlert(difficulty >= 3 ? 3 : 2);
        setFeedback("虫王巨颚抬起！立刻松手收息施展「绝」！");
        timerId = window.setTimeout(() => transition("scan"), warnDurationMs);
      } else if (nextState === "scan") {
        scanStartedAtRef.current = performance.now();
        playStampThud();
        const scanMs = randomRange(cfg.scanMinMs, cfg.scanMaxMs);
        timerId = window.setTimeout(() => {
          if (cancelled || doneRef.current) return;
          if (!caughtInScanRef.current) {
            setFeedback("完美避开扫视！趁虫王转身继续推进！");
          }
          transition("calm");
        }, scanMs);
      }
    };

    transition("calm");
    return () => {
      cancelled = true;
      window.clearTimeout(timerId);
    };
  }, [
    cfg.calmMaxMs,
    cfg.calmMinMs,
    cfg.fakeoutChance,
    cfg.scanMaxMs,
    cfg.scanMinMs,
    difficulty,
    warnDurationMs,
  ]);

  // 60fps simulation loop: twilight timer, creeping progress, footstep settle & scan detection
  useEffect(() => {
    let rafId = 0;
    let last = performance.now();

    const tick = (now) => {
      if (doneRef.current) return;
      const dt = Math.min(0.05, Math.max(0, (now - last) / 1000));
      last = now;

      // 1. Twilight countdown
      timeLeftRef.current = Math.max(0, timeLeftRef.current - dt);
      setTimeLeft(timeLeftRef.current);
      if (timeLeftRef.current <= 0) {
        doneRef.current = true;
        holdingRef.current = false;
        setHolding(false);
        setFeedback("暮色彻底沉落，国王白大甲虫振翅飞离了巨巢…");
        onFailRef.current?.();
        return;
      }

      // 2. Footstep settle decay after releasing hold
      if (holdingRef.current) {
        settleRemRef.current = settleDurationMs;
      } else if (settleRemRef.current > 0) {
        settleRemRef.current = Math.max(0, settleRemRef.current - dt * 1000);
        if (settleRemRef.current === 0 && now >= caughtUntilRef.current) {
          setStance("zetsu");
          playDialClick();
        }
      } else if (now >= caughtUntilRef.current && hunterStanceRef.current === "caught") {
        setStance("zetsu");
      }

      const activeState = beetleStateRef.current;
      const scanActive =
        activeState === "scan" &&
        now - scanStartedAtRef.current >= cfg.scanTurnGraceMs;
      const detectable = holdingRef.current || settleRemRef.current > 0;

      // 3. Detection during crimson scan
      if (scanActive && detectable && !caughtInScanRef.current) {
        const wasSettlingOnly = !holdingRef.current && settleRemRef.current > 0;
        caughtInScanRef.current = true;
        holdingRef.current = false;
        settleRemRef.current = 0;
        setHolding(false);
        caughtUntilRef.current = now + CAUGHT_RECOIL_MS;
        setStance("caught");

        slipsRef.current += 1;
        setSlips(slipsRef.current);
        distRef.current = Math.max(0, distRef.current - cfg.pushbackPct);
        lastStepDistRef.current = distRef.current;
        setDist(distRef.current);

        if (slipsRef.current >= cfg.maxSlips) {
          doneRef.current = true;
          setFeedback(
            wasSettlingOnly
              ? "松手慢了半拍，残余脚步念气被虫王锁定！"
              : "猩红扫视正面锁定了你的行踪，虫王受惊振翅遁走！"
          );
          onFailRef.current?.();
          return;
        }

        playBubbleMistake();
        setFeedback(
          wasSettlingOnly
            ? `脚步余韵尚未收净被察觉！击退 ${cfg.pushbackPct}%，下次更早松手！`
            : `被虫王猩红扫视抓个正着！震退 ${cfg.pushbackPct}%，稳住呼吸再潜行！`
        );
      } else if (holdingRef.current && activeState !== "scan") {
        // 4. Advance along twilight floor
        distRef.current = Math.min(100, distRef.current + dt * cfg.creepSpeed);
        setDist(distRef.current);
        if (now >= caughtUntilRef.current) {
          setStance("creeping");
        }

        // Drop fading footprints along the moss rail
        if (distRef.current - lastStepDistRef.current >= 7.5) {
          lastStepDistRef.current = distRef.current;
          stepSeqRef.current += 1;
          const pos = distRef.current;
          const id = stepSeqRef.current;
          setFootprints((prev) => [...prev.slice(-3), { id, pos }]);
        }

        if (distRef.current >= 100) {
          doneRef.current = true;
          holdingRef.current = false;
          setHolding(false);
          playGainMaterialize();
          playResonance(true);
          setFeedback("完美贴近！双掌合拢稳稳捕住国王白大甲虫！");
          onWinRef.current?.();
          return;
        }
      }

      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [cfg.creepSpeed, cfg.maxSlips, cfg.pushbackPct, cfg.scanTurnGraceMs, setStance, settleDurationMs]);

  const timeRatio = Math.max(0, Math.min(1, timeLeft / cfg.timeLimitSec));
  const duskOpacity = ((1 - timeRatio) * 0.44).toFixed(3);
  const slipsLeft = Math.max(0, cfg.maxSlips - slips);
  const timeLow = timeLeft <= 5.5;
  const isCaughtAnim = hunterStance === "caught";

  const beetlePillClass =
    beetleState === "scan"
      ? "is-danger"
      : beetleState === "warn" || beetleState === "twitch"
        ? "is-warn"
        : "is-calm";

  const beetlePillText =
    beetleState === "scan"
      ? "猩红扫视 · 屏息不动！"
      : beetleState === "warn"
        ? "触角骤颤 · 立即松手！"
        : beetleState === "twitch"
          ? "触角微颤 · 保持警觉"
          : "虫王漫步 · 抓紧潜行";

  const stanceTagText =
    hunterStance === "caught"
      ? "行踪暴露！"
      : hunterStance === "creeping"
        ? "潜行推进中"
        : hunterStance === "settling"
          ? "念气收敛中…"
          : "「绝」隐息中";

  const badgeText =
    beetleState === "scan"
      ? "猩红扫视"
      : beetleState === "warn"
        ? "! 即将回望"
        : beetleState === "twitch"
          ? "触角轻颤"
          : "悠闲巡行";

  return (
    <div className="dt-arena dt-arena--leaf">
      {/* Compact High-Clarity HUD */}
      <div className="tb-hud">
        <span className={"dt-pill " + (timeLow ? "is-danger" : timeLeft <= 9 ? "is-warn" : "")}>
          <Clock size={13} aria-hidden="true" />
          <span className="tb-num">暮色 {timeLeft.toFixed(1)}s</span>
        </span>
        <span className="dt-pill is-good">
          <Footprints size={13} aria-hidden="true" />
          <span className="tb-num">贴近 {Math.round(dist)}%</span>
        </span>
        <span className={"dt-pill " + (slipsLeft <= 1 ? "is-danger" : "is-warn")}>
          <Shield size={13} aria-hidden="true" />
          <span className="tb-num">
            {cfg.maxSlips === 1 ? "极限容错 1/1" : `容错 ${slipsLeft}/${cfg.maxSlips}`}
          </span>
        </span>
        <span className={"dt-pill " + beetlePillClass}>{beetlePillText}</span>
        {perkActive && (
          <span className="dt-pill tb-perk-chip">
            <Sparkles size={12} aria-hidden="true" />
            <span>紧贴 · 预警+38%</span>
          </span>
        )}
      </div>

      {/* 240px Twilight Forest Parallax Corridor */}
      <div
        className={
          "tb-stalk-stage is-" +
          beetleState +
          (isCaughtAnim ? " is-caught" : "")
        }
        onPointerDown={(e) => {
          e.preventDefault();
          startCreep();
        }}
        role="button"
        tabIndex={0}
        aria-label="按住暮色走廊或下方按钮潜行贴近国王白大甲虫，松手施展绝"
      >
        <TrialSceneBackdrop
          cardId="053"
          showMid={false}
          showNear={true}
          nearOpacity={0.74}
          dim={0.30}
        />

        {/* Progressive twilight darkening veil */}
        <div
          className="tb-stalk-dusk-veil"
          style={{ opacity: duskOpacity }}
          aria-hidden="true"
        />

        {/* Top twilight countdown bar */}
        <div className="tb-stalk-timer-track" aria-hidden="true">
          <div
            className={"tb-stalk-timer-fill" + (timeLow ? " is-low" : "")}
            style={{ transform: `scaleX(${timeRatio.toFixed(4)})` }}
          />
        </div>

        {/* Ambient twilight fireflies */}
        <span className="tb-stalk-mote is-m1" aria-hidden="true" />
        <span className="tb-stalk-mote is-m2" aria-hidden="true" />
        <span className="tb-stalk-mote is-m3" aria-hidden="true" />

        {/* Crimson Vision-Cone Beam */}
        <div className="tb-stalk-beam-wrap" aria-hidden="true">
          <div className="tb-stalk-beam-cone" />
          <div className="tb-stalk-beam-core" />
        </div>

        {/* Scan Danger Vignette */}
        <div className="tb-stalk-danger-vignette" aria-hidden="true" />

        {/* Top-left stealth stance indicator */}
        <div className={"tb-stalk-corner-tag is-" + hunterStance} aria-hidden="true">
          <span>{stanceTagText}</span>
        </div>

        {/* Forest Floor Trail & Hunter Token */}
        <div className="tb-stalk-floor" aria-hidden="true">
          <div className="tb-stalk-rail">
            <div
              className="tb-stalk-rail-fill"
              style={{ transform: `scaleX(${(dist / 100).toFixed(4)})` }}
            />
            <span className="tb-stalk-tick" style={{ left: "25%" }} />
            <span className="tb-stalk-tick" style={{ left: "50%" }} />
            <span className="tb-stalk-tick" style={{ left: "75%" }} />
            <span className="tb-stalk-goal-ring" />

            {footprints.map((fp) => (
              <span
                key={fp.id}
                className="tb-stalk-footprint"
                style={{ left: `${fp.pos.toFixed(1)}%` }}
              />
            ))}

            <div
              className="tb-stalk-hunter-carrier"
              style={{ transform: `translate3d(${dist.toFixed(2)}%, 0, 0)` }}
            >
              <div className={"tb-stalk-hunter is-" + hunterStance}>
                <span className="tb-stalk-ripple" />
                <span className="tb-stalk-ripple is-r2" />
                <span className="tb-stalk-settle-ring" />
                <span className="tb-stalk-hunter-core">
                  {hunterStance === "creeping"
                    ? "潜行"
                    : hunterStance === "settling"
                      ? "收息"
                      : hunterStance === "caught"
                        ? "露形"
                        : "绝"}
                </span>
              </div>
            </div>
          </div>
        </div>

        {/* Real 053 Native-RGBA King White Stag Beetle */}
        <div className={"tb-stalk-beetle-wrap is-" + beetleState} aria-hidden="true">
          <div className="tb-stalk-beetle-aura" />
          <div className={"tb-stalk-badge is-" + beetleState}>
            {beetleState === "scan" ? (
              <Eye size={12} />
            ) : beetleState === "warn" ? (
              <AlertTriangle size={12} />
            ) : null}
            <span>{badgeText}</span>
          </div>
          <div className="tb-stalk-beetle-sprite-box">
            <TrialArtSprite
              cardId="053"
              layer="mid"
              className="tb-stalk-beetle-sprite"
              alt="国王白大甲虫"
            />
          </div>
        </div>
      </div>

      {/* Tactile Hold CTA (also works on track & Space/Enter) */}
      <button
        type="button"
        className={
          "gi-btn gi-btn--lg tb-stalk-hold-btn" +
          (holding ? " is-holding" : "") +
          (beetleState === "scan"
            ? " gi-btn--coral"
            : beetleState === "warn"
              ? ""
              : " gi-btn--leaf")
        }
        onPointerDown={(e) => {
          e.preventDefault();
          startCreep();
        }}
      >
        <span>
          {holding
            ? "松手收息 · 立即施展「绝」"
            : beetleState === "scan"
              ? "虫王扫视中 · 切勿移动！"
              : "按住潜行贴近虫王（支持走廊触控 / 空格键）"}
        </span>
      </button>

      <p className="dt-feedback" aria-live="polite">
        {feedback}
      </p>
    </div>
  );
}
