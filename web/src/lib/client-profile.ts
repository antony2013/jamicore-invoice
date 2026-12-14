// Shared vocabularies for the admin client-management profile fields.
// Kept in one place so the create/edit API and both admin screens agree.

export const BUSINESS_TYPES = ["company", "individual", "partnership", "other"] as const;
export type BusinessType = (typeof BUSINESS_TYPES)[number];

export const CLIENT_STATUSES = ["active", "inactive", "suspended"] as const;
export type ClientStatus = (typeof CLIENT_STATUSES)[number];

export const BILLING_TYPES = [
  "monthly",
  "one_time",
  "advance_6_months",
  "advance_1_year",
  "hourly",
  "per_task",
  "custom",
] as const;
export type BillingType = (typeof BILLING_TYPES)[number];

export const PRIMARY_SERVICES = [
  "administration",
  "accounting_support",
  "documentation",
  "data_entry",
  "other",
] as const;
export type PrimaryService = (typeof PRIMARY_SERVICES)[number];

export const PAYMENT_TERMS = [
  "10_days_after_approval",
  "15_days",
  "30_days",
  "before_work",
  "after_completion",
  "custom",
] as const;

export const FEE_TIMINGS = ["before_work", "after_work"] as const;
export type FeeTiming = (typeof FEE_TIMINGS)[number];

export const FEE_TIMING_LABELS: Record<FeeTiming, string> = {
  before_work: "Pay Before Work",
  after_work: "Pay After Work",
};

export const BUSINESS_TYPE_LABELS: Record<string, string> = {
  company: "Company",
  individual: "Individual",
  partnership: "Partnership",
  other: "Other",
};

export const CLIENT_STATUS_LABELS: Record<string, string> = {
  active: "Active",
  inactive: "Inactive",
  suspended: "Suspended",
};

export const BILLING_TYPE_LABELS: Record<string, string> = {
  monthly: "Monthly",
  one_time: "One-Time",
  advance_6_months: "Advance - 6 Months",
  advance_1_year: "Advance - 1 Year",
  hourly: "Hourly",
  per_task: "Per Task",
  custom: "Custom",
};

// Billing type is either a preset key or the free text typed under "Custom".
// Show presets as their label and custom text exactly as typed; legacy rows may
// still carry the old `custom:` prefix, so strip it when displaying.
export function billingTypeLabel(value?: string | null): string {
  const text = value?.trim();
  if (!text) return "";
  if ((BILLING_TYPES as readonly string[]).includes(text)) {
    return BILLING_TYPE_LABELS[text] ?? text;
  }
  return text.replace(/^custom:/, "");
}

export const PRIMARY_SERVICE_LABELS: Record<string, string> = {
  administration: "Administration",
  accounting_support: "Accounting Support",
  documentation: "Documentation",
  data_entry: "Data Entry",
  other: "Other",
};

/** True only for the preset keys, so typed "Other" text stays in the box. */
export function isPresetPrimaryService(value?: string | null): boolean {
  return !!value && (PRIMARY_SERVICES as readonly string[]).includes(value);
}

// "Other" stores the service typed by hand (e.g. "Social Media"), the same way
// a custom billing type keeps its text.
export function primaryServiceLabel(value?: string | null): string {
  const text = value?.trim();
  if (!text) return "";
  if ((PRIMARY_SERVICES as readonly string[]).includes(text)) {
    return PRIMARY_SERVICE_LABELS[text] ?? text;
  }
  return text;
}

export const PAYMENT_TERMS_LABELS: Record<string, string> = {
  "10_days_after_approval": "10 Days After Approval",
  "15_days": "15 Days",
  "30_days": "30 Days",
  before_work: "Before Work",
  after_completion: "After Completion",
  custom: "Custom",
};

// "Custom" stores the manually typed cycle (e.g. "6 months 5 days").
// These helpers split a stored value into the dropdown choice + parsed rows,
// and legacy values are parsed back the same way.
export type CustomCycleRow = { amount: string; unit: string };

// One or more "6 months 5 days" style segments, commas optional.
const CYCLE_PATTERN = /^(?:\d+(?:\.\d+)?\s*(?:hour|day|week|month|year)s?\s*,?\s*)+$/i;
const CYCLE_SEGMENT = /(\d+(?:\.\d+)?)\s*(hour|day|week|month|year)s?/gi;

export function splitCustomCycle(value?: string | null): CustomCycleRow[] {
  const text = value?.trim();
  if (!text || !CYCLE_PATTERN.test(text)) return [];
  const rows: CustomCycleRow[] = [];
  for (const match of text.matchAll(CYCLE_SEGMENT)) {
    rows.push({ amount: match[1], unit: `${match[2].toLowerCase()}s` });
  }
  return rows;
}

export function splitBillingType(value?: string | null): { select: string; rows: CustomCycleRow[] } {
  if (!value || (BILLING_TYPES as readonly string[]).includes(value)) {
    return { select: value || "monthly", rows: [] };
  }
  return { select: "custom", rows: splitCustomCycle(value) };
}

// A custom payment term is stored as `custom:<days>|<url-encoded name>`, e.g.
// `custom:45|Net%2045`. The name is free text, so encode it before storing.
const CUSTOM_TERM_PREFIX = "custom:";

export function splitPaymentTerms(value?: string | null): {
  select: string;
  rows: CustomCycleRow[];
  name?: string;
} {
  const text = value?.trim();
  if (text?.startsWith(CUSTOM_TERM_PREFIX)) {
    const raw = text.slice(CUSTOM_TERM_PREFIX.length);
    const cut = raw.indexOf("|");
    const days = Number(cut >= 0 ? raw.slice(0, cut) : raw);
    let name = "";
    if (cut >= 0) {
      try {
        name = decodeURIComponent(raw.slice(cut + 1));
      } catch {
        name = raw.slice(cut + 1);
      }
    }
    const safeDays = Number.isFinite(days) && days > 0 ? days : 0;
    return {
      select: "custom",
      rows: safeDays ? [{ amount: String(safeDays), unit: "days" }] : [],
      name,
    };
  }
  if (!text || (PAYMENT_TERMS as readonly string[]).includes(text)) {
    return { select: text || "10_days_after_approval", rows: [] };
  }
  return { select: "custom", rows: splitCustomCycle(value) };
}

export function resolvePaymentTerms(
  select: string,
  rows: CustomCycleRow[],
  name?: string
): string {
  if (select !== "custom") return select;
  const raw = rows.find((row) => row.unit === "days")?.amount ?? rows[0]?.amount;
  const days = Number(raw);
  const safeDays = Number.isFinite(days) && days > 0 ? days : 0;
  const cleanName = (name || "").trim() || "Custom";
  return `${CUSTOM_TERM_PREFIX}${safeDays}|${encodeURIComponent(cleanName)}`;
}

/** Human-readable payment term for tables and detail views. */
export function formatPaymentTerms(value?: string | null): string {
  const { select, rows, name } = splitPaymentTerms(value);
  if (select !== "custom") return PAYMENT_TERMS_LABELS[select] ?? value ?? "—";
  const label = (name || "").trim() || "Custom";
  const days = Number(rows.find((row) => row.unit === "days")?.amount ?? 0);
  return days > 0 ? `${label} · ${days} days` : label;
}
