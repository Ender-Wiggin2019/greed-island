/**
 * Extra opportunities improve the odds of at least one hit. Fractional
 * opportunities interpolate the miss rate. Only an explicit guarantee is 100%.
 */
export function repeatedChance(probability: number, opportunities: number): number {
  if (!(opportunities > 0) || !(probability > 0)) return 0;
  if (probability >= 1) return 1;
  if (opportunities === 1) return probability;
  return Math.min(1 - Number.EPSILON, -Math.expm1(Math.log1p(-probability) * opportunities));
}

export function anyChance(...chances: number[]): number {
  if (chances.some((chance) => chance >= 1)) return 1;
  return Math.min(1 - Number.EPSILON, 1 - chances.reduce((miss, p) => miss * (1 - Math.max(0, p)), 1));
}

/** Never display a lucky roll as a guarantee after rounding. */
export function chanceLabel(p: number): string {
  if (p >= 1) return "100%";
  if (!(p > 0)) return "0%";
  if (p < 0.0005) return "<0.1%";
  if (p >= 0.9995) return ">99.9%";
  return `${Number((p * 100).toFixed(1))}%`;
}

/**
 * Recurring production adds the full team bonus to each card's own bonus.
 * Other actions retain their own scaling. An explicit cost (e.g. the cat's
 * 15% penalty) applies to the whole payout once.
 */
export function productionStrength(local: number, global: number, isTimedProducer: boolean, penalty = 1): number {
  return isTimedProducer ? local * penalty + (global - penalty) : local * global;
}

export function productionSpeed(local: number, global: number, isTimedProducer: boolean): number {
  return isTimedProducer ? local + (global - 1) : local * global;
}
