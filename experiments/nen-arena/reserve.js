// Regeneration belongs to the musical exchange. It never uses wall time,
// so pausing, holding a card or refreshing a tab cannot refill the meter.
export const RESERVE_BASE = 3;
export const reserveLimit = (gear) => RESERVE_BASE + (gear === "084" ? 1 : 0);
export function reserveAtStart(value, gear) {
  const cap = reserveLimit(gear);
  return Number.isInteger(value) ? Math.max(1, Math.min(cap, value)) : cap;
}
export const attackPower = (move) => move?.power ?? (move?.skill === "ken" ? 2 : move?.skill === "ten" ? 1 : 0);
export const reserveCost = (skill) => skill === "ken" ? 2 : 1;

export function responseCost(move, keys, ok, reserve) {
  const power = attackPower(move);
  const guarding = power > 0 && keys[0]?.key === "ten";
  const usedKen = guarding && keys[1]?.key === "ren";
  const short = usedKen && reserve < reserveCost("ken");
  const partial = guarding && power === 2 && (!ok || short);
  const cost = keys.length === 0 ? 0 : usedKen && !short ? reserveCost("ken") : 1;
  const guarded = guarding ? Math.min(power, cost) : 0;
  // Even a partial guard returns one point. It loses one guard and earns
  // no hit, but the next heavy attack is defendable without waiting idle.
  const refund = (ok && move.skill === "ren") || (guarding && power === 2) ? 1 : 0;
  return { power, partial, short, cost, guarded, refund };
}
