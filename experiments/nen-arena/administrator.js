import { ALBUM_RIVALS, LESSONS } from "./roster.js";

// An island unlock and a successful theft are different records. A card
// earned on an earlier ruleset must never count as a newly stolen card.
export const GM = { champion: "-003", apprentice: "-002", master: "-001", final: "-000" };
export const PRIZES = Object.freeze(Object.values(GM));
export const HEIST_TITLE = "连管理员也没守住";
export const gmCards = (ids) => PRIZES.filter((id) => Array.isArray(ids) && ids.includes(id));
export const heistComplete = (profile) => gmCards(profile.gmStolen).length === PRIZES.length;

// The hidden Lighthouse Boss unlocks only after collecting all 166 regular cards:
// - Book! v2 (journey): all 166 regular cards recorded in the island catalogue.
// - Standalone preview: all 15 regular album pages (3 lessons + 12 main rivals = 166 cards).
// Existing saves that already defeated Razor keep access.
export const regularComplete = (profile) =>
  profile?.journey
    ? profile.allRegular === true
    : LESSONS.every((s) => profile?.done?.includes(s.id)) &&
      ALBUM_RIVALS.every((s) => profile?.wins?.includes(s.id));

export const canChallengeRazor = (profile) =>
  Boolean(profile?.done?.includes("razor") || regularComplete(profile));

export function heistState(profile) {
  const gmStolen = gmCards(profile?.gmStolen);
  const gmRepeats = gmStolen.length && gmStolen.length < PRIZES.length && Number.isInteger(profile?.gmRepeats)
    ? Math.max(0, Math.min(2, profile.gmRepeats)) : 0;
  return { gmStolen, gmRepeats };
}

// Commit to both the hand and the stolen slot from the signed match seed.
// While any GM card remains uncollected, every victory is guaranteed to steal
// one of the missing cards (4 wins always complete all 4 GM cards).
// No extra points are awarded for losing, forfeiting, pausing or retrying.
export function dealAdministratorHand(profile, roll) {
  const { gmStolen } = heistState(profile);
  const pool = PRIZES.slice();
  const draw = (items) => items.splice(Math.floor(roll() * items.length), 1)[0];
  const missing = pool.filter((id) => !gmStolen.includes(id));
  const forced = missing.length ? draw(missing) : null;
  if (forced) pool.splice(pool.indexOf(forced), 1);
  const pocket = [draw(pool), draw(pool)];
  const slot = Math.floor(roll() * 3);
  pocket.splice(slot, 0, forced || draw(pool));
  return { pocket, slot };
}
