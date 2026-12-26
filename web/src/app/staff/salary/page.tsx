"use client";

import { useCallback, useEffect, useState } from "react";
import { RefreshCw } from "lucide-react";
import AppShell from "@/components/AppShell";
import { WEEKDAYS, currencyOf, currentMonthStr, hoursLabel, moneyFor, todayStr } from "@/components/staff/format";

type AttendanceDay = {
  date: string;
  weekday: number;
  off: boolean;
  holiday: boolean;
  status: "off" | "holiday" | "leave" | "present" | "partial" | "absent" | "upcoming";
  leaveType: string | null;
  firstIn: string | null;
  lastOut: string | null;
  trackedHours: number;
  hours: number;
};

type Summary = {
  expectedDays: number;
  expectedHours: number;
  workedHours: number;
  paidLeaveHours: number;
  unpaidHours: number;
  overtimeHours: number;
  deduction: number;
  overtimeAmount: number;
  baseSalary: number;
  netPay: number;
  currency: string;
  term: { dailyHours: number; overtimeMultiplier: number; currency?: string } | null;
};

type LeaveRequest = {
  id: string;
  leaveType: string;
  startDate: string;
  endDate: string;
  days: number;
  reason: string | null;
  status: string;
};

type LeaveBalance = {
  year: number;
  annualEntitlement: number;
  annualUsed: number;
  annualPending: number;
  sickEntitlement: number;
  sickUsed: number;
  sickPending: number;
  unpaidUsed: number;
};

type Payslip = {
  runId: string;
  month: string;
  status: string;
  currency: string;
  baseSalary: number;
  netPay: number;
  deduction: number;
  overtimeAmount: number;
};

type MePayroll = {
  success: boolean;
  month: string;
  attendance: { days: AttendanceDay[]; summary: Summary };
  leave: { year: number; requests: LeaveRequest[]; balance: LeaveBalance };
  payslips: Payslip[];
  error?: string;
};

const STATUS_LABEL: Record<AttendanceDay["status"], string> = {
  off: "Off",
  holiday: "Holiday",
  leave: "Leave",
  present: "Present",
  partial: "Partial",
  absent: "Absent",
  upcoming: "Scheduled",
};

const STATUS_TONE: Record<AttendanceDay["status"], string> = {
  off: "bg-slate-100 text-slate-500",
  holiday: "bg-purple-50 text-purple-700",
  leave: "bg-sky-50 text-sky-700",
  present: "bg-emerald-50 text-emerald-700",
  partial: "bg-amber-50 text-amber-700",
  absent: "bg-red-50 text-red-700",
  upcoming: "bg-slate-50 text-slate-400",
};

function timeLabel(iso: string | null): string {
  if (!iso) return "—";
  return new Date(iso).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
}

export default function StaffSalaryPage() {
  const [month, setMonth] = useState(currentMonthStr());
  const [data, setData] = useState<MePayroll | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [leaveType, setLeaveType] = useState("annual");
  const [startDate, setStartDate] = useState(todayStr());
  const [endDate, setEndDate] = useState(todayStr());
  const [reason, setReason] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(`/api/me/payroll?month=${month}`);
      const json = (await res.json()) as MePayroll;
      if (!res.ok) throw new Error(json.error || "Failed to load salary details");
      setData(json);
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
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Request failed");
      setSuccess(json.message || okMessage);
      await load();
    } catch (err: any) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  async function handleApplyLeave(e: React.FormEvent) {
    e.preventDefault();
    await runAction(
      () =>
        fetch("/api/me/leave", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ leaveType, startDate, endDate, reason: reason.trim() || null }),
        }),
      "Leave request sent for approval."
    );
    setReason("");
  }

  async function handleCancelLeave(id: string) {
    await runAction(
      () =>
        fetch("/api/me/leave", {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ id }),
        }),
      "Leave request cancelled."
    );
  }

  const summary = data?.attendance.summary;
  const balance = data?.leave.balance;
  const annualLeft = balance ? Math.max(0, balance.annualEntitlement - balance.annualUsed - balance.annualPending) : 0;
  const sickLeft = balance ? Math.max(0, balance.sickEntitlement - balance.sickUsed - balance.sickPending) : 0;

  const cards = summary
    ? [
        {
          label: `Base salary (${currencyOf(summary.currency)})`,
          value: summary.term ? moneyFor(summary.baseSalary, summary.currency) : "Not set",
          tone: "text-slate-900",
        },
        { label: "Expected hours", value: `${hoursLabel(summary.expectedHours)} h`, tone: "text-slate-900" },
        { label: "Worked hours", value: `${hoursLabel(summary.workedHours)} h`, tone: "text-emerald-700" },
        { label: "Overtime", value: `${hoursLabel(summary.overtimeHours)} h`, tone: "text-blue-700" },
        { label: `Deduction (${currencyOf(summary.currency)})`, value: moneyFor(summary.deduction, summary.currency), tone: "text-red-700" },
        { label: `Estimated net pay (${currencyOf(summary.currency)})`, value: moneyFor(summary.netPay, summary.currency), tone: "text-slate-900" },
        { label: "Annual leave left", value: `${hoursLabel(annualLeft)} d`, tone: "text-sky-700" },
        { label: "Sick leave left", value: `${hoursLabel(sickLeft)} d`, tone: "text-sky-700" },
      ]
    : [];

  return (
    <AppShell
      role="staff"
      title="Salary"
      subtitle="Your attendance, leave, and payslips."
      actions={
        <button onClick={load} className="dc-btn" type="button" title="Reload salary details">
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
          <span className="ml-1 hidden sm:inline">Refresh</span>
        </button>
      }
    >
      <div className="mb-5 flex flex-wrap items-end gap-3 rounded-xl border border-slate-200 bg-white p-3">
        <div>
          <label className="mb-1 block text-[11px] font-semibold text-slate-700">Month</label>
          <input
            type="month"
            value={month}
            onChange={(e) => setMonth(e.target.value)}
            className="rounded-lg border border-slate-300 px-2 py-1.5 text-xs outline-none"
          />
        </div>
        <div className="text-[11px] text-slate-500">
          {summary?.term
            ? `${summary.term.dailyHours} h/day · OT × ${summary.term.overtimeMultiplier}`
            : "Salary terms are not set yet — contact admin."}
        </div>
      </div>

      {error && <div className="mb-4 rounded-lg border border-red-200 bg-red-50 p-3 text-xs text-red-700">{error}</div>}
      {success && <div className="mb-4 rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-xs text-emerald-800">{success}</div>}

      {cards.length > 0 && (
        <div className="mb-6 grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-8">
          {cards.map((card) => (
            <div key={card.label} className="rounded-xl border border-slate-200 bg-white p-3 shadow-sm">
              <div className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">{card.label}</div>
              <div className={`mt-1 text-lg font-bold ${card.tone}`}>{card.value}</div>
            </div>
          ))}
        </div>
      )}

      <div className="mb-6 rounded-xl border border-slate-200 bg-white p-4">
        <h2 className="mb-2 text-sm font-bold text-slate-900">Attendance · {month}</h2>
        {loading && !data ? (
          <p className="text-xs text-slate-500">Loading attendance…</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[720px] text-xs">
              <thead className="text-[10px] uppercase tracking-wide text-slate-500">
                <tr>
                  <th className="py-1 text-left">Date</th>
                  <th className="py-1 text-left">Day</th>
                  <th className="py-1 text-left">Status</th>
                  <th className="py-1 text-right">First in</th>
                  <th className="py-1 text-right">Last out</th>
                  <th className="py-1 text-right">Tracked h</th>
                  <th className="py-1 text-right">Hours</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {data?.attendance.days.map((day) => (
                  <tr key={day.date} className={day.off || day.holiday ? "bg-slate-50/60" : undefined}>
                    <td className="py-1.5 font-medium text-slate-800">{day.date}</td>
                    <td className="py-1.5 text-slate-500">{WEEKDAYS[day.weekday]}</td>
                    <td className="py-1.5">
                      <span className={`inline-block rounded px-1.5 py-0.5 text-[10px] font-bold uppercase ${STATUS_TONE[day.status]}`}>
                        {STATUS_LABEL[day.status]}
                        {day.status === "leave" && day.leaveType ? ` · ${day.leaveType}` : ""}
                      </span>
                    </td>
                    <td className="py-1.5 text-right text-slate-600">{timeLabel(day.firstIn)}</td>
                    <td className="py-1.5 text-right text-slate-600">{timeLabel(day.lastOut)}</td>
                    <td className="py-1.5 text-right text-slate-500">{hoursLabel(day.trackedHours)}</td>
                    <td className="py-1.5 text-right font-semibold text-slate-800">{hoursLabel(day.hours)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <p className="mt-2 text-[11px] text-slate-400">
          Based on tracked app time + any manual adjustments made by admin.
        </p>
      </div>

      <div className="mb-6 grid grid-cols-1 gap-4 lg:grid-cols-2">
        <form onSubmit={handleApplyLeave} className="rounded-xl border border-slate-200 bg-white p-4">
          <h2 className="mb-2 text-sm font-bold text-slate-900">Apply for leave</h2>
          <div className="flex flex-wrap items-end gap-2">
            <div>
              <label className="mb-1 block text-[11px] font-semibold text-slate-700">Type</label>
              <select
                value={leaveType}
                onChange={(e) => setLeaveType(e.target.value)}
                className="rounded-lg border border-slate-300 bg-white px-2 py-1.5 text-xs outline-none"
              >
                <option value="annual">Annual</option>
                <option value="sick">Sick</option>
                <option value="unpaid">Unpaid</option>
                <option value="other">Other</option>
              </select>
            </div>
            <div>
              <label className="mb-1 block text-[11px] font-semibold text-slate-700">From</label>
              <input
                type="date"
                required
                value={startDate}
                onChange={(e) => setStartDate(e.target.value)}
                className="rounded-lg border border-slate-300 px-2 py-1.5 text-xs outline-none"
              />
            </div>
            <div>
              <label className="mb-1 block text-[11px] font-semibold text-slate-700">To</label>
              <input
                type="date"
                required
                value={endDate}
                onChange={(e) => setEndDate(e.target.value)}
                className="rounded-lg border border-slate-300 px-2 py-1.5 text-xs outline-none"
              />
            </div>
            <div className="min-w-[140px] flex-1">
              <label className="mb-1 block text-[11px] font-semibold text-slate-700">Reason</label>
              <input
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                placeholder="Optional"
                className="w-full rounded-lg border border-slate-300 px-2 py-1.5 text-xs outline-none"
              />
            </div>
            <button
              type="submit"
              disabled={busy}
              className="rounded-lg bg-blue-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-50"
            >
              Send request
            </button>
          </div>
        </form>

        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <h2 className="mb-2 text-sm font-bold text-slate-900">My leave requests</h2>
          {!data || data.leave.requests.length === 0 ? (
            <p className="text-xs text-slate-500">No leave requests yet.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead className="text-[10px] uppercase tracking-wide text-slate-500">
                  <tr>
                    <th className="py-1 text-left">Type</th>
                    <th className="py-1 text-left">From</th>
                    <th className="py-1 text-left">To</th>
                    <th className="py-1 text-right">Days</th>
                    <th className="py-1 text-left pl-3">Status</th>
                    <th className="py-1 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {data.leave.requests.map((r) => (
                    <tr key={r.id}>
                      <td className="py-1.5 capitalize font-medium text-slate-800">{r.leaveType}</td>
                      <td className="py-1.5">{r.startDate}</td>
                      <td className="py-1.5">{r.endDate}</td>
                      <td className="py-1.5 text-right">{hoursLabel(r.days)}</td>
                      <td className="py-1.5 pl-3">
                        <span className="inline-block rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-bold uppercase text-slate-600">
                          {r.status}
                        </span>
                      </td>
                      <td className="py-1.5 text-right">
                        {r.status === "pending" ? (
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => handleCancelLeave(r.id)}
                            className="rounded border border-slate-200 px-2 py-0.5 text-[11px] font-semibold text-slate-600 hover:bg-slate-100 disabled:opacity-50"
                          >
                            Cancel
                          </button>
                        ) : (
                          <span className="text-slate-400">—</span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>

      <div className="rounded-xl border border-slate-200 bg-white p-4">
        <h2 className="mb-2 text-sm font-bold text-slate-900">My payslips</h2>
        {!data || data.payslips.length === 0 ? (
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
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {data.payslips.map((p) => (
                  <tr key={`${p.runId}-${p.month}`}>
                    <td className="py-1.5 font-medium text-slate-800">{p.month}</td>
                    <td className="py-1.5 text-right whitespace-nowrap">{moneyFor(p.baseSalary, p.currency)} {currencyOf(p.currency)}</td>
                    <td className="py-1.5 text-right text-red-700 whitespace-nowrap">{moneyFor(p.deduction, p.currency)} {currencyOf(p.currency)}</td>
                    <td className="py-1.5 text-right text-blue-700 whitespace-nowrap">{moneyFor(p.overtimeAmount, p.currency)} {currencyOf(p.currency)}</td>
                    <td className="py-1.5 text-right font-bold text-slate-900 whitespace-nowrap">{moneyFor(p.netPay, p.currency)} {currencyOf(p.currency)}</td>
                    <td className="py-1.5 pl-3">
                      <span className="inline-block rounded bg-blue-50 px-1.5 py-0.5 text-[10px] font-bold uppercase text-blue-700">
                        {p.status}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </AppShell>
  );
}
