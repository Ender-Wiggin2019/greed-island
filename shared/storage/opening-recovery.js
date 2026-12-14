// The durable journal, not the tab's animation cache, decides whether a local
// purchase happened. A reload can land between the commit and the API reply.
// Only replay a matching receipt. Never submit a purchase from this path.
export function recoverOpening(storage, { scope, userId, packId, milestone, local, history }) {
  const key = `gi:pending-opening:${scope}:${userId}:${packId}`;
  const raw = storage.getItem(key);
  let cached;
  if (raw) {
    try { cached = JSON.parse(raw)?.opening; } catch { /* discard invalid entry below */ }
    if (!cached?.openingId || cached.pack?.id !== packId || !Array.isArray(cached.cards)) {
      storage.removeItem(key);
      cached = null;
    }
  }
  if (!local) return cached ? { key, opening:cached } : null;
  const request = packId === "starter" ? `gi:starter:${scope}:${userId}`
    : `gi:${milestone ? "milestone" : "purchase"}:${scope}:${userId}:${packId}`;
  const token = storage.getItem(request);
  if (!cached && !token) return null;
  const receipt = history.find((o) => o.pack?.id === packId && (token
    ? o.idempotencyKey === token : o.openingId === cached.openingId));
  if (!receipt) {
    if (cached) storage.removeItem(key);
    return null;
  }
  if (token) storage.removeItem(request);
  const opening = cached?.openingId === receipt.openingId ? cached : { ...receipt, replayed: true };
  if (opening !== cached) {
    try { storage.setItem(key, JSON.stringify({ opening })); } catch { /* journal still owns the receipt */ }
  }
  return { key, opening };
}
