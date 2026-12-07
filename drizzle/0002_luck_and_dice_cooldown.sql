ALTER TABLE users ADD COLUMN luck INTEGER NOT NULL DEFAULT 0 CHECK (luck >= 0 AND luck <= 100);
--> statement-breakpoint
ALTER TABLE users ADD COLUMN dice_accrual_at INTEGER;
