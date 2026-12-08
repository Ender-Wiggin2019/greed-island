import { ECONOMY_VERSION, STARTER_WELCOME_COINS, expiredGuestSql, STARTER_CARD_ID, computePocketClaim, computeDiceConsume, computeDiceState } from './shared.mjs';
/* Cloudflare D1 implementation of the database interface used by shared.mjs. */

function userRow(row) {
  return row ? { ...row } : null;
}

function resultChanges(result) {
  return Number(result?.meta?.changes ?? 0);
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
      INSERT INTO users (id, username, username_norm, password_hash, is_guest, coins, coin_accrual_at, economy_version, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).bind(user.id, user.username, user.usernameNorm, user.passwordHash, user.isGuest ? 1 : 0, user.coins, user.coinAccrualAt, user.economyVersion ?? ECONOMY_VERSION, user.createdAt, user.updatedAt).run();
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

  async settleUser(userId) {
    const user = userRow(await this.db.prepare('SELECT * FROM users WHERE id = ?').bind(userId).first());
    if (!user) throw new Error('user not found');
    return user;
  }

  async getOpeningByIdempotency(userId, idempotencyKey) {
    return await this.db.prepare('SELECT * FROM pack_openings WHERE user_id = ? AND idempotency_key = ?').bind(userId, idempotencyKey).first() ?? null;
  }

  async chargeAndRecordOpening({ id, userId, packId, cost, coinGain = 0, cards, idempotencyKey, now, nextLuck = undefined, bookJson = undefined, metaJson = undefined }) {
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
    const update = this.db.prepare(`
      UPDATE users
      SET ${sets.join(', ')}
      WHERE id = ?
        AND coins >= ?
        AND NOT EXISTS (SELECT 1 FROM pack_openings WHERE user_id = ? AND idempotency_key = ?)
    `).bind(...params);
    const insert = this.db.prepare(`
      INSERT INTO pack_openings (id, user_id, pack_id, cost, cards_json, idempotency_key, meta_json, created_at)
      SELECT ?, ?, ?, ?, ?, ?, ?, ? WHERE changes() = 1
    `).bind(id, userId, packId, cost, JSON.stringify(cards), idempotencyKey, metaJson ?? null, now);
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
        if (existing) return existing.pack_id === packId
          ? { status: 'replay', opening: existing }
          : { status: 'conflict', opening: existing };
        return { status: 'insufficient' };
      }
      const opening = await this.db.prepare('SELECT * FROM pack_openings WHERE id = ?').bind(id).first();
      return { status: 'created', opening };
    } catch (error) {
      const existing = await this.db.prepare('SELECT * FROM pack_openings WHERE user_id = ? AND idempotency_key = ?').bind(userId, idempotencyKey).first();
      if (existing) return existing.pack_id === packId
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
      unlocked: hasStarter,
      hasStarter,
      variant: hasAlt ? 'alt' : hasNormal ? 'normal' : null,
    };
  }

  async openStarterPack({ id, userId, card, idempotencyKey, now, pocketStartAt, bookJson = undefined }) {
    const existingStarter = await this.db.prepare("SELECT * FROM pack_openings WHERE user_id = ? AND pack_id = 'starter' LIMIT 1").bind(userId).first();
    if (existingStarter) return { status: 'replay', opening: existingStarter };

    const existingKey = await this.db.prepare('SELECT * FROM pack_openings WHERE user_id = ? AND idempotency_key = ?').bind(userId, idempotencyKey).first();
    if (existingKey) {
      return existingKey.pack_id === 'starter'
        ? { status: 'replay', opening: existingKey }
        : { status: 'conflict', opening: existingKey };
    }

    const user = userRow(await this.db.prepare('SELECT * FROM users WHERE id = ?').bind(userId).first());
    if (!user) throw new Error('user not found');
    const welcomeReward = Number(user.economy_version) === ECONOMY_VERSION ? STARTER_WELCOME_COINS : 0;

    const insert = this.db.prepare(`
      INSERT INTO pack_openings (id, user_id, pack_id, cost, cards_json, idempotency_key, welcome_reward, created_at)
      SELECT ?, ?, 'starter', 0, ?, ?, ?, ?
      WHERE NOT EXISTS (SELECT 1 FROM pack_openings WHERE user_id = ? AND pack_id = 'starter')
    `).bind(id, userId, JSON.stringify([card]), idempotencyKey, welcomeReward, now, userId);

    const upsert = this.db.prepare(`
      INSERT INTO card_collection (user_id, card_id, variant, copies, created_at, updated_at)
      SELECT ?, ?, ?, 1, ?, ?
      WHERE EXISTS (SELECT 1 FROM pack_openings WHERE id = ? AND user_id = ?)
      ON CONFLICT(user_id, card_id, variant) DO UPDATE SET copies = copies + 1, updated_at = excluded.updated_at
    `).bind(userId, String(card.id), card.variant, now, now, id, userId);

    const updateUser = bookJson !== undefined
      ? this.db.prepare(`
          UPDATE users
          SET coins = coins + ?, coin_accrual_at = ?, economy_version = CASE WHEN ? > 0 THEN ? ELSE economy_version END, book_json = ?, updated_at = ?
          WHERE id = ? AND EXISTS (SELECT 1 FROM pack_openings WHERE id = ? AND user_id = ?)
        `).bind(welcomeReward, pocketStartAt, welcomeReward, ECONOMY_VERSION + 1, bookJson, now, userId, id, userId)
      : this.db.prepare(`
          UPDATE users
          SET coins = coins + ?, coin_accrual_at = ?, economy_version = CASE WHEN ? > 0 THEN ? ELSE economy_version END, updated_at = ?
          WHERE id = ? AND EXISTS (SELECT 1 FROM pack_openings WHERE id = ? AND user_id = ?)
        `).bind(welcomeReward, pocketStartAt, welcomeReward, ECONOMY_VERSION + 1, now, userId, id, userId);

    try {
      const results = await this.db.batch([insert, upsert, updateUser]);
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

  async claimPocket({ userId, now, intervalMs, coinsPerCharge, maxCharges, activeInBook = true }) {
    const user = userRow(await this.db.prepare('SELECT * FROM users WHERE id = ?').bind(userId).first());
    if (!user) throw new Error('user not found');
    const status = await this.getToraemonStatus(userId);
    if (!status.unlocked || !activeInBook) return { status: 'locked', charges: 0, earnedCoins: 0, user };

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

  async ownsCard(userId, cardId) {
    const row = await this.db
      .prepare('SELECT 1 AS ok FROM card_collection WHERE user_id = ? AND card_id = ? AND copies > 0 LIMIT 1')
      .bind(userId, String(cardId))
      .first();
    return Boolean(row);
  }

  async getMilestoneProgress(userId) {
    const [paidRow, claimedRes, keyCardsRes] = await Promise.all([
      this.db
        .prepare("SELECT COUNT(*) AS cnt FROM pack_openings WHERE user_id = ? AND pack_id NOT IN ('starter', 'milestone-passbook', 'milestone-dice')")
        .bind(userId)
        .first(),
      this.db
        .prepare("SELECT DISTINCT pack_id FROM pack_openings WHERE user_id = ? AND pack_id IN ('milestone-passbook', 'milestone-dice')")
        .bind(userId)
        .all(),
      this.db
        .prepare("SELECT DISTINCT card_id FROM card_collection WHERE user_id = ? AND card_id IN ('013', '025') AND copies > 0")
        .bind(userId)
        .all(),
    ]);
    const ownedKeyCards = new Set((keyCardsRes.results ?? []).map((r) => String(r.card_id)));
    return {
      paidPacksCount: Number(paidRow?.cnt ?? 0),
      claimedMilestones: new Set((claimedRes.results ?? []).map((r) => String(r.pack_id))),
      ownsPassbook: ownedKeyCards.has('013'),
      ownsDice: ownedKeyCards.has('025'),
    };
  }

  async updateUserBook({ userId, bookJson, coinDelta = 0, coinAccrualAt = undefined, diceAccrualAt = undefined, now }) {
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
    const update = this.db.prepare(`UPDATE users SET ${sets.join(', ')} WHERE id = ?`).bind(...params);
    const select = this.db.prepare('SELECT * FROM users WHERE id = ?').bind(userId);
    const results = await this.db.batch([update, select]);
    return userRow(results[1]?.results?.[0] ?? null);
  }

  async openMilestonePack({ id, userId, packId, card, idempotencyKey, now, bookJson = undefined, metaJson = undefined }) {
    const existingPack = await this.db
      .prepare('SELECT * FROM pack_openings WHERE user_id = ? AND pack_id = ? LIMIT 1')
      .bind(userId, packId)
      .first();
    if (existingPack) return { status: 'replay', opening: existingPack };

    const existingKey = await this.db
      .prepare('SELECT * FROM pack_openings WHERE user_id = ? AND idempotency_key = ?')
      .bind(userId, idempotencyKey)
      .first();
    if (existingKey) {
      return existingKey.pack_id === packId
        ? { status: 'replay', opening: existingKey }
        : { status: 'conflict', opening: existingKey };
    }

    const insert = this.db.prepare(`
      INSERT INTO pack_openings (id, user_id, pack_id, cost, cards_json, idempotency_key, welcome_reward, meta_json, created_at)
      SELECT ?, ?, ?, 0, ?, ?, 0, ?, ?
      WHERE NOT EXISTS (SELECT 1 FROM pack_openings WHERE user_id = ? AND pack_id = ?)
    `).bind(id, userId, packId, JSON.stringify([card]), idempotencyKey, metaJson ?? null, now, userId, packId);

    const upsert = this.db.prepare(`
      INSERT INTO card_collection (user_id, card_id, variant, copies, created_at, updated_at)
      SELECT ?, ?, ?, 1, ?, ?
      WHERE EXISTS (SELECT 1 FROM pack_openings WHERE id = ? AND user_id = ?)
      ON CONFLICT(user_id, card_id, variant) DO UPDATE SET copies = copies + 1, updated_at = excluded.updated_at
    `).bind(userId, String(card.id), card.variant, now, now, id, userId);

    const batchStmts = [insert, upsert];
    if (bookJson !== undefined) {
      batchStmts.push(
        this.db.prepare('UPDATE users SET book_json = ?, updated_at = ? WHERE id = ? AND EXISTS (SELECT 1 FROM pack_openings WHERE id = ? AND user_id = ?)')
          .bind(bookJson, now, userId, id, userId),
      );
    }

    try {
      const results = await this.db.batch(batchStmts);
      if (resultChanges(results[0]) !== 1) {
        const winner = await this.db
          .prepare('SELECT * FROM pack_openings WHERE user_id = ? AND pack_id = ? LIMIT 1')
          .bind(userId, packId)
          .first();
        if (winner) return { status: 'replay', opening: winner };
      }
      const opening = await this.db.prepare('SELECT * FROM pack_openings WHERE id = ?').bind(id).first();
      return { status: 'created', opening };
    } catch (error) {
      const winner = await this.db
        .prepare('SELECT * FROM pack_openings WHERE user_id = ? AND pack_id = ? LIMIT 1')
        .bind(userId, packId)
        .first();
      if (winner) return { status: 'replay', opening: winner };
      throw error;
    }
  }

  async consumeRiskDice({ userId, ownsDice = false, now, diceConfig = {}, rollFn }) {
    const user = userRow(await this.db.prepare('SELECT * FROM users WHERE id = ?').bind(userId).first());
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
    const expectedAnchor = user.dice_accrual_at ?? null;
    const update = expectedAnchor === null
      ? this.db
          .prepare('UPDATE users SET luck = ?, coins = coins + ?, dice_accrual_at = ?, updated_at = ? WHERE id = ? AND dice_accrual_at IS NULL')
          .bind(safeLuck, safeBonus, consume.nextAccrualAt, now, userId)
      : this.db
          .prepare('UPDATE users SET luck = ?, coins = coins + ?, dice_accrual_at = ?, updated_at = ? WHERE id = ? AND dice_accrual_at = ?')
          .bind(safeLuck, safeBonus, consume.nextAccrualAt, now, userId, Number(expectedAnchor));
    const select = this.db.prepare('SELECT * FROM users WHERE id = ?').bind(userId);
    const results = await this.db.batch([update, select]);
    const updated = userRow(results[1]?.results?.[0] ?? user);
    if (resultChanges(results[0]) !== 1) {
      return {
        status: 'cooldown',
        user: updated,
        dice: computeDiceState({
          diceAccrualAt: updated.dice_accrual_at ?? null,
          now,
          ownsDice,
          ...diceConfig,
        }),
      };
    }
    return { status: 'rolled', user: updated, roll, dice: consume.state };
  }

  async updateUserLuck({ userId, nextLuck, coinBonus = 0, now }) {
    const safeLuck = Math.max(0, Math.min(100, Math.round(Number(nextLuck) || 0)));
    const safeBonus = Math.max(0, Math.min(5, Math.floor(Number(coinBonus) || 0)));
    const update = this.db.prepare('UPDATE users SET luck = ?, coins = coins + ?, updated_at = ? WHERE id = ?')
      .bind(safeLuck, safeBonus, now, userId);
    const select = this.db.prepare('SELECT * FROM users WHERE id = ?').bind(userId);
    const results = await this.db.batch([update, select]);
    return userRow(results[1]?.results?.[0] ?? null);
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

  async createRecoveryCodes(rows) {
    if (!Array.isArray(rows) || rows.length === 0) return 0;
    const chunkSize = 50;
    for (let i = 0; i < rows.length; i += chunkSize) {
      const slice = rows.slice(i, i + chunkSize);
      await this.db.batch(
        slice.map((row) =>
          this.db.prepare(`
            INSERT INTO recovery_codes (code_hash, code_hint, coins, tier_label, note, created_by, created_at)
            VALUES (?, ?, ?, ?, ?, ?, ?)
          `).bind(row.codeHash, row.codeHint, row.coins, row.tierLabel ?? '', row.note ?? '', row.createdBy ?? 'admin', row.createdAt),
        ),
      );
    }
    return rows.length;
  }

  async getRecoveryCodeByHash(codeHash) {
    return (await this.db.prepare('SELECT * FROM recovery_codes WHERE code_hash = ?').bind(codeHash).first()) ?? null;
  }

  async listRecoveryCodes(limit = 200) {
    const safeLimit = Math.max(1, Math.min(500, Math.floor(Number(limit) || 200)));
    const res = await this.db.prepare(`
      SELECT rc.code_hash, rc.code_hint, rc.coins, rc.tier_label, rc.note, rc.created_by, rc.created_at,
             rc.redeemed_by, rc.redeemed_at, u.username AS redeemed_username, u.is_guest AS redeemed_is_guest
      FROM recovery_codes rc
      LEFT JOIN users u ON u.id = rc.redeemed_by
      ORDER BY (rc.redeemed_at IS NOT NULL) ASC, rc.created_at DESC
      LIMIT ?
    `).bind(safeLimit).all();
    return res.results ?? [];
  }

  async revokeRecoveryCode(codeHash) {
    const res = await this.db.prepare('DELETE FROM recovery_codes WHERE code_hash = ? AND redeemed_at IS NULL').bind(codeHash).run();
    return resultChanges(res) === 1;
  }

  /** Single-use code; coins are ADDED to the current save (no wipe). */
  async redeemRecoveryCode({ codeHash, userId, now }) {
    const codeRow = await this.db.prepare('SELECT * FROM recovery_codes WHERE code_hash = ?').bind(codeHash).first();
    if (!codeRow) return { status: 'not_found' };
    if (codeRow.redeemed_at !== null) return { status: 'used', codeRow };

    const claimStmt = this.db.prepare(`
      UPDATE recovery_codes
      SET redeemed_by = ?, redeemed_at = ?
      WHERE code_hash = ? AND redeemed_at IS NULL
    `).bind(userId, now, codeHash);
    const creditStmt = this.db.prepare(`
      UPDATE users
      SET coins = coins + ?, updated_at = ?
      WHERE id = ? AND EXISTS (SELECT 1 FROM recovery_codes WHERE code_hash = ? AND redeemed_by = ? AND redeemed_at = ?)
    `).bind(Number(codeRow.coins), now, userId, codeHash, userId, now);
    const selectUser = this.db.prepare('SELECT * FROM users WHERE id = ?').bind(userId);

    const results = await this.db.batch([claimStmt, creditStmt, selectUser]);
    if (resultChanges(results[0]) !== 1) {
      return { status: 'used', codeRow };
    }
    return { status: 'redeemed', codeRow, user: userRow(results[2]?.results?.[0] ?? null) };
  }

  async getLegacyClaimByUser(userId) {
    return (await this.db.prepare('SELECT * FROM legacy_claims WHERE user_id = ?').bind(userId).first()) ?? null;
  }

  async claimLegacyGrant({ fingerprint, userId, coins, uniqueCards, altCards, now }) {
    // INSERT OR IGNORE trips on either the fingerprint PK or the user UNIQUE;
    // the credit only runs when this exact row was inserted.
    const insertStmt = this.db.prepare(`
      INSERT OR IGNORE INTO legacy_claims (fingerprint, user_id, coins, unique_cards, alt_cards, created_at)
      VALUES (?, ?, ?, ?, ?, ?)
    `).bind(fingerprint, userId, coins, uniqueCards, altCards, now);
    const creditStmt = this.db.prepare(`
      UPDATE users SET coins = coins + ?, updated_at = ?
      WHERE id = ? AND EXISTS (SELECT 1 FROM legacy_claims WHERE fingerprint = ? AND user_id = ? AND created_at = ?)
    `).bind(coins, now, userId, fingerprint, userId, now);
    const selectUser = this.db.prepare('SELECT * FROM users WHERE id = ?').bind(userId);
    const results = await this.db.batch([insertStmt, creditStmt, selectUser]);
    if (resultChanges(results[0]) === 1) {
      return { status: 'joined', user: userRow(results[2]?.results?.[0] ?? null) };
    }
    const byUser = await this.getLegacyClaimByUser(userId);
    if (byUser) return { status: 'already_joined', claim: byUser };
    return { status: 'fingerprint_used' };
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
    const baseStmts = [
      this.db.prepare('DELETE FROM card_collection WHERE user_id = ?').bind(userId),
      this.db.prepare('DELETE FROM pack_openings WHERE user_id = ?').bind(userId),
      this.db.prepare(`
        UPDATE users
        SET coins = ?, luck = ?, economy_version = ?, coin_accrual_at = ?, dice_accrual_at = ?, book_json = ?, updated_at = ?
        WHERE id = ?
      `).bind(
        Math.max(0, Math.floor(Number(coins) || 0)),
        Math.max(0, Math.min(100, Math.round(Number(luck) || 0))),
        Number(economyVersion) || 0,
        Number(coinAccrualAt) || now,
        diceAccrualAt == null ? null : Number(diceAccrualAt),
        bookJson,
        now,
        userId,
      ),
    ];

    const writeStmts = [];
    for (const entry of collectionEntries) {
      writeStmts.push(
        this.db.prepare(`
          INSERT INTO card_collection (user_id, card_id, variant, copies, created_at, updated_at)
          VALUES (?, ?, ?, ?, ?, ?)
          ON CONFLICT(user_id, card_id, variant) DO UPDATE SET copies = excluded.copies, updated_at = excluded.updated_at
        `).bind(
          userId,
          String(entry.cardId),
          entry.variant === 'alt' ? 'alt' : 'normal',
          Math.max(1, Math.floor(Number(entry.copies) || 1)),
          now,
          now,
        ),
      );
    }
    for (const rec of openings) {
      writeStmts.push(
        this.db.prepare(`
          INSERT OR IGNORE INTO pack_openings (id, user_id, pack_id, cost, cards_json, idempotency_key, welcome_reward, meta_json, created_at)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
        `).bind(
          String(rec.id),
          userId,
          String(rec.packId),
          Math.max(0, Math.floor(Number(rec.cost) || 0)),
          JSON.stringify(rec.cards || []),
          String(rec.idempotencyKey),
          Math.max(0, Math.floor(Number(rec.welcomeReward) || 0)),
          rec.metaJson ?? null,
          Number(rec.createdAt) || now,
        ),
      );
    }

    const firstChunk = writeStmts.slice(0, 70);
    await this.db.batch([...baseStmts, ...firstChunk]);
    for (let i = 70; i < writeStmts.length; i += 80) {
      await this.db.batch(writeStmts.slice(i, i + 80));
    }
    return userRow(await this.db.prepare('SELECT * FROM users WHERE id = ?').bind(userId).first());
  }
}

