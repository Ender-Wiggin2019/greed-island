/* Runtime-independent game and HTTP logic. */

import {
  RECOVERY_TIERS,
  generateRecoveryCode,
  hashRecoveryCode,
  maskRecoveryCode,
  normalizeRecoveryCode,
  tierLabelForCoins,
} from './recovery-codes.mjs';
import {
  buildLocalStateFromMemoryCode,
  parseSavePayload,
  saveEditionOf,
} from '../src/storage/save-archive.js';
import { describeLegacyPayload } from '../src/storage/legacy-bridge.js';
import {
  BOOK_GAMEPLAY_VERSION,
  PLAY_GUIDE_STEPS,
  buildMigratedBetaBookState,
  buildSettledImportBookState,
  createNewPlayerBookState,
  evaluateBookDeck,
  normalizeBookState,
} from '../src/book-engine.js';
import {
  ADVENTURE_ROUTES,
  applyAdventureAction,
  applyBookVisibility,
  applyAffixEquip,
  applyDeckSave,
  buildBookSession,
  collectionSets,
  isRuleError,
  noteRiskDiceRoll,
  prepareBookState,
  resolvePackOpen,
  settleOpenedPack,
} from '../src/adventure-actions.js';
import {
  CARD_EGG_LUCK_BONUSES,
  DEFAULT_ALT_ART_PROBABILITY,
  LUCK_PASSBOOK_CARD_ID,
  PACK_CONFIG,
  RISK_DICE_CARD_ID,
  RISK_DICE_CHARGE,
  STARTER_CARD_ID,
  STARTER_PACK,
  TEN_DRAW_PACK,
  TORAEMON_POCKET,
  applyRiskDiceRoll,
  cardMatchesPack,
  clampLuck,
  computeDiceConsume,
  computeDiceState,
  computePendingMilestones,
  computePocketClaim,
  computePocketState,
  drawMilestonePack,
  drawPack,
  drawStarterPack,
  eligibleCards,
  endgamePackConfigs,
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
  TEN_DRAW_PACK,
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
  guestSessionTtlMs: 365 * 24 * 60 * 60 * 1000,
  accountSessionTtlMs: 365 * 24 * 60 * 60 * 1000,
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

export function cardForResponse(card, variant, fallbackId = undefined, extra = undefined) {
  const value = card ? { ...card } : { id: fallbackId };
  value.variant = variant;
  value.isAltArt = variant === 'alt';
  // Stereo art is draw metadata, not a third persisted collection variant.
  // Preserve it when rebuilding an opening response, replay, history row, or
  // admin ledger from cards_json.
  if (extra?.stereo === true) value.stereo = true;
  if (extra?.rolledAffixes) value.rolledAffixes = extra.rolledAffixes;
  if (extra?.affixOutcomes) value.affixOutcomes = extra.affixOutcomes;
  if (extra?.v5SubAffix !== undefined) value.v5SubAffix = extra.v5SubAffix;
  if (extra?.v5SubAffixOutcome) value.v5SubAffixOutcome = extra.v5SubAffixOutcome;
  if (extra?.dupExpGain) value.dupExpGain = extra.dupExpGain;
  if (extra?.leveledUp) value.leveledUp = true;
  if (extra?.newLevel) value.newLevel = extra.newLevel;
  if (extra?.overflowRefundCoins) value.overflowRefundCoins = extra.overflowRefundCoins;
  if (extra?.extra) value.extra = true;
  if (extra?.extraSource) value.extraSource = String(extra.extraSource);
  if (extra?.bonusFrom) value.bonusFrom = String(extra.bonusFrom);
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
    createdAt: Number(user.created_at),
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

/** Cards that came out of the pack itself (v4 extras / bonus draws excluded). */
function mainDrawCount(cards) {
  return cards.filter((draw) => !draw?.extra && !draw?.bonusFrom).length;
}

function openingPackView(pack, row, cards, altChance) {
  return packView(pack, altChance, { cost: row?.cost, cardsPerPack: mainDrawCount(cards) });
}

function openingMeta(row) {
  if (!row?.meta_json) return null;
  try {
    const parsed = JSON.parse(row.meta_json);
    return parsed && typeof parsed === 'object' ? parsed : null;
  } catch {
    return null;
  }
}

function intOr(value, fallback = 0) {
  const n = Math.trunc(Number(value));
  return Number.isFinite(n) ? n : fallback;
}

function responseCards(cards, catalog) {
  return cards.map((draw) => cardForResponse(catalog.get(String(draw.id)), draw.variant, String(draw.id), draw));
}

function compactDraw(draw, bonusFrom = undefined) {
  const out = { id: String(draw.id), variant: draw.variant === 'alt' ? 'alt' : 'normal' };
  if (draw.stereo === true) out.stereo = true;
  if (draw.extra) out.extra = true;
  if (draw.extraSource) out.extraSource = String(draw.extraSource);
  const from = bonusFrom ?? draw.bonusFrom;
  if (from) out.bonusFrom = String(from);
  if (draw.rolledAffixes !== undefined) out.rolledAffixes = draw.rolledAffixes;
  if (draw.affixOutcomes !== undefined) out.affixOutcomes = draw.affixOutcomes;
  if (draw.v5SubAffix !== undefined) out.v5SubAffix = draw.v5SubAffix;
  if (draw.v5SubAffixOutcome) out.v5SubAffixOutcome = draw.v5SubAffixOutcome;
  if (draw.dupExpGain) out.dupExpGain = draw.dupExpGain;
  if (draw.leveledUp) out.leveledUp = true;
  if (draw.newLevel) out.newLevel = draw.newLevel;
  if (draw.overflowRefundCoins) out.overflowRefundCoins = draw.overflowRefundCoins;
  return out;
}

/** cards_json of a v4 opening: main draws (叠张 extras flagged) then bonus draws (flagged bonusFrom). */
function storedOpeningCards(settled) {
  return [
    ...(settled.draws || []).map((draw) => compactDraw(draw)),
    ...(settled.bonusDraws || []).map((draw) => compactDraw(draw, draw.bonusFrom || 'book')),
  ];
}

const LUCK_META_KEYS = ['luckBefore', 'luckDelta', 'luckUnlocked', 'luckReset', 'hitJackpot', 'consumedMaxLuck', 'passbookBonus', 'floorTotal', 'floorContributors'];

function rewardCollectionCards(settled) {
  return (Array.isArray(settled?.seriesCompletionRewards) ? settled.seriesCompletionRewards : [])
    .filter((reward) => reward && reward.cardId)
    .map((reward) => ({
      id: String(reward.cardId),
      variant: reward.variant === 'alt' ? 'alt' : 'normal',
    }));
}

function hydrateSeriesCompletionRewards(list, catalog) {
  if (!Array.isArray(list) || list.length === 0) return [];
  return list
    .filter((item) => item && item.seriesId && item.cardId)
    .map((item) => {
      const cardId = String(item.cardId);
      const variant = item.variant === 'alt' ? 'alt' : 'normal';
      return {
        seriesId: String(item.seriesId),
        seriesName: String(item.seriesName || item.seriesId),
        seriesDescription: typeof item.seriesDescription === 'string' ? item.seriesDescription : '',
        total: intOr(item.total, Array.isArray(item.memberIds) ? item.memberIds.length : 0),
        memberIds: Array.isArray(item.memberIds) ? item.memberIds.map(String) : [],
        cardId,
        variant,
        isNewAlt: Boolean(item.isNewAlt),
        card: cardForResponse(catalog?.get(cardId), variant, cardId),
      };
    });
}

/** Everything a replay needs to answer with the same shape (stored in pack_openings.meta_json). */
function openingMetaFrom(settled) {
  const meta = {
    rules: 4,
    freePackUsed: Boolean(settled.freePackUsed),
    coinDelta: intOr(settled.coinDelta),
    instantCoins: intOr(settled.instantCoins),
    bookTriggers: Array.isArray(settled.bookTriggers) ? settled.bookTriggers : [],
    instantEvents: Array.isArray(settled.instantEvents) ? settled.instantEvents : [],
    freePacksGranted: settled.freePacksGranted && typeof settled.freePacksGranted === 'object' ? settled.freePacksGranted : {},
    extraDraws: intOr(settled.extraDraws ?? (settled.draws || []).filter((draw) => draw.extra).length),
    newlyUnlockedPacks: Array.isArray(settled.newlyUnlockedPacks) ? settled.newlyUnlockedPacks : [],
    relicEvents: Array.isArray(settled.relicEvents) ? settled.relicEvents : [],
    relicText: typeof settled.relicText === 'string' ? settled.relicText : '',
    seriesCompletionRewards: Array.isArray(settled.seriesCompletionRewards) ? settled.seriesCompletionRewards : [],
  };
  if (settled.luckMeta) meta.luck = Object.fromEntries(LUCK_META_KEYS.map((key) => [key, settled.luckMeta[key]]));
  return meta;
}

/** v4 opening fields (contract §8 「开包响应」); legacy rows answer with neutral defaults. */
function openingV4Fields(meta, fallbackCoinDelta = 0, catalog = null) {
  return {
    bookTriggers: Array.isArray(meta?.bookTriggers) ? meta.bookTriggers : [],
    instantEvents: Array.isArray(meta?.instantEvents) ? meta.instantEvents : [],
    instantCoins: intOr(meta?.instantCoins),
    freePacksGranted: meta?.freePacksGranted && typeof meta.freePacksGranted === 'object' ? meta.freePacksGranted : {},
    extraDraws: intOr(meta?.extraDraws),
    newlyUnlockedPacks: Array.isArray(meta?.newlyUnlockedPacks) ? meta.newlyUnlockedPacks : [],
    relicEvents: Array.isArray(meta?.relicEvents) ? meta.relicEvents : [],
    relicText: typeof meta?.relicText === 'string' ? meta.relicText : '',
    seriesCompletionRewards: hydrateSeriesCompletionRewards(meta?.seriesCompletionRewards, catalog),
    coinDelta: meta && Number.isFinite(Number(meta.coinDelta)) ? intOr(meta.coinDelta) : fallbackCoinDelta,
    freePackUsed: Boolean(meta?.freePackUsed),
  };
}

function sessionEcho(session) {
  return {
    coins: session.coins,
    luck: session.luck,
    passbookActive: session.passbookActive,
    paladinActive: session.paladinActive,
    starterClaimed: session.starterClaimed,
    toraemonVariant: session.toraemonVariant,
    pocket: session.pocket,
    dice: session.dice,
    book: session.book,
    paidPacksCount: session.paidPacksCount,
    pendingMilestones: session.pendingMilestones,
  };
}

function paidOpeningResponse({ opening, pack, catalog, session, replayed, altChance }) {
  const meta = openingMeta(opening);
  const cards = openingCards(opening);
  return {
    openingId: opening.id,
    idempotencyKey: opening.idempotency_key,
    replayed,
    pack: openingPackView(pack, opening, cards, altChance),
    cards: responseCards(cards, catalog),
    ...sessionEcho(session),
    ...openingV4Fields(meta, -Number(opening.cost || 0), catalog),
    ...(meta?.luck && typeof meta.luck === 'object' ? meta.luck : {}),
    session,
  };
}

function giftOpeningResponse({ opening, pack, catalog, session, replayed, altChance, welcomeReward = 0, extra = {} }) {
  const meta = openingMeta(opening);
  const cards = openingCards(opening);
  const fields = openingV4Fields(meta, 0, catalog);
  return {
    openingId: opening.id,
    idempotencyKey: opening.idempotency_key,
    replayed,
    ...extra,
    pack: packView(pack, altChance),
    cards: responseCards(cards, catalog),
    ...(pack.id === STARTER_PACK.id ? { welcomeReward } : {}),
    ...sessionEcho(session),
    ...fields,
    // The wallet's net change also carries the one-time welcome credit.
    coinDelta: fields.coinDelta + welcomeReward,
    session,
  };
}

function diceConfigFor(config, ownsDice) {
  return {
    intervalMs: ownsDice ? config.diceOwnedIntervalMs : config.diceIntervalMs,
    maxCharges: ownsDice ? config.diceOwnedMaxCharges : config.diceMaxCharges,
  };
}

function effectiveServerDiceConfig(config, book, active) {
  const base = diceConfigFor(config, active);
  const speed = Math.max(1, Number(book?.vaultSpeed ?? book?.pocketSpeedMult) || 1);
  const extraCap = Math.max(
    0,
    (Number(book?.riskDiceMaxCharges) || RISK_DICE_CHARGE.ownedMaxCharges) - RISK_DICE_CHARGE.ownedMaxCharges,
  );
  return {
    intervalMs: Math.max(20_000, Math.round(base.intervalMs / speed)),
    maxCharges: active ? base.maxCharges + extraCap : base.maxCharges,
  };
}

function parseBookJson(rawText) {
  if (!rawText) return null;
  try {
    const parsed = JSON.parse(rawText);
    return parsed && typeof parsed === 'object' ? parsed : null;
  } catch {
    return null;
  }
}

/** Rule-layer errors ({ code, status }) become HTTP errors; anything else is rethrown as is. */
function toHttpError(error) {
  if (error instanceof HttpError) return error;
  if (isRuleError(error)) return new HttpError(error.status, error.code, error.message, error.details);
  return error;
}

/** Session payload: every pre-v4 field, plus `adventure` / `luckVisible` (contract §8). */
function accountPayload(ctx, config, adminSet = new Set(['ender'])) {
  const { user, serverNow, toraemon, owned } = ctx;
  const view = buildBookSession({
    bookState: ctx.bookState,
    collection: ctx.collection,
    catalog: ctx.cards,
    catalogById: ctx.catalogById,
    coins: Number(user.coins),
    paidPacksCount: ctx.paidPacksCount,
    now: serverNow,
  });
  const bookEval = view.bookEval;
  const starterUnlocked = Boolean(toraemon?.unlocked);
  const diceActive = Boolean(view.book.hasDice);
  const effDice = effectiveServerDiceConfig(config, view.book, diceActive);
  const pocket = {
    ...view.pocket,
    starterUnlocked,
    activeInBook: bookEval.hasPocket,
    ownsCard: owned.has(STARTER_CARD_ID),
  };
  const dice = {
    ...computeDiceState({
      diceAccrualAt: user.dice_accrual_at ?? null,
      now: serverNow,
      ownsDice: diceActive,
      ...effDice,
    }),
    activeInBook: diceActive,
    ownsCard: owned.has(RISK_DICE_CARD_ID),
  };
  return {
    authenticated: true,
    user: publicUser(user, adminSet),
    coins: Number(user.coins),
    luck: clampLuck(user.luck ?? 0),
    passbookActive: Boolean(view.book.hasPassbook),
    paladinActive: Boolean(view.book.hasPaladin),
    starterClaimed: starterUnlocked,
    toraemonVariant: toraemon?.variant ?? null,
    pocket,
    dice,
    bookState: ctx.bookState,
    book: view.book,
    adventure: view.adventure,
    luckVisible: Boolean(view.luckVisible),
    paidPacksCount: Number(ctx.paidPacksCount ?? 0),
    pendingMilestones: Array.isArray(ctx.pendingMilestones) ? ctx.pendingMilestones : [],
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
      name: row.pack_id === STARTER_PACK.id
        ? STARTER_PACK.name
        : (row.pack_id === TEN_DRAW_PACK.id ? TEN_DRAW_PACK.name : (findMilestonePack(row.pack_id)?.name ?? row.pack_id)),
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
        ...(draw?.stereo === true ? { stereo: true } : {}),
      });
    }
    packStats.set(row.pack_id, ps);

    if (recentOpenings.length < 25) {
      const u = userById.get(row.user_id);
      recentOpenings.push({
        openingId: row.id,
        player: u?.username || `游客-${String(row.user_id).slice(-6)}`,
        packId: row.pack_id,
        packName: row.pack_id === STARTER_PACK.id
          ? STARTER_PACK.name
          : (row.pack_id === TEN_DRAW_PACK.id ? TEN_DRAW_PACK.name : (findPack(packs, row.pack_id)?.name || row.pack_id)),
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

  // A CAS miss means another request changed the save between our read and
  // write: re-read and re-apply a couple of times before giving up with 409.
  const CAS_ATTEMPTS = 3;

  /**
   * Reads everything the rule layer needs for one user and normalizes the
   * stored Book! state (beta migration first, then prepareBookState). A
   * normalized state that differs from the stored text is persisted with a
   * CAS on that text; a lost race simply re-reads.
   */
  async function loadUserBookContext(userId, existingUser = null, existingCards = null) {
    const cards = existingCards ?? normalizeCards(await getCards());
    const catalogById = new Map(cards.map((c) => [c.id, c]));
    let user = existingUser;
    for (let attempt = 0; ; attempt += 1) {
      const serverNow = now();
      if (!user) user = await db.getUserById(userId);
      if (!user) throw new HttpError(401, 'AUTH_REQUIRED', 'Authentication is required');
      const collectionRows = typeof db.getCollection === 'function' ? await db.getCollection(userId) : [];
      const collection = {};
      for (const row of collectionRows) {
        const copies = Math.floor(Number(row.copies || 0));
        if (copies <= 0) continue;
        const key = `${String(row.card_id)}|${row.variant === 'alt' ? 'alt' : 'normal'}`;
        collection[key] = (collection[key] || 0) + copies;
      }
      const { owned, alts } = collectionSets(collection, catalogById);

      const toraemon = typeof db.getToraemonStatus === 'function'
        ? await db.getToraemonStatus(userId)
        : { unlocked: false, variant: null };
      let paidPacksCount = 0;
      let pendingMilestones = [];
      if (typeof db.getMilestoneProgress === 'function') {
        const progress = await db.getMilestoneProgress(userId);
        paidPacksCount = Number(progress.paidPacksCount ?? 0);
        const ownedKeyCards = new Set();
        if (progress.ownsPassbook) ownedKeyCards.add(LUCK_PASSBOOK_CARD_ID);
        if (progress.ownsDice) ownedKeyCards.add(RISK_DICE_CARD_ID);
        pendingMilestones = computePendingMilestones({
          paidPacksCount,
          ownedCardIds: ownedKeyCards,
          claimedMilestoneIds: progress.claimedMilestones,
        });
      }

      const storedText = user.book_json ?? null;
      const hasProgress = owned.size > 0 || paidPacksCount > 0 || Boolean(toraemon?.unlocked);
      let rawBook = parseBookJson(storedText);
      if (!rawBook || Number(rawBook.bookVersion) < BOOK_GAMEPLAY_VERSION) {
        // First-beta saves keep their one-time migration; empty saves start fresh.
        rawBook = hasProgress
          ? buildMigratedBetaBookState({ profileId: userId, collection, paidPacksCount, catalogById, now: serverNow }).bookState
          : null;
      }
      const { bookState, newlyUnlocked } = prepareBookState(rawBook, {
        collection,
        catalog: cards,
        catalogById,
        paidPacksCount,
        legacy: {
          coinAccrualAt: user.coin_accrual_at == null ? null : Number(user.coin_accrual_at),
          hasProgress,
        },
        now: serverNow,
      });

      let bookJson = storedText;
      const nextText = JSON.stringify(bookState);
      if (nextText !== storedText) {
        const saved = await db.applyAdventureMutation({
          userId,
          expectedRev: bookState.rev,
          expectedBookJson: storedText,
          bookJson: nextText,
          coinDelta: 0,
          collectionDelta: [],
          now: serverNow,
        });
        if (saved.status === 'ok') {
          user = saved.user;
          bookJson = nextText;
        } else if (attempt < CAS_ATTEMPTS - 1) {
          user = null;
          continue;
        }
        // Still racing: serve the normalized view; the next write's CAS uses the stored text.
      }

      return {
        user,
        cards,
        catalogById,
        collection,
        owned,
        alts,
        toraemon,
        paidPacksCount,
        pendingMilestones,
        bookState,
        bookJson,
        newlyUnlocked,
        serverNow,
      };
    }
  }

  async function settledPayload(userId, existingCards = null) {
    const ctx = await loadUserBookContext(userId, null, existingCards);
    return accountPayload(ctx, config, adminSet);
  }

  function bookEvalOf(ctx) {
    return evaluateBookDeck({
      bookState: ctx.bookState,
      ownedCardIds: ctx.owned,
      altCardIds: ctx.alts,
      catalogById: ctx.catalogById,
      walletCoins: Number(ctx.user?.coins ?? 0),
      now: ctx.serverNow,
    });
  }

  /**
   * read → apply(ctx) → ONE atomic write (db.applyAdventureMutation, CAS on the
   * stored book_json), retried on conflict. apply() mutates ctx.bookState and
   * returns { coinDelta, nextLuck, collectionDelta, diceAccrualAt, ... }.
   * -> { ctx, plan, user, written }
   */
  async function mutateUserBook(userId, firstUser, cards, apply) {
    let user = firstUser;
    for (let attempt = 0; attempt < CAS_ATTEMPTS; attempt += 1) {
      const ctx = await loadUserBookContext(userId, user, cards);
      user = null;
      const expectedRev = ctx.bookState.rev;
      let plan;
      try {
        plan = apply(ctx) || {};
      } catch (error) {
        throw toHttpError(error);
      }
      const bookJson = JSON.stringify(ctx.bookState);
      const coinDelta = intOr(plan.coinDelta);
      const collectionDelta = (Array.isArray(plan.collectionDelta) ? plan.collectionDelta : [])
        .filter((change) => change && intOr(change.delta) !== 0);
      const currentLuck = clampLuck(ctx.user.luck ?? 0);
      const nextLuck = plan.nextLuck === undefined || plan.nextLuck === null ? currentLuck : clampLuck(plan.nextLuck);
      const luckChanged = nextLuck !== currentLuck;
      if (bookJson === ctx.bookJson && coinDelta === 0 && collectionDelta.length === 0 && !luckChanged && plan.diceAccrualAt === undefined) {
        return { ctx, plan, user: ctx.user, written: false };
      }
      const result = await db.applyAdventureMutation({
        userId,
        expectedRev,
        expectedBookJson: ctx.bookJson,
        bookJson,
        coinDelta,
        nextLuck: luckChanged ? nextLuck : undefined,
        collectionDelta,
        diceAccrualAt: plan.diceAccrualAt,
        now: ctx.serverNow,
      });
      if (result.status === 'ok') return { ctx, plan, user: result.user, written: true };
      if (result.status === 'insufficient') {
        if (result.reason === 'collection') throw new HttpError(409, 'COLLECTION_UNDERFLOW', 'Not enough card copies');
        throw new HttpError(409, 'INSUFFICIENT_COINS', 'Not enough coins');
      }
    }
    throw new HttpError(409, 'STATE_CONFLICT', 'The save changed in another request; please retry');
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
          adventure: null,
          luckVisible: false,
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
        bookJson: JSON.stringify(createNewPlayerBookState()),
        isGuest: true, coins: 0, economyVersion: ECONOMY_VERSION, coinAccrualAt: timestamp,
        createdAt: timestamp, updatedAt: timestamp,
      };
      await db.purgeExpiredGuests(timestamp - config.guestSessionTtlMs, timestamp);
      await db.createUser(user);
      const cookie = await createSession(user.id, config.guestSessionTtlMs, true);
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
            bookJson: JSON.stringify(createNewPlayerBookState()),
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
      let user = auth.user;
      for (let attempt = 0; attempt < CAS_ATTEMPTS; attempt += 1) {
        const ctx = await loadUserBookContext(auth.user.id, user, cards);
        user = null;
        // v4: the starter no longer places 022 itself — the tutorial goes open → place.
        let settled;
        try {
          settled = settleOpenedPack({
            bookState: ctx.bookState,
            pack: STARTER_PACK,
            draws,
            collection: ctx.collection,
            catalog: cards,
            catalogById: ctx.catalogById,
            coins: Number(ctx.user.coins),
            luck: clampLuck(ctx.user.luck ?? 0),
            paidPacksCountAfter: ctx.paidPacksCount,
            chargeCost: 0,
            isPaid: false,
            updateLuck: false,
            random,
            now: ctx.serverNow,
          });
        } catch (error) {
          throw toHttpError(error);
        }
        const stored = storedOpeningCards(settled);
        const opening = await db.openStarterPack({
          id: randomId(),
          userId: auth.user.id,
          card: stored[0],
          cards: stored,
          rewardCards: rewardCollectionCards(settled),
          idempotencyKey,
          now: ctx.serverNow,
          pocketStartAt: ctx.serverNow,
          bookJson: JSON.stringify(ctx.bookState),
          metaJson: JSON.stringify(openingMetaFrom(settled)),
          coinDelta: settled.coinDelta,
          nextLuck: settled.nextLuck !== clampLuck(ctx.user.luck ?? 0) ? settled.nextLuck : undefined,
          expectedBookJson: ctx.bookJson,
        });
        if (opening.status === 'stale') continue;
        if (opening.status === 'conflict') throw new HttpError(409, 'IDEMPOTENCY_CONFLICT', 'Idempotency-Key was already used for a different pack');
        if (opening.status === 'insufficient') throw new HttpError(409, 'INSUFFICIENT_COINS', 'Not enough coins');
        const session = await settledPayload(auth.user.id, cards);
        return jsonResponse(giftOpeningResponse({
          opening: opening.opening,
          pack: STARTER_PACK,
          catalog: ctx.catalogById,
          session,
          replayed: opening.status === 'replay',
          altChance: config.altArtProbability,
          welcomeReward: Number(opening.opening.welcome_reward ?? 0),
        }));
      }
      throw new HttpError(409, 'STATE_CONFLICT', 'The save changed in another request; please retry');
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
      let user = auth.user;
      for (let attempt = 0; attempt < CAS_ATTEMPTS; attempt += 1) {
        const ctx = await loadUserBookContext(auth.user.id, user, cards);
        user = null;
        let settled;
        try {
          settled = settleOpenedPack({
            bookState: ctx.bookState,
            pack: milestonePack,
            draws,
            collection: ctx.collection,
            catalog: cards,
            catalogById: ctx.catalogById,
            coins: Number(ctx.user.coins),
            luck: clampLuck(ctx.user.luck ?? 0),
            paidPacksCountAfter: ctx.paidPacksCount,
            chargeCost: 0,
            isPaid: false,
            updateLuck: false,
            random,
            now: ctx.serverNow,
          });
        } catch (error) {
          throw toHttpError(error);
        }
        const stored = storedOpeningCards(settled);
        const opening = await db.openMilestonePack({
          id: randomId(),
          userId: auth.user.id,
          packId: milestonePack.id,
          card: stored[0],
          cards: stored,
          rewardCards: rewardCollectionCards(settled),
          idempotencyKey,
          now: ctx.serverNow,
          bookJson: JSON.stringify(ctx.bookState),
          metaJson: JSON.stringify(openingMetaFrom(settled)),
          coinDelta: settled.coinDelta,
          nextLuck: settled.nextLuck !== clampLuck(ctx.user.luck ?? 0) ? settled.nextLuck : undefined,
          expectedBookJson: ctx.bookJson,
        });
        if (opening.status === 'stale') continue;
        if (opening.status === 'conflict') throw new HttpError(409, 'IDEMPOTENCY_CONFLICT', 'Idempotency-Key was already used for a different pack');
        if (opening.status === 'insufficient') throw new HttpError(409, 'INSUFFICIENT_COINS', 'Not enough coins');
        const session = await settledPayload(auth.user.id, cards);
        return jsonResponse(giftOpeningResponse({
          opening: opening.opening,
          pack: milestonePack,
          catalog: ctx.catalogById,
          session,
          replayed: opening.status === 'replay',
          altChance: config.altArtProbability,
          extra: { milestoneId: milestonePack.id },
        }));
      }
      throw new HttpError(409, 'STATE_CONFLICT', 'The save changed in another request; please retry');
    }

    // v4 adventure routes (contract §8): read → applyAdventureAction → ONE atomic write.
    if (method === 'POST' && path.startsWith('/api/') && ADVENTURE_ROUTES.includes(path.slice('/api/'.length))) {
      const auth = await requireAuth(request);
      const route = path.slice('/api/'.length);
      const body = await readJson(request, config.maxBodyBytes);
      if (body.expectedUserId !== undefined && body.expectedUserId !== auth.user.id) {
        throw new HttpError(409, 'SESSION_CHANGED', 'Account changed before this action');
      }
      const cards = normalizeCards(await getCards());
      const { plan } = await mutateUserBook(auth.user.id, auth.user, cards, (ctx) => {
        const result = applyAdventureAction(route, body, {
          bookState: ctx.bookState,
          collection: ctx.collection,
          catalog: ctx.cards,
          catalogById: ctx.catalogById,
          coins: Number(ctx.user.coins),
          luck: clampLuck(ctx.user.luck ?? 0),
          paidPacksCount: ctx.paidPacksCount,
          now: ctx.serverNow,
          random,
        });
        return {
          result,
          coinDelta: result.coinDelta,
          nextLuck: result.luckDelta !== 0 ? result.nextLuck : undefined,
          collectionDelta: result.collectionDelta,
        };
      });
      const session = await settledPayload(auth.user.id, cards);
      const payload = {
        ...plan.result.response,
        coins: session.coins,
        coinDelta: intOr(plan.result.coinDelta),
        luck: session.luck,
        session,
        serverTime: session.serverTime,
      };
      if (route === 'pocket/claim') payload.pocket = session.pocket;
      return jsonResponse(payload);
    }

    // Explicit lifecycle boundary for offline Book! accrual. Session polling
    // remains read-only; only hidden/visible transitions can consume a window.
    if (method === 'POST' && path === '/api/book/offline') {
      const auth = await requireAuth(request);
      const body = await readJson(request, config.maxBodyBytes);
      const phase = String(body.phase || '');
      if (phase !== 'hidden' && phase !== 'visible') {
        throw new HttpError(400, 'INVALID_OFFLINE_PHASE', 'Invalid offline lifecycle phase');
      }
      const cards = normalizeCards(await getCards());
      let outcome = { changed: false };
      await mutateUserBook(auth.user.id, auth.user, cards, (ctx) => {
        outcome = applyBookVisibility(ctx.bookState, phase, {
          collection: ctx.collection,
          catalog: ctx.cards,
          catalogById: ctx.catalogById,
          now: ctx.serverNow,
          coins: Number(ctx.user?.coins || 0),
          luck: clampLuck(ctx.user?.luck ?? 0),
          random,
        }) || { changed: false };
        return {};
      });
      const session = await settledPayload(auth.user.id, cards);
      return jsonResponse({ session, changed: Boolean(outcome.changed) });
    }

    if (method === 'POST' && path.startsWith('/api/packs/') && path.endsWith('/open')) {
      const auth = await requireAuth(request);
      const packId = path.slice('/api/packs/'.length, -'/open'.length).replace(/\/$/u, '');
      // trade_ten is a canonical paid special opening, intentionally absent
      // from the ordinary pack list. Never trust a caller-supplied pack
      // object/config for this id.
      const pack = packId === TEN_DRAW_PACK.id
        ? TEN_DRAW_PACK
        : (findPack(packs, packId) ?? findPack(endgamePackConfigs(config.packCosts), packId));
      if (!pack) throw new HttpError(404, 'PACK_NOT_FOUND', 'Unknown pack');
      const body = await readJson(request, config.maxBodyBytes);
      if (body.expectedUserId !== undefined && body.expectedUserId !== auth.user.id) throw new HttpError(409, 'SESSION_CHANGED', 'Account changed before purchase');
      const headerKey = request.headers.get('Idempotency-Key');
      const candidateKey = headerKey ?? body.idempotencyKey;
      if (candidateKey !== undefined && (typeof candidateKey !== 'string' || !/^[\x21-\x7e]{1,128}$/u.test(candidateKey))) {
        throw new HttpError(400, 'INVALID_IDEMPOTENCY_KEY', 'Idempotency-Key must be 1-128 visible ASCII characters');
      }
      const idempotencyKey = candidateKey ?? randomId();
      const cards = normalizeCards(await getCards());
      const catalog = new Map(cards.map((card) => [card.id, card]));
      if (typeof db.getOpeningByIdempotency === 'function') {
        const existing = await db.getOpeningByIdempotency(auth.user.id, idempotencyKey);
        if (existing) {
          if (existing.pack_id !== pack.id) throw new HttpError(409, 'IDEMPOTENCY_CONFLICT', 'Idempotency-Key was already used for a different pack');
          const replayMain = mainDrawCount(openingCards(existing));
          if (body.count !== undefined && body.count !== pack.cardsPerPack && replayMain !== body.count) {
            throw new HttpError(400, 'FIXED_PACK_SIZE', `A pack always contains ${pack.cardsPerPack} cards`);
          }
          const session = await settledPayload(auth.user.id, cards);
          return jsonResponse(paidOpeningResponse({
            opening: existing, pack, catalog, session, replayed: true, altChance: config.altArtProbability,
          }));
        }
      }
      if (body.count !== undefined && body.count !== pack.cardsPerPack) throw new HttpError(400, 'FIXED_PACK_SIZE', `A pack always contains ${pack.cardsPerPack} cards`);

      let user = auth.user;
      for (let attempt = 0; attempt < CAS_ATTEMPTS; attempt += 1) {
        const ctx = await loadUserBookContext(auth.user.id, user, cards);
        user = null;
        // Pity (013 / 025) counts paid packs opened (excluding free vouchers), never card count.
        let result;
        try {
          result = resolvePackOpen({
            fullArtType: body.fullArtType,
            expectedCost: body.expectedCost,
            bookState: ctx.bookState,
            pack,
            catalog: cards,
            catalogById: ctx.catalogById,
            collection: ctx.collection,
            coins: Number(ctx.user.coins),
            luck: clampLuck(ctx.user.luck ?? 0),
            paidPacksCount: ctx.paidPacksCount,
            random,
            now: ctx.serverNow,
            altArtProbability: config.altArtProbability,
          });
        } catch (error) {
          throw toHttpError(error);
        }
        const opening = await db.chargeAndRecordOpening({
          id: randomId(),
          userId: auth.user.id,
          packId: pack.id,
          cost: result.chargeCost,
          coinDelta: result.coinDelta,
          cards: storedOpeningCards(result),
          rewardCards: rewardCollectionCards(result),
          idempotencyKey,
          now: ctx.serverNow,
          nextLuck: result.nextLuck,
          bookJson: JSON.stringify(ctx.bookState),
          metaJson: JSON.stringify(openingMetaFrom(result)),
          expectedBookJson: ctx.bookJson,
        });
        if (opening.status === 'stale') continue;
        if (opening.status === 'conflict') throw new HttpError(409, 'IDEMPOTENCY_CONFLICT', 'Idempotency-Key was already used for a different pack');
        if (opening.status === 'insufficient') throw new HttpError(409, 'INSUFFICIENT_COINS', 'Not enough coins for this pack', { required: result.chargeCost });
        const session = await settledPayload(auth.user.id, cards);
        return jsonResponse(paidOpeningResponse({
          opening: opening.opening,
          pack,
          catalog,
          session,
          replayed: opening.status === 'replay',
          altChance: config.altArtProbability,
        }));
      }
      throw new HttpError(409, 'STATE_CONFLICT', 'The save changed in another request; please retry');
    }

    if (method === 'POST' && path === '/api/book/deck') {
      const auth = await requireAuth(request);
      const body = await readJson(request, config.maxBodyBytes);
      const cards = normalizeCards(await getCards());
      await mutateUserBook(auth.user.id, auth.user, cards, (ctx) => {
        applyDeckSave(ctx.bookState, body.deck, {
          collection: ctx.collection,
          catalog: ctx.cards,
          catalogById: ctx.catalogById,
          now: ctx.serverNow,
          presetId: body.presetId ?? null,
          presetName: body.presetName ?? null,
          enforceCooldown: Boolean(body.enforceCooldown),
          activatePreset: body.activatePreset !== false,
        });
      });
      return jsonResponse(await settledPayload(auth.user.id, cards));
    }

    if (method === 'POST' && path === '/api/book/card-affix') {
      const auth = await requireAuth(request);
      const body = await readJson(request, config.maxBodyBytes);
      const cards = normalizeCards(await getCards());
      await mutateUserBook(auth.user.id, auth.user, cards, (ctx) => {
        applyAffixEquip(ctx.bookState, { cardId: body.cardId, equipped: body.equipped }, {
          collection: ctx.collection,
          catalog: ctx.cards,
          catalogById: ctx.catalogById,
          now: ctx.serverNow,
        });
        return {};
      });
      return jsonResponse(await settledPayload(auth.user.id, cards));
    }

    if (method === 'POST' && path === '/api/book/claim-migration') {
      const auth = await requireAuth(request);
      const cards = normalizeCards(await getCards());
      let outcome = { present: false, claimed: false, grantCoins: 0 };
      await mutateUserBook(auth.user.id, auth.user, cards, (ctx) => {
        const mig = ctx.bookState.betaMigration;
        outcome = { present: Boolean(mig), claimed: false, grantCoins: 0 };
        if (!mig || (mig.claimed && mig.acknowledged)) return {};
        if (!mig.claimed) {
          outcome.grantCoins = Math.max(0, Math.floor(Number(mig.grantCoins) || 0));
          outcome.claimed = true;
          mig.claimed = true;
        }
        mig.acknowledged = true;
        ctx.bookState.rev = intOr(ctx.bookState.rev) + 1;
        return { coinDelta: outcome.grantCoins };
      });
      const session = await settledPayload(auth.user.id, cards);
      if (!outcome.present) return jsonResponse({ claimed: false, grantCoins: 0, session });
      return jsonResponse({ claimed: outcome.claimed, grantCoins: outcome.grantCoins, coins: session.coins, session });
    }

    if (method === 'POST' && path === '/api/book/guide-step') {
      const auth = await requireAuth(request);
      const body = await readJson(request, config.maxBodyBytes);
      const stepId = String(body.stepId || '');
      const stepDef = PLAY_GUIDE_STEPS.find((s) => s.id === stepId);
      if (!stepDef) throw new HttpError(400, 'INVALID_GUIDE_STEP', 'Unknown guide step');
      const cards = normalizeCards(await getCards());
      let claimedNow = false;
      let reward = 0;
      await mutateUserBook(auth.user.id, auth.user, cards, (ctx) => {
        claimedNow = false;
        reward = 0;
        if (ctx.bookState.guideClaimedSteps.includes(stepId)) return {};
        ctx.bookState.guideClaimedSteps.push(stepId);
        ctx.bookState.rev = intOr(ctx.bookState.rev) + 1;
        claimedNow = true;
        reward = Math.max(0, Number(stepDef.rewardCoins) || 0);
        return { coinDelta: reward };
      });
      const session = await settledPayload(auth.user.id, cards);
      if (!claimedNow) return jsonResponse({ claimed: false, rewardCoins: 0, session });
      return jsonResponse({ claimed: true, rewardCoins: reward, coins: session.coins, session });
    }

    if (method === 'POST' && path === '/api/luck/event') {
      const auth = await requireAuth(request);
      const body = await readJson(request, config.maxBodyBytes);
      const event = String(body.event || '');
      const currentLuck = clampLuck(auth.user.luck ?? 0);
      const ctx = await loadUserBookContext(auth.user.id, auth.user);
      const bookView = buildBookSession({
        bookState: ctx.bookState,
        collection: ctx.collection,
        catalog: ctx.cards,
        catalogById: ctx.catalogById,
        coins: Number(auth.user.coins),
        paidPacksCount: ctx.paidPacksCount,
        now: ctx.serverNow,
      });

      if (event === 'risk_dice') {
        const ownsDice = Boolean(bookView.book.hasDice);
        const ownsPaladin = Boolean(bookView.book.hasPaladin);
        const hasDarkJade = Boolean(bookView.book.hasDarkJade);
        const timestamp = now();
        const diceConfig = effectiveServerDiceConfig(config, bookView.book, ownsDice);
        if (!ownsDice) {
          throw new HttpError(409, 'DICE_LOCKED', 'Place card 025 Risky Dice in Book! first to roll', {
            dice: { ...computeDiceState({ diceAccrualAt: null, now: timestamp, ownsDice: false, ...diceConfig }), activeInBook: false, ownsCard: ctx.owned.has(RISK_DICE_CARD_ID) },
            serverTime: isoTime(timestamp),
          });
        }
        const result = await db.consumeRiskDice({
          userId: auth.user.id,
          ownsDice,
          now: timestamp,
          diceConfig,
          // v4: luck always accrues; 013 only makes the meter visible.
          rollFn: (luck) => applyRiskDiceRoll({
            currentLuck: luck,
            ownsDice,
            ownsPaladin,
            hasDarkJade,
            rewardMult: bookView.book?.riskDiceRewardMult ?? 1,
            darkJadeCoins: bookView.book?.darkJadeCoins ?? 25,
            paladinLuckBonus: bookView.book?.paladinLuckBonus ?? 10,
            random,
          }),
        });
        if (result.status === 'locked') {
          throw new HttpError(409, 'DICE_LOCKED', 'Place card 025 Risky Dice in Book! first to roll', {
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
        const finalLuck = clampLuck(result.user?.luck ?? result.roll.nextLuck);
        const finalCoins = Number(result.user?.coins ?? auth.user.coins);
        let updatedEventGauge = null;
        try {
          await mutateUserBook(auth.user.id, result.user ?? auth.user, ctx.cards, (mctx) => {
            noteRiskDiceRoll(mctx.bookState, {
              owned: mctx.owned,
              alts: mctx.alts,
              coins: finalCoins,
              luck: finalLuck,
              paidPacksCount: mctx.paidPacksCount,
              now: timestamp,
            });
            updatedEventGauge = mctx.bookState?.eventGauge || null;
            return {};
          });
        } catch {
          // Best-effort journey sync; never fail a completed dice roll.
        }
        return jsonResponse({
          event: 'risk_dice',
          ...result.roll,
          ownsDice,
          ownsPaladin,
          luck: finalLuck,
          coins: finalCoins,
          dice: { ...result.dice, activeInBook: true, ownsCard: true },
          eventGauge: updatedEventGauge,
          serverTime: isoTime(timestamp),
        });
      }

      if (event === 'card_egg') {
        const cardId = String(body.cardId || '');
        const baseGain = Number(CARD_EGG_LUCK_BONUSES[cardId] ?? 0);
        if (baseGain <= 0) {
          throw new HttpError(400, 'UNKNOWN_CARD_EGG', 'This card does not have a luck easter egg');
        }
        const ownsCard = ctx.owned.has(cardId);
        // v4: owning the card is enough; 013 no longer gates luck gains.
        const gain = ownsCard ? baseGain : 0;
        const nextLuck = clampLuck(currentLuck + gain);
        const updated = gain > 0 && nextLuck !== currentLuck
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
        const meta = openingMeta(row);
        const seriesRewards = hydrateSeriesCompletionRewards(meta?.seriesCompletionRewards, catalog);
        const pack = row.pack_id === STARTER_PACK.id
          ? STARTER_PACK
          : (row.pack_id === TEN_DRAW_PACK.id
            ? TEN_DRAW_PACK
            : (findMilestonePack(row.pack_id) ?? findPack(packs, row.pack_id) ?? findPack(endgamePackConfigs(config.packCosts), row.pack_id) ?? { id: row.pack_id, name: row.pack_id, cost: row.cost, cardsPerPack: draws.length, filter: 'all' }));
        return {
          openingId: row.id,
          idempotencyKey: row.idempotency_key,
          pack: openingPackView(pack, row, draws, config.altArtProbability),
          cost: Number(row.cost),
          ...(meta?.freePackUsed ? { freePackUsed: true } : {}),
          ...(row.pack_id === STARTER_PACK.id ? { welcomeReward: Number(row.welcome_reward ?? 0) } : {}),
          ...(seriesRewards.length > 0 ? { seriesCompletionRewards: seriesRewards } : {}),
          cards: draws.map((draw) => cardForResponse(
            catalog.get(String(draw.id)),
            draw.variant,
            String(draw.id),
            { stereo: draw.stereo, extra: draw.extra, extraSource: draw.extraSource, bonusFrom: draw.bonusFrom },
          )),
          createdAt: isoTime(row.created_at),
        };
      });
      return jsonResponse({ openings });
    }

    if (method === 'POST' && path === '/api/save/import-cloud') {
      const auth = await requireAuth(request);
      const body = await readJson(request, config.maxBodyBytes);
      const rawPayload = body.payload;
      if (rawPayload === undefined || rawPayload === null || rawPayload === '') {
        throw new HttpError(400, 'INVALID_SAVE', 'Missing save payload');
      }
      let parsed;
      try {
        parsed = parseSavePayload(rawPayload);
      } catch (err) {
        throw new HttpError(400, 'INVALID_SAVE', err?.message || 'Save seal verification failed');
      }
      if (saveEditionOf(parsed) !== 2) {
        // First-edition saves stay in the first edition; they can only fund a
        // "join v2" supply grant (/api/legacy/join), never be copied in.
        throw new HttpError(400, 'LEGACY_EDITION_SAVE', 'First-edition saves cannot be imported into the Book! edition');
      }
      const timestamp = now();
      const normalizedState = parsed.kind === 'archive'
        ? parsed.state
        : buildLocalStateFromMemoryCode(parsed, timestamp);
      const profiles = normalizedState?.profiles && typeof normalizedState.profiles === 'object'
        ? normalizedState.profiles
        : {};
      const profile = profiles[normalizedState?.activeProfileId] ?? Object.values(profiles)[0];
      if (!profile || typeof profile !== 'object') {
        throw new HttpError(400, 'INVALID_SAVE', 'No valid profile found in save payload');
      }

      const cards = normalizeCards(await getCards());
      const validIds = new Set(cards.filter((c) => c.type !== 'gm').map((c) => c.id));
      const collectionEntries = [];
      for (const [key, copies] of Object.entries(profile.collection || {})) {
        const [cardId, variant] = String(key).split('|');
        const safeCopies = Math.max(0, Math.min(9999, Math.floor(Number(copies) || 0)));
        if (!validIds.has(cardId) || safeCopies <= 0) continue;
        collectionEntries.push({
          cardId,
          variant: variant === 'alt' ? 'alt' : 'normal',
          copies: safeCopies,
        });
      }

      const rawOpenings = Array.isArray(profile.openings) ? profile.openings : [];
      const pinnedOpenings = rawOpenings.filter(
        (rec) => rec?.packId === STARTER_PACK.id || Boolean(findMilestonePack(rec?.packId)),
      );
      const tailOpenings = rawOpenings.slice(-200);
      const seenOpeningIds = new Set();
      const mergedOpenings = [];
      for (const rec of [...pinnedOpenings, ...tailOpenings]) {
        if (!rec || typeof rec !== 'object') continue;
        const oid = String(rec.openingId || randomId());
        if (seenOpeningIds.has(oid)) continue;
        seenOpeningIds.add(oid);
        const rawDraws = [
          ...(Array.isArray(rec.cards) ? rec.cards : []),
          ...(Array.isArray(rec.bonusDraws) ? rec.bonusDraws : []),
        ];
        const recCards = rawDraws
          .map((c) => ({
            id: String(c?.id || ''),
            variant: c?.variant === 'alt' ? 'alt' : 'normal',
            ...(c?.stereo === true ? { stereo: true } : {}),
            ...(c?.extra === true ? { extra: true } : {}),
            ...(typeof c?.extraSource === 'string' && c.extraSource ? { extraSource: c.extraSource } : {}),
            ...(typeof c?.bonusFrom === 'string' && c.bonusFrom ? { bonusFrom: c.bonusFrom } : {}),
          }))
          .filter((c) => validIds.has(c.id));
        const metaObj = {};
        if (rec.freePackUsed) metaObj.freePackUsed = true;
        if (Array.isArray(rec.seriesCompletionRewards) && rec.seriesCompletionRewards.length > 0) {
          metaObj.seriesCompletionRewards = rec.seriesCompletionRewards;
        }
        mergedOpenings.push({
          id: oid,
          packId: String(rec.packId || 'relic'),
          cost: Math.max(0, Math.floor(Number(rec.cost) || 0)),
          cards: recCards,
          idempotencyKey: String(rec.idempotencyKey || `imp-${oid}`),
          welcomeReward: Math.max(0, Math.floor(Number(rec.welcomeReward) || 0)),
          metaJson: Object.keys(metaObj).length > 0 ? JSON.stringify(metaObj) : null,
          createdAt: Number(rec.createdAt) || timestamp,
        });
      }

      // If memory code marked starterClaimed without an opening row, synthesize the starter opening marker
      const hasStarterRow = mergedOpenings.some((o) => o.packId === STARTER_PACK.id);
      if (profile.starterClaimed && !hasStarterRow) {
        const starterVar = collectionEntries.some((c) => c.cardId === STARTER_CARD_ID && c.variant === 'alt')
          ? 'alt'
          : 'normal';
        mergedOpenings.unshift({
          id: `imp-starter-${randomId()}`,
          packId: STARTER_PACK.id,
          cost: 0,
          cards: [{ id: STARTER_CARD_ID, variant: starterVar }],
          idempotencyKey: `imp-starter-${timestamp}`,
          welcomeReward: 0,
          metaJson: null,
          createdAt: Number(profile.createdAt) || timestamp,
        });
      }

      // Only Book!-edition saves reach this point. Keep their full v6 Book! state via prepareBookState;
      // when the payload carries none (legacy GI1 codes / minimal server snapshots), settle one cleanly.
      const importCollectionMap = Object.fromEntries(collectionEntries.map((e) => [`${e.cardId}|${e.variant}`, e.copies]));
      const importPaidCount =
        mergedOpenings.filter(
          (o) => isPaidOpeningPackId(o.packId) && !String(o.metaJson || '').includes('"freePackUsed":true'),
        ).length + Math.max(0, Math.floor(Number(profile.paidPacksCountOffset) || 0));
      const importCatalogById = new Map(cards.map((c) => [c.id, c]));
      const preparedBook =
        profile.bookState && Number(profile.bookState.bookVersion) >= BOOK_GAMEPLAY_VERSION
          ? prepareBookState(profile.bookState, {
              collection: importCollectionMap,
              catalogById: importCatalogById,
              paidPacksCount: importPaidCount,
              now: timestamp,
            }).bookState
          : {
              ...buildSettledImportBookState({
                priorBook: profile.bookState,
                profileId: auth.user.id,
                collection: importCollectionMap,
                paidPacksCount: importPaidCount,
                catalogById: importCatalogById,
                now: timestamp,
              }),
              ...(parsed.progress?.islandPass ? { islandPass: parsed.progress.islandPass } : {}),
            };
      if (parsed.kind === 'memory-code') preparedBook.betaMigration = null;
      const incomingBookJson = JSON.stringify(preparedBook);
      const economyVersion = profile.starterWelcomeGranted === false ? ECONOMY_VERSION : ECONOMY_VERSION + 1;

      await db.importVerifiedSave({
        userId: auth.user.id,
        coins: Math.max(0, Math.min(10_000_000, Math.floor(Number(profile.coins) || 0))),
        luck: clampLuck(profile.luck ?? 0),
        economyVersion,
        coinAccrualAt: Number(profile.coinAccrualAt) || timestamp,
        diceAccrualAt: profile.diceAccrualAt == null ? null : Number(profile.diceAccrualAt),
        bookJson: incomingBookJson,
        collectionEntries,
        openings: mergedOpenings,
        now: timestamp,
      });

      const session = await settledPayload(auth.user.id);
      return jsonResponse({
        imported: true,
        kind: parsed.kind,
        summary: parsed.summary,
        session,
      });
    }

    if (method === 'GET' && path === '/api/legacy/status') {
      const auth = await requireAuth(request);
      const claim = await db.getLegacyClaimByUser(auth.user.id);
      return jsonResponse({
        joined: Boolean(claim),
        grantCoins: claim ? Number(claim.coins) : 0,
        joinedAt: claim ? isoTime(Number(claim.created_at)) : null,
      });
    }

    if (method === 'POST' && path === '/api/legacy/join') {
      const auth = await requireAuth(request);
      const body = await readJson(request, config.maxBodyBytes);
      let parsed;
      try {
        parsed = parseSavePayload(body.payload);
      } catch (err) {
        throw new HttpError(400, 'INVALID_SAVE', err?.message || 'Save seal verification failed');
      }
      if (saveEditionOf(parsed) !== 1) {
        throw new HttpError(400, 'NOT_LEGACY_SAVE', 'Only first-edition saves can fund the join grant');
      }
      const legacy = describeLegacyPayload(parsed);
      if (!legacy) throw new HttpError(404, 'LEGACY_NOT_FOUND', 'No first-edition collection progress');
      const result = await db.claimLegacyGrant({
        fingerprint: legacy.fingerprint,
        userId: auth.user.id,
        coins: legacy.grant.total,
        uniqueCards: legacy.uniqueCards,
        altCards: legacy.altCards,
        now: now(),
      });
      if (result.status === 'already_joined') {
        throw new HttpError(409, 'LEGACY_ALREADY_JOINED', 'This account already received the join grant');
      }
      if (result.status === 'fingerprint_used') {
        throw new HttpError(409, 'LEGACY_ALREADY_CLAIMED', 'This first-edition save already funded another account');
      }
      const session = await settledPayload(auth.user.id);
      const { fingerprint, ...publicLegacy } = legacy;
      return jsonResponse({ joined: true, grantCoins: legacy.grant.total, legacy: publicLegacy, session });
    }

    if (method === 'POST' && path === '/api/recovery/preview') {
      const body = await readJson(request, config.maxBodyBytes);
      const norm = normalizeRecoveryCode(body.code);
      if (!norm) {
        throw new HttpError(404, 'RECOVERY_CODE_INVALID', 'Invalid recovery code');
      }
      const codeHash = await hashRecoveryCode(norm);
      const row = await db.getRecoveryCodeByHash(codeHash);
      if (!row) {
        throw new HttpError(404, 'RECOVERY_CODE_INVALID', 'Invalid recovery code');
      }
      if (row.redeemed_at !== null) {
        throw new HttpError(409, 'RECOVERY_CODE_USED', 'Recovery code has already been redeemed');
      }
      return jsonResponse({
        valid: true,
        coins: Number(row.coins),
        tierLabel: row.tier_label || tierLabelForCoins(row.coins),
        codeHint: row.code_hint,
        scope: 'global',
      });
    }

    if (method === 'POST' && path === '/api/recovery/redeem') {
      const auth = await requireAuth(request);
      const body = await readJson(request, config.maxBodyBytes);
      if (body.confirmCredit !== true && body.confirmOverwrite !== true) {
        throw new HttpError(400, 'RECOVERY_CONFIRM_REQUIRED', 'Credit confirmation is required');
      }
      const norm = normalizeRecoveryCode(body.code);
      if (!norm) {
        throw new HttpError(404, 'RECOVERY_CODE_INVALID', 'Invalid recovery code');
      }
      const codeHash = await hashRecoveryCode(norm);
      const timestamp = now();
      const result = await db.redeemRecoveryCode({
        codeHash,
        userId: auth.user.id,
        now: timestamp,
      });
      if (result.status === 'not_found') {
        throw new HttpError(404, 'RECOVERY_CODE_INVALID', 'Invalid recovery code');
      }
      if (result.status === 'used') {
        throw new HttpError(409, 'RECOVERY_CODE_USED', 'Recovery code has already been redeemed');
      }
      const session = await settledPayload(auth.user.id);
      return jsonResponse({
        redeemed: true,
        coins: Number(result.codeRow.coins),
        tierLabel: result.codeRow.tier_label || tierLabelForCoins(result.codeRow.coins),
        codeHint: result.codeRow.code_hint,
        session,
      });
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

    if (method === 'GET' && path === '/api/admin/recovery-codes') {
      const auth = await requireAuth(request);
      if (!isAdminUser(auth.user, adminSet)) {
        throw new HttpError(403, 'ADMIN_REQUIRED', 'Administrator privileges required');
      }
      const rows = await db.listRecoveryCodes(300);
      const tierSummary = new Map(
        RECOVERY_TIERS.map((coins) => [coins, { coins, label: tierLabelForCoins(coins), available: 0, redeemed: 0 }]),
      );
      const items = rows.map((row) => {
        const coins = Number(row.coins);
        if (!tierSummary.has(coins)) {
          tierSummary.set(coins, { coins, label: tierLabelForCoins(coins), available: 0, redeemed: 0 });
        }
        const bucket = tierSummary.get(coins);
        const redeemed = row.redeemed_at !== null;
        if (redeemed) bucket.redeemed += 1;
        else bucket.available += 1;
        return {
          codeHash: row.code_hash,
          codeHint: row.code_hint,
          coins,
          tierLabel: row.tier_label || tierLabelForCoins(coins),
          note: row.note || '',
          createdBy: row.created_by || 'admin',
          createdAt: isoTime(row.created_at),
          redeemed,
          redeemedAt: redeemed ? isoTime(row.redeemed_at) : null,
          redeemedBy: row.redeemed_username || (row.redeemed_by ? `游客-${String(row.redeemed_by).slice(-6)}` : null),
        };
      });
      return jsonResponse({
        tiers: Array.from(tierSummary.values()).sort((a, b) => a.coins - b.coins),
        codes: items,
      });
    }

    if (method === 'POST' && path === '/api/admin/recovery-codes') {
      const auth = await requireAuth(request);
      if (!isAdminUser(auth.user, adminSet)) {
        throw new HttpError(403, 'ADMIN_REQUIRED', 'Administrator privileges required');
      }
      const body = await readJson(request, config.maxBodyBytes);
      const coins = Math.floor(Number(body.coins));
      const count = Math.max(1, Math.min(50, Math.floor(Number(body.count ?? 1))));
      const note = String(body.note ?? '').trim().slice(0, 120);
      if (!Number.isSafeInteger(coins) || coins < 10 || coins > 100_000) {
        throw new HttpError(400, 'INVALID_COINS', 'Compensation coins must be between 10 and 100000');
      }
      const timestamp = now();
      const tierLabel = tierLabelForCoins(coins);
      const createdBy = auth.user.username || 'Ender';
      const rows = [];
      const issued = [];
      for (let i = 0; i < count; i += 1) {
        const plainCode = generateRecoveryCode();
        const codeHash = await hashRecoveryCode(plainCode);
        const codeHint = maskRecoveryCode(plainCode);
        rows.push({ codeHash, codeHint, coins, tierLabel, note, createdBy, createdAt: timestamp });
        issued.push({ code: plainCode, codeHint, coins, tierLabel, note });
      }
      await db.createRecoveryCodes(rows);
      return jsonResponse({ created: issued.length, issued }, 201);
    }

    if (method === 'POST' && path === '/api/admin/recovery-codes/revoke') {
      const auth = await requireAuth(request);
      if (!isAdminUser(auth.user, adminSet)) {
        throw new HttpError(403, 'ADMIN_REQUIRED', 'Administrator privileges required');
      }
      const body = await readJson(request, config.maxBodyBytes);
      const codeHash = String(body.codeHash || '').trim();
      if (!codeHash) throw new HttpError(400, 'INVALID_CODE_HASH', 'codeHash is required');
      const revoked = await db.revokeRecoveryCode(codeHash);
      return jsonResponse({ revoked });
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



