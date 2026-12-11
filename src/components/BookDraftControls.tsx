import React, { useState } from "react";
import { Pencil, Check } from "lucide-react";
import Dialog from "./Dialog.jsx";
import type { BookDraftDiff, BookPreset, BookPresetId } from "../domain/types.ts";
import { BOOK_PRESET_IDS } from "../domain/book-presets.ts";
import { playClick, playDialClick } from "../utils/sound.js";

export interface BookPresetBarProps {
  presets: Record<BookPresetId, BookPreset>;
  activePresetId: BookPresetId;
  draftPresetId: BookPresetId;
  cooldownRemainingMs?: number;
  onSelectPreset: (id: BookPresetId) => void;
  onRenamePreset?: (id: BookPresetId, newName: string) => void;
}

/**
 * Single-active 3-preset tab strip (neutral default 配置 1/2/3, player-renameable, ZERO global swap CD!).
 */
export function BookPresetBar({
  presets,
  activePresetId,
  draftPresetId,
  onSelectPreset,
  onRenamePreset,
}: BookPresetBarProps) {
  const [editingId, setEditingId] = useState<BookPresetId | null>(null);
  const [nameInput, setNameInput] = useState("");

  function commitRename(id: BookPresetId) {
    const trimmed = nameInput.trim().slice(0, 12);
    setEditingId(null);
    if (trimmed && trimmed !== presets[id]?.name) {
      onRenamePreset?.(id, trimmed);
    }
  }

  return (
    <div className="gi-preset-strip" role="tablist" aria-label="Book! 预设方案">
      {BOOK_PRESET_IDS.map((id) => {
        const preset = presets[id];
        const isDraftSelected = draftPresetId === id;
        const isLiveActive = activePresetId === id;
        const isEditing = editingId === id;
        if (isEditing) {
          return (
            <form
              key={id}
              className="gi-preset-rename-form"
              onSubmit={(e) => {
                e.preventDefault();
                commitRename(id);
              }}
              style={{ display: "inline-flex", alignItems: "center", gap: 4 }}
            >
              <input
                type="text"
                value={nameInput}
                maxLength={12}
                autoFocus
                aria-label="自定义预设名称"
                onChange={(e) => setNameInput(e.target.value)}
                onBlur={() => commitRename(id)}
                style={{
                  width: 96,
                  padding: "4px 8px",
                  borderRadius: "var(--r-pill)",
                  border: "var(--line-thin) solid var(--sun)",
                  background: "var(--night-900)",
                  color: "var(--cream)",
                  fontSize: 12,
                }}
              />
              <button type="submit" className="gi-btn gi-btn--sm" aria-label="保存名称" style={{ padding: "4px 6px" }}>
                <Check size={13} />
              </button>
            </form>
          );
        }
        return (
          <div key={id} style={{ display: "inline-flex", alignItems: "center", gap: 2 }}>
            <button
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
            {onRenamePreset && isDraftSelected && (
              <button
                type="button"
                className="gi-preset-edit-btn"
                title="重命名此预设"
                aria-label={`重命名 ${preset.name}`}
                onClick={() => {
                  setNameInput(preset.name);
                  setEditingId(id);
                }}
                style={{
                  border: "none",
                  background: "transparent",
                  color: "var(--on-night-2)",
                  padding: 4,
                  cursor: "pointer",
                  display: "inline-flex",
                }}
              >
                <Pencil size={13} />
              </button>
            )}
          </div>
        );
      })}
    </div>
  );
}

export interface BookDraftConfirmBarProps {
  isDirty: boolean;
  diff: BookDraftDiff;
  cooldownRemainingMs?: number;
  saving: boolean;
  onConfirm: () => void;
  onDiscard: () => void;
}

/** Bottom sticky confirmation bar while draft has unsaved changes (ZERO global swap cooldown!) */
export function BookDraftConfirmBar({
  isDirty,
  diff,
  saving,
  onConfirm,
  onDiscard,
}: BookDraftConfirmBarProps) {
  if (!isDirty) return null;

  return (
    <div className="gi-draft-bar" role="status" aria-live="polite">
      <div style={{ display: "flex", flexDirection: "column", gap: 3, minWidth: 0 }}>
        <span className="gi-draft-note">
          调整顺序即时生效不重置；长周期工坊与奇蛋撤下自动暂停保进度
        </span>
        {diff.resetItems.length > 0 && (
          <small style={{ color: "var(--on-night-2)", fontSize: 11 }}>
            短周期产出重计：{diff.resetItems.map((item) => item.cardName).join("、")}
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
          disabled={saving}
          onClick={() => {
            playClick();
            onConfirm();
          }}
        >
          {saving ? "保存中…" : "确认配置"}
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
          以下短周期产宝卡仍有未领取收益，确认撤下将清零当轮产出（长周期工坊与奇蛋会自动暂停保进度）：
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
  cooldownRemainingMs?: number;
  onConfirmAndLeave: () => void;
  onDiscardAndLeave: () => void;
  onKeepEditing: () => void;
}

export function BookLeaveInterceptModal({
  open,
  diff,
  saving,
  onConfirmAndLeave,
  onDiscardAndLeave,
  onKeepEditing,
}: BookLeaveInterceptModalProps) {
  if (!open) return null;
  return (
    <Dialog title="草稿尚未确认生效" onClose={saving ? undefined : onKeepEditing}>
      <div className="gi-wmodal-body">
        <p className="gi-wmodal-desc">
          你调整了 Book! 配置但尚未点击【确认配置】。是否立即保存生效？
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
            将清空其未领短周期产出。
          </p>
        )}
        <div style={{ display: "flex", flexWrap: "wrap", gap: 8, justifyContent: "flex-end" }}>
          <button type="button" className="gi-btn gi-btn--ghost gi-btn--sm" disabled={saving} onClick={onKeepEditing}>
            继续调整
          </button>
          <button type="button" className="gi-btn gi-btn--night gi-btn--sm" disabled={saving} onClick={onDiscardAndLeave}>
            放弃修改
          </button>
          <button type="button" className="gi-btn gi-btn--sm" disabled={saving} onClick={onConfirmAndLeave}>
            {saving ? "保存中…" : "确认生效并离开"}
          </button>
        </div>
      </div>
    </Dialog>
  );
}
