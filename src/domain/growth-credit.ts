import { computeCardLevelById, EGG_HATCH_EXP, getCardGrowthSpec, MASTER_EGG_SET } from "../cards/core/growth-curves.ts";
import type { WidgetStateEntry } from "./types.ts";

interface GrowthBook {
  counters?: Record<string, number>;
  cardExp?: Record<string, number>;
  widgets?: Record<string, WidgetStateEntry>;
}

/** Current persisted experience unit is exactly 2x the legacy v3 unit. */
export const EXPERIENCE_SCALE = 2;

/** Convert a legacy/base experience award into current persisted units. */
export function scaleExperience(amount: number): number {
  return Math.max(0, Math.round((Number(amount) || 0) * EXPERIENCE_SCALE));
}

/** Resolve the real unhatched-egg meter across legacy cardExp and v6 widgets. */
export function eggProgressOf(
  bookState: Pick<GrowthBook, "cardExp" | "widgets">,
  cardId: string,
  entry = bookState.widgets?.[cardId],
): number {
  if (entry?.hatched) return EGG_HATCH_EXP;
  const rawExp = Number(bookState.cardExp?.[cardId]);
  const rawProgress = Number(entry?.progress);
  const exp = Number.isFinite(rawExp) ? Math.max(0, Math.floor(rawExp)) : 0;
  const progress = Number.isFinite(rawProgress) ? Math.max(0, rawProgress) : 0;
  return Math.min(EGG_HATCH_EXP, Math.max(exp, progress));
}

/** A fraction belongs to the target, even if the next reward comes from a different source. */
export function carryExperience(
  book: GrowthBook,
  id: string,
  base: number,
  factor = 1,
  /** Flat adjacency bonus, in current experience units, added after factor. */
  bonus = 0,
): number {
  const safeBase = Number(base) || 0;
  const safeBonus = Number(bonus) || 0;
  if (factor === 1 && safeBonus === 0) return safeBase;
  const key = "growth:" + id;
  const counters = book.counters ??= {};
  const total = Math.round((safeBase * factor + safeBonus) * 1000) + Math.max(0, Math.trunc(Number(counters[key]) || 0)) % 1000;
  if (total % 1000) counters[key] = total % 1000;
  else delete counters[key];
  return Math.floor(total / 1000);
}

/**
 * Warmth and duplicate EXP advance the same hatch meter. An egg may already
 * have more warmth than cardExp, e.g. after a potion. Never erase those cells
 * or require a player to earn them again before the next +1 counts.
 */
export function creditCardExperience(book: GrowthBook, id: string, amount: number) {
  const exp = book.cardExp ??= {};
  const before = Math.max(0, Math.floor(Number(exp[id]) || 0));
  const start = Math.max(before, MASTER_EGG_SET.has(id) ? eggProgressOf(book, id) : 0);
  const eggEntry = MASTER_EGG_SET.has(id) ? book.widgets?.[id] : undefined;
  const eggAlreadyHatched = Boolean(eggEntry?.hatched) || before >= EGG_HATCH_EXP;
  // An unhatched egg may not spend post-hatch EXP even when its widget meter
  // has reached the last cell but has not yet emitted the hatch transition.
  const maxExp = MASTER_EGG_SET.has(id) && !eggAlreadyHatched
    ? EGG_HATCH_EXP
    : getCardGrowthSpec(id)?.maxExp ?? Infinity;
  const gain = Math.max(0, Math.min(Math.floor(amount), maxExp - Math.floor(start)));
  const next = Math.floor(start) + gain;
  if (MASTER_EGG_SET.has(id)) {
    const widgets = book.widgets ??= {};
    const egg = widgets[id] ??= { cardId: id, progress: 0, hatched: false };
    egg.progress = Math.min(EGG_HATCH_EXP, Number((start + gain).toFixed(3)));
    if (egg.progress >= EGG_HATCH_EXP) {
      egg.hatched = true;
      egg.cooldownUntil = 0;
    }
  }
  exp[id] = next;
  const after = computeCardLevelById(
    id,
    next,
    MASTER_EGG_SET.has(id) ? { hatched: Boolean(book.widgets?.[id]?.hatched) } : undefined,
  );
  if (after.maxed && book.counters) delete book.counters["growth:" + id];
  return { ...after, gain };
}

/** Settle a fixed award (already in current units) against the target's remaining growth. */
export function creditFixedExperience(book: GrowthBook, id: string, base: number, flatBonus = 0): number {
  const spec = getCardGrowthSpec(id);
  if (!spec || base <= 0) return 0;
  return creditCardExperience(book, id, base + flatBonus).gain;
}
