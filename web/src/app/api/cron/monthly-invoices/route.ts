import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/session";
import { runMonthlyInvoices } from "@/lib/work-invoices";
import { handleRouteError } from "@/lib/http-errors";

/**
 * Daily job: open the new month's draft invoices, complete invoices whose
 * billing period ended, and queue their client notification. Sending stays
 * manual (admin clicks Send in the Work Invoices tab).
 * Auth: x-cron-secret header, or an admin session for manual runs.
 */
async function handle(request: Request) {
  try {
    const secret = process.env.CRON_SECRET;
    const provided = request.headers.get("x-cron-secret");
    if (!secret || provided !== secret) {
      const me = await requireAdmin();
      if (me instanceof NextResponse) return me;
    }
    const result = await runMonthlyInvoices();
    return NextResponse.json({ success: true, ...result });
  } catch (error: any) {
    return handleRouteError(error, "cron/monthly-invoices");
  }
}

export const GET = handle;
export const POST = handle;
