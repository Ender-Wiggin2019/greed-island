import React, { useEffect, useMemo, useState } from "react";
import { Award, BookOpen, Check, ChevronRight, Coins, Crosshair, Gift, PackageOpen, Play, RefreshCw, Sparkles, Star, Trophy, UserPlus, UserRound, Zap } from "lucide-react";
import { REGULAR_COLLECTION_TOTAL } from "@gi/runtime-contract";
import { useCapabilities, useEntitlementStates, usePlatform } from "@gi/runtime-contract/react";
import Dialog from "./Dialog";
import { Coin } from "./Coin";
import { series } from "../game";
import { playClick } from "../utils/sound";
import { useI18n } from "../i18n/react.jsx";
import "../styles/platform-perks.css";

const BOARD_TABS = [
  {
    key: "collection",
    label: "卡牌收集",
    caption: `已收录的常规图鉴卡数（上限 ${REGULAR_COLLECTION_TOTAL} 张）`,
    unit: "张",
  },
  {
    key: "hunterStar",
    label: "猎人星级",
    caption: "图鉴、异画立体、SS 词条与 GM 卡综合",
    unit: "分",
  },
  {
    key: "bounty",
    label: "悬赏榜",
    caption: "正式实战、首领印记、悬赏令与试炼战绩",
    unit: "赏金",
  },
  {
    key: "wealth",
    label: "财力榜",
    caption: "工作台、金币与卡包资产，含早期综合记录",
    unit: "金币",
  },
];

function BoardIcon({ metric, size = 13 }) {
  if (metric === "collection") return <BookOpen size={size} aria-hidden="true" />;
  if (metric === "hunterStar") return <Star size={size} aria-hidden="true" />;
  if (metric === "bounty") return <Crosshair size={size} aria-hidden="true" />;
  return <Coins size={size} aria-hidden="true" />;
}

function formatScoreNode(metric, rawScore, t) {
  const n = Math.max(0, Number(rawScore) || 0);
  if (metric === "collection") {
    return (
      <>
        <span>{n.toLocaleString("zh-CN")}</span>
        <small>/ {REGULAR_COLLECTION_TOTAL}</small>
      </>
    );
  }
  if (metric === "wealth") {
    return (
      <>
        <Coin size="xs" />
        <span>{n.toLocaleString("zh-CN")}</span>
      </>
    );
  }
  if (metric === "bounty") {
    return (
      <>
        <span>{n.toLocaleString("zh-CN")}</span>
        <small>{t("赏金")}</small>
      </>
    );
  }
  return (
    <>
      <span>{n.toLocaleString("zh-CN")}</span>
      <small>{t("分")}</small>
    </>
  );
}

function RankHistory({ metric, records, t }) {
  if (!records?.length) return null;
  const wealth = metric === "wealth";
  return (
    <details className="gi-rank-history">
      <summary>
        {wealth ? t("另存的财力记录（{n} 条）", { n: records.length })
          : t("旧版记录（{n} 条，未参与排名）", { n: records.length })}
      </summary>
      {wealth && <p>{t("这段记录来自另一张榜，可能有同名玩家，单独保留。")}</p>}
      <ul>
        {records.map((entry) => (
          <li key={entry.rank}>
            <span className="gi-rank-name">{entry.nickname || t("无名猎人")}</span>
            <span className="gi-rank-score">
              {wealth ? formatScoreNode(metric, entry.score, t)
                : t("旧版数值 {n}", { n: entry.score.toLocaleString("zh-CN") })}
            </span>
          </li>
        ))}
      </ul>
    </details>
  );
}

function hunterStarTier(score) {
  const n = Math.max(0, Number(score) || 0);
  if (n >= 5500) return { label: "十二支", stars: 3, kind: "zodiac" };
  if (n >= 3500) return { label: "三星猎人", stars: 3, kind: "star3" };
  if (n >= 2000) return { label: "二星猎人", stars: 2, kind: "star2" };
  if (n >= 900) return { label: "一星猎人", stars: 1, kind: "star1" };
  if (n >= 300) return { label: "职业猎人", stars: 0, kind: "pro" };
  return { label: "见习猎人", stars: 0, kind: "rookie" };
}

function RankAvatar({ src, nickname }) {
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    setFailed(false);
  }, [src]);
  const cleanSrc = typeof src === "string" ? src.trim() : "";
  const initial = (typeof nickname === "string" && nickname.trim() ? nickname.trim()[0] : "").toUpperCase();
  if (cleanSrc && !failed) {
    return (
      <span className="gi-rank-avatar">
        <img
          src={cleanSrc}
          alt=""
          loading="lazy"
          decoding="async"
          referrerPolicy="no-referrer"
          onError={() => setFailed(true)}
        />
      </span>
    );
  }
  return (
    <span className="gi-rank-avatar is-fallback" aria-hidden="true">
      {initial || <UserRound size={15} />}
    </span>
  );
}

function HunterStarBadge({ score }) {
  const tier = hunterStarTier(score);
  return (
    <span className={`gi-star-badge is-${tier.kind}`}>
      {tier.kind === "zodiac" ? (
        <Award size={11} aria-hidden="true" />
      ) : tier.stars > 0 ? (
        <span className="gi-star-icons" aria-hidden="true">
          {Array.from({ length: tier.stars }, (_, i) => (
            <Star key={i} size={10} fill="currentColor" strokeWidth={2.2} />
          ))}
        </span>
      ) : null}
      <span>{tier.label}</span>
    </span>
  );
}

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
  myNickname = "",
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

  // Leaderboard tab state (restrained 4-board Easter egg inside Gift modal, cached per key to prevent flicker)
  const [metric, setMetric] = useState("collection");
  const [period, setPeriod] = useState("all");
  const [boards, setBoards] = useState({});
  const [boardFetching, setBoardFetching] = useState(false);
  const [errorKey, setErrorKey] = useState("");
  const activeKey = `${metric}:${period}`;
  const boardState = boards[activeKey];
  const boardError = errorKey === activeKey;
  const isSwapping = boardFetching && !boardState;
  const boardData = boardState?.data ?? { total: null, list: [] };
  const myRank = boardState?.mine;
  const activeBoard = BOARD_TABS.find((b) => b.key === metric) || BOARD_TABS[0];
  const myPercentile = useMemo(() => {
    const total = boardData.rankedTotal;
    if (!myRank?.ranked || !total || total < 5 || myRank.rank <= 0 || myRank.rank > total) return null;
    return Math.floor(((total - myRank.rank) * 100) / total);
  }, [boardData.rankedTotal, myRank]);
  const gapToPrev = useMemo(() => {
    if (!myRank?.ranked || myRank.rank <= 1) return null;
    const prev = boardData.list.find((e) => e.rank === myRank.rank - 1);
    if (!prev) return null;
    const diff = Number(prev.score) - Number(myRank.score);
    return diff > 0 ? diff : null;
  }, [boardData.list, myRank]);

  useEffect(() => {
    if (tab === "perks" && platform?.entitlements) {
      void platform.entitlements.prefetch();
    }
  }, [platform, tab]);

  useEffect(() => {
    if (tab !== "rank" || !platform?.leaderboard) return;
    // Never render another metric or period under the selected heading.
    setErrorKey("");
    if (boardState && Date.now() - boardState.at < 20_000) {
      setBoardFetching(false);
      return;
    }
    let cancelled = false;
    setBoardFetching(true);
    Promise.all([
      platform.leaderboard.getBoard(metric, period, 50),
      platform.leaderboard.getMine(metric, period).catch(() => null),
    ])
      .then(([data, mine]) => {
        if (cancelled) return;
        const entry = { data, mine, at: Date.now() };
        setBoards((previous) => ({ ...previous, [activeKey]: entry }));
      })
      .catch(() => {
        if (!cancelled && !boardState) setErrorKey(activeKey);
      })
      .finally(() => {
        if (!cancelled) setBoardFetching(false);
      });
    return () => { cancelled = true; };
  }, [activeKey, boardState, metric, period, platform, tab]);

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
            <div className="gi-rank-pills" role="tablist" aria-label={t("排行榜分类")}>
              {BOARD_TABS.map((b) => (
                <button
                  key={b.key}
                  type="button"
                  role="tab"
                  aria-selected={metric === b.key}
                  className={"gi-rank-pill" + (metric === b.key ? " is-active" : "")}
                  onClick={() => {
                    if (metric === b.key) return;
                    playClick();
                    setMetric(b.key);
                  }}
                >
                  <BoardIcon metric={b.key} size={13} />
                  <span>{t(b.label)}</span>
                </button>
              ))}
            </div>

            <div className="gi-rank-subbar">
              <p className="gi-rank-caption">{t(activeBoard.caption)}</p>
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
                    onClick={() => {
                      if (period === p) return;
                      playClick();
                      setPeriod(p);
                    }}
                  >
                    {t(label)}
                  </button>
                ))}
              </div>
            </div>

            <div className={"gi-rank-mine" + (isSwapping ? " is-swapping" : "")}>
              <div className="gi-rank-mine-main">
                {!boardState ? (
                  <span className="gi-rank-mine-placeholder">{boardError ? t("暂时无法读取我的排名") : t("正在读取我的排名…")}</span>
                ) : myRank?.ranked ? (
                  <>
                    <span className="gi-rank-mine-pos">
                      {myRank.rank > 0 ? t("我的排名：第 {rank} 名", { rank: myRank.rank }) : t("我的成绩")}
                    </span>
                    <span className="gi-rank-mine-val">
                      {formatScoreNode(metric, myRank.score, t)}
                    </span>
                    {metric === "hunterStar" && <HunterStarBadge score={myRank.score} />}
                  </>
                ) : myRank?.historicalScore != null ? (
                  <span>{t("我的旧版记录 {n}（未参与排名）", { n: myRank.historicalScore.toLocaleString("zh-CN") })}</span>
                ) : (
                  <span>{t("暂未上榜（开包、实战或经营工作台后自动记录）")}</span>
                )}
              </div>
              <div className="gi-rank-mine-meta">
                {boardState && myPercentile != null && (
                  <span>{t("超越 {pct}% 猎人", { pct: myPercentile })}</span>
                )}
                {boardState && gapToPrev != null && (
                  <span>{t("距上一名差 {diff}", { diff: gapToPrev.toLocaleString("zh-CN") })}</span>
                )}
                {boardState && boardData.total != null ? (
                  <small>{t("{board} · 共 {n} 条记录", { board: t(activeBoard.label), n: boardData.total })}</small>
                ) : (
                  <small>{t(activeBoard.label)}</small>
                )}
              </div>
            </div>

            <div className={"gi-rank-stage" + (isSwapping ? " is-swapping" : "")} aria-busy={boardFetching || undefined}>
              <div className={"gi-rank-progress" + (boardFetching ? " is-active" : "")} aria-hidden="true" />
              <RankHistory key={activeKey} metric={metric} records={boardData.history} t={t} />
              {boardError ? (
                <p className="gi-rank-empty">{t("榜单暂时无法读取，请稍后重试。")}</p>
              ) : !boardState ? (
                <ol className="gi-rank-list is-skeleton" aria-hidden="true">
                  {[0, 1, 2, 3, 4].map((idx) => (
                    <li key={idx} className="gi-rank-skel-row">
                      <span className="gi-skel-bar is-pos" />
                      <span className="gi-skel-circle" />
                      <span className="gi-skel-bar is-name" />
                      <span className="gi-skel-bar is-score" />
                    </li>
                  ))}
                </ol>
              ) : boardData.list.length === 0 ? (
                <p className="gi-rank-empty">{boardData.total > 0 ? t("当前记录不足以确定名次。") : t("当前周期还没有猎人上榜，快来拿下第一名！")}</p>
              ) : (
                <ol className="gi-rank-list">
                  {boardData.list.map((entry) => {
                    const isMe = Boolean(
                      (myRank?.ranked && entry.rank === myRank.rank && Number(entry.score) === Number(myRank.score)) ||
                        (myNickname && entry.nickname === myNickname && myRank?.ranked && entry.rank === myRank.rank),
                    );
                    return (
                      <li
                        key={`${entry.rank}-${entry.nickname}`}
                        className={
                          (entry.rank <= 3 ? `is-top is-top-${entry.rank}` : "") +
                          (isMe ? " is-me" : "")
                        }
                      >
                        <span className="gi-rank-pos">#{entry.rank}</span>
                        <RankAvatar src={entry.avatar} nickname={entry.nickname} />
                        <div className="gi-rank-who">
                          <div className="gi-rank-who-top">
                            <span className="gi-rank-name">{entry.nickname || t("无名猎人")}</span>
                            {isMe && <em className="gi-rank-me-tag">{t("我")}</em>}
                          </div>
                          {metric === "hunterStar" && <HunterStarBadge score={entry.score} />}
                        </div>
                        <strong className="gi-rank-score">
                          {formatScoreNode(metric, entry.score, t)}
                        </strong>
                      </li>
                    );
                  })}
                </ol>
              )}
            </div>
          </div>
        )}

      </div>
    </Dialog>
  );
}
