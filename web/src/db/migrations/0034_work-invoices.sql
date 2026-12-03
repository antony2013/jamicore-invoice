-- Monthly work invoices: one bill per client per billing month. Open invoices
-- derive their lines from client_records; closing freezes a snapshot.
CREATE TABLE IF NOT EXISTS "work_invoices" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "client_id" uuid NOT NULL REFERENCES "clients"("id") ON DELETE cascade,
  "invoice_no" text NOT NULL UNIQUE,
  "bill_month" text NOT NULL,
  "period_start" date NOT NULL,
  "period_end" date NOT NULL,
  "status" text NOT NULL DEFAULT 'open',
  "base_fee" numeric(12, 3) NOT NULL DEFAULT '0',
  "subtotal" numeric(12, 3) NOT NULL DEFAULT '0',
  "discount" numeric(12, 3) NOT NULL DEFAULT '0',
  "tax" numeric(12, 3) NOT NULL DEFAULT '0',
  "total" numeric(12, 3) NOT NULL DEFAULT '0',
  "lines" jsonb NOT NULL DEFAULT '[]'::jsonb,
  "closed_at" timestamp with time zone,
  "notify_status" text NOT NULL DEFAULT 'none',
  "queued_at" timestamp with time zone,
  "sent_at" timestamp with time zone,
  "sent_by_id" text,
  "created_at" timestamp with time zone NOT NULL DEFAULT now(),
  "updated_at" timestamp with time zone NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS "work_invoices_client_month_uniq" ON "work_invoices" ("client_id", "bill_month");
CREATE INDEX IF NOT EXISTS "work_invoices_month_idx" ON "work_invoices" ("bill_month");
CREATE INDEX IF NOT EXISTS "work_invoices_status_idx" ON "work_invoices" ("status");
