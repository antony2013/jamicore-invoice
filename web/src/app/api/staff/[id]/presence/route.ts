import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { staff } from "@/db/schema";
import { requireAdmin } from "@/lib/session";
import { getPresenceHistory } from "@/lib/presence";

/** Date-wise online-time history for one staff account (admin only). */
export async function GET(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const me = await requireAdmin();
    if (me instanceof NextResponse) return me;

    const { id } = await params;
    const row = await db.query.staff.findFirst({
      where: eq(staff.id, id),
      columns: { id: true },
    });
    if (!row) return NextResponse.json({ error: "Staff member not found" }, { status: 404 });

    const rawDays = Number(new URL(request.url).searchParams.get("days") ?? 30);
    const days = Math.min(90, Math.max(1, Number.isFinite(rawDays) ? Math.trunc(rawDays) : 30));
    const history = await getPresenceHistory(id, days);
    return NextResponse.json({ success: true, ...history });
  } catch (error) {
    console.error("Presence history failed:", error);
    return NextResponse.json({ error: "Failed to load presence history" }, { status: 500 });
  }
}
