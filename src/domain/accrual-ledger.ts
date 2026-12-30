/**
 * Provenance for timed output that survives a free Book! rebind.
 *
 * A widget's live `charges` continue to represent output produced by the
 * currently active layout.  When that layout changes, the previous layout's
 * whole and fractional progress is moved here as an exact value.  The ledger
 * intentionally has no capacity of its own: storage capacity remains the
 * card/layout rule, while already produced value remains claimable.
 */

import type { WidgetStateEntry } from "./types.ts";

export const ACCRUAL_LEDGER_VERSION = 1;

export interface ChargeAccrualLedger {
  readonly version: number;
  readonly units: number;
  /** Coin value before claim-time effects (for example a double trigger). */
  readonly coins: number;
}

const EPSILON = 1e-9;

function finiteNonNegative(value: unknown): number {
  const n = Number(value);
  return Number.isFinite(n) ? Math.max(0, n) : 0;
}

/** Normalize an imported/legacy ledger without inventing any progress. */
export function normalizeChargeAccrualLedger(raw: unknown): ChargeAccrualLedger | null {
  if (!raw || typeof raw !== "object") return null;
  const source = raw as Record<string, unknown>;
  const units = finiteNonNegative(source.units);
  const coins = finiteNonNegative(source.coins);
  if (units <= EPSILON || coins <= EPSILON) return null;
  return {
    version: ACCRUAL_LEDGER_VERSION,
    units,
    coins,
  };
}

/** Read the direct field, with a one-time fallback for an early custom-field shape. */
export function readChargeAccrualLedger(entry: WidgetStateEntry | null | undefined): ChargeAccrualLedger | null {
  if (!entry || typeof entry !== "object") return null;
  const direct = normalizeChargeAccrualLedger(entry.accrualLedger);
  if (direct) return direct;
  return normalizeChargeAccrualLedger(entry.custom?.accrualLedger);
}

/** Keep all old value and progress while coalescing repeated same-card swaps. */
export function appendChargeAccrualLedger(
  entry: WidgetStateEntry,
  units: number,
  coins: number,
): ChargeAccrualLedger | null {
  const addedUnits = finiteNonNegative(units);
  const addedCoins = finiteNonNegative(coins);
  const previous = readChargeAccrualLedger(entry);
  const nextUnits = (previous?.units || 0) + addedUnits;
  const nextCoins = (previous?.coins || 0) + addedCoins;
  if (nextUnits <= EPSILON || nextCoins <= EPSILON) {
    clearChargeAccrualLedger(entry);
    return null;
  }
  const next: ChargeAccrualLedger = {
    version: ACCRUAL_LEDGER_VERSION,
    units: nextUnits,
    coins: nextCoins,
  };
  entry.accrualLedger = next;
  // Remove only our old migration location; unrelated custom state is kept.
  if (entry.custom && Object.hasOwn(entry.custom, "accrualLedger")) {
    delete entry.custom.accrualLedger;
  }
  return next;
}

export function clearChargeAccrualLedger(entry: WidgetStateEntry): void {
  delete entry.accrualLedger;
  if (entry.custom && Object.hasOwn(entry.custom, "accrualLedger")) {
    delete entry.custom.accrualLedger;
  }
}

/** Normalize all persisted widget entries on save load. */
export function normalizeWidgetAccrualLedgers(
  widgets: Record<string, WidgetStateEntry> | null | undefined,
): void {
  if (!widgets || typeof widgets !== "object") return;
  for (const entry of Object.values(widgets)) {
    if (!entry || typeof entry !== "object") continue;
    const ledger = readChargeAccrualLedger(entry);
    if (ledger) {
      entry.accrualLedger = ledger;
      if (entry.custom && Object.hasOwn(entry.custom, "accrualLedger")) {
        delete entry.custom.accrualLedger;
      }
    } else {
      clearChargeAccrualLedger(entry);
    }
  }
}
