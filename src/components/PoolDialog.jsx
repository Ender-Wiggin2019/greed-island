import React, { useLayoutEffect, useMemo, useRef, useState } from "react";
import { Sparkles } from "lucide-react";
import { useI18n } from "../i18n/react.jsx";
import { Catalog, CardDetail } from "./Collection";
import Dialog from "./Dialog";
import { AffixPrismGlyph, GreedRingGlyph, RainbowPrismGlyph } from "./IslandGlyphs";
import { isFullArtPack, isStereoPack } from "./Pack";
import { fullArtTypeName, series } from "../game";
import {
  LUCK_PASSBOOK_CARD_ID,
  MAX_LUCK,
  eligibleCards as getPackCards,
  summarizePackOdds,
  regularPoolProgress,
  visibleDiscoveryStreak,
  DISCOVERY_STEP,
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
 * Premium pools count permanent finishes. The odds and gallery exclude both
 * previously collected finishes and active 014 blocks, just like settlement.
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
  altCardIds = null,
  stereoUnlocked = null,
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
  const recordedAltIds = useMemo(() => {
    const ids = asIdSet(altCardIds ?? book?.catalogAltUnlocked);
    for (const id of stereoUnlockedSet) ids.add(id);
    for (const key of owned instanceof Map ? owned.keys() : Object.keys(owned || {})) {
      if (String(key).endsWith("-alt")) ids.add(String(key).slice(0, -4));
    }
    return ids;
  }, [altCardIds, book?.catalogAltUnlocked, owned, stereoUnlockedSet]);
  const recorded = stereo ? stereoUnlockedSet : forceAlt ? recordedAltIds : null;
  const poolOptions = useMemo(() => ({
    recordedCardIds: ownedCardIds, unlockedAltIds: recordedAltIds, unlockedStereoIds: stereoUnlockedSet,
  }), [ownedCardIds, recordedAltIds, stereoUnlockedSet]);
  const pool = useMemo(() => getPackCards(cards, pack, poolOptions), [cards, pack, poolOptions]);
  const remaining = useMemo(() => recorded
    ? pool.filter((card) => !recorded.has(String(card.id))) : pool, [pool, recorded]);
  const eligibleCards = useMemo(() => {
    const blocked = new Set(severedIds);
    return remaining.filter((card) => !blocked.has(String(card.id)));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [remaining, severedKey]);
  const discoveryStreak = visibleDiscoveryStreak(book, pack, eligibleCards, ownedCardIds);
  const progress = regularPoolProgress(pack, eligibleCards, ownedCardIds);
  const packOdds = useMemo(() => summarizePackOdds(eligibleCards, pack, luck, poolOptions),
    [eligibleCards, pack, luck, poolOptions]);
  const mayHoldReserved = pack?.filter !== "spell" && (!pack.cardType || pack.cardType === "slot");
  const discoveredCount = recorded ? pool.length - remaining.length : eligibleCards.filter(
    (card) => ownedCardIds?.has(card.id) || owned.has(card.id + "-normal") || owned.has(card.id + "-alt"),
  ).length;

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
              {remaining.length > 0
                ? t("未收录 {rem} / {total} 种", { rem: remaining.length, total: pool.length })
                : t("本卡池已收齐")}
            </span>
          </p>
        )}
        {forceAlt && (
          <p className="pool-guarantee pk-full_art">
            <Sparkles size={15} strokeWidth={2.2} aria-hidden="true" />
            {pack.cardType && <b>{tx(fullArtTypeName[pack.cardType])}</b>}
            {pack.cardType === "slot" ? t("必出未重复全幅异画 · 双词条槽 · A 阶起") : t("必出未重复全幅异画")}
            <AffixPrismGlyph size={15} />
            <span className="pool-guarantee-count">
              {remaining.length > 0 ? t("未收录 {rem} / {total} 种", { rem: remaining.length, total: pool.length }) : t("本卡池已收齐")}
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
            total: recorded ? pool.length : eligibleCards.length,
            found: discoveredCount,
          })}
          {progress?.missing === 0 && <strong>{t("当前可抽的卡已收齐。想发现新卡，可以换个卡包。")}</strong>}
          {stereo
            ? <span className="pool-reserved-note">{t("其余立体全幅来自秘境宗师试炼、地图挑战或兑换券。通行证图鉴可按来源查看缺卡。")}</span>
            : mayHoldReserved && <span className="pool-reserved-note">{t("限定卡及其全幅异画通过秘境、地图挑战或兑换券获得。")}</span>}
        </p>
        {stereo && (
          <p className="pool-info">
            {t("每包至少推进一整格旅途，已有进度保留至储存上限。可享受商店折扣。071 费洛蒙剂生效（剩余 2 种及以上时多开 1 张不重复立体全幅并消耗 1 次），其余叠张和许愿保留至下次普通开包；同款赠券改送普通全幅包。")}
          </p>
        )}
        {recorded && remaining.length > 0 && eligibleCards.length === 0 && (
          <p className="pool-info">{t("014 断缘之剪已屏蔽剩余卡牌，请先复原一张。")}</p>
        )}
        {!recorded && packOdds.length > 0 && (
          <p className="pool-info">
            {t("下方为计入当前幸运值的单张基础概率，不含保底和其他加成。")}
            {discoveryStreak > 0 && <strong>
              {t("已连续 {n} 包重复。下次付费开同款包，首张同稀有度的新卡多 {tickets} 份抽取权重。抽到新卡后重置。", {
                n: discoveryStreak, tickets: DISCOVERY_STEP * discoveryStreak,
              })}
            </strong>}
            {luck >= MAX_LUCK && <strong>{t("幸运已满，本包至少有一张 A 级以上或全幅异画。")}</strong>}
          </p>
        )}
        {packOdds.length > 0 && (
          <div className="pool-odds-strip" aria-label={t("稀有度出现概率")}>
            {packOdds.map((o) => (
              <span key={o.id} className={"pool-odd-pill tier-" + o.id}>
                <b>{tx(o.label)}</b>
                <em>{(o.prob * 100).toFixed(o.prob < 0.01 ? 2 : 1)}%</em>
              </span>
            ))}
          </div>
        )}
        {eligibleCards.length > 0 && (
          <Catalog
            cards={eligibleCards}
            owned={owned}
            ownedCardIds={ownedCardIds}
            altCardIds={recordedAltIds}
            initialType="all"
            spells={spells}
            onDetail={inspect}
            stereoUnlocked={stereoUnlocked}
          />
        )}
      </div>
      {selected && (
        <CardDetail
          key={selected.card.id + "-" + selected.variant}
          storyProgress={storyProgress}
          card={selectedCard}
          initialVariant={selected.variant}
          altCardIds={recordedAltIds}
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
