import React from "react";
import type { ActiveBuffBadge } from "../domain/types.ts";
import { WidgetGlyph } from "../components/IslandGlyphs.jsx";

export interface ActiveBuffBarProps {
  buffs: ActiveBuffBadge[];
  onSelectBuff?: (buff: ActiveBuffBadge) => void;
  compact?: boolean;
}

/**
 * 顶部「生效中的 Buff」珐琅徽章芯片条
 * 切换奇兽姿态或激活常驻特权时，对应徽章即时翻转刷新。
 */
export default function ActiveBuffBar({ buffs, onSelectBuff, compact = false }: ActiveBuffBarProps) {
  return (
    <div
      className={"gi-buff-bar" + (compact ? " is-compact" : "")}
      data-buff-target=""
      role="region"
      aria-label="生效中的 Buff"
    >
      <span className="gi-buff-bar-head">
        <i className="gi-sparkle" aria-hidden="true" />
        <span>生效中的 Buff</span>
      </span>

      {buffs.length === 0 ? (
        <span className="gi-buff-empty">放入奇兽或特权卡激活增益</span>
      ) : (
        <div className="gi-buff-strip">
          {buffs.map((buff) => (
            <button
              key={`${buff.id}:${buff.stanceKey ?? "base"}`}
              type="button"
              className={`gi-buff-chip is-${buff.accent}`}
              title={buff.detail}
              onClick={() => onSelectBuff?.(buff)}
            >
              <span className="gi-buff-icon" aria-hidden="true">
                <WidgetGlyph name={buff.icon} size={14} />
              </span>
              <span className="gi-buff-label">{buff.label}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
