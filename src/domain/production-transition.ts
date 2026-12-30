/**
 * Small, pure helpers for value-preserving production transitions.
 *
 * A level, affix, mimic, or catalogue threshold change should checkpoint a
 * producer only when its next-unit value really changed.  Keeping this
 * comparison separate makes it difficult for ordinary pack opens and failed
 * actions to clear a timer merely because they were inspected.
 */

export type ProductionValueMap = ReadonlyMap<string, number>;

const EPSILON = 1e-9;

export function readProductionValues(
  ids: Iterable<string>,
  read: (cardId: string) => number,
): Map<string, number> {
  const values = new Map<string, number>();
  for (const rawId of ids) {
    const cardId = String(rawId);
    if (values.has(cardId)) continue;
    const value = Number(read(cardId));
    values.set(cardId, Number.isFinite(value) ? value : 0);
  }
  return values;
}

export function changedProductionValueIds(
  before: ProductionValueMap,
  after: ProductionValueMap,
): string[] {
  const ids = new Set<string>([...before.keys(), ...after.keys()]);
  const changed: string[] = [];
  for (const cardId of ids) {
    const oldValue = Number(before.get(cardId) || 0);
    const nextValue = Number(after.get(cardId) || 0);
    if (Math.abs(oldValue - nextValue) > EPSILON) changed.push(cardId);
  }
  return changed;
}
