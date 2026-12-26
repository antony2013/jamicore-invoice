"use client";

import { useCallback, useEffect, useState } from "react";
import { currencyOf, moneyFor } from "@/components/staff/format";

type Payslip = {
  runId: string;
  month: string;
  status: string;
  currency: string;
  baseSalary: number;
  netPay: number;
  deduction: number;
  overtimeAmount: number;
  paidAt: string | null;
};

export default function StaffPayrollTab({ staffId }: { staffId: string }) {
  const [payslips, setPayslips] = useState<Payslip[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(`/api/staff/${staffId}/payslips`);
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to load payslips");
      setPayslips(data.payslips ?? []);
    } catch (err: any) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, [staffId]);

  useEffect(() => {
    load();
  }, [load]);

  return (
    <div className="rounded-xl border border-slate-200 bg-white p-4">
      <h3 className="mb-1 text-sm font-bold text-slate-900">Payslips</h3>
      <p className="mb-3 text-[11px] text-slate-500">
        Finalized payroll runs only. Generate and finalize monthly payroll from the Payroll tab on the Staff page.
      </p>
      {error && <div className="mb-3 rounded-lg border border-red-200 bg-red-50 p-3 text-xs text-red-700">{error}</div>}
      {loading && payslips.length === 0 ? (
        <p className="text-xs text-slate-500">Loading payslips…</p>
      ) : payslips.length === 0 ? (
        <p className="text-xs text-slate-500">No finalized payslips yet.</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead className="text-[10px] uppercase tracking-wide text-slate-500">
              <tr>
                <th className="py-1 text-left">Month</th>
                <th className="py-1 text-right">Base</th>
                <th className="py-1 text-right">Deduction</th>
                <th className="py-1 text-right">Overtime</th>
                <th className="py-1 text-right">Net pay</th>
                <th className="py-1 text-left pl-3">Status</th>
                <th className="py-1 text-left pl-3">Paid at</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {payslips.map((p) => (
                <tr key={`${p.runId}-${p.month}`}>
                  <td className="py-1.5 font-medium text-slate-800">{p.month}</td>
                  <td className="py-1.5 text-right whitespace-nowrap">{moneyFor(p.baseSalary, p.currency)} {currencyOf(p.currency)}</td>
                  <td className="py-1.5 text-right text-red-700 whitespace-nowrap">{moneyFor(p.deduction, p.currency)} {currencyOf(p.currency)}</td>
                  <td className="py-1.5 text-right text-blue-700 whitespace-nowrap">{moneyFor(p.overtimeAmount, p.currency)} {currencyOf(p.currency)}</td>
                  <td className="py-1.5 text-right font-bold text-slate-900 whitespace-nowrap">{moneyFor(p.netPay, p.currency)} {currencyOf(p.currency)}</td>
                  <td className="py-1.5 pl-3">
                    <span
                      className={`inline-block rounded px-1.5 py-0.5 text-[10px] font-bold uppercase ${
                        p.status === "paid" ? "bg-emerald-50 text-emerald-700" : "bg-blue-50 text-blue-700"
                      }`}
                    >
                      {p.status}
                    </span>
                  </td>
                  <td className="py-1.5 pl-3 text-slate-500">
                    {p.paidAt ? new Date(p.paidAt).toLocaleDateString() : "—"}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
