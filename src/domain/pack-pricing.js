import { resolveCardLevelValue } from "../cards/core/growth-curves.ts";

/**
 * Combines multiple percentage discounts multiplicatively ("连乘折上折"):
 * e.g. 10% and 20% -> 1 - (0.9 * 0.8) = 28%.
 * Never hits 100% (0-coin exploit) and has NO arbitrary 50% / 80% cap.
 */
export function combineDiscountRates(pcts) {
  let factor = 1;
  for (const raw of Array.isArray(pcts) ? pcts : []) {
    const p = Number(raw);
    if (!Number.isFinite(p) || p <= 0) continue;
    const clamped = Math.min(95, p);
    factor *= 1 - clamped / 100;
  }
  return Number(Math.max(0, Math.min(0.95, 1 - factor)).toFixed(4));
}

/** Owned cards stack multiplicatively with no 50% cap. A voucher replaces a weaker price,
 * and is spent only if it reduces the integer price of this pack. */
export function bestPackCoupon(buffs, packId, now = Date.now()) {
  let coupon = null;
  let pct = 0;
  for (const b of Array.isArray(buffs) ? buffs : []) {
    if (!b || (b.chargesLeft ?? 1) <= 0 || (b.expiresAt && b.expiresAt <= now)) continue;
    const value = b.kind === "half_price_pack" ? Number(b.value ?? 50)
      : b.kind === "reserved_discount" && packId && b.packId === packId ? Number(b.value) : 0;
    const next = Math.min(90, Math.max(0, value));
    if (Number.isFinite(next) && next > pct) {
      coupon = b;
      pct = next;
    }
  }
  return { coupon, pct };
}

export function effectiveRateForPack(packId, discountRate = 0, streakDiscount = null, activeTempBuffs = null, now = Date.now()) {
  const base = Math.max(0, Math.min(0.95, Number(discountRate) || 0));
  const streak = streakDiscount?.packId === packId
    ? streakDiscount.deckRate ?? (1 - (1 - base) * (1 - Math.min(95, Math.max(0, Number(streakDiscount.pct) || 0)) / 100))
    : 0;
  return Math.min(0.95, Math.max(base, streak, bestPackCoupon(activeTempBuffs, packId, now).pct / 100));
}

/** Streaks stack multiplicatively with deck effects, never with a temporary voucher. */
export function deckPricing(evaluation, buffs) {
  const discountRate = Math.max(0, Math.min(0.95, (Number(buffs.cardDiscountPct) || 0) / 100));
  const streak = evaluation.streakDiscount;
  if (!streak) return { discountRate, streakDiscount: null };
  const streakPcts = [];
  for (const slot of buffs.pipeline.slots) {
    if (!slot.active || (slot.mimicCardId ?? slot.cardId) !== "018") continue;
    const capPct = resolveCardLevelValue("018", slot.effectiveLevel, 20);
    // V6 035 copies 018's streak value through its outgoing scale.  Physical
    // 018 keeps its existing full value; no incoming aura or second 035 fold
    // belongs in this separate same-pack discount path.
    const copyScale = slot.cardId === "035" && slot.mimicCardId === "018"
      ? Math.max(0, Number(slot.emissionScale) || 1)
      : 1;
    const pct = Math.round(Math.min(capPct, Math.round(5 * streak.streak)) * copyScale);
    if (pct > 0) streakPcts.push(pct);
  }
  const combinedStreakRate = combineDiscountRates(streakPcts);
  const pct = Math.round(combinedStreakRate * 100);
  const deckRate = Number((1 - (1 - discountRate) * (1 - combinedStreakRate)).toFixed(4));
  return {
    discountRate,
    streakDiscount: { ...streak, pct, deckRate },
  };
}
