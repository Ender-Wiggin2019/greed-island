import React, { useEffect, useRef, useState } from "react";
import { Check, Copy } from "lucide-react";
import Dialog from "./Dialog";
import CardLanguagePicker from "./CardLanguagePicker";
import {
  DownloadScrollGlyph,
  ImportSealGlyph,
  KeyCodeGlyph,
  MemoryCardGlyph,
  ShieldLockGlyph,
  UndoArcGlyph,
} from "./IslandGlyphs";
import {
  configureGame,
  exportLocalMemoryCard,
  getConfig,
  getPersistenceStatus,
  hasLocalRollback,
  importCloudSave,
  importLocalMemoryCard,
  quickValidate,
  requestPersistentStorage,
  undoLocalImport,
} from "../storage/game-api";
import {
  buildMemoryCodeFromServerSnapshot,
  createSaveArchiveFromServerSnapshot,
  downloadSaveArchive,
  markBackupCompleted,
  parseSavePayload,
  readBackupMeta,
} from "../storage/save-archive";
import { summarizeProgress } from "../storage/memory-code";
import { copyTextToClipboard } from "../utils/share-export";
import { playClick, playGainMaterialize } from "../utils/sound";

function formatShortTime(iso) {
  if (!iso) return "尚未备份";
  const ts = Date.parse(iso);
  if (!Number.isFinite(ts)) return "尚未备份";
  const diffMin = Math.floor((Date.now() - ts) / 60000);
  if (diffMin < 1) return "刚刚";
  if (diffMin < 60) return `${diffMin} 分钟前`;
  return new Date(ts).toLocaleString("zh-CN", {
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function formatBytes(bytes) {
  if (!Number.isFinite(bytes) || bytes < 0) return "";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export default function IslandSettings({
  session = null,
  collection = [],
  history = [],
  onSaveChanged = null,
  onBackupUpdated = null,
  onClose,
}) {
  const [initial] = useState(getConfig);
  const [mode, setMode] = useState(initial.mode);
  const [url, setUrl] = useState(initial.serverUrl);
  const [error, setError] = useState("");
  const [checking, setChecking] = useState(false);

  // Memory Card Persistence & Backup state
  const [persistInfo, setPersistInfo] = useState(null);
  const [requestingPersist, setRequestingPersist] = useState(false);
  const [backupMeta, setBackupMeta] = useState(readBackupMeta);
  const [memoryCode, setMemoryCode] = useState("");
  const [codeCopied, setCodeCopied] = useState(false);
  const [cardStatus, setCardStatus] = useState("");
  const [cardError, setCardError] = useState("");
  const [importInput, setImportInput] = useState("");
  const [preview, setPreview] = useState(null); // { raw, parsed }
  const [importing, setImporting] = useState(false);
  const [canUndo, setCanUndo] = useState(false);

  const fileInputRef = useRef(null);
  const isLocalActive = initial.mode === "local";

  const currentSummary = summarizeProgress({
    username: session?.user?.username ?? null,
    coins: session?.coins ?? 0,
    luck: session?.luck ?? 0,
    starterClaimed: Boolean(session?.starterClaimed),
    collection,
  });

  useEffect(() => {
    let cancelled = false;
    Promise.all([
      getPersistenceStatus("local"),
      isLocalActive ? hasLocalRollback().catch(() => false) : Promise.resolve(false),
    ]).then(([status, rollbackReady]) => {
      if (cancelled) return;
      setPersistInfo(status);
      setCanUndo(Boolean(rollbackReady));
    });
    return () => {
      cancelled = true;
    };
  }, [isLocalActive]);

  async function apply(event) {
    event.preventDefault();
    if (checking) return;
    setChecking(true);
    setError("");
    try {
      const result = await quickValidate({ mode, serverUrl: url });
      if (!result.ok) {
        setError(result.errors.map((issue) => issue.message).join(" "));
        return;
      }
      configureGame({ mode, serverUrl: mode === "server" ? result.serverUrl : undefined, confirm: true });
      onClose();
    } catch (err) {
      setError(err.message);
    } finally {
      setChecking(false);
    }
  }

  async function handleRequestPersist() {
    if (requestingPersist) return;
    playClick();
    setRequestingPersist(true);
    try {
      await requestPersistentStorage();
      const refreshed = await getPersistenceStatus("local");
      setPersistInfo(refreshed);
      setCardStatus(
        refreshed.persisted
          ? "浏览器已授予持久存储保护，本机记忆卡不会被自动清理。"
          : "浏览器暂未自动放行持久锁（将站点加入书签或主屏幕后可提升权限）；当前仍由双写镜像守护。",
      );
    } finally {
      setRequestingPersist(false);
    }
  }

  async function handleGenerateMemoryCode() {
    playClick();
    setCardError("");
    setCardStatus("");
    try {
      let code = "";
      if (isLocalActive) {
        const exported = await exportLocalMemoryCard();
        code = exported.memoryCode;
      } else {
        code = buildMemoryCodeFromServerSnapshot({ session, collection });
      }
      setMemoryCode(code);
      const nextMeta = markBackupCompleted();
      setBackupMeta(nextMeta);
      onBackupUpdated?.(nextMeta);
      try {
        await copyTextToClipboard(code);
        setCodeCopied(true);
        setCardStatus(`已生成并复制猎人记忆码（共 ${code.replace(/-/g, "").length} 字符，含 64 位封缄校验）。`);
        setTimeout(() => setCodeCopied(false), 2400);
      } catch {
        setCardStatus("猎人记忆码已生成，可手动全选复制保存。");
      }
    } catch (err) {
      setCardError(err?.message || "生成记忆码失败，请重试。");
    }
  }

  async function handleCopyExistingCode() {
    if (!memoryCode) return;
    playClick();
    try {
      await copyTextToClipboard(memoryCode);
      setCodeCopied(true);
      setTimeout(() => setCodeCopied(false), 2200);
    } catch {
      setCardError("复制失败，请手动选中文本框中的记忆码复制。");
    }
  }

  async function handleDownloadArchive() {
    playClick();
    setCardError("");
    setCardStatus("");
    try {
      let archive;
      if (isLocalActive) {
        const exported = await exportLocalMemoryCard();
        archive = exported.archive;
      } else {
        archive = createSaveArchiveFromServerSnapshot({ session, collection, history });
      }
      downloadSaveArchive(archive);
      const nextMeta = markBackupCompleted();
      setBackupMeta(nextMeta);
      onBackupUpdated?.(nextMeta);
      setCardStatus("已下载封缄完整记忆卡文件（.gi-save.json），含全部藏卡与历史手札。");
    } catch (err) {
      setCardError(err?.message || "下载存档文件失败，请重试。");
    }
  }

  function inspectRawPayload(rawText) {
    setCardError("");
    setCardStatus("");
    try {
      const parsed = parseSavePayload(rawText);
      setPreview({ raw: rawText, parsed });
    } catch (err) {
      setPreview(null);
      setCardError(err?.message || "记忆卡校验未通过，无法解析。");
    }
  }

  function handleFileSelected(event) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const text = String(reader.result ?? "");
      setImportInput(text.length <= 600 ? text : `[已读取存档文件：${file.name}]`);
      inspectRawPayload(text);
    };
    reader.onerror = () => setCardError("读取存档文件失败，请重试。");
    reader.readAsText(file, "utf-8");
  }

  async function handleConfirmImport() {
    if (!preview?.raw || importing) return;
    setImporting(true);
    setCardError("");
    setCardStatus("");
    try {
      if (isLocalActive) {
        const res = await importLocalMemoryCard(preview.raw);
        playGainMaterialize();
        setPreview(null);
        setImportInput("");
        setCanUndo(Boolean(res.canUndo));
        await onSaveChanged?.();
        setCardStatus("记忆卡载入完成，旧进度已自动留存于回滚槽，可随时撤销。");
      } else {
        await importCloudSave(preview.raw);
        playGainMaterialize();
        setPreview(null);
        setImportInput("");
        await onSaveChanged?.();
        setCardStatus("封缄记忆卡已校验并同步写入当前云端 D1 存档！");
      }
    } catch (err) {
      setCardError(err?.message || "载入记忆卡失败。");
    } finally {
      setImporting(false);
    }
  }

  async function handleUndoImport() {
    if (importing || !canUndo) return;
    playClick();
    setImporting(true);
    setCardError("");
    setCardStatus("");
    try {
      await undoLocalImport();
      setCanUndo(false);
      await onSaveChanged?.();
      setCardStatus("已撤销上次载入，恢复至覆盖前的猎人进度。");
    } catch (err) {
      setCardError(err?.message || "撤销失败。");
    } finally {
      setImporting(false);
    }
  }

  return (
    <Dialog
      title="游戏设置与记忆卡"
      wide
      onClose={checking || importing ? undefined : onClose}
      footer={
        <button
          type="submit"
          form="island-settings"
          className="gold-btn"
          disabled={checking || importing}
        >
          {checking ? "正在检查…" : "应用连接与语言设置"}
        </button>
      }
    >
      <div className="settings-stack">
        {/* Section 1: Core Language & Storage Mode */}
        <form id="island-settings" onSubmit={apply} className="island-settings">
          <div className="settings-grid-top">
            <CardLanguagePicker />
            <fieldset disabled={checking} className="settings-mode-box">
              <legend>存档位置</legend>
              <label>
                <input
                  type="radio"
                  name="mode"
                  value="local"
                  checked={mode === "local"}
                  onChange={() => setMode("local")}
                />
                <span>本机浏览器</span>
              </label>
              <label>
                <input
                  type="radio"
                  name="mode"
                  value="server"
                  checked={mode === "server"}
                  onChange={() => setMode("server")}
                />
                <span>加入服务器</span>
              </label>
            </fieldset>
          </div>

          {mode === "server" && (
            <label className="server-field">
              服务器地址
              <input
                type="url"
                value={url}
                disabled={checking}
                placeholder="留空使用当前站点"
                onChange={(e) => setUrl(e.target.value)}
              />
            </label>
          )}
          <p className="settings-mode-note">
            本机模式将金币、奇运与藏卡双写保存于当前浏览器；服务器模式由服务端托管进度，两处档案彼此独立。
          </p>
          {error && (
            <p role="alert" className="error">
              {error}
            </p>
          )}
        </form>

        {/* Section 2: Greed Island Memory Card — Persistence, Export & Tamper-Proof Restore */}
        <section className="memory-card-panel" aria-label="记忆卡存档与迁移">
          <div className="mc-header">
            <div className="mc-title-group">
              <span className="mc-icon-badge">
                <MemoryCardGlyph size={20} />
              </span>
              <div>
                <h3>
                  记忆卡 <small>MEMORY CARD</small>
                </h3>
                <p>防篡改封缄校验 · 短码跨设备秒传 · 完整文件离线备份</p>
              </div>
            </div>
            <span className="mc-backup-stamp">
              上次备份：{formatShortTime(backupMeta.lastBackupAt)}
            </span>
          </div>

          {/* Persistence Health Strip */}
          <div className="mc-health-strip">
            <div className="mc-health-copy">
              <ShieldLockGlyph size={15} />
              {isLocalActive ? (
                <span>
                  <strong>
                    {persistInfo?.persisted
                      ? "已启用浏览器持久保护"
                      : "双写镜像守护中（IndexedDB + 本地备份）"}
                  </strong>
                  {persistInfo?.usageBytes != null && (
                    <em> · 已用 {formatBytes(persistInfo.usageBytes)}</em>
                  )}
                  {persistInfo?.isSafari && !persistInfo?.isStandalone && (
                    <em className="mc-warn-note">
                      {" "}· Safari 建议添加到主屏幕或定期导出记忆码，防止 7 天清理
                    </em>
                  )}
                </span>
              ) : (
                <span>
                  <strong>
                    {session?.user?.kind === "account"
                      ? `云端账号自动存档中（${session.user.username} · D1）`
                      : "云端游客自动存档中（D1 托管 · 365 天持久会话）"}
                  </strong>
                  <em> · 注册通行证后可跨设备随时同步，也可导出记忆码离线备份</em>
                </span>
              )}
            </div>

            {isLocalActive && persistInfo?.persistSupported && !persistInfo?.persisted && (
              <button
                type="button"
                className="secondary mc-mini-btn"
                disabled={requestingPersist}
                onClick={handleRequestPersist}
              >
                {requestingPersist ? "申请中…" : "申请持久锁"}
              </button>
            )}
          </div>

          {/* Export Track A (Memory Code) + Track B (.gi-save.json File) */}
          <div className="mc-action-grid">
            <div className="mc-action-card">
              <div className="mc-ac-head">
                <KeyCodeGlyph size={16} />
                <strong>猎人记忆码（极短进度码）</strong>
              </div>
              <p>
                位级压缩全 166 张藏卡、异画、金币与奇运，带 64 位封缄防篡改，适合微信/备忘录跨设备秒传。
              </p>
              <button
                type="button"
                className="gold-btn mc-btn"
                disabled={!session}
                onClick={handleGenerateMemoryCode}
              >
                <KeyCodeGlyph size={15} />
                <span>生成并复制记忆码</span>
              </button>
            </div>

            <div className="mc-action-card">
              <div className="mc-ac-head">
                <DownloadScrollGlyph size={16} />
                <strong>完整记忆卡文件（.gi-save.json）</strong>
              </div>
              <p>
                无损打包全部藏卡、多档案与完整开包手札历史，附 256 位 HMAC-SHA256 封缄，防改动损坏。
              </p>
              <button
                type="button"
                className="secondary mc-btn"
                disabled={!session}
                onClick={handleDownloadArchive}
              >
                <DownloadScrollGlyph size={15} />
                <span>下载完整存档文件</span>
              </button>
            </div>
          </div>

          {/* Generated Memory Code Readout */}
          {memoryCode && (
            <div className="mc-code-output">
              <div className="mc-code-meta">
                <span>
                  已封缄记忆码 · <b>{memoryCode.replace(/-/g, "").length}</b> 字符（篡改任意字符均会被拦截）
                </span>
                <button
                  type="button"
                  className="secondary mc-copy-btn"
                  onClick={handleCopyExistingCode}
                >
                  {codeCopied ? <Check size={13} /> : <Copy size={13} />}
                  <span>{codeCopied ? "已复制" : "再次复制"}</span>
                </button>
              </div>
              <textarea
                readOnly
                rows={2}
                value={memoryCode}
                aria-label="生成的猎人记忆码"
                onFocus={(e) => e.currentTarget.select()}
              />
            </div>
          )}

          {/* Import / Restore Zone */}
          <div className="mc-import-zone">
            <div className="mc-import-head">
              <h4>
                <ImportSealGlyph size={15} />
                <span>载入记忆码或存档文件</span>
              </h4>
              {isLocalActive && canUndo && (
                <button
                  type="button"
                  className="secondary mc-undo-btn"
                  disabled={importing}
                  onClick={handleUndoImport}
                >
                  <UndoArcGlyph size={14} />
                  <span>撤销上次载入</span>
                </button>
              )}
            </div>

            <div className="mc-import-controls">
              <textarea
                rows={2}
                value={importInput}
                placeholder="在此粘贴 GI1-... 猎人记忆码，或点击右侧选择 .gi-save.json 存档文件"
                aria-label="粘贴记忆码或存档内容"
                onChange={(e) => {
                  setImportInput(e.target.value);
                  setPreview(null);
                  setCardError("");
                }}
              />
              <div className="mc-import-btns">
                <button
                  type="button"
                  className="secondary mc-btn"
                  disabled={!importInput.trim() || importing}
                  onClick={() => {
                    playClick();
                    inspectRawPayload(importInput);
                  }}
                >
                  <ShieldLockGlyph size={14} />
                  <span>验签预览</span>
                </button>
                <button
                  type="button"
                  className="secondary mc-btn"
                  disabled={importing}
                  onClick={() => {
                    playClick();
                    fileInputRef.current?.click();
                  }}
                >
                  <ImportSealGlyph size={14} />
                  <span>选择存档文件</span>
                </button>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".json,.gi-save.json,application/json"
                  hidden
                  onChange={handleFileSelected}
                />
              </div>
            </div>

            {/* Verified Pre-Import Side-by-Side Diff Preview */}
            {preview && (
              <div className="mc-preview-box" role="region" aria-label="记忆卡导入对比预览">
                <div className="mc-preview-banner">
                  <ShieldLockGlyph size={14} />
                  <span>
                    封缄校验通过 ·{" "}
                    {preview.parsed.kind === "archive"
                      ? `完整记忆卡文件（含 ${preview.parsed.summary.openingsCount ?? 0} 条手札）`
                      : "猎人记忆码（恢复全部藏卡与核心进度，不含旧开包流水）"}
                  </span>
                </div>

                <div className="mc-diff-grid">
                  <div className="mc-diff-col">
                    <small>当前进度</small>
                    <ul>
                      <li>
                        <span>金币</span>
                        <b>{currentSummary.coins.toLocaleString("zh-CN")}</b>
                      </li>
                      <li>
                        <span>奇运</span>
                        <b>{currentSummary.luck} / 100</b>
                      </li>
                      <li>
                        <span>图鉴</span>
                        <b>
                          {currentSummary.uniqueCards} / {currentSummary.collectibleCount}
                        </b>
                      </li>
                      <li>
                        <span>异画</span>
                        <b>{currentSummary.altCards}</b>
                      </li>
                    </ul>
                  </div>

                  <div className="mc-diff-col is-incoming">
                    <small>即将载入</small>
                    <ul>
                      <li>
                        <span>金币</span>
                        <b>{preview.parsed.summary.coins.toLocaleString("zh-CN")}</b>
                      </li>
                      <li>
                        <span>奇运</span>
                        <b>{preview.parsed.summary.luck} / 100</b>
                      </li>
                      <li>
                        <span>图鉴</span>
                        <b>
                          {preview.parsed.summary.uniqueCards} / {preview.parsed.summary.collectibleCount}
                        </b>
                      </li>
                      <li>
                        <span>异画</span>
                        <b>{preview.parsed.summary.altCards}</b>
                      </li>
                    </ul>
                  </div>
                </div>

                {!isLocalActive && (
                  <p className="mc-server-boundary-note">
                    封缄校验通过后将直接写入你当前的云端 D1 存档并覆盖旧进度，随后跨设备自动同步生效。
                  </p>
                )}

                <div className="mc-preview-actions">
                  <button
                    type="button"
                    className="secondary"
                    disabled={importing}
                    onClick={() => setPreview(null)}
                  >
                    取消
                  </button>
                  <button
                    type="button"
                    className="gold-btn"
                    disabled={importing}
                    onClick={handleConfirmImport}
                  >
                    {importing
                      ? "正在载入…"
                      : isLocalActive
                        ? "确认载入记忆卡（自动保留撤销点）"
                        : "确认导入并写入云端 D1 存档"}
                  </button>
                </div>
              </div>
            )}
          </div>

          <div className="mc-recovery-strip">
            <div className="mc-rec-copy">
              <KeyCodeGlyph size={15} />
              <span>
                <strong>历史存档意外丢失？</strong> 如已联系管理员领取一次性补偿恢复码，可前往初始化恢复页覆盖重置并领取对应金币。
              </span>
            </div>
            <button
              type="button"
              className="secondary mc-mini-btn"
              onClick={() => {
                playClick();
                onClose?.();
                window.location.hash = "#recover";
              }}
            >
              前往补偿恢复页
            </button>
          </div>

          {cardStatus && (
            <p className="mc-status-ok" role="status">
              {cardStatus}
            </p>
          )}
          {cardError && (
            <p className="mc-status-err" role="alert">
              {cardError}
            </p>
          )}
        </section>
      </div>
    </Dialog>
  );
}
