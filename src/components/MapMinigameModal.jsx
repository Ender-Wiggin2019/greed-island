import React, { useEffect, useMemo, useRef, useState } from "react";
import { Check, Crown, Shield, Sparkles, X } from "lucide-react";
import {
  DODGEBALL_ACTIONS,
  DODGEBALL_ROUNDS,
  LIMEIRO_QUIZ_ROUNDS,
  getMapSiteSpec,
  resolveLimeiroQuizQuestion,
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
  playDiceLucky,
  playDiceToss,
  playDiceUnlucky,
  playGainMaterialize,
  playPageTurn,
} from "../utils/sound";
import { Coin, Coins } from "./Coin";
import { IcosahedronGlyph, TrophyCupGlyph } from "./IslandGlyphs";
import StereoDetailFace from "./StereoDetailFace";
import MapChallengeButton from "./MapChallengeButton";
import "../styles/island-map.css";

function anchorPointOf(el) {
  if (!el || typeof el.getBoundingClientRect !== "function") return null;
  const r = el.getBoundingClientRect();
  if (!(r.width > 0 || r.height > 0)) return null;
  return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
}

function QuizCardSpecimen({ cardId, byId }) {
  const card = byId?.get?.(cardId);
  const displayNum = card?.number || cardId;
  const displayName = card?.name || `№ ${displayNum}`;
  const rank = card?.rank || "";
  return (
    <figure className="mg-quiz-card" aria-label={`№ ${displayNum} ${displayName}`}>
      <div className="mg-quiz-card-top">
        <span className="mg-quiz-card-num">№ {displayNum}</span>
        {rank && <span className="mg-quiz-card-rank">{rank}</span>}
      </div>
      <div className="mg-quiz-card-art">
        <img src={thumbURL(cardId, "normal")} alt={displayName} draggable="false" decoding="async" />
      </div>
      <figcaption className="mg-quiz-card-name">{displayName}</figcaption>
    </figure>
  );
}

/**
 * Unified Interactive Minigame Modal for the 3 additional Rare-Event Map sites:
 *   - soufrabi_dodgeball      (3-Ball Razor Dodgeball Clash -> 002 SS★ Stereo)
 *   - dorias_casino           (3-Roll Risky Dice Dare -> 025 Full-Art)
 *   - limeiro_quiz            (3-Question Championship Quiz -> 000 SS★ Stereo)
 *
 * @param {{
 *   siteId: "soufrabi_dodgeball" | "dorias_casino" | "limeiro_quiz",
 *   match: any,
 *   hasInsightBuff?: boolean,
 *   byId: ReadonlyMap<string, any> | null,
 *   coins?: number | null,
 *   now?: number,
 *   onStart?: (siteId: string, retry?: import("../domain/island-map.ts").MapRetryRequest) => Promise<any>,
 *   onPlay?: (siteId: string, choice: string, el?: any) => Promise<any>,
 *   onInspectCard?: ((card: any, variant: string) => void) | null,
 *   onClose?: () => void,
 * }} props
 */
export default function MapMinigameModal({
  siteId,
  match: initialMatch,
  hasInsightBuff = false,
  hasRulerInvite = false,
  byId,
  coins = null,
  now,
  onStart,
  onPlay,
  onInspectCard = null,
  onClose,
}) {
  const [match, setMatch] = useState(initialMatch || null);
  const [uiPhase, setUiPhase] = useState("idle"); // idle | committing | resolving
  const [pickedChoiceId, setPickedChoiceId] = useState(null);
  const [error, setError] = useState("");
  const closeRef = useRef(null);
  const firstBtnRef = useRef(null);
  const timerRef = useRef(null);
  const mountedRef = useRef(true);
  const busy = uiPhase !== "idle";

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      if (timerRef.current) clearTimeout(timerRef.current);
    };
  }, []);

  useEffect(() => {
    if (initialMatch) setMatch(initialMatch);
  }, [initialMatch]);

  useEffect(() => {
    const prevFocus = document.activeElement;
    const release = acquireScrollLock();
    const raf = requestAnimationFrame(() => {
      (firstBtnRef.current || closeRef.current)?.focus({ preventScroll: true });
    });
    return () => {
      cancelAnimationFrame(raf);
      release();
      if (prevFocus instanceof HTMLElement && prevFocus !== document.body && prevFocus.isConnected) {
        prevFocus.focus({ preventScroll: true });
      }
    };
  }, []);

  const site = useMemo(() => getMapSiteSpec(siteId), [siteId]);
  const status = match?.status || "active";
  const round = match?.round || 1;
  const totalRounds = match?.totalRounds || (siteId === "limeiro_quiz" ? LIMEIRO_QUIZ_ROUNDS : 3);
  const history = Array.isArray(match?.history) ? match.history : [];
  const lastLog = history.length > 0 ? history[history.length - 1] : null;
  const reward = match?.rewardClaimed || null;
  const hadQuizShield = siteId === "limeiro_quiz" && (
    Boolean(match?.shieldAvailable) ||
    Boolean(hasRulerInvite) ||
    history.some((h) => h.outcome === "shielded")
  );

  const rewardCardId = site?.rewardCardId || "002";
  const rewardCard = byId?.get?.(rewardCardId) || {
    id: rewardCardId,
    number: rewardCardId,
    name: site?.name || "奖品卡牌",
    rank: site?.rewardStereo ? "SS" : "A",
  };
  const stereoAsset = useMemo(
    () => (site?.rewardStereo ? getParallaxCardAsset(rewardCardId) : null),
    [site?.rewardStereo, rewardCardId],
  );
  const stereoTapHint = site?.rewardStereo ? stereoAction(rewardCardId) : null;

  const stageLabels = useMemo(() => {
    if (siteId === "soufrabi_dodgeball") return DODGEBALL_ROUNDS.map((r) => r.stageLabel);
    if (siteId === "dorias_casino") return ["第 1 掷", "第 2 掷", "第 3 掷"];
    return Array.from({ length: totalRounds }, (_, i) => `第 ${i + 1} 题`);
  }, [siteId, totalRounds]);

  const activeChoices = useMemo(() => {
    if (status !== "active") return [];
    if (siteId === "soufrabi_dodgeball") {
      return DODGEBALL_ACTIONS.map((a) => ({ id: a.id, title: a.name, subtitle: a.subtitle }));
    }
    if (siteId === "dorias_casino") {
      return [
        ...(match?.shieldAvailable
          ? [{ id: "safe_roll", title: "护符稳掷（19/20 大吉）", subtitle: "若翻出 20 号大凶面，圣骑士护符代为挡灾重掷" }]
          : []),
        { id: "bold_roll", title: "顺势加注（19/20 大吉 · 彩头 +8）", subtitle: "不用护符直面二十面体，过关即累计 +8 桌面彩头" },
        { id: "edge_roll", title: "高危倍注（16/20 大吉 · 彩头 +20）", subtitle: "1–16 大吉，17–20 触发大凶；高风险换丰厚彩头" },
      ];
    }
    const q = resolveLimeiroQuizQuestion(match?.questionIds, round);
    return q.options.map((o) => ({ id: o.id, title: o.text, subtitle: "" }));
  }, [siteId, status, round, match?.shieldAvailable, match?.questionIds]);

  async function handleStart(retry) {
    if (busy || !onStart) return;
    playClick();
    setUiPhase("resolving");
    setError("");
    try {
      const res = await onStart(siteId, retry);
      if (mountedRef.current && res?.match) setMatch(res.match);
      playPageTurn();
    } catch (err) {
      if (mountedRef.current) setError(err?.message || "赛场正忙，请稍后再试。");
    } finally {
      if (mountedRef.current) setUiPhase("idle");
    }
  }

  async function handleChoice(choiceId, el = null) {
    if (busy || status !== "active" || !onPlay) return;
    const origin = anchorPointOf(el);
    playClick();
    if (siteId === "dorias_casino") playDiceToss();
    setPickedChoiceId(choiceId);
    setUiPhase("committing");
    setError("");
    const commitMs = prefersReducedMotion() ? 0 : 220;
    if (commitMs > 0) {
      await new Promise((resolve) => {
        timerRef.current = setTimeout(resolve, commitMs);
      });
    }
    if (!mountedRef.current) return;
    setUiPhase("resolving");
    try {
      const res = await onPlay(siteId, choiceId, origin);
      if (!mountedRef.current) return;
      if (res?.match) setMatch(res.match);
      const outcome = res?.roundLog?.outcome;
      if (res?.won) {
        playAffixLine("SS", { exclusive: true, index: 0 });
      } else if (outcome === "win") {
        if (siteId === "dorias_casino") playDiceLucky(round);
        else playGainMaterialize();
      } else if (outcome === "lose") {
        if (siteId === "dorias_casino") playDiceUnlucky();
        else playBubbleMistake();
      } else {
        playPageTurn();
      }
    } catch (err) {
      if (mountedRef.current) setError(err?.message || "操作失败，请重试。");
    } finally {
      if (mountedRef.current) {
        setPickedChoiceId(null);
        setUiPhase("idle");
      }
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
      const idx = e.key === "1" ? 0 : e.key === "2" ? 1 : e.key === "3" ? 2 : -1;
      if (idx >= 0 && activeChoices[idx]) {
        e.preventDefault();
        void handleChoice(activeChoices[idx].id);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  const roundPrompt = useMemo(() => {
    if (siteId === "soufrabi_dodgeball") {
      const spec = DODGEBALL_ROUNDS[Math.min(DODGEBALL_ROUNDS.length - 1, round - 1)];
      return {
        eyebrow: `${spec.stageLabel} · ${spec.pitchName}`,
        text: spec.narration,
        tell: `现场观察：${spec.tacticalTell}`,
        insight: hasInsightBuff ? spec.insightNote : null,
      };
    }
    if (siteId === "dorias_casino") {
      const potSoFar = history.reduce((sum, row) => {
        if (row.outcome !== "win") return sum;
        return sum + (row.choiceLabel?.includes("高危倍注") ? 20 : row.choiceLabel?.includes("顺势加注") ? 8 : 0);
      }, 0);
      return {
        eyebrow: `第 ${round} / ${totalRounds} 掷 · 二十面风险骰${potSoFar > 0 ? ` · 彩头 +${potSoFar} 金币` : ""}`,
        text: "里克奇将沉甸甸的暗红二十面体推到你手边：「三连大吉即可清台！押得越险，桌面彩头越丰厚；若你已有真品风险骰子，通关还会唤起真骰共鸣。」",
        tell: match?.shieldAvailable
          ? "圣骑士护符（1/1）就绪：选「护符稳掷」可免疫一次 20 号大凶，或改选加注搏更高彩头。"
          : "护符已消耗——选择稳妥的 19/20 顺势加注，还是搏 16/20 的高危倍注？",
        insight: null,
      };
    }
    const q = resolveLimeiroQuizQuestion(match?.questionIds, round);
    return {
      questionId: q.id,
      cardIds: Array.isArray(q.cardIds) ? q.cardIds : [],
      eyebrow: `第 ${round} / ${totalRounds} 题`,
      text: q.question,
      tell: match?.shieldAvailable
        ? `${totalRounds} 题满分折桂 · 皇家豁免可换题 1 次`
        : `${totalRounds} 题满分折桂 · 答错即淘汰`,
      insight: null,
    };
  }, [siteId, round, totalRounds, hasInsightBuff, match?.shieldAvailable, match?.questionIds, match?.history]);

  const quizFeaturedCardIds = siteId === "limeiro_quiz" ? (roundPrompt.cardIds || []) : [];

  return (
    <div
      className="rps-overlay"
      role="dialog"
      aria-modal="true"
      aria-label={`${site?.name || "地图"} · ${site?.badgeLabel || "常驻小游戏"}`}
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
            <span>{site?.region || "GREED ISLAND"} · PERMANENT CHALLENGE</span>
            <h2>{site ? `${site.name} · ${site.badgeLabel}` : "岛屿常驻挑战"}</h2>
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
              aria-label="离开挑战"
              onClick={() => {
                playClick();
                onClose?.();
              }}
            >
              <X size={18} aria-hidden="true" />
            </button>
          </div>
        </header>

        {/* Challenge Progress Bracket */}
        <div className={"rps-bracket" + (totalRounds > 5 ? " is-quiz-10" : "")} aria-label="挑战进度">
          {stageLabels.map((lbl, idx) => {
            const stepNum = idx + 1;
            const wonStage = status === "champion" || stepNum < round;
            const lostStage = status === "eliminated" && stepNum === round;
            const isNow = status === "active" && stepNum === round;
            const compact = totalRounds > 5;
            return (
              <div
                key={lbl}
                className={
                  "rps-stage-pip" +
                  (wonStage ? " is-won" : lostStage ? " is-lost" : isNow ? " is-now" : "")
                }
              >
                {wonStage ? <Check size={13} strokeWidth={3} aria-hidden="true" /> : null}
                <span>
                  {compact ? `第${stepNum}题` : `${stepNum}/${totalRounds} ${lbl}`}
                </span>
              </div>
            );
          })}
        </div>

        <div className="rps-body">
          {status === "champion" ? (
            <section className="rps-victory" aria-live="polite">
              <div className="rps-victory-banner">
                <strong>
                  <Crown size={20} style={{ verticalAlign: "-3px", marginRight: 6 }} aria-hidden="true" />
                  {siteId === "limeiro_quiz"
                    ? `${totalRounds} 题满分折桂 · 支配者问答大会通关！`
                    : "三轮全胜制霸 · 挑战通关！"}
                </strong>
                <span>
                  {reward?.firstTimeChampion
                    ? `解锁永久成就「${site?.achievementLabel}」，抱走原著专属卡牌奖品！`
                    : `再次通关「${site?.name}」，赢得卫冕奖金！`}
                </span>
              </div>

              {lastLog && (
                <div className="mg-feedback is-win">
                  <b>{lastLog.stageLabel} · {lastLog.choiceLabel}</b>
                  <p>{lastLog.detail}</p>
                </div>
              )}

              {reward?.firstTimeChampion ? (
                <>
                  <div className="imap-stat-pill is-earned">
                    <TrophyCupGlyph size={16} />
                    <span>专属成就已解锁：{site?.achievementLabel}</span>
                  </div>

                  <div className="rps-prize-hero">
                    <div className={"rps-prize-card is-hero" + (stereoAsset ? " is-stereo" : "")}>
                      {stereoAsset ? (
                        <div className="rps-prize-stereo-slot is-hero">
                          <StereoDetailFace card={rewardCard} asset={stereoAsset} flipped={false} />
                        </div>
                      ) : (
                        <div className="rps-prize-frame is-hero">
                          <img src={displayURL(rewardCard.id, "alt")} alt={rewardCard.name} draggable="false" />
                        </div>
                      )}
                      <b>
                        <Sparkles size={15} style={{ verticalAlign: "-2px", marginRight: 5 }} aria-hidden="true" />
                        № {rewardCard.number} {rewardCard.name}
                      </b>
                      <small>
                        {stereoAsset
                          ? `原著 SS★ 立体动画全幅 · 拖动观景，轻点${stereoTapHint || "触发专属动画"}`
                          : "原著指定全幅异画卡 · 永久收录图鉴"}
                      </small>
                      {Number(reward?.coins) > 0 && (
                        <span className="imap-stat-pill is-earned">
                          <Coins value={reward.coins} sign="+" size="sm" />
                          <span>已持有同款异画 · 额外赏金</span>
                        </span>
                      )}
                      {onInspectCard && (
                        <button
                          type="button"
                          className="gi-btn gi-btn--sm"
                          onClick={() => {
                            playClick();
                            onInspectCard(rewardCard, stereoAsset ? "stereo" : "alt");
                          }}
                        >
                          {stereoAsset ? "全屏鉴赏立体卡" : "鉴赏全幅卡"}
                        </button>
                      )}
                    </div>
                  </div>
                </>
              ) : (
                <div className="imap-stat-pill is-earned">
                  <Coins value={reward?.coins || 25} sign="+" size="sm" />
                  <span>通关奖金已入账</span>
                </div>
              )}

              <div className="rps-actions-row">
                <MapChallengeButton siteId={siteId} match={match} now={now} coins={coins}
                  busy={busy} onStart={handleStart} />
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
              {/* Scene / Prompt Card */}
              <section
                key={roundPrompt.questionId || `${siteId}-${round}`}
                className={
                  "rps-opponent" +
                  (quizFeaturedCardIds.length === 1
                    ? " is-quiz-card"
                    : quizFeaturedCardIds.length >= 2
                      ? " is-quiz-pair"
                      : "")
                }
              >
                {quizFeaturedCardIds.length > 0 ? (
                  <div
                    className={
                      "mg-quiz-card-stage" +
                      (quizFeaturedCardIds.length >= 2 ? " is-pair" : " is-single")
                    }
                  >
                    {quizFeaturedCardIds.map((cid) => (
                      <QuizCardSpecimen key={cid} cardId={cid} byId={byId} />
                    ))}
                  </div>
                ) : (
                  <div className="rps-opp-avatar">
                    <img src={thumbURL(site?.artCardId || "002", "normal")} alt={site?.name || ""} draggable="false" />
                  </div>
                )}
                <div className="rps-opp-copy">
                  <div className="rps-opp-meta">
                    <strong>{roundPrompt.eyebrow}</strong>
                    {siteId === "dorias_casino" && (
                      <span className="mg-shield-pill">
                        <Shield size={12} aria-hidden="true" />
                        {match?.shieldAvailable ? "护符就绪 1/1" : "护符已耗"}
                      </span>
                    )}
                    {hadQuizShield && (
                      <span className={"mg-shield-pill" + (match?.shieldAvailable ? " is-royal" : " is-spent")}>
                        <Shield size={12} aria-hidden="true" />
                        {match?.shieldAvailable ? "皇家豁免 1/1" : "皇家豁免已用"}
                      </span>
                    )}
                  </div>
                  <p className="rps-opp-quote">{roundPrompt.text}</p>
                  {status === "active" && <p className="rps-opp-tell">{roundPrompt.tell}</p>}
                  {status === "active" && roundPrompt.insight && (
                    <p className="rps-opp-insight">{roundPrompt.insight}</p>
                  )}
                </div>
              </section>

              {/* Latest Round Feedback */}
              {lastLog && (
                <section className={"mg-feedback is-" + lastLog.outcome} aria-live="polite">
                  <div className="mg-feedback-head">
                    <b>
                      {siteId === "dorias_casino" && lastLog.rollValue != null && (
                        <span style={{ display: "inline-flex", alignItems: "center", gap: 4, marginRight: 6 }}>
                          <IcosahedronGlyph size={16} accent={lastLog.outcome === "lose" || lastLog.outcome === "shielded"} />
                          <span>[{lastLog.rollValue}/20]</span>
                        </span>
                      )}
                      {lastLog.stageLabel} · {lastLog.choiceLabel}
                    </b>
                    <span className={"rps-verdict is-" + (lastLog.outcome === "lose" ? "lose" : lastLog.outcome === "shielded" ? "draw" : "win")}>
                      {lastLog.outcome === "win"
                        ? "过关！"
                        : lastLog.outcome === "shielded"
                          ? (siteId === "limeiro_quiz" ? "皇家豁免 · 换题续考" : "护符挡灾 · 重掷")
                          : "挑战失败"}
                    </span>
                  </div>
                  <p>{lastLog.detail}</p>
                </section>
              )}

              {status === "eliminated" ? (
                <div className="rps-actions-row">
                  <MapChallengeButton siteId={siteId} match={match} now={now} coins={coins}
                    busy={busy} onStart={handleStart} />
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
                <div className="mg-choices-list" role="group" aria-label="选择你的应对">
                  {activeChoices.map((ch, idx) => {
                    const isPicked = pickedChoiceId === ch.id;
                    const isReceded = Boolean(pickedChoiceId && !isPicked);
                    return (
                      <button
                        key={`${roundPrompt.questionId || `${siteId}-${round}`}-${ch.id}`}
                        ref={idx === 0 ? firstBtnRef : undefined}
                        type="button"
                        className={
                          "mg-choice-btn" +
                          (isPicked ? " is-picked" : "") +
                          (isReceded ? " is-receded" : "")
                        }
                        disabled={busy}
                        onClick={(e) => void handleChoice(ch.id, e.currentTarget)}
                      >
                        <span className="rps-hand-key">{idx + 1}</span>
                        <span className="mg-choice-copy">
                          <strong>{ch.title}</strong>
                          {ch.subtitle && <small>{ch.subtitle}</small>}
                        </span>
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
