import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Clock, Flame, Heart, Sparkles, Wind } from "lucide-react";
import { TrialSceneBackdrop } from "../TrialSceneBackdrop";
import {
  playBubbleMistake,
  playBubblePop,
  playGainMaterialize,
  playResonance,
  playWaterPour,
} from "../../../utils/sound";
import "../../../styles/trials-group-a.css";

/* ============================================================================
 * 046 金粉少女 · 拾光收集金粉 — Gentle Glide & 3-Wave Harvest Mini-Game
 *
 * Layered over the real 046 parallax sanctuary (`far` timber bathhouse +
 * reactive `mid` Gold Dust Girl + `near` swirling golden ribbons).
 * Features:
 *   - Gentle Brush Gauge (轻柔风速计 / 惊风度) punishing frantic scribbling
 *   - 3 escalating waves: 初雾 -> 暖流 -> 金雨终幕 (at 35% & 70% progress)
 *   - 3-bead Golden Ribbon Trails awarding +3g bonus when swept cleanly
 * ============================================================================ */

const STAGE_CFG = {
  1: {
    duration: 32,
    target: 24,
    maxCalm: 3,
    moteIntervals: [1140, 990, 880],
    maxMotes: [6, 7, 8],
    moteLife: 5.0,
    radiantChance: [0.16, 0.2, 0.26],
    driftSpeed: 22,
    hazardIntervals: [3300, 2350, 1850],
    maxHazards: [2, 3, 4],
    hazardLife: 5.4,
    hazardSpeed: 24,
    ribbonCooldownMs: 7200,
    gustIntervalMs: null,
  },
  2: {
    duration: 30,
    target: 36,
    maxCalm: 2,
    moteIntervals: [820, 710, 610],
    maxMotes: [7, 8, 9],
    moteLife: 4.15,
    radiantChance: [0.22, 0.26, 0.3],
    driftSpeed: 34,
    hazardIntervals: [2450, 1900, 1500],
    maxHazards: [2, 3, 4],
    hazardLife: 5.0,
    hazardSpeed: 34,
    ribbonCooldownMs: 6000,
    gustIntervalMs: null,
  },
  3: {
    duration: 28,
    target: 48,
    maxCalm: 2,
    moteIntervals: [610, 515, 435],
    maxMotes: [8, 10, 11],
    moteLife: 3.45,
    radiantChance: [0.26, 0.3, 0.34],
    driftSpeed: 46,
    hazardIntervals: [1950, 1550, 1280],
    maxHazards: [3, 4, 5],
    hazardLife: 4.5,
    hazardSpeed: 44,
    ribbonCooldownMs: 5000,
    gustIntervalMs: 6800,
  },
};

const WAVE_META = {
  1: {
    id: 1,
    short: "第一波 · 初雾",
    banner: "第一波 · 初雾浮光",
    cue: "轻柔滑过金粉光粒，切莫急挥惊动屋主",
  },
  2: {
    id: 2,
    short: "第二波 · 暖流",
    banner: "第二波 · 暖流 — 连拂三珠金带 +3g",
    cue: "沿弧轻拂三珠金带获 +3g · 避开暗红波纹",
  },
  3: {
    id: 3,
    short: "终幕 · 金雨",
    banner: "金雨终幕 · 星辉倾泻，稳控轻风！",
    cue: "金雨终幕 · 控稳手速避开密集惊扰波纹",
  },
};

const HAZARD_FORM_SEC = 0.55;
const INVULN_MS = 900;
const FLINCH_MS = 560;
const FINISH_BEAT_MS = 260;
const RIBBON_BONUS_G = 3;
const KEY_SWEEP_COOLDOWN_MS = 320;

function pickStageCfg(difficulty) {
  if (difficulty >= 3) return STAGE_CFG[3];
  if (difficulty === 2) return STAGE_CFG[2];
  return STAGE_CFG[1];
}

function clamp(v, min, max) {
  return Math.max(min, Math.min(max, v));
}

function distToSegment(px, py, x1, y1, x2, y2) {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const lenSq = dx * dx + dy * dy;
  if (lenSq <= 0.0001) return Math.hypot(px - x1, py - y1);
  const t = clamp(((px - x1) * dx + (py - y1) * dy) / lenSq, 0, 1);
  return Math.hypot(px - (x1 + t * dx), py - (y1 + t * dy));
}

function createGoldMote(id, stageW, stageH, cfg, waveIdx, perkActive, opts = {}) {
  const radChance = cfg.radiantChance[waveIdx] ?? cfg.radiantChance[0];
  const radiant = opts.forceRadiant ?? Math.random() < radChance;
  const padX = 28;
  const padTop = 32;
  const padBot = 46;
  const cx = stageW * 0.5;
  const cy = stageH * 0.52;

  let x;
  let y;
  let vx;
  let vy;

  if (opts.gust) {
    x = clamp(opts.gustX ?? padX + Math.random() * 54, padX, stageW - padX);
    y = clamp(
      opts.gustY ?? padTop + Math.random() * (stageH - padTop - padBot),
      padTop,
      stageH - padBot,
    );
    vx = cfg.driftSpeed * (1.1 + Math.random() * 0.4);
    vy = (Math.random() - 0.54) * cfg.driftSpeed * 0.65;
  } else {
    const angle = Math.random() * Math.PI * 2;
    const rad = 0.24 + Math.random() * 0.74;
    x = clamp(cx + Math.cos(angle) * stageW * 0.37 * rad, padX, stageW - padX);
    y = clamp(cy + Math.sin(angle) * stageH * 0.32 * rad, padTop, stageH - padBot);
    const outAngle = Math.atan2(y - cy, x - cx) + (Math.random() - 0.5) * 1.1;
    const spd = cfg.driftSpeed * (radiant ? 1.14 : 0.76 + Math.random() * 0.42);
    vx = Math.cos(outAngle) * spd;
    vy = Math.sin(outAngle) * spd - 8;
  }

  const baseLife = cfg.moteLife * (radiant ? 0.94 : 1) * (perkActive ? 1.22 : 1);
  return {
    id,
    kind: radiant ? "radiant" : "normal",
    value: radiant ? 2 : 1,
    ribbonId: null,
    ribbonOrder: 0,
    x,
    y,
    vx,
    vy,
    age: 0,
    life: baseLife,
    swayPhase: Math.random() * Math.PI * 2,
    swayAmp: radiant ? 14 : 9,
  };
}

function createRibbonTrail(ribbonId, nextIdRef, stageW, stageH, cfg, perkActive, pointer) {
  const padX = 40;
  const padTop = 44;
  const padBot = 58;
  const spacing = clamp(stageW * 0.125, 42, 58);

  // Pick an inviting arc center safely away from the player's current pointer
  let midX = padX + spacing + Math.random() * Math.max(24, stageW - (padX + spacing) * 2);
  let midY = padTop + 14 + Math.random() * Math.max(24, stageH - padTop - padBot - 28);
  if (pointer && pointer.visible) {
    for (let tries = 0; tries < 6; tries++) {
      if (Math.hypot(midX - pointer.x, midY - pointer.y) >= 88) break;
      midX = padX + spacing + Math.random() * Math.max(24, stageW - (padX + spacing) * 2);
      midY = padTop + 14 + Math.random() * Math.max(24, stageH - padTop - padBot - 28);
    }
  }

  const baseAngle = (Math.random() - 0.5) * 0.72 + (Math.random() < 0.5 ? 0 : Math.PI);
  const bend = (Math.random() < 0.5 ? 1 : -1) * (0.28 + Math.random() * 0.24);
  const driftDir = Math.random() * Math.PI * 2;
  const driftSpd = cfg.driftSpeed * 0.58;
  const vx = Math.cos(driftDir) * driftSpd;
  const vy = Math.sin(driftDir) * driftSpd * 0.7;
  const life = (cfg.moteLife + 1.15) * (perkActive ? 1.2 : 1);

  const offsets = [-1, 0, 1];
  return offsets.map((step, idx) => {
    const ang = baseAngle + step * bend;
    const x = clamp(midX + Math.cos(ang) * step * spacing, padX, stageW - padX);
    const y = clamp(midY + Math.sin(ang) * step * spacing, padTop, stageH - padBot);
    return {
      id: nextIdRef.current++,
      kind: "ribbon",
      value: 1,
      ribbonId,
      ribbonOrder: idx + 1,
      x,
      y,
      vx,
      vy,
      age: 0,
      life,
      swayPhase: idx * 0.55,
      swayAmp: 6,
    };
  });
}

function createHazardRipple(id, stageW, stageH, cfg, waveIdx, pointer) {
  const padX = 34;
  const padTop = 36;
  const padBot = 48;
  let x = padX + Math.random() * Math.max(20, stageW - padX * 2);
  let y = padTop + Math.random() * Math.max(20, stageH - padTop - padBot);

  if (pointer && pointer.visible) {
    for (let tries = 0; tries < 7; tries++) {
      if (Math.hypot(x - pointer.x, y - pointer.y) >= 90) break;
      x = padX + Math.random() * Math.max(20, stageW - padX * 2);
      y = padTop + Math.random() * Math.max(20, stageH - padTop - padBot);
    }
  }

  const dir = Math.random() * Math.PI * 2;
  const waveMul = 1 + waveIdx * 0.14;
  const spd = cfg.hazardSpeed * waveMul * (0.84 + Math.random() * 0.34);
  return {
    id,
    x,
    y,
    vx: Math.cos(dir) * spd,
    vy: Math.sin(dir) * spd,
    age: 0,
    life: cfg.hazardLife,
  };
}

export default function GoldDustGame({ difficulty = 1, perkActive = false, onWin, onFail }) {
  const cfg = useMemo(() => pickStageCfg(difficulty), [difficulty]);
  const collectRadius = perkActive ? 39 : 28;
  const speedLimit = perkActive ? 1300 : 950;
  const hazardRadius = 19;

  const [phase, setPhase] = useState("playing"); // playing | win | fail
  const [collected, setCollected] = useState(0);
  const [calm, setCalm] = useState(cfg.maxCalm);
  const [combo, setCombo] = useState(0);
  const [wave, setWave] = useState(1);
  const [timeLeft, setTimeLeft] = useState(cfg.duration);
  const [windStress, setWindStress] = useState(0);
  const [feedback, setFeedback] = useState(
    perkActive
      ? "香气引力已展开 · 轻柔滑过金粉攒满目标，切莫急挥掀起惊风！"
      : "轻柔滑过飘散金粉完成三波采集；急挥会推高惊风度、吹散金尘！",
  );
  const [snapshot, setSnapshot] = useState({
    motes: [],
    hazards: [],
    fx: [],
    flinching: false,
    flinchKey: 0,
    gustActive: false,
    windBurst: false,
    waveBanner: null,
    brush: { visible: false, x: 0, y: 0, fast: false },
    trails: [],
  });

  const stageRef = useRef(null);
  const stageSizeRef = useRef({ w: 460, h: 270 });
  const doneRef = useRef(false);
  const finishTimerRef = useRef(0);
  const onWinRef = useRef(onWin);
  const onFailRef = useRef(onFail);

  const motesRef = useRef([]);
  const hazardsRef = useRef([]);
  const fxRef = useRef([]);
  const trailsRef = useRef([]);
  const ribbonsRef = useRef(new Map());
  const nextIdRef = useRef(1);
  const nextRibbonIdRef = useRef(1);

  const collectedRef = useRef(0);
  const calmRef = useRef(cfg.maxCalm);
  const comboRef = useRef(0);
  const waveRef = useRef(1);
  const timeLeftRef = useRef(cfg.duration);

  const flinchUntilRef = useRef(0);
  const flinchKeyRef = useRef(0);
  const invulnUntilRef = useRef(0);
  const gustUntilRef = useRef(0);
  const windBurstUntilRef = useRef(0);
  const waveBannerRef = useRef(null);
  const pendingRibbonAtRef = useRef(0);

  // Gentle Brush Gauge (轻柔风速计) refs
  const frameMoveDistRef = useRef(0);
  const smoothSpeedRef = useRef(0);
  const windStressRef = useRef(0);
  const lastTapRef = useRef({ at: 0, x: 0, y: 0 });
  const lastKeySweepAtRef = useRef(0);

  const pointerRef = useRef({
    visible: false,
    dragging: false,
    x: 0,
    y: 0,
    lastX: 0,
    lastY: 0,
  });
  const lastTrailAtRef = useRef(0);

  useEffect(() => {
    onWinRef.current = onWin;
    onFailRef.current = onFail;
  }, [onWin, onFail]);

  // Measure actual stage width/height responsively (desktop + 360px mobile)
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
      setFeedback("三波金雨满钵，柔光漾满静室！少女红着脸推开了门扉。");
    } else {
      if (playFailCue) playBubbleMistake();
      setFeedback(
        calmRef.current <= 0
          ? "惊风与波纹惊动了屋主，窗帘猛地拉紧了…"
          : "暖雾渐散，未能在限时内攒足金粉…",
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

  const pushFx = useCallback((item) => {
    const list = fxRef.current;
    list.push(item);
    if (list.length > 20) list.splice(0, list.length - 20);
  }, []);

  const checkWaveAdvance = useCallback(
    (now) => {
      const ratio = collectedRef.current / cfg.target;
      let targetWave = 1;
      if (ratio >= 0.7) targetWave = 3;
      else if (ratio >= 0.35) targetWave = 2;

      if (targetWave > waveRef.current) {
        waveRef.current = targetWave;
        setWave(targetWave);
        const meta = WAVE_META[targetWave];
        waveBannerRef.current = {
          id: nextIdRef.current++,
          wave: targetWave,
          text: meta.banner,
          expiresAt: now + 1900,
        };
        pendingRibbonAtRef.current = now + 950;
        playResonance(true);
        setFeedback(
          targetWave === 2
            ? "✦ 进入第二波【暖流】！连拂三珠金带可额外获赠 +3g！"
            : "✦ 进入【金雨终幕】！星辉频现，但惊扰波纹愈发密集！",
        );
      }
    },
    [cfg.target],
  );

  const triggerStartledGust = useCallback(
    (now, w, h) => {
      windStressRef.current = 0;
      smoothSpeedRef.current = 0;
      setWindStress(0);
      windBurstUntilRef.current = now + 560;

      const ptr = pointerRef.current;
      const ox = ptr.visible ? ptr.x : w * 0.5;
      const oy = ptr.visible ? ptr.y : h * 0.5;

      // Scatter active gold motes violently away from the startled gust
      for (const m of motesRef.current) {
        const dx = m.x - ox;
        const dy = m.y - oy;
        const d = Math.max(18, Math.hypot(dx, dy));
        const push = 165 + Math.random() * 85;
        m.vx = (dx / d) * push;
        m.vy = (dy / d) * push - 26;
        m.life = Math.min(m.life, m.age + 0.85);
      }
      // Spoil active ribbons on startled gust
      for (const info of ribbonsRef.current.values()) {
        info.spoiled = true;
      }

      const pan = clamp((ox / Math.max(1, w) - 0.5) * 1.1, -0.8, 0.8);
      playWaterPour();
      playBubbleMistake(pan);

      if (now >= invulnUntilRef.current) {
        invulnUntilRef.current = now + INVULN_MS;
        flinchUntilRef.current = now + FLINCH_MS;
        flinchKeyRef.current += 1;
        comboRef.current = 0;
        setCombo(0);
        calmRef.current = Math.max(0, calmRef.current - 1);
        setCalm(calmRef.current);

        pushFx({
          id: nextIdRef.current++,
          kind: "hazard",
          label: "惊风散尘 -1",
          x: ox,
          y: oy,
          expiresAt: now + 720,
        });

        if (calmRef.current <= 0) {
          finishTrial("fail", false);
        } else {
          setFeedback("挥手过急掀起惊风！吹散了室中金粉，请放缓手势轻拂！");
        }
      }
    },
    [finishTrial, pushFx],
  );

  const evaluateSegment = useCallback(
    (x1, y1, x2, y2, allowHazardHit) => {
      if (doneRef.current) return;
      const now = performance.now();
      const { w } = stageSizeRef.current;

      // 1. Collect gold motes along the swept path
      const remainingMotes = [];
      let gainedThisStep = 0;
      let hitRadiant = false;
      let ribbonCompleted = false;
      let lastX = x2;

      for (const m of motesRef.current) {
        const extra = m.kind === "radiant" ? 8 : m.kind === "ribbon" ? 6 : 4;
        const d = distToSegment(m.x, m.y, x1, y1, x2, y2);
        if (d <= collectRadius + extra) {
          gainedThisStep += m.value;
          if (m.kind === "radiant") hitRadiant = true;
          lastX = m.x;

          if (m.kind === "ribbon" && m.ribbonId != null) {
            const info = ribbonsRef.current.get(m.ribbonId);
            if (info && !info.spoiled) {
              info.collected += 1;
              if (info.collected >= info.total) {
                ribbonCompleted = true;
                gainedThisStep += RIBBON_BONUS_G;
                ribbonsRef.current.delete(m.ribbonId);
                pushFx({
                  id: nextIdRef.current++,
                  kind: "ribbon-bonus",
                  label: `✦ 金带连珠 +${m.value + RIBBON_BONUS_G}g`,
                  x: m.x,
                  y: m.y,
                  expiresAt: now + 780,
                });
              } else {
                pushFx({
                  id: nextIdRef.current++,
                  kind: "ribbon",
                  label: `金珠 ${info.collected}/${info.total}`,
                  x: m.x,
                  y: m.y,
                  expiresAt: now + 620,
                });
              }
            } else {
              pushFx({
                id: nextIdRef.current++,
                kind: "normal",
                label: `+${m.value}g`,
                x: m.x,
                y: m.y,
                expiresAt: now + 600,
              });
            }
          } else {
            pushFx({
              id: nextIdRef.current++,
              kind: m.kind,
              label: m.kind === "radiant" ? `+${m.value}g ✦` : `+${m.value}g`,
              x: m.x,
              y: m.y,
              expiresAt: now + 640,
            });
          }
        } else {
          remainingMotes.push(m);
        }
      }

      if (gainedThisStep > 0) {
        motesRef.current = remainingMotes;
        comboRef.current += 1;
        setCombo(comboRef.current);
        collectedRef.current = Math.min(cfg.target, collectedRef.current + gainedThisStep);
        setCollected(collectedRef.current);

        const pan = clamp((lastX / Math.max(1, w) - 0.5) * 1.1, -0.8, 0.8);
        playBubblePop("white", comboRef.current - 1, pan);
        if (ribbonCompleted) playResonance(true);
        else if (hitRadiant) playResonance(false);

        if (collectedRef.current >= cfg.target) {
          finishTrial("win");
          return;
        }

        const prevWave = waveRef.current;
        checkWaveAdvance(now);

        if (waveRef.current === prevWave) {
          if (ribbonCompleted) {
            setFeedback(`✦ 连拂三珠金带！额外获赠 +${RIBBON_BONUS_G}g 柔光金粉！`);
          } else if (hitRadiant) {
            setFeedback(`轻拂拾得星辉金粉 +${gainedThisStep}g！室内暖光愈发澄澈`);
          } else if (comboRef.current >= 4) {
            setFeedback(`轻柔连拾 x${comboRef.current} · 金粉正稳步汇入木盆！`);
          } else {
            setFeedback(`轻拂拾得金粉 ${collectedRef.current} / ${cfg.target} g`);
          }
        }
      }

      // 2. Check startled crimson ripples
      if (!allowHazardHit || now < invulnUntilRef.current) return;

      let startled = null;
      const keptHazards = [];
      for (const h of hazardsRef.current) {
        if (!startled && h.age >= HAZARD_FORM_SEC) {
          const d = distToSegment(h.x, h.y, x1, y1, x2, y2);
          if (d <= hazardRadius) {
            startled = h;
            continue;
          }
        }
        keptHazards.push(h);
      }

      if (startled) {
        hazardsRef.current = keptHazards;
        invulnUntilRef.current = now + INVULN_MS;
        flinchUntilRef.current = now + FLINCH_MS;
        flinchKeyRef.current += 1;
        comboRef.current = 0;
        setCombo(0);
        calmRef.current = Math.max(0, calmRef.current - 1);
        setCalm(calmRef.current);

        for (const info of ribbonsRef.current.values()) {
          info.spoiled = true;
        }

        const pan = clamp((startled.x / Math.max(1, w) - 0.5) * 1.1, -0.8, 0.8);
        playBubbleMistake(pan);
        pushFx({
          id: nextIdRef.current++,
          kind: "hazard",
          label: "-1 安稳",
          x: startled.x,
          y: startled.y,
          expiresAt: now + 660,
        });

        if (calmRef.current <= 0) {
          finishTrial("fail", false);
        } else {
          setFeedback("触碰了惊扰波纹！少女受惊缩了缩身子，绕开暗红涟漪！");
        }
      }
    },
    [cfg.target, checkWaveAdvance, collectRadius, finishTrial, pushFx],
  );

  // Main 60fps simulation loop
  useEffect(() => {
    doneRef.current = false;
    motesRef.current = [];
    hazardsRef.current = [];
    fxRef.current = [];
    trailsRef.current = [];
    ribbonsRef.current.clear();
    collectedRef.current = 0;
    calmRef.current = cfg.maxCalm;
    comboRef.current = 0;
    waveRef.current = 1;
    timeLeftRef.current = cfg.duration;
    flinchUntilRef.current = 0;
    invulnUntilRef.current = 0;
    gustUntilRef.current = 0;
    windBurstUntilRef.current = 0;
    waveBannerRef.current = null;
    pendingRibbonAtRef.current = 0;
    frameMoveDistRef.current = 0;
    smoothSpeedRef.current = 0;
    windStressRef.current = 0;

    setPhase("playing");
    setCollected(0);
    setCalm(cfg.maxCalm);
    setCombo(0);
    setWave(1);
    setTimeLeft(cfg.duration);
    setWindStress(0);

    let raf = 0;
    let lastNow = performance.now();
    let moteAccMs = 0;
    let hazardAccMs = 1100;
    let ribbonAccMs = 0;
    let gustAccMs = 0;
    let lastTimerPaint = cfg.duration;
    let lastWindPaint = 0;

    // Seed gentle starter motes
    const initRect = stageRef.current?.getBoundingClientRect();
    const initW = initRect && initRect.width > 40 ? initRect.width : stageSizeRef.current.w;
    const initH = initRect && initRect.height > 40 ? initRect.height : stageSizeRef.current.h;
    stageSizeRef.current = { w: initW, h: initH };
    const starterCount = difficulty === 1 ? 2 : 3;
    for (let i = 0; i < starterCount; i++) {
      motesRef.current.push(
        createGoldMote(nextIdRef.current++, initW, initH, cfg, 0, perkActive, {
          forceRadiant: difficulty >= 2 && i === starterCount - 1,
        }),
      );
    }

    const tick = (now) => {
      if (doneRef.current) {
        setSnapshot((prev) => ({
          ...prev,
          fx: fxRef.current.filter((f) => f.expiresAt > now),
          flinching: now < flinchUntilRef.current,
          flinchKey: flinchKeyRef.current,
          gustActive: false,
          windBurst: false,
          waveBanner: null,
          brush: { visible: false, x: 0, y: 0, fast: false },
          trails: [],
        }));
        return;
      }

      const dt = Math.min(0.05, Math.max(0.001, (now - lastNow) / 1000));
      const dtMs = dt * 1000;
      lastNow = now;
      const { w, h } = stageSizeRef.current;
      const waveIdx = clamp(waveRef.current - 1, 0, 2);

      // Countdown timer
      timeLeftRef.current = Math.max(0, timeLeftRef.current - dt);
      if (Math.abs(lastTimerPaint - timeLeftRef.current) >= 0.08 || timeLeftRef.current <= 0) {
        lastTimerPaint = timeLeftRef.current;
        setTimeLeft(timeLeftRef.current);
      }
      if (timeLeftRef.current <= 0) {
        finishTrial("fail");
        return;
      }

      // Gentle Brush Gauge (轻柔风速计): track pointer speed in px/sec
      const instantSpeed = frameMoveDistRef.current / dt;
      frameMoveDistRef.current = 0;
      smoothSpeedRef.current += (instantSpeed - smoothSpeedRef.current) * Math.min(1, dt * 9.5);
      const curSpeed = smoothSpeedRef.current;

      if (curSpeed > speedLimit) {
        const excess = clamp((curSpeed - speedLimit) / 620, 0.3, 2.25);
        windStressRef.current = Math.min(100, windStressRef.current + excess * 84 * dt);
      } else {
        const coolRate = curSpeed < speedLimit * 0.5 ? 48 : 30;
        windStressRef.current = Math.max(0, windStressRef.current - coolRate * dt);
      }

      if (windStressRef.current >= 100) {
        triggerStartledGust(now, w, h);
        if (doneRef.current) return;
      }

      if (Math.abs(lastWindPaint - windStressRef.current) >= 1.5 || windStressRef.current === 0) {
        lastWindPaint = windStressRef.current;
        setWindStress(Math.round(windStressRef.current));
      }

      // Spawn regular gold motes (wave-paced)
      const curMoteInterval = cfg.moteIntervals[waveIdx];
      const curMaxMotes = cfg.maxMotes[waveIdx];
      moteAccMs += dtMs;
      if (moteAccMs >= curMoteInterval) {
        moteAccMs -= curMoteInterval;
        const regularCount = motesRef.current.filter((m) => m.kind !== "ribbon").length;
        if (regularCount < curMaxMotes) {
          motesRef.current.push(
            createGoldMote(nextIdRef.current++, w, h, cfg, waveIdx, perkActive),
          );
        }
      }

      // Wave 2 & 3: 3-bead Golden Ribbon Trails
      if (waveRef.current >= 2) {
        const hasActiveRibbon = motesRef.current.some((m) => m.kind === "ribbon");
        if (!hasActiveRibbon) {
          ribbonAccMs += dtMs;
          const dueByWave = pendingRibbonAtRef.current > 0 && now >= pendingRibbonAtRef.current;
          const dueByTimer = ribbonAccMs >= cfg.ribbonCooldownMs;
          if (dueByWave || dueByTimer) {
            ribbonAccMs = 0;
            pendingRibbonAtRef.current = 0;
            const rid = nextRibbonIdRef.current++;
            const beads = createRibbonTrail(
              rid,
              nextIdRef,
              w,
              h,
              cfg,
              perkActive,
              pointerRef.current,
            );
            ribbonsRef.current.set(rid, { collected: 0, total: beads.length, spoiled: false });
            motesRef.current.push(...beads);
          }
        }
      }

      // Spawn startled crimson ripples (denser in Waves 2 & 3)
      const curHazardInterval = cfg.hazardIntervals[waveIdx];
      const curMaxHazards = cfg.maxHazards[waveIdx];
      hazardAccMs += dtMs;
      if (hazardAccMs >= curHazardInterval) {
        hazardAccMs -= curHazardInterval;
        if (hazardsRef.current.length < curMaxHazards) {
          hazardsRef.current.push(
            createHazardRipple(nextIdRef.current++, w, h, cfg, waveIdx, pointerRef.current),
          );
        }
      }

      // Stage 3 Radiant Golden Gusts
      if (cfg.gustIntervalMs) {
        gustAccMs += dtMs;
        if (gustAccMs >= cfg.gustIntervalMs) {
          gustAccMs -= cfg.gustIntervalMs;
          gustUntilRef.current = now + 2000;
          playWaterPour();
          for (let i = 0; i < 3; i++) {
            if (motesRef.current.length < curMaxMotes + 4) {
              motesRef.current.push(
                createGoldMote(nextIdRef.current++, w, h, cfg, waveIdx, perkActive, {
                  gust: true,
                  forceRadiant: i === 1,
                  gustX: 28 + i * 24,
                  gustY: 54 + i * 58 + (Math.random() - 0.5) * 18,
                }),
              );
            }
          }
          setFeedback("疾风金尘掠过木室 · 放轻手势顺风扫收星辉金粉！");
        }
      }

      const ptr = pointerRef.current;
      const gustActive = now < gustUntilRef.current;
      const gustPushX = gustActive ? 34 : 0;

      // Update motes (with soft wall bounce & gentle perk magnet pull)
      const nextMotes = [];
      for (const m of motesRef.current) {
        m.age += dt;
        if (m.age >= m.life) {
          if (m.kind === "ribbon" && m.ribbonId != null) {
            const info = ribbonsRef.current.get(m.ribbonId);
            if (info) info.spoiled = true;
          }
          continue;
        }

        if (perkActive && ptr.visible && curSpeed <= speedLimit) {
          const dx = ptr.x - m.x;
          const dy = ptr.y - m.y;
          const dist = Math.hypot(dx, dy);
          if (dist > 6 && dist < collectRadius + 40) {
            const pull = 108 * (1 - dist / (collectRadius + 40));
            m.vx += (dx / dist) * pull * dt;
            m.vy += (dy / dist) * pull * dt;
          }
        }

        const sway = Math.sin(m.age * 2.6 + m.swayPhase) * m.swayAmp;
        m.x += (m.vx + sway + gustPushX) * dt;
        m.y += m.vy * dt;

        if (m.x < 22) {
          m.x = 22;
          m.vx = Math.abs(m.vx) * 0.85;
        } else if (m.x > w - 22) {
          m.x = w - 22;
          m.vx = -Math.abs(m.vx) * 0.85;
        }
        if (m.y < 26) {
          m.y = 26;
          m.vy = Math.abs(m.vy) * 0.85;
        } else if (m.y > h - 38) {
          m.y = h - 38;
          m.vy = -Math.abs(m.vy) * 0.85;
        }
        nextMotes.push(m);
      }
      motesRef.current = nextMotes;

      // Update startled crimson ripples
      const nextHazards = [];
      for (const hz of hazardsRef.current) {
        hz.age += dt;
        if (hz.age >= hz.life) continue;
        hz.x += hz.vx * dt;
        hz.y += hz.vy * dt;
        if (hz.x < 26) {
          hz.x = 26;
          hz.vx = Math.abs(hz.vx);
        } else if (hz.x > w - 26) {
          hz.x = w - 26;
          hz.vx = -Math.abs(hz.vx);
        }
        if (hz.y < 28) {
          hz.y = 28;
          hz.vy = Math.abs(hz.vy);
        } else if (hz.y > h - 40) {
          hz.y = h - 40;
          hz.vy = -Math.abs(hz.vy);
        }
        nextHazards.push(hz);
      }
      hazardsRef.current = nextHazards;

      // Passive hover/hold collection if a mote drifts into the active pointer brush
      if (ptr.visible) {
        evaluateSegment(ptr.x, ptr.y, ptr.x, ptr.y, ptr.dragging);
      }

      // Prune expired FX, wave banner & brush trail pips
      fxRef.current = fxRef.current.filter((f) => f.expiresAt > now);
      trailsRef.current = trailsRef.current.filter((tr) => tr.expiresAt > now);
      if (waveBannerRef.current && waveBannerRef.current.expiresAt <= now) {
        waveBannerRef.current = null;
      }

      setSnapshot({
        motes: motesRef.current.map((m) => ({
          id: m.id,
          kind: m.kind,
          value: m.value,
          ribbonId: m.ribbonId,
          ribbonOrder: m.ribbonOrder,
          x: m.x,
          y: m.y,
          age: m.age,
          life: m.life,
        })),
        hazards: hazardsRef.current.map((hz) => ({
          id: hz.id,
          x: hz.x,
          y: hz.y,
          age: hz.age,
          life: hz.life,
        })),
        fx: fxRef.current.slice(),
        flinching: now < flinchUntilRef.current,
        flinchKey: flinchKeyRef.current,
        gustActive,
        windBurst: now < windBurstUntilRef.current,
        waveBanner: waveBannerRef.current,
        brush: {
          visible: ptr.visible,
          x: ptr.x,
          y: ptr.y,
          fast: curSpeed > speedLimit * 0.92 || windStressRef.current >= 52,
        },
        trails: trailsRef.current.map((tr) => ({
          ...tr,
          alpha: clamp((tr.expiresAt - now) / 240, 0, 1),
        })),
      });

      raf = requestAnimationFrame(tick);
    };

    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [cfg, collectRadius, difficulty, evaluateSegment, finishTrial, perkActive, speedLimit, triggerStartledGust]);

  const toLocalPoint = (e) => {
    const rect = stageRef.current?.getBoundingClientRect();
    if (!rect) return null;
    stageSizeRef.current = { w: rect.width, h: rect.height };
    return {
      x: clamp(e.clientX - rect.left, 0, rect.width),
      y: clamp(e.clientY - rect.top, 0, rect.height),
    };
  };

  const pushBrushTrail = (x, y) => {
    const now = performance.now();
    if (now - lastTrailAtRef.current < 32) return;
    lastTrailAtRef.current = now;
    trailsRef.current.push({
      id: nextIdRef.current++,
      x,
      y,
      expiresAt: now + 240,
    });
    if (trailsRef.current.length > 6) trailsRef.current.shift();
  };

  const handlePointerDown = (e) => {
    if (doneRef.current) return;
    const pt = toLocalPoint(e);
    if (!pt) return;
    if (e.pointerType !== "mouse" && typeof e.currentTarget.setPointerCapture === "function") {
      try {
        e.currentTarget.setPointerCapture(e.pointerId);
      } catch {
        /* ignore synthetic events */
      }
    }

    // Penalize frantic cross-screen tap-spamming similarly to wild whipping
    const now = performance.now();
    if (lastTapRef.current.at > 0 && now - lastTapRef.current.at < 360) {
      const jump = Math.hypot(pt.x - lastTapRef.current.x, pt.y - lastTapRef.current.y);
      if (jump > 65) {
        frameMoveDistRef.current += jump * 0.65;
      }
    }
    lastTapRef.current = { at: now, x: pt.x, y: pt.y };

    pointerRef.current = {
      visible: true,
      dragging: true,
      x: pt.x,
      y: pt.y,
      lastX: pt.x,
      lastY: pt.y,
    };
    pushBrushTrail(pt.x, pt.y);
    evaluateSegment(pt.x, pt.y, pt.x, pt.y, true);
  };

  const handlePointerMove = (e) => {
    if (doneRef.current) return;
    const isMouse = e.pointerType === "mouse";
    if (!isMouse && !pointerRef.current.dragging) return;
    const pt = toLocalPoint(e);
    if (!pt) return;
    const hadPrev = pointerRef.current.visible;
    const prevX = hadPrev ? pointerRef.current.x : pt.x;
    const prevY = hadPrev ? pointerRef.current.y : pt.y;
    if (hadPrev) {
      frameMoveDistRef.current += Math.hypot(pt.x - prevX, pt.y - prevY);
    }
    pointerRef.current.visible = true;
    pointerRef.current.lastX = prevX;
    pointerRef.current.lastY = prevY;
    pointerRef.current.x = pt.x;
    pointerRef.current.y = pt.y;
    pushBrushTrail(pt.x, pt.y);
    evaluateSegment(prevX, prevY, pt.x, pt.y, true);
  };

  const handlePointerEnd = (e) => {
    pointerRef.current.dragging = false;
    if (e.type === "pointerleave" || e.pointerType !== "mouse") {
      pointerRef.current.visible = false;
    }
  };

  const handleKeyDown = (e) => {
    if (doneRef.current) return;
    if (e.key !== " " && e.key !== "Enter") return;
    e.preventDefault();
    const now = performance.now();
    if (now - lastKeySweepAtRef.current < KEY_SWEEP_COOLDOWN_MS) return;
    lastKeySweepAtRef.current = now;
    const target =
      motesRef.current.find((m) => m.kind === "ribbon") ||
      motesRef.current.find((m) => m.kind === "radiant") ||
      motesRef.current[0];
    if (target) {
      evaluateSegment(target.x, target.y, target.x, target.y, false);
    }
  };

  // Build SVG polylines connecting active beads of each 3-bead Golden Ribbon Trail
  const ribbonLines = [];
  const ribbonGroups = new Map();
  for (const m of snapshot.motes) {
    if (m.kind === "ribbon" && m.ribbonId != null) {
      let arr = ribbonGroups.get(m.ribbonId);
      if (!arr) {
        arr = [];
        ribbonGroups.set(m.ribbonId, arr);
      }
      arr.push(m);
    }
  }
  for (const [rid, arr] of ribbonGroups.entries()) {
    if (arr.length >= 2) {
      arr.sort((a, b) => a.ribbonOrder - b.ribbonOrder);
      ribbonLines.push({
        id: rid,
        points: arr.map((b) => `${b.x.toFixed(1)},${b.y.toFixed(1)}`).join(" "),
      });
    }
  }

  const progress = clamp(collected / cfg.target, 0, 1);
  const girlOpacity =
    phase === "win"
      ? 0.98
      : snapshot.flinching
        ? 0.36
        : Number((0.68 + progress * 0.24).toFixed(2));
  const roomDim =
    phase === "win"
      ? 0.14
      : snapshot.flinching
        ? 0.56
        : Number((0.32 - progress * 0.12).toFixed(2));
  const girlStyle = {
    filter: snapshot.flinching
      ? "brightness(0.76) saturate(0.78)"
      : `brightness(${(0.95 + progress * 0.24).toFixed(2)}) drop-shadow(0 0 ${Math.round(8 + progress * 16)}px rgba(255, 210, 63, ${(0.28 + progress * 0.48).toFixed(2)}))`,
  };
  const timeUrgent = timeLeft <= 4 && phase === "playing";
  const timeWarn = timeLeft <= 8 && !timeUrgent;
  const windDanger = windStress >= 68;
  const windWarn = windStress >= 36 && !windDanger;
  const waveInfo = WAVE_META[wave] || WAVE_META[1];

  return (
    <div className="dt-arena dt-arena--gold dt-gd-arena">
      <div className="dt-ga-hud">
        <span className="dt-pill is-good">
          <Sparkles size={13} aria-hidden="true" />
          <span>金粉</span>
          <strong className="dt-ga-pill-num">
            {collected} / {cfg.target} g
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

        <span className={"dt-pill" + (calm <= 1 ? " is-danger" : " is-warn")}>
          <span className="dt-ga-hearts" aria-hidden="true">
            {Array.from({ length: cfg.maxCalm }, (_, i) => (
              <Heart
                key={i}
                size={12}
                className={"dt-ga-heart " + (i < calm ? "is-full" : "is-lost")}
              />
            ))}
          </span>
          <span className="dt-ga-pill-num">
            安稳 {calm} / {cfg.maxCalm}
          </span>
        </span>

        {combo >= 3 && (
          <span className="dt-pill dt-ga-pill-combo">
            <Flame size={13} aria-hidden="true" />
            <span className="dt-ga-pill-num">✦ 连拾 x{combo}</span>
          </span>
        )}

        {perkActive && (
          <span className="dt-pill dt-ga-pill-perk">
            <span>✦ 香气引力</span>
          </span>
        )}
      </div>

      {/* Gentle Brush Gauge (轻柔风速计 / 惊风度) + Active Wave Badge */}
      <div
        className={
          "dt-gd-wind-bar" +
          (windDanger ? " is-danger" : windWarn ? " is-warn" : "")
        }
        aria-label={`惊风度 ${windStress}%，当前 ${waveInfo.short}`}
      >
        <span className="dt-gd-wind-label">
          <Wind size={13} aria-hidden="true" />
          <span>{windDanger ? "惊风预警!" : "惊风度"}</span>
        </span>
        <div className="dt-gd-wind-track" aria-hidden="true">
          <div
            className={
              "dt-gd-wind-fill" +
              (windDanger ? " is-danger" : windWarn ? " is-warn" : "")
            }
            style={{ transform: `scaleX(${clamp(windStress / 100, 0.02, 1).toFixed(3)})` }}
          />
        </div>
        <span className={"dt-gd-wave-chip is-w" + wave}>{waveInfo.short}</span>
      </div>

      <div
        ref={stageRef}
        className={
          "dt-gd-stage" +
          (perkActive ? " has-perk" : "") +
          (snapshot.flinching ? " is-flinch" : "") +
          (snapshot.gustActive ? " is-gust" : "") +
          (snapshot.windBurst ? " is-wind-burst" : "") +
          (phase === "win" ? " is-win" : "")
        }
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerEnd}
        onPointerCancel={handlePointerEnd}
        onPointerLeave={handlePointerEnd}
        onKeyDown={handleKeyDown}
        role="application"
        tabIndex={0}
        aria-label="拾光收集金粉交互舞台：轻柔滑过金粉与三珠金带，避开暗红波纹并避免过急挥动"
      >
        <TrialSceneBackdrop
          cardId="046"
          showMid={true}
          midOpacity={girlOpacity}
          showNear={true}
          nearOpacity={0.62}
          dim={roomDim}
          farClassName="dt-gd-far-room"
          midClassName={
            "dt-gd-girl-mid" +
            (snapshot.flinching ? " is-flinch" : "") +
            (phase === "win" ? " is-win" : "")
          }
          midStyle={girlStyle}
          nearClassName="dt-gd-near-ribbons"
        />

        <div
          className="dt-gd-sunbeam"
          style={{
            opacity: snapshot.flinching ? 0.16 : Number((0.45 + progress * 0.55).toFixed(2)),
          }}
          aria-hidden="true"
        />

        {perkActive && <div className="dt-gd-perk-aura" aria-hidden="true" />}

        {snapshot.waveBanner && (
          <div
            key={snapshot.waveBanner.id}
            className={"dt-gd-wave-banner is-w" + snapshot.waveBanner.wave}
            aria-hidden="true"
          >
            <Sparkles size={13} />
            <span>{snapshot.waveBanner.text}</span>
          </div>
        )}

        {snapshot.gustActive && (
          <>
            <div className="dt-gd-gust-streaks" aria-hidden="true" />
            {!snapshot.waveBanner && (
              <div className="dt-gd-gust-banner" aria-hidden="true">
                <Wind size={13} />
                <span>疾风金尘 · 顺风轻扫！</span>
              </div>
            )}
          </>
        )}

        <div className="dt-gd-layer" aria-hidden="true">
          {/* Glowing silk connector behind active 3-bead Golden Ribbon Trails */}
          {ribbonLines.length > 0 && (
            <svg className="dt-gd-ribbon-svg" aria-hidden="true">
              {ribbonLines.map((rl) => (
                <polyline
                  key={rl.id}
                  points={rl.points}
                  fill="none"
                  className="dt-gd-ribbon-path"
                />
              ))}
            </svg>
          )}

          {snapshot.motes.map((m) => {
            const appear = clamp(m.age / 0.24, 0, 1);
            const remain = m.life - m.age;
            const fade = clamp(remain / 0.65, 0, 1);
            const scale = (0.45 + appear * 0.55) * (0.76 + fade * 0.24);
            const fading = remain < 1.1;
            const isRibbon = m.kind === "ribbon";
            return (
              <div
                key={m.id}
                className={
                  "dt-gd-mote" +
                  (m.kind === "radiant" ? " is-radiant" : "") +
                  (isRibbon ? " is-ribbon" : "") +
                  (fading ? " is-fading" : "")
                }
                style={{
                  transform: `translate3d(${m.x.toFixed(1)}px, ${m.y.toFixed(1)}px, 0) scale(${scale.toFixed(3)})`,
                  opacity: Number((appear * fade).toFixed(2)),
                }}
              >
                <span className="dt-gd-mote-halo" />
                {(m.kind === "radiant" || isRibbon) && <span className="dt-gd-mote-ring" />}
                <span className="dt-gd-mote-core">
                  {isRibbon ? (
                    <span className="dt-gd-ribbon-num">{m.ribbonOrder}</span>
                  ) : (
                    <span className="dt-gd-mote-star" />
                  )}
                </span>
                {m.kind === "radiant" && <span className="dt-gd-mote-tag">+2g</span>}
                {isRibbon && m.ribbonOrder === 3 && (
                  <span className="dt-gd-mote-tag is-ribbon-tag">+3g</span>
                )}
              </div>
            );
          })}

          {snapshot.hazards.map((hz) => {
            const forming = hz.age < HAZARD_FORM_SEC;
            const appear = clamp(hz.age / 0.28, 0, 1);
            const fade = clamp((hz.life - hz.age) / 0.55, 0, 1);
            return (
              <div
                key={hz.id}
                className={"dt-gd-hazard" + (forming ? " is-forming" : "")}
                style={{
                  transform: `translate3d(${hz.x.toFixed(1)}px, ${hz.y.toFixed(1)}px, 0) scale(${(0.7 + appear * 0.3).toFixed(3)})`,
                  opacity: Number((appear * fade).toFixed(2)),
                }}
              >
                <span className="dt-gd-hazard-wave" />
                <span className="dt-gd-hazard-core">!</span>
              </div>
            );
          })}
        </div>

        {/* Golden brush trail & magnetic collect halo */}
        {snapshot.trails.map((tr) => (
          <span
            key={tr.id}
            className="dt-gd-brush-trail"
            aria-hidden="true"
            style={{
              transform: `translate3d(${tr.x.toFixed(1)}px, ${tr.y.toFixed(1)}px, 0) scale(${(0.45 + tr.alpha * 0.7).toFixed(2)})`,
              opacity: Number((tr.alpha * 0.72).toFixed(2)),
            }}
          />
        ))}

        {snapshot.brush.visible && (
          <div
            className={
              "dt-gd-brush" +
              (perkActive ? " has-perk" : "") +
              (snapshot.brush.fast ? " is-fast" : "")
            }
            aria-hidden="true"
            style={{
              width: `${collectRadius * 2}px`,
              height: `${collectRadius * 2}px`,
              marginLeft: `${-collectRadius}px`,
              marginTop: `${-collectRadius}px`,
              transform: `translate3d(${snapshot.brush.x.toFixed(1)}px, ${snapshot.brush.y.toFixed(1)}px, 0)`,
            }}
          />
        )}

        {/* Floating popups & sparkle burst rings */}
        <div className="dt-gd-fx-layer" aria-hidden="true">
          {snapshot.fx.map((item) => {
            const popX = clamp(item.x, 48, Math.max(48, stageSizeRef.current.w - 48));
            const popY = clamp(item.y, 32, Math.max(32, stageSizeRef.current.h - 24));
            return (
              <React.Fragment key={item.id}>
                <span
                  className={"dt-gd-burst is-" + item.kind}
                  style={{
                    left: `${item.x.toFixed(1)}px`,
                    top: `${item.y.toFixed(1)}px`,
                  }}
                />
                <span
                  className={"dt-gd-popup is-" + item.kind}
                  style={{
                    left: `${popX.toFixed(1)}px`,
                    top: `${popY.toFixed(1)}px`,
                  }}
                >
                  {item.label}
                </span>
              </React.Fragment>
            );
          })}
        </div>

        {snapshot.flinching && (
          <div key={snapshot.flinchKey} className="dt-gd-flinch-flash" aria-hidden="true" />
        )}

        <span className={"dt-gd-stage-cue" + (windDanger ? " is-warn" : "")}>
          {phase === "win"
            ? "✦ 金粉满钵 · 试炼完成！"
            : snapshot.flinching
              ? "惊动屋主！放缓手势并绕开波纹"
              : windDanger
                ? "手势过急！放慢滑行稳住轻风"
                : waveInfo.cue}
        </span>

        <div className="dt-ga-meter-track" aria-hidden="true">
          <div
            className="dt-ga-meter-fill dt-gd-meter-fill"
            style={{ transform: `scaleX(${progress.toFixed(3)})` }}
          />
        </div>
      </div>

      <p className="dt-feedback" aria-live="polite">
        {feedback}
      </p>
    </div>
  );
}
