-- Per-client billing cycle cut-off day (1-28), like a credit card statement
-- date. Work on/after this day is booked into the following month's bill.
ALTER TABLE "clients" ADD COLUMN IF NOT EXISTS "billing_cycle_day" integer;
