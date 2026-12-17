import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { staff } from "@/db/schema";
import { requireAdmin } from "@/lib/session";
import { handleRouteError, NotFoundError } from "@/lib/http-errors";
import { currentMonth, getAttendanceMonth, getOffDays, isValidMonth } from "@/lib/payroll";

export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const me = await requireAdmin();
    if (me instanceof NextResponse) return me;
    const { id } = await params;
    const [row] = await db.select({ id: staff.id }).from(staff).where(eq(staff.id, id)).limit(1);
    if (!row) throw new NotFoundError("Staff member not found");
    const rawMonth = new URL(request.url).searchParams.get("month") || currentMonth();
    const month = isValidMonth(rawMonth) ? rawMonth : currentMonth();
    const [attendance, offDays] = await Promise.all([
      getAttendanceMonth(id, month),
      getOffDays(id, month),
    ]);
    return NextResponse.json({ success: true, ...attendance, offDays });
  } catch (error) {
    return handleRouteError(error, "GET /api/staff/[id]/attendance");
  }
}
