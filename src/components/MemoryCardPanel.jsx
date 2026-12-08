import React from "react";
import SharedMemoryCardPanel from "../../shared/ui/MemoryCardPanel.jsx";
import { Coin } from "./Pack";
import { DownloadScrollGlyph, EditionPairGlyph, ImportSealGlyph, KeyCodeGlyph, ShieldLockGlyph, UndoArcGlyph } from "./IslandGlyphs";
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
import * as slots from "../storage/memory-slots";
import { LEGACY_V1_PATH, V2_LOCAL_SCOPE, describeLegacyPayload } from "../storage/legacy-bridge";
import { summarizeProgress } from "../storage/memory-code";
import { copyTextToClipboard } from "../utils/share-export";
import { playClick, playGainMaterialize } from "../utils/sound";

const API = {
  captureCurrentArchive,
  exportLocalMemoryCard,
  getPersistenceStatus,
  hasLocalRollback,
  loadArchiveIntoCurrentSave,
  localStorageHealth,
  requestPersistentStorage,
  scanMemoryCardFragments,
  undoLocalImport,
  buildMemoryCodeFromServerSnapshot,
  downloadSaveArchive,
  markBackupCompleted,
  parseSavePayload,
  readBackupMeta,
  summarizeProgress,
  copyTextToClipboard,
  // Book! saves load here; first-edition saves are offered for the join grant.
  classifyPayload: (parsed) => (saveEditionOf(parsed) === 2 ? "ok" : "legacy"),
  slots,
};

const fmt = (n) => Number(n || 0).toLocaleString("zh-CN");

/** A first-edition memory card was pasted / picked in the Book! panel. */
function LegacyImportNotice({ info, joined, busy, onCancel, onJoin }) {
  return (
    <div className="mcx-cleanup" role="region" aria-label="第一版记忆卡">
      <p>
        <strong>这是第一版（v1）的记忆卡。</strong>
        两个版本的存档相互独立，不能直接读入 Book! 版。
        {info && (
          <>
            {" "}它收录了 {info.uniqueCards} 种卡（{info.altCards} 张异画），
            可以兑换 <b>{fmt(info.grant.total)} 金币</b> 的加入补给。
          </>
        )}
      </p>
      <div className="mcx-actions">
        <button type="button" className="secondary" onClick={onCancel}>取消</button>
        {info && !joined && (
          <button type="button" className="gold-btn" disabled={busy} onClick={onJoin}>
            用它兑换加入补给
          </button>
        )}
      </div>
    </div>
  );
}

/** This browser also holds a first-edition save (read-only peek). */
function LegacySection({ legacy, joined, canJoin, onJoin, playClick, Coin: CoinIcon }) {
  return (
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
          <button type="button" className="gold-btn" disabled={!canJoin} onClick={onJoin}>
            {CoinIcon && <CoinIcon size="sm" />} 加入补给 +{fmt(legacy.grant.total)}
          </button>
        )}
      </div>
    </div>
  );
}

const LEGACY = {
  peek: peekLegacyV1Save,
  join: joinFromLegacyV1,
  joinStatus: legacyJoinStatus,
  describePayload: describeLegacyPayload,
  joinedMessage: (res) => `已加入 v2：根据第一版收集进度获得 ${fmt(res.grantCoins)} 金币。第一版存档保持原样。`,
  ImportNotice: LegacyImportNotice,
  Section: LegacySection,
};

const COPY = {
  artLabel: "Book! 版",
  archiveIncludes: "完整加密的记忆卡文件，含全部藏卡、Book! 布阵与开包手札。换设备或清理浏览器前务必写出一份。",
  codeNote: "记忆码已生成并复制。它只记录藏卡、金币与奇运，不含 Book! 布阵与开包手札。",
  codeKindNote: "记忆码（不含 Book! 布阵与手札）",
};

const GLYPHS = { DownloadScrollGlyph, ImportSealGlyph, KeyCodeGlyph, ShieldLockGlyph, UndoArcGlyph };
const SOUNDS = { click: playClick, gain: playGainMaterialize };

/* Book! edition memory card: the shared panel plus the first-edition join. */
export default function MemoryCardPanel(props) {
  return (
    <SharedMemoryCardPanel
      {...props}
      copy={COPY}
      persistScope={V2_LOCAL_SCOPE}
      api={API}
      legacy={LEGACY}
      glyphs={GLYPHS}
      sounds={SOUNDS}
      Coin={Coin}
    />
  );
}
