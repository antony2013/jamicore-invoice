"use client";

import { Fragment, useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { Eye, FileText, Pencil, Trash2 } from "lucide-react";
import {
  EMPLOYMENT_TYPE_LABELS,
  currencyOf,
  currentMonthStr,
  hoursLabel,
  moneyFor,
} from "@/components/staff/format";

type Payslip = {
  runId: string;
  month: string;
  status: string;
  currency: string;
  baseSalary: number;
  expectedHours: number;
  workedHours: number;
  paidLeaveHours: number;
  unpaidHours: number;
  overtimeHours: number;
  hourlyRate: number;
  netPay: number;
  deduction: number;
  overtimeAmount: number;
  paidAt: string | null;
  lines?: Array<{ kind: string; description: string; amount: number }>;
};

type PayrollLineUI = {
  id?: string;
  kind: string;
  description: string;
  amount: number;
};

type AmountField = "baseSalaryOverride" | "deductionOverride" | "overtimeAmountOverride";

type MonthEditData = {
  edit: {
    baseSalaryOverride: number | null;
    deductionOverride: number | null;
    overtimeAmountOverride: number | null;
  } | null;
  lines: Array<PayrollLineUI & { id: string }>;
  locked: boolean;
  runStatus: string;
};

type AttendanceSummary = {
  currency: string;
  baseSalary: number;
  expectedHours: number;
  workedHours: number;
  paidLeaveHours: number;
  unpaidHours: number;
  overtimeHours: number;
  hourlyRate: number;
  deduction: number;
  overtimeAmount: number;
  netPay: number;
  payrollLines?: PayrollLineUI[];
  overrides?: {
    baseSalaryOverride: number | null;
    deductionOverride: number | null;
    overtimeAmountOverride: number | null;
  } | null;
  term: {
    currency?: string;
    joiningDate?: string | null;
    country?: string | null;
    employmentType?: string;
  } | null;
};

function monthLabel(month: string): string {
  const [y, m] = month.split("-").map(Number);
  if (!y || !m) return month;
  return new Date(Date.UTC(y, m - 1, 1)).toLocaleDateString("en-US", {
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  });
}

function monthOptions(count = 18): string[] {
  const now = new Date();
  const options: string[] = [];
  for (let i = 0; i < count; i += 1) {
    const d = new Date(Date.UTC(now.getFullYear(), now.getMonth() - i, 1));
    options.push(`${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`);
  }
  return options;
}

export default function StaffPayrollTab({ staffId }: { staffId: string }) {
  const [month, setMonth] = useState(currentMonthStr());
  const [payslips, setPayslips] = useState<Payslip[]>([]);
  const [summary, setSummary] = useState<AttendanceSummary | null>(null);
  const [detail, setDetail] = useState<{ name: string; email: string } | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [monthData, setMonthData] = useState<MonthEditData | null>(null);
  const [busy, setBusy] = useState(false);
  const [editingField, setEditingField] = useState<AmountField | null>(null);
  const [amountDraft, setAmountDraft] = useState("");
  const [editingLineId, setEditingLineId] = useState<string | null>(null);
  const [lineDraft, setLineDraft] = useState({ kind: "earning", description: "", amount: "" });
  const [newLine, setNewLine] = useState({ kind: "earning", description: "", amount: "" });

  const loadStatic = useCallback(async () => {
    setError(null);
    try {
      const [slipRes, detailRes] = await Promise.all([
        fetch(`/api/staff/${staffId}/payslips`),
        fetch(`/api/staff/${staffId}`),
      ]);
      const slipData = await slipRes.json();
      const detailData = await detailRes.json();
      if (!slipRes.ok) throw new Error(slipData.error || "Failed to load payslips");
      setPayslips(slipData.payslips ?? []);
      if (detailRes.ok && detailData.staff) {
        setDetail({ name: detailData.staff.name, email: detailData.staff.email });
      }
    } catch (err: any) {
      setError(err.message);
    }
  }, [staffId]);

  const loadMonth = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch(`/api/staff/${staffId}/attendance?month=${month}`);
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to load payroll");
      setSummary(data.summary ?? null);
    } catch (err: any) {
      setError(err.message);
      setSummary(null);
    } finally {
      setLoading(false);
    }
  }, [staffId, month]);

  useEffect(() => {
    loadStatic();
  }, [loadStatic]);

  useEffect(() => {
    loadMonth();
  }, [loadMonth]);

  const loadMonthData = useCallback(async () => {
    try {
      const res = await fetch(`/api/staff/${staffId}/payroll-month?month=${month}`);
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to load payroll edits");
      setMonthData({
        edit: data.edit ?? null,
        lines: data.lines ?? [],
        locked: Boolean(data.locked),
        runStatus: data.runStatus ?? "none",
      });
    } catch (err: any) {
      setError(err.message);
    }
  }, [staffId, month]);

  useEffect(() => {
    setEditingField(null);
    setEditingLineId(null);
    loadMonthData();
  }, [loadMonthData]);

  const slip = useMemo(() => payslips.find((p) => p.month === month) ?? null, [payslips, month]);
  const term = summary?.term ?? null;
  const currency = currencyOf(slip?.currency ?? term?.currency ?? summary?.currency);
  const money = (value: number) => `${moneyFor(value, currency)} ${currency}`;

  const amounts = slip
    ? {
        baseSalary: slip.baseSalary,
        expectedHours: slip.expectedHours,
        workedHours: slip.workedHours,
        paidLeaveHours: slip.paidLeaveHours,
        unpaidHours: slip.unpaidHours,
        overtimeHours: slip.overtimeHours,
        hourlyRate: slip.hourlyRate,
        deduction: slip.deduction,
        overtimeAmount: slip.overtimeAmount,
        netPay: slip.netPay,
      }
    : summary
      ? {
          baseSalary: summary.baseSalary,
          expectedHours: summary.expectedHours,
          workedHours: summary.workedHours,
          paidLeaveHours: summary.paidLeaveHours,
          unpaidHours: summary.unpaidHours,
          overtimeHours: summary.overtimeHours,
          hourlyRate: summary.hourlyRate,
          deduction: summary.deduction,
          overtimeAmount: summary.overtimeAmount,
          netPay: summary.netPay,
        }
      : null;

  const statusLabel = slip ? slip.status.toUpperCase() : "PREVIEW";
  const statusTone = slip
    ? slip.status === "paid"
      ? "bg-emerald-50 text-emerald-700 border-emerald-200"
      : "bg-blue-50 text-blue-700 border-blue-200"
    : "bg-amber-50 text-amber-700 border-amber-200";
  const otRate =
    amounts && amounts.overtimeHours > 0 ? amounts.overtimeAmount / amounts.overtimeHours : amounts?.hourlyRate ?? 0;
  const [payYear, payMonth] = month.split("-");

  const locked = Boolean(monthData?.locked || slip);
  const overrideOf = (field: AmountField): number | null =>
    monthData?.edit?.[field] ?? summary?.overrides?.[field] ?? null;
  const displayLines: PayrollLineUI[] = slip?.lines ?? summary?.payrollLines ?? monthData?.lines ?? [];

  async function runMutation(action: () => Promise<Response>) {
    setBusy(true);
    setError(null);
    try {
      const res = await action();
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "Request failed");
      if (data.edit !== undefined || data.lines !== undefined) {
        setMonthData({
          edit: data.edit ?? null,
          lines: data.lines ?? [],
          locked: Boolean(data.locked),
          runStatus: data.runStatus ?? "none",
        });
      }
      await loadMonth();
      await loadStatic();
    } catch (err: any) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  function startEditAmount(field: AmountField, current: number) {
    setEditingField(field);
    setAmountDraft(String(current));
    setEditingLineId(null);
  }

  async function saveOverride(field: AmountField, clear = false) {
    const current = monthData?.edit ?? {
      baseSalaryOverride: null,
      deductionOverride: null,
      overtimeAmountOverride: null,
    };
    const body: Record<string, number | null> = {
      baseSalaryOverride: current.baseSalaryOverride,
      deductionOverride: current.deductionOverride,
      overtimeAmountOverride: current.overtimeAmountOverride,
    };
    if (clear) {
      body[field] = null;
    } else {
      const value = Number(amountDraft);
      if (!Number.isFinite(value) || value < 0) {
        setError("Amount cannot be negative.");
        return;
      }
      body[field] = value;
    }
    await runMutation(() =>
      fetch(`/api/staff/${staffId}/payroll-month`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ month, ...body }),
      })
    );
    setEditingField(null);
  }

  async function handleAddLine(e: React.FormEvent) {
    e.preventDefault();
    await runMutation(() =>
      fetch(`/api/staff/${staffId}/payroll-month/lines`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ month, kind: newLine.kind, description: newLine.description, amount: Number(newLine.amount || 0) }),
      })
    );
    setNewLine({ kind: "earning", description: "", amount: "" });
  }

  async function handleSaveLine(id: string) {
    await runMutation(() =>
      fetch(`/api/staff/${staffId}/payroll-month/lines/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          kind: lineDraft.kind,
          description: lineDraft.description,
          amount: Number(lineDraft.amount || 0),
        }),
      })
    );
    setEditingLineId(null);
  }

  async function handleDeleteLine(id: string) {
    await runMutation(() =>
      fetch(`/api/staff/${staffId}/payroll-month/lines/${id}`, { method: "DELETE" })
    );
  }

  function amountRow(opts: {
    field: AmountField;
    label: string;
    hours: number;
    value: number;
    tone: string;
    prefix?: string;
  }) {
    const overridden = overrideOf(opts.field) != null;
    const editing = editingField === opts.field;
    return (
      <Fragment key={opts.field}>
        <tr>
          <td className="px-3 py-2 text-slate-700">
            {opts.label}
            {overridden && (
              <span className="ml-1.5 inline-block rounded bg-amber-100 px-1 py-0.5 text-[9px] font-bold uppercase text-amber-700">
                edited
              </span>
            )}
          </td>
          <td className="px-2 py-2 text-right text-slate-500">{hoursLabel(opts.hours)}</td>
          <td className="px-3 py-2 text-right">
            <span className={`font-semibold ${opts.tone}`}>
              {opts.prefix ?? ""}
              {money(opts.value)}
            </span>
            {!locked && (
              <button
                type="button"
                disabled={busy}
                onClick={() => (editing ? setEditingField(null) : startEditAmount(opts.field, opts.value))}
                className="ml-1.5 rounded border border-slate-200 p-1 text-slate-500 hover:bg-slate-100 hover:text-blue-600 disabled:opacity-50"
                title={`Edit ${opts.label}`}
                aria-label={`Edit ${opts.label}`}
              >
                <Pencil className="h-3 w-3" />
              </button>
            )}
          </td>
        </tr>
        {editing && (
          <tr className="bg-slate-50">
            <td colSpan={3} className="px-3 py-2">
              <div className="flex flex-wrap items-center gap-1.5">
                <input
                  type="number"
                  step="0.001"
                  min="0"
                  value={amountDraft}
                  onChange={(e) => setAmountDraft(e.target.value)}
                  className="w-36 rounded-lg border border-slate-300 px-2 py-1.5 text-xs outline-none"
                  aria-label={`${opts.label} amount`}
                />
                <span className="text-[11px] text-slate-500">{currency}</span>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => saveOverride(opts.field)}
                  className="rounded-lg bg-blue-600 px-2.5 py-1.5 text-[11px] font-semibold text-white hover:bg-blue-700 disabled:opacity-50"
                >
                  Save
                </button>
                {overridden && (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => saveOverride(opts.field, true)}
                    className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-[11px] font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
                  >
                    Clear edit
                  </button>
                )}
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => setEditingField(null)}
                  className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-[11px] font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
                >
                  Cancel
                </button>
              </div>
            </td>
          </tr>
        )}
      </Fragment>
    );
  }

  return (
    <div className="space-y-4">
      {error && <div className="rounded-lg border border-red-200 bg-red-50 p-3 text-xs text-red-700">{error}</div>}

      {/* Salary summary strip (like the Work Details summary card) */}
      <div className="rounded-xl border border-slate-200 bg-slate-50 p-4">
        <div className="flex items-start justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-blue-100 text-blue-700">
              <FileText className="h-4.5 w-4.5" />
            </span>
            <div>
              <div className="text-sm font-bold text-slate-900">Salary</div>
              <div className="text-[11px] text-slate-500">
                {detail?.name ?? "Staff member"} · monthly payroll summary
              </div>
            </div>
          </div>
          <span className="inline-block rounded-full bg-white px-2 py-0.5 text-[10px] font-bold uppercase text-slate-600 border border-slate-200">
            {currency}
          </span>
        </div>
        {term ? (
          <div className="mt-3 grid grid-cols-2 gap-3 text-[11px] sm:grid-cols-5">
            <div>
              <div className="font-semibold uppercase tracking-wide text-slate-500">Base salary</div>
              <div className="mt-0.5 font-bold text-slate-900">{money(amounts?.baseSalary ?? summary?.baseSalary ?? 0)}</div>
            </div>
            <div>
              <div className="font-semibold uppercase tracking-wide text-slate-500">Currency</div>
              <div className="mt-0.5 font-bold text-slate-900">{currency}</div>
            </div>
            <div>
              <div className="font-semibold uppercase tracking-wide text-slate-500">Joining date</div>
              <div className="mt-0.5 font-bold text-slate-900">{term.joiningDate || "—"}</div>
            </div>
            <div>
              <div className="font-semibold uppercase tracking-wide text-slate-500">Country</div>
              <div className="mt-0.5 font-bold text-slate-900">{term.country || "—"}</div>
            </div>
            <div>
              <div className="font-semibold uppercase tracking-wide text-slate-500">Employment type</div>
              <div className="mt-0.5 font-bold text-slate-900">
                {EMPLOYMENT_TYPE_LABELS[term.employmentType ?? ""] ?? term.employmentType ?? "—"}
              </div>
            </div>
          </div>
        ) : (
          <p className="mt-2 text-[11px] text-slate-500">Salary not set for this month — see the Salary tab.</p>
        )}
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        {/* LEFT: Payroll */}
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <div className="mb-3 flex flex-wrap items-start justify-between gap-2">
            <div>
              <h3 className="text-sm font-bold text-slate-900">Payroll</h3>
              <p className="text-[11px] text-slate-500">Monthly salary breakdown · {monthLabel(month)}</p>
            </div>
            <select
              value={month}
              onChange={(e) => setMonth(e.target.value)}
              className="rounded-lg border border-slate-300 bg-white px-2 py-1.5 text-xs outline-none"
              aria-label="Payroll month"
            >
              {monthOptions().map((m) => (
                <option key={m} value={m}>
                  {monthLabel(m)}
                </option>
              ))}
            </select>
          </div>

          {loading && !amounts ? (
            <p className="py-3 text-xs text-slate-500">Loading payroll…</p>
          ) : amounts ? (
            <>
              <div className="mb-3 grid grid-cols-3 gap-2 text-[11px] text-slate-600">
                <span>
                  Expected: <strong className="text-slate-800">{hoursLabel(amounts.expectedHours)} h</strong>
                </span>
                <span>
                  Worked: <strong className="text-emerald-700">{hoursLabel(amounts.workedHours)} h</strong>
                </span>
                <span>
                  Overtime: <strong className="text-blue-700">{hoursLabel(amounts.overtimeHours)} h</strong>
                </span>
              </div>
              <div className="overflow-x-auto rounded-lg border border-slate-200">
                <table className="w-full text-xs">
                  <thead className="bg-slate-50 text-[10px] font-bold uppercase tracking-wide text-slate-500">
                    <tr>
                      <th className="px-3 py-2 text-left">Description</th>
                      <th className="px-2 py-2 text-right">Hours</th>
                      <th className="px-3 py-2 text-right">Amount</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {amountRow({
                      field: "baseSalaryOverride",
                      label: "Base salary",
                      hours: amounts.expectedHours,
                      value: amounts.baseSalary,
                      tone: "text-slate-800",
                    })}
                    <tr>
                      <td className="px-3 py-2 text-slate-600">Paid leave (included in base)</td>
                      <td className="px-2 py-2 text-right text-sky-700">{hoursLabel(amounts.paidLeaveHours)}</td>
                      <td className="px-3 py-2 text-right text-slate-400">—</td>
                    </tr>
                    {amountRow({
                      field: "deductionOverride",
                      label: "Less: unpaid deduction",
                      hours: amounts.unpaidHours,
                      value: amounts.deduction,
                      tone: "text-red-700",
                      prefix: "−",
                    })}
                    {amountRow({
                      field: "overtimeAmountOverride",
                      label: "Overtime pay",
                      hours: amounts.overtimeHours,
                      value: amounts.overtimeAmount,
                      tone: "text-blue-700",
                      prefix: "+",
                    })}
                    {displayLines.map((line, idx) => (
                      <tr key={line.id ?? `line-${idx}`}>
                        <td className="px-3 py-2 text-slate-600">
                          {line.description}
                          <span
                            className={`ml-1.5 inline-block rounded px-1 py-0.5 text-[9px] font-bold uppercase ${
                              line.kind === "earning" ? "bg-emerald-50 text-emerald-700" : "bg-red-50 text-red-700"
                            }`}
                          >
                            {line.kind === "earning" ? "Earning" : "Deduction"}
                          </span>
                        </td>
                        <td className="px-2 py-2 text-right text-slate-400">—</td>
                        <td className="px-3 py-2 text-right font-semibold">
                          <span className={line.kind === "earning" ? "text-blue-700" : "text-red-700"}>
                            {line.kind === "earning" ? "+" : "−"}
                            {money(line.amount)}
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                  <tfoot className="border-t border-slate-200 bg-slate-50">
                    <tr>
                      <td className="px-3 py-2 font-bold text-slate-900">Net pay</td>
                      <td className="px-2 py-2" />
                      <td className="px-3 py-2 text-right text-sm font-bold text-emerald-700">{money(amounts.netPay)}</td>
                    </tr>
                  </tfoot>
                </table>
              </div>
            </>
          ) : (
            <p className="py-3 text-xs text-slate-500">No payroll data for {monthLabel(month)}.</p>
          )}

          <div className="mt-4 border-t border-slate-100 pt-3">
            <div className="mb-1.5 flex items-center justify-between">
              <span className="text-[11px] font-semibold text-slate-600">Extra lines</span>
              {locked && <span className="text-[11px] text-slate-400">Finalized — amounts frozen.</span>}
            </div>
            {!locked && (
              <p className="mb-2 text-[11px] text-slate-400">
                Bonus, allowance, advance recovery… earning adds to net pay, deduction reduces it.
              </p>
            )}
            {displayLines.length === 0 ? (
              <p className="text-xs text-slate-500">No extra lines for {monthLabel(month)}.</p>
            ) : (
              <div className="space-y-1">
                {(monthData?.lines ?? []).map((line) => (
                  <div key={line.id}>
                    <div className="flex items-center gap-2 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs">
                      <span
                        className={`inline-block rounded px-1.5 py-0.5 text-[10px] font-bold uppercase ${
                          line.kind === "earning" ? "bg-emerald-50 text-emerald-700" : "bg-red-50 text-red-700"
                        }`}
                      >
                        {line.kind === "earning" ? "+ Earning" : "− Deduction"}
                      </span>
                      <span className="font-medium text-slate-800">{line.description}</span>
                      <span className="ml-auto font-bold text-slate-900">{money(line.amount)}</span>
                      {!locked && (
                        <span className="flex gap-1">
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => {
                              setEditingLineId(editingLineId === line.id ? null : line.id);
                              setLineDraft({ kind: line.kind, description: line.description, amount: String(line.amount) });
                            }}
                            className="rounded border border-slate-200 p-1 text-slate-500 hover:bg-slate-100 hover:text-blue-600 disabled:opacity-50"
                            title="Edit line"
                            aria-label={`Edit ${line.description}`}
                          >
                            <Pencil className="h-3 w-3" />
                          </button>
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => handleDeleteLine(line.id)}
                            className="rounded border border-slate-200 p-1 text-slate-500 hover:bg-red-50 hover:text-red-600 disabled:opacity-50"
                            title="Delete line"
                            aria-label={`Delete ${line.description}`}
                          >
                            <Trash2 className="h-3 w-3" />
                          </button>
                        </span>
                      )}
                    </div>
                    {editingLineId === line.id && !locked && (
                      <div className="mt-1 flex flex-wrap items-center gap-1.5 rounded-lg bg-slate-50 px-2.5 py-2">
                        <select
                          value={lineDraft.kind}
                          onChange={(e) => setLineDraft((d) => ({ ...d, kind: e.target.value }))}
                          className="rounded-lg border border-slate-300 bg-white px-2 py-1.5 text-xs outline-none"
                          aria-label="Line type"
                        >
                          <option value="earning">Earning</option>
                          <option value="deduction">Deduction</option>
                        </select>
                        <input
                          value={lineDraft.description}
                          onChange={(e) => setLineDraft((d) => ({ ...d, description: e.target.value }))}
                          placeholder="Description"
                          className="min-w-[140px] flex-1 rounded-lg border border-slate-300 px-2 py-1.5 text-xs outline-none"
                        />
                        <input
                          type="number"
                          step="0.001"
                          min="0"
                          value={lineDraft.amount}
                          onChange={(e) => setLineDraft((d) => ({ ...d, amount: e.target.value }))}
                          className="w-28 rounded-lg border border-slate-300 px-2 py-1.5 text-xs outline-none"
                          aria-label="Line amount"
                        />
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => handleSaveLine(line.id)}
                          className="rounded-lg bg-blue-600 px-2.5 py-1.5 text-[11px] font-semibold text-white hover:bg-blue-700 disabled:opacity-50"
                        >
                          Save
                        </button>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => setEditingLineId(null)}
                          className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-[11px] font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
                        >
                          Cancel
                        </button>
                      </div>
                    )}
                  </div>
                ))}
                {slip &&
                  (slip.lines ?? []).map((line, idx) => (
                    <div key={`slip-${idx}`} className="flex items-center gap-2 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs">
                      <span
                        className={`inline-block rounded px-1.5 py-0.5 text-[10px] font-bold uppercase ${
                          line.kind === "earning" ? "bg-emerald-50 text-emerald-700" : "bg-red-50 text-red-700"
                        }`}
                      >
                        {line.kind === "earning" ? "+ Earning" : "− Deduction"}
                      </span>
                      <span className="font-medium text-slate-800">{line.description}</span>
                      <span className="ml-auto font-bold text-slate-900">{moneyFor(line.amount, slip.currency)} {currencyOf(slip.currency)}</span>
                    </div>
                  ))}
              </div>
            )}
            {!locked && (
              <form onSubmit={handleAddLine} className="mt-2 flex flex-wrap items-center gap-1.5">
                <select
                  value={newLine.kind}
                  onChange={(e) => setNewLine((d) => ({ ...d, kind: e.target.value }))}
                  className="rounded-lg border border-slate-300 bg-white px-2 py-1.5 text-xs outline-none"
                  aria-label="New line type"
                >
                  <option value="earning">Earning</option>
                  <option value="deduction">Deduction</option>
                </select>
                <input
                  required
                  value={newLine.description}
                  onChange={(e) => setNewLine((d) => ({ ...d, description: e.target.value }))}
                  placeholder="e.g. Bonus, Advance recovery"
                  className="min-w-[160px] flex-1 rounded-lg border border-slate-300 px-2 py-1.5 text-xs outline-none"
                />
                <input
                  required
                  type="number"
                  step="0.001"
                  min="0"
                  value={newLine.amount}
                  onChange={(e) => setNewLine((d) => ({ ...d, amount: e.target.value }))}
                  placeholder="Amount"
                  className="w-28 rounded-lg border border-slate-300 px-2 py-1.5 text-xs outline-none"
                />
                <button
                  type="submit"
                  disabled={busy}
                  className="rounded-lg bg-blue-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-50"
                >
                  Add line
                </button>
              </form>
            )}
          </div>

          <div className="mt-4 border-t border-slate-100 pt-3">
            <div className="mb-1.5 text-[11px] font-semibold text-slate-600">Payslips</div>
            {payslips.length === 0 ? (
              <p className="text-xs text-slate-500">
                No finalized payslips yet. Generate and finalize monthly payroll from the Payroll tab on the Staff page.
              </p>
            ) : (
              <div className="space-y-1">
                {payslips.map((p) => (
                  <button
                    key={`${p.runId}-${p.month}`}
                    type="button"
                    onClick={() => setMonth(p.month)}
                    className={`flex w-full items-center gap-2 rounded-lg border px-2.5 py-1.5 text-left text-xs transition hover:bg-slate-50 ${
                      p.month === month ? "border-blue-300 bg-blue-50/60" : "border-slate-200"
                    }`}
                  >
                    <span className="font-medium text-slate-800">{monthLabel(p.month)}</span>
                    <span className="ml-auto font-bold text-slate-900">{moneyFor(p.netPay, p.currency)} {currencyOf(p.currency)}</span>
                    <span
                      className={`inline-block rounded px-1.5 py-0.5 text-[10px] font-bold uppercase ${
                        p.status === "paid" ? "bg-emerald-50 text-emerald-700" : "bg-blue-50 text-blue-700"
                      }`}
                    >
                      {p.status}
                    </span>
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* RIGHT: Payslip preview */}
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-1.5">
              <Eye className="h-4 w-4 text-blue-600" />
              <h3 className="text-sm font-bold text-slate-900">Payslip Preview</h3>
              <span className={`inline-block rounded-full border px-2 py-0.5 text-[10px] font-bold uppercase ${statusTone}`}>
                {statusLabel}
              </span>
            </div>
            <Link href="/admin/staff?tab=payroll" className="text-xs font-semibold text-blue-600 hover:underline">
              All payroll →
            </Link>
          </div>

          <div className="overflow-hidden rounded-xl border border-slate-200">
            <div className="grid grid-cols-3 items-start gap-2 bg-slate-100 px-4 py-3">
              <div className="text-[11px] text-slate-600">
                <div className="text-xs font-bold text-slate-900">Jami Core</div>
                <div>Employer</div>
              </div>
              <div className="justify-self-center text-center">
                <img src="/logo.png" alt="JamiCore" className="mx-auto h-9 w-auto" />
                <div className="mt-0.5 text-[10px] italic text-slate-500">Our Core, Supporting Your Success</div>
              </div>
              <div className="text-right text-[11px] text-slate-600">
                <div className="text-xs font-bold text-slate-900">{detail?.name ?? "Staff member"}</div>
                <div>{term?.country || "—"}</div>
                <div className="break-all text-blue-600">{detail?.email ?? ""}</div>
              </div>
            </div>

            <div className="px-4 py-3">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-lg text-slate-900">Payslip</span>
                <span className="font-mono text-sm font-bold text-orange-500">
                  {payYear} / {payMonth}
                </span>
                <span className={`inline-block rounded-full border px-2 py-0.5 text-[10px] font-bold uppercase ${statusTone}`}>
                  {statusLabel}
                </span>
              </div>

              <div className="mt-3 grid grid-cols-2 gap-2 rounded-lg bg-slate-50 p-3 text-[11px] sm:grid-cols-3">
                <div>
                  <div className="font-semibold text-slate-500">Employee</div>
                  <div className="font-medium text-slate-800">{detail?.name ?? "—"}</div>
                </div>
                <div>
                  <div className="font-semibold text-slate-500">Month</div>
                  <div className="font-medium text-slate-800">{monthLabel(month)}</div>
                </div>
                <div>
                  <div className="font-semibold text-slate-500">Currency</div>
                  <div className="font-medium text-slate-800">{currency}</div>
                </div>
                <div>
                  <div className="font-semibold text-slate-500">Joining date</div>
                  <div className="font-medium text-slate-800">{term?.joiningDate || "—"}</div>
                </div>
                <div>
                  <div className="font-semibold text-slate-500">Employment type</div>
                  <div className="font-medium text-slate-800">
                    {EMPLOYMENT_TYPE_LABELS[term?.employmentType ?? ""] ?? term?.employmentType ?? "—"}
                  </div>
                </div>
                <div>
                  <div className="font-semibold text-slate-500">{slip?.paidAt ? "Paid at" : "Status"}</div>
                  <div className="font-medium text-slate-800">
                    {slip?.paidAt ? new Date(slip.paidAt).toLocaleDateString() : statusLabel}
                  </div>
                </div>
              </div>

              {amounts ? (
                <div className="mt-3 overflow-x-auto">
                  <table className="w-full text-xs">
                    <thead>
                      <tr className="bg-slate-900 text-left text-[11px] font-semibold text-white">
                        <th className="rounded-l-lg px-3 py-2">Description</th>
                        <th className="px-2 py-2 text-right">Hours</th>
                        <th className="px-2 py-2 text-right">Rate</th>
                        <th className="rounded-r-lg px-3 py-2 text-right">Amount</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      <tr>
                        <td className="px-3 py-2">
                          <div className="font-medium text-slate-800">Base salary</div>
                          <div className="text-[11px] text-slate-400">{monthLabel(month)} salary</div>
                        </td>
                        <td className="px-2 py-2 text-right text-slate-600">{hoursLabel(amounts.expectedHours)}</td>
                        <td className="px-2 py-2 text-right whitespace-nowrap text-slate-600">{money(amounts.hourlyRate)}</td>
                        <td className="px-3 py-2 text-right font-semibold text-slate-800">{money(amounts.baseSalary)}</td>
                      </tr>
                      <tr>
                        <td className="px-3 py-2">
                          <div className="font-medium text-slate-800">Unpaid deduction</div>
                          <div className="text-[11px] text-slate-400">Unpaid leave / absent scheduled days</div>
                        </td>
                        <td className="px-2 py-2 text-right text-slate-600">{hoursLabel(amounts.unpaidHours)}</td>
                        <td className="px-2 py-2 text-right whitespace-nowrap text-slate-600">{money(amounts.hourlyRate)}</td>
                        <td className="px-3 py-2 text-right font-semibold text-red-700">−{money(amounts.deduction)}</td>
                      </tr>
                      <tr>
                        <td className="px-3 py-2">
                          <div className="font-medium text-slate-800">Overtime pay</div>
                          <div className="text-[11px] text-slate-400">Worked beyond expected hours</div>
                        </td>
                        <td className="px-2 py-2 text-right text-slate-600">{hoursLabel(amounts.overtimeHours)}</td>
                        <td className="px-2 py-2 text-right whitespace-nowrap text-slate-600">{money(otRate)}</td>
                        <td className="px-3 py-2 text-right font-semibold text-blue-700">+{money(amounts.overtimeAmount)}</td>
                      </tr>
                      {displayLines.map((line, idx) => (
                        <tr key={line.id ?? `preview-${idx}`}>
                          <td className="px-3 py-2">
                            <div className="font-medium text-slate-800">{line.description}</div>
                            <div className="text-[11px] text-slate-400">
                              {line.kind === "earning" ? "Extra earning" : "Extra deduction"}
                            </div>
                          </td>
                          <td className="px-2 py-2 text-right text-slate-400">—</td>
                          <td className="px-2 py-2 text-right text-slate-400">—</td>
                          <td className="px-3 py-2 text-right font-semibold">
                            <span className={line.kind === "earning" ? "text-blue-700" : "text-red-700"}>
                              {line.kind === "earning" ? "+" : "−"}
                              {money(line.amount)}
                            </span>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                    <tfoot>
                      <tr className="border-t-2 border-slate-200">
                        <td className="px-3 py-2.5 font-bold text-slate-900" colSpan={3}>
                          Net pay
                        </td>
                        <td className="px-3 py-2.5 text-right text-sm font-bold text-emerald-700">{money(amounts.netPay)}</td>
                      </tr>
                    </tfoot>
                  </table>
                </div>
              ) : (
                <p className="py-4 text-center text-xs text-slate-500">No payslip data for {monthLabel(month)} yet.</p>
              )}

              <p className="mt-3 border-t border-slate-100 pt-2 text-[11px] text-slate-400">
                {slip
                  ? `Frozen from finalized payroll · ${monthLabel(month)}${slip.paidAt ? ` · Paid ${new Date(slip.paidAt).toLocaleDateString()}` : ""}`
                  : "Preview from tracked time and adjustments — finalized payslip will freeze these amounts."}
              </p>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
