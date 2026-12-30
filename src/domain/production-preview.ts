import { resolveCardLevelValue } from "../cards/core/growth-curves.ts";
import { productionStrength } from "./effect-scaling.ts";
import { readChargeAccrualLedger } from "./accrual-ledger.ts";
import { fullStageCoins, stagedUnitRate, WINE_LADDER } from "./staged-production.ts";
import {
  chargeAccrualUnitValue,
  effectiveShortAccrualIntervalMs,
  evaluateWidgetViews,
  type WidgetEngineContext,
  widgetDoubleChance,
  type EvaluatedBuffModifiers,
  type WidgetEngineBookState,
} from "./widgets-engine.ts";

export interface ProductionQuote {
  id: string;
  intervalMs: number;
  doubleChance: number;
  strength: number;
  coins: number;
  fullCoins?: number;
}

/** Quote a new unit and, when capacity is known, the whole batch at the current rate. */
export function quoteProduction(
  book: WidgetEngineBookState,
  id: string,
  buffs: EvaluatedBuffModifiers,
  owned: Set<string>,
  alts: Set<string>,
  capacity?: number,
): ProductionQuote | null {
  const slot = buffs.pipeline.byCardId.get(id);
  if (!slot?.active || !slot.isTimedProducer) return null;
  const doubleChance = widgetDoubleChance(buffs, slot);
  const proc = doubleChance === 1 ? 2 : 1;
  const intervalMs = effectiveShortAccrualIntervalMs(id, book, buffs, alts);
  const strength = productionStrength(slot.effectiveMult, buffs.treasuryCoinMult, slot.isTimedProducer, buffs.treasuryPenalty);
  const common = { id, intervalMs, doubleChance, strength };
  if (id === "006" || id === "008" || id === "060") {
    if (id === "060") {
      return {
        ...common,
        coins: Math.round(resolveCardLevelValue(id, slot.effectiveLevel, 24) * strength) * proc,
      };
    }
    const rate = stagedUnitRate(id, slot.effectiveLevel, strength, owned.has("1217"));
    const first = id === "006" ? WINE_LADDER[1] : 2;
    return {
      ...common,
      coins: Math.round(first * rate * proc),
      fullCoins: Math.round(fullStageCoins(id, book.widgets?.[id], rate) * proc),
    };
  }
  // Drafts can include cards which have never been deployed before.
  const state = book.widgets?.[id] ? book : { ...book, widgets: { [id]: { cardId: id } } };
  const unit = chargeAccrualUnitValue(state, id, buffs, owned);
  if (!unit) return null;
  // A claim rounds only the final sum. Old, possibly fractional, units keep
  // their original value and occupy their share of the same storage.
  const stored = capacity != null ? readChargeAccrualLedger(book.widgets?.[id]) : null;
  const fullCoins = capacity == null ? undefined : Math.round(
    ((stored?.coins ?? 0) + Math.max(0, capacity - (stored?.units ?? 0)) * unit) * proc,
  );
  return {
    ...common,
    coins: Math.round(unit * proc),
    fullCoins,
  };
}

export function cycleTime(ms: number, t: (key: string, vars: { m: number; s: number }) => string) {
  const seconds = Math.ceil(ms / 1000);
  const m = Math.floor(seconds / 60);
  const s = seconds % 60;
  return t(m === 0 ? "{s} 秒" : s === 0 ? "{m} 分钟" : "{m} 分 {s} 秒", { m, s });
}


/** Both the live HUD and the compatibility route show exactly the same priced units. */
export function pocketQuote(
  book: WidgetEngineBookState,
  ctx: WidgetEngineContext & { now: number; ownedCardIds: Set<string>; altCardIds: Set<string> },
  buffs: EvaluatedBuffModifiers,
) {
  const id = "022";
  const [view] = evaluateWidgetViews(book, { ...ctx, cardIds: [id] });
  const active = Boolean(buffs.pipeline.byCardId.get(id)?.active && view);
  const maxCharges = Math.max(1, Number(view?.maxCharges) || 3);
  const quote = quoteProduction(book, id, buffs, ctx.ownedCardIds, ctx.altCardIds, maxCharges);
  const intervalMs = quote?.intervalMs ?? effectiveShortAccrualIntervalMs(id, book, buffs, ctx.altCardIds);
  const coinsPerCharge = quote?.coins ?? resolveCardLevelValue(id, 1, 16);
  const charges = active ? Math.max(0, Math.min(maxCharges, Number(view?.charges) || 0)) : 0;
  const isFull = active && charges >= maxCharges;
  const nextInMs = active && !isFull ? Math.max(0, Number(view?.etaMs) || 0) : 0;
  const claimableCoins = charges ? Math.max(0, Math.round(view?.previewCoins ?? charges * coinsPerCharge)) : 0;
  return {
    unlocked: active, activeInBook: active, cardId: id, charges, maxCharges, coinsPerCharge,
    claimableCoins, intervalMs, isFull, nextInMs,
    maxCoins: isFull ? claimableCoins : (quote?.fullCoins ?? maxCharges * coinsPerCharge),
    nextChargeAt: active && nextInMs > 0 ? new Date(ctx.now + nextInMs).toISOString() : null,
    pocketAccrualAt: null,
  };
}
