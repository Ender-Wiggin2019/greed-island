import { expiredGuestSql, STARTER_CARD_ID, computePocketClaim } from './shared.mjs';
import { DatabaseSync } from 'node:sqlite';
import { SCHEMA_SQL } from './schema.mjs';

function asUser(row) {
  return row ? { ...row } : null;
}

function transaction(db, callback) {
  db.exec('BEGIN IMMEDIATE');
  try {
    const result = callback();
    db.exec('COMMIT');
    return result;
  } catch (error) {
    try { db.exec('ROLLBACK'); } catch { /* preserve original error */ }
    throw error;
  }
}

function periodsExpression() {
  return '(CASE WHEN ? > coin_accrual_at THEN CAST((? - coin_accrual_at) / ? AS INTEGER) ELSE 0 END)';
}

function earnedExpression() {
  return `(${periodsExpression()} * ?)`;
}

function elapsedExpression() {
  return `(${periodsExpression()} * ?)`;
}

export class NodeDatabase {
  constructor(path = ':memory:') {
    this.db = new DatabaseSync(path);
    this.db.exec('PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 5000; PRAGMA journal_mode = WAL;');
    this.db.exec(SCHEMA_SQL);
  }

  close() {
    this.db.close();
  }

  async purgeExpiredGuests(cutoff, now) {
    this.db.prepare(expiredGuestSql).run(cutoff, now);
  }

  async createUser(user) {
    this.db.prepare(`
      INSERT INTO users (id, username, username_norm, password_hash, is_guest, coins, coin_accrual_at, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(user.id, user.username, user.usernameNorm, user.passwordHash, user.isGuest ? 1 : 0, user.coins, user.coinAccrualAt, user.createdAt, user.updatedAt);
  }

  async getUserById(id) {
    return asUser(this.db.prepare('SELECT * FROM users WHERE id = ?').get(id));
  }

  async getUserByUsername(usernameNorm) {
    return asUser(this.db.prepare('SELECT * FROM users WHERE username_norm = ? AND is_guest = 0').get(usernameNorm));
  }

  async convertGuestToAccount({ userId, username, usernameNorm, passwordHash, updatedAt }) {
    const result = this.db.prepare(`
      UPDATE users SET username = ?, username_norm = ?, password_hash = ?, is_guest = 0, updated_at = ?
      WHERE id = ? AND is_guest = 1
    `).run(username, usernameNorm, passwordHash, updatedAt, userId);
    return result.changes === 1;
  }

  async createSession({ tokenHash, userId, expiresAt, createdAt }) {
    this.db.prepare('INSERT INTO sessions (token_hash, user_id, expires_at, created_at) VALUES (?, ?, ?, ?)').run(tokenHash, userId, expiresAt, createdAt);
  }

  async getSession(tokenHash) {
    return this.db.prepare('SELECT * FROM sessions WHERE token_hash = ?').get(tokenHash) ?? null;
  }

  async deleteSession(tokenHash) {
    this.db.prepare('DELETE FROM sessions WHERE token_hash = ?').run(tokenHash);
  }

  async settleUser(userId, { now, coinIntervalMs, coinsPerInterval }) {
    if (!Number.isFinite(Number(coinsPerInterval)) || Number(coinsPerInterval) <= 0) {
      const user = asUser(this.db.prepare('SELECT * FROM users WHERE id = ?').get(userId));
      if (!user) throw new Error('user not found');
      return user;
    }
    return transaction(this.db, () => {
      const earned = earnedExpression();
      const elapsed = elapsedExpression();
      const result = this.db.prepare(`
        UPDATE users
        SET coins = coins + ${earned},
            coin_accrual_at = coin_accrual_at + ${elapsed},
            updated_at = ?
        WHERE id = ?
      `).run(now, now, coinIntervalMs, coinsPerInterval, now, now, coinIntervalMs, coinIntervalMs, now, userId);
      if (result.changes !== 1) throw new Error('user not found');
      return asUser(this.db.prepare('SELECT * FROM users WHERE id = ?').get(userId));
    });
  }

  async chargeAndRecordOpening({ id, userId, packId, cost, cards, idempotencyKey, now, coinIntervalMs, coinsPerInterval }) {
    return transaction(this.db, () => {
      const existing = this.db.prepare('SELECT * FROM pack_openings WHERE user_id = ? AND idempotency_key = ?').get(userId, idempotencyKey);
      if (existing) return existing.pack_id === packId && Number(existing.cost) === Number(cost)
        ? { status: 'replay', opening: existing }
        : { status: 'conflict', opening: existing };

      let result;
      if (!Number.isFinite(Number(coinsPerInterval)) || Number(coinsPerInterval) <= 0) {
        result = this.db.prepare(`
          UPDATE users
          SET coins = coins - ?, updated_at = ?
          WHERE id = ?
            AND coins >= ?
            AND NOT EXISTS (SELECT 1 FROM pack_openings WHERE user_id = ? AND idempotency_key = ?)
        `).run(cost, now, userId, cost, userId, idempotencyKey);
      } else {
        const earned = earnedExpression();
        const elapsed = elapsedExpression();
        result = this.db.prepare(`
          UPDATE users
          SET coins = coins + ${earned} - ?,
              coin_accrual_at = coin_accrual_at + ${elapsed},
              updated_at = ?
          WHERE id = ?
            AND coins + ${earned} >= ?
            AND NOT EXISTS (SELECT 1 FROM pack_openings WHERE user_id = ? AND idempotency_key = ?)
        `).run(
          now, now, coinIntervalMs, coinsPerInterval, cost,
          now, now, coinIntervalMs, coinIntervalMs, now,
          userId,
          now, now, coinIntervalMs, coinsPerInterval, cost,
          userId, idempotencyKey,
        );
      }
      if (result.changes !== 1) return { status: 'insufficient' };

      const hadToraemon = Boolean(
        this.db.prepare('SELECT 1 FROM card_collection WHERE user_id = ? AND card_id = ? AND copies > 0 LIMIT 1').get(userId, STARTER_CARD_ID) ||
        this.db.prepare("SELECT 1 FROM pack_openings WHERE user_id = ? AND pack_id = 'starter' LIMIT 1").get(userId),
      );

      this.db.prepare(`
        INSERT INTO pack_openings (id, user_id, pack_id, cost, cards_json, idempotency_key, created_at)
        VALUES (?, ?, ?, ?, ?, ?, ?)
      `).run(id, userId, packId, cost, JSON.stringify(cards), idempotencyKey, now);
      const upsert = this.db.prepare(`
        INSERT INTO card_collection (user_id, card_id, variant, copies, created_at, updated_at)
        VALUES (?, ?, ?, 1, ?, ?)
        ON CONFLICT(user_id, card_id, variant) DO UPDATE SET copies = copies + 1, updated_at = excluded.updated_at
      `);
      for (const card of cards) upsert.run(userId, String(card.id), card.variant, now, now);

      if (!hadToraemon && cards.some((card) => String(card.id) === STARTER_CARD_ID)) {
        this.db.prepare('UPDATE users SET coin_accrual_at = ?, updated_at = ? WHERE id = ?').run(now, now, userId);
      }
      return { status: 'created', opening: this.db.prepare('SELECT * FROM pack_openings WHERE id = ?').get(id) };
    });
  }

  async getToraemonStatus(userId) {
    const rows = this.db.prepare('SELECT variant, copies FROM card_collection WHERE user_id = ? AND card_id = ? AND copies > 0').all(userId, STARTER_CARD_ID);
    const hasStarter = Boolean(this.db.prepare("SELECT 1 FROM pack_openings WHERE user_id = ? AND pack_id = 'starter' LIMIT 1").get(userId));
    const hasAlt = rows.some((row) => row.variant === 'alt');
    const hasNormal = rows.some((row) => row.variant === 'normal');
    return {
      unlocked: hasStarter || hasAlt || hasNormal,
      hasStarter,
      variant: hasAlt ? 'alt' : hasNormal ? 'normal' : null,
    };
  }

  async openStarterPack({ id, userId, card, idempotencyKey, now, pocketStartAt }) {
    return transaction(this.db, () => {
      const existingStarter = this.db.prepare("SELECT * FROM pack_openings WHERE user_id = ? AND pack_id = 'starter' LIMIT 1").get(userId);
      if (existingStarter) return { status: 'replay', opening: existingStarter };

      const existingKey = this.db.prepare('SELECT * FROM pack_openings WHERE user_id = ? AND idempotency_key = ?').get(userId, idempotencyKey);
      if (existingKey) {
        return existingKey.pack_id === 'starter'
          ? { status: 'replay', opening: existingKey }
          : { status: 'conflict', opening: existingKey };
      }

      const user = asUser(this.db.prepare('SELECT * FROM users WHERE id = ?').get(userId));
      if (!user) throw new Error('user not found');

      this.db.prepare(`
        INSERT INTO pack_openings (id, user_id, pack_id, cost, cards_json, idempotency_key, created_at)
        VALUES (?, ?, 'starter', 0, ?, ?, ?)
      `).run(id, userId, JSON.stringify([card]), idempotencyKey, now);

      this.db.prepare(`
        INSERT INTO card_collection (user_id, card_id, variant, copies, created_at, updated_at)
        VALUES (?, ?, ?, 1, ?, ?)
        ON CONFLICT(user_id, card_id, variant) DO UPDATE SET copies = copies + 1, updated_at = excluded.updated_at
      `).run(userId, String(card.id), card.variant, now, now);

      this.db.prepare('UPDATE users SET coin_accrual_at = ?, updated_at = ? WHERE id = ?').run(pocketStartAt, now, userId);

      return { status: 'created', opening: this.db.prepare('SELECT * FROM pack_openings WHERE id = ?').get(id) };
    });
  }

  async claimPocket({ userId, now, intervalMs, coinsPerCharge, maxCharges }) {
    return transaction(this.db, () => {
      const user = asUser(this.db.prepare('SELECT * FROM users WHERE id = ?').get(userId));
      if (!user) throw new Error('user not found');
      const unlocked = Boolean(
        this.db.prepare('SELECT 1 FROM card_collection WHERE user_id = ? AND card_id = ? AND copies > 0 LIMIT 1').get(userId, STARTER_CARD_ID) ||
        this.db.prepare("SELECT 1 FROM pack_openings WHERE user_id = ? AND pack_id = 'starter' LIMIT 1").get(userId),
      );
      if (!unlocked) return { status: 'locked', charges: 0, earnedCoins: 0, user };

      const claim = computePocketClaim({
        unlocked: true,
        pocketAccrualAt: Number(user.coin_accrual_at),
        now,
        intervalMs,
        coinsPerCharge,
        maxCharges,
      });
      if (!claim.claimed) return { status: 'empty', charges: 0, earnedCoins: 0, user };

      this.db.prepare('UPDATE users SET coins = coins + ?, coin_accrual_at = ?, updated_at = ? WHERE id = ?')
        .run(claim.earnedCoins, claim.nextAccrualAt, now, userId);
      const updated = asUser(this.db.prepare('SELECT * FROM users WHERE id = ?').get(userId));
      return { status: 'claimed', charges: claim.charges, earnedCoins: claim.earnedCoins, user: updated };
    });
  }

  async getCollection(userId) {
    return this.db.prepare('SELECT * FROM card_collection WHERE user_id = ? ORDER BY card_id, variant').all(userId);
  }

  async getOpenings(userId) {
    return this.db.prepare('SELECT * FROM pack_openings WHERE user_id = ? ORDER BY created_at DESC').all(userId);
  }

  async getAdminStatsData() {
    const users = this.db.prepare('SELECT id, username, username_norm, is_guest, coins, coin_accrual_at, created_at, updated_at FROM users ORDER BY created_at DESC').all();
    const openings = this.db.prepare('SELECT id, user_id, pack_id, cost, cards_json, created_at FROM pack_openings ORDER BY created_at DESC').all();
    const collections = this.db.prepare('SELECT user_id, card_id, variant, copies FROM card_collection').all();
    return { users, openings, collections };
  }
}

