import React, { useLayoutEffect, useMemo, useRef, useState } from "react";
import { Sparkles } from "lucide-react";
import { useI18n } from "../i18n/react.jsx";
import { Catalog, CardDetail } from "./Collection";
import Dialog from "./Dialog";
import { AffixPrismGlyph, GreedRingGlyph, RainbowPrismGlyph } from "./IslandGlyphs";
import { isFullArtPack, isStereoPack } from "./Pack";
import { series } from "../game";
import {
  LUCK_PASSBOOK_CARD_ID,
  eligibleCards as getPackCards,
  summarizePackOdds,
} from "../game-rules";
import "../styles/shop.css";
import "../styles/shop-stereo.css";

/* ============================================================================
 * 卡池档案 · PoolDialog (v4 pools, docs/gameplay-v4.md §3)
 *
 * Props: storyProgress pack cards owned ownedCardIds book onUpdateCardAffix
 *   onToggleBookDeck luck dice onLuckUpdated onOpenDice onClose
 *   + optional `severed` (card ids on an ACTIVE 014 sever board, e.g.
 *     adventure.sever.active ? adventure.sever.cards : []). When omitted it
 *     falls back to book.sever.cards if book.sever.active; those cards are
 *     skipped exactly like the draw does.
 *   + fullArtRemaining / stereoArtRemaining and stereoUnlocked /
 *     stereoEligibleIds keep the two premium pools independent in the preview.
 *
 * The pool comes from game-rules `eligibleCards` (→ pack-ladder `packPool`), so
 * event-reserved cards require prior discovery for stereo. Odds use `summarizePackOdds`
 * with the same pool. 全幅包 shows its guaranteed full-art line instead of a rate.
 * ========================================================================== */

const NO_IDS = [];

function asIdSet(value) {
  if (value instanceof Set) return new Set(Array.from(value, String));
  if (Array.isArray(value)) return new Set(value.map(String));
  return new Set();
}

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
  fullArtRemaining = null,
  stereoArtRemaining = null,
  stereoUnlocked = null,
  stereoEligibleIds = null,
  onClose,
}) {
  const { lang, t, tx } = useI18n();
  const [selected, select] = useState(null);
  const selectedCard = selected && (cards.find((card) => card.id === selected.card.id) || selected.card);
  const list = useRef(null);
  const returnPosition = useRef({ scroll: 0, focus: null });

  const hasPassbook = book ? Boolean(book.hasPassbook) : Boolean(ownedCardIds?.has(LUCK_PASSBOOK_CARD_ID));
  const forceAlt = isFullArtPack(pack);
  const stereo = isStereoPack(pack);
  const severedIds = severedIdsFrom(severed, book);
  const severedKey = severedIds.join(",");
  const stereoUnlockedSet = useMemo(() => asIdSet(stereoUnlocked), [stereoUnlocked]);
  const stereoEligibleSet = useMemo(() => asIdSet(stereoEligibleIds), [stereoEligibleIds]);
  const eligibleCards = useMemo(
    () => {
      const options = { severed: severedIds };
      if (stereo) options.recordedCardIds = ownedCardIds;
      const matched = getPackCards(cards, pack, options);
      if (!stereo) return matched;
      const eligible = stereoEligibleSet.size > 0
        ? matched.filter((card) => stereoEligibleSet.has(String(card.id)))
        : matched;
      return eligible.filter((card) => !stereoUnlockedSet.has(String(card.id)));
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [cards, pack, severedKey, stereo, ownedCardIds, stereoEligibleSet, stereoUnlockedSet],
  );
  const recordedAltIds = useMemo(() => {
    const ids = new Set(
      (Array.isArray(book?.catalogAltUnlocked) ? book.catalogAltUnlocked : []).map(String),
    );
    if (owned instanceof Map) {
      for (const key of owned.keys()) {
        const value = String(key);
        if (value.endsWith("-alt")) ids.add(value.slice(0, -4));
      }
    } else if (owned && typeof owned === "object") {
      for (const key of Object.keys(owned)) {
        if (key.endsWith("-alt")) ids.add(key.slice(0, -4));
      }
    }
    return ids;
  }, [book?.catalogAltUnlocked, owned]);
  const remainingFullArt = forceAlt
    ? fullArtRemaining != null && Number.isFinite(Number(fullArtRemaining))
      ? Math.max(0, Math.floor(Number(fullArtRemaining)))
      : eligibleCards.filter((card) => !recordedAltIds.has(String(card.id))).length
    : null;
  const stereoRecordedCount = stereo
    ? (stereoEligibleSet.size > 0
      ? Array.from(stereoEligibleSet).filter((id) => stereoUnlockedSet.has(id)).length
      : 0)
    : 0;
  const stereoTotalEligible = stereo
    ? Math.max(stereoEligibleSet.size, stereoRecordedCount + eligibleCards.length)
    : null;
  const remainingStereo = stereo
    ? stereoArtRemaining != null && Number.isFinite(Number(stereoArtRemaining))
      ? Math.max(0, Math.floor(Number(stereoArtRemaining)))
      : eligibleCards.length
    : null;
  const packOdds = useMemo(
    () => {
      const options = { severed: severedIds };
      if (stereo) options.recordedCardIds = ownedCardIds;
      const source = stereo
        ? eligibleCards
        : forceAlt
          ? cards.filter((card) => !recordedAltIds.has(String(card.id)))
          : cards;
      return summarizePackOdds(source, pack, stereo ? luck : 0, options);
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [cards, pack, severedKey, forceAlt, recordedAltIds, stereo, ownedCardIds, eligibleCards, luck],
  );
  // Reserved event cards are only ever pocket (slot) cards; spell pools never had them.
  const mayHoldReserved = pack?.filter !== "spell";

  const discoveredCount = useMemo(
    () => stereo
      ? stereoRecordedCount
      : eligibleCards.filter(
        (c) => owned.has(c.id + "-normal") || owned.has(c.id + "-alt"),
      ).length,
    [eligibleCards, owned, stereo, stereoRecordedCount],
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
      title={selected ? selectedCard.name : t("{title} · 卡池档案", { title: tx(series[pack.id]?.title || pack.name) })}
      wide
      onClose={onClose}
      footer={
        selected && (
          <button type="button" className="secondary" onClick={() => select(null)}>
            {t("返回卡池")}
          </button>
        )
      }
    >
      <div ref={list} hidden={Boolean(selected)}>
        {stereo && (
          <p className="pool-guarantee pk-stereo_art">
            <RainbowPrismGlyph size={15} />
            {t("必出立体全幅 · 不重复")}
            <AffixPrismGlyph size={15} />
            <span className="pool-guarantee-count">
              {remainingStereo > 0
                ? t("未收录 {rem} / {total} 种", { rem: remainingStereo, total: stereoTotalEligible || remainingStereo })
                : t("本卡池已收齐")}
            </span>
          </p>
        )}
        {forceAlt && (
          <p className="pool-guarantee pk-full_art">
            <Sparkles size={15} strokeWidth={2.2} aria-hidden="true" />
            {t("必出未重复全幅异画 · 双词条槽 · A 阶起")}
            <AffixPrismGlyph size={15} />
            <span className="pool-guarantee-count">
              {remainingFullArt > 0 ? t("剩余 {count} 种", { count: remainingFullArt }) : t("本卡池已收齐")}
            </span>
          </p>
        )}
        <p className="pool-info">
          {stereo
            ? t("每包从未收录的立体全幅中抽取 {count} 张（覆盖指定卡及 S/SS 咒语道具，不含地图限定卡）", { count: 1 })
            : forceAlt
              ? t("每包按原作稀有度抽取 {count} 张，每张从尚未记录的全幅异画中抽取", { count: pack.cardsPerPack })
              : t("每包按原作稀有度抽取 {count} 张，每张都有机会邂逅全幅异画", { count: pack.cardsPerPack })}
          {hasPassbook && luck > 0 && (
            <>
              {lang === "en" ? " (" : "（"}
              <GreedRingGlyph size={12} className="inline-glyph" /> {t("幸运存折正在积蓄好运")}
              {lang === "en" ? ")" : "）"}
            </>
          )}
          {lang === "en" ? ". " : "。"}
          {t("本卡池收录 {total} 种，已发掘 {found} 种。", {
            total: stereo ? stereoTotalEligible : eligibleCards.length,
            found: discoveredCount,
          })}
          {stereo
            ? <span className="pool-reserved-note">{t("事件限定卡与地图限定卡（真实之剑、风险骰子）的立体全幅版本仅通过岛屿秘境与地图小游戏获取，不入卡包。")}</span>
            : mayHoldReserved && <span className="pool-reserved-note">{t("事件限定卡及其异画升级版不入卡包，只会在岛屿历练与秘境中现身。")}</span>}
        </p>
        {stereo && (
          <p className="pool-info">
            {t("每包至少推进一整格旅途，已有进度保留至储存上限。可享受商店折扣。071 费洛蒙剂生效（剩余 2 种及以上时多开 1 张不重复立体全幅并消耗 1 次），其余叠张和许愿保留至下次普通开包；同款赠券改送普通全幅包。")}
            {remainingStereo > 0 && eligibleCards.length === 0 && (
              <>{" "}{t("014 断缘之剪已屏蔽剩余卡牌，请先复原一张。")}</>
            )}
          </p>
        )}
        {packOdds.length > 0 && (
          <div className="pool-odds-strip" aria-label={t("稀有度出现概率")}>
            {packOdds.map((o) => (
              <span key={o.id} className={"pool-odd-pill tier-" + o.id}>
                <b>{tx(o.label)}</b>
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
          stereoUnlocked={stereoUnlocked}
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
          stereoUnlocked={stereoUnlocked}
          onVisitSeries={onClose}
        />
      )}
    </Dialog>
  );
}
