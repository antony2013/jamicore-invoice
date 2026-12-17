import { NextResponse } from "next/server";
import { z } from "zod";
import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import { staffLeaveRequests } from "@/db/schema";
import { requireOffice } from "@/lib/session";
import { handleRouteError, ForbiddenError } from "@/lib/http-errors";
import { getClientIp, writeAudit } from "@/lib/audit";
import { createLeaveRequest, isLeaveType, reviewLeaveRequest } from "@/lib/payroll";

const createSchema = z.object({
  leaveType: z.string().refine(isLeaveType, "Invalid leave type"),
  startDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  endDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  reason: z.string().trim().max(500).nullable().optional(),
});

const cancelSchema = z.object({ id: z.string().uuid() });

/** Staff applies for their own leave. */
export async function POST(request: Request) {
  try {
    const me = await requireOffice();
    if (me instanceof NextResponse) return me;
    const parsed = createSchema.safeParse(await request.json());
    if (!parsed.success) {
      return NextResponse.json({ error: parsed.error.issues[0]?.message || "Validation failed" }, { status: 400 });
    }
    const leave = await createLeaveRequest(me.id, parsed.data);
    await writeAudit(db, {
      actor: { type: "staff", id: me.id },
      action: "staff.leave_request",
      entityType: "staff",
      entityId: me.id,
      after: { ...leave },
      ip: getClientIp(request),
    });
    return NextResponse.json({ success: true, leave, message: "Leave request sent for approval." }, { status: 201 });
  } catch (error) {
    return handleRouteError(error, "POST /api/me/leave");
  }
}

/** Staff cancels their own pending leave request. */
export async function PATCH(request: Request) {
  try {
    const me = await requireOffice();
    if (me instanceof NextResponse) return me;
    const parsed = cancelSchema.safeParse(await request.json());
    if (!parsed.success) {
      return NextResponse.json({ error: "Invalid leave id" }, { status: 400 });
    }
    const [row] = await db
      .select({ id: staffLeaveRequests.id, staffId: staffLeaveRequests.staffId })
      .from(staffLeaveRequests)
      .where(and(eq(staffLeaveRequests.id, parsed.data.id), eq(staffLeaveRequests.staffId, me.id)))
      .limit(1);
    if (!row) throw new ForbiddenError("You can only cancel your own leave request.");
    const leave = await reviewLeaveRequest(parsed.data.id, "cancelled", me.id);
    await writeAudit(db, {
      actor: { type: "staff", id: me.id },
      action: "staff.leave_cancelled",
      entityType: "staff",
      entityId: me.id,
      after: { leaveId: leave.id, status: leave.status },
      ip: getClientIp(request),
    });
    return NextResponse.json({ success: true, leave, message: "Leave request cancelled." });
  } catch (error) {
    return handleRouteError(error, "PATCH /api/me/leave");
  }
}
