/* ============================================================================
 * GREED ISLAND v2 (Book! Edition) — Domain Type Contract (BookStateV5)
 * Single source of truth for card provenance, legacy valuation, sub-affixes,
 * single-active Book! presets, 38 interactive widgets, Buff badges, event gauge
 * and spell-duel gating.
 * ============================================================================ */

export type CardType = "slot" | "spell" | "item" | "gm";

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
  meta?: Record<string, unknown>;
}

/* ---------- Unified Event Progress Gauge & Main Story Chain ---------- */

export interface EventGauge {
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

export interface BookStateV5 {
  bookVersion: number;
  rulesVersion: number;
  activePresetId: BookPresetId;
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
  rev: number;
}
