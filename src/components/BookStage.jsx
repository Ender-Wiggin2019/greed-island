import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { ChevronLeft, ChevronRight, Search, X } from "lucide-react";
import CardFace from "./CardFace";
import { HarvestLedger } from "./BookCascade";
import { GuideHint, GuideToast, guideClass } from "./GuideSpotlight";
import SeverBoard from "./SeverBoard";
import { AffixGlyphV4, BookClaspGlyph, CloseBookGlyph, GreedRingGlyph, KeywordGlyph, SeverShearsGlyph } from "./IslandGlyphs";
import { BookCoverArt, GreedEmblem, LockMark, PageDecor, SleeveShine, SleeveSilhouette, SpineRings, sparkPath } from "./book/BookArt";
import BinderPager from "./book/BinderPager";
import CardInspector from "./book/CardInspector";
import { GrowthTag, VaultTag, fmtNum } from "./book/SlotBadges";
import {
  AFFIX_FILTERS,
  BINDER_TABS,
  DEFAULT_FILTERS,
  PER_PAGE,
  RANK_FILTERS,
  SORTS,
  STATUS_FILTERS,
  binderTabStats,
  buildBinderEntries,
  filterBinderEntries,
  paginate,
} from "./book/binder-model";
import {
  MAX_BOOK_CARDS,
  MAX_BOOK_SLOTS,
  evaluateBookDeck,
} from "../book-engine";
import { describeSubAffix, normalizeCardAffixStateV5, toggleEquippedSubAffixV5 } from "../domain/sub-affixes.ts";
import { getWidgetManifest } from "../domain/widgets-engine.ts";
import { evaluateBookPipeline } from "../domain/book-pipeline.ts";
import { hasCardTag } from "../domain/card-tags.ts";
import { RESERVED_EVENT_CARD_IDS } from "../pack-ladder";
import { STARTER_CARD_ID } from "../game-rules";
import { thumbURL } from "../game";
import { warmCardPreview } from "../utils/card-previews";
import { getRarityTier } from "../utils/rarity";
import {
  BookDraftConfirmBar,
  BookLeaveInterceptModal,
  BookPresetBar,
  BookUnclaimedConfirmModal,
} from "./BookDraftControls.tsx";
import {
  diffDeckResetImpact,
  normalizeBookPresets,
} from "../domain/book-presets.ts";
import {
  playBookClose,
  playBookMaterialize,
  playBookOpen,
  playBookVoice,
  playCardDrop,
  playCardHoverSlot,
  playCardPickup,
  playCardReject,
  playCardRemove,
  playClick,
  playLockedTap,
  playPageTurn,
  playTearCrackle,
  preloadBookVoice,
} from "../utils/sound";
import "../styles/affix.css";
import "../styles/book-stage.css";
import "../styles/greed-book.css";

/* ============================================================================
 * BOOK! — 一体两面. The binder is summoned and flies open:
 *   P.01        出战页 — the active row, resolved left → right (pinned)
 *   P.02 …      收藏页 — every card of the island in sleeves, page by page
 * Desktop: an open SVG-drawn book; the collection pages turn on the right.
 * Phone:   Clash-Royale deck screen — the battle deck on top, the binder below
 *          one page at a time, swiped like paper.
 *
 * v4: Book! pays on 开库 (vault harvest), never on pack open. The battle page
 * shows it with pictures, not paragraphs: a 加 → 乘 cue over the pockets, each
 * card's harvest role under it (blue-gold +N / flame ×N), growth Lv + exp bars,
 * vault fill, the next-harvest scoreboard, and 014's 断缘剪影板 when placed.
 * Extra props: adventure (session.adventure) · tutorialStep ("place" spotlights
 * 022 → first empty pocket; "harvest" shows the back-to-shop toast) ·
 * onSever(cardId, on) → Promise · onTutorialBack().
 * ============================================================================ */

const GRID_CELLS = MAX_BOOK_CARDS; // 5 × 2 pockets are always drawn: room to grow is visible
const MOBILE_QUERY = "(max-width: 760px)";
const NOW_TICK_MS = 10000; // vault fill on the pockets refreshes this often

const pad2 = (n) => String(n).padStart(2, "0");

function fallbackCard(id) {
  return { id, number: id, name: id, rank: "B", type: "slot", description: "" };
}

/** Toast for a tap on an undiscovered sleeve: event-only cards never come from packs. */
function unknownHint(id, number) {
  return RESERVED_EVENT_CARD_IDS.has(String(id))
    ? `№ ${number} 事件限定 · 只在冒险事件里出现`
    : `№ ${number} 尚未收录 · 去魔法商店撕开卡包吧`;
}

/** 014 can cut owned, regular (non-event) slot cards only. */
function isSeverable(entry) {
  return Boolean(
    entry && entry.discovered && entry.owned && !entry.isGM && entry.card?.type === "slot" && !RESERVED_EVENT_CARD_IDS.has(entry.id),
  );
}

function useMedia(query) {
  const [match, setMatch] = useState(() => Boolean(window.matchMedia?.(query).matches));
  useEffect(() => {
    const mq = window.matchMedia?.(query);
    if (!mq) return undefined;
    const on = () => setMatch(mq.matches);
    mq.addEventListener("change", on);
    return () => mq.removeEventListener("change", on);
  }, [query]);
  return match;
}

/** Edition finish overlays + affix glyph badges for a sleeved card. */
function EditionLayers({ affixes = [] }) {
  return (
    <>
      <span className="bks-ed" aria-hidden="true" />
      {affixes.length > 0 && (
        <span className="bks-ed-badges" aria-hidden="true">
          {affixes.map((a) => (
            <i key={a.id} className={`rank-${a.rank}`}>
              <AffixGlyphV4 id={a.id} size={11} />
            </i>
          ))}
        </span>
      )}
    </>
  );
}

function moveItem(list, from, to) {
  const next = [...list];
  const [item] = next.splice(from, 1);
  next.splice(Math.max(0, Math.min(next.length, to)), 0, item);
  return next;
}

/* Reorders animate from their previous position (FLIP), only when the order changes. */
function useFlip(rootRef, orderKey, enabled) {
  const prevRects = useRef(new Map());
  const prevKey = useRef(orderKey);
  useLayoutEffect(() => {
    const root = rootRef.current;
    if (!root) return;
    const nodes = root.querySelectorAll("[data-flip]");
    const nextRects = new Map();
    const animate = enabled && prevKey.current !== orderKey;
    nodes.forEach((el) => {
      const key = el.getAttribute("data-flip");
      const r = el.getBoundingClientRect();
      nextRects.set(key, r);
      const p = prevRects.current.get(key);
      if (animate && p && el.animate) {
        const dx = p.left - r.left;
        const dy = p.top - r.top;
        if (Math.abs(dx) > 1 || Math.abs(dy) > 1) {
          el.animate(
            [{ transform: `translate(${dx}px, ${dy}px)` }, { transform: "translate(0, 0)" }],
            { duration: 280, easing: "cubic-bezier(0.2, 0.9, 0.25, 1)" },
          );
        }
      }
    });
    prevRects.current = nextRects;
    prevKey.current = orderKey;
  });
}

function PageMeter({ layout, nextUnlock, onLockedTap }) {
  const { capacity, basePages, pagesUsed } = layout;
  const beads = [];
  for (let i = 0; i < capacity; i += 1) {
    beads.push(
      <i
        key={i}
        className={"gb-bead" + (i < pagesUsed ? " is-used" : "") + (i >= basePages ? " is-bonus" : "")}
        aria-hidden="true"
      />,
    );
  }
  return (
    <div className="gb-meter" aria-label={`已用 ${pagesUsed} / ${capacity} 页`}>
      <span className="gb-beads">
        {beads}
        {nextUnlock && capacity < MAX_BOOK_SLOTS && (
          <button
            type="button"
            className="gb-bead is-locked"
            onClick={onLockedTap}
            aria-label={`收录 ${nextUnlock.uniqueCards} 种卡牌后解锁第 ${nextUnlock.pages} 页`}
          >
            <BookClaspGlyph size={11} />
          </button>
        )}
      </span>
      <b className="gb-meter-count">
        {pagesUsed}
        <small>/{capacity} 页</small>
      </b>
    </div>
  );
}

/** A card in a battle-page pocket: art, edition finish, page stamps, growth + vault + pipeline mult read-outs. */
function PocketCard({ slot, growth = null, vault = null, pipeSlot = null, lifted, incoming }) {
  const card = slot.card || fallbackCard(slot.cardId);
  const tier = getRarityTier(card);
  const showDock = !slot.overflow && (growth || vault);
  const multVal = pipeSlot && pipeSlot.effectiveMult > 1.05 ? Math.round(pipeSlot.effectiveMult * 100) / 100 : null;
  return (
    <div
      className={[
        "gb-pcard",
        tier.key,
        slot.isAlt ? "is-alt" : "",
        slot.free ? "is-free" : "",
        slot.overflow ? "is-overflow" : "",
        lifted ? "is-lifted" : "",
        incoming ? "is-incoming" : "",
      ]
        .filter(Boolean)
        .join(" ")}
    >
      <div className="gb-sleeve-card" data-ed={slot.activeAffixes.map((a) => a.id).join(" ")}>
        <CardFace card={card} variant={slot.isAlt ? "alt" : "normal"} lite compact thumbnail />
        <EditionLayers affixes={slot.activeAffixes} />
        <SleeveShine />
        {multVal && !slot.overflow && (
          <span
            className="gb-stamp"
            style={{
              top: 4,
              right: 4,
              left: "auto",
              background: "rgba(242, 193, 78, 0.92)",
              color: "#1b1408",
              fontWeight: 800,
            }}
            title={`自左向右光环联动后效能 ×${multVal}`}
          >
            ×{multVal}
          </span>
        )}
        {slot.free && !slot.overflow && <span className="gb-stamp is-free">不占页</span>}
        {slot.pageCost > 1 && !slot.overflow && <span className="gb-stamp is-heavy">占 {slot.pageCost} 页</span>}
        {slot.overflow && <span className="gb-stamp is-overflow">页数不够</span>}
      </div>
      {showDock && (
        <span className="gb-dock">
          {vault && <VaultTag vault={vault} />}
          {growth && <GrowthTag growth={growth} />}
        </span>
      )}
    </div>
  );
}

/** One sleeve on a collection page. `spellLeft` = remaining one-shot casts (null = unknown). */
const BinderSleeve = React.memo(function BinderSleeve({ item, selected, lifted, guide, spellLeft = null, severed, onPointerDown, onKeySelect, onDouble }) {
  if (!item) {
    return (
      <div className="gb-cell" aria-hidden="true">
        <div className="gb-sleeve is-blank" />
      </div>
    );
  }
  const { card } = item;
  if (!item.discovered) {
    const eventOnly = RESERVED_EVENT_CARD_IDS.has(item.id);
    return (
      <div className="gb-cell">
        <button
          type="button"
          className={"gb-sleeve is-unknown" + (eventOnly ? " is-event" : "")}
          data-sel=""
          onPointerDown={(e) => onPointerDown(e, item)}
          onClick={(e) => e.detail === 0 && onKeySelect(e, item)}
          aria-label={`编号 ${card.number} 尚未收录${eventOnly ? " · 事件限定" : ""}`}
        >
          <SleeveSilhouette />
          <span className="gb-unknown-no">№ {card.number}</span>
          <LockMark size={20} className="gb-unknown-lock" />
          {eventOnly && <span className="gb-event-chip">事件限定</span>}
          <SleeveShine />
        </button>
        <span className="gb-foot" aria-hidden="true">
          <b>№ {card.number}</b>
          {!eventOnly && <em>未收录</em>}
        </span>
      </div>
    );
  }
  const g = item.growth;
  const showLv = Boolean(g && (g.awakened || g.level > 1));
  const isSpell = card.type === "spell";
  return (
    <div className="gb-cell">
      <button
        type="button"
        className={guideClass(
          guide,
          [
            "gb-sleeve is-owned",
            item.tier.key,
            item.hasAlt ? "is-alt" : "",
            item.inDeck ? "is-in-deck" : "",
            severed ? "is-severed" : "",
            selected ? "is-selected" : "",
            lifted ? "is-lifted" : "",
          ]
            .filter(Boolean)
            .join(" "),
        )}
        data-sel=""
        data-card-drag={item.deckCard ? "" : undefined}
        onPointerDown={(e) => onPointerDown(e, item)}
        onClick={(e) => e.detail === 0 && onKeySelect(e, item)}
        onDoubleClick={() => onDouble(item)}
        aria-label={`${card.name} · № ${card.number}${item.inDeck ? " · 出战中" : ""}${severed ? " · 已剪掉" : ""}${
          isSpell && spellLeft != null ? ` · 剩余 ${spellLeft} 次` : ""
        }`}
      >
        <span className="gb-sleeve-art" data-ed={item.equipped.map((a) => a.id).join(" ")}>
          <CardFace card={card} variant={item.variant} lite compact thumbnail />
          {item.deckCard && <EditionLayers affixes={item.equipped} />}
        </span>
        <SleeveShine />
        {item.inDeck && <span className="gb-ribbon">出战</span>}
        {severed && (
          <span className="gb-sever-mark" aria-hidden="true">
            <SeverShearsGlyph size={11} />
          </span>
        )}
        {showLv && (
          <span className={"gb-sleeve-lv" + (g.awakened ? " is-awake" : "")} aria-hidden="true">
            {g.egg ? "觉醒" : `Lv.${g.level}`}
          </span>
        )}
        {isSpell && spellLeft != null ? (
          <span className={"gb-copies is-spell" + (spellLeft === 0 ? " is-spent" : "")} title={`剩余 ${spellLeft} 次`}>
            ×{spellLeft}
          </span>
        ) : (
          item.copies > 1 && <span className="gb-copies">×{item.copies}</span>
        )}
        {item.hasAlt && (
          <svg className="gb-alt-spark" viewBox="-10 -10 20 20" aria-hidden="true">
            <path d={sparkPath(0, 0, 9)} />
          </svg>
        )}
      </button>
      <span className="gb-foot" aria-hidden="true">
        <b>№ {card.number}</b>
        {item.deckCard ? (
          item.v5Equipped?.length > 0 ? (
            <em style={{ color: "var(--sun)" }}>{item.v5Equipped.map((a) => a.short).join(" · ")}</em>
          ) : (
            <em>{item.widgetManifest ? "组件" : "特权"}</em>
          )
        ) : item.isGM ? (
          <em>GM</em>
        ) : (
          <em>{card.type === "spell" ? "咒语" : ""}</em>
        )}
      </span>
    </div>
  );
});

export default function BookStage({
  session,
  cards = [],
  owned,
  ownedCardIds,
  coins = 0,
  inspecting = false,
  focus = "battle",
  onSaveDeck,
  onRenamePreset,
  onBindCushion,
  onTriggerGmToy,
  onUpdateCardAffix,
  onInspectCard,
  onClose,
  adventure = null,
  tutorialStep = "done",
  onSever,
  onTutorialBack,
}) {
  const reduced = useMemo(() => Boolean(window.matchMedia?.("(prefers-reduced-motion: reduce)").matches), []);
  const mobile = useMedia(MOBILE_QUERY);
  const [phase, setPhase] = useState(reduced ? "open" : "summon");
  const phaseTimers = useRef([]);

  const [optimisticDeck, setOptimisticDeck] = useState(null);
  const [draftDeck, setDraftDeck] = useState(null);
  const [draftPresetId, setDraftPresetId] = useState(null);
  const [savingDraft, setSavingDraft] = useState(false);
  const [unclaimedModalOpen, setUnclaimedModalOpen] = useState(false);
  const [leaveInterceptOpen, setLeaveInterceptOpen] = useState(false);
  const [selected, setSelected] = useState(null); // { id, anchor }
  const [filters, setFilters] = useState(() => ({ ...DEFAULT_FILTERS, tab: focus === "collection" ? "slot" : "all" }));
  const [searchOpen, setSearchOpen] = useState(false);
  const [pageIdx, setPageIdx] = useState(0);
  const [toast, setToast] = useState(null);
  const [shake, setShake] = useState(0);
  const [drag, setDrag] = useState(null); // { cardId, source, fromIndex }
  const [hover, setHover] = useState(null); // { zone: 'pocket', index } | { zone: 'binder' } | { zone: 'sever', index } | { zone: 'unsever' }
  const [affixBusy, setAffixBusy] = useState(false);
  const [severPending, setSeverPending] = useState(null); // { cardId, on, busy }
  const [now, setNow] = useState(() => Date.now());

  const dragRef = useRef(null);
  const ghostRef = useRef(null);
  const pocketsRef = useRef(null);
  const binderRef = useRef(null);
  const severRef = useRef(null);
  const pagerRef = useRef(null);
  const stageRef = useRef(null);
  const battleRef = useRef(null);
  const saveChain = useRef(Promise.resolve());
  const saveSeq = useRef(0);
  const toastTimer = useRef(null);
  const severTimer = useRef(null);

  const book = session?.book;
  // Raw bookState (cardExp, vaults, severed, stats…) when the session carries it; session.book spreads it too.
  const bookState = session?.bookState || book || null;
  const byId = useMemo(() => new Map(cards.map((c) => [String(c.id), c])), [cards]);
  const serverDeck = useMemo(() => (Array.isArray(book?.deck) ? book.deck.map(String) : []), [book?.deck]);
  const presetInfo = useMemo(
    () => normalizeBookPresets(book?.presets, book?.activePresetId, serverDeck),
    [book?.activePresetId, book?.presets, serverDeck],
  );
  const activePresetId = presetInfo.activePresetId;
  const presets = presetInfo.presets;
  const currentDraftPresetId = draftPresetId ?? activePresetId;
  const deck = draftDeck ?? optimisticDeck ?? serverDeck;
  const cardAffixes = useMemo(() => book?.cardAffixes || {}, [book?.cardAffixes]);
  const cooldownUntil = Math.max(0, Number(book?.deckSwitchCooldownUntil) || 0);
  const cooldownRemainingMs = Math.max(0, cooldownUntil - now);
  const draftDiff = useMemo(
    () =>
      diffDeckResetImpact(serverDeck, deck, {
        catalogById: byId,
        widgets: bookState?.widgets,
        vaults: bookState?.vaults,
      }),
    [bookState?.vaults, bookState?.widgets, byId, deck, serverDeck],
  );
  const isDraftDirty = Boolean(
    draftDiff.changed || (draftPresetId !== null && draftPresetId !== activePresetId),
  );

  // Vaults fill with time: re-read the pockets every few seconds.
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), NOW_TICK_MS);
    return () => clearInterval(t);
  }, []);

  const altCardIds = useMemo(() => {
    const set = new Set();
    if (owned instanceof Map) {
      for (const [k, copies] of owned.entries()) if (copies > 0 && k.endsWith("-alt")) set.add(k.slice(0, -4));
    }
    return set;
  }, [owned]);

  /* ---------- Album stats (收录 / 异画 — 166 regular cards, permanently keeps depleted consumables) ---------- */
  const catalogUnlockedSet = useMemo(
    () => new Set((Array.isArray(bookState?.catalogUnlocked) ? bookState.catalogUnlocked : []).map(String)),
    [bookState?.catalogUnlocked],
  );
  const catalogAltUnlockedSet = useMemo(
    () => new Set((Array.isArray(bookState?.catalogAltUnlocked) ? bookState.catalogAltUnlocked : []).map(String)),
    [bookState?.catalogAltUnlocked],
  );
  const albumStats = useMemo(() => {
    let total = 0;
    let got = 0;
    let alt = 0;
    for (const c of cards) {
      if (c.type === "gm") continue;
      const cid = String(c.id);
      total += 1;
      if (ownedCardIds?.has?.(cid) || catalogUnlockedSet.has(cid)) got += 1;
      if (altCardIds.has(cid) || catalogAltUnlockedSet.has(cid)) alt += 1;
    }
    return { total, got, alt, pct: total ? Math.round((got / total) * 100) : 0 };
  }, [altCardIds, cards, catalogAltUnlockedSet, catalogUnlockedSet, ownedCardIds]);

  const evalDeck = useCallback(
    (d) =>
      evaluateBookDeck({
        bookState,
        deck: d,
        cardAffixes,
        ownedCardIds,
        altCardIds,
        catalogById: byId,
        walletCoins: coins,
        now,
      }),
    [altCardIds, bookState, byId, cardAffixes, coins, now, ownedCardIds],
  );

  /* ---------- Live preview while dragging ---------- */
  const previewDeck = useMemo(() => {
    if (!drag || !hover) return deck;
    if (drag.source === "pocket") {
      if (hover.zone === "binder") return deck.filter((id) => id !== drag.cardId);
      if (hover.zone === "pocket") return moveItem(deck, drag.fromIndex, Math.min(hover.index, deck.length - 1));
      return deck;
    }
    if (drag.source === "binder" && hover.zone === "pocket") {
      if (deck.includes(drag.cardId)) return moveItem(deck, deck.indexOf(drag.cardId), Math.min(hover.index, deck.length - 1));
      const next = [...deck];
      next.splice(Math.min(hover.index, next.length), 0, drag.cardId);
      return next.slice(0, MAX_BOOK_CARDS + 1);
    }
    return deck;
  }, [deck, drag, hover]);

  // The committed deck is evaluated once; drag previews re-evaluate only while hovering a target.
  const committedEval = useMemo(() => evalDeck(deck), [deck, evalDeck]);
  const deckEval = useMemo(
    () => (previewDeck === deck ? committedEval : evalDeck(previewDeck)),
    [committedEval, deck, evalDeck, previewDeck],
  );
  // Strict Left-to-Right (One-Pass DAG) pipeline for live synergy visualization!
  const pipeline = useMemo(
    () =>
      evaluateBookPipeline({
        deck: previewDeck,
        basePages: deckEval.baseSlots,
        cardExp: bookState?.cardExp || {},
        v5Affixes: book?.v5Affixes || {},
        widgets: bookState?.widgets || {},
        activeOverlays: bookState?.activeOverlays || [],
        altCardIds,
        cushionTargetId: bookState?.cushionTargetId || null,
        now,
      }),
    [altCardIds, book?.v5Affixes, bookState?.activeOverlays, bookState?.cardExp, bookState?.cushionTargetId, bookState?.widgets, deckEval.baseSlots, now, previewDeck],
  );
  const deckCreatures = useMemo(
    () =>
      deck
        .filter((cid) => hasCardTag(cid, "creature"))
        .map((cid) => ({ id: cid, name: byId.get(cid)?.name || cid })),
    [byId, deck],
  );
  const pageLayout = useMemo(
    () => ({
      capacity: Math.max(deckEval.maxCapacity, pipeline.totalCapacity),
      basePages: deckEval.baseSlots,
      pagesUsed: pipeline.usedPages,
    }),
    [deckEval.baseSlots, deckEval.maxCapacity, pipeline.totalCapacity, pipeline.usedPages],
  );

  const vaultById = useMemo(() => new Map((deckEval.vaults || []).map((v) => [v.cardId, v])), [deckEval.vaults]);
  // Server growth views (session.adventure.growth) back up the local ones when the session has no cardExp.
  const advGrowth = useMemo(
    () => new Map((Array.isArray(adventure?.growth) ? adventure.growth : []).map((g) => [String(g.cardId), g])),
    [adventure?.growth],
  );
  const growthOf = useCallback(
    (slot) => {
      if (!slot?.growth) return null;
      if (bookState?.cardExp) return slot.growth;
      return advGrowth.get(slot.cardId) || slot.growth;
    },
    [advGrowth, bookState?.cardExp],
  );
  const harvestPreview = deckEval.harvestPreview || { base: 0, multiplier: 1, expectedCoins: 0, ready: false };
  const hasVaultInBook = (deckEval.vaults || []).some((v) => v.active);

  /* ---------- 014 断缘剪影板 (from the committed deck, so a drag preview never reflows the page) ---------- */
  const severView = committedEval.sever || adventure?.sever || { active: false, slots: 0, level: 1, exp: 0, nextExp: null, cards: [] };
  const severOn = Boolean(severView.active);
  const severSlots = Math.max(1, Number(severView.slots) || 1);
  const baseSeverCards = useMemo(() => {
    const src = Array.isArray(bookState?.severed) ? committedEval.sever?.cards : adventure?.sever?.cards ?? committedEval.sever?.cards;
    return (Array.isArray(src) ? src : []).map(String);
  }, [adventure?.sever?.cards, bookState?.severed, committedEval.sever?.cards]);
  const baseSeverKey = baseSeverCards.join(",");
  const severCards = useMemo(() => {
    if (!severPending) return baseSeverCards;
    const { cardId, on } = severPending;
    if (on) return baseSeverCards.includes(cardId) ? baseSeverCards : [...baseSeverCards, cardId];
    return baseSeverCards.filter((id) => id !== cardId);
  }, [baseSeverCards, severPending]);
  const severedSet = useMemo(() => new Set(severOn ? severCards : []), [severCards, severOn]);
  // The server answered and the session moved on: drop the optimistic copy.
  useEffect(() => {
    setSeverPending((p) => (p && !p.busy ? null : p));
  }, [baseSeverKey]);

  /* ---------- Spells: one-shot casts left (session.adventure.spells lists the castable ones) ---------- */
  const spellLeft = useMemo(() => {
    if (!Array.isArray(adventure?.spells)) return null;
    return new Map(adventure.spells.map((s) => [String(s.id), Math.max(0, Math.floor(Number(s.count) || 0))]));
  }, [adventure?.spells]);

  /* ---------- Binder (collection pages) ---------- */
  const v5Affixes = useMemo(() => book?.v5Affixes || {}, [book?.v5Affixes]);
  const entries = useMemo(
    () =>
      buildBinderEntries({
        cards,
        owned,
        deck,
        cardAffixes,
        v5Affixes,
        cardExp: bookState?.cardExp || {},
        affixStacks: bookState?.affixStacks || {},
        gmUnlocked: bookState?.gmUnlocked || [],
        catalogUnlocked: bookState?.catalogUnlocked || [],
        catalogAltUnlocked: bookState?.catalogAltUnlocked || [],
        consumables: bookState?.consumables || {},
      }),
    [bookState?.affixStacks, bookState?.cardExp, bookState?.catalogAltUnlocked, bookState?.catalogUnlocked, bookState?.consumables, bookState?.gmUnlocked, cardAffixes, cards, deck, owned, v5Affixes],
  );
  const entryById = useMemo(() => new Map(entries.map((e) => [e.id, e])), [entries]);
  const tabStats = useMemo(() => binderTabStats(entries), [entries]);
  const visible = useMemo(() => filterBinderEntries(entries, filters), [entries, filters]);
  const pages = useMemo(() => paginate(visible, PER_PAGE), [visible]);
  const pageCount = pages.length;
  const safePage = Math.min(pageIdx, pageCount - 1);
  const filterKey = `${filters.tab}|${filters.status}|${filters.rank}|${filters.affix}|${filters.query}|${filters.sort}`;
  const lastFilterKey = useRef(filterKey);
  useEffect(() => {
    if (lastFilterKey.current === filterKey) return;
    lastFilterKey.current = filterKey;
    setPageIdx(0);
    setSelected(null);
  }, [filterKey]);
  useEffect(() => {
    if (pageIdx > pageCount - 1) setPageIdx(Math.max(0, pageCount - 1));
  }, [pageCount, pageIdx]);

  // Prefetch the thumbs two pages out so a fast flip never shows empty sleeves.
  useEffect(() => {
    if (navigator.connection?.saveData) return undefined;
    const t = setTimeout(() => {
      for (const p of [safePage + 1, safePage - 1, safePage + 2]) {
        for (const e of pages[p] || []) {
          if (e.discovered) void warmCardPreview(thumbURL(e.card.id, e.variant), "low").catch(() => {});
        }
      }
    }, 260);
    return () => clearTimeout(t);
  }, [pages, safePage]);

  const setFilter = useCallback((key, value) => {
    playClick();
    setFilters((f) => ({ ...f, [key]: f[key] === value && key !== "tab" && key !== "status" && key !== "sort" ? null : value }));
  }, []);
  const filtersActive =
    filters.status !== "all" || filters.rank || filters.affix || filters.query.trim() || filters.sort !== "number";
  const resetFilters = useCallback(() => {
    playClick();
    setFilters((f) => ({ ...DEFAULT_FILTERS, tab: f.tab }));
    setSearchOpen(false);
  }, []);

  /* ---------- Summon choreography ---------- */
  useEffect(() => {
    preloadBookVoice();
    playBookVoice();
    if (reduced) return undefined;
    playBookMaterialize();
    const T = phaseTimers.current;
    T.push(setTimeout(() => setPhase("materialize"), 420));
    T.push(
      setTimeout(() => {
        setPhase("opening");
        playBookOpen();
      }, 1080),
    );
    T.push(setTimeout(() => setPhase("open"), 1820));
    return () => {
      T.forEach(clearTimeout);
      phaseTimers.current = [];
    };
  }, [reduced]);

  const skipSummon = useCallback(() => {
    if (phase === "open" || phase === "closing") return;
    phaseTimers.current.forEach(clearTimeout);
    phaseTimers.current = [];
    if (phase === "summon" || phase === "materialize") playBookOpen();
    setPhase("open");
  }, [phase]);

  const performClose = useCallback(() => {
    if (phase === "closing") return;
    phaseTimers.current.forEach(clearTimeout);
    playBookClose();
    setSelected(null);
    if (reduced) {
      onClose?.();
      return;
    }
    setPhase("closing");
    phaseTimers.current = [setTimeout(() => onClose?.(), 560)];
  }, [onClose, phase, reduced]);

  const close = useCallback(() => {
    if (phase === "closing") return;
    if (isDraftDirty) {
      setLeaveInterceptOpen(true);
      return;
    }
    performClose();
  }, [isDraftDirty, performClose, phase]);

  const turnPage = useCallback(
    (dir) => {
      if (phase !== "open") return;
      pagerRef.current?.turn(dir);
    },
    [phase],
  );

  useEffect(() => {
    const onKey = (e) => {
      if (inspecting) return;
      if (e.key === "Escape") {
        if (dragRef.current) return;
        if (phase !== "open") skipSummon();
        else if (selected) setSelected(null);
        else close();
      } else if (phase !== "open" && (e.key === " " || e.key === "Enter")) {
        skipSummon();
      } else if (phase === "open" && (e.key === "ArrowRight" || e.key === "ArrowLeft" || e.key === "PageDown" || e.key === "PageUp")) {
        const el = document.activeElement;
        if (el?.closest?.("input, textarea, select, [data-flip], .gb-inspector")) return;
        e.preventDefault();
        turnPage(e.key === "ArrowRight" || e.key === "PageDown" ? 1 : -1);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [close, inspecting, phase, selected, skipSummon, turnPage]);

  useEffect(() => {
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = prev;
    };
  }, []);

  useEffect(() => () => {
    clearTimeout(toastTimer.current);
    clearTimeout(severTimer.current);
    phaseTimers.current.forEach(clearTimeout);
  }, []);

  // The anchored popover would drift on resize; just put it away.
  useEffect(() => {
    if (!selected || mobile) return undefined;
    const off = () => setSelected(null);
    window.addEventListener("resize", off);
    return () => window.removeEventListener("resize", off);
  }, [mobile, selected]);

  /* ---------- Persisting ---------- */
  const say = useCallback((text, tone = "info") => {
    clearTimeout(toastTimer.current);
    setToast({ text, tone, seq: Date.now() });
    toastTimer.current = setTimeout(() => setToast(null), 2600);
  }, []);

  const reject = useCallback(
    (text) => {
      playCardReject();
      setShake((n) => n + 1);
      if (text) say(text, "warn");
    },
    [say],
  );

  const executeSaveDraft = useCallback(
    async ({ closeAfter = false } = {}) => {
      if (savingDraft) return false;
      setSavingDraft(true);
      try {
        await onSaveDeck?.(deck, {
          presetId: currentDraftPresetId,
          presetName: presets[currentDraftPresetId]?.name,
          enforceCooldown: false,
        });
        setDraftDeck(null);
        setDraftPresetId(null);
        setUnclaimedModalOpen(false);
        setLeaveInterceptOpen(false);
        say("配置已生效！未动卡片保留进度，长耗时养成卡移出已暂停。", "info");
        if (closeAfter) performClose();
        return true;
      } catch (e) {
        say(e?.message || "确认配置失败，请稍后重试。", "warn");
        return false;
      } finally {
        setSavingDraft(false);
      }
    },
    [currentDraftPresetId, deck, onSaveDeck, performClose, presets, savingDraft, say],
  );

  const requestConfirmDraft = useCallback(() => {
    if (!isDraftDirty) return;
    if (draftDiff.hasUnclaimedLoss) {
      setUnclaimedModalOpen(true);
      return;
    }
    void executeSaveDraft({ closeAfter: false });
  }, [draftDiff.hasUnclaimedLoss, executeSaveDraft, isDraftDirty]);

  const discardDraft = useCallback(() => {
    setDraftDeck(null);
    setDraftPresetId(null);
    setUnclaimedModalOpen(false);
    setLeaveInterceptOpen(false);
  }, []);

  const selectPresetTab = useCallback(
    (nextPresetId) => {
      const targetPreset = presets[nextPresetId];
      if (!targetPreset) return;
      setDraftPresetId(nextPresetId);
      setDraftDeck([...targetPreset.deck]);
    },
    [presets],
  );

  const commitDeck = useCallback(
    (next, { sound = "drop", slot = 0, immediate = false } = {}) => {
      if (next.length > MAX_BOOK_CARDS) {
        reject(`Book! 最多放 ${MAX_BOOK_CARDS} 张卡。`);
        return false;
      }
      const check = evalDeck(next);
      if (check.overCapacity) {
        reject("页数不够了：先移出一张，或换上带「扩容」/ 不占页的卡。");
        return false;
      }
      if (sound === "drop") playCardDrop(slot);
      else if (sound === "remove") playCardRemove();

      // Onboarding tutorial: placing 022 into an empty Book! commits seamlessly.
      if (immediate || (tutorialStep === "place" && serverDeck.length === 0 && next.includes(STARTER_CARD_ID))) {
        const seq = ++saveSeq.current;
        setOptimisticDeck(next);
        setDraftDeck(null);
        saveChain.current = saveChain.current
          .catch(() => {})
          .then(() => onSaveDeck?.(next, { presetId: currentDraftPresetId, enforceCooldown: false }))
          .catch((e) => {
            say(e?.message || "保存失败，已恢复。", "warn");
            if (seq === saveSeq.current) setOptimisticDeck(null);
          })
          .finally(() => {
            if (seq === saveSeq.current) setOptimisticDeck(null);
          });
        return true;
      }

      // Normal Book! editing stays in local draft until player clicks 【确认配置】
      setDraftDeck(next);
      return true;
    },
    [currentDraftPresetId, evalDeck, onSaveDeck, reject, say, serverDeck.length, tutorialStep],
  );

  const addCard = useCallback(
    (cardId) => {
      if (deck.includes(cardId)) return;
      const e = entryById.get(cardId);
      if (!e?.deckCard) {
        reject("这张卡不能放入出战页。");
        return;
      }
      commitDeck([...deck, cardId], { slot: deck.length });
    },
    [commitDeck, deck, entryById, reject],
  );
  const removeCard = useCallback(
    (cardId) => commitDeck(deck.filter((id) => id !== cardId), { sound: "remove" }),
    [commitDeck, deck],
  );
  const nudgeCard = useCallback(
    (cardId, dir) => {
      const at = deck.indexOf(cardId);
      const to = at + dir;
      if (at < 0 || to < 0 || to >= deck.length) return;
      commitDeck(moveItem(deck, at, to), { slot: to });
    },
    [commitDeck, deck],
  );

  const toggleAffix = useCallback(
    async (item, affixId) => {
      if (!onUpdateCardAffix || affixBusy) return;
      const next = toggleEquippedSubAffixV5(item.v5Entry, affixId, item.hasAlt);
      if (!next) return;
      setAffixBusy(true);
      playClick();
      try {
        await onUpdateCardAffix(item.id, next);
      } catch (e) {
        reject(e?.message || "切换失败。");
      } finally {
        setAffixBusy(false);
      }
    },
    [affixBusy, onUpdateCardAffix, reject],
  );

  /* ---------- 014: cut / restore (one request at a time, optimistic) ---------- */
  const toggleSever = useCallback(
    async (cardId, on) => {
      if (!onSever || severPending?.busy) return;
      const id = String(cardId);
      if (on) {
        if (!isSeverable(entryById.get(id))) {
          reject("只有已收录的常规指定卡能剪。");
          return;
        }
        if (severCards.includes(id)) return;
        if (severCards.length >= severSlots) {
          reject("剪位已满：先复原一张。");
          return;
        }
        playTearCrackle(0.8);
        navigator.vibrate?.(12);
      } else {
        if (!severCards.includes(id)) return;
        playCardRemove();
      }
      clearTimeout(severTimer.current);
      setSeverPending({ cardId: id, on, busy: true });
      try {
        await onSever(id, on);
        setSeverPending((p) => (p && p.cardId === id ? { ...p, busy: false } : p));
        severTimer.current = setTimeout(() => setSeverPending(null), 1600);
      } catch (e) {
        setSeverPending(null);
        reject(e?.message || (on ? "没剪成，稍后再试。" : "没复原成，稍后再试。"));
      }
    },
    [entryById, onSever, reject, severCards, severPending?.busy, severSlots],
  );

  /* ---------- Selection ---------- */
  const selectCard = useCallback((cardId, el) => {
    const r = el?.getBoundingClientRect?.();
    setSelected((cur) =>
      cur?.id === cardId && !mobile ? null : { id: cardId, anchor: r ? { left: r.left, top: r.top, right: r.right, width: r.width, height: r.height } : null },
    );
  }, [mobile]);

  /* ---------- Pointer drag & drop ---------- */
  const measureCells = useCallback(() => {
    const el = pocketsRef.current;
    if (!el) return [];
    return Array.from(el.querySelectorAll("[data-cell]")).map((node) => {
      const r = node.getBoundingClientRect();
      return { left: r.left, top: r.top, width: r.width, height: r.height, locked: node.hasAttribute("data-locked") };
    });
  }, []);

  const measureSever = useCallback(() => {
    const el = severRef.current;
    if (!el) return [];
    return Array.from(el.querySelectorAll("[data-sever-slot]")).map((node) => {
      const r = node.getBoundingClientRect();
      return { left: r.left, top: r.top, width: r.width, height: r.height, locked: node.hasAttribute("data-locked") };
    });
  }, []);

  const hitTest = useCallback((x, y) => {
    const pocketsEl = pocketsRef.current;
    const d = dragRef.current;
    // 断缘剪影板: eligible binder cards can be cut; torn cards dragged off it are restored.
    const board = severRef.current;
    if (board && d && (d.severable || d.source === "sever")) {
      const sb = d.severBox || (d.severBox = board.getBoundingClientRect());
      const inside = x >= sb.left - 10 && x <= sb.right + 10 && y >= sb.top - 14 && y <= sb.bottom + 10;
      if (inside) {
        if (d.source === "sever") return { zone: "sever", index: -1 };
        const rects = d.severRects || (d.severRects = measureSever());
        let best = -1;
        let bestD = Infinity;
        rects.forEach((r, i) => {
          if (r.locked) return;
          const dd = (r.left + r.width / 2 - x) ** 2 + (r.top + r.height / 2 - y) ** 2;
          if (dd < bestD) {
            bestD = dd;
            best = i;
          }
        });
        return { zone: "sever", index: best };
      }
      if (d.source === "sever") return { zone: "unsever" };
    }
    if (d && (!d.cellRects || d.cellRects.every((r) => r.width === 0))) d.cellRects = measureCells();
    const cells = d?.cellRects;
    if (pocketsEl && cells) {
      const box = d.pocketBox || (d.pocketBox = pocketsEl.getBoundingClientRect());
      if (x >= box.left - 18 && x <= box.right + 18 && y >= box.top - 24 && y <= box.bottom + 24) {
        let best = -1;
        let bestD = Infinity;
        cells.forEach((r, i) => {
          if (r.locked) return;
          const cx = r.left + r.width / 2;
          const cy = r.top + r.height / 2;
          const dd = (cx - x) ** 2 + (cy - y) ** 2 * 1.4;
          if (dd < bestD) {
            bestD = dd;
            best = i;
          }
        });
        if (best >= 0) return { zone: "pocket", index: best };
      }
    }
    const binderEl = binderRef.current;
    if (binderEl) {
      const b = d?.binderBox || binderEl.getBoundingClientRect();
      if (d) d.binderBox = b;
      if (x >= b.left && x <= b.right && y >= b.top && y <= b.bottom) return { zone: "binder" };
    }
    return null;
  }, [measureCells, measureSever]);

  const moveGhost = useCallback((x, y) => {
    const d = dragRef.current;
    const el = ghostRef.current;
    if (!d || !el) return;
    const vx = x - (d.lastX ?? x);
    d.lastX = x;
    d.tilt = Math.max(-16, Math.min(16, (d.tilt || 0) * 0.7 + vx * 0.9));
    el.style.transform = `translate3d(${x - d.offX}px, ${y - d.offY}px, 0) rotate(${d.tilt.toFixed(2)}deg) scale(1.08)`;
  }, []);

  const startDrag = useCallback(() => {
    const d = dragRef.current;
    if (!d || d.started) return;
    d.started = true;
    d.cellRects = null;
    d.pocketBox = null;
    d.binderBox = null;
    d.severBox = null;
    d.severRects = null;
    playCardPickup();
    setSelected(null);
    setDrag({ cardId: d.cardId, source: d.source, fromIndex: d.fromIndex, severable: Boolean(d.severable) });
    const startHover = d.source === "pocket" ? { zone: "pocket", index: d.fromIndex } : d.source === "sever" ? { zone: "sever", index: -1 } : null;
    setHover(startHover);
    d.lastHit = startHover;
    d.hoverKey = d.source === "pocket" ? `p${d.fromIndex}` : d.source === "sever" ? "s-1" : "";
    navigator.vibrate?.(8);
    // Phone: the pockets are sticky, so they are already on screen — never
    // scroll here (a smooth scroll mid-drag left the cached drop rects stale).
    requestAnimationFrame(() => moveGhost(d.x, d.y));
  }, [moveGhost]);

  const endDrag = useCallback(
    (commit) => {
      const d = dragRef.current;
      dragRef.current = null;
      window.removeEventListener("pointermove", d?.onMove);
      window.removeEventListener("pointerup", d?.onUp);
      window.removeEventListener("pointercancel", d?.onCancel);
      window.removeEventListener("touchmove", d?.onTouchMove);
      clearTimeout(d?.pressTimer);
      if (!d) return;
      if (!d.started) {
        if (commit && d.source !== "sever") {
          // A tap: open the index card for this sleeve
          playClick();
          if (d.unknown) {
            playLockedTap();
            say(unknownHint(d.cardId, d.number));
          } else selectCard(d.cardId, d.el);
        }
        return;
      }
      const target = commit ? d.lastHit : null;
      setDrag(null);
      setHover(null);
      if (d.source === "sever") {
        if (target?.zone === "unsever") toggleSever(d.cardId, false);
        return;
      }
      if (!target) return;
      if (target.zone === "sever") {
        if (d.source === "binder") toggleSever(d.cardId, true);
        return;
      }
      if (d.source === "pocket") {
        if (target.zone === "binder") removeCard(d.cardId);
        else if (target.zone === "pocket") {
          const to = Math.min(target.index, deck.length - 1);
          if (to !== d.fromIndex) commitDeck(moveItem(deck, d.fromIndex, to), { slot: to });
          else playCardDrop(to);
        }
      } else if (d.source === "binder" && target.zone === "pocket") {
        if (deck.includes(d.cardId)) {
          const to = Math.min(target.index, deck.length - 1);
          commitDeck(moveItem(deck, deck.indexOf(d.cardId), to), { slot: to });
        } else {
          const next = [...deck];
          next.splice(Math.min(target.index, next.length), 0, d.cardId);
          commitDeck(next, { slot: Math.min(target.index, deck.length) });
        }
      }
    },
    [commitDeck, deck, removeCard, say, selectCard, toggleSever],
  );

  const beginPointer = useCallback(
    (e, cardId, source, fromIndex = -1, opts = {}) => {
      if (phase !== "open" || e.button > 0 || dragRef.current) return;
      if (pagerRef.current?.busy?.()) return;
      const el = e.currentTarget;
      const rect = el.getBoundingClientRect();
      const draggable = opts.draggable !== false;
      const d = {
        cardId,
        source,
        fromIndex,
        el,
        unknown: Boolean(opts.unknown),
        number: opts.number,
        severable: Boolean(opts.severable),
        startX: e.clientX,
        startY: e.clientY,
        x: e.clientX,
        y: e.clientY,
        offX: Math.min(rect.width, 92) / 2,
        offY: Math.min(rect.height, 128) / 2,
        started: false,
        touch: e.pointerType !== "mouse",
        lastHit: null,
      };
      dragRef.current = d;
      d.onMove = (ev) => {
        d.x = ev.clientX;
        d.y = ev.clientY;
        if (!d.started) {
          const dist = Math.hypot(ev.clientX - d.startX, ev.clientY - d.startY);
          if (!draggable || (d.touch && source === "binder")) {
            if (dist > 10) endDrag(false); // let the page swipe / scroll take it
            return;
          }
          if (dist > 6) startDrag();
          return;
        }
        ev.preventDefault?.();
        moveGhost(ev.clientX, ev.clientY);
        const hit = hitTest(ev.clientX, ev.clientY);
        const key = hit ? (hit.zone === "pocket" ? `p${hit.index}` : hit.zone === "sever" ? `s${hit.index}` : hit.zone) : "";
        d.lastHit = hit;
        if (key !== d.hoverKey) {
          d.hoverKey = key;
          setHover(hit);
          if (hit) playCardHoverSlot();
        }
      };
      d.onUp = () => endDrag(true);
      d.onCancel = () => endDrag(false);
      // Binder sleeves are touch-action: pan-y so the page still scrolls. Once
      // a long-press has lifted the card, cancel the touchmove so the browser
      // never turns the drag into a scroll (which fires pointercancel and drops
      // the card — the "sometimes it won't drag" bug when dragging upwards).
      d.onTouchMove = (ev) => {
        if (d.started && ev.cancelable) ev.preventDefault();
      };
      if (draggable && d.touch && source === "binder") {
        d.pressTimer = setTimeout(() => {
          if (dragRef.current === d && !d.started) startDrag();
        }, 300);
      }
      window.addEventListener("pointermove", d.onMove, { passive: false });
      window.addEventListener("pointerup", d.onUp);
      window.addEventListener("pointercancel", d.onCancel);
      if (d.touch) window.addEventListener("touchmove", d.onTouchMove, { passive: false });
    },
    [endDrag, hitTest, moveGhost, phase, startDrag],
  );

  useEffect(() => () => {
    const d = dragRef.current;
    if (d) {
      window.removeEventListener("pointermove", d.onMove);
      window.removeEventListener("pointerup", d.onUp);
      window.removeEventListener("pointercancel", d.onCancel);
      window.removeEventListener("touchmove", d.onTouchMove);
      clearTimeout(d.pressTimer);
    }
  }, []);

  const onSleevePointerDown = useCallback(
    (e, item) => {
      if (!item.discovered) beginPointer(e, item.id, "binder", -1, { draggable: false, unknown: true, number: item.card.number });
      else {
        const severable = severOn && Boolean(onSever) && isSeverable(item) && !severedSet.has(item.id);
        beginPointer(e, item.id, "binder", -1, { draggable: item.deckCard || severable, severable });
      }
    },
    [beginPointer, onSever, severOn, severedSet],
  );
  const onSleeveKeySelect = useCallback(
    (e, item) => {
      playClick();
      if (!item.discovered) {
        playLockedTap();
        say(unknownHint(item.id, item.card.number));
      } else selectCard(item.id, e.currentTarget);
    },
    [say, selectCard],
  );
  const onSleeveDouble = useCallback(
    (item) => {
      if (!item.deckCard) return;
      if (item.inDeck) removeCard(item.id);
      else addCard(item.id);
    },
    [addCard, removeCard],
  );

  /* ---------- Pocket cells ---------- */
  const slots = deckEval.slots;
  const nextUnlock = deckEval.nextUnlock;
  const cells = [];
  slots.forEach((slot) => cells.push({ type: "card", slot }));
  const emptyCount = Math.max(0, Math.min(GRID_CELLS - cells.length, deckEval.maxCapacity - deckEval.usedSlots));
  for (let i = 0; i < emptyCount; i += 1) cells.push({ type: "empty" });
  if (nextUnlock && deckEval.maxCapacity < MAX_BOOK_SLOTS && cells.length < GRID_CELLS) cells.push({ type: "locked" });
  while (cells.length < GRID_CELLS) cells.push({ type: "sealed" });
  const firstEmptyCell = cells.findIndex((c) => c.type === "empty");
  const pocketCols = mobile ? 4 : 5;

  // Phone: the battle page is sticky with a negative top, so the title, score
  // and tips scroll away and only the pockets stay pinned over the binder.
  useLayoutEffect(() => {
    const battle = battleRef.current;
    const pockets = pocketsRef.current;
    if (!mobile || !battle || !pockets || typeof ResizeObserver === "undefined") return undefined;
    const sync = () => {
      battle.style.setProperty("--gb-stick", `${-Math.max(0, pockets.offsetTop - 2)}px`);
    };
    sync();
    const ro = new ResizeObserver(sync);
    ro.observe(battle);
    ro.observe(pockets);
    return () => {
      ro.disconnect();
      battle.style.removeProperty("--gb-stick");
    };
  }, [mobile, phase]);
  const orderKey = slots.map((s) => s.cardId).join(",");
  useFlip(pocketsRef, orderKey, phase === "open");

  const selectedItem = selected ? entryById.get(selected.id) : null;
  const selectedSlot = selected ? slots.find((s) => s.cardId === selected.id) : null;
  const ghostCard = drag ? byId.get(drag.cardId) : null;
  const ghostAlt = drag ? altCardIds.has(drag.cardId) : false;
  const draggingBinderIncoming = drag?.source === "binder" && hover?.zone === "pocket" && !deck.includes(drag.cardId);
  const ghostTag =
    hover?.zone === "binder" && drag?.source === "pocket"
      ? "取出"
      : hover?.zone === "sever" && drag?.source === "binder"
        ? "剪掉"
        : hover?.zone === "unsever"
          ? "复原"
          : null;

  /* ---------- First-run guide (step 2: place 022 → step 3: back to the shop) ---------- */
  const ownsStarter = Boolean(ownedCardIds?.has?.(STARTER_CARD_ID) || entryById.get(STARTER_CARD_ID)?.owned);
  const tutorialPlace = tutorialStep === "place" && ownsStarter && !deck.includes(STARTER_CARD_ID);
  const tutorialHarvest = tutorialStep === "harvest";
  const guideSettled = useRef(false);
  const guideUnfiltered = useRef(false);
  useEffect(() => {
    if (!tutorialPlace) {
      guideSettled.current = false;
      guideUnfiltered.current = false;
      return;
    }
    if (phase !== "open" || guideSettled.current) return;
    const at = pages.findIndex((list) => list.some((e) => e.id === STARTER_CARD_ID));
    if (at < 0) {
      // 022 is filtered away: show the whole book once (the next pass jumps to its page).
      if (!guideUnfiltered.current) {
        guideUnfiltered.current = true;
        setFilters((f) => ({ ...DEFAULT_FILTERS, tab: f.tab === "slot" ? "slot" : "all" }));
      }
      return;
    }
    guideSettled.current = true;
    if (at !== safePage) setPageIdx(at);
  }, [pages, phase, safePage, tutorialPlace]);
  const placeStarter = useCallback(() => {
    playClick();
    addCard(STARTER_CARD_ID);
  }, [addCard]);

  /* ---------- Status chips: one short tag per live Book! effect ---------- */
  const passives = [];
  if (deckEval.vaultSpeed > 1) passives.push({ id: "speed", text: `金库 ×${fmtNum(deckEval.vaultSpeed)}` });
  if (deckEval.discountPct > 0) passives.push({ id: "discount", text: `商店折扣 ${deckEval.discountPct}%` });
  if (deckEval.luckVisible) passives.push({ id: "luck", text: deckEval.luckFloor > 0 ? `奇运可见 · 底运 ${deckEval.luckFloor}%` : "奇运可见" });
  if (deckEval.hasDice) passives.push({ id: "dice", text: book?.diceStreak > 0 ? `骰子 · ${book.diceStreak} 连吉` : "骰子在场" });
  if (deckEval.extraDrawChance > 0) passives.push({ id: "extra", text: `叠张 ${Math.round(deckEval.extraDrawChance * 100)}%` });
  if (deckEval.encoreChancePct > 0) passives.push({ id: "encore", text: `赠券 ${fmtNum(deckEval.encoreChancePct)}%` });
  if (deckEval.altMult > 1) passives.push({ id: "alt", text: `异画 ×${fmtNum(deckEval.altMult)}` });

  /* ---------- 断缘剪影板 inputs ---------- */
  const severCandidates = useMemo(() => {
    if (!severOn) return [];
    return entries
      .filter((e) => isSeverable(e) && !severedSet.has(e.id))
      .sort((a, b) => b.copies - a.copies || a.order - b.order)
      .map((e) => ({ id: e.id, card: e.card, copies: e.copies, variant: e.variant }));
  }, [entries, severOn, severedSet]);

  const activeTab = BINDER_TABS.find((t) => t.id === filters.tab) || BINDER_TABS[4];
  const lockedTapSay = () => {
    playLockedTap();
    if (nextUnlock) say(`再收录 ${nextUnlock.remaining} 种卡牌，解锁第 ${nextUnlock.pages} 页。`);
  };

  /* ---------- Collection page (one leaf) ---------- */
  const renderPage = (i) => {
    const list = pages[i] || [];
    const first = list[0]?.card.number;
    const last = list[list.length - 1]?.card.number;
    const cellsOnPage = [];
    for (let k = 0; k < PER_PAGE; k += 1) {
      const item = list[k] || null;
      cellsOnPage.push(
        <BinderSleeve
          key={item ? item.key : `blank-${k}`}
          item={item}
          selected={Boolean(item && selected?.id === item.id)}
          lifted={Boolean(item && drag?.cardId === item.id)}
          guide={Boolean(item && tutorialPlace && item.id === STARTER_CARD_ID)}
          spellLeft={item && item.card.type === "spell" && item.owned && spellLeft ? spellLeft.get(item.id) ?? 0 : null}
          severed={Boolean(item && severedSet.has(item.id))}
          onPointerDown={onSleevePointerDown}
          onKeySelect={onSleeveKeySelect}
          onDouble={onSleeveDouble}
        />,
      );
    }
    return (
      <div className={`gb-cpage tone-${activeTab.tone}`}>
        <PageDecor side="right" tone={activeTab.tone} />
        <header className="gb-cpage-head">
          <span className="gb-cpage-chapter">
            <i aria-hidden="true" />
            {activeTab.label}
          </span>
          <span className="gb-cpage-range">{first ? (first === last ? `№ ${first}` : `№ ${first} – ${last}`) : ""}</span>
        </header>
        {list.length === 0 ? (
          <div className="gb-cpage-empty">
            <GreedEmblem size={74} />
            <strong>{entries.length === 0 ? "书页还空着" : "这一页没有符合的卡"}</strong>
            <p>{entries.length === 0 ? "去魔法商店撕开第一包卡牌吧。" : "未收录的卡不会因为筛选露出真面目。"}</p>
            {filtersActive && (
              <button type="button" className="gi-btn gi-btn--sm" onClick={resetFilters}>
                重置筛选
              </button>
            )}
          </div>
        ) : (
          <div className="gb-sleeves" role="list" aria-label={`第 ${i + 2} 页`}>
            {cellsOnPage}
          </div>
        )}
        <footer className="gb-cpage-foot">
          <span>GREED ISLAND</span>
          <b>P.{pad2(i + 2)}</b>
        </footer>
      </div>
    );
  };
  const renderBack = () => (
    <div className="gb-cpage is-back">
      <PageDecor side="left" tone={activeTab.tone} />
      <GreedEmblem size={120} className="gb-back-emblem" />
    </div>
  );

  const searchInput = (
    <label className={"gb-search" + (searchOpen || filters.query ? " is-open" : "")}>
      <Search size={15} aria-hidden="true" />
      <input
        type="search"
        value={filters.query}
        onChange={(e) => setFilters((f) => ({ ...f, query: e.target.value }))}
        onFocus={() => setSearchOpen(true)}
        onBlur={() => setSearchOpen(false)}
        placeholder="卡名 / 编号 / 词条"
        aria-label="搜索卡牌"
      />
      {filters.query && (
        <button type="button" className="gb-search-x" onClick={() => setFilters((f) => ({ ...f, query: "" }))} aria-label="清空搜索">
          <X size={13} />
        </button>
      )}
    </label>
  );

  return (
    <div
      ref={stageRef}
      onScroll={() => {
        const d = dragRef.current;
        if (d) {
          d.cellRects = null;
          d.pocketBox = null;
          d.binderBox = null;
          d.severBox = null;
          d.severRects = null;
        }
      }}
      className={`gb-stage phase-${phase}${drag ? " is-dragging" : ""}${mobile ? " is-mobile" : ""}`}
      role="region"
      aria-label="Book!"
      onPointerDown={(e) => {
        if (phase !== "open" && phase !== "closing") {
          skipSummon();
          return;
        }
        if (selected && !e.target.closest?.(".gb-inspector, [data-sel], .affix-detail, dialog")) setSelected(null);
      }}
    >
      <div className="gb-summon" aria-hidden="true">
        <div className="gb-summon-rays" />
        <GreedEmblem size={260} spin className="gb-summon-ring" />
        <div className="gb-summon-word">BOOK!</div>
      </div>

      {/* ======== Cover (summon / open / close) ======== */}
      <div className="gb-cover" aria-hidden="true">
        <div className="gb-cover-front">
          <BookCoverArt />
        </div>
        <div className="gb-cover-back" />
      </div>

      {/* ======== Chrome: close, title, album stats ======== */}
      <header className="gb-chrome">
        <button type="button" className="gb-close" onClick={close}>
          <CloseBookGlyph size={17} />
          <span>合上</span>
        </button>
        <div className="gb-brand" aria-hidden="true">
          <b>BOOK!</b>
          <small>GREED ISLAND</small>
        </div>
        <div className="gb-stats" aria-label={`收录 ${albumStats.got} / ${albumStats.total}，全幅异画 ${albumStats.alt}`}>
          <span className="gb-stat">
            <small>收录</small>
            <b>
              {albumStats.got}
              <i>/{albumStats.total}</i>
            </b>
            <span className="gb-stat-bar" aria-hidden="true">
              <i style={{ transform: `scaleX(${albumStats.pct / 100})` }} />
            </span>
          </span>
          <span className="gb-stat is-alt">
            <svg viewBox="-10 -10 20 20" aria-hidden="true">
              <path d={sparkPath(0, 0, 9)} />
            </svg>
            <small>全幅异画</small>
            <b>{albumStats.alt}</b>
          </span>
        </div>
        {!mobile && <div className="gb-chrome-search">{searchInput}</div>}
      </header>

      {/* ======== Filter toolbar ======== */}
      <div className="gb-toolbar" role="toolbar" aria-label="收藏筛选">
        {mobile && searchInput}
        <div className="gb-seg" role="group" aria-label="收录状态">
          {STATUS_FILTERS.map((s) => (
            <button key={s.id} type="button" aria-pressed={filters.status === s.id} onClick={() => setFilter("status", s.id)}>
              {s.label}
            </button>
          ))}
        </div>
        <span className="gb-tool-sep" aria-hidden="true" />
        <div className="gb-chipset" role="group" aria-label="稀有度">
          {RANK_FILTERS.map((r) => (
            <button key={r.id} type="button" className={`gb-chip rank-${r.tone}`} aria-pressed={filters.rank === r.id} onClick={() => setFilter("rank", r.id)}>
              <i aria-hidden="true" />
              {r.label}
            </button>
          ))}
        </div>
        <span className="gb-tool-sep" aria-hidden="true" />
        <div className="gb-chipset" role="group" aria-label="词条类别">
          {AFFIX_FILTERS.map((f) => (
            <button key={f.id} type="button" className="gb-chip" aria-pressed={filters.affix === f.id} onClick={() => setFilter("affix", f.id)}>
              <KeywordGlyph kind={f.glyph} size={14} />
              {f.label}
            </button>
          ))}
        </div>
        <span className="gb-tool-sep" aria-hidden="true" />
        <div className="gb-chipset" role="group" aria-label="排序方式">
          {SORTS.map((s) => (
            <button
              key={s.id}
              type="button"
              className="gb-chip"
              aria-pressed={filters.sort === s.id}
              onClick={() => setFilter("sort", s.id)}
            >
              {s.label}
            </button>
          ))}
        </div>
        {filtersActive && (
          <button type="button" className="gb-reset" onClick={resetFilters}>
            重置
          </button>
        )}
      </div>

      <div className="gb-desk">
        <div className="gb-spread">
          <div className="gb-case" aria-hidden="true">
            <i className="gb-case-stack is-left" />
            <i className="gb-case-stack is-right" />
          </div>

          {/* ======== P.01 · 出战页 ======== */}
          <section ref={battleRef} className="gb-page is-left gb-battle" aria-label="出战页">
            <PageDecor side="left" tone="coral" />
            <header className="gb-battle-head">
              <div className="gb-title">
                <small>
                  BATTLE PAGE · <b>P.01</b>
                </small>
                <h2>出战页</h2>
              </div>
              <PageMeter layout={pageLayout} nextUnlock={nextUnlock} onLockedTap={lockedTapSay} />
            </header>

            <BookPresetBar
              presets={presets}
              activePresetId={activePresetId}
              draftPresetId={currentDraftPresetId}
              onSelectPreset={selectPresetTab}
              onRenamePreset={onRenamePreset}
            />

            <BookDraftConfirmBar
              isDirty={isDraftDirty}
              diff={draftDiff}
              saving={savingDraft}
              onConfirm={requestConfirmDraft}
              onDiscard={discardDraft}
            />

            <div
              ref={pocketsRef}
              key={`shake-${shake}`}
              className={"gb-pockets" + (shake ? " is-shake" : "") + (hover?.zone === "pocket" ? " is-target" : "")}
              role="list"
              aria-label="出战槽位"
            >
              {cells.map((cell, i) => {
                if (cell.type === "card") {
                  const { slot } = cell;
                  const isLifted = drag?.cardId === slot.cardId;
                  const incoming = draggingBinderIncoming && drag.cardId === slot.cardId;
                  const slotV5 = normalizeCardAffixStateV5(v5Affixes?.[slot.cardId], slot.isAlt);
                  const slotV5Badges = slotV5.equipped
                    .map((aid) => slotV5.unlocked.find((a) => a.id === aid))
                    .filter(Boolean)
                    .map((a) => describeSubAffix(a))
                    .filter(Boolean);
                  const isWidgetCard = Boolean(getWidgetManifest(slot.cardId));
                  return (
                    <div key={slot.cardId} className="gb-pcell" data-cell={i} role="listitem">
                      <button
                        type="button"
                        data-flip={slot.cardId}
                        data-sel=""
                        className={"gb-pocket is-filled" + (selected?.id === slot.cardId ? " is-selected" : "")}
                        onPointerDown={(e) => beginPointer(e, slot.cardId, "pocket", slot.index)}
                        onKeyDown={(e) => {
                          if (e.key === "ArrowLeft") { e.preventDefault(); nudgeCard(slot.cardId, -1); }
                          if (e.key === "ArrowRight") { e.preventDefault(); nudgeCard(slot.cardId, 1); }
                          if (e.key === "Delete" || e.key === "Backspace") { e.preventDefault(); removeCard(slot.cardId); }
                        }}
                        onClick={(e) => {
                          if (e.detail === 0) {
                            playClick();
                            selectCard(slot.cardId, e.currentTarget);
                          }
                        }}
                        aria-label={`第 ${i + 1} 位 · ${slot.card?.name || slot.cardId}。拖动换位，拖回收藏页移出`}
                      >
                        <PocketCard
                          slot={slot}
                          growth={growthOf(slot)}
                          vault={vaultById.get(slot.cardId) || null}
                          pipeSlot={pipeline.byCardId.get(slot.cardId) || null}
                          lifted={isLifted && !incoming}
                          incoming={incoming}
                        />
                        <span className="gb-pno" aria-hidden="true">{i + 1}</span>
                      </button>
                      <span className="gb-pfoot" aria-hidden="true">
                        {slotV5Badges.length > 0 ? (
                          <em style={{ color: "var(--sun)", fontSize: 11, fontStyle: "normal" }}>
                            {slotV5Badges.map((b) => b.short).join(" · ")}
                          </em>
                        ) : (
                          <em style={{ opacity: 0.72, fontSize: 11, fontStyle: "normal" }}>
                            {isWidgetCard ? "桌面组件" : "常驻特权"}
                          </em>
                        )}
                      </span>
                    </div>
                  );
                }
                if (cell.type === "empty") {
                  const guideHere = tutorialPlace && i === firstEmptyCell && phase === "open";
                  return (
                    <div key={`empty-${i}`} className={"gb-pcell" + (guideHere ? " has-guide" : "")} data-cell={i} role="listitem">
                      <div
                        className={guideClass(guideHere, "gb-pocket is-empty" + (hover?.zone === "pocket" && hover.index === i ? " is-hover" : ""))}
                        onClick={tutorialPlace ? placeStarter : undefined}
                        role={tutorialPlace ? "button" : undefined}
                        tabIndex={tutorialPlace ? 0 : undefined}
                        onKeyDown={
                          tutorialPlace
                            ? (e) => {
                                if (e.key === "Enter" || e.key === " ") {
                                  e.preventDefault();
                                  placeStarter();
                                }
                              }
                            : undefined
                        }
                        aria-label={tutorialPlace ? `把 022 脱拉A梦放入第 ${i + 1} 格` : undefined}
                      >
                        <span className="gb-pno" aria-hidden="true">{i + 1}</span>
                        <span className="gb-empty-plate">
                          <GreedRingGlyph size={mobile ? 16 : 22} />
                          {!mobile && <small>拖卡至此</small>}
                        </span>
                        {guideHere && (
                          <span className={"gb-guide-anchor" + (i % pocketCols >= 2 ? " is-left" : "")}>
                            <GuideHint text={`拖入或点击放入第 ${i + 1} 格`} arrow={i % pocketCols >= 2 ? "right" : "left"} />
                          </span>
                        )}
                      </div>
                      <span className="gb-pfoot" aria-hidden="true" />
                    </div>
                  );
                }
                if (cell.type === "locked") {
                  const pct = nextUnlock ? Math.min(100, Math.round(((nextUnlock.uniqueCards - nextUnlock.remaining) / nextUnlock.uniqueCards) * 100)) : 0;
                  return (
                    <div key={`locked-${i}`} className="gb-pcell" data-cell={i} data-locked="" role="listitem">
                      <button type="button" className="gb-pocket is-locked" onClick={lockedTapSay} aria-label={`第 ${nextUnlock.pages} 页 · 收录 ${nextUnlock.uniqueCards} 种解锁`}>
                        <LockMark size={mobile ? 18 : 24} />
                        <b>第 {nextUnlock.pages} 页</b>
                        {!mobile && <small>收录 {nextUnlock.uniqueCards} 种</small>}
                        <span className="gb-lock-bar"><i style={{ transform: `scaleX(${pct / 100})` }} /></span>
                      </button>
                      <span className="gb-pfoot" aria-hidden="true" />
                    </div>
                  );
                }
                return (
                  <div key={`sealed-${i}`} className="gb-pcell is-sealed" data-cell={i} data-locked="" aria-hidden="true">
                    <div className="gb-pocket is-sealed" />
                    <span className="gb-pfoot" aria-hidden="true" />
                  </div>
                );
              })}
            </div>

            {(pipeline.auraLinks.length > 0 || passives.length > 0 || deck.length === 0 || !hasVaultInBook) && !tutorialPlace && (
              <div className="gb-chips">
                {deck.length === 0 && !drag ? (
                  <span className="bks-chip is-hint">{mobile ? "长按下方卡牌拖进口袋，或点卡放入" : "从右页拖一张卡到口袋里（从左到右结算光环）"}</span>
                ) : (
                  !hasVaultInBook && <span className="bks-chip is-hint">放进金库卡才会攒金币</span>
                )}
                {pipeline.auraLinks.map((link, idx) => {
                  const fromName = byId.get(link.fromCardId)?.name || link.fromCardId;
                  const toName = byId.get(link.toCardId)?.name || link.toCardId;
                  return (
                    <span
                      key={`${link.fromCardId}-${link.toCardId}-${idx}`}
                      className="bks-chip"
                      style={{
                        borderColor: "rgba(242, 193, 78, 0.55)",
                        color: "var(--sun-hi)",
                        background: "rgba(242, 193, 78, 0.12)",
                      }}
                      title={`${fromName} → ${toName}：${link.label}`}
                    >
                      {fromName} → {toName} · {link.label}
                    </span>
                  );
                })}
                {passives.map((p) => (
                  <span key={p.id} className="bks-chip">{p.text}</span>
                ))}
              </div>
            )}

            {deck.includes("030") && typeof onBindCushion === "function" && (
              <div className="gb-chips" style={{ marginTop: 4 }}>
                <span className="bks-chip" style={{ color: "var(--sun)" }}>
                  愿望软垫：
                </span>
                {deckCreatures.length === 0 ? (
                  <span className="bks-chip is-hint">放入任意【生物】卡可绑定翻倍</span>
                ) : (
                  deckCreatures.map((cr) => {
                    const bound = bookState?.cushionTargetId === cr.id;
                    return (
                      <button
                        key={cr.id}
                        type="button"
                        className="bks-chip"
                        style={{
                          cursor: "pointer",
                          borderColor: bound ? "var(--sun)" : undefined,
                          background: bound ? "rgba(242, 193, 78, 0.22)" : undefined,
                          color: bound ? "var(--sun-hi)" : undefined,
                        }}
                        onClick={() => {
                          playClick();
                          onBindCushion(bound ? null : cr.id);
                        }}
                      >
                        {cr.name}
                        {bound ? " ×2" : ""}
                      </button>
                    );
                  })
                )}
              </div>
            )}

            {severOn && (
              <SeverBoard
                ref={severRef}
                sever={severView}
                cards={severCards}
                entryById={entryById}
                candidates={severCandidates}
                busyId={severPending?.busy ? severPending.cardId : null}
                armed={Boolean(drag?.severable)}
                hoverIndex={hover?.zone === "sever" && drag?.source === "binder" ? hover.index : null}
                disabled={phase !== "open" || !onSever}
                compact={mobile}
                onSever={toggleSever}
                onCardPointerDown={(e, id) => beginPointer(e, id, "sever", -1)}
              />
            )}

            <div className="gb-score">
              <HarvestLedger
                mode="preview"
                base={harvestPreview.base}
                mult={harvestPreview.multiplier}
                total={harvestPreview.expectedCoins}
                ready={Boolean(harvestPreview.ready)}
                caption={drag ? "放下后" : null}
              />
            </div>

          </section>

          <div className="gb-spine" aria-hidden="true">
            <SpineRings count={4} className="gb-rings" />
          </div>

          {/* ======== P.02… · 收藏页 ======== */}
          <section
            ref={binderRef}
            className={"gb-page is-right gb-binder" + (hover?.zone === "binder" && drag?.source === "pocket" ? " is-drop-remove" : "")}
            aria-label="收藏页"
          >
            <nav className="gb-bookmarks" aria-label="收藏章节">
              {BINDER_TABS.map((tab) => {
                const st = tabStats[tab.id] || { total: 0, owned: 0 };
                if (tab.id !== "all" && st.total === 0) return null;
                const on = filters.tab === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    className={`gb-bookmark tone-${tab.tone}${on ? " is-on" : ""}`}
                    aria-pressed={on}
                    title={tab.label}
                    onClick={() => {
                      if (on) return;
                      playPageTurn();
                      setFilters((f) => ({ ...f, tab: tab.id }));
                    }}
                  >
                    <span className="gb-bm-label">{tab.short}</span>
                    <b className="gb-bm-count">
                      {tab.id === "gm" ? st.total : st.owned}
                      {tab.id !== "gm" && <small>/{st.total}</small>}
                    </b>
                  </button>
                );
              })}
            </nav>

            <BinderPager
              ref={pagerRef}
              count={pageCount}
              index={safePage}
              onIndexChange={(i) => {
                setPageIdx(i);
              }}
              onTurnStart={() => {
                playPageTurn();
                setSelected(null);
              }}
              canSwipe={() => !dragRef.current?.started}
              disabled={phase !== "open" || Boolean(drag)}
              renderPage={renderPage}
              renderBack={renderBack}
              label={activeTab.label}
            />

            <div className="gb-pagebar">
              <button type="button" className="gb-turn" onClick={() => turnPage(-1)} disabled={safePage <= 0} aria-label="上一页">
                <ChevronLeft size={18} />
              </button>
              <div className="gb-pageinfo" aria-live="polite">
                {pageCount <= 14 ? (
                  <span className="gb-dots" aria-hidden="true">
                    {pages.map((_, i) => (
                      <i key={i} className={i === safePage ? "is-on" : ""} />
                    ))}
                  </span>
                ) : null}
                <b>
                  {safePage + 1}
                  <small>/{pageCount}</small>
                </b>
                <small className="gb-count">{visible.length} 张</small>
              </div>
              <button type="button" className="gb-turn" onClick={() => turnPage(1)} disabled={safePage >= pageCount - 1} aria-label="下一页">
                <ChevronRight size={18} />
              </button>
            </div>
          </section>

        </div>
      </div>

      {selectedItem && !drag && phase === "open" && (
        <>
          {/* closes on pointerdown: the tap that opened the sheet still fires a click here */}
          {mobile && <div className="gb-sheet-scrim" onPointerDown={() => setSelected(null)} aria-hidden="true" />}
          <CardInspector
            item={selectedItem}
            slot={selectedSlot}
            deckIndex={deck.indexOf(selectedItem.id)}
            deckLength={deck.length}
            anchor={selected.anchor}
            sheet={mobile}
            busy={affixBusy}
            guide={tutorialPlace && selectedItem.id === STARTER_CARD_ID}
            onAdd={(id) => {
              addCard(id);
              if (mobile) setSelected(null);
            }}
            onRemove={(id) => {
              removeCard(id);
              if (mobile) setSelected(null);
            }}
            onNudge={nudgeCard}
            onToggleAffix={toggleAffix}
            onDetail={(card, variant) => onInspectCard?.(card, variant)}
            onClose={() => setSelected(null)}
            deckCreatures={deckCreatures}
            cushionTargetId={bookState?.cushionTargetId || null}
            onBindCushion={onBindCushion}
            onTriggerGmToy={onTriggerGmToy}
          />
        </>
      )}

      {drag && ghostCard && (
        <div ref={ghostRef} className={`gb-ghost ${getRarityTier(ghostCard).key}`} aria-hidden="true">
          <CardFace card={ghostCard} variant={ghostAlt ? "alt" : "normal"} lite compact thumbnail />
          {ghostTag && <span className={"gb-ghost-tag" + (ghostTag === "剪掉" ? " is-cut" : ghostTag === "复原" ? " is-restore" : "")}>{ghostTag}</span>}
        </div>
      )}

      {tutorialHarvest && phase === "open" && (
        <div className="gb-guide-toast">
          <GuideToast text="已开始积蓄！回到商店领金币" actionLabel="回商店" onAction={() => onTutorialBack?.()} />
        </div>
      )}

      {toast && (
        <div key={toast.seq} className={`gb-toast is-${toast.tone}${tutorialHarvest ? " is-low" : ""}`} role="status">
          {toast.text}
        </div>
      )}

      <BookUnclaimedConfirmModal
        open={unclaimedModalOpen}
        diff={draftDiff}
        saving={savingDraft}
        onConfirm={() => {
          void executeSaveDraft({ closeAfter: false });
        }}
        onCancel={() => setUnclaimedModalOpen(false)}
      />

      <BookLeaveInterceptModal
        open={leaveInterceptOpen}
        diff={draftDiff}
        saving={savingDraft}
        onConfirmAndLeave={() => {
          void executeSaveDraft({ closeAfter: true });
        }}
        onDiscardAndLeave={() => {
          discardDraft();
          performClose();
        }}
        onKeepEditing={() => setLeaveInterceptOpen(false)}
      />
    </div>
  );
}
