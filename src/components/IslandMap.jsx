import React, { useEffect, useMemo, useRef, useState } from "react";
import { ArrowRight, Compass, Crown, HelpCircle, Lock, Sparkles } from "lucide-react";
import { ISLAND_MAP_SITES, LIMEIRO_QUIZ_ROUNDS, RPS_TOTAL_ROUNDS, isGenericMinigameSiteId } from "../domain/island-map.ts";
import { displayURL, thumbURL } from "../game";
import { useI18n } from "../i18n/react.jsx";
import { assetUrl } from "../../shared/pwa/assets.js";
import { playClick } from "../utils/sound";
import {
  IslandMapGlyph,
  MilestoneGlyph,
  TrophyCupGlyph,
} from "./IslandGlyphs";
import MapChallengeButton from "./MapChallengeButton";
import { AntokibaScene } from "./TradeShop";
import RpsTournamentModal from "./RpsTournamentModal";
import DodgeballArenaModal from "./DodgeballArenaModal";
import MapMinigameModal from "./MapMinigameModal";
import NenArenaEntry from "./NenArenaEntry";
import "../styles/island-map.css";

// On phones the details sit below the atlas. Keep the selected pin in view
// where possible and the arena button above the fixed bottom navigation.
function revealArenaEntry(detailRef) {
  if (!window.matchMedia("(max-width: 860px)").matches) return;
  requestAnimationFrame(() => {
    detailRef.current?.querySelector(".nen-entry-cta")?.scrollIntoView({
      block: "end",
      behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth",
    });
  });
}

/**
 * Greed Island Adventure World Map Page (`#map`).
 * Revealed by the first landmark encounter on the journey.
 * Every Rare Event unlocks its own playable permanent minigame, canon card, and achievement!
 *
 * @param {{
 *   islandMap: any,
 *   byId: ReadonlyMap<string, any> | null,
 *   coins?: number | null,
 *   now?: number,
 *   initialSiteId?: string | null,
 *   onStartRps?: (retry?: import("../domain/island-map.ts").MapRetryRequest) => Promise<any>,
 *   onPlayRps?: (hand: any, el?: any) => Promise<any>,
 *   onStartMinigame?: (siteId: string, retry?: import("../domain/island-map.ts").MapRetryRequest) => Promise<any>,
 *   onPlayMinigame?: (siteId: string, choice: string, el?: any) => Promise<any>,
 *   onOpenShop?: () => void,
 *   onOpenTradeShop?: () => void,
 *   nenArena?: Record<string, any> | null,
 *   onOpenArena?: (() => void) | null,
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
  byId,
  coins = null,
  now,
  initialSiteId = null,
  onStartRps,
  onPlayRps,
  onStartMinigame,
  onPlayMinigame,
  onOpenShop,
  onOpenTradeShop,
  nenArena = null,
  onOpenArena = null,
  arenaDuels = [],
  arenaBusy = false,
  duelGate = null,
  onAcceptDuel = null,
  arenaBattle = null,
  onResumeDuel = null,
  onInspectCard = null,
}) {
  const { t, tx } = useI18n();
  const sites = islandMap?.sites || ISLAND_MAP_SITES.map((s) => ({ ...s, discovered: true, completed: false, wins: 0, activeMatch: null }));
  const visibleSites = useMemo(
    () => sites.filter((site) => site.id !== "nen_arena" || site.discovered),
    [sites],
  );
  const defaultSiteId = useMemo(() => {
    const initialSite = initialSiteId && sites.find((site) => site.id === initialSiteId);
    if (initialSite && (initialSite.id !== "nen_arena" || initialSite.discovered)) return initialSite.id;
    const discoveredArena = sites.find((site) => site.id === "nen_arena" && site.discovered);
    const firstDiscoveredMinigame = sites.find((s) => s.status === "minigame" && s.discovered);
    if (discoveredArena && (arenaBattle || !firstDiscoveredMinigame)) return discoveredArena.id;
    return firstDiscoveredMinigame?.id || sites[0]?.id || "antokiba_rps";
  }, [initialSiteId, sites, arenaBattle]);

  const [selectedId, setSelectedId] = useState(defaultSiteId);
  const [openModalSiteId, setOpenModalSiteId] = useState(null);
  const [launching, setLaunching] = useState(false);
  const [launchError, setLaunchError] = useState(null);
  const appliedInitialSiteRef = useRef(null);
  const detailRef = useRef(null);

  useEffect(() => {
    const initialSite = initialSiteId && sites.find((site) => site.id === initialSiteId);
    if (!initialSiteId) {
      appliedInitialSiteRef.current = null;
    } else if (
      initialSite &&
      (initialSite.id !== "nen_arena" || initialSite.discovered) &&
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
  const achievements = islandMap?.achievements || [];
  const earnedCount = achievements.filter((a) => a.earned).length;
  const discoveredCount = islandMap?.discoveredCount ?? sites.filter((s) => s.status === "minigame" && s.discovered).length;
  const totalMinigames = islandMap?.totalMinigames ?? 4;

  const siteArtURL = (site, variant = "normal") =>
    site?.artAsset ? assetUrl(site.artAsset) : displayURL(site?.artCardId || "1005", variant);

  const siteThumbURL = (site, variant = "normal") =>
    site?.artAsset ? assetUrl(site.artAsset) : thumbURL(site?.artCardId || "1005", variant);

  const fallbackSiteArt = (event, site) => {
    if (!site?.artAsset || event.currentTarget.dataset.fallbackApplied === "true") return;
    event.currentTarget.dataset.fallbackApplied = "true";
    event.currentTarget.src = displayURL(site.artCardId || "1005", "normal");
  };

  async function launchMinigame(site, retry) {
    if (launching || !site || !site.discovered) return;
    playClick();
    setLaunching(true);
    setLaunchError(null);
    try {
      if (site.id === "antokiba_rps") {
        if (!rps.activeMatch || rps.activeMatch.status !== "active") {
          if (onStartRps) await onStartRps(retry);
          else if (onStartMinigame) await onStartMinigame("antokiba_rps", retry);
        }
        setOpenModalSiteId("antokiba_rps");
      } else if (isGenericMinigameSiteId(site.id)) {
        const cur = islandMap?.minigames?.[site.id]?.activeMatch;
        if (!cur || cur.status !== "active") {
          if (onStartMinigame) await onStartMinigame(site.id, retry);
        }
        setOpenModalSiteId(site.id);
      }
    } catch (error) {
      setLaunchError({ id: site.id, message: error.message });
    } finally {
      setLaunching(false);
    }
  }

  if (!islandMap?.unlocked) {
    return (
      <section className="imap-page" aria-label="贪婪之岛冒险地图">
        <div className="imap-locked">
          <span className="imap-locked-icon" aria-hidden="true">
            <IslandMapGlyph size={30} />
          </span>
          <h2>岛屿常驻地图尚未绘制</h2>
          <p>
            在魔法商店推进岛屿旅途，每当你触发一次稀有奇遇事件，都会在贪婪之岛地图上永久点亮一座原著地标与专属常驻小游戏。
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
            <b>{earnedCount}/{Math.max(1, achievements.length)}</b>
          </span>
        </div>
      </header>

      <div className="imap-atlas-grid">
        {/* Stylized Greed Island Map Board */}
        <section className="imap-board-shell" aria-label="岛屿坐标图">
          <header className="imap-board-head">
            <strong>
              <Compass size={16} aria-hidden="true" />
              <span>稀有事件地标 · 已发现 {discoveredCount}/{totalMinigames}</span>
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
                <path d="M384 250 Q 394 165 400 80" />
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
              return (
                <button
                  key={site.id}
                  type="button"
                  className={
                    "imap-pin " +
                    (lockedFog ? "is-fog" : isMinigame ? "is-playable" : "is-portal") +
                    (site.id === "antokiba_trade" ? " is-trade" : "") +
                    (isNenArena ? " is-nen-arena" : "") +
                    (isSelected ? " is-selected" : "")
                  }
                  style={{ "--pin-x": `${site.xPct}%`, "--pin-y": `${site.yPct}%` }}
                  aria-pressed={isSelected}
                  aria-label={lockedFog ? `未探索坐标 · ${site.region}` : `${t(site.name)} · ${t(site.subtitle)}`}
                  onClick={() => {
                    playClick();
                    setSelectedId(site.id);
                    if (isNenArena) revealArenaEntry(detailRef);
                  }}
                >
                  <span className="imap-pin-orb">
                    {isMinigame && site.discovered && !site.completed && (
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
                  <span className="imap-pin-tag">{lockedFog ? "未探索" : t(site.badgeLabel || site.name)}</span>
                </button>
              );
            })}
          </div>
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
                          : "中期奇遇解锁"}
                  </span>
                </div>
                <div className="imap-detail-head">
                  <h2>未探索坐标</h2>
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
                          ? "悬赏都市的街角隐约传来商贩叫卖声——推进岛屿旅途步入中期后，触发偶遇事件即可永久开启这处神秘店铺。"
                          : "这处常驻试炼坐标尚未绘入地图。继续在魔法商店推进岛屿旅途，等待奇遇指引揭开迷雾！"}
                </p>
                <button
                  type="button"
                  className="gi-btn gi-btn--night gi-btn--lg imap-detail-cta"
                  onClick={() => {
                    playClick();
                    onOpenShop?.();
                  }}
                >
                  <Lock size={15} aria-hidden="true" />
                  <span>回商店推进旅途以探索</span>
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
                      key={selectedSite.id}
                      siteId={selectedSite.id}
                      match={selectedSite.activeMatch}
                      now={now}
                      coins={coins}
                      busy={launching}
                      className="gi-btn--lg imap-detail-cta"
                      onStart={retry => void launchMinigame(selectedSite, retry)}
                    >
                      <Sparkles size={17} aria-hidden="true" />
                      <span>
                        {selectedSite.activeMatch?.status === "active"
                          ? `继续第 ${selectedSite.activeMatch.round}/${selectedSite.activeMatch.totalRounds || (selectedSite.id === "antokiba_rps" ? RPS_TOTAL_ROUNDS : selectedSite.id === "limeiro_quiz" ? LIMEIRO_QUIZ_ROUNDS : 3)} 轮挑战`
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
              </div>
            </>
          )}
        </aside>
      </div>

      {/* 4 Exclusive Map Achievements (prizes stay hidden until earned!) */}
      <section className="imap-trophy-section" aria-label="常驻地图试炼成就">
        <header className="imap-trophy-head">
          <strong>地图常驻成就（{earnedCount}/{achievements.length}）</strong>
          <span>通关各地标试炼后点亮专属印记并揭晓秘宝</span>
        </header>
        <div className="imap-ach-grid">
          {achievements.map((ach) => {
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

      {openModalSiteId === "antokiba_rps" && (
        <RpsTournamentModal
          match={rps.activeMatch}
          rpsStats={rps}
          byId={byId}
          coins={coins}
          now={now}
          onStart={onStartRps || (retry => onStartMinigame?.("antokiba_rps", retry))}
          onPlay={onPlayRps || ((hand, el) => onPlayMinigame?.("antokiba_rps", hand, el))}
          onInspectCard={onInspectCard}
          onClose={() => setOpenModalSiteId(null)}
        />
      )}

      {openModalSiteId === "soufrabi_dodgeball" && (
        <DodgeballArenaModal
          match={islandMap?.minigames?.soufrabi_dodgeball?.activeMatch}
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
