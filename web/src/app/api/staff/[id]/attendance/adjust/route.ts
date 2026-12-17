import { NextResponse } from "next/server";
import { z } from "zod";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { staff } from "@/db/schema";
import { requireAdmin } from "@/lib/session";
import { handleRouteError, NotFoundError } from "@/lib/http-errors";
import { getClientIp, writeAudit } from "@/lib/audit";
import { deleteAttendanceAdjustment, getAttendanceMonth, upsertAttendanceAdjustment } from "@/lib/payroll";

const schema = z.object({
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  kind: z.enum(["present", "absent", "half_day", "manual_hours"]),
  hours: z.coerce.number().min(0).max(24).optional(),
  note: z.string().trim().max(300).nullable().optional(),
});

export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const me = await requireAdmin();
    if (me instanceof NextResponse) return me;
    const { id } = await params;
    const [row] = await db.select({ id: staff.id }).from(staff).where(eq(staff.id, id)).limit(1);
    if (!row) throw new NotFoundError("Staff member not found");
    const parsed = schema.safeParse(await request.json());
    if (!parsed.success) {
      return NextResponse.json({ error: parsed.error.issues[0]?.message || "Validation failed" }, { status: 400 });
    }
    await upsertAttendanceAdjustment(id, parsed.data, me.id);
    await writeAudit(db, {
      actor: { type: "staff", id: me.id },
      action: "staff.attendance_adjust",
      entityType: "staff",
      entityId: id,
      after: { ...parsed.data },
      ip: getClientIp(request),
    });
    const attendance = await getAttendanceMonth(id, parsed.data.date.slice(0, 7));
    return NextResponse.json({ success: true, ...attendance, message: "Attendance adjusted." });
  } catch (error) {
    return handleRouteError(error, "POST /api/staff/[id]/attendance/adjust");
  }
}

export async function DELETE(request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const me = await requireAdmin();
    if (me instanceof NextResponse) return me;
    const { id } = await params;
    const url = new URL(request.url);
    const date = url.searchParams.get("date");
    const month = url.searchParams.get("month");
    if (!date || !/^\d{4}-\d{2}-\d{2}$/.test(date)) {
      return NextResponse.json({ error: "date is required" }, { status: 400 });
    }
    await deleteAttendanceAdjustment(id, date);
    await writeAudit(db, {
      actor: { type: "staff", id: me.id },
      action: "staff.attendance_adjust_delete",
      entityType: "staff",
      entityId: id,
      after: { date },
      ip: getClientIp(request),
    });
    const attendance = await getAttendanceMonth(id, month || date.slice(0, 7));
    return NextResponse.json({ success: true, ...attendance });
  } catch (error) {
    return handleRouteError(error, "DELETE /api/staff/[id]/attendance/adjust");
  }
}
