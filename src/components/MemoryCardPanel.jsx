import React, { useCallback, useEffect, useRef, useState } from "react";
import { Check, Copy } from "lucide-react";
import { Coin } from "./Pack";
import {
  DownloadScrollGlyph,
  EditionPairGlyph,
  EraseBlockGlyph,
  FragmentScanGlyph,
  ImportSealGlyph,
  KeyCodeGlyph,
  MemoryBlockGlyph,
  MemoryCardArt,
  ShieldLockGlyph,
  UndoArcGlyph,
} from "./IslandGlyphs";
import {
  captureCurrentArchive,
  exportLocalMemoryCard,
  getPersistenceStatus,
  hasLocalRollback,
  joinFromLegacyV1,
  legacyJoinStatus,
  loadArchiveIntoCurrentSave,
  localStorageHealth,
  peekLegacyV1Save,
  requestPersistentStorage,
  restoreLegacyV1Fragment,
  scanMemoryCardFragments,
  undoLocalImport,
} from "../storage/game-api";
import {
  buildMemoryCodeFromServerSnapshot,
  downloadSaveArchive,
  markBackupCompleted,
  parseSavePayload,
  readBackupMeta,
  saveEditionOf,
} from "../storage/save-archive";
import {
  AUTO_SLOT_ID,
  deleteSlot,
  deleteSlots,
  firstEmptyManualSlot,
  listSlots,
  markSlotExported,
  readSlotArchive,
  slotsOlderThan,
  writeAutoSlot,
  writeSlot,
} from "../storage/memory-slots";
import { LEGACY_V1_PATH, describeLegacyPayload } from "../storage/legacy-bridge";
import { summarizeProgress } from "../storage/memory-code";
import { copyTextToClipboard } from "../utils/share-export";
import { playClick, playGainMaterialize } from "../utils/sound";

const fmt = (n) => Number(n || 0).toLocaleString("zh-CN");

function formatWhen(ts) {
  if (!ts) return "—";
  const diffMin = Math.floor((Date.now() - ts) / 60000);
  if (diffMin < 1) return "刚刚";
  if (diffMin < 60) return `${diffMin} 分钟前`;
  return new Date(ts).toLocaleString("zh-CN", { month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit" });
}

function slotFilename(slotId, savedAt) {
  const d = new Date(savedAt || Date.now());
  const pad = (n) => String(n).padStart(2, "0");
  const stamp = `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}-${pad(d.getHours())}${pad(d.getMinutes())}`;
  const name = slotId === AUTO_SLOT_ID ? "auto" : `block${slotId}`;
  return `greed-island-memory-card-${name}-${stamp}.gi-save.json`;
}

function blockTitle(id) {
  return id === AUTO_SLOT_ID ? "区块 0 · 自动存档" : `区块 ${id}`;
}

/** Two-tap confirmation for overwrite / load / erase, like a console prompt. */
function useArmed() {
  const [armed, setArmed] = useState(null);
  const timer = useRef(null);
  const arm = useCallback((key) => {
    clearTimeout(timer.current);
    setArmed(key);
    timer.current = setTimeout(() => setArmed(null), 4000);
  }, []);
  useEffect(() => () => clearTimeout(timer.current), []);
  return [armed, arm, () => setArmed(null)];
}

export default function MemoryCardPanel({
  session = null,
  collection = [],
  history = [],
  isLocalActive = true,
  onSaveChanged = null,
  onBackupUpdated = null,
  onNavigate = null,
}) {
  const [slots, setSlots] = useState([]);
  const [busy, setBusy] = useState("");
  const [armed, arm, disarm] = useArmed();
  const [status, setStatus] = useState("");
  const [failure, setFailure] = useState("");
  const [cleanup, setCleanup] = useState(null); // { reason, older: [] }

  const [persistInfo, setPersistInfo] = useState(null);
  const [health, setHealth] = useState(null);
  const [backupMeta, setBackupMeta] = useState(readBackupMeta);
  const [canUndo, setCanUndo] = useState(false);

  const [memoryCode, setMemoryCode] = useState("");
  const [codeCopied, setCodeCopied] = useState(false);
  const [importInput, setImportInput] = useState("");
  const [preview, setPreview] = useState(null);
  const [legacyImport, setLegacyImport] = useState(null);
  const fileInputRef = useRef(null);

  const [fragments, setFragments] = useState(null);
  const [legacy, setLegacy] = useState(null);
  const [legacyJoined, setLegacyJoined] = useState(null);

  const currentSummary = summarizeProgress({
    username: session?.user?.username ?? null,
    coins: session?.coins ?? 0,
    luck: session?.luck ?? 0,
    starterClaimed: Boolean(session?.starterClaimed),
    collection,
  });

  const reloadSlots = useCallback(async () => {
    setSlots(await listSlots());
  }, []);

  useEffect(() => {
    let cancelled = false;
    reloadSlots();
    Promise.all([
      getPersistenceStatus("local:v2"),
      isLocalActive ? localStorageHealth().catch(() => null) : Promise.resolve(null),
      isLocalActive ? hasLocalRollback().catch(() => false) : Promise.resolve(false),
      peekLegacyV1Save().catch(() => null),
      isLocalActive ? Promise.resolve(null) : legacyJoinStatus().catch(() => null),
    ]).then(([persist, storage, rollbackReady, legacySave, serverLegacy]) => {
      if (cancelled) return;
      setPersistInfo(persist);
      setHealth(storage);
      setCanUndo(Boolean(rollbackReady));
      setLegacy(legacySave);
      setLegacyJoined(serverLegacy ? Boolean(serverLegacy.joined) : null);
    });
    return () => {
      cancelled = true;
    };
  }, [isLocalActive, reloadSlots]);

  const joined = isLocalActive ? Boolean(session?.legacyJoin) : Boolean(legacyJoined);

  async function run(key, task) {
    if (busy) return;
    setBusy(key);
    setFailure("");
    setStatus("");
    try {
      await task();
    } catch (err) {
      setFailure(err?.message || "操作失败，请重试。");
    } finally {
      setBusy("");
      disarm();
    }
  }

  function noteBackup() {
    const next = markBackupCompleted();
    setBackupMeta(next);
    onBackupUpdated?.(next);
  }

  /** Before anything replaces the live save, park it in the auto block. */
  async function checkpointCurrent(note) {
    if (!session?.user?.id) return;
    try {
      const archive = await captureCurrentArchive({ session, collection, history });
      await writeAutoSlot(archive, { force: true, note });
    } catch {
      /* the local rollback copy still exists */
    }
  }

  const handleSaveToSlot = (slot) => {
    const key = `save:${slot.id}`;
    if (!slot.empty && armed !== key) {
      playClick();
      arm(key);
      return;
    }
    run(key, async () => {
      playClick();
      const archive = await captureCurrentArchive({ session, collection, history });
      const written = await writeSlot(slot.id, archive);
      await reloadSlots();
      playGainMaterialize();
      setStatus(
        written.persisted
          ? `已存入${blockTitle(slot.id)}。`
          : `已存入${blockTitle(slot.id)}，但浏览器拒绝长期保存，刷新后会消失，请写出到本机文件。`,
      );
    });
  };

  const handleLoadSlot = (slot) => {
    const key = `load:${slot.id}`;
    if (armed !== key) {
      playClick();
      arm(key);
      return;
    }
    run(key, async () => {
      const archive = await readSlotArchive(slot.id);
      if (!archive) throw new Error("这个区块是空的。");
      if (slot.id !== AUTO_SLOT_ID) await checkpointCurrent("读档前自动留存");
      await loadArchiveIntoCurrentSave(archive);
      if (isLocalActive) setCanUndo(true);
      await onSaveChanged?.();
      await reloadSlots();
      playGainMaterialize();
      setStatus(`已读取${blockTitle(slot.id)}。读档前的进度留在区块 0${isLocalActive ? "，也可以撤销这次读取" : ""}。`);
    });
  };

  const handleEraseSlot = (slot) => {
    const key = `erase:${slot.id}`;
    if (armed !== key) {
      playClick();
      arm(key);
      return;
    }
    run(key, async () => {
      await deleteSlot(slot.id);
      await reloadSlots();
      setStatus(`${blockTitle(slot.id)}已抹除。`);
    });
  };

  const handleExportSlot = (slot) =>
    run(`export:${slot.id}`, async () => {
      playClick();
      const archive = await readSlotArchive(slot.id);
      if (!archive) throw new Error("这个区块是空的。");
      downloadSaveArchive(archive, slotFilename(slot.id, slot.savedAt));
      await markSlotExported(slot.id);
      noteBackup();
      const older = await slotsOlderThan(slot.savedAt);
      await reloadSlots();
      setStatus(`${blockTitle(slot.id)}已写出到本机文件。`);
      setCleanup(older.length > 0 ? { reason: `${blockTitle(slot.id)}已保存到本机`, older } : null);
    });

  const handleExportCurrent = () =>
    run("export:current", async () => {
      playClick();
      const archive = await captureCurrentArchive({ session, collection, history });
      const now = Date.now();
      downloadSaveArchive(archive, slotFilename("now", now));
      noteBackup();
      const older = await slotsOlderThan(now);
      setStatus("当前进度已写出到本机文件（.gi-save.json，已加密封印）。");
      setCleanup(older.length > 0 ? { reason: "当前进度已保存到本机", older } : null);
    });

  const handleCleanup = () =>
    run("cleanup", async () => {
      await deleteSlots(cleanup.older.map((s) => s.id));
      await reloadSlots();
      setStatus(`已抹除 ${cleanup.older.length} 个更早的区块。`);
      setCleanup(null);
    });

  const handleMemoryCode = () =>
    run("code", async () => {
      playClick();
      const code = isLocalActive
        ? (await exportLocalMemoryCard()).memoryCode
        : buildMemoryCodeFromServerSnapshot({ session, collection });
      setMemoryCode(code);
      noteBackup();
      try {
        await copyTextToClipboard(code);
        setCodeCopied(true);
        setTimeout(() => setCodeCopied(false), 2400);
        setStatus("记忆码已生成并复制。它只记录藏卡、金币与奇运，不含 Book! 布阵与开包手札。");
      } catch {
        setStatus("记忆码已生成，可手动全选复制。");
      }
    });

  function inspectRawPayload(rawText) {
    setFailure("");
    setStatus("");
    setLegacyImport(null);
    try {
      const parsed = parseSavePayload(rawText);
      if (saveEditionOf(parsed) !== 2) {
        setPreview(null);
        setLegacyImport({ raw: rawText, legacy: describeLegacyPayload(parsed) });
        return;
      }
      setPreview({ raw: rawText, parsed });
    } catch (err) {
      setPreview(null);
      setFailure(err?.message || "记忆卡校验未通过，无法读取。");
    }
  }

  function handleFileSelected(event) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const text = String(reader.result ?? "");
      setImportInput(text.length <= 600 ? text : `[已读取记忆卡文件：${file.name}]`);
      inspectRawPayload(text);
    };
    reader.onerror = () => setFailure("读取文件失败，请重试。");
    reader.readAsText(file, "utf-8");
  }

  const handleConfirmImport = () =>
    run("import", async () => {
      await checkpointCurrent("读档前自动留存");
      await loadArchiveIntoCurrentSave(preview.raw);
      playGainMaterialize();
      setPreview(null);
      setImportInput("");
      if (isLocalActive) setCanUndo(true);
      await onSaveChanged?.();
      await reloadSlots();
      setStatus("记忆卡已读取。读取前的进度留在区块 0。");
    });

  const handleUndo = () =>
    run("undo", async () => {
      playClick();
      await undoLocalImport();
      setCanUndo(false);
      await onSaveChanged?.();
      setStatus("已撤销上次读取，回到读取前的进度。");
    });

  const handleJoin = (payload) =>
    run("join", async () => {
      playClick();
      const res = await joinFromLegacyV1(payload ? { payload } : {});
      playGainMaterialize();
      setLegacyImport(null);
      setImportInput("");
      if (!isLocalActive) setLegacyJoined(true);
      await onSaveChanged?.();
      setStatus(`已加入 v2：根据第一版收集进度获得 ${fmt(res.grantCoins)} 金币。第一版存档保持原样。`);
    });

  const handleScan = () =>
    run("scan", async () => {
      playClick();
      const list = await scanMemoryCardFragments();
      setFragments(list.filter((f) => !f.isCurrent));
    });

  const handleParkFragment = (fragment) =>
    run(`park:${fragment.key}`, async () => {
      const target = await firstEmptyManualSlot();
      if (!target) throw new Error("三个区块都已使用，请先抹除一个区块。");
      await writeSlot(target, fragment.archive, { note: "碎片恢复" });
      await reloadSlots();
      setStatus(`碎片已存入${blockTitle(target)}，可以在上方读取。`);
    });

  const handleRestoreV1Fragment = (fragment) =>
    run(`v1:${fragment.key}`, async () => {
      await restoreLegacyV1Fragment(fragment.profileId);
      setLegacy(await peekLegacyV1Save().catch(() => null));
      setStatus("已把这份第一版存档设为第一版的当前存档（原有档案全部保留）。前往第一版即可继续。");
    });

  async function handleRequestPersist() {
    playClick();
    await requestPersistentStorage();
    setPersistInfo(await getPersistenceStatus("local:v2"));
  }

  const used = slots.map((s) => !s.empty);
  const volatile = Boolean(health?.probe?.volatile);
  const tampered = health?.read?.tampered?.length > 0;

  return (
    <section className="memory-card-panel mcx" aria-label="记忆卡">
      <div className="mcx-head">
        <MemoryCardArt used={used} />
        <div className="mcx-head-copy">
          <h3>
            记忆卡 <small>MEMORY CARD</small>
          </h3>
          <p>
            四个区块：区块 0 在每次拆包后自动刷新，区块 1–3 由你手动存档、读档或写出到本机。所有区块与写出的文件都经过加密封印，改动即失效。
          </p>
          <span className="mc-backup-stamp">
            上次写出到本机：{backupMeta.lastBackupAt ? formatWhen(Date.parse(backupMeta.lastBackupAt)) : "尚未写出"}
          </span>
        </div>
      </div>

      {(volatile || tampered) && (
        <div className="mcx-alert" role="alert">
          <ShieldLockGlyph size={16} />
          <span>
            {volatile ? (
              <>
                <strong>记忆卡未插入：</strong>这个浏览器不允许网站保存数据（可能开启了无痕浏览或“阻止所有 Cookie”）。刷新或关闭页面后进度会消失，请立刻写出到本机文件。
              </>
            ) : (
              <>
                <strong>记忆卡封印受损：</strong>本机存档有被改动的副本，已拒绝读取。可从下方区块或碎片扫描中恢复。
              </>
            )}
          </span>
        </div>
      )}

      <div className="mc-health-strip">
        <div className="mc-health-copy">
          <ShieldLockGlyph size={15} />
          {isLocalActive ? (
            <span>
              <strong>{persistInfo?.persisted ? "浏览器已授予持久保存" : "本机保存（IndexedDB + 镜像双写）"}</strong>
              {persistInfo?.isSafari && (
                <em className="mc-warn-note">
                  {" "}· Safari 会清理 7 天未访问网站的数据；主屏幕 App 与 Safari 标签页的记忆卡互不相通
                </em>
              )}
            </span>
          ) : (
            <span>
              <strong>
                {session?.user?.kind === "account" ? `云端账号存档（${session.user.username}）` : "云端游客存档"}
              </strong>
              <em> · 区块保存在本机浏览器，可随时读回云端</em>
            </span>
          )}
        </div>
        {isLocalActive && persistInfo?.persistSupported && !persistInfo?.persisted && (
          <button type="button" className="secondary mc-mini-btn" onClick={handleRequestPersist}>
            申请持久保存
          </button>
        )}
      </div>

      <div className="mcx-blocks" role="list">
        {slots.map((slot) => {
          const s = slot.summary;
          const isAuto = slot.id === AUTO_SLOT_ID;
          return (
            <article key={slot.id} role="listitem" className={"mcx-block" + (slot.empty ? " is-empty" : "") + (isAuto ? " is-auto" : "")}>
              <header>
                <MemoryBlockGlyph size={15} />
                <strong>{blockTitle(slot.id)}</strong>
                <small>{slot.empty ? "空白" : formatWhen(slot.savedAt)}</small>
              </header>
              {slot.empty ? (
                <p className="mcx-empty-note">{isAuto ? "拆开下一包后自动写入。" : "存入当前进度，留一个可以随时回来的存档点。"}</p>
              ) : (
                <dl className="mcx-stats">
                  <div><dt>金币</dt><dd>{fmt(s?.coins)}</dd></div>
                  <div><dt>图鉴</dt><dd>{s?.uniqueCards ?? 0} / {s?.collectibleCount ?? 0}</dd></div>
                  <div><dt>异画</dt><dd>{s?.altCards ?? 0}</dd></div>
                  <div><dt>手札</dt><dd>{s?.openingsCount ?? 0}</dd></div>
                </dl>
              )}
              {!slot.empty && (slot.note || slot.exportedAt > 0 || slot.sourceMode === "server") && (
                <p className="mcx-tags">
                  {slot.note && <span>{slot.note}</span>}
                  {slot.sourceMode === "server" && <span>来自云端</span>}
                  {slot.exportedAt > 0 && <span>已写出到本机</span>}
                </p>
              )}
              <div className="mcx-actions">
                {!isAuto && (
                  <button type="button" className="gold-btn" disabled={!session?.user?.id || Boolean(busy)} onClick={() => handleSaveToSlot(slot)}>
                    {armed === `save:${slot.id}` ? "再点一次覆盖" : "存入"}
                  </button>
                )}
                {!slot.empty && (
                  <>
                    <button type="button" className="secondary" disabled={Boolean(busy)} onClick={() => handleLoadSlot(slot)}>
                      {armed === `load:${slot.id}` ? "再点一次读取" : "读取"}
                    </button>
                    <button type="button" className="secondary" disabled={Boolean(busy)} onClick={() => handleExportSlot(slot)}>
                      <DownloadScrollGlyph size={14} />
                      <span>写出</span>
                    </button>
                    <button type="button" className="secondary mcx-erase" disabled={Boolean(busy)} onClick={() => handleEraseSlot(slot)} aria-label={`抹除${blockTitle(slot.id)}`}>
                      <EraseBlockGlyph size={14} />
                      {armed === `erase:${slot.id}` && <span>确认抹除</span>}
                    </button>
                  </>
                )}
              </div>
            </article>
          );
        })}
      </div>

      {cleanup && (
        <div className="mcx-cleanup" role="region" aria-label="清理更早的区块">
          <p>
            <strong>{cleanup.reason}。</strong>
            下面 {cleanup.older.length} 个更早的区块已经可以抹除：
            {cleanup.older.map((s) => ` ${blockTitle(s.id)}（${formatWhen(s.savedAt)}）`).join("、")}
          </p>
          <div className="mcx-actions">
            <button type="button" className="secondary" onClick={() => setCleanup(null)}>保留</button>
            <button type="button" className="gold-btn" disabled={Boolean(busy)} onClick={handleCleanup}>抹除更早的区块</button>
          </div>
        </div>
      )}

      <div className="mc-action-grid">
        <div className="mc-action-card">
          <div className="mc-ac-head">
            <DownloadScrollGlyph size={16} />
            <strong>写出当前进度到本机</strong>
          </div>
          <p>完整加密的记忆卡文件，含全部藏卡、Book! 布阵与开包手札。换设备或清理浏览器前务必写出一份。</p>
          <button type="button" className="gold-btn mc-btn" disabled={!session?.user?.id || Boolean(busy)} onClick={handleExportCurrent}>
            <DownloadScrollGlyph size={15} />
            <span>写出记忆卡文件</span>
          </button>
        </div>
        <div className="mc-action-card">
          <div className="mc-ac-head">
            <KeyCodeGlyph size={16} />
            <strong>猎人记忆码</strong>
          </div>
          <p>一行短码，记录藏卡、金币与奇运，适合在聊天或备忘录里转存。</p>
          <button type="button" className="secondary mc-btn" disabled={!session?.user?.id || Boolean(busy)} onClick={handleMemoryCode}>
            <KeyCodeGlyph size={15} />
            <span>生成并复制记忆码</span>
          </button>
        </div>
      </div>

      {memoryCode && (
        <div className="mc-code-output">
          <div className="mc-code-meta">
            <span>记忆码 · {memoryCode.replace(/-/g, "").length} 字符</span>
            <button
              type="button"
              className="secondary mc-copy-btn"
              onClick={async () => {
                try {
                  await copyTextToClipboard(memoryCode);
                  setCodeCopied(true);
                  setTimeout(() => setCodeCopied(false), 2200);
                } catch {
                  setFailure("复制失败，请手动选中复制。");
                }
              }}
            >
              {codeCopied ? <Check size={13} /> : <Copy size={13} />}
              <span>{codeCopied ? "已复制" : "再次复制"}</span>
            </button>
          </div>
          <textarea readOnly rows={2} value={memoryCode} aria-label="猎人记忆码" onFocus={(e) => e.currentTarget.select()} />
        </div>
      )}

      <div className="mc-import-zone">
        <div className="mc-import-head">
          <h4>
            <ImportSealGlyph size={15} />
            <span>读取记忆卡文件或记忆码</span>
          </h4>
          {isLocalActive && canUndo && (
            <button type="button" className="secondary mc-undo-btn" disabled={Boolean(busy)} onClick={handleUndo}>
              <UndoArcGlyph size={14} />
              <span>撤销上次读取</span>
            </button>
          )}
        </div>
        <div className="mc-import-controls">
          <textarea
            rows={2}
            value={importInput}
            placeholder="粘贴 GI1- 开头的记忆码，或选择 .gi-save.json 记忆卡文件"
            aria-label="记忆码或记忆卡内容"
            onChange={(e) => {
              setImportInput(e.target.value);
              setPreview(null);
              setLegacyImport(null);
              setFailure("");
            }}
          />
          <div className="mc-import-btns">
            <button
              type="button"
              className="secondary mc-btn"
              disabled={!importInput.trim() || Boolean(busy)}
              onClick={() => {
                playClick();
                inspectRawPayload(importInput);
              }}
            >
              <ShieldLockGlyph size={14} />
              <span>验封预览</span>
            </button>
            <button
              type="button"
              className="secondary mc-btn"
              disabled={Boolean(busy)}
              onClick={() => {
                playClick();
                fileInputRef.current?.click();
              }}
            >
              <ImportSealGlyph size={14} />
              <span>选择文件</span>
            </button>
            <input ref={fileInputRef} type="file" accept=".json,.gi-save.json,application/json" hidden onChange={handleFileSelected} />
          </div>
        </div>

        {preview && (
          <div className="mc-preview-box" role="region" aria-label="读取前对比">
            <div className="mc-preview-banner">
              <ShieldLockGlyph size={14} />
              <span>
                封印完好 ·{" "}
                {preview.parsed.kind === "archive" ? `记忆卡文件（${preview.parsed.summary.openingsCount ?? 0} 条手札）` : "记忆码（不含 Book! 布阵与手札）"}
              </span>
            </div>
            <div className="mc-diff-grid">
              {[["当前进度", currentSummary, ""], ["即将读取", preview.parsed.summary, " is-incoming"]].map(([label, sum, cls]) => (
                <div key={label} className={"mc-diff-col" + cls}>
                  <small>{label}</small>
                  <ul>
                    <li><span>金币</span><b>{fmt(sum.coins)}</b></li>
                    <li><span>奇运</span><b>{sum.luck} / 100</b></li>
                    <li><span>图鉴</span><b>{sum.uniqueCards} / {sum.collectibleCount}</b></li>
                    <li><span>异画</span><b>{sum.altCards}</b></li>
                  </ul>
                </div>
              ))}
            </div>
            <div className="mc-preview-actions">
              <button type="button" className="secondary" disabled={Boolean(busy)} onClick={() => setPreview(null)}>取消</button>
              <button type="button" className="gold-btn" disabled={Boolean(busy)} onClick={handleConfirmImport}>
                {busy === "import" ? "正在读取…" : "读取这张记忆卡"}
              </button>
            </div>
          </div>
        )}

        {legacyImport && (
          <div className="mcx-cleanup" role="region" aria-label="第一版记忆卡">
            <p>
              <strong>这是第一版（v1）的记忆卡。</strong>
              两个版本的存档相互独立，不能直接读入 Book! 版。
              {legacyImport.legacy && (
                <>
                  {" "}它收录了 {legacyImport.legacy.uniqueCards} 种卡（{legacyImport.legacy.altCards} 张异画），
                  可以兑换 <b>{fmt(legacyImport.legacy.grant.total)} 金币</b> 的加入补给。
                </>
              )}
            </p>
            <div className="mcx-actions">
              <button type="button" className="secondary" onClick={() => setLegacyImport(null)}>取消</button>
              {legacyImport.legacy && !joined && (
                <button type="button" className="gold-btn" disabled={Boolean(busy)} onClick={() => handleJoin(legacyImport.raw)}>
                  用它兑换加入补给
                </button>
              )}
            </div>
          </div>
        )}
      </div>

      {legacy && (
        <div className="mcx-legacy">
          <EditionPairGlyph size={20} />
          <div>
            <strong>第一版记忆卡</strong>
            <span>
              收录 {legacy.uniqueCards} / {legacy.collectibleTotal} · 异画 {legacy.altCards} · 余额 {fmt(legacy.coins)} J。第一版与 Book! 版各自独立保存。
            </span>
          </div>
          <div className="mcx-actions">
            <a className="secondary" href={LEGACY_V1_PATH} onClick={() => playClick()}>前往第一版</a>
            {!joined && !legacy.claimedOnDevice && (
              <button type="button" className="gold-btn" disabled={!session?.user?.id || Boolean(busy)} onClick={() => handleJoin()}>
                <Coin size="sm" /> 加入补给 +{fmt(legacy.grant.total)}
              </button>
            )}
          </div>
        </div>
      )}

      <div className="mcx-rescue">
        <div className="mc-import-head">
          <h4>
            <FragmentScanGlyph size={15} />
            <span>扫描记忆卡碎片</span>
          </h4>
          <button type="button" className="secondary mc-mini-btn" disabled={Boolean(busy)} onClick={handleScan}>
            {busy === "scan" ? "扫描中…" : fragments ? "重新扫描" : "开始扫描"}
          </button>
        </div>
        <p className="mcx-empty-note">
          存档突然回到起点时，旧进度常常还留在这台设备的备份副本里。扫描只读取、不改动任何数据。
        </p>
        {fragments && fragments.length === 0 && <p className="mcx-empty-note">没有发现其他存档碎片。</p>}
        {fragments && fragments.length > 0 && (
          <ul className="mcx-fragments">
            {fragments.map((f) => (
              <li key={f.key}>
                <span className={"mcx-edition e" + f.edition}>{f.edition === 1 ? "第一版" : "Book! 版"}</span>
                <span className="mcx-frag-copy">
                  图鉴 {f.uniqueCards} · 异画 {f.altCards} · {fmt(f.coins)} J · 手札 {f.openingsCount}
                  {f.updatedAt ? ` · ${formatWhen(f.updatedAt)}` : ""}
                </span>
                {f.edition === 2 && f.archive && (
                  <button type="button" className="secondary" disabled={Boolean(busy)} onClick={() => handleParkFragment(f)}>存入空区块</button>
                )}
                {f.edition === 1 && (
                  <button type="button" className="secondary" disabled={Boolean(busy)} onClick={() => handleRestoreV1Fragment(f)}>设为第一版当前存档</button>
                )}
              </li>
            ))}
          </ul>
        )}
      </div>

      <div className="mc-recovery-strip">
        <div className="mc-rec-copy">
          <KeyCodeGlyph size={15} />
          <span>
            <strong>存档丢失且找不回？</strong> 联系管理员领取补偿激活码，金币会直接计入当前存档。
          </span>
        </div>
        <button type="button" className="secondary mc-mini-btn" onClick={() => { playClick(); onNavigate?.("#recover"); }}>
          输入激活码
        </button>
      </div>

      {status && <p className="mc-status-ok" role="status">{status}</p>}
      {failure && <p className="mc-status-err" role="alert">{failure}</p>}
    </section>
  );
}
