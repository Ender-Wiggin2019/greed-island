import React, { useEffect, useState } from "react";
import {
  CheckCircle2,
  Clock3,
  Coins,
  Gift,
  Sparkles,
  Wallet,
} from "lucide-react";
import Dialog from "./Dialog";
import { Coin } from "./Pack";
import { computePocketState, STARTER_CARD_ID, TORAEMON_POCKET } from "../game-rules";
import { basePagesFor } from "../book-engine";
import { levelValue } from "../domain/card-level-values.ts";
import {
  effectiveShortAccrualIntervalMs,
  evaluateActiveBuffs,
  evaluateWidgetViews,
} from "../domain/widgets-engine.ts";
import { thumbURL } from "../game";
import { useI18n } from "../i18n/react.jsx";
import { playClick } from "../utils/sound";
import "../styles/pocket.css";

export function formatPocketTime(ms) {
  const safe = Math.max(0, Math.ceil(Number(ms || 0) / 1000));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
}

export function getLivePocket(session, now, opts = {}) {
  const base = session?.pocket;
  const bookState = opts?.bookState || session?.bookState || null;
  if (bookState && Number(bookState.schemaVersion) >= 6) {
    try {
      const ownedSet = opts?.ownedCardIds instanceof Set ? opts.ownedCardIds : new Set();
      const altSet = opts?.altCardIds instanceof Set ? opts.altCardIds : new Set();
      const rawBase = Number(session?.book?.baseSlots);
      const basePages = Number.isFinite(rawBase) && rawBase > 0 ? rawBase : basePagesFor(ownedSet.size);
      const ctx = {
        now,
        basePages,
        ownedCardIds: ownedSet,
        altCardIds: altSet,
        walletCoins: Number(opts?.walletCoins ?? session?.coins) || 0,
      };
      const buffEval = evaluateActiveBuffs(bookState, ctx);
      const slot022 = buffEval.pipeline.byCardId.get(STARTER_CARD_ID);
      const [view022] = evaluateWidgetViews(bookState, { ...ctx, cardIds: [STARTER_CARD_ID] });
      const active = Boolean(slot022?.active && view022);
      const intervalMs = effectiveShortAccrualIntervalMs(STARTER_CARD_ID, bookState, buffEval, altSet);
      const maxCharges = Math.max(1, Number(view022?.maxCharges) || TORAEMON_POCKET.maxCharges);
      const unitBase = levelValue(STARTER_CARD_ID, slot022?.effectiveLevel ?? 1);
      const unitMult = slot022?.effectiveMult ?? 1;
      const vigorMult = buffEval.doubleTriggerChance >= 1 ? 2 : 1;
      const coinsPerCharge = Math.max(1, Math.round(unitBase * unitMult * buffEval.treasuryCoinMult * vigorMult));
      const charges = active ? Math.max(0, Math.min(maxCharges, Number(view022?.charges) || 0)) : 0;
      const isFull = active && charges >= maxCharges;
      const nextInMs = active && !isFull ? Math.max(0, Number(view022?.etaMs) || 0) : 0;
      const claimableCoins = active
        ? charges > 0 && view022?.previewCoins != null
          ? Math.max(0, Math.round(Number(view022.previewCoins)))
          : charges * coinsPerCharge
        : 0;
      const starterUnlocked = Boolean(base?.starterUnlocked ?? session?.starterClaimed ?? active);
      return {
        unlocked: active,
        cardId: STARTER_CARD_ID,
        charges,
        maxCharges,
        coinsPerCharge,
        claimableCoins,
        maxCoins: maxCharges * coinsPerCharge,
        intervalMs,
        isFull,
        nextInMs,
        nextChargeAt: active && !isFull && nextInMs > 0 ? new Date(Number(now) + nextInMs).toISOString() : null,
        pocketAccrualAt: null,
        starterUnlocked,
        activeInBook: active,
      };
    } catch {
      /* fall back to legacy snapshot below */
    }
  }
  if (!base) {
    return {
      ...computePocketState({ unlocked: false, now }),
      starterUnlocked: false,
      activeInBook: false,
    };
  }
  const anchor = base.pocketAccrualAt ? Date.parse(base.pocketAccrualAt) : null;
  if (base.unlocked && anchor == null) {
    return {
      ...base,
      unlocked: true,
      starterUnlocked: Boolean(base.starterUnlocked ?? base.unlocked),
      activeInBook: Boolean(base.activeInBook ?? base.unlocked),
    };
  }
  return {
    ...computePocketState({
      unlocked: Boolean(base.unlocked),
      pocketAccrualAt: anchor,
      now,
      intervalMs: base.intervalMs ?? TORAEMON_POCKET.intervalMs,
      coinsPerCharge: base.coinsPerCharge ?? TORAEMON_POCKET.coinsPerCharge,
      maxCharges: base.maxCharges ?? TORAEMON_POCKET.maxCharges,
    }),
    starterUnlocked: Boolean(base.starterUnlocked ?? base.unlocked),
    activeInBook: Boolean(base.activeInBook ?? base.unlocked),
  };
}

function PocketSlots({ pocket, compact = false }) {
  const { t } = useI18n();
  const max = pocket.maxCharges || 3;
  const elapsedInCycle = pocket.isFull
    ? pocket.intervalMs
    : Math.max(0, pocket.intervalMs - pocket.nextInMs);
  const partialPct = pocket.intervalMs > 0
    ? Math.max(0, Math.min(100, Math.round((elapsedInCycle / pocket.intervalMs) * 100)))
    : 0;

  return (
    <div
      className={"pocket-slots" + (compact ? " is-compact" : "") + (pocket.isFull ? " is-full" : "")}
      aria-label={t("脱拉A梦腹袋已储存 {charges} / {max} 次", { charges: pocket.charges, max })}
    >
      {Array.from({ length: max }, (_, idx) => {
        const filled = idx < pocket.charges;
        const charging = !pocket.isFull && idx === pocket.charges;
        return (
          <div
            key={idx}
            className={
              "pocket-orb" +
              (filled ? " is-filled" : charging ? " is-charging" : " is-empty")
            }
            title={
              filled
                ? t("第 {idx} 份 · 已存 +{coins} 金币", { idx: idx + 1, coins: pocket.coinsPerCharge })
                : charging
                  ? t("积蓄中 · 剩余 {time}", { time: formatPocketTime(pocket.nextInMs) })
                  : t("空腹袋位")
            }
          >
            {charging && (
              <span
                className="pocket-orb-fill"
                style={{ "--fill-pct": `${partialPct}%` }}
                aria-hidden="true"
              />
            )}
            <span className="pocket-orb-inner">
              {filled ? `+${pocket.coinsPerCharge}` : idx + 1}
            </span>
          </div>
        );
      })}
    </div>
  );
}

/* ---------- Shop Counter Companion Bar (1-click Toraemon Claim!) ---------- */
export function ToraemonPocketBar({
  pocket,
  toraemonVariant = "normal",
  claiming = false,
  lastClaim = null,
  onClaim,
  onVisitCard,
  onOpenStarter,
}) {
  const { t, lang } = useI18n();
  const [pulse, setPulse] = useState(false);

  useEffect(() => {
    if (!lastClaim?.ts) return;
    setPulse(true);
    const timer = setTimeout(() => setPulse(false), 1800);
    return () => clearTimeout(timer);
  }, [lastClaim?.ts]);

  if (!pocket?.unlocked) {
    if (pocket?.starterUnlocked && !pocket?.activeInBook) {
      return null;
    }
    return (
      <section className="toraemon-dock is-locked" aria-label={t("登岛首包引导")}>
        <div className="td-left">
          <div className="td-badge-icon">
            <Gift size={20} />
          </div>
          <div className="td-copy">
            <strong>{t("尚未拆开登岛初遇卡包")}</strong>
            <span>{t("免费拆开你的第一包贪婪之岛卡牌，领取开局金币并开启定期金币补给。")}</span>
          </div>
        </div>
        <button
          type="button"
          className="gold-btn td-claim-btn"
          onClick={() => {
            playClick();
            onOpenStarter?.();
          }}
        >
          <Sparkles size={15} />
          <span>{t("立即拆开首包")}</span>
        </button>
      </section>
    );
  }

  const variant = toraemonVariant === "alt" ? "alt" : "normal";
  const hasCoins = pocket.charges > 0;
  const minsPerCharge = Math.max(1, Math.round(pocket.intervalMs / 60000));

  // Coins burst out of the claim button (sounds come from the coin-fx layer).
  async function handleClaim(event) {
    if (claiming || !hasCoins) return;
    await onClaim?.(event?.currentTarget ?? null);
  }

  return (
    <section
      className={[
        "toraemon-dock",
        hasCoins ? "has-coins" : "",
        pocket.isFull ? "is-full" : "",
        pulse ? "just-claimed" : "",
      ]
        .filter(Boolean)
        .join(" ")}
      aria-label={t("脱拉A梦的腹袋金库")}
    >
      <div className="td-left">
        <button
          type="button"
          className={"td-avatar" + (variant === "alt" ? " is-alt" : "")}
          title={t("查看 022 脱拉A梦卡牌档案")}
          onClick={() => {
            playClick();
            onVisitCard?.(variant);
          }}
        >
          <img
            src={thumbURL(STARTER_CARD_ID, variant)}
            alt={t("022 脱拉A梦")}
            width="54"
            height="72"
            loading="eager"
          />
          <span className="td-rank-tag">A-22</span>
        </button>

        <div className="td-copy">
          <div className="td-title-row">
            <strong>{t("脱拉A梦的腹袋")}</strong>
            {variant === "alt" && (
              <em className="td-alt-chip">
                <Sparkles size={10} /> {t("异画")}
              </em>
            )}
            <span className="td-rule-pill">
              {t("每 {mins} 分钟 +{coins} 金币 · 上限 {max} 次", { mins: minsPerCharge, coins: pocket.coinsPerCharge, max: pocket.maxCharges })}
            </span>
          </div>

          <div className="td-status-row">
            <PocketSlots pocket={pocket} />
            <span className="td-status-text">
              {pocket.isFull ? (
                <b className="td-full-warn">
                  {t("腹袋已存满（{coins} 金币）· 领取后继续产出", { coins: pocket.claimableCoins })}
                </b>
              ) : hasCoins ? (
                lang === "en" ? (
                  <>
                    Stored <b>{pocket.claimableCoins}</b> coins · +{pocket.coinsPerCharge} in{" "}
                    <time>{formatPocketTime(pocket.nextInMs)}</time>
                  </>
                ) : lang === "ja" ? (
                  <>
                    貯蓄 <b>{pocket.claimableCoins}</b> コイン ·{" "}
                    <time>{formatPocketTime(pocket.nextInMs)}</time> 後に +{pocket.coinsPerCharge}
                  </>
                ) : (
                  <>
                    已存 <b>{pocket.claimableCoins}</b> 金币 ·{" "}
                    <time>{formatPocketTime(pocket.nextInMs)}</time> 后再 +{pocket.coinsPerCharge}
                  </>
                )
              ) : lang === "en" ? (
                <>
                  Accruing · +{pocket.coinsPerCharge} coins in <time>{formatPocketTime(pocket.nextInMs)}</time>
                </>
              ) : lang === "ja" ? (
                <>
                  貯蓄中 · <time>{formatPocketTime(pocket.nextInMs)}</time> 後に +{pocket.coinsPerCharge} コイン受取可
                </>
              ) : (
                <>
                  腹袋积蓄中 · <time>{formatPocketTime(pocket.nextInMs)}</time> 后可领 +
                  {pocket.coinsPerCharge} 金币
                </>
              )}
            </span>
          </div>
        </div>
      </div>

      <div className="td-actions">
        {pulse && lastClaim?.earnedCoins > 0 && (
          <span className="td-claim-toast" role="status">
            <CheckCircle2 size={14} /> {t("已领取 +{coins} 金币！", { coins: lastClaim.earnedCoins })}
          </span>
        )}

        {hasCoins ? (
          <button
            type="button"
            className="gold-btn td-claim-btn"
            disabled={claiming}
            onClick={handleClaim}
          >
            <Coin size="sm" />
            <span>
              {claiming
                ? t("正在取出…")
                : t("找脱拉A梦领取 +{coins}", { coins: pocket.claimableCoins })}
            </span>
          </button>
        ) : (
          <div className="td-idle-actions">
            <span className="td-timer-chip">
              <Clock3 size={14} />
              <time>{formatPocketTime(pocket.nextInMs)}</time>
            </span>
            <button
              type="button"
              className="secondary td-visit-btn"
              onClick={() => {
                playClick();
                onVisitCard?.(variant);
              }}
            >
              {t("拜访脱拉A梦")}
            </button>
          </div>
        )}
      </div>
    </section>
  );
}

/* ---------- In-Card Panel inside 022 脱拉A梦 CardDetail ("来找他领取"!) ---------- */
export function ToraemonPocketCardPanel({
  pocket,
  claiming = false,
  onClaim,
}) {
  const { t } = useI18n();
  const [claimedCoins, setClaimedCoins] = useState(null);

  if (!pocket?.unlocked) return null;

  const hasCoins = pocket.charges > 0;
  const minsPerCharge = Math.max(1, Math.round(pocket.intervalMs / 60000));

  async function handleClaim(event) {
    if (claiming || !hasCoins) return;
    const res = await onClaim?.(event?.currentTarget ?? null);
    if (res?.claimed) {
      setClaimedCoins(res.earnedCoins);
    }
  }

  return (
    <div className={"toraemon-card-panel" + (hasCoins ? " has-coins" : "")}>
      <div className="tcp-head">
        <span className="tcp-tag">
          <Coins size={13} /> {t("四次元腹袋 · 财富伙伴")}
        </span>
        <span className="tcp-cap">
          {t("{charges} / {max} 次", { charges: pocket.charges, max: pocket.maxCharges })}
          {pocket.isFull ? t(" · 已满") : ""}
        </span>
      </div>

      <p className="tcp-note">
        {claimedCoins != null
          ? t("✦ 从脱拉A梦的四次元腹袋取出了 +{coins} 金币！", { coins: claimedCoins })
          : t("脱拉A梦每隔 {mins} 分钟会在腹袋里为你攒下 {per} 金币，最多储存 {max} 次（上限 {maxCoins} 金币）。记得常回来找它领取！", {
              mins: minsPerCharge,
              per: pocket.coinsPerCharge,
              max: pocket.maxCharges,
              maxCoins: pocket.maxCoins,
            })}
      </p>

      <div className="tcp-foot">
        <PocketSlots pocket={pocket} compact />
        {hasCoins ? (
          <button
            type="button"
            className="gold-btn tcp-claim-btn"
            disabled={claiming}
            onClick={handleClaim}
          >
            <Coin size="sm" />
            <span>{claiming ? t("领取中…") : t("从腹袋领取 +{coins} 金币", { coins: pocket.claimableCoins })}</span>
          </button>
        ) : (
          <span className="tcp-countdown">
            <Clock3 size={13} /> {t("下次产出还有")} <time>{formatPocketTime(pocket.nextInMs)}</time>
          </span>
        )}
      </div>
    </div>
  );
}

/* ---------- Wallet Dialog (Clicking Top-Bar Balance Pill) ---------- */
export function ToraemonWalletDialog({
  coins = 0,
  pocket,
  toraemonVariant = "normal",
  claiming = false,
  onClaim,
  onVisitCard,
  onOpenStarter,
  onClose,
}) {
  const { t, lang } = useI18n();
  const locale = lang === "ja" ? "ja-JP" : lang === "en" ? "en-US" : "zh-CN";
  const variant = toraemonVariant === "alt" ? "alt" : "normal";
  const hasCoins = Boolean(pocket?.unlocked && pocket.charges > 0);
  const minsPerCharge = Math.max(1, Math.round((pocket?.intervalMs || 300_000) / 60000));

  async function handleClaim(event) {
    if (claiming || !hasCoins) return;
    await onClaim?.(event?.currentTarget ?? null);
  }

  return (
    <Dialog title={pocket?.unlocked ? t("金币钱包 · 脱拉A梦腹袋") : t("金币钱包")} onClose={onClose}>
      <div className="wallet-value" data-coin-target="pulse">
        <Coin size="lg" />
        {Number(coins || 0).toLocaleString(locale)}
      </div>

      {pocket?.unlocked ? (
        <div className="wallet-toraemon-box">
          <div className="wtb-head">
            <img
              src={thumbURL(STARTER_CARD_ID, variant)}
              alt={t("022 脱拉A梦")}
              width="48"
              height="64"
            />
            <div>
              <strong>{t("A-22 脱拉A梦 · 四次元腹袋")}</strong>
              <p>
                {t("每 {mins} 分钟为你攒下 {per} 金币，腹袋最多存 {max} 次（上限 {maxCoins} 金币），需亲自找它领取。", {
                  mins: minsPerCharge,
                  per: pocket.coinsPerCharge,
                  max: pocket.maxCharges,
                  maxCoins: pocket.maxCoins,
                })}
              </p>
            </div>
          </div>

          <div className="wtb-status">
            <PocketSlots pocket={pocket} />
            <small>
              {pocket.isFull
                ? t("已存满 {charges}/{max} 次（暂停累积）", { charges: pocket.maxCharges, max: pocket.maxCharges })
                : t("下次产出倒计时 {time}", { time: formatPocketTime(pocket.nextInMs) })}
            </small>
          </div>

          <div className="wtb-actions">
            <button
              type="button"
              className="gold-btn"
              disabled={!hasCoins || claiming}
              onClick={handleClaim}
            >
              <Wallet size={15} />
              <span>
                {hasCoins
                  ? claiming
                    ? t("正在领取…")
                    : t("立即领取 +{coins} 金币", { coins: pocket.claimableCoins })
                  : t("积蓄中（{time}）", { time: formatPocketTime(pocket.nextInMs) })}
              </span>
            </button>
            <button
              type="button"
              className="secondary"
              onClick={() => {
                playClick();
                onClose?.();
                onVisitCard?.(variant);
              }}
            >
              {t("去查看 022 脱拉A梦")}
            </button>
          </div>
        </div>
      ) : pocket?.starterUnlocked && !pocket?.activeInBook ? (
        <div className="wallet-toraemon-box">
          <div className="wtb-head">
            <img
              src={thumbURL(STARTER_CARD_ID, variant)}
              alt={t("022 脱拉A梦")}
              width="48"
              height="64"
            />
            <div>
              <strong>{t("A-22 脱拉A梦 · 当前未在 Book! 出战")}</strong>
              <p>
                {t("022 脱拉A梦不在 Book! 里，腹袋定期产出已暂停。将其放回 Book! 即可恢复每 {mins} 分钟积蓄金币（你也可以用其他更强产币/乘算卡替代它）。", {
                  mins: minsPerCharge,
                })}
              </p>
            </div>
          </div>
          <div className="wtb-actions">
            <button
              type="button"
              className="secondary"
              onClick={() => {
                playClick();
                onClose?.();
                onVisitCard?.(variant);
              }}
            >
              {t("前往 022 脱拉A梦详情")}
            </button>
          </div>
        </div>
      ) : (
        <div className="wallet-toraemon-box">
          <p>
            {t("拆开免费登岛首包后，即可领取开局金币并解锁持续的岛上金币补给。")}
          </p>
          <button
            type="button"
            className="gold-btn"
            onClick={() => {
              playClick();
              onClose?.();
              onOpenStarter?.();
            }}
          >
            <Gift size={15} /> {t("拆开登岛首包")}
          </button>
        </div>
      )}
    </Dialog>
  );
}
