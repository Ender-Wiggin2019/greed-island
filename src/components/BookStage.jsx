import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { ChevronLeft, ChevronRight, ChevronUp, Search, X } from "lucide-react";
import CardFace from "./CardFace";
import { useIslandOwnerCard } from "./EndingRecord.jsx";
import CardSearchField from "./CardSearchField";
import { Coin } from "./Coin";
import { GuideHint, GuideToast, guideClass } from "./GuideSpotlight";
import SeverBoard from "./SeverBoard";
import {
  AffixGlyphV4,
  BookClaspGlyph,
  BookDeckGlyph,
  BoostChevronGlyph,
  CloseBookGlyph,
  HourglassGlyph,
  KeywordGlyph,
  PocketSlotGlyph,
  SeverShearsGlyph,
  SieveFanGlyph,
  VaultPouchGlyph,
} from "./IslandGlyphs";
import { BookCoverArt, GreedEmblem, LockMark, PageDecor, SleeveShine, SleeveSilhouette, SpineRings, sparkPath } from "./book/BookArt";
import BinderPager from "./book/BinderPager";
import CardInspector from "./book/CardInspector";
import { bookEdgeScroll, countEmptyBookPockets } from "./book/pocket-layout";
import {
  BOOK_TOUCH_LIFT_MS,
  BOOK_TOUCH_MOVE_TOLERANCE,
  isForeignPointer,
  isLongPressDragSource,
  touchPressShouldCancel,
} from "../utils/book-touch.js";
import { hasActionableHiddenEgg } from "./CardEasterEgg";
import { GrowthTag, VaultTag, fmtNum } from "./book/SlotBadges";
import {
  AFFIX_FILTERS,
  BINDER_TABS,
  DEFAULT_FILTERS,
  FILTER_HELP,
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
  evaluateBookDeck,
} from "../book-engine";
import { BOOK_MAX_PAGES } from "../domain/book-limits.ts";
import { computeCardLevelById, getCardGrowthSpec, resolveCardLevelValue } from "../cards/core/growth-curves.ts";
import { toggleEquippedSubAffixV5 } from "../domain/sub-affixes.ts";
import { acceptsDirectBoost, evaluateBookPipeline } from "../domain/book-pipeline.ts";
import { evaluateActiveBuffs, supportsPrimaryBoost, ticketDiscount } from "../domain/widgets-engine.ts";
import { hasCardTag } from "../domain/card-tags.ts";
import { RESERVED_EVENT_CARD_IDS } from "../pack-ladder";
import { STARTER_CARD_ID } from "../game-rules";
import { NPCS, buildTravelRoster } from "../spell-engine";
import { chanceLabel } from "../domain/effect-scaling.ts";
import { cycleTime, quoteProduction } from "../domain/production-preview.ts";
import { buildHarvestPreview } from "../domain/harvest-preview.ts";
import { thumbURL } from "../game";
import { warmCardPreviews } from "../utils/card-previews";
import { prefersLightRendering } from "../utils/opening-render";
import { resolveBookGuideCardId } from "../utils/book-guide";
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
  playBookSummon,
  playCardDrop,
  playCardHoverSlot,
  playCardPickup,
  playCardReject,
  playCardRemove,
  playClick,
  playLockedTap,
  playPageTurn,
  playTearCrackle,
} from "../utils/sound";
import { setLeaveGuard } from "../utils/leave-guard";
import { acquireScrollLock } from "../utils/scroll-lock";
import { t as translate } from "../i18n/index.js";
import { useI18n } from "../i18n/react.jsx";
import "../i18n/dict-ui-book.js";
import "../styles/affix.css";
import "../styles/book-stage.css";
import "../styles/greed-book.css";

/* ============================================================================
 * BOOK! — 一体两面. The binder is summoned and flies open:
 *   P.01        出战页 — the active row, resolved left → right (pinned)
 *   P.02 …      收藏页 — every card of the island in sleeves, page by page
 * Desktop: an open SVG-drawn book; the collection pages turn on the right.
 * Phone:   one natural scroll — the battle page on top, the binder below
 *          (no pinned panel, no inner scroller; a held card near the screen
 *          edge carries the page along). Unsaved edits float above the tab bar.
 *
 * The battle page explains itself with pictures and player words, never engine
 * terms: a framed tray of numbered pockets (name under each card, corner tags
 * for +N% boosts / page cost, vault + growth bars, 未生效 when out of pages),
 * one 「回商店开库，约得 N」 plate and a 生效中 list of what the cards give.
 * Extra props: adventure (session.adventure) · tutorialStep ("place" spotlights
 * 022 → first empty pocket; "harvest" shows the back-to-shop toast) ·
 * onSever(cardId, on) → Promise · onTutorialBack().
 * ============================================================================ */

const GRID_CELLS = MAX_BOOK_CARDS; // 4 × 12 pockets at the 48-card cap; longer trays scroll on desktop
const MOBILE_QUERY = "(max-width: 760px)";
// Ghost card size (matches .gb-ghost width: 92px desktop / 70px phone).
const GHOST_W = { desktop: 92, mobile: 70 };
const CARD_RATIO = 2947 / 2048;
const BOOK_PREVIEW_MOBILE_LIMIT = 4;
const BOOK_PREVIEW_CONSTRAINED_LIMIT = 6;
const BOOK_PREVIEW_DESKTOP_LIMIT = 10;

/** Drop-target rects are cached per drag; anything that moves the page drops them. */
function forgetDropBoxes(d) {
  d.cellRects = null;
  d.pocketBox = null;
  d.binderBox = null;
  d.severBox = null;
  d.severRects = null;
  d.dockBox = null;
}

/** Stable key for a drop target, so hover state only updates when it changes. */
function hitKey(hit) {
  if (!hit) return "";
  if (hit.dock) return "dock";
  if (hit.zone === "pocket") return `p${hit.index}`;
  if (hit.zone === "sever") return `s${hit.index}`;
  return hit.zone;
}

const NOW_TICK_MS = 10000; // vault fill on the pockets refreshes this often

const pad2 = (n) => String(n).padStart(2, "0");

function fallbackCard(id) {
  return { id, number: id, name: id, rank: "B", type: "slot", description: "" };
}

/** Toast for a tap on an undiscovered sleeve: event-only cards never come from packs. */
function unknownHint(id, number) {
  return RESERVED_EVENT_CARD_IDS.has(String(id))
    ? translate("№ {number} 事件限定 · 只在冒险事件里出现", { number })
    : translate("№ {number} 尚未收录 · 去魔法商店撕开卡包吧", { number });
}

/** 014 can cut owned, regular (non-event) slot cards only. */
function isSeverable(entry) {
  return Boolean(
    entry && entry.discovered && entry.owned && !entry.isGM && entry.card?.type === "slot" && !RESERVED_EVENT_CARD_IDS.has(entry.id),
  );
}

function useMedia(query) {
  const [match, setMatch] = useState(() => {
    const media = typeof window !== "undefined" ? window.matchMedia?.(query) : null;
    return Boolean(media?.matches);
  });
  useEffect(() => {
    const mq = typeof window !== "undefined" ? window.matchMedia?.(query) : null;
    if (!mq) return undefined;
    const on = () => setMatch(mq.matches);
    if (typeof mq.addEventListener === "function") {
      mq.addEventListener("change", on);
      return () => mq.removeEventListener("change", on);
    }
    if (typeof mq.addListener === "function") {
      mq.addListener(on);
      return () => mq.removeListener(on);
    }
    return undefined;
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

function PageMeter({ layout, overflowCount = 0, nextUnlock, onLockedTap }) {
  const { t } = useI18n();
  const { capacity, basePages, pagesUsed, requiredPages = pagesUsed, overCapacity = false } = layout;
  const beads = [];
  for (let i = 0; i < capacity; i += 1) {
    const fill = Math.max(0, Math.min(1, pagesUsed - i));
    beads.push(
      <i
        key={i}
        className={"gb-bead" + (fill >= 1 ? " is-used" : fill > 0 ? " is-half" : "") + (i >= basePages ? " is-bonus" : "")}
        aria-hidden="true"
      />,
    );
  }
  const full = overCapacity || overflowCount > 0;
  const overBy = Math.max(0, Number(requiredPages) - Number(capacity));
  const meterAria =
    t("页数 {used} / {capacity}", { used: fmtNum(pagesUsed), capacity }) +
    (full
      ? t("，需要 {req} 页", { req: fmtNum(requiredPages) }) + (overflowCount ? t("，{n} 张放不下", { n: overflowCount }) : "")
      : "");
  return (
    <div
      className={"gb-meter" + (full ? " is-over" : pagesUsed >= capacity ? " is-full" : "")}
      aria-label={meterAria}
    >
      <small className="gb-meter-label">{t("页数")}</small>
      <span className="gb-beads">
        {beads}
        {nextUnlock && capacity < BOOK_MAX_PAGES && (
          <button
            type="button"
            className="gb-bead is-locked"
            onClick={onLockedTap}
            aria-label={t("再收录 {n} 种卡牌，多 1 页", { n: nextUnlock.remaining })}
          >
            <BookClaspGlyph size={10} />
          </button>
        )}
      </span>
      <b className="gb-meter-count">
        {fmtNum(pagesUsed)}
        <small>/{capacity}</small>
      </b>
      {overBy > 0 && <small className="gb-meter-over">{t("+{n} 页", { n: fmtNum(overBy) })}</small>}
    </div>
  );
}

/** A card in a battle-page pocket: art, edition finish, page tags, boost, growth + vault read-outs. */
function PocketCard({ slot, growth = null, vault = null, pipeSlot = null, lifted, incoming }) {
  const { t } = useI18n();
  const card = slot.card || fallbackCard(slot.cardId);
  const tier = getRarityTier(card);
  const showDock = !slot.overflow && (growth || vault);
  // Multipliers have three decimals. A Lv.2 Aquamarine grants 1.2%, not 1%.
  const boostPct = pipeSlot?.active && supportsPrimaryBoost(pipeSlot.mimicCardId ?? pipeSlot.cardId)
    ? Number(((pipeSlot.effectiveMult - 1) * 100).toFixed(1))
    : 0;
  const resolvedBaseLv = growth && (!growth.egg || growth.awakened) ? growth.level : 0;
  const levelBonus = growth && (!growth.egg || growth.awakened) && pipeSlot?.active ? Math.max(0, Math.floor(pipeSlot.effectiveLevel) - resolvedBaseLv) : 0;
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
      </div>
      {!slot.overflow && (boostPct > 0 || slot.free || slot.pageCost !== 1) && (
        <span className="gb-tags" aria-hidden="true">
          {boostPct > 0 && (
            <span className="gb-tag is-boost" title={t("效果增强 +{pct}%（词条与左边的卡）", { pct: boostPct })}>
              <BoostChevronGlyph size={9} />
              {boostPct}%
            </span>
          )}
          {slot.free ? (
            <span className="gb-tag is-free">{t("不占页")}</span>
          ) : slot.pageCost > 1 ? (
            <span className="gb-tag is-heavy">{t("占 {n} 页", { n: fmtNum(slot.pageCost) })}</span>
          ) : slot.pageCost < 1 ? (
            <span className="gb-tag is-free">{t("半页")}</span>
          ) : null}
        </span>
      )}
      {slot.overflow && <span className="gb-stamp is-overflow">{t("未生效")}</span>}
      {showDock && (
        <span className="gb-dock">
          {vault && <VaultTag vault={vault} />}
          {growth && <GrowthTag growth={growth} levelBonus={levelBonus} />}
        </span>
      )}
    </div>
  );
}

/** One sleeve on a collection page. `spellLeft` = remaining one-shot casts (null = unknown). */
const BinderSleeve = React.memo(function BinderSleeve({ item, selected, lifted, guide, unread = false, spellLeft = null, severed, onPointerDown, onKeySelect, onDouble }) {
  const { t, tx } = useI18n();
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
          aria-label={eventOnly ? t("编号 {num} 尚未收录 · 事件限定", { num: card.number }) : t("编号 {num} 尚未收录", { num: card.number })}
        >
          <SleeveSilhouette />
          <span className="gb-unknown-no">№ {card.number}</span>
          <LockMark size={20} className="gb-unknown-lock" />
          {eventOnly && <span className="gb-event-chip">{t("事件限定")}</span>}
          <SleeveShine />
        </button>
        <span className="gb-foot" aria-hidden="true">
          <b>№ {card.number}</b>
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
        aria-label={`${card.name} · № ${card.number}${unread ? ` · ${t("未读新卡")}` : ""}${item.inDeck ? ` · ${t("出战中")}` : ""}${severed ? ` · ${t("已剪掉")}` : ""}${
          isSpell && spellLeft != null ? ` · ${t("剩余 {n} 次", { n: spellLeft })}` : ""
        }`}
      >
        <span className="gb-sleeve-art" data-ed={item.equipped.map((a) => a.id).join(" ")}>
          <CardFace card={card} variant={item.variant} lite compact thumbnail />
          {item.deckCard && <EditionLayers affixes={item.equipped} />}
        </span>
        <SleeveShine />
        {unread && <span className="gb-new-card-label" aria-hidden="true">{t("新")}</span>}
        {item.inDeck ? (
          <span className="gb-ribbon">{t("出战")}</span>
        ) : null}
        {severed && (
          <span className="gb-sever-mark" aria-hidden="true">
            <SeverShearsGlyph size={11} />
          </span>
        )}
        {showLv && (
          <span className={"gb-sleeve-lv" + (g.awakened ? " is-awake" : "")} aria-hidden="true">
            {g.egg && !g.awakened ? t("孵化") : `Lv.${g.level}`}
          </span>
        )}
        {isSpell && spellLeft != null ? (
          <span className={"gb-copies is-spell" + (spellLeft === 0 ? " is-spent" : "")} title={t("剩余 {n} 次", { n: spellLeft })}>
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
        {item.v5Equipped?.length > 0 ? (
          <em className="is-affix">{tx(item.v5Equipped[0].short)}</em>
        ) : isSpell ? (
          <em>{t("咒语")}</em>
        ) : null}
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
  onSetDuelPreset,
  onBindCushion,
  onTriggerGmToy,
  onViewEndingCard,
  onUpdateCardAffix,
  onInspectCard,
  onClose,
  adventure = null,
  tutorialStep = "done",
  tutorialStage = "done",
  guideNewCardIds = [],
  focusCardId = null,
  onConsumeFocusCard,
  onReadNewBookCard,
  onSever,
  onTutorialBack,
}) {
  const { t, tx } = useI18n();
  const reduced = useMemo(() => Boolean(window.matchMedia?.("(prefers-reduced-motion: reduce)").matches), []);
  const mobile = useMedia(MOBILE_QUERY);
  const [phase, setPhase] = useState(reduced ? "open" : "summon");
  const phaseTimers = useRef([]);
  const stopSummon = useRef(null);

  const [optimisticDeck, setOptimisticDeck] = useState(null);
  const [draftDeck, setDraftDeck] = useState(null);
  const [draftPresetId, setDraftPresetId] = useState(null);
  const [draftBaselineDeck, setDraftBaselineDeck] = useState(null);
  const [savingDraft, setSavingDraft] = useState(false);
  const [unclaimedModalOpen, setUnclaimedModalOpen] = useState(false);
  const [pendingDraftAction, setPendingDraftAction] = useState("confirm");
  const [leaveInterceptOpen, setLeaveInterceptOpen] = useState(false);
  // Where to go once the leave dialog is settled: a "#page" hash when the
  // player tried to switch pages, null for Book!'s own close button.
  const leaveTargetRef = useRef(null);
  const dirtyRef = useRef(false);
  const marimoGraduatedRef = useRef(false);
  const [selected, setSelected] = useState(null); // { id, anchor }
  const [filters, setFilters] = useState(() => ({ ...DEFAULT_FILTERS, tab: focus === "collection" ? "slot" : "all" }));
  const [searchOpen, setSearchOpen] = useState(false);
  const [moreFilters, setMoreFilters] = useState(false);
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
  const dockRef = useRef(null); // phone: sticky 出战 dock (drop target while browsing the binder)
  const [dockStuck, setDockStuck] = useState(false);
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
  const editingInactivePreset = currentDraftPresetId !== activePresetId;
  // A selected inactive preset is a view/edit target, not a request to swap
  // the live Book! deck. Keep a local baseline while the save response makes
  // its way back through session props, so an edit-only save stays selected.
  const committedPresetDeck = editingInactivePreset
    ? (draftBaselineDeck || presets[currentDraftPresetId]?.deck || [])
    : serverDeck;
  const cardAffixes = useMemo(() => book?.cardAffixes || {}, [book?.cardAffixes]);
  const cooldownUntil = Math.max(0, Number(book?.deckSwitchCooldownUntil) || 0);
  const cooldownRemainingMs = Math.max(0, cooldownUntil - now);
  const draftDiff = useMemo(
    () =>
      diffDeckResetImpact(committedPresetDeck, deck, {
        catalogById: byId,
        widgets: bookState?.widgets,
        vaults: bookState?.vaults,
      }),
    [bookState?.vaults, bookState?.widgets, byId, committedPresetDeck, deck],
  );
  // Explicitly setting an inactive preset as primary compares against the
  // live main deck. Editing that preset alone never consumes the main deck's
  // unclaimed output, so it must not open the loss confirmation.
  const activationDiff = useMemo(
    () =>
      editingInactivePreset
        ? diffDeckResetImpact(serverDeck, deck, {
            catalogById: byId,
            widgets: bookState?.widgets,
            vaults: bookState?.vaults,
          })
        : draftDiff,
    [bookState?.vaults, bookState?.widgets, byId, deck, draftDiff, editingInactivePreset, serverDeck],
  );
  const leaveDiff = editingInactivePreset ? { ...draftDiff, hasUnclaimedLoss: false } : draftDiff;
  const isDraftDirty = Boolean(draftDiff.changed);
  dirtyRef.current = isDraftDirty;

  // Switching to another page with unsaved changes asks first (main.jsx
  // consults this guard on every hashchange that would leave Book!).
  useEffect(
    () =>
      setLeaveGuard((targetHash) => {
        if (!dirtyRef.current) return false;
        leaveTargetRef.current = targetHash || "#shop";
        setSelected(null);
        setLeaveInterceptOpen(true);
        return true;
      }),
    [],
  );

  // Refresh / closing the tab with unsaved changes: the browser's own prompt.
  useEffect(() => {
    if (!isDraftDirty) return undefined;
    const warn = (e) => {
      e.preventDefault();
      e.returnValue = "";
    };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [isDraftDirty]);

  // Vaults fill with time: re-read the pockets every few seconds.
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), NOW_TICK_MS);
    return () => clearInterval(t);
  }, []);

  /* ---------- Album stats (收录 / 异画 — 166 regular cards, permanently keeps depleted consumables) ---------- */
  const catalogUnlockedSet = useMemo(
    () => new Set((Array.isArray(bookState?.catalogUnlocked) ? bookState.catalogUnlocked : []).map(String)),
    [bookState?.catalogUnlocked],
  );
  const catalogAltUnlockedSet = useMemo(
    () => new Set([
      ...(Array.isArray(bookState?.catalogAltUnlocked) ? bookState.catalogAltUnlocked : []),
      ...(Array.isArray(bookState?.catalogStereoUnlocked) ? bookState.catalogStereoUnlocked : []),
    ].map(String)),
    [bookState?.catalogAltUnlocked, bookState?.catalogStereoUnlocked],
  );
  const altCardIds = useMemo(() => {
    const set = new Set(catalogAltUnlockedSet);
    if (owned instanceof Map) {
      for (const [k, copies] of owned.entries()) if (copies > 0 && k.endsWith("-alt")) set.add(k.slice(0, -4));
    }
    return set;
  }, [catalogAltUnlockedSet, owned]);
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
      // Appending can add a row or overflow warning above the phone dock.
      // Keep its position stable and show the append verdict on the dock itself.
      if (hover.dock) return deck;
      if (deck.includes(drag.cardId)) return moveItem(deck, deck.indexOf(drag.cardId), Math.min(hover.index, deck.length - 1));
      const next = [...deck];
      next.splice(Math.min(hover.index, next.length), 0, drag.cardId);
      return next.slice(0, MAX_BOOK_CARDS + 1);
    }
    return deck;
  }, [deck, drag, hover]);

  // Hover previews can reflow the pocket grid before the next pointer event.
  // Drop boxes are intentionally cached during a drag, but must be invalidated
  // after that layout commit so a new row never uses the previous row's rects.
  useLayoutEffect(() => {
    const d = dragRef.current;
    if (d?.started) forgetDropBoxes(d);
  }, [drag, hover, previewDeck]);

  // The committed deck is evaluated once; drag previews re-evaluate only while hovering a target.
  const committedEval = useMemo(() => evalDeck(deck), [deck, evalDeck]);
  const deckEval = useMemo(
    () => (previewDeck === deck ? committedEval : evalDeck(previewDeck)),
    [committedEval, deck, evalDeck, previewDeck],
  );
  // Strict Left-to-Right (One-Pass DAG) pipeline — canonical v6 page cost, capacity & synergy source of truth.
  const evalPipeline = useCallback(
    (d, baseSlotsOverride = null) =>
      evaluateBookPipeline({
        deck: d,
        basePages: baseSlotsOverride ?? evalDeck(d).baseSlots,
        cardExp: bookState?.cardExp || {},
        v5Affixes: book?.v5Affixes || {},
        widgets: bookState?.widgets || {},
        activeOverlays: bookState?.activeOverlays || [],
        altCardIds,
        cushionTargetId: bookState?.cushionTargetId || null,
        now,
      }),
    [altCardIds, book?.v5Affixes, bookState?.activeOverlays, bookState?.cardExp, bookState?.cushionTargetId, bookState?.widgets, evalDeck, now],
  );
  // Match the live store, including directional card effects, while previewing a draft.
  const draftBuffs = useMemo(
    () => evaluateActiveBuffs(
      { ...bookState, deck: previewDeck, v5Affixes: book?.v5Affixes ?? bookState?.v5Affixes },
      { basePages: deckEval.baseSlots, now, altCardIds, ownedCardIds, walletCoins: coins },
    ),
    [altCardIds, book?.v5Affixes, bookState, coins, deckEval.baseSlots, now, ownedCardIds, previewDeck],
  );
  const { pipeline, shopDiscountPct, altPrimaryBoost } = draftBuffs;
  const quotes = useMemo(() => {
    const items = new Map();
    for (const slot of draftBuffs.pipeline.slots) {
      const quote = quoteProduction(bookState ?? {}, slot.cardId, draftBuffs, ownedCardIds, altCardIds);
      if (quote) items.set(slot.cardId, quote);
    }
    return items;
  }, [altCardIds, bookState, draftBuffs, ownedCardIds]);
  // The card under the pointer is the one whose return the player is testing.
  const mainQuote = quotes.get(drag?.cardId) ?? quotes.values().next().value;
  function productionHint() {
    if (drag) return t("试排中 · 松手暂存，确认后生效");
    if (mainQuote?.id === "060") return t("签收时三选一 · 缺卡、咒语或金币");
    if (quotes.size > 0) return t("共 {n} 张产金卡 · 点卡看各自收益", { n: quotes.size });
    return t("点卡看各自收益");
  }
  const harvestView = useMemo(
    () => buildHarvestPreview({
      bookState,
      deck: previewDeck,
      buffEval: draftBuffs,
      cardAffixes,
      legacyEvaluation: deckEval,
      ownedCardIds,
      altCardIds,
      catalogById: byId,
      walletCoins: coins,
      now,
    }),
    [altCardIds, bookState, byId, cardAffixes, coins, deckEval, draftBuffs, now, ownedCardIds, previewDeck],
  );
  const deckCreatures = useMemo(
    () =>
      deck
        .filter((cid) => {
          const slot = pipeline.byCardId.get(cid);
          return slot?.active && hasCardTag(cid, "creature") && acceptsDirectBoost(slot.mimicCardId || cid);
        })
        .map((cid) => ({ id: cid, name: byId.get(cid)?.name || cid })),
    [byId, deck, pipeline],
  );
  const pageLayout = useMemo(
    () => ({
      capacity: pipeline.totalCapacity,
      basePages: deckEval.baseSlots,
      pagesUsed: pipeline.usedPages,
      requiredPages: pipeline.requiredPages,
      overCapacity: pipeline.overCapacity,
    }),
    [deckEval.baseSlots, pipeline.overCapacity, pipeline.requiredPages, pipeline.totalCapacity, pipeline.usedPages],
  );

  const vaultById = useMemo(() => new Map((harvestView.vaults || []).map((v) => [v.cardId, v])), [harvestView.vaults]);
  // Server growth views (session.adventure.growth) back up the local ones when the session has no cardExp.
  const advGrowth = useMemo(
    () => new Map((Array.isArray(adventure?.growth) ? adventure.growth : []).map((g) => [String(g.cardId), g])),
    [adventure?.growth],
  );

  /* ---------- 014 断缘剪影板 (from the committed deck, so a drag preview never reflows the page) ---------- */
  const severView = useMemo(() => {
    const fallback = committedEval.sever || adventure?.sever || { active: false, slots: 0, level: 1, exp: 0, nextExp: null, cards: [] };
    if (Number(bookState?.schemaVersion) < 6) return fallback;
    const active = Boolean(adventure?.sever?.active || committedEval.sever?.active);
    const exp014 = Math.max(0, Math.floor(Number(bookState?.cardExp?.["014"]) || 0));
    const lv014 = computeCardLevelById("014", exp014);
    const spec014 = getCardGrowthSpec("014");
    const baseSlots014 = Math.round(resolveCardLevelValue("014", lv014.level, 2));
    const slots014 = active ? Math.max(Number(adventure?.sever?.slots) || 0, Number(committedEval.sever?.slots) || 0, baseSlots014) : 0;
    return {
      ...fallback,
      active,
      slots: slots014,
      level: lv014.level,
      exp: lv014.exp,
      nextExp: lv014.nextExp,
      stepCopies: lv014.stepCopies,
      stepNeed: lv014.stepNeed,
      progress: lv014.progress,
      thresholds: spec014.thresholds,
      slotCounts: spec014.values,
      cards: Array.isArray(bookState?.severed) ? bookState.severed.slice(0, slots014) : (fallback.cards || []),
    };
  }, [adventure?.sever, bookState?.cardExp, bookState?.schemaVersion, bookState?.severed, committedEval.sever]);
  const severOn = Boolean(severView.active);
  const severSlots = Math.max(1, Number(severView.slots) || 1);
  const baseSeverCards = useMemo(() => {
    const src = Number(bookState?.schemaVersion) >= 6
      ? severView.cards
      : Array.isArray(bookState?.severed) ? committedEval.sever?.cards : adventure?.sever?.cards ?? committedEval.sever?.cards;
    return (Array.isArray(src) ? src : []).map(String);
  }, [adventure?.sever?.cards, bookState?.schemaVersion, bookState?.severed, committedEval.sever?.cards, severView.cards]);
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
        altPrimaryBoost,
        affixStacks: bookState?.affixStacks || {},
        gmUnlocked: bookState?.gmUnlocked || [],
        catalogUnlocked: bookState?.catalogUnlocked || [],
        catalogAltUnlocked: bookState?.catalogAltUnlocked || [],
        consumables: bookState?.consumables || {},
        widgets: bookState?.widgets || {},
      }),
    [altPrimaryBoost, bookState?.affixStacks, bookState?.cardExp, bookState?.catalogAltUnlocked, bookState?.catalogUnlocked, bookState?.consumables, bookState?.gmUnlocked, bookState?.widgets, cardAffixes, cards, deck, owned, v5Affixes],
  );
  const entryById = useMemo(() => new Map(entries.map((e) => [e.id, e])), [entries]);
  const gmTargets = useMemo(() => {
    const excluded = new Set((Array.isArray(bookState?.gmExcludedIds) ? bookState.gmExcludedIds : []).map(String));
    // Ask the existing travel roster for all previously encountered real NPCs,
    // then remove the GM blacklist only for display so an excluded target can
    // be selected again and restored.
    const rosterBook = { ...(bookState || {}), gmExcludedIds: [] };
    const knownOpponents = buildTravelRoster(rosterBook, "1005")
      .filter((entry) => entry?.kind === "battle" && entry?.npcId)
      .map((entry) => ({
        id: String(entry.npcId),
        name: entry.name || entry.npcId,
        subtitle: entry.subtitle || "",
        excluded: excluded.has(String(entry.npcId)),
      }));
    const opponentsById = new Map(knownOpponents.map((entry) => [entry.id, entry]));
    // A legacy/random activation may have excluded a valid NPC before it was
    // recorded in the travel roster. Keep that target visible for revocation.
    for (const id of excluded) {
      const npc = NPCS[id];
      if (!npc || opponentsById.has(id)) continue;
      opponentsById.set(id, {
        id,
        name: npc.name || id,
        subtitle: npc.title || "",
        excluded: true,
      });
    }
    const opponents = [...opponentsById.values()];
    const affixCards = entries
      .filter((entry) => entry.owned && entry.deckCard && entry.v5Unlocked?.length > 0)
      .map((entry) => ({
        id: entry.id,
        card: entry.card,
        name: entry.card?.name || entry.id,
        variant: entry.alt > 0 ? "alt" : "normal",
        affixSummary: entry.v5Unlocked.map((affix) => affix.short).join(" · "),
      }));
    const fullArtCards = cards
      .filter((card) => card.type !== "gm" && Number(owned?.get(`${card.id}-alt`) || 0) > 0)
      .map((card) => ({
        id: String(card.id),
        card,
        name: card.name,
      }));
    return { opponents, affixCards, fullArtCards };
  }, [bookState, cards, entries, owned]);
  const growthOf = useCallback(
    (slot) => {
      const v6Growth = entryById.get(String(slot?.cardId || ""))?.growth;
      if (Number(bookState?.schemaVersion) >= 6 && v6Growth) return v6Growth;
      if (!slot?.growth) return v6Growth || null;
      if (bookState?.cardExp) return slot.growth;
      return advGrowth.get(slot.cardId) || slot.growth;
    },
    [advGrowth, bookState?.cardExp, bookState?.schemaVersion, entryById],
  );
  const unreadBookCardIds = useMemo(
    () => new Set((Array.isArray(guideNewCardIds) ? guideNewCardIds : []).map(String)),
    [guideNewCardIds],
  );
  const tabStats = useMemo(() => binderTabStats(entries), [entries]);
  const visible = useMemo(() => filterBinderEntries(entries, filters, { translate: tx }), [entries, filters, tx]);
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

  // Warm a small, low-priority window around the visible page. The work is
  // bounded and cancelled before queued URLs are issued when a page/filter
  // changes; already-issued URLs stay shared so a visible CardImage cannot be
  // cancelled out from under itself.
  useEffect(() => {
    const connection = typeof navigator !== "undefined" ? navigator.connection : null;
    if (connection?.saveData) return undefined;
    const constrained = mobile || prefersLightRendering() || /^(slow-2g|2g)$/.test(connection?.effectiveType);
    const offsets = constrained ? [1, -1] : [1, -1, 2];
    const limit = mobile
      ? BOOK_PREVIEW_MOBILE_LIMIT
      : constrained
        ? BOOK_PREVIEW_CONSTRAINED_LIMIT
        : BOOK_PREVIEW_DESKTOP_LIMIT;
    const controller = typeof AbortController === "function" ? new AbortController() : null;
    const t = setTimeout(() => {
      const urls = [];
      const seen = new Set();
      for (const offset of offsets) {
        for (const e of pages[safePage + offset] || []) {
          if (!e.discovered) continue;
          const url = thumbURL(e.card.id, e.variant);
          if (!seen.has(url)) {
            seen.add(url);
            urls.push(url);
          }
          if (urls.length >= limit) break;
        }
        if (urls.length >= limit) break;
      }
      if (urls.length > 0) {
        void warmCardPreviews(urls, {
          priority: "low",
          limit,
          concurrency: constrained ? 1 : 2,
          retainLimit: mobile ? 12 : constrained ? 16 : undefined,
          signal: controller?.signal,
        }).catch(() => {});
      }
    }, constrained ? 420 : 260);
    return () => {
      clearTimeout(t);
      controller?.abort();
    };
  }, [mobile, pages, safePage]);

  const setFilter = useCallback((key, value) => {
    playClick();
    setFilters((f) => ({ ...f, [key]: f[key] === value && key !== "tab" && key !== "status" && key !== "sort" ? null : value }));
  }, []);
  const extraFilterCount = (filters.rank ? 1 : 0) + (filters.affix ? 1 : 0) + (filters.sort !== "number" ? 1 : 0);
  const filtersActive =
    filters.status !== "all" || filters.rank || filters.affix || filters.query.trim() || filters.sort !== "number";
  const resetFilters = useCallback(() => {
    playClick();
    setFilters((f) => ({ ...DEFAULT_FILTERS, tab: f.tab }));
    setSearchOpen(false);
  }, []);

  /* ---------- Summon choreography ---------- */
  useEffect(() => {
    stopSummon.current = playBookSummon();
    if (reduced) return stopSummon.current;
    const T = phaseTimers.current;
    T.push(setTimeout(() => {
      setPhase("materialize");
      playBookMaterialize();
    }, 420));
    T.push(
      setTimeout(() => {
        setPhase("opening");
        playBookOpen();
      }, 1080),
    );
    T.push(setTimeout(() => setPhase("open"), 1820));
    return () => {
      stopSummon.current?.();
      T.forEach(clearTimeout);
      phaseTimers.current = [];
    };
  }, [reduced]);

  const skipSummon = useCallback(() => {
    if (phase === "open" || phase === "closing") return;
    stopSummon.current?.();
    phaseTimers.current.forEach(clearTimeout);
    phaseTimers.current = [];
    if (phase === "summon" || phase === "materialize") playBookOpen();
    setPhase("open");
  }, [phase]);

  const performClose = useCallback(() => {
    if (phase === "closing") return;
    stopSummon.current?.();
    phaseTimers.current.forEach(clearTimeout);
    playBookClose();
    setSelected(null);
    const target = leaveTargetRef.current;
    leaveTargetRef.current = null;
    const leave = () => {
      if (target) window.location.hash = target;
      else onClose?.();
    };
    if (reduced) {
      leave();
      return;
    }
    setPhase("closing");
    phaseTimers.current = [setTimeout(leave, 560)];
  }, [onClose, phase, reduced]);

  const close = useCallback(() => {
    if (phase === "closing") return;
    if (isDraftDirty) {
      leaveTargetRef.current = null;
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
      if (document.querySelector("dialog[open]")) return;
      const activeEl = document.activeElement;
      if (e.key === "Escape") {
        if (dragRef.current) return;
        if (activeEl?.closest?.("input, textarea, select")) return;
        if (phase !== "open") skipSummon();
        else if (selected) setSelected(null);
        else close();
      } else if (phase !== "open" && (e.key === " " || e.key === "Enter")) {
        skipSummon();
      } else if (phase === "open" && (e.key === "ArrowRight" || e.key === "ArrowLeft" || e.key === "PageDown" || e.key === "PageUp")) {
        if (activeEl?.closest?.("input, textarea, select, [data-flip], .gb-inspector")) return;
        e.preventDefault();
        turnPage(e.key === "ArrowRight" || e.key === "PageDown" ? 1 : -1);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [close, inspecting, phase, selected, skipSummon, turnPage]);

  useEffect(() => acquireScrollLock(), []);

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
    async ({ closeAfter = false, activatePreset = currentDraftPresetId === activePresetId } = {}) => {
      if (savingDraft) return false;
      if (pipeline.overCapacity) {
        reject(t("页数不够：需要 {req} 页，当前只有 {cap} 页", { req: fmtNum(pipeline.requiredPages), cap: fmtNum(pipeline.totalCapacity) }));
        return false;
      }
      setSavingDraft(true);
      try {
        await onSaveDeck?.(deck, {
          presetId: currentDraftPresetId,
          presetName: presets[currentDraftPresetId]?.name,
          enforceCooldown: false,
          activatePreset,
        });
        dirtyRef.current = false; // saved: the navigation that follows must pass the guard
        if (activatePreset) {
          setDraftDeck(null);
          setDraftPresetId(null);
          setDraftBaselineDeck(null);
        } else {
          // Keep the inactive preset open after an edit-only save. The main
          // deck remains rendered from serverDeck, while this local draft is
          // the saved configuration the player is still inspecting.
          const savedDeck = [...deck];
          setDraftPresetId(currentDraftPresetId);
          setDraftDeck(savedDeck);
          setDraftBaselineDeck(savedDeck);
        }
        setUnclaimedModalOpen(false);
        setLeaveInterceptOpen(false);
        setPendingDraftAction("confirm");
        say(activatePreset ? t("出战页已生效") : t("配置已保存，主卡组未切换"), "info");
        if (closeAfter) performClose();
        return true;
      } catch (e) {
        say(e?.message ? tx(e.message) : t("没保存成功，稍后再试。"), "warn");
        return false;
      } finally {
        setSavingDraft(false);
      }
    },
    [activePresetId, currentDraftPresetId, deck, onSaveDeck, performClose, pipeline.overCapacity, pipeline.requiredPages, pipeline.totalCapacity, presets, reject, savingDraft, say, t, tx],
  );

  const requestConfirmDraft = useCallback(() => {
    if (!isDraftDirty) return;
    if (pipeline.overCapacity) {
      reject(t("页数不够：需要 {req} 页，当前只有 {cap} 页", { req: fmtNum(pipeline.requiredPages), cap: fmtNum(pipeline.totalCapacity) }));
      return;
    }
    const activatePreset = currentDraftPresetId === activePresetId;
    if (activatePreset && draftDiff.hasUnclaimedLoss) {
      setPendingDraftAction("confirm");
      setUnclaimedModalOpen(true);
      return;
    }
    void executeSaveDraft({ closeAfter: false, activatePreset });
  }, [activePresetId, currentDraftPresetId, draftDiff.hasUnclaimedLoss, executeSaveDraft, isDraftDirty, pipeline.overCapacity, pipeline.requiredPages, pipeline.totalCapacity, reject, t]);

  const requestSetPrimaryPreset = useCallback(() => {
    if (currentDraftPresetId === activePresetId) return;
    if (pipeline.overCapacity) {
      reject(t("页数不够：需要 {req} 页，当前只有 {cap} 页", { req: fmtNum(pipeline.requiredPages), cap: fmtNum(pipeline.totalCapacity) }));
      return;
    }
    setPendingDraftAction("activate");
    if (activationDiff.hasUnclaimedLoss) {
      setUnclaimedModalOpen(true);
      return;
    }
    void executeSaveDraft({ closeAfter: false, activatePreset: true });
  }, [activationDiff.hasUnclaimedLoss, activePresetId, currentDraftPresetId, executeSaveDraft, pipeline.overCapacity, pipeline.requiredPages, pipeline.totalCapacity, reject, t]);

  const markDuelPreset = useCallback(
    async (presetId) => {
      if (isDraftDirty) {
        say(t("请先保存这套配置，再标记对战"), "warn");
        return;
      }
      if (typeof onSetDuelPreset !== "function") return;
      try {
        await onSetDuelPreset(presetId);
        say(t("已标记为对战配置"), "info");
      } catch (e) {
        say(e?.message ? tx(e.message) : t("对战标记没保存成功，稍后再试。"), "warn");
      }
    },
    [isDraftDirty, onSetDuelPreset, say, t, tx],
  );

  const discardDraft = useCallback(() => {
    dirtyRef.current = false;
    setDraftDeck(null);
    setDraftPresetId(null);
    setDraftBaselineDeck(null);
    setPendingDraftAction("confirm");
    setUnclaimedModalOpen(false);
    setLeaveInterceptOpen(false);
  }, []);

  const selectPresetTab = useCallback(
    (nextPresetId) => {
      const targetPreset = presets[nextPresetId];
      if (!targetPreset) return;
      if (isDraftDirty) {
        say(t("当前配置有改动，请先保存或撤销"), "warn");
        return;
      }
      const nextDeck = [...targetPreset.deck];
      setDraftPresetId(nextPresetId);
      setDraftDeck(nextDeck);
      setDraftBaselineDeck(nextDeck);
    },
    [isDraftDirty, presets, say, t],
  );

  const commitDeck = useCallback(
    (next, { sound = "drop", slot = 0, immediate = false, note = null } = {}) => {
      if (next.length > MAX_BOOK_CARDS) {
        reject(t("出战页已达 {max} 张上限，请先取出其他卡牌", { max: MAX_BOOK_CARDS }));
        return false;
      }
      const nextPipe = evalPipeline(next);
      const curPipe = evalPipeline(deck, committedEval.baseSlots);
      if (nextPipe.overCapacity && !(curPipe.overCapacity && next.length <= deck.length)) {
        reject(t("页数不够：需要 {req} 页，当前只有 {cap} 页", { req: fmtNum(nextPipe.requiredPages), cap: fmtNum(nextPipe.totalCapacity) }));
        return false;
      }
      const reachedCap = next.length === MAX_BOOK_CARDS && deck.length < MAX_BOOK_CARDS;
      if (reachedCap) {
        say(
          note
            ? t("{note} · 出战卡数已达 {max} 张上限", { note, max: MAX_BOOK_CARDS })
            : t("出战卡数已达 {max} 张上限", { max: MAX_BOOK_CARDS }),
          "warn",
        );
      } else if (note) {
        say(note);
      }
      if (sound === "drop") playCardDrop(slot);
      else if (sound === "remove") playCardRemove();

      // Onboarding tutorial: placing the currently guided card commits seamlessly (no draft trap).
      const activeGuidedPlacementId =
        tutorialStage === "place_022" || (tutorialStage === "done" && tutorialStep === "place")
          ? STARTER_CARD_ID
          : tutorialStage === "place_bubble"
            ? "585"
            : tutorialStage === "place_dragon"
              ? "051"
              : tutorialStage === "place_marimo"
                ? "673"
                : null;
      const isGuidedCommit = Boolean(activeGuidedPlacementId && next.includes(activeGuidedPlacementId) && !serverDeck.includes(activeGuidedPlacementId));
      if (immediate || isGuidedCommit || (tutorialStep === "place" && serverDeck.length === 0 && next.includes(STARTER_CARD_ID))) {
        if (activeGuidedPlacementId === "673" && isGuidedCommit) {
          marimoGraduatedRef.current = true;
        }
        const seq = ++saveSeq.current;
        setOptimisticDeck(next);
        setDraftDeck(null);
        saveChain.current = saveChain.current
          .catch(() => {})
          .then(() => onSaveDeck?.(next, {
            presetId: currentDraftPresetId,
            enforceCooldown: false,
            activatePreset: true,
          }))
          .catch((e) => {
            say(e?.message ? tx(e.message) : t("保存失败，已恢复。"), "warn");
            if (seq === saveSeq.current) setOptimisticDeck(null);
          })
          .finally(() => {
            if (seq === saveSeq.current) setOptimisticDeck(null);
          });
        return true;
      }

      // Normal Book! editing stays in local draft until player clicks 【确认生效】
      setDraftDeck(next);
      return true;
    },
    [committedEval.baseSlots, currentDraftPresetId, deck, evalPipeline, onSaveDeck, reject, say, serverDeck, t, tutorialStage, tutorialStep, tx],
  );

  const handleBindCushion = useCallback(
    (targetId) => {
      if (typeof onBindCushion !== "function") return;
      if (isDraftDirty && (!serverDeck.includes("030") || (targetId && !serverDeck.includes(targetId)))) {
        say(t("请先点击底部「确认生效」保存出战页，再绑定愿望软垫"), "warn");
        return;
      }
      onBindCushion(targetId);
    },
    [isDraftDirty, onBindCushion, say, serverDeck, t],
  );

  const addCard = useCallback(
    (cardId) => {
      if (deck.includes(cardId)) return;
      const e = entryById.get(cardId);
      if (!e?.deckCard) {
        reject(t("这张卡不能放入出战页"));
        return;
      }
      commitDeck([...deck, cardId], {
        slot: deck.length,
        note: t("{name} 放入第 {slot} 格", { name: e.card?.name || cardId, slot: deck.length + 1 }),
      });
    },
    [commitDeck, deck, entryById, reject, t],
  );
  const removeCard = useCallback(
    (cardId) =>
      commitDeck(deck.filter((id) => id !== cardId), {
        sound: "remove",
        note: t("{name} 已取出", { name: byId.get(cardId)?.name || cardId }),
      }),
    [byId, commitDeck, deck, t],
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
        reject(e?.message ? tx(e.message) : t("切换失败。"));
      } finally {
        setAffixBusy(false);
      }
    },
    [affixBusy, onUpdateCardAffix, reject, t, tx],
  );

  /* ---------- 014: cut / restore (one request at a time, optimistic) ---------- */
  const toggleSever = useCallback(
    async (cardId, on) => {
      if (!onSever || severPending?.busy) return;
      const id = String(cardId);
      if (on) {
        if (!isSeverable(entryById.get(id))) {
          reject(t("只有已收录的常规指定卡能剪。"));
          return;
        }
        if (severCards.includes(id)) return;
        if (severCards.length >= severSlots) {
          reject(t("剪位已满：先复原一张。"));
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
        reject(e?.message ? tx(e.message) : t(on ? "没剪成，稍后再试。" : "没复原成，稍后再试。"));
      }
    },
    [entryById, onSever, reject, severCards, severPending?.busy, severSlots, t, tx],
  );

  /* ---------- Selection ---------- */
  const selectCard = useCallback((cardId, el) => {
    const r = el?.getBoundingClientRect?.();
    setSelected((cur) =>
      cur?.id === cardId && !mobile ? null : { id: cardId, anchor: r ? { left: r.left, top: r.top, right: r.right, width: r.width, height: r.height } : null },
    );
  }, [mobile]);
  const readNewBookCard = useCallback(
    (cardId) => {
      const id = String(cardId);
      if (unreadBookCardIds.has(id)) onReadNewBookCard?.(id);
    },
    [onReadNewBookCard, unreadBookCardIds],
  );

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
    // Phone: the sticky 出战 dock takes a binder card from anywhere on the page
    // (appended to the next free pocket) — no need to scroll back to the tray.
    const dockEl = dockRef.current;
    if (dockEl && d?.source === "binder" && d.deckCard) {
      const db = d.dockBox || (d.dockBox = dockEl.getBoundingClientRect());
      if (db.height > 0 && x >= db.left && x <= db.right && y >= db.top - 12 && y <= db.bottom + 16) {
        return { zone: "pocket", index: Number.MAX_SAFE_INTEGER, dock: true };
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
    // Touch: the card floats above the finger (never hidden under it), but
    // never off the top of the screen.
    const top = d.touch ? Math.max(6, y - d.offY) : y - d.offY;
    el.style.transform = `translate3d(${x - d.offX}px, ${top}px, 0) rotate(${d.tilt.toFixed(2)}deg) scale(1.08)`;
  }, []);

  const startDrag = useCallback(() => {
    const d = dragRef.current;
    if (!d || d.started || d.cancelled) return;
    d.started = true;
    d.el?.classList.remove("is-pressing");
    forgetDropBoxes(d);
    playCardPickup();
    setSelected(null);
    setDrag({ cardId: d.cardId, source: d.source, fromIndex: d.fromIndex, severable: Boolean(d.severable) });
    const startHover = d.source === "pocket" ? { zone: "pocket", index: d.fromIndex } : d.source === "sever" ? { zone: "sever", index: -1 } : null;
    setHover(startHover);
    d.lastHit = startHover;
    d.hoverKey = d.source === "pocket" ? `p${d.fromIndex}` : d.source === "sever" ? "s-1" : "";
    navigator.vibrate?.(8);
    // Phone: the page scrolls as one sheet, so a card held near the top or
    // bottom edge carries the page along (the battle page may be off screen).
    // Resting on the sticky 出战 dock never scrolls: that is a drop target.
    const tick = () => {
      if (dragRef.current !== d) return;
      const refreshHit = () => {
        forgetDropBoxes(d);
        const hit = hitTest(d.x, d.y);
        const key = hitKey(hit);
        d.lastHit = hit;
        if (key !== d.hoverKey) {
          d.hoverKey = key;
          setHover(hit);
        }
      };
      let scrolled = false;
      const stage = stageRef.current;
      if (stage && stage.scrollHeight > stage.clientHeight + 2 && !d.lastHit?.dock) {
        const r = stage.getBoundingClientRect();
        let top = r.top + 84;
        const dock = d.source === "binder" ? dockRef.current?.getBoundingClientRect() : null;
        // With the dock pinned at the top, only a finger lifted above it (over the HUD) scrolls up.
        if (dock && dock.height > 0 && dock.top < top && dock.bottom > r.top) top = Math.min(top, dock.top);
        const bottom = Math.min(r.bottom, window.innerHeight) - 120;
        const v = bookEdgeScroll(d, top, bottom);
        if (v !== 0) {
          const before = stage.scrollTop;
          stage.scrollTop = before + v;
          scrolled = stage.scrollTop !== before;
        }
      }
      // Desktop keeps >3 rows in a bounded tray. Carrying a card near that
      // tray's edge scrolls its own grid so the later pockets remain droppable.
      const pockets = pocketsRef.current;
      if (pockets && pockets.scrollHeight > pockets.clientHeight + 2 && !d.lastHit?.dock) {
        const r = pockets.getBoundingClientRect();
        if (d.y >= r.top && d.y <= r.bottom) {
          const edge = Math.min(72, Math.max(32, r.height * 0.22));
          let v = 0;
          if (d.y < r.top + edge) v = -Math.min(18, Math.ceil((r.top + edge - d.y) / 4) + 1);
          else if (d.y > r.bottom - edge) v = Math.min(18, Math.ceil((d.y - (r.bottom - edge)) / 4) + 1);
          if (v !== 0) {
            const before = pockets.scrollTop;
            pockets.scrollTop = before + v;
            scrolled = scrolled || pockets.scrollTop !== before;
          }
        }
      }
      if (scrolled) refreshHit();
      d.raf = requestAnimationFrame(tick);
    };
    d.raf = requestAnimationFrame(tick);
  }, [hitTest]);

  // A frame requested from startDrag may run before React mounts the portal.
  // Use the latest client coordinates once the ref is attached, before paint.
  useLayoutEffect(() => {
    const d = dragRef.current;
    if (drag && d?.started) moveGhost(d.x, d.y);
  }, [drag, moveGhost]);

  const endDrag = useCallback(
    (commit) => {
      const d = dragRef.current;
      dragRef.current = null;
      window.removeEventListener("pointermove", d?.onMove);
      window.removeEventListener("pointerup", d?.onUp);
      window.removeEventListener("pointercancel", d?.onCancel);
      window.removeEventListener("pointerdown", d?.onPointerDown, true);
      window.removeEventListener("touchmove", d?.onTouchMove);
      window.removeEventListener("touchstart", d?.onTouchStart, true);
      clearTimeout(d?.pressTimer);
      if (d?.raf) cancelAnimationFrame(d.raf);
      if (!d) return;
      d.el?.classList.remove("is-pressing");
      if (!d.started) {
        if (commit && !d.cancelled && d.source !== "sever") {
          // A tap: open the index card for this sleeve
          playClick();
          if (d.unknown) {
            playLockedTap();
            say(unknownHint(d.cardId, d.number));
          } else {
            readNewBookCard(d.cardId);
            selectCard(d.cardId, d.el);
          }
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
        if (target.dock && deck.includes(d.cardId)) {
          playCardDrop(deck.indexOf(d.cardId));
          say(t("{name} 已在出战页第 {slot} 格", { name: byId.get(d.cardId)?.name || d.cardId, slot: deck.indexOf(d.cardId) + 1 }));
        } else if (deck.includes(d.cardId)) {
          const to = Math.min(target.index, deck.length - 1);
          commitDeck(moveItem(deck, deck.indexOf(d.cardId), to), { slot: to });
        } else {
          const next = [...deck];
          const at = Math.min(target.index, next.length);
          next.splice(at, 0, d.cardId);
          commitDeck(next, {
            slot: at,
            note: t("{name} 放入第 {slot} 格", { name: byId.get(d.cardId)?.name || d.cardId, slot: at + 1 }),
          });
        }
      }
    },
    [byId, commitDeck, deck, readNewBookCard, removeCard, say, selectCard, t, toggleSever],
  );

  const beginPointer = useCallback(
    (e, cardId, source, fromIndex = -1, opts = {}) => {
      if (phase !== "open" || e.button > 0 || e.isPrimary === false || dragRef.current) return;
      if (pagerRef.current?.busy?.()) return;
      const el = e.currentTarget;
      const rect = el.getBoundingClientRect();
      const draggable = opts.draggable !== false;
      const touch = e.pointerType !== "mouse";
      const touchScrollSource = touch && isLongPressDragSource(source);
      const touchLongPress = touchScrollSource && draggable;
      const stage = stageRef.current;
      // Touch: the ghost rides above the finger so the drop target stays visible.
      const ghostW = mobile ? GHOST_W.mobile : GHOST_W.desktop;
      const d = {
        cardId,
        source,
        fromIndex,
        el,
        unknown: Boolean(opts.unknown),
        number: opts.number,
        severable: Boolean(opts.severable),
        deckCard: opts.deckCard !== false,
        startX: e.clientX,
        startY: e.clientY,
        pointerId: e.pointerId,
        pointerType: e.pointerType,
        startScrollLeft: stage?.scrollLeft ?? 0,
        startScrollTop: stage?.scrollTop ?? 0,
        x: e.clientX,
        y: e.clientY,
        offX: touch ? ghostW / 2 : Math.min(rect.width, 92) / 2,
        offY: touch ? ghostW * CARD_RATIO * 0.86 : Math.min(rect.height, 128) / 2,
        started: false,
        cancelled: false,
        touch,
        lastHit: null,
      };
      dragRef.current = d;
      d.onMove = (ev) => {
        if (isForeignPointer(ev.pointerId, d.pointerId) || ev.isPrimary === false) {
          d.cancelled = true;
          endDrag(false);
          return;
        }
        d.x = ev.clientX;
        d.y = ev.clientY;
        if (!d.started) {
          const currentStage = stageRef.current;
          const pressCancelled = touchScrollSource && touchPressShouldCancel({
            startX: d.startX,
            startY: d.startY,
            x: ev.clientX,
            y: ev.clientY,
            scrollDeltaX: (currentStage?.scrollLeft ?? d.startScrollLeft) - d.startScrollLeft,
            scrollDeltaY: (currentStage?.scrollTop ?? d.startScrollTop) - d.startScrollTop,
            multiTouch: ev.isPrimary === false,
          });
          if (pressCancelled) {
            d.cancelled = true;
            endDrag(false);
            return;
          }
          const dist = Math.hypot(ev.clientX - d.startX, ev.clientY - d.startY);
          if (!draggable || touchScrollSource) {
            if (dist > BOOK_TOUCH_MOVE_TOLERANCE) {
              d.cancelled = true;
              endDrag(false); // let the page swipe / scroll take it
            }
            return;
          }
          if (dist > 6) startDrag();
          return;
        }
        ev.preventDefault?.();
        moveGhost(ev.clientX, ev.clientY);
        const hit = hitTest(ev.clientX, ev.clientY);
        const key = hitKey(hit);
        d.lastHit = hit;
        if (key !== d.hoverKey) {
          d.hoverKey = key;
          setHover(hit);
          if (hit) playCardHoverSlot();
        }
      };
      d.onUp = (ev) => {
        if (isForeignPointer(ev?.pointerId, d.pointerId)) return;
        endDrag(true);
      };
      d.onCancel = (ev) => {
        if (isForeignPointer(ev?.pointerId, d.pointerId)) return;
        d.cancelled = true;
        endDrag(false);
      };
      d.onPointerDown = (ev) => {
        if (!isForeignPointer(ev?.pointerId, d.pointerId) && ev?.isPrimary !== false) return;
        d.cancelled = true;
        endDrag(false);
      };
      // Touch drag sources are touch-action: pan-y so the page still scrolls.
      // Once a long-press has lifted the card, cancel the touchmove so the
      // browser never turns the drag into a scroll (which fires pointercancel
      // and drops the card — the "sometimes it won't drag" bug when dragging
      // upwards).
      d.onTouchMove = (ev) => {
        if (ev.touches?.length > 1) {
          d.cancelled = true;
          endDrag(false);
          return;
        }
        if (!d.started && touchScrollSource) {
          const point = ev.touches?.[0];
          const currentStage = stageRef.current;
          if (point && touchPressShouldCancel({
            startX: d.startX,
            startY: d.startY,
            x: point.clientX,
            y: point.clientY,
            scrollDeltaX: (currentStage?.scrollLeft ?? d.startScrollLeft) - d.startScrollLeft,
            scrollDeltaY: (currentStage?.scrollTop ?? d.startScrollTop) - d.startScrollTop,
          })) {
            d.cancelled = true;
            endDrag(false);
            return;
          }
        }
        if (d.started && ev.cancelable) ev.preventDefault();
      };
      d.onTouchStart = (ev) => {
        if (ev.touches?.length > 1) {
          d.cancelled = true;
          endDrag(false);
        }
      };
      if (touchLongPress) {
        // Visible "hold to lift" cue: the sleeve sinks while the timer runs.
        el.classList.add("is-pressing");
        d.pressTimer = setTimeout(() => {
          if (dragRef.current === d && !d.started && !d.cancelled) startDrag();
        }, BOOK_TOUCH_LIFT_MS);
      }
      window.addEventListener("pointermove", d.onMove, { passive: false });
      window.addEventListener("pointerup", d.onUp);
      window.addEventListener("pointercancel", d.onCancel);
      if (d.touch) {
        window.addEventListener("pointerdown", d.onPointerDown, true);
        window.addEventListener("touchmove", d.onTouchMove, { passive: false });
        window.addEventListener("touchstart", d.onTouchStart, true);
      }
    },
    [endDrag, hitTest, mobile, moveGhost, phase, startDrag],
  );

  useEffect(() => () => {
    const d = dragRef.current;
    if (d) {
      window.removeEventListener("pointermove", d.onMove);
      window.removeEventListener("pointerup", d.onUp);
      window.removeEventListener("pointercancel", d.onCancel);
      window.removeEventListener("pointerdown", d.onPointerDown, true);
      window.removeEventListener("touchmove", d.onTouchMove);
      window.removeEventListener("touchstart", d.onTouchStart, true);
      clearTimeout(d.pressTimer);
      if (d.raf) cancelAnimationFrame(d.raf);
    }
  }, []);

  const onSleevePointerDown = useCallback(
    (e, item) => {
      if (!item.discovered) beginPointer(e, item.id, "binder", -1, { draggable: false, unknown: true, number: item.card.number });
      else {
        const severable = severOn && Boolean(onSever) && isSeverable(item) && !severedSet.has(item.id);
        beginPointer(e, item.id, "binder", -1, { draggable: item.deckCard || severable, severable, deckCard: Boolean(item.deckCard) });
      }
    },
    [beginPointer, onSever, severOn, severedSet],
  );
  const onSleeveKeySelect = useCallback(
    (e, item) => {
      playClick();
      readNewBookCard(item.id);
      if (!item.discovered) {
        playLockedTap();
        say(unknownHint(item.id, item.card.number));
      } else selectCard(item.id, e.currentTarget);
    },
    [readNewBookCard, say, selectCard],
  );
  const onSleeveDouble = useCallback(
    (item) => {
      if (!item.deckCard) return;
      if (item.inDeck) removeCard(item.id);
      else addCard(item.id);
    },
    [addCard, removeCard],
  );

  /* ---------- Pocket cells (v6 pipeline-backed capacity & overflow) ---------- */
  const slots = useMemo(
    () =>
      deckEval.slots.map((slot) => {
        const ps = pipeline.byCardId.get(slot.cardId);
        if (!ps) return slot;
        return {
          ...slot,
          ticket: ticketDiscount(ps),
          overflow: ps.active === false,
          pageCost: ps.pageCost,
          bonusPages: ps.bonusPages,
          free: ps.pageCost === 0,
        };
      }),
    [deckEval.slots, pipeline],
  );
  const nextUnlock = deckEval.nextUnlock;
  const cells = [];
  slots.forEach((slot) => cells.push({ type: "card", slot }));
  // Offer a temporary target at zero/half a page only when this specific
  // card can be appended. Insertion at other positions uses the live preview.
  const incomingCardId = drag?.source === "binder" && !deck.includes(drag.cardId)
    && entryById.get(drag.cardId)?.deckCard ? drag.cardId : null;
  const canAppend = useMemo(() => {
    if (!incomingCardId || deck.length >= GRID_CELLS) return false;
    return !evalPipeline([...deck, incomingCardId]).overCapacity;
  }, [deck, evalPipeline, incomingCardId]);
  useLayoutEffect(() => {
    if (!mobile && dragRef.current && incomingCardId) forgetDropBoxes(dragRef.current);
  }, [incomingCardId, mobile]);
  const appendBlocked = incomingCardId && previewDeck === deck && !canAppend;
  const guidedCardId =
    tutorialStage === "place_022" || (tutorialStage === "done" && tutorialStep === "place")
      ? STARTER_CARD_ID
      : tutorialStage === "place_bubble"
        ? "585"
        : tutorialStage === "place_dragon"
          ? "051"
          : tutorialStage === "place_marimo"
            ? "673"
            : null;
  const ownsGuidedCard = Boolean(guidedCardId && (ownedCardIds?.has?.(guidedCardId) || entryById.get(guidedCardId)?.owned));
  const tutorialPlace = Boolean(guidedCardId && ownsGuidedCard && !deck.includes(guidedCardId));
  const emptyCount = countEmptyBookPockets({
    occupiedCount: cells.length,
    emptyPages: pipeline.emptyPages,
    overCapacity: pipeline.overCapacity,
    offerDrop: (!mobile && canAppend && previewDeck === deck) || (tutorialPlace && guidedCardId === "673"),
    maxPockets: GRID_CELLS,
  });
  for (let i = 0; i < emptyCount; i += 1) cells.push({ type: "empty" });
  if (nextUnlock && pipeline.totalCapacity < BOOK_MAX_PAGES && cells.length < GRID_CELLS) cells.push({ type: "locked" });
  // Desktop keeps cards legible and gives the tray its own scroll after three rows;
  // phone overrides this to let the Book! sheet remain the single scroll owner.
  const pocketRows = Math.max(2, Math.ceil(cells.length / 4));
  while (cells.length < pocketRows * 4) cells.push({ type: "sealed" });
  const firstEmptyCell = cells.findIndex((c) => c.type === "empty");

  const orderKey = slots.map((s) => s.cardId).join(",");
  useFlip(pocketsRef, orderKey, phase === "open");

  const selectedItem = selected ? entryById.get(selected.id) : null;
  const selectedSlot = selected ? slots.find((s) => s.cardId === selected.id) : null;
  const ghostCard = drag ? byId.get(drag.cardId) : null;
  const ghostAlt = drag ? altCardIds.has(drag.cardId) : false;
  const draggingBinderIncoming = drag?.source === "binder" && hover?.zone === "pocket" && !deck.includes(drag.cardId);
  // Phone dock: armed while a battle-ready binder card is lifted, hot under the finger.
  const dockArmed = mobile && drag?.source === "binder" && Boolean(entryById.get(drag.cardId)?.deckCard);
  const dockHot = dockArmed && Boolean(hover?.dock);
  const dockHasCard = dockHot && deck.includes(drag.cardId);
  // Inserting an expensive card can displace a later card. Test the whole
  // preview in exactly the same way as commitDeck, including the card cap.
  const pageOverflow = dockHot ? !canAppend : pipeline.overCapacity;
  const dropRefusal = draggingBinderIncoming && (
    deck.length >= MAX_BOOK_CARDS ? t("已达 {max} 张上限", { max: MAX_BOOK_CARDS }) : pageOverflow ? t("页数不够") : null
  );
  const dockOver = dockHot && Boolean(dropRefusal);
  const ghostTagKind = dropRefusal
    ? "refuse"
    : dockHot && !dockHasCard
      ? "place"
      : hover?.zone === "binder" && drag?.source === "pocket"
        ? "remove"
        : hover?.zone === "sever" && drag?.source === "binder"
          ? "cut"
          : hover?.zone === "unsever"
            ? "restore"
            : null;
  const ghostTag = dropRefusal || (
    ghostTagKind === "place"
      ? t("放入出战")
      : ghostTagKind === "remove"
        ? t("取出")
        : ghostTagKind === "cut"
          ? t("剪掉")
          : ghostTagKind === "restore"
            ? t("复原")
            : null);

  /* ---------- Onboarding placement & return-to-shop guide ---------- */
  const guidedCardName = guidedCardId ? (entryById.get(guidedCardId)?.card?.name || byId.get(guidedCardId)?.name || guidedCardId) : "";
  const guidedToastInfo =
    tutorialStage === "harvest_022" || (tutorialStage === "done" && tutorialStep === "harvest")
      ? { text: t("脱拉A梦已上岗！回商店领第一份启动金"), cta: t("回商店领金币") }
      : tutorialStage === "play_bubble"
        ? { text: t("泡泡马已就位！回商店按住吹气球撒金币"), cta: t("回商店吹气球") }
        : tutorialStage === "combo_refresh"
          ? { text: t("S 卡掌上飞龙就位！回商店龙息刷新并淬成红泡"), cta: t("回商店打连招") }
          : marimoGraduatedRef.current && deck.includes("673")
            ? { text: t("0 页绿球藻免费入驻！4 卡同场生效，新手指引完成"), cta: t("回商店继续冒险") }
            : null;
  const tutorialHarvest = Boolean(guidedToastInfo);
  const activeFocusGuideId = useMemo(
    () =>
      tutorialPlace
        ? null
        : resolveBookGuideCardId({
            focusCardId,
            deckIds: deck,
            entryById,
          }),
    [deck, entryById, focusCardId, tutorialPlace],
  );
  const guideSettledFor = useRef(null);
  const guideUnfilteredFor = useRef(null);
  useEffect(() => {
    if (!tutorialPlace || !guidedCardId) {
      guideSettledFor.current = null;
      guideUnfilteredFor.current = null;
      return;
    }
    if (phase !== "open" || guideSettledFor.current === guidedCardId) return;
    const at = pages.findIndex((list) => list.some((e) => e.id === guidedCardId));
    if (at < 0) {
      if (guideUnfilteredFor.current !== guidedCardId) {
        guideUnfilteredFor.current = guidedCardId;
        setFilters({ ...DEFAULT_FILTERS, tab: "all", status: "owned" });
      }
      return;
    }
    guideSettledFor.current = guidedCardId;
    if (at !== safePage) setPageIdx(at);
  }, [guidedCardId, pages, phase, safePage, tutorialPlace]);

  // Only explicit links may change filters or pages. New cards just get a label.
  const focusGuideSettledFor = useRef(null);
  const focusGuideSwitchedFor = useRef(null);
  useEffect(() => {
    if (!activeFocusGuideId) {
      focusGuideSettledFor.current = null;
      focusGuideSwitchedFor.current = null;
      return;
    }
    if (phase !== "open" || focusGuideSettledFor.current === activeFocusGuideId) return;
    const isUnfilteredAll =
      filters.tab === "all" &&
      filters.status === "all" &&
      !filters.rank &&
      !filters.affix &&
      !filters.query.trim();
    if (isUnfilteredAll && focusGuideSwitchedFor.current !== activeFocusGuideId) {
      focusGuideSwitchedFor.current = activeFocusGuideId;
      setFilters((f) => ({ ...f, status: "owned" }));
      return;
    }
    const at = pages.findIndex((list) => list.some((e) => e.id === activeFocusGuideId));
    if (at < 0) {
      if (focusGuideSwitchedFor.current !== activeFocusGuideId) {
        focusGuideSwitchedFor.current = activeFocusGuideId;
        setFilters({ ...DEFAULT_FILTERS, tab: "all", status: "owned" });
      }
      return;
    }
    focusGuideSettledFor.current = activeFocusGuideId;
    if (at !== safePage) setPageIdx(at);
    onConsumeFocusCard?.();
  }, [activeFocusGuideId, onConsumeFocusCard, filters.affix, filters.query, filters.rank, filters.status, filters.tab, pages, phase, safePage]);

  useEffect(() => {
    if (focusCardId && deck.includes(String(focusCardId))) {
      onConsumeFocusCard?.();
    }
  }, [deck, focusCardId, onConsumeFocusCard]);

  const placeGuidedCard = useCallback(() => {
    playClick();
    if (tutorialPlace && guidedCardId) {
      addCard(guidedCardId);
    }
  }, [addCard, guidedCardId, tutorialPlace]);
  const pointToBinder = useCallback(() => {
    playClick();
    const el = binderRef.current;
    if (mobile && el) el.scrollIntoView({ behavior: reduced ? "auto" : "smooth", block: "start" });
    say(mobile ? t("点下面收藏册里的卡，再点「放入出战页」") : t("点右边收藏册里的卡，或直接拖进来"));
  }, [mobile, reduced, say, t]);
  /* ---------- Phone: sticky 出战 dock ---------- */
  // "Stuck" = pinned under the HUD (the battle page has scrolled away): the dock
  // swaps the 收藏册 heading for a live mini battle page.
  const syncDockStuck = useCallback(() => {
    const stage = stageRef.current;
    const dock = dockRef.current;
    if (!stage || !dock) return;
    // Pinned = sitting at the top of the scrollport (its natural spot is far lower).
    const stuck = stage.scrollTop > 0 && dock.getBoundingClientRect().top - stage.getBoundingClientRect().top < 10;
    setDockStuck((cur) => (cur === stuck ? cur : stuck));
  }, []);
  useLayoutEffect(() => {
    if (!mobile) setDockStuck(false);
    else syncDockStuck();
  }, [mobile, syncDockStuck]);
  const scrollToBattle = useCallback(() => {
    playClick();
    stageRef.current?.scrollTo({ top: 0, behavior: reduced ? "auto" : "smooth" });
  }, [reduced]);

  const placeStarter = useCallback(() => {
    playClick();
    addCard(STARTER_CARD_ID);
  }, [addCard]);

  /* ---------- 生效中: what the placed cards give, in player words ---------- */
  const passives = [];
  const discountPct = shopDiscountPct;
  if (discountPct > 0) passives.push({ id: "discount", tone: "leaf", text: t("卡包降价 {pct}%", { pct: discountPct }) });
  if (draftBuffs.growthExpMult > 1) passives.push({ id: "growth", tone: "leaf", text: t("开包经验 +{pct}%", { pct: fmtNum((draftBuffs.growthExpMult - 1) * 100) }) });
  if (draftBuffs.treasuryCoinMult !== 1) passives.push({
    id: "income", tone: "sun",
    text: draftBuffs.treasuryCoinMult > 1
      ? t("全队产金 +{pct}%", { pct: fmtNum((draftBuffs.treasuryCoinMult - 1) * 100) })
      : t("全队产金 ×{n}", { n: fmtNum(draftBuffs.treasuryCoinMult) }),
  });
  if (draftBuffs.widgetSpeedMult > 1) passives.push({ id: "speed", tone: "sun", text: t("全队提速 +{pct}%", { pct: fmtNum((draftBuffs.widgetSpeedMult - 1) * 100) }) });
  if (draftBuffs.altMult * draftBuffs.altBurstMult > 1) passives.push({ id: "alt", tone: "pink", text: t("异画机会 ×{n}", { n: fmtNum(draftBuffs.altMult * draftBuffs.altBurstMult) }) });
  if (draftBuffs.extraDrawChance > 0) passives.push({ id: "extra", tone: "sea", text: t("{chance} 多开一张", { chance: chanceLabel(draftBuffs.extraDrawChance) }) });
  if (draftBuffs.guaranteedExtraDraw) passives.push({ id: "guaranteed", tone: "sea", text: t("下包必多开一张") });
  if (deckEval.luckVisible) passives.push({ id: "luck", tone: "violet", text: t("看得见奇运") });
  if (deckEval.hasDice) passives.push({ id: "dice", tone: "coral", text: book?.diceStreak > 0 ? t("风险骰子 · {n} 连吉", { n: book.diceStreak }) : t("可掷风险骰子") });
  const overflowCount = slots.filter((sl) => sl.overflow).length;

  /* ---------- 断缘剪影板 inputs ---------- */
  const severCandidates = useMemo(() => {
    if (!severOn) return [];
    return entries
      .filter((e) => isSeverable(e) && !severedSet.has(e.id))
      .sort((a, b) => b.copies - a.copies || a.order - b.order)
      .map((e) => ({ id: e.id, card: e.card, copies: e.copies, variant: e.variant }));
  }, [entries, severOn, severedSet]);

  const ownerCard = useIslandOwnerCard();
  const activeTab = BINDER_TABS.find((tab) => tab.id === filters.tab) || BINDER_TABS[4];
  const showOwnerCard = activeTab.id === "gm" && bookState?.endings?.trueAt != null && onViewEndingCard &&
    filterBinderEntries([{
      id: ownerCard.id, card: ownerCard, discovered: true, hasAlt: true, tier: getRarityTier(ownerCard),
    }], filters).length > 0;
  const lockedTapSay = () => {
    playLockedTap();
    if (nextUnlock) say(t("再收录 {n} 种新卡，出战页多 1 页", { n: nextUnlock.remaining }));
  };

  /* ---------- Collection page (one leaf) ---------- */
  const renderPage = (i) => {
    const list = pages[i] || [];
    const first = list[0]?.card.number;
    const last = list[list.length - 1]?.card.number;
    const cellsOnPage = [];
    for (let k = 0; k < PER_PAGE; k += 1) {
      const item = list[k] || null;
      // A souvenir in the spare sleeve after the GM register. Keep it
      // outside entries, page totals, deck actions and the discovery count.
      if (showOwnerCard && i === 0 && k === list.length) {
        cellsOnPage.push(
          <div className="gb-cell" key={ownerCard.id}>
            <button type="button" className="gb-sleeve is-owned is-alt tier-gm" data-no-swipe=""
              aria-label={t("鉴赏「{name}」", { name: ownerCard.name })} onClick={onViewEndingCard}>
              <span className="gb-sleeve-art"><CardFace card={ownerCard} variant="alt" lite compact thumbnail /></span>
              <SleeveShine />
            </button>
            <span className="gb-foot"><b>№ ∞</b><em>{t("限定")}</em></span>
          </div>,
        );
        continue;
      }
      cellsOnPage.push(
        <BinderSleeve
          key={item ? item.key : `blank-${k}`}
          item={item}
          selected={Boolean(item && selected?.id === item.id)}
          lifted={Boolean(item && drag?.cardId === item.id)}
          guide={Boolean(item && tutorialPlace && item.id === guidedCardId)}
          unread={Boolean(item && unreadBookCardIds.has(item.id))}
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
            {t(activeTab.label)}
          </span>
          <span className="gb-cpage-range">{first ? (first === last ? `№ ${first}` : `№ ${first} – ${last}`) : ""}</span>
        </header>
        {list.length === 0 && !showOwnerCard ? (
          <div className="gb-cpage-empty">
            <GreedEmblem size={74} />
            <strong>{entries.length === 0 ? t("书页还空着") : t("这一页没有符合的卡")}</strong>
            <p>{entries.length === 0 ? t("去魔法商店撕开第一包卡牌吧") : t("换个筛选条件试试")}</p>
            {filtersActive && (
              <button type="button" className="gi-btn gi-btn--sm" onClick={resetFilters}>
                {t("重置筛选")}
              </button>
            )}
          </div>
        ) : (
          <div className="gb-sleeves" role="list" aria-label={t("第 {page} 页", { page: i + 2 })}>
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
      <CardSearchField
        entries={entries.filter((entry) => filters.tab === "all" ? entry.card.type !== "gm" : entry.card.type === filters.tab)}
        value={filters.query}
        onChange={(e) => setFilters((f) => ({ ...f, query: e.target.value }))}
        onFocus={() => setSearchOpen(true)}
        onBlur={() => setSearchOpen(false)}
        placeholder={t("卡名 / 编号 / 词条")}
        aria-label={t("搜索卡牌")}
      />
      {filters.query && (
        <button type="button" className="gb-search-x" onClick={() => setFilters((f) => ({ ...f, query: "" }))} aria-label={t("清空搜索")}>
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
          if (d.touch && !d.started) {
            // Native pan-y scrolling won the gesture. Clear the long-press
            // before it can fire after the finger stops, so a scroll never
            // turns into an accidental drag or tap.
            d.cancelled = true;
            endDrag(false);
          } else {
            forgetDropBoxes(d);
          }
        }
        if (mobile) syncDockStuck();
      }}
      onContextMenu={(e) => {
        // Long-press lifts a card on phones; never let the OS menu interrupt it.
        if (dragRef.current) e.preventDefault();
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
      {/* Gone once the book lies open: the emblem spins for ever, and its rays
          alone are a layer larger than the screen. */}
      {phase !== "open" && phase !== "closing" && (
        <div className="gb-summon" aria-hidden="true">
          <div className="gb-summon-rays" />
          <GreedEmblem size={260} spin className="gb-summon-ring" />
          <div className="gb-summon-word">BOOK!</div>
        </div>
      )}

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
          <span>{t("合上")}</span>
        </button>
        <div className="gb-brand" aria-hidden="true">
          <b>BOOK!</b>
          <small>GREED ISLAND</small>
        </div>
        <div className="gb-stats" aria-label={t("收录 {got} / {total}，全幅异画 {alt}", { got: albumStats.got, total: albumStats.total, alt: albumStats.alt })}>
          <span className="gb-stat">
            <small>{t("收录")}</small>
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
            <small>{t("异画")}</small>
            <b>{albumStats.alt}</b>
          </span>
        </div>
        {!mobile && <div className="gb-chrome-search">{searchInput}</div>}
      </header>

      {/* ======== Phone: sticky 出战 dock (heading of the binder; pins under the HUD) ======== */}
      {mobile && (
        <div
          ref={dockRef}
          className={
            "gb-mdock" +
            (dockStuck ? " is-stuck" : "") +
            (dockArmed ? " is-armed" : "") +
            (dockHot ? " is-target" : "") +
            (dockHot && (dockHasCard || dockOver) ? " is-refuse" : "")
          }
        >
          <div className="gb-mdock-head" aria-hidden={dockStuck || undefined}>
            <h3>{t("收藏册")}</h3>
            <small>{t("点卡查看 · 长按拖进出战页")}</small>
          </div>
          <button
            type="button"
            className="gb-mdock-deck"
            onClick={scrollToBattle}
            tabIndex={dockStuck ? 0 : -1}
            aria-hidden={!dockStuck || undefined}
            aria-label={t("出战页 {deck} / {max} 张，页数 {used} / {cap}。回到出战页", {
              deck: deck.length,
              max: MAX_BOOK_CARDS,
              used: fmtNum(pageLayout.pagesUsed),
              cap: pageLayout.capacity,
            })}
          >
            <span className="gb-mdock-label">
              <BookDeckGlyph size={15} />
              <b>{t("出战")}</b>
              <small>{deck.length}/{MAX_BOOK_CARDS}</small>
            </span>
            <span className="gb-mdock-thumbs" aria-hidden="true">
              {slots.map((slot) => (
                <i
                  key={slot.cardId}
                  className={
                    "gb-mdock-thumb" +
                    (draggingBinderIncoming && drag.cardId === slot.cardId ? " is-incoming" : "") +
                    (slot.overflow ? " is-overflow" : "")
                  }
                >
                  <img src={thumbURL(slot.cardId, slot.isAlt ? "alt" : "normal")} alt="" draggable={false} loading="lazy" decoding="async" />
                </i>
              ))}
              {Array.from({ length: emptyCount }, (_, i) => (
                <i key={`e${i}`} className="gb-mdock-thumb is-empty" />
              ))}
            </span>
            <span className={"gb-mdock-count" + (overflowCount > 0 ? " is-over" : "")}>
              {fmtNum(pageLayout.pagesUsed)}
              <small>/{pageLayout.capacity}</small>
            </span>
            <span className="gb-mdock-up" aria-hidden="true">
              <ChevronUp size={16} strokeWidth={2.6} />
            </span>
          </button>
          <div className="gb-mdock-drop" aria-hidden="true">
            <PocketSlotGlyph size={18} />
            <b>
              {!dockHot
                ? t("拖到这里 · 放入出战页")
                : dockHasCard
                  ? t("已在出战页")
                  : dockOver
                    ? t("{reason} · 先取出一张", { reason: dropRefusal })
                    : t("松手 · 放入第 {slot} 格", { slot: deck.length + 1 })}
            </b>
          </div>
        </div>
      )}

      {/* ======== Filter toolbar ======== */}
      <div className={"gb-toolbar" + (moreFilters ? " is-more" : "")} role="toolbar" aria-label={t("收藏筛选")}>
        <div className="gb-toolrow">
          {mobile && searchInput}
          <div className="gb-seg" role="group" aria-label={t("收录状态")}>
            {STATUS_FILTERS.map((s) => (
              <button key={s.id} type="button" aria-pressed={filters.status === s.id} onClick={() => setFilter("status", s.id)}>
                {t(s.label)}
              </button>
            ))}
          </div>
          {mobile && (
            <button
              type="button"
              className={"gb-more-btn" + (extraFilterCount > 0 ? " has-count" : "")}
              aria-expanded={moreFilters}
              onClick={() => {
                playClick();
                setMoreFilters((v) => !v);
              }}
            >
              <SieveFanGlyph size={15} />
              {t("筛选")}
              {extraFilterCount > 0 && <b>{extraFilterCount}</b>}
            </button>
          )}
        </div>
        {(!mobile || moreFilters) && (
          <div className="gb-toolrow is-extra">
            <span className="gb-tool-sep" aria-hidden="true" />
            <div className="gb-chipset" role="group" aria-label={t("稀有度")}>
              {mobile && <small className="gb-chipset-label">{t("稀有度")}</small>}
              {RANK_FILTERS.map((r) => (
                <button key={r.id} type="button" className={`gb-chip rank-${r.tone}`} aria-pressed={filters.rank === r.id} onClick={() => setFilter("rank", r.id)}>
                  <i aria-hidden="true" />
                  {r.label}
                </button>
              ))}
            </div>
            <span className="gb-tool-sep" aria-hidden="true" />
            <div className="gb-chipset" role="group" aria-label={t("卡牌用途")}>
              {mobile && <small className="gb-chipset-label">{t("用途")}</small>}
              {AFFIX_FILTERS.map((f) => (
                <button key={f.id} type="button" className="gb-chip" aria-pressed={filters.affix === f.id} onClick={() => setFilter("affix", f.id)}>
                  <KeywordGlyph kind={f.glyph} size={14} />
                  {t(f.label)}
                </button>
              ))}
            </div>
            <span className="gb-tool-sep" aria-hidden="true" />
            <div className="gb-chipset" role="group" aria-label={t("排序方式")}>
              {mobile && <small className="gb-chipset-label">{t("排序")}</small>}
              {SORTS.map((s) => (
                <button
                  key={s.id}
                  type="button"
                  className="gb-chip"
                  aria-pressed={filters.sort === s.id}
                  onClick={() => setFilter("sort", s.id)}
                >
                  {t(s.label)}
                </button>
              ))}
            </div>
            {filtersActive && (
              <button type="button" className="gb-reset" onClick={resetFilters}>
                {t("重置")}
              </button>
            )}
          </div>
        )}
      </div>
      {FILTER_HELP[filters.affix] && (
        <p className="gb-filter-help" role="note">
          {t(FILTER_HELP[filters.affix])}
        </p>
      )}

      <div className="gb-desk">
        <div className="gb-spread">
          <div className="gb-case" aria-hidden="true">
            <i className="gb-case-stack is-left" />
            <i className="gb-case-stack is-right" />
          </div>

          {/* ======== P.01 · 出战页 ======== */}
          <section ref={battleRef} className="gb-page is-left gb-battle" aria-label={t("出战页")}>
            <PageDecor side="left" tone="coral" />
            <header className="gb-battle-head">
              <div className="gb-title">
                <small>
                  BATTLE PAGE · <b>P.01</b>
                </small>
                <h2>{t("出战页")}</h2>
                <p className="gb-battle-sub">
                  {deck.length >= MAX_BOOK_CARDS
                    ? t("放进来的卡才会生效 · 已达 {max} 张上限", { max: MAX_BOOK_CARDS })
                    : t("放进来的卡才会生效 · 最多 {max} 张", { max: MAX_BOOK_CARDS })}
                </p>
              </div>
              <PageMeter layout={pageLayout} overflowCount={overflowCount} nextUnlock={nextUnlock} onLockedTap={lockedTapSay} />
            </header>

            <BookPresetBar
              presets={presets}
              activePresetId={activePresetId}
              duelPresetId={book?.duelPresetId || null}
              draftPresetId={currentDraftPresetId}
              onSelectPreset={selectPresetTab}
              onRenamePreset={onRenamePreset}
              onSetPrimaryPreset={requestSetPrimaryPreset}
              onSetDuelPreset={markDuelPreset}
            />

            {deck.length >= MAX_BOOK_CARDS && (
              <div className="gb-cap-notice" role="status">
                {t("出战卡数已达 {max} 张上限，需取出已有卡牌才能继续放入", { max: MAX_BOOK_CARDS })}
              </div>
            )}

            {tutorialPlace && phase === "open" && firstEmptyCell >= 0 && (
              <div className="gb-guide-row">
                <GuideHint
                  text={
                    guidedCardId === "673"
                      ? t("0 页免费！点击空格放入「绿球藻」")
                      : mobile
                        ? t("点亮起的「{name}」或空格放入第 {slot} 格", { name: guidedCardName, slot: firstEmptyCell + 1 })
                        : t("拖动或点击空格，将「{name}」放入第 {slot} 格", { name: guidedCardName, slot: firstEmptyCell + 1 })
                  }
                  arrow="down"
                />
              </div>
            )}

            <div className={"gb-tray" + (hover?.zone === "pocket" ? " is-target" : "") + (drag?.source === "binder" ? " is-armed" : "")}>
              <div
                ref={pocketsRef}
                key={`shake-${shake}`}
                className={
                  "gb-pockets" +
                  (shake ? " is-shake" : "") +
                  (hover?.zone === "pocket" ? " is-target" : "") +
                  (pocketRows > 3 ? " is-scrollable" : "")
                }
                style={{ "--rows": pocketRows }}
                role="list"
                aria-label={t("出战格")}
              >
                {cells.map((cell, i) => {
                  if (cell.type === "card") {
                    const { slot } = cell;
                    const isLifted = drag?.cardId === slot.cardId;
                    const incoming = draggingBinderIncoming && drag.cardId === slot.cardId;
                    const name = slot.card?.name || slot.cardId;
                    return (
                      <div key={slot.cardId} className={"gb-pcell" + (slot.overflow ? " is-overflow" : "")} data-cell={i} role="listitem">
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
                          aria-label={
                            slot.overflow
                              ? t("第 {slot} 格 · {name} · 页数不够未生效。点开查看，拖动换位", { slot: i + 1, name })
                              : t("第 {slot} 格 · {name}。点开查看，拖动换位", { slot: i + 1, name })
                          }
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
                          <em>{name}</em>
                        </span>
                      </div>
                    );
                  }
                  if (cell.type === "empty") {
                    const guideHere = tutorialPlace && i === firstEmptyCell && phase === "open";
                    const isHover = hover?.zone === "pocket" && hover.index === i;
                    return (
                      <div key={`empty-${i}`} className={"gb-pcell" + (guideHere ? " has-guide" : "")} data-cell={i} role="listitem">
                        <button
                          type="button"
                          className={guideClass(guideHere, "gb-pocket is-empty" + (isHover ? " is-hover" : ""))}
                          aria-disabled={appendBlocked || undefined}
                          onClick={tutorialPlace ? placeGuidedCard : pointToBinder}
                          aria-label={
                            appendBlocked
                              ? t("这张卡需要更多页数")
                              : tutorialPlace
                                ? t("把{name}放入第 {slot} 格", { name: guidedCardName, slot: i + 1 })
                                : t("第 {slot} 格空着 · 从收藏册选一张卡放进来", { slot: i + 1 })
                          }
                        >
                          <span className="gb-pno" aria-hidden="true">{i + 1}</span>
                          <span className="gb-empty-plate">
                            <PocketSlotGlyph size={mobile ? 22 : 26} />
                            <small>{appendBlocked ? t("页数不够") : isHover ? t("放这里") : guideHere ? t("拖入这里") : t("放卡")}</small>
                          </span>
                        </button>
                        <span className="gb-pfoot" aria-hidden="true" />
                      </div>
                    );
                  }
                  if (cell.type === "locked") {
                    const pct = nextUnlock ? Math.min(100, Math.round(((nextUnlock.uniqueCards - nextUnlock.remaining) / nextUnlock.uniqueCards) * 100)) : 0;
                    return (
                      <div key={`locked-${i}`} className="gb-pcell" data-cell={i} data-locked="" role="listitem">
                        <button
                          type="button"
                          className="gb-pocket is-locked"
                          onClick={lockedTapSay}
                          aria-label={t("再收录 {n} 种新卡，出战页多 1 页", { n: nextUnlock.remaining })}
                        >
                          <LockMark size={mobile ? 18 : 22} />
                          <b>{t("+1 页")}</b>
                          <small>
                            {t("再收")} <i>{nextUnlock.remaining}</i> {t("种")}
                          </small>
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
            </div>

            {overflowCount > 0 && (
              <p className="gb-over-note" role="status">
                {t("页数不够：有 {n} 张没生效，取出几张吧", { n: overflowCount })}
              </p>
            )}

            {deck.includes("030") && typeof onBindCushion === "function" && (
              <div className="gb-cushion">
                <small>{t("愿望软垫垫给")}</small>
                {deckCreatures.length === 0 ? (
                  <span className="gb-cushion-hint">{t("放入能受增幅的生物卡，软垫会自动托住第一张")}</span>
                ) : (
                  deckCreatures.map((cr) => {
                    const bound = pipeline.cushionTargetId === cr.id;
                    return (
                      <button
                        key={cr.id}
                        type="button"
                        className={"gb-effect" + (bound ? " is-on" : "")}
                        aria-pressed={bound}
                        onClick={() => {
                          playClick();
                          handleBindCushion(bookState?.cushionTargetId === cr.id ? null : cr.id);
                        }}
                      >
                        {cr.name}
                        {bound && bookState?.cushionTargetId !== cr.id ? t(" · 自动") : ""}
                        {bound && pipeline.cushionBonusPct > 0 ? " +" + fmtNum(pipeline.cushionBonusPct) + "%" : ""}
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

            <div className="gb-yield-row">
              <div
                className={
                  "gb-yield" +
                  (previewDeck.length === 0 ? " is-none" : " is-ready") +
                  (drag ? " is-preview" : "")
                }
                role="status"
                aria-live="polite"
              >
                <span className="gb-yield-icon" aria-hidden="true">
                  <VaultPouchGlyph size={22} />
                </span>
                <span className="gb-yield-text">
                  {previewDeck.length === 0 ? (
                    <>
                      <b>{t("Book! 当前空置")}</b>
                      <small>{t("拖入产金卡、奇蛋或对决武装，在商店与对决中实时生效")}</small>
                    </>
                  ) : (
                    <>
                      {mainQuote ? (
                        <>
                          <b>
                            {tx(byId.get(mainQuote.id)?.name || mainQuote.id)} · <Coin size="xs" /> {mainQuote.coins}
                            {t(mainQuote.id === "006" ? " / 首阶 · 每 {time}"
                              : mainQuote.id === "008" ? " / 两尾 · 每 {time}"
                              : mainQuote.id === "060" ? " / 选钱袋 · 冷却 {time}"
                              : " / 份 · 每 {time}", { time: cycleTime(mainQuote.intervalMs, t) })}
                          </b>
                          <small>{productionHint()}</small>
                        </>
                      ) : (
                        <>
                          <b>{t("已装备 {n} 张出战卡", { n: previewDeck.length })}</b>
                          <small>{t("点卡查看生效范围，确认后应用到工作台")}</small>
                        </>
                      )}
                    </>
                  )}
                </span>
              </div>
              {passives.length > 0 && (
                <div className="gb-effects" aria-label={t("生效中")}>
                  <small className="gb-effects-label">{t("生效中")}</small>
                  {passives.map((p) => (
                    <span key={p.id} className={`gb-effect tone-${p.tone}`}>
                      {p.text}
                    </span>
                  ))}
                </div>
              )}
            </div>
          </section>

          <div className="gb-spine" aria-hidden="true">
            <SpineRings count={4} className="gb-rings" />
          </div>

          {/* ======== P.02… · 收藏页 ======== */}
          <section
            ref={binderRef}
            className={"gb-page is-right gb-binder" + (hover?.zone === "binder" && drag?.source === "pocket" ? " is-drop-remove" : "")}
            aria-label={t("收藏页")}
          >
            <nav className="gb-bookmarks" aria-label={t("收藏章节")}>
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
                    title={t(tab.label)}
                    onClick={() => {
                      if (on) return;
                      playPageTurn();
                      setFilters((f) => ({ ...f, tab: tab.id }));
                    }}
                  >
                    <span className="gb-bm-label">{t(tab.short)}</span>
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
              onTurnStart={(direction) => {
                playPageTurn(direction);
                setSelected(null);
              }}
              canSwipe={() => !dragRef.current?.started}
              disabled={phase !== "open" || Boolean(drag)}
              renderPage={renderPage}
              renderBack={renderBack}
              label={t(activeTab.label)}
            />

            <div className="gb-pagebar">
              <button type="button" className="gb-turn" onClick={() => turnPage(-1)} disabled={safePage <= 0} aria-label={t("上一页")}>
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
                <small className="gb-count">{t("{n} 张", { n: visible.length })}</small>
              </div>
              <button type="button" className="gb-turn" onClick={() => turnPage(1)} disabled={safePage >= pageCount - 1} aria-label={t("下一页")}>
                <ChevronRight size={18} />
              </button>
            </div>
          </section>

        </div>
      </div>

      <BookDraftConfirmBar
        isDirty={isDraftDirty}
        editOnly={editingInactivePreset}
        diff={draftDiff}
        saving={savingDraft}
        deckCount={deck.length}
        onConfirm={requestConfirmDraft}
        onDiscard={discardDraft}
      />

      {selectedItem && !drag && phase === "open" && (
        <>
          {/* closes on pointerdown: the tap that opened the sheet still fires a click here */}
          {mobile && <div className="gb-sheet-scrim" onPointerDown={() => setSelected(null)} aria-hidden="true" />}
          <CardInspector
            item={selectedItem}
            slot={selectedSlot}
            production={quotes.get(selectedItem.id)}
            activeBadge={draftBuffs.badges.find((badge) => badge.cardId === selectedItem.id)}
            pipeline={pipeline}
            deckIndex={deck.indexOf(selectedItem.id)}
            deckLength={deck.length}
            maxCards={MAX_BOOK_CARDS}
            anchor={selected.anchor}
            sheet={mobile}
            busy={affixBusy}
            guide={Boolean(tutorialPlace && selectedItem.id === guidedCardId)}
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
            onDetail={(card, variant) => onInspectCard?.(card, variant, {
              deck,
              toggle: (cardId, include) => {
                if (include) addCard(cardId);
                else removeCard(cardId);
                setSelected(null);
              },
            })}
            onClose={() => setSelected(null)}
            deckCreatures={deckCreatures}
            cushionTargetId={bookState?.cushionTargetId || null}
            onBindCushion={typeof onBindCushion === "function" ? handleBindCushion : undefined}
            onTriggerGmToy={onTriggerGmToy}
            gmTargets={gmTargets}
            hasHiddenEgg={hasActionableHiddenEgg(selectedItem.id, {
              owned,
              ownedCardIds,
              book: bookState,
              spells: adventure?.spells,
            })}
          />
        </>
      )}

      {/* Portaled so the lifted card floats over the HUD too (the stage is its own z-index layer). */}
      {drag &&
        ghostCard &&
        createPortal(
          <div ref={ghostRef} className={`gb-ghost ${getRarityTier(ghostCard).key}`} aria-hidden="true">
            <CardFace card={ghostCard} variant={ghostAlt ? "alt" : "normal"} lite compact thumbnail />
            {ghostTag && (
              <span
                className={
                  "gb-ghost-tag" +
                  (ghostTagKind === "cut" ? " is-cut" : ghostTagKind === "restore" ? " is-restore" : ghostTagKind === "place" ? " is-place" : "")
                }
              >
                {ghostTag}
              </span>
            )}
          </div>,
          document.body,
        )}

      {guidedToastInfo && phase === "open" && !selectedItem && !drag && !isDraftDirty && (
        <div className="gb-guide-toast">
          <GuideToast text={guidedToastInfo.text} actionLabel={guidedToastInfo.cta} onAction={() => onTutorialBack?.()} />
        </div>
      )}

      {toast && (
        <div key={toast.seq} className={`gb-toast is-${toast.tone}${tutorialHarvest ? " is-low" : ""}`} role="status">
          {toast.text}
        </div>
      )}

      <BookUnclaimedConfirmModal
        open={unclaimedModalOpen}
        diff={pendingDraftAction === "activate" ? activationDiff : draftDiff}
        saving={savingDraft}
        onConfirm={() => {
          void executeSaveDraft({
            closeAfter: false,
            activatePreset: pendingDraftAction === "activate" || currentDraftPresetId === activePresetId,
          });
        }}
        onCancel={() => {
          setUnclaimedModalOpen(false);
          setPendingDraftAction("confirm");
        }}
      />

      <BookLeaveInterceptModal
        open={leaveInterceptOpen}
        diff={leaveDiff}
        saving={savingDraft}
        onConfirmAndLeave={() => {
          void executeSaveDraft({ closeAfter: true });
        }}
        onDiscardAndLeave={() => {
          discardDraft();
          performClose();
        }}
        onKeepEditing={() => {
          leaveTargetRef.current = null;
          setLeaveInterceptOpen(false);
        }}
      />
    </div>
  );
}
