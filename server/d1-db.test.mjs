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

test('D1 adapter matches charge, replay, and period settlement semantics', async () => {
  const fake = new FakeD1();
  const db = new D1Database(fake);
  await db.createUser({ id: 'u1', username: null, usernameNorm: null, passwordHash: null, isGuest: true, coins: 0, coinAccrualAt: 1_000, createdAt: 1_000, updatedAt: 1_000 });
  const settled = await db.settleUser('u1', { now: 1_350, coinIntervalMs: 100, coinsPerInterval: 3 });
  assert.equal(settled.coins, 9);
  assert.equal(settled.coin_accrual_at, 1_300);
  const created = await db.chargeAndRecordOpening({
    id: 'opening-1', userId: 'u1', packId: 'spell', cost: 9,
    cards: [{ id: 's1', variant: 'normal' }], idempotencyKey: 'same',
    now: 1_350, coinIntervalMs: 100, coinsPerInterval: 3,
  });
  assert.equal(created.status, 'created');
  const replay = await db.chargeAndRecordOpening({
    id: 'opening-2', userId: 'u1', packId: 'spell', cost: 9,
    cards: [{ id: 's2', variant: 'alt' }], idempotencyKey: 'same',
    now: 1_350, coinIntervalMs: 100, coinsPerInterval: 3,
  });
  assert.equal(replay.status, 'replay');
  assert.equal(replay.opening.id, 'opening-1');
  assert.equal((await db.getOpenings('u1')).length, 1);
});

