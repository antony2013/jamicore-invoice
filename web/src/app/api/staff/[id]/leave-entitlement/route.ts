import { NextResponse } from "next/server";
import { z } from "zod";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { staff } from "@/db/schema";
import { requireAdmin } from "@/lib/session";
import { handleRouteError, NotFoundError } from "@/lib/http-errors";
import { getClientIp, writeAudit } from "@/lib/audit";
import { getLeaveData, setLeaveEntitlement } from "@/lib/payroll";

const schema = z.object({
  year: z.coerce.number().int().min(2000).max(2100),
  annualDays: z.coerce.number().min(0).max(366),
  sickDays: z.coerce.number().min(0).max(366),
});

export async function PATCH(request: Request, { params }: { params: Promise<{ id: string }> }) {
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
    const before = (await getLeaveData(id, parsed.data.year)).balance;
    const saved = await setLeaveEntitlement(id, parsed.data.year, parsed.data.annualDays, parsed.data.sickDays);
    await writeAudit(db, {
      actor: { type: "staff", id: me.id },
      action: "staff.leave_entitlement",
      entityType: "staff",
      entityId: id,
      before: { annualDays: before.annualEntitlement, sickDays: before.sickEntitlement },
      after: saved,
      ip: getClientIp(request),
    });
    const data = await getLeaveData(id, parsed.data.year);
    return NextResponse.json({ success: true, ...data, message: "Leave entitlement saved." });
  } catch (error) {
    return handleRouteError(error, "PATCH /api/staff/[id]/leave-entitlement");
  }
}
