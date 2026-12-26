"use client";

import { useCallback, useEffect, useState } from "react";
import {
  COUNTRIES,
  EMPLOYMENT_TYPE_LABELS,
  STAFF_CURRENCIES,
  currencyOf,
  moneyFor,
  todayStr,
  type StaffCurrency,
} from "@/components/staff/format";

type SalaryTerm = {
  id: string;
  baseSalary: number;
  currency: StaffCurrency;
  joiningDate: string | null;
  country: string | null;
  employmentType: string;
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
  const [currency, setCurrency] = useState<StaffCurrency>("KWD");
  const [joiningDate, setJoiningDate] = useState(todayStr());
  const [country, setCountry] = useState("");
  const [employmentType, setEmploymentType] = useState("regular");
  const [dailyHours, setDailyHours] = useState("");
  const [offDaysPerWeek, setOffDaysPerWeek] = useState("");
  const [overtimeMultiplier, setOvertimeMultiplier] = useState("");
  const [effectiveFrom, setEffectiveFrom] = useState("");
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
        setCurrency(currencyOf(cur.currency));
        setJoiningDate(cur.joiningDate ?? cur.effectiveFrom ?? todayStr());
        setCountry(cur.country ?? "");
        setEmploymentType(cur.employmentType || "regular");
        setDailyHours(String(cur.dailyHours));
        setOffDaysPerWeek(String(cur.offDaysPerWeek));
        setOvertimeMultiplier(String(cur.overtimeMultiplier));
        setNote(cur.note ?? "");
        setEffectiveFrom(cur.effectiveFrom ?? "");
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
      if (!baseSalary.trim()) throw new Error("Base salary is required.");
      if (!joiningDate) throw new Error("Joining date is required.");
      if (!country) throw new Error("Country is required.");
      if (!employmentType) throw new Error("Employment type is required.");
      const res = await fetch(`/api/staff/${staffId}/salary`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          baseSalary: Number(baseSalary || 0),
          currency,
          joiningDate,
          country,
          employmentType,
          dailyHours: dailyHours.trim() === "" ? undefined : Number(dailyHours),
          offDaysPerWeek: offDaysPerWeek.trim() === "" ? undefined : Number(offDaysPerWeek),
          overtimeMultiplier: overtimeMultiplier.trim() === "" ? undefined : Number(overtimeMultiplier),
          effectiveFrom: effectiveFrom.trim() === "" ? undefined : effectiveFrom,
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
            { label: "Base salary", value: `${moneyFor(current.baseSalary, current.currency)} ${currencyOf(current.currency)}`, tone: "text-slate-900" },
            { label: "Currency", value: currencyOf(current.currency), tone: "text-slate-900" },
            { label: "Joining date", value: current.joiningDate || "—", tone: "text-slate-900" },
            { label: "Country", value: current.country || "—", tone: "text-slate-900" },
            { label: "Employment type", value: EMPLOYMENT_TYPE_LABELS[current.employmentType] ?? current.employmentType, tone: "text-slate-900" },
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
          No salary terms set yet. Add the mandatory details below — base salary + currency, joining date, country, and employment type.
        </div>
      )}

      <form onSubmit={handleSave} className="rounded-xl border border-slate-200 bg-white p-4">
        <h3 className="mb-1 text-sm font-bold text-slate-900">Add / update salary terms</h3>
        <p className="mb-4 text-[11px] text-slate-500">
          Fields marked * are mandatory. Everything else is optional — blank schedule fields use defaults (9 h/day, 1 off day/week,
          overtime ×1) and a blank effective date uses the joining date. Saving a new effective date keeps older terms for past months.
        </p>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
          <div>
            <label className="mb-1 block text-[11px] font-semibold text-slate-700">Base salary *</label>
            <div className="flex gap-1.5">
              <input
                type="number"
                step="0.001"
                min="0"
                required
                value={baseSalary}
                onChange={(e) => setBaseSalary(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-2 py-1.5 text-xs outline-none"
              />
              <select
                value={currency}
                onChange={(e) => setCurrency(currencyOf(e.target.value))}
                className="rounded-lg border border-slate-300 bg-white px-2 py-1.5 text-xs font-semibold outline-none"
                title="Salary currency"
                aria-label="Salary currency"
              >
                {STAFF_CURRENCIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>
            <p className="mt-1 text-[10px] text-slate-400">Per month, in the selected currency.</p>
          </div>
          <div>
            <label className="mb-1 block text-[11px] font-semibold text-slate-700">Joining date *</label>
            <input
              type="date"
              required
              value={joiningDate}
              onChange={(e) => setJoiningDate(e.target.value)}
              className="w-full rounded-lg border border-slate-300 px-2 py-1.5 text-xs outline-none"
            />
          </div>
          <div>
            <label className="mb-1 block text-[11px] font-semibold text-slate-700">Country *</label>
            <select
              required
              value={country}
              onChange={(e) => setCountry(e.target.value)}
              className="w-full rounded-lg border border-slate-300 bg-white px-2 py-1.5 text-xs outline-none"
            >
              <option value="">Select country…</option>
              {COUNTRIES.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="mb-1 block text-[11px] font-semibold text-slate-700">Employment type *</label>
            <select
              required
              value={employmentType}
              onChange={(e) => setEmploymentType(e.target.value)}
              className="w-full rounded-lg border border-slate-300 bg-white px-2 py-1.5 text-xs outline-none"
            >
              <option value="regular">Regular</option>
              <option value="freelancing">Freelancing</option>
            </select>
          </div>
          <div>
            <label className="mb-1 block text-[11px] font-semibold text-slate-700">Daily working hours</label>
            <input
              type="number"
              step="0.25"
              min="0.25"
              max="24"
              value={dailyHours}
              onChange={(e) => setDailyHours(e.target.value)}
              placeholder="Optional — default 9"
              className="w-full rounded-lg border border-slate-300 px-2 py-1.5 text-xs outline-none"
            />
          </div>
          <div>
            <label className="mb-1 block text-[11px] font-semibold text-slate-700">Off days per week (rotational)</label>
            <input
              type="number"
              step="1"
              min="0"
              max="7"
              value={offDaysPerWeek}
              onChange={(e) => setOffDaysPerWeek(e.target.value)}
              placeholder="Optional — default 1"
              className="w-full rounded-lg border border-slate-300 px-2 py-1.5 text-xs outline-none"
            />
          </div>
          <div>
            <label className="mb-1 block text-[11px] font-semibold text-slate-700">Overtime multiplier</label>
            <input
              type="number"
              step="0.05"
              min="0"
              max="10"
              value={overtimeMultiplier}
              onChange={(e) => setOvertimeMultiplier(e.target.value)}
              placeholder="Optional — default ×1"
              className="w-full rounded-lg border border-slate-300 px-2 py-1.5 text-xs outline-none"
            />
          </div>
          <div>
            <label className="mb-1 block text-[11px] font-semibold text-slate-700">Effective from</label>
            <input
              type="date"
              value={effectiveFrom}
              onChange={(e) => setEffectiveFrom(e.target.value)}
              className="w-full rounded-lg border border-slate-300 px-2 py-1.5 text-xs outline-none"
            />
            <p className="mt-1 text-[10px] text-slate-400">Optional — defaults to joining date.</p>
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
            <table className="w-full min-w-[820px] text-xs">
              <thead className="text-[10px] uppercase tracking-wide text-slate-500">
                <tr>
                  <th className="py-1 text-left">Effective from</th>
                  <th className="py-1 text-right">Base</th>
                  <th className="py-1 text-left pl-2">Joining</th>
                  <th className="py-1 text-left pl-2">Country</th>
                  <th className="py-1 text-left pl-2">Type</th>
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
                    <td className="py-1.5 text-right whitespace-nowrap">
                      {moneyFor(t.baseSalary, t.currency)} {currencyOf(t.currency)}
                    </td>
                    <td className="py-1.5 pl-2 text-slate-600">{t.joiningDate || "—"}</td>
                    <td className="py-1.5 pl-2 text-slate-600">{t.country || "—"}</td>
                    <td className="py-1.5 pl-2 text-slate-600">{EMPLOYMENT_TYPE_LABELS[t.employmentType] ?? t.employmentType}</td>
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
