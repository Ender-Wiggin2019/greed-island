import { ECONOMY_VERSION, STARTER_WELCOME_COINS, expiredGuestSql, STARTER_CARD_ID, computePocketClaim, computeDiceConsume } from './shared.mjs';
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

export class NodeDatabase {
  constructor(path = ':memory:') {
    this.db = new DatabaseSync(path);
    this.db.exec('PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 5000; PRAGMA journal_mode = WAL;');
    this.db.exec(SCHEMA_SQL);
    this.ensureCompatibilityColumns();
  }

  ensureCompatibilityColumns() {
    transaction(this.db, () => {
      const addIfMissing = (table, column, definition) => {
        const columns = this.db.prepare(`PRAGMA table_info(${table})`).all();
        if (columns.some((entry) => entry.name === column)) return;
        this.db.exec(`ALTER TABLE ${table} ADD COLUMN ${column} ${definition}`);
      };
      // Existing installations keep their balances and are intentionally marked
      // as pre-welcome-credit accounts.
      addIfMissing('users', 'economy_version', 'INTEGER NOT NULL DEFAULT 0');
      addIfMissing('users', 'luck', 'INTEGER NOT NULL DEFAULT 0 CHECK (luck >= 0 AND luck <= 100)');
      addIfMissing('users', 'dice_accrual_at', 'INTEGER');
      addIfMissing('users', 'book_json', 'TEXT');
      addIfMissing('pack_openings', 'welcome_reward', 'INTEGER NOT NULL DEFAULT 0 CHECK (welcome_reward >= 0)');
      addIfMissing('pack_openings', 'meta_json', 'TEXT');
    });
  }

  close() {
    this.db.close();
  }

  async purgeExpiredGuests(cutoff, now) {
    this.db.prepare(expiredGuestSql).run(cutoff, now);
  }

  async createUser(user) {
    this.db.prepare(`
      INSERT INTO users (id, username, username_norm, password_hash, is_guest, coins, coin_accrual_at, economy_version, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(user.id, user.username, user.usernameNorm, user.passwordHash, user.isGuest ? 1 : 0, user.coins, user.coinAccrualAt, user.economyVersion ?? ECONOMY_VERSION, user.createdAt, user.updatedAt);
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

  async settleUser(userId) {
    const user = asUser(this.db.prepare('SELECT * FROM users WHERE id = ?').get(userId));
    if (!user) throw new Error('user not found');
    return user;
  }

  async getOpeningByIdempotency(userId, idempotencyKey) {
    return this.db.prepare('SELECT * FROM pack_openings WHERE user_id = ? AND idempotency_key = ?').get(userId, idempotencyKey) ?? null;
  }

  async chargeAndRecordOpening({ id, userId, packId, cost, coinGain = 0, cards, idempotencyKey, now, nextLuck = undefined, bookJson = undefined, metaJson = undefined }) {
    return transaction(this.db, () => {
      const existing = this.db.prepare('SELECT * FROM pack_openings WHERE user_id = ? AND idempotency_key = ?').get(userId, idempotencyKey);
      if (existing) return existing.pack_id === packId
        ? { status: 'replay', opening: existing }
        : { status: 'conflict', opening: existing };

      const hasNextLuck = Number.isFinite(Number(nextLuck));
      const safeLuck = hasNextLuck ? Math.max(0, Math.min(100, Math.round(Number(nextLuck)))) : null;
      const safeGain = Math.max(0, Math.floor(Number(coinGain) || 0));
      const netDelta = safeGain - cost;
      const sets = ['coins = coins + ?', 'updated_at = ?'];
      const params = [netDelta, now];
      if (hasNextLuck) {
        sets.push('luck = ?');
        params.push(safeLuck);
      }
      if (bookJson !== undefined) {
        sets.push('book_json = ?');
        params.push(bookJson);
      }
      params.push(userId, cost, userId, idempotencyKey);
      const result = this.db.prepare(`
        UPDATE users
        SET ${sets.join(', ')}
        WHERE id = ?
          AND coins >= ?
          AND NOT EXISTS (SELECT 1 FROM pack_openings WHERE user_id = ? AND idempotency_key = ?)
      `).run(...params);
      if (result.changes !== 1) return { status: 'insufficient' };

      this.db.prepare(`
        INSERT INTO pack_openings (id, user_id, pack_id, cost, cards_json, idempotency_key, meta_json, created_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?)
      `).run(id, userId, packId, cost, JSON.stringify(cards), idempotencyKey, metaJson ?? null, now);
      const upsert = this.db.prepare(`
        INSERT INTO card_collection (user_id, card_id, variant, copies, created_at, updated_at)
        VALUES (?, ?, ?, 1, ?, ?)
        ON CONFLICT(user_id, card_id, variant) DO UPDATE SET copies = copies + 1, updated_at = excluded.updated_at
      `);
      for (const card of cards) upsert.run(userId, String(card.id), card.variant, now, now);
      return { status: 'created', opening: this.db.prepare('SELECT * FROM pack_openings WHERE id = ?').get(id) };
    });
  }

  async getToraemonStatus(userId) {
    const rows = this.db.prepare('SELECT variant, copies FROM card_collection WHERE user_id = ? AND card_id = ? AND copies > 0').all(userId, STARTER_CARD_ID);
    const hasStarter = Boolean(this.db.prepare("SELECT 1 FROM pack_openings WHERE user_id = ? AND pack_id = 'starter' LIMIT 1").get(userId));
    const hasAlt = rows.some((row) => row.variant === 'alt');
    const hasNormal = rows.some((row) => row.variant === 'normal');
    return {
      unlocked: hasStarter,
      hasStarter,
      variant: hasAlt ? 'alt' : hasNormal ? 'normal' : null,
    };
  }

  async openStarterPack({ id, userId, card, idempotencyKey, now, pocketStartAt, bookJson = undefined }) {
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
      const welcomeReward = Number(user.economy_version) === ECONOMY_VERSION ? STARTER_WELCOME_COINS : 0;

      this.db.prepare(`
        INSERT INTO pack_openings (id, user_id, pack_id, cost, cards_json, idempotency_key, welcome_reward, created_at)
        VALUES (?, ?, 'starter', 0, ?, ?, ?, ?)
      `).run(id, userId, JSON.stringify([card]), idempotencyKey, welcomeReward, now);

      this.db.prepare(`
        INSERT INTO card_collection (user_id, card_id, variant, copies, created_at, updated_at)
        VALUES (?, ?, ?, 1, ?, ?)
        ON CONFLICT(user_id, card_id, variant) DO UPDATE SET copies = copies + 1, updated_at = excluded.updated_at
      `).run(userId, String(card.id), card.variant, now, now);

      if (bookJson !== undefined) {
        this.db.prepare(`
          UPDATE users
          SET coins = coins + ?, coin_accrual_at = ?, economy_version = CASE WHEN ? > 0 THEN ? ELSE economy_version END, book_json = ?, updated_at = ?
          WHERE id = ?
        `).run(welcomeReward, pocketStartAt, welcomeReward, ECONOMY_VERSION + 1, bookJson, now, userId);
      } else {
        this.db.prepare(`
          UPDATE users
          SET coins = coins + ?, coin_accrual_at = ?, economy_version = CASE WHEN ? > 0 THEN ? ELSE economy_version END, updated_at = ?
          WHERE id = ?
        `).run(welcomeReward, pocketStartAt, welcomeReward, ECONOMY_VERSION + 1, now, userId);
      }

      return { status: 'created', opening: this.db.prepare('SELECT * FROM pack_openings WHERE id = ?').get(id) };
    });
  }

  async claimPocket({ userId, now, intervalMs, coinsPerCharge, maxCharges, activeInBook = true }) {
    return transaction(this.db, () => {
      const user = asUser(this.db.prepare('SELECT * FROM users WHERE id = ?').get(userId));
      if (!user) throw new Error('user not found');
      const unlocked = Boolean(this.db.prepare("SELECT 1 FROM pack_openings WHERE user_id = ? AND pack_id = 'starter' LIMIT 1").get(userId));
      if (!unlocked || !activeInBook) return { status: 'locked', charges: 0, earnedCoins: 0, user };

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

  async ownsCard(userId, cardId) {
    return Boolean(
      this.db
        .prepare('SELECT 1 FROM card_collection WHERE user_id = ? AND card_id = ? AND copies > 0 LIMIT 1')
        .get(userId, String(cardId)),
    );
  }

  async getMilestoneProgress(userId) {
    const paidRow = this.db
      .prepare("SELECT COUNT(*) AS cnt FROM pack_openings WHERE user_id = ? AND pack_id NOT IN ('starter', 'milestone-passbook', 'milestone-dice')")
      .get(userId);
    const claimedRows = this.db
      .prepare("SELECT DISTINCT pack_id FROM pack_openings WHERE user_id = ? AND pack_id IN ('milestone-passbook', 'milestone-dice')")
      .all(userId);
    const keyCards = this.db
      .prepare("SELECT DISTINCT card_id FROM card_collection WHERE user_id = ? AND card_id IN ('013', '025') AND copies > 0")
      .all(userId);
    const ownedKeyCards = new Set(keyCards.map((r) => String(r.card_id)));
    return {
      paidPacksCount: Number(paidRow?.cnt ?? 0),
      claimedMilestones: new Set(claimedRows.map((r) => String(r.pack_id))),
      ownsPassbook: ownedKeyCards.has('013'),
      ownsDice: ownedKeyCards.has('025'),
    };
  }

  async updateUserBook({ userId, bookJson, coinDelta = 0, coinAccrualAt = undefined, diceAccrualAt = undefined, now }) {
    return transaction(this.db, () => {
      const sets = ['book_json = ?', 'updated_at = ?'];
      const params = [bookJson, now];
      const safeDelta = Math.max(0, Math.floor(Number(coinDelta) || 0));
      if (safeDelta > 0) {
        sets.push('coins = coins + ?');
        params.push(safeDelta);
      }
      if (coinAccrualAt !== undefined) {
        sets.push('coin_accrual_at = ?');
        params.push(coinAccrualAt);
      }
      if (diceAccrualAt !== undefined) {
        sets.push('dice_accrual_at = ?');
        params.push(diceAccrualAt);
      }
      params.push(userId);
      this.db.prepare(`UPDATE users SET ${sets.join(', ')} WHERE id = ?`).run(...params);
      return asUser(this.db.prepare('SELECT * FROM users WHERE id = ?').get(userId));
    });
  }

  async openMilestonePack({ id, userId, packId, card, idempotencyKey, now, bookJson = undefined, metaJson = undefined }) {
    return transaction(this.db, () => {
      const existingPack = this.db
        .prepare('SELECT * FROM pack_openings WHERE user_id = ? AND pack_id = ? LIMIT 1')
        .get(userId, packId);
      if (existingPack) return { status: 'replay', opening: existingPack };

      const existingKey = this.db
        .prepare('SELECT * FROM pack_openings WHERE user_id = ? AND idempotency_key = ?')
        .get(userId, idempotencyKey);
      if (existingKey) {
        return existingKey.pack_id === packId
          ? { status: 'replay', opening: existingKey }
          : { status: 'conflict', opening: existingKey };
      }

      this.db.prepare(`
        INSERT INTO pack_openings (id, user_id, pack_id, cost, cards_json, idempotency_key, welcome_reward, meta_json, created_at)
        VALUES (?, ?, ?, 0, ?, ?, 0, ?, ?)
      `).run(id, userId, packId, JSON.stringify([card]), idempotencyKey, metaJson ?? null, now);

      this.db.prepare(`
        INSERT INTO card_collection (user_id, card_id, variant, copies, created_at, updated_at)
        VALUES (?, ?, ?, 1, ?, ?)
        ON CONFLICT(user_id, card_id, variant) DO UPDATE SET copies = copies + 1, updated_at = excluded.updated_at
      `).run(userId, String(card.id), card.variant, now, now);

      if (bookJson !== undefined) {
        this.db.prepare('UPDATE users SET book_json = ?, updated_at = ? WHERE id = ?').run(bookJson, now, userId);
      }

      return { status: 'created', opening: this.db.prepare('SELECT * FROM pack_openings WHERE id = ?').get(id) };
    });
  }

  async consumeRiskDice({ userId, ownsDice = false, now, diceConfig = {}, rollFn }) {
    return transaction(this.db, () => {
      const user = asUser(this.db.prepare('SELECT * FROM users WHERE id = ?').get(userId));
      if (!user) throw new Error('user not found');
      const consume = computeDiceConsume({
        diceAccrualAt: user.dice_accrual_at ?? null,
        now,
        ownsDice,
        ...diceConfig,
      });
      if (!consume.allowed) {
        return { status: consume.locked ? 'locked' : 'cooldown', user, dice: consume.state };
      }
      const roll = rollFn(user.luck ?? 0);
      const safeLuck = Math.max(0, Math.min(100, Math.round(Number(roll.nextLuck) || 0)));
      const safeBonus = Math.max(0, Math.min(5, Math.floor(Number(roll.coinBonus) || 0)));
      this.db
        .prepare('UPDATE users SET luck = ?, coins = coins + ?, dice_accrual_at = ?, updated_at = ? WHERE id = ?')
        .run(safeLuck, safeBonus, consume.nextAccrualAt, now, userId);
      const updated = asUser(this.db.prepare('SELECT * FROM users WHERE id = ?').get(userId));
      return { status: 'rolled', user: updated, roll, dice: consume.state };
    });
  }

  async updateUserLuck({ userId, nextLuck, coinBonus = 0, now }) {
    return transaction(this.db, () => {
      const safeLuck = Math.max(0, Math.min(100, Math.round(Number(nextLuck) || 0)));
      const safeBonus = Math.max(0, Math.min(5, Math.floor(Number(coinBonus) || 0)));
      this.db.prepare('UPDATE users SET luck = ?, coins = coins + ?, updated_at = ? WHERE id = ?')
        .run(safeLuck, safeBonus, now, userId);
      return asUser(this.db.prepare('SELECT * FROM users WHERE id = ?').get(userId));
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

  async createRecoveryCodes(rows) {
    return transaction(this.db, () => {
      const stmt = this.db.prepare(`
        INSERT INTO recovery_codes (code_hash, code_hint, coins, tier_label, note, created_by, created_at)
        VALUES (?, ?, ?, ?, ?, ?, ?)
      `);
      for (const row of rows) {
        stmt.run(row.codeHash, row.codeHint, row.coins, row.tierLabel ?? '', row.note ?? '', row.createdBy ?? 'admin', row.createdAt);
      }
      return rows.length;
    });
  }

  async getRecoveryCodeByHash(codeHash) {
    return this.db.prepare('SELECT * FROM recovery_codes WHERE code_hash = ?').get(codeHash) ?? null;
  }

  async listRecoveryCodes(limit = 200) {
    const safeLimit = Math.max(1, Math.min(500, Math.floor(Number(limit) || 200)));
    return this.db.prepare(`
      SELECT rc.code_hash, rc.code_hint, rc.coins, rc.tier_label, rc.note, rc.created_by, rc.created_at,
             rc.redeemed_by, rc.redeemed_at, u.username AS redeemed_username, u.is_guest AS redeemed_is_guest
      FROM recovery_codes rc
      LEFT JOIN users u ON u.id = rc.redeemed_by
      ORDER BY (rc.redeemed_at IS NOT NULL) ASC, rc.created_at DESC
      LIMIT ?
    `).all(safeLimit);
  }

  async revokeRecoveryCode(codeHash) {
    const res = this.db.prepare('DELETE FROM recovery_codes WHERE code_hash = ? AND redeemed_at IS NULL').run(codeHash);
    return Number(res.changes ?? 0) === 1;
  }

  /** Single-use code; coins are ADDED to the current save (no wipe). */
  async redeemRecoveryCode({ codeHash, userId, now }) {
    return transaction(this.db, () => {
      const codeRow = this.db.prepare('SELECT * FROM recovery_codes WHERE code_hash = ?').get(codeHash);
      if (!codeRow) return { status: 'not_found' };
      if (codeRow.redeemed_at !== null) return { status: 'used', codeRow };

      const claim = this.db.prepare(`
        UPDATE recovery_codes
        SET redeemed_by = ?, redeemed_at = ?
        WHERE code_hash = ? AND redeemed_at IS NULL
      `).run(userId, now, codeHash);
      if (Number(claim.changes ?? 0) !== 1) return { status: 'used', codeRow };

      this.db.prepare('UPDATE users SET coins = coins + ?, updated_at = ? WHERE id = ?')
        .run(Number(codeRow.coins), now, userId);

      const user = asUser(this.db.prepare('SELECT * FROM users WHERE id = ?').get(userId));
      return { status: 'redeemed', codeRow, user };
    });
  }

  async getLegacyClaimByUser(userId) {
    return this.db.prepare('SELECT * FROM legacy_claims WHERE user_id = ?').get(userId) ?? null;
  }

  async claimLegacyGrant({ fingerprint, userId, coins, uniqueCards, altCards, now }) {
    return transaction(this.db, () => {
      const byUser = this.db.prepare('SELECT * FROM legacy_claims WHERE user_id = ?').get(userId);
      if (byUser) return { status: 'already_joined', claim: byUser };
      const byPrint = this.db.prepare('SELECT * FROM legacy_claims WHERE fingerprint = ?').get(fingerprint);
      if (byPrint) return { status: 'fingerprint_used' };
      this.db.prepare(`
        INSERT INTO legacy_claims (fingerprint, user_id, coins, unique_cards, alt_cards, created_at)
        VALUES (?, ?, ?, ?, ?, ?)
      `).run(fingerprint, userId, coins, uniqueCards, altCards, now);
      this.db.prepare('UPDATE users SET coins = coins + ?, updated_at = ? WHERE id = ?').run(coins, now, userId);
      return { status: 'joined', user: asUser(this.db.prepare('SELECT * FROM users WHERE id = ?').get(userId)) };
    });
  }

  async importVerifiedSave({
    userId,
    coins,
    luck = 0,
    economyVersion = 0,
    coinAccrualAt,
    diceAccrualAt = null,
    bookJson = null,
    collectionEntries = [],
    openings = [],
    now,
  }) {
    return transaction(this.db, () => {
      this.db.prepare('DELETE FROM card_collection WHERE user_id = ?').run(userId);
      this.db.prepare('DELETE FROM pack_openings WHERE user_id = ?').run(userId);
      this.db.prepare(`
        UPDATE users
        SET coins = ?, luck = ?, economy_version = ?, coin_accrual_at = ?, dice_accrual_at = ?, book_json = ?, updated_at = ?
        WHERE id = ?
      `).run(
        Math.max(0, Math.floor(Number(coins) || 0)),
        Math.max(0, Math.min(100, Math.round(Number(luck) || 0))),
        Number(economyVersion) || 0,
        Number(coinAccrualAt) || now,
        diceAccrualAt == null ? null : Number(diceAccrualAt),
        bookJson,
        now,
        userId,
      );

      const upsertCard = this.db.prepare(`
        INSERT INTO card_collection (user_id, card_id, variant, copies, created_at, updated_at)
        VALUES (?, ?, ?, ?, ?, ?)
        ON CONFLICT(user_id, card_id, variant) DO UPDATE SET copies = excluded.copies, updated_at = excluded.updated_at
      `);
      for (const entry of collectionEntries) {
        upsertCard.run(userId, String(entry.cardId), entry.variant === 'alt' ? 'alt' : 'normal', Math.max(1, Math.floor(Number(entry.copies) || 1)), now, now);
      }

      const insertOpening = this.db.prepare(`
        INSERT OR IGNORE INTO pack_openings (id, user_id, pack_id, cost, cards_json, idempotency_key, welcome_reward, meta_json, created_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
      `);
      for (const rec of openings) {
        insertOpening.run(
          String(rec.id),
          userId,
          String(rec.packId),
          Math.max(0, Math.floor(Number(rec.cost) || 0)),
          JSON.stringify(rec.cards || []),
          String(rec.idempotencyKey),
          Math.max(0, Math.floor(Number(rec.welcomeReward) || 0)),
          rec.metaJson ?? null,
          Number(rec.createdAt) || now,
        );
      }
      return asUser(this.db.prepare('SELECT * FROM users WHERE id = ?').get(userId));
    });
  }
}

