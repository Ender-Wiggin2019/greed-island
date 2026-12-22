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
          { type: 'page', action: 'page_view', ts: clock - 4000, data: { from: '#shop', to: '#book' } },
          { type: 'adventure', action: 'widgets/interact', ts: clock - 3000, data: {} },
          { type: 'pack', action: 'packs/relic/open', ts: clock - 2000, data: { packId: 'relic', cost: 10, freeUsed: false, altCount: 1 } },
          { type: 'pack', action: 'packs/relic/open', ts: clock - 1500, data: { packId: 'relic', cost: 10, freeUsed: true, altCount: 0 } },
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
    // session + page + noisy adventure dropped; 2 packs folded into 1 pack_batch + 1 harvest_batch = 2 rows!
    assert.equal(detail1.events.length, 2);

    // Newer revision 8 after 7 hours (> 6h snapshot throttle) + error event + second snapshot
    clock += 7 * 60 * 60_000;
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
    assert.equal(ov.kpis.packs24h, 2);
    assert.equal(ov.kpis.harvests24h, 1);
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

    // Maintenance rollup & pruning (4 kept events total: pack_batch, harvest_batch, runtime_error, storage_volatile)
    const maint = await runTelemetryMaintenance(db, {
      nowMs: clock + 35 * 86_400_000,
      eventTtlDays: 14,
      maxSnapshotsPerPlayer: 1,
    });
    assert.equal(maint.ok, true);
    assert.equal(maint.prunedEvents, 4);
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

test('daily write circuit breaker halts telemetry writes at configured dailyRowLimit to protect sibling services', async () => {
  const db = new NodeTelemetryD1(':memory:');
  const clock = Date.parse('2026-12-18T12:00:00.000Z');
  try {
    // Pre-seed daily_quota right at the configured limit (100 rows)
    await db.prepare('INSERT INTO daily_quota (day_utc, est_rows_written, updated_at) VALUES (?, ?, ?)').bind('2026-12-18', 100, clock).run();

    const handle = createTelemetryHandler({
      db,
      adminToken: 'guard-test',
      dailyRowLimit: 100,
      now: () => clock,
    });

    // Beacon silently returns 204 but writes ZERO rows to D1!
    const res = await handle(makeRequest('/api/t/beacon', {
      method: 'POST',
      headers: { Origin: ORIGIN },
      body: {
        deviceId: 'dev_blocked',
        profileId: 'local-b',
        edition: 'v2',
        sessionId: 'sess_b',
        sessionStart: true,
        save: { format: 'gi2', revision: 1, code: SAMPLE_GI2_REV1, snapshotReason: 'initial' },
        events: [{ type: 'pack', action: 'packs/relic/open', ts: clock, data: { packId: 'relic', cost: 10 } }],
      },
    }));
    assert.equal(res.status, 204);

    const playersCount = await db.prepare('SELECT COUNT(*) AS c FROM players').first();
    assert.equal(playersCount.c, 0, 'halted circuit breaker must perform ZERO D1 writes');

    const ov = await (await handle(makeRequest('/api/ops/overview?days=1', {
      headers: { Authorization: 'Bearer guard-test' },
    }))).json();
    assert.equal(ov.quota.mode, 'halted');
    assert.equal(ov.quota.estRowsWritten, 100);
  } finally {
    db.close();
  }
});

const OPS_TOKEN = 'batch-test';
const opsGet = async (handle, path) =>
  (await handle(makeRequest(path, { headers: { Authorization: `Bearer ${OPS_TOKEN}` } }))).json();
const sendEvents = (handle, events, deviceId = 'dev_batch_1') => handle(makeRequest('/api/t/beacon', {
  method: 'POST',
  headers: { Origin: ORIGIN },
  body: { deviceId, profileId: 'local-b', edition: 'v2', sessionId: 'sess_batch', events },
}));

test('oversized pack batches stay valid JSON and keep exact totals', async () => {
  const db = new NodeTelemetryD1(':memory:');
  const clock = Date.parse('2026-12-18T12:00:00.000Z');
  try {
    const handle = createTelemetryHandler({ db, adminToken: OPS_TOKEN, now: () => clock });
    const byPack = {};
    let count = 0;
    for (let i = 0; i < 90; i += 1) {
      byPack[`pack_kind_with_long_name_${i}`] = { total: i + 1, free: 1, coins: 10, altHits: 1, stereoHits: 1 };
      count += i + 1;
    }
    const batch = { count, freeCount: 90, coinsSpent: 900, altHits: 90, stereoHits: 90, byPack };
    assert.equal((await sendEvents(handle, [{ type: 'pack', action: 'pack_batch', ts: clock, data: batch }])).status, 204);

    const row = await db.prepare("SELECT payload_json FROM telemetry_events WHERE action_name = 'pack_batch'").first();
    assert.ok(row.payload_json.length <= 2_048);
    const stored = JSON.parse(row.payload_json);
    assert.equal(stored.count, count);
    assert.equal(stored.byPack.pack_kind_with_long_name_89.total, 90, 'the most opened packs keep their own entry');
    assert.ok(stored.byPack._other.total > 0, 'the rest is folded together instead of being cut off');

    const overview = await opsGet(handle, '/api/ops/overview?days=1');
    assert.equal(overview.kpis.packs24h, count);
    const funnel = await opsGet(handle, '/api/ops/analytics/funnel?days=7');
    assert.equal(funnel.packSummary.totalPacks, count);
    assert.equal(funnel.packSummary.freePacks, 90);
    assert.equal(funnel.packSummary.totalCoinsSpent, 900);
    assert.equal((await runTelemetryMaintenance(db, { nowMs: clock })).ok, true);
  } finally {
    db.close();
  }
});

test('hostile batch payloads cannot break ops reads or leak into shared objects', async () => {
  const db = new NodeTelemetryD1(':memory:');
  const clock = Date.parse('2026-12-18T12:00:00.000Z');
  try {
    const handle = createTelemetryHandler({ db, adminToken: OPS_TOKEN, now: () => clock });
    const hostile = [
      { type: 'pack', action: 'packs/x/open', ts: clock, data: { packId: '__proto__', cost: 5 } },
      { type: 'pack', action: 'packs/x/open', ts: clock, data: { packId: 'constructor', cost: 5 } },
      { type: 'pack', action: 'pack_batch', ts: clock, data: { count: 1e300, byPack: null } },
      { type: 'pack', action: 'pack_batch', ts: clock, data: { count: 'many', byPack: [1, 2] } },
      { type: 'book', action: 'harvest_batch', ts: clock, data: { count: 1e300, totalCoins: -5 } },
      { type: 'book', action: 'harvest_batch', ts: clock, data: null },
    ];
    for (let i = 0; i < 3; i += 1) await sendEvents(handle, hostile, `dev_hostile_${i}`);
    assert.equal({}.total, undefined, 'Object.prototype must stay clean');
    assert.equal(Object.total, undefined);

    // Rows written before batches were sanitised.
    await db.prepare(`
      INSERT INTO telemetry_events (player_key, session_id, edition, event_type, action_name, app_version, payload_json, client_ts, server_ts)
      VALUES ('p', 's', 'v2', 'pack', 'pack_batch', 'x', '{"count":3,"byPack":{"re', ?, ?),
             ('p', 's', 'v2', 'pack', 'pack_batch', 'x', '{"count":4,"byPack":null}', ?, ?),
             ('p', 's', 'v2', 'pack', 'pack_batch', 'x', '{"count":1e300}', ?, ?),
             ('p', 's', 'v2', 'pack', 'packs/relic/open', 'x', NULL, ?, ?)
    `).bind(clock, clock, clock, clock, clock, clock, clock, clock).run();

    const overview = await opsGet(handle, '/api/ops/overview?days=1');
    assert.ok(Number.isSafeInteger(overview.kpis.packs24h) && overview.kpis.packs24h > 0);
    assert.ok(Number.isSafeInteger(overview.kpis.harvests24h));
    const funnel = await opsGet(handle, '/api/ops/analytics/funnel?days=7');
    assert.equal(funnel.packSummary.mix.find((p) => p.packId === '__proto__')?.total, 3);
    assert.equal((await runTelemetryMaintenance(db, { nowMs: clock })).ok, true);
  } finally {
    db.close();
  }
});

test('several batches in one beacon become one row each for packs and harvests', async () => {
  const db = new NodeTelemetryD1(':memory:');
  const clock = Date.parse('2026-12-18T12:00:00.000Z');
  try {
    const handle = createTelemetryHandler({ db, adminToken: OPS_TOKEN, now: () => clock });
    await sendEvents(handle, [
      { type: 'pack', action: 'pack_batch', ts: clock - 9, data: { count: 2, freeCount: 1, coinsSpent: 10, byPack: { relic: { total: 2, free: 1, coins: 10 } } } },
      { type: 'pack', action: 'pack_batch', ts: clock, data: { count: 1, coinsSpent: 40, byPack: { adventure: { total: 1, coins: 40, altHits: 1 } } } },
      { type: 'pack', action: 'packs/relic/open', ts: clock, data: { packId: 'relic', cost: 10 } },
      { type: 'book', action: 'harvest_batch', ts: clock, data: { count: 2, totalCoins: 50, maxHarvest: 30 } },
      { type: 'book', action: 'vaults/claim', ts: clock, data: { harvestTotal: 45 } },
    ]);
    const { results } = await db.prepare('SELECT action_name, payload_json, client_ts FROM telemetry_events ORDER BY id').all();
    assert.deepEqual(results.map((r) => r.action_name), ['pack_batch', 'harvest_batch']);
    assert.equal(results[0].client_ts, clock - 9);
    const packs = JSON.parse(results[0].payload_json);
    assert.equal(packs.count, 4);
    assert.equal(packs.coinsSpent, 60);
    assert.deepEqual(packs.byPack.relic, { total: 3, free: 1, coins: 20 });
    assert.deepEqual(JSON.parse(results[1].payload_json), { count: 3, totalCoins: 95, maxHarvest: 45 });
  } finally {
    db.close();
  }
});

test('daily write count survives short-lived isolates and stops them all at the limit', async () => {
  const db = new NodeTelemetryD1(':memory:');
  const clock = Date.parse('2026-12-18T12:00:00.000Z');
  const quota = async () => (await db.prepare('SELECT est_rows_written AS n FROM daily_quota').first())?.n ?? 0;
  const rows = async () => (await db.prepare('SELECT COUNT(*) AS n FROM telemetry_events').first()).n;
  // Error events are still written in degraded mode, so only the hard limit can stop them.
  const event = [{ type: 'error', action: 'runtime_error', ts: clock, data: { message: 'x' } }];
  try {
    // Every handler below stands for a fresh isolate that dies after one beacon.
    let sent = 0;
    while (sent < 200) {
      const before = await rows();
      await sendEvents(createTelemetryHandler({ db, dailyRowLimit: 120, now: () => clock }), event);
      sent += 1;
      if ((await rows()) === before) break;
    }
    assert.equal(sent, 21, 'six rows per beacon: twenty fit into 120, the next one is refused');
    assert.equal(await quota(), 120);
  } finally {
    db.close();
  }
});

test('beacons keep working when the daily_quota migration has not been applied', async () => {
  const db = new NodeTelemetryD1(':memory:');
  const clock = Date.parse('2026-12-18T12:00:00.000Z');
  const logged = [];
  const originalError = console.error;
  console.error = (line) => logged.push(String(line));
  try {
    db.sqlite.exec('DROP TABLE daily_quota');
    const handle = createTelemetryHandler({ db, adminToken: OPS_TOKEN, dailyRowLimit: 120, now: () => clock });
    const event = [{ type: 'error', action: 'runtime_error', ts: clock, data: { message: 'x' } }];
    for (let i = 0; i < 40; i += 1) assert.equal((await sendEvents(handle, event)).status, 204);
    const { n } = await db.prepare('SELECT COUNT(*) AS n FROM telemetry_events').first();
    assert.equal(n, 20, 'the in-memory count still stops this isolate');
    assert.equal(logged.filter((l) => l.includes('telemetry_quota_table_missing')).length, 1);
    assert.equal((await opsGet(handle, '/api/ops/overview?days=1')).quota.estRowsWritten, 0);
  } finally {
    console.error = originalError;
    db.close();
  }
});
