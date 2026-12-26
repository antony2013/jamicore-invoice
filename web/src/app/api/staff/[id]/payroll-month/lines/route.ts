import { NextResponse } from "next/server";
import { z } from "zod";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { staff } from "@/db/schema";
import { requireAdmin } from "@/lib/session";
import { handleRouteError, NotFoundError } from "@/lib/http-errors";
import { getClientIp, writeAudit } from "@/lib/audit";
import { createPayrollLine, getPayrollMonthData, isPayrollLineKind, isValidMonth } from "@/lib/payroll";

const schema = z.object({
  month: z.string().refine(isValidMonth, "Month must be YYYY-MM"),
  kind: z.string().refine(isPayrollLineKind, "Type must be earning or deduction"),
  description: z.string().trim().min(1, "Description is required").max(200),
  amount: z.coerce.number().min(0).max(999999999),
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
    const { month, ...lineInput } = parsed.data;
    const line = await createPayrollLine(id, month, lineInput, me.id);
    await writeAudit(db, {
      actor: { type: "staff", id: me.id },
      action: "staff.payroll_line_create",
      entityType: "staff",
      entityId: id,
      after: { ...line },
      ip: getClientIp(request),
    });
    const data = await getPayrollMonthData(id, month);
    return NextResponse.json(
      { success: true, line, ...data, message: "Payroll line added." },
      { status: 201 }
    );
  } catch (error) {
    return handleRouteError(error, "POST /api/staff/[id]/payroll-month/lines");
  }
}
