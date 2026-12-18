import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  Clock,
  CloudLightning,
  CloudRain,
  Flame,
  Heart,
  Music,
  Sparkles,
  Star,
  Sun,
} from "lucide-react";
import { TrialPropGlyph } from "../../IslandGlyphs";
import {
  TrialArtSprite,
  TrialSceneBackdrop,
  useTrialParallaxArt,
} from "../TrialSceneBackdrop";
import {
  playAngelBreath,
  playBubbleMistake,
  playBubblePop,
  playClick,
  playDialClick,
  playGainMaterialize,
  playPageTurn,
  playRadarAlert,
  playResonance,
  playSpellCast,
  playStampThud,
  playWaterPour,
} from "../../../utils/sound";
import "../../../styles/trials-group-e-panda.css";

/* ============================================================================
 * 099 佣人熊猫 · 阳光托儿所手忙脚乱 (Overcooked-Style 3-Zone Nursery Simulator)
 *
 * Three simultaneous live real-time mechanics with Maid Panda physically
 * dashing across the wooden floor track:
 *   1. 左区 · 摇篮区 (Cradle): Live Baby Mood (0-100%) drains continuously;
 *      tap or hold to rock & feed (+24% mood + milk/music sparkles + Happiness).
 *      Periodic bouncing Plush Toy / Pacifier bubbles pop overhead (+12% bonus).
 *   2. 中区 · 竹竿区 (Laundry): Fresh laundry dries on a sunlit bamboo pole;
 *      Sudden Rain Clouds arrive with a 1.5s thunder warning then soak clothes.
 *      2-3 crisp pulls stash laundry dry for a +14% Happiness burst!
 *   3. 右区 · 灶台区 (Stove): Live Porridge Temperature (0-100 deg) rises
 *      steadily; stir inside the glowing Golden Zone (45-78 deg; 36-84 deg w/ Perk)
 *      to drop -22 deg and serve a steaming bowl (+9% Happiness + baby soothe).
 *      Boil-over at 100 deg costs 1 Calm Heart; stirring below 30 deg yields no bonus.
 *
 * Controls: Click/tap any room or bottom command button, or press 1/2/3 or A/S/D.
 * Perk (047 睡眠少女): Baby mood drain -30% & wider stove Golden Zone (36-84 deg).
 * ============================================================================ */

const ROOM_ORDER = ["cradle", "laundry", "stove"];
const ROOM_INDEX = { cradle: 0, laundry: 1, stove: 2 };
const ROOM_PAN = { cradle: -0.48, laundry: 0, stove: 0.48 };
const ROOM_X_PCT = { cradle: 17, laundry: 50, stove: 83 };

const STAGE_CFG = {
  1: {
    duration: 36,
    maxHearts: 3,
    babyDrain: 5.2,
    stoveRate: 11,
    rainWarnSec: 1.5,
    rainSoakRate: 17,
    pullsNeeded: 2,
    firstStormSec: 5.0,
    stormGapMin: 8.8,
    stormGapMax: 10.6,
    twinSqualls: false,
    firstToySec: 7.4,
    toyGapMin: 10.2,
    toyGapMax: 12.2,
    toyLifeSec: 4.5,
    doubleToys: false,
    stageTag: "初级值班 · 晴空托儿所",
  },
  2: {
    duration: 34,
    maxHearts: 3,
    babyDrain: 7.2,
    stoveRate: 15,
    rainWarnSec: 1.5,
    rainSoakRate: 22,
    pullsNeeded: 3,
    firstStormSec: 4.2,
    stormGapMin: 6.8,
    stormGapMax: 8.5,
    twinSqualls: true,
    firstToySec: 6.2,
    toyGapMin: 8.8,
    toyGapMax: 10.4,
    toyLifeSec: 4.0,
    doubleToys: false,
    stageTag: "进阶值班 · 双阵急雨",
  },
  3: {
    duration: 32,
    maxHearts: 2,
    babyDrain: 9.0,
    stoveRate: 19,
    rainWarnSec: 1.5,
    rainSoakRate: 26,
    pullsNeeded: 3,
    firstStormSec: 3.4,
    stormGapMin: 5.6,
    stormGapMax: 7.0,
    twinSqualls: true,
    firstToySec: 5.8,
    toyGapMin: 8.6,
    toyGapMax: 10.0,
    toyLifeSec: 3.6,
    doubleToys: true,
    stageTag: "宗师高峰 · 黄金连携",
  },
};

function clamp(v, min, max) {
  return Math.max(min, Math.min(max, v));
}

function randRange(min, max) {
  return min + Math.random() * (max - min);
}

/* ---------- Bespoke Cel-Shaded Island Pop Room Vignettes (Zero Emojis) ---------- */

function CradleVignette({ mood, rockingSeq }) {
  const fussy = mood <= 28;
  const happy = mood >= 72;
  const groupClass =
    "tgp-cradle-group" +
    (fussy ? " is-fussy" : rockingSeq > 0 ? " is-rocking" : "");

  return (
    <svg viewBox="0 0 120 68" className="tgp-vignette-svg" aria-hidden="true">
      {/* Soft nursery floor rug */}
      <ellipse cx="60" cy="59" rx="42" ry="6" fill="#ffd23f" fillOpacity="0.34" />
      <g key={fussy ? "fussy" : rockingSeq} className={groupClass}>
        {/* Curved wooden cradle rockers */}
        <path
          d="M22 51 Q60 63 98 51"
          fill="none"
          stroke="#16132e"
          strokeWidth="3.5"
          strokeLinecap="round"
        />
        <path
          d="M25 50 Q60 60 95 50"
          fill="none"
          stroke="#c8833e"
          strokeWidth="2.5"
          strokeLinecap="round"
        />
        {/* Wooden cradle basket */}
        <path
          d="M26 30 H94 L87 50 H33 Z"
          fill="#e5aa63"
          stroke="#16132e"
          strokeWidth="2.4"
          strokeLinejoin="round"
        />
        <line x1="42" y1="30" x2="45" y2="50" stroke="#9c5d26" strokeWidth="2" />
        <line x1="60" y1="30" x2="60" y2="50" stroke="#9c5d26" strokeWidth="2" />
        <line x1="78" y1="30" x2="75" y2="50" stroke="#9c5d26" strokeWidth="2" />
        {/* Baby swaddle matching 099-mid.webp teal blanket */}
        <ellipse
          cx="64"
          cy="30"
          rx="23"
          ry="10"
          fill="#24c8c0"
          stroke="#16132e"
          strokeWidth="2.2"
        />
        {/* Baby head */}
        <circle
          cx="47"
          cy="25"
          r="10.5"
          fill="#ffdfc2"
          stroke="#16132e"
          strokeWidth="2.2"
        />
        {/* Baby hair tuft */}
        <path
          d="M41 16 Q47 11 54 17 Q50 18 46 17 Z"
          fill="#5c3b28"
          stroke="#16132e"
          strokeWidth="1.4"
        />
        {/* Facial expression */}
        {fussy ? (
          <>
            <path d="M42 23 L45 25 L42 26" fill="none" stroke="#16132e" strokeWidth="1.8" strokeLinecap="round" />
            <path d="M52 23 L49 25 L52 26" fill="none" stroke="#16132e" strokeWidth="1.8" strokeLinecap="round" />
            <ellipse cx="47" cy="30" rx="3.4" ry="2.6" fill="#ff5d5d" stroke="#16132e" strokeWidth="1.4" />
            {/* Crying teardrop waves */}
            <path d="M32 18 Q28 21 31 24" fill="none" stroke="#4ab3ff" strokeWidth="2" strokeLinecap="round" />
            <path d="M62 15 Q66 18 63 21" fill="none" stroke="#4ab3ff" strokeWidth="2" strokeLinecap="round" />
          </>
        ) : happy ? (
          <>
            <path d="M41.5 24.5 Q43.5 22 45.5 24.5" fill="none" stroke="#16132e" strokeWidth="1.8" strokeLinecap="round" />
            <path d="M48.5 24.5 Q50.5 22 52.5 24.5" fill="none" stroke="#16132e" strokeWidth="1.8" strokeLinecap="round" />
            {/* Golden pacifier matching 099-mid */}
            <circle cx="47" cy="29.5" r="2.7" fill="#ffd23f" stroke="#16132e" strokeWidth="1.4" />
          </>
        ) : (
          <>
            <circle cx="43.5" cy="24.5" r="1.4" fill="#16132e" />
            <circle cx="50.5" cy="24.5" r="1.4" fill="#16132e" />
            <path d="M44.5 29.5 Q47 28 49.5 29.5" fill="none" stroke="#16132e" strokeWidth="1.6" strokeLinecap="round" />
          </>
        )}
      </g>
    </svg>
  );
}

function LaundryVignette({ stormPhase, pullsDone, pullsNeeded }) {
  const windy = stormPhase === "warning" || stormPhase === "raining";
  const stashed = stormPhase === "stashed";
  const totalClothes = pullsNeeded;
  const remaining = stashed ? 0 : Math.max(0, totalClothes - pullsDone);
  const colors = ["#ff9ec6", "#fff6e0", "#8ff5e8"];
  const xs = totalClothes === 2 ? [36, 74] : [26, 56, 86];

  return (
    <svg viewBox="0 0 120 68" className="tgp-vignette-svg" aria-hidden="true">
      {/* Sun glow when clear */}
      {!windy && (
        <circle cx="98" cy="14" r="9" fill="#ffd23f" stroke="#16132e" strokeWidth="1.8" />
      )}
      {/* Bamboo clothesline pole */}
      <line
        x1="8"
        y1="19"
        x2="112"
        y2="16"
        stroke="#16132e"
        strokeWidth="5.2"
        strokeLinecap="round"
      />
      <line
        x1="9"
        y1="19"
        x2="111"
        y2="16"
        stroke="#86c45e"
        strokeWidth="2.8"
        strokeLinecap="round"
      />
      {/* Hanging garments */}
      {xs.map((x, idx) => {
        const visible = idx >= totalClothes - remaining;
        if (!visible) return null;
        return (
          <g
            key={idx}
            className={"tgp-cloth-item" + (windy ? " is-windy" : "")}
            style={{ transformOrigin: `${x + 10}px 18px` }}
          >
            {/* Wooden clothespin */}
            <rect
              x={x + 7}
              y="12"
              width="5"
              height="9"
              rx="1.5"
              fill="#ffd23f"
              stroke="#16132e"
              strokeWidth="1.5"
            />
            {/* Garment shirt / scalloped cloth */}
            <path
              d={`M${x + 2} 21 H${x + 18} L${x + 21} 45 Q${x + 15} 48 ${x + 10} 45 Q${x + 5} 48 ${x - 1} 45 Z`}
              fill={colors[idx % colors.length]}
              stroke="#16132e"
              strokeWidth="2"
              strokeLinejoin="round"
            />
          </g>
        );
      })}
      {/* Empty sunny basket when stashed dry */}
      {stashed && (
        <g>
          <path
            d="M38 38 H82 L76 56 H44 Z"
            fill="#e5aa63"
            stroke="#16132e"
            strokeWidth="2.2"
            strokeLinejoin="round"
          />
          <path
            d="M44 38 Q60 25 76 38 Z"
            fill="#ff9ec6"
            stroke="#16132e"
            strokeWidth="2"
          />
        </g>
      )}
    </svg>
  );
}

function StoveVignette({ temp, sweetMin, sweetMax }) {
  const inSweet = temp >= sweetMin && temp <= sweetMax;
  const tooHot = temp > sweetMax;
  const lidClass = "tgp-pot-lid" + (tooHot ? " is-hot" : inSweet ? " is-sweet" : "");

  return (
    <svg viewBox="0 0 120 68" className="tgp-vignette-svg" aria-hidden="true">
      {/* Rising steam curls */}
      {temp >= 34 && (
        <g
          fill="none"
          stroke={tooHot ? "#ff5d5d" : inSweet ? "#ffd23f" : "#9ba7c2"}
          strokeWidth="2.4"
          strokeLinecap="round"
        >
          <path d="M44 24 Q40 16 45 10" />
          <path d="M60 22 Q56 14 61 7" />
          <path d="M76 24 Q72 16 77 10" />
        </g>
      )}
      {/* Hearth burner base */}
      <rect
        x="26"
        y="53"
        width="68"
        height="8"
        rx="4"
        fill="#2b2557"
        stroke="#16132e"
        strokeWidth="2"
      />
      {/* Flickering hearth flames */}
      <g className="tgp-stove-flame">
        <path
          d="M46 53 Q50 42 54 53 Z"
          fill={tooHot ? "#ff5d5d" : "#ffab1f"}
        />
        <path
          d="M55 53 Q60 39 65 53 Z"
          fill={tooHot ? "#ff5d5d" : "#ffd23f"}
        />
        <path
          d="M66 53 Q70 42 74 53 Z"
          fill={tooHot ? "#ff5d5d" : "#ffab1f"}
        />
      </g>
      {/* Clay porridge pot body */}
      <path
        d="M34 31 H86 V44 C86 51 75 54 60 54 C45 54 34 51 34 44 Z"
        fill={tooHot ? "#ff7b6b" : inSweet ? "#f5b041" : "#d4845a"}
        stroke="#16132e"
        strokeWidth="2.4"
        strokeLinejoin="round"
      />
      {/* Side handles */}
      <path d="M34 35 H27 C25 35 25 42 28 42 H34" fill="none" stroke="#16132e" strokeWidth="2.4" />
      <path d="M86 35 H93 C95 35 95 42 92 42 H86" fill="none" stroke="#16132e" strokeWidth="2.4" />
      {/* Pot lid */}
      <g className={lidClass}>
        <path
          d="M31 31 Q60 20 89 31 Z"
          fill="#fff6e0"
          stroke="#16132e"
          strokeWidth="2.2"
          strokeLinejoin="round"
        />
        <circle cx="60" cy="23" r="3.5" fill="#ffd23f" stroke="#16132e" strokeWidth="1.8" />
      </g>
    </svg>
  );
}

function FlyingToyGlyph({ kind = "bear" }) {
  if (kind === "pacifier") {
    return (
      <svg width="28" height="28" viewBox="0 0 28 28" aria-hidden="true">
        <circle cx="14" cy="17" r="6.5" fill="none" stroke="#16132e" strokeWidth="2.6" />
        <circle cx="14" cy="17" r="6.5" fill="none" stroke="#ffd23f" strokeWidth="1.4" />
        <ellipse cx="14" cy="11" rx="8.5" ry="5.5" fill="#24c8c0" stroke="#16132e" strokeWidth="2.2" />
        <circle cx="14" cy="11" r="3.2" fill="#ffd23f" stroke="#16132e" strokeWidth="1.8" />
      </svg>
    );
  }
  return (
    <svg width="28" height="28" viewBox="0 0 28 28" aria-hidden="true">
      <circle cx="8" cy="8.5" r="3.6" fill="#2b2557" stroke="#16132e" strokeWidth="1.8" />
      <circle cx="20" cy="8.5" r="3.6" fill="#2b2557" stroke="#16132e" strokeWidth="1.8" />
      <circle cx="14" cy="15" r="8.5" fill="#fffaf0" stroke="#16132e" strokeWidth="2.2" />
      <ellipse cx="10.8" cy="14" rx="2.1" ry="2.6" fill="#2b2557" />
      <ellipse cx="17.2" cy="14" rx="2.1" ry="2.6" fill="#2b2557" />
      <circle cx="11" cy="13.5" r="0.7" fill="#ffffff" />
      <circle cx="17" cy="13.5" r="0.7" fill="#ffffff" />
      <ellipse cx="14" cy="17.5" rx="2" ry="1.3" fill="#ff7ac6" />
    </svg>
  );
}

/* ============================================================================
 * MAIN COMPONENT
 * ============================================================================ */

export default function NurseryRushGame({
  difficulty = 1,
  perkActive = false,
  onWin,
  onFail,
}) {
  const level = difficulty >= 3 ? 3 : difficulty === 2 ? 2 : 1;
  const cfg = STAGE_CFG[level];
  const babyDrainRate = perkActive ? cfg.babyDrain * 0.7 : cfg.babyDrain;
  const sweetMin = perkActive ? 36 : 45;
  const sweetMax = perkActive ? 84 : 78;

  const art = useTrialParallaxArt("099");

  const [phase, setPhase] = useState("playing"); // playing | win | fail
  const [holdingCradle, setHoldingCradle] = useState(false);
  const [pandaMotion, setPandaMotion] = useState({ kind: "idle", tick: 0 });
  const [rockSeq, setRockSeq] = useState(0);
  const [shakeSeq, setShakeSeq] = useState(0);
  const [meltdownFlashSeq, setMeltdownFlashSeq] = useState(0);
  const [dustPuffs, setDustPuffs] = useState([]);
  const [toasts, setToasts] = useState([]);
  const [sparkles, setSparkles] = useState([]);
  const [feedback, setFeedback] = useState(
    "点选三区或按 1/2/3（A/S/D）指挥熊猫大管家：哄摇篮、抢收雨衣、稳控米粥火候！",
  );

  // Live 60fps view snapshot
  const [view, setView] = useState(() => ({
    timeLeft: cfg.duration,
    happiness: 0,
    hearts: cfg.maxHearts,
    pandaRoom: "laundry",
    babyMood: 78,
    stormPhase: "drying", // drying | warning | raining | stashed | soaked
    stormWarnRatio: 0,
    wetness: 0,
    pullsDone: 0,
    isTwinStorm: false,
    potTemp: 32,
    combo: 0,
    toys: [],
  }));

  // Refs for lifecycle safety and zero stale closures inside RAF & timers
  const doneRef = useRef(false);
  const onWinRef = useRef(onWin);
  const onFailRef = useRef(onFail);
  const stageRef = useRef(null);
  const rafRef = useRef(0);
  const holdIntervalRef = useRef(0);
  const timersRef = useRef(new Set());
  const seqRef = useRef(1);
  const mountedLevelRef = useRef(level);

  useEffect(() => {
    onWinRef.current = onWin;
    onFailRef.current = onFail;
  }, [onWin, onFail]);

  const simRef = useRef({
    timeLeft: cfg.duration,
    happiness: 0,
    hearts: cfg.maxHearts,
    pandaRoom: "laundry",
    // Cradle
    babyMood: 78,
    babyGrace: 0,
    cradleScoreCd: 0,
    // Laundry
    stormPhase: "drying",
    stormTimer: cfg.firstStormSec,
    stormCount: 0,
    isTwinStorm: false,
    pendingTwinFollowup: false,
    wetness: 0,
    pullsDone: 0,
    // Stove
    potTemp: 32,
    potGrace: 0,
    bowlCd: 0,
    // Global shock grace after any meltdown
    globalGrace: 0,
    // Flying toys
    toySpawnTimer: cfg.firstToySec,
    toys: [],
    // Combo
    combo: 0,
    lastProductiveRoom: null,
  });

  const scheduleTimeout = useCallback((fn, ms) => {
    const id = window.setTimeout(() => {
      timersRef.current.delete(id);
      fn();
    }, ms);
    timersRef.current.add(id);
    return id;
  }, []);

  const clearHoldTimer = useCallback(() => {
    if (holdIntervalRef.current) {
      window.clearInterval(holdIntervalRef.current);
      holdIntervalRef.current = 0;
    }
    setHoldingCradle(false);
  }, []);

  const clearAllTimers = useCallback(() => {
    if (rafRef.current) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = 0;
    }
    clearHoldTimer();
    timersRef.current.forEach((id) => window.clearTimeout(id));
    timersRef.current.clear();
  }, [clearHoldTimer]);

  useEffect(() => () => clearAllTimers(), [clearAllTimers]);

  useEffect(() => {
    if (mountedLevelRef.current === level) return;
    mountedLevelRef.current = level;
    doneRef.current = false;
    clearHoldTimer();
    timersRef.current.forEach((id) => window.clearTimeout(id));
    timersRef.current.clear();
    simRef.current = {
      timeLeft: cfg.duration,
      happiness: 0,
      hearts: cfg.maxHearts,
      pandaRoom: "laundry",
      babyMood: 78,
      babyGrace: 0,
      cradleScoreCd: 0,
      stormPhase: "drying",
      stormTimer: cfg.firstStormSec,
      stormCount: 0,
      isTwinStorm: false,
      pendingTwinFollowup: false,
      wetness: 0,
      pullsDone: 0,
      potTemp: 32,
      potGrace: 0,
      bowlCd: 0,
      globalGrace: 0,
      toySpawnTimer: cfg.firstToySec,
      toys: [],
      combo: 0,
      lastProductiveRoom: null,
    };
    setPhase("playing");
    setPandaMotion({ kind: "idle", tick: 0 });
    setToasts([]);
    setSparkles([]);
    setDustPuffs([]);
    setFeedback("点选三区或按 1/2/3（A/S/D）指挥熊猫大管家：哄摇篮、抢收雨衣、稳控米粥火候！");
    setView({
      timeLeft: cfg.duration,
      happiness: 0,
      hearts: cfg.maxHearts,
      pandaRoom: "laundry",
      babyMood: 78,
      stormPhase: "drying",
      stormWarnRatio: 0,
      wetness: 0,
      pullsDone: 0,
      isTwinStorm: false,
      potTemp: 32,
      combo: 0,
      toys: [],
    });
  }, [cfg.duration, cfg.firstStormSec, cfg.firstToySec, cfg.maxHearts, clearHoldTimer, level]);

  const spawnToast = useCallback(
    (xPct, yPct, text, tone = "good") => {
      const id = seqRef.current++;
      setToasts((prev) => [...prev.slice(-6), { id, xPct, yPct, text, tone }]);
      scheduleTimeout(() => {
        setToasts((prev) => prev.filter((item) => item.id !== id));
      }, 860);
    },
    [scheduleTimeout],
  );

  const spawnSparkles = useCallback(
    (xPct, yPct, kind = "star", count = 3) => {
      const created = Array.from({ length: count }, (_, idx) => ({
        id: seqRef.current++,
        xPct: clamp(xPct + (idx - (count - 1) / 2) * 7 + (Math.random() - 0.5) * 4, 6, 94),
        yPct: clamp(yPct + (Math.random() - 0.5) * 10, 12, 82),
        kind,
      }));
      setSparkles((prev) => [...prev.slice(-10), ...created]);
      const ids = new Set(created.map((c) => c.id));
      scheduleTimeout(() => {
        setSparkles((prev) => prev.filter((item) => !ids.has(item.id)));
      }, 680);
    },
    [scheduleTimeout],
  );

  const spawnDust = useCallback(
    (fromRoom, dir) => {
      const baseX = ROOM_X_PCT[fromRoom] ?? 50;
      const puffA = { id: seqRef.current++, xPct: baseX, dir };
      const puffB = { id: seqRef.current++, xPct: baseX + (dir === "left" ? 4 : -4), dir };
      setDustPuffs((prev) => [...prev.slice(-6), puffA, puffB]);
      scheduleTimeout(() => {
        setDustPuffs((prev) => prev.filter((p) => p.id !== puffA.id && p.id !== puffB.id));
      }, 390);
    },
    [scheduleTimeout],
  );

  const syncViewNow = useCallback(() => {
    const s = simRef.current;
    const stageW = stageRef.current?.clientWidth || 480;
    const mappedToys = s.toys.map((t) => {
      const p = clamp(t.age / t.life, 0, 1);
      const xPct = clamp(t.startX + (t.endX - t.startX) * p, 12, 88);
      const bounce = Math.abs(Math.sin(t.age * t.bounceFreq + t.phaseOffset));
      const yPx = Math.round(8 - bounce * 8);
      const toyHalf = stageW <= 420 ? 19 : 22;
      const fadeIn = Math.min(1, t.age / 0.22);
      const fadeOut = t.life - t.age < 0.4 ? Math.max(0, (t.life - t.age) / 0.4) : 1;
      const rot = Math.round(Math.sin(t.age * 5.2) * 8);
      return {
        id: t.id,
        kind: t.kind,
        xPx: Math.round((xPct / 100) * stageW - toyHalf),
        xPct,
        yPx,
        rot,
        opacity: Number((fadeIn * fadeOut).toFixed(3)),
        urgent: t.life - t.age < 1.0,
      };
    });

    setView({
      timeLeft: s.timeLeft,
      happiness: s.happiness,
      hearts: s.hearts,
      pandaRoom: s.pandaRoom,
      babyMood: s.babyMood,
      stormPhase: s.stormPhase,
      stormWarnRatio:
        s.stormPhase === "warning"
          ? clamp(1 - s.stormTimer / cfg.rainWarnSec, 0, 1)
          : 0,
      wetness: s.wetness,
      pullsDone: s.pullsDone,
      isTwinStorm: s.isTwinStorm,
      potTemp: s.potTemp,
      combo: s.combo,
      toys: mappedToys,
    });
  }, [cfg.rainWarnSec]);

  const finishWin = useCallback(() => {
    if (doneRef.current) return;
    doneRef.current = true;
    clearHoldTimer();
    simRef.current.happiness = 100;
    setPhase("win");
    setPandaMotion((prev) => ({ kind: "win", tick: prev.tick + 1 }));
    playAngelBreath();
    playResonance(true);
    setFeedback("满意度 100%！满屋萌娃安睡、衣干粥香，熊猫大管家开心鼓掌！");
    syncViewNow();
    scheduleTimeout(() => {
      onWinRef.current?.();
    }, 560);
  }, [clearHoldTimer, scheduleTimeout, syncViewNow]);

  const finishFail = useCallback(
    (msg) => {
      if (doneRef.current) return;
      doneRef.current = true;
      clearHoldTimer();
      setPhase("fail");
      setPandaMotion((prev) => ({ kind: "fluster", tick: prev.tick + 1 }));
      playBubbleMistake(0);
      setFeedback(msg);
      syncViewNow();
      scheduleTimeout(() => {
        onFailRef.current?.();
      }, 480);
    },
    [clearHoldTimer, scheduleTimeout, syncViewNow],
  );

  const awardHappiness = useCallback(
    (baseAmount, roomId, { countCombo = true, toastText = "", toastTone = "good", yPct = 44, xPctOverride = null } = {}) => {
      const s = simRef.current;
      if (doneRef.current) return;

      let mult = 1;
      if (countCombo && roomId) {
        if (s.lastProductiveRoom && s.lastProductiveRoom !== roomId) {
          s.combo += 1;
        } else if (!s.lastProductiveRoom) {
          s.combo = 1;
        }
        s.lastProductiveRoom = roomId;
      }

      if (level >= 3) {
        if (s.combo >= 5) mult = 1.35;
        else if (s.combo >= 3) mult = 1.25;
      } else if (s.combo >= 3) {
        mult = level === 2 ? 1.15 : 1.1;
      }

      const gained = Math.round(baseAmount * mult);
      s.happiness = clamp(s.happiness + gained, 0, 100);
      const xPct = xPctOverride ?? ROOM_X_PCT[roomId] ?? 50;
      const comboSuffix = level >= 3 && s.combo >= 3 ? ` ×${mult.toFixed(2)}` : "";
      if (toastText) {
        spawnToast(xPct, yPct, `${toastText} +${gained}%${comboSuffix}`, toastTone);
      }
      if (s.happiness >= 100) {
        finishWin();
      }
    },
    [finishWin, level, spawnToast],
  );

  const triggerMeltdown = useCallback(
    (roomId, title, detailMsg) => {
      const s = simRef.current;
      if (doneRef.current) return;

      s.hearts = Math.max(0, s.hearts - 1);
      s.combo = 0;
      s.lastProductiveRoom = null;
      s.globalGrace = 0.95;

      const pan = ROOM_PAN[roomId] ?? 0;
      playSpellCast("break", pan);
      playBubbleMistake(pan);
      setShakeSeq((n) => n + 1);
      setMeltdownFlashSeq((n) => n + 1);
      setPandaMotion((prev) => ({ kind: "fluster", tick: prev.tick + 1 }));
      spawnToast(ROOM_X_PCT[roomId] ?? 50, 38, `${title} -1心`, "bad");

      if (s.hearts <= 0) {
        finishFail(detailMsg);
      } else {
        setFeedback(`${detailMsg}（剩余 ${s.hearts} 颗秩序心，稳住节奏！）`);
      }
    },
    [finishFail, spawnToast],
  );

  /* ---------- Command Maid Panda to Room + Execute Live Station Action ---------- */
  const handleRoomAction = useCallback(
    (roomId, isFreshPress = true) => {
      if (doneRef.current) return;
      const s = simRef.current;
      const prevRoom = s.pandaRoom;
      const moved = prevRoom !== roomId;

      if (moved) {
        const dir = ROOM_INDEX[roomId] > ROOM_INDEX[prevRoom] ? "right" : "left";
        s.pandaRoom = roomId;
        spawnDust(prevRoom, dir === "right" ? "left" : "right");
        setPandaMotion((prev) => ({
          kind: dir === "right" ? "dash-right" : "dash-left",
          tick: prev.tick + 1,
        }));
        playPageTurn(dir === "right" ? 1 : -1);
      } else {
        setPandaMotion((prev) => ({ kind: "work", tick: prev.tick + 1 }));
      }

      /* 1. LEFT ZONE: CRADLE (轻摇喂奶) */
      if (roomId === "cradle") {
        const prevMood = s.babyMood;
        s.babyMood = clamp(s.babyMood + 24, 0, 100);
        setRockSeq((n) => n + 1);
        spawnSparkles(17, 46, Math.random() < 0.5 ? "music" : "milk", 3);

        if (prevMood < 86 && s.cradleScoreCd <= 0) {
          s.cradleScoreCd = 0.85;
          if (isFreshPress && prevMood < 48) {
            playWaterPour();
          } else {
            playBubblePop("white", Math.min(8, s.combo + 1), ROOM_PAN.cradle);
          }
          awardHappiness(5, "cradle", {
            toastText: prevMood <= 30 ? "及时哄稳!" : "轻摇喂奶",
            toastTone: "good",
            yPct: 40,
          });
          setFeedback(
            prevMood <= 30
              ? "呼！及时赶回摇篮哄住宝宝，奶香四溢！"
              : "轻摇喂奶奏效，宝宝露出安心笑脸！",
          );
        } else {
          playBubblePop("white", 1, ROOM_PAN.cradle);
          if (prevMood >= 86) {
            spawnToast(17, 42, "宝宝正安睡", "info");
            setFeedback("宝宝已经吃饱熟睡啦，快去照看竹竿晾衣或灶台米粥！");
          } else {
            spawnToast(17, 42, "心情 +24%", "info");
          }
        }
        syncViewNow();
        return;
      }

      /* 2. CENTER ZONE: BAMBOO LAUNDRY (速收晾衣) */
      if (roomId === "laundry") {
        if (s.stormPhase === "warning" || s.stormPhase === "raining") {
          const wasEarly = s.stormPhase === "warning";
          s.pullsDone += 1;
          // Slightly relieve wetness on active pulling so clutch saves feel thrilling
          if (s.stormPhase === "raining") {
            s.wetness = Math.max(0, s.wetness - 10);
          }

          if (s.pullsDone >= cfg.pullsNeeded) {
            s.stormPhase = "stashed";
            s.wetness = 0;
            s.pullsDone = 0;
            s.stormTimer = s.pendingTwinFollowup ? 2.4 : 2.1;
            const followUp = s.pendingTwinFollowup;
            s.isTwinStorm = false;

            playGainMaterialize();
            spawnSparkles(50, 42, "star", 4);
            awardHappiness(14, "laundry", {
              toastText: wasEarly ? "抢晴收妥!" : "干爽收衣!",
              toastTone: "gold",
              yPct: 36,
            });
            setFeedback(
              followUp
                ? "第一阵雨衣抢收成功！小心，第二阵回马雨马上赶来！"
                : "竹竿晾衣干爽收妥！满意度大幅提升！",
            );
          } else {
            playDialClick();
            const leftPulls = cfg.pullsNeeded - s.pullsDone;
            spawnToast(50, 44, `拉收 ${s.pullsDone}/${cfg.pullsNeeded}`, "info");
            setFeedback(`利落拉下衣物！再点 ${leftPulls} 下就能全部收妥！`);
          }
        } else if (s.stormPhase === "stashed") {
          playClick();
          spawnToast(50, 46, "衣物已收妥", "info");
        } else {
          playClick();
          spawnToast(50, 46, "晴空晾晒中", "info");
          setFeedback("此刻微风暖阳正适合晾晒，等乌云飘来再速收！");
        }
        syncViewNow();
        return;
      }

      /* 3. RIGHT ZONE: PORRIDGE STOVE (搅锅控火) */
      if (roomId === "stove") {
        const tempBefore = s.potTemp;

        if (tempBefore < 30) {
          s.potTemp = Math.max(12, tempBefore - 8);
          s.combo = 0;
          s.lastProductiveRoom = null;
          playBubbleMistake(ROOM_PAN.stove);
          spawnToast(83, 44, "火候太小 · 无加成", "info");
          setFeedback("米粥温度低于 30° 啦！别急着搅，等指针进入黄金温控区！");
          syncViewNow();
          return;
        }

        // Standard stir drops -22 deg
        s.potTemp = Math.max(18, tempBefore - 22);

        if (tempBefore >= sweetMin && tempBefore <= sweetMax) {
          if (s.bowlCd <= 0) {
            s.bowlCd = 1.65;
            s.babyMood = clamp(s.babyMood + 6, 0, 100);
            playStampThud();
            playBubblePop("red", Math.min(8, s.combo + 1), ROOM_PAN.stove);
            spawnSparkles(83, 40, "star", 4);
            awardHappiness(9, "stove", {
              toastText: "黄金米粥出锅!",
              toastTone: "gold",
              yPct: 36,
            });
            setFeedback("火候精准！热腾腾的黄金米粥出锅，香气让全屋更安稳！");
          } else {
            playDialClick();
            spawnToast(83, 44, "搅匀稳火 -22°", "info");
            setFeedback("稳稳压住火候！腾出空档去看看摇篮或院落吧！");
          }
        } else if (tempBefore > sweetMax) {
          playWaterPour();
          spawnSparkles(83, 42, "milk", 2);
          awardHappiness(3, "stove", {
            countCombo: false,
            toastText: "紧急降火!",
            toastTone: "good",
            yPct: 40,
          });
          setFeedback("千钧一发！及时搅锅降火防扑锅，下次在黄金区搅锅收益更高！");
        } else {
          // 30 <= tempBefore < sweetMin
          playDialClick();
          spawnToast(83, 44, "稍后再搅更香", "info");
          setFeedback(`温度刚到 ${Math.round(tempBefore)}°，升到 ${sweetMin}°–${sweetMax}° 黄金区再搅可盛出整碗香粥！`);
        }
        syncViewNow();
      }
    },
    [
      awardHappiness,
      cfg.pullsNeeded,
      spawnDust,
      spawnSparkles,
      spawnToast,
      sweetMax,
      sweetMin,
      syncViewNow,
    ],
  );

  /* ---------- Catch Bouncing Plush Toy / Pacifier Mid-Air ---------- */
  const handleCatchToy = useCallback(
    (toyId, xPct) => {
      if (doneRef.current) return;
      const s = simRef.current;
      const idx = s.toys.findIndex((t) => t.id === toyId);
      if (idx === -1) return;
      const caught = s.toys[idx];
      s.toys.splice(idx, 1);

      s.babyMood = clamp(s.babyMood + 10, 0, 100);
      const pan = clamp((xPct - 50) / 50, -0.7, 0.7);
      playResonance(false);
      playBubblePop("white", 7, pan);
      setPandaMotion((prev) => ({ kind: "work", tick: prev.tick + 1 }));
      spawnSparkles(xPct, 24, "star", 5);
      awardHappiness(12, null, {
        countCombo: false,
        toastText: caught.kind === "pacifier" ? "接住金奶嘴!" : "接住飞毯玩具!",
        toastTone: "toy",
        yPct: 22,
        xPctOverride: xPct,
      });
      setFeedback("漂亮！空中接住飞毯玩具，满意度 +12% 且宝宝开心大笑！");
      syncViewNow();
    },
    [awardHappiness, spawnSparkles, syncViewNow],
  );

  /* ---------- Cradle Hold-to-Rock Pointer Handling ---------- */
  const startCradleHold = useCallback(() => {
    if (doneRef.current) return;
    handleRoomAction("cradle", true);
    clearHoldTimer();
    setHoldingCradle(true);
    holdIntervalRef.current = window.setInterval(() => {
      if (doneRef.current) {
        clearHoldTimer();
        return;
      }
      handleRoomAction("cradle", false);
    }, 390);
  }, [clearHoldTimer, handleRoomAction]);

  useEffect(() => {
    const stop = () => clearHoldTimer();
    window.addEventListener("pointerup", stop);
    window.addEventListener("pointercancel", stop);
    window.addEventListener("blur", stop);
    return () => {
      window.removeEventListener("pointerup", stop);
      window.removeEventListener("pointercancel", stop);
      window.removeEventListener("blur", stop);
    };
  }, [clearHoldTimer]);

  /* ---------- Instant Keyboard Controls: 1/2/3, A/S/D, Space ---------- */
  useEffect(() => {
    const onKeyDown = (e) => {
      if (doneRef.current || e.repeat || e.ctrlKey || e.metaKey || e.altKey) return;
      const key = e.key.toLowerCase();
      if (key === "1" || key === "a") {
        e.preventDefault();
        handleRoomAction("cradle", true);
      } else if (key === "2" || key === "s") {
        e.preventDefault();
        handleRoomAction("laundry", true);
      } else if (key === "3" || key === "d") {
        e.preventDefault();
        handleRoomAction("stove", true);
      } else if (key === " ") {
        e.preventDefault();
        handleRoomAction(simRef.current.pandaRoom, true);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [handleRoomAction]);

  /* ---------- 60fps Real-Time Simulation Loop ---------- */
  useEffect(() => {
    let lastNow = performance.now();

    const spawnFlyingToy = (s, variantOffset = 0) => {
      const goingRight = variantOffset === 0 ? Math.random() < 0.5 : variantOffset % 2 === 1;
      const id = seqRef.current++;
      s.toys.push({
        id,
        kind: (id + variantOffset) % 2 === 0 ? "bear" : "pacifier",
        startX: goingRight ? randRange(14, 28) : randRange(72, 86),
        endX: goingRight ? randRange(70, 86) : randRange(14, 30),
        age: 0,
        life: cfg.toyLifeSec,
        bounceFreq: randRange(4.0, 5.2),
        phaseOffset: variantOffset * 1.4,
      });
    };

    const tick = (now) => {
      if (doneRef.current) return;
      const dt = Math.min(0.05, Math.max(0.001, (now - lastNow) / 1000));
      lastNow = now;

      const s = simRef.current;

      // 1. Shift countdown clock
      s.timeLeft = Math.max(0, s.timeLeft - dt);
      if (s.timeLeft <= 0) {
        finishFail("值班时间到啦！托儿所满意度差一点就圆满，歇口气再来帮忙！");
        return;
      }

      // Tick cooldowns & local grace windows
      if (s.cradleScoreCd > 0) s.cradleScoreCd = Math.max(0, s.cradleScoreCd - dt);
      if (s.bowlCd > 0) s.bowlCd = Math.max(0, s.bowlCd - dt);
      if (s.babyGrace > 0) s.babyGrace = Math.max(0, s.babyGrace - dt);
      if (s.potGrace > 0) s.potGrace = Math.max(0, s.potGrace - dt);
      if (s.globalGrace > 0) s.globalGrace = Math.max(0, s.globalGrace - dt);

      // 2. Left Zone: Baby Mood live drain
      if (s.babyGrace <= 0) {
        const floor = s.globalGrace > 0 ? 5 : 0;
        s.babyMood = Math.max(floor, s.babyMood - babyDrainRate * dt);
        if (s.babyMood <= 0) {
          s.babyMood = 56;
          s.babyGrace = 1.4;
          triggerMeltdown("cradle", "宝宝大哭!", "摇篮区宝宝哭闹起来了，手忙脚乱扣掉 1 颗秩序心！");
          if (doneRef.current) return;
        }
      }

      // 3. Center Zone: Sunlit Bamboo Pole + Rain Cloud State Machine
      if (s.stormPhase === "drying") {
        s.stormTimer -= dt;
        if (s.stormTimer <= 0) {
          s.stormCount += 1;
          s.stormPhase = "warning";
          s.stormTimer = cfg.rainWarnSec;
          s.wetness = 0;
          s.pullsDone = 0;
          if (s.pendingTwinFollowup) {
            s.pendingTwinFollowup = false;
            s.isTwinStorm = true;
            setFeedback("第二阵回马乌云逼近竹竿区！快点「速收晾衣」！");
          } else {
            const makeTwin = cfg.twinSqualls && (s.stormCount === 2 || (s.stormCount > 2 && Math.random() < 0.5));
            s.isTwinStorm = makeTwin;
            s.pendingTwinFollowup = makeTwin;
            setFeedback(
              makeTwin
                ? "双阵急雨预警！乌云飘到竹竿区上空，快去速收晾衣！"
                : "阵雨乌云飘来竹竿区！趁雨下透前快去「速收晾衣」！",
            );
          }
          playRadarAlert(level);
        }
      } else if (s.stormPhase === "warning") {
        s.stormTimer -= dt;
        if (s.stormTimer <= 0) {
          s.stormPhase = "raining";
          s.wetness = 6;
          playWaterPour();
        }
      } else if (s.stormPhase === "raining") {
        const wetCap = s.globalGrace > 0 ? 94 : 100;
        s.wetness = Math.min(wetCap, s.wetness + cfg.rainSoakRate * dt);
        if (s.wetness >= 100) {
          s.stormPhase = "soaked";
          s.wetness = 0;
          s.pullsDone = 0;
          s.isTwinStorm = false;
          s.pendingTwinFollowup = false;
          s.stormTimer = 2.0;
          triggerMeltdown("laundry", "衣物淋透!", "院落阵雨淋透了晾晒衣物，扣掉 1 颗秩序心！");
          if (doneRef.current) return;
        }
      } else if (s.stormPhase === "stashed" || s.stormPhase === "soaked") {
        s.stormTimer -= dt;
        if (s.stormTimer <= 0) {
          s.stormPhase = "drying";
          s.wetness = 0;
          s.pullsDone = 0;
          s.stormTimer = s.pendingTwinFollowup
            ? 1.5
            : randRange(cfg.stormGapMin, cfg.stormGapMax);
        }
      }

      // 4. Right Zone: Porridge Pot Temperature live climb
      if (s.potGrace <= 0) {
        const tempCap = s.globalGrace > 0 ? 97 : 100;
        s.potTemp = Math.min(tempCap, s.potTemp + cfg.stoveRate * dt);
        if (s.potTemp >= 100) {
          s.potTemp = 50;
          s.potGrace = 1.3;
          triggerMeltdown("stove", "米粥扑锅!", "灶台米粥烧到 100° 扑锅溢出了，扣掉 1 颗秩序心！");
          if (doneRef.current) return;
        }
      }

      // 5. Overhead Bouncing Plush Toy / Pacifier Bubbles
      s.toySpawnTimer -= dt;
      if (s.toySpawnTimer <= 0 && s.toys.length === 0) {
        spawnFlyingToy(s, 0);
        if (cfg.doubleToys) {
          scheduleTimeout(() => {
            if (!doneRef.current) {
              spawnFlyingToy(simRef.current, 1);
            }
          }, 420);
        }
        playBubblePop("white", 4, 0);
        s.toySpawnTimer = randRange(cfg.toyGapMin, cfg.toyGapMax);
      }

      for (let i = s.toys.length - 1; i >= 0; i--) {
        s.toys[i].age += dt;
        if (s.toys[i].age >= s.toys[i].life) {
          s.toys.splice(i, 1);
        }
      }

      syncViewNow();
      rafRef.current = requestAnimationFrame(tick);
    };

    rafRef.current = requestAnimationFrame(tick);
    return () => {
      if (rafRef.current) {
        cancelAnimationFrame(rafRef.current);
        rafRef.current = 0;
      }
    };
  }, [
    babyDrainRate,
    cfg.doubleToys,
    cfg.rainSoakRate,
    cfg.rainWarnSec,
    cfg.stormGapMax,
    cfg.stormGapMin,
    cfg.stoveRate,
    cfg.toyGapMax,
    cfg.toyGapMin,
    cfg.toyLifeSec,
    cfg.twinSqualls,
    finishFail,
    level,
    scheduleTimeout,
    syncViewNow,
    triggerMeltdown,
  ]);

  /* ---------- Derived Visual States ---------- */
  const babyLow = view.babyMood <= 28;
  const babyMid = !babyLow && view.babyMood <= 55;

  const laundryWarning = view.stormPhase === "warning";
  const laundryRaining = view.stormPhase === "raining";
  const laundryDanger = laundryRaining && view.wetness >= 64;
  const pullsRemaining = Math.max(0, cfg.pullsNeeded - view.pullsDone);

  const stoveSweet = view.potTemp >= sweetMin && view.potTemp <= sweetMax;
  const stoveHot = view.potTemp > sweetMax;
  const stoveCritical = view.potTemp >= 88;

  const goldenCombo = view.combo >= 3;
  const comboMultLabel =
    level >= 3
      ? view.combo >= 5
        ? "×1.35"
        : view.combo >= 3
          ? "×1.25"
          : `×${view.combo}`
      : `×${view.combo}`;

  const pandaRoomIdx = ROOM_INDEX[view.pandaRoom] ?? 1;
  const pandaAnimClass =
    phase === "win"
      ? "is-win"
      : pandaMotion.kind === "idle"
        ? "is-idle"
        : `is-${pandaMotion.kind}-${pandaMotion.tick % 2 === 0 ? "a" : "b"}`;

  const stageShakeClass =
    shakeSeq > 0 ? (shakeSeq % 2 === 0 ? " is-shake-a" : " is-shake-b") : "";

  const shiftBadgeText =
    laundryWarning || laundryRaining
      ? view.isTwinStorm
        ? "双阵急雨 · 速收竹竿!"
        : "阵雨来袭 · 速收竹竿!"
      : stoveCritical
        ? "米粥将沸 · 快搅锅!"
        : babyLow
          ? "宝宝哭闹 · 快哄摇篮!"
          : cfg.stageTag;

  return (
    <div
      className="dt-arena dt-arena--coral tgp-arena"
      style={{ "--tgp-accent": art.accent }}
    >
      {/* Top Arcade HUD: Hearts + Timer + Combo + Perk + Primary Happiness Bar */}
      <div className="tgp-hud">
        <div className="tgp-hud-row">
          <span
            className={"tgp-hearts-pill" + (view.hearts <= 1 ? " is-low" : "")}
            aria-label={`秩序心 ${view.hearts} / ${cfg.maxHearts}`}
          >
            <span>秩序心</span>
            <span className="tgp-hearts-icons" aria-hidden="true">
              {Array.from({ length: cfg.maxHearts }, (_, idx) => {
                const intact = idx < view.hearts;
                return (
                  <Heart
                    key={idx}
                    size={13}
                    fill={intact ? "currentColor" : "none"}
                    className={"tgp-heart-icon" + (intact ? "" : " is-lost")}
                  />
                );
              })}
            </span>
          </span>

          <span
            className={
              "dt-pill tgp-timer-pill" + (view.timeLeft <= 8 ? " is-urgent" : " is-warn")
            }
          >
            <Clock size={12} aria-hidden="true" /> {view.timeLeft.toFixed(1)}s
          </span>

          {view.combo >= 2 && (
            <span
              key={view.combo}
              className={"dt-pill tgp-combo-pill" + (goldenCombo ? " is-golden" : "")}
            >
              <Flame size={12} aria-hidden="true" />
              {goldenCombo && level >= 3
                ? `黄金节奏 ${comboMultLabel}`
                : `连携 ${comboMultLabel}`}
            </span>
          )}

          {perkActive && (
            <span className="dt-pill tgp-perk-pill">
              <Sparkles size={12} aria-hidden="true" /> 睡眠少女 · 缓耗/宽火区
            </span>
          )}
        </div>

        <div className="tgp-happy-wrap" aria-label={`托儿所满意度 ${Math.round(view.happiness)}%`}>
          <div className="tgp-happy-head">
            <span className="tgp-happy-label">
              <Star size={13} fill="currentColor" className="tgp-happy-star" aria-hidden="true" />
              托儿所满意度
            </span>
            <span className="tgp-happy-val">{Math.round(view.happiness)}% / 100%</span>
          </div>
          <div className={"tgp-happy-track" + (goldenCombo ? " is-golden" : "")}>
            <div
              className="tgp-happy-fill"
              style={{ transform: `scaleX(${clamp(view.happiness / 100, 0, 1).toFixed(4)})` }}
            />
            <div className="tgp-happy-shine" aria-hidden="true" />
          </div>
        </div>
      </div>

      {/* Lush 290px Sunny Wooden Nursery Stage */}
      <div
        ref={stageRef}
        className={
          "tgp-stage" +
          (goldenCombo ? " is-combo-hot" : "") +
          stageShakeClass
        }
      >
        <TrialSceneBackdrop
          cardId="099"
          showMid={false}
          showNear={true}
          nearOpacity={0.55}
          dim={0.28}
        />

        <div className="tgp-sunbeam" aria-hidden="true" />
        <div className="tgp-awning" aria-hidden="true" />

        {meltdownFlashSeq > 0 && (
          <div key={meltdownFlashSeq} className="tgp-meltdown-flash" aria-hidden="true" />
        )}

        {/* Overhead Bouncing Plush Toy / Pacifier Bubbles */}
        <div className="tgp-toy-layer" aria-label="空中飞毯玩具奖励区">
          {view.toys.map((toy) => (
            <button
              key={toy.id}
              type="button"
              className="tgp-toy-bubble"
              style={{
                transform: `translate3d(${toy.xPx}px, ${toy.yPx}px, 0) rotate(${toy.rot}deg)`,
                opacity: toy.opacity,
              }}
              onPointerDown={(e) => {
                e.preventDefault();
                e.stopPropagation();
                handleCatchToy(toy.id, toy.xPct);
              }}
              onClick={(e) => {
                e.stopPropagation();
                if (e.detail === 0) handleCatchToy(toy.id, toy.xPct);
              }}
              aria-label="接住飞毯玩具 满意度加12%"
            >
              <span className="tgp-toy-ring" aria-hidden="true" />
              <FlyingToyGlyph kind={toy.kind} />
              <span className="tgp-toy-bonus">+12%</span>
            </button>
          ))}
        </div>

        {/* Floating Score Popups & Sparkle Particles */}
        <div className="tgp-fx-layer" aria-hidden="true">
          {toasts.map((t) => (
            <span
              key={t.id}
              className={`tgp-float-toast is-${t.tone}`}
              style={{ left: `${t.xPct}%`, top: `${t.yPct}%` }}
            >
              {t.text}
            </span>
          ))}
          {sparkles.map((sp) => (
            <span
              key={sp.id}
              className={`tgp-sparkle-dot is-${sp.kind}`}
              style={{ left: `${sp.xPct}%`, top: `${sp.yPct}%` }}
            >
              {sp.kind === "music" ? (
                <Music size={14} />
              ) : (
                <Sparkles size={14} />
              )}
            </span>
          ))}
        </div>

        <div className="tgp-stage-inner">
          {/* Upper Live Banner */}
          <div className="tgp-sky-bar">
            <span
              className={
                "tgp-shift-tag" +
                (laundryWarning || laundryRaining
                  ? " is-storm"
                  : goldenCombo
                    ? " is-golden"
                    : "")
              }
            >
              {laundryWarning || laundryRaining ? (
                <CloudRain size={12} aria-hidden="true" />
              ) : (
                <Sun size={12} aria-hidden="true" />
              )}
              {shiftBadgeText}
            </span>
            <span className="tgp-key-chip">直点房间 · 键 1/2/3 或 A/S/D</span>
          </div>

          {/* 3 Live Simultaneous Nursery Rooms */}
          <div className="tgp-zones" role="group" aria-label="托儿所三区工位">
            {/* ZONE 1: LEFT — CRADLE (摇篮区) */}
            <button
              type="button"
              className={[
                "tgp-zone",
                view.pandaRoom === "cradle" ? "is-here" : "",
                babyLow ? "is-danger" : babyMid ? "is-warn" : "",
              ]
                .filter(Boolean)
                .join(" ")}
              onPointerDown={(e) => {
                e.preventDefault();
                startCradleHold();
              }}
              onClick={(e) => {
                if (e.detail === 0) handleRoomAction("cradle", true);
              }}
              aria-label={`摇篮区 宝宝心情 ${Math.round(view.babyMood)}% 轻摇喂奶`}
            >
              <div className="tgp-zone-head">
                <span className="tgp-zone-title-wrap">
                  <span className="tgp-zone-key" aria-hidden="true">1</span>
                  <strong className="tgp-zone-name">摇篮区</strong>
                </span>
                <span
                  className={
                    "tgp-zone-stat " +
                    (babyLow ? "is-danger" : babyMid ? "is-warn" : "is-good")
                  }
                >
                  {Math.round(view.babyMood)}%
                </span>
              </div>

              <div className="tgp-vignette">
                <CradleVignette mood={view.babyMood} rockingSeq={rockSeq} />
                <span
                  className={
                    "tgp-vignette-badge " +
                    (babyLow ? "is-danger" : view.babyMood >= 84 ? "is-calm" : "")
                  }
                >
                  {babyLow ? "快哭了!" : view.babyMood >= 84 ? "安稳熟睡" : "轻摇哄睡"}
                </span>
              </div>

              <div className="tgp-meter" aria-hidden="true">
                <div className="tgp-meter-track">
                  <div
                    className={
                      "tgp-meter-fill " +
                      (babyLow ? "is-mood-low" : babyMid ? "is-mood-mid" : "is-mood-good")
                    }
                    style={{
                      transform: `scaleX(${clamp(view.babyMood / 100, 0, 1).toFixed(4)})`,
                    }}
                  />
                </div>
              </div>
            </button>

            {/* ZONE 2: CENTER — BAMBOO POLE LAUNDRY (竹竿区) */}
            <button
              type="button"
              className={[
                "tgp-zone",
                view.pandaRoom === "laundry" ? "is-here" : "",
                laundryDanger
                  ? "is-danger"
                  : laundryRaining
                    ? "is-rain"
                    : laundryWarning
                      ? "is-warn"
                      : "",
              ]
                .filter(Boolean)
                .join(" ")}
              onPointerDown={(e) => {
                e.preventDefault();
                handleRoomAction("laundry", true);
              }}
              onClick={(e) => {
                if (e.detail === 0) handleRoomAction("laundry", true);
              }}
              aria-label="竹竿区 速收晾衣"
            >
              <div className="tgp-zone-head">
                <span className="tgp-zone-title-wrap">
                  <span className="tgp-zone-key" aria-hidden="true">2</span>
                  <strong className="tgp-zone-name">竹竿区</strong>
                </span>
                <span
                  className={
                    "tgp-zone-stat " +
                    (laundryDanger
                      ? "is-danger"
                      : laundryRaining
                        ? "is-rain"
                        : laundryWarning
                          ? "is-warn"
                          : "is-good")
                  }
                >
                  {laundryRaining
                    ? `湿${Math.round(view.wetness)}%`
                    : laundryWarning
                      ? "乌云!"
                      : view.stormPhase === "stashed"
                        ? "已收"
                        : "晴晒"}
                </span>
              </div>

              <div className="tgp-vignette">
                {laundryRaining && <div className="tgp-rain-layer" aria-hidden="true" />}
                {(laundryWarning || laundryRaining) && (
                  <span
                    className={"tgp-storm-cloud" + (laundryRaining ? " is-raining" : "")}
                  >
                    {laundryRaining ? (
                      <CloudRain size={11} aria-hidden="true" />
                    ) : (
                      <CloudLightning size={11} aria-hidden="true" />
                    )}
                    {laundryRaining ? "阵雨中!" : "阵雨将至"}
                  </span>
                )}
                <LaundryVignette
                  stormPhase={view.stormPhase}
                  pullsDone={view.pullsDone}
                  pullsNeeded={cfg.pullsNeeded}
                />
                <span
                  className={
                    "tgp-vignette-badge " +
                    (laundryDanger
                      ? "is-danger"
                      : laundryRaining || laundryWarning
                        ? "is-rain"
                        : "is-calm")
                  }
                >
                  {laundryWarning || laundryRaining
                    ? `速收 还差${pullsRemaining}下`
                    : view.stormPhase === "stashed"
                      ? "干爽收妥!"
                      : "晴空晾晒"}
                </span>
              </div>

              <div className="tgp-meter" aria-hidden="true">
                <div className="tgp-meter-track">
                  {laundryWarning ? (
                    <div
                      className="tgp-meter-fill is-warn-sweep"
                      style={{
                        transform: `scaleX(${clamp(view.stormWarnRatio, 0.08, 1).toFixed(4)})`,
                      }}
                    />
                  ) : laundryRaining ? (
                    <div
                      className="tgp-meter-fill is-wet"
                      style={{
                        transform: `scaleX(${clamp(view.wetness / 100, 0, 1).toFixed(4)})`,
                      }}
                    />
                  ) : (
                    <div className="tgp-meter-fill is-dry-calm" style={{ transform: "scaleX(1)" }} />
                  )}
                  {(laundryWarning || laundryRaining) && (
                    <div className="tgp-pull-pips">
                      {Array.from({ length: cfg.pullsNeeded }, (_, idx) => (
                        <span
                          key={idx}
                          className={"tgp-pull-pip" + (idx < view.pullsDone ? " is-done" : "")}
                        />
                      ))}
                    </div>
                  )}
                </div>
              </div>
            </button>

            {/* ZONE 3: RIGHT — PORRIDGE STOVE (灶台区) */}
            <button
              type="button"
              className={[
                "tgp-zone",
                view.pandaRoom === "stove" ? "is-here" : "",
                stoveCritical
                  ? "is-danger"
                  : stoveHot
                    ? "is-warn"
                    : stoveSweet
                      ? "is-sweet"
                      : "",
              ]
                .filter(Boolean)
                .join(" ")}
              onPointerDown={(e) => {
                e.preventDefault();
                handleRoomAction("stove", true);
              }}
              onClick={(e) => {
                if (e.detail === 0) handleRoomAction("stove", true);
              }}
              aria-label={`灶台区 米粥温度 ${Math.round(view.potTemp)}度 搅锅控火`}
            >
              <div className="tgp-zone-head">
                <span className="tgp-zone-title-wrap">
                  <span className="tgp-zone-key" aria-hidden="true">3</span>
                  <strong className="tgp-zone-name">灶台区</strong>
                </span>
                <span
                  className={
                    "tgp-zone-stat " +
                    (stoveHot ? "is-danger" : stoveSweet ? "is-sweet" : "")
                  }
                >
                  {Math.round(view.potTemp)}°
                </span>
              </div>

              <div className="tgp-vignette">
                <StoveVignette
                  temp={view.potTemp}
                  sweetMin={sweetMin}
                  sweetMax={sweetMax}
                />
                <span
                  className={
                    "tgp-vignette-badge " +
                    (stoveHot
                      ? "is-danger"
                      : stoveSweet
                        ? "is-sweet"
                        : "")
                  }
                >
                  {stoveHot
                    ? "过热快搅!"
                    : stoveSweet
                      ? "黄金火候!"
                      : view.potTemp < 30
                        ? "火候偏低"
                        : "升温中…"}
                </span>
              </div>

              <div className="tgp-meter" aria-hidden="true">
                <div className="tgp-meter-track tgp-stove-track">
                  <div
                    className="tgp-sweet-band"
                    style={{
                      left: `${sweetMin}%`,
                      width: `${sweetMax - sweetMin}%`,
                    }}
                  />
                  <div
                    className={"tgp-stove-fill" + (stoveHot ? " is-hot" : "")}
                    style={{
                      transform: `scaleX(${clamp(view.potTemp / 100, 0, 1).toFixed(4)})`,
                    }}
                  />
                  <div
                    className="tgp-needle-rail"
                    style={{
                      transform: `translate3d(${clamp(view.potTemp, 2, 98).toFixed(2)}%, 0, 0)`,
                    }}
                  >
                    <span className="tgp-stove-needle" />
                  </div>
                </div>
              </div>
            </button>
          </div>
        </div>

        {/* Center Wooden Floor Track + Real 76x76 Maid Panda Hero */}
        <div className="tgp-floor-track" aria-hidden="true">
          <div className="tgp-floor-pads">
            {ROOM_ORDER.map((id) => (
              <span
                key={id}
                className={"tgp-floor-pad" + (view.pandaRoom === id ? " is-active" : "")}
              />
            ))}
          </div>

          {dustPuffs.map((puff) => (
            <span
              key={puff.id}
              className={`tgp-dust-puff is-${puff.dir}`}
              style={{ left: `${puff.xPct}%` }}
            />
          ))}

          <div
            className="tgp-panda-carriage"
            style={{
              transform: `translate3d(calc(${pandaRoomIdx} * (100% + var(--tgp-gap))), 0, 0)`,
            }}
          >
            <span className="tgp-panda-shadow" />
            <div className={`tgp-panda-body ${pandaAnimClass}`}>
              <TrialArtSprite
                cardId="099"
                layer="mid"
                className="tgp-panda-sprite"
                alt="佣人熊猫"
              />
            </div>
          </div>
        </div>
      </div>

      {/* Tactile 3-Room Bottom Command Deck */}
      <div className="tgp-controls" role="group" aria-label="熊猫大管家快捷指令">
        <button
          type="button"
          className={[
            "tgp-cmd-btn",
            view.pandaRoom === "cradle" ? "is-here" : "",
            babyLow ? "is-danger" : "",
            holdingCradle ? "is-holding" : "",
          ]
            .filter(Boolean)
            .join(" ")}
          onPointerDown={(e) => {
            e.preventDefault();
            startCradleHold();
          }}
          onClick={(e) => {
            if (e.detail === 0) handleRoomAction("cradle", true);
          }}
        >
          <span className="tgp-cmd-top">
            <span className="tgp-cmd-key" aria-hidden="true">1/A</span>
            <TrialPropGlyph kind="milk" size={16} />
            <span className="tgp-cmd-label">轻摇喂奶</span>
          </span>
          <span className="tgp-cmd-sub">
            {babyLow ? "急需哄睡! +24%" : "点按/长按哄睡"}
          </span>
        </button>

        <button
          type="button"
          className={[
            "tgp-cmd-btn",
            view.pandaRoom === "laundry" ? "is-here" : "",
            laundryDanger ? "is-danger" : laundryWarning || laundryRaining ? "is-rain" : "",
          ]
            .filter(Boolean)
            .join(" ")}
          onPointerDown={(e) => {
            e.preventDefault();
            handleRoomAction("laundry", true);
          }}
          onClick={(e) => {
            if (e.detail === 0) handleRoomAction("laundry", true);
          }}
        >
          <span className="tgp-cmd-top">
            <span className="tgp-cmd-key" aria-hidden="true">2/S</span>
            <TrialPropGlyph kind="laundry" size={16} />
            <span className="tgp-cmd-label">速收晾衣</span>
          </span>
          <span className="tgp-cmd-sub">
            {laundryWarning || laundryRaining
              ? `抢收还差 ${pullsRemaining} 下`
              : "乌云来时连点速收"}
          </span>
        </button>

        <button
          type="button"
          className={[
            "tgp-cmd-btn",
            view.pandaRoom === "stove" ? "is-here" : "",
            stoveHot ? "is-danger" : stoveSweet ? "is-sweet" : "",
          ]
            .filter(Boolean)
            .join(" ")}
          onPointerDown={(e) => {
            e.preventDefault();
            handleRoomAction("stove", true);
          }}
          onClick={(e) => {
            if (e.detail === 0) handleRoomAction("stove", true);
          }}
        >
          <span className="tgp-cmd-top">
            <span className="tgp-cmd-key" aria-hidden="true">3/D</span>
            <TrialPropGlyph kind="porridge" size={16} />
            <span className="tgp-cmd-label">搅锅控火</span>
          </span>
          <span className="tgp-cmd-sub">
            {stoveHot
              ? "将扑锅! 速降 -22°"
              : stoveSweet
                ? "黄金火候! +9%出锅"
                : `黄金区 ${sweetMin}°–${sweetMax}°`}
          </span>
        </button>
      </div>

      <p className="dt-feedback" aria-live="polite">
        {feedback}
      </p>
    </div>
  );
}
