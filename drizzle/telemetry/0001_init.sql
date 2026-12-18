-- Greed Island silent telemetry, cloud save backup & ops analytics schema (D1 / SQLite)

CREATE TABLE IF NOT EXISTS players (
  player_key           TEXT PRIMARY KEY,
  device_id            TEXT NOT NULL,
  profile_id           TEXT NOT NULL,
  edition              TEXT NOT NULL DEFAULT 'v2',
  pass_name            TEXT,
  pass_portrait        TEXT,
  lang                 TEXT NOT NULL DEFAULT 'zh',
  app_version          TEXT,
  country              TEXT,
  platform             TEXT,
  is_pwa               INTEGER NOT NULL DEFAULT 0,
  storage_health       TEXT NOT NULL DEFAULT 'ok',
  first_seen_at        INTEGER NOT NULL,
  last_seen_at         INTEGER NOT NULL,
  session_count        INTEGER NOT NULL DEFAULT 1,
  active_seconds       INTEGER NOT NULL DEFAULT 0,

  save_revision        INTEGER NOT NULL DEFAULT 0,
  coins                INTEGER NOT NULL DEFAULT 0,
  luck                 INTEGER NOT NULL DEFAULT 0,
  unique_cards         INTEGER NOT NULL DEFAULT 0,
  alt_cards            INTEGER NOT NULL DEFAULT 0,
  stereo_cards         INTEGER NOT NULL DEFAULT 0,
  total_copies         INTEGER NOT NULL DEFAULT 0,
  paid_packs_count     INTEGER NOT NULL DEFAULT 0,
  total_openings       INTEGER NOT NULL DEFAULT 0,
  book_pages           INTEGER NOT NULL DEFAULT 3,
  book_deck_json       TEXT,
  tutorial_step        TEXT,
  unlocked_packs_count INTEGER NOT NULL DEFAULT 0,
  map_cleared_count    INTEGER NOT NULL DEFAULT 0,
  trials_cleared_count INTEGER NOT NULL DEFAULT 0,
  legacy_joined        INTEGER NOT NULL DEFAULT 0,
  last_error_at        INTEGER,
  error_count_total    INTEGER NOT NULL DEFAULT 0
);

CREATE INDEX IF NOT EXISTS idx_players_last_seen ON players(last_seen_at DESC);
CREATE INDEX IF NOT EXISTS idx_players_pass_name ON players(pass_name);
CREATE INDEX IF NOT EXISTS idx_players_edition_progress ON players(edition, unique_cards DESC, coins DESC);
CREATE INDEX IF NOT EXISTS idx_players_tutorial ON players(edition, tutorial_step);
CREATE INDEX IF NOT EXISTS idx_players_device ON players(device_id);
CREATE INDEX IF NOT EXISTS idx_players_health ON players(storage_health, last_seen_at DESC);

CREATE TABLE IF NOT EXISTS cloud_saves (
  player_key           TEXT PRIMARY KEY,
  edition              TEXT NOT NULL DEFAULT 'v2',
  format               TEXT NOT NULL DEFAULT 'gi2',
  revision             INTEGER NOT NULL DEFAULT 0,
  payload_code         TEXT NOT NULL,
  payload_sha256       TEXT NOT NULL,
  payload_bytes        INTEGER NOT NULL DEFAULT 0,
  summary_json         TEXT,
  recovery_secret_hash TEXT,
  updated_at           INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_cloud_saves_updated ON cloud_saves(updated_at DESC);

CREATE TABLE IF NOT EXISTS cloud_save_snapshots (
  id                   INTEGER PRIMARY KEY AUTOINCREMENT,
  player_key           TEXT NOT NULL,
  revision             INTEGER NOT NULL,
  trigger_reason       TEXT NOT NULL,
  format               TEXT NOT NULL DEFAULT 'gi2',
  payload_code         TEXT NOT NULL,
  payload_sha256       TEXT NOT NULL,
  unique_cards         INTEGER NOT NULL DEFAULT 0,
  coins                INTEGER NOT NULL DEFAULT 0,
  paid_packs_count     INTEGER NOT NULL DEFAULT 0,
  created_at           INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_snapshots_player_time ON cloud_save_snapshots(player_key, created_at DESC);

CREATE TABLE IF NOT EXISTS telemetry_events (
  id                   INTEGER PRIMARY KEY AUTOINCREMENT,
  player_key           TEXT NOT NULL,
  session_id           TEXT NOT NULL,
  edition              TEXT NOT NULL DEFAULT 'v2',
  event_type           TEXT NOT NULL,
  action_name          TEXT NOT NULL,
  app_version          TEXT,
  payload_json         TEXT,
  client_ts            INTEGER NOT NULL,
  server_ts            INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_events_player_time ON telemetry_events(player_key, server_ts DESC);
CREATE INDEX IF NOT EXISTS idx_events_type_time ON telemetry_events(event_type, server_ts DESC);
CREATE INDEX IF NOT EXISTS idx_events_cleanup ON telemetry_events(server_ts);

CREATE TABLE IF NOT EXISTS daily_metrics (
  day_utc              TEXT NOT NULL,
  edition              TEXT NOT NULL,
  dau                  INTEGER NOT NULL DEFAULT 0,
  new_players          INTEGER NOT NULL DEFAULT 0,
  sessions             INTEGER NOT NULL DEFAULT 0,
  packs_opened         INTEGER NOT NULL DEFAULT 0,
  free_packs_opened    INTEGER NOT NULL DEFAULT 0,
  coins_spent          INTEGER NOT NULL DEFAULT 0,
  harvest_count        INTEGER NOT NULL DEFAULT 0,
  error_events         INTEGER NOT NULL DEFAULT 0,
  affected_error_users INTEGER NOT NULL DEFAULT 0,
  funnel_json          TEXT,
  pack_mix_json        TEXT,
  updated_at           INTEGER NOT NULL,
  PRIMARY KEY (day_utc, edition)
);
