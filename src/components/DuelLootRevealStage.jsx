import { CardKeywords } from "./CardKeywords";
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Check, Eye, Layers, Sparkles } from "lucide-react";
import { CardBack } from "./CardFace";
import OpeningCardFace from "./OpeningCardFace";
import { createStereoProgress } from "./OpeningStereoFace";
import { getParallaxCardAsset } from "../utils/parallax-cards.ts";
import { SPELLS } from "../spell-engine";
import { CoinText } from "./CoinText";
import { SubAffixRow } from "./SubAffixUI.tsx";
import { AffixPrismGlyph, BookDeckGlyph, TrophyCupGlyph } from "./IslandGlyphs";
import { isGameDeckCard } from "../book-engine";
import { cardArtURL } from "../game";
import { describeSubAffix } from "../domain/sub-affixes.ts";
import { getPrimaryAffixView } from "../domain/widgets-engine.ts";
import { getRarityTier } from "../utils/rarity";
import { warmCardPreview } from "../utils/card-previews";
import { acquireScrollLock } from "../utils/scroll-lock";
import {
  playAffixOmen,
  playCardDeal,
  playCardFlip,
  playClick,
  playExtractFanfare,
  playGainMaterialize,
  playRarityBreakthrough,
} from "../utils/sound";
import { useI18n } from "../i18n/react.jsx";
import "../i18n/dict-ui-book.js";
import "../styles/duel-loot-reveal.css";

const T_SINGLE_AUTO_FLIP_MS = 340;
const T_CASCADE_STEP_MS = 120;

const RANK_WEIGHT = { SS: 10, S: 9, A: 8, B: 7, C: 6, D: 5, E: 4, F: 3, G: 2, H: 1 };

function prefersReducedMotion() {
  return (
    typeof window !== "undefined" &&
    Boolean(window.matchMedia?.("(prefers-reduced-motion: reduce)").matches)
  );
}

function tierSoundLevel(tier) {
  if (!tier) return 0;
  if (tier.id === "mythic") return 4;
  if (tier.id === "cosmos") return 3;
  if (tier.id === "holo") return 2;
  if (tier.id === "satin") return 1;
  return 0;
}

function tierAccentColor(tier, isAlt) {
  if (isAlt) return "var(--pink)";
  if (!tier) return "var(--sun)";
  if (tier.id === "mythic") return "var(--rar-ss)";
  if (tier.id === "cosmos") return "var(--rar-s)";
  if (tier.id === "holo") return "var(--rar-a)";
  if (tier.id === "satin") return "var(--rar-b)";
  return "var(--sun)";
}

// Reuse the opening table's layered materialization, updating only the
// stereo card while its planes fly in. Motion is optional, the print isn't.
function RewardStereoFace({ item, open, reduced, inspecting, rate }) {
  const [progress] = useState(createStereoProgress);
  useEffect(() => {
    if (!open) return;
    if (reduced) {
      progress.set(item.index, 1);
      return;
    }
    let frame;
    const start = performance.now();
    const animate = (now) => {
      const value = Math.min(1, Math.max(0, now - start - 160) * rate / 1650);
      progress.set(item.index, value);
      if (value < 1) frame = requestAnimationFrame(animate);
    };
    frame = requestAnimationFrame(animate);
    return () => cancelAnimationFrame(frame);
  }, [item.index, open, progress, rate, reduced]);
  return (
    <OpeningCardFace item={item} index={item.index} progress={progress}
      motionEnabled={open && !reduced && !inspecting} showcase={open && !reduced && !inspecting} />
  );
}

// Duels provide only first-time loot. Adventure receipts also include
// repeat prints and use their own title, native dialog and automatic cascade.
export default function CardRevealStage({
  presentation = null,
  cards = [],
  npcName = "",
  totalStolen = 0,
  byId = null,
  inspecting = false,
  onInspect = null,
  onOpenBookCard = null,
  onClose,
}) {
  const { t, tx, cardNameById } = useI18n();
  const [reduced] = useState(prefersReducedMotion);
  const automatic = Boolean(presentation);
  const rate = presentation?.rate || 1;

  const items = useMemo(() => {
    const raw = Array.isArray(cards) ? cards.filter((c) => c && c.id) : [];
    return raw.map((entry, idx) => {
      const id = String(entry.id);
      const variant = entry.variant === "alt" ? "alt" : "normal";
      const catalogCard = byId?.get?.(id) || null;
      const resolvedCard = catalogCard
        ? { ...catalogCard }
        : {
            id,
            number: id,
            name: entry.name || id,
            rank: entry.rank || "C",
            type: entry.type || "slot",
            description: "",
          };
      const tier = getRarityTier(resolvedCard);
      const subDesc =
        entry.v5SubAffix?.id && entry.v5SubAffix?.name
          ? entry.v5SubAffix
          : entry.rolledAffixes?.[0]
            ? describeSubAffix(entry.rolledAffixes[0])
            : null;
      const affixStatus = entry.affixOutcomes?.[0]?.status || (subDesc ? "new" : null);
      return {
        key: `${id}:${variant}:${idx}`,
        index: idx,
        entry,
        id,
        variant,
        isAlt: variant === "alt",
        stereoAsset: entry.stereo ? getParallaxCardAsset(id) : null,
        card: resolvedCard,
        tier,
        deckCard: isGameDeckCard(resolvedCard),
        subDesc,
        affixStatus,
      };
    });
  }, [cards, byId]);

  const single = items.length === 1;
  const [flippedSet, setFlippedSet] = useState(() =>
    reduced ? new Set(items.map((it) => it.index)) : new Set(),
  );
  const [activeIndex, setActiveIndex] = useState(0);
  const rootRef = useRef(null);
  const primaryRef = useRef(null);
  const timersRef = useRef([]);

  const clearTimers = useCallback(() => {
    for (const tid of timersRef.current) window.clearTimeout(tid);
    timersRef.current = [];
  }, []);

  // Preload high-res card faces immediately.
  useEffect(() => {
    for (const it of items) {
      warmCardPreview(cardArtURL(it.id, it.variant, "display"));
    }
  }, [items]);

  // Auto-reveal all earned cards, keeping manual flips for a duel spread.
  useEffect(() => {
    if (items.length === 0) return undefined;
    clearTimers();
    if (reduced) {
      setFlippedSet(new Set(items.map((it) => it.index)));
      playGainMaterialize();
      return undefined;
    }
    setFlippedSet(new Set());
    setActiveIndex(0);
    items.forEach((_, idx) => {
      const tid = window.setTimeout(() => playCardDeal(idx), idx * 65);
      timersRef.current.push(tid);
    });
    if (automatic && items.length > 1) {
      items.forEach((it, i) => {
        const timer = window.setTimeout(() => {
          setFlippedSet((prev) => new Set(prev).add(i));
          playCardFlip(tierSoundLevel(it.tier), it.isAlt);
          if (i === items.length - 1) playGainMaterialize();
        }, (T_SINGLE_AUTO_FLIP_MS + i * 220) / rate);
        timersRef.current.push(timer);
      });
    } else if (items.length === 1) {
      const only = items[0];
      const tFlip = window.setTimeout(() => {
        setFlippedSet(new Set([0]));
        setActiveIndex(0);
        playCardFlip(tierSoundLevel(only.tier), only.isAlt);
        if (only.isAlt || only.tier.id === "mythic" || only.tier.id === "cosmos") {
          playRarityBreakthrough(only.isAlt ? "alt" : only.tier.id);
        } else {
          playExtractFanfare(1);
        }
        if (only.subDesc) {
          const tAffix = window.setTimeout(() => playAffixOmen(only.subDesc.rank), 260);
          timersRef.current.push(tAffix);
        }
      }, T_SINGLE_AUTO_FLIP_MS / rate);
      timersRef.current.push(tFlip);
    }
    return clearTimers;
  }, [items, reduced, clearTimers, automatic, rate]);

  // Lock background scrolling and restore focus on exit.
  useEffect(() => {
    if (items.length === 0 || automatic) return undefined;
    const previous = document.activeElement;
    const releaseLock = acquireScrollLock();
    rootRef.current?.focus({ preventScroll: true });
    return () => {
      releaseLock();
      if (previous && previous.isConnected) previous.focus?.({ preventScroll: true });
    };
  }, [items.length, automatic]);

  const flippedCount = flippedSet.size;
  const allFlipped = items.length > 0 && flippedCount >= items.length;
  const remainingCount = Math.max(0, items.length - flippedCount);

  useEffect(() => {
    if (allFlipped && !inspecting) {
      primaryRef.current?.focus({ preventScroll: true });
    }
  }, [allFlipped, inspecting]);

  const flipOne = useCallback(
    (idx) => {
      const target = items[idx];
      if (!target) return;
      if (flippedSet.has(idx)) {
        playClick();
        setActiveIndex(idx);
        return;
      }
      if (automatic) {
        clearTimers();
        setFlippedSet(new Set(items.map((it) => it.index)));
        setActiveIndex(idx);
        playCardFlip(tierSoundLevel(target.tier), target.isAlt);
        return;
      }
      setFlippedSet((prev) => {
        const next = new Set(prev);
        next.add(idx);
        return next;
      });
      setActiveIndex(idx);
      playCardFlip(tierSoundLevel(target.tier), target.isAlt);
      if (target.isAlt || target.tier.id === "mythic" || target.tier.id === "cosmos") {
        playRarityBreakthrough(target.isAlt ? "alt" : target.tier.id);
      }
      if (target.subDesc) {
        const tid = window.setTimeout(() => playAffixOmen(target.subDesc.rank), 220);
        timersRef.current.push(tid);
      }
    },
    [items, flippedSet, automatic, clearTimers],
  );

  const flipAllRemaining = useCallback(() => {
    const unflipped = items.filter((it) => !flippedSet.has(it.index));
    if (unflipped.length === 0) return;
    playClick();
    if (reduced || automatic) {
      clearTimers();
      setFlippedSet(new Set(items.map((it) => it.index)));
      playGainMaterialize();
      return;
    }
    let bestIdx = activeIndex;
    let bestScore = -1;
    for (const it of items) {
      const score = (RANK_WEIGHT[it.card.rank] || 0) * 4 + (it.isAlt ? 3 : 0) + (it.subDesc?.rank === "SS" ? 2 : it.subDesc?.rank === "S" ? 1 : 0);
      if (score > bestScore) {
        bestScore = score;
        bestIdx = it.index;
      }
    }
    unflipped.forEach((it, step) => {
      const tid = window.setTimeout(() => {
        setFlippedSet((prev) => {
          const next = new Set(prev);
          next.add(it.index);
          return next;
        });
        playCardFlip(tierSoundLevel(it.tier), it.isAlt);
        if (step === unflipped.length - 1) {
          setActiveIndex(bestIdx);
          playGainMaterialize();
        }
      }, step * T_CASCADE_STEP_MS);
      timersRef.current.push(tid);
    });
  }, [items, flippedSet, reduced, activeIndex, automatic, clearTimers]);

  const handleClose = useCallback(() => {
    playClick();
    onClose?.();
  }, [onClose]);

  // Escape & focus trap
  useEffect(() => {
    if (items.length === 0 || inspecting || automatic) return undefined;
    const onKey = (event) => {
      if (event.key === "Escape") {
        event.preventDefault();
        event.stopPropagation();
        if (allFlipped) handleClose();
        else flipAllRemaining();
        return;
      }
      if (event.key !== "Tab" || !rootRef.current) return;
      const focusables = Array.from(
        rootRef.current.querySelectorAll("button:not([disabled])"),
      ).filter((el) => !el.closest("[inert]"));
      if (focusables.length === 0) {
        event.preventDefault();
        return;
      }
      const first = focusables[0];
      const last = focusables[focusables.length - 1];
      if (
        event.shiftKey &&
        (document.activeElement === first || !rootRef.current.contains(document.activeElement))
      ) {
        event.preventDefault();
        last.focus();
      } else if (
        !event.shiftKey &&
        (document.activeElement === last || !rootRef.current.contains(document.activeElement))
      ) {
        event.preventDefault();
        first.focus();
      }
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [allFlipped, flipAllRemaining, handleClose, inspecting, items.length, automatic]);

  if (items.length === 0 || typeof document === "undefined") return null;

  const focused = items[activeIndex] || items[0];
  const focusedFlipped = flippedSet.has(focused.index);
  const focusedName = cardNameById(focused.id, focused.card.name);
  const focusedPrimary = focused.deckCard
    ? getPrimaryAffixView(focused.card, { hasAltArt: focused.isAlt })
    : null;
  const skippedOwned = Math.max(0, Number(totalStolen || 0) - items.length);
  const stageAccent = tierAccentColor(focused.tier, focused.isAlt);

  const stage = (
    <div
      ref={rootRef}
      hidden={inspecting}
      className={
        "dlr-root" +
        (single ? " is-single" : " is-spread") +
        (focusedFlipped ? " has-revealed" : "") +
        (allFlipped ? " is-all-open" : "")
      }
      style={{ "--dlr-accent": stageAccent }}
      role={presentation ? "group" : "dialog"}
      aria-modal={presentation ? undefined : true}
      aria-labelledby="dlr-title"
      tabIndex={-1}
    >
      <div className="dlr-backdrop" aria-hidden="true">
        <i className="gi-sparkle dlr-spark s1" />
        <i className="gi-sparkle dlr-spark s2" />
        <i className="gi-sparkle dlr-spark s3" />
        <i className="gi-sparkle dlr-spark s4" />
        <i className="gi-sparkle dlr-spark s5" />
      </div>

      <div className="dlr-shell">
        <header className="dlr-header">
          <div className="dlr-kicker-row">
            <span className="dlr-kicker">
              <TrophyCupGlyph size={15} />
              <span>{presentation?.label || t("对决战利品 · 新卡收录")}</span>
              {!presentation && <span className="dlr-kicker-en">NEW LOOT</span>}
            </span>
            {!single && (
              <span className="dlr-count-pill">
                {t("已翻开 {done}/{total}", { done: flippedCount, total: items.length })}
              </span>
            )}
          </div>
          <h2 id="dlr-title" className="dlr-title gi-title">
            {single
              ? focusedFlipped
                ? focusedName
                : presentation ? t("获得卡牌") : t("发现未收录新卡")
              : presentation ? t("获得 {count} 张卡牌", { count: items.length }) : t("夺得 {count} 张未收录新卡", { count: items.length })}
          </h2>
          {(!presentation || presentation.text || presentation.location) && <p className="dlr-sub">
            {presentation ? (
              presentation.text ? <CoinText text={tx(presentation.text)} /> : presentation.location
            ) : npcName ? (
              <span>{t("从「{name}」口袋夺得", { name: tx(npcName) })}</span>
            ) : (
              <span>{t("对决战利品已记入图鉴")}</span>
            )}
            {skippedOwned > 0 && (
              <span className="dlr-skip-note">
                {t("另有 {count} 张已有卡已直接入册", { count: skippedOwned })}
              </span>
            )}
          </p>}
        </header>

        <div className={"dlr-cards" + (single ? " is-single" : "")} data-count={items.length}>
          {items.map((it) => {
            const open = flippedSet.has(it.index);
            const selected = it.index === focused.index && open;
            const itName = cardNameById(it.id, it.card.name);
            return (
              <div
                key={it.key}
                className={
                  "dlr-card-slot" +
                  (open ? " is-flipped" : " is-sealed") +
                  (selected ? " is-selected" : "") +
                  (it.isAlt ? " is-alt" : "")
                }
                style={{
                  "--i": it.index,
                  "--card-accent": tierAccentColor(it.tier, it.isAlt),
                }}
              >
                {single && (
                  <span className="dlr-burst" aria-hidden="true">
                    <span className="dlr-burst-rays" />
                  </span>
                )}
                <span className="dlr-ring" aria-hidden="true" />
                <span className="dlr-flash" aria-hidden="true" />
                <button
                  type="button"
                  className="dlr-card-btn"
                  aria-label={
                    open
                      ? (presentation ? itName : t("查看新卡：{name}（{rank} 级）", { name: itName, rank: it.card.rank }))
                      : t("点击翻开")
                  }
                  aria-pressed={!single && open ? selected : undefined}
                  onClick={() => flipOne(it.index)}
                >
                  <div className="dlr-card-float">
                    <div className="dlr-card-flipper">
                      <div className="dlr-card-side dlr-card-back" aria-hidden={open}>
                        <CardBack
                          auraTier={it.tier}
                          isAlt={it.isAlt}
                          compact={!single}
                          hint={single ? "" : t("点击翻开")}
                        />
                      </div>
                      <div className="dlr-card-side dlr-card-front" aria-hidden={!open}>
                        {it.stereoAsset ? (
                          <RewardStereoFace item={it} open={open} reduced={reduced} inspecting={inspecting} rate={rate} />
                        ) : <OpeningCardFace
                          item={it}
                          index={it.index}
                          motionEnabled={single && !reduced}
                          showcase={single && !reduced}
                          compact={!single && items.length >= 3}
                          autoShimmer
                        />}
                      </div>
                    </div>
                  </div>
                </button>
                {open && !single && (
                  <div className="dlr-card-caption">
                    <strong className="dlr-caption-name">{itName}</strong>
                    {it.subDesc && (
                      <span className={`dlr-caption-affix rank-${it.subDesc.rank}`}>
                        <b>{it.subDesc.rank}</b>
                        <em>{tx(it.subDesc.name)}</em>
                      </span>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>

        <div className={"dlr-info" + (focusedFlipped ? " is-visible" : "")}>
          {focusedFlipped ? (
            <div className="dlr-card-plate" key={focused.key}>
              <div className="dlr-plate-head">
                {focused.card.rank && focused.card.rank !== "—" && (
                  <span className={`dlr-rank-chip ${focused.tier.key}`}>{focused.card.rank}</span>
                )}
                <span className="dlr-card-num">№ {focused.card.number ?? focused.id}</span>
                <strong className="dlr-card-name">{focusedName}</strong>
                {focused.entry.isNew !== false && <span className="dlr-new-pill">NEW</span>}
                {focused.isAlt && (
                  <span className="dlr-alt-pill">
                    <AffixPrismGlyph size={12} />
                    {focused.stereoAsset ? t("立体全幅") : t("全幅异画")}
                  </span>
                )}
              </div>

              {presentation && SPELLS[focused.id]?.text ? (
                <p className="dlr-plate-effect"><CoinText text={tx(SPELLS[focused.id].text)} /></p>
              ) : focusedPrimary?.effectLine ? (
                <p className="dlr-plate-effect">
                  <b>{tx(focusedPrimary.name)}</b>
                  {" · "}
                  <CoinText keywords text={tx(focusedPrimary.effectLine)} />
                </p>
              ) : focused.card.description ? (
                <p className="dlr-plate-effect"><CardKeywords text={tx(focused.card.description)} flavorCardId={focused.card.id} /></p>
              ) : null}

              {focused.subDesc && (
                <div className="dlr-affix-box">
                  <div className="dlr-affix-head">
                    <Sparkles size={13} aria-hidden="true" />
                    <span>{presentation ? t("副词条") : t("偷得附带副词条 · 已自动收入卡册")}</span>
                  </div>
                  <SubAffixRow
                    affix={focused.subDesc}
                    mode="info"
                    status={focused.affixStatus === "upgraded" ? "upgraded" : "new"}
                    cardId={focused.card.id}
                    cardName={focused.card.name}
                    compact
                  />
                </div>
              )}
            </div>
          ) : (
            <p className="dlr-prompt-hint">
              <Layers size={15} aria-hidden="true" />
              <span>{presentation ? t("轻触揭晓奖励") : t("轻点卡背逐张揭晓，或点击下方按钮一次翻开")}</span>
            </p>
          )}
        </div>

        <div className="dlr-actions">
          {!allFlipped ? (
            <button
              type="button"
              className="gi-btn gi-btn--lg dlr-primary"
              onClick={flipAllRemaining}
            >
              <Sparkles size={17} aria-hidden="true" />
              <span>
                {single
                  ? t("立即翻开")
                  : t("全部翻开（剩余 {count} 张）", { count: remainingCount })}
              </span>
            </button>
          ) : (
            <>
              {onInspect && (
                <button
                  type="button"
                  className="gi-btn gi-btn--paper dlr-secondary"
                  onClick={() => {
                    playClick();
                    onInspect(focused.card, focused.stereoAsset ? "stereo" : focused.variant);
                  }}
                >
                  <Eye size={16} aria-hidden="true" />
                  <span>{t("鉴赏卡面")}</span>
                </button>
              )}
              {focused.deckCard && onOpenBookCard && (
                <button
                  type="button"
                  className="gi-btn gi-btn--paper dlr-secondary"
                  onClick={() => {
                    playClick();
                    onClose?.();
                    onOpenBookCard(focused.id);
                  }}
                >
                  <BookDeckGlyph size={16} />
                  <span>{t("去 Book! 装配")}</span>
                </button>
              )}
              <button
                ref={primaryRef}
                type="button"
                className="gi-btn gi-btn--lg dlr-primary"
                onClick={handleClose}
              >
                <Check size={17} aria-hidden="true" />
                <span>{t("收进卡册")}</span>
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
  return presentation ? stage : createPortal(stage, document.body);
}
