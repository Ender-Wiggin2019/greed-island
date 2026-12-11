import React from "react";
import type { ActiveBuffBadge } from "../domain/types.ts";
import ActiveBuffBar from "./ActiveBuffBar.tsx";
import { BookDeckGlyph } from "../components/IslandGlyphs.jsx";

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
  now?: number;
  onSelectBuff?: (buff: ActiveBuffBadge) => void;
  onOpenBook?: () => void;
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
  now,
  onSelectBuff,
  onOpenBook,
  onOpenSpells,
  spellCount = 0,
  children,
}: WidgetWorkbenchProps) {
  const hasChildren = React.Children.count(children) > 0;

  function jumpToReady(event: React.MouseEvent<HTMLButtonElement>) {
    const root = event.currentTarget.closest(".gi-workbench");
    const first = root?.querySelector<HTMLElement>('[data-attention="true"]');
    first?.scrollIntoView({ behavior: "smooth", block: "center" });
  }

  return (
    <section className="gi-workbench" data-workbench-target="" aria-label="BOOK 秘宝工作台">
      <header className="gi-workbench-head">
        <div className="gi-workbench-title">
          <BookDeckGlyph size={20} />
          <h2>BOOK 秘宝工作台</h2>
        </div>
        {attentionCount > 0 ? (
          <button type="button" className="gi-workbench-ready" onClick={jumpToReady}>
            <i className="gi-workbench-ready-dot" aria-hidden="true" />
            <b>{attentionCount}</b>
            <span>件可领取 / 发动</span>
          </button>
        ) : (
          hasChildren && <span className="gi-workbench-idle">{deckCount} 张卡在工作</span>
        )}
      </header>

      <ActiveBuffBar buffs={buffs} onSelectBuff={onSelectBuff} now={now} />

      {hasChildren ? (
        <div className="gi-workbench-grid">{children}</div>
      ) : (
        <div className="gi-workbench-empty">
          <p>工作台还空着。把能动手玩的卡放进 Book!，它们就会出现在这里。</p>
          {onOpenBook && (
            <button type="button" className="gi-btn" onClick={onOpenBook}>
              召唤 Book!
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
              <span>召唤 Book!</span>
            </button>
          )}
          {onOpenSpells && spellCount > 0 && (
            <button
              type="button"
              className="gi-btn gi-btn--sea gi-workbench-dock-btn"
              data-spell-target=""
              onClick={onOpenSpells}
            >
              <span>咒语袋</span>
              <b className="gi-workbench-badge">{spellCount}</b>
            </button>
          )}
        </div>
      )}
    </section>
  );
}
