import { CardKeywords } from "./CardKeywords";
import React, { useEffect, useMemo, useRef, useState } from "react";
import { ArrowRight, Check, Compass, RotateCcw, Sparkles, X } from "lucide-react";
import CardFace from "./CardFace";
import StereoDetailFace from "./StereoDetailFace";
import { BookDeckGlyph, DesignatedTrialGlyph, GreedRingGlyph, IslandMapGlyph } from "./IslandGlyphs";
import DesignatedTrialGameRunner from "./trials/DesignatedTrialGames";
import { getPrimaryAffixView } from "../domain/widgets-engine.ts";
import { getParallaxCardAsset } from "../utils/parallax-cards.ts";
import { acquireScrollLock } from "../utils/scroll-lock";
import {
  playAffixLine,
  playBubbleMistake,
  playCardFlip,
  playClick,
  playPageTurn,
  playRarityBreakthrough,
} from "../utils/sound";
import { useI18n } from "../i18n/react.jsx";
import "../styles/designated-trials.css";

/**
 * Theatrical Island Pop Modal for the Secret Landmark 3-Stage Trials.
 * Explicit state machine: "intro" | "playing" | "settling" | "victory" | "defeat".
 *
 * Preserves Greed Island mystery:
 *   - Never reveals the total number of secret cards or spoils unowned card names.
 *   - On win OR fail, settles via `onResolve(trial.id, outcome, stage)` so the
 *     secret landmark is permanently etched onto the Island Map with 10-min CD!
 *   - Stage 1 -> Normal Card, Stage 2 -> Full-Art (alt), Stage 3 -> 3D Stereo!
 *
 * @param {{
 *   trial: import("../domain/designated-trials.ts").DesignatedTrialLaunchView,
 *   byId: ReadonlyMap<string, any> | null,
 *   onResolve?: (trialId: string, outcome: "win" | "fail" | "postpone", stage?: number) => Promise<any>,
 *   onInspectCard?: ((card: any, variant: string) => void) | null,
 *   onOpenBookCard?: ((cardId: string) => void) | null,
 *   onOpenMap?: (() => void) | null,
 *   onClose?: (() => void) | null,
 *   sandboxMode?: boolean,
 * }} props
 */
export default function DesignatedTrialModal({
  trial,
  byId,
  onResolve,
  onInspectCard = null,
  onOpenBookCard = null,
  onOpenMap = null,
  onClose,
  sandboxMode = false,
}) {
  const { t, tx } = useI18n();
  const [phase, setPhase] = useState("intro"); // intro | playing | settling | victory | defeat
  const [attemptKey, setAttemptKey] = useState(1);
  const [resolveResult, setResolveResult] = useState(null);
  const [error, setError] = useState("");
  const [postponing, setPostponing] = useState(false);
  const mountedRef = useRef(true);
  const attemptSettled = useRef(false);
  const closeRef = useRef(null);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  useEffect(() => {
    if (sandboxMode) return undefined;
    const release = acquireScrollLock();
    return () => release();
  }, [sandboxMode]);

  useEffect(() => {
    if (sandboxMode) return undefined;
    const onKey = (e) => {
      if (e.key === "Escape" && phase !== "settling" && !postponing) {
        e.preventDefault();
        playClick();
        onClose?.();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose, phase, postponing, sandboxMode]);

  const rewardCard = useMemo(
    () => (trial?.cardId ? byId?.get?.(String(trial.cardId)) || null : null),
    [byId, trial?.cardId],
  );
  const primaryAffix = useMemo(
    () => (rewardCard ? getPrimaryAffixView(rewardCard, { exp: 0, hasAltArt: (trial?.stage || 1) >= 2 }) : null),
    [rewardCard, trial?.stage],
  );
  const parallaxAsset = useMemo(
    () => (rewardCard ? getParallaxCardAsset(rewardCard.id) : null),
    [rewardCard],
  );

  if (!trial) return null;

  const stage = trial.stage || 1;
  const busy = phase === "settling" || postponing;

  async function handleWin() {
    if (phase !== "playing" || attemptSettled.current) return;
    attemptSettled.current = true;
    setPhase("settling");
    setError("");
    try {
      const res = await onResolve?.(trial.id, "win", stage);
      if (!mountedRef.current) return;
      setResolveResult(res || null);
      setPhase("victory");
      if (!sandboxMode) return; // The shared reward stage owns the reveal and its sound.
      const rank = String(rewardCard?.rank || "S").toUpperCase();
      if (stage >= 3 || rank === "SS") {
        playRarityBreakthrough("mythic");
        playAffixLine("SS", { exclusive: true, index: 0 });
      } else {
        playRarityBreakthrough("cosmos");
        playCardFlip(stage === 2 || rank === "S" ? 3 : 2, stage >= 2);
      }
    } catch (err) {
      if (!mountedRef.current) return;
      setError(err?.message ? tx(err.message) : t("结算失败，请重试。"));
      setPhase("defeat");
    }
  }

  async function handleFail() {
    if (phase !== "playing" || attemptSettled.current) return;
    attemptSettled.current = true;
    playBubbleMistake();
    setPhase("settling");
    setError("");
    try {
      const res = await onResolve?.(trial.id, "fail", stage);
      if (!mountedRef.current) return;
      setResolveResult(res || null);
      setPhase("defeat");
    } catch (err) {
      if (!mountedRef.current) return;
      setError(err?.message ? tx(err.message) : "");
      setPhase("defeat");
    }
  }

  function startTrial() {
    playClick();
    playPageTurn();
    setError("");
    setResolveResult(null);
    attemptSettled.current = false;
    setAttemptKey((k) => k + 1);
    setPhase("playing");
  }

  async function handlePostpone() {
    if (busy) return;
    playClick();
    if (!trial.fromJourney) {
      onClose?.();
      return;
    }
    setPostponing(true);
    setError("");
    try {
      await onResolve?.(trial.id, "postpone", stage);
      if (mountedRef.current) onClose?.();
    } catch (err) {
      if (mountedRef.current) {
        setError(err?.message ? tx(err.message) : t("暂存失败，请稍后重试。"));
        setPostponing(false);
      }
    }
  }

  const firstTimeGranted = Boolean(resolveResult?.firstTimeClear || (sandboxMode && phase === "victory"));
  const rewardVariant = resolveResult?.grantedVariant || trial.rewardVariant || "normal";
  const showStereoReveal = rewardVariant === "stereo" && Boolean(parallaxAsset);
  const showAltReveal = rewardVariant === "alt" || showStereoReveal;
  const effectParts = Array.isArray(resolveResult?.effectParts) ? resolveResult.effectParts : [];
  const nextLockedStage = (trial.stages || []).find((s) => s.stage > stage && !s.cleared);

  const modalBody = (
    <article className="dt-modal">
      {/* Top Banner */}
      <header className={"dt-hero is-accent-" + (trial.accent || "sun")}>
        <div className="dt-hero-top">
          <span className="dt-tier-chip">
            <GreedRingGlyph size={14} />
            <span>{tx(trial.tierLabel)}</span>
          </span>
          <span className={"dt-stage-chip is-stage-" + stage}>
            {tx(trial.stageLabel)}
          </span>
          {onClose && (
            <button
              ref={closeRef}
              type="button"
              className="dt-close-btn"
              disabled={busy}
              aria-label={t("关闭")}
              onClick={() => {
                playClick();
                onClose?.();
              }}
            >
              <X size={17} aria-hidden="true" />
            </button>
          )}
        </div>

        <div className="dt-hero-main">
          <span className="dt-hero-medallion" aria-hidden="true">
            <DesignatedTrialGlyph kind={trial.gameKind} size={36} />
          </span>
          <div className="dt-hero-copy">
            <span className="dt-hero-loc">{tx(trial.location)}</span>
            <h2 className="gi-title dt-hero-title">{tx(trial.rumorTitle)}</h2>
            <span className="dt-hero-sub">{tx(trial.mechanicTitle)}</span>
          </div>
        </div>

        {trial.perkActive && (
          <div className="dt-perk-strip">
            <Sparkles size={14} aria-hidden="true" />
            <span>{tx(trial.perkLabel)}</span>
          </div>
        )}
      </header>

      {/* Body State Machine */}
      <div className="dt-body">
        {phase === "intro" && (
          <div className="dt-intro">
            {trial.isFirstEverTrial && (
              <div className="dt-first-guide" role="note">
                <Compass size={16} aria-hidden="true" />
                <div>
                  <strong>{t("发现隐匿秘境！")}</strong>
                  <p>
                    {t("你在岛屿历练中撞见了一处罕见秘境。无论此战成败，这处坐标都将铭刻在你的「岛屿地图」中；冷却休整后可再次来访，并在未来解锁更高难度的试炼！")}
                  </p>
                </div>
              </div>
            )}

            <p className="dt-story-text">{tx(trial.storyIntro)}</p>

            <div className="dt-rule-box">
              <span className="dt-rule-kicker">{t("试炼玩法")} · {tx(trial.stageLabel)}</span>
              <p>{tx(trial.mechanicHint)}</p>
              {trial.difficultyHint && (
                <small className="dt-rule-diff">{tx(trial.difficultyHint)}</small>
              )}
              {trial.winEffectSummary && (
                <div className="dt-effect-preview">
                  <Sparkles size={13} aria-hidden="true" />
                  <span>{t("通关秘境回馈")}：{tx(trial.winEffectSummary)}</span>
                </div>
              )}
            </div>

            {trial.alreadyCompleted && !sandboxMode && (
              <p className="dt-replay-note">
                {t("本关限定藏品已收录；再次通关仍可获得秘境回馈（{effect}）。", { effect: tx(trial.winEffectSummary || "") })}
              </p>
            )}

            <div className="dt-intro-actions">
              <button type="button" className="gi-btn gi-btn--lg dt-primary-btn" onClick={startTrial}>
                <DesignatedTrialGlyph kind={trial.gameKind} size={18} />
                <span>{t("开始{stage}", { stage: tx(trial.stageLabel) })}</span>
                <ArrowRight size={17} aria-hidden="true" />
              </button>
              {trial.fromJourney && (
                <button
                  type="button"
                  className="gi-btn gi-btn--night gi-btn--lg"
                  disabled={busy}
                  onClick={handlePostpone}
                >
                  <span>{t("记入地图，稍后挑战")}</span>
                </button>
              )}
            </div>
          </div>
        )}

        {(phase === "playing" || phase === "settling") && (
          <div className="dt-play-wrap">
            <DesignatedTrialGameRunner
              key={`${trial.id}-${stage}-${attemptKey}`}
              gameKind={trial.gameKind}
              difficulty={stage}
              perkActive={Boolean(trial.perkActive)}
              onWin={handleWin}
              onFail={handleFail}
            />
            {phase === "settling" && (
              <div className="dt-settling-mask" role="status">
                <span>{t("正在结算秘境试炼…")}</span>
              </div>
            )}
          </div>
        )}

        {phase === "defeat" && (
          <div className="dt-result is-defeat" role="status">
            <span className="dt-stamp is-defeat">{t("险些得手")}</span>
            <p className="dt-result-line">{tx(trial.retryLine)}</p>
            {effectParts.length > 0 && (
              <div className="dt-effect-chips">
                {effectParts.map((part, i) => (
                  <span key={i} className="dt-pill is-ready">{tx(part)}</span>
                ))}
              </div>
            )}
            <p className="dt-result-sub">
              {sandboxMode
                ? t("Storybook 体验模式可直接免费重试或切换难度。")
                : t("「{name}」已永久铭刻在岛屿地图中。冷却 10 分钟后即可免费再战，也可在地图付费立即加赛！", { name: tx(trial.landmarkName) })}
            </p>
            <div className="dt-result-actions">
              {sandboxMode ? (
                <button type="button" className="gi-btn gi-btn--lg dt-primary-btn" onClick={startTrial}>
                  <RotateCcw size={17} aria-hidden="true" />
                  <span>{t("立即再试一次")}</span>
                </button>
              ) : (
                <>
                  {onOpenMap && (
                    <button
                      type="button"
                      className="gi-btn gi-btn--lg dt-primary-btn"
                      onClick={() => {
                        playClick();
                        onClose?.();
                        onOpenMap();
                      }}
                    >
                      <IslandMapGlyph size={17} />
                      <span>{t("前往岛屿地图查看秘境")}</span>
                    </button>
                  )}
                  <button
                    type="button"
                    className="gi-btn gi-btn--night gi-btn--lg"
                    onClick={() => {
                      playClick();
                      onClose?.();
                    }}
                  >
                    <span>{t("继续冒险")}</span>
                  </button>
                </>
              )}
            </div>
          </div>
        )}

        {phase === "victory" && (
          <div className="dt-result is-victory" role="status">
            <span className="dt-stamp is-victory">
              <Check size={14} strokeWidth={3} aria-hidden="true" />
              <span>
                {firstTimeGranted
                  ? rewardVariant === "stereo"
                    ? t("立体全幅限定收录！")
                    : rewardVariant === "alt"
                      ? t("全幅异画限定收录！")
                      : t("秘境限定卡收录成功！")
                  : t("秘境试炼通关！")}
              </span>
            </span>
            <p className="dt-result-line">{tx(trial.victoryLine)}</p>

            {effectParts.length > 0 && (
              <div className="dt-effect-chips">
                {effectParts.map((part, i) => (
                  <span key={i} className="dt-pill is-good">{tx(part)}</span>
                ))}
              </div>
            )}

            {rewardCard && (firstTimeGranted || sandboxMode) && (
              <div className="dt-card-reveal">
                {sandboxMode && <div className={"dt-card-stage" + (showStereoReveal ? " is-stereo" : "")}>
                  {showStereoReveal ? (
                    <StereoDetailFace card={rewardCard} asset={parallaxAsset} flipped={false} />
                  ) : (
                    <CardFace card={rewardCard} variant={showAltReveal ? "alt" : "normal"} tilt />
                  )}
                </div>}
                <div className="dt-card-info">
                  <span className="dt-card-no">
                    № {rewardCard.number} · {rewardCard.rank} {t("级指定卡")}
                    {rewardVariant === "stereo" ? ` · ${t("立体全幅")}` : rewardVariant === "alt" ? ` · ${t("全幅异画")}` : ""}
                  </span>
                  <h3>{rewardCard.name}</h3>
                  {primaryAffix && (
                    <p className="dt-card-effect">
                      <b>{t("Book! 效果")}：</b>
                      <span><CardKeywords text={tx(primaryAffix.effectLine)} /></span>
                    </p>
                  )}
                  {nextLockedStage && (
                    <small className="dt-next-stage-hint">
                      {t("「{name}」深处仍藏着更高难度的试炼，日后可在岛屿地图继续深入挑战。", { name: tx(trial.landmarkName) })}
                    </small>
                  )}
                </div>
              </div>
            )}

            <div className="dt-result-actions">
              {sandboxMode ? (
                <button type="button" className="gi-btn gi-btn--lg dt-primary-btn" onClick={startTrial}>
                  <RotateCcw size={17} aria-hidden="true" />
                  <span>{t("再玩一次")}</span>
                </button>
              ) : (
                <>
                  {rewardCard && onOpenBookCard && firstTimeGranted && (
                    <button
                      type="button"
                      className="gi-btn gi-btn--lg"
                      onClick={() => {
                        playClick();
                        onClose?.();
                        onOpenBookCard(rewardCard.id);
                      }}
                    >
                      <BookDeckGlyph size={17} />
                      <span>{t("去 Book! 放入出战页")}</span>
                    </button>
                  )}
                  {rewardCard && onInspectCard && (
                    <button
                      type="button"
                      className="gi-btn gi-btn--sea gi-btn--lg"
                      onClick={() => {
                        playClick();
                        onInspectCard(rewardCard, rewardVariant === "stereo" ? "stereo" : showAltReveal ? "alt" : "normal");
                      }}
                    >
                      <span>{t("鉴赏卡牌详情")}</span>
                    </button>
                  )}
                  <button
                    type="button"
                    className={"gi-btn gi-btn--lg" + (firstTimeGranted ? " gi-btn--night" : "")}
                    onClick={() => {
                      playClick();
                      onClose?.();
                    }}
                  >
                    <span>{t("收下启程")}</span>
                  </button>
                </>
              )}
            </div>
          </div>
        )}

        {error && <p className="dt-error" role="alert">{error}</p>}
      </div>
    </article>
  );

  if (sandboxMode) {
    return <div className={"dt-sandbox-shell is-accent-" + (trial.accent || "sun")}>{modalBody}</div>;
  }

  return (
    <div
      className={"dt-overlay is-accent-" + (trial.accent || "sun")}
      role="dialog"
      aria-modal="true"
      aria-label={`${trial.landmarkName} · ${trial.rumorTitle}`}
      onClick={(e) => {
        if (e.target === e.currentTarget && !busy) {
          playClick();
          onClose?.();
        }
      }}
    >
      {modalBody}
    </div>
  );
}
