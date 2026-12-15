// The open response confirms these cards before the full inventory refresh.
// A replay can restore an unseen variant but cannot award its copies again.
export function includeOpeningInCollection(collection, opening) {
  const entries = new Map(collection.map((row) => [row.card.id + "-" + row.variant, row]));
  const received = new Map();
  const rewardCards = Array.isArray(opening?.seriesCompletionRewards)
    ? opening.seriesCompletionRewards
        .map((r) => (r?.card ? { ...r.card, variant: r.variant === "alt" ? "alt" : "normal" } : null))
        .filter(Boolean)
    : [];
  for (const card of [...(opening?.cards || []), ...rewardCards]) {
    const key = card.id + "-" + card.variant;
    const copies = (received.get(key) || 0) + 1;
    received.set(key, copies);
    const previous = entries.get(key);
    entries.set(key, {
      cardId: card.id,
      card,
      variant: card.variant,
      isAltArt: card.variant === "alt",
      copies: opening.replayed
        ? Math.max(previous?.copies || 0, copies)
        : (previous?.copies || 0) + 1,
    });
  }
  return Array.from(entries.values());
}
