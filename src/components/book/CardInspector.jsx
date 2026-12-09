import React, { useLayoutEffect, useRef, useState } from "react";
import { ArrowLeft, ArrowRight, X } from "lucide-react";
import { AffixLine, GrowthMeter } from "../AffixLine";
import { guideClass } from "../GuideSpotlight";
import { BookDeckGlyph } from "../IslandGlyphs";
import { cardMaxAffixSlots, describeUniversalAffix } from "../../book-engine";
import { typeName } from "../../game";
import { playClick } from "../../utils/sound";

/* ============================================================================
 * CARD INSPECTOR — the index card that pops out of a sleeve.
 * Desktop: a popover anchored beside the sleeve. Phone: a bottom action sheet
 * above the tab bar. Same content: the one-line core effect, growth level,
 * 1–2 universal affixes (toggle to equip), equip / remove / reorder, detail.
 *
 * Props
 *   item         binder entry (binder-model.buildBinderEntries)
 *   slot         resolved Book! slot when the card is placed (live affixes, growth)
 *   deckIndex    position in the deck (-1 = not placed) · deckLength
 *   anchor       DOMRect-like of the sleeve (desktop popover) · sheet (phone)
 *   busy         disables the actions while a save is in flight
 *   guide        first-run spotlight on 「放入出战页」 (tutorial step "place")
 *   onAdd(id) · onRemove(id) · onNudge(id, dir) · onToggleAffix(item, affixId)
 *   onDetail(card, variant) · onClose()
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
  guide = false,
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
  const exclusive = slot?.exclusiveAffix || item.exclusive;
  const growth = slot?.growth || item.growth || null;
  const questStacks = slot?.questStacks ?? item.questStacks ?? 0;
  const unlocked = item.entry?.unlocked || [];
  const equipped = item.entry?.equipped || [];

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
          <AffixLine affix={exclusive} compact detail={{ cardName: card.name, cardId: item.id, growth }} />
          {growth && <GrowthMeter growth={growth} compact />}
          {unlocked.map((a) => {
            const info = describeUniversalAffix(a);
            if (!info) return null;
            const isOn = equipped.includes(a.id);
            const live = slot?.activeAffixes?.find((x) => x.id === a.id);
            return (
              <AffixLine
                key={a.id}
                affix={live && isOn ? live : info}
                compact
                active={isOn}
                stacks={a.id === "quest" ? questStacks : null}
                onToggle={unlocked.length > 1 || !isOn ? () => onToggleAffix?.(item, a.id) : null}
                toggleHint={`可装 ${maxSlots} 条`}
                detail={{ cardName: card.name, questStacks }}
              />
            );
          })}
          {unlocked.length === 0 && <small className="gb-insp-note">再抽到这张卡，会长出随机词条。</small>}
          {unlocked.length > 1 && (
            <small className="gb-insp-note">
              右侧切换装备 · 可装 {maxSlots} 条{item.hasAlt ? "" : "（异画可装 2 条）"}
            </small>
          )}
        </div>
      ) : (
        <p className="gb-insp-desc">
          {item.isGM ? "GM 专用档案卡，不能放入 Book!。" : card.type === "spell" ? "咒语卡在商店「咒语与旅途」里施放。" : card.description}
        </p>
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
            <button type="button" className={guideClass(guide, "gi-btn gi-btn--sm gb-insp-equip")} onClick={() => onAdd?.(item.id)} disabled={busy}>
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
