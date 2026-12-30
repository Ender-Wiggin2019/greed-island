import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, readFileSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { createApp } from './index.mjs';
import { NodeDatabase } from './node-db.mjs';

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

test('new server saves store their pass independently from login credentials', async (t) => {
  const createdAt = Date.parse('2026-12-19T12:00:00+08:00');
  const client = await makeClient({ cards: starterCardsFixture(), now: () => createdAt });
  t.after(() => client.close());
  const guest = await client.request('/api/auth/guest', { method: 'POST' });
  assert.equal(guest.body.user.createdAt, createdAt);
  assert.equal(guest.body.bookState.islandPass, null);
  const pass = { name: '北风', portrait: 'leorio' };
  const issue = (data) => client.request('/api/intro/register', { method: 'POST', body: JSON.stringify(data) });
  assert.equal((await issue({ ...pass, expectedUserId: 'old-guest' })).response.status, 409);
  assert.equal((await issue({ ...pass, portrait: 'fake' })).response.status, 400);
  const issued = await issue({ ...pass, expectedUserId: guest.body.user.id });
  assert.deepEqual(issued.body.session.bookState.islandPass, pass);
  assert.equal(issued.body.session.user.username, null);
  assert.equal(issued.body.session.starterClaimed, false);
  assert.equal((await issue({ ...pass, name: 'other' })).response.status, 409);
  await openStarter(client);
  const back = (await client.request('/api/auth/me')).body;
  assert.equal(back.user.createdAt, createdAt);
  assert.deepEqual(back.bookState.islandPass, pass);
  assert.equal(back.adventure.tutorial.step, 'place');
});

test('same-origin browser requests can create a guest without a CORS allowlist', async (t) => {
  const client = await makeClient();
  t.after(() => client.close());
  const origin = `http://127.0.0.1:${client.app.address().port}`;
  const same = await client.request('/api/auth/guest', { method: 'POST', headers: { Origin: origin } });
  assert.ok(same.response.ok);
  const foreign = await client.request('/api/auth/guest', { method: 'POST', headers: { Origin: 'https://other.example' } });
  assert.equal(foreign.response.status, 403);
});

test('server card adjustment acknowledgement is scoped to the existing owner save', async (t) => {
  const cards = [...starterCardsFixture(), { id: '263', name: '健康的村民', type: 'item', rank: 'C' }];
  const client = await makeClient({ cards });
  t.after(() => client.close());
  const { body: guest } = await client.request('/api/auth/guest', { method: 'POST' });
  const id = guest.user.id;
  const sql = client.app.db.db;
  const saved = JSON.parse(sql.prepare('SELECT book_json FROM users WHERE id = ?').get(id).book_json);
  delete saved.cardAdjustmentNotices; // A pre-hotfix save.
  sql.prepare('UPDATE users SET book_json = ? WHERE id = ?').run(JSON.stringify(saved), id);
  sql.prepare(
    'INSERT INTO card_collection (user_id, card_id, variant, copies, created_at, updated_at) VALUES (?, ?, ?, 1, 0, 0)',
  ).run(id, '263', 'alt');

  const { body: initial } = await client.request('/api/auth/me');
  const [releaseId, eligible] = Object.entries(initial.bookState.cardAdjustmentNotices)
    .find(([, entry]) => entry.cardIds.includes('263'));
  assert.deepEqual(eligible, { cardIds: ['263'], seen: false });
  const acknowledge = (expectedUserId) => client.request('/api/adventure/ack', {
    method: 'POST',
    body: JSON.stringify({ kind: 'card-adjustments', releaseIds: [releaseId], expectedUserId }),
  });
  assert.equal((await acknowledge('different-save')).response.status, 409);
  const result = await acknowledge(id);
  assert.equal(result.response.status, 200);
  assert.equal(result.body.coinDelta, 0);
  const { body: reloaded } = await client.request('/api/auth/me');
  assert.equal(reloaded.bookState.cardAdjustmentNotices[releaseId].seen, true);
  assert.equal(reloaded.coins, initial.coins);
});

test('full-art vouchers fill only missing art across concurrent openings, with safe replay after completion', async (t) => {
  const client = await makeClient({ cards: starterCardsFixture(), random: () => 0.5 });
  t.after(() => client.close());
  const { body: guest } = await client.request('/api/auth/guest', { method: 'POST' });
  await openStarter(client);
  const id = guest.user.id;
  const sql = client.app.db.db;
  const saved = JSON.parse(sql.prepare('SELECT book_json FROM users WHERE id = ?').get(id).book_json);
  saved.unlockedPacks.push('full_art');
  saved.freePacks.full_art = 3;
  saved.catalogAltUnlocked = ['022']; // Previously recorded, even with only a normal copy now.
  sql.prepare('UPDATE users SET book_json = ?, coins = 600 WHERE id = ?').run(JSON.stringify(saved), id);
  const insert = sql.prepare(
    'INSERT INTO card_collection (user_id, card_id, variant, copies, created_at, updated_at) VALUES (?, ?, ?, 1, 0, 0)',
  );
  insert.run(id, 'slot-0', 'alt');
  insert.run(id, 'slot-1', 'normal');

  const open = (key, fullArtType) => client.request('/api/packs/full_art/open', {
    method: 'POST', headers: { 'Idempotency-Key': key }, body: JSON.stringify({ fullArtType }),
  });
  const results = await Promise.all([open('art-first'), open('art-second')]);
  assert.ok(results.every((result) => result.response.ok && result.body.freePackUsed));
  assert.deepEqual(results.flatMap(({ body }) => body.cards).map(({ id }) => id).sort(), ['slot-1', 'slot-2']);
  const replay = await open('art-first');
  assert.equal(replay.response.status, 200);
  assert.equal(replay.body.replayed, true);
  assert.deepEqual(replay.body.cards, results[0].body.cards);

  const exhausted = await open('art-third', 'slot');
  assert.equal(exhausted.response.status, 409);
  sql.prepare(
    'INSERT INTO pack_openings (id, user_id, pack_id, cost, cards_json, idempotency_key, meta_json, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
  ).run('pre-hotfix-receipt', id, 'full_art', 480, JSON.stringify([{ id: 'slot-0', variant: 'alt', dupExpGain: 6 }]), 'art-pre-hotfix', '{}', 0);
  const historical = await open('art-pre-hotfix');
  assert.equal(historical.response.status, 200);
  assert.equal(historical.body.replayed, true);
  assert.equal(historical.body.cards[0].dupExpGain, 6);
  const { body: session } = await client.request('/api/auth/me');
  assert.equal(session.coins, 600);
  assert.equal(session.bookState.freePacks.full_art, 1);
  const invalid = await open('art-invalid', 'gm');
  assert.equal(invalid.response.status, 400);
  const spell = await open('art-spell', 'spell');
  assert.equal(spell.response.status, 200);
  assert.equal(spell.body.freePackUsed, true);
  assert.equal(spell.body.cards[0].type, 'spell');
  assert.equal(spell.body.cards[0].variant, 'alt');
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
  assert.deepEqual(packs.body.defaultOrder, ['relic', 'spell', 'dorias', 'pure_slot', 'rare', 'slot_trio', 'full_art', 'stereo_art']);
  assert.deepEqual(packs.body.packs.find((pack) => pack.id === 'relic'), {
    id: 'relic', name: '基础包', cost: 10, cardsPerPack: 1, filter: 'slot_item', altChance: 1,
  });
  assert.deepEqual(packs.body.packs.find((pack) => pack.id === 'rare'), {
    id: 'rare', name: '稀有包', cost: 90, cardsPerPack: 1, filter: 'rare',
    altChance: 1, cardType: 'slot', ranks: ['SS', 'S', 'A'],
  });
  assert.deepEqual(packs.body.packs.find((pack) => pack.id === 'full_art'), {
    id: 'full_art', name: '全幅包', cost: 420, cardsPerPack: 1, filter: 'all',
    altChance: 1, forceAlt: true, affixTable: 'fullArt',
  });
  assert.deepEqual(packs.body.packs.find((pack) => pack.id === 'stereo_art'), {
    id: 'stereo_art', name: '立体全幅包', cost: 1480, cardsPerPack: 1, filter: 'stereo',
    altChance: 1, forceAlt: true, affixTable: 'fullArt',
  });
  assert.equal(packs.body.packs.every((pack) => pack.altChance === 1), true);

  const guest = await client.request('/api/auth/guest', { method: 'POST' });
  await openStarter(client);
  client.app.db.db.prepare('UPDATE users SET coins = ? WHERE id = ?').run(100, guest.body.user.id);
  const changed = await client.request('/api/packs/relic/open', {
    method: 'POST', body: JSON.stringify({ expectedUserId: 'previous-guest' }),
  });
  assert.equal(changed.body.error.code, 'SESSION_CHANGED');
  const open = await client.request('/api/packs/relic/open', { method: 'POST', headers: { 'Idempotency-Key': 'catalog-test' }, body: '{}' });
  assert.equal(open.response.status, 200);
  assert.equal(open.body.cards.length, 1);
  assert.equal(open.body.cards.every((card) => card.type !== 'gm'), true);
  assert.equal(open.body.cards.every((card) => card.variant === 'alt' && card.isAltArt), true);

  // v4 opening response: no pack-open Book! payout, the growth strip fields instead.
  assert.equal(open.body.bookSettlement, undefined);
  for (const key of ['bookTriggers', 'instantEvents', 'newlyUnlockedPacks', 'relicEvents']) assert.ok(Array.isArray(open.body[key]), key);
  assert.equal(typeof open.body.instantCoins, 'number');
  assert.equal(typeof open.body.extraDraws, 'number');
  assert.equal(typeof open.body.relicText, 'string');
  assert.deepEqual(open.body.freePacksGranted, {});
  assert.equal(open.body.freePackUsed, false);
  assert.equal(open.body.coinDelta, -10 + open.body.instantCoins);
  assert.equal(open.body.coins, 100 + open.body.coinDelta);
  assert.equal(open.body.session.coins, open.body.coins);
  assert.equal(typeof open.body.luckDelta, 'number');

  const replay = await client.request('/api/packs/relic/open', { method: 'POST', headers: { 'Idempotency-Key': 'catalog-test' }, body: '{}' });
  assert.equal(replay.response.status, 200);
  assert.equal(replay.body.replayed, true);
  assert.equal(replay.body.openingId, open.body.openingId);
  assert.deepEqual(replay.body.cards, open.body.cards);
  // A replay answers with the same shape (stored in the opening meta).
  assert.deepEqual(Object.keys(replay.body).sort(), Object.keys(open.body).sort());
  for (const key of ['bookTriggers', 'instantEvents', 'instantCoins', 'freePacksGranted', 'extraDraws', 'newlyUnlockedPacks', 'relicEvents', 'relicText', 'coinDelta', 'freePackUsed', 'luckDelta', 'luckBefore']) {
    assert.deepEqual(replay.body[key], open.body[key], key);
  }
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

test('rare pack unlocks by ladder conditions, gifts one free pack, then charges and draws one SS/S/A slot card', async (t) => {
  let clock = 1_000_000;
  const client = await makeClient({
    cards: [
      ...starterCardsFixture(),
      ...rareCardsFixture().filter((card) => card.id.startsWith('rare-')),
    ],
    now: () => clock,
    random: () => 0.5,
  });
  t.after(() => client.close());

  const guest = await client.request('/api/auth/guest', { method: 'POST' });
  const userId = guest.body.user.id;
  await openStarter(client);
  const lockedRare = await client.request('/api/packs/rare/open', { method: 'POST', body: '{}' });
  assert.equal(lockedRare.response.status, 409);
  assert.equal(lockedRare.body.error.code, 'PACK_LOCKED');
  assert.equal(lockedRare.body.error.details.packId, 'rare');
  assert.match(lockedRare.body.error.details.unlockHint, /350/);
  const ladder = (await client.request('/api/auth/me')).body.adventure.packLadder;
  assert.deepEqual(ladder.map((entry) => entry.id), ['relic', 'spell', 'dorias', 'pure_slot', 'rare', 'slot_trio', 'full_art', 'stereo_art']);
  assert.equal(ladder.find((entry) => entry.id === 'rare').unlocked, false);

  // 38 non-spell collected cards AND 350 widget/harvest coins meet the rare-pack condition:
  // the next load unlocks it once, gifts one free rare pack and queues the unlock banner.
  const book = JSON.parse(client.app.db.db.prepare('SELECT book_json FROM users WHERE id = ?').get(userId).book_json);
  book.stats.widgetCoinsTotal = 350;
  client.app.db.db.prepare('UPDATE users SET book_json = ?, coins = 200 WHERE id = ?').run(JSON.stringify(book), userId);
  const insertCard = client.app.db.db.prepare(
    'INSERT OR IGNORE INTO card_collection (user_id, card_id, variant, copies, created_at, updated_at) VALUES (?, ?, ?, 1, ?, ?)',
  );
  for (let i = 1; i <= 38; i += 1) {
    insertCard.run(userId, String(i).padStart(3, '0'), 'normal', clock, clock);
  }
  const unlocked = await client.request('/api/auth/me');
  assert.ok(unlocked.body.bookState.unlockedPacks.includes('rare'));
  assert.equal(unlocked.body.bookState.freePacks.rare, 1);
  assert.ok(unlocked.body.adventure.pendingUnlocks.includes('rare'));
  assert.equal(unlocked.body.adventure.packLadder.find((entry) => entry.id === 'rare').unlocked, true);

  const ack = await client.request('/api/adventure/ack', { method: 'POST', body: JSON.stringify({ kind: 'unlock', packId: 'rare' }) });
  assert.equal(ack.response.status, 200);
  assert.equal(ack.body.session.adventure.pendingUnlocks.includes('rare'), false);
  assert.equal(ack.body.coinDelta, 0);

  const gift = await client.request('/api/packs/rare/open', { method: 'POST', headers: { 'Idempotency-Key': 'rare-gift' }, body: '{}' });
  assert.equal(gift.response.status, 200);
  assert.equal(gift.body.freePackUsed, true);
  assert.equal(gift.body.paidPacksCount, 0, 'free gift vouchers must not advance paidPacksCount');
  assert.equal(gift.body.coins, 200 + gift.body.instantCoins);
  assert.equal(gift.body.session.bookState.freePacks.rare, undefined);

  const paid = await client.request('/api/packs/rare/open', { method: 'POST', headers: { 'Idempotency-Key': 'rare-paid' }, body: '{}' });
  assert.equal(paid.response.status, 200);
  assert.equal(paid.body.freePackUsed, false);
  assert.equal(paid.body.paidPacksCount, 1);
  assert.equal(paid.body.pack.cardsPerPack, 1);
  assert.equal(paid.body.pack.cost, 90);
  assert.equal(paid.body.cards.length, 1);
  assert.equal(paid.body.cards[0].type, 'slot');
  assert.ok(['SS', 'S', 'A'].includes(paid.body.cards[0].rank));
  assert.equal(paid.body.coinDelta, -90 + paid.body.instantCoins);
  assert.equal(paid.body.coins, gift.body.coins + paid.body.coinDelta);
});

test('guest data is inherited by account registration and persistent login', async (t) => {
  const client = await makeClient({ cards: starterCardsFixture(), config: { initialCoins: 100 } });
  t.after(() => client.close());
  const guest = await client.request('/api/auth/guest', { method: 'POST' });
  const guestId = guest.body.user.id;
  await openStarter(client);
  client.app.db.db.prepare('UPDATE users SET coins = ? WHERE id = ?').run(100, guestId);
  await client.request('/api/packs/relic/open', { method: 'POST', headers: { 'Idempotency-Key': 'inherit-test' }, body: '{}' });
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
  const client = await makeClient({ cards: starterCardsFixture(), packCosts: { relic: 100 } });
  t.after(() => client.close());
  const guest = await client.request('/api/auth/guest', { method: 'POST' });
  await openStarter(client);
  client.app.db.db.prepare('UPDATE users SET coins = ? WHERE id = ?').run(100, guest.body.user.id);
  // Clear deck so no discount reduces pack price below 100
  await client.request('/api/book/deck', { method: 'POST', body: JSON.stringify({ deck: [] }) });
  const results = await Promise.all(['race-a', 'race-b'].map((key) => client.request('/api/packs/relic/open', { method: 'POST', headers: { 'Idempotency-Key': key }, body: '{}' })));
  assert.deepEqual(results.map((result) => result.response.status).sort(), [200, 409]);
  const openings = (await client.request('/api/history')).body.openings;
  assert.equal(openings.filter((opening) => opening.pack.id === 'relic').length, 1);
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
  client.app.db.db.prepare('UPDATE users SET coins = ? WHERE id = ?').run(100, temporary.body.user.id);
  await client.request('/api/packs/relic/open', { method: 'POST' });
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
  client.app.db.db.prepare('UPDATE users SET coins = ? WHERE id = ?').run(100, ender.body.user.id);
  await client.request('/api/packs/relic/open', { method: 'POST' });
  const adminStats = await client.request('/api/admin/stats');
  assert.equal(adminStats.response.status, 200);
  assert.equal(adminStats.body.overview.totalOpenings, 2);
  assert.equal(adminStats.body.overview.totalCardsDrawn, 2);
  assert.ok(Array.isArray(adminStats.body.packBreakdown));
  assert.ok(Array.isArray(adminStats.body.rarityDistribution));
  assert.ok(adminStats.body.players.some((p) => p.username === 'Ender' && p.isAdmin));
});

test('starter 022 keeps the tutorial gift and then pays its live level and full-art value on both claim routes', async (t) => {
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
  assert.equal(guest.body.bookState.tutorial.step, 'open');
  assert.equal(guest.body.luckVisible, false);
  assert.ok(guest.body.adventure && Array.isArray(guest.body.adventure.vaults));

  // Cannot claim before 022 sits in Book!
  const locked = await client.request('/api/pocket/claim', { method: 'POST' });
  assert.equal(locked.response.status, 409);
  assert.equal(locked.body.error.code, 'POCKET_LOCKED');

  // Free starter pack -> guaranteed 022 Toraemon (rolled alt here), NOT auto-placed.
  const starter = await client.request('/api/starter/open', { method: 'POST', body: '{}' });
  assert.equal(starter.response.status, 200);
  assert.equal(starter.body.pack.id, 'starter');
  assert.equal(starter.body.pack.cost, 0);
  assert.equal(starter.body.cards.length, 1);
  assert.equal(starter.body.cards[0].id, '022');
  assert.equal(starter.body.cards[0].variant, 'alt');
  assert.equal(starter.body.cards[0].dupExpGain, 3);
  assert.equal(starter.body.cards[0].newLevel, 3);
  assert.equal(starter.body.coins, 0);
  assert.equal(starter.body.welcomeReward, 0);
  assert.equal(starter.body.coinDelta, 0);
  assert.equal(starter.body.starterClaimed, true);
  assert.deepEqual(starter.body.book.deck, []);
  assert.equal(starter.body.session.bookState.tutorial.step, 'place');
  assert.equal(starter.body.pocket.unlocked, false);
  assert.equal(starter.body.pocket.starterUnlocked, true);
  assert.equal(starter.body.pocket.activeInBook, false);
  assert.equal(starter.body.pocket.ownsCard, true);
  assert.equal(starter.body.pocket.charges, 0);
  for (const key of ['bookTriggers', 'instantEvents', 'newlyUnlockedPacks', 'relicEvents']) assert.ok(Array.isArray(starter.body[key]), key);

  // Calling starter/open again replays instead of granting a second free card
  const starterReplay = await client.request('/api/starter/open', { method: 'POST', body: '{}' });
  assert.equal(starterReplay.body.replayed, true);
  assert.equal(starterReplay.body.openingId, starter.body.openingId);
  assert.equal(starterReplay.body.welcomeReward, 0);
  assert.equal(starterReplay.body.coins, 0);
  assert.deepEqual(Object.keys(starterReplay.body).sort(), Object.keys(starter.body).sort());

  const stillLocked = await client.request('/api/pocket/claim', { method: 'POST' });
  assert.equal(stillLocked.response.status, 409);
  assert.equal(stillLocked.body.error.code, 'POCKET_LOCKED');

  // Tutorial step 2: placing 022 primes one ready charge (+10) at once.
  const placed = await client.request('/api/book/deck', { method: 'POST', body: JSON.stringify({ deck: ['022'] }) });
  assert.equal(placed.response.status, 200);
  assert.deepEqual(placed.body.book.deck, ['022']);
  assert.equal(placed.body.bookState.tutorial.step, 'harvest');
  assert.equal(placed.body.pocket.unlocked, true);
  assert.equal(placed.body.pocket.activeInBook, true);
  assert.equal(placed.body.pocket.charges, 1);
  assert.equal(placed.body.pocket.claimableCoins, 10);
  assert.equal(placed.body.pocket.nextInMs, 5 * 60_000);
  assert.equal(placed.body.adventure.harvestReady, true);

  const firstClaim = await client.request('/api/pocket/claim', { method: 'POST' });
  assert.equal(firstClaim.response.status, 200);
  assert.equal(firstClaim.body.claimed, true);
  assert.equal(firstClaim.body.claimedCharges, 1);
  assert.equal(firstClaim.body.earnedCoins, 10);
  assert.equal(firstClaim.body.coinDelta, firstClaim.body.earnedCoins);
  assert.equal(firstClaim.body.harvest.totalCoins, firstClaim.body.earnedCoins);
  assert.equal(firstClaim.body.coins, firstClaim.body.earnedCoins);
  assert.equal(firstClaim.body.pocket.charges, 0);
  assert.equal(firstClaim.body.session.bookState.tutorial.step, 'done');
  assert.ok(firstClaim.body.serverTime);
  let coins = firstClaim.body.coins;

  // Nothing ready: an empty claim is a no-op, not an error.
  const empty = await client.request('/api/pocket/claim', { method: 'POST' });
  assert.equal(empty.response.status, 200);
  assert.equal(empty.body.claimed, false);
  assert.equal(empty.body.earnedCoins, 0);
  assert.equal(empty.body.coinDelta, 0);
  assert.equal(empty.body.coins, coins);

  // 7 minutes later: 1 full 5m cycle + 2m partial progress that the claim keeps.
  clock += 7 * 60_000;
  const midClaim = await client.request('/api/pocket/claim', { method: 'POST' });
  assert.equal(midClaim.body.claimed, true);
  assert.equal(midClaim.body.claimedCharges, 1);
  // The first full art grants 3 XP. Lv.3 produces 18 per cycle, plus 15% for the foil.
  const rawCycle = 18 * 1.15;
  const perCycle = Math.round(rawCycle);
  assert.equal(midClaim.body.earnedCoins, perCycle);
  assert.equal(midClaim.body.pocket.coinsPerCharge, perCycle);
  assert.equal(midClaim.body.coins, coins + midClaim.body.earnedCoins);
  assert.equal(midClaim.body.pocket.nextInMs, 3 * 60_000);
  coins = midClaim.body.coins;

  // Storage holds three of those cycles even after a long break.
  clock += 180 * 60_000;
  const cappedState = await client.request('/api/auth/me');
  assert.equal(cappedState.body.coins, coins); // no silent auto-accrual into the wallet
  assert.equal(cappedState.body.pocket.charges, 3);
  assert.equal(cappedState.body.pocket.claimableCoins, Math.round(3 * rawCycle));
  assert.equal(cappedState.body.pocket.isFull, true);

  const capClaim = await client.request('/api/vaults/claim', { method: 'POST' });
  assert.equal(capClaim.body.claimed, true);
  assert.equal(capClaim.body.claimedCharges, 3);
  assert.deepEqual(capClaim.body.harvest.vaults.map((v) => [v.cardId, v.amount]), [['022', Math.round(3 * rawCycle)]]);
  assert.equal(capClaim.body.coinDelta, cappedState.body.pocket.claimableCoins);
  assert.equal(capClaim.body.coins, coins + capClaim.body.coinDelta);
  assert.equal(capClaim.body.session.pocket.charges, 0);
  assert.equal(capClaim.body.session.pocket.nextInMs, 5 * 60_000);
  assert.equal(capClaim.body.pocket, undefined);
  const repeat = await client.request('/api/pocket/claim', { method: 'POST' });
  assert.equal(repeat.body.coinDelta, 0);
  assert.equal(repeat.body.coins, capClaim.body.coins);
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
  assert.deepEqual(new Set(responses.map((result) => result.body.coins)), new Set([0]));
  assert.deepEqual(new Set(responses.map((result) => result.body.welcomeReward)), new Set([0]));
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

  for (const deck of [['013'], ['013', '025']]) {
    const swapped = await client.request('/api/book/deck', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ deck }),
    });
    assert.equal(swapped.response.status, 200);
    assert.equal(swapped.body.dice.charges, 0, 're-equipping must not refill the die');
  }

  // Advance 2 minutes -> 1 charge recovered and rolling succeeds again
  clock += 2 * 60_000;
  const me = await client.request('/api/auth/me');
  assert.equal(me.body.luck, Math.min(100, startLuck + 90));
  assert.equal(me.body.coins, startCoins + 15);
  assert.equal(me.body.dice.charges, 1);
  assert.equal(me.body.bookState.stats.widgetActions, 5);
  assert.deepEqual(me.body.bookState.cardExp, equipped.body.bookState.cardExp);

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
  assert.equal(claimPassbook.body.milestoneId, 'milestone-passbook');
  assert.equal(claimPassbook.body.cards[0].id, '013');
  assert.equal(claimPassbook.body.paidPacksCount, 20);
  assert.deepEqual(claimPassbook.body.pendingMilestones, ['milestone-dice']);
  for (const key of ['bookTriggers', 'instantEvents', 'newlyUnlockedPacks', 'relicEvents']) assert.ok(Array.isArray(claimPassbook.body[key]), key);
  assert.equal(claimPassbook.body.coinDelta, claimPassbook.body.instantCoins);
  assert.equal(claimPassbook.body.session.coins, claimPassbook.body.coins);
  assert.equal(claimPassbook.body.session.luckVisible, false); // owning 013 is not enough: it must sit in Book!

  const replayPassbook = await client.request('/api/milestones/milestone-passbook/open', { method: 'POST', body: '{}' });
  assert.equal(replayPassbook.response.status, 200);
  assert.equal(replayPassbook.body.replayed, true);
  assert.equal(replayPassbook.body.openingId, claimPassbook.body.openingId);
  assert.deepEqual(Object.keys(replayPassbook.body).sort(), Object.keys(claimPassbook.body).sort());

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
  assert.equal(afterEquip.body.passbookActive, true);
  assert.equal(afterEquip.body.luckVisible, true);
  assert.equal(afterEquip.body.adventure.luckVisible, true);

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

  // Importing a GI2 full-progress code preserves deck, v5Affixes, cardExp, unlockedPacks, story, map, and GM unlocks
  const fullClient = await makeClient({ cards: REAL_CARDS });
  t.after(() => fullClient.close());
  await fullClient.request('/api/auth/guest', { method: 'POST' });

  const fullCode = buildMemoryCodeFromServerSnapshot({
    session: {
      authenticated: true,
      coins: 1_500_000,
      luck: 66,
      starterClaimed: true,
      paidPacksCount: 40,
      user: { id: 'full-1', username: 'gon-hunter' },
      bookState: {
        bookVersion: 3,
        rulesVersion: 4,
        schemaVersion: 6,
        growthVersion: 3,
        islandPass: { name: '小杰', portrait: 'gon' },
        deck: ['022', '002'],
        cardExp: { '022': 5, '002': 8 },
        v5Affixes: { '002': { unlocked: [{ id: 'expand', rank: 'SS' }], equipped: ['expand'] } },
        unlockedPacks: ['relic', 'spell', 'dorias', 'rare'],
        freePacks: { rare: 3 },
        eventGauge: { current: 40, max: 100, completedMainStoryIds: ['story_02_wilds_forest', 'story_03_spell_shop', 'story_antokiba_rps'] },
        islandMap: { unlocked: true, gateVersion: 2, unlockedSites: ['masadora_shop', 'antokiba_rps'], achievements: ['antokiba_rps_champion'] },
        gmUnlocked: ['-003'],
        stats: { harvests: 20, widgetActions: 30, widgetCoinsTotal: 4000, packSpend: 2500, eventsDone: 12 },
      },
    },
    collection: [
      { cardId: '022', variant: 'normal', copies: 3 },
      { cardId: '002', variant: 'alt', copies: 2 },
    ],
  });
  assert.ok(fullCode.startsWith('GI2-'));
  const fullRes = await fullClient.request('/api/save/import-cloud', {
    method: 'POST',
    body: JSON.stringify({ payload: fullCode }),
  });
  assert.equal(fullRes.response.status, 200);
  assert.equal(fullRes.body.session.coins, 1_500_000);
  assert.deepEqual(fullRes.body.session.bookState.deck, ['022', '002']);
  assert.equal(fullRes.body.session.bookState.cardExp['002'], 8);
  assert.deepEqual(fullRes.body.session.bookState.v5Affixes['002'].equipped, ['expand']);
  assert.deepEqual(fullRes.body.session.bookState.unlockedPacks, ['relic', 'spell', 'dorias', 'rare']);
  assert.equal(fullRes.body.session.bookState.freePacks.rare, 3);
  assert.deepEqual(fullRes.body.session.bookState.eventGauge.completedMainStoryIds, ['story_02_wilds_forest', 'story_03_spell_shop', 'story_antokiba_rps']);
  assert.equal(fullRes.body.session.bookState.islandMap.unlocked, true);
  assert.deepEqual(fullRes.body.session.bookState.islandMap.achievements, ['antokiba_rps_champion']);
  assert.deepEqual(fullRes.body.session.bookState.gmUnlocked, ['-003']);
  assert.deepEqual(fullRes.body.session.bookState.islandPass, { name: '小杰', portrait: 'gon' });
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

  const v1Collection = { '022|normal': 2, '002|alt': 1, '003|normal': 1 };
  const v1Code = encodeMemoryCode({ coins: 40, starterClaimed: true, collection: v1Collection });
  const expected = computeLegacyJoinGrant({ collection: v1Collection, coins: 40 }).total;
  // base 80 + catalog (022 A:+12, 002 SS:+45, 003 A:+12 = 69) + alt (002 SS:+50) + dup (1 extra normal:+1) + wallet (40*20%=8) = 208
  assert.equal(expected, 208);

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

/* ---------- v4 adventure routes (docs/gameplay-v4.md §8) ---------- */

const REAL_CARDS = JSON.parse(readFileSync(new URL('../data/cards.json', import.meta.url), 'utf8'));

function grantCard(client, userId, cardId, copies = 1, variant = 'normal') {
  client.app.db.db.prepare(`
    INSERT INTO card_collection (user_id, card_id, variant, copies, created_at, updated_at)
    VALUES (?, ?, ?, ?, 0, 0)
    ON CONFLICT(user_id, card_id, variant) DO UPDATE SET copies = copies + excluded.copies
  `).run(userId, cardId, variant, copies);
}

function storedBook(client, userId) {
  return JSON.parse(client.app.db.db.prepare('SELECT book_json FROM users WHERE id = ?').get(userId).book_json);
}

function writeBook(client, userId, book) {
  client.app.db.db.prepare('UPDATE users SET book_json = ? WHERE id = ?').run(JSON.stringify(book), userId);
}

function copiesOf(client, userId, cardId, variant = 'normal') {
  return Number(client.app.db.db.prepare('SELECT copies FROM card_collection WHERE user_id = ? AND card_id = ? AND variant = ?').get(userId, cardId, variant)?.copies ?? 0);
}

async function post(client, route, body = {}, headers = {}) {
  return client.request(`/api/${route}`, { method: 'POST', headers, body: JSON.stringify(body) });
}

async function adventureClient(t, { coins = 500, random = () => 0.5, clock = null } = {}) {
  const client = await makeClient({ cards: REAL_CARDS, random, ...(clock ? { now: clock } : {}) });
  t.after(() => client.close());
  const guest = await client.request('/api/auth/guest', { method: 'POST' });
  const userId = guest.body.user.id;
  client.app.db.db.prepare('UPDATE users SET coins = ? WHERE id = ?').run(coins, userId);
  return { client, userId };
}

function assertAdventureEnvelope(body) {
  assert.ok(body.session && body.session.authenticated, 'session');
  assert.equal(typeof body.coinDelta, 'number');
  assert.equal(body.coins, body.session.coins);
  assert.equal(body.luck, body.session.luck);
  assert.ok(body.serverTime);
  for (const key of ['cards', 'packs', 'relicEvents', 'bookTriggers', 'newlyUnlockedPacks']) assert.ok(Array.isArray(body[key]), key);
}

test('genie/wish spends one 015 wish and credits the coins exactly once', async (t) => {
  const { client, userId } = await adventureClient(t, { coins: 40 });
  grantCard(client, userId, '015');
  const me = await client.request('/api/auth/me');
  assert.equal(me.body.adventure.genie.wishes, 1);

  const wish = await post(client, 'genie/wish', { choice: 'coins' });
  assert.equal(wish.response.status, 200);
  assertAdventureEnvelope(wish.body);
  assert.deepEqual(wish.body.wish, { choice: 'coins', coins: 260 });
  assert.equal(wish.body.coinDelta, 260);
  assert.equal(wish.body.coins, 300);
  assert.equal(wish.body.session.adventure.genie.wishes, 0);
  assert.equal(wish.body.session.bookState.wishesUsed, 1);
  assert.equal(copiesOf(client, userId, '015'), 1); // wishes never take the card away

  const again = await post(client, 'genie/wish', { choice: 'coins' });
  assert.equal(again.response.status, 409);
  assert.equal(again.body.error.code, 'GENIE_NO_WISH');
  assert.equal((await client.request('/api/auth/me')).body.coins, 300);
});

test('spells/cast consumes one copy, writes granted cards to the collection, and rejects spent or wrong-phase spells', async (t) => {
  const { client, userId } = await adventureClient(t);
  grantCard(client, userId, '1040');
  grantCard(client, userId, '1001');
  const before = (await client.request('/api/collection')).body.totalCopies;
  const revBefore = (await client.request('/api/auth/me')).body.bookState.rev;

  const cast = await post(client, 'spells/cast', { spellId: '1040' });
  assert.equal(cast.response.status, 200);
  assertAdventureEnvelope(cast.body);
  assert.equal(cast.body.cast.spellId, '1040');
  assert.equal(typeof cast.body.cast.text, 'string');
  assert.equal(cast.body.session.bookState.spellsUsed['1040'], 1);
  assert.equal(cast.body.session.bookState.rev, revBefore + 1);
  assert.equal(cast.body.session.adventure.spells.some((spell) => spell.id === '1040'), false);
  assert.equal(copiesOf(client, userId, '1040'), 1); // the collection never regresses
  const after = (await client.request('/api/collection')).body.totalCopies;
  if (cast.body.cast.cards.length > 0) {
    assert.equal(after, before + cast.body.cast.cards.length);
    assert.equal(cast.body.coinDelta, 0);
  } else {
    assert.equal(cast.body.coinDelta, 30);
  }

  const spent = await post(client, 'spells/cast', { spellId: '1040' });
  assert.equal(spent.response.status, 409);
  assert.equal(spent.body.error.code, 'SPELL_UNAVAILABLE');

  const wrongPhase = await post(client, 'spells/cast', { spellId: '1001' });
  assert.equal(wrongPhase.response.status, 400);
  assert.equal(wrongPhase.body.error.code, 'SPELL_WRONG_PHASE');
});

test('battle/action plays a duel opened by 1005 until it ends and never drives the wallet negative', async (t) => {
  const { client, userId } = await adventureClient(t, { coins: 120 });
  grantCard(client, userId, '1005');
  const noBattle = await post(client, 'battle/action', { kind: 'flee' });
  assert.equal(noBattle.response.status, 409);
  assert.equal(noBattle.body.error.code, 'NO_BATTLE');

  const cast = await post(client, 'spells/cast', { spellId: '1005' });
  assert.equal(cast.response.status, 200);
  assert.ok(cast.body.cast.battle);
  assert.ok(cast.body.session.adventure.battle);

  let last = null;
  for (let turn = 0; turn < 12; turn += 1) {
    last = await post(client, 'battle/action', { kind: 'flee' });
    assert.equal(last.response.status, 200);
    assertAdventureEnvelope(last.body);
    assert.ok(Array.isArray(last.body.log));
    assert.equal(typeof last.body.ended, 'boolean');
    assert.ok(last.body.coins >= 0);
    if (last.body.ended) break;
  }
  assert.equal(last.body.ended, true);
  assert.ok(last.body.outcome);
  assert.equal(last.body.battle ?? null, null);
  assert.equal(last.body.session.adventure.battle, null);
  const wallet = (await client.request('/api/auth/me')).body.coins;
  assert.ok(wallet >= 0);
});

test('event/choose walks an event opened by 1039 to its end', async (t) => {
  const { client, userId } = await adventureClient(t);
  grantCard(client, userId, '1039');
  const noEvent = await post(client, 'event/choose', { choiceId: 'x' });
  assert.equal(noEvent.response.status, 409);
  assert.equal(noEvent.body.error.code, 'NO_EVENT');

  const cast = await post(client, 'spells/cast', { spellId: '1039' });
  assert.equal(cast.response.status, 200);
  let view = cast.body.cast.event;
  assert.ok(view && Array.isArray(view.choices) && view.choices.length > 0);

  let last = null;
  for (let step = 0; step < 8 && view; step += 1) {
    const choice = view.choices.find((c) => c.enabled !== false) ?? view.choices[0];
    last = await post(client, 'event/choose', { choiceId: choice.id });
    assert.equal(last.response.status, 200, JSON.stringify(last.body));
    assertAdventureEnvelope(last.body);
    assert.equal(typeof last.body.outcome.text, 'string');
    if (last.body.ended) break;
    view = last.body.event;
  }
  assert.equal(last.body.ended, true);
  assert.equal(last.body.session.adventure.event, null);
  assert.ok(last.body.session.bookState.adventure.visited.length >= 1);
});

test('book/sever puts a regular card on the 014 board only while 014 is in Book!', async (t) => {
  const { client, userId } = await adventureClient(t);
  grantCard(client, userId, '014');
  grantCard(client, userId, '003');

  const inactive = await post(client, 'book/sever', { cardId: '003', on: true });
  assert.equal(inactive.response.status, 409);
  assert.equal(inactive.body.error.code, 'SEVER_INVALID');
  assert.equal(inactive.body.error.details.reason, 'inactive');

  const placed = await post(client, 'book/deck', { deck: ['014'] });
  assert.equal(placed.response.status, 200);
  assert.equal(placed.body.adventure.sever.active, true);

  const cut = await post(client, 'book/sever', { cardId: '003', on: true });
  assert.equal(cut.response.status, 200);
  assertAdventureEnvelope(cut.body);
  assert.deepEqual(cut.body.severed, ['003']);
  assert.deepEqual(cut.body.session.adventure.sever.cards, ['003']);

  const restored = await post(client, 'book/sever', { cardId: '003', on: false });
  assert.equal(restored.response.status, 200);
  assert.deepEqual(restored.body.severed, []);
});

test('relics/salvage turns duplicate copies into gold dust and keeps at least one copy', async (t) => {
  const { client, userId } = await adventureClient(t);
  await client.request('/api/auth/me');
  const book = storedBook(client, userId);
  book.adventure.relics = [{ id: 'gold_dust_bag', value: 0, since: 0 }];
  writeBook(client, userId, book);
  grantCard(client, userId, '003', 3);

  const salvage = await post(client, 'relics/salvage', { cardId: '003', variant: 'normal', count: 2 });
  assert.equal(salvage.response.status, 200);
  assertAdventureEnvelope(salvage.body);
  assert.ok(salvage.body.salvage.grams > 0);
  assert.equal(salvage.body.salvage.goldDust, salvage.body.salvage.grams);
  assert.equal(salvage.body.session.adventure.goldDust, salvage.body.salvage.grams);
  assert.equal(copiesOf(client, userId, '003'), 1);

  const tooMany = await post(client, 'relics/salvage', { cardId: '003', variant: 'normal', count: 1 });
  assert.equal(tooMany.response.status, 400);
  assert.equal(tooMany.body.error.code, 'SALVAGE_INVALID');
  assert.equal(copiesOf(client, userId, '003'), 1);
});

test('adventure/ack clears a pending unlock banner and rejects unknown acknowledgements', async (t) => {
  const { client, userId } = await adventureClient(t);
  await client.request('/api/auth/me');
  const book = storedBook(client, userId);
  book.pendingUnlocks = ['wilds', 'spell'];
  book.unlockedPacks = ['relic', 'wilds', 'spell'];
  book.freePacks = { relic: 1, wilds: 2 };
  writeBook(client, userId, book);
  const migrated = (await client.request('/api/auth/me')).body.adventure;
  assert.deepEqual(migrated.pendingUnlocks, ['spell']);
  assert.deepEqual(migrated.freePacks, { relic: 5 });
  assert.equal(migrated.packLadder.some(p => p.id === 'wilds'), false);
  const retired = await post(client, 'packs/wilds/open', {});
  assert.equal(retired.response.status, 404);
  assert.equal(retired.body.error.code, 'PACK_NOT_FOUND');

  const ack = await post(client, 'adventure/ack', { kind: 'unlock', packId: 'spell' });
  assert.equal(ack.response.status, 200);
  assertAdventureEnvelope(ack.body);
  assert.equal(ack.body.coinDelta, 0);
  assert.deepEqual(ack.body.session.adventure.pendingUnlocks, []);

  const bad = await post(client, 'adventure/ack', { kind: 'nope' });
  assert.equal(bad.response.status, 400);
  assert.equal(bad.body.error.code, 'ACK_INVALID');
});

test('a concurrent save change makes adventure routes re-read and re-apply; endless races answer 409', async (t) => {
  const { client, userId } = await adventureClient(t, { coins: 10 });
  grantCard(client, userId, '015', 2);
  await client.request('/api/auth/me');
  const db = client.app.db;
  const original = db.applyAdventureMutation.bind(db);
  let races = 1;
  db.applyAdventureMutation = async (args) => {
    if (races > 0 && args.coinDelta > 0) {
      races -= 1;
      // Another request lands between our read and our write.
      const book = storedBook(client, userId);
      book.rev += 100;
      writeBook(client, userId, book);
    }
    return original(args);
  };
  t.after(() => { db.applyAdventureMutation = original; });

  const wish = await post(client, 'genie/wish', { choice: 'coins' });
  assert.equal(wish.response.status, 200);
  assert.equal(wish.body.coins, 270); // credited once, on the re-applied state
  assert.equal(wish.body.session.bookState.wishesUsed, 1);
  assert.ok(wish.body.session.bookState.rev > 100);

  races = Infinity;
  const lost = await post(client, 'genie/wish', { choice: 'coins' });
  assert.equal(lost.response.status, 409);
  assert.equal(lost.body.error.code, 'STATE_CONFLICT');
  races = 0;
  const me = await client.request('/api/auth/me');
  assert.equal(me.body.coins, 270);
  assert.equal(me.body.bookState.wishesUsed, 1);
});

test('pack opens write extras and bonus draws into the collection atomically and replay the same shape', async (t) => {
  const cards = [
    REAL_CARDS.find((card) => card.id === '060'),
    ...REAL_CARDS.filter((card) => card.type === 'spell').slice(0, 3),
  ];
  const client = await makeClient({ cards, random: () => 0.5 });
  t.after(() => client.close());
  const guest = await client.request('/api/auth/guest', { method: 'POST' });
  const userId = guest.body.user.id;
  client.app.db.db.prepare('UPDATE users SET coins = 100 WHERE id = ?').run(userId);
  await client.request('/api/auth/me');
  const book = storedBook(client, userId);
  book.effects.nextPack = { extraCards: 2, unownedBoost: false };
  writeBook(client, userId, book);

  const open = await post(client, 'packs/relic/open', {}, { 'Idempotency-Key': 'extras' });
  assert.equal(open.response.status, 200, JSON.stringify(open.body));
  const main = open.body.cards.filter((card) => !card.bonusFrom);
  const bonus = open.body.cards.filter((card) => card.bonusFrom);
  assert.equal(main.length, 3);
  assert.deepEqual(main.map((card) => Boolean(card.extra)), [false, true, true]);
  assert.equal(open.body.extraDraws, 2);
  assert.equal(open.body.pack.cardsPerPack, 1);
  // 060 「速递」: every pulled copy hands out 2 spells, flagged bonusFrom.
  assert.equal(bonus.length, 6);
  assert.ok(bonus.every((card) => card.bonusFrom === '060' && card.type === 'spell'));
  assert.ok(open.body.cards.indexOf(bonus[0]) > open.body.cards.indexOf(main[2]));
  assert.equal(open.body.coinDelta, -10 + open.body.instantCoins);
  assert.equal(open.body.coins, 100 + open.body.coinDelta);
  assert.equal((await client.request('/api/collection')).body.totalCopies, 9);
  assert.deepEqual(open.body.session.bookState.effects.nextPack, { extraCards: 0, unownedBoost: false });

  const replay = await post(client, 'packs/relic/open', {}, { 'Idempotency-Key': 'extras' });
  assert.equal(replay.body.replayed, true);
  assert.deepEqual(replay.body.cards, open.body.cards);
  assert.deepEqual(Object.keys(replay.body).sort(), Object.keys(open.body).sort());
  assert.equal(replay.body.extraDraws, 2);
  assert.equal((await client.request('/api/collection')).body.totalCopies, 9);

  const history = await client.request('/api/history');
  assert.equal(history.body.openings[0].pack.cardsPerPack, 1);
  assert.equal(history.body.openings[0].cards.filter((card) => card.extra).length, 2);
});

test('luck always accrues: card eggs and pack opens move luck without 013 in Book!', async (t) => {
  const { client, userId } = await adventureClient(t);
  grantCard(client, userId, '098');
  const egg = await post(client, 'luck/event', { event: 'card_egg', cardId: '098' });
  assert.equal(egg.response.status, 200);
  assert.equal(egg.body.luckDelta, 12);
  assert.equal(egg.body.luck, 12);
  const me = await client.request('/api/auth/me');
  assert.equal(me.body.luck, 12);
  assert.equal(me.body.luckVisible, false);
  assert.equal(me.body.passbookActive, false);
});

test('NodeDatabase.applyAdventureMutation: CAS conflict, wallet and collection floors, atomic writes', async () => {
  const db = new NodeDatabase(':memory:');
  try {
    await db.createUser({ id: 'm1', username: null, usernameNorm: null, passwordHash: null, isGuest: true, coins: 50, coinAccrualAt: 1, createdAt: 1, updatedAt: 1 });
    const book0 = JSON.stringify({ bookVersion: 2, rev: 4 });
    db.db.prepare('UPDATE users SET book_json = ? WHERE id = ?').run(book0, 'm1');
    db.db.prepare("INSERT INTO card_collection (user_id, card_id, variant, copies, created_at, updated_at) VALUES ('m1', 'c1', 'normal', 2, 1, 1)").run();

    const stale = await db.applyAdventureMutation({ userId: 'm1', expectedRev: 3, bookJson: '{"rev":4}', coinDelta: 5, now: 2 });
    assert.equal(stale.status, 'conflict');
    const staleText = await db.applyAdventureMutation({ userId: 'm1', expectedBookJson: '{"rev":4}', bookJson: '{"rev":5}', coinDelta: 5, now: 2 });
    assert.equal(staleText.status, 'conflict');

    const broke = await db.applyAdventureMutation({ userId: 'm1', expectedRev: 4, bookJson: '{"bookVersion":2,"rev":5}', coinDelta: -51, now: 2 });
    assert.deepEqual([broke.status, broke.reason], ['insufficient', 'coins']);
    const short = await db.applyAdventureMutation({ userId: 'm1', expectedRev: 4, bookJson: '{"bookVersion":2,"rev":5}', coinDelta: 10, collectionDelta: [{ cardId: 'c1', variant: 'normal', delta: -1 }, { cardId: 'c1', variant: 'normal', delta: -2 }], now: 2 });
    assert.deepEqual([short.status, short.reason], ['insufficient', 'collection']);
    let user = await db.getUserById('m1');
    assert.equal(user.coins, 50);
    assert.equal(user.book_json, book0);

    const ok = await db.applyAdventureMutation({
      userId: 'm1', expectedRev: 4, bookJson: '{"bookVersion":2,"rev":5}', coinDelta: -20, nextLuck: 33, now: 3,
      collectionDelta: [{ cardId: 'c1', variant: 'normal', delta: -2 }, { cardId: 'c2', variant: 'alt', delta: 2 }, { cardId: 'c2', variant: 'alt', delta: 1 }],
    });
    assert.equal(ok.status, 'ok');
    assert.equal(ok.user.coins, 30);
    assert.equal(ok.user.luck, 33);
    assert.equal(ok.user.book_json, '{"bookVersion":2,"rev":5}');
    const rows = await db.getCollection('m1');
    assert.deepEqual(rows.map((row) => [row.card_id, row.variant, row.copies]), [['c2', 'alt', 3]]);

    // Text CAS (preferred by the server) and the rev CAS agree on a fresh write.
    const byText = await db.applyAdventureMutation({ userId: 'm1', expectedBookJson: '{"bookVersion":2,"rev":5}', bookJson: '{"bookVersion":2,"rev":6}', now: 4, diceAccrualAt: null });
    assert.equal(byText.status, 'ok');
    const replayed = await db.applyAdventureMutation({ userId: 'm1', expectedRev: 5, bookJson: '{"bookVersion":2,"rev":6}', coinDelta: 1, now: 5 });
    assert.equal(replayed.status, 'conflict');
    user = await db.getUserById('m1');
    assert.equal(user.coins, 30);

    // A NULL book (fresh account) matches expectedRev 0 and expectedBookJson null.
    await db.createUser({ id: 'm2', username: null, usernameNorm: null, passwordHash: null, isGuest: true, coins: 0, coinAccrualAt: 1, createdAt: 1, updatedAt: 1 });
    assert.equal((await db.applyAdventureMutation({ userId: 'm2', expectedRev: 0, bookJson: '{"rev":0}', now: 2 })).status, 'ok');
    await db.createUser({ id: 'm3', username: null, usernameNorm: null, passwordHash: null, isGuest: true, coins: 0, coinAccrualAt: 1, createdAt: 1, updatedAt: 1 });
    assert.equal((await db.applyAdventureMutation({ userId: 'm3', expectedBookJson: null, bookJson: '{"rev":0}', now: 2 })).status, 'ok');
  } finally {
    db.close();
  }
});

test('NodeDatabase pack writes refuse a stale Book! state and charge the v4 net coin delta', async () => {
  const db = new NodeDatabase(':memory:');
  try {
    await db.createUser({ id: 'p1', username: null, usernameNorm: null, passwordHash: null, isGuest: true, coins: 30, economyVersion: 1, coinAccrualAt: 1, createdAt: 1, updatedAt: 1 });
    db.db.prepare("UPDATE users SET book_json = '{\"rev\":1}' WHERE id = 'p1'").run();
    const stale = await db.chargeAndRecordOpening({
      id: 'o1', userId: 'p1', packId: 'relic', cost: 10, coinDelta: -10, cards: [{ id: 'c1', variant: 'normal' }],
      idempotencyKey: 'k1', now: 2, bookJson: '{"rev":2}', expectedBookJson: '{"rev":0}',
    });
    assert.equal(stale.status, 'stale');
    assert.equal((await db.getOpenings('p1')).length, 0);

    const created = await db.chargeAndRecordOpening({
      id: 'o1', userId: 'p1', packId: 'relic', cost: 10, coinDelta: 15, nextLuck: 20,
      cards: [{ id: 'c1', variant: 'normal' }, { id: 'c1', variant: 'normal', extra: true }, { id: 's1', variant: 'normal', bonusFrom: '060' }],
      idempotencyKey: 'k1', now: 2, bookJson: '{"rev":2}', expectedBookJson: '{"rev":1}', metaJson: '{"coinDelta":15}',
    });
    assert.equal(created.status, 'created');
    let user = await db.getUserById('p1');
    assert.equal(user.coins, 45);
    assert.equal(user.luck, 20);
    assert.equal(user.book_json, '{"rev":2}');
    assert.deepEqual((await db.getCollection('p1')).map((row) => [row.card_id, row.copies]), [['c1', 2], ['s1', 1]]);

    // A relic explosion can take more than the charge, but never below zero.
    const broke = await db.chargeAndRecordOpening({
      id: 'o2', userId: 'p1', packId: 'relic', cost: 10, coinDelta: -46, cards: [{ id: 'c1', variant: 'normal' }],
      idempotencyKey: 'k2', now: 3, bookJson: '{"rev":3}', expectedBookJson: '{"rev":2}',
    });
    assert.equal(broke.status, 'insufficient');

    const starterStale = await db.openStarterPack({
      id: 's1', userId: 'p1', card: { id: '022', variant: 'normal' }, idempotencyKey: 'st', now: 4, pocketStartAt: 4,
      bookJson: '{"rev":3}', expectedBookJson: '{"rev":9}',
    });
    assert.equal(starterStale.status, 'stale');
    const starter = await db.openStarterPack({
      id: 's1', userId: 'p1', card: { id: '022', variant: 'normal' }, idempotencyKey: 'st', now: 4, pocketStartAt: 4,
      bookJson: '{"rev":3}', expectedBookJson: '{"rev":2}', metaJson: '{"coinDelta":5}', coinDelta: 5,
    });
    assert.equal(starter.status, 'created');
    assert.equal(starter.opening.meta_json, '{"coinDelta":5}');
    user = await db.getUserById('p1');
    assert.equal(user.coins, 45 + 5);
    assert.equal(user.book_json, '{"rev":3}');

    const milestoneStale = await db.openMilestonePack({
      id: 'm1', userId: 'p1', packId: 'milestone-passbook', card: { id: '013', variant: 'normal' }, idempotencyKey: 'ms', now: 5,
      bookJson: '{"rev":4}', expectedBookJson: '{"rev":2}',
    });
    assert.equal(milestoneStale.status, 'stale');
    const milestone = await db.openMilestonePack({
      id: 'm1', userId: 'p1', packId: 'milestone-passbook', card: { id: '013', variant: 'normal' }, idempotencyKey: 'ms', now: 5,
      bookJson: '{"rev":4}', expectedBookJson: '{"rev":3}', nextLuck: 7,
    });
    assert.equal(milestone.status, 'created');
    assert.equal((await db.getUserById('p1')).luck, 7);
    assert.equal((await db.openMilestonePack({ id: 'm2', userId: 'p1', packId: 'milestone-passbook', card: { id: '013', variant: 'normal' }, idempotencyKey: 'ms2', now: 6 })).status, 'replay');
  } finally {
    db.close();
  }
});

test('book/card-affix and book/deck validate through the rule layer and persist with a CAS write', async (t) => {
  const client = await makeClient({ cards: starterCardsFixture(), random: () => 0.01 });
  t.after(() => client.close());
  const guest = await client.request('/api/auth/guest', { method: 'POST' });
  const starter = await openStarter(client);
  assert.equal(starter.body.session.bookState.v5Affixes?.['022'], undefined, 'starter 022 arrives clean during onboarding before Event #1');
  client.app.db.db.prepare('UPDATE users SET coins = ? WHERE id = ?').run(100, guest.body.user.id);
  const pulled = await client.request('/api/packs/relic/open', { method: 'POST', headers: { 'Idempotency-Key': 'affix-test' }, body: '{}' });
  const targetId = String(pulled.body.cards[0].id);
  const entry = pulled.body.session.bookState.v5Affixes[targetId];
  assert.ok(entry && entry.unlocked.length > 0);
  assert.equal(pulled.body.session.bookState.cardAffixes?.[targetId], undefined, 'no legacy D/B/A affixes rolled on new draws');
  const revBefore = pulled.body.session.bookState.rev;

  const only = entry.unlocked[entry.unlocked.length - 1].id;
  const single = await post(client, 'book/card-affix', { cardId: targetId, equipped: [only] });
  assert.equal(single.response.status, 200);
  assert.deepEqual(single.body.bookState.v5Affixes[targetId].equipped, [only]);
  assert.equal(single.body.bookState.rev, revBefore + 1);
  assert.deepEqual(storedBook(client, single.body.user.id).v5Affixes[targetId].equipped, [only]);

  const locked = await post(client, 'book/card-affix', { cardId: targetId, equipped: ['no-such-affix'] });
  assert.equal(locked.response.status, 400);
  assert.equal(locked.body.error.code, 'AFFIX_NOT_UNLOCKED');

  const unownedId = ['slot-0', 'slot-1', 'slot-2', 'item-0'].find((id) => id !== targetId);
  const notOwned = await post(client, 'book/deck', { deck: [unownedId] });
  assert.equal(notOwned.response.status, 400);
  assert.equal(notOwned.body.error.code, 'BOOK_INVALID_CARD');
  const twice = await post(client, 'book/deck', { deck: ['022', '022'] });
  assert.equal(twice.response.status, 400);
  const badPayload = await post(client, 'book/deck', { deck: 'nope' });
  assert.equal(badPayload.response.status, 400);
  assert.equal(badPayload.body.error.code, 'BOOK_INVALID_CARD');
});

test('first-beta saves migrate once and the migration grant is credited exactly once', async (t) => {
  const client = await makeClient({ cards: starterCardsFixture() });
  t.after(() => client.close());
  const guest = await client.request('/api/auth/guest', { method: 'POST' });
  const userId = guest.body.user.id;
  grantCard(client, userId, 'slot-0');
  grantCard(client, userId, 'slot-1', 1, 'alt');
  client.app.db.db.prepare('UPDATE users SET book_json = NULL, coins = 5 WHERE id = ?').run(userId);

  const migrated = await client.request('/api/auth/me');
  const grant = migrated.body.bookState.betaMigration.grantCoins;
  assert.equal(grant, 60 + 2 * 4 + 15);
  assert.equal(migrated.body.bookState.tutorial.step, 'done');
  assert.equal(storedBook(client, userId).betaMigration.grantCoins, grant); // persisted on load

  const [first, second] = await Promise.all([post(client, 'book/claim-migration'), post(client, 'book/claim-migration')]);
  const claims = [first.body, second.body];
  assert.deepEqual(claims.map((body) => body.claimed).sort(), [false, true]);
  assert.equal((await client.request('/api/auth/me')).body.coins, 5 + grant);
  const again = await post(client, 'book/claim-migration');
  assert.equal(again.body.claimed, false);
  assert.equal(again.body.session.coins, 5 + grant);
});

test('v5 E2E (Node SQLite): widgets/interact, first spell pack scripted combo, spotlight tutorial duel & preset cooldown', async (t) => {
  const client = await makeClient({ cards: REAL_CARDS, random: () => 0.25 });
  t.after(() => client.close());
  const guest = await client.request('/api/auth/guest', { method: 'POST' });
  const userId = guest.body.user.id;
  await openStarter(client);
  grantCard(client, userId, '049', 1, 'normal');
  grantCard(client, userId, '051', 1, 'normal');
  client.app.db.db.prepare('UPDATE users SET coins = ? WHERE id = ?').run(300, userId);

  // Place 022, 049 & 051 in preset_1 (zero global swap CD!)
  const d1 = await post(client, 'book/deck', { deck: ['022', '049', '051'], presetId: 'preset_1', enforceCooldown: true });
  assert.equal(d1.response.status, 200);
  assert.equal(d1.body.book.activePresetId, 'preset_1');

  // Simplified 051 掌上飞龙 single-button refresh & 049 passive gold aura active
  const sw = await post(client, 'widgets/interact', { cardId: '051', action: 'primary' });
  assert.equal(sw.response.status, 200);
  assert.ok(sw.body.session.adventure.activeBuffs.some((b) => b.cardId === '049'));

  // Unlock spell pack via DB book_json and open first spell pack -> scripted 1015+1021+1003 + spotlight
  const currentBook = storedBook(client, userId);
  currentBook.unlockedPacks = ['relic', 'adventure', 'spell'];
  currentBook.firstSpellPackOpened = false;
  currentBook.firstSpellDuelCompleted = false;
  client.app.db.db.prepare('UPDATE users SET book_json = ? WHERE id = ?').run(JSON.stringify(currentBook), userId);

  const spellOpen = await client.request('/api/packs/spell/open', {
    method: 'POST',
    headers: { 'Idempotency-Key': 'sqlite-first-spell' },
    body: '{}',
  });
  assert.equal(spellOpen.response.status, 200);
  assert.deepEqual(spellOpen.body.cards.map((c) => c.id), ['1015', '1021', '1039']);
  assert.equal(spellOpen.body.session.adventure.eventGauge.spotlightActive, true);

  const intro = await post(client, 'events/trigger', { interactive: true });
  assert.equal(intro.response.status, 200);
  assert.equal(intro.body.journey.storyId, 'story_bisky_trial');
  assert.equal(intro.body.event.id, 'story_bisky_trial');
  assert.equal(intro.body.battle, null);

  const introChoice = await post(client, 'event/choose', { choiceId: 'greet' });
  assert.equal(introChoice.response.status, 200);
  assert.equal(introChoice.body.ended, true);
  assert.equal(introChoice.body.battle, null);

  const collector = await post(client, 'events/trigger', { interactive: true });
  assert.equal(collector.response.status, 200);
  assert.equal(collector.body.journey.meetingId, 'collector');
  assert.equal(collector.body.event.id, 'arena_meet_collector');
  assert.equal(collector.body.battle, null);

  const meetingChoice = await post(client, 'event/choose', { choiceId: 'reply_0' });
  assert.equal(meetingChoice.response.status, 200);
  assert.equal(meetingChoice.body.ended, true);
  assert.equal(meetingChoice.body.battle, null);

  const accepted = await post(client, 'arena/accept', { npcId: 'arrogant_riverbank_collector' });
  assert.equal(accepted.response.status, 200);
  assert.equal(accepted.body.battle.name, '河滩上的傲慢集卡客');
  assert.equal(accepted.body.battle.pouch.cards.length, 3);

  const peek = await post(client, 'battle/action', { kind: 'spell', spellId: '1015' });
  assert.equal(peek.response.status, 200);
  assert.equal(peek.body.ended, false);
  const rob = await post(client, 'battle/action', { kind: 'spell', spellId: '1021', targetPouchIndex: 0 });
  assert.equal(rob.response.status, 200);
  assert.equal(rob.body.ended, false);
  const esc = await post(client, 'battle/action', { kind: 'spell', spellId: '1039' });
  assert.equal(esc.response.status, 200);
  assert.equal(esc.body.ended, true);
  assert.equal(esc.body.outcome.result, 'escaped');
  assert.ok(esc.body.outcome.cards.length >= 1);
});

test('POST /api/easter-egg/trigger persists hidden villager cure end-to-end in SQLite', async (t) => {
  const client = await makeClient({ cards: REAL_CARDS, random: () => 0.25 });
  t.after(() => client.close());
  const guest = await client.request('/api/auth/guest', { method: 'POST' });
  const userId = guest.body.user.id;
  await openStarter(client);
  grantCard(client, userId, '163', 1, 'normal');
  grantCard(client, userId, '084', 1, 'normal');

  const res = await post(client, 'easter-egg/trigger', { eggId: 'heal_villager', cureId: '084' });
  assert.equal(res.response.status, 200);
  assert.equal(res.body.coinDelta, 25);
  assert.equal(res.body.egg.grantedCardId, '263');
  assert.equal(res.body.session.bookState.villagerHealed, true);

  const col = await client.request('/api/collection');
  assert.ok(col.body.cards.some((c) => c.cardId === '263'));

  const dup = await post(client, 'easter-egg/trigger', { eggId: 'heal_villager', cureId: '084' });
  assert.equal(dup.response.status, 409);
  assert.equal(dup.body.error.code, 'EASTER_EGG_ALREADY_TRIGGERED');
});

test('the final stereo card can be purchased once, with the finish preserved on replay and in history', async (t) => {
  const client = await makeClient({
    cards: [...starterCardsFixture(), { id: '012', number: '012', type: 'slot', rank: 'S', name: '黄金辞典' }],
    random: () => 0.4,
  });
  t.after(() => client.close());
  const { body: guest } = await client.request('/api/auth/guest', { method: 'POST' });
  await openStarter(client);
  const id = guest.user.id;
  const sql = client.app.db.db;
  const saved = JSON.parse(sql.prepare('SELECT book_json FROM users WHERE id = ?').get(id).book_json);
  saved.unlockedPacks.push('full_art', 'stereo_art');
  saved.catalogAltUnlocked = ['012', '022'];
  saved.catalogStereoUnlocked = ['022'];
  sql.prepare('UPDATE users SET book_json = ?, coins = 5000 WHERE id = ?').run(JSON.stringify(saved), id);
  const open = key => client.request('/api/packs/stereo_art/open', {
    method: 'POST', headers: { 'Idempotency-Key': key }, body: JSON.stringify({ expectedCost: 1480 }),
  });
  const keys = ['stereo-a', 'stereo-b'];
  const attempts = await Promise.all(keys.map(open));
  const paid = attempts.findIndex(result => result.response.ok);
  assert.notEqual(paid, -1);
  assert.equal(attempts[1 - paid].body.error.code, 'STEREO_ART_EXHAUSTED');
  const result = attempts[paid].body;
  assert.equal(result.pack.cost, 1480);
  assert.equal(result.cards.length, 1);
  assert.equal(result.cards[0].variant, 'alt');
  assert.equal(result.cards[0].stereo, true);
  const { body: replay } = await open(keys[paid]);
  assert.equal(replay.replayed, true);
  assert.deepEqual(replay.cards, result.cards);
  const { body: history } = await client.request('/api/history');
  const card = history.openings.find(row => row.pack.id === 'stereo_art').cards[0];
  assert.equal(card.stereo, true);
  const { body: session } = await client.request('/api/auth/me');
  assert.equal(session.coins, 3520);
  assert.deepEqual(session.bookState.catalogStereoUnlocked, ['022', '012']);
});

test('Antokiba accepts only one concurrent purchase from a quote and persists the card with payment', async (t) => {
  const { client, userId } = await adventureClient(t, { coins: 5000, random: () => 0.25 });
  writeBook(client, userId, {
    ...storedBook(client, userId),
    islandMap: { unlocked: true, gateVersion: 2, unlockedSites: ['masadora_shop', 'antokiba_trade'] },
  });
  const visit = await post(client, 'trade/visit');
  assert.equal(visit.response.status, 200);
  const { day, revision, offers } = visit.body.session.bookState.tradeShop;
  const { cardId, variant, price } = offers[0];
  const body = { expectedUserId: userId, day, revision, cardId, variant, expectedCost: price };
  const responses = await Promise.all([post(client, 'trade/buy', body), post(client, 'trade/buy', body)]);
  assert.deepEqual(responses.map(r => r.response.status).sort(), [200, 409]);
  const receipt = responses.find(r => r.response.status === 200).body;
  assertAdventureEnvelope(receipt);
  assert.equal(receipt.coinDelta, -price);
  assert.equal((await client.request('/api/auth/me')).body.coins, 5000 - price);
  assert.equal(copiesOf(client, userId, cardId, variant), 1);
  assert.equal(storedBook(client, userId).tradeShop.offers[0].sold, true);
});

test('offline Book! windows survive a server reload and are settled exactly once', async (t) => {
  let now = 1_800_000_000_000;
  const { client, userId } = await adventureClient(t, { clock: () => now });
  for (const id of ['022', '047']) grantCard(client, userId, id);
  await client.request('/api/auth/me');
  const book = storedBook(client, userId);
  writeBook(client, userId, { ...book, deck: ['047', '022'], widgets: { '022': { cardId: '022', accrualAt: now } }, tutorial: { step: 'done' } });
  assert.equal((await post(client, 'book/offline', { phase: 'bad' })).response.status, 400);
  const hidden = await post(client, 'book/offline', { phase: 'hidden' });
  assert.equal(hidden.response.status, 200, JSON.stringify(hidden.body.error));
  assert.equal(hidden.body.changed, true);
  now += 60 * 60_000;
  await client.request('/api/auth/me');
  const resumed = await post(client, 'book/offline', { phase: 'visible' });
  assert.equal(resumed.response.status, 200, JSON.stringify(resumed.body.error));
  assert.equal(resumed.body.session.book.widgets['022'].charges, 6);
  assert.equal((await post(client, 'book/offline', { phase: 'visible' })).body.changed, false);
  assert.equal(storedBook(client, userId).widgets['022'].charges, 6);
});

test('completion ceremonies persist to the correct server save without awarding inventory', async (t) => {
  const { CARD_CATALOG, REGULAR_DEX_CARDS, GM_CARD_IDS } = await import('../src/domain/cards-catalog.ts');
  const { REGISTERED_STEREO_CARD_IDS } = await import('../src/utils/stereo-collection.js');
  const client = await makeClient({ cards: CARD_CATALOG });
  t.after(() => client.close());
  const { body: guest } = await client.request('/api/auth/guest', { method: 'POST' });
  const id = guest.user.id;
  const issue = (choice) => client.request('/api/book/ending', {
    method: 'POST', body: JSON.stringify({ expectedUserId: id, ...choice }),
  });
  const choice = { kind: 'first', cardId: '017', variant: 'alt' };
  assert.equal((await issue(choice)).response.status, 409);
  const regular = REGULAR_DEX_CARDS.map(card => card.id);
  const book = {
    ...guest.bookState, catalogUnlocked: regular, catalogAltUnlocked: regular,
    catalogStereoUnlocked: REGISTERED_STEREO_CARD_IDS, gmUnlocked: GM_CARD_IDS,
  };
  client.app.db.db.prepare('UPDATE users SET book_json = ? WHERE id = ?').run(JSON.stringify(book), id);
  assert.equal((await issue({ ...choice, expectedUserId: 'other-save' })).response.status, 409);
  assert.equal((await issue({ kind: 'true' })).response.status, 409);
  assert.equal((await client.request('/api/auth/me')).body.bookState.endings, undefined);
  const { body: first } = await issue(choice);
  assert.equal(first.session.bookState.endings.first.cardId, '017');
  assert.equal((await issue({ ...choice, cardId: '022' })).response.status, 409);
  assert.equal((await client.request('/api/auth/me')).body.bookState.endings.trueAt, undefined);
  const { body: final } = await issue({ kind: 'true' });
  assert.equal(final.bonusCard.uncounted, true);
  assert.equal((await issue({ kind: 'true' })).body.idempotent, true);
  const { body: restored } = await client.request('/api/auth/me');
  assert.deepEqual(restored.bookState.endings, final.ending);
  assert.equal(restored.bookState.catalogUnlocked.length, regular.length);
  assert.equal(restored.bookState.gmUnlocked.length, GM_CARD_IDS.length);
  assert.equal(client.app.db.db.prepare('SELECT COUNT(*) AS n FROM card_collection WHERE user_id = ?').get(id).n, 0);
});
