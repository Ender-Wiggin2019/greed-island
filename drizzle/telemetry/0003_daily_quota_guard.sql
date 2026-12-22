-- Global low-overhead daily D1 write budget tracker (1 row/day, zero secondary indexes).
-- Guarantees Greed Island telemetry hard-stops before ever threatening account-wide
-- Free Tier limits shared with cf-server-monitor and other Workers.

CREATE TABLE IF NOT EXISTS daily_quota (
  day_utc          TEXT PRIMARY KEY,
  est_rows_written INTEGER NOT NULL DEFAULT 0,
  updated_at       INTEGER NOT NULL
);
