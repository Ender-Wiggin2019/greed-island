import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Clock, Crosshair, Heart, Moon, Sparkles } from "lucide-react";
import { TrialArtSprite, TrialSceneBackdrop } from "../TrialSceneBackdrop";
import {
  playBubbleMistake,
  playBubblePop,
  playGainMaterialize,
  playResonance,
} from "../../../utils/sound";
import "../../../styles/trials-group-a.css";

/* ============================================================================
 * 054 千年凤蝶 · 月夜织网截光 — Multi-Phase Pursuit & Phantom Decoy Intercept
 *
 * Uses the real 054 parallax canopy (`far` + `near`, night-graded) and flies
 * the native-RGBA `054-mid.webp` Millennium Butterfly sprite alongside a
 * counter-orbiting violet Phantom Decoy Moth & teleporting Moonlight Ring.
 * ============================================================================ */

const STAGE_CFG = {
  1: {
    targetHits: 5,
    maxMiss: 3,
    duration: 34,
    baseSpeed: 1.12,
    speedStep: 0.11,
    radius: 14.5,
    teleportAfterHit: 2,
    phantomStartHit: 3,
    driftingRing: false,
  },
  2: {
    targetHits: 7,
    maxMiss: 3,
    duration: 32,
    baseSpeed: 1.38,
    speedStep: 0.1,
    radius: 12.4,
    teleportAfterHit: 1,
    phantomStartHit: 0,
    driftingRing: false,
  },
  3: {
    targetHits: 9,
    maxMiss: 2,
    duration: 30,
    baseSpeed: 1.66,
    speedStep: 0.09,
    radius: 10.6,
    teleportAfterHit: 1,
    phantomStartHit: 0,
    driftingRing: true,
  },
};

const PERK_RADIUS_BONUS = 3.0;
const PX_PER_RADIUS_UNIT = 3.4;
const COYOTE_GRACE_PX = 4;
const HIT_SETTLE_MS = 320;
const MISS_COOLDOWN_MS = 800;
const PHANTOM_COOLDOWN_MS = 850;
const FINISH_BEAT_MS = 260;

const GLADE_SPECKS = [
  { id: "s1", left: "14%", top: "24%", delay: "0s" },
  { id: "s2", left: "82%", top: "20%", delay: "0.9s" },
  { id: "s3", left: "26%", top: "68%", delay: "1.6s" },
  { id: "s4", left: "74%", top: "62%", delay: "2.3s" },
  { id: "s5", left: "48%", top: "16%", delay: "1.1s" },
];

function pickStageCfg(difficulty) {
  if (difficulty >= 3) return STAGE_CFG[3];
  if (difficulty === 2) return STAGE_CFG[2];
  return STAGE_CFG[1];
}

function clamp(v, min, max) {
  return Math.max(min, Math.min(max, v));
}

function sampleMothPosition(t, difficulty) {
  if (difficulty >= 3) {
    const xPct = 50 + 33 * Math.sin(t) + 5 * Math.sin(t * 3);
    const yPct = 50 + 24 * Math.sin(t * 2) + 5 * Math.sin(t * 4);
    return { xPct: clamp(xPct, 12, 88), yPct: clamp(yPct, 16, 82) };
  }
  if (difficulty === 2) {
    const xPct = 50 + 34 * Math.sin(t) + 4.5 * Math.sin(t * 3);
    const yPct = 50 + 26 * Math.sin(t * 2) * (1 - 0.14 * Math.cos(t));
    return { xPct: clamp(xPct, 12, 88), yPct: clamp(yPct, 16, 82) };
  }
  const xPct = 50 + 35 * Math.sin(t);
  const yPct = 50 + 26 * Math.sin(t * 2);
  return { xPct: clamp(xPct, 12, 88), yPct: clamp(yPct, 16, 82) };
}

/**
 * Picks a fresh teleport anchor point directly ON the moth's upcoming Lissajous
 * curve (1.8–4.0 radians ahead) so the moth is guaranteed to cross cleanly
 * through the new ring within ~1.4–2.8 seconds, well clear of stage edges.
 */
function pickNextRingAnchor(difficulty, currentPhase, prevAnchorPct) {
  const curMoth = sampleMothPosition(currentPhase, difficulty);
  const strong = [];
  const fallback = [];

  for (let i = 0; i < 32; i++) {
    const delta = 1.75 + (i / 31) * 2.35;
    const pt = sampleMothPosition(currentPhase + delta, difficulty);
    if (pt.xPct < 21 || pt.xPct > 79 || pt.yPct < 24 || pt.yPct > 69) continue;

    const distPrev = Math.hypot(pt.xPct - prevAnchorPct.xPct, pt.yPct - prevAnchorPct.yPct);
    const distMoth = Math.hypot(pt.xPct - curMoth.xPct, pt.yPct - curMoth.yPct);
    if (distPrev >= 18 && distMoth >= 20) {
      strong.push(pt);
    } else if (distPrev >= 12) {
      fallback.push(pt);
    }
  }

  const pool = strong.length > 0 ? strong : fallback;
  if (pool.length > 0) {
    return pool[Math.floor(Math.random() * pool.length)];
  }
  return prevAnchorPct.xPct > 50 ? { xPct: 33, yPct: 42 } : { xPct: 67, yPct: 42 };
}

export default function MothCatchGame({ difficulty = 1, perkActive = false, onWin, onFail }) {
  const cfg = useMemo(() => pickStageCfg(difficulty), [difficulty]);
  const hitRadiusUnits = perkActive ? cfg.radius + PERK_RADIUS_BONUS : cfg.radius;
  const ringRadiusPx = Math.round(hitRadiusUnits * PX_PER_RADIUS_UNIT);

  const [phase, setPhase] = useState("playing"); // playing | win | fail
  const [hits, setHits] = useState(0);
  const [misses, setMisses] = useState(0);
  const [timeLeft, setTimeLeft] = useState(cfg.duration);
  const [feedback, setFeedback] = useState(
    difficulty === 1
      ? "等金色千年凤蝶掠过月华光环时撒网！第 2 击后月环将移位，后半程留意幻影！"
      : "金色真蝶与苍紫幻影反向交错！每次截获后月环立即移位，切莫误网幻影！",
  );
  const [frame, setFrame] = useState({
    mothX: 230,
    mothY: 135,
    bankAngle: 0,
    phantomActive: cfg.phantomStartHit === 0,
    phantomX: 230,
    phantomY: 135,
    phantomBankAngle: 0,
    phantomTrail: [],
    ringX: 230,
    ringY: 135,
    ringShifting: false,
    inRing: false,
    phantomOnlyInRing: false,
    caughtFlash: false,
    missShake: false,
    cooldownRatio: 0,
    cooldownSec: 0,
    cooldownKind: null, // null | "recover" | "tangled"
    noticeText: null,
    trail: [],
    netFx: null,
    popup: null,
  });

  const stageRef = useRef(null);
  const stageSizeRef = useRef({ w: 460, h: 270 });
  const doneRef = useRef(false);
  const finishTimerRef = useRef(0);
  const onWinRef = useRef(onWin);
  const onFailRef = useRef(onFail);

  const phaseAngleRef = useRef(0.65);
  const elapsedRef = useRef(0);
  const speedRef = useRef(cfg.baseSpeed);
  const hitsRef = useRef(0);
  const missesRef = useRef(0);
  const timeLeftRef = useRef(cfg.duration);

  const ringAnchorPctRef = useRef({ xPct: 50, yPct: 50 });
  const ringCurrentPctRef = useRef({ xPct: 50, yPct: 50 });
  const ringShiftUntilRef = useRef(0);
  const noticeRef = useRef(null);

  const mothPxRef = useRef({ x: 230, y: 135, angle: 0 });
  const phantomPxRef = useRef({ x: 230, y: 135, angle: 0 });
  const ringPxRef = useRef({ x: 230, y: 135 });
  const trailRef = useRef([]);
  const phantomTrailRef = useRef([]);
  const lastTrailSampleRef = useRef(0);

  const castCooldownUntilRef = useRef(0);
  const cooldownDurationRef = useRef(0);
  const cooldownKindRef = useRef(null); // null | "settle" | "recover" | "tangled"
  const caughtUntilRef = useRef(0);
  const missShakeUntilRef = useRef(0);
  const netFxRef = useRef(null);
  const popupRef = useRef(null);
  const fxSeqRef = useRef(1);

  useEffect(() => {
    onWinRef.current = onWin;
    onFailRef.current = onFail;
  }, [onWin, onFail]);

  // Measure actual stage dimensions for true circular pixel collision across desktop & 360px mobile
  useEffect(() => {
    const el = stageRef.current;
    if (!el) return undefined;
    const syncSize = () => {
      const rect = el.getBoundingClientRect();
      if (rect.width > 40 && rect.height > 40) {
        stageSizeRef.current = { w: rect.width, h: rect.height };
      }
    };
    syncSize();
    if (typeof ResizeObserver === "function") {
      const ro = new ResizeObserver(syncSize);
      ro.observe(el);
      return () => ro.disconnect();
    }
    window.addEventListener("resize", syncSize);
    return () => window.removeEventListener("resize", syncSize);
  }, []);

  const finishTrial = useCallback((outcome, playFailCue = true) => {
    if (doneRef.current) return;
    doneRef.current = true;
    setPhase(outcome);
    if (outcome === "win") {
      playGainMaterialize();
      setFeedback("月华织网合拢！千年凤蝶洒落满天流光鳞粉！");
    } else {
      if (playFailCue) playBubbleMistake();
      setFeedback(
        timeLeftRef.current <= 0
          ? "月影西沉，凤蝶隐入古橡树冠深处…"
          : "念网屡屡落空或缠入幻影，千年凤蝶振翅远遁林海…",
      );
    }
    window.clearTimeout(finishTimerRef.current);
    finishTimerRef.current = window.setTimeout(() => {
      if (outcome === "win") onWinRef.current?.();
      else onFailRef.current?.();
    }, FINISH_BEAT_MS);
  }, []);

  useEffect(
    () => () => {
      window.clearTimeout(finishTimerRef.current);
    },
    [],
  );

  const castNet = useCallback(() => {
    if (doneRef.current) return;
    const now = performance.now();
    if (now < castCooldownUntilRef.current) return;

    const { w } = stageSizeRef.current;
    const m = mothPxRef.current;
    const ph = phantomPxRef.current;
    const r = ringPxRef.current;
    const distRealPx = Math.hypot(m.x - r.x, m.y - r.y);
    const phantomActive = hitsRef.current >= cfg.phantomStartHit;
    const distPhantomPx = phantomActive ? Math.hypot(ph.x - r.x, ph.y - r.y) : Infinity;
    const pan = clamp((r.x / Math.max(1, w) - 0.5) * 1.1, -0.8, 0.8);
    const seq = fxSeqRef.current++;

    // 1. Real Golden Phoenix Moth inside ring -> HIT (always prioritized over overlapping decoy)
    if (distRealPx <= ringRadiusPx + COYOTE_GRACE_PX) {
      castCooldownUntilRef.current = now + HIT_SETTLE_MS;
      cooldownDurationRef.current = HIT_SETTLE_MS;
      cooldownKindRef.current = "settle";

      const nextHits = hitsRef.current + 1;
      hitsRef.current = nextHits;
      setHits(nextHits);
      caughtUntilRef.current = now + 260;

      // Surge the moth smoothly out of the ring & ratchet up tempo
      speedRef.current += cfg.speedStep;
      phaseAngleRef.current += 0.68;

      netFxRef.current = {
        id: seq,
        kind: "hit",
        x: r.x,
        y: r.y,
        size: ringRadiusPx * 2.18,
        expiresAt: now + 480,
      };
      popupRef.current = {
        id: seq,
        kind: "hit",
        label: nextHits >= cfg.targetHits ? "★ 满网流光！" : `✦ 截光 ${nextHits}/${cfg.targetHits}`,
        x: clamp(r.x, 60, Math.max(60, w - 60)),
        y: clamp(r.y - 16, 30, 224),
        expiresAt: now + 680,
      };

      playResonance(true);
      playBubblePop("white", nextHits + 1, pan);

      if (nextHits >= cfg.targetHits) {
        finishTrial("win");
        return;
      }

      // Teleport Moonlight Focus Ring smoothly to a fresh anchor along the flight path
      let shiftedRing = false;
      if (nextHits >= cfg.teleportAfterHit) {
        const nextAnchor = pickNextRingAnchor(
          difficulty,
          phaseAngleRef.current,
          ringAnchorPctRef.current,
        );
        ringAnchorPctRef.current = nextAnchor;
        ringShiftUntilRef.current = now + 620;
        shiftedRing = true;
      }

      const phantomJustEntered =
        cfg.phantomStartHit > 0 && nextHits === cfg.phantomStartHit;

      if (phantomJustEntered) {
        noticeRef.current = {
          id: seq,
          kind: "phantom",
          text: "✦ 苍紫幻影现身 · 认准金色真蝶！",
          expiresAt: now + 1800,
        };
        setFeedback(`截获第 ${nextHits}/${cfg.targetHits} 道！苍紫幻影现身且月环移位，切莫误网幻影！`);
      } else if (shiftedRing) {
        if (nextHits === cfg.teleportAfterHit && difficulty === 1) {
          noticeRef.current = {
            id: seq,
            kind: "shift",
            text: "✦ 月环移位 · 追踪新落点！",
            expiresAt: now + 1500,
          };
        }
        setFeedback(`截获第 ${nextHits}/${cfg.targetHits} 道！月华光环滑向新落点，凤蝶振翅提速！`);
      } else {
        setFeedback(`截获第 ${nextHits}/${cfg.targetHits} 道月下鳞粉！凤蝶振翅提速了！`);
      }
      return;
    }

    // 2. Caught ONLY the pale violet Phantom Decoy Moth -> Tangled Net 0.85s + Miss
    if (phantomActive && distPhantomPx <= ringRadiusPx + 6) {
      castCooldownUntilRef.current = now + PHANTOM_COOLDOWN_MS;
      cooldownDurationRef.current = PHANTOM_COOLDOWN_MS;
      cooldownKindRef.current = "tangled";

      const nextMiss = missesRef.current + 1;
      missesRef.current = nextMiss;
      setMisses(nextMiss);
      missShakeUntilRef.current = now + 420;

      netFxRef.current = {
        id: seq,
        kind: "phantom",
        x: r.x,
        y: r.y,
        size: ringRadiusPx * 2.15,
        expiresAt: now + 520,
      };
      popupRef.current = {
        id: seq,
        kind: "phantom",
        label: "误网幻影 · 缠网!",
        x: clamp(r.x, 66, Math.max(66, w - 66)),
        y: clamp(r.y - 16, 30, 224),
        expiresAt: now + 720,
      };

      playBubbleMistake(pan);

      if (nextMiss >= cfg.maxMiss) {
        finishTrial("fail", false);
      } else {
        setFeedback("误中苍紫幻影！念网缠结 0.85 秒，认准璀璨金色真蝶再撒网！");
      }
      return;
    }

    // 3. Empty Miss -> Anti-Mash 0.80s Net Recovery + Miss
    castCooldownUntilRef.current = now + MISS_COOLDOWN_MS;
    cooldownDurationRef.current = MISS_COOLDOWN_MS;
    cooldownKindRef.current = "recover";

    const nextMiss = missesRef.current + 1;
    missesRef.current = nextMiss;
    setMisses(nextMiss);
    missShakeUntilRef.current = now + 340;

    netFxRef.current = {
      id: seq,
      kind: "miss",
      x: r.x,
      y: r.y,
      size: ringRadiusPx * 2.05,
      expiresAt: now + 420,
    };
    popupRef.current = {
      id: seq,
      kind: "miss",
      label: "落空 · 收网重整",
      x: clamp(r.x, 62, Math.max(62, w - 62)),
      y: clamp(r.y - 14, 30, 224),
      expiresAt: now + 660,
    };

    playBubbleMistake(pan);

    if (nextMiss >= cfg.maxMiss) {
      finishTrial("fail", false);
    } else {
      setFeedback("撒网落空！正在收网重整（0.8秒），盯紧金色真蝶掠入月环的一瞬！");
    }
  }, [
    cfg.maxMiss,
    cfg.phantomStartHit,
    cfg.speedStep,
    cfg.targetHits,
    cfg.teleportAfterHit,
    difficulty,
    finishTrial,
    ringRadiusPx,
  ]);

  // Global Spacebar support for instant zero-focus desktop intercept
  useEffect(() => {
    const onKeyDown = (e) => {
      if (doneRef.current) return;
      if (e.code === "Space" && !e.repeat) {
        const tag = (e.target && e.target.tagName) || "";
        if (tag === "INPUT" || tag === "TEXTAREA") return;
        e.preventDefault();
        castNet();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [castNet]);

  // Main 60fps flight + teleporting ring + phantom orbit + cooldown loop
  useEffect(() => {
    doneRef.current = false;
    phaseAngleRef.current = 0.65;
    elapsedRef.current = 0;
    speedRef.current = cfg.baseSpeed;
    hitsRef.current = 0;
    missesRef.current = 0;
    timeLeftRef.current = cfg.duration;
    ringAnchorPctRef.current = { xPct: 50, yPct: 50 };
    ringCurrentPctRef.current = { xPct: 50, yPct: 50 };
    ringShiftUntilRef.current = 0;
    noticeRef.current = null;
    trailRef.current = [];
    phantomTrailRef.current = [];
    castCooldownUntilRef.current = 0;
    cooldownDurationRef.current = 0;
    cooldownKindRef.current = null;
    caughtUntilRef.current = 0;
    missShakeUntilRef.current = 0;
    netFxRef.current = null;
    popupRef.current = null;

    setPhase("playing");
    setHits(0);
    setMisses(0);
    setTimeLeft(cfg.duration);

    let raf = 0;
    let lastNow = performance.now();
    let lastTimerPaint = cfg.duration;
    let smoothBank = 0;
    let smoothPhantomBank = 0;

    // Seed initial pixel positions immediately
    const initRect = stageRef.current?.getBoundingClientRect();
    const initW = initRect && initRect.width > 40 ? initRect.width : stageSizeRef.current.w;
    const initH = initRect && initRect.height > 40 ? initRect.height : stageSizeRef.current.h;
    stageSizeRef.current = { w: initW, h: initH };
    const startMPct = sampleMothPosition(phaseAngleRef.current, difficulty);
    const startPPct = sampleMothPosition(-phaseAngleRef.current * 0.96 + Math.PI * 0.68, difficulty);
    mothPxRef.current = { x: (startMPct.xPct / 100) * initW, y: (startMPct.yPct / 100) * initH, angle: 0 };
    phantomPxRef.current = { x: (startPPct.xPct / 100) * initW, y: (startPPct.yPct / 100) * initH, angle: 0 };
    ringPxRef.current = { x: initW * 0.5, y: initH * 0.5 };

    const tick = (now) => {
      const dt = Math.min(0.05, Math.max(0.001, (now - lastNow) / 1000));
      lastNow = now;
      const { w, h } = stageSizeRef.current;

      if (!doneRef.current) {
        elapsedRef.current += dt;
        phaseAngleRef.current += dt * speedRef.current;

        // Moonlight window countdown
        timeLeftRef.current = Math.max(0, timeLeftRef.current - dt);
        if (Math.abs(lastTimerPaint - timeLeftRef.current) >= 0.08 || timeLeftRef.current <= 0) {
          lastTimerPaint = timeLeftRef.current;
          setTimeLeft(timeLeftRef.current);
        }
        if (timeLeftRef.current <= 0) {
          finishTrial("fail");
        }
      }

      // Smoothly glide ring toward its current anchor (+ Stage 3 gentle moonlight drift)
      const anchor = ringAnchorPctRef.current;
      const driftX = cfg.driftingRing ? 3.8 * Math.sin(elapsedRef.current * 1.05) : 0;
      const driftY = cfg.driftingRing ? 2.8 * Math.sin(elapsedRef.current * 1.48) : 0;
      const targetRxPct = clamp(anchor.xPct + driftX, 18, 82);
      const targetRyPct = clamp(anchor.yPct + driftY, 22, 72);
      const glideLerp = Math.min(1, dt * 8.5);
      ringCurrentPctRef.current = {
        xPct: ringCurrentPctRef.current.xPct + (targetRxPct - ringCurrentPctRef.current.xPct) * glideLerp,
        yPct: ringCurrentPctRef.current.yPct + (targetRyPct - ringCurrentPctRef.current.yPct) * glideLerp,
      };

      const mPct = sampleMothPosition(phaseAngleRef.current, difficulty);
      const nextMx = (mPct.xPct / 100) * w;
      const nextMy = (mPct.yPct / 100) * h;
      const rx = (ringCurrentPctRef.current.xPct / 100) * w;
      const ry = (ringCurrentPctRef.current.yPct / 100) * h;

      // Aerodynamic banking for real golden moth
      const vx = (nextMx - mothPxRef.current.x) / dt;
      const vy = (nextMy - mothPxRef.current.y) / dt;
      const targetBank = clamp(vx * 0.095 + vy * 0.032, -32, 32);
      smoothBank += (targetBank - smoothBank) * Math.min(1, dt * 11);
      mothPxRef.current = { x: nextMx, y: nextMy, angle: smoothBank };
      ringPxRef.current = { x: rx, y: ry };

      // Counter-phase orbit for Pale Violet Phantom Decoy Moth
      const phantomActive = hitsRef.current >= cfg.phantomStartHit;
      const pPhase = -phaseAngleRef.current * 0.96 + Math.PI * 0.68;
      const pPct = sampleMothPosition(pPhase, difficulty);
      const nextPx = (pPct.xPct / 100) * w;
      const nextPy = (pPct.yPct / 100) * h;
      const pvx = (nextPx - phantomPxRef.current.x) / dt;
      const pvy = (nextPy - phantomPxRef.current.y) / dt;
      const targetPBank = clamp(pvx * 0.095 + pvy * 0.032, -32, 32);
      smoothPhantomBank += (targetPBank - smoothPhantomBank) * Math.min(1, dt * 11);
      phantomPxRef.current = { x: nextPx, y: nextPy, angle: smoothPhantomBank };

      // Record pollen afterimages
      if (now - lastTrailSampleRef.current >= 36) {
        lastTrailSampleRef.current = now;
        trailRef.current.unshift({ x: nextMx, y: nextMy });
        if (trailRef.current.length > 5) trailRef.current.length = 5;

        if (phantomActive) {
          phantomTrailRef.current.unshift({ x: nextPx, y: nextPy });
          if (phantomTrailRef.current.length > 4) phantomTrailRef.current.length = 4;
        } else if (phantomTrailRef.current.length > 0) {
          phantomTrailRef.current = [];
        }
      }

      const distRealPx = Math.hypot(nextMx - rx, nextMy - ry);
      const distPhantomPx = phantomActive ? Math.hypot(nextPx - rx, nextPy - ry) : Infinity;

      // Cooldown state (visible only for anti-mash "recover" / "tangled", not silent post-hit settle)
      const cdRemMs = Math.max(0, castCooldownUntilRef.current - now);
      if (cdRemMs <= 0) {
        cooldownKindRef.current = null;
      }
      const visibleCd =
        cdRemMs > 0 && (cooldownKindRef.current === "recover" || cooldownKindRef.current === "tangled");
      const cooldownRatio =
        visibleCd && cooldownDurationRef.current > 0
          ? clamp(cdRemMs / cooldownDurationRef.current, 0, 1)
          : 0;

      const inRing = !doneRef.current && !visibleCd && distRealPx <= ringRadiusPx;
      const phantomOnlyInRing =
        !doneRef.current &&
        !visibleCd &&
        !inRing &&
        phantomActive &&
        distPhantomPx <= ringRadiusPx + 4;

      if (netFxRef.current && netFxRef.current.expiresAt <= now) netFxRef.current = null;
      if (popupRef.current && popupRef.current.expiresAt <= now) popupRef.current = null;
      if (noticeRef.current && noticeRef.current.expiresAt <= now) noticeRef.current = null;

      setFrame({
        mothX: nextMx,
        mothY: nextMy,
        bankAngle: smoothBank,
        phantomActive,
        phantomX: nextPx,
        phantomY: nextPy,
        phantomBankAngle: smoothPhantomBank,
        phantomTrail: phantomTrailRef.current.slice(),
        ringX: rx,
        ringY: ry,
        ringShifting: now < ringShiftUntilRef.current,
        inRing,
        phantomOnlyInRing,
        caughtFlash: now < caughtUntilRef.current,
        missShake: now < missShakeUntilRef.current,
        cooldownRatio,
        cooldownSec: visibleCd ? cdRemMs / 1000 : 0,
        cooldownKind: visibleCd ? cooldownKindRef.current : null,
        noticeText: noticeRef.current,
        trail: trailRef.current.slice(),
        netFx: netFxRef.current,
        popup: popupRef.current,
      });

      if (!doneRef.current || now < caughtUntilRef.current + 300 || netFxRef.current || popupRef.current) {
        raf = requestAnimationFrame(tick);
      }
    };

    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [cfg.baseSpeed, cfg.driftingRing, cfg.duration, cfg.phantomStartHit, difficulty, finishTrial, ringRadiusPx]);

  const timeRatio = clamp(timeLeft / cfg.duration, 0, 1);
  const timeUrgent = timeLeft <= 4.5 && phase === "playing";
  const timeWarn = timeLeft <= 8.5 && !timeUrgent;
  const chancesLeft = Math.max(0, cfg.maxMiss - misses);
  const isCooling = frame.cooldownRatio > 0;
  const isTangled = frame.cooldownKind === "tangled";

  const handleStagePointerDown = (e) => {
    if (e.pointerType === "mouse" && e.button !== 0) return;
    e.preventDefault();
    castNet();
  };

  const handleButtonPointerDown = (e) => {
    if (e.pointerType === "mouse" && e.button !== 0) return;
    e.preventDefault();
    castNet();
  };

  return (
    <div className="dt-arena dt-arena--sun dt-mc-arena">
      <div className="dt-ga-hud">
        <span className="dt-pill is-good">
          <Sparkles size={13} aria-hidden="true" />
          <span>截获鳞粉</span>
          <strong className="dt-ga-pill-num">
            {hits} / {cfg.targetHits}
          </strong>
        </span>

        <span
          className={
            "dt-pill dt-ga-pill-time" +
            (timeUrgent ? " is-danger is-urgent" : timeWarn ? " is-warn" : "")
          }
        >
          <Clock size={13} aria-hidden="true" />
          <strong className="dt-ga-pill-num">{timeLeft.toFixed(1)}s</strong>
        </span>

        <span className={"dt-pill" + (chancesLeft <= 1 ? " is-danger" : " is-warn")}>
          <span className="dt-ga-hearts" aria-hidden="true">
            {Array.from({ length: cfg.maxMiss }, (_, i) => (
              <Heart
                key={i}
                size={12}
                className={"dt-ga-heart " + (i < chancesLeft ? "is-full" : "is-lost")}
              />
            ))}
          </span>
          <span className="dt-ga-pill-num">
            机会 {chancesLeft} / {cfg.maxMiss}
          </span>
        </span>

        {perkActive && (
          <span className="dt-pill dt-ga-pill-perk--moon">
            <Moon size={12} aria-hidden="true" />
            <span>✦ 黄金天秤</span>
          </span>
        )}
      </div>

      <div
        ref={stageRef}
        className={
          "dt-mc-stage" +
          (frame.inRing ? " is-locked" : "") +
          (frame.phantomOnlyInRing ? " is-phantom-warn" : "") +
          (frame.missShake ? " is-miss-shake" : "") +
          (frame.caughtFlash ? " is-hit-bloom" : "") +
          (isCooling ? " is-cooling" : "")
        }
        onPointerDown={handleStagePointerDown}
        role="button"
        tabIndex={0}
        onKeyDown={(e) => {
          if ((e.key === " " || e.key === "Enter") && !e.repeat) {
            e.preventDefault();
            castNet();
          }
        }}
        aria-label="在金色千年凤蝶掠过月华聚焦环时点击或按空格撒网，避开苍紫幻影"
      >
        <TrialSceneBackdrop
          cardId="054"
          showMid={false}
          showNear={true}
          nearOpacity={0.68}
          dim={0.28}
          farClassName="dt-mc-far-night"
          nearClassName="dt-mc-near-night"
        />

        <div className="dt-mc-moon-wash" aria-hidden="true" />

        <div className="dt-mc-glade-specks" aria-hidden="true">
          {GLADE_SPECKS.map((sp) => (
            <span
              key={sp.id}
              className="dt-mc-speck"
              style={{ left: sp.left, top: sp.top, animationDelay: sp.delay }}
            />
          ))}
        </div>

        {/* Status chips at top-right */}
        <div className="dt-mc-stage-badges" aria-hidden="true">
          {frame.phantomActive && (
            <span className="dt-mc-phantom-tag">✦ 幻影蝶影</span>
          )}
          {(hits >= cfg.teleportAfterHit || cfg.driftingRing) && (
            <span className="dt-mc-drift-tag">
              {cfg.driftingRing ? "✦ 移位游环" : "✦ 月环移位"}
            </span>
          )}
        </div>

        {frame.noticeText && (
          <div
            key={frame.noticeText.id}
            className={"dt-mc-notice is-" + frame.noticeText.kind}
            aria-hidden="true"
          >
            {frame.noticeText.text}
          </div>
        )}

        {/* Luminous Teleporting Crescent Moonlight Ring */}
        <div
          className={
            "dt-mc-ring" +
            (frame.inRing ? " is-locked" : "") +
            (frame.phantomOnlyInRing ? " is-phantom-warn" : "") +
            (frame.ringShifting ? " is-shifting" : "") +
            (isCooling ? " is-cooling" : "") +
            (isTangled ? " is-tangled" : "") +
            (perkActive ? " has-perk" : "")
          }
          aria-hidden="true"
          style={{
            width: `${ringRadiusPx * 2}px`,
            height: `${ringRadiusPx * 2}px`,
            marginLeft: `${-ringRadiusPx}px`,
            marginTop: `${-ringRadiusPx}px`,
            transform: `translate3d(${frame.ringX.toFixed(1)}px, ${frame.ringY.toFixed(1)}px, 0)`,
          }}
        >
          {perkActive && <span className="dt-mc-ring-perk-halo" />}
          <span className="dt-mc-ring-outer" />
          <span className="dt-mc-ring-crescent" />
          <span className="dt-mc-ring-center-dot" />
          {isCooling && (
            <span className={"dt-mc-ring-cd" + (isTangled ? " is-tangled" : "")}>
              {isTangled ? "缠网" : "收网"} {frame.cooldownSec.toFixed(1)}s
            </span>
          )}
        </div>

        {/* Pale Violet Phantom Trail & Phantom Decoy Moth */}
        {frame.phantomActive && (
          <>
            <div className="dt-mc-trail-layer" aria-hidden="true">
              {frame.phantomTrail.map((pt, idx) => {
                const size = 11.5 - idx * 1.7;
                const opacity = (0.56 - idx * 0.12).toFixed(2);
                return (
                  <span
                    key={idx}
                    className="dt-mc-pollen is-phantom"
                    style={{
                      width: `${size.toFixed(1)}px`,
                      height: `${size.toFixed(1)}px`,
                      marginLeft: `${(-size / 2).toFixed(1)}px`,
                      marginTop: `${(-size / 2).toFixed(1)}px`,
                      transform: `translate3d(${pt.x.toFixed(1)}px, ${pt.y.toFixed(1)}px, 0)`,
                      opacity,
                    }}
                  />
                );
              })}
            </div>

            <div
              className={
                "dt-mc-phantom-wrap" +
                (frame.phantomOnlyInRing ? " is-tempting" : "")
              }
              aria-hidden="true"
              style={{
                transform: `translate3d(${frame.phantomX.toFixed(1)}px, ${frame.phantomY.toFixed(1)}px, 0) rotate(${frame.phantomBankAngle.toFixed(1)}deg)`,
              }}
            >
              <span className="dt-mc-phantom-halo" />
              <div className="dt-mc-moth-flutter is-phantom">
                <TrialArtSprite cardId="054" layer="mid" className="dt-mc-phantom-art" />
              </div>
              <span className="dt-mc-phantom-label">幻影</span>
            </div>
          </>
        )}

        {/* 5 Glowing Golden Pollen Afterimages for Real Phoenix Moth */}
        <div className="dt-mc-trail-layer" aria-hidden="true">
          {frame.trail.map((pt, idx) => {
            const size = 14 - idx * 1.9;
            const opacity = (0.78 - idx * 0.14).toFixed(2);
            return (
              <span
                key={idx}
                className="dt-mc-pollen"
                style={{
                  width: `${size.toFixed(1)}px`,
                  height: `${size.toFixed(1)}px`,
                  marginLeft: `${(-size / 2).toFixed(1)}px`,
                  marginTop: `${(-size / 2).toFixed(1)}px`,
                  transform: `translate3d(${pt.x.toFixed(1)}px, ${pt.y.toFixed(1)}px, 0)`,
                  opacity,
                }}
              />
            );
          })}
        </div>

        {/* Real Golden 054-mid.webp Millennium Butterfly Sprite */}
        <div
          className={
            "dt-mc-moth-wrap" +
            (frame.inRing ? " is-locked" : "") +
            (frame.caughtFlash ? " is-caught" : "")
          }
          aria-hidden="true"
          style={{
            transform: `translate3d(${frame.mothX.toFixed(1)}px, ${frame.mothY.toFixed(1)}px, 0) rotate(${frame.bankAngle.toFixed(1)}deg)${frame.caughtFlash ? " scale(1.16)" : ""}`,
          }}
        >
          <div className="dt-mc-moth-flutter">
            <TrialArtSprite cardId="054" layer="mid" className="dt-mc-moth-art" />
          </div>
        </div>

        {/* Crisp Radial Nen-Net Flash on Cast */}
        {frame.netFx && (
          <div
            key={frame.netFx.id}
            className={"dt-mc-net-fx is-" + frame.netFx.kind}
            aria-hidden="true"
            style={{
              left: `${frame.netFx.x.toFixed(1)}px`,
              top: `${frame.netFx.y.toFixed(1)}px`,
              width: `${frame.netFx.size.toFixed(0)}px`,
              height: `${frame.netFx.size.toFixed(0)}px`,
            }}
          >
            <svg viewBox="0 0 100 100" className="dt-mc-net-mesh" fill="none">
              <circle cx="50" cy="50" r="24" stroke="currentColor" strokeWidth="1.5" opacity="0.7" />
              <circle
                cx="50"
                cy="50"
                r="40"
                stroke="currentColor"
                strokeWidth="1.2"
                strokeDasharray="5 4"
                opacity="0.65"
              />
              <line x1="50" y1="4" x2="50" y2="96" stroke="currentColor" strokeWidth="1.3" opacity="0.65" />
              <line x1="4" y1="50" x2="96" y2="50" stroke="currentColor" strokeWidth="1.3" opacity="0.65" />
              <line x1="17" y1="17" x2="83" y2="83" stroke="currentColor" strokeWidth="1.2" opacity="0.55" />
              <line x1="83" y1="17" x2="17" y2="83" stroke="currentColor" strokeWidth="1.2" opacity="0.55" />
            </svg>
          </div>
        )}

        {/* Hit / Miss / Phantom Floating Sticker Popup */}
        {frame.popup && (
          <span
            key={frame.popup.id}
            className={"dt-mc-popup is-" + frame.popup.kind}
            aria-hidden="true"
            style={{
              left: `${frame.popup.x.toFixed(1)}px`,
              top: `${frame.popup.y.toFixed(1)}px`,
            }}
          >
            {frame.popup.label}
          </span>
        )}

        <span
          className={
            "dt-mc-stage-cue" +
            (frame.inRing ? " is-hot" : "") +
            (frame.phantomOnlyInRing ? " is-phantom" : "") +
            (isCooling ? " is-cooling" : "")
          }
        >
          {phase === "win"
            ? "★ 月华收网 · 鳞粉满匣！"
            : isTangled
              ? `幻影缠网 · 重整中 (${frame.cooldownSec.toFixed(1)}s)`
              : isCooling
                ? `收网重整中 (${frame.cooldownSec.toFixed(1)}s)…`
                : frame.inRing
                  ? "✦ 金蝶入环 · 立刻撒网！"
                  : frame.phantomOnlyInRing
                    ? "苍紫幻影掠过 · 切莫撒网！"
                    : frame.phantomActive
                      ? "避开苍紫幻影，静候金色真蝶入环…"
                      : "追踪月华光环，等待金蝶掠入…"}
        </span>

        <div className="dt-ga-meter-track" aria-hidden="true">
          <div
            className={"dt-ga-meter-fill dt-mc-meter-fill" + (timeUrgent ? " is-low" : "")}
            style={{ transform: `scaleX(${timeRatio.toFixed(3)})` }}
          />
        </div>
      </div>

      <button
        type="button"
        className={
          "gi-btn gi-btn--lg dt-mc-cast-btn" +
          (isCooling
            ? " is-cooling" + (isTangled ? " is-tangled" : "")
            : frame.inRing
              ? " is-hot"
              : frame.phantomOnlyInRing
                ? " is-phantom-warn"
                : " gi-btn--sea")
        }
        onPointerDown={handleButtonPointerDown}
        onKeyDown={(e) => {
          if ((e.key === " " || e.key === "Enter") && !e.repeat) {
            e.preventDefault();
            castNet();
          }
        }}
        aria-disabled={isCooling}
      >
        {isCooling && (
          <span
            className={"dt-mc-cast-cd-bar" + (isTangled ? " is-tangled" : "")}
            aria-hidden="true"
            style={{ transform: `scaleX(${frame.cooldownRatio.toFixed(3)})` }}
          />
        )}
        <span className="dt-mc-cast-btn-inner">
          <Crosshair size={18} aria-hidden="true" />
          <span>
            {isTangled
              ? `幻影缠网 · 解网中 (${frame.cooldownSec.toFixed(1)}s)`
              : isCooling
                ? `收网重整中 (${frame.cooldownSec.toFixed(1)}s)…`
                : frame.inRing
                  ? "就是此刻 · 撒网截光！"
                  : frame.phantomOnlyInRing
                    ? "苍紫幻影掠过 · 暂勿撒网"
                    : "撒网截光（空格 / 轻点舞台）"}
          </span>
        </span>
      </button>

      <p className="dt-feedback" aria-live="polite">
        {feedback}
      </p>
    </div>
  );
}
