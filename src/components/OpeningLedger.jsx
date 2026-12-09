import React, { useMemo, useState } from "react";
import { ChevronRight, Crown } from "lucide-react";
import { series } from "../game";
import { packArtId } from "../game-rules";
import { getPackImageUrl } from "../utils/opening-assets";
import { getRarityTier } from "../utils/rarity";
import { playClick } from "../utils/sound";
import { Coin } from "./Coin";
import "../styles/shop.css";

/* 开包手札 — every opening as a pack-coloured ticket, grouped by day. */

const PAGE = 30;
const pad = (n) => String(n).padStart(2, "0");
const dayKey = (d) => `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`;

function dayLabel(date, now) {
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const that = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  const diff = Math.round((today - that) / 86_400_000);
  if (diff === 0) return "今天";
  if (diff === 1) return "昨天";
  const md = `${date.getMonth() + 1}月${date.getDate()}日`;
  return date.getFullYear() === now.getFullYear() ? md : `${date.getFullYear()}年${md}`;
}

export default function OpeningLedger({ history, byId, onInspect }) {
  const [shown, setShown] = useState(PAGE);

  const stats = useMemo(() => {
    let alts = 0;
    let spent = 0;
    for (const o of history) {
      spent += Number(o.cost) || 0;
      for (const c of o.cards || []) if (c.variant === "alt") alts += 1;
    }
    return { alts, spent };
  }, [history]);

  const days = useMemo(() => {
    const now = new Date();
    const groups = [];
    for (const o of history.slice(0, shown)) {
      const date = new Date(o.createdAt);
      const valid = !Number.isNaN(date.getTime());
      const key = valid ? dayKey(date) : "unknown";
      let group = groups[groups.length - 1];
      if (!group || group.key !== key) {
        group = { key, label: valid ? dayLabel(date, now) : "更早", items: [] };
        groups.push(group);
      }
      group.items.push({ o, time: valid ? `${pad(date.getHours())}:${pad(date.getMinutes())}` : "" });
    }
    return groups;
  }, [history, shown]);

  return (
    <section className="inner-page ledger-page">
      <div className="ledger-hero">
        <div>
          <span className="gi-eyebrow">OPENING LEDGER</span>
          <h1 className="gi-title">开包手札</h1>
        </div>
        <div className="ledger-stats" aria-label="开包统计">
          <div className="ledger-stat">
            <span>拆封次数</span>
            <b>{history.length}</b>
          </div>
          <div className="ledger-stat">
            <span>全幅异画</span>
            <b>{stats.alts}</b>
          </div>
          <div className="ledger-stat">
            <span>累计花费</span>
            <b className="gi-coins">
              <Coin size="sm" />
              {stats.spent.toLocaleString("zh-CN")}
            </b>
          </div>
        </div>
      </div>

      {history.length === 0 ? (
        <div className="ledger-empty">
          <span className="ledger-empty-pack" aria-hidden="true">?</span>
          <h3>手札还是空白的</h3>
          <p>在魔法商店撕开第一包卡牌后，每一次收获都会记在这里。</p>
          <a className="gi-btn" href="#shop" onClick={() => playClick()}>
            前往魔法商店
          </a>
        </div>
      ) : (
        <>
          {days.map((day) => (
            <div key={day.key} className="ledger-day">
              <h2 className="ledger-day-head">
                {day.label} <small>{day.items.length} 包</small>
              </h2>
              <div className="history-list">
                {day.items.map(({ o, time }, i) => {
                  const packId = o.pack?.id || "relic";
                  return (
                    <article key={o.openingId ?? `${day.key}-${i}`} className={`ledger-row pk-${packId}`}>
                      <div className="ledger-spine" aria-hidden="true">
                        <img
                          src={getPackImageUrl(packArtId(packId), 128)}
                          alt=""
                          width="40"
                          height="56"
                          loading="lazy"
                          decoding="async"
                        />
                      </div>
                      <div className="ledger-body">
                        <div className="history-head">
                          <b>{series[packId]?.title || o.pack?.name || "卡包"}</b>
                          <small>
                            {Number(o.cost) > 0 && (
                              <span className="ledger-paid">
                                <Coin size="xs" />
                                {o.cost}
                              </span>
                            )}
                            {time}
                          </small>
                        </div>
                        {packId === "starter" && o.welcomeReward > 0 && (
                          <p className="ledger-welcome">A-22 初遇 · 脱拉A梦赠送 {o.welcomeReward} 金币</p>
                        )}
                        <div className="history-cards">
                          {(o.cards || []).map((c, k) => {
                            const cardObj = byId.get(c.id) || {
                              ...c,
                              name: "未收录卡牌",
                              number: c.id,
                              rank: "—",
                              type: "item",
                            };
                            const tier = getRarityTier(cardObj);
                            const alt = c.variant === "alt";
                            return (
                              <button
                                key={k}
                                type="button"
                                className={"ledger-chip " + tier.key + (alt ? " is-alt" : "")}
                                onClick={() => {
                                  playClick();
                                  onInspect(cardObj, c.variant);
                                }}
                              >
                                <span className="lc-rank">{cardObj.rank}</span>
                                {alt ? (
                                  <img className="island-ui-icon" src="/art/icons/gem.webp" alt="" width="18" height="18" />
                                ) : tier.id === "mythic" ? (
                                  <Crown className="lc-crown" size={13} strokeWidth={2.4} />
                                ) : null}
                                <span>{cardObj.name}</span>
                                {alt && <em>异画</em>}
                                <ChevronRight size={13} strokeWidth={2.4} />
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    </article>
                  );
                })}
              </div>
            </div>
          ))}
          {history.length > shown && (
            <div className="ledger-more">
              <button
                type="button"
                className="gi-btn gi-btn--paper"
                onClick={() => {
                  playClick();
                  setShown((n) => n + PAGE);
                }}
              >
                再翻 {Math.min(PAGE, history.length - shown)} 条
              </button>
            </div>
          )}
        </>
      )}
    </section>
  );
}
