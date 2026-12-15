import React from "react";
import { X } from "lucide-react";
import type { ActiveBuffBadge } from "../domain/types.ts";
import ActiveBuffBar from "./ActiveBuffBar.tsx";
import { BookDeckGlyph } from "../components/IslandGlyphs.jsx";
import { guideClass } from "../components/GuideSpotlight.jsx";
import { useI18n } from "../i18n/react.jsx";
import "../i18n/dict-ui-book.js";

export interface WidgetWorkbenchProps {
  buffs: ActiveBuffBadge[];
  /** @deprecated kept for older callers; no longer shown. */
  presetName?: string;
  deckCount: number;
  deckCapacity: number;
  /** @deprecated kept for older callers; no longer shown. */
  cooldownRemainingMs?: number;
  /** How many tiles can be collected / fired right now. */
  attentionCount?: number;
  /** Newly pulled Book!-usable cards not yet placed in the deck. */
  newBookCards?: Array<{ id: string; name: string }>;
  /** True when Book! still has free pages to drag a card into. */
  bookHasEmptySpace?: boolean;
  now?: number;
  onSelectBuff?: (buff: ActiveBuffBadge) => void;
  onOpenBook?: () => void;
  onOpenBookCard?: (cardId: string) => void;
  onDismissNewBookGuide?: () => void;
  onOpenSpells?: () => void;
  spellCount?: number;
  children: React.ReactNode;
}

/**
 * BOOK 秘宝工作台：
 *  - 标题 + 「N 件可领取」提醒（点按跳到第一张亮起的卡）
 *  - 正在生效（限时效果 + 可展开的常驻加成）
 *  - 卡牌小装置网格（手机单列、平板两列、桌面三列）
 *  - 底部快捷入口（召唤 Book! + 咒语袋）
 */
export default function WidgetWorkbench({
  buffs,
  deckCount,
  attentionCount = 0,
  newBookCards = [],
  bookHasEmptySpace = false,
  now,
  onSelectBuff,
  onOpenBook,
  onOpenBookCard,
  onDismissNewBookGuide,
  onOpenSpells,
  spellCount = 0,
  children,
}: WidgetWorkbenchProps) {
  const { t, cardName, cardNameById } = useI18n();
  const hasChildren = React.Children.count(children) > 0;
  const leadNewCard = newBookCards[0] || null;
  const leadNewName = leadNewCard ? cardNameById(leadNewCard.id, cardName(leadNewCard.name)) : "";
  const newGuideKey =
    newBookCards.length > 1
      ? bookHasEmptySpace
        ? "获得了「{name}」等 {n} 张卡，去 Book! 拖入空出战格就会生效"
        : "获得了「{name}」等 {n} 张卡，可去 Book! 拖入替换出战卡"
      : bookHasEmptySpace
        ? "获得了「{name}」，去 Book! 拖入空出战格就会生效"
        : "获得了「{name}」，可去 Book! 拖入替换出战卡";
  const newGuideParts = leadNewCard
    ? t(newGuideKey, { name: "\u0000", n: newBookCards.length }).split("\u0000")
    : null;
  const openNewCardInBook = () => {
    if (leadNewCard && onOpenBookCard) onOpenBookCard(leadNewCard.id);
    else onOpenBook?.();
  };

  function jumpToReady(event: React.MouseEvent<HTMLButtonElement>) {
    const root = event.currentTarget.closest(".gi-workbench");
    const first = root?.querySelector<HTMLElement>('[data-attention="true"]');
    first?.scrollIntoView({ behavior: "smooth", block: "center" });
  }

  return (
    <section className="gi-workbench" data-workbench-target="" aria-label={t("BOOK 秘宝工作台")}>
      <header className="gi-workbench-head">
        <div className="gi-workbench-title">
          <BookDeckGlyph size={20} />
          <h2>{t("BOOK 秘宝工作台")}</h2>
        </div>
        {attentionCount > 0 ? (
          <button type="button" className="gi-workbench-ready" onClick={jumpToReady}>
            <i className="gi-workbench-ready-dot" aria-hidden="true" />
            <b>{attentionCount}</b>
            <span>{t("件可领取 / 发动")}</span>
          </button>
        ) : (
          hasChildren && <span className="gi-workbench-idle">{t("{n} 张卡在工作", { n: deckCount })}</span>
        )}
      </header>

      <ActiveBuffBar buffs={buffs} onSelectBuff={onSelectBuff} now={now} />

      {leadNewCard && newGuideParts && (onOpenBookCard || onOpenBook) && (
        <div className={"gi-workbench-newguide" + (bookHasEmptySpace ? " is-room" : "")} role="status">
          <div className="gi-workbench-newguide-copy">
            <span className="gi-workbench-newguide-tag">{t("新秘宝")}</span>
            <span>
              {newGuideParts[0]}
              <b>{leadNewName}</b>
              {newGuideParts[1]}
            </span>
          </div>
          <div className="gi-workbench-newguide-actions">
            <button
              type="button"
              className={guideClass(bookHasEmptySpace, "gi-btn gi-btn--sm gi-workbench-newguide-cta")}
              onClick={openNewCardInBook}
            >
              <BookDeckGlyph size={14} />
              <span>{bookHasEmptySpace ? t("拖入 Book!") : t("去 Book!")}</span>
            </button>
            {onDismissNewBookGuide && (
              <button
                type="button"
                className="gi-workbench-newguide-close"
                aria-label={t("暂不提示")}
                onClick={onDismissNewBookGuide}
              >
                <X size={14} />
              </button>
            )}
          </div>
        </div>
      )}

      {hasChildren ? (
        <div className="gi-workbench-grid">{children}</div>
      ) : (
        <div className="gi-workbench-empty">
          <p>{t("工作台还空着。把能动手玩的卡放进 Book!，它们就会出现在这里。")}</p>
          {onOpenBook && (
            <button type="button" className="gi-btn" onClick={onOpenBook}>
              {t("召唤 Book!")}
            </button>
          )}
        </div>
      )}

      {/* Quick links: the empty state already carries 召唤 Book!, and 咒语袋 only
          points somewhere once the player owns spells. */}
      {((hasChildren && onOpenBook) || (onOpenSpells && spellCount > 0)) && (
        <div className="gi-workbench-dock">
          {hasChildren && onOpenBook && (
            <button type="button" className="gi-btn gi-workbench-dock-btn" onClick={onOpenBook}>
              <BookDeckGlyph size={16} />
              <span>{t("召唤 Book!")}</span>
            </button>
          )}
          {onOpenSpells && spellCount > 0 && (
            <button
              type="button"
              className="gi-btn gi-btn--sea gi-workbench-dock-btn"
              data-spell-target=""
              onClick={onOpenSpells}
            >
              <span>{t("咒语袋")}</span>
              <b className="gi-workbench-badge">{spellCount}</b>
            </button>
          )}
        </div>
      )}
    </section>
  );
}
