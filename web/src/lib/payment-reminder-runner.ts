import { and, desc, eq } from "drizzle-orm";
import { db } from "@/db";
import {
  clientMessages,
  clientPaymentReminders,
  clientRecords,
  clients,
} from "@/db/schema";
import { computeDueDate, dateKey } from "@/lib/payment-due";
import { isReceivedPayment } from "@/lib/client-records";
import { billMonthFor } from "@/lib/billing-cycle";
import { currentBillMonth, ensureInvoice, invoiceView, periodFor } from "@/lib/work-invoices";

function money(value: number) {
  return `${value.toLocaleString("en-US", { maximumFractionDigits: 3 })} KWD`;
}

/**
 * Invoice details for the month the reminder's work belongs to. The draft is
 * created on demand (same as the monthly cron), so a reminder always carries a
 * real invoice number instead of a loose total.
 */
async function invoiceBlock(clientId: string, billMonth: string) {
  const row = await ensureInvoice(clientId, billMonth);
  if (!row) return null;
  const view = await invoiceView(row);
  const lines = Array.isArray(view.lines) ? view.lines : [];
  const baseFee = Number(view.baseFee || 0);
  if (!lines.length && baseFee <= 0) return null;

  const items = lines.slice(0, 8).map((line: any) => {
    const quantity = Number(line.quantity || 0);
    const rate = Number(line.rate || 0);
    const amount = Number(line.amount || 0);
    return `• ${line.title || "Work"} — ${quantity} × ${money(rate)} = ${money(amount)}`;
  });
  if (lines.length > 8) {
    items.push(`… +${lines.length - 8} more item${lines.length - 8 === 1 ? "" : "s"}`);
  }

  const totals = [
    `Subtotal ${money(Number(view.subtotal || 0))} · Discount ${money(
      Number(view.discount || 0)
    )} · Tax ${money(Number(view.tax || 0))}`,
  ];
  if (Number(view.baseFee || 0) > 0) totals.push(`Base fee ${money(Number(view.baseFee))}`);
  totals.push(`Invoice total ${money(Number(view.total || 0))}`);

  return [
    `Invoice ${view.invoiceNo} · ${view.periodStart} – ${view.periodEnd}`,
    ...items,
    ...totals,
  ].join("\n");
}

/**
 * Sends an automatic payment reminder to each opted-in client once their
 * "days before due date" threshold is reached. The due date comes from the
 * newest work item plus that client's payment terms. Safe to run repeatedly:
 * lastSentKey prevents a second send for the same due date.
 */
export async function runPaymentReminders(clientId?: string) {
  const configs = await db.query.clientPaymentReminders.findMany({
    where: clientId
      ? and(
          eq(clientPaymentReminders.clientId, clientId),
          eq(clientPaymentReminders.enabled, true)
        )
      : eq(clientPaymentReminders.enabled, true),
  });

  const sent: Array<{ clientId: string; dueDate: string; balance: number }> = [];

  for (const config of configs) {
    const client = await db.query.clients.findFirst({
      where: eq(clients.id, config.clientId),
      columns: {
        id: true,
        name: true,
        paymentTerms: true,
        billingCycleDay: true,
        billingType: true,
        baseFee: true,
        feeTiming: true,
        archivedAt: true,
      },
    });
    if (!client || client.archivedAt) continue;

    const records = await db.query.clientRecords.findMany({
      where: eq(clientRecords.clientId, config.clientId),
      orderBy: [desc(clientRecords.createdAt)],
    });
    const work = records.find(
      (r) => r.type === "service" && r.status !== "cancelled"
    );
    const isBeforeWork = (client as any).feeTiming === "before_work";
    const baseFee = client.billingType === "monthly" ? Number(client.baseFee || 0) : 0;

    if (!work && (!isBeforeWork || baseFee <= 0)) continue;

    const activeMonth = isBeforeWork
      ? currentBillMonth(client)
      : billMonthFor(work!.recordDate || work!.createdAt, client.billingCycleDay);
    const periodStart = activeMonth
      ? periodFor(activeMonth, client.billingCycleDay).start
      : null;

    const due = isBeforeWork
      ? computeDueDate(periodStart, new Date(), client.paymentTerms) ??
        (periodStart ? new Date(periodStart) : null)
      : computeDueDate(work!.recordDate, work!.createdAt, client.paymentTerms);
    if (!due) continue;
    const dueKey = dateKey(due);
    if (config.lastSentKey === dueKey) continue;

    const reminderDay = dateKey(
      new Date(due.getTime() - config.daysBefore * 86_400_000)
    );
    if (dateKey(new Date()) < reminderDay) continue;

    const workTotal = records
      .filter((r) => r.type === "service" && r.status !== "cancelled")
      .reduce((sum, r) => sum + Number(r.amount || 0), 0);
    const grandTotal = workTotal + baseFee;
    const amountPaid = records
      .filter((r) => r.type === "payment" && isReceivedPayment(r.status))
      .reduce((sum, r) => sum + Number(r.amount || 0), 0);
    const balance = Math.max(0, grandTotal - amountPaid);
    if (balance <= 0) continue;

    const billMonth = activeMonth;
    // The invoice carries its own number and work lines; a failure here must
    // never stop the reminder itself from going out.
    let block: string | null = null;
    if (billMonth) {
      try {
        block = await invoiceBlock(config.clientId, billMonth);
      } catch {
        block = null;
      }
    }

    const body = [
      `Payment reminder for ${client.name}: balance ${money(balance)} is due on ${dueKey}.`,
      block,
      `Grand Total ${money(grandTotal)} · Amount Paid ${money(amountPaid)} · Balance Due ${money(balance)}.`,
    ]
      .filter(Boolean)
      .join("\n\n");

    await db.transaction(async (tx) => {
      await tx.insert(clientMessages).values({
        clientId: config.clientId,
        senderType: "staff",
        senderId: "system",
        senderName: "JamiCore Auto Reminder",
        body,
        isReadByStaff: true,
        isReadByClient: false,
      });
      await tx.insert(clientRecords).values({
        clientId: config.clientId,
        type: "notification",
        title: "Auto payment reminder sent",
        amount: String(Number(balance.toFixed(3))),
        status: "completed",
        description: body,
        createdById: "system",
      });
      await tx
        .update(clientPaymentReminders)
        .set({ lastSentKey: dueKey, updatedAt: new Date() })
        .where(eq(clientPaymentReminders.id, config.id));
    });

    sent.push({ clientId: config.clientId, dueDate: dueKey, balance });
  }

  return sent;
}
