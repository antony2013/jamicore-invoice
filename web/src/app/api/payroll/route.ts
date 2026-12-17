import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/session";
import { handleRouteError } from "@/lib/http-errors";
import { currentMonth, getPayrollForMonth, isValidMonth } from "@/lib/payroll";

export async function GET(request: Request) {
  try {
    const me = await requireAdmin();
    if (me instanceof NextResponse) return me;
    const rawMonth = new URL(request.url).searchParams.get("month") || currentMonth();
    const month = isValidMonth(rawMonth) ? rawMonth : currentMonth();
    const data = await getPayrollForMonth(month);
    return NextResponse.json({ success: true, ...data });
  } catch (error) {
    return handleRouteError(error, "GET /api/payroll");
  }
}
