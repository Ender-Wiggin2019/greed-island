// Stable order: the three low bits of the v2 memory-code charge byte store
// portrait index + 1. Zero is the original, unpersonalized format.
export const PORTRAIT_IDS = Object.freeze(["gon", "killua", "bisky", "kurapika", "leorio", "chrollo", "hisoka"]);
export const MAX_ISLAND_NAME = 8;

export function islandPass(value) {
  const name = typeof value?.name === "string" ? value.name.trim().normalize("NFC") : "";
  if (!name || [...name].length > MAX_ISLAND_NAME || !PORTRAIT_IDS.includes(value?.portrait)) return null;
  if (/[\p{Cc}\p{Cf}\p{Cs}\p{Zl}\p{Zp}]/u.test(name) || !/[\p{L}\p{N}\p{S}]/u.test(name)) return null;
  return { name, portrait: value.portrait };
}

// Old saves have no islandPass field, even if they never opened a pack.
// Newly issued passes resume at the ticket until starter/open commits.
export function needsArrival(session) {
  return Boolean(session?.user?.id && session.bookState?.islandPass !== undefined &&
    session.bookState.tutorial?.step === "open" && !session.starterClaimed);
}
