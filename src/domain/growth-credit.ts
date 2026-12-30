import { computeCardLevelById, EGG_HATCH_EXP, MASTER_EGG_SET } from "../cards/core/growth-curves.ts";
import type { WidgetStateEntry } from "./types.ts";

interface GrowthBook {
  counters?: Record<string, number>;
  cardExp?: Record<string, number>;
  widgets?: Record<string, WidgetStateEntry>;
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
export function carryExperience(book: GrowthBook, id: string, base: number, factor: number): number {
  if (factor === 1) return base;
  const key = "growth:" + id;
  const counters = book.counters ??= {};
  const total = Math.round(base * factor * 1000) + Math.max(0, Math.trunc(Number(counters[key]) || 0)) % 1000;
  if (total % 1000) counters[key] = total % 1000;
  else delete counters[key];
  return Math.floor(total / 1000);
}

/**
 * Warmth and duplicate EXP advance the same twelve cells. An egg may already
 * have more warmth than cardExp, e.g. after a potion. Never erase those cells
 * or require a player to earn them again before the next +1 counts.
 */
export function creditCardExperience(book: GrowthBook, id: string, amount: number) {
  const exp = book.cardExp ??= {};
  const before = Math.max(0, Math.floor(Number(exp[id]) || 0));
  let next = before + amount;
  if (MASTER_EGG_SET.has(id)) {
    const widgets = book.widgets ??= {};
    const egg = widgets[id] ??= { cardId: id, progress: 0, hatched: false };
    const start = Math.max(before, eggProgressOf(book, id, egg));
    next = Math.floor(start) + amount;
    egg.progress = Math.min(EGG_HATCH_EXP, Number((start + amount).toFixed(3)));
    if (egg.progress >= EGG_HATCH_EXP) {
      egg.hatched = true;
      egg.cooldownUntil = 0;
    }
  }
  exp[id] = next;
  const after = computeCardLevelById(id, next);
  if (after.maxed && book.counters) delete book.counters["growth:" + id];
  return after;
}
