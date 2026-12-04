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
  billMonth: string;
  periodStart: string;
  periodEnd: string;
  status: string;
  baseFee: string | number;
  subtotal: string | number;
  discount: string | number;
  tax: string | number;
  total: string | number;
  lines?: InvoiceLine[] | null;
};

function money(value: string | number | undefined) {
  const n = Number(value || 0);
  if (!Number.isFinite(n)) return "0.000";
  return n.toLocaleString("en-US", {
    minimumFractionDigits: 3,
    maximumFractionDigits: 3,
  });
}

function formatDate(value?: string | null) {
  if (!value) return "—";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return date.toLocaleDateString("en-GB", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  });
}

/**
 * Shared JamiCore invoice document. Used live inside the client workspace and
 * on the printable invoice page, so both always render the same document.
 * Branding follows the app shell: real wordmark, IBM Plex Sans/Mono, ink
 * #101828, orange #F59622 accent, blue #1D4ED8 action tone.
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
  const statusTone =
    invoice.status === "sent"
      ? "bg-emerald-50 text-emerald-700 ring-emerald-200"
      : invoice.status === "closed"
        ? "bg-amber-50 text-amber-700 ring-amber-200"
        : invoice.status === "void"
          ? "bg-slate-100 text-slate-500 ring-slate-200"
          : "bg-blue-50 text-blue-700 ring-blue-200";

  return (
    <div
      id="invoice-document"
      className={`rounded-xl border border-[#E4E7EC] bg-white ${
        compact ? "p-4" : "p-6 shadow-sm"
      }`}
    >
      {/* Brand header: real app wordmark + document title */}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0">
          <img
            src="/logo.png"
            alt="JamiCore"
            style={{ width: compact ? 132 : 168, height: "auto" }}
          />
          <div className="mt-1.5 text-[10px] font-medium uppercase tracking-[0.18em] text-[#667085]">
            Invoice Desk
          </div>
        </div>
        <div className="text-right">
          <div
            className={`font-semibold uppercase tracking-[0.3em] text-[#101828] ${
              compact ? "text-sm" : "text-base"
            }`}
          >
            Invoice
          </div>
          <div className="mt-1 font-mono text-xs font-semibold text-[#101828]">
            {invoice.invoiceNo}
          </div>
          <span
            className={`mt-1.5 inline-block rounded-full px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide ring-1 ${statusTone}`}
          >
            {invoice.status}
          </span>
        </div>
      </div>

      {/* Brand accent */}
      <div className="mt-3 h-[3px] w-full rounded-full bg-[#F59622]" />

      {/* Parties + invoice meta */}
      <div
        className={`mt-4 grid gap-4 ${
          compact ? "grid-cols-2" : "grid-cols-2 sm:grid-cols-[1fr_1fr_auto]"
        }`}
      >
        <div>
          <div className="text-[10px] font-semibold uppercase tracking-wide text-[#98A2B3]">
            From
          </div>
          <div className="mt-1 text-xs font-semibold text-[#101828]">
            JamiCore Outsourcing Solutions
          </div>
          <div className="mt-0.5 text-[11px] leading-5 text-[#667085]">
            Accounting · Costing · POS · Technology
            <br />
            info@jamicore.com · www.jamicore.com
          </div>
        </div>
        <div>
          <div className="text-[10px] font-semibold uppercase tracking-wide text-[#98A2B3]">
            Bill To
          </div>
          <div className="mt-1 text-xs font-semibold text-[#101828]">
            {invoice.clientName}
          </div>
          <div className="mt-0.5 text-[11px] leading-5 text-[#667085]">
            {invoice.clientAddress?.trim() || "Kuwait"}
          </div>
        </div>
        <div className={`text-left sm:text-right ${compact ? "col-span-2" : ""}`}>
          <div className="text-[10px] font-semibold uppercase tracking-wide text-[#98A2B3]">
            Billing Period
          </div>
          <div className="mt-1 font-mono text-[11px] font-semibold text-[#101828]">
            {formatDate(invoice.periodStart)}
          </div>
          <div className="font-mono text-[11px] text-[#667085]">
            to {formatDate(invoice.periodEnd)}
          </div>
        </div>
      </div>

      {/* Work lines */}
      <div className="mt-5 overflow-x-auto">
        <table className="w-full min-w-[400px] border-collapse text-xs">
          <thead>
            <tr className="bg-[#101828] text-white">
              <th className="w-8 rounded-l-md px-2 py-2 text-left font-medium">#</th>
              <th className="px-2 py-2 text-left font-medium">Description</th>
              <th className="px-2 py-2 text-right font-medium">Qty</th>
              <th className="px-2 py-2 text-right font-medium">Rate</th>
              <th className="rounded-r-md px-2 py-2 text-right font-medium">Amount</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#E4E7EC]">
            {lines.length === 0 ? (
              <tr>
                <td colSpan={5} className="px-2 py-4 text-center text-slate-400">
                  No work lines for this month.
                </td>
              </tr>
            ) : (
              lines.map((line, index) => (
                <tr key={line.recordId ?? `${line.title}-${index}`}>
                  <td className="px-2 py-2 font-mono text-[11px] text-[#98A2B3]">
                    {String(index + 1).padStart(2, "0")}
                  </td>
                  <td className="px-2 py-2 text-[#344054]">
                    <div className="font-medium text-[#101828]">{line.title}</div>
                    <div className="mt-0.5 flex flex-wrap items-center gap-x-2 text-[10px] text-[#98A2B3]">
                      {line.workCategory && <span>{line.workCategory}</span>}
                      {line.recordDate && (
                        <span className="font-mono">{formatDate(line.recordDate)}</span>
                      )}
                      {Number(line.discountPercent || 0) > 0 && (
                        <span>−{Number(line.discountPercent)}% disc</span>
                      )}
                      {Number(line.taxPercent || 0) > 0 && (
                        <span>{Number(line.taxPercent)}% tax</span>
                      )}
                    </div>
                  </td>
                  <td className="px-2 py-2 text-right font-mono text-[11px] text-[#475467]">
                    {Number(line.quantity || 0).toFixed(3)}
                  </td>
                  <td className="px-2 py-2 text-right font-mono text-[11px] text-[#475467]">
                    {money(line.rate)}
                  </td>
                  <td className="px-2 py-2 text-right font-mono text-[11px] font-semibold text-[#101828]">
                    {money(line.amount)}
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {/* Totals */}
      <div className="mt-4 flex justify-end">
        <div className="w-full max-w-[300px] rounded-lg border border-[#E4E7EC] bg-[#F9FAFB] px-3 py-2.5 text-xs">
          <div className="flex justify-between py-0.5 text-[#475467]">
            <span>Subtotal</span>
            <span className="font-mono">{money(invoice.subtotal)}</span>
          </div>
          <div className="flex justify-between py-0.5 text-[#475467]">
            <span>Discount</span>
            <span className="font-mono">−{money(invoice.discount)}</span>
          </div>
          <div className="flex justify-between py-0.5 text-[#475467]">
            <span>Tax</span>
            <span className="font-mono">{money(invoice.tax)}</span>
          </div>
          {baseFee > 0 && (
            <div className="flex justify-between py-0.5 text-[#475467]">
              <span>Monthly base fee</span>
              <span className="font-mono">{money(baseFee)}</span>
            </div>
          )}
          <div className="mt-1.5 flex items-center justify-between border-t border-[#E4E7EC] pt-2">
            <span className="text-[10px] font-semibold uppercase tracking-wide text-[#101828]">
              Total
            </span>
            <span className="font-mono text-sm font-bold text-[#101828]">
              {money(invoice.total)} <span className="text-[10px] font-medium">KWD</span>
            </span>
          </div>
        </div>
      </div>

      <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-[#E4E7EC] pt-3">
        <p className="text-[11px] text-[#667085]">Thank you for your business!</p>
        <p className="font-mono text-[10px] text-[#98A2B3]">{invoice.invoiceNo}</p>
      </div>
    </div>
  );
}
