import type { CardCatalogEntry } from "./types.ts";
import type { BookPipelineSlotResult } from "./book-pipeline.ts";
import { RESERVED_EVENT_CARD_IDS } from "../pack-ladder.js";
import { PARALLAX_CARD_BY_ID } from "../utils/parallax-cards.ts";

/** The Island's clock is deliberately independent of the host/browser timezone. */
const ISLAND_TZ_OFFSET_MS = 8 * 60 * 60 * 1000;

export type TradeVariant = "normal" | "alt";

export interface TradeShelfEntry {
  cardId: string;
  variant: TradeVariant;
  price: number;
  sold: boolean;
}

export type TradeCatalogCard = Pick<CardCatalogEntry, "id" | "type" | "rank">;

export interface TradeShelfBookState {
  catalogUnlocked?: readonly string[] | null;
  catalogAltUnlocked?: readonly string[] | null;
  /** 014's sever board is an acquisition gate, not a new catalog record. */
  severed?: readonly string[] | null;
}

export type TradeShelfSlot = Pick<
  BookPipelineSlotResult,
  "cardId" | "effectiveLevel" | "effectiveMult" | "active" | "mimicCardId"
>;

export interface MakeTradeShelfInput {
  bookState: TradeShelfBookState | null | undefined;
  catalog: readonly TradeCatalogCard[] | null | undefined;
  now: number;
  random?: () => number;
  slots?: readonly Partial<TradeShelfSlot>[] | null;
}

/**
 * Return the current Antokiba trading day in the shared UTC+8 island clock.
 * The returned key is intentionally ISO-shaped so it is safe to persist.
 */
export function tradeDay(now: number): string {
  const safeNow = finiteNow(now);
  const shifted = new Date(safeNow + ISLAND_TZ_OFFSET_MS);
  return [
    shifted.getUTCFullYear(),
    String(shifted.getUTCMonth() + 1).padStart(2, "0"),
    String(shifted.getUTCDate()).padStart(2, "0"),
  ].join("-");
}

/** Absolute timestamp of the next UTC+8 midnight after `now`. */
export function nextTradeReset(now: number): number {
  const safeNow = finiteNow(now);
  const shifted = new Date(safeNow + ISLAND_TZ_OFFSET_MS);
  return Date.UTC(
    shifted.getUTCFullYear(),
    shifted.getUTCMonth(),
    shifted.getUTCDate() + 1,
    0,
    0,
    0,
    0,
  ) - ISLAND_TZ_OFFSET_MS;
}

function finiteNow(now: number): number {
  const n = Number(now);
  return Number.isFinite(n) ? n : Date.now();
}

function ids(value: readonly string[] | null | undefined): Set<string> {
  return new Set(Array.isArray(value) ? value.map(String) : []);
}

/** IDs whose stereo finish is awarded only by an Island Map minigame. */
const MAP_EXCLUSIVE_CARD_IDS: ReadonlySet<string> = new Set(
  Array.from(PARALLAX_CARD_BY_ID.entries())
    .filter(([, asset]) => Boolean(asset.mapExclusive))
    .map(([cardId]) => String(cardId)),
);

/**
 * Whether a catalog card may appear in the Antokiba regular-card trade pool.
 */
export function isTradeCard(card: TradeCatalogCard | null | undefined): boolean {
  if (!card) return false;
  const id = String(card.id);
  if (card.type !== "slot" && card.type !== "item") return false;
  return !RESERVED_EVENT_CARD_IDS.has(id) && !MAP_EXCLUSIVE_CARD_IDS.has(id);
}

// Base quotes are deliberately separated: even the most expensive normal
// quote remains below the cheapest full-art quote after the strength scale.
const NORMAL_RANK_PRICES: Readonly<Record<string, number>> = Object.freeze({
  H: 500,
  G: 600,
  F: 700,
  E: 800,
  D: 950,
  C: 1_100,
  B: 1_250,
  A: 1_400,
  S: 1_500,
  SS: 1_600,
});

const ALT_RANK_PRICES: Readonly<Record<string, number>> = Object.freeze({
  H: 2_200,
  G: 2_500,
  F: 2_800,
  E: 3_100,
  D: 3_400,
  C: 3_700,
  B: 4_000,
  A: 4_300,
  S: 4_550,
  SS: 4_800,
});

const UNKNOWN_NORMAL_PRICE = 900;
const UNKNOWN_ALT_PRICE = 3_200;
const MAX_SHELF_SLOTS = 3;

function rankOf(card: TradeCatalogCard): string {
  return String(card.rank || "").trim().toUpperCase();
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, Number.isFinite(value) ? value : min));
}

function normalizedRandom(random: () => number): number {
  const value = Number(random());
  if (!Number.isFinite(value)) return 0;
  return clamp(value, 0, 0.999999999);
}

/**
 * Small, bounded quote pressure from the active Book! pipeline. Levels,
 * resolved effect multipliers, active-card count, and explicit copy synergies
 * each contribute a little; the final scale is always 1.00–1.12.
 */
function strengthMultiplier(slots: readonly Partial<TradeShelfSlot>[] | null | undefined): number {
  const active = (Array.isArray(slots) ? slots : []).filter((slot) => slot && slot.active !== false);
  if (active.length === 0) return 1;

  const levelScore = active.reduce(
    (sum, slot) => sum + clamp((Number(slot.effectiveLevel) - 1) / 4, 0, 1),
    0,
  ) / active.length;
  const effectScore = active.reduce(
    (sum, slot) => sum + clamp((Number(slot.effectiveMult) - 1) / 2, 0, 1),
    0,
  ) / active.length;
  const synergyCount = active.filter(
    (slot) => Boolean(slot.mimicCardId) || Number(slot.effectiveMult) > 1.05,
  ).length;
  const synergyScore = synergyCount / active.length;
  const deckScore = Math.min(active.length, 6) / 6;

  return Number(
    clamp(
      1 + levelScore * 0.04 + effectScore * 0.04 + synergyScore * 0.02 + deckScore * 0.02,
      1,
      1.12,
    ).toFixed(3),
  );
}

function quotePrice(card: TradeCatalogCard, variant: TradeVariant, multiplier: number): number {
  const rank = rankOf(card);
  const base = variant === "alt"
    ? (ALT_RANK_PRICES[rank] ?? UNKNOWN_ALT_PRICE)
    : (NORMAL_RANK_PRICES[rank] ?? UNKNOWN_NORMAL_PRICE);
  // The rank anchors are bounded; the small strength multiplier is intentionally
  // applied after the anchor without clipping so SS cards still respond to deck
  // pressure. Five-coin rounding keeps both quiet and max-pressure quotes neat.
  return Math.round((base * multiplier) / 5) * 5;
}

/** A pricing change must never reroll today's shelf or restock sold cards. */
export function repriceTradeShelf(
  offers: readonly TradeShelfEntry[],
  catalog: readonly TradeCatalogCard[],
  slots: MakeTradeShelfInput["slots"],
): TradeShelfEntry[] {
  const multiplier = strengthMultiplier(slots);
  const cards = new Map(catalog.map(card => [String(card.id), card]));
  return offers.map(offer => {
    const card = cards.get(offer.cardId);
    if (offer.sold || !card) return offer;
    return { ...offer, price: quotePrice(card, offer.variant, multiplier) };
  });
}

interface ShelfCandidate {
  card: TradeCatalogCard;
  tier: 0 | 1 | 2;
  variant: TradeVariant;
}

function choose(pool: ShelfCandidate[], random: () => number): ShelfCandidate | null {
  if (pool.length === 0) return null;
  const index = Math.floor(normalizedRandom(random) * pool.length);
  return pool.splice(index, 1)[0] ?? null;
}

/**
 * Build one day's three-card shelf. The function never mutates the save or
 * catalog; callers persist the returned rows and their sold flags themselves.
 * Candidate priority is strict: unseen IDs, then missing full-art finishes,
 * then already recorded normal copies. A card ID is used at most once.
 */
export function makeTradeShelf({
  bookState,
  catalog,
  now: _now,
  random = Math.random,
  slots = [],
}: MakeTradeShelfInput): TradeShelfEntry[] {
  const recorded = ids(bookState?.catalogUnlocked);
  const fullArt = ids(bookState?.catalogAltUnlocked);
  const severed = ids(bookState?.severed);
  const byId = new Map<string, TradeCatalogCard>();
  for (const card of Array.isArray(catalog) ? catalog : []) {
    const id = String(card?.id ?? "");
    if (!id || severed.has(id) || !isTradeCard(card) || byId.has(id)) continue;
    byId.set(id, card);
  }

  const pools: [ShelfCandidate[], ShelfCandidate[], ShelfCandidate[]] = [[], [], []];
  for (const card of byId.values()) {
    const id = String(card.id);
    const tier: 0 | 1 | 2 = !recorded.has(id) ? 0 : !fullArt.has(id) ? 1 : 2;
    pools[tier].push({ card, tier, variant: tier === 1 ? "alt" : "normal" });
  }

  const selected: ShelfCandidate[] = [];
  for (const pool of pools) {
    while (selected.length < MAX_SHELF_SLOTS) {
      const candidate = choose(pool, random);
      if (!candidate) break;
      selected.push(candidate);
    }
    if (selected.length >= MAX_SHELF_SLOTS) break;
  }

  // A new card can occasionally arrive as a full-art while the player still
  // has many unseen IDs. One selected unseen ID receives the single 50% roll;
  // this yields a full-art on roughly half of fresh shelves, not 7/8 of them.
  const unseen = selected.filter((candidate) => candidate.tier === 0);
  if (unseen.length > 0 && normalizedRandom(random) < 0.5) {
    unseen[Math.floor(normalizedRandom(random) * unseen.length)].variant = "alt";
  }

  const multiplier = strengthMultiplier(slots);
  return selected.map(({ card, variant }) => ({
    cardId: String(card.id),
    variant,
    price: quotePrice(card, variant, multiplier),
    sold: false,
  }));
}
