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
  return Number.isFinite(n) ? n.toFixed(3) : "0.000";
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
      ? "bg-emerald-100 text-emerald-700"
      : invoice.status === "closed"
        ? "bg-amber-100 text-amber-700"
        : invoice.status === "void"
          ? "bg-slate-200 text-slate-600"
          : "bg-blue-100 text-blue-700";

  return (
    <div
      className={`rounded-xl border border-slate-200 bg-white ${
        compact ? "p-4" : "p-6 shadow-sm"
      }`}
    >
      <div className="flex flex-wrap items-start justify-between gap-3 border-b-2 border-slate-900 pb-3">
        <div className={`font-black tracking-tight text-slate-900 ${compact ? "text-2xl" : "text-3xl"}`}>
          JamiCore
        </div>
        <div className="text-right text-[10px] leading-4 text-slate-600">
          <div className="font-bold text-slate-900">JamiCore Outsourcing Solutions</div>
          <div>Accounting. Costing. POS. Technology.</div>
          <div>info@jamicore.com | www.jamicore.com</div>
        </div>
      </div>

      <div
        className={`text-center font-bold tracking-[0.35em] text-slate-900 ${
          compact ? "mt-3 text-lg" : "mt-4 text-xl"
        }`}
      >
        INVOICE
      </div>

      <div className="mt-4 grid grid-cols-2 gap-4 text-xs">
        <div>
          <div className="font-bold text-slate-900">Client:</div>
          <div className="mt-0.5 font-semibold text-slate-800">{invoice.clientName}</div>
          <div className="text-slate-500">{invoice.clientAddress?.trim() || "Kuwait"}</div>
        </div>
        <div className="text-right">
          <div className="text-slate-700">
            <span className="font-semibold text-slate-500">Invoice No: </span>
            <span className="font-mono font-semibold text-slate-900">{invoice.invoiceNo}</span>
          </div>
          <div className="mt-0.5 text-slate-700">
            <span className="font-semibold text-slate-500">Date: </span>
            <span className="font-semibold text-slate-900">{formatDate(invoice.periodStart)}</span>
          </div>
          <div className="mt-1 text-[10px] text-slate-500">
            {invoice.periodStart} – {invoice.periodEnd}
          </div>
          <span
            className={`mt-1 inline-block rounded-full px-2 py-0.5 text-[10px] font-bold uppercase ${statusTone}`}
          >
            {invoice.status}
          </span>
        </div>
      </div>

      <div className="mt-4 overflow-x-auto">
        <table className="w-full min-w-[420px] border-collapse text-xs">
          <thead>
            <tr className="bg-[#0b2545] text-white">
              <th className="w-8 px-2 py-2 text-left font-semibold">#</th>
              <th className="px-2 py-2 text-left font-semibold">Description</th>
              <th className="px-2 py-2 text-right font-semibold">Qty</th>
              <th className="px-2 py-2 text-right font-semibold">Rate</th>
              <th className="px-2 py-2 text-right font-semibold">Amount</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {lines.length === 0 ? (
              <tr>
                <td colSpan={5} className="px-2 py-4 text-center text-slate-400">
                  No work lines for this month.
                </td>
              </tr>
            ) : (
              lines.map((line, index) => (
                <tr key={line.recordId ?? `${line.title}-${index}`}>
                  <td className="px-2 py-1.5 text-slate-500">{index + 1}</td>
                  <td className="px-2 py-1.5 text-slate-800">
                    <div className="font-medium">{line.title}</div>
                    {line.workCategory && (
                      <div className="text-[10px] text-slate-400">{line.workCategory}</div>
                    )}
                  </td>
                  <td className="px-2 py-1.5 text-right text-slate-600">{line.quantity}</td>
                  <td className="px-2 py-1.5 text-right text-slate-600">{money(line.rate)}</td>
                  <td className="px-2 py-1.5 text-right font-semibold text-slate-900">
                    {money(line.amount)}
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      <div className="ml-auto mt-3 w-full max-w-[280px] space-y-1 text-xs">
        <div className="flex justify-between text-slate-600">
          <span>Subtotal</span>
          <span className="font-medium text-slate-800">{money(invoice.subtotal)} KWD</span>
        </div>
        <div className="flex justify-between text-slate-600">
          <span>Discount</span>
          <span className="font-medium text-slate-800">−{money(invoice.discount)} KWD</span>
        </div>
        <div className="flex justify-between text-slate-600">
          <span>Tax</span>
          <span className="font-medium text-slate-800">{money(invoice.tax)} KWD</span>
        </div>
        {baseFee > 0 && (
          <div className="flex justify-between text-slate-600">
            <span>Monthly base fee</span>
            <span className="font-medium text-slate-800">{money(baseFee)} KWD</span>
          </div>
        )}
        <div className="flex justify-between border-t-2 border-slate-300 pt-2 text-sm font-bold text-slate-900">
          <span>Total</span>
          <span>{money(invoice.total)} KWD</span>
        </div>
      </div>

      <p className="mt-4 text-[11px] text-slate-500">Thank you for your business!</p>
    </div>
  );
}
