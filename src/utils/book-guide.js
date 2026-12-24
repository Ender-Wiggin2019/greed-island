export function isBookPage(page) {
  return page === "book" || page === "album";
}

// A visit acknowledges the entire batch. The gold "new" labels may stay
// during that visit, but never become unread again when switching views.
// Treat the loaded catalog as the starting point, including after a restore.
export function updateBookDiscoveries(previous, { userId, page, ownedCardIds, deckIds, byId }) {
  const visiting = isBookPage(page);
  if (!previous || previous.userId !== userId) {
    return { userId, visiting, known: new Set(ownedCardIds), ids: [] };
  }
  const added = findNewlyAddedBookCards({ prevOwnedIds: previous.known, nextOwnedIds: ownedCardIds, deckIds, byId });
  // A delayed inventory snapshot can momentarily omit an already seen card.
  // Do not let its return create a second notification.
  const changed = [...ownedCardIds].some((id) => !previous.known.has(id));
  const known = changed ? new Set([...previous.known, ...ownedCardIds]) : previous.known;
  const pending = previous.visiting && !visiting ? [] : previous.ids;
  const ids = pruneBookGuideIds(mergeNewBookGuideIds(pending, added), { ownedCardIds, deckIds, byId });
  if (visiting === previous.visiting && known === previous.known &&
      ids.length === previous.ids.length && ids.every((id, i) => previous.ids[i] === id)) return previous;
  return { userId, visiting, known, ids };
}

export function markBookCardRead(ids, cardId) {
  const id = String(cardId);
  return ids.includes(id) ? ids.filter((item) => item !== id) : ids;
}

/** Flag first discoveries throughout the binder, including items and spells. */
export function findNewlyAddedBookCards({ prevOwnedIds, nextOwnedIds, deckIds = [], byId }) {
  if (!(prevOwnedIds instanceof Set) || !(nextOwnedIds instanceof Set) || !(byId instanceof Map)) {
    return [];
  }
  const deckSet = new Set(Array.isArray(deckIds) ? deckIds.map(String) : []);
  const added = [];
  for (const rawId of nextOwnedIds) {
    const cid = String(rawId);
    if (prevOwnedIds.has(cid) || deckSet.has(cid)) continue;
    const card = byId.get(cid);
    if (!card || card.type === "gm") continue;
    added.push(cid);
  }
  return added;
}

/** Prepend newly acquired card IDs without dropping earlier unread cards. */
export function mergeNewBookGuideIds(existing = [], added = [], max = Infinity) {
  const out = [];
  const seen = new Set();
  for (const id of [...(Array.isArray(added) ? added : []), ...(Array.isArray(existing) ? existing : [])]) {
    const cid = String(id || "");
    if (!cid || seen.has(cid)) continue;
    seen.add(cid);
    out.push(cid);
    if (out.length >= max) break;
  }
  return out;
}

/** Keep only discovered, unplaced cards visible in the regular binder. */
export function pruneBookGuideIds(ids = [], { ownedCardIds, deckIds = [], byId } = {}) {
  if (!Array.isArray(ids) || ids.length === 0) return [];
  const deckSet = new Set(Array.isArray(deckIds) ? deckIds.map(String) : []);
  const out = [];
  const seen = new Set();
  for (const rawId of ids) {
    const cid = String(rawId || "");
    if (!cid || seen.has(cid) || deckSet.has(cid)) continue;
    if (ownedCardIds instanceof Set && !ownedCardIds.has(cid)) continue;
    if (byId instanceof Map) {
      const card = byId.get(cid);
      if (!card || card.type === "gm") continue;
    }
    seen.add(cid);
    out.push(cid);
  }
  return out;
}

/** Only an explicit navigation request may focus a card. Unread markers never redirect. */
export function resolveBookGuideCardId({ focusCardId = null, deckIds = [], entryById }) {
  const deckSet = new Set(Array.isArray(deckIds) ? deckIds.map(String) : []);
  if (!focusCardId) return null;
  const id = String(focusCardId);
  if (deckSet.has(id)) return null;
  if (entryById instanceof Map) {
    const entry = entryById.get(id);
    if (!entry?.owned || !entry.deckCard) return null;
  }
  return id;
}
