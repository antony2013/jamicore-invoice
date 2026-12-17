CREATE TABLE IF NOT EXISTS "staff_salary_terms" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"staff_id" uuid NOT NULL,
	"base_salary" numeric(12,3) DEFAULT '0' NOT NULL,
	"daily_hours" numeric(4,2) DEFAULT '9' NOT NULL,
	"off_days_per_week" integer DEFAULT 1 NOT NULL,
	"overtime_multiplier" numeric(4,2) DEFAULT '1' NOT NULL,
	"effective_from" date NOT NULL,
	"note" text,
	"created_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);--> statement-breakpoint
DO $$ BEGIN
  ALTER TABLE "staff_salary_terms" ADD CONSTRAINT "staff_salary_terms_staff_id_staff_id_fk" FOREIGN KEY ("staff_id") REFERENCES "public"."staff"("id") ON DELETE cascade ON UPDATE no action;
EXCEPTION
  WHEN duplicate_object THEN null;
END $$;--> statement-breakpoint
DO $$ BEGIN
  ALTER TABLE "staff_salary_terms" ADD CONSTRAINT "staff_salary_terms_created_by_staff_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."staff"("id") ON DELETE set null ON UPDATE no action;
EXCEPTION
  WHEN duplicate_object THEN null;
END $$;--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "staff_salary_terms_staff_effective_uniq" ON "staff_salary_terms" USING btree ("staff_id","effective_from");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "staff_salary_terms_staff_idx" ON "staff_salary_terms" USING btree ("staff_id");--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "staff_off_days" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"staff_id" uuid,
	"off_date" date NOT NULL,
	"kind" text DEFAULT 'off' NOT NULL,
	"note" text,
	"created_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);--> statement-breakpoint
DO $$ BEGIN
  ALTER TABLE "staff_off_days" ADD CONSTRAINT "staff_off_days_staff_id_staff_id_fk" FOREIGN KEY ("staff_id") REFERENCES "public"."staff"("id") ON DELETE cascade ON UPDATE no action;
EXCEPTION
  WHEN duplicate_object THEN null;
END $$;--> statement-breakpoint
DO $$ BEGIN
  ALTER TABLE "staff_off_days" ADD CONSTRAINT "staff_off_days_created_by_staff_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."staff"("id") ON DELETE set null ON UPDATE no action;
EXCEPTION
  WHEN duplicate_object THEN null;
END $$;--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "staff_off_days_staff_date_idx" ON "staff_off_days" USING btree ("staff_id","off_date");--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "staff_leave_requests" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"staff_id" uuid NOT NULL,
	"leave_type" text DEFAULT 'annual' NOT NULL,
	"start_date" date NOT NULL,
	"end_date" date NOT NULL,
	"days" numeric(5,1) DEFAULT '1' NOT NULL,
	"reason" text,
	"status" text DEFAULT 'pending' NOT NULL,
	"reviewed_by" uuid,
	"reviewed_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);--> statement-breakpoint
DO $$ BEGIN
  ALTER TABLE "staff_leave_requests" ADD CONSTRAINT "staff_leave_requests_staff_id_staff_id_fk" FOREIGN KEY ("staff_id") REFERENCES "public"."staff"("id") ON DELETE cascade ON UPDATE no action;
EXCEPTION
  WHEN duplicate_object THEN null;
END $$;--> statement-breakpoint
DO $$ BEGIN
  ALTER TABLE "staff_leave_requests" ADD CONSTRAINT "staff_leave_requests_reviewed_by_staff_id_fk" FOREIGN KEY ("reviewed_by") REFERENCES "public"."staff"("id") ON DELETE set null ON UPDATE no action;
EXCEPTION
  WHEN duplicate_object THEN null;
END $$;--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "staff_leave_requests_staff_start_idx" ON "staff_leave_requests" USING btree ("staff_id","start_date");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "staff_leave_requests_status_idx" ON "staff_leave_requests" USING btree ("status");--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "staff_leave_entitlements" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"staff_id" uuid NOT NULL,
	"year" integer NOT NULL,
	"annual_days" numeric(5,1) DEFAULT '0' NOT NULL,
	"sick_days" numeric(5,1) DEFAULT '0' NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);--> statement-breakpoint
DO $$ BEGIN
  ALTER TABLE "staff_leave_entitlements" ADD CONSTRAINT "staff_leave_entitlements_staff_id_staff_id_fk" FOREIGN KEY ("staff_id") REFERENCES "public"."staff"("id") ON DELETE cascade ON UPDATE no action;
EXCEPTION
  WHEN duplicate_object THEN null;
END $$;--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "staff_leave_entitlements_staff_year_uniq" ON "staff_leave_entitlements" USING btree ("staff_id","year");--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "staff_attendance_adjustments" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"staff_id" uuid NOT NULL,
	"work_date" date NOT NULL,
	"kind" text DEFAULT 'manual_hours' NOT NULL,
	"hours" numeric(5,2) DEFAULT '0' NOT NULL,
	"note" text,
	"created_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);--> statement-breakpoint
DO $$ BEGIN
  ALTER TABLE "staff_attendance_adjustments" ADD CONSTRAINT "staff_attendance_adjustments_staff_id_staff_id_fk" FOREIGN KEY ("staff_id") REFERENCES "public"."staff"("id") ON DELETE cascade ON UPDATE no action;
EXCEPTION
  WHEN duplicate_object THEN null;
END $$;--> statement-breakpoint
DO $$ BEGIN
  ALTER TABLE "staff_attendance_adjustments" ADD CONSTRAINT "staff_attendance_adjustments_created_by_staff_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."staff"("id") ON DELETE set null ON UPDATE no action;
EXCEPTION
  WHEN duplicate_object THEN null;
END $$;--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "staff_attendance_adjustments_staff_date_uniq" ON "staff_attendance_adjustments" USING btree ("staff_id","work_date");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "staff_attendance_adjustments_date_idx" ON "staff_attendance_adjustments" USING btree ("work_date");--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "staff_payroll_runs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"payroll_month" text NOT NULL,
	"status" text DEFAULT 'draft' NOT NULL,
	"generated_by" uuid,
	"generated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"finalized_at" timestamp with time zone,
	"paid_at" timestamp with time zone,
	"note" text,
	"totals" jsonb,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);--> statement-breakpoint
DO $$ BEGIN
  ALTER TABLE "staff_payroll_runs" ADD CONSTRAINT "staff_payroll_runs_generated_by_staff_id_fk" FOREIGN KEY ("generated_by") REFERENCES "public"."staff"("id") ON DELETE set null ON UPDATE no action;
EXCEPTION
  WHEN duplicate_object THEN null;
END $$;--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "staff_payroll_runs_month_uniq" ON "staff_payroll_runs" USING btree ("payroll_month");--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "staff_payroll_items" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"run_id" uuid NOT NULL,
	"staff_id" uuid NOT NULL,
	"base_salary" numeric(12,3) DEFAULT '0' NOT NULL,
	"expected_hours" numeric(7,2) DEFAULT '0' NOT NULL,
	"worked_hours" numeric(7,2) DEFAULT '0' NOT NULL,
	"paid_leave_hours" numeric(7,2) DEFAULT '0' NOT NULL,
	"unpaid_hours" numeric(7,2) DEFAULT '0' NOT NULL,
	"overtime_hours" numeric(7,2) DEFAULT '0' NOT NULL,
	"hourly_rate" numeric(12,3) DEFAULT '0' NOT NULL,
	"deduction" numeric(12,3) DEFAULT '0' NOT NULL,
	"overtime_amount" numeric(12,3) DEFAULT '0' NOT NULL,
	"net_pay" numeric(12,3) DEFAULT '0' NOT NULL,
	"breakdown" jsonb,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);--> statement-breakpoint
DO $$ BEGIN
  ALTER TABLE "staff_payroll_items" ADD CONSTRAINT "staff_payroll_items_run_id_staff_payroll_runs_id_fk" FOREIGN KEY ("run_id") REFERENCES "public"."staff_payroll_runs"("id") ON DELETE cascade ON UPDATE no action;
EXCEPTION
  WHEN duplicate_object THEN null;
END $$;--> statement-breakpoint
DO $$ BEGIN
  ALTER TABLE "staff_payroll_items" ADD CONSTRAINT "staff_payroll_items_staff_id_staff_id_fk" FOREIGN KEY ("staff_id") REFERENCES "public"."staff"("id") ON DELETE cascade ON UPDATE no action;
EXCEPTION
  WHEN duplicate_object THEN null;
END $$;--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "staff_payroll_items_run_staff_uniq" ON "staff_payroll_items" USING btree ("run_id","staff_id");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "staff_payroll_items_staff_idx" ON "staff_payroll_items" USING btree ("staff_id");
