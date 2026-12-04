import React, { useEffect } from "react";
import HunterLicense from "./HunterLicense";

function StoryCollectionLedger({ storyCollections, ownedCardIds, cardCatalog, completed }) {
  const stories = [...storyCollections].sort((a, b) => b.owned / b.total - a.owned / a.total);
  const catalogById = new Map(cardCatalog.map((card) => [card.id, card]));
  const linkedSeries = location.hash.split("/series/")[1];
  useEffect(() => {
    if (!linkedSeries) return;
    const group = document.getElementById("series-" + linkedSeries);
    if (group) {
      group.open = true;
      group.scrollIntoView({ block: "start" });
      group.querySelector("summary")?.focus({ preventScroll: true });
    }
  }, [linkedSeries]);

  return (
    <section className="hunter-license-ledger-section hunter-license-story-section">
      <div className="hunter-license-story-heading">
        <h3>系列收藏成就</h3>
        <p className="hunter-license-story-summary">已集齐 {completed} / {stories.length} 组</p>
      </div>
      <div className="hunter-license-story-grid">
        {stories.map((story) => {
          const state = story.owned === story.total ? "complete" : story.owned ? "partial" : "empty";
          return (
            <details id={"series-" + story.id} className={`hunter-license-story-collection is-${state}`} key={story.id}>
              <summary className="hunter-license-story-collection-head">
                <div className="hunter-license-story-title-block">
                  <h4>{story.name}</h4>
                  <p>{story.description}</p>
                </div>
                <strong className="hunter-license-story-progress">
                  <span>{story.owned} / {story.total}</span>
                  <small>{state === "complete" ? "已集齐" : state === "partial" ? "收集中" : "待发现"}</small>
                </strong>
              </summary>
              <ul className="hunter-license-story-members">
                {Object.entries(story.members).map(([id, scene]) => {
                  const card = catalogById.get(id);
                  const found = ownedCardIds.has(id);
                  return (
                    <li className={`hunter-license-story-member ${found ? "is-owned" : "is-missing"}`} key={id}>
                      <span className="hunter-license-story-member-state" aria-hidden="true">{found ? "✓" : "○"}</span>
                      <div className="hunter-license-story-member-copy">
                        <strong>№ {card?.number ?? id} · {found ? card?.name ?? id : "待收录"}</strong>
                        {found && <small>{scene}</small>}
                      </div>
                    </li>
                  );
                })}
              </ul>
            </details>
          );
        })}
      </div>
    </section>
  );
}

export default function PlayerLicense({
  user,
  cards,
  collection,
  storyProgress,
  ownedCardIds,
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
        cardCatalog={cards}
        completed={completedStoryCollections}
      />
    </section>
  );
}
