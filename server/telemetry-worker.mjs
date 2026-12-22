/* Lightweight production Cloudflare Worker for hxh.ender-wiggin.com.
 * Only /api/t/* and /api/ops/* invoke this Worker (via run_worker_first);
 * static game assets continue to be served directly from Cloudflare Static Assets. */

import { createQuotaState, createTelemetryHandler, runTelemetryMaintenance } from './telemetry-core.mjs';

function positiveInt(value, fallback) {
  const n = Number(value);
  return Number.isSafeInteger(n) && n > 0 ? n : fallback;
}

// Per-isolate cache of the daily write count (no user or request state)
const isolateQuotaState = createQuotaState();

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    if (url.pathname.startsWith('/api/t/') || url.pathname.startsWith('/api/ops/')) {
      const handle = createTelemetryHandler({
        db: env?.TELEMETRY_DB ?? null,
        adminToken: env?.OPS_ADMIN_TOKEN ?? '',
        cfAccessAud: env?.CF_ACCESS_AUD ?? '',
        cfAccessTeamDomain: env?.CF_ACCESS_TEAM_DOMAIN ?? '',
        allowedOrigins: env?.TELEMETRY_ALLOWED_ORIGINS ?? '',
        eventTtlDays: positiveInt(env?.TELEMETRY_EVENT_TTL_DAYS, 14),
        maxSnapshotsPerPlayer: positiveInt(env?.TELEMETRY_MAX_SNAPSHOTS, 3),
        dailyRowLimit: positiveInt(env?.TELEMETRY_DAILY_ROW_LIMIT, 45_000),
        quotaState: isolateQuotaState,
      });
      try {
        const response = await handle(request);
        if (response) return response;
      } catch (error) {
        console.error(JSON.stringify({
          level: 'error',
          event: 'telemetry_worker_unhandled',
          path: url.pathname,
          method: request.method,
          message: error?.message || String(error),
        }));
        if (url.pathname.startsWith('/api/t/')) {
          return new Response(null, { status: 204, headers: { 'Cache-Control': 'no-store' } });
        }
        return new Response(JSON.stringify({ error: 'INTERNAL_ERROR' }), {
          status: 500,
          headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' },
        });
      }
    }

    // Fallback to static assets for any other route
    if (env?.ASSETS) {
      return env.ASSETS.fetch(request);
    }
    return new Response('Not found', { status: 404 });
  },

  async scheduled(controller, env, ctx) {
    if (!env?.TELEMETRY_DB) return;
    const task = runTelemetryMaintenance(env.TELEMETRY_DB, {
      nowMs: controller?.scheduledTime || Date.now(),
      eventTtlDays: positiveInt(env?.TELEMETRY_EVENT_TTL_DAYS, 14),
      maxSnapshotsPerPlayer: positiveInt(env?.TELEMETRY_MAX_SNAPSHOTS, 3),
    }).then((result) => {
      console.log(JSON.stringify({ level: 'info', event: 'telemetry_maintenance_complete', ...result }));
    }).catch((error) => {
      console.error(JSON.stringify({
        level: 'error',
        event: 'telemetry_maintenance_failed',
        message: error?.message || String(error),
      }));
    });
    ctx.waitUntil(task);
  },
};
