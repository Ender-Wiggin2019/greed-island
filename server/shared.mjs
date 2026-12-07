/* Runtime-independent game and HTTP logic. */

import {
  ANGEL_BREATH_CARD_ID,
  CARD_EGG_LUCK_BONUSES,
  DEFAULT_ALT_ART_PROBABILITY,
  LUCK_PASSBOOK_CARD_ID,
  MAX_LUCK,
  PACK_CONFIG,
  PALADIN_CARD_ID,
  RISK_DICE_CARD_ID,
  RISK_DICE_CHARGE,
  SILVER_HOUND_CARD_ID,
  STARTER_CARD_ID,
  STARTER_PACK,
  TORAEMON_POCKET,
  applyRiskDiceRoll,
  cardMatchesPack,
  clampLuck,
  computeDiceConsume,
  computeDiceState,
  computeNextLuck,
  computePendingMilestones,
  computePocketClaim,
  computePocketState,
  drawMilestonePack,
  drawPack,
  drawStarterPack,
  eligibleCards,
  findMilestonePack,
  findPack,
  isPaidOpeningPackId,
  packConfigs,
  packView,
  RARE_RANKS,
  STARTER_WELCOME_COINS,
} from '../src/game-rules.js';

export {
  DEFAULT_ALT_ART_PROBABILITY,
  PACK_CONFIG,
  RARE_RANKS,
  RISK_DICE_CHARGE,
  STARTER_CARD_ID,
  STARTER_PACK,
  TORAEMON_POCKET,
  cardMatchesPack,
  computeDiceConsume,
  computeDiceState,
  computePocketClaim,
  computePocketState,
  drawPack,
  drawStarterPack,
  eligibleCards,
  findPack,
  packConfigs,
  packView,
  STARTER_WELCOME_COINS,
};

export const ECONOMY_VERSION = 1;

// Guests are temporary. A new visit also reclaims expired, unregistered saves.
export const expiredGuestSql = `DELETE FROM users
  WHERE is_guest = 1 AND created_at <= ?
  AND NOT EXISTS (SELECT 1 FROM sessions WHERE user_id = users.id AND expires_at > ?)`;

export const DEFAULTS = Object.freeze({
  pocketIntervalMs: TORAEMON_POCKET.intervalMs,
  pocketCoinsPerCharge: TORAEMON_POCKET.coinsPerCharge,
  pocketMaxCharges: TORAEMON_POCKET.maxCharges,
  diceIntervalMs: RISK_DICE_CHARGE.intervalMs,
  diceMaxCharges: RISK_DICE_CHARGE.maxCharges,
  diceOwnedIntervalMs: RISK_DICE_CHARGE.ownedIntervalMs,
  diceOwnedMaxCharges: RISK_DICE_CHARGE.ownedMaxCharges,
  altArtProbability: DEFAULT_ALT_ART_PROBABILITY,
  guestSessionTtlMs: 7 * 24 * 60 * 60 * 1000,
  accountSessionTtlMs: 30 * 24 * 60 * 60 * 1000,
  maxBodyBytes: 1_048_576,
  // 100,000 is supported by both Node WebCrypto and Cloudflare Workers.
  passwordIterations: 100_000,
});

export class HttpError extends Error {
  constructor(status, code, message, details = undefined) {
    super(message);
    this.name = 'HttpError';
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

function getCrypto() {
  if (!globalThis.crypto?.subtle || !globalThis.crypto?.getRandomValues) {
    throw new Error('Web Crypto API is required');
  }
  return globalThis.crypto;
}

function bytesToBase64Url(bytes) {
  let binary = '';
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/u, '');
}

function base64UrlToBytes(value) {
  const normalized = value.replaceAll('-', '+').replaceAll('_', '/') + '==='.slice((value.length + 3) % 4);
  const binary = atob(normalized);
  return Uint8Array.from(binary, (character) => character.charCodeAt(0));
}

export function randomId() {
  if (typeof globalThis.crypto?.randomUUID === 'function') return globalThis.crypto.randomUUID();
  const bytes = new Uint8Array(16);
  getCrypto().getRandomValues(bytes);
  return bytesToBase64Url(bytes);
}

export function randomToken() {
  const bytes = new Uint8Array(32);
  getCrypto().getRandomValues(bytes);
  return bytesToBase64Url(bytes);
}

export async function sha256Base64Url(value) {
  const bytes = new TextEncoder().encode(value);
  return bytesToBase64Url(new Uint8Array(await getCrypto().subtle.digest('SHA-256', bytes)));
}

export async function hashPassword(password, iterations = DEFAULTS.passwordIterations) {
  const salt = new Uint8Array(16);
  getCrypto().getRandomValues(salt);
  const key = await getCrypto().subtle.importKey('raw', new TextEncoder().encode(password), { name: 'PBKDF2' }, false, ['deriveBits']);
  const bits = await getCrypto().subtle.deriveBits({ name: 'PBKDF2', salt, iterations, hash: 'SHA-256' }, key, 256);
  return `pbkdf2$sha256$${iterations}$${bytesToBase64Url(salt)}$${bytesToBase64Url(new Uint8Array(bits))}`;
}

function constantTimeEqual(a, b) {
  if (a.length !== b.length) return false;
  let difference = 0;
  for (let index = 0; index < a.length; index += 1) difference |= a[index] ^ b[index];
  return difference === 0;
}

export async function verifyPassword(password, encoded) {
  if (typeof encoded !== 'string') return false;
  const parts = encoded.split('$');
  if (parts.length !== 5 || parts[0] !== 'pbkdf2' || parts[1] !== 'sha256') return false;
  const iterations = Number(parts[2]);
  if (!Number.isSafeInteger(iterations) || iterations < 10_000 || iterations > 2_000_000) return false;
  let salt;
  let expected;
  try {
    salt = base64UrlToBytes(parts[3]);
    expected = base64UrlToBytes(parts[4]);
  } catch {
    return false;
  }
  try {
    const key = await getCrypto().subtle.importKey('raw', new TextEncoder().encode(password), { name: 'PBKDF2' }, false, ['deriveBits']);
    const bits = await getCrypto().subtle.deriveBits({ name: 'PBKDF2', salt, iterations, hash: 'SHA-256' }, key, expected.byteLength * 8);
    return constantTimeEqual(new Uint8Array(bits), expected);
  } catch {
    return false;
  }
}

export function normalizeUsername(value) {
  if (typeof value !== 'string') return null;
  const username = value.trim().normalize('NFKC');
  const length = Array.from(username).length;
  if (length < 3 || length > 64) return null;
  if (!/^[\p{L}\p{N}][\p{L}\p{N}_.-]*$/u.test(username)) return null;
  return username;
}

export function usernameKey(username) {
  return username.normalize('NFKC').toLocaleLowerCase('en-US');
}

export function validatePassword(value) {
  return typeof value === 'string' && value.length >= 8 && value.length <= 256;
}

export function normalizeCards(value) {
  if (!Array.isArray(value)) return [];
  const seen = new Set();
  const cards = [];
  for (const raw of value) {
    if (!raw || raw.id === undefined || raw.id === null) continue;
    const id = String(raw.id);
    if (seen.has(id)) continue;
    const type = raw.type === 'slot' || raw.type === 'spell' || raw.type === 'item' || raw.type === 'gm' ? raw.type : 'item';
    cards.push({ ...raw, id, type });
    seen.add(id);
  }
  return cards;
}

export function cardsFromJson(text) {
  try {
    return normalizeCards(JSON.parse(text));
  } catch {
    return [];
  }
}

export function cardForResponse(card, variant, fallbackId = undefined) {
  const value = card ? { ...card } : { id: fallbackId };
  value.variant = variant;
  value.isAltArt = variant === 'alt';
  return value;
}

export function parseCookies(header) {
  const result = {};
  if (!header) return result;
  for (const part of header.split(';')) {
    const separator = part.indexOf('=');
    if (separator < 0) continue;
    const key = part.slice(0, separator).trim();
    const value = part.slice(separator + 1).trim();
    if (!key) continue;
    try {
      result[key] = decodeURIComponent(value);
    } catch {
      result[key] = value;
    }
  }
  return result;
}

export function serializeSessionCookie(name, value, { maxAgeMs = undefined, secure = false, sameSite = 'Lax', clear = false } = {}) {
  const normalizedSameSite = ['Lax', 'Strict', 'None'].includes(sameSite) ? sameSite : 'Lax';
  const parts = [`${name}=${clear ? '' : encodeURIComponent(value)}`, 'Path=/', 'HttpOnly', `SameSite=${normalizedSameSite}`];
  if (secure) parts.push('Secure');
  if (clear) {
    parts.push('Max-Age=0', 'Expires=Thu, 01 Jan 1970 00:00:00 GMT');
  } else if (maxAgeMs !== undefined) {
    parts.push(`Max-Age=${Math.max(0, Math.floor(maxAgeMs / 1000))}`);
  }
  return parts.join('; ');
}

export function normalizeCorsOrigins(value) {
  const values = Array.isArray(value) ? value : String(value ?? '').split(',');
  const origins = new Set();
  for (const raw of values) {
    const candidate = String(raw ?? '').trim();
    if (!candidate) continue;
    let parsed;
    try { parsed = new URL(candidate); } catch { continue; }
    if (!['http:', 'https:'].includes(parsed.protocol) || parsed.username || parsed.password || parsed.pathname !== '/' || parsed.search || parsed.hash) continue;
    origins.add(parsed.origin);
  }
  return [...origins];
}

function corsHeaders(origin) {
  return {
    'Access-Control-Allow-Origin': origin,
    'Access-Control-Allow-Credentials': 'true',
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, Idempotency-Key',
    'Access-Control-Max-Age': '600',
    Vary: 'Origin',
  };
}

function requestCorsHeaders(request, corsOrigins) {
  const origin = request.headers.get('Origin');
  if (!origin) return { allowed: true, origin: null };
  return { allowed: origin === new URL(request.url).origin || corsOrigins.includes(origin), origin };
}

function isApiPath(request) {
  const pathname = new URL(request.url).pathname.replace(/\/$/u, '');
  return pathname === '/api' || pathname.startsWith('/api/');
}

function applyCors(response, origin) {
  if (!origin) return response;
  for (const [key, value] of Object.entries(corsHeaders(origin))) response.headers.set(key, value);
  return response;
}

function jsonResponse(value, status = 200, extraHeaders = undefined) {
  const headers = new Headers({
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
    'Referrer-Policy': 'no-referrer',
    ...extraHeaders,
  });
  return new Response(JSON.stringify(value), { status, headers });
}

function normalizeAdminSet(input) {
  const values = Array.isArray(input)
    ? input
    : typeof input === 'string'
      ? input.split(',')
      : [];
  const set = new Set(['ender']);
  for (const raw of values) {
    const k = usernameKey(raw);
    if (k) set.add(k);
  }
  return set;
}

function isAdminUser(user, adminSet) {
  if (!user || Number(user.is_guest)) return false;
  const norm = user.username_norm || usernameKey(user.username);
  return Boolean(norm && adminSet.has(norm));
}

function publicUser(user, adminSet = new Set(['ender'])) {
  return {
    id: user.id,
    kind: Number(user.is_guest) ? 'guest' : 'account',
    username: user.username ?? null,
    isAdmin: isAdminUser(user, adminSet),
  };
}

function isoTime(value) {
  return new Date(Number(value)).toISOString();
}

function openingCards(row) {
  try {
    const value = JSON.parse(row?.cards_json ?? '[]');
    return Array.isArray(value) ? value : [];
  } catch {
    return [];
  }
}

function openingPackView(pack, row, cards, altChance) {
  return packView(pack, altChance, { cost: row?.cost, cardsPerPack: cards.length });
}

function paidOpeningResponse({ opening, pack, cards, catalog, account, replayed, altChance, luckMeta = null }) {
  return {
    openingId: opening.id,
    idempotencyKey: opening.idempotency_key,
    replayed,
    pack: openingPackView(pack, opening, cards, altChance),
    cards: cards.map((draw) => cardForResponse(catalog.get(String(draw.id)), draw.variant, String(draw.id))),
    coins: account.coins,
    luck: account.luck,
    ...(luckMeta && !replayed ? {
      luckBefore: luckMeta.luckBefore,
      luckDelta: luckMeta.luckDelta,
      luckUnlocked: luckMeta.luckUnlocked,
      luckReset: luckMeta.luckReset,
      hitJackpot: luckMeta.hitJackpot,
      consumedMaxLuck: luckMeta.consumedMaxLuck,
      passbookBonus: luckMeta.passbookBonus,
      floorTotal: luckMeta.floorTotal,
      floorContributors: luckMeta.floorContributors,
    } : {}),
  };
}

function diceConfigFor(config, ownsDice) {
  return {
    intervalMs: ownsDice ? config.diceOwnedIntervalMs : config.diceIntervalMs,
    maxCharges: ownsDice ? config.diceOwnedMaxCharges : config.diceMaxCharges,
  };
}

function accountPayload(
  user,
  config,
  serverNow,
  adminSet = new Set(['ender']),
  toraemon = { unlocked: false, variant: null },
  ownsDice = false,
  milestoneMeta = { paidPacksCount: 0, pendingMilestones: [] },
) {
  const pocket = computePocketState({
    unlocked: Boolean(toraemon?.unlocked),
    pocketAccrualAt: Number(user.coin_accrual_at),
    now: serverNow,
    intervalMs: config.pocketIntervalMs,
    coinsPerCharge: config.pocketCoinsPerCharge,
    maxCharges: config.pocketMaxCharges,
  });
  const dice = computeDiceState({
    diceAccrualAt: user.dice_accrual_at ?? null,
    now: serverNow,
    ownsDice,
    ...diceConfigFor(config, ownsDice),
  });
  return {
    authenticated: true,
    user: publicUser(user, adminSet),
    coins: Number(user.coins),
    luck: clampLuck(user.luck ?? 0),
    starterClaimed: Boolean(toraemon?.unlocked),
    toraemonVariant: toraemon?.variant ?? null,
    pocket,
    dice,
    paidPacksCount: Number(milestoneMeta?.paidPacksCount ?? 0),
    pendingMilestones: Array.isArray(milestoneMeta?.pendingMilestones) ? milestoneMeta.pendingMilestones : [],
    // The historical coin-rate fields remain for API compatibility, but only
    // the explicitly claimed Toraemon pocket can add coins now.
    coinRate: {
      amount: 0,
      intervalMs: config.pocketIntervalMs,
      maxCharges: config.pocketMaxCharges,
    },
    lastCoinAt: isoTime(user.coin_accrual_at),
    serverTime: isoTime(serverNow),
  };
}

const ADMIN_RANK_ORDER = ['SS', 'S', 'A', 'B', 'C', 'D', 'E', 'F', 'G', 'H'];

function buildServerAdminStats({ users, openings, collections }, cards, packs, config, serverNow, adminSet) {
  const catalogById = new Map(cards.map((c) => [c.id, c]));
  const collectibleCount = cards.filter((c) => c.type !== 'gm').length;
  const userById = new Map(users.map((u) => [u.id, u]));

  let registeredUsers = 0;
  let guestUsers = 0;
  let totalCoinsInCirculation = 0;

  for (const u of users) {
    if (Number(u.is_guest)) guestUsers += 1;
    else registeredUsers += 1;
    totalCoinsInCirculation += Number(u.coins || 0);
  }

  const userUnique = new Map();
  const userAlt = new Map();
  const discoveredGlobal = new Set();
  for (const row of collections) {
    if (Number(row.copies) <= 0) continue;
    const cid = String(row.card_id);
    const meta = catalogById.get(cid);
    if (meta?.type === 'gm') continue;
    discoveredGlobal.add(cid);
    if (!userUnique.has(row.user_id)) userUnique.set(row.user_id, new Set());
    userUnique.get(row.user_id).add(cid);
    if (row.variant === 'alt') {
      if (!userAlt.has(row.user_id)) userAlt.set(row.user_id, new Set());
      userAlt.get(row.user_id).add(cid);
    }
  }

  const packStats = new Map(
    packs.map((p) => [p.id, { packId: p.id, name: p.name, openings: 0, cardsDrawn: 0, altPulls: 0, coinsSpent: 0 }]),
  );
  const rankCounts = new Map(ADMIN_RANK_ORDER.map((r) => [r, { rank: r, count: 0, altCount: 0 }]));
  const cardCounts = new Map();
  const dailyMap = new Map();
  const userOpeningCounts = new Map();

  for (let d = 13; d >= 0; d--) {
    const dt = new Date(serverNow - d * 86_400_000).toISOString().slice(0, 10);
    dailyMap.set(dt, { date: dt, openings: 0, altPulls: 0, coinsSpent: 0 });
  }

  let totalCardsDrawn = 0;
  let totalAltPulls = 0;
  let totalCoinsSpent = 0;
  const recentOpenings = [];

  for (const row of openings) {
    const cost = Number(row.cost || 0);
    totalCoinsSpent += cost;
    userOpeningCounts.set(row.user_id, (userOpeningCounts.get(row.user_id) || 0) + 1);

    const dayKey = new Date(Number(row.created_at || serverNow)).toISOString().slice(0, 10);
    const dayBucket = dailyMap.get(dayKey);
    if (dayBucket) {
      dayBucket.openings += 1;
      dayBucket.coinsSpent += cost;
    }

    const ps = packStats.get(row.pack_id) ?? {
      packId: row.pack_id,
      name: row.pack_id === STARTER_PACK.id ? STARTER_PACK.name : (findMilestonePack(row.pack_id)?.name ?? row.pack_id),
      openings: 0,
      cardsDrawn: 0,
      altPulls: 0,
      coinsSpent: 0,
    };
    ps.openings += 1;
    ps.coinsSpent += cost;

    let draws = [];
    try { draws = JSON.parse(row.cards_json); } catch { draws = []; }

    let recAlt = 0;
    let recSS = 0;
    const drawnCards = [];

    for (const draw of draws) {
      const cid = String(draw.id);
      const cardMeta = catalogById.get(cid);
      const isAlt = draw.variant === 'alt';
      totalCardsDrawn += 1;
      ps.cardsDrawn += 1;
      if (isAlt) {
        totalAltPulls += 1;
        ps.altPulls += 1;
        recAlt += 1;
        if (dayBucket) dayBucket.altPulls += 1;
      }
      const rank = String(cardMeta?.rank || 'H').toUpperCase();
      if (rank === 'SS') recSS += 1;
      if (rankCounts.has(rank)) {
        const rb = rankCounts.get(rank);
        rb.count += 1;
        if (isAlt) rb.altCount += 1;
      }
      const prev = cardCounts.get(cid) ?? {
        id: cid,
        number: cardMeta?.number || cid,
        name: cardMeta?.name || cid,
        rank: cardMeta?.rank || '—',
        type: cardMeta?.type || 'item',
        count: 0,
        altCount: 0,
      };
      prev.count += 1;
      if (isAlt) prev.altCount += 1;
      cardCounts.set(cid, prev);

      drawnCards.push({
        id: cid,
        number: cardMeta?.number || cid,
        name: cardMeta?.name || cid,
        rank: cardMeta?.rank || '—',
        variant: draw.variant,
      });
    }
    packStats.set(row.pack_id, ps);

    if (recentOpenings.length < 25) {
      const u = userById.get(row.user_id);
      recentOpenings.push({
        openingId: row.id,
        player: u?.username || `游客-${String(row.user_id).slice(-6)}`,
        packId: row.pack_id,
        packName: row.pack_id === STARTER_PACK.id ? STARTER_PACK.name : (findPack(packs, row.pack_id)?.name || row.pack_id),
        cost,
        altCount: recAlt,
        ssCount: recSS,
        cards: drawnCards,
        createdAt: isoTime(row.created_at),
      });
    }
  }

  const players = users
    .map((u) => ({
      id: u.id,
      username: u.username || `游客-${String(u.id).slice(-6)}`,
      kind: Number(u.is_guest) ? 'guest' : 'account',
      isAdmin: isAdminUser(u, adminSet),
      coins: Number(u.coins || 0),
      uniqueCards: userUnique.get(u.id)?.size ?? 0,
      altCards: userAlt.get(u.id)?.size ?? 0,
      openings: userOpeningCounts.get(u.id) ?? 0,
      createdAt: isoTime(u.created_at),
    }))
    .sort((a, b) => b.openings - a.openings || b.uniqueCards - a.uniqueCards)
    .slice(0, 30);

  const topCards = Array.from(cardCounts.values())
    .sort((a, b) => b.count - a.count || b.altCount - a.altCount)
    .slice(0, 12);

  return {
    mode: 'server',
    generatedAt: isoTime(serverNow),
    overview: {
      totalUsers: users.length,
      registeredUsers,
      guestUsers,
      totalOpenings: openings.length,
      totalCardsDrawn,
      totalAltPulls,
      altRatePct: totalCardsDrawn > 0 ? Number(((totalAltPulls / totalCardsDrawn) * 100).toFixed(2)) : 0,
      expectedAltRatePct: Number((config.altArtProbability * 100).toFixed(2)),
      totalCoinsSpent,
      totalCoinsInCirculation,
      uniqueCardsDiscovered: discoveredGlobal.size,
      collectibleCount,
    },
    packBreakdown: Array.from(packStats.values()).map((ps) => ({
      ...ps,
      sharePct: openings.length > 0 ? Number(((ps.openings / openings.length) * 100).toFixed(1)) : 0,
    })),
    rarityDistribution: Array.from(rankCounts.values()).map((rb) => ({
      ...rb,
      sharePct: totalCardsDrawn > 0 ? Number(((rb.count / totalCardsDrawn) * 100).toFixed(1)) : 0,
    })),
    dailyActivity: Array.from(dailyMap.values()),
    topCards,
    players,
    recentOpenings,
  };
}

async function readJson(request, maxBodyBytes) {
  const text = await request.text();
  if (new TextEncoder().encode(text).byteLength > maxBodyBytes) throw new HttpError(413, 'BODY_TOO_LARGE', 'Request body is too large');
  if (!text.trim()) return {};
  try {
    const body = JSON.parse(text);
    if (!body || typeof body !== 'object' || Array.isArray(body)) throw new Error('not object');
    return body;
  } catch {
    throw new HttpError(400, 'INVALID_JSON', 'Request body must be a JSON object');
  }
}

function responseHeadersWithCookie(response, cookie) {
  if (cookie) response.headers.append('Set-Cookie', cookie);
  return response;
}

export function createRuntime(options) {
  const db = options.db;
  const suppliedConfig = options.config ?? {};
  const config = {
    ...DEFAULTS,
    ...suppliedConfig,
    pocketIntervalMs: Number.isSafeInteger(suppliedConfig.pocketIntervalMs) && suppliedConfig.pocketIntervalMs > 0 ? suppliedConfig.pocketIntervalMs : DEFAULTS.pocketIntervalMs,
    pocketCoinsPerCharge: Number.isSafeInteger(suppliedConfig.pocketCoinsPerCharge) && suppliedConfig.pocketCoinsPerCharge > 0 ? suppliedConfig.pocketCoinsPerCharge : DEFAULTS.pocketCoinsPerCharge,
    pocketMaxCharges: Number.isSafeInteger(suppliedConfig.pocketMaxCharges) && suppliedConfig.pocketMaxCharges > 0 ? suppliedConfig.pocketMaxCharges : DEFAULTS.pocketMaxCharges,
    diceIntervalMs: Number.isSafeInteger(suppliedConfig.diceIntervalMs) && suppliedConfig.diceIntervalMs > 0 ? suppliedConfig.diceIntervalMs : DEFAULTS.diceIntervalMs,
    diceMaxCharges: Number.isSafeInteger(suppliedConfig.diceMaxCharges) && suppliedConfig.diceMaxCharges > 0 ? suppliedConfig.diceMaxCharges : DEFAULTS.diceMaxCharges,
    diceOwnedIntervalMs: Number.isSafeInteger(suppliedConfig.diceOwnedIntervalMs) && suppliedConfig.diceOwnedIntervalMs > 0 ? suppliedConfig.diceOwnedIntervalMs : DEFAULTS.diceOwnedIntervalMs,
    diceOwnedMaxCharges: Number.isSafeInteger(suppliedConfig.diceOwnedMaxCharges) && suppliedConfig.diceOwnedMaxCharges > 0 ? suppliedConfig.diceOwnedMaxCharges : DEFAULTS.diceOwnedMaxCharges,
    altArtProbability: typeof suppliedConfig.altArtProbability === 'number' && Number.isFinite(suppliedConfig.altArtProbability) ? Math.min(1, Math.max(0, suppliedConfig.altArtProbability)) : DEFAULTS.altArtProbability,
    maxBodyBytes: Number.isSafeInteger(suppliedConfig.maxBodyBytes) && suppliedConfig.maxBodyBytes > 0 ? suppliedConfig.maxBodyBytes : DEFAULTS.maxBodyBytes,
    passwordIterations: Number.isSafeInteger(suppliedConfig.passwordIterations) ? Math.min(100_000, Math.max(10_000, suppliedConfig.passwordIterations)) : DEFAULTS.passwordIterations,
  };
  const packs = options.packs ?? packConfigs(options.packCosts);
  const cookieName = options.cookieName ?? 'gi_session';
  const secureCookies = options.secureCookies ?? false;
  const corsOrigins = normalizeCorsOrigins(options.corsOrigins);
  const cookieSameSite = ['Lax', 'Strict', 'None'].includes(options.cookieSameSite) ? options.cookieSameSite : (corsOrigins.length ? 'None' : 'Lax');
  if (cookieSameSite === 'None' && !secureCookies) throw new Error('SameSite=None cookies require Secure cookies');
  const now = options.now ?? (() => Date.now());
  const random = options.random ?? Math.random;
  const getCards = options.getCards ?? (async () => []);
  const adminSet = normalizeAdminSet(options.adminUsernames);

  function sessionCookie(token, maxAgeMs) {
    return serializeSessionCookie(cookieName, token, { maxAgeMs, secure: secureCookies, sameSite: cookieSameSite });
  }

  async function currentAuth(request) {
    const rawToken = parseCookies(request.headers.get('Cookie'))[cookieName];
    if (!rawToken || rawToken.length < 20) return null;
    const tokenHash = await sha256Base64Url(rawToken);
    const session = await db.getSession(tokenHash);
    const timestamp = now();
    if (!session || Number(session.expires_at) <= timestamp) {
      if (session) await db.deleteSession(tokenHash);
      return null;
    }
    const user = await db.getUserById(session.user_id);
    if (!user) {
      await db.deleteSession(tokenHash);
      return null;
    }
    return { rawToken, tokenHash, session, user };
  }

  async function settledPayload(userId) {
    const serverNow = now();
    const user = await db.getUserById(userId);
    const toraemon = typeof db.getToraemonStatus === 'function'
      ? await db.getToraemonStatus(userId)
      : { unlocked: false, variant: null };
    let ownsDice = false;
    let paidPacksCount = 0;
    let pendingMilestones = [];
    if (typeof db.getMilestoneProgress === 'function') {
      const progress = await db.getMilestoneProgress(userId);
      ownsDice = Boolean(progress.ownsDice);
      paidPacksCount = Number(progress.paidPacksCount ?? 0);
      const ownedKeyCards = new Set();
      if (progress.ownsPassbook) ownedKeyCards.add(LUCK_PASSBOOK_CARD_ID);
      if (progress.ownsDice) ownedKeyCards.add(RISK_DICE_CARD_ID);
      pendingMilestones = computePendingMilestones({
        paidPacksCount,
        ownedCardIds: ownedKeyCards,
        claimedMilestoneIds: progress.claimedMilestones,
      });
    } else if (typeof db.ownsCard === 'function') {
      ownsDice = await db.ownsCard(userId, RISK_DICE_CARD_ID);
    }
    return accountPayload(user, config, serverNow, adminSet, toraemon, ownsDice, {
      paidPacksCount,
      pendingMilestones,
    });
  }

  async function requireAuth(request) {
    const auth = await currentAuth(request);
    if (!auth) throw new HttpError(401, 'AUTH_REQUIRED', 'Authentication is required');
    return auth;
  }

  async function createSession(userId, ttlMs, persistentCookie = true) {
    const rawToken = randomToken();
    const tokenHash = await sha256Base64Url(rawToken);
    const timestamp = now();
    await db.createSession({ tokenHash, userId, expiresAt: timestamp + (ttlMs ?? config.accountSessionTtlMs), createdAt: timestamp });
    return sessionCookie(rawToken, persistentCookie ? ttlMs : undefined);
  }

  async function route(request) {
    const url = new URL(request.url);
    const path = url.pathname.replace(/\/$/u, '') || '/';
    const method = request.method.toUpperCase();
    const api = path === '/api' || path.startsWith('/api/');
    if (!api) {
      if (options.staticResponse) return options.staticResponse(request);
      return new Response('Not found', { status: 404 });
    }

    if (method === 'GET' && path === '/api/health') return jsonResponse({ ok: true });

    if (method === 'GET' && (path === '/api/auth/me' || path === '/api/me' || path === '/api/session' || path === '/api/state')) {
      const auth = await currentAuth(request);
      if (!auth) {
        return jsonResponse({
          authenticated: false,
          user: null,
          coins: 0,
          starterClaimed: false,
          toraemonVariant: null,
          pocket: computePocketState({
            unlocked: false,
            now: now(),
            intervalMs: config.pocketIntervalMs,
            coinsPerCharge: config.pocketCoinsPerCharge,
            maxCharges: config.pocketMaxCharges,
          }),
          dice: computeDiceState({
            diceAccrualAt: null,
            now: now(),
            ownsDice: false,
            ...diceConfigFor(config, false),
          }),
          paidPacksCount: 0,
          pendingMilestones: [],
          coinRate: {
            amount: 0,
            intervalMs: config.pocketIntervalMs,
            maxCharges: config.pocketMaxCharges,
          },
          serverTime: isoTime(now()),
        });
      }
      return jsonResponse(await settledPayload(auth.user.id));
    }

    if (method === 'POST' && path === '/api/auth/guest') {
      const existing = await currentAuth(request);
      if (existing) return jsonResponse(await settledPayload(existing.user.id));
      const timestamp = now();
      const user = {
        id: randomId(), username: null, usernameNorm: null, passwordHash: null,
        isGuest: true, coins: 0, economyVersion: ECONOMY_VERSION, coinAccrualAt: timestamp,
        createdAt: timestamp, updatedAt: timestamp,
      };
      await db.purgeExpiredGuests(timestamp - config.guestSessionTtlMs, timestamp);
      await db.createUser(user);
      const cookie = await createSession(user.id, config.guestSessionTtlMs, false);
      return responseHeadersWithCookie(jsonResponse(await settledPayload(user.id)), cookie);
    }

    if (method === 'POST' && path === '/api/auth/register') {
      const body = await readJson(request, config.maxBodyBytes);
      const username = normalizeUsername(body.username);
      const password = body.password;
      if (!username) throw new HttpError(400, 'INVALID_USERNAME', 'Username must be 3-64 letters, numbers, _, ., or -');
      if (!validatePassword(password)) throw new HttpError(400, 'INVALID_PASSWORD', 'Password must be 8-256 characters');
      const normalized = usernameKey(username);
      const existingAccount = await db.getUserByUsername(normalized);
      if (existingAccount) throw new HttpError(409, 'USERNAME_TAKEN', 'Username is already registered');
      const passwordHash = await hashPassword(password, config.passwordIterations);
      const auth = await currentAuth(request);
      const timestamp = now();
      let userId;
      if (auth?.user && Number(auth.user.is_guest)) {
        try {
          const converted = await db.convertGuestToAccount({ userId: auth.user.id, username, usernameNorm: normalized, passwordHash, updatedAt: timestamp });
          if (!converted) throw new HttpError(409, 'REGISTER_FAILED', 'Guest session could not be registered');
          userId = auth.user.id;
          await db.deleteSession(auth.tokenHash);
        } catch (error) {
          if (error instanceof HttpError) throw error;
          if (String(error?.message ?? '').toLowerCase().includes('unique')) throw new HttpError(409, 'USERNAME_TAKEN', 'Username is already registered');
          throw error;
        }
      } else if (auth?.user) {
        throw new HttpError(409, 'ALREADY_REGISTERED', 'This session already belongs to an account');
      } else {
        userId = randomId();
        try {
          await db.createUser({
            id: userId, username, usernameNorm: normalized, passwordHash, isGuest: false,
            coins: 0, economyVersion: ECONOMY_VERSION, coinAccrualAt: timestamp, createdAt: timestamp, updatedAt: timestamp,
          });
        } catch (error) {
          if (String(error?.message ?? '').toLowerCase().includes('unique')) throw new HttpError(409, 'USERNAME_TAKEN', 'Username is already registered');
          throw error;
        }
      }
      const cookie = await createSession(userId, config.accountSessionTtlMs);
      return responseHeadersWithCookie(jsonResponse(await settledPayload(userId)), cookie);
    }

    if (method === 'POST' && path === '/api/auth/login') {
      const body = await readJson(request, config.maxBodyBytes);
      const identifier = typeof body.username === 'string' ? body.username : body.identifier;
      const username = normalizeUsername(identifier);
      if (!username || !validatePassword(body.password)) throw new HttpError(401, 'INVALID_CREDENTIALS', 'Invalid username or password');
      const account = await db.getUserByUsername(usernameKey(username));
      if (!account || Number(account.is_guest) || !(await verifyPassword(body.password, account.password_hash))) {
        throw new HttpError(401, 'INVALID_CREDENTIALS', 'Invalid username or password');
      }
      const existing = await currentAuth(request);
      if (existing) await db.deleteSession(existing.tokenHash);
      const remember = body.remember !== false;
      const cookie = await createSession(account.id, remember ? config.accountSessionTtlMs : undefined);
      return responseHeadersWithCookie(jsonResponse(await settledPayload(account.id)), cookie);
    }

    if (method === 'POST' && path === '/api/auth/logout') {
      const auth = await currentAuth(request);
      if (auth) await db.deleteSession(auth.tokenHash);
      return responseHeadersWithCookie(jsonResponse({ ok: true }), serializeSessionCookie(cookieName, '', { clear: true, secure: secureCookies, sameSite: cookieSameSite }));
    }

    if (method === 'GET' && (path === '/api/cards' || path === '/api/cards/catalog')) {
      const cards = normalizeCards(await getCards());
      return jsonResponse({ cards, count: cards.length });
    }

    if (method === 'GET' && path === '/api/packs') {
      return jsonResponse({ defaultOrder: packs.map((pack) => pack.id), packs: packs.map((pack) => packView(pack, config.altArtProbability)) });
    }

    if (method === 'POST' && (path === '/api/starter/open' || path === '/api/packs/starter/open')) {
      const auth = await requireAuth(request);
      const body = await readJson(request, config.maxBodyBytes);
      if (body.expectedUserId !== undefined && body.expectedUserId !== auth.user.id) {
        throw new HttpError(409, 'SESSION_CHANGED', 'Account changed before purchase');
      }
      const headerKey = request.headers.get('Idempotency-Key');
      const candidateKey = headerKey ?? body.idempotencyKey;
      if (candidateKey !== undefined && (typeof candidateKey !== 'string' || !/^[\x21-\x7e]{1,128}$/u.test(candidateKey))) {
        throw new HttpError(400, 'INVALID_IDEMPOTENCY_KEY', 'Idempotency-Key must be 1-128 visible ASCII characters');
      }
      const idempotencyKey = candidateKey ?? `starter-${randomId()}`;
      const cards = normalizeCards(await getCards());
      const draws = drawStarterPack(cards, random, config.altArtProbability);
      if (!draws || draws.length === 0) throw new HttpError(409, 'PACK_UNAVAILABLE', 'Starter pack has no cards available');
      const timestamp = now();
      const opening = await db.openStarterPack({
        id: randomId(),
        userId: auth.user.id,
        card: draws[0],
        idempotencyKey,
        now: timestamp,
        pocketStartAt: timestamp,
      });
      if (opening.status === 'conflict') throw new HttpError(409, 'IDEMPOTENCY_CONFLICT', 'Idempotency-Key was already used for a different pack');
      const catalog = new Map(cards.map((card) => [card.id, card]));
      const storedCards = JSON.parse(opening.opening.cards_json);
      const responseCards = storedCards.map((draw) => cardForResponse(catalog.get(String(draw.id)), draw.variant, String(draw.id)));
      const account = await settledPayload(auth.user.id);
      return jsonResponse({
        openingId: opening.opening.id,
        idempotencyKey: opening.opening.idempotency_key,
        replayed: opening.status === 'replay',
        pack: packView(STARTER_PACK, config.altArtProbability),
        cards: responseCards,
        coins: account.coins,
        welcomeReward: Number(opening.opening.welcome_reward ?? 0),
        starterClaimed: account.starterClaimed,
        toraemonVariant: account.toraemonVariant,
        pocket: account.pocket,
        paidPacksCount: account.paidPacksCount,
        pendingMilestones: account.pendingMilestones,
      });
    }

    if (method === 'POST' && path.startsWith('/api/milestones/') && path.endsWith('/open')) {
      const auth = await requireAuth(request);
      const milestoneId = path.slice('/api/milestones/'.length, -'/open'.length).replace(/\/$/u, '');
      const milestonePack = findMilestonePack(milestoneId);
      if (!milestonePack) throw new HttpError(404, 'PACK_NOT_FOUND', 'Unknown milestone pack');
      const body = await readJson(request, config.maxBodyBytes);
      if (body.expectedUserId !== undefined && body.expectedUserId !== auth.user.id) {
        throw new HttpError(409, 'SESSION_CHANGED', 'Account changed before claiming milestone');
      }
      const headerKey = request.headers.get('Idempotency-Key');
      const candidateKey = headerKey ?? body.idempotencyKey;
      if (candidateKey !== undefined && (typeof candidateKey !== 'string' || !/^[\x21-\x7e]{1,128}$/u.test(candidateKey))) {
        throw new HttpError(400, 'INVALID_IDEMPOTENCY_KEY', 'Idempotency-Key must be 1-128 visible ASCII characters');
      }
      const idempotencyKey = candidateKey ?? `${milestonePack.id}-${randomId()}`;
      const cards = normalizeCards(await getCards());
      const catalog = new Map(cards.map((card) => [card.id, card]));

      const progress = typeof db.getMilestoneProgress === 'function'
        ? await db.getMilestoneProgress(auth.user.id)
        : { paidPacksCount: 0, claimedMilestones: new Set(), ownsPassbook: false, ownsDice: false };
      const alreadyClaimed = progress.claimedMilestones.has(milestonePack.id);
      if (!alreadyClaimed) {
        const ownedKeyCards = new Set();
        if (progress.ownsPassbook) ownedKeyCards.add(LUCK_PASSBOOK_CARD_ID);
        if (progress.ownsDice) ownedKeyCards.add(RISK_DICE_CARD_ID);
        const pending = computePendingMilestones({
          paidPacksCount: progress.paidPacksCount,
          ownedCardIds: ownedKeyCards,
          claimedMilestoneIds: progress.claimedMilestones,
        });
        if (!pending.includes(milestonePack.id)) {
          throw new HttpError(409, 'MILESTONE_NOT_ELIGIBLE', 'Milestone reward pack is not eligible');
        }
      }

      const draws = drawMilestonePack(cards, milestonePack.id, random, config.altArtProbability);
      if (!draws || draws.length === 0) throw new HttpError(409, 'PACK_UNAVAILABLE', 'Milestone card unavailable');
      const timestamp = now();
      const opening = await db.openMilestonePack({
        id: randomId(),
        userId: auth.user.id,
        packId: milestonePack.id,
        card: draws[0],
        idempotencyKey,
        now: timestamp,
      });
      if (opening.status === 'conflict') throw new HttpError(409, 'IDEMPOTENCY_CONFLICT', 'Idempotency-Key was already used for a different pack');
      const storedCards = openingCards(opening.opening);
      const responseCards = storedCards.map((draw) => cardForResponse(catalog.get(String(draw.id)), draw.variant, String(draw.id)));
      const account = await settledPayload(auth.user.id);
      return jsonResponse({
        openingId: opening.opening.id,
        idempotencyKey: opening.opening.idempotency_key,
        replayed: opening.status === 'replay',
        milestoneId: milestonePack.id,
        pack: packView(milestonePack, config.altArtProbability),
        cards: responseCards,
        coins: account.coins,
        luck: account.luck,
        starterClaimed: account.starterClaimed,
        toraemonVariant: account.toraemonVariant,
        pocket: account.pocket,
        dice: account.dice,
        paidPacksCount: account.paidPacksCount,
        pendingMilestones: account.pendingMilestones,
      });
    }

    if (method === 'POST' && path === '/api/pocket/claim') {
      const auth = await requireAuth(request);
      const timestamp = now();
      const result = await db.claimPocket({
        userId: auth.user.id,
        now: timestamp,
        intervalMs: config.pocketIntervalMs,
        coinsPerCharge: config.pocketCoinsPerCharge,
        maxCharges: config.pocketMaxCharges,
      });
      if (result.status === 'locked') {
        throw new HttpError(409, 'POCKET_LOCKED', 'Unlock card A-22 Toraemon first to claim pocket coins');
      }
      const pocket = computePocketState({
        unlocked: true,
        pocketAccrualAt: Number(result.user.coin_accrual_at),
        now: timestamp,
        intervalMs: config.pocketIntervalMs,
        coinsPerCharge: config.pocketCoinsPerCharge,
        maxCharges: config.pocketMaxCharges,
      });
      return jsonResponse({
        claimed: result.status === 'claimed',
        claimedCharges: result.charges,
        earnedCoins: result.earnedCoins,
        coins: Number(result.user.coins),
        pocket,
        serverTime: isoTime(timestamp),
      });
    }

    if (method === 'POST' && path.startsWith('/api/packs/') && path.endsWith('/open')) {
      const auth = await requireAuth(request);
      const packId = path.slice('/api/packs/'.length, -'/open'.length).replace(/\/$/u, '');
      const pack = findPack(packs, packId);
      if (!pack) throw new HttpError(404, 'PACK_NOT_FOUND', 'Unknown pack');
      const body = await readJson(request, config.maxBodyBytes);
      if (body.expectedUserId !== undefined && body.expectedUserId !== auth.user.id) throw new HttpError(409, 'SESSION_CHANGED', 'Account changed before purchase');
      const headerKey = request.headers.get('Idempotency-Key');
      const candidateKey = headerKey ?? body.idempotencyKey;
      if (candidateKey !== undefined && (typeof candidateKey !== 'string' || !/^[\x21-\x7e]{1,128}$/u.test(candidateKey))) {
        throw new HttpError(400, 'INVALID_IDEMPOTENCY_KEY', 'Idempotency-Key must be 1-128 visible ASCII characters');
      }
      const idempotencyKey = candidateKey ?? randomId();
      if (body.count !== undefined && body.count !== pack.cardsPerPack && typeof db.getOpeningByIdempotency === 'function') {
        const existing = await db.getOpeningByIdempotency(auth.user.id, idempotencyKey);
        if (existing) {
          if (existing.pack_id !== pack.id) throw new HttpError(409, 'IDEMPOTENCY_CONFLICT', 'Idempotency-Key was already used for a different pack');
          const replayCards = openingCards(existing);
          if (replayCards.length !== body.count) throw new HttpError(400, 'FIXED_PACK_SIZE', `A pack always contains ${pack.cardsPerPack} cards`);
          const replayCatalog = new Map(normalizeCards(await getCards()).map((card) => [card.id, card]));
          const account = await settledPayload(auth.user.id);
          return jsonResponse(paidOpeningResponse({
            opening: existing,
            pack,
            cards: replayCards,
            catalog: replayCatalog,
            account,
            replayed: true,
            altChance: config.altArtProbability,
          }));
        }
      }
      if (body.count !== undefined && body.count !== pack.cardsPerPack) throw new HttpError(400, 'FIXED_PACK_SIZE', `A pack always contains ${pack.cardsPerPack} cards`);
      const cards = normalizeCards(await getCards());
      const catalog = new Map(cards.map((card) => [card.id, card]));
      const currentLuck = clampLuck(auth.user.luck ?? 0);
      const collectionRows = await db.getCollection(auth.user.id);
      const ownedBefore = new Set(collectionRows.filter((row) => Number(row.copies) > 0).map((row) => String(row.card_id)));
      const hasPassbook = ownedBefore.has(LUCK_PASSBOOK_CARD_ID);
      const hasAngelBreath = ownedBefore.has(ANGEL_BREATH_CARD_ID);
      const hasSilverHound = ownedBefore.has(SILVER_HOUND_CARD_ID);
      let priorPaidDraws = 0;
      if ((!hasPassbook || !ownedBefore.has(RISK_DICE_CARD_ID)) && typeof db.getOpenings === 'function') {
        const openingRows = await db.getOpenings(auth.user.id);
        for (const row of openingRows) {
          if (!isPaidOpeningPackId(row.pack_id)) continue;
          priorPaidDraws += openingCards(row).length;
        }
      }
      const draws = drawPack(cards, pack, random, config.altArtProbability, {
        luck: hasPassbook ? currentLuck : 0,
        ownedCardIds: ownedBefore,
        priorPaidDraws,
        hasAngelBreath,
      });
      if (!draws) throw new HttpError(409, 'PACK_UNAVAILABLE', 'This pack has no cards available');
      const luckMeta = computeNextLuck({
        currentLuck: hasPassbook ? currentLuck : 0,
        draws,
        catalogById: catalog,
        ownedCardIdsBefore: ownedBefore,
        hasPassbook,
        hasSilverHound,
      });
      const opening = await db.chargeAndRecordOpening({
        id: randomId(), userId: auth.user.id, packId: pack.id, cost: pack.cost, cards: draws,
        idempotencyKey, now: now(), nextLuck: luckMeta.nextLuck,
      });
      if (opening.status === 'conflict') throw new HttpError(409, 'IDEMPOTENCY_CONFLICT', 'Idempotency-Key was already used for a different pack');
      if (opening.status === 'insufficient') throw new HttpError(409, 'INSUFFICIENT_COINS', 'Not enough coins for this pack', { required: pack.cost });
      const storedCards = openingCards(opening.opening);
      const account = await settledPayload(auth.user.id);
      return jsonResponse(paidOpeningResponse({
        opening: opening.opening,
        pack,
        cards: storedCards,
        catalog,
        account,
        replayed: opening.status === 'replay',
        altChance: config.altArtProbability,
        luckMeta,
      }));
    }

    if (method === 'POST' && path === '/api/luck/event') {
      const auth = await requireAuth(request);
      const body = await readJson(request, config.maxBodyBytes);
      const event = String(body.event || '');
      const currentLuck = clampLuck(auth.user.luck ?? 0);
      const collectionRows = await db.getCollection(auth.user.id);
      const ownedIds = new Set(collectionRows.filter((row) => Number(row.copies) > 0).map((row) => String(row.card_id)));

      if (event === 'risk_dice') {
        const ownsDice = ownedIds.has(RISK_DICE_CARD_ID);
        const ownsPaladin = ownedIds.has(PALADIN_CARD_ID);
        const timestamp = now();
        const diceConfig = diceConfigFor(config, ownsDice);
        if (!ownsDice) {
          throw new HttpError(409, 'DICE_LOCKED', 'Unlock card 025 Risky Dice first to roll', {
            dice: computeDiceState({ diceAccrualAt: null, now: timestamp, ownsDice: false, ...diceConfig }),
            serverTime: isoTime(timestamp),
          });
        }
        const result = await db.consumeRiskDice({
          userId: auth.user.id,
          ownsDice,
          now: timestamp,
          diceConfig,
          rollFn: (luck) => applyRiskDiceRoll({
            currentLuck: luck,
            ownsDice,
            ownsPaladin,
            random,
          }),
        });
        if (result.status === 'locked') {
          throw new HttpError(409, 'DICE_LOCKED', 'Unlock card 025 Risky Dice first to roll', {
            dice: result.dice,
            serverTime: isoTime(timestamp),
          });
        }
        if (result.status === 'cooldown') {
          throw new HttpError(409, 'DICE_COOLDOWN', 'Risky Dice is recharging', {
            dice: result.dice,
            serverTime: isoTime(timestamp),
          });
        }
        return jsonResponse({
          event: 'risk_dice',
          ...result.roll,
          ownsDice,
          ownsPaladin,
          luck: clampLuck(result.user?.luck ?? result.roll.nextLuck),
          coins: Number(result.user?.coins ?? auth.user.coins),
          dice: result.dice,
          serverTime: isoTime(timestamp),
        });
      }

      if (event === 'card_egg') {
        const cardId = String(body.cardId || '');
        const baseGain = Number(CARD_EGG_LUCK_BONUSES[cardId] ?? 0);
        if (baseGain <= 0) {
          throw new HttpError(400, 'UNKNOWN_CARD_EGG', 'This card does not have a luck easter egg');
        }
        const ownsCard = ownedIds.has(cardId);
        const gain = ownsCard ? baseGain : 0;
        const nextLuck = clampLuck(currentLuck + gain);
        const updated = gain > 0
          ? await db.updateUserLuck({ userId: auth.user.id, nextLuck, coinBonus: 0, now: now() })
          : auth.user;
        return jsonResponse({
          event: 'card_egg',
          cardId,
          ownsCard,
          luckBefore: currentLuck,
          luckDelta: nextLuck - currentLuck,
          luck: clampLuck(updated?.luck ?? nextLuck),
          coins: Number(updated?.coins ?? auth.user.coins),
        });
      }

      throw new HttpError(400, 'INVALID_LUCK_EVENT', 'Unknown luck event');
    }

    if (method === 'GET' && (path === '/api/collection' || path === '/api/cards/collection')) {
      const auth = await requireAuth(request);
      const cards = normalizeCards(await getCards());
      const catalog = new Map(cards.map((card) => [card.id, card]));
      const rows = await db.getCollection(auth.user.id);
      const entries = rows.map((row) => ({
        cardId: String(row.card_id),
        card: cardForResponse(catalog.get(String(row.card_id)), row.variant, String(row.card_id)),
        variant: row.variant,
        isAltArt: row.variant === 'alt',
        copies: Number(row.copies),
      }));
      return jsonResponse({ cards: entries, count: entries.length, totalCopies: entries.reduce((sum, entry) => sum + entry.copies, 0) });
    }

    if (method === 'GET' && (path === '/api/history' || path === '/api/openings')) {
      const auth = await requireAuth(request);
      const cards = normalizeCards(await getCards());
      const catalog = new Map(cards.map((card) => [card.id, card]));
      const rows = await db.getOpenings(auth.user.id);
      const openings = rows.map((row) => {
        const draws = openingCards(row);
        const pack = row.pack_id === STARTER_PACK.id
          ? STARTER_PACK
          : (findMilestonePack(row.pack_id) ?? findPack(packs, row.pack_id) ?? { id: row.pack_id, name: row.pack_id, cost: row.cost, cardsPerPack: draws.length, filter: 'all' });
        return {
          openingId: row.id,
          idempotencyKey: row.idempotency_key,
          pack: openingPackView(pack, row, draws, config.altArtProbability),
          cost: Number(row.cost),
          ...(row.pack_id === STARTER_PACK.id ? { welcomeReward: Number(row.welcome_reward ?? 0) } : {}),
          cards: draws.map((draw) => cardForResponse(catalog.get(String(draw.id)), draw.variant, String(draw.id))),
          createdAt: isoTime(row.created_at),
        };
      });
      return jsonResponse({ openings });
    }

    if (method === 'GET' && path === '/api/admin/stats') {
      const auth = await requireAuth(request);
      if (!isAdminUser(auth.user, adminSet)) {
        throw new HttpError(403, 'ADMIN_REQUIRED', 'Administrator privileges required');
      }
      const cards = normalizeCards(await getCards());
      const rawStats = await db.getAdminStatsData();
      return jsonResponse(buildServerAdminStats(rawStats, cards, packs, config, now(), adminSet));
    }

    throw new HttpError(404, 'NOT_FOUND', 'API route not found');
  }

  return async function handle(request) {
    const cors = requestCorsHeaders(request, corsOrigins);
    if (isApiPath(request) && !cors.allowed) {
      return jsonResponse({ error: { code: 'CORS_ORIGIN_DENIED', message: 'Origin is not allowed' } }, 403);
    }
    if (isApiPath(request) && request.method.toUpperCase() === 'OPTIONS') {
      if (!cors.origin) return new Response(null, { status: 204 });
      const requestedMethod = request.headers.get('Access-Control-Request-Method');
      const requestedHeaders = (request.headers.get('Access-Control-Request-Headers') ?? '').split(',').map((value) => value.trim().toLowerCase()).filter(Boolean);
      const allowedHeaders = new Set(['content-type', 'idempotency-key']);
      if (requestedMethod && !['GET', 'POST'].includes(requestedMethod.toUpperCase())) return jsonResponse({ error: { code: 'CORS_METHOD_DENIED', message: 'Requested method is not allowed' } }, 403);
      if (requestedHeaders.some((header) => !allowedHeaders.has(header))) return jsonResponse({ error: { code: 'CORS_HEADER_DENIED', message: 'Requested header is not allowed' } }, 403);
      return new Response(null, { status: 204, headers: corsHeaders(cors.origin) });
    }
    try {
      const response = await route(request);
      return applyCors(response, cors.origin);
    } catch (error) {
      if (error instanceof HttpError) {
        const details = error.details === undefined ? {} : { details: error.details };
        return applyCors(jsonResponse({ error: { code: error.code, message: error.message, ...details } }, error.status), cors.origin);
      }
      console.error('[greed-island] request failed', error);
      return applyCors(jsonResponse({ error: { code: 'INTERNAL_ERROR', message: 'Internal server error' } }, 500), cors.origin);
    }
  };
}



