ALTER TABLE users ADD COLUMN economy_version INTEGER NOT NULL DEFAULT 0;
--> statement-breakpoint
ALTER TABLE pack_openings ADD COLUMN welcome_reward INTEGER NOT NULL DEFAULT 0 CHECK (welcome_reward >= 0);
