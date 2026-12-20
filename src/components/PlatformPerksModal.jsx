import React, { useEffect, useState } from "react";
import { Bot, Check, ChevronRight, Gift, PackageOpen, Play, RefreshCw, Send, Sparkles, Trophy, Zap } from "lucide-react";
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

const AI_QUICK_PROMPTS = [
  "根据我现在的收藏进度，下一步优先拆哪种卡包最划算？",
  "Book! 工作台怎么搭配产出秘宝和增幅卡最稳？",
  "立体全幅包和指定卡试炼怎么最快解锁？",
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

function formatLlmError(error, t) {
  const code = error?.llmCode;
  switch (code) {
    case "not_login":
      return t("请先登录 B站账号后再向玛莎多拉店长提问。");
    case "no_credential":
      return t("作者暂未为本 Toy 开启 AI 接口配置。");
    case "rate_limited":
    case "up_quota_exceeded":
      return error?.message || t("提问次数已达上限，请稍后再试。");
    case "content_rejected":
      return t("输入内容未通过安全检测，请换个与游戏玩法相关的问法。");
    default:
      return error?.message || t("AI 店长暂时忙碌，请稍后再试。");
  }
}

export default function PlatformPerksModal({
  initialTab = "perks",
  playerContextSummary = "",
  onClaimOffer,
  onOpenVoucher,
  onClose,
}) {
  const { t } = useI18n();
  const platform = usePlatform();
  const capabilities = useCapabilities();
  const allowFreeText = (typeof __GI_TOY_BUILD__ === "undefined" || !__GI_TOY_BUILD__) && capabilities.allowFreeText;
  const offerStates = useEntitlementStates();

  const showPerksTab = offerStates.length > 0;
  const showRankTab = Boolean(capabilities.leaderboard && platform?.leaderboard);
  const showAiTab = Boolean(capabilities.aiChat && platform?.ai);
  const [tab, setTab] = useState(
    initialTab === "rank" && showRankTab
      ? "rank"
      : initialTab === "ai" && showAiTab
        ? "ai"
        : showPerksTab
          ? "perks"
          : showRankTab
            ? "rank"
            : "ai",
  );
  const [busyId, setBusyId] = useState(null);
  const [refreshing, setRefreshing] = useState(false);
  const [feedback, setFeedback] = useState("");

  // Leaderboard tab state
  const [metric, setMetric] = useState("collection");
  const [period, setPeriod] = useState("all");
  const [boardLoading, setBoardLoading] = useState(false);
  const [boardData, setBoardData] = useState({ total: null, list: [] });
  const [myRank, setMyRank] = useState(null);
  const [boardError, setBoardError] = useState("");

  // AI Shopkeeper chat state (backed by toy.llmChat)
  const [aiMessages, setAiMessages] = useState([
    {
      role: "assistant",
      content: "欢迎光临玛莎多拉魔法商店！我是你的卡组与攻略顾问，有关卡包策略、Book! 连携、风险骰子或念对决的问题都可以直接问我。",
    },
  ]);
  const [aiInput, setAiInput] = useState("");
  const [aiSending, setAiSending] = useState(false);
  const [aiError, setAiError] = useState("");
  const [aiHidden, setAiHidden] = useState(false);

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
    setFeedback("");
    try {
      await platform.entitlements.refresh();
      setFeedback("");
    } finally {
      setRefreshing(false);
    }
  }

  function handleAction(offerId) {
    if (!platform?.entitlements) return;
    playClick();
    setFeedback("");
    // Must stay synchronous inside click gesture so openChargePanel / navigate are never blocked!
    platform.entitlements.triggerAction(offerId).then((res) => {
      if (!res?.launched && res?.error) {
        setFeedback(res.error);
      }
    });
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

  async function handleSendAi(promptOverride = null) {
    if (!allowFreeText && !AI_QUICK_PROMPTS.includes(promptOverride)) return;
    const text = String(promptOverride ?? (allowFreeText ? aiInput : "")).trim();
    if (!text || aiSending || !platform?.ai) return;
    playClick();
    setAiError("");
    const nextHistory = [...aiMessages, { role: "user", content: text }].slice(-10);
    setAiMessages(nextHistory);
    if (allowFreeText && promptOverride == null) setAiInput("");
    setAiSending(true);
    try {
      const systemPrompt = [
        "你是《贪婪之岛 · 玛莎多拉魔法商店》同人集卡游戏的友善店长顾问。",
        "规则约束：只使用简短清晰的中文回答游戏玩法、卡组连携与集卡建议；严禁输出任何违法违规、敏感、站外引流链接或与游戏无关的内容；回复控制在 180 字以内。",
        playerContextSummary ? `当前玩家概况：${playerContextSummary}` : "",
      ]
        .filter(Boolean)
        .join("\n");
      const reply = await platform.ai.chat({
        messages: [{ role: "system", content: systemPrompt }, ...nextHistory],
        maxTokens: 384,
        temperature: 0.7,
      });
      setAiMessages((prev) => [
        ...prev,
        {
          role: "assistant",
          content: reply.content + (reply.finishReason === "length" ? "…" : ""),
        },
      ]);
    } catch (err) {
      if (err?.llmCode === "no_credential") setAiHidden(true);
      setAiError(formatLlmError(err, t));
    } finally {
      setAiSending(false);
    }
  }

  const visibleTabsCount = (showPerksTab ? 1 : 0) + (showRankTab ? 1 : 0) + (showAiTab && !aiHidden ? 1 : 0);

  return (
    <Dialog
      title={
        tab === "rank"
          ? t("猎人协会 · 全服排行榜")
          : tab === "ai"
            ? t("玛莎多拉 · AI 店长顾问")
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
            {showAiTab && !aiHidden && (
              <button
                type="button"
                role="tab"
                aria-selected={tab === "ai"}
                className={"gi-perks-tab" + (tab === "ai" ? " is-active" : "")}
                onClick={() => { playClick(); setTab("ai"); }}
              >
                <Bot size={15} />
                <span>{t("AI 店长")}</span>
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
                const available = Object.entries(remainingVouchers ?? {}).find(([, n]) => n > 0);
                const finished = status === "claimed" && !available;
                const pending = !available && !finished && offer.condition.kind === "pending";
                const loading = !pending && (Boolean(busyId) || status === "checking");
                const action = available
                  ? t("拆开赠包（余{n}）", { n: available[1] })
                  : canClaim ? t("立即领取") : finished ? t("已领取") : offer.ctaLabel;
                const activate = () => {
                  if (available) return handleOpenVoucher(available[0]);
                  if (canClaim) return handleClaim(state);
                  if (state.canTriggerCta) handleAction(offer.id);
                };
                return (
                  <button key={offer.id} type="button" data-offer={offer.id}
                    className={"gi-gift-banner" + (charge ? " is-charge" : "") + (pending ? " is-pending" : "")}
                    disabled={loading || finished || pending} onClick={activate}
                    aria-label={offer.title + " · " + action}>
                    <span className="gi-gift-art" aria-hidden="true">
                      {offer.bannerArt && !charge && <img src={offer.bannerArt} alt="" />}
                      {offer.bannerArt && !charge && <img src={offer.bannerArt} alt="" />}
                      {offer.bannerArt && <img src={offer.bannerArt} alt="" />}
                      <Sparkles strokeWidth={2.6} />
                    </span>
                    <span className="gi-gift-copy">
                      <span className="gi-gift-title">
                        {charge ? <Zap size={15} fill="currentColor" /> : <Play size={13} fill="currentColor" />}
                        {offer.title}
                      </span>
                      <strong>{offer.rewards.map(formatRewardLine).join(" + ")}</strong>
                      <span className="gi-gift-desc">{offer.subtitle}</span>
                      <span className="gi-gift-cta">
                        {available ? <PackageOpen size={15} /> : canClaim ? <Gift size={15} /> : null}
                        {loading ? t("请稍候…") : action}
                        {finished ? <Check size={15} /> : !pending && <ChevronRight size={15} strokeWidth={3} />}
                      </span>
                    </span>
                    <span className="gi-gift-status">
                      {available ? t("已入袋，可直接拆开") : canClaim ? t("已达成，点击领取") :
                        status === "unavailable" ? t("请在哔哩哔哩内查看资格") : detail}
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

        {tab === "ai" && showAiTab && !aiHidden && (
          <div className="gi-ai-body">
            <div className="gi-ai-quick">
              {AI_QUICK_PROMPTS.map((q) => (
                <button
                  key={q}
                  type="button"
                  className="gi-ai-chip"
                  disabled={aiSending}
                  onClick={() => void handleSendAi(q)}
                >
                  {q}
                </button>
              ))}
            </div>

            <div className="gi-ai-log" role="log" aria-live="polite">
              {aiMessages.map((m, idx) => (
                <div key={idx} className={"gi-ai-msg is-" + m.role}>
                  <span className="gi-ai-role">{m.role === "assistant" ? t("玛莎多拉店长") : t("我")}</span>
                  <p>{m.content}</p>
                </div>
              ))}
              {aiSending && (
                <div className="gi-ai-msg is-assistant is-pending">
                  <span className="gi-ai-role">{t("玛莎多拉店长")}</span>
                  <p>{t("正在翻阅卡册构思建议…")}</p>
                </div>
              )}
            </div>

            {aiError && <p className="gi-perks-feedback" role="alert">{aiError}</p>}

            {allowFreeText && <form
              className="gi-ai-form"
              onSubmit={(e) => {
                e.preventDefault();
                void handleSendAi();
              }}
            >
              <input
                type="text"
                value={aiInput}
                maxLength={240}
                disabled={aiSending}
                placeholder={t("问问店长：卡组连携、试炼攻略或开包建议…")}
                onChange={(e) => setAiInput(e.target.value)}
              />
              <button type="submit" className="gold-btn gi-ai-send" disabled={aiSending || !aiInput.trim()}>
                <Send size={14} />
                <span>{t("发送")}</span>
              </button>
            </form>}
          </div>
        )}
      </div>
    </Dialog>
  );
}
