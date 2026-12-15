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
  Search,
  Send,
  Settings2,
  Store,
  Trash2,
  X,
} from "lucide-react";
import AppShell from "@/components/AppShell";
import PaymentTermDialog from "@/components/PaymentTermDialog";
import WorkRowEditor, { emptyWorkRow, type WorkRowDraft } from "@/components/WorkRowEditor";
import InvoicePreviewCard from "@/components/InvoicePreviewCard";
import ReportDeleteDialog from "@/components/ReportDeleteDialog";
import ReportFileCard from "@/components/ReportFileCard";
import { isReceivedPayment } from "@/lib/client-records";
import { computeDueDate } from "@/lib/payment-due";
import { billMonthFor, billingCycleLabel } from "@/lib/billing-cycle";
import { allocatePaymentsAcrossMonths } from "@/lib/payment-allocation";
import { shareOrDownloadInvoicePdf } from "@/lib/invoice-pdf";
import {
  BILLING_TYPE_LABELS,
  BUSINESS_TYPE_LABELS,
  CLIENT_STATUS_LABELS,
  billingTypeLabel,
  formatPaymentTerms,
  isPresetPrimaryService,
  PAYMENT_TERMS_LABELS,
  PRIMARY_SERVICE_LABELS,
  primaryServiceLabel,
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

/** Client money is booked in KWD with three decimals. */
function formatMoney(value: number) {
  const safe = Number.isFinite(value) ? value : 0;
  return `${safe.toLocaleString("en-US", { maximumFractionDigits: 3 })} KWD`;
}

/** Short, readable day used by the work table (e.g. 26 Nov 2026). */
function formatDay(value?: string | null) {
  if (!value) return "—";
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return value;
  return d.toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" });
}

/** "2026-12" -> "Dec 2026", used by the work-details month filter. */
function monthLabel(billMonth: string) {
  const [year, month] = billMonth.split("-").map(Number);
  if (!year || !month) return billMonth;
  return new Date(Date.UTC(year, month - 1, 1)).toLocaleDateString("en-GB", {
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  });
}

/** Work-money columns summed once so the all-time and month views agree. */
function sumWorkRows(rows: any[]) {
  let subtotal = 0;
  let discount = 0;
  let tax = 0;
  let total = 0;
  for (const r of rows) {
    const base = Number(r.quantity || 0) * Number(r.rate || 0);
    const amount = Number(r.amount || 0);
    total += amount;
    if (base <= 0) {
      subtotal += amount;
      continue;
    }
    subtotal += base;
    const lineDiscount = (base * Number(r.discountPercent || 0)) / 100;
    discount +=
      lineDiscount +
      ((base - lineDiscount) * Number(r.overallDiscountPercent || 0)) / 100 +
      Number(r.overallDiscountAmount || 0);
    tax += ((base - lineDiscount) * Number(r.taxPercent ?? 0)) / 100;
  }
  return { subtotal, discount, tax, total };
}

/** Paid / partially paid / unpaid, shared by the panel and the invoice. */
function paymentStatusFor(payable: number, paid: number) {
  if (payable <= 0) return paid > 0 ? "Advance Paid" : "Unpaid";
  if (paid > payable + 0.0005) return "Advance Paid";
  if (paid >= payable - 0.0005) return "Paid";
  return paid > 0 ? "Partially Paid" : "Unpaid";
}

/** Payments table money: KWD 45.00, keeping fils when the row has them. */
function tableMoney(value: number) {
  const safe = Number.isFinite(value) ? value : 0;
  return `KWD ${safe.toLocaleString("en-US", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 3,
  })}`;
}

/** Table status chips keep the billing screen's green / amber / rose tones. */
const PAY_STATUS_CHIP: Record<string, string> = {
  Paid: "bg-emerald-100 text-emerald-700",
  "Advance Paid": "bg-sky-100 text-sky-700",
  "Partially Paid": "bg-amber-100 text-amber-700",
  "Not Paid": "bg-rose-100 text-rose-700",
};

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
    feeTiming: "after_work" as "before_work" | "after_work",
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
  // Work Details month filter: "" follows the invoice on screen, "all" shows
  // every month, otherwise a "YYYY-MM" bill month.
  const [workMonth, setWorkMonth] = useState("");
  // Payments table filters: All / Paid / Not Paid / Partially Paid, sort and
  // invoice search, mirroring the billing screen.
  const [payFilter, setPayFilter] = useState<"All" | "Paid" | "Advance Paid" | "Not Paid" | "Partially Paid">("All");
  const [paySort, setPaySort] = useState("date_desc");
  const [paySearch, setPaySearch] = useState("");
  const [expandedPayMonth, setExpandedPayMonth] = useState<string | null>(null);
  // Work Details and Invoice Preview stay collapsed until their card is clicked.
  const [openRecordPanel, setOpenRecordPanel] = useState<"work" | null>(null);
  const [invoiceBusy, setInvoiceBusy] = useState<string | null>(null);
  const [invoiceError, setInvoiceError] = useState<string | null>(null);
  // Desktop PDF share: wa.me cannot attach files, so show which file to attach.
  const [whatsappPdf, setWhatsappPdf] = useState<
    Awaited<ReturnType<typeof shareOrDownloadInvoicePdf>>
  >(null);
  const [recordError, setRecordError] = useState<string | null>(null);
  const [busyRecordId, setBusyRecordId] = useState<string | null>(null);
  // New work lines are edited inline in the table, exactly like an existing row.
  const [addingWork, setAddingWork] = useState(false);

  // Client Records doubles as the old Payment page: work details, payments,
  // notifications and the automatic reminder all live in this one section.
  const [savingPayment, setSavingPayment] = useState(false);
  const [paymentError, setPaymentError] = useState<string | null>(null);
  // Base service fee is editable from the work details totals, not just the
  // client profile dialog.
  const [baseFeeDraft, setBaseFeeDraft] = useState("0");
  const [editingBaseFee, setEditingBaseFee] = useState(false);
  const [savingBaseFee, setSavingBaseFee] = useState(false);
  const [baseFeeError, setBaseFeeError] = useState<string | null>(null);
  const [payDraft, setPayDraft] = useState({
    title: "",
    amount: "0",
    recordDate: "",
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
  const [workDraft, setWorkDraft] = useState<WorkRowDraft>(() => emptyWorkRow());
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
      feeTiming: client.feeTiming === "before_work" ? "before_work" : "after_work",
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
          primaryService: profileDraft.primaryService.trim() || "other",
          serviceStartDate: profileDraft.serviceStartDate || null,
          status: profileDraft.status,
          billingType:
            profileDraft.billingType === "custom"
              ? profileDraft.billingTypeText.trim() || "custom"
              : profileDraft.billingType,
          billingCycleDay: (() => {
            const day = Number(profileDraft.billingCycleDay);
            if (!profileDraft.billingCycleDay || !Number.isFinite(day)) return null;
            return Math.min(28, Math.max(1, Math.floor(day)));
          })(),
          baseFee: feeNumber,
          feeTiming: profileDraft.feeTiming,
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

  async function sendWhatsAppInvoice(inv: any) {
    if (!inv) return;
    const digits = String(client?.phone || "").replace(/\D/g, "");
    if (!digits) {
      setInvoiceError("Client phone number is not set. Add it in Client details first.");
      return;
    }
    setInvoiceError(null);
    const total = Number(inv.total || 0);
    const paid = Number(inv.amountPaid || 0);
    const due = Number(inv.balanceDue || 0);
    const adv = Number(inv.advanceBalance || 0);
    const timing =
      client?.feeTiming === "before_work" ? "Pay Before Work" : "Pay After Work";
    const summary = [
      `Hello ${client?.name || ""},`,
      `Invoice: ${inv.invoiceNo} (${inv.periodStart} – ${inv.periodEnd})`,
      `Payment Timing: ${timing}`,
      `Total: ${formatMoney(total)}`,
      `Paid: ${formatMoney(paid)}`,
      adv > 0 ? `Advance: ${formatMoney(adv)}` : `Balance Due: ${formatMoney(due)}`,
      "Please find the attached invoice PDF and settle as per your payment terms.",
    ].join("\n");
    const pdfInvoice = {
      ...inv,
      clientName: inv.clientName || client?.name || "Client",
      clientAddress: inv.clientAddress ?? client?.address ?? null,
      primaryService: inv.primaryService ?? client?.primaryService ?? null,
      feeTiming: inv.feeTiming ?? client?.feeTiming ?? "after_work",
    };
    const pdf = await shareOrDownloadInvoicePdf(pdfInvoice, digits, summary);
    // null means the phone's native share sheet handled the PDF itself.
    setWhatsappPdf(pdf);
  }

  async function sendManualInvoiceNotification(inv: any) {
    if (!inv) return;
    if (!confirm(`Send manual notification for ${inv.invoiceNo}?`)) return;
    setInvoiceBusy(inv.id);
    setInvoiceError(null);
    try {
      const total = Number(inv.total || 0);
      const paid = Number(inv.amountPaid || 0);
      const due = Number(inv.balanceDue || 0);
      const adv = Number(inv.advanceBalance || 0);
      const summary =
        adv > 0
          ? `Total ${formatMoney(total)} · Paid ${formatMoney(paid)} · Advance ${formatMoney(adv)}.`
          : `Total ${formatMoney(total)} · Paid ${formatMoney(paid)} · Balance Due ${formatMoney(due)}.`;
      const body = `Invoice ${inv.invoiceNo} (${inv.periodStart} – ${inv.periodEnd}): ${summary} Please review and settle as per your payment terms.`;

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
          title: `Manual notification sent (${inv.invoiceNo})`,
          amount: Number(due.toFixed(3)),
          status: "completed",
          description: body.slice(0, 2000),
        }),
      });
      if (!recordRes.ok) {
        const d = await recordRes.json().catch(() => ({}));
        throw new Error(d.error || "Notification sent, but the record could not be saved.");
      }
      setNotificationSent(true);
      await load();
    } catch (err: any) {
      setInvoiceError(err.message || "Could not send manual notification.");
    } finally {
      setInvoiceBusy(null);
    }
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
          // Every entry from this form is money actually received; the
          // paid/partial/advanced choice was removed on purpose.
          status: "paid",
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "Could not save payment.");
      setPayDraft({ title: "", amount: "0", recordDate: "" });
      await load();
    } catch (err: any) {
      setPaymentError(err.message || "Could not save payment.");
    } finally {
      setSavingPayment(false);
    }
  }

  /** Inline save for the monthly base service fee shown in the work totals. */
  async function saveBaseFee() {
    const value = Number(baseFeeDraft);
    if (!Number.isFinite(value) || value < 0) {
      setBaseFeeError("Base service fee must be 0 or more.");
      return;
    }
    setSavingBaseFee(true);
    setBaseFeeError(null);
    try {
      const res = await fetch(`/api/clients/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ baseFee: value }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "Could not save base service fee.");
      setClient((prev: any) => (prev ? { ...prev, ...data.client } : prev));
      setEditingBaseFee(false);
      await load();
    } catch (err: any) {
      setBaseFeeError(err.message || "Could not save base service fee.");
    } finally {
      setSavingBaseFee(false);
    }
  }

  function startEditWork(r: any) {
    setAddingWork(false);
    setEditingWorkId(r.id);
    setWorkDraft({
      workCategory: r.workCategory || "Accounting",
      title: r.title || "",
      quantity: String(r.quantity ?? 0),
      rate: String(r.rate ?? 0),
      discountPercent: String(r.discountPercent ?? 0),
      overallDiscountPercent: String(r.overallDiscountPercent ?? 0),
      overallDiscountAmount: String(r.overallDiscountAmount ?? 0),
      overallDiscountMode: Number(r.overallDiscountAmount ?? 0) > 0 ? "amount" : "percent",
      taxPercent: String(r.taxPercent ?? 0),
      recordDate: r.recordDate || "",
      status: r.status || "active",
    });
    setWorkError(null);
  }

  // New rows reuse the same inline editor as edit mode, so adding work never
  // opens the old side panel.
  function startAddWork() {
    setRecordError(null);
    setEditingWorkId(null);
    setWorkDraft(emptyWorkRow());
    setWorkError(null);
    setAddingWork(true);
  }

  function cancelWorkRow() {
    setAddingWork(false);
    setEditingWorkId(null);
    setWorkError(null);
    setWorkDraft(emptyWorkRow());
  }

  const editBase = Number(workDraft.quantity || 0) * Number(workDraft.rate || 0);
  const editDiscount = (editBase * Number(workDraft.discountPercent || 0)) / 100;
  const editNet = Math.max(0, editBase - editDiscount);
  const editOverall =
    workDraft.overallDiscountMode === "amount"
      ? Number(workDraft.overallDiscountAmount || 0)
      : (editNet * Number(workDraft.overallDiscountPercent || 0)) / 100;
  const editAmount =
    Math.max(0, editNet - editOverall) + (editNet * Number(workDraft.taxPercent || 0)) / 100;

  async function saveWorkRow(e?: React.FormEvent) {
    e?.preventDefault();
    if (!addingWork && !editingWorkId) return;
    setSavingWork(true);
    setWorkError(null);
    try {
      const line = {
        title: workDraft.title.trim() || "Work item",
        workCategory: workDraft.workCategory,
        quantity: Number(workDraft.quantity) || 0,
        rate: Number(workDraft.rate) || 0,
        discountPercent: Number(workDraft.discountPercent) || 0,
        overallDiscountPercent:
          workDraft.overallDiscountMode === "percent"
            ? Number(workDraft.overallDiscountPercent) || 0
            : 0,
        overallDiscountAmount:
          workDraft.overallDiscountMode === "amount"
            ? Number(workDraft.overallDiscountAmount) || 0
            : 0,
        taxPercent: Number(workDraft.taxPercent) || 0,
        amount: Number(editAmount.toFixed(3)),
        recordDate: workDraft.recordDate || null,
        status: workDraft.status,
      };
      const res = await fetch(
        addingWork ? "/api/client-records" : `/api/client-records/${editingWorkId}`,
        {
          method: addingWork ? "POST" : "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(addingWork ? { clientId: id, type: "service", ...line } : line),
        }
      );
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(
          data.error || (addingWork ? "Could not add work item." : "Could not update work item.")
        );
      }
      setAddingWork(false);
      setEditingWorkId(null);
      setWorkDraft(emptyWorkRow());
      await load();
    } catch (err: any) {
      setWorkError(
        err.message || (addingWork ? "Could not add work item." : "Could not update work item.")
      );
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

  async function deleteSinglePayment(paymentId: string) {
    if (!confirm("Delete this payment?")) return;
    setRecordError(null);
    setBusyRecordId(paymentId);
    try {
      const res = await fetch(`/api/client-records/${paymentId}`, { method: "DELETE" });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "Failed to delete payment");
      setRecords((prev) => prev.filter((r) => r.id !== paymentId));
    } catch (err: any) {
      setRecordError(err.message || "Failed to delete payment");
    } finally {
      setBusyRecordId(null);
    }
  }

  async function deleteMonthPayments(billMonth: string, payments: any[]) {
    if (payments.length === 0) return;
    const msg =
      payments.length === 1
        ? "Delete this payment?"
        : `Delete all ${payments.length} payments for ${monthLabel(billMonth)}?`;
    if (!confirm(msg)) return;
    setRecordError(null);
    setBusyRecordId(billMonth);
    const deletedIds = new Set<string>();
    try {
      for (const p of payments) {
        const res = await fetch(`/api/client-records/${p.id}`, { method: "DELETE" });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(data.error || "Failed to delete payment");
        deletedIds.add(p.id);
      }
    } catch (err: any) {
      setRecordError(err.message || "Failed to delete payment");
    } finally {
      if (deletedIds.size > 0) {
        setRecords((prev) => prev.filter((r) => !deletedIds.has(r.id)));
      }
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

  // Keep the inline fee input in sync with the saved client value.
  useEffect(() => {
    setBaseFeeDraft(String(client?.baseFee ?? "0"));
  }, [client?.baseFee]);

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
  const advanceTotal = Math.max(0, amountPaid - payableTotal);
  const paymentStatus = paymentStatusFor(payableTotal, amountPaid);

  const activeInvoice =
    monthInvoices.find((inv) => inv.id === activeInvoiceId) ?? monthInvoices[0] ?? null;

  // Work Details shows one bill month at a time (default: the invoice on
  // screen) so its rows and totals line up with the invoice document.
  const workMonths = Array.from(
    new Set(
      [
        ...workRecords.map((r) => billMonthFor(r.recordDate || r.createdAt, client?.billingCycleDay)),
        ...monthInvoices.map((inv) => inv.billMonth),
      ].filter(Boolean) as string[]
    )
  ).sort();
  const panelMonth =
    workMonth === "all" ? null : workMonth || activeInvoice?.billMonth || null;
  const panelWorkRecords = panelMonth
    ? workRecords.filter(
        (r) => billMonthFor(r.recordDate || r.createdAt, client?.billingCycleDay) === panelMonth
      )
    : workRecords;
  const panelTotals = sumWorkRows(panelWorkRecords);
  const panelPaidTotal = panelMonth
    ? paymentRecords
        .filter(
          (r) =>
            isReceivedPayment(r.status) &&
            billMonthFor(r.recordDate || r.createdAt, client?.billingCycleDay) === panelMonth
        )
        .reduce((sum, r) => sum + Number(r.amount || 0), 0)
    : paidTotal;
  const panelPayableTotal = panelTotals.total + baseFeeValue;
  const panelBalanceDue = Math.max(0, panelPayableTotal - panelPaidTotal);
  const panelPaymentStatus = paymentStatusFor(panelPayableTotal, panelPaidTotal);

  // Payments table: one row per bill month so the invoice number, total and
  // status line up with the document instead of repeating a row per payment.
  const paymentAllocations = allocatePaymentsAcrossMonths(
    workMonths.map((month) => {
      const invoice = monthInvoices.find((inv) => inv.billMonth === month) ?? null;
      const monthWork = workRecords.filter(
        (r) => billMonthFor(r.recordDate || r.createdAt, client?.billingCycleDay) === month
      );
      const monthPayments = paymentRecords.filter(
        (p) =>
          isReceivedPayment(p.status) &&
          billMonthFor(p.recordDate || p.createdAt, client?.billingCycleDay) === month
      );
      const total =
        invoice && invoice.status !== "open"
          ? Number(invoice.total || 0)
          : sumWorkRows(monthWork).total + baseFeeValue;
      const directPaid = monthPayments.reduce((sum, p) => sum + Number(p.amount || 0), 0);
      return { billMonth: month, total, directPaid };
    })
  );

  // Invoice and panel must show the same overpayment. Prefer the month's
  // allocation (it includes carry-in); fall back to direct payments for the
  // "all months" view where there is no single allocation.
  const panelAdvanceBalance =
    (panelMonth ? paymentAllocations.get(panelMonth)?.advanceOut ?? 0 : advanceTotal) ||
    Math.max(0, panelPaidTotal - panelPayableTotal);

  const paymentTableRows = workMonths.map((month) => {
    const invoice = monthInvoices.find((inv) => inv.billMonth === month) ?? null;
    const monthPayments = paymentRecords.filter(
      (p) =>
        isReceivedPayment(p.status) &&
        billMonthFor(p.recordDate || p.createdAt, client?.billingCycleDay) === month
    );
    const alloc = paymentAllocations.get(month);
    const total = alloc?.total ?? 0;
    const paid = alloc?.effectivePaid ?? 0;
    const carryIn = alloc?.carryIn ?? 0;
    const advanceOut = alloc?.advanceOut ?? 0;
    const rowBalanceDue = alloc?.balanceDue ?? 0;
    const rawStatus = alloc?.status ?? "Unpaid";
    const paymentDays = monthPayments
      .map((p) => (p.recordDate || p.createdAt || "").slice(0, 10))
      .filter(Boolean)
      .sort();
    return {
      invoiceId: (invoice?.id as string | undefined) ?? null,
      invoiceNo: (invoice?.invoiceNo as string | undefined) ?? null,
      billMonth: month,
      date: paymentDays[paymentDays.length - 1] || (carryIn > 0 ? "Advance" : "—"),
      total,
      paid,
      carryIn,
      advanceOut,
      balanceDue: rowBalanceDue,
      status: rawStatus === "Unpaid" ? "Not Paid" : rawStatus,
      payments: monthPayments as any[],
    };
  });

  const payQuery = paySearch.trim().toLowerCase();
  const visiblePaymentRows = paymentTableRows
    .filter(
      (r) =>
        (payFilter === "All" || r.status === payFilter) &&
        (!payQuery ||
          (r.invoiceNo ?? "").toLowerCase().includes(payQuery) ||
          monthLabel(r.billMonth).toLowerCase().includes(payQuery))
    )
    .sort((a, b) => {
      if (paySort === "paid") return b.paid - a.paid;
      if (paySort === "date_asc") return a.billMonth.localeCompare(b.billMonth);
      return b.billMonth.localeCompare(a.billMonth);
    });

  // A custom cycle is stored as the typed text (e.g. "3 months 15 days"),
  // so show it as-is instead of falling back to "Monthly".
  const billingLabel = billingTypeLabel(client?.billingType) || "Monthly";
  // The base fee line is named after the client's primary service.
  const serviceName = primaryServiceLabel(client?.primaryService);
  const baseFeeLabel = serviceName ? `${serviceName} Fee` : "Base Service Fee";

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

  // The cut-off repeats every month, so only the day of month is stored.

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
                    value={
                      isPresetPrimaryService(profileDraft.primaryService)
                        ? profileDraft.primaryService
                        : "other"
                    }
                    onChange={(e) =>
                      setProfileDraft((p) => ({
                        ...p,
                        // Choosing "Other" clears the box so the typed text shows.
                        primaryService: e.target.value === "other" ? "" : e.target.value,
                      }))
                    }
                    className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs outline-none focus:ring-2 focus:ring-blue-500"
                  >
                    {PRIMARY_SERVICES.map((v) => (
                      <option key={v} value={v}>{PRIMARY_SERVICE_LABELS[v]}</option>
                    ))}
                  </select>
                  {!isPresetPrimaryService(profileDraft.primaryService) && (
                    <input
                      value={profileDraft.primaryService}
                      onChange={(e) =>
                        setProfileDraft((p) => ({ ...p, primaryService: e.target.value }))
                      }
                      placeholder="Type your service"
                      aria-label="Primary service (other)"
                      className="mt-1.5 w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs outline-none focus:ring-2 focus:ring-blue-500"
                    />
                  )}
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
                    Billing Cycle (cut-off day)
                  </label>
                  <div className="flex overflow-hidden rounded-lg border border-slate-300 focus-within:ring-2 focus-within:ring-blue-500">
                    <input
                      type="text"
                      inputMode="numeric"
                      value={profileDraft.billingCycleDay}
                      onChange={(e) =>
                        setProfileDraft((p) => ({
                          ...p,
                          billingCycleDay: e.target.value.replace(/[^\d]/g, "").slice(0, 2),
                        }))
                      }
                      onBlur={() => {
                        const day = Number(profileDraft.billingCycleDay);
                        setProfileDraft((p) => ({
                          ...p,
                          billingCycleDay:
                            p.billingCycleDay && Number.isFinite(day)
                              ? String(Math.min(28, Math.max(1, day)))
                              : "",
                        }));
                      }}
                      maxLength={2}
                      placeholder="e.g. 25"
                      aria-label="Billing cycle cut-off day"
                      className="min-w-0 flex-1 px-2.5 py-1.5 text-xs outline-none"
                    />
                    <span className="border-l border-slate-200 bg-slate-50 px-2 py-1.5 text-[11px] font-semibold text-slate-500">
                      Day
                    </span>
                  </div>
                  <p className="mt-1 text-[10px] text-slate-500">
                    Type the day of the month (1–28). Work on or after it goes into next month&apos;s
                    bill (like a credit card).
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
                  <div className="mt-2 flex flex-wrap items-center gap-4">
                    {(
                      [
                        { value: "before_work", label: "Pay Before Work" },
                        { value: "after_work", label: "Pay After Work" },
                      ] as const
                    ).map((opt) => (
                      <label
                        key={opt.value}
                        className="inline-flex cursor-pointer items-center gap-1.5 text-[11px] font-medium text-slate-700"
                      >
                        <input
                          type="radio"
                          name="feeTiming"
                          value={opt.value}
                          checked={profileDraft.feeTiming === opt.value}
                          onChange={() =>
                            setProfileDraft((p) => ({ ...p, feeTiming: opt.value }))
                          }
                          className="h-3.5 w-3.5 accent-blue-600"
                        />
                        {opt.label}
                      </label>
                    ))}
                  </div>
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
                  {primaryServiceLabel(client?.primaryService) || "—"}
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
                <div className="text-[11px] text-slate-500">{baseFeeLabel}</div>
                <div className="text-xs text-slate-800">
                  {Number(client?.baseFee || 0).toFixed(3)} KWD{" "}
                  <span className="text-[11px] text-slate-500">
                    ({client?.feeTiming === "before_work" ? "Pay Before Work" : "Pay After Work"})
                  </span>
                </div>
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
                  setOpenRecordPanel("work");
                  startAddWork();
                }}
                disabled={addingWork || editingWorkId !== null}
                className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-3 py-1.5 text-xs font-medium text-white transition hover:bg-blue-700 disabled:opacity-50"
              >
                <Plus className="h-3.5 w-3.5" /> Add work
              </button>
            </div>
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

          {/* Summary card: click to expand the work panel below. */}
          <div className="mt-3">
            <button
              type="button"
              onClick={() => setOpenRecordPanel((p) => (p === "work" ? null : "work"))}
              aria-expanded={openRecordPanel === "work"}
              className={`w-full rounded-xl border p-4 text-left transition ${
                openRecordPanel === "work"
                  ? "border-blue-300 bg-blue-50/50"
                  : "border-slate-200 bg-white hover:border-blue-200 hover:bg-blue-50/30"
              }`}
            >
              <div className="flex items-start justify-between gap-2">
                <div className="flex min-w-0 items-center gap-2">
                  <span className="flex h-9 w-9 flex-shrink-0 items-center justify-center rounded-lg bg-blue-100 text-blue-700">
                    <FileText className="h-4 w-4" />
                  </span>
                  <div className="min-w-0">
                    <div className="text-sm font-bold text-slate-900">Work Details</div>
                    <div className="truncate text-[11px] text-slate-500">
                      Client work items and payment summary · {workRecords.length} item
                      {workRecords.length === 1 ? "" : "s"}
                    </div>
                  </div>
                </div>
                <span
                  className={`flex-shrink-0 rounded-full px-2 py-0.5 text-[10px] font-bold uppercase ${
                    paymentStatus === "Paid"
                      ? "bg-emerald-100 text-emerald-700"
                      : paymentStatus === "Advance Paid"
                        ? "bg-sky-100 text-sky-700"
                        : paymentStatus === "Unpaid"
                          ? "bg-slate-100 text-slate-600"
                          : "bg-amber-100 text-amber-700"
                  }`}
                >
                  {paymentStatus}
                </span>
              </div>

              <div className="mt-3 grid grid-cols-2 gap-x-3 gap-y-2 border-t border-slate-100 pt-3 sm:grid-cols-3 xl:grid-cols-5">
                {[
                  { label: "Billing Type", value: billingLabel },
                  { label: "Billing Cycle", value: billingCycleLabel(client?.billingCycleDay) },
                  {
                    label: baseFeeLabel,
                    value: `${Number(client?.baseFee || 0).toFixed(3)} KWD (${
                      client?.feeTiming === "before_work" ? "Before work" : "After work"
                    })`,
                  },
                  { label: "Payment Terms", value: formatPaymentTerms(client?.paymentTerms) },
                  {
                    label: "Extra Work Charges",
                    value: client?.extraWorkAllowed === false ? "Not allowed" : "Allowed",
                  },
                ].map((item) => (
                  <div key={item.label} className="min-w-0">
                    <div className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">
                      {item.label}
                    </div>
                    <div className="mt-0.5 truncate text-xs font-semibold text-slate-900">
                      {item.value}
                    </div>
                  </div>
                ))}
              </div>

              <div className="mt-3 grid grid-cols-3 gap-2 text-center">
                <div className="rounded-lg bg-slate-50 px-2 py-1.5">
                  <div className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">
                    Grand total
                  </div>
                  <div className="text-xs font-bold text-slate-900">{formatMoney(payableTotal)}</div>
                </div>
                <div className="rounded-lg bg-slate-50 px-2 py-1.5">
                  <div className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">
                    Paid
                  </div>
                  <div className="text-xs font-bold text-emerald-700">{formatMoney(amountPaid)}</div>
                </div>
                <div className="rounded-lg bg-slate-50 px-2 py-1.5">
                  <div className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">
                    {advanceTotal > 0.0005 ? "Advance" : "Balance"}
                  </div>
                  <div
                    className={`text-xs font-bold ${
                      advanceTotal > 0.0005 ? "text-sky-700" : "text-amber-700"
                    }`}
                  >
                    {formatMoney(advanceTotal > 0.0005 ? advanceTotal : balanceDue)}
                  </div>
                </div>
              </div>
              <div className="mt-2 text-[11px] font-semibold text-blue-700">
                {openRecordPanel === "work" ? "Close work details" : "Open work details"} →
              </div>
            </button>
          </div>

          {openRecordPanel === "work" && (
            <div className="wd-panel mt-3 min-w-0 rounded-xl border border-slate-200 bg-white">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 px-4 py-3">
                <div className="min-w-0">
                  <h4 className="text-sm font-bold text-slate-900">Work Details</h4>
                  <p className="text-[11px] text-slate-500">Client work items and payment summary</p>
                  {activeInvoice && (
                    <p className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 font-mono text-[10px] text-slate-500">
                      <span className="font-semibold text-slate-700">{activeInvoice.invoiceNo}</span>
                      <span className="text-slate-400">·</span>
                      <span>
                        {formatDay(activeInvoice.periodStart)} → {formatDay(activeInvoice.periodEnd)}
                      </span>
                    </p>
                  )}
                </div>
                <div className="flex items-center gap-2">
                  <select
                    value={workMonth}
                    onChange={(e) => {
                      const value = e.target.value;
                      setWorkMonth(value);
                      const match =
                        value && value !== "all"
                          ? monthInvoices.find((inv) => inv.billMonth === value)
                          : null;
                      if (match) setActiveInvoiceId(match.id);
                    }}
                    aria-label="Work details month"
                    className="rounded-lg border border-slate-300 px-2 py-1 text-[11px] outline-none"
                  >
                    <option value="">
                      {activeInvoice
                        ? `Invoice month · ${monthLabel(activeInvoice.billMonth)}`
                        : "All months"}
                    </option>
                    {activeInvoice && <option value="all">All months</option>}
                    {workMonths.map((month) => (
                      <option key={month} value={month}>
                        {monthLabel(month)}
                      </option>
                    ))}
                  </select>
                  <span
                    className={`rounded-full px-2 py-0.5 text-[10px] font-bold uppercase ${
                      panelPaymentStatus === "Paid"
                        ? "bg-emerald-100 text-emerald-700"
                        : panelPaymentStatus === "Unpaid"
                          ? "bg-slate-100 text-slate-600"
                          : "bg-amber-100 text-amber-700"
                    }`}
                  >
                    {panelPaymentStatus}
                  </span>
                  <button
                    type="button"
                    onClick={() => setOpenRecordPanel(null)}
                    aria-label="Close work details"
                    className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>
              </div>

              <div className="wd-split p-4">
                <div className="min-w-0">
                  {client?.feeTiming === "before_work" &&
                    baseFeeValue > 0 &&
                    panelPaidTotal < baseFeeValue - 0.0005 && (
                      <div className="mb-3 rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-xs text-amber-800">
                        <span className="font-semibold">Pay Before Work:</span> Base service fee (
                        {formatMoney(baseFeeValue)}) is unpaid for this billing period.
                      </div>
                    )}
                  <div className="overflow-x-auto rounded-lg border border-slate-200">
                  <table className="w-full min-w-[560px] text-[11px]">
                    <thead className="bg-slate-50 text-[10px] uppercase tracking-wide text-slate-500">
                      <tr>
                        <th className="px-1.5 py-2 text-left font-semibold">Date</th>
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
                      {workRecords.length === 0 && !addingWork ? (
                        <tr>
                          <td colSpan={9} className="px-3 py-8 text-center text-slate-400">
                            {loading
                              ? "Loading work details…"
                              : panelMonth
                                ? `No work items in ${monthLabel(panelMonth)}.`
                                : "No work items yet. Use Add Work Item to create one."}
                          </td>
                        </tr>
                      ) : (
                        <>
                          {panelWorkRecords.map((r) =>
                          editingWorkId === r.id ? (
                            <WorkRowEditor
                              key={r.id}
                              draft={workDraft}
                              onChange={(patch) => setWorkDraft((p) => ({ ...p, ...patch }))}
                              amountLabel={formatMoney(editAmount)}
                              saving={savingWork}
                              error={workError}
                              onSave={() => saveWorkRow()}
                              onCancel={cancelWorkRow}
                            />
                          ) : (
                            <tr key={r.id}>
                              <td className="whitespace-nowrap px-1.5 py-1.5 text-slate-600">
                                {formatDay(r.recordDate)}
                              </td>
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
                          )}
                          {addingWork && (
                            <WorkRowEditor
                              draft={workDraft}
                              onChange={(patch) => setWorkDraft((p) => ({ ...p, ...patch }))}
                              amountLabel={formatMoney(editAmount)}
                              saving={savingWork}
                              error={workError}
                              onSave={() => saveWorkRow()}
                              onCancel={cancelWorkRow}
                            />
                          )}
                        </>
                      )}
                    </tbody>
                  </table>
                </div>

                <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
                  <button
                    type="button"
                    onClick={startAddWork}
                    disabled={addingWork || editingWorkId !== null}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-blue-200 bg-blue-50 px-3 py-1.5 text-xs font-medium text-blue-700 hover:bg-blue-100 disabled:opacity-50"
                  >
                    <Plus className="h-3.5 w-3.5" /> Add Work Item
                  </button>
                  <div className="flex items-center gap-2 text-[11px] font-semibold text-slate-500">
                    Total Discount
                    <span className="rounded-md bg-slate-100 px-2 py-1 text-xs font-bold text-slate-800">
                      {formatMoney(panelTotals.discount)}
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
                  <div className="mb-1 flex items-center justify-between border-b border-slate-200 pb-1.5">
                    <span className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">
                      {panelMonth ? monthLabel(panelMonth) : "All months"}
                    </span>
                    <span className="text-[10px] text-slate-400">
                      {panelWorkRecords.length} item{panelWorkRecords.length === 1 ? "" : "s"}
                    </span>
                  </div>
                  <div className="flex justify-between text-slate-600">
                    <span>Subtotal</span>
                    <span className="font-medium text-slate-800">
                      {formatMoney(panelTotals.subtotal)}
                    </span>
                  </div>
                  <div className="flex justify-between text-slate-600">
                    <span>Discount Total</span>
                    <span className="font-medium text-slate-800">
                      −{formatMoney(panelTotals.discount)}
                    </span>
                  </div>
                  <div className="flex justify-between text-slate-600">
                    <span>Tax Total</span>
                    <span className="font-medium text-slate-800">{formatMoney(panelTotals.tax)}</span>
                  </div>
                  <div className="border-t border-slate-200 pt-1.5 text-slate-600">
                    {editingBaseFee ? (
                      <div className="flex items-center justify-between gap-2">
                        <span>{baseFeeLabel}</span>
                        <span className="flex items-center gap-1">
                          <input
                            type="number"
                            min="0"
                            step="0.001"
                            autoFocus
                            value={baseFeeDraft}
                            onChange={(e) => setBaseFeeDraft(e.target.value)}
                            onKeyDown={(e) => {
                              if (e.key === "Enter") saveBaseFee();
                              if (e.key === "Escape") {
                                setEditingBaseFee(false);
                                setBaseFeeDraft(String(client?.baseFee ?? "0"));
                              }
                            }}
                            aria-label="Base service fee"
                            className="w-24 rounded-md border border-slate-300 px-1.5 py-0.5 text-right text-[11px] text-slate-800 outline-none [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none"
                          />
                          <span className="text-[10px] font-semibold uppercase text-slate-500">
                            KWD
                          </span>
                          <button
                            type="button"
                            onClick={saveBaseFee}
                            disabled={savingBaseFee}
                            title="Save base service fee"
                            aria-label="Save base service fee"
                            className="rounded bg-slate-900 p-1 text-white hover:bg-slate-800 disabled:opacity-50"
                          >
                            <Check className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setEditingBaseFee(false);
                              setBaseFeeError(null);
                              setBaseFeeDraft(String(client?.baseFee ?? "0"));
                            }}
                            title="Cancel"
                            aria-label="Cancel base service fee"
                            className="rounded border border-slate-300 p-1 text-slate-600 hover:bg-slate-100"
                          >
                            <X className="h-3.5 w-3.5" />
                          </button>
                        </span>
                      </div>
                    ) : (
                      <div className="flex items-center justify-between gap-2">
                        <span>{baseFeeLabel}</span>
                        <span className="flex items-center gap-1.5">
                          <span className="font-medium text-slate-800">
                            {formatMoney(Number(client?.baseFee || 0))}
                          </span>
                          <button
                            type="button"
                            onClick={() => {
                              setEditingBaseFee(true);
                              setBaseFeeError(null);
                              setBaseFeeDraft(String(client?.baseFee ?? "0"));
                            }}
                            title="Edit base service fee"
                            aria-label="Edit base service fee"
                            className="rounded border border-slate-200 p-1 text-blue-600 hover:bg-blue-50"
                          >
                            <Pencil className="h-3 w-3" />
                          </button>
                        </span>
                      </div>
                    )}
                    {baseFeeError && (
                      <p className="mt-1 text-[10px] text-red-600">{baseFeeError}</p>
                    )}
                    {client?.billingType !== "monthly" && (
                      <p className="mt-0.5 text-[10px] text-slate-400">
                        Billed only on monthly plans.
                      </p>
                    )}
                  </div>
                  <div className="flex justify-between border-t border-slate-200 pt-1.5 text-sm font-bold text-slate-900">
                    <span>Grand Total</span>
                    <span>{formatMoney(panelPayableTotal)}</span>
                  </div>
                  <div className="flex justify-between text-emerald-700">
                    <span>Amount Paid</span>
                    <span className="font-semibold">{formatMoney(panelPaidTotal)}</span>
                  </div>
                  <div className="flex justify-between font-semibold text-amber-700">
                    <span>Balance Due</span>
                    <span>{formatMoney(panelBalanceDue)}</span>
                  </div>
                  {panelAdvanceBalance > 0.0005 && (
                    <div className="flex justify-between rounded bg-sky-50 px-1.5 py-1 font-semibold text-sky-800">
                      <span>Advance Balance</span>
                      <span>{formatMoney(panelAdvanceBalance)}</span>
                    </div>
                  )}
                  <div className="flex items-center justify-between pt-1">
                    <span className="text-slate-500">Payment Status</span>
                    <span
                      className={`rounded-full px-2 py-0.5 text-[10px] font-bold uppercase ${
                        panelPaymentStatus === "Paid"
                          ? "bg-emerald-100 text-emerald-700"
                          : panelPaymentStatus === "Unpaid"
                            ? "bg-slate-200 text-slate-600"
                            : "bg-amber-100 text-amber-700"
                      }`}
                    >
                      {panelPaymentStatus}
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
                    <button
                      type="submit"
                      disabled={
                        savingPayment || !payDraft.recordDate || Number(payDraft.amount) <= 0
                      }
                      title={
                        Number(payDraft.amount) <= 0
                          ? "Enter an amount greater than 0"
                          : payDraft.recordDate
                            ? undefined
                            : "Select the payment date first"
                      }
                      className="rounded-lg bg-blue-600 px-4 py-1.5 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-50"
                    >
                      {savingPayment ? "Saving…" : "Pay"}
                    </button>
                  </div>
                  {paymentError && <p className="mt-2 text-xs text-red-600">{paymentError}</p>}
                </form>
                </div>

                <div className="min-w-0 rounded-xl border border-slate-200 p-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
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
                    <h5 className="text-sm font-bold text-slate-900">Invoice Preview</h5>
                    {activeInvoice && (
                      <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-bold uppercase text-slate-600">
                        {activeInvoice.status}
                      </span>
                    )}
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
                <div className="mt-3">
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
                      <button
                        type="button"
                        onClick={() => void sendWhatsAppInvoice(activeInvoice)}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-1.5 text-xs font-medium text-emerald-700 hover:bg-emerald-100"
                      >
                        Send PDF on WhatsApp
                      </button>
                    )}
                    {activeInvoice && (
                      <button
                        type="button"
                        disabled={invoiceBusy === activeInvoice.id}
                        onClick={() => sendManualInvoiceNotification(activeInvoice)}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-blue-200 bg-blue-50 px-3 py-1.5 text-xs font-medium text-blue-700 hover:bg-blue-100 disabled:opacity-50"
                      >
                        <BellRing className="h-3.5 w-3.5" />
                        {invoiceBusy === activeInvoice.id ? "Sending…" : "Manual Notification"}
                      </button>
                    )}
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
                  {whatsappPdf && (
                    <div className="mt-2 flex flex-wrap items-center gap-2 rounded-lg border border-sky-200 bg-sky-50 px-3 py-2 text-[11px] text-sky-800">
                      <span>
                        PDF ready — download and attach <strong>{whatsappPdf.fileName}</strong> in
                        the WhatsApp chat to complete the send.
                      </span>
                      <a
                        href={whatsappPdf.blobUrl}
                        download={whatsappPdf.fileName}
                        className="rounded border border-sky-300 bg-white px-2 py-1 font-semibold text-sky-700 hover:bg-sky-100"
                      >
                        Download PDF
                      </a>
                      {whatsappPdf.waUrl && (
                        <a
                          href={whatsappPdf.waUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="rounded border border-emerald-300 bg-white px-2 py-1 font-semibold text-emerald-700 hover:bg-emerald-50"
                        >
                          Open WhatsApp chat
                        </a>
                      )}
                      <button
                        type="button"
                        onClick={() => setWhatsappPdf(null)}
                        aria-label="Dismiss PDF reminder"
                        className="ml-auto rounded p-1 text-sky-500 hover:bg-sky-100"
                      >
                        <X className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  )}
                </div>
                </div>
              </div>
            </div>
          )}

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
            <div className="mb-2 flex items-center justify-between gap-2">
              <h4 className="text-sm font-bold text-slate-900">Payments</h4>
              <span className="text-[11px] text-slate-500">
                {paymentTableRows.length} invoice{paymentTableRows.length === 1 ? "" : "s"}
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              {(["All", "Paid", "Advance Paid", "Not Paid", "Partially Paid"] as const).map((s) => (
                <button
                  key={s}
                  type="button"
                  onClick={() => setPayFilter(s)}
                  className={`rounded-lg px-2.5 py-1.5 text-[11px] font-semibold ${
                    payFilter === s
                      ? "bg-blue-600 text-white"
                      : "border border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
                  }`}
                >
                  {s}
                </button>
              ))}
              <span className="mx-0.5 h-5 w-px bg-slate-200" />
              <select
                value={paySort}
                onChange={(e) => setPaySort(e.target.value)}
                aria-label="Sort payments"
                className="h-8 rounded-lg border border-slate-300 bg-white px-2 text-[11px] text-slate-700 outline-none"
              >
                <option value="date_desc">Date (newest)</option>
                <option value="date_asc">Date (oldest)</option>
                <option value="paid">Amount Paid</option>
              </select>
              <label className="relative min-w-[150px] flex-1">
                <Search className="absolute left-2.5 top-2 h-3.5 w-3.5 text-slate-400" />
                <input
                  value={paySearch}
                  onChange={(e) => setPaySearch(e.target.value)}
                  placeholder="Search invoice..."
                  className="h-8 w-full rounded-lg border border-slate-300 bg-white pl-8 pr-2 text-[11px] outline-none focus:ring-2 focus:ring-blue-500"
                />
              </label>
            </div>

            <div className="mt-2 overflow-x-auto">
              <table className="w-full min-w-[540px] text-left text-xs">
                <thead className="bg-slate-50 text-[10px] uppercase tracking-wide text-slate-500">
                  <tr>
                    <th className="px-2 py-2 font-semibold">Invoice #</th>
                    <th className="px-2 py-2 font-semibold">Date</th>
                    <th className="px-2 py-2 text-right font-semibold">Total Amount</th>
                    <th className="px-2 py-2 text-right font-semibold">Paid Amount</th>
                    <th className="px-2 py-2 font-semibold">Status</th>
                    <th className="px-2 py-2 text-right font-semibold">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {loading ? (
                    <tr>
                      <td colSpan={6} className="px-2 py-8 text-center text-slate-400">
                        Loading payments…
                      </td>
                    </tr>
                  ) : visiblePaymentRows.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="px-2 py-8 text-center text-slate-400">
                        {paymentTableRows.length === 0
                          ? "No payments recorded yet."
                          : "No payments match these filters."}
                      </td>
                    </tr>
                  ) : (
                    visiblePaymentRows.map((r) => {
                      const isExpanded = expandedPayMonth === r.billMonth;
                      return (
                        <Fragment key={r.billMonth}>
                          <tr className="hover:bg-slate-50">
                            <td className="px-2 py-2.5 font-mono text-[11px]">
                              {r.invoiceNo ? (
                                <Link
                                  href={`/admin/billing/invoices/${r.invoiceId}`}
                                  title="Open invoice document"
                                  className="text-blue-700 hover:underline"
                                >
                                  {r.invoiceNo}
                                </Link>
                              ) : (
                                <span className="text-slate-400">—</span>
                              )}
                              <div className="text-[10px] font-sans text-slate-400">
                                {monthLabel(r.billMonth)}
                              </div>
                            </td>
                            <td className="px-2 py-2.5 whitespace-nowrap text-slate-600">{r.date}</td>
                            <td className="px-2 py-2.5 text-right font-semibold text-slate-900">
                              {tableMoney(r.total)}
                            </td>
                            <td className="px-2 py-2.5 text-right font-semibold text-slate-900">
                              {tableMoney(r.paid)}
                              {r.carryIn > 0 && (
                                <div className="text-[10px] font-normal text-sky-700">
                                  incl. {tableMoney(r.carryIn)} adv
                                </div>
                              )}
                              {r.advanceOut > 0 && (
                                <div className="text-[10px] font-normal text-sky-700">
                                  +{tableMoney(r.advanceOut)} adv
                                </div>
                              )}
                            </td>
                            <td className="px-2 py-2.5">
                              <span className={`dc-chip ${PAY_STATUS_CHIP[r.status]}`}>{r.status}</span>
                            </td>
                            <td className="px-2 py-2.5 text-right">
                              {r.payments.length === 0 ? (
                                <span className="text-[11px] text-slate-400">—</span>
                              ) : (
                                <button
                                  type="button"
                                  onClick={() =>
                                    setExpandedPayMonth((cur) =>
                                      cur === r.billMonth ? null : r.billMonth
                                    )
                                  }
                                  className="inline-flex items-center gap-1 rounded border border-slate-200 bg-white px-2 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-50"
                                >
                                  <span>
                                    {r.payments.length}{" "}
                                    {r.payments.length === 1 ? "payment" : "payments"}
                                  </span>
                                  <ChevronDown
                                    className={`h-3.5 w-3.5 transition-transform ${
                                      isExpanded ? "rotate-180" : ""
                                    }`}
                                  />
                                </button>
                              )}
                            </td>
                          </tr>
                          {isExpanded && r.payments.length > 0 && (
                            <tr className="bg-slate-50/70">
                              <td colSpan={6} className="px-3 py-2.5">
                                <div className="mb-1.5 flex items-center justify-between text-[11px] text-slate-500">
                                  <span className="font-semibold text-slate-700">
                                    Payment installments ({r.payments.length})
                                  </span>
                                  {r.payments.length > 1 && (
                                    <button
                                      type="button"
                                      onClick={() => deleteMonthPayments(r.billMonth, r.payments)}
                                      disabled={busyRecordId === r.billMonth}
                                      className="font-medium text-red-600 hover:underline disabled:opacity-50"
                                    >
                                      Delete all
                                    </button>
                                  )}
                                </div>
                                <div className="divide-y divide-slate-200/80 rounded-md border border-slate-200 bg-white">
                                  {r.payments.map((p) => {
                                    const payDate =
                                      (p.recordDate || p.createdAt || "").slice(0, 10) || "—";
                                    return (
                                      <div
                                        key={p.id}
                                        className="flex items-center justify-between gap-3 px-2.5 py-1.5 text-xs"
                                      >
                                        <div className="flex min-w-0 items-center gap-3">
                                          <span className="whitespace-nowrap font-mono text-[11px] text-slate-500">
                                            {payDate}
                                          </span>
                                          <span className="truncate text-slate-700">
                                            {p.description || p.title || "Payment"}
                                          </span>
                                        </div>
                                        <div className="flex shrink-0 items-center gap-2.5">
                                          <span className="font-semibold text-slate-900">
                                            {tableMoney(Number(p.amount || 0))}
                                          </span>
                                          <button
                                            type="button"
                                            onClick={() => deleteSinglePayment(p.id)}
                                            disabled={busyRecordId === p.id}
                                            title="Delete this payment"
                                            className="rounded border border-red-200 p-1 text-red-600 hover:bg-red-50 disabled:opacity-50"
                                          >
                                            <Trash2 className="h-3.5 w-3.5" />
                                          </button>
                                        </div>
                                      </div>
                                    );
                                  })}
                                  <div className="flex flex-wrap items-center justify-between gap-2 bg-slate-50 px-2.5 py-1.5 text-[11px]">
                                    <span className="font-medium text-slate-500">
                                      Invoice Total:{" "}
                                      <span className="font-semibold text-slate-800">
                                        {tableMoney(r.total)}
                                      </span>
                                    </span>
                                    <span className="font-medium text-slate-500">
                                      Total Paid:{" "}
                                      <span className="font-semibold text-slate-900">
                                        {tableMoney(r.paid)}
                                      </span>
                                      {r.carryIn > 0 && (
                                        <span className="ml-1 text-sky-700">
                                          (incl. {tableMoney(r.carryIn)} prev. adv)
                                        </span>
                                      )}
                                    </span>
                                    {r.advanceOut > 0 ? (
                                      <span className="font-medium text-sky-700">
                                        Advance (next month):{" "}
                                        <span className="font-semibold">
                                          {tableMoney(r.advanceOut)}
                                        </span>
                                      </span>
                                    ) : r.balanceDue > 0 ? (
                                      <span className="font-medium text-amber-700">
                                        Balance Due:{" "}
                                        <span className="font-semibold">
                                          {tableMoney(r.balanceDue)}
                                        </span>
                                      </span>
                                    ) : null}
                                  </div>
                                </div>
                              </td>
                            </tr>
                          )}
                        </Fragment>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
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
    </AppShell>
  );
}
