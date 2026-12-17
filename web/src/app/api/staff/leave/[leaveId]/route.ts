import { NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/db";
import { requireAdmin } from "@/lib/session";
import { handleRouteError } from "@/lib/http-errors";
import { getClientIp, writeAudit } from "@/lib/audit";
import { reviewLeaveRequest } from "@/lib/payroll";

const schema = z.object({ status: z.enum(["approved", "rejected", "cancelled"]) });

export async function PATCH(request: Request, { params }: { params: Promise<{ leaveId: string }> }) {
  try {
    const me = await requireAdmin();
    if (me instanceof NextResponse) return me;
    const { leaveId } = await params;
    const parsed = schema.safeParse(await request.json());
    if (!parsed.success) {
      return NextResponse.json({ error: "Invalid status" }, { status: 400 });
    }
    const leave = await reviewLeaveRequest(leaveId, parsed.data.status, me.id);
    await writeAudit(db, {
      actor: { type: "staff", id: me.id },
      action: `staff.leave_${parsed.data.status}`,
      entityType: "staff",
      entityId: leave.staffId,
      after: { leaveId: leave.id, status: leave.status },
      ip: getClientIp(request),
    });
    const msg =
      parsed.data.status === "approved"
        ? "Leave approved."
        : parsed.data.status === "rejected"
          ? "Leave rejected."
          : "Leave cancelled.";
    return NextResponse.json({ success: true, leave, message: msg });
  } catch (error) {
    return handleRouteError(error, "PATCH /api/staff/leave/[leaveId]");
  }
}
