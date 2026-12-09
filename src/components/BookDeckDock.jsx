import React, { useEffect, useMemo, useRef } from "react";
import { celebrateCoins } from "../utils/coin-fx";
import { AffixGems, AffixLine } from "./AffixLine";
import { CascadeLedger, useSettlementCascade } from "./BookCascade";
import { BookClaspGlyph, GreedRingGlyph } from "./IslandGlyphs";
import { ResonanceChip, SynergyChip } from "./AffixDetail";
import { thumbURL } from "../game";
import { MAX_BOOK_SLOTS, describeUniversalAffix, evaluateBookDeck } from "../book-engine";
import { getRarityTier } from "../utils/rarity";
import { playClick, preloadBookVoice } from "../utils/sound";
import "../styles/affix.css";
import "../styles/book-stage.css";
import "../styles/book-deck.css";

/* ============================================================================
 * SHOP RAIL — a glance at the Book! row from the counter.
 * Editing happens in the summoned Book!; here the row only shows itself and
 * replays the score cascade after each pack.
 * ============================================================================ */

/** Back-compat: one affix rendered as a compact line. */
export function AffixBadge({ affix, active = false, onClick = null }) {
  const info = affix?.text ? affix : describeUniversalAffix(affix);
  if (!info) return null;
  return <AffixLine affix={info} compact active={active} onToggle={onClick} />;
}

export default function BookDeckDock({
  session,
  cards = [],
  owned,
  ownedCardIds,
  recentSettlement = null,
  onSettlementDone = null,
  highlightEmpty = false,
}) {
  const byId = useMemo(() => new Map(cards.map((c) => [String(c.id), c])), [cards]);
  const book = session?.book;
  const cascadeDeck = recentSettlement?.deckOrder;
  const deck = useMemo(
    () => (Array.isArray(cascadeDeck) ? cascadeDeck : Array.isArray(book?.deck) ? book.deck.map(String) : []),
    [book?.deck, cascadeDeck],
  );

  const altCardIds = useMemo(() => {
    const set = new Set();
    if (owned instanceof Map) {
      for (const [k, copies] of owned.entries()) if (copies > 0 && k.endsWith("-alt")) set.add(k.slice(0, -4));
    }
    return set;
  }, [owned]);

  const deckEval = useMemo(
    () =>
      evaluateBookDeck({
        deck,
        cardAffixes: book?.cardAffixes || {},
        ownedCardIds,
        altCardIds,
        catalogById: byId,
        unlockedPacksCount: book?.unlockedPacks?.length || 2,
        diceStreak: book?.diceStreak || 0,
        growth: book?.growth || {},
        walletCoins: session?.coins || 0,
      }),
    [altCardIds, book?.cardAffixes, book?.diceStreak, book?.growth, book?.unlockedPacks?.length, byId, deck, ownedCardIds, session?.coins],
  );

  const cascade = useSettlementCascade(recentSettlement, {
    holdMs: 2600,
    onDone: () => onSettlementDone?.(recentSettlement?.id),
  });

  // Payout not yet collected on the opening stage: burst it out of the score
  // plate as soon as the total lands (no-op once the stage already did).
  const scoreRef = useRef(null);
  const settleId = recentSettlement?.id;
  useEffect(() => {
    if (!cascade.done || settleId == null) return;
    celebrateCoins({ key: "settle:" + settleId, requireHold: true, from: scoreRef.current });
  }, [cascade.done, settleId]);

  if (!session?.authenticated) return null;

  const live = Boolean(recentSettlement) && (cascade.running || cascade.done);
  const empties = Math.max(0, deckEval.maxCapacity - deckEval.usedSlots);
  const nextUnlock = deckEval.nextUnlock;

  const open = () => {
    preloadBookVoice();
    window.location.hash = "#book";
  };

  return (
    <section
      className={[
        "book-rail",
        live ? "is-live" : "",
        highlightEmpty && deck.length === 0 ? "is-guided" : "",
      ]
        .filter(Boolean)
        .join(" ")}
      aria-label="Book! 出战页"
    >
      <button type="button" className="br-open" onClick={open} onPointerEnter={preloadBookVoice}>
        <span className="br-open-ring" aria-hidden="true">
          <GreedRingGlyph size={22} />
        </span>
        <span className="br-open-text">
          <b>Book!</b>
          <small>
            {deckEval.usedSlots}/{deckEval.maxCapacity} 页
          </small>
        </span>
      </button>

      <div className="br-row" role="list" onClick={() => { playClick(); open(); }}>
        {deckEval.slots.map((slot) => {
          const card = slot.card || { id: slot.cardId, name: slot.cardId };
          const popup = live ? cascade.popups[slot.index] : null;
          return (
            <div
              key={slot.cardId}
              role="listitem"
              className={[
                "br-slot",
                getRarityTier(card).key,
                slot.freeReason === "negative" ? "is-negative" : "",
                slot.overflow ? "is-overflow" : "",
                live && cascade.slot === slot.index ? "is-active" : "",
              ]
                .filter(Boolean)
                .join(" ")}
              aria-label={`${card.name} · ${slot.exclusiveAffix?.name || ""}`}
              data-ed={slot.activeAffixes.map((a) => a.id).join(" ")}
            >
              <img src={thumbURL(slot.cardId, slot.isAlt ? "alt" : "normal")} alt={card.name} loading="lazy" />
              <span className="bks-ed" aria-hidden="true" />
              {slot.free && !slot.overflow && <span className="br-free">不占页</span>}
              <AffixGems affixes={[slot.exclusiveAffix, ...slot.activeAffixes].filter(Boolean)} max={3} />
              {popup && (
                <span key={popup.seq} className={`bks-pop is-${popup.kind}`} aria-hidden="true">
                  {popup.text}
                </span>
              )}
            </div>
          );
        })}
        {Array.from({ length: Math.min(empties, 10 - deckEval.slots.length) }, (_, i) => (
          <div key={`e${i}`} className="br-slot is-empty" aria-hidden="true" />
        ))}
        {nextUnlock && deckEval.maxCapacity < MAX_BOOK_SLOTS && (
          <div className="br-slot is-locked" aria-label={`收录 ${nextUnlock.uniqueCards} 种卡牌解锁第 ${nextUnlock.pages} 页`}>
            <BookClaspGlyph size={15} />
            <small>{nextUnlock.remaining}</small>
          </div>
        )}
      </div>

      <div className="br-score" ref={scoreRef}>
        {live ? (
          <CascadeLedger
            compact
            base={cascade.base}
            mult={cascade.mult}
            ratio={cascade.done ? recentSettlement.ratio : null}
            coins={cascade.done ? recentSettlement.deckCoins : null}
            pulse={cascade.pulse}
            running={cascade.running}
            done={cascade.done}
            softened={recentSettlement.softened}
            capped={recentSettlement.capped}
            zeroed={Boolean(recentSettlement.diceZeroed)}
            caption="本包回本"
          />
        ) : (
          <CascadeLedger
            compact
            base={deckEval.expectedBase}
            mult={deckEval.expectedMultiplier}
            ratio={deckEval.expectedReturnPct / 100}
            caption="每包回本"
          />
        )}
      </div>

      {(deckEval.synergies.length > 0 || deckEval.resonances.length > 0 || (live && cascade.banner)) && (
        <div className="br-chips">
          {live && cascade.banner && (
            <span key={cascade.banner.seq} className="bks-chip is-banner">{cascade.banner.text}</span>
          )}
          {deckEval.resonances.map((res) => (
            <ResonanceChip key={res.id} resonance={res} />
          ))}
          {deckEval.synergies.map((syn) => (
            <SynergyChip key={syn.id} synergy={syn} />
          ))}
        </div>
      )}
      {deck.length === 0 && (
        <p className="br-hint">呼唤 Book!，把卡放上出战页——每开一包，它们会从左到右为你结算金币。</p>
      )}
    </section>
  );
}
