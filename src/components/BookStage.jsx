import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { ArrowLeft, ArrowRight, Search, X } from "lucide-react";
import { Coin } from "./Pack";
import CardFace from "./CardFace";
import { AffixGems, AffixLine } from "./AffixLine";
import { ResonanceChip, SynergyChip } from "./AffixDetail";
import { CascadeLedger, useSettlementCascade } from "./BookCascade";
import { AffixGlyph, BookClaspGlyph, CloseBookGlyph, GreedRingGlyph, KeywordGlyph, RehearseGlyph } from "./IslandGlyphs";
import {
  MAX_BOOK_CARDS,
  MAX_BOOK_SLOTS,
  cardMaxAffixSlots,
  describeExclusiveAffix,
  describeUniversalAffix,
  evaluateBookDeck,
  getExclusiveSpec,
  isGameDeckCard,
  normalizeCardAffixEntry,
  simulateBookSettlement,
  toggleEquippedAffix,
} from "../book-engine";
import { getRarityTier } from "../utils/rarity";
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
  playResonance,
  preloadBookVoice,
} from "../utils/sound";
import "../styles/affix.css";
import "../styles/book-stage.css";

/* ============================================================================
 * BOOK! — "ブック！" The binder is summoned, flies open, and becomes the
 * battle board. It is the same physical book as 集卡册 (island spread, mint
 * sleeves, maroon spine, brass rings) — opened to a different chapter:
 *   left page  出战页 — the active row, resolved left → right
 *   right page 卡匣   — every owned card, ready to be slotted
 * ============================================================================ */

const COVER_ART = "/art/book/book-cover.webp";
const GRID_CELLS = MAX_BOOK_CARDS; // 5 × 2 sleeves are always drawn: room to grow is visible

const FILTERS = [
  { id: "all", label: "全部", glyph: "all" },
  { id: "base", label: "产出", glyph: "base" },
  { id: "mult", label: "倍率", glyph: "mult" },
  { id: "page", label: "页数", glyph: "page" },
  { id: "chain", label: "联动", glyph: "chain" },
  { id: "luck", label: "奇运", glyph: "luck" },
];

const pad2 = (n) => String(n).padStart(2, "0");

function fallbackCard(id) {
  return { id, number: id, name: id, rank: "B", type: "slot", description: "" };
}

/** Edition finish overlays + affix glyph badges for a sleeved card. */
function EditionLayers({ affixes = [] }) {
  return (
    <>
      <span className="bks-ed" aria-hidden="true" />
      {affixes.length > 0 && (
        <span className="bks-ed-badges" aria-hidden="true">
          {affixes.map((a) => (
            <i key={a.id} className={`rank-${a.rank}${a.id === "negative" ? " is-negative" : ""}`}>
              <AffixGlyph id={a.id} size={11} />
            </i>
          ))}
        </span>
      )}
    </>
  );
}

function specMatches(spec, filter, negative) {
  if (filter === "all") return true;
  if (!spec) return filter === "page" && negative;
  const has = (o, k) => Boolean(o && o[k]);
  switch (filter) {
    case "base":
      return (spec.base > 0) || has(spec, "xbase") || has(spec, "grow") || has(spec.per, "base") || has(spec.when, "base") || has(spec, "harvest");
    case "mult":
      return has(spec, "mult") || has(spec, "xmult") || has(spec.per, "mult") || has(spec.per, "xmult") || has(spec.when, "mult") || has(spec.when, "xmult") || has(spec, "random");
    case "page":
      return negative || has(spec, "pages") || has(spec, "free") || has(spec, "freeRight") || has(spec, "pageCost");
    case "chain":
      return has(spec, "retrigger") || has(spec, "copy") || has(spec, "mirror") || has(spec, "upgradeAdj") || has(spec, "upgradeAll") || has(spec, "consumeLeft") || has(spec, "wander") || has(spec, "freeRight");
    case "luck":
      return has(spec, "discount") || has(spec, "altMult") || has(spec, "luckFloor") || has(spec, "omen") || has(spec, "invite") || has(spec, "pocket") || has(spec, "passbook") || has(spec, "dice") || has(spec, "instant");
    default:
      return true;
  }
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
  const { capacity, basePages, pagesUsed, bonusSources } = layout;
  const beads = [];
  for (let i = 0; i < capacity; i += 1) {
    const bonus = i >= basePages;
    beads.push(
      <i
        key={i}
        className={"bks-bead" + (i < pagesUsed ? " is-used" : "") + (bonus ? " is-bonus" : "")}
        aria-hidden="true"
      />,
    );
  }
  return (
    <div className="bks-meter" aria-label={`已用 ${pagesUsed} / ${capacity} 页`}>
      <span className="bks-meter-label">页</span>
      <span className="bks-beads">
        {beads}
        {nextUnlock && capacity < MAX_BOOK_SLOTS && (
          <button
            type="button"
            className="bks-bead is-locked"
            onClick={onLockedTap}
            aria-label={`收录 ${nextUnlock.uniqueCards} 种卡牌后解锁第 ${nextUnlock.pages} 页`}
          >
            <BookClaspGlyph size={11} />
          </button>
        )}
      </span>
      <b className="bks-meter-count">
        {pagesUsed}
        <small>/{capacity}</small>
      </b>
    </div>
  );
}

function PocketCard({ slot, popup, active, dimmed, lifted, incoming }) {
  const card = slot.card || fallbackCard(slot.cardId);
  const tier = getRarityTier(card);
  const negative = slot.freeReason === "negative";
  return (
    <div
      className={[
        "bks-card",
        tier.key,
        slot.isAlt ? "is-alt" : "",
        negative ? "is-negative" : "",
        slot.free ? "is-free" : "",
        slot.overflow ? "is-overflow" : "",
        active ? "is-active" : "",
        dimmed ? "is-dimmed" : "",
        lifted ? "is-lifted" : "",
        incoming ? "is-incoming" : "",
      ]
        .filter(Boolean)
        .join(" ")}
    >
      <div className="bks-sleeve" data-ed={slot.activeAffixes.map((a) => a.id).join(" ")}>
        <CardFace card={card} variant={slot.isAlt ? "alt" : "normal"} lite compact thumbnail />
        <EditionLayers affixes={slot.activeAffixes} />
        <span className="bks-vinyl" aria-hidden="true" />
        {slot.free && !slot.overflow && <span className="bks-stamp is-free">不占页</span>}
        {slot.pageCost > 1 && !slot.overflow && <span className="bks-stamp is-heavy">占 {slot.pageCost} 页</span>}
        {slot.overflow && <span className="bks-stamp is-overflow">页数不够</span>}
        {slot.growthStacks > 0 && <span className="bks-growth">+{slot.growthStacks}</span>}
      </div>
      {popup && (
        <span key={popup.seq} className={`bks-pop is-${popup.kind}`} aria-hidden="true">
          {popup.text}
        </span>
      )}
    </div>
  );
}

export default function BookStage({
  session,
  cards = [],
  owned,
  ownedCardIds,
  coins = 0,
  inspecting = false,
  onSaveDeck,
  onUpdateCardAffix,
  onInspectCard,
  onClose,
}) {
  const reduced = useMemo(() => Boolean(window.matchMedia?.("(prefers-reduced-motion: reduce)").matches), []);
  const [phase, setPhase] = useState(reduced ? "open" : "summon");
  const phaseTimers = useRef([]);

  const [optimisticDeck, setOptimisticDeck] = useState(null);
  const [selectedId, setSelectedId] = useState(null);
  const [filter, setFilter] = useState("all");
  const [query, setQuery] = useState("");
  const [toast, setToast] = useState(null);
  const [shake, setShake] = useState(0);
  const [drag, setDrag] = useState(null); // { cardId, source, fromIndex }
  const [hover, setHover] = useState(null); // { zone: 'pocket', index } | { zone: 'binder' }
  const [rehearsal, setRehearsal] = useState(null);
  const [affixBusy, setAffixBusy] = useState(false);
  const [mobileTab, setMobileTab] = useState("deck");

  const dragRef = useRef(null);
  const ghostRef = useRef(null);
  const pocketsRef = useRef(null);
  const binderRef = useRef(null);
  const saveChain = useRef(Promise.resolve());
  const saveSeq = useRef(0);
  const toastTimer = useRef(null);

  const book = session?.book;
  const byId = useMemo(() => new Map(cards.map((c) => [String(c.id), c])), [cards]);
  const serverDeck = useMemo(() => (Array.isArray(book?.deck) ? book.deck.map(String) : []), [book?.deck]);
  const deck = optimisticDeck ?? serverDeck;
  const cardAffixes = book?.cardAffixes || {};
  const growth = book?.growth || {};

  const altCardIds = useMemo(() => {
    const set = new Set();
    if (owned instanceof Map) {
      for (const [k, copies] of owned.entries()) if (copies > 0 && k.endsWith("-alt")) set.add(k.slice(0, -4));
    }
    return set;
  }, [owned]);

  const evalDeck = useCallback(
    (d) =>
      evaluateBookDeck({
        deck: d,
        cardAffixes,
        ownedCardIds,
        altCardIds,
        catalogById: byId,
        unlockedPacksCount: book?.unlockedPacks?.length || 2,
        diceStreak: book?.diceStreak || 0,
        growth,
        walletCoins: coins,
      }),
    [altCardIds, book?.diceStreak, book?.unlockedPacks?.length, byId, cardAffixes, coins, growth, ownedCardIds],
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

  const deckEval = useMemo(() => evalDeck(previewDeck), [evalDeck, previewDeck]);
  const pageLayout = useMemo(() => {
    const sources = [];
    for (const s of deckEval.slots) {
      if (s.exclusiveSpec?.pages && !s.overflow) sources.push(`${s.card?.name || s.cardId} +${s.exclusiveSpec.pages}`);
    }
    for (const syn of deckEval.synergies) if (syn.pages) sources.push(`${syn.name} +${syn.pages}`);
    return {
      capacity: deckEval.maxCapacity,
      basePages: deckEval.baseSlots,
      pagesUsed: deckEval.usedSlots,
      bonusSources: sources,
    };
  }, [deckEval]);

  /* ---------- Resonance: chime when a new one locks in ---------- */
  const resKey = drag ? null : deckEval.resonances.map((r) => `${r.id}${r.strong ? "+" : ""}`).join(",");
  const prevResKey = useRef(null);
  useEffect(() => {
    if (resKey == null) return;
    const prev = prevResKey.current;
    prevResKey.current = resKey;
    if (prev == null) return;
    const before = new Set(prev.split(",").filter(Boolean));
    const fresh = deckEval.resonances.filter((r) => !before.has(`${r.id}${r.strong ? "+" : ""}`));
    if (fresh.length > 0) {
      const lead = fresh[0];
      playResonance(lead.strong);
      setToast({ text: `${lead.strong ? "强共鸣" : "共鸣"}成立 · ${lead.name}`, tone: "res", seq: Date.now() });
      clearTimeout(toastTimer.current);
      toastTimer.current = setTimeout(() => setToast(null), 2600);
    }
  }, [resKey]); // eslint-disable-line react-hooks/exhaustive-deps
  const previewResIds = useMemo(() => new Set(deckEval.resonances.map((r) => r.id)), [deckEval.resonances]);
  const committedResIds = useRef(new Set());
  if (!drag) committedResIds.current = previewResIds;

  /* ---------- Binder catalogue ---------- */
  const binder = useMemo(() => {
    const deckSet = new Set(deck);
    const list = [];
    for (const card of cards) {
      if (!isGameDeckCard(card)) continue;
      const normal = owned?.get(`${card.id}-normal`) || 0;
      const alt = owned?.get(`${card.id}-alt`) || 0;
      if (normal + alt <= 0) continue;
      const hasAlt = alt > 0;
      const entry = normalizeCardAffixEntry(cardAffixes[card.id], hasAlt);
      const equipped = entry.equipped
        .map((aid) => entry.unlocked.find((a) => a.id === aid))
        .filter(Boolean)
        .map(describeUniversalAffix)
        .filter(Boolean);
      list.push({
        card,
        id: String(card.id),
        hasAlt,
        copies: normal + alt,
        inDeck: deckSet.has(String(card.id)),
        entry,
        exclusive: describeExclusiveAffix(card),
        spec: getExclusiveSpec(card),
        equipped,
        negative: entry.equipped.includes("negative"),
        tier: getRarityTier(card),
      });
    }
    list.sort((a, b) => {
      if (b.tier.order !== a.tier.order) return b.tier.order - a.tier.order;
      return String(a.card.number).localeCompare(String(b.card.number));
    });
    return list;
  }, [cardAffixes, cards, deck, owned]);

  const binderById = useMemo(() => new Map(binder.map((b) => [b.id, b])), [binder]);

  const visibleBinder = useMemo(() => {
    const q = query.trim().toLowerCase();
    return binder.filter((item) => {
      if (q) {
        const hay = `${item.card.number} ${item.card.name} ${item.exclusive?.name || ""} ${item.exclusive?.text || ""}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return specMatches(item.spec, filter, item.negative);
    });
  }, [binder, filter, query]);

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

  const close = useCallback(() => {
    if (phase === "closing") return;
    phaseTimers.current.forEach(clearTimeout);
    playBookClose();
    if (reduced) {
      onClose?.();
      return;
    }
    setPhase("closing");
    phaseTimers.current = [setTimeout(() => onClose?.(), 560)];
  }, [onClose, phase, reduced]);

  useEffect(() => {
    const onKey = (e) => {
      if (inspecting) return;
      if (e.key === "Escape") {
        if (dragRef.current) return;
        if (phase !== "open") skipSummon();
        else close();
      } else if (phase !== "open" && (e.key === " " || e.key === "Enter")) {
        skipSummon();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [close, inspecting, phase, skipSummon]);

  useEffect(() => {
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = prev;
    };
  }, []);

  useEffect(() => () => {
    clearTimeout(toastTimer.current);
    phaseTimers.current.forEach(clearTimeout);
  }, []);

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

  const commitDeck = useCallback(
    (next, { sound = "drop", slot = 0 } = {}) => {
      if (next.length > MAX_BOOK_CARDS) {
        reject(`Book! 最多放 ${MAX_BOOK_CARDS} 张卡。`);
        return false;
      }
      const check = evalDeck(next);
      if (check.overCapacity) {
        reject("页数不够了：先移出一张，或换上「负片」/ 不占页的卡。");
        return false;
      }
      if (sound === "drop") playCardDrop(slot);
      else if (sound === "remove") playCardRemove();
      const seq = ++saveSeq.current;
      setOptimisticDeck(next);
      setRehearsal(null);
      saveChain.current = saveChain.current
        .catch(() => {})
        .then(() => onSaveDeck?.(next))
        .catch((e) => {
          say(e?.message || "保存失败，已恢复。", "warn");
          if (seq === saveSeq.current) setOptimisticDeck(null);
        })
        .finally(() => {
          if (seq === saveSeq.current) setOptimisticDeck(null);
        });
      return true;
    },
    [evalDeck, onSaveDeck, reject, say],
  );

  const addCard = useCallback(
    (cardId) => {
      if (deck.includes(cardId)) return;
      commitDeck([...deck, cardId], { slot: deck.length });
    },
    [commitDeck, deck],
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
      const next = toggleEquippedAffix(item.entry, affixId, cardMaxAffixSlots(item.hasAlt));
      if (!next) return;
      setAffixBusy(true);
      playClick();
      try {
        await onUpdateCardAffix(item.id, next);
        setRehearsal(null);
      } catch (e) {
        reject(e?.message || "切换失败。");
      } finally {
        setAffixBusy(false);
      }
    },
    [affixBusy, onUpdateCardAffix, reject],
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

  const hitTest = useCallback((x, y) => {
    const pocketsEl = pocketsRef.current;
    const d = dragRef.current;
    if (d && (!d.cellRects || d.cellRects.every((r) => r.width === 0))) d.cellRects = measureCells();
    const cells = d?.cellRects;
    if (pocketsEl && cells) {
      const box = pocketsEl.getBoundingClientRect();
      if (x >= box.left - 18 && x <= box.right + 18 && y >= box.top - 24 && y <= box.bottom + 24) {
        let best = -1;
        let bestD = Infinity;
        cells.forEach((r, i) => {
          if (r.locked) return;
          const cx = r.left + r.width / 2;
          const cy = r.top + r.height / 2;
          const d = (cx - x) ** 2 + (cy - y) ** 2 * 1.4;
          if (d < bestD) {
            bestD = d;
            best = i;
          }
        });
        if (best >= 0) return { zone: "pocket", index: best };
      }
    }
    const binderEl = binderRef.current;
    if (binderEl) {
      const b = binderEl.getBoundingClientRect();
      if (x >= b.left && x <= b.right && y >= b.top && y <= b.bottom) return { zone: "binder" };
    }
    return null;
  }, [measureCells]);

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
    d.cellRects = null; // measured on first hover (the mobile view may switch pages first)
    if (d.source === "binder" && window.matchMedia?.("(max-width: 760px)").matches) setMobileTab("deck");
    playCardPickup();
    setSelectedId(d.cardId);
    setRehearsal(null);
    setDrag({ cardId: d.cardId, source: d.source, fromIndex: d.fromIndex });
    setHover(d.source === "pocket" ? { zone: "pocket", index: d.fromIndex } : null);
    d.hoverKey = d.source === "pocket" ? `p${d.fromIndex}` : "";
    requestAnimationFrame(() => moveGhost(d.x, d.y));
  }, [moveGhost]);

  const endDrag = useCallback(
    (commit) => {
      const d = dragRef.current;
      dragRef.current = null;
      window.removeEventListener("pointermove", d?.onMove);
      window.removeEventListener("pointerup", d?.onUp);
      window.removeEventListener("pointercancel", d?.onCancel);
      clearTimeout(d?.pressTimer);
      if (!d) return;
      if (!d.started) {
        if (commit) {
          // A tap: select the card
          playClick();
          setSelectedId(d.cardId);
        }
        return;
      }
      const target = commit ? d.lastHit : null;
      setDrag(null);
      setHover(null);
      if (!target) return;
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
    [commitDeck, deck, removeCard],
  );

  const beginPointer = useCallback(
    (e, cardId, source, fromIndex = -1) => {
      if (phase !== "open" || e.button > 0 || dragRef.current) return;
      const rect = e.currentTarget.getBoundingClientRect();
      const d = {
        cardId,
        source,
        fromIndex,
        startX: e.clientX,
        startY: e.clientY,
        x: e.clientX,
        y: e.clientY,
        offX: Math.min(rect.width, 92) / 2,
        offY: Math.min(rect.height, 128) / 2,
        started: false,
        touch: e.pointerType === "touch",
        lastHit: null,
      };
      dragRef.current = d;
      d.onMove = (ev) => {
        d.x = ev.clientX;
        d.y = ev.clientY;
        if (!d.started) {
          const dist = Math.hypot(ev.clientX - d.startX, ev.clientY - d.startY);
          if (d.touch && source === "binder") {
            if (dist > 10) endDrag(false); // let the binder scroll
            return;
          }
          if (dist > 6) startDrag();
          return;
        }
        ev.preventDefault?.();
        moveGhost(ev.clientX, ev.clientY);
        const hit = hitTest(ev.clientX, ev.clientY);
        const key = hit ? (hit.zone === "pocket" ? `p${hit.index}` : "b") : "";
        d.lastHit = hit;
        if (key !== d.hoverKey) {
          d.hoverKey = key;
          setHover(hit);
          if (hit) playCardHoverSlot();
        }
      };
      d.onUp = () => endDrag(true);
      d.onCancel = () => endDrag(false);
      if (d.touch && source === "binder") {
        d.pressTimer = setTimeout(() => {
          if (dragRef.current === d && !d.started) startDrag();
        }, 260);
      }
      window.addEventListener("pointermove", d.onMove, { passive: false });
      window.addEventListener("pointerup", d.onUp);
      window.addEventListener("pointercancel", d.onCancel);
    },
    [endDrag, hitTest, moveGhost, phase, startDrag],
  );

  useEffect(() => () => {
    const d = dragRef.current;
    if (d) {
      window.removeEventListener("pointermove", d.onMove);
      window.removeEventListener("pointerup", d.onUp);
      window.removeEventListener("pointercancel", d.onCancel);
      clearTimeout(d.pressTimer);
    }
  }, []);

  /* ---------- Rehearsal (试演) ---------- */
  const cascade = useSettlementCascade(rehearsal, { holdMs: 3200, onDone: () => {} });
  const runRehearsal = useCallback(() => {
    if (deck.length === 0) {
      reject("先把卡放进左页的口袋。");
      return;
    }
    playClick();
    const res = simulateBookSettlement({
      deck,
      cardAffixes,
      ownedCardIds,
      altCardIds,
      catalogById: byId,
      packCost: 20,
      packListPrice: 20,
      draws: [],
      unlockedPacksCount: book?.unlockedPacks?.length || 2,
      diceStreak: book?.diceStreak || 0,
      growth,
      walletCoins: coins,
      previewOnly: true,
    });
    setRehearsal({ ...res, id: Date.now() });
  }, [altCardIds, book?.diceStreak, book?.unlockedPacks?.length, byId, cardAffixes, coins, deck, growth, ownedCardIds, reject]);

  /* ---------- Cells ---------- */
  const slots = deckEval.slots;
  const nextUnlock = deckEval.nextUnlock;
  const cells = [];
  slots.forEach((slot) => cells.push({ type: "card", slot }));
  const emptyCount = Math.max(0, Math.min(GRID_CELLS - cells.length, deckEval.maxCapacity - deckEval.usedSlots));
  for (let i = 0; i < emptyCount; i += 1) cells.push({ type: "empty" });
  if (nextUnlock && deckEval.maxCapacity < MAX_BOOK_SLOTS && cells.length < GRID_CELLS) cells.push({ type: "locked" });
  while (cells.length < GRID_CELLS) cells.push({ type: "sealed" });
  const orderKey = slots.map((s) => s.cardId).join(",");
  useFlip(pocketsRef, orderKey, phase === "open");

  const selected = selectedId ? binderById.get(selectedId) : null;
  const selectedSlot = selectedId ? slots.find((s) => s.cardId === selectedId) : null;
  const ghostCard = drag ? byId.get(drag.cardId) : null;
  const ghostAlt = drag ? altCardIds.has(drag.cardId) : false;
  const draggingBinderIncoming = drag?.source === "binder" && hover?.zone === "pocket" && !deck.includes(drag.cardId);

  const liveCascade = rehearsal && (cascade.running || cascade.done);
  const ledger = liveCascade ? (
    <CascadeLedger
      base={cascade.base}
      mult={cascade.mult}
      ratio={cascade.done ? rehearsal.ratio : null}
      pulse={cascade.pulse}
      running={cascade.running}
      done={cascade.done}
      softened={rehearsal.softened}
      capped={rehearsal.capped}
      caption="试演回本"
    />
  ) : (
    <CascadeLedger
      base={deckEval.expectedBase}
      mult={deckEval.expectedMultiplier}
      ratio={deckEval.expectedReturnPct / 100}
      softened={deckEval.expectedSoftened}
      capped={deckEval.expectedCapped}
      caption={drag ? "放下后" : "每包回本"}
    />
  );

  const passives = [];
  if (deckEval.discountPct > 0) passives.push({ id: "discount", text: `商店折扣 ${deckEval.discountPct}%` });
  if (deckEval.hasPocket) passives.push({ id: "pocket", text: "腹袋运转" });
  if (deckEval.hasPassbook) passives.push({ id: "passbook", text: `存折 · 底运 ${deckEval.luckFloor}%` });
  if (deckEval.hasDice) passives.push({ id: "dice", text: book?.diceStreak > 0 ? `骰子 · ${book.diceStreak} 连吉` : "骰子在场" });
  if (deckEval.altMult > 1) passives.push({ id: "alt", text: "异画更常见" });
  if (deckEval.freePackChancePct > 0) passives.push({ id: "invite", text: "偶得卡包券" });
  if (deckEval.luckPerPack > 0) passives.push({ id: "omen", text: "每包积攒奇运" });

  return createPortal(
    <div
      className={`bks-stage phase-${phase}${drag ? " is-dragging" : ""}`}
      role="dialog"
      aria-modal="false"
      aria-label="Book!"
      onPointerDown={phase !== "open" && phase !== "closing" ? skipSummon : undefined}
    >
      <div className="bks-backdrop" aria-hidden="true" />
      <div className="bks-summon" aria-hidden="true">
        <div className="bks-ring">
          <img src="/art/book/summon-sigil-768.webp" alt="" draggable="false" decoding="async" />
        </div>
        <div className="bks-rays" />
        <div className="bks-word">BOOK!</div>
      </div>

      <header className="bks-hud">
        <button type="button" className="bks-close" onClick={close}>
          <CloseBookGlyph size={17} />
          <span>合上</span>
        </button>
        <div className="bks-hud-mid" aria-hidden="true">
          <span>BOOK</span>
        </div>
        <div className="bks-hud-right">
          <span className="bks-hud-chip" aria-label="已收录卡牌种类">
            收录 <b>{ownedCardIds?.size || 0}</b>
          </span>
          <span className="bks-hud-chip is-coin">
            <Coin size="sm" />
            <b>{Number(coins || 0).toLocaleString("zh-CN")}</b>
          </span>
        </div>
      </header>

      <nav className="bks-tabs" aria-label="Book! 页面">
        <button type="button" aria-pressed={mobileTab === "deck"} onClick={() => { playClick(); setMobileTab("deck"); }}>
          出战页 <b>{deck.length}</b>
        </button>
        <button type="button" aria-pressed={mobileTab === "binder"} onClick={() => { playClick(); setMobileTab("binder"); }}>
          卡匣 <b>{binder.length}</b>
        </button>
      </nav>

      <div className="bks-book">
        <div className={`bks-spread tab-${mobileTab}`}>
          {/* ======== LEFT PAGE · 出战页 ======== */}
          <section className="bks-page is-left" aria-label="出战页">
            <header className="bks-page-head">
              <div className="bks-title">
                <small>BATTLE PAGE · <b>P.01</b></small>
                <h2>出战页</h2>
              </div>
              <PageMeter
                layout={pageLayout}
                nextUnlock={nextUnlock}
                onLockedTap={() => {
                  playLockedTap();
                  if (nextUnlock) say(`再收录 ${nextUnlock.remaining} 种卡牌，解锁第 ${nextUnlock.pages} 页。`);
                }}
              />
            </header>

            <div className="bks-order-hint" aria-hidden="true">
              <span>先</span>
              <i />
              <span>后</span>
            </div>

            <div
              ref={pocketsRef}
              key={`shake-${shake}`}
              className={"bks-pockets" + (shake ? " is-shake" : "") + (hover?.zone === "pocket" ? " is-target" : "")}
              role="list"
              aria-label="出战顺序"
            >
              {cells.map((cell, i) => {
                if (cell.type === "card") {
                  const { slot } = cell;
                  const isLifted = drag?.cardId === slot.cardId;
                  const incoming = draggingBinderIncoming && drag.cardId === slot.cardId;
                  return (
                    <div key={slot.cardId} className="bks-cell" data-cell={i} role="listitem">
                      <button
                        type="button"
                        data-flip={slot.cardId}
                        className={"bks-pocket is-filled" + (selectedId === slot.cardId ? " is-selected" : "")}
                        onPointerDown={(e) => beginPointer(e, slot.cardId, "pocket", slot.index)}
                        onKeyDown={(e) => {
                          if (e.key === "ArrowLeft") { e.preventDefault(); nudgeCard(slot.cardId, -1); }
                          if (e.key === "ArrowRight") { e.preventDefault(); nudgeCard(slot.cardId, 1); }
                          if (e.key === "Delete" || e.key === "Backspace") { e.preventDefault(); removeCard(slot.cardId); }
                        }}
                        onClick={(e) => {
                          if (e.detail === 0) {
                            playClick();
                            setSelectedId(slot.cardId);
                          }
                        }}
                        aria-label={`第 ${i + 1} 位 · ${slot.card?.name || slot.cardId}。拖动换位，拖回右页移出`}
                      >
                        <PocketCard
                          slot={slot}
                          popup={liveCascade ? cascade.popups[slot.index] : null}
                          active={liveCascade && cascade.slot === slot.index}
                          lifted={isLifted && !incoming}
                          incoming={incoming}
                        />
                      </button>
                      <span className="bks-foot" aria-hidden="true">
                        <b>№ {pad2(i + 1)}</b>
                        <AffixGems affixes={[slot.exclusiveAffix, ...slot.activeAffixes].filter(Boolean)} max={3} />
                      </span>
                    </div>
                  );
                }
                if (cell.type === "empty") {
                  return (
                    <div key={`empty-${i}`} className="bks-cell" data-cell={i} role="listitem">
                      <div className={"bks-pocket is-empty" + (hover?.zone === "pocket" && hover.index === i ? " is-hover" : "")}>
                        <span className="bks-empty-plate">
                          <GreedRingGlyph size={22} />
                          <b>空口袋</b>
                          <small>拖卡至此</small>
                        </span>
                      </div>
                      <span className="bks-foot" aria-hidden="true">
                        <b>№ {pad2(i + 1)}</b>
                      </span>
                    </div>
                  );
                }
                if (cell.type === "locked") {
                  const pct = nextUnlock ? Math.min(100, Math.round(((nextUnlock.uniqueCards - nextUnlock.remaining) / nextUnlock.uniqueCards) * 100)) : 0;
                  return (
                    <div key={`locked-${i}`} className="bks-cell" data-cell={i} data-locked="" role="listitem">
                      <button
                        type="button"
                        className="bks-pocket is-locked"
                        onClick={() => {
                          playLockedTap();
                          say(`再收录 ${nextUnlock.remaining} 种卡牌，解锁第 ${nextUnlock.pages} 页。`);
                        }}
                      >
                        <img className="bks-lock-ic" src="/art/book/page-clasp.webp" alt="" draggable="false" decoding="async" />
                        <b>第 {nextUnlock.pages} 页</b>
                        <small>收录 {nextUnlock.uniqueCards} 种</small>
                        <span className="bks-lock-bar"><i style={{ width: `${pct}%` }} /></span>
                      </button>
                      <span className="bks-foot" aria-hidden="true">
                        <b>№ {pad2(i + 1)}</b>
                        <em>未解锁</em>
                      </span>
                    </div>
                  );
                }
                return (
                  <div key={`sealed-${i}`} className="bks-cell is-sealed" data-cell={i} data-locked="" aria-hidden="true">
                    <div className="bks-pocket is-sealed" />
                    <span className="bks-foot" aria-hidden="true">
                      <b>№ {pad2(i + 1)}</b>
                    </span>
                  </div>
                );
              })}
            </div>

            <div className="bks-score">
              {ledger}
              <button
                type="button"
                className="bks-rehearse"
                onClick={runRehearsal}
                disabled={cascade.running}
                aria-label="试演：按当前顺序模拟一次开包结算"
              >
                <RehearseGlyph size={18} />
                <span>{cascade.running ? "结算中" : "试演"}</span>
              </button>
            </div>

            <div className="bks-chips">
              {liveCascade && cascade.banner && (
                <span key={cascade.banner.seq} className="bks-chip is-banner">{cascade.banner.text}</span>
              )}
              {deckEval.resonances.map((res) => (
                <ResonanceChip
                  key={res.id}
                  resonance={res}
                  className={drag && !committedResIds.current.has(res.id) ? "is-new" : ""}
                />
              ))}
              {deckEval.synergies.map((syn) => (
                <SynergyChip key={syn.id} synergy={syn} />
              ))}
              {passives.map((p) => (
                <span key={p.id} className="bks-chip">{p.text}</span>
              ))}
              {deck.length === 0 && !drag && (
                <span className="bks-chip is-hint">从右页卡匣拖一张卡到口袋里</span>
              )}
            </div>

            {selectedSlot && !drag && (
              <div className="bks-slot-actions">
                <strong>{selectedSlot.card?.name || selectedSlot.cardId}</strong>
                <button type="button" className="bks-btn" onClick={() => nudgeCard(selectedSlot.cardId, -1)} disabled={selectedSlot.index <= 0} aria-label="左移">
                  <ArrowLeft size={14} />
                </button>
                <button type="button" className="bks-btn" onClick={() => nudgeCard(selectedSlot.cardId, 1)} disabled={selectedSlot.index >= deck.length - 1} aria-label="右移">
                  <ArrowRight size={14} />
                </button>
                <button type="button" className="bks-btn is-ghost" onClick={() => removeCard(selectedSlot.cardId)}>
                  取出
                </button>
                <button type="button" className="bks-btn is-ghost" onClick={() => { playClick(); setMobileTab("binder"); }}>
                  词条
                </button>
              </div>
            )}
          </section>

          <div className="bks-gutter" aria-hidden="true">
            <span className="bks-rings">
              <i />
              <i />
              <i />
            </span>
            <span className="bks-silk" />
          </div>

          {/* ======== RIGHT PAGE · 卡匣 ======== */}
          <section
            ref={binderRef}
            className={"bks-page is-right" + (hover?.zone === "binder" && drag?.source === "pocket" ? " is-drop-remove" : "")}
            aria-label="卡匣"
          >
            <header className="bks-page-head">
              <div className="bks-title">
                <small>CARD CASE · <b>P.02</b></small>
                <h2>卡匣</h2>
              </div>
              <label className="bks-search">
                <Search size={13} />
                <input
                  type="search"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="卡名 / 编号 / 词条"
                  aria-label="搜索卡牌"
                />
              </label>
            </header>

            <div className="bks-filters" role="tablist">
              {FILTERS.map((f) => (
                <button
                  key={f.id}
                  type="button"
                  role="tab"
                  aria-selected={filter === f.id}
                  onClick={() => {
                    playClick();
                    setFilter(f.id);
                  }}
                >
                  <KeywordGlyph kind={f.glyph} size={13} />
                  {f.label}
                </button>
              ))}
            </div>

            <div className="bks-binder" role="list">
              {visibleBinder.length === 0 && (
                <p className="bks-binder-empty">
                  {binder.length === 0 ? "还没有可以放入 Book! 的卡。去商店撕开一包吧。" : "这一栏没有符合的卡。"}
                </p>
              )}
              {visibleBinder.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  role="listitem"
                  className={[
                    "bks-bcard",
                    item.tier.key,
                    item.inDeck ? "is-in-deck" : "",
                    item.negative ? "is-negative" : "",
                    selectedId === item.id ? "is-selected" : "",
                    drag?.cardId === item.id ? "is-lifted" : "",
                  ]
                    .filter(Boolean)
                    .join(" ")}
                  onPointerDown={(e) => beginPointer(e, item.id, "binder")}
                  onClick={(e) => {
                    if (e.detail === 0) {
                      playClick();
                      setSelectedId(item.id);
                    }
                  }}
                  onDoubleClick={() => (item.inDeck ? removeCard(item.id) : addCard(item.id))}
                  aria-label={`${item.card.name} · ${item.exclusive?.name || ""}${item.inDeck ? " · 出战中" : ""}`}
                >
                  <span className="bks-bcard-art" data-ed={item.equipped.map((a) => a.id).join(" ")}>
                    <CardFace card={item.card} variant={item.hasAlt ? "alt" : "normal"} lite compact thumbnail />
                    <EditionLayers affixes={item.equipped} />
                    <span className="bks-vinyl" aria-hidden="true" />
                    {item.inDeck && <span className="bks-ribbon">出战</span>}
                    {item.copies > 1 && <span className="bks-copies">×{item.copies}</span>}
                  </span>
                  <span className="bks-bfoot" aria-hidden="true">
                    <b>№ {item.card.number}</b>
                    <AffixGems affixes={[item.exclusive, ...item.equipped].filter(Boolean)} max={3} />
                  </span>
                </button>
              ))}
            </div>

            <div className={"bks-inspector" + (selected ? " has-card" : "")}>
              {selected ? (
                <>
                  <div className="bks-insp-head">
                    <span className={`bks-insp-rank ${selected.tier.key}`}>{selected.card.rank}</span>
                    <div className="bks-insp-name">
                      <strong>{selected.card.name}</strong>
                      <small>№ {selected.card.number}{selected.hasAlt ? " · 异画" : ""}</small>
                    </div>
                    <button type="button" className="bks-insp-more" onClick={() => { playClick(); onInspectCard?.(selected.card, selected.hasAlt ? "alt" : "normal"); }}>
                      详情
                    </button>
                  </div>
                  <div className="bks-insp-lines">
                    <AffixLine affix={selected.exclusive} compact detail={{ cardName: selected.card.name }} />
                    {selected.entry.unlocked.map((a) => {
                      const info = describeUniversalAffix(a);
                      if (!info) return null;
                      const isOn = selected.entry.equipped.includes(a.id);
                      const live = selectedSlot?.activeAffixes.find((x) => x.id === a.id);
                      return (
                        <AffixLine
                          key={a.id}
                          affix={live && isOn ? live : info}
                          compact
                          active={isOn}
                          onToggle={selected.entry.unlocked.length > 1 || !isOn ? () => toggleAffix(selected, a.id) : null}
                          toggleHint={`可装 ${cardMaxAffixSlots(selected.hasAlt)} 条`}
                          detail={{
                            cardName: selected.card.name,
                            growthStacks: growth[selected.id] || 0,
                            walletCoins: coins,
                            activeResonanceIds: previewResIds,
                          }}
                        />
                      );
                    })}
                    {selected.entry.unlocked.length > 1 && (
                      <small className="bks-insp-note">
                        点词条看详情 · 右侧切换装备 · 可装 {cardMaxAffixSlots(selected.hasAlt)} 条{selected.hasAlt ? "" : "（异画可装 2 条）"}
                      </small>
                    )}
                  </div>
                  <div className="bks-insp-actions">
                    {selected.inDeck ? (
                      <>
                        <button type="button" className="bks-btn" onClick={() => nudgeCard(selected.id, -1)} disabled={deck.indexOf(selected.id) <= 0} aria-label="左移">
                          <ArrowLeft size={14} />
                        </button>
                        <button type="button" className="bks-btn" onClick={() => nudgeCard(selected.id, 1)} disabled={deck.indexOf(selected.id) >= deck.length - 1} aria-label="右移">
                          <ArrowRight size={14} />
                        </button>
                        <button type="button" className="bks-btn is-ghost" onClick={() => removeCard(selected.id)}>
                          <X size={14} /> 取出
                        </button>
                      </>
                    ) : (
                      <button type="button" className="bks-btn is-gold" onClick={() => addCard(selected.id)}>
                        放入 Book!
                      </button>
                    )}
                  </div>
                </>
              ) : (
                <p className="bks-insp-empty">点一张卡看词条 · 拖到左页出战</p>
              )}
            </div>
          </section>

          {/* ======== COVER ======== */}
          <div className="bks-cover" aria-hidden="true">
            <div className="bks-cover-front">
              <img src={COVER_ART} alt="" draggable="false" />
              <span className="bks-cover-plate">BOOK</span>
            </div>
            <div className="bks-cover-back" />
          </div>
          <div className="bks-block" aria-hidden="true" />
        </div>
      </div>

      {drag && ghostCard && (
        <div ref={ghostRef} className={`bks-ghost ${getRarityTier(ghostCard).key}`} aria-hidden="true">
          <CardFace card={ghostCard} variant={ghostAlt ? "alt" : "normal"} lite compact thumbnail />
          {hover?.zone === "binder" && drag.source === "pocket" && <span className="bks-ghost-tag">取出</span>}
        </div>
      )}

      {toast && (
        <div key={toast.seq} className={`bks-toast is-${toast.tone}`} role="status">
          {toast.text}
        </div>
      )}
    </div>,
    document.body,
  );
}
