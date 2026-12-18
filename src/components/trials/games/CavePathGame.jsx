import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Check, Clock, Compass, Flame, Shield, Sparkles } from "lucide-react";
import { TrialSceneBackdrop } from "../TrialSceneBackdrop";
import {
  playBubbleMistake,
  playClick,
  playDialClick,
  playGainMaterialize,
  playPageTurn,
  playRadarAlert,
  playResonance,
} from "../../../utils/sound";
import "../../../styles/trials-group-b.css";

const STAGE_CONFIG = {
  1: {
    gridSize: 5,
    chamberCount: 2,
    baseMemorizeMs: 2100,
    walkLimitSec: 14,
    baseMistakes: 2,
    decoyStyle: "crack",
  },
  2: {
    gridSize: 5,
    chamberCount: 2,
    baseMemorizeMs: 1600,
    walkLimitSec: 12,
    baseMistakes: 1,
    decoyStyle: "smear",
  },
  3: {
    gridSize: 6,
    chamberCount: 3,
    baseMemorizeMs: 1400,
    walkLimitSec: 12,
    baseMistakes: 1,
    decoyStyle: "smear",
  },
};

/**
 * Curated winding cavern chambers per stage.
 * Every path is strictly orthogonally adjacent from bottom-left Entrance to
 * top-right Altar with zero self-intersections and zero non-consecutive
 * orthogonal adjacencies, paired with adjacent decoy traps.
 */
const CHAMBER_POOLS = {
  1: [
    // 5x5 · 10 steps (11 tiles) · 2 cracked stone decoys
    {
      path: [20, 15, 10, 11, 12, 17, 18, 19, 14, 9, 4],
      decoys: [7, 16],
    },
    {
      path: [20, 21, 22, 17, 12, 11, 6, 1, 2, 3, 4],
      decoys: [13, 7],
    },
    {
      path: [20, 15, 10, 5, 6, 7, 12, 13, 14, 9, 4],
      decoys: [2, 8],
    },
    {
      path: [20, 21, 22, 23, 24, 19, 14, 13, 8, 3, 4],
      decoys: [9, 18],
    },
  ],
  2: [
    // 5x5 · 12 steps (13 tiles) with switchbacks · 3 faded paint decoys
    {
      path: [20, 21, 22, 23, 18, 13, 12, 11, 6, 1, 2, 3, 4],
      decoys: [8, 16, 24],
    },
    {
      path: [20, 15, 10, 5, 0, 1, 2, 7, 12, 13, 14, 9, 4],
      decoys: [3, 8, 17],
    },
    {
      path: [20, 21, 22, 23, 24, 19, 14, 13, 12, 7, 2, 3, 4],
      decoys: [9, 11, 17],
    },
    {
      path: [20, 21, 22, 17, 12, 11, 10, 5, 0, 1, 2, 3, 4],
      decoys: [7, 13, 18],
    },
  ],
  3: [
    // 6x6 · 14-16 steps (15-17 tiles) with dramatic switchbacks · 4 faded paint decoys
    {
      path: [30, 31, 32, 33, 34, 35, 29, 23, 22, 21, 20, 14, 8, 2, 3, 4, 5],
      decoys: [10, 15, 19, 27],
    },
    {
      path: [30, 24, 18, 12, 6, 0, 1, 2, 8, 14, 20, 21, 22, 23, 17, 11, 5],
      decoys: [3, 9, 15, 26],
    },
    {
      path: [30, 31, 32, 26, 20, 19, 18, 12, 6, 0, 1, 2, 3, 4, 5],
      decoys: [8, 14, 21, 33],
    },
    {
      path: [30, 24, 18, 19, 20, 26, 32, 33, 34, 35, 29, 23, 17, 11, 5],
      decoys: [14, 21, 28, 10],
    },
  ],
};

function pickTier(difficulty) {
  if (difficulty >= 3) return 3;
  if (difficulty === 2) return 2;
  return 1;
}

function selectChambers(tier, count) {
  const pool = [...CHAMBER_POOLS[tier]];
  for (let i = pool.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    const tmp = pool[i];
    pool[i] = pool[j];
    pool[j] = tmp;
  }
  return pool.slice(0, count);
}

function tileCoord(idx, size) {
  return { row: Math.floor(idx / size), col: idx % size };
}

function buildPolylinePoints(indices, size) {
  return indices
    .map((idx) => {
      const { row, col } = tileCoord(idx, size);
      return `${col * 100 + 50},${row * 100 + 50}`;
    })
    .join(" ");
}

function DecoyGlyph({ style }) {
  if (style === "crack") {
    return (
      <svg className="tb-cave-decoy-mark" viewBox="0 0 32 32" aria-hidden="true">
        <path
          d="M6 9 L14 14 L12 20 L22 25 M14 14 L23 8"
          fill="none"
          stroke="currentColor"
          strokeWidth="2.4"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
    );
  }
  return (
    <svg className="tb-cave-decoy-mark" viewBox="0 0 32 32" aria-hidden="true">
      <path
        d="M7 18 C11 10, 21 10, 25 16 C22 22, 13 23, 8 19"
        fill="none"
        stroke="currentColor"
        strokeWidth="3.2"
        strokeLinecap="round"
        strokeDasharray="5 4"
      />
    </svg>
  );
}

/**
 * 005 神隐之洞 · 白漆迷窟寻路
 * Explicit state machine: phase = "memorize" | "walk" | "cleared"
 */
export default function CavePathGame({ difficulty = 1, perkActive = false, onWin, onFail }) {
  const tier = pickTier(difficulty);
  const cfg = STAGE_CONFIG[tier];
  const gridSize = cfg.gridSize;
  const maxMistakes = cfg.baseMistakes + (perkActive ? 1 : 0);
  const memorizeMs = cfg.baseMemorizeMs + (perkActive ? 450 : 0);

  const chambers = useMemo(() => selectChambers(tier, cfg.chamberCount), [tier, cfg.chamberCount]);

  const [chamberIdx, setChamberIdx] = useState(0);
  const [phase, setPhase] = useState("memorize"); // memorize | walk | cleared
  const [stepIdx, setStepIdx] = useState(0);
  const [mistakes, setMistakes] = useState(0);
  const [barRatio, setBarRatio] = useState(1);
  const [walkTimeLeft, setWalkTimeLeft] = useState(cfg.walkLimitSec);
  const [badCell, setBadCell] = useState(null);
  const [nudgeCell, setNudgeCell] = useState(null);
  const [stageShake, setStageShake] = useState(false);
  const [feedback, setFeedback] = useState("火把高燃！牢记纯白荧光漆路径，忽略暗淡假标记！");

  const currentChamber = chambers[chamberIdx];
  const path = currentChamber.path;
  const decoySet = useMemo(() => new Set(currentChamber.decoys), [currentChamber]);

  // Refs for lifecycle & callback safety
  const doneRef = useRef(false);
  const phaseRef = useRef("memorize");
  const stepIdxRef = useRef(0);
  const mistakesRef = useRef(0);
  const chamberIdxRef = useRef(0);
  const lowWarnedRef = useRef(false);
  const badTimerRef = useRef(0);
  const nudgeTimerRef = useRef(0);
  const shakeTimerRef = useRef(0);
  const clearTimerRef = useRef(0);
  const onWinRef = useRef(onWin);
  const onFailRef = useRef(onFail);

  useEffect(() => {
    onWinRef.current = onWin;
    onFailRef.current = onFail;
  }, [onWin, onFail]);

  useEffect(() => {
    phaseRef.current = phase;
  }, [phase]);

  useEffect(() => {
    stepIdxRef.current = stepIdx;
  }, [stepIdx]);

  useEffect(() => {
    mistakesRef.current = mistakes;
  }, [mistakes]);

  useEffect(() => {
    chamberIdxRef.current = chamberIdx;
  }, [chamberIdx]);

  // Clean up transient timers on unmount
  useEffect(() => {
    return () => {
      window.clearTimeout(badTimerRef.current);
      window.clearTimeout(nudgeTimerRef.current);
      window.clearTimeout(shakeTimerRef.current);
      window.clearTimeout(clearTimerRef.current);
    };
  }, []);

  // Memorize flash -> Walk countdown RAF loop per chamber
  useEffect(() => {
    if (doneRef.current) return undefined;
    phaseRef.current = "memorize";
    stepIdxRef.current = 0;
    lowWarnedRef.current = false;

    setPhase("memorize");
    setStepIdx(0);
    setBadCell(null);
    setNudgeCell(null);
    setBarRatio(1);
    setWalkTimeLeft(cfg.walkLimitSec);
    setFeedback(
      tier === 1
        ? `暗室 ${chamberIdx + 1}/${chambers.length}：记清发光白漆路线，忽略干裂假石砖！`
        : `深窟 ${chamberIdx + 1}/${chambers.length}：紧盯明亮白漆真迹，切莫被风化灰漆误导！`
    );

    let rafId = 0;
    const memStart = performance.now();
    let walkStart = 0;

    const tick = (now) => {
      if (doneRef.current) return;
      const curPhase = phaseRef.current;

      if (curPhase === "memorize") {
        const elapsed = now - memStart;
        const remRatio = Math.max(0, 1 - elapsed / memorizeMs);
        setBarRatio(remRatio);
        if (elapsed >= memorizeMs) {
          phaseRef.current = "walk";
          walkStart = now;
          setPhase("walk");
          setBarRatio(1);
          setWalkTimeLeft(cfg.walkLimitSec);
          setFeedback("火把微弱！沿记忆逐格踏向「祭坛」（支持点击或方向键）");
          playPageTurn();
        }
      } else if (curPhase === "walk") {
        const elapsedSec = (now - walkStart) / 1000;
        const remSec = Math.max(0, cfg.walkLimitSec - elapsedSec);
        setWalkTimeLeft(remSec);
        setBarRatio(remSec / cfg.walkLimitSec);

        if (remSec <= 3.5 && !lowWarnedRef.current) {
          lowWarnedRef.current = true;
          playRadarAlert(1);
        }

        if (remSec <= 0) {
          doneRef.current = true;
          setFeedback("火把熄灭，暗雾彻底吞没了石室路径…");
          onFailRef.current?.();
          return;
        }
      } else if (curPhase === "cleared") {
        return;
      }

      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [chamberIdx, chambers.length, cfg.walkLimitSec, memorizeMs, tier]);

  const handleStepTile = useCallback(
    (idx) => {
      if (doneRef.current || phaseRef.current !== "walk") return;
      const activePath = chambers[chamberIdxRef.current].path;
      const curIdx = activePath[stepIdxRef.current];
      const pPos = activePath.indexOf(idx);

      // Ignore already-walked tiles
      if (pPos >= 0 && pPos <= stepIdxRef.current) return;

      // Require orthogonal adjacency from current torch tile so mobile users never suffer far-edge fat-finger fails
      const cur = tileCoord(curIdx, gridSize);
      const tgt = tileCoord(idx, gridSize);
      const manhattan = Math.abs(cur.row - tgt.row) + Math.abs(cur.col - tgt.col);
      if (manhattan !== 1) {
        playClick();
        setNudgeCell(idx);
        window.clearTimeout(nudgeTimerRef.current);
        nudgeTimerRef.current = window.setTimeout(() => setNudgeCell(null), 260);
        setFeedback("只能踏向火把照亮的相邻石砖！");
        return;
      }

      const expected = activePath[stepIdxRef.current + 1];
      if (idx === expected) {
        const nextStep = stepIdxRef.current + 1;
        stepIdxRef.current = nextStep;
        setStepIdx(nextStep);
        setBadCell(null);

        if (nextStep >= activePath.length - 1) {
          // Reached Altar!
          phaseRef.current = "cleared";
          setPhase("cleared");
          const isFinal = chamberIdxRef.current + 1 >= chambers.length;
          if (isFinal) {
            doneRef.current = true;
            playResonance(true);
            setFeedback("所有暗室贯通！成功踏上神隐祭坛！");
            onWinRef.current?.();
          } else {
            playGainMaterialize();
            setFeedback(`突破第 ${chamberIdxRef.current + 1} 座暗室！火把重燃，步入更深迷窟…`);
            window.clearTimeout(clearTimerRef.current);
            clearTimerRef.current = window.setTimeout(() => {
              if (!doneRef.current) {
                setChamberIdx((c) => c + 1);
              }
            }, 480);
          }
        } else {
          playDialClick();
          const left = activePath.length - 1 - nextStep;
          setFeedback(left <= 2 ? `祭坛就在咫尺！还剩 ${left} 步！` : `稳稳踏中白漆！距离祭坛还剩 ${left} 步`);
        }
      } else {
        // Stepped on wrong adjacent tile!
        const hitDecoy = chambers[chamberIdxRef.current].decoys.includes(idx);
        const nextM = mistakesRef.current + 1;
        mistakesRef.current = nextM;
        setMistakes(nextM);
        setBadCell(idx);
        setStageShake(true);

        window.clearTimeout(badTimerRef.current);
        badTimerRef.current = window.setTimeout(() => setBadCell(null), 440);
        window.clearTimeout(shakeTimerRef.current);
        shakeTimerRef.current = window.setTimeout(() => setStageShake(false), 360);

        if (nextM >= maxMistakes) {
          doneRef.current = true;
          setFeedback(
            hitDecoy
              ? "踩中风化假漆陷阱！一阵古风将你卷回了洞口…"
              : "踏偏暗砖触发神隐旋风，退回了洞窟之外…"
          );
          onFailRef.current?.();
          return;
        }

        playBubbleMistake();
        setFeedback(
          hitDecoy
            ? "那是暗淡残漆假标记！切莫踩偏，快寻真正的白漆方向！"
            : "暗砖松动！这不是白漆路线，换一侧相邻石砖！"
        );
      }
    },
    [chambers, gridSize, maxMistakes]
  );

  // Arrow keys & WASD support during walk phase
  useEffect(() => {
    const onKeyDown = (e) => {
      if (doneRef.current || phaseRef.current !== "walk") return;
      let dr = 0;
      let dc = 0;
      if (e.key === "ArrowUp" || e.key === "w" || e.key === "W") dr = -1;
      else if (e.key === "ArrowDown" || e.key === "s" || e.key === "S") dr = 1;
      else if (e.key === "ArrowLeft" || e.key === "a" || e.key === "A") dc = -1;
      else if (e.key === "ArrowRight" || e.key === "d" || e.key === "D") dc = 1;
      else return;

      e.preventDefault();
      const activePath = chambers[chamberIdxRef.current].path;
      const cur = tileCoord(activePath[stepIdxRef.current], gridSize);
      const nr = cur.row + dr;
      const nc = cur.col + dc;
      if (nr < 0 || nr >= gridSize || nc < 0 || nc >= gridSize) return;
      handleStepTile(nr * gridSize + nc);
    };

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [chambers, gridSize, handleStepTile]);

  const totalCells = gridSize * gridSize;
  const totalSteps = path.length - 1;
  const currentTileIdx = path[stepIdx];
  const currentCoord = tileCoord(currentTileIdx, gridSize);
  const torchX = ((currentCoord.col + 0.5) / gridSize) * 100;
  const torchY = ((currentCoord.row + 0.5) / gridSize) * 100;
  const mistakesLeft = Math.max(0, maxMistakes - mistakes);
  const walkLow = phase === "walk" && walkTimeLeft <= 4;

  const fullPaintPoints = useMemo(() => buildPolylinePoints(path, gridSize), [path, gridSize]);
  const walkedPoints = useMemo(
    () => buildPolylinePoints(path.slice(0, stepIdx + 1), gridSize),
    [path, stepIdx, gridSize]
  );

  return (
    <div className="dt-arena dt-arena--violet">
      {/* Compact Cavern HUD */}
      <div className="tb-hud">
        <span className="dt-pill is-good">
          <Compass size={13} aria-hidden="true" />
          <span className="tb-num">
            暗室 {chamberIdx + 1}/{chambers.length} · {gridSize}×{gridSize}
          </span>
        </span>
        <span className={"dt-pill " + (walkLow ? "is-danger" : phase === "memorize" ? "is-hot" : "")}>
          <Clock size={13} aria-hidden="true" />
          <span className="tb-num">
            {phase === "memorize"
              ? `记忆 ${(barRatio * (memorizeMs / 1000)).toFixed(1)}s`
              : `限时 ${walkTimeLeft.toFixed(1)}s`}
          </span>
        </span>
        <span className={"dt-pill " + (mistakesLeft <= 1 ? "is-danger" : "is-warn")}>
          <Shield size={13} aria-hidden="true" />
          <span className="tb-num">容错 {mistakesLeft}/{maxMistakes}</span>
        </span>
        {perkActive && (
          <span className="dt-pill tb-perk-chip">
            <Sparkles size={12} aria-hidden="true" />
            <span>地图 · 辨伪+延时</span>
          </span>
        )}
      </div>

      {/* Rich Parallax Cavern Arena */}
      <div className={"tb-cave-stage" + (stageShake ? " is-shake" : "")}>
        <TrialSceneBackdrop
          cardId="005"
          showMid={true}
          midOpacity={0.34}
          showNear={true}
          nearOpacity={0.62}
          dim={0.48}
        />

        {/* Top flash / walk countdown strip */}
        <div className="tb-cave-bar-track" aria-hidden="true">
          <div
            className={
              "tb-cave-bar-fill " +
              (phase === "memorize" ? "is-memorize" : walkLow ? "is-low" : "is-walk")
            }
            style={{ transform: `scaleX(${Math.max(0, Math.min(1, barRatio)).toFixed(4)})` }}
          />
        </div>

        {/* Phase Banner */}
        <div className={"tb-cave-phase-banner is-" + phase}>
          <span className="tb-cave-phase-left">
            <Flame size={14} aria-hidden="true" />
            <span>
              {phase === "memorize"
                ? "白漆显形 · 速记真迹！"
                : phase === "cleared"
                  ? "祭坛点亮 · 暗室贯通！"
                  : "火把微光 · 沿白漆逐格前行"}
            </span>
          </span>
          <span className="tb-cave-phase-right">
            {phase === "memorize" ? `${totalSteps} 步迷廊` : `${stepIdx} / ${totalSteps} 步`}
          </span>
        </div>

        {/* Stone Tile Board */}
        <div className={"tb-cave-board-shell is-size-" + gridSize}>
          <div className="tb-cave-board">
            {/* Luminescent Paint Trail SVG */}
            <svg
              className="tb-cave-trail-svg"
              viewBox={`0 0 ${gridSize * 100} ${gridSize * 100}`}
              aria-hidden="true"
            >
              {phase === "memorize" && (
                <polyline className="tb-cave-paint-line" points={fullPaintPoints} />
              )}
              {phase !== "memorize" && stepIdx > 0 && (
                <polyline className="tb-cave-walked-line" points={walkedPoints} />
              )}
            </svg>

            {/* Warm Flickering Torchlight Halo during walk */}
            {phase !== "memorize" && (
              <div
                className="tb-cave-torch-carrier"
                style={{ transform: `translate3d(${torchX.toFixed(2)}%, ${torchY.toFixed(2)}%, 0)` }}
                aria-hidden="true"
              >
                <div className="tb-cave-torch-halo" />
              </div>
            )}

            {/* Stone Tile Grid */}
            <div
              className={"tb-cave-grid is-size-" + gridSize}
              role="grid"
              aria-label="神隐之洞石砖迷廊"
            >
              {Array.from({ length: totalCells }, (_, idx) => {
                const pPos = path.indexOf(idx);
                const isStart = idx === path[0];
                const isGoal = idx === path[path.length - 1];
                const isPaint = phase === "memorize" && pPos >= 0;
                const isDecoy = phase === "memorize" && decoySet.has(idx);
                const isWalked = phase !== "memorize" && pPos >= 0 && pPos <= stepIdx;
                const isCurrent = phase === "walk" && idx === currentTileIdx;
                const isClearedLit = phase === "cleared" && pPos >= 0;

                // Torchlight distance illumination during walk phase
                let lightClass = "";
                if (phase === "walk" && !isWalked && !isCurrent) {
                  const tc = tileCoord(idx, gridSize);
                  const d = Math.hypot(tc.row - currentCoord.row, tc.col - currentCoord.col);
                  if (d <= 1.05) lightClass = "is-lit-near";
                  else if (d <= 1.5) lightClass = "is-lit-mid";
                  else lightClass = "is-in-shadow";
                }

                const classes = [
                  "tb-cave-cell",
                  isStart ? "is-start" : "",
                  isGoal ? "is-goal" : "",
                  isPaint ? "is-paint" : "",
                  isDecoy ? (cfg.decoyStyle === "crack" ? "is-decoy-crack" : "is-decoy-smear") : "",
                  isDecoy && perkActive ? "is-perk-decoy" : "",
                  isWalked && !isCurrent ? "is-walked" : "",
                  isCurrent ? "is-current" : "",
                  isClearedLit ? "is-cleared-lit" : "",
                  lightClass,
                  badCell === idx ? "is-bad" : "",
                  nudgeCell === idx ? "is-nudge" : "",
                ]
                  .filter(Boolean)
                  .join(" ");

                const disabled = phase !== "walk" || isWalked || isCurrent;

                return (
                  <button
                    key={idx}
                    type="button"
                    className={classes}
                    disabled={disabled}
                    onClick={() => handleStepTile(idx)}
                    aria-label={
                      isStart
                        ? "洞口起点"
                        : isGoal
                          ? "祭坛终点"
                          : `石砖 ${Math.floor(idx / gridSize) + 1}-${(idx % gridSize) + 1}`
                    }
                  >
                    {isCurrent ? (
                      <Flame size={gridSize >= 6 ? 16 : 19} strokeWidth={2.5} aria-hidden="true" />
                    ) : isStart ? (
                      <span className="tb-cave-tag">洞口</span>
                    ) : isGoal ? (
                      <span className="tb-cave-tag">祭坛</span>
                    ) : isClearedLit ? (
                      <Check size={gridSize >= 6 ? 14 : 16} strokeWidth={3} aria-hidden="true" />
                    ) : isPaint ? (
                      <span className="tb-cave-paint-daub" aria-hidden="true">
                        <Check size={gridSize >= 6 ? 11 : 13} strokeWidth={3} />
                      </span>
                    ) : isDecoy ? (
                      <DecoyGlyph style={cfg.decoyStyle} />
                    ) : isWalked ? (
                      <Check size={gridSize >= 6 ? 13 : 15} strokeWidth={3} aria-hidden="true" />
                    ) : null}
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      </div>

      <p className="dt-feedback" aria-live="polite">
        {feedback}
      </p>
    </div>
  );
}
