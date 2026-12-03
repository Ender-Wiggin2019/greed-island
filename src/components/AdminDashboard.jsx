import React, { useCallback, useEffect, useState } from "react";
import {
  BarChart3,
  Coins,
  Crown,
  Database,
  Layers3,
  PackageOpen,
  RefreshCw,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
  Users,
} from "lucide-react";
import { api, getGameMode, series } from "../game";
import { playClick } from "../utils/sound";

const fmt = (n) => Number(n || 0).toLocaleString("zh-CN");

export default function AdminDashboard({ session, onOpenAuth }) {
  const [stats, setStats] = useState(null);
  const [loading, setLoading] = useState(false);
  const [err, setErr] = useState("");

  const isAdmin = Boolean(session?.user?.isAdmin);
  const mode = getGameMode();

  const load = useCallback(async () => {
    if (!isAdmin) return;
    setLoading(true);
    setErr("");
    try {
      const data = await api("admin/stats");
      setStats(data);
    } catch (e) {
      setErr(e.message || "无法加载统计看板数据");
    } finally {
      setLoading(false);
    }
  }, [isAdmin]);

  useEffect(() => {
    if (isAdmin) load();
    else setStats(null);
  }, [isAdmin, load]);

  if (!isAdmin) {
    return (
      <section className="inner-page admin-page">
        <div className="eyebrow">
          <i /> GREED ISLAND · RULER CONSOLE
        </div>
        <div className="section-header">
          <h1>管理看板</h1>
        </div>

        <div className="admin-gate">
          <div className="admin-gate-icon">
            <ShieldCheck size={34} />
          </div>
          <h2>需要游戏管理员（RULER）权限</h2>
          <p>
            本看板用于统计抽卡次数、卡包热度、稀有度与异画出率、玩家进度及拆包流水。
            <br />
            默认管理员账号为 <b>Ender</b>；当前身份：
            <strong>
              {session?.user?.kind === "account"
                ? session.user.username
                : "游客"}
            </strong>
          </p>
          <div className="admin-gate-actions">
            <button
              type="button"
              className="gold-btn"
              onClick={() => {
                playClick();
                onOpenAuth?.();
              }}
            >
              <Crown size={16} />
              <span>使用 Ender 通行证登录 / 注册</span>
            </button>
            <a className="secondary" href="#shop" onClick={() => playClick()}>
              返回魔法商店
            </a>
          </div>
        </div>
      </section>
    );
  }

  const ov = stats?.overview;
  const maxRankCount = Math.max(
    1,
    ...(stats?.rarityDistribution?.map((r) => r.count) || [1]),
  );
  const maxDaily = Math.max(
    1,
    ...(stats?.dailyActivity?.map((d) => d.openings) || [1]),
  );

  return (
    <section className="inner-page admin-page">
      <div className="admin-header">
        <div>
          <div className="eyebrow">
            <i /> GREED ISLAND · RULER ANALYTICS
          </div>
          <h1>管理看板</h1>
        </div>

        <div className="admin-header-actions">
          <span className="admin-mode-pill">
            <Database size={13} />
            {mode === "local" ? "静态本地存储 · IndexedDB" : "服务端存储 · SQLite / D1"}
          </span>
          <a
            className="secondary admin-sm-btn"
            href="#admin/debug"
            onClick={() => playClick()}
          >
            <SlidersHorizontal size={14} />
            <span>卡框样式</span>
          </a>
          <button
            type="button"
            className="gold-btn admin-sm-btn"
            disabled={loading}
            onClick={() => {
              playClick();
              load();
            }}
          >
            <RefreshCw size={14} className={loading ? "spin" : ""} />
            <span>{loading ? "刷新中…" : "刷新统计"}</span>
          </button>
        </div>
      </div>

      {err && (
        <div className="error-strip" role="alert">
          <span>{err}</span>
          <button type="button" onClick={load}>
            重试
          </button>
        </div>
      )}

      {!stats && loading && (
        <div className="loading" role="status">
          正在汇总贪婪之岛账本统计…
        </div>
      )}

      {ov && (
        <>
          {/* 6 KPI Summary Cards */}
          <div className="admin-kpi-grid">
            <article className="kpi-card">
              <div className="kpi-head">
                <span>玩家总数</span>
                <Users size={16} />
              </div>
              <strong>{fmt(ov.totalUsers)}</strong>
              <small>
                注册 {fmt(ov.registeredUsers)} · 游客 {fmt(ov.guestUsers)}
              </small>
            </article>

            <article className="kpi-card">
              <div className="kpi-head">
                <span>累计拆包</span>
                <PackageOpen size={16} />
              </div>
              <strong>{fmt(ov.totalOpenings)}</strong>
              <small>累计产出 {fmt(ov.totalCardsDrawn)} 张卡牌</small>
            </article>

            <article className="kpi-card kpi-alt">
              <div className="kpi-head">
                <span>全幅异画产出</span>
                <Sparkles size={16} />
              </div>
              <strong>{fmt(ov.totalAltPulls)}</strong>
              <small>
                实测出率 {ov.altRatePct}%（理论 {ov.expectedAltRatePct}%）
              </small>
            </article>

            <article className="kpi-card">
              <div className="kpi-head">
                <span>金币总消耗</span>
                <Coins size={16} />
              </div>
              <strong>{fmt(ov.totalCoinsSpent)}</strong>
              <small>当前流通余额 {fmt(ov.totalCoinsInCirculation)}</small>
            </article>

            <article className="kpi-card">
              <div className="kpi-head">
                <span>全局图鉴发掘</span>
                <BarChart3 size={16} />
              </div>
              <strong>
                {ov.uniqueCardsDiscovered} / {ov.collectibleCount}
              </strong>
              <small>
                覆盖率{" "}
                {ov.collectibleCount > 0
                  ? Math.round((ov.uniqueCardsDiscovered / ov.collectibleCount) * 100)
                  : 0}
                %
              </small>
            </article>

            <article className="kpi-card">
              <div className="kpi-head">
                <span>当前管理员</span>
                <Crown size={16} />
              </div>
              <strong className="kpi-admin-name">{session.user.username}</strong>
              <small>
                更新于 {new Date(stats.generatedAt).toLocaleTimeString("zh-CN")}
              </small>
            </article>
          </div>

          {/* Analytics Visual Row */}
          <div className="admin-charts-row">
            {/* Pack Popularity Breakdown */}
            <section className="admin-panel">
              <div className="panel-head">
                <h3>
                  <Layers3 size={16} /> 卡包热度与营收占比
                </h3>
              </div>
              <div className="pack-bars">
                {stats.packBreakdown.map((p) => (
                  <div key={p.packId} className={"pack-bar-row theme-" + p.packId}>
                    <div className="pbr-top">
                      <b>{series[p.packId]?.title || p.name}</b>
                      <span>
                        {fmt(p.openings)} 包 ({p.sharePct}%) · 消费 {fmt(p.coinsSpent)} 金币 · 异画 {p.altPulls}
                      </span>
                    </div>
                    <div className="pbr-track">
                      <i style={{ width: `${Math.max(2, p.sharePct)}%` }} />
                    </div>
                  </div>
                ))}
              </div>
            </section>

            {/* 14-Day Daily Activity Chart */}
            <section className="admin-panel">
              <div className="panel-head">
                <h3>
                  <BarChart3 size={16} /> 近 14 日拆包趋势
                </h3>
              </div>
              <div className="daily-bars">
                {stats.dailyActivity.map((d) => {
                  const pct = Math.round((d.openings / maxDaily) * 100);
                  return (
                    <div
                      key={d.date}
                      className="daily-col"
                      title={`${d.date}：${d.openings} 包，异画 ${d.altPulls} 张`}
                    >
                      <span className="daily-val">
                        {d.openings > 0 ? d.openings : ""}
                      </span>
                      <div className="daily-track">
                        <i
                          style={{ height: `${Math.max(d.openings > 0 ? 12 : 4, pct)}%` }}
                          className={d.openings > 0 ? "has-val" : ""}
                        />
                      </div>
                      <time>{d.date.slice(5)}</time>
                    </div>
                  );
                })}
              </div>
            </section>
          </div>

          {/* Rarity Distribution Chart */}
          <section className="admin-panel">
            <div className="panel-head">
              <h3>
                <Crown size={16} /> 稀有度产出分布（按原作等级）
              </h3>
            </div>
            <div className="rarity-bars">
              {stats.rarityDistribution.map((r) => {
                const hPct = Math.round((r.count / maxRankCount) * 100);
                return (
                  <div key={r.rank} className={"rarity-col rank-" + r.rank.toLowerCase()}>
                    <span className="rc-num">{r.count}</span>
                    <div className="rc-track">
                      <i style={{ height: `${Math.max(r.count > 0 ? 10 : 3, hPct)}%` }} />
                    </div>
                    <b>{r.rank}</b>
                    <small>{r.altCount > 0 ? `异画 ${r.altCount}` : `${r.sharePct}%`}</small>
                  </div>
                );
              })}
            </div>
          </section>

          {/* Players & Recent Openings Tables */}
          <div className="admin-tables-row">
            <section className="admin-panel">
              <div className="panel-head">
                <h3>
                  <Users size={16} /> 猎人排行榜（前 30）
                </h3>
              </div>
              <div className="admin-table-wrap">
                <table className="admin-table">
                  <thead>
                    <tr>
                      <th>猎人</th>
                      <th>身份</th>
                      <th>开包</th>
                      <th>已发掘</th>
                      <th>异画</th>
                      <th>余额</th>
                    </tr>
                  </thead>
                  <tbody>
                    {stats.players.map((p) => (
                      <tr key={p.id}>
                        <td className="td-name">
                          {p.isAdmin && <Crown size={12} className="td-crown" />}
                          {p.username}
                        </td>
                        <td>
                          <span className={"role-tag " + (p.isAdmin ? "admin" : p.kind)}>
                            {p.isAdmin ? "RULER" : p.kind === "account" ? "注册" : "游客"}
                          </span>
                        </td>
                        <td>{fmt(p.openings)}</td>
                        <td>{fmt(p.uniqueCards)}</td>
                        <td className="td-alt">{fmt(p.altCards)}</td>
                        <td>{fmt(p.coins)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>

            <section className="admin-panel">
              <div className="panel-head">
                <h3>
                  <PackageOpen size={16} /> 最近拆封流水
                </h3>
              </div>
              {stats.recentOpenings.length === 0 ? (
                <p className="muted">尚无拆封记录，前往商店开启卡包即可实时统计。</p>
              ) : (
                <div className="admin-feed">
                  {stats.recentOpenings.map((rec) => (
                    <div key={rec.openingId} className="feed-item">
                      <div className="feed-top">
                        <b>{rec.player}</b>
                        <span>{series[rec.packId]?.title || rec.packName}</span>
                        <time>{new Date(rec.createdAt).toLocaleString("zh-CN")}</time>
                      </div>
                      <div className="feed-cards">
                        {rec.cards.map((c, idx) => (
                          <span
                            key={idx}
                            className={
                              "feed-chip" +
                              (c.variant === "alt" ? " is-alt" : "") +
                              (c.rank === "SS" ? " is-ss" : "")
                            }
                          >
                            {c.rank} · {c.name}
                            {c.variant === "alt" ? " ✦异画" : ""}
                          </span>
                        ))}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </section>
          </div>
        </>
      )}
    </section>
  );
}
