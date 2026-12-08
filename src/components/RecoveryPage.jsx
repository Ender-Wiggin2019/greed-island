import React, { useState } from "react";
import { AlertTriangle, ArrowRight, CheckCircle2, KeyRound, ShieldCheck } from "lucide-react";
import { Coin } from "./Pack";
import { KeyCodeGlyph, ShieldLockGlyph } from "./IslandGlyphs";
import {
  configureGame,
  getGameMode,
  previewRecoveryCode,
  quickValidate,
  redeemRecoveryCode,
} from "../storage/game-api";
import { summarizeProgress } from "../storage/memory-code";
import { playClick, playCoinClaim, playGainMaterialize } from "../utils/sound";

export default function RecoveryPage({
  session = null,
  collection = [],
  onRecovered = null,
}) {
  const isLocal = getGameMode() === "local";
  const [code, setCode] = useState("");
  const [checking, setChecking] = useState(false);
  const [redeeming, setRedeeming] = useState(false);
  const [switching, setSwitching] = useState(false);
  const [confirmed, setConfirmed] = useState(false);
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

  async function handleSwitchToServer() {
    if (switching) return;
    playClick();
    setSwitching(true);
    setError("");
    try {
      const check = await quickValidate({ mode: "server", serverUrl: "" });
      if (!check.ok) {
        setError(check.errors.map((e) => e.message).join(" ") || "暂无法连接云端服务器。");
        return;
      }
      configureGame({ mode: "server", serverUrl: "", confirm: true });
    } catch (err) {
      setError(err?.message || "切换至云端模式失败。");
    } finally {
      setSwitching(false);
    }
  }

  async function handleVerify(event) {
    event?.preventDefault();
    if (checking || redeeming || !code.trim()) return;
    playClick();
    setChecking(true);
    setError("");
    setPreview(null);
    setDone(null);
    setConfirmed(false);
    try {
      const res = await previewRecoveryCode(code.trim());
      setPreview(res);
    } catch (err) {
      setError(err?.message || "补偿恢复码核验失败，请核对管理员提供的完整恢复码。");
    } finally {
      setChecking(false);
    }
  }

  async function handleRedeem() {
    if (!preview || !confirmed || redeeming) return;
    playClick();
    setRedeeming(true);
    setError("");
    try {
      const res = await redeemRecoveryCode(code.trim());
      playGainMaterialize();
      playCoinClaim();
      setDone(res);
      setPreview(null);
      setCode("");
      setConfirmed(false);
      await onRecovered?.();
    } catch (err) {
      setError(err?.message || "补偿初始化失败，请重试。");
    } finally {
      setRedeeming(false);
    }
  }

  return (
    <section className="inner-page recovery-page" aria-labelledby="recover-heading">
      <div className="eyebrow">
        <i /> GREED ISLAND · ARCHIVE RECOVERY
      </div>
      <div className="section-header">
        <div>
          <h1 id="recover-heading">存档补偿初始化</h1>
          <p className="recovery-sub">
            输入管理员私发的一次性补偿恢复码，将覆盖当前存档并重新初始化发放对应初始金币。
          </p>
        </div>
        <a className="secondary" href="#shop" onClick={() => playClick()}>
          返回魔法商店
        </a>
      </div>

      {isLocal ? (
        <div className="recovery-card is-warning">
          <div className="rc-head">
            <ShieldLockGlyph size={20} />
            <div>
              <h2>当前处于「本机浏览器」离线模式</h2>
              <p>
                管理员补偿恢复码由云端服务器进行一次性防伪核销，客户端不包含任何恢复码数据。请先切换至云端存档模式再输入补偿码。
              </p>
            </div>
          </div>
          {error && <p className="rc-error" role="alert">{error}</p>}
          <div className="rc-actions">
            <button
              type="button"
              className="gold-btn"
              disabled={switching}
              onClick={handleSwitchToServer}
            >
              <ShieldCheck size={15} />
              <span>{switching ? "正在连接云端…" : "切换至云端自动存档模式"}</span>
            </button>
          </div>
        </div>
      ) : (
        <div className="recovery-card">
          <div className="rc-status-bar">
            <span className="rc-identity">
              <KeyCodeGlyph size={15} />
              <span>
                当前云端身份：
                <b>
                  {session?.user?.kind === "account"
                    ? session.user.username
                    : session?.user?.id
                      ? `云端游客（365 天持久守护）`
                      : "未初始化"}
                </b>
              </span>
            </span>
            <span className="rc-cur-nums">
              当前余额 <b>{currentSummary.coins.toLocaleString("zh-CN")} J</b> · 已收录{" "}
              <b>{currentSummary.uniqueCards}</b> 张
            </span>
          </div>

          {!done && (
            <form className="rc-form" onSubmit={handleVerify}>
              <label htmlFor="recovery-code-input">管理员补偿恢复码</label>
              <div className="rc-input-row">
                <input
                  id="recovery-code-input"
                  type="text"
                  value={code}
                  disabled={checking || redeeming}
                  autoComplete="off"
                  spellCheck={false}
                  placeholder="粘贴管理员提供的补偿码（格式如 GIR-XXXX-XXXX-XXXX）"
                  onChange={(e) => {
                    setCode(e.target.value);
                    setPreview(null);
                    setConfirmed(false);
                    setError("");
                  }}
                />
                <button
                  type="submit"
                  className="gold-btn"
                  disabled={!code.trim() || checking || redeeming}
                >
                  <KeyRound size={15} />
                  <span>{checking ? "核验中…" : "核验补偿码"}</span>
                </button>
              </div>
              <p className="rc-hint">
                恢复码仅由管理员私下发放、全局一次性有效；核验阶段不会消耗该码，确认覆盖后才会正式核销。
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
            <div className="rc-preview-box" role="region" aria-label="补偿恢复预览与覆盖确认">
              <div className="rc-preview-head">
                <ShieldLockGlyph size={16} />
                <span>
                  恢复码校验通过（<b>{preview.codeHint}</b>）· 档位：<b>{preview.tierLabel}</b>
                </span>
              </div>

              <div className="rc-diff-grid">
                <div className="rc-diff-col">
                  <small>当前存档（将被覆盖清空）</small>
                  <ul>
                    <li>
                      <span>当前金币</span>
                      <b>{currentSummary.coins.toLocaleString("zh-CN")} J</b>
                    </li>
                    <li>
                      <span>已发掘图鉴</span>
                      <b>
                        {currentSummary.uniqueCards} / {currentSummary.collectibleCount}
                      </b>
                    </li>
                    <li>
                      <span>全幅异画</span>
                      <b>{currentSummary.altCards} 张</b>
                    </li>
                  </ul>
                </div>

                <div className="rc-diff-col is-incoming">
                  <small>补偿初始化后</small>
                  <ul>
                    <li>
                      <span>发放初始金币</span>
                      <b className="rc-gold-num">
                        <Coin size="sm" /> {Number(preview.coins || 0).toLocaleString("zh-CN")} J
                      </b>
                    </li>
                    <li>
                      <span>图鉴与手札</span>
                      <b>全新初始化（0 张）</b>
                    </li>
                    <li>
                      <span>022 脱拉A梦首包</span>
                      <b>保留免费拆包（不再重复发 +100 见面礼）</b>
                    </li>
                  </ul>
                </div>
              </div>

              <label className="rc-confirm-check">
                <input
                  type="checkbox"
                  checked={confirmed}
                  disabled={redeeming}
                  onChange={(e) => setConfirmed(e.target.checked)}
                />
                <span>
                  我已知晓并确认：立即覆盖清空当前存档，按 <b>{preview.coins} 金币</b> 重新初始化，同时该补偿码将立即失效。
                </span>
              </label>

              <div className="rc-actions">
                <button
                  type="button"
                  className="secondary"
                  disabled={redeeming}
                  onClick={() => {
                    playClick();
                    setPreview(null);
                    setConfirmed(false);
                  }}
                >
                  取消
                </button>
                <button
                  type="button"
                  className="gold-btn"
                  disabled={!confirmed || redeeming}
                  onClick={handleRedeem}
                >
                  <ShieldCheck size={15} />
                  <span>{redeeming ? "正在初始化存档…" : `确认覆盖并领取 ${preview.coins} 金币`}</span>
                </button>
              </div>
            </div>
          )}

          {done && (
            <div className="rc-done-box" role="status">
              <div className="rc-done-head">
                <CheckCircle2 size={22} />
                <div>
                  <h3>补偿初始化已完成</h3>
                  <p>
                    已成功核销补偿码 <b>{done.codeHint}</b>，发放{" "}
                    <b>{Number(done.coins || 0).toLocaleString("zh-CN")} 金币</b>{" "}
                    至你的云端存档（当前余额：{Number(done.session?.coins ?? done.coins).toLocaleString("zh-CN")} J）。你仍可前往魔法商店免费拆开 022 脱拉A梦登岛首包开启 Book! 构筑。
                  </p>
                </div>
              </div>
              <div className="rc-actions">
                <a className="gold-btn" href="#shop" onClick={() => playClick()}>
                  <span>前往魔法商店开始拆包</span>
                  <ArrowRight size={15} />
                </a>
              </div>
            </div>
          )}
        </div>
      )}
    </section>
  );
}
