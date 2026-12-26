export const KWD = "KWD";
export const IND = "IND";

export type StaffCurrency = "KWD" | "IND";
export const STAFF_CURRENCIES: StaffCurrency[] = ["KWD", "IND"];

export const EMPLOYMENT_TYPE_LABELS: Record<string, string> = {
  regular: "Regular",
  freelancing: "Freelancing",
};

export const COUNTRIES = [
  "Kuwait",
  "India",
  "Sri Lanka",
  "United Arab Emirates",
  "Oman",
  "Qatar",
  "Saudi Arabia",
  "Bahrain",
  "Bangladesh",
  "Pakistan",
  "Philippines",
  "Nepal",
  "United Kingdom",
  "United States",
  "Other",
] as const;

export function kwd(value: number | string | null | undefined): string {
  return (Number(value) || 0).toFixed(3);
}

/** Money in the staff member's salary currency (KWD: 3 decimals, IND: 2). */
export function moneyFor(value: number | string | null | undefined, currency?: string | null): string {
  const n = Number(value) || 0;
  return currency === IND ? n.toFixed(2) : n.toFixed(3);
}

export function currencyOf(value?: string | null): StaffCurrency {
  return value === IND ? IND : KWD;
}

export function hoursLabel(value: number | string | null | undefined): string {
  const n = Number(value) || 0;
  return n.toFixed(2).replace(/\.00$/, "").replace(/(\.\d)0$/, "$1");
}

export const WEEKDAYS = ["", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"] as const;

export function currentMonthStr(): string {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;
}

export function todayStr(): string {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
}

export function weekdayOf(date: string): number {
  const [y, m, d] = date.split("-").map(Number);
  const jsDay = new Date(Date.UTC(y, m - 1, d)).getUTCDay();
  return jsDay === 0 ? 7 : jsDay;
}

/**
 * Rotational off-day dates for a month: each ISO week (Mon–Sun) the off
 * weekday shifts one day forward from `startWeekday`. `perWeek` consecutive
 * off days per week are generated when a staffer has more than one.
 */
export function generateRotationDates(month: string, startWeekday: number, perWeek: number): string[] {
  const [y, m] = month.split("-").map(Number);
  const monthStart = new Date(Date.UTC(y, m - 1, 1));
  const monthEnd = new Date(Date.UTC(y, m, 0));
  const mondayOfWeek = (d: Date) => {
    const copy = new Date(d);
    const iso = copy.getUTCDay() === 0 ? 7 : copy.getUTCDay();
    copy.setUTCDate(copy.getUTCDate() - (iso - 1));
    return copy;
  };
  const monday = mondayOfWeek(monthStart);
  const toIso = (d: Date) =>
    `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}-${String(d.getUTCDate()).padStart(2, "0")}`;
  const dates: string[] = [];
  const count = Math.max(1, Math.min(7, Math.trunc(perWeek) || 1));
  for (let week = 0; week < 6; week += 1) {
    const weekStart = new Date(monday);
    weekStart.setUTCDate(monday.getUTCDate() + week * 7);
    if (weekStart > monthEnd) break;
    for (let j = 0; j < count; j += 1) {
      const wd = (((startWeekday - 1 + week + j) % 7) + 1);
      const day = new Date(weekStart);
      day.setUTCDate(weekStart.getUTCDate() + (wd - 1));
      if (day >= monthStart && day <= monthEnd) dates.push(toIso(day));
    }
  }
  return dates;
}
