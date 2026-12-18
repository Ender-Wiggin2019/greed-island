import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Clock, Shield } from "lucide-react";
import { TrialPropGlyph } from "../../IslandGlyphs";
import { TrialArtSprite, TrialSceneBackdrop, useTrialParallaxArt } from "../TrialSceneBackdrop";
import {
  playBubbleMistake,
  playBubblePop,
  playGainMaterialize,
  playPageTurn,
  playResonance,
  playStampThud,
} from "../../../utils/sound";
import "../../../styles/trials-group-f.css";

/* ============================================================================
 * 031 给死者的往返明信片 · 彼岸邮戳回响 (PostcardMemoryGame)
 *
 * Explicit state machine: "showing" | "input" | "round_clear" | "won" | "failed"
 *   - Stage 1: 3 rounds [3, 4, 5], 540ms cadence, generous 12s reply timer on Round 3
 *   - Stage 2: 3 rounds [4, 5, 6], 420ms cadence, 10s reply timer per round
 *   - Stage 3: 4 rounds [4, 5, 6, 7], 320ms cadence, 9s reply timer per round
 *   - Perk (020 替身之盔): +30% slower demo cadence & +3s extra reply time
 * ============================================================================ */

const POST_SEALS = [
  { id: 0, key: "1", prop: "moon", label: "星月戳", tone: "sun", pitch: 0, pan: -0.42 },
  { id: 1, key: "2", prop: "sail", label: "孤帆戳", tone: "sea", pitch: 2, pan: -0.14 },
  { id: 2, key: "3", prop: "leaf", label: "银叶戳", tone: "leaf", pitch: 5, pan: 0.14 },
  { id: 3, key: "4", prop: "watch", label: "怀表戳", tone: "violet", pitch: 7, pan: 0.42 },
];

const STAGE_CONFIG = {
  1: { lengths: [3, 4, 5], stepMs: 540, replySecs: [null, null, 12] },
  2: { lengths: [4, 5, 6], stepMs: 420, replySecs: [10, 10, 10] },
  3: { lengths: [4, 5, 6, 7], stepMs: 320, replySecs: [9, 9, 9, 9] },
};

function generateSequence(len) {
  const out = [];
  for (let i = 0; i < len; i++) {
    let pick = Math.floor(Math.random() * 4);
    // Avoid 3 identical seals in a row so every round has clear melodic rhythm
    if (i >= 2 && out[i - 1] === pick && out[i - 2] === pick) {
      pick = (pick + 1 + Math.floor(Math.random() * 3)) % 4;
    }
    out.push(pick);
  }
  return out;
}

export default function PostcardMemoryGame({
  difficulty = 1,
  perkActive = false,
  onWin,
  onFail,
}) {
  const level = difficulty >= 3 ? 3 : difficulty === 2 ? 2 : 1;
  const cfg = STAGE_CONFIG[level];
  const stepMs = perkActive ? Math.round(cfg.stepMs * 1.3) : cfg.stepMs;

  const art = useTrialParallaxArt("031");

  const [roundIdx, setRoundIdx] = useState(0);
  const baseReplySec = cfg.replySecs[roundIdx] ?? null;
  const replySec = baseReplySec != null ? baseReplySec + (perkActive ? 3 : 0) : null;
  const replyDurationMs = replySec != null ? replySec * 1000 : 0;

  const [seq, setSeq] = useState(() => generateSequence(cfg.lengths[0]));
  const [phase, setPhase] = useState("showing"); // showing | input | round_clear | won | failed
  const [demoSlotIdx, setDemoSlotIdx] = useState(-1);
  const [litSeal, setLitSeal] = useState(null); // { id, burstKey } | null
  const [inputStep, setInputStep] = useState(0);
  const [badSeal, setBadSeal] = useState(null);
  const [timeRatio, setTimeRatio] = useState(1);
  const [secLeft, setSecLeft] = useState(replySec ?? 0);
  const [feedback, setFeedback] = useState("暮色铜灯亮起，聆听并记住邮戳依次闪耀的顺序…");

  const doneRef = useRef(false);
  const phaseRef = useRef("showing");
  const seqRef = useRef(seq);
  const inputStepRef = useRef(0);
  const roundIdxRef = useRef(0);
  const burstSeqRef = useRef(1);
  const timersRef = useRef(new Set());
  const pulseTimerRef = useRef(0);
  const rafRef = useRef(0);
  const onWinRef = useRef(onWin);
  const onFailRef = useRef(onFail);

  onWinRef.current = onWin;
  onFailRef.current = onFail;

  const scheduleTimer = useCallback((fn, delay) => {
    const id = window.setTimeout(() => {
      timersRef.current.delete(id);
      fn();
    }, delay);
    timersRef.current.add(id);
    return id;
  }, []);

  const clearAllTimers = useCallback(() => {
    timersRef.current.forEach((id) => window.clearTimeout(id));
    timersRef.current.clear();
    if (pulseTimerRef.current) {
      window.clearTimeout(pulseTimerRef.current);
      pulseTimerRef.current = 0;
    }
    if (rafRef.current) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = 0;
    }
  }, []);

  useEffect(() => {
    return () => {
      doneRef.current = true;
      clearAllTimers();
    };
  }, [clearAllTimers]);

  const finishFail = useCallback(
    (msg) => {
      if (doneRef.current) return;
      doneRef.current = true;
      phaseRef.current = "failed";
      setPhase("failed");
      setFeedback(msg);
      clearAllTimers();
      playBubbleMistake();
      scheduleTimer(() => {
        onFailRef.current?.();
      }, 280);
    },
    [clearAllTimers, scheduleTimer],
  );

  const finishWin = useCallback(() => {
    if (doneRef.current) return;
    doneRef.current = true;
    phaseRef.current = "won";
    setPhase("won");
    setFeedback("最后一枚火漆落印，彼岸回信随暖风翩然送达！");
    clearAllTimers();
    playResonance(true);
    scheduleTimer(() => {
      onWinRef.current?.();
    }, 300);
  }, [clearAllTimers, scheduleTimer]);

  // Playback sequence for each round
  useEffect(() => {
    if (doneRef.current) return undefined;
    const len = cfg.lengths[roundIdx];
    const roundBaseReply = cfg.replySecs[roundIdx] ?? null;
    const roundReplySec = roundBaseReply != null ? roundBaseReply + (perkActive ? 3 : 0) : null;
    const nextSeq = generateSequence(len);
    seqRef.current = nextSeq;
    roundIdxRef.current = roundIdx;
    inputStepRef.current = 0;
    phaseRef.current = "showing";

    setSeq(nextSeq);
    setInputStep(0);
    setBadSeal(null);
    setDemoSlotIdx(-1);
    setLitSeal(null);
    setPhase("showing");
    setTimeRatio(1);
    setSecLeft(roundReplySec ?? 0);
    const isFinalTimedStage1 = level === 1 && roundReplySec != null;
    setFeedback(
      isFinalTimedStage1
        ? `终封回响（第 ${roundIdx + 1}/${cfg.lengths.length} 封）：凝神记住 ${len} 枚邮戳，本封限时 ${roundReplySec} 秒！`
        : `第 ${roundIdx + 1}/${cfg.lengths.length} 封：凝神聆听 ${len} 枚彼岸邮戳回响…`,
    );

    const localTimers = [];
    const leadMs = roundIdx === 0 ? 460 : 380;
    const holdMs = Math.max(165, Math.round(stepMs * 0.62));

    nextSeq.forEach((sealId, idx) => {
      const startAt = leadMs + idx * stepMs;
      let stepBurstKey = 0;
      const tOn = window.setTimeout(() => {
        if (doneRef.current) return;
        const seal = POST_SEALS[sealId];
        burstSeqRef.current += 1;
        stepBurstKey = burstSeqRef.current;
        setDemoSlotIdx(idx);
        setLitSeal({ id: sealId, burstKey: stepBurstKey });
        playBubblePop("white", seal.pitch, seal.pan);
      }, startAt);
      const tOff = window.setTimeout(() => {
        if (doneRef.current) return;
        setLitSeal((cur) => (cur && cur.burstKey === stepBurstKey ? null : cur));
      }, startAt + holdMs);
      localTimers.push(tOn, tOff);
    });

    const readyAt = leadMs + nextSeq.length * stepMs + 160;
    const tReady = window.setTimeout(() => {
      if (doneRef.current) return;
      phaseRef.current = "input";
      setDemoSlotIdx(-1);
      setLitSeal(null);
      setPhase("input");
      setFeedback(
        roundReplySec != null
          ? `轮到盖印！在 ${roundReplySec} 秒内按原序落下 ${len} 枚火漆（支持按键 1-4）`
          : `轮到盖印！按刚才的顺序依次点击落下 ${len} 枚火漆（支持按键 1-4）`,
      );
    }, readyAt);
    localTimers.push(tReady);

    return () => {
      localTimers.forEach((id) => window.clearTimeout(id));
    };
  }, [cfg, level, perkActive, roundIdx, stepMs]);

  // Smooth 60fps reply countdown timer on any timed round (Stage 1 R3, Stage 2 all, Stage 3 all)
  useEffect(() => {
    if (phase !== "input" || !replyDurationMs || doneRef.current) {
      if (rafRef.current) {
        cancelAnimationFrame(rafRef.current);
        rafRef.current = 0;
      }
      return undefined;
    }
    const started = performance.now();
    const deadline = started + replyDurationMs;
    let lastSec = Math.ceil(replyDurationMs / 1000);
    setSecLeft(lastSec);
    setTimeRatio(1);

    const tick = (now) => {
      if (doneRef.current || phaseRef.current !== "input") return;
      const remMs = Math.max(0, deadline - now);
      const ratio = remMs / replyDurationMs;
      setTimeRatio(ratio);
      const ceilSec = Math.ceil(remMs / 1000);
      if (ceilSec !== lastSec) {
        lastSec = ceilSec;
        setSecLeft(ceilSec);
      }
      if (remMs <= 0) {
        finishFail("暮色散尽，火漆冷却凝结——未能及时寄出回信！");
        return;
      }
      rafRef.current = requestAnimationFrame(tick);
    };

    rafRef.current = requestAnimationFrame(tick);
    return () => {
      if (rafRef.current) {
        cancelAnimationFrame(rafRef.current);
        rafRef.current = 0;
      }
    };
  }, [finishFail, phase, replyDurationMs]);

  const tapSeal = useCallback(
    (sealId) => {
      if (doneRef.current || phaseRef.current !== "input") return;
      const seal = POST_SEALS[sealId];
      if (!seal) return;

      burstSeqRef.current += 1;
      const burstKey = burstSeqRef.current;
      setLitSeal({ id: sealId, burstKey });
      if (pulseTimerRef.current) window.clearTimeout(pulseTimerRef.current);
      pulseTimerRef.current = window.setTimeout(() => {
        pulseTimerRef.current = 0;
        setLitSeal((cur) => (cur && cur.burstKey === burstKey ? null : cur));
      }, 240);

      const expected = seqRef.current[inputStepRef.current];
      if (expected === sealId) {
        playStampThud();
        playBubblePop("white", seal.pitch, seal.pan);
        const nextStep = inputStepRef.current + 1;
        inputStepRef.current = nextStep;
        setInputStep(nextStep);

        if (nextStep >= seqRef.current.length) {
          if (roundIdxRef.current + 1 >= cfg.lengths.length) {
            finishWin();
          } else {
            phaseRef.current = "round_clear";
            setPhase("round_clear");
            setFeedback(`第 ${roundIdxRef.current + 1} 封明信片封缄完毕，准备下一封回响…`);
            playGainMaterialize();
            scheduleTimer(() => {
              if (doneRef.current) return;
              playPageTurn(1);
              setRoundIdx((r) => r + 1);
            }, 560);
          }
        } else {
          setFeedback(`「${seal.label}」火漆落印（${nextStep}/${seqRef.current.length}）`);
        }
      } else {
        setBadSeal(sealId);
        finishFail(`按错了「${seal.label}」，明信片上的彼岸印记黯淡消散…`);
      }
    },
    [cfg.lengths.length, finishFail, finishWin, scheduleTimer],
  );

  // Keyboard shortcuts 1 / 2 / 3 / 4
  useEffect(() => {
    const onKeyDown = (e) => {
      if (doneRef.current || phaseRef.current !== "input") return;
      if (e.repeat || e.metaKey || e.ctrlKey || e.altKey) return;
      const idx = ["1", "2", "3", "4"].indexOf(e.key);
      if (idx >= 0) {
        e.preventDefault();
        tapSeal(idx);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [tapSeal]);

  const urgentTimer = phase === "input" && replySec != null && secLeft <= 3;
  const activeTone = useMemo(() => {
    if (!litSeal) return null;
    return POST_SEALS[litSeal.id]?.tone || null;
  }, [litSeal]);

  return (
    <div
      className="dt-arena dt-arena--violet dt-pg-arena"
      style={{ "--pg-accent": art.accent }}
    >
      <div className="dt-hud">
        <span className="dt-pill is-good">
          盖印轮次 {roundIdx + 1} / {cfg.lengths.length}
        </span>
        <span
          className={
            "dt-pill " +
            (phase === "showing"
              ? "is-hot"
              : phase === "input"
                ? "is-ready"
                : phase === "round_clear" || phase === "won"
                  ? "is-good"
                  : "is-danger")
          }
        >
          {phase === "showing"
            ? demoSlotIdx >= 0
              ? `铜灯回响 ${demoSlotIdx + 1} / ${seq.length}`
              : "铜灯将亮…"
            : phase === "input"
              ? `已落火漆 ${inputStep} / ${seq.length}`
              : phase === "round_clear" || phase === "won"
                ? "封缄完成"
                : "火漆碎裂"}
        </span>
        {replySec != null && (
          <span className={"dt-pill dt-pg-timer-pill " + (urgentTimer ? "is-danger" : phase === "input" ? "is-warn" : "")}>
            <Clock size={12} aria-hidden="true" />
            <span>{phase === "input" ? `余时 ${secLeft}s` : `限时 ${replySec}s`}</span>
          </span>
        )}
        {perkActive && (
          <span className="dt-pill is-calm">
            <Shield size={12} aria-hidden="true" />
            <span>替身之盔 · 缓拍 +3s</span>
          </span>
        )}
      </div>

      <div
        className={[
          "dt-pg-desk",
          activeTone ? `is-glow-${activeTone}` : "",
          phase === "round_clear" || phase === "won" ? "is-celebrate" : "",
          phase === "failed" ? "is-failed" : "",
        ]
          .filter(Boolean)
          .join(" ")}
      >
        <TrialSceneBackdrop
          cardId="031"
          showMid={false}
          showNear={true}
          nearOpacity={0.62}
          dim={0.36}
        />

        <div className="dt-pg-lantern-glow" aria-hidden="true" />

        {/* Top Visual Postcard Strip with real 031-mid winged postcard + wax-seal progress slots */}
        <div className="dt-pg-postcard-strip">
          <div className={"dt-pg-sprite-frame" + (inputStep > 0 ? " is-stamped-tilt" : "")}>
            <TrialArtSprite
              cardId="031"
              layer="mid"
              className="dt-pg-card-art"
              alt="给死者的往返明信片"
            />
          </div>

          <div className="dt-pg-wax-panel">
            <div className="dt-pg-wax-head">
              <span className="dt-pg-wax-title">
                彼岸回信 · 第 {roundIdx + 1}/{cfg.lengths.length} 封
              </span>
              <span className="dt-pg-wax-phase">
                {phase === "showing" ? "倾听回响" : phase === "input" ? "逐一盖印" : phase === "failed" ? "印记消散" : "已封缄"}
              </span>
            </div>

            <div
              className={"dt-pg-wax-slots" + (seq.length >= 6 ? " is-dense" : "")}
              aria-label="火漆邮戳进度"
            >
              {seq.map((sealId, idx) => {
                const seal = POST_SEALS[sealId];
                const isStamped = idx < inputStep;
                const isEchoing = phase === "showing" && idx === demoSlotIdx;
                const isCurrent = phase === "input" && idx === inputStep;
                const isFailedSlot = phase === "failed" && idx === inputStep;
                return (
                  <div
                    key={`${roundIdx}-${idx}`}
                    className={[
                      "dt-pg-wax-slot",
                      isStamped ? `is-stamped is-${seal.tone}` : "",
                      isEchoing ? "is-echoing" : "",
                      isCurrent ? "is-current" : "",
                      isFailedSlot ? "is-cracked" : "",
                    ]
                      .filter(Boolean)
                      .join(" ")}
                  >
                    {isStamped ? (
                      <span className="dt-pg-wax-emblem">
                        <TrialPropGlyph kind={seal.prop} size={seq.length >= 6 ? 12 : 14} />
                      </span>
                    ) : (
                      <span className="dt-pg-wax-index">{idx + 1}</span>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        </div>

        {/* Input Countdown Bar on timed rounds */}
        {replySec != null && (
          <div
            className={
              "dt-pg-timer-track" +
              (phase !== "input" ? " is-standby" : "") +
              (urgentTimer ? " is-urgent" : "")
            }
            aria-hidden="true"
          >
            <span
              className="dt-pg-timer-fill"
              style={{ transform: `scaleX(${(phase === "input" ? timeRatio : 1).toFixed(4)})` }}
            />
          </div>
        )}

        {/* 4 Ornate Brass-and-Wax Postmark Stamps */}
        <div className="dt-pg-stamps" role="group" aria-label="四枚彼岸邮戳">
          {POST_SEALS.map((s) => {
            const isLit = litSeal?.id === s.id;
            const isBad = badSeal === s.id;
            return (
              <button
                key={s.id}
                type="button"
                className={[
                  "dt-pg-stamp",
                  `is-${s.tone}`,
                  isLit ? "is-lit" : "",
                  isBad ? "is-bad" : "",
                  phase === "input" ? "is-ready" : "",
                ]
                  .filter(Boolean)
                  .join(" ")}
                disabled={phase !== "input"}
                aria-label={`${s.label}（快捷键 ${s.key}）`}
                onPointerDown={(e) => {
                  if (e.pointerType === "mouse" && e.button !== 0) return;
                  e.preventDefault();
                  tapSeal(s.id);
                }}
                onKeyDown={(e) => {
                  if (e.key === "Enter" || e.key === " ") {
                    e.preventDefault();
                    tapSeal(s.id);
                  }
                }}
              >
                <span className="dt-pg-keycap">{s.key}</span>
                {isLit && (
                  <span key={litSeal.burstKey} className="dt-pg-burst" aria-hidden="true" />
                )}
                <span className="dt-pg-medallion">
                  <TrialPropGlyph kind={s.prop} size={28} />
                </span>
                <b className="dt-pg-stamp-label">{s.label}</b>
              </button>
            );
          })}
        </div>
      </div>

      <p className="dt-feedback" aria-live="polite">
        {feedback}
      </p>
    </div>
  );
}
