import React, { useEffect, useMemo, useState } from "react";
import {
  Check,
  ChevronDown,
  ChevronRight,
  Lock,
  Sparkles,
  Trophy,
} from "lucide-react";
import HunterLicense from "./HunterLicense";
import StoryIcon from "./StoryIcon";
import { thumbURL } from "../game";
import { getRarityTier } from "../utils/rarity";
import { getStoryTheme } from "../utils/story-themes";
import { playAffixSelect, playClick } from "../utils/sound";

function StoryCollectionLedger({
  storyCollections,
  ownedCardIds,
  ownedVariantById,
  cardCatalog,
  completed,
  onInspect,
}) {
  const [filter, setFilter] = useState("all");
  const linkedSeries = typeof location !== "undefined" ? location.hash.split("/series/")[1] : "";

  const catalogById = useMemo(
    () => new Map(cardCatalog.map((card) => [card.id, card])),
    [cardCatalog],
  );

  const enriched = useMemo(() => {
    return [...storyCollections]
      .map((story, index) => {
        const theme = getStoryTheme(story.id);
        const ratio = story.total > 0 ? story.owned / story.total : 0;
        const state = story.total > 0 && story.owned >= story.total ? "complete" : story.owned > 0 ? "partial" : "empty";
        return { story, theme, ratio, state, index };
      })
      .sort((a, b) => {
        if (b.ratio !== a.ratio) return b.ratio - a.ratio;
        if (a.theme.category !== b.theme.category) return a.theme.category === "canon" ? -1 : 1;
        return a.index - b.index;
      });
  }, [storyCollections]);

  const stats = useMemo(() => {
    let totalEntries = 0;
    let unlockedEntries = 0;
    let canonCount = 0;
    let loreCount = 0;
    let partialCount = 0;
    for (const item of enriched) {
      totalEntries += item.story.total;
      unlockedEntries += item.story.owned;
      if (item.theme.category === "canon") canonCount += 1;
      else loreCount += 1;
      if (item.state === "partial") partialCount += 1;
    }
    const pct = totalEntries > 0 ? Math.round((unlockedEntries / totalEntries) * 100) : 0;
    return { totalEntries, unlockedEntries, canonCount, loreCount, partialCount, pct };
  }, [enriched]);

  const visible = useMemo(() => {
    if (filter === "canon") return enriched.filter((x) => x.theme.category === "canon");
    if (filter === "lore") return enriched.filter((x) => x.theme.category === "lore");
    if (filter === "partial") return enriched.filter((x) => x.state === "partial");
    if (filter === "complete") return enriched.filter((x) => x.state === "complete");
    return enriched;
  }, [enriched, filter]);

  useEffect(() => {
    if (!linkedSeries) return;
    setFilter("all");
    const timer = requestAnimationFrame(() => {
      const group = document.getElementById("series-" + linkedSeries);
      if (group) {
        group.open = true;
        group.scrollIntoView({ behavior: "smooth", block: "start" });
        group.querySelector("summary")?.focus({ preventScroll: true });
      }
    });
    return () => cancelAnimationFrame(timer);
  }, [linkedSeries]);

  const tabs = [
    { id: "all", label: "全部系列", count: enriched.length },
    { id: "canon", label: "主角羁绊", count: stats.canonCount },
    { id: "lore", label: "岛屿奇闻", count: stats.loreCount },
    { id: "partial", label: "收集中", count: stats.partialCount },
    { id: "complete", label: "已集齐", count: completed },
  ];

  return (
    <section className="hunter-license-ledger-section hunter-license-story-section">
      <div className="hunter-license-story-hero">
        <div className="hunter-license-story-heading">
          <div className="story-codex-title-wrap">
            <span className="story-codex-eyebrow">
              <Sparkles size={12} aria-hidden="true" />
              NEN STORY CODEX · 词条图鉴
            </span>
            <h3>系列收藏成就</h3>
          </div>

          <div className="story-codex-kpi-row">
            <span className="story-codex-pill is-gold">
              <Trophy size={12} aria-hidden="true" />
              <span>已集齐</span>
              <b>
                {completed} / {enriched.length}
              </b>
            </span>
            <span className="story-codex-pill is-jade">
              <Sparkles size={12} aria-hidden="true" />
              <span>已点亮词条</span>
              <b>
                {stats.unlockedEntries} / {stats.totalEntries}
              </b>
            </span>
          </div>
        </div>

        <div className="story-codex-progress-bar" aria-label={`词条总收集进度 ${stats.pct}%`}>
          <div className="story-codex-progress-track">
            <i style={{ width: `${stats.pct}%` }} />
          </div>
          <span className="story-codex-progress-pct">{stats.pct}%</span>
        </div>

        <div className="story-codex-filters" role="tablist" aria-label="筛选词条系列">
          {tabs.map((tab) => {
            const active = filter === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={active}
                className={"story-codex-filter" + (active ? " is-active" : "")}
                onClick={() => {
                  if (filter !== tab.id) {
                    playAffixSelect(tab.id === "complete");
                    setFilter(tab.id);
                  }
                }}
              >
                <span>{tab.label}</span>
                <small>{tab.count}</small>
              </button>
            );
          })}
        </div>
      </div>

      {visible.length === 0 ? (
        <div className="story-codex-empty">
          <Sparkles size={18} aria-hidden="true" />
          <p>
            {filter === "complete"
              ? "尚未集齐完整系列——拆封卡包点亮每组词条，即可铸就曜金徽章！"
              : "该分类下暂无进行中的词条系列。"}
          </p>
        </div>
      ) : (
        <div className="hunter-license-story-grid">
          {visible.map(({ story, theme, state }) => {
            const pct = story.total > 0 ? Math.min(100, Math.round((story.owned / story.total) * 100)) : 0;
            const isLinked = linkedSeries === story.id;
            return (
              <details
                id={"series-" + story.id}
                className={[
                  "hunter-license-story-collection",
                  `is-${state}`,
                  `is-${theme.category}`,
                  isLinked ? "is-linked" : "",
                ]
                  .filter(Boolean)
                  .join(" ")}
                style={{
                  "--story-accent": theme.accent,
                  "--story-accent-2": theme.accent2,
                  "--story-pct": `${pct}%`,
                }}
                key={story.id}
              >
                <summary className="hunter-license-story-collection-head">
                  <div className="story-codex-head-main">
                    <span className="story-codex-emblem" aria-hidden="true">
                      <StoryIcon name={theme.icon} size={18} />
                      {state === "complete" && (
                        <i className="story-codex-complete-pip">
                          <Check size={9} strokeWidth={3.2} />
                        </i>
                      )}
                    </span>

                    <div className="hunter-license-story-title-block">
                      <div className="story-codex-kicker-row">
                        <span className={`story-codex-kind is-${theme.category}`}>
                          {theme.category === "canon" ? (<><i className="gi-sparkle" aria-hidden="true" />主线羁绊</>) : "岛屿奇闻"}
                        </span>
                        <span className="story-codex-badge-note">{theme.badge}</span>
                      </div>
                      <h4>{story.name}</h4>
                      <p>{story.description}</p>
                    </div>

                    <div className="story-codex-head-right">
                      <strong className="hunter-license-story-progress">
                        <span>
                          {story.owned} / {story.total}
                        </span>
                        <small className={`is-${state}`}>
                          {state === "complete" ? "已集齐" : state === "partial" ? "收集中" : "待发现"}
                        </small>
                      </strong>
                      <span className="story-codex-toggle" aria-hidden="true">
                        <ChevronDown size={14} />
                      </span>
                    </div>
                  </div>

                  <div className="story-codex-card-meter" aria-hidden="true">
                    <i />
                  </div>
                </summary>

                <ul className="hunter-license-story-members">
                  {Object.entries(story.members).map(([id, scene]) => {
                    const card = catalogById.get(id);
                    const found = ownedCardIds.has(id);
                    const variant = ownedVariantById.get(id) || "normal";
                    const tier = card ? getRarityTier(card) : null;
                    const canInspect = Boolean(found && card && onInspect);

                    return (
                      <li
                        className={`hunter-license-story-member ${found ? "is-owned" : "is-missing"}${canInspect ? " is-clickable" : ""}`}
                        key={id}
                      >
                        {found && card ? (
                          <div
                            className={`story-member-thumb ${tier ? tier.key : ""}${variant === "alt" ? " is-alt" : ""}`}
                          >
                            <img
                              src={thumbURL(card.id, variant)}
                              alt={card.name}
                              loading="lazy"
                              decoding="async"
                            />
                          </div>
                        ) : (
                          <div className="story-member-thumb is-locked" aria-hidden="true">
                            <Lock size={13} />
                          </div>
                        )}

                        <div className="hunter-license-story-member-copy">
                          <div className="story-member-title-row">
                            <span className="story-member-num">№ {card?.number ?? id}</span>
                            <strong>{found ? card?.name ?? id : "待收录"}</strong>
                            {found && card?.rank && card.rank !== "—" && (
                              <span className={`story-member-rank ${tier ? tier.key : ""}`}>
                                {card.rank}
                              </span>
                            )}
                            {found && variant === "alt" && (
                              <span className="story-member-alt">全幅</span>
                            )}
                            {found && (
                              <span className="story-member-check" aria-hidden="true">
                                <Check size={11} strokeWidth={3} />
                              </span>
                            )}
                          </div>

                          {found ? (
                            <small>{scene}</small>
                          ) : (
                            <small className="is-locked-hint">开出该卡牌后解锁专属纪事词条</small>
                          )}

                          {canInspect && (
                            <button
                              type="button"
                              className="story-member-inspect-btn"
                              onClick={() => {
                                playClick();
                                onInspect(card, variant);
                              }}
                            >
                              <span>鉴赏卡面</span>
                              <ChevronRight size={11} aria-hidden="true" />
                            </button>
                          )}
                        </div>
                      </li>
                    );
                  })}
                </ul>
              </details>
            );
          })}
        </div>
      )}
    </section>
  );
}

export default function PlayerLicense({
  user,
  cards,
  collection,
  storyProgress,
  ownedCardIds,
  onInspect = null,
}) {
  const collectible = cards.filter((card) => card.type !== "gm");
  const alt = new Set(
    collection
      .filter((entry) => entry.variant === "alt")
      .map(({ card }) => String(card.id)),
  );
  const normal = new Set(
    collection
      .filter((entry) => entry.variant === "normal")
      .map(({ card }) => String(card.id)),
  );
  const ownedVariantById = useMemo(() => {
    const map = new Map();
    for (const entry of collection) {
      const cid = String(entry.card.id);
      if (entry.variant === "alt" || !map.has(cid)) {
        map.set(cid, entry.variant);
      }
    }
    return map;
  }, [collection]);
  const copies = collection.reduce((sum, entry) => sum + entry.copies, 0);
  const spells = collectible.filter((card) => card.type === "spell");
  const slots = collectible.filter((card) => card.type === "slot");
  const milestones = [
    { earned: copies > 0, label: "初次拆封", detail: "在玛莎多拉买下第一包卡牌" },
    { earned: alt.size > 0, label: "异画收藏者", detail: "收藏第一张全幅异画" },
    { earned: ownedCardIds.size >= 50, label: "岛上常客", detail: "收集 50 种不同卡牌" },
    { earned: spells.length > 0 && spells.every((card) => ownedCardIds.has(card.id)), label: "咒语精通", detail: "集齐 40 种咒语卡" },
    { earned: slots.length > 0 && slots.every((card) => ownedCardIds.has(card.id)), label: "指定口袋完成", detail: "集齐指定口袋 000 至 099" },
    { earned: ownedCardIds.size === collectible.length, label: "贪婪之岛典藏家", detail: "集齐全部可抽取卡种" },
  ];
  const earnedMilestones = milestones.filter((achievement) => achievement.earned);
  const completedStoryCollections = storyProgress.filter(
    (story) => story.total > 0 && story.owned >= story.total,
  ).length;
  const number = String(user.id).replaceAll("-", "").slice(0, 12).toUpperCase().match(/.{1,4}/g)?.join("-") || "0000";
  return (
    <section className="inner-page license-page">
      <h1>猎人通行证</h1>
      <HunterLicense playerName={user.username || "见习收藏家"} playerNumber={"GI-" + number}
        rank={ownedCardIds.size === collectible.length ? "典藏家" : ownedCardIds.size >= 50 ? "资深收藏家" : "岛上探索者"}
        collection={{ current: ownedCardIds.size, total: collectible.length }}
        alt={{ current: alt.size, total: collectible.length }}
        achievements={earnedMilestones}
        badges={{
          current: earnedMilestones.length + completedStoryCollections,
          total: milestones.length + storyProgress.length,
        }}
        stats={{ cardsDrawn: copies, normalCards: { current: normal.size, total: collectible.length }, altCards: { current: alt.size, total: collectible.length } }}
        fileName={"greed-island-" + number + ".png"} />
      <StoryCollectionLedger
        storyCollections={storyProgress}
        ownedCardIds={ownedCardIds}
        ownedVariantById={ownedVariantById}
        cardCatalog={cards}
        completed={completedStoryCollections}
        onInspect={onInspect}
      />
    </section>
  );
}
