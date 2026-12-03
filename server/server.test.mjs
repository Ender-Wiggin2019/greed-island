import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { createApp } from './index.mjs';

function cardsFixture() {
  return [
    ...Array.from({ length: 3 }, (_, index) => ({ id: `spell-${index}`, number: `S-${index}`, name: `Spell ${index}`, en: `Spell ${index}`, type: 'spell', rank: 'C', limit: '∞', limitText: '∞', description: 'spell', source: 'fixture', referenceImage: '', artBrief: '' })),
    ...Array.from({ length: 3 }, (_, index) => ({ id: `slot-${index}`, number: `R-${index}`, name: `Pocket ${index}`, en: `Pocket ${index}`, type: 'slot', rank: 'B', limit: 2, limitText: '2', description: 'slot', source: 'fixture', referenceImage: '', artBrief: '' })),
    { id: 'item-0', number: 'I-0', name: 'Item', en: 'Item', type: 'item', rank: 'A', limit: 1, description: 'item', source: 'fixture', referenceImage: '', artBrief: '' },
    { id: 'gm-0', name: 'GM only', en: 'GM only', type: 'gm', rank: 'GM', limit: '∞', description: 'private', source: 'fixture', referenceImage: '', artBrief: '' },
  ];
}

async function makeClient(options = {}) {
  const app = createApp({ dbPath: ':memory:', cards: cardsFixture(), ...options });
  await new Promise((resolve) => app.listen(0, '127.0.0.1', resolve));
  const base = `http://127.0.0.1:${app.address().port}`;
  let cookie = '';
  async function request(url, init = {}) {
    const headers = new Headers(init.headers);
    if (cookie) headers.set('Cookie', cookie);
    const response = await fetch(base + url, { ...init, headers });
    const setCookie = response.headers.get('set-cookie');
    if (setCookie) {
      if (/Max-Age=0/u.test(setCookie)) cookie = '';
      else cookie = setCookie.split(';', 1)[0];
    }
    const text = await response.text();
    let body = null;
    if (text) {
      try { body = JSON.parse(text); } catch { body = text; }
    }
    return { response, body };
  }
  async function close() {
    await new Promise((resolve) => app.close(resolve));
    app.closeDatabase();
  }
  return { app, request, close };
}

test('same-origin browser requests can create a guest without a CORS allowlist', async (t) => {
  const client = await makeClient();
  t.after(() => client.close());
  const origin = `http://127.0.0.1:${client.app.address().port}`;
  const same = await client.request('/api/auth/guest', { method: 'POST', headers: { Origin: origin } });
  assert.ok(same.response.ok);
  const foreign = await client.request('/api/auth/guest', { method: 'POST', headers: { Origin: 'https://other.example' } });
  assert.equal(foreign.response.status, 403);
});

test('catalog, pack filters, alt-art metadata, and idempotent openings', async (t) => {
  const client = await makeClient({ config: { initialCoins: 100, altArtProbability: 1 } });
  t.after(() => client.close());

  const catalog = await client.request('/api/cards');
  assert.equal(catalog.response.status, 200);
  assert.equal(catalog.body.count, 8);
  assert.equal(catalog.body.cards.find((card) => card.id === 'gm-0').type, 'gm');
  assert.equal(catalog.body.cards.find((card) => card.id === 'spell-0').limitText, '∞');

  const packs = await client.request('/api/packs');
  assert.deepEqual(packs.body.defaultOrder, ['spell', 'relic', 'adventure']);
  assert.equal(packs.body.packs.find((pack) => pack.id === 'relic').filter, 'slot');
  assert.equal(packs.body.packs.every((pack) => pack.altChance === 1), true);

  await client.request('/api/auth/guest', { method: 'POST' });
  const changed = await client.request('/api/packs/adventure/open', {
    method: 'POST', body: JSON.stringify({ expectedUserId: 'previous-guest' }),
  });
  assert.equal(changed.body.error.code, 'SESSION_CHANGED');
  const open = await client.request('/api/packs/adventure/open', { method: 'POST', headers: { 'Idempotency-Key': 'catalog-test' }, body: '{}' });
  assert.equal(open.response.status, 200);
  assert.equal(open.body.cards.length, 5);
  assert.equal(open.body.cards.every((card) => card.type !== 'gm'), true);
  assert.equal(open.body.cards.every((card) => card.variant === 'alt' && card.isAltArt), true);

  const replay = await client.request('/api/packs/adventure/open', { method: 'POST', headers: { 'Idempotency-Key': 'catalog-test' }, body: '{}' });
  assert.equal(replay.response.status, 200);
  assert.equal(replay.body.replayed, true);
  assert.equal(replay.body.openingId, open.body.openingId);
  assert.deepEqual(replay.body.cards, open.body.cards);
});

test('guest data is inherited by account registration and persistent login', async (t) => {
  const client = await makeClient({ config: { initialCoins: 100 } });
  t.after(() => client.close());
  const guest = await client.request('/api/auth/guest', { method: 'POST' });
  const guestId = guest.body.user.id;
  await client.request('/api/packs/spell/open', { method: 'POST', headers: { 'Idempotency-Key': 'inherit-test' }, body: '{}' });
  const before = await client.request('/api/history');
  assert.equal(before.body.openings.length, 1);

  const registered = await client.request('/api/auth/register', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ username: 'Alice', password: 'correct-horse' }) });
  assert.equal(registered.response.status, 200);
  assert.equal(registered.body.user.kind, 'account');
  assert.equal(registered.body.user.id, guestId);
  const after = await client.request('/api/history');
  assert.equal(after.body.openings.length, 1);
  await client.request('/api/auth/logout', { method: 'POST' });
  const loggedIn = await client.request('/api/auth/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ username: 'alice', password: 'correct-horse' }) });
  assert.equal(loggedIn.response.status, 200);
  assert.equal(loggedIn.body.user.id, guestId);
  assert.equal((await client.request('/api/history')).body.openings.length, 1);
});

test('atomic charge prevents concurrent overspending', async (t) => {
  const client = await makeClient({ config: { initialCoins: 20 }, packCosts: { spell: 20 } });
  t.after(() => client.close());
  await client.request('/api/auth/guest', { method: 'POST' });
  const results = await Promise.all(['race-a', 'race-b'].map((key) => client.request('/api/packs/spell/open', { method: 'POST', headers: { 'Idempotency-Key': key }, body: '{}' })));
  assert.deepEqual(results.map((result) => result.response.status).sort(), [200, 409]);
  assert.equal((await client.request('/api/history')).body.openings.length, 1);
});

test('coin accrual advances by whole time periods, not by coin amount', async (t) => {
  let clock = 1_000_000;
  const client = await makeClient({ now: () => clock, config: { initialCoins: 0, coinIntervalMs: 100, coinsPerInterval: 3 } });
  t.after(() => client.close());
  await client.request('/api/auth/guest', { method: 'POST' });
  clock += 350;
  const first = await client.request('/api/auth/me');
  assert.equal(first.body.coins, 9);
  assert.equal(Date.parse(first.body.lastCoinAt), 1_000_300);
  clock += 49;
  assert.equal((await client.request('/api/auth/me')).body.coins, 9);
  clock += 1;
  assert.equal((await client.request('/api/auth/me')).body.coins, 12);
});

test('server-time coins, secure cookie flags, and static client fallback', async (t) => {
  const root = mkdtempSync(path.join(tmpdir(), 'greed-island-dist-'));
  const dist = path.join(root, 'client');
  mkdirSync(dist, { recursive: true });
  writeFileSync(path.join(dist, 'index.html'), '<!doctype html><title>Greed Island</title>');
  const client = await makeClient({ distDir: dist, secureCookies: true, config: { initialCoins: 1, coinIntervalMs: 5 } });
  t.after(async () => { await client.close(); rmSync(root, { recursive: true, force: true }); });

  const page = await client.request('/');
  assert.equal(page.response.status, 200);
  assert.match(page.body, /Greed Island/);
  const guest = await client.request('/api/auth/guest', { method: 'POST' });
  assert.doesNotMatch(guest.response.headers.get('set-cookie'), /Max-Age|Expires/i);
  assert.match(guest.response.headers.get('set-cookie'), /HttpOnly/);
  assert.match(guest.response.headers.get('set-cookie'), /SameSite=Lax/);
  assert.match(guest.response.headers.get('set-cookie'), /Secure/);
  await new Promise((resolve) => setTimeout(resolve, 8));
  const state = await client.request('/api/auth/me');
  assert.ok(state.body.serverTime);
  assert.ok(state.body.coins >= 2);
  const route = await client.request('/play/room');
  assert.equal(route.response.status, 200);
});


test('expired guest saves are reclaimed while registered saves remain', async (t) => {
  let timestamp = 100_000;
  const client = await makeClient({ now: () => timestamp, config: { guestSessionTtlMs: 60_000 } });
  t.after(() => client.close());
  const persistent = await client.request('/api/auth/guest', { method: 'POST' });
  await client.request('/api/auth/register', { method: 'POST', body: JSON.stringify({ username: 'archive-user', password: 'password-825' }) });
  await client.request('/api/auth/logout', { method: 'POST' });
  const temporary = await client.request('/api/auth/guest', { method: 'POST' });
  await client.request('/api/packs/spell/open', { method: 'POST' });
  assert.equal((await client.app.db.getOpenings(temporary.body.user.id)).length, 1);
  timestamp += 60_001;
  const next = await client.request('/api/auth/guest', { method: 'POST' });
  assert.notEqual(next.body.user.id, temporary.body.user.id);
  assert.equal(await client.app.db.getUserById(temporary.body.user.id), null);
  assert.equal((await client.app.db.getOpenings(temporary.body.user.id)).length, 0);
  assert.equal((await client.app.db.getUserById(persistent.body.user.id)).is_guest, 0);
});

test('admin analytics endpoint is restricted to Ender admin account by default', async (t) => {
  const client = await makeClient({ config: { initialCoins: 100 } });
  t.after(() => client.close());

  await client.request('/api/auth/guest', { method: 'POST' });
  const guestStats = await client.request('/api/admin/stats');
  assert.equal(guestStats.response.status, 403);
  assert.equal(guestStats.body.error.code, 'ADMIN_REQUIRED');

  await client.request('/api/auth/register', { method: 'POST', body: JSON.stringify({ username: 'gon-freecss', password: 'password-123' }) });
  const normalStats = await client.request('/api/admin/stats');
  assert.equal(normalStats.response.status, 403);

  await client.request('/api/auth/logout', { method: 'POST' });
  const ender = await client.request('/api/auth/register', { method: 'POST', body: JSON.stringify({ username: 'Ender', password: 'password-123' }) });
  assert.equal(ender.response.status, 200);
  assert.equal(ender.body.user.isAdmin, true);

  await client.request('/api/packs/spell/open', { method: 'POST' });
  const adminStats = await client.request('/api/admin/stats');
  assert.equal(adminStats.response.status, 200);
  assert.equal(adminStats.body.overview.totalOpenings, 1);
  assert.equal(adminStats.body.overview.totalCardsDrawn, 5);
  assert.ok(Array.isArray(adminStats.body.packBreakdown));
  assert.ok(Array.isArray(adminStats.body.rarityDistribution));
  assert.ok(adminStats.body.players.some((p) => p.username === 'Ender' && p.isAdmin));
});
