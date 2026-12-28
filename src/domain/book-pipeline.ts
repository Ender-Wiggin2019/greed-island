/* ============================================================================
 * GREED ISLAND v2 — Strict Left-to-Right (One-Pass DAG) Book! Pipeline Engine
 *
 * Guarantees:
 *  1. Strictly evaluates cards in Book! index order: 0 -> 1 -> ... -> n-1.
 *  2. Each card i resolves its own effective numeric multiplier from:
 *       Base(1.0) × AltArt(1.2 or 1.35 with 038) × SubAffix(amplify) × Upstream(0..i-1)
 *  3. Any aura emitted by card i uses card i's ALREADY-RESOLVED effectiveMult and
 *     ONLY propagates forward to indices j > i (or downstream targets), NEVER
 *     back-propagating to 0..i. Thus recursion / infinite loops are mathematically
 *     impossible even when 035 变色龙猫 copies an aura card!
 *  4. Also computes exact pageCost, bonusPages, per-card speed multipliers,
 *     retrigger chance, shared sub-affixes (079 彩虹钻石), and visual `auraLinks`
 *     so the Book! editor draws live golden synergy lines when players drag cards!
 * ============================================================================ */

import type {
  ActiveOverlayBuff,
  BookAuraLink,
  CardAffixStateV5,
  SubAffix,
  WidgetStateEntry,
} from "./types.ts";
import { hasCardTag, isChameleonMimicableCard } from "./card-tags.ts";
import { computeCardLevelFromExp, FULL_ART_PRIMARY_BOOST } from "./cards-catalog.ts";
import { evaluateCardSubAffixMods, normalizeCardAffixStateV5 } from "./sub-affixes.ts";
import {
  BOOK_MAX_CARDS,
  BOOK_MAX_PAGES,
  legacySlimmingTargets,
  permanentSlimmingTargets,
} from "./book-limits.ts";

export interface BookPipelineSlotResult {
  index: number;
  cardId: string;
  /** Effective resolved card level (includes 067 增高药 +1 temporary boost) */
  effectiveLevel: number;
  /** True if 000 支配者的祝福 or 033 荷尔蒙饼干 elevated affixes */
  affixForcedMax: boolean;
  /** Final resolved numeric strength multiplier for this card's own effects & emitted auras */
  effectiveMult: number;
  /** Local time/speed multiplier for this card (e.g. 062 ×3, 412 +20%, 1217 +25%, 14170 ×2) */
  localSpeedMult: number;
  /** Local retrigger probability from left neighbor 058 秘密录像带 */
  retriggerChance: number;
  /** Local double-proc bonus from left 7018 奇顿 */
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
  /** Local hour 0..23 for 080 浮游石 daylight boost (07:00–18:59 -> floats 2 right cards) */
  localHour?: number;
}

function toSet(v?: Set<string> | readonly string[] | null): Set<string> {
  if (v instanceof Set) return v;
  return new Set(Array.isArray(v) ? v.map(String) : []);
}

function safePositive(n: number, fallback = 1): number {
  return Number.isFinite(n) && n > 0 ? n : fallback;
}

const THREE_TIER_PIPELINE_CARD_IDS: ReadonlySet<string> = new Set([
  "005", "012", "035", "055", "060", "061", "063", "072", "091", "099", "585",
  "032", "033", "064", "065", "066", "067", "068", "070", "071", "086", "092",
]);
const ONE_TIER_PIPELINE_CARD_IDS: ReadonlySet<string> = new Set(["007", "015", "017", "102"]);

function pipelineCardMaxLevel(cardId: string, isEgg: boolean): number {
  if (ONE_TIER_PIPELINE_CARD_IDS.has(cardId)) return 1;
  if (isEgg) return 2;
  if (THREE_TIER_PIPELINE_CARD_IDS.has(cardId)) return 3;
  return 5;
}

function clampMult(n: number): number {
  if (!Number.isFinite(n) || n <= 0) return 1;
  return Number(Math.min(8, Math.max(0.25, n)).toFixed(3));
}

function levelRatio(level: number, maxLevel: number): number {
  if (maxLevel <= 1) return 1;
  return Math.max(0, Math.min(1.25, (level - 1) / (maxLevel - 1)));
}

function lerp(min: number, max: number, level: number, maxLevel: number): number {
  return Number((min + (max - min) * levelRatio(level, maxLevel)).toFixed(3));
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
  // Deployed 066 grants were timed and made the whole card free. Preserve
  // that exact behavior/expiry; only new, permanent grants are -1 page.
  if (legacySlimmed.has(cardId)) pageCost = 0;
  else if (permanentSlimmed.has(cardId)) pageCost = Math.max(0, pageCost - 1);
  return Number(Math.max(0, pageCost).toFixed(2));
}

const ISLAND_TZ_OFFSET_MS = 8 * 60 * 60 * 1000; // Asia/Shanghai (UTC+8) — consistent across browser & Cloudflare Worker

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
    // Default intuitive fallback when unset: mimics immediate left passive neighbor
    return deck[idx035 - 1];
  }
  return null;
}

/**
 * Evaluates the ordered Book! deck strictly Left -> Right (One-Pass DAG).
 */
export function evaluateBookPipeline(input: BookPipelineInput): BookPipelineResult {
  const deck = Array.isArray(input.deck) ? Array.from(new Set(input.deck.map(String))) : [];
  const inactive = new Set(deck.slice(BOOK_MAX_CARDS));
  // Expiring page effects can put an existing deck over capacity. Resolve it
  // again without the overflow cards' auras, since losing one can expose more.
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
  const daylight = isDaylightHour(now, input.localHour);

  // Non-recursive global structural checks (evaluated once before the single left->right pass)
  const enabled = new Set(deck.filter((id) => !inactive.has(id)));
  const resolved035Mimic = resolveChameleonMimicTarget(deck, input.widgets, enabled);
  const rulerBlessingOwn = enabled.has("000") ? 1 : 0;
  const index000 = rulerBlessingOwn ? deck.indexOf("000") : -1;
  const rulerBlessingMimic = resolved035Mimic === "000" ? 1 : 0;
  const hasArtistEggAwake =
    enabled.has("038") && Boolean(input.widgets?.["038"]?.hatched || (Number(input.cardExp?.["038"]) || 0) >= 12);
  const altBoostAmount = hasArtistEggAwake ? 0.25 : FULL_ART_PRIMARY_BOOST;

  // Cushion 030 attachment: if 030 is in deck and bound to a creature in deck, it sits under that creature (0 page)
  const hasCushion = enabled.has("030");
  const cushionTarget =
    hasCushion && input.cushionTargetId && enabled.has(input.cushionTargetId) && hasCardTag(input.cushionTargetId, "creature")
      ? input.cushionTargetId
      : hasCushion
        ? deck.find((id) => enabled.has(id) && hasCardTag(id, "creature")) ?? null
        : null;
  const chameleonMimicsCushion = resolved035Mimic === "030" && Boolean(cushionTarget);

  // Upstream accumulators indexed by target slot j (ONLY ever written for j > i!)
  const n = deck.length;
  const incomingMult = Array<number>(n).fill(1);
  const incomingSpeed = Array<number>(n).fill(1);
  const incomingRetrigger = Array<number>(n).fill(0);
  const incomingDouble = Array<number>(n).fill(0);
  const incomingZeroPage = Array<boolean>(n).fill(false);
  const inheritedAffixes: SubAffix[][] = Array.from({ length: n }, () => []);
  const indirectCapacityGain = Array<number>(n).fill(0);
  const rainbowExpandSource = Array<number>(n).fill(-1);
  const auraLinks: BookAuraLink[] = [];

  // Resolved slots array (populated strictly 0 -> n-1)
  const slots: BookPipelineSlotResult[] = [];
  let activeCardsToLeft = 0;

  for (let i = 0; i < n; i += 1) {
    const cardId = deck[i];
    const canApply = enabled.has(cardId);
    const hasAlt = altSet.has(cardId);
    const isEgg = hasCardTag(cardId, "egg");
    const baseExp = Math.max(0, Math.floor(Number(input.cardExp?.[cardId]) || 0));
    const cardMaxLv = pipelineCardMaxLevel(cardId, isEgg);
    const lvInfo = computeCardLevelFromExp(baseExp, cardMaxLv, isEgg);

    // Check active overlays targeting this card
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
    // 035 变色龙猫 is a 3-tier card (Lv.1..3 -> exp 0/1/4); map its 3-tier progress
    // onto the 5-tier passive scale (1 -> 1, 2 -> 3, 3 -> 5) so maxed 035 reaches full Lv.5 mimic strength.
    const resolvedBaseLevel = cardId === "035" ? 1 + (lvInfo.level - 1) * 2 : lvInfo.level;
    const effectiveLevel = resolvedBaseLevel + tallBonus + rulerBonusForSlot;
    const subMods = evaluateCardSubAffixMods(input.v5Affixes?.[cardId], hasAlt, {
      forceMaxRank: cookieActive,
      rankStepBonus: rulerBonusForSlot,
      extraAffixes: inheritedAffixes[i],
    });

    // Base strength × AltArt × Amplify sub-affix × All upstream (0..i-1) multipliers
    let effectiveMult =
      (hasAlt ? 1 + altBoostAmount : 1) *
      safePositive(subMods.amplifyMult, 1) *
      safePositive(incomingMult[i], 1);

    // Non-recursive attachment bonus from 030 愿望软垫 (and 035 mimic) if attached to this creature
    if (cushionTarget === cardId) {
      const cExp = Math.max(0, Math.floor(Number(input.cardExp?.["030"]) || 0));
      const cLv = computeCardLevelFromExp(cExp, 5, false).level;
      const cBonus = lerp(0.2, 0.3, cLv, 5);
      effectiveMult *= 1 + cBonus;
      auraLinks.push({
        fromCardId: "030",
        toCardId: cardId,
        label: `愿望软垫 +${Math.round(cBonus * 100)}%`,
        accent: "sun",
      });
      if (chameleonMimicsCushion) {
        const mExp = Math.max(0, Math.floor(Number(input.cardExp?.["035"]) || 0));
        const mLv = computeCardLevelFromExp(mExp, 3, false).level;
        const mBonus = lerp(0.2, 0.3, mLv, 3);
        effectiveMult *= 1 + mBonus;
        auraLinks.push({
          fromCardId: "035",
          toCardId: cardId,
          label: `变色龙拟态 · 软垫 +${Math.round(mBonus * 100)}%`,
          accent: "violet",
        });
      }
    }

    effectiveMult = clampMult(effectiveMult);

    // Local speed multiplier
    let localSpeedMult =
      safePositive(subMods.hasteMult, 1) *
      safePositive(incomingSpeed[i], 1);
    localSpeedMult = Number(Math.min(4, Math.max(0.25, localSpeedMult)).toFixed(3));

    // Determine effective card behavior (035 变色龙猫 copies an enabled passive card's primary effect)
    const mimicCardId: string | null = canApply && cardId === "035" ? resolved035Mimic : null;
    if (mimicCardId) {
      auraLinks.push({
        fromCardId: mimicCardId,
        toCardId: "035",
        label: "变色龙拟态",
        accent: "violet",
      });
    }
    const behaviorId = mimicCardId ?? cardId;

    // Page cost & bonus pages (035 keeps 0 page + fixed +1 bonus, plus copied capacity passives like 002/057/hatched 039)
    let bonusPages = subMods.bonusPages;
    if (behaviorId === "002") bonusPages += 4;
    if (behaviorId === "057") bonusPages += 2;
    if (
      behaviorId === "039" &&
      (input.widgets?.["039"]?.hatched || Math.max(0, Math.floor(Number(input.cardExp?.["039"]) || 0)) >= 12)
    ) {
      bonusPages += 2;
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
    // STRICT LEFT -> RIGHT FORWARD PROPAGATION (j > i ONLY, ZERO RECURSION)
    // ------------------------------------------------------------------
    const emitRightMult = (targets: number[], bonusFactor: number, label: string, accent: BookAuraLink["accent"]) => {
      // Scale emitted aura bonus by THIS card's already-resolved effectiveMult!
      // e.g. 048 (+30%) -> 001 (base +100% => scaled +130% => ×2.3) -> 049!
      const scaledBonus = Math.min(2, Math.max(0, bonusFactor * effectiveMult));
      if (scaledBonus <= 0) return;
      for (const j of targets) {
        if (j <= i || j >= n || !enabled.has(deck[j])) continue;
        incomingMult[j] *= 1 + scaledBonus;
        auraLinks.push({
          fromCardId: cardId,
          toCardId: deck[j],
          label: `${label} +${Math.round(scaledBonus * 100)}%`,
          accent,
        });
      }
    };

    switch (canApply ? behaviorId : null) {
      case "048": {
        // 香气少女: next 2 cards on the right get +30%..+40% numeric boost
        const baseBonus = lerp(0.3, 0.4, effectiveLevel, 5);
        emitRightMult([i + 1, i + 2], baseBonus, "香气增幅", "pink");
        break;
      }
      case "001": {
        // 一坪的密林: all 【生物】 cards to the right get ×2 (bonus +100%, amplified if 001 itself was boosted!)
        const rightCreatures: number[] = [];
        for (let j = i + 1; j < n; j += 1) {
          if (hasCardTag(deck[j], "creature")) rightCreatures.push(j);
        }
        emitRightMult(rightCreatures, 1.0, "密林生物", "leaf");
        break;
      }
      case "081": {
        // 蓝色行星: all 【宝石】 cards to the right get ×2 (+100%)
        const rightGems: number[] = [];
        for (let j = i + 1; j < n; j += 1) {
          if (hasCardTag(deck[j], "gem")) rightGems.push(j);
        }
        emitRightMult(rightGems, 1.0, "行星宝石", "sky");
        break;
      }
      case "040": {
        // 超一流音乐家的蛋 (hatched): immediate right card +25%
        const hatched = Boolean(input.widgets?.["040"]?.hatched || (Number(input.cardExp?.["040"]) || 0) >= 12);
        if (hatched) {
          emitRightMult([i + 1], 0.25, "共鸣乐章", "violet");
        }
        break;
      }
      case "074": {
        // 贤者的海蓝宝石: each distinct card to the LEFT gives +10%..+14% to immediate RIGHT card
        if (activeCardsToLeft > 0 && i + 1 < n) {
          const perLeft = lerp(0.1, 0.14, effectiveLevel, 5);
          emitRightMult([i + 1], perLeft * Math.min(activeCardsToLeft, 8), "挚友共鸣", "sky");
        }
        break;
      }
      case "079": {
        // 彩虹钻石: immediate right card inherits immediate left card's equipped sub-affixes (zero recursion)
        if (i > 0 && i + 1 < n && enabled.has(deck[i - 1]) && enabled.has(deck[i + 1])) {
          const leftId = deck[i - 1];
          const leftNorm = normalizeCardAffixStateV5(input.v5Affixes?.[leftId], altSet.has(leftId));
          const leftEquipped: SubAffix[] = leftNorm.equipped
            .map((eid) => leftNorm.unlocked.find((u) => u.id === eid))
            .filter((x): x is SubAffix => Boolean(x));
          if (leftEquipped.length > 0) {
            inheritedAffixes[i + 1].push(...leftEquipped);
            if (behaviorId === "079" && leftEquipped.some((affix) => affix.id === "expand")) {
              rainbowExpandSource[i + 1] = i;
            }
            auraLinks.push({
              fromCardId: cardId,
              toCardId: deck[i + 1],
              label: "彩虹共享副词条",
              accent: "pink",
            });
          }
        }
        break;
      }
      case "080": {
        // 浮游石: floats immediate right 1 card (2 cards during daytime 07:00-18:59!)
        const floatCount = daylight ? 2 : 1;
        for (let step = 1; step <= floatCount && i + step < n; step += 1) {
          if (!enabled.has(deck[i + step])) continue;
          incomingZeroPage[i + step] = true;
          auraLinks.push({
            fromCardId: cardId,
            toCardId: deck[i + step],
            label: daylight ? "日光浮游 0页" : "浮游 0页",
            accent: "sky",
          });
        }
        break;
      }
      case "058": {
        // 秘密录像带出租店: immediate right card gets 25%..45% retrigger chance
        if (i + 1 < n && enabled.has(deck[i + 1])) {
          const chance = Math.min(0.65, lerp(0.25, 0.45, effectiveLevel, 5) * effectiveMult);
          incomingRetrigger[i + 1] = Math.min(0.75, incomingRetrigger[i + 1] + chance);
          auraLinks.push({
            fromCardId: cardId,
            toCardId: deck[i + 1],
            label: `再触发 ${Math.round(chance * 100)}%`,
            accent: "violet",
          });
        }
        break;
      }
      case "062": {
        // 国王俱乐部: immediate right card time flows ×2 (up to ×3 when amplified)
        if (i + 1 < n && enabled.has(deck[i + 1])) {
          const factor = Number(Math.min(3, 1 + 1 * effectiveMult).toFixed(2));
          incomingSpeed[i + 1] *= factor;
          auraLinks.push({
            fromCardId: cardId,
            toCardId: deck[i + 1],
            label: `时间折叠 ×${factor}`,
            accent: "sun",
          });
        }
        break;
      }
      case "unnumbered-antique-clock": {
        // 412 古董钟: immediate right card speed +20%..+40%
        if (i + 1 < n && enabled.has(deck[i + 1])) {
          const spd = lerp(0.2, 0.4, effectiveLevel, 5) * effectiveMult;
          incomingSpeed[i + 1] *= 1 + spd;
          auraLinks.push({
            fromCardId: cardId,
            toCardId: deck[i + 1],
            label: `钟摆加速 +${Math.round(spd * 100)}%`,
            accent: "sun",
          });
        }
        break;
      }
      case "7018": {
        // 奇顿: all 【生物】 cards to the right get +10%..+20% double-proc chance
        const dbl = Math.min(0.45, lerp(0.1, 0.2, effectiveLevel, 5) * effectiveMult);
        for (let j = i + 1; j < n; j += 1) {
          if (enabled.has(deck[j]) && hasCardTag(deck[j], "creature")) {
            incomingDouble[j] = Math.min(0.85, incomingDouble[j] + dbl);
            auraLinks.push({
              fromCardId: cardId,
              toCardId: deck[j],
              label: `奇鱼双倍 +${Math.round(dbl * 100)}%`,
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
      localSpeedMult,
      retriggerChance: Number(incomingRetrigger[i].toFixed(3)),
      extraDoubleChance: Number(incomingDouble[i].toFixed(3)),
      pageCost: Number(Math.max(0, pageCost).toFixed(2)),
      bonusPages: canApply ? bonusPages : 0,
      subMods,
      active: canApply,
      mimicCardId,
    });
    if (canApply) activeCardsToLeft += 1;
  }

  const basePages = Math.max(3, Math.floor(Number(input.basePages) || 3));
  const totalBonusPages = slots.reduce((s, slot) => s + slot.bonusPages, 0);
  const totalCapacity = Math.min(BOOK_MAX_PAGES, basePages + totalBonusPages);

  // Two-phase page activation:
  // Phase 1 reserves net capacity-expanding cards (e.g. 002 +4, 057 +2, hatched 039 +2,
  // 035 +1/+3/+5, SS expand +1, or 000/079 supplying >= own page cost via expand)
  // regardless of deck position, so overflowing by 1 page never evicts back-row
  // capacity cards into a cascading collapse.
  // Phase 2 allocates remaining pages strictly left-to-right to all other cards.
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
    hasNegativeImmunity: false,
    auraLinks,
  };
}
