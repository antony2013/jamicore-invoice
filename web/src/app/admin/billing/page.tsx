"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { ArrowUpRight, RefreshCw, Search } from "lucide-react";
import AppShell from "@/components/AppShell";
import { billMonthFor, billingCycleLabel } from "@/lib/billing-cycle";

type Client = {
  id: string;
  name: string;
  status?: string;
  archivedAt?: string | null;
  billingCycleDay?: number | null;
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
};

const STATUS_LABELS: Record<string, string> = {
  paid: "Paid",
  pending: "Pending",
  overdue: "Overdue",
  active: "Active",
  completed: "Completed",
  cancelled: "Cancelled",
};

function money(value: number) {
  const safe = Number.isFinite(value) ? value : 0;
  return `${safe.toLocaleString("en-US", { maximumFractionDigits: 3 })} KWD`;
}

/** Overall billing report + one payment report section per client. */
export default function AdminBillingPage() {
  const [clients, setClients] = useState<Client[]>([]);
  const [records, setRecords] = useState<RecordRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [search, setSearch] = useState("");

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
        throw new Error(clientsData.error || recordsData.error || "Failed to load billing report.");
      }
      setClients(clientsData.clients ?? []);
      setRecords(recordsData.records ?? []);
    } catch (err: any) {
      setLoadError(err.message || "Failed to load billing report.");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    load();
  }, []);

  const reports = useMemo(() => {
    return clients
      .map((client) => {
        const own = records.filter((r) => r.clientId === client.id);
        const work = own.filter((r) => r.type === "service" && r.status !== "cancelled");
        const payments = own
          .filter((r) => r.type === "payment")
          .sort(
            (a, b) =>
              new Date(b.recordDate || b.createdAt || "").getTime() -
              new Date(a.recordDate || a.createdAt || "").getTime()
          );
        const billed = work.reduce((sum, r) => sum + Number(r.amount || 0), 0);
        const paid = payments
          .filter((r) => r.status === "paid")
          .reduce((sum, r) => sum + Number(r.amount || 0), 0);
        const pending = payments
          .filter((r) => r.status === "pending" || r.status === "overdue")
          .reduce((sum, r) => sum + Number(r.amount || 0), 0);
        const balance = Math.max(0, billed - paid);
        const status =
          billed <= 0
            ? paid > 0
              ? "Advance Paid"
              : "No billing"
            : paid >= billed - 0.0005
              ? "Paid"
              : paid > 0
                ? "Partially Paid"
                : "Unpaid";
        return {
          client,
          work,
          workCount: work.length,
          payments,
          billed,
          paid,
          pending,
          balance,
          status,
        };
      })
      .sort((a, b) => a.client.name.localeCompare(b.client.name));
  }, [clients, records]);

  const overall = useMemo(() => {
    const billed = reports.reduce((sum, r) => sum + r.billed, 0);
    const paid = reports.reduce((sum, r) => sum + r.paid, 0);
    const pending = reports.reduce((sum, r) => sum + r.pending, 0);
    const balance = reports.reduce((sum, r) => sum + r.balance, 0);
    const unpaid = reports.filter((r) => r.status === "Unpaid").length;
    const partial = reports.filter((r) => r.status === "Partially Paid").length;
    const settled = reports.filter((r) => r.status === "Paid").length;
    return { billed, paid, pending, balance, unpaid, partial, settled };
  }, [reports]);

  const visible = reports.filter((r) =>
    r.client.name.toLowerCase().includes(search.trim().toLowerCase())
  );

  return (
    <AppShell
      role="admin"
      title="Billing"
      subtitle="Overall client payment report and per-client breakdown"
      actions={
        <button onClick={load} className="dc-btn" type="button">
          <RefreshCw className={`mr-1 inline h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} /> Refresh
        </button>
      }
    >
      <div className="w-full">
        {loadError && (
          <div className="mb-4 rounded-xl border border-red-200 bg-red-50 p-3 text-xs text-red-700">
            {loadError} <button onClick={load} className="ml-2 underline">Retry</button>
          </div>
        )}

        <h2 className="mb-2 text-sm font-bold text-slate-900">Overall client payment report</h2>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
          <div className="rounded-xl border border-slate-200 bg-white p-4">
            <div className="text-[11px] text-slate-500">Clients</div>
            <div className="mt-1 text-xl font-bold text-slate-900">{clients.length}</div>
          </div>
          <div className="rounded-xl border border-slate-200 bg-white p-4">
            <div className="text-[11px] text-slate-500">Total billed</div>
            <div className="mt-1 text-xl font-bold text-slate-900">{money(overall.billed)}</div>
          </div>
          <div className="rounded-xl border border-slate-200 bg-white p-4">
            <div className="text-[11px] text-slate-500">Amount paid</div>
            <div className="mt-1 text-xl font-bold text-emerald-700">{money(overall.paid)}</div>
          </div>
          <div className="rounded-xl border border-slate-200 bg-white p-4">
            <div className="text-[11px] text-slate-500">Balance due</div>
            <div className="mt-1 text-xl font-bold text-amber-700">{money(overall.balance)}</div>
          </div>
          <div className="rounded-xl border border-slate-200 bg-white p-4">
            <div className="text-[11px] text-slate-500">Paid / Partial</div>
            <div className="mt-1 text-xl font-bold text-slate-900">
              {overall.settled} / {overall.partial}
            </div>
          </div>
          <div className="rounded-xl border border-slate-200 bg-white p-4">
            <div className="text-[11px] text-slate-500">Unpaid clients</div>
            <div className="mt-1 text-xl font-bold text-red-700">{overall.unpaid}</div>
          </div>
        </div>

        <div className="mb-2 mt-6 flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-sm font-bold text-slate-900">Client payment reports</h2>
          <label className="relative">
            <Search className="absolute left-2.5 top-2 h-3.5 w-3.5 text-slate-400" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search client"
              className="rounded-lg border border-slate-300 py-1.5 pl-8 pr-2.5 text-xs outline-none focus:ring-2 focus:ring-blue-500"
            />
          </label>
        </div>

        {loading ? (
          <div className="rounded-xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500">
            Loading billing report…
          </div>
        ) : visible.length === 0 ? (
          <div className="rounded-xl border border-dashed border-slate-300 bg-white p-8 text-center">
            <p className="text-sm font-medium text-slate-600">
              {search ? "No clients match this search." : "No clients yet."}
            </p>
          </div>
        ) : (
          <div className="space-y-3">
            {visible.map(({ client, work, workCount, payments, billed, paid, pending, balance, status }) => (
              <div key={client.id} className="rounded-xl border border-slate-200 bg-white p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-sm font-bold text-slate-900">{client.name}</span>
                      <span
                        className={`rounded px-1.5 py-0.5 text-[10px] font-bold uppercase ${
                          status === "Paid"
                            ? "bg-emerald-100 text-emerald-700"
                            : status === "Partially Paid" || status === "Advance Paid"
                              ? "bg-amber-100 text-amber-700"
                              : "bg-slate-100 text-slate-600"
                        }`}
                      >
                        {status}
                      </span>
                      <span className="rounded bg-blue-50 px-1.5 py-0.5 text-[10px] font-semibold text-blue-700">
                        {billingCycleLabel(client.billingCycleDay)}
                      </span>
                      {client.archivedAt && (
                        <span className="rounded bg-slate-200 px-1.5 py-0.5 text-[10px] font-bold uppercase text-slate-600">
                          Archived
                        </span>
                      )}
                    </div>
                    <p className="mt-0.5 text-[11px] text-slate-500">
                      {workCount} work item{workCount === 1 ? "" : "s"} · {payments.length} payment
                      {payments.length === 1 ? "" : "s"}
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-3 text-right">
                    <Link
                      href={`/admin/clients/${client.id}#client-records`}
                      className="inline-flex items-center gap-1 rounded-lg border border-blue-200 bg-blue-50 px-2.5 py-1.5 text-[11px] font-semibold text-blue-700 hover:bg-blue-100"
                      title="Go to this client's records"
                    >
                      Go to <ArrowUpRight className="h-3.5 w-3.5" />
                    </Link>
                    <div>
                      <div className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">
                        Billed
                      </div>
                      <div className="text-xs font-bold text-slate-900">{money(billed)}</div>
                    </div>
                    <div>
                      <div className="text-[10px] font-semibold uppercase tracking-wide text-emerald-600">
                        Paid
                      </div>
                      <div className="text-xs font-bold text-emerald-800">{money(paid)}</div>
                    </div>
                    <div>
                      <div className="text-[10px] font-semibold uppercase tracking-wide text-amber-600">
                        Balance
                      </div>
                      <div className="text-xs font-bold text-amber-800">{money(balance)}</div>
                    </div>
                  </div>
                </div>

                <h3 className="mb-1.5 mt-4 text-[11px] font-bold uppercase tracking-wide text-slate-500">
                  Work billing
                </h3>
                <div className="overflow-x-auto rounded-lg border border-slate-200">
                  <table className="w-full text-xs">
                    <thead className="bg-slate-50 text-[10px] uppercase tracking-wide text-slate-500">
                      <tr>
                        <th className="px-3 py-2 text-left font-semibold">Date</th>
                        <th className="px-3 py-2 text-left font-semibold">Work</th>
                        <th className="px-3 py-2 text-right font-semibold">Amount</th>
                        <th className="px-3 py-2 text-right font-semibold">Bills in</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {work.length === 0 ? (
                        <tr>
                          <td colSpan={4} className="px-3 py-5 text-center text-slate-400">
                            No work recorded yet.
                          </td>
                        </tr>
                      ) : (
                        work
                          .slice()
                          .sort(
                            (a, b) =>
                              new Date(b.recordDate || b.createdAt || "").getTime() -
                              new Date(a.recordDate || a.createdAt || "").getTime()
                          )
                          .map((r) => (
                            <tr key={r.id}>
                              <td className="px-3 py-2 text-slate-600">
                                {r.recordDate ||
                                  (r.createdAt ? new Date(r.createdAt).toLocaleDateString() : "—")}
                              </td>
                              <td className="px-3 py-2 font-medium text-slate-800">{r.title}</td>
                              <td className="px-3 py-2 text-right font-semibold text-slate-900">
                                {money(Number(r.amount || 0))}
                              </td>
                              <td className="px-3 py-2 text-right font-semibold text-blue-700">
                                {billMonthFor(r.recordDate || r.createdAt, client.billingCycleDay) ?? "—"}
                              </td>
                            </tr>
                          ))
                      )}
                    </tbody>
                  </table>
                </div>

                <h3 className="mb-1.5 mt-4 text-[11px] font-bold uppercase tracking-wide text-slate-500">
                  Payments
                </h3>
                <div className="mt-1 overflow-x-auto rounded-lg border border-slate-200">
                  <table className="w-full text-xs">
                    <thead className="bg-slate-50 text-[10px] uppercase tracking-wide text-slate-500">
                      <tr>
                        <th className="px-3 py-2 text-left font-semibold">Date</th>
                        <th className="px-3 py-2 text-left font-semibold">Reference</th>
                        <th className="px-3 py-2 text-right font-semibold">Amount</th>
                        <th className="px-3 py-2 text-right font-semibold">Status</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {payments.length === 0 ? (
                        <tr>
                          <td colSpan={4} className="px-3 py-5 text-center text-slate-400">
                            No payments recorded yet.
                          </td>
                        </tr>
                      ) : (
                        payments.map((r) => (
                          <tr key={r.id}>
                            <td className="px-3 py-2 text-slate-600">
                              {r.recordDate || (r.createdAt ? new Date(r.createdAt).toLocaleDateString() : "—")}
                            </td>
                            <td className="px-3 py-2 font-medium text-slate-800">{r.title}</td>
                            <td className="px-3 py-2 text-right font-semibold text-slate-900">
                              {money(Number(r.amount || 0))}
                            </td>
                            <td className="px-3 py-2 text-right">
                              <span
                                className={`rounded px-1.5 py-0.5 text-[10px] font-bold uppercase ${
                                  r.status === "paid"
                                    ? "bg-emerald-100 text-emerald-700"
                                    : r.status === "overdue"
                                      ? "bg-red-100 text-red-700"
                                      : "bg-amber-100 text-amber-700"
                                }`}
                              >
                                {STATUS_LABELS[r.status ?? ""] ?? r.status ?? "Pending"}
                              </span>
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                    {payments.length > 0 && (
                      <tfoot className="bg-slate-50 text-[11px] text-slate-600">
                        <tr>
                          <td colSpan={2} className="px-3 py-2 text-right font-semibold">
                            Paid / Pending · {money(paid)} / {money(pending)}
                          </td>
                          <td className="px-3 py-2 text-right font-bold text-slate-900">
                            {money(balance)} due
                          </td>
                          <td />
                        </tr>
                      </tfoot>
                    )}
                  </table>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </AppShell>
  );
}
