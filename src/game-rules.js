/* Shared card-pack rules used by the Node/Worker API and local browser mode. */

export const DEFAULT_ALT_ART_PROBABILITY = 0.04;

export const MAX_LUCK = 100;
export const LUCK_MAX_ALT_BONUS = 0.14; // 4% base -> up to 18% full-art at 100 luck
export const LUCK_PASSBOOK_CARD_ID = "013"; // 013 幸运存折 (+35% luck gain!)
export const RISK_DICE_CARD_ID = "025";     // 025 风险骰子
export const PALADIN_CARD_ID = "084";       // 084 圣骑士的首饰 (deflects 大凶!)

export const RISK_DICE_CHARGE = Object.freeze({
  cardId: RISK_DICE_CARD_ID,
  intervalMs: 3 * 60 * 1000,       // 3 minutes per roll charge
  maxCharges: 3,                   // Default cap: 3 stored rolls
  ownedIntervalMs: 2 * 60 * 1000,  // Owning 025 accelerates recovery to 2 minutes
  ownedMaxCharges: 5,              // Owning 025 expands capacity to 5 stored rolls
});

export const RARE_RANKS = Object.freeze(["SS", "S", "A"]);

export const STARTER_CARD_ID = "022";

export function clampLuck(value) {
  const n = Number(value);
  if (!Number.isFinite(n)) return 0;
  return Math.max(0, Math.min(MAX_LUCK, Math.round(n)));
}

export function getLuckTier(luck = 0) {
  const safe = clampLuck(luck);
  if (safe >= MAX_LUCK) return { id: "max", title: "大吉降临", en: "FORTUNE PEAK" };
  if (safe >= 60) return { id: "high", title: "鸿运将至", en: "RISING TIDE" };
  if (safe >= 30) return { id: "mid", title: "气运渐盛", en: "GATHERING" };
  return { id: "low", title: "微运初聚", en: "KINDLING" };
}

export function computeEffectiveAltChance(baseAlt = DEFAULT_ALT_ART_PROBABILITY, luck = 0) {
  const base = Number.isFinite(Number(baseAlt)) ? Number(baseAlt) : DEFAULT_ALT_ART_PROBABILITY;
  const ratio = clampLuck(luck) / MAX_LUCK;
  if (ratio <= 0) return Math.max(0, Math.min(1, base));
  return Math.min(1, Math.max(base, Math.min(0.65, base + ratio * LUCK_MAX_ALT_BONUS)));
}

export function computeLuckSummary(luck = 0, baseAlt = DEFAULT_ALT_ART_PROBABILITY) {
  const safeLuck = clampLuck(luck);
  const ratio = safeLuck / MAX_LUCK;
  return {
    luck: safeLuck,
    maxLuck: MAX_LUCK,
    ratio,
    isMaxLuck: safeLuck >= MAX_LUCK,
    tier: getLuckTier(safeLuck),
    ssMultiplier: Number((1 + ratio * 4.5).toFixed(2)),
    sMultiplier: Number((1 + ratio * 3.2).toFixed(2)),
    aMultiplier: Number((1 + ratio * 1.9).toFixed(2)),
    altChance: computeEffectiveAltChance(baseAlt, safeLuck),
  };
}

export function computeDiceState({
  diceAccrualAt = null,
  now = Date.now(),
  ownsDice = false,
  intervalMs = undefined,
  maxCharges = undefined,
} = {}) {
  const defaultInterval = ownsDice ? RISK_DICE_CHARGE.ownedIntervalMs : RISK_DICE_CHARGE.intervalMs;
  const defaultMax = ownsDice ? RISK_DICE_CHARGE.ownedMaxCharges : RISK_DICE_CHARGE.maxCharges;
  const safeInterval = Number.isFinite(Number(intervalMs)) && Number(intervalMs) > 0
    ? Number(intervalMs)
    : defaultInterval;
  const safeMax = Number.isFinite(Number(maxCharges)) && Number(maxCharges) > 0
    ? Math.floor(Number(maxCharges))
    : defaultMax;
  const current = Number(now);

  // NULL / unset anchor means fresh/full dice — ready to toss immediately.
  if (diceAccrualAt === null || diceAccrualAt === undefined || !Number.isFinite(Number(diceAccrualAt))) {
    return {
      cardId: RISK_DICE_CARD_ID,
      ownsDice: Boolean(ownsDice),
      charges: safeMax,
      maxCharges: safeMax,
      intervalMs: safeInterval,
      isFull: true,
      nextInMs: 0,
      nextChargeAt: null,
      diceAccrualAt: null,
    };
  }

  const anchor = Number(diceAccrualAt);
  const elapsed = Math.max(0, current - anchor);
  const rawCharges = Math.floor(elapsed / safeInterval);
  const charges = Math.min(safeMax, rawCharges);
  const isFull = charges >= safeMax;
  const nextInMs = isFull ? 0 : safeInterval - (elapsed % safeInterval);

  return {
    cardId: RISK_DICE_CARD_ID,
    ownsDice: Boolean(ownsDice),
    charges,
    maxCharges: safeMax,
    intervalMs: safeInterval,
    isFull,
    nextInMs,
    nextChargeAt: isFull ? null : new Date(current + nextInMs).toISOString(),
    diceAccrualAt: isFull ? null : new Date(anchor).toISOString(),
  };
}

export function computeDiceConsume({
  diceAccrualAt = null,
  now = Date.now(),
  ownsDice = false,
  intervalMs = undefined,
  maxCharges = undefined,
} = {}) {
  const state = computeDiceState({ diceAccrualAt, now, ownsDice, intervalMs, maxCharges });
  if (state.charges <= 0) {
    return {
      allowed: false,
      nextAccrualAt: diceAccrualAt === null || diceAccrualAt === undefined ? null : Number(diceAccrualAt),
      state,
    };
  }
  const current = Number(now);
  // If full, spending 1 charge leaves (maxCharges - 1) and starts the next slot timer at now.
  // If recharging below cap, shift anchor forward by 1 intervalMs to preserve partial progress!
  const nextAccrualAt = state.isFull
    ? current - (state.maxCharges - 1) * state.intervalMs
    : Number(diceAccrualAt) + state.intervalMs;

  const nextState = computeDiceState({
    diceAccrualAt: nextAccrualAt,
    now: current,
    ownsDice,
    intervalMs: state.intervalMs,
    maxCharges: state.maxCharges,
  });

  return {
    allowed: true,
    nextAccrualAt,
    state: nextState,
  };
}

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

function luckWeightMultiplier(rank, luck = 0) {
  const ratio = clampLuck(luck) / MAX_LUCK;
  if (ratio <= 0) return 1;
  switch (rank) {
    case "SS": return 1 + ratio * 4.5;
    case "S": return 1 + ratio * 3.2;
    case "A": return 1 + ratio * 1.9;
    case "B": return 1 + ratio * 1.15;
    case "C":
    case "D": return Math.max(0.75, 1 - ratio * 0.15);
    default: return Math.max(0.42, 1 - ratio * 0.58);
  }
}

export function cardDropWeights(pool, pack, luck = 0) {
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
    const base = isRare
      ? (RARE_PACK_RANK_SHARES[r] ?? 10) / n
      : (STANDARD_RANK_WEIGHTS[r] ?? 95) / Math.pow(n, 0.58);
    return base * luckWeightMultiplier(r, luck);
  });
}

export function summarizePackOdds(cards, pack, luck = 0) {
  const pool = eligibleCards(cards, pack);
  if (pool.length === 0) return [];
  const weights = cardDropWeights(pool, pack, luck);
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

function pickWeighted(pool, weights, random) {
  const totalWeight = weights.reduce((sum, w) => sum + w, 0);
  let target = normalizedRandom(random) * totalWeight;
  let picked = pool[pool.length - 1];
  for (let i = 0; i < pool.length; i += 1) {
    target -= weights[i];
    if (target < 0) {
      picked = pool[i];
      break;
    }
  }
  return picked;
}

export function drawPack(
  cards,
  pack,
  random = Math.random,
  altArtProbability = DEFAULT_ALT_ART_PROBABILITY,
  { luck = 0 } = {},
) {
  const pool = eligibleCards(cards, pack);
  if (pool.length === 0) return null;
  const safeLuck = clampLuck(luck);
  const weights = cardDropWeights(pool, pack, safeLuck);
  const effectiveAlt = computeEffectiveAltChance(altArtProbability, safeLuck);
  const draws = [];
  for (let index = 0; index < pack.cardsPerPack; index += 1) {
    const picked = pickWeighted(pool, weights, random);
    draws.push({ id: picked.id, variant: normalizedRandom(random) < effectiveAlt ? "alt" : "normal" });
  }

  // Max-Luck (100/100) Golden Guarantee: ensure at least 1 card is A/S/SS or Full-Art Alt!
  if (safeLuck >= MAX_LUCK && draws.length > 0) {
    const poolById = new Map(pool.map((c) => [c.id, c]));
    const alreadyGreat = draws.some((d) => {
      if (d.variant === "alt") return true;
      const r = canonicalRankKey(poolById.get(d.id));
      return r === "SS" || r === "S" || r === "A";
    });
    if (!alreadyGreat) {
      const rarePool = pool.filter((c) => {
        const r = canonicalRankKey(c);
        return r === "SS" || r === "S" || r === "A";
      });
      if (rarePool.length > 0) {
        const rareWeights = cardDropWeights(rarePool, { ...pack, filter: "rare" }, safeLuck);
        const boosted = pickWeighted(rarePool, rareWeights, random);
        draws[draws.length - 1] = {
          id: boosted.id,
          variant: normalizedRandom(random) < Math.max(0.25, effectiveAlt) ? "alt" : "normal",
        };
      } else {
        draws[draws.length - 1] = { ...draws[draws.length - 1], variant: "alt" };
      }
    }
  }

  return draws;
}

const LUCK_GAIN_BY_RANK = Object.freeze({
  SS: 0,
  S: 0,
  A: 4,
  B: 8,
  C: 11,
  D: 12,
  E: 16,
  F: 16,
  G: 16,
  H: 16,
  "—": 12,
});

export function computeNextLuck({
  currentLuck = 0,
  draws = [],
  catalogById = new Map(),
  ownedCardIdsBefore = new Set(),
  hasPassbook = false,
} = {}) {
  const before = clampLuck(currentLuck);
  const owned = ownedCardIdsBefore instanceof Set ? ownedCardIdsBefore : new Set(ownedCardIdsBefore ?? []);
  const consumedMaxLuck = before >= MAX_LUCK;

  let hitJackpot = false;
  let gained = 0;
  for (const draw of draws) {
    const card = catalogById instanceof Map ? catalogById.get(String(draw.id)) : null;
    const rank = canonicalRankKey(card);
    if (draw.variant === "alt" || rank === "SS" || rank === "S") {
      hitJackpot = true;
    }
    const baseGain = LUCK_GAIN_BY_RANK[rank] ?? 12;
    const dupBonus = owned.has(String(draw.id)) ? 4 : 0;
    gained += baseGain + dupBonus;
  }

  if (consumedMaxLuck || hitJackpot) {
    return {
      luckBefore: before,
      nextLuck: 0,
      luckDelta: -before,
      hitJackpot,
      consumedMaxLuck,
      passbookBonus: false,
    };
  }

  const multiplier = hasPassbook ? 1.35 : 1;
  const finalGain = Math.max(4, Math.round(gained * multiplier));
  const nextLuck = clampLuck(before + finalGain);
  return {
    luckBefore: before,
    nextLuck,
    luckDelta: nextLuck - before,
    hitJackpot: false,
    consumedMaxLuck: false,
    passbookBonus: Boolean(hasPassbook),
  };
}

export const CARD_EGG_LUCK_BONUSES = Object.freeze({
  "013": 22, // 幸运存折 · 刷今日小幸运
  "017": 20, // 大天使的气息 · 圣光治愈厄运
  "098": 12, // 银犬 · 摸摸吐银光
  "020": 10, // 心度计 · 调回 12 点恢复平静
  "049": 8,  // 掌上人鱼 · 倾听歌声
  "051": 8,  // 掌上飞龙 · 喂食学会说话
  "585": 8,  // 泡泡马 · 连破红白泡
  "003": 6,  // 涌水之壶 · 倾倒清泉
  "079": 6,  // 彩虹钻石 · 七彩折射
  "081": 6,  // 蓝色行星 · 宇宙星光
  "084": 6,  // 圣骑士的首饰 · 净化祝福
  "1039": 6, // 同行 · 旅途好兆头
});

export function applyRiskDiceRoll({
  currentLuck = 0,
  ownsDice = false,
  ownsPaladin = false,
  random = Math.random,
} = {}) {
  const before = clampLuck(currentLuck);
  const face = Math.floor(normalizedRandom(random) * 20) + 1; // 1..19 Lucky, 20 Unlucky
  const isLucky = face !== 20;

  if (isLucky) {
    const luckGain = ownsDice ? 18 : 12;
    const coinBonus = before < MAX_LUCK ? (ownsDice ? 3 : 2) : 0;
    const nextLuck = clampLuck(before + luckGain);
    return {
      face,
      isLucky: true,
      shieldedByPaladin: false,
      luckBefore: before,
      nextLuck,
      luckDelta: nextLuck - before,
      coinBonus,
    };
  }

  // 1/20 大凶! Paladin's Necklace (084) canonically deflects curses!
  if (ownsPaladin) {
    const nextLuck = clampLuck(before + 10);
    return {
      face,
      isLucky: false,
      shieldedByPaladin: true,
      luckBefore: before,
      nextLuck,
      luckDelta: nextLuck - before,
      coinBonus: 0,
    };
  }

  const nextLuck = before <= 15 ? 0 : Math.floor(before * 0.4);
  return {
    face,
    isLucky: false,
    shieldedByPaladin: false,
    luckBefore: before,
    nextLuck,
    luckDelta: nextLuck - before,
    coinBonus: 0,
  };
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
