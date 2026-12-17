import { NextResponse } from "next/server";
import { z } from "zod";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { staff } from "@/db/schema";
import { requireAdmin } from "@/lib/session";
import { handleRouteError, NotFoundError } from "@/lib/http-errors";
import { getClientIp, writeAudit } from "@/lib/audit";
import { createLeaveRequest, getLeaveData, isLeaveType } from "@/lib/payroll";

const createSchema = z.object({
  leaveType: z.string().refine(isLeaveType, "Invalid leave type"),
  startDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  endDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  reason: z.string().trim().max(500).nullable().optional(),
});

export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const me = await requireAdmin();
    if (me instanceof NextResponse) return me;
    const { id } = await params;
    const [row] = await db.select({ id: staff.id }).from(staff).where(eq(staff.id, id)).limit(1);
    if (!row) throw new NotFoundError("Staff member not found");
    const rawYear = Number(new URL(request.url).searchParams.get("year") ?? new Date().getFullYear());
    const year = Number.isInteger(rawYear) && rawYear >= 2000 && rawYear <= 2100 ? rawYear : new Date().getFullYear();
    const data = await getLeaveData(id, year);
    return NextResponse.json({ success: true, ...data });
  } catch (error) {
    return handleRouteError(error, "GET /api/staff/[id]/leave");
  }
}

export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const me = await requireAdmin();
    if (me instanceof NextResponse) return me;
    const { id } = await params;
    const [row] = await db.select({ id: staff.id }).from(staff).where(eq(staff.id, id)).limit(1);
    if (!row) throw new NotFoundError("Staff member not found");
    const parsed = createSchema.safeParse(await request.json());
    if (!parsed.success) {
      return NextResponse.json({ error: parsed.error.issues[0]?.message || "Validation failed" }, { status: 400 });
    }
    const leave = await createLeaveRequest(id, parsed.data);
    await writeAudit(db, {
      actor: { type: "staff", id: me.id },
      action: "staff.leave_create",
      entityType: "staff",
      entityId: id,
      after: { ...leave },
      ip: getClientIp(request),
    });
    return NextResponse.json({ success: true, leave, message: "Leave request recorded." }, { status: 201 });
  } catch (error) {
    return handleRouteError(error, "POST /api/staff/[id]/leave");
  }
}
