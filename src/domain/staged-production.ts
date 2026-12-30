import { resolveCardLevelValue } from "../cards/core/growth-curves.ts";
import { ECONOMY } from "./economy-config.ts";
import type { WidgetStateEntry } from "./types.ts";

export type StagedId = "006" | "008";
export const WINE_LADDER = [0, 9, 20, 33, 48, 67, 90] as const;
export const POND_CAP = 24;

export function stagedUnitRate(id: StagedId, level: number, strength: number, ownsGalgaida: boolean) {
  const base = resolveCardLevelValue(id, level, id === "006" ? 1 : 7);
  return strength * base * (id === "008" && ownsGalgaida ? 1.25 : 1);
}

interface StageValue {
  version: 1;
  units: number;
  coins: number;
  fraction: number;
  weightedFraction: number;
}

function readStageValue(entry: WidgetStateEntry): StageValue | undefined {
  const v = entry.custom?.stagedValue as StageValue | undefined;
  if (v?.version !== 1 || !Number.isInteger(v.units) || v.units < 0 ||
    !(v.fraction >= 0 && v.fraction < 1) || !Number.isFinite(v.coins) || v.coins < 0 ||
    !Number.isFinite(v.weightedFraction) || v.weightedFraction < 0) return undefined;
  return v;
}

/**
 * Only the new part of a batch uses the new layout. Wine pays the difference
 * between two rungs, fish pay per saleable fish. A partial cycle carries its
 * weighted rate separately so uncorking early cannot sell half of the next rung.
 */
export function stagedOutput(id: StagedId, entry: WidgetStateEntry, now: number, intervalMs: number, rate: number) {
  const wine = id === "006";
  const fish = Math.max(0, Math.floor(Number(entry.custom?.fishCount) || 0));
  const stocked = wine || fish > 0;
  const initial = wine ? Math.max(0, Math.floor(Number(entry.charges) || 0)) : Math.max(0, fish - ECONOMY.pondSeed);
  const step = wine ? 1 : 2;
  const cap = wine ? WINE_LADDER.length - 1 : POND_CAP - ECONOMY.pondSeed;
  const elapsed = stocked ? Math.max(0, now - (Number(entry.accrualAt) || now)) : 0;
  const units = Math.min(cap, initial + step * Math.floor(elapsed / intervalMs));
  const full = units >= cap;
  const fraction = full || !stocked ? 0 : (elapsed % intervalMs) / intervalMs;
  return {
    value: stageValueAt(id, entry, rate, units, fraction), full, stocked,
    fish: !wine && stocked ? units + ECONOMY.pondSeed : 0,
    etaMs: full || !stocked ? 0 : intervalMs - elapsed % intervalMs,
  };
}

/** Value of a full batch if the current production rate holds for the remaining stages. */
export function fullStageCoins(id: StagedId, entry: WidgetStateEntry | undefined, rate: number): number {
  const cap = id === "006" ? WINE_LADDER.length - 1 : POND_CAP - ECONOMY.pondSeed;
  return stageValueAt(id, entry, rate, cap, 0).coins;
}

function stageValueAt(
  id: StagedId, entry: WidgetStateEntry | undefined, rate: number, units: number, fraction: number,
): StageValue {
  const wine = id === "006";
  const step = wine ? 1 : 2;
  const valueAt = (n: number) => wine ? WINE_LADDER[n] : n;
  const stored = entry && readStageValue(entry);
  const prev = stored && stored.units <= units ? stored : undefined;
  const completed = prev?.units ?? 0;
  let coins = (prev?.coins ?? 0) + (valueAt(units) - valueAt(completed)) * rate;
  let weightedFraction = fraction * rate;
  if (prev && prev.fraction > 0) {
    const adjustment = prev.weightedFraction - prev.fraction * rate;
    if (units > completed) {
      coins += (valueAt(Math.min(units, completed + step)) - valueAt(completed)) * adjustment;
    } else if (fraction > 0) {
      // Rebinding a timer can round the remaining fraction down by one millisecond.
      weightedFraction += adjustment * Math.min(1, fraction / prev.fraction);
    }
  }
  return { version: 1, units, coins, fraction, weightedFraction };
}

export function rememberStage(entry: WidgetStateEntry, value: StageValue, claimed = false): void {
  const kept = claimed ? { ...value, units: 0, coins: 0 } : value;
  if (kept.units || kept.fraction) {
    entry.custom = { ...entry.custom, stagedValue: kept };
  } else if (entry.custom) {
    delete entry.custom.stagedValue;
  }
}

/** Restore the same stage and fraction at a new rate, including after time off the field. */
export function resumeStage(id: StagedId, entry: WidgetStateEntry, now: number, intervalMs: number): void {
  const value = readStageValue(entry);
  if (!value) return;
  if (id === "006") entry.charges = value.units;
  else entry.custom = { ...entry.custom, fishCount: value.units + ECONOMY.pondSeed };
  // Never round up to another immediately saleable stage.
  entry.accrualAt = now - Math.min(intervalMs - 1, Math.round(intervalMs * value.fraction));
}
