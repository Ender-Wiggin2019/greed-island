import React, { useState } from "react";
import { BookOpen, Search, Sparkles } from "lucide-react";
import CardFace from "./CardFace";
import { typeName } from "../game";
import CardImage from "./CardImage";

export function CardDetail({ card, initialVariant = "normal", owned }) {
  const [variant, setVariant] = useState(initialVariant);
  return (
    <div className="card-detail">
      <div className="large-card">
        <CardFace card={card} variant={variant} tilt />
      </div>
      <div className="card-notes">
        <div className="series-label">GREED ISLAND · {card.number}</div>
        <h3>{card.name}</h3>
        <p className="foreign-name">{card.en}</p>
        <div className="pills">
          <span>{typeName[card.type]}</span>
          <span>难度 {card.rank}</span>
          {(card.limit != null || card.limitText === "∞") && (
            <span>限额 {card.limit ?? card.limitText}</span>
          )}
        </div>
        <p>{card.description}</p>
        {card.referenceImage === null && <p className="archive-note">尚无可核对的原卡画面，本图依据已知名称与设定绘制。</p>}
        <div className="switcher" aria-label="卡图版本">
          {[
            ["normal", "通常版"],
            ["alt", "全幅异画"],
          ].map(([id, label]) => (
            <button
              key={id}
              aria-pressed={id === variant}
              onClick={() => setVariant(id)}
            >
              {id === "alt" && <Sparkles size={14} />} {label}
            </button>
          ))}
        </div>
        <p className="muted">
          {card.type === "gm"
            ? "GM 专用 · 玩家卡包仅收录其他三类卡牌"
            : "已收藏 " + (owned.get(card.id + "-" + variant) || 0) + " 张"}
        </p>
        {card.source && (
          <a
            rel="noreferrer"
            target="_blank"
            className="source-link"
            href={card.source}
          >
            查看卡牌资料 ↗
          </a>
        )}
      </div>
    </div>
  );
}
export function Catalog({
  cards,
  owned,
  initialType = "all",
  pool = false,
  onDetail,
}) {
  const [type, setType] = useState(initialType),
    [q, setQ] = useState(""),
    [scope, setScope] = useState("all"),
    [limit, setLimit] = useState(36);
  const normalize = (x) => String(x ?? "").toLowerCase();
  const found = cards.filter(
    (c) =>
      (type === "all" || c.type === type) &&
      [c.name, c.en, c.number].some((v) =>
        normalize(v).includes(q.toLowerCase().trim()),
      ) &&
      (scope === "all" ||
        (scope === "owned"
          ? owned.has(c.id + "-normal") || owned.has(c.id + "-alt")
          : owned.has(c.id + "-alt"))),
  );
  return (
    <>
      <div className="catalog-filters">
        <label className="search">
          <Search size={16} />
          <input
            value={q}
            type="search"
            placeholder="搜索卡名或编号"
            onChange={(e) => {
              setQ(e.target.value);
              setLimit(36);
            }}
          />
        </label>
        {initialType === "all" && (
          <select
            aria-label="卡牌类型"
            value={type}
            onChange={(e) => {
              setType(e.target.value);
              setLimit(36);
            }}
          >
            <option value="all">全部类型</option>
            {Object.entries(typeName)
              .filter(([k]) => cards.some((c) => c.type === k))
              .map(([k, v]) => (
                <option value={k} key={k}>
                  {v}
                </option>
              ))}
          </select>
        )}
        {!pool && (
          <select
            aria-label="收藏状态"
            value={scope}
            onChange={(e) => {
              setScope(e.target.value);
              setLimit(36);
            }}
          >
            <option value="all">全部图鉴</option>
            <option value="owned">已收藏</option>
            <option value="alt">已藏异画</option>
          </select>
        )}
      </div>
      <p className="result-count">{found.length} 种卡牌</p>
      <div className="catalog-grid">
        {found.slice(0, limit).map((card) => {
          const alt =
              scope === "alt" ||
              (!owned.has(card.id + "-normal") && owned.has(card.id + "-alt")),
            n =
              (owned.get(card.id + "-normal") || 0) +
              (owned.get(card.id + "-alt") || 0);
          return (
            <button
              key={card.id}
              className="catalog-item"
              onClick={() => onDetail(card, alt ? "alt" : "normal")}
            >
              <div className="catalog-image">
                <CardImage
                  card={card}
                  variant={alt ? "alt" : "normal"}
                  thumbnail
                />
                <span>№ {card.number}</span>
              </div>
              <div className="catalog-caption">
                <strong>{card.name}</strong>
                <small>
                  {typeName[card.type]} ·{" "}
                  {card.type === "gm" ? "仅供查阅" : card.rank}
                  {!pool && n > 0 ? " · ×" + n : ""}
                </small>
              </div>
            </button>
          );
        })}
      </div>
      {found.length === 0 && (
        <div className="empty">
          <BookOpen />
          <h3>
            {q || type !== initialType
              ? "没有匹配的卡牌"
              : scope === "alt"
                ? "尚未收藏全幅异画"
                : "这里还没有卡牌"}
          </h3>
          {q || type !== initialType || scope !== "all" ? (
            <button
              className="secondary"
              onClick={() => {
                setQ("");
                setScope("all");
                setType(initialType);
                setLimit(36);
              }}
            >
              清除筛选
            </button>
          ) : (
            <p>去商店开启一包，开始收藏。</p>
          )}
        </div>
      )}
      {found.length > limit && (
        <button
          className="secondary load-more"
          onClick={() => setLimit((n) => n + 36)}
        >
          显示更多卡牌
        </button>
      )}
    </>
  );
}
