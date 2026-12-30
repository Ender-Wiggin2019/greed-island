import React, { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import WidgetWorkbench from "./WidgetWorkbench.tsx";
import WidgetHalfCard from "./WidgetHalfCard.tsx";
import WidgetDrawerModal, { type DrawerMimicCandidate, type DrawerOwnedCard } from "./WidgetDrawerModal.tsx";
import EggHatchOverlay, { type EggHatchEvent } from "../components/EggHatchOverlay.tsx";
import LuckPassbookSheet from "./LuckPassbookSheet.tsx";
import { presentTile } from "./widget-presentation.ts";
import { CoinText } from "../components/CoinText.jsx";
import {
  PASSIVE_PRIMARY_EFFECTS,
  evaluateActiveBuffs,
  evaluateWidgetViews,
  resolveCardLevelDisplay,
  type WidgetEngineBookState,
} from "../domain/widgets-engine.ts";
import { isChameleonMimicableCard } from "../domain/card-tags.ts";
import { getCatalogCard } from "../domain/cards-catalog.ts";
import { eggProgressOf } from "../domain/growth-credit.ts";
import { computeCardLevelById, getCardGrowthSpec } from "../cards/core/growth-curves.ts";
import { CONSUMABLE_SPECS, collectSlimmingAppliedIds, computeRepairDurationMs, isConsumableCard, isLockedByRepairShop } from "../domain/consumables.ts";
import { SLIMMING_POTION_ID } from "../domain/book-limits.ts";
import { normalizeBookPresets } from "../domain/book-presets.ts";
import type {
  ActiveBuffBadge,
  WidgetInteractionPayload,
  WidgetInteractionResult,
  WidgetRuntimeView,
} from "../domain/types.ts";
import { flyReward } from "../utils/fly-fx.ts";
import { playWidgetCue } from "../utils/sound.js";
import { RESERVED_EVENT_CARD_IDS } from "../pack-ladder.js";
import { isGameDeckCard } from "../book-engine.js";
import { useI18n } from "../i18n/react.jsx";
import "../i18n/dict-ui-book.js";

export interface LiveWorkbenchProps {
  bookState: WidgetEngineBookState | null;
  deckCapacity: number;
  basePages?: number;
  now: number;
  luck: number;
  walletCoins: number;
  ownedCardIds: Set<string>;
  altCardIds: Set<string>;
  owned?: Map<string, number>;
  cardsById?: Map<string, { id: string; name: string; type?: string; rank?: string; number?: string }>;
  unlockedPacks?: Array<{ id: string; name: string }>;
  spellCount?: number;
  dice?: {
    ownsDice?: boolean;
    charges?: number;
    maxCharges?: number;
    nextInMs?: number;
  } | null;
  tutorialStep?: string;
  tutorialStage?: string;
  bookAlert?: string;
  onInteract: (payload: WidgetInteractionPayload, source?: HTMLElement | null) => Promise<{ widget?: WidgetInteractionResult } | null>;
  onOpenBook?: () => void;
  onOpenSpells?: () => void;
  onOpenDiceStage?: () => void;
  onInspectCard?: (cardId: string) => void;
}

export default function LiveWorkbench({
  bookState,
  deckCapacity,
  basePages,
  now,
  luck,
  walletCoins,
  ownedCardIds,
  altCardIds,
  owned,
  cardsById,
  unlockedPacks,
  spellCount = 0,
  dice = null,
  tutorialStep = "done",
  tutorialStage = "done",
  bookAlert = "",
  onInteract,
  onOpenBook,
  onOpenSpells,
  onOpenDiceStage,
  onInspectCard,
}: LiveWorkbenchProps) {
  const { t, tx } = useI18n();
  const [activeDrawerCardId, setActiveDrawerCardId] = useState<string | null>(null);
  const [busyCardId, setBusyCardId] = useState<string | null>(null);
  const [levelUpCardId, setLevelUpCardId] = useState<string | null>(null);
  const [hatchEvent, setHatchEvent] = useState<EggHatchEvent | null>(null);
  const [springBursting, setSpringBursting] = useState(false);
  const [toast, setToast] = useState<{ text: string; tone: "ok" | "warn"; key: number } | null>(null);
  const [passbookOpen, setPassbookOpen] = useState(false);
  const toastLayerRef = useRef<HTMLDivElement | null>(null);

  function showToast(text: string, tone: "ok" | "warn" = "ok") {
    if (!text) return;
    setToast({ text, tone, key: Date.now() });
  }

  useEffect(() => {
    const el = toastLayerRef.current as (HTMLDivElement & { showPopover?: () => void; hidePopover?: () => void }) | null;
    if (!toast) {
      try {
        if (el?.matches?.(":popover-open")) el.hidePopover?.();
      } catch {
        // Ignore browsers without Popover API
      }
      return;
    }
    try {
      if (el?.showPopover && !el.matches(":popover-open")) el.showPopover();
    } catch {
      // Fallback to high z-index
    }
    const t = window.setTimeout(() => setToast(null), toast.tone === "warn" ? 3600 : 2800);
    return () => window.clearTimeout(t);
  }, [toast]);

  const safeBook: WidgetEngineBookState = bookState || { deck: [] };
  const deck = Array.isArray(safeBook.deck) ? safeBook.deck.map(String) : [];

  const collectionMap = useMemo(() => {
    const out: Record<string, number> = {};
    if (!owned) return out;
    for (const [key, copies] of owned.entries()) {
      const idx = key.lastIndexOf("-");
      if (idx > 0 && copies > 0) {
        const cid = key.slice(0, idx);
        const variant = key.slice(idx + 1);
        out[`${cid}|${variant}`] = copies;
      }
    }
    return out;
  }, [owned]);

  const resolvedBasePages = useMemo(() => {
    if (typeof basePages === "number" && basePages > 0) return basePages;
    const rawBase = Number((safeBook as { baseSlots?: number }).baseSlots);
    if (Number.isFinite(rawBase) && rawBase > 0) return rawBase;
    const collectible = [...ownedCardIds].filter((id) => !/^10\d\d$/.test(id) && !id.startsWith("-")).length;
    return collectible >= 60 ? 6 : collectible >= 30 ? 5 : collectible >= 12 ? 4 : 3;
  }, [basePages, ownedCardIds, safeBook]);

  const presetInfo = useMemo(() => {
    const raw = safeBook as unknown as {
      presets?: Parameters<typeof normalizeBookPresets>[0];
      activePresetId?: string;
      deckSwitchCooldownUntil?: number;
    };
    return {
      ...normalizeBookPresets(raw.presets, raw.activePresetId, deck),
      cooldownRemainingMs: Math.max(0, (Number(raw.deckSwitchCooldownUntil) || 0) - now),
    };
  }, [deck, now, safeBook]);

  const evalCtx = useMemo(
    () => ({
      now,
      luck,
      walletCoins,
      basePages: resolvedBasePages,
      ownedCardIds,
      altCardIds,
      collection: collectionMap,
      dice,
    }),
    [altCardIds, collectionMap, dice, luck, now, ownedCardIds, resolvedBasePages, walletCoins],
  );

  const buffEval = useMemo(() => evaluateActiveBuffs(safeBook, evalCtx), [evalCtx, safeBook]);
  const views = useMemo(() => evaluateWidgetViews(safeBook, evalCtx), [evalCtx, safeBook]);

  const mimicCandidates = useMemo<DrawerMimicCandidate[]>(() => {
    const list: DrawerMimicCandidate[] = [];
    for (const slot of buffEval.pipeline.slots) {
      if (slot.cardId === "035" || !isChameleonMimicableCard(slot.cardId)) continue;
      const cat = cardsById?.get(slot.cardId) ?? getCatalogCard(slot.cardId);
      const lvDisp = resolveCardLevelDisplay(slot.cardId, safeBook, buffEval.pipeline);
      list.push({
        cardId: slot.cardId,
        name: cat?.name || slot.cardId,
        rank: cat?.rank,
        number: cat?.number,
        level: lvDisp.baseLevel,
        levelBonus: lvDisp.levelBonus,
        hasAltArt: altCardIds.has(slot.cardId),
        effectLine: PASSIVE_PRIMARY_EFFECTS[slot.cardId] || "",
        subAffixes: slot.subMods.equippedDescriptors,
        active: slot.active,
      });
    }
    return list;
  }, [altCardIds, buffEval.pipeline.slots, cardsById]);
  const currentMimicTargetId = buffEval.pipeline.byCardId.get("035")?.mimicCardId ?? null;

  const ownedDuplicates = useMemo(() => {
    const list: Array<{ cardId: string; name: string; copies: number; rank?: string; number?: string; hasAltArt?: boolean }> = [];
    if (!owned) return list;
    for (const [key, copies] of owned.entries()) {
      if (!key.endsWith("-normal") || copies < 2) continue;
      const cid = key.slice(0, -7);
      const card = cardsById?.get(cid);
      if (card && (card.type === "slot" || card.type === "item")) {
        list.push({ cardId: cid, name: card.name, copies, rank: card.rank, number: card.number, hasAltArt: altCardIds.has(cid) });
      }
    }
    return list;
  }, [altCardIds, cardsById, owned]);

  const ownedCardsList = useMemo(() => {
    const list: DrawerOwnedCard[] = [];
    for (const cid of ownedCardIds) {
      const card = cardsById?.get(cid);
      if (!card || (card.type !== "slot" && card.type !== "item")) continue;
      const copies = (collectionMap[`${cid}|normal`] || 0) + (collectionMap[`${cid}|alt`] || 0);
      list.push({
        cardId: cid,
        name: card.name,
        rank: card.rank,
        number: card.number,
        copies: Math.max(1, copies),
        hasAltArt: altCardIds.has(cid),
        inDeck: deck.includes(cid),
        subAffixes: safeBook.v5Affixes?.[cid]?.unlocked || [],
        equippedAffixIds: safeBook.v5Affixes?.[cid]?.equipped || [],
        lockedByRepair: isLockedByRepairShop(safeBook, cid),
        isDeckCard: isGameDeckCard(card),
        maxed: computeCardLevelById(cid, Number(safeBook.cardExp?.[cid]) || 0).maxed,
      });
    }
    return list;
  }, [altCardIds, cardsById, collectionMap, deck, ownedCardIds, safeBook]);

  const damagedConsumables = useMemo(() => {
    const list: Array<{
      cardId: string;
      name: string;
      remaining: number;
      max: number;
      unitLabel: string;
      repairDurationMs: number;
      rank?: string;
      number?: string;
      hasAltArt?: boolean;
    }> = [];
    const shopSlot = buffEval.pipeline.byCardId.get("036");
    const shopSpeed = buffEval.widgetSpeedMult * (shopSlot?.localSpeedMult ?? 1);
    for (const cid of ownedCardIds) {
      if (!isConsumableCard(cid)) continue;
      const copies = (collectionMap[`${cid}|normal`] || 0) + (collectionMap[`${cid}|alt`] || 0);
      if (owned && copies <= 0) continue;
      const stock = safeBook.consumables?.[cid];
      const spec = CONSUMABLE_SPECS[cid];
      const card = cardsById?.get(cid);
      if (!stock || !spec || stock.lockedByRepair) continue;
      if (stock.remaining >= 0 && stock.remaining < stock.max) {
        list.push({
          cardId: cid,
          name: spec.name,
          remaining: stock.remaining,
          max: stock.max,
          unitLabel: spec.unitLabel,
          repairDurationMs: computeRepairDurationMs(cid, stock.remaining, stock.max, shopSpeed),
          rank: card?.rank,
          number: card?.number,
          hasAltArt: altCardIds.has(cid),
        });
      }
    }
    return list;
  }, [altCardIds, buffEval.pipeline.byCardId, buffEval.widgetSpeedMult, cardsById, collectionMap, owned, ownedCardIds, safeBook.consumables]);

  const severableCards = useMemo(() => {
    const list: Array<{
      cardId: string;
      name: string;
      severed: boolean;
      rank?: string;
      number?: string;
      hasAltArt?: boolean;
      normalCopies: number;
      altCopies: number;
      copies: number;
      currentExp: number;
      maxExp: number;
      expGain: number;
    }> = [];
    for (const cid of ownedCardIds) {
      const card = cardsById?.get(cid);
      const normalCopies = Math.max(0, Number(collectionMap[`${cid}|normal`] || 0));
      const altCopies = Math.max(0, Number(collectionMap[`${cid}|alt`] || 0));
      const copies = normalCopies + altCopies;
      const spec = getCardGrowthSpec(cid);
      const currentExp = Math.max(Math.floor(Number(safeBook.cardExp?.[cid]) || 0), spec?.hatchExp ? Math.floor(eggProgressOf(safeBook, cid)) : 0);
      const maxExp = spec?.maxExp ?? 0;
      if (!card || !isGameDeckCard(card) || RESERVED_EVENT_CARD_IDS.has(cid) || isLockedByRepairShop(safeBook, cid)) continue;
      if (copies < 2 || !spec || currentExp >= maxExp) continue;
      list.push({
        cardId: cid,
        name: card.name,
        severed: false,
        rank: card.rank,
        number: card.number,
        hasAltArt: altCardIds.has(cid),
        normalCopies,
        altCopies,
        copies,
        currentExp,
        maxExp,
        expGain: Math.min(2 + (buffEval.growthExpBonusByCardId[cid] ?? 0), maxExp - currentExp),
      });
    }
    return list;
  }, [altCardIds, cardsById, collectionMap, ownedCardIds, safeBook, buffEval]);

  const activeDrawerView = useMemo(
    () => (activeDrawerCardId ? views.find((v) => v.cardId === activeDrawerCardId) ?? null : null),
    [activeDrawerCardId, views],
  );
  async function dispatchInteract(payload: WidgetInteractionPayload, source: HTMLElement | null) {
    if (busyCardId) return;
    setBusyCardId(payload.cardId);
    try {
      const res = await onInteract(payload, source);
      const w = res?.widget;
      if (w) {
        playWidgetCue(w.soundCue);
        if (w.statusText) showToast(tx(w.statusText), "ok");
        // Note: coin fly celebration is fired once by `adventureCall` in main.jsx (never double-hold HUD!).
        for (const r of w.rewards || []) {
          if (r.kind === "coins") continue;
          flyReward({ kind: r.kind, amount: r.amount, label: r.label ? tx(r.label) : r.label, from: source });
        }
        if (w.expAwards?.some((e) => e.leveledUp)) {
          setLevelUpCardId(payload.cardId);
          window.setTimeout(() => setLevelUpCardId((cur) => (cur === payload.cardId ? null : cur)), 1300);
        }
        if (w.meta?.unifiedHatchAnimation) {
          setHatchEvent({
            cardId: payload.cardId,
            hatchedKind: w.meta.hatchedKind === "birth_card" ? "birth_card" : "master_egg",
            awakeLabel: typeof w.meta.awakeLabel === "string" ? tx(w.meta.awakeLabel) : undefined,
            awakeDetail: typeof w.meta.awakeDetail === "string" ? tx(w.meta.awakeDetail) : undefined,
            bornCardId: typeof w.meta.bornCardId === "string" ? w.meta.bornCardId : undefined,
          });
        }
        if (w.meta?.springAnimation) {
          setSpringBursting(true);
          window.setTimeout(() => setSpringBursting(false), 3200);
        }
      }
      if (payload.action !== "stance" && payload.cardId !== "014") {
        setActiveDrawerCardId(null);
      }
    } catch (err) {
      showToast(friendlyError(err, t, tx), "warn");
    } finally {
      setBusyCardId(null);
    }
  }

  function handleTilePrimary(view: WidgetRuntimeView, source: HTMLElement | null) {
    // 013 Luck Passbook is read-only: open the bankbook page, never call the server.
    if (view.cardId === "013") {
      setPassbookOpen(true);
      return;
    }
    // 025 Risky Dice directly enters the full-screen 3D Dorias casino stage (no invented quick-roll!)
    if (view.cardId === "025") {
      onOpenDiceStage?.();
      return;
    }
    if (view.manifest.mode === "drawer" || view.manifest.mode === "stage") {
      setActiveDrawerCardId(view.cardId);
      return;
    }
    void dispatchInteract({ cardId: view.cardId, action: "primary" }, source);
  }
  const guidedCardId =
    tutorialStage === "harvest_022" || (tutorialStage === "done" && tutorialStep === "harvest")
      ? "022"
      : tutorialStage === "play_bubble"
        ? "585"
        : tutorialStage === "combo_refresh"
          ? "051"
          : null;
  const guidedLabel =
    guidedCardId === "022"
      ? t("领取第一桶金")
      : guidedCardId === "585"
        ? t("按住吹气球撒金币")
        : guidedCardId === "051"
          ? t("龙息刷新 + 淬成红泡！")
          : "";

  const canOpenStage = Boolean(onOpenDiceStage);
  const attentionCount = useMemo(
    () => views.filter((v) => presentTile(v, { luck, canOpenStage }).attention).length,
    [canOpenStage, luck, views],
  );
  const passbookView = views.find((v) => v.cardId === "013") ?? null;

  function handleBuffClick(buff: ActiveBuffBadge) {
    onInspectCard?.(buff.cardId);
  }

  return (
    <>
      <WidgetWorkbench
        buffs={buffEval.badges}
        presetName={tx(presetInfo.presets[presetInfo.activePresetId]?.name || "配置 1")}
        deckCount={deck.length}
        deckCapacity={deckCapacity}
        cooldownRemainingMs={0}
        attentionCount={attentionCount}
        bookAlert={bookAlert}
        now={now}
        onSelectBuff={handleBuffClick}
        onOpenBook={onOpenBook}
        onOpenSpells={onOpenSpells}
        spellCount={spellCount}
      >
        {views.map((view) => (
          <WidgetHalfCard
            key={view.cardId}
            view={view}
            luck={luck}
            canOpenStage={canOpenStage}
            cardId={view.cardId}
            title={view.manifest.shortTitle}
            statusLine={view.statusLine}
            actionLabel={view.actionLabel}
            status={view.status}
            accent={view.manifest.accent}
            icon={view.manifest.icon}
            level={view.level}
            maxLevel={view.maxLevel}
            progressRatio={view.progressRatio}
            progressLabel={view.progressLabel}
            cooldownRemainingMs={view.cooldownRemainingMs}
            hasAltArt={view.hasAltArt}
            springBursting={view.cardId === "004" && springBursting}
            levelUpStamp={levelUpCardId === view.cardId}
            guided={Boolean(guidedCardId && view.cardId === guidedCardId)}
            guideLabel={guidedCardId && view.cardId === guidedCardId ? guidedLabel : ""}
            disabled={busyCardId === view.cardId}
            onAction={(el) => handleTilePrimary(view, el)}
            onInspect={() => onInspectCard?.(view.cardId)}
          />
        ))}
      </WidgetWorkbench>

      {typeof document !== "undefined" &&
        createPortal(
          <div ref={toastLayerRef} popover="manual" className="gi-wtoast-layer" aria-live="polite">
            {toast && (
              <div key={toast.key} role="status" className={"gi-wtoast is-" + toast.tone} onClick={() => setToast(null)}>
                <i className="gi-sparkle" aria-hidden="true" />
                <span><CoinText text={toast.text} /></span>
              </div>
            )}
          </div>,
          document.body,
        )}

      {passbookOpen && (
        <LuckPassbookSheet
          luck={luck}
          floor={buffEval.passbookFloor}
          level={passbookView?.level ?? 1}
          maxLevel={passbookView?.maxLevel ?? 5}
          onClose={() => setPassbookOpen(false)}
        />
      )}

      {activeDrawerView && (
        <WidgetDrawerModal
          key={activeDrawerView.cardId}
          view={activeDrawerView}
          deckViews={views}
          mimicCandidates={activeDrawerView.cardId === "035" ? mimicCandidates : undefined}
          currentMimicTargetId={activeDrawerView.cardId === "035" ? currentMimicTargetId : undefined}
          ownedDuplicates={ownedDuplicates}
          ownedCards={ownedCardsList}
          slimmedCardIds={activeDrawerView.cardId === SLIMMING_POTION_ID ? collectSlimmingAppliedIds(safeBook) : undefined}
          damagedConsumables={damagedConsumables}
          severableCards={severableCards}
          unlockedPacks={unlockedPacks}
          walletCoins={walletCoins}
          busy={Boolean(busyCardId)}
          onSubmit={dispatchInteract}
          onClose={() => setActiveDrawerCardId(null)}
        />
      )}

      <EggHatchOverlay event={hatchEvent} onClose={() => setHatchEvent(null)} />
    </>
  );
}

/** Turn engine / network errors into short player-facing words. */
function friendlyError(
  err: unknown,
  t: (zh: string, vars?: Record<string, string | number>) => string,
  tx: (text: string) => string,
): string {
  const e = err as { code?: string; message?: string } | null;
  const code = e?.code || "";
  if (code === "WIDGET_ON_COOLDOWN" || code === "SANCTUARY_NOT_READY" || code === "NO_CHARGES") return t("还没准备好，等计时走完再来。");
  if (code === "NOT_ENOUGH_COINS") return t("金币不够。");
  if (code === "WIDGET_NOT_IN_DECK") return t("这张卡已不在 Book! 里。");
  const msg = String(e?.message || "").replace(/组件/g, "卡牌");
  return msg ? tx(msg) : t("没能完成，请稍后再试。");
}
