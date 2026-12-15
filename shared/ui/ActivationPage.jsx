import React, { useState } from "react";
import { AlertTriangle, ArrowRight, CheckCircle2, KeyRound, ShieldCheck } from "lucide-react";
import { pickLang, useSharedLang } from "../i18n/ui.js";
import "./activation.css";

const COPY = {
  zh: {
    verifyFailed: "激活码核验失败，请核对管理员提供的完整激活码。",
    redeemFailed: "核销失败，请重试。",
    heading: "补偿激活码",
    sub: "输入管理员私发的激活码，对应金币会直接计入你当前的存档，不会清空任何已有进度。",
    backShop: "返回魔法商店",
    currentSaveLabel: "当前存档：",
    localCard: "本机记忆卡",
    cloudGuest: "云端游客",
    uninit: "未初始化",
    curBalance: "当前余额",
    collectedLead: "已收录",
    cardUnit: "张",
    codeLabel: "激活码",
    checking: "核验中…",
    verifyBtn: "核验激活码",
    localHint: "本机模式：激活码在本机离线核验，每枚码在这台设备上只能使用一次。",
    cloudHint: "云端模式：每枚激活码全局只能使用一次。",
    verifySafeHint: "核验不会消耗激活码，确认领取后才会核销。",
    previewAria: "激活码预览",
    validPrefix: "激活码有效（",
    validMid: "）· 档位：",
    curSaveCol: "当前存档",
    afterCol: "领取之后",
    coinsLabel: "金币",
    binderLabel: "图鉴",
    unchanged: (n) => `不变（${n} 张）`,
    cancel: "取消",
    redeeming: "正在领取…",
    claimCoins: (n) => `领取 ${n} 金币`,
    doneTitle: "补偿金币已到账",
    doneBody: (hint, coinsText, balanceNode) => (
      <>
        已核销激活码 <b>{hint}</b>，<b>{coinsText} 金币</b>{" "}
        已计入当前存档（余额 {balanceNode}）。
      </>
    ),
    goShop: "前往魔法商店",
  },
  ja: {
    verifyFailed: "アクティベーションコードの確認に失敗しました。完全なコードをご確認ください。",
    redeemFailed: "引き換えに失敗しました。もう一度お試しください。",
    heading: "補填アクティベーションコード",
    sub: "管理者から発行されたコードを入力すると、コインが現在のセーブに直接加算されます。既存の進行は消えません。",
    backShop: "魔法ショップへ戻る",
    currentSaveLabel: "現在のセーブ：",
    localCard: "ローカルメモリーカード",
    cloudGuest: "クラウドゲスト",
    uninit: "未初期化",
    curBalance: "所持コイン",
    collectedLead: "収録済",
    cardUnit: "枚",
    codeLabel: "アクティベーションコード",
    checking: "確認中…",
    verifyBtn: "コードを確認",
    localHint: "ローカルモード：コードは端末内でオフライン検証され、この端末で1回のみ使用できます。",
    cloudHint: "クラウドモード：各コードは全体で1回のみ使用できます。",
    verifySafeHint: "確認だけでは消費されず、受取確定時にのみ引き換えられます。",
    previewAria: "コードプレビュー",
    validPrefix: "有効なコード（",
    validMid: "）· ティア：",
    curSaveCol: "現在のセーブ",
    afterCol: "受取後",
    coinsLabel: "コイン",
    binderLabel: "図鑑",
    unchanged: (n) => `変更なし（${n} 枚）`,
    cancel: "キャンセル",
    redeeming: "受取中…",
    claimCoins: (n) => `${n} コインを受け取る`,
    doneTitle: "補填コインを受け取りました",
    doneBody: (hint, coinsText, balanceNode) => (
      <>
        コード <b>{hint}</b> を引き換え、<b>{coinsText} コイン</b>{" "}
        を現在のセーブに加算しました（残高 {balanceNode}）。
      </>
    ),
    goShop: "魔法ショップへ",
  },
  en: {
    verifyFailed: "Code verification failed. Please check the full code provided by the admin.",
    redeemFailed: "Redemption failed. Please try again.",
    heading: "Compensation Code",
    sub: "Enter a code issued by the admin to credit coins directly to your current save without wiping any progress.",
    backShop: "Back to Magic Shop",
    currentSaveLabel: "Current Save: ",
    localCard: "Local Memory Card",
    cloudGuest: "Cloud Guest",
    uninit: "Uninitialized",
    curBalance: "Balance",
    collectedLead: "Collected",
    cardUnit: "cards",
    codeLabel: "Activation Code",
    checking: "Verifying...",
    verifyBtn: "Verify Code",
    localHint: "Local mode: verified offline on this device; each code can be redeemed once per device. ",
    cloudHint: "Cloud mode: each code can be redeemed once globally. ",
    verifySafeHint: "Verification does not consume the code until you confirm redemption.",
    previewAria: "Activation code preview",
    validPrefix: "Valid code (",
    validMid: ") · Tier: ",
    curSaveCol: "Current Save",
    afterCol: "After Claim",
    coinsLabel: "Coins",
    binderLabel: "Binder",
    unchanged: (n) => `Unchanged (${n} cards)`,
    cancel: "Cancel",
    redeeming: "Claiming...",
    claimCoins: (n) => `Claim ${n} Coins`,
    doneTitle: "Compensation Coins Credited",
    doneBody: (hint, coinsText, balanceNode) => (
      <>
        Redeemed code <b>{hint}</b>. <b>{coinsText} coins</b>{" "}
        have been added to your save (Balance: {balanceNode}).
      </>
    ),
    goShop: "Go to Magic Shop",
  },
};

/* Compensation activation codes, shared by both editions. Coins are ADDED to
 * the current save; nothing is wiped. Server mode: globally single-use.
 * Browser mode: checked against the bundled slow-hash manifest, single-use on
 * this device. Each edition passes its own API, icons and sounds.
 * Opt-ins (v2 only; v1 keeps the defaults and its exact output):
 *   formatCoins(n)        render an amount (default: "n J" text)
 *   formatTierLabel(text) render a tier label (default: as-is)
 *   onRedeemed(res, el)   called right after a redeem with the pressed
 *                         button; the edition plays its own coin reward. */
export default function ActivationPage({
  session = null,
  collection = [],
  onRecovered = null,
  isLocal = true,
  previewRecoveryCode,
  redeemRecoveryCode,
  summarizeProgress,
  Coin,
  KeyCodeGlyph,
  ShieldLockGlyph,
  sounds = {},
  formatCoins = null,
  formatTierLabel = null,
  onRedeemed = null,
  translateError = null,
  lang: explicitLang,
}) {
  const lang = useSharedLang(explicitLang);
  const c = pickLang(lang, COPY);
  const locale = lang === "ja" ? "ja-JP" : lang === "en" ? "en-US" : "zh-CN";
  const trErr = (msg) => (typeof translateError === "function" ? translateError(msg) : msg);
  const playClick = sounds.click ?? (() => {});
  const playCoinClaim = sounds.coin ?? (() => {});
  const playGainMaterialize = sounds.gain ?? (() => {});
  const [code, setCode] = useState("");
  const [checking, setChecking] = useState(false);
  const [redeeming, setRedeeming] = useState(false);
  const [preview, setPreview] = useState(null);
  const [done, setDone] = useState(null);
  const [error, setError] = useState("");

  const currentSummary = summarizeProgress({
    username: session?.user?.username ?? null,
    coins: session?.coins ?? 0,
    luck: session?.luck ?? 0,
    starterClaimed: Boolean(session?.starterClaimed),
    collection,
  });

  async function handleVerify(event) {
    event?.preventDefault();
    if (checking || redeeming || !code.trim()) return;
    playClick();
    setChecking(true);
    setError("");
    setPreview(null);
    setDone(null);
    try {
      setPreview(await previewRecoveryCode(code.trim()));
    } catch (err) {
      setError(err?.message ? trErr(err.message) : c.verifyFailed);
    } finally {
      setChecking(false);
    }
  }

  async function handleRedeem(event) {
    if (!preview || redeeming) return;
    const source = event?.currentTarget ?? null;
    playClick();
    setRedeeming(true);
    setError("");
    try {
      const res = await redeemRecoveryCode(code.trim());
      playGainMaterialize();
      if (onRedeemed) onRedeemed(res, source);
      else playCoinClaim();
      setDone(res);
      setPreview(null);
      setCode("");
      await onRecovered?.();
    } catch (err) {
      setError(err?.message ? trErr(err.message) : c.redeemFailed);
    } finally {
      setRedeeming(false);
    }
  }

  const coins = Number(preview?.coins || 0);

  return (
    <section className="inner-page recovery-page" aria-labelledby="recover-heading">
      <div className="eyebrow">
        <i /> GREED ISLAND · ACTIVATION CODE
      </div>
      <div className="section-header">
        <div>
          <h1 id="recover-heading">{c.heading}</h1>
          <p className="recovery-sub">{c.sub}</p>
        </div>
        <a className="secondary" href="#shop" onClick={() => playClick()}>
          {c.backShop}
        </a>
      </div>

      <div className="recovery-card">
        <div className="rc-status-bar">
          <span className="rc-identity">
            <KeyCodeGlyph size={15} />
            <span>
              {c.currentSaveLabel}
              <b>
                {session?.user?.kind === "account"
                  ? session.user.username
                  : isLocal
                    ? c.localCard
                    : session?.user?.id
                      ? c.cloudGuest
                      : c.uninit}
              </b>
            </span>
          </span>
          <span className="rc-cur-nums">
            {c.curBalance} <b>{formatCoins ? formatCoins(currentSummary.coins) : <>{currentSummary.coins.toLocaleString(locale)} J</>}</b> · {c.collectedLead}{" "}
            <b>{currentSummary.uniqueCards}</b> {c.cardUnit}
          </span>
        </div>

        {!done && (
          <form className="rc-form" onSubmit={handleVerify}>
            <label htmlFor="recovery-code-input">{c.codeLabel}</label>
            <div className="rc-input-row">
              <input
                id="recovery-code-input"
                type="text"
                value={code}
                disabled={checking || redeeming}
                autoComplete="off"
                spellCheck={false}
                placeholder="GIR-XXXX-XXXX-XXXX"
                onChange={(e) => {
                  setCode(e.target.value);
                  setPreview(null);
                  setError("");
                }}
              />
              <button
                type="submit"
                className="gold-btn"
                disabled={!code.trim() || checking || redeeming}
              >
                <KeyRound size={15} />
                <span>{checking ? c.checking : c.verifyBtn}</span>
              </button>
            </div>
            <p className="rc-hint">
              {isLocal ? c.localHint : c.cloudHint}
              {c.verifySafeHint}
            </p>
          </form>
        )}

        {error && (
          <p className="rc-error" role="alert">
            <AlertTriangle size={15} />
            <span>{error}</span>
          </p>
        )}

        {preview && !done && (
          <div className="rc-preview-box" role="region" aria-label={c.previewAria}>
            <div className="rc-preview-head">
              <ShieldLockGlyph size={16} />
              <span>
                {c.validPrefix}<b>{preview.codeHint}</b>{c.validMid}<b>{formatTierLabel ? formatTierLabel(preview.tierLabel) : preview.tierLabel}</b>
              </span>
            </div>

            <div className="rc-diff-grid">
              <div className="rc-diff-col">
                <small>{c.curSaveCol}</small>
                <ul>
                  <li>
                    <span>{c.coinsLabel}</span>
                    <b>{formatCoins ? formatCoins(currentSummary.coins) : <>{currentSummary.coins.toLocaleString(locale)} J</>}</b>
                  </li>
                  <li>
                    <span>{c.binderLabel}</span>
                    <b>
                      {currentSummary.uniqueCards} / {currentSummary.collectibleCount}
                    </b>
                  </li>
                </ul>
              </div>
              <div className="rc-diff-col is-incoming">
                <small>{c.afterCol}</small>
                <ul>
                  <li>
                    <span>{c.coinsLabel}</span>
                    <b className="rc-gold-num">
                      {formatCoins ? (
                        formatCoins(currentSummary.coins + coins)
                      ) : (
                        <><Coin size="sm" /> {(currentSummary.coins + coins).toLocaleString(locale)} J</>
                      )}
                    </b>
                  </li>
                  <li>
                    <span>{c.binderLabel}</span>
                    <b>{c.unchanged(currentSummary.uniqueCards)}</b>
                  </li>
                </ul>
              </div>
            </div>

            <div className="rc-actions">
              <button
                type="button"
                className="secondary"
                disabled={redeeming}
                onClick={() => {
                  playClick();
                  setPreview(null);
                }}
              >
                {c.cancel}
              </button>
              <button type="button" className="gold-btn" disabled={redeeming} onClick={handleRedeem}>
                <ShieldCheck size={15} />
                <span>{redeeming ? c.redeeming : c.claimCoins(coins)}</span>
              </button>
            </div>
          </div>
        )}

        {done && (
          <div className="rc-done-box" role="status">
            <div className="rc-done-head">
              <CheckCircle2 size={22} />
              <div>
                <h3>{c.doneTitle}</h3>
                <p>
                  {c.doneBody(
                    done.codeHint,
                    Number(done.coins || 0).toLocaleString(locale),
                    formatCoins
                      ? formatCoins(Number(done.session?.coins ?? 0))
                      : <>{Number(done.session?.coins ?? 0).toLocaleString(locale)} J</>,
                  )}
                </p>
              </div>
            </div>
            <div className="rc-actions">
              <a className="gold-btn" href="#shop" onClick={() => playClick()}>
                <span>{c.goShop}</span>
                <ArrowRight size={15} />
              </a>
            </div>
          </div>
        )}
      </div>
    </section>
  );
}
