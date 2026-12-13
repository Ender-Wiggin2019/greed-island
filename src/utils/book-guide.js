/* ============================================================================
 * BOOK! NEW-CARD DRAG GUIDANCE — pure helpers for tracking newly acquired
 * Book!-eligible cards that haven't been placed into the battle deck yet.
 * ============================================================================ */

import { isGameDeckCard } from "../book-engine.js";

const MAX_TRACKED_NEW_CARDS = 12;

/**
 * Find newly acquired card IDs that can be dragged into Book! and are not yet
 * placed in the current deck.
 */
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
    if (!isGameDeckCard(card)) continue;
    added.push(cid);
  }
  return added;
}

/** Prepend newly acquired card IDs while preserving uniqueness and a small cap. */
export function mergeNewBookGuideIds(existing = [], added = [], max = MAX_TRACKED_NEW_CARDS) {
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

/** Keep only still-owned, unplaced, Book!-eligible card IDs. */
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
      if (!isGameDeckCard(card)) continue;
    }
    seen.add(cid);
    out.push(cid);
  }
  return out;
}

/** Pick the active guided card in Book! (explicit focus card wins over queued new cards). */
export function resolveBookGuideCardId({ focusCardId = null, guideNewCardIds = [], deckIds = [], entryById }) {
  const deckSet = new Set(Array.isArray(deckIds) ? deckIds.map(String) : []);
  const candidates = [focusCardId, ...(Array.isArray(guideNewCardIds) ? guideNewCardIds : [])].filter(Boolean);
  for (const rawId of candidates) {
    const cid = String(rawId);
    if (deckSet.has(cid)) continue;
    if (entryById instanceof Map) {
      const entry = entryById.get(cid);
      if (!entry || !entry.owned || !entry.deckCard) continue;
    }
    return cid;
  }
  return null;
}
