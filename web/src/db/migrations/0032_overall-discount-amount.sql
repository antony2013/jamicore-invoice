-- Work Details overall discount can be a fixed KWD amount instead of a
-- percentage. The amount is stored on each line of the saved batch.
ALTER TABLE "client_records" ADD COLUMN IF NOT EXISTS "overall_discount_amount" numeric(12, 3) DEFAULT '0' NOT NULL;
