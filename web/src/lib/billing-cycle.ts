/**
 * Credit-card style billing cycle. A client's cut-off day (1-28) decides
 * which month a work item is billed in: work dated on or after the cut-off
 * rolls into the FOLLOWING month. With no cut-off day, the work stays in its
 * own calendar month.
 */
export function billMonthFor(
  value: string | Date | null | undefined,
  cycleDay?: number | null
): string | null {
  if (!value) return null;
  const date = value instanceof Date ? new Date(value.getTime()) : new Date(value);
  if (Number.isNaN(date.getTime())) return null;
  const day = Number(cycleDay) || 0;
  const year = date.getUTCFullYear();
  const month = date.getUTCMonth();
  const rollsOver = day >= 1 && day <= 28 && date.getUTCDate() >= day;
  const billed = rollsOver ? new Date(Date.UTC(year, month + 1, 1)) : new Date(Date.UTC(year, month, 1));
  return `${billed.getUTCFullYear()}-${String(billed.getUTCMonth() + 1).padStart(2, "0")}`;
}

/** Short label shown next to a client's payment report. */
export function billingCycleLabel(cycleDay?: number | null): string {
  const day = Number(cycleDay) || 0;
  if (day < 1 || day > 28) return "Calendar month";
  return `${day}${ordinal(day)} cut-off · bills next month`;
}

function ordinal(day: number): string {
  if (day >= 11 && day <= 13) return "th";
  if (day % 10 === 1) return "st";
  if (day % 10 === 2) return "nd";
  if (day % 10 === 3) return "rd";
  return "th";
}
