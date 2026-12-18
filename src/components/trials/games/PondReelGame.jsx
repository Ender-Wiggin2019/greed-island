import React, { useCallback, useEffect, useRef, useState } from "react";
import { ChevronLeft, ChevronRight, Clock, Sparkles, Waves, Zap } from "lucide-react";
import { DesignatedTrialGlyph } from "../../IslandGlyphs";
import { TrialSceneBackdrop } from "../TrialSceneBackdrop";
import {
  playBubbleMistake,
  playBubblePop,
  playClick,
  playRadarAlert,
  playResonance,
  playWaterPour,
} from "../../../utils/sound";
import "../../../styles/trials-group-d.css";

/* ============================================================================
 * 008 不可思议之池 · 三段搏鱼拉锯战 (3-Phase Boss Fishing Tug-of-War)
 *
 * Explicit Fish AI state machine:
 *   "swim" | "telegraph" | "dash" | "surge" | "fatigue"
 *
 * 3-Stage Scaling + 2 Boss Surge Milestones (35% & 70%):
 *   - Stage 1: 36s, +13%/s (1.65x fatigue), -8.5%/s decay, 28% net
 *   - Stage 2: 33s, +12%/s (1.65x fatigue), -10.5%/s decay, 22% net
 *   - Stage 3: 30s, +11.5%/s (1.65x fatigue), -12.5%/s decay, 17.5% net
 * ============================================================================ */

const POND_STAGES = {
  1: {
    timeLimit: 36,
    baseNetWidth: 28,
    gainRate: 13,
    decayRate: 8.5,
    fatigueMult: 1.65,
    swimAgility: 2.35,
    dashSpeed: 58,
    surgeSpeed: 76,
    telegraphSec: 0.45,
    swimWindow: [1.4, 2.25],
    fatigueWindow: [2.1, 2.65],
    feintChance: 0.12,
    dashesPerFatigue: 1,
  },
  2: {
    timeLimit: 33,
    baseNetWidth: 22,
    gainRate: 12,
    decayRate: 10.5,
    fatigueMult: 1.65,
    swimAgility: 3.1,
    dashSpeed: 74,
    surgeSpeed: 92,
    telegraphSec: 0.44,
    swimWindow: [1.05, 1.85],
    fatigueWindow: [1.75, 2.2],
    feintChance: 0.36,
    dashesPerFatigue: 1,
  },
  3: {
    timeLimit: 30,
    baseNetWidth: 17.5,
    gainRate: 11.5,
    decayRate: 12.5,
    fatigueMult: 1.65,
    swimAgility: 3.85,
    dashSpeed: 92,
    surgeSpeed: 106,
    telegraphSec: 0.42,
    swimWindow: [0.8, 1.38],
    fatigueWindow: [1.45, 1.85],
    feintChance: 0.52,
    dashesPerFatigue: 2,
  },
};

const START_PROGRESS = 16;
const SURGE_MILESTONES = [35, 70];

function randRange(min, max) {
  return min + Math.random() * (max - min);
}

function clamp(v, min, max) {
  return Math.max(min, Math.min(max, v));
}

export default function PondReelGame({
  difficulty = 1,
  perkActive = false,
  onWin,
  onFail,
}) {
  const tier = difficulty >= 3 ? 3 : difficulty === 2 ? 2 : 1;
  const cfg = POND_STAGES[tier];
  const netWidth = cfg.baseNetWidth + (perkActive ? 7 : 0);
  const startNetX = (100 - netWidth) / 2;

  const [phase, setPhase] = useState("playing"); // playing | won | escaped | timeout
  const [holding, setHolding] = useState(false);
  const [splashSeq, setSplashSeq] = useState(0);
  const [surgeBanner, setSurgeBanner] = useState("");
  const [surgeWaveSeq, setSurgeWaveSeq] = useState(0);
  const [frame, setFrame] = useState(() => ({
    netX: startNetX,
    fishX: 50,
    facing: 1,
    fishState: "swim", // swim | telegraph | dash | surge | fatigue
    dashDir: 1,
    progress: START_PROGRESS,
    timeLeft: cfg.timeLimit,
    inside: true,
    bossPhase: 1, // 1 | 2 | 3
    surge1Done: false,
    surge2Done: false,
  }));

  // Callback refs prevent parent re-renders from restarting the RAF loop
  const onWinRef = useRef(onWin);
  const onFailRef = useRef(onFail);
  onWinRef.current = onWin;
  onFailRef.current = onFail;

  // Physics & AI mutable state mirrored in refs for 60fps loop
  const doneRef = useRef(false);
  const endTimerRef = useRef(0);
  const bannerTimerRef = useRef(0);
  const holdRef = useRef(false);
  const activePointersRef = useRef(new Set());
  const keyHoldRef = useRef(false);
  const lastClickSoundRef = useRef(0);

  const netXRef = useRef(startNetX);
  const netVelRef = useRef(0);
  const fishXRef = useRef(50);
  const facingRef = useRef(1);
  const fishStateRef = useRef("swim");
  const stateTimerRef = useRef(randRange(cfg.swimWindow[0], cfg.swimWindow[1]));
  const swimTargetRef = useRef(66);
  const swimRetargetRef = useRef(0.75);
  const dashTargetRef = useRef(82);
  const dashDirRef = useRef(1);
  const dashElapsedRef = useRef(0);
  const dashCountRef = useRef(0);
  const surgeLegsLeftRef = useRef(0);
  const surgeLegElapsedRef = useRef(0);
  const surge1DoneRef = useRef(false);
  const surge2DoneRef = useRef(false);
  const fatigueChimedRef = useRef(false);
  const progressRef = useRef(START_PROGRESS);
  const timeLeftRef = useRef(cfg.timeLimit);

  const flashSurgeBanner = useCallback((msg) => {
    setSurgeBanner(msg);
    setSurgeWaveSeq((s) => s + 1);
    window.clearTimeout(bannerTimerRef.current);
    bannerTimerRef.current = window.setTimeout(() => {
      setSurgeBanner("");
      bannerTimerRef.current = 0;
    }, 2200);
  }, []);

  const applyPullStart = useCallback(() => {
    if (doneRef.current) return;
    const wasHolding = holdRef.current;
    holdRef.current = true;
    setHolding(true);
    if (!wasHolding) {
      // Micro-tap pulse: tapping smoothly arrests drift and hovers in place
      if (netVelRef.current < -6) {
        netVelRef.current *= 0.42;
      }
      netVelRef.current = Math.min(54, netVelRef.current + 14.5);
      setSplashSeq((s) => s + 1);
      const now = performance.now();
      if (now - lastClickSoundRef.current > 135) {
        lastClickSoundRef.current = now;
        playClick();
      }
    }
  }, []);

  const syncHoldRelease = useCallback(() => {
    if (activePointersRef.current.size === 0 && !keyHoldRef.current) {
      holdRef.current = false;
      setHolding(false);
    }
  }, []);

  const handlePointerDown = useCallback((e) => {
    if (doneRef.current) return;
    if (e.button !== undefined && e.button !== 0) return;
    activePointersRef.current.add(e.pointerId);
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      /* ignore pointer capture failure on synthetic events */
    }
    applyPullStart();
  }, [applyPullStart]);

  const handlePointerUp = useCallback((e) => {
    activePointersRef.current.delete(e.pointerId);
    syncHoldRelease();
  }, [syncHoldRelease]);

  // Global keyboard Space / Enter / ArrowRight control + blur safety release
  useEffect(() => {
    const onKeyDown = (e) => {
      if (doneRef.current) return;
      if (
        e.key === "Enter" &&
        e.target?.tagName === "BUTTON" &&
        !e.target.classList.contains("dt-pond-pull-btn")
      ) {
        return;
      }
      if (e.key === " " || e.key === "Enter" || e.key === "ArrowRight") {
        e.preventDefault();
        if (!e.repeat) {
          keyHoldRef.current = true;
          applyPullStart();
        }
      }
    };
    const onKeyUp = (e) => {
      if (e.key === " " || e.key === "Enter" || e.key === "ArrowRight") {
        keyHoldRef.current = false;
        syncHoldRelease();
      }
    };
    const onBlur = () => {
      activePointersRef.current.clear();
      keyHoldRef.current = false;
      holdRef.current = false;
      setHolding(false);
    };
    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("keyup", onKeyUp);
    window.addEventListener("blur", onBlur);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("keyup", onKeyUp);
      window.removeEventListener("blur", onBlur);
    };
  }, [applyPullStart, syncHoldRelease]);

  // Core 60fps fishing simulation loop
  useEffect(() => {
    doneRef.current = false;
    holdRef.current = false;
    keyHoldRef.current = false;
    activePointersRef.current.clear();
    netXRef.current = startNetX;
    netVelRef.current = 0;
    fishXRef.current = 50;
    facingRef.current = 1;
    fishStateRef.current = "swim";
    stateTimerRef.current = randRange(cfg.swimWindow[0], cfg.swimWindow[1]);
    swimTargetRef.current = 66;
    swimRetargetRef.current = 0.75;
    dashCountRef.current = 0;
    surgeLegsLeftRef.current = 0;
    surgeLegElapsedRef.current = 0;
    surge1DoneRef.current = false;
    surge2DoneRef.current = false;
    fatigueChimedRef.current = false;
    progressRef.current = START_PROGRESS;
    timeLeftRef.current = cfg.timeLimit;
    setHolding(false);
    setSurgeBanner("");
    setPhase("playing");

    const triggerBossSurge = (milestoneIdx) => {
      const goRight = fishXRef.current < 50;
      dashDirRef.current = goRight ? 1 : -1;
      dashTargetRef.current = goRight ? randRange(78, 91) : randRange(9, 22);
      facingRef.current = dashDirRef.current;
      fishStateRef.current = "surge";
      surgeLegsLeftRef.current = milestoneIdx === 2 && tier >= 2 ? 3 : 2;
      surgeLegElapsedRef.current = 0;
      playWaterPour();
      playRadarAlert(milestoneIdx === 2 ? 3 : 2);
      flashSurgeBanner("鱼王翻腾！水流反向加速！");
    };

    let raf = 0;
    let last = performance.now();
    let elapsed = 0;

    const tick = (now) => {
      if (doneRef.current) return;
      const dt = Math.min(0.04, Math.max(0.001, (now - last) / 1000));
      last = now;
      elapsed += dt;

      // 1. Elastic horizontal capture-net physics (hold pulls right, current drifts left; turbulent surge wave)
      const isSurging = fishStateRef.current === "surge";
      const wavePush = isSurging ? Math.sin(elapsed * 8.5) * 34 + 14 : 0;
      const accel = (holdRef.current ? 196 : -172) + wavePush;
      netVelRef.current += accel * dt;
      netVelRef.current *= Math.exp(-3.35 * dt);
      netVelRef.current = clamp(netVelRef.current, -84, 84);
      netXRef.current += netVelRef.current * dt;

      const maxNetX = 100 - netWidth;
      if (netXRef.current < 0) {
        netXRef.current = 0;
        netVelRef.current = Math.abs(netVelRef.current) * 0.26;
      } else if (netXRef.current > maxNetX) {
        netXRef.current = maxNetX;
        netVelRef.current = -Math.abs(netVelRef.current) * 0.26;
      }

      // 2. Boss Silver Fish state machine: swim -> telegraph -> dash | surge -> fatigue
      const st = fishStateRef.current;
      const phaseBoost = surge2DoneRef.current ? 1.14 : surge1DoneRef.current ? 1.07 : 1;

      if (st === "swim") {
        swimRetargetRef.current -= dt;
        if (swimRetargetRef.current <= 0) {
          const isFeint = Math.random() < cfg.feintChance;
          if (isFeint) {
            const kick = (fishXRef.current > 50 ? -1 : 1) * randRange(16, 28);
            swimTargetRef.current = clamp(fishXRef.current + kick, 10, 90);
            swimRetargetRef.current = randRange(0.32, 0.55);
          } else {
            swimTargetRef.current = randRange(11, 89);
            swimRetargetRef.current = randRange(0.65, 1.25);
          }
        }
        const diff = swimTargetRef.current - fishXRef.current;
        const step =
          diff * Math.min(1, dt * cfg.swimAgility * phaseBoost) +
          Math.sin(elapsed * 2.8) * 6 * dt;
        fishXRef.current = clamp(fishXRef.current + step, 7, 93);
        if (Math.abs(step) > 0.05) {
          facingRef.current = step > 0 ? 1 : -1;
        }

        stateTimerRef.current -= dt;
        if (stateTimerRef.current <= 0) {
          const goRight = fishXRef.current < 50;
          dashTargetRef.current = goRight ? randRange(73, 91) : randRange(9, 27);
          dashDirRef.current = goRight ? 1 : -1;
          facingRef.current = dashDirRef.current;
          fishStateRef.current = "telegraph";
          stateTimerRef.current = cfg.telegraphSec;
          playRadarAlert(tier >= 3 ? 2 : 1);
        }
      } else if (st === "telegraph") {
        // Brief cyan coil-back warning before bursting
        fishXRef.current = clamp(fishXRef.current - dashDirRef.current * 4.5 * dt, 7, 93);
        stateTimerRef.current -= dt;
        if (stateTimerRef.current <= 0) {
          fishStateRef.current = "dash";
          dashElapsedRef.current = 0;
        }
      } else if (st === "dash") {
        dashElapsedRef.current += dt;
        const dist = dashTargetRef.current - fishXRef.current;
        const dir = Math.sign(dist) || dashDirRef.current;
        facingRef.current = dir;
        const move = Math.min(Math.abs(dist), cfg.dashSpeed * phaseBoost * dt);
        fishXRef.current = clamp(fishXRef.current + dir * move, 7, 93);

        if (Math.abs(dashTargetRef.current - fishXRef.current) <= 2.2 || dashElapsedRef.current >= 1.35) {
          dashCountRef.current += 1;
          const shouldFatigue =
            dashCountRef.current === 1 || dashCountRef.current % cfg.dashesPerFatigue === 0;
          if (shouldFatigue) {
            fishStateRef.current = "fatigue";
            const baseFatigue = randRange(cfg.fatigueWindow[0], cfg.fatigueWindow[1]);
            stateTimerRef.current = perkActive ? baseFatigue * 1.35 : baseFatigue;
            fatigueChimedRef.current = false;
            playBubblePop("gold", 1);
          } else {
            fishStateRef.current = "swim";
            swimTargetRef.current = randRange(14, 86);
            swimRetargetRef.current = 0.55;
            stateTimerRef.current = randRange(cfg.swimWindow[0] * 0.75, cfg.swimWindow[1] * 0.9);
          }
        }
      } else if (st === "surge") {
        // Boss Surge milestone: brisk multi-leg zig-zag sweeps across the pond, ending in golden fatigue
        surgeLegElapsedRef.current += dt;
        const dist = dashTargetRef.current - fishXRef.current;
        const dir = Math.sign(dist) || dashDirRef.current;
        facingRef.current = dir;
        const move = Math.min(Math.abs(dist), cfg.surgeSpeed * dt);
        fishXRef.current = clamp(fishXRef.current + dir * move, 8, 92);

        if (Math.abs(dashTargetRef.current - fishXRef.current) <= 2.6 || surgeLegElapsedRef.current >= 0.95) {
          surgeLegsLeftRef.current -= 1;
          surgeLegElapsedRef.current = 0;
          if (surgeLegsLeftRef.current > 0) {
            const nextRight = dashDirRef.current < 0;
            dashDirRef.current = nextRight ? 1 : -1;
            dashTargetRef.current = nextRight ? randRange(74, 90) : randRange(10, 26);
            facingRef.current = dashDirRef.current;
            playClick();
          } else {
            // Rewarding golden fatigue window immediately after weathering the surge!
            fishStateRef.current = "fatigue";
            const baseFatigue = randRange(cfg.fatigueWindow[0], cfg.fatigueWindow[1]) * 1.15;
            stateTimerRef.current = perkActive ? baseFatigue * 1.35 : baseFatigue;
            fatigueChimedRef.current = false;
            playBubblePop("gold", 2);
          }
        }
      } else if (st === "fatigue") {
        // Golden slow-drift bonus window
        const gentleDrift = Math.sin(elapsed * 2.1) * 8.5 * dt;
        fishXRef.current = clamp(fishXRef.current + gentleDrift, 10, 90);
        if (Math.abs(gentleDrift) > 0.03) {
          facingRef.current = gentleDrift > 0 ? 1 : -1;
        }
        stateTimerRef.current -= dt;
        if (stateTimerRef.current <= 0) {
          fishStateRef.current = "swim";
          swimTargetRef.current = randRange(14, 86);
          swimRetargetRef.current = 0.65;
          stateTimerRef.current = randRange(cfg.swimWindow[0], cfg.swimWindow[1]);
        }
      }

      // 3. Tension progress & countdown timer
      timeLeftRef.current = Math.max(0, timeLeftRef.current - dt);
      const inside =
        fishXRef.current >= netXRef.current - 2.2 &&
        fishXRef.current <= netXRef.current + netWidth + 2.2;
      const isGoldBoost = inside && fishStateRef.current === "fatigue";

      if (isGoldBoost && !fatigueChimedRef.current) {
        fatigueChimedRef.current = true;
        playResonance(false);
      }

      const decayFactor = fishStateRef.current === "surge" ? 0.75 : 1;
      const rate = inside
        ? cfg.gainRate * (isGoldBoost ? cfg.fatigueMult : 1)
        : -cfg.decayRate * decayFactor;
      progressRef.current = clamp(progressRef.current + rate * dt, 0, 100);

      // 4. Trigger 35% & 70% Boss Surge Milestones once per run
      if (!surge1DoneRef.current && progressRef.current >= SURGE_MILESTONES[0]) {
        surge1DoneRef.current = true;
        triggerBossSurge(1);
      } else if (!surge2DoneRef.current && progressRef.current >= SURGE_MILESTONES[1]) {
        surge2DoneRef.current = true;
        triggerBossSurge(2);
      }

      const bossPhase = surge2DoneRef.current ? 3 : surge1DoneRef.current ? 2 : 1;

      setFrame({
        netX: netXRef.current,
        fishX: fishXRef.current,
        facing: facingRef.current,
        fishState: fishStateRef.current,
        dashDir: dashDirRef.current,
        progress: progressRef.current,
        timeLeft: timeLeftRef.current,
        inside,
        bossPhase,
        surge1Done: surge1DoneRef.current,
        surge2Done: surge2DoneRef.current,
      });

      if (progressRef.current >= 100) {
        doneRef.current = true;
        holdRef.current = false;
        setHolding(false);
        setPhase("won");
        playWaterPour();
        playResonance(true);
        endTimerRef.current = window.setTimeout(() => {
          onWinRef.current?.();
        }, 260);
        return;
      }

      if (progressRef.current <= 0 || timeLeftRef.current <= 0) {
        doneRef.current = true;
        holdRef.current = false;
        setHolding(false);
        setPhase(timeLeftRef.current <= 0 ? "timeout" : "escaped");
        playBubbleMistake();
        endTimerRef.current = window.setTimeout(() => {
          onFailRef.current?.();
        }, 200);
        return;
      }

      raf = requestAnimationFrame(tick);
    };

    raf = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(raf);
      window.clearTimeout(endTimerRef.current);
      window.clearTimeout(bannerTimerRef.current);
    };
  }, [cfg, flashSurgeBanner, netWidth, perkActive, startNetX, tier]);

  const isGoldBoost = frame.inside && frame.fishState === "fatigue";
  const isSurging = frame.fishState === "surge";
  const timeUrgent = frame.timeLeft <= 6;
  const timeWarn = !timeUrgent && frame.timeLeft <= 11;
  const timeRatio = clamp(frame.timeLeft / cfg.timeLimit, 0, 1);
  const progressRatio = clamp(frame.progress / 100, 0, 1);
  const progressPct = Math.round(frame.progress);

  // GPU-friendly percentage shift relative to the net's own width
  const netTranslatePct = (frame.netX / netWidth) * 100;
  // Curved fishing line SVG path from upper-right rod tip to moving bobber crown
  const netCenterPct = frame.netX + netWidth / 2;
  const lineEndX = 18 + (netCenterPct / 100) * 364;
  const lineEndY = 82;
  const lineSag = holding || frame.inside || isSurging ? 10 : 28;
  const lineCtrlX = (384 + lineEndX) * 0.52;
  const lineCtrlY = (18 + lineEndY) * 0.5 + lineSag;

  const bossPhaseLabel =
    frame.bossPhase === 3
      ? "三段 · 鱼王决胜"
      : frame.bossPhase === 2
        ? "二段 · 暗流激斗"
        : "一段 · 试探遛鱼";

  const fishStateLabel =
    frame.fishState === "surge"
      ? "鱼王狂澜！"
      : frame.fishState === "telegraph"
        ? "蓄力冲刺！"
        : frame.fishState === "dash"
          ? "疾速突进"
          : frame.fishState === "fatigue"
            ? "力竭泛金 · 1.65倍"
            : "银鱼游弋";

  const liveCueText =
    phase === "won"
      ? "银鱼跃网 · 成功上钩！"
      : phase === "timeout"
        ? "时限耗尽 · 鱼线脱手"
        : phase === "escaped"
          ? "银鱼挣脱潜回池底"
          : isSurging
            ? "鱼王翻腾 · 紧跟折返冲刺！"
            : isGoldBoost
              ? "力竭泛金 · 1.65倍极速收线！"
              : frame.fishState === "telegraph"
                ? frame.dashDir > 0
                  ? "闪蓝蓄力 · 即将向右冲刺！"
                  : "闪蓝蓄力 · 即将向左冲刺！"
                : frame.inside
                  ? "光网稳控 · 持续收线中"
                  : "按住水域或按键追上银鱼";

  const feedbackText =
    phase === "won"
      ? "翡翠水花四溅，历经三段拉锯搏斗，通体银亮的秘池鱼王稳稳落入光网！"
      : phase === "timeout"
        ? "倒计时归零，银鱼甩尾滑进了秘池深处。"
        : phase === "escaped"
          ? "收线张力归零，银鱼趁隙挣脱了光网。"
          : isSurging
            ? "鱼王翻腾掀起反向狂澜！扛住折返冲刺即可迎来泛金力竭收线窗口！"
            : frame.fishState === "fatigue"
              ? "银鱼力竭泛起金光！立刻框住它可获得 1.65 倍收线充能！"
              : frame.fishState === "telegraph"
                ? "注意银鱼蓝光蓄力！提前轻点控漂迎向冲刺方向！"
                : "长按水域或按钮向右拉竿，轻点悬停控漂；突破 35% 与 70% 时留意鱼王狂澜！";

  return (
    <div className="dt-arena dt-arena--sea dt-pond-arena">
      <div className="dt-hud dt-pond-hud">
        <span className="dt-pill is-ready dt-pond-phase-pill">
          <Waves size={12} aria-hidden="true" />
          <span>{bossPhaseLabel}</span>
        </span>
        <span
          className={
            "dt-pill dt-pond-timer-pill" +
            (timeUrgent ? " is-urgent" : timeWarn ? " is-warn" : " is-ready")
          }
        >
          <Clock size={13} aria-hidden="true" />
          <span>剩余 {frame.timeLeft.toFixed(1)}s</span>
        </span>
        <span className={"dt-pill dt-pond-state-pill is-" + frame.fishState}>
          {frame.fishState === "fatigue" ? (
            <Sparkles size={12} aria-hidden="true" />
          ) : frame.fishState === "telegraph" || frame.fishState === "surge" ? (
            <Zap size={12} aria-hidden="true" />
          ) : null}
          <span>{fishStateLabel}</span>
        </span>
        {perkActive && (
          <span className="dt-pill dt-pond-perk-pill">
            <span>大丰收加宽网 · 金窗延长</span>
          </span>
        )}
      </div>

      {/* Scenic 230px Parallax Pond Stage (hold anywhere on stage to reel) */}
      <div
        className={
          "dt-pond-stage" +
          (holding ? " is-holding" : "") +
          (isGoldBoost ? " is-gold-boost" : "") +
          (isSurging ? " is-surge" : "")
        }
        role="button"
        tabIndex={0}
        aria-label="按住水域拉竿右移，松手随流左漂"
        onPointerDown={handlePointerDown}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
        onLostPointerCapture={handlePointerUp}
      >
        <TrialSceneBackdrop
          cardId="008"
          showMid={true}
          midOpacity={0.52}
          showNear={true}
          nearOpacity={0.68}
          dim={0.26}
          farClassName="dt-pond-far"
          midClassName="dt-pond-mid"
          nearClassName="dt-pond-near"
        />

        <div className="dt-pond-surface" aria-hidden="true">
          <div className="dt-pond-caustic" />
        </div>

        {/* Dramatic Boss Surge Water-Wave Sweep */}
        {surgeWaveSeq > 0 && (
          <div key={surgeWaveSeq} className="dt-pond-surge-wave" aria-hidden="true" />
        )}

        {/* Boss Surge Callout Banner */}
        {surgeBanner && (
          <div className="dt-pond-surge-banner" aria-live="polite">
            <Waves size={13} aria-hidden="true" />
            <span>{surgeBanner}</span>
          </div>
        )}

        {/* Taut fishing line connecting rod tip to Nen net bobber */}
        <svg
          className="dt-pond-line-svg"
          viewBox="0 0 400 230"
          preserveAspectRatio="none"
          aria-hidden="true"
        >
          <path
            d={`M 384 18 Q ${lineCtrlX.toFixed(1)} ${lineCtrlY.toFixed(1)} ${lineEndX.toFixed(1)} ${lineEndY}`}
            fill="none"
            stroke={
              isSurging
                ? "#ff7a7a"
                : isGoldBoost
                  ? "#ffd23f"
                  : frame.inside
                    ? "#c9f59b"
                    : "rgba(255,246,224,0.72)"
            }
            strokeWidth={holding || isGoldBoost || isSurging ? "2.8" : "2"}
            strokeLinecap="round"
          />
        </svg>

        <div
          className={
            "dt-pond-live-cue" +
            (isSurging
              ? " is-surge"
              : isGoldBoost
                ? " is-gold"
                : frame.fishState === "telegraph"
                  ? " is-telegraph"
                  : frame.inside
                    ? " is-hooked"
                    : "")
          }
        >
          <span>{liveCueText}</span>
        </div>

        <div
          className={
            "dt-pond-rod-tip" +
            (isGoldBoost ? " is-gold" : holding ? " is-pulling" : "")
          }
          aria-hidden="true"
        >
          <span className="dt-pond-rod-dot" />
          <span>{holding ? "拉竿牵引" : "随流回漂"}</span>
        </div>

        {/* Horizontal Water Tension Track */}
        <div className="dt-pond-channel-wrap">
          <div
            className={
              "dt-pond-channel" +
              (frame.inside ? " is-hooked" : "") +
              (isGoldBoost ? " is-gold-boost" : "") +
              (isSurging ? " is-surge" : "")
            }
          >
            <div className="dt-pond-channel-bg" aria-hidden="true">
              <div className={"dt-pond-current" + (isSurging ? " is-reversed" : "")} />
              <div className="dt-pond-ticks">
                <span />
                <span />
                <span />
              </div>
            </div>

            {/* Translucent Glowing Nen Capture Net / Bobber Zone */}
            <div
              className={
                "dt-pond-net" +
                (holding ? " is-pulling" : "") +
                (frame.inside ? " is-hooked" : "") +
                (isGoldBoost ? " is-gold-boost" : "")
              }
              style={{
                width: `${netWidth}%`,
                transform: `translate3d(${netTranslatePct.toFixed(2)}%, 0, 0)`,
              }}
            >
              <span className="dt-pond-net-bobber" />
              <span className="dt-pond-net-core" />
              {isGoldBoost && (
                <>
                  <span className="dt-pond-gold-ripple" />
                  <span className="dt-pond-boost-tag">1.65x</span>
                </>
              )}
              {splashSeq > 0 && (
                <span key={splashSeq} className="dt-pond-splash-ring" />
              )}
              {frame.inside && (
                <span className="dt-pond-sparks">
                  <i className="dt-pond-spark is-1" />
                  <i className="dt-pond-spark is-2" />
                  <i className="dt-pond-spark is-3" />
                </span>
              )}
            </div>

            {/* Lively Silver Pond Fish Actor */}
            <div
              className="dt-pond-fish-carrier"
              style={{ transform: `translate3d(${frame.fishX.toFixed(2)}%, 0, 0)` }}
            >
              <div className={"dt-pond-fish-anchor is-" + frame.fishState}>
                <span className="dt-pond-fish-halo" />
                <span
                  className={
                    "dt-pond-wake " +
                    (frame.facing > 0 ? "is-facing-right" : "is-facing-left")
                  }
                >
                  <i />
                  <i />
                  <i />
                </span>
                {frame.fishState === "telegraph" && (
                  <span className="dt-pond-telegraph-dir">
                    {frame.dashDir < 0 && <ChevronLeft size={11} aria-hidden="true" />}
                    <span>冲刺</span>
                    {frame.dashDir > 0 && <ChevronRight size={11} aria-hidden="true" />}
                  </span>
                )}
                {frame.fishState === "surge" && (
                  <span className="dt-pond-telegraph-dir is-surge">
                    <span>狂澜</span>
                  </span>
                )}
                <span className="dt-pond-fish-body">
                  <span
                    className={
                      "dt-pond-fish-glyph " +
                      (frame.facing > 0 ? "is-facing-right" : "is-facing-left")
                    }
                  >
                    <DesignatedTrialGlyph kind="pond_reel" size={24} />
                  </span>
                </span>
              </div>
            </div>
          </div>

          <div className="dt-pond-channel-hints" aria-hidden="true">
            <span>
              <ChevronLeft size={12} />
              松手随水流左漂
            </span>
            <span>
              按住拉竿右移
              <ChevronRight size={12} />
            </span>
          </div>
        </div>
      </div>

      {/* Horizontal Catch Progress (with 35% & 70% Boss Surge Markers) & Tension Timer Gauges */}
      <div className="dt-pond-gauges">
        <div className="dt-pond-gauge-row">
          <span className="dt-pond-gauge-label">收线进度</span>
          <div
            className="dt-pond-bar-track"
            role="progressbar"
            aria-valuenow={progressPct}
            aria-valuemin={0}
            aria-valuemax={100}
          >
            <div
              className={
                "dt-pond-bar-fill" +
                (isSurging
                  ? " is-surge"
                  : isGoldBoost
                    ? " is-gold"
                    : progressPct < 18
                      ? " is-danger"
                      : "")
              }
              style={{ transform: `scaleX(${progressRatio.toFixed(3)})` }}
            />
            <span
              className={"dt-pond-milestone-mark" + (frame.surge1Done ? " is-passed" : "")}
              style={{ left: "35%" }}
              aria-hidden="true"
            />
            <span
              className={"dt-pond-milestone-mark" + (frame.surge2Done ? " is-passed" : "")}
              style={{ left: "70%" }}
              aria-hidden="true"
            />
          </div>
          <b className="dt-pond-gauge-num">{progressPct}%</b>
        </div>
        <div className="dt-pond-gauge-row">
          <span className="dt-pond-gauge-label is-sub">秘池时限</span>
          <div className="dt-pond-bar-track is-slim">
            <div
              className={
                "dt-pond-time-fill" +
                (timeUrgent ? " is-urgent" : timeWarn ? " is-warn" : "")
              }
              style={{ transform: `scaleX(${timeRatio.toFixed(3)})` }}
            />
          </div>
          <b className={"dt-pond-gauge-num is-sub" + (timeUrgent ? " is-urgent" : "")}>
            {frame.timeLeft.toFixed(1)}s
          </b>
        </div>
      </div>

      {/* Tactile Primary Reel Button */}
      <button
        type="button"
        className={
          "gi-btn gi-btn--lg dt-pond-pull-btn" +
          (isGoldBoost ? "" : " gi-btn--sea") +
          (holding ? " is-holding" : "")
        }
        disabled={phase !== "playing"}
        onPointerDown={handlePointerDown}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
        onLostPointerCapture={handlePointerUp}
      >
        <span>
          {holding
            ? "拉竿牵引中 · 松手随流左漂"
            : "拉竿牵引 · 按住水域或此键（空格键）"}
        </span>
      </button>

      <p className="dt-feedback" aria-live="polite">
        {feedbackText}
      </p>
    </div>
  );
}
