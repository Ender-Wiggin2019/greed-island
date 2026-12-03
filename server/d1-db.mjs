import { expiredGuestSql, STARTER_CARD_ID, computePocketClaim } from './shared.mjs';
/* Cloudflare D1 implementation of the database interface used by shared.mjs. */

function userRow(row) {
  return row ? { ...row } : null;
}

function resultChanges(result) {
  return Number(result?.meta?.changes ?? 0);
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

export class D1Database {
  constructor(db) {
    this.db = db;
  }

  async purgeExpiredGuests(cutoff, now) {
    await this.db.prepare(expiredGuestSql).bind(cutoff, now).run();
  }

  async createUser(user) {
    await this.db.prepare(`
      INSERT INTO users (id, username, username_norm, password_hash, is_guest, coins, coin_accrual_at, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).bind(user.id, user.username, user.usernameNorm, user.passwordHash, user.isGuest ? 1 : 0, user.coins, user.coinAccrualAt, user.createdAt, user.updatedAt).run();
  }

  async getUserById(id) {
    return userRow(await this.db.prepare('SELECT * FROM users WHERE id = ?').bind(id).first());
  }

  async getUserByUsername(usernameNorm) {
    return userRow(await this.db.prepare('SELECT * FROM users WHERE username_norm = ? AND is_guest = 0').bind(usernameNorm).first());
  }

  async convertGuestToAccount({ userId, username, usernameNorm, passwordHash, updatedAt }) {
    const result = await this.db.prepare(`
      UPDATE users SET username = ?, username_norm = ?, password_hash = ?, is_guest = 0, updated_at = ?
      WHERE id = ? AND is_guest = 1
    `).bind(username, usernameNorm, passwordHash, updatedAt, userId).run();
    return resultChanges(result) === 1;
  }

  async createSession({ tokenHash, userId, expiresAt, createdAt }) {
    await this.db.prepare('INSERT INTO sessions (token_hash, user_id, expires_at, created_at) VALUES (?, ?, ?, ?)').bind(tokenHash, userId, expiresAt, createdAt).run();
  }

  async getSession(tokenHash) {
    return await this.db.prepare('SELECT * FROM sessions WHERE token_hash = ?').bind(tokenHash).first() ?? null;
  }

  async deleteSession(tokenHash) {
    await this.db.prepare('DELETE FROM sessions WHERE token_hash = ?').bind(tokenHash).run();
  }

  async settleUser(userId, { now, coinIntervalMs, coinsPerInterval }) {
    if (!Number.isFinite(Number(coinsPerInterval)) || Number(coinsPerInterval) <= 0) {
      const user = userRow(await this.db.prepare('SELECT * FROM users WHERE id = ?').bind(userId).first());
      if (!user) throw new Error('user not found');
      return user;
    }
    const earned = earnedExpression();
    const elapsed = elapsedExpression();
    const update = this.db.prepare(`
      UPDATE users
      SET coins = coins + ${earned}, coin_accrual_at = coin_accrual_at + ${elapsed}, updated_at = ?
      WHERE id = ?
    `).bind(now, now, coinIntervalMs, coinsPerInterval, now, now, coinIntervalMs, coinIntervalMs, now, userId);
    const select = this.db.prepare('SELECT * FROM users WHERE id = ?').bind(userId);
    const results = await this.db.batch([update, select]);
    if (resultChanges(results[0]) !== 1 || !results[1]?.results?.[0]) throw new Error('user not found');
    return userRow(results[1].results[0]);
  }

  async chargeAndRecordOpening({ id, userId, packId, cost, cards, idempotencyKey, now, coinIntervalMs, coinsPerInterval }) {
    const update = (!Number.isFinite(Number(coinsPerInterval)) || Number(coinsPerInterval) <= 0)
      ? this.db.prepare(`
          UPDATE users
          SET coins = coins - ?, updated_at = ?
          WHERE id = ?
            AND coins >= ?
            AND NOT EXISTS (SELECT 1 FROM pack_openings WHERE user_id = ? AND idempotency_key = ?)
        `).bind(cost, now, userId, cost, userId, idempotencyKey)
      : (() => {
          const earned = earnedExpression();
          const elapsed = elapsedExpression();
          return this.db.prepare(`
            UPDATE users
            SET coins = coins + ${earned} - ?, coin_accrual_at = coin_accrual_at + ${elapsed}, updated_at = ?
            WHERE id = ?
              AND coins + ${earned} >= ?
              AND NOT EXISTS (SELECT 1 FROM pack_openings WHERE user_id = ? AND idempotency_key = ?)
          `).bind(
            now, now, coinIntervalMs, coinsPerInterval, cost,
            now, now, coinIntervalMs, coinIntervalMs, now,
            userId,
            now, now, coinIntervalMs, coinsPerInterval, cost,
            userId, idempotencyKey,
          );
        })();
    const insert = this.db.prepare(`
      INSERT INTO pack_openings (id, user_id, pack_id, cost, cards_json, idempotency_key, created_at)
      SELECT ?, ?, ?, ?, ?, ?, ? WHERE changes() = 1
    `).bind(id, userId, packId, cost, JSON.stringify(cards), idempotencyKey, now);
    const collection = cards.map((card) => this.db.prepare(`
      INSERT INTO card_collection (user_id, card_id, variant, copies, created_at, updated_at)
      SELECT ?, ?, ?, 1, ?, ?
      WHERE EXISTS (SELECT 1 FROM pack_openings WHERE id = ? AND user_id = ? AND idempotency_key = ?)
      ON CONFLICT(user_id, card_id, variant) DO UPDATE SET copies = copies + 1, updated_at = excluded.updated_at
    `).bind(userId, String(card.id), card.variant, now, now, id, userId, idempotencyKey));
    try {
      const results = await this.db.batch([update, insert, ...collection]);
      if (resultChanges(results[0]) !== 1) {
        const existing = await this.db.prepare('SELECT * FROM pack_openings WHERE user_id = ? AND idempotency_key = ?').bind(userId, idempotencyKey).first();
        if (existing) return existing.pack_id === packId && Number(existing.cost) === Number(cost)
          ? { status: 'replay', opening: existing }
          : { status: 'conflict', opening: existing };
        return { status: 'insufficient' };
      }
      const opening = await this.db.prepare('SELECT * FROM pack_openings WHERE id = ?').bind(id).first();
      return { status: 'created', opening };
    } catch (error) {
      const existing = await this.db.prepare('SELECT * FROM pack_openings WHERE user_id = ? AND idempotency_key = ?').bind(userId, idempotencyKey).first();
      if (existing) return existing.pack_id === packId && Number(existing.cost) === Number(cost)
        ? { status: 'replay', opening: existing }
        : { status: 'conflict', opening: existing };
      throw error;
    }
  }

  async getToraemonStatus(userId) {
    const [cardsRes, starterRow] = await Promise.all([
      this.db.prepare('SELECT variant, copies FROM card_collection WHERE user_id = ? AND card_id = ? AND copies > 0').bind(userId, STARTER_CARD_ID).all(),
      this.db.prepare("SELECT 1 AS ok FROM pack_openings WHERE user_id = ? AND pack_id = 'starter' LIMIT 1").bind(userId).first(),
    ]);
    const rows = cardsRes.results ?? [];
    const hasStarter = Boolean(starterRow);
    const hasAlt = rows.some((row) => row.variant === 'alt');
    const hasNormal = rows.some((row) => row.variant === 'normal');
    return {
      unlocked: hasStarter || hasAlt || hasNormal,
      hasStarter,
      variant: hasAlt ? 'alt' : hasNormal ? 'normal' : null,
    };
  }

  async openStarterPack({ id, userId, card, idempotencyKey, now, pocketStartAt }) {
    const existingStarter = await this.db.prepare("SELECT * FROM pack_openings WHERE user_id = ? AND pack_id = 'starter' LIMIT 1").bind(userId).first();
    if (existingStarter) return { status: 'replay', opening: existingStarter };

    const existingKey = await this.db.prepare('SELECT * FROM pack_openings WHERE user_id = ? AND idempotency_key = ?').bind(userId, idempotencyKey).first();
    if (existingKey) {
      return existingKey.pack_id === 'starter'
        ? { status: 'replay', opening: existingKey }
        : { status: 'conflict', opening: existingKey };
    }

    const insert = this.db.prepare(`
      INSERT INTO pack_openings (id, user_id, pack_id, cost, cards_json, idempotency_key, created_at)
      SELECT ?, ?, 'starter', 0, ?, ?, ?
      WHERE NOT EXISTS (SELECT 1 FROM pack_openings WHERE user_id = ? AND pack_id = 'starter')
    `).bind(id, userId, JSON.stringify([card]), idempotencyKey, now, userId);

    const upsert = this.db.prepare(`
      INSERT INTO card_collection (user_id, card_id, variant, copies, created_at, updated_at)
      SELECT ?, ?, ?, 1, ?, ?
      WHERE EXISTS (SELECT 1 FROM pack_openings WHERE id = ? AND user_id = ?)
      ON CONFLICT(user_id, card_id, variant) DO UPDATE SET copies = copies + 1, updated_at = excluded.updated_at
    `).bind(userId, String(card.id), card.variant, now, now, id, userId);

    const updateClock = this.db.prepare(`
      UPDATE users SET coin_accrual_at = ?, updated_at = ?
      WHERE id = ? AND EXISTS (SELECT 1 FROM pack_openings WHERE id = ? AND user_id = ?)
    `).bind(pocketStartAt, now, userId, id, userId);

    try {
      const results = await this.db.batch([insert, upsert, updateClock]);
      if (resultChanges(results[0]) !== 1) {
        const winner = await this.db.prepare("SELECT * FROM pack_openings WHERE user_id = ? AND pack_id = 'starter' LIMIT 1").bind(userId).first();
        if (winner) return { status: 'replay', opening: winner };
      }
      const opening = await this.db.prepare('SELECT * FROM pack_openings WHERE id = ?').bind(id).first();
      return { status: 'created', opening };
    } catch (error) {
      const winner = await this.db.prepare("SELECT * FROM pack_openings WHERE user_id = ? AND pack_id = 'starter' LIMIT 1").bind(userId).first();
      if (winner) return { status: 'replay', opening: winner };
      throw error;
    }
  }

  async claimPocket({ userId, now, intervalMs, coinsPerCharge, maxCharges }) {
    const user = userRow(await this.db.prepare('SELECT * FROM users WHERE id = ?').bind(userId).first());
    if (!user) throw new Error('user not found');
    const status = await this.getToraemonStatus(userId);
    if (!status.unlocked) return { status: 'locked', charges: 0, earnedCoins: 0, user };

    const claim = computePocketClaim({
      unlocked: true,
      pocketAccrualAt: Number(user.coin_accrual_at),
      now,
      intervalMs,
      coinsPerCharge,
      maxCharges,
    });
    if (!claim.claimed) return { status: 'empty', charges: 0, earnedCoins: 0, user };

    const update = this.db.prepare(`
      UPDATE users
      SET coins = coins + ?, coin_accrual_at = ?, updated_at = ?
      WHERE id = ? AND coin_accrual_at = ?
    `).bind(claim.earnedCoins, claim.nextAccrualAt, now, userId, Number(user.coin_accrual_at));
    const select = this.db.prepare('SELECT * FROM users WHERE id = ?').bind(userId);
    const results = await this.db.batch([update, select]);
    const updated = userRow(results[1]?.results?.[0] ?? user);
    if (resultChanges(results[0]) !== 1) {
      return { status: 'empty', charges: 0, earnedCoins: 0, user: updated };
    }
    return { status: 'claimed', charges: claim.charges, earnedCoins: claim.earnedCoins, user: updated };
  }

  async getCollection(userId) {
    const result = await this.db.prepare('SELECT * FROM card_collection WHERE user_id = ? ORDER BY card_id, variant').bind(userId).all();
    return result.results ?? [];
  }

  async getOpenings(userId) {
    const result = await this.db.prepare('SELECT * FROM pack_openings WHERE user_id = ? ORDER BY created_at DESC').bind(userId).all();
    return result.results ?? [];
  }

  async getAdminStatsData() {
    const [usersRes, openingsRes, collectionsRes] = await this.db.batch([
      this.db.prepare('SELECT id, username, username_norm, is_guest, coins, coin_accrual_at, created_at, updated_at FROM users ORDER BY created_at DESC'),
      this.db.prepare('SELECT id, user_id, pack_id, cost, cards_json, created_at FROM pack_openings ORDER BY created_at DESC'),
      this.db.prepare('SELECT user_id, card_id, variant, copies FROM card_collection'),
    ]);
    return {
      users: usersRes.results ?? [],
      openings: openingsRes.results ?? [],
      collections: collectionsRes.results ?? [],
    };
  }
}

