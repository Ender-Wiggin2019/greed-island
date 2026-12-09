import React, { useLayoutEffect, useRef, useState } from "react";
import { ArrowLeft, ArrowRight, X } from "lucide-react";
import { AffixLine } from "../AffixLine";
import { BookDeckGlyph } from "../IslandGlyphs";
import { cardMaxAffixSlots, describeUniversalAffix } from "../../book-engine";
import { typeName } from "../../game";
import { playClick } from "../../utils/sound";

/* ============================================================================
 * CARD INSPECTOR — the index card that pops out of a sleeve.
 * Desktop: a popover anchored beside the sleeve. Phone: a bottom action sheet
 * above the tab bar. Same content: affixes (toggle to equip), equip / remove /
 * reorder, and the full detail dialog.
 * ============================================================================ */

const GAP = 12;

export default function CardInspector({
  item,
  slot = null,
  deckIndex = -1,
  deckLength = 0,
  anchor = null,
  sheet = false,
  busy = false,
  growth = {},
  coins = 0,
  resonanceIds,
  onAdd,
  onRemove,
  onNudge,
  onToggleAffix,
  onDetail,
  onClose,
}) {
  const ref = useRef(null);
  const [pos, setPos] = useState(null);

  useLayoutEffect(() => {
    if (sheet || !anchor || !ref.current) {
      setPos(null);
      return;
    }
    const el = ref.current;
    const w = el.offsetWidth;
    const h = el.offsetHeight;
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    let left = anchor.right + GAP;
    let side = "right";
    if (left + w > vw - 8) {
      left = anchor.left - GAP - w;
      side = "left";
    }
    if (left < 8) left = Math.max(8, Math.min(vw - w - 8, anchor.left + anchor.width / 2 - w / 2));
    const top = Math.max(76, Math.min(vh - h - 12, anchor.top + anchor.height / 2 - h / 2));
    setPos({ left, top, side });
  }, [anchor, sheet, item?.id, slot, deckIndex]);

  if (!item) return null;
  const { card } = item;
  const inDeck = deckIndex >= 0;
  const maxSlots = cardMaxAffixSlots(item.hasAlt);

  return (
    <div
      ref={ref}
      className={`gb-inspector ${sheet ? "is-sheet" : "is-pop"} ${item.tier.key}${pos ? ` from-${pos.side}` : ""}`}
      style={pos ? { left: pos.left, top: pos.top } : sheet ? undefined : { visibility: "hidden" }}
      role="dialog"
      aria-label={`${card.name} · 词条与出战`}
      data-no-swipe=""
    >
      {sheet && <i className="gb-insp-grip" aria-hidden="true" />}
      <header className="gb-insp-head">
        <span className={`gb-insp-rank ${item.tier.key}`}>{card.rank}</span>
        <div className="gb-insp-name">
          <strong>{card.name}</strong>
          <small>
            № {card.number} · {typeName[card.type] || ""}
            {item.hasAlt ? " · 异画" : ""}
            {item.copies > 0 ? ` · ×${item.copies}` : ""}
          </small>
        </div>
        <button type="button" className="gb-insp-x" onClick={onClose} aria-label="收起">
          <X size={16} />
        </button>
      </header>

      {item.deckCard ? (
        <div className="gb-insp-lines">
          <AffixLine affix={item.exclusive} compact detail={{ cardName: card.name }} />
          {item.entry.unlocked.map((a) => {
            const info = describeUniversalAffix(a);
            if (!info) return null;
            const isOn = item.entry.equipped.includes(a.id);
            const live = slot?.activeAffixes?.find((x) => x.id === a.id);
            return (
              <AffixLine
                key={a.id}
                affix={live && isOn ? live : info}
                compact
                active={isOn}
                onToggle={item.entry.unlocked.length > 1 || !isOn ? () => onToggleAffix?.(item, a.id) : null}
                toggleHint={`可装 ${maxSlots} 条`}
                detail={{
                  cardName: card.name,
                  growthStacks: growth[item.id] || 0,
                  walletCoins: coins,
                  activeResonanceIds: resonanceIds,
                }}
              />
            );
          })}
          {item.entry.unlocked.length === 0 && <small className="gb-insp-note">再抽到这张卡，会长出随机词条。</small>}
          {item.entry.unlocked.length > 1 && (
            <small className="gb-insp-note">
              点词条看详情 · 右侧切换装备 · 可装 {maxSlots} 条{item.hasAlt ? "" : "（异画可装 2 条）"}
            </small>
          )}
        </div>
      ) : (
        <p className="gb-insp-desc">{item.isGM ? "GM 专用档案卡，不能放入 Book!。" : card.type === "spell" ? "咒语卡收在书里，暂不能出战。" : card.description}</p>
      )}

      <footer className="gb-insp-actions">
        {item.deckCard &&
          (inDeck ? (
            <>
              <button type="button" className="gi-btn gi-btn--paper gi-btn--sm" onClick={() => onNudge?.(item.id, -1)} disabled={busy || deckIndex <= 0} aria-label="左移">
                <ArrowLeft size={15} />
              </button>
              <button type="button" className="gi-btn gi-btn--paper gi-btn--sm" onClick={() => onNudge?.(item.id, 1)} disabled={busy || deckIndex >= deckLength - 1} aria-label="右移">
                <ArrowRight size={15} />
              </button>
              <button type="button" className="gi-btn gi-btn--coral gi-btn--sm" onClick={() => onRemove?.(item.id)} disabled={busy}>
                取出
              </button>
            </>
          ) : (
            <button type="button" className="gi-btn gi-btn--sm gb-insp-equip" onClick={() => onAdd?.(item.id)} disabled={busy}>
              <BookDeckGlyph size={15} /> 放入出战页
            </button>
          ))}
        <button
          type="button"
          className="gi-btn gi-btn--night gi-btn--sm gb-insp-more"
          onClick={() => {
            playClick();
            onDetail?.(card, item.hasAlt ? "alt" : "normal");
          }}
        >
          详情
        </button>
      </footer>
    </div>
  );
}
