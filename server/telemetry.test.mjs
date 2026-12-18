import test from 'node:test';
import assert from 'node:assert/strict';
import { createTelemetryHandler, runTelemetryMaintenance } from './telemetry-core.mjs';
import { NodeTelemetryD1 } from './telemetry-node-db.mjs';

const ORIGIN = 'https://hxh.ender-wiggin.com';
const SAMPLE_GI2_REV1 = 'GI2-AAECAwQFBgcICQoLDA0ODxAREhMUFRYXGBkaGxwdHh8gISIjJCUmJygpKissLS4vMDE=';
const SAMPLE_GI2_REV2 = 'GI2-QEFCQ0RFRkdISUpLTE1OT1BRUlNUVVZXWFlaYWJjZGVmZ2hpamtsbW5vcHFyc3R1dnd4eXo=';

function makeRequest(path, { method = 'GET', body, headers = {}, cf } = {}) {
  const h = new Headers(headers);
  if (body !== undefined && !h.has('Content-Type')) h.set('Content-Type', 'application/json');
  const req = new Request(`${ORIGIN}${path}`, {
    method,
    headers: h,
    body: body === undefined ? undefined : typeof body === 'string' ? body : JSON.stringify(body),
  });
  if (cf) Object.defineProperty(req, 'cf', { value: cf });
  return req;
}

test('telemetry beacon ingests player, cloud save, snapshots, and events atomically with monotonic revision guard', async () => {
  const db = new NodeTelemetryD1(':memory:');
  let clock = Date.parse('2026-12-18T10:00:00.000Z');
  const handle = createTelemetryHandler({
    db,
    adminToken: 'super-secret-ops-pass',
    now: () => clock,
  });

  try {
    // Health endpoint
    const healthRes = await handle(makeRequest('/api/t/health'));
    assert.equal(healthRes.status, 200);
    assert.equal((await healthRes.json()).ok, true);

    // Reject cross-origin beacon
    const crossRes = await handle(makeRequest('/api/t/beacon', {
      method: 'POST',
      headers: { Origin: 'https://evil.example' },
      body: { deviceId: 'dev_001', profileId: 'local-1', edition: 'v2', sessionId: 'sess_1' },
    }));
    assert.equal(crossRes.status, 403);

    // First beacon: revision 5 + initial snapshot + events
    const b1 = await handle(makeRequest('/api/t/beacon', {
      method: 'POST',
      headers: { Origin: ORIGIN },
      cf: { country: 'JP' },
      body: {
        deviceId: 'dev_alpha_1',
        profileId: 'local-u1',
        edition: 'v2',
        sessionId: 'sess_001',
        appVersion: 'sha-1001',
        activeDeltaSec: 45,
        recoverySecretHash: 'a'.repeat(64),
        clientMeta: { lang: 'zh', platform: 'ios', isPwa: true, storageHealth: 'ok' },
        summary: {
          passName: '小杰',
          passPortrait: 'gon',
          revision: 5,
          coins: 120,
          luck: 25,
          uniqueCards: 14,
          altCards: 1,
          stereoCards: 0,
          totalCopies: 19,
          paidPacksCount: 4,
          totalOpenings: 5,
          bookPages: 4,
          bookDeck: ['022', '013', '045'],
          tutorialStep: 'done',
          unlockedPacksCount: 3,
          mapClearedCount: 1,
          trialsClearedCount: 0,
          legacyJoined: false,
        },
        save: {
          format: 'gi2',
          revision: 5,
          code: SAMPLE_GI2_REV1,
          snapshotReason: 'milestone',
        },
        events: [
          { type: 'session', action: 'session_start', ts: clock - 5000, data: { isPwa: true } },
          { type: 'pack', action: 'packs/relic/open', ts: clock - 2000, data: { packId: 'relic', cost: 10, freeUsed: false, altCount: 1 } },
          { type: 'book', action: 'vaults/claim', ts: clock - 1000, data: { harvestTotal: 45 } },
        ],
      },
    }));
    assert.equal(b1.status, 204);

    // Stale tab sends older revision 3 — must NOT overwrite cloud_saves or regress players progress!
    clock += 10_000;
    const bStale = await handle(makeRequest('/api/t/beacon', {
      method: 'POST',
      headers: { Origin: ORIGIN },
      body: {
        deviceId: 'dev_alpha_1',
        profileId: 'local-u1',
        edition: 'v2',
        sessionId: 'sess_001',
        summary: { revision: 3, coins: 10, uniqueCards: 2, paidPacksCount: 0, totalOpenings: 1 },
        save: { format: 'gi2', revision: 3, code: SAMPLE_GI2_REV2 },
      },
    }));
    assert.equal(bStale.status, 204);

    // Verify stale revision did NOT overwrite
    const authHeader = { Authorization: 'Bearer super-secret-ops-pass' };
    const detail1Res = await handle(makeRequest('/api/ops/players/v2%3Adev_alpha_1%3Alocal-u1', { headers: authHeader }));
    assert.equal(detail1Res.status, 200);
    const detail1 = await detail1Res.json();
    assert.equal(detail1.player.save_revision, 5);
    assert.equal(detail1.player.coins, 120);
    assert.equal(detail1.player.unique_cards, 14);
    assert.equal(detail1.player.country, 'JP');
    assert.equal(detail1.save.revision, 5);
    assert.equal(detail1.save.payload_code, SAMPLE_GI2_REV1);
    assert.equal(detail1.save.has_recovery_secret, 1);
    assert.equal(detail1.snapshots.length, 1);
    assert.equal(detail1.events.length, 3);

    // Newer revision 8 + error event + second snapshot
    clock += 60_000;
    const b2 = await handle(makeRequest('/api/t/beacon', {
      method: 'POST',
      headers: { Origin: ORIGIN },
      body: {
        deviceId: 'dev_alpha_1',
        profileId: 'local-u1',
        edition: 'v2',
        sessionId: 'sess_002',
        appVersion: 'sha-1002',
        activeDeltaSec: 60,
        clientMeta: { lang: 'zh', platform: 'ios', isPwa: true, storageHealth: 'ok' },
        summary: {
          passName: '小杰',
          revision: 8,
          coins: 260,
          uniqueCards: 21,
          altCards: 2,
          stereoCards: 1,
          totalCopies: 33,
          paidPacksCount: 9,
          totalOpenings: 11,
          bookPages: 4,
          bookDeck: ['022', '013', '017'],
          tutorialStep: 'done',
        },
        save: {
          format: 'gi2',
          revision: 8,
          code: SAMPLE_GI2_REV2,
          snapshotReason: 'periodic',
        },
        events: [
          { type: 'session', action: 'session_start', ts: clock - 3000 },
          { type: 'error', action: 'runtime_error', ts: clock - 1000, data: { message: 'TypeError: boom', stack: 'at BookStage.tsx:12', pageHash: '#book' } },
        ],
      },
    }));
    assert.equal(b2.status, 204);

    // Second player with storage anomaly
    const b3 = await handle(makeRequest('/api/t/beacon', {
      method: 'POST',
      headers: { Origin: ORIGIN },
      body: {
        deviceId: 'dev_beta_2',
        profileId: 'local-u2',
        edition: 'v2',
        sessionId: 'sess_b1',
        appVersion: 'sha-1002',
        clientMeta: { lang: 'ja', platform: 'android', isPwa: false, storageHealth: 'volatile' },
        summary: {
          passName: '奇犽',
          revision: 1,
          coins: 5,
          uniqueCards: 1,
          paidPacksCount: 0,
          tutorialStep: 'place',
        },
        events: [
          { type: 'storage', action: 'storage_volatile', ts: clock, data: { idbOk: false, lsOk: false } },
        ],
      },
    }));
    assert.equal(b3.status, 204);

    // Ops Overview, Funnel, Players, Errors, Storage Alerts
    const ov = await (await handle(makeRequest('/api/ops/overview?days=7', { headers: authHeader }))).json();
    assert.equal(ov.kpis.totalPlayers, 2);
    assert.equal(ov.kpis.cloudSaves, 1);
    assert.equal(ov.kpis.packs24h, 1);
    assert.equal(ov.kpis.errors24h, 1);
    assert.equal(ov.kpis.storageAlerts7d, 1);

    const funnel = await (await handle(makeRequest('/api/ops/analytics/funnel?days=7', { headers: authHeader }))).json();
    assert.equal(funnel.funnel[0].count, 2);
    assert.equal(funnel.lowCoinWatch, 1);
    assert.ok(funnel.topDeckCards.some((c) => c.cardId === '022'));

    const search = await (await handle(makeRequest('/api/ops/players?q=小杰', { headers: authHeader }))).json();
    assert.equal(search.total, 1);
    assert.equal(search.players[0].save_revision, 8);
    assert.equal(search.players[0].session_count, 2);

    const errs = await (await handle(makeRequest('/api/ops/errors?days=7', { headers: authHeader }))).json();
    assert.equal(errs.groups.length, 1);
    assert.equal(errs.groups[0].affectedPlayers, 1);
    assert.equal(errs.groups[0].message, 'TypeError: boom');

    const alerts = await (await handle(makeRequest('/api/ops/storage-alerts?days=7', { headers: authHeader }))).json();
    assert.equal(alerts.affectedPlayers.length, 1);
    assert.equal(alerts.affectedPlayers[0].storage_health, 'volatile');
    assert.equal(alerts.events.length, 1);

    // Maintenance rollup & pruning
    const maint = await runTelemetryMaintenance(db, {
      nowMs: clock + 35 * 86_400_000,
      eventTtlDays: 30,
      maxSnapshotsPerPlayer: 1,
    });
    assert.equal(maint.ok, true);
    assert.equal(maint.prunedEvents, 6);
    assert.equal(maint.prunedSnapshots, 1);

    const detailAfter = await (await handle(makeRequest('/api/ops/players/v2%3Adev_alpha_1%3Alocal-u1', { headers: authHeader }))).json();
    assert.equal(detailAfter.snapshots.length, 1);
    assert.equal(detailAfter.snapshots[0].revision, 8);
  } finally {
    db.close();
  }
});

test('ops authentication fails closed when unconfigured and issues HttpOnly session cookie on login', async () => {
  const db = new NodeTelemetryD1(':memory:');
  const clock = Date.parse('2026-12-18T12:00:00.000Z');
  try {
    // Unconfigured -> fail closed (503)
    const unconfigured = createTelemetryHandler({ db, adminToken: '', now: () => clock });
    const me0 = await unconfigured(makeRequest('/api/ops/auth/me'));
    assert.equal(me0.status, 200);
    assert.equal((await me0.json()).configured, false);
    const blocked = await unconfigured(makeRequest('/api/ops/overview'));
    assert.equal(blocked.status, 503);

    // Configured -> rejects unauth, accepts login cookie, clears on logout
    const handle = createTelemetryHandler({ db, adminToken: 'gi-ruler-2026', now: () => clock });
    const unauth = await handle(makeRequest('/api/ops/overview'));
    assert.equal(unauth.status, 401);

    const badLogin = await handle(makeRequest('/api/ops/auth/login', {
      method: 'POST',
      body: { token: 'wrong-pass' },
    }));
    assert.equal(badLogin.status, 401);

    const goodLogin = await handle(makeRequest('/api/ops/auth/login', {
      method: 'POST',
      body: { token: 'gi-ruler-2026' },
    }));
    assert.equal(goodLogin.status, 200);
    const setCookie = goodLogin.headers.get('Set-Cookie');
    assert.match(setCookie, /gi_ops_session=/);
    assert.match(setCookie, /HttpOnly/);
    assert.match(setCookie, /SameSite=Strict/);
    assert.match(setCookie, /Secure/);

    const cookiePair = setCookie.split(';')[0];
    const okOverview = await handle(makeRequest('/api/ops/overview', {
      headers: { Cookie: cookiePair },
    }));
    assert.equal(okOverview.status, 200);

    const meAuthed = await (await handle(makeRequest('/api/ops/auth/me', {
      headers: { Cookie: cookiePair },
    }))).json();
    assert.equal(meAuthed.authenticated, true);
    assert.equal(meAuthed.method, 'cookie');

    const logout = await handle(makeRequest('/api/ops/auth/logout', { method: 'POST' }));
    assert.equal(logout.status, 200);
    assert.match(logout.headers.get('Set-Cookie'), /Max-Age=0/);
  } finally {
    db.close();
  }
});
