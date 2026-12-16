import React, { useEffect, useMemo, useRef, useState } from "react";
import { Check, Crown, HelpCircle, RotateCcw, Sparkles, X } from "lucide-react";
import {
  ANTOKIBA_STEREO_PRIZE_CARD_ID,
  RPS_HANDS,
  RPS_HAND_LIST,
  RPS_OPPONENTS,
  RPS_TOTAL_ROUNDS,
  getOpponentForRound,
} from "../domain/island-map.ts";
import { displayURL, thumbURL } from "../game";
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
import { RpsHandGlyph, TrophyCupGlyph } from "./IslandGlyphs";
import StereoDetailFace from "./StereoDetailFace";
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
 *   onStart?: () => Promise<any>,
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

  const closeRef = useRef(null);
  const firstHandRef = useRef(null);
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

  const totalRounds = Math.max(1, Number(match?.totalRounds) || RPS_TOTAL_ROUNDS);
  const currentRound = Math.max(1, Math.min(totalRounds, Number(match?.round) || 1));
  const status = match?.status || "active";
  const busy = phase !== "idle";

  const opponent = useMemo(() => getOpponentForRound(currentRound), [currentRound]);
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

  async function handleStart() {
    if (busy || !onStart) return;
    playClick();
    setPhase("resetting");
    setClashLog(null);
    setPickedHand(null);
    setError("");
    try {
      const res = await onStart();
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
  const liveInsight = (() => {
    if (currentRound === 6 && drawsInRound > 0) {
      return "念视锁定变招：打平后他极高概率改出「布」（仍有小概率虚晃）。";
    }
    if (currentRound === 8 && drawsInRound > 0) {
      return "念视锁定变招：打平后他极高概率改出「剪刀」（仍有小概率虚晃）。";
    }
    if (currentRound === 4 && lastWinHand) {
      const target = RPS_HANDS[lastWinHand].losesTo;
      return `黄金天秤锁定：上一轮你以「${RPS_HANDS[lastWinHand].name}」取胜，他极高概率出「${RPS_HANDS[target].name}」反制（仍有小概率变招）。`;
    }
    if (currentRound === 5 && lastWinHand) {
      return `念视锁定镜像：上一轮你以「${RPS_HANDS[lastWinHand].name}」取胜，他极高概率直接照抄「${RPS_HANDS[lastWinHand].name}」（仍有小概率变招）。`;
    }
    if (currentRound === 7 && lastWinHand) {
      const bait = RPS_HANDS[lastWinHand].beats;
      return `逆向读牌锁定：他预判你会换招，极高概率出「${RPS_HANDS[bait].name}」——沿用上轮胜手「${RPS_HANDS[lastWinHand].name}」最占优！`;
    }
    return `${opponent.insightNote}（极高概率倾向，仍有小概率变招）`;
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
            <span>ANTOKIBA · DAILY JANKEN ARENA</span>
            <h2>安多奇拔 · 每日猜拳大会</h2>
          </div>
          <div className="rps-head-actions">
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

        {/* 8-Round Connected Tournament Track */}
        <div className="rps-track" aria-label={`赛程进度：第 ${currentRound} / ${totalRounds} 轮`}>
          <div className="rps-track-meta">
            <strong className="rps-track-stage">
              {status === "champion"
                ? `八轮全胜 · 今日制霸！`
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
              {RPS_OPPONENTS.slice(0, totalRounds).map((opp) => {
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
                  八轮全胜制霸 · 今日夺冠！
                </strong>
                <span>
                  {reward?.firstTimeChampion
                    ? "解锁永久成就「安多奇拔猜拳王」，抱走卡包无法抽到的限定立体动画全幅「真实之剑」！"
                    : `成功卫冕安多奇拔每日拳王宝座（累计夺冠 ${rpsStats?.championships || 1} 次）`}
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

              {reward?.firstTimeChampion ? (
                <>
                  <div className="imap-stat-pill is-earned">
                    <TrophyCupGlyph size={16} />
                    <span>专属成就已解锁：安多奇拔猜拳王</span>
                  </div>

                  <div className="rps-prize-hero">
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
                        原著猜拳大会正统头奖 · 无法从任何卡包抽取 · 拖动观景，轻点{stereoTapHint || "斩裂虚假幻影"}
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
                  </div>
                </>
              ) : (
                <div className="imap-stat-pill is-earned">
                  <Coins value={reward?.coins || 25} sign="+" size="sm" />
                  <span>卫冕冠军奖金已入账</span>
                </div>
              )}

              <div className="rps-actions-row">
                <button
                  type="button"
                  className="gi-btn"
                  disabled={busy}
                  onClick={handleStart}
                >
                  <RotateCcw size={16} aria-hidden="true" />
                  <span>再打一局每日卫冕赛</span>
                </button>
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
                  {status === "active" && rpsStats?.hasInsightBuff && (
                    <p className="rps-opp-insight">{liveInsight}</p>
                  )}
                </div>
              </section>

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
                <div className="rps-actions-row">
                  <button
                    type="button"
                    className="gi-btn gi-btn--lg"
                    disabled={busy}
                    onClick={handleStart}
                  >
                    <RotateCcw size={17} aria-hidden="true" />
                    <span>零门槛重新参拳</span>
                  </button>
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
                        disabled={busy}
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
