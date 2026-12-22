-- Drop high-write-amplification secondary indexes on D1 Free Tier.
-- Reads (5M rows/day) are 50x more abundant than writes (100k rows/day), so
-- keeping only essential indexes cuts D1 rows_written by 50-70% with negligible read cost.

DROP INDEX IF EXISTS idx_players_pass_name;
DROP INDEX IF EXISTS idx_players_edition_progress;
DROP INDEX IF EXISTS idx_players_tutorial;
DROP INDEX IF EXISTS idx_players_device;
DROP INDEX IF EXISTS idx_players_health;
DROP INDEX IF EXISTS idx_cloud_saves_updated;
DROP INDEX IF EXISTS idx_events_type_time;
DROP INDEX IF EXISTS idx_events_cleanup;
