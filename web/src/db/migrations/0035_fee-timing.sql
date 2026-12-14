-- When the client's base service fee is collected: "before_work" (advance)
-- or "after_work" (default, at period end).
ALTER TABLE "clients" ADD COLUMN IF NOT EXISTS "fee_timing" text NOT NULL DEFAULT 'after_work';
