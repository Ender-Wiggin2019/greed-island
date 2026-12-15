import React, { useLayoutEffect, useRef, useState } from "react";
import { ArrowLeft, ArrowRight, Sparkles, X } from "lucide-react";
import { guideClass } from "../GuideSpotlight";
import { BookDeckGlyph } from "../IslandGlyphs";
import { GrowthRules } from "../GrowthReport";
import { CoinText } from "../CoinText";
import { SubAffixRow } from "../SubAffixUI.tsx";
import { maxSubAffixSlots } from "../../domain/sub-affixes.ts";
import { getPrimaryAffixView } from "../../domain/widgets-engine.ts";
import { getCardTagDescriptors, hasCardTag } from "../../domain/card-tags.ts";
import { getSpecialCardEffect } from "../../game-rules.js";
import { BOOK_MAX_CARDS } from "../../domain/book-limits.ts";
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
  maxCards = BOOK_MAX_CARDS,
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
  deckCreatures = [],
  cushionTargetId = null,
  onBindCushion,
  onTriggerGmToy,
  hasHiddenEgg = false,
}) {
  const ref = useRef(null);
  const [pos, setPos] = useState(null);
  const [rulesOpen, setRulesOpen] = useState(false);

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
  const maxSlots = maxSubAffixSlots(item.hasAlt);
  const primary = item.primary || getPrimaryAffixView(card, { hasAltArt: item.hasAlt });
  const specialEffect = !item.deckCard ? getSpecialCardEffect(card.id) : null;
  const v5Unlocked = item.v5Unlocked || [];
  const v5EquippedIds = item.v5Entry?.equipped || [];
  const tags = Array.isArray(item.tags) && item.tags.length > 0 ? item.tags : getCardTagDescriptors(card.id);
  const stock = item.consumableStock || null;
  const isCushion = String(card.id) === "030";
  const showCushionPicker = isCushion && inDeck && typeof onBindCushion === "function";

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
            {stock ? (stock.remaining === 0 ? ` · 空瓶 0/${stock.max}（可送回收屋恢复）` : ` · 剩 ${stock.remaining}/${stock.max}`) : item.depleted ? " · 已用完" : item.copies > 1 ? ` · 持有 ${item.copies} 张` : ""}
          </small>
          {tags.length > 0 && (
            <span style={{ display: "inline-flex", flexWrap: "wrap", gap: 4, marginTop: 3 }}>
              {tags.map((t) => (
                <span key={t.id} className="gi-tag-pill" style={{ fontSize: 10 }}>
                  {t.label}
                </span>
              ))}
            </span>
          )}
        </div>
        <button type="button" className="gb-insp-x" onClick={onClose} aria-label="收起">
          <X size={16} />
        </button>
      </header>

      {item.deckCard && primary ? (
        <div className="gb-insp-lines" style={{ display: "grid", gap: 8 }}>
          <div className="gi-wmodal-stage-pad" style={{ padding: "8px 10px", gap: 6 }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 6 }}>
              <strong style={{ fontSize: 13, color: "var(--cream)" }}>
                {inDeck ? (slot?.overflow ? "页数不够 · 未生效" : "生效中") : "放入后"} · Lv.{primary.level}
              </strong>
              <small style={{ color: "var(--sun)" }}>
                {primary.maxed
                  ? "已满级 · 重复卡换金币"
                  : `还差 ${Math.max(
                      1,
                      primary.stepNeed != null
                        ? primary.stepNeed - primary.stepCopies
                        : (Number(primary.nextExp) || 0) - (Number(primary.exp) || 0),
                    )} 经验升级`}
              </small>
            </div>
            <p style={{ margin: 0, fontSize: 12.5, lineHeight: 1.4, color: "var(--on-night-2)" }}>
              <CoinText text={primary.effectLine} />
            </p>
            <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
              <div className="gi-wtile-track" aria-hidden="true" style={{ flex: 1 }}>
                <div className="gi-wtile-fill" style={{ width: `${Math.round(primary.progress * 100)}%` }} />
              </div>
              <small style={{ color: "var(--on-night-3)", fontSize: 11, fontFamily: "var(--font-num)" }}>
                {primary.maxed ? "MAX" : `EXP ${primary.stepCopies}/${primary.stepNeed ?? "-"}`}
              </small>
            </div>
            <button
              type="button"
              className="gi-insp-rules-toggle"
              aria-expanded={rulesOpen}
              onClick={() => {
                playClick();
                setRulesOpen((v) => !v);
              }}
              style={{
                justifySelf: "start",
                padding: 0,
                border: 0,
                background: "none",
                color: "var(--sky-hi)",
                fontSize: 11.5,
                textDecoration: "underline",
                textUnderlineOffset: 3,
                cursor: "pointer",
              }}
            >
              {rulesOpen ? "收起成长规则" : "怎么获得经验？"}
            </button>
            {rulesOpen && <GrowthRules compact />}
            {primary.isWidget && (
              <small style={{ color: "var(--on-night-3)", fontSize: 11 }}>放入后，商店工作台会出现它的快捷卡位</small>
            )}
            {primary.altBoostLabel && (
              <small style={{ color: "var(--sun-hi)", fontSize: 11 }}>{primary.altBoostLabel}</small>
            )}
          </div>

          {showCushionPicker && (
            <div className="gi-wmodal-stage-pad" style={{ padding: "8px 10px", gap: 6 }}>
              <span className="gi-eyebrow">愿望软垫 · 垫于哪张【生物】卡下？</span>
              {deckCreatures.length === 0 ? (
                <small style={{ color: "var(--on-night-2)" }}>
                  先在出战页放入至少 1 张【生物】卡，即可垫入增强 +25%～+45%。
                </small>
              ) : (
                <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
                  {deckCreatures.map((cr) => {
                    const active = cushionTargetId === cr.id;
                    return (
                      <button
                        key={cr.id}
                        type="button"
                        disabled={busy}
                        className={"gi-buff-chip " + (active ? "is-sun" : "is-night")}
                        style={{ cursor: "pointer" }}
                        onClick={() => {
                          playClick();
                          onBindCushion(active ? null : cr.id);
                        }}
                      >
                        {cr.name}
                        {active ? " · 已垫入" : ""}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {v5Unlocked.length > 0 ? (
            <div style={{ display: "grid", gap: 6 }}>
              {v5Unlocked.map((sub) => {
                const isOn = v5EquippedIds.includes(sub.id);
                const canToggle = Boolean(onToggleAffix) && (v5Unlocked.length > 1 || !isOn);
                return (
                  <SubAffixRow
                    key={sub.id}
                    affix={sub}
                    mode="equip"
                    compact
                    equipped={isOn}
                    canToggle={canToggle}
                    disabled={busy}
                    cardName={card.name}
                    onToggle={() => onToggleAffix?.(item, sub.id)}
                  />
                );
              })}
              {v5Unlocked.length > 1 && (
                <small className="gb-insp-note">
                  点右侧按钮装上或卸下 · 最多 {maxSlots} 条{item.hasAlt || maxSlots > 1 ? "" : " · 异画可装 2 条"}
                </small>
              )}
            </div>
          ) : (
            <small className="gb-insp-note">还没有副词条 · 再开到这张卡时有机会觉醒</small>
          )}
        </div>
      ) : (
        <div className="gb-insp-lines" style={{ display: "grid", gap: 6 }}>
          {specialEffect && (
            <div className="gi-wmodal-stage-pad" style={{ padding: "8px 10px", gap: 4 }}>
              <strong style={{ fontSize: 12.5, color: "var(--sun-hi)" }}>{specialEffect.title}</strong>
              <p style={{ margin: 0, fontSize: 12.5, lineHeight: 1.4, color: "var(--on-night-2)" }}>
                <CoinText text={specialEffect.summary} />
              </p>
            </div>
          )}
          <p className="gb-insp-desc">
            {item.isGM
              ? "GM 暗域的隐藏彩蛋卡。"
              : item.depleted
                ? "次数用完了。图鉴记录还在，再开到就能补满。"
                : card.type === "spell"
                  ? "咒语卡不用放进出战页，在商店的咒语袋里施放。"
                  : card.description}
          </p>
        </div>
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
            <button
              type="button"
              className={guideClass(
                guide,
                deckLength >= maxCards ? "gi-btn gi-btn--night gi-btn--sm gb-insp-equip" : "gi-btn gi-btn--sm gb-insp-equip",
              )}
              onClick={() => onAdd?.(item.id)}
              disabled={busy}
            >
              <BookDeckGlyph size={15} /> {deckLength >= maxCards ? `已达 ${maxCards} 张上限` : "放入出战页"}
            </button>
          ))}
        {item.isGM && onTriggerGmToy && (
          <button
            type="button"
            className="gi-btn gi-btn--sm"
            disabled={busy}
            onClick={() => {
              playClick();
              onTriggerGmToy(item.id);
            }}
          >
            发动暗域特权
          </button>
        )}
        <button
          type="button"
          className={
            hasHiddenEgg
              ? "gi-btn gi-btn--sm gb-insp-more"
              : "gi-btn gi-btn--night gi-btn--sm gb-insp-more"
          }
          onClick={() => {
            playClick();
            onDetail?.(card, item.hasAlt ? "alt" : "normal");
          }}
        >
          {hasHiddenEgg ? (
            <>
              <Sparkles size={14} aria-hidden="true" /> 查看奇遇
            </>
          ) : (
            "详情"
          )}
        </button>
      </footer>
    </div>
  );
}
