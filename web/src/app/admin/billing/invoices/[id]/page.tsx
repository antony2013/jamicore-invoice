"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { ArrowLeft, Printer, X } from "lucide-react";
import AppShell from "@/components/AppShell";
import InvoicePreviewCard from "@/components/InvoicePreviewCard";
import { shareOrDownloadInvoicePdf, type InvoicePdfDownload } from "@/lib/invoice-pdf";

type Invoice = {
  id: string;
  invoiceNo: string;
  clientName: string;
  clientPhone?: string | null;
  clientAddress?: string | null;
  primaryService?: string | null;
  feeTiming?: string | null;
  billMonth: string;
  periodStart: string;
  periodEnd: string;
  status: string;
  baseFee: string | number;
  subtotal: string | number;
  discount: string | number;
  tax: string | number;
  total: string | number;
  invoiceDate?: string | null;
  dueDate?: string | null;
  amountPaid?: string | number | null;
  balanceDue?: string | number | null;
  paymentStatus?: string | null;
  payments?: Array<{ amount: string | number; date?: string | null }> | null;
  lines: Array<{
    recordId: string;
    title: string;
    workCategory: string | null;
    quantity: number;
    rate: number;
    discountPercent: number;
    taxPercent: number;
    amount: number;
    recordDate: string | null;
  }>;
};

export default function WorkInvoicePreview({ params }: { params: Promise<{ id: string }> }) {
  const [id, setId] = useState<string | null>(null);
  const [invoice, setInvoice] = useState<Invoice | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [whatsappPdf, setWhatsappPdf] = useState<InvoicePdfDownload | null>(null);

  useEffect(() => {
    params.then((p) => setId(p.id)).catch(() => setError("Invalid invoice link"));
  }, [params]);

  useEffect(() => {
    if (!id) return;
    fetch(`/api/work-invoices/${id}`)
      .then((r) => r.json())
      .then((d) => (d.success ? setInvoice(d.invoice) : setError(d.error || "Invoice not found")))
      .catch(() => setError("Failed to load invoice"));
  }, [id]);

  return (
    <AppShell role="admin" title="Work Invoice" subtitle="Monthly work statement">
      <div className="w-full max-w-4xl">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2 print:hidden">
          <Link href="/admin/billing" className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-600 hover:text-blue-600">
            <ArrowLeft className="h-4 w-4" /> Back to Billing
          </Link>
          <div className="flex flex-wrap items-center gap-2">
            {invoice?.clientPhone && (
              <button
                type="button"
                onClick={() => {
                  const digits = invoice.clientPhone!.replace(/\D/g, "");
                  const summary = [
                    `Hello ${invoice.clientName},`,
                    `Invoice ${invoice.invoiceNo} (${invoice.periodStart} – ${invoice.periodEnd})`,
                    `Payment Timing: ${invoice.feeTiming === "before_work" ? "Pay Before Work" : "Pay After Work"}`,
                    `Total: KWD ${Number(invoice.total || 0).toFixed(3)}`,
                    `Paid: KWD ${Number(invoice.amountPaid || 0).toFixed(3)}`,
                    `Balance Due: KWD ${Number(invoice.balanceDue || 0).toFixed(3)}`,
                    "Please find the attached invoice PDF and settle as per your payment terms.",
                  ].join("\n");
                  void shareOrDownloadInvoicePdf(invoice, digits, summary).then((pdf) => {
                    setWhatsappPdf(pdf);
                  });
                }}
                className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-2 text-xs font-semibold text-white hover:bg-emerald-700"
              >
                Send PDF on WhatsApp
              </button>
            )}
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-3 py-2 text-xs font-semibold text-white"
            >
              <Printer className="h-4 w-4" /> Print / Save PDF
            </button>
          </div>
        </div>

        {whatsappPdf && (
          <div className="mb-4 flex flex-wrap items-center gap-2 rounded-lg border border-sky-200 bg-sky-50 px-3 py-2 text-xs text-sky-800 print:hidden">
            <span>
              PDF downloaded — attach <strong>{whatsappPdf.fileName}</strong> in the WhatsApp chat
              to complete the send.
            </span>
            <a
              href={whatsappPdf.blobUrl}
              download={whatsappPdf.fileName}
              className="rounded border border-sky-300 bg-white px-2 py-1 font-semibold text-sky-700 hover:bg-sky-100"
            >
              Download PDF again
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

        {error && <p className="rounded-lg bg-red-50 p-3 text-xs text-red-700">{error}</p>}
        {!invoice && !error && <p className="text-xs text-slate-400">Loading invoice…</p>}

        {invoice && <InvoicePreviewCard invoice={invoice} />}
      </div>
    </AppShell>
  );
}
