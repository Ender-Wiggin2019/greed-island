import React, { useState } from "react";
import type { ActiveBuffBadge } from "../domain/types.ts";
import { WidgetGlyph, HourglassGlyph } from "../components/IslandGlyphs.jsx";
import { getCatalogCard } from "../domain/cards-catalog.ts";
import { formatCountdown } from "./widget-presentation.ts";
import { CoinText } from "../components/CoinText.jsx";
import { useI18n } from "../i18n/react.jsx";
import "../i18n/dict-ui-book.js";

export interface ActiveBuffBarProps {
  buffs: ActiveBuffBadge[];
  onSelectBuff?: (buff: ActiveBuffBadge) => void;
  compact?: boolean;
  now?: number;
}

/**
 * 「正在生效」条：限时效果（温泉开放、补充剂…）带实时倒计时直接摆出来；
 * 常驻加成收进一个可展开的小账本，展开后用卡名 + 白话说明列出。
 */
export default function ActiveBuffBar({ buffs, onSelectBuff, compact = false, now = Date.now() }: ActiveBuffBarProps) {
  const { t, tx, cardNameById } = useI18n();
  const [open, setOpen] = useState(false);
  const timed = buffs.filter((b) => b.expiresAt && b.expiresAt > now);
  const passive = buffs.filter((b) => !b.expiresAt);
  if (timed.length === 0 && passive.length === 0) return null;

  return (
    <div className={"gi-buff-bar" + (compact ? " is-compact" : "") + (open ? " is-open" : "")} data-buff-target="" role="region" aria-label={t("正在生效")}>
      <div className="gi-buff-row">
        {timed.map((buff) => (
          <button
            key={`${buff.id}:${buff.stanceKey ?? "base"}`}
            type="button"
            className={`gi-buff-chip is-timed is-${buff.accent}`}
            title={tx(buff.detail)}
            onClick={() => onSelectBuff?.(buff)}
          >
            <span className="gi-buff-icon" aria-hidden="true">
              <WidgetGlyph name={buff.icon} size={14} />
            </span>
            <span className="gi-buff-label">{tx(buff.label)}</span>
            <span className="gi-buff-timer">
              <HourglassGlyph size={11} />
              {tx(formatCountdown((buff.expiresAt || now) - now))}
            </span>
          </button>
        ))}
        {passive.length > 0 && (
          <button
            type="button"
            className="gi-buff-ledger-btn"
            aria-expanded={open}
            onClick={() => setOpen((v) => !v)}
          >
            <i className="gi-sparkle" aria-hidden="true" />
            <span>{t("常驻加成")}</span>
            <b>{passive.length}</b>
            <span className="gi-buff-caret" aria-hidden="true" />
          </button>
        )}
      </div>
      {open && passive.length > 0 && (
        <ul className="gi-buff-ledger">
          {passive.map((buff) => {
            const card = getCatalogCard(buff.cardId);
            return (
              <li key={`${buff.id}:${buff.stanceKey ?? "base"}`}>
                <button type="button" className={`gi-buff-line is-${buff.accent}`} onClick={() => onSelectBuff?.(buff)}>
                  <span className="gi-buff-icon" aria-hidden="true">
                    <WidgetGlyph name={buff.icon} size={14} />
                  </span>
                  <span className="gi-buff-line-text">
                    <b>{card ? cardNameById(card.id, card.name) : tx(buff.label)}</b>
                    <small><CoinText keywords text={tx(buff.detail)} /></small>
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
