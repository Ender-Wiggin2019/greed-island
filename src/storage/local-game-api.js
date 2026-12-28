import bundledCards from "../../data/cards.json" with { type: "json" };
import { GameApiError, ERROR_MESSAGES } from "./errors.js";
import { createSnapshotStore, scanSaveFragments, withScopeLock } from "./index.js";
import {
  buildLocalStateFromMemoryCode,
  buildMemoryCodeFromLocalState,
  createSaveArchiveFromLocalState,
  parseSavePayload,
  saveEditionOf,
  stateEdition,
  summarizeLocalState,
} from "./save-archive.js";
import { sha256Hex } from "./crypto-seal.js";
import { summarizeProgress } from "./memory-code.js";
import { islandNameFromProfile, islandPass, PORTRAIT_IDS, PORTRAIT_NAMES, PRESET_ISLAND_NAMES } from "../island-pass.js";
import {
  createStandardPlatformExtensionInterpreter,
  isValidExtensionNamespace,
  mergeExtensions,
  readExtensionNamespace,
  sanitizeExtensions,
  writeExtensionNamespace,
} from "@gi/runtime-contract/extensions";
import { basePagesFor } from "../book-engine.js";
import {
  LEGACY_V1_SCOPE,
  V2_LOCAL_SCOPE,
  describeLegacyPayload,
  describeLegacyProfile,
  activeLegacyProfile,
  isUnstartedBookGuest,
  summarizeCollectionRecord,
} from "./legacy-bridge.js";
import {
  lookupLocalActivationCode,
  normalizeActivationCode,
  withDeviceActivationLedger,
} from "./activation-codes.js";
import {
  BOOK_GAMEPLAY_VERSION,
  PLAY_GUIDE_STEPS,
  buildMigratedBetaBookState,
  buildSettledImportBookState,
  createEmptyBookState,
  createNewPlayerBookState,
} from "../book-engine.js";
import {
  ADVENTURE_ROUTES,
  applyAdventureAction,
  applyBookVisibility,
  applyAffixEquip,
  applyCollectionDelta,
  applyDeckSave,
  buildBookSession,
  collectionSets,
  isRuleError,
  noteRiskDiceRoll,
  prepareBookState,
  resolvePackOpen,
  settleOpenedPack,
} from "../adventure-actions.js";
import {
  CARD_EGG_LUCK_BONUSES,
  DEFAULT_ALT_ART_PROBABILITY,
  LUCK_PASSBOOK_CARD_ID,
  RISK_DICE_CARD_ID,
  RISK_DICE_CHARGE,
  STARTER_CARD_ID,
  STARTER_PACK,
  STARTER_WELCOME_COINS,
  TEN_DRAW_PACK,
  TORAEMON_POCKET,
  applyRiskDiceRoll,
  clampLuck,
  computeDiceConsume,
  computeDiceState,
  computePendingMilestones,
  computePocketState,
  drawMilestonePack,
  drawStarterPack,
  endgamePackConfigs,
  findMilestonePack,
  findPack as findSharedPack,
  isPaidOpeningPackId,
  packConfigs,
  packView as packViewForApi,
} from "../game-rules.js";

// The Book! edition keeps its own sealed scope. The first edition's save stays
// untouched under "local" and keeps playing at the site root.
const LOCAL_SCOPE = V2_LOCAL_SCOPE;
const INITIAL_COINS = 0;
const DEFAULT_ADMINS = new Set(["ender"]);
const DEFAULT_PACKS = packConfigs();

const RANK_ORDER = ["SS", "S", "A", "B", "C", "D", "E", "F", "G", "H"];

function nowMs(now) {
  const value = typeof now === "function" ? now() : now;
  return Number.isFinite(Number(value)) ? Number(value) : Date.now();
}

function isoTime(value, fallback = Date.now()) {
  if (typeof value === "string" && value.trim()) {
    const parsed = Date.parse(value);
    if (Number.isFinite(parsed)) return new Date(parsed).toISOString();
  }
  const num = Number(value);
  if (Number.isFinite(num) && num > 0) return new Date(num).toISOString();
  return new Date(Number.isFinite(Number(fallback)) ? Number(fallback) : Date.now()).toISOString();
}

function randomId() {
  if (typeof globalThis.crypto?.randomUUID === "function") return globalThis.crypto.randomUUID();
  if (typeof globalThis.crypto?.getRandomValues === "function") {
    const bytes = new Uint8Array(16);
    globalThis.crypto.getRandomValues(bytes);
    return Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
  }
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`;
}

function normalizeUsername(value) {
  if (typeof value !== "string") return null;
  const username = value.trim().normalize("NFKC");
  const length = Array.from(username).length;
  if (length < 3 || length > 64) return null;
  if (!/^[\p{L}\p{N}][\p{L}\p{N}_.-]*$/u.test(username)) return null;
  return username;
}

function usernameKey(username) {
  return String(username ?? "").trim().normalize("NFKC").toLowerCase();
}

function validatePassword(password) {
  return typeof password === "string" && password.length >= 8 && password.length <= 256;
}

function isAdminUsername(username) {
  return Boolean(username && DEFAULT_ADMINS.has(usernameKey(username)));
}

async function hashLocalPassword(password, salt = randomId()) {
  if (globalThis.crypto?.subtle) {
    const data = new TextEncoder().encode(`${salt}:${password}`);
    const digest = await globalThis.crypto.subtle.digest("SHA-256", data);
    const hex = Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, "0")).join("");
    return `sha256$${salt}$${hex}`;
  }
  return `plain$${salt}$${password}`;
}

async function verifyLocalPassword(password, encoded) {
  if (typeof encoded !== "string") return false;
  const parts = encoded.split("$");
  if (parts.length !== 3) return false;
  const [, salt] = parts;
  const recomputed = await hashLocalPassword(password, salt);
  return recomputed === encoded;
}

function normalizeCards(value) {
  if (!Array.isArray(value)) return [];
  const seen = new Set();
  return value.flatMap((raw) => {
    if (!raw || raw.id === undefined || raw.id === null) return [];
    const id = String(raw.id);
    if (seen.has(id)) return [];
    seen.add(id);
    const type = ["slot", "spell", "item", "gm"].includes(raw.type) ? raw.type : "item";
    return [{ ...raw, id, type }];
  });
}

function bodyObject(body) {
  if (body === undefined || body === null || body === "") return {};
  if (typeof body === "object") return body;
  try {
    const value = JSON.parse(body);
    return value && typeof value === "object" && !Array.isArray(value) ? value : {};
  } catch {
    return {};
  }
}

function headerValue(headers, name) {
  if (!headers) return undefined;
  if (typeof headers.get === "function") return headers.get(name) ?? undefined;
  const wanted = name.toLowerCase();
  const entry = Object.entries(headers).find(([key]) => key.toLowerCase() === wanted);
  return entry?.[1];
}

function apiPath(path) {
  const value = String(path ?? "").replace(/^\/+/, "");
  return value.startsWith("api/") ? value.slice(4) : value;
}

function packView(pack, altChance = DEFAULT_ALT_ART_PROBABILITY, overrides = undefined) {
  return packViewForApi(pack, altChance, overrides);
}

function cardForResponse(card, variant, fallbackId, extra = undefined) {
  const base = { ...(card ?? { id: fallbackId }), variant, isAltArt: variant === "alt" };
  // A stereo finish is a property of the draw, not a third collection
  // variant. Keep the marker on every API surface that rehydrates a draw
  // (opening response, replay, history, and admin ledger).
  if (extra?.stereo === true) base.stereo = true;
  if (extra?.rolledAffixes) base.rolledAffixes = extra.rolledAffixes;
  if (extra?.affixOutcomes) base.affixOutcomes = extra.affixOutcomes;
  if (extra?.v5SubAffix !== undefined) base.v5SubAffix = extra.v5SubAffix;
  if (extra?.v5SubAffixOutcome) base.v5SubAffixOutcome = extra.v5SubAffixOutcome;
  if (extra?.dupExpGain) base.dupExpGain = extra.dupExpGain;
  if (extra?.leveledUp) base.leveledUp = true;
  if (extra?.newLevel) base.newLevel = extra.newLevel;
  if (extra?.overflowRefundCoins) base.overflowRefundCoins = extra.overflowRefundCoins;
  // 叠张 extra pulls and Book!-born bonus cards keep their markers for the opening stage.
  if (extra?.extra) base.extra = true;
  if (extra?.extraSource) base.extraSource = String(extra.extraSource);
  if (extra?.bonusFrom) base.bonusFrom = extra.bonusFrom;
  return base;
}

/** Rule-layer errors ({ code, status }) become the API's own error type. */
function toApiError(err) {
  if (err instanceof GameApiError || !isRuleError(err)) return err;
  return new GameApiError(err.message, { status: err.status, code: err.code, details: err.details });
}

function finiteInt(value, fallback = 0) {
  const n = Math.floor(Number(value));
  return Number.isFinite(n) ? n : fallback;
}

/** Hydrates stored series-completion reward entries with full card objects. */
function hydrateSeriesCompletionRewards(list, catalogById) {
  if (!Array.isArray(list) || list.length === 0) return [];
  return list
    .filter((item) => item && item.seriesId && item.cardId)
    .map((item) => {
      const cardId = String(item.cardId);
      const variant = item.variant === "alt" ? "alt" : "normal";
      return {
        seriesId: String(item.seriesId),
        seriesName: String(item.seriesName || item.seriesId),
        seriesDescription: typeof item.seriesDescription === "string" ? item.seriesDescription : "",
        total: finiteInt(item.total, Array.isArray(item.memberIds) ? item.memberIds.length : 0),
        memberIds: Array.isArray(item.memberIds) ? item.memberIds.map(String) : [],
        cardId,
        variant,
        isNewAlt: Boolean(item.isNewAlt),
        card: cardForResponse(catalogById.get(cardId), variant, cardId),
      };
    });
}

/** Opening-record fields an idempotent replay needs to rebuild the v4 response. */
function settledOpeningFields(settled) {
  return {
    bookTriggers: Array.isArray(settled?.bookTriggers) ? settled.bookTriggers : [],
    instantEvents: Array.isArray(settled?.instantEvents) ? settled.instantEvents : [],
    instantCoins: finiteInt(settled?.instantCoins),
    freePacksGranted: settled?.freePacksGranted && typeof settled.freePacksGranted === "object" ? settled.freePacksGranted : {},
    relicEvents: Array.isArray(settled?.relicEvents) ? settled.relicEvents : [],
    relicText: typeof settled?.relicText === "string" ? settled.relicText : "",
    newlyUnlockedPacks: Array.isArray(settled?.newlyUnlockedPacks) ? settled.newlyUnlockedPacks : [],
    seriesCompletionRewards: Array.isArray(settled?.seriesCompletionRewards) ? settled.seriesCompletionRewards : [],
  };
}

function toraemonVariantOf(profile) {
  if (!profile?.collection) return null;
  if (Number(profile.collection[`${STARTER_CARD_ID}|alt`] || 0) > 0) return "alt";
  if (Number(profile.collection[`${STARTER_CARD_ID}|normal`] || 0) > 0) return "normal";
  return null;
}

function starterOpeningHasA22(record) {
  return record?.packId === STARTER_PACK.id
    && Array.isArray(record.cards)
    && record.cards.length === STARTER_PACK.cardsPerPack
    && record.cards.every((draw) => String(draw?.id) === STARTER_CARD_ID);
}

function hasStarterOpening(profile) {
  return Array.isArray(profile?.openings) && profile.openings.some(starterOpeningHasA22);
}

function isPocketUnlocked(profile) {
  // Only the free starter event unlocks the pocket. Finding 022 in a paid
  // pack is a normal card pull and must not grant the starter milestone.
  return Boolean(profile?.starterClaimed || hasStarterOpening(profile));
}

function coinRatePayload(pocketConfig) {
  // `coinRate` is a legacy compatibility field. There is no passive island
  // allowance; all real earnings are represented by the explicit pocket.
  return {
    amount: 0,
    intervalMs: pocketConfig.intervalMs,
    maxCharges: pocketConfig.maxCharges,
  };
}

function createProfile({ id = `local-${randomId()}`, kind = "guest", username = null, passwordHash = null, timestamp }) {
  return {
    id,
    kind,
    username,
    usernameNorm: username ? usernameKey(username) : null,
    passwordHash,
    coins: INITIAL_COINS,
    luck: 0,
    diceAccrualAt: null,
    coinAccrualAt: timestamp,
    starterClaimed: false,
    starterWelcomeGranted: false,
    collection: {},
    bookState: createNewPlayerBookState(),
    openings: [],
    idempotency: {},
    createdAt: timestamp,
    updatedAt: timestamp,
  };
}

function emptyStoreState(now) {
  const timestamp = nowMs(now);
  const guest = createProfile({ timestamp });
  return {
    version: 2,
    activeProfileId: guest.id,
    profiles: { [guest.id]: guest },
    revision: 0,
  };
}

const LEGACY_INITIAL_COINS = 100;

function finiteNumber(value, fallback) {
  const number = Number(value);
  return Number.isFinite(number) ? number : fallback;
}

function nonNegativeInteger(value, fallback = 0) {
  const number = Number(value);
  return Number.isFinite(number) && number >= 0 ? Math.floor(number) : fallback;
}

function migrateState(value) {
  if (!value || typeof value !== "object") return null;

  // Migrate v1 single-profile snapshot cleanly to v2 multi-profile snapshot
  if (value.version !== 2 && value.profile?.id) {
    const id = String(value.profile.id);
    const legacyProfile = {
      ...value.profile,
      coins: value.coins ?? value.profile.coins,
      coinAccrualAt: value.coinAccrualAt ?? value.profile.coinAccrualAt,
      collection: value.collection ?? value.profile.collection,
      openings: value.openings ?? value.profile.openings,
      idempotency: value.idempotency ?? value.profile.idempotency,
    };
    const ts = finiteNumber(legacyProfile.coinAccrualAt, finiteNumber(legacyProfile.createdAt, Date.now()));
    const openings = Array.isArray(legacyProfile.openings) ? legacyProfile.openings : [];
    const profile = {
      ...legacyProfile,
      id,
      kind: legacyProfile.kind === "account" ? "account" : "guest",
      username: legacyProfile.username ?? null,
      usernameNorm: legacyProfile.username ? usernameKey(legacyProfile.username) : null,
      passwordHash: legacyProfile.passwordHash ?? null,
      coins: nonNegativeInteger(legacyProfile.coins, LEGACY_INITIAL_COINS),
      coinAccrualAt: ts,
      starterClaimed: Boolean(legacyProfile.starterClaimed || openings.some(starterOpeningHasA22)),
      // v1 predates the one-time welcome marker and already started at 100.
      starterWelcomeGranted: true,
      collection: legacyProfile.collection && typeof legacyProfile.collection === "object"
        ? legacyProfile.collection
        : {},
      openings,
      idempotency: legacyProfile.idempotency && typeof legacyProfile.idempotency === "object"
        ? legacyProfile.idempotency
        : {},
      createdAt: finiteNumber(legacyProfile.createdAt, ts),
      updatedAt: finiteNumber(legacyProfile.updatedAt, ts),
    };
    return {
      version: 2,
      activeProfileId: id,
      profiles: { [id]: profile },
      revision: Number.isSafeInteger(value.revision) ? value.revision : 0,
    };
  }

  if (value.version === 2 && value.profiles && typeof value.profiles === "object") {
    // v2 is already the current snapshot format. Preserve profile payloads
    // and long opening histories verbatim; only add the one migration marker
    // needed to prevent old 100-coin saves from receiving a second welcome.
    const profiles = { ...value.profiles };
    for (const [key, raw] of Object.entries(profiles)) {
      if (!raw || typeof raw !== "object") continue;
      const hasWelcomeMarker = Object.prototype.hasOwnProperty.call(raw, "starterWelcomeGranted");
      const hasStarter = Array.isArray(raw.openings) && raw.openings.some(starterOpeningHasA22);
      if (!hasWelcomeMarker || (hasStarter && !raw.starterClaimed)) {
        profiles[key] = {
          ...raw,
          ...(hasWelcomeMarker ? {} : { starterWelcomeGranted: true }),
          ...(hasStarter && !raw.starterClaimed ? { starterClaimed: true } : {}),
        };
      }
    }
    return {
      version: 2,
      activeProfileId: value.activeProfileId,
      profiles,
      revision: Number.isSafeInteger(value.revision) ? value.revision : 0,
      ...(value.legacyClaims && typeof value.legacyClaims === "object" ? { legacyClaims: value.legacyClaims } : {}),
      ...(value.redeemedCodes && typeof value.redeemedCodes === "object" ? { redeemedCodes: value.redeemedCodes } : {}),
    };
  }
  return null;
}

function profileOwnsCard(profile, cardId) {
  if (!profile?.collection) return false;
  return (
    Number(profile.collection[`${cardId}|normal`] || 0) > 0 ||
    Number(profile.collection[`${cardId}|alt`] || 0) > 0
  );
}

function diceConfigFor(diceConfig, ownsDice) {
  return {
    intervalMs: ownsDice ? diceConfig.ownedIntervalMs : diceConfig.intervalMs,
    maxCharges: ownsDice ? diceConfig.ownedMaxCharges : diceConfig.maxCharges,
  };
}

function profileMilestoneMeta(profile) {
  const openings = Array.isArray(profile?.openings) ? profile.openings : [];
  let paidPacksCount = Math.max(0, Math.floor(Number(profile?.paidPacksCountOffset) || 0));
  const claimedMilestones = new Set();
  for (const record of openings) {
    const pid = String(record?.packId || "");
    if (isPaidOpeningPackId(pid)) {
      if (!record?.freePackUsed) paidPacksCount += 1;
    } else if (findMilestonePack(pid)) {
      claimedMilestones.add(pid);
    }
  }
  const ownedKeyCards = new Set();
  if (profileOwnsCard(profile, LUCK_PASSBOOK_CARD_ID)) ownedKeyCards.add(LUCK_PASSBOOK_CARD_ID);
  if (profileOwnsCard(profile, RISK_DICE_CARD_ID)) ownedKeyCards.add(RISK_DICE_CARD_ID);
  const pendingMilestones = computePendingMilestones({
    paidPacksCount,
    ownedCardIds: ownedKeyCards,
    claimedMilestoneIds: claimedMilestones,
  });
  return { paidPacksCount, pendingMilestones, claimedMilestones };
}

function hasLegacyProgress(profile) {
  const ownsAnything = Object.values(profile?.collection || {}).some((copies) => Number(copies) > 0);
  return ownsAnything
    || (Array.isArray(profile?.openings) && profile.openings.length > 0)
    || Boolean(profile?.starterClaimed);
}

/**
 * Loads the profile's Book! state as rules v4 (in place on `profile.bookState`).
 * Pre-Book! saves (bookVersion < 2) first take the beta migration; then
 * prepareBookState() normalizes / migrates losslessly (the old 022 pocket
 * accrual carries over through legacy.coinAccrualAt) and runs the pack-ladder
 * unlock transition (gift once + queue the unlock banner).
 * -> { bookState, changed, newlyUnlocked } — `changed` means the stored JSON differs.
 */
function ensureProfileBookState(profile, catalogById, timestamp) {
  if (!profile) return { bookState: createEmptyBookState(), changed: false, newlyUnlocked: [] };
  const before = profile.bookState && typeof profile.bookState === "object" ? JSON.stringify(profile.bookState) : null;
  const milestoneMeta = profileMilestoneMeta(profile);
  const hasProgress = hasLegacyProgress(profile);

  if (!profile.bookState || Number(profile.bookState.bookVersion) < BOOK_GAMEPLAY_VERSION) {
    profile.bookState = hasProgress
      ? buildMigratedBetaBookState({
          profileId: profile.id,
          collection: profile.collection,
          paidPacksCount: milestoneMeta.paidPacksCount,
          catalogById,
          now: timestamp,
        }).bookState
      : createEmptyBookState();
  }

  const { bookState, newlyUnlocked } = prepareBookState(profile.bookState, {
    collection: profile.collection,
    catalogById,
    paidPacksCount: milestoneMeta.paidPacksCount,
    legacy: { coinAccrualAt: profile.coinAccrualAt, hasProgress },
    now: timestamp,
  });
  profile.bookState = bookState;
  return { bookState, changed: before !== JSON.stringify(bookState), newlyUnlocked };
}

/** Normalized Book! state + buildBookSession() views for one profile. */
function bookSessionFor(profile, catalogById, timestamp) {
  const { bookState } = ensureProfileBookState(profile, catalogById, timestamp);
  const milestoneMeta = profileMilestoneMeta(profile);
  const view = buildBookSession({
    bookState,
    collection: profile.collection,
    catalogById,
    coins: Number(profile.coins || 0),
    paidPacksCount: milestoneMeta.paidPacksCount,
    now: timestamp,
  });
  return { bookState, milestoneMeta, ...view };
}

function effectiveDiceConfig(baseDiceConfig, book, active) {
  const base = diceConfigFor(baseDiceConfig, active);
  const speed = Math.max(1, Number(book?.vaultSpeed) || 1);
  const extraCap = Math.max(
    0,
    (Number(book?.riskDiceMaxCharges) || RISK_DICE_CHARGE.ownedMaxCharges) - RISK_DICE_CHARGE.ownedMaxCharges,
  );
  return {
    intervalMs: Math.max(20_000, Math.round(base.intervalMs / speed)),
    maxCharges: active ? base.maxCharges + extraCap : base.maxCharges,
  };
}

/** Book! gates rolling. The profile's recharge clock survives deck changes. */
function diceViewFor(profile, book, diceConfig, timestamp, owned) {
  const active = Boolean(book?.hasDice);
  return {
    ...computeDiceState({
      diceAccrualAt: profile.diceAccrualAt ?? null,
      now: timestamp,
      ownsDice: active,
      ...effectiveDiceConfig(diceConfig, book, active),
    }),
    activeInBook: active,
    ownsCard: owned.has(RISK_DICE_CARD_ID),
  };
}

function sessionPayload(profile, timestamp, pocketConfig, diceConfig, catalogById = new Map()) {
  const isAccount = profile.kind === "account";
  const starterUnlocked = isPocketUnlocked(profile);
  const { bookState, milestoneMeta, book, bookEval, pocket: pocketView, adventure, luckVisible } =
    bookSessionFor(profile, catalogById, timestamp);
  const { owned } = collectionSets(profile.collection, catalogById);

  // v4: 022 is a vault — it only accrues while placed in Book! (the legacy view comes from its VaultView).
  const pocket = {
    ...pocketView,
    starterUnlocked,
    activeInBook: Boolean(book.hasPocket),
    ownsCard: owned.has(STARTER_CARD_ID),
  };
  return {
    authenticated: true,
    user: {
      id: profile.id,
      kind: profile.kind,
      username: profile.username,
      isAdmin: isAccount && isAdminUsername(profile.username),
      createdAt: profile.createdAt ?? null,
    },
    coins: profile.coins,
    // Luck always accrues in v4; 013 in Book! only makes the meter visible (`luckVisible`).
    luck: clampLuck(profile.luck ?? 0),
    luckVisible: Boolean(luckVisible),
    passbookActive: Boolean(book.hasPassbook),
    paladinActive: Boolean(book.hasPaladin),
    starterClaimed: starterUnlocked,
    toraemonVariant: toraemonVariantOf(profile),
    pocket,
    dice: diceViewFor(profile, book, diceConfig, timestamp, owned),
    bookState,
    book,
    adventure,
    paidPacksCount: milestoneMeta.paidPacksCount,
    pendingMilestones: milestoneMeta.pendingMilestones,
    legacyJoin: profile.legacyJoin && typeof profile.legacyJoin === "object" ? { ...profile.legacyJoin } : null,
    extensions: sanitizeExtensions(profile.extensions) ?? {},
    coinRate: coinRatePayload(pocketConfig),
    lastCoinAt: isoTime(profile.coinAccrualAt),
    serverTime: isoTime(timestamp),
  };
}

function activeProfile(state) {
  if (!state || !state.activeProfileId) return null;
  return state.profiles?.[state.activeProfileId] ?? null;
}

function requireActive(state) {
  const profile = activeProfile(state);
  if (!profile) throw new GameApiError(ERROR_MESSAGES.AUTH_REQUIRED, { status: 401, code: "AUTH_REQUIRED" });
  return profile;
}

const DEFAULT_ENDGAME_PACKS = endgamePackConfigs();

function findPack(packs, id, endgamePacks = DEFAULT_ENDGAME_PACKS) {
  const key = String(id);
  if (key === TEN_DRAW_PACK.id) return TEN_DRAW_PACK;
  return findSharedPack(packs, key) ?? findSharedPack(endgamePacks, key);
}

function buildLocalAdminStats(state, catalog, timestamp, packs = DEFAULT_PACKS) {
  const catalogById = new Map(catalog.map((c) => [c.id, c]));
  const collectibleCount = catalog.filter((c) => c.type !== "gm").length;
  const profiles = Object.values(state.profiles || {});

  let registeredUsers = 0;
  let guestUsers = 0;
  let totalCoinsInCirculation = 0;
  let totalOpenings = 0;
  let totalCardsDrawn = 0;
  let totalAltPulls = 0;
  let totalCoinsSpent = 0;

  const packStats = new Map(
    packs.map((p) => [p.id, { packId: p.id, name: p.name, openings: 0, cardsDrawn: 0, altPulls: 0, coinsSpent: 0 }]),
  );
  const rankCounts = new Map(RANK_ORDER.map((r) => [r, { rank: r, count: 0, altCount: 0 }]));
  const cardCounts = new Map();
  const discoveredGlobal = new Set();
  const dailyMap = new Map();
  const recentOpenings = [];
  const players = [];

  for (let d = 13; d >= 0; d--) {
    const dt = new Date(timestamp - d * 86_400_000).toISOString().slice(0, 10);
    dailyMap.set(dt, { date: dt, openings: 0, altPulls: 0, coinsSpent: 0 });
  }

  for (const p of profiles) {
    if (p.kind === "account") registeredUsers += 1;
    else guestUsers += 1;
    totalCoinsInCirculation += Number(p.coins || 0);

    const uniqueOwned = new Set();
    const altOwned = new Set();
    for (const [k, copies] of Object.entries(p.collection || {})) {
      if (Number(copies) <= 0) continue;
      const [cid, variant] = k.split("|");
      const meta = catalogById.get(cid);
      if (meta?.type === "gm") continue;
      uniqueOwned.add(cid);
      discoveredGlobal.add(cid);
      if (variant === "alt") altOwned.add(cid);
    }

    const pOpenings = Array.isArray(p.openings) ? p.openings : [];
    players.push({
      id: p.id,
      username: p.username || `游客-${p.id.slice(-6)}`,
      kind: p.kind,
      isAdmin: p.kind === "account" && isAdminUsername(p.username),
      coins: Number(p.coins || 0),
      uniqueCards: uniqueOwned.size,
      altCards: altOwned.size,
      openings: pOpenings.length,
      createdAt: isoTime(p.createdAt || timestamp),
    });

    for (const rec of pOpenings) {
      totalOpenings += 1;
      totalCoinsSpent += Number(rec.cost || 0);
      const rawTs = typeof rec.createdAt === "string" ? Date.parse(rec.createdAt) : Number(rec.createdAt);
      const dayKey = new Date(Number.isFinite(rawTs) ? rawTs : timestamp).toISOString().slice(0, 10);
      const dayBucket = dailyMap.get(dayKey);
      if (dayBucket) {
        dayBucket.openings += 1;
        dayBucket.coinsSpent += Number(rec.cost || 0);
      }

      const ps = packStats.get(rec.packId) ?? {
        packId: rec.packId,
        name:
          rec.packId === STARTER_PACK.id
            ? STARTER_PACK.name
            : (findMilestonePack(rec.packId)?.name || findPack(packs, rec.packId)?.name || rec.packId),
        openings: 0,
        cardsDrawn: 0,
        altPulls: 0,
        coinsSpent: 0,
      };
      ps.openings += 1;
      ps.coinsSpent += Number(rec.cost || 0);

      let recAlt = 0;
      let recSS = 0;
      const drawnCards = [];

      for (const draw of rec.cards || []) {
        const cid = String(draw.id);
        const cardMeta = catalogById.get(cid);
        const isAlt = draw.variant === "alt";
        totalCardsDrawn += 1;
        ps.cardsDrawn += 1;
        if (isAlt) {
          totalAltPulls += 1;
          ps.altPulls += 1;
          recAlt += 1;
          if (dayBucket) dayBucket.altPulls += 1;
        }
        const rank = String(cardMeta?.rank || "H").toUpperCase();
        if (rank === "SS") recSS += 1;
        if (rankCounts.has(rank)) {
          const rb = rankCounts.get(rank);
          rb.count += 1;
          if (isAlt) rb.altCount += 1;
        }
        const prevCard = cardCounts.get(cid) ?? {
          id: cid,
          number: cardMeta?.number || cid,
          name: cardMeta?.name || cid,
          rank: cardMeta?.rank || "—",
          type: cardMeta?.type || "item",
          count: 0,
          altCount: 0,
        };
        prevCard.count += 1;
        if (isAlt) prevCard.altCount += 1;
        cardCounts.set(cid, prevCard);

        drawnCards.push({
          id: cid,
          number: cardMeta?.number || cid,
          name: cardMeta?.name || cid,
          rank: cardMeta?.rank || "—",
          variant: draw.variant,
          ...(draw?.stereo === true ? { stereo: true } : {}),
        });
      }
      packStats.set(rec.packId, ps);

      recentOpenings.push({
        openingId: rec.openingId,
        player: p.username || `游客-${p.id.slice(-6)}`,
        packId: rec.packId,
        packName:
          rec.packId === STARTER_PACK.id
            ? STARTER_PACK.name
            : (findMilestonePack(rec.packId)?.name || findPack(packs, rec.packId)?.name || rec.packId),
        cost: Number(rec.cost || 0),
        altCount: recAlt,
        ssCount: recSS,
        cards: drawnCards,
        createdAt: isoTime(rec.createdAt || timestamp),
        ts: Number(rec.createdAt || timestamp),
      });
    }
  }

  recentOpenings.sort((a, b) => b.ts - a.ts);
  players.sort((a, b) => b.openings - a.openings || b.uniqueCards - a.uniqueCards);
  const topCards = Array.from(cardCounts.values())
    .sort((a, b) => b.count - a.count || b.altCount - a.altCount)
    .slice(0, 12);

  return {
    mode: "local",
    generatedAt: isoTime(timestamp),
    overview: {
      totalUsers: profiles.length,
      registeredUsers,
      guestUsers,
      totalOpenings,
      totalCardsDrawn,
      totalAltPulls,
      altRatePct: totalCardsDrawn > 0 ? Number(((totalAltPulls / totalCardsDrawn) * 100).toFixed(2)) : 0,
      expectedAltRatePct: Number((DEFAULT_ALT_ART_PROBABILITY * 100).toFixed(2)),
      totalCoinsSpent,
      totalCoinsInCirculation,
      uniqueCardsDiscovered: discoveredGlobal.size,
      collectibleCount,
    },
    packBreakdown: Array.from(packStats.values()).map((ps) => ({
      ...ps,
      sharePct: totalOpenings > 0 ? Number(((ps.openings / totalOpenings) * 100).toFixed(1)) : 0,
    })),
    rarityDistribution: Array.from(rankCounts.values()).map((rb) => ({
      ...rb,
      sharePct: totalCardsDrawn > 0 ? Number(((rb.count / totalCardsDrawn) * 100).toFixed(1)) : 0,
    })),
    dailyActivity: Array.from(dailyMap.values()),
    topCards,
    players: players.slice(0, 30),
    recentOpenings: recentOpenings.slice(0, 25).map(({ ts, ...rest }) => rest),
  };
}

export function createLocalGameApi({
  cards = bundledCards,
  storageTimeoutMs = 0,
  store = createSnapshotStore(LOCAL_SCOPE, { sealed: true, storageTimeoutMs }),
  legacyStore = createSnapshotStore(LEGACY_V1_SCOPE, { readOnly: true, storageTimeoutMs }),
  activationLookup = lookupLocalActivationCode,
  now = Date.now,
  random = Math.random,
  getPlatformNickname = null,
  altArtProbability = DEFAULT_ALT_ART_PROBABILITY,
  packCosts = undefined,
  pocketIntervalMs = TORAEMON_POCKET.intervalMs,
  pocketCoinsPerCharge = TORAEMON_POCKET.coinsPerCharge,
  pocketMaxCharges = TORAEMON_POCKET.maxCharges,
  diceIntervalMs = RISK_DICE_CHARGE.intervalMs,
  diceMaxCharges = RISK_DICE_CHARGE.maxCharges,
  diceOwnedIntervalMs = RISK_DICE_CHARGE.ownedIntervalMs,
  diceOwnedMaxCharges = RISK_DICE_CHARGE.ownedMaxCharges,
} = {}) {
  const catalog = normalizeCards(cards);
  const catalogById = new Map(catalog.map((c) => [c.id, c]));
  const packs = packConfigs(packCosts);
  const pocketConfig = {
    intervalMs: pocketIntervalMs,
    coinsPerCharge: pocketCoinsPerCharge,
    maxCharges: pocketMaxCharges,
  };
  const diceConfig = {
    intervalMs: diceIntervalMs,
    maxCharges: diceMaxCharges,
    ownedIntervalMs: diceOwnedIntervalMs,
    ownedMaxCharges: diceOwnedMaxCharges,
  };

  function trimProfileIdempotency(profile, maxKeys = 100) {
    if (!profile?.idempotency || typeof profile.idempotency !== "object") return;
    const keys = Object.keys(profile.idempotency);
    if (keys.length <= maxKeys) return;
    const kept = {};
    for (const key of keys) {
      const rec = profile.idempotency[key];
      if (rec?.packId === STARTER_PACK.id || findMilestonePack(rec?.packId)) {
        kept[key] = rec;
      }
    }
    for (const key of keys.slice(-maxKeys)) {
      kept[key] = profile.idempotency[key];
    }
    profile.idempotency = kept;
  }

  function readStatus() {
    return typeof store.lastReadStatus === "function"
      ? store.lastReadStatus()
      : { idb: "ok", mirror: "ok", tampered: [], winner: null };
  }

  function normalizeToyProfile(profile, localProfile = null) {
    const previous = islandPass(localProfile?.bookState?.islandPass);
    const current = profile.bookState?.islandPass;
    const trusted = previous && (PRESET_ISLAND_NAMES.includes(previous.name) || previous.name === localProfile.toyNickname);
    let pass = current;
    // A name from our own list is safe to show whoever exported the card.
    const preset = !trusted && current && PRESET_ISLAND_NAMES.includes(current.name) ? islandPass(current) : null;
    if (preset) pass = preset;
    else if (current) {
      const portrait = trusted ? previous.portrait : PORTRAIT_IDS[Math.floor(random() * PORTRAIT_IDS.length)];
      pass = trusted ? previous : { name: PORTRAIT_NAMES[portrait], portrait };
    }
    const toyNickname = pass && !PRESET_ISLAND_NAMES.includes(pass.name) ? pass.name : undefined;
    if (profile.kind === "guest" && profile.username == null && profile.usernameNorm == null && profile.passwordHash == null &&
        profile.toyNickname === toyNickname && current?.name === pass?.name && current?.portrait === pass?.portrait) {
      return profile;
    }
    const next = { ...profile, kind: "guest", username: null, usernameNorm: null, passwordHash: null };
    if (current) next.bookState = { ...profile.bookState, islandPass: pass };
    if (toyNickname) next.toyNickname = toyNickname;
    else delete next.toyNickname;
    return next;
  }

  function normalizeStoredToyProfiles(state) {
    if (!getPlatformNickname || !state) return false;
    let changed = false;
    for (const [id, profile] of Object.entries(state.profiles)) {
      if (!profile || typeof profile !== "object") continue;
      const normalized = normalizeToyProfile(profile, profile);
      if (normalized !== profile) {
        state.profiles[id] = normalized;
        changed = true;
      }
    }
    return changed;
  }

  async function loadState() {
    const raw = await store.get();
    if (!raw) {
      // One-time adoption for players who already ran the Book! edition before
      // the scopes were split: their save sits under "local" but already
      // carries Book! state. First-edition saves (no Book! state) stay put.
      const status = readStatus();
      if (status.idb !== "error" && status.tampered.length === 0) {
        const legacyRaw = await legacyStore.get().catch(() => null);
        const legacy = migrateState(legacyRaw);
        if (legacy && stateEdition(legacy) === 2) {
          normalizeStoredToyProfiles(legacy);
          return { state: legacy, wasMigrated: true, adopted: true };
        }
      }
    }
    const migrated = migrateState(raw);
    const identityChanged = normalizeStoredToyProfiles(migrated);
    const wasMigrated = identityChanged || Boolean(raw && migrated && raw.version !== 2);
    return { state: migrated, wasMigrated };
  }

  /** Never lay a blank save over storage that could not be read. */
  function assertSafeToCreate(options = {}) {
    if (options.acceptFreshCard) return;
    const status = readStatus();
    if (status.tampered.length > 0) {
      throw new GameApiError("记忆卡封印受损：本机存档被改动过，已拒绝读取。", {
        status: 409,
        code: "SAVE_TAMPERED",
        details: status,
      });
    }
    if (status.idb === "error" && status.mirror !== "ok") {
      throw new GameApiError("记忆卡读取失败：浏览器存储暂时无法访问，为避免覆盖旧进度已暂停新建存档。", {
        status: 503,
        code: "STORAGE_UNREADABLE",
        details: status,
      });
    }
  }

  async function saveState(state, { force = false } = {}) {
    state.revision = (state.revision ?? 0) + 1;
    // A local commit is stable across exports. GI2 export time and charges
    // can change the encoded bytes without a new play action.
    if (getPlatformNickname && activeProfile(state)) {
      const profile = activeProfile(state);
      profile.toyCommitId = randomId();
      if (state.revision === 1 && isUnstartedBookGuest(profile)) {
        profile.toyEmptyBook = sha256Hex(JSON.stringify(profile.bookState));
      }
    }
    const write = await store.put(state, { force });
    // A local opening mutates the in-memory object before the API builds its
    // response. Do not report success when neither the IDB row nor the
    // localStorage mirror confirmed the write; a refresh would otherwise roll
    // the player back while the current tab appears to have paid/drawn.
    if (!write || write.blocked || (write.idb !== true && write.mirror !== true)) {
      throw new GameApiError("记忆卡写入失败：本次操作未能保存，请稍后重试。", {
        status: 503,
        code: "STORAGE_WRITE_FAILED",
        details: write,
      });
    }
  }

  function assertLocalVersion(state, expected) {
    const profile = state && activeProfile(state);
    if (!profile || profile.id !== expected.profileId || state.revision !== expected.revision ||
        (profile.toyCommitId ?? null) !== (expected.localCommitId ?? null)) {
      throw new GameApiError("本机进度刚刚发生变化，请重新对比后再选择。", {
        code: "SAVE_CHANGED", status: 409,
      });
    }
  }

  async function transaction(operation) {
    return withScopeLock(LOCAL_SCOPE, async () => {
      const { state, wasMigrated } = await loadState();
      const result = await operation(state, { wasMigrated });
      if (result?.state) {
        await saveState(result.state, { force: Boolean(result.force) });
        if (result.includeCommit) result.value.savedCommitId = activeProfile(result.state)?.toyCommitId;
      }
      return result?.value ?? result;
    }, { waitTimeoutMs: storageTimeoutMs });
  }

  function collectionView(current) {
    const entries = Object.entries(current.collection).map(([key, copies]) => {
      const [id, variant] = key.split("|");
      return { cardId: id, card: cardForResponse(catalogById.get(id), variant, id), variant, isAltArt: variant === "alt", copies: Number(copies) };
    });
    return { cards: entries, count: entries.length, totalCopies: entries.reduce((sum, entry) => sum + entry.copies, 0) };
  }

  function historyView(current) {
    const openings = current.openings.slice().reverse().map((record) => {
      const draws = Array.isArray(record.cards) ? record.cards : [];
      const bonus = Array.isArray(record.bonusDraws) ? record.bonusDraws : [];
      const baseCount = draws.filter((draw) => !draw?.extra).length;
      const pack =
        record.packId === STARTER_PACK.id
          ? STARTER_PACK
          : (findMilestonePack(record.packId) ?? findPack(packs, record.packId) ?? { id: record.packId, name: record.packId, cost: record.cost, cardsPerPack: baseCount, filter: "all" });
      const opening = {
        openingId: record.openingId,
        idempotencyKey: record.idempotencyKey,
        pack: packView(pack, altArtProbability, { cost: record.cost, cardsPerPack: baseCount }),
        cost: record.cost,
        cards: [...draws, ...bonus].map((draw) => cardForResponse(
          catalogById.get(String(draw.id)),
          draw.variant,
          String(draw.id),
          { stereo: draw.stereo, extra: draw.extra, extraSource: draw.extraSource, bonusFrom: draw.bonusFrom },
        )),
        createdAt: isoTime(record.createdAt),
      };
      const seriesRewards = hydrateSeriesCompletionRewards(record.seriesCompletionRewards, catalogById);
      if (seriesRewards.length > 0) opening.seriesCompletionRewards = seriesRewards;
      if (pack.id === STARTER_PACK.id) opening.welcomeReward = nonNegativeInteger(record.welcomeReward);
      return opening;
    });
    return { openings };
  }

  // Read session, album and journal from the same revision. In particular,
  // refreshing after a purchase should not read/verify the entire save three times.
  function sessionView(profile, timestamp, withLibrary) {
    const session = sessionPayload(profile, timestamp, pocketConfig, diceConfig, catalogById);
    return withLibrary ? { session, collection: collectionView(profile), history: historyView(profile) } : session;
  }

  async function currentSession({ create = false, acceptFreshCard = false, withLibrary = false } = {}) {
    return transaction(async (state, { wasMigrated }) => {
      const timestamp = nowMs(now);
      if (!state && create) {
        assertSafeToCreate({ acceptFreshCard });
        const fresh = emptyStoreState(timestamp);
        const profile = activeProfile(fresh);
        return { state: fresh, value: sessionView(profile, timestamp, withLibrary) };
      }
      if (!state) {
        return {
          value: {
            authenticated: false,
            user: null,
            coins: 0,
            starterClaimed: false,
            toraemonVariant: null,
            pocket: computePocketState({ unlocked: false, now: timestamp, ...pocketConfig }),
            dice: computeDiceState({ diceAccrualAt: null, now: timestamp, ownsDice: false, ...diceConfigFor(diceConfig, false) }),
            coinRate: coinRatePayload(pocketConfig),
            serverTime: isoTime(timestamp),
          },
        };
      }
      let dirty = wasMigrated;
      let profile = activeProfile(state);
      if (!profile && create) {
        profile = createProfile({ timestamp });
        state.profiles[profile.id] = profile;
        state.activeProfileId = profile.id;
        dirty = true;
      }
      if (!profile) {
        return {
          value: {
            authenticated: false,
            user: null,
            coins: 0,
            starterClaimed: false,
            toraemonVariant: null,
            pocket: computePocketState({ unlocked: false, now: timestamp, ...pocketConfig }),
            dice: computeDiceState({ diceAccrualAt: null, now: timestamp, ownsDice: false, ...diceConfigFor(diceConfig, false) }),
            coinRate: coinRatePayload(pocketConfig),
            serverTime: isoTime(timestamp),
          },
        };
      }
      // Normalization / migration / pack-unlock gifts changed the stored Book! state: persist it.
      if (ensureProfileBookState(profile, catalogById, timestamp).changed) dirty = true;
      const payload = sessionView(profile, timestamp, withLibrary);
      // Only write back to IndexedDB/localStorage if state was actually created or migrated!
      return dirty ? { state, value: payload } : { value: payload };
    });
  }

  function openingResponse(record, pack, profile, replayed, timestamp, luckMeta = null) {
    const draws = Array.isArray(record.cards) ? record.cards : [];
    const bonus = Array.isArray(record.bonusDraws) ? record.bonusDraws : [];
    const baseCount = draws.filter((draw) => !draw?.extra).length;
    const sess = sessionPayload(profile, timestamp, pocketConfig, diceConfig, catalogById);
    const extras = settledOpeningFields(record);
    extras.seriesCompletionRewards = hydrateSeriesCompletionRewards(extras.seriesCompletionRewards, catalogById);
    const response = {
      openingId: record.openingId,
      idempotencyKey: record.idempotencyKey,
      replayed,
      pack: packView(pack, altArtProbability, { cost: record.cost, cardsPerPack: baseCount }),
      // Main draws (叠张 extras carry `extra: true`), then Book!-born bonus cards (`bonusFrom`).
      cards: [...draws, ...bonus].map((draw) =>
        cardForResponse(catalogById.get(String(draw.id)), draw.variant, String(draw.id), draw),
      ),
      coins: sess.coins,
      luck: sess.luck,
      passbookActive: sess.passbookActive,
      paladinActive: sess.paladinActive,
      starterClaimed: sess.starterClaimed,
      toraemonVariant: sess.toraemonVariant,
      pocket: sess.pocket,
      dice: sess.dice,
      book: sess.book,
      paidPacksCount: sess.paidPacksCount,
      pendingMilestones: sess.pendingMilestones,
      freePackUsed: Boolean(record.freePackUsed),
      ...extras,
      extraDraws: draws.length - baseCount,
      // Net wallet change of this opening (price, Book! instant coins, relics).
      // The starter's one-time welcome gift is reported separately as `welcomeReward`.
      coinDelta: Number.isFinite(Number(record.coinDelta)) ? Number(record.coinDelta) : -finiteInt(record.cost),
      session: sess,
    };
    if (luckMeta && !replayed) {
      response.luckBefore = luckMeta.luckBefore;
      response.luckDelta = luckMeta.luckDelta;
      response.luckUnlocked = luckMeta.luckUnlocked;
      response.luckReset = luckMeta.luckReset;
      response.hitJackpot = luckMeta.hitJackpot;
      response.consumedMaxLuck = luckMeta.consumedMaxLuck;
      response.passbookBonus = luckMeta.passbookBonus;
      response.floorTotal = luckMeta.floorTotal;
      response.floorContributors = luckMeta.floorContributors;
    }
    if (pack.id === STARTER_PACK.id) response.welcomeReward = nonNegativeInteger(record.welcomeReward);
    return response;
  }

  /** Persists a settled pack (any kind) onto the profile: wallet, luck, copies. */
  function applySettledPack(profile, settled) {
    const before = Math.max(0, Number(profile.coins) || 0);
    profile.collection = applyCollectionDelta(profile.collection, settled.collectionDelta);
    profile.coins = Math.max(0, before + finiteInt(settled.coinDelta));
    profile.luck = clampLuck(settled.nextLuck ?? profile.luck ?? 0);
    return profile.coins - before;
  }

  /** Memory codes still encode the legacy pocket anchor: derive it from the 022 vault. */
  function stateForMemoryCode(state, timestamp) {
    const profile = activeProfile(state);
    if (!profile?.bookState?.vaults?.[STARTER_CARD_ID]) return state;
    const copy = { ...profile, bookState: JSON.parse(JSON.stringify(profile.bookState)) };
    const { pocket } = bookSessionFor(copy, catalogById, timestamp);
    const charges = Math.max(0, Math.min(TORAEMON_POCKET.maxCharges, finiteInt(pocket?.charges)));
    copy.coinAccrualAt = timestamp - charges * TORAEMON_POCKET.intervalMs;
    return { ...state, profiles: { ...state.profiles, [profile.id]: copy } };
  }

  /** Normalized Book! + the API context every v4 rule call needs. */
  function ruleContext(profile, timestamp) {
    const { bookState } = ensureProfileBookState(profile, catalogById, timestamp);
    const meta = profileMilestoneMeta(profile);
    return {
      bookState,
      meta,
      ctx: {
        bookState,
        collection: profile.collection,
        catalog,
        catalogById,
        coins: Math.max(0, Number(profile.coins) || 0),
        luck: clampLuck(profile.luck ?? 0),
        paidPacksCount: meta.paidPacksCount,
        now: timestamp,
        random,
      },
    };
  }

  async function call(path, options = {}) {
    try {
      return await dispatch(path, options);
    } catch (err) {
      throw toApiError(err);
    }
  }

  async function dispatch(path, options = {}) {
    const route = apiPath(path);
    const method = String(options.method ?? "GET").toUpperCase();

    if (getPlatformNickname && method === "POST" && (route === "auth/register" || route === "auth/login")) {
      throw new GameApiError("请使用哔哩哔哩账号。", { status: 403, code: "PLATFORM_IDENTITY_REQUIRED" });
    }
    if (method === "GET" && (route === "auth/me" || route === "me" || route === "session" || route === "state")) {
      return currentSession();
    }
    if (method === "POST" && route === "local/resume") {
      return currentSession({ create: true, withLibrary: true });
    }
    if (method === "POST" && route === "auth/guest") {
      const body = bodyObject(options.body);
      if (getPlatformNickname && body.newCloudAccount === true && body.expectedLocal) {
        return transaction(async (state) => {
          assertLocalVersion(state, body.expectedLocal);
          await store.saveRollback(state);
          const backup = await store.getRollback();
          assertLocalVersion(backup, body.expectedLocal);
          const fresh = emptyStoreState(nowMs(now));
          fresh.revision = state.revision;
          const guest = activeProfile(fresh);
          sessionView(guest, nowMs(now), true);
          guest.toyEmptyBook = sha256Hex(JSON.stringify(guest.bookState));
          return { state: fresh, force: true, value: { created: true } };
        });
      }
      return currentSession({ create: true, acceptFreshCard: body.acceptFreshCard === true });
    }

    // Explicit lifecycle boundary for offline Book! accrual. GET/session never
    // creates this marker, so online polling cannot repeatedly write the save.
    if (method === "POST" && route === "book/offline") {
      const body = bodyObject(options.body);
      const phase = String(body.phase || "");
      if (phase !== "hidden" && phase !== "visible") {
        throw new GameApiError("Invalid offline lifecycle phase", { status: 400, code: "INVALID_OFFLINE_PHASE" });
      }
      return transaction(async (state) => {
        const current = requireActive(state);
        const timestamp = nowMs(now);
        const ensured = ensureProfileBookState(current, catalogById, timestamp);
        const outcome = applyBookVisibility(ensured.bookState, phase, {
          collection: current.collection,
          catalog,
          catalogById,
          now: timestamp,
          coins: Math.max(0, Number(current.coins) || 0),
          luck: clampLuck(current.luck ?? 0),
          random,
        }) || { changed: false };
        const dirty = ensured.changed || Boolean(outcome.changed);
        current.bookState = ensured.bookState;
        if (outcome.changed) current.updatedAt = timestamp;
        return {
          ...(dirty ? { state } : {}),
          value: { session: sessionPayload(current, timestamp, pocketConfig, diceConfig, catalogById), changed: Boolean(outcome.changed) },
        };
      });
    }

    if (method === "POST" && route === "legacy/join") {
      const body = bodyObject(options.body);
      let source;
      if (typeof body.payload === "string" && body.payload.trim()) {
        const parsed = parseSavePayload(body.payload);
        if (saveEditionOf(parsed) !== 1) {
          throw new GameApiError("这是 Book! 版记忆卡，请直接在记忆卡中读取，无需申请加入补给。", { status: 400, code: "NOT_LEGACY_SAVE" });
        }
        source = describeLegacyPayload(parsed);
      } else {
        source = describeLegacyProfile(activeLegacyProfile(await legacyStore.get().catch(() => null)));
      }
      if (!source) {
        throw new GameApiError("没有找到第一版的收集进度。", { status: 404, code: "LEGACY_NOT_FOUND" });
      }
      return transaction(async (state) => {
        const timestamp = nowMs(now);
        if (body.firstArrival) {
          // Re-read and value the active V1 save. The launcher supplies an
          // expectation, never an amount to credit. Do not attach the grant
          // to a V2 profile created in a different tab during the hand-off.
          const expected = body.firstArrival;
          const guest = state && activeProfile(state);
          const correctTarget = expected.guestId
            ? guest?.id === expected.guestId && isUnstartedBookGuest(guest) && Object.keys(state.profiles).length === 1
            : !state;
          if (!correctTarget || body.payload || source.fingerprint !== expected.fingerprint || source.grant.total !== expected.total) {
            throw new GameApiError("存档已变化，请回到经典版核对启程礼后再切换。", { status: 409, code: "LEGACY_PREVIEW_CHANGED" });
          }
          if (!state) {
            assertSafeToCreate();
            state = emptyStoreState(timestamp);
          }
        }
        const current = requireActive(state);
        if (current.legacyJoin) {
          throw new GameApiError("这份记忆卡已经领取过加入补给。", { status: 409, code: "LEGACY_ALREADY_JOINED" });
        }
        state.legacyClaims = state.legacyClaims && typeof state.legacyClaims === "object" ? state.legacyClaims : {};
        if (state.legacyClaims[source.fingerprint]) {
          throw new GameApiError("这份第一版存档已经为本机的另一份记忆卡兑换过补给。", { status: 409, code: "LEGACY_ALREADY_CLAIMED" });
        }
        const grantCoins = source.grant.total;
        current.coins = Number(current.coins || 0) + grantCoins;
        current.legacyJoin = {
          fingerprint: source.fingerprint,
          grantCoins,
          uniqueCards: source.uniqueCards,
          altCards: source.altCards,
          totalCopies: source.totalCopies,
          joinedAt: timestamp,
        };
        current.updatedAt = timestamp;
        state.legacyClaims[source.fingerprint] = { profileId: current.id, at: timestamp, coins: grantCoins };
        return {
          state,
          value: {
            joined: true,
            grantCoins,
            legacy: source,
            session: sessionPayload(current, timestamp, pocketConfig, diceConfig, catalogById),
          },
        };
      });
    }

    if (method === "POST" && (route === "recovery/preview" || route === "recovery/redeem")) {
      const body = bodyObject(options.body);
      const norm = normalizeActivationCode(body.code);
      const hit = norm ? activationLookup(norm) : null;
      if (!hit) {
        throw new GameApiError("激活码无效，请核对管理员提供的完整激活码。", { status: 404, code: "RECOVERY_CODE_INVALID" });
      }
      return withDeviceActivationLedger(hit.hash, (alreadyRedeemed) => transaction(async (state) => {
        const current = requireActive(state);
        const timestamp = nowMs(now);
        const ledger = state.redeemedCodes && typeof state.redeemedCodes === "object" ? state.redeemedCodes : {};
        if (ledger[hit.hash] || alreadyRedeemed) {
          throw new GameApiError("这枚激活码已在本机使用过。", { status: 409, code: "RECOVERY_CODE_USED" });
        }
        if (route === "recovery/preview") {
          return { value: { valid: true, coins: hit.coins, tierLabel: hit.tierLabel, codeHint: hit.codeHint, scope: "device" } };
        }
        current.coins = Number(current.coins || 0) + hit.coins;
        current.updatedAt = timestamp;
        state.redeemedCodes = { ...ledger, [hit.hash]: { profileId: current.id, coins: hit.coins, at: timestamp } };
        return {
          state,
          value: {
            redeemed: true,
            coins: hit.coins,
            tierLabel: hit.tierLabel,
            codeHint: hit.codeHint,
            session: sessionPayload(current, timestamp, pocketConfig, diceConfig, catalogById),
          },
        };
      }));
    }

    if (method === "POST" && route === "auth/register") {
      const body = bodyObject(options.body);
      const username = normalizeUsername(body.username);
      if (!username) throw new GameApiError(ERROR_MESSAGES.INVALID_USERNAME, { status: 400, code: "INVALID_USERNAME" });
      if (!validatePassword(body.password)) throw new GameApiError(ERROR_MESSAGES.INVALID_PASSWORD, { status: 400, code: "INVALID_PASSWORD" });
      const norm = usernameKey(username);
      const passwordHash = await hashLocalPassword(body.password);

      return transaction(async (existingState) => {
        const timestamp = nowMs(now);
        const state = existingState ?? { version: 2, activeProfileId: null, profiles: {}, revision: 0 };
        const taken = Object.values(state.profiles).some((p) => p.kind === "account" && p.usernameNorm === norm);
        if (taken) throw new GameApiError(ERROR_MESSAGES.USERNAME_TAKEN, { status: 409, code: "USERNAME_TAKEN" });

        const current = activeProfile(state);
        let profile;
        if (current && current.kind === "guest") {
          current.kind = "account";
          current.username = username;
          current.usernameNorm = norm;
          current.passwordHash = passwordHash;
          current.updatedAt = timestamp;
          profile = current;
        } else {
          profile = createProfile({ kind: "account", username, passwordHash, timestamp });
          state.profiles[profile.id] = profile;
        }
        state.activeProfileId = profile.id;
        return { state, value: sessionPayload(profile, timestamp, pocketConfig, diceConfig, catalogById) };
      });
    }

    if (method === "POST" && route === "auth/login") {
      const body = bodyObject(options.body);
      const identifier = typeof body.username === "string" ? body.username : body.identifier;
      const username = normalizeUsername(identifier);
      if (!username || !validatePassword(body.password)) {
        throw new GameApiError(ERROR_MESSAGES.INVALID_CREDENTIALS, { status: 401, code: "INVALID_CREDENTIALS" });
      }
      const norm = usernameKey(username);
      return transaction(async (state) => {
        const timestamp = nowMs(now);
        const found = state
          ? Object.values(state.profiles).find((p) => p.kind === "account" && p.usernameNorm === norm)
          : null;
        if (!found || !(await verifyLocalPassword(body.password, found.passwordHash))) {
          throw new GameApiError(ERROR_MESSAGES.INVALID_CREDENTIALS, { status: 401, code: "INVALID_CREDENTIALS" });
        }
        state.activeProfileId = found.id;
        return { state, value: sessionPayload(found, timestamp, pocketConfig, diceConfig, catalogById) };
      });
    }

    if (method === "POST" && route === "auth/logout") {
      return transaction(async (state) => {
        if (!state) return { value: { ok: true } };
        state.activeProfileId = null;
        return { state, value: { ok: true } };
      });
    }

    if (method === "GET" && (route === "cards" || route === "cards/catalog")) {
      return { cards: catalog, count: catalog.length };
    }
    if (method === "GET" && route === "packs") {
      return { defaultOrder: packs.map((pack) => pack.id), packs: packs.map((pack) => packView(pack, altArtProbability)) };
    }

    if (method === "GET" && route === "admin/stats") {
      return transaction(async (state) => {
        const profile = requireActive(state);
        if (profile.kind !== "account" || !isAdminUsername(profile.username)) {
          throw new GameApiError(ERROR_MESSAGES.ADMIN_REQUIRED, { status: 403, code: "ADMIN_REQUIRED" });
        }
        const timestamp = nowMs(now);
        return { value: buildLocalAdminStats(state, catalog, timestamp, packs) };
      });
    }

    if (method === "POST" && (route === "starter/open" || route === "packs/starter/open")) {
      const body = bodyObject(options.body);
      const headerKey = headerValue(options.headers, "Idempotency-Key");
      const candidateKey = headerKey ?? body.idempotencyKey;
      if (candidateKey !== undefined && (typeof candidateKey !== "string" || !/^[\x21-\x7e]{1,128}$/u.test(candidateKey))) {
        throw new GameApiError("Idempotency-Key must be 1-128 visible ASCII characters", { status: 400, code: "INVALID_IDEMPOTENCY_KEY" });
      }
      const idempotencyKey = candidateKey ?? `starter-${randomId()}`;
      return transaction(async (state) => {
        const current = requireActive(state);
        const timestamp = nowMs(now);
        if (body.expectedUserId !== undefined && body.expectedUserId !== current.id) {
          throw new GameApiError("Account changed before purchase", { status: 409, code: "SESSION_CHANGED" });
        }
        const existingStarter = current.openings.find(starterOpeningHasA22);
        if (existingStarter) {
          current.starterClaimed = true;
          current.starterWelcomeGranted = true;
          return { state, value: openingResponse(existingStarter, STARTER_PACK, current, true, timestamp) };
        }
        const existingKey = current.idempotency[idempotencyKey];
        if (existingKey) {
          if (existingKey.packId !== STARTER_PACK.id) {
            throw new GameApiError("Idempotency-Key was already used for a different pack", { status: 409, code: "IDEMPOTENCY_CONFLICT" });
          }
          if (!starterOpeningHasA22(existingKey)) {
            throw new GameApiError(ERROR_MESSAGES.PACK_UNAVAILABLE, { status: 409, code: "PACK_UNAVAILABLE" });
          }
          current.starterClaimed = true;
          current.starterWelcomeGranted = true;
          return { state, value: openingResponse(existingKey, STARTER_PACK, current, true, timestamp) };
        }
        const draws = drawStarterPack(catalog, random, altArtProbability);
        if (!draws) throw new GameApiError(ERROR_MESSAGES.PACK_UNAVAILABLE, { status: 409, code: "PACK_UNAVAILABLE" });
        const welcomeReward = current.starterWelcomeGranted ? 0 : STARTER_WELCOME_COINS;
        // v4: the starter no longer drops 022 into Book! — tutorial step 2 does
        // that (and primes +10). Settling the pack moves the tutorial open → place.
        const { ctx, meta } = ruleContext(current, timestamp);
        const settled = settleOpenedPack({
          ...ctx,
          pack: STARTER_PACK,
          draws,
          paidPacksCountAfter: meta.paidPacksCount,
          chargeCost: 0,
          isPaid: false,
          updateLuck: false,
        });
        const coinDelta = applySettledPack(current, settled);
        const record = {
          openingId: randomId(),
          idempotencyKey,
          packId: STARTER_PACK.id,
          cost: 0,
          cards: settled.draws,
          bonusDraws: settled.bonusDraws,
          welcomeReward,
          ...settledOpeningFields(settled),
          coinDelta,
          createdAt: timestamp,
        };
        current.idempotency[idempotencyKey] = record;
        trimProfileIdempotency(current);
        current.openings.push(record);
        current.starterClaimed = true;
        current.starterWelcomeGranted = true;
        current.coins += welcomeReward;
        // Legacy anchor only (lastCoinAt / old saves); the 022 vault keeps its own time in bookState.
        current.coinAccrualAt = timestamp;
        current.updatedAt = timestamp;
        return { state, value: openingResponse(record, STARTER_PACK, current, false, timestamp) };
      });
    }

    // v4 adventure routes (contract §8): read → applyAdventureAction() → atomic write.
    // pocket/claim is the legacy alias of vaults/claim (harvests every ready vault).
    if (method === "POST" && ADVENTURE_ROUTES.includes(route)) {
      const body = bodyObject(options.body);
      return transaction(async (state) => {
        const current = requireActive(state);
        const timestamp = nowMs(now);
        if (body.expectedUserId !== undefined && body.expectedUserId !== current.id) {
          throw new GameApiError("Account changed before this action", { status: 409, code: "SESSION_CHANGED" });
        }
        if (getPlatformNickname && route === "intro/register") {
          const pass = islandPass(body);
          if (!pass || (!PRESET_ISLAND_NAMES.includes(pass.name) &&
              pass.name !== islandNameFromProfile(getPlatformNickname()) && pass.name !== current.toyNickname)) {
            throw new GameApiError("请选择预设昵称，或使用哔哩哔哩昵称。", { status: 400, code: "INVALID_PASS" });
          }
        }
        const { ctx, bookState } = ruleContext(current, timestamp);
        const result = applyAdventureAction(route, body, ctx);
        if (getPlatformNickname && route === "intro/register" && !PRESET_ISLAND_NAMES.includes(bookState.islandPass.name)) {
          // This marker comes from an SDK-verified registration in this store.
          current.toyNickname = bookState.islandPass.name;
        }
        const coinsBefore = ctx.coins;
        // Copies never go negative (throws COLLECTION_UNDERFLOW → nothing is saved).
        current.collection = applyCollectionDelta(current.collection, result.collectionDelta);
        current.coins = Math.max(0, coinsBefore + finiteInt(result.coinDelta));
        current.luck = clampLuck(result.nextLuck ?? current.luck ?? 0);
        current.bookState = bookState;
        current.updatedAt = timestamp;
        const session = sessionPayload(current, timestamp, pocketConfig, diceConfig, catalogById);
        const value = {
          ...result.response,
          coins: current.coins,
          coinDelta: current.coins - coinsBefore,
          luck: current.luck,
          session,
          serverTime: isoTime(timestamp),
        };
        if (route === "pocket/claim") {
          value.claimed = Boolean(result.response?.claimed);
          value.claimedCharges = finiteInt(result.response?.claimedCharges);
          value.earnedCoins = finiteInt(result.response?.earnedCoins);
          value.pocket = session.pocket;
        }
        return { state, value };
      });
    }

    const milestoneMatch = route.match(/^milestones\/([^/]+)\/open$/u);
    if (method === "POST" && milestoneMatch) {
      const milestonePack = findMilestonePack(milestoneMatch[1]);
      if (!milestonePack) throw new GameApiError("Unknown milestone pack", { status: 404, code: "PACK_NOT_FOUND" });
      const body = bodyObject(options.body);
      const headerKey = headerValue(options.headers, "Idempotency-Key");
      const candidateKey = headerKey ?? body.idempotencyKey;
      if (candidateKey !== undefined && (typeof candidateKey !== "string" || !/^[\x21-\x7e]{1,128}$/u.test(candidateKey))) {
        throw new GameApiError("Idempotency-Key must be 1-128 visible ASCII characters", { status: 400, code: "INVALID_IDEMPOTENCY_KEY" });
      }
      const idempotencyKey = candidateKey ?? `${milestonePack.id}-${randomId()}`;
      return transaction(async (state) => {
        const current = requireActive(state);
        const timestamp = nowMs(now);
        if (body.expectedUserId !== undefined && body.expectedUserId !== current.id) {
          throw new GameApiError("Account changed before claiming milestone", { status: 409, code: "SESSION_CHANGED" });
        }
        const existingMilestone = current.openings.find((entry) => entry.packId === milestonePack.id);
        if (existingMilestone) {
          // The replay's `dice` is the session's: 025 only rolls while placed in Book!.
          return {
            state,
            value: {
              ...openingResponse(existingMilestone, milestonePack, current, true, timestamp),
              milestoneId: milestonePack.id,
            },
          };
        }
        const existingKey = current.idempotency[idempotencyKey];
        if (existingKey) {
          if (existingKey.packId !== milestonePack.id) {
            throw new GameApiError("Idempotency-Key was already used for a different pack", { status: 409, code: "IDEMPOTENCY_CONFLICT" });
          }
          return { state, value: { ...openingResponse(existingKey, milestonePack, current, true, timestamp), milestoneId: milestonePack.id } };
        }
        const metaBefore = profileMilestoneMeta(current);
        if (!metaBefore.pendingMilestones.includes(milestonePack.id)) {
          throw new GameApiError(ERROR_MESSAGES.MILESTONE_NOT_ELIGIBLE, { status: 409, code: "MILESTONE_NOT_ELIGIBLE" });
        }
        const draws = drawMilestonePack(catalog, milestonePack.id, random, altArtProbability);
        if (!draws || draws.length === 0) {
          throw new GameApiError(ERROR_MESSAGES.PACK_UNAVAILABLE, { status: 409, code: "PACK_UNAVAILABLE" });
        }
        const { ctx } = ruleContext(current, timestamp);
        const settled = settleOpenedPack({
          ...ctx,
          pack: milestonePack,
          draws,
          paidPacksCountAfter: metaBefore.paidPacksCount,
          chargeCost: 0,
          isPaid: false,
          updateLuck: false,
        });
        const coinDelta = applySettledPack(current, settled);
        const record = {
          openingId: randomId(),
          idempotencyKey,
          packId: milestonePack.id,
          cost: 0,
          cards: settled.draws,
          bonusDraws: settled.bonusDraws,
          ...settledOpeningFields(settled),
          coinDelta,
          createdAt: timestamp,
        };
        current.idempotency[idempotencyKey] = record;
        trimProfileIdempotency(current);
        current.openings.push(record);
        current.updatedAt = timestamp;
        return {
          state,
          value: {
            ...openingResponse(record, milestonePack, current, false, timestamp),
            milestoneId: milestonePack.id,
          },
        };
      });
    }

    const openMatch = route.match(/^packs\/([^/]+)\/open$/u);
    if (method === "POST" && openMatch) {
      const pack = findPack(packs, openMatch[1]);
      if (!pack) throw new GameApiError("Unknown pack", { status: 404, code: "PACK_NOT_FOUND" });
      const body = bodyObject(options.body);
      const headerKey = headerValue(options.headers, "Idempotency-Key");
      const candidateKey = headerKey ?? body.idempotencyKey;
      if (candidateKey !== undefined && (typeof candidateKey !== "string" || !/^[\x21-\x7e]{1,128}$/u.test(candidateKey))) {
        throw new GameApiError("Idempotency-Key must be 1-128 visible ASCII characters", { status: 400, code: "INVALID_IDEMPOTENCY_KEY" });
      }
      const idempotencyKey = candidateKey ?? randomId();
      return transaction(async (state) => {
        const current = requireActive(state);
        const timestamp = nowMs(now);
        if (body.expectedUserId !== undefined && body.expectedUserId !== current.id) {
          throw new GameApiError("Account changed before purchase", { status: 409, code: "SESSION_CHANGED" });
        }
        const existing = current.idempotency[idempotencyKey];
        if (existing) {
          if (existing.packId !== pack.id) {
            throw new GameApiError("Idempotency-Key was already used for a different pack", { status: 409, code: "IDEMPOTENCY_CONFLICT" });
          }
          // `count` names the pack size the client asked for; 叠张 extras never count against it.
          const historicalCount = Array.isArray(existing.cards) ? existing.cards.filter((draw) => !draw?.extra).length : 0;
          if (body.count !== undefined && body.count !== pack.cardsPerPack && body.count !== historicalCount) {
            throw new GameApiError(`A pack always contains ${pack.cardsPerPack} cards`, { status: 400, code: "FIXED_PACK_SIZE" });
          }
          return { state, value: openingResponse(existing, pack, current, true, timestamp) };
        }
        if (body.count !== undefined && body.count !== pack.cardsPerPack) {
          throw new GameApiError(`A pack always contains ${pack.cardsPerPack} cards`, { status: 400, code: "FIXED_PACK_SIZE" });
        }
        const { ctx, meta } = ruleContext(current, timestamp);
        // Lock / price / voucher / draw (叠张, 路标, 名单, 014 sever) / Book! / relics / luck / unlocks.
        // Throws PACK_LOCKED / INSUFFICIENT_COINS / PACK_UNAVAILABLE before anything is written.
        const settled = resolvePackOpen({
          fullArtType: body.fullArtType,
          expectedCost: body.expectedCost,
          bookState: ctx.bookState,
          pack,
          catalog,
          catalogById,
          collection: current.collection,
          coins: ctx.coins,
          luck: ctx.luck,
          paidPacksCount: meta.paidPacksCount,
          random,
          now: timestamp,
          altArtProbability,
        });
        const coinDelta = applySettledPack(current, settled);
        const record = {
          openingId: randomId(),
          idempotencyKey,
          packId: pack.id,
          cost: settled.chargeCost,
          freePackUsed: Boolean(settled.freePackUsed),
          cards: settled.draws,
          bonusDraws: settled.bonusDraws,
          ...settledOpeningFields(settled),
          coinDelta,
          createdAt: timestamp,
        };
        current.idempotency[idempotencyKey] = record;
        trimProfileIdempotency(current);
        current.openings.push(record);
        current.updatedAt = timestamp;
        const luckMeta = settled.luckMeta;
        return { state, value: openingResponse(record, pack, current, false, timestamp, luckMeta) };
      });
    }

    if (method === "POST" && route === "book/deck") {
      const body = bodyObject(options.body);
      return transaction(async (state) => {
        const current = requireActive(state);
        const timestamp = nowMs(now);
        const { ctx, bookState } = ruleContext(current, timestamp);
        // Validates (owned game cards, no duplicates, page capacity), rebases every
        // vault under the old layout, freezes / re-anchors them under the new one
        // and primes 022 (+10 at once) on tutorial step "place".
        applyDeckSave(bookState, body.deck, {
          ...ctx,
          presetId: body.presetId ?? null,
          presetName: body.presetName ?? null,
          enforceCooldown: Boolean(body.enforceCooldown),
          activatePreset: body.activatePreset !== false,
        });
        current.bookState = bookState;
        current.updatedAt = timestamp;
        return { state, value: sessionPayload(current, timestamp, pocketConfig, diceConfig, catalogById) };
      });
    }

    if (method === "POST" && route === "book/card-affix") {
      const body = bodyObject(options.body);
      return transaction(async (state) => {
        const current = requireActive(state);
        const timestamp = nowMs(now);
        const { ctx, bookState } = ruleContext(current, timestamp);
        applyAffixEquip(bookState, { cardId: body.cardId, equipped: body.equipped }, ctx);
        current.bookState = bookState;
        current.updatedAt = timestamp;
        return { state, value: sessionPayload(current, timestamp, pocketConfig, diceConfig, catalogById) };
      });
    }

    if (method === "POST" && route === "book/claim-migration") {
      return transaction(async (state) => {
        const current = requireActive(state);
        const timestamp = nowMs(now);
        const { bookState } = ensureProfileBookState(current, catalogById, timestamp);
        const mig = bookState.betaMigration;
        if (!mig) {
          return {
            state,
            value: {
              claimed: false,
              grantCoins: 0,
              session: sessionPayload(current, timestamp, pocketConfig, diceConfig, catalogById),
            },
          };
        }
        let grantCoins = 0;
        let claimed = false;
        if (!mig.claimed) {
          grantCoins = Math.max(0, Math.floor(Number(mig.grantCoins) || 0));
          current.coins += grantCoins;
          mig.claimed = true;
          claimed = true;
        }
        mig.acknowledged = true;
        current.updatedAt = timestamp;
        return {
          state,
          value: {
            claimed,
            grantCoins,
            coins: current.coins,
            session: sessionPayload(current, timestamp, pocketConfig, diceConfig, catalogById),
          },
        };
      });
    }

    if (method === "POST" && route === "book/guide-step") {
      const body = bodyObject(options.body);
      const stepId = String(body.stepId || "");
      const stepDef = PLAY_GUIDE_STEPS.find((s) => s.id === stepId);
      if (!stepDef) {
        throw new GameApiError("Unknown guide step", { status: 400, code: "INVALID_GUIDE_STEP" });
      }
      return transaction(async (state) => {
        const current = requireActive(state);
        const timestamp = nowMs(now);
        const { bookState } = ensureProfileBookState(current, catalogById, timestamp);
        if (bookState.guideClaimedSteps.includes(stepId)) {
          return {
            state,
            value: {
              claimed: false,
              rewardCoins: 0,
              session: sessionPayload(current, timestamp, pocketConfig, diceConfig, catalogById),
            },
          };
        }
        bookState.guideClaimedSteps.push(stepId);
        const reward = Math.max(0, Number(stepDef.rewardCoins) || 0);
        current.coins += reward;
        current.updatedAt = timestamp;
        return {
          state,
          value: {
            claimed: true,
            rewardCoins: reward,
            coins: current.coins,
            session: sessionPayload(current, timestamp, pocketConfig, diceConfig, catalogById),
          },
        };
      });
    }

    if (method === "POST" && route === "luck/event") {
      const body = bodyObject(options.body);
      const event = String(body.event || "");
      return transaction(async (state) => {
        const current = requireActive(state);
        const timestamp = nowMs(now);
        const currentLuck = clampLuck(current.luck ?? 0);
        const { book } = bookSessionFor(current, catalogById, timestamp);
        const { owned: ownedIds } = collectionSets(current.collection, catalogById);

        if (event === "risk_dice") {
          const ownsDice = Boolean(book.hasDice);
          const ownsPaladin = Boolean(book.hasPaladin);
          const hasDarkJade = Boolean(book.hasDarkJade);
          const effDice = effectiveDiceConfig(diceConfig, book, ownsDice);
          const consume = computeDiceConsume({
            diceAccrualAt: current.diceAccrualAt ?? null,
            now: timestamp,
            ownsDice,
            ...effDice,
          });
          if (!consume.allowed) {
            if (consume.locked) {
              throw new GameApiError(ERROR_MESSAGES.DICE_LOCKED, {
                status: 409,
                code: "DICE_LOCKED",
                details: { dice: consume.state, serverTime: isoTime(timestamp) },
              });
            }
            throw new GameApiError(ERROR_MESSAGES.DICE_COOLDOWN, {
              status: 409,
              code: "DICE_COOLDOWN",
              details: { dice: consume.state, serverTime: isoTime(timestamp) },
            });
          }
          const roll = applyRiskDiceRoll({
            currentLuck,
            ownsDice,
            ownsPaladin,
            hasDarkJade,
            rewardMult: book.riskDiceRewardMult ?? 1,
            darkJadeCoins: book.darkJadeCoins ?? 25,
            paladinLuckBonus: book.paladinLuckBonus ?? 10,
            random,
          });
          // v4: luck always accrues; 013 in Book! only makes the meter visible.
          current.luck = roll.nextLuck;
          current.coins += roll.coinBonus;
          current.diceAccrualAt = consume.nextAccrualAt;
          const { alts: altIds } = collectionSets(current.collection, catalogById);
          noteRiskDiceRoll(current.bookState, {
            owned: ownedIds,
            alts: altIds,
            coins: current.coins,
            luck: current.luck,
            paidPacksCount: profileMilestoneMeta(current).paidPacksCount,
            now: timestamp,
          });
          current.updatedAt = timestamp;
          return {
            state,
            value: {
              event: "risk_dice",
              ...roll,
              ownsDice,
              ownsPaladin,
              luck: current.luck,
              coins: current.coins,
              dice: { ...consume.state, activeInBook: true, ownsCard: true },
              eventGauge: current.bookState?.eventGauge || null,
              serverTime: isoTime(timestamp),
            },
          };
        }

        if (event === "card_egg") {
          const cardId = String(body.cardId || "");
          const baseGain = Number(CARD_EGG_LUCK_BONUSES[cardId] ?? 0);
          if (baseGain <= 0) {
            throw new GameApiError("This card does not have a luck easter egg", { status: 400, code: "UNKNOWN_CARD_EGG" });
          }
          const ownsCard = ownedIds.has(cardId);
          const gain = ownsCard ? baseGain : 0;
          const nextLuck = clampLuck(currentLuck + gain);
          current.luck = nextLuck;
          current.updatedAt = timestamp;
          return {
            state,
            value: {
              event: "card_egg",
              cardId,
              ownsCard,
              luckBefore: currentLuck,
              luckDelta: nextLuck - currentLuck,
              luck: current.luck,
              coins: current.coins,
            },
          };
        }

        throw new GameApiError("Unknown luck event", { status: 400, code: "INVALID_LUCK_EVENT" });
      });
    }

    if (method === "GET" && (route === "collection" || route === "cards/collection")) {
      return transaction((state) => ({ value: collectionView(requireActive(state)) }));
    }
    if (method === "GET" && (route === "history" || route === "openings")) {
      return transaction((state) => ({ value: historyView(requireActive(state)) }));
    }

    if (method === "GET" && route === "platform/extensions") {
      const state = await readState();
      const current = activeProfile(state);
      return { extensions: sanitizeExtensions(current?.extensions) ?? {} };
    }

    if (method === "POST" && route === "platform/extensions") {
      const body = bodyObject(options.body);
      const namespace = String(body.namespace || "").trim();
      if (!isValidExtensionNamespace(namespace)) {
        throw new GameApiError("Invalid extension namespace", { status: 400, code: "INVALID_NAMESPACE" });
      }
      return transaction(async (state) => {
        const current = requireActive(state);
        const timestamp = nowMs(now);
        const nextExt = writeExtensionNamespace(current.extensions, namespace, body.data ?? null);
        if (nextExt) current.extensions = nextExt;
        else delete current.extensions;
        current.updatedAt = timestamp;
        return {
          state,
          value: {
            extensions: sanitizeExtensions(current.extensions) ?? {},
            session: sessionPayload(current, timestamp, pocketConfig, diceConfig, catalogById),
          },
        };
      });
    }

    if (method === "POST" && route === "platform/offers/claim") {
      const body = bodyObject(options.body);
      const namespace = String(body.namespace || "").trim();
      const offerId = String(body.offerId || "").trim();
      const rewards = Array.isArray(body.rewards) ? body.rewards : [];
      const repeatable = body.repeatable === "monthly" || body.repeatable === "unlimited" ? body.repeatable : "once";
      if (!isValidExtensionNamespace(namespace)) {
        throw new GameApiError("Invalid extension namespace", { status: 400, code: "INVALID_NAMESPACE" });
      }
      if (!offerId || offerId.length > 64) {
        throw new GameApiError("Invalid offerId", { status: 400, code: "INVALID_OFFER_ID" });
      }
      return transaction(async (state) => {
        const current = requireActive(state);
        const timestamp = nowMs(now);
        const interpreter = createStandardPlatformExtensionInterpreter(namespace);
        const nsData = readExtensionNamespace(current.extensions, namespace, interpreter) ?? {
          v: 1,
          claimedOffers: {},
          vouchers: {},
        };
        const periodKey = repeatable === "monthly"
          ? String(body.periodKey || new Date(timestamp).toISOString().slice(0, 7))
          : "";
        const claimKey = repeatable === "monthly" ? `${offerId}@${periodKey}` : offerId;

        if (repeatable !== "unlimited" && nsData.claimedOffers[claimKey]) {
          return {
            state: undefined,
            value: {
              claimed: false,
              alreadyClaimed: true,
              offerId,
              namespace,
              granted: [],
              vouchers: { ...nsData.vouchers },
              session: sessionPayload(current, timestamp, pocketConfig, diceConfig, catalogById),
            },
          };
        }

        const { bookState } = ruleContext(current, timestamp);
        const granted = [];
        const cosmeticsSet = new Set(nsData.cosmetics ?? []);

        for (const reward of rewards) {
          if (!reward || typeof reward !== "object") continue;
          if (reward.type === "platform_voucher") {
            const packId = String(reward.packId || "").trim();
            const count = Math.max(0, Math.min(99, Math.floor(Number(reward.count) || 0)));
            if (!packId || count <= 0 || !findPack(packs, packId)) continue;
            nsData.vouchers[packId] = Math.min(999, (nsData.vouchers[packId] || 0) + count);
            granted.push({ type: "platform_voucher", packId, count, ...(reward.label ? { label: String(reward.label) } : {}) });
          } else if (reward.type === "free_packs") {
            const packId = String(reward.packId || "").trim();
            const count = Math.max(0, Math.min(99, Math.floor(Number(reward.count) || 0)));
            if (!packId || count <= 0 || !findPack(packs, packId)) continue;
            bookState.freePacks = bookState.freePacks && typeof bookState.freePacks === "object" ? bookState.freePacks : {};
            bookState.freePacks[packId] = Math.min(999, (Number(bookState.freePacks[packId]) || 0) + count);
            if (reward.unlockPack && Array.isArray(bookState.unlockedPacks) && !bookState.unlockedPacks.includes(packId)) {
              bookState.unlockedPacks.push(packId);
            }
            granted.push({ type: "free_packs", packId, count, ...(reward.label ? { label: String(reward.label) } : {}) });
          } else if (reward.type === "coins") {
            const amount = Math.max(0, Math.min(100_000, Math.floor(Number(reward.amount) || 0)));
            if (amount <= 0) continue;
            current.coins = Math.min(10_000_000, Math.max(0, Number(current.coins) || 0) + amount);
            granted.push({ type: "coins", amount, ...(reward.label ? { label: String(reward.label) } : {}) });
          } else if (reward.type === "cosmetic") {
            const cosmeticId = String(reward.cosmeticId || "").trim();
            if (!cosmeticId) continue;
            cosmeticsSet.add(cosmeticId);
            granted.push({ type: "cosmetic", cosmeticId, ...(reward.label ? { label: String(reward.label) } : {}) });
          }
        }

        if (cosmeticsSet.size > 0) nsData.cosmetics = [...cosmeticsSet];
        if (repeatable !== "unlimited") {
          nsData.claimedOffers[claimKey] = { claimedAt: timestamp, rewards: granted };
        }
        const nextExt = writeExtensionNamespace(current.extensions, namespace, nsData, interpreter);
        if (nextExt) current.extensions = nextExt;
        else delete current.extensions;
        current.bookState = bookState;
        current.updatedAt = timestamp;

        return {
          state,
          value: {
            claimed: true,
            alreadyClaimed: false,
            offerId,
            namespace,
            granted,
            vouchers: { ...nsData.vouchers },
            session: sessionPayload(current, timestamp, pocketConfig, diceConfig, catalogById),
          },
        };
      });
    }

    const voucherOpenMatch = route.match(/^platform\/vouchers\/([^/]+)\/open$/u);
    if (method === "POST" && voucherOpenMatch) {
      const pack = findPack(packs, voucherOpenMatch[1]);
      if (!pack) throw new GameApiError("Unknown pack", { status: 404, code: "PACK_NOT_FOUND" });
      const body = bodyObject(options.body);
      const namespace = String(body.namespace || "").trim();
      if (!isValidExtensionNamespace(namespace)) {
        throw new GameApiError("Invalid extension namespace", { status: 400, code: "INVALID_NAMESPACE" });
      }
      const headerKey = headerValue(options.headers, "Idempotency-Key");
      const candidateKey = headerKey ?? body.idempotencyKey;
      if (candidateKey !== undefined && (typeof candidateKey !== "string" || !/^[\x21-\x7e]{1,128}$/u.test(candidateKey))) {
        throw new GameApiError("Idempotency-Key must be 1-128 visible ASCII characters", { status: 400, code: "INVALID_IDEMPOTENCY_KEY" });
      }
      const idempotencyKey = candidateKey ?? `pv-${namespace}-${pack.id}-${randomId()}`;
      return transaction(async (state) => {
        const current = requireActive(state);
        const timestamp = nowMs(now);
        const existing = current.idempotency[idempotencyKey];
        if (existing) {
          if (existing.packId !== pack.id) {
            throw new GameApiError("Idempotency-Key was already used for a different pack", { status: 409, code: "IDEMPOTENCY_CONFLICT" });
          }
          const interpreter = createStandardPlatformExtensionInterpreter(namespace);
          const nsData = readExtensionNamespace(current.extensions, namespace, interpreter);
          return {
            state,
            value: {
              ...openingResponse(existing, pack, current, true, timestamp),
              platformVoucherUsed: true,
              remainingVouchers: { ...(nsData?.vouchers ?? {}) },
            },
          };
        }
        const interpreter = createStandardPlatformExtensionInterpreter(namespace);
        const nsData = readExtensionNamespace(current.extensions, namespace, interpreter) ?? {
          v: 1,
          claimedOffers: {},
          vouchers: {},
        };
        const available = Math.floor(Number(nsData.vouchers[pack.id]) || 0);
        if (available <= 0) {
          throw new GameApiError("当前没有可用的平台赠包券。", { status: 409, code: "NO_PLATFORM_VOUCHER" });
        }
        const { ctx, meta } = ruleContext(current, timestamp);
        const settled = resolvePackOpen({
          bookState: ctx.bookState,
          pack,
          catalog,
          catalogById,
          collection: current.collection,
          coins: ctx.coins,
          luck: ctx.luck,
          paidPacksCount: meta.paidPacksCount,
          random,
          now: timestamp,
          altArtProbability,
          platformGiftVoucher: true,
        });
        if (available - 1 > 0) nsData.vouchers[pack.id] = available - 1;
        else delete nsData.vouchers[pack.id];
        const nextExt = writeExtensionNamespace(current.extensions, namespace, nsData, interpreter);
        if (nextExt) current.extensions = nextExt;
        else delete current.extensions;

        const coinDelta = applySettledPack(current, settled);
        const record = {
          openingId: randomId(),
          idempotencyKey,
          packId: pack.id,
          cost: 0,
          freePackUsed: true,
          platformVoucher: true,
          cards: settled.draws,
          bonusDraws: settled.bonusDraws,
          ...settledOpeningFields(settled),
          coinDelta,
          createdAt: timestamp,
        };
        current.idempotency[idempotencyKey] = record;
        trimProfileIdempotency(current);
        current.openings.push(record);
        current.updatedAt = timestamp;
        return {
          state,
          value: {
            ...openingResponse(record, pack, current, false, timestamp, settled.luckMeta),
            platformVoucherUsed: true,
            remainingVouchers: { ...nsData.vouchers },
          },
        };
      });
    }

    throw new GameApiError("API route not found", { status: 404, code: "NOT_FOUND" });
  }

  call.exportMemoryCard = async () =>
    transaction(async (existingState) => {
      const timestamp = nowMs(now);
      if (!existingState) assertSafeToCreate();
      const state = existingState ?? emptyStoreState(timestamp);
      const archive = createSaveArchiveFromLocalState(state, {
        exportedAt: isoTime(timestamp),
      });
      const memoryCode = buildMemoryCodeFromLocalState(stateForMemoryCode(state, timestamp), timestamp);
      const rollback = typeof store.getRollback === "function" ? await store.getRollback() : null;
      return {
        state: existingState ? undefined : state,
        value: {
          memoryCode,
          archive,
          summary: summarizeLocalState(state),
          hasRollback: Boolean(rollback),
        },
      };
    });

  call.importMemoryCard = async (rawPayload, options) => {
    const expectedLocal = options?.expectedLocal;
    const parsed = parseSavePayload(rawPayload);
    if (saveEditionOf(parsed) !== 2) {
      throw new GameApiError(
        "这是第一版（v1）的记忆卡。两个版本的存档相互独立：请到第一版继续游玩，或用它申请「加入 v2」补给。",
        { status: 400, code: "LEGACY_EDITION_SAVE", details: { legacy: describeLegacyPayload(parsed) } },
      );
    }
    return transaction(async (existingState) => {
      const timestamp = nowMs(now);
      if (expectedLocal) assertLocalVersion(existingState, expectedLocal);
      if (existingState && typeof store.saveRollback === "function") {
        await store.saveRollback(existingState);
      }
      const prevRev = Number.isSafeInteger(existingState?.revision) ? existingState.revision : 0;
      const nextState = parsed.kind === "archive"
        ? migrateState(parsed.state)
        : buildLocalStateFromMemoryCode(parsed, timestamp);
      if (!nextState) {
        throw new GameApiError("记忆卡存档内容无效，无法载入。", { status: 400, code: "INVALID_SAVE" });
      }
      for (const profile of Object.values(nextState.profiles ?? {})) {
        if (!profile || typeof profile !== "object") continue;
        if (profile.bookState && Number(profile.bookState.bookVersion) >= BOOK_GAMEPLAY_VERSION) {
          profile.bookState = prepareBookState(profile.bookState, {
            collection: profile.collection,
            catalogById,
            paidPacksCount: profileMilestoneMeta(profile).paidPacksCount,
            legacy: { coinAccrualAt: profile.coinAccrualAt, hasProgress: hasLegacyProgress(profile) },
            now: timestamp,
          }).bookState;
          if (parsed.kind === "memory-code") {
            profile.bookState.betaMigration = null;
          }
        } else {
          profile.bookState = buildSettledImportBookState({
            priorBook: profile.bookState,
            profileId: profile.id,
            collection: profile.collection,
            paidPacksCount: profileMilestoneMeta(profile).paidPacksCount,
            catalogById,
            now: timestamp,
          });
          if (parsed.kind === "memory-code" && parsed.progress.islandPass) {
            profile.bookState.islandPass = parsed.progress.islandPass;
          }
        }
      }
      const existingActive = activeProfile(existingState);
      if (getPlatformNickname) {
        // Save files carry progress only. Keep the identity already registered
        // in this Toy, or assign a platform-safe preset. The player's own cloud
        // record is different: this Toy wrote it, with a name Bilibili returned,
        // so it brings back the whole hunter licence.
        const owner = parsed.kind === "memory-code" ? options?.identity : null;
        for (const [id, profile] of Object.entries(nextState.profiles ?? {})) {
          if (!profile || typeof profile !== "object") continue;
          const localProfile = id !== nextState.activeProfileId ? null
            : owner && islandPass(profile.bookState?.islandPass)
              ? { bookState: profile.bookState, toyNickname: islandPass(profile.bookState.islandPass).name }
              : existingActive;
          nextState.profiles[id] = normalizeToyProfile(profile, localProfile);
        }
        if (owner) {
          const card = { ...activeProfile(nextState), id: owner.profileId, createdAt: Math.min(owner.createdAt, timestamp) };
          delete nextState.profiles[nextState.activeProfileId];
          nextState.profiles[card.id] = card;
          nextState.activeProfileId = card.id;
        }
      }
      const nextActive = activeProfile(nextState);
      if (nextActive) {
        const mergedExt = mergeExtensions(existingActive?.extensions, nextActive.extensions, {
          preserveLocalUnknown: false,
        });
        if (mergedExt) nextActive.extensions = mergedExt;
        else delete nextActive.extensions;
      }
      nextState.legacyClaims = { ...(nextState.legacyClaims ?? {}), ...(existingState?.legacyClaims ?? {}) };
      nextState.redeemedCodes = { ...(nextState.redeemedCodes ?? {}), ...(existingState?.redeemedCodes ?? {}) };
      nextState.revision = Math.max(prevRev, Number(nextState.revision) || 0) + 1;
      return {
        state: nextState,
        force: true,
        includeCommit: Boolean(expectedLocal),
        value: {
          kind: parsed.kind,
          summary: parsed.summary,
          canUndo: Boolean(existingState),
          session: sessionPayload(activeProfile(nextState), timestamp, pocketConfig, diceConfig, catalogById),
        },
      };
    });
  };

  call.undoLastImport = async () =>
    transaction(async (existingState) => {
      const timestamp = nowMs(now);
      if (typeof store.getRollback !== "function") {
        throw new GameApiError("当前环境不支持撤销恢复。", { status: 400, code: "NO_ROLLBACK" });
      }
      const previous = migrateState(await store.getRollback());
      if (!previous) {
        throw new GameApiError("没有可撤销的覆盖记录。", { status: 404, code: "NO_ROLLBACK" });
      }
      normalizeStoredToyProfiles(previous);
      const curRev = Number.isSafeInteger(existingState?.revision) ? existingState.revision : 0;
      previous.revision = Math.max(curRev, Number(previous.revision) || 0) + 1;
      if (typeof store.clearRollback === "function") {
        await store.clearRollback();
      }
      return {
        state: previous,
        force: true,
        value: {
          restored: true,
          session: sessionPayload(activeProfile(previous), timestamp, pocketConfig, diceConfig, catalogById),
        },
      };
    });

  call.peekLocalProgress = async () =>
    transaction(async (existingState) => {
      if (!existingState) return { value: null };
      const profile = activeProfile(existingState);
      if (!profile) return { value: null };
      const uniqueIds = new Set();
      let totalCopies = 0;
      let altCards = 0;
      for (const [key, copies] of Object.entries(profile.collection || {})) {
        const n = Number(copies) || 0;
        if (n <= 0) continue;
        const [cid, variant] = key.split("|");
        if (catalogById.get(cid)?.type === "gm") continue;
        uniqueIds.add(cid);
        totalCopies += n;
        if (variant === "alt") altCards += 1;
      }
      const coins = Number(profile.coins) || 0;
      const openingsCount = Array.isArray(profile.openings) ? profile.openings.length : 0;
      if (uniqueIds.size === 0 && coins === 0 && openingsCount === 0) return { value: null };
      const timestamp = nowMs(now);
      const archive = createSaveArchiveFromLocalState(existingState, {
        exportedAt: isoTime(timestamp),
      });
      return {
        value: {
          hasProgress: true,
          coins,
          uniqueCards: uniqueIds.size,
          totalCopies,
          altCards,
          openingsCount,
          starterClaimed: isPocketUnlocked(profile),
          archive,
        },
      };
    });

  call.hasRollback = async () => {
    if (typeof store.getRollback !== "function") return false;
    return Boolean(await store.getRollback());
  };

  /** Read-only look at the first edition's save on this origin. */
  call.peekLegacyV1 = async () => {
    const raw = await legacyStore.get().catch(() => null);
    const legacy = describeLegacyProfile(activeLegacyProfile(raw));
    if (!legacy) return null;
    let archive = null;
    try {
      const state = migrateState(raw);
      const profile = state?.profiles?.[legacy.profileId];
      if (profile) {
        archive = createSaveArchiveFromLocalState(
          { version: 2, activeProfileId: profile.id, profiles: { [profile.id]: profile }, revision: state.revision ?? 0 },
          { exportedAt: isoTime(nowMs(now)) },
        );
      }
    } catch {
      archive = null;
    }
    const { state: current } = await loadState();
    return {
      ...legacy,
      claimedOnDevice: Boolean(current?.legacyClaims?.[legacy.fingerprint]),
      archive,
    };
  };

  /**
   * Rescue sweep: every distinct Book!-edition profile found in any copy of
   * any scope on this origin, richest first, each with a sealed archive that
   * can be parked in a memory-card slot. First-edition profiles are skipped:
   * the first edition runs its own sweep, and this edition never writes them.
   */
  call.scanFragments = async () => {
    const raw = await scanSaveFragments();
    const { state: current } = await loadState();
    const activeId = current?.activeProfileId ?? null;
    const best = new Map();
    for (const fragment of raw) {
      const state = migrateState(fragment.snapshot);
      if (!state) continue;
      for (const profile of Object.values(state.profiles ?? {})) {
        if (!profile || typeof profile !== "object" || !profile.id) continue;
        const counts = summarizeCollectionRecord(profile.collection);
        const openingsCount = Array.isArray(profile.openings) ? profile.openings.length : 0;
        const coins = Math.max(0, Math.floor(Number(profile.coins) || 0));
        if (counts.uniqueCards === 0 && openingsCount === 0 && coins === 0) continue;
        const edition = profile.bookState && profile.bookState.bookVersion != null ? 2 : 1;
        if (edition !== 2) continue;
        const key = `${edition}:${profile.id}`;
        const score = counts.totalCopies * 1000 + openingsCount;
        const prev = best.get(key);
        if (prev && prev.score >= score) continue;
        best.set(key, {
          key,
          edition,
          scope: fragment.scope,
          source: fragment.source,
          profileId: profile.id,
          username: profile.username ?? null,
          coins,
          openingsCount,
          updatedAt: Number(profile.updatedAt) || 0,
          isCurrent: edition === 2 && profile.id === activeId,
          score,
          ...counts,
          profile,
          revision: Number(state.revision) || 0,
        });
      }
    }
    const list = [...best.values()].sort((a, b) => b.score - a.score);
    return list.map(({ profile, score, revision, ...rest }) => {
      let archive = null;
      if (rest.edition === 2 && !rest.isCurrent) {
        try {
          archive = createSaveArchiveFromLocalState(
            { version: 2, activeProfileId: profile.id, profiles: { [profile.id]: profile }, revision },
            { exportedAt: isoTime(nowMs(now)) },
          );
        } catch {
          archive = null;
        }
      }
      return { ...rest, archive };
    });
  };

  call.storageStatus = () => ({
    read: readStatus(),
    write: typeof store.lastWriteStatus === "function" ? store.lastWriteStatus() : null,
  });

  /** Read-only snapshot for silent cloud backup & telemetry. NEVER writes or creates a profile. */
  call.snapshotForTelemetry = async () => {
    const { state } = await loadState();
    if (!state) return null;
    const profile = activeProfile(state);
    if (!profile) return null;
    const timestamp = nowMs(now);
    const meta = profileMilestoneMeta(profile);
    const book = profile.bookState && typeof profile.bookState === "object" ? profile.bookState : null;
    const progress = summarizeProgress({
      username: profile.username ?? null,
      coins: profile.coins ?? 0,
      luck: profile.luck ?? 0,
      starterClaimed: Boolean(profile.starterClaimed),
      collection: profile.collection ?? {},
      bookState: book,
      fullProgress: true,
    });
    const rawDeck = Array.isArray(book?.deck) ? book.deck : [];
    const bookDeck = rawDeck
      .map((entry) => (typeof entry === "string" ? entry : entry?.cardId ?? entry?.id ?? null))
      .filter(Boolean)
      .map(String)
      .slice(0, 24);
    const im = book?.islandMap && typeof book.islandMap === "object" ? book.islandMap : null;
    let mapClearedCount = 0;
    if (im) {
      if (Number(im.rps?.clearedStage || 0) > 0) mapClearedCount += 1;
      if (im.minigames && typeof im.minigames === "object") {
        for (const m of Object.values(im.minigames)) {
          if (Number(m?.clearedStage || 0) > 0) mapClearedCount += 1;
        }
      }
    }
    const dtRecs = book?.designatedTrials?.records && typeof book.designatedTrials.records === "object"
      ? Object.values(book.designatedTrials.records)
      : [];
    const trialsClearedCount = dtRecs.filter((r) => Number(r?.clearedStage || 0) > 0).length;
    const tutorialStep = book?.tutorial?.done
      ? "done"
      : (typeof book?.tutorial?.step === "string" && book.tutorial.step ? book.tutorial.step : (progress.uniqueCards > 0 ? "done" : "open"));
    const memoryCode = buildMemoryCodeFromLocalState(stateForMemoryCode(state, timestamp), timestamp);
    return {
      profileId: String(profile.id || "default"),
      ...(getPlatformNickname ? {
        identity: { profileId: String(profile.id), createdAt: Number(profile.createdAt) || timestamp },
        localCommitId: profile.toyCommitId ?? null,
        unstarted: isUnstartedBookGuest(profile) && Object.keys(state.profiles).length === 1 &&
          !profile.luck && !profile.extensions && !profile.paidPacksCountOffset &&
          profile.toyEmptyBook === sha256Hex(JSON.stringify(profile.bookState)) &&
          !Object.keys(state.redeemedCodes ?? {}).length && !Object.keys(state.legacyClaims ?? {}).length,
      } : {}),
      revision: Number.isSafeInteger(state.revision) ? state.revision : 0,
      updatedAt: Number.isFinite(Number(profile.updatedAt)) ? Number(profile.updatedAt) : timestamp,
      format: "gi2",
      memoryCode,
      sha256: sha256Hex(memoryCode),
      extensions: sanitizeExtensions(profile.extensions),
      summary: {
        passName: book?.islandPass?.name || profile.username || null,
        passPortrait: book?.islandPass?.portrait || null,
        revision: Number.isSafeInteger(state.revision) ? state.revision : 0,
        coins: progress.coins,
        luck: progress.luck,
        uniqueCards: progress.uniqueCards,
        altCards: progress.altCards,
        stereoCards: progress.stereoCards ?? 0,
        totalCopies: progress.totalCopies,
        paidPacksCount: meta.paidPacksCount,
        totalOpenings: Array.isArray(profile.openings) ? profile.openings.length : 0,
        bookPages: basePagesFor(progress.uniqueCards),
        bookDeck,
        tutorialStep,
        unlockedPacksCount: progress.unlockedPacksCount ?? 0,
        mapClearedCount,
        trialsClearedCount,
        legacyJoined: Boolean(profile.legacyJoin),
      },
      meta: {
        storyChapters: progress.storyChapters ?? 0,
        gmUnlockedCount: progress.gmUnlockedCount ?? 0,
        starterClaimed: Boolean(profile.starterClaimed),
      },
    };
  };

  return call;
}

export const bundledLocalApi = createLocalGameApi();
