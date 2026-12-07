"use client";

import { Fragment, use, useEffect, useRef, useState } from "react";
import Link from "next/link";
import {
  ArrowLeft,
  BellRing,
  Building2,
  Check,
  ChevronDown,
  Eye,
  EyeOff,
  FileBarChart,
  FileText,
  MessageSquare,
  Pencil,
  Plus,
  Send,
  Settings2,
  Store,
  Trash2,
  X,
} from "lucide-react";
import AppShell from "@/components/AppShell";
import PaymentTermDialog from "@/components/PaymentTermDialog";
import WorkDetailsDrawer from "@/components/WorkDetailsDrawer";
import InvoicePreviewCard from "@/components/InvoicePreviewCard";
import ReportDeleteDialog from "@/components/ReportDeleteDialog";
import ReportFileCard from "@/components/ReportFileCard";
import {
  CLIENT_RECORD_STATUSES,
  CLIENT_RECORD_STATUS_LABELS,
  isReceivedPayment,
} from "@/lib/client-records";
import { computeDueDate } from "@/lib/payment-due";
import { billingCycleLabel } from "@/lib/billing-cycle";
import {
  BILLING_TYPE_LABELS,
  BUSINESS_TYPE_LABELS,
  CLIENT_STATUS_LABELS,
  billingTypeLabel,
  formatPaymentTerms,
  PAYMENT_TERMS_LABELS,
  PRIMARY_SERVICE_LABELS,
  BILLING_TYPES,
  BUSINESS_TYPES,
  CLIENT_STATUSES,
  PAYMENT_TERMS,
  PRIMARY_SERVICES,
  resolvePaymentTerms,
  splitBillingType,
  splitPaymentTerms,
  type CustomCycleRow,
} from "@/lib/client-profile";

// Invoice statuses that still count as a running job for an outlet.
const RUNNING_STATUSES = new Set<string>(["uploaded", "assigned", "in_review", "needs_info"]);
const WORK_CATEGORIES = ["Accounting", "Design", "Development", "Consulting", "Other"];

/** Client money is booked in KWD with three decimals. */
function formatMoney(value: number) {
  const safe = Number.isFinite(value) ? value : 0;
  return `${safe.toLocaleString("en-US", { maximumFractionDigits: 3 })} KWD`;
}

export default function AdminClientDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = use(params);
  const [client, setClient] = useState<any | null>(null);
  const [outlets, setOutlets] = useState<any[]>([]);
  const [staffList, setStaffList] = useState<any[]>([]);
  const [reports, setReports] = useState<any[]>([]);
  const [invoices, setInvoices] = useState<any[]>([]);
  const [reportsCapped, setReportsCapped] = useState(false);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [fetchingUrl, setFetchingUrl] = useState<string | null>(null);
  const [reportDeleteTarget, setReportDeleteTarget] = useState<any | null>(null);
  const [reportDeletingId, setReportDeletingId] = useState<string | null>(null);
  const [reportDeleteError, setReportDeleteError] = useState<string | null>(null);
  const [outletName, setOutletName] = useState("");
  const [outletAddress, setOutletAddress] = useState("");
  const [outletPhone, setOutletPhone] = useState("");
  const [outletError, setOutletError] = useState<string | null>(null);
  const [savingOutlet, setSavingOutlet] = useState(false);
  const [showOutletForm, setShowOutletForm] = useState(false);
  const [busyOutletId, setBusyOutletId] = useState<string | null>(null);
  const [staffMenuOutletId, setStaffMenuOutletId] = useState<string | null>(null);
  const [editingAddress, setEditingAddress] = useState(false);
  const [addressDraft, setAddressDraft] = useState("");
  const [savingAddress, setSavingAddress] = useState(false);
  const [detailError, setDetailError] = useState<string | null>(null);
  const [editingProfile, setEditingProfile] = useState(false);
  const [savingProfile, setSavingProfile] = useState(false);
  const [profileDraft, setProfileDraft] = useState({
    name: "",
    phone: "",
    email: "",
    contactPerson: "",
    businessType: "company",
    registrationNumber: "",
    primaryService: "administration",
    serviceStartDate: "",
    status: "active",
    billingType: "monthly",
    billingCycleDay: "",
    billingTypeText: "",
    baseFee: "0",
    paymentTerms: "10_days_after_approval",
    paymentTermsRows: [{ amount: "", unit: "days" }] as CustomCycleRow[],
    extraWorkAllowed: true,
    internalNotes: "",
    assignedStaffId: "",
  });
  const [paymentTermName, setPaymentTermName] = useState("");
  const [paymentTermDialogOpen, setPaymentTermDialogOpen] = useState(false);
  const [records, setRecords] = useState<any[]>([]);
  const [workStats, setWorkStats] = useState({ total: 0, finished: 0, pending: 0 });
  const [monthInvoices, setMonthInvoices] = useState<any[]>([]);
  const [activeInvoiceId, setActiveInvoiceId] = useState<string | null>(null);
  const [showInvoicePreview, setShowInvoicePreview] = useState(true);
  const [invoiceBusy, setInvoiceBusy] = useState<string | null>(null);
  const [invoiceError, setInvoiceError] = useState<string | null>(null);
  const [recordError, setRecordError] = useState<string | null>(null);
  const [busyRecordId, setBusyRecordId] = useState<string | null>(null);
  const [showWorkDrawer, setShowWorkDrawer] = useState(false);

  // Client Records doubles as the old Payment page: work details, payments,
  // notifications and the automatic reminder all live in this one section.
  const [savingPayment, setSavingPayment] = useState(false);
  const [paymentError, setPaymentError] = useState<string | null>(null);
  const [payDraft, setPayDraft] = useState({
    title: "",
    amount: "0",
    recordDate: "",
    status: "paid",
  });
  const [showNotificationForm, setShowNotificationForm] = useState(false);
  const [notificationKind, setNotificationKind] = useState("payment_update");
  const [notificationBody, setNotificationBody] = useState("");
  const [sendingNotification, setSendingNotification] = useState(false);
  const [notificationError, setNotificationError] = useState<string | null>(null);
  const [notificationSent, setNotificationSent] = useState(false);
  const [reminder, setReminder] = useState<{
    enabled: boolean;
    daysBefore: number;
    lastSentKey: string | null;
  } | null>(null);
  const [reminderDays, setReminderDays] = useState(3);
  const [reminderEnabled, setReminderEnabled] = useState(false);
  const [savingReminder, setSavingReminder] = useState(false);
  const [reminderError, setReminderError] = useState<string | null>(null);
  const [editingWorkId, setEditingWorkId] = useState<string | null>(null);
  const [workDraft, setWorkDraft] = useState({
    workCategory: "Accounting",
    title: "",
    quantity: "1",
    rate: "0",
    discountPercent: "0",
    overallDiscountPercent: "0",
    overallDiscountAmount: "0",
    taxPercent: "0",
    recordDate: "",
    status: "active",
  });
  const [savingWork, setSavingWork] = useState(false);
  const [workError, setWorkError] = useState<string | null>(null);

  async function load() {
    setLoading(true);
    setLoadError(null);
    try {
      const [clientRes, outletRes, repRes, staffRes, invRes, statsRes, recordRes, reminderRes, monthRes] =
        await Promise.all([
          fetch("/api/clients"),
          fetch(`/api/outlets?clientId=${encodeURIComponent(id)}`),
          fetch(`/api/reports?client=${encodeURIComponent(id)}&limit=50`),
          fetch("/api/staff"),
          fetch(`/api/invoices?client=${encodeURIComponent(id)}&limit=100`),
          fetch(`/api/invoices/stats?client=${encodeURIComponent(id)}`),
          fetch(`/api/client-records?clientId=${encodeURIComponent(id)}`),
          fetch(`/api/client-reminders?clientId=${encodeURIComponent(id)}`),
          fetch(`/api/work-invoices?clientId=${encodeURIComponent(id)}`),
        ]);
      const clientData = await clientRes.json();
      const outletData = await outletRes.json();
      const repData = await repRes.json();
      const staffData = await staffRes.json();
      const invData = await invRes.json();
      const statsData = await statsRes.json().catch(() => ({}));
      const recordData = await recordRes.json();
      const reminderData = await reminderRes.json().catch(() => ({}));
      const monthData = await monthRes.json().catch(() => ({}));
      if (clientData.success) {
        const found = (clientData.clients as any[]).find((c) => c.id === id);
        if (!found) throw new Error("Client not found.");
        setClient(found);
        setAddressDraft(found.address || "");
      }
      if (!outletData.success) throw new Error(outletData.error || "Failed to load outlets");
      setOutlets(outletData.outlets);
      if (!repData.success) throw new Error(repData.error || "Failed to load reports");
      setReports(repData.reports);
      setReportsCapped(Boolean(repData.nextCursor));
      if (staffData.success) {
        setStaffList(
          staffData.staff.filter((s: any) => s.role === "staff" && s.isActive !== false)
        );
      }
      if (invData.success) setInvoices(invData.invoices ?? []);
      if (statsData.success) {
        const byStatus = statsData.stats?.byStatus ?? {};
        const total = Number(statsData.stats?.total || 0);
        const finished = Number(byStatus.collected || 0) + Number(byStatus.disputed || 0);
        setWorkStats({ total, finished, pending: Math.max(0, total - finished) });
      }
      if (recordData.success) setRecords(recordData.records ?? []);
      if (monthData.success) setMonthInvoices(monthData.invoices ?? []);
      const loadedReminder = reminderData?.reminder ?? null;
      setReminder(loadedReminder);
      setReminderEnabled(Boolean(loadedReminder?.enabled));
      setReminderDays(Number(loadedReminder?.daysBefore) || 3);
    } catch (err: any) {
      setLoadError(err.message || "Failed to load client workspace.");
    } finally {
      setLoading(false);
    }
  }

  async function handleAddOutlet(e: React.FormEvent) {
    e.preventDefault();
    setOutletError(null);
    if (outletName.trim().length < 2) {
      setOutletError("Outlet name must be at least 2 characters.");
      return;
    }
    const ph = outletPhone.trim();
    if (ph && !/^\+\d{7,15}$/.test(ph)) {
      setOutletError("Outlet phone must be E.164 format, e.g. +18765550123.");
      return;
    }
    setSavingOutlet(true);
    try {
      const res = await fetch("/api/outlets", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          clientId: id,
          name: outletName.trim(),
          ...(outletAddress.trim() ? { address: outletAddress.trim() } : {}),
          ...(ph ? { phone: ph } : {}),
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to create outlet");
      setOutlets((prev) => [...prev, data.outlet]);
      setOutletName("");
      setOutletAddress("");
      setOutletPhone("");
      setShowOutletForm(false);
    } catch (err: any) {
      setOutletError(err.message);
    } finally {
      setSavingOutlet(false);
    }
  }

  async function handleOutletStaffMulti(outletId: string, staffId: string, checked: boolean) {
    const outlet = outlets.find((o) => o.id === outletId);
    const next = new Set<string>((outlet?.staffIds as string[]) ?? []);
    if (checked) next.add(staffId);
    else next.delete(staffId);
    await saveOutletStaff(outletId, Array.from(next));
  }

  async function saveOutletStaff(outletId: string, staffIds: string[]) {
    setOutletError(null);
    setBusyOutletId(outletId);
    try {
      const res = await fetch(`/api/outlets/${outletId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ staffIds }),
      });
      const data = await res.json().catch(() => ({}));
      // A stale tab can hold an outlet that was deleted meanwhile — refresh
      // the list instead of leaving a dead row on screen.
      if (res.status === 404) {
        setOutletError("This outlet no longer exists. The outlet list has been refreshed.");
        await load();
        return;
      }
      if (!res.ok) throw new Error(data.error || "Failed to assign staff");
      const names = staffIds
        .map((sid) => staffList.find((s) => s.id === sid)?.name)
        .filter(Boolean) as string[];
      setOutlets((prev) =>
        prev.map((o) => (o.id === outletId ? { ...o, staffIds, staffNames: names } : o))
      );
    } catch (err: any) {
      setOutletError(err.message);
    } finally {
      setBusyOutletId(null);
    }
  }

  async function handleDeleteOutlet(outletId: string) {
    if (!confirm("Delete this outlet? Invoices must be unlinked first.")) return;
    setOutletError(null);
    setBusyOutletId(outletId);
    try {
      const res = await fetch(`/api/outlets/${outletId}`, { method: "DELETE" });
      const data = await res.json().catch(() => ({}));
      if (res.status === 404) {
        setOutletError("This outlet no longer exists. The outlet list has been refreshed.");
        await load();
        return;
      }
      if (!res.ok) throw new Error(data.error || "Failed to delete outlet");
      setOutlets((prev) => prev.filter((o) => o.id !== outletId));
    } catch (err: any) {
      setOutletError(err.message);
    } finally {
      setBusyOutletId(null);
    }
  }

  async function saveAddress() {
    setDetailError(null);
    setSavingAddress(true);
    try {
      const res = await fetch(`/api/clients/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ address: addressDraft.trim() || null }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to save address");
      setClient((prev: any) => (prev ? { ...prev, address: data.client?.address ?? null } : prev));
      setAddressDraft(data.client?.address ?? "");
      setEditingAddress(false);
    } catch (err: any) {
      setDetailError(err.message || "Failed to save address");
    } finally {
      setSavingAddress(false);
    }
  }

  function startEditProfile() {
    if (!client) return;
    setDetailError(null);
    const billing = splitBillingType(client.billingType);
    const terms = splitPaymentTerms(client.paymentTerms);
    setPaymentTermName(terms.name || "");
    setProfileDraft({
      name: client.name ?? "",
      phone: client.phone ?? "",
      email: client.email ?? "",
      contactPerson: client.contactPerson ?? "",
      businessType: client.businessType ?? "company",
      registrationNumber: client.registrationNumber ?? "",
      primaryService: client.primaryService ?? "administration",
      serviceStartDate: client.serviceStartDate ?? "",
      status: client.status ?? "active",
      billingType: billing.select,
      billingCycleDay: client.billingCycleDay ? String(client.billingCycleDay) : "",
      billingTypeText:
        billing.select === "custom" && client.billingType !== "custom"
          ? client.billingType
          : "",
      baseFee: String(client.baseFee ?? "0"),
      paymentTerms: terms.select,
      paymentTermsRows: terms.rows.length ? terms.rows : [{ amount: "", unit: "days" }],
      extraWorkAllowed: client.extraWorkAllowed !== false,
      internalNotes: client.internalNotes ?? "",
      assignedStaffId: client.assignedStaffId ?? "",
    });
    setEditingProfile(true);
  }

  async function saveProfile() {
    setDetailError(null);
    const feeNumber = Number(profileDraft.baseFee);
    if (!Number.isFinite(feeNumber) || feeNumber < 0) {
      setDetailError("Base service fee must be a non-negative number.");
      return;
    }
    if (profileDraft.phone.trim() && !/^\+\d{7,15}$/.test(profileDraft.phone.trim())) {
      setDetailError("Phone must be E.164 format, e.g. +18765550123.");
      return;
    }
    setSavingProfile(true);
    try {
      const res = await fetch(`/api/clients/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: profileDraft.name.trim(),
          phone: profileDraft.phone.trim() || null,
          email: profileDraft.email.trim() || null,
          address: addressDraft.trim() || null,
          contactPerson: profileDraft.contactPerson.trim() || null,
          businessType: profileDraft.businessType,
          registrationNumber: profileDraft.registrationNumber.trim() || null,
          primaryService: profileDraft.primaryService,
          serviceStartDate: profileDraft.serviceStartDate || null,
          status: profileDraft.status,
          billingType:
            profileDraft.billingType === "custom"
              ? profileDraft.billingTypeText.trim() || "custom"
              : profileDraft.billingType,
          billingCycleDay: profileDraft.billingCycleDay
            ? Number(profileDraft.billingCycleDay)
            : null,
          baseFee: feeNumber,
          paymentTerms: resolvePaymentTerms(
            profileDraft.paymentTerms,
            profileDraft.paymentTermsRows,
            paymentTermName
          ),
          extraWorkAllowed: profileDraft.extraWorkAllowed,
          internalNotes: profileDraft.internalNotes.trim() || null,
          assignedStaffId: profileDraft.assignedStaffId || null,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to save client profile");
      setClient((prev: any) => (prev ? { ...prev, ...data.client } : prev));
      setEditingProfile(false);
      setEditingAddress(false);
    } catch (err: any) {
      setDetailError(err.message || "Failed to save client profile");
    } finally {
      setSavingProfile(false);
    }
  }

  async function saveReminder(e: React.FormEvent) {
    e.preventDefault();
    setSavingReminder(true);
    setReminderError(null);
    try {
      const res = await fetch("/api/client-reminders", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ clientId: id, enabled: reminderEnabled, daysBefore: reminderDays }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "Could not save reminder settings.");
      await load();
    } catch (err: any) {
      setReminderError(err.message || "Could not save reminder settings.");
    } finally {
      setSavingReminder(false);
    }
  }

  function openNotificationForm(kind: string) {
    const summary = `Grand Total ${formatMoney(payableTotal)} · Amount Paid ${formatMoney(amountPaid)} · Balance Due ${formatMoney(balanceDue)}.`;
    const draft =
      kind === "payment_reminder"
        ? `Payment reminder: your balance due is ${formatMoney(balanceDue)}. ${summary}`
        : kind === "payment_received"
          ? `Payment received: ${formatMoney(amountPaid)}. Thank you. ${summary}`
          : `Payment update. ${summary}`;
    setNotificationKind(kind);
    setNotificationBody(draft.slice(0, 500));
    setNotificationError(null);
    setNotificationSent(false);
    setShowNotificationForm(true);
  }

  async function sendNotification(e: React.FormEvent) {
    e.preventDefault();
    const body = notificationBody.trim();
    if (!body) return;
    setSendingNotification(true);
    setNotificationError(null);
    try {
      // The client receives a normal message; the office keeps a notification
      // row in this client's records.
      const messageRes = await fetch("/api/client-messages", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ clientIds: [id], body: body.slice(0, 500) }),
      });
      const messageData = await messageRes.json().catch(() => ({}));
      if (!messageRes.ok) throw new Error(messageData.error || "Could not notify client.");

      const recordRes = await fetch("/api/client-records", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          clientId: id,
          type: "notification",
          title: `${notificationLabels[notificationKind] ?? "Payment notification"} sent`,
          amount: Number(balanceDue.toFixed(3)),
          status: "completed",
          description: body.slice(0, 2000),
        }),
      });
      if (!recordRes.ok) {
        const d = await recordRes.json().catch(() => ({}));
        throw new Error(d.error || "Notification sent, but the record could not be saved.");
      }
      setShowNotificationForm(false);
      setNotificationSent(true);
      await load();
    } catch (err: any) {
      setNotificationError(err.message || "Could not notify client.");
    } finally {
      setSendingNotification(false);
    }
  }

  async function addPayment(e: React.FormEvent) {
    e.preventDefault();
    setSavingPayment(true);
    setPaymentError(null);
    try {
      const res = await fetch("/api/client-records", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          clientId: id,
          type: "payment",
          title: payDraft.title.trim() || "Payment received",
          amount: Number(payDraft.amount) || 0,
          recordDate: payDraft.recordDate || new Date().toISOString().slice(0, 10),
          status: payDraft.status,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "Could not save payment.");
      setPayDraft({ title: "", amount: "0", recordDate: "", status: "paid" });
      await load();
    } catch (err: any) {
      setPaymentError(err.message || "Could not save payment.");
    } finally {
      setSavingPayment(false);
    }
  }

  function startEditWork(r: any) {
    setEditingWorkId(r.id);
    setWorkDraft({
      workCategory: r.workCategory || "Accounting",
      title: r.title || "",
      quantity: String(r.quantity ?? 0),
      rate: String(r.rate ?? 0),
      discountPercent: String(r.discountPercent ?? 0),
      overallDiscountPercent: String(r.overallDiscountPercent ?? 0),
      overallDiscountAmount: String(r.overallDiscountAmount ?? 0),
      taxPercent: String(r.taxPercent ?? 0),
      recordDate: r.recordDate || "",
      status: r.status || "active",
    });
    setWorkError(null);
  }

  const editBase = Number(workDraft.quantity || 0) * Number(workDraft.rate || 0);
  const editDiscount = (editBase * Number(workDraft.discountPercent || 0)) / 100;
  const editNet = Math.max(0, editBase - editDiscount);
  const editOverall =
    (editNet * Number(workDraft.overallDiscountPercent || 0)) / 100 +
    Number(workDraft.overallDiscountAmount || 0);
  const editAmount =
    Math.max(0, editNet - editOverall) + (editNet * Number(workDraft.taxPercent || 0)) / 100;

  async function saveWorkEdit(e?: React.FormEvent) {
    e?.preventDefault();
    if (!editingWorkId) return;
    setSavingWork(true);
    setWorkError(null);
    try {
      const res = await fetch(`/api/client-records/${editingWorkId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: workDraft.title.trim() || "Work item",
          workCategory: workDraft.workCategory,
          quantity: Number(workDraft.quantity) || 0,
          rate: Number(workDraft.rate) || 0,
          discountPercent: Number(workDraft.discountPercent) || 0,
          overallDiscountPercent: Number(workDraft.overallDiscountPercent) || 0,
          overallDiscountAmount: Number(workDraft.overallDiscountAmount) || 0,
          taxPercent: Number(workDraft.taxPercent) || 0,
          amount: Number(editAmount.toFixed(3)),
          recordDate: workDraft.recordDate || null,
          status: workDraft.status,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "Could not update work item.");
      setEditingWorkId(null);
      await load();
    } catch (err: any) {
      setWorkError(err.message || "Could not update work item.");
    } finally {
      setSavingWork(false);
    }
  }

  async function deleteWork(r: any) {
    if (!window.confirm(`Delete work item "${r.title}"?`)) return;
    setBusyRecordId(r.id);
    try {
      const res = await fetch(`/api/client-records/${r.id}`, { method: "DELETE" });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "Could not delete work item.");
      setRecords((prev) => prev.filter((item) => item.id !== r.id));
    } catch (err: any) {
      setRecordError(err.message || "Could not delete work item.");
    } finally {
      setBusyRecordId(null);
    }
  }

  async function deleteRecord(recordId: string) {
    if (!confirm("Delete this record?")) return;
    setRecordError(null);
    setBusyRecordId(recordId);
    try {
      const res = await fetch(`/api/client-records/${recordId}`, { method: "DELETE" });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "Failed to delete record");
      setRecords((prev) => prev.filter((r) => r.id !== recordId));
    } catch (err: any) {
      setRecordError(err.message || "Failed to delete record");
    } finally {
      setBusyRecordId(null);
    }
  }

  async function openReport(rep: any, download = false) {
    if (!rep.invoice) return;
    setFetchingUrl(rep.id);
    try {
      const res = await fetch(`/api/invoices/${rep.invoice.id}/report`);
      const data = await res.json();
      if (!res.ok || !data.report?.downloadUrl) throw new Error(data.error || "No file available");
      if (download) {
        const a = document.createElement("a");
        a.href = data.report.downloadUrl;
        a.download = rep.fileName;
        document.body.appendChild(a);
        a.click();
        a.remove();
      } else {
        window.open(data.report.downloadUrl, "_blank", "noopener");
      }
    } catch (err: any) {
      setLoadError(err.message || "Failed to open report.");
    } finally {
      setFetchingUrl(null);
    }
  }

  async function confirmReportDelete(reason: string) {
    if (!reportDeleteTarget) return;
    const rep = reportDeleteTarget;
    setReportDeletingId(rep.id);
    setReportDeleteError(null);
    try {
      const res = await fetch(`/api/reports/${rep.id}`, {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ reason }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to delete report");
      setReports((prev) => prev.filter((r) => r.id !== rep.id));
      setReportDeleteTarget(null);
    } catch (err: any) {
      setReportDeleteError(err.message || "Failed to delete report.");
    } finally {
      setReportDeletingId(null);
    }
  }

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  const workspaceTiles = [
    {
      href: `/admin/clients/${id}/reports`,
      icon: FileBarChart,
      title: "Reports",
      subtitle: "Upload and view documents",
    },
    {
      href: `/admin/messages?client=${id}&name=${encodeURIComponent(client?.name || "Client")}`,
      icon: MessageSquare,
      title: "Messages",
      subtitle: "Communicate with client",
    },
    {
      href: "#client-details",
      icon: Settings2,
      title: "Account details",
      subtitle: "Business and contact settings",
    },
  ];

  // Open work per outlet: anything not yet verified/collected/returned.
  const runningByOutlet = invoices.reduce<Record<string, number>>((acc, inv) => {
    if (!inv?.outletId || !RUNNING_STATUSES.has(inv.status)) return acc;
    acc[inv.outletId] = (acc[inv.outletId] ?? 0) + 1;
    return acc;
  }, {});

  // Client Records doubles as the payment workspace. Work details and
  // payments share the same record rows, so all totals derive from them.
  const workRecords = records.filter(
    (r) => r.type === "service" && r.status !== "cancelled"
  );
  const subtotal = workRecords.reduce((sum, r) => {
    const base = Number(r.quantity || 0) * Number(r.rate || 0);
    return sum + (base > 0 ? base : Number(r.amount || 0));
  }, 0);
  const discountTotal = workRecords.reduce((sum, r) => {
    const base = Number(r.quantity || 0) * Number(r.rate || 0);
    if (base <= 0) return sum;
    const lineDiscount = (base * Number(r.discountPercent || 0)) / 100;
    const overallDiscount =
      ((base - lineDiscount) * Number(r.overallDiscountPercent || 0)) / 100 +
      Number(r.overallDiscountAmount || 0);
    return sum + lineDiscount + overallDiscount;
  }, 0);
  const taxTotal = workRecords.reduce((sum, r) => {
    const base = Number(r.quantity || 0) * Number(r.rate || 0);
    if (base <= 0) return sum;
    const discount = (base * Number(r.discountPercent || 0)) / 100;
    return sum + ((base - discount) * Number(r.taxPercent ?? 0)) / 100;
  }, 0);
  const grandTotal = workRecords.reduce((sum, r) => sum + Number(r.amount || 0), 0);

  const paymentRecords = records
    .filter((r) => r.type === "payment")
    .sort(
      (a, b) =>
        new Date(b.recordDate || b.createdAt).getTime() -
        new Date(a.recordDate || a.createdAt).getTime()
    );
  const paidTotal = paymentRecords
    .filter((r) => isReceivedPayment(r.status))
    .reduce((sum, r) => sum + Number(r.amount || 0), 0);
  const baseFeeValue = client?.billingType === "monthly" ? Number(client?.baseFee || 0) : 0;
  const payableTotal = grandTotal + baseFeeValue;
  const amountPaid = paidTotal;
  const balanceDue = Math.max(0, payableTotal - amountPaid);
  const paymentStatus =
    payableTotal <= 0
      ? amountPaid > 0
        ? "Advance Paid"
        : "Unpaid"
      : amountPaid >= payableTotal - 0.0005
        ? "Paid"
        : amountPaid > 0
          ? "Partially Paid"
          : "Unpaid";

  const activeInvoice =
    monthInvoices.find((inv) => inv.id === activeInvoiceId) ?? monthInvoices[0] ?? null;
  // A custom cycle is stored as the typed text (e.g. "3 months 15 days"),
  // so show it as-is instead of falling back to "Monthly".
  const billingLabel = billingTypeLabel(client?.billingType) || "Monthly";
  const baseFeeLabel = formatMoney(baseFeeValue);

  const notificationLabels: Record<string, string> = {
    payment_update: "Payment update",
    payment_reminder: "Payment reminder",
    payment_received: "Payment received",
  };
  const notificationRecords = records.filter((r) => r.type === "notification");
  const latestWork = workRecords[0];
  const dueDate = client
    ? computeDueDate(latestWork?.recordDate, latestWork?.createdAt, client.paymentTerms)
    : null;
  const reminderDate =
    dueDate && reminder
      ? new Date(dueDate.getTime() - reminder.daysBefore * 86_400_000)
      : null;

  const autoRunDone = useRef(false);
  useEffect(() => {
    if (!reminder || !reminder.enabled || autoRunDone.current) return;
    autoRunDone.current = true;
    fetch(`/api/cron/payment-reminders?client=${encodeURIComponent(id)}`)
      .then((r) => r.json())
      .then((d) => {
        if (d?.sent?.length) load();
      })
      .catch(() => undefined);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [reminder]);

  // The calendar picker keeps a full date for display, but only the day of
  // month is stored — the cut-off repeats every month.
  const cycleDateValue = profileDraft.billingCycleDay
    ? (() => {
        const d = new Date();
        return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(
          Number(profileDraft.billingCycleDay)
        ).padStart(2, "0")}`;
      })()
    : "";

  async function generateMonthInvoice() {
    setInvoiceBusy("new");
    setInvoiceError(null);
    try {
      const res = await fetch("/api/work-invoices", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ clientId: id }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.success) {
        throw new Error(data.error || "Could not generate the invoice.");
      }
      if (data.invoice?.id) setActiveInvoiceId(data.invoice.id);
      await load();
    } catch (err: any) {
      setInvoiceError(err.message || "Could not generate the invoice.");
    } finally {
      setInvoiceBusy(null);
    }
  }

  async function workInvoiceAction(invoiceId: string, action: "close" | "send" | "reopen") {
    setInvoiceBusy(invoiceId);
    setInvoiceError(null);
    try {
      const res = await fetch(`/api/work-invoices/${invoiceId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.success) throw new Error(data.error || "Action failed");
      await load();
    } catch (err: any) {
      setInvoiceError(err.message || "Action failed");
      // The invoice may have been completed in another tab; refresh so the
      // buttons and preview show the real current state.
      await load().catch(() => undefined);
    } finally {
      setInvoiceBusy(null);
    }
  }

  return (
    <AppShell role="admin" title={client ? client.name : "Client"} hideHeader>
      <div className="w-full">
        <Link
          href="/admin/clients"
          className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-500 hover:text-slate-800"
        >
          <ArrowLeft className="h-3.5 w-3.5" /> Back to clients
        </Link>

        {loadError && (
          <div className="mt-4 p-3 rounded-xl bg-red-50 border border-red-200 text-red-800 text-xs">
            {loadError} <button onClick={load} className="ml-2 underline">Retry</button>
          </div>
        )}

        <div className="mt-4 flex flex-wrap items-start justify-between gap-3">
          <div className="flex min-w-0 flex-1 items-center gap-3">
            <span className="flex h-11 w-11 flex-shrink-0 items-center justify-center rounded-xl bg-blue-50 text-blue-600 border border-blue-100">
              <Building2 className="h-5 w-5" />
            </span>
            <div className="min-w-0">
              <h1 className="text-xl font-semibold text-slate-900">
                {client ? client.name : loading ? "Loading…" : "Client"}
              </h1>
              <p className="text-xs text-slate-500">Client account overview</p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            {client && !client.archivedAt && (
              <button
                type="button"
                onClick={() => {
                  setShowOutletForm((v) => !v);
                  setOutletError(null);
                }}
                className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-3 py-1.5 text-xs font-medium text-white transition hover:bg-blue-700"
              >
                <Plus className="h-3.5 w-3.5" /> Add Outlet
              </button>
            )}
            {client && !client.archivedAt && (
              <span
                className={`rounded px-2 py-1 text-[11px] font-bold uppercase ${
                  client.status === "active"
                    ? "bg-emerald-100 text-emerald-700"
                    : client.status === "suspended"
                      ? "bg-amber-100 text-amber-700"
                      : "bg-slate-200 text-slate-600"
                }`}
              >
                {CLIENT_STATUS_LABELS[client.status] ?? client.status ?? "Active"}
              </span>
            )}
            {client?.archivedAt && (
              <span className="rounded bg-slate-200 px-2 py-1 text-[11px] font-bold uppercase text-slate-600">
                Archived
              </span>
            )}
          </div>
        </div>

        {showOutletForm && (
          <form
            onSubmit={handleAddOutlet}
            className="mt-4 rounded-xl border border-slate-200 bg-white p-4"
          >
            <div className="mb-3 text-sm font-bold text-slate-900">Add Outlet</div>
            {outletError && (
              <div className="mb-3 rounded-lg border border-red-200 bg-red-50 p-2 text-[11px] text-red-700">
                {outletError}
              </div>
            )}
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-[11px] font-semibold text-slate-700">
                  Outlet name *
                </label>
                <input
                  value={outletName}
                  onChange={(e) => setOutletName(e.target.value)}
                  placeholder="e.g. Main Street branch"
                  required
                  minLength={2}
                  className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>
              <div>
                <label className="mb-1 block text-[11px] font-semibold text-slate-700">
                  Phone (optional)
                </label>
                <input
                  value={outletPhone}
                  onChange={(e) => setOutletPhone(e.target.value)}
                  placeholder="+18765550123"
                  className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 font-mono text-xs outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="mb-1 block text-[11px] font-semibold text-slate-700">
                  Address (optional)
                </label>
                <input
                  value={outletAddress}
                  onChange={(e) => setOutletAddress(e.target.value)}
                  placeholder="Street, area, city"
                  className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>
            </div>
            <div className="mt-3 flex gap-2">
              <button
                type="submit"
                disabled={savingOutlet}
                className="rounded-lg bg-blue-600 px-3 py-1.5 text-xs font-medium text-white transition hover:bg-blue-700 disabled:opacity-50"
              >
                {savingOutlet ? "Adding…" : "Add outlet"}
              </button>
              <button
                type="button"
                onClick={() => {
                  setShowOutletForm(false);
                  setOutletError(null);
                  setOutletName("");
                  setOutletAddress("");
                  setOutletPhone("");
                }}
                disabled={savingOutlet}
                className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700 transition hover:bg-slate-100 disabled:opacity-50"
              >
                Cancel
              </button>
            </div>
          </form>
        )}

        <div className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
          <div className="rounded-xl border border-slate-200 bg-white p-4">
            <div className="text-[11px] text-slate-500">Outlets</div>
            <div className="mt-1 text-xl font-bold text-slate-900">{outlets.length}</div>
          </div>
          <div className="rounded-xl border border-slate-200 bg-white p-4">
            <div className="text-[11px] text-slate-500">Reports</div>
            <div className="mt-1 text-xl font-bold text-slate-900">
              {reports.length}{reportsCapped ? "+" : ""}
            </div>
          </div>
          <div className="rounded-xl border border-slate-200 bg-white p-4">
            <div className="text-[11px] text-slate-500">Total Invoices</div>
            <div className="mt-1 text-xl font-bold text-slate-900">{workStats.total}</div>
          </div>
          <div className="rounded-xl border border-slate-200 bg-white p-4">
            <div className="text-[11px] text-slate-500">Finished</div>
            <div className="mt-1 text-xl font-bold text-emerald-700">{workStats.finished}</div>
          </div>
          <div className="rounded-xl border border-slate-200 bg-white p-4">
            <div className="text-[11px] text-slate-500">Pending</div>
            <div className="mt-1 text-xl font-bold text-amber-700">{workStats.pending}</div>
          </div>
        </div>

        <div className="mt-6 grid grid-cols-1 items-start gap-4 lg:grid-cols-2">
          <div
            id="client-details"
            className="order-1 min-w-0 scroll-mt-4 rounded-xl lg:order-2 lg:col-span-1"
          >
            <div className="mt-6 mb-2 flex items-center justify-between gap-2">
              <h3 className="text-sm font-bold text-slate-900">Client details</h3>
              {client && !editingProfile && (
                <button
                  type="button"
                  onClick={startEditProfile}
                  className="text-[11px] font-medium text-blue-600 hover:underline"
                >
                  Edit client
                </button>
              )}
            </div>
            <div className="rounded-xl border border-slate-200 bg-white p-4">
          {detailError && (
            <div className="mb-3 rounded-lg border border-red-200 bg-red-50 p-2 text-[11px] text-red-700">
              {detailError}
            </div>
          )}
          {editingProfile ? (
            <div>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div className="sm:col-span-2">
                  <label className="mb-1 block text-[11px] font-semibold text-slate-700">Client / Company Name *</label>
                  <input
                    value={profileDraft.name}
                    onChange={(e) => setProfileDraft((p) => ({ ...p, name: e.target.value }))}
                    className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs outline-none focus:ring-2 focus:ring-blue-500"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-[11px] font-semibold text-slate-700">Contact Person</label>
                  <input
                    value={profileDraft.contactPerson}
                    onChange={(e) => setProfileDraft((p) => ({ ...p, contactPerson: e.target.value }))}
                    className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs outline-none focus:ring-2 focus:ring-blue-500"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-[11px] font-semibold text-slate-700">Business Type</label>
                  <select
                    value={profileDraft.businessType}
                    onChange={(e) => setProfileDraft((p) => ({ ...p, businessType: e.target.value }))}
                    className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs outline-none focus:ring-2 focus:ring-blue-500"
                  >
                    {BUSINESS_TYPES.map((v) => (
                      <option key={v} value={v}>{BUSINESS_TYPE_LABELS[v]}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="mb-1 block text-[11px] font-semibold text-slate-700">Email</label>
                  <input
                    type="email"
                    value={profileDraft.email}
                    onChange={(e) => setProfileDraft((p) => ({ ...p, email: e.target.value }))}
                    className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs outline-none focus:ring-2 focus:ring-blue-500"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-[11px] font-semibold text-slate-700">Phone (E.164)</label>
                  <input
                    value={profileDraft.phone}
                    onChange={(e) => setProfileDraft((p) => ({ ...p, phone: e.target.value }))}
                    placeholder="+18765550123"
                    className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 font-mono text-xs outline-none focus:ring-2 focus:ring-blue-500"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-[11px] font-semibold text-slate-700">Registration Number</label>
                  <input
                    value={profileDraft.registrationNumber}
                    onChange={(e) => setProfileDraft((p) => ({ ...p, registrationNumber: e.target.value }))}
                    className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs outline-none focus:ring-2 focus:ring-blue-500"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-[11px] font-semibold text-slate-700">Primary Service</label>
                  <select
                    value={profileDraft.primaryService}
                    onChange={(e) => setProfileDraft((p) => ({ ...p, primaryService: e.target.value }))}
                    className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs outline-none focus:ring-2 focus:ring-blue-500"
                  >
                    {PRIMARY_SERVICES.map((v) => (
                      <option key={v} value={v}>{PRIMARY_SERVICE_LABELS[v]}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="mb-1 block text-[11px] font-semibold text-slate-700">Service Start Date</label>
                  <input
                    type="date"
                    value={profileDraft.serviceStartDate}
                    onChange={(e) => setProfileDraft((p) => ({ ...p, serviceStartDate: e.target.value }))}
                    className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs outline-none focus:ring-2 focus:ring-blue-500"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-[11px] font-semibold text-slate-700">Client Status</label>
                  <select
                    value={profileDraft.status}
                    onChange={(e) => setProfileDraft((p) => ({ ...p, status: e.target.value }))}
                    className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs outline-none focus:ring-2 focus:ring-blue-500"
                  >
                    {CLIENT_STATUSES.map((v) => (
                      <option key={v} value={v}>{CLIENT_STATUS_LABELS[v]}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="mb-1 block text-[11px] font-semibold text-slate-700">Assigned Staff (default)</label>
                  <select
                    value={profileDraft.assignedStaffId}
                    onChange={(e) => setProfileDraft((p) => ({ ...p, assignedStaffId: e.target.value }))}
                    className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs outline-none focus:ring-2 focus:ring-blue-500"
                  >
                    <option value="">Manual assignment</option>
                    {staffList.map((s) => (
                      <option key={s.id} value={s.id}>{s.name}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="mb-1 block text-[11px] font-semibold text-slate-700">Billing Type</label>
                  <select
                    value={profileDraft.billingType}
                    onChange={(e) => setProfileDraft((p) => ({ ...p, billingType: e.target.value }))}
                    className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs outline-none focus:ring-2 focus:ring-blue-500"
                  >
                    {BILLING_TYPES.map((v) => (
                      <option key={v} value={v}>{BILLING_TYPE_LABELS[v]}</option>
                    ))}
                  </select>
                  {profileDraft.billingType === "custom" && (
                    <div className="mt-1.5">
                      <input
                        type="text"
                        value={profileDraft.billingTypeText}
                        onChange={(e) =>
                          setProfileDraft((p) => ({ ...p, billingTypeText: e.target.value }))
                        }
                        maxLength={100}
                        placeholder="e.g. 3 months, 6 months 5 days"
                        aria-label="Custom billing cycle"
                        className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs outline-none focus:ring-2 focus:ring-blue-500"
                      />
                    </div>
                  )}
                </div>
                <div>
                  <label className="mb-1 block text-[11px] font-semibold text-slate-700">
                    Billing Cycle (cut-off date)
                  </label>
                  <input
                    type="date"
                    value={cycleDateValue}
                    onChange={(e) => {
                      const picked = e.target.value ? Number(e.target.value.slice(8, 10)) : 0;
                      const day = picked >= 1 ? String(Math.min(picked, 28)) : "";
                      setProfileDraft((p) => ({ ...p, billingCycleDay: day }));
                    }}
                    className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs outline-none focus:ring-2 focus:ring-blue-500"
                  />
                  <p className="mt-1 text-[10px] text-slate-500">
                    Pick any date — its day becomes the monthly cut-off. Work on or after it goes
                    into next month&apos;s bill (like a credit card).
                  </p>
                </div>
                <div>
                  <label className="mb-1 block text-[11px] font-semibold text-slate-700">Base Service Fee (KWD)</label>
                  <input
                    type="number"
                    min="0"
                    step="0.001"
                    value={profileDraft.baseFee}
                    onChange={(e) => setProfileDraft((p) => ({ ...p, baseFee: e.target.value }))}
                    className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs outline-none focus:ring-2 focus:ring-blue-500"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-[11px] font-semibold text-slate-700">Payment Terms</label>
                  <select
                    value={profileDraft.paymentTerms}
                    onChange={(e) => {
                      const value = e.target.value;
                      if (value === "custom") {
                        setPaymentTermDialogOpen(true);
                        return;
                      }
                      setProfileDraft((p) => ({ ...p, paymentTerms: value }));
                      setPaymentTermName("");
                    }}
                    className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs outline-none focus:ring-2 focus:ring-blue-500"
                  >
                    {PAYMENT_TERMS.map((v) => (
                      <option key={v} value={v}>{PAYMENT_TERMS_LABELS[v]}</option>
                    ))}
                  </select>
                  {profileDraft.paymentTerms === "custom" && (
                    <div className="mt-1.5 flex flex-wrap items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 px-2 py-1.5">
                      <span className="text-[11px] font-semibold text-slate-800">
                        {paymentTermName || "Custom"}
                      </span>
                      <span className="text-[10px] text-slate-500">
                        · {profileDraft.paymentTermsRows.find((r) => r.unit === "days")?.amount || 0} days
                      </span>
                      <button
                        type="button"
                        onClick={() => setPaymentTermDialogOpen(true)}
                        className="ml-auto text-[10px] font-semibold text-blue-600 hover:underline"
                      >
                        Edit term
                      </button>
                    </div>
                  )}
                </div>
                <div>
                  <label className="mb-1 block text-[11px] font-semibold text-slate-700">Extra Work Charges Allowed</label>
                  <select
                    value={profileDraft.extraWorkAllowed ? "yes" : "no"}
                    onChange={(e) => setProfileDraft((p) => ({ ...p, extraWorkAllowed: e.target.value === "yes" }))}
                    className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs outline-none focus:ring-2 focus:ring-blue-500"
                  >
                    <option value="yes">Yes</option>
                    <option value="no">No</option>
                  </select>
                </div>
                <div className="sm:col-span-2">
                  <label className="mb-1 block text-[11px] font-semibold text-slate-700">Address</label>
                  <textarea
                    value={addressDraft}
                    onChange={(e) => setAddressDraft(e.target.value)}
                    rows={2}
                    maxLength={500}
                    className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs outline-none focus:ring-2 focus:ring-blue-500"
                  />
                  <p className="mt-1 text-[11px] text-slate-400">
                    Address is saved together with the profile.
                  </p>
                </div>
                <div className="sm:col-span-2">
                  <label className="mb-1 block text-[11px] font-semibold text-slate-700">Internal Notes (admin only)</label>
                  <input
                    value={profileDraft.internalNotes}
                    onChange={(e) => setProfileDraft((p) => ({ ...p, internalNotes: e.target.value }))}
                    maxLength={2000}
                    className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs outline-none focus:ring-2 focus:ring-blue-500"
                  />
                </div>
              </div>
              <div className="mt-3 flex gap-2">
                <button
                  type="button"
                  onClick={async () => {
                    await saveProfile();
                  }}
                  disabled={savingProfile || savingAddress}
                  className="rounded-lg bg-blue-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-blue-700 disabled:opacity-50"
                >
                  {savingProfile || savingAddress ? "Saving…" : "Save client"}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setEditingProfile(false);
                    setDetailError(null);
                    setAddressDraft(client?.address || "");
                  }}
                  disabled={savingProfile || savingAddress}
                  className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100 disabled:opacity-50"
                >
                  Cancel
                </button>
              </div>
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <div className="text-[11px] text-slate-500">Status</div>
                <div className="mt-0.5">
                  <span
                    className={`inline-block rounded px-1.5 py-0.5 text-[11px] font-bold uppercase ${
                      client?.status === "active"
                        ? "bg-emerald-100 text-emerald-700"
                        : client?.status === "suspended"
                          ? "bg-amber-100 text-amber-700"
                          : "bg-slate-200 text-slate-600"
                    }`}
                  >
                    {CLIENT_STATUS_LABELS[client?.status] ?? client?.status ?? "active"}
                  </span>
                </div>
              </div>
              <div>
                <div className="text-[11px] text-slate-500">User ID</div>
                <div className="font-mono text-xs text-slate-800">{client?.username || "—"}</div>
              </div>
              <div>
                <div className="text-[11px] text-slate-500">Contact Person</div>
                <div className="text-xs text-slate-800">{client?.contactPerson || "—"}</div>
              </div>
              <div>
                <div className="text-[11px] text-slate-500">Business Type</div>
                <div className="text-xs text-slate-800">
                  {BUSINESS_TYPE_LABELS[client?.businessType] ?? client?.businessType ?? "—"}
                </div>
              </div>
              <div>
                <div className="text-[11px] text-slate-500">Phone</div>
                <div className="font-mono text-xs text-slate-800">{client?.phone || "—"}</div>
              </div>
              <div>
                <div className="text-[11px] text-slate-500">Email</div>
                <div className="text-xs text-slate-800">{client?.email || "—"}</div>
              </div>
              <div>
                <div className="text-[11px] text-slate-500">Registration Number</div>
                <div className="text-xs text-slate-800">{client?.registrationNumber || "—"}</div>
              </div>
              <div>
                <div className="text-[11px] text-slate-500">Primary Service</div>
                <div className="text-xs text-slate-800">
                  {PRIMARY_SERVICE_LABELS[client?.primaryService] ?? client?.primaryService ?? "—"}
                </div>
              </div>
              <div>
                <div className="text-[11px] text-slate-500">Service Start Date</div>
                <div className="text-xs text-slate-800">{client?.serviceStartDate || "—"}</div>
              </div>
              <div>
                <div className="text-[11px] text-slate-500">Assigned Staff (default)</div>
                <div className="text-xs text-slate-800">{client?.assignedStaffName || "Manual"}</div>
              </div>
              <div>
                <div className="text-[11px] text-slate-500">Billing Type</div>
                <div className="text-xs text-slate-800">
                  {billingTypeLabel(client?.billingType) || "—"}
                </div>
              </div>
              <div>
                <div className="text-[11px] text-slate-500">Billing Cycle</div>
                <div className="text-xs text-slate-800">{billingCycleLabel(client?.billingCycleDay)}</div>
              </div>
              <div>
                <div className="text-[11px] text-slate-500">Base Service Fee</div>
                <div className="text-xs text-slate-800">{Number(client?.baseFee || 0).toFixed(3)} KWD</div>
              </div>
              <div>
                <div className="text-[11px] text-slate-500">Payment Terms</div>
                <div className="text-xs text-slate-800">
                  {formatPaymentTerms(client?.paymentTerms)}
                </div>
              </div>
              <div>
                <div className="text-[11px] text-slate-500">Extra Work Charges</div>
                <div className="text-xs text-slate-800">{client?.extraWorkAllowed === false ? "Not allowed" : "Allowed"}</div>
              </div>
              <div className="sm:col-span-2">
                <div className="text-[11px] text-slate-500">Internal Notes</div>
                <div className="whitespace-pre-line text-xs text-slate-800">{client?.internalNotes || "—"}</div>
              </div>
              <div className="sm:col-span-2">
                <div className="flex items-center justify-between">
                  <div className="text-[11px] text-slate-500">Address</div>
                  {!editingAddress && client && (
                    <button
                      type="button"
                      onClick={() => {
                        setAddressDraft(client.address || "");
                        setDetailError(null);
                        setEditingAddress(true);
                      }}
                      className="text-[11px] font-medium text-blue-600 hover:underline"
                    >
                      {client.address ? "Edit" : "Add address"}
                    </button>
                  )}
                </div>
                {editingAddress ? (
                  <div className="mt-1">
                    <textarea
                      value={addressDraft}
                      onChange={(e) => setAddressDraft(e.target.value)}
                      rows={3}
                      maxLength={500}
                      placeholder="Street, area, city, postal code"
                      className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs outline-none focus:ring-2 focus:ring-blue-500"
                    />
                    <div className="mt-2 flex gap-2">
                      <button
                        type="button"
                        onClick={saveAddress}
                        disabled={savingAddress}
                        className="rounded-lg bg-blue-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-blue-700 disabled:opacity-50"
                      >
                        {savingAddress ? "Saving…" : "Save"}
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setEditingAddress(false);
                          setAddressDraft(client?.address || "");
                          setDetailError(null);
                        }}
                        disabled={savingAddress}
                        className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100 disabled:opacity-50"
                      >
                        Cancel
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="mt-1 whitespace-pre-line text-xs text-slate-800">
                    {client?.address || "—"}
                  </div>
                )}
              </div>
            </div>
          )}
            </div>
          </div>

          <div className="order-2 min-w-0 lg:order-1 lg:col-span-1">
            <h3 className="mb-2 text-sm font-bold text-slate-900">Client workspace</h3>
        <div className="grid grid-cols-2 gap-3">
          {workspaceTiles.map((tile) => {
            const Icon = tile.icon;
            const body = (
              <>
                <Icon className="h-5 w-5 text-blue-600" />
                <div className="mt-3 text-sm font-bold text-slate-900">{tile.title}</div>
                <div className="mt-0.5 text-[11px] text-slate-500">{tile.subtitle}</div>
              </>
            );
            const tileClass =
              "rounded-xl border border-slate-200 bg-white p-4 text-left transition hover:shadow-md";
            // Account details lives on this page: jump to the client's own
            // details card and flash it instead of leaving for the clients list.
            if (tile.href.startsWith("#")) {
              return (
                <button
                  key={tile.title}
                  type="button"
                  onClick={() => {
                    const targetId = tile.href.slice(1);
                    const el = document.getElementById(targetId);
                    if (!el) return;
                    el.scrollIntoView({ behavior: "smooth", block: "start" });
                    el.classList.add("dc-jump-highlight");
                    window.setTimeout(() => el.classList.remove("dc-jump-highlight"), 1800);
                  }}
                  className={tileClass}
                >
                  {body}
                </button>
              );
            }
            return (
              <Link key={tile.title} href={tile.href} className={tileClass}>
                {body}
              </Link>
            );
          })}
        </div>

        <h3 id="assigned-outlets" className="mt-6 mb-2 text-sm font-bold text-slate-900">Assigned outlets</h3>
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          {outlets.length === 0 ? (
            <div className="rounded-lg border border-dashed border-slate-300 px-4 py-6 text-center">
              <p className="text-sm font-medium text-slate-600">
                {loading ? "Loading outlets…" : "No outlets yet."}
              </p>
              {!loading && (
                <p className="mt-1 text-xs text-slate-400">Use Add Outlet above to create the first one.</p>
              )}
            </div>
          ) : (
            <div className="space-y-3">
              {outlets.map((o) => {
                const selectedStaff = new Set<string>((o.staffIds as string[]) ?? []);
                return (
                  <div key={o.id} className="rounded-lg border border-slate-100 p-3">
                    <div className="flex flex-wrap items-center gap-3">
                      <span className="flex h-9 w-9 flex-shrink-0 items-center justify-center rounded-lg bg-blue-50 text-blue-600">
                        <Store className="h-4 w-4" />
                      </span>
                      <div className="min-w-0 flex-1">
                        <div className="text-sm font-semibold text-slate-900">{o.name}</div>
                        <div className="text-[11px] text-slate-500">
                          {[o.address, o.phone].filter(Boolean).join(" · ") || "No address or phone"}
                        </div>
                      </div>
                      <div className="flex w-full items-center justify-between gap-2 sm:w-auto sm:justify-end">
                        <div className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-center">
                          <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                            Running jobs
                          </div>
                          <div className="text-base font-bold leading-tight text-slate-900">
                            {runningByOutlet[o.id] ?? 0}
                          </div>
                        </div>
                        <button
                          onClick={() => handleDeleteOutlet(o.id)}
                          disabled={busyOutletId === o.id}
                          className="rounded border border-red-200 px-2 py-1 text-xs font-medium text-red-600 hover:bg-red-50 disabled:opacity-50"
                        >
                          Delete
                        </button>
                      </div>
                    </div>

                    <div className="relative mt-3 border-t border-slate-100 pt-3">
                      <div className="mb-1.5 text-[11px] font-semibold text-slate-500">
                        Assigned staff
                      </div>
                      {staffList.length === 0 ? (
                        <p className="text-[11px] text-slate-400">
                          No staff accounts yet — add one under Staff.
                        </p>
                      ) : (
                        <>
                          <button
                            type="button"
                            onClick={() =>
                              setStaffMenuOutletId(staffMenuOutletId === o.id ? null : o.id)
                            }
                            disabled={busyOutletId === o.id}
                            className="flex w-full max-w-[280px] items-center justify-between gap-2 rounded-lg border border-slate-300 bg-slate-50 px-2.5 py-1.5 text-left text-xs text-slate-700 outline-none hover:bg-slate-100 disabled:opacity-50"
                            title="Select staff for this outlet"
                          >
                            <span className="truncate">
                              {selectedStaff.size === 0
                                ? "Select staff"
                                : staffList
                                    .filter((s) => selectedStaff.has(s.id))
                                    .map((s) => s.name)
                                    .join(", ")}
                            </span>
                            <ChevronDown className="h-3.5 w-3.5 flex-shrink-0 text-slate-400" />
                          </button>
                          {staffMenuOutletId === o.id && (
                            <>
                              <button
                                type="button"
                                aria-label="Close staff menu"
                                className="fixed inset-0 z-40 cursor-default"
                                onClick={() => setStaffMenuOutletId(null)}
                              />
                              <div className="absolute left-0 z-50 mt-1 w-64 overflow-hidden rounded-lg border border-slate-200 bg-white py-1 shadow-xl">
                                {staffList.map((s) => (
                                  <label
                                    key={s.id}
                                    className={`flex items-center gap-2 px-3 py-2 text-xs hover:bg-slate-50 ${
                                      busyOutletId === o.id
                                        ? "opacity-60"
                                        : "cursor-pointer"
                                    }`}
                                  >
                                    <input
                                      type="checkbox"
                                      checked={selectedStaff.has(s.id)}
                                      onChange={(e) =>
                                        handleOutletStaffMulti(o.id, s.id, e.target.checked)
                                      }
                                      disabled={busyOutletId === o.id}
                                      className="h-3.5 w-3.5 rounded border-slate-300 text-blue-600 focus:ring-blue-500"
                                    />
                                    <span className="text-slate-700">{s.name}</span>
                                  </label>
                                ))}
                              </div>
                            </>
                          )}
                          <div className="mt-1.5 text-[11px] text-slate-500">
                            {selectedStaff.size} staff assigned
                          </div>
                        </>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
        </div>
        </div>

        <div id="client-records" className="mt-6 scroll-mt-4">
          <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-sm font-bold text-slate-900">Client records</h3>
            <div className="flex flex-wrap items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => openNotificationForm("payment_update")}
                className="inline-flex items-center gap-1.5 rounded-lg border border-blue-200 bg-blue-50 px-3 py-1.5 text-xs font-medium text-blue-700 hover:bg-blue-100"
              >
                <BellRing className="h-3.5 w-3.5" /> Send notification
              </button>
              <button
                type="button"
                onClick={() => {
                  setRecordError(null);
                  setShowWorkDrawer(true);
                }}
                className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-3 py-1.5 text-xs font-medium text-white transition hover:bg-blue-700"
              >
                <Plus className="h-3.5 w-3.5" /> Add work
              </button>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <span className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-[11px] font-semibold text-slate-500">
              Client Base payment
              <span className="ml-1.5 text-xs font-bold text-slate-900">{baseFeeLabel}</span>
            </span>
            <span className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-[11px] font-semibold text-slate-700">
              {billingLabel}
            </span>
            <span className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-[11px] font-semibold text-slate-700">
              {formatPaymentTerms(client?.paymentTerms)}
            </span>
          </div>

          {notificationSent && (
            <div className="mt-3 rounded-lg border border-emerald-200 bg-emerald-50 p-2.5 text-xs text-emerald-800">
              Payment notification sent to {client?.name ?? "the client"}.
            </div>
          )}

          {showNotificationForm && (
            <form
              onSubmit={sendNotification}
              className="mt-3 space-y-2 rounded-xl border border-blue-200 bg-white p-3"
            >
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-xs font-bold text-slate-800">
                  Send payment notification to {client?.name ?? "client"}
                </span>
                <select
                  value={notificationKind}
                  onChange={(e) => openNotificationForm(e.target.value)}
                  className="ml-auto rounded-lg border border-slate-300 px-2 py-1 text-xs outline-none"
                >
                  <option value="payment_update">Payment update</option>
                  <option value="payment_reminder">Payment reminder</option>
                  <option value="payment_received">Payment received</option>
                </select>
              </div>
              <textarea
                value={notificationBody}
                onChange={(e) => setNotificationBody(e.target.value)}
                rows={3}
                maxLength={500}
                className="w-full rounded-lg border border-slate-300 px-2.5 py-2 text-xs outline-none focus:ring-2 focus:ring-blue-500"
              />
              {notificationError && <p className="text-xs text-red-600">{notificationError}</p>}
              <div className="flex items-center gap-2">
                <button
                  type="submit"
                  disabled={sendingNotification || !notificationBody.trim()}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-3 py-1.5 text-xs font-medium text-white disabled:opacity-50"
                >
                  <Send className="h-3.5 w-3.5" />
                  {sendingNotification ? "Sending…" : "Send to client"}
                </button>
                <button
                  type="button"
                  onClick={() => setShowNotificationForm(false)}
                  className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-medium text-slate-700"
                >
                  Cancel
                </button>
                <span className="ml-auto text-[11px] text-slate-400">
                  {notificationBody.length}/500
                </span>
              </div>
            </form>
          )}

          {recordError && (
            <div className="mt-3 rounded-lg border border-red-200 bg-red-50 p-2 text-[11px] text-red-700">
              {recordError}
            </div>
          )}

          <div className="mt-3 grid grid-cols-1 items-start gap-4 xl:grid-cols-2">
            {/* Left panel: editable work details + payment summary */}
            <div className="min-w-0 rounded-xl border border-slate-200 bg-white">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 px-4 py-3">
                <div>
                  <h4 className="text-sm font-bold text-slate-900">Work Details</h4>
                  <p className="text-[11px] text-slate-500">Client work items and payment summary</p>
                </div>
                <span
                  className={`rounded-full px-2 py-0.5 text-[10px] font-bold uppercase ${
                    paymentStatus === "Paid"
                      ? "bg-emerald-100 text-emerald-700"
                      : paymentStatus === "Unpaid"
                        ? "bg-slate-100 text-slate-600"
                        : "bg-amber-100 text-amber-700"
                  }`}
                >
                  {paymentStatus}
                </span>
              </div>

              <div className="p-4">
                <div className="overflow-x-auto rounded-lg border border-slate-200">
                  <table className="w-full min-w-[520px] text-[11px]">
                    <thead className="bg-slate-50 text-[10px] uppercase tracking-wide text-slate-500">
                      <tr>
                        <th className="px-2 py-2 text-left font-semibold">Category</th>
                        <th className="px-2 py-2 text-left font-semibold">Description</th>
                        <th className="px-1.5 py-2 text-right font-semibold">Qty</th>
                        <th className="px-1.5 py-2 text-right font-semibold">Rate</th>
                        <th className="px-1.5 py-2 text-right font-semibold">Disc %</th>
                        <th className="px-1.5 py-2 text-right font-semibold">Tax %</th>
                        <th className="px-2 py-2 text-right font-semibold">Amount</th>
                        <th className="px-1.5 py-2 text-right font-semibold">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {workRecords.length === 0 ? (
                        <tr>
                          <td colSpan={8} className="px-3 py-8 text-center text-slate-400">
                            {loading
                              ? "Loading work details…"
                              : "No work items yet. Use Add Work Item to create one."}
                          </td>
                        </tr>
                      ) : (
                        workRecords.map((r) =>
                          editingWorkId === r.id ? (
                            <Fragment key={r.id}>
                              <tr className="bg-blue-50/60">
                                <td className="px-1.5 py-1.5">
                                  <select
                                    value={workDraft.workCategory}
                                    onChange={(e) =>
                                      setWorkDraft((p) => ({ ...p, workCategory: e.target.value }))
                                    }
                                    className="w-full min-w-[72px] rounded border border-blue-300 bg-white px-1 py-1 text-[11px] outline-none"
                                  >
                                    {WORK_CATEGORIES.map((c) => (
                                      <option key={c} value={c}>
                                        {c}
                                      </option>
                                    ))}
                                  </select>
                                </td>
                                <td className="px-1.5 py-1.5">
                                  <input
                                    value={workDraft.title}
                                    onChange={(e) =>
                                      setWorkDraft((p) => ({ ...p, title: e.target.value }))
                                    }
                                    placeholder="Description"
                                    className="w-full min-w-[76px] rounded border border-blue-300 bg-white px-1.5 py-1 text-[11px] outline-none"
                                  />
                                </td>
                                <td className="px-1.5 py-1.5">
                                  <input
                                    type="number"
                                    min="0"
                                    step="0.001"
                                    value={workDraft.quantity}
                                    onChange={(e) =>
                                      setWorkDraft((p) => ({ ...p, quantity: e.target.value }))
                                    }
                                    className="w-[52px] rounded border border-blue-300 bg-white px-1 py-1 text-right text-[11px] outline-none [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none"
                                  />
                                </td>
                                <td className="px-1.5 py-1.5">
                                  <input
                                    type="number"
                                    min="0"
                                    step="0.001"
                                    value={workDraft.rate}
                                    onChange={(e) =>
                                      setWorkDraft((p) => ({ ...p, rate: e.target.value }))
                                    }
                                    className="w-[68px] rounded border border-blue-300 bg-white px-1 py-1 text-right text-[11px] outline-none [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none"
                                  />
                                </td>
                                <td className="px-1.5 py-1.5">
                                  <input
                                    type="number"
                                    min="0"
                                    max="100"
                                    step="0.1"
                                    value={workDraft.discountPercent}
                                    onChange={(e) =>
                                      setWorkDraft((p) => ({
                                        ...p,
                                        discountPercent: e.target.value,
                                      }))
                                    }
                                    className="w-[46px] rounded border border-blue-300 bg-white px-1 py-1 text-right text-[11px] outline-none [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none"
                                  />
                                </td>
                                <td className="px-1.5 py-1.5">
                                  <input
                                    type="number"
                                    min="0"
                                    max="100"
                                    step="0.1"
                                    value={workDraft.taxPercent}
                                    onChange={(e) =>
                                      setWorkDraft((p) => ({ ...p, taxPercent: e.target.value }))
                                    }
                                    className="w-[42px] rounded border border-blue-300 bg-white px-1 py-1 text-right text-[11px] outline-none [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none"
                                  />
                                </td>
                                <td className="px-2 py-1.5 text-right font-semibold text-slate-900">
                                  {formatMoney(editAmount)}
                                </td>
                                <td className="px-1.5 py-1.5">
                                  <div className="flex justify-end gap-1">
                                    <button
                                      type="button"
                                      onClick={() => saveWorkEdit()}
                                      disabled={savingWork}
                                      title="Save changes"
                                      className="rounded bg-blue-600 p-1.5 text-white hover:bg-blue-700 disabled:opacity-50"
                                    >
                                      <Check className="h-3.5 w-3.5" />
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setEditingWorkId(null);
                                        setWorkError(null);
                                      }}
                                      title="Cancel"
                                      className="rounded border border-slate-300 p-1.5 text-slate-600 hover:bg-slate-100"
                                    >
                                      <X className="h-3.5 w-3.5" />
                                    </button>
                                  </div>
                                </td>
                              </tr>
                              <tr className="bg-blue-50/30">
                                <td colSpan={8} className="px-2 pb-2">
                                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 text-[10px] font-semibold text-slate-500">
                                    <label className="flex items-center gap-1">
                                      Date
                                      <input
                                        type="date"
                                        value={workDraft.recordDate}
                                        onChange={(e) =>
                                          setWorkDraft((p) => ({
                                            ...p,
                                            recordDate: e.target.value,
                                          }))
                                        }
                                        className="rounded border border-blue-200 bg-white px-1.5 py-1 text-[11px] font-normal text-slate-700 outline-none"
                                      />
                                    </label>
                                    <label className="flex items-center gap-1">
                                      Status
                                      <select
                                        value={workDraft.status}
                                        onChange={(e) =>
                                          setWorkDraft((p) => ({ ...p, status: e.target.value }))
                                        }
                                        className="rounded border border-blue-200 bg-white px-1.5 py-1 text-[11px] font-normal text-slate-700 outline-none"
                                      >
                                        {CLIENT_RECORD_STATUSES.map((s) => (
                                          <option key={s} value={s}>
                                            {CLIENT_RECORD_STATUS_LABELS[s]}
                                          </option>
                                        ))}
                                      </select>
                                    </label>
                                    <label className="flex items-center gap-1">
                                      Total disc %
                                      <input
                                        type="number"
                                        min="0"
                                        max="100"
                                        step="0.1"
                                        value={workDraft.overallDiscountPercent}
                                        onChange={(e) =>
                                          setWorkDraft((p) => ({
                                            ...p,
                                            overallDiscountPercent: e.target.value,
                                          }))
                                        }
                                        className="w-14 rounded border border-blue-200 bg-white px-1.5 py-1 text-right text-[11px] font-normal text-slate-700 outline-none [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none"
                                      />
                                    </label>
                                    <label className="flex items-center gap-1">
                                      Total disc KWD
                                      <input
                                        type="number"
                                        min="0"
                                        step="0.001"
                                        value={workDraft.overallDiscountAmount}
                                        onChange={(e) =>
                                          setWorkDraft((p) => ({
                                            ...p,
                                            overallDiscountAmount: e.target.value,
                                          }))
                                        }
                                        className="w-20 rounded border border-blue-200 bg-white px-1.5 py-1 text-right text-[11px] font-normal text-slate-700 outline-none [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none"
                                      />
                                    </label>
                                    {workError && <span className="text-red-600">{workError}</span>}
                                  </div>
                                </td>
                              </tr>
                            </Fragment>
                          ) : (
                            <tr key={r.id}>
                              <td className="px-2 py-1.5 font-medium text-slate-800">
                                {r.workCategory || "—"}
                              </td>
                              <td className="px-2 py-1.5 text-slate-700">{r.title}</td>
                              <td className="px-1.5 py-1.5 text-right">
                                {Number(r.quantity || 0).toFixed(3)}
                              </td>
                              <td className="px-1.5 py-1.5 text-right">
                                {formatMoney(Number(r.rate || 0))}
                              </td>
                              <td className="px-1.5 py-1.5 text-right">
                                {Number(r.discountPercent || 0)}%
                              </td>
                              <td className="px-1.5 py-1.5 text-right">
                                {Number(r.taxPercent || 0)}%
                              </td>
                              <td className="px-2 py-1.5 text-right font-semibold text-slate-900">
                                {formatMoney(Number(r.amount || 0))}
                              </td>
                              <td className="px-1.5 py-1.5">
                                <div className="flex justify-end gap-1">
                                  <button
                                    type="button"
                                    onClick={() => startEditWork(r)}
                                    title="Edit work item"
                                    className="rounded border border-slate-200 p-1.5 text-blue-600 hover:bg-blue-50"
                                  >
                                    <Pencil className="h-3.5 w-3.5" />
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => deleteWork(r)}
                                    disabled={busyRecordId === r.id}
                                    title="Delete work item"
                                    className="rounded border border-slate-200 p-1.5 text-red-600 hover:bg-red-50 disabled:opacity-50"
                                  >
                                    <Trash2 className="h-3.5 w-3.5" />
                                  </button>
                                </div>
                              </td>
                            </tr>
                          )
                        )
                      )}
                    </tbody>
                  </table>
                </div>

                <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setRecordError(null);
                      setShowWorkDrawer(true);
                    }}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-blue-200 bg-blue-50 px-3 py-1.5 text-xs font-medium text-blue-700 hover:bg-blue-100"
                  >
                    <Plus className="h-3.5 w-3.5" /> Add Work Item
                  </button>
                  <div className="flex items-center gap-2 text-[11px] font-semibold text-slate-500">
                    Total Discount
                    <span className="rounded-md bg-slate-100 px-2 py-1 text-xs font-bold text-slate-800">
                      {formatMoney(discountTotal)}
                    </span>
                  </div>
                </div>

                <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2">
                  <div>
                    <div className="mb-1 text-[11px] font-semibold text-slate-600">Notes</div>
                    <div className="min-h-[64px] whitespace-pre-line rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-2 text-[11px] text-slate-600">
                      {client?.internalNotes?.trim() || "Add any notes from Client details…"}
                    </div>
                  </div>
                  <div>
                    <div className="mb-1 text-[11px] font-semibold text-slate-600">Attachments</div>
                    <Link
                      href={`/admin/clients/${id}/reports`}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-2.5 py-2 text-[11px] font-medium text-slate-700 hover:bg-slate-50"
                    >
                      <FileText className="h-3.5 w-3.5 text-blue-600" />
                      Upload / view files
                    </Link>
                  </div>
                </div>

                <div className="ml-auto mt-3 w-full max-w-sm space-y-1 rounded-lg bg-slate-50 p-3 text-xs">
                  <div className="flex justify-between text-slate-600">
                    <span>Subtotal</span>
                    <span className="font-medium text-slate-800">{formatMoney(subtotal)}</span>
                  </div>
                  <div className="flex justify-between text-slate-600">
                    <span>Discount Total</span>
                    <span className="font-medium text-slate-800">−{formatMoney(discountTotal)}</span>
                  </div>
                  <div className="flex justify-between text-slate-600">
                    <span>Tax Total</span>
                    <span className="font-medium text-slate-800">{formatMoney(taxTotal)}</span>
                  </div>
                  {baseFeeValue > 0 && (
                    <div className="flex justify-between text-slate-600">
                      <span>Monthly base fee</span>
                      <span className="font-medium text-slate-800">{formatMoney(baseFeeValue)}</span>
                    </div>
                  )}
                  <div className="flex justify-between border-t border-slate-200 pt-1.5 text-sm font-bold text-slate-900">
                    <span>Grand Total</span>
                    <span>{formatMoney(payableTotal)}</span>
                  </div>
                  <div className="flex justify-between text-emerald-700">
                    <span>Amount Paid</span>
                    <span className="font-semibold">{formatMoney(amountPaid)}</span>
                  </div>
                  <div className="flex justify-between font-semibold text-amber-700">
                    <span>Balance Due</span>
                    <span>{formatMoney(balanceDue)}</span>
                  </div>
                  <div className="flex items-center justify-between pt-1">
                    <span className="text-slate-500">Payment Status</span>
                    <span
                      className={`rounded-full px-2 py-0.5 text-[10px] font-bold uppercase ${
                        paymentStatus === "Paid"
                          ? "bg-emerald-100 text-emerald-700"
                          : paymentStatus === "Unpaid"
                            ? "bg-slate-200 text-slate-600"
                            : "bg-amber-100 text-amber-700"
                      }`}
                    >
                      {paymentStatus}
                    </span>
                  </div>
                </div>

                <form onSubmit={addPayment} className="mt-3 rounded-lg border border-slate-200 p-3">
                  <div className="flex flex-wrap items-end gap-2">
                    <div className="min-w-[140px] flex-1">
                      <label className="mb-1 block text-[11px] font-semibold text-slate-600">
                        Amount Received
                      </label>
                      <div className="flex overflow-hidden rounded-lg border border-slate-300">
                        <input
                          type="number"
                          min="0"
                          step="0.001"
                          value={payDraft.amount}
                          onChange={(e) => setPayDraft((p) => ({ ...p, amount: e.target.value }))}
                          className="min-w-0 flex-1 px-2.5 py-1.5 text-xs outline-none"
                        />
                        <span className="border-l border-slate-200 bg-slate-50 px-2 py-1.5 text-[11px] font-semibold text-slate-500">
                          KWD
                        </span>
                      </div>
                    </div>
                    <div>
                      <label className="mb-1 block text-[11px] font-semibold text-slate-600">Date</label>
                      <input
                        type="date"
                        value={payDraft.recordDate}
                        onChange={(e) =>
                          setPayDraft((p) => ({ ...p, recordDate: e.target.value }))
                        }
                        className="rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs outline-none"
                      />
                    </div>
                    <select
                      value={payDraft.status}
                      onChange={(e) => setPayDraft((p) => ({ ...p, status: e.target.value }))}
                      className="rounded-lg border border-slate-300 px-2 py-1.5 text-xs outline-none"
                    >
                      <option value="paid">Paid</option>
                      <option value="partial">Partial</option>
                      <option value="advanced">Advanced</option>
                    </select>
                    <button
                      type="submit"
                      disabled={savingPayment}
                      className="rounded-lg bg-blue-600 px-4 py-1.5 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-50"
                    >
                      {savingPayment ? "Saving…" : "Pay"}
                    </button>
                  </div>
                  {paymentError && <p className="mt-2 text-xs text-red-600">{paymentError}</p>}
                </form>
              </div>
            </div>

            {/* Right panel: live invoice preview */}
            <div className="min-w-0 rounded-xl border border-slate-200 bg-white">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 px-4 py-3">
                <div className="flex items-center gap-2">
                  {activeInvoice ? (
                    <button
                      type="button"
                      onClick={() => setShowInvoicePreview((v) => !v)}
                      title={showInvoicePreview ? "Hide invoice preview" : "Show invoice preview"}
                      aria-label={showInvoicePreview ? "Hide invoice preview" : "Show invoice preview"}
                      aria-expanded={showInvoicePreview}
                      className="rounded-md p-1 text-blue-600 hover:bg-blue-50"
                    >
                      {showInvoicePreview ? (
                        <Eye className="h-4 w-4" />
                      ) : (
                        <EyeOff className="h-4 w-4" />
                      )}
                    </button>
                  ) : (
                    <EyeOff className="h-4 w-4 text-slate-300" />
                  )}
                  <h4 className="text-sm font-bold text-slate-900">Invoice Preview</h4>
                </div>
                <div className="flex items-center gap-2">
                  {monthInvoices.length > 1 && (
                    <select
                      value={activeInvoice?.id ?? ""}
                      onChange={(e) => setActiveInvoiceId(e.target.value)}
                      className="rounded-lg border border-slate-300 px-2 py-1 text-[11px] outline-none"
                    >
                      {monthInvoices.map((inv) => (
                        <option key={inv.id} value={inv.id}>
                          {inv.invoiceNo}
                        </option>
                      ))}
                    </select>
                  )}
                  <Link
                    href="/admin/billing"
                    className="text-[11px] font-semibold text-blue-700 hover:underline"
                  >
                    View all in Billing →
                  </Link>
                </div>
              </div>
              <div className="p-4">
                {invoiceError && (
                  <p className="mb-2 rounded-lg bg-red-50 p-2 text-[11px] text-red-700">
                    {invoiceError}
                  </p>
                )}
                {activeInvoice ? (
                  showInvoicePreview ? (
                    <InvoicePreviewCard
                      invoice={{ ...activeInvoice, clientAddress: client?.address }}
                      compact
                    />
                  ) : (
                    <div className="rounded-xl border border-dashed border-slate-300 px-4 py-8 text-center">
                      <p className="text-xs font-medium text-slate-600">Invoice preview hidden.</p>
                      <button
                        type="button"
                        onClick={() => setShowInvoicePreview(true)}
                        className="mt-2 rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                      >
                        Show invoice
                      </button>
                    </div>
                  )
                ) : (
                  <div className="rounded-xl border border-dashed border-slate-300 px-4 py-10 text-center">
                    <p className="text-xs font-medium text-slate-600">
                      {loading ? "Loading invoice…" : "No monthly invoice yet."}
                    </p>
                    {!loading && (
                      <button
                        type="button"
                        onClick={generateMonthInvoice}
                        disabled={invoiceBusy === "new"}
                        className="mt-2 rounded-lg bg-blue-600 px-3 py-1.5 text-xs font-medium text-white disabled:opacity-50"
                      >
                        {invoiceBusy === "new" ? "Generating…" : "Generate this month"}
                      </button>
                    )}
                  </div>
                )}

                <div className="mt-3 flex flex-wrap items-center justify-end gap-2">
                  {activeInvoice && (
                    <Link
                      href={`/admin/billing/invoices/${activeInvoice.id}`}
                      className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                    >
                      Open / Print
                    </Link>
                  )}
                  {activeInvoice?.status === "open" && (
                    <button
                      type="button"
                      disabled={invoiceBusy === activeInvoice.id}
                      onClick={() => workInvoiceAction(activeInvoice.id, "close")}
                      className="rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-emerald-700 disabled:opacity-50"
                    >
                      {invoiceBusy === activeInvoice.id ? "Saving…" : "Complete invoice"}
                    </button>
                  )}
                  {activeInvoice?.status === "closed" && (
                    <button
                      type="button"
                      disabled={invoiceBusy === activeInvoice.id}
                      onClick={() => workInvoiceAction(activeInvoice.id, "send")}
                      className="rounded-lg bg-blue-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-blue-700 disabled:opacity-50"
                    >
                      {invoiceBusy === activeInvoice.id ? "Sending…" : "Save & Send Notification"}
                    </button>
                  )}
                  {(activeInvoice?.status === "closed" || activeInvoice?.status === "sent") && (
                    <button
                      type="button"
                      disabled={invoiceBusy === activeInvoice.id}
                      onClick={() => workInvoiceAction(activeInvoice.id, "reopen")}
                      className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
                    >
                      Reopen
                    </button>
                  )}
                </div>
              </div>
            </div>
          </div>

          <div className="mt-4 grid grid-cols-1 items-start gap-4 lg:grid-cols-2">
            <div className="rounded-xl border border-slate-200 bg-white p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h4 className="text-sm font-bold text-slate-900">Auto payment reminder</h4>
                  <p className="text-[11px] text-slate-500">
                    Remind this client a chosen number of days before the due date.
                  </p>
                </div>
                <label className="flex items-center gap-2 text-xs font-medium text-slate-700">
                  <input
                    type="checkbox"
                    checked={reminderEnabled}
                    onChange={(e) => setReminderEnabled(e.target.checked)}
                    className="h-4 w-4 accent-blue-600"
                  />
                  Enabled
                </label>
              </div>
              <form onSubmit={saveReminder} className="mt-3 flex flex-wrap items-end gap-2">
                <div>
                  <label className="mb-1 block text-[11px] font-semibold text-slate-700">
                    Days before due date
                  </label>
                  <select
                    value={reminderDays}
                    onChange={(e) => setReminderDays(Number(e.target.value))}
                    className="rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs outline-none"
                  >
                    {[1, 2, 3, 5, 7, 10, 15, 30].map((d) => (
                      <option key={d} value={d}>
                        {d} day{d === 1 ? "" : "s"}
                      </option>
                    ))}
                  </select>
                </div>
                <button
                  type="submit"
                  disabled={savingReminder}
                  className="rounded-lg bg-blue-600 px-3 py-1.5 text-xs font-medium text-white disabled:opacity-50"
                >
                  {savingReminder ? "Saving…" : "Save reminder"}
                </button>
                <div className="ml-auto text-[11px] text-slate-500">
                  {dueDate ? `Due ${dueDate.toISOString().slice(0, 10)}` : "Due date unavailable"}
                  {reminderDate ? ` · Reminder ${reminderDate.toISOString().slice(0, 10)}` : ""}
                  {reminder?.lastSentKey ? ` · Last sent ${reminder.lastSentKey}` : ""}
                </div>
              </form>
              {reminderError && <p className="mt-2 text-xs text-red-600">{reminderError}</p>}
            </div>

            <div className="rounded-xl border border-slate-200 bg-white p-4">
              <h4 className="mb-2 text-sm font-bold text-slate-900">Payment notifications</h4>
              {notificationRecords.length === 0 ? (
                <p className="py-4 text-center text-xs text-slate-400">
                  {loading ? "Loading notifications…" : "No notifications sent yet."}
                </p>
              ) : (
                <div className="max-h-52 divide-y divide-slate-100 overflow-y-auto">
                  {notificationRecords.map((r) => (
                    <div key={r.id} className="py-2">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-semibold text-slate-800">{r.title}</span>
                        <span className="text-[11px] text-slate-400">
                          {r.createdAt ? new Date(r.createdAt).toLocaleString() : "—"}
                        </span>
                      </div>
                      {r.description && (
                        <p className="mt-0.5 whitespace-pre-line text-[11px] text-slate-500">
                          {r.description}
                        </p>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>

          <div className="mt-4 rounded-xl border border-slate-200 bg-white p-3">
            <div className="mb-1 flex items-center justify-between gap-2">
              <h4 className="text-sm font-bold text-slate-900">Payments</h4>
              <span className="text-[11px] text-slate-500">
                {paymentRecords.length} record{paymentRecords.length === 1 ? "" : "s"}
              </span>
            </div>
            {paymentRecords.length === 0 ? (
              <p className="py-6 text-center text-xs text-slate-400">
                {loading ? "Loading payments…" : "No payments recorded yet."}
              </p>
            ) : (
              <div className="divide-y divide-slate-100">
                {paymentRecords.map((r) => (
                  <div key={r.id} className="flex items-center justify-between gap-3 py-2">
                    <div className="min-w-0">
                      <div className="truncate text-xs font-semibold text-slate-800">
                        {r.title}
                      </div>
                      <div className="text-[11px] text-slate-500">
                        {r.recordDate || "—"} ·{" "}
                        {CLIENT_RECORD_STATUS_LABELS[r.status] ?? r.status}
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="text-xs font-bold text-slate-900">
                        {formatMoney(Number(r.amount || 0))}
                      </span>
                      <button
                        type="button"
                        onClick={() => deleteRecord(r.id)}
                        disabled={busyRecordId === r.id}
                        title="Delete payment"
                        className="rounded border border-red-200 p-1.5 text-red-600 hover:bg-red-50 disabled:opacity-50"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        <h3 className="mt-6 mb-2 text-sm font-bold text-slate-900">Client reports</h3>
        <div className="space-y-2">
          {reports.length === 0 ? (
            <div className="rounded-lg border border-dashed border-slate-300 bg-white px-4 py-6 text-center">
              <p className="text-sm font-medium text-slate-600">
                {loading ? "Loading reports…" : "No reports shared yet."}
              </p>
              {!loading && (
                <p className="mt-1 text-xs text-slate-400">
                  Staff uploads against this client land here.
                </p>
              )}
            </div>
          ) : (
            reports.map((rep: any) => (
              <ReportFileCard
                key={rep.id}
                fileName={rep.fileName}
                meta={`${rep.outlet?.name || "No outlet"} · ${
                  rep.createdAt
                    ? new Date(rep.createdAt).toLocaleDateString("en-GB", {
                        day: "2-digit",
                        month: "short",
                        year: "numeric",
                      })
                    : ""
                }`}
                viewing={fetchingUrl === rep.id}
                deleting={reportDeletingId === rep.id}
                onView={() => openReport(rep)}
                onDownload={() => openReport(rep, true)}
                onDelete={() => {
                  setReportDeleteError(null);
                  setReportDeleteTarget(rep);
                }}
              />
            ))
          )}
        </div>
        {reportsCapped && (
          <Link
            href={`/admin/clients/${id}/reports`}
            className="mt-2 inline-block text-xs text-blue-600 hover:underline"
          >
            View all reports →
          </Link>
        )}
      </div>
      <PaymentTermDialog
        open={paymentTermDialogOpen}
        name={paymentTermName}
        days={profileDraft.paymentTermsRows.find((r) => r.unit === "days")?.amount || ""}
        onSave={({ name, days }) => {
          setPaymentTermName(name);
          setProfileDraft((p) => ({
            ...p,
            paymentTerms: "custom",
            paymentTermsRows: [{ amount: String(days), unit: "days" }],
          }));
          setPaymentTermDialogOpen(false);
        }}
        onClose={() => setPaymentTermDialogOpen(false)}
      />
      <ReportDeleteDialog
        report={reportDeleteTarget}
        busy={reportDeletingId !== null}
        error={reportDeleteError}
        onCancel={() => {
          if (reportDeletingId) return;
          setReportDeleteTarget(null);
          setReportDeleteError(null);
        }}
        onConfirm={confirmReportDelete}
      />
      <WorkDetailsDrawer
        clientId={id}
        open={showWorkDrawer}
        onClose={() => setShowWorkDrawer(false)}
        onSaved={load}
        savedGrandTotal={payableTotal}
        amountPaid={paidTotal}
      />
    </AppShell>
  );
}
