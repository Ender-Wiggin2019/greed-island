import { evaluateBookDeck } from "../book-engine.js";
import {
  effectiveShortAccrualIntervalMs,
  evaluateActiveBuffs,
  evaluateWidgetViews,
  getWidgetManifest,
  type EvaluatedBuffModifiers,
  type WidgetEngineBookState,
} from "./widgets-engine.ts";
import { quoteProduction } from "./production-preview.ts";
import { readChargeAccrualLedger } from "./accrual-ledger.ts";

/** Producers whose v6 widget value supersedes the old vault mirror. */
export const MODERN_HARVEST_IDS = Object.freeze(["022", "006", "008", "009", "046"]);

type BookEvaluation = {
  baseSlots?: number;
  vaults?: any[];
  harvestPreview?: {
    base?: number;
    multiplier?: number;
    expectedCoins?: number;
    vaultBase?: number;
    ready?: boolean;
    [key: string]: unknown;
  };
  [key: string]: any;
};

type HarvestBookState = WidgetEngineBookState & {
  schemaVersion?: number;
  tutorial?: { step?: string };
  vaults?: Record<string, unknown>;
};

type IdSet = Set<string> | string[] | readonly string[] | undefined;

export interface HarvestPreviewArgs {
  bookState: HarvestBookState | null | undefined;
  legacyEvaluation?: BookEvaluation | null;
  deck?: string[] | null;
  cardAffixes?: Record<string, unknown> | null;
  ownedCardIds?: IdSet;
  altCardIds?: IdSet;
  catalogById?: Map<string, unknown>;
  walletCoins?: number;
  now?: number;
  buffEval?: EvaluatedBuffModifiers | null;
}

export interface UnifiedHarvestPreview {
  vaults: any[];
  harvestPreview: {
    base: number;
    multiplier: number;
    expectedCoins: number;
    vaultBase: number;
    ready: boolean;
    [key: string]: unknown;
  };
  harvestReady: boolean;
  modernCardIds: string[];
}

function toSet(ids: IdSet): Set<string> {
  return ids instanceof Set ? new Set(ids) : new Set((ids || []).map(String));
}

function isFinitePositive(value: unknown): boolean {
  return Number.isFinite(Number(value)) && Number(value) > 0;
}

/**
 * Keep source selection identical to the claim bridge.  A tutorial 022 with
 * its seeded legacy bank is intentionally still the old +10 source; every
 * other v6 clock/ledger/staged entry is owned by the widget path.
 */
export function isModernHarvestSource(book: HarvestBookState | null | undefined, id: string): boolean {
  if (Number(book?.schemaVersion) < 6) return false;
  const entry = book?.widgets?.[id];
  if (!entry) return false;
  const legacyVault = (book?.vaults?.[id] || {}) as { banked?: number };
  if (id === "022" && book?.tutorial?.step === "harvest" && Number(legacyVault.banked) > 0) return false;
  if (isFinitePositive(entry.accrualAt) || Number(entry.charges) > 0) return true;
  return ["022", "009", "046"].includes(id)
    ? Boolean(readChargeAccrualLedger(entry))
    : Boolean(entry.custom?.stagedValue) || (id === "008" && Number(entry.custom?.fishCount) > 2);
}

function emptyVaultState(raw: unknown, now: number) {
  return {
    ...(raw && typeof raw === "object" ? raw : {}),
    anchor: now,
    banked: 0,
    stored: 0,
    packs: 0,
  };
}

/**
 * Re-run the old combo once with modern producer principals removed. Modern
 * widgets already contain their settled quote (including position strength,
 * fish/wine staging and guaranteed double trigger), so adding them to the old
 * simulation would apply the same source twice.
 */
function legacyOnlyEvaluation(
  state: HarvestBookState,
  modernIds: Set<string>,
  args: HarvestPreviewArgs,
  ownedCardIds: Set<string>,
  altCardIds: Set<string>,
  now: number,
): BookEvaluation {
  const vaults = { ...(state.vaults || {}) };
  for (const id of modernIds) vaults[id] = emptyVaultState(vaults[id], now);
  return (evaluateBookDeck as any)({
    bookState: { ...state, vaults },
    deck: args.deck ?? null,
    cardAffixes: args.cardAffixes ?? null,
    ownedCardIds,
    altCardIds,
    catalogById: args.catalogById || new Map(),
    walletCoins: Number(args.walletCoins) || 0,
    now,
  }) as BookEvaluation;
}

function modernMaxAmount(
  state: WidgetEngineBookState,
  id: string,
  view: any,
  buffs: EvaluatedBuffModifiers,
  ownedCardIds: Set<string>,
  altCardIds: Set<string>,
): number {
  const capacity = Math.max(1, Number(view.maxCharges) || 1);
  if (view.charges >= capacity && view.previewCoins != null) return view.previewCoins;
  const quote = quoteProduction(state, id, buffs, ownedCardIds, altCardIds, capacity);
  if (quote?.fullCoins != null) return quote.fullCoins;
  const charges = Math.max(1, Number(view.charges) || 1);
  return Math.max(0, Math.round((Number(view.previewCoins) || 0) / charges * capacity));
}

function modernVaultView(
  oldView: any,
  view: any,
  state: WidgetEngineBookState,
  buffs: EvaluatedBuffModifiers,
  ownedCardIds: Set<string>,
  altCardIds: Set<string>,
  now: number,
): any {
  const id = String(view.cardId);
  const slot = buffs.pipeline.byCardId.get(id);
  const active = Boolean(slot?.active);
  const amount = active && view.ready ? Math.max(0, Math.round(Number(view.previewCoins) || 0)) : 0;
  const interval = effectiveShortAccrualIntervalMs(id, state, buffs, altCardIds);
  const manifest = getWidgetManifest(id);
  const nominalInterval = Math.max(1, Number(manifest?.cooldownMs) || interval || 1);
  return {
    ...oldView,
    active,
    frozen: !active,
    units: Math.max(0, Math.floor(Number(view.charges) || 0)),
    maxUnits: Math.max(1, Math.floor(Number(view.maxCharges) || 1)),
    amount,
    maxAmount: modernMaxAmount(state, id, view, buffs, ownedCardIds, altCardIds),
    nextInMs: active ? Math.max(0, Math.round(Number(view.etaMs) || 0)) : null,
    intervalMs: nominalInterval,
    speed: Number((nominalInterval / Math.max(1, interval)).toFixed(4)),
    ready: active && amount > 0,
    level: Number(view.level) || oldView.level,
    progressText: view.progressLabel || oldView.progressText,
    unitLabel: oldView.unitLabel,
    packs: oldView.packs || 0,
  };
}

function modernContextState(state: HarvestBookState, deck: string[] | null | undefined): HarvestBookState {
  return deck ? { ...state, deck: deck.map(String) } : state;
}

function normalizedHarvestPreview(raw: BookEvaluation["harvestPreview"] | null | undefined) {
  return {
    ...(raw || {}),
    base: Number(raw?.base) || 0,
    multiplier: Number.isFinite(Number(raw?.multiplier)) ? Number(raw?.multiplier) : 1,
    expectedCoins: Number(raw?.expectedCoins) || 0,
    vaultBase: Number(raw?.vaultBase) || 0,
    ready: Boolean(raw?.ready),
  };
}

/**
 * One read-only adapter for the compatibility vault shape and harvest totals.
 * Legacy-only saves are returned byte-for-byte at the value level; v6 cards
 * are replaced by their widget quote while non-modern vaults keep the old
 * combo simulation. `evaluateWidgetViews` is called once for all five cards.
 */
export function buildHarvestPreview(args: HarvestPreviewArgs): UnifiedHarvestPreview {
  const now = Number.isFinite(Number(args.now)) ? Number(args.now) : Date.now();
  const state = args.bookState;
  const legacy = args.legacyEvaluation || (evaluateBookDeck as any)({
    bookState: state,
    deck: args.deck ?? null,
    cardAffixes: args.cardAffixes ?? null,
    ownedCardIds: toSet(args.ownedCardIds),
    altCardIds: toSet(args.altCardIds),
    catalogById: args.catalogById || new Map(),
    walletCoins: Number(args.walletCoins) || 0,
    now,
  }) as BookEvaluation;
  const legacyVaults = Array.isArray(legacy?.vaults) ? legacy.vaults : [];
  const fallback = {
    vaults: legacyVaults,
    harvestPreview: normalizedHarvestPreview(legacy?.harvestPreview),
    harvestReady: Boolean(legacy?.harvestPreview?.ready),
    modernCardIds: [],
  };
  if (!state || Number(state.schemaVersion) < 6) return fallback;

  const ownedCardIds = toSet(args.ownedCardIds);
  const altCardIds = toSet(args.altCardIds);
  const stateForEval = modernContextState(state, args.deck);
  const buffs = args.buffEval || evaluateActiveBuffs(stateForEval, {
    now,
    ownedCardIds,
    altCardIds,
    walletCoins: Number(args.walletCoins) || 0,
    basePages: Number(legacy.baseSlots) || 3,
  });
  const modernIds = new Set(MODERN_HARVEST_IDS.filter((id) => isModernHarvestSource(stateForEval, id)));
  if (modernIds.size === 0) return fallback;

  const widgetViews = evaluateWidgetViews(stateForEval, {
    now,
    ownedCardIds,
    altCardIds,
    walletCoins: Number(args.walletCoins) || 0,
    basePages: Number(legacy.baseSlots) || 3,
    cardIds: [...MODERN_HARVEST_IDS],
  });
  const widgetById = new Map(widgetViews.map((view) => [String(view.cardId), view]));
  const legacyOnly = legacyOnlyEvaluation(stateForEval, modernIds, args, ownedCardIds, altCardIds, now);
  const legacyPreview = normalizedHarvestPreview(legacyOnly.harvestPreview);
  const legacyById = new Map((legacyOnly.vaults || []).map((view) => [String(view.cardId), view]));
  let modernCoins = 0;
  let modernReady = false;
  const vaults = legacyVaults.map((oldView) => {
    const id = String(oldView.cardId);
    if (!modernIds.has(id)) return legacyById.get(id) || oldView;
    const modern = widgetById.get(id);
    if (!modern) return { ...oldView, amount: 0, ready: false };
    const next = modernVaultView(oldView, modern, stateForEval, buffs, ownedCardIds, altCardIds, now);
    modernCoins += next.amount;
    modernReady ||= next.ready;
    return next;
  });

  const legacyCoins = Math.max(0, Math.round(Number(legacyPreview.expectedCoins) || 0));
  const expectedCoins = legacyCoins + modernCoins;
  const legacyBase = Math.max(0, Math.round(Number(legacyPreview.base) || 0));
  const base = legacyBase + modernCoins;
  const vaultBase = Math.max(0, Math.round(Number(legacyPreview.vaultBase) || 0)) + modernCoins;
  const harvestPreview = {
    ...legacyPreview,
    base,
    multiplier: base > 0 ? Number((expectedCoins / base).toFixed(4)) : 1,
    expectedCoins,
    vaultBase,
    ready: Boolean(legacyPreview.ready || modernReady),
  };
  return {
    vaults,
    harvestPreview,
    harvestReady: harvestPreview.ready,
    modernCardIds: Array.from(modernIds),
  };
}

export function mergeHarvestPreviewIntoEvaluation(evaluation: BookEvaluation, view: UnifiedHarvestPreview): BookEvaluation {
  return {
    ...evaluation,
    vaults: view.vaults,
    harvestPreview: view.harvestPreview,
    expectedBase: view.harvestPreview.base,
    expectedMultiplier: view.harvestPreview.multiplier,
  } as BookEvaluation;
}
