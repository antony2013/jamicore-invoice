import { NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/db";
import { requireAdmin } from "@/lib/session";
import { handleRouteError } from "@/lib/http-errors";
import { getClientIp, writeAudit } from "@/lib/audit";
import {
  deletePayrollLine,
  getPayrollMonthData,
  isPayrollLineKind,
  updatePayrollLine,
} from "@/lib/payroll";

const schema = z.object({
  kind: z.string().refine(isPayrollLineKind, "Type must be earning or deduction"),
  description: z.string().trim().min(1, "Description is required").max(200),
  amount: z.coerce.number().min(0).max(999999999),
});

export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ id: string; lineId: string }> }
) {
  try {
    const me = await requireAdmin();
    if (me instanceof NextResponse) return me;
    const { id, lineId } = await params;
    const parsed = schema.safeParse(await request.json());
    if (!parsed.success) {
      return NextResponse.json({ error: parsed.error.issues[0]?.message || "Validation failed" }, { status: 400 });
    }
    const line = await updatePayrollLine(id, lineId, parsed.data);
    await writeAudit(db, {
      actor: { type: "staff", id: me.id },
      action: "staff.payroll_line_update",
      entityType: "staff",
      entityId: id,
      after: { ...line },
      ip: getClientIp(request),
    });
    const data = await getPayrollMonthData(id, line.month);
    return NextResponse.json({ success: true, line, ...data, message: "Payroll line updated." });
  } catch (error) {
    return handleRouteError(error, "PATCH /api/staff/[id]/payroll-month/lines/[lineId]");
  }
}

export async function DELETE(
  request: Request,
  { params }: { params: Promise<{ id: string; lineId: string }> }
) {
  try {
    const me = await requireAdmin();
    if (me instanceof NextResponse) return me;
    const { id, lineId } = await params;
    const month = await deletePayrollLine(id, lineId);
    await writeAudit(db, {
      actor: { type: "staff", id: me.id },
      action: "staff.payroll_line_delete",
      entityType: "staff",
      entityId: id,
      after: { lineId, month },
      ip: getClientIp(request),
    });
    const data = await getPayrollMonthData(id, month);
    return NextResponse.json({ success: true, ...data, message: "Payroll line deleted." });
  } catch (error) {
    return handleRouteError(error, "DELETE /api/staff/[id]/payroll-month/lines/[lineId]");
  }
}
