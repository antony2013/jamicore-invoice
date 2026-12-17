import { NextResponse } from "next/server";
import { requireOffice } from "@/lib/session";
import { handleRouteError } from "@/lib/http-errors";
import {
  currentMonth,
  getAttendanceMonth,
  getLeaveData,
  getStaffPayslips,
  isValidMonth,
} from "@/lib/payroll";

/** Own salary/attendance/leave/payslip view for the signed-in staffer. */
export async function GET(request: Request) {
  try {
    const me = await requireOffice();
    if (me instanceof NextResponse) return me;
    const rawMonth = new URL(request.url).searchParams.get("month") || currentMonth();
    const month = isValidMonth(rawMonth) ? rawMonth : currentMonth();
    const year = Number(month.slice(0, 4));
    const [attendance, leave, payslips] = await Promise.all([
      getAttendanceMonth(me.id, month),
      getLeaveData(me.id, year),
      getStaffPayslips(me.id),
    ]);
    return NextResponse.json({
      success: true,
      me: { id: me.id, name: me.name, email: me.email ?? null, role: me.role },
      month,
      attendance,
      leave,
      payslips,
    });
  } catch (error) {
    return handleRouteError(error, "GET /api/me/payroll");
  }
}
