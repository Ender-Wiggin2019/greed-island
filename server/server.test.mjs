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
  assert.deepEqual(packs.body.defaultOrder, ['relic', 'adventure', 'wilds', 'dorias', 'rare', 'spell']);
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

test('rare archive unlocks after progression and draws one SS/S/A specified-pocket card', async (t) => {
  let clock = 1_000_000;
  // Deterministic stream: unlock rare via 110 key card, then draw SS normal & A alt
  const client = await makeClient({
    cards: [
      ...starterCardsFixture(),
      ...rareCardsFixture().filter((card) => card.id.startsWith('rare-')),
      { id: '110', number: '110', name: '支配者的邀请', type: 'item', rank: 'SS' },
    ],
    now: () => clock,
    random: () => 0.5,
  });
  t.after(() => client.close());

  const guest = await client.request('/api/auth/guest', { method: 'POST' });
  await openStarter(client);
  // Initially rare is locked until key card or milestone
  const lockedRare = await client.request('/api/packs/rare/open', { method: 'POST', body: '{}' });
  assert.equal(lockedRare.response.status, 409);
  assert.equal(lockedRare.body.error.code, 'PACK_LOCKED');

  // Grant 110 key card to unlock rare archive and top up coins cleanly
  client.app.db.db.prepare('INSERT INTO card_collection (user_id, card_id, variant, copies, created_at, updated_at) VALUES (?, ?, ?, 1, ?, ?)')
    .run(guest.body.user.id, '110', 'normal', clock, clock);
  client.app.db.db.prepare('UPDATE users SET coins = 200 WHERE id = ?').run(guest.body.user.id);
  // Empty deck so zero Book! discount/coin settlement skews exact cost check
  await client.request('/api/book/deck', { method: 'POST', body: JSON.stringify({ deck: [] }) });

  const openRare = await client.request('/api/packs/rare/open', { method: 'POST', headers: { 'Idempotency-Key': 'rare-normal' }, body: '{}' });
  assert.equal(openRare.response.status, 200);
  assert.equal(openRare.body.pack.cardsPerPack, 1);
  assert.equal(openRare.body.pack.cost, 65);
  assert.equal(openRare.body.cards.length, 1);
  assert.equal(openRare.body.cards[0].type, 'slot');
  assert.ok(['SS', 'S', 'A'].includes(openRare.body.cards[0].rank));
  assert.equal(openRare.body.coins, 135);
});

test('guest data is inherited by account registration and persistent login', async (t) => {
  const client = await makeClient({ cards: starterCardsFixture(), config: { initialCoins: 100 } });
  t.after(() => client.close());
  const guest = await client.request('/api/auth/guest', { method: 'POST' });
  const guestId = guest.body.user.id;
  await openStarter(client);
  await client.request('/api/packs/adventure/open', { method: 'POST', headers: { 'Idempotency-Key': 'inherit-test' }, body: '{}' });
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
  const client = await makeClient({ cards: starterCardsFixture(), packCosts: { adventure: 100 } });
  t.after(() => client.close());
  await client.request('/api/auth/guest', { method: 'POST' });
  await openStarter(client);
  // Clear deck so no discount reduces pack price below 100
  await client.request('/api/book/deck', { method: 'POST', body: JSON.stringify({ deck: [] }) });
  const results = await Promise.all(['race-a', 'race-b'].map((key) => client.request('/api/packs/adventure/open', { method: 'POST', headers: { 'Idempotency-Key': key }, body: '{}' })));
  assert.deepEqual(results.map((result) => result.response.status).sort(), [200, 409]);
  const openings = (await client.request('/api/history')).body.openings;
  assert.equal(openings.filter((opening) => opening.pack.id === 'adventure').length, 1);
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
  assert.match(guest.response.headers.get('set-cookie'), /Max-Age=31536000/);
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
  await client.request('/api/packs/adventure/open', { method: 'POST' });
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
  await client.request('/api/packs/adventure/open', { method: 'POST' });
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

test('server gates Risky Dice behind placing 025 in Book! and enforces 5-charge cooldown once equipped', async (t) => {
  let clock = 5_000_000;
  const client = await makeClient({
    cards: [
      { id: '022', number: '022', name: '脱拉A梦', type: 'slot', rank: 'A', limit: 22 },
      { id: '013', number: '013', name: '幸运存折', type: 'slot', rank: 'A', limit: 20 },
      { id: '025', number: '025', name: '风险骰子', type: 'slot', rank: 'B', limit: 30 },
    ],
    now: () => clock,
    random: () => 0.5,
  });
  t.after(() => client.close());

  const guest = await client.request('/api/auth/guest', { method: 'POST' });
  assert.equal(guest.body.dice.unlocked, false);
  assert.equal(guest.body.dice.charges, 0);

  // Rolling before equipping 025 is rejected with 409 DICE_LOCKED
  const locked = await client.request('/api/luck/event', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ event: 'risk_dice' }),
  });
  assert.equal(locked.response.status, 409);
  assert.equal(locked.body.error.code, 'DICE_LOCKED');

  // Grant 013 + 025 in collection (NOT yet placed in Book! -> still locked!)
  await client.request('/api/starter/open', { method: 'POST', body: '{}' });
  client.app.db.db.prepare('INSERT INTO card_collection (user_id, card_id, variant, copies, created_at, updated_at) VALUES (?, ?, ?, 1, ?, ?)')
    .run(guest.body.user.id, '013', 'normal', clock, clock);
  client.app.db.db.prepare('INSERT INTO card_collection (user_id, card_id, variant, copies, created_at, updated_at) VALUES (?, ?, ?, 1, ?, ?)')
    .run(guest.body.user.id, '025', 'normal', clock, clock);
  const ownedButBenched = await client.request('/api/auth/me');
  assert.equal(ownedButBenched.body.dice.unlocked, false);

  // Place 013 + 025 into Book! -> activates BOTH Luck Passbook and Risky Dice!
  const equipped = await client.request('/api/book/deck', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ deck: ['013', '025'] }),
  });
  assert.equal(equipped.response.status, 200);
  assert.equal(equipped.body.dice.unlocked, true);
  assert.equal(equipped.body.dice.charges, 5);
  assert.equal(equipped.body.dice.maxCharges, 5);
  const startCoins = equipped.body.coins;
  const startLuck = equipped.body.luck;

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
  assert.equal(recovered.body.luck, 100);

  clock += 2 * 60_000;
  const atCap = await client.request('/api/luck/event', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ event: 'risk_dice' }),
  });
  assert.equal(atCap.response.status, 200);
  assert.equal(atCap.body.luckDelta, 0);
  assert.equal(atCap.body.luck, 100);
  assert.equal(atCap.body.coinBonus, 3);
  assert.equal((await client.request('/api/auth/me')).body.coins, recovered.body.coins + 3);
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
    packCosts: { relic: 1, spell: 1 },
    config: { initialCoins: 1000 },
    now: () => clock,
    random: () => 0.5,
  });
  t.after(() => client.close());

  const reg = await client.request('/api/auth/register', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username: 'veteran_hunter', password: 'password1234' }),
  });
  assert.equal(reg.response.status, 200);
  const userId = reg.body.user.id;
  await openStarter(client);
  client.app.db.db.prepare('UPDATE users SET coins = ? WHERE id = ?').run(1000, userId);

  // Unlock spell pack via 4 cheap relic/adventure packs first? No, record 4 paid spell-unlocking packs directly, or unlock spell via 4 paid packs (Wait: let's insert 4 dummy history rows for spell pack or unlock spell cleanly with 1001? Even cleaner: seed 9 spell openings in DB or open spell after unlocking via book_json!)
  // Open 9 spell packs (unlock spell via 096 or paid packs)
  const bookSeed = JSON.stringify({ bookVersion: 2, deck: ['022'], cardAffixes: {}, freePacks: {}, unlockedPacks: ['relic', 'adventure', 'spell'] });
  client.app.db.db.prepare('UPDATE users SET book_json = ? WHERE id = ?').run(bookSeed, userId);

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

  for (let i = 0; i < 11; i += 1) {
    const r = await client.request('/api/packs/spell/open', { method: 'POST', body: '{}' });
    assert.equal(r.response.status, 200);
  }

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

  const skipDice = await client.request('/api/milestones/milestone-dice/open', { method: 'POST', body: '{}' });
  assert.equal(skipDice.response.status, 409);
  assert.equal(skipDice.body.error.code, 'MILESTONE_NOT_ELIGIBLE');

  const claimPassbook = await client.request('/api/milestones/milestone-passbook/open', { method: 'POST', body: '{}' });
  assert.equal(claimPassbook.response.status, 200);
  assert.equal(claimPassbook.body.cards[0].id, '013');
  assert.equal(claimPassbook.body.paidPacksCount, 20);
  assert.deepEqual(claimPassbook.body.pendingMilestones, ['milestone-dice']);

  const replayPassbook = await client.request('/api/milestones/milestone-passbook/open', { method: 'POST', body: '{}' });
  assert.equal(replayPassbook.response.status, 200);
  assert.equal(replayPassbook.body.replayed, true);
  assert.equal(replayPassbook.body.openingId, claimPassbook.body.openingId);

  const claimDice = await client.request('/api/milestones/milestone-dice/open', { method: 'POST', body: '{}' });
  assert.equal(claimDice.response.status, 200);
  assert.equal(claimDice.body.cards[0].id, '025');
  assert.deepEqual(claimDice.body.pendingMilestones, []);

  // Equip 025 into Book! -> unlocks Risky Dice 5/5!
  const afterEquip = await client.request('/api/book/deck', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ deck: ['022', '013', '025'] }),
  });
  assert.equal(afterEquip.body.dice.unlocked, true);
  assert.equal(afterEquip.body.dice.charges, 5);

  const col = await client.request('/api/collection');
  const copies013 = col.body.cards.filter((c) => c.cardId === '013').reduce((s, c) => s + c.copies, 0);
  const copies025 = col.body.cards.filter((c) => c.cardId === '025').reduce((s, c) => s + c.copies, 0);
  assert.equal(copies013, 1);
  assert.equal(copies025, 1);
});

test('admin-only single-use activation codes credit exact tier coins onto the current save without wiping it', async (t) => {
  const client = await makeClient({ cards: starterCardsFixture() });
  t.after(() => client.close());

  // Non-admin user cannot list or issue recovery codes
  await client.request('/api/auth/register', {
    method: 'POST',
    body: JSON.stringify({ username: 'normal_player', password: 'password1234' }),
  });
  await openStarter(client);
  const denyList = await client.request('/api/admin/recovery-codes');
  assert.equal(denyList.response.status, 403);
  const denyIssue = await client.request('/api/admin/recovery-codes', {
    method: 'POST',
    body: JSON.stringify({ coins: 300, count: 1 }),
  });
  assert.equal(denyIssue.response.status, 403);
  await client.request('/api/auth/logout', { method: 'POST' });

  // Admin Ender registers and issues 2 codes (300 J and 500 J)
  await client.request('/api/auth/register', {
    method: 'POST',
    body: JSON.stringify({ username: 'Ender', password: 'admin-password123' }),
  });
  const issued300 = await client.request('/api/admin/recovery-codes', {
    method: 'POST',
    body: JSON.stringify({ coins: 300, count: 2, note: '失档补偿测试' }),
  });
  assert.equal(issued300.response.status, 201);
  assert.equal(issued300.body.issued.length, 2);
  const [codeA, codeB] = issued300.body.issued;
  assert.match(codeA.code, /^GIR-[2-9A-HJ-NP-Z]{4}-[2-9A-HJ-NP-Z]{4}-[2-9A-HJ-NP-Z]{4}$/);

  // Listing hides plaintext codes completely (only masked hints)
  const listed = await client.request('/api/admin/recovery-codes');
  assert.equal(listed.response.status, 200);
  const serializedList = JSON.stringify(listed.body);
  assert.equal(serializedList.includes(codeA.code), false);
  assert.equal(serializedList.includes(codeB.code), false);
  assert.equal(listed.body.codes.length, 2);

  // Admin can revoke unused codeB
  const hashB = listed.body.codes.find((c) => c.codeHint === codeB.codeHint).codeHash;
  const revoked = await client.request('/api/admin/recovery-codes/revoke', {
    method: 'POST',
    body: JSON.stringify({ codeHash: hashB }),
  });
  assert.equal(revoked.body.revoked, true);
  const previewRevoked = await client.request('/api/recovery/preview', {
    method: 'POST',
    body: JSON.stringify({ code: codeB.code }),
  });
  assert.equal(previewRevoked.response.status, 404);

  // Switch back to normal_player (currently has 022 + 100 coins)
  await client.request('/api/auth/logout', { method: 'POST' });
  await client.request('/api/auth/login', {
    method: 'POST',
    body: JSON.stringify({ username: 'normal_player', password: 'password1234' }),
  });

  // Preview succeeds without consuming
  const prev = await client.request('/api/recovery/preview', {
    method: 'POST',
    body: JSON.stringify({ code: codeA.code.toLowerCase() }),
  });
  assert.equal(prev.response.status, 200);
  assert.equal(prev.body.valid, true);
  assert.equal(prev.body.coins, 300);

  // Redeem requires explicit confirmation
  const noConfirm = await client.request('/api/recovery/redeem', {
    method: 'POST',
    body: JSON.stringify({ code: codeA.code }),
  });
  assert.equal(noConfirm.response.status, 400);
  assert.equal(noConfirm.body.error.code, 'RECOVERY_CONFIRM_REQUIRED');

  const before = (await client.request('/api/auth/me')).body;
  const cardsBefore = (await client.request('/api/collection')).body.count;
  assert.ok(cardsBefore > 0);

  // Confirmed redemption ADDS 300 coins and keeps cards / starter state
  const redeemed = await client.request('/api/recovery/redeem', {
    method: 'POST',
    body: JSON.stringify({ code: codeA.code, confirmCredit: true }),
  });
  assert.equal(redeemed.response.status, 200);
  assert.equal(redeemed.body.redeemed, true);
  assert.equal(redeemed.body.session.coins, before.coins + 300);
  assert.equal(redeemed.body.session.starterClaimed, true);
  assert.equal((await client.request('/api/collection')).body.count, cardsBefore);

  // Reusing codeA is rejected globally (old clients' confirmOverwrite flag still accepted)
  const reuse = await client.request('/api/recovery/redeem', {
    method: 'POST',
    body: JSON.stringify({ code: codeA.code, confirmOverwrite: true }),
  });
  assert.equal(reuse.response.status, 409);
  assert.equal(reuse.body.error.code, 'RECOVERY_CODE_USED');
});

test('verified local memory card can be imported directly into cloud account and rejects tampering', async (t) => {
  const { buildMemoryCodeFromServerSnapshot } = await import('../src/storage/save-archive.js');
  const client = await makeClient({ cards: starterCardsFixture() });
  t.after(() => client.close());

  await client.request('/api/auth/guest', { method: 'POST' });

  // Reject tampered memory code
  const bad = await client.request('/api/save/import-cloud', {
    method: 'POST',
    body: JSON.stringify({ payload: 'GI1-TAMPERED-CODE-INVALID' }),
  });
  assert.equal(bad.response.status, 400);
  assert.equal(bad.body.error.code, 'INVALID_SAVE');

  // First-edition (v1) saves are never copied into the Book! edition
  const { encodeMemoryCode } = await import('../src/storage/memory-code.js');
  const v1Code = encodeMemoryCode({ coins: 90, starterClaimed: true, collection: { '022|normal': 1, '002|alt': 1 } });
  const refused = await client.request('/api/save/import-cloud', {
    method: 'POST',
    body: JSON.stringify({ payload: v1Code }),
  });
  assert.equal(refused.response.status, 400);
  assert.equal(refused.body.error.code, 'LEGACY_EDITION_SAVE');

  // Import valid sealed memory code with coins + cards
  const validCode = buildMemoryCodeFromServerSnapshot({
    session: { authenticated: true, coins: 245, luck: 35, starterClaimed: true, user: { id: 'legacy-1', username: 'legacy-hunter' } },
    collection: [
      { cardId: '022', variant: 'normal', copies: 2 },
      { cardId: '002', variant: 'alt', copies: 1 },
    ],
  });
  const ok = await client.request('/api/save/import-cloud', {
    method: 'POST',
    body: JSON.stringify({ payload: validCode }),
  });
  assert.equal(ok.response.status, 200);
  assert.equal(ok.body.imported, true);
  assert.equal(ok.body.session.coins, 245);
  assert.equal(ok.body.session.luck, 35);
  assert.equal(ok.body.session.starterClaimed, true);
  // A Book!-edition code gets a settled Book! state: no beta grant, so
  // exporting and re-importing can never mint coins.
  assert.equal(ok.body.session.book?.betaMigration ?? null, null);
  const again = await client.request('/api/save/import-cloud', {
    method: 'POST',
    body: JSON.stringify({ payload: validCode }),
  });
  assert.equal(again.body.session.coins, 245);
});

test('joining v2 converts first-edition progress into a one-time coin grant (per account and per v1 save)', async (t) => {
  const { encodeMemoryCode } = await import('../src/storage/memory-code.js');
  const { computeLegacyJoinGrant } = await import('../src/storage/legacy-bridge.js');
  const client = await makeClient({ cards: starterCardsFixture() });
  t.after(() => client.close());
  await client.request('/api/auth/guest', { method: 'POST' });
  const startCoins = (await client.request('/api/auth/me')).body.coins;

  const status0 = await client.request('/api/legacy/status');
  assert.equal(status0.body.joined, false);

  const v1Code = encodeMemoryCode({ coins: 40, starterClaimed: true, collection: { '022|normal': 2, '002|alt': 1, '003|normal': 1 } });
  const expected = computeLegacyJoinGrant({ uniqueCards: 3, altCards: 1 }).total;
  assert.equal(expected, 60 + 3 * 4 + 15);

  // A Book!-edition save cannot be used as a v1 source
  const { buildMemoryCodeFromServerSnapshot } = await import('../src/storage/save-archive.js');
  const v2Code = buildMemoryCodeFromServerSnapshot({ session: { user: { id: 'x' }, coins: 1 }, collection: [{ cardId: '022', variant: 'normal', copies: 1 }] });
  const notLegacy = await client.request('/api/legacy/join', { method: 'POST', body: JSON.stringify({ payload: v2Code }) });
  assert.equal(notLegacy.response.status, 400);
  assert.equal(notLegacy.body.error.code, 'NOT_LEGACY_SAVE');

  const joined = await client.request('/api/legacy/join', { method: 'POST', body: JSON.stringify({ payload: v1Code }) });
  assert.equal(joined.response.status, 200);
  assert.equal(joined.body.grantCoins, expected);
  assert.equal(joined.body.session.coins, startCoins + expected);
  assert.equal(joined.body.legacy.fingerprint, undefined);
  // Cards are NOT copied: the two editions stay independent
  assert.equal((await client.request('/api/collection')).body.count, 0);

  const twice = await client.request('/api/legacy/join', { method: 'POST', body: JSON.stringify({ payload: v1Code }) });
  assert.equal(twice.response.status, 409);
  assert.equal(twice.body.error.code, 'LEGACY_ALREADY_JOINED');
  assert.equal((await client.request('/api/legacy/status')).body.grantCoins, expected);

  // The same v1 save cannot fund a second account
  await client.request('/api/auth/logout', { method: 'POST' });
  await client.request('/api/auth/guest', { method: 'POST' });
  const reused = await client.request('/api/legacy/join', { method: 'POST', body: JSON.stringify({ payload: v1Code }) });
  assert.equal(reused.response.status, 409);
  assert.equal(reused.body.error.code, 'LEGACY_ALREADY_CLAIMED');
});
