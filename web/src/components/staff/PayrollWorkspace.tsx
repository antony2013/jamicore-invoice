"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { RefreshCw } from "lucide-react";
import { currencyOf, currentMonthStr, hoursLabel, moneyFor } from "@/components/staff/format";

type PayrollItem = {
  staffId: string;
  name: string;
  email: string;
  role: string;
  isActive: boolean;
  hasTerms: boolean;
  baseSalary: number;
  currency: string;
  expectedHours: number;
  workedHours: number;
  paidLeaveHours: number;
  unpaidHours: number;
  overtimeHours: number;
  hourlyRate: number;
  deduction: number;
  overtimeAmount: number;
  netPay: number;
};

type PayrollRun = {
  id: string;
  payrollMonth: string;
  status: string;
  generatedAt: string;
  finalizedAt: string | null;
  paidAt: string | null;
  note: string | null;
  totals: Record<string, number> | null;
  items: PayrollItem[];
};

type Holiday = { id: string; offDate: string; note: string | null };

const STATUS_TONE: Record<string, string> = {
  draft: "bg-amber-50 text-amber-700",
  finalized: "bg-blue-50 text-blue-700",
  paid: "bg-emerald-50 text-emerald-700",
};

export default function PayrollWorkspace() {
  const [month, setMonth] = useState(currentMonthStr());
  const [run, setRun] = useState<PayrollRun | null>(null);
  const [preview, setPreview] = useState<PayrollItem[]>([]);
  const [holidays, setHolidays] = useState<Holiday[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [holidayDate, setHolidayDate] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [payrollRes, holidayRes] = await Promise.all([
        fetch(`/api/payroll?month=${month}`),
        fetch(`/api/payroll/holidays?month=${month}`),
      ]);
      const payroll = await payrollRes.json();
      const holidayData = await holidayRes.json();
      if (!payrollRes.ok) throw new Error(payroll.error || "Failed to load payroll");
      setRun(payroll.run ?? null);
      setPreview(payroll.preview ?? []);
      if (holidayRes.ok) setHolidays(holidayData.holidays ?? []);
    } catch (err: any) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, [month]);

  useEffect(() => {
    load();
  }, [load]);

  async function runAction(action: () => Promise<Response>, okMessage: string) {
    setBusy(true);
    setError(null);
    setSuccess(null);
    try {
      const res = await action();
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Request failed");
      setSuccess(data.message || okMessage);
      await load();
    } catch (err: any) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  const items = run ? run.items : preview;
  const totals = items.reduce(
    (acc, item) => {
      acc.baseSalary += item.baseSalary;
      acc.deduction += item.deduction;
      acc.overtimeAmount += item.overtimeAmount;
      acc.netPay += item.netPay;
      acc.expectedHours += item.expectedHours;
      acc.workedHours += item.workedHours;
      return acc;
    },
    { baseSalary: 0, deduction: 0, overtimeAmount: 0, netPay: 0, expectedHours: 0, workedHours: 0 }
  );
  // Money totals are per-currency — KWD and IND are never added together.
  const totalsByCurrency = items.reduce(
    (acc, item) => {
      const cur = currencyOf(item.currency);
      const bucket = acc[cur] ?? { baseSalary: 0, deduction: 0, overtimeAmount: 0, netPay: 0 };
      bucket.baseSalary += item.baseSalary;
      bucket.deduction += item.deduction;
      bucket.overtimeAmount += item.overtimeAmount;
      bucket.netPay += item.netPay;
      acc[cur] = bucket;
      return acc;
    },
    {} as Record<string, { baseSalary: number; deduction: number; overtimeAmount: number; netPay: number }>
  );
  const moneyTotal = (key: "baseSalary" | "deduction" | "overtimeAmount" | "netPay") =>
    Object.entries(totalsByCurrency)
      .map(([cur, bucket]) => `${moneyFor(bucket[key], cur)} ${cur}`)
      .join(" · ") || "—";
  const withTerms = items.filter((i) => i.hasTerms).length;

  return (
    <div>
      <div className="mb-5 flex flex-wrap items-end gap-3 rounded-xl border border-slate-200 bg-white p-3">
        <div>
          <label className="mb-1 block text-[11px] font-semibold text-slate-700">Payroll month</label>
          <input
            type="month"
            value={month}
            onChange={(e) => setMonth(e.target.value)}
            className="rounded-lg border border-slate-300 px-2 py-1.5 text-xs outline-none"
          />
        </div>
        <button onClick={load} className="dc-btn" type="button" title="Reload payroll">
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
          <span className="ml-1 hidden sm:inline">Refresh</span>
        </button>
        <div className="flex flex-wrap items-center gap-2">
          {run ? (
            <>
              <span
                className={`inline-block rounded px-2 py-1 text-[10px] font-bold uppercase ${STATUS_TONE[run.status] ?? "bg-slate-100 text-slate-600"}`}
              >
                {run.status}
              </span>
              <span className="text-[11px] text-slate-500">
                Generated {new Date(run.generatedAt).toLocaleString()}
                {run.paidAt ? ` · Paid ${new Date(run.paidAt).toLocaleDateString()}` : ""}
              </span>
            </>
          ) : (
            <span className="text-[11px] text-slate-500">Live preview — not generated yet.</span>
          )}
        </div>
        <div className="ml-auto flex flex-wrap gap-2">
          {!run && (
            <button
              type="button"
              disabled={busy}
              onClick={() =>
                runAction(
                  () =>
                    fetch("/api/payroll/generate", {
                      method: "POST",
                      headers: { "Content-Type": "application/json" },
                      body: JSON.stringify({ month }),
                    }),
                  "Payroll draft generated."
                )
              }
              className="rounded-lg bg-blue-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-50"
            >
              Generate draft
            </button>
          )}
          {run?.status === "draft" && (
            <>
              <button
                type="button"
                disabled={busy}
                onClick={() =>
                  runAction(
                    () =>
                      fetch("/api/payroll/generate", {
                        method: "POST",
                        headers: { "Content-Type": "application/json" },
                        body: JSON.stringify({ month }),
                      }),
                    "Payroll draft regenerated."
                  )
                }
                className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
              >
                Regenerate draft
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() =>
                  runAction(
                    () =>
                      fetch(`/api/payroll/${run.id}`, {
                        method: "PATCH",
                        headers: { "Content-Type": "application/json" },
                        body: JSON.stringify({ status: "finalized" }),
                      }),
                    "Payroll finalized."
                  )
                }
                className="rounded-lg bg-blue-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-50"
              >
                Finalize
              </button>
            </>
          )}
          {run?.status === "finalized" && (
            <>
              <button
                type="button"
                disabled={busy}
                onClick={() =>
                  runAction(
                    () =>
                      fetch(`/api/payroll/${run.id}`, {
                        method: "PATCH",
                        headers: { "Content-Type": "application/json" },
                        body: JSON.stringify({ status: "draft" }),
                      }),
                    "Payroll reopened as draft."
                  )
                }
                className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
              >
                Reopen draft
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() =>
                  runAction(
                    () =>
                      fetch(`/api/payroll/${run.id}`, {
                        method: "PATCH",
                        headers: { "Content-Type": "application/json" },
                        body: JSON.stringify({ status: "paid" }),
                      }),
                    "Payroll marked paid."
                  )
                }
                className="rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
              >
                Mark paid
              </button>
            </>
          )}
        </div>
      </div>

      {error && <div className="mb-4 rounded-lg border border-red-200 bg-red-50 p-3 text-xs text-red-700">{error}</div>}
      {success && <div className="mb-4 rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-xs text-emerald-800">{success}</div>}

      <div className="mb-6 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
        {[
          { label: "Staff with salary terms", value: `${withTerms} / ${items.length}`, tone: "text-slate-900" },
          { label: "Total base", value: moneyTotal("baseSalary"), tone: "text-slate-900" },
          { label: "Deductions", value: moneyTotal("deduction"), tone: "text-red-700" },
          { label: "Overtime pay", value: moneyTotal("overtimeAmount"), tone: "text-blue-700" },
          { label: "Net payable", value: moneyTotal("netPay"), tone: "text-emerald-700" },
        ].map((card) => (
          <div key={card.label} className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
            <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">{card.label}</div>
            <div className={`mt-1 text-2xl font-bold ${card.tone}`}>{card.value}</div>
          </div>
        ))}
      </div>

      <div className="mb-6 rounded-xl border border-slate-200 bg-white p-4">
        <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-bold text-slate-900">Company holidays · {month}</h2>
            <p className="text-[11px] text-slate-500">Holidays are non-working days for every staff member in payroll.</p>
          </div>
          <div className="flex items-center gap-1.5">
            <input
              type="date"
              value={holidayDate}
              onChange={(e) => setHolidayDate(e.target.value)}
              className="rounded-lg border border-slate-300 px-2 py-1.5 text-xs outline-none"
            />
            <button
              type="button"
              disabled={busy || !holidayDate}
              onClick={() =>
                runAction(
                  () =>
                    fetch("/api/payroll/holidays", {
                      method: "POST",
                      headers: { "Content-Type": "application/json" },
                      body: JSON.stringify({ dates: [holidayDate] }),
                    }),
                  "Holiday added."
                ).then(() => setHolidayDate(""))
              }
              className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
            >
              Add holiday
            </button>
          </div>
        </div>
        {holidays.length === 0 ? (
          <p className="text-xs text-slate-400">No company holidays for this month.</p>
        ) : (
          <div className="flex flex-wrap gap-1.5">
            {holidays.map((h) => (
              <span
                key={h.id}
                className="inline-flex items-center gap-1 rounded-full border border-purple-200 bg-purple-50 px-2 py-0.5 text-[11px] text-purple-700"
              >
                {h.offDate}
                <button
                  type="button"
                  disabled={busy}
                  onClick={() =>
                    runAction(
                      () => fetch(`/api/payroll/holidays?id=${h.id}`, { method: "DELETE" }),
                      "Holiday removed."
                    )
                  }
                  className="text-purple-400 hover:text-red-600"
                  title="Remove holiday"
                >
                  ×
                </button>
              </span>
            ))}
          </div>
        )}
      </div>

      <div className="rounded-xl border border-slate-200 bg-white">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 px-4 py-3">
          <div>
            <h2 className="text-sm font-bold text-slate-900">Payroll · {month}</h2>
            <p className="text-[11px] text-slate-500">
              Based on tracked app time + manual adjustments. Finalized runs are frozen. Open a staff row to edit salary or attendance.
            </p>
          </div>
          {loading && <span className="text-[11px] text-slate-400">Loading…</span>}
        </div>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[1150px] text-left text-xs">
            <thead className="bg-slate-50 text-[10px] font-bold uppercase tracking-wide text-slate-500">
              <tr>
                <th className="px-3 py-2">Staff</th>
                <th className="px-2 py-2">Role</th>
                <th className="px-2 py-2 text-right">Base</th>
                <th className="px-2 py-2 text-right">Expected h</th>
                <th className="px-2 py-2 text-right">Worked h</th>
                <th className="px-2 py-2 text-right">Paid leave</th>
                <th className="px-2 py-2 text-right">Unpaid h</th>
                <th className="px-2 py-2 text-right">OT h</th>
                <th className="px-2 py-2 text-right">Deduction</th>
                <th className="px-2 py-2 text-right">OT pay</th>
                <th className="px-2 py-2 text-right">Net pay</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {items.length === 0 && !loading ? (
                <tr>
                  <td colSpan={11} className="px-3 py-6 text-center text-xs text-slate-500">
                    No staff accounts found.
                  </td>
                </tr>
              ) : (
                items.map((item) => (
                  <tr key={item.staffId} className="hover:bg-slate-50/60">
                    <td className="px-3 py-2">
                      <Link href={`/admin/staff/${item.staffId}`} className="font-bold text-blue-700 hover:underline">
                        {item.name}
                      </Link>
                      <div className="text-[11px] text-slate-500">{item.email}</div>
                      <span className="mt-0.5 inline-block rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-bold text-slate-600">
                        {currencyOf(item.currency)}
                      </span>
                      {!item.hasTerms && (
                        <span className="mt-0.5 inline-block rounded bg-amber-50 px-1.5 py-0.5 text-[10px] font-semibold text-amber-700">
                          Salary not set
                        </span>
                      )}
                    </td>
                    <td className="px-2 py-2">
                      <span
                        className={`rounded px-1.5 py-0.5 text-[10px] font-bold uppercase ${
                          item.role === "admin" ? "bg-purple-100 text-purple-700" : "bg-blue-50 text-blue-700"
                        }`}
                      >
                        {item.role}
                      </span>
                      {!item.isActive && (
                        <div className="mt-0.5 text-[10px] font-bold uppercase text-red-700">Inactive</div>
                      )}
                    </td>
                    <td className="px-2 py-2 text-right whitespace-nowrap">{moneyFor(item.baseSalary, item.currency)}</td>
                    <td className="px-2 py-2 text-right text-slate-600">{hoursLabel(item.expectedHours)}</td>
                    <td className="px-2 py-2 text-right font-semibold text-slate-800">{hoursLabel(item.workedHours)}</td>
                    <td className="px-2 py-2 text-right text-sky-700">{hoursLabel(item.paidLeaveHours)}</td>
                    <td className="px-2 py-2 text-right text-amber-600">{hoursLabel(item.unpaidHours)}</td>
                    <td className="px-2 py-2 text-right text-blue-700">{hoursLabel(item.overtimeHours)}</td>
                    <td className="px-2 py-2 text-right text-red-700 whitespace-nowrap">{moneyFor(item.deduction, item.currency)}</td>
                    <td className="px-2 py-2 text-right text-blue-700 whitespace-nowrap">{moneyFor(item.overtimeAmount, item.currency)}</td>
                    <td className="px-2 py-2 text-right font-bold text-slate-900 whitespace-nowrap">{moneyFor(item.netPay, item.currency)}</td>
                  </tr>
                ))
              )}
            </tbody>
            {items.length > 0 && (
              <tfoot className="border-t border-slate-200 bg-slate-50 text-xs font-bold text-slate-800">
                <tr>
                  <td className="px-3 py-2" colSpan={2}>
                    Totals
                  </td>
                  <td className="px-2 py-2 text-right whitespace-nowrap">{moneyTotal("baseSalary")}</td>
                  <td className="px-2 py-2 text-right">{hoursLabel(totals.expectedHours)}</td>
                  <td className="px-2 py-2 text-right">{hoursLabel(totals.workedHours)}</td>
                  <td className="px-2 py-2" colSpan={3} />
                  <td className="px-2 py-2 text-right text-red-700 whitespace-nowrap">{moneyTotal("deduction")}</td>
                  <td className="px-2 py-2 text-right text-blue-700 whitespace-nowrap">{moneyTotal("overtimeAmount")}</td>
                  <td className="px-2 py-2 text-right text-emerald-700 whitespace-nowrap">{moneyTotal("netPay")}</td>
                </tr>
              </tfoot>
            )}
          </table>
        </div>
      </div>
    </div>
  );
}
