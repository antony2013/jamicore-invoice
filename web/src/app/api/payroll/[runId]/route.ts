import { NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/db";
import { requireAdmin } from "@/lib/session";
import { handleRouteError } from "@/lib/http-errors";
import { getClientIp, writeAudit } from "@/lib/audit";
import { getPayrollRun, setPayrollStatus } from "@/lib/payroll";

const schema = z.object({ status: z.enum(["draft", "finalized", "paid"]) });

export async function GET(_request: Request, { params }: { params: Promise<{ runId: string }> }) {
  try {
    const me = await requireAdmin();
    if (me instanceof NextResponse) return me;
    const { runId } = await params;
    const run = await getPayrollRun(runId);
    return NextResponse.json({ success: true, run });
  } catch (error) {
    return handleRouteError(error, "GET /api/payroll/[runId]");
  }
}

export async function PATCH(request: Request, { params }: { params: Promise<{ runId: string }> }) {
  try {
    const me = await requireAdmin();
    if (me instanceof NextResponse) return me;
    const { runId } = await params;
    const parsed = schema.safeParse(await request.json());
    if (!parsed.success) {
      return NextResponse.json({ error: "Invalid status" }, { status: 400 });
    }
    const before = await getPayrollRun(runId);
    const run = await setPayrollStatus(runId, parsed.data.status);
    await writeAudit(db, {
      actor: { type: "staff", id: me.id },
      action: `payroll.${parsed.data.status}`,
      entityType: "payroll_run",
      entityId: run.id,
      before: { status: before.status },
      after: { status: run.status, month: run.payrollMonth },
      ip: getClientIp(request),
    });
    const label = parsed.data.status === "finalized" ? "finalized" : parsed.data.status === "paid" ? "marked paid" : "reopened";
    return NextResponse.json({ success: true, run, message: `Payroll ${run.payrollMonth} ${label}.` });
  } catch (error) {
    return handleRouteError(error, "PATCH /api/payroll/[runId]");
  }
}
