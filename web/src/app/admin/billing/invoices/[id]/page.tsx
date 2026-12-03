"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { ArrowLeft, Printer } from "lucide-react";
import AppShell from "@/components/AppShell";

type Invoice = {
  id: string;
  invoiceNo: string;
  clientName: string;
  billMonth: string;
  periodStart: string;
  periodEnd: string;
  status: string;
  baseFee: string | number;
  subtotal: string | number;
  discount: string | number;
  tax: string | number;
  total: string | number;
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

function money(value: string | number | undefined) {
  const n = Number(value || 0);
  return Number.isFinite(n)
    ? n.toLocaleString("en-US", { minimumFractionDigits: 3, maximumFractionDigits: 3 })
    : "0.000";
}

export default function WorkInvoicePreview({ params }: { params: Promise<{ id: string }> }) {
  const [id, setId] = useState<string | null>(null);
  const [invoice, setInvoice] = useState<Invoice | null>(null);
  const [error, setError] = useState<string | null>(null);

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
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-3 py-2 text-xs font-semibold text-white"
          >
            <Printer className="h-4 w-4" /> Print / Save PDF
          </button>
        </div>

        {error && <p className="rounded-lg bg-red-50 p-3 text-xs text-red-700">{error}</p>}
        {!invoice && !error && <p className="text-xs text-slate-400">Loading invoice…</p>}

        {invoice && (
          <div className="rounded-xl border border-slate-200 bg-white p-6 shadow-sm print:border-0 print:shadow-none">
            <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-200 pb-4">
              <div>
                <h1 className="text-xl font-bold text-slate-900">JamiCore</h1>
                <p className="text-xs text-slate-500">Monthly work statement</p>
              </div>
              <div className="text-right">
                <div className="font-mono text-sm font-bold text-slate-900">{invoice.invoiceNo}</div>
                <div className="text-xs text-slate-500">Billing month {invoice.billMonth}</div>
                <div className="mt-1 text-[11px] uppercase tracking-wide text-slate-400">{invoice.status}</div>
              </div>
            </div>

            <div className="mt-4 grid grid-cols-2 gap-4 text-xs">
              <div>
                <div className="font-semibold text-slate-500">Billed to</div>
                <div className="mt-0.5 font-bold text-slate-900">{invoice.clientName}</div>
              </div>
              <div className="text-right">
                <div className="font-semibold text-slate-500">Work period</div>
                <div className="mt-0.5 text-slate-800">
                  {invoice.periodStart} – {invoice.periodEnd}
                </div>
              </div>
            </div>

            <table className="mt-6 w-full text-left text-xs">
              <thead className="border-b border-slate-200 text-[11px] uppercase text-slate-500">
                <tr>
                  <th className="py-2 font-semibold">Date</th>
                  <th className="py-2 font-semibold">Work</th>
                  <th className="py-2 text-right font-semibold">Qty</th>
                  <th className="py-2 text-right font-semibold">Rate</th>
                  <th className="py-2 text-right font-semibold">Disc %</th>
                  <th className="py-2 text-right font-semibold">Tax %</th>
                  <th className="py-2 text-right font-semibold">Amount</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {(invoice.lines || []).map((line) => (
                  <tr key={line.recordId}>
                    <td className="py-2 text-slate-600">{line.recordDate || "—"}</td>
                    <td className="py-2 font-medium text-slate-800">
                      {line.title}
                      {line.workCategory && (
                        <span className="ml-1 text-[10px] text-slate-400">({line.workCategory})</span>
                      )}
                    </td>
                    <td className="py-2 text-right text-slate-600">{line.quantity}</td>
                    <td className="py-2 text-right text-slate-600">{money(line.rate)}</td>
                    <td className="py-2 text-right text-slate-600">{line.discountPercent}</td>
                    <td className="py-2 text-right text-slate-600">{line.taxPercent}</td>
                    <td className="py-2 text-right font-semibold text-slate-900">{money(line.amount)}</td>
                  </tr>
                ))}
                {(invoice.lines || []).length === 0 && (
                  <tr>
                    <td colSpan={7} className="py-4 text-center text-slate-400">
                      No work lines
                    </td>
                  </tr>
                )}
              </tbody>
            </table>

            <div className="ml-auto mt-5 w-full max-w-xs space-y-1 text-xs">
              <div className="flex justify-between text-slate-600">
                <span>Subtotal</span>
                <span>{money(invoice.subtotal)} KWD</span>
              </div>
              <div className="flex justify-between text-slate-600">
                <span>Discount</span>
                <span>{money(invoice.discount)} KWD</span>
              </div>
              <div className="flex justify-between text-slate-600">
                <span>Tax</span>
                <span>{money(invoice.tax)} KWD</span>
              </div>
              <div className="flex justify-between text-slate-600">
                <span>Monthly base fee</span>
                <span>{money(invoice.baseFee)} KWD</span>
              </div>
              <div className="flex justify-between border-t border-slate-300 pt-2 text-sm font-bold text-slate-900">
                <span>Total</span>
                <span>{money(invoice.total)} KWD</span>
              </div>
            </div>
          </div>
        )}
      </div>
    </AppShell>
  );
}
