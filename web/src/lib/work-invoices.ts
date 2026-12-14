import { and, count, eq, ne } from "drizzle-orm";
import { db } from "@/db";
import { workInvoices, clientMessages, clientRecords, clients } from "@/db/schema";
import { billMonthFor } from "@/lib/billing-cycle";
import { isReceivedPayment } from "@/lib/client-records";
import { computeDueDate } from "@/lib/payment-due";
import { allocatePaymentsAcrossMonths } from "@/lib/payment-allocation";
import { writeAudit } from "@/lib/audit";
import { BadRequestError, NotFoundError } from "@/lib/http-errors";

/** One bill per client + billing month. Work lines live in client_records
 * until the invoice is closed, then a frozen snapshot is stored on the row. */

type ClientForInvoice = {
  id: string;
  name: string;
  billingCycleDay?: number | null;
  billingType?: string | null;
  baseFee: string | number;
  archivedAt?: Date | string | null;
};

type WorkRow = {
  id: string;
  type?: string | null;
  title?: string | null;
  workCategory?: string | null;
  quantity?: string | number | null;
  rate?: string | number | null;
  discountPercent?: string | number | null;
  overallDiscountPercent?: string | number | null;
  overallDiscountAmount?: string | number | null;
  taxPercent?: string | number | null;
  amount?: string | number | null;
  recordDate?: string | null;
  createdAt?: Date | string | null;
};

export type InvoiceLine = {
  recordId: string;
  title: string;
  workCategory: string | null;
  quantity: number;
  rate: number;
  discountPercent: number;
  overallDiscountPercent: number;
  overallDiscountAmount: number;
  taxPercent: number;
  base: number;
  discount: number;
  tax: number;
  amount: number;
  recordDate: string | null;
};

function num(value: unknown): number {
  const n = Number(value || 0);
  return Number.isFinite(n) ? n : 0;
}

function round3(value: number): number {
  return Math.round((value + Number.EPSILON) * 1000) / 1000;
}

function dayKey(value: Date | string | null | undefined): string | null {
  if (!value) return null;
  const d = value instanceof Date ? value : new Date(value);
  return Number.isNaN(d.getTime()) ? null : d.toISOString().slice(0, 10);
}

/** Calendar window covered by a bill month, honouring the client's cut-off. */
export function periodFor(billMonth: string, cycleDay?: number | null) {
  const [y, m] = billMonth.split("-").map(Number);
  const day = Number(cycleDay) || 0;
  const start =
    day >= 1 && day <= 28
      ? new Date(Date.UTC(y, m - 2, day))
      : new Date(Date.UTC(y, m - 1, 1));
  const end =
    day >= 1 && day <= 28
      ? new Date(Date.UTC(y, m - 1, day - 1))
      : new Date(Date.UTC(y, m, 0));
  return {
    start: start.toISOString().slice(0, 10),
    end: end.toISOString().slice(0, 10),
  };
}

export function currentBillMonth(client?: Pick<ClientForInvoice, "billingCycleDay">, at = new Date()) {
  return billMonthFor(at.toISOString().slice(0, 10), client?.billingCycleDay) ?? at.toISOString().slice(0, 7);
}

function linesFor(client: ClientForInvoice, records: WorkRow[], billMonth: string) {
  const lines: InvoiceLine[] = [];
  for (const r of records) {
    if (r.type && r.type !== "service") continue;
    const month = billMonthFor(r.recordDate || dayKey(r.createdAt), client.billingCycleDay);
    if (month !== billMonth) continue;
    const base = num(r.quantity) * num(r.rate) || num(r.amount);
    if (base <= 0) continue;
    const lineDiscount = (base * num(r.discountPercent)) / 100;
    const overallDiscount =
      ((base - lineDiscount) * num(r.overallDiscountPercent)) / 100 +
      num(r.overallDiscountAmount);
    const tax = ((base - lineDiscount) * num(r.taxPercent)) / 100;
    lines.push({
      recordId: r.id,
      title: r.title || r.workCategory || "Work",
      workCategory: r.workCategory ?? null,
      quantity: num(r.quantity),
      rate: num(r.rate),
      discountPercent: num(r.discountPercent),
      overallDiscountPercent: num(r.overallDiscountPercent),
      overallDiscountAmount: num(r.overallDiscountAmount),
      taxPercent: num(r.taxPercent),
      base: round3(base),
      discount: round3(lineDiscount + overallDiscount),
      tax: round3(tax),
      amount: round3(num(r.amount)),
      recordDate: dayKey(r.recordDate) ?? null,
    });
  }
  lines.sort((a, b) => String(a.recordDate || "").localeCompare(String(b.recordDate || "")));
  return lines;
}

function totalsFor(client: ClientForInvoice, rows: WorkRow[], billMonth: string) {
  const lines = linesFor(client, rows, billMonth);
  const subtotal = round3(lines.reduce((s, l) => s + l.base, 0));
  const discount = round3(lines.reduce((s, l) => s + l.discount, 0));
  const tax = round3(lines.reduce((s, l) => s + l.tax, 0));
  const work = round3(lines.reduce((s, l) => s + l.amount, 0));
  const baseFee = client.billingType === "monthly" ? round3(num(client.baseFee)) : 0;
  return { lines, subtotal, discount, tax, baseFee, total: round3(work + baseFee) };
}

async function nextInvoiceNo(billMonth: string): Promise<string> {
  const [rows] = await db
    .select({ value: count() })
    .from(workInvoices)
    .where(eq(workInvoices.billMonth, billMonth));
  let seq = Number(rows?.value || 0) + 1;
  // Collisions are unlikely but the unique index is the final authority.
  for (;;) {
    const no = `INV-${billMonth.replace("-", "")}-${String(seq).padStart(4, "0")}`;
    const existing = await db.query.workInvoices.findFirst({
      where: eq(workInvoices.invoiceNo, no),
      columns: { id: true },
    });
    if (!existing) return no;
    seq += 1;
  }
}

async function workRows(clientId: string): Promise<WorkRow[]> {
  return db.query.clientRecords.findMany({
    where: and(
      eq(clientRecords.clientId, clientId),
      eq(clientRecords.type, "service"),
      ne(clientRecords.status, "cancelled")
    ),
  }) as Promise<WorkRow[]>;
}

/** Creates the month's draft invoice if missing. Safe to call repeatedly. */
export async function ensureInvoice(clientId: string, billMonth?: string) {
  const client = await db.query.clients.findFirst({
    where: eq(clients.id, clientId),
    columns: {
      id: true,
      name: true,
      billingCycleDay: true,
      billingType: true,
      baseFee: true,
      archivedAt: true,
    },
  });
  if (!client) throw new NotFoundError("Client not found");
  if (client.archivedAt) throw new BadRequestError("Archived client cannot be billed");
  const month = billMonth || currentBillMonth(client);
  const existing = await db.query.workInvoices.findFirst({
    where: and(eq(workInvoices.clientId, clientId), eq(workInvoices.billMonth, month)),
  });
  if (existing) return existing;

  const totals = totalsFor(client, await workRows(clientId), month);
  const period = periodFor(month, client.billingCycleDay);
  const [created] = await db
    .insert(workInvoices)
    .values({
      clientId,
      invoiceNo: await nextInvoiceNo(month),
      billMonth: month,
      periodStart: period.start,
      periodEnd: period.end,
      status: "open",
      baseFee: String(totals.baseFee),
      subtotal: String(totals.subtotal),
      discount: String(totals.discount),
      tax: String(totals.tax),
      total: String(totals.total),
      lines: totals.lines as unknown as Record<string, unknown>[],
    })
    .onConflictDoNothing()
    .returning();
  return (
    created ??
    (await db.query.workInvoices.findFirst({
      where: and(eq(workInvoices.clientId, clientId), eq(workInvoices.billMonth, month)),
    }))
  );
}

/** Payments received for this bill month (including advance carried forward). */
async function paymentPosition(
  client: ClientForInvoice | null | undefined,
  clientId: string,
  billMonth: string,
  total: number
) {
  const cycleDay = client?.billingCycleDay;
  const [allRecords, allInvoices] = await Promise.all([
    db.query.clientRecords.findMany({
      where: and(eq(clientRecords.clientId, clientId)),
      columns: {
        id: true,
        type: true,
        title: true,
        workCategory: true,
        quantity: true,
        rate: true,
        discountPercent: true,
        overallDiscountPercent: true,
        overallDiscountAmount: true,
        taxPercent: true,
        amount: true,
        status: true,
        recordDate: true,
        createdAt: true,
      },
    }),
    db.query.workInvoices.findMany({
      where: eq(workInvoices.clientId, clientId),
      columns: { billMonth: true, status: true, total: true },
    }),
  ]);

  const serviceRows = allRecords.filter(
    (r) => r.type === "service" && r.status !== "cancelled"
  ) as WorkRow[];
  const paymentRows = allRecords.filter(
    (r) => r.type === "payment" && isReceivedPayment(r.status)
  );

  const payments = paymentRows
    .filter((p) => billMonthFor(p.recordDate || p.createdAt, cycleDay) === billMonth)
    .map((p) => ({
      amount: num(p.amount),
      date: dayKey(p.recordDate || p.createdAt),
    }))
    .sort((a, b) => String(a.date || "").localeCompare(String(b.date || "")));

  const monthsSet = new Set<string>([billMonth]);
  for (const r of serviceRows) {
    const m = billMonthFor(r.recordDate || dayKey(r.createdAt), cycleDay);
    if (m && m <= billMonth) monthsSet.add(m);
  }
  for (const inv of allInvoices) {
    if (inv.billMonth <= billMonth) monthsSet.add(inv.billMonth);
  }
  for (const p of paymentRows) {
    const m = billMonthFor(p.recordDate || p.createdAt, cycleDay);
    if (m && m <= billMonth) monthsSet.add(m);
  }

  const invoiceByMonth = new Map(allInvoices.map((inv) => [inv.billMonth, inv]));
  const monthInputs = Array.from(monthsSet).map((m) => {
    const directPaid = round3(
      paymentRows
        .filter((p) => billMonthFor(p.recordDate || p.createdAt, cycleDay) === m)
        .reduce((sum, p) => sum + num(p.amount), 0)
    );
    if (m === billMonth) {
      return { billMonth: m, total, directPaid };
    }
    const inv = invoiceByMonth.get(m);
    const monthTotal =
      inv && inv.status !== "open"
        ? num(inv.total)
        : client
          ? totalsFor(client, serviceRows, m).total
          : 0;
    return { billMonth: m, total: monthTotal, directPaid };
  });

  const allocated = allocatePaymentsAcrossMonths(monthInputs).get(billMonth);
  const amountPaid = allocated?.effectivePaid ?? round3(payments.reduce((sum, p) => sum + p.amount, 0));
  const balanceDue = allocated?.balanceDue ?? Math.max(0, round3(total - amountPaid));
  const advanceApplied = allocated?.carryIn ?? 0;
  const advanceBalance = allocated?.advanceOut ?? 0;
  const paymentStatus = allocated?.status ?? "Unpaid";

  return {
    amountPaid,
    balanceDue,
    advanceApplied,
    advanceBalance,
    paymentStatus,
    payments,
  };
}

/** Stored totals for closed/sent invoices, fresh totals for the open draft. */
export async function invoiceView(row: typeof workInvoices.$inferSelect) {
  const client = await db.query.clients.findFirst({
    where: eq(clients.id, row.clientId),
    columns: {
      id: true,
      name: true,
      phone: true,
      address: true,
      billingCycleDay: true,
      billingType: true,
      baseFee: true,
      paymentTerms: true,
      primaryService: true,
      feeTiming: true,
    },
  });
  // The printable page reads this view directly, so identity travels with it.
  const identity = {
    clientName: client?.name ?? "Unknown client",
    clientPhone: client?.phone ?? null,
    clientAddress: client?.address ?? null,
    // Labels the base fee line on the invoice (e.g. "Primary Service").
    primaryService: client?.primaryService ?? null,
    feeTiming: (client as any)?.feeTiming ?? "after_work",
  };
  const totals =
    row.status === "open" && client ? totalsFor(client, await workRows(row.clientId), row.billMonth) : null;
  const total = totals ? totals.total : num(row.total);
  const position = await paymentPosition(
    client,
    row.clientId,
    row.billMonth,
    total
  );
  // Statement dates: issued when the invoice row was created, due from the
  // newest work line (or the period end for a frozen invoice) plus the terms.
  const invoiceDate = dayKey(row.createdAt) ?? row.periodEnd;
  const lastWorkDate = totals
    ? totals.lines[totals.lines.length - 1]?.recordDate ?? null
    : row.periodEnd;
  const dueDate =
    (client as any)?.feeTiming === "before_work"
      ? dayKey(computeDueDate(row.periodStart, row.periodStart, client?.paymentTerms)) ??
        row.periodStart
      : dayKey(computeDueDate(lastWorkDate, row.createdAt, client?.paymentTerms)) ?? invoiceDate;
  const dates = { invoiceDate, dueDate };
  if (!totals || !client) return { ...row, ...identity, ...position, ...dates };
  return {
    ...row,
    ...identity,
    ...position,
    ...dates,
    lines: totals.lines as unknown as Record<string, unknown>[],
    baseFee: String(totals.baseFee),
    subtotal: String(totals.subtotal),
    discount: String(totals.discount),
    tax: String(totals.tax),
    total: String(totals.total),
  };
}

export async function closeInvoice(id: string, actorId?: string | null) {
  const row = await db.query.workInvoices.findFirst({
    where: eq(workInvoices.id, id),
  });
  if (!row) throw new NotFoundError("Invoice not found");
  // Idempotent: a repeated "Complete" (double click / stale tab) returns the
  // invoice already closed instead of failing with a noisy 400.
  if (row.status === "closed" || row.status === "sent") return row;
  if (row.status !== "open") throw new BadRequestError("Void invoice cannot be completed");
  const client = await db.query.clients.findFirst({
    where: eq(clients.id, row.clientId),
    columns: { id: true, name: true, billingCycleDay: true, billingType: true, baseFee: true },
  });
  if (!client) throw new NotFoundError("Client not found");
  const totals = totalsFor(client, await workRows(row.clientId), row.billMonth);
  if (totals.total <= 0) throw new BadRequestError("Nothing to bill for this month");
  const [updated] = await db
    .update(workInvoices)
    .set({
      status: "closed",
      lines: totals.lines as unknown as Record<string, unknown>[],
      baseFee: String(totals.baseFee),
      subtotal: String(totals.subtotal),
      discount: String(totals.discount),
      tax: String(totals.tax),
      total: String(totals.total),
      closedAt: new Date(),
      updatedAt: new Date(),
    })
    .where(eq(workInvoices.id, id))
    .returning();
  await writeAudit(db, {
    actor: { type: "staff", id: actorId ?? null },
    action: "client_invoice.close",
    entityType: "client_invoice",
    entityId: id,
    after: { invoiceNo: row.invoiceNo, total: String(totals.total) },
  });
  return updated;
}

export async function reopenInvoice(id: string, actorId?: string | null) {
  const row = await db.query.workInvoices.findFirst({ where: eq(workInvoices.id, id) });
  if (!row) throw new NotFoundError("Invoice not found");
  if (row.status === "open") return row;
  if (row.status === "void") throw new BadRequestError("Void invoice cannot be reopened");
  const [updated] = await db
    .update(workInvoices)
    .set({ status: "open", closedAt: null, updatedAt: new Date() })
    .where(eq(workInvoices.id, id))
    .returning();
  await writeAudit(db, {
    actor: { type: "staff", id: actorId ?? null },
    action: "client_invoice.reopen",
    entityType: "client_invoice",
    entityId: id,
    before: { status: row.status },
    after: { status: "open" },
  });
  return updated;
}

/** Daily cron: open new month invoices, close finished periods, queue notices. */
export async function runMonthlyInvoices() {
  const result = { opened: 0, closed: 0, queued: 0 };
  const allClients = await db.query.clients.findMany({
    columns: { id: true, name: true, billingCycleDay: true, billingType: true, baseFee: true, archivedAt: true, status: true },
  });
  const active = allClients.filter((c) => !c.archivedAt && c.status !== "inactive");

  for (const client of active) {
    const month = currentBillMonth(client);
    const before = await db.query.workInvoices.findFirst({
      where: and(eq(workInvoices.clientId, client.id), eq(workInvoices.billMonth, month)),
      columns: { id: true },
    });
    if (!before) {
      await ensureInvoice(client.id, month);
      result.opened += 1;
    }
  }

  const today = new Date().toISOString().slice(0, 10);
  const open = await db.query.workInvoices.findMany({
    where: eq(workInvoices.status, "open"),
  });
  for (const inv of open) {
    if (inv.periodEnd >= today) continue;
    try {
      await closeInvoice(inv.id, "system");
      result.closed += 1;
    } catch {
      // Empty month: leave it open until work arrives rather than creating a zero bill.
    }
  }

  const ready = await db.query.workInvoices.findMany({
    where: and(eq(workInvoices.status, "closed"), eq(workInvoices.notifyStatus, "none")),
  });
  for (const inv of ready) {
    await db
      .update(workInvoices)
      .set({ notifyStatus: "queued", queuedAt: new Date(), updatedAt: new Date() })
      .where(eq(workInvoices.id, inv.id));
    result.queued += 1;
  }
  return result;
}

export function notificationBody(invoice: {
  invoiceNo: string;
  periodStart: string;
  periodEnd: string;
  total: string | number;
}) {
  const total = round3(num(invoice.total)).toLocaleString("en-US", {
    minimumFractionDigits: 3,
    maximumFractionDigits: 3,
  });
  return (
    `Invoice ${invoice.invoiceNo} for ${invoice.periodStart} – ${invoice.periodEnd} is ready. ` +
    `Total: KWD ${total}. Please review and settle as per your payment terms.`
  );
}

/** Manual send: creates an in-app client message + notification log entry. */
export async function sendInvoiceNotification(id: string, actor: { id: string; name: string }) {
  const row = await db.query.workInvoices.findFirst({ where: eq(workInvoices.id, id) });
  if (!row) throw new NotFoundError("Invoice not found");
  // Already sent: treat a repeated request as a no-op, not an error.
  if (row.status === "sent" || row.notifyStatus === "sent") return row;
  if (row.status !== "closed") throw new BadRequestError("Complete the invoice before sending");
  const body = notificationBody(row);
  await db.transaction(async (tx) => {
    await tx.insert(clientMessages).values({
      clientId: row.clientId,
      senderType: "staff",
      senderId: actor.id,
      senderName: actor.name,
      body,
      isReadByStaff: true,
      isReadByClient: false,
    });
    await tx.insert(clientRecords).values({
      clientId: row.clientId,
      type: "notification",
      title: `Invoice ${row.invoiceNo} sent`,
      amount: String(row.total),
      status: "completed",
      description: body,
      createdById: actor.id,
    });
    await tx
      .update(workInvoices)
      .set({
        status: "sent",
        notifyStatus: "sent",
        sentAt: new Date(),
        sentById: actor.id,
        updatedAt: new Date(),
      })
      .where(eq(workInvoices.id, id));
    await writeAudit(tx, {
      actor: { type: "staff", id: actor.id },
      action: "client_invoice.send",
      entityType: "client_invoice",
      entityId: id,
      after: { invoiceNo: row.invoiceNo },
    });
  });
  return { body };
}

/** Blocks new work dated into a month that has already been billed. */
export async function assertWorkMonthOpen(clientId: string, recordDate?: string | null) {
  const client = await db.query.clients.findFirst({
    where: eq(clients.id, clientId),
    columns: { id: true, billingCycleDay: true },
  });
  if (!client) return;
  const month = billMonthFor(recordDate || new Date().toISOString().slice(0, 10), client.billingCycleDay);
  if (!month) return;
  const inv = await db.query.workInvoices.findFirst({
    where: and(eq(workInvoices.clientId, clientId), eq(workInvoices.billMonth, month)),
    columns: { status: true, invoiceNo: true },
  });
  if (inv && inv.status !== "open" && inv.status !== "void") {
    throw new BadRequestError(
      `${month} invoice ${inv.invoiceNo} is already ${inv.status}. Reopen it or use another month.`
    );
  }
}
