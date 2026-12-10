import React from "react";
import type { ActiveBuffBadge } from "../domain/types.ts";
import ActiveBuffBar from "./ActiveBuffBar.tsx";
import { BookDeckGlyph } from "../components/IslandGlyphs.jsx";

export interface WidgetWorkbenchProps {
  buffs: ActiveBuffBadge[];
  presetName?: string;
  deckCount: number;
  deckCapacity: number;
  cooldownRemainingMs?: number;
  onSelectBuff?: (buff: ActiveBuffBadge) => void;
  onOpenBook?: () => void;
  onOpenSpells?: () => void;
  spellCount?: number;
  children: React.ReactNode;
}

/**
 * BOOK 秘宝工作台主舞台容器：
 *  - 顶栏工作台头（当前预设 + 页数 + 换组 CD）
 *  - 顶部生效中的 Buff 徽章条
 *  - 移动端 2 列 × 1/2 屏宽 Bento 互动组件网格
 *  - 底部快捷入口（召唤 Book! + 咒语袋）
 */
export default function WidgetWorkbench({
  buffs,
  presetName = "日常产出",
  deckCount,
  deckCapacity,
  cooldownRemainingMs = 0,
  onSelectBuff,
  onOpenBook,
  onOpenSpells,
  spellCount = 0,
  children,
}: WidgetWorkbenchProps) {
  const hasChildren = React.Children.count(children) > 0;

  return (
    <section
      className="gi-workbench"
      data-workbench-target=""
      aria-label="BOOK 秘宝工作台"
    >
      <header className="gi-workbench-head">
        <div className="gi-workbench-title">
          <BookDeckGlyph size={18} />
          <h2>BOOK 秘宝工作台</h2>
          <span className="gi-workbench-preset">{presetName}</span>
        </div>
        <div className="gi-workbench-stats">
          <span className="gi-workbench-cap">
            {deckCount}/{deckCapacity} 页
          </span>
          {cooldownRemainingMs > 0 && (
            <span className="gi-workbench-cd">
              换组 CD {Math.ceil(cooldownRemainingMs / 1000)}s
            </span>
          )}
        </div>
      </header>

      <ActiveBuffBar buffs={buffs} onSelectBuff={onSelectBuff} />

      {hasChildren ? (
        <div className="gi-workbench-grid">{children}</div>
      ) : (
        <div className="gi-workbench-empty">
          <p>工作台空空如也，召唤 Book! 放入奇兽或秘宝卡吧。</p>
          {onOpenBook && (
            <button type="button" className="gi-btn" onClick={onOpenBook}>
              召唤 Book!
            </button>
          )}
        </div>
      )}

      {(onOpenBook || onOpenSpells) && (
        <div className="gi-workbench-dock">
          {onOpenBook && (
            <button type="button" className="gi-btn gi-workbench-dock-btn" onClick={onOpenBook}>
              <BookDeckGlyph size={16} />
              <span>召唤 Book!</span>
            </button>
          )}
          {onOpenSpells && (
            <button
              type="button"
              className="gi-btn gi-btn--sea gi-workbench-dock-btn"
              data-spell-target=""
              onClick={onOpenSpells}
            >
              <span>咒语袋</span>
              {spellCount > 0 && <b className="gi-workbench-badge">{spellCount}</b>}
            </button>
          )}
        </div>
      )}
    </section>
  );
}
