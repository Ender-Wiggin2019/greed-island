// An island unlock and a successful theft are different records. A card
// earned on an earlier ruleset must never count as a newly stolen card.
export const GM = { champion: "-003", apprentice: "-002", master: "-001", final: "-000" };
export const PRIZES = Object.freeze(Object.values(GM));
export const HEIST_TITLE = "连管理员也没守住";
export const gmCards = (ids) => PRIZES.filter((id) => Array.isArray(ids) && ids.includes(id));
export const heistComplete = (profile) => gmCards(profile.gmStolen).length === PRIZES.length;

export function heistState(profile) {
  const gmStolen = gmCards(profile?.gmStolen);
  const gmRepeats = gmStolen.length && gmStolen.length < PRIZES.length && Number.isInteger(profile?.gmRepeats)
    ? Math.max(0, Math.min(2, profile.gmRepeats)) : 0;
  return { gmStolen, gmRepeats };
}

// Commit to both the hand and the stolen slot from the signed match seed.
// After two repeat wins, a missing card is put in the hand and selected.
// No extra points are awarded for losing, forfeiting, pausing or retrying.
export function dealAdministratorHand(profile, roll) {
  const { gmStolen, gmRepeats } = heistState(profile);
  const pool = PRIZES.slice();
  const draw = (items) => items.splice(Math.floor(roll() * items.length), 1)[0];
  const forced = gmRepeats === 2 ? draw(pool.filter((id) => !gmStolen.includes(id))) : null;
  if (forced) pool.splice(pool.indexOf(forced), 1);
  const pocket = [draw(pool), draw(pool)];
  const slot = Math.floor(roll() * 3);
  pocket.splice(slot, 0, forced || draw(pool));
  return { pocket, slot };
}
