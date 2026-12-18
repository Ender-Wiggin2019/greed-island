import React, { useMemo, useState } from "react";
import {
  Activity,
  Check,
  Code2,
  Copy,
  Download,
  GitCompare,
  Layers,
  Sparkles,
  X,
} from "lucide-react";
import bundledCards from "../data/cards.json" with { type: "json" };
import { evaluateBookDeck } from "../src/book-engine.js";
import { decodeMemoryCode } from "../src/storage/memory-code.js";
import {
  buildLocalStateFromMemoryCode,
  createSaveArchiveFromLocalState,
  downloadSaveArchive,
} from "../src/storage/save-archive.js";

const COLLECTIBLE_CARDS = bundledCards.filter((c) => c && c.type !== "gm");
const CATALOG_BY_ID = new Map(bundledCards.map((c) => [String(c.id), c]));

function fmtTime(ms) {
  if (!ms) return "—";
  try {
    return new Date(Number(ms)).toLocaleString("zh-CN", { hour12: false });
  } catch {
    return String(ms);
  }
}

function fmtNum(n) {
  return Number(n || 0).toLocaleString("zh-CN");
}

function decodeSafely(code) {
  if (!code || typeof code !== "string") return { ok: false, error: "无云端记忆码" };
  try {
    const decoded = decodeMemoryCode(code.trim());
    const now = Date.now();
    const localState = buildLocalStateFromMemoryCode(decoded, now);
    const profile = localState?.profiles?.[localState.activeProfileId] ?? null;
    const collection = profile?.collection || {};
    const ownedCardIds = new Set();
    const altCardIds = new Set();
    for (const [k, qty] of Object.entries(collection)) {
      if (Number(qty) <= 0) continue;
      const [cid, variant] = k.split("|");
      if (CATALOG_BY_ID.get(cid)?.type === "gm") continue;
      ownedCardIds.add(cid);
      if (variant === "alt") altCardIds.add(cid);
    }
    const bookEval =
      profile?.bookState && Number(profile.bookState.bookVersion) >= 2
        ? evaluateBookDeck({
            bookState: profile.bookState,
            ownedCardIds,
            altCardIds,
            catalogById: CATALOG_BY_ID,
            walletCoins: Number(profile.coins || 0),
            now,
          })
        : null;
    return {
      ok: true,
      decoded,
      localState,
      profile,
      ownedCardIds,
      altCardIds,
      bookEval,
    };
  } catch (err) {
    return { ok: false, error: err?.message || "记忆码解析失败" };
  }
}

function computeSnapshotDiff(olderCode, newerCode) {
  const a = decodeSafely(olderCode);
  const b = decodeSafely(newerCode);
  if (!a.ok || !b.ok) {
    return { ok: false, error: a.error || b.error };
  }
  const pa = a.profile;
  const pb = b.profile;
  const colA = pa?.collection || {};
  const colB = pb?.collection || {};
  const allKeys = new Set([...Object.keys(colA), ...Object.keys(colB)]);
  const cardChanges = [];
  for (const key of allKeys) {
    const prev = Number(colA[key] || 0);
    const next = Number(colB[key] || 0);
    if (prev !== next) {
      const [cid, variant] = key.split("|");
      const meta = CATALOG_BY_ID.get(cid);
      cardChanges.push({
        key,
        cardId: cid,
        name: meta?.name || cid,
        rank: meta?.rank || "—",
        variant,
        prev,
        next,
        delta: next - prev,
      });
    }
  }
  cardChanges.sort((x, y) => Math.abs(y.delta) - Math.abs(x.delta));

  const deckA = Array.isArray(pa?.bookState?.deck) ? pa.bookState.deck.map(String) : [];
  const deckB = Array.isArray(pb?.bookState?.deck) ? pb.bookState.deck.map(String) : [];
  const setA = new Set(deckA);
  const setB = new Set(deckB);
  const deckAdded = deckB.filter((id) => !setA.has(id));
  const deckRemoved = deckA.filter((id) => !setB.has(id));

  const packsA = new Set(Array.isArray(pa?.bookState?.unlockedPacks) ? pa.bookState.unlockedPacks : []);
  const packsB = new Set(Array.isArray(pb?.bookState?.unlockedPacks) ? pb.bookState.unlockedPacks : []);
  const newlyUnlockedPacks = [...packsB].filter((p) => !packsA.has(p));

  return {
    ok: true,
    coinsDelta: Number(pb?.coins || 0) - Number(pa?.coins || 0),
    coinsBefore: Number(pa?.coins || 0),
    coinsAfter: Number(pb?.coins || 0),
    luckDelta: Number(pb?.luck || 0) - Number(pa?.luck || 0),
    uniqueDelta: b.ownedCardIds.size - a.ownedCardIds.size,
    altDelta: b.altCardIds.size - a.altCardIds.size,
    cardChanges,
    deckAdded,
    deckRemoved,
    newlyUnlockedPacks,
  };
}

export default function SaveInspector({
  detail = null,
  manualCode = null,
  loading = false,
  error = "",
  onClose,
}) {
  const [subTab, setSubTab] = useState("workbench");
  const [copied, setCopied] = useState(false);
  const [dexFilter, setDexFilter] = useState("owned");
  const [dexQuery, setDexQuery] = useState("");
  const [eventTypeFilter, setEventTypeFilter] = useState("all");
  const [jsonSearch, setJsonSearch] = useState("");

  const snapshots = detail?.snapshots || [];
  const [diffOlderIdx, setDiffOlderIdx] = useState(1);
  const [diffNewerIdx, setDiffNewerIdx] = useState(0);

  const activeCode = manualCode || detail?.save?.payload_code || snapshots[0]?.payload_code || "";
  const parsed = useMemo(() => decodeSafely(activeCode), [activeCode]);

  const diffResult = useMemo(() => {
    if (snapshots.length < 2) return null;
    const newer = snapshots[Math.min(diffNewerIdx, snapshots.length - 1)];
    const older = snapshots[Math.min(diffOlderIdx, snapshots.length - 1)];
    if (!newer || !older) return null;
    return {
      older,
      newer,
      result: computeSnapshotDiff(older.payload_code, newer.payload_code),
    };
  }, [snapshots, diffOlderIdx, diffNewerIdx]);

  const stereoSet = useMemo(() => {
    const list = parsed?.profile?.bookState?.catalogStereoUnlocked;
    return new Set(Array.isArray(list) ? list.map(String) : []);
  }, [parsed]);

  const dexItems = useMemo(() => {
    const col = parsed?.profile?.collection || {};
    const expMap = parsed?.profile?.bookState?.cardExp || {};
    const q = dexQuery.trim().toLowerCase();
    return COLLECTIBLE_CARDS.map((card) => {
      const id = String(card.id);
      const normal = Number(col[`${id}|normal`] || 0);
      const alt = Number(col[`${id}|alt`] || 0);
      const stereo = stereoSet.has(id);
      const exp = Number(expMap[id] || 0);
      return { card, id, normal, alt, total: normal + alt, stereo, exp };
    }).filter((item) => {
      if (dexFilter === "owned" && item.total === 0) return false;
      if (dexFilter === "missing" && item.total > 0) return false;
      if (dexFilter === "alt" && item.alt === 0) return false;
      if (dexFilter === "stereo" && !item.stereo) return false;
      if (q) {
        const hay = `${item.id} ${item.card.number || ""} ${item.card.name || ""} ${item.card.rank || ""}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [parsed, stereoSet, dexFilter, dexQuery]);

  const filteredEvents = useMemo(() => {
    const list = detail?.events || [];
    if (eventTypeFilter === "all") return list;
    return list.filter((e) => e.event_type === eventTypeFilter);
  }, [detail, eventTypeFilter]);

  const rawJsonText = useMemo(() => {
    if (!parsed?.ok) return "";
    const obj = {
      summary: parsed.decoded?.summary || null,
      progress: {
        coins: parsed.profile?.coins,
        luck: parsed.profile?.luck,
        starterClaimed: parsed.profile?.starterClaimed,
        paidPacksCount: parsed.decoded?.progress?.paidPacksCount,
      },
      bookState: parsed.profile?.bookState || null,
    };
    const full = JSON.stringify(obj, null, 2);
    const q = jsonSearch.trim().toLowerCase();
    if (!q) return full;
    const lines = full.split("\n");
    const matched = [];
    lines.forEach((line, idx) => {
      if (line.toLowerCase().includes(q)) {
        matched.push(`${String(idx + 1).padStart(4, " ")} | ${line}`);
      }
    });
    return matched.length ? matched.join("\n") : `未找到匹配 "${jsonSearch}" 的字段。`;
  }, [parsed, jsonSearch]);

  async function handleCopyCode() {
    if (!activeCode) return;
    try {
      await navigator.clipboard.writeText(activeCode);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch { /* ignore */ }
  }

  function handleDownloadArchive() {
    if (!parsed?.ok || !parsed.localState) return;
    try {
      const archive = createSaveArchiveFromLocalState(parsed.localState);
      const tag = (detail?.player?.pass_name || detail?.player?.profile_id || "inspect")
        .replace(/[^A-Za-z0-9_\u4e00-\u9fa5-]/g, "_")
        .slice(0, 24);
      downloadSaveArchive(archive, `gi-cloud-${tag}-rev${detail?.save?.revision ?? 0}.gi-save.json`);
    } catch { /* ignore */ }
  }

  const player = detail?.player;
  const book = parsed?.profile?.bookState;
  const bookEval = parsed?.bookEval;
  const vouchers = book?.freePacks && typeof book.freePacks === "object"
    ? Object.entries(book.freePacks).filter(([, n]) => Number(n) > 0)
    : [];

  return (
    <div className="drawer-backdrop" onClick={(e) => e.target === e.currentTarget && onClose?.()}>
      <aside className="drawer-panel" role="dialog" aria-label="玩家云存档解剖器">
        <header className="drawer-header">
          <div>
            <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
              <strong style={{ fontSize: 16 }}>
                {manualCode ? "手动记忆码解码调试" : (player?.pass_name || "未命名游客")}
              </strong>
              {player?.edition && <span className="pill blue">{player.edition}</span>}
              {detail?.save && (
                <span className="pill ok num">
                  rev #{detail.save.revision} · {detail.save.payload_bytes} B
                </span>
              )}
              {player?.storage_health && player.storage_health !== "ok" && (
                <span className="pill danger">{player.storage_health}</span>
              )}
            </div>
            {player && (
              <div className="mono" style={{ fontSize: 11.5, color: "var(--text-muted)", marginTop: 3 }}>
                {player.player_key} · 最近活跃 {fmtTime(player.last_seen_at)} · 构建 {player.app_version || "—"}
              </div>
            )}
          </div>

          <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
            {activeCode && (
              <button type="button" className="ops-btn sm primary" onClick={handleCopyCode}>
                {copied ? <Check size={14} /> : <Copy size={14} />}
                <span>{copied ? "已复制 GI2 记忆码" : "复制 GI2 救档码"}</span>
              </button>
            )}
            {parsed?.ok && (
              <button type="button" className="ops-btn sm" onClick={handleDownloadArchive}>
                <Download size={14} />
                <span>导出 .gi-save.json</span>
              </button>
            )}
            <button type="button" className="ops-btn sm" onClick={onClose} aria-label="关闭">
              <X size={15} />
            </button>
          </div>
        </header>

        <div className="drawer-body">
          {loading && <div className="empty-state">正在读取云存档与事件记录…</div>}
          {error && <div className="ops-error-banner">{error}</div>}

          {!loading && !error && (
            <>
              <div className="subtabs">
                <button
                  type="button"
                  className={`ops-tab${subTab === "workbench" ? " active" : ""}`}
                  onClick={() => setSubTab("workbench")}
                >
                  <Sparkles size={14} />
                  <span>Book! 工作台与资产</span>
                </button>
                <button
                  type="button"
                  className={`ops-tab${subTab === "dex" ? " active" : ""}`}
                  onClick={() => setSubTab("dex")}
                >
                  <Layers size={14} />
                  <span>图鉴矩阵 ({parsed?.ownedCardIds?.size ?? 0}/166)</span>
                </button>
                {!manualCode && (
                  <button
                    type="button"
                    className={`ops-tab${subTab === "diff" ? " active" : ""}`}
                    onClick={() => setSubTab("diff")}
                  >
                    <GitCompare size={14} />
                    <span>历史快照 Diff ({snapshots.length})</span>
                  </button>
                )}
                {!manualCode && (
                  <button
                    type="button"
                    className={`ops-tab${subTab === "timeline" ? " active" : ""}`}
                    onClick={() => setSubTab("timeline")}
                  >
                    <Activity size={14} />
                    <span>行为时间轴 ({detail?.events?.length ?? 0})</span>
                  </button>
                )}
                <button
                  type="button"
                  className={`ops-tab${subTab === "raw" ? " active" : ""}`}
                  onClick={() => setSubTab("raw")}
                >
                  <Code2 size={14} />
                  <span>原始记忆码 & JSON</span>
                </button>
              </div>

              {subTab === "workbench" && (
                <>
                  {!parsed.ok ? (
                    <div className="ops-info-banner">
                      当前档案暂无可解码的云端记忆码（{parsed.error}）。下方可切换「行为时间轴」查看其事件轨迹。
                    </div>
                  ) : (
                    <>
                      <div className="kpi-grid">
                        <div className="kpi-card accent">
                          <span className="kpi-label">当前金币</span>
                          <span className="kpi-value num">{fmtNum(parsed.profile?.coins)}</span>
                          <span className="kpi-sub">奇运 {parsed.profile?.luck ?? 0} / 100</span>
                        </div>
                        <div className="kpi-card">
                          <span className="kpi-label">图鉴进度</span>
                          <span className="kpi-value num">{parsed.ownedCardIds.size} / 166</span>
                          <span className="kpi-sub">
                            异画 {parsed.altCardIds.size} · 立体 {stereoSet.size}
                          </span>
                        </div>
                        <div className="kpi-card">
                          <span className="kpi-label">付费开包数</span>
                          <span className="kpi-value num">
                            {fmtNum(parsed.decoded?.progress?.paidPacksCount ?? player?.paid_packs_count)}
                          </span>
                          <span className="kpi-sub">
                            已解锁卡包 {book?.unlockedPacks?.length ?? 0} 种 · 教学 {book?.tutorial?.done ? "已完成" : (book?.tutorial?.step || "—")}
                          </span>
                        </div>
                        {bookEval && (
                          <div className="kpi-card ok">
                            <span className="kpi-label">实时开库模拟收益</span>
                            <span className="kpi-value num">{fmtNum(bookEval.harvestPreview?.total)}</span>
                            <span className="kpi-sub">
                              底金 {fmtNum(bookEval.harvestPreview?.base)} × 倍率 {bookEval.harvestPreview?.multiplier ?? 1}
                            </span>
                          </div>
                        )}
                      </div>

                      {bookEval && (
                        <div className="panel">
                          <div className="panel-head">
                            <h3>
                              Book! 出战卡组 ({bookEval.cardCount} 张 · 占用 {bookEval.usedSlots}/{bookEval.maxCapacity} 页)
                            </h3>
                            <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                              {bookEval.overCapacity && <span className="pill danger">超出页数上限</span>}
                              <span className="pill blue num">折扣 {bookEval.discountPct}%</span>
                              <span className="pill num">异画倍率 ×{bookEval.altMult}</span>
                              <span className="pill num">金库增速 ×{bookEval.vaultSpeed}</span>
                              <span className="pill num">奇运保底 {bookEval.luckFloor}</span>
                            </div>
                          </div>

                          {bookEval.slots.length === 0 ? (
                            <div className="empty-state">Book! 当前未放置卡牌</div>
                          ) : (
                            <div className="deck-strip">
                              {bookEval.slots.map((slot, idx) => {
                                const meta = CATALOG_BY_ID.get(String(slot.cardId));
                                const affixes = Array.isArray(slot.affixes) ? slot.affixes : [];
                                return (
                                  <div
                                    key={`${slot.cardId}-${idx}`}
                                    className={`deck-card${slot.overflow ? " overflow" : ""}`}
                                  >
                                    <div className="deck-card-head">
                                      <span>
                                        #{meta?.number || slot.cardId} {meta?.name || slot.cardId}
                                      </span>
                                      <span className={`rar-tag rar-${meta?.rank || "D"}`}>
                                        {meta?.rank || "—"}
                                      </span>
                                    </div>
                                    <div style={{ fontSize: 11.5, color: "var(--text-dim)" }}>
                                      占 {slot.pageCost ?? 1} 页
                                      {slot.growth ? ` · Lv.${slot.growth.level} (${slot.growth.exp}/${slot.growth.nextExp})` : ""}
                                      {slot.overflow ? " · 溢出失效" : ""}
                                    </div>
                                    {affixes.length > 0 && (
                                      <div style={{ display: "flex", gap: 4, flexWrap: "wrap" }}>
                                        {affixes.map((af, ai) => (
                                          <span key={ai} className="pill">
                                            {af.name || af.id} {af.rank}
                                          </span>
                                        ))}
                                      </div>
                                    )}
                                  </div>
                                );
                              })}
                            </div>
                          )}
                        </div>
                      )}

                      <div className="grid-2">
                        <div className="panel">
                          <div className="panel-head">
                            <h3>赠包券与已解锁卡包</h3>
                          </div>
                          <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginBottom: 10 }}>
                            {(book?.unlockedPacks || []).map((pid) => (
                              <span key={pid} className="pill blue mono">{pid}</span>
                            ))}
                          </div>
                          {vouchers.length > 0 ? (
                            <div className="breakdown-list">
                              {vouchers.map(([pid, count]) => (
                                <div key={pid} className="breakdown-row">
                                  <span className="mono">{pid}</span>
                                  <span className="pill accent num">×{count}</span>
                                </div>
                              ))}
                            </div>
                          ) : (
                            <div className="panel-sub">当前无未使用的免费卡包券</div>
                          )}
                        </div>

                        <div className="panel">
                          <div className="panel-head">
                            <h3>大地图、试炼与剧情状态</h3>
                          </div>
                          <div className="breakdown-list">
                            <div className="breakdown-row">
                              <span>主线剧情完成数</span>
                              <span className="num">{book?.eventGauge?.completedMainStoryIds?.length ?? 0}</span>
                            </div>
                            <div className="breakdown-row">
                              <span>大地图已解锁地点</span>
                              <span className="num">{book?.islandMap?.unlockedSites?.length ?? 0}</span>
                            </div>
                            <div className="breakdown-row">
                              <span>猜拳大会最高关卡 / 冠军次数</span>
                              <span className="num">
                                Stage {book?.islandMap?.rps?.clearedStage ?? 0} · {book?.islandMap?.rps?.championships ?? 0} 冠
                              </span>
                            </div>
                            <div className="breakdown-row">
                              <span>指定试炼已通关数</span>
                              <span className="num">
                                {Object.values(book?.designatedTrials?.records || {}).filter((r) => Number(r?.clearedStage || 0) > 0).length} / 12
                              </span>
                            </div>
                            <div className="breakdown-row">
                              <span>GM 隐藏卡解锁数</span>
                              <span className="num">{book?.gmUnlocked?.length ?? 0}</span>
                            </div>
                          </div>
                        </div>
                      </div>
                    </>
                  )}
                </>
              )}

              {subTab === "dex" && (
                <div className="panel">
                  <div className="filter-bar">
                    <input
                      className="ops-input"
                      placeholder="搜卡号 / 卡名 / 稀有度…"
                      value={dexQuery}
                      onChange={(e) => setDexQuery(e.target.value)}
                    />
                    <select className="ops-select" value={dexFilter} onChange={(e) => setDexFilter(e.target.value)}>
                      <option value="owned">已持有 ({parsed?.ownedCardIds?.size ?? 0})</option>
                      <option value="all">全部 166 张</option>
                      <option value="missing">未持有 ({166 - (parsed?.ownedCardIds?.size ?? 0)})</option>
                      <option value="alt">已获全幅异画 ({parsed?.altCardIds?.size ?? 0})</option>
                      <option value="stereo">已解锁立体全幅 ({stereoSet.size})</option>
                    </select>
                  </div>
                  <div className="dex-grid">
                    {dexItems.map((it) => (
                      <div
                        key={it.id}
                        className={`dex-cell${it.total === 0 ? " missing" : ""}${it.alt > 0 ? " has-alt" : ""}${it.stereo ? " has-stereo" : ""}`}
                      >
                        <div style={{ display: "flex", justifyContent: "space-between", gap: 4 }}>
                          <span className="mono">#{it.card.number || it.id}</span>
                          <span className={`rar-${it.card.rank || "D"}`} style={{ fontWeight: 700 }}>
                            {it.card.rank}
                          </span>
                        </div>
                        <div style={{ fontWeight: 600, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                          {it.card.name}
                        </div>
                        <div className="num" style={{ color: "var(--text-dim)", fontSize: 11 }}>
                          普 {it.normal} · 异 {it.alt}
                          {it.stereo ? " · 立体" : ""}
                          {it.exp > 0 ? ` · EXP ${it.exp}` : ""}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {subTab === "diff" && (
                <div className="panel">
                  {snapshots.length < 2 ? (
                    <div className="empty-state">
                      当前存档仅有 {snapshots.length} 份历史快照，至少需要 2 份快照才能对比 revision 差异。
                    </div>
                  ) : (
                    <>
                      <div className="filter-bar">
                        <label style={{ color: "var(--text-dim)" }}>较早快照</label>
                        <select
                          className="ops-select"
                          value={diffOlderIdx}
                          onChange={(e) => setDiffOlderIdx(Number(e.target.value))}
                        >
                          {snapshots.map((s, idx) => (
                            <option key={s.id} value={idx}>
                              rev #{s.revision} ({s.trigger_reason}) · {fmtTime(s.created_at)}
                            </option>
                          ))}
                        </select>
                        <label style={{ color: "var(--text-dim)" }}>较新快照</label>
                        <select
                          className="ops-select"
                          value={diffNewerIdx}
                          onChange={(e) => setDiffNewerIdx(Number(e.target.value))}
                        >
                          {snapshots.map((s, idx) => (
                            <option key={s.id} value={idx}>
                              rev #{s.revision} ({s.trigger_reason}) · {fmtTime(s.created_at)}
                            </option>
                          ))}
                        </select>
                      </div>

                      {diffResult?.result?.ok ? (
                        <div className="diff-grid">
                          <div className="kpi-grid">
                            <div className="kpi-card">
                              <span className="kpi-label">金币变化</span>
                              <span className={`kpi-value num ${diffResult.result.coinsDelta >= 0 ? "diff-added" : "diff-removed"}`}>
                                {diffResult.result.coinsDelta >= 0 ? "+" : ""}{fmtNum(diffResult.result.coinsDelta)}
                              </span>
                              <span className="kpi-sub">
                                {fmtNum(diffResult.result.coinsBefore)} → {fmtNum(diffResult.result.coinsAfter)}
                              </span>
                            </div>
                            <div className="kpi-card">
                              <span className="kpi-label">图鉴新增</span>
                              <span className="kpi-value num">
                                {diffResult.result.uniqueDelta >= 0 ? "+" : ""}{diffResult.result.uniqueDelta}
                              </span>
                              <span className="kpi-sub">异画 {diffResult.result.altDelta >= 0 ? "+" : ""}{diffResult.result.altDelta}</span>
                            </div>
                            <div className="kpi-card">
                              <span className="kpi-label">奇运变化</span>
                              <span className="kpi-value num">
                                {diffResult.result.luckDelta >= 0 ? "+" : ""}{diffResult.result.luckDelta}
                              </span>
                            </div>
                          </div>

                          {(diffResult.result.deckAdded.length > 0 || diffResult.result.deckRemoved.length > 0) && (
                            <div className="breakdown-row">
                              <span>Book! 卡组变更</span>
                              <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                                {diffResult.result.deckAdded.map((id) => (
                                  <span key={`add-${id}`} className="pill ok">+{id} {CATALOG_BY_ID.get(id)?.name || ""}</span>
                                ))}
                                {diffResult.result.deckRemoved.map((id) => (
                                  <span key={`rem-${id}`} className="pill danger">-{id} {CATALOG_BY_ID.get(id)?.name || ""}</span>
                                ))}
                              </div>
                            </div>
                          )}

                          {diffResult.result.newlyUnlockedPacks.length > 0 && (
                            <div className="breakdown-row">
                              <span>新解锁卡包</span>
                              <span>{diffResult.result.newlyUnlockedPacks.join(", ")}</span>
                            </div>
                          )}

                          <div className="table-wrap">
                            <table className="ops-table">
                              <thead>
                                <tr>
                                  <th>卡牌</th>
                                  <th>版本</th>
                                  <th>之前</th>
                                  <th>之后</th>
                                  <th>差值</th>
                                </tr>
                              </thead>
                              <tbody>
                                {diffResult.result.cardChanges.length === 0 ? (
                                  <tr>
                                    <td colSpan={5} style={{ textAlign: "center", color: "var(--text-muted)" }}>
                                      两次快照之间藏卡数量无变化
                                    </td>
                                  </tr>
                                ) : (
                                  diffResult.result.cardChanges.map((ch) => (
                                    <tr key={ch.key}>
                                      <td>
                                        <span className={`rar-${ch.rank}`} style={{ fontWeight: 700, marginRight: 6 }}>{ch.rank}</span>
                                        #{ch.cardId} {ch.name}
                                      </td>
                                      <td>{ch.variant === "alt" ? "全幅异画" : "通常版"}</td>
                                      <td className="num">{ch.prev}</td>
                                      <td className="num">{ch.next}</td>
                                      <td className={`num ${ch.delta > 0 ? "diff-added" : "diff-removed"}`}>
                                        {ch.delta > 0 ? `+${ch.delta}` : ch.delta}
                                      </td>
                                    </tr>
                                  ))
                                )}
                              </tbody>
                            </table>
                          </div>
                        </div>
                      ) : (
                        <div className="ops-error-banner">{diffResult?.result?.error || "Diff 计算失败"}</div>
                      )}
                    </>
                  )}
                </div>
              )}

              {subTab === "timeline" && (
                <div className="panel">
                  <div className="filter-bar">
                    <select
                      className="ops-select"
                      value={eventTypeFilter}
                      onChange={(e) => setEventTypeFilter(e.target.value)}
                    >
                      <option value="all">全部事件 ({detail?.events?.length ?? 0})</option>
                      <option value="pack">拆包 (pack)</option>
                      <option value="book">Book! 工作台 (book)</option>
                      <option value="adventure">冒险玩法 (adventure)</option>
                      <option value="save">存档操作 (save)</option>
                      <option value="storage">存储健康 (storage)</option>
                      <option value="error">错误异常 (error)</option>
                      <option value="page">页面访问 (page)</option>
                      <option value="session">会话 (session)</option>
                    </select>
                  </div>
                  <div className="table-wrap">
                    <table className="ops-table">
                      <thead>
                        <tr>
                          <th>时间</th>
                          <th>类型</th>
                          <th>动作</th>
                          <th>详情</th>
                        </tr>
                      </thead>
                      <tbody>
                        {filteredEvents.length === 0 ? (
                          <tr>
                            <td colSpan={4} style={{ textAlign: "center", color: "var(--text-muted)" }}>
                              暂无匹配事件
                            </td>
                          </tr>
                        ) : (
                          filteredEvents.map((ev) => (
                            <tr key={ev.id}>
                              <td className="mono num">{fmtTime(ev.server_ts)}</td>
                              <td>
                                <span
                                  className={`pill ${
                                    ev.event_type === "error"
                                      ? "danger"
                                      : ev.event_type === "storage"
                                        ? "warn"
                                        : ev.event_type === "pack"
                                          ? "accent"
                                          : "blue"
                                  }`}
                                >
                                  {ev.event_type}
                                </span>
                              </td>
                              <td className="mono">{ev.action_name}</td>
                              <td className="mono" style={{ maxWidth: 420, whiteSpace: "normal", wordBreak: "break-all", color: "var(--text-dim)" }}>
                                {ev.data ? JSON.stringify(ev.data) : "—"}
                              </td>
                            </tr>
                          ))
                        )}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}

              {subTab === "raw" && (
                <div className="grid-2" style={{ gridTemplateColumns: "1fr" }}>
                  <div className="panel">
                    <div className="panel-head">
                      <h3>完整无损记忆码 ({activeCode.length} 字符)</h3>
                      <button type="button" className="ops-btn sm" onClick={handleCopyCode}>
                        {copied ? <Check size={13} /> : <Copy size={13} />}
                        <span>{copied ? "已复制" : "复制"}</span>
                      </button>
                    </div>
                    <div className="code-box">{activeCode || "无云端记忆码"}</div>
                  </div>
                  {parsed?.ok && (
                    <div className="panel">
                      <div className="panel-head">
                        <h3>解码状态 JSON 树</h3>
                        <input
                          className="ops-input"
                          style={{ width: 240 }}
                          placeholder="按关键字过滤字段…"
                          value={jsonSearch}
                          onChange={(e) => setJsonSearch(e.target.value)}
                        />
                      </div>
                      <div className="code-box">{rawJsonText}</div>
                    </div>
                  )}
                </div>
              )}
            </>
          )}
        </div>
      </aside>
    </div>
  );
}
