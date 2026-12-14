import { displayInvoiceNo } from "@/lib/invoice-format";
import { primaryServiceLabel } from "@/lib/client-profile";
import { amountInWords } from "@/lib/number-words";

type InvoiceLine = {
  recordId?: string;
  title: string;
  workCategory?: string | null;
  quantity: number;
  rate: number;
  discountPercent?: number;
  taxPercent?: number;
  amount: number;
  recordDate?: string | null;
};

export type InvoicePreviewData = {
  id?: string;
  invoiceNo: string;
  clientName: string;
  clientAddress?: string | null;
  // Preset key or typed text; labels the base fee line on the invoice.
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
  advanceApplied?: string | number | null;
  advanceBalance?: string | number | null;
  paymentStatus?: string | null;
  payments?: Array<{ amount: string | number; date?: string | null }> | null;
  lines?: InvoiceLine[] | null;
};

const CURRENCY = "د.ك";

function money(value: string | number | null | undefined) {
  const n = Number(value || 0);
  if (!Number.isFinite(n)) return "0.000";
  return n.toLocaleString("en-US", {
    minimumFractionDigits: 3,
    maximumFractionDigits: 3,
  });
}

/** Double-digit day/month form used on paper (26/11/2026). */
function slashDate(value?: string | null) {
  if (!value) return "—";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  const day = String(date.getUTCDate()).padStart(2, "0");
  const month = String(date.getUTCMonth() + 1).padStart(2, "0");
  return `${day}/${month}/${date.getUTCFullYear()}`;
}

/**
 * Shared JamiCore invoice document, laid out like the printed statement:
 * brand band, "Invoice INV / 2026 / 00002", invoice/due date strip, a
 * description-led table and a Total → Paid on → Amount Due column.
 * Ink #101828 + orange #F59622 keep it on-brand; paper prints A4.
 */
export default function InvoicePreviewCard({
  invoice,
  compact = false,
}: {
  invoice: InvoicePreviewData;
  compact?: boolean;
}) {
  const lines = invoice.lines ?? [];
  const baseFee = Number(invoice.baseFee || 0);
  const total = Number(invoice.total || 0);
  const amountPaid = invoice.amountPaid == null ? null : Number(invoice.amountPaid);
  const balanceDue = Number(invoice.balanceDue || 0);
  const advanceApplied = Number(invoice.advanceApplied || 0);
  const advanceBalance = Number(invoice.advanceBalance || 0);
  const payments = invoice.payments ?? [];
  const invoiceNo = displayInvoiceNo(invoice.invoiceNo);
  const statusTone =
    invoice.status === "sent"
      ? "bg-emerald-50 text-emerald-700 ring-emerald-200"
      : invoice.status === "closed"
        ? "bg-amber-50 text-amber-700 ring-amber-200"
        : invoice.status === "void"
          ? "bg-slate-100 text-slate-500 ring-slate-200"
          : "bg-blue-50 text-blue-700 ring-blue-200";

  const pad = compact ? "px-4" : "px-8";

  return (
    <div
      id="invoice-document"
      className="overflow-hidden rounded-xl border border-[#E4E7EC] bg-white text-[#101828]"
    >
      {/* Brand band: company, wordmark, client */}
      <div className={`bg-[#F2F2F2] ${compact ? "px-4 pb-3 pt-4" : "px-8 pb-5 pt-7"}`}>
        <div className="flex items-start justify-between gap-4">
          <div
            className={`min-w-0 leading-5 text-[#344054] ${
              compact ? "text-[10px]" : "text-[11px]"
            }`}
          >
            <div className="font-semibold text-[#101828]">Jami Core</div>
            <div>India</div>
            <div className="text-blue-700">jamicore2026@gmail.com</div>
          </div>
          <img
            src="/logo.png"
            alt="JamiCore"
            className="h-auto flex-shrink-0"
            style={{ width: compact ? 108 : 168 }}
          />
          <div
            className={`max-w-[38%] break-words text-right leading-5 text-[#344054] ${
              compact ? "text-[10px]" : "text-[11px]"
            }`}
          >
            <div className="font-semibold text-[#101828]">{invoice.clientName}</div>
            <div className="whitespace-pre-line">
              {invoice.clientAddress?.trim() || "Kuwait"}
            </div>
          </div>
        </div>
        <div
          className={`mt-2 text-center font-semibold text-[#101828]/70 ${
            compact ? "text-[10px]" : "text-[11px]"
          }`}
        >
          Our Core, Supporting Your Success
        </div>
      </div>

      <div className={`${pad} pb-5 ${compact ? "pt-4" : "pt-6"}`}>
        {/* Document title */}
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
          <h1
            className={`font-light tracking-tight text-[#101828] ${
              compact ? "text-lg" : "text-[26px]"
            }`}
          >
            Invoice
          </h1>
          <span
            className={`font-mono font-semibold text-[#F59622] ${
              compact ? "text-base" : "text-[22px]"
            }`}
          >
            {invoiceNo}
          </span>
          <span
            className={`rounded-full px-2 py-0.5 text-[9px] font-semibold uppercase tracking-wide ring-1 ${statusTone}`}
          >
            {invoice.status}
          </span>
        </div>

        {/* Invoice / due date strip */}
        <div
          className={`mt-3 grid grid-cols-2 gap-x-4 rounded-md bg-[#F4F4F4] ${
            compact ? "px-3 py-2" : "px-4 py-2.5"
          } ${compact ? "text-[10px]" : "text-[11px]"}`}
        >
          <div>
            <div className="font-semibold text-[#101828]">Invoice Date</div>
            <div className="mt-0.5 text-[#344054]">{slashDate(invoice.invoiceDate)}</div>
          </div>
          <div>
            <div className="font-semibold text-[#101828]">Due Date</div>
            <div className="mt-0.5 text-[#344054]">{slashDate(invoice.dueDate)}</div>
          </div>
        </div>

        {/* Work lines */}
        <div className={`mt-4 overflow-x-auto ${compact ? "" : "mt-5"}`}>
          <table
            className={`w-full border-collapse ${compact ? "min-w-[440px] text-[11px]" : "text-xs"}`}
          >
            <thead>
              <tr className="bg-[#101828] text-white">
                <th className="rounded-l-md px-3 py-2 text-left font-medium">Description</th>
                <th className="w-[84px] px-2 py-2 text-right font-medium">Quantity</th>
                <th className="w-[96px] px-2 py-2 text-right font-medium">Unit Price</th>
                <th className="w-[108px] rounded-r-md px-3 py-2 text-right font-medium">Amount</th>
              </tr>
            </thead>
            <tbody>
              {lines.length === 0 ? (
                <tr>
                  <td colSpan={4} className="px-3 py-6 text-center text-[#98A2B3]">
                    No work lines for this month.
                  </td>
                </tr>
              ) : (
                lines.map((line, index) => (
                  <tr
                    key={line.recordId ?? `${line.title}-${index}`}
                    className="border-b border-[#E4E7EC]"
                  >
                    <td className="px-3 py-2.5 align-top">
                      <div className="font-medium text-[#101828]">{line.title}</div>
                      <div className="mt-0.5 text-[10px] leading-4 text-[#667085]">
                        {slashDate(line.recordDate)}
                        {line.workCategory ? `: ${line.workCategory}` : ""}
                        {Number(line.discountPercent || 0) > 0
                          ? ` · −${Number(line.discountPercent)}% discount`
                          : ""}
                        {Number(line.taxPercent || 0) > 0
                          ? ` · ${Number(line.taxPercent)}% tax`
                          : ""}
                      </div>
                    </td>
                    <td className="px-2 py-2.5 text-right align-top font-mono text-[#475467]">
                      {Number(line.quantity || 0).toFixed(2)}
                    </td>
                    <td className="px-2 py-2.5 text-right align-top font-mono text-[#475467]">
                      {money(line.rate)}
                    </td>
                    <td className="whitespace-nowrap px-3 py-2.5 text-right align-top font-mono font-semibold text-[#101828]">
                      {money(line.amount)}{" "}
                      <span className="text-[9px] font-normal text-[#667085]">{CURRENCY}</span>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        {/* Payment communication + totals */}
        <div className="mt-4 flex flex-wrap items-start justify-between gap-4">
          <div className="space-y-1 text-[11px] text-[#344054]">
            <div>
              Payment Communication:{" "}
              <span className="font-mono font-semibold text-[#101828]">{invoiceNo}</span>
            </div>
            <div>
              Payment Timing:{" "}
              <span className="font-semibold text-[#101828]">
                {invoice.feeTiming === "before_work" ? "Pay Before Work" : "Pay After Work"}
              </span>
            </div>
          </div>

          <div className="w-full max-w-[300px]">
            <div className="space-y-0.5 px-3 text-[11px] text-[#667085]">
              <div className="flex justify-between">
                <span>Subtotal</span>
                <span className="font-mono">{money(invoice.subtotal)}</span>
              </div>
              <div className="flex justify-between">
                <span>Discount</span>
                <span className="font-mono">−{money(invoice.discount)}</span>
              </div>
              <div className="flex justify-between">
                <span>Tax</span>
                <span className="font-mono">{money(invoice.tax)}</span>
              </div>
              {baseFee > 0 && (
                <div className="flex justify-between">
                  <span>
                    {primaryServiceLabel(invoice.primaryService) || "Monthly base fee"} (
                    {invoice.feeTiming === "before_work" ? "Before Work" : "After Work"})
                  </span>
                  <span className="font-mono">{money(baseFee)}</span>
                </div>
              )}
            </div>

            <div className="mt-1.5 flex items-center justify-between bg-[#F59622] px-3 py-2 text-[11px] font-bold text-white">
              <span className="uppercase tracking-wide">Total</span>
              <span className="font-mono">
                {money(total)} <span className="text-[9px]">{CURRENCY}</span>
              </span>
            </div>

            {(amountPaid == null ? [] : payments).map((payment, index) => (
              <div
                key={`${payment.date}-${index}`}
                className="flex items-center justify-between border-b border-[#E4E7EC] px-3 py-1.5 text-[11px]"
              >
                <span className="text-[#667085]">
                  <span className="italic">Paid on</span>
                  <br />
                  <span className="text-[10px]">{slashDate(payment.date)}</span>
                </span>
                <span className="font-mono text-[#344054]">
                  {money(payment.amount)} <span className="text-[9px]">{CURRENCY}</span>
                </span>
              </div>
            ))}

            {advanceApplied > 0 && (
              <div className="flex items-center justify-between border-b border-[#E4E7EC] px-3 py-1.5 text-[11px]">
                <span className="text-sky-700 italic">Advance carried forward</span>
                <span className="font-mono text-sky-700">
                  {money(advanceApplied)} <span className="text-[9px]">{CURRENCY}</span>
                </span>
              </div>
            )}

            <div className="flex items-center justify-between border-t-2 border-[#101828] px-3 py-2 text-[11px] font-bold">
              <span>Amount Due</span>
              <span className="font-mono">
                {money(balanceDue)} <span className="text-[9px]">{CURRENCY}</span>
              </span>
            </div>

            {advanceBalance > 0 && (
              <div className="flex items-center justify-between border-t border-[#E4E7EC] bg-sky-50 px-3 py-1.5 text-[11px] font-semibold text-sky-800">
                <span>Advance Balance</span>
                <span className="font-mono">
                  {money(advanceBalance)} <span className="text-[9px]">{CURRENCY}</span>
                </span>
              </div>
            )}
          </div>
        </div>

        {/* Spelled-out total */}
        <div className="mt-4 text-right text-[11px]">
          <div className="font-semibold text-[#101828]">Total amount in words:</div>
          <div className="mt-0.5 text-[#667085]">{amountInWords(total)}</div>
        </div>
      </div>

      <div className="border-t border-[#E4E7EC] px-4 py-3 text-center text-[10px] text-[#667085]">
        Accounting | Websites | Social Media | POS | Business Support
      </div>
    </div>
  );
}
