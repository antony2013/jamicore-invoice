CREATE TABLE IF NOT EXISTS "staff_payroll_month_edits" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"staff_id" uuid NOT NULL,
	"payroll_month" text NOT NULL,
	"base_salary_override" numeric(12,3),
	"deduction_override" numeric(12,3),
	"overtime_amount_override" numeric(12,3),
	"updated_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);--> statement-breakpoint
DO $$ BEGIN
  ALTER TABLE "staff_payroll_month_edits" ADD CONSTRAINT "staff_payroll_month_edits_staff_id_staff_id_fk" FOREIGN KEY ("staff_id") REFERENCES "public"."staff"("id") ON DELETE cascade ON UPDATE no action;
EXCEPTION
  WHEN duplicate_object THEN null;
END $$;--> statement-breakpoint
DO $$ BEGIN
  ALTER TABLE "staff_payroll_month_edits" ADD CONSTRAINT "staff_payroll_month_edits_updated_by_staff_id_fk" FOREIGN KEY ("updated_by") REFERENCES "public"."staff"("id") ON DELETE set null ON UPDATE no action;
EXCEPTION
  WHEN duplicate_object THEN null;
END $$;--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "staff_payroll_month_edits_staff_month_uniq" ON "staff_payroll_month_edits" USING btree ("staff_id","payroll_month");--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "staff_payroll_lines" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"staff_id" uuid NOT NULL,
	"payroll_month" text NOT NULL,
	"kind" text DEFAULT 'earning' NOT NULL,
	"description" text NOT NULL,
	"amount" numeric(12,3) DEFAULT '0' NOT NULL,
	"created_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);--> statement-breakpoint
DO $$ BEGIN
  ALTER TABLE "staff_payroll_lines" ADD CONSTRAINT "staff_payroll_lines_staff_id_staff_id_fk" FOREIGN KEY ("staff_id") REFERENCES "public"."staff"("id") ON DELETE cascade ON UPDATE no action;
EXCEPTION
  WHEN duplicate_object THEN null;
END $$;--> statement-breakpoint
DO $$ BEGIN
  ALTER TABLE "staff_payroll_lines" ADD CONSTRAINT "staff_payroll_lines_created_by_staff_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."staff"("id") ON DELETE set null ON UPDATE no action;
EXCEPTION
  WHEN duplicate_object THEN null;
END $$;--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "staff_payroll_lines_staff_month_idx" ON "staff_payroll_lines" USING btree ("staff_id","payroll_month");
