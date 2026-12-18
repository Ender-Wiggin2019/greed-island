import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Clock, Gem, Layers, Search, Shield, Sparkles } from "lucide-react";
import { TrialArtSprite, TrialSceneBackdrop } from "../TrialSceneBackdrop";
import {
  playBubbleMistake,
  playClick,
  playDialClick,
  playGainMaterialize,
  playResonance,
} from "../../../utils/sound";
import "../../../styles/trials-group-c.css";

/* ============================================================================
 * 077 召唤美的绿宝石 · 三层透晶雕琢 — 3-Layer Loupe Excavation Mini-Game
 *
 * Layered over the real 077 parallax crystal cavern (`far` + `near`) and
 * centered `077-mid.webp` Sunburst Emerald Hero.
 * Features:
 *   - 3 progressive excavation layers: 粗岩表皮 -> 翡翠晶脉 -> 净晶核心
 *   - 2-hit Armored Obsidian Veins (顽固黑晶 ×2) on Layer 2–3 that fracture
 *     and scurry on first strike before shattering on second strike
 *   - 3-Strike Anti-Mash Crack Meter: blind clicks on empty rock chip integrity
 * ============================================================================ */

const LAYER_META = [
  {
    id: 1,
    name: "第一层 · 粗岩表皮",
    short: "一层 · 粗岩",
    bannerSub: "剥离外层粗岩杂质",
  },
  {
    id: 2,
    name: "第二层 · 翡翠晶脉",
    short: "二层 · 晶脉",
    bannerSub: "顽固黑晶 (×2) 现身 · 先破甲再粉碎！",
  },
  {
    id: 3,
    name: "第三层 · 净晶核心",
    short: "三层 · 净核",
    bannerSub: "直抵净晶核心 · 护住金翠星核！",
  },
];

const STAGE_CFG = {
  1: {
    timeLimitSec: 36,
    maxShields: 3,
    baseRadius: 68,
    layerImpurities: [3, 4, 4], // 11 total
    layerArmored: [0, 1, 2],
    layerDecoys: [3, 4, 5],
    driftSpeed: 0,
    coreDrift: 0,
  },
  2: {
    timeLimitSec: 34,
    maxShields: 3,
    baseRadius: 58,
    layerImpurities: [4, 5, 5], // 14 total
    layerArmored: [0, 2, 3],
    layerDecoys: [4, 5, 6],
    driftSpeed: 0.044,
    coreDrift: 0.018,
  },
  3: {
    timeLimitSec: 32,
    maxShields: 2,
    baseRadius: 50,
    layerImpurities: [5, 6, 7], // 18 total
    layerArmored: [0, 3, 5],
    layerDecoys: [5, 6, 7],
    driftSpeed: 0.08,
    coreDrift: 0.038,
  },
};

const INITIAL_NODE_STYLE = { opacity: 0 };

function pickStageCfg(difficulty) {
  if (difficulty >= 3) return STAGE_CFG[3];
  if (difficulty === 2) return STAGE_CFG[2];
  return STAGE_CFG[1];
}

function clamp(v, lo, hi) {
  return Math.max(lo, Math.min(hi, v));
}

function randomBetween(lo, hi) {
  return lo + Math.random() * (hi - lo);
}

/**
 * Generates non-overlapping normalized coordinates inside the gem stage,
 * keeping nodes cleanly above the bottom legend strip (ny <= 0.79).
 */
function pickFreeSpot(existing, minDistNorm, { nearCenter = false, avoidNorm = null } = {}) {
  for (let attempt = 0; attempt < 64; attempt += 1) {
    let nx;
    let ny;
    if (nearCenter) {
      const ang = randomBetween(0, Math.PI * 2);
      const rad = randomBetween(0.04, 0.13);
      nx = clamp(0.5 + Math.cos(ang) * rad, 0.24, 0.76);
      ny = clamp(0.48 + Math.sin(ang) * rad * 1.12, 0.24, 0.72);
    } else if (attempt < 42) {
      nx = randomBetween(0.15, 0.85);
      ny = randomBetween(0.16, 0.78);
    } else {
      nx = randomBetween(0.12, 0.88);
      ny = randomBetween(0.14, 0.79);
    }

    if (avoidNorm) {
      const da = Math.hypot((nx - avoidNorm.x) * 1.65, ny - avoidNorm.y);
      if (da < 0.23 && attempt < 48) continue;
    }

    let ok = true;
    for (const node of existing) {
      if (!node.alive) continue;
      const dist = Math.hypot((nx - node.nx) * 1.75, ny - node.ny);
      if (dist < minDistNorm) {
        ok = false;
        break;
      }
    }
    if (ok) return { nx, ny };
  }
  return {
    nx: randomBetween(0.15, 0.85),
    ny: randomBetween(0.16, 0.78),
  };
}

function createDriftVelocity(kind, cfg) {
  const speed = kind === "impurity" ? cfg.driftSpeed : cfg.coreDrift;
  if (speed <= 0) return { vx: 0, vy: 0 };
  const angle = randomBetween(0, Math.PI * 2);
  return {
    vx: Math.cos(angle) * speed * 0.72,
    vy: Math.sin(angle) * speed,
  };
}

function buildLayerNodes(layerIdx, cfg, nextIdRef, { nearCenterFirst = false, avoidNorm = null } = {}) {
  const nodes = [];
  const impCount = cfg.layerImpurities[layerIdx] ?? 4;
  const armorCount = Math.min(impCount, cfg.layerArmored[layerIdx] ?? 0);
  const decoyCount = cfg.layerDecoys[layerIdx] ?? 4;
  const totalCount = impCount + decoyCount;
  const minSep = totalCount >= 13 ? 0.135 : totalCount >= 10 ? 0.15 : 0.17;

  // Spawn impurities (armored obsidian veins on Layer 2 & 3)
  for (let i = 0; i < impCount; i += 1) {
    const armored = i >= impCount - armorCount;
    const spot = pickFreeSpot(nodes, minSep, {
      nearCenter: nearCenterFirst && i === 0,
      avoidNorm: nearCenterFirst && i === 0 ? null : avoidNorm,
    });
    const vel = createDriftVelocity("impurity", cfg);
    nodes.push({
      id: nextIdRef.current++,
      kind: "impurity",
      armored,
      hp: armored ? 2 : 1,
      maxHp: armored ? 2 : 1,
      nx: spot.nx,
      ny: spot.ny,
      vx: vel.vx,
      vy: vel.vy,
      scurryVx: 0,
      scurryVy: 0,
      scurryUntil: 0,
      phase: randomBetween(0, Math.PI * 2),
      alive: true,
      cooldownUntil: 0,
      hitLockUntil: 0,
    });
  }

  // Spawn pure-jade core decoys (always avoid spawning right under the player's loupe)
  for (let i = 0; i < decoyCount; i += 1) {
    const spot = pickFreeSpot(nodes, minSep, { nearCenter: false, avoidNorm });
    const vel = createDriftVelocity("core", cfg);
    nodes.push({
      id: nextIdRef.current++,
      kind: "core",
      armored: false,
      hp: 1,
      maxHp: 1,
      nx: spot.nx,
      ny: spot.ny,
      vx: vel.vx,
      vy: vel.vy,
      scurryVx: 0,
      scurryVy: 0,
      scurryUntil: 0,
      phase: randomBetween(0, Math.PI * 2),
      alive: true,
      cooldownUntil: 0,
      hitLockUntil: 0,
    });
  }

  return nodes;
}

export default function GemLoupeGame({ difficulty = 1, perkActive = false, onWin, onFail }) {
  const cfg = useMemo(() => pickStageCfg(difficulty), [difficulty]);
  const totalTarget = useMemo(
    () => cfg.layerImpurities.reduce((sum, n) => sum + n, 0),
    [cfg.layerImpurities],
  );
  const LOUPE_RADIUS = Math.round(cfg.baseRadius * (perkActive ? 1.24 : 1));
  const TIME_LIMIT_SEC = cfg.timeLimitSec;
  const MAX_SHIELDS = cfg.maxShields;

  const [layerIdx, setLayerIdx] = useState(0); // 0, 1, 2
  const [layerCleared, setLayerCleared] = useState(0);
  const [extracted, setExtracted] = useState(0);
  const [shields, setShields] = useState(MAX_SHIELDS);
  const [crackStrikes, setCrackStrikes] = useState(0); // 0..2, 3rd chips a crystal shield
  const [tenthsLeft, setTenthsLeft] = useState(TIME_LIMIT_SEC * 10);
  const [combo, setCombo] = useState(0);
  const [phase, setPhase] = useState("playing"); // playing | victory | defeat
  const [feedback, setFeedback] = useState(
    perkActive
      ? "解析镜已增幅 · 逐层剥离三层原石杂质，切莫空凿空岩或误伤金翠星核！"
      : "移动念视透晶镜逐层雕琢三层矿脉！先锁定杂质再落凿，空凿 3 次会震裂晶盾！",
  );
  const [renderNodes, setRenderNodes] = useState([]);
  const [bursts, setBursts] = useState([]);
  const [layerBanner, setLayerBanner] = useState(null);
  const [gemPulsing, setGemPulsing] = useState(false);
  const [shaking, setShaking] = useState(false);
  const [loupeLockKind, setLoupeLockKind] = useState("none"); // none | impurity | armored

  const stageRef = useRef(null);
  const loupeElRef = useRef(null);
  const spotlightElRef = useRef(null);
  const nodeElsRef = useRef(new Map());

  const stageSizeRef = useRef({ w: 500, h: 275 });
  const loupePosRef = useRef({ x: 250, y: 137.5 });
  const nodesRef = useRef([]);
  const nextIdRef = useRef(1);
  const layerIdxRef = useRef(0);
  const layerClearedRef = useRef(0);
  const extractedRef = useRef(0);
  const shieldsRef = useRef(MAX_SHIELDS);
  const crackStrikesRef = useRef(0);
  const comboRef = useRef(0);
  const lastHitAtRef = useRef(0);
  const postHitGraceUntilRef = useRef(0);
  const layerGraceUntilRef = useRef(0);
  const lockedKindRef = useRef("none");
  const doneRef = useRef(false);
  const timeoutsRef = useRef(new Set());
  const onWinRef = useRef(onWin);
  const onFailRef = useRef(onFail);
  onWinRef.current = onWin;
  onFailRef.current = onFail;

  const scheduleTimeout = useCallback((fn, ms) => {
    const id = window.setTimeout(() => {
      timeoutsRef.current.delete(id);
      fn();
    }, ms);
    timeoutsRef.current.add(id);
    return id;
  }, []);

  const addBurst = useCallback(
    (x, y, kind, label = "") => {
      const id = nextIdRef.current++;
      setBursts((prev) => [...prev.slice(-8), { id, x, y, kind, label }]);
      scheduleTimeout(() => {
        setBursts((prev) => prev.filter((b) => b.id !== id));
      }, 680);
    },
    [scheduleTimeout],
  );

  const commitRenderNodes = useCallback(() => {
    const alive = nodesRef.current.filter((n) => n.alive);
    nodesRef.current = alive;
    setRenderNodes(
      alive.map((n) => ({
        id: n.id,
        kind: n.kind,
        armored: n.armored,
        hp: n.hp,
        maxHp: n.maxHp,
      })),
    );
  }, []);

  // Initialize Layer 1 nodes cleanly on mount / difficulty change
  useEffect(() => {
    doneRef.current = false;
    layerIdxRef.current = 0;
    layerClearedRef.current = 0;
    extractedRef.current = 0;
    shieldsRef.current = MAX_SHIELDS;
    crackStrikesRef.current = 0;
    comboRef.current = 0;
    lastHitAtRef.current = 0;
    postHitGraceUntilRef.current = 0;
    layerGraceUntilRef.current = 0;
    lockedKindRef.current = "none";

    setLayerIdx(0);
    setLayerCleared(0);
    setExtracted(0);
    setShields(MAX_SHIELDS);
    setCrackStrikes(0);
    setTenthsLeft(TIME_LIMIT_SEC * 10);
    setCombo(0);
    setPhase("playing");
    setLoupeLockKind("none");
    setLayerBanner(null);

    const initial = buildLayerNodes(0, cfg, nextIdRef, { nearCenterFirst: true });
    nodesRef.current = initial;
    setRenderNodes(
      initial.map((n) => ({
        id: n.id,
        kind: n.kind,
        armored: n.armored,
        hp: n.hp,
        maxHp: n.maxHp,
      })),
    );

    return () => {
      timeoutsRef.current.forEach((id) => window.clearTimeout(id));
      timeoutsRef.current.clear();
    };
  }, [MAX_SHIELDS, TIME_LIMIT_SEC, cfg]);

  // Keep stage dimensions in sync cleanly
  useEffect(() => {
    const el = stageRef.current;
    if (!el) return undefined;

    const measure = () => {
      const rect = el.getBoundingClientRect();
      if (rect.width > 0 && rect.height > 0) {
        const prev = stageSizeRef.current;
        const relX = prev.w > 0 ? loupePosRef.current.x / prev.w : 0.5;
        const relY = prev.h > 0 ? loupePosRef.current.y / prev.h : 0.5;
        stageSizeRef.current = { w: rect.width, h: rect.height };
        loupePosRef.current = {
          x: clamp(relX * rect.width, 20, rect.width - 20),
          y: clamp(relY * rect.height, 20, rect.height - 20),
        };
      }
    };

    measure();
    let ro = null;
    if (typeof ResizeObserver !== "undefined") {
      ro = new ResizeObserver(measure);
      ro.observe(el);
    } else {
      window.addEventListener("resize", measure);
    }
    return () => {
      if (ro) ro.disconnect();
      else window.removeEventListener("resize", measure);
    };
  }, []);

  // Main 60fps RAF loop: timer, drift + armored scurry physics, loupe lens & X-ray visibility
  useEffect(() => {
    let raf = 0;
    const startAt = performance.now();
    const deadline = startAt + TIME_LIMIT_SEC * 1000;
    let last = startAt;
    let lastTenths = TIME_LIMIT_SEC * 10;

    const tick = (now) => {
      if (doneRef.current) return;

      const dt = Math.min(0.05, Math.max(0.001, (now - last) / 1000));
      last = now;

      // Countdown update (10Hz state updates)
      const remMs = Math.max(0, deadline - now);
      const nextTenths = Math.ceil(remMs / 100);
      if (nextTenths !== lastTenths) {
        lastTenths = nextTenths;
        setTenthsLeft(nextTenths);
      }
      if (remMs <= 0) {
        doneRef.current = true;
        setPhase("defeat");
        setFeedback("时限已至，晶矿重新闭合——稳住透晶节奏再来雕琢三层原石！");
        playBubbleMistake();
        scheduleTimeout(() => onFailRef.current?.(), 240);
        return;
      }

      const { w, h } = stageSizeRef.current;
      const lx = loupePosRef.current.x;
      const ly = loupePosRef.current.y;

      // Position loupe ring & X-ray spotlight via GPU transform
      if (loupeElRef.current) {
        loupeElRef.current.style.transform = `translate3d(${lx.toFixed(1)}px, ${ly.toFixed(1)}px, 0)`;
      }
      if (spotlightElRef.current) {
        spotlightElRef.current.style.setProperty("--lx", `${lx.toFixed(1)}px`);
        spotlightElRef.current.style.setProperty("--ly", `${ly.toFixed(1)}px`);
      }

      let foundLockKind = "none";
      const nodes = nodesRef.current;
      const driftActive = cfg.driftSpeed > 0;
      const sepMin = nodes.length >= 12 ? 0.128 : 0.142;

      for (let i = 0; i < nodes.length; i += 1) {
        const node = nodes[i];
        const dom = nodeElsRef.current.get(node.id);
        if (!node.alive) {
          if (dom) dom.style.opacity = "0";
          continue;
        }

        const scurrying = node.scurryUntil > now;

        // Drift physics (Stage 2 & 3) + Scurry evasion (fractured Armored Obsidian Veins on any stage)
        if (driftActive || scurrying) {
          let dxNorm = 0;
          let dyNorm = 0;

          if (driftActive) {
            const wobble = Math.sin(now * 0.0018 + node.phase) * 0.011;
            dxNorm += (node.vx + wobble * (node.kind === "impurity" ? 1 : 0.4)) * dt;
            dyNorm += node.vy * dt;
          }

          if (scurrying) {
            const scurryT = clamp((node.scurryUntil - now) / 440, 0, 1);
            dxNorm += node.scurryVx * scurryT * dt;
            dyNorm += node.scurryVy * scurryT * dt;
          }

          node.nx += dxNorm;
          node.ny += dyNorm;

          if (node.nx < 0.13) {
            node.nx = 0.13;
            node.vx = Math.abs(node.vx);
            node.scurryVx = Math.abs(node.scurryVx);
          } else if (node.nx > 0.87) {
            node.nx = 0.87;
            node.vx = -Math.abs(node.vx);
            node.scurryVx = -Math.abs(node.scurryVx);
          }
          if (node.ny < 0.15) {
            node.ny = 0.15;
            node.vy = Math.abs(node.vy);
            node.scurryVy = Math.abs(node.scurryVy);
          } else if (node.ny > 0.79) {
            node.ny = 0.79;
            node.vy = -Math.abs(node.vy);
            node.scurryVy = -Math.abs(node.scurryVy);
          }

          // Soft pairwise separation so moving/scurrying nodes never stack
          for (let j = i + 1; j < nodes.length; j += 1) {
            const other = nodes[j];
            if (!other.alive) continue;
            const dx = (node.nx - other.nx) * 1.75;
            const dy = node.ny - other.ny;
            const dist = Math.hypot(dx, dy);
            if (dist > 0.001 && dist < sepMin) {
              const push = (sepMin - dist) * dt * 1.75;
              const ux = dx / dist;
              const uy = dy / dist;
              node.nx = clamp(node.nx + (ux * push) / 1.75, 0.13, 0.87);
              node.ny = clamp(node.ny + uy * push, 0.15, 0.79);
              other.nx = clamp(other.nx - (ux * push) / 1.75, 0.13, 0.87);
              other.ny = clamp(other.ny - uy * push, 0.15, 0.79);
            }
          }
        }

        const px = node.nx * w;
        const py = node.ny * h;
        const distPx = Math.hypot(px - lx, py - ly);

        // Compute smooth X-Ray reveal opacity
        let opacity = 0;
        let revealed = false;
        let isGlint = false;
        const innerR = LOUPE_RADIUS * 0.78;
        const outerR = LOUPE_RADIUS * 1.14;

        if (distPx <= innerR) {
          opacity = 1;
          revealed = true;
        } else if (distPx < outerR) {
          const t = (distPx - innerR) / (outerR - innerR);
          opacity = Math.pow(1 - t, 1.75);
          revealed = opacity > 0.18;
        } else if (perkActive && node.kind === "impurity") {
          const glintRange = LOUPE_RADIUS * 2.3;
          const pulse = 0.65 + 0.35 * Math.sin(now * 0.006 + node.phase);
          if (distPx < glintRange) {
            const falloff = 1 - (distPx - outerR) / (glintRange - outerR);
            opacity = (0.15 + falloff * 0.24) * pulse;
            isGlint = true;
          } else {
            opacity = 0.13 * pulse;
            isGlint = true;
          }
        }

        if (revealed && node.kind === "impurity") {
          if (node.armored && node.hp >= 2) {
            foundLockKind = "armored";
          } else if (foundLockKind !== "armored") {
            foundLockKind = "impurity";
          }
        }

        if (dom) {
          const scale = revealed
            ? 0.94 + Math.min(1, opacity) * 0.1
            : isGlint
              ? 0.76
              : 0.7;
          dom.style.transform = `translate3d(${px.toFixed(1)}px, ${py.toFixed(1)}px, 0) scale(${scale.toFixed(3)})`;
          dom.style.opacity = opacity.toFixed(3);
          dom.dataset.revealed = revealed ? "1" : "0";
          dom.dataset.glint = isGlint ? "1" : "0";
        }
      }

      if (foundLockKind !== lockedKindRef.current) {
        lockedKindRef.current = foundLockKind;
        setLoupeLockKind(foundLockKind);
      }

      raf = requestAnimationFrame(tick);
    };

    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [LOUPE_RADIUS, TIME_LIMIT_SEC, cfg.driftSpeed, perkActive, scheduleTimeout]);

  const advanceToNextLayer = useCallback(
    (nextLayerIdx) => {
      const { w, h } = stageSizeRef.current;
      const avoidNorm = {
        x: loupePosRef.current.x / Math.max(1, w),
        y: loupePosRef.current.y / Math.max(1, h),
      };
      layerIdxRef.current = nextLayerIdx;
      layerClearedRef.current = 0;
      layerGraceUntilRef.current = performance.now() + 620;
      setLayerIdx(nextLayerIdx);
      setLayerCleared(0);

      const meta = LAYER_META[nextLayerIdx];
      const bannerId = nextIdRef.current++;
      setLayerBanner({ id: bannerId, name: meta.name, sub: meta.bannerSub, layer: meta.id });
      scheduleTimeout(() => {
        setLayerBanner((cur) => (cur && cur.id === bannerId ? null : cur));
      }, 1650);

      playResonance(true);
      setGemPulsing(true);
      scheduleTimeout(() => setGemPulsing(false), 320);

      const freshNodes = buildLayerNodes(nextLayerIdx, cfg, nextIdRef, {
        nearCenterFirst: false,
        avoidNorm,
      });
      nodesRef.current = freshNodes;
      setRenderNodes(
        freshNodes.map((n) => ({
          id: n.id,
          kind: n.kind,
          armored: n.armored,
          hp: n.hp,
          maxHp: n.maxHp,
        })),
      );
      setFeedback(`✦ 破开矿层进入【${meta.name}】！${meta.bannerSub}`);
    },
    [cfg, scheduleTimeout],
  );

  const chiselAt = useCallback(
    (px, py, checkLoupeX, checkLoupeY, allowBlindPenalty) => {
      if (doneRef.current) return "ignored";
      const { w, h } = stageSizeRef.current;
      const now = performance.now();
      const revealLimit = LOUPE_RADIUS * 1.18;

      let bestImpurity = null;
      let bestImpurityDist = 36;
      let hitLockedImpurity = false;
      let bestCore = null;
      let bestCoreDist = 25;

      for (const node of nodesRef.current) {
        if (!node.alive) continue;
        const nxPx = node.nx * w;
        const nyPx = node.ny * h;
        const distToLoupe = Math.hypot(nxPx - checkLoupeX, nyPx - checkLoupeY);
        if (distToLoupe > revealLimit) continue;

        const distToClick = Math.hypot(nxPx - px, nyPx - py);
        if (node.kind === "impurity" && distToClick <= bestImpurityDist) {
          if (now < node.hitLockUntil) {
            hitLockedImpurity = true;
            continue;
          }
          bestImpurity = node;
          bestImpurityDist = distToClick;
        } else if (
          node.kind === "core" &&
          now >= node.cooldownUntil &&
          distToClick <= bestCoreDist
        ) {
          bestCore = node;
          bestCoreDist = distToClick;
        }
      }

      // 1. Prioritize striking an impurity (Armored 2-hit fracture OR clean shatter)
      if (bestImpurity) {
        const nxPx = bestImpurity.nx * w;
        const nyPx = bestImpurity.ny * h;
        postHitGraceUntilRef.current = now + 160;

        // First strike on a 2-hit Armored Obsidian Vein: crack armor + scurry slightly!
        if (bestImpurity.hp > 1) {
          bestImpurity.hp -= 1;
          bestImpurity.hitLockUntil = now + 150;

          // Scurry away from click while nudging inward so it never traps against a border
          const awayX = nxPx - px;
          const awayY = nyPx - py;
          const toCenterX = 0.5 - bestImpurity.nx;
          const toCenterY = 0.48 - bestImpurity.ny;
          const baseAng =
            Math.hypot(awayX, awayY) > 6
              ? Math.atan2(awayY, awayX)
              : Math.atan2(toCenterY, toCenterX) + randomBetween(-0.6, 0.6);
          const inwardBias = Math.atan2(toCenterY, toCenterX);
          const mixAng =
            bestImpurity.nx < 0.22 || bestImpurity.nx > 0.78 || bestImpurity.ny < 0.22 || bestImpurity.ny > 0.7
              ? inwardBias + randomBetween(-0.55, 0.55)
              : baseAng + randomBetween(-0.45, 0.45);

          bestImpurity.scurryVx = Math.cos(mixAng) * 0.27;
          bestImpurity.scurryVy = Math.sin(mixAng) * 0.38;
          bestImpurity.scurryUntil = now + 440;

          playDialClick();
          playClick();
          addBurst(nxPx, nyPx, "armor", "破甲! 追踪再凿");
          setFeedback("击碎顽固黑晶护甲！黑晶受惊移位，跟上再凿一次彻底粉碎！");
          commitRenderNodes();
          return "armor";
        }

        // Clean shatter (1-hit normal impurity OR 2nd hit on cracked obsidian vein)
        bestImpurity.alive = false;
        const nextExtracted = extractedRef.current + 1;
        extractedRef.current = nextExtracted;
        setExtracted(nextExtracted);

        const nextLayerCleared = layerClearedRef.current + 1;
        layerClearedRef.current = nextLayerCleared;
        setLayerCleared(nextLayerCleared);

        setGemPulsing(true);
        scheduleTimeout(() => setGemPulsing(false), 260);

        const nextCombo = now - lastHitAtRef.current < 2100 ? comboRef.current + 1 : 1;
        lastHitAtRef.current = now;
        comboRef.current = nextCombo;
        setCombo(nextCombo);

        const layerGoal = cfg.layerImpurities[layerIdxRef.current];
        addBurst(
          nxPx,
          nyPx,
          "shatter",
          bestImpurity.armored
            ? "✦ 黑晶粉碎!"
            : nextCombo >= 3
              ? `连凿 x${nextCombo}`
              : `剔瑕 ${nextExtracted}/${totalTarget}`,
        );

        // Check full 3-layer victory
        if (nextExtracted >= totalTarget) {
          doneRef.current = true;
          commitRenderNodes();
          setPhase("victory");
          setFeedback("三层矿脉尽数剔净，召唤美的绿宝石绽放无瑕翠光！");
          playGainMaterialize();
          scheduleTimeout(() => onWinRef.current?.(), 360);
          return "hit";
        }

        // Check layer breakthrough (Layer 1 -> Layer 2 -> Layer 3)
        if (nextLayerCleared >= layerGoal && layerIdxRef.current < LAYER_META.length - 1) {
          advanceToNextLayer(layerIdxRef.current + 1);
          return "layer";
        }

        if (nextCombo >= 3) playResonance(false);
        else playDialClick();
        const remInLayer = layerGoal - nextLayerCleared;
        setFeedback(
          bestImpurity.armored
            ? `顽固黑晶彻底粉碎！本层还剩 ${remInLayer} 处杂质`
            : nextCombo >= 3
              ? `行云流水 ${nextCombo} 连凿！本层还剩 ${remInLayer} 处杂质`
              : `精准剔除杂质！本层还剩 ${remInLayer} 处`,
        );
        commitRenderNodes();
        return "hit";
      }

      if (hitLockedImpurity) return "ignored";

      // 2. Struck a Pure-Jade Core Decoy -> immediate -1 crystal shield
      if (bestCore) {
        bestCore.cooldownUntil = now + 650;
        const nxPx = bestCore.nx * w;
        const nyPx = bestCore.ny * h;
        comboRef.current = 0;
        setCombo(0);
        const nextShields = shieldsRef.current - 1;
        shieldsRef.current = nextShields;
        setShields(nextShields);
        setShaking(true);
        scheduleTimeout(() => setShaking(false), 320);
        addBurst(nxPx, nyPx, "crack", "误触纯晶 -1盾!");
        playBubbleMistake();

        if (nextShields <= 0) {
          doneRef.current = true;
          setPhase("defeat");
          setFeedback("纯晶核心受震裂开——收住手劲，切莫误伤金翠星核！");
          scheduleTimeout(() => onFailRef.current?.(), 260);
        } else {
          setFeedback(`当心！金翠星芒是纯晶核心不可凿击（剩余晶盾 ${nextShields}/${MAX_SHIELDS}）`);
        }
        return "core";
      }

      // 3. Anti-Mash Rule: Clicking empty rock inside the lens chips the 3-strike Crack Meter!
      if (
        allowBlindPenalty &&
        now >= postHitGraceUntilRef.current &&
        now >= layerGraceUntilRef.current
      ) {
        comboRef.current = 0;
        setCombo(0);
        playBubbleMistake();
        const nextStrikes = crackStrikesRef.current + 1;

        if (nextStrikes >= 3) {
          crackStrikesRef.current = 0;
          setCrackStrikes(0);
          const nextShields = shieldsRef.current - 1;
          shieldsRef.current = nextShields;
          setShields(nextShields);
          setShaking(true);
          scheduleTimeout(() => setShaking(false), 320);
          addBurst(px, py, "crack", "空凿震裂 -1盾!");

          if (nextShields <= 0) {
            doneRef.current = true;
            setPhase("defeat");
            setFeedback("连续空凿震碎了原石晶盾——请用透晶镜锁定杂质后再落凿！");
            scheduleTimeout(() => onFailRef.current?.(), 260);
          } else {
            setFeedback(
              `空凿累计 3 次震裂晶盾！先以透晶镜锁定杂质再落凿（剩余晶盾 ${nextShields}/${MAX_SHIELDS}）`,
            );
          }
        } else {
          crackStrikesRef.current = nextStrikes;
          setCrackStrikes(nextStrikes);
          addBurst(px, py, "dull", `空凿 ${nextStrikes}/3`);
          setFeedback(`凿空原石！盲凿满 3 次将震裂晶盾（当前裂纹 ${nextStrikes}/3）`);
        }
        return "dull";
      }

      return "miss";
    },
    [
      LOUPE_RADIUS,
      MAX_SHIELDS,
      addBurst,
      advanceToNextLayer,
      cfg.layerImpurities,
      commitRenderNodes,
      scheduleTimeout,
      totalTarget,
    ],
  );

  const getLocalCoords = (e) => {
    const el = stageRef.current;
    if (!el) return null;
    const rect = el.getBoundingClientRect();
    stageSizeRef.current = { w: rect.width, h: rect.height };
    return {
      x: clamp(e.clientX - rect.left, 16, rect.width - 16),
      y: clamp(e.clientY - rect.top, 16, rect.height - 16),
    };
  };

  const handlePointerMove = (e) => {
    if (doneRef.current) return;
    const pt = getLocalCoords(e);
    if (!pt) return;
    loupePosRef.current = pt;
  };

  const handlePointerDown = (e) => {
    if (doneRef.current) return;
    if (e.pointerType === "mouse" && e.button !== 0) return;
    const pt = getLocalCoords(e);
    if (!pt) return;

    const isTouch = e.pointerType === "touch";
    const prevX = loupePosRef.current.x;
    const prevY = loupePosRef.current.y;

    if (isTouch) {
      // On touch: tapping inside the current lens chisels (with anti-mash empty-rock check);
      // tapping outside the lens safely repositions the loupe without firing a blind strike!
      const tappedInsideLens = Math.hypot(pt.x - prevX, pt.y - prevY) <= LOUPE_RADIUS * 1.18;
      if (tappedInsideLens) {
        chiselAt(pt.x, pt.y, prevX, prevY, true);
      } else {
        playClick();
      }
      loupePosRef.current = pt;
    } else {
      loupePosRef.current = pt;
      chiselAt(pt.x, pt.y, pt.x, pt.y, true);
    }
  };

  const handleKeyDown = (e) => {
    if (doneRef.current) return;
    const { w, h } = stageSizeRef.current;
    const step = 28;
    if (e.key === "ArrowLeft" || e.key === "a" || e.key === "A") {
      e.preventDefault();
      loupePosRef.current.x = clamp(loupePosRef.current.x - step, 20, w - 20);
    } else if (e.key === "ArrowRight" || e.key === "d" || e.key === "D") {
      e.preventDefault();
      loupePosRef.current.x = clamp(loupePosRef.current.x + step, 20, w - 20);
    } else if (e.key === "ArrowUp" || e.key === "w" || e.key === "W") {
      e.preventDefault();
      loupePosRef.current.y = clamp(loupePosRef.current.y - step, 20, h - 20);
    } else if (e.key === "ArrowDown" || e.key === "s" || e.key === "S") {
      e.preventDefault();
      loupePosRef.current.y = clamp(loupePosRef.current.y + step, 20, h - 20);
    } else if (e.key === " " || e.key === "Enter") {
      e.preventDefault();
      const lx = loupePosRef.current.x;
      const ly = loupePosRef.current.y;
      let nearest = null;
      let best = LOUPE_RADIUS * 1.12;
      for (const node of nodesRef.current) {
        if (!node.alive || node.kind !== "impurity") continue;
        const d = Math.hypot(node.nx * w - lx, node.ny * h - ly);
        if (d <= best) {
          best = d;
          nearest = node;
        }
      }
      if (nearest) {
        chiselAt(nearest.nx * w, nearest.ny * h, lx, ly, true);
      } else {
        chiselAt(lx, ly, lx, ly, true);
      }
    }
  };

  const purity = clamp(extracted / totalTarget, 0, 1);
  const purityPct = Math.round(purity * 100);
  const crustOpacity = (0.78 * (1 - purity)).toFixed(3);
  const secDisplay = (tenthsLeft / 10).toFixed(1);
  const lowTime = tenthsLeft <= 50;
  const activeLayerMeta = LAYER_META[layerIdx] || LAYER_META[0];
  const layerGoal = cfg.layerImpurities[layerIdx] ?? 4;
  const loupeLocked = loupeLockKind !== "none";

  return (
    <div className="dt-arena tc-gem-arena">
      <div className="dt-hud tc-gem-hud">
        <span className="dt-pill is-good">
          <Gem size={13} aria-hidden="true" />
          剔瑕 {extracted} / {totalTarget}
        </span>
        <span className={"dt-pill " + (lowTime ? "is-danger tc-pulse-urgent" : "is-warn")}>
          <Clock size={12} aria-hidden="true" />
          {secDisplay}s
        </span>
        <span className={"dt-pill " + (shields <= 1 ? "is-danger" : "is-calm")}>
          <Shield size={12} aria-hidden="true" />
          晶盾 {shields}/{MAX_SHIELDS}
        </span>
        <span
          className={
            "dt-pill tc-crack-pill" +
            (crackStrikes >= 2 ? " is-danger" : crackStrikes === 1 ? " is-warn" : "")
          }
          aria-label={`空凿裂纹 ${crackStrikes}/3`}
        >
          <span>裂纹</span>
          <span className="tc-crack-pips" aria-hidden="true">
            {[0, 1, 2].map((idx) => (
              <i
                key={idx}
                className={"tc-crack-pip" + (idx < crackStrikes ? " is-lit" : "")}
              />
            ))}
          </span>
        </span>
        {perkActive && (
          <span className="dt-pill tc-perk-chip">
            <Search size={12} aria-hidden="true" />
            解析镜 +24%
          </span>
        )}
      </div>

      {/* 3-Layer Progress + Emerald Clarity Meter */}
      <div className="tc-gem-purity-bar" aria-label={`${activeLayerMeta.name}，翡翠纯度 ${purityPct}%`}>
        <span className={"tc-gem-layer-chip is-l" + (layerIdx + 1)}>
          <Layers size={11} aria-hidden="true" />
          <span>
            {activeLayerMeta.short} {layerCleared}/{layerGoal}
          </span>
        </span>
        <div className="tc-gem-purity-track">
          <div
            className="tc-gem-purity-fill"
            style={{ transform: `scaleX(${Math.max(0.03, purity).toFixed(3)})` }}
          />
        </div>
        <strong className="tc-gem-purity-num">{purityPct}%</strong>
      </div>

      {/* 275px Crystal Cavern Parallax Arena */}
      <div
        ref={stageRef}
        className={
          "dt-stage-box tc-gem-stage" +
          (phase === "victory" ? " is-pure" : "") +
          (difficulty >= 3 ? " has-glare" : "")
        }
        onPointerMove={handlePointerMove}
        onPointerDown={handlePointerDown}
        onKeyDown={handleKeyDown}
        role="application"
        tabIndex={0}
        aria-label="三层透晶雕琢台：移动念视镜发现杂质与顽固黑晶并点击凿除，避开金翠星核与空凿"
      >
        <TrialSceneBackdrop
          cardId="077"
          showMid={false}
          showNear={true}
          nearOpacity={0.62}
          dim={0.34}
        />

        {/* Layer Breakthrough Banner */}
        {layerBanner && (
          <div
            key={layerBanner.id}
            className={"tc-gem-layer-banner is-l" + layerBanner.layer}
            aria-hidden="true"
          >
            <strong>✦ {layerBanner.name}</strong>
            <span>{layerBanner.sub}</span>
          </div>
        )}

        {/* Shake wrapper isolates crack impact from backdrop */}
        <div className={"tc-gem-shake-layer" + (shaking ? " is-shaking" : "")}>
          {/* Radiant Halo behind 077 Emerald */}
          <div
            className="tc-gem-halo"
            aria-hidden="true"
            style={{
              opacity: (0.2 + purity * 0.8).toFixed(3),
              transform: `translate(-50%, -50%) scale(${(0.84 + purity * 0.3).toFixed(3)})`,
            }}
          />

          {/* Real 077-mid.webp Sunburst Emerald Hero */}
          <div
            className={
              "tc-gem-emerald-wrap" +
              (gemPulsing ? " is-pulsing" : "") +
              (phase === "victory" ? " is-bloom" : "")
            }
          >
            <TrialArtSprite
              cardId="077"
              layer="mid"
              alt="召唤美的绿宝石"
              className="tc-gem-emerald-sprite"
              style={{
                filter: `brightness(${(0.66 + purity * 0.52).toFixed(2)}) saturate(${(0.55 + purity * 0.68).toFixed(2)}) contrast(${(0.92 + purity * 0.16).toFixed(2)}) drop-shadow(0 0 ${Math.round(8 + purity * 22)}px rgba(100, 255, 184, ${(0.25 + purity * 0.6).toFixed(2)}))`,
              }}
            />

            {/* Progressive Mineral Dust Crust Veil */}
            <div
              className="tc-gem-crust"
              aria-hidden="true"
              style={{ opacity: crustOpacity }}
            />
          </div>

          {/* Stage 3 Crystal Glare Shimmer */}
          {difficulty >= 3 && <div className="tc-gem-glare" aria-hidden="true" />}

          {/* X-Ray Spotlight Illumination Layer */}
          <div
            ref={spotlightElRef}
            className="tc-gem-spotlight"
            aria-hidden="true"
            style={{ "--lr": `${LOUPE_RADIUS}px` }}
          />

          {/* Hidden Impurity, Armored Obsidian Vein & Pure-Core Nodes */}
          <div className="tc-gem-nodes-layer">
            {renderNodes.map((n) => {
              const isArmoredIntact = n.kind === "impurity" && n.armored && n.hp >= 2;
              const isArmoredCracked = n.kind === "impurity" && n.armored && n.hp === 1;
              return (
                <div
                  key={n.id}
                  ref={(el) => {
                    if (el) nodeElsRef.current.set(n.id, el);
                    else nodeElsRef.current.delete(n.id);
                  }}
                  className={
                    "tc-gem-node " +
                    (n.kind === "impurity" ? "is-impurity" : "is-core") +
                    (isArmoredIntact ? " is-armored" : "") +
                    (isArmoredCracked ? " is-cracked" : "")
                  }
                  style={INITIAL_NODE_STYLE}
                  aria-hidden="true"
                >
                  {n.kind === "impurity" ? (
                    isArmoredIntact ? (
                      <>
                        <svg viewBox="0 0 40 40" className="tc-gem-node-svg">
                          <polygon
                            points="20,2 34,9 37,22 30,35 10,35 3,22 6,9"
                            fill="#100b1e"
                            stroke="#ffd23f"
                            strokeWidth="2.6"
                            strokeLinejoin="round"
                          />
                          <polygon
                            points="20,7 30,13 31,24 20,31 9,24 10,13"
                            fill="#2d1a4a"
                            stroke="#ff63a5"
                            strokeWidth="1.4"
                          />
                          <path
                            d="M12 15 L20 20 L28 15 M20 20 L20 30"
                            stroke="#ffd23f"
                            strokeWidth="1.9"
                            strokeLinecap="round"
                            fill="none"
                          />
                        </svg>
                        <span className="tc-gem-armor-badge">×2</span>
                      </>
                    ) : isArmoredCracked ? (
                      <>
                        <svg viewBox="0 0 40 40" className="tc-gem-node-svg">
                          <polygon
                            points="20,3 32,10 36,22 27,36 12,35 4,21 9,9"
                            fill="#210935"
                            stroke="#ff63a5"
                            strokeWidth="2.6"
                            strokeDasharray="6 2"
                            strokeLinejoin="round"
                          />
                          <path
                            d="M11 11 L20 20 L29 12 M20 20 L13 31 M20 20 L31 25 M20 6 L20 20"
                            stroke="#ffe066"
                            strokeWidth="2.1"
                            strokeLinecap="round"
                            fill="none"
                          />
                        </svg>
                        <span className="tc-gem-armor-badge is-cracked">×1</span>
                      </>
                    ) : (
                      <svg viewBox="0 0 40 40" className="tc-gem-node-svg">
                        <polygon
                          points="20,3 31,10 36,22 27,36 12,35 4,21 10,9"
                          fill="#19082e"
                          stroke="#ff63a5"
                          strokeWidth="2.4"
                          strokeLinejoin="round"
                        />
                        <polygon
                          points="20,8 28,15 26,28 14,29 10,18"
                          fill="#49126e"
                          opacity="0.92"
                        />
                        <path
                          d="M14 13 L21 20 L27 14 M21 20 L18 31 M21 20 L30 24"
                          stroke="#ffb3e1"
                          strokeWidth="1.8"
                          strokeLinecap="round"
                          fill="none"
                        />
                      </svg>
                    )
                  ) : (
                    <svg viewBox="0 0 40 40" className="tc-gem-node-svg">
                      <circle
                        cx="20"
                        cy="20"
                        r="14"
                        fill="rgba(143, 245, 232, 0.24)"
                        stroke="#ffd23f"
                        strokeWidth="2.2"
                      />
                      <path
                        d="M20 5 L23.8 16.2 L35 20 L23.8 23.8 L20 35 L16.2 23.8 L5 20 L16.2 16.2 Z"
                        fill="#8ff5e8"
                        stroke="#16132e"
                        strokeWidth="1.8"
                        strokeLinejoin="round"
                      />
                      <circle cx="20" cy="20" r="3.4" fill="#fffaf0" />
                    </svg>
                  )}
                </div>
              );
            })}
          </div>

          {/* Impact Particle Bursts & Floating Callouts */}
          <div className="tc-gem-fx-layer" aria-hidden="true">
            {bursts.map((b) => (
              <div
                key={b.id}
                className={"tc-gem-burst is-" + b.kind}
                style={{ left: `${b.x}px`, top: `${b.y}px` }}
              >
                <span className="tc-gem-ring" />
                <span className="tc-gem-shard s1" />
                <span className="tc-gem-shard s2" />
                <span className="tc-gem-shard s3" />
                <span className="tc-gem-shard s4" />
                <span className="tc-gem-shard s5" />
                <span className="tc-gem-shard s6" />
                {b.label && <em className="tc-gem-pop">{b.label}</em>}
              </div>
            ))}
          </div>

          {/* Physical Nen X-Ray Loupe Lens Ring */}
          <div
            ref={loupeElRef}
            className={
              "tc-gem-loupe" +
              (loupeLocked ? " is-locked" : "") +
              (loupeLockKind === "armored" ? " is-armored-lock" : "") +
              (perkActive ? " is-perk" : "")
            }
            style={{
              width: `${LOUPE_RADIUS * 2}px`,
              height: `${LOUPE_RADIUS * 2}px`,
            }}
            aria-hidden="true"
          >
            <span className="tc-gem-loupe-ring" />
            <span className="tc-gem-loupe-cross-h" />
            <span className="tc-gem-loupe-cross-v" />
            <span className="tc-gem-loupe-tag">
              {loupeLockKind === "armored"
                ? "黑晶护甲 · 先破甲"
                : loupeLocked
                  ? "锁定杂质 · 点击凿除"
                  : "念视透晶"}
            </span>
          </div>
        </div>

        {/* Minimal inline legend pinned cleanly at bottom */}
        <div className="tc-gem-legend" aria-hidden="true">
          <span className="tc-gem-legend-item is-hit">
            <i className="tc-gem-dot is-impurity" />
            杂质 · 点凿
          </span>
          {layerIdx >= 1 && (
            <span className="tc-gem-legend-item is-armor">
              <i className="tc-gem-dot is-armor" />
              黑晶 · ×2
            </span>
          )}
          <span className="tc-gem-legend-item is-avoid">
            <i className="tc-gem-dot is-core" />
            星核 · 避开
          </span>
          {combo >= 2 && (
            <span className="tc-gem-legend-combo">
              <Sparkles size={11} /> x{combo}
            </span>
          )}
        </div>
      </div>

      <p className="dt-feedback tc-feedback-line" aria-live="polite">
        {feedback}
      </p>
    </div>
  );
}
