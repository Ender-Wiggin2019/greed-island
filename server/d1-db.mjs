import { ECONOMY_VERSION, STARTER_WELCOME_COINS, expiredGuestSql, STARTER_CARD_ID, computePocketClaim, computeDiceConsume, computeDiceState } from './shared.mjs';
/* Cloudflare D1 implementation of the database interface used by shared.mjs. */

function userRow(row) {
  return row ? { ...row } : null;
}

function resultChanges(result) {
  return Number(result?.meta?.changes ?? 0);
}

// Stored Book! revision, read the same way by Node and D1 (missing / invalid -> 0).
const BOOK_REV_SQL = "COALESCE(CASE WHEN json_valid(book_json) THEN json_extract(book_json, '$.rev') END, 0)";

/** Sums [{cardId, variant, delta}] per card/variant and drops zero entries. */
function aggregateCollectionDelta(changes) {
  const merged = new Map();
  for (const change of Array.isArray(changes) ? changes : []) {
    if (!change || change.cardId === undefined || change.cardId === null) continue;
    const delta = Math.trunc(Number(change.delta) || 0);
    if (!delta) continue;
    const cardId = String(change.cardId);
    const variant = change.variant === 'alt' ? 'alt' : 'normal';
    const key = `${cardId}|${variant}`;
    const hit = merged.get(key);
    if (hit) hit.delta += delta;
    else merged.set(key, { cardId, variant, delta });
  }
  return [...merged.values()].filter((entry) => entry.delta !== 0);
}

function safeLuckValue(nextLuck) {
  if (nextLuck === undefined || nextLuck === null || !Number.isFinite(Number(nextLuck))) return null;
  return Math.max(0, Math.min(100, Math.round(Number(nextLuck))));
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
      INSERT INTO users (id, username, username_norm, password_hash, is_guest, coins, coin_accrual_at, economy_version, created_at, updated_at, book_json)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).bind(user.id, user.username, user.usernameNorm, user.passwordHash, user.isGuest ? 1 : 0, user.coins, user.coinAccrualAt, user.economyVersion ?? ECONOMY_VERSION, user.createdAt, user.updatedAt, user.bookJson ?? null).run();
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

  /**
   * Charges a shop pack and records it in one D1 batch (same contract as the
   * Node adapter): coinDelta = net wallet change (v4), expectedBookJson = CAS on
   * users.book_json. The user UPDATE gates everything after it.
   * -> { status: 'created'|'replay'|'conflict'|'insufficient'|'stale', opening? }
   */
  async chargeAndRecordOpening({ id, userId, packId, cost, coinGain = 0, coinDelta = undefined, cards, rewardCards = [], idempotencyKey, now, nextLuck = undefined, bookJson = undefined, metaJson = undefined, expectedBookJson = undefined }) {
    const safeLuck = safeLuckValue(nextLuck);
    const safeGain = Math.max(0, Math.floor(Number(coinGain) || 0));
    const netDelta = coinDelta !== undefined && coinDelta !== null && Number.isFinite(Number(coinDelta))
      ? Math.trunc(Number(coinDelta))
      : safeGain - cost;
    const sets = ['coins = coins + ?', 'updated_at = ?'];
    const params = [netDelta, now];
    if (safeLuck !== null) {
      sets.push('luck = ?');
      params.push(safeLuck);
    }
    if (bookJson !== undefined) {
      sets.push('book_json = ?');
      params.push(bookJson);
    }
    const cas = expectedBookJson !== undefined ? 'AND book_json IS ?' : '';
    params.push(userId, cost, netDelta);
    if (expectedBookJson !== undefined) params.push(expectedBookJson);
    params.push(userId, idempotencyKey);
    const update = this.db.prepare(`
      UPDATE users
      SET ${sets.join(', ')}
      WHERE id = ?
        AND coins >= ?
        AND coins + ? >= 0
        ${cas}
        AND NOT EXISTS (SELECT 1 FROM pack_openings WHERE user_id = ? AND idempotency_key = ?)
    `).bind(...params);
    const insert = this.db.prepare(`
      INSERT INTO pack_openings (id, user_id, pack_id, cost, cards_json, idempotency_key, meta_json, created_at)
      SELECT ?, ?, ?, ?, ?, ?, ?, ? WHERE changes() = 1
    `).bind(id, userId, packId, cost, JSON.stringify(cards), idempotencyKey, metaJson ?? null, now);
    const collection = [...cards, ...(Array.isArray(rewardCards) ? rewardCards : [])].map((card) => this.db.prepare(`
      INSERT INTO card_collection (user_id, card_id, variant, copies, created_at, updated_at)
      SELECT ?, ?, ?, 1, ?, ?
      WHERE EXISTS (SELECT 1 FROM pack_openings WHERE id = ? AND user_id = ? AND idempotency_key = ?)
      ON CONFLICT(user_id, card_id, variant) DO UPDATE SET copies = copies + 1, updated_at = excluded.updated_at
    `).bind(userId, String(card.id), card.variant === 'alt' ? 'alt' : 'normal', now, now, id, userId, idempotencyKey));
    const existingOpening = async () => {
      const existing = await this.db.prepare('SELECT * FROM pack_openings WHERE user_id = ? AND idempotency_key = ?').bind(userId, idempotencyKey).first();
      if (!existing) return null;
      return existing.pack_id === packId
        ? { status: 'replay', opening: existing }
        : { status: 'conflict', opening: existing };
    };
    try {
      const results = await this.db.batch([update, insert, ...collection]);
      if (resultChanges(results[0]) !== 1) {
        const existing = await existingOpening();
        if (existing) return existing;
        if (expectedBookJson !== undefined) {
          const row = await this.db.prepare('SELECT book_json FROM users WHERE id = ?').bind(userId).first();
          if (!row || (row.book_json ?? null) !== expectedBookJson) return { status: 'stale' };
        }
        return { status: 'insufficient' };
      }
      const opening = await this.db.prepare('SELECT * FROM pack_openings WHERE id = ?').bind(id).first();
      return { status: 'created', opening };
    } catch (error) {
      const existing = await existingOpening();
      if (existing) return existing;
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

  /**
   * One-time starter opening (+ welcome credit) in one D1 batch. The user
   * UPDATE runs first and carries every guard (no starter yet, key unused,
   * optional CAS on book_json, wallet stays >= 0); the opening row and the
   * cards only follow when it changed exactly one row.
   * -> { status: 'created'|'replay'|'conflict'|'insufficient'|'stale', opening? }
   */
  async openStarterPack({ id, userId, card, cards = undefined, rewardCards = [], idempotencyKey, now, pocketStartAt, bookJson = undefined, metaJson = undefined, coinDelta = 0, nextLuck = undefined, expectedBookJson = undefined }) {
    const granted = Array.isArray(cards) && cards.length > 0 ? cards : [card];
    const winner = () => this.db.prepare("SELECT * FROM pack_openings WHERE user_id = ? AND pack_id = 'starter' LIMIT 1").bind(userId).first();
    const existingStarter = await winner();
    if (existingStarter) return { status: 'replay', opening: existingStarter };

    const existingKey = await this.db.prepare('SELECT * FROM pack_openings WHERE user_id = ? AND idempotency_key = ?').bind(userId, idempotencyKey).first();
    if (existingKey) {
      return existingKey.pack_id === 'starter'
        ? { status: 'replay', opening: existingKey }
        : { status: 'conflict', opening: existingKey };
    }

    const user = userRow(await this.db.prepare('SELECT * FROM users WHERE id = ?').bind(userId).first());
    if (!user) throw new Error('user not found');
    if (expectedBookJson !== undefined && (user.book_json ?? null) !== expectedBookJson) return { status: 'stale' };
    const welcomeReward = Number(user.economy_version) === ECONOMY_VERSION ? STARTER_WELCOME_COINS : 0;
    const netDelta = welcomeReward + Math.trunc(Number(coinDelta) || 0);

    const sets = ['coins = coins + ?', 'coin_accrual_at = ?', 'economy_version = CASE WHEN ? > 0 THEN ? ELSE economy_version END', 'updated_at = ?'];
    const params = [netDelta, pocketStartAt, welcomeReward, ECONOMY_VERSION + 1, now];
    const safeLuck = safeLuckValue(nextLuck);
    if (safeLuck !== null) {
      sets.push('luck = ?');
      params.push(safeLuck);
    }
    if (bookJson !== undefined) {
      sets.push('book_json = ?');
      params.push(bookJson);
    }
    params.push(userId, netDelta);
    if (expectedBookJson !== undefined) params.push(expectedBookJson);
    params.push(userId, userId, idempotencyKey);
    const updateUser = this.db.prepare(`
      UPDATE users
      SET ${sets.join(', ')}
      WHERE id = ?
        AND coins + ? >= 0
        ${expectedBookJson !== undefined ? 'AND book_json IS ?' : ''}
        AND NOT EXISTS (SELECT 1 FROM pack_openings WHERE user_id = ? AND pack_id = 'starter')
        AND NOT EXISTS (SELECT 1 FROM pack_openings WHERE user_id = ? AND idempotency_key = ?)
    `).bind(...params);

    const insert = this.db.prepare(`
      INSERT INTO pack_openings (id, user_id, pack_id, cost, cards_json, idempotency_key, welcome_reward, meta_json, created_at)
      SELECT ?, ?, 'starter', 0, ?, ?, ?, ?, ? WHERE changes() = 1
    `).bind(id, userId, JSON.stringify(granted), idempotencyKey, welcomeReward, metaJson ?? null, now);

    const upserts = [...granted, ...(Array.isArray(rewardCards) ? rewardCards : [])].map((entry) => this.db.prepare(`
      INSERT INTO card_collection (user_id, card_id, variant, copies, created_at, updated_at)
      SELECT ?, ?, ?, 1, ?, ?
      WHERE EXISTS (SELECT 1 FROM pack_openings WHERE id = ? AND user_id = ?)
      ON CONFLICT(user_id, card_id, variant) DO UPDATE SET copies = copies + 1, updated_at = excluded.updated_at
    `).bind(userId, String(entry.id), entry.variant === 'alt' ? 'alt' : 'normal', now, now, id, userId));

    const classify = async () => {
      const won = await winner();
      if (won) return { status: 'replay', opening: won };
      const keyed = await this.db.prepare('SELECT * FROM pack_openings WHERE user_id = ? AND idempotency_key = ?').bind(userId, idempotencyKey).first();
      if (keyed) return { status: 'conflict', opening: keyed };
      if (expectedBookJson !== undefined) {
        const row = await this.db.prepare('SELECT book_json FROM users WHERE id = ?').bind(userId).first();
        if (!row || (row.book_json ?? null) !== expectedBookJson) return { status: 'stale' };
      }
      return { status: 'insufficient' };
    };

    try {
      const results = await this.db.batch([updateUser, insert, ...upserts]);
      if (resultChanges(results[0]) !== 1) return await classify();
      const opening = await this.db.prepare('SELECT * FROM pack_openings WHERE id = ?').bind(id).first();
      return { status: 'created', opening };
    } catch (error) {
      const won = await winner();
      if (won) return { status: 'replay', opening: won };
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
        .prepare("SELECT COUNT(*) AS cnt FROM pack_openings WHERE user_id = ? AND pack_id NOT IN ('starter', 'milestone-passbook', 'milestone-dice') AND (meta_json IS NULL OR meta_json NOT LIKE '%\"freePackUsed\":true%')")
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

  /**
   * One-time milestone gift opening in one D1 batch (same guards / order as
   * openStarterPack; optional v4 cards, coinDelta, nextLuck, expectedBookJson).
   * -> { status: 'created'|'replay'|'conflict'|'insufficient'|'stale', opening? }
   */
  async openMilestonePack({ id, userId, packId, card, cards = undefined, rewardCards = [], idempotencyKey, now, bookJson = undefined, metaJson = undefined, coinDelta = 0, nextLuck = undefined, expectedBookJson = undefined }) {
    const granted = Array.isArray(cards) && cards.length > 0 ? cards : [card];
    const winner = () => this.db
      .prepare('SELECT * FROM pack_openings WHERE user_id = ? AND pack_id = ? LIMIT 1')
      .bind(userId, packId)
      .first();
    const existingPack = await winner();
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

    const netDelta = Math.trunc(Number(coinDelta) || 0);
    const sets = ['coins = coins + ?', 'updated_at = ?'];
    const params = [netDelta, now];
    const safeLuck = safeLuckValue(nextLuck);
    if (safeLuck !== null) {
      sets.push('luck = ?');
      params.push(safeLuck);
    }
    if (bookJson !== undefined) {
      sets.push('book_json = ?');
      params.push(bookJson);
    }
    params.push(userId, netDelta);
    if (expectedBookJson !== undefined) params.push(expectedBookJson);
    params.push(userId, packId, userId, idempotencyKey);
    const updateUser = this.db.prepare(`
      UPDATE users
      SET ${sets.join(', ')}
      WHERE id = ?
        AND coins + ? >= 0
        ${expectedBookJson !== undefined ? 'AND book_json IS ?' : ''}
        AND NOT EXISTS (SELECT 1 FROM pack_openings WHERE user_id = ? AND pack_id = ?)
        AND NOT EXISTS (SELECT 1 FROM pack_openings WHERE user_id = ? AND idempotency_key = ?)
    `).bind(...params);

    const insert = this.db.prepare(`
      INSERT INTO pack_openings (id, user_id, pack_id, cost, cards_json, idempotency_key, welcome_reward, meta_json, created_at)
      SELECT ?, ?, ?, 0, ?, ?, 0, ?, ? WHERE changes() = 1
    `).bind(id, userId, packId, JSON.stringify(granted), idempotencyKey, metaJson ?? null, now);

    const upserts = [...granted, ...(Array.isArray(rewardCards) ? rewardCards : [])].map((entry) => this.db.prepare(`
      INSERT INTO card_collection (user_id, card_id, variant, copies, created_at, updated_at)
      SELECT ?, ?, ?, 1, ?, ?
      WHERE EXISTS (SELECT 1 FROM pack_openings WHERE id = ? AND user_id = ?)
      ON CONFLICT(user_id, card_id, variant) DO UPDATE SET copies = copies + 1, updated_at = excluded.updated_at
    `).bind(userId, String(entry.id), entry.variant === 'alt' ? 'alt' : 'normal', now, now, id, userId));

    const classify = async () => {
      const won = await winner();
      if (won) return { status: 'replay', opening: won };
      const keyed = await this.db.prepare('SELECT * FROM pack_openings WHERE user_id = ? AND idempotency_key = ?').bind(userId, idempotencyKey).first();
      if (keyed) return { status: 'conflict', opening: keyed };
      const row = await this.db.prepare('SELECT book_json FROM users WHERE id = ?').bind(userId).first();
      if (!row) throw new Error('user not found');
      if (expectedBookJson !== undefined && (row.book_json ?? null) !== expectedBookJson) return { status: 'stale' };
      return { status: 'insufficient' };
    };

    try {
      const results = await this.db.batch([updateUser, insert, ...upserts]);
      if (resultChanges(results[0]) !== 1) return await classify();
      const opening = await this.db.prepare('SELECT * FROM pack_openings WHERE id = ?').bind(id).first();
      return { status: 'created', opening };
    } catch (error) {
      const won = await winner();
      if (won) return { status: 'replay', opening: won };
      throw error;
    }
  }

  /**
   * v4 adventure write (docs/gameplay-v4.md §8) as one D1 batch. Same contract
   * as the Node adapter. The user UPDATE comes first and carries every guard
   * (CAS, wallet >= 0, each decremented copy count stays >= 0); each collection
   * statement then only runs when the previous statement changed exactly one
   * row (changes() = 1), so either everything lands or nothing does.
   * -> { status: 'ok'|'conflict'|'insufficient', reason?: 'coins'|'collection', user }
   */
  async applyAdventureMutation({ userId, expectedRev = undefined, expectedBookJson = undefined, bookJson = undefined, coinDelta = 0, nextLuck = undefined, collectionDelta = [], diceAccrualAt = undefined, now }) {
    const delta = Math.trunc(Number(coinDelta) || 0);
    const changes = aggregateCollectionDelta(collectionDelta);
    const takes = changes.filter((change) => change.delta < 0);

    const sets = ['coins = coins + ?', 'updated_at = ?'];
    const params = [delta, now];
    if (bookJson !== undefined) {
      sets.push('book_json = ?');
      params.push(bookJson);
    }
    const safeLuck = safeLuckValue(nextLuck);
    if (safeLuck !== null) {
      sets.push('luck = ?');
      params.push(safeLuck);
    }
    if (diceAccrualAt !== undefined) {
      sets.push('dice_accrual_at = ?');
      params.push(diceAccrualAt === null ? null : Number(diceAccrualAt));
    }
    const where = ['id = ?', 'coins + ? >= 0'];
    params.push(userId, delta);
    const useText = expectedBookJson !== undefined;
    const useRev = !useText && expectedRev !== undefined && expectedRev !== null;
    if (useText) {
      where.push('book_json IS ?');
      params.push(expectedBookJson);
    } else if (useRev) {
      where.push(`${BOOK_REV_SQL} = ?`);
      params.push(Number(expectedRev));
    }
    for (const change of takes) {
      where.push('COALESCE((SELECT copies FROM card_collection WHERE user_id = ? AND card_id = ? AND variant = ?), 0) >= ?');
      params.push(userId, change.cardId, change.variant, -change.delta);
    }
    const statements = [
      this.db.prepare(`UPDATE users SET ${sets.join(', ')} WHERE ${where.join(' AND ')}`).bind(...params),
    ];
    for (const change of changes) {
      statements.push(change.delta > 0
        ? this.db.prepare(`
            INSERT INTO card_collection (user_id, card_id, variant, copies, created_at, updated_at)
            SELECT ?, ?, ?, ?, ?, ? WHERE changes() = 1
            ON CONFLICT(user_id, card_id, variant) DO UPDATE SET copies = copies + excluded.copies, updated_at = excluded.updated_at
          `).bind(userId, change.cardId, change.variant, change.delta, now, now)
        : this.db.prepare(`
            UPDATE card_collection SET copies = copies + ?, updated_at = ?
            WHERE user_id = ? AND card_id = ? AND variant = ? AND changes() = 1
          `).bind(change.delta, now, userId, change.cardId, change.variant));
    }
    if (takes.length > 0) {
      statements.push(this.db.prepare('DELETE FROM card_collection WHERE user_id = ? AND copies <= 0').bind(userId));
    }
    statements.push(this.db.prepare(`SELECT *, ${BOOK_REV_SQL} AS book_rev__ FROM users WHERE id = ?`).bind(userId));

    const results = await this.db.batch(statements);
    const row = results[results.length - 1]?.results?.[0] ?? null;
    if (!row) throw new Error('user not found');
    const storedRev = Number(row.book_rev__);
    const user = userRow(row);
    delete user.book_rev__;
    if (resultChanges(results[0]) === 1) return { status: 'ok', user };

    // Nothing was written: say why (the guards are re-read outside the batch).
    if (useText && (user.book_json ?? null) !== expectedBookJson) return { status: 'conflict', user };
    if (useRev && storedRev !== Number(expectedRev)) return { status: 'conflict', user };
    if (Number(user.coins) + delta < 0) return { status: 'insufficient', reason: 'coins', user };
    for (const change of takes) {
      const have = await this.db
        .prepare('SELECT copies FROM card_collection WHERE user_id = ? AND card_id = ? AND variant = ?')
        .bind(userId, change.cardId, change.variant)
        .first();
      if (Number(have?.copies ?? 0) + change.delta < 0) return { status: 'insufficient', reason: 'collection', user };
    }
    return { status: 'conflict', user };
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
    const safeBonus = Math.max(0, Math.min(50, Math.floor(Number(roll.coinBonus) || 0)));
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
    const safeBonus = Math.max(0, Math.min(50, Math.floor(Number(coinBonus) || 0)));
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

