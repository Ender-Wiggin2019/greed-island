/* ============================================================================
 * Greed Island · Silent Telemetry, Cloud Save Backup & Ops Analytics Core
 *
 * Pure Fetch-API + D1-interface runtime shared by:
 *   - Cloudflare Worker (`server/telemetry-worker.mjs`, env.TELEMETRY_DB)
 *   - Local Node dev & tests (`server/telemetry-node-db.mjs`)
 *
 * Design invariants:
 *   - No module-level mutable request state.
 *   - Bounded request body reading (never unbounded request.text()).
 *   - Constant-time Web Crypto secret / HMAC comparisons.
 *   - Fail-closed `/api/ops/*` authentication (CF Access JWT or Secret Cookie).
 *   - Never stores raw IP addresses or password hashes.
 * ============================================================================ */

const MAX_BEACON_BYTES = 65_536;
const MAX_OPS_BODY_BYTES = 8_192;
const MAX_EVENTS_PER_BEACON = 30;
const MAX_EVENT_PAYLOAD_BYTES = 2_048;
const MAX_SAVE_CODE_BYTES = 48_000;
const SNAPSHOT_MIN_GAP_MS = 6 * 60 * 60 * 1000; // Cold history snapshots: at most once every 6 hours (except pre_import / anomaly)
const DEFAULT_DAILY_ROW_LIMIT = 45_000;          // Hard stop at 45% of D1 Free Tier (100k/day) to protect cf-server-monitor
const QUOTA_SYNC_INTERVAL_MS = 60_000;
const OPS_COOKIE_NAME = 'gi_ops_session';
const OPS_SESSION_TTL_SEC = 12 * 60 * 60;

const KEPT_ADVENTURE_ACTIONS = new Set(['intro/register', 'trials/resolve', 'genie/wish']);
const KEPT_BOOK_ACTIONS = new Set(['vaults/claim', 'harvest_batch']);
const URGENT_SNAPSHOT_REASONS = new Set(['pre_import', 'anomaly']);

const MAX_BATCH_COUNT = 100_000;
const MAX_BATCH_COINS = 100_000_000;
const OTHER_PACKS_KEY = '_other';                // Pack kinds that do not fit into one payload are summed here
const OTHER_PACKS_RESERVE = 128;

// Packs or harvests behind one event row: batch rows carry a count, older single-event rows do not.
// json_extract throws on invalid JSON and SUM throws on integer overflow, so one bad row must not
// reach either of them and take the ops console or the nightly rollup down.
const ROW_COUNT_SQL = `CASE WHEN json_valid(payload_json)
          THEN MAX(0, MIN(${MAX_BATCH_COUNT}, COALESCE(CAST(json_extract(payload_json, '$.count') AS INTEGER), 1)))
          ELSE 1 END`;

const VALID_EDITIONS = new Set(['v1', 'v2']);
const VALID_SAVE_FORMATS = new Set(['gi2', 'gi1']);
const VALID_STORAGE_HEALTH = new Set(['ok', 'ls_only', 'volatile', 'tampered', 'fallback']);
const VALID_EVENT_TYPES = new Set(['session', 'pack', 'book', 'adventure', 'save', 'storage', 'error', 'page']);
const VALID_SNAPSHOT_REASONS = new Set(['initial', 'milestone', 'periodic', 'pre_import', 'anomaly']);
const SAFE_ID_RE = /^[A-Za-z0-9._:-]{3,96}$/;
const SAVE_CODE_RE = /^(?:GI2|GI1)-[A-Za-z0-9+/=-]{10,48000}$/;
const SHA256_RE = /^[0-9a-f]{64}$/i;

const textEncoder = new TextEncoder();

/* ---------- Helpers ---------- */

function clampInt(value, min, max, fallback = min) {
  const n = Math.floor(Number(value));
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, n));
}

function cleanStr(value, maxLen = 64) {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  if (!trimmed) return null;
  return trimmed.slice(0, maxLen);
}

function jsonResponse(data, status = 200, extraHeaders = undefined) {
  const headers = new Headers({
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
  });
  if (extraHeaders) {
    for (const [k, v] of Object.entries(extraHeaders)) {
      if (v !== undefined && v !== null) headers.set(k, v);
    }
  }
  return new Response(JSON.stringify(data), { status, headers });
}

function emptyResponse(status = 204, extraHeaders = undefined) {
  const headers = new Headers({
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
  });
  if (extraHeaders) {
    for (const [k, v] of Object.entries(extraHeaders)) {
      if (v !== undefined && v !== null) headers.set(k, v);
    }
  }
  return new Response(null, { status, headers });
}

async function readBoundedText(request, maxBytes) {
  const contentLength = Number(request.headers.get('Content-Length'));
  if (Number.isFinite(contentLength) && contentLength > maxBytes) {
    return { ok: false, error: 'PAYLOAD_TOO_LARGE' };
  }
  if (!request.body) return { ok: true, text: '' };
  const reader = request.body.getReader();
  const chunks = [];
  let total = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (!value) continue;
      total += value.byteLength;
      if (total > maxBytes) {
        try { await reader.cancel(); } catch { /* ignore */ }
        return { ok: false, error: 'PAYLOAD_TOO_LARGE' };
      }
      chunks.push(value);
    }
  } catch {
    return { ok: false, error: 'READ_FAILED' };
  }
  const merged = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    merged.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return { ok: true, text: new TextDecoder().decode(merged) };
}

function bytesToHex(bytes) {
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

function hexToBytes(hex) {
  if (typeof hex !== 'string' || hex.length % 2 !== 0 || !/^[0-9a-f]+$/i.test(hex)) return null;
  const out = new Uint8Array(hex.length / 2);
  for (let i = 0; i < out.length; i += 1) {
    out[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  }
  return out;
}

function constantTimeBytesEqual(a, b) {
  if (!(a instanceof Uint8Array) || !(b instanceof Uint8Array) || a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i += 1) diff |= a[i] ^ b[i];
  return diff === 0;
}

async function sha256Bytes(text) {
  const digest = await crypto.subtle.digest('SHA-256', textEncoder.encode(String(text)));
  return new Uint8Array(digest);
}

async function sha256Hex(text) {
  return bytesToHex(await sha256Bytes(text));
}

async function constantTimeStringEqual(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string') return false;
  const [da, db] = await Promise.all([sha256Bytes(a), sha256Bytes(b)]);
  return constantTimeBytesEqual(da, db);
}

async function hmacSignHex(secret, message) {
  const key = await crypto.subtle.importKey(
    'raw',
    textEncoder.encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign'],
  );
  const sig = await crypto.subtle.sign('HMAC', key, textEncoder.encode(message));
  return bytesToHex(new Uint8Array(sig));
}

async function hmacVerifyHex(secret, message, candidateHex) {
  const candidate = hexToBytes(candidateHex);
  if (!candidate || candidate.length !== 32) return false;
  const expected = hexToBytes(await hmacSignHex(secret, message));
  return constantTimeBytesEqual(candidate, expected);
}

function parseCookies(cookieHeader) {
  const out = new Map();
  if (!cookieHeader) return out;
  for (const part of String(cookieHeader).split(';')) {
    const idx = part.indexOf('=');
    if (idx <= 0) continue;
    const key = part.slice(0, idx).trim();
    const val = part.slice(idx + 1).trim();
    if (key) out.set(key, val);
  }
  return out;
}

function base64UrlToUint8Array(str) {
  const normalized = String(str).replace(/-/g, '+').replace(/_/g, '/');
  const pad = normalized.length % 4 === 0 ? '' : '='.repeat(4 - (normalized.length % 4));
  const raw = atob(normalized + pad);
  const out = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i += 1) out[i] = raw.charCodeAt(i);
  return out;
}

/* ---------- Origin check for telemetry beacon ---------- */

function isBeaconOriginAllowed(request, allowedOrigins) {
  const reqOrigin = new URL(request.url).origin;
  const origin = request.headers.get('Origin');
  const fetchSite = request.headers.get('Sec-Fetch-Site');

  if (origin) {
    if (origin === reqOrigin) return true;
    if (allowedOrigins.has(origin)) return true;
    try {
      const parsed = new URL(origin);
      if (parsed.hostname === '127.0.0.1' || parsed.hostname === 'localhost') return true;
    } catch {
      return false;
    }
    return false;
  }

  // Some sendBeacon / non-browser requests omit Origin; allow same-origin or none.
  if (fetchSite && !['same-origin', 'same-site', 'none'].includes(fetchSite)) {
    return false;
  }
  return true;
}

/* ---------- Cloudflare Access JWT + Ops Cookie Auth ---------- */

async function verifyCloudflareAccessJwt(jwt, { teamDomain, aud, nowMs, fetchImpl = fetch }) {
  if (!jwt || !teamDomain || !aud) return null;
  const parts = String(jwt).split('.');
  if (parts.length !== 3) return null;
  let header;
  let payload;
  try {
    header = JSON.parse(new TextDecoder().decode(base64UrlToUint8Array(parts[0])));
    payload = JSON.parse(new TextDecoder().decode(base64UrlToUint8Array(parts[1])));
  } catch {
    return null;
  }
  if (!header?.kid || header.alg !== 'RS256') return null;
  const nowSec = Math.floor(nowMs / 1000);
  if (!Number.isFinite(payload?.exp) || payload.exp <= nowSec) return null;
  if (Number.isFinite(payload?.nbf) && payload.nbf > nowSec + 60) return null;
  const audList = Array.isArray(payload.aud) ? payload.aud : [payload.aud];
  if (!audList.includes(aud)) return null;

  const domain = String(teamDomain).replace(/^https?:\/\//, '').replace(/\/+$/, '');
  const certsUrl = `https://${domain}/cdn-cgi/access/certs`;
  try {
    const res = await fetchImpl(certsUrl, { cf: { cacheTtl: 300, cacheEverything: true } });
    if (!res.ok) return null;
    const jwks = await res.json();
    const jwk = Array.isArray(jwks?.keys) ? jwks.keys.find((k) => k.kid === header.kid) : null;
    if (!jwk) return null;
    const cryptoKey = await crypto.subtle.importKey(
      'jwk',
      jwk,
      { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' },
      false,
      ['verify'],
    );
    const verified = await crypto.subtle.verify(
      'RSASSA-PKCS1-v1_5',
      cryptoKey,
      base64UrlToUint8Array(parts[2]),
      textEncoder.encode(`${parts[0]}.${parts[1]}`),
    );
    if (!verified) return null;
    return {
      authenticated: true,
      method: 'cf-access',
      email: typeof payload.email === 'string' ? payload.email : null,
    };
  } catch {
    return null;
  }
}

async function createOpsSessionCookie(adminToken, nowMs, secure) {
  const exp = Math.floor(nowMs / 1000) + OPS_SESSION_TTL_SEC;
  const nonce = bytesToHex(crypto.getRandomValues(new Uint8Array(8)));
  const msg = `gi-ops:v1:${exp}:${nonce}`;
  const sig = await hmacSignHex(adminToken, msg);
  const value = `${exp}.${nonce}.${sig}`;
  const parts = [
    `${OPS_COOKIE_NAME}=${value}`,
    'HttpOnly',
    'SameSite=Strict',
    'Path=/api/ops',
    `Max-Age=${OPS_SESSION_TTL_SEC}`,
  ];
  if (secure) parts.push('Secure');
  return parts.join('; ');
}

function clearOpsSessionCookie(secure) {
  const parts = [
    `${OPS_COOKIE_NAME}=`,
    'HttpOnly',
    'SameSite=Strict',
    'Path=/api/ops',
    'Max-Age=0',
  ];
  if (secure) parts.push('Secure');
  return parts.join('; ');
}

async function verifyOpsAuth(request, config, nowMs) {
  const hasAccessConfig = Boolean(config.cfAccessAud && config.cfAccessTeamDomain);
  const hasTokenConfig = Boolean(config.adminToken);
  const configured = hasAccessConfig || hasTokenConfig;
  if (!configured) {
    return { authenticated: false, configured: false, method: 'none' };
  }

  // 1. Cloudflare Access JWT (preferred when configured on edge)
  if (hasAccessConfig) {
    const jwt = request.headers.get('Cf-Access-Jwt-Assertion');
    if (jwt) {
      const access = await verifyCloudflareAccessJwt(jwt, {
        teamDomain: config.cfAccessTeamDomain,
        aud: config.cfAccessAud,
        nowMs,
        fetchImpl: config.fetchImpl,
      });
      if (access) return { ...access, configured: true };
    }
  }

  // 2. Bearer token header (CLI / curl / automated ops checks)
  if (hasTokenConfig) {
    const authHeader = request.headers.get('Authorization') || '';
    if (authHeader.startsWith('Bearer ')) {
      const candidate = authHeader.slice(7).trim();
      if (candidate && (await constantTimeStringEqual(candidate, config.adminToken))) {
        return { authenticated: true, configured: true, method: 'bearer', email: null };
      }
    }

    // 3. HttpOnly signed session cookie
    const cookies = parseCookies(request.headers.get('Cookie'));
    const raw = cookies.get(OPS_COOKIE_NAME);
    if (raw) {
      const parts = raw.split('.');
      if (parts.length === 3) {
        const exp = Number(parts[0]);
        const nonce = parts[1];
        const sig = parts[2];
        const nowSec = Math.floor(nowMs / 1000);
        if (Number.isSafeInteger(exp) && exp > nowSec && /^[0-9a-f]{16}$/.test(nonce)) {
          const valid = await hmacVerifyHex(config.adminToken, `gi-ops:v1:${exp}:${nonce}`, sig);
          if (valid) {
            return { authenticated: true, configured: true, method: 'cookie', email: null };
          }
        }
      }
    }
  }

  return { authenticated: false, configured: true, method: 'none' };
}

/* ---------- Beacon Sanitization & Ingestion ---------- */

function sanitizeSummary(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const deck = Array.isArray(raw.bookDeck)
    ? raw.bookDeck.slice(0, 24).map((id) => cleanStr(String(id ?? ''), 48)).filter(Boolean)
    : null;
  return {
    passName: cleanStr(raw.passName, 32),
    passPortrait: cleanStr(raw.passPortrait, 32),
    revision: clampInt(raw.revision, 0, 10_000_000, 0),
    coins: clampInt(raw.coins, 0, 100_000_000, 0),
    luck: clampInt(raw.luck, 0, 1_000, 0),
    uniqueCards: clampInt(raw.uniqueCards, 0, 250, 0),
    altCards: clampInt(raw.altCards, 0, 250, 0),
    stereoCards: clampInt(raw.stereoCards, 0, 250, 0),
    totalCopies: clampInt(raw.totalCopies, 0, 10_000_000, 0),
    paidPacksCount: clampInt(raw.paidPacksCount, 0, 10_000_000, 0),
    totalOpenings: clampInt(raw.totalOpenings, 0, 10_000_000, 0),
    bookPages: clampInt(raw.bookPages, 1, 24, 3),
    bookDeckJson: deck ? JSON.stringify(deck) : null,
    tutorialStep: cleanStr(raw.tutorialStep, 32),
    unlockedPacksCount: clampInt(raw.unlockedPacksCount, 0, 32, 0),
    mapClearedCount: clampInt(raw.mapClearedCount, 0, 128, 0),
    trialsClearedCount: clampInt(raw.trialsClearedCount, 0, 64, 0),
    legacyJoined: raw.legacyJoined ? 1 : 0,
  };
}

function sanitizeSave(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const format = typeof raw.format === 'string' && VALID_SAVE_FORMATS.has(raw.format) ? raw.format : null;
  const code = typeof raw.code === 'string' ? raw.code.trim() : '';
  if (!format || !code || code.length > MAX_SAVE_CODE_BYTES || !SAVE_CODE_RE.test(code)) return null;
  const revision = clampInt(raw.revision, 0, 10_000_000, -1);
  if (revision < 0) return null;
  const sha = typeof raw.sha256 === 'string' && SHA256_RE.test(raw.sha256) ? raw.sha256.toLowerCase() : null;
  const snapshotReason =
    typeof raw.snapshotReason === 'string' && VALID_SNAPSHOT_REASONS.has(raw.snapshotReason)
      ? raw.snapshotReason
      : null;
  let summaryJson = null;
  if (raw.meta && typeof raw.meta === 'object' && !Array.isArray(raw.meta)) {
    const serialized = JSON.stringify(raw.meta);
    if (serialized.length <= 2_048) summaryJson = serialized;
  }
  return {
    format,
    code,
    revision,
    sha256: sha,
    bytes: textEncoder.encode(code).byteLength,
    snapshotReason,
    summaryJson,
  };
}

const isRecord = (value) => Boolean(value) && typeof value === 'object' && !Array.isArray(value);

function createPackAgg(ts) {
  // byPack is a Map because pack ids come from a public endpoint ("__proto__" is just another id here).
  return { ts, count: 0, freeCount: 0, coinsSpent: 0, altHits: 0, stereoHits: 0, byPack: new Map() };
}

function addPackKind(byPack, packId, raw) {
  const entry = byPack.get(packId) || { total: 0, free: 0, coins: 0, altHits: 0, stereoHits: 0 };
  for (const key of Object.keys(entry)) {
    const max = key === 'coins' ? MAX_BATCH_COINS : MAX_BATCH_COUNT;
    entry[key] = Math.min(max, entry[key] + clampInt(raw?.[key], 0, max, 0));
  }
  byPack.set(packId, entry);
}

function addPackBatch(agg, batch) {
  for (const key of ['count', 'freeCount', 'coinsSpent', 'altHits', 'stereoHits']) {
    const max = key === 'coinsSpent' ? MAX_BATCH_COINS : MAX_BATCH_COUNT;
    agg[key] = Math.min(max, agg[key] + clampInt(batch[key], 0, max, 0));
  }
  if (!isRecord(batch.byPack)) return;
  for (const [packId, raw] of Object.entries(batch.byPack)) {
    if (isRecord(raw)) addPackKind(agg.byPack, packId.slice(0, 32) || 'unknown', raw);
  }
}

/** Serializes within the payload limit: totals are always exact, only rare pack kinds lose their own entry. */
function serializePackAgg({ ts, byPack, ...totals }) {
  const withoutZeros = (entry) => Object.fromEntries(Object.entries(entry).filter(([, n]) => n > 0));
  const kept = [];
  const other = new Map();
  let size = JSON.stringify({ ...totals, byPack: {} }).length + OTHER_PACKS_RESERVE;
  for (const [packId, entry] of [...byPack].sort((a, b) => b[1].total - a[1].total)) {
    const compact = withoutZeros(entry);
    const entrySize = JSON.stringify({ [packId]: compact }).length;
    if (packId !== OTHER_PACKS_KEY && size + entrySize <= MAX_EVENT_PAYLOAD_BYTES) {
      size += entrySize;
      kept.push([packId, compact]);
    } else {
      addPackKind(other, OTHER_PACKS_KEY, entry);
    }
  }
  for (const [packId, entry] of other) kept.push([packId, withoutZeros(entry)]);
  return JSON.stringify({ ...totals, byPack: Object.fromEntries(kept) });
}

function sanitizeAndCompactEvents(rawEvents, serverTs) {
  if (!Array.isArray(rawEvents)) return { events: [], hadSessionStart: false };
  const out = [];
  let hadSessionStart = false;
  let packAgg = null;
  let harvestAgg = null;

  const normalizeTs = (rawTs) => {
    const num = Number(rawTs);
    return Number.isFinite(num) && Math.abs(num - serverTs) < 365 * 86400 * 1000
      ? Math.floor(num)
      : serverTs;
  };

  for (const item of rawEvents.slice(0, MAX_EVENTS_PER_BEACON)) {
    if (!item || typeof item !== 'object' || Array.isArray(item)) continue;
    const type = typeof item.type === 'string' && VALID_EVENT_TYPES.has(item.type) ? item.type : null;
    const action = cleanStr(item.action, 80);
    if (!type || !action) continue;

    // Session start updates players.session_count without spending an event row
    if (type === 'session') {
      if (action === 'session_start') hadSessionStart = true;
      continue;
    }
    // Page views are already tracked by Umami — drop from D1 to preserve free write quota
    if (type === 'page') continue;
    // Keep only high-value milestones for adventure & book events
    if (type === 'adventure' && !KEPT_ADVENTURE_ACTIONS.has(action)) continue;
    if (type === 'book' && !KEPT_BOOK_ACTIONS.has(action)) continue;

    const clientTs = normalizeTs(item.ts);
    const data = item.data && typeof item.data === 'object' && !Array.isArray(item.data) ? item.data : null;

    // Fold every pack event of this beacon (batches, and single opens from older cached tabs) into 1 row
    if (type === 'pack') {
      const isBatch = action === 'pack_batch';
      if (isBatch && !clampInt(data?.count, 0, MAX_BATCH_COUNT, 0)) continue;
      if (!packAgg) packAgg = createPackAgg(clientTs);
      if (isBatch) {
        addPackBatch(packAgg, data);
      } else {
        const packId = String(data?.packId || action.replace(/^packs\/|\/open$/g, '') || 'unknown').slice(0, 32);
        const free = data?.freeUsed ? 1 : 0;
        const coins = clampInt(data?.cost, 0, 100_000, 0);
        const altHits = clampInt(data?.altCount, 0, 50, 0);
        const stereoHits = clampInt(data?.stereoCount, 0, 50, 0);
        addPackBatch(packAgg, { count: 1, freeCount: free, coinsSpent: coins, altHits, stereoHits });
        addPackKind(packAgg.byPack, packId, { total: 1, free, coins, altHits, stereoHits });
      }
      continue;
    }

    // Same for harvests
    if (type === 'book') {
      const isBatch = action === 'harvest_batch';
      const count = isBatch ? clampInt(data?.count, 0, MAX_BATCH_COUNT, 0) : 1;
      if (!count) continue;
      const total = clampInt(isBatch ? data.totalCoins : data?.harvestTotal, 0, MAX_BATCH_COINS, 0);
      const largest = isBatch ? clampInt(data.maxHarvest, 0, MAX_BATCH_COINS, 0) : total;
      if (!harvestAgg) harvestAgg = { count: 0, totalCoins: 0, maxHarvest: 0, ts: clientTs };
      harvestAgg.count = Math.min(MAX_BATCH_COUNT, harvestAgg.count + count);
      harvestAgg.totalCoins = Math.min(MAX_BATCH_COINS, harvestAgg.totalCoins + total);
      harvestAgg.maxHarvest = Math.max(harvestAgg.maxHarvest, largest);
      continue;
    }

    let payloadJson = null;
    if (item.data !== undefined && item.data !== null) {
      try {
        const serialized = JSON.stringify(item.data);
        payloadJson = serialized.length <= MAX_EVENT_PAYLOAD_BYTES
          ? serialized
          : JSON.stringify({ _truncated: true, preview: serialized.slice(0, MAX_EVENT_PAYLOAD_BYTES - 48) });
      } catch {
        payloadJson = null;
      }
    }
    out.push({ type, action, payloadJson, clientTs });
  }

  if (packAgg) {
    out.push({ type: 'pack', action: 'pack_batch', payloadJson: serializePackAgg(packAgg), clientTs: packAgg.ts });
  }
  if (harvestAgg) {
    const { ts, ...payload } = harvestAgg;
    out.push({ type: 'book', action: 'harvest_batch', payloadJson: JSON.stringify(payload), clientTs: ts });
  }

  return { events: out, hadSessionStart };
}

/** Per-isolate view of today's write count. `daily_quota` holds the real one, shared by all isolates. */
export function createQuotaState() {
  return { dayUtc: '', rows: 0, lastSyncAt: 0, tableMissing: false };
}

async function readDailyRows(db, quotaState, dayUtc, nowMs) {
  if (quotaState.dayUtc !== dayUtc) Object.assign(quotaState, createQuotaState(), { dayUtc });
  if (quotaState.lastSyncAt === 0 || nowMs - quotaState.lastSyncAt >= QUOTA_SYNC_INTERVAL_MS) {
    quotaState.lastSyncAt = nowMs;
    try {
      const row = await db.prepare('SELECT est_rows_written FROM daily_quota WHERE day_utc = ?').bind(dayUtc).first();
      quotaState.rows = Number(row?.est_rows_written || 0);
      quotaState.tableMissing = false;
    } catch (error) {
      // Without the 0003 migration, keep backing saves up and count in memory only. Writing to the
      // missing table would roll the whole beacon back.
      if (/no such table/i.test(String(error?.message))) {
        quotaState.tableMissing = true;
        console.error(JSON.stringify({ level: 'error', event: 'telemetry_quota_table_missing' }));
      }
    }
  }
  return quotaState.rows;
}

async function handleBeacon(request, db, config, nowMs, quotaState) {
  if (!isBeaconOriginAllowed(request, config.allowedOrigins)) {
    return jsonResponse({ ok: false, error: 'ORIGIN_DENIED' }, 403);
  }
  const dayUtc = utcDayString(nowMs);
  const rowsToday = await readDailyRows(db, quotaState, dayUtc, nowMs);
  if (rowsToday >= config.dailyRowLimit) {
    // Hard circuit breaker: stop all telemetry writes until next UTC midnight so cf-server-monitor never breaks.
    return emptyResponse(204);
  }
  const degradeThreshold = Math.floor(config.dailyRowLimit * 0.78);
  const isDegraded = rowsToday >= degradeThreshold;

  const bodyRead = await readBoundedText(request, MAX_BEACON_BYTES);
  if (!bodyRead.ok) {
    return emptyResponse(bodyRead.error === 'PAYLOAD_TOO_LARGE' ? 413 : 400);
  }
  let body;
  try {
    body = JSON.parse(bodyRead.text);
  } catch {
    return emptyResponse(400);
  }
  if (!body || typeof body !== 'object' || Array.isArray(body)) return emptyResponse(400);

  const deviceId = typeof body.deviceId === 'string' && SAFE_ID_RE.test(body.deviceId) ? body.deviceId : null;
  const profileId = typeof body.profileId === 'string' && SAFE_ID_RE.test(body.profileId) ? body.profileId : 'default';
  const edition = typeof body.edition === 'string' && VALID_EDITIONS.has(body.edition) ? body.edition : 'v2';
  const sessionId = typeof body.sessionId === 'string' && SAFE_ID_RE.test(body.sessionId) ? body.sessionId : 'anon';
  if (!deviceId) return emptyResponse(400);

  const playerKey = `${edition}:${deviceId}:${profileId}`;
  const appVersion = cleanStr(body.appVersion, 32);
  const meta = body.clientMeta && typeof body.clientMeta === 'object' ? body.clientMeta : {};
  const lang = cleanStr(meta.lang, 12) || 'zh';
  const platform = cleanStr(meta.platform, 24) || 'unknown';
  const isPwa = meta.isPwa ? 1 : 0;
  const storageHealth =
    typeof meta.storageHealth === 'string' && VALID_STORAGE_HEALTH.has(meta.storageHealth)
      ? meta.storageHealth
      : 'ok';
  const activeDeltaSec = clampInt(body.activeDeltaSec, 0, 600, 0);
  const recoverySecretHash =
    typeof body.recoverySecretHash === 'string' && SHA256_RE.test(body.recoverySecretHash)
      ? body.recoverySecretHash.toLowerCase()
      : null;

  const country = cleanStr(request.cf?.country || request.headers.get('CF-IPCountry'), 8);
  const summary = sanitizeSummary(body.summary);
  const save = sanitizeSave(body.save);
  const compacted = sanitizeAndCompactEvents(body.events, nowMs);
  const events = isDegraded
    ? compacted.events.filter((e) => e.type === 'error' || e.type === 'storage')
    : compacted.events;
  const hadSessionStart = compacted.hadSessionStart;

  const isSessionStart = Boolean(body.sessionStart) || hadSessionStart;
  const errorCountInBatch = events.filter((e) => e.type === 'error').length;
  const lastErrorAt = errorCountInBatch > 0 ? nowMs : null;

  // Zero-write short-circuit: ignore noisy pings from old cached tabs that have no save,
  // no retained events, no storage anomaly, and no session start.
  if (!save && events.length === 0 && !isSessionStart && storageHealth === 'ok') {
    return emptyResponse(204);
  }
  if (isDegraded && !save && events.length === 0 && storageHealth === 'ok') {
    return emptyResponse(204);
  }

  const statements = [];

  if (summary) {
    statements.push(
      db.prepare(`
        INSERT INTO players (
          player_key, device_id, profile_id, edition,
          pass_name, pass_portrait, lang, app_version, country, platform, is_pwa, storage_health,
          first_seen_at, last_seen_at, session_count, active_seconds,
          save_revision, coins, luck, unique_cards, alt_cards, stereo_cards, total_copies,
          paid_packs_count, total_openings, book_pages, book_deck_json,
          tutorial_step, unlocked_packs_count, map_cleared_count, trials_cleared_count,
          legacy_joined, last_error_at, error_count_total
        ) VALUES (
          ?, ?, ?, ?,
          ?, ?, ?, ?, ?, ?, ?, ?,
          ?, ?, 1, ?,
          ?, ?, ?, ?, ?, ?, ?,
          ?, ?, ?, ?,
          ?, ?, ?, ?,
          ?, ?, ?
        )
        ON CONFLICT(player_key) DO UPDATE SET
          pass_name            = COALESCE(excluded.pass_name, players.pass_name),
          pass_portrait        = COALESCE(excluded.pass_portrait, players.pass_portrait),
          lang                 = excluded.lang,
          app_version          = COALESCE(excluded.app_version, players.app_version),
          country              = COALESCE(excluded.country, players.country),
          platform             = excluded.platform,
          is_pwa               = excluded.is_pwa,
          storage_health       = CASE
            WHEN excluded.storage_health != 'ok' THEN excluded.storage_health
            WHEN players.storage_health = 'ok' THEN 'ok'
            ELSE excluded.storage_health
          END,
          last_seen_at         = MAX(players.last_seen_at, excluded.last_seen_at),
          session_count        = players.session_count + ?,
          active_seconds       = players.active_seconds + excluded.active_seconds,
          save_revision        = CASE WHEN excluded.save_revision >= players.save_revision THEN excluded.save_revision ELSE players.save_revision END,
          coins                = CASE WHEN excluded.save_revision >= players.save_revision THEN excluded.coins ELSE players.coins END,
          luck                 = CASE WHEN excluded.save_revision >= players.save_revision THEN excluded.luck ELSE players.luck END,
          unique_cards         = CASE WHEN excluded.save_revision >= players.save_revision THEN excluded.unique_cards ELSE players.unique_cards END,
          alt_cards            = CASE WHEN excluded.save_revision >= players.save_revision THEN excluded.alt_cards ELSE players.alt_cards END,
          stereo_cards         = CASE WHEN excluded.save_revision >= players.save_revision THEN excluded.stereo_cards ELSE players.stereo_cards END,
          total_copies         = CASE WHEN excluded.save_revision >= players.save_revision THEN excluded.total_copies ELSE players.total_copies END,
          paid_packs_count     = CASE WHEN excluded.save_revision >= players.save_revision THEN excluded.paid_packs_count ELSE players.paid_packs_count END,
          total_openings       = CASE WHEN excluded.save_revision >= players.save_revision THEN excluded.total_openings ELSE players.total_openings END,
          book_pages           = CASE WHEN excluded.save_revision >= players.save_revision THEN excluded.book_pages ELSE players.book_pages END,
          book_deck_json       = CASE WHEN excluded.save_revision >= players.save_revision THEN COALESCE(excluded.book_deck_json, players.book_deck_json) ELSE players.book_deck_json END,
          tutorial_step        = CASE WHEN excluded.save_revision >= players.save_revision THEN COALESCE(excluded.tutorial_step, players.tutorial_step) ELSE players.tutorial_step END,
          unlocked_packs_count = CASE WHEN excluded.save_revision >= players.save_revision THEN excluded.unlocked_packs_count ELSE players.unlocked_packs_count END,
          map_cleared_count    = CASE WHEN excluded.save_revision >= players.save_revision THEN excluded.map_cleared_count ELSE players.map_cleared_count END,
          trials_cleared_count = CASE WHEN excluded.save_revision >= players.save_revision THEN excluded.trials_cleared_count ELSE players.trials_cleared_count END,
          legacy_joined        = MAX(players.legacy_joined, excluded.legacy_joined),
          last_error_at        = COALESCE(excluded.last_error_at, players.last_error_at),
          error_count_total    = players.error_count_total + excluded.error_count_total
      `).bind(
        playerKey, deviceId, profileId, edition,
        summary.passName, summary.passPortrait, lang, appVersion, country, platform, isPwa, storageHealth,
        nowMs, nowMs, activeDeltaSec,
        summary.revision, summary.coins, summary.luck, summary.uniqueCards, summary.altCards, summary.stereoCards, summary.totalCopies,
        summary.paidPacksCount, summary.totalOpenings, summary.bookPages, summary.bookDeckJson,
        summary.tutorialStep, summary.unlockedPacksCount, summary.mapClearedCount, summary.trialsClearedCount,
        summary.legacyJoined, lastErrorAt, errorCountInBatch,
        isSessionStart ? 1 : 0,
      ),
    );
  } else {
    statements.push(
      db.prepare(`
        INSERT INTO players (
          player_key, device_id, profile_id, edition,
          lang, app_version, country, platform, is_pwa, storage_health,
          first_seen_at, last_seen_at, session_count, active_seconds,
          last_error_at, error_count_total
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?, ?)
        ON CONFLICT(player_key) DO UPDATE SET
          lang              = excluded.lang,
          app_version       = COALESCE(excluded.app_version, players.app_version),
          country           = COALESCE(excluded.country, players.country),
          platform          = excluded.platform,
          is_pwa            = excluded.is_pwa,
          storage_health    = CASE WHEN excluded.storage_health != 'ok' THEN excluded.storage_health ELSE players.storage_health END,
          last_seen_at      = MAX(players.last_seen_at, excluded.last_seen_at),
          session_count     = players.session_count + ?,
          active_seconds    = players.active_seconds + excluded.active_seconds,
          last_error_at     = COALESCE(excluded.last_error_at, players.last_error_at),
          error_count_total = players.error_count_total + excluded.error_count_total
      `).bind(
        playerKey, deviceId, profileId, edition,
        lang, appVersion, country, platform, isPwa, storageHealth,
        nowMs, nowMs, activeDeltaSec, lastErrorAt, errorCountInBatch,
        isSessionStart ? 1 : 0,
      ),
    );
  }

  if (save) {
    const saveHash = save.sha256 || (await sha256Hex(save.code));
    statements.push(
      db.prepare(`
        INSERT INTO cloud_saves (
          player_key, edition, format, revision, payload_code, payload_sha256,
          payload_bytes, summary_json, recovery_secret_hash, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(player_key) DO UPDATE SET
          edition              = excluded.edition,
          format               = excluded.format,
          revision             = excluded.revision,
          payload_code         = excluded.payload_code,
          payload_sha256       = excluded.payload_sha256,
          payload_bytes        = excluded.payload_bytes,
          summary_json         = COALESCE(excluded.summary_json, cloud_saves.summary_json),
          recovery_secret_hash = COALESCE(excluded.recovery_secret_hash, cloud_saves.recovery_secret_hash),
          updated_at           = excluded.updated_at
        WHERE excluded.revision > cloud_saves.revision
           OR (excluded.revision = cloud_saves.revision AND excluded.payload_sha256 != cloud_saves.payload_sha256)
      `).bind(
        playerKey, edition, save.format, save.revision, save.code, saveHash,
        save.bytes, save.summaryJson, recoverySecretHash, nowMs,
      ),
    );

    if (save.snapshotReason) {
      const isUrgentSnap = URGENT_SNAPSHOT_REASONS.has(save.snapshotReason);
      const minGapCutoff = isUrgentSnap ? 0 : nowMs - SNAPSHOT_MIN_GAP_MS;
      statements.push(
        db.prepare(`
          INSERT INTO cloud_save_snapshots (
            player_key, revision, trigger_reason, format, payload_code,
            payload_sha256, unique_cards, coins, paid_packs_count, created_at
          )
          SELECT ?, ?, ?, ?, ?, ?, ?, ?, ?, ?
          WHERE NOT EXISTS (
            SELECT 1 FROM (
              SELECT payload_sha256, created_at FROM cloud_save_snapshots
              WHERE player_key = ?
              ORDER BY id DESC
              LIMIT 1
            ) latest
            WHERE latest.payload_sha256 = ?
               OR (? > 0 AND latest.created_at > ?)
          )
        `).bind(
          playerKey, save.revision, save.snapshotReason, save.format, save.code,
          saveHash, summary?.uniqueCards ?? 0, summary?.coins ?? 0, summary?.paidPacksCount ?? 0, nowMs,
          playerKey, saveHash, minGapCutoff, minGapCutoff,
        ),
      );
    }
  }

  for (const ev of events) {
    statements.push(
      db.prepare(`
        INSERT INTO telemetry_events (
          player_key, session_id, edition, event_type, action_name,
          app_version, payload_json, client_ts, server_ts
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
      `).bind(
        playerKey, sessionId, edition, ev.type, ev.action,
        appVersion, ev.payloadJson, ev.clientTs, nowMs,
      ),
    );
  }

  // Counted in the same transaction as the writes themselves. Isolates often live for only a few
  // beacons, so a count held back in memory would mostly be lost; this costs one row per beacon.
  const estWritten = 4 + (save ? 1 : 0) + (save?.snapshotReason ? 2 : 0) + events.length * 2;
  if (!quotaState.tableMissing) {
    statements.push(
      db.prepare(`
        INSERT INTO daily_quota (day_utc, est_rows_written, updated_at)
        VALUES (?, ?, ?)
        ON CONFLICT(day_utc) DO UPDATE SET
          est_rows_written = daily_quota.est_rows_written + excluded.est_rows_written,
          updated_at       = excluded.updated_at
      `).bind(dayUtc, estWritten, nowMs),
    );
  }

  await db.batch(statements);
  quotaState.rows += estWritten;
  return emptyResponse(204);
}

/* ---------- Daily Maintenance & Rollup ---------- */

function utcDayString(ms) {
  return new Date(ms).toISOString().slice(0, 10);
}

function utcDayBounds(dayStr) {
  const start = Date.parse(`${dayStr}T00:00:00.000Z`);
  return { start, end: start + 86_400_000 };
}

async function rollupDayEdition(db, dayStr, edition, nowMs) {
  const { start, end } = utcDayBounds(dayStr);
  const editionFilter = edition === 'all' ? '' : 'AND edition = ?';
  const bindEd = edition === 'all' ? [] : [edition];

  const [
    playerStats,
    eventStats,
    packRows,
  ] = await Promise.all([
    db.prepare(`
      SELECT
        COUNT(DISTINCT CASE WHEN last_seen_at >= ? AND last_seen_at < ? THEN player_key END) AS active_p,
        COUNT(DISTINCT CASE WHEN first_seen_at >= ? AND first_seen_at < ? THEN player_key END) AS new_p
      FROM players
      WHERE 1=1 ${editionFilter}
    `).bind(start, end, start, end, ...bindEd).first(),

    db.prepare(`
      SELECT
        COUNT(DISTINCT player_key) AS event_dau,
        COUNT(DISTINCT session_id) AS sessions,
        SUM(CASE WHEN event_type = 'pack' THEN ${ROW_COUNT_SQL} ELSE 0 END) AS packs_opened,
        SUM(CASE WHEN event_type = 'book' AND action_name IN ('vaults/claim', 'harvest_batch') THEN ${ROW_COUNT_SQL} ELSE 0 END) AS harvests,
        SUM(CASE WHEN event_type = 'error' THEN 1 ELSE 0 END) AS error_events,
        COUNT(DISTINCT CASE WHEN event_type = 'error' THEN player_key END) AS error_users
      FROM telemetry_events
      WHERE server_ts >= ? AND server_ts < ? ${editionFilter}
    `).bind(start, end, ...bindEd).first(),

    db.prepare(`
      SELECT action_name, payload_json
      FROM telemetry_events
      WHERE event_type = 'pack' AND server_ts >= ? AND server_ts < ? ${editionFilter}
      LIMIT 5000
    `).bind(start, end, ...bindEd).all(),
  ]);

  let freePacks = 0;
  let coinsSpent = 0;
  const packMix = Object.create(null);
  for (const row of packRows?.results || []) {
    let parsed = null;
    try { parsed = row.payload_json ? JSON.parse(row.payload_json) : null; } catch { parsed = null; }
    if (row.action_name === 'pack_batch' && isRecord(parsed?.byPack)) {
      freePacks += clampInt(parsed.freeCount, 0, 100_000, 0);
      coinsSpent += clampInt(parsed.coinsSpent, 0, 100_000_000, 0);
      for (const [pid, b] of Object.entries(parsed.byPack)) {
        packMix[pid] = (packMix[pid] || 0) + clampInt(b?.total, 0, 100_000, 0);
      }
    } else {
      const packId = String(parsed?.packId || row.action_name || 'unknown');
      packMix[packId] = (packMix[packId] || 0) + 1;
      if (parsed?.freeUsed) freePacks += 1;
      const cost = Number(parsed?.cost);
      if (Number.isFinite(cost) && cost > 0) coinsSpent += Math.floor(cost);
    }
  }

  const dau = Math.max(Number(playerStats?.active_p || 0), Number(eventStats?.event_dau || 0));
  const newPlayers = Number(playerStats?.new_p || 0);
  const sessions = Number(eventStats?.sessions || 0);
  const packsOpened = Number(eventStats?.packs_opened || 0);
  const harvestCount = Number(eventStats?.harvests || 0);
  const errorEvents = Number(eventStats?.error_events || 0);
  const affectedErrorUsers = Number(eventStats?.error_users || 0);

  await db.prepare(`
    INSERT INTO daily_metrics (
      day_utc, edition, dau, new_players, sessions, packs_opened, free_packs_opened,
      coins_spent, harvest_count, error_events, affected_error_users,
      funnel_json, pack_mix_json, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, ?, ?)
    ON CONFLICT(day_utc, edition) DO UPDATE SET
      dau                  = excluded.dau,
      new_players          = excluded.new_players,
      sessions             = excluded.sessions,
      packs_opened         = excluded.packs_opened,
      free_packs_opened    = excluded.free_packs_opened,
      coins_spent          = excluded.coins_spent,
      harvest_count        = excluded.harvest_count,
      error_events         = excluded.error_events,
      affected_error_users = excluded.affected_error_users,
      pack_mix_json        = excluded.pack_mix_json,
      updated_at           = excluded.updated_at
  `).bind(
    dayStr, edition, dau, newPlayers, sessions, packsOpened, freePacks,
    coinsSpent, harvestCount, errorEvents, affectedErrorUsers,
    JSON.stringify(packMix), nowMs,
  ).run();

  return { dayUtc: dayStr, edition, dau, newPlayers, sessions, packsOpened, errorEvents };
}

export async function runTelemetryMaintenance(db, {
  nowMs = Date.now(),
  eventTtlDays = 14,
  maxSnapshotsPerPlayer = 3,
} = {}) {
  const today = utcDayString(nowMs);
  const yesterday = utcDayString(nowMs - 86_400_000);
  const rollups = [];
  for (const day of [yesterday, today]) {
    for (const edition of ['all', 'v2', 'v1']) {
      rollups.push(await rollupDayEdition(db, day, edition, nowMs));
    }
  }

  const cutoffMs = nowMs - clampInt(eventTtlDays, 1, 365, 30) * 86_400_000;
  const prunedEvents = await db.prepare('DELETE FROM telemetry_events WHERE server_ts < ?').bind(cutoffMs).run();

  const keepN = clampInt(maxSnapshotsPerPlayer, 1, 50, 3);
  const prunedSnapshots = await db.prepare(`
    DELETE FROM cloud_save_snapshots
    WHERE id IN (
      SELECT id FROM (
        SELECT id, ROW_NUMBER() OVER (PARTITION BY player_key ORDER BY created_at DESC, id DESC) AS rn
        FROM cloud_save_snapshots
      ) ranked
      WHERE ranked.rn > ?
    )
  `).bind(keepN).run();

  const quotaCutoffDay = utcDayString(nowMs - 60 * 86_400_000);
  await db.prepare('DELETE FROM daily_quota WHERE day_utc < ?').bind(quotaCutoffDay).run().catch(() => {});

  return {
    ok: true,
    ranAt: nowMs,
    rollups,
    prunedEvents: prunedEvents?.meta?.changes ?? 0,
    prunedSnapshots: prunedSnapshots?.meta?.changes ?? 0,
  };
}

/* ---------- Ops Analytics & Debug Read Handlers ---------- */

async function handleOpsOverview(url, db, nowMs, config) {
  const days = clampInt(url.searchParams.get('days'), 1, 90, 14);
  const editionParam = url.searchParams.get('edition') || 'all';
  const edition = VALID_EDITIONS.has(editionParam) ? editionParam : 'all';
  const editionSql = edition === 'all' ? '' : 'AND edition = ?';
  const edBind = edition === 'all' ? [] : [edition];

  const dayAgo = nowMs - 86_400_000;
  const weekAgo = nowMs - 7 * 86_400_000;
  const todayUtc = utcDayString(nowMs);
  const startDayStr = utcDayString(nowMs - (days - 1) * 86_400_000);
  const startMs = Date.parse(`${startDayStr}T00:00:00.000Z`);

  const [
    kpis,
    savesCount,
    events24h,
    storedMetrics,
    liveDailyEvents,
    liveDailyNew,
    editions,
    versions,
    platforms,
    health,
    langs,
    countries,
    quotaRow,
  ] = await Promise.all([
    db.prepare(`
      SELECT
        COUNT(*) AS total_players,
        SUM(CASE WHEN last_seen_at >= ? THEN 1 ELSE 0 END) AS active_24h,
        SUM(CASE WHEN last_seen_at >= ? THEN 1 ELSE 0 END) AS active_7d,
        SUM(CASE WHEN first_seen_at >= ? THEN 1 ELSE 0 END) AS new_24h,
        SUM(CASE WHEN storage_health != 'ok' AND last_seen_at >= ? THEN 1 ELSE 0 END) AS storage_alerts_7d,
        SUM(CASE WHEN last_error_at >= ? THEN 1 ELSE 0 END) AS error_players_24h,
        ROUND(AVG(unique_cards), 1) AS avg_unique_cards,
        ROUND(AVG(paid_packs_count), 1) AS avg_paid_packs
      FROM players
      WHERE 1=1 ${editionSql}
    `).bind(dayAgo, weekAgo, dayAgo, weekAgo, dayAgo, ...edBind).first(),

    db.prepare(`
      SELECT COUNT(*) AS count, COALESCE(SUM(payload_bytes), 0) AS total_bytes
      FROM cloud_saves
      WHERE 1=1 ${editionSql}
    `).bind(...edBind).first(),

    db.prepare(`
      SELECT
        SUM(CASE WHEN event_type = 'pack' THEN ${ROW_COUNT_SQL} ELSE 0 END) AS packs_24h,
        SUM(CASE WHEN event_type = 'book' AND action_name IN ('vaults/claim', 'harvest_batch') THEN ${ROW_COUNT_SQL} ELSE 0 END) AS harvests_24h,
        SUM(CASE WHEN event_type = 'error' THEN 1 ELSE 0 END) AS errors_24h,
        COUNT(DISTINCT session_id) AS sessions_24h
      FROM telemetry_events
      WHERE server_ts >= ? ${editionSql}
    `).bind(dayAgo, ...edBind).first(),

    db.prepare(`
      SELECT day_utc, dau, new_players, sessions, packs_opened, free_packs_opened,
             coins_spent, harvest_count, error_events, affected_error_users
      FROM daily_metrics
      WHERE edition = ? AND day_utc >= ?
      ORDER BY day_utc ASC
    `).bind(edition, startDayStr).all(),

    db.prepare(`
      SELECT
        strftime('%Y-%m-%d', server_ts / 1000, 'unixepoch') AS day_utc,
        COUNT(DISTINCT player_key) AS dau,
        COUNT(DISTINCT session_id) AS sessions,
        SUM(CASE WHEN event_type = 'pack' THEN ${ROW_COUNT_SQL} ELSE 0 END) AS packs_opened,
        SUM(CASE WHEN event_type = 'book' AND action_name IN ('vaults/claim', 'harvest_batch') THEN ${ROW_COUNT_SQL} ELSE 0 END) AS harvest_count,
        SUM(CASE WHEN event_type = 'error' THEN 1 ELSE 0 END) AS error_events
      FROM telemetry_events
      WHERE server_ts >= ? ${editionSql}
      GROUP BY day_utc
      ORDER BY day_utc ASC
    `).bind(startMs, ...edBind).all(),

    db.prepare(`
      SELECT
        strftime('%Y-%m-%d', first_seen_at / 1000, 'unixepoch') AS day_utc,
        COUNT(*) AS new_players
      FROM players
      WHERE first_seen_at >= ? ${editionSql}
      GROUP BY day_utc
    `).bind(startMs, ...edBind).all(),

    db.prepare('SELECT edition AS key, COUNT(*) AS count FROM players GROUP BY edition').all(),
    db.prepare(`SELECT COALESCE(app_version, 'unknown') AS key, COUNT(*) AS count FROM players WHERE last_seen_at >= ? ${editionSql} GROUP BY key ORDER BY count DESC LIMIT 12`).bind(weekAgo, ...edBind).all(),
    db.prepare(`SELECT COALESCE(platform, 'unknown') AS key, COUNT(*) AS count, SUM(is_pwa) AS pwa_count FROM players WHERE 1=1 ${editionSql} GROUP BY key ORDER BY count DESC`).bind(...edBind).all(),
    db.prepare(`SELECT storage_health AS key, COUNT(*) AS count FROM players WHERE 1=1 ${editionSql} GROUP BY key ORDER BY count DESC`).bind(...edBind).all(),
    db.prepare(`SELECT lang AS key, COUNT(*) AS count FROM players WHERE 1=1 ${editionSql} GROUP BY key ORDER BY count DESC`).bind(...edBind).all(),
    db.prepare(`SELECT COALESCE(country, '??') AS key, COUNT(*) AS count FROM players WHERE 1=1 ${editionSql} GROUP BY key ORDER BY count DESC LIMIT 12`).bind(...edBind).all(),
    db.prepare('SELECT est_rows_written FROM daily_quota WHERE day_utc = ?').bind(todayUtc).first().catch(() => null),
  ]);

  // Merge pre-aggregated daily_metrics with live queries so charts always include today & fresh data
  const seriesMap = new Map();
  for (let i = 0; i < days; i += 1) {
    const d = utcDayString(startMs + i * 86_400_000);
    seriesMap.set(d, {
      dayUtc: d,
      dau: 0,
      newPlayers: 0,
      sessions: 0,
      packsOpened: 0,
      harvestCount: 0,
      errorEvents: 0,
    });
  }
  for (const row of storedMetrics?.results || []) {
    if (!seriesMap.has(row.day_utc)) continue;
    seriesMap.set(row.day_utc, {
      dayUtc: row.day_utc,
      dau: Number(row.dau || 0),
      newPlayers: Number(row.new_players || 0),
      sessions: Number(row.sessions || 0),
      packsOpened: Number(row.packs_opened || 0),
      harvestCount: Number(row.harvest_count || 0),
      errorEvents: Number(row.error_events || 0),
    });
  }
  for (const row of liveDailyEvents?.results || []) {
    const entry = seriesMap.get(row.day_utc);
    if (!entry) continue;
    entry.dau = Math.max(entry.dau, Number(row.dau || 0));
    entry.sessions = Math.max(entry.sessions, Number(row.sessions || 0));
    entry.packsOpened = Math.max(entry.packsOpened, Number(row.packs_opened || 0));
    entry.harvestCount = Math.max(entry.harvestCount, Number(row.harvest_count || 0));
    entry.errorEvents = Math.max(entry.errorEvents, Number(row.error_events || 0));
  }
  for (const row of liveDailyNew?.results || []) {
    const entry = seriesMap.get(row.day_utc);
    if (!entry) continue;
    entry.newPlayers = Math.max(entry.newPlayers, Number(row.new_players || 0));
    entry.dau = Math.max(entry.dau, entry.newPlayers);
  }

  const estToday = Number(quotaRow?.est_rows_written || 0);
  const quotaMode = estToday >= config.dailyRowLimit
    ? 'halted'
    : estToday >= Math.floor(config.dailyRowLimit * 0.78)
      ? 'degraded'
      : 'normal';

  return jsonResponse({
    generatedAt: nowMs,
    days,
    edition,
    quota: {
      dayUtc: todayUtc,
      estRowsWritten: estToday,
      dailyRowLimit: config.dailyRowLimit,
      mode: quotaMode,
    },
    kpis: {
      totalPlayers: Number(kpis?.total_players || 0),
      active24h: Number(kpis?.active_24h || 0),
      active7d: Number(kpis?.active_7d || 0),
      new24h: Number(kpis?.new_24h || 0),
      cloudSaves: Number(savesCount?.count || 0),
      cloudSaveBytes: Number(savesCount?.total_bytes || 0),
      packs24h: Number(events24h?.packs_24h || 0),
      harvests24h: Number(events24h?.harvests_24h || 0),
      sessions24h: Number(events24h?.sessions_24h || 0),
      errors24h: Number(events24h?.errors_24h || 0),
      errorPlayers24h: Number(kpis?.error_players_24h || 0),
      storageAlerts7d: Number(kpis?.storage_alerts_7d || 0),
      avgUniqueCards: Number(kpis?.avg_unique_cards || 0),
      avgPaidPacks: Number(kpis?.avg_paid_packs || 0),
    },
    dailySeries: [...seriesMap.values()],
    breakdowns: {
      editions: editions?.results || [],
      versions: versions?.results || [],
      platforms: platforms?.results || [],
      storageHealth: health?.results || [],
      langs: langs?.results || [],
      countries: countries?.results || [],
    },
  });
}

async function handleOpsFunnel(url, db, nowMs) {
  const days = clampInt(url.searchParams.get('days'), 1, 90, 30);
  const editionParam = url.searchParams.get('edition') || 'v2';
  const edition = VALID_EDITIONS.has(editionParam) ? editionParam : 'v2';
  const sinceMs = nowMs - days * 86_400_000;

  const [
    funnelRow,
    tutorialRows,
    cardBuckets,
    coinBuckets,
    pacingRows,
    deckRows,
    packEvents,
  ] = await Promise.all([
    db.prepare(`
      SELECT
        COUNT(*) AS total,
        SUM(CASE WHEN pass_name IS NOT NULL OR unique_cards > 0 THEN 1 ELSE 0 END) AS registered,
        SUM(CASE WHEN unique_cards >= 1 THEN 1 ELSE 0 END) AS starter_done,
        SUM(CASE WHEN paid_packs_count >= 1 THEN 1 ELSE 0 END) AS paid_1,
        SUM(CASE WHEN unique_cards >= 12 THEN 1 ELSE 0 END) AS cards_12,
        SUM(CASE WHEN unique_cards >= 30 THEN 1 ELSE 0 END) AS cards_30,
        SUM(CASE WHEN unique_cards >= 60 THEN 1 ELSE 0 END) AS cards_60,
        SUM(CASE WHEN unique_cards >= 100 THEN 1 ELSE 0 END) AS cards_100,
        SUM(CASE WHEN unique_cards >= 166 THEN 1 ELSE 0 END) AS cards_166,
        SUM(CASE WHEN coins < 10 AND unique_cards > 0 AND unique_cards < 15 THEN 1 ELSE 0 END) AS low_coin_watch
      FROM players
      WHERE edition = ? AND last_seen_at >= ?
    `).bind(edition, sinceMs).first(),

    db.prepare(`
      SELECT COALESCE(tutorial_step, 'unknown') AS step, COUNT(*) AS count
      FROM players
      WHERE edition = ? AND last_seen_at >= ?
      GROUP BY step
      ORDER BY count DESC
    `).bind(edition, sinceMs).all(),

    db.prepare(`
      SELECT
        CASE
          WHEN unique_cards = 0 THEN '0'
          WHEN unique_cards <= 10 THEN '1-10'
          WHEN unique_cards <= 30 THEN '11-30'
          WHEN unique_cards <= 60 THEN '31-60'
          WHEN unique_cards <= 100 THEN '61-100'
          WHEN unique_cards < 166 THEN '101-165'
          ELSE '166'
        END AS bucket,
        COUNT(*) AS count
      FROM players
      WHERE edition = ? AND last_seen_at >= ?
      GROUP BY bucket
    `).bind(edition, sinceMs).all(),

    db.prepare(`
      SELECT
        CASE
          WHEN coins = 0 THEN '0'
          WHEN coins < 10 THEN '1-9'
          WHEN coins < 50 THEN '10-49'
          WHEN coins < 200 THEN '50-199'
          WHEN coins < 1000 THEN '200-999'
          WHEN coins < 5000 THEN '1000-4999'
          ELSE '5000+'
        END AS bucket,
        COUNT(*) AS count
      FROM players
      WHERE edition = ? AND last_seen_at >= ?
      GROUP BY bucket
    `).bind(edition, sinceMs).all(),

    db.prepare(`
      SELECT
        CASE
          WHEN paid_packs_count = 0 THEN '0'
          WHEN paid_packs_count <= 5 THEN '1-5'
          WHEN paid_packs_count <= 15 THEN '6-15'
          WHEN paid_packs_count <= 30 THEN '16-30'
          WHEN paid_packs_count <= 60 THEN '31-60'
          WHEN paid_packs_count <= 120 THEN '61-120'
          ELSE '121+'
        END AS band,
        COUNT(*) AS players,
        ROUND(AVG(unique_cards), 1) AS avg_cards,
        ROUND(AVG(coins), 1) AS avg_coins,
        ROUND(AVG(unlocked_packs_count), 1) AS avg_unlocked
      FROM players
      WHERE edition = ? AND last_seen_at >= ?
      GROUP BY band
    `).bind(edition, sinceMs).all(),

    db.prepare(`
      SELECT book_deck_json
      FROM players
      WHERE edition = ? AND last_seen_at >= ? AND book_deck_json IS NOT NULL
      ORDER BY last_seen_at DESC
      LIMIT 1500
    `).bind(edition, sinceMs).all(),

    db.prepare(`
      SELECT action_name, payload_json
      FROM telemetry_events
      WHERE edition = ? AND event_type = 'pack' AND server_ts >= ?
      ORDER BY server_ts DESC
      LIMIT 6000
    `).bind(edition, sinceMs).all(),
  ]);

  const deckCounts = new Map();
  let deckSampleSize = 0;
  for (const row of deckRows?.results || []) {
    try {
      const list = JSON.parse(row.book_deck_json);
      if (!Array.isArray(list) || list.length === 0) continue;
      deckSampleSize += 1;
      for (const cardId of new Set(list.map(String))) {
        deckCounts.set(cardId, (deckCounts.get(cardId) || 0) + 1);
      }
    } catch { /* ignore malformed */ }
  }
  const topDeckCards = [...deckCounts.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 25)
    .map(([cardId, count]) => ({
      cardId,
      count,
      rate: deckSampleSize > 0 ? Number(((count / deckSampleSize) * 100).toFixed(1)) : 0,
    }));

  const packStatsMap = new Map();
  let totalPacks = 0;
  let freePacks = 0;
  let totalCoinsSpent = 0;
  for (const row of packEvents?.results || []) {
    let parsed = null;
    try { parsed = row.payload_json ? JSON.parse(row.payload_json) : null; } catch { parsed = null; }
    if (row.action_name === 'pack_batch' && isRecord(parsed?.byPack)) {
      for (const [packId, b] of Object.entries(parsed.byPack)) {
        const cur = packStatsMap.get(packId) || { packId, total: 0, free: 0, coins: 0, altHits: 0, stereoHits: 0 };
        const t = clampInt(b?.total, 0, 100_000, 0);
        const f = clampInt(b?.free, 0, 100_000, 0);
        const c = clampInt(b?.coins, 0, 100_000_000, 0);
        cur.total += t;
        cur.free += f;
        cur.coins += c;
        cur.altHits += clampInt(b?.altHits, 0, 100_000, 0);
        cur.stereoHits += clampInt(b?.stereoHits, 0, 100_000, 0);
        totalPacks += t;
        freePacks += f;
        totalCoinsSpent += c;
        packStatsMap.set(packId, cur);
      }
      continue;
    }
    const packId = String(parsed?.packId || row.action_name.replace(/^packs\/|\/open$/g, '') || 'unknown');
    const cur = packStatsMap.get(packId) || { packId, total: 0, free: 0, coins: 0, altHits: 0, stereoHits: 0 };
    cur.total += 1;
    totalPacks += 1;
    if (parsed?.freeUsed) {
      cur.free += 1;
      freePacks += 1;
    }
    const cost = Number(parsed?.cost);
    if (Number.isFinite(cost) && cost > 0) {
      cur.coins += Math.floor(cost);
      totalCoinsSpent += Math.floor(cost);
    }
    cur.altHits += clampInt(parsed?.altCount, 0, 50, 0);
    cur.stereoHits += clampInt(parsed?.stereoCount, 0, 50, 0);
    packStatsMap.set(packId, cur);
  }
  const packMix = [...packStatsMap.values()].sort((a, b) => b.total - a.total);

  const cardOrder = ['0', '1-10', '11-30', '31-60', '61-100', '101-165', '166'];
  const coinOrder = ['0', '1-9', '10-49', '50-199', '200-999', '1000-4999', '5000+'];
  const bandOrder = ['0', '1-5', '6-15', '16-30', '31-60', '61-120', '121+'];

  const orderMap = (rows, key, order) => {
    const map = new Map((rows || []).map((r) => [r[key], r]));
    return order.map((k) => map.get(k) || { [key]: k, count: 0 });
  };

  return jsonResponse({
    generatedAt: nowMs,
    days,
    edition,
    funnel: [
      { id: 'total', label: '活跃档案总数', count: Number(funnelRow?.total || 0) },
      { id: 'registered', label: '已入岛 / 签发通行证', count: Number(funnelRow?.registered || 0) },
      { id: 'starter_done', label: '获得首张藏卡 (≥1)', count: Number(funnelRow?.starter_done || 0) },
      { id: 'paid_1', label: '首次付费拆包 (≥1)', count: Number(funnelRow?.paid_1 || 0) },
      { id: 'cards_12', label: '解锁 4 页 Book! (≥12 卡)', count: Number(funnelRow?.cards_12 || 0) },
      { id: 'cards_30', label: '解锁 5 页 Book! (≥30 卡)', count: Number(funnelRow?.cards_30 || 0) },
      { id: 'cards_60', label: '解锁 6 页 Book! (≥60 卡)', count: Number(funnelRow?.cards_60 || 0) },
      { id: 'cards_100', label: '后期收集 (≥100 卡)', count: Number(funnelRow?.cards_100 || 0) },
      { id: 'cards_166', label: '166 全图鉴达成', count: Number(funnelRow?.cards_166 || 0) },
    ],
    lowCoinWatch: Number(funnelRow?.low_coin_watch || 0),
    tutorialSteps: tutorialRows?.results || [],
    cardDistribution: orderMap(cardBuckets?.results, 'bucket', cardOrder),
    coinDistribution: orderMap(coinBuckets?.results, 'bucket', coinOrder),
    pacingCurve: bandOrder.map((band) => {
      const hit = (pacingRows?.results || []).find((r) => r.band === band);
      return hit
        ? {
            band,
            players: Number(hit.players || 0),
            avgCards: Number(hit.avg_cards || 0),
            avgCoins: Number(hit.avg_coins || 0),
            avgUnlocked: Number(hit.avg_unlocked || 0),
          }
        : { band, players: 0, avgCards: 0, avgCoins: 0, avgUnlocked: 0 };
    }),
    packSummary: {
      totalPacks,
      freePacks,
      freeRatio: totalPacks > 0 ? Number(((freePacks / totalPacks) * 100).toFixed(1)) : 0,
      totalCoinsSpent,
      mix: packMix,
    },
    topDeckCards,
    deckSampleSize,
  });
}

async function handleOpsPlayersList(url, db) {
  const q = cleanStr(url.searchParams.get('q'), 80);
  const edition = url.searchParams.get('edition') || 'all';
  const health = url.searchParams.get('health') || 'all';
  const tutorial = cleanStr(url.searchParams.get('tutorial'), 32);
  const minCards = url.searchParams.get('minCards');
  const maxCards = url.searchParams.get('maxCards');
  const minCoins = url.searchParams.get('minCoins');
  const maxCoins = url.searchParams.get('maxCoins');
  const hasErrors = url.searchParams.get('hasErrors') === '1';
  const hasSave = url.searchParams.get('hasSave') === '1';
  const sortKey = url.searchParams.get('sort') || 'last_seen';
  const page = clampInt(url.searchParams.get('page'), 1, 1000, 1);
  const limit = clampInt(url.searchParams.get('limit'), 5, 100, 30);
  const offset = (page - 1) * limit;

  const where = [];
  const binds = [];

  if (q) {
    where.push('(p.pass_name LIKE ? OR p.player_key LIKE ? OR p.device_id LIKE ? OR p.profile_id LIKE ?)');
    const like = `%${q}%`;
    binds.push(like, like, like, like);
  }
  if (VALID_EDITIONS.has(edition)) {
    where.push('p.edition = ?');
    binds.push(edition);
  }
  if (health === 'issue') {
    where.push("p.storage_health != 'ok'");
  } else if (VALID_STORAGE_HEALTH.has(health)) {
    where.push('p.storage_health = ?');
    binds.push(health);
  }
  if (tutorial) {
    where.push('p.tutorial_step = ?');
    binds.push(tutorial);
  }
  if (minCards !== null && minCards !== '') {
    where.push('p.unique_cards >= ?');
    binds.push(clampInt(minCards, 0, 250, 0));
  }
  if (maxCards !== null && maxCards !== '') {
    where.push('p.unique_cards <= ?');
    binds.push(clampInt(maxCards, 0, 250, 250));
  }
  if (minCoins !== null && minCoins !== '') {
    where.push('p.coins >= ?');
    binds.push(clampInt(minCoins, 0, 100_000_000, 0));
  }
  if (maxCoins !== null && maxCoins !== '') {
    where.push('p.coins <= ?');
    binds.push(clampInt(maxCoins, 0, 100_000_000, 100_000_000));
  }
  if (hasErrors) {
    where.push('p.error_count_total > 0');
  }
  if (hasSave) {
    where.push('s.player_key IS NOT NULL');
  }

  const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : '';
  const orderSql = {
    last_seen: 'p.last_seen_at DESC',
    first_seen: 'p.first_seen_at DESC',
    unique_cards: 'p.unique_cards DESC, p.alt_cards DESC, p.last_seen_at DESC',
    coins: 'p.coins DESC, p.last_seen_at DESC',
    paid_packs: 'p.paid_packs_count DESC, p.last_seen_at DESC',
    errors: 'p.error_count_total DESC, p.last_error_at DESC',
  }[sortKey] || 'p.last_seen_at DESC';

  const [countRow, rows] = await Promise.all([
    db.prepare(`
      SELECT COUNT(*) AS total
      FROM players p
      LEFT JOIN cloud_saves s ON s.player_key = p.player_key
      ${whereSql}
    `).bind(...binds).first(),

    db.prepare(`
      SELECT
        p.*,
        CASE WHEN s.player_key IS NOT NULL THEN 1 ELSE 0 END AS has_save,
        s.format AS save_format,
        s.payload_bytes AS save_bytes,
        s.updated_at AS save_updated_at
      FROM players p
      LEFT JOIN cloud_saves s ON s.player_key = p.player_key
      ${whereSql}
      ORDER BY ${orderSql}
      LIMIT ? OFFSET ?
    `).bind(...binds, limit, offset).all(),
  ]);

  const players = (rows?.results || []).map((row) => ({
    ...row,
    book_deck: (() => {
      try { return row.book_deck_json ? JSON.parse(row.book_deck_json) : []; } catch { return []; }
    })(),
  }));

  return jsonResponse({
    total: Number(countRow?.total || 0),
    page,
    limit,
    players,
  });
}

async function handleOpsPlayerDetail(playerKey, db) {
  const [player, save, snapshots, events] = await Promise.all([
    db.prepare('SELECT * FROM players WHERE player_key = ?').bind(playerKey).first(),
    db.prepare(`
      SELECT player_key, edition, format, revision, payload_code, payload_sha256,
             payload_bytes, summary_json, updated_at,
             CASE WHEN recovery_secret_hash IS NOT NULL THEN 1 ELSE 0 END AS has_recovery_secret
      FROM cloud_saves
      WHERE player_key = ?
    `).bind(playerKey).first(),
    db.prepare(`
      SELECT id, revision, trigger_reason, format, payload_code, payload_sha256,
             unique_cards, coins, paid_packs_count, created_at
      FROM cloud_save_snapshots
      WHERE player_key = ?
      ORDER BY created_at DESC, id DESC
      LIMIT 15
    `).bind(playerKey).all(),
    db.prepare(`
      SELECT id, session_id, edition, event_type, action_name, app_version,
             payload_json, client_ts, server_ts
      FROM telemetry_events
      WHERE player_key = ?
      ORDER BY server_ts DESC, id DESC
      LIMIT 150
    `).bind(playerKey).all(),
  ]);

  if (!player && !save) {
    return jsonResponse({ error: 'PLAYER_NOT_FOUND' }, 404);
  }

  return jsonResponse({
    player: player
      ? {
          ...player,
          book_deck: (() => {
            try { return player.book_deck_json ? JSON.parse(player.book_deck_json) : []; } catch { return []; }
          })(),
        }
      : null,
    save: save
      ? {
          ...save,
          summary: (() => {
            try { return save.summary_json ? JSON.parse(save.summary_json) : null; } catch { return null; }
          })(),
        }
      : null,
    snapshots: snapshots?.results || [],
    events: (events?.results || []).map((ev) => ({
      ...ev,
      data: (() => {
        try { return ev.payload_json ? JSON.parse(ev.payload_json) : null; } catch { return null; }
      })(),
    })),
  });
}

async function handleOpsErrors(url, db, nowMs) {
  const days = clampInt(url.searchParams.get('days'), 1, 90, 14);
  const appVersion = cleanStr(url.searchParams.get('appVersion'), 32);
  const sinceMs = nowMs - days * 86_400_000;

  const verSql = appVersion ? 'AND app_version = ?' : '';
  const verBind = appVersion ? [appVersion] : [];

  const rows = await db.prepare(`
    SELECT id, player_key, session_id, edition, action_name, app_version, payload_json, server_ts
    FROM telemetry_events
    WHERE event_type = 'error' AND server_ts >= ? ${verSql}
    ORDER BY server_ts DESC
    LIMIT 1500
  `).bind(sinceMs, ...verBind).all();

  const groups = new Map();
  for (const row of rows?.results || []) {
    let data = {};
    try { data = row.payload_json ? JSON.parse(row.payload_json) : {}; } catch { data = {}; }
    const message = String(data?.message || data?.code || row.action_name || 'Unknown error').slice(0, 180);
    const topFrame = String(data?.stack || '').split('\n')[0]?.trim().slice(0, 140) || '';
    const fingerprint = `${row.action_name}|${row.app_version || 'unknown'}|${message}`;
    let group = groups.get(fingerprint);
    if (!group) {
      group = {
        fingerprint,
        action: row.action_name,
        appVersion: row.app_version || 'unknown',
        edition: row.edition,
        message,
        topFrame,
        sampleStack: typeof data?.stack === 'string' ? data.stack : null,
        sampleContext: {
          pageHash: data?.pageHash || null,
          lastAction: data?.lastAction || null,
          saveRevision: data?.saveRevision ?? null,
          code: data?.code || null,
        },
        count: 0,
        players: new Set(),
        recentPlayerKeys: [],
        firstSeenAt: row.server_ts,
        lastSeenAt: row.server_ts,
      };
      groups.set(fingerprint, group);
    }
    group.count += 1;
    group.players.add(row.player_key);
    if (group.recentPlayerKeys.length < 8 && !group.recentPlayerKeys.includes(row.player_key)) {
      group.recentPlayerKeys.push(row.player_key);
    }
    if (row.server_ts < group.firstSeenAt) group.firstSeenAt = row.server_ts;
    if (row.server_ts > group.lastSeenAt) group.lastSeenAt = row.server_ts;
  }

  const list = [...groups.values()]
    .map(({ players, ...rest }) => ({ ...rest, affectedPlayers: players.size }))
    .sort((a, b) => b.count - a.count || b.lastSeenAt - a.lastSeenAt);

  return jsonResponse({
    generatedAt: nowMs,
    days,
    totalEvents: (rows?.results || []).length,
    groups: list,
  });
}

async function handleOpsStorageAlerts(url, db, nowMs) {
  const days = clampInt(url.searchParams.get('days'), 1, 90, 14);
  const sinceMs = nowMs - days * 86_400_000;

  const [players, events] = await Promise.all([
    db.prepare(`
      SELECT p.player_key, p.pass_name, p.edition, p.storage_health, p.platform, p.is_pwa,
             p.unique_cards, p.coins, p.last_seen_at,
             CASE WHEN s.player_key IS NOT NULL THEN 1 ELSE 0 END AS has_save,
             s.updated_at AS save_updated_at
      FROM players p
      LEFT JOIN cloud_saves s ON s.player_key = p.player_key
      WHERE p.storage_health != 'ok' AND p.last_seen_at >= ?
      ORDER BY p.last_seen_at DESC
      LIMIT 100
    `).bind(sinceMs).all(),

    db.prepare(`
      SELECT id, player_key, edition, action_name, app_version, payload_json, server_ts
      FROM telemetry_events
      WHERE event_type = 'storage' AND server_ts >= ?
      ORDER BY server_ts DESC
      LIMIT 150
    `).bind(sinceMs).all(),
  ]);

  return jsonResponse({
    generatedAt: nowMs,
    days,
    affectedPlayers: players?.results || [],
    events: (events?.results || []).map((ev) => ({
      ...ev,
      data: (() => {
        try { return ev.payload_json ? JSON.parse(ev.payload_json) : null; } catch { return null; }
      })(),
    })),
  });
}

/* ---------- Main Request Dispatcher ---------- */

export function createTelemetryHandler({
  db,
  adminToken = '',
  cfAccessAud = '',
  cfAccessTeamDomain = '',
  allowedOrigins = '',
  eventTtlDays = 14,
  maxSnapshotsPerPlayer = 3,
  dailyRowLimit = DEFAULT_DAILY_ROW_LIMIT,
  quotaState = null,
  now = () => Date.now(),
  fetchImpl = fetch,
} = {}) {
  const allowedOriginSet = new Set(
    String(allowedOrigins || '')
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean),
  );
  const config = {
    adminToken: String(adminToken || '').trim(),
    cfAccessAud: String(cfAccessAud || '').trim(),
    cfAccessTeamDomain: String(cfAccessTeamDomain || '').trim(),
    allowedOrigins: allowedOriginSet,
    eventTtlDays: clampInt(eventTtlDays, 1, 365, 14),
    maxSnapshotsPerPlayer: clampInt(maxSnapshotsPerPlayer, 1, 50, 3),
    dailyRowLimit: clampInt(dailyRowLimit, 100, 5_000_000, DEFAULT_DAILY_ROW_LIMIT),
    fetchImpl,
  };
  const sharedQuota = quotaState || createQuotaState();

  return async function handleRequest(request) {
    const url = new URL(request.url);
    const pathname = url.pathname;
    const method = request.method.toUpperCase();
    const nowMs = Number(typeof now === 'function' ? now() : now);
    const isHttps = url.protocol === 'https:';

    if (pathname === '/api/t/health' && (method === 'GET' || method === 'HEAD')) {
      return jsonResponse({ ok: true, service: 'greed-island-telemetry', time: nowMs });
    }

    if (pathname === '/api/t/beacon') {
      if (method === 'OPTIONS') return emptyResponse(204);
      if (method !== 'POST') return jsonResponse({ error: 'METHOD_NOT_ALLOWED' }, 405);
      if (!db) return emptyResponse(503);
      return handleBeacon(request, db, config, nowMs, sharedQuota);
    }

    if (pathname.startsWith('/api/ops/')) {
      if (!db) return jsonResponse({ error: 'TELEMETRY_DB_UNBOUND' }, 503);

      // Auth endpoints
      if (pathname === '/api/ops/auth/me' && method === 'GET') {
        const auth = await verifyOpsAuth(request, config, nowMs);
        return jsonResponse({
          authenticated: auth.authenticated,
          configured: auth.configured,
          method: auth.method,
          email: auth.email || null,
          accessEnabled: Boolean(config.cfAccessAud && config.cfAccessTeamDomain),
        });
      }

      if (pathname === '/api/ops/auth/login' && method === 'POST') {
        if (!config.adminToken) {
          return jsonResponse({ error: 'OPS_NOT_CONFIGURED', message: '未配置 OPS_ADMIN_TOKEN 密钥。' }, 503);
        }
        const read = await readBoundedText(request, MAX_OPS_BODY_BYTES);
        if (!read.ok) return jsonResponse({ error: read.error }, 400);
        let body;
        try { body = JSON.parse(read.text); } catch { return jsonResponse({ error: 'INVALID_JSON' }, 400); }
        const token = typeof body?.token === 'string' ? body.token.trim() : '';
        if (!token || !(await constantTimeStringEqual(token, config.adminToken))) {
          return jsonResponse({ error: 'INVALID_CREDENTIALS', message: '管理员口令不正确。' }, 401);
        }
        const cookie = await createOpsSessionCookie(config.adminToken, nowMs, isHttps);
        return jsonResponse(
          { authenticated: true, method: 'cookie' },
          200,
          { 'Set-Cookie': cookie },
        );
      }

      if (pathname === '/api/ops/auth/logout' && method === 'POST') {
        return jsonResponse(
          { authenticated: false },
          200,
          { 'Set-Cookie': clearOpsSessionCookie(isHttps) },
        );
      }

      // All other /api/ops/* endpoints require authentication
      const auth = await verifyOpsAuth(request, config, nowMs);
      if (!auth.configured) {
        return jsonResponse({ error: 'OPS_NOT_CONFIGURED', message: '管理员鉴权尚未配置。' }, 503);
      }
      if (!auth.authenticated) {
        return jsonResponse({ error: 'UNAUTHORIZED', message: '请先通过管理员身份校验。' }, 401);
      }

      if (pathname === '/api/ops/overview' && method === 'GET') {
        return handleOpsOverview(url, db, nowMs, config);
      }
      if (pathname === '/api/ops/analytics/funnel' && method === 'GET') {
        return handleOpsFunnel(url, db, nowMs);
      }
      if (pathname === '/api/ops/players' && method === 'GET') {
        return handleOpsPlayersList(url, db);
      }
      const playerMatch = pathname.match(/^\/api\/ops\/players\/(.+)$/);
      if (playerMatch && method === 'GET') {
        let key;
        try { key = decodeURIComponent(playerMatch[1]); } catch { return jsonResponse({ error: 'INVALID_PLAYER_KEY' }, 400); }
        return handleOpsPlayerDetail(key, db);
      }
      if (pathname === '/api/ops/errors' && method === 'GET') {
        return handleOpsErrors(url, db, nowMs);
      }
      if (pathname === '/api/ops/storage-alerts' && method === 'GET') {
        return handleOpsStorageAlerts(url, db, nowMs);
      }
      if (pathname === '/api/ops/maintenance/run' && method === 'POST') {
        const result = await runTelemetryMaintenance(db, {
          nowMs,
          eventTtlDays: config.eventTtlDays,
          maxSnapshotsPerPlayer: config.maxSnapshotsPerPlayer,
        });
        return jsonResponse(result);
      }

      return jsonResponse({ error: 'NOT_FOUND' }, 404);
    }

    return null;
  };
}
