"use client";

import { useCallback, useEffect, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import { ArrowLeft, RefreshCw } from "lucide-react";
import AppShell from "@/components/AppShell";
import PresenceTimer from "@/components/PresenceTimer";
import StaffSalaryTab from "@/components/staff/StaffSalaryTab";
import StaffAttendanceTab from "@/components/staff/StaffAttendanceTab";
import StaffLeaveTab from "@/components/staff/StaffLeaveTab";
import StaffPayrollTab from "@/components/staff/StaffPayrollTab";
import { formatDuration } from "@/lib/duration";

type StaffTab = "overview" | "salary" | "attendance" | "leave" | "payroll" | "actions";

const TABS: Array<{ value: StaffTab; label: string }> = [
  { value: "overview", label: "Overview" },
  { value: "salary", label: "Salary" },
  { value: "attendance", label: "Attendance" },
  { value: "leave", label: "Leave" },
  { value: "payroll", label: "Payroll" },
  { value: "actions", label: "Actions" },
];

type StaffDetail = {
  id: string;
  name: string;
  email: string;
  role: string;
  isActive: boolean;
  openInvoiceCount: number;
};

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

type PresenceRow = {
  date: string;
  seconds: number;
  sessions: number;
  firstIn: string;
  lastOut: string;
};

const EMPTY_STATS: StaffStats = {
  assigned: 0,
  inProgress: 0,
  verified: 0,
  collected: 0,
  disputed: 0,
  total: 0,
  clients: 0,
};

export default function AdminStaffDetailPage() {
  const router = useRouter();
  const params = useParams<{ id: string }>();
  const staffId = params.id;

  const [detail, setDetail] = useState<StaffDetail | null>(null);
  const [stats, setStats] = useState<StaffStats>(EMPTY_STATS);
  const [history, setHistory] = useState<{ days: number; totalSeconds: number; rows: PresenceRow[] } | null>(null);
  const [targets, setTargets] = useState<Array<{ id: string; name: string; email: string }>>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [resetPassword, setResetPassword] = useState("");
  const [roleDraft, setRoleDraft] = useState("");
  const [reassignTarget, setReassignTarget] = useState("");
  const [confirmDeactivate, setConfirmDeactivate] = useState(false);
  const [confirmReassign, setConfirmReassign] = useState(false);
  const [busy, setBusy] = useState(false);
  const [impersonating, setImpersonating] = useState(false);
  const [tab, setTab] = useState<StaffTab>("overview");

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [detailRes, statsRes, historyRes, staffRes] = await Promise.all([
        fetch(`/api/staff/${staffId}`),
        fetch("/api/staff/stats"),
        fetch(`/api/staff/${staffId}/presence?days=30`),
        fetch("/api/staff"),
      ]);
      const [d, s, h, all] = await Promise.all([
        detailRes.json(),
        statsRes.json(),
        historyRes.json(),
        staffRes.json(),
      ]);
      if (!detailRes.ok) throw new Error(d.error || "Failed to load staff details");
      setDetail({ ...d.staff, openInvoiceCount: d.openInvoiceCount ?? 0 });
      setStats((s.stats?.[staffId] ?? {}) as StaffStats);
      setHistory(h.success ? h : null);
      setTargets((all.staff ?? []).filter((t: any) => t.id !== staffId && t.role === "staff" && t.isActive !== false));
    } catch (err: any) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, [staffId]);

  useEffect(() => {
    load();
    const timer = setInterval(load, 60_000);
    return () => clearInterval(timer);
  }, [load]);

  const currentRole = detail?.role ?? "";
  useEffect(() => {
    if (currentRole) setRoleDraft(currentRole);
  }, [currentRole]);

  async function patch(body: Record<string, unknown>, okMessage: string) {
    setBusy(true);
    setError(null);
    setSuccess(null);
    try {
      const res = await fetch(`/api/staff/${staffId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to update staff");
      setSuccess(data.message || okMessage);
      setResetPassword("");
      await load();
    } catch (err: any) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  async function handleResetPassword() {
    if (resetPassword.length < 8) {
      setError("New password must be at least 8 characters.");
      return;
    }
    await patch({ password: resetPassword }, "Password reset. Share the new password with the staff member.");
  }

  async function handleSaveRole() {
    if (!detail || roleDraft === detail.role) return;
    await patch({ role: roleDraft }, `Role changed to ${roleDraft}.`);
  }

  function handleToggleActive() {
    if (!detail) return;
    const nextActive = !(detail.isActive ?? true);
    if (!nextActive && !confirmDeactivate) {
      setConfirmDeactivate(true);
      return;
    }
    setConfirmDeactivate(false);
    patch(
      { isActive: nextActive },
      nextActive ? "Account reactivated." : "Account deactivated."
    );
  }

  function handleReassignClick() {
    if (!reassignTarget) {
      setError("Pick a target staff member first.");
      return;
    }
    if (!confirmReassign) {
      setConfirmReassign(true);
      return;
    }
    handleReassignOpen();
  }

  async function handleReassignOpen() {
    if (!reassignTarget) {
      setError("Pick a target staff member first.");
      return;
    }
    setBusy(true);
    setError(null);
    setSuccess(null);
    try {
      const res = await fetch(`/api/staff/${staffId}/reassign-open`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ toStaffId: reassignTarget }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to reassign");
      setSuccess(data.message);
      setReassignTarget("");
      setConfirmReassign(false);
      await load();
    } catch (err: any) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  async function handleViewAs() {
    setImpersonating(true);
    setError(null);
    try {
      const res = await fetch(`/api/staff/${staffId}/impersonate`, { method: "POST" });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Could not open staff view");
      router.push(data.redirect || "/staff/dashboard");
    } catch (err: any) {
      setError(err.message);
    } finally {
      setImpersonating(false);
    }
  }

  const online = !!stats.currentSessionStartedAt;

  return (
    <AppShell
      role="admin"
      title={loading ? "Staff details" : detail?.name || "Staff details"}
      subtitle={detail?.email || "Staff workspace"}
      actions={
        <div className="flex items-center gap-2">
          <button onClick={() => router.push("/admin/staff")} className="dc-btn" type="button">
            <ArrowLeft className="mr-1 inline h-3.5 w-3.5" /> Back to Staff
          </button>
          <button onClick={load} className="dc-btn" type="button" title="Reload staff details">
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
            <span className="ml-1 hidden sm:inline">Refresh</span>
          </button>
        </div>
      }
    >
      {loading && !detail ? (
        <p className="text-sm text-slate-500">Loading staff details…</p>
      ) : error && !detail ? (
        <div className="rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-700">{error}</div>
      ) : detail ? (
        <>
          {error && (
            <div className="mb-4 rounded-lg border border-red-200 bg-red-50 p-3 text-xs text-red-700">{error}</div>
          )}
          {success && (
            <div className="mb-4 rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-xs text-emerald-800">{success}</div>
          )}

          <div className="mb-5 flex flex-wrap gap-1.5">
            {TABS.map((t) => (
              <button
                key={t.value}
                type="button"
                onClick={() => setTab(t.value)}
                className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                  tab === t.value ? "bg-slate-900 text-white" : "bg-slate-100 text-slate-600 hover:bg-slate-200"
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>

          {tab === "salary" && <StaffSalaryTab staffId={staffId} />}
          {tab === "attendance" && <StaffAttendanceTab staffId={staffId} />}
          {tab === "leave" && <StaffLeaveTab staffId={staffId} />}
          {tab === "payroll" && <StaffPayrollTab staffId={staffId} />}

          {tab === "actions" && (
            <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
              <section className="rounded-xl border border-slate-200 bg-white p-4">
                <div className="mb-3 flex items-start justify-between gap-2">
                  <div>
                    <h2 className="text-sm font-bold text-slate-900">Account access</h2>
                    <p className="text-[11px] text-slate-500">
                      Open the staff workspace or enable / disable sign-in.
                    </p>
                  </div>
                  <span
                    className={`inline-block rounded px-2 py-0.5 text-[10px] font-bold uppercase ${
                      detail.isActive === false ? "bg-red-50 text-red-700" : "bg-emerald-50 text-emerald-700"
                    }`}
                  >
                    {detail.isActive === false ? "Inactive" : "Active"}
                  </span>
                </div>
                <div className="flex flex-wrap gap-2">
                  <button
                    onClick={handleViewAs}
                    disabled={impersonating}
                    className="rounded-lg bg-blue-600 px-3 py-2 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-50"
                    title="Open this staff member's dashboard directly"
                  >
                    {impersonating ? "Opening…" : "View Staff Dashboard »"}
                  </button>
                  {detail.isActive === false ? (
                    <button
                      onClick={handleToggleActive}
                      disabled={busy}
                      className="rounded-lg border border-emerald-300 px-3 py-2 text-xs font-semibold text-emerald-700 hover:bg-emerald-50 disabled:opacity-50"
                    >
                      Reactivate account
                    </button>
                  ) : confirmDeactivate ? (
                    <>
                      <button
                        onClick={handleToggleActive}
                        disabled={busy}
                        className="rounded-lg bg-red-600 px-3 py-2 text-xs font-semibold text-white hover:bg-red-700 disabled:opacity-50"
                      >
                        Confirm deactivate
                      </button>
                      <button
                        onClick={() => setConfirmDeactivate(false)}
                        disabled={busy}
                        className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
                      >
                        Cancel
                      </button>
                    </>
                  ) : (
                    <button
                      onClick={handleToggleActive}
                      disabled={busy}
                      className="rounded-lg border border-amber-300 px-3 py-2 text-xs font-semibold text-amber-700 hover:bg-amber-50 disabled:opacity-50"
                    >
                      Deactivate account
                    </button>
                  )}
                </div>
                <p className="mt-2 text-[11px] text-slate-500">
                  Deactivated accounts cannot sign in; their history and invoices stay intact.
                </p>
              </section>

              <section className="rounded-xl border border-slate-200 bg-white p-4">
                <div className="mb-3">
                  <h2 className="text-sm font-bold text-slate-900">Security &amp; role</h2>
                  <p className="text-[11px] text-slate-500">Reset the login password or change access level.</p>
                </div>
                <div className="space-y-3">
                  <div>
                    <label className="mb-1 block text-[11px] font-semibold text-slate-700">Reset login password</label>
                    <div className="flex flex-wrap gap-2">
                      <input
                        type="password"
                        value={resetPassword}
                        onChange={(e) => setResetPassword(e.target.value)}
                        placeholder="New password (min 8 chars)"
                        className="min-w-[180px] flex-1 rounded-lg border border-slate-300 px-2 py-1.5 text-xs outline-none"
                      />
                      <button
                        onClick={handleResetPassword}
                        disabled={busy}
                        className="rounded-lg bg-blue-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-50"
                      >
                        Reset password
                      </button>
                    </div>
                  </div>
                  <div>
                    <label className="mb-1 block text-[11px] font-semibold text-slate-700">Role</label>
                    <div className="flex flex-wrap gap-2">
                      <select
                        value={roleDraft}
                        onChange={(e) => setRoleDraft(e.target.value)}
                        disabled={busy}
                        className="flex-1 rounded-lg border border-slate-300 bg-white px-2 py-1.5 text-xs outline-none"
                      >
                        <option value="staff">Staff — verify invoices</option>
                        <option value="admin">Admin — full access</option>
                      </select>
                      <button
                        onClick={handleSaveRole}
                        disabled={busy || roleDraft === detail.role}
                        className="rounded-lg bg-blue-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-50"
                      >
                        Save role
                      </button>
                    </div>
                    <p className="mt-1 text-[11px] text-slate-500">
                      Admins get full access including payroll and staff management.
                    </p>
                  </div>
                </div>
              </section>

              <section className="rounded-xl border border-slate-200 bg-white p-4 lg:col-span-2">
                <div className="mb-3">
                  <h2 className="text-sm font-bold text-slate-900">Open invoice workload</h2>
                  <p className="text-[11px] text-slate-500">
                    {detail.openInvoiceCount} open invoice(s) currently assigned to {detail.name}. Move them to another
                    active staff member.
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <select
                    value={reassignTarget}
                    onChange={(e) => {
                      setReassignTarget(e.target.value);
                      setConfirmReassign(false);
                    }}
                    disabled={busy || detail.openInvoiceCount === 0}
                    className="max-w-[280px] rounded-lg border border-slate-300 bg-white px-2 py-1.5 text-xs outline-none disabled:opacity-50"
                  >
                    <option value="">Pick staff…</option>
                    {targets.map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.name} ({t.email})
                      </option>
                    ))}
                  </select>
                  {confirmReassign ? (
                    <>
                      <button
                        onClick={handleReassignOpen}
                        disabled={busy}
                        className="rounded-lg bg-red-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-red-700 disabled:opacity-50"
                      >
                        Confirm reassign ({detail.openInvoiceCount})
                      </button>
                      <button
                        onClick={() => setConfirmReassign(false)}
                        disabled={busy}
                        className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
                      >
                        Cancel
                      </button>
                    </>
                  ) : (
                    <button
                      onClick={handleReassignClick}
                      disabled={busy || !reassignTarget || detail.openInvoiceCount === 0}
                      className="rounded-lg bg-blue-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-50"
                    >
                      Reassign open
                    </button>
                  )}
                </div>
                {detail.openInvoiceCount === 0 && (
                  <p className="mt-2 text-[11px] text-slate-400">No open invoices to reassign.</p>
                )}
              </section>
            </div>
          )}

          {tab === "overview" && (
            <>
              <div className="mb-6 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
                {[
                  { label: "Role", value: detail.role, tone: "text-slate-900" },
                  {
                    label: "Account",
                    value: detail.isActive === false ? "Inactive" : "Active",
                    tone: detail.isActive === false ? "text-red-700" : "text-emerald-700",
                  },
                  {
                    label: "Presence",
                    value: online ? "Online" : "Offline",
                    tone: online ? "text-emerald-700" : "text-slate-500",
                  },
                  { label: "Online today", value: formatDuration(stats.onlineSecondsToday ?? 0), tone: "text-slate-900" },
                  { label: "Total online", value: formatDuration(stats.onlineSecondsTotal ?? 0), tone: "text-slate-900" },
                ].map((card) => (
                  <div key={card.label} className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
                    <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">{card.label}</div>
                    <div className={`mt-1 text-xl font-bold capitalize ${card.tone}`}>{card.value}</div>
                  </div>
                ))}
              </div>

              <div className="mb-6 flex flex-wrap items-center gap-3 rounded-lg border border-slate-200 bg-white p-3 text-xs">
                <span className="font-semibold text-slate-700">Live session:</span>
                {online && stats.currentSessionStartedAt ? (
                  <span className="inline-flex items-center gap-1.5 font-bold text-emerald-700">
                    <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
                    <PresenceTimer startedAt={stats.currentSessionStartedAt} />
                  </span>
                ) : (
                  <span className="text-slate-400">No active visible-time session</span>
                )}
                <span className="ml-auto text-slate-500">
                  Open invoices assigned: <strong className="text-slate-800">{detail.openInvoiceCount}</strong>
                </span>
              </div>

              <div className="mb-6 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
                {[
                  { label: "Assigned", value: stats.assigned ?? 0, tone: "text-slate-900" },
                  { label: "In progress", value: stats.inProgress ?? 0, tone: "text-amber-600" },
                  { label: "Verified", value: stats.verified ?? 0, tone: "text-blue-700" },
                  { label: "Finished", value: (stats.collected ?? 0) + (stats.disputed ?? 0), tone: "text-emerald-700" },
                  { label: "Total invoices", value: stats.total ?? 0, tone: "text-slate-900" },
                  { label: "Clients", value: stats.clients ?? 0, tone: "text-slate-900" },
                ].map((card) => (
                  <div key={card.label} className="rounded-xl border border-slate-200 bg-white p-3 shadow-sm">
                    <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">{card.label}</div>
                    <div className={`mt-1 text-xl font-bold ${card.tone}`}>{card.value}</div>
                  </div>
                ))}
              </div>

              <div className="rounded-xl border border-slate-200 bg-white p-4">
                <h2 className="mb-3 text-sm font-bold text-slate-900">
                  Online history · last {history?.days ?? 30} days
                </h2>
                {history && history.rows.length > 0 ? (
                  <>
                    <div className="overflow-x-auto">
                      <table className="w-full text-xs">
                        <thead className="text-[10px] uppercase tracking-wide text-slate-500">
                          <tr>
                            <th className="py-1 text-left">Date</th>
                            <th className="py-1 text-right">Online</th>
                            <th className="py-1 text-right">Sessions</th>
                            <th className="py-1 text-right">First in</th>
                            <th className="py-1 text-right">Last out</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                          {history.rows.map((row) => (
                            <tr key={row.date}>
                              <td className="py-1.5 font-medium text-slate-800">{row.date}</td>
                              <td className="py-1.5 text-right">{formatDuration(row.seconds)}</td>
                              <td className="py-1.5 text-right">{row.sessions}</td>
                              <td className="py-1.5 text-right">
                                {new Date(row.firstIn).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}
                              </td>
                              <td className="py-1.5 text-right">
                                {new Date(row.lastOut).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                    <div className="mt-2 border-t border-slate-100 pt-2 text-right text-xs font-semibold text-slate-700">
                      Total: {formatDuration(history.totalSeconds)}
                    </div>
                  </>
                ) : (
                  <p className="py-3 text-xs text-slate-500">No activity tracked yet.</p>
                )}
              </div>
            </>
          )}
        </>
      ) : null}
    </AppShell>
  );
}
