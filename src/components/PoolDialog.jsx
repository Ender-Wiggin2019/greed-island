import React, { useLayoutEffect, useMemo, useRef, useState } from "react";
import { Sparkles } from "lucide-react";
import { Catalog, CardDetail } from "./Collection";
import Dialog from "./Dialog";
import { AffixPrismGlyph, GreedRingGlyph } from "./IslandGlyphs";
import { isFullArtPack } from "./Pack";
import { series } from "../game";
import {
  LUCK_PASSBOOK_CARD_ID,
  eligibleCards as getPackCards,
  summarizePackOdds,
} from "../game-rules";
import "../styles/shop.css";

/* ============================================================================
 * 卡池档案 · PoolDialog (v4 pools, docs/gameplay-v4.md §3)
 *
 * Props: storyProgress pack cards owned ownedCardIds book onUpdateCardAffix
 *   onToggleBookDeck luck dice onLuckUpdated onOpenDice onClose
 *   + optional `severed` (card ids on an ACTIVE 014 sever board, e.g.
 *     adventure.sever.active ? adventure.sever.cards : []). When omitted it
 *     falls back to book.sever.cards if book.sever.active; those cards are
 *     skipped exactly like the draw does.
 *
 * The pool comes from game-rules `eligibleCards` (→ pack-ladder `packPool`), so
 * the 15 event-reserved cards are never listed; odds use `summarizePackOdds`
 * with the same pool. 全幅包 shows its guaranteed full-art line instead of a rate.
 * ========================================================================== */

const NO_IDS = [];

/* Only an active 014 board removes cards from the pools. */
function severedIdsFrom(severed, book) {
  const board = book?.sever;
  const source = Array.isArray(severed)
    ? severed
    : severed instanceof Set
      ? Array.from(severed)
      : board && board.active && Array.isArray(board.cards)
        ? board.cards
        : null;
  return source ? source.map(String) : NO_IDS;
}

export default function PoolDialog({
  storyProgress,
  pack,
  cards,
  owned,
  ownedCardIds,
  book = null,
  severed = null,
  onUpdateCardAffix = null,
  onToggleBookDeck = null,
  luck = 0,
  dice = null,
  onLuckUpdated,
  onOpenDice = null,
  spells = null,
  onTriggerEasterEgg = null,
  onClose,
}) {
  const [selected, select] = useState(null);
  const selectedCard = selected && (cards.find((card) => card.id === selected.card.id) || selected.card);
  const list = useRef(null);
  const returnPosition = useRef({ scroll: 0, focus: null });

  const hasPassbook = book ? Boolean(book.hasPassbook) : Boolean(ownedCardIds?.has(LUCK_PASSBOOK_CARD_ID));
  const forceAlt = isFullArtPack(pack);
  const severedIds = severedIdsFrom(severed, book);
  const severedKey = severedIds.join(",");
  const eligibleCards = useMemo(
    () => getPackCards(cards, pack, { severed: severedIds }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [cards, pack, severedKey],
  );
  const packOdds = useMemo(
    () => summarizePackOdds(cards, pack, 0, { severed: severedIds }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [cards, pack, severedKey],
  );
  // Reserved event cards are only ever pocket (slot) cards; spell pools never had them.
  const mayHoldReserved = pack?.filter !== "spell";

  const discoveredCount = useMemo(
    () =>
      eligibleCards.filter(
        (c) => owned.has(c.id + "-normal") || owned.has(c.id + "-alt"),
      ).length,
    [eligibleCards, owned],
  );

  function inspect(card, variant) {
    returnPosition.current = {
      scroll: list.current.parentElement.scrollTop,
      focus: document.activeElement,
    };
    select({ card, variant });
  }

  useLayoutEffect(() => {
    const body = list.current.parentElement;
    body.scrollTop = selected ? 0 : returnPosition.current.scroll;
    if (!selected) returnPosition.current.focus?.focus({ preventScroll: true });
  }, [selected]);

  return (
    <Dialog
      title={selected ? selectedCard.name : (series[pack.id]?.title || pack.name) + " · 卡池档案"}
      wide
      onClose={onClose}
      footer={
        selected && (
          <button type="button" className="secondary" onClick={() => select(null)}>
            返回卡池
          </button>
        )
      }
    >
      <div ref={list} hidden={Boolean(selected)}>
        {forceAlt && (
          <p className="pool-guarantee pk-full_art">
            <Sparkles size={15} strokeWidth={2.2} aria-hidden="true" />
            必出全幅异画 · 双词条槽 · A 阶起
            <AffixPrismGlyph size={15} />
          </p>
        )}
        <p className="pool-info">
          每包按原作稀有度抽取 <b>{pack.cardsPerPack}</b> 张
          {forceAlt ? "，张张都是全幅异画" : "，每张都有机会邂逅全幅异画"}
          {hasPassbook && luck > 0 && (
            <>
              （<GreedRingGlyph size={12} className="inline-glyph" /> 幸运存折正在积蓄好运）
            </>
          )}
          。本卡池收录 <b>{eligibleCards.length}</b> 种，已发掘 <b>{discoveredCount}</b> 种。
          {mayHoldReserved && <span className="pool-reserved-note">事件限定卡不入卡包</span>}
        </p>
        {packOdds.length > 0 && (
          <div className="pool-odds-strip" aria-label="稀有度出现概率">
            {packOdds.map((o) => (
              <span key={o.id} className={"pool-odd-pill tier-" + o.id}>
                <b>{o.label}</b>
                <em>{(o.prob * 100).toFixed(1)}%</em>
              </span>
            ))}
          </div>
        )}
        <Catalog
          cards={eligibleCards}
          owned={owned}
          initialType="all"
          pool
          spells={spells}
          onDetail={inspect}
        />
      </div>
      {selected && (
        <CardDetail
          key={selected.card.id + "-" + selected.variant}
          storyProgress={storyProgress}
          card={selectedCard}
          initialVariant={selected.variant}
          owned={owned}
          ownedCardIds={ownedCardIds}
          book={book}
          onUpdateCardAffix={onUpdateCardAffix}
          onToggleBookDeck={onToggleBookDeck}
          luck={luck}
          dice={dice}
          onLuckUpdated={onLuckUpdated}
          onOpenDice={onOpenDice}
          spells={spells}
          onTriggerEasterEgg={onTriggerEasterEgg}
          onVisitSeries={onClose}
        />
      )}
    </Dialog>
  );
}
