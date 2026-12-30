/* v4 adventure glue (docs/gameplay-v4.md §1 / §8).
 *
 * The ONE place where the rule modules meet. Local (IndexedDB) and server
 * (Node / D1) APIs only do "read state → call these pure functions → write the
 * result back atomically", so both ends always agree.
 *
 * Every function takes a plain profile snapshot:
 *   collection  { "<cardId>|normal|alt": copies }  (copies > 0)
 *   catalog     card array, catalogById Map
 *   coins, luck, paidPacksCount, now (ms), random
 * and mutates only the bookState it is given. Coin / luck / collection changes
 * come back as deltas the caller persists in the same transaction.
 *
 * Rule errors are plain Errors with { code, status } (see ruleError()); the API
 * layers convert them into their own error types. */

import { arenaAction, arenaProfile } from "./domain/nen-session.js";
import { bestPackCoupon, deckPricing, effectiveRateForPack } from "./domain/pack-pricing.js";
import { ARENA_SITE, BISKY_STORY, arenaOpen, duelInvitations, realNpc, pendingAntokibaBounty, rememberMeeting, ANTOKIBA_BOUNTY_BATTLE_SPECS } from "./domain/arena-encounters.js";
import { opponentAlias } from "../experiments/nen-arena/catchup.js";
import { RIVALS } from "../experiments/nen-arena/roster.js";
import { bossMedals } from "../experiments/nen-arena/achievements.js";
import {
  MAX_BOOK_CARDS,
  applyDeckChange,
  basePagesFor,
  applySever,
  cardMaxAffixSlots,
  createEmptyBookState,
  effectivePackCost,
  evaluateBookDeck,
  isGameDeckCard,
  legacyPocketView,
  mergeRolledAffixes,
  normalizeBookState,
  normalizeCardAffixEntry,
  onAdventureEvent,
  consumeRevenge,
  performHarvest,
  performPackOpenBookEffects,
  rollAffixesForPull,
  upgradeAffixRank,
} from "./book-engine.js";
import { PARALLAX_CARD_BY_ID } from "./utils/parallax-cards.ts";
import { normalizeSeriesRewardsClaimed, resolveSeriesCompletionRewards } from "./utils/story-collections.js";
import {
  ENDGAME_TEN_PACK_IDS,
  ENDGAME_TEN_PACKS,
  FULL_ART_TYPES,
  PACK_LADDER_IDS,
  STEREO_ART_PACK_ID,
  addPackVouchers,
  countCollectibleCards,
  echoVoucherId,
  endgamePackView,
  findLadderPack,
  isEndgameTenPack,
  isRegularCard,
  packLadderView,
  packProgressMeta,
  refreshPackUnlocks,
} from "./pack-ladder.js";
import {
  SPELLS,
  applyOpeningDuelBonuses,
  startBattle,
  battleAction,
  battleView,
  buildAdventurePanel,
  buildTravelRoster,
  castSpell,
  chooseEvent,
  defuseCountdown,
  genieWish,
  relicsOnBattleWin,
  relicsOnHarvest,
  relicsOnPackOpen,
  salvageDuplicates,
} from "./spell-engine.js";
import { markOffline, readOfflineAccrual, settleOffline } from "./domain/offline-accrual.ts";
import { repeatedChance } from "./domain/effect-scaling.ts";
import { pocketQuote } from "./domain/production-preview.ts";
import { buildHarvestPreview, isModernHarvestSource, mergeHarvestPreviewIntoEvaluation } from "./domain/harvest-preview.ts";
import { normalizeWidgetAccrualLedgers, readChargeAccrualLedger } from "./domain/accrual-ledger.ts";
import { LEGACY_POND_CAP, POND_CAP, POND_LEGACY_MODE, pondFishAfterCycles, pondGrowthMode } from "./domain/staged-production.ts";
import { MAX_LUCK, TEN_DRAW_PACK, clampLuck, computeNextLuck, drawPack, eligibleCards, findPackConfig } from "./game-rules.js";
import { carryExperience, creditCardExperience, creditFixedExperience, eggProgressOf } from "./domain/growth-credit.ts";
import {
  computeCardLevelById,
  EGG_HATCH_EXP,
  getCardGrowthSpec,
  MASTER_EGG_SET,
  resolveCardLevelValue,
} from "./cards/core/growth-curves.ts";
import { migrateLegacySlimmingOverlays } from "./domain/consumables.ts";
import {
  BOOK_PRESET_IDS,
  commitBookPresetDraft,
  SHORT_ACCRUAL_INTERVAL_MS,
  normalizeBookPresets,
  renameBookPreset,
} from "./domain/book-presets.ts";
import {
  CARD_CATALOG_BY_ID,
  CARD_GROWTH_VERSION,
  duplicateExpForVariant,
  migrateLegacyExpToCopies,
  migrateV3CopiesToV4,
  migrateV6CopiesToCurrent,
  overflowCoinRefundByRank,
} from "./domain/cards-catalog.ts";
import {
  evaluateCardSubAffixMods,
  isSubAffixId,
  maxSubAffixSlots,
  mergeRolledSubAffixV5,
  normalizeCardAffixStateV5,
  rollSubAffixV5,
} from "./domain/sub-affixes.ts";
import {
  PASSIVE_PRIMARY_EFFECTS,
  applyOfflineProduction,
  effectiveShortAccrualIntervalMs,
  treasuryCapacity,
  evaluateActiveBuffs,
  recordPhotoHarvest,
  getPrimaryAffixView,
  interactWithWidget,
  checkpointChargeAccruals,
  resumeStagedProduction,
  chargeAccrualUnitValue,
  transitionChargeAccruals,
  reconcileExpiredProductionOverlays,
  onPackOpenedWidgetsHook,
  touchSleepClockAction,
} from "./domain/widgets-engine.ts";
import {
  advanceEventProgress,
  applyPostEventPassives,
  findNextMainStory,
  incrementStoryPackCounter,
  journeyGaugeForPhase,
  normalizeEventGauge,
  primeEventSpotlight,
  shouldGuaranteeAntokibaTrade,
  shouldGuaranteeDoriasDice,
  triggerJourneyEvent,
} from "./domain/event-engine.ts";
import {
  buildJourneyEventView,
  isConsumedMapJourneyEvent,
  isJourneyEventState,
  resolveJourneyEventChoice,
  startJourneyStoryEvent,
} from "./domain/journey-story-events.ts";
import {
  FIRST_SPELL_PACK_COMBO,
  buildFirstSpellPackDraws,
  createFirstSpellTutorialDuel,
  evaluateDuelGate,
  sanitizeEventChoicesForSpells,
} from "./domain/duel-engine.ts";
import {
  clearObsoleteSlimmingRepair,
  ensureConsumableStock,
  isConsumableCard,
  onConsumableCardDrawn,
} from "./domain/consumables.ts";
import { ECONOMY } from "./domain/economy-config.ts";
import { fundReturns, payReturn, settleWidgetCoins, stampRuby } from "./domain/economy.ts";
import { normalizeSlimmingOverlays } from "./domain/book-limits.ts";
import { acknowledgeCardAdjustmentNotices, prepareCardAdjustmentNotices } from "./domain/card-adjustment-notices.js";
import { normalizeTradeShop, tradeAction } from "./domain/trade-shop.js";
import { islandPass } from "./island-pass.js";
import { acceptsDirectBoost, evaluateBookPipeline } from "./domain/book-pipeline.ts";
import { checkGmEasterEggUnlocks, GM_EASTER_EGG_SPECS } from "./domain/gm-eggs.ts";
import { ARMORY_TAG_IDS, PAUSE_PRESERVE_CARD_IDS, hasCardTag } from "./domain/card-tags.ts";
import {
  ISLAND_MAP_ACHIEVEMENTS,
  ISLAND_MAP_GATE_VERSION,
  RULER_QUIZ_SLOT_TARGET,
  buildIslandMapView,
  countLimeiroSlotProgress,
  getMapSiteSpec,
  hasEarnedRulersBlessing,
  isGenericMinigameSiteId,
  normalizeIslandMapState,
  playAntokibaRpsRound,
  playMapMinigameStep,
  reconcileIslandMapGate,
  syncLimeiroMapAccess,
  unlockIslandMapState,
  startAntokibaRpsMatch,
  startMapMinigameMatch,
} from "./domain/island-map.ts";
import {
  DESIGNATED_CARD_TRIALS,
  STAGE_META,
  TRIAL_DEFEAT_CONSOLATION_LUCK,
  activateJourneyDesignatedTrial,
  buildDesignatedTrialLaunchView,
  buildDiscoveredTrialsMapView,
  buildTrialStageViews,
  createEmptyTrialRecord,
  effectiveClearedStage,
  findNextDesignatedTrial,
  getDesignatedTrialSpec,
  normalizeDesignatedTrialsState,
  startMapDesignatedTrialAttempt,
  trialRetryOffer,
} from "./domain/designated-trials.ts";
import {
  ENDING_VARIANT_SET,
  REGULAR_ENDING_CARD_ID_SET,
  TRUE_ENDING_BONUS_CARD,
  endingProgress,
  hasEndingFinish,
} from "./domain/endings.js";
import {
  getAttendantGuidance,
  isOnboardingActive,
  isOnboardingFirstJourney,
  ONBOARDING_AFFIX_EVENT_ID,
  ONBOARDING_BUBBLE_EVENT_ID,
  resolveOnboardingPackOverride,
  resolveOnboardingStage,
} from "./domain/onboarding-script.ts";

const HOUR_MS = 60 * 60 * 1000;

export const DUEL_VISIBLE_CARD_IDS = new Set([
  ...ARMORY_TAG_IDS,
  "019", "021", "055", "057", "073", "598",
]);

const ANGEL_BREATH_ID = "017";
const SILVER_HOUND_ID = "098";
const ACCOMPANY_GUIDE_CARD_ID = "1039";

// -003 can only act on an actual journey opponent. Keep the stage-id aliases
// accepted by the UI/API, but persist the canonical NPC id because that is
// what event-engine and the travel roster compare against.
const GM_EXCLUDABLE_TARGETS = new Map(
  RIVALS.flatMap((stage) => {
    const npcId = realNpc(stage.id);
    return npcId ? [[String(stage.id), String(npcId)], [String(npcId), String(npcId)]] : [];
  }),
);

function gmExclusionCandidates(bookState, excluded) {
  const known = new Set([
    ...(Array.isArray(bookState?.knownOpponents) ? bookState.knownOpponents : []),
    ...(Array.isArray(bookState?.adventure?.met) ? bookState.adventure.met : []),
    ...(Array.isArray(bookState?.nenArena?.profile?.known) ? bookState.nenArena.profile.known : []),
  ].map(String));
  const encountered = [];
  for (const [alias, npcId] of GM_EXCLUDABLE_TARGETS) {
    if (alias !== npcId && !known.has(alias) && !known.has(npcId)) continue;
    if (!encountered.includes(npcId) && !excluded.has(npcId)) encountered.push(npcId);
  }
  // A completed/legacy save can retain no encounter ledger while the GM card
  // is already unlocked. In that case the real roster is still the only safe
  // target pool; it never accepts arbitrary strings or event keys.
  if (encountered.length > 0) return encountered;
  return [...new Set(GM_EXCLUDABLE_TARGETS.values())].filter((id) => !excluded.has(id));
}

function ensureAccompanyGuideState(bookState) {
  if (!bookState.adventure || typeof bookState.adventure !== "object") bookState.adventure = {};
  if (Object.prototype.hasOwnProperty.call(bookState.adventure, "accompanyGuidePending")) {
    bookState.adventure.accompanyGuidePending = Boolean(bookState.adventure.accompanyGuidePending);
  }
  return bookState.adventure;
}

/** Record the first real 1039 acquisition before the caller persists its delta. */
function noteAccompanyGuideAcquisition(bookState, { priorRecorded = false } = {}) {
  if (!Array.isArray(bookState.catalogUnlocked)) bookState.catalogUnlocked = [];
  if (!bookState.catalogUnlocked.includes(ACCOMPANY_GUIDE_CARD_ID)) {
    bookState.catalogUnlocked.push(ACCOMPANY_GUIDE_CARD_ID);
  }
  if (!priorRecorded) {
    ensureAccompanyGuideState(bookState).accompanyGuidePending = true;
    return true;
  }
  return false;
}

function noteAccompanyGuideFromCollectionDelta(bookState, changes, options = {}) {
  const acquired = (changes || []).some((change) =>
    String(change?.cardId ?? change?.id ?? "") === ACCOMPANY_GUIDE_CARD_ID && int(change?.delta) > 0,
  );
  return acquired ? noteAccompanyGuideAcquisition(bookState, options) : false;
}

export const ADVENTURE_ROUTES = Object.freeze([
  "intro/register",
  "vaults/claim",
  "pocket/claim",
  "book/ending",
  "book/sever",
  "book/bind-cushion",
  "presets/rename",
  "consumables/use",
  "genie/wish",
  "spells/cast",
  "battle/action",
  "battle/preset",
  "event/choose",
  "relics/salvage",
  "adventure/ack",
  "widgets/interact",
  "events/trigger",
  "easter-egg/trigger",
  "gm/toy",
  "trade/visit",
  "trade/buy",
  "trade/use",
  "arena/accept",
  "arena/settings",
  "arena/start",
  "arena/turn",
  "map/explore",
  "map/rps-start",
  "map/rps-play",
  "map/minigame-start",
  "map/minigame-play",
  "trials/start",
  "trials/resolve",
]);

/* ---------- small helpers ---------- */

export function ruleError(code, message, status = 400, details = undefined) {
  const err = new Error(message);
  err.code = code;
  err.status = status;
  if (details !== undefined) err.details = details;
  err.isRuleError = true;
  return err;
}

/** Errors thrown by the rule modules carry { code, status }. */
export function isRuleError(err) {
  return Boolean(err && typeof err === "object" && typeof err.code === "string" && Number.isInteger(err.status));
}

function int(value, fallback = 0) {
  const n = Math.floor(Number(value));
  return Number.isFinite(n) ? n : fallback;
}

function iso(ms) {
  return new Date(Number(ms)).toISOString();
}

function compactOnboardingTutorial(bookState, stage) {
  const prev = bookState?.tutorial && typeof bookState.tutorial === "object" ? bookState.tutorial : {};
  if (stage === "done") return { step: "done" };
  if (stage === "open_starter") return { step: "open" };
  if (stage === "place_022") return { step: "place" };
  if (stage === "harvest_022") return { step: "harvest" };
  return {
    step: prev.step || "done",
    stage,
    ...(int(prev.scriptedPacksOpened) > 0 ? { scriptedPacksOpened: int(prev.scriptedPacksOpened) } : {}),
    ...(prev.bubbleEventDone ? { bubbleEventDone: true } : {}),
    ...(prev.affixEventDone ? { affixEventDone: true } : {}),
    ...(prev.bubblePlayed ? { bubblePlayed: true } : {}),
    ...(prev.comboRefreshed ? { comboRefreshed: true } : {}),
  };
}

function syncOnboardingTutorial(bookState, ctx = {}) {
  if (!bookState?.tutorial || typeof bookState.tutorial !== "object") return "done";
  const stage = resolveOnboardingStage(bookState, ctx);
  bookState.tutorial = compactOnboardingTutorial(bookState, stage);
  return stage;
}

function catalogMap(catalogById, catalog) {
  if (catalogById instanceof Map) return catalogById;
  return new Map((Array.isArray(catalog) ? catalog : []).map((c) => [String(c.id), c]));
}

function catalogList(catalog, catalogById) {
  if (Array.isArray(catalog)) return catalog;
  return catalogById instanceof Map ? Array.from(catalogById.values()) : [];
}

/** { owned:Set, collectible:Set, alts:Set } from a "<id>|<variant>" → copies record (gm excluded; collectible excludes spells). */
export function collectionSets(collection = {}, catalogById = null) {
  const owned = new Set();
  const collectible = new Set();
  const alts = new Set();
  for (const [key, copies] of Object.entries(collection || {})) {
    if (!(Number(copies) > 0)) continue;
    const [cid, variant] = String(key).split("|");
    const card = catalogById instanceof Map ? catalogById.get(cid) : null;
    if (card?.type === "gm") continue;
    owned.add(cid);
    const isSpell = card ? card.type === "spell" : /^10\d\d$/.test(cid);
    if (!isSpell && !cid.startsWith("-")) collectible.add(cid);
    if (variant === "alt") alts.add(cid);
  }
  return { owned, collectible, alts };
}

/** Merges physical alt copies with permanent full-art / stereo catalog unlocks so salvaging never drops 2nd sub-affix slots. */
function effectiveAltSet(alts, bookState) {
  const merged = new Set(alts instanceof Set ? alts : alts || []);
  if (Array.isArray(bookState?.catalogAltUnlocked)) {
    for (const id of bookState.catalogAltUnlocked) merged.add(String(id));
  }
  if (Array.isArray(bookState?.catalogStereoUnlocked)) {
    for (const id of bookState.catalogStereoUnlocked) merged.add(String(id));
  }
  return merged;
}

/** Applies [{cardId, variant, delta}] to a copy of the record. Throws if any copy count would go negative. */
export function applyCollectionDelta(collection = {}, changes = []) {
  const next = { ...(collection || {}) };
  for (const { cardId, variant, delta } of changes || []) {
    const key = `${cardId}|${variant === "alt" ? "alt" : "normal"}`;
    const value = int(next[key]) + int(delta);
    if (value < 0) throw ruleError("COLLECTION_UNDERFLOW", "卡牌数量不足", 409);
    if (value === 0) delete next[key];
    else next[key] = value;
  }
  return next;
}

function addChange(list, cardId, variant, delta) {
  const id = String(cardId);
  const v = variant === "alt" ? "alt" : "normal";
  const hit = list.find((c) => c.cardId === id && c.variant === v);
  if (hit) hit.delta += delta;
  else list.push({ cardId: id, variant: v, delta });
}

// In v6 the passbook (or its strongest copy) owns the floor. The legacy
// contributor list describes unrelated cards and would animate a false payout.
function passbookContributors(buffs) {
  const id = buffs.passbookSource;
  if (!id || !buffs.passbookFloor) return [];
  const name = id === "035" ? "变色龙猫" : "幸运存折";
  return [{ id, name, short: id + " " + name, bonus: buffs.passbookFloor, tone: "gold" }];
}

// A new record is always saved together with the packs it unlocked. An older
// record that clears an unopened tier can come from a non-producing card, or
// from the old thresholds. Archive it once, preserving every existing unlock.
// The current deck is evaluated immediately afterwards, so genuine producers
// qualify without having to be removed and placed again.
function reconcileLegacyPeak(book) {
  const peak = int(book.stats?.maxCardMultX100);
  if (!peak) return;
  let verified = 0;
  for (const pack of ENDGAME_TEN_PACKS) {
    const target = pack.unlock.find(c => c.kind === "maxCardMult")?.target;
    if (!target || peak < target * 100) continue;
    if (book.unlockedPacks?.includes(pack.id)) {
      verified = Math.max(verified, target * 100);
      continue;
    }
    const counters = book.counters ??= {};
    counters["legacy:mult100"] = Math.max(peak, int(counters["legacy:mult100"]));
    book.stats.maxCardMultX100 = verified;
    break;
  }
}

function rememberProducerPeak(book, pipeline) {
  const hundredths = Math.floor((pipeline?.maxActiveEffectiveMult || 1) * 100 + 1e-8);
  const stats = book.stats ??= {};
  if (hundredths <= Math.max(100, int(stats.maxCardMultX100))) return false;
  stats.maxCardMultX100 = hundredths;
  return true;
}

function ladderFacts({ owned, catalogById, paidPacksCount, bookState }) {
  const stats = bookState?.stats || {};
  return {
    ownedCardIds: owned,
    catalogById,
    paidPacksCount: int(paidPacksCount),
    packCoinsSpent: int(stats.packCoinsSpent),
    widgetActions: Math.max(int(stats.widgetActions), int(stats.harvests)),
    widgetCoinsTotal: Math.max(int(stats.widgetCoinsTotal), int(stats.harvestCoinsTotal)),
    eventsDone: int(stats.eventsDone),
    harvests: int(stats.harvests),
    harvestCoinsTotal: int(stats.harvestCoinsTotal),
    bestHarvest: Math.max(int(stats.bestHarvest), int(stats.maxSingleHarvestCoins)),
    maxCardMult: int(stats.maxCardMultX100) / 100,
  };
}

// These introductions may still be found earlier on the road. Once the
// chapter is complete, the player can deliberately visit a fogged pin.
// This same eligibility list is used to render the map and to authorize it.
function mapIntroductions(book, facts) {
  const map = book?.islandMap;
  if (!map?.unlocked) return [];
  const done = book.eventGauge?.completedMainStoryIds || [];
  const offers = [];
  if (!map.unlockedSites.includes("antokiba_trade") &&
      (done.includes("story_06_specified_vault") || shouldGuaranteeAntokibaTrade(book, facts))) {
    offers.push({ siteId: "antokiba_trade", eventId: "antokiba_trade_invite", label: "拜访交换店" });
  }
  if (!map.unlockedSites.includes("dorias_casino") &&
      (done.includes("story_04_dorias_dice") || shouldGuaranteeDoriasDice(book, facts))) {
    offers.push({ siteId: "dorias_casino", eventId: "dorias_triple_dice", label: "前往命运骰台" });
  }
  return offers;
}

function storyFacts({ owned, collectible, alts, paidPacksCount, bookState }) {
  const stats = bookState?.stats || {};
  const uniqueOwned = countCollectibleCards(collectible ?? owned ?? new Set(), CARD_CATALOG_BY_ID, bookState?.catalogUnlocked);
  return {
    uniqueOwned,
    altOwned: alts instanceof Set ? alts.size : 0,
    paidPacksCount: int(paidPacksCount),
    packCoinsSpent: int(stats.packCoinsSpent),
    widgetActions: Math.max(int(stats.widgetActions), int(stats.harvests)),
    widgetCoinsTotal: Math.max(int(stats.widgetCoinsTotal), int(stats.harvestCoinsTotal)),
    eventsDone: int(stats.eventsDone),
    storyPackCounter: int(bookState?.storyPackCounter),
    firstSpellDuelCompleted: Boolean(bookState?.firstSpellDuelCompleted),
    firstSpellPackOpened: Boolean(bookState?.firstSpellPackOpened),
    catalogCount: uniqueOwned,
    arenaHistory: Boolean(bookState?.nenArena?.match || bookState?.nenArena?.profile?.done?.length ||
      bookState?.nenArena?.profile?.seen || bookState?.nenArena?.profile?.known?.length ||
      bookState?.islandMap?.unlocked || uniqueOwned >= 24),
    unlockedMapSiteIds: bookState?.islandMap?.unlockedSites,
    ownedCardIds: owned,
  };
}

function evaluate({ bookState, owned, alts, catalogById, coins, now }) {
  return evaluateBookDeck({
    bookState,
    ownedCardIds: owned,
    altCardIds: alts,
    catalogById,
    walletCoins: Math.max(0, int(coins)),
    now,
  });
}

function activeSlots(ev) {
  return (ev?.slots || []).filter((s) => !s.overflow);
}

/** ctx for spell-engine (contract §7.5). */
function spellContext({ bookState, collection, catalog, catalogById, coins, owned, alts = new Set(), ev, random, now }) {
  const buffEval = evaluateActiveBuffs(bookState, {
    now,
    ownedCardIds: owned,
    altCardIds: alts,
    walletCoins: Math.max(0, int(coins)),
    basePages: ev?.baseSlots || 3,
  });
  const isV6 = Number(bookState?.schemaVersion) >= 6;
  const severActive = !isV6 && Boolean(buffEval.pipeline?.slots?.some((s) => s.active && (s.mimicCardId ?? s.cardId) === "014") || ev?.sever?.active);
  const severed = severActive ? (Array.isArray(bookState?.severed) ? bookState.severed.slice(0, buffEval.severCap) : []) : [];
  const regularCards = catalogList(catalog, catalogById).filter((c) => isRegularCard(c, { severed }) && (c.type === "slot" || c.type === "item"));
  const revengeReadyV6 = Boolean(
    buffEval.pipeline?.slots?.some((s) => s.active && (s.mimicCardId ?? s.cardId) === "055") &&
      (Number(bookState?.widgets?.["055"]?.custom?.grudge) || 0) >= 3,
  );
  const duelBonusCoins = {
    ...((!isV6 && ev?.battleMods?.duelBonusCoins && typeof ev.battleMods.duelBonusCoins === "object")
      ? ev.battleMods.duelBonusCoins
      : {}),
    ...(buffEval.duelBonusCoins && typeof buffEval.duelBonusCoins === "object" ? buffEval.duelBonusCoins : {}),
  };
  const bowSlot = buffEval.pipeline?.slots?.find(
    (s) => s.active && String(s.cardId) === "086",
  );
  if (bowSlot) {
    duelBonusCoins["086"] = Math.max(
      Number(duelBonusCoins["086"]) || 0,
      Math.round(resolveCardLevelValue("086", bowSlot.effectiveLevel || 1, 0)),
    );
  }
  const muscleOverlay = (Array.isArray(bookState?.activeOverlays) ? bookState.activeOverlays : []).find(
    (overlay) => overlay?.kind === "muscle_duel_boost" &&
      (!overlay.expiresAt || Number(overlay.expiresAt) > now) &&
      (overlay.chargesLeft === undefined || Number(overlay.chargesLeft) > 0),
  );
  if (muscleOverlay) {
    duelBonusCoins["070"] = Math.max(0, Math.floor(Number(muscleOverlay.value) || 0));
  }
  const mergedBattleMods = {
    ...(isV6 ? {} : (ev?.battleMods || {})),
    ...(revengeReadyV6 ? { revengeReady: true } : {}),
    ...(buffEval.seeIntent ? { seeIntent: true } : {}),
    ...(buffEval.revealCards > 0 ? { revealCards: isV6 ? buffEval.revealCards : Math.max(Number(ev?.battleMods?.revealCards) || 0, buffEval.revealCards) } : {}),
    ...(buffEval.ignoreWall ? { ignoreWall: true } : {}),
    ...(buffEval.startStun ? { startStun: true } : {}),
    ...(buffEval.alwaysFlee ? { alwaysFlee: true } : {}),
    ...(buffEval.hideStart ? { hideStart: true } : {}),
    ...(buffEval.firstTurnRandomEnemy ? { firstTurnRandomEnemy: true } : {}),
    ...(buffEval.stealChooseCard ? { stealChooseCard: true } : {}),
    ...(buffEval.stealPriorityRare ? { stealPriorityRare: true } : {}),
    ...(buffEval.stealCount > 1 ? { stealCount: isV6 ? buffEval.stealCount : Math.max(Number(ev?.battleMods?.stealCount) || 1, buffEval.stealCount) } : {}),
    ...(buffEval.hasStoneDecoy ? { stoneDecoy: true } : {}),
    ...(buffEval.hasDarkJade ? { curseTransfer: true } : {}),
    ...(buffEval.hasPaladin ? { wallToReflect: true } : {}),
    ...(buffEval.doubleCastDuel ? { doubleCast: true } : {}),
    ...(buffEval.doubleCastZeroAlert ? { doubleCastZeroAlert: true } : {}),
    ...(buffEval.duelBonusCoins?.["094"] ? { stealBonusCoins: Math.max(Number(ev?.battleMods?.stealBonusCoins) || 0, buffEval.duelBonusCoins["094"]) } : {}),
    duelBonusCoins,
    ...(buffEval.soulEscapePct > 0 ? { soulEscapePct: buffEval.soulEscapePct } : {}),
    // The Book/session view keeps a legacy 10-point fallback for callers with
    // no 084 equipped.  Only an equipped paladin may feed luck into duel
    // reflection; otherwise ordinary 1004 reflection would mint that fallback.
    ...(buffEval.hasPaladin && buffEval.paladinLuckBonus > 0 ? { paladinLuckBonus: buffEval.paladinLuckBonus } : {}),
    ...(buffEval.rememberOpponents ? { rememberNpc: true } : {}),
    ...(buffEval.muscleDuelBoost ? { muscleDuelBoost: true } : {}),
    ...(buffEval.firstStrikePierce ? { firstStrikePierce: true } : {}),
    ...(buffEval.firstStrikeIgnoreWall ? { firstStrikeIgnoreWall: true } : {}),
    ...(buffEval.walletProtect ? { walletProtect: true } : {}),
    ...(buffEval.fortressStart ? { fortressStart: true } : {}),
    ...(buffEval.fakeArmorDecoy ? { fakeArmorDecoy: true } : {}),
    ...(buffEval.counterOnSteal ? { counterOnSteal: true } : {}),
    ...(buffEval.counterStunOnSteal ? { counterStunOnSteal: true } : {}),
    ...(buffEval.immuneTeleport ? { immuneTeleport: true } : {}),
    ...(buffEval.startWolfWeaken > 0 ? { startWolfWeaken: buffEval.startWolfWeaken } : {}),
    ...(buffEval.duelCoinMult > 1 ? { duelCoinMult: buffEval.duelCoinMult } : {}),
    shields: Math.max(Number(ev?.battleMods?.shields) || 0, buffEval.startShields || 0),
  };
  const activeArmory = (buffEval.pipeline?.slots || [])
    .filter((s) => s.active && DUEL_VISIBLE_CARD_IDS.has(String(s.cardId)))
    .map((s) => {
      const card = catalogById instanceof Map ? catalogById.get(String(s.cardId)) : null;
      const pv = card ? getPrimaryAffixView(card, { exp: bookState?.cardExp?.[s.cardId] || 0 }) : null;
      return {
        id: String(s.cardId),
        name: card?.name || String(s.cardId),
        rank: card?.rank || "B",
        level: s.effectiveLevel || 1,
        effectLine: pv?.effectLine || PASSIVE_PRIMARY_EFFECTS[String(s.cardId)] || "对决武装生效中",
      };
    });
  const mergedEventMods = {
    ...(ev?.eventMods || {}),
    ...(buffEval.markBestEventChoice ? { markBest: true } : {}),
    ...(buffEval.immuneEventNegative ? { immuneNegative: true } : {}),
  };
  return {
    random,
    now,
    wallet: Math.max(0, int(coins)),
    collection,
    owned,
    catalogById,
    regularCards,
    photoStudioActive: Boolean(buffEval.pipeline.byCardId.get("056")?.active),
    battleMods: mergedBattleMods,
    eventMods: mergedEventMods,
    activeArmory,
    bookState,
    helpers: {
      usesV5Affixes: true,
      rollAffixesForPull: (card, variant, r) => {
        const sub = rollSubAffixV5({ variant: variant === "alt" ? "alt" : "normal", guaranteed: true, random: r });
        return sub ? [sub] : [];
      },
      mergeRolledAffixes: (prev, rolled, hasAlt) => {
        let entry = prev;
        const outcomes = [];
        for (const sub of rolled || []) {
          const m = mergeRolledSubAffixV5(entry, sub, hasAlt);
          entry = m.entry;
          outcomes.push({ ...sub, status: m.outcome });
        }
        return { entry, outcomes };
      },
      upgradeAffixRank,
      cardMaxAffixSlots,
    },
  };
}

function resolveDuelPresetId(bookState) {
  const battlePid = bookState?.adventure?.battle?.duelPresetId;
  if (BOOK_PRESET_IDS.includes(battlePid)) return battlePid;
  const savedPid = bookState?.duelPresetId;
  if (BOOK_PRESET_IDS.includes(savedPid)) {
    const deck = bookState?.presets?.[savedPid]?.deck;
    if (Array.isArray(deck) && deck.length > 0) return savedPid;
  }
  return BOOK_PRESET_IDS.includes(bookState?.activePresetId) ? bookState.activePresetId : "preset_1";
}

function duelSpellContext({ bookState, collection, catalog, catalogById, coins, owned, alts = new Set(), ev, random, now, presetId = null }) {
  const norm = normalizeBookPresets(bookState?.presets, bookState?.activePresetId, bookState?.deck || []);
  const pid = BOOK_PRESET_IDS.includes(presetId) ? presetId : resolveDuelPresetId(bookState);
  const presetName = norm.presets[pid]?.name || null;
  if (pid === norm.activePresetId) {
    const base = spellContext({ bookState, collection, catalog, catalogById, coins, owned, alts, ev, random, now });
    return { ...base, duelPresetId: pid, duelPresetName: presetName, duelEv: ev };
  }
  const byId = catalogMap(catalogById, catalog);
  const filteredDeck = Array.from(
    new Set(
      (norm.presets[pid]?.deck || [])
        .map(String)
        .filter((id) => owned.has(id) && isGameDeckCard(byId.get(id))),
    ),
  );
  const evalBook = { ...bookState, deck: filteredDeck, activePresetId: pid };
  const duelEv = evaluate({ bookState: evalBook, owned, alts, catalogById: byId, coins, now });
  const base = spellContext({ bookState: evalBook, collection, catalog, catalogById: byId, coins, owned, alts, ev: duelEv, random, now });
  return { ...base, bookState, duelPresetId: pid, duelPresetName: presetName, duelEv };
}

function refreshOpeningBattleForDuelCtx(pendingBattle, bookState, freshCtx) {
  if (
    !pendingBattle ||
    pendingBattle.rhythm ||
    pendingBattle.tutorial ||
    pendingBattle.turn !== 1 ||
    (pendingBattle.flags?.castsThisTurn || 0) !== 0
  ) {
    return;
  }
  const m = freshCtx.battleMods || {};
  pendingBattle.mods = { ...m };
  if (freshCtx.duelPresetId) pendingBattle.duelPresetId = freshCtx.duelPresetId;
  if (pendingBattle.player) {
    pendingBattle.player.shields = Math.max(0, Math.floor(Number(m.shields) || 0));
    pendingBattle.player.veil = m.hideStart ? 2 : 0;
    pendingBattle.player.fortress = Boolean(m.fortressStart);
  }
  if (pendingBattle.flags) {
    pendingBattle.flags.probe = Boolean(m.probe);
  }
  const wolfCount = Math.max(0, Math.min(3, Math.floor(Number(m.startWolfWeaken) || 0)));
  if (pendingBattle.npc) {
    const ambushStun = Math.max(0, int(pendingBattle.ambushStun));
    pendingBattle.npc.stunned = Math.max(ambushStun, m.startStun ? 1 : 0);
    pendingBattle.npc.pinned = wolfCount;
  }
  if (pendingBattle.pouch && pendingBattle.loot) {
    const baseCoins = Number.isFinite(Number(pendingBattle.basePouchCoins))
      ? Math.max(0, int(pendingBattle.basePouchCoins))
      : Math.max(0, int(pendingBattle.pouch.coins) + int(pendingBattle.loot.coins));
    pendingBattle.basePouchCoins = baseCoins;
    pendingBattle.pouch.coins = baseCoins;
    pendingBattle.loot.coins = 0;
    applyOpeningDuelBonuses(pendingBattle, m);
  }
  if (Array.isArray(pendingBattle.pouch?.cards)) {
    for (const c of pendingBattle.pouch.cards) c.revealed = false;
    if (pendingBattle.pouch) pendingBattle.pouch.coinsRevealed = false;
    if (m.rememberNpc && (bookState.adventure?.met || []).includes(pendingBattle.npcId)) {
      for (const c of pendingBattle.pouch.cards) c.revealed = true;
      if (pendingBattle.pouch) pendingBattle.pouch.coinsRevealed = true;
    } else {
      let need = Math.floor(Number(m.revealCards) || 0) + (wolfCount >= 2 ? 1 : 0);
      for (const c of pendingBattle.pouch.cards) {
        if (need <= 0) break;
        c.revealed = true;
        need -= 1;
      }
    }
  }
}

// 023 grants one event-reward charge.  Consume it only after the corresponding
// journey has actually resolved; opening the widget or merely showing an
// interactive event must not silently burn the reward.
function consumeEventRewardBoost(bookState, now = Date.now()) {
  if (!Array.isArray(bookState?.activeTempBuffs)) return false;
  let consumed = false;
  const kept = [];
  for (const buff of bookState.activeTempBuffs) {
    const charges = buff?.chargesLeft === undefined
      ? 1
      : Math.max(0, Math.floor(Number(buff.chargesLeft) || 0));
    const eligible = buff?.kind === "event_reward_boost"
      && charges > 0
      && (!buff.expiresAt || buff.expiresAt > now);
    if (!consumed && eligible) {
      consumed = true;
      if (charges > 1) kept.push({ ...buff, chargesLeft: charges - 1 });
      continue;
    }
    kept.push(buff);
  }
  bookState.activeTempBuffs = kept;
  return consumed;
}

function activeBehaviorSlotIndex(buffEval, behaviorId) {
  let activeIndex = 0;
  for (const slot of buffEval?.pipeline?.slots || []) {
    if (!slot.active) continue;
    if ((slot.mimicCardId ?? slot.cardId) === behaviorId) return activeIndex;
    activeIndex += 1;
  }
  return -1;
}

/* ---------- 1. load / normalize (with lossless v5 -> v6 upgrade) ---------- */

export function prepareBookState(raw, { collection = {}, catalogById, catalog, paidPacksCount = 0, legacy = {}, now = Date.now() } = {}) {
  const byId = catalogMap(catalogById, catalog);
  const { owned, collectible, alts: physicalAlts } = collectionSets(collection, byId);
  const initialAlts = effectiveAltSet(physicalAlts, raw);
  const bookState = normalizeBookState(raw, { ownedCardIds: owned, altCardIds: initialAlts, catalogById: byId, legacy, now });
  if (raw?.offlineAccrual) bookState.offlineAccrual = readOfflineAccrual(raw);
  const presetNorm = normalizeBookPresets(raw?.presets ?? bookState.presets, raw?.activePresetId ?? bookState.activePresetId, bookState.deck);
  for (const pid of BOOK_PRESET_IDS) {
    if (presetNorm.presets[pid]?.deck && byId.size > 0) {
      presetNorm.presets[pid].deck = presetNorm.presets[pid].deck.filter((cid) => isGameDeckCard(byId.get(String(cid)))).slice(0, MAX_BOOK_CARDS);
    }
  }
  bookState.activePresetId = presetNorm.activePresetId;
  const rawDuelPid = raw?.duelPresetId ?? bookState.duelPresetId;
  if (BOOK_PRESET_IDS.includes(rawDuelPid)) {
    bookState.duelPresetId = rawDuelPid;
  } else {
    delete bookState.duelPresetId;
  }
  bookState.presets = presetNorm.presets;
  bookState.deckSwitchCooldownUntil = 0; // v6: zero global swap cooldown!
  if (!bookState.cardExp || typeof bookState.cardExp !== "object") bookState.cardExp = {};
  // Preserve ALL cards' growth progress from raw.cardExp (v4 normalizeBookState only kept legacy GROWTH_BASE cards!)
  if (raw?.cardExp && typeof raw.cardExp === "object") {
    for (const [cid, val] of Object.entries(raw.cardExp)) {
      const n = Math.max(0, Math.floor(Number(val) || 0));
      if (n > 0) bookState.cardExp[String(cid)] = Math.max(int(bookState.cardExp[String(cid)]), n);
    }
  }
  if (!bookState.v5Affixes || typeof bookState.v5Affixes !== "object") {
    bookState.v5Affixes = raw?.v5Affixes && typeof raw.v5Affixes === "object" ? { ...raw.v5Affixes } : {};
  }
  if (!bookState.widgets || typeof bookState.widgets !== "object") {
    bookState.widgets = raw?.widgets && typeof raw.widgets === "object" ? { ...raw.widgets } : {};
  }
  normalizeWidgetAccrualLedgers(bookState.widgets);
  if (!Array.isArray(bookState.activeTempBuffs)) {
    bookState.activeTempBuffs = Array.isArray(raw?.activeTempBuffs) ? [...raw.activeTempBuffs] : [];
  }
  bookState.activeOverlays = normalizeSlimmingOverlays(raw?.activeOverlays ?? bookState.activeOverlays, now);
  if (typeof bookState.firstSpellPackOpened !== "boolean") {
    bookState.firstSpellPackOpened = Boolean(raw?.firstSpellPackOpened);
  }
  if (typeof bookState.firstSpellDuelCompleted !== "boolean") {
    bookState.firstSpellDuelCompleted = Boolean(raw?.firstSpellDuelCompleted);
  }
  bookState.eventGauge = normalizeEventGauge(raw?.eventGauge ?? bookState.eventGauge);
  bookState.cushionTargetId = typeof raw?.cushionTargetId === "string" ? raw.cushionTargetId : (bookState.cushionTargetId ?? null);
  bookState.altMeter = raw?.altMeter && typeof raw.altMeter === "object" ? { ...raw.altMeter } : (bookState.altMeter ?? { value: 0, max: 100, lastAccrualAt: 0 });
  bookState.sleepClock = raw?.sleepClock && typeof raw.sleepClock === "object" ? { ...raw.sleepClock } : (bookState.sleepClock ?? { lastActionAt: 0, lastClaimDay: null, claimableCoins: 0 });
  bookState.pendingEventPreview = raw?.pendingEventPreview ?? bookState.pendingEventPreview ?? null;
  bookState.storyPackCounter = Math.max(0, int(raw?.storyPackCounter ?? bookState.storyPackCounter));
  bookState.blankMapProgress = Math.max(0, int(raw?.blankMapProgress ?? bookState.blankMapProgress));
  bookState.blankMapCompleted = Boolean(raw?.blankMapCompleted ?? bookState.blankMapCompleted);
  if (raw?.tradeShop) bookState.tradeShop = normalizeTradeShop(raw.tradeShop);
  const hasTradeShopHistory = Boolean(
    bookState.tradeShop &&
      (bookState.tradeShop.day ||
        bookState.tradeShop.revision > 0 ||
        (Array.isArray(bookState.tradeShop.offers) && bookState.tradeShop.offers.length > 0) ||
        Object.keys(bookState.tradeShop.stock || {}).length > 0),
  );
  bookState.islandMap = reconcileIslandMapGate(raw?.islandMap ?? bookState.islandMap, {
    completedMainStoryIds: bookState.eventGauge?.completedMainStoryIds || [],
    hasTradeShopHistory,
  });
  bookState.designatedTrials = normalizeDesignatedTrialsState(raw?.designatedTrials ?? bookState.designatedTrials);
  if (isConsumedMapJourneyEvent(bookState.adventure?.event, bookState)) {
    bookState.adventure.event = null;
  }
  bookState.villagerHealed = Boolean(raw?.villagerHealed ?? bookState.villagerHealed);
  bookState.discoveredEggs = Array.from(
    new Set(
      (Array.isArray(raw?.discoveredEggs) ? raw.discoveredEggs : Array.isArray(bookState.discoveredEggs) ? bookState.discoveredEggs : [])
        .map(String)
        .filter(Boolean),
    ),
  );
  bookState.knownOpponents = Array.isArray(raw?.knownOpponents) ? [...raw.knownOpponents] : (bookState.knownOpponents ?? []);
  // Transfer historical encounters once. After migration, only a resolved
  // story adds opponents. A spell cast or a practice win is not a new meeting.
  if (raw?.nenArena?.profile?.journey !== true) {
    const previous = new Set([...bookState.knownOpponents, ...(bookState.adventure?.met || [])]
      .map((id) => opponentAlias[id] || id));
    if (bookState.firstSpellDuelCompleted) previous.add("collector");
    const profile = bookState.nenArena.profile;
    const known = RIVALS.filter((stage) => previous.has(stage.id) || profile.known?.includes(stage.id));
    if (known.length) profile.known = known.map((stage) => stage.id);
  }
  // Completed saves may lose a portal flag in compact imports. An unresolved
  // story remains resumable, so only repair after the player has made a choice.
  if (!arenaOpen(bookState) && bookState.eventGauge.completedMainStoryIds.includes(BISKY_STORY) &&
      bookState.adventure?.event?.storyId !== BISKY_STORY) {
    bookState.islandMap = unlockIslandMapState(bookState.islandMap, now, ARENA_SITE);
  }
  bookState.gmUnlocked = Array.isArray(raw?.gmUnlocked) ? [...raw.gmUnlocked] : (bookState.gmUnlocked ?? []);
  bookState.gmExcludedIds = Array.isArray(raw?.gmExcludedIds) ? [...raw.gmExcludedIds] : (bookState.gmExcludedIds ?? []);
  bookState.consumables = raw?.consumables && typeof raw.consumables === "object" ? { ...raw.consumables } : (bookState.consumables ?? {});
  clearObsoleteSlimmingRepair(bookState);
  bookState.catalogUnlocked = Array.from(new Set([...(Array.isArray(raw?.catalogUnlocked) ? raw.catalogUnlocked : []), ...owned]));
  const accompanyGuide = ensureAccompanyGuideState(bookState);
  if (raw?.adventure?.accompanyGuidePending === true) accompanyGuide.accompanyGuidePending = true;
  else delete accompanyGuide.accompanyGuidePending;
  bookState.catalogAltUnlocked = Array.from(new Set([...(Array.isArray(raw?.catalogAltUnlocked) ? raw.catalogAltUnlocked : []), ...physicalAlts]));
  // A pre-stereo alt (or ownership of a card with layered art) never grants
  // this edition. Preserve the permanent unlock even after salvage.
  bookState.catalogStereoUnlocked = Array.from(new Set(
    (Array.isArray(raw?.catalogStereoUnlocked) ? raw.catalogStereoUnlocked : [])
      .map(String).filter(id => PARALLAX_CARD_BY_ID.has(id) && byId.has(id)),
  ));
  // A cleared stage cannot pay its first-clear prize again. Repair only the
  // permanent register when an older save kept the result but lost the finish.
  function restoreFinish(id, stage) {
    if (!byId.has(id) || stage < 1) return;
    if (!bookState.catalogUnlocked.includes(id)) bookState.catalogUnlocked.push(id);
    if (stage < 2) return;
    if (!bookState.catalogAltUnlocked.includes(id)) bookState.catalogAltUnlocked.push(id);
    if (stage >= 3 && PARALLAX_CARD_BY_ID.has(id) && !bookState.catalogStereoUnlocked.includes(id)) {
      bookState.catalogStereoUnlocked.push(id);
    }
  }
  for (const trial of DESIGNATED_CARD_TRIALS) {
    restoreFinish(trial.cardId, bookState.designatedTrials.records[trial.id]?.clearedStage ?? 0);
  }
  const map = bookState.islandMap;
  for (const prize of ISLAND_MAP_ACHIEVEMENTS) {
    if (!prize.rewardStereo) continue;
    // Arena badges are earned on the first win, well before the master prize.
    const stage = prize.siteId === "antokiba_rps" ? map.rps.clearedStage
      : prize.siteId === "soufrabi_dodgeball" ? map.minigames[prize.siteId]?.clearedStage ?? 0
      : map.achievements.includes(prize.id) ? 3 : 0;
    restoreFinish(prize.rewardCardId, stage);
  }
  // A higher finish implies its underlying dex records even after the last
  // physical copy was spent. Never grant another copy or a higher finish.
  for (const id of bookState.catalogStereoUnlocked) {
    if (!bookState.catalogAltUnlocked.includes(id)) bookState.catalogAltUnlocked.push(id);
  }
  const recorded = new Set(bookState.catalogUnlocked);
  for (const id of bookState.catalogAltUnlocked) {
    if (byId.has(id) && byId.get(id).type !== "gm") recorded.add(id);
  }
  bookState.catalogUnlocked = [...recorded];
  // Enforce the 99/100 Designated Pocket gate for Limeiro Castle (000):
  // already-earned saves stay untouched; 99/100 saves auto-unlock; premature legacy unlocks hide.
  syncLimeiroAccessOnBook(bookState, { owned, now });
  // Never grant or backfill series completion rewards on load: existing saves
  // keep an empty list until a future draw touches a completed series.
  bookState.seriesRewardsClaimed = normalizeSeriesRewardsClaimed(
    raw?.seriesRewardsClaimed ?? bookState.seriesRewardsClaimed,
  );
  bookState.cardAdjustmentNotices = prepareCardAdjustmentNotices(raw?.cardAdjustmentNotices, owned);

  // One-time growth migration. v1/v2 first normalize into the v3 copy meter;
  // v3 then receives the lossless 2x v4 experience-unit conversion. Keeping
  // those phases distinct is important for 017: its old 12-point maximum must
  // become 24 (the preserved old Lv.3 point), not be remapped to v4 Lv.7.
  const prevSchema = int(raw?.schemaVersion ?? bookState.schemaVersion);
  const prevGrowthVersion = int(raw?.growthVersion ?? bookState.growthVersion);
  const effectiveAlts = effectiveAltSet(physicalAlts, bookState);
  // Pre-v4 saves stored 008's live school only as a raw fish counter. Mark an
  // unfinished old batch explicitly before the growth migration so 2/4/8/16
  // (and other sub-24 linear checkpoints) cannot be mistaken for new doubling
  // output. New v4+ raw counters 32/128/2048 remain untouched.
  if (prevGrowthVersion < CARD_GROWTH_VERSION) {
    const pond = bookState.widgets?.["008"];
    const fishCount = Math.max(0, Math.floor(Number(pond?.custom?.fishCount) || 0));
    const hasStagedValue = pond?.custom && Object.hasOwn(pond.custom, "stagedValue");
    const hasExplicitMode = pond?.custom && Object.hasOwn(pond.custom, "growthMode");
    if (pond && fishCount >= ECONOMY.pondSeed && fishCount <= LEGACY_POND_CAP && !hasStagedValue && !hasExplicitMode) {
      pond.custom = { ...(pond.custom || {}), growthMode: POND_LEGACY_MODE };
    }
  }
  if (prevGrowthVersion < CARD_GROWTH_VERSION) {
    for (const [cid, expVal] of Object.entries(bookState.cardExp)) {
      const hatched = Boolean(bookState.widgets?.[cid]?.hatched);
      const v3Exp = prevGrowthVersion < 3
        ? (prevSchema < 6
          ? migrateLegacyExpToCopies(int(expVal), undefined, false, cid, hatched)
          : migrateV6CopiesToCurrent(int(expVal), undefined, false, cid, prevGrowthVersion, hatched))
        : int(expVal);
      bookState.cardExp[cid] = migrateV3CopiesToV4(v3Exp, cid, { hatched });
    }
    // carryExperience stores sub-unit progress as an integer remainder out of
    // 1000. Scale that remainder too, carrying a whole new unit into cardExp
    // when 2x crosses the thousand boundary (e.g. 500 -> +1, remainder 0).
    if (bookState.counters && typeof bookState.counters === "object") {
      for (const [key, rawRemainder] of Object.entries(bookState.counters)) {
        if (!key.startsWith("growth:")) continue;
        const remainder = Math.max(0, Math.trunc(Number(rawRemainder) || 0));
        const scaled = remainder * 2;
        const carry = Math.floor(scaled / 1000);
        const nextRemainder = scaled % 1000;
        const cid = key.slice("growth:".length);
        if (carry > 0) bookState.cardExp[cid] = Math.max(0, int(bookState.cardExp[cid])) + carry;
        if (nextRemainder > 0) bookState.counters[key] = nextRemainder;
        else delete bookState.counters[key];
      }
    }
    // Egg warmth can live only in the widget record on old saves. Scale that
    // source too, otherwise a partially warmed egg would lose half its cells
    // when its cardExp entry is absent.
    if (bookState.widgets && typeof bookState.widgets === "object") {
      for (const [cid, entry] of Object.entries(bookState.widgets)) {
        if (!MASTER_EGG_SET.has(String(cid)) || !entry || typeof entry !== "object" || entry.hatched) continue;
        const progress = Math.max(0, Number(entry.progress) || 0);
        entry.progress = Math.min(EGG_HATCH_EXP, Number((progress * 2).toFixed(3)));
      }
    }
    if (prevGrowthVersion < 3) {
      migrateLegacySlimmingOverlays(bookState, effectiveAlts);
    }
  }
  // Preserve a newer imported marker so an older runtime cannot make a future
  // growth migration run again after a downgrade/reload.
  bookState.growthVersion = Math.max(CARD_GROWTH_VERSION, prevGrowthVersion);
  bookState.schemaVersion = Math.max(6, prevSchema);

  // Ensure every owned consumable card has initialized stock
  for (const cid of owned) {
    if (isConsumableCard(cid)) {
      ensureConsumableStock(bookState, cid, { hasAltArt: effectiveAlts.has(cid) });
    }
  }
  // Ensure every equipped long-cycle sanctuary/egg has an accrual anchor so passive progress never stays stuck at 0.
  for (const cid of bookState.deck || []) {
    const id = String(cid);
    if ((PAUSE_PRESERVE_CARD_IDS.has(id) || MASTER_EGG_SET.has(id) || id === "014" || id === "015") && !bookState.widgets[id]) {
      // 014/015 begin charging when first placed in Book!. Existing entries
      // are deliberately left untouched so a removal/re-add cannot erase an
      // already earned charge or historical cooldown.
      const initialCooldownUntil = id === "014" || id === "015" ? now + 2 * HOUR_MS : 0;
      bookState.widgets[id] = {
        cardId: id,
        progress: 0,
        charges: 0,
        accrualAt: now,
        cooldownUntil: initialCooldownUntil,
        lastTriggeredAt: 0,
        hatched: false,
        custom: { pausedElapsedMs: 0, isPaused: false },
      };
    }
    // Legacy saves stored the first twelve egg cells in cardExp while the
    // widget record was either absent or still at zero.  Reconcile both
    // sources without ever throwing away warmed cells or an existing hatch.
    if (MASTER_EGG_SET.has(id)) {
      const entry = bookState.widgets[id];
      entry.progress = eggProgressOf(bookState, id, entry);
      // A full warmth meter may still await a manual hatch. Only earned
      // experience or a prior hatch can activate the blessing on load.
      entry.hatched = Boolean(entry.hatched || Number(bookState.cardExp?.[id]) >= EGG_HATCH_EXP);
      if (entry.progress >= EGG_HATCH_EXP) entry.cooldownUntil = 0;
    }
    // 004 美肌温泉: ensure passive time accrual anchor is initialized whenever equipped in Book!
    if (id === "004" && !(Number(bookState.altMeter?.lastAccrualAt) > 0)) {
      bookState.altMeter = {
        value: Math.max(0, int(bookState.altMeter?.value)),
        max: Math.max(1, int(bookState.altMeter?.max) || 100),
        lastAccrualAt: now,
      };
    }
  }

  const initEv = evaluate({ bookState, owned, alts: effectiveAlts, catalogById: byId, coins: 0, now });
  const initBuffEval = evaluateActiveBuffs(bookState, {
    now,
    ownedCardIds: owned,
    altCardIds: effectiveAlts,
    basePages: initEv.baseSlots,
  });
  reconcileLegacyPeak(bookState);
  rememberProducerPeak(bookState, initBuffEval.pipeline);

  const newlyUnlocked = refreshPackUnlocks(bookState, ladderFacts({ owned, catalogById: byId, paidPacksCount, bookState }));
  return { bookState, newlyUnlocked };
}

export function applyBookVisibility(bookState, phase, { collection = {}, catalogById, now = Date.now() } = {}) {
  if (phase === "hidden") {
    if (!bookState.deck?.some(id => id === "026" || id === "047")) return { changed: false };
    return { changed: markOffline(bookState, now).changed };
  }
  if (phase !== "visible") return { changed: false };
  const result = settleOffline(bookState, now);
  if (!result.window) return { changed: false };
  const { owned, alts } = collectionSets(collection, catalogById);
  const altCardIds = effectiveAltSet(alts, bookState);
  const { baseSlots } = evaluateBookDeck({ bookState, deck: bookState.deck, ownedCardIds: owned, altCardIds, catalogById, now });
  applyOfflineProduction(bookState, result.window, { now, ownedCardIds: owned, altCardIds, basePages: baseSlots });
  return { changed: true };
}

export function emptyBookState() {
  return createEmptyBookState();
}

/* ---------- 2. session views ---------- */

// The original tutorial explicitly promised +10 through the legacy claim
// button. Existing saves without a widget clock also keep their banked amount.
function usePricedVault(book, id) {
  return isModernHarvestSource(book, id);
}

/**
 * `session.book` (old fields kept for the existing UI) + the Book! evaluation.
 * -> { book, bookEval, pocket, adventure, luckVisible }
 */
export function buildBookSession({ bookState, collection = {}, catalog, catalogById, coins = 0, paidPacksCount = 0, now = Date.now() } = {}) {
  const byId = catalogMap(catalogById, catalog);
  const { owned, collectible, alts: physicalAlts } = collectionSets(collection, byId);
  const alts = effectiveAltSet(physicalAlts, bookState);
  const ev = evaluate({ bookState, owned, alts, catalogById: byId, coins, now });
  const buffEval = evaluateActiveBuffs(bookState, { now, altCardIds: alts, ownedCardIds: owned, walletCoins: coins, basePages: ev.baseSlots });
  const isV6 = Number(bookState?.schemaVersion) >= 6;
  const mergedDiscountRate = buffEval.shopDiscountPct / 100;
  const hasFractionalTicket = buffEval.pipeline.slots.some(
    (slot) => slot.active && (slot.mimicCardId ?? slot.cardId) === "266",
  );
  const book = {
    ...bookState,
    maxCards: MAX_BOOK_CARDS,
    maxCapacity: buffEval.pipeline.totalCapacity,
    baseSlots: buffEval.pipeline.basePages,
    capacityBonus: buffEval.pipeline.bonusPages,
    usedSlots: buffEval.pipeline.usedPages,
    overCapacity: buffEval.pipeline.overCapacity,
    auraLinks: buffEval.auraLinks,
    synergies: [],
    // Keep fractional ticket discounts (e.g. Aquamarine + Transport Ticket 6.96%)
    // in the session view so the Book! label agrees with the charged price.
    discountPct: hasFractionalTicket
      ? Number((mergedDiscountRate * 100).toFixed(2))
      : Math.round(mergedDiscountRate * 100),
    discountRate: mergedDiscountRate,
    streakDiscount: deckPricing(ev, buffEval).streakDiscount,
    luckFloor: isV6 ? buffEval.passbookFloor : Math.max(ev.luckFloor, buffEval.passbookFloor),
    floorContributors: isV6 ? passbookContributors(buffEval) : ev.floorContributors,
    altMult: isV6 ? buffEval.altMult : Math.max(ev.altMult, buffEval.altMult),
    altPrimaryBoost: buffEval.altPrimaryBoost,
    altBurstMult: buffEval.altBurstMult,
    hasAngelBreath: Boolean(buffEval.pipeline.byCardId.get(ANGEL_BREATH_ID)?.active),
    freePackChancePct: isV6 ? 0 : ev.freePackChancePct,
    extraDrawChance: isV6 ? buffEval.extraDrawChance : Math.max(ev.extraDrawChance, buffEval.extraDrawChance),
    encoreChancePct: isV6 ? 0 : ev.encoreChancePct,
    vaultSpeed: buffEval.widgetSpeedMult,
    expectedMultiplier: ev.expectedMultiplier,
    hasPocket: ev.hasPocket,
    hasPassbook: ev.hasPassbook || buffEval.passbookVisible,
    hasDice: ev.hasDice || buffEval.pipeline.slots.some((s) => s.active && (s.mimicCardId ?? s.cardId) === "025"),
    hasPaladin: ev.hasPaladin || buffEval.hasPaladin,
    hasDarkJade: buffEval.hasDarkJade,
    hasSkullXray: buffEval.hasSkullXray,
    hasIfTvPreview: buffEval.hasIfTvPreview,
    riskDiceMaxCharges: buffEval.riskDiceMaxCharges,
    riskDiceRewardMult: buffEval.riskDiceRewardMult,
    darkJadeCoins: buffEval.darkJadeCoins,
    paladinLuckBonus: buffEval.paladinLuckBonus,
    maxActiveEffectiveMult: buffEval.pipeline.maxActiveEffectiveMult,
    luckVisible: ev.luckVisible || buffEval.passbookVisible,
  };
  const pocket = usePricedVault(bookState, "022") && buffEval.pipeline.byCardId.get("022")?.active
    ? pocketQuote(bookState, { now, ownedCardIds: owned, altCardIds: alts, walletCoins: coins, basePages: ev.baseSlots }, buffEval)
    : legacyPocketView(ev.vaults, now);
  const harvestView = buildHarvestPreview({
    bookState,
    legacyEvaluation: ev,
    ownedCardIds: owned,
    altCardIds: alts,
    catalogById: byId,
    walletCoins: coins,
    now,
    buffEval,
  });
  const bookEval = mergeHarvestPreviewIntoEvaluation(ev, harvestView);
  const adventure = buildAdventureView({
    bookState, collection, catalog, catalogById: byId, coins, paidPacksCount, now, ev: bookEval, owned, alts,
    harvestView,
  });
  return { book, bookEval, pocket, adventure, luckVisible: ev.luckVisible };
}

/** session.adventure (contract §8). */
export function buildAdventureView({ bookState, collection = {}, catalog, catalogById, coins = 0, paidPacksCount = 0, now = Date.now(), ev = null, owned = null, alts = null, harvestView = null } = {}) {
  const byId = catalogMap(catalogById, catalog);
  const baseSets = owned && alts ? { owned, alts } : collectionSets(collection, byId);
  const sets = { ...baseSets, alts: effectiveAltSet(baseSets.alts, bookState) };
  const evaluation = ev || evaluate({ bookState, owned: sets.owned, alts: sets.alts, catalogById: byId, coins, now });
  const ctx = spellContext({ bookState, collection, catalog, catalogById: byId, coins, owned: sets.owned, alts: sets.alts, ev: evaluation, random: () => 0, now });
  const panel = buildAdventurePanel(bookState, ctx);
  const liveBattleView = bookState?.adventure?.battle
    ? battleView(
        bookState.adventure.battle,
        duelSpellContext({
          bookState,
          collection,
          catalog,
          catalogById: byId,
          coins,
          owned: sets.owned,
          alts: sets.alts,
          ev: evaluation,
          random: () => 0,
          now,
        }),
      )
    : null;
  const duelGate = evaluateDuelGate({
    firstSpellPackOpened: Boolean(bookState?.firstSpellPackOpened),
    collection,
    spellsUsed: bookState?.spellsUsed,
  });
  const buffEval = evaluateActiveBuffs(bookState, {
    now,
    altCardIds: sets.alts,
    ownedCardIds: sets.owned,
    walletCoins: coins,
    basePages: evaluation.baseSlots,
  });
  const unifiedHarvest = harvestView || buildHarvestPreview({
    bookState,
    legacyEvaluation: evaluation,
    ownedCardIds: sets.owned,
    altCardIds: sets.alts,
    catalogById: byId,
    walletCoins: coins,
    now,
    buffEval,
  });
  const activeDeckIds = buffEval.pipeline.slots.filter((slot) => slot.active).map((slot) => slot.cardId);
  const hasWanderingRuby = buffEval.pipeline.slots.some(
    (slot) => slot.active && (slot.mimicCardId ?? slot.cardId) === "076",
  );
  const wanderingRubySlotIdx = activeBehaviorSlotIndex(buffEval, "076");
  const rawEvent = isJourneyEventState(bookState?.adventure?.event)
    ? buildJourneyEventView(bookState.adventure.event, {
        bookState,
        collection,
        owned: sets.owned,
        alts: sets.alts,
        activeDeck: activeDeckIds,
        coins: Math.max(0, int(coins)),
        mods: {
          eventPositiveBias: buffEval.eventPositiveBias,
          eventRewardMult: buffEval.eventRewardMult,
          rareStoryWeightMult: buffEval.rareStoryWeightMult,
          growthExpBonusByCardId: buffEval.growthExpBonusByCardId,
          eventGaugeThresholdMult: buffEval.eventGaugeThresholdMult,
          villagerCoinUnits: buffEval.villagerCoinUnits,
          hasIfTvPreview: buffEval.hasIfTvPreview,
          ifTvRerolls: buffEval.ifTvRerolls,
          ifTvFinalPositive: buffEval.ifTvFinalPositive,
          hasDarkJade: buffEval.hasDarkJade,
          darkJadeCoins: buffEval.darkJadeCoins,
          hasAlexandrite: buffEval.hasAlexandrite,
          alexandriteMult: buffEval.alexandriteMult,
          hasRulerInvite: buffEval.hasRulerInvite,
          hasTrueSword: buffEval.hasTrueSword,
          immuneEventNegative: buffEval.immuneEventNegative,
          hasSignatureBoard: buffEval.hasSignatureBoard,
          hasBlankMap: sets.owned.has("100"),
          hasWanderingRuby,
          wanderingRubySlotIdx,
          wanderingRubyMovedCoins: buffEval.wanderingRubyMovedCoins,
          wanderingRubyStayedCoins: buffEval.wanderingRubyStayedCoins,
          gmExcludedIds: bookState?.gmExcludedIds || [],
        },
        now,
        random: () => 0,
      })
    : panel.event;
  const sanitizedEvent = rawEvent && Array.isArray(rawEvent.choices)
    ? { ...rawEvent, choices: sanitizeEventChoicesForSpells(rawEvent.choices, duelGate) }
    : rawEvent;
  const severView = activeSeverBoard(bookState, evaluation, buffEval);
  const t = Number(now);
  const liveSets = sets.collectible ? sets : collectionSets(collection, byId);
  const liveAlts = effectiveAltSet(liveSets.alts, bookState);
  const liveEventGauge = journeyGaugeForPhase(
    bookState?.eventGauge,
    bookState?.stats?.eventsDone,
    buffEval.eventGaugeThresholdMult,
    { firstJourneyShort: isOnboardingFirstJourney(bookState) },
  );
  const liveStoryFacts = storyFacts({
    owned: liveSets.owned,
    collectible: liveSets.collectible,
    alts: liveAlts,
    paidPacksCount,
    bookState,
  });
  liveEventGauge.nextMainStoryId = findNextMainStory(liveEventGauge, liveStoryFacts)?.id ?? null;
  const normTrials = normalizeDesignatedTrialsState(bookState?.designatedTrials);
  const trialFacts = {
    ...liveStoryFacts,
    catalogUnlocked: bookState?.catalogUnlocked,
    catalogAltUnlocked: bookState?.catalogAltUnlocked,
    catalogStereoUnlocked: bookState?.catalogStereoUnlocked,
  };
  const discoveredTrials = buildDiscoveredTrialsMapView(normTrials, {
    facts: trialFacts,
    now: t,
  });
  const limeiroAccessFacts = {
    ownedCardIds: sets.owned,
    catalogUnlocked: bookState?.catalogUnlocked,
    catalogAltUnlocked: bookState?.catalogAltUnlocked,
    catalogStereoUnlocked: bookState?.catalogStereoUnlocked,
    islandMap: bookState?.islandMap,
  };
  const rulerSlotsCollected = countLimeiroSlotProgress(limeiroAccessFacts);
  const rulerEarned = hasEarnedRulersBlessing(limeiroAccessFacts);
  const rulerSummonAcked = liveEventGauge.completedMainStoryIds.includes("story_limeiro_quiz");
  const rulerSummon = {
    pending: !rulerEarned && rulerSlotsCollected >= RULER_QUIZ_SLOT_TARGET && !rulerSummonAcked,
    unlocked: rulerEarned || rulerSlotsCollected >= RULER_QUIZ_SLOT_TARGET,
    earned: rulerEarned,
    slotsCollected: rulerSlotsCollected,
    target: RULER_QUIZ_SLOT_TARGET,
    hasRulerInvite: Boolean(buffEval.hasRulerInvite),
    ownsRulerInvite: sets.owned.has("110"),
  };
  const pendingTrialSpec = normTrials.pendingTrialId ? getDesignatedTrialSpec(normTrials.pendingTrialId) : null;
  const pendingDesignatedTrial = pendingTrialSpec
    ? buildDesignatedTrialLaunchView(pendingTrialSpec, {
        state: normTrials,
        stage: normTrials.pendingStage,
        facts: trialFacts,
        now: t,
        isFirstEverTrial: normTrials.discovered.length <= 1,
        fromJourney: normTrials.pendingFromJourney,
      })
    : null;
  return {
    vaults: unifiedHarvest.vaults.map((v) => ({
      ...v,
      nextAt: v.active && v.nextInMs > 0 ? iso(t + v.nextInMs) : null,
    })),
    harvestReady: unifiedHarvest.harvestReady,
    harvestPreview: unifiedHarvest.harvestPreview,
    spells: panel.spells,
    relics: panel.relics,
    genie: panel.genie,
    battle: liveBattleView,
    event: sanitizedEvent,
    pendingEventPreview: bookState?.pendingEventPreview || null,
    sever: severView,
    growth: evaluation.growth,
    packLadder: packLadderView(bookState, ladderFacts({ owned: sets.owned, catalogById: byId, paidPacksCount, bookState })),
    endgamePacks: endgamePackView(bookState, ladderFacts({ owned: sets.owned, catalogById: byId, paidPacksCount, bookState })),
    pendingUnlocks: [...(bookState?.pendingUnlocks || [])],
    accompanyGuidePending: Boolean(bookState?.adventure?.accompanyGuidePending),
    freePacks: { ...(bookState?.freePacks || {}) },
    tutorial: (() => {
      const stage = resolveOnboardingStage(bookState, { ownedCardIds: sets.owned, paidPacksCount });
      return {
        step: bookState?.tutorial?.step || "done",
        stage,
        scriptedPacksOpened: int(bookState?.tutorial?.scriptedPacksOpened),
        guidance: getAttendantGuidance(stage, { coins }),
      };
    })(),
    luckVisible: Boolean(evaluation.luckVisible),
    luckFloor: Number(bookState?.schemaVersion) >= 6 ? buffEval.passbookFloor : evaluation.luckFloor,
    stats: { ...(bookState?.stats || {}) },
    goldDust: panel.goldDust,
    eventGauge: liveEventGauge,
    activeBuffs: buffEval.badges,
    firstSpellPackOpened: Boolean(bookState?.firstSpellPackOpened),
    firstSpellDuelCompleted: Boolean(bookState?.firstSpellDuelCompleted),
    duelGate,
    mapIntroductions: mapIntroductions(bookState, liveStoryFacts),
    islandMap: buildIslandMapView(bookState?.islandMap, {
      ownedCardIds: sets.owned,
      activeDeck: activeDeckIds,
      facts: trialFacts,
    }),
    rulerSummon,
    discoveredTrials,
    pendingDesignatedTrial,
    nenArena: arenaProfile(bookState, sets.owned),
    arenaDuels: duelInvitations(bookState),
    activeBounties: Object.values(ANTOKIBA_BOUNTY_BATTLE_SPECS)
      .filter((spec) => pendingAntokibaBounty(bookState, spec.npcId)).map((spec) => spec.id),
    travelRoster: {
      1039: buildTravelRoster(bookState, "1039"),
      1005: buildTravelRoster(bookState, "1005"),
    },
    effects: {
      signpost: bookState?.effects?.signpost ? { ...bookState.effects.signpost } : null,
      nextPack: { ...(bookState?.effects?.nextPack || { extraCards: 0, unownedBoost: false }) },
      clue: bookState?.effects?.clue || null,
    },
  };
}

/* ---------- 3. pack openings ---------- */

/** Rolls + merges the universal affixes of each draw into bookState.cardAffixes. */
export function rollDrawAffixes(bookState, draws, { alts, catalogById, random = Math.random, table = null } = {}) {
  const altSet = alts instanceof Set ? new Set(alts) : new Set(alts || []);
  return (draws || []).map((draw) => {
    const cid = String(draw.id);
    const card = catalogById.get(cid);
    if (!card || !isGameDeckCard(card)) return { ...draw };
    const rolled = Array.isArray(draw.rolledAffixes) && draw.rolledAffixes.length > 0
      ? draw.rolledAffixes
      : rollAffixesForPull(card, draw.variant, random, table ? { table } : undefined);
    if (draw.variant === "alt") altSet.add(cid);
    const merged = mergeRolledAffixes(bookState.cardAffixes[cid], rolled, altSet.has(cid));
    bookState.cardAffixes[cid] = merged.entry;
    return { ...draw, rolledAffixes: rolled, affixOutcomes: merged.outcomes };
  });
}

// The trade counter, card pool preview and pack draw share the same live 014 exclusions.
function activeSeverBoard(bookState, evaluation, buffs) {
  const isV6 = Number(bookState?.schemaVersion) >= 6;
  const active = !isV6 && Boolean(evaluation.sever?.active ||
    buffs.pipeline?.slots?.some(s => s.active && (s.mimicCardId ?? s.cardId) === "014"));
  const slots = active ? Math.max(evaluation.sever?.slots || 0, buffs.severCap || 0) : 0;
  return { active, slots, cards: Array.isArray(bookState?.severed) ? bookState.severed.slice(0, slots) : [] };
}

/**
 * Price check + draw for a shop pack (does NOT mutate anything).
 * -> { chargeCost, freeVoucher, draws (raw), ev }
 */
function drawShopPack({ bookState, pack, expectedCost, catalog, catalogById, collection, coins, luck, paidPacksCount = 0, priorPaidDraws, random, now, altArtProbability, platformGiftVoucher = false }) {
  const { owned, alts: physicalAlts } = collectionSets(collection, catalogById);
  const alts = effectiveAltSet(physicalAlts, bookState);
  const isTradeTenPack = pack?.id === TEN_DRAW_PACK.id;
  const isStereoPack = pack?.id === STEREO_ART_PACK_ID;
  const isStereoTenPack = pack?.id === "stereo_ten";
  const isEndgamePack = isEndgameTenPack(pack?.id);
  // S02 is a permanent unlock key; ordinary freePacks never discount trade_ten or stereo_art,
  // whereas an explicit platformGiftVoucher (from platform offers like Bilibili charge/triple-like)
  // grants a zero-cost opening deducted from profile.extensions[namespace].vouchers.
  const freeVoucher = platformGiftVoucher
    ? true
    : (!isTradeTenPack && !isStereoPack && int(bookState.freePacks?.[pack.id]) > 0);
  if (!platformGiftVoucher) {
    if (isTradeTenPack) {
      if (bookState?.islandMap?.unlocked !== true || !bookState?.islandMap?.unlockedSites?.includes("antokiba_trade")) {
        throw ruleError("PACK_LOCKED", "请先在岛屿旅途中发现安多奇拔交换店。", 409, {
          packId: pack.id,
          unlockHint: "先在旅途中发现安多奇拔交换店",
        });
      }
      // S02 is a permanent unlock key. It is intentionally exact: a malformed
      // or stacked stock value must not silently unlock the paid special pack.
      if (bookState?.tradeShop?.stock?.S02 !== 1) {
        throw ruleError("TRADE_PACK_LOCKED", "请先在安多奇拔交换店取得 S02 十连抽卡包解锁券。", 409, {
          packId: pack.id,
          ticketId: "S02",
        });
      }
    } else if (!(bookState.unlockedPacks || []).includes(pack.id) && !freeVoucher) {
      const facts = ladderFacts({ owned, catalogById, paidPacksCount, bookState });
      const entry = (isEndgamePack ? endgamePackView(bookState, facts) : packLadderView(bookState, facts))
        .find((p) => p.id === pack.id);
      const hint = entry?.conditions?.map((c) => c.label).join(entry?.matchAll ? " 且 " : " 或 ") || "";
      throw ruleError("PACK_LOCKED", "这款卡包还没有解锁", 409, { packId: pack.id, unlockHint: hint });
    }
  }
  const ev = evaluate({ bookState, owned, alts, catalogById, coins, now });
  const buffEval = evaluateActiveBuffs(bookState, {
    now,
    ownedCardIds: owned,
    altCardIds: alts,
    walletCoins: coins,
    luck,
    basePages: ev.baseSlots,
  });
  const isFullArtPack = pack.id === "full_art";
  const severedIds = activeSeverBoard(bookState, ev, buffEval).cards;
  let fullArtAllowedCardIds = null;
  const recordedCardIds = new Set([...(bookState.catalogUnlocked || []), ...owned].map(String));
  const unlockedAltIds = new Set([...(bookState.catalogAltUnlocked || []), ...alts].map(String));
  const unlockedStereoIds = new Set((bookState.catalogStereoUnlocked || []).map(String));
  if (isStereoPack) {
    const remaining = eligibleCards(catalog, pack, { recordedCardIds, unlockedAltIds, unlockedStereoIds })
      .filter(card => !unlockedStereoIds.has(String(card.id)));
    if (!remaining.length) {
      throw ruleError("STEREO_ART_EXHAUSTED", "立体全幅包已收齐，限定卡请查看通行证图鉴。", 409);
    }
    fullArtAllowedCardIds = new Set(remaining.map(card => String(card.id)));
    if (severedIds.length && [...fullArtAllowedCardIds].every(id => severedIds.includes(id))) {
      throw ruleError("STEREO_ART_SEVERED", "014 断缘之剪挡住了剩余的立体全幅，请先复原一张卡。", 409);
    }
  } else if (isFullArtPack) {
    const fullArtPool = eligibleCards(catalog, pack, { recordedCardIds, unlockedAltIds, unlockedStereoIds });
    const remainingPool = fullArtPool.filter((card) => !unlockedAltIds.has(String(card.id)));
    const availablePool = eligibleCards(catalog, pack, { severed: severedIds, recordedCardIds, unlockedAltIds, unlockedStereoIds })
      .filter((card) => !unlockedAltIds.has(String(card.id)));
    if (fullArtPool.length === 0) {
      throw ruleError("PACK_UNAVAILABLE", "这款全幅卡包暂时没有可用卡牌", 409, { packId: pack.id });
    }
    if (remainingPool.length === 0) {
      throw ruleError("FULL_ART_EXHAUSTED", "本卡池已收齐", 409, {
        packId: pack.id,
        remaining: 0,
        reason: "exhausted",
      });
    }
    if (availablePool.length === 0) {
      throw ruleError("FULL_ART_SEVERED", "014 断缘之剪挡住了剩余的全幅异画，请先复原一张卡", 409, {
        packId: pack.id,
        remaining: remainingPool.length,
        severed: severedIds.map(String),
        reason: "severed",
      });
    }
    const type = pack.cardType ?? FULL_ART_TYPES.find((kind) => availablePool.some((card) => card.type === kind));
    fullArtAllowedCardIds = new Set(availablePool.filter((card) => card.type === type).map((card) => String(card.id)));
  }
  const pricing = deckPricing(ev, buffEval);
  const effectiveDiscountRate = effectiveRateForPack(pack.id, pricing.discountRate, pricing.streakDiscount, bookState.activeTempBuffs, now);
  const chargeCost = freeVoucher ? 0 : effectivePackCost(pack.cost, effectiveDiscountRate);
  if (expectedCost !== undefined && expectedCost !== chargeCost) {
    throw ruleError("PACK_PRICE_CHANGED", "卡包价格或赠包数量已变化，请重新选包。", 409);
  }
  if (int(coins) < chargeCost) {
    throw ruleError("INSUFFICIENT_COINS", "金币不够买这包", 409, { required: chargeCost });
  }
  if (isStereoPack || isStereoTenPack) {
    const stereoExtra = buffEval.guaranteedExtraDraw ? 1 : 0;
    const draws = drawPack(catalog, pack, random, altArtProbability, {
      luck: clampLuck(luck),
      ownedCardIds: owned,
      recordedCardIds,
      unlockedAltIds,
      unlockedStereoIds,
      ownedStereoIds: unlockedStereoIds,
      allowedCardIds: fullArtAllowedCardIds,
      severed: severedIds,
      extraCards: stereoExtra,
    });
    if (!draws?.length) throw ruleError("PACK_UNAVAILABLE", "暂无可获得的立体全幅。", 409);
    const baseStereoCount = isStereoTenPack ? Math.max(1, int(pack.cardsPerPack) || 10) : 1;
    const usedPheromone = stereoExtra > 0 && draws.length > baseStereoCount;
    if (usedPheromone) {
      const pheroName = catalogById.get("071")?.name || "费洛蒙剂";
      for (let i = baseStereoCount; i < draws.length; i += 1) {
        draws[i].extra = true;
        draws[i].extraSource = pheroName;
      }
    }
    return { chargeCost, freeVoucher, draws, ev, owned, alts, usedLovePotion: false, usedSignpost: false, usedPheromone, isScripted: true };
  }
  // Scripted First Spell Pack: 100% 1015 念视 + 1021 强夺 + 1003 防壁 when catalog has them
  const isScriptedFirstSpellPack =
    pack.id === "spell" &&
    !bookState.firstSpellPackOpened &&
    FIRST_SPELL_PACK_COMBO.every((sid) => catalogById.has(sid));
  if (isScriptedFirstSpellPack) {
    return { chargeCost, freeVoucher, draws: buildFirstSpellPackDraws(), ev, owned, alts, usedLovePotion: false, usedSignpost: false, isScripted: true };
  }
  // Curated onboarding arc: Packs #1-#4 scripted (585, 607, 051, 673); Packs #5-#9 gentle pool.
  const onboardingOverride = resolveOnboardingPackOverride(bookState, pack.id, {
    paidPacksCount,
    catalogById,
    alts,
    isFreeVoucher: freeVoucher,
  });
  if (onboardingOverride.scriptedDraw) {
    const sd = onboardingOverride.scriptedDraw;
    return {
      chargeCost,
      freeVoucher,
      draws: [{ id: sd.id, variant: sd.variant, skipSubAffix: sd.skipSubAffix }],
      ev,
      owned,
      alts,
      usedLovePotion: false,
      usedSignpost: false,
      isScripted: true,
    };
  }
  const isV6 = Number(bookState?.schemaVersion) >= 6;
  const effects = bookState.effects || {};
  const roll = Number(random());
  const bookChance1 = isV6 ? 0 : (ev.extraDraw?.chance1 || 0);
  const bookChance2 = isV6 ? 0 : (ev.extraDraw?.chance2 || 0);
  const widgetChance1 = buffEval.extraDrawChance || 0;
  const extraFromBook = roll < bookChance2 ? 2 : roll < Math.max(bookChance1, widgetChance1) ? 1 : 0;
  const extraFromPheromone = buffEval.guaranteedExtraDraw ? 1 : 0;
  const extraFromNextPack = int(effects.nextPack?.extraCards);
  const extraCards = Math.min(5, extraFromBook + extraFromPheromone + extraFromNextPack);

  const extraSourceQueue = [];
  if (extraFromBook > 0) {
    let bookSource = "叠张效果";
    if (extraFromBook === 1 && widgetChance1 > bookChance1) {
      const actorName = catalogById.get("044")?.name || "演员之蛋";
      bookSource = `${actorName} · 千面奇才`;
    } else {
      let bestScore = -1;
      for (const slot of activeSlots(ev)) {
        const cardName = slot.card?.name || catalogById.get(String(slot.cardId))?.name || `№ ${slot.cardId}`;
        if (extraFromBook === 2) {
          for (const aff of slot.activeAffixes || []) {
            if (aff.id === "extra_draw" && (aff.value?.p2 || 0) > bestScore) {
              bestScore = aff.value.p2;
              bookSource = `${cardName} · 叠张`;
            }
          }
        } else {
          if ((slot.exclusiveSpec?.extraDraw || 0) > bestScore) {
            bestScore = slot.exclusiveSpec.extraDraw;
            bookSource = cardName;
          }
          for (const aff of slot.activeAffixes || []) {
            if (aff.id === "extra_draw" && (aff.value?.p1 || 0) > bestScore) {
              bestScore = aff.value.p1;
              bookSource = `${cardName} · 叠张`;
            }
          }
        }
      }
    }
    for (let i = 0; i < extraFromBook; i += 1) extraSourceQueue.push(bookSource);
  }
  if (extraFromPheromone > 0) {
    const pheroName = catalogById.get("071")?.name || "费洛蒙剂";
    extraSourceQueue.push(pheroName);
  }
  if (extraFromNextPack > 0) {
    const savedSources = Array.isArray(effects.nextPack?.extraSources) ? effects.nextPack.extraSources : [];
    for (let i = 0; i < extraFromNextPack; i += 1) {
      extraSourceQueue.push(savedSources[i] || "额外开卡增益");
    }
  }

  const packEligibleIds = new Set(
    eligibleCards(catalog, pack, { severed: severedIds, recordedCardIds, unlockedAltIds, unlockedStereoIds }).map((c) => String(c.id)),
  );
  const lovePotionOv = (bookState.activeOverlays || []).find(
    (o) =>
      o.kind === "love_potion_wishlist" &&
      (o.chargesLeft ?? 0) > 0 &&
      o.targetCardId &&
      packEligibleIds.has(String(o.targetCardId)),
  );
  const usedLovePotion = Boolean(lovePotionOv);
  const rawSignpost = effects.signpost && int(effects.signpost.packsLeft) > 0 ? effects.signpost : null;
  const usedSignpost = Boolean(!usedLovePotion && rawSignpost && packEligibleIds.has(String(rawSignpost.cardId)));
  const signpost = lovePotionOv
    ? {
        cardId: String(lovePotionOv.targetCardId),
        packsLeft: 1,
        // 064 stores its level-scaled weight in the overlay.  Preserve it
        // instead of silently reverting every wishlist to the 1030 default.
        weight: Math.max(1, Number(lovePotionOv.value) || 8),
      }
    : usedSignpost
      ? rawSignpost
      : null;
  const unownedWeightMult = Number((
    (effects.nextPack?.unownedBoost ? 2 : 1) * (Number(buffEval.unownedWeightMult) || 1)
  ).toFixed(3));
  void priorPaidDraws;
  const effectiveAllowedCardIds = fullArtAllowedCardIds ?? (onboardingOverride.gentlePoolIds || null);
  // Store progress per paid pack type. No script, voucher, exhausted pool or
  // forced finish can be used to bank a free boost for a more valuable pack.
  const discoveryKey = isV6 && !freeVoucher && chargeCost > 0 && !pack.forceAlt &&
    PACK_LADDER_IDS.includes(String(pack.id)) && [...packEligibleIds].some(id => !recordedCardIds.has(id))
    ? "discovery:" + pack.id : null;
  const discoveryMisses = discoveryKey ? Math.max(0, int(bookState.counters?.[discoveryKey])) : 0;
  const draws = drawPack(catalog, pack, random, altArtProbability, {
    discoveryMisses,
    luck: clampLuck(luck),
    ownedCardIds: owned,
    recordedCardIds,
    unlockedAltIds,
    unlockedStereoIds,
    priorPaidOpenings: int(paidPacksCount),
    isPaidPack: !freeVoucher,
    hasAngelBreath: isV6 ? Boolean(buffEval.pipeline.byCardId.get(ANGEL_BREATH_ID)?.active) : activeSlots(ev).some((s) => s.cardId === ANGEL_BREATH_ID),
    altMult: (isV6 ? buffEval.altMult : Math.max(ev.altMult, buffEval.altMult)) * buffEval.altBurstMult,
    severed: severedIds,
    extraCards,
    signpost,
    highRankWeightPct: Number(buffEval.highRankWeightPct) || 0,
    unownedBoost: unownedWeightMult > 1.05,
    unownedWeightMult,
    allowedCardIds: effectiveAllowedCardIds,
    uniqueWithinPack: isFullArtPack,
  });
  if (!draws || draws.length === 0) throw ruleError("PACK_UNAVAILABLE", "这款卡包暂时无法打开", 409);
  if (onboardingOverride.forceAltForHighlight && draws[0] && draws[0].variant !== "alt") {
    draws[0].variant = "alt";
  }
  let extraIdx = 0;
  for (const d of draws) {
    if (d?.extra) {
      d.extraSource = extraSourceQueue[extraIdx] || "叠张效果";
      extraIdx += 1;
    }
  }
  // After the first twenty purchases a basic pack can carry a spare normal
  // copy. Sample only from its live, unsevered pool and never replace a
  // regular draw, a spell effect, a guaranteed high rank or a premium finish.
  if (pack.id === "relic" && !freeVoucher && paidPacksCount >= 20 && extraCards < 5 && random() < 0.2) {
    const sparePool = eligibleCards(catalog, pack, { severed: severedIds, recordedCardIds, unlockedAltIds, unlockedStereoIds }).filter((card) => {
      const id = String(card.id);
      if (!owned.has(id) || !isGameDeckCard(card) || !["B", "C", "D"].includes(card.rank)) return false;
      return !computeCardLevelById(id, int(bookState.cardExp?.[id])).maxed;
    });
    const spare = sparePool[Math.floor(random() * sparePool.length)];
    if (spare) draws.push({ id: spare.id, variant: "normal", extra: true, extraSource: "基础包 · 成长副本" });
  }
  const discovery = discoveryKey && {
    key: discoveryKey,
    misses: draws.some(d => !recordedCardIds.has(String(d.id))) ? 0 : discoveryMisses + 1,
  };
  return { chargeCost, freeVoucher, draws, ev, owned, alts, usedLovePotion, usedSignpost, isScripted: false, discovery };
}

// A direct trade gives the same copy growth, affixes and permanent unlocks as a
// pull, without spending a pack buff or triggering pack income / pity.
function cardRewards({
  bookState, byId, owned, alts, random, pack, packMeta = {}, maxOverflowRefundNormal = 0,
  overflowRefundBudget = 0, powder = null, buffs,
}) {
  const seenBeforeDraw = new Set(owned);
  let overflowCoinsTotal = 0;
  // A pack (including its bonus draws) gets one snapshot of the active deck.
  // Newly rolled affixes and level-ups must not change later draws in that pack.
  const growth = (id, base) => {
    const slot = buffs.pipeline.byCardId.get(id);
    const insight = slot?.active ? slot.subMods.growthMult : 1;
    const factor = buffs.growthExpMult * insight;
    const adjacencyBonus = Number(buffs.growthExpBonusByCardId?.[id]) || 0;
    return carryExperience(bookState, id, base, factor, adjacencyBonus);
  };
  return (list, reserveNow = false) => {
    for (const draw of list) {
      const cid = String(draw.id);
      const card = byId.get(cid);
      if (!card || card.type === "gm") continue;
      // Permanent dex tracking applies to every regular card (including E–H plain cards & spells).
      if (!Array.isArray(bookState.catalogUnlocked)) bookState.catalogUnlocked = [];
      if (!bookState.catalogUnlocked.includes(cid)) bookState.catalogUnlocked.push(cid);
      if (draw.variant === "alt") {
        if (!Array.isArray(bookState.catalogAltUnlocked)) bookState.catalogAltUnlocked = [];
        if (!bookState.catalogAltUnlocked.includes(cid)) bookState.catalogAltUnlocked.push(cid);
        if ((pack?.id === STEREO_ART_PACK_ID || pack?.id === "stereo_ten") && draw.stereo === true && PARALLAX_CARD_BY_ID.has(cid)) {
          const stereo = bookState.catalogStereoUnlocked ??= [];
          if (!stereo.includes(cid)) stereo.push(cid);
        }
      }
      if (!isGameDeckCard(card)) continue;
      const isDuplicate = seenBeforeDraw.has(cid);
      seenBeforeDraw.add(cid);
      if (isConsumableCard(cid)) {
        const cSub = evaluateCardSubAffixMods(bookState.v5Affixes?.[cid], draw.variant === "alt" || alts.has(cid));
        onConsumableCardDrawn(bookState, cid, { variant: draw.variant, capacityBonus: cSub.capacityBonus });
      }
      if (isDuplicate || draw.variant === "alt") {
        const baseGain = isDuplicate ? duplicateExpForVariant(draw.variant) : (draw.variant === "alt" ? duplicateExpForVariant("alt") : 0);
        const copies = draw.variant === "alt" ? baseGain : baseGain * (packMeta.dupExpMult || 1);
        if (copies > 0) {
          const prevExp = Math.max(0, Math.floor(Number(bookState.cardExp[cid]) || 0));
          const beforeInfo = computeCardLevelById(cid, prevExp);
          if (beforeInfo.maxed) {
            const rawRefund = overflowCoinRefundByRank(card.rank, draw.variant === "alt" ? "alt" : "normal");
            const cap = draw.variant === "alt" ? maxOverflowRefundNormal * 3 : maxOverflowRefundNormal;
            const requested = Math.min(rawRefund, cap, overflowRefundBudget - overflowCoinsTotal);
            const refund = !isDuplicate ? 0 : reserveNow ? payReturn(bookState, requested) : requested;
            overflowCoinsTotal += refund;
            draw.overflowRefundCoins = refund;
          } else {
            const gain = growth(cid, copies);
            const afterInfo = creditCardExperience(bookState, cid, gain);
            draw.dupExpGain = afterInfo.gain;
            draw.leveledUp = afterInfo.level > beforeInfo.level;
            draw.newLevel = afterInfo.level;
          }
        }
      }
      // Starter 022 & Pack #1 (585) arrive clean (no sub-affix yet) so the first
      // journey shrine truly introduces sub-affixes and A -> S fusion cleanly.
      const suppressSubAffix = Boolean(draw.skipSubAffix) || (pack?.id === "starter" && cid === "022" && isOnboardingActive(bookState));
      if (Object.prototype.hasOwnProperty.call(draw, "skipSubAffix")) delete draw.skipSubAffix;
      if (suppressSubAffix) {
        draw.v5SubAffix = null;
        draw.v5SubAffixOutcome = "none";
        continue;
      }
      // Spell-only / non-deckable packs must not consume a guaranteed affix.
      const useGuaranteed = Boolean(powder);
      const useHighTierFromPowder = Boolean(
        powder && (powder.kind === "guaranteed_high_subaffix" || powder.kind === "sub_affix_guaranteed"),
      );
      if (powder) {
        const left = (powder.chargesLeft ?? 1) - 1;
        if (left > 0) powder.chargesLeft = left;
        else bookState.activeTempBuffs = bookState.activeTempBuffs.filter((b) => b !== powder);
        powder = null;
      }
      const isLastDeckable =
        Boolean(pack?.guaranteedHighAffix) &&
        !list.slice(list.indexOf(draw) + 1).some((d) => isGameDeckCard(byId.get(String(d.id))));
      const alreadyHighInBatch = list.some((d) => d.v5SubAffix && (d.v5SubAffix.rank === "S" || d.v5SubAffix.rank === "SS"));
      const forceHighAffix = isLastDeckable && !alreadyHighInBatch;
      const rolledV5 = rollSubAffixV5({
        variant: draw.variant === "alt" ? "alt" : "normal",
        random,
        awakenRateMult: buffs.subAffixAwakenMult,
        guaranteed: useGuaranteed || forceHighAffix,
        highTierOnly: useHighTierFromPowder || forceHighAffix,
      });
      const hasAltAfter = draw.variant === "alt" || alts.has(cid);
      if (rolledV5) {
        const mergedV5 = mergeRolledSubAffixV5(bookState.v5Affixes[cid], rolledV5, hasAltAfter);
        bookState.v5Affixes[cid] = mergedV5.entry;
        draw.v5SubAffix = rolledV5;
        draw.v5SubAffixOutcome = mergedV5.outcome;
      } else {
        draw.v5SubAffix = null;
        draw.v5SubAffixOutcome = "none";
      }
    }
    return overflowCoinsTotal;
  };
}

function grantSeriesRewards({ bookState, byId, drawnCardIds, after, collectionDelta, random }) {
  const collectedAfter = new Set([
    ...(Array.isArray(bookState.catalogUnlocked) ? bookState.catalogUnlocked.map(String) : []),
    ...after.owned,
  ]);
  const unlockedAltsAfter = new Set([
    ...(Array.isArray(bookState.catalogAltUnlocked) ? bookState.catalogAltUnlocked.map(String) : []),
    ...after.alts,
  ]);
  const seriesOutcome = resolveSeriesCompletionRewards({
    drawnCardIds,
    collectedCardIds: collectedAfter,
    unlockedAltCardIds: unlockedAltsAfter,
    claimedSeriesIds: bookState.seriesRewardsClaimed,
    catalogById: byId,
    random,
  });
  bookState.seriesRewardsClaimed = seriesOutcome.nextClaimed;
  const seriesCompletionRewards = seriesOutcome.rewards;
  if (seriesCompletionRewards.length > 0) {
    for (const reward of seriesCompletionRewards) {
      const rid = String(reward.cardId);
      addChange(collectionDelta, rid, "alt", 1);
      if (!Array.isArray(bookState.catalogUnlocked)) bookState.catalogUnlocked = [];
      if (!bookState.catalogUnlocked.includes(rid)) bookState.catalogUnlocked.push(rid);
      if (!Array.isArray(bookState.catalogAltUnlocked)) bookState.catalogAltUnlocked = [];
      if (!bookState.catalogAltUnlocked.includes(rid)) bookState.catalogAltUnlocked.push(rid);
      if (isConsumableCard(rid)) {
        const cSub = evaluateCardSubAffixMods(bookState.v5Affixes?.[rid], true);
        onConsumableCardDrawn(bookState, rid, { variant: "alt", capacityBonus: cSub.capacityBonus });
      }
    }
  }
  return seriesCompletionRewards;
}

/**
 * Everything that happens after cards come out of a pack (any pack: shop,
 * starter, milestone). Mutates bookState; returns the deltas + response fields.
 *  isPaid: a shop purchase (counts for 089 tax / 018 streak / luck)
 *  updateLuck: shop packs move the luck meter; gifts do not
 */
export function settleOpenedPack({
  bookState,
  pack,
  draws = [],
  collection = {},
  catalog,
  catalogById,
  coins = 0,
  luck = 0,
  paidPacksCountAfter = 0,
  chargeCost = 0,
  isPaid = false,
  isFreeVoucher = false,
  isShopPack = false,
  consumeLovePotion = true,
  updateLuck = false,
  ev = null,
  random = Math.random,
  now = Date.now(),
} = {}) {
  const byId = catalogMap(catalogById, catalog);
  const { owned, collectible, alts: physicalAlts } = collectionSets(collection, byId);
  const alts = effectiveAltSet(physicalAlts, bookState);
  const accompanyGuideRecordedBefore = owned.has(ACCOMPANY_GUIDE_CARD_ID)
    || (Array.isArray(bookState.catalogUnlocked) && bookState.catalogUnlocked.includes(ACCOMPANY_GUIDE_CARD_ID));
  const evaluation = ev || evaluate({ bookState, owned, alts, catalogById: byId, coins, now });
  // A pack opened after 033/067 expires is still a real state transition.  Move
  // the old-layout production to its boundary before duplicate EXP, catalogue,
  // or affix changes are quoted below, then drop the spent overlay.
  reconcileExpiredProductionOverlays(
    bookState,
    { now, ownedCardIds: owned, altCardIds: alts, walletCoins: coins, luck, basePages: evaluation.baseSlots },
    now,
    owned,
    alts,
  );
  // V5 simplified affix system: never roll legacy D/C/B/A universal affixes on pulls!
  const enriched = (draws || []).map((d) => {
    const entry = { ...d, rolledAffixes: [], affixOutcomes: [] };
    if (pack?.id !== STEREO_ART_PACK_ID && pack?.id !== "stereo_ten") delete entry.stereo;
    return entry;
  });

  // V6 duplicate-copy growth (+1 normal / +3 alt) + scarce A/S/SS sub-affix roll (72% clean / 28% A+, 100% alt)
  if (!bookState.cardExp || typeof bookState.cardExp !== "object") bookState.cardExp = {};
  if (!bookState.v5Affixes || typeof bookState.v5Affixes !== "object") bookState.v5Affixes = {};
  const pullBuffs = evaluateActiveBuffs(bookState, {
    now, ownedCardIds: owned, altCardIds: alts, walletCoins: coins, luck, basePages: evaluation.baseSlots,
  });
  const activeDeck = pullBuffs.pipeline.slots.filter((slot) => slot.active).map((slot) => slot.cardId);
  const powder = bookState.activeTempBuffs?.find(
    (b) => (b?.kind === "guaranteed_high_subaffix" || b?.kind === "guaranteed_subaffix" || b?.kind === "sub_affix_guaranteed")
      && (b.chargesLeft ?? 1) > 0 && (!b.expiresAt || b.expiresAt > now),
  );
  // Gift packs outside the shop ladder (starter / milestones) proc 连封 etc. as the basic pack,
  // so a voucher is never minted for a pack id the shop cannot open.
  const ladderPack = pack && typeof pack === "object" && !PACK_LADDER_IDS.includes(String(pack.id)) && !ENDGAME_TEN_PACK_IDS.includes(String(pack.id))
    ? { ...pack, id: "relic" }
    : pack;
  const packMeta = packProgressMeta(pack || ladderPack);
  const perCardCostRef = Math.max(10, Number(pack?.cost) || 10) / Math.max(1, Number(pack?.cardsPerPack) || 1);
  // Extra draws share the same refund budget, based on the amount actually paid.
  const maxOverflowRefundNormal = Math.max(2, Math.floor(perCardCostRef * 0.45));
  const overflowRefundBudget = isPaid ? Math.floor(Math.max(0, int(chargeCost)) * 0.45) : 0;
  const applyV5PullRewards = cardRewards({
    bookState, byId, owned, alts, random, pack, packMeta, maxOverflowRefundNormal,
    overflowRefundBudget, powder, buffs: pullBuffs,
  });
  let overflowCoinsTotal = applyV5PullRewards(enriched);

  // Reserve the disclosed overflow refund first. All copies together are
  // already bounded to 45% of the price; never fund extra draws separately.
  if (isPaid) fundReturns(bookState, chargeCost);
  payReturn(bookState, overflowCoinsTotal);
  const book = performPackOpenBookEffects({
    bookState,
    draws: enriched,
    ownedBefore: owned,
    ownedCardIds: owned,
    altCardIds: alts,
    catalogById: byId,
    pack: ladderPack,
    chargeCost,
    isPaid,
    isFreeVoucher: Boolean(isFreeVoucher),
    packWeight: packMeta.packWeight,
    random,
    now,
  });
  const bonus = (book.bonusDraws || []).map((d) => ({
    id: d.id,
    variant: d.variant || "normal",
    rolledAffixes: [],
    affixOutcomes: [],
    bonusFrom: d.from,
  }));
  overflowCoinsTotal = applyV5PullRewards(bonus, true);

  const productionAfterOwned = new Set(owned);
  const productionAfterAlts = new Set(alts);
  for (const draw of [...enriched, ...bonus]) {
    productionAfterOwned.add(String(draw.id));
    if (draw.variant === "alt") productionAfterAlts.add(String(draw.id));
  }

  // Duplicate EXP, newly unlocked catalogue thresholds, and an auto-equipped
  // V5 affix all happen above at one logical timestamp.  Freeze their old
  // value once, after the complete draw batch, before future production runs.
  rebindProductionAfterBookMutation(bookState, pullBuffs, {
    now,
    owned,
    alts,
    afterOwned: productionAfterOwned,
    afterAlts: productionAfterAlts,
    basePages: evaluation.baseSlots,
    walletCoins: coins,
    luck,
  });

  const collectionDelta = [];
  for (const d of enriched) addChange(collectionDelta, d.id, d.variant, 1);
  for (const d of bonus) addChange(collectionDelta, d.id, d.variant, 1);

  const walletAfterBook = Math.max(0, int(coins) - int(chargeCost) + int(book.instantCoins));
  const relic = relicsOnPackOpen(bookState, {
    wallet: walletAfterBook, now, awardCoins: amount => payReturn(bookState, amount),
  });

  const buffModsPre = evaluateActiveBuffs(bookState, {
    now,
    ownedCardIds: owned,
    altCardIds: alts,
    walletCoins: walletAfterBook,
    luck,
    basePages: evaluation.baseSlots,
  });
  const springSlotPre = buffModsPre.pipeline.byCardId.get("004");
  const hookOut = onPackOpenedWidgetsHook(bookState, {
    draws: enriched,
    ownedBefore: owned,
    activeDeck,
    chargeCost,
    isPaid,
    isShopPack: Boolean(isShopPack),
    consumeLovePotion,
    packWeight: packMeta.packWeight,
    altMeterGain: packMeta.altMeterGain,
    speedMult: buffModsPre.widgetSpeedMult,
    springSpeedMult: buffModsPre.widgetSpeedMult * (springSlotPre?.localSpeedMult ?? 1),
    pipeline: buffModsPre.pipeline,
    now,
    random,
  });
  for (const [pid, cnt] of Object.entries(hookOut.bonusFreePacks || {})) {
    const added = addPackVouchers(bookState.freePacks, pid, cnt);
    if (added > 0) book.freePacksGranted[pid] = (book.freePacksGranted[pid] || 0) + added;
  }
  if (isPaid) {
    if (!bookState.stats || typeof bookState.stats !== "object") bookState.stats = {};
    bookState.stats.packCoinsSpent = int(bookState.stats.packCoinsSpent) + Math.max(0, int(chargeCost));
    touchSleepClockAction(bookState, now);
    incrementStoryPackCounter(bookState, packMeta.packWeight);
  }

  let luckMeta = null;
  let nextLuck = clampLuck(luck);
  if (updateLuck) {
    const active = activeSlots(evaluation);
    luckMeta = computeNextLuck({
      currentLuck: clampLuck(luck),
      draws: enriched,
      catalogById: byId,
      ownedCardIdsBefore: owned,
      hasPassbook: evaluation.luckVisible || buffModsPre.passbookVisible,
      hasSilverHound: active.some((s) => s.cardId === SILVER_HOUND_ID),
      strictPassbook: true,
      luckScale: packMeta.luckScale,
      bonusLuck: int(evaluation.luckPerPack) + int(hookOut.bonusLuck),
      customFloor: Number(bookState?.schemaVersion) >= 6 ? buffModsPre.passbookFloor : Math.max(evaluation.luckFloor, buffModsPre.passbookFloor),
      customFloorContributors: Number(bookState?.schemaVersion) >= 6 ? passbookContributors(buffModsPre) : evaluation.floorContributors,
    });
    nextLuck = clampLuck(luckMeta.nextLuck + int(relic.luck));
  } else if (int(relic.luck) || int(hookOut.bonusLuck)) {
    nextLuck = clampLuck(nextLuck + int(relic.luck) + int(hookOut.bonusLuck));
  }

  hookOut.bonusCoins = payReturn(bookState, hookOut.bonusCoins);
  const coinDelta = -int(chargeCost) + int(book.instantCoins) + int(relic.coins) + int(hookOut.bonusCoins) + int(overflowCoinsTotal);
  let collectionAfter = applyCollectionDelta(collection, collectionDelta);
  let after = collectionSets(collectionAfter, byId);

  // First-time series completion reward: when any drawn card belongs to a
  // complete series not yet recorded in `seriesRewardsClaimed`, award one
  // full-art (`alt`) card from that series and set the claimed flag.
  const drawnCardIds = [...enriched, ...bonus].map((d) => String(d.id));
  const seriesCompletionRewards = grantSeriesRewards({ bookState, byId, drawnCardIds, after, collectionDelta, random });
  if (seriesCompletionRewards.length > 0) {
    collectionAfter = applyCollectionDelta(collection, collectionDelta);
    after = collectionSets(collectionAfter, byId);
  }
  noteAccompanyGuideFromCollectionDelta(bookState, collectionDelta, {
    priorRecorded: accompanyGuideRecordedBefore,
  });

  const newlyUnlockedPacks = refreshPackUnlocks(
    bookState,
    ladderFacts({ owned: after.owned, catalogById: byId, paidPacksCount: paidPacksCountAfter, bookState }),
  );
  syncLimeiroAccessOnBook(bookState, { owned: after.owned, now });
  const afterAlts = effectiveAltSet(after.alts, bookState);
  const buffModsAfter = evaluateActiveBuffs(bookState, {
    now,
    ownedCardIds: after.owned,
    altCardIds: afterAlts,
    walletCoins: Math.max(0, coins + coinDelta),
    luck: nextLuck,
    basePages: evaluation.baseSlots,
  });
  const nextStoryFacts = storyFacts({
    owned: after.owned,
    collectible: after.collectible,
    alts: afterAlts,
    paidPacksCount: paidPacksCountAfter,
    bookState,
  });
  // Only PAID packs advance the Journey gauge (free vouchers / starter / milestones never snowball the bar).
  if (isPaid) {
    advanceEventProgress(
      bookState,
      "pack_open",
      {
        cardsCount: enriched.length,
        eventGaugeGain: packMeta.eventGaugeGain,
        fullJourney: pack.id === STEREO_ART_PACK_ID,
        now,
        facts: nextStoryFacts,
      },
      buffModsAfter,
    );
  } else {
    const gauge = normalizeEventGauge(bookState.eventGauge);
    gauge.nextMainStoryId = findNextMainStory(gauge, nextStoryFacts)?.id ?? null;
    bookState.eventGauge = gauge;
  }
  // Check hidden GM Easter Egg unlocks cleanly on collection progress!
  checkGmEasterEggUnlocks(bookState, {
    slotOwnedCount: [...after.owned].filter((id) => /^0\d\d$/.test(id)).length,
    altOwnedCount: afterAlts.size,
    auraLinks: buffModsAfter.auraLinks,
    severCap: buffModsAfter.severCap,
  });
  // First Spell Pack scripted spotlight: fills gauge to 100% immediately!
  if (pack?.id === "spell" && !bookState.firstSpellPackOpened) {
    bookState.firstSpellPackOpened = true;
    primeEventSpotlight(bookState);
  }
  // Consume AT MOST ONE temporary discount coupon (highest value) per paid pack open + bubble phantom
  if (Array.isArray(bookState.activeTempBuffs) && isPaid) {
    const pricing = deckPricing(evaluation, pullBuffs);
    const noCouponRate = effectiveRateForPack(pack?.id, pricing.discountRate, pricing.streakDiscount, null, now);
    const withCouponRate = effectiveRateForPack(pack?.id, pricing.discountRate, pricing.streakDiscount, bookState.activeTempBuffs, now);
    const { coupon } = bestPackCoupon(bookState.activeTempBuffs, pack?.id, now);
    const discounted = effectivePackCost(pack?.cost, withCouponRate);
    const saved = effectivePackCost(pack?.cost, noCouponRate) - discounted;
    const bestDiscountIdx = coupon && saved > 0 && discounted === chargeCost ? bookState.activeTempBuffs.indexOf(coupon) : -1;
    const keptBuffs = [];
    bookState.activeTempBuffs.forEach((tb, idx) => {
      if (!tb || (tb.expiresAt && tb.expiresAt <= now) || (tb.chargesLeft ?? 1) <= 0) return;
      if (idx === bestDiscountIdx) {
        const left = (Number(tb.chargesLeft) || 1) - 1;
        if (left > 0) keptBuffs.push({ ...tb, chargesLeft: left });
        return;
      }
      if (tb?.kind === "bubble_phantom") {
        const chance = repeatedChance((Number(tb.value) || 35) / 100, pullBuffs.probEffectMult);
        if (random() < chance && pack?.id && PACK_LADDER_IDS.includes(String(pack.id))) {
          const rewardId = echoVoucherId(pack.id);
          const added = addPackVouchers(bookState.freePacks, rewardId, 1);
          if (added > 0) book.freePacksGranted[rewardId] = (book.freePacksGranted[rewardId] || 0) + added;
        }
        const left = (Number(tb.chargesLeft) || 1) - 1;
        if (left > 0) keptBuffs.push({ ...tb, chargesLeft: left });
        return;
      }
      keptBuffs.push(tb);
    });
    bookState.activeTempBuffs = keptBuffs;
  }
  if (isPaid && !isFreeVoucher && pack?.id === "relic" && isOnboardingActive(bookState)) {
    bookState.tutorial = {
      ...(bookState.tutorial || {}),
      scriptedPacksOpened: int(bookState.tutorial?.scriptedPacksOpened) + 1,
    };
  }
  if (isOnboardingActive(bookState)) {
    syncOnboardingTutorial(bookState, { ownedCardIds: after.owned, paidPacksCount: paidPacksCountAfter });
  }
  bookState.rev = int(bookState.rev) + 1;

  return {
    draws: enriched,
    bonusDraws: bonus.map((d) => ({ ...d, bonusFrom: d.bonusFrom || "book" })),
    collectionDelta,
    coinDelta,
    overflowCoinsTotal: int(overflowCoinsTotal),
    nextLuck,
    luckMeta,
    bookTriggers: book.bookTriggers,
    instantEvents: book.instantEvents,
    instantCoins: int(book.instantCoins) + int(hookOut.bonusCoins),
    freePacksGranted: book.freePacksGranted,
    relicEvents: relic.relicEvents || [],
    relicText: relic.text || "",
    relicCoins: int(relic.coins),
    newlyUnlockedPacks,
    seriesCompletionRewards,
  };
}

/**
 * A shop pack, start to finish (contract §5.5 / §8 "开包响应").
 * Throws PACK_LOCKED / INSUFFICIENT_COINS / PACK_UNAVAILABLE.
 * -> settleOpenedPack(...) & { chargeCost, freePackUsed, extraDraws, cards (main + extra + bonus) }
 */
export function resolvePackOpen({
  bookState,
  pack,
  fullArtType,
  expectedCost,
  catalog,
  catalogById,
  collection = {},
  coins = 0,
  luck = 0,
  paidPacksCount = 0,
  priorPaidDraws = 0,
  random = Math.random,
  now = Date.now(),
  altArtProbability,
  platformGiftVoucher = false,
} = {}) {
  const byId = catalogMap(catalogById, catalog);
  const list = catalogList(catalog, byId);
  // Resolve the canonical special config here as well as at each API boundary;
  // callers cannot forge a different cost, size or card-pool filter by passing
  // a lookalike `{ id: "trade_ten" }` object into this rule function.
  if (fullArtType !== undefined && (pack?.id !== "full_art" || !FULL_ART_TYPES.includes(fullArtType))) {
    throw ruleError("INVALID_FULL_ART_TYPE", "请选择有效的全幅卡类别。", 400);
  }
  const canonicalSpecial = isEndgameTenPack(pack?.id) ? findPackConfig(pack.id) : null;
  const openingPack = pack?.id === TEN_DRAW_PACK.id ? TEN_DRAW_PACK
    : canonicalSpecial ? canonicalSpecial
      : fullArtType ? { ...pack, cardType: fullArtType } : pack;
  const { chargeCost, freeVoucher, draws, ev, usedLovePotion, usedSignpost = false, usedPheromone = false, isScripted, discovery } = drawShopPack({
    bookState, pack: openingPack, expectedCost, catalog: list, catalogById: byId, collection, coins, luck, paidPacksCount, priorPaidDraws, random, now, altArtProbability, platformGiftVoucher,
  });

  if (discovery) {
    const counters = bookState.counters ??= {};
    if (discovery.misses) counters[discovery.key] = discovery.misses;
    else delete counters[discovery.key];
  }
  // One-shot draw effects are spent by this pack ONLY when eligible for its pool.
  const effects = bookState.effects;
  if (!isScripted) {
    if (effects?.signpost && usedSignpost) {
      const left = int(effects.signpost.packsLeft) - 1;
      effects.signpost = left > 0 ? { ...effects.signpost, packsLeft: left } : null;
    }
    if (effects?.nextPack) effects.nextPack = { extraCards: 0, unownedBoost: false };
  } else if (usedPheromone && Array.isArray(bookState.activeOverlays)) {
    for (const ov of bookState.activeOverlays) {
      if (ov.kind === "pheromone_extra_draw" && ov.chargesLeft && ov.chargesLeft > 0) {
        ov.chargesLeft -= 1;
      }
    }
    bookState.activeOverlays = bookState.activeOverlays.filter(
      (o) => (o.chargesLeft === undefined || o.chargesLeft > 0) && (!o.expiresAt || o.expiresAt > now),
    );
  }
  if (freeVoucher && !platformGiftVoucher) {
    const left = int(bookState.freePacks[openingPack.id]) - 1;
    if (left > 0) bookState.freePacks[openingPack.id] = left;
    else delete bookState.freePacks[openingPack.id];
  }

  const settled = settleOpenedPack({
    bookState,
    pack: openingPack,
    draws,
    collection,
    catalog: list,
    catalogById: byId,
    coins,
    luck,
    paidPacksCountAfter: freeVoucher ? int(paidPacksCount) : int(paidPacksCount) + 1,
    chargeCost,
    isPaid: !freeVoucher,
    isFreeVoucher: Boolean(freeVoucher),
    isShopPack: !isScripted,
    consumeLovePotion: usedLovePotion,
    updateLuck: true,
    ev,
    random,
    now,
  });
  return {
    ...settled,
    chargeCost,
    freePackUsed: freeVoucher,
    extraDraws: settled.draws.filter((d) => d.extra).length,
  };
}

/* ---------- 4. adventure routes ---------- */

const BOOK_EVENT_KINDS = new Set(["battleWin", "eventDone", "moveSpell", "steal", "block", "deflect", "robbed", "diceRoll", "growthBonus"]);

/** Applies a spell-engine Delta (except coins/luck/collection, which the caller persists). */
function absorbDelta(bookState, delta, { owned, alts, catalogById, now }) {
  for (const [pid, n] of Object.entries(delta?.freePacks || {})) {
    if (!(n > 0)) continue;
    addPackVouchers(bookState.freePacks, pid, n);
  }
  const triggers = [];
  // spell-engine already counts battlesWon / eventsDone; onAdventureEvent must not double them.
  const keep = { battlesWon: int(bookState.stats?.battlesWon), eventsDone: int(bookState.stats?.eventsDone) };
  for (const e of delta?.adventureEvents || []) {
    if (!BOOK_EVENT_KINDS.has(e.kind)) continue;
    const growthExpBonusByCardId = e.kind === "growthBonus"
      ? evaluateActiveBuffs(bookState, { now, ownedCardIds: owned, altCardIds: alts, basePages: basePagesFor(owned.size) }).growthExpBonusByCardId
      : undefined;
    triggers.push(...onAdventureEvent(bookState, { kind: e.kind, amount: e.amount, growthExpBonusByCardId, now, ownedCardIds: owned, altCardIds: alts, catalogById }));
  }
  if (bookState.stats) Object.assign(bookState.stats, keep);
  return triggers;
}

function mergeInto(target, delta) {
  if (!delta) return;
  target.coins += int(delta.coins);
  target.luck += int(delta.luck);
  for (const c of delta.collection || []) addChange(target.collection, c.cardId, c.variant, int(c.delta));
  for (const [pid, n] of Object.entries(delta.freePacks || {})) target.freePacks[pid] = (target.freePacks[pid] || 0) + int(n);
  target.adventureEvents.push(...(delta.adventureEvents || []));
  target.cards.push(...(delta.cards || []));
  target.packs.push(...(delta.packs || []));
  if (delta.text) target.text = target.text ? `${target.text}${delta.text}` : delta.text;
  target.relicEvents.push(...(delta.relicEvents || []));
}

function blankDelta() {
  return { coins: 0, luck: 0, collection: [], freePacks: {}, adventureEvents: [], cards: [], packs: [], text: "", relicEvents: [] };
}

// Reprice only when a successful action actually changed an active producer's
// next-unit value.  This keeps ordinary pack opens and rejected actions
// passive while sharing the same old/new snapshot used by previews and claims.
function rebindProductionAfterBookMutation(
  bookState,
  beforeBuffs,
  {
    now,
    owned,
    alts,
    afterOwned = owned,
    afterAlts = null,
    basePages,
    walletCoins = 0,
    luck = 0,
  },
) {
  const nextOwned = afterOwned;
  const nextAlts = effectiveAltSet(afterAlts || alts, bookState);
  const afterBuffs = evaluateActiveBuffs(bookState, {
    now,
    ownedCardIds: nextOwned,
    altCardIds: nextAlts,
    walletCoins,
    luck,
    basePages,
  });
  transitionChargeAccruals(bookState, {
    now,
    beforeBuffs,
    afterBuffs,
    ownedCardIds: owned,
    altCardIds: nextAlts,
    beforeOwnedCardIds: owned,
    afterOwnedCardIds: nextOwned,
    beforeAltCardIds: alts,
    afterAltCardIds: nextAlts,
  });
  return afterBuffs;
}

function applyMapMinigameReward(bookState, total, byId, reward, siteSpec, diceExperienceBonus) {
  if (!reward) return;
  const grantCard = Boolean(reward.firstClearForStage ?? reward.firstTimeChampion);
  if (grantCard) {
    if (!Array.isArray(bookState.catalogUnlocked)) bookState.catalogUnlocked = [];
    if (!Array.isArray(bookState.catalogAltUnlocked)) bookState.catalogAltUnlocked = [];
    if (!Array.isArray(bookState.catalogStereoUnlocked)) bookState.catalogStereoUnlocked = [];

    const grantedIds = new Set();
    const stereoId = reward.stereoCardId ? String(reward.stereoCardId) : null;
    const canonId = reward.canonCardId ? String(reward.canonCardId) : null;

    if (stereoId && byId.has(stereoId)) {
      const hasParallax = PARALLAX_CARD_BY_ID.has(stereoId);
      addChange(total.collection, stereoId, "alt", 1);
      total.cards.push({ id: stereoId, variant: "alt", stereo: hasParallax });
      if (!bookState.catalogUnlocked.includes(stereoId)) bookState.catalogUnlocked.push(stereoId);
      if (!bookState.catalogAltUnlocked.includes(stereoId)) bookState.catalogAltUnlocked.push(stereoId);
      if (hasParallax && !bookState.catalogStereoUnlocked.includes(stereoId)) {
        bookState.catalogStereoUnlocked.push(stereoId);
      }
      grantedIds.add(stereoId);
    }

    if (canonId && !grantedIds.has(canonId) && byId.has(canonId)) {
      const variant = reward.canonCardVariant === "normal" ? "normal" : "alt";
      addChange(total.collection, canonId, variant, 1);
      total.cards.push({ id: canonId, variant });
      if (!bookState.catalogUnlocked.includes(canonId)) bookState.catalogUnlocked.push(canonId);
      if (variant === "alt" && !bookState.catalogAltUnlocked.includes(canonId)) {
        bookState.catalogAltUnlocked.push(canonId);
      }
    }

    if (int(reward.coins) > 0) {
      total.coins += int(reward.coins);
    }

    const siteTitle = siteSpec ? `${siteSpec.name} · ${siteSpec.badgeLabel}` : "地图常驻小游戏";
    const achLabel = siteSpec?.achievementLabel || "岛屿限定成就";
    const cardName = (stereoId || canonId) ? (byId.get(stereoId || canonId)?.name || stereoId || canonId) : "";
    const finishText = stereoId && PARALLAX_CARD_BY_ID.has(stereoId)
      ? (siteSpec?.rewardMapExclusive ? "（唯一地图限定立体动画全幅）" : "（立体动画全幅）")
      : reward.canonCardVariant === "normal"
        ? "（普通指定卡）"
        : "（全幅异画）";
    const achPart = reward.achievementId ? `解锁专属成就「${achLabel}」，并` : "";
    total.text = `通关「${siteTitle}」！${achPart}赢得原著奖品「${cardName}」${finishText}${int(reward.coins) > 0 ? ` 与额外赏金 +${int(reward.coins)} 金币` : ""}！`;
  } else if (int(reward.coins) > 0) {
    total.coins += int(reward.coins);
    const siteTitle = siteSpec ? siteSpec.name : "地图赛场";
    total.text = `再次制霸「${siteTitle}」！赢得卫冕奖金 +${int(reward.coins)} 金币！`;
  }
  // Clearing the casino grants resonance to the recorded die.
  if (siteSpec?.id === "dorias_casino") {
    const owns025 = Boolean(bookState.catalogUnlocked?.includes("025") || reward.canonCardId === "025");
    if (owns025) {
      const resonance = creditFixedExperience(bookState, "025", 4, diceExperienceBonus);
      if (resonance > 0) {
        total.text = (total.text || "") + ` 「025 风险骰子」产生真骰共鸣，经验 +${resonance}！`;
      }
    }
  }
}

function syncLimeiroAccessOnBook(bookState, { owned = new Set(), now = Date.now() } = {}) {
  const synced = syncLimeiroMapAccess(bookState.islandMap, {
    ownedCardIds: owned,
    catalogUnlocked: bookState.catalogUnlocked,
    catalogAltUnlocked: bookState.catalogAltUnlocked,
    catalogStereoUnlocked: bookState.catalogStereoUnlocked,
    now,
  });
  bookState.islandMap = synced.state;
  if (synced.revokedLegacySite) {
    const gauge = normalizeEventGauge(bookState.eventGauge);
    gauge.completedMainStoryIds = gauge.completedMainStoryIds.filter((id) => id !== "story_limeiro_quiz");
    if (gauge.nextMainStoryId === "story_limeiro_quiz") gauge.nextMainStoryId = null;
    bookState.eventGauge = gauge;
    if (
      bookState.adventure?.event &&
      (bookState.adventure.event.id === "ruler_banquet" || bookState.adventure.event.storyId === "story_limeiro_quiz")
    ) {
      bookState.adventure.event = null;
    }
  }
  return synced;
}

function ensureMapFrameUnlockedForTrial(bookState, now) {
  const m = normalizeIslandMapState(bookState.islandMap);
  if (!m.unlocked) {
    m.unlocked = true;
    m.unlockedAt = m.unlockedAt || now;
    m.gateVersion = Math.max(m.gateVersion, ISLAND_MAP_GATE_VERSION);
    if (!m.unlockedSites.includes("masadora_shop")) m.unlockedSites.push("masadora_shop");
    bookState.islandMap = m;
  }
}

function applyDesignatedTrialWinEffect(
  spec,
  { bookState, total, byId, activeDeck = [], growthExpBonusByCardId = {}, random = Math.random, eventGaugeThresholdMult = 1 },
) {
  const eff = spec?.winEffect;
  if (!eff) return [];
  const parts = [];
  if (int(eff.coins) > 0) {
    total.coins += int(eff.coins);
    parts.push(`金币 +${int(eff.coins)}`);
  }
  if (int(eff.luck) > 0) {
    total.luck += int(eff.luck);
    parts.push(`奇运 +${int(eff.luck)}`);
  }
  if (int(eff.exp) > 0) {
    const candidates = activeDeck.filter(cid =>
      byId.has(cid) && getCardGrowthSpec(cid) && !computeCardLevelById(cid, int(bookState.cardExp?.[cid])).maxed);
    const targets = eff.expAll ? candidates : candidates.length ? [candidates[Math.floor(random() * candidates.length)]] : [];
    for (const cid of targets) {
      const gain = creditFixedExperience(bookState, cid, eff.exp, growthExpBonusByCardId[cid]);
      if (gain) parts.push(`「${byId.get(cid)?.name || cid}」经验 +${gain}`);
    }
  }
  if (Array.isArray(eff.spellPool) && eff.spellPool.length > 0) {
    const valid = eff.spellPool.map(String).filter((sid) => byId.has(sid));
    if (valid.length > 0) {
      const sid = valid[Math.floor((typeof random === "function" ? random() : Math.random()) * valid.length)];
      addChange(total.collection, sid, "normal", 1);
      total.cards.push({ id: sid, variant: "normal" });
      if (!Array.isArray(bookState.catalogUnlocked)) bookState.catalogUnlocked = [];
      if (!bookState.catalogUnlocked.includes(sid)) bookState.catalogUnlocked.push(sid);
      parts.push(`获赠咒语「${byId.get(sid)?.name || sid}」`);
    }
  }
  if (int(eff.gaugeBoost) > 0 && bookState.eventGauge) {
    const gaugePct = int(eff.gaugeBoost);
    const g = journeyGaugeForPhase(bookState.eventGauge, int(bookState.stats?.eventsDone), eventGaugeThresholdMult);
    const gaugeGain = Math.round((g.max * gaugePct) / 100);
    let gaugePool = g.current + gaugeGain;
    while (gaugePool >= g.max && g.overflowStored < g.maxOverflow) {
      // Exactly filling an empty gauge is the ready state, not an overflowed charge.
      if (gaugePool === g.max && g.overflowStored === 0) break;
      gaugePool -= g.max;
      g.overflowStored += 1;
    }
    g.current = Math.min(g.max, gaugePool);
    g.ready = g.current >= g.max || g.overflowStored > 0;
    bookState.eventGauge = g;
    parts.push(`旅途热气球 +${gaugePct}%`);
  }
  return parts;
}

/**
 * The single dispatcher for the adventure routes (contract §8).
 * ctx = { bookState (normalized, mutated), collection, catalog, catalogById, coins, luck, paidPacksCount, now, random }
 * -> { coinDelta, luckDelta, nextLuck, collectionDelta, response, bookTriggers, changed }
 * `response` holds the route-specific fields (the API adds session / coins / coinDelta / serverTime).
 * Throws rule errors (isRuleError) — nothing is persisted then.
 */
export function applyAdventureAction(route, body = {}, ctx = {}) {
  const r = String(route || "").replace(/^\/?(api\/)?/u, "");
  if (!ADVENTURE_ROUTES.includes(r)) throw ruleError("NOT_FOUND", "API route not found", 404);
  const bookState = ctx.bookState;
  if (!bookState || typeof bookState !== "object") throw ruleError("BOOK_STATE_REQUIRED", "缺少存档状态", 500);
  const now = Number.isFinite(Number(ctx.now)) ? Number(ctx.now) : Date.now();
  const random = typeof ctx.random === "function" ? ctx.random : Math.random;
  const byId = catalogMap(ctx.catalogById, ctx.catalog);
  const catalog = catalogList(ctx.catalog, byId);
  const collection = ctx.collection || {};
  const coins = Math.max(0, int(ctx.coins));
  const luck = clampLuck(ctx.luck ?? 0);
  const { owned, collectible, alts: physicalAlts } = collectionSets(collection, byId);
  const alts = effectiveAltSet(physicalAlts, bookState);
  const accompanyGuideRecordedBefore = owned.has(ACCOMPANY_GUIDE_CARD_ID)
    || (Array.isArray(bookState.catalogUnlocked) && bookState.catalogUnlocked.includes(ACCOMPANY_GUIDE_CARD_ID));
  const ev = evaluate({ bookState, owned, alts, catalogById: byId, coins, now });
  const sctx = spellContext({ bookState, collection, catalog, catalogById: byId, coins, owned, alts, ev, random, now });
  const total = blankDelta();
  const input = body && typeof body === "object" ? body : {};
  let response = {};
  let changed = true;

  switch (r) {
    case "intro/register": {
      const pass = islandPass(input);
      if (!pass) throw ruleError("INVALID_PASS", "请选择照片并填写 1 至 8 个字的玩家名。");
      const previous = bookState.islandPass;
      if (bookState.tutorial?.step !== "open" || owned.size > 0 || previous === undefined) {
        throw ruleError("PASS_CLOSED", "这份存档已经登岛。", 409);
      }
      if (previous) {
        if (pass.name !== previous.name || pass.portrait !== previous.portrait) {
          throw ruleError("PASS_ISSUED", "通行证已签发，请核对证件。", 409);
        }
        changed = false;
      } else {
        bookState.islandPass = pass;
      }
      break;
    }
    case "vaults/claim":
    case "pocket/claim": {
      const vaultsActive = ev.vaults.some((v) => v.active);
      if (!vaultsActive) {
        throw ruleError("POCKET_LOCKED", "把金库卡放进 Book! 才会攒钱", 409);
      }
      const bridgeBuffs = evaluateActiveBuffs(bookState, { now, ownedCardIds: owned, altCardIds: alts, walletCoins: coins, luck, basePages: ev.baseSlots });
      const { pipeline } = bridgeBuffs;
      // Time-based widgets store priced units or staged fish and wine.
      // The old vault mirror is only authoritative
      // when no modern pending value exists; otherwise letting performHarvest
      // see both stores pays one source and strands or re-pays the other.
      const modernBridgeIds = new Set(["022", "006", "008", "009", "046"].filter(id =>
        pipeline.byCardId.get(id)?.active && usePricedVault(bookState, id),
      ));

      const modernClaims = [];
      const modernContext = {
        now,
        random,
        walletCoins: coins,
        luck,
        basePages: ev.baseSlots,
        ownedCardIds: owned,
        altCardIds: alts,
        collection,
        unlockedPacks: bookState.unlockedPacks,
      };
      for (const cardId of modernBridgeIds) {
        const action = cardId === "008" ? "pond_harvest" : "primary";
        // Keep the legacy 022 field truthful.  Its v6 quote may be 16/20/…
        // coins per unit, and a fractional ledger remainder is deliberately
        // left behind, so dividing the payout by 10 can over-report charges.
        const modernClaimUnits = cardId === "022"
          ? pocketQuote(bookState, modernContext, bridgeBuffs).charges
          : null;
        let wRes;
        try {
          wRes = interactWithWidget(bookState, { cardId, action }, modernContext);
        } catch (error) {
          const code = String(error?.code || "");
          if (["NO_CHARGES", "WINE_NOT_READY", "POND_EARLY", "WIDGET_ON_COOLDOWN", "NOT_READY"].includes(code)) continue;
          throw error;
        }
        const amount = Math.max(0, int(wRes.coinsDelta));
        if (amount <= 0) continue;
        modernClaims.push({ cardId, result: wRes, amount, claimUnits: modernClaimUnits });

        // Keep the legacy mirror from becoming a second claim.  022 preserves
        // only its real in-progress fraction; staged cards keep all remainder
        // in widgets.custom.stagedValue / fishCount instead of old banked units.
        const vault = bookState.vaults?.[cardId];
        if (vault) {
          if (cardId === "022") {
            const entry = bookState.widgets?.[cardId];
            const interval = effectiveShortAccrualIntervalMs(cardId, bookState, bridgeBuffs, alts);
            const remMs = Number.isFinite(Number(entry?.accrualAt))
              ? Math.max(0, Math.min(interval - 1, now - Number(entry.accrualAt)))
              : 0;
            Object.assign(vault, {
              banked: interval > 0 ? Number((remMs / interval).toFixed(6)) : 0,
              stored: 0,
              anchor: now,
            });
          } else {
            Object.assign(vault, { banked: 0, stored: 0, anchor: now });
          }
        }
      }

      const { harvest, coins: earned } = performHarvest({
        pipeline,
        bookState, ownedCardIds: owned, altCardIds: alts, catalogById: byId, walletCoins: coins, now, random,
        excludeCardIds: modernBridgeIds,
      });
      if (!harvest && modernClaims.length === 0) {
        changed = false;
        response = { claimed: false, harvest: null, claimedCharges: 0, earnedCoins: 0 };
        break;
      }
      if (harvest) {
        total.coins += int(earned);
        bookState.stats = {
          ...(bookState.stats || {}),
          widgetActions: Math.max(int(bookState.stats?.widgetActions) + 1, int(bookState.stats?.harvests)),
          widgetCoinsTotal: Math.max(int(bookState.stats?.widgetCoinsTotal) + Math.max(0, int(earned)), int(bookState.stats?.harvestCoinsTotal)),
        };
        for (const d of harvest.bonusDraws || []) {
          addChange(total.collection, d.id, d.variant || "normal", 1);
          total.cards.push({ id: String(d.id), variant: d.variant || "normal" });
        }
        if (harvest.vaults.some(({ cardId }) => cardId !== "089" && cardId !== "098")) {
          const relic = relicsOnHarvest(bookState, sctx);
          mergeInto(total, relic);
          if (relic.growthBonus > 0) total.adventureEvents.push({ kind: "growthBonus", amount: relic.growthBonus });
        }
      }

      const modernCoins = modernClaims.reduce((sum, claim) => sum + claim.amount, 0);
      if (modernClaims.length > 0) {
        total.coins += modernCoins;
        // A modern claim already paid its real base. Transfer the accompanying
        // rewards once, without rerunning the old combo or paying its mirror.
        const facts = storyFacts({ owned, collectible, alts, paidPacksCount: ctx.paidPacksCount, bookState });
        for (const { result } of modernClaims) {
          total.luck += int(result.luckDelta);
          for (const [pid, count] of Object.entries(result.freePacks || {})) {
            total.freePacks[pid] = int(total.freePacks[pid]) + int(count);
          }
          if (result.eventProgressDelta > 0) {
            advanceEventProgress(bookState, "widget_interact", { amount: result.eventProgressDelta, now, facts }, bridgeBuffs);
          }
        }
        rememberProducerPeak(bookState, pipeline);
        refreshPackUnlocks(bookState, ladderFacts({ owned, catalogById: byId, paidPacksCount: ctx.paidPacksCount, bookState }));
        const modernText = modernClaims.map(({ result }) => result.statusText).filter(Boolean).join(" ");
        if (modernText) total.text = total.text ? `${total.text} ${modernText}` : modernText;
        bookState.stats = {
          ...(bookState.stats || {}),
          harvests: int(bookState.stats?.harvests) + (harvest ? 0 : 1),
          lastHarvest: int(earned) + modernCoins,
          bestHarvest: Math.max(int(bookState.stats?.bestHarvest), ...modernClaims.map(({ amount }) => amount)),
          harvestCoinsTotal: int(bookState.stats?.harvestCoinsTotal) + modernCoins,
          widgetActions: Math.max(int(bookState.stats?.widgetActions) + modernClaims.length, int(bookState.stats?.harvests)),
          widgetCoinsTotal: Math.max(int(bookState.stats?.widgetCoinsTotal) + modernCoins, int(bookState.stats?.harvestCoinsTotal)),
        };
      }

      // The photo studio stores one real source, never this route's aggregate.
      // Refund piles are excluded; production claims remain eligible for 056.
      const photoSources = [];
      if (harvest && int(earned) > 0) {
        for (const claim of harvest.vaults || []) {
          if (!["076", "089", "098"].includes(String(claim.cardId)) && Number(claim.amount) > 0) photoSources.push(Number(claim.amount));
        }
      }
      for (const claim of modernClaims) photoSources.push(claim.amount);
      if (photoSources.length > 0) recordPhotoHarvest(bookState, Math.max(...photoSources), sctx.photoStudioActive);

      const bridgeVaults = modernClaims.map(({ cardId, amount }) => ({
        cardId,
        name: byId.get(cardId)?.name || cardId,
        amount,
      }));
      const mergedHarvest = harvest
        ? { ...harvest, vaults: [...(harvest.vaults || []), ...bridgeVaults], totalCoins: int(earned) + modernCoins }
        : {
            id: `compat-harvest-${Number(now)}`,
            vaults: bridgeVaults,
            totalCoins: modernCoins,
            base: modernCoins,
            multiplier: 1,
            crystalBurst: 0,
            steps: [],
            shattered: [],
            freePacksGranted: {},
            notes: [],
            diceOutcome: null,
            bonusDraws: [],
            levelUps: [],
            expDelta: {},
          };
      for (const [pid, count] of Object.entries(total.freePacks)) {
        mergedHarvest.freePacksGranted[pid] = int(mergedHarvest.freePacksGranted[pid]) + int(count);
      }
      const pocketClaim = mergedHarvest.vaults.find((v) => v.cardId === "022");
      const modernPocketClaim = modernClaims.find((claim) => claim.cardId === "022");
      response = {
        claimed: true,
        harvest: mergedHarvest,
        claimedCharges: modernPocketClaim?.claimUnits != null
          ? modernPocketClaim.claimUnits
          : pocketClaim
            ? Math.round(pocketClaim.amount / 10)
            : 0,
        earnedCoins: int(earned) + modernCoins,
      };
      break;
    }

    case "book/ending": {
      const { kind, cardId, variant } = input;
      const saved = bookState.endings;
      const progress = endingProgress(bookState);
      const at = Math.max(0, Math.floor(now));

      if (kind === "first") {
        if (saved?.first) {
          if (saved.first.cardId !== cardId || saved.first.variant !== variant) {
            throw ruleError("ENDING_ALREADY_CHOSEN", "通关纪念卡已经签发，不能更换。", 409);
          }
          changed = false;
        } else {
          if (!progress.firstReady) {
            throw ruleError("ENDING_NOT_READY", "请先收齐图鉴中的常规卡。", 409, { progress });
          }
          if (!REGULAR_ENDING_CARD_ID_SET.has(cardId)) {
            throw ruleError("ENDING_CARD_INVALID", "通关纪念只能选择常规图鉴卡。", 400);
          }
          if (!ENDING_VARIANT_SET.has(variant)) {
            throw ruleError("ENDING_VARIANT_INVALID", "无效的通关卡面。", 400);
          }
          if (!hasEndingFinish(bookState, cardId, variant)) {
            throw ruleError("ENDING_FINISH_LOCKED", "你尚未解锁这张卡的所选卡面。", 409);
          }
          const { alt, stereo, gm } = progress;
          bookState.endings = { first: { cardId, variant, at, alt, stereo, gm } };
        }
      } else if (kind === "true") {
        if (!saved?.first) throw ruleError("ENDING_FIRST_REQUIRED", "请先签发通关纪念卡。", 409);
        if (saved.trueAt != null) {
          changed = false;
        } else {
          if (!progress.trueReady) throw ruleError("TRUE_ENDING_NOT_READY", "真结局尚未解锁。", 409, { progress });
          bookState.endings = { ...saved, trueAt: Math.max(saved.first.at, at) };
        }
      } else {
        throw ruleError("ENDING_KIND_INVALID", "无效的结局签发类型。", 400);
      }

      response = {
        ending: bookState.endings, progress, idempotent: !changed,
        ...(kind === "true" ? { bonusCard: TRUE_ENDING_BONUS_CARD } : {}),
      };
      break;
    }

    case "book/sever": {
      const cardId = String(input.cardId || "");
      if (Number(bookState?.schemaVersion) >= 6) {
        throw ruleError(
          "LEGACY_WIDGET_ROUTE_DISABLED",
          "旧版断缘入口已停用，请从工作台打开 014 断缘之剪。",
          409,
          { action: "widgets/interact", cardId: "014" },
        );
      }
      const on = input.on !== false;
      if (on && !owned.has(cardId) && !byId.has(cardId)) throw ruleError("SEVER_INVALID", "没有这张卡", 400);
      const severBuffs = Number(bookState?.schemaVersion) >= 6
        ? evaluateActiveBuffs(bookState, {
            now,
            ownedCardIds: owned,
            altCardIds: alts,
            walletCoins: coins,
            basePages: ev.baseSlots,
          })
        : null;
      const res = applySever(bookState, {
        cardId,
        on,
        slots: ev.slots,
        maxSlots: severBuffs?.severCap,
        ownedCardIds: owned,
        altCardIds: alts,
        catalogById: byId,
        now,
      });
      if (!res.ok) {
        const msg = res.reason === "inactive" ? "把断缘之剪放进 Book! 才能剪" : res.reason === "full" ? "剪位已满，先复原一张" : "只能剪常规卡";
        throw ruleError("SEVER_INVALID", msg, 409, { reason: res.reason });
      }
      response = { severed: res.severed };
      break;
    }

    case "genie/wish": {
      if (Number(bookState?.schemaVersion) >= 6) {
        throw ruleError(
          "LEGACY_WIDGET_ROUTE_DISABLED",
          "旧版许愿入口已停用，请从工作台打开 015 任性魔神。",
          409,
          { action: "widgets/interact", cardId: "015" },
        );
      }
      const delta = genieWish(bookState, { choice: input.choice, cardId: input.cardId ?? null, affixId: input.affixId ?? null }, sctx);
      mergeInto(total, delta);
      response = { wish: delta.wish };
      break;
    }

    case "spells/cast": {
      const spellBuffsBefore = evaluateActiveBuffs(bookState, {
        now, ownedCardIds: owned, altCardIds: alts, walletCoins: coins, luck, basePages: ev.baseSlots,
      });
      const spDef = SPELLS[String(input.spellId ?? "")];
      const castCtx = spDef?.mode
        ? duelSpellContext({ bookState, collection, catalog, catalogById: byId, coins, owned, alts, ev, random, now })
        : sctx;
      const delta = castSpell(
        bookState,
        { spellId: input.spellId, cardId: input.cardId ?? null, travelTarget: input.travelTarget ?? null },
        castCtx,
      );
      mergeInto(total, delta);
      if (Array.isArray(delta.cards) && delta.cards.length > 0) {
        if (!bookState.cardExp || typeof bookState.cardExp !== "object") bookState.cardExp = {};
        const seenSpellGrant = new Set(owned);
        for (const granted of delta.cards) {
          const cid = String(granted.id);
          const cardObj = byId.get(cid);
          if (!cardObj || cardObj.type === "gm") continue;
          if (!Array.isArray(bookState.catalogUnlocked)) bookState.catalogUnlocked = [];
          if (!bookState.catalogUnlocked.includes(cid)) bookState.catalogUnlocked.push(cid);
          if (granted.variant === "alt") {
            if (!Array.isArray(bookState.catalogAltUnlocked)) bookState.catalogAltUnlocked = [];
            if (!bookState.catalogAltUnlocked.includes(cid)) bookState.catalogAltUnlocked.push(cid);
          }
          if (!isGameDeckCard(cardObj)) continue;
          const isDup = seenSpellGrant.has(cid);
          seenSpellGrant.add(cid);
          if (isConsumableCard(cid)) {
            const cSub = evaluateCardSubAffixMods(bookState.v5Affixes?.[cid], granted.variant === "alt" || alts.has(cid));
            onConsumableCardDrawn(bookState, cid, { variant: granted.variant, capacityBonus: cSub.capacityBonus });
          }
          if (isDup || granted.variant === "alt") {
            const baseGain = duplicateExpForVariant(granted.variant === "alt" ? "alt" : "normal");
            const prevExp = Math.max(0, Math.floor(Number(bookState.cardExp[cid]) || 0));
            const cardIsEgg = hasCardTag(cid, "egg");
            const beforeHatched = cardIsEgg && Boolean(
              bookState.widgets?.[cid]?.hatched || prevExp >= EGG_HATCH_EXP,
            );
            const beforeInfo = computeCardLevelById(
              cid,
              prevExp,
              cardIsEgg ? { hatched: beforeHatched } : undefined,
            );
            if (!beforeInfo.maxed) {
              const adjacentBonus = spellBuffsBefore.growthExpBonusByCardId[cid] ?? 0;
              const afterInfo = creditCardExperience(bookState, cid, baseGain + adjacentBonus);
              granted.dupExpGain = afterInfo.gain;
              granted.leveledUp = afterInfo.level > beforeInfo.level;
              granted.newLevel = afterInfo.level;
            }
          }
        }
      }
      const spellAfterOwned = new Set(owned);
      const spellAfterAlts = new Set(alts);
      for (const granted of delta.cards || []) {
        spellAfterOwned.add(String(granted.id));
        if (granted.variant === "alt") spellAfterAlts.add(String(granted.id));
      }
      rebindProductionAfterBookMutation(bookState, spellBuffsBefore, {
        now,
        owned,
        alts,
        afterOwned: spellAfterOwned,
        afterAlts: spellAfterAlts,
        basePages: ev.baseSlots,
        walletCoins: coins,
        luck,
      });
      // Moving spells (1039 同行 / 1016 漂流 / 1005 磁力) fill the unified EventProgressBar
      if (["1039", "1016", "1005"].includes(String(input.spellId))) {
        const travelBuffs = evaluateActiveBuffs(bookState, { now, ownedCardIds: owned, altCardIds: alts, walletCoins: coins, luck, basePages: ev.baseSlots });
        advanceEventProgress(bookState, "move_spell", {
          facts: storyFacts({ owned, collectible, alts, paidPacksCount: ctx.paidPacksCount, bookState }),
        }, travelBuffs);
      }
      response = {
        cast: {
          spellId: delta.spellId,
          text: delta.text,
          coins: int(delta.coins),
          cards: delta.cards,
          packs: delta.packs,
          battle: delta.battle || null,
          event: delta.event || null,
          arena: delta.arena || null,
          affix: delta.affix || null,
          signpost: delta.signpost || null,
          clue: delta.clue || null,
          repaired: delta.repaired || null,
        },
        eventGauge: normalizeEventGauge(bookState.eventGauge),
      };
      break;
    }

    case "presets/rename": {
      const presetId = String(input.presetId || bookState.activePresetId || "preset_1");
      const name = String(input.name || "");
      const presets = renameBookPreset(bookState, presetId, name);
      response = { presets, activePresetId: bookState.activePresetId };
      break;
    }

    case "book/bind-cushion": {
      const rawTarget = input.targetCardId ?? input.creatureId ?? null;
      const targetId = rawTarget ? String(rawTarget) : null;
      if (targetId && (!owned.has(targetId) || !hasCardTag(targetId, "creature"))) {
        throw ruleError("INVALID_CUSHION_TARGET", "愿望软垫只能垫在已收录的【生物】卡牌下方", 400);
      }
      const before = evaluateActiveBuffs(bookState, { now, ownedCardIds: owned, altCardIds: alts, walletCoins: coins, luck, basePages: ev.baseSlots });
      const target = targetId && before.pipeline.byCardId.get(targetId);
      if (target && !acceptsDirectBoost(target.mimicCardId || targetId)) {
        throw ruleError("INVALID_CUSHION_TARGET", "这张生物当前无法获得软垫增幅，请换一张。", 400);
      }
      checkpointChargeAccruals(bookState, {
        now,
        buffs: before,
        ownedCardIds: owned,
        altCardIds: alts,
      });
      bookState.cushionTargetId = targetId;
      rememberProducerPeak(bookState, evaluateActiveBuffs(bookState, {
        now, ownedCardIds: owned, altCardIds: alts, walletCoins: coins, luck, basePages: ev.baseSlots,
      }).pipeline);
      response = { cushionTargetId: targetId };
      break;
    }

    case "consumables/use":
    case "widgets/interact": {
      const wRes = interactWithWidget(bookState, input, {
        now,
        random,
        walletCoins: coins,
        luck,
        basePages: ev.baseSlots,
        ownedCardIds: owned,
        altCardIds: alts,
        collection,
        unlockedPacks: bookState.unlockedPacks,
      });
      const wBuffMods = evaluateActiveBuffs(bookState, { now, ownedCardIds: owned, altCardIds: alts, walletCoins: coins, luck, basePages: ev.baseSlots });
      const cardId = String(input.cardId);
      const gross = int(wRes.coinsDelta);
      if (gross > 0) {
        const tax = cardId === "099" ? Math.min(gross, Math.max(0, int(wRes.meta?.taxClaim))) : 0;
        const direct = settleWidgetCoins(bookState, cardId, gross - tax);
        const paidTax = payReturn(bookState, tax);
        if (tax > 0) wRes.meta.paidTax = paidTax;
        const paid = direct + paidTax;
        // Lock in a partially paid rebate once. Never apply a new aura to
        // its remainder or count a production payout as a tax credit.
        const rebate = cardId === "076" || cardId === "089";
        const outstanding = rebate ? gross - direct : tax - paidTax;
        if (outstanding > 0) {
          const entry = bookState.widgets[rebate ? cardId : "089"];
          // 089 may already have retained credit above this preset's claim cap.
          entry.custom.pendingReturn = Math.min(ECONOMY.maxReturn, int(entry.custom.pendingReturn) + outstanding);
        }
        if (paid !== gross) {
          wRes.coinsDelta = paid;
          const extraNote = Object.entries(wRes.freePacks || {})
            .filter(([, n]) => int(n) > 0)
            .map(([pid, n]) => `，另获${findLadderPack(pid)?.name ?? "卡包"}券 ×${int(n)}`)
            .join("");
          const warmedCount = Array.isArray(wRes.meta?.warmedIds) ? wRes.meta.warmedIds.length : 0;
          const warmNote = warmedCount > 0 ? `，已温养奇蛋 ×${warmedCount}` : "";
          const claimCount = Array.isArray(wRes.meta?.claimedIds) ? wRes.meta.claimedIds.length : 0;
          wRes.statusText = cardId === "099"
            ? `佣人熊猫代领完成（${claimCount} 项产出），本轮返奖余款已保留，实际入账 ${paid} 金币${extraNote}${warmNote}`
            : `本轮返奖，余款已保留，实际入账 ${paid} 金币${extraNote}${warmNote}`;
          wRes.rewards = wRes.rewards.filter(r => r.kind !== "coins");
          if (paid) wRes.rewards.push({ kind: "coins", amount: paid, label: `+${paid} 金币` });
        }
        // Old clients must not cash out the same harvest a second time.
        const claimed = cardId === "099" ? wRes.meta?.claimedIds || [] : [cardId];
        for (const id of claimed) {
          // v6 does not write new tax receipts or silver into the old piles.
          if (id === "089" || id === "098") continue;
          const vault = bookState.vaults?.[id];
          if (!vault) continue;
          if (id === "022" && bookState.widgets?.["022"]) {
            const w022 = bookState.widgets["022"];
            const effInt = effectiveShortAccrualIntervalMs("022", bookState, wBuffMods, alts);
            const remMs = Number.isFinite(Number(w022.accrualAt)) ? Math.max(0, Math.min(effInt - 1, now - Number(w022.accrualAt))) : 0;
            const partialFrac = effInt > 0 ? Number((remMs / effInt).toFixed(6)) : 0;
            Object.assign(vault, { banked: partialFrac, stored: 0, anchor: now });
          } else {
            Object.assign(vault, { banked: 0, stored: 0, anchor: now });
          }
        }
      }
      total.coins += int(wRes.coinsDelta);
      total.luck += int(wRes.luckDelta);
      for (const c of wRes.collectionDelta || []) addChange(total.collection, c.cardId, c.variant, int(c.delta));
      for (const [pid, n] of Object.entries(wRes.freePacks || {})) {
        total.freePacks[pid] = (total.freePacks[pid] || 0) + int(n);
      }
      for (const g of wRes.grantedCards || []) {
        total.cards.push(g);
        const gid = String(g.id);
        if (!Array.isArray(bookState.catalogUnlocked)) bookState.catalogUnlocked = [];
        if (!bookState.catalogUnlocked.includes(gid)) bookState.catalogUnlocked.push(gid);
        if (g.variant === "alt") {
          if (!Array.isArray(bookState.catalogAltUnlocked)) bookState.catalogAltUnlocked = [];
          if (!bookState.catalogAltUnlocked.includes(gid)) bookState.catalogAltUnlocked.push(gid);
        }
        if (isConsumableCard(gid) && wRes.meta?.blessedAltCardId !== gid) {
          const cSub = evaluateCardSubAffixMods(bookState.v5Affixes?.[gid], g.variant === "alt" || alts.has(gid));
          onConsumableCardDrawn(bookState, gid, { variant: g.variant, capacityBonus: cSub.capacityBonus });
        }
      }
      if (wRes.statusText) total.text = wRes.statusText;
      if (["005", "012", "072"].includes(String(input.cardId || ""))) {
        bookState.stats = { ...(bookState.stats || {}), cardReforges: int(bookState.stats?.cardReforges) + 1 };
      }
      if (wRes.eventProgressDelta > 0 || int(wRes.coinsDelta) > 0) {
        bookState.stats = {
          ...(bookState.stats || {}),
          widgetActions: Math.max(int(bookState.stats?.widgetActions), int(bookState.stats?.harvests)) + 1,
          widgetCoinsTotal: Math.max(int(bookState.stats?.widgetCoinsTotal), int(bookState.stats?.harvestCoinsTotal)) + Math.max(0, int(wRes.coinsDelta)),
        };
      }
      const leveled = (wRes.expAwards || []).some((e) => e.leveledUp);
      const wStoryFacts = storyFacts({ owned, collectible, alts, paidPacksCount: ctx.paidPacksCount, bookState });
      if (wRes.eventProgressDelta > 0) {
        const progress = advanceEventProgress(
          bookState,
          wRes.meta?.triggerBonusEvent ? "bonus_journey" : "widget_interact",
          {
            amount: wRes.eventProgressDelta,
            now,
            facts: wStoryFacts,
          },
          wBuffMods,
        );
        wRes.eventProgressDelta = progress.delta;
      }
      rememberProducerPeak(bookState, wBuffMods.pipeline);
      const wNewlyUnlocked = refreshPackUnlocks(
        bookState,
        ladderFacts({ owned, catalogById: byId, paidPacksCount: ctx.paidPacksCount, bookState }),
      );
      if (wNewlyUnlocked.length > 0) {
        wRes.meta = { ...(wRes.meta || {}), newlyUnlockedPacks: wNewlyUnlocked };
      }
      if (leveled) {
        advanceEventProgress(
          bookState,
          "card_level_up",
          { facts: wStoryFacts },
          wBuffMods,
        );
      }
      if (cardId === "022" && bookState.tutorial?.step === "harvest") {
        bookState.tutorial = { ...(bookState.tutorial || {}), step: "done", stage: "pack1_voucher" };
      }
      if (cardId === "585" && isOnboardingActive(bookState)) {
        bookState.tutorial = { ...(bookState.tutorial || {}), bubblePlayed: true };
      }
      if (cardId === "051" && isOnboardingActive(bookState)) {
        bookState.tutorial = { ...(bookState.tutorial || {}), comboRefreshed: true };
      }
      if (isOnboardingActive(bookState)) {
        syncOnboardingTutorial(bookState, { ownedCardIds: owned, paidPacksCount: ctx.paidPacksCount });
      }
      checkGmEasterEggUnlocks(bookState, {
        slotOwnedCount: [...owned].filter((id) => /^0\d\d$/.test(id)).length,
        altOwnedCount: alts.size,
        auraLinks: wBuffMods.auraLinks,
        severCap: wBuffMods.severCap,
      });
      response = {
        widget: wRes,
        eventGauge: normalizeEventGauge(bookState.eventGauge),
      };
      break;
    }

    case "map/explore":
    case "events/trigger": {
      const eBuffs = evaluateActiveBuffs(bookState, { now, ownedCardIds: owned, altCardIds: alts, walletCoins: coins, luck, basePages: ev.baseSlots });
      const activeDeck = eBuffs.pipeline.slots.filter((slot) => slot.active).map((slot) => slot.cardId);
      const journeyMods = {
        eventPositiveBias: eBuffs.eventPositiveBias,
        eventRewardMult: eBuffs.eventRewardMult,
        rareStoryWeightMult: eBuffs.rareStoryWeightMult,
        growthExpBonusByCardId: eBuffs.growthExpBonusByCardId,
        eventGaugeThresholdMult: eBuffs.eventGaugeThresholdMult,
        villagerCoinUnits: eBuffs.villagerCoinUnits,
        hasIfTvPreview: eBuffs.hasIfTvPreview,
        hasDarkJade: eBuffs.hasDarkJade,
        hasAlexandrite: eBuffs.hasAlexandrite,
        hasRulerInvite: eBuffs.hasRulerInvite,
        hasTrueSword: eBuffs.hasTrueSword,
        immuneEventNegative: eBuffs.immuneEventNegative,
        hasSignatureBoard: eBuffs.hasSignatureBoard,
        villagerCount: eBuffs.villagerCount,
        hasBlankMap: owned.has("100"),
        hasWanderingRuby: eBuffs.pipeline.slots.some(
          (slot) => slot.active && (slot.mimicCardId ?? slot.cardId) === "076",
        ),
        wanderingRubySlotIdx: activeBehaviorSlotIndex(eBuffs, "076"),
        wanderingRubyMovedCoins: eBuffs.wanderingRubyMovedCoins,
        wanderingRubyStayedCoins: eBuffs.wanderingRubyStayedCoins,
        gmExcludedIds: bookState.gmExcludedIds || [],
      };
      const factsNow = storyFacts({ owned, collectible, alts, paidPacksCount: ctx.paidPacksCount, bookState });
      const journeyCtx = {
        bookState,
        collection,
        owned,
        alts,
        activeDeck,
        coins: Math.max(0, int(coins)),
        mods: journeyMods,
        now,
        random,
        facts: factsNow,
      };
      if (isConsumedMapJourneyEvent(bookState.adventure?.event, bookState)) {
        bookState.adventure.event = null;
      }
      const curTrials = normalizeDesignatedTrialsState(bookState.designatedTrials);
      const trialFactsNow = {
        ...factsNow,
        catalogUnlocked: bookState.catalogUnlocked,
        catalogAltUnlocked: bookState.catalogAltUnlocked,
        catalogStereoUnlocked: bookState.catalogStereoUnlocked,
      };
      if (r === "map/explore") {
        const offer = mapIntroductions(bookState, factsNow).find((row) => row.siteId === input.siteId);
        if (!offer) throw ruleError("MAP_SITE_LOCKED", "地点已开放或尚未达到探索条件。", 409);
        if (bookState.adventure?.event || bookState.adventure?.battle || curTrials.pendingTrialId || bookState.pendingEventPreview)
          throw ruleError("ADVENTURE_BUSY", "请先完成当前旅途、试炼或对决。", 409);
        const started = startJourneyStoryEvent(bookState, { nature: "fortune", eventId: offer.eventId, ctx: journeyCtx });
        started.mapIntroduction = true;
        response = { event: buildJourneyEventView(started, journeyCtx), battle: null };
        break;
      }
      if (input.interactive && curTrials.pendingTrialId) {
        const pendingSpec = getDesignatedTrialSpec(curTrials.pendingTrialId);
        if (pendingSpec) {
          response = {
            journey: {
              kind: "designated_trial",
              nature: "story",
              trialId: pendingSpec.id,
              title: pendingSpec.rumorTitle,
              subtitle: `${pendingSpec.region} · ${pendingSpec.landmarkName}`,
              narration: pendingSpec.storyIntro,
            },
            designatedTrial: buildDesignatedTrialLaunchView(pendingSpec, {
              state: curTrials,
              stage: curTrials.pendingStage,
              facts: trialFactsNow,
              now,
              isFirstEverTrial: curTrials.discovered.length <= 1,
              fromJourney: curTrials.pendingFromJourney,
            }),
            discoveredTrials: buildDiscoveredTrialsMapView(curTrials, { facts: trialFactsNow, now }),
            event: null,
            battle: null,
            eventGauge: normalizeEventGauge(bookState.eventGauge),
          };
          break;
        }
      }
      if (isJourneyEventState(bookState.adventure?.event)) {
        const existingView = buildJourneyEventView(bookState.adventure.event, journeyCtx);
        response = {
          journey: { kind: "interactive_event", nature: bookState.adventure.event.nature, title: existingView?.title || "岛屿奇遇" },
          event: existingView,
          battle: null,
          eventGauge: normalizeEventGauge(bookState.eventGauge),
        };
        break;
      }
      if (bookState.adventure?.event) throw ruleError("ADVENTURE_BUSY", "请先完成当前奇遇。", 409);
      const hadPendingPreview = Boolean(bookState.pendingEventPreview);
      const jRes = triggerJourneyEvent(bookState, {
        facts: factsNow,
        activeDeck,
        collection,
        spellsUsed: bookState.spellsUsed,
        mods: journeyMods,
        tvAction: input.tvAction || "auto",
        interactive: Boolean(input.interactive),
        now,
        random,
      });
      if (["fortune", "twist", "spell_supply"].includes(jRes.kind)) {
        consumeEventRewardBoost(bookState, now);
      }
      // Priority 3 (after Tutorial Duel, Bisky Trial, Main Story chapters, and Rival Meetings):
      // One-Time Secret Island Landmark Trial on ordinary dynamic journeys!
      if (
        input.interactive &&
        jRes.kind === "interactive_event" &&
        !jRes.interactiveStory &&
        !jRes.meetingId &&
        !jRes.eventId &&
        !(typeof input.eventId === "string" && input.eventId) &&
        (!input.tvAction || input.tvAction === "auto" || (input.tvAction === "confirm" && hadPendingPreview))
      ) {
        const factsWithSites = {
          ...trialFactsNow,
          unlockedMapSiteIds: bookState.islandMap?.unlockedSites,
        };
        const nextTrial = findNextDesignatedTrial(curTrials, factsWithSites);
        if (nextTrial) {
          const activated = activateJourneyDesignatedTrial(
            curTrials,
            nextTrial.id,
            int(bookState.stats?.eventsDone),
            now,
            factsWithSites,
          );
          bookState.designatedTrials = activated.state;
          ensureMapFrameUnlockedForTrial(bookState, now);
          response = {
            journey: {
              kind: "designated_trial",
              nature: "story",
              trialId: nextTrial.id,
              title: nextTrial.rumorTitle,
              subtitle: `${nextTrial.region} · ${nextTrial.landmarkName}`,
              narration: nextTrial.storyIntro,
            },
            designatedTrial: buildDesignatedTrialLaunchView(nextTrial, {
              state: activated.state,
              stage: activated.stage,
              facts: factsWithSites,
              now,
              isFirstEverTrial: activated.isFirstEverTrial,
              fromJourney: true,
            }),
            discoveredTrials: buildDiscoveredTrialsMapView(activated.state, { facts: factsWithSites, now }),
            islandMap: buildIslandMapView(bookState.islandMap, {
              ownedCardIds: owned,
              activeDeck,
              facts: factsWithSites,
            }),
            event: null,
            battle: null,
            eventGauge: normalizeEventGauge(bookState.eventGauge),
          };
          break;
        }
      }
      if (jRes.kind === "interactive_event" || jRes.interactiveStory) {
        const started = startJourneyStoryEvent(bookState, {
          nature: jRes.interactiveStory ? "story" : (jRes.nature === "negative" ? "negative" : "fortune"),
          eventId: typeof input.eventId === "string" && input.eventId ? input.eventId : (jRes.eventId || null),
          storyId: jRes.storyId || null,
          meetingId: jRes.meetingId,
          meetingMode: jRes.meetingMode,
          storyCoreReward: jRes.storyCoreReward || null,
          ctx: journeyCtx,
        });
        const evView = buildJourneyEventView(started, journeyCtx);
        response = {
          journey: jRes,
          event: evView,
          battle: null,
          eventGauge: normalizeEventGauge(bookState.eventGauge),
        };
        break;
      }
      if (!["tv_preview", "main_story"].includes(jRes.kind)) {
        if (int(bookState.stats?.eventsDone) >= ECONOMY.protectedJourneys && jRes.coinsDelta > 0) {
          const healing = jRes.grantedCards.some(c => c.id === "263") ? Math.min(25, jRes.coinsDelta) : 0;
          const actual = healing + payReturn(bookState, jRes.coinsDelta - healing);
          if (actual !== jRes.coinsDelta) {
            const hasVillager = eBuffs.pipeline.slots.some((slot) => slot.active && slot.cardId === "263");
            const coinNote = actual === 0
              ? `本轮返奖额度已用完，奇遇金币${hasVillager ? "（含健康村民感恩）" : ""}实收 0 金币（下次付费买包后补充）`
              : `本轮返奖实收 ${actual} 金币（返奖额度已用完${hasVillager ? "，含健康村民感恩" : ""}，下次付费买包后补充）`;
            if (jRes.kind === "duel") {
              const baseDuelText = String(jRes.rewardText || "")
                .replace(/\s*·\s*村民感恩 \+\d+ 金币/u, "")
                .replace(/\s*·\s*隐藏彩蛋：「生病的村民」痊愈为「健康的村民」\+25 金币/u, "")
                .replace(/^签名板套近乎先得 \+\d+ 见面礼，/u, "")
                .trim();
              const parts = [];
              if (baseDuelText) parts.push(baseDuelText);
              if (healing > 0) parts.push("隐藏彩蛋：「生病的村民」痊愈为「健康的村民」+25 金币");
              parts.push(coinNote);
              jRes.rewardText = parts.join(" · ");
            } else {
              const extras = Object.entries(jRes.freePacks).map(([id, n]) =>
                `${findLadderPack(id)?.name ?? "卡包"}券 ×${n}`);
              if (healing > 0) extras.push("隐藏彩蛋：「生病的村民」痊愈为「健康的村民」+25 金币");
              if (jRes.grantedCards.length) extras.push(`卡牌 ×${jRes.grantedCards.length}`);
              if (jRes.luckDelta) extras.push(`奇运积蓄 +${jRes.luckDelta}`);
              jRes.rewardText = [coinNote, ...extras].join(" · ");
            }
            jRes.coinsDelta = actual;
          }
        }
        const ruby = eBuffs.pipeline.byCardId.get("076");
        if (jRes.rubyMoved && ruby?.active && bookState.unlockedPacks.includes("pure_slot")) {
          const award = stampRuby(bookState, ruby.effectiveMult);
          if (award) {
            if (award.voucher) jRes.freePacks.pure_slot = int(jRes.freePacks.pure_slot) + 1;
            jRes.rewardText += ` · 红宝石印记 +${award.added}（${award.stamps}/${ECONOMY.stampsPerVoucher}）`;
            if (award.voucher) jRes.rewardText += " · 指定包券 ×1";
          }
        }
      }
      if (jRes.kind !== "tv_preview" && jRes.storyId !== BISKY_STORY) {
        bookState.stats = {
          ...(bookState.stats || {}),
          eventsDone: int(bookState.stats?.eventsDone) + 1,
        };
      }
      // Prevent negative event penalties from pushing wallet below 0 (anti-softlock!)
      const safeCoinsDelta = jRes.coinsDelta < 0 ? -Math.min(coins, -jRes.coinsDelta) : jRes.coinsDelta;
      jRes.coinsDelta = safeCoinsDelta;
      recordPhotoHarvest(bookState, int(safeCoinsDelta), sctx.photoStudioActive);
      total.coins += int(safeCoinsDelta);
      total.luck += int(jRes.luckDelta);
      for (const [pid, n] of Object.entries(jRes.freePacks || {})) {
        total.freePacks[pid] = (total.freePacks[pid] || 0) + int(n);
      }
      for (const g of jRes.grantedCards || []) {
        addChange(total.collection, g.id, g.variant, 1);
        total.cards.push(g);
        const gid = String(g.id);
        if (!Array.isArray(bookState.catalogUnlocked)) bookState.catalogUnlocked = [];
        if (!bookState.catalogUnlocked.includes(gid)) bookState.catalogUnlocked.push(gid);
        if (isConsumableCard(gid)) onConsumableCardDrawn(bookState, gid);
      }
      if (jRes.kind !== "tv_preview" && jRes.storyId !== BISKY_STORY && bookState.eventGauge) {
        const afterEventCol = applyCollectionDelta(collection, total.collection);
        const afterEvSets = collectionSets(afterEventCol, byId);
        const gauge = journeyGaugeForPhase(
          bookState.eventGauge, bookState.stats.eventsDone, eBuffs.eventGaugeThresholdMult,
        );
        if (bookState.stats.eventsDone >= ECONOMY.journeyCatchUpAfter) gauge.waitingSince = now;
        gauge.nextMainStoryId = findNextMainStory(
          gauge,
          storyFacts({
            owned: afterEvSets.owned,
            collectible: afterEvSets.collectible,
            alts: effectiveAltSet(afterEvSets.alts, bookState),
            paidPacksCount: ctx.paidPacksCount,
            bookState,
          }),
        )?.id ?? null;
        bookState.eventGauge = gauge;
        jRes.gauge = gauge;
      }
      if (jRes.rewardText) total.text = jRes.rewardText;
      response = {
        journey: jRes,
        battle: null,
        eventGauge: normalizeEventGauge(bookState.eventGauge),
      };
      break;
    }

    case "easter-egg/trigger": {
      const eggId = String(input.eggId || "").trim();
      if (!Array.isArray(bookState.discoveredEggs)) bookState.discoveredEggs = [];
      if (!Array.isArray(bookState.catalogUnlocked)) bookState.catalogUnlocked = [];
      const markDiscovered = (id) => {
        if (!bookState.discoveredEggs.includes(id)) {
          bookState.discoveredEggs.push(id);
          return true;
        }
        return false;
      };

      if (eggId === "heal_villager") {
        if (!owned.has("163")) {
          throw ruleError("EASTER_EGG_LOCKED", "尚未拥有「163 生病的村民」", 409);
        }
        if (owned.has("263") || bookState.villagerHealed) {
          throw ruleError("EASTER_EGG_ALREADY_TRIGGERED", "这位村民早已康复如初", 409);
        }
        const purifyCopies = int(collection["1034|normal"]) + int(collection["1034|alt"]);
        const purifyUsed = Math.max(0, int(bookState.spellsUsed?.["1034"]));
        const purifyLeft = Math.max(0, purifyCopies - purifyUsed);
        const requestedCure = String(input.cureId || "").trim();
        let cureId = requestedCure;
        if (!cureId) {
          if (owned.has("084")) cureId = "084";
          else if (owned.has("017")) cureId = "017";
          else if (purifyLeft > 0) cureId = "1034";
        }
        if (cureId === "017") {
          if (!owned.has("017")) throw ruleError("EASTER_EGG_REQUIREMENT", "需要拥有「017 大天使的气息」", 409);
        } else if (cureId === "084") {
          if (!owned.has("084")) throw ruleError("EASTER_EGG_REQUIREMENT", "需要拥有「084 圣骑士的首饰」", 409);
        } else if (cureId === "1034") {
          if (purifyLeft <= 0) throw ruleError("EASTER_EGG_REQUIREMENT", "需要一张可用的「1034 净化」咒语卡", 409);
          bookState.spellsUsed = { ...(bookState.spellsUsed || {}), "1034": purifyUsed + 1 };
          bookState.stats = { ...(bookState.stats || {}), spellsCast: int(bookState.stats?.spellsCast) + 1 };
          defuseCountdown(bookState, total, "「净化」洗去了念弹，生命之音解除。");
        } else {
          throw ruleError("EASTER_EGG_REQUIREMENT", "还缺少能够驱散怪疾的卡牌或咒语", 409);
        }
        bookState.villagerHealed = true;
        markDiscovered("heal_villager");
        addChange(total.collection, "263", "normal", 1);
        total.cards.push({ id: "263", variant: "normal" });
        if (!bookState.catalogUnlocked.includes("263")) bookState.catalogUnlocked.push("263");
        total.coins += 25;
        const cureName = cureId === "017" ? "大天使的气息" : cureId === "084" ? "圣骑士的首饰" : "净化";
        total.text = `隐藏奇遇触发！你以「${cureName}」驱散了怪疾，「163 生病的村民」康复化作「263 健康的村民」，并感恩奉上 25 金币谢礼！`;
        response = {
          egg: {
            eggId,
            cureId,
            grantedCardId: "263",
            coins: 25,
            firstDiscovery: true,
          },
        };
      } else if (eggId === "fuel_model_king") {
        if (!owned.has("091")) {
          throw ruleError("EASTER_EGG_REQUIREMENT", "还找不到需要加注汽油的载具", 409);
        }
        const normGas = Math.max(0, int(collection["14170|normal"]));
        const altGas = Math.max(0, int(collection["14170|alt"]));
        if (normGas + altGas <= 0) {
          throw ruleError("EASTER_EGG_REQUIREMENT", "背包里没有多余的「14170 汽油」", 409);
        }
        if (!bookState.catalogUnlocked.includes("14170")) bookState.catalogUnlocked.push("14170");
        addChange(total.collection, "14170", normGas > 0 ? "normal" : "alt", -1);
        const firstDiscovery = markDiscovered("fuel_model_king");
        const fBuffs = evaluateActiveBuffs(bookState, { now, ownedCardIds: owned, altCardIds: alts, walletCoins: coins, luck, basePages: ev.baseSlots });
        advanceEventProgress(
          bookState,
          "custom",
          {
            amount: 200,
            facts: storyFacts({ owned, collectible, alts, paidPacksCount: ctx.paidPacksCount, bookState }),
          },
          fBuffs,
        );
        total.text = "隐藏奇遇触发！将「14170 汽油」注入「091 模型王」，一比一跑车引擎轰鸣全开，岛屿旅途进度直冲 +200！";
        response = {
          egg: {
            eggId,
            consumedCardId: "14170",
            eventProgressDelta: 200,
            firstDiscovery,
          },
          eventGauge: normalizeEventGauge(bookState.eventGauge),
        };
      } else if (eggId === "complete_blank_map") {
        if (!owned.has("100")) {
          throw ruleError("EASTER_EGG_LOCKED", "尚未拥有「100 空白岛屿地图」", 409);
        }
        if (owned.has("101") || bookState.blankMapCompleted) {
          throw ruleError("EASTER_EGG_ALREADY_TRIGGERED", "这张地图早已绘制完成", 409);
        }
        if (int(bookState.blankMapProgress) < 8) {
          throw ruleError("EASTER_EGG_REQUIREMENT", `羊皮纸上的墨迹尚未描满（${int(bookState.blankMapProgress)} / 8）`, 409);
        }
        bookState.blankMapProgress = 0;
        bookState.blankMapCompleted = true;
        markDiscovered("complete_blank_map");
        addChange(total.collection, "101", "normal", 1);
        total.cards.push({ id: "101", variant: "normal" });
        if (!bookState.catalogUnlocked.includes("101")) bookState.catalogUnlocked.push("101");
        const rewardPack = (bookState.unlockedPacks || []).includes("pure_slot") ? "pure_slot" : "relic";
        total.freePacks[rewardPack] = (total.freePacks[rewardPack] || 0) + 1;
        total.packs.push(rewardPack);
        total.text = "隐藏奇遇完成！走遍八处岛屿后，空白羊皮纸终于绘成「101 详细岛屿地图」，并附赠 1 张免费卡包券！";
        response = {
          egg: {
            eggId,
            grantedCardId: "101",
            rewardPack,
            firstDiscovery: true,
          },
        };
      } else if (eggId === "pond_companion") {
        if (!owned.has("1217") || !owned.has("008")) {
          throw ruleError("EASTER_EGG_REQUIREMENT", "需要同时拥有「1217 加路加打」与「008 不可思议之池」", 409);
        }
        const firstDiscovery = markDiscovered("pond_companion");
        const bonusCoins = firstDiscovery ? 15 : 0;
        if (bonusCoins > 0) total.coins += bonusCoins;
        total.text = firstDiscovery
          ? "隐藏奇遇触发！「1217 加路加打」跃入「008 不可思议之池」激起银色水花！持有加路加打时，捕捞收入 ×1.25，并获发现礼 +15 金币！"
          : "「1217 加路加打」在「008 不可思议之池」里悠然游弋，每次捕捞持续享受 ×1.25 金币加成。";
        response = {
          egg: { eggId, coins: bonusCoins, firstDiscovery },
        };
      } else if (eggId === "guard_duty") {
        if (!owned.has("unnumbered-gold-dust-girl-guard") || !owned.has("046")) {
          throw ruleError("EASTER_EGG_REQUIREMENT", "需要同时拥有「金粉少女护卫」与「046 金粉少女」", 409);
        }
        const firstDiscovery = markDiscovered("guard_duty");
        const bonusCoins = firstDiscovery ? 15 : 0;
        if (bonusCoins > 0) total.coins += bonusCoins;
        total.text = firstDiscovery
          ? "隐藏奇遇触发！护卫已就位守护「046 金粉少女」，持有护卫时，擦金星收入 ×1.2，并获发现礼 +15 金币！"
          : "护卫正尽职守候在「046 金粉少女」身旁，每次擦金星持续享受 ×1.2 金币加成。";
        response = {
          egg: { eggId, coins: bonusCoins, firstDiscovery },
        };
      } else if (eggId === "stone_decoy") {
        if (!owned.has("21449") || !owned.has("1008")) {
          throw ruleError("EASTER_EGG_REQUIREMENT", "需要同时拥有「21449 石头」与「1008 交换」", 409);
        }
        const firstDiscovery = markDiscovered("stone_decoy");
        const bonusCoins = firstDiscovery ? 10 : 0;
        if (bonusCoins > 0) total.coins += bonusCoins;
        total.text = firstDiscovery
          ? "隐藏奇遇触发！持有「21449 石头」即可在每场对决诱骗偷牌者一次，令对手愣住 1 回合。集齐石头和「1008 交换」，首次发现 +10 金币！"
          : "「21449 石头」正稳稳躺在口袋最外层，随时准备在对决里给偷牌客一个惊喜。";
        response = {
          egg: { eggId, coins: bonusCoins, firstDiscovery },
        };
      } else {
        throw ruleError("EASTER_EGG_INVALID", "未知的隐藏奇遇", 400);
      }
      break;
    }

    case "gm/toy": {
      const gmId = String(input.cardId || "");
      const gmSpec = GM_EASTER_EGG_SPECS[gmId];
      if (!gmSpec || !(bookState.gmUnlocked || []).includes(gmId)) {
        throw ruleError("GM_LOCKED", "该 GM 暗域彩蛋尚未解锁", 403);
      }
      if (gmId === "-000") {
        const beforeGauge = normalizeEventGauge(bookState.eventGauge);
        const alreadyPrimed = beforeGauge.ready && beforeGauge.current >= beforeGauge.max && beforeGauge.spotlightActive;
        if (alreadyPrimed) {
          changed = false;
          total.text = "秩序已在生效：岛屿旅途事件进度已经蓄满。";
        } else {
          primeEventSpotlight(bookState);
          total.text = "秩序发动：岛屿旅途事件进度瞬间蓄满！";
        }
      } else if (gmId === "-003") {
        if (!Array.isArray(bookState.gmExcludedIds)) bookState.gmExcludedIds = [];
        const excluded = new Set(bookState.gmExcludedIds.map(String));
        const rawTarget = String(input.targetId || "").trim();
        const target = rawTarget ? GM_EXCLUDABLE_TARGETS.get(rawTarget) : null;
        if (rawTarget && !target) {
          throw ruleError("GM_TARGET_INVALID", "排除只能作用于真实的岛屿对手", 400);
        }
        if (target) {
          const remove = input.remove === true || input.enabled === false;
          if (remove) {
            if (!excluded.has(target)) {
              changed = false;
              total.text = `排除未变更：「${target}」本来就不在黑名单。`;
            } else {
              bookState.gmExcludedIds = bookState.gmExcludedIds.filter((id) => String(id) !== target);
              total.text = `排除撤销：「${target}」已恢复至遭遇名单。`;
            }
          } else if (excluded.has(target)) {
            changed = false;
            total.text = `排除未变更：「${target}」已经在黑名单。`;
          } else {
            bookState.gmExcludedIds.push(target);
            total.text = `排除发动：已将「${target}」移出随机遭遇名单。`;
          }
        } else {
          // The card-book button has no target picker. Pick one real, currently
          // valid opponent instead of writing the old dead `neg_tax_audit` key.
          const candidates = gmExclusionCandidates(bookState, excluded);
          if (candidates.length === 0) {
            changed = false;
            total.text = "排除未变更：所有可遇对手都已在黑名单。";
          } else {
            const roll = Math.max(0, Math.min(0.999999, Number(random()) || 0));
            const picked = candidates[Math.floor(roll * candidates.length)];
            bookState.gmExcludedIds.push(picked);
            total.text = `排除发动：已将「${picked}」移出随机遭遇名单。`;
          }
        }
      } else {
        // -002/-001 are UI shortcuts into existing read-only/affix entries;
        // they do not have a separate state mutation or direct toy endpoint.
        throw ruleError("GM_TOY_UNAVAILABLE", `「${gmSpec.name}」请从 GM 卡档案进入现有快捷入口，不能直接发动规则`, 409);
      }
      response = {
        gmUnlocked: bookState.gmUnlocked,
        gmExcludedIds: Array.isArray(bookState.gmExcludedIds) ? bookState.gmExcludedIds : [],
        eventGauge: normalizeEventGauge(bookState.eventGauge),
      };
      break;
    }

    case "battle/preset": {
      const rawPid = input.presetId ?? null;
      const pendingBattle = bookState.adventure?.battle || null;
      if (rawPid === null && !pendingBattle) {
        delete bookState.duelPresetId;
        response = { battle: null, duelPresetId: null };
        break;
      }
      const pid = String(rawPid || "");
      if (!BOOK_PRESET_IDS.includes(pid)) {
        throw ruleError("INVALID_PRESET", "无效的 Book! 配置页", 400);
      }
      if (pendingBattle) {
        if (pendingBattle.rhythm || pendingBattle.tutorial || pendingBattle.turn > 1 || (pendingBattle.flags?.castsThisTurn || 0) > 0) {
          throw ruleError("DUEL_PRESET_LOCKED", "对决已开始出牌，无法更换出战页", 409);
        }
        pendingBattle.duelPresetId = pid;
        bookState.duelPresetId = pid;
        const freshDuelCtx = duelSpellContext({
          bookState,
          collection,
          catalog,
          catalogById: byId,
          coins,
          owned,
          alts,
          ev,
          random,
          now,
          presetId: pid,
        });
        refreshOpeningBattleForDuelCtx(pendingBattle, bookState, freshDuelCtx);
        response = {
          battle: battleView(pendingBattle, freshDuelCtx),
          duelPresetId: pid,
        };
      } else {
        bookState.duelPresetId = pid;
        response = { battle: null, duelPresetId: pid };
      }
      break;
    }

    case "battle/action": {
      // A spell can find a real rival before the practice arena opens.
      // The live judge checks the pending battle, rival, turn and id. This
      // must not unlock training, invitation rewards or arena progression.
      if (input.kind === "rhythm_start" && input.rule !== "nen-v2" && !bookState.adventure?.battle?.rhythm && !arenaOpen(bookState))
        throw ruleError("ARENA_LOCKED", "请先完成比斯吉的试炼。", 409);
      const duelSctx = duelSpellContext({ bookState, collection, catalog, catalogById: byId, coins, owned, alts, ev, random, now });
      const res = battleAction(bookState, {
        kind: input.kind,
        battleId: input.battleId,
        turn: input.turn,
        rule: input.rule,
        taps: input.taps,
        choice: input.choice,
        spellId: input.spellId,
        targetPouchIndex: input.kind === "rhythm_use" || typeof input.targetPouchIndex === "number"
          ? input.targetPouchIndex : null,
      }, duelSctx);
      mergeInto(total, res.delta);
      if (res.delta?.accompanyBonus > 0) {
        const bBuffs = evaluateActiveBuffs(bookState, { now, ownedCardIds: owned, altCardIds: alts, walletCoins: coins, luck, basePages: ev.baseSlots });
        advanceEventProgress(
          bookState,
          "custom",
          {
            amount: int(res.delta.accompanyBonus),
            facts: storyFacts({ owned, collectible, alts, paidPacksCount: ctx.paidPacksCount, bookState }),
          },
          bBuffs,
        );
      }
      if (res.outcome?.result === "win") {
        const profile = bookState.nenArena.profile;
        const defeated = opponentAlias[res.outcome.npcId] || res.outcome.npcId;
        const medal = bossMedals(profile).find((item) => item.id === defeated && !item.earned);
        if (medal && profile.known?.includes(defeated)) {
          profile.duelMedals = [...(profile.duelMedals || []), defeated];
          res.outcome.medal = medal.label;
        }
        const battleWinRelicDelta = relicsOnBattleWin(bookState, duelSctx);
        mergeInto(total, battleWinRelicDelta);
        let battleBonusCoins = Math.max(0, int(battleWinRelicDelta?.coins));
        let battleBonusText = String(battleWinRelicDelta?.text || "").trim();
        if (activeSlots(duelSctx.duelEv || ev).some((slot) => slot.cardId === "089")) {
          total.coins += ECONOMY.taxWin;
          total.text += ` 护手胜利奖励 +${ECONOMY.taxWin} 金币`;
          battleBonusCoins += ECONOMY.taxWin;
          battleBonusText = [battleBonusText, `护手胜利奖励 +${ECONOMY.taxWin} 金币`].filter(Boolean).join(" ");
        }
        // Wallet accounting already lives in `total`; mirror the one-time extras in
        // the outcome card so the result panel cannot lag behind the actual payout.
        if (battleBonusCoins > 0) {
          res.outcome.coins = Math.max(0, int(res.outcome.coins)) + battleBonusCoins;
          if (battleBonusText) res.outcome.text = [res.outcome.text, battleBonusText].filter(Boolean).join(" ");
        }
      }
      recordPhotoHarvest(bookState, int(total.coins), sctx.photoStudioActive);
      if (res.outcome?.revengeUsed) consumeRevenge(bookState);
      if (res.ended && Array.isArray(bookState.activeOverlays) && bookState.activeOverlays.length > 0) {
        bookState.activeOverlays = bookState.activeOverlays
          .map((ov) => (ov.kind === "muscle_duel_boost" ? { ...ov, chargesLeft: (Number(ov.chargesLeft) || 1) - 1 } : ov))
          .filter((ov) => ov.chargesLeft === undefined || ov.chargesLeft > 0);
      }
      let seriesCompletionRewards = [];
      if (res.ended && Array.isArray(res.outcome?.cards) && res.outcome.cards.length > 0) {
        if (!Array.isArray(bookState.catalogUnlocked)) bookState.catalogUnlocked = [];
        if (!Array.isArray(bookState.catalogAltUnlocked)) bookState.catalogAltUnlocked = [];
        const drawnIds = [];
        for (const c of res.outcome.cards) {
          const cid = String(c.id);
          drawnIds.push(cid);
          if (!bookState.catalogUnlocked.includes(cid)) bookState.catalogUnlocked.push(cid);
          if (c.variant === "alt" && !bookState.catalogAltUnlocked.includes(cid)) {
            bookState.catalogAltUnlocked.push(cid);
          }
        }
        const afterDuelCol = applyCollectionDelta(collection, total.collection);
        const afterDuelSets = collectionSets(afterDuelCol, byId);
        seriesCompletionRewards = grantSeriesRewards({
          bookState,
          byId,
          drawnCardIds: drawnIds,
          after: {
            owned: afterDuelSets.owned,
            alts: effectiveAltSet(afterDuelSets.alts, bookState),
          },
          collectionDelta: total.collection,
          random,
        });
      }
      response = {
        battle: res.battle,
        log: res.log,
        ended: res.ended,
        outcome: res.outcome || null,
        ...(seriesCompletionRewards.length > 0 ? { seriesCompletionRewards } : {}),
        eventGauge: normalizeEventGauge(bookState.eventGauge),
      };
      break;
    }

    case "event/choose": {
      if (isJourneyEventState(bookState.adventure?.event)) {
        const evNature = bookState.adventure.event.nature;
        const evIdBefore = bookState.adventure.event.id;
        const intro = bookState.adventure.event.storyId === BISKY_STORY || bookState.adventure.event.mapIntroduction === true;
        const cBuffs = evaluateActiveBuffs(bookState, { now, ownedCardIds: owned, altCardIds: alts, walletCoins: coins, luck, basePages: ev.baseSlots });
        const activeDeck = cBuffs.pipeline.slots.filter((slot) => slot.active).map((slot) => slot.cardId);
        const cMods = {
          eventPositiveBias: cBuffs.eventPositiveBias,
          eventRewardMult: cBuffs.eventRewardMult,
          rareStoryWeightMult: cBuffs.rareStoryWeightMult,
          growthExpBonusByCardId: cBuffs.growthExpBonusByCardId,
          eventGaugeThresholdMult: cBuffs.eventGaugeThresholdMult,
          villagerCoinUnits: cBuffs.villagerCoinUnits,
          hasIfTvPreview: cBuffs.hasIfTvPreview,
          hasDarkJade: cBuffs.hasDarkJade,
          hasAlexandrite: cBuffs.hasAlexandrite,
          hasRulerInvite: cBuffs.hasRulerInvite,
          hasTrueSword: cBuffs.hasTrueSword,
          immuneEventNegative: cBuffs.immuneEventNegative,
          hasSignatureBoard: cBuffs.hasSignatureBoard,
          villagerCount: cBuffs.villagerCount,
          hasBlankMap: owned.has("100"),
          hasWanderingRuby: cBuffs.pipeline.slots.some(
            (slot) => slot.active && (slot.mimicCardId ?? slot.cardId) === "076",
          ),
          wanderingRubySlotIdx: activeBehaviorSlotIndex(cBuffs, "076"),
          wanderingRubyMovedCoins: cBuffs.wanderingRubyMovedCoins,
          wanderingRubyStayedCoins: cBuffs.wanderingRubyStayedCoins,
          gmExcludedIds: bookState.gmExcludedIds || [],
        };
        const factsNow = storyFacts({ owned, collectible, alts, paidPacksCount: ctx.paidPacksCount, bookState });
        const res = resolveJourneyEventChoice(
          bookState,
          {
            choiceId: input.choiceId,
            targetCardId: input.targetCardId ?? null,
            minigameInput:
              input.pressure != null || input.popped != null || input.bubbleColor != null
                ? {
                    pressure: input.pressure,
                    popped: input.popped,
                    bubbleColor: input.bubbleColor,
                  }
                : null,
          },
          {
            bookState,
            collection,
            owned,
            alts,
            activeDeck,
            coins: Math.max(0, int(coins)),
            mods: cMods,
            now,
            random,
            facts: factsNow,
          },
        );
        const d = res.outcome.delta;
        if (intro && res.ended && bookState.eventGauge) {
          bookState.eventGauge.nextMainStoryId = findNextMainStory(bookState.eventGauge,
            { ...factsNow, unlockedMapSiteIds: bookState.islandMap.unlockedSites })?.id ?? null;
          d.adventureEvents = [];
        }
        if (evNature !== "story" && int(bookState.stats?.eventsDone) >= ECONOMY.protectedJourneys && d.coins > 0) {
          d.coins = payReturn(bookState, d.coins);
        }
        // The free introductory story does not advance the paid journey
        // economy, consume a departure, or trigger payouts a second time.
        if (res.ended && !intro) {
          consumeEventRewardBoost(bookState, now);
          const passiveRes = {
            kind: "fortune",
            title: "",
            narration: "",
            rewardText: "",
            coinsDelta: 0,
            luckDelta: 0,
            freePacks: {},
            grantedCards: [],
            gate: { allowed: true, tierBlocked: 0, battleSpellsCount: 0, reason: null },
            gauge: normalizeEventGauge(bookState.eventGauge),
          };
          applyPostEventPassives(bookState, passiveRes, { ...cMods, activeDeck }, owned);
          if (passiveRes.coinsDelta > 0) {
            const healing = passiveRes.grantedCards.some((c) => c.id === "263") ? Math.min(25, passiveRes.coinsDelta) : 0;
            const paidPassive = evNature !== "story" && int(bookState.stats?.eventsDone) >= ECONOMY.protectedJourneys
              ? healing + payReturn(bookState, passiveRes.coinsDelta - healing)
              : passiveRes.coinsDelta;
            d.coins += paidPassive;
            if (paidPassive > 0) {
              res.outcome.highlights.push({
                kind: "buff",
                cardId: passiveRes.grantedCards.some((c) => c.id === "263") ? "263" : activeDeck.includes("263") ? "263" : undefined,
                label: healing > 0 ? `隐藏彩蛋：生病的村民痊愈 +${paidPassive} 金币` : `村民感恩 +${paidPassive} 金币`,
                accent: "leaf",
              });
            }
          }
          for (const g of passiveRes.grantedCards) {
            d.collection.push({ cardId: g.id, variant: g.variant, delta: 1 });
            d.cards.push(g);
            if (!Array.isArray(bookState.catalogUnlocked)) bookState.catalogUnlocked = [];
            if (!bookState.catalogUnlocked.includes(g.id)) bookState.catalogUnlocked.push(g.id);
            if (g.id === "101") {
              res.outcome.highlights.push({
                kind: "unlock",
                cardId: "101",
                label: "隐藏彩蛋：空白地图绘满蜕变为「详细岛屿地图」",
                accent: "sun",
              });
            }
          }
          for (const [pid, n] of Object.entries(passiveRes.freePacks)) {
            if (n > 0) {
              d.freePacks[pid] = (d.freePacks[pid] || 0) + int(n);
              for (let i = 0; i < int(n); i += 1) d.packs.push(pid);
            }
          }
          const ruby = cBuffs.pipeline.byCardId.get("076");
          if (evNature !== "story" && passiveRes.rubyMoved && ruby?.active && (bookState.unlockedPacks || []).includes("pure_slot")) {
            const award = stampRuby(bookState, ruby.effectiveMult);
            if (award) {
              if (award.voucher) {
                d.freePacks.pure_slot = (d.freePacks.pure_slot || 0) + 1;
                d.packs.push("pure_slot");
              }
              res.outcome.highlights.push({
                kind: "buff",
                cardId: "076",
                label: award.voucher
                  ? `红宝石印记满格 · 赠指定包券 ×1`
                  : `红宝石印记 +${award.added}（${award.stamps}/${ECONOMY.stampsPerVoucher}）`,
                accent: "coral",
              });
            }
          }
          bookState.stats = {
            ...(bookState.stats || {}),
            eventsDone: int(bookState.stats?.eventsDone) + 1,
          };
          const afterCol = applyCollectionDelta(collection, d.collection);
          const afterSets = collectionSets(afterCol, byId);
          if (evIdBefore === ONBOARDING_BUBBLE_EVENT_ID) {
            bookState.tutorial = { ...(bookState.tutorial || {}), bubbleEventDone: true };
            syncOnboardingTutorial(bookState, { ownedCardIds: afterSets.owned, paidPacksCount: ctx.paidPacksCount });
          } else if (evIdBefore === ONBOARDING_AFFIX_EVENT_ID || isOnboardingActive(bookState)) {
            bookState.tutorial = { ...(bookState.tutorial || {}), affixEventDone: true };
            syncOnboardingTutorial(bookState, { ownedCardIds: afterSets.owned, paidPacksCount: ctx.paidPacksCount });
          }
          const gauge = journeyGaugeForPhase(
            bookState.eventGauge,
            bookState.stats.eventsDone,
            cBuffs.eventGaugeThresholdMult,
            { firstJourneyShort: isOnboardingFirstJourney(bookState) },
          );
          if (bookState.stats.eventsDone >= ECONOMY.journeyCatchUpAfter) gauge.waitingSince = now;
          gauge.nextMainStoryId = findNextMainStory(
            gauge,
            storyFacts({
              owned: afterSets.owned,
              collectible: afterSets.collectible,
              alts: effectiveAltSet(afterSets.alts, bookState),
              paidPacksCount: ctx.paidPacksCount,
              bookState,
            }),
          )?.id ?? null;
          bookState.eventGauge = gauge;
        }
        mergeInto(total, d);
        recordPhotoHarvest(bookState, int(d.coins), sctx.photoStudioActive);
        response = {
          event: res.event,
          battle: null,
          outcome: res.outcome,
          ended: res.ended,
          eventGauge: normalizeEventGauge(bookState.eventGauge),
        };
        break;
      }
      const res = chooseEvent(bookState, { choiceId: input.choiceId }, sctx);
      mergeInto(total, res.outcome?.delta);
      recordPhotoHarvest(bookState, int(res.outcome.delta.coins), sctx.photoStudioActive);
      response = {
        event: res.event,
        battle: null,
        outcome: res.outcome,
        ended: res.ended,
      };
      break;
    }

    case "relics/salvage": {
      const card = byId.get(String(input.cardId || ""));
      const delta = salvageDuplicates(bookState, {
        cardId: input.cardId, variant: input.variant, count: input.count, rank: card?.rank,
      }, sctx);
      mergeInto(total, delta);
      response = { salvage: { grams: delta.grams, goldDust: delta.goldDust, burst: delta.burst || null } };
      break;
    }

    case "adventure/ack": {
      const kind = String(input.kind || "");
      if (kind === "unlock") {
        const pid = String(input.packId || "");
        bookState.pendingUnlocks = (bookState.pendingUnlocks || []).filter((id) => id !== pid);
      } else if (kind === "tutorial") {
        bookState.tutorial = { step: "done" };
      } else if (kind === "card-adjustments") {
        changed = acknowledgeCardAdjustmentNotices(bookState.cardAdjustmentNotices, input.releaseIds, owned);
      } else if (kind === "ruler-summon") {
        const gauge = normalizeEventGauge(bookState.eventGauge);
        if (!gauge.completedMainStoryIds.includes("story_limeiro_quiz")) {
          gauge.completedMainStoryIds.push("story_limeiro_quiz");
          bookState.eventGauge = gauge;
        } else {
          changed = false;
        }
      } else if (kind === "accompany-guide") {
        const adventure = ensureAccompanyGuideState(bookState);
        if (adventure.accompanyGuidePending) delete adventure.accompanyGuidePending;
        else changed = false;
      } else {
        throw ruleError("ACK_INVALID", "Unknown acknowledgement", 400);
      }
      response = {};
      break;
    }

    case "trade/visit":
    case "trade/buy":
    case "trade/use": {
      const buffs = evaluateActiveBuffs(bookState, {
        now, ownedCardIds: owned, altCardIds: alts, walletCoins: coins, luck, basePages: ev.baseSlots,
      });
      const result = tradeAction(r, input, {
        bookState, catalog, now, random, buffs, coins, severed: activeSeverBoard(bookState, ev, buffs).cards,
      });
      changed = result.changed;
      total.coins -= result.cost || 0;
      response = { itemId: result.itemId || null };
      if (result.card) {
        const { id, variant } = result.card;
        cardRewards({ bookState, byId, owned, alts, random, buffs })([result.card]);
        rebindProductionAfterBookMutation(bookState, buffs, {
          now,
          owned,
          alts,
          afterOwned: new Set([...owned, String(id)]),
          afterAlts: new Set([...alts, ...(variant === "alt" ? [String(id)] : [])]),
          basePages: ev.baseSlots,
          walletCoins: coins,
          luck,
        });
        addChange(total.collection, id, variant, 1);
        total.cards.push(result.card);
        response.seriesCompletionRewards = grantSeriesRewards({
          bookState, byId, drawnCardIds: [id], after: { owned, alts }, collectionDelta: total.collection, random,
        });
      }
      break;
    }

    case "arena/accept": {
      if (!arenaOpen(bookState)) throw ruleError("ARENA_LOCKED", "请先在地图上解锁岩石荒地战斗场。", 409);
      const state = bookState.nenArena;
      const bounty = input.bountyId && pendingAntokibaBounty(bookState, input.npcId);
      if (input.bountyId && (!bounty || bounty.id !== input.bountyId))
        throw ruleError("ARENA_NO_INVITE", "该悬赏尚未开放或已经领取。", 409);
      const ticket = bounty ? { id: bounty.encounterId, mode: bounty.mode }
        : state.duels.find((d) => realNpc(d.id) === input.npcId);
      if (!ticket || (!bounty && !state.profile.known?.includes(ticket.id)))
        throw ruleError("ARENA_NO_INVITE", "这封战书已经使用，或还没有收到。", 409);
      if (bookState.adventure.battle || bookState.adventure.event)
        throw ruleError("ADVENTURE_BUSY", "先结束当前对决或处理旅途中的约定。", 409);
      const gate = evaluateDuelGate({ firstSpellPackOpened: bookState.firstSpellPackOpened, collection, spellsUsed: bookState.spellsUsed });
      if (!gate.allowed) throw ruleError("ARENA_NEED_SPELL", gate.reason, 409);
      const duel = duelSpellContext({ bookState, collection, catalog, catalogById: byId, coins, owned, alts, ev, random, now });
      const battle = ticket.id === "collector"
        ? createFirstSpellTutorialDuel({ ownedCardIds: owned, now, random })
        : startBattle(bookState, { npcId: realNpc(ticket.id), mode: ticket.mode }, duel);
      battle.fromArena = true;
      if (bounty) rememberMeeting(bookState, ticket.id);
      if (ticket.advantage) {
        battle.ambushStun = 1;
        battle.npc.stunned = Math.max(1, int(battle.npc.stunned));
        if (Array.isArray(battle.pouch?.cards) && battle.pouch.cards.length > 0) {
          battle.pouch.cards[0].revealed = true;
        }
      }
      bookState.adventure.battle = battle;
      state.duels = state.duels.filter((d) => d.id !== ticket.id);
      response = { battle: battleView(battle, duel) };
      break;
    }

    case "arena/settings":
    case "arena/start":
    case "arena/turn": {
      response = arenaAction(bookState, r, input, { now, random, owned });
      changed = !response.repeated;
      break;
    }

    case "map/rps-start":
    case "map/minigame-start": {
      const siteId = r === "map/rps-start" ? "antokiba_rps" : String(input.siteId || "");
      if (siteId !== "antokiba_rps" && !isGenericMinigameSiteId(siteId)) {
        throw ruleError("MAP_SITE_INVALID", "未找到该常驻小游戏地点", 400);
      }
      const mBuffs = evaluateActiveBuffs(bookState, {
        now, altCardIds: alts, ownedCardIds: owned, walletCoins: coins,
      });
      const mActiveDeck = mBuffs.pipeline.slots.filter((slot) => slot.active).map((slot) => slot.cardId);
      const mFactsBase = storyFacts({ owned, collectible, alts, paidPacksCount: ctx.paidPacksCount, bookState });
      const mFacts = {
        ...mFactsBase,
        catalogUnlocked: bookState.catalogUnlocked,
        catalogAltUnlocked: bookState.catalogAltUnlocked,
        catalogStereoUnlocked: bookState.catalogStereoUnlocked,
      };
      const started = siteId === "antokiba_rps"
        ? startAntokibaRpsMatch(bookState.islandMap, now, input, coins, { stage: input.stage, facts: mFacts })
        : startMapMinigameMatch(bookState.islandMap, siteId, {
            now,
            random,
            retry: input,
            coins,
            stage: input.stage,
            facts: mFacts,
            hasRulerInvite: Boolean(mBuffs.hasRulerInvite),
          });
      bookState.islandMap = started.state;
      if (siteId === "limeiro_quiz") {
        const gauge = normalizeEventGauge(bookState.eventGauge);
        if (!gauge.completedMainStoryIds.includes("story_limeiro_quiz")) {
          gauge.completedMainStoryIds.push("story_limeiro_quiz");
          bookState.eventGauge = gauge;
        }
      }
      total.coins -= started.cost;
      response = {
        siteId,
        match: started.match,
        islandMap: buildIslandMapView(bookState.islandMap, {
          ownedCardIds: owned,
          activeDeck: mActiveDeck,
          facts: mFacts,
        }),
      };
      break;
    }

    case "map/rps-play":
    case "map/minigame-play": {
      const rpsRoute = r === "map/rps-play";
      const siteId = rpsRoute ? "antokiba_rps" : String(input.siteId || "");
      const choice = String((rpsRoute ? input.hand : input.choice) || "");
      const pBuffs = evaluateActiveBuffs(bookState, {
        now, altCardIds: alts, ownedCardIds: owned, walletCoins: coins,
      });
      const pActiveDeck = pBuffs.pipeline.slots.filter((slot) => slot.active).map((slot) => slot.cardId);
      const pFactsBase = storyFacts({ owned, collectible, alts, paidPacksCount: ctx.paidPacksCount, bookState });
      const pFacts = {
        ...pFactsBase,
        catalogUnlocked: bookState.catalogUnlocked,
        catalogAltUnlocked: bookState.catalogAltUnlocked,
        catalogStereoUnlocked: bookState.catalogStereoUnlocked,
      };
      let played;
      if (siteId === "antokiba_rps") {
        if (choice !== "rock" && choice !== "scissors" && choice !== "paper") {
          throw ruleError("RPS_INVALID_HAND", "请选择石头、剪刀或布", 400);
        }
        const hasGoldenScales = owned.has("011") && pActiveDeck.includes("011");
        played = playAntokibaRpsRound(bookState.islandMap, choice, {
          now,
          random,
          hasGoldenScales,
          facts: pFacts,
        });
        response = {
          roundResult: played.roundResult,
          ...(rpsRoute
            ? { tournamentEnded: played.tournamentEnded, wonTournament: played.wonTournament }
            : { ended: played.tournamentEnded, won: played.wonTournament }),
        };
      } else {
        if (!isGenericMinigameSiteId(siteId)) throw ruleError("MAP_SITE_INVALID", "未找到该常驻小游戏地点", 400);
        const ownedAltIds = new Set([...alts, ...(bookState.catalogAltUnlocked || []).map(String)]);
        try {
          played = playMapMinigameStep(bookState.islandMap, siteId, choice, {
            now,
            random,
            ownedAltIds,
            facts: pFacts,
          });
        } catch (err) {
          if (isRuleError(err)) throw err;
          throw ruleError("MAP_CHOICE_INVALID", err?.message || "无效的选择", 400);
        }
        response = { roundLog: played.roundLog, ended: played.ended, won: played.won };
      }
      bookState.islandMap = played.state;
      if (played.reward) {
        const bonus = siteId === "dorias_casino"
          ? evaluateActiveBuffs(bookState, { now, ownedCardIds: owned, altCardIds: alts, basePages: ev.baseSlots }).growthExpBonusByCardId["025"]
          : 0;
        applyMapMinigameReward(bookState, total, byId, played.reward, getMapSiteSpec(siteId), bonus);
      }
      const postFacts = {
        ...pFacts,
        catalogUnlocked: bookState.catalogUnlocked,
        catalogAltUnlocked: bookState.catalogAltUnlocked,
        catalogStereoUnlocked: bookState.catalogStereoUnlocked,
      };
      response = {
        ...response,
        siteId,
        match: played.match,
        reward: played.reward,
        islandMap: buildIslandMapView(bookState.islandMap, {
          ownedCardIds: owned,
          activeDeck: pActiveDeck,
          facts: postFacts,
        }),
      };
      break;
    }

    case "trials/start": {
      const trialId = String(input.trialId || "");
      const factsNow = storyFacts({ owned, collectible, alts, paidPacksCount: ctx.paidPacksCount, bookState });
      const trialFacts = {
        ...factsNow,
        catalogUnlocked: bookState.catalogUnlocked,
        catalogAltUnlocked: bookState.catalogAltUnlocked,
        catalogStereoUnlocked: bookState.catalogStereoUnlocked,
      };
      const started = startMapDesignatedTrialAttempt(bookState.designatedTrials, trialId, input.stage, {
        now,
        coins,
        retry: input,
        facts: trialFacts,
      });
      bookState.designatedTrials = started.state;
      if (started.cost > 0) total.coins -= started.cost;
      response = {
        trialId: started.trial.id,
        stage: started.stage,
        cost: started.cost,
        designatedTrial: buildDesignatedTrialLaunchView(started.trial, {
          state: started.state,
          stage: started.stage,
          facts: trialFacts,
          now,
          isFirstEverTrial: false,
          fromJourney: Boolean(started.state.activeAttempt?.fromJourney),
        }),
        discoveredTrials: buildDiscoveredTrialsMapView(started.state, { facts: trialFacts, now }),
      };
      break;
    }

    case "trials/resolve": {
      const trialId = String(input.trialId || "");
      const outcome = String(input.outcome || "");
      const spec = getDesignatedTrialSpec(trialId);
      if (!spec) throw ruleError("TRIAL_UNKNOWN", "未找到该秘境试炼。", 400);
      if (outcome !== "win" && outcome !== "fail" && outcome !== "postpone") {
        throw ruleError("TRIAL_OUTCOME_INVALID", "无效的试炼结算状态。", 400);
      }
      const tState = normalizeDesignatedTrialsState(bookState.designatedTrials);
      if (!tState.discovered.includes(spec.id)) {
        throw ruleError("TRIAL_LOCKED", "请先在岛屿旅途中发现这处秘境。", 409);
      }

      const factsBefore = storyFacts({ owned, collectible, alts, paidPacksCount: ctx.paidPacksCount, bookState });
      const trialFactsBefore = {
        ...factsBefore,
        catalogUnlocked: bookState.catalogUnlocked,
        catalogAltUnlocked: bookState.catalogAltUnlocked,
        catalogStereoUnlocked: bookState.catalogStereoUnlocked,
      };
      const matchingAttempt = tState.activeAttempt && tState.activeAttempt.trialId === spec.id ? tState.activeAttempt : null;
      const fromJourney = Boolean(
        matchingAttempt?.fromJourney || (tState.pendingTrialId === spec.id && tState.pendingFromJourney),
      );
      const requestedStage = input.stage == null ? null : Math.max(1, Math.min(3, int(input.stage, 1)));
      const stage = matchingAttempt
        ? matchingAttempt.stage
        : tState.pendingTrialId === spec.id
          ? tState.pendingStage
          : (requestedStage ?? 1);

      // Verify stage unlock if resolving without a prior matching activeAttempt
      if (outcome === "win" && !matchingAttempt) {
        const stagesNow = buildTrialStageViews(spec, tState, trialFactsBefore);
        if (!stagesNow[stage - 1]?.unlocked) {
          throw ruleError("TRIAL_STAGE_LOCKED", stagesNow[stage - 1]?.unlockReason || "该难度关卡尚未解锁。", 409);
        }
      }

      if (tState.pendingTrialId === spec.id) {
        tState.pendingTrialId = null;
        tState.pendingFromJourney = false;
        tState.pendingStage = 1;
      }
      if (matchingAttempt) tState.activeAttempt = null;

      if (!tState.records[spec.id]) tState.records[spec.id] = createEmptyTrialRecord();
      const rec = tState.records[spec.id];
      ensureMapFrameUnlockedForTrial(bookState, now);

      let firstTimeClear = false;
      let grantedCardId = null;
      let grantedVariant = null;
      let grantedStereo = false;
      let effectParts = [];
      let seriesCompletionRewards = [];

      if (outcome === "win") {
        rec.plays += 1;
        rec.wins += 1;
        rec.lastFinishedAt = now;
        const prevCleared = effectiveClearedStage(spec, tState, trialFactsBefore);
        const stageMeta = STAGE_META[stage];
        const variant = stageMeta.rewardVariant;
        if (!tState.completed.includes(spec.id)) tState.completed.push(spec.id);
        if (stage > rec.clearedStage) rec.clearedStage = stage;

        const alreadyOwnedNormal = owned.has(spec.cardId) || (bookState.catalogUnlocked || []).includes(spec.cardId);
        const alreadyOwnedAlt = alts.has(spec.cardId) || (bookState.catalogAltUnlocked || []).includes(spec.cardId);
        const alreadyOwnedStereo = (bookState.catalogStereoUnlocked || []).includes(spec.cardId);

        const shouldGrantReward =
          byId.has(spec.cardId) &&
          ((stage === 1 && prevCleared < 1 && !alreadyOwnedNormal) ||
            (stage === 2 && prevCleared < 2 && !alreadyOwnedAlt) ||
            (stage === 3 && prevCleared < 3 && !alreadyOwnedStereo));

        if (!Array.isArray(bookState.catalogUnlocked)) bookState.catalogUnlocked = [];
        if (!Array.isArray(bookState.catalogAltUnlocked)) bookState.catalogAltUnlocked = [];
        if (!Array.isArray(bookState.catalogStereoUnlocked)) bookState.catalogStereoUnlocked = [];

        if (shouldGrantReward) {
          firstTimeClear = true;
          grantedCardId = spec.cardId;
          grantedVariant = variant;
          if (variant === "normal") {
            const grantedList = [{ id: spec.cardId, variant: "normal" }];
            const buffs = evaluateActiveBuffs(bookState, {
              now, ownedCardIds: owned, altCardIds: alts, walletCoins: coins, luck, basePages: ev.baseSlots,
            });
            cardRewards({ bookState, byId, owned, alts, random, buffs })(grantedList);
            rebindProductionAfterBookMutation(bookState, buffs, {
              now,
              owned,
              alts,
              afterOwned: new Set([...owned, String(spec.cardId)]),
              afterAlts: alts,
              basePages: ev.baseSlots,
              walletCoins: coins,
              luck,
            });
            addChange(total.collection, spec.cardId, "normal", 1);
            total.cards.push({ id: spec.cardId, variant: "normal" });
            if (!bookState.catalogUnlocked.includes(spec.cardId)) bookState.catalogUnlocked.push(spec.cardId);
          } else if (variant === "alt") {
            addChange(total.collection, spec.cardId, "alt", 1);
            total.cards.push({ id: spec.cardId, variant: "alt" });
            if (!bookState.catalogUnlocked.includes(spec.cardId)) bookState.catalogUnlocked.push(spec.cardId);
            if (!bookState.catalogAltUnlocked.includes(spec.cardId)) bookState.catalogAltUnlocked.push(spec.cardId);
          } else {
            const hasParallax = PARALLAX_CARD_BY_ID.has(spec.cardId);
            grantedStereo = hasParallax;
            addChange(total.collection, spec.cardId, "alt", 1);
            total.cards.push({ id: spec.cardId, variant: "alt", stereo: hasParallax });
            if (!bookState.catalogUnlocked.includes(spec.cardId)) bookState.catalogUnlocked.push(spec.cardId);
            if (!bookState.catalogAltUnlocked.includes(spec.cardId)) bookState.catalogAltUnlocked.push(spec.cardId);
            if (hasParallax && !bookState.catalogStereoUnlocked.includes(spec.cardId)) {
              bookState.catalogStereoUnlocked.push(spec.cardId);
            }
          }

          if (variant === "normal") {
            const midCol = applyCollectionDelta(collection, total.collection);
            const midSets = collectionSets(midCol, byId);
            seriesCompletionRewards = grantSeriesRewards({
              bookState,
              byId,
              drawnCardIds: [spec.cardId],
              after: { owned: midSets.owned, alts: effectiveAltSet(midSets.alts, bookState) },
              collectionDelta: total.collection,
              random,
            });
          }
        }

        // Always execute the landmark's concrete themed reward effect on clear!
        const winBuffs = evaluateActiveBuffs(bookState, {
          now,
          ownedCardIds: owned,
          altCardIds: alts,
          walletCoins: coins,
          luck,
          basePages: ev.baseSlots,
        });
        const winActiveDeck = winBuffs.pipeline.slots.filter((slot) => slot.active).map((slot) => slot.cardId);
        effectParts = applyDesignatedTrialWinEffect(spec, {
          bookState,
          total,
          byId,
          activeDeck: winActiveDeck,
          growthExpBonusByCardId: winBuffs.growthExpBonusByCardId,
          random,
          eventGaugeThresholdMult: winBuffs.eventGaugeThresholdMult,
        });
        rebindProductionAfterBookMutation(bookState, winBuffs, {
          now,
          owned,
          alts,
          basePages: ev.baseSlots,
          walletCoins: coins,
          luck,
        });

        const cardLabel = byId.get(spec.cardId)?.name || spec.cardId;
        const effectTail = effectParts.length > 0 ? `，并获得秘境回馈：${effectParts.join(" · ")}` : "";
        if (firstTimeClear) {
          const finishLabel = variant === "stereo" ? "（立体全幅异画）" : variant === "alt" ? "（全幅异画）" : "";
          total.text = `通关「${spec.landmarkName} · ${stageMeta.label}」！赢得限定指定卡「№ ${spec.cardNumber} ${cardLabel}」${finishLabel}${effectTail}！`;
        } else {
          total.text = `再次通关「${spec.landmarkName} · ${stageMeta.label}」${effectTail}！`;
        }
      } else if (outcome === "fail") {
        rec.plays += 1;
        rec.lastFinishedAt = now;
        if (fromJourney) {
          total.luck += TRIAL_DEFEAT_CONSOLATION_LUCK;
          effectParts = [`奇运 +${TRIAL_DEFEAT_CONSOLATION_LUCK}`, `地图解锁「${spec.landmarkName}」`];
          total.text = `虽然险些得手，但你已记下「${spec.landmarkName}」的坐标！该秘境已铭刻至岛屿地图（奇运 +${TRIAL_DEFEAT_CONSOLATION_LUCK}），休整冷却后随时可重返挑战！`;
        } else {
          effectParts = [`「${spec.landmarkName}」进入 10 分钟休整`];
          total.text = `本次挑战惜败，秘境进入 10 分钟休整期（冷却结束后免费再战，也可在地图付费加赛）。`;
        }
      } else {
        effectParts = [`地图解锁「${spec.landmarkName}」`];
        total.text = `已将秘境「${spec.landmarkName}」记入岛屿地图，随时可前往挑战！`;
      }

      bookState.designatedTrials = tState;

      if (fromJourney) {
        const tBuffs = evaluateActiveBuffs(bookState, {
          now,
          ownedCardIds: owned,
          altCardIds: alts,
          walletCoins: coins,
          luck,
          basePages: ev.baseSlots,
        });
        const tActiveDeck = tBuffs.pipeline.slots.filter((slot) => slot.active).map((slot) => slot.cardId);
        const passiveRes = {
          kind: "fortune",
          title: "",
          narration: "",
          rewardText: "",
          coinsDelta: 0,
          luckDelta: 0,
          freePacks: {},
          grantedCards: [],
          gate: { allowed: true, tierBlocked: 0, battleSpellsCount: 0, reason: null },
          gauge: normalizeEventGauge(bookState.eventGauge),
        };
        applyPostEventPassives(
          bookState,
          passiveRes,
          {
            hasBlankMap: owned.has("100"),
            villagerCount: tBuffs.villagerCount,
            villagerCoinUnits: tBuffs.villagerCoinUnits,
            activeDeck: tActiveDeck,
            hasWanderingRuby: activeBehaviorSlotIndex(tBuffs, "076") >= 0,
            wanderingRubySlotIdx: activeBehaviorSlotIndex(tBuffs, "076"),
            wanderingRubyMovedCoins: tBuffs.wanderingRubyMovedCoins,
            wanderingRubyStayedCoins: tBuffs.wanderingRubyStayedCoins,
          },
          owned,
        );
        const ruby = tBuffs.pipeline.byCardId.get("076");
        if (passiveRes.rubyMoved && ruby?.active && (bookState.unlockedPacks || []).includes("pure_slot")) {
          const award = stampRuby(bookState, ruby.effectiveMult);
          if (award?.voucher) {
            passiveRes.freePacks.pure_slot = int(passiveRes.freePacks.pure_slot) + 1;
          }
        }
        if (passiveRes.coinsDelta > 0) {
          const healing = passiveRes.grantedCards.some((c) => c.id === "263") ? Math.min(25, passiveRes.coinsDelta) : 0;
          const paidPassive = int(bookState.stats?.eventsDone) >= ECONOMY.protectedJourneys
            ? healing + payReturn(bookState, passiveRes.coinsDelta - healing)
            : passiveRes.coinsDelta;
          total.coins += paidPassive;
        }
        for (const g of passiveRes.grantedCards) {
          addChange(total.collection, g.id, g.variant, 1);
          total.cards.push(g);
          if (!Array.isArray(bookState.catalogUnlocked)) bookState.catalogUnlocked = [];
          if (!bookState.catalogUnlocked.includes(g.id)) bookState.catalogUnlocked.push(g.id);
        }
        for (const [pid, n] of Object.entries(passiveRes.freePacks)) {
          if (n > 0) total.freePacks[pid] = (total.freePacks[pid] || 0) + int(n);
        }
        bookState.stats = {
          ...(bookState.stats || {}),
          eventsDone: int(bookState.stats?.eventsDone) + 1,
        };
        total.adventureEvents.push({ kind: "eventDone", amount: 1 });
        const afterCol = applyCollectionDelta(collection, total.collection);
        const afterSets = collectionSets(afterCol, byId);
        const gauge = journeyGaugeForPhase(
          bookState.eventGauge,
          bookState.stats.eventsDone,
          tBuffs.eventGaugeThresholdMult,
        );
        if (bookState.stats.eventsDone >= ECONOMY.journeyCatchUpAfter) gauge.waitingSince = now;
        gauge.nextMainStoryId = findNextMainStory(
          gauge,
          storyFacts({
            owned: afterSets.owned,
            collectible: afterSets.collectible,
            alts: effectiveAltSet(afterSets.alts, bookState),
            paidPacksCount: ctx.paidPacksCount,
            bookState,
          }),
        )?.id ?? null;
        bookState.eventGauge = gauge;
      }

      const afterColFinal = applyCollectionDelta(collection, total.collection);
      const afterSetsFinal = collectionSets(afterColFinal, byId);
      const afterFacts = {
        ...storyFacts({
          owned: afterSetsFinal.owned,
          collectible: afterSetsFinal.collectible,
          alts: effectiveAltSet(afterSetsFinal.alts, bookState),
          paidPacksCount: ctx.paidPacksCount,
          bookState,
        }),
        catalogUnlocked: bookState.catalogUnlocked,
        catalogAltUnlocked: bookState.catalogAltUnlocked,
        catalogStereoUnlocked: bookState.catalogStereoUnlocked,
      };

      const afterBuffsFinal = evaluateActiveBuffs(bookState, {
        now,
        altCardIds: effectiveAltSet(afterSetsFinal.alts, bookState),
        ownedCardIds: afterSetsFinal.owned,
        walletCoins: coins + total.coins,
      });
      const afterActiveDeck = afterBuffsFinal.pipeline.slots.filter((slot) => slot.active).map((slot) => slot.cardId);

      response = {
        trialId: spec.id,
        stage,
        outcome,
        firstTimeClear,
        grantedCardId,
        grantedVariant,
        grantedStereo,
        effectParts,
        retryOffer: trialRetryOffer(spec, rec, now),
        seriesCompletionRewards,
        discoveredTrials: buildDiscoveredTrialsMapView(bookState.designatedTrials, { facts: afterFacts, now }),
        islandMap: buildIslandMapView(bookState.islandMap, {
          ownedCardIds: afterSetsFinal.owned,
          activeDeck: afterActiveDeck,
          facts: afterFacts,
        }),
        eventGauge: normalizeEventGauge(bookState.eventGauge),
      };
      break;
    }

    default:
      throw ruleError("NOT_FOUND", "API route not found", 404);
  }

  // Wallet can never go negative (event costs are checked here as a last line).
  if (coins + total.coins < 0) throw ruleError("INSUFFICIENT_COINS", "金币不够", 409, { required: -total.coins });

  const bookTriggers = absorbDelta(bookState, total, { owned, alts, catalogById: byId, now });

  // Collection copies never go negative either (throws COLLECTION_UNDERFLOW).
  const collectionAfter = applyCollectionDelta(collection, total.collection);
  noteAccompanyGuideFromCollectionDelta(bookState, total.collection, {
    priorRecorded: accompanyGuideRecordedBefore,
  });
  const after = collectionSets(collectionAfter, byId);
  const limeiroSync = syncLimeiroAccessOnBook(bookState, { owned: after.owned, now });
  if (limeiroSync.autoUnlockedNow && response.islandMap) {
    const postAlts = effectiveAltSet(after.alts, bookState);
    const postBuffs = evaluateActiveBuffs(bookState, {
      now,
      altCardIds: postAlts,
      ownedCardIds: after.owned,
      walletCoins: coins + total.coins,
    });
    const postActiveDeck = postBuffs.pipeline.slots.filter((slot) => slot.active).map((slot) => slot.cardId);
    const postFacts = {
      ...storyFacts({
        owned: after.owned,
        collectible: after.collectible,
        alts: postAlts,
        paidPacksCount: ctx.paidPacksCount,
        bookState,
      }),
      catalogUnlocked: bookState.catalogUnlocked,
      catalogAltUnlocked: bookState.catalogAltUnlocked,
      catalogStereoUnlocked: bookState.catalogStereoUnlocked,
    };
    response.islandMap = buildIslandMapView(bookState.islandMap, {
      ownedCardIds: after.owned,
      activeDeck: postActiveDeck,
      facts: postFacts,
    });
  }
  const newlyUnlockedPacks = refreshPackUnlocks(
    bookState,
    ladderFacts({ owned: after.owned, catalogById: byId, paidPacksCount: ctx.paidPacksCount, bookState }),
  );
  if (changed) bookState.rev = int(bookState.rev) + 1;

  const nextLuck = clampLuck(Math.min(MAX_LUCK, luck + total.luck));
  return {
    coinDelta: total.coins,
    luckDelta: nextLuck - luck,
    nextLuck,
    collectionDelta: total.collection.filter((c) => c.delta !== 0),
    response: {
      ...response,
      text: total.text || response.text || "",
      cards: total.cards,
      packs: total.packs,
      relicEvents: total.relicEvents,
      bookTriggers,
      newlyUnlockedPacks,
    },
    bookTriggers,
    newlyUnlockedPacks,
    changed: changed || total.coins !== 0 || total.collection.length > 0,
  };
}

/* ---------- 5. Book! deck / affix saves ---------- */

/**
 * Validates and applies a Book! deck save (vault rebase, 022 tutorial prime).
 * Throws BOOK_INVALID_CARD / BOOK_OVER_CAPACITY.
 * -> { tutorialPrimed }
 */
export function applyDeckSave(bookState, requested, { collection = {}, catalog, catalogById, now = Date.now(), presetId = null, presetName = null, enforceCooldown = false, activatePreset = true } = {}) {
  const byId = catalogMap(catalogById, catalog);
  const { owned, collectible, alts: physicalAlts } = collectionSets(collection, byId);
  const alts = effectiveAltSet(physicalAlts, bookState);
  const rawDeck = Array.isArray(requested) ? requested : Array.isArray(requested?.deck) ? requested.deck : null;
  if (!Array.isArray(rawDeck)) throw ruleError("BOOK_INVALID_CARD", "Invalid deck payload", 400);
  const targetPresetId = presetId ?? (typeof requested?.presetId === "string" ? requested.presetId : null);
  const targetPresetName = presetName ?? (typeof requested?.presetName === "string" ? requested.presetName : null);
  const shouldEnforceCd = Boolean(enforceCooldown || requested?.enforceCooldown);
  const deck = rawDeck.map(String);
  const seen = new Set();
  for (const cid of deck) {
    if (seen.has(cid)) throw ruleError("BOOK_INVALID_CARD", "Book! 同名卡牌最多放置 1 张。", 400);
    seen.add(cid);
    if (!owned.has(cid) || !isGameDeckCard(byId.get(cid))) throw ruleError("BOOK_INVALID_CARD", "这张卡不能放进 Book!", 400);
  }
  const next = evaluateBookDeck({ bookState, deck, ownedCardIds: owned, altCardIds: alts, catalogById: byId, now });
  const v6Pipe = evaluateBookPipeline({
    deck,
    basePages: next.baseSlots,
    cardExp: bookState.cardExp,
    v5Affixes: bookState.v5Affixes,
    widgets: bookState.widgets,
    activeOverlays: bookState.activeOverlays,
    altCardIds: alts,
    cushionTargetId: bookState.cushionTargetId,
    now,
  });
  if (deck.length > MAX_BOOK_CARDS) {
    throw ruleError("BOOK_OVER_CAPACITY", `出战页已达 ${MAX_BOOK_CARDS} 张上限，请先取出其他卡牌`, 409, { cardCount: deck.length, maxCards: MAX_BOOK_CARDS });
  }
  if (v6Pipe.overCapacity) {
    throw ruleError("BOOK_OVER_CAPACITY", "Book! 页数不够", 409, { used: v6Pipe.requiredPages, maxCapacity: v6Pipe.totalCapacity });
  }
  const prevDeck = Array.isArray(bookState.deck) ? [...bookState.deck] : [];
  const prevBuffs = evaluateActiveBuffs(bookState, {
    now,
    ownedCardIds: owned,
    altCardIds: alts,
    basePages: next.baseSlots,
  });
  const nextBuffs = evaluateActiveBuffs({ ...bookState, deck }, {
    now, ownedCardIds: owned, altCardIds: alts, basePages: next.baseSlots,
  });
  const resolvedPresetId = BOOK_PRESET_IDS.includes(targetPresetId) ? targetPresetId : (bookState.activePresetId || "preset_1");
  const editOnly = (activatePreset === false || requested?.activatePreset === false)
    && resolvedPresetId !== (bookState.activePresetId || "preset_1");
  // Freeze every active charge producer under the old layout before the live
  // deck is changed.  Inactive-preset edits must remain byte-for-byte passive.
  if (!editOnly) {
    checkpointChargeAccruals(bookState, { now, buffs: prevBuffs, ownedCardIds: owned, altCardIds: alts });
  }
  const shortCycleByCardId = new Map();
  for (const { cardId, active } of prevBuffs.pipeline.slots) {
    if (!active || !Object.hasOwn(SHORT_ACCRUAL_INTERVAL_MS, cardId)) continue;
    shortCycleByCardId.set(cardId, {
      oldIntervalMs: effectiveShortAccrualIntervalMs(cardId, bookState, prevBuffs, alts),
      nextIntervalMs: effectiveShortAccrualIntervalMs(cardId, bookState, nextBuffs, alts),
      maxCharges: cardId === "006" ? 6 : cardId === "008" ? POND_CAP : treasuryCapacity(cardId, prevBuffs),
      ...(cardId === "008" ? { maxCustomValue: POND_CAP } : {}),
    });
  }
  const speedByCardId = new Map();
  for (const slot of prevBuffs.pipeline.slots) {
    if (!slot.active || (!PAUSE_PRESERVE_CARD_IDS.has(slot.cardId) && slot.cardId !== "004")) continue;
    const isEggCard = hasCardTag(slot.cardId, "egg");
    const spd = prevBuffs.widgetSpeedMult * (slot.localSpeedMult ?? 1) * (isEggCard ? prevBuffs.eggAutoSpeedMult : 1);
    speedByCardId.set(slot.cardId, spd);
  }
  // v6: ZERO global 3-minute swap cooldown! Reordering & preset switching are always instant.
  // applyDeckChange also primes the tutorial and reconciles live widgets.
  // Never run it while filing an edit to an inactive preset.
  const res = editOnly ? { tutorialPrimed: false }
    : applyDeckChange(bookState, deck, { ownedCardIds: owned, altCardIds: alts, catalogById: byId, now });
  bookState.deck = prevDeck;
  commitBookPresetDraft(
    bookState,
    {
      presetId: resolvedPresetId,
      activatePreset: !editOnly,
      deck,
      presetName: targetPresetName ?? undefined,
      now,
      ignoreCooldown: true,
    },
    { catalogById: byId, widgets: bookState.widgets, vaults: bookState.vaults, speedByCardId, shortCycleByCardId },
  );
  if (!editOnly) resumeStagedProduction(bookState, nextBuffs, now, alts);
  // Ensure starter 022's v6 live widget is primed with 1 immediately claimable charge
  // (previously only legacy vaults["022"].banked was seeded while widgets["022"] sat at 0!).
  if (res.tutorialPrimed) {
    const prev022 = bookState.widgets?.["022"];
    bookState.widgets = {
      ...(bookState.widgets || {}),
      "022": {
        ...(prev022 || { cardId: "022", progress: 0, cooldownUntil: 0, lastTriggeredAt: 0, hatched: false, custom: {} }),
        cardId: "022",
        charges: Math.max(1, int(prev022?.charges)),
        accrualAt: now,
      },
    };
  }
  // Seed 585 泡泡马's initial White Bubble ripening anchor on first placement so the 2-min timer persists cleanly.
  if (!editOnly && deck.includes("585")) {
    const prev585 = bookState.widgets?.["585"];
    if (!prev585 || !prev585.custom?.readySince) {
      bookState.widgets = {
        ...(bookState.widgets || {}),
        "585": {
          ...(prev585 || { cardId: "585", progress: 0, charges: 0, accrualAt: now, cooldownUntil: 0, lastTriggeredAt: 0, hatched: false, custom: {} }),
          cardId: "585",
          accrualAt: prev585?.accrualAt || now,
          custom: {
            ...(prev585?.custom || {}),
            bubbleSeedColor: prev585?.custom?.bubbleSeedColor || "white",
            readySince: prev585?.custom?.readySince || now,
          },
        },
      };
    }
  }
  if (!editOnly && isOnboardingActive(bookState)) {
    syncOnboardingTutorial(bookState, { ownedCardIds: owned });
  }
  // If a non-tutorial duel is paused at Turn 1 before the first action,
  // refresh opening Book! armory mods from its selected duel preset so any edits apply immediately.
  const pendingBattle = bookState.adventure?.battle;
  if (
    pendingBattle &&
    (!editOnly || resolveDuelPresetId(bookState) === resolvedPresetId) &&
    !pendingBattle.rhythm &&
    !pendingBattle.tutorial &&
    pendingBattle.turn === 1 &&
    (pendingBattle.flags?.castsThisTurn || 0) === 0
  ) {
    const freshEv = evaluate({ bookState, owned, alts, catalogById: byId, coins: 0, now });
    const freshDuelCtx = duelSpellContext({ bookState, collection, catalog, catalogById: byId, coins: 0, owned, alts, ev: freshEv, random: Math.random, now });
    refreshOpeningBattleForDuelCtx(pendingBattle, bookState, freshDuelCtx);
  }
  // Check hidden GM -001 unlock when player assembles >=3 left-to-right aura links!
  if (!editOnly) {
    checkGmEasterEggUnlocks(bookState, {
      slotOwnedCount: [...owned].filter((id) => /^0\d\d$/.test(id)).length,
      altOwnedCount: alts.size,
      auraLinks: v6Pipe.auraLinks,
    });
    if (rememberProducerPeak(bookState, nextBuffs.pipeline)) {
      refreshPackUnlocks(bookState, ladderFacts({ owned, catalogById: byId, paidPacksCount: 0, bookState }));
    }
  }
  bookState.rev = int(bookState.rev) + 1;
  return res;
}

/** Validates and applies an equipped-affix change for one card (v5 A/S/SS sub-affixes first, legacy fallback). */
export function applyAffixEquip(bookState, { cardId, equipped } = {}, { collection = {}, catalog, catalogById, now = Date.now() } = {}) {
  const byId = catalogMap(catalogById, catalog);
  const { owned, collectible, alts: physicalAlts } = collectionSets(collection, byId);
  const cid = String(cardId || "");
  if (!owned.has(cid) || !Array.isArray(equipped)) throw ruleError("AFFIX_NOT_UNLOCKED", "这条词条还没有解锁", 400);
  const altUnlocked = effectiveAltSet(physicalAlts, bookState);
  const alts = altUnlocked;
  const hasAlt = altUnlocked.has(cid);
  const deduped = Array.from(new Set(equipped.map(String)));

  const prevV5 = normalizeCardAffixStateV5(bookState.v5Affixes?.[cid], hasAlt);
  const unlockedV5 = new Set(prevV5.unlocked.map((a) => a.id));
  const useV5 =
    prevV5.unlocked.length > 0 &&
    deduped.every((id) => isSubAffixId(id) && unlockedV5.has(id));

  if (useV5) {
    if (deduped.length > maxSubAffixSlots(hasAlt)) {
      throw ruleError("AFFIX_NOT_UNLOCKED", "超过可装备副词条槽上限", 400);
    }
    const nextV5Map = {
      ...(bookState.v5Affixes || {}),
      [cid]: normalizeCardAffixStateV5({ unlocked: prevV5.unlocked, equipped: deduped }, hasAlt),
    };
    const deck = Array.isArray(bookState.deck) ? bookState.deck : [];
    const baseEval = evaluateBookDeck({ bookState, ownedCardIds: owned, altCardIds: alts, catalogById: byId, now });
    const prevPipe = evaluateBookPipeline({
      deck,
      basePages: baseEval.baseSlots,
      cardExp: bookState.cardExp,
      v5Affixes: bookState.v5Affixes,
      widgets: bookState.widgets,
      activeOverlays: bookState.activeOverlays,
      altCardIds: altUnlocked,
      cushionTargetId: bookState.cushionTargetId,
      now,
    });
    const v6Pipe = evaluateBookPipeline({
      deck,
      basePages: baseEval.baseSlots,
      cardExp: bookState.cardExp,
      v5Affixes: nextV5Map,
      widgets: bookState.widgets,
      activeOverlays: bookState.activeOverlays,
      altCardIds: altUnlocked,
      cushionTargetId: bookState.cushionTargetId,
      now,
    });
    const prevDeficit = Math.max(0, Number((prevPipe.requiredPages - prevPipe.totalCapacity).toFixed(2)));
    const nextDeficit = Math.max(0, Number((v6Pipe.requiredPages - v6Pipe.totalCapacity).toFixed(2)));
    if (v6Pipe.overCapacity && (!prevPipe.overCapacity || nextDeficit > prevDeficit + 1e-6)) {
      throw ruleError("BOOK_OVER_CAPACITY", "Book! 页数不够", 409, { used: v6Pipe.requiredPages, maxCapacity: v6Pipe.totalCapacity });
    }
    // P1 Fix: checkpoint timers when haste/localSpeedMult changes on any active deck card
    // (including 079 right-neighbor inherited haste!) so swapping sub-affixes never rewrites history.
    if (bookState.widgets && typeof bookState.widgets === "object" && deck.length > 0) {
      const prevBuffs = evaluateActiveBuffs(bookState, {
        now, ownedCardIds: owned, altCardIds: altUnlocked, basePages: baseEval.baseSlots,
      });
      const nextBuffs = evaluateActiveBuffs({ ...bookState, v5Affixes: nextV5Map }, {
        now, ownedCardIds: owned, altCardIds: altUnlocked, basePages: baseEval.baseSlots,
      });
      // A pure haste change keeps the current cycle fraction (the P1 contract).
      // Only cards whose per-unit value actually changed are moved to the old
      // layout ledger; otherwise the speed rebind below preserves their time.
      const valueChangedCardIds = [];
      // If a producer already has a fractional old-layout ledger, preserve any
      // live progress in that same ledger before a pure speed rebind. Raw
      // `charges` cannot represent a fractional remaining capacity (for
      // example 2.5 old units leaves only 0.5 live capacity), so letting the
      // generic speed loop handle it would silently lose or overfill progress.
      const ledgerSpeedChangedCardIds = [];
      const nextStateForQuote = { ...bookState, v5Affixes: nextV5Map };
      for (const activeSlot of prevPipe.slots) {
        if (!activeSlot.active) continue;
        const wid = activeSlot.cardId;
        const nextSlot = v6Pipe.byCardId.get(wid);
        if (!nextSlot?.active) continue;
        const oldValue = chargeAccrualUnitValue(bookState, wid, prevBuffs, owned);
        const nextValue = chargeAccrualUnitValue(nextStateForQuote, wid, nextBuffs, owned);
        if (wid === "006" || wid === "008" || Math.abs(oldValue - nextValue) > 1e-9) valueChangedCardIds.push(wid);
        const w = bookState.widgets[wid];
        const oldSpeed = Math.max(0.5, prevBuffs.widgetSpeedMult * (activeSlot.localSpeedMult ?? 1));
        const newSpeed = Math.max(0.5, nextBuffs.widgetSpeedMult * (nextSlot.localSpeedMult ?? 1));
        if (Math.abs(oldSpeed - newSpeed) > 1e-6 && readChargeAccrualLedger(w)) {
          ledgerSpeedChangedCardIds.push(wid);
        }
      }
      const checkpointIds = [...new Set([...valueChangedCardIds, ...ledgerSpeedChangedCardIds])];
      if (checkpointIds.length > 0) {
        checkpointChargeAccruals(bookState, {
          now,
          buffs: prevBuffs,
          ownedCardIds: owned,
          altCardIds: altUnlocked,
          cardIds: checkpointIds,
        });
      }
      for (const activeSlot of prevPipe.slots) {
        if (!activeSlot.active) continue;
        const wid = activeSlot.cardId;
        const nextSlot = v6Pipe.byCardId.get(wid);
        const w = bookState.widgets[wid];
        if (!w || !nextSlot?.active) continue;
        const oldSpeed = Math.max(0.5, prevBuffs.widgetSpeedMult * (activeSlot.localSpeedMult ?? 1));
        const newSpeed = Math.max(0.5, nextBuffs.widgetSpeedMult * (nextSlot.localSpeedMult ?? 1));
        if (Math.abs(oldSpeed - newSpeed) < 1e-6) continue;
        const anchor = Number(w.accrualAt);
        if (!Number.isFinite(anchor) || anchor <= 0 || now <= anchor) continue;
        const elapsed = Math.max(0, now - anchor);
        if (PAUSE_PRESERVE_CARD_IDS.has(wid)) {
          const eggBoost = hasCardTag(wid, "egg") ? prevBuffs.eggAutoSpeedMult : 1;
          const prevPaused = Math.max(0, Number(w.custom?.pausedElapsedMs) || 0);
          w.custom = { ...(w.custom || {}), pausedElapsedMs: prevPaused + Math.round(elapsed * oldSpeed * eggBoost) };
          w.accrualAt = now;
        } else {
          const oldInt = effectiveShortAccrualIntervalMs(wid, bookState, prevBuffs, altUnlocked);
          const nextInt = effectiveShortAccrualIntervalMs(wid, { ...bookState, v5Affixes: nextV5Map }, nextBuffs, altUnlocked);
          if (oldInt > 0 && nextInt > 0 && oldInt !== nextInt) {
            if (wid === "008") {
              const fish = Math.max(0, Math.floor(Number(w.custom?.fishCount) || 0));
              if (fish > 0) {
                const growthMode = pondGrowthMode(w);
                const maxFish = growthMode === POND_LEGACY_MODE ? LEGACY_POND_CAP : POND_CAP;
                const grown = pondFishAfterCycles(fish, Math.floor(elapsed / oldInt), {
                  maxFish,
                  mode: growthMode,
                });
                w.custom = { ...(w.custom || {}), fishCount: grown };
                w.accrualAt = grown >= maxFish ? now : now - Math.floor(((elapsed % oldInt) / oldInt) * nextInt);
              }
            } else {
              const maxCap = wid === "006" ? 6 : treasuryCapacity(wid, prevBuffs, w);
              const baseCharges = Math.max(0, Math.floor(Number(w.charges) || 0));
              const banked = Math.min(maxCap, baseCharges + Math.floor(elapsed / oldInt));
              w.charges = banked;
              w.accrualAt = banked >= maxCap ? now : now - Math.floor(((elapsed % oldInt) / oldInt) * nextInt);
            }
          }
        }
      }
      resumeStagedProduction(bookState, nextBuffs, now, altUnlocked);
    }
    bookState.v5Affixes = nextV5Map;
    if (rememberProducerPeak(bookState, v6Pipe)) {
      refreshPackUnlocks(bookState, ladderFacts({ owned, catalogById: byId, paidPacksCount: 0, bookState }));
    }
    bookState.rev = int(bookState.rev) + 1;
    return { ok: true };
  }

  const prev = normalizeCardAffixEntry(bookState.cardAffixes[cid], hasAlt);
  const unlocked = new Set(prev.unlocked.map((a) => a.id));
  if (deduped.length > cardMaxAffixSlots(hasAlt) || deduped.some((id) => !unlocked.has(id))) {
    throw ruleError("AFFIX_NOT_UNLOCKED", "这条词条还没有解锁", 400);
  }
  const nextAffixes = { ...bookState.cardAffixes, [cid]: normalizeCardAffixEntry({ unlocked: prev.unlocked, equipped: deduped }, hasAlt) };
  const next = evaluateBookDeck({ bookState, cardAffixes: nextAffixes, ownedCardIds: owned, altCardIds: alts, catalogById: byId, now });
  if (next.overCapacity) {
    throw ruleError("BOOK_OVER_CAPACITY", "Book! 页数不够", 409, { used: bookState.deck.length, maxCapacity: next.maxCapacity });
  }
  checkpointChargeAccruals(bookState, {
    now,
    buffs: evaluateActiveBuffs(bookState, { now, ownedCardIds: owned, altCardIds: alts, basePages: next.baseSlots }),
    ownedCardIds: owned,
    altCardIds: alts,
  });
  applyDeckChange(bookState, bookState.deck, { ownedCardIds: owned, altCardIds: alts, catalogById: byId, now });
  bookState.cardAffixes = nextAffixes;
  applyDeckChange(bookState, bookState.deck, { ownedCardIds: owned, altCardIds: alts, catalogById: byId, now });
  bookState.rev = int(bookState.rev) + 1;
  return { ok: true };
}

/** A roll is a workbench interaction for journey progress, not a duplicate 025. */
export function noteRiskDiceRoll(bookState, { owned, alts, coins = 0, luck = 0, paidPacksCount = 0, now = Date.now() } = {}) {
  if (!bookState || typeof bookState !== "object") return;
  bookState.stats = {
    ...(bookState.stats || {}),
    widgetActions: Math.max(int(bookState.stats?.widgetActions), int(bookState.stats?.harvests)) + 1,
  };
  const ownedSet = owned instanceof Set ? owned : new Set(owned || []);
  const effectiveAlts = effectiveAltSet(alts, bookState);
  const collectible = new Set([...ownedSet].filter((id) => !/^10\d\d$/.test(String(id)) && !String(id).startsWith("-")));
  const basePages = collectible.size >= 60 ? 6 : collectible.size >= 30 ? 5 : collectible.size >= 12 ? 4 : 3;
  const buffMods = evaluateActiveBuffs(bookState, {
    now,
    ownedCardIds: ownedSet,
    altCardIds: effectiveAlts,
    walletCoins: coins,
    luck,
    basePages,
  });
  advanceEventProgress(
    bookState,
    "widget_interact",
    {
      amount: 12,
      now,
      facts: storyFacts({ owned: ownedSet, collectible, alts: effectiveAlts, paidPacksCount, bookState }),
    },
    buffMods,
  );
  bookState.rev = int(bookState.rev) + 1;
}

export { MAX_BOOK_CARDS };
