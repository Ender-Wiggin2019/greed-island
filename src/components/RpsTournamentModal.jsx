import React, { useEffect, useMemo, useRef, useState } from "react";
import { Check, Crown, HelpCircle, Lock, Scale, ShieldAlert, Sparkles, X } from "lucide-react";
import {
  ANTOKIBA_RPS_STAGES,
  ANTOKIBA_STEREO_PRIZE_CARD_ID,
  RPS_HANDS,
  RPS_HAND_LIST,
  RPS_SCALES_CARD_ID,
  RPS_SCALES_SEAL_SPELL_ID,
  RPS_TOTAL_ROUNDS,
  getMapArenaStageSpec,
  getOpponentForRound,
} from "../domain/island-map.ts";
import { displayURL, thumbURL } from "../game";
import { prefersReducedMotion } from "../utils/coin-fx";
import { getParallaxCardAsset } from "../utils/parallax-cards.ts";
import { stereoAction } from "../utils/stereo-motion.js";
import { acquireScrollLock } from "../utils/scroll-lock";
import {
  playAffixLine,
  playAffixOmen,
  playBubbleMistake,
  playClick,
  playGainMaterialize,
  playGlassShatter,
  playPageTurn,
} from "../utils/sound";
import { Coin, Coins } from "./Coin";
import { RpsHandGlyph, TrophyCupGlyph } from "./IslandGlyphs";
import StereoDetailFace from "./StereoDetailFace";
import MapChallengeButton from "./MapChallengeButton";
import "../styles/island-map.css";

const WINDUP_CHANTS = ["最初是石头…", "猜猜——", "拳！"];

function anchorPointOf(el) {
  if (!el || typeof el.getBoundingClientRect !== "function") return null;
  const r = el.getBoundingClientRect();
  if (!(r.width > 0 || r.height > 0)) return null;
  return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
}

/**
 * Antokiba Daily Rock-Paper-Scissors Tournament Minigame Modal (8-Round Knockout).
 *
 * Explicit Choreography State Machine (`phase`):
 *   - "idle"    : Waiting for the player's throw; opponent hand shrouded in tension.
 *   - "windup"  : 3-beat Jajanken countdown ("最初是石头…" -> "猜猜——" -> "拳！")
 *                 with synchronized fist pumps and charging arena aura.
 *   - "clash"   : Explosive hand snap-open + impact shockwave + round verdict;
 *                 holds for a brief savor beat on win so the player sees the clash
 *                 before the next round's challenger steps onto the stage.
 *
 * @param {{
 *   match: any,
 *   rpsStats: any,
 *   byId: ReadonlyMap<string, any> | null,
 *   coins?: number | null,
 *   now?: number,
 *   onStart?: (retry?: import("../domain/island-map.ts").MapRetryRequest, stage?: import("../domain/island-map.ts").MapArenaStage) => Promise<any>,
 *   onPlay?: (hand: any, el?: any) => Promise<any>,
 *   onInspectCard?: ((card: any, variant: string) => void) | null,
 *   onClose?: () => void,
 * }} props
 */
export default function RpsTournamentModal({
  match: initialMatch,
  rpsStats,
  byId,
  coins = null,
  now,
  onStart,
  onPlay,
  onInspectCard = null,
  onClose,
}) {
  const [match, setMatch] = useState(initialMatch || null);
  const [phase, setPhase] = useState("idle"); // idle | windup | clash | resetting
  const [pickedHand, setPickedHand] = useState(null);
  const [windupBeat, setWindupBeat] = useState(0);
  const [clashLog, setClashLog] = useState(null);
  const [clashSeq, setClashSeq] = useState(0);
  const [error, setError] = useState("");
  const [sealModalOpen, setSealModalOpen] = useState(false);
  const [nextStage, setNextStage] = useState(() => Number(initialMatch?.stage) || rpsStats?.recommendedStage || 1);

  const closeRef = useRef(null);
  const firstHandRef = useRef(null);
  const sealAckRef = useRef(null);
  const sealedKeyRef = useRef("");
  const timersRef = useRef([]);
  const mountedRef = useRef(true);
  const phaseRef = useRef("idle");
  phaseRef.current = phase;

  const clearTimers = () => {
    for (const id of timersRef.current) clearTimeout(id);
    timersRef.current = [];
  };

  const waitMs = (ms) =>
    new Promise((resolve) => {
      if (ms <= 0) {
        resolve();
        return;
      }
      const id = setTimeout(resolve, ms);
      timersRef.current.push(id);
    });

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      clearTimers();
    };
  }, []);

  // Only adopt external match prop updates while idle (never yank the arena mid-choreography).
  useEffect(() => {
    if (initialMatch && phaseRef.current === "idle") {
      setMatch(initialMatch);
    }
  }, [initialMatch]);

  useEffect(() => {
    const prevFocus = document.activeElement;
    const release = acquireScrollLock();
    const raf = requestAnimationFrame(() => {
      (firstHandRef.current || closeRef.current)?.focus({ preventScroll: true });
    });
    return () => {
      cancelAnimationFrame(raf);
      release();
      if (prevFocus instanceof HTMLElement && prevFocus !== document.body && prevFocus.isConnected) {
        prevFocus.focus({ preventScroll: true });
      }
    };
  }, []);

  const totalRounds = Math.max(1, Number(match?.totalRounds) || ANTOKIBA_RPS_STAGES[0].totalRounds);
  const matchStage = Number(match?.stage) || (totalRounds >= 8 ? 3 : totalRounds >= 7 ? 2 : 1);
  const stageSpec = useMemo(() => getMapArenaStageSpec("antokiba_rps", matchStage) || ANTOKIBA_RPS_STAGES[0], [matchStage]);
  const stageList = useMemo(() => (Array.isArray(rpsStats?.stages) && rpsStats.stages.length === 3 ? rpsStats.stages : null), [rpsStats?.stages]);
  const currentRound = Math.max(1, Math.min(totalRounds, Number(match?.round) || 1));
  const status = match?.status || "active";
  const busy = phase !== "idle";

  // Golden Scales (011) activates ONLY when actively carried in Book! deck, and is SEALED on the final round!
  const hasGoldenScales = Boolean(rpsStats?.hasGoldenScales);
  const isFinalRound = currentRound >= totalRounds;
  const scalesSealedThisRound = hasGoldenScales && isFinalRound && status === "active";
  const scalesReadableThisRound = hasGoldenScales && !isFinalRound && status === "active";

  useEffect(() => {
    if (!stageList) return;
    setNextStage((cur) => {
      if (status === "champion" && rpsStats?.recommendedStage) return rpsStats.recommendedStage;
      const valid = stageList.find((s) => s.stage === cur && s.unlocked);
      return valid ? cur : (rpsStats?.recommendedStage || 1);
    });
  }, [stageList, status, rpsStats?.recommendedStage]);

  // Trigger dramatic final-round 「1025 暗幕」 spell-seal interaction once when carrying 011 Golden Scales!
  useEffect(() => {
    if (!scalesSealedThisRound || phase !== "idle") return;
    const key = `${match?.startedAt || 0}:${matchStage}:${totalRounds}`;
    if (sealedKeyRef.current === key) return;
    sealedKeyRef.current = key;
    setSealModalOpen(true);
    playAffixOmen("S");
    const shatterTimer = setTimeout(() => {
      if (mountedRef.current) playGlassShatter();
    }, 180);
    timersRef.current.push(shatterTimer);
    requestAnimationFrame(() => sealAckRef.current?.focus({ preventScroll: true }));
  }, [scalesSealedThisRound, phase, match?.startedAt, matchStage, totalRounds]);

  const opponent = useMemo(() => getOpponentForRound(currentRound, totalRounds), [currentRound, totalRounds]);
  const trackOpponents = useMemo(
    () => Array.from({ length: totalRounds }, (_, i) => getOpponentForRound(i + 1, totalRounds)),
    [totalRounds],
  );
  const lastLog = useMemo(
    () => (Array.isArray(match?.history) && match.history.length > 0 ? match.history[match.history.length - 1] : null),
    [match?.history],
  );
  const latestSameRoundLog = lastLog && lastLog.round === currentRound ? lastLog : null;

  const stereoCard = byId?.get?.(ANTOKIBA_STEREO_PRIZE_CARD_ID) || {
    id: ANTOKIBA_STEREO_PRIZE_CARD_ID,
    number: "083",
    name: "真实之剑",
    rank: "B",
    limit: 22,
  };
  const stereoAsset = useMemo(() => getParallaxCardAsset(ANTOKIBA_STEREO_PRIZE_CARD_ID), []);
  const stereoTapHint = stereoAction(ANTOKIBA_STEREO_PRIZE_CARD_ID);

  async function handleStart(retry, overrideStage = null) {
    if (busy || !onStart) return;
    playClick();
    setPhase("resetting");
    setClashLog(null);
    setPickedHand(null);
    setSealModalOpen(false);
    sealedKeyRef.current = "";
    setError("");
    const chosenStage = overrideStage ?? nextStage ?? matchStage;
    try {
      const res = await onStart(retry, chosenStage);
      if (!mountedRef.current) return;
      if (res?.match) setMatch(res.match);
      playPageTurn();
    } catch (err) {
      if (mountedRef.current) setError(err?.message || "赛场正忙，请稍后再试。");
    } finally {
      if (mountedRef.current) setPhase("idle");
    }
  }

  async function handleThrow(hand, el = null) {
    if (busy || status !== "active" || !onPlay) return;
    const origin = anchorPointOf(el);
    const reduced = prefersReducedMotion();
    clearTimers();
    setError("");
    setPickedHand(hand);
    setClashLog(null);
    setWindupBeat(0);
    setPhase("windup");
    playClick();

    // 3-beat Jajanken tension wind-up: "最初是石头…" -> "猜猜——" -> "拳！"
    if (!reduced) {
      await waitMs(230);
      if (!mountedRef.current) return;
      setWindupBeat(1);
      playClick();

      await waitMs(230);
      if (!mountedRef.current) return;
      setWindupBeat(2);
      playClick();

      await waitMs(210);
      if (!mountedRef.current) return;
    }

    try {
      const res = await onPlay(hand, origin);
      if (!mountedRef.current) return;
      const roundLog = res?.roundResult || null;
      const nextMatch = res?.match || null;
      const outcome = roundLog?.result;

      // Explosive clash reveal against the CURRENT opponent before advancing!
      setClashLog(roundLog);
      setClashSeq((n) => n + 1);
      setPhase("clash");

      if (res?.wonTournament) {
        playAffixLine("SS", { exclusive: true, index: 0 });
      } else if (outcome === "win") {
        playGainMaterialize();
      } else if (outcome === "lose") {
        playBubbleMistake();
      } else {
        playPageTurn();
      }

      // Hold the clash moment long enough for the player to read both hands & impact!
      const holdMs = reduced
        ? 0
        : res?.wonTournament
          ? 760
          : outcome === "win"
            ? 680
            : outcome === "draw"
              ? 460
              : 540;
      if (holdMs > 0) {
        await waitMs(holdMs);
        if (!mountedRef.current) return;
      }

      if (nextMatch) setMatch(nextMatch);
      setPickedHand(null);
      // Clear clashLog after advancing to a new round so the next opponent enters clean
      if (outcome === "win" && !res?.wonTournament) {
        setClashLog(null);
      }
      setPhase("idle");
    } catch (err) {
      if (!mountedRef.current) return;
      setError(err?.message || "出招失败，请再试一次。");
      setPickedHand(null);
      setClashLog(null);
      setPhase("idle");
    }
  }

  useEffect(() => {
    const onKey = (e) => {
      if (sealModalOpen) {
        if (e.key === "Enter" || e.key === " " || e.key === "Escape") {
          e.preventDefault();
          playClick();
          setSealModalOpen(false);
        }
        return;
      }
      if (e.key === "Escape") {
        if (busy) return;
        e.preventDefault();
        playClick();
        onClose?.();
        return;
      }
      if (busy || status !== "active") return;
      if (e.key === "1") {
        e.preventDefault();
        void handleThrow("rock");
      } else if (e.key === "2") {
        e.preventDefault();
        void handleThrow("scissors");
      } else if (e.key === "3") {
        e.preventDefault();
        void handleThrow("paper");
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  const activeDisplayLog = phase === "clash" && clashLog ? clashLog : latestSameRoundLog;
  const drawsInRound = Math.max(0, Number(match?.drawsInRound) || 0);
  const lastWinHand = match?.lastPlayerHand && RPS_HANDS[match.lastPlayerHand] ? match.lastPlayerHand : null;
  const liveTell = (() => {
    if (scalesSealedThisRound) {
      return "「暗幕」黑曜气息笼罩擂台，对手的节奏与手势倾向被彻底遮蔽——最终局全凭直觉决胜！";
    }
    if (currentRound === 6 && drawsInRound > 0) {
      return "首拍打平后他的指节已经完全松开，正准备舒掌反压！";
    }
    if (currentRound === 8 && drawsInRound > 0) {
      return "打平后他立刻收回五指并起双指，锋芒正蓄！";
    }
    if ((currentRound === 4 || currentRound === 5 || currentRound === 7) && lastWinHand) {
      return `${opponent.tacticalTell}（参考你上一轮胜手：${RPS_HANDS[lastWinHand].name}）`;
    }
    return opponent.tacticalTell;
  })();
  // Golden Scales readout — STRICTLY computed and rendered ONLY when carrying 011 Golden Scales on non-final rounds!
  const liveScalesReadout = (() => {
    if (!scalesReadableThisRound) return null;
    if (currentRound === 6 && drawsInRound > 0) {
      return "黄金天秤倾斜锁定：打平后对方极高概率变招改出「布」（仍有小概率虚晃）。";
    }
    if (currentRound === 4 && lastWinHand) {
      const target = RPS_HANDS[lastWinHand].losesTo;
      return `黄金天秤倾斜锁定：上一轮你以「${RPS_HANDS[lastWinHand].name}」取胜，对方极高概率出「${RPS_HANDS[target].name}」反制（仍有小概率变招）。`;
    }
    if (currentRound === 5 && lastWinHand) {
      return `黄金天秤倾斜锁定：对方极高概率模仿你上一轮胜手「${RPS_HANDS[lastWinHand].name}」（仍有小概率变招）。`;
    }
    if (currentRound === 7 && lastWinHand) {
      const bait = RPS_HANDS[lastWinHand].beats;
      return `黄金天秤倾斜锁定：对方预判你会换招，高概率出「${RPS_HANDS[bait].name}」——沿用「${RPS_HANDS[lastWinHand].name}」胜面更大！`;
    }
    return `${opponent.insightNote}（高概率倾斜，仍有小概率变招）`;
  })();
  const oppSpeech = (() => {
    if (phase === "windup") {
      return windupBeat === 0 ? "来吧——最初是石头！" : windupBeat === 1 ? "看紧我的手势……" : "接招！！";
    }
    if (phase === "clash" && clashLog) return clashLog.reaction;
    if (status === "eliminated" && lastLog) return lastLog.reaction;
    if (status === "champion" && lastLog) return lastLog.reaction;
    if (latestSameRoundLog?.result === "draw") return opponent.drawLine;
    return opponent.openingLine;
  })();

  const winsCompleted =
    status === "champion"
      ? totalRounds
      : phase === "clash" && clashLog?.result === "win"
        ? currentRound
        : Math.max(0, currentRound - 1);
  const progressRatio = totalRounds > 1 ? Math.min(1, winsCompleted / (totalRounds - 1)) : 1;
  const reward = match?.rewardClaimed || null;

  return (
    <div
      className="rps-overlay"
      role="dialog"
      aria-modal="true"
      aria-label="安多奇拔每日猜拳大会"
      onClick={(e) => {
        if (e.target === e.currentTarget && !busy) {
          playClick();
          onClose?.();
        }
      }}
    >
      <article className="rps-modal">
        <header className="rps-head">
          <div className="rps-head-title">
            <span>ANTOKIBA · {stageSpec.label}（{totalRounds} 轮制）</span>
            <h2>安多奇拔 · 每日猜拳大会</h2>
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
              aria-label="离开赛场"
              onClick={() => {
                playClick();
                onClose?.();
              }}
            >
              <X size={18} aria-hidden="true" />
            </button>
          </div>
        </header>

        {/* Dynamic 5 / 7 / 8-Round Connected Tournament Track */}
        <div className="rps-track" aria-label={`赛程进度：第 ${currentRound} / ${totalRounds} 轮`}>
          <div className="rps-track-meta">
            <strong className="rps-track-stage">
              {status === "champion"
                ? `${stageSpec.label} ${totalRounds} 轮全胜 · 制霸夺冠！`
                : `第 ${currentRound} / ${totalRounds} 轮 · ${opponent.stageLabel}`}
            </strong>
            <span className="rps-track-score">
              已胜 <b>{winsCompleted}</b> / {totalRounds}
            </span>
          </div>
          <div className="rps-track-rail-wrap">
            <div className="rps-track-rail" aria-hidden="true">
              <span
                className="rps-track-fill"
                style={{ transform: `scaleX(${progressRatio})` }}
              />
            </div>
            <ol className="rps-track-nodes">
              {trackOpponents.map((opp) => {
                const isFinalNode = opp.round === totalRounds;
                const wonStage =
                  status === "champion" ||
                  opp.round < currentRound ||
                  (phase === "clash" && clashLog?.result === "win" && opp.round === currentRound);
                const lostStage =
                  (status === "eliminated" && opp.round === currentRound) ||
                  (phase === "clash" && clashLog?.result === "lose" && opp.round === currentRound);
                const isNow = !wonStage && !lostStage && status === "active" && opp.round === currentRound;
                return (
                  <li
                    key={opp.id}
                    className={
                      "rps-node" +
                      (wonStage ? " is-won" : lostStage ? " is-lost" : isNow ? " is-now" : "") +
                      (isFinalNode ? " is-final" : "")
                    }
                    title={`第 ${opp.round} 轮 · ${opp.stageLabel} (${opp.name})`}
                  >
                    <span className="rps-node-dot">
                      {wonStage ? (
                        <Check size={12} strokeWidth={3} aria-hidden="true" />
                      ) : isFinalNode ? (
                        <Crown size={12} aria-hidden="true" />
                      ) : (
                        opp.round
                      )}
                    </span>
                    <small className="rps-node-lbl">{opp.stageLabel}</small>
                  </li>
                );
              })}
            </ol>
          </div>
        </div>

        <div className="rps-body">
          {status === "champion" ? (
            <section className="rps-victory" aria-live="polite">
              <div className="rps-victory-banner">
                <strong>
                  <Crown size={20} style={{ verticalAlign: "-3px", marginRight: 6 }} aria-hidden="true" />
                  {stageSpec.label} {totalRounds} 轮全胜制霸 · 夺冠！
                </strong>
                <span>
                  {reward?.firstClearForStage || reward?.firstTimeChampion
                    ? `斩获卡包无法抽到的赛场保留卡「真实之剑 · ${stageSpec.rewardLabel}」！`
                    : `再次制霸安多奇拔「${stageSpec.label}」（累计夺冠 ${rpsStats?.championships || 1} 次）`}
                </span>
              </div>

              {lastLog && (
                <div className="rps-clash is-result-win" style={{ width: "100%" }}>
                  <div className="rps-clash-side is-win">
                    <small>决赛绝杀 · 你出</small>
                    <span className={`rps-clash-badge is-hand-${lastLog.playerHand}`}>
                      <RpsHandGlyph hand={lastLog.playerHand} size={28} />
                    </span>
                    <b className={`is-hand-text-${lastLog.playerHand}`}>{RPS_HANDS[lastLog.playerHand].name}</b>
                  </div>
                  <div className="rps-clash-mid">
                    <span className="rps-clash-vs">VS</span>
                    <span className="rps-verdict is-win">决赛胜出</span>
                  </div>
                  <div className="rps-clash-side is-lose">
                    <small>{lastLog.opponentName}</small>
                    <span className={`rps-clash-badge is-hand-${lastLog.opponentHand}`}>
                      <RpsHandGlyph hand={lastLog.opponentHand} size={28} />
                    </span>
                    <b className={`is-hand-text-${lastLog.opponentHand}`}>{RPS_HANDS[lastLog.opponentHand].name}</b>
                  </div>
                </div>
              )}

              {(reward?.firstClearForStage ?? reward?.firstTimeChampion) ? (
                <>
                  {reward?.achievementId && (
                    <div className="imap-stat-pill is-earned">
                      <TrophyCupGlyph size={16} />
                      <span>专属成就已解锁：安多奇拔猜拳王</span>
                    </div>
                  )}

                  <div className="rps-prize-hero">
                    {reward?.stereoCardId ? (
                      <div className="rps-prize-card is-stereo is-hero">
                        <div className="rps-prize-stereo-slot is-hero">
                          {stereoAsset ? (
                            <StereoDetailFace card={stereoCard} asset={stereoAsset} flipped={false} />
                          ) : (
                            <div className="rps-prize-frame">
                              <img src={displayURL(stereoCard.id, "alt")} alt={stereoCard.name} draggable="false" />
                            </div>
                          )}
                        </div>
                        <b>
                          <Sparkles size={15} style={{ verticalAlign: "-2px", marginRight: 5 }} aria-hidden="true" />
                          № {stereoCard.number} {stereoCard.name} · 唯一地图限定立体动画全幅
                        </b>
                        <small>
                          宗师八轮头奖 · 无法从任何卡包抽取 · 拖动观景，轻点{stereoTapHint || "斩裂虚假幻影"}
                        </small>
                        {onInspectCard && (
                          <button
                            type="button"
                            className="gi-btn gi-btn--sm"
                            onClick={() => {
                              playClick();
                              onInspectCard(stereoCard, "stereo");
                            }}
                          >
                            全屏鉴赏限定立体卡
                          </button>
                        )}
                      </div>
                    ) : (
                      <div className="rps-prize-card is-hero">
                        <div className="rps-prize-frame is-hero">
                          <img
                            src={displayURL(stereoCard.id, reward?.canonCardVariant === "normal" ? "normal" : "alt")}
                            alt={stereoCard.name}
                            draggable="false"
                          />
                        </div>
                        <b>
                          <Sparkles size={15} style={{ verticalAlign: "-2px", marginRight: 5 }} aria-hidden="true" />
                          № {stereoCard.number} {stereoCard.name} · {reward?.canonCardVariant === "normal" ? "普通指定卡（赛场保留）" : "全幅异画（赛场保留）"}
                        </b>
                        <small>
                          {reward?.canonCardVariant === "normal"
                            ? "猜拳擂台专属保留卡 · 挑战更高难度可继续解锁全幅异画与立体全幅！"
                            : "进阶七轮专属全幅异画 · 迈向宗师八轮冲击唯一立体动画全幅！"}
                        </small>
                        {onInspectCard && (
                          <button
                            type="button"
                            className="gi-btn gi-btn--sm"
                            onClick={() => {
                              playClick();
                              onInspectCard(stereoCard, reward?.canonCardVariant === "normal" ? "normal" : "alt");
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
                  <span>卫冕冠军奖金已入账</span>
                </div>
              )}

              {stageList && (
                <div className="imap-secret-stages rps-modal-stages" role="radiogroup" aria-label="选择下一场赛事难度">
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
                        <b>{st.label} · {st.totalRounds}轮</b>
                      </span>
                      <em>{st.rewardLabel}</em>
                    </button>
                  ))}
                </div>
              )}

              <div className="rps-actions-row">
                <MapChallengeButton siteId="antokiba_rps" match={match} now={now} coins={coins}
                  busy={busy} onStart={(retry) => handleStart(retry, nextStage)} />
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
              {/* Active / Eliminated Opponent Card (animates cleanly on challenger change) */}
              <section
                key={opponent.id}
                className={"rps-opponent is-enter" + (phase === "windup" ? " is-tense" : "")}
                aria-label={`第 ${currentRound} 轮对手 ${opponent.name}`}
              >
                <div className="rps-opp-avatar">
                  <img src={thumbURL(opponent.avatarCardId, "normal")} alt={opponent.name} draggable="false" />
                </div>
                <div className="rps-opp-copy">
                  <div className="rps-opp-meta">
                    <strong>{opponent.name}</strong>
                    <span>{opponent.stageLabel}对手 · {opponent.title}</span>
                  </div>
                  <p className="rps-opp-quote">「{oppSpeech}」</p>
                  {status === "active" && (
                    <p className="rps-opp-tell">现场观察：{liveTell}</p>
                  )}
                  {scalesReadableThisRound && liveScalesReadout && (
                    <div className="rps-scales-box" role="note" aria-label="黄金天秤感应">
                      <img
                        className="rps-scales-thumb"
                        src={thumbURL(RPS_SCALES_CARD_ID, "normal")}
                        alt="黄金天秤"
                        draggable="false"
                      />
                      <div className="rps-scales-copy">
                        <strong>
                          <Scale size={12} aria-hidden="true" />
                          <span>出战携带 · № 011 黄金天秤</span>
                        </strong>
                        <p>{liveScalesReadout}</p>
                      </div>
                    </div>
                  )}
                  {scalesSealedThisRound && !sealModalOpen && (
                    <div className="rps-scales-sealed" role="note" aria-label="黄金天秤已被临时封印">
                      <img
                        className="rps-scales-thumb"
                        src={thumbURL(RPS_SCALES_SEAL_SPELL_ID, "normal")}
                        alt="暗幕"
                        draggable="false"
                      />
                      <div className="rps-scales-copy">
                        <strong>
                          <ShieldAlert size={12} aria-hidden="true" />
                          <span>№ 1025 暗幕生效 · 黄金天秤已临时封印</span>
                        </strong>
                        <p>对方察觉了你随身携带的天秤，最终局无法获得任何天秤提示，纯靠直觉定胜负！</p>
                      </div>
                    </div>
                  )}
                </div>
              </section>

              {/* Dramatic Final-Round Spell-Seal Cutscene when carrying 011 Golden Scales */}
              {sealModalOpen && scalesSealedThisRound ? (
                <section className="rps-seal-scene" role="alertdialog" aria-label="对方识破黄金天秤并发动暗幕封印">
                  <div className="rps-seal-cards" aria-hidden="true">
                    <div className="rps-seal-card is-spell">
                      <img src={thumbURL(RPS_SCALES_SEAL_SPELL_ID, "normal")} alt="№ 1025 暗幕" draggable="false" />
                      <span>№ 1025 暗幕</span>
                    </div>
                    <span className="rps-seal-arrow">封印</span>
                    <div className="rps-seal-card is-scales">
                      <img src={thumbURL(RPS_SCALES_CARD_ID, "normal")} alt="№ 011 黄金天秤" draggable="false" />
                      <span>№ 011 黄金天秤</span>
                    </div>
                  </div>
                  <div className="rps-seal-copy">
                    <span className="rps-seal-eyebrow">最终局突发事件 · 秘密被识破！</span>
                    <h3>{opponent.name}：「慢着……你带着『黄金天秤』吧！」</h3>
                    <p>
                      「前几轮你的胜率未免准得太离谱了——接我这张咒语卡<strong>『№ 1025 暗幕』</strong>！暂时封印你的天秤力量，最终局就凭真本事堂堂正正一决胜负吧！」
                    </p>
                    <button
                      ref={sealAckRef}
                      type="button"
                      className="gi-btn gi-btn--lg rps-seal-cta"
                      onClick={() => {
                        playClick();
                        setSealModalOpen(false);
                      }}
                    >
                      <ShieldAlert size={16} aria-hidden="true" />
                      <span>直面暗幕 · 迎战最终局！</span>
                    </button>
                  </div>
                </section>
              ) : null}

              {/* Dramatic Live Clash Stage (idle suspense -> 3-beat Jajanken windup -> snap clash) */}
              <section
                key={phase === "clash" ? `clash-${clashSeq}` : phase === "windup" ? "windup" : `idle-${currentRound}`}
                className={
                  "rps-clash" +
                  (phase === "windup" ? ` is-windup is-beat-${windupBeat}` : "") +
                  (phase === "clash" && activeDisplayLog ? ` is-clash is-result-${activeDisplayLog.result}` : "") +
                  (phase === "idle" && activeDisplayLog?.result === "draw" ? " is-result-draw" : "") +
                  (phase === "idle" && status === "eliminated" ? " is-result-lose" : "")
                }
                aria-live="polite"
              >
                {phase === "windup" ? (
                  <>
                    <div className="rps-clash-side is-pumping is-player">
                      <small>你已锁定</small>
                      <span className={`rps-clash-badge is-fist-pump${pickedHand ? ` is-hand-${pickedHand}` : ""}`}>
                        <RpsHandGlyph hand="rock" size={28} />
                      </span>
                      <b className={pickedHand ? `is-hand-text-${pickedHand}` : ""}>
                        {pickedHand ? RPS_HANDS[pickedHand].name : "出招中"}
                      </b>
                    </div>
                    <div className="rps-clash-mid">
                      <span className="rps-charge-ring" aria-hidden="true" />
                      <span className="rps-clash-vs is-chant">
                        {WINDUP_CHANTS[windupBeat] || WINDUP_CHANTS[0]}
                      </span>
                      <span className="rps-verdict is-windup">
                        {windupBeat < 2 ? "气势蓄力中" : "胜负即分！"}
                      </span>
                    </div>
                    <div className="rps-clash-side is-pumping is-opp">
                      <small>{opponent.name}</small>
                      <span className="rps-clash-badge is-fist-pump is-mirrored">
                        <RpsHandGlyph hand="rock" size={28} />
                      </span>
                      <b>出招蓄力</b>
                    </div>
                  </>
                ) : activeDisplayLog ? (
                  <>
                    <div
                      className={
                        "rps-clash-side" +
                        (activeDisplayLog.result === "win"
                          ? " is-win is-snap"
                          : activeDisplayLog.result === "lose"
                            ? " is-lose is-recoil"
                            : " is-draw is-snap")
                      }
                    >
                      <small>本轮你出</small>
                      <span className={`rps-clash-badge is-hand-${activeDisplayLog.playerHand}`}>
                        <RpsHandGlyph hand={activeDisplayLog.playerHand} size={28} />
                      </span>
                      <b className={`is-hand-text-${activeDisplayLog.playerHand}`}>
                        {RPS_HANDS[activeDisplayLog.playerHand].name}
                      </b>
                    </div>
                    <div className="rps-clash-mid">
                      {phase === "clash" && (
                        <span className={"rps-impact-ring is-" + activeDisplayLog.result} aria-hidden="true" />
                      )}
                      <span className="rps-clash-vs">VS</span>
                      <span className={"rps-verdict is-slam is-" + activeDisplayLog.result}>
                        {activeDisplayLog.result === "win"
                          ? currentRound >= totalRounds
                            ? "决赛绝杀！"
                            : `胜出！晋级第 ${currentRound + 1} 轮`
                          : activeDisplayLog.result === "draw"
                            ? "平局！立刻重出"
                            : "遗憾落败"}
                      </span>
                    </div>
                    <div
                      className={
                        "rps-clash-side" +
                        (activeDisplayLog.result === "lose"
                          ? " is-win is-snap"
                          : activeDisplayLog.result === "win"
                            ? " is-lose is-recoil"
                            : " is-draw is-snap")
                      }
                    >
                      <small>{activeDisplayLog.opponentName}</small>
                      <span className={`rps-clash-badge is-hand-${activeDisplayLog.opponentHand}`}>
                        <RpsHandGlyph hand={activeDisplayLog.opponentHand} size={28} />
                      </span>
                      <b className={`is-hand-text-${activeDisplayLog.opponentHand}`}>
                        {RPS_HANDS[activeDisplayLog.opponentHand].name}
                      </b>
                    </div>
                  </>
                ) : (
                  <>
                    <div className="rps-clash-side is-ready">
                      <small>你的出招</small>
                      <span className="rps-clash-badge is-idle-bob">
                        <RpsHandGlyph hand="rock" size={26} />
                      </span>
                      <b>蓄势待发</b>
                    </div>
                    <div className="rps-clash-mid">
                      <span className="rps-clash-vs">VS</span>
                      <span className="rps-verdict is-standby">
                        {lastLog && lastLog.result === "win"
                          ? `已连胜 ${winsCompleted} 轮`
                          : `连胜 ${totalRounds} 轮夺冠`}
                      </span>
                    </div>
                    <div className="rps-clash-side is-ready">
                      <small>{opponent.name}</small>
                      <span className="rps-clash-badge is-shroud is-idle-bob">
                        <HelpCircle size={26} aria-hidden="true" />
                      </span>
                      <b>暗藏杀招</b>
                    </div>
                  </>
                )}
              </section>

              {status === "eliminated" && phase === "idle" ? (
                <>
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
                            <b>{st.label} · {st.totalRounds}轮</b>
                          </span>
                          <em>{st.rewardLabel}</em>
                        </button>
                      ))}
                    </div>
                  )}
                  <div className="rps-actions-row">
                    <MapChallengeButton siteId="antokiba_rps" match={match} now={now} coins={coins}
                      busy={busy} onStart={(retry) => handleStart(retry, nextStage)} />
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
                </>
              ) : (
                <div className="rps-hands-grid" role="group" aria-label="选择猜拳手势">
                  {RPS_HAND_LIST.map((handId, idx) => {
                    const meta = RPS_HANDS[handId];
                    const isPicked = pickedHand === handId;
                    const isDimmed = Boolean(pickedHand && !isPicked);
                    return (
                      <button
                        key={handId}
                        ref={idx === 0 ? firstHandRef : undefined}
                        type="button"
                        className={
                          `rps-hand-btn is-hand-${handId}` +
                          (isPicked ? " is-picked" : "") +
                          (isDimmed ? " is-dimmed" : "")
                        }
                        disabled={busy || sealModalOpen}
                        onClick={(e) => void handleThrow(handId, e.currentTarget)}
                      >
                        <span className="rps-hand-key">{idx + 1}</span>
                        <span className="rps-hand-icon">
                          <RpsHandGlyph hand={handId} size={32} />
                        </span>
                        <strong>{meta.name}</strong>
                        <small>{isPicked ? "出招锁定！" : meta.shout}</small>
                      </button>
                    );
                  })}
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
