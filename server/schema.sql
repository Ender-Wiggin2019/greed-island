-- SQLite schema shared by the Node runtime and the Cloudflare D1 worker.
CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY,
  username TEXT,
  username_norm TEXT UNIQUE,
  password_hash TEXT,
  is_guest INTEGER NOT NULL DEFAULT 1 CHECK (is_guest IN (0, 1)),
  coins INTEGER NOT NULL DEFAULT 0 CHECK (coins >= 0),
  coin_accrual_at INTEGER NOT NULL,
  -- 0 marks users created before the starter welcome-credit economy.
  economy_version INTEGER NOT NULL DEFAULT 0,
  luck INTEGER NOT NULL DEFAULT 0 CHECK (luck >= 0 AND luck <= 100),
  dice_accrual_at INTEGER,
  book_json TEXT,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS users_guest_age_idx ON users(is_guest, created_at);

CREATE TABLE IF NOT EXISTS sessions (
  token_hash TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  expires_at INTEGER NOT NULL,
  created_at INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS sessions_user_idx ON sessions(user_id);
CREATE INDEX IF NOT EXISTS sessions_expiry_idx ON sessions(expires_at);

CREATE TABLE IF NOT EXISTS card_collection (
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  card_id TEXT NOT NULL,
  variant TEXT NOT NULL CHECK (variant IN ('normal', 'alt')),
  copies INTEGER NOT NULL DEFAULT 0 CHECK (copies >= 0),
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  PRIMARY KEY (user_id, card_id, variant)
);

CREATE TABLE IF NOT EXISTS pack_openings (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  pack_id TEXT NOT NULL,
  cost INTEGER NOT NULL,
  cards_json TEXT NOT NULL,
  idempotency_key TEXT NOT NULL,
  -- Records the one-time starter welcome credit for replay/history.
  welcome_reward INTEGER NOT NULL DEFAULT 0 CHECK (welcome_reward >= 0),
  meta_json TEXT,
  created_at INTEGER NOT NULL,
  UNIQUE (user_id, idempotency_key)
);

CREATE INDEX IF NOT EXISTS pack_openings_user_idx
  ON pack_openings(user_id, created_at DESC);

CREATE TABLE IF NOT EXISTS recovery_codes (
  code_hash TEXT PRIMARY KEY,
  code_hint TEXT NOT NULL,
  coins INTEGER NOT NULL CHECK (coins > 0 AND coins <= 100000),
  tier_label TEXT NOT NULL DEFAULT '',
  note TEXT NOT NULL DEFAULT '',
  created_by TEXT NOT NULL DEFAULT 'system',
  created_at INTEGER NOT NULL,
  redeemed_by TEXT REFERENCES users(id) ON DELETE SET NULL,
  redeemed_at INTEGER
);

CREATE INDEX IF NOT EXISTS recovery_codes_status_idx
  ON recovery_codes(redeemed_at, created_at DESC);


-- One "join v2" supply grant per v2 account and per first-edition save.
CREATE TABLE IF NOT EXISTS legacy_claims (
  fingerprint TEXT PRIMARY KEY,
  user_id TEXT NOT NULL UNIQUE REFERENCES users(id) ON DELETE CASCADE,
  coins INTEGER NOT NULL CHECK (coins >= 0 AND coins <= 100000),
  unique_cards INTEGER NOT NULL DEFAULT 0,
  alt_cards INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL
);
