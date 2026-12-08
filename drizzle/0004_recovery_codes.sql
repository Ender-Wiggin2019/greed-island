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
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS recovery_codes_status_idx ON recovery_codes(redeemed_at, created_at DESC);
