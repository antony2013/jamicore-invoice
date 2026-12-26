import { NextResponse } from "next/server";
import { z } from "zod";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { staff } from "@/db/schema";
import { requireAdmin } from "@/lib/session";
import { handleRouteError, NotFoundError } from "@/lib/http-errors";
import { getClientIp, writeAudit } from "@/lib/audit";
import { getSalaryTerms, upsertSalaryTerm } from "@/lib/payroll";

const optionalNumber = (schema: z.ZodTypeAny) =>
  z.preprocess((v) => (v === "" || v === null ? undefined : v), schema.optional());

const termSchema = z.object({
  // Mandatory: base salary + currency, joining date, country, employment type.
  baseSalary: z.coerce.number().min(0).max(999999999),
  currency: z.enum(["KWD", "IND"], { message: "Select a salary currency (KWD or IND)" }),
  joiningDate: z
    .string({ message: "Joining date is required" })
    .regex(/^\d{4}-\d{2}-\d{2}$/, "Joining date must be YYYY-MM-DD"),
  country: z.string({ message: "Country is required" }).trim().min(1, "Country is required").max(100),
  employmentType: z.enum(["regular", "freelancing"]),
  // Optional schedule fields (defaults applied in the engine).
  dailyHours: optionalNumber(z.coerce.number().gt(0).max(24)),
  offDaysPerWeek: optionalNumber(z.coerce.number().int().min(0).max(7)),
  overtimeMultiplier: optionalNumber(z.coerce.number().min(0).max(10)),
  effectiveFrom: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, "Effective date must be YYYY-MM-DD")
    .optional(),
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
    const effectiveFrom = parsed.data.effectiveFrom || parsed.data.joiningDate;
    const before = termsBefore.find((t) => t.effectiveFrom === effectiveFrom) ?? null;
    const term = await upsertSalaryTerm(
      id,
      {
        ...parsed.data,
        dailyHours: parsed.data.dailyHours !== undefined ? Number(parsed.data.dailyHours) : undefined,
        offDaysPerWeek:
          parsed.data.offDaysPerWeek !== undefined ? Number(parsed.data.offDaysPerWeek) : undefined,
        overtimeMultiplier:
          parsed.data.overtimeMultiplier !== undefined ? Number(parsed.data.overtimeMultiplier) : undefined,
      },
      me.id
    );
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
