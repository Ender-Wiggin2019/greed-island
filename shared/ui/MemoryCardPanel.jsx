import React, { useCallback, useEffect, useRef, useState } from "react";
import { Check, Copy } from "lucide-react";
import {
  EraseBlockGlyph,
  FragmentScanGlyph,
  MemoryBlockGlyph,
  MemoryCardArt,
} from "./memory-glyphs.jsx";
import { pickLang, useSharedLang } from "../i18n/ui.js";
import "./memory-card.css";

const localeOf = (lang) => (lang === "ja" ? "ja-JP" : lang === "en" ? "en-US" : "zh-CN");
const fmt = (n, lang = "zh") => Number(n || 0).toLocaleString(localeOf(lang));

const COPY = {
  zh: {
    sourceRollback: "回滚副本",
    sourceBackup: "备份副本",
    sourceMirror: "镜像副本",
    sourceMemory: "内存副本",
    sourcePrimary: "主存档",
    justNow: "刚刚",
    minsAgo: (m) => `${m} 分钟前`,
    archiveIncludes: "完整加密的记忆卡文件，含全部藏卡、金币、奇运与开包手札。换设备或清理浏览器前务必写出一份。",
    codeNote: "记忆码已生成并复制。它只记录藏卡、金币与奇运，不含开包手札。",
    codeKindNote: "记忆码（不含开包手札）",
    blockAuto: "区块 0 · 自动存档",
    blockNum: (id) => `区块 ${id}`,
    opFailed: "操作失败，请重试。",
    slotEmptyErr: "这个区块是空的。",
    preLoadNote: "读档前自动留存",
    fragmentNote: "碎片恢复",
    savedTo: (name) => `已存入${name}。`,
    savedVolatile: (name) => `已存入${name}，但浏览器拒绝长期保存，刷新后会消失，请写出到本机文件。`,
    loadedSlot: (name, undo) => `已读取${name}。读档前的进度留在区块 0${undo ? "，也可以撤销这次读取" : ""}。`,
    erasedSlot: (name) => `${name}已抹除。`,
    exportedSlot: (name) => `${name}已写出到本机文件。`,
    exportedSlotReason: (name) => `${name}已保存到本机`,
    exportedCurrent: "当前进度已写出到本机文件（.gi-save.json，已加密封印）。",
    exportedCurrentReason: "当前进度已保存到本机",
    cleanedOlder: (n) => `已抹除 ${n} 个更早的区块。`,
    codeManual: "记忆码已生成，可手动全选复制。",
    wrongEdition: "这张记忆卡来自其他版本，无法在这里读取。",
    verifyFailed: "记忆卡校验未通过，无法读取。",
    fileLoadedTag: (name) => `[已读取记忆卡文件：${name}]`,
    fileReadFailed: "读取文件失败，请重试。",
    importDone: "记忆卡已读取。读取前的进度留在区块 0。",
    undoDone: "已撤销上次读取，回到读取前的进度。",
    allSlotsFull: "三个区块都已使用，请先抹除一个区块。",
    fragmentParked: (name) => `碎片已存入${name}，可以在上方读取。`,
    sectionAria: "记忆卡",
    heading: "记忆卡",
    intro: "四个区块：区块 0 在每次拆包后自动刷新，区块 1–3 由你手动存档、读档或写出到本机。所有区块与写出的文件都经过加密封印，改动即失效。",
    lastExportLabel: "上次写出到本机：",
    neverExported: "尚未写出",
    volatileLead: "记忆卡未插入：",
    volatileBody: "这个浏览器不允许网站保存数据（可能开启了无痕浏览或“阻止所有 Cookie”）。刷新或关闭页面后进度会消失，请立刻写出到本机文件。",
    tamperedLead: "记忆卡封印受损：",
    tamperedBody: "本机存档有被改动的副本，已拒绝读取。可从下方区块或碎片扫描中恢复。",
    persisted: "浏览器已授予持久保存",
    localDoubleWrite: "本机保存（IndexedDB + 镜像双写）",
    safariWarn: " · Safari 会清理 7 天未访问网站的数据；主屏幕 App 与 Safari 标签页的记忆卡互不相通",
    cloudAccount: (user) => `云端账号存档（${user}）`,
    cloudGuest: "云端游客存档",
    cloudSlotNote: " · 区块保存在本机浏览器，可随时读回云端",
    requestPersist: "申请持久保存",
    emptyLabel: "空白",
    autoEmptyNote: "拆开下一包后自动写入。",
    manualEmptyNote: "存入当前进度，留一个可以随时回来的存档点。",
    statCoins: "金币",
    statBinder: "图鉴",
    statAlt: "异画",
    statLog: "手札",
    statLuck: "奇运",
    fromCloud: "来自云端",
    exportedTag: "已写出到本机",
    saveConfirm: "再点一次覆盖",
    saveBtn: "存入",
    loadConfirm: "再点一次读取",
    loadBtn: "读取",
    exportBtn: "写出",
    eraseAria: (name) => `抹除${name}`,
    eraseConfirm: "确认抹除",
    cleanupAria: "清理更早的区块",
    cleanupMsg: (reason, count, list) => (
      <>
        <strong>{reason}。</strong>
        下面 {count} 个更早的区块已经可以抹除：{list}
      </>
    ),
    cleanupSep: "、",
    cleanupItem: (title, when) => ` ${title}（${when}）`,
    keepBtn: "保留",
    eraseOlderBtn: "抹除更早的区块",
    exportCardTitle: "写出当前进度到本机",
    exportFileBtn: "写出记忆卡文件",
    codeCardTitle: "猎人记忆码",
    codeCardDesc: "一行短码，记录藏卡、金币与奇运，适合在聊天或备忘录里转存。",
    genCodeBtn: "生成并复制记忆码",
    codeMeta: (len) => `记忆码 · ${len} 字符`,
    copyFailed: "复制失败，请手动选中复制。",
    copied: "已复制",
    copyAgain: "再次复制",
    codeTextareaAria: "猎人记忆码",
    importTitle: "读取记忆卡文件或记忆码",
    undoBtn: "撤销上次读取",
    importPlaceholder: "粘贴 GI1- 开头的记忆码，或选择 .gi-save.json 记忆卡文件",
    importTextareaAria: "记忆码或记忆卡内容",
    verifyPreviewBtn: "验封预览",
    chooseFileBtn: "选择文件",
    pasteCodeBtn: "粘贴记忆码",
    clipboardUnavailable: "无法读取剪贴板，请粘贴记忆码或选择记忆卡文件。",
    diffAria: "读取前对比",
    sealIntact: "封印完好 · ",
    archiveSummaryKind: (n) => `记忆卡文件（${n} 条手札）`,
    curProgressCol: "当前进度",
    incomingCol: "即将读取",
    cancelBtn: "取消",
    importingBtn: "正在读取…",
    confirmImportBtn: "读取这张记忆卡",
    scanTitle: "扫描记忆卡碎片",
    scanningBtn: "扫描中…",
    rescanBtn: "重新扫描",
    startScanBtn: "开始扫描",
    scanDesc: "存档突然回到起点时，旧进度常常还留在这台设备的备份副本里。扫描只读取、不改动任何数据。",
    scanEmpty: "没有发现其他存档碎片。",
    fragBinder: "图鉴",
    fragAlt: "异画",
    fragLog: "手札",
    parkBtn: "存入空区块",
    recoveryLead: "存档丢失且找不回？",
    recoveryBody: " 联系管理员领取补偿激活码，金币会直接计入当前存档。",
    enterCodeBtn: "输入激活码",
  },
  ja: {
    sourceRollback: "ロールバック複製",
    sourceBackup: "バックアップ複製",
    sourceMirror: "ミラー複製",
    sourceMemory: "メモリ複製",
    sourcePrimary: "メインセーブ",
    justNow: "たった今",
    minsAgo: (m) => `${m} 分前`,
    archiveIncludes: "すべての所持カード・コイン・幸運・開封ログを含む完全暗号化ファイル。端末変更やブラウザ削除前に必ず書き出してください。",
    codeNote: "メモリーコードを生成・コピーしました。所持カード・コイン・幸運のみ記録し、開封ログは含みません。",
    codeKindNote: "メモリーコード（開封ログ除く）",
    blockAuto: "ブロック 0 · オートセーブ",
    blockNum: (id) => `ブロック ${id}`,
    opFailed: "操作に失敗しました。もう一度お試しください。",
    slotEmptyErr: "このブロックは空です。",
    preLoadNote: "読込前の自動退避",
    fragmentNote: "断片から復元",
    savedTo: (name) => `${name}に保存しました。`,
    savedVolatile: (name) => `${name}に保存しましたが、ブラウザが永続保存を拒否しているため更新で消えます。ローカルファイルへ書き出してください。`,
    loadedSlot: (name, undo) => `${name}を読み込みました。読込前のデータはブロック 0 に残っています${undo ? "（元に戻すことも可能）" : ""}。`,
    erasedSlot: (name) => `${name}を消去しました。`,
    exportedSlot: (name) => `${name}をローカルファイルへ書き出しました。`,
    exportedSlotReason: (name) => `${name}を端末に保存しました`,
    exportedCurrent: "現在の進行をローカルファイル（.gi-save.json、暗号化封印済）へ書き出しました。",
    exportedCurrentReason: "現在の進行を端末に保存しました",
    cleanedOlder: (n) => `古いブロックを ${n} 件消去しました。`,
    codeManual: "メモリーコードを生成しました。手動で全選択してコピーしてください。",
    wrongEdition: "このメモリーカードは別バージョンのため、ここでは読み込めません。",
    verifyFailed: "メモリーカードの検証に失敗したため読み込めません。",
    fileLoadedTag: (name) => `[読込済ファイル：${name}]`,
    fileReadFailed: "ファイルの読み込みに失敗しました。再試行してください。",
    importDone: "メモリーカードを読み込みました。読込前の進行はブロック 0 に残っています。",
    undoDone: "直前の読み込みを取り消し、元の進行へ戻しました。",
    allSlotsFull: "3つのブロックがすべて使用中です。先に1つ消去してください。",
    fragmentParked: (name) => `断片を${name}に保存しました。上から読み込めます。`,
    sectionAria: "メモリーカード",
    heading: "メモリーカード",
    intro: "4つのブロック：ブロック 0 は開封ごとに自動更新され、ブロック 1〜3 は手動保存・読込・書き出しに使えます。すべてのデータとファイルは暗号化封印され、改ざんすると無効になります。",
    lastExportLabel: "前回のファイル書き出し：",
    neverExported: "未書き出し",
    volatileLead: "メモリーカード未挿入：",
    volatileBody: "このブラウザはデータ保存を許可していません（プライベートブラウズやCookie遮断など）。更新や終了で進行が消えるため、今すぐファイルへ書き出してください。",
    tamperedLead: "メモリーカード封印破損：",
    tamperedBody: "端末内データに改ざんが検出され読み込みを拒否しました。下のブロックまたは断片スキャンから復元できます。",
    persisted: "ブラウザの永続保存が許可されています",
    localDoubleWrite: "ローカル保存（IndexedDB＋ミラー二重書込）",
    safariWarn: " · Safari は7日間未訪問のサイトデータを消去する場合があります。ホーム画面アプリと Safari タブのセーブは別管理です",
    cloudAccount: (user) => `クラウドアカウント保存（${user}）`,
    cloudGuest: "クラウドゲスト保存",
    cloudSlotNote: " · ブロックは端末ブラウザに保存され、いつでもクラウドへ読込可能",
    requestPersist: "永続保存を要求",
    emptyLabel: "空き",
    autoEmptyNote: "次のパック開封後に自動で書き込まれます。",
    manualEmptyNote: "現在の進行を保存し、いつでも戻れるセーブポイントを残せます。",
    statCoins: "コイン",
    statBinder: "図鑑",
    statAlt: "フルアート",
    statLog: "ログ",
    statLuck: "幸運",
    fromCloud: "クラウド由来",
    exportedTag: "書き出し済",
    saveConfirm: "もう一度押して上書き",
    saveBtn: "保存",
    loadConfirm: "もう一度押して読込",
    loadBtn: "読込",
    exportBtn: "書き出し",
    eraseAria: (name) => `${name}を消去`,
    eraseConfirm: "消去確定",
    cleanupAria: "古いブロックを整理",
    cleanupMsg: (reason, count, list) => (
      <>
        <strong>{reason}。</strong>
        以下の古いブロック（{count} 件）は消去できます：{list}
      </>
    ),
    cleanupSep: "、",
    cleanupItem: (title, when) => ` ${title}（${when}）`,
    keepBtn: "残す",
    eraseOlderBtn: "古いブロックを消去",
    exportCardTitle: "現在の進行を端末へ書き出す",
    exportFileBtn: "メモリーカードファイルを書き出す",
    codeCardTitle: "ハンターメモリーコード",
    codeCardDesc: "所持カード・コイン・幸運を記録する1行コード。チャットやメモでの移行に便利です。",
    genCodeBtn: "メモリーコードを生成・コピー",
    codeMeta: (len) => `メモリーコード · ${len} 文字`,
    copyFailed: "コピーに失敗しました。手動で選択してコピーしてください。",
    copied: "コピー完了",
    copyAgain: "再コピー",
    codeTextareaAria: "ハンターメモリーコード",
    importTitle: "ファイルまたはメモリーコードを読み込む",
    undoBtn: "直前の読込を取り消す",
    importPlaceholder: "GI1- で始まるコードを貼り付けるか、.gi-save.json ファイルを選択",
    importTextareaAria: "メモリーコードまたはファイル内容",
    verifyPreviewBtn: "封印確認・プレビュー",
    chooseFileBtn: "ファイル選択",
    pasteCodeBtn: "コードを貼り付ける",
    clipboardUnavailable: "クリップボードを読み取れません。コードを貼り付けるか、ファイルを選択してください。",
    diffAria: "読込前の比較",
    sealIntact: "封印正常 · ",
    archiveSummaryKind: (n) => `メモリーカードファイル（ログ ${n} 件）`,
    curProgressCol: "現在の進行",
    incomingCol: "読み込み予定",
    cancelBtn: "キャンセル",
    importingBtn: "読み込み中…",
    confirmImportBtn: "このメモリーカードを読み込む",
    scanTitle: "メモリーカード断片をスキャン",
    scanningBtn: "スキャン中…",
    rescanBtn: "再スキャン",
    startScanBtn: "スキャン開始",
    scanDesc: "進行が突然初期化されても、端末のバックアップ複製に旧データが残っていることがあります。スキャンは読み取り専用です。",
    scanEmpty: "他のセーブ断片は見つかりませんでした。",
    fragBinder: "図鑑",
    fragAlt: "フルアート",
    fragLog: "ログ",
    parkBtn: "空きブロックに保存",
    recoveryLead: "セーブを紛失して復元できない？",
    recoveryBody: " 管理者から補填コードを受け取れば、コインを現在のセーブへ直接加算できます。",
    enterCodeBtn: "コード入力",
  },
  en: {
    sourceRollback: "Rollback copy",
    sourceBackup: "Backup copy",
    sourceMirror: "Mirror copy",
    sourceMemory: "In-memory copy",
    sourcePrimary: "Primary save",
    justNow: "Just now",
    minsAgo: (m) => `${m}m ago`,
    archiveIncludes: "Full encrypted Memory Card file with all cards, coins, Luck, and Pull Log. Export before changing devices or clearing browser data.",
    codeNote: "Memory Code generated and copied. Stores cards, coins, and Luck only (excludes Pull Log).",
    codeKindNote: "Memory Code (excludes Pull Log)",
    blockAuto: "Block 0 · Auto-save",
    blockNum: (id) => `Block ${id}`,
    opFailed: "Operation failed. Please try again.",
    slotEmptyErr: "This block is empty.",
    preLoadNote: "Auto-saved before load",
    fragmentNote: "Fragment recovery",
    savedTo: (name) => `Saved to ${name}.`,
    savedVolatile: (name) => `Saved to ${name}, but this browser blocks persistent storage and will wipe on reload—export to a local file.`,
    loadedSlot: (name, undo) => `Loaded ${name}. Previous progress was saved in Block 0${undo ? " (you can also undo this load)" : ""}.`,
    erasedSlot: (name) => `${name} erased.`,
    exportedSlot: (name) => `${name} exported to a local file.`,
    exportedSlotReason: (name) => `${name} saved locally`,
    exportedCurrent: "Current progress exported to local file (.gi-save.json, cryptographically sealed).",
    exportedCurrentReason: "Current progress saved locally",
    cleanedOlder: (n) => `Erased ${n} older block(s).`,
    codeManual: "Memory Code generated—select all and copy manually.",
    wrongEdition: "This Memory Card is from another edition and cannot be loaded here.",
    verifyFailed: "Memory Card verification failed and cannot be loaded.",
    fileLoadedTag: (name) => `[Loaded Memory Card file: ${name}]`,
    fileReadFailed: "Failed to read file. Please try again.",
    importDone: "Memory Card loaded. Your previous progress is kept in Block 0.",
    undoDone: "Last load undone—restored your previous progress.",
    allSlotsFull: "All three manual blocks are full. Erase a block first.",
    fragmentParked: (name) => `Fragment stored in ${name}. You can load it above.`,
    sectionAria: "Memory Card",
    heading: "Memory Card",
    intro: "Four blocks: Block 0 updates automatically after each pack, while Blocks 1–3 let you save, load, or export checkpoints manually. All blocks and files are cryptographically sealed.",
    lastExportLabel: "Last local export: ",
    neverExported: "Not exported yet",
    volatileLead: "No Memory Card Inserted: ",
    volatileBody: "This browser blocks site storage (Private mode or all cookies blocked). Progress will be lost when closing or reloading—export to a file right now.",
    tamperedLead: "Memory Card Seal Damaged: ",
    tamperedBody: "A local save copy was altered and rejected. Restore from a block below or scan fragments.",
    persisted: "Browser granted persistent storage",
    localDoubleWrite: "Local storage (IndexedDB + mirror backup)",
    safariWarn: " · Safari may clear data after 7 days of inactivity; Home Screen apps and Safari tabs do not share saves",
    cloudAccount: (user) => `Cloud account save (${user})`,
    cloudGuest: "Cloud guest save",
    cloudSlotNote: " · Blocks stay in this browser and can be loaded back to cloud anytime",
    requestPersist: "Request Persistent Storage",
    emptyLabel: "Empty",
    autoEmptyNote: "Automatically written after your next pack.",
    manualEmptyNote: "Store your current progress as a checkpoint you can return to anytime.",
    statCoins: "Coins",
    statBinder: "Binder",
    statAlt: "Full Art",
    statLog: "Pull Log",
    statLuck: "Luck",
    fromCloud: "From Cloud",
    exportedTag: "Exported",
    saveConfirm: "Tap again to overwrite",
    saveBtn: "Save",
    loadConfirm: "Tap again to load",
    loadBtn: "Load",
    exportBtn: "Export",
    eraseAria: (name) => `Erase ${name}`,
    eraseConfirm: "Confirm Erase",
    cleanupAria: "Clean up older blocks",
    cleanupMsg: (reason, count, list) => (
      <>
        <strong>{reason}.</strong>{" "}
        These {count} older block(s) can now be erased:{list}
      </>
    ),
    cleanupSep: ",",
    cleanupItem: (title, when) => ` ${title} (${when})`,
    keepBtn: "Keep",
    eraseOlderBtn: "Erase Older Blocks",
    exportCardTitle: "Export Current Progress",
    exportFileBtn: "Export Memory Card File",
    codeCardTitle: "Hunter Memory Code",
    codeCardDesc: "A compact code storing your cards, coins, and Luck—handy for transferring via chat or notes.",
    genCodeBtn: "Generate & Copy Code",
    codeMeta: (len) => `Memory Code · ${len} chars`,
    copyFailed: "Copy failed—please select and copy manually.",
    copied: "Copied",
    copyAgain: "Copy Again",
    codeTextareaAria: "Hunter Memory Code",
    importTitle: "Import Memory Card File or Code",
    undoBtn: "Undo Last Load",
    importPlaceholder: "Paste a GI1- Memory Code or choose a .gi-save.json file",
    importTextareaAria: "Memory Code or Memory Card payload",
    verifyPreviewBtn: "Verify & Preview",
    chooseFileBtn: "Choose File",
    pasteCodeBtn: "Paste Memory Code",
    clipboardUnavailable: "Could not read the clipboard. Paste a Memory Code or choose a save file.",
    diffAria: "Comparison before load",
    sealIntact: "Seal verified · ",
    archiveSummaryKind: (n) => `Memory Card file (${n} pull logs)`,
    curProgressCol: "Current Save",
    incomingCol: "Incoming Save",
    cancelBtn: "Cancel",
    importingBtn: "Loading...",
    confirmImportBtn: "Load This Memory Card",
    scanTitle: "Scan Memory Card Fragments",
    scanningBtn: "Scanning...",
    rescanBtn: "Rescan",
    startScanBtn: "Start Scan",
    scanDesc: "If your progress suddenly reset, older saves often remain in backup copies on this device. Scanning is read-only and never modifies data.",
    scanEmpty: "No other save fragments found.",
    fragBinder: "Binder",
    fragAlt: "Full Art",
    fragLog: "Log",
    parkBtn: "Save to Empty Block",
    recoveryLead: "Save lost and unrecoverable?",
    recoveryBody: " Contact the admin for a compensation code—coins credit directly to your current save.",
    enterCodeBtn: "Enter Code",
  },
};

function fragmentSourceLabel(source = "", c) {
  if (source.includes("rollback")) return c.sourceRollback;
  if (source.includes("backup")) return c.sourceBackup;
  if (source.includes("mirror")) return c.sourceMirror;
  if (source === "memory") return c.sourceMemory;
  return c.sourcePrimary;
}

function formatWhen(ts, lang, c) {
  if (!ts) return "—";
  const diffMin = Math.floor((Date.now() - ts) / 60000);
  if (diffMin < 1) return c.justNow;
  if (diffMin < 60) return c.minsAgo(diffMin);
  return new Date(ts).toLocaleString(localeOf(lang), { month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit" });
}

function slotFilename(slotId, savedAt, AUTO_SLOT_ID) {
  const d = new Date(savedAt || Date.now());
  const pad = (n) => String(n).padStart(2, "0");
  const stamp = `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}-${pad(d.getHours())}${pad(d.getMinutes())}`;
  const name = slotId === AUTO_SLOT_ID ? "auto" : slotId === "now" ? "now" : `block${slotId}`;
  return `greed-island-memory-card-${name}-${stamp}.gi-save.json`;
}

function localizeNote(note, c, trErr) {
  if (!note) return "";
  if (note === "读档前自动留存") return c.preLoadNote;
  if (note === "碎片恢复") return c.fragmentNote;
  return trErr(note);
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

/**
 * Memory card panel shared by both editions.
 *
 * Everything edition-specific comes in through props: `api` (save capture /
 * load, archive parsing, memory slots of THIS edition), `persistScope`,
 * `glyphs`, `sounds`, `Coin` and optional `copy`. `legacy` (supplied by a
 * later edition only) brings its own UI for older-edition saves through
 * `legacy.ImportNotice` / `legacy.Section`; without it the panel never
 * mentions another edition. `formatCoins(n)` (opt-in, V2) renders
 * coin amounts; without it amounts keep the classic edition's "n J" text.
 */
export default function MemoryCardPanel({
  copy: copyOverrides = null,
  session = null,
  collection = [],
  history = [],
  isLocalActive = true,
  onSaveChanged = null,
  onBackupUpdated = null,
  onNavigate = null,
  structuredImportOnly: restrictedImport = false,
  persistScope = "local",
  api,
  legacy: legacyApi = null,
  glyphs,
  sounds = {},
  Coin = null,
  formatCoins = null,
  translateError = null,
  lang: explicitLang,
}) {
  const lang = useSharedLang(explicitLang);
  const structuredImportOnly = (typeof __GI_TOY_BUILD__ !== "undefined" && __GI_TOY_BUILD__) || restrictedImport;
  const c = pickLang(lang, COPY);
  const trErr = (msg) => (typeof translateError === "function" ? translateError(msg) : msg);
  const copy = {
    artLabel: null,
    archiveIncludes: c.archiveIncludes,
    codeCardTitle: c.codeCardTitle,
    codeCardDesc: c.codeCardDesc,
    codeNote: c.codeNote,
    codeFullKindNote: null,
    codeKindNote: c.codeKindNote,
    importPlaceholder: c.importPlaceholder,
    statDeck: null,
    statPacks: null,
    statStory: null,
    ...copyOverrides,
  };
  const {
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
    exportArchiveFile = null,
    markBackupCompleted,
    parseSavePayload,
    readBackupMeta,
    summarizeProgress,
    copyTextToClipboard,
    classifyPayload = () => "ok",
    slots: slotStore,
  } = api;
  const {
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
  } = slotStore;
  const { DownloadScrollGlyph, ImportSealGlyph, KeyCodeGlyph, ShieldLockGlyph, UndoArcGlyph } = glyphs;
  const playClick = sounds.click ?? (() => {});
  const playGainMaterialize = sounds.gain ?? (() => {});
  const blockTitle = (id) => (id === AUTO_SLOT_ID ? c.blockAuto : c.blockNum(id));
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
    username: session?.bookState?.islandPass?.name ?? session?.user?.username ?? null,
    coins: session?.coins ?? 0,
    luck: session?.luck ?? 0,
    starterClaimed: Boolean(session?.starterClaimed),
    collection,
    bookState: session?.bookState ?? null,
  });

  const reloadSlots = useCallback(async () => {
    setSlots(await listSlots());
  }, []);

  useEffect(() => {
    let cancelled = false;
    reloadSlots();
    Promise.all([
      getPersistenceStatus(persistScope),
      isLocalActive ? localStorageHealth().catch(() => null) : Promise.resolve(null),
      isLocalActive ? hasLocalRollback().catch(() => false) : Promise.resolve(false),
      legacyApi ? legacyApi.peek().catch(() => null) : Promise.resolve(null),
      legacyApi && !isLocalActive ? legacyApi.joinStatus().catch(() => null) : Promise.resolve(null),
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
  }, [isLocalActive, reloadSlots, persistScope]); // eslint-disable-line react-hooks/exhaustive-deps

  const joined = isLocalActive ? Boolean(session?.legacyJoin) : Boolean(legacyJoined);

  async function run(key, task) {
    if (busy) return;
    setBusy(key);
    setFailure("");
    setStatus("");
    try {
      await task();
    } catch (err) {
      setFailure(err?.message ? trErr(err.message) : c.opFailed);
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
          ? c.savedTo(blockTitle(slot.id))
          : c.savedVolatile(blockTitle(slot.id)),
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
      if (!archive) throw new Error(c.slotEmptyErr);
      if (slot.id !== AUTO_SLOT_ID) await checkpointCurrent("读档前自动留存");
      await loadArchiveIntoCurrentSave(archive);
      if (isLocalActive) setCanUndo(true);
      await onSaveChanged?.();
      await reloadSlots();
      playGainMaterialize();
      setStatus(c.loadedSlot(blockTitle(slot.id), isLocalActive));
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
      setStatus(c.erasedSlot(blockTitle(slot.id)));
    });
  };

  const handleExportSlot = (slot) =>
    run(`export:${slot.id}`, async () => {
      playClick();
      const archive = await readSlotArchive(slot.id);
      if (!archive) throw new Error(c.slotEmptyErr);
      const filename = slotFilename(slot.id, slot.savedAt, AUTO_SLOT_ID);
      if (typeof exportArchiveFile === "function") {
        const res = await exportArchiveFile(archive, filename);
        if (res?.cancelled) return;
      } else {
        downloadSaveArchive(archive, filename);
      }
      await markSlotExported(slot.id);
      noteBackup();
      const older = await slotsOlderThan(slot.savedAt);
      await reloadSlots();
      setStatus(c.exportedSlot(blockTitle(slot.id)));
      setCleanup(older.length > 0 ? { reason: c.exportedSlotReason(blockTitle(slot.id)), older } : null);
    });

  const handleExportCurrent = () =>
    run("export:current", async () => {
      playClick();
      const archive = await captureCurrentArchive({ session, collection, history });
      const now = Date.now();
      const filename = slotFilename("now", now, AUTO_SLOT_ID);
      if (typeof exportArchiveFile === "function") {
        const res = await exportArchiveFile(archive, filename);
        if (res?.cancelled) return;
      } else {
        downloadSaveArchive(archive, filename);
      }
      noteBackup();
      const older = await slotsOlderThan(now);
      setStatus(c.exportedCurrent);
      setCleanup(older.length > 0 ? { reason: c.exportedCurrentReason, older } : null);
    });

  const handleCleanup = () =>
    run("cleanup", async () => {
      await deleteSlots(cleanup.older.map((s) => s.id));
      await reloadSlots();
      setStatus(c.cleanedOlder(cleanup.older.length));
      setCleanup(null);
    });

  const handleMemoryCode = () =>
    run("code", async () => {
      playClick();
      const code = isLocalActive
        ? (await exportLocalMemoryCard()).memoryCode
        : buildMemoryCodeFromServerSnapshot({ session, collection, history });
      setMemoryCode(code);
      noteBackup();
      try {
        await copyTextToClipboard(code);
        setCodeCopied(true);
        setTimeout(() => setCodeCopied(false), 2400);
        setStatus(copy.codeNote);
      } catch {
        setStatus(c.codeManual);
      }
    });

  function inspectRawPayload(rawText) {
    setFailure("");
    setStatus("");
    setLegacyImport(null);
    try {
      const parsed = parseSavePayload(rawText);
      const kind = classifyPayload(parsed);
      if (kind === "legacy" && legacyApi) {
        setPreview(null);
        setLegacyImport({ raw: rawText, legacy: legacyApi.describePayload(parsed) });
        return;
      }
      if (kind !== "ok") {
        setPreview(null);
        setFailure(c.wrongEdition);
        return;
      }
      setPreview({ raw: rawText, parsed });
    } catch (err) {
      setPreview(null);
      setFailure(err?.message ? trErr(err.message) : c.verifyFailed);
    }
  }

  function handleFileSelected(event) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const text = String(reader.result ?? "");
      if (!structuredImportOnly) setImportInput(text.length <= 600 ? text : c.fileLoadedTag(file.name));
      inspectRawPayload(text);
    };
    reader.onerror = () => setFailure(c.fileReadFailed);
    reader.readAsText(file, "utf-8");
  }

  async function importFromClipboard() {
    try {
      inspectRawPayload(await navigator.clipboard.readText());
    } catch {
      setFailure(c.clipboardUnavailable);
    }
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
      setStatus(c.importDone);
    });

  const handleUndo = () =>
    run("undo", async () => {
      playClick();
      await undoLocalImport();
      setCanUndo(false);
      await onSaveChanged?.();
      setStatus(c.undoDone);
    });

  const handleJoin = (payload) =>
    run("join", async () => {
      playClick();
      const res = await legacyApi.join(payload ? { payload } : {});
      playGainMaterialize();
      setLegacyImport(null);
      setImportInput("");
      if (!isLocalActive) setLegacyJoined(true);
      await onSaveChanged?.();
      setStatus(legacyApi.joinedMessage?.(res) ?? "");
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
      if (!target) throw new Error(c.allSlotsFull);
      await writeSlot(target, fragment.archive, { note: "碎片恢复" });
      await reloadSlots();
      setStatus(c.fragmentParked(blockTitle(target)));
    });

  async function handleRequestPersist() {
    playClick();
    await requestPersistentStorage();
    setPersistInfo(await getPersistenceStatus(persistScope));
  }

  const used = slots.map((s) => !s.empty);
  const volatile = Boolean(health?.probe?.volatile);
  const tampered = health?.read?.tampered?.length > 0;

  return (
    <section className="memory-card-panel mcx" aria-label={c.sectionAria}>
      <div className="mcx-head">
        <MemoryCardArt used={used} edition={copy.artLabel} />
        <div className="mcx-head-copy">
          <h3>
            {c.heading} <small>MEMORY CARD</small>
          </h3>
          <p>{c.intro}</p>
          <span className="mc-backup-stamp">
            {c.lastExportLabel}{backupMeta.lastBackupAt ? formatWhen(Date.parse(backupMeta.lastBackupAt), lang, c) : c.neverExported}
          </span>
        </div>
      </div>

      {(volatile || tampered) && (
        <div className="mcx-alert" role="alert">
          <ShieldLockGlyph size={16} />
          <span>
            {volatile ? (
              <>
                <strong>{c.volatileLead}</strong>{c.volatileBody}
              </>
            ) : (
              <>
                <strong>{c.tamperedLead}</strong>{c.tamperedBody}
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
              <strong>{persistInfo?.persisted ? c.persisted : c.localDoubleWrite}</strong>
              {persistInfo?.isSafari && (
                <em className="mc-warn-note">{c.safariWarn}</em>
              )}
            </span>
          ) : (
            <span>
              <strong>
                {session?.user?.kind === "account" ? c.cloudAccount(session.user.username) : c.cloudGuest}
              </strong>
              <em>{c.cloudSlotNote}</em>
            </span>
          )}
        </div>
        {isLocalActive && persistInfo?.persistSupported && !persistInfo?.persisted && (
          <button type="button" className="secondary mc-mini-btn" onClick={handleRequestPersist}>
            {c.requestPersist}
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
                <small>{slot.empty ? c.emptyLabel : formatWhen(slot.savedAt, lang, c)}</small>
              </header>
              {slot.empty ? (
                <p className="mcx-empty-note">{isAuto ? c.autoEmptyNote : c.manualEmptyNote}</p>
              ) : (
                <dl className="mcx-stats">
                  <div><dt>{c.statCoins}</dt><dd>{fmt(s?.coins, lang)}</dd></div>
                  <div><dt>{c.statBinder}</dt><dd>{s?.uniqueCards ?? 0} / {s?.collectibleCount ?? 0}</dd></div>
                  <div><dt>{c.statAlt}</dt><dd>{s?.altCards ?? 0}</dd></div>
                  <div><dt>{c.statLog}</dt><dd>{s?.openingsCount ?? 0}</dd></div>
                </dl>
              )}
              {!slot.empty && (slot.note || slot.exportedAt > 0 || slot.sourceMode === "server") && (
                <p className="mcx-tags">
                  {slot.note && <span>{localizeNote(slot.note, c, trErr)}</span>}
                  {slot.sourceMode === "server" && <span>{c.fromCloud}</span>}
                  {slot.exportedAt > 0 && <span>{c.exportedTag}</span>}
                </p>
              )}
              <div className="mcx-actions">
                {!isAuto && (
                  <button type="button" className="gold-btn" disabled={!session?.user?.id || Boolean(busy)} onClick={() => handleSaveToSlot(slot)}>
                    {armed === `save:${slot.id}` ? c.saveConfirm : c.saveBtn}
                  </button>
                )}
                {!slot.empty && (
                  <>
                    <button type="button" className="secondary" disabled={Boolean(busy)} onClick={() => handleLoadSlot(slot)}>
                      {armed === `load:${slot.id}` ? c.loadConfirm : c.loadBtn}
                    </button>
                    <button type="button" className="secondary" disabled={Boolean(busy)} onClick={() => handleExportSlot(slot)}>
                      <DownloadScrollGlyph size={14} />
                      <span>{c.exportBtn}</span>
                    </button>
                    <button type="button" className="secondary mcx-erase" disabled={Boolean(busy)} onClick={() => handleEraseSlot(slot)} aria-label={c.eraseAria(blockTitle(slot.id))}>
                      <EraseBlockGlyph size={14} />
                      {armed === `erase:${slot.id}` && <span>{c.eraseConfirm}</span>}
                    </button>
                  </>
                )}
              </div>
            </article>
          );
        })}
      </div>

      {cleanup && (
        <div className="mcx-cleanup" role="region" aria-label={c.cleanupAria}>
          <p>
            {c.cleanupMsg(
              cleanup.reason,
              cleanup.older.length,
              cleanup.older.map((s) => c.cleanupItem(blockTitle(s.id), formatWhen(s.savedAt, lang, c))).join(c.cleanupSep),
            )}
          </p>
          <div className="mcx-actions">
            <button type="button" className="secondary" onClick={() => setCleanup(null)}>{c.keepBtn}</button>
            <button type="button" className="gold-btn" disabled={Boolean(busy)} onClick={handleCleanup}>{c.eraseOlderBtn}</button>
          </div>
        </div>
      )}

      <div className="mc-action-grid">
        <div className="mc-action-card">
          <div className="mc-ac-head">
            <DownloadScrollGlyph size={16} />
            <strong>{c.exportCardTitle}</strong>
          </div>
          <p>{copy.archiveIncludes}</p>
          <button type="button" className="gold-btn mc-btn" disabled={!session?.user?.id || Boolean(busy)} onClick={handleExportCurrent}>
            <DownloadScrollGlyph size={15} />
            <span>{c.exportFileBtn}</span>
          </button>
        </div>
        <div className="mc-action-card">
          <div className="mc-ac-head">
            <KeyCodeGlyph size={16} />
            <strong>{copy.codeCardTitle}</strong>
          </div>
          <p>{copy.codeCardDesc}</p>
          <button type="button" className="secondary mc-btn" disabled={!session?.user?.id || Boolean(busy)} onClick={handleMemoryCode}>
            <KeyCodeGlyph size={15} />
            <span>{c.genCodeBtn}</span>
          </button>
        </div>
      </div>

      {memoryCode && (
        <div className="mc-code-output">
          <div className="mc-code-meta">
            <span>{c.codeMeta(memoryCode.replace(/-/g, "").length)}</span>
            <button
              type="button"
              className="secondary mc-copy-btn"
              onClick={async () => {
                try {
                  await copyTextToClipboard(memoryCode);
                  setCodeCopied(true);
                  setTimeout(() => setCodeCopied(false), 2200);
                } catch {
                  setFailure(c.copyFailed);
                }
              }}
            >
              {codeCopied ? <Check size={13} /> : <Copy size={13} />}
              <span>{codeCopied ? c.copied : c.copyAgain}</span>
            </button>
          </div>
          <textarea
            readOnly
            rows={memoryCode.length > 260 ? 3 : 2}
            value={memoryCode}
            aria-label={c.codeTextareaAria}
            onFocus={(e) => e.currentTarget.select()}
          />
        </div>
      )}

      <div className="mc-import-zone">
        <div className="mc-import-head">
          <h4>
            <ImportSealGlyph size={15} />
            <span>{c.importTitle}</span>
          </h4>
          {isLocalActive && canUndo && (
            <button type="button" className="secondary mc-undo-btn" disabled={Boolean(busy)} onClick={handleUndo}>
              <UndoArcGlyph size={14} />
              <span>{c.undoBtn}</span>
            </button>
          )}
        </div>
        <div className="mc-import-controls">
          {structuredImportOnly ? <textarea
            rows={2}
            readOnly
            value=""
            placeholder={copy.importPlaceholder}
            aria-label={c.importTextareaAria}
            onPaste={(event) => {
              event.preventDefault();
              inspectRawPayload(event.clipboardData.getData("text/plain"));
            }}
          /> : <textarea
            rows={2}
            value={importInput}
            placeholder={copy.importPlaceholder}
            aria-label={c.importTextareaAria}
            onChange={(e) => {
              setImportInput(e.target.value);
              setPreview(null);
              setLegacyImport(null);
              setFailure("");
            }}
          />}
          <div className="mc-import-btns">
            {structuredImportOnly && typeof navigator.clipboard?.readText === "function" && (
              <button type="button" className="secondary mc-btn" disabled={Boolean(busy)} onClick={importFromClipboard}>
                <span>{c.pasteCodeBtn}</span>
              </button>
            )}
            {!structuredImportOnly && <button
              type="button"
              className="secondary mc-btn"
              disabled={!importInput.trim() || Boolean(busy)}
              onClick={() => {
                playClick();
                inspectRawPayload(importInput);
              }}
            >
              <ShieldLockGlyph size={14} />
              <span>{c.verifyPreviewBtn}</span>
            </button>}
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
              <span>{c.chooseFileBtn}</span>
            </button>
            <input ref={fileInputRef} type="file" accept=".json,.gi-save.json,application/json" hidden onChange={handleFileSelected} />
          </div>
        </div>

        {preview && (
          <div className="mc-preview-box" role="region" aria-label={c.diffAria}>
            <div className="mc-preview-banner">
              <ShieldLockGlyph size={14} />
              <span>
                {c.sealIntact}
                {preview.parsed.kind === "archive"
                  ? c.archiveSummaryKind(preview.parsed.summary.openingsCount ?? 0)
                  : preview.parsed.progress?.fullProgress && copy.codeFullKindNote
                    ? copy.codeFullKindNote
                    : copy.codeKindNote}
              </span>
            </div>
            <div className="mc-diff-grid">
              {[[c.curProgressCol, currentSummary, ""], [c.incomingCol, preview.parsed.summary, " is-incoming"]].map(([label, sum, cls]) => (
                <div key={label} className={"mc-diff-col" + cls}>
                  <small>{label}</small>
                  <ul>
                    <li><span>{c.statCoins}</span><b>{fmt(sum.coins, lang)}</b></li>
                    <li><span>{c.statLuck}</span><b>{sum.luck} / 100</b></li>
                    <li><span>{c.statBinder}</span><b>{sum.uniqueCards} / {sum.collectibleCount}</b></li>
                    <li><span>{c.statAlt}</span><b>{sum.altCards}</b></li>
                    {copy.statPacks && (currentSummary.unlockedPacksCount != null || preview.parsed.summary.unlockedPacksCount != null) && (
                      <li><span>{copy.statPacks}</span><b>{sum.unlockedPacksCount ?? "—"}</b></li>
                    )}
                    {copy.statStory && (currentSummary.storyChapters != null || preview.parsed.summary.storyChapters != null) && (
                      <li><span>{copy.statStory}</span><b>{sum.storyChapters ?? "—"}</b></li>
                    )}
                  </ul>
                </div>
              ))}
            </div>
            <div className="mc-preview-actions">
              <button type="button" className="secondary" disabled={Boolean(busy)} onClick={() => setPreview(null)}>{c.cancelBtn}</button>
              <button type="button" className="gold-btn" disabled={Boolean(busy)} onClick={handleConfirmImport}>
                {busy === "import" ? c.importingBtn : c.confirmImportBtn}
              </button>
            </div>
          </div>
        )}

        {legacyApi && legacyImport && legacyApi.ImportNotice && (
          <legacyApi.ImportNotice
            info={legacyImport.legacy}
            joined={joined}
            busy={Boolean(busy)}
            onCancel={() => setLegacyImport(null)}
            onJoin={() => handleJoin(legacyImport.raw)}
          />
        )}
      </div>

      {legacyApi && legacy && legacyApi.Section && (
        <legacyApi.Section
          legacy={legacy}
          joined={joined}
          canJoin={Boolean(session?.user?.id) && !busy}
          onJoin={() => handleJoin()}
          playClick={playClick}
          Coin={Coin}
        />
      )}

      <div className="mcx-rescue">
        <div className="mc-import-head">
          <h4>
            <FragmentScanGlyph size={15} />
            <span>{c.scanTitle}</span>
          </h4>
          <button type="button" className="secondary mc-mini-btn" disabled={Boolean(busy)} onClick={handleScan}>
            {busy === "scan" ? c.scanningBtn : fragments ? c.rescanBtn : c.startScanBtn}
          </button>
        </div>
        <p className="mcx-empty-note">{c.scanDesc}</p>
        {fragments && fragments.length === 0 && <p className="mcx-empty-note">{c.scanEmpty}</p>}
        {fragments && fragments.length > 0 && (
          <ul className="mcx-fragments">
            {fragments.map((f) => (
              <li key={f.key}>
                <span className="mcx-edition">{fragmentSourceLabel(f.source, c)}</span>
                <span className="mcx-frag-copy">
                  {c.fragBinder} {f.uniqueCards} · {c.fragAlt} {f.altCards} · {formatCoins ? formatCoins(f.coins) : <>{fmt(f.coins, lang)} J</>} · {c.fragLog} {f.openingsCount}
                  {f.updatedAt ? ` · ${formatWhen(f.updatedAt, lang, c)}` : ""}
                </span>
                {f.archive && (
                  <button type="button" className="secondary" disabled={Boolean(busy)} onClick={() => handleParkFragment(f)}>{c.parkBtn}</button>
                )}
              </li>
            ))}
          </ul>
        )}
      </div>

      {!structuredImportOnly && <div className="mc-recovery-strip">
        <div className="mc-rec-copy">
          <KeyCodeGlyph size={15} />
          <span>
            <strong>{c.recoveryLead}</strong>{c.recoveryBody}
          </span>
        </div>
        <button type="button" className="secondary mc-mini-btn" onClick={() => { playClick(); onNavigate?.("#recover"); }}>
          {c.enterCodeBtn}
        </button>
      </div>}

      {status && <p className="mc-status-ok" role="status">{status}</p>}
      {failure && <p className="mc-status-err" role="alert">{failure}</p>}
    </section>
  );
}
