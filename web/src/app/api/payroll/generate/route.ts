import { NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/db";
import { requireAdmin } from "@/lib/session";
import { handleRouteError } from "@/lib/http-errors";
import { getClientIp, writeAudit } from "@/lib/audit";
import { generatePayrollRun, isValidMonth } from "@/lib/payroll";

const schema = z.object({
  month: z.string().refine(isValidMonth, "Month must be YYYY-MM"),
});

export async function POST(request: Request) {
  try {
    const me = await requireAdmin();
    if (me instanceof NextResponse) return me;
    const parsed = schema.safeParse(await request.json());
    if (!parsed.success) {
      return NextResponse.json({ error: parsed.error.issues[0]?.message || "Validation failed" }, { status: 400 });
    }
    const run = await generatePayrollRun(parsed.data.month, me.id);
    await writeAudit(db, {
      actor: { type: "staff", id: me.id },
      action: "payroll.generate",
      entityType: "payroll_run",
      entityId: run.id,
      after: { month: run.payrollMonth, totals: run.totals, items: run.items.length },
      ip: getClientIp(request),
    });
    return NextResponse.json({
      success: true,
      run,
      message: `Payroll draft generated for ${run.payrollMonth}.`,
    });
  } catch (error) {
    return handleRouteError(error, "POST /api/payroll/generate");
  }
}
