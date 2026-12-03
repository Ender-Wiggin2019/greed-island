import React from "react";
import HunterLicense from "./HunterLicense";

export default function PlayerLicense({ user, cards, collection }) {
  const collectible = cards.filter((card) => card.type !== "gm");
  const owned = new Set(collection.map(({ card }) => card.id));
  const alt = new Set(collection.filter((entry) => entry.variant === "alt").map(({ card }) => card.id));
  const normal = new Set(collection.filter((entry) => entry.variant === "normal").map(({ card }) => card.id));
  const copies = collection.reduce((sum, entry) => sum + entry.copies, 0);
  const spells = collectible.filter((card) => card.type === "spell");
  const slots = collectible.filter((card) => card.type === "slot");
  const milestones = [
    { earned: copies > 0, label: "初次拆封", detail: "在玛莎多拉买下第一包卡牌" },
    { earned: alt.size > 0, label: "异画收藏者", detail: "收藏第一张全幅异画" },
    { earned: owned.size >= 50, label: "岛上常客", detail: "收集 50 种不同卡牌" },
    { earned: spells.length > 0 && spells.every((card) => owned.has(card.id)), label: "咒语精通", detail: "集齐 40 种咒语卡" },
    { earned: slots.length > 0 && slots.every((card) => owned.has(card.id)), label: "指定口袋完成", detail: "集齐指定口袋 000 至 099" },
    { earned: owned.size === collectible.length, label: "贪婪之岛典藏家", detail: "集齐全部可抽取卡种" },
  ];
  const number = String(user.id).replaceAll("-", "").slice(0, 12).toUpperCase().match(/.{1,4}/g)?.join("-") || "0000";
  return (
    <section className="inner-page license-page">
      <h1>猎人通行证</h1>
      <HunterLicense playerName={user.username || "见习收藏家"} playerNumber={"GI-" + number}
        rank={owned.size === collectible.length ? "典藏家" : owned.size >= 50 ? "资深收藏家" : "岛上探索者"}
        collection={{ current: owned.size, total: collectible.length }}
        alt={{ current: alt.size, total: collectible.length }}
        achievements={milestones.filter((achievement) => achievement.earned)}
        stats={{ cardsDrawn: copies, normalCards: { current: normal.size, total: collectible.length }, altCards: { current: alt.size, total: collectible.length } }}
        fileName={"greed-island-" + number + ".png"} />
    </section>
  );
}
