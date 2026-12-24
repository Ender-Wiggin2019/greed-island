import React, { useState } from "react";
import { Pencil, Check } from "lucide-react";
import Dialog from "./Dialog.jsx";
import type { BookDraftDiff, BookPreset, BookPresetId } from "../domain/types.ts";
import { BOOK_PRESET_IDS, DEFAULT_PRESET_NAMES } from "../domain/book-presets.ts";
import { playClick, playDialClick } from "../utils/sound.js";
import { useI18n } from "../i18n/react.jsx";
import "../i18n/dict-ui-book.js";

export interface BookPresetBarProps {
  presets: Record<BookPresetId, BookPreset>;
  activePresetId: BookPresetId;
  duelPresetId?: BookPresetId | null;
  draftPresetId: BookPresetId;
  cooldownRemainingMs?: number;
  onSelectPreset: (id: BookPresetId) => void;
  onRenamePreset?: (id: BookPresetId, newName: string) => void;
  onSetPrimaryPreset?: (id: BookPresetId) => void | Promise<unknown>;
  onSetDuelPreset?: (id: BookPresetId) => void | Promise<unknown>;
}

/**
 * Single-active 3-preset tab strip (neutral default 配置 1/2/3, player-renameable, ZERO global swap CD!).
 */
export function BookPresetBar({
  presets,
  activePresetId,
  duelPresetId = null,
  draftPresetId,
  onSelectPreset,
  onRenamePreset,
  onSetPrimaryPreset,
  onSetDuelPreset,
}: BookPresetBarProps) {
  const { t, tx } = useI18n();
  const [editingId, setEditingId] = useState<BookPresetId | null>(null);
  const [nameInput, setNameInput] = useState("");
  const toyBuild = typeof __GI_TOY_BUILD__ !== "undefined" && __GI_TOY_BUILD__;
  const canRename = !toyBuild && Boolean(onRenamePreset);

  function commitRename(id: BookPresetId) {
    const trimmed = nameInput.trim().slice(0, 12);
    setEditingId(null);
    if (trimmed && trimmed !== presets[id]?.name && trimmed !== tx(presets[id]?.name)) {
      onRenamePreset?.(id, trimmed);
    }
  }

  return (
    <div className="gb-presets" role="tablist" aria-label={t("出战配置")}>
      {BOOK_PRESET_IDS.map((id) => {
        const preset = presets[id];
        const displayName = toyBuild ? t(DEFAULT_PRESET_NAMES[id]) : tx(preset.name);
        const isDraftSelected = draftPresetId === id;
        const isLiveActive = activePresetId === id;
        const isEditing = canRename && editingId === id;
        if (isEditing) {
          return (
            <form
              key={id}
              className="gb-preset-rename"
              onSubmit={(e) => {
                e.preventDefault();
                commitRename(id);
              }}
            >
              <input
                type="text"
                value={nameInput}
                maxLength={12}
                autoFocus
                aria-label={t("配置名称")}
                onChange={(e) => setNameInput(e.target.value)}
                onBlur={() => commitRename(id)}
              />
              <button type="submit" className="gb-preset-ok" aria-label={t("保存名称")}>
                <Check size={14} />
              </button>
            </form>
          );
        }
        return (
          <div key={id} className={"gb-preset" + (isDraftSelected ? " is-on" : "")}>
            <div className="gb-preset-row">
              <button
                type="button"
                role="tab"
                aria-selected={isDraftSelected}
                className="gb-preset-tab"
                title={isLiveActive ? t("正在使用") : t("切换到这套配置")}
                onClick={() => {
                  if (isDraftSelected) return;
                  playDialClick();
                  onSelectPreset(id);
                }}
              >
                {isLiveActive && <i className="gb-preset-live" aria-label={t("正在使用")} />}
                <span>{displayName}</span>
              </button>
              {canRename && isDraftSelected && (
                <button
                  type="button"
                  className="gb-preset-edit"
                  title={t("改名")}
                  aria-label={t("给 {name} 改名", { name: displayName })}
                  onClick={() => {
                    setNameInput(displayName);
                    setEditingId(id);
                  }}
                >
                  <Pencil size={12} />
                </button>
              )}
            </div>
            {(isLiveActive || duelPresetId === id) && (
              <div className="gb-preset-status" aria-label={t("配置状态")}>
                {isLiveActive && <em className="gb-preset-main" title={t("当前主卡组")}>{t("主卡组")}</em>}
                {duelPresetId === id && (
                  <em className="gb-preset-duel" title={t("对决默认出战页")}>{t("对战")}</em>
                )}
              </div>
            )}
            {isDraftSelected && (onSetPrimaryPreset || onSetDuelPreset) && (
              <div className="gb-preset-tools">
                {!isLiveActive && onSetPrimaryPreset && (
                  <button
                    type="button"
                    className="gb-preset-action"
                    title={t("将这套配置设为主卡组")}
                    onClick={() => {
                      playClick();
                      void onSetPrimaryPreset(id);
                    }}
                  >
                    {t("设为主卡组")}
                  </button>
                )}
                {onSetDuelPreset && duelPresetId !== id && (
                  <button
                    type="button"
                    className="gb-preset-action is-duel"
                    title={t("将这套配置标记为对战默认")}
                    onClick={() => {
                      playClick();
                      void onSetDuelPreset(id);
                    }}
                  >
                    {t("设为对战")}
                  </button>
                )}
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}

export interface BookDraftConfirmBarProps {
  isDirty: boolean;
  editOnly?: boolean;
  diff: BookDraftDiff;
  cooldownRemainingMs?: number;
  saving: boolean;
  deckCount?: number;
  onConfirm: () => void;
  onDiscard: () => void;
}

/** "Changes not live yet" bar. Phone: floats above the tab bar so it is never scrolled away. */
export function BookDraftConfirmBar({
  isDirty,
  editOnly = false,
  diff,
  saving,
  deckCount,
  onConfirm,
  onDiscard,
}: BookDraftConfirmBarProps) {
  const { t, lang, cardName, cardNameById } = useI18n();
  if (!isDirty) return null;
  const restarts = diff.resetItems
    .map((item) => cardNameById(item.cardId, cardName(item.cardName)))
    .filter(Boolean);
  const sep = lang === "en" ? ", " : "、";

  return (
    <div className="gb-draft" role="status" aria-live="polite">
      <div className="gb-draft-text">
        <b>
          {t(editOnly ? "备用配置尚未保存" : "出战页改动还没生效")}
          {typeof deckCount === "number" ? t(" · {n} 张", { n: deckCount }) : ""}
        </b>
        {!editOnly && restarts.length > 0 && <small>{t("重新计时：{names}", { names: restarts.join(sep) })}</small>}
      </div>
      <div className="gb-draft-actions">
        <button
          type="button"
          className="gi-btn gi-btn--ghost gi-btn--sm"
          disabled={saving}
          onClick={() => {
            playClick();
            onDiscard();
          }}
        >
          {t("撤销")}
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
          {saving ? t("保存中…") : t(editOnly ? "保存配置" : "确认生效")}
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
  const { t, tx, cardName, cardNameById } = useI18n();
  if (!open) return null;
  const lostItems = diff.resetItems.filter((item) => item.hasUnclaimedOutput);
  return (
    <Dialog title={t("取出后会重置连击进度")} onClose={saving ? undefined : onCancel}>
      <div className="gi-wmodal-body">
        <p className="gi-wmodal-desc">
          {t("取出以下卡牌会重置其连击进度（已攒满的金币充能与长期养成的蛋/圣地会自动保留）：")}
        </p>
        <ul style={{ margin: 0, paddingLeft: 18, display: "grid", gap: 6, fontSize: 13 }}>
          {lostItems.map((item) => (
            <li key={item.cardId}>
              <b>{cardNameById(item.cardId, cardName(item.cardName))}</b>
              {item.unclaimedLabel ? ` · ${tx(item.unclaimedLabel)}` : ""}
            </li>
          ))}
        </ul>
        <div style={{ display: "flex", justifyContent: "flex-end", gap: 8, marginTop: 6 }}>
          <button type="button" className="gi-btn gi-btn--ghost gi-btn--sm" disabled={saving} onClick={onCancel}>
            {t("继续调整")}
          </button>
          <button type="button" className="gi-btn gi-btn--coral gi-btn--sm" disabled={saving} onClick={onConfirm}>
            {saving ? t("保存中…") : t("仍然生效")}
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
  const { t, lang, cardName, cardNameById } = useI18n();
  if (!open) return null;
  const sep = lang === "en" ? ", " : "、";
  const lostNames = diff.resetItems
    .filter((i) => i.hasUnclaimedOutput)
    .map((i) => cardNameById(i.cardId, cardName(i.cardName)))
    .join(sep);
  return (
    <Dialog title={t("Book! 改动还没保存")} onClose={saving ? undefined : onKeepEditing}>
      <div className="gi-wmodal-body">
        <p className="gi-wmodal-desc">
          {t("出战页的改动还没保存，离开前要保存吗？不保存的话，这次的调整会被丢弃。")}
        </p>
        {diff.hasUnclaimedLoss && (
          <p className="gi-wmodal-desc" style={{ color: "var(--coral-hi)" }}>
            {t("取出 {names} 会清零它们还没领的金币。", { names: lostNames })}
          </p>
        )}
        <div style={{ display: "flex", flexWrap: "wrap", gap: 8, justifyContent: "flex-end" }}>
          <button type="button" className="gi-btn gi-btn--ghost gi-btn--sm" disabled={saving} onClick={onKeepEditing}>
            {t("继续调整")}
          </button>
          <button type="button" className="gi-btn gi-btn--night gi-btn--sm" disabled={saving} onClick={onDiscardAndLeave}>
            {t("不保存，离开")}
          </button>
          <button type="button" className="gi-btn gi-btn--sm" disabled={saving} onClick={onConfirmAndLeave}>
            {saving ? t("保存中…") : t("保存并离开")}
          </button>
        </div>
      </div>
    </Dialog>
  );
}
