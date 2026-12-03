import { NextResponse } from "next/server";
import { z } from "zod";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { workInvoices } from "@/db/schema";
import { requireAdmin } from "@/lib/session";
import {
  closeInvoice,
  invoiceView,
  reopenInvoice,
  sendInvoiceNotification,
} from "@/lib/work-invoices";
import { handleRouteError } from "@/lib/http-errors";

type Ctx = { params: Promise<{ id: string }> };

export async function GET(_request: Request, { params }: Ctx) {
  try {
    const me = await requireAdmin();
    if (me instanceof NextResponse) return me;
    const { id } = await params;
    const row = await db.query.workInvoices.findFirst({
      where: eq(workInvoices.id, id),
    });
    if (!row) return NextResponse.json({ error: "Invoice not found" }, { status: 404 });
    return NextResponse.json({ success: true, invoice: await invoiceView(row) });
  } catch (error: any) {
    return handleRouteError(error, "GET /api/work-invoices/[id]");
  }
}

const actionSchema = z.object({
  action: z.enum(["close", "reopen", "send"]),
});

export async function PATCH(request: Request, { params }: Ctx) {
  try {
    const me = await requireAdmin();
    if (me instanceof NextResponse) return me;
    const { id } = await params;
    const parsed = actionSchema.safeParse(await request.json());
    if (!parsed.success) {
      return NextResponse.json({ error: "Invalid action" }, { status: 400 });
    }
    if (parsed.data.action === "close") await closeInvoice(id, me.id);
    else if (parsed.data.action === "reopen") await reopenInvoice(id, me.id);
    else await sendInvoiceNotification(id, { id: me.id, name: me.name });
    const row = await db.query.workInvoices.findFirst({
      where: eq(workInvoices.id, id),
    });
    return NextResponse.json({ success: true, invoice: row ? await invoiceView(row) : null });
  } catch (error: any) {
    return handleRouteError(error, "PATCH /api/work-invoices/[id]");
  }
}
