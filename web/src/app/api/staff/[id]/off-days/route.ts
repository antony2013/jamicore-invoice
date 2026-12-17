import { NextResponse } from "next/server";
import { z } from "zod";
import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import { staff, staffOffDays } from "@/db/schema";
import { requireAdmin } from "@/lib/session";
import { handleRouteError, NotFoundError } from "@/lib/http-errors";
import { getClientIp, writeAudit } from "@/lib/audit";
import { addOffDays, deleteOffDay, getOffDays, isValidMonth, currentMonth } from "@/lib/payroll";

const bodySchema = z.object({
  dates: z.array(z.string().regex(/^\d{4}-\d{2}-\d{2}$/)).min(1).max(62),
  kind: z.enum(["off", "holiday"]).default("off"),
  note: z.string().trim().max(200).nullable().optional(),
});

export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const me = await requireAdmin();
    if (me instanceof NextResponse) return me;
    const { id } = await params;
    const [row] = await db.select({ id: staff.id }).from(staff).where(eq(staff.id, id)).limit(1);
    if (!row) throw new NotFoundError("Staff member not found");
    const rawMonth = new URL(request.url).searchParams.get("month") || currentMonth();
    const month = isValidMonth(rawMonth) ? rawMonth : currentMonth();
    return NextResponse.json({ success: true, month, offDays: await getOffDays(id, month) });
  } catch (error) {
    return handleRouteError(error, "GET /api/staff/[id]/off-days");
  }
}

export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const me = await requireAdmin();
    if (me instanceof NextResponse) return me;
    const { id } = await params;
    const [row] = await db.select({ id: staff.id }).from(staff).where(eq(staff.id, id)).limit(1);
    if (!row) throw new NotFoundError("Staff member not found");
    const parsed = bodySchema.safeParse(await request.json());
    if (!parsed.success) {
      return NextResponse.json({ error: parsed.error.issues[0]?.message || "Validation failed" }, { status: 400 });
    }
    const offDays = await addOffDays(id, parsed.data.dates, parsed.data.kind, parsed.data.note ?? null, me.id);
    await writeAudit(db, {
      actor: { type: "staff", id: me.id },
      action: "staff.off_days_add",
      entityType: "staff",
      entityId: id,
      after: { dates: parsed.data.dates, kind: parsed.data.kind },
      ip: getClientIp(request),
    });
    return NextResponse.json({ success: true, offDays, message: "Off days saved." });
  } catch (error) {
    return handleRouteError(error, "POST /api/staff/[id]/off-days");
  }
}

export async function DELETE(request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const me = await requireAdmin();
    if (me instanceof NextResponse) return me;
    const { id } = await params;
    const url = new URL(request.url);
    const offDayId = url.searchParams.get("id");
    const date = url.searchParams.get("date");
    if (offDayId) {
      await deleteOffDay(offDayId);
    } else if (date) {
      await db
        .delete(staffOffDays)
        .where(and(eq(staffOffDays.staffId, id), eq(staffOffDays.offDate, date)));
    } else {
      return NextResponse.json({ error: "id or date is required" }, { status: 400 });
    }
    await writeAudit(db, {
      actor: { type: "staff", id: me.id },
      action: "staff.off_days_delete",
      entityType: "staff",
      entityId: id,
      after: { id: offDayId, date },
      ip: getClientIp(request),
    });
    return NextResponse.json({ success: true });
  } catch (error) {
    return handleRouteError(error, "DELETE /api/staff/[id]/off-days");
  }
}
