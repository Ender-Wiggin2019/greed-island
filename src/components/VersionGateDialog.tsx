import React, { useMemo, useState } from "react";
import { useI18n } from "../i18n/react.jsx";
import Dialog from "./Dialog.jsx";
import { Coin } from "./Coin.jsx";
import { BookDeckGlyph, EditionPairGlyph, MemoryCardArt } from "./IslandGlyphs.jsx";
import { LEGACY_GRANT_RULES, LEGACY_V1_PATH, describeLegacyPayload } from "../storage/legacy-bridge.js";
import { parseSavePayload, saveEditionOf } from "../storage/save-archive.js";
import { playClick } from "../utils/sound.js";
import type { LegacyValuationReport } from "../domain/types.ts";

function RichBold({ text }: { text: string }) {
  return (
    <>
      {text.split(/\*\*([^*]+)\*\*/g).map((part, idx) =>
        idx % 2 === 1 ? <b key={idx}>{part}</b> : <React.Fragment key={idx}>{part}</React.Fragment>,
      )}
    </>
  );
}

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
  const { lang, t, tx } = useI18n();
  const locale = lang === "ja" ? "ja-JP" : lang === "en" ? "en-US" : "zh-CN";
  const fmt = (n: number | undefined | null) => Number(n || 0).toLocaleString(locale);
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

  const activeSource = pasteMode ? pastedPreview : legacy;
  const displaySource = activeSource || legacy;
  if (!displaySource) return null;

  const report = displaySource.grant;
  const bd = report.breakdown;
  const pastePending = pasteMode && !pastedPreview;

  async function handleJoin(event: React.MouseEvent<HTMLButtonElement>) {
    if (joining) return;
    const sourceEl = event.currentTarget;
    if (pasteMode) {
      const trimmed = pastedCode.trim();
      if (!trimmed) {
        setError(t("请先粘贴经典版记忆卡码或备份文本。"));
        return;
      }
      if (!pastedPreview) {
        setError(t("未能识别为有效的经典版记忆卡码，请核对是否完整复制。"));
        return;
      }
    }
    playClick();
    setJoining(true);
    setError("");
    try {
      await onJoin?.(sourceEl, pasteMode ? pastedCode.trim() : undefined);
    } catch (err) {
      setError(err instanceof Error ? tx(err.message) : t("领取失败，请稍后重试。"));
    } finally {
      setJoining(false);
    }
  }

  return (
    <Dialog title={t("双记忆卡独立存档 · 老玩家启程礼")} wide onClose={joining ? undefined : onLater}>
      <div className="edition-gate">
        <p className="eg-lead">
          <EditionPairGlyph size={18} />
          <span>
            <RichBold text={t("新版「Book!」与经典版采用**双记忆卡独立存档**。你在经典版的集卡进度与余额会原样保留，随时可一键返回继续游玩。")} />
          </span>
        </p>

        <div className="eg-choices">
          <article className="eg-card is-v1">
            <MemoryCardArt used={[true, false, false, false]} edition={t("经典版")} />
            <div className="eg-card-body">
              <h3>{t("保留经典版")}</h3>
              <ul>
                <li><span>{t("已收录图鉴")}</span><b>{displaySource.uniqueCards} / {displaySource.collectibleTotal}</b></li>
                <li><span>{t("全幅异画")}</span><b>{displaySource.altCards}</b></li>
                <li><span>{t("累计藏卡")}</span><b>{t("{count} 张", { count: displaySource.totalCopies })}</b></li>
                <li><span>{t("经典版余额")}</span><b className="gi-coins"><Coin size="xs" />{fmt(displaySource.coins)}</b></li>
              </ul>
              <p>{t("经典版商店、玩法与存档零改动，绝不迁移或覆盖任何旧卡。")}</p>
              <a className="secondary" href={LEGACY_V1_PATH} onClick={() => playClick()}>
                {t("一键返回经典版")}
              </a>
            </div>
          </article>

          <article className="eg-card is-v2">
            <MemoryCardArt used={[false, false, false, false]} edition={t("Book! 新版")} />
            <div className="eg-card-body">
              <h3>
                <BookDeckGlyph size={16} /> {t("集卡价值折算启程礼")}
              </h3>
              <ul className="eg-grant">
                <li>
                  <span>{t("启程基础礼金")}</span>
                  <b className="gi-coins"><Coin size="xs" />+{fmt(bd.baseGrant)}</b>
                </li>
                <li>
                  <span>
                    {t("图鉴稀有度计价（SS:{ss} S:{s} A:{a}）", {
                      ss: bd.catalogRarityCounts.SS,
                      s: bd.catalogRarityCounts.S,
                      a: bd.catalogRarityCounts.A,
                    })}
                  </span>
                  <b className="gi-coins"><Coin size="xs" />+{fmt(bd.catalogRarityPart)}</b>
                </li>
                <li>
                  <span>
                    {t("全幅异画珍藏（{count} 种）", { count: displaySource.altCards })}
                  </span>
                  <b className="gi-coins"><Coin size="xs" />+{fmt(bd.altArtPart)}</b>
                </li>
                <li>
                  <span>
                    {t("多余重复副本")}{bd.duplicateCapped ? t("（封顶 {cap}）", { cap: LEGACY_GRANT_RULES.duplicateCap }) : ""}
                  </span>
                  <b className="gi-coins"><Coin size="xs" />+{fmt(bd.duplicatePart)}</b>
                </li>
                <li>
                  <span>
                    {t("经典版余额 20% 折算")}{bd.walletCapped ? t("（封顶 {cap}）", { cap: LEGACY_GRANT_RULES.walletCap }) : ""}
                  </span>
                  <b className="gi-coins"><Coin size="xs" />+{fmt(bd.walletPart)}</b>
                </li>
                <li className="eg-total">
                  <span>
                    {t("启程礼总额")}
                    {report.floored
                      ? t("（保底 {min}）", { min: report.minFloor })
                      : report.capped
                        ? t("（封顶 {cap}）", { cap: fmt(report.maxCap) })
                        : ""}
                  </span>
                  <b><Coin size="sm" /> {fmt(report.total)}</b>
                </li>
              </ul>

              <div className="eg-cta-row">
                <button type="button" className="gold-btn" disabled={joining || pastePending} onClick={handleJoin}>
                  {joining ? t("正在发放…") : pastePending ? t("请先粘贴有效记忆卡码") : (<>{t("启程 Book! · 领")} <Coin size="xs" /> {fmt(report.total)}</>)}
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
                  {pasteMode ? t("使用本机自动识别") : t("跨设备粘贴记忆卡码")}
                </button>
              </div>
            </div>
          </article>
        </div>

        {pasteMode && (
          <div className="gi-wmodal-stage-pad">
            <label style={{ display: "grid", gap: "6px", fontSize: "13px" }}>
              <span>{t("粘贴跨设备经典版记忆卡码（GI1-...）或导出的备份文本：")}</span>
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
                {t("未检测到有效的经典版记忆卡进度（仅支持经典版记忆卡码，不支持新版存档）。")}
              </p>
            )}
          </div>
        )}

        {error && <p className="eg-error" role="alert">{tx(error)}</p>}

        <div className="eg-foot">
          <span>
            {t("每份经典版记忆卡可领取一次启程礼（保底")} <Coin size="xs" />100 {t("～ 封顶")} <Coin size="xs" />1,200{t("）。之后可在「游戏设置 · 记忆卡」随时回经典版。")}
          </span>
          <button type="button" className="secondary" disabled={joining} onClick={() => { playClick(); onLater?.(); }}>
            {t("稍后决定")}
          </button>
        </div>
      </div>
    </Dialog>
  );
}
