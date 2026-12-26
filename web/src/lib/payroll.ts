import { and, asc, desc, eq, gte, inArray, isNull, lte, or, sql } from "drizzle-orm";
import { db } from "@/db";
import {
  staff,
  staffAttendanceAdjustments,
  staffLeaveEntitlements,
  staffLeaveRequests,
  staffOffDays,
  staffPayrollItems,
  staffPayrollLines,
  staffPayrollMonthEdits,
  staffPayrollRuns,
  staffSalaryTerms,
} from "@/db/schema";
import { PRESENCE_TZ } from "@/lib/presence";
import { BadRequestError, ConflictError, NotFoundError } from "@/lib/http-errors";

const HEARTBEAT_GRACE_SECONDS = 60;
const LEAVE_TYPES = ["annual", "sick", "unpaid", "other"] as const;
export type LeaveType = (typeof LEAVE_TYPES)[number];
const PAID_LEAVE_TYPES: LeaveType[] = ["annual", "sick", "other"];

export function isLeaveType(value: unknown): value is LeaveType {
  return typeof value === "string" && (LEAVE_TYPES as readonly string[]).includes(value);
}

// ---------------------------------------------------------------- month utils

export function isValidMonth(month: string): boolean {
  return /^\d{4}-(0[1-9]|1[0-2])$/.test(month);
}

export function currentMonth(now = new Date()): string {
  // Business timezone month (Asia/Colombo by default).
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: PRESENCE_TZ,
    year: "numeric",
    month: "2-digit",
  }).formatToParts(now);
  const year = parts.find((p) => p.type === "year")?.value;
  const mon = parts.find((p) => p.type === "month")?.value;
  return `${year}-${mon}`;
}

export function monthBounds(month: string) {
  if (!isValidMonth(month)) throw new BadRequestError("Month must be YYYY-MM.");
  const [y, m] = month.split("-").map(Number);
  const totalDays = new Date(Date.UTC(y, m, 0)).getUTCDate();
  const dates: string[] = [];
  for (let day = 1; day <= totalDays; day += 1) {
    dates.push(`${month}-${String(day).padStart(2, "0")}`);
  }
  const nextMonth = m === 12 ? `${y + 1}-01` : `${y}-${String(m + 1).padStart(2, "0")}`;
  return { month, year: y, monthNumber: m, start: dates[0], end: dates[dates.length - 1], nextStart: `${nextMonth}-01`, dates };
}

function weekdayOf(date: string): number {
  // 1 = Monday … 7 = Sunday (ISO).
  const [y, m, d] = date.split("-").map(Number);
  const jsDay = new Date(Date.UTC(y, m - 1, d)).getUTCDay();
  return jsDay === 0 ? 7 : jsDay;
}

function round(value: number, digits: number): number {
  const factor = 10 ** digits;
  return Math.round((Number(value) || 0) * factor) / factor;
}

function rowsOf<T>(result: unknown): T[] {
  if (Array.isArray(result)) return result as T[];
  const rows = (result as { rows?: T[] } | null)?.rows;
  return Array.isArray(rows) ? rows : [];
}

function num(value: unknown): number {
  return Number(value) || 0;
}

// ------------------------------------------------------------------- salary

export const SALARY_CURRENCIES = ["KWD", "IND"] as const;
export type SalaryCurrency = (typeof SALARY_CURRENCIES)[number];

export const EMPLOYMENT_TYPES = ["regular", "freelancing"] as const;
export type EmploymentType = (typeof EMPLOYMENT_TYPES)[number];

export function isSalaryCurrency(value: unknown): value is SalaryCurrency {
  return typeof value === "string" && (SALARY_CURRENCIES as readonly string[]).includes(value);
}

export function isEmploymentType(value: unknown): value is EmploymentType {
  return typeof value === "string" && (EMPLOYMENT_TYPES as readonly string[]).includes(value);
}

export type SalaryTerm = {
  id: string;
  staffId: string;
  baseSalary: number;
  currency: SalaryCurrency;
  joiningDate: string | null;
  country: string | null;
  employmentType: EmploymentType;
  dailyHours: number;
  offDaysPerWeek: number;
  overtimeMultiplier: number;
  effectiveFrom: string;
  note: string | null;
  createdAt: string;
};

function mapTerm(row: typeof staffSalaryTerms.$inferSelect): SalaryTerm {
  return {
    id: row.id,
    staffId: row.staffId,
    baseSalary: num(row.baseSalary),
    currency: isSalaryCurrency(row.currency) ? row.currency : "KWD",
    joiningDate: row.joiningDate ?? null,
    country: row.country ?? null,
    employmentType: isEmploymentType(row.employmentType) ? row.employmentType : "regular",
    dailyHours: num(row.dailyHours),
    offDaysPerWeek: row.offDaysPerWeek,
    overtimeMultiplier: num(row.overtimeMultiplier),
    effectiveFrom: row.effectiveFrom,
    note: row.note,
    createdAt: new Date(row.createdAt).toISOString(),
  };
}

export async function getSalaryTerms(staffId: string): Promise<SalaryTerm[]> {
  const rows = await db
    .select()
    .from(staffSalaryTerms)
    .where(eq(staffSalaryTerms.staffId, staffId))
    .orderBy(desc(staffSalaryTerms.effectiveFrom));
  return rows.map(mapTerm);
}

/** Newest term that was in force at the end of the month. */
export async function getSalaryTermForMonth(staffId: string, month: string): Promise<SalaryTerm | null> {
  const { end } = monthBounds(month);
  const [row] = await db
    .select()
    .from(staffSalaryTerms)
    .where(and(eq(staffSalaryTerms.staffId, staffId), lte(staffSalaryTerms.effectiveFrom, end)))
    .orderBy(desc(staffSalaryTerms.effectiveFrom))
    .limit(1);
  return row ? mapTerm(row) : null;
}

export type SalaryTermInput = {
  baseSalary: number;
  currency: SalaryCurrency;
  joiningDate: string;
  country: string;
  employmentType: EmploymentType;
  dailyHours?: number;
  offDaysPerWeek?: number;
  overtimeMultiplier?: number;
  effectiveFrom?: string;
  note?: string | null;
};

export async function upsertSalaryTerm(staffId: string, input: SalaryTermInput, actorId: string) {
  const [existingStaff] = await db.select({ id: staff.id }).from(staff).where(eq(staff.id, staffId)).limit(1);
  if (!existingStaff) throw new NotFoundError("Staff member not found");
  // Mandatory profile fields.
  if (!isSalaryCurrency(input.currency)) throw new BadRequestError("Select a salary currency (KWD or IND).");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(input.joiningDate)) {
    throw new BadRequestError("Joining date is required (YYYY-MM-DD).");
  }
  if (!input.country?.trim()) throw new BadRequestError("Country is required.");
  if (!isEmploymentType(input.employmentType)) {
    throw new BadRequestError("Select employment type (Regular or Freelancing).");
  }
  if (!Number.isFinite(input.baseSalary) || input.baseSalary < 0) {
    throw new BadRequestError("Base salary is required and cannot be negative.");
  }
  // Optional schedule fields fall back to defaults.
  const dailyHours = input.dailyHours ?? 9;
  const offDaysPerWeek = input.offDaysPerWeek ?? 1;
  const overtimeMultiplier = input.overtimeMultiplier ?? 1;
  const effectiveFrom = input.effectiveFrom?.trim() ? input.effectiveFrom : input.joiningDate;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(effectiveFrom)) {
    throw new BadRequestError("Effective date must be YYYY-MM-DD.");
  }
  if (dailyHours <= 0 || dailyHours > 24) throw new BadRequestError("Daily hours must be between 0 and 24.");
  if (offDaysPerWeek < 0 || offDaysPerWeek > 7) throw new BadRequestError("Off days per week must be 0–7.");
  if (overtimeMultiplier < 0 || overtimeMultiplier > 10) {
    throw new BadRequestError("Overtime multiplier must be between 0 and 10.");
  }

  const values = {
    staffId,
    baseSalary: String(round(input.baseSalary, 3)),
    currency: input.currency,
    joiningDate: input.joiningDate,
    country: input.country.trim(),
    employmentType: input.employmentType,
    dailyHours: String(round(dailyHours, 2)),
    offDaysPerWeek: Math.trunc(offDaysPerWeek),
    overtimeMultiplier: String(round(overtimeMultiplier, 2)),
    effectiveFrom,
    note: input.note?.trim() || null,
    createdBy: actorId,
  };
  const [row] = await db
    .insert(staffSalaryTerms)
    .values(values)
    .onConflictDoUpdate({
      target: [staffSalaryTerms.staffId, staffSalaryTerms.effectiveFrom],
      set: {
        baseSalary: values.baseSalary,
        currency: values.currency,
        joiningDate: values.joiningDate,
        country: values.country,
        employmentType: values.employmentType,
        dailyHours: values.dailyHours,
        offDaysPerWeek: values.offDaysPerWeek,
        overtimeMultiplier: values.overtimeMultiplier,
        note: values.note,
        createdBy: values.createdBy,
      },
    })
    .returning();
  return mapTerm(row);
}

// ------------------------------------------------- payroll month edits/lines
// Manual, records-style edits on top of the calculated month amounts:
// amount overrides (base / deduction / overtime) plus extra earning or
// deduction lines (bonus, allowance, advance recovery...). Locked once the
// month's run is finalized or paid.

export const PAYROLL_LINE_KINDS = ["earning", "deduction"] as const;
export type PayrollLineKind = (typeof PAYROLL_LINE_KINDS)[number];

export function isPayrollLineKind(value: unknown): value is PayrollLineKind {
  return typeof value === "string" && (PAYROLL_LINE_KINDS as readonly string[]).includes(value);
}

export type PayrollLine = {
  id: string;
  staffId: string;
  month: string;
  kind: PayrollLineKind;
  description: string;
  amount: number;
  createdAt: string;
};

export type PayrollMonthEdit = {
  baseSalaryOverride: number | null;
  deductionOverride: number | null;
  overtimeAmountOverride: number | null;
};

function mapPayrollLine(row: typeof staffPayrollLines.$inferSelect): PayrollLine {
  return {
    id: row.id,
    staffId: row.staffId,
    month: row.payrollMonth,
    kind: isPayrollLineKind(row.kind) ? row.kind : "earning",
    description: row.description,
    amount: num(row.amount),
    createdAt: new Date(row.createdAt).toISOString(),
  };
}

export async function getPayrollLines(staffId: string, month: string): Promise<PayrollLine[]> {
  monthBounds(month);
  const rows = await db
    .select()
    .from(staffPayrollLines)
    .where(and(eq(staffPayrollLines.staffId, staffId), eq(staffPayrollLines.payrollMonth, month)))
    .orderBy(asc(staffPayrollLines.createdAt), asc(staffPayrollLines.id));
  return rows.map(mapPayrollLine);
}

async function getMonthEditRow(staffId: string, month: string) {
  const [row] = await db
    .select()
    .from(staffPayrollMonthEdits)
    .where(and(eq(staffPayrollMonthEdits.staffId, staffId), eq(staffPayrollMonthEdits.payrollMonth, month)))
    .limit(1);
  return row ?? null;
}

export async function getPayrollRunStatus(month: string): Promise<string | null> {
  const [run] = await db
    .select({ status: staffPayrollRuns.status })
    .from(staffPayrollRuns)
    .where(eq(staffPayrollRuns.payrollMonth, month))
    .limit(1);
  return run?.status ?? null;
}

/** Finalized/paid runs freeze the month — edits are rejected. */
export async function assertPayrollMonthEditable(month: string) {
  const status = await getPayrollRunStatus(month);
  if (status && status !== "draft") {
    throw new ConflictError(`Payroll ${month} is ${status} — amounts are frozen.`);
  }
  return status;
}

export async function getPayrollMonthData(staffId: string, month: string) {
  monthBounds(month);
  const [editRow, lines, runStatus] = await Promise.all([
    getMonthEditRow(staffId, month),
    getPayrollLines(staffId, month),
    getPayrollRunStatus(month),
  ]);
  const edit: PayrollMonthEdit | null = editRow
    ? {
        baseSalaryOverride: editRow.baseSalaryOverride != null ? num(editRow.baseSalaryOverride) : null,
        deductionOverride: editRow.deductionOverride != null ? num(editRow.deductionOverride) : null,
        overtimeAmountOverride:
          editRow.overtimeAmountOverride != null ? num(editRow.overtimeAmountOverride) : null,
      }
    : null;
  return {
    month,
    edit,
    lines,
    locked: Boolean(runStatus && runStatus !== "draft"),
    runStatus: runStatus ?? "none",
  };
}

function validateOverrideAmount(value: number | null | undefined, label: string): number | null {
  if (value === undefined || value === null) return null;
  if (!Number.isFinite(value) || value < 0) throw new BadRequestError(`${label} cannot be negative.`);
  return round(value, 3);
}

export async function upsertPayrollMonthEdit(
  staffId: string,
  month: string,
  input: PayrollMonthEdit,
  actorId: string
): Promise<PayrollMonthEdit> {
  monthBounds(month);
  await assertPayrollMonthEditable(month);
  const values = {
    baseSalaryOverride: validateOverrideAmount(input.baseSalaryOverride, "Base salary"),
    deductionOverride: validateOverrideAmount(input.deductionOverride, "Deduction"),
    overtimeAmountOverride: validateOverrideAmount(input.overtimeAmountOverride, "Overtime pay"),
  };
  const [row] = await db
    .insert(staffPayrollMonthEdits)
    .values({
      staffId,
      payrollMonth: month,
      baseSalaryOverride: values.baseSalaryOverride != null ? String(values.baseSalaryOverride) : null,
      deductionOverride: values.deductionOverride != null ? String(values.deductionOverride) : null,
      overtimeAmountOverride:
        values.overtimeAmountOverride != null ? String(values.overtimeAmountOverride) : null,
      updatedBy: actorId,
      updatedAt: new Date(),
    })
    .onConflictDoUpdate({
      target: [staffPayrollMonthEdits.staffId, staffPayrollMonthEdits.payrollMonth],
      set: {
        baseSalaryOverride: values.baseSalaryOverride != null ? String(values.baseSalaryOverride) : null,
        deductionOverride: values.deductionOverride != null ? String(values.deductionOverride) : null,
        overtimeAmountOverride:
          values.overtimeAmountOverride != null ? String(values.overtimeAmountOverride) : null,
        updatedBy: actorId,
        updatedAt: new Date(),
      },
    })
    .returning();
  return {
    baseSalaryOverride: row.baseSalaryOverride != null ? num(row.baseSalaryOverride) : null,
    deductionOverride: row.deductionOverride != null ? num(row.deductionOverride) : null,
    overtimeAmountOverride: row.overtimeAmountOverride != null ? num(row.overtimeAmountOverride) : null,
  };
}

function validateLineInput(input: { kind: string; description: string; amount: number }) {
  if (!isPayrollLineKind(input.kind)) throw new BadRequestError("Line type must be earning or deduction.");
  const description = input.description?.trim() ?? "";
  if (!description) throw new BadRequestError("Description is required.");
  if (description.length > 200) throw new BadRequestError("Description is too long.");
  if (!Number.isFinite(input.amount) || input.amount < 0) {
    throw new BadRequestError("Amount cannot be negative.");
  }
  return { kind: input.kind, description, amount: round(input.amount, 3) };
}

export async function createPayrollLine(
  staffId: string,
  month: string,
  input: { kind: string; description: string; amount: number },
  actorId: string
): Promise<PayrollLine> {
  monthBounds(month);
  await assertPayrollMonthEditable(month);
  const clean = validateLineInput(input);
  const [row] = await db
    .insert(staffPayrollLines)
    .values({
      staffId,
      payrollMonth: month,
      kind: clean.kind,
      description: clean.description,
      amount: String(clean.amount),
      createdBy: actorId,
    })
    .returning();
  return mapPayrollLine(row);
}

async function loadOwnedLine(staffId: string, lineId: string) {
  const [row] = await db.select().from(staffPayrollLines).where(eq(staffPayrollLines.id, lineId)).limit(1);
  if (!row || row.staffId !== staffId) throw new NotFoundError("Payroll line not found");
  return row;
}

export async function updatePayrollLine(
  staffId: string,
  lineId: string,
  input: { kind: string; description: string; amount: number }
): Promise<PayrollLine> {
  const existing = await loadOwnedLine(staffId, lineId);
  await assertPayrollMonthEditable(existing.payrollMonth);
  const clean = validateLineInput(input);
  const [row] = await db
    .update(staffPayrollLines)
    .set({ kind: clean.kind, description: clean.description, amount: String(clean.amount), updatedAt: new Date() })
    .where(eq(staffPayrollLines.id, lineId))
    .returning();
  return mapPayrollLine(row);
}

export async function deletePayrollLine(staffId: string, lineId: string): Promise<string> {
  const existing = await loadOwnedLine(staffId, lineId);
  await assertPayrollMonthEditable(existing.payrollMonth);
  await db.delete(staffPayrollLines).where(eq(staffPayrollLines.id, lineId));
  return existing.payrollMonth;
}

// ------------------------------------------------------------------ off days

export type OffDayRow = {
  id: string;
  staffId: string | null;
  offDate: string;
  kind: string;
  note: string | null;
};

export async function getOffDays(staffId: string, month: string): Promise<OffDayRow[]> {
  const { start, end } = monthBounds(month);
  const rows = await db
    .select()
    .from(staffOffDays)
    .where(
      and(
        or(eq(staffOffDays.staffId, staffId), isNull(staffOffDays.staffId)),
        gte(staffOffDays.offDate, start),
        lte(staffOffDays.offDate, end)
      )
    )
    .orderBy(asc(staffOffDays.offDate));
  return rows.map((r) => ({
    id: r.id,
    staffId: r.staffId,
    offDate: r.offDate,
    kind: r.kind,
    note: r.note,
  }));
}

export async function addOffDays(
  staffId: string | null,
  dates: string[],
  kind: "off" | "holiday",
  note: string | null,
  actorId: string
) {
  const month = dates[0]?.slice(0, 7) || currentMonth();
  const { start, end } = monthBounds(month);
  const clean = Array.from(new Set(dates.filter((d) => /^\d{4}-\d{2}-\d{2}$/.test(d))));
  if (clean.length === 0) throw new BadRequestError("Pick at least one date.");
  if (clean.some((d) => d < start || d > end)) {
    throw new BadRequestError("Off days must stay inside one month.");
  }
  // No unique index on (staff_id, off_date) — and NULL staff_id (company
  // holidays) never dedupes in SQL anyway, so check existing dates explicitly.
  const existing = await db
    .select({ offDate: staffOffDays.offDate })
    .from(staffOffDays)
    .where(
      and(
        staffId ? eq(staffOffDays.staffId, staffId) : isNull(staffOffDays.staffId),
        inArray(staffOffDays.offDate, clean)
      )
    );
  const taken = new Set(existing.map((r) => r.offDate));
  const fresh = clean.filter((d) => !taken.has(d));
  if (fresh.length > 0) {
    await db.insert(staffOffDays).values(
      fresh.map((offDate) => ({
        staffId,
        offDate,
        kind,
        note: note?.trim() || null,
        createdBy: actorId,
      }))
    );
  }
  return staffId ? getOffDays(staffId, month) : getCompanyHolidays(month);
}

export async function getCompanyHolidays(month: string): Promise<OffDayRow[]> {
  const { start, end } = monthBounds(month);
  const rows = await db
    .select()
    .from(staffOffDays)
    .where(and(isNull(staffOffDays.staffId), gte(staffOffDays.offDate, start), lte(staffOffDays.offDate, end)))
    .orderBy(asc(staffOffDays.offDate));
  return rows.map((r) => ({ id: r.id, staffId: null, offDate: r.offDate, kind: r.kind, note: r.note }));
}

export async function deleteOffDay(id: string) {
  const [row] = await db.delete(staffOffDays).where(eq(staffOffDays.id, id)).returning({ id: staffOffDays.id });
  if (!row) throw new NotFoundError("Off day not found");
}

// --------------------------------------------------------------- attendance

export type AttendanceAdjustment = { kind: string; hours: number; note: string | null };

export type AttendanceDay = {
  date: string;
  weekday: number;
  off: boolean;
  holiday: boolean;
  leaveType: string | null;
  leavePaid: boolean;
  firstIn: string | null;
  lastOut: string | null;
  trackedHours: number;
  hours: number;
  adjustment: AttendanceAdjustment | null;
  status: "off" | "holiday" | "leave" | "present" | "partial" | "absent" | "upcoming";
};

function todayInBusinessTz(now = new Date()): string {
  // en-CA formats as YYYY-MM-DD.
  return new Intl.DateTimeFormat("en-CA", { timeZone: PRESENCE_TZ }).format(now);
}

export type AttendanceSummary = {
  expectedDays: number;
  expectedHours: number;
  workedHours: number;
  paidLeaveHours: number;
  unpaidHours: number;
  overtimeHours: number;
  hourlyRate: number;
  deduction: number;
  overtimeAmount: number;
  baseSalary: number;
  netPay: number;
  currency: SalaryCurrency;
  extrasEarning: number;
  extrasDeduction: number;
  payrollLines: PayrollLine[];
  overrides: PayrollMonthEdit | null;
  term: SalaryTerm | null;
};

export type AttendanceMonth = {
  month: string;
  days: AttendanceDay[];
  summary: AttendanceSummary;
};

async function presenceSecondsByDay(staffId: string, month: string): Promise<Map<string, { seconds: number; firstIn: string | null; lastOut: string | null }>> {
  const raw = await db.execute(sql`
    WITH bounds AS (
      SELECT (${month + "-01"}::date::timestamp AT TIME ZONE ${PRESENCE_TZ}) AS start_ts,
             ((${month + "-01"}::date + interval '1 month')::timestamp AT TIME ZONE ${PRESENCE_TZ}) AS end_ts
    ),
    spans AS (
      SELECT greatest(s.started_at, b.start_ts) AS started_at,
             least(
               coalesce(s.ended_at, now()),
               s.last_seen_at + ${sql.raw(`interval '${HEARTBEAT_GRACE_SECONDS} seconds'`)},
               b.end_ts
             ) AS effective_end
      FROM staff_presence_sessions s CROSS JOIN bounds b
      WHERE s.staff_id = ${staffId}
        AND s.started_at < b.end_ts
        AND coalesce(s.ended_at, s.last_seen_at) >= b.start_ts
    ),
    buckets AS (
      SELECT generate_series(
               date_trunc('day', started_at AT TIME ZONE ${PRESENCE_TZ}),
               date_trunc('day', effective_end AT TIME ZONE ${PRESENCE_TZ}),
               interval '1 day'
             ) AS day,
             started_at,
             effective_end
      FROM spans
      WHERE effective_end > started_at
    )
    SELECT to_char(day, 'YYYY-MM-DD') AS "date",
           SUM(GREATEST(0, EXTRACT(EPOCH FROM
             LEAST(effective_end, (day + interval '1 day') AT TIME ZONE ${PRESENCE_TZ})
             - GREATEST(started_at, day AT TIME ZONE ${PRESENCE_TZ})
           )))::int AS "seconds",
           MIN(GREATEST(started_at, day AT TIME ZONE ${PRESENCE_TZ})) AS "firstIn",
           MAX(LEAST(effective_end, (day + interval '1 day') AT TIME ZONE ${PRESENCE_TZ})) AS "lastOut"
    FROM buckets
    GROUP BY day
    ORDER BY day
  `);
  const map = new Map<string, { seconds: number; firstIn: string | null; lastOut: string | null }>();
  for (const row of rowsOf<{ date: string; seconds: number; firstIn: Date | string; lastOut: Date | string }>(raw)) {
    map.set(row.date, {
      seconds: num(row.seconds),
      firstIn: row.firstIn ? new Date(row.firstIn).toISOString() : null,
      lastOut: row.lastOut ? new Date(row.lastOut).toISOString() : null,
    });
  }
  return map;
}

export async function getAttendanceMonth(staffId: string, month: string): Promise<AttendanceMonth> {
  const bounds = monthBounds(month);
  const term = await getSalaryTermForMonth(staffId, month);
  const offRows = await getOffDays(staffId, month);
  const offSet = new Set(offRows.filter((r) => r.kind === "off" && r.staffId).map((r) => r.offDate));
  const holidaySet = new Set(offRows.filter((r) => r.kind === "holiday" || !r.staffId).map((r) => r.offDate));

  const leaveRows = await db
    .select()
    .from(staffLeaveRequests)
    .where(
      and(
        eq(staffLeaveRequests.staffId, staffId),
        eq(staffLeaveRequests.status, "approved"),
        lte(staffLeaveRequests.startDate, bounds.end),
        gte(staffLeaveRequests.endDate, bounds.start)
      )
    );
  const adjustments = await db
    .select()
    .from(staffAttendanceAdjustments)
    .where(
      and(
        eq(staffAttendanceAdjustments.staffId, staffId),
        gte(staffAttendanceAdjustments.workDate, bounds.start),
        lte(staffAttendanceAdjustments.workDate, bounds.end)
      )
    );
  const adjustmentByDate = new Map(
    adjustments.map((a) => [
      a.workDate,
      { kind: a.kind, hours: num(a.hours), note: a.note } as AttendanceAdjustment,
    ])
  );
  const presence = await presenceSecondsByDay(staffId, month);
  const dailyHours = term?.dailyHours ?? 9;
  const today = todayInBusinessTz();

  let expectedDays = 0;
  let expectedHours = 0;
  let workedHours = 0;
  let paidLeaveHours = 0;
  let unpaidHours = 0;

  const days: AttendanceDay[] = bounds.dates.map((date) => {
    const holiday = holidaySet.has(date);
    const off = !holiday && offSet.has(date);
    const leave = leaveRows.find((l) => date >= l.startDate && date <= l.endDate) ?? null;
    const leavePaid = leave ? PAID_LEAVE_TYPES.includes(leave.leaveType as LeaveType) : false;
    const adj = adjustmentByDate.get(date) ?? null;
    const trackedSeconds = presence.get(date)?.seconds ?? 0;
    const trackedHours = round(trackedSeconds / 3600, 2);
    const scheduled = !holiday && !off;
    if (scheduled) expectedDays += 1;

    let hours = trackedHours;
    if (adj) {
      if (adj.kind === "present") hours = dailyHours;
      else if (adj.kind === "half_day") hours = round(dailyHours / 2, 2);
      else if (adj.kind === "absent") hours = 0;
      else hours = round(adj.hours, 2);
    }

    const future = date > today;
    let status: AttendanceDay["status"];
    if (holiday) status = "holiday";
    else if (off) status = "off";
    else if (leave && hours <= 0) status = "leave";
    else if (hours >= dailyHours * 0.99) status = "present";
    else if (hours > 0) status = "partial";
    else if (future) status = "upcoming";
    else status = "absent";

    if (scheduled) {
      workedHours += hours;
      if (leave && hours <= 0) {
        if (leavePaid) paidLeaveHours += dailyHours;
        else if (!future) unpaidHours += dailyHours;
      } else if (hours <= 0 && !leave && !future) {
        unpaidHours += dailyHours;
      }
    } else {
      // Off-day work still counts towards overtime, not towards expected hours.
      workedHours += hours;
    }

    return {
      date,
      weekday: weekdayOf(date),
      off,
      holiday,
      leaveType: leave?.leaveType ?? null,
      leavePaid,
      firstIn: presence.get(date)?.firstIn ?? null,
      lastOut: presence.get(date)?.lastOut ?? null,
      trackedHours,
      hours: round(hours, 2),
      adjustment: adj,
      status,
    };
  });

  expectedHours = round(expectedDays * dailyHours, 2);
  workedHours = round(workedHours, 2);
  paidLeaveHours = round(paidLeaveHours, 2);
  unpaidHours = round(unpaidHours, 2);
  const baseSalary = term?.baseSalary ?? 0;
  const hourlyRate = expectedHours > 0 ? round(baseSalary / expectedHours, 3) : 0;
  const targetHours = Math.max(0, expectedHours - paidLeaveHours);
  const overtimeHours = round(Math.max(0, workedHours - targetHours), 2);
  const calculatedDeduction = round(unpaidHours * hourlyRate, 3);
  const calculatedOvertime = round(overtimeHours * hourlyRate * (term?.overtimeMultiplier ?? 1), 3);

  // Manual month edits (records-style): amount overrides + extra lines.
  const [editRow, payrollLines] = await Promise.all([
    getMonthEditRow(staffId, month),
    getPayrollLines(staffId, month),
  ]);
  const overrides: PayrollMonthEdit | null = editRow
    ? {
        baseSalaryOverride: editRow.baseSalaryOverride != null ? num(editRow.baseSalaryOverride) : null,
        deductionOverride: editRow.deductionOverride != null ? num(editRow.deductionOverride) : null,
        overtimeAmountOverride:
          editRow.overtimeAmountOverride != null ? num(editRow.overtimeAmountOverride) : null,
      }
    : null;
  const extrasEarning = round(
    payrollLines.filter((l) => l.kind === "earning").reduce((sum, l) => sum + l.amount, 0),
    3
  );
  const extrasDeduction = round(
    payrollLines.filter((l) => l.kind === "deduction").reduce((sum, l) => sum + l.amount, 0),
    3
  );

  const finalBaseSalary = overrides?.baseSalaryOverride ?? baseSalary;
  const deduction = overrides?.deductionOverride ?? calculatedDeduction;
  const overtimeAmount = overrides?.overtimeAmountOverride ?? calculatedOvertime;
  const netPay = round(
    Math.max(0, finalBaseSalary - deduction + overtimeAmount + extrasEarning - extrasDeduction),
    3
  );

  return {
    month,
    days,
    summary: {
      expectedDays,
      expectedHours,
      workedHours,
      paidLeaveHours,
      unpaidHours,
      overtimeHours,
      hourlyRate,
      deduction,
      overtimeAmount,
      baseSalary: finalBaseSalary,
      netPay,
      currency: term?.currency ?? "KWD",
      extrasEarning,
      extrasDeduction,
      payrollLines,
      overrides,
      term,
    },
  };
}

export async function upsertAttendanceAdjustment(
  staffId: string,
  input: { date: string; kind: string; hours?: number; note?: string | null },
  actorId: string
) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(input.date)) throw new BadRequestError("Date must be YYYY-MM-DD.");
  const allowed = ["present", "absent", "half_day", "manual_hours"];
  if (!allowed.includes(input.kind)) throw new BadRequestError("Invalid adjustment type.");
  if (input.kind === "manual_hours" && (!Number.isFinite(input.hours) || (input.hours ?? 0) < 0 || (input.hours ?? 0) > 24)) {
    throw new BadRequestError("Manual hours must be between 0 and 24.");
  }
  const [row] = await db
    .insert(staffAttendanceAdjustments)
    .values({
      staffId,
      workDate: input.date,
      kind: input.kind,
      hours: String(round(input.kind === "manual_hours" ? input.hours ?? 0 : 0, 2)),
      note: input.note?.trim() || null,
      createdBy: actorId,
    })
    .onConflictDoUpdate({
      target: [staffAttendanceAdjustments.staffId, staffAttendanceAdjustments.workDate],
      set: {
        kind: input.kind,
        hours: String(round(input.kind === "manual_hours" ? input.hours ?? 0 : 0, 2)),
        note: input.note?.trim() || null,
        createdBy: actorId,
      },
    })
    .returning();
  return row;
}

export async function deleteAttendanceAdjustment(staffId: string, date: string) {
  await db
    .delete(staffAttendanceAdjustments)
    .where(and(eq(staffAttendanceAdjustments.staffId, staffId), eq(staffAttendanceAdjustments.workDate, date)));
}

// -------------------------------------------------------------------- leave

export type LeaveRow = {
  id: string;
  staffId: string;
  leaveType: string;
  startDate: string;
  endDate: string;
  days: number;
  reason: string | null;
  status: string;
  reviewedAt: string | null;
  createdAt: string;
};

function mapLeave(row: typeof staffLeaveRequests.$inferSelect): LeaveRow {
  return {
    id: row.id,
    staffId: row.staffId,
    leaveType: row.leaveType,
    startDate: row.startDate,
    endDate: row.endDate,
    days: num(row.days),
    reason: row.reason,
    status: row.status,
    reviewedAt: row.reviewedAt ? new Date(row.reviewedAt).toISOString() : null,
    createdAt: new Date(row.createdAt).toISOString(),
  };
}

export type LeaveBalance = {
  year: number;
  annualEntitlement: number;
  annualUsed: number;
  annualPending: number;
  sickEntitlement: number;
  sickUsed: number;
  sickPending: number;
  unpaidUsed: number;
};

export async function getLeaveData(staffId: string, year: number) {
  const yearStart = `${year}-01-01`;
  const yearEnd = `${year}-12-31`;
  const rows = await db
    .select()
    .from(staffLeaveRequests)
    .where(
      and(
        eq(staffLeaveRequests.staffId, staffId),
        lte(staffLeaveRequests.startDate, yearEnd),
        gte(staffLeaveRequests.endDate, yearStart)
      )
    )
    .orderBy(desc(staffLeaveRequests.startDate));

  const [entitlement] = await db
    .select()
    .from(staffLeaveEntitlements)
    .where(and(eq(staffLeaveEntitlements.staffId, staffId), eq(staffLeaveEntitlements.year, year)))
    .limit(1);

  const requests = rows.map(mapLeave);
  const sum = (type: string, status: string) =>
    round(
      requests.filter((r) => r.leaveType === type && r.status === status).reduce((total, r) => total + r.days, 0),
      1
    );

  const balance: LeaveBalance = {
    year,
    annualEntitlement: num(entitlement?.annualDays),
    annualUsed: sum("annual", "approved"),
    annualPending: sum("annual", "pending"),
    sickEntitlement: num(entitlement?.sickDays),
    sickUsed: sum("sick", "approved"),
    sickPending: sum("sick", "pending"),
    unpaidUsed: sum("unpaid", "approved"),
  };

  return { year, requests, balance };
}

export async function createLeaveRequest(
  staffId: string,
  input: { leaveType: string; startDate: string; endDate: string; reason?: string | null }
) {
  if (!isLeaveType(input.leaveType)) throw new BadRequestError("Invalid leave type.");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(input.startDate) || !/^\d{4}-\d{2}-\d{2}$/.test(input.endDate)) {
    throw new BadRequestError("Dates must be YYYY-MM-DD.");
  }
  if (input.endDate < input.startDate) throw new BadRequestError("End date cannot be before the start date.");
  const days = Math.round((Date.parse(input.endDate) - Date.parse(input.startDate)) / 86400000) + 1;

  const overlap = await db
    .select({ id: staffLeaveRequests.id })
    .from(staffLeaveRequests)
    .where(
      and(
        eq(staffLeaveRequests.staffId, staffId),
        inArray(staffLeaveRequests.status, ["pending", "approved"]),
        lte(staffLeaveRequests.startDate, input.endDate),
        gte(staffLeaveRequests.endDate, input.startDate)
      )
    )
    .limit(1);
  if (overlap.length > 0) throw new ConflictError("This staff member already has leave on those dates.");

  const [row] = await db
    .insert(staffLeaveRequests)
    .values({
      staffId,
      leaveType: input.leaveType,
      startDate: input.startDate,
      endDate: input.endDate,
      days: String(days),
      reason: input.reason?.trim() || null,
      status: "pending",
    })
    .returning();
  return mapLeave(row);
}

export async function reviewLeaveRequest(
  leaveId: string,
  status: "approved" | "rejected" | "cancelled",
  actorId: string
) {
  const [current] = await db.select().from(staffLeaveRequests).where(eq(staffLeaveRequests.id, leaveId)).limit(1);
  if (!current) throw new NotFoundError("Leave request not found");
  if (status === "cancelled" && current.status !== "pending") {
    throw new BadRequestError("Only pending leave can be cancelled.");
  }
  if (status !== "cancelled" && current.status !== "pending") {
    throw new BadRequestError("This leave request has already been reviewed.");
  }
  const [row] = await db
    .update(staffLeaveRequests)
    .set({ status, reviewedBy: actorId, reviewedAt: new Date() })
    .where(eq(staffLeaveRequests.id, leaveId))
    .returning();
  return mapLeave(row);
}

export async function setLeaveEntitlement(
  staffId: string,
  year: number,
  annualDays: number,
  sickDays: number
) {
  if (!Number.isInteger(year) || year < 2000 || year > 2100) throw new BadRequestError("Invalid year.");
  if (annualDays < 0 || sickDays < 0) throw new BadRequestError("Days cannot be negative.");
  const [row] = await db
    .insert(staffLeaveEntitlements)
    .values({
      staffId,
      year,
      annualDays: String(round(annualDays, 1)),
      sickDays: String(round(sickDays, 1)),
      updatedAt: new Date(),
    })
    .onConflictDoUpdate({
      target: [staffLeaveEntitlements.staffId, staffLeaveEntitlements.year],
      set: {
        annualDays: String(round(annualDays, 1)),
        sickDays: String(round(sickDays, 1)),
        updatedAt: new Date(),
      },
    })
    .returning();
  return { year: row.year, annualDays: num(row.annualDays), sickDays: num(row.sickDays) };
}

// ------------------------------------------------------------------ payroll

export type PayrollItem = {
  staffId: string;
  name: string;
  email: string;
  role: string;
  isActive: boolean;
  hasTerms: boolean;
  baseSalary: number;
  currency: SalaryCurrency;
  expectedHours: number;
  workedHours: number;
  paidLeaveHours: number;
  unpaidHours: number;
  overtimeHours: number;
  hourlyRate: number;
  deduction: number;
  overtimeAmount: number;
  netPay: number;
  expectedDays?: number;
  extrasEarning?: number;
  extrasDeduction?: number;
  lines?: Array<{ kind: PayrollLineKind; description: string; amount: number }>;
};

export type PayrollRun = {
  id: string;
  payrollMonth: string;
  status: string;
  generatedAt: string;
  finalizedAt: string | null;
  paidAt: string | null;
  note: string | null;
  totals: Record<string, number> | null;
  items: PayrollItem[];
};

async function allStaffRows() {
  return db
    .select({
      id: staff.id,
      name: staff.name,
      email: staff.email,
      role: staff.role,
      isActive: staff.isActive,
    })
    .from(staff)
    .orderBy(asc(staff.name));
}

export async function buildPayrollPreview(month: string): Promise<PayrollItem[]> {
  monthBounds(month);
  const staffRows = await allStaffRows();
  const items: PayrollItem[] = [];
  for (const person of staffRows) {
    const attendance = await getAttendanceMonth(person.id, month);
    const term = attendance.summary.term;
    items.push({
      staffId: person.id,
      name: person.name,
      email: person.email,
      role: person.role,
      isActive: person.isActive,
      hasTerms: !!term,
      baseSalary: attendance.summary.baseSalary,
      currency: attendance.summary.currency,
      expectedHours: attendance.summary.expectedHours,
      workedHours: attendance.summary.workedHours,
      paidLeaveHours: attendance.summary.paidLeaveHours,
      unpaidHours: attendance.summary.unpaidHours,
      overtimeHours: attendance.summary.overtimeHours,
      hourlyRate: attendance.summary.hourlyRate,
      deduction: attendance.summary.deduction,
      overtimeAmount: attendance.summary.overtimeAmount,
      netPay: attendance.summary.netPay,
      expectedDays: attendance.summary.expectedDays,
      extrasEarning: attendance.summary.extrasEarning,
      extrasDeduction: attendance.summary.extrasDeduction,
      lines: attendance.summary.payrollLines.map((l) => ({
        kind: l.kind,
        description: l.description,
        amount: l.amount,
      })),
    });
  }
  return items;
}

export function payrollTotals(items: PayrollItem[]): Record<string, number> {
  return items.reduce(
    (totals, item) => {
      totals.baseSalary = round(totals.baseSalary + item.baseSalary, 3);
      totals.expectedHours = round(totals.expectedHours + item.expectedHours, 2);
      totals.workedHours = round(totals.workedHours + item.workedHours, 2);
      totals.paidLeaveHours = round(totals.paidLeaveHours + item.paidLeaveHours, 2);
      totals.unpaidHours = round(totals.unpaidHours + item.unpaidHours, 2);
      totals.overtimeHours = round(totals.overtimeHours + item.overtimeHours, 2);
      totals.deduction = round(totals.deduction + item.deduction, 3);
      totals.overtimeAmount = round(totals.overtimeAmount + item.overtimeAmount, 3);
      totals.netPay = round(totals.netPay + item.netPay, 3);
      return totals;
    },
    {
      baseSalary: 0,
      expectedHours: 0,
      workedHours: 0,
      paidLeaveHours: 0,
      unpaidHours: 0,
      overtimeHours: 0,
      deduction: 0,
      overtimeAmount: 0,
      netPay: 0,
    } as Record<string, number>
  );
}

function mapPayrollItem(row: typeof staffPayrollItems.$inferSelect, person?: { name: string; email: string; role: string; isActive: boolean }): PayrollItem {
  return {
    staffId: row.staffId,
    name: person?.name ?? "",
    email: person?.email ?? "",
    role: person?.role ?? "staff",
    isActive: person?.isActive ?? true,
    hasTerms: num(row.baseSalary) > 0 || num(row.expectedHours) > 0,
    baseSalary: num(row.baseSalary),
    currency: isSalaryCurrency(row.currency) ? row.currency : "KWD",
    expectedHours: num(row.expectedHours),
    workedHours: num(row.workedHours),
    paidLeaveHours: num(row.paidLeaveHours),
    unpaidHours: num(row.unpaidHours),
    overtimeHours: num(row.overtimeHours),
    hourlyRate: num(row.hourlyRate),
    deduction: num(row.deduction),
    overtimeAmount: num(row.overtimeAmount),
    netPay: num(row.netPay),
  };
}

async function loadRun(run: typeof staffPayrollRuns.$inferSelect): Promise<PayrollRun> {
  const rows = await db
    .select({
      item: staffPayrollItems,
      name: staff.name,
      email: staff.email,
      role: staff.role,
      isActive: staff.isActive,
    })
    .from(staffPayrollItems)
    .innerJoin(staff, eq(staff.id, staffPayrollItems.staffId))
    .where(eq(staffPayrollItems.runId, run.id))
    .orderBy(asc(staff.name));
  return {
    id: run.id,
    payrollMonth: run.payrollMonth,
    status: run.status,
    generatedAt: new Date(run.generatedAt).toISOString(),
    finalizedAt: run.finalizedAt ? new Date(run.finalizedAt).toISOString() : null,
    paidAt: run.paidAt ? new Date(run.paidAt).toISOString() : null,
    note: run.note,
    totals: run.totals,
    items: rows.map((r) =>
      mapPayrollItem(r.item, { name: r.name, email: r.email, role: r.role, isActive: r.isActive })
    ),
  };
}

export async function getPayrollForMonth(month: string): Promise<{ month: string; run: PayrollRun | null; preview: PayrollItem[] }> {
  monthBounds(month);
  const [run] = await db.select().from(staffPayrollRuns).where(eq(staffPayrollRuns.payrollMonth, month)).limit(1);
  if (run) return { month, run: await loadRun(run), preview: [] };
  return { month, run: null, preview: await buildPayrollPreview(month) };
}

export async function getPayrollRun(id: string): Promise<PayrollRun> {
  const [run] = await db.select().from(staffPayrollRuns).where(eq(staffPayrollRuns.id, id)).limit(1);
  if (!run) throw new NotFoundError("Payroll run not found");
  return loadRun(run);
}

export async function generatePayrollRun(month: string, actorId: string): Promise<PayrollRun> {
  monthBounds(month);
  if (month > currentMonth()) throw new BadRequestError("Cannot generate payroll for a future month.");
  const items = await buildPayrollPreview(month);
  const totals = payrollTotals(items);

  const run = await db.transaction(async (tx) => {
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${"payroll:" + month}))`);
    const [existing] = await tx
      .select()
      .from(staffPayrollRuns)
      .where(eq(staffPayrollRuns.payrollMonth, month))
      .limit(1);
    if (existing && existing.status !== "draft") {
      throw new ConflictError(`Payroll for ${month} is already ${existing.status} and cannot be regenerated.`);
    }

    let runId: string;
    if (existing) {
      runId = existing.id;
      await tx.delete(staffPayrollItems).where(eq(staffPayrollItems.runId, runId));
      await tx
        .update(staffPayrollRuns)
        .set({ generatedBy: actorId, generatedAt: new Date(), totals })
        .where(eq(staffPayrollRuns.id, runId));
    } else {
      const [created] = await tx
        .insert(staffPayrollRuns)
        .values({ payrollMonth: month, status: "draft", generatedBy: actorId, totals })
        .returning();
      runId = created.id;
    }

    if (items.length > 0) {
      await tx.insert(staffPayrollItems).values(
        items.map((item) => ({
          runId,
          staffId: item.staffId,
          baseSalary: String(item.baseSalary),
          currency: item.currency,
          expectedHours: String(item.expectedHours),
          workedHours: String(item.workedHours),
          paidLeaveHours: String(item.paidLeaveHours),
          unpaidHours: String(item.unpaidHours),
          overtimeHours: String(item.overtimeHours),
          hourlyRate: String(item.hourlyRate),
          deduction: String(item.deduction),
          overtimeAmount: String(item.overtimeAmount),
          netPay: String(item.netPay),
          breakdown: {
            hasTerms: item.hasTerms,
            expectedDays: item.expectedDays ?? 0,
            extrasEarning: item.extrasEarning ?? 0,
            extrasDeduction: item.extrasDeduction ?? 0,
            lines: item.lines ?? [],
          },
        }))
      );
    }

    const [saved] = await tx.select().from(staffPayrollRuns).where(eq(staffPayrollRuns.id, runId)).limit(1);
    return saved;
  });

  return loadRun(run);
}

export async function setPayrollStatus(
  runId: string,
  status: "draft" | "finalized" | "paid"
): Promise<PayrollRun> {
  const [current] = await db.select().from(staffPayrollRuns).where(eq(staffPayrollRuns.id, runId)).limit(1);
  if (!current) throw new NotFoundError("Payroll run not found");
  const allowed: Record<string, string[]> = {
    draft: ["finalized"],
    finalized: ["paid", "draft"],
    paid: [],
  };
  if (!(allowed[current.status] ?? []).includes(status)) {
    throw new BadRequestError(`Cannot move payroll from ${current.status} to ${status}.`);
  }
  const patch: Record<string, unknown> = { status };
  if (status === "finalized") patch.finalizedAt = new Date();
  if (status === "paid") patch.paidAt = new Date();
  if (status === "draft") {
    patch.finalizedAt = null;
    patch.paidAt = null;
  }
  const [row] = await db.update(staffPayrollRuns).set(patch).where(eq(staffPayrollRuns.id, runId)).returning();
  return loadRun(row);
}

function parseBreakdownLines(
  breakdown: Record<string, unknown> | null | undefined
): Array<{ kind: PayrollLineKind; description: string; amount: number }> {
  const raw = breakdown?.lines;
  if (!Array.isArray(raw)) return [];
  return raw.flatMap((entry) => {
    if (!entry || typeof entry !== "object") return [];
    const line = entry as { kind?: unknown; description?: unknown; amount?: unknown };
    if (!isPayrollLineKind(line.kind) || typeof line.description !== "string") return [];
    return [{ kind: line.kind, description: line.description, amount: num(line.amount) }];
  });
}

/** Payslip history for one staffer (staff self-service view). */
export async function getStaffPayslips(staffId: string, limit = 24) {
  const rows = await db
    .select({ item: staffPayrollItems, run: staffPayrollRuns })
    .from(staffPayrollItems)
    .innerJoin(staffPayrollRuns, eq(staffPayrollRuns.id, staffPayrollItems.runId))
    .where(and(eq(staffPayrollItems.staffId, staffId), inArray(staffPayrollRuns.status, ["finalized", "paid"])))
    .orderBy(desc(staffPayrollRuns.payrollMonth))
    .limit(limit);
  return rows.map(({ item, run }) => ({
    runId: run.id,
    month: run.payrollMonth,
    status: run.status,
    lines: parseBreakdownLines(item.breakdown),
    extrasEarning: num((item.breakdown as { extrasEarning?: unknown } | null)?.extrasEarning),
    extrasDeduction: num((item.breakdown as { extrasDeduction?: unknown } | null)?.extrasDeduction),
    baseSalary: num(item.baseSalary),
    currency: isSalaryCurrency(item.currency) ? item.currency : "KWD",
    expectedHours: num(item.expectedHours),
    workedHours: num(item.workedHours),
    paidLeaveHours: num(item.paidLeaveHours),
    unpaidHours: num(item.unpaidHours),
    overtimeHours: num(item.overtimeHours),
    hourlyRate: num(item.hourlyRate),
    netPay: num(item.netPay),
    deduction: num(item.deduction),
    overtimeAmount: num(item.overtimeAmount),
    paidAt: run.paidAt ? new Date(run.paidAt).toISOString() : null,
  }));
}
