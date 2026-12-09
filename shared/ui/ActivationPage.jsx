import React, { useState } from "react";
import { AlertTriangle, ArrowRight, CheckCircle2, KeyRound, ShieldCheck } from "lucide-react";
import "./activation.css";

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
}) {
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
      setError(err?.message || "激活码核验失败，请核对管理员提供的完整激活码。");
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
      setError(err?.message || "核销失败，请重试。");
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
          <h1 id="recover-heading">补偿激活码</h1>
          <p className="recovery-sub">
            输入管理员私发的激活码，对应金币会直接计入你当前的存档，不会清空任何已有进度。
          </p>
        </div>
        <a className="secondary" href="#shop" onClick={() => playClick()}>
          返回魔法商店
        </a>
      </div>

      <div className="recovery-card">
        <div className="rc-status-bar">
          <span className="rc-identity">
            <KeyCodeGlyph size={15} />
            <span>
              当前存档：
              <b>
                {session?.user?.kind === "account"
                  ? session.user.username
                  : isLocal
                    ? "本机记忆卡"
                    : session?.user?.id
                      ? "云端游客"
                      : "未初始化"}
              </b>
            </span>
          </span>
          <span className="rc-cur-nums">
            当前余额 <b>{formatCoins ? formatCoins(currentSummary.coins) : <>{currentSummary.coins.toLocaleString("zh-CN")} J</>}</b> · 已收录{" "}
            <b>{currentSummary.uniqueCards}</b> 张
          </span>
        </div>

        {!done && (
          <form className="rc-form" onSubmit={handleVerify}>
            <label htmlFor="recovery-code-input">激活码</label>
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
                <span>{checking ? "核验中…" : "核验激活码"}</span>
              </button>
            </div>
            <p className="rc-hint">
              {isLocal
                ? "本机模式：激活码在本机离线核验，每枚码在这台设备上只能使用一次。"
                : "云端模式：每枚激活码全局只能使用一次。"}
              核验不会消耗激活码，确认领取后才会核销。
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
          <div className="rc-preview-box" role="region" aria-label="激活码预览">
            <div className="rc-preview-head">
              <ShieldLockGlyph size={16} />
              <span>
                激活码有效（<b>{preview.codeHint}</b>）· 档位：<b>{formatTierLabel ? formatTierLabel(preview.tierLabel) : preview.tierLabel}</b>
              </span>
            </div>

            <div className="rc-diff-grid">
              <div className="rc-diff-col">
                <small>当前存档</small>
                <ul>
                  <li>
                    <span>金币</span>
                    <b>{formatCoins ? formatCoins(currentSummary.coins) : <>{currentSummary.coins.toLocaleString("zh-CN")} J</>}</b>
                  </li>
                  <li>
                    <span>图鉴</span>
                    <b>
                      {currentSummary.uniqueCards} / {currentSummary.collectibleCount}
                    </b>
                  </li>
                </ul>
              </div>
              <div className="rc-diff-col is-incoming">
                <small>领取之后</small>
                <ul>
                  <li>
                    <span>金币</span>
                    <b className="rc-gold-num">
                      {formatCoins ? (
                        formatCoins(currentSummary.coins + coins)
                      ) : (
                        <><Coin size="sm" /> {(currentSummary.coins + coins).toLocaleString("zh-CN")} J</>
                      )}
                    </b>
                  </li>
                  <li>
                    <span>图鉴</span>
                    <b>不变（{currentSummary.uniqueCards} 张）</b>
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
                取消
              </button>
              <button type="button" className="gold-btn" disabled={redeeming} onClick={handleRedeem}>
                <ShieldCheck size={15} />
                <span>{redeeming ? "正在领取…" : `领取 ${coins} 金币`}</span>
              </button>
            </div>
          </div>
        )}

        {done && (
          <div className="rc-done-box" role="status">
            <div className="rc-done-head">
              <CheckCircle2 size={22} />
              <div>
                <h3>补偿金币已到账</h3>
                <p>
                  已核销激活码 <b>{done.codeHint}</b>，<b>{Number(done.coins || 0).toLocaleString("zh-CN")} 金币</b>{" "}
                  已计入当前存档（余额 {formatCoins ? formatCoins(Number(done.session?.coins ?? 0)) : <>{Number(done.session?.coins ?? 0).toLocaleString("zh-CN")} J</>}）。
                </p>
              </div>
            </div>
            <div className="rc-actions">
              <a className="gold-btn" href="#shop" onClick={() => playClick()}>
                <span>前往魔法商店</span>
                <ArrowRight size={15} />
              </a>
            </div>
          </div>
        )}
      </div>
    </section>
  );
}
