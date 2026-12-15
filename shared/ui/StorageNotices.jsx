import React from "react";
import { MemoryBlockGlyph } from "./memory-glyphs.jsx";
import { pickLang, useSharedLang } from "../i18n/ui.js";
import "./memory-card.css";

const COPY = {
  zh: {
    tamperedTitle: "记忆卡封印受损",
    readFailedTitle: "记忆卡读取失败",
    tamperedBody: "这台设备上的存档被改动过，已拒绝读取。可以从记忆卡区块或碎片扫描中恢复，或新建一张记忆卡。",
    readFailedBody:
      "浏览器暂时无法读取本机存档（iOS Safari 偶尔会在页面卡住或被系统回收后出现）。为避免用空白存档覆盖旧进度，已暂停新建存档。请先重新读取；仍不行时，可打开记忆卡读取区块或扫描碎片。",
    retry: "重新读取",
    openCard: "打开记忆卡",
    startFresh: "新建记忆卡（旧进度仍可稍后扫描找回）",
    volatileLead: "记忆卡未插入：",
    volatileBody:
      "这个浏览器不允许网站保存数据（无痕浏览或禁止了网站数据）。刷新或关闭页面后进度会消失，请在「游戏设置 · 记忆卡」写出到本机文件。",
  },
  ja: {
    tamperedTitle: "メモリーカードの封印が破損",
    readFailedTitle: "メモリーカードの読み込みに失敗",
    tamperedBody:
      "この端末のセーブデータに改ざんが検出されたため読み込みを拒否しました。メモリーカードのブロックまたは断片スキャンから復元するか、新しいメモリーカードを作成してください。",
    readFailedBody:
      "ブラウザが一時的にローカルセーブを読み込めませんでした（iOS Safari などで発生する場合があります）。古い進行の上書きを防ぐため新規作成を一時停止しています。まず再読み込みを試し、解決しない場合はメモリーカードからブロック読込や断片スキャンをお試しください。",
    retry: "再読み込み",
    openCard: "メモリーカードを開く",
    startFresh: "新規メモリーカード作成（旧データは後からスキャン復元可）",
    volatileLead: "メモリーカード未挿入：",
    volatileBody:
      "このブラウザはサイトデータの保存を許可していません（プライベートブラウズやデータ遮断など）。ページを閉じると進行が失われるため、「ゲーム設定 · メモリーカード」からローカルファイルへ書き出してください。",
  },
  en: {
    tamperedTitle: "Memory Card Seal Damaged",
    readFailedTitle: "Memory Card Read Failed",
    tamperedBody:
      "The save on this device appears altered and was rejected. Restore from a Memory Card block or Fragment Scan, or start a fresh Memory Card.",
    readFailedBody:
      "Your browser could not temporarily read the local save (this can happen in iOS Safari after a freeze or tab eviction). Creating a blank save was paused to protect your progress. Retry reading first, or open Memory Card to load a block or scan fragments.",
    retry: "Retry Read",
    openCard: "Open Memory Card",
    startFresh: "New Memory Card (old progress can still be scanned later)",
    volatileLead: "No Memory Card Inserted: ",
    volatileBody:
      "This browser blocks site storage (Private mode or site data disabled). Progress will be lost on reload—export a Memory Card file from Settings · Memory Card.",
  },
};

/**
 * Boot-time alert when the browser could not read the save. Creating a new
 * card stays an explicit, separate choice so a transient read failure can
 * never be "fixed" by overwriting the old progress.
 */
export function StorageAlert({ block, onRetry, onOpenCard, onStartFresh, lang: explicitLang }) {
  const lang = useSharedLang(explicitLang);
  const c = pickLang(lang, COPY);
  if (!block) return null;
  const tampered = block.code === "SAVE_TAMPERED";
  return (
    <section className="storage-alert" role="alert" aria-labelledby="storage-alert-title">
      <h2 id="storage-alert-title">
        <MemoryBlockGlyph size={20} />
        {tampered ? c.tamperedTitle : c.readFailedTitle}
      </h2>
      <p>{tampered ? c.tamperedBody : c.readFailedBody}</p>
      <div className="mcx-actions">
        <button type="button" className="gold-btn" onClick={onRetry}>
          {c.retry}
        </button>
        <button type="button" className="secondary" onClick={onOpenCard}>
          {c.openCard}
        </button>
        <button type="button" className="secondary" onClick={onStartFresh}>
          {c.startFresh}
        </button>
      </div>
    </section>
  );
}

/** This browser keeps nothing (private mode / blocked site data). */
export function VolatileBanner({ lang: explicitLang } = {}) {
  const lang = useSharedLang(explicitLang);
  const c = pickLang(lang, COPY);
  return (
    <p className="volatile-banner" role="alert">
      <MemoryBlockGlyph size={16} />
      <span>
        <strong>{c.volatileLead}</strong>
        {c.volatileBody}
      </span>
    </p>
  );
}
