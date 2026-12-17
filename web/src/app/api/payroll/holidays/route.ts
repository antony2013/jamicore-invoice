import { NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/db";
import { requireAdmin } from "@/lib/session";
import { handleRouteError } from "@/lib/http-errors";
import { getClientIp, writeAudit } from "@/lib/audit";
import { addOffDays, currentMonth, deleteOffDay, getCompanyHolidays, isValidMonth } from "@/lib/payroll";

const schema = z.object({
  dates: z.array(z.string().regex(/^\d{4}-\d{2}-\d{2}$/)).min(1).max(62),
  note: z.string().trim().max(200).nullable().optional(),
});

export async function GET(request: Request) {
  try {
    const me = await requireAdmin();
    if (me instanceof NextResponse) return me;
    const rawMonth = new URL(request.url).searchParams.get("month") || currentMonth();
    const month = isValidMonth(rawMonth) ? rawMonth : currentMonth();
    return NextResponse.json({ success: true, month, holidays: await getCompanyHolidays(month) });
  } catch (error) {
    return handleRouteError(error, "GET /api/payroll/holidays");
  }
}

export async function POST(request: Request) {
  try {
    const me = await requireAdmin();
    if (me instanceof NextResponse) return me;
    const parsed = schema.safeParse(await request.json());
    if (!parsed.success) {
      return NextResponse.json({ error: parsed.error.issues[0]?.message || "Validation failed" }, { status: 400 });
    }
    const holidays = await addOffDays(null, parsed.data.dates, "holiday", parsed.data.note ?? null, me.id);
    await writeAudit(db, {
      actor: { type: "staff", id: me.id },
      action: "payroll.holiday_add",
      entityType: "payroll_holiday",
      after: { dates: parsed.data.dates },
      ip: getClientIp(request),
    });
    return NextResponse.json({ success: true, holidays, message: "Company holiday saved." });
  } catch (error) {
    return handleRouteError(error, "POST /api/payroll/holidays");
  }
}

export async function DELETE(request: Request) {
  try {
    const me = await requireAdmin();
    if (me instanceof NextResponse) return me;
    const id = new URL(request.url).searchParams.get("id");
    if (!id) return NextResponse.json({ error: "id is required" }, { status: 400 });
    await deleteOffDay(id);
    await writeAudit(db, {
      actor: { type: "staff", id: me.id },
      action: "payroll.holiday_delete",
      entityType: "payroll_holiday",
      entityId: id,
      ip: getClientIp(request),
    });
    return NextResponse.json({ success: true });
  } catch (error) {
    return handleRouteError(error, "DELETE /api/payroll/holidays");
  }
}
