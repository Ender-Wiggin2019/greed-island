-- SQLite schema shared by the Node runtime and the Cloudflare D1 worker.
CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY,
  username TEXT,
  username_norm TEXT UNIQUE,
  password_hash TEXT,
  is_guest INTEGER NOT NULL DEFAULT 1 CHECK (is_guest IN (0, 1)),
  coins INTEGER NOT NULL DEFAULT 0 CHECK (coins >= 0),
  coin_accrual_at INTEGER NOT NULL,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS users_guest_age_idx ON users(is_guest, created_at);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS sessions (
  token_hash TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  expires_at INTEGER NOT NULL,
  created_at INTEGER NOT NULL
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS sessions_user_idx ON sessions(user_id);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS sessions_expiry_idx ON sessions(expires_at);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS card_collection (
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  card_id TEXT NOT NULL,
  variant TEXT NOT NULL CHECK (variant IN ('normal', 'alt')),
  copies INTEGER NOT NULL DEFAULT 0 CHECK (copies >= 0),
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  PRIMARY KEY (user_id, card_id, variant)
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS pack_openings (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  pack_id TEXT NOT NULL,
  cost INTEGER NOT NULL,
  cards_json TEXT NOT NULL,
  idempotency_key TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  UNIQUE (user_id, idempotency_key)
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS pack_openings_user_idx
  ON pack_openings(user_id, created_at DESC);
