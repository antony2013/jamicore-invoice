"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  CalendarDays,
  CheckCircle2,
  Clock3,
  FileText,
  Percent,
  RefreshCw,
  Search,
} from "lucide-react";
import AppShell from "@/components/AppShell";
import { billingCycleLabel, billMonthFor } from "@/lib/billing-cycle";
import { isReceivedPayment } from "@/lib/client-records";

type Client = {
  id: string;
  name: string;
  billingCycleDay?: number | null;
  billingType?: string | null;
  baseFee?: string | number | null;
  archivedAt?: string | null;
};

type WorkInvoice = {
  id: string;
  clientId: string;
  clientName: string;
  invoiceNo: string;
  billMonth: string;
  periodStart: string;
  periodEnd: string;
  status: "open" | "closed" | "sent" | "void";
  total: string | number;
  lines: unknown[];
  notifyStatus: string;
};

type RecordRow = {
  id: string;
  clientId: string;
  type: string;
  title: string;
  amount: string | number;
  recordDate?: string | null;
  createdAt?: string;
  status?: string;
  quantity?: string | number;
  rate?: string | number;
  discountPercent?: string | number;
  overallDiscountPercent?: string | number;
  overallDiscountAmount?: string | number;
};

type PaymentRow = {
  id: string;
  invoiceId: string | null;
  invoiceNo: string | null;
  clientId: string;
  clientName: string;
  cycle: string;
  date: string;
  billed: number;
  paid: number;
  status: "Paid" | "Partially Paid" | "Not Paid";
};

const STATUS_PILL: Record<PaymentRow["status"], string> = {
  Paid: "bg-emerald-100 text-emerald-700",
  "Partially Paid": "bg-amber-100 text-amber-700",
  "Not Paid": "bg-rose-100 text-rose-700",
};

function money(value: number) {
  const safe = Number.isFinite(value) ? value : 0;
  return `KWD ${safe.toLocaleString("en-US", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

function day(value?: string | null) {
  if (!value) return "";
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? "" : d.toISOString().slice(0, 10);
}

function inRange(value: string | undefined, from: string, to: string) {
  if (!from && !to) return true;
  if (!value) return false;
  return (!from || value >= from) && (!to || value <= to);
}

/** The monthly base fee is billed once per client alongside their work lines. */
function baseFee(client: Client | undefined) {
  if (!client || client.billingType !== "monthly") return 0;
  const fee = Number(client.baseFee || 0);
  return Number.isFinite(fee) ? fee : 0;
}

function Sparkline({ values, color }: { values: number[]; color: string }) {
  const max = Math.max(...values, 1);
  const points = values
    .map((v, i) => `${(i / Math.max(1, values.length - 1)) * 100},${24 - (v / max) * 20}`)
    .join(" ");
  return (
    <svg viewBox="0 0 100 24" preserveAspectRatio="none" className="h-7 w-full" aria-hidden="true">
      <polyline points={points} fill="none" stroke={color} strokeWidth="1.8" />
    </svg>
  );
}

function StatCard({
  label,
  value,
  icon,
  color,
  spark,
}: {
  label: string;
  value: string;
  icon: React.ReactNode;
  color: string;
  spark: number[];
}) {
  return (
    <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
      <div className="flex items-center gap-3">
        <span
          className="flex h-9 w-9 flex-shrink-0 items-center justify-center rounded-lg"
          style={{ backgroundColor: `${color}1A`, color }}
        >
          {icon}
        </span>
        <span className="text-xs font-medium text-slate-500">{label}</span>
      </div>
      <div className="mt-3 text-xl font-bold text-slate-900">{value}</div>
      <div className="mt-2">
        <Sparkline values={spark} color={color} />
      </div>
    </div>
  );
}

/** Client Payments dashboard view: totals + one row per booked payment. */
export default function AdminBillingPage() {
  const [clients, setClients] = useState<Client[]>([]);
  const [records, setRecords] = useState<RecordRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [statusFilter, setStatusFilter] = useState("All");
  const [clientFilter, setClientFilter] = useState("");
  const [sort, setSort] = useState("date");
  const [search, setSearch] = useState("");
  const [tab, setTab] = useState<"payments" | "invoices">("payments");
  const [workInvoices, setWorkInvoices] = useState<WorkInvoice[]>([]);
  const [busyInvoice, setBusyInvoice] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  async function loadInvoices() {
    const res = await fetch("/api/work-invoices");
    const data = await res.json().catch(() => ({}));
    if (res.ok && data.success) setWorkInvoices(data.invoices ?? []);
  }

  async function invoiceAction(id: string, action: "close" | "send" | "reopen") {
    setBusyInvoice(id);
    setActionError(null);
    try {
      const res = await fetch(`/api/work-invoices/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.success) throw new Error(data.error || "Action failed");
      await loadInvoices();
    } catch (err: any) {
      setActionError(err.message || "Action failed");
    } finally {
      setBusyInvoice(null);
    }
  }

  async function generateInvoices() {
    setBusyInvoice("generate");
    setActionError(null);
    try {
      for (const client of clients.filter((c) => !c.archivedAt)) {
        const res = await fetch("/api/work-invoices", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ clientId: client.id }),
        });
        if (!res.ok) {
          const data = await res.json().catch(() => ({}));
          throw new Error(data.error || "Failed to generate invoices");
        }
      }
      await loadInvoices();
    } catch (err: any) {
      setActionError(err.message || "Failed to generate invoices");
    } finally {
      setBusyInvoice(null);
    }
  }

  async function load() {
    setLoading(true);
    setLoadError(null);
    try {
      const [clientsRes, recordsRes] = await Promise.all([
        fetch("/api/clients"),
        fetch("/api/client-records"),
      ]);
      const clientsData = await clientsRes.json();
      const recordsData = await recordsRes.json();
      if (!clientsRes.ok || !recordsRes.ok || !clientsData.success || !recordsData.success) {
        throw new Error(clientsData.error || recordsData.error || "Failed to load payments.");
      }
      setClients(clientsData.clients ?? []);
      setRecords(recordsData.records ?? []);
      await loadInvoices().catch(() => undefined);
    } catch (err: any) {
      setLoadError(err.message || "Failed to load payments.");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const summaries = useMemo(() => {
    return clients.map((client) => {
      const own = records.filter((r) => r.clientId === client.id);
      const work = own.filter((r) => r.type === "service" && r.status !== "cancelled");
      const payments = own.filter((r) => r.type === "payment");
      const billed = work.reduce((sum, r) => sum + Number(r.amount || 0), 0) + baseFee(client);
      const paid = payments
        .filter((r) => isReceivedPayment(r.status))
        .reduce((sum, r) => sum + Number(r.amount || 0), 0);
      const status: PaymentRow["status"] =
        billed <= 0
          ? paid > 0
            ? "Partially Paid"
            : "Not Paid"
          : paid >= billed - 0.0005
            ? "Paid"
            : paid > 0
              ? "Partially Paid"
              : "Not Paid";
      return { client, work, payments, billed, paid, status };
    });
  }, [clients, records]);

  const rows = useMemo(() => {
    const result: PaymentRow[] = [];
    // The monthly invoice that covers a given date, falling back to the
    // client's latest invoice so every row still has a document to open.
    const invoiceFor = (clientId: string, cycleDay: number | null | undefined, date?: string | null) => {
      const list = workInvoices.filter((inv) => inv.clientId === clientId);
      const month = date ? billMonthFor(date, cycleDay) : null;
      return (
        (month ? list.find((inv) => inv.billMonth === month) : undefined) ??
        [...list].sort((a, b) => b.billMonth.localeCompare(a.billMonth))[0] ??
        null
      );
    };
    for (const s of summaries) {
      const cycle = billingCycleLabel(s.client.billingCycleDay);
      const visiblePayments = s.payments.filter((r) =>
        inRange(day(r.recordDate || r.createdAt), from, to)
      );
      for (const r of visiblePayments) {
        const date = r.recordDate || day(r.createdAt) || "—";
        const invoice = invoiceFor(s.client.id, s.client.billingCycleDay, date === "—" ? null : date);
        result.push({
          id: r.id,
          invoiceId: invoice?.id ?? null,
          invoiceNo: invoice?.invoiceNo ?? null,
          clientId: s.client.id,
          clientName: s.client.name,
          cycle,
          date,
          billed: s.billed,
          paid: Number(r.amount || 0),
          status: isReceivedPayment(r.status)
            ? r.status === "partial"
              ? "Partially Paid"
              : "Paid"
            : r.status === "pending" || r.status === "overdue"
              ? "Not Paid"
              : s.status,
        });
      }
      if (visiblePayments.length === 0) {
        const hasWorkInRange = s.work.some((r) =>
          inRange(day(r.recordDate || r.createdAt), from, to)
        );
        if (hasWorkInRange || (!from && !to)) {
          const invoice = invoiceFor(s.client.id, s.client.billingCycleDay);
          result.push({
            id: `none-${s.client.id}`,
            invoiceId: invoice?.id ?? null,
            invoiceNo: invoice?.invoiceNo ?? null,
            clientId: s.client.id,
            clientName: s.client.name,
            cycle,
            date: "—",
            billed: s.billed,
            paid: 0,
            status: s.status,
          });
        }
      }
    }
    return result;
  }, [summaries, from, to, workInvoices]);

  const visibleRows = useMemo(() => {
    const q = search.trim().toLowerCase();
    const filtered = rows.filter(
      (r) =>
        (statusFilter === "All" || r.status === statusFilter) &&
        (!clientFilter || r.clientId === clientFilter) &&
        (!q ||
          r.clientName.toLowerCase().includes(q) ||
          (r.invoiceNo ?? "").toLowerCase().includes(q))
    );
    return filtered.sort((a, b) => {
      if (sort === "paid") return b.paid - a.paid;
      if (sort === "client") return a.clientName.localeCompare(b.clientName);
      return (b.date || "").localeCompare(a.date || "");
    });
  }, [rows, statusFilter, clientFilter, search, sort]);

  const stats = useMemo(() => {
    const work = records.filter(
      (r) => r.type === "service" && r.status !== "cancelled" && inRange(day(r.recordDate || r.createdAt), from, to)
    );
    const payments = records.filter(
      (r) => r.type === "payment" && inRange(day(r.recordDate || r.createdAt), from, to)
    );
    const billed =
      work.reduce((sum, r) => sum + Number(r.amount || 0), 0) +
      clients.reduce((sum, client) => sum + baseFee(client), 0);
    const paid = payments
      .filter((r) => isReceivedPayment(r.status))
      .reduce((sum, r) => sum + Number(r.amount || 0), 0);
    // Outstanding balance per client: billed minus booked payments. Adding a
    // paid payment brings this down immediately (unlike a pending-row sum).
    const pending = clients.reduce((sum, client) => {
      const clientBilled = work
        .filter((r) => r.clientId === client.id)
        .reduce((s, r) => s + Number(r.amount || 0), 0);
      const clientPaid = payments
        .filter((r) => r.clientId === client.id && isReceivedPayment(r.status))
        .reduce((s, r) => s + Number(r.amount || 0), 0);
      return sum + Math.max(0, clientBilled + baseFee(client) - clientPaid);
    }, 0);
    const discount = work.reduce((sum, r) => {
      const base = Number(r.quantity || 0) * Number(r.rate || 0);
      if (base <= 0) return sum;
      const line = (base * Number(r.discountPercent || 0)) / 100;
      const overall =
        ((base - line) * Number(r.overallDiscountPercent || 0)) / 100 +
        Number(r.overallDiscountAmount || 0);
      return sum + line + overall;
    }, 0);

    const months = Array.from({ length: 6 }, (_, i) => {
      const d = new Date();
      d.setDate(1);
      d.setMonth(d.getMonth() - (5 - i));
      return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
    });
    const bucket = (items: RecordRow[], pick: (r: RecordRow) => number) =>
      months.map(
        (m) =>
          items
            .filter((r) => (day(r.recordDate || r.createdAt) || "").startsWith(m))
            .reduce((sum, r) => sum + pick(r), 0)
      );

    return {
      billed,
      paid,
      pending,
      discount,
      sparks: {
        billed: bucket(work, (r) => Number(r.amount || 0)),
        paid: bucket(payments.filter((r) => isReceivedPayment(r.status)), (r) => Number(r.amount || 0)),
        pending: months.map((m) => {
          const billedInMonth = work
            .filter((r) => (day(r.recordDate || r.createdAt) || "").startsWith(m))
            .reduce((s, r) => s + Number(r.amount || 0), 0);
          const paidInMonth = payments
            .filter(
              (r) =>
                isReceivedPayment(r.status) &&
                (day(r.recordDate || r.createdAt) || "").startsWith(m)
            )
            .reduce((s, r) => s + Number(r.amount || 0), 0);
          return Math.max(0, billedInMonth - paidInMonth);
        }),
        discount: bucket(work, (r) => {
          const base = Number(r.quantity || 0) * Number(r.rate || 0);
          if (base <= 0) return 0;
          const line = (base * Number(r.discountPercent || 0)) / 100;
          return (
            line +
            ((base - line) * Number(r.overallDiscountPercent || 0)) / 100 +
            Number(r.overallDiscountAmount || 0)
          );
        }),
      },
    };
  }, [clients, records, from, to]);

  return (
    <AppShell
      role="admin"
      title="Client Payments"
      subtitle="Manage client invoices, payments and send notifications"
      actions={
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex h-10 items-center gap-2 rounded-lg border border-slate-300 bg-white px-3 text-xs text-slate-600">
            <CalendarDays className="h-4 w-4 text-slate-400" />
            <input
              type="date"
              value={from}
              max={to || undefined}
              onChange={(e) => setFrom(e.target.value)}
              aria-label="From date"
              className="w-28 bg-transparent outline-none"
            />
            <span className="text-slate-400">–</span>
            <input
              type="date"
              value={to}
              min={from || undefined}
              onChange={(e) => setTo(e.target.value)}
              aria-label="To date"
              className="w-28 bg-transparent outline-none"
            />
          </div>
          <button type="button" onClick={load} className="dc-btn h-10" title="Refresh">
            <RefreshCw className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} />
          </button>
        </div>
      }
    >
      <div className="w-full">
        {loadError && (
          <div className="mb-4 rounded-xl border border-red-200 bg-red-50 p-3 text-xs text-red-700">
            {loadError} <button onClick={load} className="ml-2 underline">Retry</button>
          </div>
        )}

        <div className="mb-4 flex flex-wrap items-center gap-2 border-b border-slate-200">
          {(["payments", "invoices"] as const).map((t) => (
            <button
              key={t}
              type="button"
              onClick={() => setTab(t)}
              className={`px-4 py-2 text-xs font-semibold ${
                tab === t
                  ? "border-b-2 border-blue-600 text-blue-700"
                  : "border-b-2 border-transparent text-slate-500 hover:text-slate-700"
              }`}
            >
              {t === "payments" ? "Payments" : "Work Invoices"}
            </button>
          ))}
        </div>

        {tab === "payments" && (
          <>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <StatCard
            label="Total Billed"
            value={money(stats.billed)}
            icon={<FileText className="h-4 w-4" />}
            color="#2563EB"
            spark={stats.sparks.billed}
          />
          <StatCard
            label="Paid Amount"
            value={money(stats.paid)}
            icon={<CheckCircle2 className="h-4 w-4" />}
            color="#16A34A"
            spark={stats.sparks.paid}
          />
          <StatCard
            label="Pending Amount"
            value={money(stats.pending)}
            icon={<Clock3 className="h-4 w-4" />}
            color="#EA580C"
            spark={stats.sparks.pending}
          />
          <StatCard
            label="Discount Given"
            value={money(stats.discount)}
            icon={<Percent className="h-4 w-4" />}
            color="#9333EA"
            spark={stats.sparks.discount}
          />
        </div>

        <div className="mt-5 flex flex-wrap items-center gap-2">
          {["All", "Paid", "Not Paid", "Partially Paid"].map((s) => (
            <button
              key={s}
              type="button"
              onClick={() => setStatusFilter(s)}
              className={`rounded-lg px-3 py-2 text-xs font-semibold ${
                statusFilter === s
                  ? "bg-blue-600 text-white"
                  : "border border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
              }`}
            >
              {s}
            </button>
          ))}
          <span className="mx-1 h-6 w-px bg-slate-200" />
          <select
            value={sort}
            onChange={(e) => setSort(e.target.value)}
            aria-label="Sort payments"
            className="h-10 rounded-lg border border-slate-300 bg-white px-3 text-xs text-slate-700 outline-none"
          >
            <option value="date">Date (newest)</option>
            <option value="paid">Amount Paid</option>
            <option value="client">Client (A–Z)</option>
          </select>
          <select
            value={clientFilter}
            onChange={(e) => setClientFilter(e.target.value)}
            aria-label="Select client"
            className="h-10 rounded-lg border border-slate-300 bg-white px-3 text-xs text-slate-700 outline-none"
          >
            <option value="">Select Client</option>
            {clients.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
          <label className="relative min-w-[180px] flex-1">
            <Search className="absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search invoice..."
              className="h-10 w-full rounded-lg border border-slate-300 bg-white pl-9 pr-3 text-xs outline-none focus:ring-2 focus:ring-blue-500"
            />
          </label>
        </div>

        <div className="dc-card mt-4 overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[760px] text-left text-sm">
              <thead className="bg-slate-50 text-[11px] uppercase tracking-wide text-slate-500">
                <tr>
                  <th className="px-4 py-3 font-semibold">Invoice #</th>
                  <th className="px-4 py-3 font-semibold">Client</th>
                  <th className="px-4 py-3 font-semibold">Date</th>
                  <th className="px-4 py-3 text-right font-semibold">Total Amount</th>
                  <th className="px-4 py-3 text-right font-semibold">Paid Amount</th>
                  <th className="px-4 py-3 font-semibold">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {loading ? (
                  <tr>
                    <td colSpan={6} className="px-4 py-10 text-center text-slate-400">
                      Loading payments…
                    </td>
                  </tr>
                ) : visibleRows.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="px-4 py-10 text-center text-slate-400">
                      No payments match these filters.
                    </td>
                  </tr>
                ) : (
                  visibleRows.map((r) => (
                    <tr key={r.id} className="hover:bg-slate-50">
                      <td className="px-4 py-3 font-mono text-xs">
                        {r.invoiceNo ? (
                          <Link
                            href={`/admin/clients/${r.clientId}#client-records`}
                            title="Open in Client records"
                            className="text-blue-700 hover:underline"
                          >
                            {r.invoiceNo}
                          </Link>
                        ) : (
                          <span className="text-slate-400">—</span>
                        )}
                      </td>
                      <td className="px-4 py-3">
                        <Link
                          href={`/admin/clients/${r.clientId}#client-records`}
                          className="font-semibold text-slate-900 hover:text-blue-600 hover:underline"
                        >
                          {r.clientName}
                        </Link>
                        <div className="text-[10px] text-slate-400">{r.cycle}</div>
                      </td>
                      <td className="px-4 py-3 text-slate-600">{r.date}</td>
                      <td className="px-4 py-3 text-right font-semibold text-slate-900">
                        {money(r.billed)}
                      </td>
                      <td className="px-4 py-3 text-right font-semibold text-slate-900">
                        {money(r.paid)}
                      </td>
                      <td className="px-4 py-3">
                        <span className={`dc-chip ${STATUS_PILL[r.status]}`}>{r.status}</span>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
          </>
        )}

        {tab === "invoices" && (
          <section>
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-sm font-bold text-slate-900">Monthly work invoices</h2>
                <p className="text-[11px] text-slate-500">
                  Work lines are added date-wise. The month&apos;s invoice completes at cut-off, then you send the client notice manually.
                </p>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={loadInvoices}
                  className="dc-btn h-9"
                  title="Refresh invoices"
                >
                  <RefreshCw className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  onClick={generateInvoices}
                  disabled={busyInvoice === "generate"}
                  className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-blue-600 px-3 text-xs font-semibold text-white disabled:opacity-50"
                >
                  <FileText className="h-4 w-4" />
                  {busyInvoice === "generate" ? "Generating…" : "Generate this month"}
                </button>
              </div>
            </div>

            {actionError && (
              <div className="mb-3 rounded-lg border border-red-200 bg-red-50 p-2.5 text-xs text-red-700">
                {actionError}
              </div>
            )}

            <div className="dc-card overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full min-w-[820px] text-left text-sm">
                  <thead className="bg-slate-50 text-[11px] uppercase tracking-wide text-slate-500">
                    <tr>
                      <th className="px-4 py-3 font-semibold">Invoice #</th>
                      <th className="px-4 py-3 font-semibold">Client</th>
                      <th className="px-4 py-3 font-semibold">Period</th>
                      <th className="px-4 py-3 text-right font-semibold">Lines</th>
                      <th className="px-4 py-3 text-right font-semibold">Total</th>
                      <th className="px-4 py-3 font-semibold">Status</th>
                      <th className="px-4 py-3 text-right font-semibold">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {workInvoices.length === 0 ? (
                      <tr>
                        <td colSpan={7} className="px-4 py-10 text-center text-slate-400">
                          No work invoices yet. Click “Generate this month”.
                        </td>
                      </tr>
                    ) : (
                      workInvoices.map((inv) => (
                        <tr key={inv.id} className="hover:bg-slate-50">
                          <td className="px-4 py-3 font-mono text-xs text-slate-600">{inv.invoiceNo}</td>
                          <td className="px-4 py-3">
                            <Link
                              href={`/admin/clients/${inv.clientId}#client-records`}
                              className="font-semibold text-slate-900 hover:text-blue-600 hover:underline"
                            >
                              {inv.clientName}
                            </Link>
                            <div className="text-[10px] text-slate-400">{inv.billMonth}</div>
                          </td>
                          <td className="px-4 py-3 text-xs text-slate-600">
                            {inv.periodStart} – {inv.periodEnd}
                          </td>
                          <td className="px-4 py-3 text-right text-slate-600">{inv.lines?.length ?? 0}</td>
                          <td className="px-4 py-3 text-right font-semibold text-slate-900">
                            {money(Number(inv.total || 0))}
                          </td>
                          <td className="px-4 py-3">
                            <span
                              className={`dc-chip ${
                                inv.status === "sent"
                                  ? "bg-emerald-100 text-emerald-700"
                                  : inv.status === "closed"
                                    ? "bg-amber-100 text-amber-700"
                                    : "bg-blue-100 text-blue-700"
                              }`}
                            >
                              {inv.notifyStatus === "queued" && inv.status === "closed"
                                ? "Ready to send"
                                : inv.status}
                            </span>
                          </td>
                          <td className="px-4 py-3">
                            <div className="flex flex-wrap items-center justify-end gap-2">
                              <Link
                                href={`/admin/billing/invoices/${inv.id}`}
                                className="text-xs font-semibold text-slate-600 hover:text-blue-600"
                              >
                                Preview
                              </Link>
                              {inv.status === "open" && (
                                <button
                                  type="button"
                                  disabled={busyInvoice === inv.id}
                                  onClick={() => invoiceAction(inv.id, "close")}
                                  className="text-xs font-semibold text-blue-700 hover:underline disabled:opacity-50"
                                >
                                  Complete
                                </button>
                              )}
                              {(inv.status === "closed" || inv.status === "sent") && (
                                <button
                                  type="button"
                                  disabled={busyInvoice === inv.id}
                                  onClick={() => invoiceAction(inv.id, "reopen")}
                                  className="text-xs font-semibold text-slate-500 hover:underline disabled:opacity-50"
                                >
                                  Reopen
                                </button>
                              )}
                              {inv.status === "closed" && (
                                <button
                                  type="button"
                                  disabled={busyInvoice === inv.id}
                                  onClick={() => invoiceAction(inv.id, "send")}
                                  className="rounded-lg bg-emerald-600 px-2.5 py-1 text-xs font-semibold text-white disabled:opacity-50"
                                >
                                  Send notice
                                </button>
                              )}
                            </div>
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </section>
        )}
      </div>
    </AppShell>
  );
}
