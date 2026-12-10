import React from "react";
import Dialog from "./Dialog.jsx";
import { HourglassGlyph } from "./IslandGlyphs.jsx";
import type { BookDraftDiff, BookPreset, BookPresetId } from "../domain/types.ts";
import { BOOK_PRESET_IDS } from "../domain/book-presets.ts";
import { playClick, playDialClick } from "../utils/sound.js";

function formatClock(ms: number): string {
  const sec = Math.max(0, Math.ceil(ms / 1000));
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
}

export interface BookPresetBarProps {
  presets: Record<BookPresetId, BookPreset>;
  activePresetId: BookPresetId;
  draftPresetId: BookPresetId;
  cooldownRemainingMs: number;
  onSelectPreset: (id: BookPresetId) => void;
}

/** Single-active 3-preset tab strip (日常产出 / 孵化成长 / 事件对战) + swap CD hourglass */
export function BookPresetBar({
  presets,
  activePresetId,
  draftPresetId,
  cooldownRemainingMs,
  onSelectPreset,
}: BookPresetBarProps) {
  return (
    <div className="gi-preset-strip" role="tablist" aria-label="Book! 预设方案">
      {BOOK_PRESET_IDS.map((id) => {
        const preset = presets[id];
        const isDraftSelected = draftPresetId === id;
        const isLiveActive = activePresetId === id;
        return (
          <button
            key={id}
            type="button"
            role="tab"
            aria-selected={isDraftSelected}
            className={"gi-preset-tab" + (isDraftSelected ? " is-active" : "")}
            onClick={() => {
              playDialClick();
              onSelectPreset(id);
            }}
          >
            <span>{preset.name}</span>
            {isLiveActive && <small style={{ marginLeft: 4, opacity: 0.8 }}>· 生效</small>}
          </button>
        );
      })}
      {cooldownRemainingMs > 0 && (
        <span
          className="gi-workbench-cd"
          title="换组冷却结束后才能再次提交新配置"
          style={{ display: "inline-flex", alignItems: "center", gap: 4 }}
        >
          <HourglassGlyph size={12} />
          <span>换组 CD {formatClock(cooldownRemainingMs)}</span>
        </span>
      )}
    </div>
  );
}

export interface BookDraftConfirmBarProps {
  isDirty: boolean;
  diff: BookDraftDiff;
  cooldownRemainingMs: number;
  saving: boolean;
  onConfirm: () => void;
  onDiscard: () => void;
}

/** Bottom sticky confirmation bar while draft has unsaved changes */
export function BookDraftConfirmBar({
  isDirty,
  diff,
  cooldownRemainingMs,
  saving,
  onConfirm,
  onDiscard,
}: BookDraftConfirmBarProps) {
  if (!isDirty) return null;
  const rosterChanged = diff.addedIds.length > 0 || diff.removedIds.length > 0;
  const cdBlocked = rosterChanged && cooldownRemainingMs > 0;

  return (
    <div className="gi-draft-bar" role="status" aria-live="polite">
      <div style={{ display: "flex", flexDirection: "column", gap: 3, minWidth: 0 }}>
        <span className="gi-draft-note">
          新放入或撤下的产出类卡牌确认后将重新计时（保留在岗老卡不受影响）
        </span>
        {diff.resetItems.length > 0 && (
          <small style={{ color: "var(--on-night-2)", fontSize: 11 }}>
            重置计时：{diff.resetItems.map((item) => item.cardName).join("、")}
          </small>
        )}
      </div>
      <div style={{ display: "flex", alignItems: "center", gap: 8, flexShrink: 0 }}>
        <button
          type="button"
          className="gi-btn gi-btn--ghost gi-btn--sm"
          disabled={saving}
          onClick={() => {
            playClick();
            onDiscard();
          }}
        >
          还原草稿
        </button>
        <button
          type="button"
          className="gi-btn gi-btn--sm"
          disabled={saving || cdBlocked}
          onClick={() => {
            playClick();
            onConfirm();
          }}
        >
          {saving ? "保存中…" : cdBlocked ? `冷却 ${formatClock(cooldownRemainingMs)}` : "确认配置"}
        </button>
      </div>
    </div>
  );
}

export interface BookUnclaimedConfirmModalProps {
  open: boolean;
  diff: BookDraftDiff;
  saving: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}

/** Secondary confirmation listing specific cards whose unclaimed output will be cleared */
export function BookUnclaimedConfirmModal({
  open,
  diff,
  saving,
  onConfirm,
  onCancel,
}: BookUnclaimedConfirmModalProps) {
  if (!open) return null;
  const lostItems = diff.resetItems.filter((item) => item.hasUnclaimedOutput);
  return (
    <Dialog title="确认撤下未领产出的卡牌？" onClose={saving ? undefined : onCancel}>
      <div className="gi-wmodal-body">
        <p className="gi-wmodal-desc">
          以下产出类卡牌仍有未领取的进度或收益，确认撤下后将归零并从 0:00 重新计时：
        </p>
        <ul style={{ margin: 0, paddingLeft: 18, display: "grid", gap: 6, fontSize: 13 }}>
          {lostItems.map((item) => (
            <li key={item.cardId}>
              <b>{item.cardName}</b>
              {item.unclaimedLabel ? ` · ${item.unclaimedLabel}` : ""}
            </li>
          ))}
        </ul>
        <div style={{ display: "flex", justifyContent: "flex-end", gap: 8, marginTop: 6 }}>
          <button type="button" className="gi-btn gi-btn--ghost gi-btn--sm" disabled={saving} onClick={onCancel}>
            继续调整
          </button>
          <button type="button" className="gi-btn gi-btn--coral gi-btn--sm" disabled={saving} onClick={onConfirm}>
            {saving ? "保存中…" : "确认配置"}
          </button>
        </div>
      </div>
    </Dialog>
  );
}

export interface BookLeaveInterceptModalProps {
  open: boolean;
  diff: BookDraftDiff;
  saving: boolean;
  cooldownRemainingMs: number;
  onConfirmAndLeave: () => void;
  onDiscardAndLeave: () => void;
  onKeepEditing: () => void;
}

/** Mandatory 3-button intercept when leaving Book! with unsaved draft modifications */
export function BookLeaveInterceptModal({
  open,
  diff,
  saving,
  cooldownRemainingMs,
  onConfirmAndLeave,
  onDiscardAndLeave,
  onKeepEditing,
}: BookLeaveInterceptModalProps) {
  if (!open) return null;
  const rosterChanged = diff.addedIds.length > 0 || diff.removedIds.length > 0;
  const cdBlocked = rosterChanged && cooldownRemainingMs > 0;
  return (
    <Dialog title="草稿尚未确认生效" onClose={saving ? undefined : onKeepEditing}>
      <div className="gi-wmodal-body">
        <p className="gi-wmodal-desc">
          你调整了 Book! 配置但尚未点击【确认配置】。新放入或撤下的产出类卡牌确认后将重新计时。
        </p>
        {diff.hasUnclaimedLoss && (
          <p className="gi-wmodal-desc" style={{ color: "var(--coral-hi)" }}>
            注意：撤下{" "}
            <b>
              {diff.resetItems
                .filter((i) => i.hasUnclaimedOutput)
                .map((i) => i.cardName)
                .join("、")}
            </b>{" "}
            将清空其未领产出。
          </p>
        )}
        <div style={{ display: "flex", flexWrap: "wrap", gap: 8, justifyContent: "flex-end" }}>
          <button type="button" className="gi-btn gi-btn--ghost gi-btn--sm" disabled={saving} onClick={onKeepEditing}>
            继续调整
          </button>
          <button type="button" className="gi-btn gi-btn--night gi-btn--sm" disabled={saving} onClick={onDiscardAndLeave}>
            放弃修改
          </button>
          <button
            type="button"
            className="gi-btn gi-btn--sm"
            disabled={saving || cdBlocked}
            onClick={onConfirmAndLeave}
          >
            {saving ? "保存中…" : cdBlocked ? `换组 CD ${formatClock(cooldownRemainingMs)}` : "确认生效并离开"}
          </button>
        </div>
      </div>
    </Dialog>
  );
}
