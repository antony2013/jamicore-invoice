ALTER TABLE "staff_salary_terms" ADD COLUMN IF NOT EXISTS "currency" text DEFAULT 'KWD' NOT NULL;--> statement-breakpoint
ALTER TABLE "staff_salary_terms" ADD COLUMN IF NOT EXISTS "joining_date" date;--> statement-breakpoint
ALTER TABLE "staff_salary_terms" ADD COLUMN IF NOT EXISTS "country" text;--> statement-breakpoint
ALTER TABLE "staff_salary_terms" ADD COLUMN IF NOT EXISTS "employment_type" text DEFAULT 'regular' NOT NULL;--> statement-breakpoint
ALTER TABLE "staff_payroll_items" ADD COLUMN IF NOT EXISTS "currency" text DEFAULT 'KWD' NOT NULL;
