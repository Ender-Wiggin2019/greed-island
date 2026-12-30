import type { IslandMapState } from "./island-map.ts";
import type { DesignatedTrialsState } from "./designated-trials.ts";
export type { IslandMapState, DesignatedTrialsState };

/* ============================================================================
 * GREED ISLAND v2 (Book! Edition) — Domain Type Contract (BookStateV5)
 * Single source of truth for card provenance, legacy valuation, sub-affixes,
 * single-active Book! presets, 38 interactive widgets, Buff badges, event gauge
 * and spell-duel gating.
 * ============================================================================ */

export type CardType = "slot" | "spell" | "item" | "gm";

export type CardTagId = "creature" | "consumable" | "gem" | "egg" | "armory";

/**
 * Book! collection filters. These are intentionally separate from CardTagId:
 * the latter is gameplay taxonomy used by the pipeline, while these labels
 * describe how a card behaves in the binder UI.
 */
export type CardFilterTagId =
  | CardTagId
  | "yield_short"
  | "yield_long"
  | "yield_timed";

export interface CardTagDescriptor {
  id: CardTagId;
  label: string;
  accent: ActiveBuffAccent;
}

export interface CardFilterTagDescriptor {
  id: CardFilterTagId;
  label: string;
  accent: ActiveBuffAccent;
}

export interface ConsumableStockEntry {
  remaining: number;
  max: number;
  /** Locked inside 036 回收屋 while repairing; cannot be used or destroyed. */
  lockedByRepair?: boolean;
}

export interface ActiveOverlayBuff {
  id: string;
  cardId: string;
  kind:
    | "spring_alt_burst"
    | "cookie_max_affix"
    | "slim_zero_page"
    | "tall_plus_level"
    | "vigor_double_trigger"
    | "muscle_duel_boost"
    | "pheromone_extra_draw"
    | "love_potion_wishlist"
    | "gasoline_speed"
    | "language_school_timer";
  label: string;
  detail: string;
  accent: ActiveBuffAccent;
  targetCardId?: string | null;
  expiresAt?: number | null;
  chargesLeft?: number;
  value?: number;
}

export interface AltArtMeterState {
  value: number;
  max: number;
  lastAccrualAt: number;
}

export interface SleepClockState {
  lastActionAt: number;
  lastClaimDay: string | null;
  claimableCoins: number;
  violatedMidnightDay?: string | null;
  eligibleDay?: string | null;
}

export interface PendingEventPreview {
  id: string;
  kind: "fortune" | "negative" | "duel";
  title: string;
  hint: string;
  rerolled: boolean;
  rerollCount?: number;
  seed: number;
}

export interface BookAuraLink {
  /** Only direct primary-strength links are suppressed by a fixed target. */
  primaryBoost?: boolean;
  fromCardId: string;
  toCardId: string;
  label: string;
  accent: ActiveBuffAccent;
}

export interface CardProvenance {
  number: "official" | "game_assigned";
  rankLimit: "official" | "game_assigned";
  description: "official" | "game_authored" | "game_enriched";
  canonNote?: string;
}

export interface CardCatalogEntry {
  id: string;
  type: CardType;
  name: string;
  en: string;
  officialNumber: string | null;
  gameNumber: string;
  number: string;
  officialRank: string | null;
  gameRank: string;
  rank: string;
  officialLimit: number | null;
  officialLimitText?: "∞" | null;
  limit: number | null;
  limitText?: "∞" | "—";
  officialDescription: string | null;
  gameDescription: string;
  description: string;
  provenance: CardProvenance;
  source: string;
  referenceImage: string | null;
  artBrief?: string;
}

/* ---------- Legacy v1 -> v2 Tiered Collection Valuation ---------- */

export interface LegacyValuationBreakdown {
  baseGrant: number;
  catalogRarityPart: number;
  catalogRarityCounts: {
    SS: number;
    S: number;
    A: number;
    BC: number;
    DH: number;
  };
  altArtPart: number;
  altArtCounts: {
    SSS: number;
    A: number;
    BOrLower: number;
  };
  duplicatePart: number;
  duplicateRaw: number;
  duplicateCapped: boolean;
  extraNormalCopies: number;
  extraAltCopies: number;
  walletPart: number;
  walletRaw: number;
  walletCapped: boolean;
  v1Coins: number;
}

export interface LegacyValuationReport {
  eligible: boolean;
  uniqueCards: number;
  altCards: number;
  totalCopies: number;
  rawTotal: number;
  total: number;
  floored: boolean;
  capped: boolean;
  minFloor: number;
  maxCap: number;
  breakdown: LegacyValuationBreakdown;
}

/* ---------- Sub-Affixes (7 scarce A / S / SS auxiliary affixes) ---------- */

export type SubAffixId =
  | "expand"
  | "amplify"
  | "haste"
  | "capacity"
  | "insight"
  | "wander"
  | "fortune";

export type SubAffixRank = "A" | "S" | "SS";

export interface SubAffix {
  id: SubAffixId;
  rank: SubAffixRank;
}

export interface SubAffixDescriptor {
  id: SubAffixId;
  name: string;
  rank: SubAffixRank;
  short: string;
  text: string;
  detail: string;
  accent: string;
}

export interface CardAffixStateV5 {
  unlocked: SubAffix[];
  equipped: SubAffixId[];
}

/* ---------- Single-Active Book! Presets & Draft Confirmation ---------- */

export type BookPresetId = "preset_1" | "preset_2" | "preset_3";

export interface BookPreset {
  id: BookPresetId;
  name: string;
  deck: string[];
}

export interface BookDraftResetItem {
  cardId: string;
  cardName: string;
  reason: "added" | "removed";
  hasUnclaimedOutput: boolean;
  unclaimedLabel?: string;
}

export interface BookDraftDiff {
  changed: boolean;
  keptIds: string[];
  addedIds: string[];
  removedIds: string[];
  resetItems: BookDraftResetItem[];
  hasUnclaimedLoss: boolean;
}

/* ---------- 38 Interactive Workbench Widgets ---------- */

export type WidgetCategory =
  | "creature"
  | "shop_forge"
  | "fortune_fate"
  | "egg"
  | "treasury";

export type WidgetInteractionMode = "half_tile" | "drawer" | "stage";

export type WidgetVisualStatus = "running" | "ready" | "impact" | "cooldown";

export type ActiveBuffAccent =
  | "sun"
  | "sea"
  | "leaf"
  | "coral"
  | "violet"
  | "sky"
  | "pink";

export interface ActiveBuffBadge {
  id: string;
  cardId: string;
  label: string;
  detail: string;
  accent: ActiveBuffAccent;
  icon: string;
  stanceKey?: string;
  expiresAt?: number | null;
}

export interface WidgetStateEntry {
  cardId: string;
  stance?: string;
  targetCardId?: string | null;
  progress?: number;
  charges?: number;
  maxCharges?: number;
  accrualAt?: number;
  cooldownUntil?: number;
  lastTriggeredAt?: number;
  hatched?: boolean;
  /** Timed output already produced under a previous Book! layout. */
  accrualLedger?: {
    version: number;
    units: number;
    coins: number;
  };
  custom?: Record<string, unknown>;
}

export interface WidgetManifest {
  cardId: string;
  title: string;
  shortTitle: string;
  category: WidgetCategory;
  mode: WidgetInteractionMode;
  maxLevel: number;
  accent: ActiveBuffAccent;
  icon: string;
  isTimedOutput: boolean;
  cooldownMs: number;
  stances?: Array<{
    id: string;
    label: string;
    short: string;
    buffLabel: string;
    accent: ActiveBuffAccent;
  }>;
  actionLabel: string;
  effectLine: string;
}

export interface WidgetRuntimeView {
  cardId: string;
  manifest: WidgetManifest;
  level: number;
  /** Permanent base level derived solely from cardExp (1..maxLevel, unaffected by 000/067/035 scaling). */
  baseLevel?: number;
  /** Temporary / aura level bonus while active in Book! (e.g. +1 from 000 or 067). */
  levelBonus?: number;
  maxLevel: number;
  exp: number;
  nextExp: number | null;
  status: WidgetVisualStatus;
  statusLine: string;
  progressRatio: number;
  progressLabel: string;
  cooldownRemainingMs: number;
  charges: number;
  maxCharges: number;
  stance: string | null;
  stanceLabel: string | null;
  ready: boolean;
  hatched: boolean;
  actionLabel: string;
  hasAltArt: boolean;
  subAffixes: SubAffixDescriptor[];
  activeBuff: ActiveBuffBadge | null;
  custom: Record<string, unknown>;
  /** Presentation only: ms until the next unit / stage / charge is ready (0 = unknown or ready). */
  etaMs?: number;
  /** Live expected settled coin payout (reflects current aura, vigor double-proc & return-pool allowance). */
  previewCoins?: number;
  /** Raw expected coin payout before pack-rebate allowance capping (076/089). */
  rawPreviewCoins?: number;
  /** True when return-pool allowance (076/089) reduces previewCoins below rawPreviewCoins. */
  throttled?: boolean;
  /** True when 068 vigor double-trigger is active and doubles the preview payout. */
  vigorDoubledPreview?: boolean;
}

export interface WidgetInteractionPayload {
  cardId: string;
  action: string;
  stance?: string;
  targetCardId?: string | null;
  packId?: string | null;
  choice?: string | null;
  cardIds?: string[];
  menu?: { starter?: string; main?: string; dessert?: string };
  channel?: number;
  sweepRatio?: number;
  pressure?: number;
  popped?: boolean;
  bubbleColor?: "white" | "red";
  /** Optional 0-based equipped slot index to replace when 066 Slimming Potion applies native expand to a full-slot card. */
  replaceSlotIndex?: number | null;
  /** Optional sub-affix ID chosen directly by 005 Hideout at Lv.7. */
  affixChoiceId?: SubAffixId | null;
}

export interface WidgetFlyReward {
  kind: "coins" | "progress" | "luck" | "spell" | "pack" | "exp" | "buff";
  amount: number;
  label: string;
  cardId?: string;
  packId?: string;
}

export interface WidgetInteractionResult {
  ok: boolean;
  cardId: string;
  action: string;
  statusText: string;
  soundCue:
    | "stamp"
    | "shears"
    | "cork"
    | "egg"
    | "dial"
    | "buff"
    | "lever"
    | "bubble"
    | "coin";
  coinsDelta: number;
  luckDelta: number;
  eventProgressDelta: number;
  expAwards: Array<{ cardId: string; amount: number; leveledUp?: boolean; newLevel?: number }>;
  freePacks: Record<string, number>;
  grantedCards: Array<{ id: string; variant: "normal" | "alt" }>;
  collectionDelta: Array<{ cardId: string; variant: "normal" | "alt"; delta: number }>;
  rewards: WidgetFlyReward[];
  activeBuffs?: ActiveBuffBadge[];
  burstReward?: {
    triggered: boolean;
    luckDelta: number;
    eventProgressDelta: number;
    newRecord: boolean;
    bonusRareVoucher: boolean;
    coins: number;
  };
  meta?: Record<string, unknown>;
}

/* ---------- Unified Event Progress Gauge & Main Story Chain ---------- */

export interface EventGauge {
  /** Start of the current late-game journey wait, persisted across sessions. */
  waitingSince?: number;
  /** Only counts resolved encounters between chapters 6 and 7. */
  chapter7Journeys?: number;
  current: number;
  max: number;
  overflowStored: number;
  maxOverflow: number;
  ready: boolean;
  lockedNextType: "fortune" | "duel" | "story" | null;
  nextMainStoryId: string | null;
  completedMainStoryIds: string[];
  spotlightActive: boolean;
}

export interface MainStoryEventSpec {
  id: string;
  order: number;
  title: string;
  subtitle: string;
  unlockPackId: string | null;
  unlockPages?: number;
  triggerDescription: string;
  narration: string;
  rewardText: string;
  rewardCoins?: number;
  rewardLuck?: number;
  rewardFreePack?: string;
}

/* ---------- BookStateV5 ---------- */

export type EndingVariant = "normal" | "alt" | "stereo";

export interface EndingFirstRecord {
  cardId: string;
  variant: EndingVariant;
  at: number;
  alt: number;
  stereo: number;
  gm: number;
}

export interface EndingsState {
  /** Each persisted timestamp is the completion flag for that claim. */
  first: EndingFirstRecord;
  trueAt?: number;
}

export interface BookStateV5 {
  islandPass?: { name: string; portrait: string } | null;
  bookVersion: number;
  rulesVersion: number;
  activePresetId: BookPresetId;
  /** Optional dedicated Book! preset used for hunter duels (decoupled from active idle/shop page). */
  duelPresetId?: BookPresetId | null;
  presets: Record<BookPresetId, BookPreset>;
  deck: string[];
  deckSwitchCooldownUntil: number;
  cardExp: Record<string, number>;
  cardAffixes: Record<string, CardAffixStateV5>;
  widgets: Record<string, WidgetStateEntry>;
  eventGauge: EventGauge;
  firstSpellPackOpened: boolean;
  firstSpellDuelCompleted: boolean;
  unlockedPacks: string[];
  freePacks: Record<string, number>;
  pendingUnlocks: string[];
  severed: string[];
  activeTempBuffs: Array<{
    id: string;
    cardId: string;
    label: string;
    detail: string;
    accent: ActiveBuffAccent;
    chargesLeft?: number;
    expiresAt?: number | null;
    kind: string;
    value?: number;
    packId?: string;
    keyword?: string;
  }>;
  /** v6 extensions (all optional for lossless v5 -> v6 upgrade) */
  schemaVersion?: number;
  consumables?: Record<string, ConsumableStockEntry>;
  activeOverlays?: ActiveOverlayBuff[];
  /** Unique card IDs that have received native `expand` via 066 Witch's Slimming Potion (quota = 3..9 by 066 level). */
  slimmingAppliedIds?: string[];
  /** Permanent collection memory so depleted consumables never lose dex completion */
  catalogUnlocked?: string[];
  catalogAltUnlocked?: string[];
  /** Permanent layered finishes earned exclusively via stereo_art. */
  catalogStereoUnlocked?: string[];
  /** Story/series collection IDs whose first-completion full-art reward has been granted. */
  seriesRewardsClaimed?: string[];
  /** 030 愿望软垫 -> attached creature cardId */
  cushionTargetId?: string | null;
  /** 004 美肌温泉 accumulated alt-art meter */
  altMeter?: AltArtMeterState;
  /** 020 心度计 real-time sleep reward tracker */
  sleepClock?: SleepClockState;
  /** 024 如果电视 pending event preview & 1-time reroll */
  pendingEventPreview?: PendingEventPreview | null;
  /** Story Chapter 7 independent pack counter (0/15 after Chapter 6) */
  storyPackCounter?: number;
  /** 090 记忆之盔 remembered opponent NPC IDs */
  knownOpponents?: string[];
  /** Optional for older Book! saves. Practice never owns real spell inventory. */
  nenArena?: ReturnType<typeof import("./nen-session.js").normalizeArenaState>;
  /** Hidden GM Easter Egg cards unlocked by player (-003..-000) */
  gmUnlocked?: string[];
  /** GM -003 排除 blacklisted encounter/NPC IDs */
  gmExcludedIds?: string[];
  /** 100 空白岛屿地图 mapping progress (0..8) */
  blankMapProgress?: number;
  /** Greed Island permanent world map, Antokiba RPS tournament & map achievements */
  islandMap?: IslandMapState;
  /** 13 one-time Journey Designated Card Trials (discovery & completion registry) */
  designatedTrials?: DesignatedTrialsState;
  /** Optional immutable departure / true-ending memory. */
  endings?: EndingsState;
  rev: number;
}
