"use client";

import { useCallback, useEffect, useState } from "react";
import { hoursLabel, todayStr } from "@/components/staff/format";

type LeaveRequest = {
  id: string;
  leaveType: string;
  startDate: string;
  endDate: string;
  days: number;
  reason: string | null;
  status: string;
  reviewedAt: string | null;
  createdAt: string;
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

type LeaveResponse = {
  success: boolean;
  year: number;
  requests: LeaveRequest[];
  balance: LeaveBalance;
  error?: string;
};

const LEAVE_TYPES = [
  { value: "annual", label: "Annual" },
  { value: "sick", label: "Sick" },
  { value: "unpaid", label: "Unpaid" },
  { value: "other", label: "Other (paid)" },
];

const STATUS_TONE: Record<string, string> = {
  pending: "bg-amber-50 text-amber-700",
  approved: "bg-emerald-50 text-emerald-700",
  rejected: "bg-red-50 text-red-700",
  cancelled: "bg-slate-100 text-slate-500",
};

export default function StaffLeaveTab({ staffId }: { staffId: string }) {
  const [year, setYear] = useState(new Date().getFullYear());
  const [data, setData] = useState<LeaveResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [annualDays, setAnnualDays] = useState("0");
  const [sickDays, setSickDays] = useState("0");
  const [leaveType, setLeaveType] = useState("annual");
  const [startDate, setStartDate] = useState(todayStr());
  const [endDate, setEndDate] = useState(todayStr());
  const [reason, setReason] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(`/api/staff/${staffId}/leave?year=${year}`);
      const json = (await res.json()) as LeaveResponse;
      if (!res.ok) throw new Error(json.error || "Failed to load leave data");
      setData(json);
      setAnnualDays(String(json.balance.annualEntitlement));
      setSickDays(String(json.balance.sickEntitlement));
    } catch (err: any) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, [staffId, year]);

  useEffect(() => {
    load();
  }, [load]);

  async function run(action: () => Promise<Response>, okMessage: string) {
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

  async function handleSaveEntitlement(e: React.FormEvent) {
    e.preventDefault();
    await run(
      () =>
        fetch(`/api/staff/${staffId}/leave-entitlement`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ year, annualDays: Number(annualDays || 0), sickDays: Number(sickDays || 0) }),
        }),
      "Leave entitlement saved."
    );
  }

  async function handleAddLeave(e: React.FormEvent) {
    e.preventDefault();
    await run(
      () =>
        fetch(`/api/staff/${staffId}/leave`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ leaveType, startDate, endDate, reason: reason.trim() || null }),
        }),
      "Leave request added."
    );
    setReason("");
  }

  async function handleReview(id: string, status: "approved" | "rejected") {
    await run(
      () =>
        fetch(`/api/staff/leave/${id}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ status }),
        }),
      status === "approved" ? "Leave approved." : "Leave rejected."
    );
  }

  const balance = data?.balance;
  const annualRemaining = balance ? Math.max(0, balance.annualEntitlement - balance.annualUsed - balance.annualPending) : 0;
  const sickRemaining = balance ? Math.max(0, balance.sickEntitlement - balance.sickUsed - balance.sickPending) : 0;

  return (
    <div className="space-y-5">
      {error && <div className="rounded-lg border border-red-200 bg-red-50 p-3 text-xs text-red-700">{error}</div>}
      {success && <div className="rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-xs text-emerald-800">{success}</div>}

      <div className="flex flex-wrap items-end gap-3 rounded-xl border border-slate-200 bg-white p-3">
        <div>
          <label className="mb-1 block text-[11px] font-semibold text-slate-700">Year</label>
          <input
            type="number"
            value={year}
            onChange={(e) => setYear(Number(e.target.value) || new Date().getFullYear())}
            className="w-24 rounded-lg border border-slate-300 px-2 py-1.5 text-xs outline-none"
          />
        </div>
        {balance && (
          <div className="grid flex-1 grid-cols-2 gap-2 text-[11px] sm:grid-cols-4">
            <div className="rounded-lg border border-slate-200 bg-slate-50 px-2 py-1.5">
              <div className="text-slate-500">Annual left</div>
              <div className="font-bold text-slate-900">
                {hoursLabel(annualRemaining)} / {hoursLabel(balance.annualEntitlement)} d
              </div>
            </div>
            <div className="rounded-lg border border-slate-200 bg-slate-50 px-2 py-1.5">
              <div className="text-slate-500">Annual used / pending</div>
              <div className="font-bold text-slate-900">
                {hoursLabel(balance.annualUsed)} / {hoursLabel(balance.annualPending)} d
              </div>
            </div>
            <div className="rounded-lg border border-slate-200 bg-slate-50 px-2 py-1.5">
              <div className="text-slate-500">Sick left</div>
              <div className="font-bold text-slate-900">
                {hoursLabel(sickRemaining)} / {hoursLabel(balance.sickEntitlement)} d
              </div>
            </div>
            <div className="rounded-lg border border-slate-200 bg-slate-50 px-2 py-1.5">
              <div className="text-slate-500">Unpaid used</div>
              <div className="font-bold text-slate-900">{hoursLabel(balance.unpaidUsed)} d</div>
            </div>
          </div>
        )}
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <form onSubmit={handleSaveEntitlement} className="rounded-xl border border-slate-200 bg-white p-4">
          <h3 className="mb-2 text-sm font-bold text-slate-900">Leave entitlement · {year}</h3>
          <div className="flex flex-wrap items-end gap-2">
            <div>
              <label className="mb-1 block text-[11px] font-semibold text-slate-700">Annual days</label>
              <input
                type="number"
                step="0.5"
                min="0"
                value={annualDays}
                onChange={(e) => setAnnualDays(e.target.value)}
                className="w-24 rounded-lg border border-slate-300 px-2 py-1.5 text-xs outline-none"
              />
            </div>
            <div>
              <label className="mb-1 block text-[11px] font-semibold text-slate-700">Sick days</label>
              <input
                type="number"
                step="0.5"
                min="0"
                value={sickDays}
                onChange={(e) => setSickDays(e.target.value)}
                className="w-24 rounded-lg border border-slate-300 px-2 py-1.5 text-xs outline-none"
              />
            </div>
            <button
              type="submit"
              disabled={busy}
              className="rounded-lg bg-blue-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-50"
            >
              Save entitlement
            </button>
          </div>
        </form>

        <form onSubmit={handleAddLeave} className="rounded-xl border border-slate-200 bg-white p-4">
          <h3 className="mb-2 text-sm font-bold text-slate-900">Add leave (admin)</h3>
          <div className="flex flex-wrap items-end gap-2">
            <div>
              <label className="mb-1 block text-[11px] font-semibold text-slate-700">Type</label>
              <select
                value={leaveType}
                onChange={(e) => setLeaveType(e.target.value)}
                className="rounded-lg border border-slate-300 bg-white px-2 py-1.5 text-xs outline-none"
              >
                {LEAVE_TYPES.map((t) => (
                  <option key={t.value} value={t.value}>
                    {t.label}
                  </option>
                ))}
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
              Add
            </button>
          </div>
        </form>
      </div>

      <div className="rounded-xl border border-slate-200 bg-white p-4">
        <h3 className="mb-3 text-sm font-bold text-slate-900">Leave requests · {year}</h3>
        {loading && !data ? (
          <p className="text-xs text-slate-500">Loading leave…</p>
        ) : !data || data.requests.length === 0 ? (
          <p className="text-xs text-slate-500">No leave requests for {year}.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[720px] text-xs">
              <thead className="text-[10px] uppercase tracking-wide text-slate-500">
                <tr>
                  <th className="py-1 text-left">Type</th>
                  <th className="py-1 text-left">From</th>
                  <th className="py-1 text-left">To</th>
                  <th className="py-1 text-right">Days</th>
                  <th className="py-1 text-left">Reason</th>
                  <th className="py-1 text-left pl-3">Status</th>
                  <th className="py-1 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {data.requests.map((r) => (
                  <tr key={r.id}>
                    <td className="py-1.5 capitalize font-medium text-slate-800">{r.leaveType}</td>
                    <td className="py-1.5">{r.startDate}</td>
                    <td className="py-1.5">{r.endDate}</td>
                    <td className="py-1.5 text-right">{hoursLabel(r.days)}</td>
                    <td className="py-1.5 text-slate-500">{r.reason || "—"}</td>
                    <td className="py-1.5 pl-3">
                      <span
                        className={`inline-block rounded px-1.5 py-0.5 text-[10px] font-bold uppercase ${STATUS_TONE[r.status] ?? "bg-slate-100 text-slate-600"}`}
                      >
                        {r.status}
                      </span>
                    </td>
                    <td className="py-1.5 text-right">
                      {r.status === "pending" ? (
                        <div className="inline-flex gap-1">
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => handleReview(r.id, "approved")}
                            className="rounded border border-emerald-300 bg-emerald-50 px-2 py-0.5 text-[11px] font-semibold text-emerald-700 hover:bg-emerald-100 disabled:opacity-50"
                          >
                            Approve
                          </button>
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => handleReview(r.id, "rejected")}
                            className="rounded border border-red-300 bg-red-50 px-2 py-0.5 text-[11px] font-semibold text-red-700 hover:bg-red-100 disabled:opacity-50"
                          >
                            Reject
                          </button>
                        </div>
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
  );
}
