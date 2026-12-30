/* ============================================================================
 * GREED ISLAND v2 — Interactive Illustrated Journey Story Events (v7)
 *
 * Transforms every Island Journey trigger into a rich, Slay-the-Spire / Hades
 * style top-story, bottom-decisions modal popup reusing existing 4:3 card art.
 *
 * Exciting reward primitives (100% wired to BookStateV5 / v6 domain engines):
 *  - grantAffix        : Awaken a new A / S / SS auxiliary sub-affix on a card
 *  - upgradeAffix      : Permanently upgrade an existing sub-affix (A->S->SS!)
 *  - rerollAffixPick2  : Roll 2 distinct candidate sub-affixes & pick 1 in step 2
 *  - copyAffix         : Copy the strongest Book! sub-affix onto a chosen card
 *  - grantAltArt       : Rare Full-Art awakening (normal -> alt, NEVER stereo!)
 *  - cardExp           : Burst +2..+5 growth EXP (or +1 to all Book! cards)
 *  - eggBoost          : Advance incubating Master Eggs / Pregnancy Stone
 *  - shortenSanctuaries: Fast-forward 005/012/017/029/036 timers by 1.5–4h
 *  - refillConsumable  : Refill a depleted/damaged consumable (or halve 036 repair)
 *  - tempOverlay       : Temporary SS-max affix window, double-trigger, Lv+1
 *  - duplicateAlchemy  : Trade spare duplicate copies for new cards / upgrades
 *  - pushYourLuck      : Multi-step "cash out vs push deeper" risk escalation
 *  - resonanceChoices  : Book! cards (011/021/073/075/083/084/085) & spells
 *                        (1004/1009/1011/1012/1024/1028/1031/1034) unlock perks
 *
 * Zero Unicode emojis, zero "J" currency labels, zero banned mobile slang.
 * ============================================================================ */

import type {
  ActiveOverlayBuff,
  CardAffixStateV5,
  ConsumableStockEntry,
  EventGauge,
  SubAffix,
  SubAffixDescriptor,
  SubAffixId,
  SubAffixRank,
  WidgetStateEntry,
} from "./types.ts";
import { CARD_CATALOG, getCatalogCard } from "./cards-catalog.ts";
import { computeCardLevelById, EGG_HATCH_EXP, getCardGrowthSpec, MASTER_EGG_SET } from "../cards/core/growth-curves.ts";
import { creditFixedExperience, eggProgressOf, scaleExperience } from "./growth-credit.ts";
import {
  SUB_AFFIX_DEFS,
  describeSubAffix,
  SUB_AFFIX_IDS,
  mergeRolledSubAffixV5,
  normalizeCardAffixStateV5,
  rollSubAffixV5,
  subAffixRankOrder,
  upgradeSubAffixRank,
} from "./sub-affixes.ts";
import {
  CONSUMABLE_SPECS,
  ensureConsumableStock,
  isLockedByRepairShop,
  isConsumableCard,
  onConsumableCardDrawn,
  useConsumableCard,
} from "./consumables.ts";
import { hasCardTag, PAUSE_PRESERVE_CARD_IDS } from "./card-tags.ts";
import { isSingleBottleConsumable } from "./book-limits.ts";
import {
  EGG_WIDGET_IDS,
  computeBubbleBalloonPayout,
  type BubbleBalloonColor,
} from "./widgets-engine.ts";
import {
  ANTOKIBA_TRADE_UNLOCK_CARDS,
  DORIAS_CASINO_UNLOCK_CARDS,
  MAIN_STORY_EVENTS,
  type JourneyEventMods,
  type MainStoryFacts,
  shouldGuaranteeAntokibaTrade,
  shouldGuaranteeDoriasDice,
} from "./event-engine.ts";
import {
  ONBOARDING_AFFIX_EVENT_ID,
  ONBOARDING_BUBBLE_EVENT_ID,
  ONBOARDING_BUBBLE_RETRY_COST,
} from "./onboarding-script.ts";
import { isGameDeckCard } from "../book-engine.js";
import {
  RESERVED_EVENT_CARD_IDS,
  STEREO_ART_PACK_ID,
  findLadderPack,
} from "../pack-ladder.js";
import { SPELLS } from "../spell-engine.js";
import {
  ARENA_SITE,
  BISKY_INTRO,
  BISKY_STORY,
  arenaOpen,
  issueAntokibaBountyInvitations,
  meetingForStage,
  realNpc,
  rememberMeeting,
} from "./arena-encounters.js";
import {
  RARE_EVENT_TO_MAP_SITE,
  getMapSiteSpec,
  unlockIslandMapState,
  type IslandMapState,
  type DiscoverableMapSiteId,
} from "./island-map.ts";

const MIN_MS = 60 * 1000;
const HOUR_MS = 60 * MIN_MS;

export type JourneyEventTier = "common" | "rare" | "legendary" | "twist" | "story";
export type JourneyEventMood = "gold" | "mystic" | "casino" | "danger" | "sanctuary" | "story";
export type JourneyTargetMode =
  | "deckable_card"
  | "upgradable_affix"
  | "growth_card"
  | "normal_only"
  | "damaged_consumable";

export interface JourneyEventTag {
  kind:
    | "coins"
    | "card"
    | "randomCard"
    | "pack"
    | "spell"
    | "relic"
    | "extraCard"
    | "battle"
    | "affixGrant"
    | "affixUpgrade"
    | "affixPick"
    | "affixCopy"
    | "altArt"
    | "cardExp"
    | "eggBoost"
    | "sanctuaryBoost"
    | "consumableRefill"
    | "tempBuff"
    | "dupCost"
    | "lockFortune"
    | "unlockPack"
    | "unlockPages";
  amount?: number;
  cardId?: string;
  packId?: string;
  spellId?: string | null;
  relicId?: string;
  ranks?: string[];
  label?: string;
  rank?: string;
  chance?: number;
  penalty?: boolean;
  highlight?: "ss" | "s" | "alt" | "resonance" | "risk";
}

export interface TargetCardCandidate {
  cardId: string;
  name: string;
  rank: string;
  inDeck: boolean;
  hasAlt: boolean;
  level: number;
  maxLevel: number;
  affixes: SubAffixDescriptor[];
  upgradableAffix: SubAffixDescriptor | null;
  hint: string;
}

export interface JourneyChoiceView {
  id: string;
  label: string;
  sublabel?: string;
  /** Populated ONLY when an in-story scan (Step 2 pick_affix) has disclosed concrete candidate affixes. */
  disclosedAffix?: SubAffixDescriptor | null;
  costs: JourneyEventTag[];
  rewards: JourneyEventTag[];
  chance: number | null;
  continues: boolean;
  startsBattle?: boolean;
  enabled: boolean;
  reason: string | null;
  recommended: boolean;
  resonanceCardId?: string | null;
  resonanceLabel?: string | null;
  tone?: "default" | "exciting" | "risk" | "resonance" | "safe";
  targetMode?: JourneyTargetMode | null;
  targetPrompt?: string | null;
  targetCandidates?: TargetCardCandidate[];
}

export interface JourneyEventOutcomeAffix {
  cardId: string;
  cardName: string;
  action: "granted" | "upgraded" | "copied" | "rerolled" | "kept";
  affix: SubAffixDescriptor;
  previousRank?: SubAffixRank | null;
}

export interface JourneyEventOutcomeHighlight {
  kind:
    | "affix"
    | "altArt"
    | "exp"
    | "egg"
    | "sanctuary"
    | "consumable"
    | "buff"
    | "relic"
    | "unlock";
  label: string;
  detail?: string;
  cardId?: string;
  rank?: string;
  previousRank?: string | null;
  affixId?: string;
  accent?: string;
}

export interface JourneyEventState {
  engine: "journey";
  id: string;
  node: string;
  step: number;
  steps: number;
  nature: "fortune" | "negative" | "story";
  tier: JourneyEventTier;
  mood: JourneyEventMood;
  cardId: string;
  heroArtAsset?: string | null;
  sceneLabel?: string | null;
  useParallax: boolean;
  featuredCardId: string | null;
  flags: string[];
  startedAt: number;
  seed: number;
  /** Stored target card ID across multi-step events (e.g. hollow_echo, pick-2 reforge) */
  chosenTargetCardId?: string | null;
  /** Stored 2 candidate affixes for pick-2 reforge step */
  pendingAffixChoices?: SubAffix[] | null;
  /** Stored source affix for copyAffix choices */
  copyOffer?: { sourceCardId: string; affix: SubAffix } | null;
  /** Main story chapter metadata when nature === "story" */
  storyId?: string | null;
  meetingId?: string;
  meetingMode?: "magnet" | "clash" | null;
  storyCoreReward?: {
    coinsDelta: number;
    freePacks: Record<string, number>;
    unlockedPackId?: string | null;
    unlockPages?: number | null;
    rewardText: string;
  } | null;
}

export interface JourneyEventMinigameView {
  kind: "bubble_balloon";
  choiceId: string;
  bubbleColor: BubbleBalloonColor;
  minCoins: number;
  maxCoins: number;
  popCoins: number;
  captureCardId?: string | null;
  attempt?: number;
  retryCost?: number;
}

export interface JourneyMinigameInput {
  pressure?: number | null;
  popped?: boolean | null;
  bubbleColor?: BubbleBalloonColor | null;
}

export interface JourneyEventView {
  engine: "journey";
  id: string;
  title: string;
  subtitle: string;
  kind: string;
  tier: JourneyEventTier;
  tierLabel: string;
  mood: JourneyEventMood;
  nature: "fortune" | "negative" | "story";
  portraitId?: string;
  cardId: string;
  heroArtAsset?: string | null;
  sceneLabel?: string | null;
  useParallax: boolean;
  featuredCardId: string | null;
  featuredCardName: string | null;
  narration: string;
  node?: string;
  step: number;
  steps: number;
  mode: string;
  resonances: Array<{ cardId: string; name: string; note: string }>;
  choices: JourneyChoiceView[];
  /** Optional inline interactive minigame rendered in the event decision area. */
  minigame?: JourneyEventMinigameView | null;
  /** The resolved chapter reward, including compensation for an already unlocked pack. */
  storyRewardText?: string;
}

export interface JourneyBookStateLike {
  deck?: string[];
  v5Affixes?: Record<string, CardAffixStateV5>;
  cardExp?: Record<string, number>;
  widgets?: Record<string, WidgetStateEntry>;
  consumables?: Record<string, ConsumableStockEntry>;
  activeOverlays?: ActiveOverlayBuff[];
  activeTempBuffs?: Array<{
    id: string;
    cardId: string;
    label: string;
    detail: string;
    accent: "sun" | "sea" | "leaf" | "coral" | "violet" | "sky" | "pink";
    chargesLeft?: number;
    expiresAt?: number | null;
    kind: string;
    value?: number;
    packId?: string;
    keyword?: string;
  }>;
  altMeter?: { value: number; max: number; lastAccrualAt: number };
  unlockedPacks?: string[];
  freePacks?: Record<string, number>;
  catalogUnlocked?: string[];
  catalogAltUnlocked?: string[];
  spellsUsed?: Record<string, number>;
  effects?: { nextPack?: { extraCards?: number; extraSources?: string[]; unownedBoost?: boolean } };
  eventGauge?: Partial<EventGauge> | null;
  islandMap?: IslandMapState | null;
  stats?: Record<string, number>;
  adventure?: {
    battle?: unknown;
    event?: unknown;
    relics?: Array<{ id: string; value: number; since: number }>;
    visited?: string[];
    recentJourneyIds?: string[];
    journeySinceRare?: number;
    lastAltAwakenJourney?: number;
    [k: string]: unknown;
  };
  [k: string]: unknown;
}

export interface JourneyEventCtx {
  bookState: JourneyBookStateLike;
  collection: Record<string, number>;
  owned: Set<string>;
  alts: Set<string>;
  activeDeck: string[];
  coins: number;
  mods: JourneyEventMods;
  now: number;
  random: () => number;
  facts?: MainStoryFacts;
}

export interface JourneyChoiceDelta {
  coins: number;
  luck: number;
  collection: Array<{ cardId: string; variant: "normal" | "alt"; delta: number }>;
  freePacks: Record<string, number>;
  cards: Array<{ id: string; variant: "normal" | "alt" }>;
  packs: string[];
  text: string;
  adventureEvents: Array<{ kind: string; amount?: number }>;
  relicEvents: unknown[];
  affixChanges: JourneyEventOutcomeAffix[];
  highlights: JourneyEventOutcomeHighlight[];
  unlocksMap?: boolean;
  unlockedSiteId?: DiscoverableMapSiteId | null;
  unlockedSiteName?: string | null;
  meetingDuelNpcId?: string | null;
}

export interface ChooseJourneyEventResult {
  outcome: {
    text: string;
    won: boolean | null;
    delta: JourneyChoiceDelta;
    affixChanges: JourneyEventOutcomeAffix[];
    highlights: JourneyEventOutcomeHighlight[];
    stamp?: string | null;
    unlocksMap?: boolean;
    unlockedSiteId?: DiscoverableMapSiteId | null;
    unlockedSiteName?: string | null;
    meetingDuelNpcId?: string | null;
  };
  ended: boolean;
  event: JourneyEventView | null;
  battle: null;
}

/* ---------- Story Chapter Artwork Mapping (100% reused existing cards) ---------- */

const STORY_CHAPTER_VISUALS: Readonly<Record<string, { cardId: string; useParallax: boolean; mood: JourneyEventMood }>> = Object.freeze({
  story_bisky_trial: { cardId: "085", useParallax: false, mood: "story" },
  story_02_wilds_forest: { cardId: "050", useParallax: false, mood: "story" },
  story_03_spell_shop: { cardId: "1015", useParallax: false, mood: "story" },
  story_04_dorias_dice: { cardId: "025", useParallax: false, mood: "casino" },
  story_antokiba_rps: { cardId: "083", useParallax: false, mood: "gold" },
  story_05_binder_page_4: { cardId: "002", useParallax: false, mood: "story" },
  story_06_specified_vault: { cardId: "101", useParallax: false, mood: "gold" },
  story_07_rare_auction: { cardId: "079", useParallax: false, mood: "gold" },
  story_09_specified_trio: { cardId: "010", useParallax: false, mood: "gold" },
  story_10_full_art_sanctuary: { cardId: "081", useParallax: false, mood: "sanctuary" },
  story_soufrabi_dodgeball: { cardId: "002", useParallax: false, mood: "sanctuary" },
  story_limeiro_quiz: { cardId: "110", useParallax: false, mood: "gold" },
});

/** Main story chapters that present a bespoke canon interactive event instead of the generic 3-option wrapper. */
const STORY_DELEGATE_EVENT_ID: Readonly<Record<string, string>> = Object.freeze({
  story_antokiba_rps: "antokiba_rps_invite",
  story_soufrabi_dodgeball: "soufrabi_lighthouse_dodgeball",
});

const TIER_LABELS: Readonly<Record<JourneyEventTier, string>> = Object.freeze({
  common: "岛屿奇遇",
  rare: "稀有奇遇",
  legendary: "传说神域",
  twist: "意外遭遇",
  story: "主线篇章",
});

const ALT_AWAKEN_COOLDOWN_JOURNEYS = 16;
export const MAX_JOURNEY_CHOICES = 4;

/* ---------- Helpers ---------- */

function int(v: unknown, fallback = 0): number {
  const n = Math.floor(Number(v));
  return Number.isFinite(n) ? n : fallback;
}

function cardName(id: string): string {
  return getCatalogCard(id)?.name || (SPELLS as Record<string, { name?: string }>)[id]?.name || id;
}

function activeDeckSet(ctx: JourneyEventCtx): Set<string> {
  return new Set((ctx.activeDeck || ctx.bookState.deck || []).map(String));
}

function hasActiveCard(ctx: JourneyEventCtx, cardId: string): boolean {
  return activeDeckSet(ctx).has(cardId);
}

function spellCopiesLeft(ctx: JourneyEventCtx, spellId: string): number {
  const col = ctx.collection || {};
  const total = int(col[`${spellId}|normal`]) + int(col[`${spellId}|alt`]);
  const used = Math.max(0, int(ctx.bookState.spellsUsed?.[spellId]));
  return Math.max(0, total - used);
}

function consumableCopiesLeft(ctx: JourneyEventCtx, cardId: string): number {
  if (!ctx.owned.has(cardId) || isLockedByRepairShop(ctx.bookState, cardId)) return 0;
  const spec = CONSUMABLE_SPECS[cardId];
  if (!spec) return 0;
  const stock = ctx.bookState.consumables?.[cardId];
  return Math.max(0, stock ? int(stock.remaining) : spec.baseMax);
}

function consumeSpellCopy(ctx: JourneyEventCtx, spellId: string): boolean {
  if (spellCopiesLeft(ctx, spellId) <= 0) return false;
  if (!ctx.bookState.spellsUsed) ctx.bookState.spellsUsed = {};
  ctx.bookState.spellsUsed[spellId] = int(ctx.bookState.spellsUsed[spellId]) + 1;
  if (!ctx.bookState.stats) ctx.bookState.stats = {};
  ctx.bookState.stats.spellsCast = int(ctx.bookState.stats.spellsCast) + 1;
  return true;
}

function spareDuplicates(ctx: JourneyEventCtx, highRankOnly = false): Array<{ cardId: string; variant: "normal" | "alt"; spare: number; rank: string }> {
  const out: Array<{ cardId: string; variant: "normal" | "alt"; spare: number; rank: string }> = [];
  const col = ctx.collection || {};
  for (const card of CARD_CATALOG) {
    if (!isGameDeckCard(card)) continue;
    const rank = String(card.rank || "D").toUpperCase();
    if (highRankOnly && !["A", "S", "SS"].includes(rank)) continue;
    const nNorm = int(col[`${card.id}|normal`]);
    const nAlt = int(col[`${card.id}|alt`]);
    const total = nNorm + nAlt;
    if (total <= 1) continue;
    // Always preserve at least 1 copy (and prefer spending normal copies)
    const spendableNorm = nAlt > 0 ? nNorm : Math.max(0, nNorm - 1);
    if (spendableNorm > 0) {
      out.push({ cardId: card.id, variant: "normal", spare: spendableNorm, rank });
    }
  }
  const rankOrder = (r: string) => ({ H: 1, G: 2, F: 3, E: 4, D: 5, C: 6, B: 7, A: 8, S: 9, SS: 10 }[r] || 5);
  return out.sort((a, b) => rankOrder(a.rank) - rankOrder(b.rank));
}

function totalSpareDuplicateCount(ctx: JourneyEventCtx, highRankOnly = false): number {
  return spareDuplicates(ctx, highRankOnly).reduce((sum, e) => sum + e.spare, 0);
}

function spendSpareDuplicates(
  ctx: JourneyEventCtx,
  delta: JourneyChoiceDelta,
  count: number,
  highRankOnly = false,
): string[] {
  const list = spareDuplicates(ctx, highRankOnly);
  let left = count;
  const spentNames: string[] = [];
  for (const item of list) {
    if (left <= 0) break;
    const take = Math.min(left, item.spare);
    delta.collection.push({ cardId: item.cardId, variant: item.variant, delta: -take });
    spentNames.push(`${cardName(item.cardId)}${take > 1 ? `×${take}` : ""}`);
    left -= take;
  }
  return spentNames;
}

function recordCatalogUnlock(bookState: JourneyBookStateLike, cardId: string, isAlt: boolean): void {
  if (!Array.isArray(bookState.catalogUnlocked)) bookState.catalogUnlocked = [];
  if (!bookState.catalogUnlocked.includes(cardId)) bookState.catalogUnlocked.push(cardId);
  if (isAlt) {
    if (!Array.isArray(bookState.catalogAltUnlocked)) bookState.catalogAltUnlocked = [];
    if (!bookState.catalogAltUnlocked.includes(cardId)) bookState.catalogAltUnlocked.push(cardId);
  }
}

function getUpgradableAffix(entry: CardAffixStateV5): SubAffix | null {
  // Prefer upgrading an equipped A or S affix first, then any unlocked A or S affix
  for (const eqId of entry.equipped) {
    const found = entry.unlocked.find((a) => a.id === eqId);
    if (found && found.rank !== "SS") return found;
  }
  for (const item of entry.unlocked) {
    if (item.rank !== "SS") return item;
  }
  return null;
}

function journeyLevel(ctx: JourneyEventCtx, id: string) {
  const exp = Math.max(0, int(ctx.bookState.cardExp?.[id]));
  const entry = ctx.bookState.widgets?.[id];
  const hatched = MASTER_EGG_SET.has(id) && Boolean(entry?.hatched || exp >= EGG_HATCH_EXP);
  return computeCardLevelById(id, exp, { hatched });
}

function buildCandidates(ctx: JourneyEventCtx, mode: JourneyTargetMode): TargetCardCandidate[] {
  const deckSet = activeDeckSet(ctx);
  const deckOrder = new Map((ctx.activeDeck || ctx.bookState.deck || []).map((id, idx) => [String(id), idx]));
  const out: TargetCardCandidate[] = [];

  for (const cardId of ctx.owned) {
    const card = getCatalogCard(cardId);
    if (!card || !isGameDeckCard(card)) continue;
    const hasAlt = ctx.alts.has(cardId);
    const inDeck = deckSet.has(cardId);
    const lv = journeyLevel(ctx, cardId);
    const normAffix = normalizeCardAffixStateV5(ctx.bookState.v5Affixes?.[cardId], hasAlt);
    const descriptors = normAffix.unlocked
      .map((a) => describeSubAffix(a))
      .filter((d): d is SubAffixDescriptor => Boolean(d));
    const upgRaw = getUpgradableAffix(normAffix);
    const upgDesc = upgRaw ? describeSubAffix(upgRaw) : null;

    if (mode === "upgradable_affix") {
      if (!upgDesc) continue;
    } else if (mode === "growth_card") {
      if (!getCardGrowthSpec(cardId) || lv.isEggUnhatched || lv.maxed) continue;
    } else if (mode === "normal_only") {
      if (hasAlt || RESERVED_EVENT_CARD_IDS.has(cardId)) continue;
    } else if (mode === "damaged_consumable") {
      if (!isConsumableCard(cardId)) continue;
      const spec = CONSUMABLE_SPECS[cardId];
      const stock = ctx.bookState.consumables?.[cardId];
      const rem = stock ? int(stock.remaining) : spec.baseMax;
      const max = stock ? Math.max(spec.baseMax, int(stock.max)) : spec.baseMax;
      if (rem >= max) continue;
    }

    let hint = "";
    if (mode === "upgradable_affix" && upgDesc) {
      hint = `Lv.${lv.level}/${lv.maxLevel} · 已有 ${descriptors.length} 条词条`;
    } else if (mode === "growth_card") {
      hint = `当前 Lv.${lv.level}/${lv.maxLevel}`;
    } else if (mode === "normal_only") {
      hint = `Lv.${lv.level}/${lv.maxLevel} · 普通卡面`;
    } else if (mode === "damaged_consumable") {
      const stock = ctx.bookState.consumables?.[cardId];
      const spec = CONSUMABLE_SPECS[cardId];
      const rem = stock ? int(stock.remaining) : 0;
      const max = stock ? Math.max(spec.baseMax, int(stock.max)) : spec.baseMax;
      hint = `当前余量 ${rem}/${max}`;
    } else {
      hint =
        descriptors.length > 0
          ? `Lv.${lv.level}/${lv.maxLevel} · 已有 ${descriptors.length} 条词条`
          : `Lv.${lv.level}/${lv.maxLevel} · 暂无词条`;
    }

    out.push({
      cardId,
      name: card.name,
      rank: String(card.rank || "D"),
      inDeck,
      hasAlt,
      level: lv.level,
      maxLevel: lv.maxLevel,
      affixes: descriptors,
      upgradableAffix: upgDesc,
      hint,
    });
  }

  const rankWeight = (r: string) => ({ SS: 7, S: 6, A: 5, B: 4, C: 3, D: 2 }[r] || 1);
  out.sort((a, b) => {
    if (a.inDeck !== b.inDeck) return a.inDeck ? -1 : 1;
    if (a.inDeck && b.inDeck) {
      return (deckOrder.get(a.cardId) ?? 99) - (deckOrder.get(b.cardId) ?? 99);
    }
    return rankWeight(b.rank) - rankWeight(a.rank) || a.cardId.localeCompare(b.cardId);
  });
  return out.slice(0, 18);
}

function resolveTargetCard(
  ctx: JourneyEventCtx,
  mode: JourneyTargetMode,
  requestedId?: string | null,
  fallbackId?: string | null,
): string | null {
  const candidates = buildCandidates(ctx, mode);
  if (candidates.length === 0) return null;
  if (requestedId && candidates.some((c) => c.cardId === String(requestedId))) {
    return String(requestedId);
  }
  if (fallbackId && candidates.some((c) => c.cardId === String(fallbackId))) {
    return String(fallbackId);
  }
  return candidates[0].cardId;
}

function findStrongestCopyableAffix(ctx: JourneyEventCtx): { sourceCardId: string; affix: SubAffix } | null {
  const deck = (ctx.activeDeck || ctx.bookState.deck || []).map(String);
  const pool = [...deck, ...[...ctx.owned].filter((id) => !deck.includes(id))];
  let best: { sourceCardId: string; affix: SubAffix; score: number } | null = null;
  for (const cid of pool) {
    const entry = normalizeCardAffixStateV5(ctx.bookState.v5Affixes?.[cid], ctx.alts.has(cid));
    for (const a of entry.unlocked) {
      const score = subAffixRankOrder(a.rank) * 10 + (deck.includes(cid) ? 5 : 0);
      if (!best || score > best.score) {
        best = { sourceCardId: cid, affix: a, score };
      }
    }
  }
  return best ? { sourceCardId: best.sourceCardId, affix: best.affix } : null;
}

function canOfferAltAwakening(ctx: JourneyEventCtx): boolean {
  const eventsDone = int(ctx.bookState.stats?.eventsDone);
  const lastAt = int(ctx.bookState.adventure?.lastAltAwakenJourney, -999);
  if (eventsDone - lastAt < ALT_AWAKEN_COOLDOWN_JOURNEYS) return false;
  return buildCandidates(ctx, "normal_only").length > 0;
}

function countIncubatingEggs(ctx: JourneyEventCtx): number {
  const deck = activeDeckSet(ctx);
  let count = 0;
  for (const eid of EGG_WIDGET_IDS) {
    if (!deck.has(eid) && !ctx.owned.has(eid)) continue;
    const w = ctx.bookState.widgets?.[eid];
    if (eid === "007") {
      if (deck.has(eid)) count += 1;
    } else if (!w?.hatched && eggProgressOf(ctx.bookState, eid, w) < EGG_HATCH_EXP) {
      count += 1;
    }
  }
  return count;
}

function pickRandomSpellId(random: () => number, ctx?: JourneyEventCtx): string {
  if (ctx) {
    const hasReservedMissing = Array.from(RESERVED_EVENT_CARD_IDS).some((rid) => !ctx.owned.has(rid));
    const hasTravel = spellCopiesLeft(ctx, "1039") > 0 || spellCopiesLeft(ctx, "1016") > 0;
    if (hasReservedMissing && !hasTravel) {
      const r = random();
      if (r < 0.6) return "1039";
      if (r < 0.85) return "1016";
    }
  }
  const useful = [
    "1039", "1039", "1039",
    "1016", "1016",
    "1009", "1002", "1003", "1004", "1006", "1011", "1012", "1015", "1020", "1024", "1031", "1034",
  ];
  return useful[Math.floor(random() * useful.length)] || "1039";
}

function pickUnownedSlotCard(ctx: JourneyEventCtx, ranks: string[]): string | null {
  const rankSet = new Set(ranks);
  const pool = CARD_CATALOG.filter(
    (c) =>
      c.type === "slot" &&
      !RESERVED_EVENT_CARD_IDS.has(c.id) &&
      rankSet.has(String(c.rank || "").toUpperCase()) &&
      !ctx.owned.has(c.id),
  );
  if (pool.length === 0) return null;
  return pool[Math.floor(ctx.random() * pool.length)]?.id ?? null;
}

/**
 * Small, concrete travel supplies used by otherwise low-stakes human encounters.
 * Prefer a missing ordinary slot card; once the basic pool is complete, hand
 * out one of the already released everyday spells.  A damaged 032 bottle is a
 * useful third path because drawing a duplicate refills it through the normal
 * consumable engine.
 */
function grantCommonTravelFind(
  ctx: JourneyEventCtx,
  delta: JourneyChoiceDelta,
): { kind: "card" | "spell" | "item"; id: string } {
  const sugar = ctx.bookState.consumables?.["032"];
  if (
    ctx.owned.has("032") &&
    !isLockedByRepairShop(ctx.bookState, "032") &&
    sugar &&
    int(sugar.remaining) < Math.max(1, int(sugar.max, CONSUMABLE_SPECS["032"].baseMax))
  ) {
    applyGrantCard(ctx, delta, "032", "normal");
    return { kind: "item", id: "032" };
  }

  const ordinary = pickUnownedSlotCard(ctx, ["A", "B", "C"]);
  if (ordinary) {
    applyGrantCard(ctx, delta, ordinary, "normal");
    return { kind: "card", id: ordinary };
  }

  const commonSpells = ["1002", "1003", "1004"];
  const spellId = commonSpells[Math.floor(ctx.random() * commonSpells.length)] || commonSpells[0];
  applyGrantCard(ctx, delta, spellId, "normal");
  return { kind: "spell", id: spellId };
}

/* ---------- Core Reward Mutators ---------- */

function applyGrantAffix(
  ctx: JourneyEventCtx,
  delta: JourneyChoiceDelta,
  targetCardId: string,
  opts: { forcedRank?: SubAffixRank | null; minRank?: SubAffixRank; highTierOnly?: boolean; forcedAffix?: SubAffix | null } = {},
): JourneyEventOutcomeAffix | null {
  if (!ctx.bookState.v5Affixes) ctx.bookState.v5Affixes = {};
  const hasAlt = ctx.alts.has(targetCardId);
  const prevNorm = normalizeCardAffixStateV5(ctx.bookState.v5Affixes[targetCardId], hasAlt);
  let rolled: SubAffix | null = opts.forcedAffix ? { ...opts.forcedAffix } : null;

  if (!rolled) {
    const excludeIds = prevNorm.unlocked.filter((a) => a.rank === "SS").map((a) => a.id);
    rolled = rollSubAffixV5({
      variant: hasAlt ? "alt" : "normal",
      guaranteed: true,
      highTierOnly: Boolean(opts.highTierOnly || opts.minRank === "S" || opts.minRank === "SS"),
      excludeIds,
      random: ctx.random,
    });
    if (rolled && opts.forcedRank) {
      rolled = { ...rolled, rank: opts.forcedRank };
    } else if (rolled && opts.minRank && subAffixRankOrder(rolled.rank) < subAffixRankOrder(opts.minRank)) {
      rolled = { ...rolled, rank: opts.minRank };
    }
  }
  if (!rolled) return null;

  const existingBefore = prevNorm.unlocked.find((a) => a.id === rolled!.id);
  // If card already has this exact affix at same or higher rank, try to upgrade it instead!
  if (existingBefore && subAffixRankOrder(rolled.rank) <= subAffixRankOrder(existingBefore.rank)) {
    if (existingBefore.rank !== "SS") {
      rolled = { id: existingBefore.id, rank: upgradeSubAffixRank(existingBefore.rank, 1) };
    }
  }

  const merged = mergeRolledSubAffixV5(ctx.bookState.v5Affixes[targetCardId], rolled, hasAlt);
  ctx.bookState.v5Affixes[targetCardId] = merged.entry;
  const desc = describeSubAffix(rolled);
  if (!desc) return null;

  const action =
    merged.outcome === "upgraded" ? "upgraded" : merged.outcome === "new" ? "granted" : "kept";
  const record: JourneyEventOutcomeAffix = {
    cardId: targetCardId,
    cardName: cardName(targetCardId),
    action,
    affix: desc,
    previousRank: existingBefore ? existingBefore.rank : null,
  };
  delta.affixChanges.push(record);
  delta.highlights.push({
    kind: "affix",
    cardId: targetCardId,
    affixId: desc.id,
    rank: desc.rank,
    previousRank: action === "upgraded" ? existingBefore?.rank || null : null,
    label:
      action === "upgraded"
        ? `「${cardName(targetCardId)}」${desc.name} ${existingBefore?.rank} → ${desc.rank}`
        : `「${cardName(targetCardId)}」觉醒 ${desc.short}`,
    detail: desc.text,
    accent: desc.rank === "SS" ? "pink" : desc.rank === "S" ? "sun" : "violet",
  });
  return record;
}

function applyUpgradeAffix(
  ctx: JourneyEventCtx,
  delta: JourneyChoiceDelta,
  targetCardId: string,
  steps = 1,
): JourneyEventOutcomeAffix | null {
  if (!ctx.bookState.v5Affixes) ctx.bookState.v5Affixes = {};
  const hasAlt = ctx.alts.has(targetCardId);
  const norm = normalizeCardAffixStateV5(ctx.bookState.v5Affixes[targetCardId], hasAlt);
  const upg = getUpgradableAffix(norm);
  if (!upg) {
    // Graceful fallback: grant a guaranteed S/SS affix if card has none upgradable
    return applyGrantAffix(ctx, delta, targetCardId, { highTierOnly: true });
  }
  const nextRank = upgradeSubAffixRank(upg.rank, steps);
  return applyGrantAffix(ctx, delta, targetCardId, {
    forcedAffix: { id: upg.id, rank: nextRank },
  });
}

function applyCardExp(
  ctx: JourneyEventCtx,
  delta: JourneyChoiceDelta,
  targetCardId: string,
  gain: number,
): { beforeLv: number; afterLv: number; gain: number } {
  const before = journeyLevel(ctx, targetCardId);
  const beforeLv = before.level;
  if (before.maxed || !getCardGrowthSpec(targetCardId)) return { beforeLv, afterLv: beforeLv, gain: 0 };
  gain = creditFixedExperience(ctx.bookState, targetCardId, scaleExperience(gain), ctx.mods.growthExpBonusByCardId?.[targetCardId]);
  const afterLv = journeyLevel(ctx, targetCardId).level;
  delta.highlights.push({
    kind: "exp",
    cardId: targetCardId,
    label: `「${cardName(targetCardId)}」经验 +${gain}`,
    detail: afterLv > beforeLv ? `升至 Lv.${afterLv}` : `当前 Lv.${afterLv}`,
    accent: "leaf",
  });
  return { beforeLv, afterLv, gain };
}

function applyAllDeckExp(ctx: JourneyEventCtx, delta: JourneyChoiceDelta, gain = 1): number {
  const deck = (ctx.activeDeck || ctx.bookState.deck || []).map(String);
  let affected = 0;
  for (const cid of new Set(deck)) {
    const card = getCatalogCard(cid);
    if (!card || !isGameDeckCard(card) || !getCardGrowthSpec(cid)) continue;
    const lv = journeyLevel(ctx, cid);
    if (lv.isEggUnhatched || lv.maxed) continue;
    creditFixedExperience(ctx.bookState, cid, scaleExperience(gain), ctx.mods.growthExpBonusByCardId?.[cid]);
    affected += 1;
  }
  if (affected > 0) {
    delta.highlights.push({
      kind: "exp",
      label: `Book! ${affected} 张成长卡获得经验`,
      detail: "出战阵容同步成长",
      accent: "leaf",
    });
  }
  return affected;
}

function applyEggBoost(ctx: JourneyEventCtx, delta: JourneyChoiceDelta, amount = 4): number {
  if (!ctx.bookState.widgets) ctx.bookState.widgets = {};
  if (!ctx.bookState.cardExp) ctx.bookState.cardExp = {};
  let boosted = 0;
  for (const eid of EGG_WIDGET_IDS) {
    if (!ctx.owned.has(eid)) continue;
    const w = ctx.bookState.widgets[eid] || { cardId: eid, progress: 0, custom: {} };
    if (eid === "007") {
      if (hasActiveCard(ctx, "007")) {
        const custom = { ...(w.custom || {}) };
        custom.pausedElapsedMs = int(custom.pausedElapsedMs) + amount * HOUR_MS;
        w.custom = custom;
        ctx.bookState.widgets[eid] = w;
        boosted += 1;
      }
      continue;
    }
    const progress = eggProgressOf(ctx.bookState, eid, w);
    if (w.hatched || progress >= EGG_HATCH_EXP) continue;
    // This is warmth only. Preserve fractional progress and stop at hatching.
    const warmth = Math.min(scaleExperience(amount) + (ctx.mods.growthExpBonusByCardId?.[eid] ?? 0), EGG_HATCH_EXP - Math.floor(progress));
    creditFixedExperience(ctx.bookState, eid, warmth);
    boosted += 1;
  }
  if (boosted > 0) {
    delta.highlights.push({
      kind: "egg",
      label: `${boosted} 枚奇蛋获得温养`,
      detail: "距离破壳觉醒更近一步",
      accent: "sun",
    });
  }
  return boosted;
}

function applyAltMeterBoost(ctx: JourneyEventCtx, delta: JourneyChoiceDelta, gain = 40): void {
  const prev = ctx.bookState.altMeter ?? { value: 0, max: 100, lastAccrualAt: ctx.now };
  const nextVal = Math.min(prev.max || 100, int(prev.value) + gain);
  ctx.bookState.altMeter = {
    value: nextVal,
    max: prev.max || 100,
    lastAccrualAt: prev.lastAccrualAt || ctx.now,
  };
  delta.highlights.push({
    kind: "buff",
    cardId: "004",
    label: `美肌温泉热气 +${gain}`,
    detail: `当前蓄能 ${nextVal}/${prev.max || 100}`,
    accent: "pink",
  });
}

function applyShortenSanctuariesAndCooldowns(
  ctx: JourneyEventCtx,
  delta: JourneyChoiceDelta,
  hours: number,
  clearShortCd = true,
): void {
  if (!ctx.bookState.widgets) ctx.bookState.widgets = {};
  const boostMs = Math.round(hours * HOUR_MS);
  const deck = (ctx.activeDeck || ctx.bookState.deck || []).map(String);
  const ids = new Set<string>([...Object.keys(ctx.bookState.widgets), ...deck]);
  for (const wid of ids) {
    const w = ctx.bookState.widgets[wid] || { cardId: wid, progress: 0, charges: 0, accrualAt: ctx.now, cooldownUntil: 0, custom: {} };
    ctx.bookState.widgets[wid] = w;
    if (wid === "029" && w.custom?.reservedCardId && Number(w.custom.arriveAt) > ctx.now) {
      w.custom = { ...w.custom, arriveAt: Math.max(ctx.now, Number(w.custom.arriveAt) - boostMs) };
    } else if (wid === "036" && w.custom?.repairTargetId && Number(w.custom.repairUntil) > ctx.now) {
      w.custom = { ...w.custom, repairUntil: Math.max(ctx.now, Number(w.custom.repairUntil) - boostMs) };
    } else if (PAUSE_PRESERVE_CARD_IDS.has(wid)) {
      const custom = { ...(w.custom || {}) };
      custom.pausedElapsedMs = int(custom.pausedElapsedMs) + boostMs;
      w.custom = custom;
    } else if (clearShortCd) {
      w.cooldownUntil = 0;
    }
  }
  delta.highlights.push({
    kind: "sanctuary",
    label: clearShortCd ? `短冷却清零 · 长周期快进 ${hours} 小时` : `圣殿与回收屋快进 ${hours} 小时`,
    detail: "神隐之洞 / 辞典 / 大天使 / 回收屋同步加速",
    accent: "sky",
  });
}

function applyPushOverlay(ctx: JourneyEventCtx, overlay: ActiveOverlayBuff): void {
  if (!Array.isArray(ctx.bookState.activeOverlays)) ctx.bookState.activeOverlays = [];
  ctx.bookState.activeOverlays = ctx.bookState.activeOverlays.filter((o) => o.id !== overlay.id);
  ctx.bookState.activeOverlays.push(overlay);
}

function applyExtraPackCard(ctx: JourneyEventCtx, delta: JourneyChoiceDelta, count = 1, sourceLabel = "岛屿奇遇"): void {
  if (!ctx.bookState.effects) ctx.bookState.effects = {};
  if (!ctx.bookState.effects.nextPack) ctx.bookState.effects.nextPack = { extraCards: 0, extraSources: [] };
  const prev = int(ctx.bookState.effects.nextPack.extraCards);
  const next = Math.min(3, prev + count);
  ctx.bookState.effects.nextPack.extraCards = next;
  const sources = Array.isArray(ctx.bookState.effects.nextPack.extraSources)
    ? [...ctx.bookState.effects.nextPack.extraSources]
    : [];
  for (let i = 0; i < next - prev; i += 1) sources.push(sourceLabel);
  ctx.bookState.effects.nextPack.extraSources = sources.slice(-5);
  delta.highlights.push({
    kind: "buff",
    label: `下一包额外多开 +${count} 张卡`,
    detail: "商店任意卡包拆封生效",
    accent: "sun",
  });
}

function applyRefillConsumable(ctx: JourneyEventCtx, delta: JourneyChoiceDelta, targetCardId: string): void {
  const spec = CONSUMABLE_SPECS[targetCardId];
  if (!spec) return;
  const stock = ensureConsumableStock(ctx.bookState, targetCardId, { hasAltArt: ctx.alts.has(targetCardId), now: ctx.now });
  if (!stock) return;
  if (isSingleBottleConsumable(targetCardId)) {
    // Respect single-bottle rarity: halve 036 repair time or add +1 bonus draw / shorten cooldown
    const shop = ctx.bookState.widgets?.["036"]?.custom;
    if (shop && String(shop.repairTargetId) === targetCardId && Number(shop.repairUntil) > ctx.now) {
      const remain = Number(shop.repairUntil) - ctx.now;
      shop.repairUntil = Math.max(ctx.now, Number(shop.repairUntil) - Math.round(remain * 0.5));
      delta.highlights.push({
        kind: "consumable",
        cardId: targetCardId,
        label: `「${spec.name}」回收屋修补时间减半`,
        detail: "单瓶秘药安全加速恢复",
        accent: "sea",
      });
      return;
    }
    stock.remaining = stock.max;
  } else {
    stock.remaining = stock.max;
  }
  delta.highlights.push({
    kind: "consumable",
    cardId: targetCardId,
    label: `「${spec.name}」已补满（${stock.remaining}/${stock.max}）`,
    detail: "立刻可以继续使用",
    accent: "sea",
  });
}

function applyGrantAltArt(ctx: JourneyEventCtx, delta: JourneyChoiceDelta, targetCardId: string): boolean {
  const card = getCatalogCard(targetCardId);
  if (!card || !isGameDeckCard(card)) return false;
  // Strictly grants standard Full-Art ("alt"), NEVER touches catalogStereoUnlocked / stereo_art!
  delta.collection.push({ cardId: targetCardId, variant: "alt", delta: 1 });
  delta.cards.push({ id: targetCardId, variant: "alt" });
  recordCatalogUnlock(ctx.bookState, targetCardId, true);
  if (!ctx.bookState.adventure) ctx.bookState.adventure = {};
  ctx.bookState.adventure.lastAltAwakenJourney = int(ctx.bookState.stats?.eventsDone);
  delta.highlights.push({
    kind: "altArt",
    cardId: targetCardId,
    label: `「${card.name}」蜕变为全幅异画`,
    detail: "解锁双副词条槽 · 主效果 +15%",
    accent: "pink",
  });
  return true;
}

function applyGrantCard(ctx: JourneyEventCtx, delta: JourneyChoiceDelta, cardId: string, variant: "normal" | "alt" = "normal"): void {
  delta.collection.push({ cardId, variant, delta: 1 });
  delta.cards.push({ id: cardId, variant });
  recordCatalogUnlock(ctx.bookState, cardId, variant === "alt");
  if (isConsumableCard(cardId)) onConsumableCardDrawn(ctx.bookState, cardId, { variant });
}

function addJourneyRelic(ctx: JourneyEventCtx, delta: JourneyChoiceDelta, relicId: string): boolean {
  if (!ctx.bookState.adventure) ctx.bookState.adventure = {};
  if (!Array.isArray(ctx.bookState.adventure.relics)) ctx.bookState.adventure.relics = [];
  const relics = ctx.bookState.adventure.relics;
  if (relics.length >= 3 || relics.some((r) => r.id === relicId)) return false;
  const startVal = relicId === "countdown" ? 4 : 0;
  relics.push({ id: relicId, value: startVal, since: ctx.now });
  delta.highlights.push({
    kind: "relic",
    label: relicId === "countdown" ? "手腕刻上「生命之音」倒计时（4 包）" : "获得旅途信物「比司吉修行笔记」",
    detail: relicId === "countdown" ? "4 包内赢 1 场对决或施放净化拆弹，爆全幅包券！" : "接下来 5 次照料秘宝，Book! 成长卡基础经验 +2",
    accent: relicId === "countdown" ? "coral" : "sun",
  });
  return true;
}

function rollPickTwoAffixes(ctx: JourneyEventCtx, targetCardId: string, guaranteeOneS: boolean): SubAffix[] {
  const hasAlt = ctx.alts.has(targetCardId);
  const norm = normalizeCardAffixStateV5(ctx.bookState.v5Affixes?.[targetCardId], hasAlt);
  const maxedIds = norm.unlocked.filter((a) => a.rank === "SS").map((a) => a.id);

  const first = rollSubAffixV5({
    variant: hasAlt ? "alt" : "normal",
    guaranteed: true,
    highTierOnly: guaranteeOneS,
    excludeIds: maxedIds,
    random: ctx.random,
  }) || { id: "amplify" as SubAffixId, rank: "S" as SubAffixRank };

  const second = rollSubAffixV5({
    variant: hasAlt ? "alt" : "normal",
    guaranteed: true,
    highTierOnly: !guaranteeOneS && ctx.random() < 0.45,
    excludeIds: [...maxedIds, first.id],
    random: ctx.random,
  }) || { id: (first.id === "haste" ? "fortune" : "haste") as SubAffixId, rank: "A" as SubAffixRank };

  return [first, second];
}

function scaleRewardCoins(base: number, ctx: JourneyEventCtx): number {
  const mult = Math.max(1, Number(ctx.mods?.eventRewardMult) || 1);
  return Math.max(1, Math.round(base * mult));
}

/* ---------- Resonance Spoiler Bar Disabled (Progressive Disclosure) ---------- */

function collectResonances(
  _ctx: JourneyEventCtx,
  _state: JourneyEventState,
): Array<{ cardId: string; name: string; note: string }> {
  // Hidden & Book!-triggered options blend organically into the choice list and
  // self-explain in the outcome narrative instead of spoiling resonance upfront.
  return [];
}

/* ---------- Event Definitions (18 Rich Dynamic Events + 8 Main Story Celebrations) ---------- */

interface JourneyEventMeta {
  id: string;
  title: string;
  subtitle: string;
  tier: JourneyEventTier;
  nature: "fortune" | "negative";
  mood: JourneyEventMood;
  cardId: string;
  heroArtAsset?: string;
  sceneLabel?: string;
  useParallax?: boolean;
  steps: number;
  weight: (ctx: JourneyEventCtx) => number;
  pickFeatured?: (ctx: JourneyEventCtx) => string | null;
  renderNode: (state: JourneyEventState, ctx: JourneyEventCtx) => {
    narration: string;
    choices: JourneyChoiceView[];
    minigame?: JourneyEventMinigameView | null;
  };
  resolveChoice: (
    state: JourneyEventState,
    choiceId: string,
    targetCardId: string | null,
    ctx: JourneyEventCtx,
    delta: JourneyChoiceDelta,
    minigameInput?: JourneyMinigameInput | null,
  ) => {
    won: boolean | null;
    stamp?: string | null;
    nextNode?: string | null;
  };
}

function pickRandomBookCard(ctx: JourneyEventCtx): string | null {
  const deck = (ctx.activeDeck || ctx.bookState.deck || []).map(String).filter((id) => isGameDeckCard(getCatalogCard(id)));
  if (deck.length > 0) return deck[Math.floor(ctx.random() * deck.length)];
  const ownedDeckable = [...ctx.owned].filter((id) => isGameDeckCard(getCatalogCard(id)));
  if (ownedDeckable.length > 0) return ownedDeckable[Math.floor(ctx.random() * ownedDeckable.length)];
  return null;
}

function makePickTwoNode(state: JourneyEventState, introText: string): { narration: string; choices: JourneyChoiceView[] } {
  const targetId = state.chosenTargetCardId || state.featuredCardId || "022";
  const tName = cardName(targetId);
  const picks = (state.pendingAffixChoices || []).slice(0, 2);
  const choices: JourneyChoiceView[] = picks.map((affix, idx) => {
    const desc = describeSubAffix(affix);
    return {
      id: `pick_affix_${idx}`,
      label: `铭刻「${desc?.short || affix.id}」`,
      sublabel: desc?.detail || desc?.text || "",
      disclosedAffix: desc || null,
      costs: [],
      rewards: [],
      chance: null,
      continues: false,
      enabled: true,
      reason: null,
      recommended: false,
    };
  });
  choices.push({
    id: "pick_affix_pass",
    label: "都不合心意，收起光芒就此离开",
    costs: [],
    rewards: [],
    chance: null,
    continues: false,
    enabled: true,
    reason: null,
    recommended: false,
  });
  return {
    narration: `${introText}「${tName}」卡面浮现出两条清晰的念力词条印记，择一永久铭刻：`,
    choices,
  };
}

function resolvePickTwoChoice(
  state: JourneyEventState,
  choiceId: string,
  ctx: JourneyEventCtx,
  delta: JourneyChoiceDelta,
): { won: boolean | null; stamp?: string | null; nextNode?: string | null } {
  const targetId = state.chosenTargetCardId || state.featuredCardId || resolveTargetCard(ctx, "deckable_card");
  if (choiceId === "pick_affix_pass") {
    const coins = scaleRewardCoins(18, ctx);
    delta.coins += coins;
    delta.text = `你散去了浮现的印记，临走前顺手带走 ${coins} 金币盘缠。`;
    return { won: true, stamp: "稳妥收手", nextNode: null };
  }
  const idx = choiceId === "pick_affix_1" ? 1 : 0;
  const chosen = (state.pendingAffixChoices || [])[idx] || (state.pendingAffixChoices || [])[0];
  if (targetId && chosen) {
    const res = applyGrantAffix(ctx, delta, targetId, { forcedAffix: chosen });
    delta.text = res
      ? `金光收束，「${res.cardName}」永久铭刻了【${res.affix.short}】（${res.affix.text}）！`
      : "念力平稳落定。";
    return { won: true, stamp: chosen.rank === "SS" ? "神域铭刻" : "词条铭刻", nextNode: null };
  }
  delta.coins += scaleRewardCoins(20, ctx);
  delta.text = "星光散去，化作一袋金币落入手中。";
  return { won: true, stamp: "收获", nextNode: null };
}

/**
 * Optional 075 Alexandrite choice woven organically into light/gem fortune events.
 * Strictly obeys the max-3-choices rule: swaps the 3rd routine slot (or fills slot 3
 * if fewer than 3 choices exist) instead of pushing a 4th option.
 */
function maybeSwapAlexandriteChoice(
  choices: JourneyChoiceView[],
  state: JourneyEventState,
  ctx: JourneyEventCtx,
): JourneyChoiceView[] {
  if (!(hasActiveCard(ctx, "075") || ctx.mods?.hasAlexandrite)) return choices.slice(0, MAX_JOURNEY_CHOICES);
  if (state.node === "pick_affix" || state.step > 1 || state.nature !== "fortune") return choices.slice(0, MAX_JOURNEY_CHOICES);
  const cands = buildCandidates(ctx, "deckable_card");
  if (cands.length === 0) return choices.slice(0, MAX_JOURNEY_CHOICES);
  const alexChoice: JourneyChoiceView = {
    id: "alexandrite_burst",
    label: "拿出亚历山大变色石，借此地光线折射虹光",
    costs: [],
    rewards: [],
    chance: null,
    continues: false,
    enabled: true,
    reason: null,
    recommended: false,
    targetMode: "deckable_card",
    targetPrompt: "你要让虹光照向哪张卡牌？",
    targetCandidates: cands,
  };
  const base = choices.slice(0, MAX_JOURNEY_CHOICES);
  if (base.length < MAX_JOURNEY_CHOICES) return [...base, alexChoice];
  return [...base.slice(0, MAX_JOURNEY_CHOICES - 1), alexChoice];
}

function resolveAlexandriteChoice(
  targetCardId: string | null,
  ctx: JourneyEventCtx,
  delta: JourneyChoiceDelta,
): { won: boolean; stamp: string; nextNode: null } {
  const jackpot = ctx.random() < 0.68;
  if (jackpot) {
    const tid = resolveTargetCard(ctx, "upgradable_affix", targetCardId) || resolveTargetCard(ctx, "deckable_card", targetCardId);
    const res = tid ? applyUpgradeAffix(ctx, delta, tid, 1) : null;
    delta.text = res
      ? `「亚历山大变色石」在微光中折射出罕见的七彩异变！「${res.cardName}」的词条跃升至【${res.affix.short}】（${res.affix.text}）！`
      : "「亚历山大变色石」折射出七彩虹光！";
    return { won: true, stamp: "虹光大吉", nextNode: null };
  }
  if (hasActiveCard(ctx, "073") || ctx.mods?.hasDarkJade) {
    const coins = scaleRewardCoins(36, ctx);
    delta.coins += coins;
    delta.text = `变色石色泽骤然转暗，眼看光晕反噬，怀中的「黑暗翡翠」立刻替你接下厄运，反倒招来 ${coins} 金币横财！`;
    return { won: true, stamp: "厄运转嫁", nextNode: null };
  }
  const lost = Math.min(ctx.coins, 8);
  delta.coins -= lost;
  delta.text = `变色石折射的光芒忽然一暗，几枚零钱从袋口震落（−${lost} 金币），但宝石深处似乎正酝酿着下一次变幻。`;
  return { won: false, stamp: "变色微澜", nextNode: null };
}

function rotateChoicesBySeed(choices: JourneyChoiceView[], seed: number): JourneyChoiceView[] {
  if (choices.length <= 1) return choices;
  const offset = Math.abs(int(seed)) % choices.length;
  if (offset === 0) return choices;
  return [...choices.slice(offset), ...choices.slice(0, offset)];
}

function bubbleTrialAttemptOf(state: JourneyEventState): number {
  const flag = state.flags.find((f) => f.startsWith("attempt:"));
  return Math.max(1, int(flag ? flag.slice(8) : 1, 1));
}

function bubbleTrialChosenColorOf(state: JourneyEventState): BubbleBalloonColor {
  const flag = state.flags.find((f) => f.startsWith("color:"));
  return flag?.slice(6) === "red" ? "red" : "white";
}

/* 新手首遇事件：林间遇马（先选白色或红色念泡，爆前松手撒金并收服 585；充爆失败可花钱重选再试） */
const ONBOARDING_BUBBLE_HORSE_EVENT: JourneyEventMeta = {
  id: ONBOARDING_BUBBLE_EVENT_ID,
  title: "林间遇马",
  subtitle: "",
  tier: "story",
  nature: "fortune",
  mood: "gold",
  cardId: "585",
  useParallax: false,
  steps: 2,
  weight: () => 0, // Only invoked explicitly on onboarding Encounter #1
  pickFeatured: () => "585",
  renderNode(state, ctx) {
    const attempt = bubbleTrialAttemptOf(state);

    // Phase 2: Playing the chosen White or Red balloon!
    if (state.node === "play") {
      const bubbleColor = bubbleTrialChosenColorOf(state);
      const minCoins = bubbleColor === "red" ? 16 : 12;
      const maxCoins = bubbleColor === "red" ? 42 : 30;
      return {
        narration:
          bubbleColor === "red"
            ? "红泡沉稳而有韧性，稳稳浮在掌前。按住充念，趁爆裂前松手吧。"
            : "白泡轻盈地飘在掌前。按住充念，在炸开前及时松手吧。",
        minigame: {
          kind: "bubble_balloon",
          choiceId: "balloon_finish",
          bubbleColor,
          minCoins,
          maxCoins,
          popCoins: 0,
          captureCardId: "585",
          attempt,
          retryCost: ONBOARDING_BUBBLE_RETRY_COST,
        },
        choices: [
          {
            id: "balloon_finish",
            label: "充念停手并收服泡泡马",
            sublabel: `停手可得 ${minCoins}–${maxCoins} 金币并收服 585 泡泡马`,
            costs: [],
            rewards: [
              { kind: "coins", amount: maxCoins, label: `至高 +${maxCoins} 金币` },
              { kind: "card", cardId: "585", label: "收服 585 泡泡马" },
            ],
            chance: null,
            continues: false,
            enabled: true,
            reason: null,
            recommended: true,
            tone: "exciting",
          },
        ],
      };
    }

    // Phase 3 (on pop): Stay in event and let player retry White (3g) or switch to Red (5g)!
    if (state.node === "retry_failed") {
      const popFlag = state.flags.find((f) => f.startsWith("popPct:"));
      const prevColorFlag = state.flags.find((f) => f.startsWith("prevColor:"));
      const lastPopPct = Math.max(50, Math.min(100, int(popFlag ? popFlag.slice(7) : 82, 82)));
      const prevColorName = prevColorFlag?.slice(10) === "red" ? "红念泡" : "白念泡";
      const whiteRetryCost = ctx.coins >= ONBOARDING_BUBBLE_RETRY_COST ? ONBOARDING_BUBBLE_RETRY_COST : 0;
      const redRetryCost = 5;
      const canAffordRed = ctx.coins >= redRetryCost;
      return {
        narration: `啪的一声，${prevColorName}在 ${lastPopPct}% 炸开了。受惊的泡泡马退回树影下，却还没走远。`,
        minigame: null,
        choices: [
          {
            id: "retry_white",
            label: whiteRetryCost > 0 ? `花 ${whiteRetryCost} 金币重吹白色念泡` : "免费重吹白色念泡",
            sublabel: "轻盈易破，爆前松手可得 12–30 金币并收服泡泡马",
            costs: whiteRetryCost > 0 ? [{ kind: "coins", amount: whiteRetryCost }] : [],
            rewards: [{ kind: "card", cardId: "585", label: "收服 585 泡泡马" }],
            chance: null,
            continues: true,
            enabled: true,
            reason: null,
            recommended: !canAffordRed,
            tone: "safe",
          },
          {
            id: "retry_red",
            label: `花 ${redRetryCost} 金币改吹红色念泡`,
            sublabel: "更加耐久、容错更高，爆前松手可得 16–42 金币并收服泡泡马",
            costs: [{ kind: "coins", amount: redRetryCost }],
            rewards: [{ kind: "card", cardId: "585", label: "收服 585 泡泡马" }],
            chance: null,
            continues: true,
            enabled: canAffordRed,
            reason: canAffordRed ? null : `金币不足（需要 ${redRetryCost}）`,
            recommended: canAffordRed,
            tone: "exciting",
          },
        ],
      };
    }

    // Phase 1: Initial atmospheric encounter — choose White (free) vs Red (3 coins, tougher)!
    const canAffordRedStart = ctx.coins >= ONBOARDING_BUBBLE_RETRY_COST;
    return {
      narration: "城外浅滩起了一层薄雾。一匹野生泡泡马停在林边，朝你吐出一白一红两颗念泡。",
      minigame: null,
      choices: [
        {
          id: "pick_white",
          label: "选择白色念泡",
          sublabel: "免费试炼，轻盈易破，爆前松手撒落 12–30 金币并收服泡泡马",
          costs: [],
          rewards: [{ kind: "card", cardId: "585", label: "收服 585 泡泡马" }],
          chance: null,
          continues: true,
          enabled: true,
          reason: null,
          recommended: !canAffordRedStart,
          tone: "safe",
        },
        {
          id: "pick_red",
          label: "选择红色念泡",
          sublabel: "更加耐久、容错更高，爆前松手撒落 16–42 金币并收服泡泡马",
          costs: [{ kind: "coins", amount: ONBOARDING_BUBBLE_RETRY_COST }],
          rewards: [{ kind: "card", cardId: "585", label: "收服 585 泡泡马" }],
          chance: null,
          continues: true,
          enabled: canAffordRedStart,
          reason: canAffordRedStart ? null : `金币不足（需要 ${ONBOARDING_BUBBLE_RETRY_COST}）`,
          recommended: canAffordRedStart,
          tone: "exciting",
        },
      ],
    };
  },
  resolveChoice(state, choiceId, _targetCardId, ctx, delta, minigameInput) {
    const attempt = bubbleTrialAttemptOf(state);

    if (choiceId === "pick_white" || choiceId === "pick_red") {
      const pickedColor: BubbleBalloonColor = choiceId === "pick_red" ? "red" : "white";
      if (pickedColor === "red" && ctx.coins >= ONBOARDING_BUBBLE_RETRY_COST) {
        delta.coins -= ONBOARDING_BUBBLE_RETRY_COST;
      }
      state.flags = [
        ...state.flags.filter((f) => !f.startsWith("color:") && !f.startsWith("attempt:")),
        `color:${pickedColor}`,
        "attempt:1",
      ];
      delta.text = pickedColor === "red" ? "你伸手接住那颗沉稳的红念泡。" : "你伸手接住那颗轻盈的白念泡。";
      return { won: null, stamp: pickedColor === "red" ? "挑战红泡" : "试炼白泡", nextNode: "play" };
    }

    if (choiceId === "retry_white" || choiceId === "retry_red" || choiceId === "retry_balloon") {
      const pickedColor: BubbleBalloonColor = choiceId === "retry_red" ? "red" : "white";
      const cost =
        pickedColor === "red"
          ? ctx.coins >= 5 ? 5 : 0
          : ctx.coins >= ONBOARDING_BUBBLE_RETRY_COST ? ONBOARDING_BUBBLE_RETRY_COST : 0;
      if (cost > 0) delta.coins -= cost;
      const nextAttempt = attempt + 1;
      state.flags = [
        ...state.flags.filter((f) => !f.startsWith("color:") && !f.startsWith("attempt:")),
        `color:${pickedColor}`,
        `attempt:${nextAttempt}`,
      ];
      delta.text = "林边草丛微动，泡泡马探出头，又吐出了一颗全新的念泡。";
      return { won: null, stamp: "再度挑战", nextNode: "play" };
    }

    const bubbleColor = bubbleTrialChosenColorOf(state);
    const popped = Boolean(minigameInput?.popped);
    if (popped) {
      const rawP = Number(minigameInput?.pressure);
      const pct = Number.isFinite(rawP) ? Math.max(55, Math.min(100, Math.round(rawP * 100))) : 82;
      state.flags = [
        ...state.flags.filter((f) => !f.startsWith("popPct:") && !f.startsWith("prevColor:")),
        `popPct:${pct}`,
        `prevColor:${bubbleColor}`,
      ];
      const colorName = bubbleColor === "red" ? "红念泡" : "白念泡";
      delta.text = `${colorName}在 ${pct}% 炸开了，泡泡马退回树影下。`;
      return { won: false, stamp: "充爆失败", nextNode: "retry_failed" };
    }

    const payout = computeBubbleBalloonPayout({
      bubbleColor,
      pressure: minigameInput?.pressure,
      popped: false,
    });
    delta.coins += payout.baseCoins;
    // Grant clean 585 泡泡马 (no sub-affix yet so Event #2 Starlight Shrine can inscribe & fuse it!)
    applyGrantCard(ctx, delta, "585", "normal");
    const colorName = payout.bubbleColor === "red" ? "红念泡" : "白念泡";
    const pct = Math.round(payout.pressure * 100);
    delta.highlights.push({
      kind: "unlock",
      cardId: "585",
      label: "收服新卡 585 泡泡马 [C]",
      detail: "放进 Book! 后随时能吹气球撒金币，白泡静置 2 分钟可蓄成红泡",
      accent: "coral",
    });
    delta.highlights.push({
      kind: "buff",
      label: `${payout.tierLabel}（${pct}%）撒落金币 +${payout.baseCoins}`,
      accent: "sun",
    });
    delta.text = `${colorName}在 ${pct}% 化作满地金雨（+${payout.baseCoins} 金币），泡泡马轻快踏步凑到身旁，化作卡片落入掌心。`;
    return {
      won: true,
      stamp: attempt > 1 ? "重战收服" : "满泡收服",
      nextNode: null,
    };
  },
};

/* 新手二遇事件：星光刻铭台（二幕式：亲手选卡铭刻副词条 + 体验 A→S 合成升阶） */
const ONBOARDING_AFFIX_SHRINE_EVENT: JourneyEventMeta = {
  id: ONBOARDING_AFFIX_EVENT_ID,
    title: "星光刻铭台",
    subtitle: "",
    tier: "story",
    nature: "fortune",
    mood: "mystic",
    cardId: "005",
    useParallax: false,
    steps: 2,
    weight: () => 0, // Only invoked explicitly on onboarding Encounter #2
    pickFeatured: (ctx) => (ctx.owned.has("022") ? "022" : pickRandomBookCard(ctx)),
    renderNode(state, ctx) {
      if (state.node === "fuse_upgrade") {
        const tid = state.chosenTargetCardId || "022";
        const tName = cardName(tid);
        const flagAffix = state.flags.find((f) => f.startsWith("affix:"));
        const chosenId = (flagAffix ? flagAffix.slice(6) : "amplify") as SubAffixId;
        const aDesc = describeSubAffix({ id: chosenId, rank: "A" }, tid);
        const sDesc = describeSubAffix({ id: chosenId, rank: "S" }, tid);
        const sPreview =
          chosenId === "amplify"
            ? `增幅由 +10% 升至 +18%，${tName} 收益再涨一截`
            : chosenId === "expand"
              ? `书页占用由半页降至 0 页，彻底不占槽`
              : `旅途推进由 +5 升至 +10，热气球飞得更快`;
        const canFuse = ctx.coins >= 10;
        return {
          narration: `星纹落进「${tName}」，觉醒了【${aDesc?.short || "副词条 A"}】。石碑深处仍有同源微光呼应，再添 10 金币即可当场升至 S 阶。`,
          choices: [
            {
              id: "fuse_to_s",
              label: `花 10 金币合成【${sDesc?.short || "S 阶"}】`,
              sublabel: sPreview,
              disclosedAffix: sDesc || null,
              costs: [{ kind: "coins", amount: 10 }],
              rewards: [],
              chance: null,
              continues: false,
              enabled: canFuse,
              reason: canFuse ? null : "金币不足（需要 10 金币）",
              recommended: true,
              tone: "exciting",
            },
            {
              id: "take_coins",
              label: "见好就收，带走 20 金币盘缠",
              sublabel: `保留刚铭刻的【${aDesc?.short || "A 阶词条"}】，直接收下 20 金币`,
              costs: [],
              rewards: [{ kind: "coins", amount: 20 }],
              chance: null,
              continues: false,
              enabled: true,
              reason: null,
              recommended: false,
              tone: "safe",
            },
          ],
        };
      }

      const deckCands = buildCandidates(ctx, "deckable_card");
      const ampDesc = describeSubAffix({ id: "amplify", rank: "A" });
      const expDesc = describeSubAffix({ id: "expand", rank: "A" });
      const wanDesc = describeSubAffix({ id: "wander", rank: "A" });
      return {
        narration: "溪畔的古老石碑亮起三道星纹。挑一道刻进你的卡牌，为它添上新能力。",
        choices: [
          {
            id: "inscribe_amplify",
            label: "铭刻【增幅 A】",
            sublabel: "所选卡产金收益提高 10%",
            disclosedAffix: ampDesc || null,
            costs: [],
            rewards: [],
            chance: null,
            continues: true,
            enabled: deckCands.length > 0,
            reason: deckCands.length > 0 ? null : "暂无可铭刻的秘宝卡",
            recommended: false,
            targetMode: "deckable_card",
            targetPrompt: "想把【增幅 A】铭刻在哪张卡上？",
            targetCandidates: deckCands,
          },
          {
            id: "inscribe_expand",
            label: "铭刻【扩容 A】",
            sublabel: "所选卡占用缩为半页，升至 S 阶不占页",
            disclosedAffix: expDesc || null,
            costs: [],
            rewards: [],
            chance: null,
            continues: true,
            enabled: deckCands.length > 0,
            reason: deckCands.length > 0 ? null : "暂无可铭刻的秘宝卡",
            recommended: false,
            targetMode: "deckable_card",
            targetPrompt: "想把【扩容 A】铭刻在哪张卡上？",
            targetCandidates: deckCands,
          },
          {
            id: "inscribe_wander",
            label: "铭刻【旅运 A】",
            sublabel: "每次发动额外推进 5 格热气球旅途",
            disclosedAffix: wanDesc || null,
            costs: [],
            rewards: [],
            chance: null,
            continues: true,
            enabled: deckCands.length > 0,
            reason: deckCands.length > 0 ? null : "暂无可铭刻的秘宝卡",
            recommended: false,
            targetMode: "deckable_card",
            targetPrompt: "想把【旅运 A】铭刻在哪张卡上？",
            targetCandidates: deckCands,
          },
        ],
      };
    },
    resolveChoice(state, choiceId, targetCardId, ctx, delta) {
      if (state.node === "fuse_upgrade") {
        const tid = state.chosenTargetCardId || resolveTargetCard(ctx, "deckable_card");
        const flagAffix = state.flags.find((f) => f.startsWith("affix:"));
        const chosenId = (flagAffix ? flagAffix.slice(6) : "amplify") as SubAffixId;
        if (choiceId === "fuse_to_s" && tid) {
          delta.coins -= 10;
          const res = applyGrantAffix(ctx, delta, tid, { forcedAffix: { id: chosenId, rank: "S" } });
          delta.text = res
            ? `同源星辉交汇融合！「${res.cardName}」的词条成功合成升阶为【${res.affix.short}】（${res.affix.text}）！以后拆包或奇遇再逢同名念纹，还能一路合到顶级 SS！`
            : "星辉融合成功，词条跃升至 S 阶！";
          return { won: true, stamp: "S 阶合成", nextNode: null };
        }
        delta.coins += 20;
        delta.text = `你稳稳收起刚铭刻好词条的「${tid ? cardName(tid) : "秘宝"}」，又拾起碑旁 20 金币盘缠——回玛莎多拉继续拆新卡包吧！`;
        return { won: true, stamp: "满载启程", nextNode: null };
      }

      const affixId: SubAffixId =
        choiceId === "inscribe_expand"
          ? "expand"
          : choiceId === "inscribe_wander"
            ? "wander"
            : "amplify";
      const tid = resolveTargetCard(ctx, "deckable_card", targetCardId);
      state.chosenTargetCardId = tid;
      state.flags = [...state.flags.filter((f) => !f.startsWith("affix:")), `affix:${affixId}`];
      const res = tid ? applyGrantAffix(ctx, delta, tid, { forcedAffix: { id: affixId, rank: "A" } }) : null;
      delta.text = res
        ? `星光纹路映入卡面！「${res.cardName}」成功铭刻首个副词条【${res.affix.short}】（${res.affix.text}）！石碑深处正泛起更耀眼的同源共鸣……`
        : "星光纹路已铭刻在秘宝卡上……";
      return { won: true, stamp: "初铭词条", nextNode: "fuse_upgrade" };
    },
};

const DYNAMIC_EVENTS: readonly JourneyEventMeta[] = [
  /* 1. 神隐之洞 · 两幕贪婪 */
  {
    id: "hollow_echo",
    title: "神隐之洞的星旋回声",
    subtitle: "巨树深处 · 星旋树洞",
    tier: "common",
    nature: "fortune",
    mood: "mystic",
    cardId: "005",
    useParallax: false,
    steps: 2,
    weight: () => 14,
    pickFeatured: pickRandomBookCard,
    renderNode(state, ctx) {
      const markBest = hasActiveCard(ctx, "011");
      if (state.node === "core") {
        const tid = state.chosenTargetCardId || state.featuredCardId || "022";
        const hasRope = state.flags.includes("rope");
        return {
          narration: `刚浮现的纹路在树洞深处的星旋中嗡嗡作响！「${cardName(tid)}」卡面溢出一圈虹光，洞底深处似乎还有更耀眼的星核在呼应。`,
          choices: [
            {
              id: "keep_affix",
              label: "见好就收，趁星旋平稳时抽手离开",
              costs: [],
              rewards: [],
              chance: null,
              continues: false,
              enabled: true,
              reason: null,
              recommended: markBest && !hasRope,
            },
            {
              id: "push_core",
              label: hasRope ? "拉紧腕间的「再来」光绳，径直触碰洞底星核" : "压下心跳，再探深一寸去碰那枚星核",
              costs: [],
              rewards: [],
              chance: null,
              continues: false,
              enabled: true,
              reason: null,
              recommended: markBest && hasRope,
            },
          ],
        };
      }

      const deckCands = buildCandidates(ctx, "deckable_card");
      const growthCands = buildCandidates(ctx, "growth_card");
      const hasReturnSpell = spellCopiesLeft(ctx, "1009") > 0;
      const choices: JourneyChoiceView[] = [
        {
          id: "reach_deep",
          label: "屏息将一张卡牌探入星旋深处",
          costs: [],
          rewards: [],
          chance: null,
          continues: true,
          enabled: deckCands.length > 0,
          reason: deckCands.length > 0 ? null : "暂无可用卡牌",
          recommended: markBest && !hasReturnSpell,
          targetMode: "deckable_card",
          targetPrompt: "你要将哪张卡牌探入星旋深处？",
          targetCandidates: deckCands,
        },
      ];
      if (hasReturnSpell && deckCands.length > 0) {
        choices.push({
          id: "rope_dive",
          label: "先在腕间拴一道「再来」光绳，再把卡牌探进洞底",
          costs: [{ kind: "spell", spellId: "1009" }],
          rewards: [],
          chance: null,
          continues: true,
          enabled: true,
          reason: null,
          recommended: markBest,
          targetMode: "deckable_card",
          targetPrompt: "你要把哪张卡牌连同光绳一起探入树洞？",
          targetCandidates: deckCands,
        });
      }
      choices.push({
        id: "probe_mouth",
        label: "不冒险深入，只在洞口接几捧飘散的星尘",
        costs: [],
        rewards: [],
        chance: null,
        continues: false,
        enabled: growthCands.length > 0,
        reason: growthCands.length > 0 ? null : "所有成长卡均已满级",
        recommended: false,
        targetMode: "growth_card",
        targetPrompt: "你要让哪张卡承接洞口星尘？",
        targetCandidates: growthCands,
      });
      return {
        narration: "幽暗的巨树洞底缓缓旋转着点点星光。越往深处探去，扑面而来的念力涡流越惊人。",
        choices: rotateChoicesBySeed(choices, state.seed),
      };
    },
    resolveChoice(state, choiceId, targetCardId, ctx, delta) {
      if (choiceId === "alexandrite_burst") return resolveAlexandriteChoice(targetCardId, ctx, delta);
      if (state.node === "core") {
        const tid = state.chosenTargetCardId || resolveTargetCard(ctx, "deckable_card");
        if (choiceId === "keep_affix") {
          const coins = scaleRewardCoins(14, ctx);
          delta.coins += coins;
          delta.text = `你稳稳抽回手腕，把刚刚觉醒的词条与洞口散落的 ${coins} 金币一并收入囊中。`;
          return { won: true, stamp: "满载而归", nextNode: null };
        }
        const hasRope = state.flags.includes("rope");
        const pct = hasRope ? 0.85 : 0.58;
        if (ctx.random() < pct) {
          const res = tid ? applyUpgradeAffix(ctx, delta, tid, 1) : null;
          delta.text = res
            ? `${hasRope ? "「再来」光绳稳稳锚住身形，" : ""}洞底星核迸发耀眼金辉！「${res.cardName}」的【${res.affix.name}】一举晋升至 ${res.affix.rank} 阶！`
            : "星核共鸣成功！";
          return { won: true, stamp: res?.affix.rank === "SS" ? "SS 觉醒" : "星核升阶", nextNode: null };
        }
        if (hasRope) {
          delta.text = "星旋猛然收缩，腕间的「再来」光绳抢先一步把你拉回洞口——刚刚觉醒的词条与钱袋完好无损！";
          return { won: false, stamp: "安全拉回", nextNode: null };
        }
        if (hasActiveCard(ctx, "073") || ctx.mods?.hasDarkJade) {
          const windfall = scaleRewardCoins(30, ctx);
          delta.coins += windfall;
          delta.text = `树洞气流骤然反扑，怀中的「黑暗翡翠」幽光一闪将反噬化作横财，震落 ${windfall} 金币！`;
          return { won: true, stamp: "厄运转嫁", nextNode: null };
        }
        const lost = Math.min(ctx.coins, 15);
        delta.coins -= lost;
        delta.text = `指尖被星流弹开，仓促退身时震落 ${lost} 金币——幸好刚觉醒的词条完好保留。`;
        return { won: false, stamp: "星流反噬", nextNode: null };
      }

      if (choiceId === "probe_mouth") {
        const tid = resolveTargetCard(ctx, "growth_card", targetCardId);
        if (tid) {
          applyCardExp(ctx, delta, tid, 5);
          delta.text = `柔和的星尘洒在卡面上，「${cardName(tid)}」获得了经验！`;
        } else {
          const coins = scaleRewardCoins(48, ctx);
          delta.coins += coins;
          delta.text = `柔和的星尘在掌心凝成 ${coins} 金币！`;
        }
        return { won: true, stamp: "星尘灌注", nextNode: null };
      }

      const tid = resolveTargetCard(ctx, "deckable_card", targetCardId);
      state.chosenTargetCardId = tid;
      if (choiceId === "rope_dive") {
        consumeSpellCopy(ctx, "1009");
        state.flags.push("rope");
        const res = tid ? applyGrantAffix(ctx, delta, tid, { minRank: "S" }) : null;
        delta.text = res
          ? `「再来」的光绳替你稳住重心，你顺利探入星旋中层——「${res.cardName}」觉醒了【${res.affix.short}】！洞底星核仍在轻轻脉动……`
          : "你稳步深入树洞深处。";
        return { won: true, stamp: "深入星旋", nextNode: "core" };
      }

      const res = tid ? applyGrantAffix(ctx, delta, tid) : null;
      delta.text = res
        ? `星光缠绕卡面，「${res.cardName}」觉醒了【${res.affix.short}】！此刻洞底星核传来了更强烈的共鸣……`
        : "星光在树洞深处闪耀。";
      return { won: true, stamp: "词条初醒", nextNode: "core" };
    },
  },

  /* 2. 疯狂博士午夜义诊 */
  {
    id: "crazy_doctor_clinic",
    title: "疯狂博士的午夜义诊",
    subtitle: "玛莎多拉暗巷 · 午夜诊所",
    tier: "common",
    nature: "fortune",
    mood: "mystic",
    cardId: "072",
    steps: 2,
    weight: () => 15,
    pickFeatured: pickRandomBookCard,
    renderNode(state, ctx) {
      if (state.node === "pick_affix") {
        return makePickTwoNode(state, "手术灯缓缓熄灭，疯狂博士推来两份扫描报告——");
      }
      const markBest = hasActiveCard(ctx, "011");
      const upgCands = buildCandidates(ctx, "upgradable_affix");
      const deckCands = buildCandidates(ctx, "deckable_card");
      const hasPaladin = hasActiveCard(ctx, "084");
      const hasPurify = spellCopiesLeft(ctx, "1034") > 0;
      const spareCount = totalSpareDuplicateCount(ctx, false);
      const featured = state.featuredCardId ? `「${cardName(state.featuredCardId)}」` : "你怀里的集卡书";

      const choices: JourneyChoiceView[] = [];
      if ((hasPaladin || hasPurify) && (upgCands.length > 0 || deckCands.length > 0)) {
        choices.push({
          id: "overclock_safe",
          label: hasPaladin ? "按住胸前的圣骑士首饰，让博士放手改造" : "先施放「净化」稳住仪器，再交出卡牌",
          costs: hasPaladin ? [] : [{ kind: "spell", spellId: "1034" }],
          rewards: [],
          chance: null,
          continues: false,
          enabled: true,
          reason: null,
          recommended: markBest,
          targetMode: upgCands.length > 0 ? "upgradable_affix" : "deckable_card",
          targetPrompt: "你要把哪张卡交给疯狂博士？",
          targetCandidates: upgCands.length > 0 ? upgCands : deckCands,
        });
      } else {
        choices.push({
          id: "overclock_risk",
          label: "答应免费义诊，把一张卡推上操作台",
          costs: [],
          rewards: [],
          chance: null,
          continues: false,
          enabled: deckCands.length > 0,
          reason: deckCands.length > 0 ? null : "暂无可用卡牌",
          recommended: markBest,
          targetMode: upgCands.length > 0 ? "upgradable_affix" : "deckable_card",
          targetPrompt: "你要把哪张卡推上操作台？",
          targetCandidates: upgCands.length > 0 ? upgCands : deckCands,
        });
      }

      choices.push({
        id: "reforge_pick2",
        label: "请他启动一旁的精密扫描仪仔细解析",
        costs: [{ kind: "coins", amount: 20 }],
        rewards: [],
        chance: null,
        continues: true,
        enabled: ctx.coins >= 20 && deckCands.length > 0,
        reason: ctx.coins < 20 ? "金币不足（需要 20）" : null,
        recommended: false,
        targetMode: "deckable_card",
        targetPrompt: "你要把哪张卡放进精密扫描仪？",
        targetCandidates: deckCands,
      });

      choices.push({
        id: "sample_trade",
        label: "递出 2 张多余重复卡给他当研究样本",
        costs: [{ kind: "dupCost", amount: 2, label: "多余重复卡 ×2" }],
        rewards: [],
        chance: null,
        continues: false,
        enabled: spareCount >= 2 && deckCands.length > 0,
        reason: spareCount < 2 ? `多余重复卡不足（当前 ${spareCount}/2）` : null,
        recommended: false,
        targetMode: "deckable_card",
        targetPrompt: "博士收下样本后，你想让他强化哪张卡？",
        targetCandidates: deckCands,
      });

      return {
        narration: `手术台的霓虹管滋滋作响，白大褂怪医盯着${featured}搓起双手：「深夜免挂号费！把一张卡放上操作台，看看我能逼出它多少潜能？」`,
        choices: rotateChoicesBySeed(choices, state.seed),
      };
    },
    resolveChoice(state, choiceId, targetCardId, ctx, delta) {
      if (choiceId === "alexandrite_burst") return resolveAlexandriteChoice(targetCardId, ctx, delta);
      if (state.node === "pick_affix") return resolvePickTwoChoice(state, choiceId, ctx, delta);

      const upgCands = buildCandidates(ctx, "upgradable_affix");
      if (choiceId === "overclock_safe") {
        const usedPaladin = hasActiveCard(ctx, "084");
        if (!usedPaladin) consumeSpellCopy(ctx, "1034");
        const tid = resolveTargetCard(ctx, upgCands.length > 0 ? "upgradable_affix" : "deckable_card", targetCardId);
        const res = tid ? applyUpgradeAffix(ctx, delta, tid, 1) : null;
        delta.text = res
          ? usedPaladin
            ? `电弧骤然失控，但胸前的「圣骑士的首饰」亮起淡金护幕稳住了电压！「${res.cardName}」的【${res.affix.name}】顺势冲破上限，永久跃升至 ${res.affix.rank} 阶！`
            : `「净化」光环将机器的暴走杂波一扫而空，手术全程平稳落定——「${res.cardName}」的【${res.affix.name}】永久跃升至 ${res.affix.rank} 阶！`
          : "改造顺利完成！";
        return { won: true, stamp: res?.affix.rank === "SS" ? "SS 超频" : "完美升阶", nextNode: null };
      }

      if (choiceId === "overclock_risk") {
        const tid = resolveTargetCard(ctx, upgCands.length > 0 ? "upgradable_affix" : "deckable_card", targetCardId);
        const success = ctx.random() < 0.68;
        if (success && tid) {
          const res = upgCands.length > 0
            ? applyUpgradeAffix(ctx, delta, tid, 1)
            : applyGrantAffix(ctx, delta, tid, { highTierOnly: true });
          delta.text = res
            ? `高压电弧轰然闪过——博士惊呼手术大成功！「${res.cardName}」借势突破，获得【${res.affix.short}】（${res.affix.text}）！`
            : "手术大成功！";
          return { won: true, stamp: res?.affix.rank === "SS" ? "SS 突破" : "超频成功", nextNode: null };
        }
        const compCoins = scaleRewardCoins(18, ctx);
        delta.coins += compCoins;
        delta.text = `机器噗嗤冒出一团紫烟！博士讪笑着递上 ${compCoins} 金币作为赔礼。`;
        return { won: false, stamp: "手术冒烟", nextNode: null };
      }

      if (choiceId === "reforge_pick2") {
        delta.coins -= 20;
        const tid = resolveTargetCard(ctx, "deckable_card", targetCardId);
        state.chosenTargetCardId = tid;
        state.pendingAffixChoices = tid ? rollPickTwoAffixes(ctx, tid, false) : [];
        delta.text = `精细扫描仪嗡鸣启动，很快在「${tid ? cardName(tid) : "卡牌"}」上解析出两条截然不同的潜藏词条……`;
        return { won: true, stamp: "扫描完成", nextNode: "pick_affix" };
      }

      // sample_trade
      const spent = spendSpareDuplicates(ctx, delta, 2, false);
      const tid = resolveTargetCard(ctx, "deckable_card", targetCardId);
      const res = tid ? applyGrantAffix(ctx, delta, tid, { minRank: "S" }) : null;
      delta.text = `博士满意地收下研究样本（${spent.join("、")}），反手用珍藏刻刀为「${res?.cardName || "卡牌"}」烙印上【${res?.affix.short || "S 词条"}】！`;
      return { won: true, stamp: "样本炼成", nextNode: null };
    },
  },

  /* 3. 黄金辞典残页 */
  {
    id: "golden_codex_rubbing",
    title: "黄金辞典的残页拓印",
    subtitle: "旧书长廊 · 金箔残页",
    tier: "legendary",
    nature: "fortune",
    mood: "gold",
    cardId: "012",
    useParallax: false,
    steps: 1,
    weight: () => 8,
    pickFeatured: pickRandomBookCard,
    renderNode(state, ctx) {
      const markBest = hasActiveCard(ctx, "011");
      const deckCands = buildCandidates(ctx, "deckable_card");
      const hasCopySpell = spellCopiesLeft(ctx, "1011") > 0;
      const copyOffer = state.copyOffer || findStrongestCopyableAffix(ctx);
      const offerDesc = copyOffer ? describeSubAffix(copyOffer.affix) : null;

      const choices: JourneyChoiceView[] = [];
      if (hasCopySpell && copyOffer && offerDesc && deckCands.length > 0) {
        choices.push({
          id: "copy_affix",
          label: `念出「复制」，将「${cardName(copyOffer.sourceCardId)}」的【${offerDesc.short}】映照到另一张卡上`,
          sublabel: offerDesc.detail || offerDesc.text || "",
          disclosedAffix: offerDesc,
          costs: [{ kind: "spell", spellId: "1011" }],
          rewards: [],
          chance: null,
          continues: false,
          enabled: true,
          reason: null,
          recommended: markBest,
          targetMode: "deckable_card",
          targetPrompt: `你要让哪张卡牌承接【${offerDesc.short}】？`,
          targetCandidates: deckCands,
        });
      }

      choices.push({
        id: "gilded_inscribe",
        label: "请摊前老学者蘸取星辉金粉亲笔落印",
        costs: [{ kind: "coins", amount: 35 }],
        rewards: [],
        chance: null,
        continues: false,
        enabled: ctx.coins >= 35 && deckCands.length > 0,
        reason: ctx.coins < 35 ? "金币不足（需要 35）" : null,
        recommended: markBest && !(hasCopySpell && copyOffer && offerDesc),
        targetMode: "deckable_card",
        targetPrompt: "你要把哪张卡牌交给老学者落印？",
        targetCandidates: deckCands,
      });

      choices.push({
        id: "read_pages",
        label: "不花钱，静静将古猎人手记逐行抄入书册",
        costs: [],
        rewards: [],
        chance: null,
        continues: false,
        enabled: true,
        reason: null,
        recommended: false,
      });

      return {
        narration: "旧书摊的星盘吊灯下飘落一页温热的金箔残页，墨痕间隐隐流动着古猎人传承念力纹路的秘法。",
        choices: rotateChoicesBySeed(choices, state.seed),
      };
    },
    resolveChoice(state, choiceId, targetCardId, ctx, delta) {
      if (choiceId === "alexandrite_burst") return resolveAlexandriteChoice(targetCardId, ctx, delta);
      if (choiceId === "copy_affix") {
        consumeSpellCopy(ctx, "1011");
        const offer = state.copyOffer || findStrongestCopyableAffix(ctx);
        const tid = resolveTargetCard(ctx, "deckable_card", targetCardId);
        const res = tid && offer ? applyGrantAffix(ctx, delta, tid, { forcedAffix: offer.affix }) : null;
        delta.text = res
          ? `「复制」咒语点亮了整页金箔，原卡毫发无损——「${res.cardName}」成功拓印承接了【${res.affix.short}】！`
          : "拓印完成！";
        return { won: true, stamp: "金箔拓印", nextNode: null };
      }
      if (choiceId === "gilded_inscribe") {
        delta.coins -= 35;
        const tid = resolveTargetCard(ctx, "deckable_card", targetCardId);
        const isSS = ctx.random() < 0.25;
        const res = tid ? applyGrantAffix(ctx, delta, tid, { forcedRank: isSS ? "SS" : "S" }) : null;
        delta.text = res
          ? `老学者蘸取星辉金粉一气呵成——「${res.cardName}」永久铭刻【${res.affix.short}】（${res.affix.text}）！`
          : "铭刻完成！";
        return { won: true, stamp: isSS ? "SS 降临" : "金箔 S 阶", nextNode: null };
      }
      const n = applyAllDeckExp(ctx, delta, 3);
      if (n > 0) {
        delta.text = `你细细抄录了古猎人手记：Book! 共 ${n} 张出战成长卡同步精进！`;
      } else {
        const coins = scaleRewardCoins(56, ctx);
        delta.coins += coins;
        delta.text = `你细细抄录了古猎人手记，老学者赞赏地赠你 ${coins} 金币！`;
      }
      return { won: true, stamp: "手记大成", nextNode: null };
    },
  },

  /* 4. 传说神域 · 大天使的微光垂青 */
  {
    id: "angel_grace",
    title: "大天使的微光垂青",
    subtitle: "云海之上 · 翡翠圣光",
    tier: "legendary",
    nature: "fortune",
    mood: "sanctuary",
    cardId: "017",
    useParallax: false,
    steps: 1,
    weight: (ctx) => (hasActiveCard(ctx, "010") ? 11 : 6),
    pickFeatured: pickRandomBookCard,
    renderNode(_state, ctx) {
      const markBest = hasActiveCard(ctx, "011");
      const altAllowed = canOfferAltAwakening(ctx);
      const normalCands = altAllowed ? buildCandidates(ctx, "normal_only") : [];
      const deckCands = buildCandidates(ctx, "deckable_card");
      const upgCands = buildCandidates(ctx, "upgradable_affix");

      const choices: JourneyChoiceView[] = [];
      if (altAllowed && normalCands.length > 0) {
        choices.push({
          id: "awaken_alt",
          label: "举起一张普通卡牌，祈请云间圣光重塑其形",
          costs: [],
          rewards: [],
          chance: null,
          continues: false,
          enabled: true,
          reason: null,
          recommended: markBest,
          targetMode: "normal_only",
          targetPrompt: "你要向云间圣光举起哪张普通卡牌？",
          targetCandidates: normalCands,
        });
      }

      choices.push({
        id: "ss_blessing",
        label: "摊开集卡书页，请大天使在卡面留下一道羽痕",
        costs: [],
        rewards: [],
        chance: null,
        continues: false,
        enabled: deckCands.length > 0,
        reason: deckCands.length > 0 ? null : "暂无可用卡牌",
        recommended: markBest && !(altAllowed && normalCands.length > 0),
        targetMode: upgCands.length > 0 ? "upgradable_affix" : "deckable_card",
        targetPrompt: "你要请大天使轻触哪张卡牌？",
        targetCandidates: deckCands,
      });

      choices.push({
        id: "heal_world",
        label: "合上书册深吸一口愈息，任圣光流遍整座工作台",
        costs: [],
        rewards: [],
        chance: null,
        continues: false,
        enabled: true,
        reason: null,
        recommended: false,
      });

      return {
        narration: "云层裂开一道翡翠光柱，大天使的虚影停在你展开的集卡书上方，轻轻吹出一口温润愈息——这份神域恩典只停留片刻。",
        choices: rotateChoicesBySeed(choices, _state.seed),
      };
    },
    resolveChoice(_state, choiceId, targetCardId, ctx, delta) {
      if (choiceId === "awaken_alt") {
        const tid = resolveTargetCard(ctx, "normal_only", targetCardId);
        if (tid && applyGrantAltArt(ctx, delta, tid)) {
          delta.text = `圣光漫过纸页！「${cardName(tid)}」在翡翠微光中蜕变为流光溢彩的全幅异画！`;
          return { won: true, stamp: "全幅点化", nextNode: null };
        }
      }
      if (choiceId === "ss_blessing") {
        const tid = resolveTargetCard(ctx, "deckable_card", targetCardId);
        const res = tid ? applyGrantAffix(ctx, delta, tid, { forcedRank: "SS" }) : null;
        delta.text = res
          ? `大天使羽翼拂过卡面，「${res.cardName}」竟直接镌刻了至高满阶【${res.affix.short}】（${res.affix.text}）！`
          : "圣光落满书页！";
        return { won: true, stamp: "SS 神域赐福", nextNode: null };
      }
      applyShortenSanctuariesAndCooldowns(ctx, delta, 8, true);
      delta.text = "温润愈息流遍你的整座工作台：所有短冷却即刻清零，圣殿与回收屋一口气快进 8 小时！";
      return { won: true, stamp: "圣光回春", nextNode: null };
    },
  },

  /* 5. 千年凤蝶月下撒粉 */
  {
    id: "phoenix_moth_dust",
    title: "千年凤蝶的月下撒粉",
    subtitle: "林间月色 · 流金奇兽",
    tier: "common",
    nature: "fortune",
    mood: "mystic",
    cardId: "054",
    steps: 1,
    weight: () => 16,
    pickFeatured: pickRandomBookCard,
    renderNode(state, ctx) {
      const markBest = hasActiveCard(ctx, "011");
      const deckCands = buildCandidates(ctx, "deckable_card");
      const eggs = countIncubatingEggs(ctx);
      const choices: JourneyChoiceView[] = [
        {
          id: "dust_card",
          label: "摊开一张卡牌，任流金鳞粉飘落卡面",
          costs: [],
          rewards: [],
          chance: null,
          continues: false,
          enabled: deckCands.length > 0,
          reason: deckCands.length > 0 ? null : "暂无可用卡牌",
          recommended: markBest,
          targetMode: "deckable_card",
          targetPrompt: "你要摊开哪张卡牌承接鳞粉？",
          targetCandidates: deckCands,
        },
        {
          id: "dust_eggs_spring",
          label: eggs > 0 ? "捧起温热鳞粉，带回去照料随身奇蛋" : "细细收拢流金鳞粉，带回美肌温泉",
          costs: [],
          rewards: [],
          chance: null,
          continues: false,
          enabled: true,
          reason: null,
          recommended: false,
        },
        {
          id: "dust_pack",
          label: "将星砂般的鳞粉封进香囊，留待下次拆包",
          costs: [],
          rewards: [],
          chance: null,
          continues: false,
          enabled: true,
          reason: null,
          recommended: false,
        },
      ];
      return {
        narration: "一只尾翼流金的千年凤蝶落在你掌心的集卡书脊上，振翅间飘下细密如星砂的念力鳞粉。",
        choices: rotateChoicesBySeed(maybeSwapAlexandriteChoice(choices, state, ctx), state.seed),
      };
    },
    resolveChoice(_state, choiceId, targetCardId, ctx, delta) {
      if (choiceId === "alexandrite_burst") return resolveAlexandriteChoice(targetCardId, ctx, delta);
      if (choiceId === "dust_card") {
        const tid = resolveTargetCard(ctx, "deckable_card", targetCardId);
        const r = ctx.random();
        const forcedRank: SubAffixRank = r < 0.1 ? "SS" : r < 0.45 ? "S" : "A";
        const res = tid ? applyGrantAffix(ctx, delta, tid, { forcedRank }) : null;
        delta.text = res
          ? `流金鳞粉渗入墨线，「${res.cardName}」在月色下觉醒了【${res.affix.short}】（${res.affix.text}）！`
          : "鳞粉轻轻融入书页。";
        return { won: true, stamp: forcedRank === "SS" ? "凤蝶 SS 奇光" : "鳞粉觉醒", nextNode: null };
      }
      if (choiceId === "dust_eggs_spring") {
        const boosted = applyEggBoost(ctx, delta, 7);
        if (boosted > 0) {
          delta.text = "随身奇蛋在温润鳞粉中轻轻晃动，孵化进度大幅推进！";
        } else {
          applyAltMeterBoost(ctx, delta, 65);
          delta.text = "流金鳞粉融入泉水，美肌温泉热气骤升 +65！";
        }
        return { won: true, stamp: "温养蓄能", nextNode: null };
      }
      applyExtraPackCard(ctx, delta, 2, "千年凤蝶鳞粉");
      delta.text = "你将满囊流金鳞粉封入香囊：下次在商店拆包时必多开 +2 张卡！";
      return { won: true, stamp: "双倍多开", nextNode: null };
    },
  },

  /* 6. 多利亚斯命运骰台 */
  {
    id: "dorias_triple_dice",
    title: "多利亚斯命运骰台",
    subtitle: "",
    tier: "rare",
    nature: "fortune",
    mood: "casino",
    cardId: "025",
    steps: 3,
    weight: (ctx) => {
      if (!ctx.bookState.islandMap?.unlocked) return 0;
      const discovered = Boolean(ctx.bookState.islandMap?.unlockedSites?.includes("dorias_casino"));
      if (discovered) return 0;
      const uniqueOwned = ctx.facts?.uniqueOwned ?? ctx.owned.size;
      const unlocked = Array.isArray(ctx.bookState.unlockedPacks) && ctx.bookState.unlockedPacks.includes("dorias");
      if (!unlocked && uniqueOwned < DORIAS_CASINO_UNLOCK_CARDS && int(ctx.bookState.stats?.eventsDone) < 2) return 0;
      // Early-game one-time unlock for the permanent map casino before #025 drops in mid-game.
      return 18;
    },
    renderNode(state, ctx) {
      const markBest = hasActiveCard(ctx, "011");
      const hasPaladin = hasActiveCard(ctx, "084");
      const deckCands = buildCandidates(ctx, "deckable_card");
      const upgCands = buildCandidates(ctx, "upgradable_affix");

      if (state.node === "roll2") {
        return {
          narration: "第一掷稳稳停在「大吉」！桌面筹码叮当翻高，庄家含笑把黑曜石骰子推回你面前：「现在收手离桌，还是押上筹码再掷第二骰？」",
          choices: [
            {
              id: "cash_1",
              label: "见好就收，兑现桌面筹码离场",
              costs: [],
              rewards: [],
              chance: null,
              continues: false,
              enabled: true,
              reason: null,
              recommended: false,
            },
            {
              id: "roll_2",
              label: "推回筹码，再掷第二骰",
              costs: [],
              rewards: [],
              chance: null,
              continues: true,
              enabled: true,
              reason: null,
              recommended: markBest,
            },
          ],
        };
      }

      if (state.node === "roll3") {
        return {
          narration: "二连「大吉」！暗室灯火骤然转为绯金，四周猎人屏住呼吸。庄家收起笑容：「带走眼前这份厚礼，还是孤注一掷挑战最后这第三骰？」",
          choices: [
            {
              id: "cash_2",
              label: "就此收手，兑现二连胜厚礼",
              costs: [],
              rewards: [],
              chance: null,
              continues: false,
              enabled: deckCands.length > 0,
              reason: null,
              recommended: false,
              targetMode: upgCands.length > 0 ? "upgradable_affix" : "deckable_card",
              targetPrompt: "你要让哪张卡承接二连胜奖赏？",
              targetCandidates: upgCands.length > 0 ? upgCands : deckCands,
            },
            {
              id: "roll_3",
              label: "孤注一掷，掷出终极第三骰！",
              costs: [],
              rewards: [],
              chance: null,
              continues: false,
              enabled: deckCands.length > 0,
              reason: null,
              recommended: markBest,
              targetMode: "deckable_card",
              targetPrompt: "若终极一掷成真，你想将大奖倾注在哪张卡上？",
              targetCandidates: deckCands,
            },
          ],
        };
      }

      const choices: JourneyChoiceView[] = [];
      if (hasPaladin) {
        choices.push({
          id: "paladin_roll1",
          label: "轻触胸前的圣骑士首饰，空手拿起骰子先掷一局",
          costs: [],
          rewards: [],
          chance: null,
          continues: true,
          enabled: true,
          reason: null,
          recommended: markBest,
        });
      } else {
        choices.push({
          id: "roll_1",
          label: "坐上绿绒赌桌，押注掷出第一骰",
          costs: [{ kind: "coins", amount: 15 }],
          rewards: [],
          chance: null,
          continues: true,
          enabled: ctx.coins >= 15,
          reason: ctx.coins < 15 ? "金币不足（需要 15）" : null,
          recommended: markBest,
        });
      }
      choices.push({
        id: "leave_table",
        label: "冷眼旁观片刻，转身离开暗室",
        costs: [],
        rewards: [],
        chance: null,
        continues: false,
        enabled: true,
        reason: null,
        recommended: false,
      });
      return {
        narration: "悬赏都市多利亚斯的绿绒赌台上，黑曜石二十面骰泛着冷光——十九面大吉，一面大凶。庄家敲了敲桌沿：「连掷越深，彩头越惊人，敢不敢上桌？」",
        choices,
      };
    },
    resolveChoice(state, choiceId, targetCardId, ctx, delta) {
      if (state.node === "roll1") {
        if (choiceId === "leave_table") {
          const coins = scaleRewardCoins(12, ctx);
          delta.coins += coins;
          delta.text = `你冷静转身离桌，在暗室门边拾起他人遗落的 ${coins} 金币。`;
          return { won: true, stamp: "冷静离场", nextNode: null };
        }
        if (choiceId === "paladin_roll1") {
          delta.text = "胸前的「圣骑士的首饰」微光一闪，黑曜石骰子竟免押金稳稳停在「大吉」！庄家脸色微变，只得邀你继续。";
          return { won: true, stamp: "大吉", nextNode: "roll2" };
        }
        delta.coins -= 15;
        if (ctx.random() < 0.9) {
          delta.text = "清脆一响——「大吉」！桌面筹码瞬间翻高，庄家示意还能继续押上。";
          return { won: true, stamp: "大吉", nextNode: "roll2" };
        }
        if (hasActiveCard(ctx, "073") || ctx.mods?.hasDarkJade) {
          const windfall = scaleRewardCoins(38, ctx);
          delta.coins += windfall;
          delta.text = `暗红「大凶」落下瞬间，怀中的「黑暗翡翠」将厄运转嫁给了庄家，反倒为你赢回 ${windfall} 金币！`;
          return { won: true, stamp: "厄运转嫁", nextNode: null };
        }
        delta.text = "咔哒——竟翻出了那唯一的「大凶」！15 金币押注被庄家笑着收走。";
        return { won: false, stamp: "大凶", nextNode: null };
      }

      if (state.node === "roll2") {
        if (choiceId === "cash_1") {
          const coins = scaleRewardCoins(40, ctx);
          delta.coins += coins;
          delta.text = `你爽快收手，揣着翻倍赢来的 ${coins} 金币大步走出暗室。`;
          return { won: true, stamp: "见好就收", nextNode: null };
        }
        if (ctx.random() < 0.8) {
          delta.text = "又是「大吉」！彩头从金币一举升格为珍稀词条厚礼，全场都在等你决定是否掷第三骰！";
          return { won: true, stamp: "二连大吉", nextNode: "roll3" };
        }
        if (hasActiveCard(ctx, "073") || ctx.mods?.hasDarkJade) {
          const windfall = scaleRewardCoins(32, ctx);
          delta.coins += windfall;
          delta.text = `第二骰翻出大凶！怀中的「黑暗翡翠」幽光一闪化解灾祸，反赚 ${windfall} 金币！`;
          return { won: true, stamp: "厄运转嫁", nextNode: null };
        }
        delta.text = "第二骰停在暗红「大凶」，桌面筹码瞬间归零。";
        return { won: false, stamp: "大凶吐回", nextNode: null };
      }

      // roll3
      const upgCands = buildCandidates(ctx, "upgradable_affix");
      if (choiceId === "cash_2") {
        const tid = resolveTargetCard(ctx, upgCands.length > 0 ? "upgradable_affix" : "deckable_card", targetCardId);
        const res = tid ? applyUpgradeAffix(ctx, delta, tid, 1) : null;
        delta.text = res
          ? `你仿佛听见身后传来双马尾师父「见好就收！」的喝止，果断按住骰盅！「${res.cardName}」的词条永久跃升至【${res.affix.short}】！`
          : "你果断按住骰盅，稳稳收下二连胜厚礼！";
        return { won: true, stamp: "大胜收官", nextNode: null };
      }

      const tid = resolveTargetCard(ctx, "deckable_card", targetCardId);
      if (ctx.random() < 0.65) {
        const res = tid ? applyGrantAffix(ctx, delta, tid, { forcedRank: "SS" }) : null;
        delta.text = res
          ? `三连大吉！全场沸腾！「${res.cardName}」直接觉醒至高满阶【${res.affix.short}】（${res.affix.text}）！`
          : "三连大吉！全场沸腾！";
        return { won: true, stamp: "三连大吉 · SS", nextNode: null };
      }
      if (hasActiveCard(ctx, "084") && tid) {
        const res = applyGrantAffix(ctx, delta, tid, { minRank: "S" });
        delta.text = `终极骰竟落大凶！千钧一发之际，胸前的「圣骑士的首饰」弹飞厄运，硬生生替你保住【${res?.affix.short || "S 词条"}】！`;
        return { won: true, stamp: "圣骑士保底", nextNode: null };
      }
      delta.coins += 10;
      delta.text = "终极第三骰翻出「大凶」，全场叹息——庄家敬你的胆色，递来 10 金币安慰筹码。";
      return { won: false, stamp: "终极失手", nextNode: null };
    },
  },

  /* 7. 黑市真伪三匣 */
  {
    id: "black_market_caskets",
    title: "黑市真伪三匣",
    subtitle: "",
    tier: "common",
    nature: "fortune",
    mood: "casino",
    cardId: "1020",
    steps: 1,
    weight: () => 15,
    renderNode(state, ctx) {
      const markBest = hasActiveCard(ctx, "011");
      const hasSword = hasActiveCard(ctx, "083") || Boolean(ctx.mods?.hasTrueSword);
      const hasSkull = hasActiveCard(ctx, "021");
      const hasSeeThrough = spellCopiesLeft(ctx, "1024") > 0;
      const deckCands = buildCandidates(ctx, "deckable_card");
      const upgCands = buildCandidates(ctx, "upgradable_affix");
      const canExpose = hasSword || hasSkull || hasSeeThrough;

      const choices: JourneyChoiceView[] = [];
      if (canExpose && deckCands.length > 0) {
        const exposeLabel = hasSword
          ? "轻按腰间的真实之剑，伸手按住那只真正的漆匣"
          : hasSkull
            ? "戴上骷髅眼镜扫过三只漆匣，直接掀开真货"
            : "暗中发动「看破」，一把揪出真正的漆匣";
        choices.push({
          id: "expose",
          label: exposeLabel,
          costs: hasSword || hasSkull ? [] : [{ kind: "spell", spellId: "1024" }],
          rewards: [],
          chance: null,
          continues: false,
          enabled: true,
          reason: null,
          recommended: markBest,
          targetMode: upgCands.length > 0 ? "upgradable_affix" : "deckable_card",
          targetPrompt: "你要用真匣里的古卷轴强化哪张卡？",
          targetCandidates: upgCands.length > 0 ? upgCands : deckCands,
        });
      } else {
        choices.push({
          id: "blind_pick",
          label: "付钱凭眼力盲挑一只漆匣",
          costs: [{ kind: "coins", amount: 22 }],
          rewards: [],
          chance: null,
          continues: false,
          enabled: ctx.coins >= 22,
          reason: ctx.coins < 22 ? "金币不足（需要 22）" : null,
          recommended: markBest,
        });
      }

      choices.push(
        {
          id: "buy_decoy",
          label: "反其道而行，专门向摊主收购几件假货",
          costs: [{ kind: "coins", amount: 8 }],
          rewards: [],
          chance: null,
          continues: false,
          enabled: ctx.coins >= 8,
          reason: ctx.coins < 8 ? "金币不足（需要 8）" : null,
          recommended: false,
        },
        {
          id: "watch_and_leave",
          label: "抱臂打量片刻，不掏腰包转身离开",
          costs: [],
          rewards: [],
          chance: null,
          continues: false,
          enabled: true,
          reason: null,
          recommended: false,
        },
      );
      return {
        narration: "昏黄提灯下，蒙面摊主推来三只蒙尘漆匣：「里面藏着好货和古猎人卷轴，至于哪只是我亲手捏的赝品……全凭眼力。」",
        choices,
      };
    },
    resolveChoice(_state, choiceId, targetCardId, ctx, delta) {
      if (choiceId === "alexandrite_burst") return resolveAlexandriteChoice(targetCardId, ctx, delta);
      if (choiceId === "watch_and_leave") {
        const coins = scaleRewardCoins(10, ctx);
        delta.coins += coins;
        delta.text = `你看透了摊主急切的神色，干脆收手离开，顺路在巷口拾得 ${coins} 金币。`;
        return { won: true, stamp: "冷静脱身", nextNode: null };
      }
      if (choiceId === "expose") {
        const usedSword = hasActiveCard(ctx, "083") || Boolean(ctx.mods?.hasTrueSword);
        const usedSkull = !usedSword && hasActiveCard(ctx, "021");
        if (!usedSword && !usedSkull) consumeSpellCopy(ctx, "1024");
        const upgCands = buildCandidates(ctx, "upgradable_affix");
        const tid = resolveTargetCard(ctx, upgCands.length > 0 ? "upgradable_affix" : "deckable_card", targetCardId);
        const res = tid ? applyUpgradeAffix(ctx, delta, tid, 1) : null;
        const toolLead = usedSword
          ? "「真实之剑」出鞘横斩——真匣纹丝不动，两只赝品当场被斩得紫烟现形！"
          : usedSkull
            ? "「骷髅眼镜」瞬间看穿了假匣内里的空壳！"
            : "「看破」光幕扫过，赝品当场现出原形！";
        delta.text = `${toolLead}摊主冷汗直流，赶紧奉上真匣古卷轴${res ? `，令「${res.cardName}」词条永久跃升至【${res.affix.short}】` : ""}！`;
        return { won: true, stamp: "识伪砸场", nextNode: null };
      }
      if (choiceId === "blind_pick") {
        delta.coins -= 22;
        if (ctx.random() < 0.68) {
          const unowned = pickUnownedSlotCard(ctx, ["A", "B", "C"]);
          if (unowned) {
            applyGrantCard(ctx, delta, unowned, "normal");
            delta.text = `好眼力，你一把挑中真匣！匣底静静躺着未收录新卡「${cardName(unowned)}」！`;
          } else {
            const coins = scaleRewardCoins(36, ctx);
            delta.coins += coins;
            delta.text = `好眼力，你一把挑中真匣！匣底稳稳压着 ${coins} 金币！`;
          }
          return { won: true, stamp: "慧眼挑真", nextNode: null };
        }
        applyGrantCard(ctx, delta, "1020", "normal");
        delta.text = "打开匣子冒出一缕紫烟——竟是「1020 赝品」！不过收进背包留着坑偷卡猎人也不赖。";
        return { won: false, stamp: "摸中赝品", nextNode: null };
      }
      delta.coins -= 8;
      applyGrantCard(ctx, delta, "1020", "normal");
      applyGrantCard(ctx, delta, "1020", "normal");
      delta.text = "摊主愣了一下随即大笑，爽快打包了两张「1020 赝品」递给你——留着当对决诱饵正好！";
      return { won: true, stamp: "反钓鱼备货", nextNode: null };
    },
  },

  /* 8. 彩虹钻石的折射工坊 */
  {
    id: "rainbow_prism_forge",
    title: "彩虹钻石的折射工坊",
    subtitle: "宝石阁楼 · 日光棱镜",
    tier: "common",
    nature: "fortune",
    mood: "mystic",
    cardId: "079",
    steps: 2,
    weight: () => 13,
    pickFeatured: pickRandomBookCard,
    renderNode(state, ctx) {
      if (state.node === "pick_affix") {
        return makePickTwoNode(state, "彩虹切面把念力折射成两道流光——");
      }
      const markBest = hasActiveCard(ctx, "011");
      const deckCands = buildCandidates(ctx, "deckable_card");
      const choices: JourneyChoiceView[] = [
        {
          id: "prism_pick2",
          label: "将一张卡牌推到棱镜下方，迎向七彩折射光",
          costs: [],
          rewards: [],
          chance: null,
          continues: true,
          enabled: deckCands.length > 0,
          reason: deckCands.length > 0 ? null : "暂无可用卡牌",
          recommended: markBest,
          targetMode: "deckable_card",
          targetPrompt: "你要把哪张卡牌置于彩虹棱镜下方？",
          targetCandidates: deckCands,
        },
        {
          id: "prism_spring",
          label: "举起琉璃瓶，收拢窗台边逸散的七彩虹光",
          costs: [],
          rewards: [],
          chance: null,
          continues: false,
          enabled: true,
          reason: null,
          recommended: false,
        },
        {
          id: "prism_sell",
          label: "婉拒折射，顺手带走匠人赠予的切面碎钻",
          costs: [],
          rewards: [],
          chance: null,
          continues: false,
          enabled: true,
          reason: null,
          recommended: false,
        },
      ];
      return {
        narration: "宝石匠人将一枚七彩原石架在窗台日光下，折射出的虹光恰好落在了你展开的 Book! 书页上。",
        choices: rotateChoicesBySeed(maybeSwapAlexandriteChoice(choices, state, ctx), state.seed),
      };
    },
    resolveChoice(state, choiceId, targetCardId, ctx, delta) {
      if (choiceId === "alexandrite_burst") return resolveAlexandriteChoice(targetCardId, ctx, delta);
      if (state.node === "pick_affix") return resolvePickTwoChoice(state, choiceId, ctx, delta);
      if (choiceId === "prism_pick2") {
        const tid = resolveTargetCard(ctx, "deckable_card", targetCardId);
        state.chosenTargetCardId = tid;
        state.pendingAffixChoices = tid ? rollPickTwoAffixes(ctx, tid, true) : [];
        delta.text = `七道光束穿过「${tid ? cardName(tid) : "卡牌"}」，在卡面上激发出两条清晰的副词条雏形！`;
        return { won: true, stamp: "虹光折射", nextNode: "pick_affix" };
      }
      if (choiceId === "prism_spring") {
        applyAltMeterBoost(ctx, delta, 80);
        delta.text = "琉璃瓶中的七彩虹光尽数汇入美肌温泉，热气飙升 +80！";
        return { won: true, stamp: "虹光蓄能", nextNode: null };
      }
      const coins = scaleRewardCoins(68, ctx);
      delta.coins += coins;
      delta.text = `匠人笑眯眯地替你将切面碎钻换成了整整 ${coins} 金币！`;
      return { won: true, stamp: "碎钻丰收", nextNode: null };
    },
  },

  /* 9. 银犬的秘密炼金盆 */
  {
    id: "silver_dog_alchemy",
    title: "银犬的秘密炼金盆",
    subtitle: "月夜巷口 · 银光奇兽",
    tier: "common",
    nature: "fortune",
    mood: "gold",
    cardId: "098",
    useParallax: false,
    steps: 1,
    weight: (ctx) => (totalSpareDuplicateCount(ctx, false) >= 2 ? 15 : 8),
    renderNode(state, ctx) {
      const markBest = hasActiveCard(ctx, "011");
      const spareAll = totalSpareDuplicateCount(ctx, false);
      const spareHigh = totalSpareDuplicateCount(ctx, true);
      const upgCands = buildCandidates(ctx, "upgradable_affix");
      const deckCands = buildCandidates(ctx, "deckable_card");

      const choices: JourneyChoiceView[] = [
        {
          id: "feed_high",
          label: "递给银犬 1 张多余的高阶重复卡",
          costs: [{ kind: "dupCost", amount: 1, label: "多余 A/S 重复卡 ×1" }],
          rewards: [],
          chance: null,
          continues: false,
          enabled: spareHigh >= 1 && deckCands.length > 0,
          reason: spareHigh < 1 ? "需要至少 1 张多余的 A/S/SS 重复卡" : null,
          recommended: markBest && spareHigh >= 1,
          targetMode: upgCands.length > 0 ? "upgradable_affix" : "deckable_card",
          targetPrompt: "银犬正等你举起一张要淬炼的卡牌：",
          targetCandidates: upgCands.length > 0 ? upgCands : deckCands,
        },
        {
          id: "feed_low",
          label: "倒出 3 张多余重复卡投进炼金盆",
          costs: [{ kind: "dupCost", amount: 3, label: "多余重复卡 ×3" }],
          rewards: [],
          chance: null,
          continues: false,
          enabled: spareAll >= 3,
          reason: spareAll < 3 ? `多余重复卡不足（当前 ${spareAll}/3）` : null,
          recommended: markBest && spareHigh < 1 && spareAll >= 3,
        },
        {
          id: "pet_silver_dog",
          label: "不喂卡，弯腰摸摸它冰凉发亮的脑袋",
          costs: [],
          rewards: [],
          chance: null,
          continues: false,
          enabled: true,
          reason: null,
          recommended: false,
        },
      ];
      return {
        narration: "月夜巷口窜出一只通体银亮的银犬，它凑过来嗅了嗅你书册里多余的重复卡，叮当衔来一只发光炼金盆。",
        choices: rotateChoicesBySeed(choices, state.seed),
      };
    },
    resolveChoice(_state, choiceId, targetCardId, ctx, delta) {
      if (choiceId === "alexandrite_burst") return resolveAlexandriteChoice(targetCardId, ctx, delta);
      if (choiceId === "feed_high") {
        const spent = spendSpareDuplicates(ctx, delta, 1, true);
        const upgCands = buildCandidates(ctx, "upgradable_affix");
        const tid = resolveTargetCard(ctx, upgCands.length > 0 ? "upgradable_affix" : "deckable_card", targetCardId);
        const res = tid ? applyUpgradeAffix(ctx, delta, tid, 1) : null;
        delta.text = `银犬嚼碎了多余的「${spent[0] || "高阶卡"}」，吐出一枚星银印章${res ? `，将「${res.cardName}」的词条永久淬炼至【${res.affix.short}】` : ""}！`;
        return { won: true, stamp: "秘银升阶", nextNode: null };
      }
      if (choiceId === "feed_low") {
        const spent = spendSpareDuplicates(ctx, delta, 3, false);
        const unowned = pickUnownedSlotCard(ctx, ["A", "B", "C"]);
        if (unowned) {
          applyGrantCard(ctx, delta, unowned, "normal");
          delta.text = `银犬吃下多余重复卡（${spent.join("、")}），摇尾吐出未收录新卡「${cardName(unowned)}」！`;
        } else {
          const packId = (ctx.bookState.unlockedPacks || []).includes("pure_slot") ? "pure_slot" : "relic";
          delta.freePacks[packId] = (delta.freePacks[packId] || 0) + 1;
          delta.packs.push(packId);
          delta.text = `银犬吃下重复卡，吐出 1 张${findLadderPack(packId)?.name || "卡包"}券！`;
        }
        return { won: true, stamp: "炼银大成", nextNode: null };
      }
      const sp1 = pickRandomSpellId(ctx.random, ctx);
      const sp2 = pickRandomSpellId(ctx.random, ctx);
      applyGrantCard(ctx, delta, sp1, "normal");
      applyGrantCard(ctx, delta, sp2, "normal");
      delta.text = `银犬亲昵地蹭了蹭你的掌心，一口气抖落「${cardName(sp1)}」与「${cardName(sp2)}」两张咒语卡！`;
      return { won: true, stamp: "银犬谢礼", nextNode: null };
    },
  },

  /* 10. 魔女药房试饮 */
  {
    id: "witch_pharmacy_tasting",
    title: "魔女药房的秘密试饮",
    subtitle: "林间草屋 · 沸腾药炉",
    tier: "common",
    nature: "fortune",
    mood: "sanctuary",
    cardId: "065",
    useParallax: false,
    steps: 1,
    weight: () => 15,
    renderNode(state, ctx) {
      const markBest = hasActiveCard(ctx, "011");
      const deckCands = buildCandidates(ctx, "deckable_card");
      const damagedCands = buildCandidates(ctx, "damaged_consumable");
      const choices: JourneyChoiceView[] = [
        {
          id: "sample_super_cookie",
          label: "挑出那瓶星彩翻涌的浓稠魔药，滴在一张卡上",
          costs: [],
          rewards: [],
          chance: null,
          continues: false,
          enabled: deckCands.length > 0,
          reason: deckCands.length > 0 ? null : "暂无可用卡牌",
          recommended: markBest && damagedCands.length === 0,
          targetMode: "deckable_card",
          targetPrompt: "你要把星彩魔药滴在哪张卡牌上？",
          targetCandidates: deckCands,
        },
      ];
      if (damagedCands.length > 0) {
        choices.push({
          id: "refill_potion",
          label: "递上背包里见底的旧药瓶，请魔女顺手添满",
          costs: [],
          rewards: [],
          chance: null,
          continues: false,
          enabled: true,
          reason: null,
          recommended: markBest,
          targetMode: "damaged_consumable",
          targetPrompt: "你要把哪件消耗品递给魔女？",
          targetCandidates: damagedCands,
        });
      } else {
        choices.push({
          id: "vigor_burst",
          label: "仰头喝下冒着薄荷气泡的翠绿回春露",
          costs: [],
          rewards: [],
          chance: null,
          continues: false,
          enabled: true,
          reason: null,
          recommended: false,
        });
      }
      choices.push({
        id: "take_candy",
        label: "婉拒试药，讨一小罐甜香的黄莺糖带走",
        costs: [],
        rewards: [],
        chance: null,
        continues: false,
        enabled: true,
        reason: null,
        recommended: false,
      });
      return {
        narration: "药炉升起薄荷与浆果的甜香，岛屿魔女推来几只五彩晶瓶：「刚出锅的秘制试制品，选一样尝尝鲜吧。」",
        choices: rotateChoicesBySeed(choices, state.seed),
      };
    },
    resolveChoice(_state, choiceId, targetCardId, ctx, delta) {
      if (choiceId === "alexandrite_burst") return resolveAlexandriteChoice(targetCardId, ctx, delta);
      if (choiceId === "sample_super_cookie") {
        const tid = resolveTargetCard(ctx, "deckable_card", targetCardId);
        if (tid) {
          const tName = cardName(tid);
          applyPushOverlay(ctx, {
            id: `cookie-${tid}`,
            cardId: "033",
            kind: "cookie_max_affix",
            label: `魔女满阶 · ${tName}`,
            detail: `24 小时内「${tName}」所有副词条暂升至 SS 满阶`,
            accent: "pink",
            targetCardId: tid,
            expiresAt: ctx.now + 24 * HOUR_MS,
          });
          delta.highlights.push({
            kind: "buff",
            cardId: tid,
            label: `「${tName}」24h 全词条暂升 SS 满阶`,
            detail: "Book! 面板已实时生效",
            accent: "pink",
          });
          delta.text = `星彩药露渗进纸页，「${tName}」瞬间熠熠生辉——未来 24 小时内所有副词条暂升至 SS 满阶！`;
        }
        return { won: true, stamp: "魔药狂潮", nextNode: null };
      }
      if (choiceId === "refill_potion") {
        const tid = resolveTargetCard(ctx, "damaged_consumable", targetCardId);
        if (tid) applyRefillConsumable(ctx, delta, tid);
        delta.text = `魔女轻点瓶口，清亮药液瞬间涌出——「${tid ? cardName(tid) : "消耗品"}」恢复如初！`;
        return { won: true, stamp: "药瓶灌满", nextNode: null };
      }
      if (choiceId === "vigor_burst") {
        applyPushOverlay(ctx, {
          id: "elder-vigor-burst",
          cardId: "068",
          kind: "vigor_double_trigger",
          label: "精力爆发 · 收获双倍",
          detail: "10 分钟内，口袋、鱼塘等收获必定双倍，温养和寄信经验也翻倍",
          accent: "coral",
          expiresAt: ctx.now + 10 * MIN_MS,
        });
        delta.highlights.push({
          kind: "buff",
          cardId: "068",
          label: "10 分钟收获双倍",
          detail: "回工作台畅快触发秘宝",
          accent: "coral",
        });
        delta.text = "一股暖流直冲四肢！接下来 10 分钟，口袋、鱼塘等收获必定双倍，温养和寄信经验也翻倍。";
        return { won: true, stamp: "精力爆发", nextNode: null };
      }
      applyGrantCard(ctx, delta, "032", "normal");
      delta.text = "魔女笑盈盈递来一罐甜香四溢的「032 黄莺糖」。";
      return { won: true, stamp: "药房赠礼", nextNode: null };
    },
  },

  /* 11. 林间的双面女神像 */
  {
    id: "cursed_luck_statue",
    title: "林间的双面女神像",
    subtitle: "幽林岔道 · 古老石像",
    tier: "common",
    nature: "fortune",
    mood: "mystic",
    cardId: "unnumbered-cursed-statue-of-lady-luck",
    steps: 1,
    weight: () => 14,
    renderNode(state, ctx) {
      const markBest = hasActiveCard(ctx, "011");
      const hasPurify = spellCopiesLeft(ctx, "1034") > 0;
      const choices: JourneyChoiceView[] = [];
      if (hasPurify) {
        choices.push({
          id: "purify_statue",
          label: "先施放「净化」驱散石像黑雾，再伸手轻触",
          costs: [{ kind: "spell", spellId: "1034" }],
          rewards: [],
          chance: null,
          continues: false,
          enabled: true,
          reason: null,
          recommended: markBest,
        });
      }
      choices.push(
        {
          id: "touch_statue",
          label: "屏住呼吸，直接将掌心贴上石像",
          costs: [],
          rewards: [],
          chance: null,
          continues: false,
          enabled: true,
          reason: null,
          recommended: markBest && !hasPurify,
        },
        {
          id: "leave_statue",
          label: "敬而远之，顺手捡起石阶旁的旧卷轴离开",
          costs: [],
          rewards: [],
          chance: null,
          continues: false,
          enabled: true,
          reason: null,
          recommended: false,
        },
      );
      return {
        narration: "林间岔道立着一尊半明半暗的女神石像，石座上刻着模糊古语：「触碰者，或承神明垂青，或受寒意轻噬。」",
        choices: rotateChoicesBySeed(choices, state.seed),
      };
    },
    resolveChoice(_state, choiceId, targetCardId, ctx, delta) {
      if (choiceId === "alexandrite_burst") return resolveAlexandriteChoice(targetCardId, ctx, delta);
      const grantAllBookSS = (msg: string) => {
        applyPushOverlay(ctx, {
          id: "statue-book-ss-blessing",
          cardId: "unnumbered-cursed-statue-of-lady-luck",
          kind: "cookie_max_affix",
          label: "女神极昼 · 全书词条 SS",
          detail: "20 分钟内 Book! 所有出战卡副词条暂升至 SS 满阶",
          accent: "sun",
          targetCardId: null,
          expiresAt: ctx.now + 20 * MIN_MS,
        });
        delta.highlights.push({
          kind: "buff",
          cardId: "unnumbered-cursed-statue-of-lady-luck",
          label: "全书 20 分钟副词条暂升 SS 满阶",
          detail: "立刻回工作台畅享丰收！",
          accent: "sun",
        });
        delta.text = `${msg} Book! 所有出战卡 20 分钟内副词条全升 SS 满阶！`;
      };

      if (choiceId === "purify_statue") {
        consumeSpellCopy(ctx, "1034");
        grantAllBookSS("「净化」圣光将缠绕石像的黑雾洗得一干二净，神像降下纯粹的极昼祝福！");
        return { won: true, stamp: "神域极昼", nextNode: null };
      }
      if (choiceId === "touch_statue") {
        if (ctx.random() < 0.58) {
          grantAllBookSS("暖金色辉光自石像倾泻而出，瞬间笼罩整本集卡书！");
          return { won: true, stamp: "女神垂青", nextNode: null };
        }
        if (hasActiveCard(ctx, "073") || ctx.mods?.hasDarkJade) {
          grantAllBookSS("雕像寒意猛然袭来，怀中的「黑暗翡翠」却将诅咒尽数逆转为极昼祝福！");
          return { won: true, stamp: "厄运转嫁", nextNode: null };
        }
        const lost = Math.min(ctx.coins, 14);
        delta.coins -= lost;
        delta.text = `一阵寒意掠过指尖，钱袋里瞬间散落了 ${lost} 金币。`;
        return { won: false, stamp: "寒霜轻噬", nextNode: null };
      }
      const sp = pickRandomSpellId(ctx.random, ctx);
      applyGrantCard(ctx, delta, sp, "normal");
      delta.text = `你绕开石像，在苔藓覆盖的石阶边捡到一张「${cardName(sp)}」咒语卡。`;
      return { won: true, stamp: "谨慎绕行", nextNode: null };
    },
  },

  /* 12. 比司吉的魔鬼特训营（含 081 蓝色行星原作宝石猎人彩蛋！） */
  {
    id: "bisky_master_camp",
    title: "比司吉的魔鬼特训营",
    subtitle: "乱石峡谷 · 双马尾师父",
    tier: "common",
    nature: "fortune",
    mood: "gold",
    cardId: "037",
    steps: 1,
    weight: () => 15,
    renderNode(_state, ctx) {
      const markBest = hasActiveCard(ctx, "011");
      const growthCands = buildCandidates(ctx, "growth_card");
      const deckCands = buildCandidates(ctx, "deckable_card");
      const upgCands = buildCandidates(ctx, "upgradable_affix");
      const hasBluePlanet = ctx.owned.has("081");
      const relics = Array.isArray(ctx.bookState.adventure?.relics) ? ctx.bookState.adventure!.relics! : [];
      const canRelic = relics.length < 3 && !relics.some((r) => r.id === "bisky_notes");

      const firstChoice: JourneyChoiceView =
        hasBluePlanet && deckCands.length > 0
          ? {
              id: "show_blue_planet",
              label: "掏出怀里的「蓝色行星」在她眼前晃了晃",
              costs: [],
              rewards: [],
              chance: null,
              continues: false,
              enabled: true,
              reason: null,
              recommended: markBest,
              targetMode: upgCands.length > 0 ? "upgradable_affix" : "deckable_card",
              targetPrompt: "比司吉双眼发光，你要请她精雕打磨哪张卡？",
              targetCandidates: upgCands.length > 0 ? upgCands : deckCands,
            }
          : {
              id: "focus_train",
              label: "挑一张最想打磨的卡，留下来接受专项特训",
              costs: [],
              rewards: [],
              chance: null,
              continues: false,
              enabled: growthCands.length > 0,
              reason: growthCands.length > 0 ? null : "所有成长卡均已满级",
              recommended: markBest && growthCands.length > 0,
              targetMode: "growth_card",
              targetPrompt: "你要带哪张卡参加专项特训？",
              targetCandidates: growthCands,
            };

      const choices: JourneyChoiceView[] = [
        firstChoice,
        {
          id: "egg_sanctuary_drill",
          label: "扛起铁铲跟着她凿穿岩壁，一口气冲刺到底",
          costs: [],
          rewards: [],
          chance: null,
          continues: false,
          enabled: true,
          reason: null,
          recommended: false,
        },
        {
          id: "take_notes",
          label: canRelic ? "恭敬请教修行诀窍，讨一份手抄笔记" : "陪她过招半小时，借机活动筋骨",
          costs: [],
          rewards: [],
          chance: null,
          continues: false,
          enabled: true,
          reason: null,
          recommended: false,
        },
      ];
      return {
        narration: "扎着双马尾的少女叉腰站在通往玛莎多拉的乱石峡谷前，手里的铁铲敲得铛铛作响：「想让手里的卡早点独当一面？留下特训半小时！」",
        choices: rotateChoicesBySeed(choices, _state.seed),
      };
    },
    resolveChoice(_state, choiceId, targetCardId, ctx, delta) {
      if (choiceId === "alexandrite_burst") return resolveAlexandriteChoice(targetCardId, ctx, delta);
      if (choiceId === "show_blue_planet") {
        const upgCands = buildCandidates(ctx, "upgradable_affix");
        const tid = resolveTargetCard(ctx, upgCands.length > 0 ? "upgradable_affix" : "deckable_card", targetCardId);
        const res = tid ? applyUpgradeAffix(ctx, delta, tid, 1) : null;
        delta.text = res
          ? `双马尾少女瞥见「蓝色行星」瞬间瞳孔骤缩、当场捂脸惊叹「这可是连宇宙都不一定找得到的绝世奇宝!!」，激动之下施展珍藏数十年的宝石匠秘技，将「${res.cardName}」的词条永久打磨至【${res.affix.short}】！`
          : "比司吉被「蓝色行星」迷得移不开眼，倾囊相授了修行诀窍！";
        return { won: true, stamp: "宝石猎人狂喜", nextNode: null };
      }
      if (choiceId === "focus_train") {
        const tid = resolveTargetCard(ctx, "growth_card", targetCardId);
        if (tid) applyCardExp(ctx, delta, tid, 3);
        delta.text = `汗水没白流！「${tid ? cardName(tid) : "卡牌"}」在魔鬼特训下突飞猛进，获得了经验！`;
        return { won: true, stamp: "特训突破", nextNode: null };
      }
      if (choiceId === "egg_sanctuary_drill") {
        applyShortenSanctuariesAndCooldowns(ctx, delta, 2, true);
        delta.text = "热身冲刺酣畅淋漓：工作台所有短冷却即刻清零，圣殿与回收屋快进 2 小时！";
        return { won: true, stamp: "全速冲刺", nextNode: null };
      }
      if (addJourneyRelic(ctx, delta, "bisky_notes")) {
        delta.text = "你收下了手抄「比司吉修行笔记」——接下来 5 次照料秘宝，Book! 成长卡基础经验 +2！";
        return { won: true, stamp: "笔记入手", nextNode: null };
      }
      const affected = applyAllDeckExp(ctx, delta, 1);
      if (affected > 0) {
        delta.text = `对练结束虽然浑身酸痛，但全书 ${affected} 张成长卡同步精进！`;
      } else {
        const coins = scaleRewardCoins(24, ctx);
        delta.coins += coins;
        delta.text = `比司吉拍手称赞你的身手，爽快赠你 ${coins} 金币盘缠。`;
      }
      return { won: true, stamp: "对练有成", nextNode: null };
    },
  },

  /* 14. 玛莎多拉奇珍行商 */
  {
    id: "masadora_wandering_peddler",
    title: "玛莎多拉奇珍行商",
    subtitle: "林荫商道 · 鎏金货车",
    tier: "common",
    nature: "fortune",
    mood: "gold",
    cardId: "027",
    steps: 1,
    weight: () => 16,
    renderNode(state, ctx) {
      const markBest = hasActiveCard(ctx, "011");
      const deckCands = buildCandidates(ctx, "deckable_card");
      const choices: JourneyChoiceView[] = [
        {
          id: "buy_stone",
          label: "收下丝绒布角落那颗蒙尘的发光原石",
          costs: [{ kind: "coins", amount: 24 }],
          rewards: [],
          chance: null,
          continues: false,
          enabled: ctx.coins >= 24 && deckCands.length > 0,
          reason: ctx.coins < 24 ? "金币不足（需要 24）" : null,
          recommended: markBest && ctx.coins >= 24,
          targetMode: "deckable_card",
          targetPrompt: "你要将这颗原石嵌入哪张卡牌？",
          targetCandidates: deckCands,
        },
        {
          id: "buy_voucher",
          label: "淘下他压在箱底的旧卡包礼券",
          costs: [{ kind: "coins", amount: 18 }],
          rewards: [],
          chance: null,
          continues: false,
          enabled: ctx.coins >= 18,
          reason: ctx.coins < 18 ? "金币不足（需要 18）" : null,
          recommended: false,
        },
        {
          id: "free_gift",
          label: "不急着买货，坐下同他聊聊岛上的近道与行情",
          costs: [],
          rewards: [],
          chance: null,
          continues: false,
          enabled: true,
          reason: null,
          recommended: markBest && ctx.coins < 24,
        },
      ];
      return {
        narration: "推着鎏金手推车的流动行商在树荫下歇脚，掀开丝绒布冲你招手：「刚从寿富拉比淘回几件稀罕玩意，识货就挑一件！」",
        choices: rotateChoicesBySeed(maybeSwapAlexandriteChoice(choices, state, ctx), state.seed),
      };
    },
    resolveChoice(_state, choiceId, targetCardId, ctx, delta) {
      if (choiceId === "alexandrite_burst") return resolveAlexandriteChoice(targetCardId, ctx, delta);
      if (choiceId === "buy_stone") {
        delta.coins -= 24;
        const tid = resolveTargetCard(ctx, "deckable_card", targetCardId);
        const r = ctx.random();
        const forcedRank: SubAffixRank = r < 0.12 ? "SS" : r < 0.5 ? "S" : "A";
        const res = tid ? applyGrantAffix(ctx, delta, tid, { forcedRank }) : null;
        delta.text = res
          ? `擦去石壳灰尘，金芒涌入「${res.cardName}」——竟觉醒了【${res.affix.short}】！`
          : "原石光芒融入书册！";
        return { won: true, stamp: forcedRank === "SS" ? "捡漏 SS" : "词条入手", nextNode: null };
      }
      if (choiceId === "buy_voucher") {
        delta.coins -= 18;
        const packId = (ctx.bookState.unlockedPacks || []).includes("pure_slot") ? "pure_slot" : "relic";
        delta.freePacks[packId] = (delta.freePacks[packId] || 0) + 2;
        delta.packs.push(packId, packId);
        delta.text = `超值捡漏！一口气淘到 2 张${findLadderPack(packId)?.name || "卡包"}券！`;
        return { won: true, stamp: "超值捡漏", nextNode: null };
      }
      const coins = scaleRewardCoins(52, ctx);
      delta.coins += coins;
      delta.text = `你替行商指明了商路近道，他慷慨回赠 ${coins} 金币！`;
      return { won: true, stamp: "满载谢礼", nextNode: null };
    },
  },

  /* 15. 不可思议之池的银潮 */
  {
    id: "wonder_pond_tide",
    title: "不可思议之池的银潮",
    subtitle: "林间秘池 · 银色微澜",
    tier: "common",
    nature: "fortune",
    mood: "sanctuary",
    cardId: "008",
    useParallax: false,
    steps: 1,
    weight: () => 14,
    renderNode(state, ctx) {
      const markBest = hasActiveCard(ctx, "011");
      const deckCands = buildCandidates(ctx, "deckable_card");
      const choices: JourneyChoiceView[] = [
        {
          id: "pond_dew",
          label: "俯身掬起池心发光的银露，轻淋在卡牌上",
          costs: [],
          rewards: [],
          chance: null,
          continues: false,
          enabled: deckCands.length > 0,
          reason: null,
          recommended: markBest,
          targetMode: "deckable_card",
          targetPrompt: "你要用发光银露润泽哪张卡牌？",
          targetCandidates: deckCands,
        },
        {
          id: "pond_bait",
          label: "买一把秘制鱼饵撒入池中，静候银潮翻涌",
          costs: [{ kind: "coins", amount: 15 }],
          rewards: [],
          chance: null,
          continues: false,
          enabled: ctx.coins >= 15,
          reason: ctx.coins < 15 ? "金币不足（需要 15）" : null,
          recommended: false,
        },
        {
          id: "pond_bottle",
          label: "灌满一壶清凉银水，带回工作台浇灌秘宝",
          costs: [],
          rewards: [],
          chance: null,
          continues: false,
          enabled: true,
          reason: null,
          recommended: false,
        },
      ];
      return {
        narration: "林间奇异水池泛起罕见的银色潮汐，双尾金鱼围着浮光游成圆环，连池边鹅卵石都沾上了温润念力。",
        choices: rotateChoicesBySeed(maybeSwapAlexandriteChoice(choices, state, ctx), state.seed),
      };
    },
    resolveChoice(_state, choiceId, targetCardId, ctx, delta) {
      if (choiceId === "alexandrite_burst") return resolveAlexandriteChoice(targetCardId, ctx, delta);
      if (choiceId === "pond_dew") {
        const tid = resolveTargetCard(ctx, "deckable_card", targetCardId);
        const res = tid ? applyGrantAffix(ctx, delta, tid) : null;
        if (tid && (!res || res.action === "kept")) applyCardExp(ctx, delta, tid, 2);
        delta.text = res && res.action !== "kept"
          ? `银露渗入卡面，「${res.cardName}」绽放出【${res.affix.short}】！`
          : `银露滋润了「${tid ? cardName(tid) : "卡牌"}」，令其经验稳步提升！`;
        return { won: true, stamp: "银露润卡", nextNode: null };
      }
      if (choiceId === "pond_bait") {
        delta.coins -= 15;
        if (ctx.random() < 0.75) {
          const coins = scaleRewardCoins(80, ctx);
          delta.coins += coins;
          delta.text = `水池咕嘟沸腾，一尾变两尾再变四尾！银鱼一口气衔回整整 ${coins} 金币！`;
          return { won: true, stamp: "银潮丰收", nextNode: null };
        }
        delta.coins += 24;
        delta.text = "鱼群饱餐一顿游进水草深处，好在池底亮起 24 金币小赚一笔。";
        return { won: false, stamp: "平安保本", nextNode: null };
      }
      applyShortenSanctuariesAndCooldowns(ctx, delta, 4, true);
      delta.text = "清凉池水洒满工作台：所有短冷却即刻清零，圣殿与回收屋快进 4 小时！";
      return { won: true, stamp: "池水提速", nextNode: null };
    },
  },

  /* 16. 岔路上的微笑握手（炸弹魔暗伏——事前绝不剧透！） */
  {
    id: "bomber_handshake",
    title: "岔路上的微笑握手",
    subtitle: "荒野岔路 · 偶遇同行",
    tier: "twist",
    nature: "negative",
    mood: "gold",
    cardId: "1008",
    steps: 1,
    weight: () => 14,
    renderNode(_state, ctx) {
      const markBest = hasActiveCard(ctx, "011");
      const hasPaladin = hasActiveCard(ctx, "084");
      const hasPurify = spellCopiesLeft(ctx, "1034") > 0;
      const deckCands = buildCandidates(ctx, "deckable_card");
      const hasAnyBattleSpell = ["1002", "1003", "1004", "1006", "1007", "1015", "1021", "1028", "1039"].some(
        (id) => spellCopiesLeft(ctx, id) > 0,
      );

      const choices: JourneyChoiceView[] = [];
      if ((hasPaladin || hasPurify) && deckCands.length > 0) {
        choices.push({
          id: "purify_take",
          label: hasPaladin ? "握紧胸前的圣骑士首饰，笑着伸手接过原石" : "暗中扣住「净化」，伸手接过他递来的原石",
          costs: hasPaladin ? [] : [{ kind: "spell", spellId: "1034" }],
          rewards: [],
          chance: null,
          continues: false,
          enabled: true,
          reason: null,
          recommended: markBest,
          targetMode: "deckable_card",
          targetPrompt: "你要将这颗微光原石嵌在哪张卡牌上？",
          targetCandidates: deckCands,
        });
      } else {
        choices.push({
          id: "greedy_shake",
          label: "接过微光原石，爽快地与他握手结盟",
          costs: [],
          rewards: [],
          chance: null,
          continues: false,
          enabled: deckCands.length > 0,
          reason: deckCands.length > 0 ? null : "暂无可用卡牌",
          recommended: false,
          targetMode: "deckable_card",
          targetPrompt: "你要将这颗微光原石嵌在哪张卡牌上？",
          targetCandidates: deckCands,
        });
      }

      if (hasAnyBattleSpell) {
        choices.push({
          id: "counter_duel",
          label: "看穿埋伏，记下同伙的破绽，约他改日交手",
          costs: [],
          rewards: [],
          chance: null,
          continues: false,
          enabled: true,
          reason: null,
          recommended: false,
        });
      }

      choices.push({
        id: "step_back",
        label: "笑而不语，礼貌退开两步婉拒握手",
        costs: [],
        rewards: [],
        chance: null,
        continues: false,
        enabled: true,
        reason: null,
        recommended: markBest && !hasPaladin && !hasPurify,
      });

      choices.push({
        id: "help_bomber_victim",
        label: "退开两步，扶起一名被炸弹魔波及的旅人",
        costs: [],
        rewards: [],
        chance: null,
        continues: false,
        enabled: true,
        reason: null,
        recommended: markBest && !hasPaladin && !hasPurify,
      });

      return {
        narration: "一个笑容温厚、戴着圆框眼镜的猎人迎面走来，掌心托着一枚流转微光的念力原石：「这岛上多一个朋友总比多一个敌人强。握个手，这颗石头就当见面礼。」",
        choices,
      };
    },
    resolveChoice(_state, choiceId, targetCardId, ctx, delta) {
      if (choiceId === "purify_take") {
        const usedPaladin = hasActiveCard(ctx, "084");
        if (!usedPaladin) consumeSpellCopy(ctx, "1034");
        const tid = resolveTargetCard(ctx, "deckable_card", targetCardId);
        const res = tid ? applyGrantAffix(ctx, delta, tid, { minRank: "S" }) : null;
        delta.text = usedPaladin
          ? `指尖相触刹那，他低声吐出「解放」——竟是炸弹魔！胸前的「圣骑士的首饰」立刻震碎了即将附着腕间的念弹，他仓皇遁走，那颗真品原石已令「${res?.cardName || "卡牌"}」觉醒【${res?.affix.short || "S 词条"}】！`
          : `就在他低声念出「解放」的瞬间，你抢先打出「净化」！炸弹魔暗藏掌心的念弹当场溃散，对方惊骇撤退，真品原石已令「${res?.cardName || "卡牌"}」觉醒【${res?.affix.short || "S 词条"}】！`;
        return { won: true, stamp: "完美破局", nextNode: null };
      }
      if (choiceId === "greedy_shake") {
        const tid = resolveTargetCard(ctx, "deckable_card", targetCardId);
        const res = tid ? applyGrantAffix(ctx, delta, tid, { minRank: "S" }) : null;
        if (addJourneyRelic(ctx, delta, "countdown")) {
          delta.text = `刚握住那双手，他笑容陡变，凑近耳边吐出「解放」——竟是炸弹魔！手腕亮起 4 包「生命之音」倒计时（期间赢 1 场对决或施放净化即可拆弹，还能爆全幅包券），但那颗原石确是真货，「${res?.cardName || "卡牌"}」已铭刻【${res?.affix.short || "S 词条"}】！`;
        } else if (hasActiveCard(ctx, "073") || ctx.mods?.hasDarkJade) {
          delta.text = `对方竟是炸弹魔！但怀中的「黑暗翡翠」把暗算原封不动反震回去，你毫发无伤地收下了【${res?.affix.short || "S 词条"}】！`;
        } else {
          const lost = Math.min(ctx.coins, 18);
          delta.coins -= lost;
          delta.text = `对方竟是炸弹魔！你在骤然炸开的念气余波中震落 ${lost} 金币，但还是强行夺下了【${res?.affix.short || "S 词条"}】！`;
        }
        return { won: true, stamp: "险中求富", nextNode: null };
      }
      if (choiceId === "counter_duel") {
        rememberMeeting(ctx.bookState, "sub", "clash", true);
        delta.text = "你一侧身，正好看见岩石后埋伏的萨布。他仓促撤走，暴露了惯用的起手式。战书已收好，日后赴约时你能抢先一回合。";
        pointToArena(ctx.bookState, delta, "萨布");
        return { won: true, stamp: "识破埋伏", nextNode: null };
      }
      if (choiceId === "help_bomber_victim") {
        const found = grantCommonTravelFind(ctx, delta);
        const noun = found.kind === "card" ? "普通基础卡" : found.kind === "spell" ? "常见咒语" : "黄莺糖补给";
        delta.text = `你在爆炸余波中扶起一名受害旅人，替他解开腕上的残留念线。他把一份${noun}「${cardName(found.id)}」塞进你手里：「别让那家伙再伤到别人。」`;
        return { won: true, stamp: "救下旅人", nextNode: null };
      }
      const coins = scaleRewardCoins(10, ctx);
      delta.coins += coins;
      delta.text = `总觉得那副笑容过于热络，你礼貌退开两步。眼镜男目光一冷转身离去，你在他脚边拾得遗落的 ${coins} 金币。`;
      return { won: true, stamp: "全身而退", nextNode: null };
    },
  },

  /* 17. 林间盗宝兽群 */
  {
    id: "mischief_pack_ambush",
    title: "林间盗宝兽群",
    subtitle: "密林小径 · 树冠沙沙",
    tier: "twist",
    nature: "negative",
    mood: "danger",
    cardId: "598",
    steps: 1,
    weight: () => 16,
    renderNode(_state, ctx) {
      const markBest = hasActiveCard(ctx, "011");
      const hasDarkJade = hasActiveCard(ctx, "073") || Boolean(ctx.mods?.hasDarkJade);
      const hasBeastInDeck = (ctx.activeDeck || ctx.bookState.deck || []).some((id) => hasCardTag(String(id), "creature"));
      const hasStone = ctx.owned.has("21449");
      const hasThrowSpell = spellCopiesLeft(ctx, "1028") > 0;

      const choices: JourneyChoiceView[] = [];
      if (hasDarkJade) {
        choices.push({
          id: "jade_flip",
          label: "任由腰间的黑暗翡翠泛起幽光，静待兽群扑来",
          costs: [],
          rewards: [],
          chance: null,
          continues: false,
          enabled: true,
          reason: null,
          recommended: markBest,
        });
      } else if (ctx.mods?.immuneEventNegative) {
        choices.push({
          id: "armor_ward",
          label: "亮出「替身之铠」念甲护身，稳稳挡开偷袭兽群",
          costs: [],
          rewards: [],
          chance: null,
          continues: false,
          enabled: true,
          reason: null,
          recommended: markBest,
        });
      } else if (hasBeastInDeck) {
        choices.push({
          id: "beast_bond",
          label: "轻拍集卡书页，唤出同行伙伴向兽群低鸣",
          costs: [],
          rewards: [],
          chance: null,
          continues: false,
          enabled: true,
          reason: null,
          recommended: markBest,
        });
      } else if (hasStone || hasThrowSpell) {
        choices.push({
          id: "stone_repel",
          label: hasStone ? "掂起怀里沉甸甸的石头，朝领头兽身旁猛掷过去" : "抬手施放「投石」，惊退领头兽",
          costs: hasStone ? [] : [{ kind: "spell", spellId: "1028" }],
          rewards: [],
          chance: null,
          continues: false,
          enabled: true,
          reason: null,
          recommended: markBest,
        });
      }

      const tossAmt = Math.min(ctx.coins, 10);
      choices.push(
        {
          id: "bluff_scare",
          label: "骤然外放念压，厉声喝退眼前的兽群",
          costs: [],
          rewards: [],
          chance: null,
          continues: false,
          enabled: true,
          reason: null,
          recommended: false,
        },
        {
          id: "toss_coins",
          label: "顺手抛出一把零钱引开注意力，趁机抽身",
          costs: tossAmt > 0 ? [{ kind: "coins", amount: tossAmt }] : [],
          rewards: [],
          chance: null,
          continues: false,
          enabled: true,
          reason: null,
          recommended: false,
        },
      );
      return {
        narration: "林间树冠一阵沙沙作响，几只机灵的荒野兽群猛地扑到路中央，贼溜溜地盯着你腰间的钱袋与集卡书！",
        choices,
      };
    },
    resolveChoice(_state, choiceId, _targetCardId, ctx, delta) {
      if (choiceId === "jade_flip") {
        const coins = scaleRewardCoins(42, ctx);
        delta.coins += coins;
        delta.text = `「黑暗翡翠」幽光大盛，将飞来横祸彻底逆转！盗宝兽群惊慌四散，把树洞里私藏的 ${coins} 金币全留给了你！`;
        return { won: true, stamp: "灾祸化横财", nextNode: null };
      }
      if (choiceId === "armor_ward") {
        const coins = scaleRewardCoins(24, ctx);
        delta.coins += coins;
        delta.text = `「替身之铠」的念甲弹开了盗宝兽群的偷袭，它们惊慌散去并落下 ${coins} 金币！`;
        return { won: true, stamp: "替身护佑", nextNode: null };
      }
      if (choiceId === "beast_bond") {
        const beastId = (ctx.activeDeck || ctx.bookState.deck || []).map(String).find(
          (id) => hasCardTag(id, "creature") && getCardGrowthSpec(id) && !journeyLevel(ctx, id).maxed,
        );
        if (beastId) {
          applyCardExp(ctx, delta, beastId, 3);
          delta.text = `你的生物伙伴「${cardName(beastId)}」一露面，兽群立刻放下敌意摇尾亲近，一同嬉戏后获得了经验！`;
        } else {
          const coins = scaleRewardCoins(24, ctx);
          delta.coins += coins;
          delta.text = `兽群被你的善意安抚，衔来 ${coins} 金币谢礼！`;
        }
        return { won: true, stamp: "兽群亲和", nextNode: null };
      }
      if (choiceId === "stone_repel") {
        const usedStone = ctx.owned.has("21449");
        if (!usedStone) consumeSpellCopy(ctx, "1028");
        const coins = scaleRewardCoins(28, ctx);
        delta.coins += coins;
        delta.text = `${usedStone ? "怀里的「石头」" : "一记「投石」"}精准砸在树干上，兽群一哄而散，震落 ${coins} 金币！`;
        return { won: true, stamp: "反抢成功", nextNode: null };
      }
      if (choiceId === "bluff_scare") {
        if (ctx.random() < 0.58) {
          const coins = scaleRewardCoins(26, ctx);
          delta.coins += coins;
          delta.text = `你骤然爆发念压吓呆兽群，顺手捡回它们仓皇震落的 ${coins} 金币！`;
          return { won: true, stamp: "威慑反杀", nextNode: null };
        }
        const lost = Math.min(ctx.coins, 16);
        delta.coins -= lost;
        delta.text = `领头兽根本不吃这套，蹿过来顺走 ${lost} 金币溜进了密林。`;
        return { won: false, stamp: "被顺零钱", nextNode: null };
      }
      const paid = Math.min(ctx.coins, 10);
      delta.coins -= paid;
      if (ctx.bookState.eventGauge) {
        const cur = int(ctx.bookState.eventGauge.current);
        const max = Math.max(10, int(ctx.bookState.eventGauge.max, 100));
        ctx.bookState.eventGauge.current = Math.min(max, cur + 30);
        if (ctx.bookState.eventGauge.current >= max) ctx.bookState.eventGauge.ready = true;
      }
      delta.highlights.push({ kind: "buff", label: "疾步脱身 · 下站旅途 +30", accent: "sea" });
      delta.text = `你抛下 ${paid} 金币引开兽群，趁机快步抄近道前行，下一次旅途进度大幅推进（+30）。`;
      return { won: true, stamp: "破财提速", nextNode: null };
    },
  },

  /* 18. 迷雾森林的旧猎人阵 */
  {
    id: "fog_trap_snare",
    title: "迷雾森林的旧猎人阵",
    subtitle: "白雾林道 · 残存阵纹",
    tier: "twist",
    nature: "negative",
    mood: "danger",
    cardId: "1025",
    steps: 1,
    weight: () => 15,
    renderNode(_state, ctx) {
      const markBest = hasActiveCard(ctx, "011");
      const hasArmor = hasActiveCard(ctx, "085") || hasActiveCard(ctx, "083") || hasActiveCard(ctx, "019") || Boolean(ctx.mods?.immuneEventNegative);
      const hasDarkJade = hasActiveCard(ctx, "073") || Boolean(ctx.mods?.hasDarkJade);
      const hasRelegate = spellCopiesLeft(ctx, "1012") > 0;
      const deckCands = buildCandidates(ctx, "deckable_card");

      const choices: JourneyChoiceView[] = [];
      if ((hasArmor || hasDarkJade) && deckCands.length > 0) {
        const heroId = hasDarkJade ? "073" : hasActiveCard(ctx, "085") ? "085" : hasActiveCard(ctx, "083") ? "083" : "019";
        choices.push({
          id: "shield_claim",
          label: `借助「${cardName(heroId)}」护身，径直步入阵眼拾取核心`,
          costs: [],
          rewards: [],
          chance: null,
          continues: false,
          enabled: true,
          reason: null,
          recommended: markBest,
          targetMode: "deckable_card",
          targetPrompt: "你要让哪张卡吸收阵眼发光核心？",
          targetCandidates: deckCands,
        });
      } else if (hasRelegate) {
        choices.push({
          id: "relegate_trapper",
          label: "朝雾中晃动的树影甩出「左迁」",
          costs: [{ kind: "spell", spellId: "1012" }],
          rewards: [],
          chance: null,
          continues: false,
          enabled: true,
          reason: null,
          recommended: markBest,
        });
      }
      const exitCost = Math.min(ctx.coins, 10);
      choices.push(
        {
          id: "disarm_array",
          label: "蹲下身，屏息徒手拆解脚下的念力阵纹",
          costs: [],
          rewards: [],
          chance: null,
          continues: false,
          enabled: true,
          reason: null,
          recommended: false,
        },
        {
          id: "careful_exit",
          label: "请雾边老向导带路，稳妥绕出这片林道",
          costs: exitCost > 0 ? [{ kind: "coins", amount: exitCost }] : [],
          rewards: [],
          chance: null,
          continues: false,
          enabled: true,
          reason: null,
          recommended: false,
        },
      );
      return {
        narration: "白雾骤然笼罩林道，脚下亮起一枚残存念力的猎人绊脚阵——阵眼深处隐约封着一颗发光的核心，林影里似乎还藏着动静。",
        choices,
      };
    },
    resolveChoice(_state, choiceId, targetCardId, ctx, delta) {
      if (choiceId === "shield_claim") {
        const tid = resolveTargetCard(ctx, "deckable_card", targetCardId);
        const res = tid ? applyGrantAffix(ctx, delta, tid) : null;
        delta.text = res
          ? `护身秘宝替你稳稳挡开阵法反噬，你从容拾起阵眼核心，为「${res.cardName}」铭刻了【${res.affix.short}】！`
          : "护身秘宝稳稳挡开了白雾陷阱！";
        return { won: true, stamp: "阵眼夺核", nextNode: null };
      }
      if (choiceId === "relegate_trapper") {
        consumeSpellCopy(ctx, "1012");
        delta.freePacks.relic = (delta.freePacks.relic || 0) + 1;
        delta.packs.push("relic");
        delta.text = "一记「左迁」精准把暗处设伏的猎人拍飞十里外！你顺手捡走他掉落的基础包券 ×1！";
        return { won: true, stamp: "左迁反杀", nextNode: null };
      }
      if (choiceId === "disarm_array") {
        if (ctx.random() < 0.62) {
          const sp1 = pickRandomSpellId(ctx.random, ctx);
          const sp2 = pickRandomSpellId(ctx.random, ctx);
          applyGrantCard(ctx, delta, sp1, "normal");
          applyGrantCard(ctx, delta, sp2, "normal");
          delta.text = `阵纹应声瓦解！你从阵脚拆出「${cardName(sp1)}」与「${cardName(sp2)}」两张咒语卡！`;
          return { won: true, stamp: "拆阵成功", nextNode: null };
        }
        const lost = Math.min(ctx.coins, 15);
        delta.coins -= lost;
        delta.text = `阵纹突然反冲，你翻身滚出雾区，仓促间遗落了 ${lost} 金币。`;
        return { won: false, stamp: "触阵受挫", nextNode: null };
      }
      const paid = Math.min(ctx.coins, 10);
      delta.coins -= paid;
      if (ctx.bookState.eventGauge) ctx.bookState.eventGauge.lockedNextType = "fortune";
      delta.highlights.push({ kind: "buff", label: "避雾绕行 · 下站必为福缘", accent: "sea" });
      delta.text = `老向导收下 ${paid} 金币带你安全绕出迷雾，并指明了一条绝佳去处——下一站必遇福缘奇遇。`;
      return { won: true, stamp: "绕雾择吉", nextNode: null };
    },
  },

  /* 19. 原作彩蛋 · 草原上的红白泡泡马（白泡用绝、红泡用缠！） */
  {
    id: "bubble_horse_meadow",
    title: "草原上的双色泡泡马",
    subtitle: "玛莎多拉荒原 · 奇兽挡道",
    tier: "common",
    nature: "fortune",
    mood: "sanctuary",
    cardId: "585",
    steps: 1,
    weight: () => 15,
    renderNode(state, ctx) {
      const markBest = hasActiveCard(ctx, "011");
      const deckCands = buildCandidates(ctx, "deckable_card");
      const isWhiteWave = state.seed % 2 === 0;
      const choices: JourneyChoiceView[] = [
        {
          id: "zetsu_pass",
          label: "收敛周身念气，屏息贴地穿行",
          costs: [],
          rewards: [],
          chance: null,
          continues: false,
          enabled: deckCands.length > 0,
          reason: deckCands.length > 0 ? null : "暂无可用卡牌",
          recommended: markBest && isWhiteWave,
          targetMode: "deckable_card",
          targetPrompt: "若顺利靠近泡泡马，你想让哪张卡承接它的念力微光？",
          targetCandidates: deckCands,
        },
        {
          id: "ten_charge",
          label: "鼓起周身念气，正面顶着气泡冲过去",
          costs: [],
          rewards: [],
          chance: null,
          continues: false,
          enabled: deckCands.length > 0,
          reason: deckCands.length > 0 ? null : "暂无可用卡牌",
          recommended: markBest && !isWhiteWave,
          targetMode: "deckable_card",
          targetPrompt: "若顺利靠近泡泡马，你想让哪张卡承接它的念力微光？",
          targetCandidates: deckCands,
        },
        {
          id: "skirt_meadow",
          label: "不急着硬闯，绕开草坡慢慢前行",
          costs: [],
          rewards: [],
          chance: null,
          continues: false,
          enabled: true,
          reason: null,
          recommended: false,
        },
      ];
      return {
        narration: isWhiteWave
          ? "青草坡上奔过一匹吐着红白双色气泡的骏马，此刻正迎面吹来一整片泛着冷光的纯白气泡！"
          : "青草坡上奔过一匹吐着红白双色气泡的骏马，此刻正迎面吹来一整片艳得刺眼的赤红气泡！",
        choices: rotateChoicesBySeed(choices, state.seed),
      };
    },
    resolveChoice(state, choiceId, targetCardId, ctx, delta) {
      if (choiceId === "skirt_meadow") {
        const sp = pickRandomSpellId(ctx.random, ctx);
        applyGrantCard(ctx, delta, sp, "normal");
        delta.text = `你从容绕开翻涌的气泡群，顺手在草坡边拾得一张「${cardName(sp)}」咒语卡。`;
        return { won: true, stamp: "从容绕道", nextNode: null };
      }
      const isWhiteWave = state.seed % 2 === 0;
      const nailedCanon = (isWhiteWave && choiceId === "zetsu_pass") || (!isWhiteWave && choiceId === "ten_charge");
      if (nailedCanon) {
        const tid = resolveTargetCard(ctx, "deckable_card", targetCardId);
        const res = tid ? applyGrantAffix(ctx, delta, tid, { minRank: "S" }) : null;
        delta.text = isWhiteWave
          ? `白泡遇念即爆，你果断以「绝」藏匿气息，所有白泡竟擦肩而过！泡泡马温顺地蹭了蹭卡面，「${res?.cardName || "卡牌"}」觉醒【${res?.affix.short || "S 词条"}】！`
          : `红泡只对念气之外的一切爆炸，你果断以「缠」护体直冲破阵！泡泡马欢快长嘶，「${res?.cardName || "卡牌"}」觉醒【${res?.affix.short || "S 词条"}】！`;
        return { won: true, stamp: "完美破泡", nextNode: null };
      }
      const coins = scaleRewardCoins(12, ctx);
      delta.coins += coins;
      delta.text = isWhiteWave
        ? `砰！纯白气泡一触到外放的念气便接连炸开（看来白泡得敛息「绝」才能穿过）。你翻滚起身，好在草窝里震出 ${coins} 金币。`
        : `砰！收敛气息反而让赤红气泡贴身炸响（看来红泡必须鼓起念气「缠」才能硬顶）。你灰头土脸拍拍土，顺手捡起 ${coins} 金币。`;
      return { won: false, stamp: "泡影一震", nextNode: null };
    },
  },

  /* 20. 原作彩蛋 · 林间空甲的虚张声势（711 遥控鼠：凝视草丛大喝直接吓晕！） */
  {
    id: "radio_rat_armor",
    title: "林间空甲的虚张声势",
    subtitle: "荒野密林 · 僵硬重甲",
    tier: "common",
    nature: "fortune",
    mood: "gold",
    cardId: "711",
    steps: 1,
    weight: () => 15,
    renderNode(_state, ctx) {
      const markBest = hasActiveCard(ctx, "011");
      const deckCands = buildCandidates(ctx, "deckable_card");
      const upgCands = buildCandidates(ctx, "upgradable_affix");
      const growthCands = buildCandidates(ctx, "growth_card");
      const choices: JourneyChoiceView[] = [
        {
          id: "gyo_shout",
          label: "无视高大铠甲，凝神望向它脚边的草丛大喝一声",
          costs: [],
          rewards: [],
          chance: null,
          continues: false,
          enabled: deckCands.length > 0,
          reason: deckCands.length > 0 ? null : "暂无可用卡牌",
          recommended: markBest,
          targetMode: upgCands.length > 0 ? "upgradable_affix" : "deckable_card",
          targetPrompt: "若看穿空甲后的秘密，你想强化哪张卡牌？",
          targetCandidates: upgCands.length > 0 ? upgCands : deckCands,
        },
        {
          id: "smash_armor",
          label: "迎着巨盾正面强攻，把重甲掀翻在地",
          costs: [],
          rewards: [],
          chance: null,
          continues: false,
          enabled: true,
          reason: null,
          recommended: false,
        },
        {
          id: "sneak_past",
          label: "不动声色绕到树后，从侧面溜过去",
          costs: [],
          rewards: [],
          chance: null,
          continues: false,
          enabled: true,
          reason: null,
          recommended: false,
          targetMode: growthCands.length > 0 ? "growth_card" : null,
          targetPrompt: "你想让哪张卡顺路汲取林间灵感？",
          targetCandidates: growthCands,
        },
      ];
      return {
        narration: "林间小径突然冲出一具挥舞巨盾的蓝色重甲，气势汹汹拦在路中——可铠甲关节的动作隐约有些僵硬，草丛后似乎还传出细微的窸窣声。",
        choices: rotateChoicesBySeed(choices, _state.seed),
      };
    },
    resolveChoice(_state, choiceId, targetCardId, ctx, delta) {
      if (choiceId === "gyo_shout") {
        const upgCands = buildCandidates(ctx, "upgradable_affix");
        const tid = resolveTargetCard(ctx, upgCands.length > 0 ? "upgradable_affix" : "deckable_card", targetCardId);
        const res = tid ? applyUpgradeAffix(ctx, delta, tid, 1) : null;
        delta.text = res
          ? `你用「凝」一眼识破念线，朝靴边草丛猛然大喝——躲在背后操纵空甲的胆小「遥控鼠」吓得当场翻白眼晕倒！散落空甲里滚出珍稀念核，「${res.cardName}」词条晋升至【${res.affix.short}】！`
          : "胆小的「遥控鼠」被当场吓晕，空甲哗啦散落一地！";
        return { won: true, stamp: "凝眼识破", nextNode: null };
      }
      if (choiceId === "smash_armor") {
        const coins = scaleRewardCoins(60, ctx);
        delta.coins += coins;
        delta.text = `你一拳把空铠甲砸得四分五裂，草丛里的粉色小老鼠早就趁乱溜远了——从空甲暗格里哗啦滚出 ${coins} 金币！`;
        return { won: true, stamp: "砸散空甲", nextNode: null };
      }
      const tid = resolveTargetCard(ctx, "growth_card", targetCardId);
      if (tid) {
        applyCardExp(ctx, delta, tid, 4);
        delta.text = `你悄然从树影绕过，暗中观察空甲的念力走线让「${cardName(tid)}」大有所悟！`;
      } else {
        const coins = scaleRewardCoins(42, ctx);
        delta.coins += coins;
        delta.text = `你从树后灵巧绕过重甲，在林边拾得 ${coins} 金币！`;
      }
      return { won: true, stamp: "灵巧绕行", nextNode: null };
    },
  },

  /* 21. 原作彩蛋 · 寿富拉比灯塔的海岸之约（磊札躲避球 & 1039 同行 15 人集结！） */
  {
    id: "soufrabi_lighthouse_dodgeball",
    title: "寿富拉比灯塔的海岸之约",
    subtitle: "港城灯塔 · 魁梧守关人",
    tier: "rare",
    nature: "fortune",
    mood: "sanctuary",
    cardId: "002",
    useParallax: false,
    steps: 1,
    // Driven directly as Endgame Main Story Chapter `story_soufrabi_dodgeball` (zero random early-game misfire).
    weight: () => 0,
    renderNode(_state, ctx) {
      const markBest = hasActiveCard(ctx, "011");
      const deckCands = buildCandidates(ctx, "deckable_card");
      const upgCands = buildCandidates(ctx, "upgradable_affix");
      const growthCands = buildCandidates(ctx, "growth_card");
      const hasAccompany = spellCopiesLeft(ctx, "1039") > 0;

      const firstChoice: JourneyChoiceView =
        hasAccompany && deckCands.length > 0
          ? {
              id: "accompany_catch",
              label: "发动「同行」唤来整支猎人小队，合力硬接这一球！",
              costs: [{ kind: "spell", spellId: "1039" }],
              rewards: [],
              chance: null,
              continues: false,
              enabled: true,
              reason: null,
              recommended: markBest,
              targetMode: "deckable_card",
              targetPrompt: "若联手接下全力发球，你想让哪张卡承接海岸馈赠？",
              targetCandidates: deckCands,
            }
          : {
              id: "team_brace",
              label: "扎稳马步屏息蓄力，与同伴并肩正面硬接这一球！",
              costs: [],
              rewards: [],
              chance: null,
              continues: false,
              enabled: deckCands.length > 0,
              reason: deckCands.length > 0 ? null : "暂无可用卡牌",
              recommended: markBest,
              targetMode: upgCands.length > 0 ? "upgradable_affix" : "deckable_card",
              targetPrompt: "若稳稳接下发球，你想强化哪张卡牌？",
              targetCandidates: upgCands.length > 0 ? upgCands : deckCands,
            };

      const choices: JourneyChoiceView[] = [
        firstChoice,
        {
          id: "dodge_ball",
          label: "算准落点翻滚闪避，试图卸力把球引出界外",
          costs: [],
          rewards: [],
          chance: null,
          continues: false,
          enabled: true,
          reason: null,
          recommended: false,
        },
        {
          id: "ask_emission",
          label: "抱拳致意，借机向守关人请教念力发劲的诀窍",
          costs: [],
          rewards: [],
          chance: null,
          continues: false,
          enabled: growthCands.length > 0,
          reason: growthCands.length > 0 ? null : "所有成长卡均已满级",
          recommended: false,
          targetMode: "growth_card",
          targetPrompt: "你要让哪张卡领悟放出系发劲要领？",
          targetCandidates: growthCands,
        },
        {
          id: "ask_court_bystander",
          label: "我帮排球场路人把滚远的球捡回",
          costs: [],
          rewards: [],
          chance: null,
          continues: false,
          enabled: true,
          reason: null,
          recommended: false,
        },
      ];
      return {
        narration: "海岸灯塔下，魁梧的守关人单手托着念气翻涌的排球笑道：「想拿秘宝？接下我这一球就行。」",
        choices,
      };
    },
    resolveChoice(_state, choiceId, targetCardId, ctx, delta) {
      if (choiceId === "accompany_catch") {
        consumeSpellCopy(ctx, "1039");
        const tid = resolveTargetCard(ctx, "deckable_card", targetCardId);
        const res = tid ? applyGrantAffix(ctx, delta, tid, { forcedRank: "SS" }) : null;
        delta.text = res
          ? `「同行」瞬间集结起十五人小队，众人背脊相抵硬生生接住了守关人足以击穿礁石的绝杀球！他畅快大笑「真像我那位老朋友的风格」——「${res.cardName}」直接觉醒至高【${res.affix.short}】！`
          : "十五人小队合力接下全力一击，守关人畅快大笑！";
        return { won: true, stamp: "完全接杀 · SS", nextNode: null };
      }
      if (choiceId === "team_brace") {
        if (ctx.random() < 0.75) {
          const upgCands = buildCandidates(ctx, "upgradable_affix");
          const tid = resolveTargetCard(ctx, upgCands.length > 0 ? "upgradable_affix" : "deckable_card", targetCardId);
          const res = tid ? applyUpgradeAffix(ctx, delta, tid, 1) : null;
          delta.text = res
            ? `双手虎口发麻，你竟真的顶着呼啸念风稳稳抱住了来球！守关人点头赞许，「${res.cardName}」的词条永久跃升至【${res.affix.short}】！`
            : "你硬生生抱住了全力一击，赢得守关人赞许！";
          return { won: true, stamp: "硬接绝杀", nextNode: null };
        }
        const coins = scaleRewardCoins(22, ctx);
        delta.coins += coins;
        delta.text = `惊人球劲把你震退三步，守关人笑着抛来 ${coins} 金币：「胆魄够足，下次凑齐人手再来接我全力一球！」`;
        return { won: false, stamp: "气劲震退", nextNode: null };
      }
      if (choiceId === "dodge_ball") {
        const sp = pickRandomSpellId(ctx.random, ctx);
        applyGrantCard(ctx, delta, sp, "normal");
        delta.text = `排球竟在半空诡异折返擦过鞋尖出界！守关人笑道「靠躲可赢不了我的游戏」，但你顺手拾起场边遗落的「${cardName(sp)}」。`;
        return { won: true, stamp: "险险闪过", nextNode: null };
      }
      if (choiceId === "ask_court_bystander") {
        const found = grantCommonTravelFind(ctx, delta);
        const noun = found.kind === "card" ? "普通基础卡" : found.kind === "spell" ? "常见咒语" : "黄莺糖补给";
        delta.text = `你替场边路人把滚远的排球捡回，他顺手从看台补给箱里递来一份${noun}「${cardName(found.id)}」：「先熟悉场地，再去接那一球吧。」`;
        return { won: true, stamp: "球场相助", nextNode: null };
      }
      if (choiceId === "ask_emission") {
        const tid = resolveTargetCard(ctx, "growth_card", targetCardId);
        if (tid) applyCardExp(ctx, delta, tid, 3);
        delta.text = `守关人饶有兴致地示范了放出系发劲法门，「${tid ? cardName(tid) : "卡牌"}」豁然开朗！`;
        return { won: true, stamp: "名师指点", nextNode: null };
      }
      delta.text = "你向守关人道谢，记下球场的风向与落点，带着这份实用经验继续赶路。";
      return { won: true, stamp: "熟悉场地", nextNode: null };
    },
  },

  /* 22. 原作彩蛋 · 安多奇拔的大胃王赌约（1217 加路加打：用「练」燃脂狂炫巨无霸意面！） */
  {
    id: "antokiba_spaghetti_feast",
    title: "安多奇拔的大胃王赌约",
    subtitle: "悬赏都市 · 猫咪餐馆",
    tier: "common",
    nature: "fortune",
    mood: "gold",
    cardId: "1217",
    steps: 1,
    weight: () => 15,
    renderNode(_state, ctx) {
      const markBest = hasActiveCard(ctx, "011");
      const deckCands = buildCandidates(ctx, "deckable_card");
      const choices: JourneyChoiceView[] = [
        {
          id: "ren_feast",
          label: "运转「练」催动全身代谢，一口气埋头狂炫到底！",
          costs: [],
          rewards: [],
          chance: null,
          continues: false,
          enabled: deckCands.length > 0,
          reason: deckCands.length > 0 ? null : "暂无可用卡牌",
          recommended: markBest,
          targetMode: "deckable_card",
          targetPrompt: "若成功清盘抱走头奖，你想把珍藏念光赠给哪张卡？",
          targetCandidates: deckCands,
        },
        {
          id: "pace_eat",
          label: "细嚼慢咽稳着节奏，能吃多少算多少",
          costs: [],
          rewards: [],
          chance: null,
          continues: false,
          enabled: true,
          reason: null,
          recommended: false,
        },
        {
          id: "buy_soup",
          label: "谢绝挑战，顺手买份招牌鱼汤打包上路",
          costs: [{ kind: "coins", amount: 12 }],
          rewards: [],
          chance: null,
          continues: false,
          enabled: ctx.coins >= 12,
          reason: ctx.coins < 12 ? "金币不足（需要 12）" : null,
          recommended: false,
        },
      ];
      return {
        narration: "猫咪餐馆端出一座小山高的意面。老板娘晃着怀表笑道：「半小时吃光免单送大奖，吃不完照价付钱。」",
        choices: rotateChoicesBySeed(choices, _state.seed),
      };
    },
    resolveChoice(_state, choiceId, targetCardId, ctx, delta) {
      if (choiceId === "ren_feast") {
        const tid = resolveTargetCard(ctx, "deckable_card", targetCardId);
        const isSS = ctx.random() < 0.15;
        const res = tid ? applyGrantAffix(ctx, delta, tid, { forcedRank: isSS ? "SS" : "S" }) : null;
        delta.text = res
          ? `周身「练」全速运转燃烧热量，你竟在最后一秒将整座面山清得干干净净！全场食客鼓掌欢呼，老板娘奉上珍藏赏礼，「${res.cardName}」觉醒【${res.affix.short}】！`
          : "你在最后一秒惊险清盘，赢得全馆喝彩！";
        return { won: true, stamp: isSS ? "大胃王 · SS" : "三十秒清盘", nextNode: null };
      }
      if (choiceId === "pace_eat") {
        if (ctx.owned.has("066")) {
          const packId = (ctx.bookState.unlockedPacks || []).includes("pure_slot") ? "pure_slot" : "relic";
          delta.freePacks[packId] = (delta.freePacks[packId] || 0) + 2;
          delta.packs.push(packId, packId);
          delta.text = `眼看时间快到，你悄悄含了口「魔女的瘦身药」瞬间清空胃袋，惊险完赛抱走 2 张${findLadderPack(packId)?.name || "卡包"}券！`;
          return { won: true, stamp: "瘦身奇招", nextNode: null };
        }
        const coins = scaleRewardCoins(48, ctx);
        delta.coins += coins;
        delta.text = `虽然没能独吞头奖，但你稳健吃掉大半座面山，老板娘乐得送上 ${coins} 金币参与奖！`;
        return { won: true, stamp: "稳健完赛", nextNode: null };
      }
      delta.coins -= 12;
      applyShortenSanctuariesAndCooldowns(ctx, delta, 5, true);
      delta.text = "热腾腾的加路加打鱼汤下肚瞬间驱散疲惫：工作台所有短冷却清零，圣殿与回收屋一口气快进 5 小时！";
      return { won: true, stamp: "鱼汤回元", nextNode: null };
    },
  },

  /* 23. 原作彩蛋 · 恋爱都市爱爱的转角邂逅（少女叼吐司 & 遮阳伞下玩扑克的西索！） */
  {
    id: "aiai_city_of_love",
    title: "恋爱都市爱爱的转角邂逅",
    subtitle: "爱爱大道 · 粉红浮云",
    tier: "common",
    nature: "fortune",
    mood: "casino",
    cardId: "018",
    steps: 1,
    weight: () => 14,
    renderNode(_state, ctx) {
      const markBest = hasActiveCard(ctx, "011");
      const deckCands = buildCandidates(ctx, "deckable_card");
      const choices: JourneyChoiceView[] = [
        {
          id: "catch_toast_girl",
          label: "伸手稳稳扶住叼吐司的少女，接下这场偶像剧剧本",
          costs: [],
          rewards: [],
          chance: null,
          continues: false,
          enabled: true,
          reason: null,
          recommended: false,
        },
        {
          id: "approach_card_man",
          label: "无视转角桃色风波，径直走向遮阳伞下玩扑克的怪客",
          costs: [],
          rewards: [],
          chance: null,
          continues: false,
          enabled: deckCands.length > 0,
          reason: deckCands.length > 0 ? null : "暂无可用卡牌",
          recommended: markBest,
          targetMode: "deckable_card",
          targetPrompt: "怪客指尖挑着扑克打量你的书册，你要递出哪张卡？",
          targetCandidates: deckCands,
        },
        {
          id: "sprint_through_aiai",
          label: "低头快步穿过粉红大道，只想赶紧前往下一站",
          costs: [],
          rewards: [],
          chance: null,
          continues: false,
          enabled: true,
          reason: null,
          recommended: false,
        },
      ];
      return {
        narration: "街角叼着吐司的少女险些撞进怀里，对面伞下把玩扑克的怪客正眯眼朝你轻笑。",
        choices: rotateChoicesBySeed(choices, _state.seed),
      };
    },
    resolveChoice(_state, choiceId, targetCardId, ctx, delta) {
      if (choiceId === "catch_toast_girl") {
        const packId = (ctx.bookState.unlockedPacks || []).includes("pure_slot") ? "pure_slot" : "relic";
        if (ctx.owned.has("071") || ctx.owned.has("064")) {
          delta.freePacks[packId] = (delta.freePacks[packId] || 0) + 2;
          delta.packs.push(packId, packId);
          delta.text = `身上隐约散发的迷人气息让整条街的少女都围了上来！你在鲜花与欢呼中收下 2 张${findLadderPack(packId)?.name || "卡包"}券！`;
          return { won: true, stamp: "万人迷剧本", nextNode: null };
        }
        delta.freePacks[packId] = (delta.freePacks[packId] || 0) + 1;
        delta.packs.push(packId);
        delta.text = `少女红着脸道谢，塞给你一只贴满爱心的信封——拆开竟是 1 张${findLadderPack(packId)?.name || "卡包"}券！`;
        return { won: true, stamp: "心动谢礼", nextNode: null };
      }
      if (choiceId === "approach_card_man") {
        const tid = resolveTargetCard(ctx, "deckable_card", targetCardId);
        const hasExorciseHint = spellCopiesLeft(ctx, "1034") > 0;
        const res = tid ? applyGrantAffix(ctx, delta, tid, hasExorciseHint ? { minRank: "S" } : {}) : null;
        delta.text = hasExorciseHint
          ? `他指尖弹出一张带着微妙粘性的红心扑克，眸光骤亮：「哦呀……你身上竟带着「净化」除念的气息呢。这颗果实值得好好栽培。」——「${res?.cardName || "卡牌"}」觉醒【${res?.affix.short || "S 词条"}】！`
          : `高挑怪客用扑克轻点卡面，带着伸缩自在般的诡异微光轻笑：「不错的新芽，期待你成熟的那天。」——「${res?.cardName || "卡牌"}」觉醒【${res?.affix.short || "词条"}】！`;
        return { won: true, stamp: "红心轻点", nextNode: null };
      }
      applyExtraPackCard(ctx, delta, 2, "爱爱疾走");
      delta.text = "你一路闪过七场转角偶遇与三份情书拦截，健步如飞冲出爱爱城门：下次商店拆包必多开 +2 张卡！";
      return { won: true, stamp: "钢铁直行", nextNode: null };
    },
  },

  /* 24. 原作彩蛋 · 荒村病榻的慷慨托付（163 生病的村民 → 善缘赠 075 奇运亚历山大变色石！） */
  {
    id: "sick_village_charity",
    title: "荒村病榻的慷慨托付",
    subtitle: "暮色荒村 · 虚弱求助",
    tier: "common",
    nature: "fortune",
    mood: "gold",
    cardId: "163",
    steps: 1,
    weight: () => 12,
    renderNode(_state, ctx) {
      const markBest = hasActiveCard(ctx, "011");
      const hasAngel = ctx.owned.has("017");
      const hasPaladin = hasActiveCard(ctx, "084");
      const hasRevivalPotion = consumableCopiesLeft(ctx, "065") > 0;
      const spareAll = totalSpareDuplicateCount(ctx, false);
      const deckCands = buildCandidates(ctx, "deckable_card");
      const upgCands = buildCandidates(ctx, "upgradable_affix");

      const hasAlexandrite = ctx.owned.has("075");
      const firstChoice: JourneyChoiceView =
        (hasAngel || hasPaladin || hasRevivalPotion)
          ? {
              id: "miracle_cure",
              label: hasAngel
                ? "唤出「大天使的气息」温润愈息，替整座村落驱散病痛"
                : hasPaladin
                  ? "取下「圣骑士的首饰」轻触病榻，替村民净去疫病"
                  : "使用「065 魔女的回春药」为病村熬药，替整座村落驱散病痛",
              costs: hasAngel || hasPaladin ? [] : [{ kind: "card", cardId: "065", label: "消耗回春药 1 粒" }],
              rewards: [],
              chance: null,
              continues: false,
              enabled: !hasAlexandrite || deckCands.length > 0,
              reason: null,
              recommended: markBest,
              targetMode: hasAlexandrite ? (upgCands.length > 0 ? "upgradable_affix" : "deckable_card") : null,
              targetPrompt: hasAlexandrite ? "若全村痊愈回赠厚礼，你想让哪张卡承接祝福？" : null,
              targetCandidates: hasAlexandrite ? (upgCands.length > 0 ? upgCands : deckCands) : [],
            }
          : {
              id: "donate_coins",
              label: "二话不说掏出一袋盘缠，留给老村长抓药救急",
              costs: [{ kind: "coins", amount: 30 }],
              rewards: [],
              chance: null,
              continues: false,
              enabled: ctx.coins >= 30 && (!hasAlexandrite || deckCands.length > 0),
              reason: ctx.coins < 30 ? "金币不足（需要 30）" : null,
              recommended: markBest && ctx.coins >= 30,
              targetMode: hasAlexandrite ? "deckable_card" : null,
              targetPrompt: hasAlexandrite ? "若村民感激回赠信物，你想用在哪张卡牌上？" : null,
              targetCandidates: hasAlexandrite ? deckCands : [],
            };

      const choices: JourneyChoiceView[] = [
        firstChoice,
        {
          id: "donate_dups",
          label: "留下 2 张多余重复卡，托老村长去集市变现买药",
          costs: [{ kind: "dupCost", amount: 2, label: "多余重复卡 ×2" }],
          rewards: [],
          chance: null,
          continues: false,
          enabled: spareAll >= 2,
          reason: spareAll < 2 ? `多余重复卡不足（当前 ${spareAll}/2）` : null,
          recommended: false,
        },
        {
          id: "leave_village",
          label: "爱莫能助，轻叹一声悄然离开村落",
          costs: [],
          rewards: [],
          chance: null,
          continues: false,
          enabled: true,
          reason: null,
          recommended: false,
        },
      ];
      return {
        narration: "暮色里的荒村传来虚弱咳嗽声。老村长红着眼眶望向你：「实在拿不出报酬，只求借些盘缠买药。」",
        choices,
      };
    },
    resolveChoice(_state, choiceId, targetCardId, ctx, delta) {
      if (choiceId === "miracle_cure") {
        const usedAngel = ctx.owned.has("017");
        const usedPaladin = hasActiveCard(ctx, "084");
        const usedRevivalPotion = !usedAngel && !usedPaladin && consumableCopiesLeft(ctx, "065") > 0;
        if (usedRevivalPotion) {
          const potion = useConsumableCard(
            ctx.bookState,
            { cardId: "065" },
            { now: ctx.now, ownedCardIds: ctx.owned, altCardIds: ctx.alts, collection: ctx.collection },
          );
          if (!ctx.bookState.villagerHealed && !ctx.owned.has("263")) {
            ctx.bookState.villagerHealed = true;
            applyGrantCard(ctx, delta, "263", "normal");
            delta.coins += 25;
            delta.text = `你用「065 魔女的回春药」熬出清亮药汤，${potion.statusText}。病村终于恢复生气，老村长将「263 健康的村民」托付给你，并送上 25 金币谢礼！`;
          } else {
            delta.text = `你用「065 魔女的回春药」熬药救急，${potion.statusText}。村民们已经康复，仍郑重向你道谢。`;
          }
          return { won: true, stamp: "药到病除", nextNode: null };
        }
        if (!ctx.owned.has("075")) {
          applyGrantCard(ctx, delta, "075", "normal");
          delta.text = `${usedAngel ? "「大天使的气息」" : "「圣骑士的首饰」"}瞬间令整座村落转危为安！喜极而泣的村民捧出世代珍藏的「075 奇运亚历山大变色石」赠予你！`;
          return { won: true, stamp: "善缘奇宝", nextNode: null };
        }
        const upgCands = buildCandidates(ctx, "upgradable_affix");
        const tid = resolveTargetCard(ctx, upgCands.length > 0 ? "upgradable_affix" : "deckable_card", targetCardId);
        const res = tid ? applyUpgradeAffix(ctx, delta, tid, 1) : null;
        delta.text = `${usedAngel ? "「大天使的气息」" : "「圣骑士的首饰」"}驱散了笼罩荒村的病气！全村康健后送上祖传星辉印记${res ? `，「${res.cardName}」的词条永久晋升至【${res.affix.short}】` : ""}！`;
        return { won: true, stamp: "妙手回春", nextNode: null };
      }
      if (choiceId === "donate_coins") {
        delta.coins -= 30;
        if (!ctx.owned.has("075")) {
          applyGrantCard(ctx, delta, "075", "normal");
          delta.text = "村民们含泪买回草药一夜好转！临别时老村长郑重将村中秘藏的「075 奇运亚历山大变色石」塞进你掌心——善意终有奇运回响！";
          return { won: true, stamp: "善缘奇宝", nextNode: null };
        }
        const tid = resolveTargetCard(ctx, "deckable_card", targetCardId);
        const res = tid ? applyGrantAffix(ctx, delta, tid, { minRank: "S" }) : null;
        delta.text = `不求回报的慷慨解囊救活了整座村落！村民捧出祖传念核相赠${res ? `，「${res.cardName}」铭刻了【${res.affix.short}】` : ""}！`;
        return { won: true, stamp: "善意回响", nextNode: null };
      }
      if (choiceId === "donate_dups") {
        const spent = spendSpareDuplicates(ctx, delta, 2, false);
        const revivalStock = ctx.bookState.consumables?.["065"];
        const canLeaveStableMedicineSource =
          !ctx.owned.has("065") ||
          (!isLockedByRepairShop(ctx.bookState, "065") && Boolean(revivalStock) && int(revivalStock?.remaining) <= 0);
        if (canLeaveStableMedicineSource) {
          applyGrantCard(ctx, delta, "065", "normal");
          delta.text = `老村长拿你的多余卡牌（${spent.join("、")}）换回一批药材，病村暂时稳定下来；作为回礼，他把可在回收屋补充的「065 魔女的回春药」交给你，等你真正服下药汤时再完成治愈。`;
          return { won: true, stamp: "药源续上", nextNode: null };
        }
        const unowned = pickUnownedSlotCard(ctx, ["A", "B", "C"]);
        if (unowned) {
          applyGrantCard(ctx, delta, unowned, "normal");
          delta.text = `老村长拿你的多余卡牌（${spent.join("、")}）换回草药，全村康复后把珍藏的未收录新卡「${cardName(unowned)}」赠予你！`;
        } else {
          const packId = (ctx.bookState.unlockedPacks || []).includes("pure_slot") ? "pure_slot" : "relic";
          delta.freePacks[packId] = (delta.freePacks[packId] || 0) + 1;
          delta.packs.push(packId);
          delta.text = `全村康复后诚挚致谢，集资为你送来 1 张${findLadderPack(packId)?.name || "卡包"}券！`;
        }
        return { won: true, stamp: "全村谢礼", nextNode: null };
      }
      if (ctx.bookState.eventGauge) {
        const cur = int(ctx.bookState.eventGauge.current);
        const max = Math.max(10, int(ctx.bookState.eventGauge.max, 100));
        ctx.bookState.eventGauge.current = Math.min(max, cur + 20);
        if (ctx.bookState.eventGauge.current >= max) ctx.bookState.eventGauge.ready = true;
      }
      delta.highlights.push({ kind: "buff", label: "沉默前行 · 下站旅途 +20", accent: "sea" });
      delta.text = "你沉默着加快脚程离开荒村，旅途进度默默向前推进了一截（+20）。";
      return { won: true, stamp: "悄然离去", nextNode: null };
    },
  },

  /* 25. 原作常驻解锁 · 悬赏都市安多奇拔的每日猜拳大会（解锁「地图」页面与八轮猜拳小游戏！） */
  {
    id: "antokiba_rps_invite",
    title: "悬赏都市的猜拳大会告示",
    subtitle: "安多奇拔 · 每日猜拳擂台",
    tier: "rare",
    nature: "fortune",
    mood: "gold",
    cardId: "083",
    useParallax: false,
    steps: 1,
    // Driven directly as Early-Mid Main Story Chapter `story_antokiba_rps` (guaranteed progression & veteran backfill).
    weight: () => 0,
    renderNode(_state, ctx) {
      const markBest = hasActiveCard(ctx, "011");
      const growthCands = buildCandidates(ctx, "growth_card");
      const choices: JourneyChoiceView[] = [
        {
          id: "sign_up_janken",
          label: "挤到报名台前签下名字，把安多奇拔赛场标进岛屿地图",
          costs: [],
          rewards: [],
          chance: null,
          continues: false,
          enabled: true,
          reason: null,
          recommended: markBest,
        },
        {
          id: "read_island_gazette",
          label: "从看台报童手里接过一份悬赏都市传闻小报",
          costs: [],
          rewards: [],
          chance: null,
          continues: false,
          enabled: true,
          reason: null,
          recommended: false,
        },
        {
          id: "sparring_warmup",
          label: "在擂台边和候场猎人猜拳热身，找找临场手感",
          costs: [],
          rewards: [],
          chance: null,
          continues: false,
          enabled: growthCands.length > 0,
          reason: growthCands.length > 0 ? null : "所有成长卡均已满级",
          recommended: false,
          targetMode: "growth_card",
          targetPrompt: "热身切磋的灵感，想让哪张卡牌先吸收？",
          targetCandidates: growthCands,
        },
      ];
      return {
        narration: "安多奇拔广场搭起绯红擂台。摇铃裁判高声宣告：「每日猜拳大会开锣，连胜八轮抱走今日秘宝！」",
        choices,
      };
    },
    resolveChoice(_state, choiceId, targetCardId, ctx, delta) {
      ctx.bookState.islandMap = unlockIslandMapState(ctx.bookState.islandMap, ctx.now, "antokiba_rps");
      delta.unlocksMap = true;
      delta.unlockedSiteId = "antokiba_rps";
      delta.unlockedSiteName = "安多奇拔 · 每日猜拳大会";
      if (choiceId === "sign_up_janken") {
        delta.highlights.push({
          kind: "unlock",
          cardId: "083",
          label: "永久解锁「地图」小游戏：安多奇拔每日猜拳大会",
          accent: "sun",
        });
        delta.text = "裁判在你的集卡册扉页盖下安多奇拔朱红印章——全新「地图」页面正式开启！随时前往地图登台参加八轮每日猜拳大会，连胜夺冠即可亲手揭晓今日冠军秘宝！";
        return { won: true, stamp: "地图开启", nextNode: null };
      }
      if (choiceId === "read_island_gazette") {
        const coins = scaleRewardCoins(24, ctx);
        delta.coins += coins;
        delta.text = `小报背面竟附着一张完整的贪婪之岛手绘地图（「地图」页面已永久开启！），报童还塞给你 ${coins} 金币的赛会宣传礼券——小报角落悄悄写着：「每日八轮擂台各有套路：前三轮按拳剑风出招，中段专克或模仿上一手，决赛刚铁口喊最初是石头却爱变招！」`;
        return { won: true, stamp: "地图与情报", nextNode: null };
      }
      const tid = resolveTargetCard(ctx, "growth_card", targetCardId);
      if (tid) applyCardExp(ctx, delta, tid, 2);
      delta.text = `几局畅快的热身猜拳打完，对方顺手在你的集卡册上标出了「地图」坐标（全新「地图」页面已永久开启！），${tid ? `「${cardName(tid)}」也在切磋中获得了经验` : "收获满满手感"}！`;
      return { won: true, stamp: "热身开图", nextNode: null };
    },
  },

  /* 26. 一次性中期奇遇 · 安多奇拔的交换店（开启地图常驻交换店，此后永不再现！） */
  {
    id: "antokiba_trade_invite",
    title: "安多奇拔的交换店",
    subtitle: "悬赏都市 · 街角秘店",
    tier: "rare",
    nature: "fortune",
    mood: "gold",
    cardId: "017",
    heroArtAsset: "/art/trade/banner.webp",
    sceneLabel: "悬赏都市 · 交换店",
    useParallax: false,
    steps: 1,
    weight: (ctx) => {
      const unlockedSites = ctx.bookState.islandMap?.unlockedSites || [];
      if (unlockedSites.includes("antokiba_trade")) return 0;
      if (!ctx.bookState.islandMap?.unlocked) return 0;
      const uniqueOwned = ctx.facts?.uniqueOwned ?? ctx.owned.size;
      const packs = Array.isArray(ctx.bookState.unlockedPacks) ? ctx.bookState.unlockedPacks : [];
      const eligible = uniqueOwned >= ANTOKIBA_TRADE_UNLOCK_CARDS || packs.includes("pure_slot") || packs.includes("rare");
      if (!eligible) return 0;
      return 24;
    },
    renderNode(_state, ctx) {
      const markBest = hasActiveCard(ctx, "011");
      const growthCands = buildCandidates(ctx, "growth_card");
      const choices: JourneyChoiceView[] = [
        {
          id: "register_trade_vip",
          label: "签下常客名册，把交换店标入地图并领取悬赏都市战书",
          costs: [],
          rewards: [],
          chance: null,
          continues: false,
          enabled: true,
          reason: null,
          recommended: markBest,
        },
        {
          id: "appraise_card_at_shop",
          label: "请老板品鉴一张随身藏卡，顺便打听压箱秘货",
          costs: [],
          rewards: [],
          chance: null,
          continues: false,
          enabled: growthCands.length > 0,
          reason: growthCands.length > 0 ? null : "所有成长卡均已满级",
          recommended: false,
          targetMode: "growth_card",
          targetPrompt: "想请交换店老板品鉴哪张随身藏卡？",
          targetCandidates: growthCands,
        },
        {
          id: "help_sort_crates",
          label: "帮老板清点刚卸下的珍品货箱再记下坐标",
          costs: [],
          rewards: [],
          chance: null,
          continues: false,
          enabled: true,
          reason: null,
          recommended: false,
        },
      ];
      return {
        narration: "街角交换店的老板擦着玻璃罩笑道：「以前也有两个少年问过路。把店标进地图吧，缺的卡随时来挑。」",
        choices,
      };
    },
    resolveChoice(_state, choiceId, targetCardId, ctx, delta) {
      ctx.bookState.islandMap = unlockIslandMapState(ctx.bookState.islandMap, ctx.now, "antokiba_trade");
      delta.unlocksMap = true;
      delta.unlockedSiteId = "antokiba_trade";
      delta.unlockedSiteName = "安多奇拔交换店";
      if (choiceId === "register_trade_vip") {
        issueAntokibaBountyInvitations(ctx.bookState);
        delta.highlights.push({
          kind: "unlock",
          cardId: "017",
          label: "永久解锁地图地点：安多奇拔交换店",
          accent: "sun",
        });
        delta.text = "老板在地图悬赏都市一角盖下「交换店」印章——地图地点「安多奇拔交换店」已永久开启！日后随时可从地图进店选购每日三张单卡与常驻秘宝（含「S03 幻梦演武镜」）；柜台还转交两封战书：赏金猎人的念战，以及炸弹魔的夺卡战。";
        return { won: true, stamp: "秘店开启", nextNode: null };
      }
      if (choiceId === "appraise_card_at_shop") {
        const tid = resolveTargetCard(ctx, "growth_card", targetCardId);
        if (tid) applyCardExp(ctx, delta, tid, 2);
        delta.text = `老板端详片刻连连赞叹${tid ? `，「${cardName(tid)}」在点拨下获得了经验` : ""}，并把「安多奇拔交换店」永久绘入你的岛屿地图，临别悄悄提醒：「柜台最里侧摆着『幻梦演武镜』『十连抽卡包解锁券』与『天堂制造』，攒够金币记得常来！」`;
        return { won: true, stamp: "名家点拨", nextNode: null };
      }
      const coins = scaleRewardCoins(24, ctx);
      delta.coins += coins;
      delta.text = `帮老板把沉甸甸的珍品货箱码齐后，他在你的地图上永久点亮了「安多奇拔交换店」，还塞给你 ${coins} 金币茶水费！`;
      return { won: true, stamp: "坐标绘入", nextNode: null };
    },
  },
];

const DYNAMIC_BY_ID: ReadonlyMap<string, JourneyEventMeta> = new Map(
  [...DYNAMIC_EVENTS, ONBOARDING_BUBBLE_HORSE_EVENT, ONBOARDING_AFFIX_SHRINE_EVENT].map((e) => [e.id, e]),
);

export const JOURNEY_STORY_EVENT_IDS: readonly string[] = Object.freeze(
  DYNAMIC_EVENTS.map((e) => e.id),
);

export interface JourneyEventCatalogEntry {
  id: string;
  title: string;
  subtitle: string;
  tier: JourneyEventTier;
  tierLabel: string;
  nature: "fortune" | "negative";
  mood: JourneyEventMood;
  cardId: string;
  steps: number;
}

export const JOURNEY_STORY_EVENT_CATALOG: readonly JourneyEventCatalogEntry[] = Object.freeze(
  DYNAMIC_EVENTS.map((e) => ({
    id: e.id,
    title: e.title,
    subtitle: e.subtitle,
    tier: e.tier,
    tierLabel: TIER_LABELS[e.tier],
    nature: e.nature,
    mood: e.mood,
    cardId: e.cardId,
    steps: e.steps,
  })),
);

/* ---------- Main Story Interactive Wrapper ---------- */

function storyOption(id: string, label: string): JourneyChoiceView {
  return { id, label, costs: [], rewards: [], chance: null, continues: false, enabled: true, reason: null, recommended: false };
}

function pointToArena(book: JourneyBookStateLike, delta: JourneyChoiceDelta, name: string) {
  if (!delta.highlights.length)
    delta.highlights.push({ kind: "unlock", label: "战斗场约定 · " + name, accent: "sea" });
  if (!arenaOpen(book)) return;
  delta.unlocksMap = true;
  delta.unlockedSiteId = ARENA_SITE;
  delta.unlockedSiteName = "岩石荒地战斗场";
}

function renderMainStoryNode(state: JourneyEventState, ctx: JourneyEventCtx): {
  narration: string;
  choices: JourneyChoiceView[];
} {
  const story = MAIN_STORY_EVENTS.find((m) => m.id === state.storyId) || MAIN_STORY_EVENTS[0];
  if (state.storyId === BISKY_STORY) return {
    narration: BISKY_INTRO.narration,
    choices: BISKY_INTRO.choices.map(([id, label]) => storyOption(id, label)),
  };
  // Every affix at SS leaves nothing to unlock or upgrade. Do not offer a wasted pick.
  const deckCands = buildCandidates(ctx, "deckable_card").filter((card) =>
    card.affixes.length < SUB_AFFIX_IDS.length || card.affixes.some((a) => a.rank !== "SS"),
  );
  const markBest = hasActiveCard(ctx, "011");

  const choices: JourneyChoiceView[] = [
    {
      id: "story_bonus_affix",
      label: "挑一张卡，觉醒随机副词条",
      sublabel: "随机获得 A、S 或 SS 级副词条。抽到已有的会升阶。",
      costs: [],
      rewards: [],
      chance: null,
      continues: false,
      enabled: deckCands.length > 0,
      reason: deckCands.length > 0 ? null : "暂无可用卡牌",
      recommended: markBest,
      targetMode: "deckable_card",
      targetPrompt: "想让哪张卡获得副词条？",
      targetCandidates: deckCands,
    },
    {
      id: "story_bonus_coins",
      label: "多领一袋行商厚赏 +45 金币，且下包多开 +1 张",
      sublabel: "直接入袋 45 金币，且下次商店拆包必多开 1 张卡（冲图鉴首选）。",
      costs: [],
      rewards: [],
      chance: null,
      continues: false,
      enabled: true,
      reason: null,
      recommended: false,
    },
    {
      id: "story_bonus_spell",
      label: "带走三张实战咒语并全书快进 3 小时",
      sublabel: "立即获得「透视」「防壁」「强夺」各 1 张，圣殿与回收屋快进 3 小时且全书出战卡基础经验 +2。",
      costs: [],
      rewards: [],
      chance: null,
      continues: false,
      enabled: true,
      reason: null,
      recommended: false,
    },
  ];
  return { narration: story.narration, choices };
}

function resolveMainStoryChoice(
  state: JourneyEventState,
  choiceId: string,
  targetCardId: string | null,
  ctx: JourneyEventCtx,
  delta: JourneyChoiceDelta,
): { won: boolean; stamp: string; nextNode: null } {
  if (state.storyId === BISKY_STORY) {
    const choice = BISKY_INTRO.choices.find(([id]) => id === choiceId)!;
    const gauge = ctx.bookState.eventGauge ??= {};
    gauge.completedMainStoryIds = [...new Set([...(gauge.completedMainStoryIds || []), BISKY_STORY])];
    delta.text = choice[2] + BISKY_INTRO.ending;
    delta.highlights.push({ kind: "unlock", label: "新地点 · 岩石荒地战斗场", accent: "sea" });
    return { won: true, stamp: "师徒之约", nextNode: null };
  }
  const core = state.storyCoreReward;
  if (core) {
    if (core.coinsDelta > 0) delta.coins += core.coinsDelta;
    for (const [pid, n] of Object.entries(core.freePacks || {})) {
      if (n > 0) {
        delta.freePacks[pid] = (delta.freePacks[pid] || 0) + n;
        for (let i = 0; i < n; i += 1) delta.packs.push(pid);
      }
    }
    if (core.unlockPages) {
      delta.highlights.push({ kind: "unlock", label: `Book! 扩至 ${core.unlockPages} 页`, accent: "sun" });
    }
    if (core.unlockedPackId) {
      const pName = findLadderPack(core.unlockedPackId)?.name || "新卡包";
      delta.highlights.push({ kind: "unlock", label: `商店解锁「${pName}」`, accent: "sea" });
    }
  }

  const chapterReward = core?.rewardText ? core.rewardText + "。" : "";
  if (choiceId === "story_bonus_affix") {
    const res = targetCardId ? applyGrantAffix(ctx, delta, targetCardId) : null;
    delta.text = chapterReward + (res
      ? `「${res.cardName}」${res.action === "upgraded" ? "升级了" : "觉醒了"}【${res.affix.short}】！`
      : "没有可觉醒的副词条。");
    return { won: true, stamp: "篇章达成", nextNode: null };
  }
  if (choiceId === "story_bonus_spell") {
    applyGrantCard(ctx, delta, "1002", "normal");
    applyGrantCard(ctx, delta, "1003", "normal");
    applyGrantCard(ctx, delta, "1021", "normal");
    applyShortenSanctuariesAndCooldowns(ctx, delta, 3, true);
    applyAllDeckExp(ctx, delta, 1);
    delta.text = chapterReward + "「透视」「防壁」「强夺」已放进口袋，工作台短冷却清零并快进 3 小时，全书出战卡基础经验 +2！";
    return { won: true, stamp: "篇章达成", nextNode: null };
  }
  delta.coins += 45;
  applyExtraPackCard(ctx, delta, 1, "主线行商厚赏");
  delta.text = chapterReward + "行商厚赏 +45 金币已到账，且下次商店拆包必多开 +1 张卡！";
  return { won: true, stamp: "篇章达成", nextNode: null };
}

/* ---------- Selection Engine (Tiered Pool + Anti-Repeat + Rare Pity) ---------- */

/** Map unlocks are one-time introductions; replay is available at the permanent site. */
function isMapUnlockEventConsumed(bookState: JourneyBookStateLike, eventId: string): boolean {
  if (eventId === "ruler_banquet") return true;
  const siteId = RARE_EVENT_TO_MAP_SITE[eventId];
  return Boolean(siteId && bookState.islandMap?.unlockedSites?.includes(siteId));
}

/**
 * Identifies a queued one-time map unlock event that has already been
 * consumed. Kept pure so callers can clear stale persisted events before
 * rendering or selecting the next encounter.
 */
export function isConsumedMapJourneyEvent(state: unknown, bookState: JourneyBookStateLike): boolean {
  if (!isJourneyEventState(state)) return false;
  if (state.id === "ruler_banquet" || state.storyId === "story_limeiro_quiz") return true;
  if (isMapUnlockEventConsumed(bookState, state.id)) return true;
  const delegateId = state.nature === "story" && state.storyId
    ? STORY_DELEGATE_EVENT_ID[state.storyId] || null
    : null;
  return Boolean(delegateId && isMapUnlockEventConsumed(bookState, delegateId));
}

function pickDynamicJourneyEventMeta(
  nature: "fortune" | "negative",
  ctx: JourneyEventCtx,
): JourneyEventMeta {
  if (nature === "fortune") {
    const guaranteeFacts = {
      uniqueOwned: ctx.facts?.uniqueOwned ?? ctx.owned.size,
      eventsDone: ctx.facts?.eventsDone ?? int(ctx.bookState.stats?.eventsDone),
    };
    if (shouldGuaranteeAntokibaTrade(ctx.bookState, guaranteeFacts)) {
      const guaranteed = DYNAMIC_BY_ID.get("antokiba_trade_invite");
      if (guaranteed) return guaranteed;
    }
    if (shouldGuaranteeDoriasDice(ctx.bookState, guaranteeFacts)) {
      const guaranteed = DYNAMIC_BY_ID.get("dorias_triple_dice");
      if (guaranteed) return guaranteed;
    }
  }

  const adv = ctx.bookState.adventure || {};
  const recent = new Set((Array.isArray(adv.recentJourneyIds) ? adv.recentJourneyIds : []).slice(-5));
  const sinceRare = int(adv.journeySinceRare);
  const wantPityRare = nature === "fortune" && sinceRare >= 4;

  // Apply eligibility before pity and anti-repeat. A zero-weight story-only
  // introduction must never enter the random pool, even as a fallback.
  const basePool = DYNAMIC_EVENTS.filter(
    (e) => e.nature === nature && !isMapUnlockEventConsumed(ctx.bookState, e.id) && e.weight(ctx) > 0,
  );
  let pool = basePool.filter((e) => !recent.has(e.id));
  if (pool.length === 0) pool = basePool;

  if (wantPityRare) {
    const highTier = pool.filter((e) => e.tier === "rare" || e.tier === "legendary");
    if (highTier.length > 0) pool = highTier;
  }

  if (pool.length === 0) {
    throw Object.assign(new Error("当前没有可用的旅途事件"), { code: "NO_JOURNEY_EVENT", status: 409 });
  }
  const weighted = pool.map((ev) => {
    let w = Math.max(1, ev.weight(ctx));
    if (ev.tier === "rare" || ev.tier === "legendary") {
      // 010's level-scaled value is assembled by the Book! buff evaluator and
      // passed through the journey context. Keep the old 1.8 fallback for
      // direct/legacy callers that only provide an active deck.
      const rareStoryWeightMult = Math.max(
        1,
        Number(ctx.mods?.rareStoryWeightMult) || (hasActiveCard(ctx, "010") ? 1.8 : 1),
      );
      w *= rareStoryWeightMult;
    }
    return [ev, w] as const;
  });

  const total = weighted.reduce((s, [, w]) => s + w, 0);
  let r = ctx.random() * Math.max(1, total);
  for (const [ev, w] of weighted) {
    r -= w;
    if (r < 0) return ev;
  }
  return weighted[weighted.length - 1][0];
}

/* ---------- Public API ---------- */

export function isJourneyEventState(raw: unknown): raw is JourneyEventState {
  return Boolean(raw && typeof raw === "object" && (raw as { engine?: unknown }).engine === "journey");
}

/** Creates and attaches a new interactive Journey Story Event onto bookState.adventure.event. */
export function startJourneyStoryEvent(
  bookState: JourneyBookStateLike,
  opts: {
    nature: "fortune" | "negative" | "story";
    eventId?: string | null;
    storyId?: string | null;
    meetingId?: string;
    meetingMode?: "magnet" | "clash" | null;
    storyCoreReward?: JourneyEventState["storyCoreReward"];
    ctx: JourneyEventCtx;
  },
): JourneyEventState {
  if (!bookState.adventure || typeof bookState.adventure !== "object") bookState.adventure = {};
  const adv = bookState.adventure;

  const meeting = meetingForStage(opts.meetingId);
  if (meeting) {
    const state: JourneyEventState = {
      engine: "journey", id: "arena_meet_" + meeting.id, node: "meeting", step: 1, steps: 1,
      nature: "fortune", tier: "story", mood: "story", cardId: meeting.card, useParallax: false,
      meetingId: meeting.id, meetingMode: opts.meetingMode ?? null, featuredCardId: null, flags: [],
      startedAt: opts.ctx.now, seed: Math.floor(opts.ctx.random() * 1_000_000),
    };
    adv.event = state;
    return state;
  }
  if (opts.nature === "story" && opts.storyId) {
    const delegateId = STORY_DELEGATE_EVENT_ID[opts.storyId] || null;
    // If a legacy caller still asks for an already-consumed map unlock story,
    // keep the chapter reward wrapper but do not resurrect the map encounter.
    const delegateMeta = delegateId && !isMapUnlockEventConsumed(opts.ctx.bookState, delegateId)
      ? DYNAMIC_BY_ID.get(delegateId) || null
      : null;
    const vis = STORY_CHAPTER_VISUALS[opts.storyId] || { cardId: "022", useParallax: false, mood: "story" as const };
    const state: JourneyEventState = {
      engine: "journey",
      id: delegateMeta ? delegateMeta.id : opts.storyId,
      node: delegateMeta ? "start" : "story_main",
      step: 1,
      steps: delegateMeta ? delegateMeta.steps : 1,
      nature: "story",
      tier: "story",
      mood: delegateMeta ? delegateMeta.mood : vis.mood,
      cardId: delegateMeta ? delegateMeta.cardId : vis.cardId,
      useParallax: false,
      featuredCardId: delegateMeta?.pickFeatured ? delegateMeta.pickFeatured(opts.ctx) : pickRandomBookCard(opts.ctx),
      flags: [],
      startedAt: opts.ctx.now,
      seed: Math.floor(opts.ctx.random() * 1_000_000),
      storyId: opts.storyId,
      storyCoreReward: opts.storyCoreReward || null,
    };
    adv.event = state;
    return state;
  }

  const requestedMeta = opts.eventId ? DYNAMIC_BY_ID.get(opts.eventId) || null : null;
  const meta = requestedMeta && !isMapUnlockEventConsumed(opts.ctx.bookState, requestedMeta.id)
    ? requestedMeta
    : pickDynamicJourneyEventMeta(opts.nature === "negative" ? "negative" : "fortune", opts.ctx);

  const recent = Array.isArray(adv.recentJourneyIds) ? [...adv.recentJourneyIds] : [];
  recent.push(meta.id);
  adv.recentJourneyIds = recent.slice(-6);
  if (meta.tier === "rare" || meta.tier === "legendary") {
    adv.journeySinceRare = 0;
  } else if (meta.nature === "fortune") {
    adv.journeySinceRare = int(adv.journeySinceRare) + 1;
  }

  const firstNodeId = meta.id === "dorias_triple_dice" ? "roll1" : "start";
  const state: JourneyEventState = {
    engine: "journey",
    id: meta.id,
    node: firstNodeId,
    step: 1,
    steps: meta.steps,
    nature: meta.nature,
    tier: meta.tier,
    mood: meta.mood,
    cardId: meta.cardId,
    useParallax: false,
    featuredCardId: meta.pickFeatured ? meta.pickFeatured(opts.ctx) : null,
    flags: [],
    startedAt: opts.ctx.now,
    seed: Math.floor(opts.ctx.random() * 1_000_000),
    copyOffer: meta.id === "golden_codex_rubbing" ? findStrongestCopyableAffix(opts.ctx) : null,
  };
  adv.event = state;
  return state;
}

/** Builds the player-facing UI payload for an active Journey Story Event. */
export function buildJourneyEventView(
  state: JourneyEventState,
  ctx: JourneyEventCtx,
): JourneyEventView | null {
  if (!isJourneyEventState(state)) return null;

  // Queued events from older saves can outlive the site unlock that consumed
  // them. Drop those stale states before they can be rendered or rewarded.
  if (isConsumedMapJourneyEvent(state, ctx.bookState)) return null;

  if (state.meetingId) {
    const meeting = meetingForStage(state.meetingId);
    if (!meeting || state.id !== "arena_meet_" + meeting.id) return null;
    return {
      engine: "journey", id: state.id, title: meeting.title, subtitle: "旅途相遇 · " + meeting.name,
      kind: "story", tier: "story", tierLabel: "旅途相遇", mood: "story", nature: "fortune",
      portraitId: meeting.id, sceneLabel: meeting.name, cardId: meeting.card, useParallax: false, featuredCardId: null, featuredCardName: null,
      narration: meeting.text, step: 1, steps: 1, mode: "journey", resonances: [],
      choices: meeting.options.map((rawOpt, i) => {
        const label = String(rawOpt[0] || "");
        const meta = (rawOpt[2] && typeof rawOpt[2] === "object" ? rawOpt[2] : null) as { sublabel?: string } | null;
        return {
          ...storyOption("reply_" + i, label),
          ...(meta?.sublabel ? { sublabel: meta.sublabel } : {}),
        };
      }),
    };
  }

  if (state.nature === "story") {
    const story = MAIN_STORY_EVENTS.find((m) => m.id === state.storyId) || MAIN_STORY_EVENTS[0];
    const delegateId = state.storyId ? STORY_DELEGATE_EVENT_ID[state.storyId] : null;
    const delegateMeta = delegateId && !isMapUnlockEventConsumed(ctx.bookState, delegateId)
      ? DYNAMIC_BY_ID.get(delegateId) || null
      : null;
    const rendered = delegateMeta ? delegateMeta.renderNode(state, ctx) : renderMainStoryNode(state, ctx);
    return {
      engine: "journey",
      id: state.id,
      title: delegateMeta ? delegateMeta.title : story.title,
      ...(state.storyId === BISKY_STORY ? { portraitId: "bisky", sceneLabel: "玛莎多拉山路" } : {}),
      subtitle: story.subtitle,
      kind: "story",
      tier: "story",
      tierLabel: delegateMeta ? "主线篇章" : TIER_LABELS.story,
      mood: state.mood,
      nature: "story",
      cardId: state.cardId,
      useParallax: state.useParallax,
      featuredCardId: state.featuredCardId,
      featuredCardName: state.featuredCardId ? cardName(state.featuredCardId) : null,
      narration: rendered.narration,
      step: state.step,
      steps: state.steps,
      mode: "journey",
      resonances: collectResonances(ctx, state),
      choices: rendered.choices.slice(0, MAX_JOURNEY_CHOICES),
      ...(!delegateMeta && state.storyId !== BISKY_STORY && state.storyCoreReward?.rewardText
        ? { storyRewardText: state.storyCoreReward.rewardText }
        : {}),
    };
  }

  const meta = DYNAMIC_BY_ID.get(state.id);
  if (!meta) return null;
  const rendered = meta.renderNode(state, ctx);
  return {
    engine: "journey",
    id: meta.id,
    title: meta.title,
    subtitle: meta.subtitle,
    kind: meta.tier === "twist" ? "ambush" : meta.mood === "casino" ? "gamble" : meta.tier === "legendary" ? "reserved" : "daily",
    tier: meta.tier,
    tierLabel: TIER_LABELS[meta.tier],
    mood: meta.mood,
    nature: meta.nature,
    cardId: state.cardId,
    heroArtAsset: meta.heroArtAsset ?? null,
    sceneLabel: meta.sceneLabel ?? null,
    useParallax: state.useParallax,
    featuredCardId: state.featuredCardId,
    featuredCardName: state.featuredCardId ? cardName(state.featuredCardId) : null,
    narration: rendered.narration,
    node: state.node,
    step: state.step,
    steps: state.steps,
    mode: "journey",
    resonances: collectResonances(ctx, state),
    choices: rendered.choices.slice(0, MAX_JOURNEY_CHOICES),
    ...(rendered.minigame ? { minigame: rendered.minigame } : {}),
  };
}

/** Resolves a player decision on an active Journey Story Event. */
export function resolveJourneyEventChoice(
  bookState: JourneyBookStateLike,
  input: { choiceId: string; targetCardId?: string | null; minigameInput?: JourneyMinigameInput | null },
  ctx: JourneyEventCtx,
): ChooseJourneyEventResult {
  const raw = bookState.adventure?.event;
  if (!isJourneyEventState(raw)) {
    throw Object.assign(new Error("眼下没有进行中的旅途事件"), { code: "NO_EVENT", status: 409 });
  }
  const view = buildJourneyEventView(raw, ctx);
  if (!view) {
    bookState.adventure!.event = null;
    throw Object.assign(new Error("这个事件已经消失了"), { code: "NO_EVENT", status: 409 });
  }

  const choice = view.choices.find((c) => c.id === input.choiceId);
  if (!choice) {
    throw Object.assign(new Error("没有这个选项"), { code: "CHOICE_INVALID", status: 400 });
  }
  if (!choice.enabled) {
    throw Object.assign(new Error(choice.reason || "当前无法选择该项"), { code: "CHOICE_DISABLED", status: 409 });
  }
  // A stale target must not spend the choice on another card. Omitted targets
  // still use the existing automatic selection for non-interactive callers.
  if (choice.targetMode && input.targetCardId != null &&
    !choice.targetCandidates?.some((card) => card.cardId === String(input.targetCardId))) {
    throw Object.assign(new Error("这张卡现在无法获得该奖励，请重新选择。"), { code: "INVALID_TARGET", status: 400 });
  }

  const delta: JourneyChoiceDelta = {
    coins: 0,
    luck: 0,
    collection: [],
    freePacks: {},
    cards: [],
    packs: [],
    text: "",
    adventureEvents: [],
    relicEvents: [],
    affixChanges: [],
    highlights: [],
  };

  let res: { won: boolean | null; stamp?: string | null; nextNode?: string | null };
  if (raw.meetingId) {
    const episode = meetingForStage(raw.meetingId)!;
    const choiceIdx = view.choices.indexOf(choice);
    const opt = episode.options[choiceIdx] || episode.options[0];
    const meta = (opt?.[2] || null) as {
      effect?: string;
      amount?: number;
      spellId?: string;
      mode?: "clash" | "magnet";
    } | null;
    const advantage = meta?.effect === "advantage";
    const duelMode = raw.meetingMode ? (meta?.mode === "clash" ? "clash" : raw.meetingMode) : null;
    rememberMeeting(bookState, episode.id, duelMode, advantage);
    if (episode.id === "collector") bookState.firstSpellDuelCompleted = true;
    if (ctx.mods.hasSignatureBoard && episode.id !== "collector") delta.coins += 18;

    if (meta?.effect === "advantage" && duelMode && realNpc(episode.id)) {
      delta.highlights.push({
        kind: "buff",
        label: "先手破绽 · " + episode.name,
        detail: "正式实战首回合对手昏迷，并揭露首张口袋卡",
        accent: "sun",
      });
    } else if (meta?.effect === "coins") {
      delta.coins += scaleRewardCoins(meta.amount || 24, ctx);
    } else if (meta?.effect === "spell" && meta.spellId) {
      applyGrantCard(ctx, delta, meta.spellId, "normal");
    } else if (meta?.effect === "exp") {
      const affected = applyAllDeckExp(ctx, delta, meta.amount || 2);
      if (affected === 0) delta.coins += scaleRewardCoins(26, ctx);
    } else if (meta?.effect === "gauge") {
      if (ctx.bookState.eventGauge) {
        const cur = int(ctx.bookState.eventGauge.current);
        const max = Math.max(10, int(ctx.bookState.eventGauge.max, 100));
        ctx.bookState.eventGauge.current = Math.min(max, cur + (meta.amount || 25));
        if (ctx.bookState.eventGauge.current >= max) ctx.bookState.eventGauge.ready = true;
      }
      delta.coins += scaleRewardCoins(16, ctx);
      delta.highlights.push({ kind: "buff", label: `顺风前行 · 下站旅途 +${meta.amount || 25}`, accent: "sea" });
    } else if (meta?.effect === "extraPack") {
      applyExtraPackCard(ctx, delta, 1, `${episode.name}的赠礼`);
    } else if (meta?.effect === "clash_bounty") {
      delta.coins += scaleRewardCoins(meta.amount || 36, ctx);
      delta.highlights.push({ kind: "unlock", label: "正面宣战 · 夺卡战书", accent: "coral" });
    }

    delta.text = String(opt[1] || "");
    if (episode.id === "chrollo") delta.text += " 战斗场里多了团长的念影。";
    const npcId = duelMode ? realNpc(episode.id) : null;
    if (npcId && arenaOpen(bookState)) {
      delta.meetingDuelNpcId = npcId;
    }
    pointToArena(bookState, delta, episode.name);
    res = { won: true, stamp: advantage ? "先机入手" : "约好再见", nextNode: null };
  } else if (raw.nature === "story") {
    const delegateId = raw.storyId ? STORY_DELEGATE_EVENT_ID[raw.storyId] : null;
    const delegateMeta = delegateId && !isMapUnlockEventConsumed(bookState, delegateId)
      ? DYNAMIC_BY_ID.get(delegateId) || null
      : null;
    let target = input.targetCardId ?? null;
    if (!delegateMeta && choice.id === "story_bonus_affix") {
      target ??= choice.targetCandidates?.[0]?.cardId ?? null;
      if (!choice.targetCandidates?.some((card) => card.cardId === target)) {
        throw Object.assign(new Error("请重新选择可以觉醒副词条的卡牌"), { code: "INVALID_TARGET", status: 400 });
      }
    }
    res = delegateMeta
      ? delegateMeta.resolveChoice(raw, choice.id, target, ctx, delta)
      : resolveMainStoryChoice(raw, choice.id, target, ctx, delta);
  } else {
    const meta = DYNAMIC_BY_ID.get(raw.id)!;
    res = meta.resolveChoice(raw, choice.id, input.targetCardId ?? null, ctx, delta, input.minigameInput ?? null);
  }

  let ended = false;
  if (res.nextNode) {
    raw.node = res.nextNode;
    raw.step = Math.min(raw.steps, raw.step + 1);
  } else {
    ended = true;
    bookState.adventure!.event = null;
    delta.adventureEvents.push({ kind: "eventDone", amount: 1 });
  }

  // Every Map-Minigame Event (whether Main Story milestone or Rare Journey Event) unlocks the 「地图」 tab & its matching permanent minigame site!
  if (ended) {
    if (raw.id === "bomber_handshake" && choice.id !== "counter_duel" && choice.id !== "step_back" && choice.id !== "help_bomber_victim") {
      rememberMeeting(bookState, "genthru");
      pointToArena(bookState, delta, "炸弹魔");
    }
    const mappedSiteId = RARE_EVENT_TO_MAP_SITE[raw.id];
    if (mappedSiteId) {
      bookState.islandMap = unlockIslandMapState(bookState.islandMap, ctx.now, mappedSiteId);
      const siteSpec = getMapSiteSpec(mappedSiteId);
      delta.unlocksMap = true;
      delta.unlockedSiteId = mappedSiteId;
      delta.unlockedSiteName = mappedSiteId === ARENA_SITE ? "岩石荒地战斗场" : siteSpec ? `${siteSpec.name} · ${siteSpec.badgeLabel}` : mappedSiteId;
    }
  }

  // Guard: never let event penalties push wallet below 0
  if (delta.coins < 0) {
    delta.coins = -Math.min(Math.max(0, ctx.coins), -delta.coins);
  }
  // Never grant stereo_art pack vouchers from events
  if (delta.freePacks[STEREO_ART_PACK_ID]) {
    delete delta.freePacks[STEREO_ART_PACK_ID];
  }

  return {
    outcome: {
      text: delta.text || "你完成了这次抉择。",
      won: res.won,
      delta,
      affixChanges: delta.affixChanges,
      highlights: delta.highlights,
      stamp: res.stamp ?? null,
      unlocksMap: Boolean(delta.unlocksMap),
      unlockedSiteId: delta.unlockedSiteId ?? null,
      unlockedSiteName: delta.unlockedSiteName ?? null,
      meetingDuelNpcId: delta.meetingDuelNpcId ?? null,
    },
    ended,
    event: ended ? null : buildJourneyEventView(raw, ctx),
    battle: null,
  };
}

/** Preview card art & tagline for 024 If-TV based on rolled nature. */
export function tvPreviewVisualForNature(nature: "fortune" | "negative" | "duel"): {
  cardId: string;
  badge: string;
  hint: string;
} {
  if (nature === "duel") {
    return {
      cardId: "1005",
      badge: "旅途 · 猎人相遇",
      hint: "先与猎人打个招呼，想切磋时再到地图赴约。",
    };
  }
  if (nature === "negative") {
    return {
      cardId: "1029",
      badge: "异动 · 险中求机",
      hint: "屏幕浮现微妙躁动，前方似乎暗藏变数——可按遥控器换台，或凭胆识前去一探究竟。",
    };
  }
  return {
    cardId: "005",
    badge: "奇遇 · 暖金信号",
    hint: "暖金色信号正在闪耀！前方藏着值得驻足的岛屿奇遇。",
  };
}
