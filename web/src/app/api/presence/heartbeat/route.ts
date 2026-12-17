import { NextResponse } from "next/server";
import { requireOffice } from "@/lib/session";
import { recordPresenceHeartbeat, touchPresence } from "@/lib/presence";

/** Visible-tab heartbeat: opens or extends one online session per staffer. */
export async function POST() {
  try {
    const me = await requireOffice();
    if (me instanceof NextResponse) return me;
    // An admin inside "View Staff Dashboard" must not count as staff time.
    if (me.impersonatedBy) return NextResponse.json({ success: true, skipped: true });

    await recordPresenceHeartbeat(me.id);
    touchPresence(me.id);
    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("Presence heartbeat failed:", error);
    return NextResponse.json({ error: "Presence heartbeat failed" }, { status: 500 });
  }
}
