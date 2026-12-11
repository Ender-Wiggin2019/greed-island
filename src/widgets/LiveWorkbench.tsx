import React, { useMemo, useState } from "react";
import WidgetWorkbench from "./WidgetWorkbench.tsx";
import WidgetHalfCard from "./WidgetHalfCard.tsx";
import WidgetDrawerModal from "./WidgetDrawerModal.tsx";
import EggHatchOverlay, { type EggHatchEvent } from "../components/EggHatchOverlay.tsx";
import {
  evaluateActiveBuffs,
  evaluateWidgetViews,
  type WidgetEngineBookState,
} from "../domain/widgets-engine.ts";
import { CONSUMABLE_SPECS, isConsumableCard } from "../domain/consumables.ts";
import { normalizeBookPresets } from "../domain/book-presets.ts";
import type {
  ActiveBuffBadge,
  WidgetInteractionPayload,
  WidgetInteractionResult,
  WidgetRuntimeView,
} from "../domain/types.ts";
import { celebrateCoins } from "../utils/coin-fx.js";
import { flyReward } from "../utils/fly-fx.ts";
import { playWidgetCue } from "../utils/sound.js";
import { RESERVED_EVENT_CARD_IDS } from "../pack-ladder.js";

export interface LiveWorkbenchProps {
  bookState: WidgetEngineBookState | null;
  deckCapacity: number;
  now: number;
  luck: number;
  walletCoins: number;
  ownedCardIds: Set<string>;
  altCardIds: Set<string>;
  owned?: Map<string, number>;
  cardsById?: Map<string, { id: string; name: string; type?: string }>;
  unlockedPacks?: Array<{ id: string; name: string }>;
  spellCount?: number;
  dice?: {
    ownsDice?: boolean;
    charges?: number;
    maxCharges?: number;
    nextInMs?: number;
  } | null;
  tutorialStep?: string;
  onInteract: (payload: WidgetInteractionPayload, source?: HTMLElement | null) => Promise<{ widget?: WidgetInteractionResult } | null>;
  onOpenBook?: () => void;
  onOpenSpells?: () => void;
  onOpenDiceStage?: () => void;
  onInspectCard?: (cardId: string) => void;
}

export default function LiveWorkbench({
  bookState,
  deckCapacity,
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
  onInteract,
  onOpenBook,
  onOpenSpells,
  onOpenDiceStage,
  onInspectCard,
}: LiveWorkbenchProps) {
  const [activeDrawerCardId, setActiveDrawerCardId] = useState<string | null>(null);
  const [busyCardId, setBusyCardId] = useState<string | null>(null);
  const [levelUpCardId, setLevelUpCardId] = useState<string | null>(null);
  const [hatchEvent, setHatchEvent] = useState<EggHatchEvent | null>(null);
  const [springBursting, setSpringBursting] = useState(false);
  const [feedbackBanner, setFeedbackBanner] = useState<string>("");

  const safeBook: WidgetEngineBookState = bookState || { deck: [] };
  const deck = Array.isArray(safeBook.deck) ? safeBook.deck.map(String) : [];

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
    () => ({ now, luck, walletCoins, ownedCardIds, altCardIds, dice }),
    [altCardIds, dice, luck, now, ownedCardIds, walletCoins],
  );

  const buffEval = useMemo(() => evaluateActiveBuffs(safeBook, evalCtx), [evalCtx, safeBook]);
  const views = useMemo(() => evaluateWidgetViews(safeBook, evalCtx), [evalCtx, safeBook]);

  const ownedDuplicates = useMemo(() => {
    const list: Array<{ cardId: string; name: string; copies: number; rank?: string }> = [];
    if (!owned) return list;
    for (const [key, copies] of owned.entries()) {
      if (!key.endsWith("-normal") || copies < 2) continue;
      const cid = key.slice(0, -7);
      const card = cardsById?.get(cid) as ({ id: string; name: string; type?: string; rank?: string } | undefined);
      if (card && (card.type === "slot" || card.type === "item")) {
        list.push({ cardId: cid, name: card.name, copies, rank: card.rank });
      }
    }
    return list;
  }, [cardsById, owned]);

  const ownedCardsList = useMemo(() => {
    const list: Array<{ cardId: string; name: string; rank?: string; hasAltArt?: boolean; subAffixes?: any[] }> = [];
    for (const cid of ownedCardIds) {
      const card = cardsById?.get(cid) as ({ id: string; name: string; type?: string; rank?: string } | undefined);
      if (!card || (card.type !== "slot" && card.type !== "item")) continue;
      list.push({
        cardId: cid,
        name: card.name,
        rank: card.rank,
        hasAltArt: altCardIds.has(cid),
        subAffixes: safeBook.v5Affixes?.[cid]?.unlocked || [],
      });
    }
    return list;
  }, [altCardIds, cardsById, ownedCardIds, safeBook.v5Affixes]);

  const damagedConsumables = useMemo(() => {
    const list: Array<{ cardId: string; name: string; remaining: number; max: number; unitLabel: string }> = [];
    for (const cid of ownedCardIds) {
      if (!isConsumableCard(cid)) continue;
      const stock = safeBook.consumables?.[cid];
      const spec = CONSUMABLE_SPECS[cid];
      if (!stock || !spec || stock.lockedByRepair) continue;
      if (stock.remaining > 0 && stock.remaining < stock.max) {
        list.push({ cardId: cid, name: spec.name, remaining: stock.remaining, max: stock.max, unitLabel: spec.unitLabel });
      }
    }
    return list;
  }, [ownedCardIds, safeBook.consumables]);

  const severableCards = useMemo(() => {
    const severedSet = new Set(Array.isArray(safeBook.severed) ? safeBook.severed : []);
    const list: Array<{ cardId: string; name: string; severed: boolean }> = [];
    for (const cid of ownedCardIds) {
      const card = cardsById?.get(cid);
      if (!card || card.type !== "slot" || RESERVED_EVENT_CARD_IDS.has(cid)) continue;
      list.push({ cardId: cid, name: card.name, severed: severedSet.has(cid) });
    }
    return list;
  }, [cardsById, ownedCardIds, safeBook.severed]);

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
        if (w.statusText) setFeedbackBanner(w.statusText);
        if (w.coinsDelta > 0) {
          void celebrateCoins({ amount: w.coinsDelta, from: source });
        }
        for (const r of w.rewards || []) {
          if (r.kind === "coins") continue;
          flyReward({ kind: r.kind, amount: r.amount, label: r.label, from: source });
        }
        if (w.expAwards?.some((e) => e.leveledUp)) {
          setLevelUpCardId(payload.cardId);
          window.setTimeout(() => setLevelUpCardId((cur) => (cur === payload.cardId ? null : cur)), 1300);
        }
        if (w.meta?.unifiedHatchAnimation) {
          setHatchEvent({
            cardId: payload.cardId,
            hatchedKind: w.meta.hatchedKind === "birth_card" ? "birth_card" : "master_egg",
            awakeLabel: typeof w.meta.awakeLabel === "string" ? w.meta.awakeLabel : undefined,
            awakeDetail: typeof w.meta.awakeDetail === "string" ? w.meta.awakeDetail : undefined,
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
      if (err instanceof Error && err.message) setFeedbackBanner(err.message);
    } finally {
      setBusyCardId(null);
    }
  }

  function handleTilePrimary(view: WidgetRuntimeView, source: HTMLElement | null) {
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
  void tutorialStep;

  function handleBuffClick(buff: ActiveBuffBadge) {
    onInspectCard?.(buff.cardId);
  }

  return (
    <>
      <WidgetWorkbench
        buffs={buffEval.badges}
        presetName={presetInfo.presets[presetInfo.activePresetId]?.name || "配置 1"}
        deckCount={deck.length}
        deckCapacity={deckCapacity}
        cooldownRemainingMs={0}
        onSelectBuff={handleBuffClick}
        onOpenBook={onOpenBook}
        onOpenSpells={onOpenSpells}
        spellCount={spellCount}
      >
        {views.map((view) => (
          <WidgetHalfCard
            key={view.cardId}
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
            disabled={busyCardId === view.cardId}
            onAction={(el) => handleTilePrimary(view, el)}
            onInspect={() => onInspectCard?.(view.cardId)}
          />
        ))}
      </WidgetWorkbench>

      {feedbackBanner && (
        <div
          role="status"
          style={{
            marginTop: 8,
            padding: "7px 12px",
            borderRadius: "var(--r-pill)",
            background: "var(--panel)",
            border: "var(--line-thin) solid var(--sun)",
            color: "var(--sun-hi)",
            fontSize: 12,
            textAlign: "center",
          }}
        >
          {feedbackBanner}
        </div>
      )}

      <WidgetDrawerModal
        view={activeDrawerView}
        deckViews={views}
        ownedDuplicates={ownedDuplicates}
        ownedCards={ownedCardsList}
        damagedConsumables={damagedConsumables}
        severableCards={severableCards}
        unlockedPacks={unlockedPacks}
        busy={Boolean(busyCardId)}
        onSubmit={dispatchInteract}
        onClose={() => setActiveDrawerCardId(null)}
      />

      <EggHatchOverlay event={hatchEvent} onClose={() => setHatchEvent(null)} />
    </>
  );
}
