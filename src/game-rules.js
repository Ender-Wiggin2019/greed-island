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

// The main relic pack is the one-card basic pack. Adventure and spell packs
// remain 3 cards; rare archive and starter packs remain 1 card. Preserve shop
// ordering.
export const PACK_CONFIG = Object.freeze([
  Object.freeze({ id: "relic", name: "指定口袋包", cost: 10, cardsPerPack: 1, filter: "slot" }),
  Object.freeze({ id: "adventure", name: "全卡综合冒险包", cost: 40, cardsPerPack: 3, filter: "all" }),
  Object.freeze({
    id: "rare",
    name: "稀有典藏包",
    cost: 65,
    cardsPerPack: 1,
    filter: "rare",
    cardType: "slot",
    ranks: RARE_RANKS,
  }),
  Object.freeze({ id: "spell", name: "咒语包", cost: 20, cardsPerPack: 3, filter: "spell" }),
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

export function packView(pack, altChance = DEFAULT_ALT_ART_PROBABILITY, overrides = undefined) {
  const overrideCost = Number(overrides?.cost);
  const overrideCardsPerPack = Number(overrides?.cardsPerPack);
  const view = {
    id: pack.id,
    name: pack.name,
    cost: Number.isSafeInteger(overrideCost) && overrideCost >= 0 ? overrideCost : pack.cost,
    cardsPerPack: Number.isSafeInteger(overrideCardsPerPack) && overrideCardsPerPack >= 0
      ? overrideCardsPerPack
      : pack.cardsPerPack,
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

// Scarcity-weighted gacha odds modeled on Greed Island canon card ranks.
// Rare packs distribute explicit bucket shares (SS 7% / S 22% / A 71%).
// Standard packs dampen by count^0.58 so high rarities stay genuinely scarce
// without allowing single-card ranks (e.g. lone D-rank in slot pool) to spam duplicates.
export const STANDARD_RANK_WEIGHTS = Object.freeze({
  SS: 4.5,
  S: 12,
  A: 30,
  B: 56,
  C: 78,
  D: 88,
  E: 100,
  F: 108,
  G: 112,
  H: 116,
  "—": 100,
});

export const RARE_PACK_RANK_SHARES = Object.freeze({
  SS: 7,
  S: 22,
  A: 71,
});

function canonicalRankKey(card) {
  const r = String(card?.rank ?? "").trim().toUpperCase();
  if (!r || r === "-") return "—";
  return r;
}

export function cardDropWeights(pool, pack) {
  if (!Array.isArray(pool) || pool.length === 0) return [];
  const counts = {};
  for (const card of pool) {
    const r = canonicalRankKey(card);
    counts[r] = (counts[r] || 0) + 1;
  }
  const isRare = pack?.filter === "rare" || pack?.id === "rare";
  return pool.map((card) => {
    const r = canonicalRankKey(card);
    const n = counts[r] || 1;
    if (isRare) {
      return (RARE_PACK_RANK_SHARES[r] ?? 10) / n;
    }
    return (STANDARD_RANK_WEIGHTS[r] ?? 95) / Math.pow(n, 0.58);
  });
}

export function summarizePackOdds(cards, pack) {
  const pool = eligibleCards(cards, pack);
  if (pool.length === 0) return [];
  const weights = cardDropWeights(pool, pack);
  const total = weights.reduce((sum, w) => sum + w, 0) || 1;
  const tiers = [
    { id: "mythic", label: "SS 神话", ranks: new Set(["SS"]), prob: 0 },
    { id: "cosmos", label: "S 传说", ranks: new Set(["S"]), prob: 0 },
    { id: "holo", label: "A/B 史诗", ranks: new Set(["A", "B"]), prob: 0 },
    { id: "satin", label: "C/D 精良", ranks: new Set(["C", "D"]), prob: 0 },
    { id: "matte", label: "E–H 普通", ranks: new Set(["E", "F", "G", "H", "—"]), prob: 0 },
  ];
  pool.forEach((card, idx) => {
    const r = canonicalRankKey(card);
    const bucket = tiers.find((t) => t.ranks.has(r)) || tiers[tiers.length - 1];
    bucket.prob += weights[idx] / total;
  });
  return tiers
    .filter((t) => t.prob > 0.0001)
    .map(({ id, label, prob }) => ({ id, label, prob }));
}

export function drawPack(cards, pack, random = Math.random, altArtProbability = DEFAULT_ALT_ART_PROBABILITY) {
  const pool = eligibleCards(cards, pack);
  if (pool.length === 0) return null;
  const weights = cardDropWeights(pool, pack);
  const totalWeight = weights.reduce((sum, w) => sum + w, 0);
  const draws = [];
  for (let index = 0; index < pack.cardsPerPack; index += 1) {
    let target = normalizedRandom(random) * totalWeight;
    let picked = pool[pool.length - 1];
    for (let i = 0; i < pool.length; i += 1) {
      target -= weights[i];
      if (target < 0) {
        picked = pool[i];
        break;
      }
    }
    draws.push({ id: picked.id, variant: normalizedRandom(random) < altArtProbability ? "alt" : "normal" });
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
