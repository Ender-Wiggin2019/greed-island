/** Owned cards stack up to the shop cap. A voucher replaces a weaker price,
 * and is spent only if it reduces the integer price of this pack. */
export function bestPackCoupon(buffs, packId, now = Date.now()) {
  let coupon = null;
  let pct = 0;
  for (const b of Array.isArray(buffs) ? buffs : []) {
    if (!b || (b.chargesLeft ?? 1) <= 0 || (b.expiresAt && b.expiresAt <= now)) continue;
    const value = b.kind === "half_price_pack" ? Number(b.value ?? 50)
      : b.kind === "reserved_discount" && packId && b.packId === packId ? Number(b.value) : 0;
    const next = Math.min(80, value);
    if (Number.isFinite(next) && next > pct) {
      coupon = b;
      pct = next;
    }
  }
  return { coupon, pct };
}

export function effectiveRateForPack(packId, discountRate = 0, streakDiscount = null, activeTempBuffs = null, now = Date.now()) {
  const base = Math.max(0, Number(discountRate) || 0);
  const streak = streakDiscount?.packId === packId
    ? streakDiscount.deckRate ?? Math.min(0.3, base + (Number(streakDiscount.pct) || 0) / 100)
    : 0;
  return Math.min(0.8, Math.max(base, streak, bestPackCoupon(activeTempBuffs, packId, now).pct / 100));
}

/** Streaks stack with deck effects, never with a temporary voucher. */
export function deckPricing(evaluation, buffs) {
  const discountRate = buffs.cardDiscountPct / 100;
  const streak = evaluation.streakDiscount;
  if (!streak) return { discountRate, streakDiscount: null };
  const pct = buffs.pipeline.slots.reduce((sum, slot) => {
    if (!slot.active || (slot.mimicCardId ?? slot.cardId) !== "018") return sum;
    return sum + Math.min(20, Math.round(5 * streak.streak * slot.effectiveMult));
  }, 0);
  return {
    discountRate,
    streakDiscount: { ...streak, pct, deckRate: Math.min(0.3, (buffs.cardDiscountPct + pct) / 100) },
  };
}
