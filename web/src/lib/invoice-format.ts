/**
 * Printed invoice number. The database keeps the stable "INV-202612-0002"
 * value (unique per client + month); paper shows the spaced form.
 */
export function displayInvoiceNo(invoiceNo?: string | null): string {
  const raw = (invoiceNo || "").trim();
  if (!raw) return "—";
  if (raw.includes(" / ")) return raw;
  const match = raw.match(/^INV-(\d{4})(\d{2})-(\d+)$/);
  if (!match) return raw;
  return `INV / ${match[1]} / ${match[3].padStart(5, "0")}`;
}
