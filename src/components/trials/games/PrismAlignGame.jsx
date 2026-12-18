import React, { useCallback, useEffect, useId, useRef, useState } from "react";
import { Check, Clock, Link2, RotateCw, Sparkles } from "lucide-react";
import { DesignatedTrialGlyph } from "../../IslandGlyphs";
import { TrialArtSprite, TrialSceneBackdrop } from "../TrialSceneBackdrop";
import {
  playBubbleMistake,
  playBubblePop,
  playDialClick,
  playGainMaterialize,
  playResonance,
} from "../../../utils/sound";
import "../../../styles/trials-group-d.css";

/* ============================================================================
 * 079 彩虹钻石 · 三幕棱镜合光 (3-Act Escalating Optical Laser Puzzle)
 *
 * Explicit state machine: "playing" | "transition" | "won" | "failed"
 *   - Act 1 (初光引路): 3 prisms (4-way Stage 1, 6-way Stage 2/3)
 *   - Act 2 (折光跃升): 4 prisms in a dramatic Z-refraction path
 *   - Act 3 (七彩合光): 4 prisms (6-way deep weave Stage 1; coupled 2->3 bracket Stage 2/3)
 *   - Starlight Countdown Timer: 48s / 42s / 38s (+6s with perkActive)
 *   - Per-circuit Move Limits on Stage 2/3: 16 / 14 moves
 * ============================================================================ */

// Coordinates in 400x228 viewBox mapped 1:1 to percentage DOM anchors
const EMITTER = { x: 26, y: 114 };
const TARGET = { x: 356, y: 114 };

const LAYOUT_3 = [
  { idx: 0, x: 102, y: 114, leftPct: 25.5, topPct: 50, label: "一号棱镜", hue: "gold" },
  { idx: 1, x: 192, y: 58, leftPct: 48, topPct: 25.44, label: "二号棱镜", hue: "aqua" },
  { idx: 2, x: 268, y: 164, leftPct: 67, topPct: 71.93, label: "三号棱镜", hue: "pink" },
];

// Dramatic Z-refraction across the starlight plaza
const LAYOUT_4_Z = [
  { idx: 0, x: 92, y: 66, leftPct: 23, topPct: 28.95, label: "一号棱镜", hue: "gold" },
  { idx: 1, x: 204, y: 56, leftPct: 51, topPct: 24.56, label: "二号棱镜", hue: "aqua" },
  { idx: 2, x: 152, y: 168, leftPct: 38, topPct: 73.68, label: "三号棱镜", hue: "violet" },
  { idx: 3, x: 268, y: 164, leftPct: 67, topPct: 71.93, label: "四号棱镜", hue: "pink" },
];

// Grand W-refraction crown (2 -> 3 coupled mirror bracket sits prominently at center)
const LAYOUT_4_W = [
  { idx: 0, x: 92, y: 156, leftPct: 23, topPct: 68.42, label: "一号棱镜", hue: "gold" },
  { idx: 1, x: 164, y: 58, leftPct: 41, topPct: 25.44, label: "二号棱镜", hue: "aqua" },
  { idx: 2, x: 228, y: 166, leftPct: 57, topPct: 72.81, label: "三号棱镜", hue: "violet" },
  { idx: 3, x: 280, y: 68, leftPct: 70, topPct: 29.82, label: "四号棱镜", hue: "pink" },
];

const PRISM_STAGE_CONFIGS = {
  1: {
    timeLimit: 48,
    maxMoves: null,
    circuits: [
      { title: "初光引路", layout: LAYOUT_3, mod: 4, start: [0, 3, 1], solution: [2, 1, 3], coupled: false },
      { title: "折光跃升", layout: LAYOUT_4_Z, mod: 4, start: [1, 0, 2, 3], solution: [3, 3, 1, 1], coupled: false },
      { title: "七彩合光", layout: LAYOUT_4_W, mod: 6, start: [0, 2, 5, 1], solution: [3, 5, 2, 4], coupled: false },
    ],
  },
  2: {
    timeLimit: 42,
    maxMoves: 16,
    circuits: [
      { title: "初光引路", layout: LAYOUT_3, mod: 6, start: [1, 4, 2], solution: [4, 2, 5], coupled: false },
      { title: "折光跃升", layout: LAYOUT_4_Z, mod: 6, start: [2, 5, 1, 0], solution: [5, 2, 4, 2], coupled: false },
      { title: "七彩合光", layout: LAYOUT_4_W, mod: 4, start: [1, 3, 0, 2], solution: [3, 2, 1, 1], coupled: true },
    ],
  },
  3: {
    timeLimit: 38,
    maxMoves: 14,
    circuits: [
      { title: "初光引路", layout: LAYOUT_3, mod: 6, start: [0, 3, 5], solution: [4, 1, 2], coupled: false },
      { title: "折光跃升", layout: LAYOUT_4_Z, mod: 6, start: [4, 1, 3, 2], solution: [1, 4, 0, 4], coupled: false },
      { title: "七彩合光", layout: LAYOUT_4_W, mod: 6, start: [2, 5, 4, 1], solution: [5, 2, 3, 3], coupled: true },
    ],
  },
};

const BEAM_COLORS_3 = [
  { beam: "#24c8c0", core: "#e0fffb", preview: "#ffe98a" },
  { beam: "#ff7ac6", core: "#ffeaf6", preview: "#8ff5e8" },
  { beam: "#ffe98a", core: "#ffffff", preview: "#ffc2e6" },
];

const BEAM_COLORS_4 = [
  { beam: "#24c8c0", core: "#e0fffb", preview: "#ffe98a" },
  { beam: "#a77bff", core: "#f1e8ff", preview: "#8ff5e8" },
  { beam: "#ff7ac6", core: "#ffeaf6", preview: "#d4bfff" },
  { beam: "#ffe98a", core: "#ffffff", preview: "#ffc2e6" },
];

const RAINBOW_FAN = [
  { color: "#ff5d5d", dy: -12 },
  { color: "#ffd23f", dy: -6 },
  { color: "#6bd35a", dy: 0 },
  { color: "#24c8c0", dy: 6 },
  { color: "#a77bff", dy: 12 },
];

const TRANSITION_FLASH_MS = 600;

function deflectedEndpoint(from, to, angle, solution, mod, length) {
  const targetRad = Math.atan2(to.y - from.y, to.x - from.x);
  const deltaSteps = (((angle - solution) % mod) + mod) % mod;
  const rayRad = targetRad + deltaSteps * ((Math.PI * 2) / mod);
  return {
    x: from.x + Math.cos(rayRad) * length,
    y: from.y + Math.sin(rayRad) * length,
  };
}

function countConnectedPrefix(angles, solution) {
  let count = 0;
  for (let i = 0; i < solution.length; i++) {
    if (angles[i] === solution[i]) {
      count += 1;
    } else {
      break;
    }
  }
  return count;
}

function LaserBeam({ x1, y1, x2, y2, color, coreColor = "#fffaf0", bloomId }) {
  return (
    <g>
      <line
        x1={x1}
        y1={y1}
        x2={x2}
        y2={y2}
        stroke={color}
        strokeWidth="13"
        strokeLinecap="round"
        opacity="0.32"
        filter={`url(#${bloomId})`}
      />
      <line
        x1={x1}
        y1={y1}
        x2={x2}
        y2={y2}
        stroke={color}
        strokeWidth="5.4"
        strokeLinecap="round"
      />
      <line
        x1={x1}
        y1={y1}
        x2={x2}
        y2={y2}
        stroke={coreColor}
        strokeWidth="2.1"
        strokeLinecap="round"
      />
      <line
        x1={x1}
        y1={y1}
        x2={x2}
        y2={y2}
        stroke="#ffffff"
        strokeWidth="2.4"
        strokeLinecap="round"
        opacity="0.76"
        className="dt-prism-beam-flow"
      />
    </g>
  );
}

function PreviewBeam({ x1, y1, x2, y2, color }) {
  return (
    <g>
      <line
        x1={x1}
        y1={y1}
        x2={x2}
        y2={y2}
        stroke={color}
        strokeWidth="8"
        strokeLinecap="round"
        opacity="0.2"
      />
      <line
        x1={x1}
        y1={y1}
        x2={x2}
        y2={y2}
        stroke={color}
        strokeWidth="3.2"
        strokeLinecap="round"
        opacity="0.82"
        className="dt-prism-beam-preview"
      />
    </g>
  );
}

export default function PrismAlignGame({
  difficulty = 1,
  perkActive = false,
  onWin,
  onFail,
}) {
  const tier = difficulty >= 3 ? 3 : difficulty === 2 ? 2 : 1;
  const stageCfg = PRISM_STAGE_CONFIGS[tier];
  const totalTimeSec = stageCfg.timeLimit + (perkActive ? 6 : 0);
  const uid = useId().replace(/:/g, "");
  const bloomId = `dt-prism-bloom-${uid}`;

  const [circuitIdx, setCircuitIdx] = useState(0);
  const [turns, setTurns] = useState(() => [...stageCfg.circuits[0].start]);
  const [moves, setMoves] = useState(0);
  const [timeLeft, setTimeLeft] = useState(totalTimeSec);
  const [phase, setPhase] = useState("playing"); // playing | transition | won | failed
  const [failReason, setFailReason] = useState(null); // "moves" | "timeout" | null
  const [coupledPulse, setCoupledPulse] = useState(false);

  const circuitIdxRef = useRef(0);
  const turnsRef = useRef(turns);
  const movesRef = useRef(0);
  const timeLeftRef = useRef(totalTimeSec);
  const phaseRef = useRef("playing");
  const doneRef = useRef(false);
  const endTimerRef = useRef(0);
  const transitionTimerRef = useRef(0);
  const pulseTimerRef = useRef(0);
  const onWinRef = useRef(onWin);
  const onFailRef = useRef(onFail);
  onWinRef.current = onWin;
  onFailRef.current = onFail;

  // Reset puzzle cleanly if stage config changes while mounted; cleanup timers
  useEffect(() => {
    const firstCircuit = stageCfg.circuits[0];
    const initial = [...firstCircuit.start];
    circuitIdxRef.current = 0;
    turnsRef.current = initial;
    movesRef.current = 0;
    timeLeftRef.current = totalTimeSec;
    phaseRef.current = "playing";
    doneRef.current = false;
    window.clearTimeout(endTimerRef.current);
    window.clearTimeout(transitionTimerRef.current);
    window.clearTimeout(pulseTimerRef.current);
    setCircuitIdx(0);
    setTurns(initial);
    setMoves(0);
    setTimeLeft(totalTimeSec);
    setPhase("playing");
    setFailReason(null);
    setCoupledPulse(false);
    return () => {
      window.clearTimeout(endTimerRef.current);
      window.clearTimeout(transitionTimerRef.current);
      window.clearTimeout(pulseTimerRef.current);
    };
  }, [stageCfg, totalTimeSec]);

  // Smooth 60fps Starlight Countdown Timer (pauses gracefully during 600ms act transition)
  useEffect(() => {
    if (phase !== "playing" || doneRef.current) return undefined;
    let raf = 0;
    let last = performance.now();

    const tick = (now) => {
      if (doneRef.current || phaseRef.current !== "playing") return;
      const dt = Math.min(0.05, Math.max(0, (now - last) / 1000));
      last = now;

      const nextTime = Math.max(0, timeLeftRef.current - dt);
      timeLeftRef.current = nextTime;
      setTimeLeft(nextTime);

      if (nextTime <= 0) {
        doneRef.current = true;
        phaseRef.current = "failed";
        setFailReason("timeout");
        setPhase("failed");
        playBubbleMistake();
        endTimerRef.current = window.setTimeout(() => {
          onFailRef.current?.();
        }, 280);
        return;
      }

      raf = requestAnimationFrame(tick);
    };

    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [phase]);

  const rotatePrism = useCallback(
    (idx) => {
      if (doneRef.current || phaseRef.current !== "playing") return;

      const cIdx = circuitIdxRef.current;
      const circuit = stageCfg.circuits[cIdx];
      if (!circuit || idx < 0 || idx >= circuit.layout.length) return;

      const prevTurns = turnsRef.current;
      const prevAngles = prevTurns.map((v) => v % circuit.mod);
      const prevConnected = countConnectedPrefix(prevAngles, circuit.solution);

      const nextTurns = [...prevTurns];
      nextTurns[idx] += 1;

      // Coupled prism bracket: rotating Prism 2 synchronously drags Prism 3
      if (circuit.coupled && idx === 1) {
        nextTurns[2] += 1;
        setCoupledPulse(true);
        window.clearTimeout(pulseTimerRef.current);
        pulseTimerRef.current = window.setTimeout(() => setCoupledPulse(false), 360);
      }

      const nextMoves = movesRef.current + 1;
      turnsRef.current = nextTurns;
      movesRef.current = nextMoves;
      setTurns(nextTurns);
      setMoves(nextMoves);

      const nextAngles = nextTurns.map((v) => v % circuit.mod);
      const nextConnected = countConnectedPrefix(nextAngles, circuit.solution);
      const allAligned = nextConnected === circuit.solution.length;

      if (allAligned) {
        if (cIdx + 1 >= stageCfg.circuits.length) {
          doneRef.current = true;
          phaseRef.current = "won";
          setPhase("won");
          playResonance(true);
          playGainMaterialize();
          endTimerRef.current = window.setTimeout(() => {
            onWinRef.current?.();
          }, 620);
        } else {
          phaseRef.current = "transition";
          setPhase("transition");
          playResonance(false);
          playGainMaterialize();
          transitionTimerRef.current = window.setTimeout(() => {
            if (doneRef.current) return;
            const nextCIdx = cIdx + 1;
            const nextCircuit = stageCfg.circuits[nextCIdx];
            const nextStart = [...nextCircuit.start];
            circuitIdxRef.current = nextCIdx;
            turnsRef.current = nextStart;
            movesRef.current = 0;
            phaseRef.current = "playing";
            setCircuitIdx(nextCIdx);
            setTurns(nextStart);
            setMoves(0);
            setCoupledPulse(false);
            setPhase("playing");
          }, TRANSITION_FLASH_MS);
        }
        return;
      }

      if (stageCfg.maxMoves && nextMoves >= stageCfg.maxMoves) {
        doneRef.current = true;
        phaseRef.current = "failed";
        setFailReason("moves");
        setPhase("failed");
        playBubbleMistake();
        endTimerRef.current = window.setTimeout(() => {
          onFailRef.current?.();
        }, 320);
        return;
      }

      if (nextConnected > prevConnected) {
        playBubblePop("gold", nextConnected);
      } else {
        playDialClick();
      }
    },
    [stageCfg],
  );

  // Keyboard shortcuts 1 / 2 / 3 / 4
  useEffect(() => {
    const onKeyDown = (e) => {
      if (doneRef.current || phaseRef.current !== "playing") return;
      if (e.repeat || e.metaKey || e.ctrlKey || e.altKey) return;
      const idx = ["1", "2", "3", "4"].indexOf(e.key);
      if (idx >= 0) {
        const curCircuit = stageCfg.circuits[circuitIdxRef.current];
        if (curCircuit && idx < curCircuit.layout.length) {
          e.preventDefault();
          rotatePrism(idx);
        }
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [rotatePrism, stageCfg]);

  const circuit = stageCfg.circuits[circuitIdx];
  const prisms = circuit.layout;
  const prismCount = prisms.length;
  const palette = prismCount === 4 ? BEAM_COLORS_4 : BEAM_COLORS_3;
  const angles = turns.map((v) => v % circuit.mod);

  const conductingFlags = [];
  let chainOk = true;
  for (let i = 0; i < prismCount; i++) {
    chainOk = chainOk && angles[i] === circuit.solution[i];
    conductingFlags.push(chainOk);
  }

  const litCount = conductingFlags.filter(Boolean).length;
  const circuitSolved = conductingFlags[prismCount - 1];
  const stepDeg = 360 / circuit.mod;
  const movesLeft = stageCfg.maxMoves ? Math.max(0, stageCfg.maxMoves - moves) : null;
  const timeRatio = Math.max(0, Math.min(1, timeLeft / totalTimeSec));
  const timeUrgent = timeLeft <= 7;
  const timeWarn = !timeUrgent && timeLeft <= 13;

  const coupleTagPos = circuit.coupled
    ? {
        leftPct: (prisms[1].leftPct + prisms[2].leftPct) / 2,
        topPct: (prisms[1].topPct + prisms[2].topPct) / 2,
      }
    : null;

  const nextActTitle = stageCfg.circuits[circuitIdx + 1]?.title || "";
  const activeTargetIdx = conductingFlags.findIndex((ok) => !ok);

  const feedbackText =
    phase === "won"
      ? "三幕棱镜悉数合光，彩虹钻石绽放夺目七彩光华！"
      : phase === "transition"
        ? `第 ${circuitIdx + 1}/3 幕「${circuit.title}」合光达成！正切入「${nextActTitle}」…`
        : phase === "failed"
          ? failReason === "timeout"
            ? "星光时限已尽，广场棱镜折射光束渐暗消散。"
            : "本幕步数耗尽，折射光线偏离了彩虹钻石核心。"
          : activeTargetIdx === prismCount - 1
            ? `只差最后一步 — 旋转${prisms[prismCount - 1].label}将霞光折射进右侧钻石核心！`
            : activeTargetIdx === 1 && circuit.coupled
              ? "二号棱镜已受光！注意联动镜架：先校准二号，它会牵动三号棱镜！"
              : activeTargetIdx > 0
                ? `折光已贯通至${prisms[activeTargetIdx].label}，继续调整切面（支持按键 1-${prismCount}）！`
                : `第 ${circuitIdx + 1}/3 幕「${circuit.title}」：先旋转一号棱镜接引金色日光（支持按键 1-${prismCount}）。`;

  return (
    <div className="dt-arena dt-arena--pink dt-prism-arena">
      <div className="dt-hud dt-prism-hud">
        <span className="dt-pill is-ready dt-prism-act-pill">
          第 {circuitIdx + 1}/3 幕 · {circuit.title}
        </span>
        <span
          className={
            "dt-pill dt-prism-timer-pill " +
            (timeUrgent ? "is-danger" : timeWarn ? "is-warn" : "is-good")
          }
        >
          <Clock size={12} aria-hidden="true" />
          <span>星光 {timeLeft.toFixed(1)}s</span>
        </span>
        <span className="dt-pill is-good">
          贯通 {litCount} / {prismCount}
        </span>
        {stageCfg.maxMoves ? (
          <span className={"dt-pill " + (movesLeft <= 3 ? "is-danger" : "is-warn")}>
            余步 {movesLeft}/{stageCfg.maxMoves}
          </span>
        ) : (
          <span className="dt-pill">{circuit.mod} 档切面</span>
        )}
        {circuit.coupled && (
          <span className="dt-pill is-warn">
            <Link2 size={12} aria-hidden="true" />
            <span>联动：转 2 号牵动 3 号</span>
          </span>
        )}
        {perkActive && (
          <span className="dt-pill is-calm">
            <Sparkles size={12} aria-hidden="true" />
            <span>变色石微光 · +6s</span>
          </span>
        )}
      </div>

      {/* 228px Parallax Optical Workbench */}
      <div
        className={
          "dt-prism-workbench" +
          (circuitSolved ? " is-solved" : "") +
          (phase === "transition" ? " is-circuit-clear" : "")
        }
      >
        <TrialSceneBackdrop
          cardId="079"
          showMid={false}
          showNear={true}
          nearOpacity={0.62}
          dim={0.34}
          farClassName="dt-prism-far"
          nearClassName="dt-prism-near"
        />

        {/* Top Starlight Countdown Bar */}
        <div className="dt-prism-star-track" aria-hidden="true">
          <span
            className={
              "dt-prism-star-fill" +
              (timeUrgent ? " is-urgent" : timeWarn ? " is-warn" : "")
            }
            style={{ transform: `scaleX(${timeRatio.toFixed(4)})` }}
          />
        </div>

        {/* 3-Act Progress Dots pinned top-right */}
        <div className="dt-prism-act-dots" aria-hidden="true">
          {stageCfg.circuits.map((act, idx) => {
            const done = idx < circuitIdx || (idx === circuitIdx && circuitSolved);
            const current = idx === circuitIdx && !circuitSolved;
            return (
              <span
                key={act.title}
                className={
                  "dt-prism-act-dot" +
                  (done ? " is-done" : current ? " is-current" : "")
                }
              >
                {idx + 1}
              </span>
            );
          })}
        </div>

        <div className="dt-prism-grid" aria-hidden="true" />

        {/* Multi-Layered Glowing Optical Laser SVG */}
        <svg
          className="dt-prism-beams-svg"
          viewBox="0 0 400 228"
          preserveAspectRatio="none"
          aria-hidden="true"
        >
          <defs>
            <filter id={bloomId} x="-40%" y="-40%" width="180%" height="180%">
              <feGaussianBlur stdDeviation="4.5" />
            </filter>
          </defs>

          {/* Coupled mechanical bracket tether between Prism 2 and Prism 3 */}
          {circuit.coupled && (
            <line
              x1={prisms[1].x}
              y1={prisms[1].y}
              x2={prisms[2].x}
              y2={prisms[2].y}
              stroke={coupledPulse ? "#ffd23f" : "#a77bff"}
              strokeWidth={coupledPulse ? "4.2" : "2.6"}
              strokeLinecap="round"
              className={"dt-prism-couple-wire" + (coupledPulse ? " is-pulsing" : "")}
            />
          )}

          {/* Beam 0: Sun Emitter -> Prism 1 (Gold) */}
          <LaserBeam
            x1={EMITTER.x}
            y1={EMITTER.y}
            x2={prisms[0].x}
            y2={prisms[0].y}
            color="#ffd23f"
            coreColor="#fffbe4"
            bloomId={bloomId}
          />

          {/* Intermediate prism-to-prism beams & live deflected previews */}
          {prisms.map((p, i) => {
            const nextPoint = i < prismCount - 1 ? prisms[i + 1] : TARGET;
            const isLast = i === prismCount - 1;
            const ok = conductingFlags[i];
            const prevOk = i === 0 || conductingFlags[i - 1];
            const colors = palette[i];

            if (ok && isLast) {
              return (
                <g key={`beam-final-${circuitIdx}`}>
                  {RAINBOW_FAN.map((ray) => (
                    <line
                      key={ray.color}
                      x1={p.x}
                      y1={p.y}
                      x2={TARGET.x}
                      y2={TARGET.y + ray.dy}
                      stroke={ray.color}
                      strokeWidth="4.2"
                      strokeLinecap="round"
                      opacity="0.92"
                    />
                  ))}
                  <LaserBeam
                    x1={p.x}
                    y1={p.y}
                    x2={TARGET.x}
                    y2={TARGET.y}
                    color={colors.beam}
                    coreColor={colors.core}
                    bloomId={bloomId}
                  />
                </g>
              );
            }

            if (ok) {
              return (
                <LaserBeam
                  key={`beam-${circuitIdx}-${i}`}
                  x1={p.x}
                  y1={p.y}
                  x2={nextPoint.x}
                  y2={nextPoint.y}
                  color={colors.beam}
                  coreColor={colors.core}
                  bloomId={bloomId}
                />
              );
            }

            if (prevOk) {
              const miss = deflectedEndpoint(
                p,
                nextPoint,
                angles[i],
                circuit.solution[i],
                circuit.mod,
                isLast ? 62 : 66,
              );
              return (
                <PreviewBeam
                  key={`preview-${circuitIdx}-${i}`}
                  x1={p.x}
                  y1={p.y}
                  x2={miss.x}
                  y2={miss.y}
                  color={colors.preview}
                />
              );
            }

            return null;
          })}
        </svg>

        {/* Left Sun Emitter Orb */}
        <div className="dt-prism-emitter" aria-hidden="true">
          <span className="dt-prism-emitter-ring" />
        </div>

        {/* Coupled linkage indicator tag when coupled circuit is active */}
        {circuit.coupled && coupleTagPos && (
          <div
            className={"dt-prism-couple-tag" + (coupledPulse ? " is-pulsing" : "")}
            style={{ left: `${coupleTagPos.leftPct}%`, top: `${coupleTagPos.topPct}%` }}
            aria-hidden="true"
          >
            <Link2 size={10} />
            <span>2→3</span>
          </div>
        )}

        {/* Clickable Rotating Crystal Prisms */}
        {prisms.map((p) => {
          const selfAligned = angles[p.idx] === circuit.solution[p.idx];
          const conducting = conductingFlags[p.idx];
          const receiving =
            phase === "playing" &&
            !conducting &&
            (p.idx === 0 || conductingFlags[p.idx - 1]);
          const perkLit = perkActive && selfAligned && !conducting;
          const coupledFlash = coupledPulse && p.idx === 2;

          return (
            <div
              key={`${circuitIdx}-${p.idx}`}
              className="dt-prism-node-wrap"
              style={{ left: `${p.leftPct}%`, top: `${p.topPct}%` }}
            >
              <button
                type="button"
                disabled={phase !== "playing"}
                className={
                  "dt-prism-node-btn is-hue-" +
                  p.hue +
                  (conducting ? " is-lit" : "") +
                  (receiving ? " is-receiving" : "") +
                  (perkLit ? " is-perk-aligned" : "") +
                  (coupledFlash ? " is-coupled-flash" : "")
                }
                style={{ transform: `rotate(${turns[p.idx] * stepDeg}deg)` }}
                aria-label={`旋转${p.label}，当前档位 ${angles[p.idx] + 1}/${circuit.mod}`}
                onClick={() => rotatePrism(p.idx)}
              >
                <span className="dt-prism-facet-pointer" aria-hidden="true" />
                <DesignatedTrialGlyph kind="prism_align" size={22} />
              </button>
              <span
                className={"dt-prism-index-chip" + (conducting ? " is-lit" : "")}
                aria-hidden="true"
              >
                {p.idx + 1}
              </span>
              {perkActive && selfAligned && (
                <span className="dt-prism-perk-star" aria-hidden="true">
                  ✦
                </span>
              )}
            </div>
          );
        })}

        {/* Right Target Core: Real 079-mid.webp Rainbow Diamond on Crystal Pedestal */}
        <div
          className={"dt-prism-pedestal" + (circuitSolved ? " is-awakened" : "")}
          aria-hidden="true"
        >
          <span className="dt-prism-rainbow-halo" />
          <span className="dt-prism-pedestal-base" />
          <TrialArtSprite
            cardId="079"
            layer="mid"
            className="dt-prism-diamond-art"
            alt="彩虹钻石核心"
          />
          <span className="dt-prism-pedestal-label">
            {phase === "won" ? "虹光觉醒" : circuitSolved ? "合光贯通" : "戒托核心"}
          </span>
        </div>

        {/* 600ms Circuit-Complete Flash Banner */}
        {phase === "transition" && (
          <div className="dt-prism-clear-banner" aria-hidden="true">
            <span className="dt-prism-clear-chip">
              第 {circuitIdx + 1}/3 幕合光达成 · 切入「{nextActTitle}」
            </span>
          </div>
        )}
      </div>

      {/* Quick Prism Rotation Controls */}
      <div
        className={
          "dt-prism-btn-row" + (prismCount === 4 ? " is-four" : "")
        }
      >
        {prisms.map((p) => {
          const selfAligned = angles[p.idx] === circuit.solution[p.idx];
          const conducting = conductingFlags[p.idx];
          const receiving =
            phase === "playing" &&
            !conducting &&
            (p.idx === 0 || conductingFlags[p.idx - 1]);
          const showCheck = conducting || (perkActive && selfAligned);

          return (
            <button
              key={`${circuitIdx}-ctrl-${p.idx}`}
              type="button"
              disabled={phase !== "playing"}
              className={
                "gi-btn gi-btn--sm gi-btn--paper dt-prism-ctrl-btn" +
                (conducting ? " is-locked" : receiving ? " is-receiving" : "")
              }
              onClick={() => rotatePrism(p.idx)}
            >
              {showCheck ? (
                <Check size={13} aria-hidden="true" />
              ) : (
                <RotateCw size={13} aria-hidden="true" />
              )}
              <span>棱镜 {p.idx + 1}</span>
              <span className="dt-prism-ctrl-step">
                {angles[p.idx] + 1}/{circuit.mod}
              </span>
              {circuit.coupled && p.idx === 1 && (
                <span className="dt-prism-ctrl-link">+3</span>
              )}
            </button>
          );
        })}
      </div>

      <p className="dt-feedback" aria-live="polite">
        {feedbackText}
      </p>
    </div>
  );
}
