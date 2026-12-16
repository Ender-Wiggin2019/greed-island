import { ECONOMY as E } from "./economy-config.ts";

/** Stored per book, never per deck or per card. All spend and awards are integral. */
export interface EconomyState {
  availableCents: number;
  rubySpend: number;
  stamps: number;
}
type Book = { economy?: EconomyState };
const natural = (n: unknown, max = Number.MAX_SAFE_INTEGER) =>
  Math.min(max, Math.max(0, Math.trunc(Number(n) || 0)));

export function normalizeEconomy(raw?: Partial<EconomyState> | null): EconomyState {
  return {
    availableCents: natural(raw?.availableCents ?? E.initialReturn * 100, E.maxReturn * 100),
    rubySpend: natural(raw?.rubySpend, E.stampSpendCap),
    stamps: natural(raw?.stamps, E.stampsPerVoucher - 1),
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

/**
 * Settles widget coin payouts. Pack-rebate widgets (076/089) draw from the
 * paid-pack return ledger so zero-time pack loops can never self-fund; all
 * timed/active production widgets pay 100% WYSIWYG with zero hidden smoothing.
 */
export function settleWidgetCoins(
  book: Book,
  id: string,
  amount: number,
) {
  if (id === "076" || id === "089") return payReturn(book, amount);
  return amount;
}

export function previewWidgetCoins(
  book: Book,
  id: string,
  amount: number,
) {
  return settleWidgetCoins({ economy: normalizeEconomy(book.economy) }, id, amount);
}
