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

function starterCardsFixture() {
  return [
    ...cardsFixture(),
    { id: '022', number: '022', name: '脱拉A梦', en: 'Toraemon', type: 'slot', rank: 'A', limit: 22, description: '腹袋猛兽', source: 'fixture', referenceImage: '', artBrief: '' },
  ];
}

function rareCardsFixture() {
  return [
    ...cardsFixture(),
    { id: 'rare-ss', number: 'R-SS', name: 'SS Pocket', type: 'slot', rank: 'SS' },
    { id: 'rare-s', number: 'R-S', name: 'S Pocket', type: 'slot', rank: 'S' },
    { id: 'rare-a', number: 'R-A', name: 'A Pocket', type: 'slot', rank: 'A' },
    { id: 'rare-gm', number: 'R-GM', name: 'GM Pocket', type: 'gm', rank: 'SS' },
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

async function openStarter(client) {
  const starter = await client.request('/api/starter/open', { method: 'POST', body: '{}' });
  assert.equal(starter.response.status, 200);
  assert.equal(starter.body.pack.id, 'starter');
  assert.equal(starter.body.cards[0].id, '022');
  return starter;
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
  const client = await makeClient({ cards: starterCardsFixture(), config: { initialCoins: 100, altArtProbability: 1 } });
  t.after(() => client.close());

  const catalog = await client.request('/api/cards');
  assert.equal(catalog.response.status, 200);
  assert.equal(catalog.body.count, 9);
  assert.equal(catalog.body.cards.find((card) => card.id === 'gm-0').type, 'gm');
  assert.equal(catalog.body.cards.find((card) => card.id === 'spell-0').limitText, '∞');

  const packs = await client.request('/api/packs');
  assert.deepEqual(packs.body.defaultOrder, ['relic', 'adventure', 'rare', 'spell']);
  assert.deepEqual(packs.body.packs.find((pack) => pack.id === 'relic'), {
    id: 'relic', name: '指定口袋包', cost: 10, cardsPerPack: 1, filter: 'slot', altChance: 1,
  });
  assert.deepEqual(packs.body.packs.find((pack) => pack.id === 'rare'), {
    id: 'rare', name: '稀有典藏包', cost: 65, cardsPerPack: 1, filter: 'rare',
    altChance: 1, cardType: 'slot', ranks: ['SS', 'S', 'A'],
  });
  assert.equal(packs.body.packs.every((pack) => pack.altChance === 1), true);

  await client.request('/api/auth/guest', { method: 'POST' });
  await openStarter(client);
  const changed = await client.request('/api/packs/adventure/open', {
    method: 'POST', body: JSON.stringify({ expectedUserId: 'previous-guest' }),
  });
  assert.equal(changed.body.error.code, 'SESSION_CHANGED');
  const open = await client.request('/api/packs/adventure/open', { method: 'POST', headers: { 'Idempotency-Key': 'catalog-test' }, body: '{}' });
  assert.equal(open.response.status, 200);
  assert.equal(open.body.cards.length, 3);
  assert.equal(open.body.cards.every((card) => card.type !== 'gm'), true);
  assert.equal(open.body.cards.every((card) => card.variant === 'alt' && card.isAltArt), true);

  const replay = await client.request('/api/packs/adventure/open', { method: 'POST', headers: { 'Idempotency-Key': 'catalog-test' }, body: '{}' });
  assert.equal(replay.response.status, 200);
  assert.equal(replay.body.replayed, true);
  assert.equal(replay.body.openingId, open.body.openingId);
  assert.deepEqual(replay.body.cards, open.body.cards);
});

test('legacy relic openings retain their old cost and card count in history and replay', async (t) => {
  const client = await makeClient({ cards: starterCardsFixture() });
  t.after(() => client.close());

  const session = await client.request('/api/auth/guest', { method: 'POST' });
  const userId = session.body.user.id;
  client.app.db.db.prepare('UPDATE users SET coins = ? WHERE id = ?').run(7, userId);
  client.app.db.db.prepare(`
    INSERT INTO pack_openings (id, user_id, pack_id, cost, cards_json, idempotency_key, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `).run(
    'legacy-relic-opening',
    userId,
    'relic',
    30,
    JSON.stringify([
      { id: '022', variant: 'normal' },
      { id: '022', variant: 'alt' },
      { id: '022', variant: 'normal' },
    ]),
    'legacy-relic-key',
    1_000,
  );

  const history = await client.request('/api/history');
  assert.equal(history.response.status, 200);
  assert.equal(history.body.openings[0].pack.cost, 30);
  assert.equal(history.body.openings[0].pack.cardsPerPack, 3);
  assert.equal(history.body.openings[0].cards.length, 3);

  const replay = await client.request('/api/packs/relic/open', {
    method: 'POST',
    headers: { 'Idempotency-Key': 'legacy-relic-key' },
    body: JSON.stringify({ count: 3 }),
  });
  assert.equal(replay.response.status, 200);
  assert.equal(replay.body.replayed, true);
  assert.equal(replay.body.pack.cost, 30);
  assert.equal(replay.body.pack.cardsPerPack, 3);
  assert.equal(replay.body.cards.length, 3);
  assert.equal(replay.body.coins, 7);

  const badCount = await client.request('/api/packs/relic/open', {
    method: 'POST',
    headers: { 'Idempotency-Key': 'legacy-relic-key' },
    body: JSON.stringify({ count: 2 }),
  });
  assert.equal(badCount.response.status, 400);
  assert.equal(badCount.body.error.code, 'FIXED_PACK_SIZE');
});

test('rare archive draws one SS/S/A specified-pocket card and preserves the normal/alt roll', async (t) => {
  let clock = 1_000_000;
  // Weighted rare pool order [022(A 35.5%), rare-ss(SS 7%), rare-s(S 22%), rare-a(A 35.5%)]:
  // 0.38 hits rare-ss, 0.999 hits rare-a.
  const randomValues = [0.5, 0.38, 0.5, 0.999, 0.01];
  const client = await makeClient({ cards: [...starterCardsFixture(), ...rareCardsFixture().filter((card) => card.id.startsWith('rare-'))], now: () => clock, random: () => randomValues.shift() ?? 0.5 });
  t.after(() => client.close());

  await client.request('/api/auth/guest', { method: 'POST' });
  await openStarter(client);
  clock += 15 * 60_000;
  const pocket = await client.request('/api/pocket/claim', { method: 'POST' });
  assert.equal(pocket.body.earnedCoins, 30);
  const normal = await client.request('/api/packs/rare/open', { method: 'POST', headers: { 'Idempotency-Key': 'rare-normal' }, body: '{}' });
  assert.equal(normal.response.status, 200);
  assert.equal(normal.body.pack.cardsPerPack, 1);
  assert.equal(normal.body.pack.cost, 65);
  assert.equal(normal.body.cards.length, 1);
  assert.equal(normal.body.cards[0].id, 'rare-ss');
  assert.equal(normal.body.cards[0].variant, 'normal');
  assert.equal(normal.body.coins, 65);

  const alt = await client.request('/api/packs/rare/open', { method: 'POST', headers: { 'Idempotency-Key': 'rare-alt' }, body: '{}' });
  assert.equal(alt.response.status, 200);
  assert.equal(alt.body.cards.length, 1);
  assert.equal(alt.body.cards[0].id, 'rare-a');
  assert.equal(alt.body.cards[0].variant, 'alt');
  assert.equal(alt.body.cards[0].type, 'slot');
  assert.equal(alt.body.coins, 0);
});

test('guest data is inherited by account registration and persistent login', async (t) => {
  const client = await makeClient({ cards: starterCardsFixture(), config: { initialCoins: 100 } });
  t.after(() => client.close());
  const guest = await client.request('/api/auth/guest', { method: 'POST' });
  const guestId = guest.body.user.id;
  await openStarter(client);
  await client.request('/api/packs/spell/open', { method: 'POST', headers: { 'Idempotency-Key': 'inherit-test' }, body: '{}' });
  const before = await client.request('/api/history');
  assert.equal(before.body.openings.length, 2);

  const registered = await client.request('/api/auth/register', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ username: 'Alice', password: 'correct-horse' }) });
  assert.equal(registered.response.status, 200);
  assert.equal(registered.body.user.kind, 'account');
  assert.equal(registered.body.user.id, guestId);
  const after = await client.request('/api/history');
  assert.equal(after.body.openings.length, 2);
  await client.request('/api/auth/logout', { method: 'POST' });
  const loggedIn = await client.request('/api/auth/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ username: 'alice', password: 'correct-horse' }) });
  assert.equal(loggedIn.response.status, 200);
  assert.equal(loggedIn.body.user.id, guestId);
  assert.equal((await client.request('/api/history')).body.openings.length, 2);
});

test('atomic charge prevents concurrent overspending', async (t) => {
  const client = await makeClient({ cards: starterCardsFixture(), packCosts: { spell: 100 } });
  t.after(() => client.close());
  await client.request('/api/auth/guest', { method: 'POST' });
  await openStarter(client);
  const results = await Promise.all(['race-a', 'race-b'].map((key) => client.request('/api/packs/spell/open', { method: 'POST', headers: { 'Idempotency-Key': key }, body: '{}' })));
  assert.deepEqual(results.map((result) => result.response.status).sort(), [200, 409]);
  const openings = (await client.request('/api/history')).body.openings;
  assert.equal(openings.filter((opening) => opening.pack.id === 'spell').length, 1);
});

test('legacy passive coin config cannot add wallet balance', async (t) => {
  let clock = 1_000_000;
  const client = await makeClient({ now: () => clock, config: { initialCoins: 123, coinIntervalMs: 100, coinsPerInterval: 3 } });
  t.after(() => client.close());
  await client.request('/api/auth/guest', { method: 'POST' });
  clock += 350;
  const first = await client.request('/api/auth/me');
  assert.equal(first.body.coins, 0);
  assert.equal(first.body.coinRate.amount, 0);
  assert.equal(Date.parse(first.body.lastCoinAt), 1_000_000);
  clock += 49;
  assert.equal((await client.request('/api/auth/me')).body.coins, 0);
  clock += 1;
  assert.equal((await client.request('/api/auth/me')).body.coins, 0);
});

test('server-time coins, secure cookie flags, and static client fallback', async (t) => {
  const root = mkdtempSync(path.join(tmpdir(), 'greed-island-dist-'));
  const dist = path.join(root, 'client');
  mkdirSync(dist, { recursive: true });
  writeFileSync(path.join(dist, 'index.html'), '<!doctype html><title>Greed Island</title>');
  const client = await makeClient({ distDir: dist, secureCookies: true, config: { initialCoins: 1, coinIntervalMs: 5, coinsPerInterval: 1 } });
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
  assert.equal(state.body.coins, 0);
  assert.equal(state.body.coinRate.amount, 0);
  const route = await client.request('/play/room');
  assert.equal(route.response.status, 200);
});

test('static assets use private validators for GET/HEAD without caching API responses', async (t) => {
  const root = mkdtempSync(path.join(tmpdir(), 'greed-island-cache-'));
  const dist = path.join(root, 'client');
  mkdirSync(path.join(dist, 'art'), { recursive: true });
  writeFileSync(path.join(dist, 'index.html'), '<!doctype html><title>Greed Island</title>');
  const asset = Buffer.from('static-artwork-fixture');
  writeFileSync(path.join(dist, 'art', 'fixture.webp'), asset);
  const client = await makeClient({ distDir: dist });
  t.after(async () => { await client.close(); rmSync(root, { recursive: true, force: true }); });

  const first = await client.request('/art/fixture.webp');
  assert.equal(first.response.status, 200);
  assert.equal(first.response.headers.get('cache-control'), 'private, max-age=3600, must-revalidate');
  assert.match(first.response.headers.get('etag'), /^W\//u);
  assert.equal(first.response.headers.get('content-length'), String(asset.byteLength));
  assert.ok(first.response.headers.get('last-modified'));

  const page = await client.request('/');
  assert.equal(page.response.headers.get('cache-control'), 'private, max-age=60, must-revalidate');

  const etag = first.response.headers.get('etag');
  const revalidated = await client.request('/art/fixture.webp', { headers: { 'If-None-Match': etag } });
  assert.equal(revalidated.response.status, 304);
  assert.equal(revalidated.body, null);
  assert.equal(revalidated.response.headers.get('content-length'), null);

  const head = await client.request('/art/fixture.webp', { method: 'HEAD' });
  assert.equal(head.response.status, 200);
  assert.equal(head.body, null);
  assert.equal(head.response.headers.get('content-length'), String(asset.byteLength));

  const since = await client.request('/art/fixture.webp', {
    headers: { 'If-Modified-Since': first.response.headers.get('last-modified') },
  });
  assert.equal(since.response.status, 304);

  const api = await client.request('/api/health');
  assert.equal(api.response.status, 200);
  assert.equal(api.response.headers.get('cache-control'), 'no-store');
  assert.equal(api.response.headers.get('etag'), null);
});


test('expired guest saves are reclaimed while registered saves remain', async (t) => {
  let timestamp = 100_000;
  const client = await makeClient({ cards: starterCardsFixture(), now: () => timestamp, config: { guestSessionTtlMs: 60_000 } });
  t.after(() => client.close());
  const persistent = await client.request('/api/auth/guest', { method: 'POST' });
  await client.request('/api/auth/register', { method: 'POST', body: JSON.stringify({ username: 'archive-user', password: 'password-825' }) });
  await client.request('/api/auth/logout', { method: 'POST' });
  const temporary = await client.request('/api/auth/guest', { method: 'POST' });
  await openStarter(client);
  await client.request('/api/packs/spell/open', { method: 'POST' });
  assert.equal((await client.app.db.getOpenings(temporary.body.user.id)).length, 2);
  timestamp += 60_001;
  const next = await client.request('/api/auth/guest', { method: 'POST' });
  assert.notEqual(next.body.user.id, temporary.body.user.id);
  assert.equal(await client.app.db.getUserById(temporary.body.user.id), null);
  assert.equal((await client.app.db.getOpenings(temporary.body.user.id)).length, 0);
  assert.equal((await client.app.db.getUserById(persistent.body.user.id)).is_guest, 0);
});

test('admin analytics endpoint is restricted to Ender admin account by default', async (t) => {
  const client = await makeClient({ cards: starterCardsFixture(), config: { initialCoins: 100 } });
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

  await openStarter(client);
  await client.request('/api/packs/spell/open', { method: 'POST' });
  const adminStats = await client.request('/api/admin/stats');
  assert.equal(adminStats.response.status, 200);
  assert.equal(adminStats.body.overview.totalOpenings, 2);
  assert.equal(adminStats.body.overview.totalCardsDrawn, 4);
  assert.ok(Array.isArray(adminStats.body.packBreakdown));
  assert.ok(Array.isArray(adminStats.body.rarityDistribution));
  assert.ok(adminStats.body.players.some((p) => p.username === 'Ender' && p.isAdmin));
});

test('starter pack guarantees A-22 Toraemon with random alt roll and 5m/10c/3-cap belly pocket claim', async (t) => {
  let clock = 10_000_000;
  const cards = starterCardsFixture();
  const client = await makeClient({
    cards,
    now: () => clock,
    random: () => 0.01, // < 0.04 => alt full-art roll!
    config: { initialCoins: 999 },
  });
  t.after(() => client.close());

  const guest = await client.request('/api/auth/guest', { method: 'POST' });
  assert.equal(guest.body.starterClaimed, false);
  assert.equal(guest.body.pocket.unlocked, false);

  // Cannot claim before owning A-22
  const locked = await client.request('/api/pocket/claim', { method: 'POST' });
  assert.equal(locked.response.status, 409);
  assert.equal(locked.body.error.code, 'POCKET_LOCKED');

  // Open free starter pack -> guaranteed 022 Toraemon (rolled alt here!)
  const starter = await client.request('/api/starter/open', { method: 'POST', body: '{}' });
  assert.equal(starter.response.status, 200);
  assert.equal(starter.body.pack.id, 'starter');
  assert.equal(starter.body.pack.cost, 0);
  assert.equal(starter.body.cards.length, 1);
  assert.equal(starter.body.cards[0].id, '022');
  assert.equal(starter.body.cards[0].variant, 'alt');
  assert.equal(starter.body.coins, 100);
  assert.equal(starter.body.welcomeReward, 100);
  assert.equal(starter.body.starterClaimed, true);
  assert.equal(starter.body.pocket.unlocked, true);
  assert.equal(starter.body.pocket.charges, 0);
  assert.equal(starter.body.pocket.claimableCoins, 0);
  assert.equal(starter.body.pocket.nextInMs, 5 * 60_000);

  // Calling starter/open again replays instead of granting a second free card
  const starterReplay = await client.request('/api/starter/open', { method: 'POST', body: '{}' });
  assert.equal(starterReplay.body.replayed, true);
  assert.equal(starterReplay.body.openingId, starter.body.openingId);
  assert.equal(starterReplay.body.welcomeReward, 100);
  assert.equal(starterReplay.body.coins, 100);

  // The pocket starts empty; claiming immediately does not add coins.
  const firstClaim = await client.request('/api/pocket/claim', { method: 'POST' });
  assert.equal(firstClaim.response.status, 200);
  assert.equal(firstClaim.body.claimed, false);
  assert.equal(firstClaim.body.earnedCoins, 0);
  assert.equal(firstClaim.body.coins, 100);
  assert.equal(firstClaim.body.pocket.charges, 0);

  // Advance 7 minutes (1 full 5m cycle + 2m partial progress) -> claim preserves 2m progress!
  clock += 7 * 60_000;
  const midClaim = await client.request('/api/pocket/claim', { method: 'POST' });
  assert.equal(midClaim.body.claimed, true);
  assert.equal(midClaim.body.claimedCharges, 1);
  assert.equal(midClaim.body.earnedCoins, 10);
  assert.equal(midClaim.body.coins, 110);
  assert.equal(midClaim.body.pocket.nextInMs, 3 * 60_000);

  // Advance 3 hours -> strictly capped at 3 charges (30 coins max!)
  clock += 180 * 60_000;
  const cappedState = await client.request('/api/auth/me');
  assert.equal(cappedState.body.coins, 110); // no silent uncapped auto-accrual!
  assert.equal(cappedState.body.pocket.charges, 3);
  assert.equal(cappedState.body.pocket.claimableCoins, 30);
  assert.equal(cappedState.body.pocket.isFull, true);

  const capClaim = await client.request('/api/pocket/claim', { method: 'POST' });
  assert.equal(capClaim.body.claimed, true);
  assert.equal(capClaim.body.claimedCharges, 3);
  assert.equal(capClaim.body.earnedCoins, 30);
  assert.equal(capClaim.body.coins, 140);
  assert.equal(capClaim.body.pocket.charges, 0);
  assert.equal(capClaim.body.pocket.nextInMs, 5 * 60_000);
});

test('starter opening is one-time under concurrent retries and credits the winner once', async (t) => {
  let clock = 20_000_000;
  const client = await makeClient({ cards: starterCardsFixture(), now: () => clock, random: () => 0.5 });
  t.after(() => client.close());

  const guest = await client.request('/api/auth/guest', { method: 'POST' });
  assert.equal(guest.body.coins, 0);

  const responses = await Promise.all([
    client.request('/api/starter/open', { method: 'POST', headers: { 'Idempotency-Key': 'starter-race' }, body: '{}' }),
    client.request('/api/starter/open', { method: 'POST', headers: { 'Idempotency-Key': 'starter-race' }, body: '{}' }),
  ]);
  assert.deepEqual(responses.map((result) => result.response.status), [200, 200]);
  assert.equal(new Set(responses.map((result) => result.body.openingId)).size, 1);
  assert.deepEqual(new Set(responses.map((result) => result.body.coins)), new Set([100]));
  assert.deepEqual(new Set(responses.map((result) => result.body.welcomeReward)), new Set([100]));
  assert.equal(responses.filter((result) => result.body.replayed).length, 1);
  assert.equal((await client.request('/api/history')).body.openings.length, 1);
});

test('legacy account balance is preserved and legacy starter opening has no welcome reward', async (t) => {
  const client = await makeClient({ cards: starterCardsFixture() });
  t.after(() => client.close());

  const registered = await client.request('/api/auth/register', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username: 'legacy-account', password: 'correct-horse' }),
  });
  assert.equal(registered.response.status, 200);
  const userId = registered.body.user.id;
  client.app.db.db.prepare('UPDATE users SET coins = ?, economy_version = 0 WHERE id = ?').run(37, userId);

  const before = await client.request('/api/auth/me');
  assert.equal(before.body.coins, 37);
  const starter = await client.request('/api/starter/open', { method: 'POST', body: '{}' });
  assert.equal(starter.response.status, 200);
  assert.equal(starter.body.welcomeReward, 0);
  assert.equal(starter.body.coins, 37);
  assert.equal(starter.body.pocket.charges, 0);
});

test('server gates Risky Dice behind owning 025 and enforces 5-charge cooldown once unlocked', async (t) => {
  let clock = 5_000_000;
  const client = await makeClient({
    cards: [
      { id: '022', number: '022', name: '脱拉A梦', type: 'slot', rank: 'A', limit: 22 },
      { id: '025', number: '025', name: '风险骰子', type: 'slot', rank: 'B', limit: 30 },
    ],
    now: () => clock,
    random: () => 0.5,
  });
  t.after(() => client.close());

  const guest = await client.request('/api/auth/guest', { method: 'POST' });
  assert.equal(guest.body.dice.unlocked, false);
  assert.equal(guest.body.dice.charges, 0);

  // Rolling before owning 025 is rejected with 409 DICE_LOCKED
  const locked = await client.request('/api/luck/event', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ event: 'risk_dice' }),
  });
  assert.equal(locked.response.status, 409);
  assert.equal(locked.body.error.code, 'DICE_LOCKED');

  // Open starter (100 coins) then open relic pack -> pulls 025 and unlocks Risky Dice!
  await client.request('/api/starter/open', { method: 'POST', body: '{}' });
  const packOpen = await client.request('/api/packs/relic/open', { method: 'POST', body: '{}' });
  assert.equal(packOpen.response.status, 200);
  assert.equal(packOpen.body.cards[0].id, '025');

  const unlockedMe = await client.request('/api/auth/me');
  assert.equal(unlockedMe.body.dice.unlocked, true);
  assert.equal(unlockedMe.body.dice.charges, 5);
  assert.equal(unlockedMe.body.dice.maxCharges, 5);
  const startCoins = unlockedMe.body.coins;
  const startLuck = unlockedMe.body.luck;

  // Spend all 5 charges (each Lucky roll gives +18 luck and +3 coins while luck < 100)
  for (let i = 0; i < 5; i += 1) {
    const roll = await client.request('/api/luck/event', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ event: 'risk_dice' }),
    });
    assert.equal(roll.response.status, 200);
    assert.equal(roll.body.isLucky, true);
    assert.equal(roll.body.dice.charges, 4 - i);
  }

  // 6th immediate roll rejected with 409 DICE_COOLDOWN
  const blocked = await client.request('/api/luck/event', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ event: 'risk_dice' }),
  });
  assert.equal(blocked.response.status, 409);
  assert.equal(blocked.body.error.code, 'DICE_COOLDOWN');
  assert.equal(blocked.body.error.details.dice.charges, 0);

  // Advance 2 minutes -> 1 charge recovered and rolling succeeds again
  clock += 2 * 60_000;
  const me = await client.request('/api/auth/me');
  assert.equal(me.body.luck, Math.min(100, startLuck + 90));
  assert.equal(me.body.coins, startCoins + 15);
  assert.equal(me.body.dice.charges, 1);

  const recovered = await client.request('/api/luck/event', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ event: 'risk_dice' }),
  });
  assert.equal(recovered.response.status, 200);
  assert.equal(recovered.body.dice.charges, 0);
});

test('existing online accounts with 10/20 cumulative paid packs receive sequential milestone packs without duplicates', async (t) => {
  let clock = 8_000_000;
  const client = await makeClient({
    cards: [
      { id: '022', number: '022', name: '脱拉A梦', type: 'slot', rank: 'A', limit: 22 },
      { id: '013', number: '013', name: '幸运存折', type: 'slot', rank: 'A', limit: 20 },
      { id: '025', number: '025', name: '风险骰子', type: 'slot', rank: 'B', limit: 30 },
      { id: '1001', number: '1001', name: '偷窥', type: 'spell', rank: 'G', limit: 200 },
    ],
    config: { initialCoins: 1000 },
    now: () => clock,
    random: () => 0.5,
  });
  t.after(() => client.close());

  // Register a legacy-style online account, open starter, then record 9 paid spell packs -> NOT eligible yet!
  const reg = await client.request('/api/auth/register', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username: 'veteran_hunter', password: 'password1234' }),
  });
  assert.equal(reg.response.status, 200);
  const userId = reg.body.user.id;
  await openStarter(client);
  client.app.db.db.prepare('UPDATE users SET coins = ? WHERE id = ?').run(1000, userId);

  // Open 9 spell packs (no 013 or 025 in spell pool)
  for (let i = 0; i < 9; i += 1) {
    const r = await client.request('/api/packs/spell/open', { method: 'POST', body: '{}' });
    assert.equal(r.response.status, 200);
  }

  const at9 = await client.request('/api/auth/me');
  assert.equal(at9.body.paidPacksCount, 9);
  assert.deepEqual(at9.body.pendingMilestones, []);
  const earlyAttempt = await client.request('/api/milestones/milestone-passbook/open', { method: 'POST', body: '{}' });
  assert.equal(earlyAttempt.response.status, 409);
  assert.equal(earlyAttempt.body.error.code, 'MILESTONE_NOT_ELIGIBLE');

  // Open 11 more spell packs -> cumulative 20 paid packs without 013 or 025!
  for (let i = 0; i < 11; i += 1) {
    const r = await client.request('/api/packs/spell/open', { method: 'POST', body: '{}' });
    assert.equal(r.response.status, 200);
  }

  // Logout & re-login as this existing online account -> sees ONLY milestone-passbook first (strict 013 -> 025 order!)
  const logout = await client.request('/api/auth/logout', { method: 'POST' });
  assert.equal(logout.response.status, 200);
  const login = await client.request('/api/auth/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username: 'veteran_hunter', password: 'password1234' }),
  });
  assert.equal(login.response.status, 200);
  assert.equal(login.body.paidPacksCount, 20);
  assert.deepEqual(login.body.pendingMilestones, ['milestone-passbook']);

  // Cannot skip ahead to milestone-dice before claiming milestone-passbook
  const skipDice = await client.request('/api/milestones/milestone-dice/open', { method: 'POST', body: '{}' });
  assert.equal(skipDice.response.status, 409);
  assert.equal(skipDice.body.error.code, 'MILESTONE_NOT_ELIGIBLE');

  // Claim 10-pack milestone -> awards 013 Luck Passbook and queues 20-pack milestone-dice next!
  const claimPassbook = await client.request('/api/milestones/milestone-passbook/open', { method: 'POST', body: '{}' });
  assert.equal(claimPassbook.response.status, 200);
  assert.equal(claimPassbook.body.cards[0].id, '013');
  assert.equal(claimPassbook.body.paidPacksCount, 20);
  assert.deepEqual(claimPassbook.body.pendingMilestones, ['milestone-dice']);

  // Replaying milestone-passbook never grants a second copy
  const replayPassbook = await client.request('/api/milestones/milestone-passbook/open', { method: 'POST', body: '{}' });
  assert.equal(replayPassbook.response.status, 200);
  assert.equal(replayPassbook.body.replayed, true);
  assert.equal(replayPassbook.body.openingId, claimPassbook.body.openingId);

  // Claim 20-pack milestone -> awards 025 Risky Dice, unlocks dice, clears pendingMilestones!
  const claimDice = await client.request('/api/milestones/milestone-dice/open', { method: 'POST', body: '{}' });
  assert.equal(claimDice.response.status, 200);
  assert.equal(claimDice.body.cards[0].id, '025');
  assert.equal(claimDice.body.dice.unlocked, true);
  assert.equal(claimDice.body.dice.charges, 5);
  assert.equal(claimDice.body.paidPacksCount, 20);
  assert.deepEqual(claimDice.body.pendingMilestones, []);

  // Verify exactly 1 copy of 013 and 1 copy of 025 in collection
  const col = await client.request('/api/collection');
  const copies013 = col.body.cards.filter((c) => c.cardId === '013').reduce((s, c) => s + c.copies, 0);
  const copies025 = col.body.cards.filter((c) => c.cardId === '025').reduce((s, c) => s + c.copies, 0);
  assert.equal(copies013, 1);
  assert.equal(copies025, 1);
});
