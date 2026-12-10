import React, { useMemo, useState } from "react";
import Dialog from "./Dialog.jsx";
import { Coin } from "./Coin.jsx";
import { BookDeckGlyph, EditionPairGlyph, MemoryCardArt } from "./IslandGlyphs.jsx";
import { LEGACY_GRANT_RULES, LEGACY_V1_PATH, describeLegacyPayload } from "../storage/legacy-bridge.js";
import { parseSavePayload, saveEditionOf } from "../storage/save-archive.js";
import { playClick } from "../utils/sound.js";
import type { LegacyValuationReport } from "../domain/types.ts";

const fmt = (n: number | undefined | null) => Number(n || 0).toLocaleString("zh-CN");

export interface LegacySourcePreview {
  fingerprint?: string;
  uniqueCards: number;
  altCards: number;
  totalCopies: number;
  collectibleTotal: number;
  coins: number;
  grant: LegacyValuationReport & {
    base?: number;
    uniquePart?: number;
    altPart?: number;
    duplicatePart?: number;
    walletPart?: number;
  };
}

export interface VersionGateDialogProps {
  legacy: LegacySourcePreview | null;
  onJoin?: (source: HTMLElement | null, payload?: string) => Promise<void> | void;
  onLater?: () => void;
}

/**
 * TWO EDITIONS, TWO MEMORY CARDS (v1 <-> v2 Isolation & Tiered Valuation Gate)
 *  - v1 stays untouched at `/` (`local` scope);
 *  - v2 writes to `/v2/` (`local:v2` or D1 cloud) with a clean BookStateV5;
 *  - supports both same-origin auto-detected v1 save and cross-device pasted v1
 *    memory code redemption.
 */
export default function VersionGateDialog({ legacy, onJoin, onLater }: VersionGateDialogProps) {
  const [joining, setJoining] = useState(false);
  const [error, setError] = useState("");
  const [pasteMode, setPasteMode] = useState(false);
  const [pastedCode, setPastedCode] = useState("");

  const pastedPreview = useMemo<LegacySourcePreview | null>(() => {
    const trimmed = pastedCode.trim();
    if (!trimmed) return null;
    try {
      const parsed = parseSavePayload(trimmed);
      if (saveEditionOf(parsed) !== 1) return null;
      return describeLegacyPayload(parsed) as LegacySourcePreview | null;
    } catch {
      return null;
    }
  }, [pastedCode]);

  const activeSource = pasteMode && pastedPreview ? pastedPreview : legacy;
  if (!activeSource) return null;

  const report = activeSource.grant;
  const bd = report.breakdown;

  async function handleJoin(event: React.MouseEvent<HTMLButtonElement>) {
    if (joining) return;
    const sourceEl = event.currentTarget;
    if (pasteMode) {
      const trimmed = pastedCode.trim();
      if (!trimmed) {
        setError("请先粘贴第一版记忆卡码或存档 JSON。");
        return;
      }
      if (!pastedPreview) {
        setError("未能识别为有效的第一版记忆卡码，请核对是否完整复制。");
        return;
      }
    }
    playClick();
    setJoining(true);
    setError("");
    try {
      await onJoin?.(sourceEl, pasteMode ? pastedCode.trim() : undefined);
    } catch (err) {
      setError(err instanceof Error ? err.message : "核销失败，请稍后重试。");
      setJoining(false);
    }
  }

  return (
    <Dialog title="双记忆卡隔离 · 启程估值核销" wide onClose={joining ? undefined : onLater}>
      <div className="edition-gate">
        <p className="eg-lead">
          <EditionPairGlyph size={18} />
          <span>
            新版「Book!」与原版采用<b>双记忆卡完全隔离存档</b>。你在原版的集卡进度与余额原样保留在 <code>/</code>，随时可一键返回继续游玩。
          </span>
        </p>

        <div className="eg-choices">
          <article className="eg-card is-v1">
            <MemoryCardArt used={[true, false, false, false]} edition="经典 v1" />
            <div className="eg-card-body">
              <h3>保留经典版（v1）</h3>
              <ul>
                <li><span>已收录图鉴</span><b>{activeSource.uniqueCards} / {activeSource.collectibleTotal}</b></li>
                <li><span>全幅异画</span><b>{activeSource.altCards}</b></li>
                <li><span>累计藏卡</span><b>{activeSource.totalCopies} 张</b></li>
                <li><span>v1 余额</span><b className="gi-coins"><Coin size="xs" />{fmt(activeSource.coins)}</b></li>
              </ul>
              <p>原版商店、玩法与存档零改动，绝不迁移或覆盖任何旧卡。</p>
              <a className="secondary" href={LEGACY_V1_PATH} onClick={() => playClick()}>
                一键返回 v1 经典版
              </a>
            </div>
          </article>

          <article className="eg-card is-v2">
            <MemoryCardArt used={[false, false, false, false]} edition="Book! v2" />
            <div className="eg-card-body">
              <h3>
                <BookDeckGlyph size={16} /> 集卡总价值折算
              </h3>
              <ul className="eg-grant">
                <li>
                  <span>启程基础礼金</span>
                  <b>+{fmt(bd.baseGrant)}</b>
                </li>
                <li>
                  <span>
                    图鉴稀有度计价（SS:{bd.catalogRarityCounts.SS} S:{bd.catalogRarityCounts.S} A:{bd.catalogRarityCounts.A}）
                  </span>
                  <b>+{fmt(bd.catalogRarityPart)}</b>
                </li>
                <li>
                  <span>
                    全幅异画珍藏（{activeSource.altCards} 种）
                  </span>
                  <b>+{fmt(bd.altArtPart)}</b>
                </li>
                <li>
                  <span>
                    多余重复副本{bd.duplicateCapped ? `（封顶 ${LEGACY_GRANT_RULES.duplicateCap}）` : ""}
                  </span>
                  <b>+{fmt(bd.duplicatePart)}</b>
                </li>
                <li>
                  <span>
                    v1 余额 20% 折算{bd.walletCapped ? `（封顶 ${LEGACY_GRANT_RULES.walletCap}）` : ""}
                  </span>
                  <b>+{fmt(bd.walletPart)}</b>
                </li>
                <li className="eg-total">
                  <span>
                    核销总额
                    {report.floored ? `（保底 ${report.minFloor}）` : report.capped ? `（封顶 ${fmt(report.maxCap)}）` : ""}
                  </span>
                  <b><Coin size="sm" /> {fmt(report.total)}</b>
                </li>
              </ul>

              <div style={{ display: "flex", gap: "8px", flexWrap: "wrap", alignItems: "center" }}>
                <button type="button" className="gold-btn" disabled={joining} onClick={handleJoin}>
                  {joining ? "正在核销…" : `启程 v2 · 领取 ${fmt(report.total)} 金币`}
                </button>
                <button
                  type="button"
                  className="secondary"
                  disabled={joining}
                  onClick={() => {
                    playClick();
                    setPasteMode((v) => !v);
                    setError("");
                  }}
                >
                  {pasteMode ? "使用本机自动识别" : "跨设备粘贴 v1 记忆卡码"}
                </button>
              </div>
            </div>
          </article>
        </div>

        {pasteMode && (
          <div className="gi-wmodal-stage-pad">
            <label style={{ display: "grid", gap: "6px", fontSize: "13px" }}>
              <span>粘贴跨设备 v1 记忆卡码（GI1-...）或导出的 v1 存档 JSON：</span>
              <textarea
                rows={3}
                value={pastedCode}
                onChange={(e) => {
                  setPastedCode(e.target.value);
                  setError("");
                }}
                placeholder="GI1-..."
                style={{
                  width: "100%",
                  borderRadius: "var(--r-sm)",
                  border: "var(--line-thin) solid var(--on-night-line-2)",
                  background: "var(--night-950)",
                  color: "var(--cream)",
                  padding: "8px",
                  fontFamily: "monospace",
                  fontSize: "12px",
                  boxSizing: "border-box",
                }}
              />
            </label>
            {pastedCode.trim() && !pastedPreview && (
              <p className="eg-error" role="alert">
                未检测到有效的 v1 存档进度（仅支持第一版记忆卡码，不支持 v2 存档）。
              </p>
            )}
          </div>
        )}

        {error && <p className="eg-error" role="alert">{error}</p>}

        <div className="eg-foot">
          <span>凭 v1 存档指纹一次性核销（保底 100 ～ 封顶 1,200 金币）。之后可在「游戏设置 · 记忆卡」随时回经典版。</span>
          <button type="button" className="secondary" disabled={joining} onClick={() => { playClick(); onLater?.(); }}>
            稍后决定
          </button>
        </div>
      </div>
    </Dialog>
  );
}
