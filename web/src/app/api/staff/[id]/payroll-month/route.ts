import { NextResponse } from "next/server";
import { z } from "zod";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { staff } from "@/db/schema";
import { requireAdmin } from "@/lib/session";
import { handleRouteError, NotFoundError } from "@/lib/http-errors";
import { getClientIp, writeAudit } from "@/lib/audit";
import {
  currentMonth,
  getPayrollMonthData,
  isValidMonth,
  upsertPayrollMonthEdit,
} from "@/lib/payroll";

const patchSchema = z.object({
  month: z.string().refine(isValidMonth, "Month must be YYYY-MM"),
  baseSalaryOverride: z.coerce.number().min(0).max(999999999).nullable(),
  deductionOverride: z.coerce.number().min(0).max(999999999).nullable(),
  overtimeAmountOverride: z.coerce.number().min(0).max(999999999).nullable(),
});

async function loadStaff(id: string) {
  const [row] = await db.select({ id: staff.id }).from(staff).where(eq(staff.id, id)).limit(1);
  if (!row) throw new NotFoundError("Staff member not found");
}

export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const me = await requireAdmin();
    if (me instanceof NextResponse) return me;
    const { id } = await params;
    await loadStaff(id);
    const rawMonth = new URL(request.url).searchParams.get("month") || currentMonth();
    const month = isValidMonth(rawMonth) ? rawMonth : currentMonth();
    const data = await getPayrollMonthData(id, month);
    return NextResponse.json({ success: true, ...data });
  } catch (error) {
    return handleRouteError(error, "GET /api/staff/[id]/payroll-month");
  }
}

export async function PATCH(request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const me = await requireAdmin();
    if (me instanceof NextResponse) return me;
    const { id } = await params;
    await loadStaff(id);
    const parsed = patchSchema.safeParse(await request.json());
    if (!parsed.success) {
      return NextResponse.json({ error: parsed.error.issues[0]?.message || "Validation failed" }, { status: 400 });
    }
    const { month, ...overrides } = parsed.data;
    const before = (await getPayrollMonthData(id, month)).edit;
    const edit = await upsertPayrollMonthEdit(id, month, overrides, me.id);
    await writeAudit(db, {
      actor: { type: "staff", id: me.id },
      action: "staff.payroll_month_edit",
      entityType: "staff",
      entityId: id,
      before: before ? { ...before } : null,
      after: { month, ...edit },
      ip: getClientIp(request),
    });
    const data = await getPayrollMonthData(id, month);
    return NextResponse.json({ success: true, ...data, message: "Payroll amounts updated." });
  } catch (error) {
    return handleRouteError(error, "PATCH /api/staff/[id]/payroll-month");
  }
}
