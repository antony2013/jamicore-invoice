import { NextResponse } from "next/server";
import { z } from "zod";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { staff } from "@/db/schema";
import { requireAdmin } from "@/lib/session";
import { handleRouteError, NotFoundError } from "@/lib/http-errors";
import { getClientIp, writeAudit } from "@/lib/audit";
import { getSalaryTerms, upsertSalaryTerm } from "@/lib/payroll";

const termSchema = z.object({
  baseSalary: z.coerce.number().min(0).max(999999999),
  dailyHours: z.coerce.number().gt(0).max(24),
  offDaysPerWeek: z.coerce.number().int().min(0).max(7),
  overtimeMultiplier: z.coerce.number().min(0).max(10),
  effectiveFrom: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Effective date must be YYYY-MM-DD"),
  note: z.string().trim().max(300).nullable().optional(),
});

export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const me = await requireAdmin();
    if (me instanceof NextResponse) return me;
    const { id } = await params;
    const [row] = await db.select({ id: staff.id }).from(staff).where(eq(staff.id, id)).limit(1);
    if (!row) throw new NotFoundError("Staff member not found");
    const terms = await getSalaryTerms(id);
    return NextResponse.json({ success: true, terms, current: terms[0] ?? null });
  } catch (error) {
    return handleRouteError(error, "GET /api/staff/[id]/salary");
  }
}

export async function PATCH(request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const me = await requireAdmin();
    if (me instanceof NextResponse) return me;
    const { id } = await params;
    const body = await request.json();
    const parsed = termSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Validation failed" },
        { status: 400 }
      );
    }
    const termsBefore = await getSalaryTerms(id);
    const before = termsBefore.find((t) => t.effectiveFrom === parsed.data.effectiveFrom) ?? null;
    const term = await upsertSalaryTerm(id, parsed.data, me.id);
    await writeAudit(db, {
      actor: { type: "staff", id: me.id },
      action: "staff.salary_term",
      entityType: "staff",
      entityId: id,
      before: before ? { ...before } : null,
      after: { ...term },
      ip: getClientIp(request),
    });
    return NextResponse.json({ success: true, term, message: "Salary terms saved." });
  } catch (error) {
    return handleRouteError(error, "PATCH /api/staff/[id]/salary");
  }
}
