/* ============================================================================
 * GREED ISLAND v2 — Single-Active Book! 3-Preset & Draft Confirmation Engine
 *
 * Rules (Master Construction Plan §四.2):
 *  - Pure single-active deck (no sub-slots).
 *  - 3 saved presets with default names:
 *      preset_1: "日常产出"
 *      preset_2: "孵化成长"
 *      preset_3: "事件对战"
 *  - All card add/remove/reorder/preset switches inside Book! stay in local
 *    `draft` state until player explicitly clicks 【确认配置】.
 *  - On 【确认配置】:
 *      - Cards already active and kept retain their live progress/timers.
 *      - Newly placed OR removed timed-output / rechargeable cards reset to 0:00.
 *      - If any removed/reset card currently holds unclaimed output, UI must
 *        confirm with the specific card names listed.
 *      - Deck change enters a 3-minute swap cooldown (halved to 90s when 099
 *        佣人熊猫 is active in the resulting deck or previously active).
 * ============================================================================ */

import type {
  BookDraftDiff,
  BookDraftResetItem,
  BookPreset,
  BookPresetId,
  WidgetStateEntry,
} from "./types.ts";

export const DECK_SWAP_COOLDOWN_MS = 3 * 60 * 1000; // 3 minutes
export const PANDA_CARD_ID = "099";

export const BOOK_PRESET_IDS: readonly BookPresetId[] = Object.freeze([
  "preset_1",
  "preset_2",
  "preset_3",
]);

export const DEFAULT_PRESET_NAMES: Readonly<Record<BookPresetId, string>> = Object.freeze({
  preset_1: "日常产出",
  preset_2: "孵化成长",
  preset_3: "事件对战",
});

/** Cards whose workbench components run timed accrual / periodic charges. */
export const TIMED_OUTPUT_CARD_IDS: ReadonlySet<string> = new Set([
  "022", "046", "006", "008", "009", "089", "056", "069", "093",
  "049", "051", "096", "099", "585",
  "029", "036", "097", "003", "063",
  "025", "015", "024", "011", "012", "060", "034", "061",
  "037", "038", "039", "040", "041", "042", "043", "044", "045", "007",
]);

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
      const name = typeof src.name === "string" && src.name.trim()
        ? src.name.trim().slice(0, 12)
        : DEFAULT_PRESET_NAMES[id];
      const deck = Array.isArray(src.deck)
        ? Array.from(new Set(src.deck.map(String)))
        : presets[id].deck;
      presets[id] = { id, name, deck };
    }
  }
  // Keep active preset's deck synced with the authoritative active deck.
  if (Array.isArray(currentDeck)) {
    presets[active] = { ...presets[active], deck: Array.from(new Set(currentDeck.map(String))) };
  }
  return { activePresetId: active, presets };
}

export interface DiffDeckContext {
  catalogById?: Map<string, { name?: string }> | Record<string, { name?: string }> | null;
  widgets?: Record<string, WidgetStateEntry> | null;
  vaults?: Record<string, { stored?: number; charges?: number }> | null;
}

function lookupName(
  cardId: string,
  catalogById: DiffDeckContext["catalogById"],
): string {
  if (!catalogById) return cardId;
  const entry = catalogById instanceof Map ? catalogById.get(cardId) : catalogById[cardId];
  return entry?.name ? String(entry.name) : cardId;
}

function inspectUnclaimed(
  cardId: string,
  ctx: DiffDeckContext,
): { hasUnclaimed: boolean; label?: string } {
  const vault = ctx.vaults?.[cardId];
  if (vault && (Number(vault.stored) > 0 || Number(vault.charges) > 0)) {
    const val = Math.max(Number(vault.stored) || 0, Number(vault.charges) || 0);
    return { hasUnclaimed: true, label: `有未领产出 (${val})` };
  }
  const w = ctx.widgets?.[cardId];
  if (w && (Number(w.charges) > 0 || Number(w.progress) >= 1)) {
    return { hasUnclaimed: true, label: "有已就绪产出未领取" };
  }
  return { hasUnclaimed: false };
}

/**
 * Pure diff helper called both by the UI preview before 【确认配置】 and by
 * the server/local persistence engine when committing a deck change.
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
    if (!TIMED_OUTPUT_CARD_IDS.has(cardId)) continue;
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
    if (!TIMED_OUTPUT_CARD_IDS.has(cardId)) continue;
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

export function deckSwapCooldownMs(activeDeck: readonly string[]): number {
  return activeDeck.includes(PANDA_CARD_ID)
    ? Math.floor(DECK_SWAP_COOLDOWN_MS / 2)
    : DECK_SWAP_COOLDOWN_MS;
}

export interface CommitPresetInput {
  presetId: BookPresetId;
  deck: string[];
  presetName?: string;
  now?: number;
  ignoreCooldown?: boolean;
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
 * Mutates `bookState` presets, deck, cooldown, and timed widget resets cleanly.
 * Kept cards NEVER lose their timer/progress; added & removed timed cards reset to 0:00.
 */
export function commitBookPresetDraft(
  bookState: {
    deck?: string[];
    activePresetId?: BookPresetId;
    presets?: Record<BookPresetId, BookPreset>;
    deckSwitchCooldownUntil?: number;
    widgets?: Record<string, WidgetStateEntry>;
    vaults?: Record<string, Record<string, unknown>>;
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

  const diff = diffDeckResetImpact(committedDeck, draftDeck, {
    catalogById: ctx.catalogById,
    widgets: bookState.widgets ?? ctx.widgets,
    vaults: (bookState.vaults as DiffDeckContext["vaults"]) ?? ctx.vaults,
  });

  const cooldownUntil = Math.max(0, Number(bookState.deckSwitchCooldownUntil) || 0);
  const deckRosterChanged = diff.addedIds.length > 0 || diff.removedIds.length > 0;
  if (!input.ignoreCooldown && deckRosterChanged && cooldownUntil > now) {
    return {
      ok: false,
      errorCode: "DECK_SWAP_COOLDOWN",
      cooldownRemainingMs: cooldownUntil - now,
      diff,
      activePresetId: norm.activePresetId,
      presets: norm.presets,
      deckSwitchCooldownUntil: cooldownUntil,
    };
  }

  // Update presets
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

  // Reset ONLY newly added or removed timed widgets; keep unchanged cards intact!
  if (!bookState.widgets || typeof bookState.widgets !== "object") {
    bookState.widgets = {};
  }
  for (const item of diff.resetItems) {
    const prev = bookState.widgets[item.cardId];
    bookState.widgets[item.cardId] = {
      cardId: item.cardId,
      stance: prev?.stance,
      targetCardId: prev?.targetCardId ?? null,
      hatched: prev?.hatched ?? false,
      progress: 0,
      charges: 0,
      accrualAt: now,
      cooldownUntil: 0,
      lastTriggeredAt: 0,
      custom: prev?.custom ? { ...prev.custom } : {},
    };
  }

  // Only start 3-min swap cooldown when actual card membership changes (and there was an active deck or new cards added)
  const nextCooldownUntil =
    deckRosterChanged && committedDeck.length > 0
      ? now + deckSwapCooldownMs([...committedDeck, ...draftDeck])
      : cooldownUntil;

  bookState.activePresetId = targetPresetId;
  bookState.presets = nextPresets;
  bookState.deck = draftDeck;
  bookState.deckSwitchCooldownUntil = nextCooldownUntil;

  return {
    ok: true,
    diff,
    activePresetId: targetPresetId,
    presets: nextPresets,
    deckSwitchCooldownUntil: nextCooldownUntil,
  };
}
