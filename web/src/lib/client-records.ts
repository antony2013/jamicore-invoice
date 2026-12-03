// Client-scoped record types used by the admin client profile.
// These are admin bookkeeping entries; invoices, reports and messages keep
// their own dedicated modules.

// Only work details (service), booked payments and the automatic payment
// notification log are client records. The other bookkeeping types were
// unused; existing rows of those types stay in the DB but are hidden in the UI.
export const CLIENT_RECORD_TYPES = ["service", "payment", "notification"] as const;
export type ClientRecordType = (typeof CLIENT_RECORD_TYPES)[number];

export const CLIENT_RECORD_STATUSES = [
  "pending",
  "active",
  "paid",
  "partial",
  "advanced",
  "completed",
  "overdue",
  "cancelled",
] as const;
export type ClientRecordStatus = (typeof CLIENT_RECORD_STATUSES)[number];

/** Payment statuses that mean money actually arrived (reduce the balance). */
export const RECEIVED_PAYMENT_STATUSES = ["paid", "partial", "advanced"] as const;

export function isReceivedPayment(status?: string | null): boolean {
  return (RECEIVED_PAYMENT_STATUSES as readonly string[]).includes(status ?? "");
}

export const CLIENT_RECORD_TYPE_LABELS: Record<string, string> = {
  service: "Service",
  payment: "Payment",
  notification: "Notification",
};

export const CLIENT_RECORD_TYPE_PLURALS: Record<string, string> = {
  service: "Services",
  payment: "Payments",
  notification: "Notifications",
};

export const CLIENT_RECORD_STATUS_LABELS: Record<string, string> = {
  pending: "Pending",
  active: "Active",
  paid: "Paid",
  partial: "Partial",
  advanced: "Advanced",
  completed: "Completed",
  overdue: "Overdue",
  cancelled: "Cancelled",
};
