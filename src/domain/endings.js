import { GM_CARD_IDS, REGULAR_DEX_CARDS } from "./cards-catalog.ts";
import {
  REGISTERED_STEREO_CARD_IDS,
  REGISTERED_STEREO_CARD_ID_SET,
} from "../utils/stereo-collection.js";

export const REGULAR_ENDING_CARD_IDS = Object.freeze(REGULAR_DEX_CARDS.map(card => card.id));
export const REGULAR_ENDING_CARD_ID_SET = new Set(REGULAR_ENDING_CARD_IDS);
export const ENDING_VARIANT_SET = new Set(["normal", "alt", "stereo"]);

// The last card is issued with the certificate. It never enters the card
// catalog, pack weights, inventory, or any of the progress registers.
export const TRUE_ENDING_BONUS_CARD = Object.freeze({
  id: "island-owner",
  variant: "alt",
  uncounted: true,
});

const regularTotal = REGULAR_ENDING_CARD_IDS.length;
const stereoTotal = REGISTERED_STEREO_CARD_IDS.length;
const gmTotal = GM_CARD_IDS.length;
const gmIds = new Set(GM_CARD_IDS);

function registered(values, valid) {
  if (!Array.isArray(values) && !(values instanceof Set)) return new Set();
  return new Set(Array.from(values, String).filter(id => valid.has(id)));
}

// Permanently discovered cards still count after use or dismantling. A
// higher finish also unlocks the lower finishes, including on old saves.
function finishes(book) {
  const stereo = registered(book?.catalogStereoUnlocked, REGISTERED_STEREO_CARD_ID_SET);
  const alt = registered(book?.catalogAltUnlocked, REGULAR_ENDING_CARD_ID_SET);
  const normal = registered(book?.catalogUnlocked, REGULAR_ENDING_CARD_ID_SET);
  for (const id of stereo) alt.add(id);
  for (const id of alt) normal.add(id);
  return { normal, alt, stereo };
}

export function endingProgress(book) {
  const { normal, alt, stereo } = finishes(book);
  const gm = registered(book?.gmUnlocked, gmIds).size;
  const firstReady = normal.size === regularTotal;
  return {
    regular: normal.size, alt: alt.size, stereo: stereo.size, gm,
    regularTotal, stereoTotal, gmTotal, firstReady,
    trueReady: firstReady && alt.size === regularTotal && stereo.size === stereoTotal && gm === gmTotal,
  };
}

// Only committed rewards count. A complete legacy catalog without receipts
// must get the first choice before it can receive the true-ending card.
export function pendingEnding(progress, saved) {
  if (saved?.first?.at == null) return progress.firstReady ? "first" : null;
  return progress.trueReady && saved.trueAt == null ? "true" : null;
}

export function matchesEndingClaim(saved, choice) {
  const first = saved?.first;
  if (first?.at == null) return false;
  if (choice.kind === "true") return saved.trueAt != null;
  return choice.kind === "first" && first.cardId === choice.cardId && first.variant === choice.variant;
}

export function hasEndingFinish(book, cardId, variant) {
  return ENDING_VARIANT_SET.has(variant) && finishes(book)[variant].has(cardId);
}

function cappedCount(value, max) {
  const n = Number(value);
  return Number.isFinite(n) ? Math.max(0, Math.min(max, Math.floor(n))) : 0;
}

function validTime(value) {
  return Number.isSafeInteger(value) && value >= 0 && Number.isFinite(new Date(value).getTime());
}

// Loading a complete save must not silently select a card or claim a gift.
export function normalizeEndings(raw) {
  const { cardId, variant, at, alt, stereo, gm } = raw?.first ?? {};
  if (!REGULAR_ENDING_CARD_ID_SET.has(cardId) || !ENDING_VARIANT_SET.has(variant)
    || (variant === "stereo" && !REGISTERED_STEREO_CARD_ID_SET.has(cardId)) || !validTime(at)) {
    return undefined;
  }
  const first = {
    cardId, variant, at,
    alt: cappedCount(alt, regularTotal),
    stereo: cappedCount(stereo, stereoTotal),
    gm: cappedCount(gm, gmTotal),
  };
  return validTime(raw.trueAt) && raw.trueAt >= at ? { first, trueAt: raw.trueAt } : { first };
}
