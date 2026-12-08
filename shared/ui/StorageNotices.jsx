import React from "react";
import { MemoryBlockGlyph } from "./memory-glyphs.jsx";
import "./memory-card.css";

/**
 * Boot-time alert when the browser could not read the save. Creating a new
 * card stays an explicit, separate choice so a transient read failure can
 * never be "fixed" by overwriting the old progress.
 */
export function StorageAlert({ block, onRetry, onOpenCard, onStartFresh }) {
  if (!block) return null;
  const tampered = block.code === "SAVE_TAMPERED";
  return (
    <section className="storage-alert" role="alert" aria-labelledby="storage-alert-title">
      <h2 id="storage-alert-title">
        <MemoryBlockGlyph size={20} />
        {tampered ? "记忆卡封印受损" : "记忆卡读取失败"}
      </h2>
      <p>
        {tampered
          ? "这台设备上的存档被改动过，已拒绝读取。可以从记忆卡区块或碎片扫描中恢复，或新建一张记忆卡。"
          : "浏览器暂时无法读取本机存档（iOS Safari 偶尔会在页面卡住或被系统回收后出现）。为避免用空白存档覆盖旧进度，已暂停新建存档。请先重新读取；仍不行时，可打开记忆卡读取区块或扫描碎片。"}
      </p>
      <div className="mcx-actions">
        <button type="button" className="gold-btn" onClick={onRetry}>
          重新读取
        </button>
        <button type="button" className="secondary" onClick={onOpenCard}>
          打开记忆卡
        </button>
        <button type="button" className="secondary" onClick={onStartFresh}>
          新建记忆卡（旧进度仍可稍后扫描找回）
        </button>
      </div>
    </section>
  );
}

/** This browser keeps nothing (private mode / blocked site data). */
export function VolatileBanner() {
  return (
    <p className="volatile-banner" role="alert">
      <MemoryBlockGlyph size={16} />
      <span>
        <strong>记忆卡未插入：</strong>这个浏览器不允许网站保存数据（无痕浏览或禁止了网站数据）。刷新或关闭页面后进度会消失，请在「游戏设置 · 记忆卡」写出到本机文件。
      </span>
    </p>
  );
}
