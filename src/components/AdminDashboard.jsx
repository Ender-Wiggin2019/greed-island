import React, { useCallback, useEffect, useState } from "react";
import {
  BarChart3,
  Check,
  Coins,
  Copy,
  Crown,
  Database,
  KeyRound,
  Layers3,
  PackageOpen,
  Plus,
  RefreshCw,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
  Trash2,
  Users,
} from "lucide-react";
import bundledCards from "../../data/cards.json" with { type: "json" };
import { api, getGameMode, series } from "../game";
import { copyTextToClipboard } from "../utils/share-export";
import { playClick } from "../utils/sound";
import { Coin } from "./Coin";

const fmt = (n) => Number(n || 0).toLocaleString("zh-CN");
const PRESET_RECOVERY_TIERS = [150, 200, 300, 500, 1000];

export default function AdminDashboard({ session, onOpenAuth }) {
  const [stats, setStats] = useState(null);
  const [loading, setLoading] = useState(false);
  const [err, setErr] = useState("");
  const [recoveryData, setRecoveryData] = useState(null);
  const [issueCoins, setIssueCoins] = useState(300);
  const [issueCount, setIssueCount] = useState(1);
  const [issueNote, setIssueNote] = useState("");
  const [issuing, setIssuing] = useState(false);
  const [issuedBatch, setIssuedBatch] = useState([]);
  const [copiedKey, setCopiedKey] = useState("");
  const [recoveryErr, setRecoveryErr] = useState("");
  const [provenanceFilter, setProvenanceFilter] = useState("supplemented");

  const isAdmin = Boolean(session?.user?.isAdmin);
  const mode = getGameMode();

  const loadRecoveryCodes = useCallback(async () => {
    if (!isAdmin || mode === "local") return;
    try {
      const data = await api("admin/recovery-codes");
      setRecoveryData(data);
    } catch (e) {
      setRecoveryErr(e.message || "加载补偿码库存失败");
    }
  }, [isAdmin, mode]);

  const load = useCallback(async () => {
    if (!isAdmin) return;
    setLoading(true);
    setErr("");
    try {
      const data = await api("admin/stats");
      setStats(data);
      if (mode !== "local") {
        await loadRecoveryCodes();
      }
    } catch (e) {
      setErr(e.message || "无法加载统计看板数据");
    } finally {
      setLoading(false);
    }
  }, [isAdmin, mode, loadRecoveryCodes]);

  async function handleIssueCodes(event) {
    event.preventDefault();
    if (issuing || mode === "local") return;
    playClick();
    setIssuing(true);
    setRecoveryErr("");
    try {
      const res = await api("admin/recovery-codes", {
        method: "POST",
        body: {
          coins: Number(issueCoins),
          count: Number(issueCount),
          note: issueNote.trim(),
        },
      });
      setIssuedBatch(res.issued || []);
      setIssueNote("");
      await loadRecoveryCodes();
    } catch (e) {
      setRecoveryErr(e.message || "签发补偿码失败");
    } finally {
      setIssuing(false);
    }
  }

  async function handleRevokeCode(codeHash) {
    playClick();
    setRecoveryErr("");
    try {
      await api("admin/recovery-codes/revoke", {
        method: "POST",
        body: { codeHash },
      });
      await loadRecoveryCodes();
    } catch (e) {
      setRecoveryErr(e.message || "作废补偿码失败");
    }
  }

  async function handleCopyText(key, text) {
    playClick();
    try {
      await copyTextToClipboard(text);
      setCopiedKey(key);
      setTimeout(() => setCopiedKey((cur) => (cur === key ? "" : cur)), 2000);
    } catch {
      setRecoveryErr("复制失败，请手动选中复制。");
    }
  }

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
            本看板用于统计拆包次数、卡包热度、稀有度与异画出率、玩家进度及拆包流水。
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
  const provenanceCards = bundledCards.filter((card) => {
    const p = card.provenance || { number: "official", rankLimit: "official", description: "official" };
    const isSupplemented =
      p.number !== "official" || p.rankLimit !== "official" || p.description !== "official";
    if (provenanceFilter === "supplemented") return isSupplemented;
    if (provenanceFilter === "official") return !isSupplemented;
    return true;
  });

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

          {/* Admin-Only Invisible Single-Use Recovery Code Console */}
          {mode !== "local" && (
            <section className="admin-panel admin-recovery-panel" aria-label="管理员补偿恢复码签发台">
              <div className="panel-head">
                <h3>
                  <KeyRound size={16} /> 存档补偿恢复码签发台（仅管理员可见 · 全局一次性核销）
                </h3>
                <a className="secondary admin-sm-btn" href="#recover" onClick={() => playClick()}>
                  打开玩家恢复页（/#recover）
                </a>
              </div>

              {recoveryData?.tiers && (
                <div className="arc-tier-strip">
                  {recoveryData.tiers.map((t) => (
                    <button
                      key={t.coins}
                      type="button"
                      className={"arc-tier-pill" + (Number(issueCoins) === t.coins ? " is-active" : "")}
                      onClick={() => {
                        playClick();
                        setIssueCoins(t.coins);
                      }}
                    >
                      <strong className="gi-coins"><Coin size="xs" />{t.coins}</strong>
                      <small>
                        可用 {t.available} · 已用 {t.redeemed}
                      </small>
                    </button>
                  ))}
                </div>
              )}

              <form className="arc-issue-form" onSubmit={handleIssueCodes}>
                <div className="arc-presets">
                  {PRESET_RECOVERY_TIERS.map((tier) => (
                    <button
                      key={tier}
                      type="button"
                      className={"arc-preset-btn" + (Number(issueCoins) === tier ? " is-active" : "")}
                      onClick={() => {
                        playClick();
                        setIssueCoins(tier);
                      }}
                    >
                      <span className="gi-coins"><Coin size="xs" />{tier}</span>
                    </button>
                  ))}
                </div>
                <label className="arc-field">
                  <span>金币数</span>
                  <input
                    type="number"
                    min={10}
                    max={100000}
                    value={issueCoins}
                    onChange={(e) => setIssueCoins(e.target.value)}
                  />
                </label>
                <label className="arc-field">
                  <span>数量</span>
                  <select value={issueCount} onChange={(e) => setIssueCount(Number(e.target.value))}>
                    <option value={1}>1 个</option>
                    <option value={5}>5 个</option>
                    <option value={10}>10 个</option>
                  </select>
                </label>
                <label className="arc-field arc-note-field">
                  <span>备注（仅管理员可见）</span>
                  <input
                    type="text"
                    maxLength={120}
                    placeholder="如：玩家微信名 / 丢档补偿"
                    value={issueNote}
                    onChange={(e) => setIssueNote(e.target.value)}
                  />
                </label>
                <button type="submit" className="gold-btn admin-sm-btn" disabled={issuing}>
                  <Plus size={14} />
                  <span>{issuing ? "签发中…" : "签发补偿码"}</span>
                </button>
              </form>

              {recoveryErr && (
                <p className="rc-error" role="alert">
                  {recoveryErr}
                </p>
              )}

              {issuedBatch.length > 0 && (
                <div className="arc-issued-vault" role="status">
                  <div className="arc-vault-head">
                    <strong>
                      新签发补偿码（仅本次显示明文，数据库仅存不可逆哈希，请立即复制保存）：
                    </strong>
                    <button
                      type="button"
                      className="secondary admin-sm-btn"
                      onClick={() =>
                        handleCopyText(
                          "all",
                          issuedBatch.map((x) => `${x.code}  (${x.coins} 金币${x.note ? " · " + x.note : ""})`).join("\n"),
                        )
                      }
                    >
                      {copiedKey === "all" ? <Check size={13} /> : <Copy size={13} />}
                      <span>{copiedKey === "all" ? "已全部复制" : "复制本批全部"}</span>
                    </button>
                  </div>
                  <ul className="arc-issued-list">
                    {issuedBatch.map((item) => {
                      const recoverUrl = `${window.location.origin}/#recover`;
                      const shareMessage = `贪婪之岛存档补偿初始化指引：\n1. 打开恢复页面：${recoverUrl}\n2. 输入一次性补偿恢复码：${item.code}\n3. 核验确认后将覆盖初始化并发放 ${item.coins} 金币（仍可免费拆 022 脱拉A梦首包）。`;
                      return (
                        <li key={item.code}>
                          <code>{item.code}</code>
                          <span className="arc-issued-tier gi-coins"><Coin size="xs" />{item.coins}</span>
                          {item.note && <small>{item.note}</small>}
                          <div className="arc-issued-actions">
                            <button
                              type="button"
                              className="secondary admin-xs-btn"
                              onClick={() => handleCopyText(item.code, item.code)}
                            >
                              {copiedKey === item.code ? <Check size={12} /> : <Copy size={12} />}
                              <span>{copiedKey === item.code ? "已复制" : "复制码"}</span>
                            </button>
                            <button
                              type="button"
                              className="gold-btn admin-xs-btn"
                              onClick={() => handleCopyText(`msg-${item.code}`, shareMessage)}
                            >
                              {copiedKey === `msg-${item.code}` ? <Check size={12} /> : <Copy size={12} />}
                              <span>{copiedKey === `msg-${item.code}` ? "已复制指引" : "复制玩家指引"}</span>
                            </button>
                          </div>
                        </li>
                      );
                    })}
                  </ul>
                </div>
              )}

              {recoveryData?.codes?.length > 0 && (
                <div className="admin-table-wrap arc-table-wrap">
                  <table className="admin-table">
                    <thead>
                      <tr>
                        <th>脱敏尾号</th>
                        <th>档位</th>
                        <th>状态</th>
                        <th>核销人 / 时间</th>
                        <th>备注</th>
                        <th>操作</th>
                      </tr>
                    </thead>
                    <tbody>
                      {recoveryData.codes.slice(0, 40).map((row) => (
                        <tr key={row.codeHash}>
                          <td>
                            <code>{row.codeHint}</code>
                          </td>
                          <td>
                            <b className="gi-coins"><Coin size="xs" />{fmt(row.coins)}</b>
                          </td>
                          <td>
                            <span className={"role-tag " + (row.redeemed ? "guest" : "admin")}>
                              {row.redeemed ? "已核销" : "待使用"}
                            </span>
                          </td>
                          <td>
                            {row.redeemed
                              ? `${row.redeemedBy || "未知"} · ${new Date(row.redeemedAt).toLocaleString("zh-CN")}`
                              : "—"}
                          </td>
                          <td>{row.note || "—"}</td>
                          <td>
                            {!row.redeemed ? (
                              <button
                                type="button"
                                className="secondary admin-xs-btn"
                                title="作废此未使用的补偿码"
                                onClick={() => handleRevokeCode(row.codeHash)}
                              >
                                <Trash2 size={12} />
                                <span>作废</span>
                              </button>
                            ) : (
                              "—"
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>
          )}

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

          {/* Card Catalog Dual-Track Provenance Audit */}
          <section className="admin-panel" aria-label="卡牌档案双轨溯源审计">
            <div className="panel-head">
              <h3>
                <Layers3 size={16} /> 卡牌档案双轨溯源（官方原典 vs 游戏描述 · 共 {provenanceCards.length} 张）
              </h3>
              <div className="arc-presets">
                {[
                  { id: "supplemented", label: "游戏补完 / 润色" },
                  { id: "official", label: "纯官方原典" },
                  { id: "all", label: "全部 170 张" },
                ].map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    className={"arc-preset-btn" + (provenanceFilter === tab.id ? " is-active" : "")}
                    onClick={() => {
                      playClick();
                      setProvenanceFilter(tab.id);
                    }}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>
            </div>
            <div className="admin-table-wrap">
              <table className="admin-table">
                <thead>
                  <tr>
                    <th>ID / 编号</th>
                    <th>卡名</th>
                    <th>等级 / 限额</th>
                    <th>溯源标记</th>
                    <th>游戏首选描述 vs 官方原典备份</th>
                  </tr>
                </thead>
                <tbody>
                  {provenanceCards.slice(0, 60).map((c) => {
                    const p = c.provenance || { number: "official", rankLimit: "official", description: "official" };
                    return (
                      <tr key={c.id}>
                        <td>
                          <code>{c.id}</code>
                          <div>
                            <small>
                              {c.officialNumber ?? "null"} → <b>{c.gameNumber ?? c.number}</b>
                            </small>
                          </div>
                        </td>
                        <td className="td-name">{c.name}</td>
                        <td>
                          <b>{c.gameRank ?? c.rank}</b> / {c.limit ?? c.limitText ?? "—"}
                        </td>
                        <td>
                          <span className={"role-tag " + (p.description === "official" ? "guest" : "admin")}>
                            {p.description}
                          </span>
                        </td>
                        <td>
                          <div>{c.gameDescription ?? c.description}</div>
                          {c.officialDescription !== c.gameDescription && (
                            <small className="muted">
                              原典：{c.officialDescription ?? "（原作未公开）"}
                              {p.canonNote ? ` · ${p.canonNote}` : ""}
                            </small>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </section>
        </>
      )}
    </section>
  );
}
