// The caller filters out locked packs first. Once unlocked, 指定包 has a
// permanent position independent of vouchers, discounts and wallet balance.
export function orderShopPacks(packs) {
  return [...packs].sort((a, b) =>
    Number(b.id === "pure_slot") - Number(a.id === "pure_slot") || a.cost - b.cost
  );
}

// Keep the same order when deciding which available pack to focus.
export function defaultShopPack(ordered, freePacks, affordable) {
  return ordered.find((pack) => Number(freePacks?.[pack.id]) > 0 || affordable(pack)) ?? ordered[0] ?? null;
}
