import React, { useLayoutEffect, useMemo, useRef, useState } from "react";
import { Catalog, CardDetail } from "./Collection";
import Dialog from "./Dialog";
import { GreedRingGlyph } from "./IslandGlyphs";
import { series } from "../game";
import {
  LUCK_PASSBOOK_CARD_ID,
  eligibleCards as getPackCards,
  summarizePackOdds,
} from "../game-rules";

export default function PoolDialog({
  storyProgress,
  pack,
  cards,
  owned,
  ownedCardIds,
  book = null,
  onUpdateCardAffix = null,
  onToggleBookDeck = null,
  luck = 0,
  dice = null,
  onLuckUpdated,
  onOpenDice = null,
  onClose,
}) {
  const [selected, select] = useState(null);
  const selectedCard = selected && (cards.find((card) => card.id === selected.card.id) || selected.card);
  const list = useRef(null);
  const returnPosition = useRef({ scroll: 0, focus: null });

  const hasPassbook = book ? Boolean(book.hasPassbook) : Boolean(ownedCardIds?.has(LUCK_PASSBOOK_CARD_ID));
  const eligibleCards = useMemo(() => getPackCards(cards, pack), [cards, pack]);
  const packOdds = useMemo(() => summarizePackOdds(cards, pack, 0), [cards, pack]);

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
        <p className="pool-info">
          每包按原作稀有度抽取 <b>{pack.cardsPerPack}</b> 张，每张卡牌皆有机会邂逅全幅异画
          {hasPassbook && luck > 0 && (
            <>
              （<GreedRingGlyph size={12} className="inline-glyph" /> 幸运存折正在积蓄好运）
            </>
          )}
          。本卡池共收录{" "}
          <b>{eligibleCards.length}</b> 种卡牌（已发掘{" "}
          <b>{discoveredCount}</b> 种，未发掘卡位保持未知状态）。
        </p>
        {packOdds.length > 0 && (
          <div className="pool-odds-strip" aria-label="稀有度爆率分布">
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
          onVisitSeries={onClose}
        />
      )}
    </Dialog>
  );
}
