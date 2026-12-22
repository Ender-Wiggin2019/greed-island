import React, { useCallback, useEffect, useState } from "react";
import {
  Activity,
  AlertTriangle,
  BarChart3,
  Clock,
  Code2,
  Database,
  HardDrive,
  KeyRound,
  LogOut,
  RefreshCw,
  Search,
  Shield,
  Users,
  Wrench,
} from "lucide-react";
import bundledCards from "../data/cards.json" with { type: "json" };
import { opsApi } from "./api.js";
import { BarHistogram, BreakdownList, FunnelChart, TrendChart } from "./charts.jsx";
import SaveInspector from "./SaveInspector.jsx";

const CARD_BY_ID = new Map(bundledCards.map((c) => [String(c.id), c]));

function fmtNum(n) {
  return Number(n || 0).toLocaleString("zh-CN");
}

function fmtBytes(b) {
  const n = Number(b || 0);
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  return `${(n / (1024 * 1024)).toFixed(2)} MB`;
}

function fmtRelTime(ms) {
  if (!ms) return "—";
  const diff = Date.now() - Number(ms);
  if (diff < 60_000) return "刚刚";
  if (diff < 3_600_000) return `${Math.floor(diff / 60_000)} 分钟前`;
  if (diff < 86_400_000) return `${Math.floor(diff / 3_600_000)} 小时前`;
  return `${Math.floor(diff / 86_400_000)} 天前`;
}

const HEALTH_LABELS = {
  ok: "正常 (IDB)",
  ls_only: "仅 localStorage",
  fallback: "镜像回退",
  volatile: "易失不可写",
  tampered: "封印校验异常",
};

export default function App() {
  // Explicit auth state machine: checking | unconfigured | locked | authenticated
  const [authState, setAuthState] = useState({ status: "checking", method: "none", email: null, error: "" });
  const [tokenInput, setTokenInput] = useState("");
  const [loginBusy, setLoginBusy] = useState(false);

  const [tab, setTab] = useState("overview");
  const [days, setDays] = useState(14);
  const [edition, setEdition] = useState("v2");

  const [overview, setOverview] = useState(null);
  const [funnel, setFunnel] = useState(null);
  const [playersRes, setPlayersRes] = useState(null);
  const [errorsRes, setErrorsRes] = useState(null);
  const [alertsRes, setAlertsRes] = useState(null);

  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState("");
  const [maintNotice, setMaintNotice] = useState("");

  // Player list filter state
  const [playerFilters, setPlayerFilters] = useState({
    q: "",
    health: "all",
    sort: "last_seen",
    minCards: "",
    maxCards: "",
    minCoins: "",
    maxCoins: "",
    hasErrors: "",
    hasSave: "",
    page: 1,
  });

  // Inspector drawer state machine: closed | player | manual
  const [inspector, setInspector] = useState({
    mode: "closed",
    playerKey: null,
    detail: null,
    manualCode: "",
    loading: false,
    error: "",
  });
  const [manualModalOpen, setManualModalOpen] = useState(false);
  const [manualInput, setManualInput] = useState("");

  const checkAuth = useCallback(async () => {
    setAuthState((prev) => ({ ...prev, status: "checking", error: "" }));
    try {
      const me = await opsApi.authMe();
      if (!me.configured) {
        setAuthState({ status: "unconfigured", method: "none", email: null, error: "" });
      } else if (me.authenticated) {
        setAuthState({ status: "authenticated", method: me.method, email: me.email, error: "" });
      } else {
        setAuthState({ status: "locked", method: "none", email: null, error: "" });
      }
    } catch (err) {
      setAuthState({ status: "locked", method: "none", email: null, error: err.message });
    }
  }, []);

  useEffect(() => {
    void checkAuth();
  }, [checkAuth]);

  const loadActiveTab = useCallback(async () => {
    if (authState.status !== "authenticated") return;
    setLoading(true);
    setLoadError("");
    try {
      if (tab === "overview") {
        setOverview(await opsApi.overview({ days, edition: edition === "all" ? "all" : edition }));
      } else if (tab === "analytics") {
        setFunnel(await opsApi.funnel({ days: Math.max(days, 14), edition: edition === "v1" ? "v1" : "v2" }));
      } else if (tab === "players") {
        setPlayersRes(await opsApi.players({ ...playerFilters, edition }));
      } else if (tab === "alerts") {
        const [eData, sData] = await Promise.all([
          opsApi.errors({ days }),
          opsApi.storageAlerts({ days }),
        ]);
        setErrorsRes(eData);
        setAlertsRes(sData);
      }
    } catch (err) {
      if (err.status === 401) {
        setAuthState({ status: "locked", method: "none", email: null, error: "会话已过期，请重新登录。" });
      } else {
        setLoadError(err.message || "加载数据失败");
      }
    } finally {
      setLoading(false);
    }
  }, [authState.status, tab, days, edition, playerFilters]);

  useEffect(() => {
    void loadActiveTab();
  }, [loadActiveTab]);

  async function handleLogin(e) {
    e.preventDefault();
    if (!tokenInput.trim() || loginBusy) return;
    setLoginBusy(true);
    setAuthState((prev) => ({ ...prev, error: "" }));
    try {
      await opsApi.login(tokenInput.trim());
      setTokenInput("");
      setAuthState({ status: "authenticated", method: "cookie", email: null, error: "" });
    } catch (err) {
      setAuthState((prev) => ({ ...prev, error: err.message || "验证失败" }));
    } finally {
      setLoginBusy(false);
    }
  }

  async function handleLogout() {
    try { await opsApi.logout(); } catch { /* ignore */ }
    setAuthState({ status: "locked", method: "none", email: null, error: "" });
  }

  async function openPlayerInspector(playerKey) {
    setInspector({ mode: "player", playerKey, detail: null, manualCode: "", loading: true, error: "" });
    try {
      const detail = await opsApi.playerDetail(playerKey);
      setInspector({ mode: "player", playerKey, detail, manualCode: "", loading: false, error: "" });
    } catch (err) {
      setInspector({ mode: "player", playerKey, detail: null, manualCode: "", loading: false, error: err.message });
    }
  }

  async function handleRunMaintenance() {
    setMaintNotice("正在执行每日指标汇总与过期清理…");
    try {
      const res = await opsApi.runMaintenance();
      setMaintNotice(`汇总完成：清理过期事件 ${res.prunedEvents} 条、超限快照 ${res.prunedSnapshots} 份。`);
      void loadActiveTab();
    } catch (err) {
      setMaintNotice(`汇总失败：${err.message}`);
    }
  }

  function drillToPlayers(patch) {
    setPlayerFilters((prev) => ({
      ...prev,
      q: "",
      health: "all",
      minCards: "",
      maxCards: "",
      minCoins: "",
      maxCoins: "",
      hasErrors: "",
      hasSave: "",
      page: 1,
      ...patch,
    }));
    setTab("players");
  }

  /* ---------- Auth Gate Screens ---------- */

  if (authState.status === "checking") {
    return (
      <main className="ops-gate">
        <div className="ops-gate-card">
          <div className="ops-brand-row"><Shield size={16} /> GREED ISLAND · RULER OPS</div>
          <p>正在校验管理员访问权限…</p>
        </div>
      </main>
    );
  }

  if (authState.status === "unconfigured") {
    return (
      <main className="ops-gate">
        <div className="ops-gate-card">
          <div className="ops-brand-row"><Shield size={16} /> GREED ISLAND · RULER OPS</div>
          <h1>尚未配置管理员密钥</h1>
          <p>
            为防止数据泄露，运维接口在未配置鉴权密钥时默认拒绝访问。请在 Cloudflare Worker 中执行：
          </p>
          <div className="code-box">npx wrangler secret put OPS_ADMIN_TOKEN --config wrangler.jsonc</div>
          <div style={{ marginTop: 14 }}>
            <button type="button" className="ops-btn primary" onClick={checkAuth}>
              <RefreshCw size={14} /> 重新检测
            </button>
          </div>
        </div>
      </main>
    );
  }

  if (authState.status === "locked") {
    return (
      <main className="ops-gate">
        <div className="ops-gate-card">
          <div className="ops-brand-row"><Shield size={16} /> GREED ISLAND · RULER OPS</div>
          <h1>运维与云存档调试台</h1>
          <p>输入 Cloudflare Worker 配置的管理员口令（本地开发默认 dev-ops-token）。</p>
          <form onSubmit={handleLogin}>
            <div className="ops-field">
              <label htmlFor="ops-token">管理员口令 (OPS_ADMIN_TOKEN)</label>
              <input
                id="ops-token"
                type="password"
                className="ops-input mono"
                autoComplete="current-password"
                value={tokenInput}
                onChange={(e) => setTokenInput(e.target.value)}
                placeholder="输入口令…"
                autoFocus
              />
            </div>
            <button type="submit" className="ops-btn primary" style={{ width: "100%" }} disabled={loginBusy}>
              <KeyRound size={15} />
              <span>{loginBusy ? "正在校验…" : "进入控制台"}</span>
            </button>
          </form>
          {authState.error && <div className="ops-error-banner">{authState.error}</div>}
        </div>
      </main>
    );
  }

  /* ---------- Authenticated Console ---------- */

  const kpis = overview?.kpis;

  return (
    <div className="ops-shell">
      <header className="ops-topbar">
        <div className="ops-topbar-left">
          <div className="ops-logo">
            <Shield size={18} />
            <span>Ruler Ops</span>
          </div>
          <nav className="ops-tabs" aria-label="主导航">
            <button type="button" className={`ops-tab${tab === "overview" ? " active" : ""}`} onClick={() => setTab("overview")}>
              <BarChart3 size={14} /> 总览
            </button>
            <button type="button" className={`ops-tab${tab === "analytics" ? " active" : ""}`} onClick={() => setTab("analytics")}>
              <Activity size={14} /> 漏斗与数值
            </button>
            <button type="button" className={`ops-tab${tab === "players" ? " active" : ""}`} onClick={() => setTab("players")}>
              <Users size={14} /> 玩家与云存档
            </button>
            <button type="button" className={`ops-tab${tab === "alerts" ? " active" : ""}`} onClick={() => setTab("alerts")}>
              <AlertTriangle size={14} /> 异常与告警
            </button>
          </nav>
        </div>

        <div className="ops-topbar-right">
          <select className="ops-select" value={edition} onChange={(e) => setEdition(e.target.value)} aria-label="版本筛选">
            <option value="v2">Book! 版 (v2)</option>
            <option value="all">全部版本</option>
            <option value="v1">经典版 (v1)</option>
          </select>
          <select className="ops-select" value={days} onChange={(e) => setDays(Number(e.target.value))} aria-label="时间范围">
            <option value={7}>近 7 天</option>
            <option value={14}>近 14 天</option>
            <option value={30}>近 30 天</option>
            <option value={90}>近 90 天</option>
          </select>
          <button type="button" className="ops-btn sm" onClick={() => setManualModalOpen(true)}>
            <Code2 size={14} /> 解码 GI2
          </button>
          <button type="button" className="ops-btn sm" onClick={handleRunMaintenance} title="立即执行指标汇总与过期清理">
            <Wrench size={14} /> 汇总
          </button>
          <button type="button" className="ops-btn sm" onClick={loadActiveTab} disabled={loading}>
            <RefreshCw size={14} /> 刷新
          </button>
          {authState.method === "cookie" && (
            <button type="button" className="ops-btn sm" onClick={handleLogout} title="退出登录">
              <LogOut size={14} />
            </button>
          )}
        </div>
      </header>

      <main className="ops-main">
        {loadError && <div className="ops-error-banner">{loadError}</div>}
        {maintNotice && <div className="ops-info-banner">{maintNotice}</div>}

        {/* ==================== TAB 1: OVERVIEW ==================== */}
        {tab === "overview" && (
          <>
            <section className="kpi-grid">
              <div className="kpi-card accent">
                <span className="kpi-label">24h 活跃档案 (DAU) <Users size={14} /></span>
                <span className="kpi-value num">{fmtNum(kpis?.active24h)}</span>
                <span className="kpi-sub">7 日活跃 {fmtNum(kpis?.active7d)} · 累计 {fmtNum(kpis?.totalPlayers)}</span>
              </div>
              <div className="kpi-card ok">
                <span className="kpi-label">24h 新增档案 <Clock size={14} /></span>
                <span className="kpi-value num">{fmtNum(kpis?.new24h)}</span>
                <span className="kpi-sub">24h 会话 {fmtNum(kpis?.sessions24h)}</span>
              </div>
              <div className="kpi-card">
                <span className="kpi-label">云存档备份数 <Database size={14} /></span>
                <span className="kpi-value num">{fmtNum(kpis?.cloudSaves)}</span>
                <span className="kpi-sub">总占用仅 {fmtBytes(kpis?.cloudSaveBytes)}</span>
              </div>
              <div className="kpi-card">
                <span className="kpi-label">24h 拆包 / 开库 <BarChart3 size={14} /></span>
                <span className="kpi-value num">{fmtNum(kpis?.packs24h)}</span>
                <span className="kpi-sub">开库 {fmtNum(kpis?.harvests24h)} · 均藏卡 {kpis?.avgUniqueCards ?? 0}</span>
              </div>
              <div className={`kpi-card${(kpis?.errors24h || 0) > 0 ? " danger" : ""}`}>
                <span className="kpi-label">24h 前端异常 <AlertTriangle size={14} /></span>
                <span className="kpi-value num">{fmtNum(kpis?.errors24h)}</span>
                <span className="kpi-sub">影响 {fmtNum(kpis?.errorPlayers24h)} 名玩家</span>
              </div>
              <div className={`kpi-card${(kpis?.storageAlerts7d || 0) > 0 ? " warn" : ""}`}>
                <span className="kpi-label">7d 存储告警 <HardDrive size={14} /></span>
                <span className="kpi-value num">{fmtNum(kpis?.storageAlerts7d)}</span>
                <span className="kpi-sub">易失 / 回退 / 封印异常设备</span>
              </div>
              {overview?.quota && (
                <div className={`kpi-card${overview.quota.mode === "halted" ? " danger" : overview.quota.mode === "degraded" ? " warn" : " ok"}`}>
                  <span className="kpi-label">今日 D1 写入配额护盾 <Shield size={14} /></span>
                  <span className="kpi-value num">
                    {((overview.quota.estRowsWritten / Math.max(1, overview.quota.dailyRowLimit)) * 100).toFixed(1)}%
                  </span>
                  <span className="kpi-sub num">
                    {fmtNum(overview.quota.estRowsWritten)} / {fmtNum(overview.quota.dailyRowLimit)} 行 · {overview.quota.mode === "halted" ? "已熔断保监控" : overview.quota.mode === "degraded" ? "降级保云档" : "正常"}
                  </span>
                </div>
              )}
            </section>

            <section className="grid-2">
              <div className="panel">
                <div className="panel-head">
                  <h2>每日活跃与新增趋势</h2>
                  <span className="panel-sub">UTC 日期 · 最近 {days} 天</span>
                </div>
                <TrendChart
                  data={overview?.dailySeries || []}
                  series={[
                    { key: "dau", label: "活跃玩家 (DAU)", color: "#58a6ff", fill: "rgba(88,166,255,0.12)" },
                    { key: "newPlayers", label: "新增档案", color: "#3fb984" },
                  ]}
                />
              </div>

              <div className="panel">
                <div className="panel-head">
                  <h2>每日拆包、开库与异常趋势</h2>
                  <span className="panel-sub">核心玩法活跃度</span>
                </div>
                <TrendChart
                  data={overview?.dailySeries || []}
                  series={[
                    { key: "packsOpened", label: "拆包数", color: "#f2c14e", fill: "rgba(242,193,78,0.12)" },
                    { key: "harvestCount", label: "开库次数", color: "#b58cff" },
                    { key: "errorEvents", label: "异常数", color: "#f06565" },
                  ]}
                />
              </div>
            </section>

            <section className="grid-3">
              <div className="panel">
                <div className="panel-head"><h3>存储健康度</h3></div>
                <BreakdownList items={overview?.breakdowns?.storageHealth || []} labelMap={HEALTH_LABELS} />
              </div>
              <div className="panel">
                <div className="panel-head"><h3>端与语言分布</h3></div>
                <BreakdownList items={overview?.breakdowns?.platforms || []} />
                <div style={{ height: 10 }} />
                <BreakdownList items={overview?.breakdowns?.langs || []} />
              </div>
              <div className="panel">
                <div className="panel-head"><h3>近期构建版本 & 地区</h3></div>
                <BreakdownList items={overview?.breakdowns?.versions || []} />
                <div style={{ height: 10 }} />
                <BreakdownList items={overview?.breakdowns?.countries || []} />
              </div>
            </section>
          </>
        )}

        {/* ==================== TAB 2: FUNNEL & ANALYTICS ==================== */}
        {tab === "analytics" && (
          <>
            <section className="grid-2">
              <div className="panel">
                <div className="panel-head">
                  <h2>玩家收集与留存漏斗</h2>
                  <span className="panel-sub">近 {funnel?.days ?? days} 天活跃 · {funnel?.edition || edition}</span>
                </div>
                <FunnelChart steps={funnel?.funnel || []} />
              </div>

              <div className="panel">
                <div className="panel-head">
                  <h2>图鉴收集分布（点击钻取玩家）</h2>
                  {(funnel?.lowCoinWatch || 0) > 0 && (
                    <button
                      type="button"
                      className="ops-btn sm danger"
                      onClick={() => drillToPlayers({ maxCoins: "9", minCards: "1", maxCards: "14" })}
                    >
                      疑似低币卡关: {funnel.lowCoinWatch} 人
                    </button>
                  )}
                </div>
                <BarHistogram
                  items={funnel?.cardDistribution || []}
                  color="var(--blue)"
                  onSelect={(bucket) => {
                    if (bucket === "0") drillToPlayers({ minCards: "0", maxCards: "0" });
                    else if (bucket === "166") drillToPlayers({ minCards: "166" });
                    else {
                      const [lo, hi] = bucket.split("-");
                      drillToPlayers({ minCards: lo, maxCards: hi });
                    }
                  }}
                />
                <div style={{ height: 16 }} />
                <div className="panel-head"><h3>持币分布（点击钻取）</h3></div>
                <BarHistogram
                  items={funnel?.coinDistribution || []}
                  color="var(--accent)"
                  onSelect={(bucket) => {
                    if (bucket === "0") drillToPlayers({ minCoins: "0", maxCoins: "0" });
                    else if (bucket === "5000+") drillToPlayers({ minCoins: "5000" });
                    else {
                      const [lo, hi] = bucket.split("-");
                      drillToPlayers({ minCoins: lo, maxCoins: hi });
                    }
                  }}
                />
              </div>
            </section>

            <section className="grid-2">
              <div className="panel">
                <div className="panel-head">
                  <h2>真实玩家节奏曲线（对照模拟基准）</h2>
                  <span className="panel-sub">按付费开包区间分组</span>
                </div>
                <div className="table-wrap">
                  <table className="ops-table">
                    <thead>
                      <tr>
                        <th>付费开包数</th>
                        <th>玩家数</th>
                        <th>均图鉴数</th>
                        <th>均持币</th>
                        <th>均解锁包数</th>
                      </tr>
                    </thead>
                    <tbody>
                      {(funnel?.pacingCurve || []).map((row) => (
                        <tr key={row.band}>
                          <td className="mono">{row.band}</td>
                          <td className="num">{fmtNum(row.players)}</td>
                          <td className="num">{row.avgCards}</td>
                          <td className="num">{fmtNum(row.avgCoins)}</td>
                          <td className="num">{row.avgUnlocked}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>

              <div className="panel">
                <div className="panel-head">
                  <h2>卡包热度与免费券占比</h2>
                  <span className="panel-sub">
                    总拆包 {fmtNum(funnel?.packSummary?.totalPacks)} · 免费券占比 {funnel?.packSummary?.freeRatio ?? 0}%
                  </span>
                </div>
                <div className="table-wrap">
                  <table className="ops-table">
                    <thead>
                      <tr>
                        <th>卡包 ID</th>
                        <th>总次数</th>
                        <th>免费券</th>
                        <th>耗币</th>
                        <th>异画 / 立体</th>
                      </tr>
                    </thead>
                    <tbody>
                      {(funnel?.packSummary?.mix || []).length === 0 ? (
                        <tr><td colSpan={5} style={{ textAlign: "center", color: "var(--text-muted)" }}>暂无拆包埋点</td></tr>
                      ) : (
                        funnel.packSummary.mix.map((p) => (
                          <tr key={p.packId}>
                            <td className="mono">{p.packId}</td>
                            <td className="num">{fmtNum(p.total)}</td>
                            <td className="num">{fmtNum(p.free)}</td>
                            <td className="num">{fmtNum(p.coins)}</td>
                            <td className="num">{p.altHits} / {p.stereoHits}</td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            </section>

            <section className="grid-2">
              <div className="panel">
                <div className="panel-head">
                  <h2>热门 Book! 出战卡牌 Top 25</h2>
                  <span className="panel-sub">样本量：{fmtNum(funnel?.deckSampleSize)} 份卡组</span>
                </div>
                {(funnel?.topDeckCards || []).length === 0 ? (
                  <div className="empty-state">暂无 Book! 卡组数据</div>
                ) : (
                  <div className="table-wrap">
                    <table className="ops-table">
                      <thead>
                        <tr>
                          <th>卡牌</th>
                          <th>稀有度</th>
                          <th>登场人数</th>
                          <th>使用率</th>
                        </tr>
                      </thead>
                      <tbody>
                        {funnel.topDeckCards.map((item) => {
                          const meta = CARD_BY_ID.get(String(item.cardId));
                          return (
                            <tr key={item.cardId}>
                              <td>#{meta?.number || item.cardId} {meta?.name || item.cardId}</td>
                              <td className={`rar-${meta?.rank || "D"}`} style={{ fontWeight: 700 }}>{meta?.rank || "—"}</td>
                              <td className="num">{fmtNum(item.count)}</td>
                              <td className="num">{item.rate}%</td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>

              <div className="panel">
                <div className="panel-head">
                  <h2>新手教学停留分布</h2>
                  <span className="panel-sub">快速定位流失步骤</span>
                </div>
                <BreakdownList
                  items={(funnel?.tutorialSteps || []).map((s) => ({ key: s.step, count: s.count }))}
                />
              </div>
            </section>
          </>
        )}

        {/* ==================== TAB 3: PLAYERS & CLOUD SAVES ==================== */}
        {tab === "players" && (
          <section className="panel">
            <div className="filter-bar">
              <div style={{ position: "relative" }}>
                <input
                  className="ops-input"
                  placeholder="搜通行证昵称 / deviceId / profileId…"
                  value={playerFilters.q}
                  onChange={(e) => setPlayerFilters((p) => ({ ...p, q: e.target.value, page: 1 }))}
                />
              </div>
              <select
                className="ops-select"
                value={playerFilters.sort}
                onChange={(e) => setPlayerFilters((p) => ({ ...p, sort: e.target.value, page: 1 }))}
              >
                <option value="last_seen">按最近活跃</option>
                <option value="unique_cards">按图鉴数量</option>
                <option value="coins">按持币数量</option>
                <option value="paid_packs">按付费开包</option>
                <option value="errors">按异常次数</option>
                <option value="first_seen">按首次入岛</option>
              </select>
              <select
                className="ops-select"
                value={playerFilters.health}
                onChange={(e) => setPlayerFilters((p) => ({ ...p, health: e.target.value, page: 1 }))}
              >
                <option value="all">全部存储状态</option>
                <option value="issue">仅异常存储</option>
                <option value="volatile">易失 (volatile)</option>
                <option value="tampered">封印异常 (tampered)</option>
                <option value="fallback">镜像回退 (fallback)</option>
              </select>
              <input
                className="ops-input"
                style={{ width: 92 }}
                placeholder="最小卡数"
                value={playerFilters.minCards}
                onChange={(e) => setPlayerFilters((p) => ({ ...p, minCards: e.target.value, page: 1 }))}
              />
              <input
                className="ops-input"
                style={{ width: 92 }}
                placeholder="最大卡数"
                value={playerFilters.maxCards}
                onChange={(e) => setPlayerFilters((p) => ({ ...p, maxCards: e.target.value, page: 1 }))}
              />
              <label style={{ display: "inline-flex", alignItems: "center", gap: 5, fontSize: 12.5, color: "var(--text-dim)" }}>
                <input
                  type="checkbox"
                  checked={playerFilters.hasSave === "1"}
                  onChange={(e) => setPlayerFilters((p) => ({ ...p, hasSave: e.target.checked ? "1" : "", page: 1 }))}
                />
                仅有云存档
              </label>
              <label style={{ display: "inline-flex", alignItems: "center", gap: 5, fontSize: 12.5, color: "var(--text-dim)" }}>
                <input
                  type="checkbox"
                  checked={playerFilters.hasErrors === "1"}
                  onChange={(e) => setPlayerFilters((p) => ({ ...p, hasErrors: e.target.checked ? "1" : "", page: 1 }))}
                />
                仅有报错
              </label>
              <button
                type="button"
                className="ops-btn sm"
                onClick={() =>
                  setPlayerFilters({
                    q: "", health: "all", sort: "last_seen", minCards: "", maxCards: "",
                    minCoins: "", maxCoins: "", hasErrors: "", hasSave: "", page: 1,
                  })
                }
              >
                重置筛选
              </button>
            </div>

            <div className="table-wrap">
              <table className="ops-table">
                <thead>
                  <tr>
                    <th>通行证 / 档案</th>
                    <th>图鉴 (异/立)</th>
                    <th>金币 / 奇运</th>
                    <th>付费包 / 页</th>
                    <th>教学</th>
                    <th>云存档</th>
                    <th>端 / 存储</th>
                    <th>异常</th>
                    <th>最近活跃</th>
                  </tr>
                </thead>
                <tbody>
                  {(playersRes?.players || []).length === 0 ? (
                    <tr>
                      <td colSpan={9} style={{ textAlign: "center", padding: 28, color: "var(--text-muted)" }}>
                        <Search size={14} style={{ verticalAlign: "-2px", marginRight: 6 }} />
                        暂无匹配的档案记录
                      </td>
                    </tr>
                  ) : (
                    playersRes.players.map((p) => (
                      <tr
                        key={p.player_key}
                        className="clickable"
                        onClick={() => openPlayerInspector(p.player_key)}
                      >
                        <td>
                          <div style={{ fontWeight: 600 }}>{p.pass_name || "游客"}</div>
                          <div className="mono" style={{ fontSize: 11, color: "var(--text-muted)" }}>
                            {p.device_id.slice(0, 14)} · {p.profile_id.slice(0, 12)}
                          </div>
                        </td>
                        <td className="num">
                          <strong>{p.unique_cards}</strong>/166{" "}
                          <span style={{ color: "var(--text-muted)" }}>({p.alt_cards}/{p.stereo_cards})</span>
                        </td>
                        <td className="num">
                          <span style={{ color: "var(--accent)", fontWeight: 600 }}>{fmtNum(p.coins)}</span>
                          <span style={{ color: "var(--text-muted)" }}> · {p.luck}</span>
                        </td>
                        <td className="num">{fmtNum(p.paid_packs_count)} · {p.book_pages}p</td>
                        <td><span className="pill">{p.tutorial_step || "—"}</span></td>
                        <td>
                          {p.has_save ? (
                            <span className="pill ok num">rev#{p.save_revision} ({p.save_bytes}B)</span>
                          ) : (
                            <span className="pill">未同步</span>
                          )}
                        </td>
                        <td>
                          <span>{p.platform}{p.is_pwa ? "·PWA" : ""}</span>{" "}
                          {p.storage_health !== "ok" && <span className="pill danger">{p.storage_health}</span>}
                        </td>
                        <td className="num">
                          {p.error_count_total > 0 ? (
                            <span className="pill danger">{p.error_count_total}</span>
                          ) : (
                            <span style={{ color: "var(--text-muted)" }}>0</span>
                          )}
                        </td>
                        <td className="num" style={{ color: "var(--text-dim)" }}>{fmtRelTime(p.last_seen_at)}</td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>

            {playersRes && playersRes.total > playersRes.limit && (
              <div className="pagination">
                <span className="num">
                  共 {fmtNum(playersRes.total)} 条 · 第 {playersRes.page} / {Math.ceil(playersRes.total / playersRes.limit)} 页
                </span>
                <div style={{ display: "flex", gap: 6 }}>
                  <button
                    type="button"
                    className="ops-btn sm"
                    disabled={playersRes.page <= 1}
                    onClick={() => setPlayerFilters((p) => ({ ...p, page: Math.max(1, p.page - 1) }))}
                  >
                    上一页
                  </button>
                  <button
                    type="button"
                    className="ops-btn sm"
                    disabled={playersRes.page * playersRes.limit >= playersRes.total}
                    onClick={() => setPlayerFilters((p) => ({ ...p, page: p.page + 1 }))}
                  >
                    下一页
                  </button>
                </div>
              </div>
            )}
          </section>
        )}

        {/* ==================== TAB 4: ERRORS & STORAGE ALERTS ==================== */}
        {tab === "alerts" && (
          <div className="grid-2" style={{ gridTemplateColumns: "1fr" }}>
            <section className="panel">
              <div className="panel-head">
                <h2>前端异常聚合（近 {days} 天 · 共 {fmtNum(errorsRes?.totalEvents)} 次）</h2>
              </div>
              {(errorsRes?.groups || []).length === 0 ? (
                <div className="empty-state">近期零前端异常</div>
              ) : (
                <div className="table-wrap">
                  <table className="ops-table">
                    <thead>
                      <tr>
                        <th>错误摘要与堆栈</th>
                        <th>构建</th>
                        <th>次数 / 玩家</th>
                        <th>最近发生</th>
                        <th>受影响存档</th>
                      </tr>
                    </thead>
                    <tbody>
                      {errorsRes.groups.map((g) => (
                        <tr key={g.fingerprint}>
                          <td style={{ whiteSpace: "normal", maxWidth: 480 }}>
                            <div style={{ fontWeight: 600, color: "#ffb4b4" }}>
                              <span className="pill danger" style={{ marginRight: 6 }}>{g.action}</span>
                              {g.message}
                            </div>
                            {g.topFrame && (
                              <div className="mono" style={{ fontSize: 11, color: "var(--text-muted)", marginTop: 3 }}>
                                {g.topFrame}
                              </div>
                            )}
                          </td>
                          <td className="mono">{g.appVersion}</td>
                          <td className="num">
                            <strong>{g.count}</strong> 次 · {g.affectedPlayers} 人
                          </td>
                          <td className="num">{fmtRelTime(g.lastSeenAt)}</td>
                          <td>
                            <div style={{ display: "flex", gap: 4, flexWrap: "wrap" }}>
                              {g.recentPlayerKeys.slice(0, 3).map((pk) => (
                                <button
                                  key={pk}
                                  type="button"
                                  className="ops-btn sm"
                                  onClick={() => openPlayerInspector(pk)}
                                >
                                  检查存档
                                </button>
                              ))}
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>

            <section className="panel">
              <div className="panel-head">
                <h2>存储健康与启动阻断告警（近 {days} 天）</h2>
              </div>
              {(alertsRes?.affectedPlayers || []).length === 0 ? (
                <div className="empty-state">未发现存储异常设备</div>
              ) : (
                <div className="table-wrap">
                  <table className="ops-table">
                    <thead>
                      <tr>
                        <th>档案</th>
                        <th>异常状态</th>
                        <th>端</th>
                        <th>进度</th>
                        <th>云存档兜底</th>
                        <th>最近活跃</th>
                      </tr>
                    </thead>
                    <tbody>
                      {alertsRes.affectedPlayers.map((p) => (
                        <tr key={p.player_key} className="clickable" onClick={() => openPlayerInspector(p.player_key)}>
                          <td>
                            <strong>{p.pass_name || "游客"}</strong>
                            <div className="mono" style={{ fontSize: 11, color: "var(--text-muted)" }}>{p.player_key}</div>
                          </td>
                          <td><span className="pill danger">{HEALTH_LABELS[p.storage_health] || p.storage_health}</span></td>
                          <td>{p.platform}{p.is_pwa ? "·PWA" : ""}</td>
                          <td className="num">{p.unique_cards} 卡 · {fmtNum(p.coins)} 币</td>
                          <td>{p.has_save ? <span className="pill ok">有云备份</span> : <span className="pill">无</span>}</td>
                          <td className="num">{fmtRelTime(p.last_seen_at)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>
          </div>
        )}
      </main>

      {/* Player Save Inspector Drawer */}
      {inspector.mode !== "closed" && (
        <SaveInspector
          detail={inspector.mode === "player" ? inspector.detail : null}
          manualCode={inspector.mode === "manual" ? inspector.manualCode : null}
          loading={inspector.loading}
          error={inspector.error}
          onClose={() => setInspector({ mode: "closed", playerKey: null, detail: null, manualCode: "", loading: false, error: "" })}
        />
      )}

      {/* Manual GI2 Scratchpad Modal */}
      {manualModalOpen && (
        <div className="drawer-backdrop" style={{ justifyContent: "center", alignItems: "center", padding: 20 }} onClick={(e) => e.target === e.currentTarget && setManualModalOpen(false)}>
          <div className="ops-gate-card" style={{ maxWidth: 560 }}>
            <div className="panel-head">
              <h3>手动粘贴 GI2 / GI1 记忆码解码调试</h3>
            </div>
            <p>粘贴玩家发来的记忆码，即可在浏览器本地完整解剖 Book! 卡组、开库模拟收益与 166 卡图鉴。</p>
            <div className="ops-field">
              <textarea
                className="ops-textarea"
                placeholder="GI2-..."
                value={manualInput}
                onChange={(e) => setManualInput(e.target.value)}
              />
            </div>
            <div style={{ display: "flex", justifyContent: "flex-end", gap: 8 }}>
              <button type="button" className="ops-btn" onClick={() => setManualModalOpen(false)}>取消</button>
              <button
                type="button"
                className="ops-btn primary"
                disabled={!manualInput.trim()}
                onClick={() => {
                  const code = manualInput.trim();
                  setManualModalOpen(false);
                  setInspector({ mode: "manual", playerKey: null, detail: null, manualCode: code, loading: false, error: "" });
                }}
              >
                开始解剖
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
