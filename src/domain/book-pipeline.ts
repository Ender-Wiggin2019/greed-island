/* ============================================================================
 * GREED ISLAND v2 — Strict Left-to-Right (One-Pass DAG) Book! Pipeline Engine
 *
 * Phase B "Add First, Then Multiply" Rules (Zero Aura Nesting, Zero Hidden Caps):
 *  1. Strictly evaluates cards in Book! index order: 0 -> 1 -> ... -> n-1.
 *  2. Aura cards NEVER amplify other aura cards (zero exponential nesting):
 *     each aura card emits its own level value scaled only by its own Full-Art
 *     and Amplify sub-affix.
 *  3. On every card i, all "+X%" bonuses (Full-Art, Amplify sub-affix, 000,
 *     048, 040, 030, 074, 080 floated bonus) are SUMMED first, then MULTIPLIED
 *     by one family bonus. Extra 001/081 copies add their excess to the same pool.
 *     Team support uses the additive pool so a family bonus cannot feed itself.
 *  4. Time-haste bonuses (Haste sub-affix, 062 King's Club, 412 Antique Clock)
 *     are also SUMMED cleanly with zero hidden ×3/×4 cap.
 *  5. Independent 058 / 7018 chances are merged as 1 - product(miss rates).
 *  6. 080 Floating Stone works identically all day & night (no clock dependency):
 *     Lv.1..6 floats right 2 cards (0 page), Lv.7 floats right 3 cards (0 page).
 * ============================================================================ */

import type {
  ActiveOverlayBuff,
  BookAuraLink,
  CardAffixStateV5,
  SubAffix,
  WidgetStateEntry,
} from "./types.ts";
import { anyChance, chanceLabel, repeatedChance } from "./effect-scaling.ts";
import { hasCardTag, isChameleonMimicableCard, supportsPrimaryBoost } from "./card-tags.ts";
import { FULL_ART_PRIMARY_BOOST } from "./cards-catalog.ts";
import { evaluateCardSubAffixMods, normalizeCardAffixStateV5 } from "./sub-affixes.ts";
import {
  BOOK_MAX_CARDS,
  BOOK_MAX_PAGES,
  legacySlimmingTargets,
  permanentSlimmingTargets,
} from "./book-limits.ts";
import {
  EGG_HATCH_EXP,
  MASTER_EGG_SET,
  computeCardLevelById,
  getCardGrowthSpec,
  resolveCardLevelValue,
} from "../cards/core/growth-curves.ts";

const EMISSION_ONLY = new Set(["000", "001", "030", "040", "048", "058", "062", "074", "080", "unnumbered-antique-clock"]);
const TEAM_SUPPORT = new Set(["016", "026", "047", "081"]);
const PARTIAL_FAMILY = new Set(["049", "050", "077", "7018", "unnumbered-non-beckoning-cat"]);
/** A pure aura can benefit from its own affixes but cannot relay an incoming aura. */
export function acceptsDirectBoost(id: string): boolean {
  return supportsPrimaryBoost(id) && !EMISSION_ONLY.has(id);
}
const TIMED_PRODUCERS = new Set(["006", "008", "009", "022", "046", "060", "069", "078", "093", "673"]);
const HARVEST_TARGETS = new Set([...TIMED_PRODUCERS, "015", "020", "097", "585"]);

export interface BookPipelineSlotResult {
  index: number;
  cardId: string;
  /** Effective resolved card level (includes 067 增高药 +1 and 000 祝福 +1 temporary boost) */
  effectiveLevel: number;
  /** True if 033 荷尔蒙饼干 elevated affixes to SS */
  affixForcedMax: boolean;
  /** Multiplier actually applied to the primary numeric effect. */
  effectiveMult: number;
  /** Level mapped to the copied curve (e.g. seven 035 tiers to three 001 tiers). */
  behaviorLevel: number;
  /** Outgoing effects cannot relay incoming auras. */
  emissionScale: number;
  /** Production rules depend on the card, never on how many producers precede it. */
  isTimedProducer: boolean;
  /** Local additive speed multiplier: 1 + sumHasteBonuses (zero hidden cap) */
  localSpeedMult: number;
  /** Local retrigger probability from left neighbor 058 秘密录像带 (0..1) */
  retriggerChance: number;
  /** Local double-proc bonus from left 7018 奇顿 (0..1) */
  extraDoubleChance: number;
  /** Book! pages consumed by this slot (0 / 0.5 / 1 / 1.5 / 2) */
  pageCost: number;
  /** Bonus Book! capacity pages contributed by this slot */
  bonusPages: number;
  /** Equipped + inherited (079 彩虹钻石) sub-affix modifiers */
  subMods: ReturnType<typeof evaluateCardSubAffixMods>;
  /** True when slot is inside Book! page capacity (non-overflow) */
  active: boolean;
  /** Effective copied primary card ID if this slot is 035 变色龙猫 */
  mimicCardId: string | null;
}

export interface BookPipelineResult {
  slots: BookPipelineSlotResult[];
  byCardId: ReadonlyMap<string, BookPipelineSlotResult>;
  basePages: number;
  bonusPages: number;
  totalCapacity: number;
  requiredPages: number;
  usedPages: number;
  overCapacity: boolean;
  emptyPages: number;
  hasNegativeImmunity: boolean;
  auraLinks: BookAuraLink[];
  /** Direct percentage points attached by 030 and a possible mimic. */
  cushionBonusPct: number;
  cushionTargetId: string | null;
  /** Peak effective strength on an active card that can actually produce a harvest. */
  maxActiveEffectiveMult: number;
}

export interface BookPipelineInput {
  deck: readonly string[];
  basePages?: number;
  cardExp?: Record<string, number> | null;
  v5Affixes?: Record<string, Partial<CardAffixStateV5>> | null;
  widgets?: Record<string, WidgetStateEntry> | null;
  activeOverlays?: readonly ActiveOverlayBuff[] | null;
  altCardIds?: Set<string> | readonly string[] | null;
  cushionTargetId?: string | null;
  now?: number;
  /** Kept optional for call-site backward compatibility (080 no longer uses day/night). */
  localHour?: number;
}

function toSet(v?: Set<string> | readonly string[] | null): Set<string> {
  if (v instanceof Set) return v;
  return new Set(Array.isArray(v) ? v.map(String) : []);
}

function safeNonNeg(n: number): number {
  return Number.isFinite(n) && n > 0 ? n : 0;
}

function computeSlotPageCost(
  cardId: string,
  pageCostOverride: number | null,
  zeroByFloat: boolean,
  legacySlimmed: ReadonlySet<string>,
  permanentSlimmed: ReadonlySet<string>,
): number {
  let pageCost = 1;
  if (cardId === "035" || cardId === "030" || cardId === "080" || cardId === "673") {
    pageCost = 0;
  } else if (cardId === "062") {
    pageCost = 2;
  } else if (cardId === "090") {
    pageCost = 1.5;
  }
  if (pageCostOverride !== null) {
    pageCost = Math.min(pageCost, pageCostOverride);
  }
  if (zeroByFloat) pageCost = 0;
  // Preserve read-only compatibility for legacy 066 overlays that could not be migrated due to full affix slots.
  if (legacySlimmed.has(cardId)) pageCost = 0;
  else if (permanentSlimmed.has(cardId)) pageCost = Math.max(0, pageCost - 1);
  return Number(Math.max(0, pageCost).toFixed(2));
}

const ISLAND_TZ_OFFSET_MS = 8 * 60 * 60 * 1000;

/** Kept exported for legacy callers/tests; 080 Floating Stone is now all-day/all-night. */
export function isDaylightHour(now: number, explicitHour?: number): boolean {
  const hour =
    typeof explicitHour === "number" && Number.isFinite(explicitHour)
      ? ((Math.floor(explicitHour) % 24) + 24) % 24
      : new Date(now + ISLAND_TZ_OFFSET_MS).getUTCHours();
  return hour >= 7 && hour < 19;
}

/**
 * Resolves 035 变色龙猫's effective passive mimic target in an active Book! deck.
 * Only non-workbench passive/aura cards (`isChameleonMimicableCard`) can be copied.
 */
export function resolveChameleonMimicTarget(
  deck: readonly string[],
  widgets?: Record<string, WidgetStateEntry> | null,
  enabledSet?: ReadonlySet<string>,
): string | null {
  const idx035 = deck.indexOf("035");
  if (idx035 < 0) return null;
  if (enabledSet && !enabledSet.has("035")) return null;
  const isAvailable = (id: string) =>
    id !== "035" &&
    isChameleonMimicableCard(id) &&
    (enabledSet ? enabledSet.has(id) : deck.includes(id));

  const requested = widgets?.["035"]?.targetCardId;
  if (requested && isAvailable(String(requested))) {
    return String(requested);
  }
  if (idx035 > 0 && isAvailable(deck[idx035 - 1])) {
    return deck[idx035 - 1];
  }
  return null;
}

function isMasterEggHatched(cardId: string, widgets: BookPipelineInput["widgets"], cardExp: BookPipelineInput["cardExp"]): boolean {
  if (!MASTER_EGG_SET.has(cardId)) return false;
  return Boolean(widgets?.[cardId]?.hatched || (Number(cardExp?.[cardId]) || 0) >= EGG_HATCH_EXP);
}

/**
 * Evaluates the ordered Book! deck strictly Left -> Right (One-Pass DAG).
 */
export function evaluateBookPipeline(input: BookPipelineInput): BookPipelineResult {
  const deck = Array.isArray(input.deck) ? Array.from(new Set(input.deck.map(String))) : [];
  const inactive = new Set(deck.slice(BOOK_MAX_CARDS));
  while (true) {
    const result = evaluateOrderedBook(input, deck, inactive);
    const overflowing = result.slots.filter((slot) => !slot.active && !inactive.has(slot.cardId));
    if (overflowing.length === 0) return result;
    for (const slot of overflowing) inactive.add(slot.cardId);
  }
}

function evaluateOrderedBook(input: BookPipelineInput, deck: string[], inactive: Set<string>): BookPipelineResult {
  const now = Number.isFinite(Number(input.now)) ? Number(input.now) : Date.now();
  const altSet = toSet(input.altCardIds);
  const overlays = (Array.isArray(input.activeOverlays) ? input.activeOverlays : []).filter(
    (o) => (!o.expiresAt || o.expiresAt > now) && (o.chargesLeft === undefined || o.chargesLeft > 0),
  );
  const legacySlimmed = new Set(legacySlimmingTargets(overlays, now));
  const permanentSlimmed = new Set(permanentSlimmingTargets(overlays));

  // Non-recursive global structural checks (evaluated once before the single left->right pass)
  const enabled = new Set(deck.filter((id) => !inactive.has(id)));
  const resolved035Mimic = resolveChameleonMimicTarget(deck, input.widgets, enabled);
  const rulerBlessingOwn = enabled.has("000") ? 1 : 0;
  const index000 = rulerBlessingOwn ? deck.indexOf("000") : -1;
  const rulerBlessingMimic = resolved035Mimic === "000" ? 1 : 0;

  // 038 Artist Egg boosts full-art primary bonus (+25%..+50% by level)
  const hasArtistEggAwake = enabled.has("038") && isMasterEggHatched("038", input.widgets, input.cardExp);
  const lv038Base = hasArtistEggAwake
    ? computeCardLevelById("038", Number(input.cardExp?.["038"]) || EGG_HATCH_EXP, { hatched: true }).level
    : 1;
  const tall038 = overlays.some((o) => o.kind === "tall_plus_level" && o.targetCardId === "038") ? 1 : 0;
  const altBoostAmount = hasArtistEggAwake
    ? resolveCardLevelValue("038", lv038Base + tall038 + rulerBlessingOwn + rulerBlessingMimic, 25) / 100
    : FULL_ART_PRIMARY_BOOST;

  // 000 Ruler's Blessing flat additive bonus (+10%/+20%/+30% scaled by 000's own alt + amplify)
  let rulerAddOwn = 0;
  if (rulerBlessingOwn) {
    const lv000 = computeCardLevelById("000", Number(input.cardExp?.["000"]) || 0).level;
    const tall000 = overlays.some((o) => o.kind === "tall_plus_level" && o.targetCardId === "000") ? 1 : 0;
    const cookie000 = overlays.some((o) => o.kind === "cookie_max_affix" && (!o.targetCardId || o.targetCardId === "000"));
    const sub000 = evaluateCardSubAffixMods(input.v5Affixes?.["000"], altSet.has("000"), {
      forceMaxRank: cookie000,
      rankStepBonus: rulerBlessingMimic,
    });
    const self000 = 1 + (altSet.has("000") ? altBoostAmount : 0) + safeNonNeg(sub000.amplifyMult - 1);
    rulerAddOwn = (resolveCardLevelValue("000", lv000 + tall000 + rulerBlessingMimic, 10) / 100) * self000;
  }
  let rulerAddMimic = 0;
  if (rulerBlessingMimic) {
    const lv035 = computeCardLevelById("035", Number(input.cardExp?.["035"]) || 0).level;
    const tall035 = overlays.some((o) => o.kind === "tall_plus_level" && o.targetCardId === "035") ? 1 : 0;
    const eff035 = lv035 + tall035 + rulerBlessingOwn;
    const mimicScale = resolveCardLevelValue("035", eff035, 50) / 100;
    const cookie035 = overlays.some((o) => o.kind === "cookie_max_affix" && (!o.targetCardId || o.targetCardId === "035"));
    const sub035 = evaluateCardSubAffixMods(input.v5Affixes?.["035"], altSet.has("035"), {
      forceMaxRank: cookie035,
      rankStepBonus: rulerBlessingOwn,
    });
    const self035 = 1 + (altSet.has("035") ? altBoostAmount : 0) + safeNonNeg(sub035.amplifyMult - 1);
    const lv000Mimic = Math.min(3, Math.max(1, Math.round(((eff035 - 1) / 6) * 2) + 1));
    rulerAddMimic = (resolveCardLevelValue("000", lv000Mimic, 10) / 100) * mimicScale * self035;
  }

  // Cushion 030 attachment
  const hasCushion = enabled.has("030");
  const eligibleCushion = (id: string) => enabled.has(id) && hasCardTag(id, "creature")
    && acceptsDirectBoost(id === "035" ? resolved035Mimic ?? id : id);
  const cushionTarget =
    hasCushion && input.cushionTargetId && eligibleCushion(input.cushionTargetId)
      ? input.cushionTargetId
      : hasCushion
        ? deck.find(eligibleCushion) ?? null
        : null;
  const chameleonMimicsCushion = resolved035Mimic === "030" && Boolean(cushionTarget);

  // Upstream accumulators indexed by target slot j (ONLY ever written for j > i!)
  const n = deck.length;
  const targetBehavior = (id: string) => id === "035" && resolved035Mimic ? resolved035Mimic : id;
  const incomingAdd = Array<number>(n).fill(0);
  const incomingProd = Array<number>(n).fill(1);
  const incomingSpeedAdd = Array<number>(n).fill(0);
  const incomingRetrigger = Array<number>(n).fill(0);
  const incomingDouble = Array<number>(n).fill(0);
  const incomingZeroPage = Array<boolean>(n).fill(false);
  const inheritedAffixes: SubAffix[][] = Array.from({ length: n }, () => []);
  const inheritedShareScale = Array<number>(n).fill(1);
  const indirectCapacityGain = Array<number>(n).fill(0);
  const rainbowExpandSource = Array<number>(n).fill(-1);
  const auraLinks: BookAuraLink[] = [];

  const slots: BookPipelineSlotResult[] = [];
  let activeCardsToLeft = 0;
  let cushionBonusPct = 0;

  for (let i = 0; i < n; i += 1) {
    const cardId = deck[i];
    const canApply = enabled.has(cardId);
    const hasAlt = altSet.has(cardId);
    const isEgg = MASTER_EGG_SET.has(cardId);
    const baseExp = Math.max(0, Math.floor(Number(input.cardExp?.[cardId]) || 0));
    const hatched = isMasterEggHatched(cardId, input.widgets, input.cardExp);
    const lvInfo = computeCardLevelById(cardId, baseExp, { hatched });

    const cookieActive = overlays.some(
      (o) => o.kind === "cookie_max_affix" && (!o.targetCardId || o.targetCardId === cardId),
    );
    const tallBonus = overlays.some(
      (o) => o.kind === "tall_plus_level" && o.targetCardId === cardId,
    )
      ? 1
      : 0;

    const rulerBonusForSlot =
      (cardId !== "000" ? rulerBlessingOwn : 0) +
      (cardId !== "035" ? rulerBlessingMimic : 0);
    const effectiveLevel = lvInfo.level + tallBonus + rulerBonusForSlot;

    const baseSubMods = evaluateCardSubAffixMods(input.v5Affixes?.[cardId], hasAlt, {
      forceMaxRank: cookieActive,
      rankStepBonus: rulerBonusForSlot,
    });
    const combinedSubMods = evaluateCardSubAffixMods(input.v5Affixes?.[cardId], hasAlt, {
      forceMaxRank: cookieActive,
      rankStepBonus: rulerBonusForSlot,
      extraAffixes: inheritedAffixes[i],
    });
    // Apply 079 Rainbow Diamond share strength boost on the inherited delta only
    const shareScale = inheritedShareScale[i];
    const subMods =
      shareScale !== 1 && inheritedAffixes[i].length > 0
        ? {
            ...combinedSubMods,
            amplifyMult: Number(
              (baseSubMods.amplifyMult + (combinedSubMods.amplifyMult - baseSubMods.amplifyMult) * shareScale).toFixed(3),
            ),
            hasteMult: Number(
              (baseSubMods.hasteMult + (combinedSubMods.hasteMult - baseSubMods.hasteMult) * shareScale).toFixed(3),
            ),
            growthMult: Number(
              (baseSubMods.growthMult + (combinedSubMods.growthMult - baseSubMods.growthMult) * shareScale).toFixed(3),
            ),
            fortuneChance: Number(
              Math.min(1, baseSubMods.fortuneChance + (combinedSubMods.fortuneChance - baseSubMods.fortuneChance) * shareScale).toFixed(3),
            ),
            wanderProgress: Math.round(
              baseSubMods.wanderProgress + (combinedSubMods.wanderProgress - baseSubMods.wanderProgress) * shareScale,
            ),
          }
        : combinedSubMods;

    // Own self-scale for aura emission (NEVER includes upstream auras -> zero nesting!)
    const ownAltBonus = hasAlt ? altBoostAmount : 0;
    const ownAmplifyBonus = safeNonNeg(subMods.amplifyMult - 1);
    const ownSelfScale = 1 + ownAltBonus + ownAmplifyBonus;

    // Additive bonuses targeting this card
    let totalAdd = ownAltBonus + ownAmplifyBonus + incomingAdd[i];
    if (cardId !== "000" && rulerAddOwn > 0) totalAdd += rulerAddOwn;
    if (cardId !== "035" && rulerAddMimic > 0) totalAdd += rulerAddMimic;

    // Non-recursive attachment bonus from 030 愿望软垫 (and 035 mimic)
    if (cushionTarget === cardId) {
      const cLv = computeCardLevelById("030", Number(input.cardExp?.["030"]) || 0).level +
        (overlays.some((o) => o.kind === "tall_plus_level" && o.targetCardId === "030") ? 1 : 0) +
        rulerBlessingOwn + rulerBlessingMimic;
      const cSub = evaluateCardSubAffixMods(input.v5Affixes?.["030"], altSet.has("030"), {
        forceMaxRank: overlays.some((o) => o.kind === "cookie_max_affix" && (!o.targetCardId || o.targetCardId === "030")),
        rankStepBonus: rulerBlessingOwn + rulerBlessingMimic,
      });
      const cSelf = 1 + (altSet.has("030") ? altBoostAmount : 0) + safeNonNeg(cSub.amplifyMult - 1);
      const cBonus = (resolveCardLevelValue("030", cLv, 20) / 100) * cSelf;
      totalAdd += cBonus;
      cushionBonusPct = cBonus * 100;
      auraLinks.push({
        fromCardId: "030",
        toCardId: cardId,
        primaryBoost: true,
        label: `愿望软垫 +${Number((cBonus * 100).toFixed(2))}%`,
        accent: "sun",
      });
      if (chameleonMimicsCushion) {
        const mLv = computeCardLevelById("035", Number(input.cardExp?.["035"]) || 0).level +
          (overlays.some((o) => o.kind === "tall_plus_level" && o.targetCardId === "035") ? 1 : 0) +
          rulerBlessingOwn;
        const mSub = evaluateCardSubAffixMods(input.v5Affixes?.["035"], altSet.has("035"), {
          forceMaxRank: overlays.some((o) => o.kind === "cookie_max_affix" && (!o.targetCardId || o.targetCardId === "035")),
          rankStepBonus: rulerBlessingOwn,
        });
        const mSelf = 1 + (altSet.has("035") ? altBoostAmount : 0) + safeNonNeg(mSub.amplifyMult - 1);
        const mimicScale = resolveCardLevelValue("035", mLv, 50) / 100;
        const mBonus = (resolveCardLevelValue("030", mLv, 20) / 100) * mimicScale * mSelf;
        totalAdd += mBonus;
        cushionBonusPct += mBonus * 100;
        auraLinks.push({
          fromCardId: "035",
          toCardId: cardId,
          primaryBoost: true,
          label: `模仿软垫 +${Number((mBonus * 100).toFixed(2))}%`,
          accent: "violet",
        });
      }
    }

    // Local speed multiplier: ADDITIVE (zero hidden ×3 / ×4 cap!)
    const ownHasteAdd = safeNonNeg(subMods.hasteMult - 1);
    const localSpeedMult = Number(Math.max(0.25, 1 + ownHasteAdd + incomingSpeedAdd[i]).toFixed(3));

    // Determine effective card behavior (035 变色龙猫 copies an enabled passive card's primary effect)
    const mimicCardId: string | null = canApply && cardId === "035" ? resolved035Mimic : null;
    const mimicScale = mimicCardId ? resolveCardLevelValue("035", effectiveLevel, 50) / 100 : 1;
    if (mimicCardId) {
      auraLinks.push({
        fromCardId: mimicCardId,
        toCardId: "035",
        label: "模仿主效果",
        accent: "violet",
      });
    }
    const behaviorId = mimicCardId ?? cardId;
    // Map the copy onto the target's own progression. A seven-level Chameleon
    // must never read the seventh (extrapolated) value of a three-level SS card.
    const targetLevels = mimicCardId ? getCardGrowthSpec(behaviorId)?.maxLevel ?? 7 : 7;
    const behaviorLevel = mimicCardId && targetLevels < 7
      ? 1 + Math.round((Math.min(7, effectiveLevel) - 1) * (targetLevels - 1) / 6)
      : effectiveLevel;

    // Pure auras emit from their own stats only. A team bonus may receive
    // direct support, but must not relay a full family multiplier to every card.
    const emissionScale = ownSelfScale * mimicScale;
    const familyBonus = incomingProd[i] - 1;
    const strength = EMISSION_ONLY.has(behaviorId) ? emissionScale
      : PARTIAL_FAMILY.has(behaviorId) ? (1 + totalAdd + familyBonus / 4) * mimicScale
      : TEAM_SUPPORT.has(behaviorId) ? (1 + totalAdd) * mimicScale
      : (1 + totalAdd) * (1 + familyBonus) * mimicScale;
    const effectiveMult = Number(strength.toFixed(3));

    // Page cost & bonus pages (dynamic by level!)
    let bonusPages = subMods.bonusPages;
    if (behaviorId === "002") bonusPages += resolveCardLevelValue("002", behaviorLevel, 4);
    if (behaviorId === "057") bonusPages += resolveCardLevelValue("057", behaviorLevel, 2);
    if (behaviorId === "039" && (mimicCardId ? isMasterEggHatched("039", input.widgets, input.cardExp) : hatched)) {
      bonusPages += resolveCardLevelValue("039", behaviorLevel, 2);
    }
    if (cardId === "035") {
      bonusPages += 1; // 变色龙猫: fixed +1 expansion & 0 page
    }
    const pageCost = computeSlotPageCost(
      cardId,
      subMods.pageCostOverride,
      incomingZeroPage[i],
      legacySlimmed,
      permanentSlimmed,
    );

    if (canApply && (subMods.bonusPages > 0 || subMods.pageCostOverride !== null)) {
      if (index000 >= 0 && cardId !== "000") {
        const without000 = evaluateCardSubAffixMods(input.v5Affixes?.[cardId], hasAlt, {
          forceMaxRank: cookieActive,
          rankStepBonus: Math.max(0, rulerBonusForSlot - 1),
          extraAffixes: inheritedAffixes[i],
        });
        const costWithout000 = computeSlotPageCost(
          cardId,
          without000.pageCostOverride,
          incomingZeroPage[i],
          legacySlimmed,
          permanentSlimmed,
        );
        const gain000 =
          Math.max(0, subMods.bonusPages - without000.bonusPages) +
          Math.max(0, costWithout000 - pageCost);
        if (gain000 > 0) {
          indirectCapacityGain[index000] = Number((indirectCapacityGain[index000] + gain000).toFixed(2));
        }
      }
      if (rainbowExpandSource[i] >= 0) {
        const withoutRainbow = evaluateCardSubAffixMods(input.v5Affixes?.[cardId], hasAlt, {
          forceMaxRank: cookieActive,
          rankStepBonus: rulerBonusForSlot,
        });
        const costWithoutRainbow = computeSlotPageCost(
          cardId,
          withoutRainbow.pageCostOverride,
          incomingZeroPage[i],
          legacySlimmed,
          permanentSlimmed,
        );
        const gainRainbow =
          Math.max(0, subMods.bonusPages - withoutRainbow.bonusPages) +
          Math.max(0, costWithoutRainbow - pageCost);
        if (gainRainbow > 0) {
          const src = rainbowExpandSource[i];
          indirectCapacityGain[src] = Number((indirectCapacityGain[src] + gainRainbow).toFixed(2));
        }
      }
    }

    // ------------------------------------------------------------------
    // STRICT LEFT -> RIGHT FORWARD PROPAGATION (j > i ONLY, ZERO NESTING)
    // ------------------------------------------------------------------
    const emitRightAdd = (targets: number[], baseBonus: number, label: string, accent: BookAuraLink["accent"]) => {
      const scaledBonus = safeNonNeg(baseBonus * mimicScale * ownSelfScale);
      if (scaledBonus <= 0) return;
      for (const j of targets) {
        if (j <= i || j >= n || !enabled.has(deck[j])) continue;
        if (EMISSION_ONLY.has(targetBehavior(deck[j]))) continue;
        incomingAdd[j] += scaledBonus;
        auraLinks.push({
          fromCardId: cardId,
          toCardId: deck[j],
          primaryBoost: true,
          label: `${label} +${Number((scaledBonus * 100).toFixed(2))}%`,
          accent,
        });
      }
    };

    const emitRightMultiply = (targets: number[], baseFactor: number, label: string, accent: BookAuraLink["accent"]) => {
      const extra = safeNonNeg((baseFactor - 1) * mimicScale * ownSelfScale);
      const factor = Number((1 + extra).toFixed(3));
      if (factor <= 1) return;
      for (const j of targets) {
        if (j <= i || j >= n || !enabled.has(deck[j])) continue;
        const target = targetBehavior(deck[j]);
        if (EMISSION_ONLY.has(target) || TEAM_SUPPORT.has(target)) continue;
        incomingProd[j] += factor - 1;
        const actual = PARTIAL_FAMILY.has(target) ? (factor - 1) / 4 : factor - 1;
        auraLinks.push({
          fromCardId: cardId,
          toCardId: deck[j],
          primaryBoost: true,
          label: `${label} +${Math.round(actual * 100)}%`,
          accent,
        });
      }
    };

    switch (canApply ? behaviorId : null) {
      case "048": {
        // 香气少女: next 2 cards on the right get +30%..+54%
        const baseBonus = resolveCardLevelValue("048", behaviorLevel, 30) / 100;
        emitRightAdd([i + 1, i + 2], baseBonus, "香气增幅", "pink");
        break;
      }
      case "001": {
        // 一坪的密林: all 【生物】 cards to the right ×2.0 / ×2.2 / ×2.5
        const rightCreatures: number[] = [];
        for (let j = i + 1; j < n; j += 1) {
          if (hasCardTag(deck[j], "creature")) rightCreatures.push(j);
        }
        emitRightMultiply(rightCreatures, resolveCardLevelValue("001", behaviorLevel, 2.0), "密林生物", "leaf");
        break;
      }
      case "081": {
        // 蓝色行星: all 【宝石】 cards to the right ×2.0 / ×2.2 / ×2.5
        const rightGems: number[] = [];
        for (let j = i + 1; j < n; j += 1) {
          if (hasCardTag(deck[j], "gem")) rightGems.push(j);
        }
        emitRightMultiply(rightGems, resolveCardLevelValue("081", behaviorLevel, 2.0), "行星宝石", "sky");
        break;
      }
      case "040": {
        // 超一流音乐家的蛋 (hatched): immediate right card +25%..+55%
        const eggAwake = mimicCardId ? isMasterEggHatched("040", input.widgets, input.cardExp) : hatched;
        if (eggAwake) {
          const baseBonus = resolveCardLevelValue("040", behaviorLevel, 25) / 100;
          emitRightAdd([i + 1], baseBonus, "共鸣乐章", "violet");
        }
        break;
      }
      case "074": {
        // Each active card counts once, including a card that occupies no page.
        if (activeCardsToLeft > 0 && i + 1 < n) {
          const perLeft = resolveCardLevelValue("074", behaviorLevel, 1) / 100;
          emitRightAdd([i + 1], perLeft * activeCardsToLeft, "挚友共鸣", "sky");
        }
        break;
      }
      case "079": {
        // 彩虹钻石: immediate right card inherits immediate left card's equipped sub-affixes (100%..136% strength)
        if (i > 0 && i + 1 < n && enabled.has(deck[i - 1]) && enabled.has(deck[i + 1])) {
          const leftId = deck[i - 1];
          const leftNorm = normalizeCardAffixStateV5(input.v5Affixes?.[leftId], altSet.has(leftId));
          const leftEquipped: SubAffix[] = leftNorm.equipped
            .map((eid) => leftNorm.unlocked.find((u) => u.id === eid))
            .filter((x): x is SubAffix => Boolean(x));
          if (leftEquipped.length > 0) {
            inheritedAffixes[i + 1].push(...leftEquipped);
            const strength = (resolveCardLevelValue("079", behaviorLevel, 100) / 100) * mimicScale;
            inheritedShareScale[i + 1] = strength;
            if (behaviorId === "079" && leftEquipped.some((affix) => affix.id === "expand")) {
              rainbowExpandSource[i + 1] = i;
            }
            auraLinks.push({
              fromCardId: cardId,
              toCardId: deck[i + 1],
              label: `彩虹共享副词条 ${Math.round(strength * 100)}%`,
              accent: "pink",
            });
          }
        }
        break;
      }
      case "080": {
        // 浮游石: ALL-DAY / ALL-NIGHT (zero daylight clock dependency!)
        // Lv.1..6 floats right 2 cards (0 page), Lv.7 floats right 3 cards (0 page), +5%..+35% additive bonus.
        const floatCount = behaviorLevel >= 7 ? 3 : 2;
        const floatBonus = (resolveCardLevelValue("080", behaviorLevel, 5) / 100) * mimicScale * ownSelfScale;
        for (let step = 1; step <= floatCount && i + step < n; step += 1) {
          if (!enabled.has(deck[i + step])) continue;
          incomingZeroPage[i + step] = true;
          incomingAdd[i + step] += floatBonus;
          auraLinks.push({
            fromCardId: cardId,
            toCardId: deck[i + step],
            label: acceptsDirectBoost(targetBehavior(deck[i + step])) ? `浮游不占页 +${Math.round(floatBonus * 100)}%` : "浮游不占页",
            accent: "sky",
          });
        }
        break;
      }
      case "058": {
        // 秘密录像带出租店: immediate right card gets 25%..49% retrigger chance
        if (i + 1 < n && enabled.has(deck[i + 1])) {
          const chance = repeatedChance(resolveCardLevelValue("058", behaviorLevel, 25) / 100, emissionScale);
          incomingRetrigger[i + 1] = anyChance(incomingRetrigger[i + 1], chance);
          auraLinks.push({
            fromCardId: cardId,
            toCardId: deck[i + 1],
            label: `再次触发 ${chanceLabel(chance)}`,
            accent: "violet",
          });
        }
        break;
      }
      case "062": {
        // 国王俱乐部: immediate right card time speed +100%..+220% (additive, zero cap!)
        if (i + 1 < n && enabled.has(deck[i + 1])) {
          const spd = Number(((resolveCardLevelValue("062", behaviorLevel, 100) / 100) * mimicScale * ownSelfScale).toFixed(3));
          incomingSpeedAdd[i + 1] += spd;
          auraLinks.push({
            fromCardId: cardId,
            toCardId: deck[i + 1],
            label: `时间加速 +${Math.round(spd * 100)}%`,
            accent: "sun",
          });
        }
        break;
      }
      case "unnumbered-antique-clock": {
        // 古董钟: immediate right card time speed +20%..+50% (additive)
        if (i + 1 < n && enabled.has(deck[i + 1])) {
          const spd = Number(((resolveCardLevelValue("unnumbered-antique-clock", behaviorLevel, 20) / 100) * mimicScale * ownSelfScale).toFixed(3));
          incomingSpeedAdd[i + 1] += spd;
          auraLinks.push({
            fromCardId: cardId,
            toCardId: deck[i + 1],
            label: `时间加速 +${Math.round(spd * 100)}%`,
            accent: "sun",
          });
        }
        break;
      }
      case "7018": {
        // 奇顿: all 【生物】 cards to the right get +10%..+28% double-proc chance
        const dbl = repeatedChance(resolveCardLevelValue("7018", behaviorLevel, 10) / 100, emissionScale);
        for (let j = i + 1; j < n; j += 1) {
          if (enabled.has(deck[j]) && hasCardTag(deck[j], "creature")) {
            incomingDouble[j] = anyChance(incomingDouble[j], dbl);
            auraLinks.push({
              fromCardId: cardId,
              toCardId: deck[j],
              label: `生物双倍 ${chanceLabel(dbl)}`,
              accent: "sea",
            });
          }
        }
        break;
      }
      default:
        break;
    }

    slots.push({
      index: i,
      cardId,
      effectiveLevel,
      affixForcedMax: cookieActive,
      effectiveMult,
      behaviorLevel,
      emissionScale,
      isTimedProducer: TIMED_PRODUCERS.has(cardId),
      localSpeedMult,
      retriggerChance: incomingRetrigger[i],
      extraDoubleChance: incomingDouble[i],
      pageCost: Number(Math.max(0, pageCost).toFixed(2)),
      bonusPages: canApply ? Number(bonusPages.toFixed(2)) : 0,
      subMods,
      active: canApply,
      mimicCardId,
    });
    if (canApply) activeCardsToLeft += 1;
  }

  const basePages = Math.max(3, Math.floor(Number(input.basePages) || 3));
  const totalBonusPages = Number(slots.reduce((s, slot) => s + slot.bonusPages, 0).toFixed(2));
  const totalCapacity = Math.min(BOOK_MAX_PAGES, Number((basePages + totalBonusPages).toFixed(2)));

  // Two-phase page activation
  const reservedIndices = new Set<number>();
  let usedPages = 0;
  for (let i = 0; i < slots.length; i += 1) {
    const slot = slots[i];
    if (!slot.active) continue;
    const capacityGain = slot.bonusPages + indirectCapacityGain[i];
    if (capacityGain <= 0 || capacityGain + 1e-6 < slot.pageCost) continue;
    if (usedPages + slot.pageCost <= totalCapacity + 1e-6) {
      usedPages = Number((usedPages + slot.pageCost).toFixed(2));
      reservedIndices.add(i);
    } else {
      slot.active = false;
    }
  }
  for (let i = 0; i < slots.length; i += 1) {
    const slot = slots[i];
    if (!slot.active || reservedIndices.has(i)) continue;
    if (usedPages + slot.pageCost <= totalCapacity + 1e-6) {
      usedPages = Number((usedPages + slot.pageCost).toFixed(2));
      slot.active = true;
    } else {
      slot.active = false;
    }
  }
  const emptyPages = Math.max(0, Number((totalCapacity - usedPages).toFixed(2)));
  const byCardId = new Map(slots.map((s) => [s.cardId, s]));
  const requiredPages = Number(slots.reduce((sum, slot) => sum + slot.pageCost, 0).toFixed(2));
  const maxActiveEffectiveMult = slots.reduce(
    (best, slot) => (slot.active && HARVEST_TARGETS.has(slot.cardId) && slot.effectiveMult > best ? slot.effectiveMult : best),
    1,
  );

  return {
    slots,
    byCardId,
    basePages,
    bonusPages: totalBonusPages,
    totalCapacity,
    requiredPages,
    usedPages,
    overCapacity: slots.some((slot) => !slot.active),
    emptyPages,
    hasNegativeImmunity: slots.some((s) => s.active && (s.cardId === "073" || s.mimicCardId === "073")),
    auraLinks,
    cushionBonusPct: Number(cushionBonusPct.toFixed(3)),
    cushionTargetId: cushionTarget,
    maxActiveEffectiveMult,
  };
}
