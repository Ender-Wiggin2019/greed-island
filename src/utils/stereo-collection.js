import { PARALLAX_CARD_ASSETS } from "./parallax-cards.ts";

/**
 * The stereo collection is intentionally data-driven.  The parallax registry
 * is the sole source of truth for what counts as an official 立体全幅 card;
 * no UI screen should infer the set from current ownership or pack history.
 */
export const REGISTERED_STEREO_CARD_IDS = Object.freeze(
  PARALLAX_CARD_ASSETS.map(({ cardId }) => String(cardId)),
);

export const REGISTERED_STEREO_CARD_ID_SET = new Set(REGISTERED_STEREO_CARD_IDS);

/** Normalize the durable unlock payload without mutating a caller-owned Set. */
export function normalizeStereoUnlocked(value) {
  if (value instanceof Set) return new Set(Array.from(value, (id) => String(id)));
  if (Array.isArray(value)) return new Set(value.map((id) => String(id)));
  return new Set();
}

/** Only registered parallax IDs contribute to collectible progress. */
export function stereoProgress(value) {
  const unlocked = normalizeStereoUnlocked(value);
  const current = REGISTERED_STEREO_CARD_IDS.reduce(
    (count, id) => count + (unlocked.has(id) ? 1 : 0),
    0,
  );
  return { current, total: REGISTERED_STEREO_CARD_IDS.length };
}

export function isRegisteredStereoCard(cardId) {
  return REGISTERED_STEREO_CARD_ID_SET.has(String(cardId));
}

export function hasStereoUnlock(value, cardId) {
  const id = String(cardId);
  return isRegisteredStereoCard(id) && normalizeStereoUnlocked(value).has(id);
}
