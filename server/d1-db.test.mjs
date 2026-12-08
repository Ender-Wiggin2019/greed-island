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
