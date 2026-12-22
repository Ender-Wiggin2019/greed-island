import { MAX_BOOK_CARDS } from "../book-engine.js";
import { countEmptyBookPockets } from "../components/book/pocket-layout.js";

// Use the same page cost and physical pocket limits as the Book! board.
// A free card can occupy a pocket without using up a page.
export function bookNoticeKind(book, unreadIds) {
  if (unreadIds?.length) return "unread";
  if (!book) return null;
  const occupiedCount = book.cardCount ?? book.deck?.length ?? 0;
  const emptyPages = (book.maxCapacity ?? book.baseSlots ?? 0) - (book.usedSlots ?? occupiedCount);
  return countEmptyBookPockets({
    occupiedCount, emptyPages, maxPockets: book.maxCards ?? MAX_BOOK_CARDS, overCapacity: book.overCapacity,
  }) > 0 ? "space" : null;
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
