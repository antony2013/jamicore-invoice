import { NextResponse } from "next/server";
import { z } from "zod";
import { and, desc, eq } from "drizzle-orm";
import { db } from "@/db";
import { workInvoices } from "@/db/schema";
import { requireAdmin } from "@/lib/session";
import { ensureInvoice, invoiceView } from "@/lib/work-invoices";
import { handleRouteError } from "@/lib/http-errors";

/** Monthly work invoices (admin only). Open invoices show live work totals. */
export async function GET(request: Request) {
  try {
    const me = await requireAdmin();
    if (me instanceof NextResponse) return me;

    const params = new URL(request.url).searchParams;
    const clientId = params.get("clientId") || undefined;
    const month = params.get("month") || undefined;
    const status = params.get("status") || undefined;
    const filters = [];
    if (clientId) filters.push(eq(workInvoices.clientId, clientId));
    if (month) filters.push(eq(workInvoices.billMonth, month));
    if (status) filters.push(eq(workInvoices.status, status));

    const rows = await db.query.workInvoices.findMany({
      where: filters.length ? and(...filters) : undefined,
      orderBy: [desc(workInvoices.billMonth), desc(workInvoices.createdAt)],
    });
    const allClients = await db.query.clients.findMany({
      columns: { id: true, name: true },
    });
    const names = new Map(allClients.map((c) => [c.id, c.name]));
    const invoices = await Promise.all(
      rows.map(async (row) => ({
        ...(await invoiceView(row)),
        clientName: names.get(row.clientId) ?? "Unknown client",
      }))
    );
    return NextResponse.json({ success: true, invoices });
  } catch (error: any) {
    return handleRouteError(error, "GET /api/work-invoices");
  }
}

const createSchema = z.object({
  clientId: z.string().uuid("Invalid client ID"),
  month: z
    .string()
    .regex(/^\d{4}-\d{2}$/, "Month must be YYYY-MM")
    .optional(),
});

/** Ensure a draft invoice exists for a client and billing month. */
export async function POST(request: Request) {
  try {
    const me = await requireAdmin();
    if (me instanceof NextResponse) return me;
    const parsed = createSchema.safeParse(await request.json());
    if (!parsed.success) {
      return NextResponse.json({ error: parsed.error.issues[0]?.message || "Invalid input" }, { status: 400 });
    }
    const row = await ensureInvoice(parsed.data.clientId, parsed.data.month);
    return NextResponse.json({ success: true, invoice: await invoiceView(row) });
  } catch (error: any) {
    return handleRouteError(error, "POST /api/work-invoices");
  }
}
