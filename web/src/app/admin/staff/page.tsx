"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { RefreshCw, UserPlus } from "lucide-react";
import AppShell from "@/components/AppShell";
import PresenceTimer from "@/components/PresenceTimer";
import { formatDuration } from "@/lib/duration";

type StaffStats = {
  assigned: number;
  inProgress: number;
  verified: number;
  collected: number;
  disputed: number;
  total: number;
  clients: number;
  onlineSecondsToday?: number;
  onlineSecondsTotal?: number;
  currentSessionStartedAt?: string | null;
};

export default function AdminStaffPage() {
  const router = useRouter();
  const [staffList, setStaffList] = useState<any[]>([]);
  const [stats, setStats] = useState<Record<string, StaffStats>>({});
  const [loading, setLoading] = useState(true);
  const [showForm, setShowForm] = useState(false);
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [role, setRole] = useState("staff");
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [staffSearch, setStaffSearch] = useState("");
  const [roleTab, setRoleTab] = useState<"all" | "staff" | "admin">("all");

  async function load() {
    setLoading(true);
    try {
      const [staffRes, statsRes] = await Promise.all([
        fetch("/api/staff"),
        fetch("/api/staff/stats"),
      ]);
      const staffData = await staffRes.json();
      const statsData = await statsRes.json();
      if (staffData.success) setStaffList(staffData.staff);
      if (statsData.success) setStats(statsData.stats);
    } catch (err) {
      console.error("Failed to load staff:", err);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    load();
    // Keep online totals close to the live session ticker.
    const timer = setInterval(load, 60_000);
    return () => clearInterval(timer);
  }, []);

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    setFormError(null);
    setSuccess(null);
    if (password.length < 8) {
      setFormError("Password must be at least 8 characters.");
      return;
    }
    setSaving(true);
    try {
      const res = await fetch("/api/staff", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: name.trim(), email: email.trim(), password, role }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to create staff member");
      setSuccess(`${data.staff.name} (${data.staff.role}) created — they can now sign in.`);
      setName("");
      setEmail("");
      setPassword("");
      setRole("staff");
      setShowForm(false);
      load();
    } catch (err: any) {
      setFormError(err.message);
    } finally {
      setSaving(false);
    }
  }

  const staffSummary = (() => {
    const total = staffList.length;
    const active = staffList.filter((s) => s.isActive !== false).length;
    let inProgress = 0;
    let finished = 0;
    let onlineNow = 0;
    for (const s of staffList) {
      const st = stats[s.id];
      if (!st) continue;
      inProgress += st.inProgress ?? 0;
      finished += (st.collected ?? 0) + (st.disputed ?? 0);
      if (st.currentSessionStartedAt) onlineNow += 1;
    }
    return { total, active, inProgress, finished, onlineNow };
  })();

  const visibleStaff = staffList.filter((s) => {
    if (roleTab !== "all" && s.role !== roleTab) return false;
    const q = staffSearch.trim().toLowerCase();
    if (!q) return true;
    return `${s.name || ""} ${s.email || ""}`.toLowerCase().includes(q);
  });

  return (
    <AppShell
      role="admin"
      title="Staff Management"
      subtitle="Review queues, presence, and lifecycle controls."
      actions={
        <div className="flex items-center gap-2">
          <button onClick={() => setShowForm((v) => !v)} className="dc-btn dc-btn-pri" type="button">
            <UserPlus className="mr-1 inline h-3.5 w-3.5" /> Add Staff
          </button>
          <button onClick={load} className="dc-btn" type="button" title="Reload staff">
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
            <span className="ml-1 hidden sm:inline">Refresh</span>
          </button>
        </div>
      }
    >
      <div className="mb-6 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
        {[
          { label: "Total staff", value: staffSummary.total, tone: "text-slate-900" },
          { label: "Active staff", value: staffSummary.active, tone: "text-emerald-700" },
          { label: "Online now", value: staffSummary.onlineNow, tone: "text-emerald-700" },
          { label: "Invoices in progress", value: staffSummary.inProgress, tone: "text-amber-600" },
          { label: "Completed invoices", value: staffSummary.finished, tone: "text-blue-700" },
        ].map((card) => (
          <div key={card.label} className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
            <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">{card.label}</div>
            <div className={`mt-1 text-2xl font-bold ${card.tone}`}>
              {loading && !staffList.length ? "…" : card.value}
            </div>
          </div>
        ))}
      </div>

      <div className="mb-5 flex flex-col gap-2 sm:flex-row sm:items-center">
        <div className="flex items-center gap-1.5">
          {([
            { value: "all", label: "All Accounts" },
            { value: "staff", label: "Staff" },
            { value: "admin", label: "Admin" },
          ] as const).map((o) => (
            <button
              key={o.value}
              onClick={() => setRoleTab(o.value)}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition ${
                roleTab === o.value ? "bg-slate-900 text-white" : "bg-slate-100 text-slate-600 hover:bg-slate-200"
              }`}
            >
              {o.label}
            </button>
          ))}
        </div>
        <input
          value={staffSearch}
          onChange={(e) => setStaffSearch(e.target.value)}
          placeholder="Search staff name or email…"
          className="w-full flex-1 px-3 py-1.5 border border-slate-300 rounded-lg text-xs bg-slate-50 outline-none"
        />
        <span className="text-[11px] text-slate-400 whitespace-nowrap">
          {visibleStaff.length} shown of {staffList.length}
        </span>
      </div>

      {success && (
        <div className="mb-4 p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-sm">
          {success}
        </div>
      )}
      {formError && !showForm && (
        <div className="mb-4 p-3 rounded-xl bg-red-50 border border-red-200 text-red-700 text-xs">
          {formError}
        </div>
      )}
      {showForm && (
        <form onSubmit={handleCreate} className="mb-6 border-y border-slate-200 py-4 space-y-4 max-w-xl">
          <h2 className="text-sm font-bold text-slate-900">Add Staff / Admin Account</h2>
          {formError && (
            <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-red-700 text-xs">
              {formError}
            </div>
          )}
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Full Name *</label>
            <input
              value={name}
              onChange={(e) => setName(e.target.value)}
              required
              minLength={2}
              placeholder="e.g. Operations Staff"
              className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm outline-none focus:ring-2 focus:ring-blue-500"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Work Email *</label>
            <input
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              required
              placeholder="staff@jamicore.com"
              className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm outline-none focus:ring-2 focus:ring-blue-500"
            />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Password (min 8 chars) *</label>
              <input
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required
                minLength={8}
                placeholder="••••••••"
                className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm outline-none focus:ring-2 focus:ring-blue-500"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Role *</label>
              <select
                value={role}
                onChange={(e) => setRole(e.target.value)}
                className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm bg-slate-50 outline-none"
              >
                <option value="staff">Staff (verify invoices)</option>
                <option value="admin">Admin (full access)</option>
              </select>
            </div>
          </div>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => setShowForm(false)}
              className="flex-1 py-2 px-4 border border-slate-200 hover:bg-slate-100 text-slate-700 rounded-lg text-xs font-medium"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="flex-1 py-2 px-4 bg-blue-600 hover:bg-blue-700 text-white rounded-lg text-xs font-medium disabled:opacity-50"
            >
              {saving ? "Creating…" : "Create Account"}
            </button>
          </div>
        </form>
      )}

      <div className="mb-2">
        <h2 className="text-sm font-bold text-slate-900">Staff List</h2>
        <p className="text-[11px] text-slate-500">
          Click a row to open the staff details page with all actions and online history.
        </p>
      </div>
      {visibleStaff.length === 0 ? (
        <div className="rounded-lg border border-dashed border-slate-300 bg-white px-4 py-8 text-center">
          <p className="text-sm font-medium text-slate-600">
            {loading
              ? "Loading staff…"
              : staffList.length === 0
                ? "No staff accounts yet."
                : "No staff match the current search or filter."}
          </p>
          {!loading && staffList.length === 0 && (
            <p className="mt-1 text-xs text-slate-400">Use Add Staff above to create the first account.</p>
          )}
        </div>
      ) : (
        <div className="overflow-x-auto rounded-lg border border-slate-200 bg-white">
          <table className="w-full min-w-[1000px] text-left text-xs">
            <thead className="bg-slate-50 text-[10px] font-bold uppercase tracking-wide text-slate-500">
              <tr>
                <th className="px-3 py-2">Staff</th>
                <th className="px-2 py-2">Role</th>
                <th className="px-2 py-2">Status</th>
                <th className="px-2 py-2 text-right">Today</th>
                <th className="px-2 py-2 text-right">Total online</th>
                <th className="px-2 py-2 text-right">Live session</th>
                <th className="px-2 py-2 text-right">Assigned</th>
                <th className="px-2 py-2 text-right">In prog</th>
                <th className="px-2 py-2 text-right">Verified</th>
                <th className="px-2 py-2 text-right">Finished</th>
                <th className="px-2 py-2 text-right">Invoices</th>
                <th className="px-2 py-2 text-right">Clients</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {visibleStaff.map((s) => {
                const st = stats[s.id] || {};
                const lastSeen = s.lastSeenAt ? new Date(s.lastSeenAt).getTime() : 0;
                const online = !!st.currentSessionStartedAt;
                const ago = !s.lastSeenAt
                  ? "Never"
                  : online
                    ? "now"
                    : (() => {
                        const m = Math.max(0, Math.floor((Date.now() - lastSeen) / 60000));
                        return m < 60 ? `${m}m ago` : `${Math.floor(m / 60)}h ago`;
                      })();
                const open = () => router.push(`/admin/staff/${s.id}`);

                return (
                  <tr
                    key={s.id}
                    onClick={open}
                    onKeyDown={(e) => { if (e.key === "Enter") open(); }}
                    tabIndex={0}
                    className="cursor-pointer hover:bg-slate-50 focus:bg-slate-50 focus:outline-none"
                    title="Open staff details"
                  >
                    <td className="px-3 py-2">
                      <div className="font-bold text-blue-700">{s.name}</div>
                      <div className="text-[11px] text-slate-500">{s.email}</div>
                    </td>
                    <td className="px-2 py-2">
                      <span className={`text-[10px] font-bold uppercase px-1.5 py-0.5 rounded ${s.role === "admin" ? "bg-purple-100 text-purple-700" : "bg-blue-50 text-blue-700"}`}>
                        {s.role}
                      </span>
                    </td>
                    <td className="px-2 py-2">
                      <div className={`text-[10px] font-bold uppercase ${s.isActive === false ? "text-red-700" : "text-emerald-700"}`}>
                        {s.isActive === false ? "Inactive" : "Active"}
                      </div>
                      <div className={`mt-0.5 inline-flex items-center gap-1 text-[10px] font-semibold ${online ? "text-emerald-700" : "text-slate-400"}`}>
                        <span className={`h-1.5 w-1.5 rounded-full ${online ? "bg-emerald-500" : "bg-slate-300"}`} />
                        {online ? "Online" : `Offline · ${ago}`}
                      </div>
                    </td>
                    <td className="px-2 py-2 text-right font-semibold text-slate-800">{formatDuration(st.onlineSecondsToday ?? 0)}</td>
                    <td className="px-2 py-2 text-right font-semibold text-slate-800">{formatDuration(st.onlineSecondsTotal ?? 0)}</td>
                    <td className="px-2 py-2 text-right">
                      {online && st.currentSessionStartedAt ? (
                        <PresenceTimer startedAt={st.currentSessionStartedAt} />
                      ) : (
                        <span className="text-slate-300">—</span>
                      )}
                    </td>
                    <td className="px-2 py-2 text-right">{st.assigned ?? 0}</td>
                    <td className="px-2 py-2 text-right text-amber-600">{st.inProgress ?? 0}</td>
                    <td className="px-2 py-2 text-right text-blue-700">{st.verified ?? 0}</td>
                    <td className="px-2 py-2 text-right text-emerald-700">{(st.collected ?? 0) + (st.disputed ?? 0)}</td>
                    <td className="px-2 py-2 text-right font-semibold">{st.total ?? 0}</td>
                    <td className="px-2 py-2 text-right">{st.clients ?? 0}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </AppShell>
  );
}
