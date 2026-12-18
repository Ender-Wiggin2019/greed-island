import { D1Database } from './d1-db.mjs';
import { createRuntime } from './shared.mjs';
import { staticCacheControl, staticNotModified } from './static-cache.mjs';
import { createTelemetryHandler, runTelemetryMaintenance } from './telemetry-core.mjs';
import catalog from '../data/cards.json' with { type: 'json' };

function positiveInt(value, fallback) {
  const parsed = Number(value);
  return Number.isSafeInteger(parsed) && parsed > 0 ? parsed : fallback;
}

function runtimeConfig(env) {
  const maxBodyBytes = positiveInt(env.MAX_BODY_BYTES, 1_048_576);
  const passwordIterations = Math.min(100_000, positiveInt(env.PASSWORD_ITERATIONS, 100_000));
  return {
    pocketIntervalMs: positiveInt(env.POCKET_INTERVAL_MS, 300_000),
    pocketCoinsPerCharge: positiveInt(env.POCKET_COINS_PER_CHARGE, 10),
    pocketMaxCharges: positiveInt(env.POCKET_MAX_CHARGES, 3),
    maxBodyBytes,
    passwordIterations,
  };
}

async function createStaticResponse(env, request) {
  const method = request.method.toUpperCase();
  if (method !== 'GET' && method !== 'HEAD') return new Response('Method not allowed', { status: 405, headers: { Allow: 'GET, HEAD' } });
  if (!env.ASSETS) return new Response('Not found', { status: 404 });

  const upstream = await env.ASSETS.fetch(request);
  const headers = new Headers(upstream.headers);
  if ((upstream.status >= 200 && upstream.status < 300) || upstream.status === 304) {
    headers.set('Cache-Control', staticCacheControl(new URL(request.url).pathname, headers.get('Content-Type')));
  }
  if (upstream.status >= 200 && upstream.status < 300) {
    if (staticNotModified(request, {
      etag: headers.get('ETag'),
      lastModifiedMs: Date.parse(headers.get('Last-Modified') ?? ''),
    })) {
      headers.delete('Content-Length');
      return new Response(null, { status: 304, headers });
    }
  }
  const noBody = method === 'HEAD' || upstream.status === 204 || upstream.status === 304 || (upstream.status >= 100 && upstream.status < 200);
  return new Response(noBody ? null : upstream.body, {
    status: upstream.status,
    statusText: upstream.statusText,
    headers,
  });
}

export default {
  async fetch(request, env) {
    const pathname = new URL(request.url).pathname;
    if (env?.TELEMETRY_DB && (pathname.startsWith('/api/t/') || pathname.startsWith('/api/ops/'))) {
      const handleTelemetry = createTelemetryHandler({
        db: env.TELEMETRY_DB,
        adminToken: env.OPS_ADMIN_TOKEN ?? '',
        cfAccessAud: env.CF_ACCESS_AUD ?? '',
        cfAccessTeamDomain: env.CF_ACCESS_TEAM_DOMAIN ?? '',
        allowedOrigins: env.TELEMETRY_ALLOWED_ORIGINS ?? '',
      });
      const res = await handleTelemetry(request);
      if (res) return res;
    }
    if (!env?.DB) return new Response('D1 binding env.DB is required', { status: 500 });
    const db = new D1Database(env.DB);
    const runtime = createRuntime({
      db,
      config: runtimeConfig(env),
      secureCookies: new URL(request.url).protocol === 'https:',
      cookieSameSite: env.COOKIE_SAMESITE ?? undefined,
      corsOrigins: env.CORS_ORIGINS ?? '',
      adminUsernames: env.ADMIN_USERNAMES ?? 'Ender',
      getCards: () => catalog,
      staticResponse: (assetRequest) => createStaticResponse(env, assetRequest),
    });
    return runtime(request);
  },

  async scheduled(controller, env, ctx) {
    if (!env?.TELEMETRY_DB) return;
    ctx.waitUntil(runTelemetryMaintenance(env.TELEMETRY_DB, { nowMs: controller?.scheduledTime || Date.now() }));
  },
};

export { D1Database };

