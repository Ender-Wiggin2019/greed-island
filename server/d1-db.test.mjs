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

test('D1 Risky Dice enforces charge cooldown and recovers after interval', async () => {
  const db = new D1Database(new FakeD1());
  await db.createUser({
    id: 'dice-u1', username: null, usernameNorm: null, passwordHash: null, isGuest: true,
    coins: 0, coinAccrualAt: 1_000, createdAt: 1_000, updatedAt: 1_000,
  });

  let now = 5_000_000;
  const diceConfig = { intervalMs: 180_000, maxCharges: 3 };
  const rollFn = (luck) => ({ nextLuck: luck + 12, coinBonus: 2, isLucky: true });

  for (let i = 0; i < 3; i += 1) {
    const res = await db.consumeRiskDice({ userId: 'dice-u1', ownsDice: false, now, diceConfig, rollFn });
    assert.equal(res.status, 'rolled');
    assert.equal(res.dice.charges, 2 - i);
  }

  const blocked = await db.consumeRiskDice({ userId: 'dice-u1', ownsDice: false, now, diceConfig, rollFn });
  assert.equal(blocked.status, 'cooldown');
  assert.equal(blocked.dice.charges, 0);

  now += 180_000;
  const recovered = await db.consumeRiskDice({ userId: 'dice-u1', ownsDice: false, now, diceConfig, rollFn });
  assert.equal(recovered.status, 'rolled');
  assert.equal(recovered.user.luck, 48);
  assert.equal(recovered.user.coins, 8);
});

