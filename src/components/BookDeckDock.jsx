import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { celebrateCoins } from "../utils/coin-fx";
import { AffixGems, AffixLine } from "./AffixLine";
import { HarvestLedger, useHarvestCascade } from "./BookCascade";
import { guideClass } from "./GuideSpotlight";
import { BookClaspGlyph, CrackBurstGlyph, GreedRingGlyph, IcosahedronGlyph, VaultGlyph } from "./IslandGlyphs";
import { thumbURL } from "../game";
import { computeVaultViews, describeUniversalAffix, evaluateBookDeck } from "../book-engine";
import { buildHarvestPreview } from "../domain/harvest-preview.ts";
import { BOOK_MAX_PAGES } from "../domain/book-limits.ts";
import { getRarityTier } from "../utils/rarity";
import { playClick, preloadBookVoice } from "../utils/sound";
import { useI18n } from "../i18n/react.jsx";
import "../i18n/dict-ui-book.js";
import "../styles/affix.css";
import "../styles/book-stage.css";
import "../styles/book-deck.css";

/* ============================================================================
 * SHOP RAIL — the Book! row under the vault dock.
 * Editing happens in the summoned Book!; here the row shows itself, the next
 * harvest forecast (底金 × 倍率), and replays each harvest Balatro-style:
 * vault base drops onto the scoreboard → cards resolve left → right → the
 * total slams → coins burst out of the scoreboard (coin-fx). Tap to skip.
 * ============================================================================ */

/** Back-compat: one affix rendered as a compact line. */
export function AffixBadge({ affix, active = false, onClick = null }) {
  const info = affix?.text ? affix : describeUniversalAffix(affix);
  if (!info) return null;
  return <AffixLine affix={info} compact active={active} onToggle={onClick} />;
}

const EMPTY_SET = new Set();

/** Ticks every second unless the parent passes a ticking `now`. */
function useClock(external) {
  const has = external != null && Number.isFinite(Number(external));
  const [own, setOwn] = useState(() => Date.now());
  useEffect(() => {
    if (has) return undefined;
    const t = setInterval(() => setOwn(Date.now()), 1000);
    return () => clearInterval(t);
  }, [has]);
  return has ? Number(external) : own;
}

function SlotPopup({ popup }) {
  const { t, tx } = useI18n();
  if (!popup) return null;
  const cls = [
    "br-pop",
    `is-${popup.kind}`,
    popup.retrigger ? "is-retrigger" : "",
    popup.kind === "dice" ? (popup.good ? "is-good" : "is-bad") : "",
  ]
    .filter(Boolean)
    .join(" ");
  return (
    <span key={popup.seq} className={cls} aria-hidden="true">
      {popup.kind === "dice" && <IcosahedronGlyph size={13} accent={!popup.good} />}
      {popup.kind === "crystal" && <CrackBurstGlyph size={13} />}
      {popup.kind === "vault" && <VaultGlyph kind="charges" size={12} />}
      <span>{tx(popup.text)}</span>
      {popup.retrigger && <em>{t("再触发")}</em>}
    </span>
  );
}

export default function BookDeckDock({
  session,
  cards = [],
  owned,
  ownedCardIds,
  recentHarvest = null,
  onHarvestDone = null,
  onSaveDeck = null, // eslint-disable-line no-unused-vars -- editing lives in the summoned Book!
  onInspectCard = null, // eslint-disable-line no-unused-vars
  highlightEmpty = false,
  now = null,
}) {
  const { t, tx, cardNameById } = useI18n();
  const byId = useMemo(() => new Map(cards.map((c) => [String(c.id), c])), [cards]);
  const bookState = session?.bookState || session?.book || null;
  const replayDeck = Array.isArray(recentHarvest?.deckOrder) ? recentHarvest.deckOrder.map(String) : null;
  const clock = useClock(now);

  const altCardIds = useMemo(() => {
    const set = new Set();
    if (owned instanceof Map) {
      for (const [k, copies] of owned.entries()) if (copies > 0 && String(k).endsWith("-alt")) set.add(String(k).slice(0, -4));
    }
    return set;
  }, [owned]);

  // Vault amounts are checked every tick (cheap); the full Book! evaluation
  // (forecast) only re-runs when a claimable amount actually changes, so it
  // always agrees with the vault dock's 「预计」.
  const vaultSig = useMemo(() => {
    if (!bookState || typeof bookState !== "object") return "";
    try {
      return computeVaultViews({ bookState, ownedCardIds: ownedCardIds || EMPTY_SET, altCardIds, catalogById: byId, now: clock })
        .map((v) => `${v.cardId}:${v.active ? 1 : 0}:${v.amount}`)
        .join("|");
    } catch {
      return "";
    }
  }, [altCardIds, bookState, byId, clock, ownedCardIds]);
  const clockRef = useRef(clock);
  clockRef.current = clock;
  const replayKey = replayDeck ? replayDeck.join("|") : "";
  const deckEval = useMemo(
    () =>
      evaluateBookDeck({
        bookState,
        deck: replayDeck,
        ownedCardIds: ownedCardIds || EMPTY_SET,
        altCardIds,
        catalogById: byId,
        walletCoins: Number(session?.coins) || 0,
        now: clockRef.current,
      }),
    [altCardIds, bookState, byId, ownedCardIds, replayKey, session?.coins, vaultSig], // eslint-disable-line react-hooks/exhaustive-deps
  );
  const harvestView = useMemo(
    () => buildHarvestPreview({
      bookState,
      deck: replayDeck,
      legacyEvaluation: deckEval,
      ownedCardIds: ownedCardIds || EMPTY_SET,
      altCardIds,
      catalogById: byId,
      walletCoins: Number(session?.coins) || 0,
      now: clock,
    }),
    [altCardIds, bookState, byId, clock, deckEval, ownedCardIds, replayDeck, replayKey, session?.coins],
  );
  const forecast = harvestView.harvestPreview || session?.adventure?.harvestPreview || { base: 0, multiplier: 1, expectedCoins: 0, ready: false };

  const harvestId = recentHarvest?.id ?? null;
  const cascade = useHarvestCascade(recentHarvest, {
    holdMs: 2600,
    onDone: () => onHarvestDone?.(harvestId),
  });

  // Coins burst out of the scoreboard the moment the total lands. A harvest
  // that gets superseded (or the rail unmounting mid-replay) bursts at once so
  // the purse never waits on a hold.
  const boardRef = useRef(null);
  const railRef = useRef(null);
  const celebrated = useRef(new Set());
  const burst = useCallback((id) => {
    if (id == null || celebrated.current.has(id)) return;
    celebrated.current.add(id);
    celebrateCoins({ key: "harvest:" + id, requireHold: true, from: boardRef.current });
  }, []);
  useEffect(() => {
    if (cascade.done && harvestId != null) burst(harvestId);
  }, [burst, cascade.done, harvestId]);
  useEffect(() => {
    if (harvestId == null) return undefined;
    return () => burst(harvestId);
  }, [burst, harvestId]);

  // Bring the rail into view when a replay starts below the fold.
  useEffect(() => {
    if (harvestId == null) return;
    const el = railRef.current;
    if (!el?.getBoundingClientRect) return;
    const r = el.getBoundingClientRect();
    const vh = window.innerHeight || 0;
    if (r.top < 0 || r.bottom > vh) {
      const reduced = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
      el.scrollIntoView?.({ block: "nearest", behavior: reduced ? "auto" : "smooth" });
    }
  }, [harvestId]);

  if (!session?.authenticated) return null;

  const live = Boolean(recentHarvest) && cascade.phase !== "idle" && cascade.phase !== "ended";
  const landed = live && cascade.phase === "landed";
  const deck = deckEval.slots.map((s) => s.cardId);
  const empties = Math.max(0, deckEval.maxCapacity - deckEval.usedSlots);
  const nextUnlock = deckEval.nextUnlock;

  const vaultById = new Map((recentHarvest?.vaults || []).map((v) => [String(v.cardId), v]));
  const drops = live
    ? cascade.drops.map((id) => ({
        cardId: id,
        amount: vaultById.get(id)?.amount ?? 0,
        thumb: thumbURL(id, altCardIds.has(id) ? "alt" : "normal"),
      }))
    : [];

  const notes = landed
    ? [
        ...(Array.isArray(recentHarvest.notes) ? recentHarvest.notes : []).map((text, i) => ({ key: `n${i}`, text: tx(text) })),
        ...(Array.isArray(recentHarvest.levelUps) ? recentHarvest.levelUps : []).map((lv) => ({
          key: `l${lv.cardId}`,
          text: lv.badge ? tx(lv.badge) : t("升级！Lv.{level}", { level: lv.level }),
          cardId: lv.cardId,
        })),
      ]
    : [];

  const open = () => {
    preloadBookVoice();
    window.location.hash = "#book";
  };

  // While a replay runs, any tap on the rail skips it instead of opening Book!.
  const onRailClickCapture = (event) => {
    if (!live) return;
    event.preventDefault();
    event.stopPropagation();
    cascade.skip();
  };

  return (
    <section
      ref={railRef}
      className={guideClass(
        highlightEmpty && deck.length === 0,
        ["book-rail", live ? "is-live" : "", landed ? "is-landed" : ""].filter(Boolean).join(" "),
      )}
      aria-label={t("Book! 出战页")}
      onClickCapture={onRailClickCapture}
    >
      <button type="button" className="br-open" onClick={open} onPointerEnter={preloadBookVoice}>
        <span className="br-open-ring" aria-hidden="true">
          <GreedRingGlyph size={22} />
        </span>
        <span className="br-open-text">
          <b>Book!</b>
          <small>
            {t("{used}/{max} 页", { used: deckEval.usedSlots, max: deckEval.maxCapacity })}
          </small>
        </span>
      </button>

      <div className="br-row" role="list" onClick={() => { playClick(); open(); }}>
        {deckEval.slots.map((slot) => {
          const card = slot.card || { id: slot.cardId, name: slot.cardId };
          const displayName = cardNameById(slot.cardId, card.name);
          const popup = live ? cascade.popups[slot.index] : null;
          const cracked = live && cascade.cracks[slot.index];
          return (
            <div
              key={slot.cardId}
              role="listitem"
              className={[
                "br-slot",
                getRarityTier(card).key,
                slot.freeReason === "negative" ? "is-negative" : "",
                slot.overflow ? "is-overflow" : "",
                slot.vault ? "is-vault" : "",
                live && cascade.slot === slot.index ? "is-active" : "",
                live && cascade.slot === slot.index && popup?.retrigger ? "is-retrigger" : "",
                cracked ? "is-cracked" : "",
              ]
                .filter(Boolean)
                .join(" ")}
              aria-label={`${displayName} · ${tx(slot.exclusiveAffix?.name || "")}`}
            >
              <span
                className="br-art"
                key={live && cascade.slot === slot.index ? `hop${popup?.seq ?? ""}` : "still"}
                data-ed={slot.activeAffixes.map((a) => a.id).join(" ")}
              >
                <img src={thumbURL(slot.cardId, slot.isAlt ? "alt" : "normal")} alt={displayName} loading="lazy" />
                <span className="bks-ed" aria-hidden="true" />
                {cracked && (
                  <span className="br-crack" aria-hidden="true">
                    <CrackBurstGlyph size={40} />
                  </span>
                )}
              </span>
              {slot.vault && !live && (
                <span className="br-vault-tag" aria-hidden="true">
                  <VaultGlyph kind={slot.vault} size={12} />
                </span>
              )}
              {slot.free && !slot.overflow && <span className="br-free">{t("不占页")}</span>}
              <AffixGems affixes={[slot.exclusiveAffix, ...slot.activeAffixes].filter(Boolean)} max={3} />
              <SlotPopup popup={popup} />
            </div>
          );
        })}
        {Array.from({ length: Math.min(empties, 10 - deckEval.slots.length) }, (_, i) => (
          <div key={`e${i}`} className="br-slot is-empty" aria-hidden="true" />
        ))}
        {nextUnlock && deckEval.maxCapacity < BOOK_MAX_PAGES && (
          <div className="br-slot is-locked" aria-label={t("收录 {total} 种卡牌解锁第 {pages} 页", { total: nextUnlock.uniqueCards, pages: nextUnlock.pages })}>
            <BookClaspGlyph size={15} />
            <small>{nextUnlock.remaining}</small>
          </div>
        )}
      </div>

      <div className="br-score">
        {live ? (
          <HarvestLedger
            ref={boardRef}
            mode="live"
            base={cascade.base}
            mult={cascade.mult}
            total={landed ? cascade.total : null}
            burst={cascade.burst}
            pulse={cascade.pulse}
            pulseSeq={cascade.pulseSeq}
            drops={drops}
            zeroed={cascade.zeroed}
            halved={cascade.halved}
          />
        ) : (
          <HarvestLedger
            ref={boardRef}
            mode="preview"
            base={forecast.base}
            mult={forecast.multiplier}
            total={forecast.expectedCoins}
            ready={Boolean(forecast.ready ?? forecast.expectedCoins > 0)}
          />
        )}
      </div>

      {(live || notes.length > 0) && (
        <div className="br-chips" aria-live="polite">
          {live && !landed && <span className="br-skip">{t("点按跳过")}</span>}
          {notes.map((n) => (
            <span key={n.key} className={"br-note" + (n.cardId ? " is-level" : "")}>
              {n.cardId && <img src={thumbURL(n.cardId, altCardIds.has(n.cardId) ? "alt" : "normal")} alt="" />}
              {n.text}
            </span>
          ))}
        </div>
      )}
      {deck.length === 0 && <p className="br-hint">{t("把卡放进 Book!，开库时它们会从左到右为金库加乘。")}</p>}
    </section>
  );
}
