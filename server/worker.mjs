import { D1Database } from './d1-db.mjs';
import { createRuntime } from './shared.mjs';
import catalog from '../data/cards.json' with { type: 'json' };

function positiveInt(value, fallback) {
  const parsed = Number(value);
  return Number.isSafeInteger(parsed) && parsed > 0 ? parsed : fallback;
}

function runtimeConfig(env) {
  const maxBodyBytes = positiveInt(env.MAX_BODY_BYTES, 1_048_576);
  const passwordIterations = Math.min(100_000, positiveInt(env.PASSWORD_ITERATIONS, 100_000));
  return {
    coinIntervalMs: positiveInt(env.COIN_INTERVAL_MS, 300_000),
    coinsPerInterval: Number.isSafeInteger(Number(env.COINS_PER_INTERVAL)) && Number(env.COINS_PER_INTERVAL) >= 0 ? Number(env.COINS_PER_INTERVAL) : 0,
    pocketIntervalMs: positiveInt(env.POCKET_INTERVAL_MS, 300_000),
    pocketCoinsPerCharge: positiveInt(env.POCKET_COINS_PER_CHARGE, 10),
    pocketMaxCharges: positiveInt(env.POCKET_MAX_CHARGES, 3),
    initialCoins: Number.isSafeInteger(Number(env.INITIAL_COINS)) ? Number(env.INITIAL_COINS) : 100,
    maxBodyBytes,
    passwordIterations,
  };
}

export default {
  async fetch(request, env) {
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
      staticResponse: (assetRequest) => env.ASSETS ? env.ASSETS.fetch(assetRequest) : new Response('Not found', { status: 404 }),
    });
    return runtime(request);
  },
};

export { D1Database };

