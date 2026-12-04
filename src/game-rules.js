/* Shared card-pack rules used by the Node/Worker API and local browser mode. */

export const DEFAULT_ALT_ART_PROBABILITY = 0.04;

export const RARE_RANKS = Object.freeze(["SS", "S", "A"]);

export const STARTER_CARD_ID = "022";

// The opening gift is a one-time wallet credit, separate from Toraemon's
// time-based pocket. Keeping it in the shared rules avoids local/server
// implementations drifting on the starter event amount.
export const STARTER_WELCOME_COINS = 100;

export const STARTER_PACK = Object.freeze({
  id: "starter",
  name: "登岛初遇卡包",
  cost: 0,
  cardsPerPack: 1,
  filter: "starter",
  cardId: STARTER_CARD_ID,
});

export const TORAEMON_POCKET = Object.freeze({
  cardId: STARTER_CARD_ID,
  intervalMs: 5 * 60 * 1000,
  coinsPerCharge: 10,
  maxCharges: 3,
});

export function packArtId(packId) {
  return String(packId) === "starter" ? "relic" : String(packId);
}

// Keep the historical pack prices and five-card sizes unchanged. The order is
// part of the public shop contract, so new packs should be inserted here rather
// than reordered by either runtime.
export const PACK_CONFIG = Object.freeze([
  Object.freeze({ id: "relic", name: "指定口袋包", cost: 30, cardsPerPack: 5, filter: "slot" }),
  Object.freeze({ id: "adventure", name: "全卡综合冒险包", cost: 40, cardsPerPack: 5, filter: "all" }),
  Object.freeze({
    id: "rare",
    name: "稀有典藏包",
    cost: 65,
    cardsPerPack: 1,
    filter: "rare",
    cardType: "slot",
    ranks: RARE_RANKS,
  }),
  Object.freeze({ id: "spell", name: "咒语包", cost: 20, cardsPerPack: 5, filter: "spell" }),
]);

export function packConfigs(costOverrides = undefined) {
  return PACK_CONFIG.map((pack) => ({
    ...pack,
    ranks: pack.ranks ? [...pack.ranks] : undefined,
    cost: Number.isSafeInteger(costOverrides?.[pack.id]) && costOverrides[pack.id] >= 0
      ? costOverrides[pack.id]
      : pack.cost,
  }));
}

export function packView(pack, altChance = DEFAULT_ALT_ART_PROBABILITY) {
  const view = {
    id: pack.id,
    name: pack.name,
    cost: pack.cost,
    cardsPerPack: pack.cardsPerPack,
    filter: pack.filter,
    altChance,
  };
  if (pack.cardType) view.cardType = pack.cardType;
  if (Array.isArray(pack.ranks)) view.ranks = [...pack.ranks];
  return view;
}

export function findPack(packs, id) {
  return packs.find((pack) => pack.id === id) ?? null;
}

export function cardMatchesPack(card, pack) {
  if (!card || card.type === "gm") return false;
  const typeMatches = pack.filter === "all"
    ? true
    : pack.filter === "rare"
      ? card.type === (pack.cardType ?? "slot")
      : card.type === pack.filter;
  if (!typeMatches) return false;
  const ranks = Array.isArray(pack.ranks)
    ? pack.ranks
    : (Array.isArray(pack.rankFilter) ? pack.rankFilter : (pack.filter === "rare" ? RARE_RANKS : null));
  if (!ranks) return true;
  const rank = String(card.rank ?? "").trim().toUpperCase();
  return ranks.some((value) => String(value).toUpperCase() === rank);
}

export function eligibleCards(cards, pack) {
  return cards.filter((card) => cardMatchesPack(card, pack));
}

function normalizedRandom(random) {
  const value = Number(random());
  return Number.isFinite(value) && value >= 0 && value < 1 ? value : Math.random();
}

export function drawPack(cards, pack, random = Math.random, altArtProbability = DEFAULT_ALT_ART_PROBABILITY) {
  const pool = eligibleCards(cards, pack);
  if (pool.length === 0) return null;
  const draws = [];
  for (let index = 0; index < pack.cardsPerPack; index += 1) {
    const card = pool[Math.min(pool.length - 1, Math.floor(normalizedRandom(random) * pool.length))];
    draws.push({ id: card.id, variant: normalizedRandom(random) < altArtProbability ? "alt" : "normal" });
  }
  return draws;
}

export function drawStarterPack(cards, random = Math.random, altArtProbability = DEFAULT_ALT_ART_PROBABILITY) {
  // The free opening is a guaranteed A-22 event. Never substitute another
  // card when an incomplete/legacy catalogue is missing 022.
  const target = cards.find((card) => String(card.id) === STARTER_CARD_ID) ?? null;
  if (!target) return null;
  const variant = normalizedRandom(random) < altArtProbability ? "alt" : "normal";
  return [{ id: String(target.id), variant }];
}

export function computePocketState({
  unlocked = false,
  pocketAccrualAt = null,
  now = Date.now(),
  intervalMs = TORAEMON_POCKET.intervalMs,
  coinsPerCharge = TORAEMON_POCKET.coinsPerCharge,
  maxCharges = TORAEMON_POCKET.maxCharges,
} = {}) {
  const safeInterval = Number.isFinite(Number(intervalMs)) && Number(intervalMs) > 0
    ? Number(intervalMs)
    : TORAEMON_POCKET.intervalMs;
  const safeCoins = Number.isFinite(Number(coinsPerCharge)) && Number(coinsPerCharge) > 0
    ? Number(coinsPerCharge)
    : TORAEMON_POCKET.coinsPerCharge;
  const safeMax = Number.isFinite(Number(maxCharges)) && Number(maxCharges) > 0
    ? Number(maxCharges)
    : TORAEMON_POCKET.maxCharges;

  if (!unlocked || !Number.isFinite(Number(pocketAccrualAt))) {
    return {
      unlocked: false,
      cardId: STARTER_CARD_ID,
      charges: 0,
      maxCharges: safeMax,
      coinsPerCharge: safeCoins,
      claimableCoins: 0,
      maxCoins: safeMax * safeCoins,
      intervalMs: safeInterval,
      isFull: false,
      nextInMs: 0,
      nextChargeAt: null,
      pocketAccrualAt: null,
    };
  }

  const anchor = Number(pocketAccrualAt);
  const current = Number(now);
  const elapsed = Math.max(0, current - anchor);
  const rawCharges = Math.floor(elapsed / safeInterval);
  const charges = Math.min(safeMax, rawCharges);
  const isFull = charges >= safeMax;
  const nextInMs = isFull ? 0 : safeInterval - (elapsed % safeInterval);

  return {
    unlocked: true,
    cardId: STARTER_CARD_ID,
    charges,
    maxCharges: safeMax,
    coinsPerCharge: safeCoins,
    claimableCoins: charges * safeCoins,
    maxCoins: safeMax * safeCoins,
    intervalMs: safeInterval,
    isFull,
    nextInMs,
    nextChargeAt: isFull ? null : new Date(current + nextInMs).toISOString(),
    pocketAccrualAt: new Date(anchor).toISOString(),
  };
}

export function computePocketClaim({
  unlocked = false,
  pocketAccrualAt = null,
  now = Date.now(),
  intervalMs = TORAEMON_POCKET.intervalMs,
  coinsPerCharge = TORAEMON_POCKET.coinsPerCharge,
  maxCharges = TORAEMON_POCKET.maxCharges,
} = {}) {
  const state = computePocketState({
    unlocked,
    pocketAccrualAt,
    now,
    intervalMs,
    coinsPerCharge,
    maxCharges,
  });
  if (!state.unlocked || state.charges <= 0) {
    return {
      claimed: false,
      charges: 0,
      earnedCoins: 0,
      nextAccrualAt: Number(pocketAccrualAt ?? now),
    };
  }
  const anchor = Number(pocketAccrualAt);
  const current = Number(now);
  // If pocket hit the 3-stack cap, accumulation paused at cap so claiming resets the timer cleanly to now.
  // If claimed before reaching cap, preserve partial progress toward the next 5-minute cycle.
  const nextAccrualAt = state.charges >= state.maxCharges
    ? current
    : anchor + state.charges * state.intervalMs;

  return {
    claimed: true,
    charges: state.charges,
    earnedCoins: state.claimableCoins,
    nextAccrualAt,
  };
}
