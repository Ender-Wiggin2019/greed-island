/* ============================================================================
 * GREED ISLAND v2 — Single-Active Book! 3-Preset & Zero-CD Draft Engine (v6)
 *
 * Rules:
 *  - Pure single-active deck with 3 player-renameable presets.
 *  - Default neutral preset names (never preach/dictate playstyles to the player):
 *      preset_1: "配置 1"
 *      preset_2: "配置 2"
 *      preset_3: "配置 3"
 *  - NO global 3-minute swap cooldown! Reordering left-to-right, testing combos,
 *    slotting consumables, and switching presets are instant and frictionless.
 *  - Progress protection split:
 *      - Short-cycle timed output cards (e.g. 022, 046, 006, 009, 069, 093):
 *        removed/added resets the current unclaimed cycle (with confirm prompt).
 *        Reordering without removal NEVER resets anything!
 *      - Long-cycle sanctuaries & eggs (005, 007, 012, 017, 029, 031, 036, 037-045):
 *        removing from Book! PAUSES progress cleanly without wiping hours of work!
 * ============================================================================ */

import type {
  BookDraftDiff,
  BookDraftResetItem,
  BookPreset,
  BookPresetId,
  WidgetStateEntry,
} from "./types.ts";
import { PAUSE_PRESERVE_CARD_IDS } from "./card-tags.ts";
import { readChargeAccrualLedger } from "./accrual-ledger.ts";
import { LEGACY_POND_CAP, POND_CAP, POND_LEGACY_MODE, pondFishAfterCycles, pondGrowthMode } from "./staged-production.ts";
import { cardRegistry, preserveCooldownUntil } from "../cards/index.ts";

/** Global 3-minute deck swap cooldown removed in v6 for fluid combo play. */
export const DECK_SWAP_COOLDOWN_MS = 0;
export const PANDA_CARD_ID = "099";

export const BOOK_PRESET_IDS: readonly BookPresetId[] = Object.freeze([
  "preset_1",
  "preset_2",
  "preset_3",
]);

export const DEFAULT_PRESET_NAMES: Readonly<Record<BookPresetId, string>> = Object.freeze({
  preset_1: "配置 1",
  preset_2: "配置 2",
  preset_3: "配置 3",
});

/** Legacy prescriptive preset names silently migrated to neutral names on load */
const LEGACY_PRESET_NAMES: Readonly<Record<BookPresetId, string>> = Object.freeze({
  preset_1: "日常产出",
  preset_2: "孵化成长",
  preset_3: "事件对战",
});

/** Short-cycle timed output cards whose unclaimed output resets if removed from Book! */
export const TIMED_OUTPUT_CARD_IDS: ReadonlySet<string> = new Set([
  "022",
  "046",
  "006",
  "008",
  "009",
  "051",
  "056",
  "069",
  "078",
  "089",
  "093",
  "096",
  "097",
  "099",
  "003",
  "023",
  "059",
  "060",
  "063",
  "585",
  "673",
]);

/** Base wall-clock intervals used only when the caller cannot provide the
 * already-evaluated old-deck intervals. Runtime callers should pass
 * `shortCycleByCardId` so auras, haste affixes, Kiton, and real capacity caps
 * are respected. */
export const SHORT_ACCRUAL_INTERVAL_MS: Readonly<Record<string, number>> = Object.freeze({
  ...cardRegistry.deriveShortAccrualIntervals(),
  "006": 4 * 60_000,
  "008": 4 * 60_000,
  "003": 6 * 60_000,
  "023": 8 * 60_000,
});

export function createDefaultPresets(initialDeck: string[] = []): Record<BookPresetId, BookPreset> {
  const safeDeck = Array.isArray(initialDeck) ? initialDeck.map(String) : [];
  return {
    preset_1: { id: "preset_1", name: DEFAULT_PRESET_NAMES.preset_1, deck: [...safeDeck] },
    preset_2: { id: "preset_2", name: DEFAULT_PRESET_NAMES.preset_2, deck: [] },
    preset_3: { id: "preset_3", name: DEFAULT_PRESET_NAMES.preset_3, deck: [] },
  };
}

export function normalizeBookPresets(
  rawPresets: Partial<Record<BookPresetId, Partial<BookPreset>>> | null | undefined,
  activePresetId: string | undefined,
  currentDeck: string[] = [],
): { activePresetId: BookPresetId; presets: Record<BookPresetId, BookPreset> } {
  const active: BookPresetId = BOOK_PRESET_IDS.includes(activePresetId as BookPresetId)
    ? (activePresetId as BookPresetId)
    : "preset_1";
  const presets = createDefaultPresets(currentDeck);
  if (rawPresets && typeof rawPresets === "object") {
    for (const id of BOOK_PRESET_IDS) {
      const src = rawPresets[id];
      if (!src || typeof src !== "object") continue;
      const rawName = typeof src.name === "string" ? src.name.trim().slice(0, 12) : "";
      const name =
        !rawName || rawName === LEGACY_PRESET_NAMES[id]
          ? DEFAULT_PRESET_NAMES[id]
          : rawName;
      const deck = Array.isArray(src.deck)
        ? Array.from(new Set(src.deck.map(String)))
        : presets[id].deck;
      presets[id] = { id, name, deck };
    }
  }
  if (Array.isArray(currentDeck)) {
    presets[active] = { ...presets[active], deck: Array.from(new Set(currentDeck.map(String))) };
  }
  return { activePresetId: active, presets };
}

/** Renames one preset cleanly (player-controlled custom naming). */
export function renameBookPreset(
  bookState: {
    deck?: string[];
    activePresetId?: BookPresetId;
    presets?: Record<BookPresetId, BookPreset>;
  },
  presetId: BookPresetId,
  newName: string,
): Record<BookPresetId, BookPreset> {
  const norm = normalizeBookPresets(bookState.presets, bookState.activePresetId, bookState.deck || []);
  const target: BookPresetId = BOOK_PRESET_IDS.includes(presetId) ? presetId : norm.activePresetId;
  const cleaned = String(newName || "").trim().slice(0, 12) || DEFAULT_PRESET_NAMES[target];
  norm.presets[target] = { ...norm.presets[target], name: cleaned };
  bookState.presets = norm.presets;
  bookState.activePresetId = norm.activePresetId;
  return norm.presets;
}

/** Removes a depleted consumable card cleanly from active deck and every preset (zero ghost cards). */
export function purgeCardFromAllPresets(
  bookState: {
    deck?: string[];
    activePresetId?: BookPresetId;
    presets?: Record<BookPresetId, BookPreset>;
    cushionTargetId?: string | null;
  },
  cardId: string,
): void {
  const id = String(cardId);
  if (Array.isArray(bookState.deck)) {
    bookState.deck = bookState.deck.map(String).filter((c) => c !== id);
  }
  if (bookState.presets && typeof bookState.presets === "object") {
    for (const pid of BOOK_PRESET_IDS) {
      const preset = bookState.presets[pid];
      if (preset && Array.isArray(preset.deck)) {
        preset.deck = preset.deck.map(String).filter((c) => c !== id);
      }
    }
  }
  if (bookState.cushionTargetId === id) {
    bookState.cushionTargetId = null;
  }
}

export interface DiffDeckContext {
  catalogById?: Map<string, { name?: string }> | Record<string, { name?: string }> | null;
  widgets?: Record<string, WidgetStateEntry> | null;
  vaults?: Record<string, { stored?: number; charges?: number }> | null;
  /** Pre-change effective speed multiplier per card ID so paused/kept sanctuaries & eggs preserve boosted elapsed time. */
  speedByCardId?: ReadonlyMap<string, number> | Record<string, number> | null;
  /**
   * Pre/post-change wall-clock accrual details for short-cycle cards.
   *
   * `oldIntervalMs` must be the effective interval under the committed deck;
   * `nextIntervalMs` is the interval after applying the draft deck. Supplying
   * both lets a reorder preserve the fractional cycle without replaying the
   * whole old elapsed span at the new speed. `maxCharges` is the real old
   * storage cap (including 099, sub-affix, and solo-card modifiers), while the
   * custom fields describe 008's fish pool.
   *
   * This is deliberately data-only so adventure-actions can pass values from
   * its existing pipeline evaluation without creating a widgets-engine cycle.
   */
  shortCycleByCardId?: ReadonlyMap<string, ShortCycleAccrual> | Record<string, ShortCycleAccrual> | null;
}

export interface ShortCycleAccrual {
  oldIntervalMs: number;
  nextIntervalMs?: number;
  maxCharges?: number;
  maxCustomValue?: number;
  customGrowthPerCycle?: number;
}

function lookupSpeed(cardId: string, speedByCardId: DiffDeckContext["speedByCardId"]): number {
  if (!speedByCardId) return 1;
  const raw =
    speedByCardId instanceof Map
      ? speedByCardId.get(cardId)
      : (speedByCardId as Record<string, number>)[cardId];
  const n = Number(raw);
  return Number.isFinite(n) && n > 0 ? Math.max(0.25, n) : 1;
}

function lookupShortCycle(
  cardId: string,
  shortCycleByCardId: DiffDeckContext["shortCycleByCardId"],
): ShortCycleAccrual | undefined {
  if (!shortCycleByCardId) return undefined;
  const raw =
    shortCycleByCardId instanceof Map
      ? shortCycleByCardId.get(cardId)
      : (shortCycleByCardId as Record<string, ShortCycleAccrual>)[cardId];
  if (!raw || typeof raw !== "object") return undefined;
  const oldIntervalMs = Number(raw.oldIntervalMs);
  if (!Number.isFinite(oldIntervalMs) || oldIntervalMs <= 0) return undefined;
  const nextIntervalMs = Number(raw.nextIntervalMs);
  const maxCharges = Number(raw.maxCharges);
  const maxCustomValue = Number(raw.maxCustomValue);
  const customGrowthPerCycle = Number(raw.customGrowthPerCycle);
  return {
    oldIntervalMs: Math.max(1, Math.round(oldIntervalMs)),
    ...(Number.isFinite(nextIntervalMs) && nextIntervalMs > 0
      ? { nextIntervalMs: Math.max(1, Math.round(nextIntervalMs)) }
      : {}),
    ...(Number.isFinite(maxCharges) && maxCharges >= 0 ? { maxCharges: Math.floor(maxCharges) } : {}),
    ...(Number.isFinite(maxCustomValue) && maxCustomValue >= 0 ? { maxCustomValue: Math.floor(maxCustomValue) } : {}),
    ...(Number.isFinite(customGrowthPerCycle) && customGrowthPerCycle > 0
      ? { customGrowthPerCycle: Math.floor(customGrowthPerCycle) }
      : {}),
  };
}

function lookupName(cardId: string, catalogById: DiffDeckContext["catalogById"]): string {
  if (!catalogById) return cardId;
  const entry = catalogById instanceof Map ? catalogById.get(cardId) : catalogById[cardId];
  return entry?.name ? String(entry.name) : cardId;
}

function inspectUnclaimed(
  cardId: string,
  ctx: DiffDeckContext,
): { hasUnclaimed: boolean; label?: string } {
  if (PAUSE_PRESERVE_CARD_IDS.has(cardId)) {
    return { hasUnclaimed: false };
  }
  // Full earned charges/vault coins are preserved across preset switches;
  // only warn for 069 长老的生发药 whose continuous growth streak resets to 0 on removal.
  if (cardId === "069") {
    const hairStacks = Number(ctx.widgets?.["069"]?.custom?.hairStacks) || 0;
    if (hairStacks > 0) {
      return { hasUnclaimed: true, label: `撤下将清空连涨层数 (${hairStacks})` };
    }
  }
  return { hasUnclaimed: false };
}

/**
 * Pure diff helper called both by the UI preview before 【确认配置】 and by
 * the persistence engine when committing a deck change.
 * Long-cycle sanctuaries & eggs pause instead of resetting.
 */
export function diffDeckResetImpact(
  committedDeck: readonly string[],
  draftDeck: readonly string[],
  ctx: DiffDeckContext = {},
): BookDraftDiff {
  const before = committedDeck.map(String);
  const after = draftDeck.map(String);
  const beforeSet = new Set(before);
  const afterSet = new Set(after);

  const keptIds = after.filter((id) => beforeSet.has(id));
  const addedIds = after.filter((id) => !beforeSet.has(id));
  const removedIds = before.filter((id) => !afterSet.has(id));

  const orderChanged =
    before.length !== after.length || before.some((id, i) => after[i] !== id);
  const changed = orderChanged || addedIds.length > 0 || removedIds.length > 0;

  const resetItems: BookDraftResetItem[] = [];
  for (const cardId of removedIds) {
    if (!TIMED_OUTPUT_CARD_IDS.has(cardId) || PAUSE_PRESERVE_CARD_IDS.has(cardId)) continue;
    const unclaimed = inspectUnclaimed(cardId, ctx);
    resetItems.push({
      cardId,
      cardName: lookupName(cardId, ctx.catalogById),
      reason: "removed",
      hasUnclaimedOutput: unclaimed.hasUnclaimed,
      unclaimedLabel: unclaimed.label,
    });
  }
  for (const cardId of addedIds) {
    if (!TIMED_OUTPUT_CARD_IDS.has(cardId) || PAUSE_PRESERVE_CARD_IDS.has(cardId)) continue;
    resetItems.push({
      cardId,
      cardName: lookupName(cardId, ctx.catalogById),
      reason: "added",
      hasUnclaimedOutput: false,
    });
  }

  return {
    changed,
    keptIds,
    addedIds,
    removedIds,
    resetItems,
    hasUnclaimedLoss: resetItems.some((item) => item.hasUnclaimedOutput),
  };
}

export function deckSwapCooldownMs(_activeDeck: readonly string[]): number {
  return 0;
}

export interface CommitPresetInput {
  presetId: BookPresetId;
  deck: string[];
  presetName?: string;
  now?: number;
  ignoreCooldown?: boolean;
  /** Save the named preset without replacing the currently active Book! deck. */
  activatePreset?: boolean;
}

export interface CommitPresetResult {
  ok: boolean;
  errorCode?: "DECK_SWAP_COOLDOWN";
  cooldownRemainingMs?: number;
  diff: BookDraftDiff;
  activePresetId: BookPresetId;
  presets: Record<BookPresetId, BookPreset>;
  deckSwitchCooldownUntil: number;
}

/**
 * Commits Book! deck & preset changes with ZERO global swap cooldown.
 * `activatePreset: false` is an edit-only commit for an inactive preset. It
 * updates that preset's saved deck and name while leaving the live deck,
 * activePresetId, and all runtime timers untouched. A later explicit commit
 * with `activatePreset: true` performs the normal runtime rebase.
 * - Kept cards preserve exact live timers/charges (reordering never resets anything!).
 * - Short-cycle added/removed timed output cards reset cleanly.
 * - Long-cycle sanctuaries & eggs snapshot their elapsed ms on removal and resume
 *   from the exact paused elapsed ms when re-added!
 */
export function commitBookPresetDraft(
  bookState: {
    deck?: string[];
    activePresetId?: BookPresetId;
    presets?: Record<BookPresetId, BookPreset>;
    deckSwitchCooldownUntil?: number;
    widgets?: Record<string, WidgetStateEntry>;
    vaults?: Record<string, Record<string, unknown>>;
    altMeter?: { value: number; max: number; lastAccrualAt: number };
  },
  input: CommitPresetInput,
  ctx: DiffDeckContext = {},
): CommitPresetResult {
  const now = Number.isFinite(Number(input.now)) ? Number(input.now) : Date.now();
  const committedDeck = Array.isArray(bookState.deck) ? bookState.deck.map(String) : [];
  const draftDeck = Array.from(new Set((input.deck || []).map(String)));
  const norm = normalizeBookPresets(bookState.presets, bookState.activePresetId, committedDeck);
  const targetPresetId: BookPresetId = BOOK_PRESET_IDS.includes(input.presetId)
    ? input.presetId
    : norm.activePresetId;

  const keepActiveDeck = input.activatePreset === false && targetPresetId !== norm.activePresetId;
  const diff = diffDeckResetImpact(keepActiveDeck ? norm.presets[targetPresetId].deck : committedDeck, draftDeck, {
    catalogById: ctx.catalogById,
    widgets: bookState.widgets ?? ctx.widgets,
    vaults: (bookState.vaults as DiffDeckContext["vaults"]) ?? ctx.vaults,
  });

  const nextPresets: Record<BookPresetId, BookPreset> = {
    preset_1: { ...norm.presets.preset_1, deck: [...norm.presets.preset_1.deck] },
    preset_2: { ...norm.presets.preset_2, deck: [...norm.presets.preset_2.deck] },
    preset_3: { ...norm.presets.preset_3, deck: [...norm.presets.preset_3.deck] },
  };
  const nextName =
    typeof input.presetName === "string" && input.presetName.trim()
      ? input.presetName.trim().slice(0, 12)
      : nextPresets[targetPresetId].name;
  nextPresets[targetPresetId] = {
    id: targetPresetId,
    name: nextName,
    deck: [...draftDeck],
  };

  // Editing an inactive preset must never rebase live timers or replace the
  // main Book! deck. The caller still receives the edit diff for UI feedback,
  // but runtime state remains byte-for-byte on the active configuration.
  if (keepActiveDeck) {
    bookState.activePresetId = norm.activePresetId;
    bookState.presets = nextPresets;
    bookState.deck = committedDeck;
    bookState.deckSwitchCooldownUntil = 0;
    return {
      ok: true,
      diff,
      activePresetId: norm.activePresetId,
      presets: nextPresets,
      deckSwitchCooldownUntil: 0,
    };
  }

  if (!bookState.widgets || typeof bookState.widgets !== "object") {
    bookState.widgets = {};
  }

  // 1. Short-cycle timed cards: bank any already-earned full charges up to `now` before re-anchoring.
  //    The caller supplies the old deck's effective interval/cap when available;
  //    the fallback keeps legacy callers deterministic but cannot know auras.
  const derivedBaseCaps = cardRegistry.deriveBaseCaps();
  const defaultShortCycleMax = (cardId: string): number => {
    if (derivedBaseCaps[cardId] != null) return derivedBaseCaps[cardId];
    if (cardId === "006") return 6;
    return 3;
  };
  for (const item of diff.resetItems) {
    const prev = bookState.widgets[item.cardId];
    const accrual = lookupShortCycle(item.cardId, ctx.shortCycleByCardId);
    const interval = accrual?.oldIntervalMs ?? SHORT_ACCRUAL_INTERVAL_MS[item.cardId];
    const prevAnchor = Number(prev?.accrualAt);
    const elapsed = Number.isFinite(prevAnchor) && prevAnchor > 0 ? Math.max(0, now - prevAnchor) : 0;
    const baseCharges = Math.max(0, Math.floor(Number(prev?.charges) || 0));
    const nextCustom = prev?.custom ? { ...prev.custom } : {};
    // Charge producers keep old-layout value in a separate provenance ledger.
    // Preserve it when the generic removed-card rebind recreates the widget;
    // otherwise the exact checkpoint made immediately before this function
    // would be discarded for cards left out of the next deck.
    const accrualLedger = readChargeAccrualLedger(prev);
    let preservedCharges = baseCharges;
    if (item.cardId === "008") {
      const fishCount = Math.max(0, Math.floor(Number(nextCustom.fishCount) || 0));
      if (fishCount > 0 && interval && item.reason === "removed") {
        const growthMode = pondGrowthMode({ cardId: "008", custom: nextCustom });
        const maxFish = growthMode === POND_LEGACY_MODE
          ? LEGACY_POND_CAP
          : (accrual?.maxCustomValue ?? POND_CAP);
        const grown = pondFishAfterCycles(fishCount, Math.floor(elapsed / interval), {
          maxFish,
          mode: growthMode,
        });
        nextCustom.fishCount = grown;
      }
    } else if (item.cardId === "059") {
      if (item.reason === "removed") {
        const prevMin = Math.max(0, Math.floor(Number(nextCustom.storedMin) || 0));
        nextCustom.storedMin = Math.min(20, prevMin + Math.floor(elapsed / (2 * 60_000)));
      }
    } else if (interval && item.reason === "removed") {
      const maxBank = Math.max(accrual?.maxCharges ?? defaultShortCycleMax(item.cardId), Math.min(baseCharges, Number(nextCustom.offlineCharges) || 0));
      const earned = Math.floor(elapsed / interval);
      preservedCharges = Math.min(maxBank, baseCharges + earned);
    }
    if (interval && item.reason === "removed" && item.cardId !== "008" && item.cardId !== "059") {
      preservedCharges = Math.min(Math.max(accrual?.maxCharges ?? defaultShortCycleMax(item.cardId), Number(nextCustom.offlineCharges) || 0), preservedCharges);
    }
    bookState.widgets[item.cardId] = {
      cardId: item.cardId,
      ...(accrualLedger ? { accrualLedger } : {}),
      stance: prev?.stance,
      targetCardId: prev?.targetCardId ?? null,
      hatched: prev?.hatched ?? false,
      progress: 0,
      charges: preservedCharges,
      accrualAt: now,
      cooldownUntil: preserveCooldownUntil(prev?.cooldownUntil),
      lastTriggeredAt: prev?.lastTriggeredAt ?? 0,
      custom: nextCustom,
    };
  }

  // 014/015 are manual two-hour workbench actions, not passive timed output.
  // Anchor the first placement once, while preserving an existing entry (and
  // therefore any already-earned charge) across removal/re-add and reorder.
  for (const cardId of ["014", "015"]) {
    if (!diff.addedIds.includes(cardId) || bookState.widgets[cardId]) continue;
    bookState.widgets[cardId] = {
      cardId,
      progress: 0,
      charges: 0,
      accrualAt: now,
      cooldownUntil: now + 2 * 60 * 60_000,
      lastTriggeredAt: 0,
      hatched: false,
      custom: {},
    };
  }

  // A kept short-cycle card can still have changed speed when an aura moves,
  // disappears, or is inserted to its left. Bake whole old-deck cycles now and
  // carry only the fractional remainder into the new interval. Without this
  // checkpoint the next view interprets all historical wall time at the new
  // speed (a reorder silently creates output from before the reorder).
  if (diff.changed && ctx.shortCycleByCardId) {
    for (const cardId of diff.keptIds) {
      const accrual = lookupShortCycle(cardId, ctx.shortCycleByCardId);
      const prev = bookState.widgets[cardId];
      if (!accrual || !prev) continue;
      const oldInterval = accrual.oldIntervalMs;
      const nextInterval = accrual.nextIntervalMs ?? oldInterval;
      const anchor = Number(prev.accrualAt);
      const elapsed = Number.isFinite(anchor) && anchor > 0 ? Math.max(0, now - anchor) : 0;
      const baseCharges = Math.max(0, Math.floor(Number(prev.charges) || 0));
      const nextCustom = prev.custom ? { ...prev.custom } : {};
      const maxCharges = Math.max(accrual.maxCharges ?? defaultShortCycleMax(cardId), Math.min(baseCharges, Number(nextCustom.offlineCharges) || 0));

      if (cardId === "008") {
        const fishCount = Math.max(0, Math.floor(Number(nextCustom.fishCount) || 0));
        const growthMode = pondGrowthMode({ cardId: "008", custom: nextCustom });
        const maxFish = growthMode === POND_LEGACY_MODE
          ? LEGACY_POND_CAP
          : (accrual.maxCustomValue ?? POND_CAP);
        if (fishCount > 0) {
          nextCustom.fishCount = pondFishAfterCycles(fishCount, Math.floor(elapsed / oldInterval), {
            maxFish,
            mode: growthMode,
          });
        }
        const fishFull = Math.max(0, Math.floor(Number(nextCustom.fishCount) || 0)) >= maxFish;
        const remainder = fishFull ? 0 : Math.floor((elapsed % oldInterval) * nextInterval / oldInterval);
        bookState.widgets[cardId] = {
          ...prev,
          accrualAt: fishFull ? now : Math.max(0, now - remainder),
          custom: nextCustom,
        };
        continue;
      }

      const nextCharges = Math.min(maxCharges, baseCharges + Math.floor(elapsed / oldInterval));
      const full = nextCharges >= maxCharges;
      const remainder = full ? 0 : Math.floor((elapsed % oldInterval) * nextInterval / oldInterval);
      bookState.widgets[cardId] = {
        ...prev,
        charges: nextCharges,
        accrualAt: full ? now : Math.max(0, now - remainder),
        custom: nextCustom,
      };
    }
  }

  // 2. Long-cycle sanctuaries & eggs: PAUSE speed-adjusted elapsed ms on remove,
  //    bake accrued elapsed ms on kept cards when deck composition changes (so removing a
  //    speed buff never rolls progress backwards), and RESUME cleanly on add!
  for (const cardId of diff.removedIds) {
    if (!PAUSE_PRESERVE_CARD_IDS.has(cardId)) continue;
    const prev = bookState.widgets[cardId];
    if (!prev) continue;
    const custom = { ...(prev.custom || {}) };
    const anchor = Number(prev.accrualAt);
    const alreadyPaused = Number(custom.pausedElapsedMs) || 0;
    const delta = Number.isFinite(anchor) && anchor > 0 ? Math.max(0, now - anchor) : 0;
    const speed = lookupSpeed(cardId, ctx.speedByCardId);
    custom.pausedElapsedMs = alreadyPaused + Math.round(delta * speed);
    custom.isPaused = true;
    bookState.widgets[cardId] = {
      ...prev,
      accrualAt: now,
      custom,
    };
  }
  if (diff.changed && ctx.speedByCardId) {
    for (const cardId of diff.keptIds) {
      if (!PAUSE_PRESERVE_CARD_IDS.has(cardId)) continue;
      const prev = bookState.widgets[cardId];
      if (!prev) {
        bookState.widgets[cardId] = {
          cardId,
          progress: 0,
          charges: 0,
          accrualAt: now,
          cooldownUntil: 0,
          lastTriggeredAt: 0,
          hatched: false,
          custom: { pausedElapsedMs: 0, isPaused: false },
        };
        continue;
      }
      const custom: Record<string, unknown> = { ...(prev.custom || {}), isPaused: false };
      const anchor = Number(prev.accrualAt);
      const alreadyPaused = Number(custom.pausedElapsedMs) || 0;
      const delta = Number.isFinite(anchor) && anchor > 0 ? Math.max(0, now - anchor) : 0;
      const speed = lookupSpeed(cardId, ctx.speedByCardId);
      custom.pausedElapsedMs = alreadyPaused + Math.round(delta * speed);
      bookState.widgets[cardId] = {
        ...prev,
        accrualAt: now,
        custom,
      };
    }
  }
  for (const cardId of diff.addedIds) {
    if (!PAUSE_PRESERVE_CARD_IDS.has(cardId)) continue;
    const prev = bookState.widgets[cardId];
    if (prev) {
      const custom: Record<string, unknown> = { ...(prev.custom || {}), isPaused: false };
      bookState.widgets[cardId] = {
        ...prev,
        accrualAt: now,
        custom,
      };
    } else {
      bookState.widgets[cardId] = {
        cardId,
        progress: 0,
        charges: 0,
        accrualAt: now,
        cooldownUntil: 0,
        lastTriggeredAt: 0,
        hatched: false,
        custom: { pausedElapsedMs: 0, isPaused: false },
      };
    }
  }

  // 3. 004 美肌温泉: pause/bank passive heat cleanly when unequipped, bake on speed change, and anchor on equip!
  const HOT_SPRING_ID = "004";
  const SPRING_MIN_MS = 60_000;
  if (diff.removedIds.includes(HOT_SPRING_ID)) {
    const prev = bookState.altMeter ?? { value: 0, max: 100, lastAccrualAt: 0 };
    const max = Math.max(1, Math.floor(Number(prev.max) || 100));
    const anchor = Number(prev.lastAccrualAt);
    const speed = lookupSpeed(HOT_SPRING_ID, ctx.speedByCardId);
    const earned = Number.isFinite(anchor) && anchor > 0
      ? Math.floor((Math.max(0, now - anchor) / SPRING_MIN_MS) * 2 * speed)
      : 0;
    bookState.altMeter = {
      value: Math.min(max, Math.max(0, Math.floor(Number(prev.value) || 0)) + earned),
      max,
      lastAccrualAt: 0,
    };
  } else if (diff.addedIds.includes(HOT_SPRING_ID)) {
    const prev = bookState.altMeter ?? { value: 0, max: 100, lastAccrualAt: 0 };
    const max = Math.max(1, Math.floor(Number(prev.max) || 100));
    bookState.altMeter = {
      value: Math.min(max, Math.max(0, Math.floor(Number(prev.value) || 0))),
      max,
      lastAccrualAt: now,
    };
  } else if (diff.keptIds.includes(HOT_SPRING_ID)) {
    const prev = bookState.altMeter ?? { value: 0, max: 100, lastAccrualAt: 0 };
    const max = Math.max(1, Math.floor(Number(prev.max) || 100));
    const baseVal = Math.min(max, Math.max(0, Math.floor(Number(prev.value) || 0)));
    const anchor = Number(prev.lastAccrualAt);
    if (!(Number.isFinite(anchor) && anchor > 0)) {
      bookState.altMeter = { value: baseVal, max, lastAccrualAt: now };
    } else if (diff.changed && ctx.speedByCardId) {
      const speed = lookupSpeed(HOT_SPRING_ID, ctx.speedByCardId);
      const ratePerMin = 2 * Math.max(0.1, speed);
      const whole = Math.floor((Math.max(0, now - anchor) / SPRING_MIN_MS) * ratePerMin);
      const nextVal = Math.min(max, baseVal + whole);
      bookState.altMeter = {
        value: nextVal,
        max,
        lastAccrualAt: nextVal >= max ? now : Math.min(now, anchor + Math.round((whole / ratePerMin) * SPRING_MIN_MS)),
      };
    }
  }

  // 4. Reset 069 长老的生发药 streak if removed (canon flavor: shaves back to 0 when unequipped!)
  if (diff.removedIds.includes("069") && bookState.widgets["069"]) {
    bookState.widgets["069"].custom = {
      ...(bookState.widgets["069"].custom || {}),
      hairStacks: 0,
    };
  }

  bookState.activePresetId = targetPresetId;
  bookState.presets = nextPresets;
  bookState.deck = draftDeck;
  bookState.deckSwitchCooldownUntil = 0;

  return {
    ok: true,
    diff,
    activePresetId: targetPresetId,
    presets: nextPresets,
    deckSwitchCooldownUntil: 0,
  };
}
