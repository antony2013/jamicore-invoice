import { index, pgTable, text, timestamp, unique, uuid, integer, jsonb, boolean, pgEnum, primaryKey, date, numeric } from "drizzle-orm/pg-core";
import { relations } from "drizzle-orm";

// Enums
export const roleEnum = pgEnum("staff_role", ["admin", "staff"]);

export const invoiceStatusEnum = pgEnum("invoice_status", [
  "uploaded",
  "ocr_pending",
  "ocr_done",
  "ocr_failed",
  "assigned",
  "in_review",
  "needs_info",
  "verified",
  "collected",
  "disputed",
]);

export const priorityEnum = pgEnum("invoice_priority", ["low", "normal", "urgent"]);

// 1. Clients Table (Mobile App Users)
// Identity: admin-created username + password (bcrypt). Phone/email are
// contact info only. Very old rows (pre-password era) may have null
// username/password.
export const clients = pgTable("clients", {
  id: uuid("id").defaultRandom().primaryKey(),
  name: text("name").notNull(),
  username: text("username").unique(),
  passwordHash: text("password_hash"),
  phone: text("phone").unique(),
  email: text("email").unique(),
  // Business address printed/kept on the client account (admin-maintained,
  // optional). Outlets carry their own address for branch-level detail.
  address: text("address"),
  // Admin-maintained client profile (client management screen). These are
  // business/contract details only - login state stays on archivedAt.
  contactPerson: text("contact_person"),
  businessType: text("business_type").notNull().default("company"), // company | individual | partnership | other
  registrationNumber: text("registration_number"),
  primaryService: text("primary_service"), // administration | accounting | documentation | data_entry | other
  serviceStartDate: date("service_start_date"),
  // Business status shown in admin lists. Separate from archivedAt (login).
  status: text("status").notNull().default("active"), // active | inactive | suspended
  billingType: text("billing_type").notNull().default("monthly"),
  // Credit-card style cut-off day (1-28). Work dated on/after this day is
  // booked into next month's bill. Null = plain calendar month.
  billingCycleDay: integer("billing_cycle_day"),
  // KWD keeps 3 decimals, hence scale 3. Stored as numeric, returned as text.
  baseFee: numeric("base_fee", { precision: 12, scale: 3 }).notNull().default("0"),
  // When the base service fee is collected: "before_work" (advance) or "after_work".
  feeTiming: text("fee_timing").notNull().default("after_work"),
  paymentTerms: text("payment_terms"),
  extraWorkAllowed: boolean("extra_work_allowed").notNull().default(true),
  internalNotes: text("internal_notes"),
  // Default staff for this client: ALL of their invoices (current backlog
  // via bulk-assign, new ones via default-staff auto-assign at upload) route
  // to this person. Null = manual assignment per invoice.
  assignedStaffId: uuid("assigned_staff_id").references(() => staff.id, { onDelete: "set null" }),
  // Session revocation counter — password reset or archive bumps it.
  tokenVersion: integer("token_version").notNull().default(0),
  // Soft archive: archived clients cannot log in and their tokens die.
  // (Hard delete is only allowed when the client has zero invoices.)
  archivedAt: timestamp("archived_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
});

// 2b. Client Staff Table — shop workers created by the CLIENT OWNER inside
// the mobile app (Team screen). They sign in with user ID + short PIN
// (bcrypt-hashed) and upload files on behalf of the client. Deactivation
// (isActive=false) blocks login but preserves upload attribution.
export const clientStaff = pgTable(
  "client_staff",
  {
  id: uuid("id").defaultRandom().primaryKey(),
  clientId: uuid("client_id").references(() => clients.id, { onDelete: "cascade" }).notNull(),
  name: text("name").notNull(),
  username: text("username").notNull().unique(),
  pinHash: text("pin_hash").notNull(),
  isActive: boolean("is_active").notNull().default(true),
  // Session revocation counter — every PIN change/deactivation bumps it;
  // mobile JWTs carrying an older tv are rejected.
  tokenVersion: integer("token_version").notNull().default(0),
  // Which outlet/branch this member works at (null = all/unspecified).
  // Plain uuid WITHOUT an FK (a two-way FK with outlets.createdByStaffId
  // would be a circular reference breaking type inference). Ownership is
  // validated in the API; outlet deletion nulls this out explicitly.
  outletId: uuid("outlet_id"),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [index("client_staff_client_idx").on(t.clientId)]
);

// 2. Outlets Table — a client may own multiple shops/branches.
// Invoices optionally point at the outlet they came from (null = Unspecified,
// e.g. legacy rows from before outlets existed).
export const outlets = pgTable(
  "outlets",
  {
  id: uuid("id").defaultRandom().primaryKey(),
  clientId: uuid("client_id").references(() => clients.id, { onDelete: "cascade" }).notNull(),
  name: text("name").notNull(),
  address: text("address"),
  phone: text("phone"),
  // Which team staff member added this outlet (null = office/admin or owner).
  // Shown in lists so everyone knows who created which branch.
  createdByStaffId: uuid("created_by_staff_id").references(() => clientStaff.id, { onDelete: "set null" }),
  // Default staff for THIS outlet (overrides the client-level default on
  // uploads tagged with this outlet). Null = fall back to client default.
  assignedStaffId: uuid("assigned_staff_id").references(() => staff.id, { onDelete: "set null" }),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [index("outlets_client_idx").on(t.clientId)]
);

// 2c. Outlet Staff — which staff members work an outlet (many-to-many).
// Independent of outlets.assignedStaffId, which stays the single "default
// staff" used for upload auto-routing.
export const outletStaff = pgTable(
  "outlet_staff",
  {
    outletId: uuid("outlet_id")
      .notNull()
      .references(() => outlets.id, { onDelete: "cascade" }),
    staffId: uuid("staff_id")
      .notNull()
      .references(() => staff.id, { onDelete: "cascade" }),
  },
  (t) => [
    primaryKey({ columns: [t.outletId, t.staffId] }),
    index("outlet_staff_staff_idx").on(t.staffId),
  ]
);

// 3. Staff Table (Admin and Staff web users)
export const staff = pgTable("staff", {
  id: uuid("id").defaultRandom().primaryKey(),
  name: text("name").notNull(),
  email: text("email").notNull().unique(),
  role: roleEnum("role").notNull().default("staff"),
  passwordHash: text("password_hash").notNull(),
  // Deactivation blocks login and kills live sessions (see tokenVersion).
  isActive: boolean("is_active").notNull().default(true),
  // Session revocation counter — password reset, deactivation or role
  // change bumps it; JWTs with an older tokenVersion are rejected.
  tokenVersion: integer("token_version").notNull().default(0),
  // Last activity heartbeat (page navs + key API calls). Online = < 5 min.
  lastSeenAt: timestamp("last_seen_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
});

// 3a. Visible-time sessions. One open row per staffer; a heartbeat extends
// last_seen_at, a >5 min gap or an explicit leave closes the session so the
// stored span never counts idle/background time.
export const staffPresenceSessions = pgTable(
  "staff_presence_sessions",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    staffId: uuid("staff_id")
      .notNull()
      .references(() => staff.id, { onDelete: "cascade" }),
    startedAt: timestamp("started_at", { withTimezone: true }).notNull(),
    lastSeenAt: timestamp("last_seen_at", { withTimezone: true }).notNull(),
    endedAt: timestamp("ended_at", { withTimezone: true }),
  },
  (t) => [index("staff_presence_sessions_staff_started_idx").on(t.staffId, t.startedAt)]
);

// 3b. Salary terms — effective-dated rows so old payslips keep the rate that
// applied then. Salary for a month = newest term with effective_from <= month.
export const staffSalaryTerms = pgTable(
  "staff_salary_terms",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    staffId: uuid("staff_id")
      .notNull()
      .references(() => staff.id, { onDelete: "cascade" }),
    baseSalary: numeric("base_salary", { precision: 12, scale: 3 }).notNull().default("0"),
    currency: text("currency").notNull().default("KWD"), // KWD | IND
    joiningDate: date("joining_date"),
    country: text("country"),
    employmentType: text("employment_type").notNull().default("regular"), // regular | freelancing
    dailyHours: numeric("daily_hours", { precision: 4, scale: 2 }).notNull().default("9"),
    offDaysPerWeek: integer("off_days_per_week").notNull().default(1),
    overtimeMultiplier: numeric("overtime_multiplier", { precision: 4, scale: 2 })
      .notNull()
      .default("1"),
    effectiveFrom: date("effective_from").notNull(),
    note: text("note"),
    createdBy: uuid("created_by").references(() => staff.id, { onDelete: "set null" }),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [
    unique("staff_salary_terms_staff_effective_uniq").on(t.staffId, t.effectiveFrom),
    index("staff_salary_terms_staff_idx").on(t.staffId),
  ]
);

// 3c. Non-working days. staff_id NULL = company holiday (applies to everyone).
export const staffOffDays = pgTable(
  "staff_off_days",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    staffId: uuid("staff_id").references(() => staff.id, { onDelete: "cascade" }),
    offDate: date("off_date").notNull(),
    kind: text("kind").notNull().default("off"), // off | holiday
    note: text("note"),
    createdBy: uuid("created_by").references(() => staff.id, { onDelete: "set null" }),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [index("staff_off_days_staff_date_idx").on(t.staffId, t.offDate)]
);

// 3d. Leave requests. days is the inclusive calendar span (admins can edit).
export const staffLeaveRequests = pgTable(
  "staff_leave_requests",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    staffId: uuid("staff_id")
      .notNull()
      .references(() => staff.id, { onDelete: "cascade" }),
    leaveType: text("leave_type").notNull().default("annual"), // annual | sick | unpaid | other
    startDate: date("start_date").notNull(),
    endDate: date("end_date").notNull(),
    days: numeric("days", { precision: 5, scale: 1 }).notNull().default("1"),
    reason: text("reason"),
    status: text("status").notNull().default("pending"), // pending | approved | rejected | cancelled
    reviewedBy: uuid("reviewed_by").references(() => staff.id, { onDelete: "set null" }),
    reviewedAt: timestamp("reviewed_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [
    index("staff_leave_requests_staff_start_idx").on(t.staffId, t.startDate),
    index("staff_leave_requests_status_idx").on(t.status),
  ]
);

// 3e. Yearly leave entitlement per staffer (annual/sick paid days).
export const staffLeaveEntitlements = pgTable(
  "staff_leave_entitlements",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    staffId: uuid("staff_id")
      .notNull()
      .references(() => staff.id, { onDelete: "cascade" }),
    year: integer("year").notNull(),
    annualDays: numeric("annual_days", { precision: 5, scale: 1 }).notNull().default("0"),
    sickDays: numeric("sick_days", { precision: 5, scale: 1 }).notNull().default("0"),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [unique("staff_leave_entitlements_staff_year_uniq").on(t.staffId, t.year)]
);

// 3f. Manual attendance corrections (missed tracking, present/absent/half day).
export const staffAttendanceAdjustments = pgTable(
  "staff_attendance_adjustments",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    staffId: uuid("staff_id")
      .notNull()
      .references(() => staff.id, { onDelete: "cascade" }),
    workDate: date("work_date").notNull(),
    kind: text("kind").notNull().default("manual_hours"), // present | absent | half_day | manual_hours
    hours: numeric("hours", { precision: 5, scale: 2 }).notNull().default("0"),
    note: text("note"),
    createdBy: uuid("created_by").references(() => staff.id, { onDelete: "set null" }),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [
    unique("staff_attendance_adjustments_staff_date_uniq").on(t.staffId, t.workDate),
    index("staff_attendance_adjustments_date_idx").on(t.workDate),
  ]
);

// 3g. Monthly payroll runs — frozen once finalized so later tracking changes
// cannot rewrite an issued payslip.
export const staffPayrollRuns = pgTable(
  "staff_payroll_runs",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    payrollMonth: text("payroll_month").notNull(), // YYYY-MM
    status: text("status").notNull().default("draft"), // draft | finalized | paid
    generatedBy: uuid("generated_by").references(() => staff.id, { onDelete: "set null" }),
    generatedAt: timestamp("generated_at", { withTimezone: true }).defaultNow().notNull(),
    finalizedAt: timestamp("finalized_at", { withTimezone: true }),
    paidAt: timestamp("paid_at", { withTimezone: true }),
    note: text("note"),
    totals: jsonb("totals").$type<Record<string, number>>(),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [unique("staff_payroll_runs_month_uniq").on(t.payrollMonth)]
);

// 3h. Frozen per-staff payroll lines (one per run + staffer).
export const staffPayrollItems = pgTable(
  "staff_payroll_items",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    runId: uuid("run_id")
      .notNull()
      .references(() => staffPayrollRuns.id, { onDelete: "cascade" }),
    staffId: uuid("staff_id")
      .notNull()
      .references(() => staff.id, { onDelete: "cascade" }),
    baseSalary: numeric("base_salary", { precision: 12, scale: 3 }).notNull().default("0"),
    currency: text("currency").notNull().default("KWD"), // salary currency frozen at generate time
    expectedHours: numeric("expected_hours", { precision: 7, scale: 2 }).notNull().default("0"),
    workedHours: numeric("worked_hours", { precision: 7, scale: 2 }).notNull().default("0"),
    paidLeaveHours: numeric("paid_leave_hours", { precision: 7, scale: 2 }).notNull().default("0"),
    unpaidHours: numeric("unpaid_hours", { precision: 7, scale: 2 }).notNull().default("0"),
    overtimeHours: numeric("overtime_hours", { precision: 7, scale: 2 }).notNull().default("0"),
    hourlyRate: numeric("hourly_rate", { precision: 12, scale: 3 }).notNull().default("0"),
    deduction: numeric("deduction", { precision: 12, scale: 3 }).notNull().default("0"),
    overtimeAmount: numeric("overtime_amount", { precision: 12, scale: 3 }).notNull().default("0"),
    netPay: numeric("net_pay", { precision: 12, scale: 3 }).notNull().default("0"),
    breakdown: jsonb("breakdown").$type<Record<string, unknown>>(),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [
    unique("staff_payroll_items_run_staff_uniq").on(t.runId, t.staffId),
    index("staff_payroll_items_staff_idx").on(t.staffId),
  ]
);

// 3h2. Manual payroll amount overrides per staff + month (like editable
// Client Records lines). Null column = use the calculated amount.
export const staffPayrollMonthEdits = pgTable(
  "staff_payroll_month_edits",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    staffId: uuid("staff_id")
      .notNull()
      .references(() => staff.id, { onDelete: "cascade" }),
    payrollMonth: text("payroll_month").notNull(), // YYYY-MM
    baseSalaryOverride: numeric("base_salary_override", { precision: 12, scale: 3 }),
    deductionOverride: numeric("deduction_override", { precision: 12, scale: 3 }),
    overtimeAmountOverride: numeric("overtime_amount_override", { precision: 12, scale: 3 }),
    updatedBy: uuid("updated_by").references(() => staff.id, { onDelete: "set null" }),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [unique("staff_payroll_month_edits_staff_month_uniq").on(t.staffId, t.payrollMonth)]
);

// 3h3. Extra payroll lines per staff + month (bonus, allowance, advance
// recovery...). Kind: earning | deduction. Frozen into the run breakdown
// at generate time.
export const staffPayrollLines = pgTable(
  "staff_payroll_lines",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    staffId: uuid("staff_id")
      .notNull()
      .references(() => staff.id, { onDelete: "cascade" }),
    payrollMonth: text("payroll_month").notNull(), // YYYY-MM
    kind: text("kind").notNull().default("earning"), // earning | deduction
    description: text("description").notNull(),
    amount: numeric("amount", { precision: 12, scale: 3 }).notNull().default("0"),
    createdBy: uuid("created_by").references(() => staff.id, { onDelete: "set null" }),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [index("staff_payroll_lines_staff_month_idx").on(t.staffId, t.payrollMonth)]
);

// 3i. Rate-limit counters (Postgres-backed so limits survive restarts and
// work across processes; one row per key, fixed windows).
export const rateLimits = pgTable("rate_limits", {
  key: text("key").primaryKey(),
  count: integer("count").notNull().default(0),
  resetAt: timestamp("reset_at", { withTimezone: true }).notNull(),
});

// 4. Invoices Table
export const invoices = pgTable(
  "invoices",
  {
  id: uuid("id").defaultRandom().primaryKey(),
  clientId: uuid("client_id").references(() => clients.id).notNull(),
  s3Key: text("s3_key").notNull().unique(),
  imageUrl: text("image_url").notNull(), // Internal reference key/URI, NEVER public
  status: invoiceStatusEnum("status").notNull().default("uploaded"),
  ocrData: jsonb("ocr_data").$type<{
    amount?: number | string | null;
    invoiceNo?: string | null;
    date?: string | null;
    vendor?: string | null;
    rawText?: string | null;
    confidence?: number | null;
    fieldConfidence?: Record<string, number> | null;
  } | null>(),
  ocrRetryCount: integer("ocr_retry_count").notNull().default(0),
  assignedTo: uuid("assigned_to").references(() => staff.id),
  priority: priorityEnum("priority").notNull().default("normal"),
  // Optional note typed by the client on the mobile app at upload time
  clientNote: text("client_note"),
  // Per-page notes (one entry per PDF page, may be empty strings)
  pageNotes: jsonb("page_notes").$type<string[] | null>(),
  // Which outlet of the client this invoice came from (null = Unspecified)
  outletId: uuid("outlet_id").references(() => outlets.id),
  // Main upload category (sales/purchase/expense/asset/other).
  // When 'other', categoryDetail holds the custom text (required).
  category: text("category").notNull().default("sales_invoice"),
  categoryDetail: text("category_detail"),
  // Which client-staff member uploaded (null = client owner themself)
  uploadedByStaffId: uuid("uploaded_by_staff_id").references(() => clientStaff.id, { onDelete: "set null" }),
  // Job number + completion date: assigned automatically when the invoice is
  // moved to `collected` (JC-YYYYMMDD-0001, daily sequence). Unique so two
  // concurrent completes can never share a number.
  jobNumber: text("job_number").unique(),
  completedAt: timestamp("completed_at", { withTimezone: true }),
  // Soft delete (Phase 2.2): rows are never hard-deleted via API. Queries
  // must exclude deleted rows (see `notDeleted` in lib/invoice-access).
  deletedAt: timestamp("deleted_at", { withTimezone: true }),
  deletedBy: text("deleted_by"),
  deleteReason: text("delete_reason"),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [
    index("invoices_status_created_idx").on(t.status, t.createdAt.desc()),
    index("invoices_assigned_status_idx").on(t.assignedTo, t.status),
    index("invoices_client_created_idx").on(t.clientId, t.createdAt.desc()),
    index("invoices_outlet_idx").on(t.outletId),
    index("invoices_deleted_idx").on(t.deletedAt),
  ]
);

// 5. Assignments Table
export const assignments = pgTable(
  "assignments",
  {
  id: uuid("id").defaultRandom().primaryKey(),
  invoiceId: uuid("invoice_id").references(() => invoices.id, { onDelete: "cascade" }).notNull(),
  staffId: uuid("staff_id").references(() => staff.id).notNull(),
  assignedBy: uuid("assigned_by").references(() => staff.id).notNull(),
  assignedAt: timestamp("assigned_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [index("assignments_invoice_idx").on(t.invoiceId)]
);

// 6. Invoice Status Log (Audit Trail)
export const invoiceStatusLog = pgTable(
  "invoice_status_log",
  {
  id: uuid("id").defaultRandom().primaryKey(),
  invoiceId: uuid("invoice_id").references(() => invoices.id, { onDelete: "cascade" }).notNull(),
  status: invoiceStatusEnum("status").notNull(),
  changedBy: uuid("changed_by").references(() => staff.id), // Nullable: null means system/automated e.g. OCR worker
  note: text("note"),
  timestamp: timestamp("timestamp", { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [index("invoice_status_log_invoice_idx").on(t.invoiceId, t.timestamp.desc())]
);

// 6b. Append-only audit log (Phase 2.2): who did what, with before/after.
// Deliberately NO foreign keys and NO cascade — history must survive the
// rows it describes. NOTHING in the codebase may UPDATE or DELETE these rows.
export const auditLog = pgTable(
  "audit_log",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    at: timestamp("at", { withTimezone: true }).defaultNow().notNull(),
    actorType: text("actor_type").notNull(), // 'staff' | 'client' | 'client_staff' | 'system'
    actorId: text("actor_id"),
    action: text("action").notNull(),
    entityType: text("entity_type").notNull(),
    entityId: text("entity_id"),
    before: jsonb("before"),
    after: jsonb("after"),
    meta: jsonb("meta"),
    ip: text("ip"),
  },
  (t) => [
    index("audit_log_entity_idx").on(t.entityType, t.entityId, t.at.desc()),
    index("audit_log_at_idx").on(t.at.desc()),
  ]
);

// 7. Invoice Reports — Excel work products the OFFICE STAFF produce per
// invoice (generated from the invoice, or a custom .xlsx upload). The CLIENT
// downloads the latest report from the mobile app.
export const invoiceReports = pgTable(
  "invoice_reports",
  {
  id: uuid("id").defaultRandom().primaryKey(),
  invoiceId: uuid("invoice_id").references(() => invoices.id, { onDelete: "cascade" }).notNull(),
  // S3 key of the .xlsx file (reports/<invoiceId>/<file>)
  s3Key: text("s3_key").notNull().unique(),
  fileName: text("file_name").notNull(),
  // Note typed by office staff while uploading (shown to the client app)
  notes: text("notes"),
  // "generated" = built by the server from invoice data; "uploaded" = staff file
  source: text("source").notNull().default("uploaded"),
  uploadedBy: uuid("uploaded_by").references(() => staff.id),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  // Soft delete ("Trash"): the row + S3 object stay so it can be restored.
  // deleteReason is the staff/admin remark ("why was this deleted").
  deletedAt: timestamp("deleted_at", { withTimezone: true }),
  deletedBy: uuid("deleted_by").references(() => staff.id),
  deleteReason: text("delete_reason"),
  },
  (t) => [
    index("invoice_reports_invoice_idx").on(t.invoiceId, t.createdAt.desc()),
    index("invoice_reports_deleted_idx").on(t.deletedAt),
  ]
);

// 8. Invoice Messages — the client↔staff conversation thread per invoice.
// senderType "staff" = office staff/admin; "client" = owner OR team member
// (senderName snapshots who wrote it). kind "request_report" = the client
// asking for a particular report. Read flags drive "new message" dots.
export const invoiceMessages = pgTable(
  "invoice_messages",
  {
  id: uuid("id").defaultRandom().primaryKey(),
  invoiceId: uuid("invoice_id").references(() => invoices.id, { onDelete: "cascade" }).notNull(),
  senderType: text("sender_type").notNull(), // "staff" | "client"
  senderId: text("sender_id").notNull(),
  senderName: text("sender_name").notNull(),
  kind: text("kind").notNull().default("text"), // "text" | "request_report" | "system"
  body: text("body").notNull(),
  isReadByStaff: boolean("is_read_by_staff").notNull().default(false),
  isReadByClient: boolean("is_read_by_client").notNull().default(false),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [
    index("invoice_messages_invoice_idx").on(t.invoiceId, t.createdAt),
    index("invoice_messages_unread_idx").on(t.invoiceId, t.isReadByClient),
  ]
);

// 8b. Message Drafts — unsent office replies, one per staff member + invoice.
// Drafts never leave the office; sending posts to the invoice thread.
export const messageDrafts = pgTable(
  "message_drafts",
  {
  id: uuid("id").defaultRandom().primaryKey(),
  staffId: uuid("staff_id").references(() => staff.id, { onDelete: "cascade" }).notNull(),
  invoiceId: uuid("invoice_id").references(() => invoices.id, { onDelete: "cascade" }).notNull(),
  body: text("body").notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [
    index("message_drafts_staff_idx").on(t.staffId),
    unique("message_drafts_staff_invoice_uniq").on(t.staffId, t.invoiceId),
  ]
);

export const notificationDismissals = pgTable(
  "notification_dismissals",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    staffId: uuid("staff_id").references(() => staff.id, { onDelete: "cascade" }).notNull(),
    notificationKey: text("notification_key").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [
    index("notification_dismissals_staff_idx").on(t.staffId),
    unique("notification_dismissals_staff_key_uniq").on(t.staffId, t.notificationKey),
  ]
);

// 8c. Assistant Chat — scoped staff↔bot conversation per outlet or invoice.
// scopeId is text so the synthetic "none" outlet group is addressable too.
// Attachments live in S3 under chat/<uuid>-<name>; the row keeps key + name.
export const chatMessages = pgTable(
  "chat_messages",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    scopeType: text("scope_type").notNull(), // "outlet" | "invoice"
    scopeId: text("scope_id").notNull(),
    senderType: text("sender_type").notNull(), // "staff" | "bot"
    senderId: text("sender_id").notNull(), // staff uuid | "bot"
    body: text("body"),
    attachmentS3Key: text("attachment_s3_key"),
    attachmentName: text("attachment_name"),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [index("chat_messages_scope_idx").on(t.scopeType, t.scopeId, t.createdAt)]
);

// 8d. Staff Direct Messages — internal office notes addressed to a staff
// member (admin Compose "To: Staff"). These never touch a client thread.
export const staffMessages = pgTable(
  "staff_messages",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    senderId: uuid("sender_id").references(() => staff.id, { onDelete: "cascade" }).notNull(),
    recipientId: uuid("recipient_id").references(() => staff.id, { onDelete: "cascade" }).notNull(),
    body: text("body").notNull(),
    isRead: boolean("is_read").notNull().default(false),
    // One Compose send shares a batch id across every recipient.
    batchId: uuid("batch_id").defaultRandom().notNull(),
    // "direct" office note | "client_copy" delivered copy of a client message.
    source: text("source").notNull().default("direct"),
    // For client_copy rows: the client the copied message was addressed to.
    clientId: uuid("client_id").references(() => clients.id, { onDelete: "cascade" }),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [
    index("staff_messages_recipient_idx").on(t.recipientId, t.createdAt),
    index("staff_messages_sender_idx").on(t.senderId, t.createdAt),
    index("staff_messages_batch_idx").on(t.batchId),
    index("staff_messages_client_idx").on(t.clientId),
  ]
);

// 8e. Client Direct Messages — general office↔client notes that do not
// belong to any invoice (Compose "To: Client"). Invoice threads stay in
// invoice_messages; this is common communication only.
export const clientMessages = pgTable(
  "client_messages",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    clientId: uuid("client_id").references(() => clients.id, { onDelete: "cascade" }).notNull(),
    senderType: text("sender_type").notNull().default("staff"), // "staff" | "client"
    senderId: text("sender_id").notNull(),
    senderName: text("sender_name").notNull(),
    body: text("body").notNull(),
    isReadByStaff: boolean("is_read_by_staff").notNull().default(false),
    isReadByClient: boolean("is_read_by_client").notNull().default(false),
    // One Compose send shares a batch id across every recipient.
    batchId: uuid("batch_id").defaultRandom().notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [
    index("client_messages_client_idx").on(t.clientId, t.createdAt),
    index("client_messages_sender_idx").on(t.senderType, t.createdAt),
    index("client_messages_batch_idx").on(t.batchId),
  ]
);

// 5d. Client Records - generic client-scoped entries for the admin client
// profile (services, tasks, documents, billing, payments, meetings,
// notifications). Invoices/reports/messages keep their dedicated tables.
export const clientRecords = pgTable(
  "client_records",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    clientId: uuid("client_id").references(() => clients.id, { onDelete: "cascade" }).notNull(),
    type: text("type").notNull(), // service | task | document | billing | payment | meeting | notification
    title: text("title").notNull(),
    amount: numeric("amount", { precision: 12, scale: 3 }).notNull().default("0"),
    recordDate: date("record_date"),
    status: text("status").notNull().default("pending"), // pending | active | paid | completed | overdue | cancelled
    assignedTo: text("assigned_to"),
    description: text("description"),
    // Work-details line items (Add Service side panel).
    workCategory: text("work_category"),
    quantity: numeric("quantity", { precision: 12, scale: 3 }).default("0").notNull(),
    rate: numeric("rate", { precision: 12, scale: 3 }).default("0").notNull(),
    discountPercent: numeric("discount_percent", { precision: 5, scale: 2 }).default("0").notNull(),
    // Overall discount for the whole saved work batch (%), on top of the
    // per-line discount. Repeat the value on each line of the same save.
    overallDiscountPercent: numeric("overall_discount_percent", { precision: 5, scale: 2 })
      .default("0")
      .notNull(),
    // Fixed overall discount (KWD) as an alternative to the percentage.
    overallDiscountAmount: numeric("overall_discount_amount", { precision: 12, scale: 3 })
      .default("0")
      .notNull(),
    taxPercent: numeric("tax_percent", { precision: 5, scale: 2 }).default("5").notNull(),
    // Staff id of the admin who created the row (plain text, no FK).
    createdById: text("created_by_id"),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [
    index("client_records_client_type_idx").on(t.clientId, t.type),
    index("client_records_date_idx").on(t.recordDate),
  ]
);

export const clientPaymentReminders = pgTable("client_payment_reminders", {
  id: uuid("id").defaultRandom().primaryKey(),
  clientId: uuid("client_id")
    .references(() => clients.id, { onDelete: "cascade" })
    .notNull()
    .unique(),
  enabled: boolean("enabled").default(true).notNull(),
  daysBefore: integer("days_before").default(3).notNull(),
  /** Due date (YYYY-MM-DD) the reminder was last sent for — guards duplicates. */
  lastSentKey: text("last_sent_key"),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
});

// 5e. Monthly Work Invoices — one closed bill per client + billing month.
// Work lines stay in client_records while the invoice is open; at close time
// a snapshot is stored here so later work edits cannot rewrite old bills.
export const workInvoices = pgTable(
  "work_invoices",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    clientId: uuid("client_id")
      .references(() => clients.id, { onDelete: "cascade" })
      .notNull(),
    invoiceNo: text("invoice_no").notNull().unique(),
    billMonth: text("bill_month").notNull(), // YYYY-MM (billing month, cut-off aware)
    periodStart: date("period_start").notNull(),
    periodEnd: date("period_end").notNull(),
    status: text("status").notNull().default("open"), // open | closed | sent | void
    baseFee: numeric("base_fee", { precision: 12, scale: 3 }).notNull().default("0"),
    subtotal: numeric("subtotal", { precision: 12, scale: 3 }).notNull().default("0"),
    discount: numeric("discount", { precision: 12, scale: 3 }).notNull().default("0"),
    tax: numeric("tax", { precision: 12, scale: 3 }).notNull().default("0"),
    total: numeric("total", { precision: 12, scale: 3 }).notNull().default("0"),
    lines: jsonb("lines").$type<Record<string, unknown>[]>().notNull().default([]),
    closedAt: timestamp("closed_at", { withTimezone: true }),
    // Notification is queued on the 1st but sent only on an admin click.
    notifyStatus: text("notify_status").notNull().default("none"), // none | queued | sent
    queuedAt: timestamp("queued_at", { withTimezone: true }),
    sentAt: timestamp("sent_at", { withTimezone: true }),
    sentById: text("sent_by_id"),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [
    unique("work_invoices_client_month_uniq").on(t.clientId, t.billMonth),
    index("work_invoices_month_idx").on(t.billMonth),
    index("work_invoices_status_idx").on(t.status),
  ]
);

// Relations
export const clientsRelations = relations(clients, ({ many, one }) => ({
  invoices: many(invoices),
  outlets: many(outlets),
  team: many(clientStaff),
  records: many(clientRecords),
  assignedStaff: one(staff, {
    fields: [clients.assignedStaffId],
    references: [staff.id],
  }),
}));

export const clientRecordsRelations = relations(clientRecords, ({ one }) => ({
  client: one(clients, {
    fields: [clientRecords.clientId],
    references: [clients.id],
  }),
}));

export const clientStaffRelations = relations(clientStaff, ({ one, many }) => ({
  client: one(clients, {
    fields: [clientStaff.clientId],
    references: [clients.id],
  }),
  // NOTE: no `outlet` relation here — outlets <-> clientStaff would be a
  // circular relation pair that breaks TS inference. Outlet names for team
  // rows are fetched with a separate query (see GET /api/client-team).
  uploads: many(invoices),
}));

export const outletsRelations = relations(outlets, ({ one, many }) => ({
  client: one(clients, {
    fields: [outlets.clientId],
    references: [clients.id],
  }),
  createdBy: one(clientStaff, {
    fields: [outlets.createdByStaffId],
    references: [clientStaff.id],
  }),
  assignedStaff: one(staff, {
    fields: [outlets.assignedStaffId],
    references: [staff.id],
  }),
  invoices: many(invoices),
  staffMembers: many(outletStaff),
}));

export const outletStaffRelations = relations(outletStaff, ({ one }) => ({
  outlet: one(outlets, {
    fields: [outletStaff.outletId],
    references: [outlets.id],
  }),
  staff: one(staff, {
    fields: [outletStaff.staffId],
    references: [staff.id],
  }),
}));

export const staffRelations = relations(staff, ({ many }) => ({
  assignedInvoices: many(invoices),
  assignmentsGiven: many(assignments, { relationName: "assigner" }),
  assignmentsReceived: many(assignments, { relationName: "assignee" }),
  statusLogs: many(invoiceStatusLog),
  outletMemberships: many(outletStaff),
}));

export const invoicesRelations = relations(invoices, ({ one, many }) => ({
  client: one(clients, {
    fields: [invoices.clientId],
    references: [clients.id],
  }),
  assignedStaff: one(staff, {
    fields: [invoices.assignedTo],
    references: [staff.id],
  }),
  outlet: one(outlets, {
    fields: [invoices.outletId],
    references: [outlets.id],
  }),
  uploadedBy: one(clientStaff, {
    fields: [invoices.uploadedByStaffId],
    references: [clientStaff.id],
  }),
  assignments: many(assignments),
  statusLogs: many(invoiceStatusLog),
  reports: many(invoiceReports),
  messages: many(invoiceMessages),
}));

export const assignmentsRelations = relations(assignments, ({ one }) => ({
  invoice: one(invoices, {
    fields: [assignments.invoiceId],
    references: [invoices.id],
  }),
  staff: one(staff, {
    fields: [assignments.staffId],
    references: [staff.id],
    relationName: "assignee",
  }),
  assigner: one(staff, {
    fields: [assignments.assignedBy],
    references: [staff.id],
    relationName: "assigner",
  }),
}));

export const invoiceStatusLogRelations = relations(invoiceStatusLog, ({ one }) => ({
  invoice: one(invoices, {
    fields: [invoiceStatusLog.invoiceId],
    references: [invoices.id],
  }),
  actor: one(staff, {
    fields: [invoiceStatusLog.changedBy],
    references: [staff.id],
  }),
}));

export const invoiceReportsRelations = relations(invoiceReports, ({ one }) => ({
  invoice: one(invoices, {
    fields: [invoiceReports.invoiceId],
    references: [invoices.id],
  }),
}));

export const invoiceMessagesRelations = relations(invoiceMessages, ({ one }) => ({
  invoice: one(invoices, {
    fields: [invoiceMessages.invoiceId],
    references: [invoices.id],
  }),
}));

export const messageDraftsRelations = relations(messageDrafts, ({ one }) => ({
  invoice: one(invoices, {
    fields: [messageDrafts.invoiceId],
    references: [invoices.id],
  }),
}));
