import { NextResponse } from "next/server";
import { requireOffice } from "@/lib/session";
import { recordPresenceLeave } from "@/lib/presence";

/** Closes the open session when the tab is hidden or the operator signs out. */
export async function POST() {
  try {
    const me = await requireOffice();
    if (me instanceof NextResponse) return me;
    if (me.impersonatedBy) return NextResponse.json({ success: true, skipped: true });

    await recordPresenceLeave(me.id);
    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("Presence leave failed:", error);
    return NextResponse.json({ error: "Presence leave failed" }, { status: 500 });
  }
}
