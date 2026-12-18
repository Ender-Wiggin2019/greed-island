import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { Clock, Crosshair, Eye, Flame, Heart, Sparkles, X, Zap } from "lucide-react";
import {
  TrialArtSprite,
  TrialSceneBackdrop,
  useTrialParallaxArt,
} from "../TrialSceneBackdrop";
import {
  playBubbleMistake,
  playBubblePop,
  playClick,
  playDialClick,
  playGainMaterialize,
  playPageTurn,
  playRadarAlert,
  playResonance,
  playSpellCast,
} from "../../../utils/sound";
import "../../../styles/trials-group-e-cat.css";

/* ============================================================================
 * 035 变色龙猫 · 凝眼打地鼠 · 迷雾竹林破幻
 * (Gyo-Spotlight Whack-a-Mole Arcade Trial)
 *
 * 3-Stage Scaling:
 *   Stage 1 (初级): 36s, target 10, 3 hearts, 2 pops (1 Cat + 1 Decoy), 2.65s dwell, 128px Lens, 2.4s CD
 *   Stage 2 (进阶): 34s, target 14, 3 hearts, 3 pops (1 Cat + 2 Decoys), 2.15s dwell, 114px Lens, 2.8s CD, Golden +2 Cat
 *   Stage 3 (宗师): 32s, target 18, 2 hearts, 3-4 pops (1-2 Cats + 2-3 Decoys), 1.75s dwell, 102px Lens, 3.2s CD, Golden +2 Cat
 *
 * Perk (1002 偷窥): +26px wider Gyo Lens, -35% full-map Gyo CD, 1.85s full-map reveal.
 * ============================================================================ */

const STAGE_CFG = {
  1: {
    duration: 36,
    target: 10,
    maxHearts: 3,
    simPopMin: 2,
    simPopMax: 2,
    doubleCatChance: 0,
    goldenChance: 0,
    dwellMs: 2650,
    minCycleMs: 920,
    waveGapMinMs: 360,
    waveGapMaxMs: 520,
    lensRadius: 128,
    gyoCdMs: 2400,
  },
  2: {
    duration: 34,
    target: 14,
    maxHearts: 3,
    simPopMin: 3,
    simPopMax: 3,
    doubleCatChance: 0,
    goldenChance: 0.24,
    dwellMs: 2150,
    minCycleMs: 820,
    waveGapMinMs: 320,
    waveGapMaxMs: 460,
    lensRadius: 114,
    gyoCdMs: 2800,
  },
  3: {
    duration: 32,
    target: 18,
    maxHearts: 2,
    simPopMin: 3,
    simPopMax: 4,
    doubleCatChance: 0.28,
    goldenChance: 0.28,
    dwellMs: 1750,
    minCycleMs: 720,
    waveGapMinMs: 280,
    waveGapMaxMs: 400,
    lensRadius: 102,
    gyoCdMs: 3200,
  },
};

const BURROW_COUNT = 9;
const PERK_LENS_BONUS_PX = 26;
const PERK_GYO_CD_FACTOR = 0.65;
const BASE_GYO_PULSE_MS = 1350;
const PERK_GYO_PULSE_MS = 1850;
const SCAN_PERSIST_MS = 650;
const WHIFF_LOCK_MS = 550;

const DUCK_FX_MS = 280;
const WHACK_CAT_FX_MS = 480;
const WHACK_DECOY_FX_MS = 460;
const WHIFF_FX_MS = 430;
const WIN_BEAT_MS = 740;
const FAIL_BEAT_MS = 680;
const TOUCH_DRAG_PX = 12;

const DECOY_KINDS = [
  { kind: "chestnut", name: "刺栗球" },
  { kind: "frog", name: "林蛙" },
  { kind: "rock", name: "苔石精" },
];

const FIREFLIES = [
  { id: "f1", left: "12%", top: "22%", delay: "0s", dur: "4.6s" },
  { id: "f2", left: "87%", top: "18%", delay: "1.1s", dur: "5.2s" },
  { id: "f3", left: "24%", top: "78%", delay: "1.9s", dur: "4.8s" },
  { id: "f4", left: "77%", top: "74%", delay: "0.7s", dur: "5.6s" },
  { id: "f5", left: "50%", top: "14%", delay: "1.6s", dur: "4.9s" },
  { id: "f6", left: "48%", top: "86%", delay: "2.4s", dur: "5.1s" },
];

function pickStageCfg(difficulty) {
  if (difficulty >= 3) return STAGE_CFG[3];
  if (difficulty === 2) return STAGE_CFG[2];
  return STAGE_CFG[1];
}

function clamp(v, min, max) {
  return Math.max(min, Math.min(max, v));
}

function randRange(min, max) {
  return min + Math.random() * (max - min);
}

function shuffleIndices(list) {
  const arr = [...list];
  for (let i = arr.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    const tmp = arr[i];
    arr[i] = arr[j];
    arr[j] = tmp;
  }
  return arr;
}

function makeIdleBurrow(index) {
  return {
    index,
    status: "idle", // "idle" | "up" | "whacked_cat" | "whacked_decoy" | "ducking" | "whiff"
    moleType: null, // "cat" | "golden_cat" | "decoy" | null
    decoyKind: null, // "chestnut" | "frog" | "rock" | null
    decoyName: "",
    waveId: 0,
    spawnedAt: 0,
    dwellMs: 0,
    statusEndsAt: 0,
    revealUntil: 0,
    isRevealed: false,
    scannedPinged: false,
    fxSeq: 0,
    fxText: "",
    fxGolden: false,
    escapedCat: false,
  };
}

function createInitialBurrows() {
  return Array.from({ length: BURROW_COUNT }, (_, idx) => makeIdleBurrow(idx));
}

/** Shimmering translucent optical-camo mist silhouette shown BEFORE 「凝」 scan */
function CamoMistSvg({ gradId }) {
  return (
    <svg className="cat-camo-svg" viewBox="0 0 64 60" fill="none" aria-hidden="true">
      <defs>
        <linearGradient id={gradId} x1="10" y1="6" x2="54" y2="56" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#c9f59b" stopOpacity="0.88" />
          <stop offset="48%" stopColor="#8ff5e8" stopOpacity="0.62" />
          <stop offset="100%" stopColor="#ffd23f" stopOpacity="0.78" />
        </linearGradient>
      </defs>
      {/* Translucent shifting mist silhouette with ambiguous ear/leaf tufts */}
      <path
        d="M15 22C13 13 18 7 23 11C26 13.5 28 15 32 15C36 15 38 13.5 41 11C46 7 51 13 49 22C54 27 56 35 53 44C50 51 43 55 32 55C21 55 14 51 11 44C8 35 10 27 15 22Z"
        fill={`url(#${gradId})`}
        stroke="#16132e"
        strokeWidth="2.4"
        strokeDasharray="6 3"
        strokeLinejoin="round"
      />
      {/* Optical camo shimmer bands */}
      <path d="M18 26h28M15 35h34M20 44h24" stroke="#fff6e0" strokeWidth="1.8" strokeLinecap="round" opacity="0.52" />
      {/* Center ? Nen veil emblem */}
      <path
        d="M27.5 25.5C27.5 22.8 29.6 21 32.3 21C35 21 36.8 22.6 36.8 25C36.8 27.1 35.4 28.2 33.7 29.3C32.5 30.1 32 31 32 32.6"
        stroke="#16132e"
        strokeWidth="3.2"
        strokeLinecap="round"
      />
      <circle cx="32" cy="38.2" r="2.2" fill="#16132e" />
      {/* Tiny corner leaf sparkles */}
      <circle cx="17" cy="18" r="2" fill="#ffe98a" />
      <circle cx="47" cy="20" r="1.8" fill="#8ff5e8" />
    </svg>
  );
}

/** Cute cel-shaded SVG forest decoys (zero Unicode emojis) */
function DecoySvg({ kind }) {
  const ink = "#16132e";
  if (kind === "chestnut") {
    return (
      <svg className="cat-decoy-svg" viewBox="0 0 64 60" fill="none" aria-hidden="true">
        {/* Sharp chestnut spikes */}
        <path
          d="M32 4L36.5 14L47 8L45 19L57 18L50 28L59 35L48 39L52 50L40 47L32 56L24 47L12 50L16 39L5 35L14 28L7 18L19 19L17 8L27.5 14L32 4Z"
          fill="#d98b3c"
          stroke={ink}
          strokeWidth="2.5"
          strokeLinejoin="round"
        />
        {/* Inner chestnut nut face */}
        <circle cx="32" cy="32" r="15.5" fill="#9c5527" stroke={ink} strokeWidth="2.4" />
        <ellipse cx="32" cy="37" rx="10.5" ry="7.5" fill="#f8ecd0" />
        {/* Grumpy squinting eyes */}
        <path d="M22.5 27.5L28 30.5M41.5 27.5L36 30.5" stroke={ink} strokeWidth="2.6" strokeLinecap="round" />
        <circle cx="25.5" cy="31.5" r="2" fill={ink} />
        <circle cx="38.5" cy="31.5" r="2" fill={ink} />
        {/* Pout mouth + blush */}
        <path d="M28.5 38.5Q32 35.5 35.5 38.5" stroke={ink} strokeWidth="2.2" strokeLinecap="round" />
        <ellipse cx="21" cy="35" rx="2.4" ry="1.4" fill="#ff8f8a" opacity="0.8" />
        <ellipse cx="43" cy="35" rx="2.4" ry="1.4" fill="#ff8f8a" opacity="0.8" />
      </svg>
    );
  }
  if (kind === "frog") {
    return (
      <svg className="cat-decoy-svg" viewBox="0 0 64 60" fill="none" aria-hidden="true">
        {/* Big grumpy frog eyes */}
        <circle cx="20" cy="18" r="8.5" fill="#46b978" stroke={ink} strokeWidth="2.5" />
        <circle cx="44" cy="18" r="8.5" fill="#46b978" stroke={ink} strokeWidth="2.5" />
        <circle cx="20" cy="18.5" r="4.8" fill="#fffaf0" stroke={ink} strokeWidth="1.8" />
        <circle cx="44" cy="18.5" r="4.8" fill="#fffaf0" stroke={ink} strokeWidth="1.8" />
        <circle cx="21" cy="19" r="2.2" fill={ink} />
        <circle cx="43" cy="19" r="2.2" fill={ink} />
        {/* Furrowed grumpy eyelids */}
        <path d="M13 14.5L26 17.5M51 14.5L38 17.5" stroke={ink} strokeWidth="2.5" strokeLinecap="round" />
        {/* Plump puffed-cheek frog body */}
        <path
          d="M10 38C10 26.5 19.5 21 32 21C44.5 21 54 26.5 54 38C54 48.5 45.5 54 32 54C18.5 54 10 48.5 10 38Z"
          fill="#46b978"
          stroke={ink}
          strokeWidth="2.6"
        />
        <ellipse cx="32" cy="43.5" rx="14.5" ry="7.8" fill="#d9f4b8" />
        {/* Coral cheek spots */}
        <circle cx="17.5" cy="37" r="3.4" fill="#ff8f8a" stroke={ink} strokeWidth="1.6" />
        <circle cx="46.5" cy="37" r="3.4" fill="#ff8f8a" stroke={ink} strokeWidth="1.6" />
        {/* Grumpy crooked frown */}
        <path d="M24 35.5Q32 31.5 40 35.5" stroke={ink} strokeWidth="2.4" strokeLinecap="round" />
      </svg>
    );
  }
  // Mossy Rock Spirit (苔石精)
  return (
    <svg className="cat-decoy-svg" viewBox="0 0 64 60" fill="none" aria-hidden="true">
      {/* Craggy stone body */}
      <path
        d="M14 52L10 33L18 16L33 11L48 18L54 35L49 52H14Z"
        fill="#8e95b6"
        stroke={ink}
        strokeWidth="2.6"
        strokeLinejoin="round"
      />
      {/* Highlight facet */}
      <path d="M19 19L33 14L44 20L36 27L19 25Z" fill="#b4bad6" opacity="0.72" />
      {/* Bright forest moss cap */}
      <path
        d="M15 22C18 13.5 26 9.5 34 10C41 10.5 47 14 50 21C45 23 41 20.5 37 22.5C32 25 27 21 22 23.5C19 24.8 16.5 23.8 15 22Z"
        fill="#6bd35a"
        stroke={ink}
        strokeWidth="2.3"
        strokeLinejoin="round"
      />
      <path d="M25 14.5C29 13 33.5 13 37.5 14.5" stroke="#c9f59b" strokeWidth="2.2" strokeLinecap="round" />
      {/* Glowing coral spirit eyes */}
      <path d="M20 33L28 35L21 38Z" fill="#ff5d5d" stroke={ink} strokeWidth="1.8" strokeLinejoin="round" />
      <path d="M44 33L36 35L43 38Z" fill="#ff5d5d" stroke={ink} strokeWidth="1.8" strokeLinejoin="round" />
      {/* Zigzag stone grin */}
      <path d="M23 44L27.5 41.5L32 44.5L36.5 41.5L41 44" stroke={ink} strokeWidth="2.3" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

/** Cel-shaded Island Pop bamboo-bush & tree-stump foreground collar */
function BurrowRimSvg() {
  const ink = "#16132e";
  return (
    <svg className="cat-burrow-rim-svg" viewBox="0 0 120 34" fill="none" preserveAspectRatio="none" aria-hidden="true">
      {/* Left bamboo leaf & culm tuck */}
      <path d="M6 26C4 16 12 9 22 14C17 19 14 23 13 28Z" fill="#2f9a4a" stroke={ink} strokeWidth="2.2" strokeLinejoin="round" />
      <path d="M12 24C14 14 23 10 31 16C25 20 20 23 18 28Z" fill="#6bd35a" stroke={ink} strokeWidth="2.1" strokeLinejoin="round" />
      {/* Right bamboo leaf & culm tuck */}
      <path d="M114 26C116 16 108 9 98 14C103 19 106 23 107 28Z" fill="#2f9a4a" stroke={ink} strokeWidth="2.2" strokeLinejoin="round" />
      <path d="M108 24C106 14 97 10 89 16C95 20 100 23 102 28Z" fill="#6bd35a" stroke={ink} strokeWidth="2.1" strokeLinejoin="round" />
      {/* Center mossy stump-rim lip covering bottom of burrow */}
      <path
        d="M10 22C24 29 96 29 110 22C113 26.5 110 32 101 32.5H19C10 32 7 26.5 10 22Z"
        fill="#7f5434"
        stroke={ink}
        strokeWidth="2.4"
        strokeLinejoin="round"
      />
      {/* Bright moss highlight crest along rim */}
      <path d="M22 25.5C40 29.2 80 29.2 98 25.5" stroke="#c9f59b" strokeWidth="2.4" strokeLinecap="round" opacity="0.88" />
    </svg>
  );
}

/** Measure local (x, y) center of a descendant element inside container, immune to CSS scale transforms */
function getLocalCenter(child, ancestor) {
  let x = child.offsetWidth * 0.5;
  let y = child.offsetHeight * 0.5;
  let cur = child;
  while (cur && cur !== ancestor) {
    x += cur.offsetLeft;
    y += cur.offsetTop;
    cur = cur.offsetParent;
  }
  return { x, y };
}

export default function MimicSpotGame({ difficulty = 1, perkActive = false, onWin, onFail }) {
  const cfg = useMemo(() => pickStageCfg(difficulty), [difficulty]);
  const art = useTrialParallaxArt("035");

  const effectiveLensRadius = cfg.lensRadius + (perkActive ? PERK_LENS_BONUS_PX : 0);
  const effectiveGyoCdMs = useMemo(
    () => Math.round(cfg.gyoCdMs * (perkActive ? PERK_GYO_CD_FACTOR : 1)),
    [cfg.gyoCdMs, perkActive],
  );
  const effectivePulseMs = perkActive ? PERK_GYO_PULSE_MS : BASE_GYO_PULSE_MS;

  // Explicit game state machine: "playing" | "win" | "fail"
  const [phase, setPhase] = useState("playing");
  const [score, setScore] = useState(0);
  const [hearts, setHearts] = useState(cfg.maxHearts);
  const [combo, setCombo] = useState(0);
  const [comboSeq, setComboSeq] = useState(0);
  const [secLeft, setSecLeft] = useState(cfg.duration);
  const [timerTone, setTimerTone] = useState("normal"); // "normal" | "warn" | "danger"
  const [fever, setFever] = useState(false);
  const [feverFlash, setFeverFlash] = useState(false);

  const [burrows, setBurrows] = useState(() => createInitialBurrows());
  const [whiffLocked, setWhiffLocked] = useState(false);
  const [shakeClass, setShakeClass] = useState("");
  const [gyoWaveSeq, setGyoWaveSeq] = useState(0);
  const [gyoState, setGyoState] = useState("ready"); // "ready" | "active" | "cooling"
  const [gyoDisplaySec, setGyoDisplaySec] = useState(0);
  const [lensVisible, setLensVisible] = useState(true);
  const [cue, setCue] = useState("滑移「凝」眼破除拟态 · 点中变色龙猫真身！");

  // DOM refs for 60fps direct transforms (zero React rerenders per frame)
  const stageElRef = useRef(null);
  const lensElRef = useRef(null);
  const timerFillRef = useRef(null);
  const gyoCdFillRef = useRef(null);
  const burrowElsRef = useRef(Array(BURROW_COUNT).fill(null));
  const burrowCentersRef = useRef(Array.from({ length: BURROW_COUNT }, () => ({ x: 0, y: 0 })));
  const dwellFillRefs = useRef(Array(BURROW_COUNT).fill(null));

  // Mutable refs mirrored for RAF & async callbacks
  const doneRef = useRef(false);
  const onWinRef = useRef(onWin);
  const onFailRef = useRef(onFail);
  const timersRef = useRef(new Set());

  const phaseRef = useRef("playing");
  const scoreRef = useRef(0);
  const heartsRef = useRef(cfg.maxHearts);
  const comboRef = useRef(0);
  const timeLeftRef = useRef(cfg.duration);
  const feverRef = useRef(false);
  const burrowsRef = useRef(createInitialBurrows());

  const lensPosRef = useRef({ x: 200, y: 145, active: true });
  const lensRadiusRef = useRef(effectiveLensRadius);
  const gyoPulseUntilRef = useRef(0);
  const gyoCdEndRef = useRef(0);
  const whiffUntilRef = useRef(0);
  const whiffLockedRef = useRef(false);

  const waveIdRef = useRef(0);
  const lastWaveAtRef = useRef(0);
  const nextWaveAtRef = useRef(0);
  const prevCatBurrowsRef = useRef([]);
  const fxSeqRef = useRef(1);
  const shakeParityRef = useRef(0);

  // Pointer & touch gesture tracking (prevents double-fires and accidental slide-whacks)
  const touchGestureRef = useRef(null);
  const lastPointerWhackAtRef = useRef(0);
  const lastTouchSlideAtRef = useRef(0);

  useEffect(() => {
    onWinRef.current = onWin;
    onFailRef.current = onFail;
  }, [onWin, onFail]);

  useEffect(() => {
    lensRadiusRef.current = effectiveLensRadius;
  }, [effectiveLensRadius]);

  const scheduleTimeout = useCallback((fn, ms) => {
    const id = window.setTimeout(() => {
      timersRef.current.delete(id);
      fn();
    }, ms);
    timersRef.current.add(id);
    return id;
  }, []);

  const clearAllTimers = useCallback(() => {
    timersRef.current.forEach((id) => window.clearTimeout(id));
    timersRef.current.clear();
  }, []);

  useEffect(() => () => clearAllTimers(), [clearAllTimers]);

  const syncLensDom = useCallback((x, y) => {
    if (lensElRef.current) {
      lensElRef.current.style.transform = `translate3d(${x.toFixed(1)}px, ${y.toFixed(1)}px, 0)`;
    }
  }, []);

  const measureBurrows = useCallback(() => {
    const stageEl = stageElRef.current;
    if (!stageEl) return;
    const w = stageEl.clientWidth;
    const h = stageEl.clientHeight;
    if (w <= 20 || h <= 20) return;

    const centers = [];
    for (let i = 0; i < BURROW_COUNT; i += 1) {
      const btn = burrowElsRef.current[i];
      if (btn) {
        centers.push(getLocalCenter(btn, stageEl));
      } else {
        const r = Math.floor(i / 3);
        const c = i % 3;
        centers.push({
          x: ((c + 0.5) / 3) * w,
          y: ((r + 0.5) / 3) * h,
        });
      }
    }
    burrowCentersRef.current = centers;

    // Clamp current lens position cleanly inside arena
    const cur = lensPosRef.current;
    const nextX = clamp(cur.x, 0, w);
    const nextY = clamp(cur.y, 0, h);
    lensPosRef.current = { ...cur, x: nextX, y: nextY };
    syncLensDom(nextX, nextY);
  }, [syncLensDom]);

  useLayoutEffect(() => {
    const stageEl = stageElRef.current;
    if (!stageEl) return undefined;

    // Place initial 「凝」 Lens dead-center so players immediately see the scan circle
    const initX = stageEl.clientWidth * 0.5;
    const initY = stageEl.clientHeight * 0.5;
    lensPosRef.current = { x: initX, y: initY, active: true };
    syncLensDom(initX, initY);
    measureBurrows();

    if (typeof ResizeObserver === "function") {
      const ro = new ResizeObserver(measureBurrows);
      ro.observe(stageEl);
      return () => ro.disconnect();
    }
    window.addEventListener("resize", measureBurrows);
    return () => window.removeEventListener("resize", measureBurrows);
  }, [measureBurrows, syncLensDom]);

  const triggerShake = useCallback(() => {
    shakeParityRef.current = (shakeParityRef.current + 1) % 2;
    setShakeClass(shakeParityRef.current === 0 ? "is-shake-a" : "is-shake-b");
    scheduleTimeout(() => {
      setShakeClass("");
    }, 340);
  }, [scheduleTimeout]);

  const finishTrial = useCallback(
    (outcome, msg) => {
      if (doneRef.current) return;
      doneRef.current = true;
      phaseRef.current = outcome;
      setPhase(outcome);
      setCue(msg);

      if (outcome === "win") {
        playResonance(true);
        playGainMaterialize();
        scheduleTimeout(() => {
          onWinRef.current?.();
        }, WIN_BEAT_MS);
      } else {
        playBubbleMistake(0);
        scheduleTimeout(() => {
          onFailRef.current?.();
        }, FAIL_BEAT_MS);
      }
    },
    [scheduleTimeout],
  );

  /** Check live 「凝」 Lens + full-map pulse against all popped burrows; mutates & syncs only on change */
  const applyLensScan = useCallback((now) => {
    if (doneRef.current || phaseRef.current !== "playing") return;
    const list = burrowsRef.current;
    const centers = burrowCentersRef.current;
    const lens = lensPosRef.current;
    const radius = lensRadiusRef.current;
    const pulseActive = now < gyoPulseUntilRef.current;

    let dirty = false;
    let newlyPingedCat = false;

    for (let i = 0; i < BURROW_COUNT; i += 1) {
      const b = list[i];
      if (b.status !== "up") continue;

      let insideLens = false;
      if (lens.active) {
        const c = centers[i];
        if (c && Math.hypot(c.x - lens.x, c.y - lens.y) <= radius) {
          insideLens = true;
        }
      }

      if (insideLens) {
        b.revealUntil = Math.max(b.revealUntil, now + SCAN_PERSIST_MS);
      }
      if (pulseActive) {
        b.revealUntil = Math.max(b.revealUntil, gyoPulseUntilRef.current);
      }

      const nextRevealed = now < b.revealUntil;
      if (nextRevealed !== b.isRevealed) {
        b.isRevealed = nextRevealed;
        dirty = true;
      }

      // Soft crisp lock-on tick when player's live lens reveals a real Cat for the first time
      if (
        insideLens &&
        !pulseActive &&
        !b.scannedPinged &&
        (b.moleType === "cat" || b.moleType === "golden_cat")
      ) {
        b.scannedPinged = true;
        newlyPingedCat = true;
      }
    }

    if (newlyPingedCat) {
      playClick();
    }
    if (dirty) {
      setBurrows(list.map((item) => ({ ...item })));
    }
  }, []);

  /** Spawn a fresh wave of 2–4 simultaneous moles (1–2 Real Cats + Decoys) */
  const spawnWave = useCallback(
    (now) => {
      const list = burrowsRef.current;
      const idleIndices = [];
      for (let i = 0; i < BURROW_COUNT; i += 1) {
        if (list[i].status === "idle") idleIndices.push(i);
      }
      if (idleIndices.length < 2) return false;

      const isFever = feverRef.current;
      const desiredPop =
        cfg.simPopMin === cfg.simPopMax
          ? cfg.simPopMin
          : Math.random() < (isFever ? 0.62 : 0.45)
            ? cfg.simPopMax
            : cfg.simPopMin;
      const popCount = Math.min(desiredPop, idleIndices.length);

      // Prefer burrows not used as last wave's Cat so action leaps across all 9 holes
      const prevCats = prevCatBurrowsRef.current;
      const freshPool = shuffleIndices(idleIndices.filter((idx) => !prevCats.includes(idx)));
      const restPool = shuffleIndices(idleIndices.filter((idx) => prevCats.includes(idx)));
      const chosen = [...freshPool, ...restPool].slice(0, popCount);

      // Determine how many Real Cats in this wave (Stage 3 occasional Double-Cat!)
      const catCount =
        popCount >= 3 && cfg.doubleCatChance > 0 && Math.random() < cfg.doubleCatChance ? 2 : 1;

      const dwellBase = isFever ? Math.round(cfg.dwellMs * 0.88) : cfg.dwellMs;
      const goldenOdds = isFever && cfg.goldenChance > 0 ? Math.min(0.38, cfg.goldenChance + 0.08) : cfg.goldenChance;
      const pulseActive = now < gyoPulseUntilRef.current;
      const lens = lensPosRef.current;
      const radius = lensRadiusRef.current;
      const centers = burrowCentersRef.current;

      const waveId = waveIdRef.current + 1;
      waveIdRef.current = waveId;
      lastWaveAtRef.current = now;

      const decoyBag = shuffleIndices(DECOY_KINDS);
      const nextCatSlots = [];

      chosen.forEach((slotIdx, orderIdx) => {
        const isCat = orderIdx < catCount;
        const isGolden = isCat && goldenOdds > 0 && Math.random() < goldenOdds;
        const decoySpec = decoyBag[orderIdx % decoyBag.length];
        const jitterDwell = Math.round(dwellBase + randRange(-90, 90));

        if (isCat) nextCatSlots.push(slotIdx);

        const c = centers[slotIdx];
        const inLens =
          lens.active && c && Math.hypot(c.x - lens.x, c.y - lens.y) <= radius;
        const revealUntil = Math.max(
          pulseActive ? gyoPulseUntilRef.current : 0,
          inLens ? now + SCAN_PERSIST_MS : 0,
        );

        const b = list[slotIdx];
        b.status = "up";
        b.moleType = isCat ? (isGolden ? "golden_cat" : "cat") : "decoy";
        b.decoyKind = isCat ? null : decoySpec.kind;
        b.decoyName = isCat ? "" : decoySpec.name;
        b.waveId = waveId;
        b.spawnedAt = now;
        b.dwellMs = jitterDwell;
        b.statusEndsAt = now + jitterDwell;
        b.revealUntil = revealUntil;
        b.isRevealed = now < revealUntil;
        b.scannedPinged = inLens && isCat;
        b.fxSeq = fxSeqRef.current++;
        b.fxText = "";
        b.fxGolden = false;
        b.escapedCat = false;

        const fillEl = dwellFillRefs.current[slotIdx];
        if (fillEl) {
          fillEl.style.transform = "scaleX(1)";
          fillEl.dataset.tone = "fresh";
        }
      });

      prevCatBurrowsRef.current = nextCatSlots;
      setBurrows(list.map((item) => ({ ...item })));
      return true;
    },
    [cfg],
  );

  /** Trigger Bottom / Spacebar Full-Map 「凝」 Pulse */
  const castGyoPulse = useCallback(() => {
    if (doneRef.current || phaseRef.current !== "playing") return;
    const now = performance.now();
    if (now < gyoCdEndRef.current) return;

    gyoPulseUntilRef.current = now + effectivePulseMs;
    gyoCdEndRef.current = now + effectiveGyoCdMs;

    setGyoWaveSeq((s) => s + 1);
    setGyoState("active");
    setGyoDisplaySec(Math.ceil(effectivePulseMs / 100) / 10);
    playSpellCast("scan", 0);
    setCue(
      perkActive
        ? "「凝」+「偷窥」全图透视！真身与假影无所遁形！"
        : "全图「凝」透视展开！趁真身显形迅速出击！",
    );

    // Immediately reveal all currently popped burrows
    applyLensScan(now);
  }, [applyLensScan, effectiveGyoCdMs, effectivePulseMs, perkActive]);

  /** Whack a specific burrow (0..8) */
  const whackBurrow = useCallback(
    (idx) => {
      if (doneRef.current || phaseRef.current !== "playing") return;
      const now = performance.now();

      // Anti-mash lockout guard
      if (now < whiffUntilRef.current) return;

      const list = burrowsRef.current;
      const b = list[idx];
      if (!b) return;

      const col = idx % 3;
      const pan = (col - 1) * 0.42;

      // Ignore tapping a hole currently finishing a whack/duck animation
      if (b.status === "whacked_cat" || b.status === "whacked_decoy" || b.status === "whiff") {
        return;
      }

      // EMPTY BURROW -> Anti-Mash 0.55s 「扑空硬直」 lockout!
      if (b.status === "idle" || b.status === "ducking") {
        whiffUntilRef.current = now + WHIFF_LOCK_MS;
        whiffLockedRef.current = true;
        setWhiffLocked(true);

        b.status = "whiff";
        b.statusEndsAt = now + WHIFF_FX_MS;
        b.fxSeq = fxSeqRef.current++;
        b.fxText = "扑空!";
        b.fxGolden = false;
        b.isRevealed = false;
        b.revealUntil = 0;

        playDialClick();
        setCue("扑空硬直！盯准冒头竹洞再出爪！");
        setBurrows(list.map((item) => ({ ...item })));
        return;
      }

      // POPPED REAL CAT (normal or Golden Aura Cat)
      if (b.moleType === "cat" || b.moleType === "golden_cat") {
        const isGolden = b.moleType === "golden_cat";
        const gain = isGolden ? 2 : 1;
        const nextScore = Math.min(cfg.target, scoreRef.current + gain);
        const nextCombo = comboRef.current + 1;
        const waveId = b.waveId;

        scoreRef.current = nextScore;
        comboRef.current = nextCombo;
        setScore(nextScore);
        setCombo(nextCombo);
        setComboSeq((s) => s + 1);

        b.status = "whacked_cat";
        b.statusEndsAt = now + WHACK_CAT_FX_MS;
        b.fxSeq = fxSeqRef.current++;
        b.fxText = isGolden ? "+2 金猫暴击!" : "+1 捕中!";
        b.fxGolden = isGolden;
        b.isRevealed = true;

        playBubblePop("white", Math.min(10, nextCombo + (isGolden ? 2 : 0)), pan);
        playGainMaterialize();
        if (isGolden) {
          playResonance(true);
        }

        // Check if any OTHER real cat from the same wave is still up (Stage 3 Double-Cat!)
        let remainingCats = 0;
        for (let i = 0; i < BURROW_COUNT; i += 1) {
          const other = list[i];
          if (other.status === "up" && (other.moleType === "cat" || other.moleType === "golden_cat")) {
            remainingCats += 1;
          }
        }

        // If no real cats remain, gently tuck leftover decoys from this wave & tee up next wave snappily
        if (remainingCats === 0) {
          for (let i = 0; i < BURROW_COUNT; i += 1) {
            const other = list[i];
            if (other.status === "up" && other.waveId === waveId && other.moleType === "decoy") {
              other.statusEndsAt = Math.min(other.statusEndsAt, now + 220);
            }
          }
          const isFever = feverRef.current;
          const minCycle = isFever ? Math.round(cfg.minCycleMs * 0.74) : cfg.minCycleMs;
          const gap = isFever
            ? randRange(cfg.waveGapMinMs * 0.7, cfg.waveGapMaxMs * 0.72)
            : randRange(cfg.waveGapMinMs, cfg.waveGapMaxMs);
          nextWaveAtRef.current = Math.max(now + gap, lastWaveAtRef.current + minCycle);
        }

        setBurrows(list.map((item) => ({ ...item })));

        // Check Final Rush trigger on catch threshold (<= 3 catches left)
        if (!feverRef.current && nextScore < cfg.target && cfg.target - nextScore <= 3) {
          feverRef.current = true;
          setFever(true);
          setFeverFlash(true);
          playRadarAlert(3);
          scheduleTimeout(() => setFeverFlash(false), 1050);
        }

        if (nextScore >= cfg.target) {
          finishTrial(
            "win",
            nextCombo >= 5
              ? `破幻完胜！${nextCombo} 连击锁定变色龙猫真身！`
              : "迷雾破幻成功！变色龙猫乖乖束手就擒！",
          );
          return;
        }

        setCue(
          isGolden
            ? `金猫暴击 +2！${nextCombo >= 2 ? `连击 ×${nextCombo}！` : "势不可挡！"}`
            : nextCombo >= 3
              ? `精准捕中！连击 ×${nextCombo}，节奏拉满！`
              : `捕中真身！(${nextScore}/${cfg.target})`,
        );
        return;
      }

      // POPPED DECOY -> Red burst + shake + -1 Focus Heart + reset combo
      const nextHearts = Math.max(0, heartsRef.current - 1);
      heartsRef.current = nextHearts;
      comboRef.current = 0;
      setHearts(nextHearts);
      setCombo(0);
      triggerShake();

      const decoyLabel = b.decoyName || "假影";
      b.status = "whacked_decoy";
      b.statusEndsAt = now + WHACK_DECOY_FX_MS;
      b.fxSeq = fxSeqRef.current++;
      b.fxText = "假影! -1心";
      b.fxGolden = false;
      b.isRevealed = true;

      setBurrows(list.map((item) => ({ ...item })));

      if (nextHearts <= 0) {
        finishTrial("fail", `误敲「${decoyLabel}」！专注心耗尽，变色龙猫溜进竹雾深处…`);
        return;
      }

      playBubbleMistake(pan);
      setCue(`惊走！误敲假影「${decoyLabel}」(-1 专注心)`);
    },
    [cfg, finishTrial, scheduleTimeout, triggerShake],
  );

  // Global Spacebar shortcut for Full-Map 「凝」 Pulse
  useEffect(() => {
    const onKeyDown = (e) => {
      if (e.repeat || e.ctrlKey || e.metaKey || e.altKey) return;
      if (e.code === "Space" || e.key === " ") {
        if (doneRef.current || phaseRef.current !== "playing") return;
        e.preventDefault();
        castGyoPulse();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [castGyoPulse]);

  // Master 60fps RAF loop: timer, Fever Rush, Gyo CD, whiff unlock, dwell bars, mole lifecycle, wave director
  useEffect(() => {
    const startNow = performance.now();
    nextWaveAtRef.current = startNow + 240;
    lastWaveAtRef.current = startNow - 400;

    let lastFrameMs = startNow;
    let lastShownSec = cfg.duration;
    let lastTone = "normal";
    let lastGyoState = "ready";
    let lastGyoSec = 0;
    let rafId = 0;

    const tick = (now) => {
      if (doneRef.current || phaseRef.current !== "playing") return;

      const dtSec = Math.min(0.1, Math.max(0, (now - lastFrameMs) / 1000));
      lastFrameMs = now;

      // 1. Live countdown timer
      const nextTime = Math.max(0, timeLeftRef.current - dtSec);
      timeLeftRef.current = nextTime;
      const timeRatio = clamp(nextTime / cfg.duration, 0, 1);

      if (timerFillRef.current) {
        timerFillRef.current.style.transform = `scaleX(${timeRatio.toFixed(4)})`;
      }

      const shownSec = Math.ceil(nextTime * 10) / 10;
      if (shownSec !== lastShownSec) {
        lastShownSec = shownSec;
        setSecLeft(shownSec);
      }

      const nextTone = nextTime <= 5 ? "danger" : nextTime <= 10 ? "warn" : "normal";
      if (nextTone !== lastTone) {
        lastTone = nextTone;
        setTimerTone(nextTone);
      }

      // Final 10s Fever Rush trigger
      if (!feverRef.current && nextTime <= 10) {
        feverRef.current = true;
        setFever(true);
        setFeverFlash(true);
        playRadarAlert(3);
        setCue("疾风破幻！最后 10 秒，冒头节奏全速提升！");
        scheduleTimeout(() => setFeverFlash(false), 1050);
      }

      if (nextTime <= 0) {
        finishTrial("fail", "竹林迷雾合拢，时间耗尽，变色龙猫趁机溜走…");
        return;
      }

      // 2. Anti-mash whiff lockout expiry
      if (whiffLockedRef.current && now >= whiffUntilRef.current) {
        whiffLockedRef.current = false;
        setWhiffLocked(false);
      }

      // 3. Full-Map 「凝」 Pulse active & cooldown progress bar
      const remPulseMs = Math.max(0, gyoPulseUntilRef.current - now);
      const remCdMs = Math.max(0, gyoCdEndRef.current - now);
      let nextGyoState = "ready";
      let nextGyoSec = 0;

      if (remPulseMs > 0) {
        nextGyoState = "active";
        nextGyoSec = Math.ceil(remPulseMs / 100) / 10;
        if (gyoCdFillRef.current) {
          gyoCdFillRef.current.style.transform = `scaleX(${clamp(remPulseMs / effectivePulseMs, 0, 1).toFixed(4)})`;
        }
      } else if (remCdMs > 0) {
        nextGyoState = "cooling";
        nextGyoSec = Math.ceil(remCdMs / 100) / 10;
        if (gyoCdFillRef.current) {
          const charge = clamp(1 - remCdMs / effectiveGyoCdMs, 0, 1);
          gyoCdFillRef.current.style.transform = `scaleX(${charge.toFixed(4)})`;
        }
      } else if (gyoCdFillRef.current) {
        gyoCdFillRef.current.style.transform = "scaleX(1)";
      }

      if (nextGyoState !== lastGyoState) {
        lastGyoState = nextGyoState;
        setGyoState(nextGyoState);
      }
      if (nextGyoSec !== lastGyoSec) {
        lastGyoSec = nextGyoSec;
        setGyoDisplaySec(nextGyoSec);
      }

      // 4. Update all 9 burrows: dwell bars, lens reveal persistence, ducking & FX completion
      const list = burrowsRef.current;
      const centers = burrowCentersRef.current;
      const lens = lensPosRef.current;
      const radius = lensRadiusRef.current;
      const pulseActive = remPulseMs > 0;
      let burrowsDirty = false;
      let activeCats = 0;
      let activeUp = 0;
      let catEscapedThisTick = false;

      for (let i = 0; i < BURROW_COUNT; i += 1) {
        const b = list[i];

        if (b.status === "up") {
          // Check live 「凝」 lens + pulse reveal persistence
          if (lens.active) {
            const c = centers[i];
            if (c && Math.hypot(c.x - lens.x, c.y - lens.y) <= radius) {
              b.revealUntil = Math.max(b.revealUntil, now + SCAN_PERSIST_MS);
            }
          }
          if (pulseActive) {
            b.revealUntil = Math.max(b.revealUntil, gyoPulseUntilRef.current);
          }

          const shouldReveal = now < b.revealUntil;
          if (shouldReveal !== b.isRevealed) {
            b.isRevealed = shouldReveal;
            burrowsDirty = true;
          }

          // Check dwell expiration -> duck back into bamboo
          if (now >= b.statusEndsAt) {
            const wasCat = b.moleType === "cat" || b.moleType === "golden_cat";
            b.status = "ducking";
            b.statusEndsAt = now + DUCK_FX_MS;
            b.escapedCat = wasCat;
            b.isRevealed = false;
            b.revealUntil = 0;
            burrowsDirty = true;

            if (wasCat) {
              catEscapedThisTick = true;
            }
          } else {
            // Update 60fps shrinking dwell bar directly via DOM ref
            activeUp += 1;
            if (b.moleType === "cat" || b.moleType === "golden_cat") {
              activeCats += 1;
            }
            const dwellRatio = clamp((b.statusEndsAt - now) / Math.max(1, b.dwellMs), 0, 1);
            const fillEl = dwellFillRefs.current[i];
            if (fillEl) {
              fillEl.style.transform = `scaleX(${dwellRatio.toFixed(4)})`;
              const tone = dwellRatio <= 0.28 ? "urgent" : dwellRatio <= 0.56 ? "warn" : "fresh";
              if (fillEl.dataset.tone !== tone) {
                fillEl.dataset.tone = tone;
              }
            }
          }
        } else if (
          (b.status === "ducking" ||
            b.status === "whacked_cat" ||
            b.status === "whacked_decoy" ||
            b.status === "whiff") &&
          now >= b.statusEndsAt
        ) {
          // Reset back to idle
          b.status = "idle";
          b.moleType = null;
          b.decoyKind = null;
          b.decoyName = "";
          b.revealUntil = 0;
          b.isRevealed = false;
          b.scannedPinged = false;
          b.fxText = "";
          b.fxGolden = false;
          b.escapedCat = false;
          burrowsDirty = true;
        }
      }

      if (catEscapedThisTick) {
        playPageTurn(-1);
        if (comboRef.current > 0) {
          comboRef.current = 0;
          setCombo(0);
        }
        // Schedule next wave promptly after a missed cat so flow never stalls
        const gap = feverRef.current ? 220 : 300;
        nextWaveAtRef.current = Math.min(nextWaveAtRef.current, now + gap);
        if (nextWaveAtRef.current < now + 180) {
          nextWaveAtRef.current = now + gap;
        }
      }

      if (burrowsDirty) {
        setBurrows(list.map((item) => ({ ...item })));
      }

      // 5. Wave Spawner Director: keep continuous snappy arcade rhythm!
      const waveReady =
        activeCats === 0 &&
        now >= nextWaveAtRef.current &&
        activeUp <= (feverRef.current ? 2 : 1);

      if (waveReady) {
        const spawned = spawnWave(now);
        if (spawned) {
          const isFever = feverRef.current;
          const minCycle = isFever ? Math.round(cfg.minCycleMs * 0.74) : cfg.minCycleMs;
          nextWaveAtRef.current = now + minCycle;
        }
      }

      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [cfg, effectiveGyoCdMs, effectivePulseMs, finishTrial, scheduleTimeout, spawnWave]);

  // Convert viewport pointer event to exact local stage coordinates
  const toStagePoint = useCallback((clientX, clientY) => {
    const el = stageElRef.current;
    if (!el) return null;
    const rect = el.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return null;
    const scaleX = el.clientWidth / rect.width;
    const scaleY = el.clientHeight / rect.height;
    return {
      x: clamp((clientX - rect.left) * scaleX, 0, el.clientWidth),
      y: clamp((clientY - rect.top) * scaleY, 0, el.clientHeight),
    };
  }, []);

  const readBurrowIndexFromTarget = (target) => {
    if (!target || typeof target.closest !== "function") return null;
    const el = target.closest("[data-burrow-idx]");
    if (!el) return null;
    const parsed = Number(el.getAttribute("data-burrow-idx"));
    return Number.isInteger(parsed) && parsed >= 0 && parsed < BURROW_COUNT ? parsed : null;
  };

  const handleStagePointerDown = useCallback(
    (e) => {
      if (doneRef.current || phaseRef.current !== "playing") return;
      const pt = toStagePoint(e.clientX, e.clientY);
      if (pt) {
        lensPosRef.current = { x: pt.x, y: pt.y, active: true };
        setLensVisible(true);
        syncLensDom(pt.x, pt.y);
        applyLensScan(performance.now());
      }

      const burrowIdx = readBurrowIndexFromTarget(e.target);

      if (e.pointerType === "touch") {
        if (pt) {
          touchGestureRef.current = {
            pointerId: e.pointerId,
            startX: pt.x,
            startY: pt.y,
            moved: false,
            startIdx: burrowIdx,
          };
        }
      } else if (e.button === 0 && burrowIdx !== null) {
        // Zero-latency desktop mouse/pen whack
        lastPointerWhackAtRef.current = performance.now();
        whackBurrow(burrowIdx);
      }
    },
    [applyLensScan, syncLensDom, toStagePoint, whackBurrow],
  );

  const handleStagePointerMove = useCallback(
    (e) => {
      if (doneRef.current || phaseRef.current !== "playing") return;
      const pt = toStagePoint(e.clientX, e.clientY);
      if (!pt) return;

      lensPosRef.current = { x: pt.x, y: pt.y, active: true };
      if (!lensVisible) setLensVisible(true);
      syncLensDom(pt.x, pt.y);
      applyLensScan(performance.now());

      const g = touchGestureRef.current;
      if (g && g.pointerId === e.pointerId && !g.moved) {
        if (Math.hypot(pt.x - g.startX, pt.y - g.startY) > TOUCH_DRAG_PX) {
          g.moved = true;
        }
      }
    },
    [applyLensScan, lensVisible, syncLensDom, toStagePoint],
  );

  const handleStagePointerUp = useCallback(
    (e) => {
      const g = touchGestureRef.current;
      if (!g || g.pointerId !== e.pointerId) return;
      touchGestureRef.current = null;

      if (e.type === "pointerup" && !g.moved && g.startIdx !== null) {
        lastPointerWhackAtRef.current = performance.now();
        whackBurrow(g.startIdx);
      } else if (g.moved) {
        lastTouchSlideAtRef.current = performance.now();
      }
    },
    [whackBurrow],
  );

  const handleStagePointerLeave = useCallback((e) => {
    if (e.pointerType === "mouse") {
      lensPosRef.current = { ...lensPosRef.current, active: false };
      setLensVisible(false);
    }
  }, []);

  const handleBurrowClick = useCallback(
    (idx) => {
      const now = performance.now();
      // Guard against duplicate browser click right after pointerdown / touch tap / touch slide
      if (now - lastPointerWhackAtRef.current < 360) return;
      if (now - lastTouchSlideAtRef.current < 360) return;
      whackBurrow(idx);
    },
    [whackBurrow],
  );

  const progressRatio = clamp(score / cfg.target, 0, 1);
  const gyoDisabled = gyoState !== "ready" || phase !== "playing" || doneRef.current;

  return (
    <div
      className="dt-arena dt-arena--leaf cat-arena"
      style={{ "--cat-accent": art.accent }}
    >
      {/* Top Compact Arcade HUD */}
      <div className="dt-hud cat-hud">
        <span className={"dt-pill cat-pill-score " + (fever ? "is-hot" : "is-good")}>
          <Crosshair size={12} aria-hidden="true" />
          <span className="cat-num">
            捕中 {score} / {cfg.target}
          </span>
          <span className="cat-score-mini-bar" aria-hidden="true">
            <span
              className="cat-score-mini-fill"
              style={{ transform: `scaleX(${progressRatio.toFixed(3)})` }}
            />
          </span>
        </span>

        <span
          className={
            "dt-pill cat-num " +
            (timerTone === "danger"
              ? "is-danger"
              : timerTone === "warn"
                ? "is-warn"
                : "")
          }
        >
          <Clock size={12} aria-hidden="true" />
          <span>{secLeft.toFixed(1)}s</span>
        </span>

        <span
          className="dt-pill cat-pill-hearts"
          aria-label={`专注心 ${hearts} / ${cfg.maxHearts}`}
        >
          {Array.from({ length: cfg.maxHearts }, (_, idx) => {
            const alive = idx < hearts;
            return (
              <span
                key={idx}
                className={"cat-heart-icon " + (alive ? "" : "is-lost")}
              >
                <Heart
                  size={12}
                  fill={alive ? "currentColor" : "none"}
                  aria-hidden="true"
                />
              </span>
            );
          })}
        </span>

        {combo >= 2 && (
          <span key={`cb-${comboSeq}`} className="dt-pill cat-pill-combo cat-num">
            <Flame size={12} aria-hidden="true" /> 连击 ×{combo}
          </span>
        )}

        {fever && (
          <span className="dt-pill cat-pill-fever">
            <Zap size={12} aria-hidden="true" /> 疾风破幻
          </span>
        )}

        {perkActive && (
          <span className="dt-pill cat-pill-perk">
            <Sparkles size={12} aria-hidden="true" /> 偷窥增幅
          </span>
        )}
      </div>

      {/* 290px Bamboo Thicket 3x3 Whack-a-Mole Stage */}
      <div
        ref={stageElRef}
        className={[
          "cat-stage",
          shakeClass,
          fever ? "is-fever" : "",
          gyoState === "active" ? "is-gyo-pulse" : "",
          whiffLocked ? "is-whiff-lock" : "",
        ]
          .filter(Boolean)
          .join(" ")}
        onPointerDown={handleStagePointerDown}
        onPointerMove={handleStagePointerMove}
        onPointerUp={handleStagePointerUp}
        onPointerCancel={handleStagePointerUp}
        onPointerLeave={handleStagePointerLeave}
      >
        <TrialSceneBackdrop
          cardId="035"
          showMid={false}
          showNear={true}
          nearOpacity={0.62}
          dim={0.26}
        />

        {/* Top 60fps Timer Ribbon */}
        <div className="cat-timer-ribbon" aria-hidden="true">
          <div
            ref={timerFillRef}
            className={
              "cat-timer-ribbon-fill " +
              (timerTone === "danger"
                ? "is-danger"
                : timerTone === "warn"
                  ? "is-warn"
                  : "")
            }
            style={{ transform: "scaleX(1)" }}
          />
        </div>

        {/* Drifting bamboo mist & forest fireflies */}
        <div className="cat-mist-layer cat-mist-layer--a" aria-hidden="true" />
        <div className="cat-mist-layer cat-mist-layer--b" aria-hidden="true" />
        <div className="cat-fireflies" aria-hidden="true">
          {FIREFLIES.map((f) => (
            <span
              key={f.id}
              className="cat-firefly"
              style={{
                left: f.left,
                top: f.top,
                animationDelay: f.delay,
                animationDuration: f.dur,
              }}
            />
          ))}
        </div>

        {/* Full-Map 「凝」 Pulse Aura Veil & Expanding Shockwave Ring */}
        <div className="cat-gyo-aura-veil" aria-hidden="true" />
        {gyoWaveSeq > 0 && (
          <div key={gyoWaveSeq} className="cat-gyo-wave-layer" aria-hidden="true">
            <div className="cat-gyo-ring" />
            <div className="cat-gyo-ring cat-gyo-ring--echo" />
          </div>
        )}

        {/* 3x3 Bamboo Burrow Grid */}
        <div className="cat-grid" role="group" aria-label="迷雾竹林 3乘3 竹洞破幻区">
          {burrows.map((b, idx) => {
            const isUp = b.status === "up";
            const isDucking = b.status === "ducking";
            const isWhackedCat = b.status === "whacked_cat";
            const isWhackedDecoy = b.status === "whacked_decoy";
            const isWhiff = b.status === "whiff";

            const isCat = b.moleType === "cat" || b.moleType === "golden_cat";
            const isGolden = b.moleType === "golden_cat";
            const revealedCat = isUp && b.isRevealed && isCat;
            const revealedDecoy = isUp && b.isRevealed && b.moleType === "decoy";
            const camoShrouded = isUp && !b.isRevealed;

            const ariaText = revealedCat
              ? isGolden
                ? `竹洞 ${idx + 1} · 金色变色龙猫`
                : `竹洞 ${idx + 1} · 变色龙猫真身`
              : revealedDecoy
                ? `竹洞 ${idx + 1} · 假影 ${b.decoyName}`
                : isUp
                  ? `竹洞 ${idx + 1} · 拟态雾团`
                  : `竹洞 ${idx + 1} · 空洞`;

            return (
              <div key={idx} className="cat-cell">
                <button
                  ref={(el) => {
                    burrowElsRef.current[idx] = el;
                  }}
                  type="button"
                  data-burrow-idx={idx}
                  aria-label={ariaText}
                  disabled={phase !== "playing"}
                  onClick={() => handleBurrowClick(idx)}
                  className={[
                    "cat-burrow-btn",
                    isUp ? "is-up" : "",
                    camoShrouded ? "is-camo" : "",
                    revealedCat ? "is-real-cat" : "",
                    revealedCat && isGolden ? "is-golden-cat" : "",
                    revealedDecoy ? "is-decoy" : "",
                    isWhackedCat ? "is-whacked-cat" : "",
                    isWhackedDecoy ? "is-whacked-decoy" : "",
                    isDucking ? "is-ducking" : "",
                    isWhiff ? "is-whiff" : "",
                  ]
                    .filter(Boolean)
                    .join(" ")}
                >
                  {/* Back Dark Hollow Cavity */}
                  <span className="cat-burrow-hole" aria-hidden="true" />

                  {/* Clipped Pop-Up Actor Well */}
                  <span className="cat-mole-mask" aria-hidden="true">
                    {isUp && (
                      <span
                        key={`up-${b.fxSeq}`}
                        className={[
                          "cat-mole-actor is-pop-in",
                          camoShrouded ? "is-camo-body" : "",
                          revealedCat ? "is-cat-body" : "",
                          revealedCat && isGolden ? "is-golden-body" : "",
                          revealedDecoy ? "is-decoy-body" : "",
                        ]
                          .filter(Boolean)
                          .join(" ")}
                      >
                        {camoShrouded && <CamoMistSvg gradId={`catCamoUp-${idx}`} />}

                        {revealedCat && (
                          <span className="cat-cat-stage">
                            <span
                              className={
                                "cat-target-ring " + (isGolden ? "is-golden" : "")
                              }
                            />
                            <TrialArtSprite
                              cardId="035"
                              layer="mid"
                              className="cat-real-sprite"
                              alt=""
                            />
                          </span>
                        )}

                        {revealedDecoy && (
                          <span className="cat-decoy-stage">
                            <span className="cat-decoy-ring" />
                            <DecoySvg kind={b.decoyKind} />
                          </span>
                        )}
                      </span>
                    )}

                    {isDucking && (
                      <span key={`duck-${b.fxSeq}`} className="cat-mole-actor is-duck-out">
                        <CamoMistSvg gradId={`catCamoDuck-${idx}`} />
                      </span>
                    )}

                    {isWhackedDecoy && (
                      <span key={`bonk-${b.fxSeq}`} className="cat-mole-actor is-bonk-out">
                        <DecoySvg kind={b.decoyKind} />
                      </span>
                    )}
                  </span>

                  {/* Illustrated Bamboo-Bush & Stump Foreground Rim */}
                  <span className="cat-burrow-front" aria-hidden="true">
                    <BurrowRimSvg />
                  </span>

                  {/* Shrinking Dwell-Time Progress Bar (60fps GPU scaleX via ref) */}
                  <span
                    className={"cat-dwell-track " + (isUp ? "is-shown" : "")}
                    aria-hidden="true"
                  >
                    <span
                      ref={(el) => {
                        dwellFillRefs.current[idx] = el;
                      }}
                      className="cat-dwell-fill"
                      data-tone="fresh"
                      style={{ transform: "scaleX(1)" }}
                    />
                  </span>

                  {/* Unclipped Top FX & Tags Layer */}
                  <span className="cat-burrow-fx" aria-hidden="true">
                    {revealedCat && (
                      <span
                        className={
                          "cat-scan-tag " + (isGolden ? "is-golden" : "is-real")
                        }
                      >
                        {isGolden ? "★ 金猫 +2" : "真身!"}
                      </span>
                    )}

                    {revealedDecoy && (
                      <span className="cat-scan-tag is-fake">假!</span>
                    )}

                    {isWhackedCat && (
                      <span
                        key={`wcat-${b.fxSeq}`}
                        className={
                          "cat-poof-fx " + (b.fxGolden ? "is-golden" : "")
                        }
                      >
                        <span className="cat-poof-burst" />
                        <span className="cat-poof-stars" />
                        <TrialArtSprite
                          cardId="035"
                          layer="mid"
                          className="cat-poof-leap"
                          alt=""
                        />
                        <span className="cat-float-tag is-hit">{b.fxText}</span>
                      </span>
                    )}

                    {isWhackedDecoy && (
                      <span key={`wdec-${b.fxSeq}`} className="cat-bonk-fx">
                        <span className="cat-bonk-burst" />
                        <span className="cat-float-tag is-miss">{b.fxText}</span>
                      </span>
                    )}

                    {isWhiff && (
                      <span key={`whf-${b.fxSeq}`} className="cat-whiff-fx">
                        <span className="cat-whiff-x">
                          <X size={18} strokeWidth={3} />
                        </span>
                        <span className="cat-float-tag is-whiff">{b.fxText}</span>
                      </span>
                    )}

                    {isDucking && b.escapedCat && (
                      <span key={`esc-${b.fxSeq}`} className="cat-leaf-puff">
                        <span className="cat-leaf-puff-ring" />
                      </span>
                    )}
                  </span>
                </button>
              </div>
            );
          })}
        </div>

        {/* Live 60fps 「凝」 Gyo Lens Circle */}
        <div
          ref={lensElRef}
          className={[
            "cat-gyo-lens",
            lensVisible && phase === "playing" ? "is-visible" : "",
            gyoState === "active" ? "is-pulsed" : "",
            whiffLocked ? "is-whiff-lock" : "",
            perkActive ? "is-perk" : "",
          ]
            .filter(Boolean)
            .join(" ")}
          style={{ "--lens-d": `${effectiveLensRadius * 2}px` }}
          aria-hidden="true"
        >
          <span className="cat-gyo-lens-ring" />
          <span className="cat-gyo-lens-cross" />
          <span className="cat-gyo-lens-rune">
            {whiffLocked ? "硬直" : "凝"}
          </span>
        </div>

        {/* Non-blocking Final 10s Fever Rush Flash */}
        {feverFlash && phase === "playing" && (
          <div className="cat-fever-banner" aria-hidden="true">
            <span className="cat-fever-stamp">
              <Zap size={16} aria-hidden="true" /> 疾风破幻!
            </span>
          </div>
        )}

        {/* Win / Fail Closure Overlay with Real 035 Artwork */}
        {(phase === "win" || phase === "fail") && (
          <div
            className={"cat-end-overlay " + (phase === "fail" ? "is-fail" : "is-win")}
            aria-live="assertive"
          >
            <TrialArtSprite
              cardId="035"
              layer="mid"
              className="cat-end-sprite"
              alt="变色龙猫"
            />
            <span className="cat-end-stamp">
              {phase === "win" ? "破幻成功 · 捕获真身!" : "变色龙猫溜走了!"}
            </span>
          </div>
        )}
      </div>

      {/* Bottom Full-Map 「凝」 Pulse Button + Crisp 1-Line Status */}
      <div className="cat-controls">
        <button
          type="button"
          className={[
            "cat-gyo-btn",
            gyoState === "active" ? "is-active" : "",
            gyoState === "cooling" ? "is-cooling" : "",
            fever && gyoState === "ready" ? "is-fever" : "",
          ]
            .filter(Boolean)
            .join(" ")}
          disabled={gyoDisabled}
          onClick={castGyoPulse}
        >
          {gyoState !== "ready" && (
            <span
              ref={gyoCdFillRef}
              className={
                "cat-gyo-cd-fill " + (gyoState === "active" ? "is-active" : "")
              }
              style={{ transform: gyoState === "active" ? "scaleX(1)" : "scaleX(0)" }}
              aria-hidden="true"
            />
          )}
          <span className="cat-gyo-btn-inner cat-num">
            <Eye size={17} aria-hidden="true" />
            <span>
              {gyoState === "active"
                ? `全图透视中 ${gyoDisplaySec.toFixed(1)}s`
                : gyoState === "cooling"
                  ? `凝气恢复 ${gyoDisplaySec.toFixed(1)}s`
                  : "施展「凝」全图透视"}
            </span>
            <span className="cat-keycap" aria-hidden="true">
              Space
            </span>
          </span>
        </button>

        <p className="cat-feedback" role="status" aria-live="polite">
          {cue}
        </p>
      </div>
    </div>
  );
}
