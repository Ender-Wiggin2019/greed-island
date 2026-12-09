import React, { forwardRef, useEffect, useRef, useState } from "react";
import { X } from "lucide-react";
import { SeverShearsGlyph } from "./IslandGlyphs";
import { LockMark } from "./book/BookArt";
import { GROWTH_DEFS, growthView } from "../book-engine";
import { thumbURL } from "../game";
import { playClick, playLockedTap } from "../utils/sound";
import "../styles/sever.css";

/* ============================================================================
 * 断缘剪影板 — № 014 断缘之剪 in Book! (docs/gameplay-v4.md §4.3 / §9).
 * 1–5 cut slots (014 level → Lv.2/3/4/5 at 5/15/30/50 exp). A regular slot
 * card placed here is torn along the middle and never drops from packs again.
 *   in : drag a card from the binder onto a slot (BookStage owns the drag and
 *        hit-tests [data-sever-slot]), or tap an empty slot → compact picker
 *   out: drag a torn card off the board (BookStage), or tap 「复原」
 * Props
 *   sever        { active, slots, level, exp, nextExp, cards }
 *   cards        ids shown on the board (optimistic copy of sever.cards)
 *   entryById    binder entries (card + variant) for thumbnails
 *   candidates   [{ id, card, copies, variant }] owned regular cards for the picker
 *   busyId       card id whose request is in flight (disables the board)
 *   armed        an eligible card is being dragged · hoverIndex: slot under it
 *   onSever(cardId, on)               → Promise (BookStage handles errors)
 *   onCardPointerDown(event, cardId)  → start dragging a torn card out
 * ============================================================================ */

export const SEVER_MAX_SLOTS = 5;
const SEVER_LEVELS = GROWTH_DEFS["014"]?.levels || [0, 5, 15, 30, 50];

function TornCard({ id, variant = "normal", fresh = false }) {
  const src = thumbURL(id, variant);
  return (
    <span className={"sv-torn" + (fresh ? " is-fresh" : "")} aria-hidden="true">
      <span className="sv-half is-top">
        <img src={src} alt="" draggable="false" loading="lazy" />
      </span>
      <span className="sv-half is-bot">
        <img src={src} alt="" draggable="false" loading="lazy" />
      </span>
      <i className="sv-cut" />
    </span>
  );
}

const SeverBoard = forwardRef(function SeverBoard(
  {
    sever,
    cards = [],
    entryById,
    candidates = [],
    busyId = null,
    armed = false,
    hoverIndex = null,
    disabled = false,
    compact = false,
    onSever,
    onCardPointerDown,
  },
  ref,
) {
  const [picking, setPicking] = useState(false);
  const rootRef = useRef(null);
  const seen = useRef(new Set(cards));
  const [fresh, setFresh] = useState(() => new Set());

  // Only cards that land while the board is open play the tear; existing ones sit torn.
  useEffect(() => {
    const added = cards.filter((id) => !seen.current.has(id));
    seen.current = new Set(cards);
    if (added.length > 0) setFresh(new Set(added));
  }, [cards]);

  const setRefs = (node) => {
    rootRef.current = node;
    if (typeof ref === "function") ref(node);
    else if (ref) ref.current = node;
  };

  useEffect(() => {
    if (!picking) return undefined;
    const onKey = (e) => {
      if (e.key !== "Escape") return;
      e.stopImmediatePropagation();
      setPicking(false);
    };
    const onDown = (e) => {
      if (!rootRef.current?.contains(e.target)) setPicking(false);
    };
    window.addEventListener("keydown", onKey, true);
    window.addEventListener("pointerdown", onDown, true);
    return () => {
      window.removeEventListener("keydown", onKey, true);
      window.removeEventListener("pointerdown", onDown, true);
    };
  }, [picking]);

  if (!sever?.active) return null;

  const open = Math.max(1, Math.min(SEVER_MAX_SLOTS, Number(sever.slots) || 1));
  const busy = Boolean(busyId) || disabled;
  const shown = cards.slice(0, open);
  const full = shown.length >= open;
  const g = growthView("014", sever.exp || 0);
  const maxed = sever.nextExp == null;
  const expText = maxed ? "满级" : `${sever.exp || 0}/${sever.nextExp}`;
  const canEdit = Boolean(onSever) && !busy;

  const pick = (id) => {
    setPicking(false);
    onSever?.(id, true);
  };

  const slots = [];
  for (let i = 0; i < SEVER_MAX_SLOTS; i += 1) {
    if (i >= open) {
      const need = SEVER_LEVELS[i] ?? null;
      slots.push(
        <div
          key={`lock-${i}`}
          className="sv-slot is-locked"
          data-sever-slot={i}
          data-locked=""
          role="listitem"
          aria-label={`第 ${i + 1} 剪位 · 014 升到 Lv.${i + 1}${need != null ? `（经验 ${need}）` : ""}解锁`}
          title={need != null ? `剪缘经验 ${need} 解锁` : undefined}
          onClick={() => playLockedTap()}
        >
          <LockMark size={compact ? 12 : 14} />
          <b>Lv.{i + 1}</b>
        </div>,
      );
      continue;
    }
    const id = shown[i];
    if (id) {
      const entry = entryById?.get(id);
      const name = entry?.card?.name || id;
      const isBusy = busyId === id;
      slots.push(
        <div
          key={`card-${id}`}
          className={"sv-slot is-cut" + (isBusy ? " is-busy" : "") + (hoverIndex === i ? " is-hover" : "")}
          data-sever-slot={i}
          role="listitem"
        >
          <button
            type="button"
            className="sv-card"
            disabled={!canEdit}
            onPointerDown={(e) => canEdit && onCardPointerDown?.(e, id)}
            aria-label={`${name} · № ${entry?.card?.number || id} 已剪掉，拖出剪影板复原`}
          >
            <TornCard id={id} variant={entry?.variant} fresh={fresh.has(id)} />
            <span className="sv-no" aria-hidden="true">№ {entry?.card?.number || id}</span>
          </button>
          <button
            type="button"
            className="sv-restore"
            disabled={!canEdit}
            onClick={() => {
              playClick();
              onSever?.(id, false);
            }}
          >
            复原
          </button>
        </div>,
      );
      continue;
    }
    slots.push(
      <div
        key={`empty-${i}`}
        className={"sv-slot is-empty" + (hoverIndex === i ? " is-hover" : "") + (armed ? " is-armed" : "")}
        data-sever-slot={i}
        role="listitem"
      >
        <button
          type="button"
          className="sv-add"
          disabled={!canEdit}
          aria-expanded={picking}
          aria-label={`第 ${i + 1} 剪位 · 选择要剪掉的卡`}
          onClick={() => {
            playClick();
            setPicking((v) => !v);
          }}
        >
          <SeverShearsGlyph size={compact ? 14 : 16} />
        </button>
      </div>,
    );
  }

  return (
    <section
      ref={setRefs}
      className={"sv-board" + (armed ? " is-armed" : "") + (busy ? " is-busy" : "") + (compact ? " is-compact" : "")}
      data-sever-board=""
      aria-label="断缘剪影板"
    >
      <div className="sv-grid">
        <header className="sv-head">
          <span className="sv-title">
            <SeverShearsGlyph size={compact ? 15 : 17} />
            <b>断缘剪影板</b>
          </span>
          <span
            className={"sv-exp" + (maxed ? " is-max" : "")}
            role="img"
            aria-label={maxed ? `断缘之剪 Lv.${sever.level} 满级` : `断缘之剪 Lv.${sever.level} · 经验 ${expText}，满后解锁第 ${open + 1} 剪位`}
          >
            <em className="sv-lv">Lv.{sever.level}</em>
            <span className="sv-bar" aria-hidden="true">
              <i style={{ transform: `scaleX(${maxed ? 1 : g?.progress ?? 0})` }} />
            </span>
            <small aria-hidden="true">{expText}</small>
          </span>
        </header>

        <div className="sv-slots" role="list" aria-label={`剪位 ${shown.length}/${open}`}>
          {slots}
        </div>

        <p className="sv-rule">剪掉的卡不会再从卡包里出现</p>
      </div>

      {picking && (
        <div className="sv-picker" role="dialog" aria-label="选择要剪掉的卡">
          <header className="sv-picker-head">
            <b>{full ? "剪位已满" : "剪掉哪张？"}</b>
            <button type="button" className="sv-picker-x" onClick={() => setPicking(false)} aria-label="收起">
              <X size={14} />
            </button>
          </header>
          {candidates.length === 0 ? (
            <p className="sv-picker-empty">还没有可剪的指定卡</p>
          ) : (
            <div className="sv-picker-strip" role="list">
              {candidates.map((c) => (
                <button
                  key={c.id}
                  type="button"
                  className="sv-pick"
                  role="listitem"
                  disabled={full || !canEdit}
                  onClick={() => pick(c.id)}
                  aria-label={`剪掉 ${c.card?.name || c.id} · № ${c.card?.number || c.id}`}
                >
                  <img src={thumbURL(c.id, c.variant)} alt="" draggable="false" loading="lazy" />
                  <small>{c.card?.number || c.id}</small>
                  {c.copies > 1 && <em>×{c.copies}</em>}
                </button>
              ))}
            </div>
          )}
        </div>
      )}
    </section>
  );
});

export default SeverBoard;
