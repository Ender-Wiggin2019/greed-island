import { resolveCardLevelValue } from "../cards/core/growth-curves.ts";
import { ECONOMY } from "./economy-config.ts";
import type { WidgetStateEntry } from "./types.ts";

export type StagedId = "006" | "008";
export const WINE_LADDER = [0, 9, 20, 33, 48, 67, 90] as const;
/**
 * 008 is intentionally a long-tail pond.  Two fry remain in the water after
 * every catch, and each completed breeding cycle doubles the live population.
 * The hard ceiling keeps the number readable and gives the player a real
 * harvest decision instead of an unbounded offline accumulator.
 */
export const POND_CAP = 2048;
export const LEGACY_POND_CAP = 24;
export const POND_EXPONENTIAL_MODE = "exponential-v2" as const;
export const POND_LEGACY_MODE = "linear-v1" as const;

export type PondGrowthMode = typeof POND_EXPONENTIAL_MODE | typeof POND_LEGACY_MODE;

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
  /** Missing on v1 saves, which intentionally retain their old 24-fish batch. */
  growthMode?: PondGrowthMode;
}

function readStageValue(entry: WidgetStateEntry): StageValue | undefined {
  const v = entry.custom?.stagedValue as StageValue | undefined;
  if (v?.version !== 1 || !Number.isInteger(v.units) || v.units < 0 ||
    !(v.fraction >= 0 && v.fraction < 1) || !Number.isFinite(v.coins) || v.coins < 0 ||
    !Number.isFinite(v.weightedFraction) || v.weightedFraction < 0) return undefined;
  return v;
}

export function pondGrowthMode(entry: WidgetStateEntry | undefined): PondGrowthMode {
  // A stagedValue without a marker predates the 2048-tail rule.  Keep that
  // batch on its old linear 24-fish path until it is collected, so a legacy
  // save never loses or reprices output merely because the app was updated.
  const stored = entry ? readStageValue(entry) : undefined;
  const rawFish = Math.max(0, Math.floor(Number(entry?.custom?.fishCount) || 0));
  const explicitMode = entry?.custom?.growthMode;
  if (explicitMode === POND_EXPONENTIAL_MODE || explicitMode === POND_LEGACY_MODE) {
    return explicitMode;
  }
  // Very old saves can contain only the fully grown 24-fish counter (without
  // a stagedValue).  The new doubling sequence never lands on 24, so this is
  // an unambiguous legacy marker and keeps Panda/manual collection claimable.
  if (!stored && rawFish === LEGACY_POND_CAP) return POND_LEGACY_MODE;
  return stored?.growthMode === POND_EXPONENTIAL_MODE
    ? POND_EXPONENTIAL_MODE
    : stored
      ? POND_LEGACY_MODE
      : POND_EXPONENTIAL_MODE;
}

function pondUnitsAfterCycles(fish: number, cycles: number, mode: PondGrowthMode): number {
  const seed = ECONOMY.pondSeed;
  const start = Math.max(seed, Math.min(POND_CAP, Math.floor(Number(fish) || 0)));
  const safeCycles = Math.max(0, Math.floor(cycles));
  if (mode === POND_LEGACY_MODE) {
    return Math.max(0, Math.min(LEGACY_POND_CAP, start + safeCycles * 2) - seed);
  }
  // Avoid a huge intermediate power for imported clocks with very large gaps.
  const grown = safeCycles >= 31 ? POND_CAP : start * (2 ** safeCycles);
  return Math.max(0, Math.min(POND_CAP, grown) - seed);
}

/** Shared by deck rebind/migration code so every lifecycle path grows fish identically. */
export function pondFishAfterCycles(
  fish: number,
  cycles: number,
  opts: { maxFish?: number; mode?: PondGrowthMode } = {},
): number {
  const maxFish = Math.max(ECONOMY.pondSeed, Math.floor(Number(opts.maxFish) || POND_CAP));
  const start = Math.max(ECONOMY.pondSeed, Math.min(maxFish, Math.floor(Number(fish) || 0)));
  const safeCycles = Math.max(0, Math.floor(cycles));
  if (opts.mode === POND_LEGACY_MODE || maxFish <= LEGACY_POND_CAP) {
    return Math.min(Math.min(maxFish, LEGACY_POND_CAP), start + safeCycles * 2);
  }
  const grown = safeCycles >= 31 ? maxFish : start * (2 ** safeCycles);
  return Math.min(maxFish, grown);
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
  const mode = wine ? POND_EXPONENTIAL_MODE : pondGrowthMode(entry);
  const step = wine ? 1 : 2;
  const cap = wine
    ? WINE_LADDER.length - 1
    : (mode === POND_LEGACY_MODE ? LEGACY_POND_CAP : POND_CAP) - ECONOMY.pondSeed;
  const elapsed = stocked ? Math.max(0, now - (Number(entry.accrualAt) || now)) : 0;
  const units = wine
    ? Math.min(cap, initial + step * Math.floor(elapsed / intervalMs))
    : Math.min(cap, pondUnitsAfterCycles(fish, Math.floor(elapsed / intervalMs), mode));
  const full = units >= cap;
  const fraction = full || !stocked ? 0 : (elapsed % intervalMs) / intervalMs;
  return {
    value: stageValueAt(id, entry, rate, units, fraction, mode), full, stocked,
    fish: !wine && stocked ? units + ECONOMY.pondSeed : 0,
    etaMs: full || !stocked ? 0 : intervalMs - elapsed % intervalMs,
  };
}

/** Value of a full batch if the current production rate holds for the remaining stages. */
export function fullStageCoins(id: StagedId, entry: WidgetStateEntry | undefined, rate: number): number {
  const mode = id === "006" ? POND_EXPONENTIAL_MODE : pondGrowthMode(entry);
  const cap = id === "006"
    ? WINE_LADDER.length - 1
    : (mode === POND_LEGACY_MODE ? LEGACY_POND_CAP : POND_CAP) - ECONOMY.pondSeed;
  return stageValueAt(id, entry, rate, cap, 0, mode).coins;
}

function stageValueAt(
  id: StagedId,
  entry: WidgetStateEntry | undefined,
  rate: number,
  units: number,
  fraction: number,
  mode: PondGrowthMode = id === "006" ? POND_EXPONENTIAL_MODE : pondGrowthMode(entry),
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
      const pondStep = !wine && mode === POND_EXPONENTIAL_MODE
        ? Math.max(1, pondUnitsAfterCycles(completed + ECONOMY.pondSeed, 1, mode) - completed)
        : step;
      coins += (valueAt(Math.min(units, completed + pondStep)) - valueAt(completed)) * adjustment;
    } else if (fraction > 0) {
      // Rebinding a timer can round the remaining fraction down by one millisecond.
      weightedFraction += adjustment * Math.min(1, fraction / prev.fraction);
    }
  }
  return {
    version: 1,
    units,
    coins,
    fraction,
    weightedFraction,
    ...(id === "008" ? { growthMode: mode } : {}),
  };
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
