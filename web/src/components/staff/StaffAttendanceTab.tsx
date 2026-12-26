"use client";

import { Fragment, useCallback, useEffect, useState } from "react";
import { WEEKDAYS, currencyOf, currentMonthStr, generateRotationDates, hoursLabel, moneyFor } from "@/components/staff/format";

type Adjustment = { kind: string; hours: number; note: string | null };

type AttendanceDay = {
  date: string;
  weekday: number;
  off: boolean;
  holiday: boolean;
  leaveType: string | null;
  leavePaid: boolean;
  firstIn: string | null;
  lastOut: string | null;
  trackedHours: number;
  hours: number;
  adjustment: Adjustment | null;
  status: "off" | "holiday" | "leave" | "present" | "partial" | "absent" | "upcoming";
};

type AttendanceSummary = {
  expectedDays: number;
  expectedHours: number;
  workedHours: number;
  paidLeaveHours: number;
  unpaidHours: number;
  overtimeHours: number;
  hourlyRate: number;
  deduction: number;
  overtimeAmount: number;
  baseSalary: number;
  netPay: number;
  currency: string;
  term: { dailyHours: number; offDaysPerWeek: number; overtimeMultiplier: number; currency?: string } | null;
};

type OffDayRow = { id: string; staffId: string | null; offDate: string; kind: string; note: string | null };

type AttendanceResponse = {
  success: boolean;
  month: string;
  days: AttendanceDay[];
  summary: AttendanceSummary;
  offDays: OffDayRow[];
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

export default function StaffAttendanceTab({ staffId }: { staffId: string }) {
  const [month, setMonth] = useState(currentMonthStr());
  const [data, setData] = useState<AttendanceResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [rotationStart, setRotationStart] = useState("1");
  const [rotationPerWeek, setRotationPerWeek] = useState("1");
  const [newOffDate, setNewOffDate] = useState("");
  const [holidayDate, setHolidayDate] = useState("");
  const [editingDate, setEditingDate] = useState<string | null>(null);
  const [editKind, setEditKind] = useState("present");
  const [editHours, setEditHours] = useState("");
  const [editNote, setEditNote] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(`/api/staff/${staffId}/attendance?month=${month}`);
      const json = (await res.json()) as AttendanceResponse;
      if (!res.ok) throw new Error(json.error || "Failed to load attendance");
      setData(json);
      if (json.summary.term) setRotationPerWeek(String(json.summary.term.offDaysPerWeek || 1));
    } catch (err: any) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, [staffId, month]);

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

  async function handleGenerateRotation() {
    const dates = generateRotationDates(month, Number(rotationStart), Number(rotationPerWeek));
    if (dates.length === 0) {
      setError("No off days could be generated for this month.");
      return;
    }
    await run(
      () =>
        fetch(`/api/staff/${staffId}/off-days`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ dates, kind: "off", note: "Rotational off" }),
        }),
      `Rotation saved (${dates.length} off day(s)).`
    );
  }

  function startAdjust(day: AttendanceDay) {
    setEditingDate(day.date);
    setEditKind(day.adjustment?.kind ?? "present");
    setEditHours(day.adjustment?.kind === "manual_hours" ? String(day.adjustment.hours) : String(day.trackedHours || 0));
    setEditNote(day.adjustment?.note ?? "");
    setError(null);
    setSuccess(null);
  }

  async function handleSaveAdjust(date: string) {
    await run(
      () =>
        fetch(`/api/staff/${staffId}/attendance/adjust`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            date,
            kind: editKind,
            hours: editKind === "manual_hours" ? Number(editHours || 0) : undefined,
            note: editNote.trim() || null,
          }),
        }),
      "Attendance adjusted."
    );
    setEditingDate(null);
  }

  async function handleClearAdjust(date: string) {
    await run(
      () => fetch(`/api/staff/${staffId}/attendance/adjust?date=${date}&month=${month}`, { method: "DELETE" }),
      "Adjustment cleared."
    );
    setEditingDate(null);
  }

  async function handleDeleteOffDay(row: OffDayRow) {
    const url =
      row.staffId === null
        ? `/api/payroll/holidays?id=${row.id}`
        : `/api/staff/${staffId}/off-days?id=${row.id}`;
    await run(() => fetch(url, { method: "DELETE" }), "Day removed.");
  }

  const summary = data?.summary;
  const summaryCards = summary
    ? [
        { label: "Expected days", value: String(summary.expectedDays), tone: "text-slate-900" },
        { label: "Expected hours", value: `${hoursLabel(summary.expectedHours)} h`, tone: "text-slate-900" },
        { label: "Worked hours", value: `${hoursLabel(summary.workedHours)} h`, tone: "text-emerald-700" },
        { label: "Paid leave", value: `${hoursLabel(summary.paidLeaveHours)} h`, tone: "text-sky-700" },
        { label: "Unpaid hours", value: `${hoursLabel(summary.unpaidHours)} h`, tone: "text-amber-600" },
        { label: "Overtime", value: `${hoursLabel(summary.overtimeHours)} h`, tone: "text-blue-700" },
        { label: "Deduction", value: `${moneyFor(summary.deduction, summary.currency)} ${currencyOf(summary.currency)}`, tone: "text-red-700" },
        { label: "Net pay (preview)", value: `${moneyFor(summary.netPay, summary.currency)} ${currencyOf(summary.currency)}`, tone: "text-slate-900" },
      ]
    : [];

  const staffOff = (data?.offDays ?? []).filter((r) => r.staffId !== null);
  const holidays = (data?.offDays ?? []).filter((r) => r.staffId === null);

  return (
    <div className="space-y-5">
      {error && <div className="rounded-lg border border-red-200 bg-red-50 p-3 text-xs text-red-700">{error}</div>}
      {success && <div className="rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-xs text-emerald-800">{success}</div>}

      <div className="flex flex-wrap items-end gap-3 rounded-xl border border-slate-200 bg-white p-3">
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
            ? `${summary.term.dailyHours} h/day · OT × ${summary.term.overtimeMultiplier} · hourly ${moneyFor(summary.hourlyRate, summary.currency)} ${currencyOf(summary.currency)}`
            : "No salary terms for this month — hours are tracked, pay is 0."}
        </div>
        <div className="ml-auto text-[11px] text-slate-500">
          Presence = tracked app visible time + manual adjustments.
        </div>
      </div>

      {summaryCards.length > 0 && (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-8">
          {summaryCards.map((card) => (
            <div key={card.label} className="rounded-xl border border-slate-200 bg-white p-3 shadow-sm">
              <div className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">{card.label}</div>
              <div className={`mt-1 text-base font-bold ${card.tone}`}>{card.value}</div>
            </div>
          ))}
        </div>
      )}

      <div className="rounded-xl border border-slate-200 bg-white p-4">
        <h3 className="text-sm font-bold text-slate-900">Rotational off days</h3>
        <p className="mb-3 text-[11px] text-slate-500">
          Generate one rotating off day per week (shifts forward each week), or add individual dates.
        </p>
        <div className="flex flex-wrap items-end gap-2">
          <div>
            <label className="mb-1 block text-[11px] font-semibold text-slate-700">First off weekday</label>
            <select
              value={rotationStart}
              onChange={(e) => setRotationStart(e.target.value)}
              className="rounded-lg border border-slate-300 bg-white px-2 py-1.5 text-xs outline-none"
            >
              {WEEKDAYS.slice(1).map((label, i) => (
                <option key={label} value={String(i + 1)}>
                  {label}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="mb-1 block text-[11px] font-semibold text-slate-700">Off days / week</label>
            <input
              type="number"
              min="1"
              max="7"
              value={rotationPerWeek}
              onChange={(e) => setRotationPerWeek(e.target.value)}
              className="w-20 rounded-lg border border-slate-300 px-2 py-1.5 text-xs outline-none"
            />
          </div>
          <button
            type="button"
            onClick={handleGenerateRotation}
            disabled={busy}
            className="rounded-lg bg-blue-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-50"
          >
            Generate rotation
          </button>
          <div className="ml-auto flex flex-wrap items-end gap-2">
            <div>
              <label className="mb-1 block text-[11px] font-semibold text-slate-700">Add off date</label>
              <input
                type="date"
                value={newOffDate}
                onChange={(e) => setNewOffDate(e.target.value)}
                className="rounded-lg border border-slate-300 px-2 py-1.5 text-xs outline-none"
              />
            </div>
            <button
              type="button"
              disabled={busy || !newOffDate}
              onClick={() =>
                run(
                  () =>
                    fetch(`/api/staff/${staffId}/off-days`, {
                      method: "POST",
                      headers: { "Content-Type": "application/json" },
                      body: JSON.stringify({ dates: [newOffDate], kind: "off" }),
                    }),
                  "Off day added."
                ).then(() => setNewOffDate(""))
              }
              className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
            >
              Add off
            </button>
          </div>
        </div>

        <div className="mt-4 grid grid-cols-1 gap-4 lg:grid-cols-2">
          <div>
            <div className="mb-1 text-[11px] font-semibold text-slate-600">Staff off days · {month}</div>
            {staffOff.length === 0 ? (
              <p className="text-xs text-slate-400">No off days set for this month.</p>
            ) : (
              <div className="flex flex-wrap gap-1.5">
                {staffOff.map((row) => (
                  <span
                    key={row.id}
                    className="inline-flex items-center gap-1 rounded-full border border-slate-200 bg-slate-50 px-2 py-0.5 text-[11px] text-slate-700"
                  >
                    {row.offDate}
                    <button
                      type="button"
                      onClick={() => handleDeleteOffDay(row)}
                      disabled={busy}
                      className="text-slate-400 hover:text-red-600"
                      title="Remove off day"
                    >
                      ×
                    </button>
                  </span>
                ))}
              </div>
            )}
          </div>
          <div>
            <div className="mb-1 flex items-center gap-2 text-[11px] font-semibold text-slate-600">
              Company holidays · {month}
              <span className="ml-auto flex items-center gap-1">
                <input
                  type="date"
                  value={holidayDate}
                  onChange={(e) => setHolidayDate(e.target.value)}
                  className="rounded-lg border border-slate-300 px-1.5 py-1 text-[11px] outline-none"
                />
                <button
                  type="button"
                  disabled={busy || !holidayDate}
                  onClick={() =>
                    run(
                      () =>
                        fetch("/api/payroll/holidays", {
                          method: "POST",
                          headers: { "Content-Type": "application/json" },
                          body: JSON.stringify({ dates: [holidayDate] }),
                        }),
                      "Holiday added."
                    ).then(() => setHolidayDate(""))
                  }
                  className="rounded border border-slate-300 px-2 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
                >
                  Add holiday
                </button>
              </span>
            </div>
            {holidays.length === 0 ? (
              <p className="text-xs text-slate-400">No company holidays for this month.</p>
            ) : (
              <div className="flex flex-wrap gap-1.5">
                {holidays.map((row) => (
                  <span
                    key={row.id}
                    className="inline-flex items-center gap-1 rounded-full border border-purple-200 bg-purple-50 px-2 py-0.5 text-[11px] text-purple-700"
                  >
                    {row.offDate}
                    <button
                      type="button"
                      onClick={() => handleDeleteOffDay(row)}
                      disabled={busy}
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
        </div>
      </div>

      <div className="rounded-xl border border-slate-200 bg-white p-4">
        <div className="mb-2 flex items-center justify-between">
          <h3 className="text-sm font-bold text-slate-900">Daily attendance · {month}</h3>
          {loading && <span className="text-[11px] text-slate-400">Loading…</span>}
        </div>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[900px] text-xs">
            <thead className="text-[10px] uppercase tracking-wide text-slate-500">
              <tr>
                <th className="py-1 text-left">Date</th>
                <th className="py-1 text-left">Day</th>
                <th className="py-1 text-left">Status</th>
                <th className="py-1 text-right">First in</th>
                <th className="py-1 text-right">Last out</th>
                <th className="py-1 text-right">Tracked h</th>
                <th className="py-1 text-right">Hours</th>
                <th className="py-1 text-left pl-3">Adjustment</th>
                <th className="py-1 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {data?.days.map((day) => (
                <Fragment key={day.date}>
                  <tr className={day.off || day.holiday ? "bg-slate-50/60" : undefined}>
                    <td className="py-1.5 font-medium text-slate-800">{day.date}</td>
                    <td className="py-1.5 text-slate-500">{WEEKDAYS[day.weekday]}</td>
                    <td className="py-1.5">
                      <span
                        className={`inline-block rounded px-1.5 py-0.5 text-[10px] font-bold uppercase ${STATUS_TONE[day.status]}`}
                      >
                        {STATUS_LABEL[day.status]}
                        {day.status === "leave" && day.leaveType ? ` · ${day.leaveType}` : ""}
                      </span>
                    </td>
                    <td className="py-1.5 text-right text-slate-600">{timeLabel(day.firstIn)}</td>
                    <td className="py-1.5 text-right text-slate-600">{timeLabel(day.lastOut)}</td>
                    <td className="py-1.5 text-right text-slate-500">{hoursLabel(day.trackedHours)}</td>
                    <td className="py-1.5 text-right font-semibold text-slate-800">{hoursLabel(day.hours)}</td>
                    <td className="py-1.5 pl-3 text-[11px] text-slate-500">
                      {day.adjustment
                        ? `${day.adjustment.kind.replace("_", " ")}${
                            day.adjustment.kind === "manual_hours" ? ` (${hoursLabel(day.adjustment.hours)} h)` : ""
                          }${day.adjustment.note ? ` · ${day.adjustment.note}` : ""}`
                        : "—"}
                    </td>
                    <td className="py-1.5 text-right">
                      <button
                        type="button"
                        onClick={() => (editingDate === day.date ? setEditingDate(null) : startAdjust(day))}
                        className="rounded border border-slate-200 px-2 py-0.5 text-[11px] font-semibold text-slate-700 hover:bg-slate-100"
                      >
                        {editingDate === day.date ? "Close" : "Adjust"}
                      </button>
                    </td>
                  </tr>
                  {editingDate === day.date && (
                    <tr className="bg-slate-50">
                      <td colSpan={9} className="px-2 py-2">
                        <div className="flex flex-wrap items-end gap-2">
                          <div>
                            <label className="mb-1 block text-[10px] font-semibold text-slate-600">Type</label>
                            <select
                              value={editKind}
                              onChange={(e) => setEditKind(e.target.value)}
                              className="rounded-lg border border-slate-300 bg-white px-2 py-1.5 text-xs outline-none"
                            >
                              <option value="present">Present (full day)</option>
                              <option value="half_day">Half day</option>
                              <option value="absent">Absent</option>
                              <option value="manual_hours">Manual hours</option>
                            </select>
                          </div>
                          {editKind === "manual_hours" && (
                            <div>
                              <label className="mb-1 block text-[10px] font-semibold text-slate-600">Hours</label>
                              <input
                                type="number"
                                step="0.25"
                                min="0"
                                max="24"
                                value={editHours}
                                onChange={(e) => setEditHours(e.target.value)}
                                className="w-24 rounded-lg border border-slate-300 px-2 py-1.5 text-xs outline-none"
                              />
                            </div>
                          )}
                          <div className="min-w-[200px] flex-1">
                            <label className="mb-1 block text-[10px] font-semibold text-slate-600">Note</label>
                            <input
                              value={editNote}
                              onChange={(e) => setEditNote(e.target.value)}
                              placeholder="e.g. worked from office, app not open"
                              className="w-full rounded-lg border border-slate-300 px-2 py-1.5 text-xs outline-none"
                            />
                          </div>
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => handleSaveAdjust(day.date)}
                            className="rounded-lg bg-blue-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-50"
                          >
                            Save
                          </button>
                          {day.adjustment && (
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => handleClearAdjust(day.date)}
                              className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
                            >
                              Clear adjustment
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  )}
                </Fragment>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
