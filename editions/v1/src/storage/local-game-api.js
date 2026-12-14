import bundledCards from "../../data/cards.json" with { type: "json" };
import { GameApiError, ERROR_MESSAGES } from "./errors.js";
import { createSnapshotStore, scanSaveFragments, withScopeLock } from "./index.js";
import {
  lookupLocalActivationCode,
  normalizeActivationCode,
  withDeviceActivationLedger,
} from "./activation-codes.js";
import {
  buildLocalStateFromMemoryCode,
  buildMemoryCodeFromLocalState,
  createSaveArchiveFromLocalState,
  parseSavePayload,
} from "./save-archive.js";
import {
  ANGEL_BREATH_CARD_ID,
  CARD_EGG_LUCK_BONUSES,
  DEFAULT_ALT_ART_PROBABILITY,
  LUCK_PASSBOOK_CARD_ID,
  PALADIN_CARD_ID,
  RISK_DICE_CARD_ID,
  RISK_DICE_CHARGE,
  SILVER_HOUND_CARD_ID,
  STARTER_CARD_ID,
  STARTER_PACK,
  STARTER_WELCOME_COINS,
  TORAEMON_POCKET,
  applyRiskDiceRoll,
  clampLuck,
  computeDiceConsume,
  computeDiceState,
  computeNextLuck,
  computePendingMilestones,
  computePocketClaim,
  computePocketState,
  drawMilestonePack,
  drawPack as drawSharedPack,
  drawStarterPack,
  findMilestonePack,
  findPack as findSharedPack,
  isPaidOpeningPackId,
  packConfigs,
  packView as packViewForApi,
} from "../game-rules.js";

const LOCAL_SCOPE = "local";
const INITIAL_COINS = 0;
const DEFAULT_ADMINS = new Set(["ender"]);
const DEFAULT_PACKS = packConfigs();

const RANK_ORDER = ["SS", "S", "A", "B", "C", "D", "E", "F", "G", "H"];

function nowMs(now) {
  const value = typeof now === "function" ? now() : now;
  return Number.isFinite(Number(value)) ? Number(value) : Date.now();
}

function isoTime(value) {
  return new Date(Number(value)).toISOString();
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

function cardForResponse(card, variant, fallbackId) {
  return { ...(card ?? { id: fallbackId }), variant, isAltArt: variant === "alt" };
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
      // Compensation codes redeemed on this save (kept across every rewrite).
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
  let paidPacksCount = 0;
  const claimedMilestones = new Set();
  for (const record of openings) {
    const pid = String(record?.packId || "");
    if (isPaidOpeningPackId(pid)) {
      paidPacksCount += 1;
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

function sessionPayload(profile, timestamp, pocketConfig, diceConfig) {
  const isAccount = profile.kind === "account";
  const unlocked = isPocketUnlocked(profile);
  const ownsDice = profileOwnsCard(profile, RISK_DICE_CARD_ID);
  const milestoneMeta = profileMilestoneMeta(profile);
  const pocket = computePocketState({
    unlocked,
    pocketAccrualAt: profile.coinAccrualAt,
    now: timestamp,
    ...pocketConfig,
  });
  const dice = computeDiceState({
    diceAccrualAt: profile.diceAccrualAt ?? null,
    now: timestamp,
    ownsDice,
    ...diceConfigFor(diceConfig, ownsDice),
  });
  return {
    authenticated: true,
    user: {
      id: profile.id,
      kind: profile.kind,
      username: profile.username,
      isAdmin: isAccount && isAdminUsername(profile.username),
    },
    coins: profile.coins,
    luck: clampLuck(profile.luck ?? 0),
    starterClaimed: unlocked,
    toraemonVariant: toraemonVariantOf(profile),
    pocket,
    dice,
    paidPacksCount: milestoneMeta.paidPacksCount,
    pendingMilestones: milestoneMeta.pendingMilestones,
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

function findPack(packs, id) {
  return findSharedPack(packs, id);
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
      const dayKey = new Date(Number(rec.createdAt || timestamp)).toISOString().slice(0, 10);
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
  store = createSnapshotStore(LOCAL_SCOPE),
  activationLookup = lookupLocalActivationCode,
  now = Date.now,
  random = Math.random,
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

  async function loadState() {
    return migrateState(await store.get());
  }

  function readStatus() {
    return typeof store.lastReadStatus === "function"
      ? store.lastReadStatus()
      : { idb: "ok", mirror: "ok", tampered: [], winner: null };
  }

  /** Never lay a blank save over storage that could not be read: when the
   *  browser fails to open IndexedDB and the mirror is not readable either,
   *  the old progress may still be there. The player must opt in. */
  function assertSafeToCreate({ acceptFreshCard = false } = {}) {
    if (acceptFreshCard) return;
    const status = readStatus();
    if (status.tampered?.length > 0) {
      throw new GameApiError("记忆卡内容损坏：本机存档无法验证，已拒绝新建空存档。", {
        status: 409,
        code: "SAVE_TAMPERED",
        details: status,
      });
    }
    if (status.idb === "error" && status.mirror !== "ok") {
      throw new GameApiError(ERROR_MESSAGES.STORAGE_UNREADABLE, {
        status: 503,
        code: "STORAGE_UNREADABLE",
        details: status,
      });
    }
  }

  async function saveState(state, { force = false } = {}) {
    state.revision = (state.revision ?? 0) + 1;
    const write = await store.put(state, { force });
    // Do not return a successful opening when no durable copy confirmed the
    // write. Otherwise the next refresh silently restores the old balance and
    // collection while this tab has already shown the new cards.
    if (!write || write.blocked || (write.idb !== true && write.mirror !== true)) {
      throw new GameApiError("记忆卡写入失败：本次操作未能保存，请稍后重试。", {
        status: 503,
        code: "STORAGE_WRITE_FAILED",
        details: write,
      });
    }
  }

  async function transaction(operation) {
    return withScopeLock(LOCAL_SCOPE, async () => {
      const raw = await store.get();
      const state = migrateState(raw);
      // migrateState keeps current profiles by reference unless a historical
      // starter marker was missing. Plain reads must never rotate the backup.
      const wasMigrated = Boolean(state && (raw.version !== 2 ||
        Object.keys(state.profiles).some((id) => state.profiles[id] !== raw.profiles[id])));
      const result = await operation(state, { wasMigrated });
      if (result?.state) await saveState(result.state, { force: Boolean(result.force) });
      return result?.value ?? result;
    });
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
      const pack =
        record.packId === STARTER_PACK.id
          ? STARTER_PACK
          : (findMilestonePack(record.packId) ?? findPack(packs, record.packId) ?? { id: record.packId, name: record.packId, cost: record.cost, cardsPerPack: draws.length, filter: "all" });
      const opening = {
        openingId: record.openingId,
        idempotencyKey: record.idempotencyKey,
        pack: packView(pack, altArtProbability, { cost: record.cost, cardsPerPack: draws.length }),
        cost: record.cost,
        cards: draws.map((draw) => cardForResponse(catalogById.get(String(draw.id)), draw.variant, String(draw.id))),
        createdAt: isoTime(record.createdAt),
      };
      if (pack.id === STARTER_PACK.id) opening.welcomeReward = nonNegativeInteger(record.welcomeReward);
      return opening;
    });
    return { openings };
  }

  // Read session, album and journal from the same revision. In particular,
  // refreshing after a purchase should not read/verify the entire save three times.
  function sessionView(profile, timestamp, withLibrary) {
    const session = sessionPayload(profile, timestamp, pocketConfig, diceConfig);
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
      const value = sessionView(profile, timestamp, withLibrary);
      return dirty ? { state, value } : { value };
    });
  }

  function drawPack(pack, luck = 0, options = {}) {
    const draws = drawSharedPack(catalog, pack, random, altArtProbability, { luck, ...options });
    if (!draws) throw new GameApiError(ERROR_MESSAGES.PACK_UNAVAILABLE, { status: 409, code: "PACK_UNAVAILABLE" });
    return draws;
  }

  function ownedIdsSet(profile) {
    const set = new Set();
    for (const [k, copies] of Object.entries(profile?.collection || {})) {
      if (Number(copies) > 0) set.add(k.split("|")[0]);
    }
    return set;
  }

  function openingResponse(record, pack, profile, replayed, timestamp, luckMeta = null) {
    const draws = Array.isArray(record.cards) ? record.cards : [];
    const unlocked = isPocketUnlocked(profile);
    const milestoneMeta = profileMilestoneMeta(profile);
    const response = {
      openingId: record.openingId,
      idempotencyKey: record.idempotencyKey,
      replayed,
      pack: packView(pack, altArtProbability, { cost: record.cost, cardsPerPack: draws.length }),
      cards: draws.map((draw) => cardForResponse(catalogById.get(String(draw.id)), draw.variant, String(draw.id))),
      coins: profile.coins,
      luck: clampLuck(profile.luck ?? 0),
      starterClaimed: unlocked,
      toraemonVariant: toraemonVariantOf(profile),
      pocket: computePocketState({ unlocked, pocketAccrualAt: profile.coinAccrualAt, now: timestamp, ...pocketConfig }),
      paidPacksCount: milestoneMeta.paidPacksCount,
      pendingMilestones: milestoneMeta.pendingMilestones,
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

  async function call(path, options = {}) {
    const route = apiPath(path);
    const method = String(options.method ?? "GET").toUpperCase();

    if (method === "GET" && (route === "auth/me" || route === "me" || route === "session" || route === "state")) {
      return currentSession();
    }
    if (method === "POST" && route === "local/resume") {
      return currentSession({ create: true, withLibrary: true });
    }
    if (method === "POST" && route === "auth/guest") {
      return currentSession({ create: true, acceptFreshCard: bodyObject(options.body).acceptFreshCard === true });
    }

    // Compensation activation codes: credit coins onto the current save. A
    // static site cannot burn a code globally, so each code works once per
    // save and once per device (both ledgers are checked).
    if (method === "POST" && (route === "recovery/preview" || route === "recovery/redeem")) {
      const body = bodyObject(options.body);
      const norm = normalizeActivationCode(body.code);
      const hit = norm ? activationLookup(norm) : null;
      if (!hit) {
        throw new GameApiError(ERROR_MESSAGES.RECOVERY_CODE_INVALID, { status: 404, code: "RECOVERY_CODE_INVALID" });
      }
      return withDeviceActivationLedger(hit.hash, (alreadyRedeemed) => transaction(async (state) => {
        const current = activeProfile(state);
        if (!current) throw new GameApiError(ERROR_MESSAGES.AUTH_REQUIRED, { status: 401, code: "AUTH_REQUIRED" });
        const timestamp = nowMs(now);
        const ledger = state.redeemedCodes && typeof state.redeemedCodes === "object" ? state.redeemedCodes : {};
        if (ledger[hit.hash] || alreadyRedeemed) {
          throw new GameApiError(ERROR_MESSAGES.RECOVERY_CODE_USED, { status: 409, code: "RECOVERY_CODE_USED" });
        }
        if (route === "recovery/preview") {
          return { value: { valid: true, coins: hit.coins, tierLabel: hit.tierLabel, codeHint: hit.codeHint, scope: "device" } };
        }
        current.coins = nonNegativeInteger(current.coins) + hit.coins;
        current.updatedAt = timestamp;
        state.redeemedCodes = { ...ledger, [hit.hash]: { profileId: current.id, coins: hit.coins, at: timestamp } };
        return {
          state,
          value: {
            redeemed: true,
            coins: hit.coins,
            tierLabel: hit.tierLabel,
            codeHint: hit.codeHint,
            session: sessionPayload(current, timestamp, pocketConfig, diceConfig),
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
        return { state, value: sessionPayload(profile, timestamp, pocketConfig, diceConfig) };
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
        return { state, value: sessionPayload(found, timestamp, pocketConfig, diceConfig) };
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
        return { state, value: buildLocalAdminStats(state, catalog, timestamp, packs) };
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
        const record = {
          openingId: randomId(),
          idempotencyKey,
          packId: STARTER_PACK.id,
          cost: 0,
          cards: draws,
          welcomeReward,
          createdAt: timestamp,
        };
        current.idempotency[idempotencyKey] = record;
        current.openings.push(record);
        for (const draw of draws) {
          const key = `${draw.id}|${draw.variant}`;
          current.collection[key] = Number(current.collection[key] ?? 0) + 1;
        }
        current.starterClaimed = true;
        current.starterWelcomeGranted = true;
        current.coins += welcomeReward;
        // Pocket time starts at the free opening. The first +10 is available
        // after one full 5-minute interval, independently of the wallet gift.
        current.coinAccrualAt = timestamp;
        current.updatedAt = timestamp;
        return { state, value: openingResponse(record, STARTER_PACK, current, false, timestamp) };
      });
    }

    if (method === "POST" && route === "pocket/claim") {
      return transaction(async (state) => {
        const current = requireActive(state);
        const timestamp = nowMs(now);
        if (!isPocketUnlocked(current)) {
          throw new GameApiError(ERROR_MESSAGES.POCKET_LOCKED, { status: 409, code: "POCKET_LOCKED" });
        }
        const claim = computePocketClaim({
          unlocked: true,
          pocketAccrualAt: current.coinAccrualAt,
          now: timestamp,
          ...pocketConfig,
        });
        if (claim.claimed) {
          current.coins += claim.earnedCoins;
          current.coinAccrualAt = claim.nextAccrualAt;
          current.updatedAt = timestamp;
        }
        const pocket = computePocketState({
          unlocked: true,
          pocketAccrualAt: current.coinAccrualAt,
          now: timestamp,
          ...pocketConfig,
        });
        return {
          state,
          value: {
            claimed: claim.claimed,
            claimedCharges: claim.charges,
            earnedCoins: claim.earnedCoins,
            coins: current.coins,
            pocket,
            serverTime: isoTime(timestamp),
          },
        };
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
          const ownsDiceCur = profileOwnsCard(current, RISK_DICE_CARD_ID);
          return {
            state,
            value: {
              ...openingResponse(existingMilestone, milestonePack, current, true, timestamp),
              milestoneId: milestonePack.id,
              dice: computeDiceState({
                diceAccrualAt: current.diceAccrualAt ?? null,
                now: timestamp,
                ownsDice: ownsDiceCur,
                ...diceConfigFor(diceConfig, ownsDiceCur),
              }),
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
        const record = {
          openingId: randomId(),
          idempotencyKey,
          packId: milestonePack.id,
          cost: 0,
          cards: draws,
          createdAt: timestamp,
        };
        current.idempotency[idempotencyKey] = record;
        current.openings.push(record);
        for (const draw of draws) {
          const key = `${draw.id}|${draw.variant}`;
          current.collection[key] = Number(current.collection[key] ?? 0) + 1;
        }
        current.updatedAt = timestamp;
        const ownsDiceAfter = profileOwnsCard(current, RISK_DICE_CARD_ID);
        return {
          state,
          value: {
            ...openingResponse(record, milestonePack, current, false, timestamp),
            milestoneId: milestonePack.id,
            dice: computeDiceState({
              diceAccrualAt: current.diceAccrualAt ?? null,
              now: timestamp,
              ownsDice: ownsDiceAfter,
              ...diceConfigFor(diceConfig, ownsDiceAfter),
            }),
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
          const historicalCount = Array.isArray(existing.cards) ? existing.cards.length : 0;
          if (body.count !== undefined && body.count !== pack.cardsPerPack && body.count !== historicalCount) {
            throw new GameApiError(`A pack always contains ${pack.cardsPerPack} cards`, { status: 400, code: "FIXED_PACK_SIZE" });
          }
          return { state, value: openingResponse(existing, pack, current, true, timestamp) };
        }
        if (body.count !== undefined && body.count !== pack.cardsPerPack) {
          throw new GameApiError(`A pack always contains ${pack.cardsPerPack} cards`, { status: 400, code: "FIXED_PACK_SIZE" });
        }
        if (body.expectedCost !== undefined && body.expectedCost !== pack.cost) {
          throw new GameApiError("卡包价格或赠包数量已变化，请重新选包。", { status: 409, code: "PACK_PRICE_CHANGED" });
        }
        if (current.coins < pack.cost) {
          throw new GameApiError("Not enough coins for this pack", { status: 409, code: "INSUFFICIENT_COINS", details: { required: pack.cost } });
        }
        const currentLuck = clampLuck(current.luck ?? 0);
        const ownedBefore = ownedIdsSet(current);
        const hasPassbook = ownedBefore.has(LUCK_PASSBOOK_CARD_ID);
        const catalogMap = new Map(catalog.map((c) => [c.id, c]));
        let priorPaidDraws = 0;
        for (const o of current.openings || []) {
          if (!isPaidOpeningPackId(o.packId)) continue;
          priorPaidDraws += Array.isArray(o.cards) ? o.cards.length : 0;
        }
        const draws = drawPack(pack, hasPassbook ? currentLuck : 0, {
          ownedCardIds: ownedBefore,
          priorPaidDraws,
          hasAngelBreath: ownedBefore.has(ANGEL_BREATH_CARD_ID),
        });
        const luckMeta = computeNextLuck({
          currentLuck: hasPassbook ? currentLuck : 0,
          draws,
          catalogById: catalogMap,
          ownedCardIdsBefore: ownedBefore,
          hasPassbook,
          hasSilverHound: ownedBefore.has(SILVER_HOUND_CARD_ID),
        });
        current.coins -= pack.cost;
        current.luck = luckMeta.nextLuck;
        const record = { openingId: randomId(), idempotencyKey, packId: pack.id, cost: pack.cost, cards: draws, createdAt: timestamp };
        current.idempotency[idempotencyKey] = record;
        current.openings.push(record);
        for (const draw of draws) {
          const key = `${draw.id}|${draw.variant}`;
          current.collection[key] = Number(current.collection[key] ?? 0) + 1;
        }
        current.updatedAt = timestamp;
        return { state, value: openingResponse(record, pack, current, false, timestamp, luckMeta) };
      });
    }

    if (method === "POST" && route === "luck/event") {
      const body = bodyObject(options.body);
      const event = String(body.event || "");
      return transaction(async (state) => {
        const current = requireActive(state);
        const timestamp = nowMs(now);
        const currentLuck = clampLuck(current.luck ?? 0);
        const ownedIds = ownedIdsSet(current);

        if (event === "risk_dice") {
          const ownsDice = ownedIds.has(RISK_DICE_CARD_ID);
          const ownsPaladin = ownedIds.has(PALADIN_CARD_ID);
          const consume = computeDiceConsume({
            diceAccrualAt: current.diceAccrualAt ?? null,
            now: timestamp,
            ownsDice,
            ...diceConfigFor(diceConfig, ownsDice),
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
            random,
          });
          current.luck = roll.nextLuck;
          current.coins += roll.coinBonus;
          current.diceAccrualAt = consume.nextAccrualAt;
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
              dice: consume.state,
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
      const memoryCode = buildMemoryCodeFromLocalState(state, timestamp);
      const rollback = typeof store.getRollback === "function" ? await store.getRollback() : null;
      return {
        state: existingState ? undefined : state,
        value: {
          memoryCode,
          archive,
          summary: archive.summary,
          hasRollback: Boolean(rollback),
        },
      };
    });

  call.importMemoryCard = async (rawPayload) => {
    const parsed = parseSavePayload(rawPayload);
    return transaction(async (existingState) => {
      const timestamp = nowMs(now);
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
      // Codes already redeemed on this device stay redeemed whatever is loaded.
      if (existingState?.redeemedCodes || nextState.redeemedCodes) {
        nextState.redeemedCodes = { ...(nextState.redeemedCodes ?? {}), ...(existingState?.redeemedCodes ?? {}) };
      }
      nextState.revision = Math.max(prevRev, Number(nextState.revision) || 0) + 1;
      return {
        state: nextState,
        force: true,
        value: {
          kind: parsed.kind,
          summary: parsed.summary,
          canUndo: Boolean(existingState),
          session: sessionPayload(activeProfile(nextState), timestamp, pocketConfig, diceConfig),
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
          session: sessionPayload(activeProfile(previous), timestamp, pocketConfig, diceConfig),
        },
      };
    });

  call.hasRollback = async () => {
    if (typeof store.getRollback !== "function") return false;
    return Boolean(await store.getRollback());
  };

  /** Sealed archive of the current save (memory card blocks / files). */
  call.captureArchive = async () => {
    const state = await loadState();
    if (!state) return null;
    return createSaveArchiveFromLocalState(state, { exportedAt: isoTime(nowMs(now)) });
  };

  /**
   * Rescue sweep (read-only): every distinct first-edition profile found in
   * any copy of this edition's save (IndexedDB primary / backup / rollback,
   * localStorage mirror), richest first, each with a sealed archive that can
   * be parked in a memory-card block. Book!-edition saves are skipped.
   */
  call.scanFragments = async () => {
    const raw = await scanSaveFragments();
    const current = await loadState();
    const activeId = current?.activeProfileId ?? null;
    const best = new Map();
    for (const fragment of raw) {
      if (fragment.scope !== LOCAL_SCOPE) continue;
      const state = migrateState(fragment.snapshot);
      if (!state) continue;
      for (const profile of Object.values(state.profiles ?? {})) {
        if (!profile || typeof profile !== "object" || !profile.id) continue;
        if (profile.bookState && typeof profile.bookState === "object") continue;
        const entries = Object.entries(profile.collection && typeof profile.collection === "object" ? profile.collection : {});
        const owned = entries.filter(([, n]) => Number(n) > 0);
        const uniqueCards = new Set(owned.map(([k]) => k.split("|")[0])).size;
        const altCards = new Set(owned.filter(([k]) => k.endsWith("|alt")).map(([k]) => k.split("|")[0])).size;
        const totalCopies = owned.reduce((sum, [, n]) => sum + Math.floor(Number(n)), 0);
        const openingsCount = Array.isArray(profile.openings) ? profile.openings.length : 0;
        const coins = nonNegativeInteger(profile.coins);
        if (uniqueCards === 0 && openingsCount === 0 && coins === 0) continue;
        const score = totalCopies * 1000 + openingsCount;
        const prev = best.get(profile.id);
        if (prev && prev.score >= score) continue;
        best.set(profile.id, {
          key: `1:${profile.id}`,
          edition: 1,
          scope: fragment.scope,
          source: fragment.source,
          profileId: profile.id,
          username: profile.username ?? null,
          coins,
          openingsCount,
          uniqueCards,
          altCards,
          totalCopies,
          updatedAt: Number(profile.updatedAt) || 0,
          isCurrent: profile.id === activeId,
          score,
          profile,
          revision: Number(state.revision) || 0,
        });
      }
    }
    return [...best.values()]
      .sort((a, b) => b.score - a.score)
      .map(({ profile, score, revision, ...rest }) => {
        let archive = null;
        try {
          archive = createSaveArchiveFromLocalState(
            { version: 2, activeProfileId: profile.id, profiles: { [profile.id]: profile }, revision },
            { exportedAt: isoTime(nowMs(now)) },
          );
        } catch {
          archive = null;
        }
        return { ...rest, archive };
      });
  };

  call.storageStatus = () => ({
    read: readStatus(),
    write: typeof store.lastWriteStatus === "function" ? store.lastWriteStatus() : null,
  });

  return call;
}

export const bundledLocalApi = createLocalGameApi();
