import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Check, Crown, Heart, Lock, Play, Shield, Sparkles, Wind, X, Zap } from "lucide-react";
import {
  SOUFRABI_DODGEBALL_STAGES,
  getMapArenaStageSpec,
  getMapSiteSpec,
} from "../domain/island-map.ts";
import { displayURL } from "../game";
import { prefersReducedMotion } from "../utils/coin-fx";
import { getParallaxCardAsset } from "../utils/parallax-cards.ts";
import { stereoAction } from "../utils/stereo-motion.js";
import { acquireScrollLock } from "../utils/scroll-lock";
import {
  playAffixLine,
  playBubbleMistake,
  playClick,
  playGainMaterialize,
  playPageTurn,
} from "../utils/sound";
import { Coin, Coins } from "./Coin";
import { TrophyCupGlyph } from "./IslandGlyphs";
import StereoDetailFace from "./StereoDetailFace";
import MapChallengeButton from "./MapChallengeButton";
import "../styles/island-map.css";

/* ============================================================================
 * 寿富拉比 · 磊札躲避球场 (60fps Arcade Action Minigame)
 *
 * Core Arcade Loop (~25-30s per full clear):
 *   - Move left/right via Mouse hover, Touch drag, or Arrow / A-D keys.
 *   - Press Space / Click / Tap Dash button for a crisp invulnerable side-dash.
 *   - Red cannonballs & Violet devil-relay curveballs -> DODGE!
 *     (Skimming close triggers a heroic GRAZE spark & charges the counter opening!)
 *   - Golden glowing Counter Orb -> MOVE INTO IT to CATCH & SPIKE BACK at Razor!
 *   - 3 Counter-Spikes clear all 3 waves -> unlocks SS★ Stereo #002 一坪的海岸线
 *     & permanent achievement 「海岸接杀王」!
 * ============================================================================ */

const COURT_W = 520;
const COURT_H = 380;
const COURT_PAD_X = 32;
const COURT_TOP = 24;
const COURT_BOT = 356;
const NET_Y = 192;
const PLAYER_Y = 312;
const RAZOR_Y = 74;
const DEVIL_L = { x: 64, y: 126, label: "No.4" };
const DEVIL_R = { x: 456, y: 126, label: "No.6" };
const PLAYER_MIN_X = COURT_PAD_X + 24;
const PLAYER_MAX_X = COURT_W - COURT_PAD_X - 24;
const PLAYER_DRAW_R = 17;
const PLAYER_HURT_R = 11.5; // forgiving bullet-hell inner hurtbox
const PLAYER_GRAZE_R = 32;
const PLAYER_CATCH_R = 30;
const DASH_DURATION = 0.2;

const STAGE_ARENA_CONFIG = {
  1: {
    stage: 1,
    totalWaves: 3,
    maxHp: 3,
    dashCooldown: 0.85,
    telegraphScale: 1,
    patrolBonus: 0,
    waves: [
      { wave: 1, title: "第一波 · 炮弹直球", ballsBeforeCounter: 3, baseSpeed: 268, volleyGap: 1.06 },
      { wave: 2, title: "第二波 · 恶魔折返曲球", ballsBeforeCounter: 4, baseSpeed: 298, volleyGap: 0.96 },
      { wave: 3, title: "决胜波 · 合体双球扣杀", ballsBeforeCounter: 4, baseSpeed: 324, volleyGap: 0.88 },
    ],
  },
  2: {
    stage: 2,
    totalWaves: 4,
    maxHp: 3,
    dashCooldown: 0.8,
    telegraphScale: 0.9,
    patrolBonus: 18,
    waves: [
      { wave: 1, title: "第一波 · 高速炮弹直球", ballsBeforeCounter: 3, baseSpeed: 305, volleyGap: 0.95 },
      { wave: 2, title: "第二波 · 恶魔折返连袭", ballsBeforeCounter: 4, baseSpeed: 335, volleyGap: 0.86 },
      { wave: 3, title: "第三波 · 扇形双球封锁", ballsBeforeCounter: 4, baseSpeed: 362, volleyGap: 0.8 },
      { wave: 4, title: "决胜波 · 双翼交叉绝杀", ballsBeforeCounter: 5, baseSpeed: 386, volleyGap: 0.74 },
    ],
  },
  3: {
    stage: 3,
    totalWaves: 5,
    maxHp: 2,
    dashCooldown: 0.74,
    telegraphScale: 0.82,
    patrolBonus: 36,
    waves: [
      { wave: 1, title: "第一波 · 极速炮弹直球", ballsBeforeCounter: 3, baseSpeed: 336, volleyGap: 0.88 },
      { wave: 2, title: "第二波 · 双翼恶魔折返", ballsBeforeCounter: 4, baseSpeed: 364, volleyGap: 0.8 },
      { wave: 3, title: "第三波 · 三叉裂空封锁", ballsBeforeCounter: 4, baseSpeed: 388, volleyGap: 0.75 },
      { wave: 4, title: "第四波 · 双翼交叉轰炸", ballsBeforeCounter: 5, baseSpeed: 408, volleyGap: 0.7 },
      { wave: 5, title: "终极波 · 十四恶魔合体扣杀", ballsBeforeCounter: 5, baseSpeed: 426, volleyGap: 0.65 },
    ],
  },
};

function getStageArenaCfg(stage) {
  const s = Number(stage) >= 3 ? 3 : Number(stage) === 2 ? 2 : 1;
  return STAGE_ARENA_CONFIG[s];
}

function clamp(v, lo, hi) {
  return Math.max(lo, Math.min(hi, v));
}

function anchorPointOf(el) {
  if (!el || typeof el.getBoundingClientRect !== "function") return null;
  const r = el.getBoundingClientRect();
  if (!(r.width > 0 || r.height > 0)) return null;
  return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
}

function createInitialSim(stage = 1, startWave = 1) {
  const sc = getStageArenaCfg(stage);
  const w = clamp(startWave, 1, sc.totalWaves);
  return {
    running: false,
    stage: sc.stage,
    totalWaves: sc.totalWaves,
    maxHp: sc.maxHp,
    dashCooldownMax: sc.dashCooldown,
    wave: w,
    playerHp: sc.maxHp,
    bossHp: sc.totalWaves - w + 1,
    playerX: COURT_W / 2,
    playerVx: 0,
    pointerX: null,
    keys: { left: false, right: false },
    dashTimer: 0,
    dashCooldown: 0,
    dashDir: 1,
    invulnTimer: 0,
    razorX: COURT_W / 2,
    razorDir: 1,
    razorHitFlash: 0,
    razorRecoil: 0,
    devilFlashL: 0,
    devilFlashR: 0,
    volleysThrown: 0,
    counterActive: false,
    throwCooldown: 0.7,
    telegraph: null, // { kind, fromX, fromY, targets: [{vx,vy,endX,endY,relaySide?}], timer, duration, relaySide }
    balls: [],
    afterimages: [],
    particles: [],
    popups: [],
    shockwaves: [],
    hitstop: 0,
    shake: 0,
    bannerText: "",
    bannerTimer: 0,
    grazes: 0,
    elapsed: 0,
    syncLock: false,
  };
}

/**
 * Dedicated 60fps 3-Stage Arcade Action Dodgeball Modal for Soufrabi Lighthouse Court.
 *
 * @param {{
 *   match: any,
 *   siteStages?: import("../domain/island-map.ts").MapArenaStageView[] | null,
 *   recommendedStage?: import("../domain/island-map.ts").MapArenaStage,
 *   byId: ReadonlyMap<string, any> | null,
 *   coins?: number | null,
 *   now?: number,
 *   autoStart?: boolean,
 *   onStart?: (siteId: string, retry?: import("../domain/island-map.ts").MapRetryRequest, stage?: import("../domain/island-map.ts").MapArenaStage) => Promise<any>,
 *   onPlay?: (siteId: string, choice: string, el?: any) => Promise<any>,
 *   onInspectCard?: ((card: any, variant: string) => void) | null,
 *   onClose?: () => void,
 * }} props
 */
export default function DodgeballArenaModal({
  match: initialMatch,
  siteStages = null,
  recommendedStage = 1,
  byId,
  coins = null,
  now,
  autoStart = false,
  onStart,
  onPlay,
  onInspectCard = null,
  onClose,
}) {
  const [match, setMatch] = useState(initialMatch || null);
  const initialStage = Number(initialMatch?.stage) || (Number(initialMatch?.totalRounds) >= 5 ? 3 : Number(initialMatch?.totalRounds) === 4 ? 2 : 1);
  const initialCfg = getStageArenaCfg(initialStage);
  const initialStatus = initialMatch?.status || "active";
  const [nextStage, setNextStage] = useState(() => initialStage || recommendedStage || 1);
  const [uiState, setUiState] = useState(() =>
    initialStatus === "champion"
      ? "champion"
      : initialStatus === "eliminated"
        ? "eliminated"
        : autoStart
          ? "playing"
          : "ready",
  ); // ready | playing | eliminated | champion
  const [hud, setHud] = useState(() => {
    const startW = clamp(Number(initialMatch?.round) || 1, 1, initialCfg.totalWaves);
    return {
      stage: initialCfg.stage,
      totalWaves: initialCfg.totalWaves,
      maxHp: initialCfg.maxHp,
      wave: startW,
      playerHp: initialCfg.maxHp,
      bossHp: initialCfg.totalWaves - startW + 1,
      grazes: 0,
      dashReady: true,
      counterIncoming: false,
    };
  });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const canvasRef = useRef(null);
  const closeRef = useRef(null);
  const startBtnRef = useRef(null);
  const simRef = useRef(createInitialSim(initialStage, Number(initialMatch?.round) || 1));
  const mountedRef = useRef(true);
  const onPlayRef = useRef(onPlay);
  onPlayRef.current = onPlay;

  const matchStage = Number(match?.stage) || (Number(match?.totalRounds) >= 5 ? 3 : Number(match?.totalRounds) === 4 ? 2 : 1);
  const stageSpec = useMemo(() => getMapArenaStageSpec("soufrabi_dodgeball", matchStage) || SOUFRABI_DODGEBALL_STAGES[0], [matchStage]);
  const stageList = useMemo(() => (Array.isArray(siteStages) && siteStages.length === 3 ? siteStages : null), [siteStages]);

  useEffect(() => {
    if (!stageList) return;
    setNextStage((cur) => {
      if (uiState === "champion" && recommendedStage) return recommendedStage;
      const valid = stageList.find((s) => s.stage === cur && s.unlocked);
      return valid ? cur : (recommendedStage || 1);
    });
  }, [stageList, uiState, recommendedStage]);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  useEffect(() => {
    const prevFocus = document.activeElement;
    const release = acquireScrollLock();
    const raf = requestAnimationFrame(() => {
      (startBtnRef.current || closeRef.current)?.focus({ preventScroll: true });
    });
    return () => {
      cancelAnimationFrame(raf);
      release();
      if (prevFocus instanceof HTMLElement && prevFocus !== document.body && prevFocus.isConnected) {
        prevFocus.focus({ preventScroll: true });
      }
    };
  }, []);

  const site = useMemo(() => getMapSiteSpec("soufrabi_dodgeball"), []);
  const rewardCardId = site?.rewardCardId || "002";
  const rewardCard = byId?.get?.(rewardCardId) || {
    id: rewardCardId,
    number: "002",
    name: "一坪的海岸线",
    rank: "SS",
  };
  const stereoAsset = useMemo(() => getParallaxCardAsset(rewardCardId), [rewardCardId]);
  const stereoTapHint = stereoAction(rewardCardId);
  const reward = match?.rewardClaimed || null;

  const triggerDash = useCallback(() => {
    const sim = simRef.current;
    if (!sim.running || sim.dashCooldown > 0 || sim.dashTimer > 0) return;
    let dir = 0;
    if (sim.keys.left && !sim.keys.right) dir = -1;
    else if (sim.keys.right && !sim.keys.left) dir = 1;
    else if (sim.pointerX != null && Math.abs(sim.pointerX - sim.playerX) > 10) {
      dir = sim.pointerX > sim.playerX ? 1 : -1;
    } else {
      // Smart dodge direction: dash away from nearest incoming red/violet ball (or toward golden counter ball!)
      const counterBall = sim.balls.find((b) => b.kind === "counter" && b.vy > 0);
      if (counterBall) {
        dir = counterBall.x >= sim.playerX ? 1 : -1;
      } else {
        let nearest = null;
        let bestDist = Infinity;
        for (const b of sim.balls) {
          if (b.kind === "return") continue;
          const d = Math.hypot(b.x - sim.playerX, b.y - PLAYER_Y);
          if (d < bestDist) {
            bestDist = d;
            nearest = b;
          }
        }
        if (nearest) {
          dir = nearest.x >= sim.playerX ? -1 : 1;
        } else {
          dir = sim.playerX > COURT_W / 2 ? -1 : 1;
        }
      }
    }
    sim.dashDir = dir;
    sim.dashTimer = DASH_DURATION;
    sim.dashCooldown = sim.dashCooldownMax || 0.85;
    sim.invulnTimer = Math.max(sim.invulnTimer, DASH_DURATION + 0.06);
    sim.pointerX = null;
    playClick();
    for (let i = 0; i < 8; i += 1) {
      sim.particles.push({
        x: sim.playerX,
        y: PLAYER_Y,
        vx: -dir * (80 + Math.random() * 140),
        vy: (Math.random() - 0.5) * 90,
        r: 3 + Math.random() * 3,
        color: "#8ff5e8",
        life: 0.28 + Math.random() * 0.12,
        maxLife: 0.4,
      });
    }
    setHud((h) => (h.dashReady ? { ...h, dashReady: false } : h));
  }, []);

  const beginPlaying = useCallback(
    async (freshStart = false, retry = undefined, overrideStage = null) => {
      if (busy) return;
      playClick();
      setError("");
      let chosenStage = overrideStage ?? (freshStart ? nextStage : matchStage) ?? 1;
      let sc = getStageArenaCfg(chosenStage);
      let startWave = clamp(Number(match?.round) || 1, 1, sc.totalWaves);
      if (freshStart || match?.status !== "active") {
        if (onStart) {
          setBusy(true);
          try {
            const res = await onStart("soufrabi_dodgeball", retry, chosenStage);
            if (!mountedRef.current) return;
            if (res?.match) {
              setMatch(res.match);
              chosenStage = Number(res.match.stage) || chosenStage;
              sc = getStageArenaCfg(chosenStage);
              startWave = clamp(Number(res.match.round) || 1, 1, sc.totalWaves);
            } else {
              startWave = 1;
            }
          } catch (err) {
            if (mountedRef.current) setError(err?.message || "球场正忙，请稍后再试。");
            setBusy(false);
            return;
          } finally {
            if (mountedRef.current) setBusy(false);
          }
        } else {
          startWave = 1;
        }
      }
      const nextSim = createInitialSim(chosenStage, startWave);
      nextSim.running = true;
      nextSim.bannerText = sc.waves[startWave - 1].title;
      nextSim.bannerTimer = 1.4;
      simRef.current = nextSim;
      setHud({
        stage: sc.stage,
        totalWaves: sc.totalWaves,
        maxHp: sc.maxHp,
        wave: startWave,
        playerHp: sc.maxHp,
        bossHp: sc.totalWaves - startWave + 1,
        grazes: 0,
        dashReady: true,
        counterIncoming: false,
      });
      setUiState("playing");
      playPageTurn();
    },
    [busy, match?.round, match?.status, matchStage, nextStage, onStart],
  );

  // Auto-start when opened with autoStart prop (used in Storybook showcase!)
  useEffect(() => {
    if (autoStart && uiState === "playing") {
      const s = simRef.current;
      if (!s.running) {
        const sc = getStageArenaCfg(s.stage);
        s.running = true;
        s.bannerText = sc.waves[clamp(s.wave - 1, 0, sc.waves.length - 1)].title;
        s.bannerTimer = 1.3;
      }
    }
  }, [autoStart, uiState]);

  // Keyboard controls (Arrows / A-D to move, Space to Dash, Escape to close)
  useEffect(() => {
    const onKeyDown = (e) => {
      if (e.key === "Escape") {
        if (busy) return;
        e.preventDefault();
        playClick();
        onClose?.();
        return;
      }
      if (uiState === "ready" && (e.key === " " || e.key === "Enter")) {
        e.preventDefault();
        void beginPlaying(false);
        return;
      }
      if (uiState !== "playing") return;
      if (e.key === "ArrowLeft" || e.key === "a" || e.key === "A") {
        e.preventDefault();
        simRef.current.keys.left = true;
        simRef.current.pointerX = null;
      } else if (e.key === "ArrowRight" || e.key === "d" || e.key === "D") {
        e.preventDefault();
        simRef.current.keys.right = true;
        simRef.current.pointerX = null;
      } else if (e.key === " ") {
        e.preventDefault();
        triggerDash();
      }
    };
    const onKeyUp = (e) => {
      if (e.key === "ArrowLeft" || e.key === "a" || e.key === "A") {
        simRef.current.keys.left = false;
      } else if (e.key === "ArrowRight" || e.key === "d" || e.key === "D") {
        simRef.current.keys.right = false;
      }
    };
    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("keyup", onKeyUp);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("keyup", onKeyUp);
    };
  }, [beginPlaying, busy, onClose, triggerDash, uiState]);

  // Main 60fps Canvas Loop (runs smoothly during "ready", "playing", and "eliminated" backdrop)
  useEffect(() => {
    if (uiState === "champion") return undefined;
    const canvas = canvasRef.current;
    if (!canvas) return undefined;
    const ctx = canvas.getContext("2d");
    if (!ctx) return undefined;

    const reduced = prefersReducedMotion();
    const speedScale = reduced ? 0.84 : 1;
    let rafId = 0;
    let lastTs = performance.now();

    function spawnParticles(sim, x, y, color, count, speed = 170) {
      for (let i = 0; i < count; i += 1) {
        const ang = (Math.PI * 2 * i) / count + (Math.random() - 0.5) * 0.4;
        const sp = speed * (0.45 + Math.random() * 0.75);
        sim.particles.push({
          x,
          y,
          vx: Math.cos(ang) * sp,
          vy: Math.sin(ang) * sp,
          r: 2.5 + Math.random() * 3.5,
          color,
          life: 0.32 + Math.random() * 0.25,
          maxLife: 0.57,
        });
      }
    }

    function addPopup(sim, x, y, text, color = "#ffe98a") {
      sim.popups.push({ x, y, text, color, life: 0.85, maxLife: 0.85 });
    }

    function startTelegraph(sim) {
      const sc = getStageArenaCfg(sim.stage);
      const cfg = sc.waves[clamp(sim.wave - 1, 0, sc.waves.length - 1)];
      const needCounter = !sim.counterActive && sim.volleysThrown >= cfg.ballsBeforeCounter;
      const fromX = sim.razorX;
      const fromY = RAZOR_Y + 18;
      const tScale = sc.telegraphScale;

      if (needCounter) {
        // Golden Counter Ball! Aimed toward a fair reachable lane near player
        const offset = (Math.random() - 0.5) * 140;
        const targetX = clamp(sim.playerX + offset, PLAYER_MIN_X + 26, PLAYER_MAX_X - 26);
        const dx = targetX - fromX;
        const dy = PLAYER_Y - fromY;
        const len = Math.hypot(dx, dy) || 1;
        const spd = cfg.baseSpeed * 0.8 * speedScale;
        sim.telegraph = {
          kind: "counter",
          fromX,
          fromY,
          timer: 0,
          duration: 0.44 * tScale,
          targets: [{ vx: (dx / len) * spd, vy: (dy / len) * spd, endX: targetX, endY: PLAYER_Y }],
        };
        sim.counterActive = true;
        addPopup(sim, fromX, RAZOR_Y - 26, "黄金机会球！接杀反轰！", "#ffd23f");
        setHud((h) => ({ ...h, counterIncoming: true }));
        return;
      }

      // Choose stage & wave-appropriate danger pitch!
      const roll = Math.random();

      // Stage 2 Wave 4 & Stage 3 Wave 4-5: Dual-Wing Devil Crossfire Relay!
      if (sim.wave >= 4 && roll < 0.44) {
        const passSpd = 440 * speedScale;
        const targets = [
          { side: "left", devil: DEVIL_L },
          { side: "right", devil: DEVIL_R },
        ].map(({ side, devil }) => {
          const dx = devil.x - fromX;
          const dy = devil.y - fromY;
          const len = Math.hypot(dx, dy) || 1;
          return {
            vx: (dx / len) * passSpd,
            vy: (dy / len) * passSpd,
            endX: devil.x,
            endY: devil.y,
            relaySide: side,
          };
        });
        sim.telegraph = {
          kind: "relay",
          relaySide: null,
          fromX,
          fromY,
          timer: 0,
          duration: 0.4 * tScale,
          targets,
        };
        return;
      }

      // Stage 3 Wave 3 & Wave 5: 3-Ball Trident Fan (wide safe dodge lanes!)
      if (sim.stage >= 3 && sim.wave >= 3 && roll >= 0.44 && roll < 0.74) {
        const aimX = clamp(sim.playerX + (Math.random() - 0.5) * 24, PLAYER_MIN_X + 54, PLAYER_MAX_X - 54);
        const dx = aimX - fromX;
        const dy = PLAYER_Y - fromY;
        const baseAng = Math.atan2(dy, dx);
        const spd = cfg.baseSpeed * 0.92 * speedScale;
        const targets = [-0.34, 0, 0.34].map((da) => {
          const a = baseAng + da;
          const vx = Math.cos(a) * spd;
          const vy = Math.sin(a) * spd;
          const t = (PLAYER_Y - fromY) / Math.max(40, vy);
          return { vx, vy, endX: fromX + vx * t, endY: PLAYER_Y };
        });
        sim.telegraph = {
          kind: "split",
          fromX,
          fromY,
          timer: 0,
          duration: 0.46 * tScale,
          targets,
        };
        return;
      }

      if (sim.wave >= 2 && roll < 0.54) {
        // Devil Relay Curveball! Pass to wing devil -> angled cross-court spike!
        const relaySide = fromX < COURT_W / 2 ? "right" : "left";
        const devil = relaySide === "left" ? DEVIL_L : DEVIL_R;
        const dx = devil.x - fromX;
        const dy = devil.y - fromY;
        const len = Math.hypot(dx, dy) || 1;
        const passSpd = 420 * speedScale;
        sim.telegraph = {
          kind: "relay",
          relaySide,
          fromX,
          fromY,
          timer: 0,
          duration: 0.36 * tScale,
          targets: [{ vx: (dx / len) * passSpd, vy: (dy / len) * passSpd, endX: devil.x, endY: devil.y, relaySide }],
        };
        return;
      }

      if (sim.wave >= 3 && roll >= 0.54) {
        // Twin Diverging Barrage (two crisp lanes with a safe gap right between or outside!)
        const aimX = clamp(sim.playerX + (Math.random() - 0.5) * 28, PLAYER_MIN_X + 42, PLAYER_MAX_X - 42);
        const dx = aimX - fromX;
        const dy = PLAYER_Y - fromY;
        const baseAng = Math.atan2(dy, dx);
        const spread = sim.stage >= 2 ? 0.22 : 0.24;
        const spd = cfg.baseSpeed * 0.96 * speedScale;
        const targets = [-spread, spread].map((da) => {
          const a = baseAng + da;
          const vx = Math.cos(a) * spd;
          const vy = Math.sin(a) * spd;
          const t = (PLAYER_Y - fromY) / Math.max(40, vy);
          return { vx, vy, endX: fromX + vx * t, endY: PLAYER_Y };
        });
        sim.telegraph = {
          kind: "split",
          fromX,
          fromY,
          timer: 0,
          duration: 0.44 * tScale,
          targets,
        };
        return;
      }

      // Classic Cannon Straightball
      const aimX = clamp(sim.playerX + (Math.random() - 0.5) * 44, PLAYER_MIN_X + 12, PLAYER_MAX_X - 12);
      const dx = aimX - fromX;
      const dy = PLAYER_Y - fromY;
      const len = Math.hypot(dx, dy) || 1;
      const spd = cfg.baseSpeed * speedScale;
      sim.telegraph = {
        kind: "straight",
        fromX,
        fromY,
        timer: 0,
        duration: 0.4 * tScale,
        targets: [{ vx: (dx / len) * spd, vy: (dy / len) * spd, endX: aimX, endY: PLAYER_Y }],
      };
    }

    function handleWaveCleared(sim) {
      if (sim.syncLock) return;
      sim.syncLock = true;
      const sc = getStageArenaCfg(sim.stage);
      const clearedWave = sim.wave;
      const isFinal = clearedWave >= sim.totalWaves;
      const origin = anchorPointOf(canvasRef.current);

      if (isFinal) {
        playAffixLine("SS", { exclusive: true, index: 0 });
      } else {
        playGainMaterialize();
      }

      const nextWave = Math.min(sim.totalWaves, clearedWave + 1);
      const nextBossHp = Math.max(0, sim.totalWaves - clearedWave);

      setHud((h) => ({
        ...h,
        wave: isFinal ? sim.totalWaves : nextWave,
        bossHp: nextBossHp,
        counterIncoming: false,
      }));

      void (async () => {
        try {
          if (onPlayRef.current) {
            const res = await onPlayRef.current("soufrabi_dodgeball", "wave_clear", origin);
            if (!mountedRef.current) return;
            if (res?.match) setMatch(res.match);
            if (res?.won || isFinal) {
              sim.running = false;
              setUiState("champion");
              return;
            }
          } else if (isFinal) {
            sim.running = false;
            setUiState("champion");
            return;
          }
          // Escalate smoothly into the next wave inside the live arena!
          sim.wave = nextWave;
          sim.bossHp = nextBossHp;
          sim.volleysThrown = 0;
          sim.counterActive = false;
          sim.throwCooldown = 1.0;
          sim.balls = [];
          sim.telegraph = null;
          sim.bannerText = sc.waves[clamp(nextWave - 1, 0, sc.waves.length - 1)].title;
          sim.bannerTimer = 1.4;
          sim.syncLock = false;
        } catch (err) {
          if (!mountedRef.current) return;
          setError(err?.message || "同步进度失败，请重试。");
          sim.syncLock = false;
        }
      })();
    }

    function handlePlayerDefeat(sim) {
      if (sim.syncLock) return;
      sim.syncLock = true;
      sim.running = false;
      playBubbleMistake();
      void (async () => {
        try {
          if (onPlayRef.current) {
            const res = await onPlayRef.current("soufrabi_dodgeball", "defeat", null);
            if (mountedRef.current && res?.match) setMatch(res.match);
          }
        } catch {
          /* local defeat view still shows cleanly */
        } finally {
          if (mountedRef.current) setUiState("eliminated");
        }
      })();
    }

    function update(dt) {
      const sim = simRef.current;
      sim.elapsed += dt;

      if (sim.hitstop > 0) {
        sim.hitstop = Math.max(0, sim.hitstop - dt);
        return;
      }

      if (sim.shake > 0) sim.shake = Math.max(0, sim.shake - dt * 28);
      if (sim.razorHitFlash > 0) sim.razorHitFlash = Math.max(0, sim.razorHitFlash - dt);
      if (sim.razorRecoil > 0) sim.razorRecoil = Math.max(0, sim.razorRecoil - dt);
      if (sim.devilFlashL > 0) sim.devilFlashL = Math.max(0, sim.devilFlashL - dt);
      if (sim.devilFlashR > 0) sim.devilFlashR = Math.max(0, sim.devilFlashR - dt);
      if (sim.bannerTimer > 0) sim.bannerTimer = Math.max(0, sim.bannerTimer - dt);

      // Razor smooth court patrol
      const sc = getStageArenaCfg(sim.stage);
      const patrolSpd = sim.running ? 92 + sc.patrolBonus + sim.wave * 20 : 58;
      if (!sim.telegraph) {
        sim.razorX += sim.razorDir * patrolSpd * dt;
        if (sim.razorX > COURT_W - 110) {
          sim.razorX = COURT_W - 110;
          sim.razorDir = -1;
        } else if (sim.razorX < 110) {
          sim.razorX = 110;
          sim.razorDir = 1;
        }
      }

      // Particles, shockwaves & popups always tick
      for (let i = sim.particles.length - 1; i >= 0; i -= 1) {
        const p = sim.particles[i];
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.vx *= 0.94;
        p.vy *= 0.94;
        p.life -= dt;
        if (p.life <= 0) sim.particles.splice(i, 1);
      }
      for (let i = sim.shockwaves.length - 1; i >= 0; i -= 1) {
        const sw = sim.shockwaves[i];
        sw.r += sw.speed * dt;
        sw.life -= dt;
        if (sw.life <= 0) sim.shockwaves.splice(i, 1);
      }
      for (let i = sim.popups.length - 1; i >= 0; i -= 1) {
        const pp = sim.popups[i];
        pp.y -= 34 * dt;
        pp.life -= dt;
        if (pp.life <= 0) sim.popups.splice(i, 1);
      }
      for (let i = sim.afterimages.length - 1; i >= 0; i -= 1) {
        sim.afterimages[i].life -= dt;
        if (sim.afterimages[i].life <= 0) sim.afterimages.splice(i, 1);
      }

      if (!sim.running) return;

      // Player dash cooldown & invulnerability
      if (sim.dashCooldown > 0) {
        sim.dashCooldown = Math.max(0, sim.dashCooldown - dt);
        if (sim.dashCooldown === 0) {
          setHud((h) => (h.dashReady ? h : { ...h, dashReady: true }));
        }
      }
      if (sim.invulnTimer > 0) sim.invulnTimer = Math.max(0, sim.invulnTimer - dt);

      // Player horizontal movement (Dash > Keyboard > Smooth Pointer Follow)
      if (sim.dashTimer > 0) {
        sim.dashTimer = Math.max(0, sim.dashTimer - dt);
        sim.playerX = clamp(sim.playerX + sim.dashDir * 520 * dt, PLAYER_MIN_X, PLAYER_MAX_X);
        sim.afterimages.push({ x: sim.playerX, y: PLAYER_Y, life: 0.16, maxLife: 0.16 });
      } else if (sim.keys.left || sim.keys.right) {
        const dir = (sim.keys.right ? 1 : 0) - (sim.keys.left ? 1 : 0);
        sim.playerX = clamp(sim.playerX + dir * 320 * dt, PLAYER_MIN_X, PLAYER_MAX_X);
      } else if (sim.pointerX != null) {
        const diff = sim.pointerX - sim.playerX;
        const maxStep = 470 * dt;
        sim.playerX = clamp(sim.playerX + clamp(diff * 14 * dt, -maxStep, maxStep), PLAYER_MIN_X, PLAYER_MAX_X);
      }

      // Telegraph -> Launch balls
      const cfg = sc.waves[clamp(sim.wave - 1, 0, sc.waves.length - 1)];
      if (sim.telegraph) {
        sim.telegraph.timer += dt;
        if (sim.telegraph.timer >= sim.telegraph.duration) {
          const tg = sim.telegraph;
          sim.telegraph = null;
          playClick();
          for (const t of tg.targets) {
            sim.balls.push({
              kind: tg.kind,
              x: tg.fromX,
              y: tg.fromY,
              vx: t.vx,
              vy: t.vy,
              r: tg.kind === "counter" ? 16 : 12.5,
              relaySide: t.relaySide || tg.relaySide || null,
              relayed: false,
              grazed: false,
              trail: [],
            });
          }
          if (tg.kind !== "counter") {
            sim.volleysThrown += 1;
          }
          sim.throwCooldown = tg.kind === "counter" ? 1.35 : cfg.volleyGap;
        }
      } else if (!sim.syncLock) {
        sim.throwCooldown -= dt;
        if (sim.throwCooldown <= 0) {
          startTelegraph(sim);
        }
      }

      // Update balls & collisions
      for (let i = sim.balls.length - 1; i >= 0; i -= 1) {
        const b = sim.balls[i];
        b.trail.push({ x: b.x, y: b.y });
        if (b.trail.length > 9) b.trail.shift();

        b.x += b.vx * dt;
        b.y += b.vy * dt;

        // Devil Wing Catch & Cross-Court Spike Relay!
        if (b.kind === "relay" && !b.relayed) {
          const devil = b.relaySide === "left" ? DEVIL_L : DEVIL_R;
          if (Math.hypot(b.x - devil.x, b.y - devil.y) < 18) {
            b.relayed = true;
            if (b.relaySide === "left") sim.devilFlashL = 0.35;
            else sim.devilFlashR = 0.35;
            const aimX = clamp(sim.playerX + (Math.random() - 0.5) * 32, PLAYER_MIN_X + 10, PLAYER_MAX_X - 10);
            const dx = aimX - devil.x;
            const dy = PLAYER_Y - devil.y;
            const len = Math.hypot(dx, dy) || 1;
            const spikeSpd = cfg.baseSpeed * 1.04 * speedScale;
            b.vx = (dx / len) * spikeSpd;
            b.vy = (dy / len) * spikeSpd;
            spawnParticles(sim, devil.x, devil.y, "#c78cff", 10, 140);
            sim.shockwaves.push({ x: devil.x, y: devil.y, r: 8, speed: 170, color: "#c78cff", life: 0.28, maxLife: 0.28 });
            addPopup(sim, devil.x, devil.y - 18, "折返！", "#e0bfff");
            playClick();
          }
          continue;
        }

        // Player Counter-Spike Return Ball hitting Razor!
        if (b.kind === "return") {
          const dx = sim.razorX - b.x;
          const dy = RAZOR_Y - b.y;
          const dist = Math.hypot(dx, dy);
          if (dist > 1) {
            // Slight homing curve so the counter-spike always dramatically nails Razor
            const sp = 560;
            b.vx = (dx / dist) * sp;
            b.vy = (dy / dist) * sp;
          }
          if (dist < 28) {
            sim.balls.splice(i, 1);
            sim.razorHitFlash = 0.45;
            sim.razorRecoil = 0.35;
            sim.shake = reduced ? 0 : 11;
            sim.hitstop = reduced ? 0 : 0.08;
            spawnParticles(sim, sim.razorX, RAZOR_Y, "#ffd23f", 24, 240);
            spawnParticles(sim, sim.razorX, RAZOR_Y, "#6bd35a", 12, 190);
            sim.shockwaves.push({ x: sim.razorX, y: RAZOR_Y, r: 12, speed: 320, color: "#ffd23f", life: 0.42, maxLife: 0.42 });
            addPopup(sim, sim.razorX, RAZOR_Y - 22, "正中磊札！-1", "#ffe98a");
            handleWaveCleared(sim);
          }
          continue;
        }

        // Collision with Player
        const distPlayer = Math.hypot(b.x - sim.playerX, b.y - PLAYER_Y);
        if (b.kind === "counter") {
          // Generous Golden Counter-Catch!
          if (distPlayer <= PLAYER_CATCH_R + b.r * 0.65) {
            b.kind = "return";
            b.r = 15;
            b.vx = (sim.razorX - b.x) * 2.4;
            b.vy = -560;
            sim.counterActive = false;
            sim.hitstop = reduced ? 0 : 0.075;
            sim.shake = reduced ? 0 : 6;
            spawnParticles(sim, sim.playerX, PLAYER_Y - 6, "#ffd23f", 18, 210);
            sim.shockwaves.push({ x: sim.playerX, y: PLAYER_Y, r: 10, speed: 280, color: "#6bd35a", life: 0.36, maxLife: 0.36 });
            addPopup(sim, sim.playerX, PLAYER_Y - 26, "接杀反轰！！", "#6bd35a");
            playGainMaterialize();
            setHud((h) => ({ ...h, counterIncoming: false }));
            continue;
          }
        } else {
          // Danger ball: check hurtbox first, then heroic Graze!
          if (sim.invulnTimer <= 0 && distPlayer <= PLAYER_HURT_R + b.r * 0.78) {
            sim.balls.splice(i, 1);
            sim.playerHp = Math.max(0, sim.playerHp - 1);
            sim.invulnTimer = 1.05;
            sim.shake = reduced ? 0 : 10;
            sim.hitstop = reduced ? 0 : 0.06;
            spawnParticles(sim, sim.playerX, PLAYER_Y, "#ff5d5d", 18, 200);
            sim.shockwaves.push({ x: sim.playerX, y: PLAYER_Y, r: 8, speed: 230, color: "#ff5d5d", life: 0.34, maxLife: 0.34 });
            addPopup(sim, sim.playerX, PLAYER_Y - 24, "护盾受损！", "#ff9e9e");
            playBubbleMistake();
            setHud((h) => ({ ...h, playerHp: sim.playerHp }));
            if (sim.playerHp <= 0) {
              handlePlayerDefeat(sim);
            }
            continue;
          }
          if (!b.grazed && b.y > PLAYER_Y - 26 && distPlayer <= PLAYER_GRAZE_R + b.r) {
            b.grazed = true;
            sim.grazes += 1;
            // Heroic graze charges Razor's counter opening faster!
            sim.volleysThrown += 0.5;
            spawnParticles(sim, (b.x + sim.playerX) / 2, (b.y + PLAYER_Y) / 2, "#ffe98a", 6, 120);
            addPopup(sim, sim.playerX, PLAYER_Y - 26, "极限擦弹！", "#8ff5e8");
            playClick();
            setHud((h) => ({ ...h, grazes: sim.grazes }));
          }
        }

        // Clean up off-court balls
        if (b.y > COURT_H + 34 || b.y < -34 || b.x < -34 || b.x > COURT_W + 34) {
          if (b.kind === "counter") {
            sim.counterActive = false;
            sim.volleysThrown = Math.max(1, cfg.ballsBeforeCounter - 1);
            setHud((h) => ({ ...h, counterIncoming: false }));
          }
          sim.balls.splice(i, 1);
        }
      }
    }

    function draw() {
      const sim = simRef.current;
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      const targetW = Math.round(COURT_W * dpr);
      const targetH = Math.round(COURT_H * dpr);
      if (canvas.width !== targetW || canvas.height !== targetH) {
        canvas.width = targetW;
        canvas.height = targetH;
      }

      ctx.save();
      ctx.scale(dpr, dpr);

      if (sim.shake > 0.2) {
        ctx.translate((Math.random() - 0.5) * sim.shake, (Math.random() - 0.5) * sim.shake);
      }

      // 1. Coastal Twilight Court Background
      const bg = ctx.createLinearGradient(0, 0, 0, COURT_H);
      bg.addColorStop(0, "#152552");
      bg.addColorStop(0.48, "#1e215c");
      bg.addColorStop(1, "#181542");
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, COURT_W, COURT_H);

      // Stylized ocean wave shimmer bands at top & bottom borders
      ctx.strokeStyle = "rgba(143, 245, 232, 0.14)";
      ctx.lineWidth = 2;
      for (let w = 0; w < 2; w += 1) {
        ctx.beginPath();
        const wy = w === 0 ? 12 : COURT_H - 12;
        for (let x = 0; x <= COURT_W; x += 26) {
          const oy = Math.sin(x * 0.04 + sim.elapsed * 2.4 + w * 2) * 2.5;
          if (x === 0) ctx.moveTo(x, wy + oy);
          else ctx.lineTo(x, wy + oy);
        }
        ctx.stroke();
      }

      // Inner Dodgeball Court Surface
      ctx.fillStyle = "rgba(42, 34, 102, 0.68)";
      ctx.strokeStyle = "rgba(255, 246, 224, 0.34)";
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.roundRect(COURT_PAD_X, COURT_TOP, COURT_W - COURT_PAD_X * 2, COURT_BOT - COURT_TOP, 14);
      ctx.fill();
      ctx.stroke();

      // Center Dividing Line + Center Circle
      ctx.save();
      ctx.strokeStyle = "rgba(255, 233, 138, 0.38)";
      ctx.setLineDash([7, 6]);
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(COURT_PAD_X + 6, NET_Y);
      ctx.lineTo(COURT_W - COURT_PAD_X - 6, NET_Y);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.strokeStyle = "rgba(255, 233, 138, 0.22)";
      ctx.beginPath();
      ctx.arc(COURT_W / 2, NET_Y, 34, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();

      // Subtle player lane guide
      ctx.strokeStyle = "rgba(107, 211, 90, 0.18)";
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(PLAYER_MIN_X - 10, PLAYER_Y);
      ctx.lineTo(PLAYER_MAX_X + 10, PLAYER_Y);
      ctx.stroke();

      // 2. Wing Devils (No.4 & No.6 — active visually from Wave 2, standby on Wave 1)
      const devils = [
        { ...DEVIL_L, flash: sim.devilFlashL },
        { ...DEVIL_R, flash: sim.devilFlashR },
      ];
      for (const dv of devils) {
        const awake = sim.wave >= 2;
        ctx.save();
        ctx.globalAlpha = awake ? 0.96 : 0.32;
        if (dv.flash > 0) {
          ctx.fillStyle = "rgba(199, 140, 255, 0.45)";
          ctx.beginPath();
          ctx.arc(dv.x, dv.y, 24, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.fillStyle = dv.flash > 0 ? "#e6c7ff" : "#3a2e7a";
        ctx.strokeStyle = awake ? "#c78cff" : "rgba(255,246,224,0.3)";
        ctx.lineWidth = 2.2;
        ctx.beginPath();
        ctx.arc(dv.x, dv.y, 14, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = "#fff6e0";
        ctx.font = "700 9.5px sans-serif";
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillText(dv.label, dv.x, dv.y + 0.5);
        ctx.restore();
      }

      // 3. Telegraph Aim Lines (clear pre-throw readability!)
      if (sim.telegraph) {
        const tg = sim.telegraph;
        const pct = clamp(tg.timer / tg.duration, 0, 1);
        const col =
          tg.kind === "counter"
            ? `rgba(255, 210, 63, ${0.42 + pct * 0.5})`
            : tg.kind === "relay"
              ? `rgba(199, 140, 255, ${0.42 + pct * 0.48})`
              : `rgba(255, 93, 93, ${0.38 + pct * 0.52})`;
        ctx.save();
        ctx.strokeStyle = col;
        ctx.lineWidth = tg.kind === "counter" ? 3.5 : 2.5;
        ctx.setLineDash([8, 6]);
        for (const t of tg.targets) {
          ctx.beginPath();
          ctx.moveTo(tg.fromX, tg.fromY);
          ctx.lineTo(t.endX, t.endY);
          ctx.stroke();
          // Target landing ring on baseline
          ctx.setLineDash([]);
          ctx.beginPath();
          ctx.arc(t.endX, t.endY, 10 + (1 - pct) * 14, 0, Math.PI * 2);
          ctx.stroke();
          ctx.setLineDash([8, 6]);
        }
        // Charging ball glow in Razor's hands
        ctx.setLineDash([]);
        ctx.fillStyle = tg.kind === "counter" ? "#ffd23f" : tg.kind === "relay" ? "#c78cff" : "#ff5d5d";
        ctx.beginPath();
        ctx.arc(tg.fromX, tg.fromY, 6 + pct * 8, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }

      // 4. Razor Boss Avatar (Top Court)
      const ry = RAZOR_Y - Math.sin((sim.razorRecoil / 0.35) * Math.PI) * 10;
      ctx.save();
      // Boss Nen Halo
      const haloR = 27 + Math.sin(sim.elapsed * 5) * 2.5;
      ctx.strokeStyle = sim.razorHitFlash > 0 ? "#ffffff" : "rgba(255, 93, 93, 0.48)";
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.arc(sim.razorX, ry, haloR, 0, Math.PI * 2);
      ctx.stroke();

      // Boss Body
      ctx.fillStyle = sim.razorHitFlash > 0 ? "#fff6e0" : "#d93b52";
      ctx.strokeStyle = "#16132e";
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(sim.razorX, ry, 21, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      // Headband & Label
      ctx.fillStyle = "#16132e";
      ctx.fillRect(sim.razorX - 18, ry - 9, 36, 6);
      ctx.fillStyle = "#ffe98a";
      ctx.font = "800 12px sans-serif";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText("磊札", sim.razorX, ry + 5);

      // Dynamic 3/4/5-pip Boss HP Bar above Razor
      const pipW = sim.totalWaves >= 5 ? 11 : 14;
      const pipGap = sim.totalWaves >= 5 ? 14 : 17;
      const totalBarW = (sim.totalWaves - 1) * pipGap + pipW;
      for (let k = 0; k < sim.totalWaves; k += 1) {
        const bx = sim.razorX - totalBarW / 2 + k * pipGap;
        const by = ry - 34;
        ctx.fillStyle = k < sim.bossHp ? "#ff5d5d" : "rgba(255,246,224,0.16)";
        ctx.strokeStyle = "#16132e";
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.roundRect(bx, by, pipW, 7, 3);
        ctx.fill();
        ctx.stroke();
      }
      ctx.restore();

      // 5. Player Dash Afterimages
      for (const ai of sim.afterimages) {
        ctx.save();
        ctx.globalAlpha = (ai.life / ai.maxLife) * 0.45;
        ctx.fillStyle = "#8ff5e8";
        ctx.beginPath();
        ctx.arc(ai.x, ai.y, PLAYER_DRAW_R - 2, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }

      // 6. Player Hunter Avatar (Bottom Court)
      const blinkOff = sim.invulnTimer > 0 && sim.dashTimer <= 0 && Math.floor(sim.elapsed * 22) % 2 === 0;
      if (!blinkOff) {
        ctx.save();
        // Catch aura when golden counter ball is active!
        if (sim.counterActive || sim.balls.some((b) => b.kind === "counter")) {
          ctx.strokeStyle = `rgba(255, 210, 63, ${0.48 + Math.sin(sim.elapsed * 12) * 0.25})`;
          ctx.lineWidth = 2.5;
          ctx.beginPath();
          ctx.arc(sim.playerX, PLAYER_Y, PLAYER_CATCH_R, 0, Math.PI * 2);
          ctx.stroke();
        }
        // Dash shield glow
        if (sim.dashTimer > 0) {
          ctx.fillStyle = "rgba(143, 245, 232, 0.35)";
          ctx.beginPath();
          ctx.arc(sim.playerX, PLAYER_Y, PLAYER_DRAW_R + 7, 0, Math.PI * 2);
          ctx.fill();
        }
        // Hunter circle
        const pGrad = ctx.createLinearGradient(sim.playerX, PLAYER_Y - PLAYER_DRAW_R, sim.playerX, PLAYER_Y + PLAYER_DRAW_R);
        pGrad.addColorStop(0, "#b8f7a6");
        pGrad.addColorStop(1, "#55bf45");
        ctx.fillStyle = pGrad;
        ctx.strokeStyle = "#16132e";
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.arc(sim.playerX, PLAYER_Y, PLAYER_DRAW_R, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();

        // Crisp inner core indicator (shows exact forgiving hurtbox!)
        ctx.fillStyle = "#fff6e0";
        ctx.beginPath();
        ctx.arc(sim.playerX, PLAYER_Y, 5.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }

      // 7. Volleyballs & Comet Trails
      for (const b of sim.balls) {
        const isCounter = b.kind === "counter";
        const isReturn = b.kind === "return";
        const isRelay = b.kind === "relay";
        const mainColor = isCounter || isReturn ? "#ffd23f" : isRelay ? "#c78cff" : "#ff5d5d";
        const glowColor = isCounter || isReturn ? "rgba(255, 210, 63, 0.45)" : isRelay ? "rgba(199, 140, 255, 0.4)" : "rgba(255, 93, 93, 0.42)";

        // Trail
        for (let t = 0; t < b.trail.length; t += 1) {
          const pt = b.trail[t];
          const ratio = (t + 1) / b.trail.length;
          ctx.fillStyle = glowColor;
          ctx.globalAlpha = ratio * 0.6;
          ctx.beginPath();
          ctx.arc(pt.x, pt.y, b.r * ratio * 0.88, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.globalAlpha = 1;

        // Pulsing Catch Ring on Golden Counter Ball
        if (isCounter) {
          ctx.save();
          ctx.strokeStyle = "#6bd35a";
          ctx.lineWidth = 2.6;
          ctx.beginPath();
          ctx.arc(b.x, b.y, b.r + 7 + Math.sin(sim.elapsed * 16) * 3, 0, Math.PI * 2);
          ctx.stroke();
          ctx.fillStyle = "#ffe98a";
          ctx.font = "800 11px sans-serif";
          ctx.textAlign = "center";
          ctx.fillText("接杀!", b.x, b.y - b.r - 12);
          ctx.restore();
        }

        // Volleyball Sphere + Seam Curves
        ctx.save();
        ctx.fillStyle = mainColor;
        ctx.strokeStyle = "#16132e";
        ctx.lineWidth = 2.4;
        ctx.beginPath();
        ctx.arc(b.x, b.y, b.r, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();

        ctx.strokeStyle = "rgba(255, 255, 255, 0.55)";
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.arc(b.x - b.r * 0.28, b.y - b.r * 0.22, b.r * 0.42, 0.2, Math.PI * 1.15);
        ctx.stroke();
        ctx.restore();
      }

      // 8. Shockwaves & Particles
      for (const sw of sim.shockwaves) {
        ctx.save();
        ctx.globalAlpha = clamp(sw.life / sw.maxLife, 0, 1);
        ctx.strokeStyle = sw.color;
        ctx.lineWidth = 3.2;
        ctx.beginPath();
        ctx.arc(sw.x, sw.y, sw.r, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }
      for (const p of sim.particles) {
        ctx.save();
        ctx.globalAlpha = clamp(p.life / p.maxLife, 0, 1);
        ctx.fillStyle = p.color;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }

      // 9. Floating Arcade Callouts
      for (const pp of sim.popups) {
        ctx.save();
        ctx.globalAlpha = clamp(pp.life / pp.maxLife, 0, 1);
        ctx.font = "800 13.5px sans-serif";
        ctx.textAlign = "center";
        ctx.strokeStyle = "#16132e";
        ctx.lineWidth = 4;
        ctx.strokeText(pp.text, pp.x, pp.y);
        ctx.fillStyle = pp.color;
        ctx.fillText(pp.text, pp.x, pp.y);
        ctx.restore();
      }

      // 10. Wave Entrance Banner
      if (sim.bannerTimer > 0 && sim.bannerText) {
        const a = Math.min(1, sim.bannerTimer * 2.2);
        ctx.save();
        ctx.globalAlpha = a;
        ctx.fillStyle = "rgba(22, 19, 46, 0.84)";
        ctx.strokeStyle = "#ffd23f";
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.roundRect(COURT_W / 2 - 122, NET_Y - 22, 244, 44, 22);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = "#ffe98a";
        ctx.font = "800 16px sans-serif";
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillText(sim.bannerText, COURT_W / 2, NET_Y + 1);
        ctx.restore();
      }

      ctx.restore();
    }

    const tick = (ts) => {
      const dt = Math.min(0.05, Math.max(0, (ts - lastTs) / 1000));
      lastTs = ts;
      update(dt);
      draw();
      rafId = requestAnimationFrame(tick);
    };
    rafId = requestAnimationFrame(tick);

    return () => cancelAnimationFrame(rafId);
  }, [uiState]);

  function handlePointerMove(e) {
    if (uiState !== "playing") return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const r = canvas.getBoundingClientRect();
    if (!(r.width > 0)) return;
    const normX = ((e.clientX - r.left) / r.width) * COURT_W;
    simRef.current.pointerX = clamp(normX, PLAYER_MIN_X, PLAYER_MAX_X);
  }

  function handlePointerDown(e) {
    if (uiState !== "playing") return;
    handlePointerMove(e);
    if (e.pointerType === "mouse") {
      triggerDash();
    }
  }

  return (
    <div
      className="rps-overlay"
      role="dialog"
      aria-modal="true"
      aria-label="寿富拉比 · 磊札躲避球场"
      onClick={(e) => {
        if (e.target === e.currentTarget && !busy) {
          playClick();
          onClose?.();
        }
      }}
    >
      <article className="rps-modal db-modal">
        <header className="rps-head db-head">
          <div className="rps-head-title">
            <span>SOUFRABI LIGHTHOUSE · {stageSpec.label}（{hud.totalWaves} 波制）</span>
            <h2>寿富拉比 · 磊札躲避球场</h2>
          </div>
          <div className="rps-head-actions">
            <span className={`rps-stage-badge is-stage-${matchStage}`}>
              {stageSpec.label} · {stageSpec.rewardLabel}
            </span>
            {coins != null && (
              <span className="rps-purse" data-coin-target="pulse" aria-label={`当前金币 ${coins}`}>
                <Coin size="xs" />
                <b>{Number(coins).toLocaleString("zh-CN")}</b>
              </span>
            )}
            <button
              ref={closeRef}
              type="button"
              className="rps-close"
              disabled={busy}
              aria-label="离开球场"
              onClick={() => {
                playClick();
                onClose?.();
              }}
            >
              <X size={18} aria-hidden="true" />
            </button>
          </div>
        </header>

        <div className="rps-body db-body">
          {uiState === "champion" ? (
            <section className="rps-victory" aria-live="polite">
              <div className="rps-victory-banner">
                <strong>
                  <Crown size={20} style={{ verticalAlign: "-3px", marginRight: 6 }} aria-hidden="true" />
                  {stageSpec.label} {hud.totalWaves} 波反杀轰破磊札 · 海岸完胜！
                </strong>
                <span>
                  {(reward?.firstClearForStage ?? reward?.firstTimeChampion)
                    ? `赢得寿富拉比专属秘宝「一坪的海岸线 · ${stageSpec.rewardLabel}」！`
                    : `再次在「${stageSpec.label}」击破磊札，赢得卫冕赏金！`}
                </span>
              </div>

              {(reward?.firstClearForStage ?? reward?.firstTimeChampion) ? (
                <>
                  {reward?.achievementId && (
                    <div className="imap-stat-pill is-earned">
                      <TrophyCupGlyph size={16} />
                      <span>专属成就已解锁：海岸接杀王</span>
                    </div>
                  )}

                  <div className="rps-prize-hero">
                    {reward?.stereoCardId ? (
                      <div className="rps-prize-card is-stereo is-hero">
                        <div className="rps-prize-stereo-slot is-hero">
                          {stereoAsset ? (
                            <StereoDetailFace card={rewardCard} asset={stereoAsset} flipped={false} />
                          ) : (
                            <div className="rps-prize-frame is-hero">
                              <img src={displayURL(rewardCard.id, "alt")} alt={rewardCard.name} draggable="false" />
                            </div>
                          )}
                        </div>
                        <b>
                          <Sparkles size={15} style={{ verticalAlign: "-2px", marginRight: 5 }} aria-hidden="true" />
                          № {rewardCard.number} {rewardCard.name} · 宗师立体动画全幅
                        </b>
                        <small>
                          原著 SS★ 立体动画全幅 · 拖动观景，轻点{stereoTapHint || "掀起浪花"}
                        </small>
                        {onInspectCard && (
                          <button
                            type="button"
                            className="gi-btn gi-btn--sm"
                            onClick={() => {
                              playClick();
                              onInspectCard(rewardCard, "stereo");
                            }}
                          >
                            全屏鉴赏立体卡
                          </button>
                        )}
                      </div>
                    ) : (
                      <div className="rps-prize-card is-hero">
                        <div className="rps-prize-frame is-hero">
                          <img
                            src={displayURL(rewardCard.id, reward?.canonCardVariant === "normal" ? "normal" : "alt")}
                            alt={rewardCard.name}
                            draggable="false"
                          />
                        </div>
                        <b>
                          <Sparkles size={15} style={{ verticalAlign: "-2px", marginRight: 5 }} aria-hidden="true" />
                          № {rewardCard.number} {rewardCard.name} · {reward?.canonCardVariant === "normal" ? "普通指定卡" : "全幅异画"}
                        </b>
                        <small>
                          {reward?.canonCardVariant === "normal"
                            ? "球场专属限定卡 · 挑战进阶 4 波与宗师 5 波可解锁全幅异画与立体全幅！"
                            : "进阶 4 波专属全幅异画 · 迈向宗师 5 波冲击 SS★ 立体动画全幅！"}
                        </small>
                        {onInspectCard && (
                          <button
                            type="button"
                            className="gi-btn gi-btn--sm"
                            onClick={() => {
                              playClick();
                              onInspectCard(rewardCard, reward?.canonCardVariant === "normal" ? "normal" : "alt");
                            }}
                          >
                            鉴赏珍稀战利品
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                </>
              ) : (
                <div className="imap-stat-pill is-earned">
                  <Coins value={reward?.coins || 25} sign="+" size="sm" />
                  <span>海岸球场通关赏金已入账</span>
                </div>
              )}

              {stageList && (
                <div className="imap-secret-stages rps-modal-stages" role="radiogroup" aria-label="选择下一场球赛难度">
                  {stageList.map((st) => (
                    <button
                      key={st.stage}
                      type="button"
                      role="radio"
                      aria-checked={nextStage === st.stage}
                      disabled={!st.unlocked || busy}
                      className={[
                        "imap-stage-pill",
                        nextStage === st.stage ? "is-selected" : "",
                        st.cleared ? "is-cleared" : "",
                        !st.unlocked ? "is-locked" : "",
                      ].filter(Boolean).join(" ")}
                      title={st.unlocked ? st.difficultyHint : st.unlockReason || ""}
                      onClick={() => {
                        if (!st.unlocked) return;
                        playClick();
                        setNextStage(st.stage);
                      }}
                    >
                      <span className="imap-stage-pill-top">
                        {st.cleared ? <Check size={11} strokeWidth={3} aria-hidden="true" /> : !st.unlocked ? <Lock size={11} aria-hidden="true" /> : null}
                        <b>{st.label} · {st.totalRounds}波</b>
                      </span>
                      <em>{st.rewardLabel}</em>
                    </button>
                  ))}
                </div>
              )}

              <div className="rps-actions-row">
                <MapChallengeButton siteId="soufrabi_dodgeball" match={match} now={now} coins={coins}
                  busy={busy} onStart={retry => void beginPlaying(true, retry, nextStage)} />
                <button
                  type="button"
                  className="gi-btn gi-btn--night"
                  disabled={busy}
                  onClick={() => {
                    playClick();
                    onClose?.();
                  }}
                >
                  返回贪婪之岛地图
                </button>
              </div>
            </section>
          ) : (
            <>
              {/* Compact Live Arcade HUD */}
              <div className="db-hud" aria-label="对局状态">
                <div className="db-hud-group" title="你的护盾生命">
                  <span className="db-hud-lbl">护盾</span>
                  <span className="db-hearts" aria-label={`剩余护盾 ${hud.playerHp} / ${hud.maxHp}`}>
                    {Array.from({ length: hud.maxHp }, (_, i) => (
                      <Heart
                        key={i}
                        size={15}
                        className={"db-heart" + (i < hud.playerHp ? " is-full" : " is-lost")}
                        fill={i < hud.playerHp ? "currentColor" : "none"}
                        aria-hidden="true"
                      />
                    ))}
                  </span>
                </div>

                <div className={"db-wave-chip" + (hud.counterIncoming ? " is-counter" : "")}>
                  {hud.counterIncoming ? (
                    <>
                      <Zap size={13} aria-hidden="true" />
                      <span>黄金球来袭 · 接杀反轰！</span>
                    </>
                  ) : (
                    <span>第 {hud.wave}/{hud.totalWaves} 波 · 磊札剩余 {hud.bossHp} 球</span>
                  )}
                </div>

                <div className="db-hud-group">
                  <span className="db-graze-pill">擦弹 <b>{hud.grazes}</b></span>
                </div>
              </div>

              {/* 60fps Live Action Dodgeball Court */}
              <div className="db-stage-wrap">
                <canvas
                  ref={canvasRef}
                  className="db-canvas"
                  width={COURT_W}
                  height={COURT_H}
                  onPointerMove={handlePointerMove}
                  onPointerDown={handlePointerDown}
                />

                {uiState === "ready" && (
                  <div className="db-overlay-card">
                    <h3>{stageSpec.label} · 海岸躲球反杀战（{hud.totalWaves} 波）</h3>
                    <div className="db-legend-row">
                      <span className="db-legend-pill is-danger">
                        <Shield size={14} aria-hidden="true" />
                        <span>红/紫魔球 · 走位躲避</span>
                      </span>
                      <span className="db-legend-pill is-counter">
                        <Zap size={14} aria-hidden="true" />
                        <span>金色球 · 迎上接杀反轰</span>
                      </span>
                    </div>
                    <p className="db-controls-hint">
                      {stageSpec.difficultyHint} · 拖动/方向键走位，点击或空格瞬步无敌闪避
                    </p>
                    <button
                      ref={startBtnRef}
                      type="button"
                      className="gi-btn gi-btn--lg"
                      disabled={busy}
                      onClick={() => void beginPlaying(false)}
                    >
                      <Play size={17} aria-hidden="true" />
                      <span>开始{stageSpec.label}躲避球</span>
                    </button>
                  </div>
                )}

                {uiState === "eliminated" && (
                  <div className="db-overlay-card is-lost">
                    <h3>护盾耗尽 · 惜败退场</h3>
                    <p className="db-controls-hint">
                      撑到第 {hud.wave}/{hud.totalWaves} 波 · 极限擦弹 {hud.grazes} 次。看准红线走位，迎击金色机会球即可反杀磊札！
                    </p>
                    {stageList && (
                      <div className="imap-secret-stages rps-modal-stages" role="radiogroup" aria-label="选择再战难度">
                        {stageList.map((st) => (
                          <button
                            key={st.stage}
                            type="button"
                            role="radio"
                            aria-checked={nextStage === st.stage}
                            disabled={!st.unlocked || busy}
                            className={[
                              "imap-stage-pill",
                              nextStage === st.stage ? "is-selected" : "",
                              st.cleared ? "is-cleared" : "",
                              !st.unlocked ? "is-locked" : "",
                            ].filter(Boolean).join(" ")}
                            title={st.unlocked ? st.difficultyHint : st.unlockReason || ""}
                            onClick={() => {
                              if (!st.unlocked) return;
                              playClick();
                              setNextStage(st.stage);
                            }}
                          >
                            <span className="imap-stage-pill-top">
                              {st.cleared ? <Check size={11} strokeWidth={3} aria-hidden="true" /> : !st.unlocked ? <Lock size={11} aria-hidden="true" /> : null}
                              <b>{st.label} · {st.totalRounds}波</b>
                            </span>
                            <em>{st.rewardLabel}</em>
                          </button>
                        ))}
                      </div>
                    )}
                    <div className="rps-actions-row">
                      <MapChallengeButton siteId="soufrabi_dodgeball" match={match} now={now} coins={coins}
                        busy={busy} onStart={retry => void beginPlaying(true, retry, nextStage)} />
                      <button
                        type="button"
                        className="gi-btn gi-btn--night gi-btn--lg"
                        disabled={busy}
                        onClick={() => {
                          playClick();
                          onClose?.();
                        }}
                      >
                        返回地图
                      </button>
                    </div>
                  </div>
                )}
              </div>

              {/* Clean Single-Row Action Bar beneath Court */}
              {uiState === "playing" && (
                <div className="db-controls-bar">
                  <span className="db-move-tip">拖动球场 / ← → 走位</span>
                  <button
                    type="button"
                    className={"gi-btn db-dash-btn" + (hud.dashReady ? "" : " is-cooling")}
                    disabled={!hud.dashReady}
                    onClick={triggerDash}
                  >
                    <Wind size={16} aria-hidden="true" />
                    <span>{hud.dashReady ? "瞬步闪避 (Space)" : "瞬步充能中…"}</span>
                  </button>
                </div>
              )}
            </>
          )}

          {error && (
            <p className="rps-error" role="alert">
              {error}
            </p>
          )}
        </div>
      </article>
    </div>
  );
}
