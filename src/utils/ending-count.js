import { REGULAR_ENDING_CARD_IDS, REGULAR_ENDING_CARD_ID_SET } from "../domain/endings.js";

// Hold the empty binder, roll through the collection, then give each of the
// final four cards its own beat.
const HOLD = 620;
const ROLL = 3240;
const LAST_BEATS = [280, 660, 1140, 1840];
const LAST_CARD = HOLD + ROLL + LAST_BEATS.at(-1);
export const COUNT_DURATION = LAST_CARD + 1040;
const total = REGULAR_ENDING_CARD_IDS.length;
const rolling = total - LAST_BEATS.length;
const fanSteps = Array.from({ length: 12 }, (_, i) => Math.floor(i * rolling / 12) + 1);

// Let a slower display stretch the roll rather than skip over entries.
// A long suspension must not jump from an empty binder to the final chord.
export function advanceCountTime(elapsed, delta) {
  const next = elapsed + Math.min(80, Math.max(0, delta));
  if (elapsed >= HOLD + ROLL) return next;
  return Math.min(next, Math.max(elapsed, HOLD) + ROLL / rolling);
}

export function endingCountAt(elapsed) {
  const time = Math.max(0, elapsed - HOLD);
  const extra = LAST_BEATS.filter(ms => time >= ROLL + ms).length;
  const count = Math.min(rolling, Math.floor(time * rolling / ROLL)) + extra;
  const beat = extra ? 12 + extra : fanSteps.filter(step => count >= step).length;
  return { count, beat, done: elapsed >= COUNT_DURATION };
}

// Use the discovery register, not inventory order. Some legacy saves only
// registered higher finishes, so fill any gaps from the regular catalog.
export function endingFanIds(discovered = []) {
  const known = Array.isArray(discovered) ? discovered.map(String).filter(id => REGULAR_ENDING_CARD_ID_SET.has(id)) : [];
  const ids = [...new Set([...known, ...REGULAR_ENDING_CARD_IDS])];
  return [...fanSteps.map(step => ids[step - 1]), ...ids.slice(-LAST_BEATS.length)];
}
