import React, { useEffect, useMemo, useRef, useState } from "react";
import { ArrowRight, Check, Compass, Crown, HelpCircle, Lock, Sparkles } from "lucide-react";
import { ISLAND_MAP_SITES, LIMEIRO_QUIZ_ROUNDS, RPS_TOTAL_ROUNDS, isGenericMinigameSiteId } from "../domain/island-map.ts";
import { TRIAL_RETRY_INTERVAL_MS } from "../domain/designated-trials.ts";
import { displayURL, thumbURL } from "../game";
import { useI18n } from "../i18n/react.jsx";
import { assetUrl } from "../../shared/pwa/assets.js";
import { playClick } from "../utils/sound";
import {
  DesignatedTrialGlyph,
  IslandMapGlyph,
  MilestoneGlyph,
  TrophyCupGlyph,
} from "./IslandGlyphs";
import { Coin } from "./Pack";
import MapChallengeButton from "./MapChallengeButton";
import { AntokibaScene } from "./TradeShop";
import RpsTournamentModal from "./RpsTournamentModal";
import DodgeballArenaModal from "./DodgeballArenaModal";
import MapMinigameModal from "./MapMinigameModal";
import NenArenaEntry from "./NenArenaEntry";
import { BountyBoard } from "./BountyBoard";
import { LADDER } from "../../experiments/nen-arena/roster.js";
import { canEnterLadder } from "../../experiments/nen-arena/progress.js";
import "../styles/island-map.css";

function SecretLandmarkCard({ entry, byId, now, coins, onLaunchTrial }) {
  const { t, tx } = useI18n();
  const [selectedStage, setSelectedStage] = useState(entry.recommendedStage || 1);
  const [confirmFinishAt, setConfirmFinishAt] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [localNow, setLocalNow] = useState(Date.now);

  useEffect(() => {
    setSelectedStage((cur) => {
      const stillValid = entry.stages?.find((s) => s.stage === cur && s.unlocked);
      return stillValid ? cur : (entry.recommendedStage || 1);
    });
  }, [entry.recommendedStage, entry.stages]);

  const clock = now ?? localNow;
  const freeAt = entry.lastFinishedAt != null ? entry.lastFinishedAt + TRIAL_RETRY_INTERVAL_MS : null;
  const onCooldown = Boolean(freeAt && clock < freeAt && entry.retryOffer);

  useEffect(() => {
    if (now != null || !onCooldown) return undefined;
    const timer = setInterval(() => setLocalNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [now, onCooldown]);

  const activeStageView = (entry.stages || []).find((s) => s.stage === selectedStage) || entry.stages?.[0];
  const card = entry.clearedStage >= 1 ? byId?.get?.(entry.cardId) : null;
  const offer = onCooldown ? entry.retryOffer : null;
  const remSeconds = offer ? Math.max(1, Math.ceil((offer.freeAt - clock) / 1000)) : 0;
  const timerLabel = [Math.floor(remSeconds / 60), remSeconds % 60].map((n) => String(n).padStart(2, "0")).join(":");
  const insufficient = offer && coins != null && coins < offer.cost;
  const confirming = Boolean(offer && confirmFinishAt === offer.retryFinishedAt && !insufficient);

  async function triggerLaunch(retry = null) {
    if (busy || !onLaunchTrial || !activeStageView?.unlocked) return;
    setBusy(true);
    setError("");
    try {
      await onLaunchTrial(entry.id, selectedStage, retry);
      setConfirmFinishAt(null);
    } catch (err) {
      setError(err?.message ? tx(err.message) : t("暂时无法进入这处秘境。"));
    } finally {
      setBusy(false);
    }
  }

  return (
    <article className={"imap-secret-card is-accent-" + (entry.accent || "sun")}>
      <header className="imap-secret-head">
        <span className="imap-secret-icon">
          {card ? (
            <img
              src={thumbURL(card.id, entry.clearedStage >= 2 ? "alt" : "normal")}
              alt=""
              draggable="false"
            />
          ) : (
            <DesignatedTrialGlyph kind={entry.gameKind} size={24} />
          )}
        </span>
        <div className="imap-secret-title">
          <span className="imap-secret-region">{tx(entry.region)} · {tx(entry.mechanicTitle)}</span>
          <strong>{tx(entry.landmarkName)}</strong>
          <small>
            {card ? `№ ${card.number} ${card.name}` : tx(entry.rumorTitle)}
          </small>
        </div>
        <span className="imap-secret-progress" title={t("三阶试炼进度")}>
          {entry.clearedStage}/3
        </span>
      </header>

      <div className="imap-secret-stages" role="radiogroup" aria-label={t("选择试炼难度")}>
        {(entry.stages || []).map((st) => {
          const isSelected = selectedStage === st.stage;
          return (
            <button
              key={st.stage}
              type="button"
              role="radio"
              aria-checked={isSelected}
              disabled={!st.unlocked}
              className={[
                "imap-stage-pill",
                isSelected ? "is-selected" : "",
                st.cleared ? "is-cleared" : "",
                !st.unlocked ? "is-locked" : "",
              ].filter(Boolean).join(" ")}
              title={st.unlocked ? tx(st.difficultyHint) : tx(st.unlockReason || "")}
              onClick={() => {
                if (!st.unlocked) return;
                playClick();
                setSelectedStage(st.stage);
                setError("");
              }}
            >
              <span className="imap-stage-pill-top">
                {st.cleared ? <Check size={11} strokeWidth={3} aria-hidden="true" /> : !st.unlocked ? <Lock size={11} aria-hidden="true" /> : null}
                <b>{tx(st.label)}</b>
              </span>
              <em>{tx(st.rewardLabel)}</em>
            </button>
          );
        })}
      </div>

      {activeStageView && (
        <p className="imap-secret-hint">
          <span>{tx(activeStageView.difficultyHint)}</span>
          <small>{t("通关回馈")}：{tx(entry.winEffectSummary)}</small>
        </p>
      )}

      {(entry.stages || []).some((s) => !s.unlocked && s.unlockReason) && (
        <p className="imap-secret-locknote">
          <Lock size={12} aria-hidden="true" />
          <span>
            {tx((entry.stages || []).find((s) => !s.unlocked)?.label || "")}：
            {tx((entry.stages || []).find((s) => !s.unlocked)?.unlockReason || "")}
          </span>
        </p>
      )}

      {error && <p className="rps-error" role="alert">{error}</p>}

      <div className="imap-secret-cta">
        {!offer ? (
          <button
            type="button"
            className="gi-btn gi-btn--sm imap-secret-go"
            disabled={busy || !activeStageView?.unlocked}
            onClick={() => {
              playClick();
              void triggerLaunch(null);
            }}
          >
            <Sparkles size={14} aria-hidden="true" />
            <span>
              {activeStageView?.cleared
                ? t("免费重温 · {stage}", { stage: tx(activeStageView.label) })
                : t("挑战{stage}", { stage: tx(activeStageView?.label || "") })}
            </span>
          </button>
        ) : (
          <div className="imap-retry">
            <div className="imap-retry-clock">
              <span>{t("免费再战")}</span>
              <b role="timer" aria-live="off">{timerLabel}</b>
            </div>
            <div className="imap-retry-actions">
              {confirming && (
                <button
                  type="button"
                  className="gi-btn gi-btn--night gi-btn--sm"
                  disabled={busy}
                  onClick={() => {
                    playClick();
                    setConfirmFinishAt(null);
                  }}
                >
                  {t("取消")}
                </button>
              )}
              <button
                type="button"
                className={"gi-btn gi-btn--sm" + (confirming ? " gi-btn--coral" : " gi-btn--paper")}
                disabled={busy || insufficient}
                onClick={() => {
                  if (!confirming) {
                    playClick();
                    setConfirmFinishAt(offer.retryFinishedAt);
                    return;
                  }
                  void triggerLaunch({
                    retryFinishedAt: offer.retryFinishedAt,
                    expectedCost: offer.cost,
                  });
                }}
              >
                <span>{confirming ? t("确认加赛") : tx(offer.label)}</span>
                <span className="imap-retry-cost"><Coin size={13} />{offer.cost}</span>
              </button>
            </div>
          </div>
        )}
      </div>
    </article>
  );
}

// On phones the details sit below the atlas. Keep the selected pin in view
// where possible and the arena button above the fixed bottom navigation.
function revealArenaEntry(detailRef) {
  if (!window.matchMedia("(max-width: 860px)").matches) return;
  requestAnimationFrame(() => {
    (detailRef.current?.querySelector(".nen-entry-invitations, .nen-entry-resume") || detailRef.current)?.scrollIntoView({
      block: "nearest",
      behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth",
    });
  });
}

/**
 * Greed Island Adventure World Map Page (`#map`).
 * Revealed by the first landmark encounter on the journey.
 * Every Rare Event and discovered Secret Landmark unlocks playable arenas & 3-stage trials!
 *
 * @param {{
 *   islandMap: any,
 *   mapIntroductions?: Array<{siteId: string, label: string}>,
 *   onExplore?: (siteId: string) => Promise<void>,
 *   discoveredTrials?: import("../domain/designated-trials.ts").DesignatedTrialMapEntryView[] | null,
 *   byId: ReadonlyMap<string, any> | null,
 *   coins?: number | null,
 *   now?: number,
 *   initialSiteId?: string | null,
 *   onStartRps?: (retry?: import("../domain/island-map.ts").MapRetryRequest, stage?: import("../domain/island-map.ts").MapArenaStage) => Promise<any>,
 *   onPlayRps?: (hand: any, el?: any) => Promise<any>,
 *   onStartMinigame?: (siteId: string, retry?: import("../domain/island-map.ts").MapRetryRequest, stage?: import("../domain/island-map.ts").MapArenaStage) => Promise<any>,
 *   onPlayMinigame?: (siteId: string, choice: string, el?: any) => Promise<any>,
 *   onLaunchTrial?: ((trialId: string, stage?: any, retry?: any) => Promise<any>) | null,
 *   onOpenShop?: () => void,
 *   onOpenTradeShop?: () => void,
 *   nenArena?: Record<string, any> | null,
 *   onOpenArena?: ((target?: string) => void) | null,
 *   activeBounties?: string[],
 *   arenaDuels?: Array<{ npcId: string, name: string, tutorial: boolean, advantage: boolean }>,
 *   arenaBusy?: boolean,
 *   duelGate?: { allowed?: boolean, reason?: string } | null,
 *   onAcceptDuel?: ((npcId: string) => Promise<any>) | null,
 *   arenaBattle?: { npcId: string, name: string } | null,
 *   onResumeDuel?: (() => Promise<any>) | null,
 *   onInspectCard?: ((card: any, variant: string) => void) | null,
 * }} props
 */
export default function IslandMap({
  islandMap,
  mapIntroductions = [],
  onExplore,
  discoveredTrials = [],
  byId,
  coins = null,
  now,
  initialSiteId = null,
  autoLaunchSiteId = null,
  onAutoLaunchConsumed = null,
  onStartRps,
  onPlayRps,
  onStartMinigame,
  onPlayMinigame,
  onLaunchTrial = null,
  onOpenShop,
  onOpenTradeShop,
  nenArena = null,
  onOpenArena = null,
  arenaDuels = [],
  activeBounties = [],
  arenaBusy = false,
  duelGate = null,
  onAcceptDuel = null,
  arenaBattle = null,
  onResumeDuel = null,
  onInspectCard = null,
}) {
  const { t, tx } = useI18n();
  const sites = islandMap?.sites || ISLAND_MAP_SITES.map((s) => ({ ...s, discovered: true, completed: false, wins: 0, activeMatch: null }));
  const isSecretSite = (site) => site.id === "nen_arena" || site.id === "limeiro_quiz";
  const visibleSites = useMemo(
    () => sites.filter((site) => !isSecretSite(site) || site.discovered),
    [sites],
  );
  const defaultSiteId = useMemo(() => {
    const initialSite = initialSiteId && sites.find((site) => site.id === initialSiteId);
    if (initialSite && (!isSecretSite(initialSite) || initialSite.discovered)) return initialSite.id;
    const discoveredArena = sites.find((site) => site.id === "nen_arena" && site.discovered);
    const firstDiscoveredMinigame = sites.find((s) => s.status === "minigame" && s.discovered);
    if (discoveredArena && (arenaBattle || arenaDuels.length > 0 || !firstDiscoveredMinigame)) return discoveredArena.id;
    return firstDiscoveredMinigame?.id || visibleSites[0]?.id || sites[0]?.id || "antokiba_rps";
  }, [initialSiteId, sites, visibleSites, arenaBattle, arenaDuels.length]);

  const [selectedId, setSelectedId] = useState(defaultSiteId);
  const [selectedStages, setSelectedStages] = useState({});
  const [openModalSiteId, setOpenModalSiteId] = useState(null);
  const [launching, setLaunching] = useState(false);
  const [launchError, setLaunchError] = useState(null);
  const appliedInitialSiteRef = useRef(null);
  const appliedAutoLaunchRef = useRef(null);
  const detailRef = useRef(null);

  useEffect(() => {
    const initialSite = initialSiteId && sites.find((site) => site.id === initialSiteId);
    if (!initialSiteId) {
      appliedInitialSiteRef.current = null;
    } else if (
      initialSite &&
      (!isSecretSite(initialSite) || initialSite.discovered) &&
      appliedInitialSiteRef.current !== initialSite.id
    ) {
      appliedInitialSiteRef.current = initialSite.id;
      setSelectedId(initialSite.id);
      if (initialSite.id === "nen_arena") revealArenaEntry(detailRef);
    }
  }, [initialSiteId, sites]);

  useEffect(() => {
    if (!visibleSites.some((site) => site.id === selectedId)) {
      setSelectedId(defaultSiteId);
    }
  }, [defaultSiteId, selectedId, visibleSites]);

  const selectedSite = useMemo(
    () => visibleSites.find((site) => site.id === selectedId) || visibleSites[0] || sites.find((site) => site.id !== "nen_arena") || sites[0],
    [sites, selectedId, visibleSites],
  );
  const dodgeballSite = useMemo(
    () => sites.find((s) => s.id === "soufrabi_dodgeball") || null,
    [sites],
  );
  const selectedArenaStage = useMemo(() => {
    if (!selectedSite?.stages?.length) return 1;
    const saved = selectedStages[selectedSite.id];
    const valid = selectedSite.stages.find((st) => st.stage === saved && st.unlocked);
    return valid ? valid.stage : (selectedSite.recommendedStage || 1);
  }, [selectedSite, selectedStages]);
  const selectedArenaStageView = useMemo(
    () => selectedSite?.stages?.find((st) => st.stage === selectedArenaStage) || null,
    [selectedSite, selectedArenaStage],
  );

  const rps = islandMap?.rps || {
    championships: 0,
    roundsWon: 0,
    matchesPlayed: 0,
    currentStreak: 0,
    bestStreak: 0,
    championEarned: false,
    activeMatch: null,
    hasInsightBuff: false,
  };
  const limeiroDiscovered = useMemo(
    () => sites.some((s) => s.id === "limeiro_quiz" && s.discovered),
    [sites],
  );
  const visibleAchievements = useMemo(
    () => (islandMap?.achievements || []).filter((a) => a.siteId !== "limeiro_quiz" || limeiroDiscovered),
    [islandMap?.achievements, limeiroDiscovered],
  );
  const earnedCount = visibleAchievements.filter((a) => a.earned).length;
  const discoveredCount = visibleSites.filter((s) => s.status === "minigame" && s.discovered).length;
  const totalMinigames = visibleSites.filter((s) => s.status === "minigame").length;

  const siteArtURL = (site, variant = "normal") =>
    site?.artAsset ? assetUrl(site.artAsset) : displayURL(site?.artCardId || "1005", variant);

  const siteThumbURL = (site, variant = "normal") =>
    site?.artAsset ? assetUrl(site.artAsset) : thumbURL(site?.artCardId || "1005", variant);

  const fallbackSiteArt = (event, site) => {
    if (!site?.artAsset || event.currentTarget.dataset.fallbackApplied === "true") return;
    event.currentTarget.dataset.fallbackApplied = "true";
    event.currentTarget.src = displayURL(site.artCardId || "1005", "normal");
  };

  async function launchMinigame(site, retry, stageOverride = null) {
    if (launching || !site || !site.discovered) return;
    playClick();
    setLaunching(true);
    setLaunchError(null);
    const chosenStage =
      stageOverride ??
      (site.stages?.length
        ? (site.stages.find((st) => st.stage === selectedStages[site.id] && st.unlocked)?.stage ?? site.recommendedStage ?? 1)
        : undefined);
    try {
      if (site.id === "antokiba_rps") {
        if (!rps.activeMatch || rps.activeMatch.status !== "active") {
          if (onStartRps) await onStartRps(retry, chosenStage);
          else if (onStartMinigame) await onStartMinigame("antokiba_rps", retry, chosenStage);
        }
        setOpenModalSiteId("antokiba_rps");
      } else if (isGenericMinigameSiteId(site.id)) {
        const cur = islandMap?.minigames?.[site.id]?.activeMatch;
        if (!cur || cur.status !== "active") {
          if (onStartMinigame) await onStartMinigame(site.id, retry, chosenStage);
        }
        setOpenModalSiteId(site.id);
      }
    } catch (error) {
      setLaunchError({ id: site.id, message: error.message });
    } finally {
      setLaunching(false);
    }
  }

  useEffect(() => {
    if (!autoLaunchSiteId) {
      appliedAutoLaunchRef.current = null;
      return;
    }
    if (appliedAutoLaunchRef.current === autoLaunchSiteId) return;
    const target = visibleSites.find((s) => s.id === autoLaunchSiteId && s.discovered && s.status === "minigame");
    if (!target) return;
    appliedAutoLaunchRef.current = autoLaunchSiteId;
    setSelectedId(target.id);
    onAutoLaunchConsumed?.();
    void launchMinigame(target);
  }, [autoLaunchSiteId, visibleSites, onAutoLaunchConsumed]);

  if (!islandMap?.unlocked) {
    return (
      <section className="imap-page" aria-label="贪婪之岛冒险地图">
        <div className="imap-locked">
          <span className="imap-locked-icon" aria-hidden="true">
            <IslandMapGlyph size={30} />
          </span>
          <h2>岛屿常驻地图尚未绘制</h2>
          <p>
            在商店拆包、照料秘宝。等旅途条亮起，点「出发」推进主线，沿途发现的地点会永久留在地图上。
          </p>
          {onOpenShop && (
            <button
              type="button"
              className="gi-btn gi-btn--lg"
              onClick={() => {
                playClick();
                onOpenShop();
              }}
            >
              <span>返回魔法商店继续旅途</span>
              <ArrowRight size={17} aria-hidden="true" />
            </button>
          )}
        </div>
      </section>
    );
  }

  const offer = mapIntroductions.find((entry) => entry.siteId === selectedSite.id);
  const arenaFound = sites.some((site) => site.id === "nen_arena" && site.discovered);
  const ladderReady = arenaFound && nenArena && canEnterLadder({ ...nenArena, journey: true, done: nenArena.done || [] });
  const ladderMet = LADDER.filter((id) => nenArena?.known?.includes(id)).length;
  const selectedRewardCard = selectedSite?.rewardCardId
    ? byId?.get?.(selectedSite.rewardCardId) || {
        id: selectedSite.rewardCardId,
        number: selectedSite.rewardCardId,
        name: selectedSite.name,
      }
    : null;

  return (
    <section className="imap-page" aria-label="贪婪之岛冒险地图">
      <header className="imap-hero">
        <div className="imap-hero-title">
          <span className="gi-eyebrow">GREED ISLAND ATLAS</span>
          <h1>贪婪之岛 · 冒险地图</h1>
        </div>
        <div className="imap-hero-stats">
          <span className="imap-stat-pill">
            <Compass size={15} aria-hidden="true" />
            <span>已发现小游戏</span>
            <b>{discoveredCount}/{totalMinigames}</b>
          </span>
          <span className={"imap-stat-pill" + (earnedCount > 0 ? " is-earned" : "")}>
            <TrophyCupGlyph size={16} />
            <span>地图成就</span>
            <b>{earnedCount}/{Math.max(1, visibleAchievements.length)}</b>
          </span>
        </div>
      </header>

      <div className="imap-atlas-grid">
        {/* Stylized Greed Island Map Board */}
        <section className="imap-board-shell" aria-label="岛屿坐标图">
          <header className="imap-board-head">
            <strong>
              <Compass size={16} aria-hidden="true" />
              <span>岛屿地标 · 已发现 {discoveredCount}/{totalMinigames}</span>
            </strong>
            <span className="imap-board-coord">GI · SECTOR 01–{String(visibleSites.length).padStart(2, "0")}</span>
          </header>

          <div className="imap-canvas">
            <svg
              className="imap-svg"
              viewBox="0 0 800 500"
              preserveAspectRatio="none"
              aria-hidden="true"
            >
              <defs>
                <pattern id="imap-grid" width="40" height="40" patternUnits="userSpaceOnUse">
                  <path d="M 40 0 L 0 0 0 40" fill="none" stroke="rgba(255,246,224,0.06)" strokeWidth="1" />
                </pattern>
              </defs>
              <rect width="800" height="500" fill="url(#imap-grid)" />
              {/* Stylized Greed Island landmass silhouette */}
              <path
                d="M105 284 C88 202, 162 104, 280 86 C382 70, 480 84, 578 112 C668 138, 732 184, 712 258 C696 316, 638 384, 538 406 C444 426, 322 432, 218 394 C146 368, 118 328, 105 284 Z"
                fill="rgba(45, 32, 117, 0.72)"
                stroke="rgba(143, 245, 232, 0.42)"
                strokeWidth="3"
              />
              <path
                d="M142 276 C128 214, 192 136, 294 120 C384 106, 474 122, 558 144 C632 164, 678 202, 662 258 C650 302, 594 358, 512 376 C428 394, 318 398, 232 364 C174 342, 152 310, 142 276 Z"
                fill="rgba(107, 211, 90, 0.1)"
                stroke="rgba(255, 246, 224, 0.14)"
                strokeWidth="1.5"
                strokeDasharray="6 6"
              />
              {/* Travel paths from central Antokiba hub to the island landmarks */}
              <g stroke="rgba(255, 233, 138, 0.42)" strokeWidth="2.2" strokeDasharray="6 6" fill="none">
                <path d="M384 250 Q 272 302 176 340" />
                <path d="M384 250 Q 484 322 576 390" />
                <path d="M384 250 Q 518 214 640 190" />
                {visibleSites.some((site) => site.id === "limeiro_quiz") && (
                  <path d="M384 250 Q 394 165 400 80" />
                )}
                <path d="M384 250 Q 312 192 224 180" />
                {visibleSites.some((site) => site.id === "nen_arena") && (
                  <path className="imap-nen-route" d="M384 250 Q 352 326 368 405" />
                )}
              </g>
            </svg>

            {visibleSites.map((site) => {
              const isSelected = site.id === selectedSite.id;
              const isMinigame = site.status === "minigame";
              const lockedFog = Boolean(site.unlockEventId) && !site.discovered;
              const isNenArena = site.id === "nen_arena";
              const readyToExplore = lockedFog && mapIntroductions.some((entry) => entry.siteId === site.id);
              const arenaPendingDuels = isNenArena ? arenaDuels.filter((d) => d?.npcId).length : 0;
              const arenaUrgent = isNenArena && (Boolean(arenaBattle) || arenaPendingDuels > 0);
              const showPulse = (isMinigame && site.discovered && !site.completed) || arenaUrgent || readyToExplore;
              return (
                <button
                  key={site.id}
                  type="button"
                  className={
                    "imap-pin " +
                    (lockedFog ? "is-fog" : isMinigame ? "is-playable" : "is-portal") +
                    (site.id === "antokiba_trade" ? " is-trade" : "") +
                    (isNenArena ? " is-nen-arena" : "") +
                    (arenaUrgent ? " is-urgent" : "") +
                    (readyToExplore ? " is-ready" : "") +
                    (isSelected ? " is-selected" : "")
                  }
                  style={{ "--pin-x": `${site.xPct}%`, "--pin-y": `${site.yPct}%` }}
                  aria-pressed={isSelected}
                  aria-label={readyToExplore ? `可探索 · ${site.name}` : lockedFog ? `未探索坐标 · ${site.region}` : arenaUrgent ? `${t(site.name)} · ${arenaBattle ? t("对决进行中") : t("战书 {count} 封", { count: arenaPendingDuels })}` : `${t(site.name)} · ${t(site.subtitle)}`}
                  onClick={() => {
                    playClick();
                    setSelectedId(site.id);
                    if (isNenArena) revealArenaEntry(detailRef);
                    else if (readyToExplore || site.id === "antokiba_trade") {
                      requestAnimationFrame(() => detailRef.current?.scrollIntoView({ block: "nearest" }));
                    }
                  }}
                >
                  <span className="imap-pin-orb">
                    {showPulse && (
                      <span className="imap-pin-pulse" aria-hidden="true" />
                    )}
                    {lockedFog ? (
                      <HelpCircle size={22} color="var(--on-night-3)" aria-hidden="true" />
                    ) : (
                      <img
                        src={siteThumbURL(site)}
                        alt=""
                        draggable="false"
                        onError={(event) => fallbackSiteArt(event, site)}
                      />
                    )}
                    {site.completed && (
                      <span className="imap-pin-crown" aria-label="已通关">
                        <Crown size={12} aria-hidden="true" />
                      </span>
                    )}
                  </span>
                  <span className={"imap-pin-tag" + (arenaUrgent ? " is-duel-alert" : "")}>
                    {arenaUrgent
                      ? (arenaBattle ? t("实战中") : t("战书 ×{count}", { count: arenaPendingDuels }))
                      : readyToExplore
                        ? t(site.id === "antokiba_trade" ? "拜访交换店" : "探索骰台")
                        : lockedFog
                          ? "未探索"
                          : t(site.badgeLabel || site.name)}
                  </span>
                </button>
              );
            })}
          </div>
          {arenaFound && onOpenArena && (
            <div className="gi-map-ladder">
              <TrophyCupGlyph size={26} />
              <span><strong>{t("安多奇拔 · 三人连擂")}</strong>
                <small>{ladderReady ? t("一套咒语，连赢三人") : t("旅途结识擂主 {count}/3", { count: ladderMet })}</small>
              </span>
              <button type="button" className="gi-btn gi-btn--sm" disabled={arenaBusy}
                onClick={() => { playClick(); onOpenArena("arena"); }}>
                {t(ladderReady ? "前往连擂" : "参赛条件")}
              </button>
            </div>
          )}
        </section>

        {/* Selected Landmark Detail & Action Card */}
        <aside className="imap-detail" aria-live="polite" ref={detailRef}>
          {selectedSite.unlockEventId && !selectedSite.discovered ? (
            <>
              <div className="imap-detail-banner is-fog">
                <div className="imap-fog-cover">
                  <Lock size={36} aria-hidden="true" />
                  <span>迷雾中的岛屿坐标</span>
                </div>
                <div className="imap-detail-badges">
                  <span className="imap-region-pill">{t(selectedSite.region)}</span>
                  <span className="imap-status-pill is-coming_soon">
                    {selectedSite.id === "antokiba_rps"
                      ? "前中期主线解锁"
                      : selectedSite.id === "soufrabi_dodgeball"
                        ? "大后期主线解锁"
                        : selectedSite.id === "limeiro_quiz"
                          ? "终局主线解锁"
                          : offer ? "主线已达成" : "主线或奇遇解锁"}
                  </span>
                </div>
                <div className="imap-detail-head">
                  <h2>{offer ? t(selectedSite.name) : t("未探索坐标")}</h2>
                  <span>{selectedSite.id === "antokiba_trade" ? "悬赏都市深处的神秘商铺" : "旅途深处的未知试炼"}</span>
                </div>
              </div>
              <div className="imap-detail-body">
                <p className="imap-detail-desc">
                  {selectedSite.id === "antokiba_rps"
                    ? "这处坐标仍隐没在迷雾中。推进岛屿旅途至前中期主线后，即可绘入地图并开启常驻试炼。"
                    : selectedSite.id === "soufrabi_dodgeball"
                      ? "港口深处隐约传来海浪与轰鸣声——唯有推进岛屿旅途步入大后期，方可揭开这处高阶试炼的坐标。"
                      : selectedSite.id === "limeiro_quiz"
                        ? "云海之上隐约浮现白石尖塔——踏入贪婪之岛终局阶段后，受邀的资深猎人方可登临这座殿堂。"
                        : selectedSite.id === "antokiba_trade"
                          ? "收录 12 种非咒语卡后即可拜访安多奇拔交换店，选购每日缺卡与「S03 幻梦演武镜」等常驻道具。"
                          : "收录 14 种非咒语卡后即可前往多利亚斯命运骰台，抢先体验二十面风险骰试胆赌局。"}
                </p>
                {launchError?.id === selectedSite.id && <p className="rps-error" role="alert">{tx(launchError.message)}</p>}
                <button type="button" disabled={launching}
                  className={"gi-btn gi-btn--lg imap-detail-cta" + (offer ? "" : " gi-btn--night")}
                  onClick={async () => {
                    playClick();
                    if (!offer || !onExplore) return onOpenShop?.();
                    setLaunchError(null);
                    setLaunching(true);
                    try { await onExplore(offer.siteId); }
                    catch (err) { setLaunchError({ id: offer.siteId, message: err?.message || "暂时无法探索，请重试。" }); }
                    finally { setLaunching(false); }
                  }}
                >
                  {offer ? <Compass size={16} /> : <Lock size={15} aria-hidden="true" />}
                  <span>{t(offer?.label || "回商店推进旅途以探索")}</span>
                </button>
              </div>
            </>
          ) : (
            <>
              <div className={"imap-detail-banner" + (selectedSite.id === "antokiba_trade" ? " is-trade" : "")}>
                {selectedSite.id === "antokiba_trade" ? <AntokibaScene /> : <img
                  src={siteArtURL(selectedSite)}
                  alt={t(selectedSite.name)}
                  draggable="false"
                  onError={(event) => fallbackSiteArt(event, selectedSite)}
                />}
                <div className="imap-detail-scrim" aria-hidden="true" />
                <div className="imap-detail-badges">
                  <span className="imap-region-pill">{t(selectedSite.region)}</span>
                  <span
                    className={
                      "imap-status-pill is-" +
                      (selectedSite.status === "minigame"
                        ? "playable"
                        : selectedSite.id === "antokiba_trade"
                          ? "trade"
                          : "portal")
                    }
                  >
                    {t(selectedSite.badgeLabel)}
                  </span>
                </div>
                <div className="imap-detail-head">
                  <h2>{t(selectedSite.name)}</h2>
                  <span>{t(selectedSite.subtitle)}</span>
                </div>
              </div>

              <div className="imap-detail-body">
                <p className="imap-detail-desc">{t(selectedSite.description)}</p>

                {selectedSite.status === "minigame" && selectedSite.completed && selectedRewardCard && (
                  <div className="imap-prize-box">
                    <div className="imap-prize-box-head">
                      <span>已制霸 · 试炼藏品已收录</span>
                      <span>{selectedSite.wins > 0 ? `累计通关 ${selectedSite.wins} 次` : "已通关"}</span>
                    </div>
                    <ul className="imap-prize-list">
                      <li>
                        <TrophyCupGlyph size={16} />
                        <span>已点亮成就「{selectedSite.achievementLabel}」</span>
                      </li>
                      <li>
                        <img className="imap-prize-thumb" src={thumbURL(selectedRewardCard.id, "alt")} alt="" />
                        <span>№ {selectedRewardCard.number} {selectedRewardCard.name}</span>
                      </li>
                    </ul>
                  </div>
                )}

                <p className="imap-detail-lore">{t(selectedSite.canonNote)}</p>

                {selectedSite.id === "limeiro_quiz" && (
                  <p className={"imap-secret-hint" + (islandMap?.hasRulerInvite ? " is-perk-active" : "")}>
                    <span>
                      {islandMap?.hasRulerInvite
                        ? t("「110 支配者的邀请」已出战：本次应考享 1 次皇家豁免（答错免淘汰并由考官另换一题）")
                        : islandMap?.ownsRulerInvite
                          ? t("将已持有的「110 支配者的邀请」放入 Book! 出战，应考可享 1 次皇家豁免换题")
                          : t("十题满分全对通关；若在 Book! 装备「110 支配者的邀请」，可享 1 次皇家豁免换题")}
                    </span>
                  </p>
                )}

                {selectedSite.id !== "nen_arena" && selectedSite.status === "minigame" && Array.isArray(selectedSite.stages) && selectedSite.stages.length > 0 && (
                  <div className="imap-arena-stages-wrap">
                    <div className="imap-secret-stages" role="radiogroup" aria-label="选择赛场难度">
                      {selectedSite.stages.map((st) => {
                        const isPicked = selectedArenaStage === st.stage;
                        const unit = selectedSite.id === "antokiba_rps" ? "轮" : "波";
                        return (
                          <button
                            key={st.stage}
                            type="button"
                            role="radio"
                            aria-checked={isPicked}
                            disabled={!st.unlocked}
                            className={[
                              "imap-stage-pill",
                              isPicked ? "is-selected" : "",
                              st.cleared ? "is-cleared" : "",
                              !st.unlocked ? "is-locked" : "",
                            ].filter(Boolean).join(" ")}
                            title={st.unlocked ? st.difficultyHint : st.unlockReason || ""}
                            onClick={() => {
                              if (!st.unlocked) return;
                              playClick();
                              setSelectedStages((prev) => ({ ...prev, [selectedSite.id]: st.stage }));
                              setLaunchError(null);
                            }}
                          >
                            <span className="imap-stage-pill-top">
                              {st.cleared ? <Check size={11} strokeWidth={3} aria-hidden="true" /> : !st.unlocked ? <Lock size={11} aria-hidden="true" /> : null}
                              <b>{st.label} · {st.totalRounds}{unit}</b>
                            </span>
                            <em>{st.rewardLabel}</em>
                          </button>
                        );
                      })}
                    </div>
                    {selectedArenaStageView && (
                      <p className="imap-secret-hint">
                        <span>{selectedArenaStageView.difficultyHint}</span>
                      </p>
                    )}
                    {selectedSite.stages.some((st) => !st.unlocked && st.unlockReason) && (
                      <p className="imap-secret-locknote">
                        <Lock size={12} aria-hidden="true" />
                        <span>
                          {selectedSite.stages.find((st) => !st.unlocked)?.label}：
                          {selectedSite.stages.find((st) => !st.unlocked)?.unlockReason}
                        </span>
                      </p>
                    )}
                  </div>
                )}

                {selectedSite.id === "nen_arena" ? (
                  <NenArenaEntry
                    profile={nenArena}
                    onOpen={onOpenArena}
                    arenaDuels={arenaDuels}
                    arenaBusy={arenaBusy}
                    duelGate={duelGate}
                    onAcceptDuel={onAcceptDuel}
                    arenaBattle={arenaBattle}
                    onResumeDuel={onResumeDuel}
                  />
                ) : selectedSite.status === "minigame" ? (
                  <div className="imap-entry">
                    {launchError?.id === selectedSite.id && <p className="rps-error" role="alert">{tx(launchError.message)}</p>}
                    {!selectedSite.activeMatch && <small>{t("每局结束后休整 10 分钟，可付费加赛。")}</small>}
                    <MapChallengeButton
                      key={`${selectedSite.id}-${selectedArenaStage}`}
                      siteId={selectedSite.id}
                      match={selectedSite.activeMatch}
                      now={now}
                      coins={coins}
                      busy={launching}
                      className="gi-btn--lg imap-detail-cta"
                      onStart={retry => void launchMinigame(selectedSite, retry, selectedArenaStage)}
                    >
                      <Sparkles size={17} aria-hidden="true" />
                      <span>
                        {selectedSite.activeMatch?.status === "active"
                          ? `继续第 ${selectedSite.activeMatch.round}/${selectedSite.activeMatch.totalRounds || (selectedSite.id === "antokiba_rps" ? RPS_TOTAL_ROUNDS : selectedSite.id === "limeiro_quiz" ? LIMEIRO_QUIZ_ROUNDS : 3)} ${selectedSite.id === "limeiro_quiz" ? "题" : "轮"}挑战`
                          : selectedArenaStageView
                            ? `挑战${selectedArenaStageView.label}（${selectedArenaStageView.totalRounds}${selectedSite.id === "antokiba_rps" ? "轮" : "波"}）`
                            : selectedSite.activeMatch
                              ? t("免费再战")
                              : t(selectedSite.actionLabel)}
                      </span>
                    </MapChallengeButton>
                  </div>
                ) : (
                  <button
                    type="button"
                    className={
                      "gi-btn gi-btn--lg imap-detail-cta" +
                      (selectedSite.id === "antokiba_trade" ? " imap-trade-cta" : " gi-btn--sea")
                    }
                    onClick={() => {
                      playClick();
                      if (selectedSite.id === "antokiba_trade") onOpenTradeShop?.();
                      else onOpenShop?.();
                    }}
                  >
                    <span>{t(selectedSite.actionLabel)}</span>
                    <ArrowRight size={17} aria-hidden="true" />
                  </button>
                )}
                {selectedSite.id === "antokiba_trade" && (
                  <BountyBoard ready={arenaFound} busy={arenaBusy} battle={arenaBattle} gate={duelGate}
                    activeBounties={activeBounties} dreamMirror={Boolean(nenArena?.dreamMirror)}
                    onAccept={onAcceptDuel} onResume={onResumeDuel} onPractice={onOpenArena} />
                )}
              </div>
            </>
          )}
        </aside>
      </div>

      {/* Exclusive Map Achievements (prizes stay hidden until earned; Limeiro hidden until 99/100 or legacy earned!) */}
      <section className="imap-trophy-section" aria-label="常驻地图试炼成就">
        <header className="imap-trophy-head">
          <strong>地图常驻成就（{earnedCount}/{visibleAchievements.length}）</strong>
          <span>通关各地标试炼后点亮专属印记并揭晓秘宝</span>
        </header>
        <div className="imap-ach-grid">
          {visibleAchievements.map((ach) => {
            const linkedSite = sites.find((s) => s.id === ach.siteId);
            const isDiscovered = Boolean(linkedSite?.discovered);
            const card = byId?.get?.(ach.rewardCardId) || {
              id: ach.rewardCardId,
              number: ach.rewardCardId,
              name: ach.label,
            };
            const variant = ach.rewardStereo ? "stereo" : "alt";
            return (
              <div key={ach.id} className={"imap-ach-card" + (ach.earned ? " is-earned" : "")}>
                <span className={"imap-ach-seal is-sm" + (ach.earned ? " is-earned" : "")} aria-hidden="true">
                  {ach.earned ? (
                    <MilestoneGlyph kind={ach.glyphKind} size={22} />
                  ) : (
                    <Lock size={18} />
                  )}
                </span>
                <div className="imap-ach-copy">
                  <strong>
                    <span>{ach.earned ? ach.label : isDiscovered ? `${linkedSite.name} · 试炼印记` : "？？？"}</span>
                    <span className={"imap-ach-state" + (ach.earned ? " is-earned" : "")}>
                      {ach.earned ? "已解锁" : isDiscovered ? "待通关" : "未探索"}
                    </span>
                  </strong>
                  <p>
                    {ach.earned
                      ? ach.detail
                      : isDiscovered
                        ? `完成「${linkedSite.name} · ${linkedSite.badgeLabel}」试炼后解锁`
                        : "推进岛屿旅途，发现隐藏地标后显现"}
                  </p>
                  {ach.earned && (
                    <button
                      type="button"
                      className={"imap-ach-inspect" + (ach.rewardMapExclusive ? " is-exclusive" : "")}
                      disabled={!onInspectCard}
                      onClick={() => {
                        if (!onInspectCard) return;
                        playClick();
                        onInspectCard(card, variant);
                      }}
                    >
                      <span>
                        鉴赏 № {card.number} {card.name}
                      </span>
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* Secret Landmarks discovered organically during Island Journeys (hidden until found!) */}
      {Array.isArray(discoveredTrials) && discoveredTrials.length > 0 && (
        <section className="imap-trophy-section imap-trials-section" aria-label={t("已发现秘境")}>
          <header className="imap-trophy-head">
            <strong>
              <Compass size={16} aria-hidden="true" />
              <span>{t("已发现秘境")}（{discoveredTrials.length}）</span>
            </strong>
            <span>{t("每处秘境含三档难度 · 休整 10 分钟后可免费再战")}</span>
          </header>
          <div className="imap-secret-grid">
            {discoveredTrials.map((entry) => (
              <SecretLandmarkCard
                key={entry.id}
                entry={entry}
                byId={byId}
                now={now}
                coins={coins}
                onLaunchTrial={onLaunchTrial}
              />
            ))}
          </div>
        </section>
      )}

      {openModalSiteId === "antokiba_rps" && (
        <RpsTournamentModal
          match={rps.activeMatch}
          rpsStats={rps}
          byId={byId}
          coins={coins}
          now={now}
          onStart={onStartRps || ((retry, stage) => onStartMinigame?.("antokiba_rps", retry, stage))}
          onPlay={onPlayRps || ((hand, el) => onPlayMinigame?.("antokiba_rps", hand, el))}
          onInspectCard={onInspectCard}
          onClose={() => setOpenModalSiteId(null)}
        />
      )}

      {openModalSiteId === "soufrabi_dodgeball" && (
        <DodgeballArenaModal
          match={islandMap?.minigames?.soufrabi_dodgeball?.activeMatch}
          siteStages={dodgeballSite?.stages || null}
          recommendedStage={dodgeballSite?.recommendedStage || 1}
          byId={byId}
          coins={coins}
          now={now}
          onStart={onStartMinigame}
          onPlay={onPlayMinigame}
          onInspectCard={onInspectCard}
          onClose={() => setOpenModalSiteId(null)}
        />
      )}

      {openModalSiteId &&
        openModalSiteId !== "soufrabi_dodgeball" &&
        isGenericMinigameSiteId(openModalSiteId) && (
        <MapMinigameModal
          siteId={openModalSiteId}
          match={islandMap?.minigames?.[openModalSiteId]?.activeMatch}
          hasInsightBuff={Boolean(islandMap?.hasInsightBuff)}
          hasRulerInvite={Boolean(islandMap?.hasRulerInvite)}
          byId={byId}
          coins={coins}
          now={now}
          onStart={onStartMinigame}
          onPlay={onPlayMinigame}
          onInspectCard={onInspectCard}
          onClose={() => setOpenModalSiteId(null)}
        />
      )}
    </section>
  );
}
