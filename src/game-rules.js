/* Shared card-pack rules used by the Node/Worker API and local browser mode. */
import { ECONOMY } from "./domain/economy-config.ts";
import { repeatedChance } from "./domain/effect-scaling.ts";
import {
  ENDGAME_TEN_PACKS,
  PACK_LADDER,
  RARE_PACK_RANKS,
  TEN_DRAW_PACK_META,
  canRollAltForCard,
  cardInPackPool,
  isRegularCard,
  packPool,
} from "./pack-ladder.js";

export const DEFAULT_ALT_ART_PROBABILITY = 0.04;

export const MAX_LUCK = 100;
export const LUCK_MAX_ALT_BONUS = 0.14; // Internal luck curve for alt-art chance
export const LUCK_PASSBOOK_CARD_ID = "013"; // 013 幸运存折 (reveals the hidden luck meter + 10% reset floor)
export const RISK_DICE_CARD_ID = "025";     // 025 风险骰子 (unlocks Dorias Risky Dice after 013!)
export const PALADIN_CARD_ID = "084";       // 084 圣骑士的首饰 (deflects 大凶 + 5% reset floor)
export const MOOD_CLOCK_CARD_ID = "020";    // 020 心度计 (5% reset floor)
export const RAINBOW_DIAMOND_CARD_ID = "079"; // 079 彩虹钻石 (v4: no luck floor)
export const BLUE_PLANET_CARD_ID = "081";   // 081 蓝色行星 (v4: no luck floor)
export const ANGEL_BREATH_CARD_ID = "017";  // 017 大天使的气息 (10% reset floor + alt aura)
export const SILVER_HOUND_CARD_ID = "098";  // 098 银犬 (v4: no luck floor; dup luck aura kept for callers that pass it)

export const ANGEL_BREATH_ALT_BONUS = 0.02;
export const SILVER_HOUND_DUP_LUCK_BONUS = 3;

export const PASSBOOK_PITY_DRAWS = 10; // Internal rule: guaranteed 013 within first 10 eligible draws
export const RISK_DICE_PITY_DRAWS = 20; // Internal rule: guaranteed 025 within first 20 eligible draws (strictly after 013)

/* Lucky Relics that raise the starting luck floor whenever luck resets (v4 §6).
 * Order matches the sequential card-bounce choreography after a jackpot reset.
 * Book!-aware callers pass `customFloor` to computeNextLuck instead (084 scales
 * with its level there); this ownership-based list is the legacy fallback. */
export const LUCKY_FLOOR_RELICS = Object.freeze([
  Object.freeze({ id: LUCK_PASSBOOK_CARD_ID, bonus: 10, name: "幸运存折", short: "013 幸运存折", tone: "gold" }),
  Object.freeze({ id: ANGEL_BREATH_CARD_ID, bonus: 10, name: "大天使的气息", short: "017 大天使的气息", tone: "angel" }),
  Object.freeze({ id: MOOD_CLOCK_CARD_ID, bonus: 5, name: "心度计", short: "020 心度计", tone: "gold" }),
  Object.freeze({ id: PALADIN_CARD_ID, bonus: 5, name: "圣骑士的首饰", short: "084 圣骑士的首饰", tone: "emerald" }),
]);

export function computeLuckyFloor(ownedCardIds) {
  const owned = ownedCardIds instanceof Set ? ownedCardIds : new Set(ownedCardIds ?? []);
  const contributors = [];
  let total = 0;
  for (const relic of LUCKY_FLOOR_RELICS) {
    if (owned.has(relic.id)) {
      contributors.push(relic);
      total += relic.bonus;
    }
  }
  return {
    total: clampLuck(total),
    contributors,
  };
}

export const RISK_DICE_CHARGE = Object.freeze({
  cardId: RISK_DICE_CARD_ID,
  intervalMs: 3 * 60 * 1000,       // Legacy default reference
  maxCharges: 3,                   // Legacy default reference
  ownedIntervalMs: 2 * 60 * 1000,  // 2 minutes per dice roll charge
  ownedMaxCharges: 5,              // Max cap at Lv.5 (grows 1 -> 2 -> 3 -> 4 -> 5 by card level!)
});

/** 013 幸运存折 reset floor by card level (Lv.1 -> 15, Lv.2 -> 21, ..., Lv.7 -> 51, boosted scales cleanly) */
export function passbookFloorForLevel(level = 1) {
  const lv = Math.max(1, Math.floor(Number(level) || 1));
  return Math.min(MAX_LUCK, 15 + (lv - 1) * 6);
}

/** 025 风险骰子 max stored rolls (fixed 5 base charges + capacity sub-affix bonus; upgrades scale reward multiplier) */
export function riskDiceMaxChargesForLevel(_level = 1, capacityBonus = 0) {
  const cap = Math.max(0, Math.floor(Number(capacityBonus) || 0));
  return RISK_DICE_CHARGE.ownedMaxCharges + cap;
}

export const RARE_RANKS = RARE_PACK_RANKS;

export const STARTER_CARD_ID = "022";

/* Canonical special-ability registry shared by Opening, CardDetail, Collection & LuckDock.
 * Uses evocative Greed Island canon phrasing rather than raw odds spreadsheets. */
export const SPECIAL_CARD_EFFECTS = Object.freeze({
  [LUCK_PASSBOOK_CARD_ID]: Object.freeze({
    id: LUCK_PASSBOOK_CARD_ID,
    kind: "aura",
    kindLabel: "持有光环",
    modeLabel: "放进 Book! 生效",
    badge: "光环",
    shortChip: "013 幸运存折",
    floorBonus: passbookFloorForLevel(1),
    title: "幸运存折 · 奇运显形",
    summary: "出战后显示奇运刻度。中奖重置时，1 级至少保留 15 点奇运。",
    unlockNotice: "放进 Book! 看见奇运，重置后仍保留一部分。",
    tone: "gold",
  }),
  [RISK_DICE_CARD_ID]: Object.freeze({
    id: RISK_DICE_CARD_ID,
    kind: "active",
    kindLabel: "主动秘宝",
    modeLabel: "放进 Book! 生效",
    badge: "玩法",
    shortChip: "025 风险骰子",
    title: "多利亚斯风险骰子",
    summary: "二十面骰有十九面大吉、一面大凶。放入 Book! 出战后解锁商店「风险骰子」赌台，可凭手气为幸运存折快速积攒吉运并偶得金币；若掷出大凶，积存的好运也会随之消散。",
    unlockNotice: "放进 Book! 解锁商店「风险骰子」赌台：十九面大吉可助幸运存折快速蓄运，一面大凶则伴随风险。",
    tone: "obsidian",
  }),
  [PALADIN_CARD_ID]: Object.freeze({
    id: PALADIN_CARD_ID,
    kind: "aura",
    kindLabel: "出战光环",
    modeLabel: "放进 Book! 生效",
    badge: "光环",
    shortChip: "084 圣骑士的首饰",
    title: "圣骑士的守护光环",
    summary: "佩戴者可反弹诅咒。放入 Book! 出战生效：投掷风险骰子遭遇「大凶」时将自动反弹厄运并化险为夷；对决中的防壁也会升级为反射。",
    unlockNotice: "放进 Book! 激活光环：护佑风险骰子免受大凶反噬，并将对决防壁升级为反射。",
    tone: "emerald",
  }),
  [MOOD_CLOCK_CARD_ID]: Object.freeze({
    id: MOOD_CLOCK_CARD_ID,
    kind: "aura",
    kindLabel: "出战秘宝",
    modeLabel: "放进 Book! 生效",
    badge: "光环",
    shortChip: "020 心度计",
    title: "澄心定运光环",
    summary: "可令心绪归回十二点平静的奇异怀表。放入 Book! 出战生效：任意时段连续离线满 6 小时后，回归即可领取安眠金币。",
    unlockNotice: "放进 Book! 激活：连续离线满 6 小时回归即可领取安眠金币。",
    tone: "gold",
  }),
  [RAINBOW_DIAMOND_CARD_ID]: Object.freeze({
    id: RAINBOW_DIAMOND_CARD_ID,
    kind: "aura",
    kindLabel: "持有光环",
    modeLabel: "放进 Book! 生效",
    badge: "光环",
    shortChip: "079 彩虹钻石",
    title: "彩虹折射",
    summary: "将左邻已装备的副词条分享给右邻，扩容按原阶生效。",
    unlockNotice: "放在两张卡中间，将左邻的副词条分享给右邻。",
    tone: "prismatic",
  }),
  [SILVER_HOUND_CARD_ID]: Object.freeze({
    id: SILVER_HOUND_CARD_ID,
    kind: "aura",
    kindLabel: "持有光环",
    modeLabel: "放进 Book! 生效",
    badge: "光环",
    shortChip: "098 银犬",
    title: "吞金银盆",
    summary: "出战时，付费开包的重复卡能炼成白银。每 100 白银可兑换半价券或经验。",
    unlockNotice: "放进 Book!，将付费包里的重复卡炼成白银。",
    tone: "silver",
  }),
  [BLUE_PLANET_CARD_ID]: Object.freeze({
    id: BLUE_PLANET_CARD_ID,
    kind: "aura",
    kindLabel: "持有光环",
    modeLabel: "放进 Book! 生效",
    badge: "光环",
    shortChip: "081 蓝色行星",
    title: "星蓝辉光",
    summary: `增强右侧宝石。图鉴每收录 20 种卡，全队产金 +${ECONOMY.planetBlockPct}%。`,
    unlockNotice: "放进 Book!，增强右侧宝石，收录图鉴增加产金。",
    tone: "cosmos",
  }),
  [ANGEL_BREATH_CARD_ID]: Object.freeze({
    id: ANGEL_BREATH_CARD_ID,
    kind: "aura",
    kindLabel: "出战秘宝",
    modeLabel: "放进 Book! 生效",
    badge: "光环",
    shortChip: "017 大天使的气息",
    title: "大天使的圣息光环",
    summary: "出战时获得异画祝福。蓄力 24 小时后，可点化 1 张尚未获得异画的常规出战卡，并赋予 S 或 SS 级副词条。",
    unlockNotice: "放进 Book!，蓄满后可点化常规出战卡，附赠 S 或 SS 级副词条。",
    tone: "angel",
  }),
  [STARTER_CARD_ID]: Object.freeze({
    id: STARTER_CARD_ID,
    kind: "active",
    kindLabel: "主动秘宝",
    modeLabel: "解锁定期补给",
    badge: "补给",
    shortChip: "022 脱拉A梦腹袋",
    title: "四次元腹袋金库",
    summary: "解锁商店「脱拉A梦的腹袋」：每隔片刻腹袋便会自动积蓄金币，随时可在商店或本卡详情页领取。",
    unlockNotice: "已开启「脱拉A梦的腹袋」：可定期向脱拉A梦领取腹袋金币。",
    tone: "gold",
  }),
  "607": Object.freeze({
    id: "607",
    kind: "instant",
    kindLabel: "即时兑付",
    modeLabel: "抽到立得金币",
    badge: "现钞",
    shortChip: "607 万金礼券",
    title: "万金礼券 · 现钞兑付",
    summary: "抽到即兑，最多 15 金币。按商会剩余返奖余额发放。",
    unlockNotice: "现钞已结算，实收见本包明细。",
    tone: "gold",
  }),
});

export function getSpecialCardEffect(cardId) {
  if (cardId === null || cardId === undefined) return null;
  return SPECIAL_CARD_EFFECTS[String(cardId)] || null;
}

export function clampLuck(value) {
  const n = Number(value);
  if (!Number.isFinite(n)) return 0;
  return Math.max(0, Math.min(MAX_LUCK, Math.round(n)));
}

export function getLuckTier(luck = 0) {
  const safe = clampLuck(luck);
  if (safe >= MAX_LUCK) {
    return {
      id: "max",
      title: "大吉盈满",
      en: "FORTUNE PEAK",
      flavor: "存折已满 · 大吉征兆显现，下一次拆包必有不凡邂逅！",
    };
  }
  if (safe >= 60) {
    return {
      id: "high",
      title: "鸿运盈页",
      en: "RISING TIDE",
      flavor: "积存的幸运已相当丰厚，稀世卡片的气息近在咫尺。",
    };
  }
  if (safe >= 30) {
    return {
      id: "mid",
      title: "余运渐厚",
      en: "GATHERING",
      flavor: "存折页间泛起温润微光，启封时似有隐约异象。",
    };
  }
  return {
    id: "low",
    title: "微运初存",
    en: "KINDLING",
    flavor: "平日错失的微小好运正悄然存入存折，留待日后折现。",
  };
}

/**
 * Dual-track v6 Alt-Art probability:
 * - Luck (0-100) focuses strictly on A/S/SS rarity & 100-luck high-rank guarantee.
 * - Full-Art chance is driven by base rate × dedicated Alt-Art auras (077/509) × 004 Hot Spring burst window!
 */
export function computeEffectiveAltChance(
  baseAlt = DEFAULT_ALT_ART_PROBABILITY,
  _luck = 0,
  { hasAngelBreath = false, altMult = 1, altBurstMult = 1 } = {},
) {
  const base = Number.isFinite(Number(baseAlt)) ? Number(baseAlt) : DEFAULT_ALT_ART_PROBABILITY;
  const angelBonus = hasAngelBreath ? ANGEL_BREATH_ALT_BONUS : 0;
  const mult = Number.isFinite(Number(altMult)) && Number(altMult) > 0 ? Number(altMult) : 1;
  const burst = Number.isFinite(Number(altBurstMult)) && Number(altBurstMult) > 0 ? Number(altBurstMult) : 1;
  if (angelBonus <= 0 && mult === 1 && burst === 1) return Math.max(0, Math.min(1, base));
  const boosted = repeatedChance(base + angelBonus, mult * burst);
  return Math.min(1, Math.max(base, boosted));
}

export function computeLuckSummary(
  luck = 0,
  baseAlt = DEFAULT_ALT_ART_PROBABILITY,
  { hasAngelBreath = false } = {},
) {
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
    altChance: computeEffectiveAltChance(baseAlt, safeLuck, { hasAngelBreath }),
    angelAltBonus: hasAngelBreath ? ANGEL_BREATH_ALT_BONUS : 0,
  };
}

export function computeDiceState({
  diceAccrualAt = null,
  now = Date.now(),
  ownsDice = false,
  intervalMs = undefined,
  maxCharges = undefined,
} = {}) {
  const unlocked = Boolean(ownsDice);
  const defaultInterval = unlocked ? RISK_DICE_CHARGE.ownedIntervalMs : RISK_DICE_CHARGE.intervalMs;
  const defaultMax = unlocked ? RISK_DICE_CHARGE.ownedMaxCharges : RISK_DICE_CHARGE.maxCharges;
  const safeInterval = Number.isFinite(Number(intervalMs)) && Number(intervalMs) > 0
    ? Number(intervalMs)
    : defaultInterval;
  const safeMax = Number.isFinite(Number(maxCharges)) && Number(maxCharges) > 0
    ? Math.floor(Number(maxCharges))
    : defaultMax;
  const current = Number(now);

  // Risky Dice stays locked until the player actually draws card No. 025!
  if (!unlocked) {
    return {
      cardId: RISK_DICE_CARD_ID,
      unlocked: false,
      ownsDice: false,
      charges: 0,
      maxCharges: safeMax,
      intervalMs: safeInterval,
      isFull: false,
      nextInMs: 0,
      nextChargeAt: null,
      diceAccrualAt: null,
    };
  }

  // NULL / unset anchor once unlocked means fresh/full dice — ready to toss immediately.
  if (diceAccrualAt === null || diceAccrualAt === undefined || !Number.isFinite(Number(diceAccrualAt))) {
    return {
      cardId: RISK_DICE_CARD_ID,
      unlocked: true,
      ownsDice: true,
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
    unlocked: true,
    ownsDice: true,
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
  if (!state.unlocked) {
    return {
      allowed: false,
      locked: true,
      nextAccrualAt: null,
      state,
    };
  }
  if (state.charges <= 0) {
    return {
      allowed: false,
      locked: false,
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
    ownsDice: true,
    intervalMs: state.intervalMs,
    maxCharges: state.maxCharges,
  });

  return {
    allowed: true,
    locked: false,
    nextAccrualAt,
    state: nextState,
  };
}

// Newcomers arrive in Masadora with 0 coins so placing starter 022 into Book!
// and claiming its primed charge immediately proves the core "Book! -> coins ->
// pack" loop. Keeping this constant in shared rules keeps local/server aligned.
export const STARTER_WELCOME_COINS = 0;

export const STARTER_PACK = Object.freeze({
  id: "starter",
  name: "登岛初遇卡包",
  cost: 0,
  cardsPerPack: 1,
  filter: "starter",
  cardId: STARTER_CARD_ID,
});

export const MILESTONE_PASSBOOK_PACK = Object.freeze({
  id: "milestone-passbook",
  name: "十包里程碑礼",
  cost: 0,
  cardsPerPack: 1,
  filter: "milestone-passbook",
  cardId: LUCK_PASSBOOK_CARD_ID,
  requiredPacks: PASSBOOK_PITY_DRAWS,
});

export const MILESTONE_DICE_PACK = Object.freeze({
  id: "milestone-dice",
  name: "二十包里程碑礼",
  cost: 0,
  cardsPerPack: 1,
  filter: "milestone-dice",
  cardId: RISK_DICE_CARD_ID,
  requiredPacks: RISK_DICE_PITY_DRAWS,
});

const RELIC_PACK_BASE = PACK_LADDER.find((entry) => entry.id === "relic");

// Antokiba exchange-shop S02: a permanently unlocked ten-card paid pack. This
// is deliberately outside PACK_LADDER / PACK_CONFIG so the ordinary shop
// ladder and its listings remain unchanged; the normal opening endpoint
// resolves the canonical special pack by id after validating the S02 key.
export const TEN_DRAW_PACK = Object.freeze({
  id: "trade_ten",
  name: "十连抽卡包",
  cost: (Number(RELIC_PACK_BASE?.cost) || 10) * 20,
  cardsPerPack: 10,
  filter: "all",
  ...TEN_DRAW_PACK_META,
});

export const MILESTONE_PACKS = Object.freeze([
  MILESTONE_PASSBOOK_PACK,
  MILESTONE_DICE_PACK,
]);

export function findMilestonePack(packId) {
  const target = String(packId || "");
  return MILESTONE_PACKS.find((p) => p.id === target) ?? null;
}

const SPECIAL_FREE_PACK_IDS = new Set([
  STARTER_PACK.id,
  MILESTONE_PASSBOOK_PACK.id,
  MILESTONE_DICE_PACK.id,
]);

export function isPaidOpeningPackId(packId) {
  return !SPECIAL_FREE_PACK_IDS.has(String(packId || ""));
}

/* Determines retroactive/milestone reward packs eligible for a player based on cumulative paid packs opened.
 * Guarantees strict order: 013 Luck Passbook (10+ packs) always precedes 025 Risky Dice (20+ packs).
 * Players who already own the card or already claimed the milestone pack will NOT receive duplicates. */
export function computePendingMilestones({
  paidPacksCount = 0,
  ownedCardIds = new Set(),
  claimedMilestoneIds = new Set(),
} = {}) {
  const count = Math.max(0, Math.floor(Number(paidPacksCount) || 0));
  const owned = ownedCardIds instanceof Set ? ownedCardIds : new Set(ownedCardIds ?? []);
  const claimed = claimedMilestoneIds instanceof Set ? claimedMilestoneIds : new Set(claimedMilestoneIds ?? []);

  if (
    count >= MILESTONE_PASSBOOK_PACK.requiredPacks &&
    !owned.has(LUCK_PASSBOOK_CARD_ID) &&
    !claimed.has(MILESTONE_PASSBOOK_PACK.id)
  ) {
    return [MILESTONE_PASSBOOK_PACK.id];
  }

  if (
    count >= MILESTONE_DICE_PACK.requiredPacks &&
    owned.has(LUCK_PASSBOOK_CARD_ID) &&
    !owned.has(RISK_DICE_CARD_ID) &&
    !claimed.has(MILESTONE_DICE_PACK.id)
  ) {
    return [MILESTONE_DICE_PACK.id];
  }

  return [];
}

export function drawMilestonePack(
  cards,
  milestoneId,
  random = Math.random,
  altArtProbability = DEFAULT_ALT_ART_PROBABILITY,
) {
  const pack = findMilestonePack(milestoneId);
  if (!pack) return null;
  const target = cards.find((card) => String(card.id) === pack.cardId) ?? null;
  if (!target) return null;
  const variant = normalizedRandom(random) < altArtProbability ? "alt" : "normal";
  return [{ id: String(target.id), variant }];
}

export const TORAEMON_POCKET = Object.freeze({
  cardId: STARTER_CARD_ID,
  intervalMs: 5 * 60 * 1000,
  coinsPerCharge: 10,
  maxCharges: 3,
});

// Every formal pack ID has its own printed wrapper. Keep this whitelist as the
// single source for shop thumbnails, opening stages, and their preload URLs.
// `starter` is intentionally separate from the paid relic pack: old saves keep
// their original pack ID, while new renders can show the correct gift artwork.
export const PACK_ART_IDS = Object.freeze([
  "starter",
  "relic",
  "adventure",
  "dorias",
  "rare",
  "spell",
  "pure_slot",
  "slot_trio",
  "full_art",
  "stereo_art",
  TEN_DRAW_PACK.id,
  MILESTONE_PASSBOOK_PACK.id,
  MILESTONE_DICE_PACK.id,
]);

const PACK_ART_ALIASES = Object.freeze({
  rare_ten: "rare",
  full_art_ten: "full_art",
  stereo_ten: "stereo_art",
});

export function packArtId(packId) {
  const id = String(packId);
  if (PACK_ART_ALIASES[id]) return PACK_ART_ALIASES[id];
  return PACK_ART_IDS.includes(id) ? id : "relic";
}

// v4 pack ladder (src/pack-ladder.js is the source of truth): relic opens from
// the start; the other 7 packs unlock via progression & spend milestones.
function packConfigFromLadder(entry) {
  const config = {
    id: entry.id,
    name: entry.name,
    cost: entry.cost,
    cardsPerPack: entry.cardsPerPack,
    filter: entry.filter,
    packWeight: entry.packWeight,
    eventGaugeGain: entry.eventGaugeGain,
    altMeterGain: entry.altMeterGain,
    altChance: entry.altChance,
    luckScale: entry.luckScale,
    dupExpMult: entry.dupExpMult,
  };
  if (entry.cardType) config.cardType = entry.cardType;
  if (Array.isArray(entry.ranks)) config.ranks = entry.ranks;
  config.forceAlt = Boolean(entry.forceAlt);
  if (entry.affixTable) config.affixTable = entry.affixTable;
  if (entry.affixFloor) config.affixFloor = entry.affixFloor;
  if (entry.guaranteedMinRank) config.guaranteedMinRank = entry.guaranteedMinRank;
  if (entry.guaranteedHighAffix) config.guaranteedHighAffix = true;
  if (entry.endgame) config.endgame = true;
  return Object.freeze(config);
}

export function resolvePackAltChance(pack, altArtProbability = DEFAULT_ALT_ART_PROBABILITY) {
  if (pack?.forceAlt) return 1;
  const base = Number.isFinite(Number(altArtProbability)) ? Number(altArtProbability) : DEFAULT_ALT_ART_PROBABILITY;
  if (base <= 0) return 0;
  if (base >= 1) return 1;
  if (typeof pack?.altChance === "number" && Number.isFinite(pack.altChance)) {
    const scale = base / DEFAULT_ALT_ART_PROBABILITY;
    return Math.max(0, Math.min(1, Number((pack.altChance * scale).toFixed(4))));
  }
  return Math.max(0, Math.min(1, base));
}

export const PACK_CONFIG = Object.freeze(PACK_LADDER.map(packConfigFromLadder));
export const ENDGAME_PACK_CONFIG = Object.freeze(ENDGAME_TEN_PACKS.map(packConfigFromLadder));

export function packConfigs(costOverrides = undefined) {
  return PACK_CONFIG.map((pack) => ({
    ...pack,
    ranks: pack.ranks ? [...pack.ranks] : undefined,
    cost: Number.isSafeInteger(costOverrides?.[pack.id]) && costOverrides[pack.id] >= 0
      ? costOverrides[pack.id]
      : pack.cost,
  }));
}

export function endgamePackConfigs(costOverrides = undefined) {
  return ENDGAME_PACK_CONFIG.map((pack) => ({
    ...pack,
    ranks: pack.ranks ? [...pack.ranks] : undefined,
    cost: Number.isSafeInteger(costOverrides?.[pack.id]) && costOverrides[pack.id] >= 0
      ? costOverrides[pack.id]
      : pack.cost,
  }));
}

export function findPackConfig(id, costOverrides = undefined) {
  const key = String(id || "");
  if (key === TEN_DRAW_PACK.id) return TEN_DRAW_PACK;
  const fromStandard = packConfigs(costOverrides).find((p) => p.id === key);
  if (fromStandard) return fromStandard;
  return endgamePackConfigs(costOverrides).find((p) => p.id === key) ?? null;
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
    altChance: resolvePackAltChance(pack, altChance),
  };
  if (pack.cardType) view.cardType = pack.cardType;
  if (Array.isArray(pack.ranks)) view.ranks = [...pack.ranks];
  if (pack.forceAlt) view.forceAlt = true;
  if (pack.affixTable) view.affixTable = pack.affixTable;
  return view;
}

export function findPack(packs, id) {
  return packs.find((pack) => pack.id === id) ?? null;
}

/** Pool membership: event-reserved cards never drop from a regular pack, and
 *  cards on the 014 sever board are skipped when `severed` is passed. */
export function cardMatchesPack(card, pack, options = {}) {
  return cardInPackPool(card, pack, options);
}

export function eligibleCards(
  cards,
  pack,
  { severed = [], recordedCardIds = [], unlockedAltIds = [], unlockedStereoIds = [] } = {},
) {
  const list = Array.isArray(cards) ? cards : [];
  const matched = packPool(list, pack, { severed, recordedCardIds, unlockedAltIds, unlockedStereoIds });
  if (matched.length === 0 && pack?.filter === "themed") {
    // Incomplete/legacy catalogues: fall back to every regular non-spell card.
    return list.filter((card) => isRegularCard(card, { severed, recordedCardIds }) && card.type !== "spell");
  }
  return matched;
}

function normalizedRandom(random) {
  const value = Number(random());
  return Number.isFinite(value) && value >= 0 && value < 1 ? value : Math.random();
}

// Scarcity-weighted gacha odds modeled on Greed Island canon card ranks.
// Rare packs distribute explicit bucket shares (SS 7% / S 22% / A 71%).
// Standard packs dampen by count^0.45 so high rarities stay genuinely scarce
// (only A is Epic, B/C is Fine, D-H is Common) without allowing lone ranks
// like 084 (D) in the specified slot pool to spam duplicates.
export const STANDARD_RANK_WEIGHTS = Object.freeze({
  SS: 3.4,
  S: 8.8,
  A: 17.5,
  B: 72,
  C: 86,
  D: 94,
  E: 104,
  F: 110,
  G: 114,
  H: 118,
  "—": 102,
});

export const RARE_PACK_RANK_SHARES = Object.freeze({
  SS: 7,
  S: 22,
  A: 71,
});

// Preserve the old 25-card pool's base shares to two decimal places.
// Adding another S (098) should split that rank, not make S more common.
export const FORTUNE_PACK_RANK_SHARES = Object.freeze({
  S: 1.38, A: 9.73, B: 42.19, C: 13.48, D: 14.73, H: 18.49,
});

// Dedicated bucket shares for consumable Spell Packs (prevents lone ranks from distorting
// ammo rates and gives players exciting S/SS heist trump pulls ~32% per 3-card pack).
export const SPELL_PACK_RANK_SHARES = Object.freeze({
  SS: 2,
  S: 10,
  A: 22,
  B: 26,
  C: 18,
  D: 10,
  E: 7,
  F: 5,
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
    case "B": return Math.max(0.82, 1 - ratio * 0.18);
    case "C": return Math.max(0.72, 1 - ratio * 0.28);
    default: return Math.max(0.42, 1 - ratio * 0.58);
  }
}

/** Paid duplicate-only packs help fill the album, without increasing the chance of a rarer rank. */
export const DISCOVERY_STEP = 1;

/** Album progress of the actual regular pool, including any 014 exclusions. */
export function regularPoolProgress(pack, eligible, recorded) {
  if (!pack || pack.forceAlt || Number(pack.altChance) >= 1 || !eligible?.length || !recorded) return null;
  const seen = recorded instanceof Set ? recorded : new Set(recorded.map(String));
  const missing = eligible.reduce((n, card) => n + Number(!seen.has(String(card.id))), 0);
  return { total: eligible.length, missing };
}

/** Only advertise the next paid draw when it has a same-rank alternative. */
export function visibleDiscoveryStreak(book, pack, eligible, recorded) {
  const count = Math.floor(Number(book?.counters?.["discovery:" + pack?.id]) || 0);
  if (count < 1 || pack?.forceAlt || book?.freePacks?.[pack?.id] > 0) return 0;
  const seen = recorded instanceof Set ? recorded : new Set(recorded || []);
  const ranks = new Set(eligible.filter(card => seen.has(String(card.id))).map(canonicalRankKey));
  return eligible.some(card => !seen.has(String(card.id)) && ranks.has(canonicalRankKey(card))) ? count : 0;
}

export function discoveryWeights(pool, weights, recorded, misses) {
  if (!(misses > 0) || !recorded) return weights;
  const seen = recorded instanceof Set ? recorded : new Set(recorded);
  const groups = new Map();
  const adjusted = weights.map((weight, i) => {
    const rank = canonicalRankKey(pool[i]);
    const group = groups.get(rank) ?? { before: 0, after: 0 };
    const next = seen.has(String(pool[i].id)) ? weight : weight * (1 + DISCOVERY_STEP * misses);
    group.before += weight;
    group.after += next;
    groups.set(rank, group);
    return next;
  });
  return adjusted.map((weight, i) => {
    const { before, after } = groups.get(canonicalRankKey(pool[i]));
    return after > 0 ? weight * (before / after) : 0;
  });
}

export function cardDropWeights(pool, pack, luck = 0) {
  if (!Array.isArray(pool) || pool.length === 0) return [];
  const counts = {};
  for (const card of pool) {
    const r = canonicalRankKey(card);
    counts[r] = (counts[r] || 0) + 1;
  }
  const isRare = pack?.filter === "rare" || pack?.id === "rare" || pack?.id === "rare_ten";
  const isSpell = pack?.filter === "spell" || pack?.id === "spell";
  const isBasicRelic = pack?.id === "relic" || pack?.filter === "slot_item";
  return pool.map((card) => {
    const r = canonicalRankKey(card);
    const n = counts[r] || 1;
    let base;
    if (isRare) base = (RARE_PACK_RANK_SHARES[r] ?? 10) / n;
    else if (isSpell) base = (SPELL_PACK_RANK_SHARES[r] ?? 5) / n;
    else if (pack?.id === "dorias") base = (FORTUNE_PACK_RANK_SHARES[r] ?? 0) / n;
    else base = (STANDARD_RANK_WEIGHTS[r] ?? 95) / Math.pow(n, 0.45);
    // Travel/exploration spells (1039 同行 / 1016 漂流 / 1009 再来) unlock rare events
    // and the 15 event-exclusive cards, and 1039 is also spent escaping duels — boost
    // their share inside Spell Packs so players never run dry hunting reserved cards.
    if (isSpell) {
      const cid = String(card?.id ?? "");
      if (cid === "1039") base *= 2.8;
      else if (cid === "1016") base *= 2.0;
      else if (cid === "1009") base *= 1.5;
    }
    // Basic 10-coin pack keeps specified slots & A/S/SS treasures scarcer so
    // upgrading to themed / specified / rare packs genuinely improves card value per coin.
    if (isBasicRelic) {
      if (card?.type === "slot") base *= 0.5;
      if (r === "SS" || r === "S" || r === "A") base *= 0.55;
    }
    // 102 Voucher carries the hidden Angel's Breath easter egg; gently raise its
    // drop share in non-stereo packs so attentive players encounter multiple vouchers.
    if (String(card?.id ?? "") === "102" && pack?.id !== "stereo_art" && pack?.id !== "stereo_ten") {
      base *= 2.2;
    }
    return base * luckWeightMultiplier(r, luck);
  });
}

export function summarizePackOdds(cards, pack, luck = 0, options = {}) {
  const pool = eligibleCards(cards, pack, options);
  if (pool.length === 0) return [];
  const weights = cardDropWeights(pool, pack, luck);
  const total = weights.reduce((sum, w) => sum + w, 0) || 1;
  const tiers = [
    { id: "mythic", label: "SS 神话", ranks: new Set(["SS"]), prob: 0 },
    { id: "cosmos", label: "S 传说", ranks: new Set(["S"]), prob: 0 },
    { id: "holo", label: "A 史诗", ranks: new Set(["A"]), prob: 0 },
    { id: "satin", label: "B/C 精良", ranks: new Set(["B", "C"]), prob: 0 },
    { id: "matte", label: "D–H 普通", ranks: new Set(["D", "E", "F", "G", "H", "—"]), prob: 0 },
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

const PASSBOOK_DISCOVERY_CURVE = Object.freeze([
  0.02, 0.03, 0.05, 0.08, 0.12, 0.17, 0.24, 0.34, 0.50,
]);

const DICE_DISCOVERY_TAIL = Object.freeze([
  0.08, 0.09, 0.10, 0.12, 0.14, 0.17, 0.21, 0.26, 0.33, 0.42, 0.55,
]);

function passbookInternalChance(drawNumber) {
  if (drawNumber >= PASSBOOK_PITY_DRAWS) return 1;
  const idx = Math.max(0, Math.min(PASSBOOK_DISCOVERY_CURVE.length - 1, drawNumber - 1));
  return PASSBOOK_DISCOVERY_CURVE[idx];
}

function diceInternalChance(drawNumber) {
  if (drawNumber >= RISK_DICE_PITY_DRAWS) return 1;
  const remaining = RISK_DICE_PITY_DRAWS - drawNumber;
  if (remaining >= 12) return 0.07;
  const idx = Math.max(0, Math.min(DICE_DISCOVERY_TAIL.length - 1, 11 - remaining));
  return DICE_DISCOVERY_TAIL[idx];
}

// Draw-time weight boosts from spells/events (1030 路标, 1038 名单).
export const SIGNPOST_WEIGHT_MULT = 8;
export const UNOWNED_WEIGHT_MULT = 2;
export const MAX_EXTRA_CARDS = 5;

/**
 * drawPack(cards, pack, random, altArtProbability, options) -> [{ id, variant, extra? }] | null
 * options:
 *   luck, ownedCardIds, priorPaidDraws | priorPaidOpenings, hasAngelBreath, altMult  (as before)
 *   severed: ids on the 014 sever board (excluded from the pool)
 *   extraCards: int, appended draws flagged `extra: true` (叠张 / 名单), max MAX_EXTRA_CARDS
 *   signpost: { cardId, weight? } — that card's weight ×8 by default when it is in the pool (1030 路标)
 *   highRankWeightPct: percentage added to A/S/SS card weights (021 骷髅眼镜)
 *   unownedBoost: true — weight ×2 for cards not in ownedCardIds (1038 名单)
 *   allowedCardIds: optional card-id allowlist applied after pool/sever filtering
 *   recordedCardIds: permanent album discoveries, including cards later sold or consumed.
 *   uniqueWithinPack: when true, each main/extra draw removes its card from the
 *     remaining pool; if the pool is short, only the remaining unique cards are returned
 * `pack.forceAlt` packs (full_art, stereo_art) always return variant "alt".
 */
export function drawPack(
  cards,
  pack,
  random = Math.random,
  altArtProbability = DEFAULT_ALT_ART_PROBABILITY,
  {
    luck = 0,
    ownedCardIds = null,
    priorPaidDraws = undefined,
    priorPaidOpenings = undefined,
    isPaidPack = true,
    hasAngelBreath = false,
    altMult = 1,
    severed = [],
    extraCards = 0,
    signpost = null,
    highRankWeightPct = 0,
    unownedBoost = false,
    unownedWeightMult = 1,
    discoveryMisses = 0,
    allowedCardIds = null,
    uniqueWithinPack = false,
    recordedCardIds = ownedCardIds,
    unlockedAltIds = [],
    unlockedStereoIds = [],
    ownedStereoIds = unlockedStereoIds,
  } = {},
) {
  if (!pack) return null;
  const catalog = Array.isArray(cards) ? cards : [];
  const severedSet = new Set((severed instanceof Set ? Array.from(severed) : Array.isArray(severed) ? severed : []).map(String));
  const allowedSet = allowedCardIds == null
    ? null
    : new Set((allowedCardIds instanceof Set ? Array.from(allowedCardIds) : Array.isArray(allowedCardIds) ? allowedCardIds : []).map(String));
  const pool = eligibleCards(catalog, pack, {
    severed: severedSet,
    recordedCardIds,
    unlockedAltIds,
    unlockedStereoIds,
  }).filter((card) => !allowedSet || allowedSet.has(String(card.id)));
  if (pool.length === 0) return null;
  const safeLuck = clampLuck(luck);
  // A premium stereo opening defaults to one layered card (stereo_art) or ten
  // layered cards preferring unowned stereo finishes first (stereo_ten).
  if (pack.id === "stereo_art" || pack.id === "stereo_ten") {
    const baseStereoCount = pack.id === "stereo_ten" ? Math.max(1, Math.floor(Number(pack.cardsPerPack) || 10)) : 1;
    const totalCount = baseStereoCount + Math.max(0, Math.min(MAX_EXTRA_CARDS, Math.floor(Number(extraCards) || 0)));
    const draws = [];
    if (pack.id === "stereo_ten") {
      const ownedStereoSet = new Set(
        (ownedStereoIds instanceof Set ? Array.from(ownedStereoIds) : Array.isArray(ownedStereoIds) ? ownedStereoIds : []).map(String),
      );
      let unownedRemaining = pool.filter((c) => !ownedStereoSet.has(String(c.id)));
      for (let i = 0; i < totalCount; i += 1) {
        const source = unownedRemaining.length > 0 ? unownedRemaining : pool;
        const picked = pickWeighted(source, cardDropWeights(source, pack, safeLuck), random);
        const draw = { id: String(picked.id), variant: "alt", stereo: true };
        if (i >= baseStereoCount) draw.extra = true;
        draws.push(draw);
        if (unownedRemaining.length > 0) {
          unownedRemaining = unownedRemaining.filter((c) => String(c.id) !== String(picked.id));
        }
      }
      return draws;
    }
    let remaining = pool;
    for (let i = 0; i < totalCount && remaining.length > 0; i += 1) {
      const picked = pickWeighted(remaining, cardDropWeights(remaining, pack, safeLuck), random);
      const draw = { id: String(picked.id), variant: "alt", stereo: true };
      if (i >= 1) draw.extra = true;
      draws.push(draw);
      remaining = remaining.filter((c) => String(c.id) !== String(picked.id));
    }
    return draws;
  }
  const ownedSet = ownedCardIds instanceof Set
    ? ownedCardIds
    : ownedCardIds
      ? new Set(ownedCardIds)
      : null;
  const collectedSet = recordedCardIds instanceof Set ? recordedCardIds : new Set(recordedCardIds || []);
  const signpostId = signpost && signpost.cardId !== undefined && signpost.cardId !== null
    ? String(signpost.cardId)
    : null;
  const signpostWeight = Math.max(1, Number(signpost?.weight) || SIGNPOST_WEIGHT_MULT);
  const highRankWeight = Math.max(0, Number(highRankWeightPct) || 0);
  const effectiveUnownedMult = Number(unownedWeightMult) > 1
    ? Number(unownedWeightMult)
    : unownedBoost
      ? UNOWNED_WEIGHT_MULT
      : 1;
  const boostWeights = (list, weights) => {
    if (!signpostId && effectiveUnownedMult <= 1 && highRankWeight <= 0) return weights;
    return weights.map((weight, i) => {
      const id = String(list[i].id);
      let mult = 1;
      if (signpostId && id === signpostId) mult *= signpostWeight;
      if (highRankWeight > 0 && ["A", "S", "SS"].includes(canonicalRankKey(list[i]))) {
        mult *= 1 + highRankWeight / 100;
      }
      if (effectiveUnownedMult > 1 && !collectedSet.has(id) && !ownedSet?.has(id)) mult *= effectiveUnownedMult;
      return weight * mult;
    });
  };
  // Keep the ordinary-pack path byte-for-byte equivalent in its weighted
  // choices: only no-repeat openings rebuild weights as cards leave the pool.
  const baseWeights = boostWeights(pool, cardDropWeights(pool, pack, safeLuck));
  const forceAlt = Boolean(pack.forceAlt);
  const effectiveAngelBreath = Boolean(hasAngelBreath);
  const packBaseAlt = resolvePackAltChance(pack, altArtProbability);
  const effectiveAlt = computeEffectiveAltChance(packBaseAlt, safeLuck, {
    hasAngelBreath: effectiveAngelBreath,
    altMult,
  });
  const rollVariant = (chance, cardId) => {
    if (forceAlt) return "alt";
    if (cardId !== undefined && !canRollAltForCard(cardId, unlockedAltIds)) return "normal";
    return normalizedRandom(random) < chance ? "alt" : "normal";
  };

  // Internal hidden progression rules (NEVER exposed in summarizePackOdds):
  //  1. 013 Luck Passbook ALWAYS drops before 025 Risky Dice (when both exist in catalog).
  //  2. 013 Luck Passbook is guaranteed within the first 10 PAID packs (checked once per paid pack, never on free vouchers).
  //  3. 025 Risky Dice unlocks into the draw pool once 013 is owned, guaranteed within the first 20 PAID packs.
  const catalogHasPassbook = catalog.some((c) => String(c?.id) === LUCK_PASSBOOK_CARD_ID)
    && !severedSet.has(LUCK_PASSBOOK_CARD_ID);
  const ownedOrDrawn = ownedSet ? new Set(ownedSet) : null;
  const priorPacks = Math.max(
    0,
    Math.floor(Number(priorPaidOpenings !== undefined ? priorPaidOpenings : priorPaidDraws) || 0),
  );
  const packNumber = priorPacks + 1;
  const baseCount = Math.max(0, Math.floor(Number(pack.cardsPerPack) || 0));
  const extraCount = Math.max(0, Math.min(MAX_EXTRA_CARDS, Math.floor(Number(extraCards) || 0)));

  const draws = [];
  const pitySlotIndexes = new Set();
  let remainingPool = pool;

  for (let index = 0; index < baseCount + extraCount; index += 1) {
    if (remainingPool.length === 0) break;
    const drawPool = uniqueWithinPack ? remainingPool : pool;
    const drawWeights = uniqueWithinPack
      ? boostWeights(drawPool, cardDropWeights(drawPool, pack, safeLuck))
      : baseWeights;
    const passbookPoolIndex = drawPool.findIndex((c) => String(c.id) === LUCK_PASSBOOK_CARD_ID);
    const dicePoolIndex = drawPool.findIndex((c) => String(c.id) === RISK_DICE_CARD_ID);
    let picked = null;

    // Evaluate internal 013/025 pity at most once per paid pack (multi-card packs count as 1 pack, not 3 draws!).
    if (isPaidPack && index === 0 && ownedOrDrawn) {
      const ownsPassbook = ownedOrDrawn.has(LUCK_PASSBOOK_CARD_ID);
      const ownsDice = ownedOrDrawn.has(RISK_DICE_CARD_ID);

      // Stage 1: Internal soft boost + 10-paid-pack hard pity for 013 Luck Passbook
      if (!ownsPassbook && passbookPoolIndex >= 0) {
        const chance = passbookInternalChance(packNumber);
        if (chance >= 1 || normalizedRandom(random) < chance) {
          picked = drawPool[passbookPoolIndex];
          pitySlotIndexes.add(index);
        }
      } else if ((!catalogHasPassbook || ownsPassbook) && !ownsDice && dicePoolIndex >= 0) {
        // Stage 2: Only after owning 013 — soft boost + 20-paid-pack hard pity for 025 Risky Dice
        const chance = diceInternalChance(packNumber);
        if (chance >= 1 || normalizedRandom(random) < chance) {
          picked = drawPool[dicePoolIndex];
          pitySlotIndexes.add(index);
        }
      }
    }

    if (!picked) {
      let weights = drawWeights;
      // Strictly gate 025 behind owning 013 when both exist in the catalog (so 013 ALWAYS comes first!)
      if (
        ownedOrDrawn &&
        catalogHasPassbook &&
        !ownedOrDrawn.has(LUCK_PASSBOOK_CARD_ID) &&
        (!uniqueWithinPack || passbookPoolIndex >= 0) &&
        dicePoolIndex >= 0 &&
        drawPool.length > 1
      ) {
        weights = drawWeights.slice();
        weights[dicePoolIndex] = 0;
      }
      if (isPaidPack && !forceAlt && index === 0 && discoveryMisses > 0) {
        weights = discoveryWeights(drawPool, weights, recordedCardIds, discoveryMisses);
      }
      picked = pickWeighted(drawPool, weights, random);
    }

    if (ownedOrDrawn) {
      ownedOrDrawn.add(String(picked.id));
    }
    const draw = { id: picked.id, variant: rollVariant(effectiveAlt, picked.id) };
    if (index >= baseCount) draw.extra = true;
    draws.push(draw);
    if (uniqueWithinPack) {
      const pickedId = String(picked.id);
      remainingPool = remainingPool.filter((card) => String(card.id) !== pickedId);
    }
  }

  // Endgame Rare Ten-Pull guarantee: at least 1 card of rank S or SS.
  if (pack.guaranteedMinRank === "S" && draws.length > 0) {
    const poolById = new Map(pool.map((c) => [c.id, c]));
    const hasHighRank = draws.some((d) => {
      const r = canonicalRankKey(poolById.get(d.id));
      return r === "S" || r === "SS";
    });
    if (!hasHighRank) {
      const highPool = pool.filter((c) => {
        const r = canonicalRankKey(c);
        return r === "S" || r === "SS";
      });
      if (highPool.length > 0) {
        let replaceIdx = draws.length - 1;
        for (let i = draws.length - 1; i >= 0; i -= 1) {
          if (!pitySlotIndexes.has(i)) {
            replaceIdx = i;
            break;
          }
        }
        const pickedHigh = pickWeighted(
          highPool,
          boostWeights(highPool, cardDropWeights(highPool, pack, safeLuck)),
          random,
        );
        draws[replaceIdx] = {
          ...draws[replaceIdx],
          id: pickedHigh.id,
          variant: rollVariant(effectiveAlt, pickedHigh.id),
        };
      }
    }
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
      // Never overwrite a guaranteed progression pity card (e.g. 025 at draw 20): promote it to alt if needed!
      let replaceIdx = -1;
      for (let i = draws.length - 1; i >= 0; i -= 1) {
        if (!pitySlotIndexes.has(i)) {
          replaceIdx = i;
          break;
        }
      }
      if (replaceIdx >= 0) {
        const currentId = String(draws[replaceIdx]?.id ?? "");
        const drawnIds = new Set(draws.map((draw) => String(draw.id)));
        const rarePool = pool.filter((c) => {
          const r = canonicalRankKey(c);
          return (r === "SS" || r === "S" || r === "A")
            && (!uniqueWithinPack || !drawnIds.has(String(c.id)) || String(c.id) === currentId);
        });
        if (rarePool.length > 0) {
          const rareWeights = boostWeights(rarePool, cardDropWeights(rarePool, { ...pack, filter: "rare" }, safeLuck));
          const boosted = pickWeighted(rarePool, rareWeights, random);
          // Scale max-luck alt-art bonus to the pack's own tier (3x base, capped at 35%)
          // so saving 100/100 luck for higher packs is meaningfully rewarded over cheap 10-coin spam.
          const maxLuckAltChance = Math.max(Math.min(0.35, packBaseAlt * 3), effectiveAlt);
          draws[replaceIdx] = {
            ...draws[replaceIdx],
            id: boosted.id,
            variant: rollVariant(maxLuckAltChance, boosted.id),
          };
        } else if (canRollAltForCard(draws[replaceIdx].id, unlockedAltIds)) {
          draws[replaceIdx] = { ...draws[replaceIdx], variant: "alt" };
        }
      } else if (canRollAltForCard(draws[draws.length - 1].id, unlockedAltIds)) {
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

/**
 * v4 (§6): luck ALWAYS accrues in the background — 013 no longer gates gains,
 * it only makes the meter visible (Book! side) and adds a +10 reset floor.
 * `hasPassbook` / `strictPassbook` are still accepted for compatibility; they no
 * longer change the result except that strict mode reads 098 from `hasSilverHound`
 * only. Reset floors come from `customFloor` (Book!-aware callers), else from the
 * ownership-based LUCKY_FLOOR_RELICS fallback.
 */
export function computeNextLuck({
  currentLuck = 0,
  draws = [],
  catalogById = new Map(),
  ownedCardIdsBefore = new Set(),
  hasPassbook = false, // compatibility only: 013 no longer gates gains
  hasSilverHound = false,
  strictPassbook = false,
  luckGainPct = 0,
  luckScale = 1,
  bonusLuck = 0,
  customFloor = null,
  customFloorContributors = null,
} = {}) {
  const before = clampLuck(currentLuck);
  const owned = ownedCardIdsBefore instanceof Set ? ownedCardIdsBefore : new Set(ownedCardIdsBefore ?? []);
  const drawList = Array.isArray(draws) ? draws.filter(Boolean) : [];
  const ownedAfter = new Set(owned);
  for (const draw of drawList) {
    if (draw.id !== undefined) ownedAfter.add(String(draw.id));
  }

  const consumedMaxLuck = before >= MAX_LUCK;
  const effectiveSilverHound = strictPassbook
    ? Boolean(hasSilverHound)
    : Boolean(hasSilverHound || ownedAfter.has(SILVER_HOUND_CARD_ID));
  const floor = customFloor !== null && customFloor !== undefined
    ? {
        total: clampLuck(customFloor),
        contributors: Array.isArray(customFloorContributors) ? customFloorContributors : [],
      }
    : computeLuckyFloor(ownedAfter);

  let hitJackpot = false;
  let gained = 0;
  let silverHoundTriggered = false;
  for (const draw of drawList) {
    const card = catalogById instanceof Map ? catalogById.get(String(draw.id)) : null;
    const rank = canonicalRankKey(card);
    const isSpell = card?.type === "spell";
    // Consumable normal S-rank spells should NOT wipe Luck saved for slot/rare packs;
    // Full-Art Alt pulls, SS Mythics, and 100/100 max-luck redemptions still trigger reset.
    if (draw.variant === "alt" || rank === "SS" || (rank === "S" && !isSpell)) {
      hitJackpot = true;
    }
    const baseGain = LUCK_GAIN_BY_RANK[rank] ?? 12;
    const isDup = owned.has(String(draw.id));
    const dupBonus = isDup ? (4 + (effectiveSilverHound ? SILVER_HOUND_DUP_LUCK_BONUS : 0)) : 0;
    if (isDup && effectiveSilverHound) silverHoundTriggered = true;
    gained += baseGain + dupBonus;
  }

  if (consumedMaxLuck || hitJackpot) {
    return {
      luckBefore: before,
      nextLuck: floor.total,
      luckDelta: floor.total - before,
      luckUnlocked: true,
      luckReset: true,
      hitJackpot,
      consumedMaxLuck,
      passbookBonus: false,
      silverHoundBonus: false,
      floorTotal: floor.total,
      floorContributors: floor.contributors,
    };
  }

  const scale = Number.isFinite(Number(luckScale)) && Number(luckScale) > 0 ? Number(luckScale) : 1;
  const multiplier = 1.35 * scale * (1 + Math.max(0, Number(luckGainPct) || 0) / 100);
  const extraLuck = Math.max(0, Math.round(Number(bonusLuck) || 0));
  const finalGain = Math.max(3, Math.round(gained * multiplier)) + extraLuck;
  const nextLuck = clampLuck(before + finalGain);

  return {
    luckBefore: before,
    nextLuck,
    luckDelta: nextLuck - before,
    luckUnlocked: true,
    luckReset: false,
    hitJackpot: false,
    consumedMaxLuck: false,
    passbookBonus: true,
    silverHoundBonus: silverHoundTriggered,
    floorTotal: 0,
    floorContributors: [],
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
  hasDarkJade = false,
  rewardMult = 1,
  darkJadeCoins = 18,
  paladinLuckBonus = 10,
  random = Math.random,
} = {}) {
  const before = clampLuck(currentLuck);
  const face = Math.floor(normalizedRandom(random) * 20) + 1; // 1..19 Lucky, 20 Unlucky
  const isLucky = face !== 20;
  const mult = Number.isFinite(Number(rewardMult)) && Number(rewardMult) > 0 ? Number(rewardMult) : 1;

  if (isLucky) {
    const luckGain = Math.max(1, Math.round((ownsDice ? 18 : 12) * mult));
    const coinBonus = Math.max(1, Math.round((ownsDice ? 3 : 2) * mult));
    const nextLuck = clampLuck(before + luckGain);
    return {
      face,
      isLucky: true,
      shieldedByPaladin: false,
      darkJadeDeflected: false,
      luckBefore: before,
      nextLuck,
      luckDelta: nextLuck - before,
      coinBonus,
    };
  }

  // 1/20 大凶! Paladin's Necklace (084) canonically deflects curses!
  if (ownsPaladin) {
    const safeBonus = Math.max(1, Math.round(Number(paladinLuckBonus) || 10));
    const nextLuck = clampLuck(before + safeBonus);
    return {
      face,
      isLucky: false,
      shieldedByPaladin: true,
      darkJadeDeflected: false,
      luckBefore: before,
      nextLuck,
      luckDelta: nextLuck - before,
      coinBonus: 0,
    };
  }

  // 073 黑暗翡翠: turns disaster/Unlucky into a windfall!
  if (hasDarkJade) {
    return {
      face,
      isLucky: false,
      shieldedByPaladin: false,
      darkJadeDeflected: true,
      luckBefore: before,
      nextLuck: before,
      luckDelta: 0,
      coinBonus: Math.max(1, Math.round(Number(darkJadeCoins) || 18)),
    };
  }

  const nextLuck = before <= 15 ? 0 : Math.floor(before * 0.4);
  return {
    face,
    isLucky: false,
    shieldedByPaladin: false,
    darkJadeDeflected: false,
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

  if (!unlocked || pocketAccrualAt == null || !Number.isFinite(Number(pocketAccrualAt))) {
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
