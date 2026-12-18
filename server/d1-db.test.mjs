import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { D1Database } from './d1-db.mjs';
import { SCHEMA_SQL } from './schema.mjs';

class FakeStatement {
  constructor(database, sql, values = []) {
    this.database = database;
    this.sql = sql;
    this.values = values;
  }

  bind(...values) {
    return new FakeStatement(this.database, this.sql, values);
  }

  async run() {
    const result = this.database.prepare(this.sql).run(...this.values);
    return { success: true, meta: { changes: result.changes, last_row_id: result.lastInsertRowid } };
  }

  async first() {
    return this.database.prepare(this.sql).get(...this.values) ?? null;
  }

  async all() {
    return { success: true, results: this.database.prepare(this.sql).all(...this.values), meta: { changes: 0 } };
  }
}

class FakeD1 {
  constructor() {
    this.database = new DatabaseSync(':memory:');
    this.database.exec('PRAGMA foreign_keys = ON;');
    this.database.exec(SCHEMA_SQL);
  }

  prepare(sql) {
    return new FakeStatement(this.database, sql);
  }

  async batch(statements) {
    this.database.exec('BEGIN IMMEDIATE');
    try {
      const results = [];
      for (const statement of statements) {
        if (/^\s*SELECT\b/iu.test(statement.sql)) {
          const row = this.database.prepare(statement.sql).get(...statement.values);
          results.push({ success: true, results: row ? [row] : [], meta: { changes: 0 } });
        } else {
          const result = this.database.prepare(statement.sql).run(...statement.values);
          results.push({ success: true, meta: { changes: result.changes, last_row_id: result.lastInsertRowid } });
        }
      }
      this.database.exec('COMMIT');
      return results;
    } catch (error) {
      this.database.exec('ROLLBACK');
      throw error;
    }
  }
}

test('D1 adapter ignores legacy passive-income knobs and atomically charges/replays', async () => {
  const fake = new FakeD1();
  const db = new D1Database(fake);
  await db.createUser({ id: 'u1', username: null, usernameNorm: null, passwordHash: null, isGuest: true, coins: 20, coinAccrualAt: 1_000, createdAt: 1_000, updatedAt: 1_000 });
  const settled = await db.settleUser('u1', { now: 1_350, coinIntervalMs: 100, coinsPerInterval: 3 });
  assert.equal(settled.coins, 20);
  assert.equal(settled.coin_accrual_at, 1_000);
  const created = await db.chargeAndRecordOpening({
    id: 'opening-1', userId: 'u1', packId: 'spell', cost: 9,
    cards: [{ id: 's1', variant: 'normal' }], idempotencyKey: 'same',
    now: 1_350, coinIntervalMs: 100, coinsPerInterval: 3,
  });
  assert.equal(created.status, 'created');
  assert.equal((await db.getUserById('u1')).coins, 11);
  assert.equal((await db.getUserById('u1')).coin_accrual_at, 1_000);
  const replay = await db.chargeAndRecordOpening({
    id: 'opening-2', userId: 'u1', packId: 'spell', cost: 8,
    cards: [{ id: 's2', variant: 'alt' }], idempotencyKey: 'same',
    now: 1_350, coinIntervalMs: 100, coinsPerInterval: 3,
  });
  assert.equal(replay.status, 'replay');
  assert.equal(replay.opening.id, 'opening-1');
  assert.equal((await db.getOpenings('u1')).length, 1);
});

test('D1 starter welcome credit is one-time, preserves legacy accounts, and starts the pocket at zero charges', async () => {
  const fake = new FakeD1();
  const db = new D1Database(fake);
  await db.createUser({ id: 'new', username: null, usernameNorm: null, passwordHash: null, isGuest: true, coins: 0, economyVersion: 1, coinAccrualAt: 1_000, createdAt: 1_000, updatedAt: 1_000 });
  const created = await db.openStarterPack({
    id: 'starter-1', userId: 'new', card: { id: '022', variant: 'normal' },
    idempotencyKey: 'starter-key', now: 10_000, pocketStartAt: 10_000,
  });
  assert.equal(created.status, 'created');
  assert.equal(created.opening.welcome_reward, 100);
  assert.equal((await db.getUserById('new')).coins, 100);
  assert.equal((await db.getUserById('new')).coin_accrual_at, 10_000);

  const replay = await db.openStarterPack({
    id: 'starter-2', userId: 'new', card: { id: '022', variant: 'alt' },
    idempotencyKey: 'starter-key-2', now: 20_000, pocketStartAt: 20_000,
  });
  assert.equal(replay.status, 'replay');
  assert.equal(replay.opening.welcome_reward, 100);
  assert.equal((await db.getUserById('new')).coins, 100);

  await db.createUser({ id: 'legacy', username: null, usernameNorm: null, passwordHash: null, isGuest: true, coins: 55, economyVersion: 0, coinAccrualAt: 1_000, createdAt: 1_000, updatedAt: 1_000 });
  const legacy = await db.openStarterPack({
    id: 'starter-legacy', userId: 'legacy', card: { id: '022', variant: 'normal' },
    idempotencyKey: 'legacy-key', now: 10_000, pocketStartAt: 10_000,
  });
  assert.equal(legacy.status, 'created');
  assert.equal(legacy.opening.welcome_reward, 0);
  assert.equal((await db.getUserById('legacy')).coins, 55);
  assert.equal((await db.getUserById('legacy')).coin_accrual_at, 10_000);
});

test('D1 paid 022 does not unlock the pocket before the free starter milestone', async () => {
  const fake = new FakeD1();
  const db = new D1Database(fake);
  await db.createUser({ id: 'paid', username: null, usernameNorm: null, passwordHash: null, isGuest: true, coins: 20, economyVersion: 1, coinAccrualAt: 1_000, createdAt: 1_000, updatedAt: 1_000 });
  const opening = await db.chargeAndRecordOpening({
    id: 'paid-opening', userId: 'paid', packId: 'spell', cost: 0,
    cards: [{ id: '022', variant: 'normal' }], idempotencyKey: 'paid-key', now: 2_000,
  });
  assert.equal(opening.status, 'created');
  assert.equal((await db.getToraemonStatus('paid')).unlocked, false);
  assert.equal((await db.claimPocket({ userId: 'paid', now: 400_000, intervalMs: 300_000, coinsPerCharge: 10, maxCharges: 3 })).status, 'locked');
});

test('D1 pocket coins stay out of the wallet until claimed and concurrent claims credit once', async () => {
  const db = new D1Database(new FakeD1());
  await db.createUser({
    id: 'u1', username: null, usernameNorm: null, passwordHash: null, isGuest: true,
    coins: 0, coinAccrualAt: 1_000, createdAt: 1_000, updatedAt: 1_000,
  });
  await db.openStarterPack({
    id: 'starter-1', userId: 'u1', card: { id: '022', variant: 'alt' },
    idempotencyKey: 'starter-key', now: 10_000, pocketStartAt: 10_000,
  });

  const now = 10_000 + 30 * 60_000;
  const beforeClaim = await db.settleUser('u1', { now });
  assert.equal(beforeClaim.coins, 100);
  assert.equal(beforeClaim.coin_accrual_at, 10_000);

  const request = { userId: 'u1', now, intervalMs: 300_000, coinsPerCharge: 10, maxCharges: 3 };
  const claims = await Promise.all([db.claimPocket(request), db.claimPocket(request)]);
  assert.deepEqual(claims.map((claim) => claim.status).sort(), ['claimed', 'empty']);
  assert.equal(claims.find((claim) => claim.status === 'claimed').earnedCoins, 30);
  assert.equal((await db.getUserById('u1')).coins, 130);
});

test('D1 Risky Dice locks before owning 025, enforces charge cooldown, and recovers after interval', async () => {
  const db = new D1Database(new FakeD1());
  await db.createUser({
    id: 'dice-u1', username: null, usernameNorm: null, passwordHash: null, isGuest: true,
    coins: 0, coinAccrualAt: 1_000, createdAt: 1_000, updatedAt: 1_000,
  });

  let now = 5_000_000;
  const diceConfig = { intervalMs: 120_000, maxCharges: 5 };
  const rollFn = (luck) => ({ nextLuck: luck + 18, coinBonus: 3, isLucky: true });

  const locked = await db.consumeRiskDice({ userId: 'dice-u1', ownsDice: false, now, diceConfig, rollFn });
  assert.equal(locked.status, 'locked');
  assert.equal(locked.dice.unlocked, false);

  for (let i = 0; i < 5; i += 1) {
    const res = await db.consumeRiskDice({ userId: 'dice-u1', ownsDice: true, now, diceConfig, rollFn });
    assert.equal(res.status, 'rolled');
    assert.equal(res.dice.charges, 4 - i);
  }

  const blocked = await db.consumeRiskDice({ userId: 'dice-u1', ownsDice: true, now, diceConfig, rollFn });
  assert.equal(blocked.status, 'cooldown');
  assert.equal(blocked.dice.charges, 0);

  now += 120_000;
  const recovered = await db.consumeRiskDice({ userId: 'dice-u1', ownsDice: true, now, diceConfig, rollFn });
  assert.equal(recovered.status, 'rolled');
  assert.equal(recovered.user.luck, 100);
  assert.equal(recovered.user.coins, 18);

  // Dark Jade (073) 大凶 windfall (+18 coins) must not be truncated to 5 coins on server!
  now += 120_000;
  const darkJadeRoll = await db.consumeRiskDice({
    userId: 'dice-u1',
    ownsDice: true,
    now,
    diceConfig,
    rollFn: () => ({ nextLuck: 100, coinBonus: 18, isLucky: false }),
  });
  assert.equal(darkJadeRoll.status, 'rolled');
  assert.equal(darkJadeRoll.user.coins, 36);
});

test('D1 milestone pack claim is atomic under concurrent retries and excludes free packs from paid count', async () => {
  const db = new D1Database(new FakeD1());
  await db.createUser({
    id: 'ms-u1', username: null, usernameNorm: null, passwordHash: null, isGuest: true,
    coins: 500, coinAccrualAt: 1_000, createdAt: 1_000, updatedAt: 1_000,
  });
  await db.openStarterPack({
    id: 'st-1', userId: 'ms-u1', card: { id: '022', variant: 'normal' },
    idempotencyKey: 'st-key', now: 2_000, pocketStartAt: 2_000,
  });
  for (let i = 0; i < 10; i += 1) {
    await db.chargeAndRecordOpening({
      id: `p-${i}`, userId: 'ms-u1', packId: 'spell', cost: 20,
      cards: [{ id: '1001', variant: 'normal' }], idempotencyKey: `pk-${i}`, now: 3_000 + i,
    });
  }

  const before = await db.getMilestoneProgress('ms-u1');
  assert.equal(before.paidPacksCount, 10);
  assert.equal(before.ownsPassbook, false);
  assert.equal(before.claimedMilestones.size, 0);

  const claims = await Promise.all([
    db.openMilestonePack({ id: 'm1-a', userId: 'ms-u1', packId: 'milestone-passbook', card: { id: '013', variant: 'normal' }, idempotencyKey: 'mk-a', now: 9_000 }),
    db.openMilestonePack({ id: 'm1-b', userId: 'ms-u1', packId: 'milestone-passbook', card: { id: '013', variant: 'normal' }, idempotencyKey: 'mk-b', now: 9_000 }),
  ]);
  assert.deepEqual(claims.map((c) => c.status).sort(), ['created', 'replay']);

  const after = await db.getMilestoneProgress('ms-u1');
  assert.equal(after.paidPacksCount, 10);
  assert.equal(after.ownsPassbook, true);
  assert.equal(after.claimedMilestones.has('milestone-passbook'), true);
});

test('D1 recovery code redemption is atomic under concurrent retries and credits coins onto the save', async () => {
  const db = new D1Database(new FakeD1());
  await db.createUser({
    id: 'rc-u1', username: null, usernameNorm: null, passwordHash: null,
    isGuest: true, coins: 25, economyVersion: 1, coinAccrualAt: 1_000, createdAt: 1_000, updatedAt: 1_000,
  });
  await db.createUser({
    id: 'rc-u2', username: null, usernameNorm: null, passwordHash: null,
    isGuest: true, coins: 80, economyVersion: 1, coinAccrualAt: 1_000, createdAt: 1_000, updatedAt: 1_000,
  });
  await db.createRecoveryCodes([
    { codeHash: 'hash-500-single', codeHint: 'GIR-****-****-ABCD', coins: 500, tierLabel: '500 J', note: 'test', createdBy: 'Ender', createdAt: 1_500 },
  ]);

  const [r1, r2] = await Promise.all([
    db.redeemRecoveryCode({ codeHash: 'hash-500-single', userId: 'rc-u1', now: 2_000 }),
    db.redeemRecoveryCode({ codeHash: 'hash-500-single', userId: 'rc-u2', now: 2_000 }),
  ]);
  assert.deepEqual([r1.status, r2.status].sort(), ['redeemed', 'used']);

  const u1 = await db.getUserById('rc-u1');
  const u2 = await db.getUserById('rc-u2');
  if (r1.status === 'redeemed') {
    assert.equal(u1.coins, 525);
    assert.equal(u2.coins, 80); // loser untouched!
  } else {
    assert.equal(u2.coins, 580);
    assert.equal(u1.coins, 25); // loser untouched!
  }
});


test('D1 legacy join grant is credited once per account and once per first-edition save', async () => {
  const db = new D1Database(new FakeD1());
  for (const id of ['lg-u1', 'lg-u2']) {
    await db.createUser({
      id, username: null, usernameNorm: null, passwordHash: null,
      isGuest: true, coins: 10, economyVersion: 1, coinAccrualAt: 1_000, createdAt: 1_000, updatedAt: 1_000,
    });
  }
  const first = await db.claimLegacyGrant({ fingerprint: 'fp-a', userId: 'lg-u1', coins: 120, uniqueCards: 9, altCards: 1, now: 2_000 });
  assert.equal(first.status, 'joined');
  assert.equal((await db.getUserById('lg-u1')).coins, 130);

  const sameUser = await db.claimLegacyGrant({ fingerprint: 'fp-b', userId: 'lg-u1', coins: 120, uniqueCards: 9, altCards: 1, now: 2_001 });
  assert.equal(sameUser.status, 'already_joined');
  const samePrint = await db.claimLegacyGrant({ fingerprint: 'fp-a', userId: 'lg-u2', coins: 120, uniqueCards: 9, altCards: 1, now: 2_002 });
  assert.equal(samePrint.status, 'fingerprint_used');
  assert.equal((await db.getUserById('lg-u1')).coins, 130);
  assert.equal((await db.getUserById('lg-u2')).coins, 10);
});

async function d1User(db, id, coins = 50) {
  await db.createUser({ id, username: null, usernameNorm: null, passwordHash: null, isGuest: true, coins, economyVersion: 1, coinAccrualAt: 1, createdAt: 1, updatedAt: 1 });
}

test('D1 applyAdventureMutation: CAS conflict, wallet and collection floors, and all-or-nothing batches', async () => {
  const fake = new FakeD1();
  const db = new D1Database(fake);
  await d1User(db, 'a1', 50);
  const book0 = JSON.stringify({ bookVersion: 2, rev: 4 });
  fake.database.prepare('UPDATE users SET book_json = ? WHERE id = ?').run(book0, 'a1');
  fake.database.prepare("INSERT INTO card_collection (user_id, card_id, variant, copies, created_at, updated_at) VALUES ('a1', 'c1', 'normal', 2, 1, 1)").run();

  assert.equal((await db.applyAdventureMutation({ userId: 'a1', expectedRev: 3, bookJson: '{"rev":5}', coinDelta: 5, now: 2 })).status, 'conflict');
  assert.equal((await db.applyAdventureMutation({ userId: 'a1', expectedBookJson: '{"rev":4}', bookJson: '{"rev":5}', coinDelta: 5, now: 2 })).status, 'conflict');

  const broke = await db.applyAdventureMutation({ userId: 'a1', expectedRev: 4, bookJson: '{"rev":5}', coinDelta: -51, now: 2 });
  assert.deepEqual([broke.status, broke.reason], ['insufficient', 'coins']);
  const short = await db.applyAdventureMutation({
    userId: 'a1', expectedRev: 4, bookJson: '{"rev":5}', coinDelta: 10, now: 2,
    collectionDelta: [{ cardId: 'c2', variant: 'normal', delta: 1 }, { cardId: 'c1', variant: 'normal', delta: -3 }],
  });
  assert.deepEqual([short.status, short.reason], ['insufficient', 'collection']);
  let user = await db.getUserById('a1');
  assert.equal(user.coins, 50);
  assert.equal(user.book_json, book0);
  assert.deepEqual((await db.getCollection('a1')).map((row) => [row.card_id, row.copies]), [['c1', 2]]);

  const ok = await db.applyAdventureMutation({
    userId: 'a1', expectedRev: 4, bookJson: '{"bookVersion":2,"rev":5}', coinDelta: -20, nextLuck: 33, now: 3,
    collectionDelta: [{ cardId: 'c1', variant: 'normal', delta: -2 }, { cardId: 'c2', variant: 'alt', delta: 2 }, { cardId: 'c3', variant: 'normal', delta: 1 }, { cardId: 'c2', variant: 'alt', delta: 1 }],
  });
  assert.equal(ok.status, 'ok');
  assert.equal(ok.user.coins, 30);
  assert.equal(ok.user.luck, 33);
  assert.equal(ok.user.book_json, '{"bookVersion":2,"rev":5}');
  assert.equal(ok.user.book_rev__, undefined);
  assert.deepEqual((await db.getCollection('a1')).map((row) => [row.card_id, row.variant, row.copies]), [['c2', 'alt', 3], ['c3', 'normal', 1]]);

  const diceReset = await db.applyAdventureMutation({ userId: 'a1', expectedBookJson: '{"bookVersion":2,"rev":5}', bookJson: '{"bookVersion":2,"rev":6}', diceAccrualAt: null, now: 4 });
  assert.equal(diceReset.status, 'ok');
  assert.equal(diceReset.user.dice_accrual_at, null);

  // NULL book_json (fresh account) matches expectedRev 0 and expectedBookJson null.
  await d1User(db, 'a2', 0);
  assert.equal((await db.applyAdventureMutation({ userId: 'a2', expectedRev: 0, bookJson: '{"rev":0}', now: 2 })).status, 'ok');
  await d1User(db, 'a3', 0);
  assert.equal((await db.applyAdventureMutation({ userId: 'a3', expectedBookJson: null, bookJson: '{"rev":0}', now: 2 })).status, 'ok');
});

test('D1 applyAdventureMutation lets exactly one of two racing writes through', async () => {
  const fake = new FakeD1();
  const db = new D1Database(fake);
  await d1User(db, 'r1', 0);
  fake.database.prepare("UPDATE users SET book_json = '{\"rev\":1}' WHERE id = 'r1'").run();
  const write = (coins) => db.applyAdventureMutation({
    userId: 'r1', expectedBookJson: '{"rev":1}', bookJson: '{"rev":2}', coinDelta: coins, now: 5,
    collectionDelta: [{ cardId: 'loot', variant: 'normal', delta: 1 }],
  });
  const results = await Promise.all([write(260), write(260)]);
  assert.deepEqual(results.map((result) => result.status).sort(), ['conflict', 'ok']);
  assert.equal((await db.getUserById('r1')).coins, 260);
  assert.deepEqual((await db.getCollection('r1')).map((row) => [row.card_id, row.copies]), [['loot', 1]]);
});

test('D1 pack writes refuse a stale Book! state, charge the v4 net delta, and record every granted card', async () => {
  const fake = new FakeD1();
  const db = new D1Database(fake);
  await d1User(db, 'p1', 30);
  fake.database.prepare("UPDATE users SET book_json = '{\"rev\":1}' WHERE id = 'p1'").run();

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

  const replay = await db.chargeAndRecordOpening({
    id: 'o9', userId: 'p1', packId: 'relic', cost: 10, coinDelta: -10, cards: [{ id: 'c9', variant: 'normal' }],
    idempotencyKey: 'k1', now: 3, bookJson: '{"rev":9}', expectedBookJson: '{"rev":0}',
  });
  assert.equal(replay.status, 'replay');
  assert.equal(replay.opening.id, 'o1');

  const broke = await db.chargeAndRecordOpening({
    id: 'o2', userId: 'p1', packId: 'relic', cost: 10, coinDelta: -46, cards: [{ id: 'c1', variant: 'normal' }],
    idempotencyKey: 'k2', now: 3, bookJson: '{"rev":3}', expectedBookJson: '{"rev":2}',
  });
  assert.equal(broke.status, 'insufficient');
  assert.equal((await db.getUserById('p1')).coins, 45);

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
  assert.equal(user.coins, 45 + 100 + 5);
  assert.equal(user.book_json, '{"rev":3}');
  assert.equal((await db.openStarterPack({ id: 's2', userId: 'p1', card: { id: '022', variant: 'alt' }, idempotencyKey: 'st2', now: 5, pocketStartAt: 5 })).status, 'replay');

  const milestoneStale = await db.openMilestonePack({
    id: 'm1', userId: 'p1', packId: 'milestone-passbook', card: { id: '013', variant: 'normal' }, idempotencyKey: 'ms', now: 5,
    bookJson: '{"rev":4}', expectedBookJson: '{"rev":2}',
  });
  assert.equal(milestoneStale.status, 'stale');
  const milestone = await db.openMilestonePack({
    id: 'm1', userId: 'p1', packId: 'milestone-passbook', cards: [{ id: '013', variant: 'normal' }, { id: 's2', variant: 'normal', bonusFrom: '007' }],
    idempotencyKey: 'ms', now: 5, bookJson: '{"rev":4}', expectedBookJson: '{"rev":3}', nextLuck: 7,
  });
  assert.equal(milestone.status, 'created');
  user = await db.getUserById('p1');
  assert.equal(user.luck, 7);
  assert.equal(user.book_json, '{"rev":4}');
  assert.ok((await db.getCollection('p1')).some((row) => row.card_id === 's2'));
});

test('v5 E2E (Cloudflare D1): full HTTP flow for widgets/interact, preset swap, and first spell pack duel loop', async () => {
  const { readFileSync } = await import('node:fs');
  const { createRuntime } = await import('./shared.mjs');
  const cards = JSON.parse(readFileSync(new URL('../data/cards.json', import.meta.url), 'utf8'));
  const fake = new FakeD1();
  const db = new D1Database(fake);
  const handler = createRuntime({
    db,
    getCards: async () => cards,
    now: () => 5_000_000,
    random: () => 0.2,
  });

  let cookie = '';
  async function req(urlPath, { method = 'GET', body = undefined, headers = {} } = {}) {
    const res = await handler(
      new Request(`https://example.test${urlPath}`, {
        method,
        headers: {
          ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
          ...(cookie ? { Cookie: cookie } : {}),
          ...headers,
        },
        body: body !== undefined ? JSON.stringify(body) : undefined,
      }),
    );
    const setCookie = res.headers.get('set-cookie');
    if (setCookie) cookie = setCookie.split(';')[0];
    return { status: res.status, body: await res.json() };
  }

  const guest = await req('/api/auth/guest', { method: 'POST', body: {} });
  assert.equal(guest.status, 200);
  const userId = guest.body.user.id;
  await req('/api/starter/open', { method: 'POST', headers: { 'Idempotency-Key': 'd1-st' }, body: {} });

  // Grant 049 & 051 & coins and unlock spell pack in D1
  await fake.prepare('UPDATE users SET coins = ? WHERE id = ?').bind(400, userId).run();
  await fake.prepare("INSERT INTO card_collection (user_id, card_id, variant, copies, created_at, updated_at) VALUES (?, '049', 'normal', 1, 1, 1)").bind(userId).run();
  await fake.prepare("INSERT INTO card_collection (user_id, card_id, variant, copies, created_at, updated_at) VALUES (?, '051', 'normal', 1, 1, 1)").bind(userId).run();
  const deckRes = await req('/api/book/deck', { method: 'POST', body: { deck: ['022', '049', '051'], presetId: 'preset_1' } });
  assert.equal(deckRes.status, 200);

  const wRes = await req('/api/widgets/interact', { method: 'POST', body: { cardId: '051', action: 'primary' } });
  assert.equal(wRes.status, 200);
  assert.ok(wRes.body.session.adventure.activeBuffs.some((b) => b.cardId === '049'));

  const row = await db.getUserById(userId);
  const book = JSON.parse(row.book_json);
  book.unlockedPacks = ['relic', 'adventure', 'spell'];
  book.firstSpellPackOpened = false;
  book.firstSpellDuelCompleted = false;
  await fake.prepare('UPDATE users SET book_json = ? WHERE id = ?').bind(JSON.stringify(book), userId).run();

  const sp = await req('/api/packs/spell/open', { method: 'POST', headers: { 'Idempotency-Key': 'd1-sp1' }, body: {} });
  assert.equal(sp.status, 200);
  assert.deepEqual(sp.body.cards.map((c) => c.id), ['1015', '1021', '1039']);
  assert.equal(sp.body.session.adventure.eventGauge.spotlightActive, true);

  const intro = await req('/api/events/trigger', { method: 'POST', body: { interactive: true } });
  assert.equal(intro.status, 200);
  assert.equal(intro.body.journey.storyId, 'story_bisky_trial');
  assert.equal(intro.body.event.id, 'story_bisky_trial');
  assert.equal(intro.body.battle, null);

  const introChoice = await req('/api/event/choose', { method: 'POST', body: { choiceId: 'greet' } });
  assert.equal(introChoice.status, 200);
  assert.equal(introChoice.body.ended, true);
  assert.equal(introChoice.body.battle, null);

  const collector = await req('/api/events/trigger', { method: 'POST', body: { interactive: true } });
  assert.equal(collector.status, 200);
  assert.equal(collector.body.journey.meetingId, 'collector');
  assert.equal(collector.body.event.id, 'arena_meet_collector');
  assert.equal(collector.body.battle, null);

  const meetingChoice = await req('/api/event/choose', { method: 'POST', body: { choiceId: 'reply_0' } });
  assert.equal(meetingChoice.status, 200);
  assert.equal(meetingChoice.body.ended, true);
  assert.equal(meetingChoice.body.battle, null);

  const accepted = await req('/api/arena/accept', {
    method: 'POST',
    body: { npcId: 'arrogant_riverbank_collector' },
  });
  assert.equal(accepted.status, 200);
  assert.equal(accepted.body.battle.name, '河滩上的傲慢集卡客');
  assert.equal(accepted.body.battle.pouch.cards.length, 3);

  const peek = await req('/api/battle/action', { method: 'POST', body: { kind: 'spell', spellId: '1015' } });
  assert.equal(peek.status, 200);
  const rob = await req('/api/battle/action', { method: 'POST', body: { kind: 'spell', spellId: '1021', targetPouchIndex: 0 } });
  assert.equal(rob.status, 200);
  assert.equal(rob.body.ended, false);
  const esc = await req('/api/battle/action', { method: 'POST', body: { kind: 'spell', spellId: '1039' } });
  assert.equal(esc.status, 200);
  assert.equal(esc.body.ended, true);
  assert.equal(esc.body.outcome.result, 'escaped');
  assert.ok(esc.body.outcome.cards.length >= 1);
});
