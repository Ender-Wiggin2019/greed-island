import React, { useEffect, useMemo, useState } from "react";
import { ArrowRight, Compass, Crown, HelpCircle, Lock, Sparkles } from "lucide-react";
import { ISLAND_MAP_SITES, RPS_TOTAL_ROUNDS, isGenericMinigameSiteId } from "../domain/island-map.ts";
import { displayURL, thumbURL } from "../game";
import { playClick } from "../utils/sound";
import {
  AffixPrismGlyph,
  IslandMapGlyph,
  MilestoneGlyph,
  TrophyCupGlyph,
} from "./IslandGlyphs";
import RpsTournamentModal from "./RpsTournamentModal";
import DodgeballArenaModal from "./DodgeballArenaModal";
import MapMinigameModal from "./MapMinigameModal";
import "../styles/island-map.css";

/**
 * Greed Island Adventure World Map Page (`#map`).
 * Unlocked permanently once any of the 4 Rare Journey Events fires (or #101 Detailed Island Map).
 * Every Rare Event unlocks its own playable permanent minigame, canon card, and achievement!
 *
 * @param {{
 *   islandMap: any,
 *   byId: ReadonlyMap<string, any> | null,
 *   coins?: number | null,
 *   initialSiteId?: string | null,
 *   onStartRps?: () => Promise<any>,
 *   onPlayRps?: (hand: any, el?: any) => Promise<any>,
 *   onStartMinigame?: (siteId: string) => Promise<any>,
 *   onPlayMinigame?: (siteId: string, choice: string, el?: any) => Promise<any>,
 *   onOpenShop?: () => void,
 *   onInspectCard?: ((card: any, variant: string) => void) | null,
 * }} props
 */
export default function IslandMap({
  islandMap,
  byId,
  coins = null,
  initialSiteId = null,
  onStartRps,
  onPlayRps,
  onStartMinigame,
  onPlayMinigame,
  onOpenShop,
  onInspectCard = null,
}) {
  const sites = islandMap?.sites || ISLAND_MAP_SITES.map((s) => ({ ...s, discovered: true, completed: false, wins: 0, activeMatch: null }));
  const defaultSiteId = useMemo(() => {
    if (initialSiteId && sites.some((s) => s.id === initialSiteId)) return initialSiteId;
    const firstDiscoveredMinigame = sites.find((s) => s.status === "minigame" && s.discovered);
    return firstDiscoveredMinigame?.id || sites[0]?.id || "antokiba_rps";
  }, [initialSiteId, sites]);

  const [selectedId, setSelectedId] = useState(defaultSiteId);
  const [openModalSiteId, setOpenModalSiteId] = useState(null);
  const [launching, setLaunching] = useState(false);

  useEffect(() => {
    if (initialSiteId && sites.some((s) => s.id === initialSiteId)) {
      setSelectedId(initialSiteId);
    }
  }, [initialSiteId, sites]);

  const selectedSite = useMemo(
    () => sites.find((s) => s.id === selectedId) || sites[0],
    [sites, selectedId],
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

  async function launchMinigame(site) {
    if (launching || !site || !site.discovered) return;
    playClick();
    setLaunching(true);
    try {
      if (site.id === "antokiba_rps") {
        if (!rps.activeMatch || rps.activeMatch.status !== "active") {
          if (onStartRps) await onStartRps();
          else if (onStartMinigame) await onStartMinigame("antokiba_rps");
        }
        setOpenModalSiteId("antokiba_rps");
      } else if (isGenericMinigameSiteId(site.id)) {
        const cur = islandMap?.minigames?.[site.id]?.activeMatch;
        if (!cur || cur.status !== "active") {
          if (onStartMinigame) await onStartMinigame(site.id);
        }
        setOpenModalSiteId(site.id);
      }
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
            <span className="imap-board-coord">GI · SECTOR 01–05</span>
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
              {/* Travel paths from central Antokiba hub to all 4 cities */}
              <g stroke="rgba(255, 233, 138, 0.42)" strokeWidth="2.2" strokeDasharray="6 6" fill="none">
                <path d="M384 250 Q 272 302 176 340" />
                <path d="M384 250 Q 484 322 576 390" />
                <path d="M384 250 Q 518 214 640 190" />
                <path d="M384 250 Q 394 165 400 80" />
              </g>
            </svg>

            {sites.map((site) => {
              const isSelected = site.id === selectedSite.id;
              const isMinigame = site.status === "minigame";
              const lockedFog = isMinigame && !site.discovered;
              return (
                <button
                  key={site.id}
                  type="button"
                  className={
                    "imap-pin " +
                    (lockedFog ? "is-fog" : isMinigame ? "is-playable" : "is-portal") +
                    (isSelected ? " is-selected" : "")
                  }
                  style={{ "--pin-x": `${site.xPct}%`, "--pin-y": `${site.yPct}%` }}
                  aria-pressed={isSelected}
                  aria-label={lockedFog ? `未探索坐标 · ${site.name}` : `${site.name} · ${site.subtitle}`}
                  onClick={() => {
                    playClick();
                    setSelectedId(site.id);
                  }}
                >
                  <span className="imap-pin-orb">
                    {isMinigame && site.discovered && !site.completed && (
                      <span className="imap-pin-pulse" aria-hidden="true" />
                    )}
                    {lockedFog ? (
                      <HelpCircle size={22} color="var(--on-night-3)" aria-hidden="true" />
                    ) : (
                      <img src={thumbURL(site.artCardId, "normal")} alt="" draggable="false" />
                    )}
                    {site.completed && (
                      <span className="imap-pin-crown" aria-label="已通关">
                        <Crown size={12} aria-hidden="true" />
                      </span>
                    )}
                  </span>
                  <span className="imap-pin-tag">{lockedFog ? "未探索" : site.name}</span>
                </button>
              );
            })}
          </div>
        </section>

        {/* Selected Landmark Detail & Action Card */}
        <aside className="imap-detail" aria-live="polite">
          {selectedSite.status === "minigame" && !selectedSite.discovered ? (
            <>
              <div className="imap-detail-banner is-fog">
                <div className="imap-fog-cover">
                  <Lock size={36} aria-hidden="true" />
                  <span>迷雾中的岛屿坐标</span>
                </div>
                <div className="imap-detail-badges">
                  <span className="imap-region-pill">{selectedSite.region}</span>
                  <span className="imap-status-pill is-coming_soon">
                    {selectedSite.id === "antokiba_rps"
                      ? "前中期主线解锁"
                      : selectedSite.id === "soufrabi_dodgeball"
                        ? "大后期主线解锁"
                        : "稀有奇遇解锁"}
                  </span>
                </div>
                <div className="imap-detail-head">
                  <h2>{selectedSite.name}</h2>
                  <span>{selectedSite.subtitle}</span>
                </div>
              </div>
              <div className="imap-detail-body">
                <p className="imap-detail-desc">
                  {selectedSite.id === "antokiba_rps"
                    ? `推进岛屿旅途至前中期主线「${selectedSite.unlockEventTitle}」后，即可永久解锁并随时来此登台参加八轮每日猜拳！`
                    : selectedSite.id === "soufrabi_dodgeball"
                      ? `推进岛屿旅途至大后期主线「${selectedSite.unlockEventTitle}」后，即可永久解锁并随时踏入灯塔球场与磊札展开躲避球反杀战！`
                      : `这处常驻小游戏坐标尚未绘入地图。在岛屿旅途中触发稀有奇遇事件「${selectedSite.unlockEventTitle}」后，即可永久解锁并随时来此挑战！`}
                </p>
                <div className="imap-prize-box">
                  <div className="imap-prize-box-head">
                    <span>解锁后可赢取</span>
                    <span>原著卡牌 + 专属成就</span>
                  </div>
                  <ul className="imap-prize-list">
                    <li>
                      <TrophyCupGlyph size={16} />
                      <span>专属成就徽章「{selectedSite.achievementLabel}」</span>
                    </li>
                    <li>
                      <AffixPrismGlyph size={16} />
                      <span>{selectedSite.rewardSummary}</span>
                    </li>
                  </ul>
                </div>
                <button
                  type="button"
                  className="gi-btn gi-btn--night gi-btn--lg imap-detail-cta"
                  onClick={() => {
                    playClick();
                    onOpenShop?.();
                  }}
                >
                  <Lock size={15} aria-hidden="true" />
                  <span>回商店推进旅途以解锁</span>
                </button>
              </div>
            </>
          ) : (
            <>
              <div className="imap-detail-banner">
                <img
                  src={displayURL(selectedSite.artCardId, "normal")}
                  alt={selectedSite.name}
                  draggable="false"
                />
                <div className="imap-detail-scrim" aria-hidden="true" />
                <div className="imap-detail-badges">
                  <span className="imap-region-pill">{selectedSite.region}</span>
                  <span className={"imap-status-pill is-" + (selectedSite.status === "minigame" ? "playable" : "portal")}>
                    {selectedSite.badgeLabel}
                  </span>
                </div>
                <div className="imap-detail-head">
                  <h2>{selectedSite.name}</h2>
                  <span>{selectedSite.subtitle}</span>
                </div>
              </div>

              <div className="imap-detail-body">
                <p className="imap-detail-desc">{selectedSite.description}</p>

                {selectedSite.status === "minigame" && selectedRewardCard && (
                  <div className="imap-prize-box">
                    <div className="imap-prize-box-head">
                      <span>
                        {selectedSite.completed
                          ? "已制霸 · 首胜奖励已领取"
                          : selectedSite.id === "antokiba_rps"
                            ? `首次${RPS_TOTAL_ROUNDS}轮连胜夺冠奖励`
                            : "首次三轮全胜奖励"}
                      </span>
                      <span>{selectedSite.rewardMapExclusive ? "卡包无法抽到" : "零费用随时挑战"}</span>
                    </div>
                    <ul className="imap-prize-list">
                      <li>
                        <TrophyCupGlyph size={16} />
                        <span>专属成就徽章「{selectedSite.achievementLabel}」</span>
                      </li>
                      <li>
                        <img className="imap-prize-thumb" src={thumbURL(selectedRewardCard.id, "alt")} alt="" />
                        <span>{selectedSite.rewardSummary}</span>
                      </li>
                    </ul>
                  </div>
                )}

                <p className="imap-detail-lore">{selectedSite.canonNote}</p>

                {selectedSite.status === "minigame" ? (
                  <button
                    type="button"
                    className="gi-btn gi-btn--lg imap-detail-cta"
                    disabled={launching}
                    onClick={() => void launchMinigame(selectedSite)}
                  >
                    <Sparkles size={17} aria-hidden="true" />
                    <span>
                      {selectedSite.activeMatch?.status === "active"
                        ? `继续第 ${selectedSite.activeMatch.round}/${selectedSite.activeMatch.totalRounds || (selectedSite.id === "antokiba_rps" ? RPS_TOTAL_ROUNDS : 3)} 轮挑战`
                        : selectedSite.completed
                          ? `再次挑战 · ${selectedSite.badgeLabel}`
                          : selectedSite.actionLabel}
                    </span>
                  </button>
                ) : (
                  <button
                    type="button"
                    className="gi-btn gi-btn--sea gi-btn--lg imap-detail-cta"
                    onClick={() => {
                      playClick();
                      onOpenShop?.();
                    }}
                  >
                    <span>{selectedSite.actionLabel}</span>
                    <ArrowRight size={17} aria-hidden="true" />
                  </button>
                )}
              </div>
            </>
          )}
        </aside>
      </div>

      {/* 4 Exclusive Map Achievements & Card Trophy Grid */}
      <section className="imap-trophy-section" aria-label="常驻地图成就与限定奖品">
        <header className="imap-trophy-head">
          <strong>地图常驻成就（{earnedCount}/{achievements.length}）</strong>
          <span>每通关一座稀有事件小游戏，永久点亮徽章与原著卡牌</span>
        </header>
        <div className="imap-ach-grid">
          {achievements.map((ach) => {
            const card = byId?.get?.(ach.rewardCardId) || {
              id: ach.rewardCardId,
              number: ach.rewardCardId,
              name: ach.label,
            };
            const variant = ach.rewardStereo ? "stereo" : "alt";
            return (
              <div key={ach.id} className={"imap-ach-card" + (ach.earned ? " is-earned" : "")}>
                <span className={"imap-ach-seal is-sm" + (ach.earned ? " is-earned" : "")} aria-hidden="true">
                  <MilestoneGlyph kind={ach.glyphKind} size={22} />
                </span>
                <div className="imap-ach-copy">
                  <strong>
                    <span>{ach.label}</span>
                    <span className={"imap-ach-state" + (ach.earned ? " is-earned" : "")}>
                      {ach.earned ? "已解锁" : "未解锁"}
                    </span>
                  </strong>
                  <p>{ach.detail}</p>
                  <button
                    type="button"
                    className={"imap-ach-inspect" + (ach.rewardMapExclusive ? " is-exclusive" : "")}
                    disabled={!ach.earned || !onInspectCard}
                    onClick={() => {
                      if (!ach.earned || !onInspectCard) return;
                      playClick();
                      onInspectCard(card, variant);
                    }}
                  >
                    <span>
                      № {card.number} {card.name} · {ach.rewardMapExclusive ? "地图限定立体动画" : ach.rewardStereo ? "SS★ 立体动画" : "全幅异画"}
                    </span>
                  </button>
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
          onStart={onStartRps || (() => onStartMinigame?.("antokiba_rps"))}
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
          onStart={onStartMinigame}
          onPlay={onPlayMinigame}
          onInspectCard={onInspectCard}
          onClose={() => setOpenModalSiteId(null)}
        />
      )}
    </section>
  );
}
