import React from "react";
import SharedMemoryCardPanel from "../../../../shared/ui/MemoryCardPanel.jsx";
import { Coin } from "./Pack";
import { DownloadScrollGlyph, ImportSealGlyph, KeyCodeGlyph, ShieldLockGlyph, UndoArcGlyph } from "./IslandGlyphs";
import {
  captureCurrentArchive,
  exportLocalMemoryCard,
  getPersistenceStatus,
  hasLocalRollback,
  loadArchiveIntoCurrentSave,
  localStorageHealth,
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
} from "../storage/save-archive";
import * as slots from "../storage/memory-slots";
import { summarizeProgress } from "../storage/memory-code";
import { copyTextToClipboard } from "../utils/share-export";
import { playClick, playGainMaterialize } from "../utils/sound";

/*
 * First-edition memory card. The v1 archive parser only understands v1
 * memory cards, so any other payload is rejected before it can reach the
 * save; there is no legacy/join section here.
 */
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
  slots,
};

const GLYPHS = { DownloadScrollGlyph, ImportSealGlyph, KeyCodeGlyph, ShieldLockGlyph, UndoArcGlyph };
const SOUNDS = { click: playClick, gain: playGainMaterialize };

export default function MemoryCardPanel(props) {
  return (
    <SharedMemoryCardPanel
      {...props}
      persistScope="local"
      api={API}
      glyphs={GLYPHS}
      sounds={SOUNDS}
      Coin={Coin}
    />
  );
}
