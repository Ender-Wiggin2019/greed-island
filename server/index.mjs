import { createServer as createHttpServer } from 'node:http';
import { promises as fs, readFileSync, mkdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { cardsFromJson, createRuntime, DEFAULTS } from './shared.mjs';
import { NodeDatabase } from './node-db.mjs';
import { staticCacheControl, staticNotModified } from './static-cache.mjs';
import { createTelemetryHandler } from './telemetry-core.mjs';
import { NodeTelemetryD1 } from './telemetry-node-db.mjs';

const SERVER_DIR = path.dirname(fileURLToPath(import.meta.url));

function positiveInt(value, fallback) {
  const parsed = Number(value);
  return Number.isSafeInteger(parsed) && parsed > 0 ? parsed : fallback;
}

function loadCards(cardsPath) {
  try {
    return cardsFromJson(readFileSync(cardsPath, 'utf8'));
  } catch (error) {
    if (error?.code !== 'ENOENT') console.warn(`[greed-island] could not load cards from ${cardsPath}`, error.message);
    return [];
  }
}

function contentType(filePath) {
  const extension = path.extname(filePath).toLowerCase();
  return {
    '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8',
    '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8', '.svg': 'image/svg+xml',
    '.mp3': 'audio/mpeg', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.ico': 'image/x-icon',
    '.woff': 'font/woff', '.woff2': 'font/woff2', '.txt': 'text/plain; charset=utf-8',
  }[extension] ?? 'application/octet-stream';
}

function safeDistPath(distDir, pathname) {
  let decoded;
  try { decoded = decodeURIComponent(pathname); } catch { return null; }
  const relative = decoded === '/' ? 'index.html' : decoded.replace(/^\/+/, '');
  if (!relative || relative.split('/').includes('..') || path.isAbsolute(relative)) return null;
  const root = path.resolve(distDir);
  const target = path.resolve(root, relative);
  if (target !== root && !target.startsWith(`${root}${path.sep}`)) return null;
  return target;
}

function staticEntityTag(stat) {
  // A weak validator is intentional: the file metadata is a representation
  // fingerprint, not a cryptographic claim about its bytes.
  const modified = Number.isFinite(stat.mtimeMs) ? Math.floor(stat.mtimeMs * 1000) : 0;
  return `W/"${stat.size.toString(16)}-${modified.toString(16)}"`;
}

async function createStaticResponse(distDir, request) {
  const url = new URL(request.url);
  const method = request.method.toUpperCase();
  if (method !== 'GET' && method !== 'HEAD') return new Response('Method not allowed', { status: 405, headers: { Allow: 'GET, HEAD' } });
  let target = safeDistPath(distDir, url.pathname);
  if (!target) return new Response('Forbidden', { status: 403 });
  let metadata;
  try {
    metadata = await fs.stat(target);
    if (metadata.isDirectory()) {
      const dirIndex = path.join(target, 'index.html');
      try {
        metadata = await fs.stat(dirIndex);
        target = dirIndex;
      } catch {
        target = path.join(path.resolve(distDir), 'index.html');
        metadata = await fs.stat(target);
      }
    }
  } catch (error) {
    // Client-side routes fall back to the built index document, while missing
    // assets remain a normal 404.
    if (error?.code === 'ENOENT' && !path.extname(target)) {
      target = path.join(path.resolve(distDir), 'index.html');
      try { metadata = await fs.stat(target); } catch { return new Response('Not found', { status: 404 }); }
    } else {
      return new Response(error?.code === 'EACCES' ? 'Forbidden' : 'Not found', { status: error?.code === 'EACCES' ? 403 : 404 });
    }
  }
  if (!metadata.isFile()) return new Response('Not found', { status: 404 });
  const etag = staticEntityTag(metadata);
  const headers = new Headers({
    'Cache-Control': staticCacheControl(url.pathname, contentType(target)),
    'Content-Length': String(metadata.size),
    'Content-Type': contentType(target),
    ETag: etag,
    'Last-Modified': new Date(metadata.mtimeMs).toUTCString(),
    'X-Content-Type-Options': 'nosniff',
  });
  if (staticNotModified(request, { etag, lastModifiedMs: metadata.mtimeMs })) {
    headers.delete('Content-Length');
    return new Response(null, { status: 304, headers });
  }
  if (method === 'HEAD') return new Response(null, { status: 200, headers });
  let data;
  try {
    data = await fs.readFile(target);
  } catch (error) {
    return new Response(error?.code === 'EACCES' ? 'Forbidden' : 'Not found', { status: error?.code === 'EACCES' ? 403 : 404 });
  }
  return new Response(data, { status: 200, headers });
}

async function readBody(request, limit) {
  if (request.method === 'GET' || request.method === 'HEAD') return '';
  const chunks = [];
  let total = 0;
  for await (const chunk of request) {
    total += chunk.byteLength;
    if (total > limit) {
      request.destroy();
      throw new Error('body too large');
    }
    chunks.push(chunk);
  }
  return Buffer.concat(chunks).toString('utf8');
}

function requestToFetch(request, body) {
  const headers = new Headers();
  for (const [key, value] of Object.entries(request.headers)) {
    if (Array.isArray(value)) headers.set(key, value.join(', '));
    else if (value !== undefined) headers.set(key, value);
  }
  const url = `http://${request.headers.host ?? 'localhost'}${request.url}`;
  return new Request(url, { method: request.method, headers, body: body || undefined });
}

async function writeResponse(nodeResponse, response, method) {
  const headers = {};
  for (const [key, value] of response.headers.entries()) headers[key] = value;
  if (typeof response.headers.getSetCookie === 'function') {
    const cookies = response.headers.getSetCookie();
    if (cookies.length) headers['set-cookie'] = cookies;
  }
  const bytes = await response.arrayBuffer();
  nodeResponse.writeHead(response.status, headers);
  const noBody = method === 'HEAD' || response.status === 204 || response.status === 304 || (response.status >= 100 && response.status < 200);
  nodeResponse.end(noBody ? undefined : Buffer.from(bytes));
}

export function createApp(options = {}) {
  const databasePath = options.dbPath ?? process.env.DATABASE_PATH ?? path.join(SERVER_DIR, 'data.sqlite');
  const cardsPath = options.cardsPath ?? path.join(SERVER_DIR, '..', 'data', 'cards.json');
  const distDir = options.distDir ?? path.join(SERVER_DIR, '..', 'dist', 'client');
  if (!options.db && databasePath !== ':memory:') mkdirSync(path.dirname(path.resolve(databasePath)), { recursive: true });
  const db = options.db ?? new NodeDatabase(databasePath);
  const telemetryDbPath = options.telemetryDbPath
    ?? process.env.TELEMETRY_DATABASE_PATH
    ?? (databasePath === ':memory:' ? ':memory:' : path.join(SERVER_DIR, 'telemetry-dev.sqlite'));
  if (!options.telemetryDb && telemetryDbPath !== ':memory:') {
    mkdirSync(path.dirname(path.resolve(telemetryDbPath)), { recursive: true });
  }
  const telemetryDb = options.telemetryDb ?? new NodeTelemetryD1(telemetryDbPath);
  const opsAdminToken = options.opsAdminToken
    ?? process.env.OPS_ADMIN_TOKEN
    ?? (process.env.NODE_ENV === 'production' ? '' : 'dev-ops-token');
  const telemetryHandler = createTelemetryHandler({
    db: telemetryDb,
    adminToken: opsAdminToken,
    cfAccessAud: options.cfAccessAud ?? process.env.CF_ACCESS_AUD ?? '',
    cfAccessTeamDomain: options.cfAccessTeamDomain ?? process.env.CF_ACCESS_TEAM_DOMAIN ?? '',
    allowedOrigins: options.telemetryAllowedOrigins ?? process.env.TELEMETRY_ALLOWED_ORIGINS ?? '',
    now: options.now,
  });
  const cards = options.cards ?? loadCards(cardsPath);
  const config = {
    ...(options.config ?? {}),
    pocketIntervalMs: positiveInt(options.config?.pocketIntervalMs ?? process.env.POCKET_INTERVAL_MS, options.config?.pocketIntervalMs ?? DEFAULTS.pocketIntervalMs),
    pocketCoinsPerCharge: positiveInt(options.config?.pocketCoinsPerCharge ?? process.env.POCKET_COINS_PER_CHARGE, options.config?.pocketCoinsPerCharge ?? DEFAULTS.pocketCoinsPerCharge),
    pocketMaxCharges: positiveInt(options.config?.pocketMaxCharges ?? process.env.POCKET_MAX_CHARGES, options.config?.pocketMaxCharges ?? DEFAULTS.pocketMaxCharges),
    maxBodyBytes: positiveInt(options.config?.maxBodyBytes ?? process.env.MAX_BODY_BYTES, DEFAULTS.maxBodyBytes),
    passwordIterations: positiveInt(options.config?.passwordIterations ?? process.env.PASSWORD_ITERATIONS, DEFAULTS.passwordIterations),
  };
  const runtime = createRuntime({
    db,
    config,
    packCosts: options.packCosts,
    packs: options.packs,
    getCards: async () => cards,
    secureCookies: options.secureCookies ?? (process.env.COOKIE_SECURE === '1' || process.env.NODE_ENV === 'production'),
    cookieSameSite: options.cookieSameSite ?? process.env.COOKIE_SAMESITE ?? undefined,
    corsOrigins: options.corsOrigins ?? process.env.CORS_ORIGINS ?? '',
    adminUsernames: options.adminUsernames ?? process.env.ADMIN_USERNAMES ?? 'Ender',
    staticResponse: (request) => createStaticResponse(distDir, request),
    now: options.now,
    random: options.random,
  });
  const maxBodyBytes = config.maxBodyBytes;
  const server = createHttpServer(async (request, response) => {
    try {
      const body = await readBody(request, maxBodyBytes);
      const fetchRequest = requestToFetch(request, body);
      const urlPath = new URL(fetchRequest.url).pathname;
      const telemetryRes = (urlPath.startsWith('/api/t/') || urlPath.startsWith('/api/ops/'))
        ? await telemetryHandler(fetchRequest)
        : null;
      await writeResponse(response, telemetryRes ?? (await runtime(fetchRequest)), request.method);
    } catch (error) {
      if (!response.headersSent) {
        response.writeHead(error?.message === 'body too large' ? 413 : 500, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
        response.end(JSON.stringify({ error: { code: error?.message === 'body too large' ? 'BODY_TOO_LARGE' : 'INTERNAL_ERROR', message: error?.message === 'body too large' ? 'Request body is too large' : 'Internal server error' } }));
      } else response.destroy();
    }
  });
  server.runtime = runtime;
  server.db = db;
  server.telemetryDb = telemetryDb;
  server.closeDatabase = () => {
    if (!options.db) db.close();
    if (!options.telemetryDb) telemetryDb.close();
  };
  return server;
}

export function start(options = {}) {
  const port = Number(options.port ?? process.env.PORT ?? 3000);
  const host = options.host ?? process.env.HOST ?? '127.0.0.1';
  const server = createApp(options);
  server.listen(port, host, () => console.log(`Greed Island server listening on http://${host}:${port}`));
  return server;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) start();

