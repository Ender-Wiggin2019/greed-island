import React, { useEffect, useState } from "react";
import { Check, ChevronRight, Gift, PackageOpen, Play, RefreshCw, Sparkles, Trophy, UserPlus, Zap } from "lucide-react";
import { useCapabilities, useEntitlementStates, usePlatform } from "@gi/runtime-contract/react";
import Dialog from "./Dialog";
import { series } from "../game";
import { playClick } from "../utils/sound";
import { useI18n } from "../i18n/react.jsx";
import "../styles/platform-perks.css";

const BOARD_TABS = [
  { key: "collection", label: "图鉴收集榜" },
  { key: "stereoAlt", label: "珍藏异画榜" },
  { key: "riskDiceStreak", label: "风险骰子连胜" },
  { key: "duelScore", label: "念对决高分" },
  { key: "achievements", label: "综合成就榜" },
];

function formatRewardLine(reward) {
  if (reward.label) return reward.label;
  if (reward.type === "platform_voucher" || reward.type === "free_packs") {
    const title = series[reward.packId]?.title || reward.packId;
    return `${title} × ${reward.count}`;
  }
  if (reward.type === "coins") return `${reward.amount} 金币`;
  if (reward.type === "cosmetic") return `限定外观：${reward.cosmeticId}`;
  return "";
}

export default function PlatformPerksModal({
  initialTab = "perks",
  onClaimOffer,
  onOpenVoucher,
  onClose,
}) {
  const { t } = useI18n();
  const platform = usePlatform();
  const capabilities = useCapabilities();
  const offerStates = useEntitlementStates();

  const showPerksTab = offerStates.length > 0;
  const showRankTab = Boolean(capabilities.leaderboard && platform?.leaderboard);
  const [tab, setTab] = useState(
    initialTab === "rank" && showRankTab
      ? "rank"
      : showPerksTab
        ? "perks"
        : "rank",
  );
  const [busyId, setBusyId] = useState(null);
  const [opening, setOpening] = useState({});
  const [actionHint, setActionHint] = useState(null);
  const [refreshing, setRefreshing] = useState(false);
  const [feedback, setFeedback] = useState("");

  // Leaderboard tab state
  const [metric, setMetric] = useState("collection");
  const [period, setPeriod] = useState("all");
  const [boardLoading, setBoardLoading] = useState(false);
  const [boardData, setBoardData] = useState({ total: null, list: [] });
  const [myRank, setMyRank] = useState(null);
  const [boardError, setBoardError] = useState("");

  useEffect(() => {
    if (tab === "perks" && platform?.entitlements) {
      void platform.entitlements.prefetch();
    }
  }, [platform, tab]);

  useEffect(() => {
    if (tab !== "rank" || !platform?.leaderboard) return;
    let alive = true;
    setBoardLoading(true);
    setBoardError("");
    Promise.all([
      platform.leaderboard.getBoard(metric, period, 50),
      platform.leaderboard.getMine(metric, period).catch(() => null),
    ])
      .then(([board, mine]) => {
        if (!alive) return;
        setBoardData(board);
        setMyRank(mine);
      })
      .catch(() => {
        if (!alive) return;
        setBoardError(t("榜单暂时无法读取，请稍后重试。"));
      })
      .finally(() => {
        if (alive) setBoardLoading(false);
      });
    return () => {
      alive = false;
    };
  }, [metric, period, platform, t, tab]);

  async function handleRefresh() {
    if (!platform?.entitlements || refreshing) return;
    playClick();
    setRefreshing(true);
    setActionHint(null);
    setFeedback("");
    try {
      await platform.entitlements.refresh();
      setFeedback("");
    } finally {
      setRefreshing(false);
    }
  }

  async function handleAction(offer) {
    if (!platform?.entitlements || opening[offer.id]) return;
    playClick();
    setFeedback("");
    setActionHint(null);
    setOpening((prev) => ({ ...prev, [offer.id]: true }));
    // Must stay synchronous inside click gesture so openChargePanel / navigate are never blocked!
    try {
      const res = await platform.entitlements.triggerAction(offer.id);
      if (!res?.launched) {
        setActionHint({ id: offer.id, text: res?.error || t("无法打开，请重试。") });
      } else if (offer.category === "charge") {
        setActionHint({ id: offer.id, text: t("已充电但未更新？请刷新资格。") });
      }
    } catch {
      setActionHint({ id: offer.id, text: t("无法打开，请在 B 站 App 内重试。") });
    } finally {
      setOpening((prev) => ({ ...prev, [offer.id]: false }));
    }
  }

  async function handleClaim(state) {
    if (busyId || !onClaimOffer) return;
    playClick();
    setBusyId(state.offer.id);
    setFeedback("");
    try {
      const res = await onClaimOffer(state.offer);
      if (res?.alreadyClaimed) {
        setFeedback(t("这份福利已经领取过了。"));
      } else if (res?.claimed) {
        setFeedback(t("福利已入袋，可立即拆开赠包！"));
      }
    } catch (err) {
      setFeedback(err?.message || t("领取失败，请稍后重试。"));
    } finally {
      setBusyId(null);
    }
  }

  async function handleOpenVoucher(packId) {
    if (busyId || !onOpenVoucher) return;
    playClick();
    setBusyId(`open:${packId}`);
    setFeedback("");
    try {
      await onOpenVoucher(packId);
      onClose?.();
    } catch (err) {
      setFeedback(err?.message || t("开包失败，请稍后重试。"));
    } finally {
      setBusyId(null);
    }
  }

  const visibleTabsCount = (showPerksTab ? 1 : 0) + (showRankTab ? 1 : 0);

  return (
    <Dialog
      title={
        tab === "rank"
          ? t("猎人协会 · 全服排行榜")
          : t("登岛福利")
      }
      wide
      className="gi-perks-dialog"
      onClose={onClose}
    >
      <div className="gi-perks-shell">
        {visibleTabsCount > 1 && (
          <div className="gi-perks-tabs" role="tablist">
            {showPerksTab && (
              <button
                type="button"
                role="tab"
                aria-selected={tab === "perks"}
                className={"gi-perks-tab" + (tab === "perks" ? " is-active" : "")}
                onClick={() => { playClick(); setTab("perks"); }}
              >
                <Gift size={15} />
                <span>{t("福利")}</span>
              </button>
            )}
            {showRankTab && (
              <button
                type="button"
                role="tab"
                aria-selected={tab === "rank"}
                className={"gi-perks-tab" + (tab === "rank" ? " is-active" : "")}
                onClick={() => { playClick(); setTab("rank"); }}
              >
                <Trophy size={15} />
                <span>{t("全服榜单")}</span>
              </button>
            )}
          </div>
        )}

        {tab === "perks" && (
          <div className="gi-perks-body">
            <div className="gi-perks-list">
              {offerStates.map((state) => {
                const { offer, status, detail, remainingVouchers, canClaim } = state;
                const charge = offer.category === "charge";
                const follow = offer.condition.kind === "bili_follow";
                // A fan of packs only when there is more than one inside.
                const single = charge || offer.rewards.every((reward) => reward.count === 1);
                const available = Object.entries(remainingVouchers ?? {}).find(([, n]) => n > 0);
                const finished = status === "claimed" && !available;
                const pending = !available && !finished && offer.condition.kind === "pending";
                // A background eligibility check must never block a user-initiated jump.
                const launching = opening[offer.id] && !available && !canClaim && !finished;
                const loading = !pending && (Boolean(busyId) || launching);
                const action = available
                  ? t("拆开赠包（余{n}）", { n: available[1] })
                  : canClaim ? t("立即领取") : finished ? t("已领取") : offer.ctaLabel;
                const activate = () => {
                  if (available) return handleOpenVoucher(available[0]);
                  if (canClaim) return handleClaim(state);
                  if (state.canTriggerCta) handleAction(offer);
                };
                return (
                  <button key={offer.id} type="button" data-offer={offer.id}
                    className={"gi-gift-banner" + (charge ? " is-charge" : "") + (follow ? " is-follow" : "") +
                      (single ? " is-single" : "") + (pending ? " is-pending" : "")}
                    disabled={loading || finished || pending} onClick={activate}
                    aria-label={offer.title + " · " + action}>
                    <span className="gi-gift-art" aria-hidden="true">
                      {offer.bannerArt && !single && <img src={offer.bannerArt} alt="" />}
                      {offer.bannerArt && !single && <img src={offer.bannerArt} alt="" />}
                      {offer.bannerArt && <img src={offer.bannerArt} alt="" />}
                      <Sparkles strokeWidth={2.6} />
                    </span>
                    <span className="gi-gift-copy">
                      <span className="gi-gift-title">
                        {charge ? <Zap size={15} fill="currentColor" />
                          : follow ? <UserPlus size={15} strokeWidth={3} />
                            : <Play size={13} fill="currentColor" />}
                        {offer.title}
                      </span>
                      <strong>{offer.rewards.map(formatRewardLine).join(" + ")}</strong>
                      <span className="gi-gift-desc">{offer.subtitle}</span>
                      <span className="gi-gift-cta">
                        {available ? <PackageOpen size={15} /> : canClaim ? <Gift size={15} /> : null}
                        {launching ? t("正在打开…") : loading ? t("处理中…") : action}
                        {finished ? <Check size={15} /> : !pending && <ChevronRight size={15} strokeWidth={3} />}
                      </span>
                    </span>
                    <span className="gi-gift-status" aria-live="polite">
                      {available ? t("已入袋，可直接拆开") : canClaim ? t("已达成，点击领取") :
                        !finished && actionHint?.id === offer.id ? actionHint.text : detail}
                    </span>
                  </button>
                );
              })}
            </div>
            <div className="gi-perks-toolbar">
              <p className="gi-perks-lead">{t("返回后自动检查，未更新时可手动刷新。")}</p>
              <button type="button" className="secondary gi-perks-refresh"
                disabled={refreshing || Boolean(busyId)} onClick={handleRefresh}>
                <RefreshCw size={14} className={refreshing ? "is-spin" : ""} />
                <span>{refreshing ? t("检测中…") : t("刷新资格")}</span>
              </button>
            </div>
            {feedback && <p className="gi-perks-feedback" role="status">{feedback}</p>}
          </div>
        )}

        {tab === "rank" && showRankTab && (
          <div className="gi-rank-body">
            <div className="gi-rank-controls">
              <div className="gi-rank-pills">
                {BOARD_TABS.map((b) => (
                  <button
                    key={b.key}
                    type="button"
                    className={"gi-rank-pill" + (metric === b.key ? " is-active" : "")}
                    onClick={() => { playClick(); setMetric(b.key); }}
                  >
                    {t(b.label)}
                  </button>
                ))}
              </div>
              <div className="gi-rank-periods">
                {[
                  ["all", "总榜"],
                  ["month", "月榜"],
                  ["week", "周榜"],
                  ["day", "日榜"],
                ].map(([p, label]) => (
                  <button
                    key={p}
                    type="button"
                    className={"gi-rank-period" + (period === p ? " is-active" : "")}
                    onClick={() => { playClick(); setPeriod(p); }}
                  >
                    {t(label)}
                  </button>
                ))}
              </div>
            </div>

            <div className="gi-rank-mine">
              {myRank?.ranked ? (
                <span>
                  {t("我的排名：第 {rank} 名 · {score} 分", { rank: myRank.rank, score: myRank.score })}
                </span>
              ) : (
                <span>{t("我的排名：暂未上榜（开包或达成挑战后自动上榜）")}</span>
              )}
              {boardData.total != null && (
                <small>{t("共 {n} 位猎人参与", { n: boardData.total })}</small>
              )}
            </div>

            {boardError ? (
              <p className="gi-perks-feedback">{boardError}</p>
            ) : boardLoading ? (
              <p className="gi-rank-empty">{t("正在读取猎人榜…")}</p>
            ) : boardData.list.length === 0 ? (
              <p className="gi-rank-empty">{t("当前周期还没有猎人上榜，快来拿下第一名！")}</p>
            ) : (
              <ol className="gi-rank-list">
                {boardData.list.map((entry) => (
                  <li key={`${entry.rank}-${entry.nickname}`} className={entry.rank <= 3 ? `is-top is-top-${entry.rank}` : ""}>
                    <span className="gi-rank-pos">#{entry.rank}</span>
                    <span className="gi-rank-name">{entry.nickname}</span>
                    <strong className="gi-rank-score">{entry.score}</strong>
                  </li>
                ))}
              </ol>
            )}
          </div>
        )}

      </div>
    </Dialog>
  );
}
