import type { BookPipelineResult } from "./book-pipeline.ts";
import { ECONOMY as E } from "./economy-config.ts";

/** Stored per book, never per deck or per card. All spend and awards are integral. */
export interface EconomyState {
  availableCents: number;
  rubySpend: number;
  stamps: number;
  recentOutput: number;
  lastOutputAt: number;
}
type Book = { economy?: EconomyState };
const natural = (n: unknown, max = Number.MAX_SAFE_INTEGER) =>
  Math.min(max, Math.max(0, Math.trunc(Number(n) || 0)));

export function normalizeEconomy(raw?: Partial<EconomyState> | null): EconomyState {
  return {
    availableCents: natural(raw?.availableCents ?? E.initialReturn * 100, E.maxReturn * 100),
    rubySpend: natural(raw?.rubySpend, E.stampSpendCap),
    stamps: natural(raw?.stamps, E.stampsPerVoucher - 1),
    recentOutput: Math.min(1e12, Math.max(0, Number(raw?.recentOutput) || 0)),
    lastOutputAt: natural(raw?.lastOutputAt),
  };
}

function ledger(book: Book) {
  return book.economy ??= normalizeEconomy();
}

/** Fund once per paid pack, never for gifts, bonus cards or voucher redemptions. */
export function fundReturns(book: Book, charged: number) {
  const paid = natural(charged);
  if (!paid) return;
  const state = ledger(book);
  state.availableCents = Math.min(E.maxReturn * 100, Math.min(state.availableCents, E.carry * 100) + paid * E.paidPct);
  state.rubySpend = Math.min(E.stampSpendCap, state.rubySpend + paid);
}

export function payReturn(book: Book, requested: number) {
  if (requested <= 0) return requested;
  const state = ledger(book);
  const actual = Math.min(natural(requested), Math.floor(state.availableCents / 100));
  state.availableCents -= actual * 100;
  return actual;
}

export function stampRuby(book: Book, multiplier: number) {
  const state = ledger(book);
  if (state.rubySpend < E.stampCost) return null;
  state.rubySpend -= E.stampCost;
  const added = Math.max(1, natural(multiplier + 1e-5, E.maxStamps));
  state.stamps += added;
  const voucher = state.stamps >= E.stampsPerVoucher;
  if (voucher) state.stamps -= E.stampsPerVoucher;
  return { added, voucher, stamps: state.stamps };
}

// Only links that reach a producing card raise the threshold. Walk left to
// right, so a cycle, a disabled slot or an isolated amplifier adds nothing.
const amplifiers = new Set(["048","001","081","074","040","062","058","7018","unnumbered-antique-clock","030"]);
const producers = new Set(["006","008","009","022","046","069","078","093","099","097","585"]);
export function isProductionThrottledWidget(id: string) {
  return producers.has(id);
}
export function productionDepth(pipe: BookPipelineResult) {
  const depths = new Map<string, number>();
  const effectiveRole = new Map<string, string>();
  for (const slot of pipe.slots) {
    effectiveRole.set(slot.cardId, slot.mimicCardId ?? slot.cardId);
  }
  let best = 0;
  for (const slot of pipe.slots) {
    if (!slot.active) continue;
    let depth = 0;
    for (const edge of pipe.auraLinks) {
      const role = effectiveRole.get(edge.fromCardId) ?? edge.fromCardId;
      if (edge.toCardId !== slot.cardId || !amplifiers.has(role)) continue;
      const previous = depths.get(edge.fromCardId);
      if (previous !== undefined) depth = Math.max(depth, previous + 1);
    }
    depths.set(slot.cardId, depth);
    if (producers.has(slot.cardId)) best = Math.max(best, depth);
  }
  return Math.min(E.maxLinks, best);
}

/** Difference of cumulative yields keeps splitting a harvest at the same
 * instant neutral. Only recent gross production decays, never a player's wallet. */
export function payProduction(book: Book, amount: number, now: number, pipe: BookPipelineResult) {
  if (amount <= 0) return amount;
  const state = ledger(book);
  const k = E.workThreshold + E.workPerLink * productionDepth(pipe);
  const dt = Math.max(0, now - state.lastOutputAt);
  const old = state.recentOutput * Math.exp(-dt / (E.decayMinutes * 60000));
  const curve = (x: number) => Math.floor((x <= k ? x : k * (1 + Math.log(x / k))) + 1e-7);
  state.recentOutput = old + amount;
  state.lastOutputAt = Math.max(state.lastOutputAt, now);
  return curve(state.recentOutput) - curve(old);
}

export function settleWidgetCoins(
  book: Book,
  id: string,
  amount: number,
  now: number,
  pipe: BookPipelineResult,
  opts?: { doubleProc?: boolean },
) {
  if (id === "076" || id === "089") return payReturn(book, amount);
  if (!producers.has(id)) return amount;
  // Double-proc (e.g. 068 vigor potion, fortune sub-affix, 058 retrigger) settles
  // the single base harvest through the curve and pays a true 2x so the curve
  // never silently swallows the player's consumable burst.
  if (opts?.doubleProc && amount >= 2) {
    const base = Math.round(amount / 2);
    return payProduction(book, base, now, pipe) * 2;
  }
  return payProduction(book, amount, now, pipe);
}

export function previewWidgetCoins(
  book: Book,
  id: string,
  amount: number,
  now: number,
  pipe: BookPipelineResult,
  opts?: { doubleProc?: boolean },
) {
  return settleWidgetCoins({ economy: normalizeEconomy(book.economy) }, id, amount, now, pipe, opts);
}

/** Expected payout once recentOutput decays back to 0 (isolates single-harvest tapering from cooldown). */
export function previewRestedWidgetCoins(
  book: Book,
  id: string,
  amount: number,
  now: number,
  pipe: BookPipelineResult,
  opts?: { doubleProc?: boolean },
) {
  const rested = { ...normalizeEconomy(book.economy), recentOutput: 0, lastOutputAt: now };
  return settleWidgetCoins({ economy: rested }, id, amount, now, pipe, opts);
}
