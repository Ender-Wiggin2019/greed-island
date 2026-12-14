import React, { useMemo, useState } from "react";
import { series, thumbURL } from "../game";
import { packArtId } from "../game-rules";
import { isRetiredPack } from "../pack-ladder";
import { getPackImageUrl } from "../utils/opening-assets";
import { getRarityTier } from "../utils/rarity";
import { normalizeStereoUnlocked } from "../utils/stereo-collection.js";
import { playAffixSelect, playClick } from "../utils/sound";
import { Coin } from "./Coin";
import { NewFindGlyph } from "./IslandGlyphs";
import "../styles/journal.css";
import StereoThumbnail from "./StereoThumbnail";
import "../styles/stereo-collection.css";

/* ============================================================================
 * 开包手札 — opening journal.
 *   header: 4 counters + 高光 shelf (best pulls: alt art, SS/S, first finds)
 *   list:   by day → back-to-back openings of the same pack fold into one
 *           ticket ("指定包 ×5"), every card a small plate (thumb + name).
 *   filter: 全部 / 只看高光 (alt art, rank A and up). 新 = first-ever find.
 * ========================================================================== */

const PAGE = 24; // openings per page
const pad = (n) => String(n).padStart(2, "0");
const dayKey = (d) => `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`;
const TOP_TIERS = new Set(["mythic", "cosmos", "gm"]);
const PACK_LABELS = Object.freeze({ stereo_art: "立体全幅包" });

function dayLabel(date, now) {
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const that = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  const diff = Math.round((today - that) / 86_400_000);
  if (diff === 0) return "今天";
  if (diff === 1) return "昨天";
  const md = `${date.getMonth() + 1}月${date.getDate()}日`;
  return date.getFullYear() === now.getFullYear() ? md : `${date.getFullYear()}年${md}`;
}

function toCard(byId, c) {
  return (
    byId.get(c.id) || { ...c, name: c.name || "未收录卡牌", number: c.number || c.id, rank: c.rank || "—", type: c.type || "item" }
  );
}

function CardPlate({ card, variant, stereo = false, isNew, onInspect, size = "sm" }) {
  const tier = getRarityTier(card);
  const isStereo = stereo || variant === "stereo";
  const displayVariant = isStereo ? "alt" : variant;
  const alt = displayVariant === "alt";
  const top = TOP_TIERS.has(tier.id);
  return (
    <button
      type="button"
      className={"jr-plate is-" + size + " " + tier.key + (alt ? " is-alt" : "") + (isStereo ? " is-stereo" : "") + (top ? " is-top" : "") + (isNew ? " is-new" : "")}
      onClick={() => {
        playClick();
        onInspect?.(card, isStereo ? "stereo" : displayVariant);
      }}
      aria-label={`${card.name}${isStereo ? " 立体全幅" : alt ? " 全幅异画" : ""}${isNew ? "，首次开出" : ""}`}
    >
      <span className="jr-plate-art">
        {isStereo
          ? <StereoThumbnail cardId={card.id} />
          : <img src={thumbURL(card.id, displayVariant)} alt="" loading="lazy" decoding="async" draggable="false" />}
        {card.rank && card.rank !== "—" && <i className="jr-plate-rank">{card.rank}</i>}
        {isNew && (
          <i className="jr-plate-new" aria-hidden="true">
            <NewFindGlyph size={size === "lg" ? 15 : 12} />
            新
          </i>
        )}
      </span>
      <span className="jr-plate-name">{card.name}</span>
      {isStereo ? <em className="jr-plate-stereo">立体</em> : alt && <em className="jr-plate-alt">异画</em>}
    </button>
  );
}

export default function OpeningLedger({ history, byId, onInspect, stereoUnlocked = null }) {
  const [shown, setShown] = useState(PAGE);
  const [filter, setFilter] = useState("all");
  const stereoIds = useMemo(
    () => (stereoUnlocked == null ? null : normalizeStereoUnlocked(stereoUnlocked)),
    [stereoUnlocked],
  );
  const isStereoEarned = (draw) => Boolean(draw?.stereo) && (stereoIds === null || stereoIds.has(String(draw.id)));

  /* First-ever finds: walk oldest → newest, the first time an id shows up. */
  const firstFinds = useMemo(() => {
    const seen = new Set();
    const keys = new Set();
    for (let i = history.length - 1; i >= 0; i -= 1) {
      const o = history[i];
      (o.cards || []).forEach((c, k) => {
        const id = String(c.id);
        if (!seen.has(id)) {
          seen.add(id);
          keys.add(`${o.openingId ?? i}:${k}`);
        }
      });
    }
    return keys;
  }, [history]);

  const stats = useMemo(() => {
    let alts = 0;
    let stereos = 0;
    const stereoKinds = new Set();
    let spent = 0;
    let cards = 0;
    for (const o of history) {
      spent += Number(o.cost) || 0;
      for (const c of o.cards || []) {
        cards += 1;
        if (c.variant === "alt") alts += 1;
        if (isStereoEarned(c)) {
          stereos += 1;
          stereoKinds.add(String(c.id));
        }
      }
    }
    return { alts, stereos, stereoKinds: stereoKinds.size, spent, cards };
  }, [history, stereoIds]);

  /* 高光 = full art, or rank A and up (holo / S / SS / GM). */
  const isHighlight = (card, variant, stereo = false) => stereo || variant === "alt" || getRarityTier(card).order >= 4;

  /* 高光 shelf: alt arts and S/SS first, then other first finds of rank A. */
  const shelf = useMemo(() => {
    const picks = [];
    history.forEach((o, i) => {
      (o.cards || []).forEach((c, k) => {
        const card = toCard(byId, c);
        const tier = getRarityTier(card);
        const stereo = isStereoEarned(c);
        const alt = c.variant === "alt";
        const score = (stereo ? 150 : alt ? 100 : 0) + tier.order * 10;
        if (stereo || alt || TOP_TIERS.has(tier.id)) picks.push({ card, variant: c.variant, stereo, score, key: `${o.openingId ?? i}:${k}`, at: i });
      });
    });
    picks.sort((a, b) => b.score - a.score || a.at - b.at);
    const seen = new Set();
    return picks.filter((p) => {
      const id = `${p.card.id}-${p.stereo ? "stereo" : p.variant}`;
      if (seen.has(id)) return false;
      seen.add(id);
      return true;
    }).slice(0, 8);
  }, [history, byId, stereoIds]);

  const days = useMemo(() => {
    const now = new Date();
    const groups = [];
    history.slice(0, shown).forEach((o, i) => {
      const date = new Date(o.createdAt);
      const valid = !Number.isNaN(date.getTime());
      const key = valid ? dayKey(date) : "unknown";
      let day = groups[groups.length - 1];
      if (!day || day.key !== key) {
        day = { key, label: valid ? dayLabel(date, now) : "更早", runs: [], count: 0 };
        groups.push(day);
      }
      day.count += 1;
      const packId = o.pack?.id || "relic";
      const time = valid ? `${pad(date.getHours())}:${pad(date.getMinutes())}` : "";
      const okey = o.openingId ?? i;
      const cards = (o.cards || []).map((c, k) => {
        const card = toCard(byId, c);
        const isNew = firstFinds.has(`${okey}:${k}`);
        const stereo = isStereoEarned(c);
        return { card, variant: c.variant, stereo, isNew, key: `${okey}:${k}`, hi: isHighlight(card, c.variant, stereo) };
      });
      let run = day.runs[day.runs.length - 1];
      if (!run || run.packId !== packId || packId === "starter") {
        const packName = PACK_LABELS[packId] || series[packId]?.title || (isRetiredPack(packId) ? "旧版卡包" : o.pack?.name) || "卡包";
        run = { packId, packName, key: `${key}-${okey}`, n: 0, cost: 0, from: time, to: time, cards: [], welcome: 0 };
        day.runs.push(run);
      }
      run.n += 1;
      run.cost += Number(o.cost) || 0;
      run.from = time; // list is newest first: the last one folded in is the earliest
      run.cards.push(...cards);
      if (packId === "starter" && o.welcomeReward > 0) run.welcome += o.welcomeReward;
    });
    return groups;
  }, [history, shown, byId, firstFinds, stereoIds]);

  const onlyHi = filter === "hi";

  return (
    <section className="inner-page jr-page">
      <header className="jr-hero">
        <div className="jr-hero-title">
          <span className="gi-eyebrow">OPENING JOURNAL</span>
          <h1 className="gi-title">开包手札</h1>
        </div>
        {history.length > 0 && (
          <dl className="jr-stats" aria-label="开包统计">
            <div className="jr-stat">
              <dt>拆包</dt>
              <dd>{history.length}</dd>
            </div>
            <div className="jr-stat">
              <dt>开出</dt>
              <dd>{stats.cards}</dd>
            </div>
            <div className="jr-stat is-pink">
              <dt>全幅异画</dt>
              <dd>{stats.alts}</dd>
            </div>
            <div className="jr-stat is-stereo">
              <dt>立体全幅</dt>
              <dd>{stats.stereoKinds}</dd>
            </div>
            <div className="jr-stat is-sun">
              <dt>花费</dt>
              <dd className="gi-coins">
                <Coin size="xs" />
                {stats.spent.toLocaleString("zh-CN")}
              </dd>
            </div>
          </dl>
        )}
      </header>

      {history.length === 0 ? (
        <div className="jr-empty gi-paper">
          <span className="jr-empty-pack" aria-hidden="true">?</span>
          <h3>手札还是空白的</h3>
          <p>在魔法商店撕开第一包卡牌，每一次收获都会记在这里。</p>
          <a className="gi-btn" href="#shop" onClick={() => playClick()}>
            前往魔法商店
          </a>
        </div>
      ) : (
        <>
          {shelf.length > 0 && (
            <section className="jr-shelf" aria-labelledby="jr-shelf-title">
              <h2 id="jr-shelf-title" className="jr-shelf-title">高光时刻</h2>
              <div className="jr-shelf-row">
                {shelf.map((p) => (
                  <CardPlate key={p.key} card={p.card} variant={p.variant} stereo={p.stereo} isNew={false} onInspect={onInspect} size="lg" />
                ))}
              </div>
            </section>
          )}

          <div className="jr-filter" role="group" aria-label="筛选">
            <button
              type="button"
              className="gi-chip"
              aria-pressed={!onlyHi}
              onClick={() => {
                if (!onlyHi) return;
                playAffixSelect(false);
                setFilter("all");
              }}
            >
              全部记录
            </button>
            <button
              type="button"
              className="gi-chip"
              aria-pressed={onlyHi}
              onClick={() => {
                if (onlyHi) return;
                playAffixSelect(true);
                setFilter("hi");
              }}
            >
              只看高光
            </button>
            <span className="jr-legend" aria-hidden="true">
              <i className="jr-legend-new">
                <NewFindGlyph size={11} />新
              </i>
              首次开出
            </span>
          </div>

          {(() => {
            const visibleDays = days
              .map((day) => {
                const runs = onlyHi
                  ? day.runs.map((r) => ({ ...r, cards: r.cards.filter((c) => c.hi) })).filter((r) => r.cards.length > 0)
                  : day.runs;
                const hiCards = runs.reduce((sum, r) => sum + r.cards.length, 0);
                return { ...day, runs, hiCards };
              })
              .filter((day) => day.runs.length > 0);
            if (visibleDays.length === 0) {
              return (
                <div className="jr-empty">
                  <BookOpen size={30} strokeWidth={2} aria-hidden="true" />
                  <strong>已翻开的记录里还没有高光卡</strong>
                  <p>
                    {history.length > shown
                      ? "可以点击下方继续翻看更早的开包记录，或切换回全部记录。"
                      : "再撕几包卡，S/SS 稀有卡与全幅异画会自动收录在这里。"}
                  </p>
                  <button
                    type="button"
                    className="gi-btn gi-btn--sm gi-btn--paper"
                    onClick={() => {
                      playAffixSelect(false);
                      setFilter("all");
                    }}
                  >
                    查看全部记录
                  </button>
                </div>
              );
            }
            return visibleDays.map((day) => (
              <section key={day.key} className="jr-day" aria-label={day.label}>
                <h2 className="jr-day-head">
                  {day.label}
                  <small>{onlyHi ? `${day.hiCards} 张高光` : `${day.count} 包`}</small>
                </h2>
                <div className="jr-list">
                  {day.runs.map((run) => (
                    <article key={run.key} className={"jr-run pk-" + run.packId}>
                      <span className="jr-run-pack" aria-hidden="true">
                        <img src={getPackImageUrl(packArtId(run.packId), 128)} alt="" width="34" height="48" loading="lazy" decoding="async" />
                        {run.n > 1 && <b className="jr-run-n">×{run.n}</b>}
                      </span>
                      <div className="jr-run-body">
                        <div className="jr-run-head">
                          <b>{run.packName}</b>
                          <span className="jr-run-meta">
                            {run.cost > 0 ? (
                              <span className="jr-run-cost">
                                <Coin size="xs" />
                                {run.cost.toLocaleString("zh-CN")}
                              </span>
                            ) : (
                              <span className="jr-run-free">免费</span>
                            )}
                            <time>{run.from === run.to ? run.to : `${run.from}–${run.to}`}</time>
                          </span>
                        </div>
                        {run.welcome > 0 && (
                          <p className="jr-run-note">
                            脱拉A梦送上见面礼 <Coin size="xs" /> {run.welcome}
                          </p>
                        )}
                        <div className="jr-run-cards">
                          {run.cards.map((c) => (
                            <CardPlate key={c.key} card={c.card} variant={c.variant} stereo={c.stereo} isNew={c.isNew} onInspect={onInspect} />
                          ))}
                        </div>
                      </div>
                    </article>
                  ))}
                </div>
              </section>
            ));
          })()}

          {history.length > shown && (
            <div className="jr-more">
              <button
                type="button"
                className="gi-btn gi-btn--paper"
                onClick={() => {
                  playClick();
                  setShown((n) => n + PAGE);
                }}
              >
                再翻 {Math.min(PAGE, history.length - shown)} 包
              </button>
            </div>
          )}
        </>
      )}
    </section>
  );
}
