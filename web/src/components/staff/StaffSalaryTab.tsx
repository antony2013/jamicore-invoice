"use client";

import { useCallback, useEffect, useState } from "react";
import { KWD, kwd, todayStr } from "@/components/staff/format";

type SalaryTerm = {
  id: string;
  baseSalary: number;
  dailyHours: number;
  offDaysPerWeek: number;
  overtimeMultiplier: number;
  effectiveFrom: string;
  note: string | null;
  createdAt: string;
};

export default function StaffSalaryTab({ staffId }: { staffId: string }) {
  const [terms, setTerms] = useState<SalaryTerm[]>([]);
  const [current, setCurrent] = useState<SalaryTerm | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [baseSalary, setBaseSalary] = useState("");
  const [dailyHours, setDailyHours] = useState("9");
  const [offDaysPerWeek, setOffDaysPerWeek] = useState("1");
  const [overtimeMultiplier, setOvertimeMultiplier] = useState("1");
  const [effectiveFrom, setEffectiveFrom] = useState(todayStr());
  const [note, setNote] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch(`/api/staff/${staffId}/salary`);
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to load salary terms");
      const list: SalaryTerm[] = data.terms ?? [];
      setTerms(list);
      const cur: SalaryTerm | null = data.current ?? null;
      setCurrent(cur);
      if (cur) {
        setBaseSalary(String(cur.baseSalary));
        setDailyHours(String(cur.dailyHours));
        setOffDaysPerWeek(String(cur.offDaysPerWeek));
        setOvertimeMultiplier(String(cur.overtimeMultiplier));
        setNote(cur.note ?? "");
        setEffectiveFrom(cur.effectiveFrom >= todayStr() ? cur.effectiveFrom : todayStr());
      }
    } catch (err: any) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, [staffId]);

  useEffect(() => {
    load();
  }, [load]);

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setError(null);
    setSuccess(null);
    try {
      const res = await fetch(`/api/staff/${staffId}/salary`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          baseSalary: Number(baseSalary || 0),
          dailyHours: Number(dailyHours || 0),
          offDaysPerWeek: Number(offDaysPerWeek || 0),
          overtimeMultiplier: Number(overtimeMultiplier || 0),
          effectiveFrom,
          note: note.trim() || null,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to save salary terms");
      setSuccess(data.message || "Salary terms saved.");
      await load();
    } catch (err: any) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  }

  if (loading && !current && terms.length === 0) {
    return <p className="text-xs text-slate-500">Loading salary terms…</p>;
  }

  return (
    <div className="space-y-5">
      {error && <div className="rounded-lg border border-red-200 bg-red-50 p-3 text-xs text-red-700">{error}</div>}
      {success && <div className="rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-xs text-emerald-800">{success}</div>}

      {current ? (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
          {[
            { label: "Base salary", value: `${kwd(current.baseSalary)} ${KWD}`, tone: "text-slate-900" },
            { label: "Daily hours", value: `${current.dailyHours} h`, tone: "text-slate-900" },
            { label: "Off days / week", value: String(current.offDaysPerWeek), tone: "text-slate-900" },
            { label: "Overtime rate", value: `× ${current.overtimeMultiplier}`, tone: "text-slate-900" },
            { label: "Effective from", value: current.effectiveFrom, tone: "text-slate-900" },
          ].map((card) => (
            <div key={card.label} className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
              <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">{card.label}</div>
              <div className={`mt-1 text-lg font-bold ${card.tone}`}>{card.value}</div>
            </div>
          ))}
        </div>
      ) : (
        <div className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-amber-800">
          No salary terms set yet. Add the base salary and schedule below.
        </div>
      )}

      <form onSubmit={handleSave} className="rounded-xl border border-slate-200 bg-white p-4">
        <h3 className="mb-1 text-sm font-bold text-slate-900">Add / update salary terms</h3>
        <p className="mb-4 text-[11px] text-slate-500">
          Terms are effective-dated. Saving a new effective date keeps older terms for past months; saving the same date updates that term.
        </p>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
          <div>
            <label className="mb-1 block text-[11px] font-semibold text-slate-700">Base salary ({KWD}/month) *</label>
            <input
              type="number"
              step="0.001"
              min="0"
              required
              value={baseSalary}
              onChange={(e) => setBaseSalary(e.target.value)}
              className="w-full rounded-lg border border-slate-300 px-2 py-1.5 text-xs outline-none"
            />
          </div>
          <div>
            <label className="mb-1 block text-[11px] font-semibold text-slate-700">Daily working hours *</label>
            <input
              type="number"
              step="0.25"
              min="0.25"
              max="24"
              required
              value={dailyHours}
              onChange={(e) => setDailyHours(e.target.value)}
              className="w-full rounded-lg border border-slate-300 px-2 py-1.5 text-xs outline-none"
            />
          </div>
          <div>
            <label className="mb-1 block text-[11px] font-semibold text-slate-700">Off days per week (rotational) *</label>
            <input
              type="number"
              step="1"
              min="0"
              max="7"
              required
              value={offDaysPerWeek}
              onChange={(e) => setOffDaysPerWeek(e.target.value)}
              className="w-full rounded-lg border border-slate-300 px-2 py-1.5 text-xs outline-none"
            />
          </div>
          <div>
            <label className="mb-1 block text-[11px] font-semibold text-slate-700">Overtime multiplier *</label>
            <input
              type="number"
              step="0.05"
              min="0"
              max="10"
              required
              value={overtimeMultiplier}
              onChange={(e) => setOvertimeMultiplier(e.target.value)}
              className="w-full rounded-lg border border-slate-300 px-2 py-1.5 text-xs outline-none"
            />
          </div>
          <div>
            <label className="mb-1 block text-[11px] font-semibold text-slate-700">Effective from *</label>
            <input
              type="date"
              required
              value={effectiveFrom}
              onChange={(e) => setEffectiveFrom(e.target.value)}
              className="w-full rounded-lg border border-slate-300 px-2 py-1.5 text-xs outline-none"
            />
          </div>
          <div>
            <label className="mb-1 block text-[11px] font-semibold text-slate-700">Note</label>
            <input
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="e.g. annual revision"
              className="w-full rounded-lg border border-slate-300 px-2 py-1.5 text-xs outline-none"
            />
          </div>
        </div>
        <div className="mt-3">
          <button
            type="submit"
            disabled={saving}
            className="rounded-lg bg-blue-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-50"
          >
            {saving ? "Saving…" : "Save salary terms"}
          </button>
        </div>
      </form>

      <div className="rounded-xl border border-slate-200 bg-white p-4">
        <h3 className="mb-3 text-sm font-bold text-slate-900">Salary term history</h3>
        {terms.length === 0 ? (
          <p className="text-xs text-slate-500">No terms yet.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead className="text-[10px] uppercase tracking-wide text-slate-500">
                <tr>
                  <th className="py-1 text-left">Effective from</th>
                  <th className="py-1 text-right">Base ({KWD})</th>
                  <th className="py-1 text-right">Daily hours</th>
                  <th className="py-1 text-right">Off / week</th>
                  <th className="py-1 text-right">OT rate</th>
                  <th className="py-1 text-left pl-3">Note</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {terms.map((t) => (
                  <tr key={t.id}>
                    <td className="py-1.5 font-medium text-slate-800">{t.effectiveFrom}</td>
                    <td className="py-1.5 text-right">{kwd(t.baseSalary)}</td>
                    <td className="py-1.5 text-right">{t.dailyHours}</td>
                    <td className="py-1.5 text-right">{t.offDaysPerWeek}</td>
                    <td className="py-1.5 text-right">× {t.overtimeMultiplier}</td>
                    <td className="py-1.5 pl-3 text-slate-500">{t.note || "—"}</td>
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
